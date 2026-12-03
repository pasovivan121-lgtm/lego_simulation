/**
 * POST /api/ai-copilot — Vercel Serverless Function (Node runtime).
 *
 * The only place GEMINI_API_KEY is ever read. The browser never sees it:
 *  - the caller must present a valid Supabase access token (`Authorization: Bearer ...`)
 *  - we verify it with `supabase.auth.getUser(token)` (never trust the client)
 *  - we rate-limit per user per minute
 *  - all Gemini calls happen server-side
 *
 * Required environment variables (Vercel → Settings → Environment Variables):
 *   GEMINI_API_KEY                (secret, server only)
 *   SUPABASE_URL                  (or VITE_SUPABASE_URL is reused if present)
 *   SUPABASE_ANON_KEY             (or VITE_SUPABASE_ANON_KEY)
 *   SUPABASE_SERVICE_ROLE_KEY     (optional, server only, not used for auth checks)
 */

import { createClient } from '@supabase/supabase-js';

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (key: string, value: string) => void;
  end: () => void;
}

type Mode = 'route' | 'analyze';

const ALLOWED_MODES: Mode[] = ['route', 'analyze'];

/** UI model picks → real Gemini models (kept server-side so the mapping can change freely). */
const MODEL_MAP: Record<string, string> = {
  'gemini-4-hydrogen': 'gemini-2.5-flash',
  'gemini-4-argon': 'gemini-2.5-flash',
  'gemini-4-carbon': 'gemini-2.5-pro',
  'gemini-3.5-flash-lite': 'gemini-2.5-flash-lite',
};

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 12;
const MAX_INPUT_CHARS = 60_000;

const buckets = new Map<string, number[]>();

function rateLimited(userId: string): boolean {
  const now = Date.now();
  const hits = (buckets.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX_REQUESTS) {
    buckets.set(userId, hits);
    return true;
  }
  hits.push(now);
  buckets.set(userId, hits);
  if (buckets.size > 5000) {
    for (const [key, times] of buckets) {
      if (times.every((t) => now - t > RATE_WINDOW_MS)) buckets.delete(key);
    }
  }
  return false;
}

function header(req: ApiRequest, name: string): string | null {
  const value = req.headers[name] ?? req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

async function callGemini(model: string, systemInstruction: string, input: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured on the server');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: input }] }],
      generationConfig: { temperature: 0.45, maxOutputTokens: 3072 },
    }),
  });

  const payload = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string };
  };

  if (!response.ok) {
    throw new Error(payload.error?.message || `Gemini request failed (${response.status})`);
  }

  const text = (payload.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!text) throw new Error('Gemini returned an empty response');
  return text;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    res.status(500).json({ error: 'Server auth is not configured' });
    return;
  }

  const authHeader = header(req, 'authorization') ?? '';
  const token = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: missing access token' });
    return;
  }

  // Verify the JWT with Supabase — never trust a user id sent by the client.
  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData?.user) {
    res.status(401).json({ error: 'Unauthorized: invalid or expired session' });
    return;
  }

  const userId = userData.user.id;
  if (rateLimited(userId)) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({ error: 'Rate limit reached — try again in a minute.' });
    return;
  }

  const body = (typeof req.body === 'string' ? safeJson(req.body) : req.body) as
    | { mode?: string; model?: string; systemInstruction?: string; input?: string }
    | undefined;

  const mode = body?.mode as Mode | undefined;
  const input = body?.input;
  if (!mode || !ALLOWED_MODES.includes(mode) || typeof input !== 'string' || !input.trim()) {
    res.status(400).json({ error: 'Body must be { mode: "route" | "analyze", input: string }' });
    return;
  }
  if (input.length > MAX_INPUT_CHARS) {
    res.status(413).json({ error: 'Prompt too large' });
    return;
  }

  const model = MODEL_MAP[body?.model ?? ''] ?? MODEL_MAP['gemini-4-hydrogen'];
  const systemInstruction =
    typeof body?.systemInstruction === 'string' && body.systemInstruction.trim()
      ? body.systemInstruction.slice(0, 4000)
      : mode === 'route'
        ? 'You are an expert FLL / Robotics for Bulgaria Pybricks coach. Return one ```python code block.'
        : 'You are a senior SPIKE Prime control-systems engineer. Diagnose telemetry and propose fixes.';

  try {
    const text = await callGemini(model, systemInstruction, input);
    res.status(200).json({ text, model });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI request failed';
    res.status(502).json({ error: message });
  }
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
