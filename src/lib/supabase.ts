import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client.
 *
 * Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are exposed here.
 * Both are safe to ship because every table is protected by strict RLS
 * (see supabase/schema.sql) — the anon key grants nothing on its own.
 * Service-role keys and the Gemini key live ONLY on the serverless functions.
 */
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/**
 * Human-readable reason the browser client cannot exist, or null when it can.
 * The auth modal shows this verbatim so a missing key never looks like a
 * dead button.
 */
export const supabaseConfigProblem: string | null = (() => {
  const missing: string[] = [];
  if (!url) missing.push('VITE_SUPABASE_URL');
  if (!anonKey) missing.push('VITE_SUPABASE_ANON_KEY');
  if (missing.length > 0) {
    return `Missing ${missing.join(' / ')} in the environment. Paste the value into .env (that variable is empty right now) and restart the dev server.`;
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url!)) {
    return `VITE_SUPABASE_URL is not a Supabase project URL (expected https://<project-ref>.supabase.co, got "${url}").`;
  }
  if (!anonKey!.startsWith('eyJ') && !anonKey!.startsWith('sb_publishable_')) {
    return 'VITE_SUPABASE_ANON_KEY does not look like a Supabase key (expected a legacy JWT starting with "eyJ" or a new publishable key starting with "sb_publishable_").';
  }
  return null;
})();

export const isSupabaseConfigured = supabaseConfigProblem === null;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      realtime: { params: { eventsPerSecond: 8 } },
    })
  : null;

export const SUPABASE_BUCKET = 'project-assets';

// ---------------------------------------------------------------------------
// Row types (mirror supabase/schema.sql)
// ---------------------------------------------------------------------------
export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string | null;
  role: string;
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  competition: string | null;
  invite_code: string;
  created_by: string;
  created_at: string;
}

export interface TeamMemberRow {
  team_id: string;
  user_id: string;
  role: 'captain' | 'member';
  joined_at: string;
  profiles?: Profile | null;
}

export interface TeamMessage {
  id: string;
  team_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles?: Profile | null;
}

export interface ProjectRow {
  id: string;
  team_id: string;
  name: string;
  preset: string | null;
  table_config: unknown;
  mat_url: string | null;
  mission_models: unknown;
  robot_config: unknown;
  updated_at: string;
}

/** Access token for calling our own serverless API with `Authorization: Bearer`. */
export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Upload a mat / model / attachment into the team-private bucket at
 * `{team_id}/{project_id}/{filename}`. Storage RLS enforces membership.
 */
export async function uploadTeamAsset(
  teamId: string,
  projectId: string,
  file: File | Blob,
  filename: string
): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured');
  const safeName = filename.replace(/[^\w.\-]+/g, '_').slice(0, 80);
  const objectPath = `${teamId}/${projectId}/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .upload(objectPath, file, { cacheControl: '3600', upsert: false, contentType: file.type || undefined });
  if (error) throw error;
  return objectPath;
}

/** Private bucket: hand out a short-lived signed URL instead of a public one. */
export async function signAssetUrl(objectPath: string, expiresSec = 3600): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .createSignedUrl(objectPath, expiresSec);
  if (error) return null;
  return data.signedUrl;
}

/** Human-friendly Supabase auth errors. */
export function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Wrong email or password. Please try again.';
  if (m.includes('email not confirmed')) return 'Confirm your email address, then sign in.';
  if (m.includes('user already registered')) return 'That email already has an account — sign in instead.';
  if (m.includes('password should be at least')) return 'Password is too short (minimum 8 characters).';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Wait a minute and retry.';
  if (m.includes('invalid email')) return 'That email address looks invalid.';
  return message;
}

export interface PasswordCheck {
  ok: boolean;
  errors: string[];
}

/** Minimum 8 characters with mixed case and a number. */
export function validatePassword(password: string): PasswordCheck {
  const errors: string[] = [];
  if (password.length < 8) errors.push('at least 8 characters');
  if (!/[a-z]/.test(password)) errors.push('a lowercase letter');
  if (!/[A-Z]/.test(password)) errors.push('an uppercase letter');
  if (!/[0-9]/.test(password)) errors.push('a number');
  return { ok: errors.length === 0, errors };
}
