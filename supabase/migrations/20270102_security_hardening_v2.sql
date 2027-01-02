-- ═════════════════════════════════════════════════════════════════════════════
-- LedgerMate Migration: Security Hardening v2 (2027-01-02)
-- Fixes:
--   1. stock_price_cache: revoke non-admin/client writes, drop permissive write policies
--   2. access_requests: enforce pending status & field length bounds on public INSERT,
--      and explicit WITH CHECK (public.is_admin()) on UPDATE
--   3. user_profiles privilege trigger: protect referral attribution columns
--      (referral_code, referred_by, referred_code_used, referred_at) via
--      transaction-local GUC `lm.internal_referral_rpc` set only by trusted RPCs
--   4. community_messages: remove permissive any-authenticated DELETE policy
--   5. delete_user(uuid): harden search_path (public, auth) & Storage cleanup
-- ═════════════════════════════════════════════════════════════════════════════

-- ─── 1. stock_price_cache: read-only for regular clients, admin-only writes ──
DO $$
BEGIN
  IF to_regclass('public.stock_price_cache') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE ON public.stock_price_cache FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON public.stock_price_cache TO authenticated;

    DROP POLICY IF EXISTS "stock_price_cache_write"  ON public.stock_price_cache;
    DROP POLICY IF EXISTS "stock_price_cache_insert" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "stock_price_cache_update" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "stock_price_cache_admin_delete" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "Authenticated update stock cache" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "Authenticated insert stock cache" ON public.stock_price_cache;

    CREATE POLICY "stock_price_cache_insert"
      ON public.stock_price_cache FOR INSERT TO authenticated
      WITH CHECK (public.is_admin());

    CREATE POLICY "stock_price_cache_update"
      ON public.stock_price_cache FOR UPDATE TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());

    CREATE POLICY "stock_price_cache_admin_delete"
      ON public.stock_price_cache FOR DELETE TO authenticated
      USING (public.is_admin());
  END IF;
END $$;


-- ─── 2. access_requests: constrain public INSERT & admin UPDATE WITH CHECK ───
DO $$
DECLARE
  v_has_ref_col boolean;
BEGIN
  IF to_regclass('public.access_requests') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public can submit access requests" ON public.access_requests;
    DROP POLICY IF EXISTS "admin_update_requests"             ON public.access_requests;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name   = 'access_requests'
        AND column_name  = 'referral_code'
    ) INTO v_has_ref_col;

    IF v_has_ref_col THEN
      EXECUTE $pol$
        CREATE POLICY "Public can submit access requests"
          ON public.access_requests FOR INSERT
          WITH CHECK (
            status = 'pending'
            AND reviewed_at IS NULL
            AND length(btrim(coalesce(email, ''))) BETWEEN 5 AND 160
            AND length(coalesce(name, '')) <= 120
            AND length(coalesce(message, '')) <= 500
            AND length(coalesce(referral_code, '')) <= 32
          )
      $pol$;
    ELSE
      EXECUTE $pol$
        CREATE POLICY "Public can submit access requests"
          ON public.access_requests FOR INSERT
          WITH CHECK (
            status = 'pending'
            AND reviewed_at IS NULL
            AND length(btrim(coalesce(email, ''))) BETWEEN 5 AND 160
            AND length(coalesce(name, '')) <= 120
            AND length(coalesce(message, '')) <= 500
          )
      $pol$;
    END IF;

    CREATE POLICY "admin_update_requests"
      ON public.access_requests FOR UPDATE
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;


