import { Capacitor } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import type { Reminder } from '../types';
import { formatDueTime12h, parseLocalDateTime } from './dates';

export const DEADLINES_CHANNEL_ID = 'pulseremind-deadlines';
export type NotificationPermissionState = 'granted' | 'denied' | 'prompt';

const MAX_TIMEOUT_MS = 2_147_483_647; // ~24.8 days (JS 32-bit timer ceiling)
const webTimers = new Map<string, number[]>();
let webActionHandler: ((reminderId: string) => void) | null = null;
let channelReady = false;

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Hashes a UUID/string reminder ID into a deterministic positive 31-bit Java int
 * (Android rejects 13-digit Date.now() IDs and negative/overflowed 32-bit ints).
 */
export function toAndroidId(str: string): number {
  let hash = 0x811c9dc5; // FNV-1a 32-bit offset basis
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const positive = (hash >>> 0) % 2_147_483_646;
  return positive === 0 ? 1 : positive;
}

function normalizePerm(raw: string | undefined): NotificationPermissionState {
  if (raw === 'granted') return 'granted';
  if (raw === 'denied') return 'denied';
  return 'prompt';
}

export async function initNotificationChannel(): Promise<void> {
  if (channelReady || !isNativePlatform()) return;
  if (Capacitor.getPlatform() !== 'android') {
    channelReady = true;
    return;
  }
  try {
    await LocalNotifications.createChannel({
      id: DEADLINES_CHANNEL_ID,
      name: 'Deadlines & AI Alerts',
      description: 'Smart early warnings and exact-time deadline alerts from PulseRemind AI.',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#06B6D4',
    });
    channelReady = true;
  } catch {
    // Non-fatal if channel API unavailable on older OS / webview
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (isNativePlatform()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      return normalizePerm(res.display);
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  return normalizePerm(Notification.permission);
}

/**
 * Requests notification permission ONLY from a user interaction
 * (first reminder creation or Settings toggle — never on app launch).
 */
export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (isNativePlatform()) {
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return 'granted';
      const requested = await LocalNotifications.requestPermissions();
      return normalizePerm(requested.display);
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  try {
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    const perm = await Notification.requestPermission();
    return normalizePerm(perm);
  } catch {
    return 'denied';
  }
}

function clearWebTimers(reminderId: string): void {
  const existing = webTimers.get(reminderId);
  if (!existing) return;
  existing.forEach((timerId) => window.clearTimeout(timerId));
  webTimers.delete(reminderId);
}

export function clearAllWebNotificationTimers(): void {
  webTimers.forEach((ids) => ids.forEach((id) => window.clearTimeout(id)));
  webTimers.clear();
}

async function fireWebNotification(title: string, body: string, reminderId?: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const notif = new Notification(title, {
      body,
      tag: reminderId ? `pulseremind-${reminderId}` : 'pulseremind-test',
      icon: './icon-192.png',
    });
    if (reminderId) {
      notif.onclick = () => {
        window.focus();
        webActionHandler?.(reminderId);
        notif.close();
      };
    }
  } catch {
    // Fallback for browsers requiring ServiceWorkerRegistration.showNotification (e.g. Android Chrome)
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.showNotification(title, {
        body,
        tag: reminderId ? `pulseremind-${reminderId}` : 'pulseremind-test',
        icon: './icon-192.png',
        data: reminderId ? { reminderId } : undefined,
      });
    } catch {
      // Safe no-op
    }
  }
}

export async function cancelReminderNotifications(reminderId: string): Promise<void> {
  clearWebTimers(reminderId);
  if (!isNativePlatform()) return;

  try {
    await LocalNotifications.cancel({
      notifications: [
        { id: toAndroidId(reminderId) },
        { id: toAndroidId(`${reminderId}_final`) },
      ],
    });
  } catch {
    // Ignore if IDs were not scheduled
  }
}

