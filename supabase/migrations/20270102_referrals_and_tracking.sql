-- ============================================================================
-- LedgerMate: App Referrals, Optional Onboarding Attribution & Tracking Schema
-- ============================================================================
-- Safe & idempotent: can be executed repeatedly in Supabase SQL Editor.

-- 1. Helper: deterministic + collision-safe referral code generator
CREATE OR REPLACE FUNCTION public.generate_lm_referral_code(p_seed text)
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_raw text;
BEGIN
  v_raw := upper(substr(md5(coalesce(p_seed, '') || ':' || clock_timestamp()::text || ':' || random()::text), 1, 6));
  RETURN 'LM' || v_raw;
END;
$$;

-- 2. Extend public.user_profiles with referral tracking columns
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referred_code_used text,
  ADD COLUMN IF NOT EXISTS referred_at timestamptz,
  ADD COLUMN IF NOT EXISTS referral_prompted boolean NOT NULL DEFAULT false;

-- Backfill unique referral codes for existing users & mark them referral_prompted = true
-- so pre-existing active users are never interrupted by a first-login referral prompt.
DO $$
DECLARE
  rec record;
  v_code text;
BEGIN
  FOR rec IN SELECT id, email FROM public.user_profiles WHERE referral_code IS NULL OR btrim(referral_code) = '' LOOP
    v_code := 'LM' || upper(substr(md5(rec.id::text || coalesce(rec.email, '')), 1, 6));
    WHILE EXISTS (SELECT 1 FROM public.user_profiles WHERE upper(referral_code) = v_code AND id <> rec.id) LOOP
      v_code := public.generate_lm_referral_code(rec.id::text);
    END LOOP;
    UPDATE public.user_profiles
       SET referral_code = v_code
     WHERE id = rec.id;
  END LOOP;

  UPDATE public.user_profiles
     SET referral_prompted = true
   WHERE referral_prompted = false
     AND created_at < now() - interval '1 minute';
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_referral_code_uidx
  ON public.user_profiles (upper(referral_code))
  WHERE referral_code IS NOT NULL AND btrim(referral_code) <> '';

CREATE INDEX IF NOT EXISTS user_profiles_referred_by_idx
  ON public.user_profiles (referred_by);

-- 3. Extend public.access_requests for optional referral code on invitations
ALTER TABLE public.access_requests
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS access_requests_referral_code_idx
  ON public.access_requests (upper(referral_code))
  WHERE referral_code IS NOT NULL;

-- 4. Dedicated Referral Tracking Ledger (public.app_referrals)
CREATE TABLE IF NOT EXISTS public.app_referrals (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id  uuid        NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  referred_user_id  uuid        REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  referred_email    text,
  referred_name     text,
  referral_code     text        NOT NULL,
  channel           text        NOT NULL DEFAULT 'link',
  status            text        NOT NULL DEFAULT 'joined', -- 'requested' | 'joined' | 'approved'
  short_apk_url     text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_referrals_referred_user_uidx
  ON public.app_referrals (referred_user_id)
  WHERE referred_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS app_referrals_referred_email_uidx
  ON public.app_referrals (lower(referred_email))
  WHERE referred_email IS NOT NULL AND btrim(referred_email) <> '';

CREATE INDEX IF NOT EXISTS app_referrals_referrer_idx
  ON public.app_referrals (referrer_user_id, created_at DESC);

ALTER TABLE public.app_referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_referrals_select_own_or_admin" ON public.app_referrals;
CREATE POLICY "app_referrals_select_own_or_admin"
  ON public.app_referrals FOR SELECT
  USING (referrer_user_id = auth.uid() OR referred_user_id = auth.uid() OR public.is_admin());

REVOKE INSERT, UPDATE, DELETE ON public.app_referrals FROM anon, authenticated;
GRANT SELECT ON public.app_referrals TO authenticated;

-- 5. Safe code validation RPC (callable from login / landing pages without exposing emails)
CREATE OR REPLACE FUNCTION public.validate_referral_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9_-]', '', 'g'));
  v_ref   record;
  v_name  text;
