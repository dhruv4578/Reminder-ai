import type {
  AISettings,
  CompletedHistoryEntry,
  DailyBriefing,
  ParseResult,
  ParsedReminderDraft,
  Reminder,
  ReminderCategory,
  ReminderPriority,
  ReminderRepeat,
} from '../types';
import { addDays, addMinutes, getUrgencyGroup, pad2, toLocalDateString, toLocalTimeString } from './dates';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_SHORT: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  tues: 2,
  wed: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  fri: 5,
  sat: 6,
};

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function sanitizeCategory(v: unknown, fallbackText = ''): ReminderCategory {
  if (v === 'College' || v === 'YouTube' || v === 'Personal') return v;
  const low = fallbackText.toLowerCase();
  if (/(youtube|yt|video|short|shorts|reel|thumbnail|script|upload|edit|channel|podcast|sponsor|stream|b-roll|voiceover|caption)/.test(low)) {
    return 'YouTube';
  }
  if (/(lab|exam|quiz|viva|assignment|project|college|class|lecture|submission|submit|lms|c\s+lab|dsa|os|dbms|syllabus|homework|notes|roll\s*no|notice|semester|attendance|practical)/.test(low)) {
    return 'College';
  }
  return 'Personal';
}

function sanitizePriority(v: unknown, fallbackText = ''): ReminderPriority {
  if (v === 'low' || v === 'medium' || v === 'high') return v;
  const low = fallbackText.toLowerCase();
  if (/(urgent|asap|important|critical|exam|viva|submit|deadline|mandatory|final|strictly|lock|tonight|must|high)/.test(low)) {
    return 'high';
  }
  if (/(maybe|later|optional|someday|whenever|low|casual|chill)/.test(low)) {
    return 'low';
  }
  return 'medium';
}

function sanitizeRepeat(v: unknown, fallbackText = ''): ReminderRepeat {
  if (v === 'none' || v === 'daily' || v === 'weekly') return v;
  const low = fallbackText.toLowerCase();
  if (/(every\s*day|daily|each\s*day|nightly|every\s*morning|every\s*evening)/.test(low)) return 'daily';
  if (/(every\s*week|weekly|every\s*(mon|tue|wed|thu|fri|sat|sun))/.test(low)) return 'weekly';
  return 'none';
}

function sanitizeDate(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
    return v.trim();
  }
  return fallback;
}