-- ─── 3. user_profiles privilege & referral-attribution protection ──────────────
CREATE OR REPLACE FUNCTION public.protect_user_profile_privileges()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_internal_ref boolean := (coalesce(current_setting('lm.internal_referral_rpc', true), '') = '1');
BEGIN
  IF auth.uid() IS NOT NULL AND auth.role() <> 'service_role' AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'user';
      NEW.active := false;
      NEW.allowed_modules := '[]'::jsonb;
      IF to_jsonb(NEW) ? 'study_modules' THEN
        NEW.study_modules := NULL;
      END IF;
      IF to_jsonb(NEW) ? 'can_customize_study' THEN
        NEW.can_customize_study := false;
      END IF;
      IF NOT v_internal_ref THEN
        IF to_jsonb(NEW) ? 'referral_code' THEN NEW.referral_code := NULL; END IF;
        IF to_jsonb(NEW) ? 'referred_by' THEN NEW.referred_by := NULL; END IF;
        IF to_jsonb(NEW) ? 'referred_code_used' THEN NEW.referred_code_used := NULL; END IF;
        IF to_jsonb(NEW) ? 'referred_at' THEN NEW.referred_at := NULL; END IF;
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM OLD.role
         OR NEW.active IS DISTINCT FROM OLD.active
         OR NEW.allowed_modules IS DISTINCT FROM OLD.allowed_modules
         OR (to_jsonb(NEW)->'study_modules') IS DISTINCT FROM (to_jsonb(OLD)->'study_modules')
         OR (to_jsonb(NEW)->'can_customize_study') IS DISTINCT FROM (to_jsonb(OLD)->'can_customize_study')
      THEN
        RAISE EXCEPTION 'Forbidden: Only admins may modify role, activation status, or module/study privileges';
      END IF;

      IF NOT v_internal_ref THEN
        IF (to_jsonb(NEW)->'referral_code') IS DISTINCT FROM (to_jsonb(OLD)->'referral_code')
           OR (to_jsonb(NEW)->'referred_by') IS DISTINCT FROM (to_jsonb(OLD)->'referred_by')
           OR (to_jsonb(NEW)->'referred_code_used') IS DISTINCT FROM (to_jsonb(OLD)->'referred_code_used')
           OR (to_jsonb(NEW)->'referred_at') IS DISTINCT FROM (to_jsonb(OLD)->'referred_at')
        THEN
          RAISE EXCEPTION 'Forbidden: Referral attributes can only be managed via server RPCs';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS tr_protect_user_profile_privileges ON public.user_profiles;
CREATE TRIGGER tr_protect_user_profile_privileges
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_profile_privileges();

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
    PERFORM set_config('lm.internal_referral_rpc', '1', true);
    UPDATE public.user_profiles
       SET referral_code = v_code, updated_at = now()
     WHERE id = v_uid;
  END IF;

  RETURN jsonb_build_object('referral_code', v_code);
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_my_referral_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_my_referral_code() TO authenticated;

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
  v_channel      text := left(coalesce(nullif(btrim(p_channel), ''), 'login_prompt'), 40);
  v_status       text;
  v_safe_short   text := CASE WHEN p_short_apk_url ~* '^https://' THEN left(btrim(p_short_apk_url), 256) ELSE NULL END;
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

  PERFORM set_config('lm.internal_referral_rpc', '1', true);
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
    v_referrer.referral_code, v_channel, v_status, v_safe_short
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

REVOKE ALL ON FUNCTION public.claim_referral_code(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_referral_code(text, text, text) TO authenticated;


-- ─── 4. community_messages: ensure permissive cross-user DELETE stays dropped ─
DO $$
BEGIN
  IF to_regclass('public.community_messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "allow_delete_room_messages" ON public.community_messages;
  END IF;
END $$;


-- ─── 5. delete_user(uuid): fixed search_path = public, auth + Storage cleanup ──
CREATE OR REPLACE FUNCTION public.delete_user(user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: admin only';
  END IF;

  IF user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot delete your own account';
  END IF;

  BEGIN EXECUTE 'DELETE FROM public.ledger_data WHERE user_id = $1' USING delete_user.user_id; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.push_subscriptions WHERE user_id = $1' USING delete_user.user_id; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.app_referrals WHERE referrer_user_id = $1 OR referred_user_id = $1' USING delete_user.user_id; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN
    DELETE FROM storage.objects
    WHERE owner = delete_user.user_id
       OR name LIKE (delete_user.user_id::text || '/%');
  EXCEPTION WHEN undefined_table OR insufficient_privilege THEN NULL;
  END;

  DELETE FROM public.user_profiles WHERE user_profiles.id = delete_user.user_id;
  DELETE FROM auth.users WHERE id = delete_user.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user(uuid) TO authenticated;
