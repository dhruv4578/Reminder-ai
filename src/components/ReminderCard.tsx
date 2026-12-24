import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
} from 'framer-motion';
import {
  Bell,
  CalendarPlus,
  Check,
  Clock,
  MoreHorizontal,
  Pencil,
  Pin,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Reminder, UrgencyGroup } from '../types';
import {
  formatDueLabel,
  formatRelativeCountdown,
  getUrgencyGroup,
} from '../lib/dates';
import { haptics } from '../lib/haptics';
import { cancelReminderNotifications } from '../lib/notifications';
import { HoldToConfirmButton, ProgressActionButton } from './uiPrimitives';

interface ReminderCardProps {
  reminder: Reminder;
  onComplete: (reminder: Reminder) => void;
  onSnoozeQuick: (reminder: Reminder, mode: 'hour' | 'evening' | 'tomorrow') => void;
  onOpenSnoozeSlider: (reminder: Reminder) => void;
  onTogglePin: (reminder: Reminder) => void;
  onEdit: (reminder: Reminder) => void;
  onDelete: (reminder: Reminder) => void;
  onExportICS: (reminder: Reminder) => void;
  onOpenFocus: (reminder: Reminder) => void;
  onBreakDown: (reminder: Reminder) => Promise<void>;
}

const URGENCY_STYLES: Record<
  UrgencyGroup,
  { dot: string; text: string; softBg: string; border: string; ring: string }
> = {
  overdue: {
    dot: 'bg-[#F43F5E]',
    text: 'text-[var(--accent-overdue)]',
    softBg: 'bg-[var(--accent-overdue-soft)]',
    border: 'border-[var(--accent-overdue-border)]',
    ring: 'shadow-[inset_3px_0_0_#F43F5E]',
  },
  today: {
    dot: 'bg-[#06B6D4]',
    text: 'text-[var(--accent-today)]',
    softBg: 'bg-[var(--accent-today-soft)]',
    border: 'border-[var(--accent-today-border)]',
    ring: 'shadow-[inset_3px_0_0_#06B6D4]',
  },
  upcoming: {
    dot: 'bg-[#10B981]',
    text: 'text-[var(--accent-upcoming)]',
    softBg: 'bg-[var(--accent-upcoming-soft)]',
    border: 'border-[var(--accent-upcoming-border)]',
    ring: 'shadow-[inset_3px_0_0_#10B981]',
  },
};

const CATEGORY_BADGE: Record<Reminder['category'], string> = {
  College: 'bg-sky-500/14 text-sky-400 border-sky-400/25 light:text-sky-700 light:border-sky-600/25 light:bg-sky-500/10',
  YouTube: 'bg-rose-500/14 text-rose-400 border-rose-400/25 light:text-rose-700 light:border-rose-600/25 light:bg-rose-500/10',
  Personal: 'bg-emerald-500/14 text-emerald-400 border-emerald-400/25 light:text-emerald-700 light:border-emerald-600/25 light:bg-emerald-500/10',
};

const PRIORITY_DOT: Record<Reminder['priority'], { color: string; label: string }> = {
  high: { color: 'bg-[#F43F5E]', label: 'High' },
  medium: { color: 'bg-amber-400', label: 'Med' },
  low: { color: 'bg-slate-400', label: 'Low' },
};