function sanitizeTime(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v.trim())) {
    const [hh, mm] = v.trim().split(':').map(Number);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${pad2(hh)}:${pad2(mm)}`;
    }
  }
  return fallback;
}

function sanitizeRemindBefore(v: unknown, fallback = 15): number {
  const num = Number(v);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(10080, Math.round(num));
}

function normalizeDraft(raw: Partial<ParsedReminderDraft>, sourceText: string, defaultRepeatDaily = false): ParsedReminderDraft {
  const now = new Date();
  const defaultDt = addMinutes(now, 60);
  const localFallback = parseNaturalLocal(sourceText, defaultRepeatDaily, now);

  const title =
    typeof raw.title === 'string' && raw.title.trim().length > 1
      ? raw.title.trim().slice(0, 120)
      : localFallback.title;

  return {
    title,
    dueDate: sanitizeDate(raw.dueDate, localFallback.dueDate || toLocalDateString(defaultDt)),
    dueTime: sanitizeTime(raw.dueTime, localFallback.dueTime || toLocalTimeString(defaultDt)),
    remindBeforeMins: sanitizeRemindBefore(raw.remindBeforeMins, localFallback.remindBeforeMins),
    category: sanitizeCategory(raw.category, sourceText),
    priority: sanitizePriority(raw.priority, sourceText),
    repeat: sanitizeRepeat(raw.repeat, sourceText),
  };
}

function parseRemindBefore(text: string): { mins: number; cleaned: string } {
  let cleaned = text;
  // Sort longer unit alternatives before shorter prefixes so "hours" matches completely
  const re = /(?:,?\s*(?:remind(?:\s+me)?|alert(?:\s+me)?|notify(?:\s+me)?|heads?\s*up)\s*(?:about\s*)?(\d+(?:\.\d+)?)\s*(hours|hour|hrs|hr|h|minutes|minute|mins|min|m|days|day|d)\s*(?:early|before|prior)?)|(?:,?\s*(\d+(?:\.\d+)?)\s*(hours|hour|hrs|hr|h|minutes|minute|mins|min|m)\s*(?:early|before|prior))/i;
  const match = text.match(re);
  if (!match) return { mins: 15, cleaned };

  const qty = parseFloat(match[1] || match[3] || '15');
  const unit = (match[2] || match[4] || 'm').toLowerCase();
  let mins = qty;
  if (unit.startsWith('h')) mins = qty * 60;
  else if (unit.startsWith('d')) mins = qty * 1440;

  cleaned = text.replace(match[0], ' ');
  return { mins: Math.min(10080, Math.max(0, Math.round(mins))), cleaned };
}

function parseTimeFromText(text: string, now: Date): { time: string | null; cleaned: string; dateBump?: Date } {
  let cleaned = text;

  // Relative "in X hours/mins" (longer units first)
  const relMatch = cleaned.match(/\bin\s+(\d+(?:\.\d+)?)\s*(hours|hour|hrs|hr|h|minutes|minute|mins|min|m)\b/i);
  if (relMatch) {
    const qty = parseFloat(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    const totalMins = unit.startsWith('h') ? Math.round(qty * 60) : Math.round(qty);
    const target = addMinutes(now, totalMins);
    cleaned = cleaned.replace(relMatch[0], ' ');
    return { time: toLocalTimeString(target), cleaned, dateBump: target };
  }

  // Explicit time: 4 PM, 4:30pm, 16:00, at 9 am (also strip preceding daypart like "evening 7 PM")
  const timeMatch = cleaned.match(/\b(?:(?:in\s+the|this)\s+)?(?:(?:morning|afternoon|evening|night)\s+)?(?:at\s+|by\s+|before\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
  if (timeMatch) {
    let hh = parseInt(timeMatch[1], 10);
    const mm = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    const isPM = timeMatch[3].toLowerCase().startsWith('p');
    if (isPM && hh < 12) hh += 12;
    if (!isPM && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      cleaned = cleaned.replace(timeMatch[0], ' ');
      return { time: `${pad2(hh)}:${pad2(mm)}`, cleaned };
    }
  }

  // 24-hour time e.g. 16:30
  const milMatch = cleaned.match(/\b(?:at\s+|by\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (milMatch) {
    const hh = parseInt(milMatch[1], 10);
    const mm = parseInt(milMatch[2], 10);
    cleaned = cleaned.replace(milMatch[0], ' ');
    return { time: `${pad2(hh)}:${pad2(mm)}`, cleaned };
  }

  // Named dayparts
  if (/\btonight\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\btonight\b/i, ' ');
    return { time: '21:00', cleaned };
  }
  if (/\bnoon\b|\bmidday\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\b(?:at\s+)?(?:noon|midday)\b/i, ' ');
    return { time: '12:00', cleaned };
  }
  if (/\bevening\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\b(?:in\s+the\s+|this\s+)?evening\b/i, ' ');
    return { time: '19:00', cleaned };
  }
  if (/\bafternoon\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\b(?:in\s+the\s+|this\s+)?afternoon\b/i, ' ');
    return { time: '15:00', cleaned };
  }
  if (/\bmorning\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\b(?:in\s+the\s+|this\s+)?morning\b/i, ' ');
    return { time: '09:00', cleaned };
  }
  if (/\bmidnight\b|\beod\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\b(?:at\s+)?(?:midnight|eod)\b/i, ' ');
    return { time: '23:59', cleaned };
  }

  return { time: null, cleaned };
}

function parseDateFromText(text: string, now: Date): { date: string | null; cleaned: string } {
  let cleaned = text;
  const low = cleaned.toLowerCase();

  if (/\bday\s+after\s+tomorrow\b/.test(low)) {
    cleaned = cleaned.replace(/\bday\s+after\s+tomorrow\b/i, ' ');
    return { date: toLocalDateString(addDays(now, 2)), cleaned };
  }
  if (/\btomorrow\b|\btmrw?\b/.test(low)) {
    cleaned = cleaned.replace(/\b(?:on\s+|by\s+)?(?:tomorrow|tmrw?)\b/i, ' ');
    return { date: toLocalDateString(addDays(now, 1)), cleaned };
  }
  if (/\btoday\b|\btonight\b/.test(low)) {
    cleaned = cleaned.replace(/\b(?:today)\b/i, ' ');
    return { date: toLocalDateString(now), cleaned };
  }
  if (/\bin\s+(\d+)\s+days?\b/i.test(cleaned)) {
    const m = cleaned.match(/\bin\s+(\d+)\s+days?\b/i)!;
    const days = parseInt(m[1], 10);
    cleaned = cleaned.replace(m[0], ' ');
    return { date: toLocalDateString(addDays(now, days)), cleaned };
  }
  if (/\bnext\s+week\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\bnext\s+week\b/i, ' ');
    return { date: toLocalDateString(addDays(now, 7)), cleaned };
  }

  // DD Month or Month DD (e.g., "26 Dec", "Dec 26", "28th December")
  const monthNames = Object.keys(MONTHS).join('|');
  const dmyRe = new RegExp(`\\b(?:on\\s+|by\\s+|before\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})\\b`, 'i');
  const mdyRe = new RegExp(`\\b(?:on\\s+|by\\s+|before\\s+)?(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i');

  const dmy = cleaned.match(dmyRe);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = MONTHS[dmy[2].toLowerCase()];
    const target = new Date(now.getFullYear(), month, day);
    if (target.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
      target.setFullYear(target.getFullYear() + 1);
    }
    cleaned = cleaned.replace(dmy[0], ' ');
    return { date: toLocalDateString(target), cleaned };
  }

  const mdy = cleaned.match(mdyRe);
  if (mdy) {
    const month = MONTHS[mdy[1].toLowerCase()];
    const day = parseInt(mdy[2], 10);
    const target = new Date(now.getFullYear(), month, day);
    if (target.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
      target.setFullYear(target.getFullYear() + 1);
    }
    cleaned = cleaned.replace(mdy[0], ' ');
    return { date: toLocalDateString(target), cleaned };
  }

  // Numeric DD/MM or DD-MM
  const numDate = cleaned.match(/\b(?:on\s+|by\s+|before\s+)?(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (numDate) {
    const a = parseInt(numDate[1], 10);
    const b = parseInt(numDate[2], 10);
    const yRaw = numDate[3] ? parseInt(numDate[3], 10) : now.getFullYear();
    const year = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12) {
      const target = new Date(year, b - 1, a);
      if (!numDate[3] && target.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
        target.setFullYear(target.getFullYear() + 1);
      }
      cleaned = cleaned.replace(numDate[0], ' ');
      return { date: toLocalDateString(target), cleaned };
    }
  }

  // Weekdays: "Friday", "next Monday", "every Tue"
  const wdRe = /\b(?:(?:on|by|next|this|every)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thurs?|fri|sat|sun)\b/i;
  const wd = cleaned.match(wdRe);
  if (wd) {
    const token = wd[1].toLowerCase();
    let idx = WEEKDAYS.indexOf(token);
    if (idx === -1) idx = WEEKDAY_SHORT[token] ?? -1;
    if (idx >= 0) {
      const todayIdx = now.getDay();
      let delta = (idx - todayIdx + 7) % 7;
      if (delta === 0) delta = 7;
      if (/^next\s+/i.test(wd[0]) && delta < 7) delta += 0;
      cleaned = cleaned.replace(wd[0], ' ');
      return { date: toLocalDateString(addDays(now, delta)), cleaned };
    }
  }

  return { date: null, cleaned };
}

