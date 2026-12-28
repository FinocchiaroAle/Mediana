import type { SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseEnv(): {
  readonly url: string;
  readonly anonKey: string;
  readonly smtpEnabled: boolean;
  readonly configured: boolean;
} {
  const env = (import.meta as unknown as { readonly env?: Record<string, string | undefined> }).env ?? {};
  const url = (env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const smtpEnabled = env.VITE_SUPABASE_SMTP_ENABLED === 'true';
  return {
    url,
    anonKey,
    smtpEnabled,
    configured: url.length > 0 && anonKey.length > 0,
  };
}

/**
 * Strictly lazy-loads `@supabase/supabase-js` only when Supabase env vars exist and cloud calls run.
 * Keeps initial bundle well under 250 KB compressed.
 */
export async function getLazySupabaseClient(): Promise<SupabaseClient | null> {
  const cfg = getSupabaseEnv();
  if (!cfg.configured) return null;
  if (cachedClient !== null) return cachedClient;
  const mod = await import('@supabase/supabase-js');
  cachedClient = mod.createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}
