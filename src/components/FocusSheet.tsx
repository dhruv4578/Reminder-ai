import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Pause, Play, RotateCcw, SunMedium, X } from 'lucide-react';
import type { Reminder } from '../types';
import { formatDueLabel } from '../lib/dates';
import { haptics } from '../lib/haptics';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}
type NavigatorWithWakeLock = Navigator & {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
};

interface FocusSheetProps {
  reminder: Reminder | null;
  onClose: () => void;
  onComplete: (reminder: Reminder) => void;
}

const PRESETS = [5, 15, 25, 45];

export const FocusSheet: React.FC<FocusSheetProps> = ({
  reminder,
  onClose,
  onComplete,
}) => {
  const headingId = useId();
  const [totalSeconds, setTotalSeconds] = useState(25 * 60);
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported] = useState(() =>
    typeof navigator !== 'undefined' && 'wakeLock' in navigator
  );
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  // Reset timer when a new reminder opens
  useEffect(() => {
    if (reminder) {
      setTotalSeconds(25 * 60);
      setRemainingSeconds(25 * 60);
      setRunning(false);
    }
  }, [reminder?.id]);

  // Countdown tick
  useEffect(() => {
    if (!running || !reminder) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setRunning(false);
          haptics.success();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, reminder]);

  // Screen Wake Lock management while sheet is open
  useEffect(() => {
    if (!reminder) return;
    const nav = navigator as NavigatorWithWakeLock;
    let active = true;

    const acquire = async () => {
      if (!nav.wakeLock) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (!active) {
          sentinel.release().catch(() => undefined);
          return;
        }
        sentinelRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          setWakeLockActive(false);
        });
      } catch {
        setWakeLockActive(false);
      }
    };

    acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && active) {
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinelRef.current?.release().catch(() => undefined);
      sentinelRef.current = null;
      setWakeLockActive(false);
    };
  }, [reminder?.id]);

  useEffect(() => {
    if (!reminder) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reminder, onClose]);

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const pct = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
  const ringR = 82;
  const ringC = 2 * Math.PI * ringR;
  const dashOffset = ringC * (1 - pct);

  const selectPreset = (m: number) => {
    haptics.tick();
    setRunning(false);
    setTotalSeconds(m * 60);
    setRemainingSeconds(m * 60);
  };

  return (
    <AnimatePresence>
      {reminder && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/68 backdrop-blur-[3px]"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 260 }}
            dragElastic={{ top: 0.04, bottom: 0.55 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 540) onClose();
            }}
            className="glass-sheet relative z-10 w-full max-w-[460px] rounded-t-[30px] px-6 pt-3"
            style={{ paddingBottom: 'max(22px, var(--safe-bottom))' }}
          >
            <div className="flex justify-center pb-2 cursor-grab active:cursor-grabbing">
              <span className="h-1 w-11 rounded-full bg-[var(--text-muted)]/40" aria-hidden="true" />
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-today)]">
                    Mini Focus Mode
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                      wakeLockActive
                        ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)]'
                        : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    <SunMedium className="h-2.5 w-2.5" aria-hidden="true" />
                    {wakeLockActive
                      ? 'Screen awake'
                      : wakeLockSupported
                        ? 'Wake Lock idle'
                        : 'No Wake Lock'}
                  </span>
                </div>
                <h2
                  id={headingId}
                  className="mt-1 text-lg font-bold text-[var(--text-primary)] leading-snug"
                >
                  {reminder.title}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Due {formatDueLabel(reminder.dueDate, reminder.dueTime)} · {reminder.category}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close focus timer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {/* Countdown ring */}
            <div className="relative mx-auto my-5 flex h-[200px] w-[200px] items-center justify-center">
              <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden="true">
                <defs>
                  <linearGradient id="focusRingGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#06B6D4" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                </defs>
                <circle
                  cx="100"
                  cy="100"
                  r={ringR}
                  fill="none"
                  stroke="var(--glass-border-strong)"
                  strokeWidth="10"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={ringR}
                  fill="none"
                  stroke={remainingSeconds === 0 ? '#10B981' : 'url(#focusRingGrad)'}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={dashOffset}
                  style={{ transition: 'stroke-dashoffset 400ms linear' }}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-4xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                  {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                </div>
                <div className="text-xs font-medium text-[var(--text-secondary)] mt-1">
                  {remainingSeconds === 0 ? 'Session Complete!' : running ? 'Stay locked in' : 'Paused'}
                </div>
              </div>
            </div>

            {/* Preset pills */}
            <div className="flex items-center justify-center gap-2 mb-5">
              {PRESETS.map((m) => {
                const active = totalSeconds === m * 60;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectPreset(m)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors min-h-[36px] ${
                      active
                        ? 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--accent-today)]'
                        : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>

            {/* Optional starter steps */}
            {reminder.starterSteps && reminder.starterSteps.length > 0 && (
              <div className="mb-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs text-[var(--text-secondary)] space-y-1">
                {reminder.starterSteps.map((s, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className="font-bold text-[var(--accent-today)]">{i + 1}.</span>
                    <span className="text-[var(--text-primary)]">{s}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Primary Thumb Controls */}
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  haptics.tick();
                  setRunning(false);
                  setRemainingSeconds(totalSeconds);
                }}
                aria-label="Reset timer"
                className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] text-[var(--text-primary)] active:scale-95"
              >
                <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  haptics.light();
                  if (remainingSeconds === 0) setRemainingSeconds(totalSeconds);
                  setRunning((r) => !r);
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#06B6D4] to-[#10B981] text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(6,182,212,0.35)] active:scale-[0.98]"
              >
                {running ? (
                  <>
                    <Pause className="h-4.5 w-4.5 fill-slate-950" aria-hidden="true" />
                    <span>Pause Focus</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4.5 w-4.5 fill-slate-950" aria-hidden="true" />
                    <span>{remainingSeconds === 0 ? 'Restart' : 'Start Focus'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  haptics.success();
                  onComplete(reminder);
                  onClose();
                }}
                aria-label="Mark reminder complete"
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl border border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] px-4 text-xs font-bold text-[var(--accent-upcoming)] active:scale-95"
              >
                <Check className="h-4 w-4 stroke-[2.8]" aria-hidden="true" />
                <span>Done</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
