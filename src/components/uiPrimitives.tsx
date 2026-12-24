import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
} from 'framer-motion';
import { Check, Plus, Sparkles } from 'lucide-react';
import { haptics } from '../lib/haptics';

/* ──────────────────────────────────────────────
   1. Toggle Squash (Settings switches)
────────────────────────────────────────────── */
interface SquashToggleProps {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}

export const SquashToggle: React.FC<SquashToggleProps> = ({
  id,
  checked,
  onChange,
  label,
  description,
}) => {
  const [pulseKey, setPulseKey] = useState(0);

  const handleToggle = () => {
    setPulseKey((k) => k + 1);
    haptics.tick();
    onChange(!checked);
  };

  return (
    <label
      htmlFor={id}
      className="flex items-center justify-between gap-4 py-3 cursor-pointer select-none group"
    >
      <div className="min-w-0">
        <div className="text-sm font-medium text-[var(--text-primary)]">{label}</div>
        {description && (
          <div className="text-xs text-[var(--text-secondary)] mt-0.5 leading-snug">
            {description}
          </div>
        )}
      </div>

      <div className="relative shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          onChange={handleToggle}
          className="peer sr-only"
        />
        <span
          className={`flex h-8 w-[54px] items-center rounded-full p-1 transition-colors duration-200 border peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--focus-ring)] peer-focus-visible:outline-offset-2 ${
            checked
              ? 'bg-[var(--accent-today)] border-transparent shadow-[0_0_16px_rgba(6,182,212,0.35)]'
              : 'bg-[var(--glass-bg-subtle)] border-[var(--glass-border-strong)]'
          }`}
        >
          <motion.span
            key={pulseKey}
            initial={false}
            animate={{
              x: checked ? 22 : 0,
              scaleX: pulseKey === 0 ? 1 : [1, 1.48, 0.9, 1],
              scaleY: pulseKey === 0 ? 1 : [1, 0.78, 1.08, 1],
            }}
            transition={{
              x: { type: 'spring', stiffness: 520, damping: 32 },
              scaleX: { duration: 0.34, times: [0, 0.35, 0.72, 1], ease: 'easeOut' },
              scaleY: { duration: 0.34, times: [0, 0.35, 0.72, 1], ease: 'easeOut' },
            }}
            className="block h-6 w-6 rounded-full bg-white shadow-md origin-center will-change-transform"
          />
        </span>
      </div>
    </label>
  );
};

/* ──────────────────────────────────────────────
   2. Hold to Confirm (1.2s crimson fill bar)
────────────────────────────────────────────── */
interface HoldToConfirmButtonProps {
  onConfirm: () => void;
  label: string;
  holdingLabel?: string;
  icon?: React.ReactNode;
  durationMs?: number;
  className?: string;
  compact?: boolean;
  ariaLabel?: string;
}

