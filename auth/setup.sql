  -- ═══════════════════════════════════════════════════════════════════════════
  --  LedgerMate — Supabase Setup SQL
  --  Run this in: Supabase Dashboard → SQL Editor → Run All
  -- ═══════════════════════════════════════════════════════════════════════════


  -- ─── 1. user_profiles ───────────────────────────────────────────────────────
  --  One row per auth.users entry.
  --  First user to sign up is auto-promoted to admin and activated.
  --  All subsequent signups are active=false (pending admin approval).

  CREATE TABLE IF NOT EXISTS public.user_profiles (
    id               uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email            text        NOT NULL,
    display_name     text,
    role             text        NOT NULL DEFAULT 'user',     -- 'user' | 'admin'
    active           boolean     NOT NULL DEFAULT false,      -- admin must approve
    allowed_modules  jsonb       NOT NULL DEFAULT '[]'::jsonb, -- [] = all modules
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
  );

  CREATE INDEX IF NOT EXISTS user_profiles_role_idx   ON public.user_profiles (role);
  CREATE INDEX IF NOT EXISTS user_profiles_active_idx ON public.user_profiles (active);


  -- ─── 2. Helper: is_admin() ─────────────────────────────────────────────────
  --  SECURITY DEFINER so it bypasses RLS when called inside policies.
  --  Returns true if the calling user has role='admin' AND active=true.

  CREATE OR REPLACE FUNCTION public.is_admin()
  RETURNS boolean AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin' AND active = true
    )
  $$ LANGUAGE sql SECURITY DEFINER STABLE;


  -- ─── 3. Row-Level Security for user_profiles ────────────────────────────────

  ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

  -- Drop any stale policies before recreating
  DROP POLICY IF EXISTS "user_own_profile_select"   ON public.user_profiles;
  DROP POLICY IF EXISTS "admin_all_select"          ON public.user_profiles;
  DROP POLICY IF EXISTS "admin_all_insert"          ON public.user_profiles;
  DROP POLICY IF EXISTS "admin_all_update"          ON public.user_profiles;
  DROP POLICY IF EXISTS "admin_all_delete"          ON public.user_profiles;
  DROP POLICY IF EXISTS "users_can_read_own"        ON public.user_profiles;
  DROP POLICY IF EXISTS "Users can read own profile" ON public.user_profiles;

  -- Every authenticated user can read their own profile
  CREATE POLICY "user_own_profile_select"
    ON public.user_profiles FOR SELECT
    USING (auth.uid() = id);

  -- Admins can read all profiles
  CREATE POLICY "admin_all_select"
    ON public.user_profiles FOR SELECT
    USING (public.is_admin());

  -- Admins (or auto-provisioner creating inactive user row) can insert profiles
  CREATE POLICY "admin_all_insert"
    ON public.user_profiles FOR INSERT
    WITH CHECK (
      public.is_admin()
      OR (auth.uid() = id AND role = 'user' AND active = false)
    );

  -- Admins can update any profile (approve, role change, module access)
  CREATE POLICY "admin_all_update"
    ON public.user_profiles FOR UPDATE
    USING (public.is_admin() OR auth.uid() = id)
    WITH CHECK (public.is_admin() OR auth.uid() = id);

  -- Admins can deactivate / remove profiles
  CREATE POLICY "admin_all_delete"
    ON public.user_profiles FOR DELETE
    USING (public.is_admin());


  -- ─── 4. Trigger: auto-create profile on signup ──────────────────────────────
  --  First user → admin + active=true  (bootstraps the system)
  --  All others → user + active=false  (pending approval)

  CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
  AS $$
  DECLARE
    existing_count integer;
  BEGIN
    SELECT COUNT(*) INTO existing_count FROM public.user_profiles;

    INSERT INTO public.user_profiles (id, email, display_name, role, active)
    VALUES (
      NEW.id,
      NEW.email,
      COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
      CASE WHEN existing_count = 0 THEN 'admin' ELSE 'user' END,
      CASE WHEN existing_count = 0 THEN true    ELSE false  END
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
  END;
  $$;

  DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
  CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


  -- ─── 5. access_requests (optional self-registration flow) ───────────────────

  CREATE TABLE IF NOT EXISTS public.access_requests (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text        NOT NULL,
    email       text        NOT NULL,
    message     text,
    status      text        NOT NULL DEFAULT 'pending',  -- pending | approved | rejected
    created_at  timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz
  );

  CREATE UNIQUE INDEX IF NOT EXISTS access_requests_email_idx
    ON public.access_requests (lower(email));
  CREATE INDEX IF NOT EXISTS access_requests_status_idx
    ON public.access_requests (status);

  ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;

  DROP POLICY IF EXISTS "Public can submit access requests"   ON public.access_requests;
  DROP POLICY IF EXISTS "Users can view own access request"   ON public.access_requests;
  DROP POLICY IF EXISTS "admin_read_all_requests"             ON public.access_requests;
  DROP POLICY IF EXISTS "admin_update_requests"               ON public.access_requests;

  -- Anyone can submit a request (constrained to initial pending state & length bounds)
  CREATE POLICY "Public can submit access requests"
    ON public.access_requests FOR INSERT
    WITH CHECK (
      status = 'pending'
      AND reviewed_at IS NULL
      AND length(btrim(coalesce(email, ''))) BETWEEN 5 AND 160
      AND length(coalesce(name, '')) <= 120
      AND length(coalesce(message, '')) <= 500
    );

  -- Authenticated users read their own request
  CREATE POLICY "Users can view own access request"
    ON public.access_requests FOR SELECT
    USING (auth.role() = 'authenticated' AND lower(auth.jwt() ->> 'email') = lower(email));

  -- Admins read + update all requests
  CREATE POLICY "admin_read_all_requests"
    ON public.access_requests FOR SELECT
    USING (public.is_admin());

  CREATE POLICY "admin_update_requests"
    ON public.access_requests FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());


  -- ─── 6. Grants ──────────────────────────────────────────────────────────────

  GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles   TO authenticated;
  GRANT INSERT                         ON public.access_requests TO anon;
  GRANT SELECT, INSERT, UPDATE         ON public.access_requests TO authenticated;


  -- ═══════════════════════════════════════════════════════════════════════════
  --  FIRST-RUN NOTES
  --  1. Run this entire script in SQL Editor.
  --  2. The first account to sign up becomes admin automatically.
  --  3. All subsequent accounts are pending until approved in Admin Panel.
  --  4. In Auth → Settings: optionally disable public signups for invite-only.
  -- ═══════════════════════════════════════════════════════════════════════════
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

  -- Explicitly delete cloud sync data & owned storage objects
  BEGIN EXECUTE 'DELETE FROM public.ledger_data WHERE user_id = $1' USING delete_user.user_id; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN
    DELETE FROM storage.objects
    WHERE owner = delete_user.user_id
       OR name LIKE (delete_user.user_id::text || '/%');
  EXCEPTION WHEN undefined_table OR insufficient_privilege THEN NULL;
  END;
  DELETE FROM public.user_profiles WHERE user_profiles.id = delete_user.user_id;

  -- Delete auth user (cascades any remaining FK references)
  DELETE FROM auth.users WHERE id = delete_user.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user(uuid) TO authenticated;


