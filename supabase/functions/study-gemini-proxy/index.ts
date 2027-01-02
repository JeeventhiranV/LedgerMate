// @ts-nocheck — Deno URL imports resolved at Supabase Edge runtime
/**
 * Supabase Edge Function: study-gemini-proxy
 * Server-side proxy for Study Hub Voice Mock Interviewer critiques so users do
 * not need to expose a Google Gemini API key in browser localStorage.
 *
 * Secret required:
 *   supabase secrets set GEMINI_API_KEY=your_gemini_key
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !origin || ALLOWED_ORIGINS.has(origin);
}

Deno.serve(async (req: Request) => {
  const CORS = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }
  if (!isAllowedOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) {
      return new Response(JSON.stringify({ error: 'Server environment not configured' }), {
        status: 500,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const { data: { user }, error: authErr } = await supabase.auth.getUser(jwt);
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const { data: prof } = await supabase
      .from('user_profiles')
      .select('active')
      .eq('id', user.id)
      .maybeSingle();
    if (!prof || prof.active !== true) {
      return new Response(JSON.stringify({ error: 'Account inactive or pending approval' }), {
        status: 403,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'Server GEMINI_API_KEY not configured' }), {
        status: 503,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json().catch(() => ({})) as {
      question?: string;
      transcript?: string;
      durationSecs?: number;
      wpm?: number;
      fillerCount?: number;
    };

    const question = String(body.question || '').trim().slice(0, 600);
    const transcript = String(body.transcript || '').trim().slice(0, 8000);
    if (!transcript) {
      return new Response(JSON.stringify({ error: 'Transcript is required' }), {
        status: 400,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const promptText = `You are a Lead Software Architect and Bar Raiser conducting a Senior Engineer interview.
Question asked: "${question}"
Candidate Spoken Answer Transcript: "${transcript}"
Answer Duration: ${Number(body.durationSecs) || 0} seconds. Speaking Pace: ${Number(body.wpm) || 0} WPM. Filler words detected: ${Number(body.fillerCount) || 0}.

Please provide:
1. Overall Candidate Rating (1 to 10) and hiring recommendation (Strong Hire / Leaning Hire / Leaning No).
2. Content Accuracy & Depth (technical trade-offs, architecture correctness, STAR structure).
3. Verbal Delivery & Communication Critique (conciseness, pacing, filler words).
4. Ideal 60-Second Model Answer (how a Staff Engineer would answer this).`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
      }),
    });

    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: 'Upstream AI error', status: upstream.status }), {
        status: 502,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const resJson = await upstream.json();
    const reply = resJson?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from model';

    return new Response(JSON.stringify({ ok: true, reply, model: 'gemini-1.5-flash' }), {
      status: 200,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Internal proxy error' }), {
      status: 500,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
});
