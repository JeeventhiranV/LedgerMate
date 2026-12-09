-- =============================================================================
-- Migration: 20261209_security_audit_fixes.sql
-- Description: Comprehensive, idempotent RLS, privilege escalation, storage MIME/
--              ownership, function search_path, and safe upvote RPC hardening.
-- Safe to run in Supabase SQL Editor even if optional modules weren't installed.
-- =============================================================================

-- ─── 1. Harden user_profiles INSERT/UPDATE privilege protection ─────────────
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'admin' AND active = true
  )
$$;

DO $$
BEGIN
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION public.protect_user_profile_privileges()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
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
        ELSIF TG_OP = 'UPDATE' THEN
          IF NEW.role IS DISTINCT FROM OLD.role
             OR NEW.active IS DISTINCT FROM OLD.active
             OR NEW.allowed_modules IS DISTINCT FROM OLD.allowed_modules
             OR (to_jsonb(NEW)->'study_modules') IS DISTINCT FROM (to_jsonb(OLD)->'study_modules')
             OR (to_jsonb(NEW)->'can_customize_study') IS DISTINCT FROM (to_jsonb(OLD)->'can_customize_study')
          THEN
            RAISE EXCEPTION 'Forbidden: Only admins may modify role, activation status, or module/study privileges';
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

    DROP POLICY IF EXISTS "admin_all_insert" ON public.user_profiles;
    CREATE POLICY "admin_all_insert"
      ON public.user_profiles FOR INSERT
      WITH CHECK (
        public.is_admin()
        OR (
          auth.uid() = id
          AND role = 'user'
          AND active = false
        )
      );
  END IF;
END $$;

-- ─── 2. Harden access_requests grants (prevent anon UPDATE/SELECT) ─────────
DO $$
BEGIN
  IF to_regclass('public.access_requests') IS NOT NULL THEN
    REVOKE SELECT, UPDATE, DELETE ON public.access_requests FROM anon;
    GRANT INSERT ON public.access_requests TO anon;
    GRANT SELECT, INSERT, UPDATE ON public.access_requests TO authenticated;
  END IF;
END $$;

-- ─── 3. Harden user_feedback & feedback_comments + safe upvote RPC ───────────
DO $$
BEGIN
  IF to_regclass('public.user_feedback') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Users can update feedback or upvote" ON public.user_feedback;
    DROP POLICY IF EXISTS "Users can update own feedback or admin" ON public.user_feedback;
    CREATE POLICY "Users can update own feedback or admin"
      ON public.user_feedback FOR UPDATE
      TO authenticated
      USING (auth.uid() = user_id OR public.is_admin())
      WITH CHECK (auth.uid() = user_id OR public.is_admin());

    DROP POLICY IF EXISTS "Users can delete own feedback or admin" ON public.user_feedback;
    CREATE POLICY "Users can delete own feedback or admin"
      ON public.user_feedback FOR DELETE
      TO authenticated
      USING (auth.uid() = user_id OR public.is_admin());

    CREATE OR REPLACE FUNCTION public.toggle_feedback_upvote(p_feedback_id UUID)
    RETURNS TABLE (upvotes INT, upvoted_by JSONB)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
    DECLARE
      v_uid TEXT := auth.uid()::text;
      v_arr JSONB;
      v_new JSONB;
    BEGIN
      IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required to upvote feedback';
      END IF;

      SELECT COALESCE(f.upvoted_by, '[]'::jsonb)
        INTO v_arr
        FROM public.user_feedback f
       WHERE f.id = p_feedback_id
         FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Feedback item not found';
      END IF;

      IF v_arr @> jsonb_build_array(v_uid) THEN
        SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
          INTO v_new
          FROM jsonb_array_elements_text(v_arr) AS t(elem)
         WHERE elem <> v_uid;
      ELSE
        v_new := v_arr || jsonb_build_array(v_uid);
      END IF;

      UPDATE public.user_feedback f
         SET upvoted_by = v_new,
             upvotes = jsonb_array_length(v_new),
             updated_at = NOW()
       WHERE f.id = p_feedback_id;

      RETURN QUERY SELECT jsonb_array_length(v_new)::INT, v_new;
    END;
    $fn$;

    GRANT EXECUTE ON FUNCTION public.toggle_feedback_upvote(UUID) TO authenticated;
  END IF;

  IF to_regclass('public.feedback_comments') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Authenticated users can add comments" ON public.feedback_comments;
    CREATE POLICY "Authenticated users can add comments"
      ON public.feedback_comments FOR INSERT
      TO authenticated
      WITH CHECK (
        auth.uid() = user_id
        AND (COALESCE(is_official_reply, false) = false OR public.is_admin())
      );
  END IF;
END $$;

