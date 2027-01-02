// @ts-nocheck — Deno URL imports are not resolvable by Node TS checker
/**
 * Supabase Edge Function: dispatch-scheduled-push
 * Dispatches due scheduled Web Push notifications for Desktop & iOS PWAs.
 * Triggered periodically (e.g. every 5 minutes via pg_cron + pg_net).
 *
 * Security: Requires either valid x-cron-secret header matching CRON_PUSH_SECRET
 * OR service_role bearer JWT.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'https://esm.sh/web-push@3.6.7';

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
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, content-type, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !origin || ALLOWED_ORIGINS.has(origin);
}

function sanitizeRelativeUrl(url: unknown): string {
  if (typeof url === 'string') {
    const trimmed = url.trim();
    if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
        trimmed.startsWith('./') ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('?')) {
      return trimmed;
    }
  }
  return './?route=notifications';
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  const CORS = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  if (!isAllowedOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), { status: 403, headers: CORS });
  }

  try {
    const cronSecret = Deno.env.get('CRON_PUSH_SECRET') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    if (!supabaseUrl || !serviceKey) {
      return new Response(JSON.stringify({ error: 'Server Supabase environment not configured' }), { status: 500, headers: CORS });
    }

    const reqCron = req.headers.get('x-cron-secret') || '';
    const reqAuth = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');

    const authorized = timingSafeEqualStr(reqCron, cronSecret) || timingSafeEqualStr(reqAuth, serviceKey);
    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS });
    }

    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || '';
    const vapidPub = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPriv = Deno.env.get('VAPID_PRIVATE_KEY') || '';
    if (!vapidSubject || !vapidPub || !vapidPriv) {
      return new Response(JSON.stringify({ error: 'Server push environment not configured' }), { status: 500, headers: CORS });
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    webpush.setVapidDetails(vapidSubject, vapidPub, vapidPriv);

    const nowIso = new Date().toISOString();
    const { data: dueAlerts, error: fetchErr } = await supabase
      .from('user_scheduled_alerts')
      .select('user_id, id, title, body, route_url, trigger_at, attempts')
      .eq('sent', false)
      .lte('trigger_at', nowIso)
      .limit(100);

    if (fetchErr) {
      return new Response(JSON.stringify({ error: fetchErr.message }), { status: 500, headers: CORS });
    }

    if (!dueAlerts || dueAlerts.length === 0) {
      return new Response(JSON.stringify({ ok: true, dispatched: 0 }), { headers: CORS });
    }

    const userIds = Array.from(new Set(dueAlerts.map((a) => a.user_id)));
    const subsByUser = new Map<string, webpush.PushSubscription[]>();

    // Prefer multi-device push_subscriptions table when available, falling back cleanly
    const multiRes = await supabase
      .from('push_subscriptions')
      .select('user_id, endpoint, subscription')
      .in('user_id', userIds);
    if (!multiRes.error && Array.isArray(multiRes.data)) {
      multiRes.data.forEach((row) => {
        if (!row.subscription) return;
        const arr = subsByUser.get(row.user_id) || [];
        arr.push(row.subscription);
        subsByUser.set(row.user_id, arr);
      });
    }

    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, push_subscription')
      .in('id', userIds)
      .not('push_subscription', 'is', null);

    (profiles || []).forEach((p) => {
      if (!p.push_subscription) return;
      const arr = subsByUser.get(p.id) || [];
      if (!arr.some((s) => s.endpoint === p.push_subscription.endpoint)) {
        arr.push(p.push_subscription);
      }
      subsByUser.set(p.id, arr);
    });

    let dispatched = 0;
    for (const alert of dueAlerts) {
      const subs = subsByUser.get(alert.user_id) || [];
      const payload = JSON.stringify({
        title: String(alert.title || 'LedgerMate Reminder').slice(0, 120),
        body: String(alert.body || '').slice(0, 500),
        icon: './assets/icons/icon-192.png',
        badge: './assets/icons/icon-192.png',
        tag: String(alert.id || 'lm-sched').slice(0, 64),
        url: sanitizeRelativeUrl(alert.route_url),
      });

      let deliveredAny = false;
      let lastErr = '';
      for (const sub of subs) {
        try {
          await webpush.sendNotification(sub, payload);
          deliveredAny = true;
          dispatched++;
        } catch (pushErr: unknown) {
          const status = Number((pushErr as { statusCode?: number })?.statusCode || 0);
          lastErr = pushErr instanceof Error ? pushErr.message : String(pushErr);
          // Prune permanently expired endpoints (HTTP 404 / 410 Gone)
          if ((status === 404 || status === 410) && sub.endpoint) {
            await supabase
              .from('push_subscriptions')
              .delete()
              .eq('user_id', alert.user_id)
              .eq('endpoint', sub.endpoint);
          }
          console.warn('[dispatch-scheduled-push] Failed push for', alert.id, lastErr);
        }
      }

      const nextAttempts = Number(alert.attempts || 0) + 1;
      if (deliveredAny || nextAttempts >= 5) {
        await supabase
          .from('user_scheduled_alerts')
          .update({ sent: true, sent_at: nowIso, attempts: nextAttempts, last_error: deliveredAny ? '' : (lastErr || 'No active push subscription') })
          .eq('user_id', alert.user_id)
          .eq('id', alert.id);
      } else {
        await supabase
          .from('user_scheduled_alerts')
          .update({ attempts: nextAttempts, last_error: lastErr || 'No active push subscription' })
          .eq('user_id', alert.user_id)
          .eq('id', alert.id);
      }
    }

    return new Response(JSON.stringify({ ok: true, dispatched }), { headers: CORS });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[dispatch-scheduled-push]', msg);
    return new Response(JSON.stringify({ error: 'Internal scheduled push error' }), { status: 500, headers: CORS });
  }
});
