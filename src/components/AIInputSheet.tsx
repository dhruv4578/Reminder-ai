import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ClipboardPaste,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AISettings,
  ParsedReminderDraft,
  Reminder,
  ReminderCategory,
  ReminderPriority,
  ReminderRepeat,
} from '../types';
import { hasActiveAIKey, parseReminderWithAI, scanNoticeWithAI } from '../lib/aiParser';
import { formatDueLabel, toLocalDateString, toLocalTimeString } from '../lib/dates';
import { haptics } from '../lib/haptics';
import { requestNotificationPermission } from '../lib/notifications';
import { SkeletonReminderCard } from './uiPrimitives';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type WindowWithSpeech = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const SAMPLE_NOTICE = `Hi everyone, quick semester update:
- Submit C Lab File by Friday 4 PM, remind 2 hours early
- OS Quiz 2 on Monday 10:30 AM (high priority)
- Upload YouTube project demo video tomorrow evening 7 PM
- Pay hostel mess fee before 28 Dec 5 PM
Regards, CR`;

interface AIInputSheetProps {
  open: boolean;
  editingReminder: Reminder | null;
  aiSettings: AISettings;
  defaultRepeatDaily: boolean;
  notificationsEnabled: boolean;
  onPermissionChecked?: (status: 'granted' | 'denied' | 'prompt') => void;
  onClose: () => void;
  onSaveSingle: (draft: ParsedReminderDraft, notes: string, existingId?: string) => void;
  onSaveBatch: (drafts: ParsedReminderDraft[]) => void;
  onStartBoardSkeleton?: (label: string) => void;
}

