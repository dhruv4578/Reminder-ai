import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, X } from 'lucide-react';
import type { Reminder } from '../types';
import { computeSnoozeTarget, formatDueLabel, toLocalDateString, toLocalTimeString } from '../lib/dates';
import { haptics } from '../lib/haptics';
import { VelocitySlider } from './VelocitySlider';

interface SnoozeSheetProps {
  reminder: Reminder | null;
  onClose: () => void;
  onApplySnooze: (reminder: Reminder, target: Date) => void;
}

export const SnoozeSheet: React.FC<SnoozeSheetProps> = ({
  reminder,
  onClose,
  onApplySnooze,
}) => {
  const titleId = useId();
  const [minutes, setMinutes] = useState(60);

  useEffect(() => {
    if (reminder) setMinutes(60);
  }, [reminder?.id]);

  useEffect(() => {
    if (!reminder) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reminder, onClose]);

  const previewTarget = computeSnoozeTarget(minutes);

  return (
    <AnimatePresence>
      {reminder && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/62 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="glass-sheet relative z-10 w-full max-w-[460px] rounded-t-[28px] px-5 pt-3"
            style={{ paddingBottom: 'max(22px, var(--safe-bottom))' }}
          >
            <div className="flex justify-center pb-2">
              <span className="h-1 w-11 rounded-full bg-[var(--text-muted)]/40" aria-hidden="true" />
            </div>

            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h2 id={titleId} className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[var(--accent-today)]" aria-hidden="true" />
                  <span>Snooze Duration</span>
                </h2>
                <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                  {reminder.title}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close snooze sheet"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)]"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {/* Quick chips */}
            <div className="grid grid-cols-3 gap-2 mb-2">
              {(
                [
                  { id: 'hour', label: '+1 hr' },
                  { id: 'evening', label: 'Evening' },
                  { id: 'tomorrow', label: 'Tomorrow' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    haptics.light();
                    onApplySnooze(reminder, computeSnoozeTarget(chip.id));
                    onClose();
                  }}
                  className="rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-today-border)] hover:bg-[var(--accent-today-soft)] transition-colors min-h-[42px]"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Velocity Tilt Slider (15 min to 24 hrs) */}
            <VelocitySlider valueMinutes={minutes} onChange={setMinutes} />

            <div className="mt-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">New alarm time</span>
              <span className="font-semibold text-[var(--accent-today)] tabular-nums">
                {formatDueLabel(toLocalDateString(previewTarget), toLocalTimeString(previewTarget))}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                haptics.success();
                onApplySnooze(reminder, previewTarget);
                onClose();
              }}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981] py-3 text-sm font-bold text-slate-950 shadow-[0_8px_22px_rgba(6,182,212,0.34)] min-h-[46px] active:scale-[0.98]"
            >
              Confirm Snooze
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
