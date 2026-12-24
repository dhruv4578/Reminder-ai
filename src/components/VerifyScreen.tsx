import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, RotateCw, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import type { AuthUser, PendingVerification, ThemeMode } from '../types';
import { resendVerificationCode, verifyOtpCode } from '../lib/auth';
import { haptics } from '../lib/haptics';
import { ThemeSplash } from './ThemeSplash';

type UnlockStage = 'row' | 'grid' | 'merge' | 'confirmed';
type CodeLength = 6 | 8;

interface VerifyScreenProps {
  pending: PendingVerification;
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  onBack: () => void;
  onResent: (toastMsg: string) => void;
  onVerified: (user: AuthUser) => void;
}

const STAGE_W = 304;
const STAGE_H = 148;

function getLayout(len: CodeLength) {
  if (len === 6) {
    return {
      boxW: 42,
      boxH: 52,
      rowOffsets: [
        { x: -120, y: 0 },
        { x: -72, y: 0 },
        { x: -24, y: 0 },
        { x: 24, y: 0 },
        { x: 72, y: 0 },
        { x: 120, y: 0 },
      ],
      gridOffsets: [
        { x: -58, y: -34 },
        { x: 0, y: -34 },
        { x: 58, y: -34 },
        { x: -58, y: 34 },
        { x: 0, y: 34 },
        { x: 58, y: 34 },
      ],
      perimeter: { x: 94, y: 40, width: 116, height: 68 },
    };
  }
  return {
    boxW: 32,
    boxH: 48,
    rowOffsets: [
      { x: -129.5, y: 0 },
      { x: -92.5, y: 0 },
      { x: -55.5, y: 0 },
      { x: -18.5, y: 0 },
      { x: 18.5, y: 0 },
      { x: 55.5, y: 0 },
      { x: 92.5, y: 0 },
      { x: 129.5, y: 0 },
    ],
    gridOffsets: [
      { x: -69, y: -33 },
      { x: -23, y: -33 },
      { x: 23, y: -33 },
      { x: 69, y: -33 },
      { x: -69, y: 33 },
      { x: -23, y: 33 },
      { x: 23, y: 33 },
      { x: 69, y: 33 },
    ],
    perimeter: { x: 83, y: 41, width: 138, height: 66 },
  };
}