function cleanupTitle(raw: string): string {
  let s = raw
    .replace(/^[\s•\-*–—\d.)\]]+/, '')
    .replace(/\b(?:remind\s+me\s+(?:to|about)?|please|pls|kindly|don'?t\s+forget\s+(?:to)?|note\s*:|alert\s*:|deadline\s*:|due\s*:|last\s+date\s*(?:is|for)?)\b/gi, ' ')
    .replace(/\b(?:on|by|at|before|every\s+day|daily|weekly|every\s+week)\s*$/gi, '')
    .replace(/[,;:]+(\s*[,;:]+)+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '')
    .trim();

  if (!s) s = raw.trim().slice(0, 72) || 'Untitled Reminder';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parseNaturalLocal(
  input: string,
  defaultRepeatDaily = false,
  now = new Date()
): ParsedReminderDraft {
  const remind = parseRemindBefore(input);
  const repeat = sanitizeRepeat(undefined, input);
  const dateRes = parseDateFromText(remind.cleaned, now);
  const timeRes = parseTimeFromText(dateRes.cleaned, now);

  let dueDate = dateRes.date || (timeRes.dateBump ? toLocalDateString(timeRes.dateBump) : null);
  let dueTime = timeRes.time;

  if (!dueDate && !dueTime) {
    const soon = addMinutes(now, 60);
    dueDate = toLocalDateString(soon);
    dueTime = toLocalTimeString(soon);
  } else if (!dueDate && dueTime) {
    const [hh, mm] = dueTime.split(':').map(Number);
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    if (candidate.getTime() < now.getTime() - 5 * 60_000) {
      dueDate = toLocalDateString(addDays(now, 1));
    } else {
      dueDate = toLocalDateString(now);
    }
  } else if (dueDate && !dueTime) {
    dueTime = dueDate === toLocalDateString(now) ? '20:00' : '16:00';
  }

  return {
    title: cleanupTitle(timeRes.cleaned),
    dueDate: dueDate!,
    dueTime: dueTime!,
    remindBeforeMins: remind.mins,
    category: sanitizeCategory(undefined, input),
    priority: sanitizePriority(undefined, input),
    repeat: repeat !== 'none' ? repeat : defaultRepeatDaily ? 'daily' : 'none',
  };
}

export function parseNoticeLocal(rawText: string, defaultRepeatDaily = false): ParsedReminderDraft[] {
  const lines = rawText
    .split(/\r?\n|(?<=\.)\s+(?=[A-Z•\-\d])/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6);

  const ignoreRe = /^(hi+|hello|hey|dear\s+(?:all|students|team)|good\s+(?:morning|afternoon|evening)|regards|thanks|thank\s+you|best|fyi|note\s*that|sent\s+from|forwarded)/i;
  const signalRe = /\b(\d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|am|pm|:)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\s*\d{1,2}|\d{1,2}[\/\-]\d{1,2}|today|tomorrow|tmrw?|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|submit|deadline|due|exam|quiz|viva|lab|assignment|upload|meeting|presentation|payment|pay|register|form|last\s+date)\b/i;

  const candidates = lines.filter((line) => !ignoreRe.test(line) && signalRe.test(line));
  const targetLines = candidates.length > 0 ? candidates : lines.slice(0, 5);

  const seen = new Set<string>();
  const results: ParsedReminderDraft[] = [];

  for (const line of targetLines) {
    const draft = parseNaturalLocal(line, defaultRepeatDaily);
    const key = `${draft.title.toLowerCase()}|${draft.dueDate}`;
    if (seen.has(key) || draft.title.length < 3) continue;
    seen.add(key);
    results.push(draft);
    if (results.length >= 12) break;
  }

  if (results.length === 0 && rawText.trim().length > 0) {
    results.push(parseNaturalLocal(rawText.trim(), defaultRepeatDaily));
  }

  return results;
}

function extractJSON(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1].trim());
    const startArr = trimmed.indexOf('[');
    const startObj = trimmed.indexOf('{');
    const start =
      startArr !== -1 && (startObj === -1 || startArr < startObj) ? startArr : startObj;
    const end = startArr !== -1 && start === startArr ? trimmed.lastIndexOf(']') : trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('Could not extract valid JSON from AI response');
  }
}

