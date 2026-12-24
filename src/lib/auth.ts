import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AuthUser, PendingVerification } from '../types';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
)?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientInstance;
}

function requireClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.'
    );
  }
  return client;
}

export function deriveUsernameFromEmail(email: string): string {
  const base = email.split('@')[0] || 'Friend';
  return base
    .replace(/[._-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 24);
}

export function mapSupabaseUser(user: User): AuthUser {
  const meta = user.user_metadata as
    | { username?: string; full_name?: string; name?: string; avatar_url?: string }
    | undefined;
  const email = user.email || '';
  const rawProvider = user.app_metadata?.provider;
  const provider: AuthUser['provider'] = rawProvider === 'google' ? 'google' : 'email';

  return {
    id: user.id,
    username:
      meta?.username?.trim() ||
      meta?.full_name?.trim() ||
      meta?.name?.trim() ||
      deriveUsernameFromEmail(email),
    email,
    provider,
    avatarUrl: meta?.avatar_url,
    verifiedAt: user.email_confirmed_at || new Date().toISOString(),
  };
}

export async function getCurrentSessionUser(): Promise<AuthUser | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) return null;
    return mapSupabaseUser(data.session.user);
  } catch {
    return null;
  }
}

export async function startSignUp(params: {
  username: string;
  email: string;
  password: string;
}): Promise<
  | { ok: true; status: 'authenticated'; user: AuthUser }
  | { ok: true; status: 'verify'; pending: PendingVerification; notice: string }
  | { ok: false; error: string }
> {
  const username = params.username.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (username.length < 2) {
    return { ok: false, error: 'Please enter a username (at least 2 characters).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  try {
    const supabase = requireClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username },
        emailRedirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) return { ok: false, error: error.message };

    if (data.session?.user) {
      return {
        ok: true,
        status: 'authenticated',
        user: mapSupabaseUser(data.session.user),
      };
    }

    return {
      ok: true,
      status: 'verify',
      pending: {
        mode: 'signup',
        username,
        email,
      },
      notice: `Verification code sent to ${email}.`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sign up failed.' };
  }
}

export async function startLogin(params: {
  email: string;
  password: string;
}): Promise<
  | { ok: true; status: 'authenticated'; user: AuthUser }
  | { ok: true; status: 'verify'; pending: PendingVerification; notice: string }
  | { ok: false; error: string }
> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, error: 'Enter your password.' };
  }

  try {
    const supabase = requireClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      // If account exists but email isn't verified yet, resend real verification code & open VerifyScreen
      if (/email not confirmed/i.test(error.message)) {
        await supabase.auth.resend({ type: 'signup', email }).catch(() => undefined);
        return {
          ok: true,
          status: 'verify',
          pending: {
            mode: 'signup',
            username: deriveUsernameFromEmail(email),
            email,
          },
          notice: `Email not confirmed yet. A fresh code was sent to ${email}.`,
        };
      }
      return { ok: false, error: error.message };
    }

    if (!data.user) {
      return { ok: false, error: 'Sign-in did not return a user session.' };
    }

    return {
      ok: true,
      status: 'authenticated',
      user: mapSupabaseUser(data.user),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sign-in failed.' };
  }
}

export async function startEmailOtpLogin(
  rawEmail: string
): Promise<
  | { ok: true; pending: PendingVerification; notice: string }
  | { ok: false; error: string }
> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter your email address above first to receive a one-time code.' };
  }

  try {
    const supabase = requireClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (error) return { ok: false, error: error.message };

    return {
      ok: true,
      pending: {
        mode: 'otp',
        username: deriveUsernameFromEmail(email),
        email,
      },
      notice: `One-time code sent to ${email}.`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to send email code.' };
  }
}

export async function startGoogleOAuth(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const supabase = requireClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Google sign-in failed.' };
  }
}

export async function requestPasswordReset(
  rawEmail: string
): Promise<{ ok: boolean; message: string }> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: 'Enter your email address above first, then tap Forgot Password.' };
  }

  try {
    const supabase = requireClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname,
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: `Password reset email sent to ${email}.` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Password reset failed.' };
  }
}

export async function resendVerificationCode(
  pending: PendingVerification
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const supabase = requireClient();
    const { error } =
      pending.mode === 'signup'
        ? await supabase.auth.resend({ type: 'signup', email: pending.email })
        : await supabase.auth.signInWithOtp({
            email: pending.email,
            options: { shouldCreateUser: false },
          });
    if (error) return { ok: false, error: error.message };
    return { ok: true, message: `New code sent to ${pending.email}.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not resend code.' };
  }
}

export async function verifyOtpCode(
  pending: PendingVerification,
  code: string
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const clean = code.replace(/\D/g, '');
  if (clean.length < 6) {
    return { ok: false, error: 'Enter the full verification code from your email.' };
  }

  try {
    const supabase = requireClient();
    const { data, error } = await supabase.auth.verifyOtp({
      email: pending.email,
      token: clean,
      type: pending.mode === 'signup' ? 'signup' : 'email',
    });
    if (error) return { ok: false, error: error.message };
    if (!data.user) {
      return { ok: false, error: 'Verification succeeded but no user was returned.' };
    }
    return { ok: true, user: mapSupabaseUser(data.user) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Verification failed.' };
  }
}

export async function signOutUser(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase.auth.signOut().catch(() => undefined);
}