-- ─── 4. Harden study_live_rooms policies ─────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.study_live_rooms') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Anyone authenticated can view and join study rooms" ON public.study_live_rooms;
    DROP POLICY IF EXISTS "Authenticated users can view study rooms" ON public.study_live_rooms;
    DROP POLICY IF EXISTS "Authenticated users can create own study rooms" ON public.study_live_rooms;
    DROP POLICY IF EXISTS "Room owners or admins can update study rooms" ON public.study_live_rooms;
    DROP POLICY IF EXISTS "Room owners or admins can delete study rooms" ON public.study_live_rooms;

    CREATE POLICY "Authenticated users can view study rooms"
      ON public.study_live_rooms FOR SELECT
      TO authenticated USING (true);

    CREATE POLICY "Authenticated users can create own study rooms"
      ON public.study_live_rooms FOR INSERT
      TO authenticated WITH CHECK (auth.uid() = created_by);

    CREATE POLICY "Room owners or admins can update study rooms"
      ON public.study_live_rooms FOR UPDATE
      TO authenticated
      USING (auth.uid() = created_by OR public.is_admin())
      WITH CHECK (auth.uid() = created_by OR public.is_admin());

    CREATE POLICY "Room owners or admins can delete study rooms"
      ON public.study_live_rooms FOR DELETE
      TO authenticated
      USING (auth.uid() = created_by OR public.is_admin());
  END IF;
END $$;

-- ─── 5. Harden stock_price_cache (no delete for non-admins) ──────────────────
DO $$
BEGIN
  IF to_regclass('public.stock_price_cache') IS NOT NULL THEN
    DROP POLICY IF EXISTS "stock_price_cache_write" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "stock_price_cache_insert" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "stock_price_cache_update" ON public.stock_price_cache;
    DROP POLICY IF EXISTS "stock_price_cache_admin_delete" ON public.stock_price_cache;

    CREATE POLICY "stock_price_cache_insert"
      ON public.stock_price_cache FOR INSERT
      TO authenticated
      WITH CHECK (price IS NOT NULL AND price >= 0);

    CREATE POLICY "stock_price_cache_update"
      ON public.stock_price_cache FOR UPDATE
      TO authenticated
      USING (true)
      WITH CHECK (price IS NOT NULL AND price >= 0);

    CREATE POLICY "stock_price_cache_admin_delete"
      ON public.stock_price_cache FOR DELETE
      TO authenticated
      USING (public.is_admin());
  END IF;
END $$;

-- ─── 6. Harden community_badges (only admins/service_role award badges) ──────
DO $$
BEGIN
  IF to_regclass('public.community_badges') IS NOT NULL THEN
    DROP POLICY IF EXISTS "System awards" ON public.community_badges;
    CREATE POLICY "System awards"
      ON public.community_badges FOR INSERT
      TO authenticated
      WITH CHECK (public.is_admin());
  END IF;
END $$;

-- ─── 7. Harden study-materials storage bucket (no SVG, UID folder ownership) ─
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY[
     'application/pdf',
     'application/msword',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'text/plain',
     'text/markdown',
     'text/javascript',
     'text/x-python',
     'application/json',
     'image/png',
     'image/jpeg',
     'image/webp'
   ]
 WHERE id = 'study-materials';

DROP POLICY IF EXISTS "study_materials_bucket_auth_insert" ON storage.objects;
CREATE POLICY "study_materials_bucket_auth_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'study-materials'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "study_materials_bucket_auth_update" ON storage.objects;
CREATE POLICY "study_materials_bucket_auth_update"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'study-materials'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );

DROP POLICY IF EXISTS "study_materials_bucket_auth_delete" ON storage.objects;
CREATE POLICY "study_materials_bucket_auth_delete"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'study-materials'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );

-- ─── 8. Harden clean_stale_ephemeral_data() search_path & execute grants ─────
DO $$
BEGIN
  IF to_regclass('public.community_messages') IS NOT NULL AND to_regclass('public.study_live_rooms') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION public.clean_stale_ephemeral_data()
    RETURNS VOID
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
    BEGIN
      DELETE FROM public.community_messages
       WHERE created_at < NOW() - INTERVAL '45 days'
         AND room_id IN (SELECT id FROM public.community_chat_rooms WHERE slug LIKE 'temp-%');

      UPDATE public.study_live_rooms
         SET active_users_count = 0,
             pomodoro_status = '{"state":"idle","timeRemaining":1500,"cycle":1}'::jsonb
       WHERE updated_at < NOW() - INTERVAL '1 day';
    END;
    $fn$;

    REVOKE ALL ON FUNCTION public.clean_stale_ephemeral_data() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.clean_stale_ephemeral_data() TO service_role;
  END IF;
END $$;