async function callLLMJson(prompt: string, settings: AISettings): Promise<{ json: unknown; source: 'gemini' | 'groq' }> {
  const provider = settings.provider;
  if (provider === 'gemini') {
    const key = settings.geminiApiKey.trim();
    if (!key) throw new Error('NO_KEY');
    const model = settings.geminiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty Gemini response');
    return { json: extractJSON(text), source: 'gemini' };
  }

  const key = settings.groqApiKey.trim();
  if (!key) throw new Error('NO_KEY');
  const model = settings.groqModel || 'llama-3.3-70b-versatile';
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You extract structured reminder JSON accurately. Output strict JSON only.' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Groq HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty Groq response');
  return { json: extractJSON(text), source: 'groq' };
}

export function hasActiveAIKey(settings: AISettings): boolean {
  return settings.provider === 'gemini'
    ? settings.geminiApiKey.trim().length > 8
    : settings.groqApiKey.trim().length > 8;
}

export async function parseReminderWithAI(
  input: string,
  settings: AISettings,
  defaultRepeatDaily = false
): Promise<ParseResult<ParsedReminderDraft>> {
  if (!hasActiveAIKey(settings)) {
    return { data: parseNaturalLocal(input, defaultRepeatDaily), source: 'local' };
  }

  const now = new Date();
  const today = toLocalDateString(now);
  const currentTime = toLocalTimeString(now);
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });

  const prompt = `Current local date: ${today} (${weekday}), time: ${currentTime}.
Parse the user's reminder text into ONE JSON object with these exact keys:
- title (string, concise action phrase)
- dueDate (string, YYYY-MM-DD in local timezone)
- dueTime (string, HH:MM 24-hour format)
- remindBeforeMins (integer, minutes early to notify; default 15)
- category ("College" | "YouTube" | "Personal")
- priority ("low" | "medium" | "high")
- repeat ("none" | "daily" | "weekly")

User text: ${JSON.stringify(input)}`;

  try {
    const { json, source } = await callLLMJson(prompt, settings);
    const obj = Array.isArray(json) ? json[0] : json;
    return {
      data: normalizeDraft((obj ?? {}) as Partial<ParsedReminderDraft>, input, defaultRepeatDaily),
      source,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return {
      data: parseNaturalLocal(input, defaultRepeatDaily),
      source: 'local',
      fallbackReason: msg === 'NO_KEY' ? undefined : `AI unavailable (${msg}) — used smart offline parser.`,
    };
  }
}