export const AIInputSheet: React.FC<AIInputSheetProps> = ({
  open,
  editingReminder,
  aiSettings,
  defaultRepeatDaily,
  notificationsEnabled,
  onPermissionChecked,
  onClose,
  onSaveSingle,
  onSaveBatch,
}) => {
  const titleId = useId();
  const [mode, setMode] = useState<'single' | 'notice'>('single');
  const [promptText, setPromptText] = useState('');
  const [noticeText, setNoticeText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [draft, setDraft] = useState<ParsedReminderDraft | null>(null);
  const [notes, setNotes] = useState('');
  const [batchDrafts, setBatchDrafts] = useState<Array<ParsedReminderDraft & { selected: boolean }>>([]);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    setStatusNote(null);
    setVoiceError(null);
    setParsing(false);

    if (editingReminder) {
      setMode('single');
      setPromptText('');
      setDraft({
        title: editingReminder.title,
        dueDate: editingReminder.dueDate,
        dueTime: editingReminder.dueTime,
        remindBeforeMins: editingReminder.remindBeforeMins,
        category: editingReminder.category,
        priority: editingReminder.priority,
        repeat: editingReminder.repeat,
      });
      setNotes(editingReminder.notes || '');
      setBatchDrafts([]);
    } else {
      setDraft(null);
      setNotes('');
      setBatchDrafts([]);
      setPromptText('');
      setNoticeText('');
    }
  }, [open, editingReminder]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeKey = hasActiveAIKey(aiSettings);

  const handleParseSingle = async (textOverride?: string) => {
    const input = (textOverride ?? promptText).trim();
    if (!input) return;
    haptics.light();
    setParsing(true);
    setStatusNote(null);
    setDraft(null);

    // Ensure skeleton shimmer is visibly legible for smooth cross-fade handoff
    const [result] = await Promise.all([
      parseReminderWithAI(input, aiSettings, defaultRepeatDaily),
      new Promise((r) => window.setTimeout(r, 420)),
    ]);

    setDraft(result.data);
    setParsing(false);
    if (result.fallbackReason) {
      setStatusNote(result.fallbackReason);
    } else if (result.source === 'local') {
      setStatusNote('Parsed locally offline (add an API key in Settings for Gemini/Groq).');
    } else {
      setStatusNote(`Parsed with ${result.source === 'gemini' ? 'Google Gemini' : 'Groq'}.`);
    }
    haptics.success();
  };

  const handleScanNotice = async (textOverride?: string) => {
    const raw = (textOverride ?? noticeText).trim();
    if (!raw) return;
    haptics.light();
    setParsing(true);
    setStatusNote(null);
    setBatchDrafts([]);

    const [result] = await Promise.all([
      scanNoticeWithAI(raw, aiSettings, defaultRepeatDaily),
      new Promise((r) => window.setTimeout(r, 520)),
    ]);

    setBatchDrafts(result.data.map((item) => ({ ...item, selected: true })));
    setParsing(false);
    setStatusNote(
      result.fallbackReason ||
        `Extracted ${result.data.length} deadline${result.data.length === 1 ? '' : 's'} via ${
          result.source === 'local' ? 'offline Notice Scanner' : result.source
        }.`
    );
    haptics.success();
  };

  const toggleVoice = () => {
    setVoiceError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as WindowWithSpeech;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError('Voice input isn’t supported in this browser. Type your reminder instead.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = true;
      rec.continuous = false;

      let finalTranscript = '';
      rec.onresult = (ev) => {
        let live = '';
        for (let i = 0; i < ev.results.length; i++) {
          const piece = ev.results[i][0]?.transcript || '';
          if (ev.results[i].isFinal) finalTranscript += piece + ' ';
          else live += piece;
        }
        const combined = (finalTranscript + live).trim();
        setPromptText(combined);
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceError('Microphone permission denied or no speech detected.');
      };
      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      haptics.light();
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone.');
    }
  };

  const startManualBlank = () => {
    const now = new Date(Date.now() + 60 * 60_000);
    setDraft({
      title: promptText.trim() || '',
      dueDate: toLocalDateString(now),
      dueTime: toLocalTimeString(now),
      remindBeforeMins: 15,
      category: 'Personal',
      priority: 'medium',
      repeat: defaultRepeatDaily ? 'daily' : 'none',
    });
  };

  const selectedCount = batchDrafts.filter((d) => d.selected).length;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/62 backdrop-blur-[2px]"
          />

          {/* Bottom Sheet */}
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
            className="glass-sheet relative z-10 w-full max-w-[460px] max-h-[90dvh] flex flex-col rounded-t-[28px] overflow-hidden"
            style={{ paddingBottom: 'max(18px, var(--safe-bottom))' }}
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1 shrink-0 cursor-grab active:cursor-grabbing">
              <span className="h-1 w-11 rounded-full bg-[var(--text-muted)]/40" aria-hidden="true" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-5 pt-1 pb-3 shrink-0">
              <div>
                <h2 id={titleId} className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--accent-today)]" aria-hidden="true" />
                  <span>{editingReminder ? 'Edit Reminder' : 'Smart Capture'}</span>
                </h2>
                <p className="text-[11.5px] text-[var(--text-secondary)]">
                  {activeKey
                    ? `Live AI ready · ${aiSettings.provider === 'gemini' ? aiSettings.geminiModel : aiSettings.groqModel}`
                    : 'Offline regex parser active · Works instantly without a key'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close capture sheet"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {/* Mode Switcher (hidden while editing existing reminder) */}
            {!editingReminder && (
              <div className="px-5 pb-3 shrink-0">
                <div className="relative grid grid-cols-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-1">
                  {(['single', 'notice'] as const).map((tab) => {
                    const active = mode === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => {
                          haptics.tick();
                          setMode(tab);
                          setStatusNote(null);
                        }}
                        className={`relative z-10 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
                          active ? 'text-slate-950' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="capture-mode-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                            className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981]"
                          />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-1.5">
                          {tab === 'single' ? (
                            <>
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Voice / Natural</span>
                            </>
                          ) : (
                            <>
                              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Paste Notice</span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 pb-2 space-y-4 overscroll-contain">
              {mode === 'single' ? (
                <>
                  {/* Natural language + Mic bar (skip only if already editing an existing item) */}
                  {!editingReminder && (
                    <div className="space-y-2.5">
                      <div className="relative rounded-2xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] p-3 focus-within:border-[var(--accent-today-border)]">
                        <textarea
                          rows={2}
                          value={promptText}
                          onChange={(e) => setPromptText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleParseSingle();
                            }
                          }}
                          placeholder='e.g. "Submit C lab file Friday 4 PM, remind 2 hours early"'
                          className="w-full resize-none bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none pr-11"
                        />
                        <button
                          type="button"
                          onClick={toggleVoice}
                          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                          className={`absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-xl border transition-all active:scale-95 ${
                            listening
                              ? 'border-[#F43F5E] bg-[#F43F5E] text-white animate-pulse shadow-[0_0_20px_rgba(244,63,94,0.5)]'
                              : 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--accent-today)]'
                          }`}
                        >
                          {listening ? (
                            <MicOff className="h-4.5 w-4.5" aria-hidden="true" />
                          ) : (
                            <Mic className="h-4.5 w-4.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {voiceError && (
                        <p className="text-xs text-[var(--accent-overdue)]">{voiceError}</p>
                      )}

                      {/* Quick example chips */}
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {[
                          'Submit C lab file Friday 4 PM, remind 2 hours early',
                          'Upload YouTube Short tomorrow 6 PM high priority',
                          'Gym & stretch daily 7 AM',
                        ].map((sample) => (
                          <button
                            key={sample}
                            type="button"
                            onClick={() => {
                              haptics.tick();
                              setPromptText(sample);
                              handleParseSingle(sample);
                            }}
                            className="shrink-0 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-bg-hover)]"
                          >
                            {sample.slice(0, 28)}…
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleParseSingle()}
                          disabled={!promptText.trim() || parsing}
                          className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981] py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-45 min-h-[44px] active:scale-[0.98] transition-transform"
                        >
                          <Wand2 className="h-4 w-4" aria-hidden="true" />
                          <span>{parsing ? 'Parsing…' : 'Parse with AI'}</span>
                        </button>
                        {!draft && (
                          <button
                            type="button"
                            onClick={startManualBlank}
                            className="rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] min-h-[44px]"
                          >
                            Manual
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Skeleton Handoff -> Finished Editable Reminder Card */}
                  <AnimatePresence mode="wait">
                    {parsing && (
                      <SkeletonReminderCard key="skeleton-single" label="Extracting date, priority & lead alert…" />
                    )}

                    {!parsing && draft && (
                      <motion.form
                        key="parsed-form"
                        initial={{ opacity: 0, y: 8, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!draft.title.trim()) return;
                          haptics.success();
                          if (notificationsEnabled) {
                            void requestNotificationPermission().then((p) => {
                              onPermissionChecked?.(p);
                            });
                          }
                          onSaveSingle(draft, notes.trim(), editingReminder?.id);
                          onClose();
                        }}
                        className="glass-card rounded-2xl p-4 space-y-3 border border-[var(--accent-upcoming-border)]"
                      >
                        {statusNote && (
                          <p className="text-[11px] font-medium text-[var(--accent-today)]">{statusNote}</p>
                        )}

                        <div>
                          <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                            Title
                          </label>
                          <input
                            type="text"
                            required
                            value={draft.title}
                            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                            placeholder="What needs to get done?"
                            className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent-today)] focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              required
                              value={draft.dueDate}
                              onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-today)] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Time
                            </label>
                            <input
                              type="time"
                              required
                              value={draft.dueTime}
                              onChange={(e) => setDraft({ ...draft, dueTime: e.target.value })}
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-today)] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Category
                            </label>
                            <select
                              value={draft.category}
                              onChange={(e) =>
                                setDraft({ ...draft, category: e.target.value as ReminderCategory })
                              }
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--bg-elevated)] px-2 py-2 text-xs text-[var(--text-primary)]"
                            >
                              <option value="College">College</option>
                              <option value="YouTube">YouTube</option>
                              <option value="Personal">Personal</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Priority
                            </label>
                            <select
                              value={draft.priority}
                              onChange={(e) =>
                                setDraft({ ...draft, priority: e.target.value as ReminderPriority })
                              }
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--bg-elevated)] px-2 py-2 text-xs text-[var(--text-primary)]"
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Repeat
                            </label>
                            <select
                              value={draft.repeat}
                              onChange={(e) =>
                                setDraft({ ...draft, repeat: e.target.value as ReminderRepeat })
                              }
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--bg-elevated)] px-2 py-2 text-xs text-[var(--text-primary)]"
                            >
                              <option value="none">None</option>
                              <option value="daily">Daily</option>
                              <option value="weekly">Weekly</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Remind early (mins)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={10080}
                              value={draft.remindBeforeMins}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  remindBeforeMins: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                              Notes (optional)
                            </label>
                            <input
                              type="text"
                              value={notes}
                              onChange={(e) => setNotes(e.target.value)}
                              placeholder="Link, room, PDF…"
                              className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#10B981] py-3 text-sm font-bold text-slate-950 shadow-[0_6px_20px_rgba(16,185,129,0.35)] active:scale-[0.98] transition-transform min-h-[46px]"
                        >
                          <Check className="h-4.5 w-4.5 stroke-[2.8]" aria-hidden="true" />
                          <span>{editingReminder ? 'Save Changes' : 'Add Reminder'}</span>
                        </button>
                      </motion.form>
                    )}
                  </AnimatePresence>
                </>
              ) : (
                /* Paste-to-Remind (Multi-deadline Notice Scanner) */
                <div className="space-y-3">
                  <div className="rounded-2xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] p-3 focus-within:border-[var(--accent-today-border)]">
                    <textarea
                      rows={4}
                      value={noticeText}
                      onChange={(e) => setNoticeText(e.target.value)}
                      placeholder="Paste a messy WhatsApp message or college notice with multiple dates…"
                      className="w-full resize-none bg-transparent text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleScanNotice()}
                      disabled={!noticeText.trim() || parsing}
                      className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981] py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-45 min-h-[44px]"
                    >
                      <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
                      <span>{parsing ? 'Scanning…' : 'Extract Deadlines'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        haptics.tick();
                        setNoticeText(SAMPLE_NOTICE);
                        handleScanNotice(SAMPLE_NOTICE);
                      }}
                      className="rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)] min-h-[44px] whitespace-nowrap"
                    >
                      Try Sample
                    </button>
                  </div>

                  <AnimatePresence mode="wait">
                    {parsing && (
                      <div key="skeleton-batch" className="space-y-2.5">
                        <SkeletonReminderCard label="Scanning notice for deadlines…" />
                        <SkeletonReminderCard label="Structuring cards…" />
                      </div>
                    )}

                    {!parsing && batchDrafts.length > 0 && (
                      <motion.div
                        key="batch-results"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-2.5"
                      >
                        {statusNote && (
                          <p className="text-[11px] font-medium text-[var(--accent-today)]">{statusNote}</p>
                        )}
                        {batchDrafts.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            role="checkbox"
                            aria-checked={item.selected}
                            onClick={() => {
                              haptics.tick();
                              setBatchDrafts((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, selected: !it.selected } : it
                                )
                              );
                            }}
                            className={`w-full flex items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${
                              item.selected
                                ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)]/60'
                                : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] opacity-60'
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                item.selected
                                  ? 'border-transparent bg-[#10B981] text-slate-950'
                                  : 'border-[var(--glass-border-strong)]'
                              }`}
                            >
                              {item.selected && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                                {item.title}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                                <span>{formatDueLabel(item.dueDate, item.dueTime)}</span>
                                <span>·</span>
                                <span>{item.category}</span>
                                <span>·</span>
                                <span className="capitalize">{item.priority}</span>
                              </div>
                            </div>
                          </button>
                        ))}

                        <button
                          type="button"
                          disabled={selectedCount === 0}
                          onClick={() => {
                            const picked = batchDrafts
                              .filter((d) => d.selected)
                              .map(({ selected: _, ...rest }) => rest);
                            haptics.success();
                            if (notificationsEnabled) {
                              void requestNotificationPermission().then((p) => {
                                onPermissionChecked?.(p);
                              });
                            }
                            onSaveBatch(picked);
                            onClose();
                          }}
                          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#10B981] py-3 text-sm font-bold text-slate-950 disabled:opacity-40 min-h-[46px]"
                        >
                          <Plus className="h-4.5 w-4.5 stroke-[2.8]" aria-hidden="true" />
                          <span>{`Add ${selectedCount} Reminder${selectedCount === 1 ? '' : 's'}`}</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