export const VerifyScreen: React.FC<VerifyScreenProps> = ({
  pending,
  theme,
  onThemeChange,
  onBack,
  onResent,
  onVerified,
}) => {
  const [codeLen, setCodeLen] = useState<CodeLength>(6);
  const [digits, setDigits] = useState<string[]>(() => Array(6).fill(''));
  const [stage, setStage] = useState<UnlockStage>('row');
  const [error, setError] = useState<string | null>(null);
  const [resendSec, setResendSec] = useState(30);
  const [resending, setResending] = useState(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const verifyingRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const layout = getLayout(codeLen);

  useEffect(() => {
    inputRefs.current[0]?.focus();
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, [codeLen]);

  useEffect(() => {
    if (resendSec <= 0 || stage !== 'row') return;
    const id = window.setInterval(() => setResendSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [resendSec, stage]);

  const switchCodeLength = (nextLen: CodeLength) => {
    if (stage !== 'row' || nextLen === codeLen) return;
    haptics.tick();
    setError(null);
    setCodeLen(nextLen);
    setDigits(Array(nextLen).fill(''));
  };

  const runUnlockSequence = useCallback(
    async (fullCode: string, activeLen: CodeLength) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setError(null);

      // Verify against real Supabase Auth before triggering emerald confirmation
      const res = await verifyOtpCode(pending, fullCode);
      if (!res.ok) {
        verifyingRef.current = false;
        haptics.warning();
        setError(res.error);
        setDigits(Array(activeLen).fill(''));
        setStage('row');
        window.setTimeout(() => inputRefs.current[0]?.focus(), 60);
        return;
      }

      // Stage 1: Row -> Grid + glowing coral/crimson connecting perimeter
      haptics.light();
      setStage('grid');

      // Stage 2: Collapse/merge inward into one centered rounded square
      const t1 = window.setTimeout(() => {
        haptics.tick();
        setStage('merge');
      }, 780);

      // Stage 3: Emerald green border + animated checkmark + "Code confirmed"
      const t2 = window.setTimeout(() => {
        haptics.success();
        setStage('confirmed');
      }, 1180);

      // Smoothly enter main app
      const t3 = window.setTimeout(() => {
        onVerified(res.user);
      }, 2550);

      timersRef.current.push(t1, t2, t3);
    },
    [pending, onVerified]
  );

  const updateDigit = (index: number, raw: string) => {
    if (stage !== 'row') return;
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle multi-digit paste (auto-upgrade 6 -> 8 if user pastes an 8-digit Supabase code)
    if (clean.length > 1) {
      const targetLen: CodeLength = clean.length >= 8 ? 8 : codeLen;
      if (targetLen !== codeLen) setCodeLen(targetLen);
      const next = Array(targetLen).fill('');
      for (let i = 0; i < targetLen; i++) next[i] = clean[i] || '';
      setDigits(next);
      haptics.tick();
      if (next.every((d) => d.length === 1)) {
        runUnlockSequence(next.join(''), targetLen);
      } else {
        const firstEmpty = next.findIndex((d) => !d);
        inputRefs.current[firstEmpty === -1 ? targetLen - 1 : firstEmpty]?.focus();
      }
      return;
    }

    haptics.tick();
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    setError(null);

    if (index < codeLen - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    if (next.length === codeLen && next.every((d) => d.length === 1)) {
      inputRefs.current[index]?.blur();
      runUnlockSequence(next.join(''), codeLen);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (stage !== 'row') return;
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < codeLen - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 8);
    if (!pasted) return;
    updateDigit(0, pasted);
  };

  const handleResend = async () => {
    if (resendSec > 0 || resending || stage !== 'row') return;
    setResending(true);
    setError(null);
    haptics.tick();
    try {
      const res = await resendVerificationCode(pending);
      if (!res.ok) {
        haptics.warning();
        setError(res.error);
        return;
      }
      setResendSec(30);
      setDigits(Array(codeLen).fill(''));
      onResent(res.message);
      inputRefs.current[0]?.focus();
    } finally {
      setResending(false);
    }
  };

  const isConfirmed = stage === 'confirmed';

  return (
    <div
      className="ambient-canvas min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-6"
      style={{
        paddingTop: 'max(20px, var(--safe-top))',
        paddingBottom: 'max(20px, var(--safe-bottom))',
      }}
    >
      {/* Top Bar */}
      <div className="w-full max-w-[420px] flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={onBack}
          disabled={stage !== 'row'}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3 h-10 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)] disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-slate-950">
            <Zap className="h-4 w-4 stroke-[2.6]" aria-hidden="true" />
          </div>
          <ThemeSplash theme={theme} onChange={onThemeChange} />
        </div>
      </div>

      {/* Main OTP Verification Card */}
      <div className="relative w-full max-w-[420px] glass-strong rounded-[30px] p-5 sm:p-8 border border-[var(--glass-border-strong)] text-center overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        <AnimatePresence mode="wait">
          {!isConfirmed ? (
            <motion.div
              key="head-confirm"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="space-y-1.5"
            >
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] px-3 py-1 text-[10.5px] font-semibold text-[var(--accent-today)] mb-1">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Supabase Email Verification</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Confirm it&apos;s you
              </h1>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)] max-w-[300px] mx-auto">
                Enter the {codeLen}-digit code we just sent. It unlocks the moment it&apos;s full.
              </p>
              <p className="text-[11px] font-medium text-[var(--text-muted)] truncate">
                {pending.email}
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="head-confirmed"
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 24 }}
              className="space-y-1.5"
            >
              <h1 className="text-2xl font-bold tracking-tight text-[#10B981]">
                Code confirmed
              </h1>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Welcome back, {pending.username}
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Exact 3-Stage Animation Stage: Row -> Grid (coral perimeter) -> Merge -> Emerald Checkmark */}
        <div
          className="relative mx-auto my-6 flex items-center justify-center"
          style={{ width: STAGE_W, height: STAGE_H, maxWidth: '100%' }}
        >
          <svg
            viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <AnimatePresence>
              {stage === 'grid' && (
                <motion.rect
                  key={`coral-perimeter-${codeLen}`}
                  x={layout.perimeter.x}
                  y={layout.perimeter.y}
                  width={layout.perimeter.width}
                  height={layout.perimeter.height}
                  rx="16"
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  exit={{ opacity: 0, scale: 0.4 }}
                  transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    transformOrigin: `${STAGE_W / 2}px ${STAGE_H / 2}px`,
                    filter: 'drop-shadow(0 0 8px rgba(244, 63, 94, 0.85))',
                  }}
                />
              )}
            </AnimatePresence>
          </svg>

          {Array.from({ length: codeLen }, (_, idx) => {
            const target =
              stage === 'row'
                ? layout.rowOffsets[idx]
                : stage === 'grid'
                  ? layout.gridOffsets[idx]
                  : { x: 0, y: 0 };

            return (
              <motion.div
                key={`${codeLen}-${idx}`}
                initial={false}
                animate={{
                  x: target.x,
                  y: target.y,
                  scale: stage === 'merge' ? 0.92 : stage === 'confirmed' ? 0.6 : 1,
                  opacity: stage === 'confirmed' ? 0 : 1,
                }}
                transition={{
                  type: 'spring',
                  stiffness: stage === 'grid' ? 320 : 380,
                  damping: stage === 'grid' ? 24 : 28,
                }}
                style={{ width: layout.boxW, height: layout.boxH }}
                className={`absolute flex items-center justify-center rounded-xl border transition-colors ${
                  stage === 'grid'
                    ? 'border-[#F43F5E]/80 bg-[#F43F5E]/10 shadow-[0_0_18px_rgba(244,63,94,0.28)]'
                    : stage === 'merge'
                      ? 'border-[var(--accent-today)] bg-[var(--accent-today-soft)]'
                      : digits[idx]
                        ? 'border-[var(--accent-today)] bg-[var(--accent-today-soft)] shadow-[0_0_14px_rgba(6,182,212,0.24)]'
                        : 'border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)]'
                }`}
              >
                <input
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  maxLength={8}
                  value={stage === 'merge' || stage === 'confirmed' ? '' : digits[idx] || ''}
                  disabled={stage !== 'row'}
                  onChange={(e) => updateDigit(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  onPaste={handlePaste}
                  aria-label={`Digit ${idx + 1} of ${codeLen}`}
                  className={`h-full w-full bg-transparent text-center font-bold tabular-nums text-[var(--text-primary)] focus:outline-none caret-[var(--accent-today)] ${
                    codeLen === 8 ? 'text-lg' : 'text-xl'
                  }`}
                />
              </motion.div>
            );
          })}

          <AnimatePresence>
            {(stage === 'merge' || stage === 'confirmed') && (
              <motion.div
                key="merged-square"
                initial={{ scale: 0.72, opacity: 0 }}
                animate={{
                  scale: stage === 'confirmed' ? 1 : 0.88,
                  opacity: 1,
                }}
                transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                className={`pointer-events-none absolute flex h-[86px] w-[86px] items-center justify-center rounded-[24px] border-2 ${
                  stage === 'confirmed'
                    ? 'border-[#10B981] bg-[#10B981]/16 shadow-[0_0_38px_rgba(16,185,129,0.52),inset_0_0_16px_rgba(16,185,129,0.24)]'
                    : 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)]'
                }`}
              >
                {stage === 'confirmed' && (
                  <motion.div
                    initial={{ scale: 0.4, opacity: 0, rotate: -18 }}
                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 20, delay: 0.06 }}
                    className="flex items-center justify-center text-[#10B981]"
                  >
                    <Check className="h-11 w-11 stroke-[3]" aria-hidden="true" />
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="mb-4 rounded-xl border border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] px-3 py-2 text-xs text-[var(--accent-overdue)]"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {!isConfirmed ? (
            <motion.div
              key="foot-controls"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-2.5"
            >
              <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Didn&apos;t get it?</span>
                <button
                  type="button"
                  disabled={resendSec > 0 || resending || stage !== 'row'}
                  onClick={handleResend}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-today)] disabled:text-[var(--text-muted)] disabled:cursor-not-allowed"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {resendSec > 0 ? `Resend in ${resendSec}s` : resending ? 'Sending…' : 'Resend Code'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                disabled={stage !== 'row'}
                onClick={() => switchCodeLength(codeLen === 6 ? 8 : 6)}
                className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline-offset-2 hover:underline disabled:opacity-40"
              >
                {codeLen === 6 ? 'Received an 8-digit code?' : 'Switch back to 6-digit code'}
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="foot-secure"
              initial={{ opacity: 0, y: 10, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 26, delay: 0.14 }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] px-4 py-1.5 text-xs font-bold text-[#10B981]"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Checked and secure</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