export async function scanNoticeWithAI(
  rawText: string,
  settings: AISettings,
  defaultRepeatDaily = false
): Promise<ParseResult<ParsedReminderDraft[]>> {
  if (!hasActiveAIKey(settings)) {
    return { data: parseNoticeLocal(rawText, defaultRepeatDaily), source: 'local' };
  }

  const now = new Date();
  const today = toLocalDateString(now);
  const currentTime = toLocalTimeString(now);
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });

  const prompt = `Current local date: ${today} (${weekday}), time: ${currentTime}.
Extract ALL actionable deadlines/tasks from this messy WhatsApp message or college notice.
Return a JSON object: { "reminders": [ ... ] } where each item has:
- title (string, concise)
- dueDate (string, YYYY-MM-DD)
- dueTime (string, HH:MM 24-hour)
- remindBeforeMins (integer, default 60)
- category ("College" | "YouTube" | "Personal")
- priority ("low" | "medium" | "high")
- repeat ("none" | "daily" | "weekly")

Ignore greetings, signatures, and non-actionable chatter.

Notice text:
${JSON.stringify(rawText)}`;

  try {
    const { json, source } = await callLLMJson(prompt, settings);
    const arr = Array.isArray(json)
      ? json
      : json && typeof json === 'object' && Array.isArray((json as { reminders?: unknown[] }).reminders)
        ? (json as { reminders: unknown[] }).reminders
        : [];
    if (arr.length === 0) {
      return { data: parseNoticeLocal(rawText, defaultRepeatDaily), source: 'local' };
    }
    const normalized = arr.slice(0, 12).map((item) =>
      normalizeDraft((item ?? {}) as Partial<ParsedReminderDraft>, rawText, defaultRepeatDaily)
    );
    return { data: normalized, source };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return {
      data: parseNoticeLocal(rawText, defaultRepeatDaily),
      source: 'local',
      fallbackReason: msg === 'NO_KEY' ? undefined : `AI unavailable (${msg}) — used smart offline scanner.`,
    };
  }
}

function localStarterSteps(reminder: Reminder): string[] {
  if (reminder.category === 'College') {
    return [
      `Open the folder/doc for "${reminder.title.slice(0, 34)}" and write just the header`,
      'Set a 5-minute timer to finish the very first section or page',
    ];
  }
  if (reminder.category === 'YouTube') {
    return [
      'Open your editor or canvas and drop in one raw frame/asset',
      'Draft just 3 rough bullet hooks or pick 2 contrasting colors',
    ];
  }
  return [
    'Clear one distraction and set up what you need in 60 seconds',
    `Do just the first tiny 2-minute step toward "${reminder.title.slice(0, 32)}"`,
  ];
}

export async function generateStarterSteps(
  reminder: Reminder,
  settings: AISettings
): Promise<ParseResult<string[]>> {
  if (!hasActiveAIKey(settings)) {
    return { data: localStarterSteps(reminder), source: 'local' };
  }

  const prompt = `A student/creator has snoozed this reminder ${reminder.snoozeCount} times:
Title: ${JSON.stringify(reminder.title)}
Category: ${reminder.category}
Notes: ${JSON.stringify(reminder.notes || '')}

Return a JSON object { "steps": ["step 1", "step 2"] } with EXACTLY 2 ultra-tiny, zero-friction starter steps (each under 12 words) to break inertia in under 2 minutes.`;

  try {
    const { json, source } = await callLLMJson(prompt, settings);
    const steps =
      json && typeof json === 'object' && Array.isArray((json as { steps?: unknown[] }).steps)
        ? (json as { steps: unknown[] }).steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 2)
        : [];
    if (steps.length >= 2) {
      return { data: steps.slice(0, 2).map((s) => s.trim()), source };
    }
    return { data: localStarterSteps(reminder), source: 'local' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return {
      data: localStarterSteps(reminder),
      source: 'local',
      fallbackReason: msg === 'NO_KEY' ? undefined : 'Used local breakdown template.',
    };
  }
}