BEGIN
  IF length(v_clean) < 4 THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Code too short');
  END IF;

  SELECT id, display_name, split_part(email, '@', 1) AS email_handle, referral_code
    INTO v_ref
    FROM public.user_profiles
   WHERE upper(referral_code) = v_clean
   LIMIT 1;

  IF v_ref.id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Referral code not found');
  END IF;

  v_name := coalesce(nullif(btrim(v_ref.display_name), ''), nullif(v_ref.email_handle, ''), 'LedgerMate User');
  -- Only expose first name / masked handle for privacy
  v_name := split_part(v_name, ' ', 1);

  RETURN jsonb_build_object(
    'valid', true,
    'referral_code', v_ref.referral_code,
    'referrer_name', v_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_referral_code(text) TO anon, authenticated;

-- 6. RPC: ensure current user always has a referral code and return it
CREATE OR REPLACE FUNCTION public.get_or_create_my_referral_code()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_code text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT referral_code INTO v_code FROM public.user_profiles WHERE id = v_uid;
  IF v_code IS NULL OR btrim(v_code) = '' THEN
    v_code := 'LM' || upper(substr(md5(v_uid::text), 1, 6));
    WHILE EXISTS (SELECT 1 FROM public.user_profiles WHERE upper(referral_code) = v_code AND id <> v_uid) LOOP
      v_code := public.generate_lm_referral_code(v_uid::text);
    END LOOP;
    UPDATE public.user_profiles
       SET referral_code = v_code, updated_at = now()
     WHERE id = v_uid;
  END IF;

  RETURN jsonb_build_object('referral_code', v_code);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_my_referral_code() TO authenticated;

-- 7. RPC: Claim a referral code on first login (strictly idempotent & blocks self-referral)
CREATE OR REPLACE FUNCTION public.claim_referral_code(
  p_code text,
  p_channel text DEFAULT 'login_prompt',
  p_short_apk_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid          uuid := auth.uid();
  v_clean        text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9_-]', '', 'g'));
  v_me           record;
  v_referrer     record;
  v_channel      text := coalesce(nullif(btrim(p_channel), ''), 'login_prompt');
  v_status       text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT id, email, display_name, referred_by, active, referral_prompted
    INTO v_me
    FROM public.user_profiles
   WHERE id = v_uid;

  IF v_me.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Profile not ready');
  END IF;

  IF v_me.referred_by IS NOT NULL THEN
    IF NOT v_me.referral_prompted THEN
      UPDATE public.user_profiles SET referral_prompted = true, updated_at = now() WHERE id = v_uid;
    END IF;
    RETURN jsonb_build_object('ok', true, 'already_claimed', true);
  END IF;

  IF length(v_clean) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Invalid referral code format');
  END IF;

  SELECT id, referral_code, display_name
    INTO v_referrer
    FROM public.user_profiles
   WHERE upper(referral_code) = v_clean
   LIMIT 1;

  IF v_referrer.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Referral code not found');
  END IF;

  IF v_referrer.id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'You cannot use your own referral code');
  END IF;

  v_status := CASE WHEN coalesce(v_me.active, false) THEN 'approved' ELSE 'joined' END;

  UPDATE public.user_profiles
     SET referred_by = v_referrer.id,
         referred_code_used = v_referrer.referral_code,
         referred_at = now(),
         referral_prompted = true,
         updated_at = now()
   WHERE id = v_uid
     AND referred_by IS NULL;

  INSERT INTO public.app_referrals (
    referrer_user_id, referred_user_id, referred_email, referred_name,
    referral_code, channel, status, short_apk_url
  )
  VALUES (
    v_referrer.id, v_uid, v_me.email,
    coalesce(nullif(btrim(v_me.display_name), ''), split_part(coalesce(v_me.email, ''), '@', 1)),
    v_referrer.referral_code, v_channel, v_status, p_short_apk_url
  )
  ON CONFLICT (referred_user_id) WHERE referred_user_id IS NOT NULL
  DO UPDATE SET
    status = CASE WHEN public.app_referrals.status = 'approved' THEN 'approved' ELSE EXCLUDED.status END,
    updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'referral_code', v_referrer.referral_code,
    'referrer_name', split_part(coalesce(nullif(btrim(v_referrer.display_name), ''), 'LedgerMate User'), ' ', 1)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_referral_code(text, text, text) TO authenticated;

-- 8. RPC: Skip referral prompt permanently on user profile
CREATE OR REPLACE FUNCTION public.mark_referral_prompt_skipped()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.user_profiles
     SET referral_prompted = true,
         updated_at = now()
   WHERE id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_referral_prompt_skipped() TO authenticated;

-- 9. RPC: Return privacy-safe list of referrals & stats for current user
CREATE OR REPLACE FUNCTION public.get_my_referrals()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT
        r.id,
        coalesce(nullif(btrim(r.referred_name), ''), split_part(coalesce(r.referred_email, ''), '@', 1), 'Invited User') AS name,
        CASE
          WHEN r.referred_email IS NULL OR position('@' IN r.referred_email) = 0 THEN ''
          ELSE substr(split_part(r.referred_email, '@', 1), 1, 2) || '***@' || split_part(r.referred_email, '@', 2)
        END AS masked_email,
        r.referral_code,
        r.channel,
        r.status,
        r.created_at
      FROM public.app_referrals r
      WHERE r.referrer_user_id = v_uid
    ) t;

  RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_referrals() TO authenticated;

-- 10. Trigger on access_requests: record optional referral attribution safely
CREATE OR REPLACE FUNCTION public.trg_access_requests_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(regexp_replace(coalesce(NEW.referral_code, ''), '[^A-Za-z0-9_-]', '', 'g'));
  v_ref_id uuid;
