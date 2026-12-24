import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BellRing,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Moon,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  WifiOff,
} from 'lucide-react';
import type {
  AIProvider,
  AISettings,
  AuthUser,
  NavStyle,
  ThemeMode,
  UserPreferences,
} from '../types';
import type { NotificationPermissionState } from '../lib/notifications';
import { testAIConnection } from '../lib/aiParser';
import { haptics } from '../lib/haptics';
import { triggerThemeSplash } from './ThemeSplash';
import {
  HoldToConfirmButton,
  ProgressActionButton,
  SquashToggle,
} from './uiPrimitives';

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

const GROQ_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'gemma2-9b-it',
];

const NAV_STYLES: Array<{ id: NavStyle; name: string; desc: string }> = [
  { id: 'name-pill', name: 'Name Pill', desc: 'Expanding frosted pill + label' },
  { id: 'glass-lens', name: 'Glass Lens', desc: 'Sliding frosted glass lens' },
  { id: 'hop', name: 'Hop', desc: 'Bouncing active icon bubble' },
  { id: 'liquid-notch', name: 'Liquid Notch', desc: 'Curved SVG dip cradling orb' },
];

interface SettingsViewProps {
  user: AuthUser;
  onSignOut: () => void;
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  navStyle: NavStyle;
  onNavStyleChange: (style: NavStyle) => void;
  ai: AISettings;
  onAIChange: (next: AISettings) => void;
  prefs: UserPreferences;
  onPrefsChange: (next: UserPreferences) => void;
  onBackupJSON: () => void;
  onClearAllData: () => void;
  installPromptAvailable: boolean;
  onTriggerInstall: () => void;
  notificationPermission: NotificationPermissionState;
  onToggleNotifications: (next: boolean) => Promise<void>;
  onSendTestNotification: () => Promise<{ ok: boolean; message: string }>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  onSignOut,
  theme,
  onThemeChange,
  navStyle,
  onNavStyleChange,
  ai,
  onAIChange,
  prefs,
  onPrefsChange,
  onBackupJSON,
  onClearAllData,
  installPromptAvailable,
  onTriggerInstall,
  notificationPermission,
  onToggleNotifications,
  onSendTestNotification,
}) => {
  const initials = user.username
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'PR';
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [sendingTestAlert, setSendingTestAlert] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const isGemini = ai.provider === 'gemini';
  const currentKey = isGemini ? ai.geminiApiKey : ai.groqApiKey;
  const currentModel = isGemini ? ai.geminiModel : ai.groqModel;
  const modelOptions = isGemini ? GEMINI_MODELS : GROQ_MODELS;

  const setProvider = (provider: AIProvider) => {
    haptics.tick();
    setTestResult(null);
    onAIChange({ ...ai, provider });
  };

  const handleTest = async () => {
    haptics.light();
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAIConnection(ai);
      setTestResult(res);
      if (res.ok) haptics.success();
      else haptics.warning();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Account Profile + Hold-to-Confirm Sign Out */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#06B6D4] to-[#10B981] text-sm font-extrabold text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.3)]">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {user.username}
                </h2>
                <span className="shrink-0 rounded-full border border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] px-2 py-0.5 text-[9.5px] font-bold text-[var(--accent-upcoming)] uppercase tracking-wide">
                  {user.provider === 'google' ? 'Google' : 'Verified'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] truncate">{user.email}</p>
            </div>
          </div>
        </div>

        <HoldToConfirmButton
          compact
          className="w-full"
          label="Hold to Sign Out"
          holdingLabel="Signing out…"
          icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
          onConfirm={onSignOut}
        />
      </section>

      {/* AI Provider & API Key Card */}
      <section className="glass-card rounded-2xl p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-today-soft)] text-[var(--accent-today)] border border-[var(--accent-today-border)]">
              <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">AI Parser Key (BYOK)</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Stored locally in browser only · Zero backend
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
              currentKey.trim().length > 8
                ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)]'
                : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-muted)]'
            }`}
          >
            {currentKey.trim().length > 8 ? (
              <>
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Live AI
              </>
            ) : (
              <>
                <WifiOff className="h-2.5 w-2.5" aria-hidden="true" />
                Offline Regex
              </>
            )}
          </span>
        </div>

        {/* Provider Toggle */}
        <div className="relative grid grid-cols-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-1">
          {(['gemini', 'groq'] as const).map((prov) => {
            const active = ai.provider === prov;
            return (
              <button
                key={prov}
                type="button"
                onClick={() => setProvider(prov)}
                className={`relative z-10 rounded-xl py-2 text-xs font-semibold transition-colors ${
                  active ? 'text-slate-950' : 'text-[var(--text-secondary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ai-provider-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981]"
                  />
                )}
                <span className="relative z-10">
                  {prov === 'gemini' ? 'Google AI Studio' : 'Groq Cloud'}
                </span>
              </button>
            );
          })}
        </div>

        {/* API Key input */}
        <div className="space-y-2.5">
          <div>
            <label htmlFor="ai-api-key" className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
              {isGemini ? 'Gemini API Key (AIza…)' : 'Groq API Key (gsk_…)'}
            </label>
            <div className="relative flex items-center">
              <input
                id="ai-api-key"
                type={showKey ? 'text' : 'password'}
                value={currentKey}
                onChange={(e) => {
                  const val = e.target.value;
                  onAIChange(
                    isGemini ? { ...ai, geminiApiKey: val } : { ...ai, groqApiKey: val }
                  );
                }}
                placeholder={isGemini ? 'Paste free-tier Gemini key…' : 'Paste free-tier Groq key…'}
                autoComplete="off"
                className="w-full rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-subtle)] pl-3 pr-10 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-today)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="ai-model-select" className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
              Model
            </label>
            <div className="relative flex items-center gap-2">
              <Cpu className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <select
                id="ai-model-select"
                value={currentModel}
                onChange={(e) => {
                  const val = e.target.value;
                  onAIChange(isGemini ? { ...ai, geminiModel: val } : { ...ai, groqModel: val });
                }}
                className="flex-1 rounded-xl border border-[var(--glass-border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {modelOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="flex-1 rounded-xl border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] py-2.5 text-xs font-semibold text-[var(--accent-today)] hover:bg-[var(--accent-today)] hover:text-slate-950 transition-colors disabled:opacity-50 min-h-[40px]"
            >
              {testing ? 'Testing…' : 'Test Connection'}
            </button>
            {currentKey && (
              <button
                type="button"
                onClick={() => {
                  haptics.tick();
                  setTestResult(null);
                  onAIChange(isGemini ? { ...ai, geminiApiKey: '' } : { ...ai, groqApiKey: '' });
                }}
                className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3 py-2.5 text-xs font-medium text-[var(--text-secondary)] min-h-[40px]"
              >
                Clear
              </button>
            )}
          </div>

          {testResult && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11.5px] leading-snug ${
                testResult.ok
                  ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)]'
                  : 'border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] text-[var(--accent-overdue)]'
              }`}
            >
              {testResult.message}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl bg-[var(--glass-bg-subtle)] p-2.5 text-[11px] text-[var(--text-secondary)]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-upcoming)] mt-0.5" aria-hidden="true" />
            <span>
              No key required! Without one (or if a browser CORS policy blocks direct calls), PulseRemind automatically uses its built-in smart regex parser & notice scanner.
            </span>
          </div>
        </div>
      </section>

      {/* Bottom Navigation Style Switcher */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Liquid Bottom Nav Style</h2>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Switch dock animation style live — look at the bar below
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {NAV_STYLES.map((style) => {
            const active = navStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => {
                  haptics.select();
                  onNavStyleChange(style.id);
                }}
                aria-pressed={active}
                className={`rounded-2xl border p-3 text-left transition-all active:scale-[0.98] ${
                  active
                    ? 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] shadow-[0_0_16px_rgba(6,182,212,0.18)]'
                    : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] hover:bg-[var(--glass-bg-hover)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)]">{style.name}</span>
                  {active && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-today)]" aria-hidden="true" />}
                </div>
                <p className="text-[10.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                  {style.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Theme Appearance (uses Ink Splash too!) */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Appearance</h2>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'dark', label: 'Liquid Dark', Icon: Moon },
              { id: 'light', label: 'Crystal Light', Icon: Sun },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={(e) => {
                  if (active) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  triggerThemeSplash(
                    id,
                    { x: e.clientX || r.left + r.width / 2, y: e.clientY || r.top + r.height / 2 },
                    onThemeChange
                  );
                }}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors min-h-[44px] ${
                  active
                    ? 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Smart Notifications Card */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-today-soft)] text-[var(--accent-today)] border border-[var(--accent-today-border)]">
              <BellRing className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Smart Alerts</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                High-priority deadlines fire early + exact due time
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
              notificationPermission === 'granted'
                ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)]'
                : notificationPermission === 'denied'
                  ? 'border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] text-[var(--accent-overdue)]'
                  : 'border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] text-[var(--accent-today)]'
            }`}
          >
            {notificationPermission === 'granted'
              ? 'Granted'
              : notificationPermission === 'denied'
                ? 'Denied'
                : 'Enable'}
          </span>
        </div>

        <div className="border-t border-[var(--glass-border)] pt-1">
          <SquashToggle
            id="pref-smart-notifications"
            checked={prefs.notificationsEnabled && notificationPermission === 'granted'}
            onChange={(next) => {
              void onToggleNotifications(next);
            }}
            label="Smart Notifications"
            description="Native Android alarms via Capacitor (web fallback when open)"
          />
        </div>

        <button
          type="button"
          disabled={sendingTestAlert}
          onClick={async () => {
            haptics.light();
            setSendingTestAlert(true);
            setAlertFeedback(null);
            try {
              const res = await onSendTestNotification();
              setAlertFeedback(res);
              if (res.ok) haptics.success();
              else haptics.warning();
            } finally {
              setSendingTestAlert(false);
            }
          }}
          className="w-full rounded-xl border border-[var(--accent-today-border)] bg-[var(--accent-today-soft)] py-2.5 text-xs font-semibold text-[var(--accent-today)] hover:bg-[var(--accent-today)] hover:text-slate-950 transition-colors disabled:opacity-50 min-h-[42px]"
        >
          {sendingTestAlert ? 'Scheduling…' : 'Send Test Alert (5s)'}
        </button>

        {alertFeedback && (
          <div
            className={`rounded-xl border px-3 py-2 text-[11.5px] leading-snug ${
              alertFeedback.ok
                ? 'border-[var(--accent-upcoming-border)] bg-[var(--accent-upcoming-soft)] text-[var(--accent-upcoming)]'
                : 'border-[var(--accent-overdue-border)] bg-[var(--accent-overdue-soft)] text-[var(--accent-overdue)]'
            }`}
          >
            {alertFeedback.message}
          </div>
        )}
      </section>

      {/* Toggle Squash Preferences */}
      <section className="glass-card rounded-2xl px-4 py-2 divide-y divide-[var(--glass-border)]">
        <SquashToggle
          id="pref-repeat-daily"
          checked={prefs.repeatDailyDefault}
          onChange={(v) => onPrefsChange({ ...prefs, repeatDailyDefault: v })}
          label="Repeat Daily"
          description="Default new reminders to repeat every day"
        />
        <SquashToggle
          id="pref-haptics"
          checked={prefs.hapticsEnabled}
          onChange={(v) => onPrefsChange({ ...prefs, hapticsEnabled: v })}
          label="Haptics"
          description="Tactile vibration ticks, completion & hold pulses"
        />
        <SquashToggle
          id="pref-auto-cal"
          checked={prefs.autoCalendarPrompt}
          onChange={(v) => onPrefsChange({ ...prefs, autoCalendarPrompt: v })}
          label="Auto-Calendar Prompt"
          description="Offer one-tap .ics export right after adding a reminder"
        />
      </section>

      {/* Install PWA + Data Actions */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <Smartphone className="h-4.5 w-4.5 shrink-0 text-[var(--accent-upcoming)] mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Android Install & Data</h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
              Offline shell cached by service worker. On Android Chrome, tap menu → <strong>Add to Home screen</strong> for fullscreen standalone mode.
            </p>
          </div>
        </div>

        {installPromptAvailable && (
          <button
            type="button"
            onClick={onTriggerInstall}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#10B981] py-2.5 text-sm font-bold text-slate-950 min-h-[44px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Install PulseRemind App</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <ProgressActionButton
            label="Backup JSON"
            doneLabel="Saved"
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onAction={onBackupJSON}
          />
          <HoldToConfirmButton
            compact
            label="Hold to Clear Data"
            holdingLabel="Clearing…"
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onConfirm={onClearAllData}
          />
        </div>
      </section>
    </div>
  );
};
