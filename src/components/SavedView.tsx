import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Download,
  Flame,
  Pin,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CompletedHistoryEntry, Reminder, StreakState } from '../types';
import { formatDueLabel } from '../lib/dates';
import { haptics } from '../lib/haptics';
import { HoldToConfirmButton, ProgressActionButton } from './uiPrimitives';
import { ReminderCard } from './ReminderCard';

interface SavedViewProps {
  reminders: Reminder[];
  history: CompletedHistoryEntry[];
  streak: StreakState;
  onRestoreHistory: (entry: CompletedHistoryEntry) => void;
  onClearHistory: () => void;
  onBackupJSON: () => void;
  onImportJSON: (raw: string) => { ok: boolean; message: string };
  onComplete: (r: Reminder) => void;
  onSnoozeQuick: (r: Reminder, mode: 'hour' | 'evening' | 'tomorrow') => void;
  onOpenSnoozeSlider: (r: Reminder) => void;
  onTogglePin: (r: Reminder) => void;
  onEdit: (r: Reminder) => void;
  onDelete: (r: Reminder) => void;
  onExportICS: (r: Reminder) => void;
  onOpenFocus: (r: Reminder) => void;
  onBreakDown: (r: Reminder) => Promise<void>;
}

export const SavedView: React.FC<SavedViewProps> = ({
  reminders,
  history,
  streak,
  onRestoreHistory,
  onClearHistory,
  onBackupJSON,
  onImportJSON,
  ...cardActions
}) => {
  const [subTab, setSubTab] = useState<'pinned' | 'history'>('pinned');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pinned = reminders.filter((r) => r.pinned);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const res = onImportJSON(text);
      setImportStatus(res.message);
      if (res.ok) haptics.success();
      else haptics.warning();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Streak + Stats summary */}
      <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F43F5E]/25 to-amber-500/25 border border-amber-400/30">
            <Flame className="h-6 w-6 text-amber-400" aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold tabular-nums text-[var(--text-primary)] leading-tight">
              {streak.count} day streak
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {history.length} completed · {pinned.length} pinned
            </div>
          </div>
        </div>
      </div>

      {/* Backup / Restore JSON strip */}
      <div className="glass-card rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">Offline Vault Backup</div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Export reminders & history to JSON (API keys excluded)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ProgressActionButton
            variant="primary"
            label="Backup JSON"
            doneLabel="Exported"
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onAction={onBackupJSON}
            className="flex-1"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-full border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-4 min-h-[42px] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
        {importStatus && (
          <p className="text-[11px] font-medium text-[var(--accent-today)]">{importStatus}</p>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="relative grid grid-cols-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-1">
        {(
          [
            { id: 'pinned', label: `Pinned (${pinned.length})`, Icon: Pin },
            { id: 'history', label: `Completed (${history.length})`, Icon: CheckCircle2 },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                haptics.tick();
                setSubTab(id);
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
                active ? 'text-slate-950' : 'text-[var(--text-secondary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="saved-subtab-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981]"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {subTab === 'pinned' ? (
        pinned.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <Pin className="mx-auto h-6 w-6 text-[var(--text-muted)] mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Nothing saved or completed yet.
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Pin important reminders from the card menu to keep them handy here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <AnimatePresence mode="popLayout">
              {pinned.map((r) => (
                <ReminderCard key={r.id} reminder={r} {...cardActions} />
              ))}
            </AnimatePresence>
          </div>
        )
      ) : (
        <div className="space-y-3">
          {history.length > 0 && (
            <div className="flex justify-end">
              <HoldToConfirmButton
                compact
                label="Hold to Clear Completed"
                holdingLabel="Clearing history…"
                icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onConfirm={onClearHistory}
              />
            </div>
          )}

          {history.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <CheckCircle2 className="mx-auto h-6 w-6 text-[var(--text-muted)] mb-2" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Nothing saved or completed yet.
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Swipe right on any reminder to finish it and build your streak.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence mode="popLayout">
                {history.map((entry) => (
                  <motion.div
                    key={entry.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-upcoming)]" aria-hidden="true" />
                        <span className="text-sm font-medium text-[var(--text-secondary)] line-through truncate">
                          {entry.title}
                        </span>
                      </div>
                      <div className="mt-1 pl-6 text-[11px] text-[var(--text-muted)]">
                        {entry.category} · Was {formatDueLabel(entry.dueDate, entry.dueTime)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        haptics.light();
                        onRestoreHistory(entry);
                      }}
                      aria-label={`Restore ${entry.title}`}
                      className="flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
