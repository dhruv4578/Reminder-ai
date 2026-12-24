import type {
  AISettings,
  AppState,
  CompletedHistoryEntry,
  DailyBriefing,
  NavStyle,
  Reminder,
  StreakState,
  ThemeMode,
  UserPreferences,
} from '../types';
import { toLocalDateString } from './dates';

const THEME_GLOBAL_KEY = 'pulseremind:theme';

function userKey(userId: string, slice: 'reminders' | 'history' | 'streak' | 'settings' | 'briefing'): string {
  return `pulseremind_${userId}_${slice}`;
}

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  groqApiKey: '',
  groqModel: 'llama-3.3-70b-versatile',
};

export const DEFAULT_PREFS: UserPreferences = {
  repeatDailyDefault: false,
  hapticsEnabled: true,
  autoCalendarPrompt: false,
  notificationsEnabled: true,
};

export const DEFAULT_STREAK: StreakState = {
  count: 0,
  lastCompletedDate: null,
};

export function readGlobalTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_GLOBAL_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore storage access errors
  }
  return 'dark';
}

export function saveGlobalTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_GLOBAL_KEY, theme);
  } catch {
    // Ignore
  }
}

export function createEmptyState(themeOverride?: ThemeMode): AppState {
  return {
    reminders: [],
    history: [],
    streak: { count: 0, lastCompletedDate: null },
    theme: themeOverride ?? readGlobalTheme(),
    navStyle: 'name-pill',
    ai: { ...DEFAULT_AI_SETTINGS },
    prefs: { ...DEFAULT_PREFS },
    lastBriefing: null,
  };
}

interface StoredUserSettings {
  theme?: ThemeMode;
  navStyle?: NavStyle;
  ai?: Partial<AISettings>;
  prefs?: Partial<UserPreferences>;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota full or unavailable
  }
}

function isValidNavStyle(v: unknown): v is NavStyle {
  return v === 'name-pill' || v === 'glass-lens' || v === 'hop' || v === 'liquid-notch';
}

export function loadUserState(userId: string): AppState {
  const reminders = safeRead<Reminder[]>(userKey(userId, 'reminders'), []);
  const history = safeRead<CompletedHistoryEntry[]>(userKey(userId, 'history'), []);
  const streak = safeRead<StreakState>(userKey(userId, 'streak'), DEFAULT_STREAK);
  const settings = safeRead<StoredUserSettings>(userKey(userId, 'settings'), {});
  const lastBriefing = safeRead<DailyBriefing | null>(userKey(userId, 'briefing'), null);

  const theme: ThemeMode =
    settings.theme === 'light' || settings.theme === 'dark'
      ? settings.theme
      : readGlobalTheme();

  const navStyle: NavStyle = isValidNavStyle(settings.navStyle)
    ? settings.navStyle
    : 'name-pill';

  return {
    reminders: Array.isArray(reminders) ? reminders : [],
    history: Array.isArray(history) ? history : [],
    streak:
      streak && typeof streak.count === 'number'
        ? { count: Math.max(0, streak.count), lastCompletedDate: streak.lastCompletedDate ?? null }
        : { ...DEFAULT_STREAK },
    theme,
    navStyle,
    ai: {
      ...DEFAULT_AI_SETTINGS,
      ...(settings.ai ?? {}),
    },
    prefs: {
      ...DEFAULT_PREFS,
      ...(settings.prefs ?? {}),
    },
    lastBriefing,
  };
}

export function saveUserReminders(userId: string, reminders: Reminder[]): void {
  safeWrite(userKey(userId, 'reminders'), reminders);
}

export function saveUserHistory(userId: string, history: CompletedHistoryEntry[]): void {
  safeWrite(userKey(userId, 'history'), history);
}

export function saveUserStreak(userId: string, streak: StreakState): void {
  safeWrite(userKey(userId, 'streak'), streak);
}

export function saveUserSettings(
  userId: string,
  settings: { theme: ThemeMode; navStyle: NavStyle; ai: AISettings; prefs: UserPreferences }
): void {
  safeWrite(userKey(userId, 'settings'), settings);
  saveGlobalTheme(settings.theme);
}

export function saveUserBriefing(userId: string, briefing: DailyBriefing | null): void {
  safeWrite(userKey(userId, 'briefing'), briefing);
}

export function clearUserStorage(userId: string): void {
  try {
    localStorage.removeItem(userKey(userId, 'reminders'));
    localStorage.removeItem(userKey(userId, 'history'));
    localStorage.removeItem(userKey(userId, 'streak'));
    localStorage.removeItem(userKey(userId, 'briefing'));
  } catch {
    // Ignore
  }
}

export function exportBackupJSON(state: AppState): { filename: string; json: string } {
  const payload = {
    app: 'PulseRemind AI',
    version: 3,
    exportedAt: new Date().toISOString(),
    data: {
      reminders: state.reminders,
      history: state.history,
      streak: state.streak,
      theme: state.theme,
      navStyle: state.navStyle,
      prefs: state.prefs,
      // Intentionally omit API keys and auth tokens from JSON backups
    },
  };
  const json = JSON.stringify(payload, null, 2);
  const filename = `pulseremind-backup-${toLocalDateString(new Date())}.json`;

  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, json };
}

export function parseBackupJSON(raw: string): Partial<AppState> | null {
  try {
    const parsed = JSON.parse(raw) as { data?: Partial<AppState> } & Partial<AppState>;
    const src = parsed.data ?? parsed;
    if (!Array.isArray(src.reminders)) return null;
    return {
      reminders: src.reminders,
      history: Array.isArray(src.history) ? src.history : [],
      streak:
        src.streak && typeof src.streak.count === 'number'
          ? { count: Math.max(0, src.streak.count), lastCompletedDate: src.streak.lastCompletedDate ?? null }
          : { ...DEFAULT_STREAK },
      theme: src.theme === 'light' || src.theme === 'dark' ? src.theme : undefined,
      navStyle: isValidNavStyle(src.navStyle) ? src.navStyle : undefined,
      prefs: src.prefs ? { ...DEFAULT_PREFS, ...src.prefs } : undefined,
    };
  } catch {
    return null;
  }
}
