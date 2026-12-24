import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import type { AuthUser, PendingVerification, ThemeMode } from '../types';
import {
  isSupabaseConfigured,
  requestPasswordReset,
  startEmailOtpLogin,
  startGoogleOAuth,
  startLogin,
  startSignUp,
} from '../lib/auth';
import { haptics } from '../lib/haptics';
import { ThemeSplash } from './ThemeSplash';

interface AuthScreenProps {
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  onRequireVerify: (pending: PendingVerification, toastMsg?: string) => void;
  onAuthenticated: (user: AuthUser) => void;
}

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'transparent' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  const labels = ['Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['#F43F5E', '#F59E0B', '#06B6D4', '#10B981'];
  const idx = Math.max(0, Math.min(3, score - 1));
  return { score, label: labels[idx], color: colors[idx] };
}

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.45c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.03-4.38 3.03-7.48 0-.72-.06-1.41-.18-2.08H12z"
    />
    <path
      fill="#34A853"
      d="M12 22c2.74 0 5.04-.91 6.72-2.46l-3.3-2.56c-.91.61-2.07.98-3.42.98-2.63 0-4.86-1.78-5.66-4.17H2.93v2.63A10 10 0 0 0 12 22z"
    />
    <path
      fill="#4A90E2"
      d="M6.34 13.79a6 6 0 0 1 0-3.58V7.58H2.93a10 10 0 0 0 0 8.84l3.41-2.63z"
    />
    <path
      fill="#FBBC05"
      d="M12 6.04c1.49 0 2.83.51 3.88 1.52l2.91-2.91C17.03 2.99 14.74 2 12 2A10 10 0 0 0 2.93 7.58l3.41 2.63C7.14 7.82 9.37 6.04 12 6.04z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  theme,
  onThemeChange,
  onRequireVerify,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Sign up fields
  const [signupUsername, setSignupUsername] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPw, setShowSignupPw] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const pwStrength = useMemo(() => getPasswordStrength(signupPassword), [signupPassword]);

  const switchMode = (next: 'login' | 'signup') => {
    haptics.tick();
    setError(null);
    setInfo(null);
    setMode(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await startLogin({ email: loginEmail, password: loginPassword });
      if (!res.ok) {
        haptics.warning();
        setError(res.error);
        return;
      }
      if (res.status === 'verify') {
        haptics.light();
        onRequireVerify(res.pending, res.notice);
        return;
      }
      haptics.success();
      onAuthenticated(res.user);
    } finally {
      setBusy(false);
    }
  };

  const handleOtpLogin = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await startEmailOtpLogin(loginEmail);
      if (!res.ok) {
        haptics.warning();
        setError(res.error);
        return;
      }
      haptics.light();
      onRequireVerify(res.pending, res.notice);
    } finally {
      setBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await startSignUp({
        username: signupUsername,
        email: signupEmail,
        password: signupPassword,
      });
      if (!res.ok) {
        haptics.warning();
        setError(res.error);
        return;
      }
      if (res.status === 'authenticated') {
        haptics.success();
        onAuthenticated(res.user);
        return;
      }
      haptics.light();
      onRequireVerify(res.pending, res.notice);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    haptics.light();
    try {
      const res = await startGoogleOAuth();
      if (!res.ok) {
        haptics.warning();
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setInfo(null);
    haptics.tick();
    const res = await requestPasswordReset(loginEmail);
    if (res.ok) setInfo(res.message);
    else setError(res.message);
  };

  const renderLoginForm = (prefix: string) => (
    <form onSubmit={handleLoginSubmit} className="flex flex-col gap-3.5" noValidate>
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Sign In
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Access your reminders, streaks & AI briefings
        </p>
      </div>

      {/* Glass Google OAuth button */}
      <button
        type="button"
        disabled={busy || !isSupabaseConfigured}
        onClick={handleGoogleOAuth}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] hover:bg-[var(--glass-bg-hover)] py-3 text-xs font-semibold text-[var(--text-primary)] transition-colors min-h-[44px] active:scale-[0.98] disabled:opacity-50"
      >
        <GoogleMark />
        <span>Continue with Google</span>
      </button>

      <div className="flex items-center gap-2.5 text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
        <span className="h-px flex-1 bg-[var(--glass-border)]" />
        <span>or email</span>
        <span className="h-px flex-1 bg-[var(--glass-border)]" />
      </div>

      <div className="space-y-2.5">
        <div>
          <label htmlFor={`${prefix}-login-email`} className="sr-only">
            Email address
          </label>
          <div className="relative flex items-center">
            <Mail className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id={`${prefix}-login-email`}
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] pl-9 pr-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-today)] focus:outline-none min-h-[44px]"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${prefix}-login-pw`} className="sr-only">
            Password
          </label>
          <div className="relative flex items-center">
            <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id={`${prefix}-login-pw`}
              name="password"
              type={showLoginPw ? 'text' : 'password'}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] pl-9 pr-10 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-today)] focus:outline-none min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => setShowLoginPw((v) => !v)}
              aria-label={showLoginPw ? 'Hide password' : 'Show password'}
              className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {showLoginPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          disabled={busy}
          onClick={handleOtpLogin}
          className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--accent-today)] transition-colors disabled:opacity-50"
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Use email code</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleForgotPassword}
          className="font-medium text-[var(--accent-today)] hover:underline disabled:opacity-50"
        >
          Forgot Password?
        </button>
      </div>

      {!isSupabaseConfigured && (
        <p role="alert" className="rounded-xl border border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] px-3 py-2 text-xs text-[var(--accent-overdue)]">
          Missing Supabase environment variables in .env.
        </p>
      )}
      {error && mode === 'login' && (
        <p role="alert" className="rounded-xl border border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] px-3 py-2 text-xs text-[var(--accent-overdue)]">
          {error}
        </p>
      )}
      {info && mode === 'login' && (
        <p role="status" className="rounded-xl border border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] px-3 py-2 text-xs text-[var(--accent-upcoming)]">
          {info}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !isSupabaseConfigured}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#06B6D4] via-[#0EA5A4] to-[#10B981] py-3 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(6,182,212,0.36)] active:scale-[0.98] transition-transform disabled:opacity-50 min-h-[46px]"
      >
        <span>{busy ? 'Signing in…' : 'Sign In'}</span>
        <ArrowRight className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
      </button>
    </form>
  );

  const renderSignupForm = (prefix: string) => (
    <form onSubmit={handleSignupSubmit} className="flex flex-col gap-3.5" noValidate>
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Create Account
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Start organizing College, YouTube & Personal deadlines
        </p>
      </div>

      <div className="space-y-2.5">
        <div>
          <label htmlFor={`${prefix}-su-user`} className="sr-only">
            Username
          </label>
          <div className="relative flex items-center">
            <User className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id={`${prefix}-su-user`}
              name="username"
              type="text"
              autoComplete="name"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={signupUsername}
              onChange={(e) => setSignupUsername(e.target.value)}
              placeholder="Username (e.g. Dhruv)"
              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] pl-9 pr-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-today)] focus:outline-none min-h-[44px]"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${prefix}-su-email`} className="sr-only">
            Email address
          </label>
          <div className="relative flex items-center">
            <Mail className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id={`${prefix}-su-email`}
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={signupEmail}
              onChange={(e) => setSignupEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] pl-9 pr-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-today)] focus:outline-none min-h-[44px]"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${prefix}-su-pw`} className="sr-only">
            Password
          </label>
          <div className="relative flex items-center">
            <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id={`${prefix}-su-pw`}
              name="new-password"
              type={showSignupPw ? 'text' : 'password'}
              autoComplete="new-password"
              enterKeyHint="done"
              required
              value={signupPassword}
              onChange={(e) => setSignupPassword(e.target.value)}
              placeholder="Create password (6+ chars)"
              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] pl-9 pr-10 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-today)] focus:outline-none min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => setShowSignupPw((v) => !v)}
              aria-label={showSignupPw ? 'Hide password' : 'Show password'}
              className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {showSignupPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>

          {signupPassword.length > 0 && (
            <div className="mt-2 space-y-1">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className="h-1.5 rounded-full transition-all duration-200"
                    style={{
                      backgroundColor:
                        step <= pwStrength.score ? pwStrength.color : 'var(--glass-border-strong)',
                    }}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-[var(--text-muted)]">Password strength</span>
                <span className="font-semibold" style={{ color: pwStrength.color }}>
                  {pwStrength.label}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {error && mode === 'signup' && (
        <p role="alert" className="rounded-xl border border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] px-3 py-2 text-xs text-[var(--accent-overdue)]">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !isSupabaseConfigured}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#06B6D4] via-[#0EA5A4] to-[#10B981] py-3 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(16,185,129,0.34)] active:scale-[0.98] transition-transform disabled:opacity-50 min-h-[46px]"
      >
        <span>{busy ? 'Creating…' : 'Sign Up'}</span>
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </button>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
        <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-upcoming)]" aria-hidden="true" />
        <span>Email verification secured by Supabase Auth</span>
      </div>
    </form>
  );

  return (
    <div
      className="ambient-canvas min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-6"
      style={{
        paddingTop: 'max(20px, var(--safe-top))',
        paddingBottom: 'max(20px, var(--safe-bottom))',
      }}
    >
      {/* Top Bar Brand + Theme Splash */}
      <div className="w-full max-w-[780px] flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.38)]">
            <Zap className="h-4.5 w-4.5 stroke-[2.6]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-none flex items-center gap-1.5">
              <span>PulseRemind</span>
              <span className="rounded-md border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--accent-today)]">
                AI
              </span>
            </div>
            <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
              {isSupabaseConfigured ? 'Secured by Supabase Auth' : 'Supabase Auth not configured'}
            </p>
          </div>
        </div>
        <ThemeSplash theme={theme} onChange={onThemeChange} />
      </div>

      {/* Desktop / Tablet Split-Panel Sliding Overlay (>= 640px) */}
      <div className="hidden sm:block relative w-full max-w-[780px] min-h-[520px] overflow-hidden rounded-[30px] glass-strong border border-[var(--glass-border-strong)] shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        <div className="grid grid-cols-2 min-h-[520px]">
          <motion.div
            animate={{
              opacity: mode === 'login' ? 1 : 0.2,
              x: mode === 'login' ? 0 : -18,
            }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            aria-hidden={mode !== 'login'}
            className={`flex flex-col justify-center p-8 lg:p-10 ${mode !== 'login' ? 'pointer-events-none select-none' : ''}`}
          >
            {renderLoginForm('desk')}
          </motion.div>

          <motion.div
            animate={{
              opacity: mode === 'signup' ? 1 : 0.2,
              x: mode === 'signup' ? 0 : 18,
            }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            aria-hidden={mode !== 'signup'}
            className={`flex flex-col justify-center p-8 lg:p-10 ${mode !== 'signup' ? 'pointer-events-none select-none' : ''}`}
          >
            {renderSignupForm('desk')}
          </motion.div>
        </div>

        {/* Sliding Frosted Overlay Panel */}
        <motion.aside
          initial={false}
          animate={{ x: mode === 'login' ? '100%' : '0%' }}
          transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }}
          className="absolute inset-y-0 left-0 z-20 w-1/2 overflow-hidden flex flex-col items-center justify-center p-9 text-center backdrop-blur-2xl border-white/15 bg-gradient-to-br from-[#06B6D4]/26 via-[#0B1726]/82 to-[#10B981]/24 light:from-[#0891B2]/22 light:via-white/82 light:to-[#059669]/22"
          style={{
            borderLeft: mode === 'login' ? '1px solid rgba(255,255,255,0.14)' : 'none',
            borderRight: mode === 'signup' ? '1px solid rgba(255,255,255,0.14)' : 'none',
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(6,182,212,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.18) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />

          <AnimatePresence mode="wait">
            {mode === 'login' ? (
              <motion.div
                key="overlay-hello"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.22 }}
                className="relative z-10 max-w-[240px] space-y-4"
              >
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] px-3 py-1 text-[10.5px] font-semibold text-[var(--accent-today)]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>New here?</span>
                </span>
                <h2 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                  HELLO, FRIEND!
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Turn messy WhatsApp notices, voice notes, and deadlines into calm urgency cards — offline first.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--glass-border-strong)] bg-white/10 light:bg-slate-900/8 px-7 py-2.5 text-sm font-bold text-[var(--text-primary)] hover:bg-white/18 transition-colors active:scale-95 min-h-[44px]"
                >
                  <span>Create Account</span>
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="overlay-welcome"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.22 }}
                className="relative z-10 max-w-[240px] space-y-4"
              >
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] px-3 py-1 text-[10.5px] font-semibold text-[var(--accent-upcoming)]">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  <span>Already have one?</span>
                </span>
                <h2 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                  WELCOME BACK!
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Keep your streak alive, track focus timers, and export native .ics alarms in one tap.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--glass-border-strong)] bg-white/10 light:bg-slate-900/8 px-7 py-2.5 text-sm font-bold text-[var(--text-primary)] hover:bg-white/18 transition-colors active:scale-95 min-h-[44px]"
                >
                  <span>Sign In</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.aside>
      </div>

      {/* Mobile Portrait Card (< 640px) */}
      <div className="sm:hidden w-full max-w-[420px] glass-strong rounded-[28px] p-5 border border-[var(--glass-border-strong)] space-y-4">
        <div className="relative grid grid-cols-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-1">
          {(
            [
              { id: 'login', label: 'Sign In' },
              { id: 'signup', label: 'Create Account' },
            ] as const
          ).map((t) => {
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchMode(t.id)}
                className={`relative z-10 rounded-xl py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                  active ? 'text-slate-950' : 'text-[var(--text-secondary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="auth-mobile-tab"
                    transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            initial={{ opacity: 0, x: mode === 'login' ? -18 : 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: mode === 'login' ? 18 : -18 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          >
            {mode === 'login' ? renderLoginForm('mob') : renderSignupForm('mob')}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