export const HoldToConfirmButton: React.FC<HoldToConfirmButtonProps> = ({
  onConfirm,
  label,
  holdingLabel = 'Keep holding…',
  icon,
  durationMs = 1200,
  className = '',
  compact = false,
  ariaLabel,
}) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const lastPulseRef = useRef<number>(0);
  const firedRef = useRef<boolean>(false);

  const stopHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setProgress(0);
    firedRef.current = false;
  }, []);

  const startHold = useCallback(
    (e?: React.SyntheticEvent) => {
      if (e) e.stopPropagation();
      if (holding || firedRef.current) return;
      setHolding(true);
      startRef.current = performance.now();
      lastPulseRef.current = 0;
      firedRef.current = false;
      haptics.holdStep(0.1);

      const tick = (now: number) => {
        const elapsed = now - startRef.current;
        const p = Math.min(1, elapsed / durationMs);
        setProgress(p);

        if (elapsed - lastPulseRef.current > 210 && p < 1) {
          lastPulseRef.current = elapsed;
          haptics.holdStep(p);
        }

        if (p >= 1) {
          firedRef.current = true;
          haptics.holdComplete();
          setHolding(false);
          setProgress(0);
          rafRef.current = null;
          onConfirm();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [durationMs, holding, onConfirm]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
      e.preventDefault();
      startHold(e);
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      stopHold();
    }
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel || `${label} (press and hold 1.2 seconds to confirm)`}
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative overflow-hidden select-none touch-none rounded-xl border font-medium transition-transform active:scale-[0.98] ${
        compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'px-4 py-3 text-sm min-h-[44px]'
      } border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] text-[var(--accent-overdue)] ${className}`}
    >
      {/* Sweeping crimson GPU fill bar */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 origin-left bg-[#F43F5E]"
        style={{
          transform: `scaleX(${progress})`,
          transition: holding ? 'none' : 'transform 160ms ease-out',
        }}
      />
      <span
        className={`relative z-10 flex items-center justify-center gap-2 transition-colors ${
          progress > 0.42 ? 'text-white' : ''
        }`}
      >
        {icon}
        <span>{holding ? holdingLabel : label}</span>
      </span>
    </button>
  );
};

/* ──────────────────────────────────────────────
   3. Button to Progress (Export .ics / Backup JSON)
────────────────────────────────────────────── */
interface ProgressActionButtonProps {
  onAction: () => void | Promise<void>;
  label: string;
  doneLabel?: string;
  icon?: React.ReactNode;
  variant?: 'default' | 'subtle' | 'primary';
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const ProgressActionButton: React.FC<ProgressActionButtonProps> = ({
  onAction,
  label,
  doneLabel = 'Done',
  icon,
  variant = 'default',
  compact = false,
  className = '',
  ariaLabel,
}) => {
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const timerRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timerRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (phase !== 'idle') return;
    haptics.tick();
    setPhase('running');
    try {
      await onAction();
    } catch {
      setPhase('idle');
      return;
    }

    const t1 = window.setTimeout(() => {
      haptics.success();
      setPhase('done');
    }, 560);
    const t2 = window.setTimeout(() => {
      setPhase('idle');
    }, 2000);
    timerRef.current.push(t1, t2);
  };

  const baseStyle =
    variant === 'primary'
      ? 'bg-[var(--accent-today)] text-slate-950 border-transparent font-semibold'
      : variant === 'subtle'
        ? 'bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]'
        : 'bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)] border-[var(--accent-upcoming-border)] font-medium';

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel || label}
      layout
      whileTap={phase === 'idle' ? { scale: 0.96 } : undefined}
      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
      className={`relative overflow-hidden rounded-full border inline-flex items-center justify-center gap-1.5 select-none whitespace-nowrap transition-colors ${
        compact ? 'min-h-[30px] px-2.5 text-[11px]' : 'min-h-[42px] px-4 text-sm'
      } ${
        phase === 'done'
          ? 'bg-[#10B981] text-slate-950 border-transparent font-semibold shadow-[0_0_18px_rgba(16,185,129,0.4)]'
          : phase === 'running'
            ? 'bg-[var(--glass-bg-subtle)] border-[var(--accent-upcoming-border)] text-[var(--text-primary)] min-w-[92px]'
            : baseStyle
      } ${className}`}
    >
      {/* Filling pill progress track */}
      {phase === 'running' && (
        <motion.span
          aria-hidden="true"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.54, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 origin-left bg-gradient-to-r from-[#06B6D4] to-[#10B981]"
        />
      )}

      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
        <AnimatePresence mode="wait" initial={false}>
          {phase === 'idle' && (
            <motion.span
              key="idle"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="inline-flex items-center gap-1.5"
            >
              {icon}
              <span>{label}</span>
            </motion.span>
          )}
          {phase === 'running' && (
            <motion.span
              key="running"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="text-slate-950 font-semibold px-2"
            >
              Saving…
            </motion.span>
          )}
          {phase === 'done' && (
            <motion.span
              key="done"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className="inline-flex items-center gap-1"
            >
              <Check className={compact ? 'h-3.5 w-3.5 stroke-[2.8]' : 'h-4 w-4 stroke-[2.8]'} aria-hidden="true" />
              <span>{doneLabel}</span>
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </motion.button>
  );
};

/* ──────────────────────────────────────────────
   4. Magnetic Button (+ Add / AI Parse FAB)
────────────────────────────────────────────── */
interface MagneticFabProps {
  onClick: () => void;
  bottomOffsetPx?: number;
}

export const MagneticFab: React.FC<MagneticFabProps> = ({ onClick }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rawScale = useMotionValue(1);
  const x = useSpring(rawX, { stiffness: 360, damping: 22, mass: 0.5 });
  const y = useSpring(rawY, { stiffness: 360, damping: 22, mass: 0.5 });
  const scale = useSpring(rawScale, { stiffness: 420, damping: 24 });

  const updateMagnet = (clientX: number, clientY: number, pressed: boolean) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const maxPull = 11;
    rawX.set(Math.max(-maxPull, Math.min(maxPull, dx * 0.24)));
    rawY.set(Math.max(-maxPull, Math.min(maxPull, dy * 0.28)));
    rawScale.set(pressed ? 1.06 : 1.03);
  };

  const resetMagnet = () => {
    rawX.set(0);
    rawY.set(0);
    rawScale.set(1);
  };

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={() => {
        haptics.light();
        onClick();
      }}
      style={{ x, y, scale }}
      onPointerMove={(e) => updateMagnet(e.clientX, e.clientY, e.buttons > 0)}
      onPointerDown={(e) => updateMagnet(e.clientX, e.clientY, true)}
      onPointerUp={() => rawScale.set(1.02)}
      onPointerLeave={resetMagnet}
      onPointerCancel={resetMagnet}
      aria-label="Add reminder with AI or voice"
      className="pointer-events-auto group flex items-center gap-2 rounded-full bg-gradient-to-r from-[#06B6D4] via-[#0EA5A4] to-[#10B981] px-5 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_12px_32px_rgba(6,182,212,0.42),inset_0_1px_0_rgba(255,255,255,0.45)] active:shadow-[0_6px_18px_rgba(6,182,212,0.38)] min-h-[52px] select-none will-change-transform"
    >
      <Plus className="h-4.5 w-4.5 stroke-[2.6]" aria-hidden="true" />
      <span>Add / AI Parse</span>
      <Sparkles className="h-3.5 w-3.5 opacity-90" aria-hidden="true" />
    </motion.button>
  );
};

/* ──────────────────────────────────────────────
   5. Skeleton Handoff Card
────────────────────────────────────────────── */
export const SkeletonReminderCard: React.FC<{ label?: string }> = ({
  label = 'Parsing with AI…',
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.22 }}
      aria-live="polite"
      aria-label={label}
      className="glass-card rounded-2xl p-4 space-y-3 border border-[var(--accent-today-border)]"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-today)] animate-pulse" />
          <span className="text-[11px] font-medium text-[var(--accent-today)] tracking-wide">
            {label}
          </span>
        </div>
        <div className="skeleton-shimmer h-5 w-16 rounded-full" />
      </div>
      <div className="skeleton-shimmer h-5 w-3/4 rounded-lg" />
      <div className="flex items-center gap-2 pt-1">
        <div className="skeleton-shimmer h-5 w-24 rounded-full" />
        <div className="skeleton-shimmer h-5 w-16 rounded-full" />
        <div className="skeleton-shimmer h-5 w-14 rounded-full ml-auto" />
      </div>
    </motion.div>
  );
};
