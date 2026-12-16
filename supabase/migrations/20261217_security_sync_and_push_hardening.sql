-- ============================================================================
-- LedgerMate: Security, Storage Bucket, Multi-Device Push & Cache Hardening
-- ============================================================================

-- 1. Create private receipts_vault bucket with MIME allowlist & 10MB file cap
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts_vault',
  'receipts_vault',
  false,
  10485760,
  ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf', 'application/json']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf', 'application/json'];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'receipts_vault_select_own') THEN
    CREATE POLICY "receipts_vault_select_own"
      ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'receipts_vault' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'receipts_vault_insert_own') THEN
    CREATE POLICY "receipts_vault_insert_own"
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'receipts_vault' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'receipts_vault_delete_own') THEN
    CREATE POLICY "receipts_vault_delete_own"
      ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'receipts_vault' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;

-- 2. Prevent cross-tenant poisoning of shared stock_price_cache (read-only for clients)
DO $$
BEGIN
  DROP POLICY IF EXISTS "Authenticated update stock cache" ON public.stock_price_cache;
  DROP POLICY IF EXISTS "Authenticated insert stock cache" ON public.stock_price_cache;
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- 3. Multi-device Web Push Subscriptions + Delivery Retry Columns
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  subscription JSONB NOT NULL,
  device_label TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, endpoint)
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'push_subscriptions' AND policyname = 'push_subscriptions_own_all') THEN
    CREATE POLICY "push_subscriptions_own_all"
      ON public.push_subscriptions FOR ALL TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

DO $$
BEGIN
  ALTER TABLE public.user_scheduled_alerts
    ADD COLUMN IF NOT EXISTS attempts SMALLINT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_error TEXT DEFAULT '';
EXCEPTION WHEN undefined_table THEN NULL;
END $$;
