// Runtime setup flags. All VITE_ values are public (they end up in the browser).

const env = import.meta.env as Record<string, string | undefined>;

export const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
export const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();

// Development-only switch. Never set this in production.
export const mockMode = env.VITE_MOCK_MODE === 'true';

const PLACEHOLDER_URL = 'your-project-ref';
const PLACEHOLDER_KEY = 'your-anon-public-key';

function looksLikeUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Read the "role" claim of a Supabase JWT without checking the signature.
function jwtRole(token: string): string | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const padded = part.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(padded)) as { role?: string };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

export const keyIsServiceRole = jwtRole(supabaseAnonKey) === 'service_role';

export const hasSupabaseValues =
  looksLikeUrl(supabaseUrl) &&
  !supabaseUrl.includes(PLACEHOLDER_URL) &&
  supabaseAnonKey.length > 20 &&
  !supabaseAnonKey.includes(PLACEHOLDER_KEY);

// True when the app must show the setup message instead of running.
export const setupMissing = !mockMode && (!hasSupabaseValues || keyIsServiceRole);

export const backendMode: 'supabase' | 'mock' = mockMode ? 'mock' : 'supabase';