export async function testAIConnection(settings: AISettings): Promise<{ ok: boolean; message: string }> {
  if (!hasActiveAIKey(settings)) {
    return { ok: false, message: 'Paste an API key first to test live AI parsing.' };
  }
  try {
    const { source } = await callLLMJson(
      'Return {"status":"ok"} as JSON.',
      settings
    );
    return { ok: true, message: `Connected cleanly to ${source === 'gemini' ? 'Google Gemini' : 'Groq'}!` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Request blocked or failed';
    return { ok: false, message: `Connection failed (${msg}). Local offline parser remains active.` };
  }
}

function buildLocalDailyBriefing(
  reminders: Reminder[],
  history: CompletedHistoryEntry[],
  streakCount: number
): DailyBriefing {
  const now = new Date();
  const overdue = reminders.filter((r) => getUrgencyGroup(r, now) === 'overdue');
  const today = reminders.filter((r) => getUrgencyGroup(r, now) === 'today');
  const highPrio = reminders
    .filter((r) => r.priority === 'high')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const topFocus = [
    ...overdue.slice(0, 2).map((r) => `Clear late: ${r.title}`),
    ...today.slice(0, 2).map((r) => `Today: ${r.title}`),
    ...highPrio.slice(0, 2).map((r) => `Priority: ${r.title}`),
  ]
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 3);

  if (topFocus.length === 0) {
    topFocus.push('Inbox clear — capture upcoming deadlines early');
  }

  const headline =
    overdue.length > 0
      ? `Tackle ${overdue.length} late item${overdue.length === 1 ? '' : 's'} first`
      : today.length > 0
        ? `${today.length} focused target${today.length === 1 ? '' : 's'} today`
        : 'Smooth runway ahead today';

  const stuck = reminders.find((r) => r.snoozeCount >= 3);
  const coachTip = stuck
    ? `"${stuck.title}" has been snoozed ${stuck.snoozeCount}× — open its Focus timer for just 5 minutes to break momentum.`
    : streakCount >= 3
      ? `Strong ${streakCount}-day streak with ${history.length} completions logged. Export key deadlines to .ics for lock-screen reliability.`
      : 'Start with your smallest high-priority task to lock in an early dopamine win.';

  return {
    headline,
    summary: `You have ${overdue.length} overdue, ${today.length} due today, and ${reminders.length - overdue.length - today.length} upcoming reminders across College, YouTube, and Personal.`,
    topFocus,
    coachTip,
    source: 'local',
    generatedAt: now.toISOString(),
  };
}

export async function generateDailyBriefing(
  reminders: Reminder[],
  history: CompletedHistoryEntry[],
  streakCount: number,
  settings: AISettings
): Promise<DailyBriefing> {
  if (!hasActiveAIKey(settings)) {
    return buildLocalDailyBriefing(reminders, history, streakCount);
  }

  const digest = reminders.slice(0, 12).map((r) => ({
    title: r.title,
    due: `${r.dueDate} ${r.dueTime}`,
    urgency: getUrgencyGroup(r),
    category: r.category,
    priority: r.priority,
    snoozes: r.snoozeCount,
  }));

  const prompt = `You are PulseRemind AI, a concise productivity coach.
Streak: ${streakCount} days. Completed in history: ${history.length}.
Active reminders: ${JSON.stringify(digest)}

Return JSON with exact keys:
- headline (short punchy 4-7 words)
- summary (1 crisp sentence)
- topFocus (array of 2 to 3 short action strings, max 8 words each)
- coachTip (1 motivating actionable sentence)`;

  try {
    const { json, source } = await callLLMJson(prompt, settings);
    const obj = (json ?? {}) as Partial<DailyBriefing>;
    const local = buildLocalDailyBriefing(reminders, history, streakCount);
    return {
      headline: typeof obj.headline === 'string' && obj.headline.trim() ? obj.headline.trim() : local.headline,
      summary: typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : local.summary,
      topFocus:
        Array.isArray(obj.topFocus) && obj.topFocus.length > 0
          ? obj.topFocus.filter((x): x is string => typeof x === 'string').slice(0, 3)
          : local.topFocus,
      coachTip: typeof obj.coachTip === 'string' && obj.coachTip.trim() ? obj.coachTip.trim() : local.coachTip,
      source,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return buildLocalDailyBriefing(reminders, history, streakCount);
  }
}
