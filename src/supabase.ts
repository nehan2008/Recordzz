import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseEnabled = Boolean(url && publishableKey);

export const supabase = supabaseEnabled
  ? createClient<Database>(url!, publishableKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      realtime: { params: { eventsPerSecond: 10 } },
    })
  : null;

type AuthSettingsResponse = {
  external?: Record<string, boolean | undefined>;
};

export async function isGoogleOAuthEnabled(): Promise<boolean | null> {
  if (!url || !publishableKey) return false;
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
    });
    if (!res.ok) return null;
    const settings = (await res.json()) as AuthSettingsResponse;
    if (settings.external && typeof settings.external.google === 'boolean') {
      return settings.external.google;
    }
    return null;
  } catch {
    return null;
  }
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.',
    );
  }

  const googleEnabled = await isGoogleOAuthEnabled();
  if (googleEnabled === false) {
    throw new Error(
      'Google OAuth is not enabled in the Supabase dashboard yet. Enable Authentication → Providers → Google and add this site to Redirect URLs.',
    );
  }

  const baseUrl = import.meta.env.BASE_URL || '/';
  const redirectTo = baseUrl.startsWith('/')
    ? new URL(baseUrl, window.location.origin).toString()
    : new URL(baseUrl, window.location.href).toString();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });

  if (error) {
    if (/provider is not enabled|unsupported provider/i.test(error.message)) {
      throw new Error(
        'Google OAuth is not enabled in the Supabase dashboard yet. Enable Authentication → Providers → Google and add this site to Redirect URLs.',
      );
    }
    throw error;
  }

  if (data?.url) {
    window.location.assign(data.url);
  }
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export function consumeAuthRedirectError(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const rawDesc =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');

  if (!rawDesc) return null;

  const cleanUrl = `${window.location.pathname}`;
  window.history.replaceState({}, document.title, cleanUrl);

  const decoded = decodeURIComponent(rawDesc.replace(/\+/g, ' '));
  if (/provider is not enabled|unsupported provider/i.test(decoded)) {
    return 'Google OAuth is not enabled in the Supabase dashboard yet. Enable Authentication → Providers → Google and configure Google OAuth credentials.';
  }
  return `Google sign-in could not complete: ${decoded}`;
}