export async function scheduleSmartNotification(reminder: Reminder): Promise<boolean> {
  // Always clear previous notifications for this reminder first
  await cancelReminderNotifications(reminder.id);
  if (reminder.completed) return false;

  const perm = await getNotificationPermissionStatus();
  if (perm !== 'granted') return false;

  await initNotificationChannel();

  const nowMs = Date.now();
  const dueAt = parseLocalDateTime(reminder.dueDate, reminder.dueTime);
  const dueMs = dueAt.getTime();
  const earlyMins = Math.max(0, reminder.remindBeforeMins || 0);
  const earlyAt = new Date(dueMs - earlyMins * 60_000);
  const earlyMs = earlyAt.getTime();
  const timeText = formatDueTime12h(reminder.dueTime);

  const planned: Array<{ id: number; at: Date; title: string; body: string }> = [];

  if (reminder.priority === 'high') {
    if (earlyMins > 0 && earlyMs > nowMs + 1000) {
      planned.push({
        id: toAndroidId(reminder.id),
        at: earlyAt,
        title: `⚡ Upcoming Deadline: ${reminder.title}`,
        body: `Due at ${timeText} (${earlyMins} min heads-up) · ${reminder.category}`,
      });
    }
    if (dueMs > nowMs + 1000) {
      planned.push({
        id: toAndroidId(`${reminder.id}_final`),
        at: dueAt,
        title: `🚨 Due Now: ${reminder.title}`,
        body: `High priority ${reminder.category} reminder · Tap to focus`,
      });
    }
  } else {
    const primaryAt = earlyMs > nowMs + 1000 ? earlyAt : dueAt;
    if (primaryAt.getTime() > nowMs + 1000) {
      const leadNote =
        primaryAt.getTime() === earlyMs && earlyMins > 0
          ? `Due at ${timeText} (${earlyMins}m early)`
          : `Due now (${timeText})`;
      planned.push({
        id: toAndroidId(reminder.id),
        at: primaryAt,
        title: `🔔 ${reminder.title}`,
        body: `${leadNote} · ${reminder.category}`,
      });
    }
  }

  if (planned.length === 0) return false;

  if (isNativePlatform()) {
    try {
      const notifications: LocalNotificationSchema[] = planned.map((p) => ({
        id: p.id,
        title: p.title,
        body: p.body,
        channelId: DEADLINES_CHANNEL_ID,
        schedule: {
          at: p.at,
          allowWhileIdle: true,
        },
        extra: { reminderId: reminder.id },
      }));
      await LocalNotifications.schedule({ notifications });
      return true;
    } catch {
      return false;
    }
  }

  // Safe web browser fallback: setTimeout only while the tab remains open
  const ids: number[] = [];
  for (const p of planned) {
    const delay = p.at.getTime() - nowMs;
    if (delay > 1000 && delay <= MAX_TIMEOUT_MS) {
      const tid = window.setTimeout(() => {
        void fireWebNotification(p.title, p.body, reminder.id);
      }, delay);
      ids.push(tid);
    }
  }
  if (ids.length > 0) webTimers.set(reminder.id, ids);
  return ids.length > 0;
}

export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const perm = await requestNotificationPermission();
  if (perm !== 'granted') {
    return {
      ok: false,
      message: 'Notifications are blocked. Enable them in browser or Android app settings.',
    };
  }

  await initNotificationChannel();
  const fireAt = new Date(Date.now() + 5000);

  if (isNativePlatform()) {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: toAndroidId('pulseremind_test_alert'),
            title: '⚡ PulseRemind AI Test Alert',
            body: 'Smart notifications are active and ready for deadlines!',
            channelId: DEADLINES_CHANNEL_ID,
            schedule: { at: fireAt, allowWhileIdle: true },
          },
        ],
      });
      return { ok: true, message: 'Test alert scheduled — rings in 5 seconds!' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to schedule test alert.',
      };
    }
  }

  window.setTimeout(() => {
    void fireWebNotification(
      '⚡ PulseRemind AI Test Alert',
      'Browser notifications are active while this tab is open!'
    );
  }, 5000);
  return { ok: true, message: 'Test alert scheduled — fires in 5 seconds (keep tab open).' };
}

export async function registerNotificationTapListener(
  onOpenReminder: (reminderId: string) => void
): Promise<() => void> {
  webActionHandler = onOpenReminder;

  if (!isNativePlatform()) {
    return () => {
      if (webActionHandler === onOpenReminder) webActionHandler = null;
    };
  }

  try {
    const handle = await LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (action) => {
        const extra = action.notification?.extra as { reminderId?: unknown } | undefined;
        const reminderId = typeof extra?.reminderId === 'string' ? extra.reminderId : null;
        if (reminderId) onOpenReminder(reminderId);
      }
    );
    return () => {
      if (webActionHandler === onOpenReminder) webActionHandler = null;
      void handle.remove();
    };
  } catch {
    return () => {
      if (webActionHandler === onOpenReminder) webActionHandler = null;
    };
  }
}
