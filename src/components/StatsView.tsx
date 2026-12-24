import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Flame,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  AISettings,
  CompletedHistoryEntry,
  DailyBriefing,
  Reminder,
  ReminderCategory,
  StreakState,
} from '../types';
import { addDays, toLocalDateString } from '../lib/dates';
import { generateDailyBriefing } from '../lib/aiParser';
import { haptics } from '../lib/haptics';
import { SkeletonReminderCard } from './uiPrimitives';

interface StatsViewProps {
  reminders: Reminder[];
  history: CompletedHistoryEntry[];
  streak: StreakState;
  aiSettings: AISettings;
  lastBriefing: DailyBriefing | null;
  onSaveBriefing: (b: DailyBriefing) => void;
}

const CAT_COLORS: Record<ReminderCategory, { bar: string; text: string }> = {
  College: { bar: 'bg-sky-400', text: 'text-sky-400 light:text-sky-700' },
  YouTube: { bar: 'bg-[#F43F5E]', text: 'text-[#F43F5E]' },
  Personal: { bar: 'bg-[#10B981]', text: 'text-[#10B981]' },
};

export const StatsView: React.FC<StatsViewProps> = ({
  reminders,
  history,
  streak,
  aiSettings,
  lastBriefing,
  onSaveBriefing,
}) => {
  const [generating, setGenerating] = useState(false);

  const metrics = useMemo(() => {
    const now = new Date();
    const days = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(now, -(6 - i));
      const key = toLocalDateString(dt);
      const count = history.filter(
        (h) => toLocalDateString(new Date(h.completedAt)) === key
      ).length;
      return {
        key,
        dayShort: dt.toLocaleDateString(undefined, { weekday: 'short' }),
        dayNum: dt.getDate(),
        count,
        isToday: i === 6,
      };
    });
    const maxDay = Math.max(1, ...days.map((d) => d.count));

    const cats: ReminderCategory[] = ['College', 'YouTube', 'Personal'];
    const breakdown = cats.map((cat) => {
      const done = history.filter((h) => h.category === cat).length;
      const active = reminders.filter((r) => r.category === cat).length;
      const total = done + active;
      return {
        cat,
        done,
        active,
        total,
        pct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });

    const activeSnoozes = reminders.reduce((acc, r) => acc + (r.snoozeCount || 0), 0);
    const histSnoozes = history.reduce((acc, h) => acc + (h.snoozeCount || 0), 0);
    const totalItems = reminders.length + history.length;
    const totalSnoozes = activeSnoozes + histSnoozes;
    const avoidanceScore =
      totalItems === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round(100 - (totalSnoozes / totalItems) * 22)));

    return {
      days,
      maxDay,
      weekTotal: days.reduce((a, d) => a + d.count, 0),
      breakdown,
      avoidanceScore,
      totalSnoozes,
      totalItems,
    };
  }, [reminders, history]);

  const canGenerateBriefing = reminders.length > 0 || history.length > 0;

  const handleGenerateBriefing = async () => {
    if (generating || !canGenerateBriefing) return;
    haptics.light();
    setGenerating(true);
    try {
      const [briefing] = await Promise.all([
        generateDailyBriefing(reminders, history, streak.count, aiSettings),
        new Promise((r) => window.setTimeout(r, 520)),
      ]);
      onSaveBriefing(briefing);
      haptics.success();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Top KPI Row: Daily Streak & Snooze-Avoidance Score */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Daily Streak</span>
            <Flame className="h-4.5 w-4.5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-[var(--text-primary)] leading-none">
            {streak.count} <span className="text-xs font-medium text-[var(--text-muted)]">days</span>
          </div>
          <div className="text-[11px] text-[var(--accent-upcoming)]">
            {metrics.weekTotal} done this week
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">No-Snooze Score</span>
            <ShieldCheck className="h-4.5 w-4.5 text-[var(--accent-today)]" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-[var(--accent-today)] leading-none">
            {metrics.avoidanceScore}%
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {metrics.totalSnoozes} total snooze{metrics.totalSnoozes === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* 7-Day Completion Heatmap */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-[var(--accent-upcoming)]" aria-hidden="true" />
              <span>7-Day Completion Heatmap</span>
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Intensity reflects reminders finished per day
            </p>
          </div>
          <span className="rounded-full border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-2.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--text-secondary)]">
            {history.length} total
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2 pt-1">
          {metrics.days.map((d) => {
            const intensity = d.count === 0 ? 0 : d.count / metrics.maxDay;
            const bg =
              d.count === 0
                ? 'var(--glass-bg-subtle)'
                : intensity < 0.4
                  ? 'rgba(16, 185, 129, 0.28)'
                  : intensity < 0.75
                    ? 'rgba(16, 185, 129, 0.56)'
                    : 'linear-gradient(160deg, #06B6D4, #10B981)';
            return (
              <div key={d.key} className="flex flex-col items-center gap-1.5">
                <div
                  title={`${d.dayShort} ${d.dayNum}: ${d.count} completed`}
                  className={`flex h-12 w-full items-center justify-center rounded-xl border text-xs font-bold tabular-nums transition-transform ${
                    d.isToday
                      ? d.count > 0
                        ? 'border-[var(--accent-today)] shadow-[0_0_12px_rgba(6,182,212,0.28)]'
                        : 'border-[var(--glass-border-strong)]'
                      : 'border-[var(--glass-border)]'
                  } ${
                    d.count > 0 && intensity >= 0.75
                      ? 'text-slate-950'
                      : d.count > 0
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                  style={{ background: bg }}
                >
                  {d.count}
                </div>
                <span
                  className={`text-[10px] font-medium ${
                    d.isToday ? 'text-[var(--accent-today)] font-bold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {d.dayShort}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Category Breakdown Bars */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Category Breakdown</h2>
        <div className="space-y-3">
          {metrics.breakdown.map((row) => (
            <div key={row.cat} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className={`font-semibold ${CAT_COLORS[row.cat].text}`}>{row.cat}</span>
                <span className="text-[var(--text-secondary)] tabular-nums">
                  {row.done} done · {row.active} open ({row.pct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--glass-bg-subtle)] border border-[var(--glass-border)]">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: row.pct / 100 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                  className={`h-full origin-left rounded-full ${CAT_COLORS[row.cat].bar}`}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* One-Tap AI Daily Briefing Card with Skeleton Handoff */}
      <section className="glass-card rounded-2xl p-4 space-y-3 border border-[var(--accent-today-border)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[var(--accent-today)]" aria-hidden="true" />
              <span>AI Daily Briefing</span>
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Instant action plan prioritized from your active reminders
            </p>
          </div>
          {canGenerateBriefing && (
            <button
              type="button"
              onClick={handleGenerateBriefing}
              disabled={generating}
              className="shrink-0 rounded-full bg-gradient-to-r from-[#06B6D4] to-[#10B981] px-3.5 py-2 text-xs font-bold text-slate-950 shadow-[0_6px_18px_rgba(6,182,212,0.32)] active:scale-95 disabled:opacity-55 min-h-[38px]"
            >
              {generating ? 'Thinking…' : lastBriefing ? 'Refresh' : 'Generate'}
            </button>
          )}
        </div>

        <AnimatePresence mode="wait">
          {generating && (
            <SkeletonReminderCard
              key="briefing-skeleton"
              label="Synthesizing your daily action briefing…"
            />
          )}

          {!generating && !canGenerateBriefing && (
            <motion.div
              key="briefing-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-4 py-5 text-center"
            >
              <Sparkles className="mx-auto h-5 w-5 text-[var(--text-muted)] mb-1.5" aria-hidden="true" />
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Add a few reminders to unlock your AI Daily Briefing
              </p>
            </motion.div>
          )}

          {!generating && canGenerateBriefing && lastBriefing && (
            <motion.div
              key={lastBriefing.generatedAt}
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              className="rounded-2xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--accent-today)]">
                  {lastBriefing.headline}
                </h3>
                <span className="text-[10px] font-medium text-[var(--text-muted)] shrink-0">
                  {lastBriefing.source === 'local' ? 'Smart Local' : lastBriefing.source}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {lastBriefing.summary}
              </p>
              <ul className="space-y-1.5 pt-0.5">
                {lastBriefing.topFocus.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                    <CheckCircle2
                      className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[var(--accent-upcoming)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="rounded-xl bg-[var(--accent-upcoming-soft)]/70 border border-[var(--accent-upcoming-border)] px-3 py-2 text-[11.5px] text-[var(--text-primary)] leading-snug">
                <strong className="text-[var(--accent-upcoming)]">Coach tip: </strong>
                {lastBriefing.coachTip}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
};
