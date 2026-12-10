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

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-cron-secret',
};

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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const cronSecret = Deno.env.get('CRON_PUSH_SECRET') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const reqCron = req.headers.get('x-cron-secret') || '';
    const reqAuth = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');

    const authorized = (cronSecret && reqCron === cronSecret) || (serviceKey && reqAuth === serviceKey);
    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS });
    }

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey);

    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT')!,
      Deno.env.get('VAPID_PUBLIC_KEY')!,
      Deno.env.get('VAPID_PRIVATE_KEY')!,
    );

    const nowIso = new Date().toISOString();
    const { data: dueAlerts, error: fetchErr } = await supabase
      .from('user_scheduled_alerts')
      .select('user_id, id, title, body, route_url, trigger_at')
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
    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, push_subscription')
      .in('id', userIds)
      .not('push_subscription', 'is', null);

    const subByUser = new Map<string, webpush.PushSubscription>();
    (profiles || []).forEach((p) => {
      if (p.push_subscription) subByUser.set(p.id, p.push_subscription);
    });

    let dispatched = 0;
    for (const alert of dueAlerts) {
      const sub = subByUser.get(alert.user_id);
      if (sub) {
        try {
          const payload = JSON.stringify({
            title: String(alert.title || 'LedgerMate Reminder').slice(0, 120),
            body: String(alert.body || '').slice(0, 500),
            icon: './assets/icons/icon-192.png',
            badge: './assets/icons/icon-192.png',
            tag: String(alert.id || 'lm-sched').slice(0, 64),
            url: sanitizeRelativeUrl(alert.route_url),
          });
          await webpush.sendNotification(sub, payload);
          dispatched++;
        } catch (pushErr) {
          console.warn('[dispatch-scheduled-push] Failed push for', alert.id, pushErr);
        }
      }

      await supabase
        .from('user_scheduled_alerts')
        .update({ sent: true, sent_at: nowIso })
        .eq('user_id', alert.user_id)
        .eq('id', alert.id);
    }

    return new Response(JSON.stringify({ ok: true, dispatched }), { headers: CORS });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[dispatch-scheduled-push]', msg);
    return new Response(JSON.stringify({ error: 'Internal scheduled push error' }), { status: 500, headers: CORS });
  }
});