export const ReminderCard: React.FC<ReminderCardProps> = ({
  reminder,
  onComplete,
  onSnoozeQuick,
  onOpenSnoozeSlider,
  onTogglePin,
  onEdit,
  onDelete,
  onExportICS,
  onOpenFocus,
  onBreakDown,
}) => {
  const urgency = getUrgencyGroup(reminder);
  const tone = URGENCY_STYLES[urgency];
  const prio = PRIORITY_DOT[reminder.priority];

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuOrigin, setMenuOrigin] = useState<'top right' | 'bottom right'>('top right');
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [breakingDown, setBreakingDown] = useState(false);
  const [completingFlash, setCompletingFlash] = useState(false);

  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const draggedRef = useRef(false);

  const x = useMotionValue(0);
  const doneBgOpacity = useTransform(x, [0, 48, 110], [0, 0.5, 1]);
  const doneIconScale = useTransform(x, [24, 96], [0.7, 1.18]);
  const snoozeBgOpacity = useTransform(x, [0, -28, -90], [0, 0.6, 1]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const toggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    haptics.tick();
    setSnoozeOpen(false);
    if (!menuOpen && menuBtnRef.current) {
      const rect = menuBtnRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setMenuOrigin(spaceBelow < 270 ? 'bottom right' : 'top right');
    }
    setMenuOpen((v) => !v);
  };

  const triggerComplete = () => {
    if (completingFlash) return;
    haptics.success();
    void cancelReminderNotifications(reminder.id);
    setCompletingFlash(true);
    window.setTimeout(() => onComplete(reminder), 190);
  };

  const handleDragStart = () => {
    draggedRef.current = true;
    setMenuOpen(false);
  };

  const handleDragEnd = (_: unknown, info: { offset: { x: number }; velocity: { x: number } }) => {
    const dx = info.offset.x;
    const vx = info.velocity.x;

    // Swipe right → Mark Done
    if (dx > 96 || (dx > 52 && vx > 420)) {
      triggerComplete();
    } else if (dx < -64 || (dx < -38 && vx < -360)) {
      // Swipe left → Reveal quick Snooze chips
      haptics.light();
      setSnoozeOpen(true);
    } else {
      setSnoozeOpen(false);
    }

    window.setTimeout(() => {
      draggedRef.current = false;
    }, 60);
  };

  const handleBreakDownClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (breakingDown) return;
    haptics.light();
    setBreakingDown(true);
    try {
      await onBreakDown(reminder);
    } finally {
      setBreakingDown(false);
    }
  };

  const showStuckNudge = reminder.snoozeCount >= 3 && !reminder.starterSteps?.length;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.95, transition: { duration: 0.2 } }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className="relative"
      style={{ zIndex: menuOpen ? 30 : 1 }}
    >
      {/* Underlying swipe reveal layers (rounded to match card) */}
      <div className="relative overflow-x-clip rounded-2xl">
        {/* Left side background (Swipe Right → Emerald Done flash) */}
        <motion.div
          aria-hidden="true"
          style={{ opacity: doneBgOpacity }}
          className="pointer-events-none absolute inset-0 flex items-center justify-start rounded-2xl bg-gradient-to-r from-[#10B981] to-[#059669] px-5"
        >
          <motion.div
            style={{ scale: doneIconScale }}
            className="flex items-center gap-2 text-slate-950 font-bold text-sm"
          >
            <Check className="h-5 w-5 stroke-[3]" />
            <span>Mark Done</span>
          </motion.div>
        </motion.div>

        {/* Right side background (Swipe Left → Quick Snooze chips) */}
        <motion.div
          style={{ opacity: snoozeOpen ? 1 : snoozeBgOpacity }}
          className={`absolute inset-y-0 right-0 flex items-center justify-end gap-1.5 rounded-2xl bg-[var(--glass-bg-strong)] border border-[var(--accent-today-border)] px-2.5 ${
            snoozeOpen ? 'z-20 pointer-events-auto' : 'z-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              haptics.light();
              setSnoozeOpen(false);
              onSnoozeQuick(reminder, 'hour');
            }}
            className="rounded-xl bg-[var(--accent-today-soft)] border border-[var(--accent-today-border)] px-2.5 py-2 text-[11px] font-semibold text-[var(--accent-today)] hover:bg-[var(--accent-today)] hover:text-slate-950 transition-colors min-h-[40px]"
          >
            +1 hr
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              haptics.light();
              setSnoozeOpen(false);
              onSnoozeQuick(reminder, 'evening');
            }}
            className="rounded-xl bg-[var(--glass-bg-subtle)] border border-[var(--glass-border-strong)] px-2.5 py-2 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)] transition-colors min-h-[40px]"
          >
            Evening
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              haptics.light();
              setSnoozeOpen(false);
              onSnoozeQuick(reminder, 'tomorrow');
            }}
            className="rounded-xl bg-[var(--accent-upcoming-soft)] border border-[var(--accent-upcoming-border)] px-2.5 py-2 text-[11px] font-semibold text-[var(--accent-upcoming)] hover:bg-[var(--accent-upcoming)] hover:text-slate-950 transition-colors min-h-[40px]"
          >
            Tomorrow
          </button>
        </motion.div>

        {/* Foreground Draggable Glass Card */}
        <motion.article
          drag="x"
          dragDirectionLock
          dragConstraints={{ left: snoozeOpen ? -216 : -220, right: 150 }}
          dragElastic={{ left: 0.25, right: 0.45 }}
          style={{ x }}
          animate={{ x: snoozeOpen ? -210 : completingFlash ? 160 : 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onClick={() => {
            if (draggedRef.current || menuOpen) return;
            if (snoozeOpen) {
              setSnoozeOpen(false);
              return;
            }
            haptics.tick();
            onOpenFocus(reminder);
          }}
          className={`relative z-10 glass-card cursor-pointer rounded-2xl p-3.5 transition-colors will-change-transform ${
            tone.ring
          } ${
            completingFlash
              ? 'bg-[#10B981]/30 border-[#10B981]/60'
              : 'hover:bg-[var(--glass-bg-strong)]'
          }`}
        >
          {/* Top row: Complete check + title + pinned + menu */}
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerComplete();
              }}
              aria-label={`Mark "${reminder.title}" as done`}
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all active:scale-90 ${
                completingFlash
                  ? 'border-[#10B981] bg-[#10B981] text-slate-950'
                  : urgency === 'overdue'
                    ? 'border-[#F43F5E]/70 hover:bg-[#F43F5E]/20'
                    : urgency === 'today'
                      ? 'border-[#06B6D4]/70 hover:bg-[#06B6D4]/20'
                      : 'border-[#10B981]/70 hover:bg-[#10B981]/20'
              }`}
            >
              {completingFlash && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[14.5px] font-semibold leading-snug text-[var(--text-primary)]">
                  {reminder.pinned && (
                    <Pin
                      className="mr-1.5 inline h-3.5 w-3.5 -translate-y-[1px] text-[var(--accent-today)] fill-[var(--accent-today)]/25"
                      aria-label="Pinned"
                    />
                  )}
                  {reminder.title}
                </h3>

                <div ref={menuWrapRef} className="relative shrink-0 -mr-1 -mt-1">
                  <button
                    ref={menuBtnRef}
                    type="button"
                    onClick={toggleMenu}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    aria-label={`Actions for ${reminder.title}`}
                    className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--glass-bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <MoreHorizontal className="h-4.5 w-4.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Time & countdown row */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className={`inline-flex items-center gap-1 font-medium ${tone.text}`}>
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{formatDueLabel(reminder.dueDate, reminder.dueTime)}</span>
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold border ${tone.softBg} ${tone.border} ${tone.text} tabular-nums`}
                >
                  {formatRelativeCountdown(reminder.dueDate, reminder.dueTime)}
                </span>
                {reminder.remindBeforeMins > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    <Bell className="h-3 w-3" aria-hidden="true" />
                    {reminder.remindBeforeMins >= 60
                      ? `${Math.round((reminder.remindBeforeMins / 60) * 10) / 10}h early`
                      : `${reminder.remindBeforeMins}m early`}
                  </span>
                )}
              </div>

              {reminder.notes && (
                <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                  {reminder.notes}
                </p>
              )}

              {/* Starter steps (generated from Stuck-Task Nudge) */}
              {reminder.starterSteps && reminder.starterSteps.length > 0 && (
                <div className="mt-2.5 rounded-xl border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)]/50 p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[var(--accent-today)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>2 Tiny Starter Steps</span>
                  </div>
                  <ul className="space-y-1">
                    {reminder.starterSteps.map((step, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-1.5 text-xs text-[var(--text-primary)] leading-snug"
                      >
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-today)] text-[10px] font-bold text-slate-950">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Footer chips + Button-to-Progress .ics export */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${CATEGORY_BADGE[reminder.category]}`}
                  >
                    {reminder.category}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
                    <span className={`h-1.5 w-1.5 rounded-full ${prio.color}`} aria-hidden="true" />
                    {prio.label}
                  </span>
                  {reminder.repeat !== 'none' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)] capitalize">
                      <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                      {reminder.repeat}
                    </span>
                  )}
                </div>

                <ProgressActionButton
                  compact
                  variant="subtle"
                  label=".ics"
                  doneLabel="Saved"
                  icon={<CalendarPlus className="h-3 w-3" aria-hidden="true" />}
                  ariaLabel={`Export ${reminder.title} to calendar .ics`}
                  onAction={() => {
                    onExportICS(reminder);
                  }}
                />
              </div>

              {/* Smart Stuck-Task Nudge (after 3 snoozes) */}
              {showStuckNudge && (
                <div className="mt-2.5 pt-2 border-t border-[var(--glass-border)]">
                  <button
                    type="button"
                    onClick={handleBreakDownClick}
                    disabled={breakingDown}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-300 light:text-amber-700 hover:bg-amber-500/20 transition-colors active:scale-95 disabled:opacity-60"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {breakingDown
                        ? 'Splitting into 2 tiny steps…'
                        : `Snoozed ${reminder.snoozeCount}× · Break into 2 tiny steps?`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </motion.article>
      </div>

      {/* Origin-Aware Menu (positioned outside clip wrapper so never cut off) */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            role="menu"
            aria-label={`${reminder.title} options`}
            initial={{ opacity: 0, scale: 0.65 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.72 }}
            transition={{ type: 'spring', stiffness: 520, damping: 30 }}
            style={{ transformOrigin: menuOrigin }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`absolute right-2 z-50 w-52 rounded-2xl p-1.5 shadow-2xl border border-[var(--glass-border-strong)] bg-[var(--menu-bg)] backdrop-blur-2xl ${
              menuOrigin === 'top right' ? 'top-11' : 'bottom-11'
            }`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                haptics.tick();
                onEdit(reminder);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Edit reminder</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                haptics.tick();
                onOpenSnoozeSlider(reminder);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
            >
              <Clock className="h-3.5 w-3.5 text-[var(--accent-today)]" aria-hidden="true" />
              <span>Snooze duration…</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                haptics.tick();
                onTogglePin(reminder);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
            >
              <Pin className="h-3.5 w-3.5 text-[var(--accent-upcoming)]" aria-hidden="true" />
              <span>{reminder.pinned ? 'Unpin' : 'Pin to top'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                haptics.success();
                onExportICS(reminder);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
            >
              <CalendarPlus className="h-3.5 w-3.5 text-[var(--accent-today)]" aria-hidden="true" />
              <span>Export .ics alarm</span>
            </button>

            <div className="my-1 border-t border-[var(--glass-border)]" />

            <HoldToConfirmButton
              compact
              className="w-full"
              label="Hold to Delete"
              holdingLabel="Deleting…"
              icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onConfirm={() => {
                setMenuOpen(false);
                void cancelReminderNotifications(reminder.id);
                onDelete(reminder);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