BEGIN
  IF length(v_clean) >= 4 THEN
    SELECT id INTO v_ref_id FROM public.user_profiles WHERE upper(referral_code) = v_clean LIMIT 1;
    IF v_ref_id IS NOT NULL THEN
      NEW.referral_code := v_clean;
      NEW.referred_by := v_ref_id;

      INSERT INTO public.app_referrals (
        referrer_user_id, referred_user_id, referred_email, referred_name,
        referral_code, channel, status
      )
      VALUES (
        v_ref_id, NULL, lower(btrim(NEW.email)), NEW.name,
        v_clean, 'request_access', 'requested'
      )
      ON CONFLICT (lower(referred_email)) WHERE referred_email IS NOT NULL AND btrim(referred_email) <> ''
      DO NOTHING;
    ELSE
      NEW.referral_code := NULL;
      NEW.referred_by := NULL;
    END IF;
  ELSE
    NEW.referral_code := NULL;
    NEW.referred_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_access_request_referral ON public.access_requests;
CREATE TRIGGER on_access_request_referral
  BEFORE INSERT OR UPDATE OF referral_code ON public.access_requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_access_requests_referral();

-- 11. Update handle_new_user(): generate referral_code, set referral_prompted=false, link access_request/meta referral
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_count integer;
  v_code text;
  v_req record;
  v_meta_code text;
  v_ref_id uuid := NULL;
  v_ref_code text := NULL;
BEGIN
  SELECT COUNT(*) INTO existing_count FROM public.user_profiles;

  v_code := 'LM' || upper(substr(md5(NEW.id::text || coalesce(NEW.email, '')), 1, 6));
  WHILE EXISTS (SELECT 1 FROM public.user_profiles WHERE upper(referral_code) = v_code) LOOP
    v_code := public.generate_lm_referral_code(NEW.id::text);
  END LOOP;

  SELECT referred_by, referral_code INTO v_req
    FROM public.access_requests
   WHERE lower(email) = lower(coalesce(NEW.email, ''))
     AND referred_by IS NOT NULL
   LIMIT 1;

  IF v_req.referred_by IS NOT NULL AND v_req.referred_by <> NEW.id THEN
    v_ref_id := v_req.referred_by;
    v_ref_code := v_req.referral_code;
  ELSE
    v_meta_code := upper(regexp_replace(coalesce(NEW.raw_user_meta_data->>'referral_code', ''), '[^A-Za-z0-9_-]', '', 'g'));
    IF length(v_meta_code) >= 4 THEN
      SELECT id, referral_code INTO v_ref_id, v_ref_code
        FROM public.user_profiles
       WHERE upper(referral_code) = v_meta_code
         AND id <> NEW.id
       LIMIT 1;
    END IF;
  END IF;

  INSERT INTO public.user_profiles (
    id, email, display_name, role, active,
    referral_code, referred_by, referred_code_used, referred_at, referral_prompted
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    CASE WHEN existing_count = 0 THEN 'admin' ELSE 'user' END,
    CASE WHEN existing_count = 0 THEN true    ELSE false  END,
    v_code,
    v_ref_id,
    v_ref_code,
    CASE WHEN v_ref_id IS NOT NULL THEN now() ELSE NULL END,
    CASE WHEN v_ref_id IS NOT NULL OR existing_count = 0 THEN true ELSE false END
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_ref_id IS NOT NULL THEN
    INSERT INTO public.app_referrals (
      referrer_user_id, referred_user_id, referred_email, referred_name,
      referral_code, channel, status
    )
    VALUES (
      v_ref_id, NEW.id, lower(coalesce(NEW.email, '')),
      COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
      v_ref_code,
      CASE WHEN v_req.referred_by IS NOT NULL THEN 'request_access' ELSE 'signup_meta' END,
      CASE WHEN existing_count = 0 THEN 'approved' ELSE 'joined' END
    )
    ON CONFLICT (lower(referred_email)) WHERE referred_email IS NOT NULL AND btrim(referred_email) <> ''
    DO UPDATE SET
      referred_user_id = EXCLUDED.referred_user_id,
      status = CASE WHEN public.app_referrals.status = 'approved' THEN 'approved' ELSE EXCLUDED.status END,
      updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 12. Trigger on user_profiles.active update: sync referral status -> 'approved'
CREATE OR REPLACE FUNCTION public.trg_user_profile_referral_approved()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(OLD.active, false) = false AND coalesce(NEW.active, false) = true THEN
    UPDATE public.app_referrals
       SET status = 'approved',
           referred_user_id = coalesce(referred_user_id, NEW.id),
           updated_at = now()
     WHERE referred_user_id = NEW.id
        OR (NEW.email IS NOT NULL AND lower(referred_email) = lower(NEW.email));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_user_profile_activated_referral ON public.user_profiles;
CREATE TRIGGER on_user_profile_activated_referral
  AFTER UPDATE OF active ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_user_profile_referral_approved();