-- ─── Study Hub Phase 2: per-user module access ─────────────────────────────
-- Run this block in Supabase SQL Editor when upgrading from initial setup:

-- study_modules controls which Study Hub sections each user can access.
-- NULL  = all study modules accessible (backward-compatible default)
-- '[]'  = no study access at all
-- '["java","dsa"]' = only those specific modules allowed
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS study_modules jsonb DEFAULT NULL;

-- Track which app (ledger vs study) an access request came from.
ALTER TABLE public.access_requests
  ADD COLUMN IF NOT EXISTS app text NOT NULL DEFAULT 'ledger';



-- Backfill missing user_profiles for any auth.users with no profile
INSERT INTO public.user_profiles (id, email, display_name, role, active)
SELECT
  u.id,
  u.email,
  COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
  'user',
  false   -- pending admin approval
FROM auth.users u
LEFT JOIN public.user_profiles p ON p.id = u.id
WHERE p.id IS NULL;



-- Recreate the trigger cleanly
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE existing_count integer;
BEGIN
  SELECT COUNT(*) INTO existing_count FROM public.user_profiles;
  INSERT INTO public.user_profiles (id, email, display_name, role, active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email,''), '@', 1)),
    CASE WHEN existing_count = 0 THEN 'admin' ELSE 'user' END,
    CASE WHEN existing_count = 0 THEN true    ELSE false  END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();



-- ─── Daily Learning Tracker tables ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.lm_config_master (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     uuid        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  config_type text        NOT NULL,
  code        text        NOT NULL,
  label       text        NOT NULL,
  parent_code text,
  sort_order  int         DEFAULT 0,
  is_active   boolean     DEFAULT true,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now(),
  UNIQUE (user_id, config_type, code)
);
ALTER TABLE public.lm_config_master ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lm_config_master_user" ON public.lm_config_master;
CREATE POLICY "lm_config_master_user" ON public.lm_config_master
  FOR ALL USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.lm_daily_learning (
  id                      uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id                 uuid        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  activity_date           date        NOT NULL,
  category_code           text,
  subcategory_code        text,
  activity_type_code      text,
  topic_name              text        NOT NULL,
  description             text,
  time_spent_mins         int,
  difficulty_code         text,
  source_code             text,
  status_code             text        DEFAULT 'not_started',
  priority_code           text        DEFAULT 'medium',
  target_date             date,
  actual_completion_date  date,
  learning_outcome        text,
  reference_link          text,
  remarks                 text,
  is_revision_required    boolean     DEFAULT false,
  revision_date           date,
  revision_status         text,
  revision_notes          text,
  created_at              timestamptz DEFAULT now(),
  updated_at              timestamptz DEFAULT now()
);
ALTER TABLE public.lm_daily_learning ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lm_daily_learning_user" ON public.lm_daily_learning;
CREATE POLICY "lm_daily_learning_user" ON public.lm_daily_learning
  FOR ALL USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.lm_coding_tracker (
  id                  uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id             uuid        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  practice_date       date        NOT NULL,
  platform_code       text,
  problem_name        text        NOT NULL,
  difficulty_code     text,
  category_code       text,
  time_taken_mins     int,
  solution_available  boolean     DEFAULT false,
  revision_required   boolean     DEFAULT false,
  notes               text,
  reference_link      text,
  status_code         text        DEFAULT 'completed',
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);
ALTER TABLE public.lm_coding_tracker ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lm_coding_tracker_user" ON public.lm_coding_tracker;
CREATE POLICY "lm_coding_tracker_user" ON public.lm_coding_tracker
  FOR ALL USING (auth.uid() = user_id);
