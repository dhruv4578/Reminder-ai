import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Flame,
  Sparkles,
  Undo2,
  Zap,
} from 'lucide-react';
import type {
  AISettings,
  AppState,
  AuthUser,
  CompletedHistoryEntry,
  DailyBriefing,
  NavStyle,
  NavTab,
  ParsedReminderDraft,
  PendingVerification,
  Reminder,
  ReminderCategory,
  ThemeMode,
  TimeframeFilter,
  UrgencyGroup,
  UserPreferences,
} from './types';
import {
  computeNextRepeatDate,
  computeSnoozeTarget,
  formatDueLabel,
  getUrgencyGroup,
  matchesTimeframe,
  parseLocalDateTime,
  toLocalDateString,
  toLocalTimeString,
} from './lib/dates';
import {
  clearUserStorage,
  createEmptyState,
  exportBackupJSON,
  loadUserState,
  parseBackupJSON,
  saveGlobalTheme,
  saveUserBriefing,
  saveUserHistory,
  saveUserReminders,
  saveUserSettings,
  saveUserStreak,
} from './lib/storage';
import {
  getCurrentSessionUser,
  getSupabaseClient,
  mapSupabaseUser,
  signOutUser,
} from './lib/auth';
import { generateStarterSteps } from './lib/aiParser';
import { exportReminderToICS } from './lib/icsExport';
import { haptics, setHapticsEnabled } from './lib/haptics';
import {
  cancelReminderNotifications,
  clearAllWebNotificationTimers,
  getNotificationPermissionStatus,
  initNotificationChannel,
  registerNotificationTapListener,
  requestNotificationPermission,
  scheduleSmartNotification,
  sendTestNotification,
  type NotificationPermissionState,
} from './lib/notifications';
import { AuthScreen } from './components/AuthScreen';
import { VerifyScreen } from './components/VerifyScreen';
import { LiquidNav } from './components/LiquidNav';
import { LiquidProgress } from './components/LiquidProgress';
import { ThemeSplash } from './components/ThemeSplash';
import { ReminderCard } from './components/ReminderCard';
import { AIInputSheet } from './components/AIInputSheet';
import { FocusSheet } from './components/FocusSheet';
import { SnoozeSheet } from './components/SnoozeSheet';
import { StatsView } from './components/StatsView';
import { SavedView } from './components/SavedView';
import { SettingsView } from './components/SettingsView';
import { MagneticFab, SkeletonReminderCard } from './components/uiPrimitives';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ToastState {
  id: number;
  message: string;
  accent?: 'emerald' | 'cyan' | 'rose';
  undoAction?: () => void;
  calendarReminder?: Reminder;
}

const TIMEFRAMES: Array<{ id: TimeframeFilter; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All' },
];

const GROUP_META: Record<
  UrgencyGroup,
  { title: string; dot: string; text: string; badge: string }
> = {
  overdue: {
    title: 'Overdue',
    dot: 'bg-[#F43F5E] shadow-[0_0_10px_#F43F5E]',
    text: 'text-[var(--accent-overdue)]',
    badge: 'border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] text-[var(--accent-overdue)]',
  },
  today: {
    title: 'Today',
    dot: 'bg-[#06B6D4] shadow-[0_0_10px_#06B6D4]',
    text: 'text-[var(--accent-today)]',
    badge: 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--accent-today)]',
  },
  upcoming: {
    title: 'Upcoming',
    dot: 'bg-[#10B981] shadow-[0_0_10px_#10B981]',
    text: 'text-[var(--accent-upcoming)]',
    badge: 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)]',
  },
};

