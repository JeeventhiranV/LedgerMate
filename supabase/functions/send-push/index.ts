// @ts-nocheck — Deno URL imports are not resolvable by VS Code's Node TS checker
/**
 * Supabase Edge Function: send-push
 * Sends a Web Push notification to a specific user's subscribed devices.
 *
 * Secrets required (Dashboard → Project Settings → Edge Functions → Secrets):
 *   VAPID_PRIVATE_KEY   your generated private key
 *   VAPID_PUBLIC_KEY    your generated public key
 *   VAPID_SUBJECT       mailto:kishorkumarr@uncia.ai
 *
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected automatically by Supabase.
 *
 * DB migration (SQL Editor, run once):
 *   ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS push_subscription JSONB;
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush          from 'https://esm.sh/web-push@3.6.7';

const ALLOWED_ORIGINS = new Set([
  'https://jeeventhiranv.github.io',
  'http://localhost:8080',
  'http://localhost:3000',
  'http://127.0.0.1:8080',
]);

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://jeeventhiranv.github.io';
  return {
    'Access-Control-Allow-Origin' : allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary'                        : 'Origin',
  };
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !origin || ALLOWED_ORIGINS.has(origin);
}

Deno.serve(async (req: Request) => {
  const CORS = getCorsHeaders(req);

  /* Pre-flight */
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  if (!isAllowedOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), { status: 403, headers: CORS });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) {
      return new Response(JSON.stringify({ error: 'Server environment not configured' }), { status: 500, headers: CORS });
    }

    /* ── Auth: verify the caller's JWT ── */
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt        = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS });
    }
    const supabase   = createClient(supabaseUrl, serviceKey);

    const { data: { user }, error: authErr } = await supabase.auth.getUser(jwt);
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS });
    }

    /* ── Parse request body ── */
    const { userId, title, body, url, tag } = await req.json() as {
      userId: string;
      title : string;
      body  : string;
      url   : string;
      tag   : string;
    };

    /* Users can only push to themselves */
    if (userId !== user.id) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: CORS });
    }

    /* ── Verify active profile & load push subscription from DB ── */
    const { data: profile, error: dbErr } = await supabase
      .from('user_profiles')
      .select('active, push_subscription')
      .eq('id', userId)
      .single();

    if (!profile || profile.active !== true) {
      return new Response(JSON.stringify({ error: 'Account inactive or pending approval' }), { status: 403, headers: CORS });
    }

    if (dbErr || !profile?.push_subscription) {
      return new Response(
        JSON.stringify({ error: 'No push subscription found for this user' }),
        { status: 404, headers: CORS }
      );
    }

    /* ── Configure VAPID ── */
    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT')!,
      Deno.env.get('VAPID_PUBLIC_KEY')!,
      Deno.env.get('VAPID_PRIVATE_KEY')!,
    );

    /* ── Send the push ── */
    let safeUrl = './';
    if (typeof url === 'string') {
      const trimmedUrl = url.trim();
      if ((trimmedUrl.startsWith('/') && !trimmedUrl.startsWith('//')) ||
          trimmedUrl.startsWith('./') ||
          trimmedUrl.startsWith('#') ||
          trimmedUrl.startsWith('?')) {
        safeUrl = trimmedUrl;
      }
    }
    const payload = JSON.stringify({
      title: String(title || 'LedgerMate').slice(0, 120),
      body : String(body  || '').slice(0, 500),
      icon : './assets/icons/icon-192.png',
      badge: './assets/icons/icon-192.png',
      tag  : String(tag   || 'lm-notif').slice(0, 64),
      url  : safeUrl,
    });

    await webpush.sendNotification(
      profile.push_subscription as webpush.PushSubscription,
      payload
    );

    return new Response(JSON.stringify({ ok: true }), { headers: CORS });

  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[send-push]', msg);
    return new Response(JSON.stringify({ error: 'Internal push dispatch error' }), { status: 500, headers: CORS });
  }
});
