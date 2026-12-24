import type { Reminder, TimeframeFilter, UrgencyGroup } from '../types';

export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalTimeString(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseLocalDateTime(dueDate: string, dueTime: string): Date {
  const [y, m, d] = dueDate.split('-').map(Number);
  const [hh, mm] = (dueTime || '09:00').split(':').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function addMinutes(date: Date, mins: number): Date {
  return new Date(date.getTime() + mins * 60_000);
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getUrgencyGroup(reminder: Pick<Reminder, 'dueDate' | 'dueTime'>, now = new Date()): UrgencyGroup {
  const due = parseLocalDateTime(reminder.dueDate, reminder.dueTime);
  if (due.getTime() < now.getTime()) return 'overdue';
  if (isSameLocalDay(due, now)) return 'today';
  return 'upcoming';
}

export function matchesTimeframe(
  reminder: Pick<Reminder, 'dueDate' | 'dueTime'>,
  filter: TimeframeFilter,
  now = new Date()
): boolean {
  if (filter === 'all') return true;
  const due = parseLocalDateTime(reminder.dueDate, reminder.dueTime);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = (due.getTime() - startOfToday.getTime()) / 86_400_000;

  if (filter === 'today') {
    // Always keep overdue visible in Today so critical tasks are never hidden
    return diffDays < 1;
  }
  if (filter === 'week') {
    return diffDays < 7;
  }
  if (filter === 'month') {
    return diffDays < 31;
  }
  return true;
}

export function formatDueTime12h(dueTime: string): string {
  const [hRaw, mRaw] = (dueTime || '09:00').split(':').map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 9;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${pad2(m)} ${suffix}`;
}

export function formatDueLabel(dueDate: string, dueTime: string, now = new Date()): string {
  const due = parseLocalDateTime(dueDate, dueTime);
  const timeStr = formatDueTime12h(dueTime);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueStart = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const dayDiff = Math.round((dueStart.getTime() - todayStart.getTime()) / 86_400_000);

  if (dayDiff === 0) return `Today · ${timeStr}`;
  if (dayDiff === 1) return `Tomorrow · ${timeStr}`;
  if (dayDiff === -1) return `Yesterday · ${timeStr}`;
  if (dayDiff > 1 && dayDiff < 7) {
    const weekday = due.toLocaleDateString(undefined, { weekday: 'short' });
    return `${weekday} · ${timeStr}`;
  }
  const datePart = due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${datePart} · ${timeStr}`;
}

export function formatRelativeCountdown(dueDate: string, dueTime: string, now = new Date()): string {
  const due = parseLocalDateTime(dueDate, dueTime);
  const diffMins = Math.round((due.getTime() - now.getTime()) / 60_000);

  if (diffMins < 0) {
    const abs = Math.abs(diffMins);
    if (abs < 60) return `${abs}m late`;
    if (abs < 1440) return `${Math.floor(abs / 60)}h ${abs % 60 > 0 ? `${abs % 60}m ` : ''}late`;
    const days = Math.floor(abs / 1440);
    return `${days}d late`;
  }
  if (diffMins === 0) return 'Due now';
  if (diffMins < 60) return `In ${diffMins}m`;
  if (diffMins < 1440) return `In ${Math.floor(diffMins / 60)}h ${diffMins % 60 > 0 ? `${diffMins % 60}m` : ''}`.trim();
  const days = Math.floor(diffMins / 1440);
  return `In ${days}d`;
}

export function formatDurationLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return hrs === 1 ? '1 hr' : `${hrs} hrs`;
  return `${hrs}h ${rem}m`;
}

export function computeSnoozeTarget(mode: 'hour' | 'evening' | 'tomorrow' | number, now = new Date()): Date {
  if (typeof mode === 'number') {
    return addMinutes(now, Math.max(15, mode));
  }
  if (mode === 'hour') {
    return addMinutes(now, 60);
  }
  if (mode === 'evening') {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 19, 0, 0, 0);
    if (target.getTime() <= now.getTime() + 15 * 60_000) {
      // If it's already past ~6:45 PM, push to later tonight (10:00 PM) or next evening
      const lateTonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 22, 0, 0, 0);
      if (lateTonight.getTime() > now.getTime() + 20 * 60_000) return lateTonight;
      const tomorrowEvening = addDays(now, 1);
      tomorrowEvening.setHours(19, 0, 0, 0);
      return tomorrowEvening;
    }
    return target;
  }
  // tomorrow 09:00 AM
  const tomorrow = addDays(now, 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow;
}

export function computeNextRepeatDate(reminder: Reminder): { dueDate: string; dueTime: string } | null {
  if (reminder.repeat === 'none') return null;
  const due = parseLocalDateTime(reminder.dueDate, reminder.dueTime);
  const now = new Date();
  let next = new Date(due.getTime());
  const stepDays = reminder.repeat === 'daily' ? 1 : 7;

  do {
    next = addDays(next, stepDays);
  } while (next.getTime() <= now.getTime());

  return {
    dueDate: toLocalDateString(next),
    dueTime: toLocalTimeString(next),
  };
}
