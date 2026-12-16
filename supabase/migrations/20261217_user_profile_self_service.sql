-- ============================================================================
-- LedgerMate: Enterprise Self-Service Profile & Account Security Migration
-- ============================================================================
-- Safe & idempotent: can be executed repeatedly in Supabase SQL Editor.
-- Adds self-service profile attributes to public.user_profiles while keeping
-- privilege-escalation protections intact, and provides delete_own_account().

-- 1. Ensure extended self-service profile columns exist
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS bio TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS avatar_color TEXT DEFAULT 'indigo',
  ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS preferred_currency TEXT DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS fy_start_month SMALLINT DEFAULT 4;

-- Add gentle length/range checks safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_profiles_fy_start_month_check'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_fy_start_month_check
      CHECK (fy_start_month >= 1 AND fy_start_month <= 12);
  END IF;
END $$;

-- 2. Ensure users can read and update their own profile row
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_profiles'
      AND policyname = 'user_profiles_select_own'
  ) THEN
    CREATE POLICY "user_profiles_select_own"
      ON public.user_profiles FOR SELECT
      USING (auth.uid() = id OR public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'user_profiles'
        AND policyname = 'user_profiles_update_own'
  ) THEN
    CREATE POLICY "user_profiles_update_own"
      ON public.user_profiles FOR UPDATE
      USING (auth.uid() = id OR public.is_admin())
      WITH CHECK (auth.uid() = id OR public.is_admin());
  END IF;
END $$;

-- 3. Allow authenticated user to permanently delete ONLY their own account & data
CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to delete account'
      USING ERRCODE = '42501';
  END IF;

  -- Remove cloud user data rows cleanly across LedgerMate Finance & Study Hub tables
  BEGIN EXECUTE 'DELETE FROM public.ledger_data WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.user_scheduled_alerts WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.receipts_vault WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.stock_transactions WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.stock_holdings WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.stock_portfolios WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.push_subscriptions WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.study_progress WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.study_streak WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.study_goals WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.study_notes WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.study_reviews WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;
  BEGIN EXECUTE 'DELETE FROM public.study_workspace_state WHERE user_id = $1' USING v_uid; EXCEPTION WHEN undefined_table THEN NULL; END;

  -- Remove user-owned Supabase Storage objects (receipts_vault / study-materials)
  BEGIN
    DELETE FROM storage.objects
    WHERE owner = v_uid
       OR name LIKE (v_uid::text || '/%');
  EXCEPTION WHEN undefined_table OR insufficient_privilege THEN NULL;
  END;

  DELETE FROM public.user_profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
