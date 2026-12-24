import type { Reminder } from '../types';
import { addMinutes, pad2, parseLocalDateTime } from './dates';

function formatICSDateUTC(date: Date): string {
  return (
    `${date.getUTCFullYear()}` +
    `${pad2(date.getUTCMonth() + 1)}` +
    `${pad2(date.getUTCDate())}T` +
    `${pad2(date.getUTCHours())}` +
    `${pad2(date.getUTCMinutes())}` +
    `${pad2(date.getUTCSeconds())}Z`
  );
}

function escapeICSText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldICSLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let remaining = line;
  parts.push(remaining.slice(0, 75));
  remaining = remaining.slice(75);
  while (remaining.length > 0) {
    parts.push(' ' + remaining.slice(0, 74));
    remaining = remaining.slice(74);
  }
  return parts.join('\r\n');
}

function sanitizeFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'reminder';
}

export function buildICSContent(reminder: Reminder): string {
  const start = parseLocalDateTime(reminder.dueDate, reminder.dueTime);
  const end = addMinutes(start, 30);
  const now = new Date();
  const uid = `${reminder.id.replace(/[^a-zA-Z0-9-]/g, '')}@pulseremind.local`;

  const descriptionParts = [
    `Category: ${reminder.category}`,
    `Priority: ${reminder.priority.toUpperCase()}`,
  ];
  if (reminder.notes) descriptionParts.push(reminder.notes);
  if (reminder.starterSteps?.length) {
    descriptionParts.push('Starter Steps:\n- ' + reminder.starterSteps.join('\n- '));
  }
  descriptionParts.push('Created with PulseRemind AI');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PulseRemind AI//Smart Reminders PWA//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatICSDateUTC(now)}`,
    `DTSTART:${formatICSDateUTC(start)}`,
    `DTEND:${formatICSDateUTC(end)}`,
    `SUMMARY:${escapeICSText(reminder.title)}`,
    `DESCRIPTION:${escapeICSText(descriptionParts.join('\n'))}`,
    `CATEGORIES:${escapeICSText(reminder.category)}`,
    `PRIORITY:${reminder.priority === 'high' ? 1 : reminder.priority === 'medium' ? 5 : 9}`,
    'STATUS:CONFIRMED',
  ];

  if (reminder.repeat === 'daily') {
    lines.push('RRULE:FREQ=DAILY');
  } else if (reminder.repeat === 'weekly') {
    lines.push('RRULE:FREQ=WEEKLY');
  }

  // Primary exact-time alarm
  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeICSText(reminder.title)}`,
    'TRIGGER:PT0M',
    'END:VALARM'
  );

  // Early heads-up alarm if configured
  if (reminder.remindBeforeMins > 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeICSText(`Upcoming (${reminder.remindBeforeMins}m): ${reminder.title}`)}`,
      `TRIGGER:-PT${Math.round(reminder.remindBeforeMins)}M`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');

  return lines.map(foldICSLine).join('\r\n') + '\r\n';
}

export function exportReminderToICS(reminder: Reminder): string {
  const ics = buildICSContent(reminder);
  const filename = `${sanitizeFilename(reminder.title)}.ics`;
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1200);
  return filename;
}
