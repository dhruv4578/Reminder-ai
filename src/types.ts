export type ReminderCategory = 'College' | 'YouTube' | 'Personal';
export type ReminderPriority = 'low' | 'medium' | 'high';
export type ReminderRepeat = 'none' | 'daily' | 'weekly';
export type UrgencyGroup = 'overdue' | 'today' | 'upcoming';
export type TimeframeFilter = 'today' | 'week' | 'month' | 'all';
export type NavTab = 'home' | 'stats' | 'saved' | 'settings';
export type NavStyle = 'name-pill' | 'glass-lens' | 'hop' | 'liquid-notch';
export type ThemeMode = 'dark' | 'light';
export type AIProvider = 'gemini' | 'groq';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  provider: 'email' | 'google';
  avatarUrl?: string;
  verifiedAt: string;
}

export interface PendingVerification {
  mode: 'signup' | 'otp';
  username: string;
  email: string;
}

export interface DailyBriefing {
  headline: string;
  summary: string;
  topFocus: string[];
  coachTip: string;
  source: 'gemini' | 'groq' | 'local';
  generatedAt: string;
}

export interface Reminder {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD (local)
  dueTime: string; // HH:MM (24h local)
  remindBeforeMins: number;
  category: ReminderCategory;
  priority: ReminderPriority;
  repeat: ReminderRepeat;
  pinned?: boolean;
  completed?: boolean;
  completedAt?: string;
  snoozeCount: number;
  starterSteps?: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedReminderDraft {
  title: string;
  dueDate: string;
  dueTime: string;
  remindBeforeMins: number;
  category: ReminderCategory;
  priority: ReminderPriority;
  repeat: ReminderRepeat;
}

export interface CompletedHistoryEntry {
  id: string;
  reminderId: string;
  title: string;
  category: ReminderCategory;
  priority: ReminderPriority;
  dueDate: string;
  dueTime: string;
  completedAt: string;
  snoozeCount?: number;
  originalReminder?: Reminder;
}

export interface AISettings {
  provider: AIProvider;
  geminiApiKey: string;
  geminiModel: string;
  groqApiKey: string;
  groqModel: string;
}

export interface UserPreferences {
  repeatDailyDefault: boolean;
  hapticsEnabled: boolean;
  autoCalendarPrompt: boolean;
  notificationsEnabled: boolean;
}

export interface StreakState {
  count: number;
  lastCompletedDate: string | null; // YYYY-MM-DD
}

export interface AppState {
  reminders: Reminder[];
  history: CompletedHistoryEntry[];
  streak: StreakState;
  theme: ThemeMode;
  navStyle: NavStyle;
  ai: AISettings;
  prefs: UserPreferences;
  lastBriefing: DailyBriefing | null;
}

export interface ParseResult<T> {
  data: T;
  source: 'gemini' | 'groq' | 'local';
  fallbackReason?: string;
}