function makeId(prefix = 'rem'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function readTabFromHash(): NavTab {
  const h = window.location.hash.replace(/^#/, '').toLowerCase();
  if (h === 'stats' || h === 'saved' || h === 'settings' || h === 'home') return h;
  return 'home';
}

export default function App() {
  const [state, setState] = useState<AppState>(() => createEmptyState());
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingVerify, setPendingVerify] = useState<PendingVerification | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>(() => readTabFromHash());
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ReminderCategory>('all');

  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [focusReminder, setFocusReminder] = useState<Reminder | null>(null);
  const [snoozeReminder, setSnoozeReminder] = useState<Reminder | null>(null);
  const [boardSkeletonLabel, setBoardSkeletonLabel] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [deferredInstall, setDeferredInstall] = useState<BeforeInstallPromptEvent | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermissionState>('prompt');
  const remindersRef = useRef<Reminder[]>([]);
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    remindersRef.current = state.reminders;
  }, [state.reminders]);

  const resetActiveMemoryState = useCallback((preserveTheme?: ThemeMode) => {
    setState((prev) => createEmptyState(preserveTheme ?? prev.theme));
    setLoadedUserId(null);
    setAiSheetOpen(false);
    setEditingReminder(null);
    setFocusReminder(null);
    setSnoozeReminder(null);
    setBoardSkeletonLabel(null);
    setTimeframe('all');
    setCategoryFilter('all');
  }, []);

  const hydrateForUser = useCallback((authUser: AuthUser) => {
    setState(loadUserState(authUser.id));
    setLoadedUserId(authUser.id);
    setUser(authUser);
    setPendingVerify(null);
  }, []);

  // Sync haptics toggle
  useEffect(() => {
    setHapticsEnabled(state.prefs.hapticsEnabled);
  }, [state.prefs.hapticsEnabled]);

  // Persist strictly to the signed-in user's isolated localStorage keys once hydrated
  useEffect(() => {
    if (!user || loadedUserId !== user.id) return;
    saveUserReminders(user.id, state.reminders);
  }, [user, loadedUserId, state.reminders]);

  useEffect(() => {
    if (!user || loadedUserId !== user.id) return;
    saveUserHistory(user.id, state.history);
  }, [user, loadedUserId, state.history]);

  useEffect(() => {
    if (!user || loadedUserId !== user.id) return;
    saveUserStreak(user.id, state.streak);
  }, [user, loadedUserId, state.streak]);

  useEffect(() => {
    if (!user || loadedUserId !== user.id) {
      saveGlobalTheme(state.theme);
      return;
    }
    saveUserSettings(user.id, {
      theme: state.theme,
      navStyle: state.navStyle,
      ai: state.ai,
      prefs: state.prefs,
    });
  }, [user, loadedUserId, state.theme, state.navStyle, state.ai, state.prefs]);

  useEffect(() => {
    if (!user || loadedUserId !== user.id) return;
    saveUserBriefing(user.id, state.lastBriefing);
  }, [user, loadedUserId, state.lastBriefing]);

  // Initialize Android notification channel & tap listener (never requests permission on launch)
  useEffect(() => {
    void initNotificationChannel();
    void getNotificationPermissionStatus().then(setNotifPerm);

    let cleanup: (() => void) | undefined;
    let active = true;
    void registerNotificationTapListener((reminderId) => {
      const target = remindersRef.current.find((r) => r.id === reminderId);
      if (target) {
        setActiveTab('home');
        setFocusReminder(target);
      }
    }).then((unsub) => {
      if (active) cleanup = unsub;
      else unsub();
    });

    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  // Theme DOM sync
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
    const ms = document.querySelector('meta[name="color-scheme"]');
    if (ms) ms.setAttribute('content', state.theme);
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute('content', state.theme === 'dark' ? '#0B0F17' : '#F2F6FB');
  }, [state.theme]);

  // Live Supabase Auth session hydration + listener
  useEffect(() => {
    let active = true;
    getCurrentSessionUser().then((sessionUser) => {
      if (!active) return;
      if (sessionUser) {
        hydrateForUser(sessionUser);
      } else {
        resetActiveMemoryState();
      }
      setAuthReady(true);
    });

    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setPendingVerify(null);
        resetActiveMemoryState();
        return;
      }
      if (session?.user) {
        hydrateForUser(mapSupabaseUser(session.user));
      }
      setAuthReady(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrateForUser, resetActiveMemoryState]);

  // Hash-based APK-safe routing + cross-tab theme sync + install prompt
  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace(/^#/, '').toLowerCase();
      if (h === 'add') {
        setAiSheetOpen(true);
        setActiveTab('home');
        return;
      }
      setActiveTab(readTabFromHash());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'pulseremind:theme' && (e.newValue === 'dark' || e.newValue === 'light')) {
        setState((prev) => ({ ...prev, theme: e.newValue as ThemeMode }));
      }
    };
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstall(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if (window.location.hash.replace(/^#/, '') === 'add') {
      setAiSheetOpen(true);
    }

    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const navigateTab = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    if (window.location.hash !== `#${tab}`) {
      window.location.hash = tab;
    }
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const showToast = useCallback((next: Omit<ToastState, 'id'>, durationMs = 4200) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    const id = Date.now();
    setToast({ ...next, id });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, durationMs);
  }, []);

  const handleComplete = useCallback(
    (reminder: Reminder) => {
      const now = new Date();
      const todayStr = toLocalDateString(now);

      const historyEntry: CompletedHistoryEntry = {
        id: makeId('hist'),
        reminderId: reminder.id,
        title: reminder.title,
        category: reminder.category,
        priority: reminder.priority,
        dueDate: reminder.dueDate,
        dueTime: reminder.dueTime,
        completedAt: now.toISOString(),
        snoozeCount: reminder.snoozeCount || 0,
        originalReminder: reminder,
      };

      const nextDue = computeNextRepeatDate(reminder);
      const rescheduledReminder = nextDue
        ? {
            ...reminder,
            dueDate: nextDue.dueDate,
            dueTime: nextDue.dueTime,
            snoozeCount: 0,
            starterSteps: undefined,
            updatedAt: now.toISOString(),
          }
        : null;

      if (rescheduledReminder && state.prefs.notificationsEnabled) {
        void scheduleSmartNotification(rescheduledReminder);
      } else {
        void cancelReminderNotifications(reminder.id);
      }

      setState((prev) => {
        const updatedReminders = rescheduledReminder
          ? prev.reminders.map((r) => (r.id === reminder.id ? rescheduledReminder : r))
          : prev.reminders.filter((r) => r.id !== reminder.id);

        let nextStreak = prev.streak;
        if (prev.streak.lastCompletedDate !== todayStr) {
          nextStreak = { count: prev.streak.count + 1, lastCompletedDate: todayStr };
        }

        return {
          ...prev,
          reminders: updatedReminders,
          history: [historyEntry, ...prev.history].slice(0, 160),
          streak: nextStreak,
        };
      });

      showToast({
        message: nextDue
          ? `Done! Next repeat scheduled (${formatDueLabel(nextDue.dueDate, nextDue.dueTime)})`
          : `Completed "${reminder.title}"`,
        accent: 'emerald',
          undoAction: () => {
          haptics.tick();
          if (state.prefs.notificationsEnabled) {
            void scheduleSmartNotification(reminder);
          }
          setState((prev) => ({
            ...prev,
            reminders: nextDue
              ? prev.reminders.map((r) => (r.id === reminder.id ? reminder : r))
              : [reminder, ...prev.reminders],
            history: prev.history.filter((h) => h.id !== historyEntry.id),
          }));
          setToast(null);
        },
      });
    },
    [showToast, state.prefs.notificationsEnabled]
  );

  const handleApplySnooze = useCallback(
    (reminder: Reminder, target: Date) => {
      const nextDate = toLocalDateString(target);
      const nextTime = toLocalTimeString(target);
      const nextCount = (reminder.snoozeCount || 0) + 1;
      const updated: Reminder = {
        ...reminder,
        dueDate: nextDate,
        dueTime: nextTime,
        snoozeCount: nextCount,
        updatedAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === reminder.id ? updated : r)),
      }));

      if (state.prefs.notificationsEnabled) {
        void scheduleSmartNotification(updated);
      }

      showToast({
        message:
          nextCount === 3
            ? `Snoozed 3× — tap "Break into 2 tiny steps" on the card`
            : `Snoozed to ${formatDueLabel(nextDate, nextTime)}`,
        accent: 'cyan',
      });
    },
    [showToast, state.prefs.notificationsEnabled]
  );

  const handleSnoozeQuick = useCallback(
    (reminder: Reminder, mode: 'hour' | 'evening' | 'tomorrow') => {
      handleApplySnooze(reminder, computeSnoozeTarget(mode));
    },
    [handleApplySnooze]
  );

  const handleTogglePin = useCallback((reminder: Reminder) => {
    setState((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === reminder.id ? { ...r, pinned: !r.pinned, updatedAt: new Date().toISOString() } : r
      ),
    }));
  }, []);

  const handleDelete = useCallback(
    (reminder: Reminder) => {
      void cancelReminderNotifications(reminder.id);
      setState((prev) => ({
        ...prev,
        reminders: prev.reminders.filter((r) => r.id !== reminder.id),
      }));
      showToast({
        message: 'Reminder deleted',
        accent: 'rose',
        undoAction: () => {
          haptics.tick();
          if (state.prefs.notificationsEnabled) {
            void scheduleSmartNotification(reminder);
          }
          setState((prev) => ({ ...prev, reminders: [reminder, ...prev.reminders] }));
          setToast(null);
        },
      });
    },
    [showToast, state.prefs.notificationsEnabled]
  );

  const handleExportICS = useCallback(
    (reminder: Reminder) => {
      const filename = exportReminderToICS(reminder);
      showToast({ message: `Exported ${filename} alarm`, accent: 'emerald' }, 2600);
    },
    [showToast]
  );

  const handleBreakDown = useCallback(
    async (reminder: Reminder) => {
      setBoardSkeletonLabel('Breaking task into 2 tiny starter steps…');
      const res = await generateStarterSteps(reminder, state.ai);
      setBoardSkeletonLabel(null);
      setState((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) =>
          r.id === reminder.id
            ? { ...r, starterSteps: res.data, updatedAt: new Date().toISOString() }
            : r
        ),
      }));
      haptics.success();
      showToast({
        message: res.fallbackReason
          ? `Added 2 starter steps (${res.fallbackReason})`
          : `Added 2 tiny starter steps via ${res.source === 'local' ? 'built-in template' : res.source}`,
        accent: 'cyan',
      });
    },
    [state.ai, showToast]
  );

  const handleSaveSingle = useCallback(
    (draft: ParsedReminderDraft, notes: string, existingId?: string) => {
      const nowIso = new Date().toISOString();
      if (existingId) {
        const existing = state.reminders.find((r) => r.id === existingId);
        const updated: Reminder | null = existing
          ? { ...existing, ...draft, notes: notes || undefined, updatedAt: nowIso }
          : null;
        setState((prev) => ({
          ...prev,
          reminders: prev.reminders.map((r) =>
            r.id === existingId ? { ...r, ...draft, notes: notes || undefined, updatedAt: nowIso } : r
          ),
        }));
        if (updated && state.prefs.notificationsEnabled) {
          void (async () => {
            const p = await getNotificationPermissionStatus();
            setNotifPerm(p);
            if (p === 'granted') await scheduleSmartNotification(updated);
          })();
        }
        showToast({ message: 'Reminder updated', accent: 'emerald' }, 2500);
        return;
      }

      const created: Reminder = {
        id: makeId('rem'),
        ...draft,
        notes: notes || undefined,
        pinned: false,
        completed: false,
        snoozeCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setState((prev) => ({ ...prev, reminders: [created, ...prev.reminders] }));

      if (state.prefs.notificationsEnabled) {
        void (async () => {
          const p = await getNotificationPermissionStatus();
          setNotifPerm(p);
          if (p === 'granted') await scheduleSmartNotification(created);
        })();
      }

      showToast(
        {
          message: `Added "${created.title}"`,
          accent: 'emerald',
          calendarReminder: state.prefs.autoCalendarPrompt ? created : undefined,
        },
        state.prefs.autoCalendarPrompt ? 6000 : 2800
      );
    },
    [showToast, state.prefs.autoCalendarPrompt, state.prefs.notificationsEnabled, state.reminders]
  );

  const handleSaveBatch = useCallback(
    (drafts: ParsedReminderDraft[]) => {
      const nowIso = new Date().toISOString();
      const created: Reminder[] = drafts.map((d) => ({
        id: makeId('rem'),
        ...d,
        pinned: false,
        completed: false,
        snoozeCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
      setState((prev) => ({ ...prev, reminders: [...created, ...prev.reminders] }));

      if (state.prefs.notificationsEnabled) {
        void (async () => {
          const p = await getNotificationPermissionStatus();
          setNotifPerm(p);
          if (p === 'granted') {
            await Promise.all(created.map((item) => scheduleSmartNotification(item)));
          }
        })();
      }

      showToast({
        message: `Added ${created.length} reminder${created.length === 1 ? '' : 's'} from notice`,
        accent: 'emerald',
      });
    },
    [showToast, state.prefs.notificationsEnabled]
  );

  const handleRestoreHistory = useCallback(
    (entry: CompletedHistoryEntry) => {
      const nowIso = new Date().toISOString();
      const restored: Reminder = entry.originalReminder
        ? { ...entry.originalReminder, completed: false, updatedAt: nowIso }
        : {
            id: makeId('rem'),
            title: entry.title,
            category: entry.category,
            priority: entry.priority,
            dueDate: entry.dueDate,
            dueTime: entry.dueTime,
            remindBeforeMins: 15,
            repeat: 'none',
            snoozeCount: entry.snoozeCount || 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      setState((prev) => ({
        ...prev,
        reminders: [restored, ...prev.reminders],
        history: prev.history.filter((h) => h.id !== entry.id),
      }));
      showToast({ message: `Restored "${entry.title}"`, accent: 'cyan' }, 2600);
    },
    [showToast]
  );

  const handleBackupJSON = useCallback(() => {
    const { filename } = exportBackupJSON(state);
    showToast({ message: `Downloaded ${filename}`, accent: 'emerald' }, 2600);
  }, [state, showToast]);

  const handleImportJSON = useCallback((raw: string): { ok: boolean; message: string } => {
    const parsed = parseBackupJSON(raw);
    if (!parsed || !parsed.reminders) {
      return { ok: false, message: 'Invalid backup file. Choose a PulseRemind JSON export.' };
    }
    setState((prev) => ({
      ...prev,
      reminders: parsed.reminders!,
      history: parsed.history ?? prev.history,
      streak: parsed.streak ?? prev.streak,
      theme: parsed.theme ?? prev.theme,
      navStyle: parsed.navStyle ?? prev.navStyle,
      prefs: parsed.prefs ?? prev.prefs,
    }));
    return { ok: true, message: `Imported ${parsed.reminders.length} reminders.` };
  }, []);

  const handleToggleNotifications = useCallback(
    async (next: boolean) => {
      if (!next) {
        clearAllWebNotificationTimers();
        await Promise.all(state.reminders.map((r) => cancelReminderNotifications(r.id)));
        setState((prev) => ({
          ...prev,
          prefs: { ...prev.prefs, notificationsEnabled: false },
        }));
        showToast({ message: 'Smart notifications paused', accent: 'cyan' }, 2400);
        return;
      }

      const perm = await requestNotificationPermission();
      setNotifPerm(perm);
      if (perm !== 'granted') {
        setState((prev) => ({
          ...prev,
          prefs: { ...prev.prefs, notificationsEnabled: false },
        }));
        showToast({ message: 'Allow notifications in browser/Android settings', accent: 'rose' }, 3400);
        return;
      }

      setState((prev) => ({
        ...prev,
        prefs: { ...prev.prefs, notificationsEnabled: true },
      }));
      await Promise.all(state.reminders.map((r) => scheduleSmartNotification(r)));
      showToast({ message: 'Smart notifications enabled', accent: 'emerald' }, 2400);
    },
    [state.reminders, showToast]
  );

  const handleSendTestNotification = useCallback(async () => {
    const res = await sendTestNotification();
    const perm = await getNotificationPermissionStatus();
    setNotifPerm(perm);
    return res;
  }, []);

  const handleClearAllData = useCallback(() => {
    clearAllWebNotificationTimers();
    state.reminders.forEach((r) => {
      void cancelReminderNotifications(r.id);
    });
    if (user) {
      clearUserStorage(user.id);
    }
    setState((prev) => ({
      ...prev,
      reminders: [],
      history: [],
      streak: { count: 0, lastCompletedDate: null },
      lastBriefing: null,
    }));
    showToast({ message: 'All your reminders & history cleared', accent: 'cyan' }, 2600);
  }, [user, state.reminders, showToast]);

  const handleSignOut = useCallback(async () => {
    clearAllWebNotificationTimers();
    await signOutUser();
    setUser(null);
    setPendingVerify(null);
    resetActiveMemoryState();
    setActiveTab('home');
    window.location.hash = 'home';
    showToast({ message: 'Signed out cleanly', accent: 'cyan' }, 2500);
  }, [resetActiveMemoryState, showToast]);

  // Urgency counts & Daily Completion Gauge metrics
  const { counts, completedToday, totalTodayTarget } = useMemo(() => {
    const now = new Date();
    const todayStr = toLocalDateString(now);
    const c = { overdue: 0, today: 0, upcoming: 0 };
    for (const r of state.reminders) {
      c[getUrgencyGroup(r, now)] += 1;
    }
    const doneToday = state.history.filter(
      (h) => toLocalDateString(new Date(h.completedAt)) === todayStr
    ).length;
    return {
      counts: c,
      completedToday: doneToday,
      totalTodayTarget: doneToday + c.today + c.overdue,
    };
  }, [state.reminders, state.history]);

  // Filtered & grouped reminders for Home Urgency Board
  const grouped = useMemo(() => {
    const now = new Date();
    const filtered = state.reminders
      .filter((r) => matchesTimeframe(r, timeframe, now))
      .filter((r) => (categoryFilter === 'all' ? true : r.category === categoryFilter))
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return (
          parseLocalDateTime(a.dueDate, a.dueTime).getTime() -
          parseLocalDateTime(b.dueDate, b.dueTime).getTime()
        );
      });

    const buckets: Record<UrgencyGroup, Reminder[]> = {
      overdue: [],
      today: [],
      upcoming: [],
    };
    for (const r of filtered) {
      buckets[getUrgencyGroup(r, now)].push(r);
    }
    return buckets;
  }, [state.reminders, timeframe, categoryFilter]);

  const cardActions = {
    onComplete: handleComplete,
    onSnoozeQuick: handleSnoozeQuick,
    onOpenSnoozeSlider: (r: Reminder) => setSnoozeReminder(r),
    onTogglePin: handleTogglePin,
    onEdit: (r: Reminder) => {
      setEditingReminder(r);
      setAiSheetOpen(true);
    },
    onDelete: handleDelete,
    onExportICS: handleExportICS,
    onOpenFocus: (r: Reminder) => setFocusReminder(r),
    onBreakDown: handleBreakDown,
  };

  const hasVisibleHomeCards =
    grouped.overdue.length + grouped.today.length + grouped.upcoming.length > 0;

  // Floating toast overlay reused cleanly across Auth, Verify, and Main App
  const floatingToast = (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 12, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 460, damping: 30 }}
          role="status"
          className="pointer-events-auto glass-strong flex w-full items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs shadow-2xl border border-[var(--glass-border-strong)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            {toast.accent === 'rose' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--accent-overdue)]" aria-hidden="true" />
            ) : toast.accent === 'cyan' ? (
              <Clock className="h-4 w-4 shrink-0 text-[var(--accent-today)]" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-upcoming)]" aria-hidden="true" />
            )}
            <span className="text-[var(--text-primary)] font-medium truncate">
              {toast.message}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {toast.calendarReminder && (
              <button
                type="button"
                onClick={() => {
                  handleExportICS(toast.calendarReminder!);
                  setToast(null);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-upcoming-soft)] border border-[var(--accent-upcoming-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-upcoming)]"
              >
                <CalendarPlus className="h-3 w-3" aria-hidden="true" />
                <span>.ics</span>
              </button>
            )}
            {toast.undoAction && (
              <button
                type="button"
                onClick={toast.undoAction}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-today-soft)] border border-[var(--accent-today-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-today)]"
              >
                <Undo2 className="h-3 w-3" aria-hidden="true" />
                <span>Undo</span>
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  // Loading gate while resolving live Supabase session
  if (!authReady) {
    return (
      <div className="ambient-canvas min-h-[100dvh] w-full flex flex-col items-center justify-center gap-3 px-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-slate-950 shadow-[0_0_28px_rgba(6,182,212,0.42)] animate-pulse">
          <Zap className="h-6 w-6 stroke-[2.6]" aria-hidden="true" />
        </div>
        <p className="text-xs font-medium text-[var(--text-secondary)]">Checking session…</p>
      </div>
    );
  }

  // Unauthenticated / Verification Gate
  if (!user) {
    return (
      <>
        <AnimatePresence mode="wait">
          {pendingVerify ? (
            <motion.div
              key="screen-verify"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.24 }}
            >
              <VerifyScreen
                pending={pendingVerify}
                theme={state.theme}
                onThemeChange={(t) => setState((prev) => ({ ...prev, theme: t }))}
                onBack={() => setPendingVerify(null)}
                onResent={(msg) => showToast({ message: msg, accent: 'cyan' }, 4500)}
                onVerified={(verifiedUser) => {
                  hydrateForUser(verifiedUser);
                  navigateTab('home');
                  showToast({ message: `Welcome back, ${verifiedUser.username}!`, accent: 'emerald' }, 3200);
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="screen-auth"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <AuthScreen
                theme={state.theme}
                onThemeChange={(t) => setState((prev) => ({ ...prev, theme: t }))}
                onRequireVerify={(pending, msg) => {
                  setPendingVerify(pending);
                  if (msg) showToast({ message: msg, accent: 'cyan' }, 5500);
                }}
                onAuthenticated={(authUser) => {
                  hydrateForUser(authUser);
                  navigateTab('home');
                  showToast({ message: `Welcome back, ${authUser.username}!`, accent: 'emerald' }, 3000);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status Toast for real Supabase email verification / resend feedback */}
        <div
          className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4"
          style={{ bottom: 'max(18px, var(--safe-bottom))' }}
        >
          <div className="w-full max-w-[420px]">{floatingToast}</div>
        </div>
      </>
    );
  }

  return (
    <div className="ambient-canvas min-h-[100dvh] w-full flex justify-center">
      {/* Handheld mobile-first shell centered cleanly on desktop */}
      <div className="relative flex min-h-[100dvh] w-full max-w-[460px] flex-col md:border-x md:border-[var(--glass-border)]">
        {/* Compact Sticky Header — NO Search UI anywhere */}
        <header
          className="sticky top-0 z-30 flex items-center justify-between gap-2.5 px-4 pb-2.5 backdrop-blur-xl bg-[var(--bg-base)]/68 border-b border-[var(--glass-border)]"
          style={{ paddingTop: 'max(12px, var(--safe-top))' }}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.34)]">
              <Zap className="h-4.5 w-4.5 stroke-[2.6]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-none flex items-center gap-1.5">
                <span className="truncate">PulseRemind</span>
                <span className="rounded-md bg-[var(--accent-today-soft)] border border-[var(--accent-today-border)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--accent-today)] tracking-wide">
                  AI
                </span>
              </h1>
              <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)] truncate">
                {activeTab === 'home'
                  ? `${counts.overdue} late · ${counts.today} today · ${counts.upcoming} next`
                  : activeTab === 'stats'
                    ? 'Heatmap, insights & AI briefing'
                    : activeTab === 'saved'
                      ? 'Pinned, history & backup'
                      : `${user.username} · AI key & prefs`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LiquidProgress
              completedToday={completedToday}
              totalToday={totalTodayTarget}
            />
            <ThemeSplash
              theme={state.theme}
              onChange={(t: ThemeMode) => setState((prev) => ({ ...prev, theme: t }))}
            />
          </div>
        </header>

        {/* Main Scrollable Content Region */}
        <main
          ref={scrollRef}
          className="app-scroll-region flex-1 overflow-y-auto px-4 pt-3.5"
          style={{ paddingBottom: 'calc(152px + var(--safe-bottom))' }}
        >
          <AnimatePresence mode="wait">
            {activeTab === 'home' && (
              <motion.div
                key="tab-home"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                {/* Compact HUD Status Strip */}
                <section aria-label="Reminder summary" className="grid grid-cols-4 gap-2">
                  <div className="glass-card rounded-2xl p-2.5 text-center">
                    <div className="text-base font-bold tabular-nums text-[var(--accent-overdue)] leading-tight">
                      {counts.overdue}
                    </div>
                    <div className="text-[10px] font-medium text-[var(--text-muted)] mt-0.5">Late</div>
                  </div>
                  <div className="glass-card rounded-2xl p-2.5 text-center">
                    <div className="text-base font-bold tabular-nums text-[var(--accent-today)] leading-tight">
                      {counts.today}
                    </div>
                    <div className="text-[10px] font-medium text-[var(--text-muted)] mt-0.5">Today</div>
                  </div>
                  <div className="glass-card rounded-2xl p-2.5 text-center">
                    <div className="text-base font-bold tabular-nums text-[var(--accent-upcoming)] leading-tight">
                      {counts.upcoming}
                    </div>
                    <div className="text-[10px] font-medium text-[var(--text-muted)] mt-0.5">Next</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tick();
                      navigateTab('stats');
                    }}
                    className="glass-card rounded-2xl p-2.5 text-center hover:bg-[var(--glass-bg-strong)] transition-colors"
                  >
                    <div className="flex items-center justify-center gap-0.5 text-base font-bold tabular-nums text-amber-400 leading-tight">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{state.streak.count}</span>
                    </div>
                    <div className="text-[10px] font-medium text-[var(--text-muted)] mt-0.5">Streak</div>
                  </button>
                </section>

                {/* Tab Pill Glide: Today / Week / Month / All */}
                <div
                  role="tablist"
                  aria-label="Filter timeframe"
                  className="glass-card relative grid grid-cols-4 rounded-2xl p-1"
                >
                  {TIMEFRAMES.map((tf) => {
                    const active = timeframe === tf.id;
                    return (
                      <button
                        key={tf.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          haptics.tick();
                          setTimeframe(tf.id);
                        }}
                        className={`relative z-10 rounded-xl py-2 text-xs font-semibold transition-colors min-h-[36px] ${
                          active ? 'text-slate-950' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="timeframe-glide-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                            className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981] shadow-[0_4px_14px_rgba(6,182,212,0.3)]"
                          />
                        )}
                        <span className="relative z-10">{tf.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Category chip strip */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(['all', 'College', 'YouTube', 'Personal'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        haptics.tick();
                        setCategoryFilter(cat);
                      }}
                      className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                        categoryFilter === cat
                          ? 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--accent-today)] font-semibold'
                          : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {cat === 'all' ? 'All' : cat}
                    </button>
                  ))}
                </div>

                {state.reminders.length > 0 && (
                  <div className="flex items-center justify-between px-1 text-[10.5px] text-[var(--text-muted)]">
                    <span>Swipe → Done · Swipe ← Snooze</span>
                    <span>Tap card for Focus</span>
                  </div>
                )}

                <AnimatePresence>
                  {boardSkeletonLabel && <SkeletonReminderCard label={boardSkeletonLabel} />}
                </AnimatePresence>

                {/* Urgency Board */}
                {state.reminders.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="glass-card rounded-3xl px-6 py-11 text-center space-y-3"
                  >
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--accent-today)] shadow-[0_0_24px_rgba(6,182,212,0.18)]">
                      <Sparkles className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      No reminders yet
                    </h2>
                    <p className="mx-auto max-w-[260px] text-xs leading-relaxed text-[var(--text-secondary)]">
                      Tap the + button below or use voice to add your first one
                    </p>
                  </motion.div>
                ) : !hasVisibleHomeCards ? (
                  <div className="glass-card rounded-2xl p-8 text-center space-y-2">
                    <Sparkles className="mx-auto h-6 w-6 text-[var(--accent-today)]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      No reminders match this filter
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Switch back to All or pick another category above.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {(['overdue', 'today', 'upcoming'] as const).map((groupKey) => {
                      const items = grouped[groupKey];
                      if (items.length === 0) return null;
                      const meta = GROUP_META[groupKey];
                      return (
                        <section key={groupKey} aria-label={`${meta.title} reminders`} className="space-y-2.5">
                          <div className="flex items-center justify-between px-1">
                            <div className="flex items-center gap-2">
                              <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                              <h2 className={`text-xs font-bold uppercase tracking-wider ${meta.text}`}>
                                {meta.title}
                              </h2>
                            </div>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${meta.badge}`}
                            >
                              {items.length}
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            <AnimatePresence mode="popLayout">
                              {items.map((r) => (
                                <ReminderCard key={r.id} reminder={r} {...cardActions} />
                              ))}
                            </AnimatePresence>
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'stats' && (
              <motion.div
                key="tab-stats"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <StatsView
                  reminders={state.reminders}
                  history={state.history}
                  streak={state.streak}
                  aiSettings={state.ai}
                  lastBriefing={state.lastBriefing}
                  onSaveBriefing={(b: DailyBriefing) =>
                    setState((prev) => ({ ...prev, lastBriefing: b }))
                  }
                />
              </motion.div>
            )}

            {activeTab === 'saved' && (
              <motion.div
                key="tab-saved"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <SavedView
                  reminders={state.reminders}
                  history={state.history}
                  streak={state.streak}
                  onRestoreHistory={handleRestoreHistory}
                  onClearHistory={() => {
                    setState((prev) => ({ ...prev, history: [] }));
                    showToast({ message: 'Cleared completed history', accent: 'rose' }, 2400);
                  }}
                  onBackupJSON={handleBackupJSON}
                  onImportJSON={handleImportJSON}
                  {...cardActions}
                />
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key="tab-settings"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <SettingsView
                  user={user}
                  onSignOut={handleSignOut}
                  theme={state.theme}
                  onThemeChange={(t: ThemeMode) => setState((prev) => ({ ...prev, theme: t }))}
                  navStyle={state.navStyle}
                  onNavStyleChange={(ns: NavStyle) => setState((prev) => ({ ...prev, navStyle: ns }))}
                  ai={state.ai}
                  onAIChange={(ai: AISettings) => setState((prev) => ({ ...prev, ai }))}
                  prefs={state.prefs}
                  onPrefsChange={(prefs: UserPreferences) => setState((prev) => ({ ...prev, prefs }))}
                  onBackupJSON={handleBackupJSON}
                  onClearAllData={handleClearAllData}
                  installPromptAvailable={Boolean(deferredInstall)}
                  onTriggerInstall={async () => {
                    if (!deferredInstall) return;
                    await deferredInstall.prompt();
                    await deferredInstall.userChoice.catch(() => undefined);
                    setDeferredInstall(null);
                  }}
                  notificationPermission={notifPerm}
                  onToggleNotifications={handleToggleNotifications}
                  onSendTestNotification={handleSendTestNotification}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Thumb-Zone Floating Action Bar (Toast + Magnetic FAB) */}
        <div
          className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4"
          style={{ bottom: 'calc(88px + var(--safe-bottom))' }}
        >
          <div className="flex w-full max-w-[436px] flex-col items-end gap-2.5">
            {floatingToast}

            {activeTab === 'home' && (
              <MagneticFab
                onClick={() => {
                  setEditingReminder(null);
                  setAiSheetOpen(true);
                }}
              />
            )}
          </div>
        </div>

        {/* Fixed Liquid Glass Bottom Nav (Home, Stats, Saved, Settings — NO Search) */}
        <LiquidNav
          activeTab={activeTab}
          navStyle={state.navStyle}
          savedCount={state.reminders.filter((r) => r.pinned).length}
          onChange={navigateTab}
        />

        {/* Sheets */}
        <AIInputSheet
          open={aiSheetOpen}
          editingReminder={editingReminder}
          aiSettings={state.ai}
          defaultRepeatDaily={state.prefs.repeatDailyDefault}
          notificationsEnabled={state.prefs.notificationsEnabled}
          onPermissionChecked={(status) => {
            setNotifPerm(status);
            if (status === 'granted' && state.prefs.notificationsEnabled) {
              void Promise.all(remindersRef.current.map((r) => scheduleSmartNotification(r)));
            }
          }}
          onClose={() => {
            setAiSheetOpen(false);
            setEditingReminder(null);
            if (window.location.hash === '#add') window.location.hash = activeTab;
          }}
          onSaveSingle={handleSaveSingle}
          onSaveBatch={handleSaveBatch}
        />

        <FocusSheet
          reminder={focusReminder}
          onClose={() => setFocusReminder(null)}
          onComplete={handleComplete}
        />

        <SnoozeSheet
          reminder={snoozeReminder}
          onClose={() => setSnoozeReminder(null)}
          onApplySnooze={handleApplySnooze}
        />
      </div>
    </div>
  );
}
