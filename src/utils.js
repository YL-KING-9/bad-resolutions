import { TZ_ABBR, UNLOCK_DAY, UNLOCK_MONTH, UNLOCK_YEAR } from './constants.js';

/** Escape a value for safe interpolation into HTML text or a quoted attribute. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function round(value, places = 2) {
  const p = 10 ** places;
  return Math.round(value * p) / p;
}

export function titleCase(value) {
  return String(value ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/** Deterministic 32-bit hash -> float in [0, 1). */
export function hash01(input) {
  const str = String(input);
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function debounce(fn, wait = 300) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email ?? '').trim());
}

export function isValidTimezone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function zonedParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  // Some ICU builds report midnight as hour 24.
  if (parts.hour === 24) parts.hour = 0;
  return parts;
}

/**
 * Convert a wall-clock time in an IANA timezone to a UTC Date.
 * Iterates twice so DST offsets settle correctly.
 */
export function zonedTimeToUtc(year, month, day, hour, minute, second, timeZone) {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = targetAsUtc;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(new Date(guess), timeZone);
    const guessAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = targetAsUtc - guessAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/** ISO timestamp for Jan 1, 2027 at 00:00:00 in the given timezone. */
export function computeUnlockISO(timeZone) {
  try {
    return zonedTimeToUtc(UNLOCK_YEAR, UNLOCK_MONTH, UNLOCK_DAY, 0, 0, 0, timeZone).toISOString();
  } catch {
    return zonedTimeToUtc(UNLOCK_YEAR, UNLOCK_MONTH, UNLOCK_DAY, 0, 0, 0, 'Asia/Kolkata').toISOString();
  }
}

/** e.g. "UTC+05:30" */
export function utcOffsetLabel(timeZone, date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(date);
    const raw = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    const match = raw.match(/^(?:GMT|UTC)(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/);
    if (!match) return raw.replace('GMT', 'UTC');
    const [, sign = '+', hours = '0', minutes = '00'] = match;
    return `UTC${sign}${hours.padStart(2, '0')}:${minutes}`;
  } catch {
    return 'UTC';
  }
}

export function timezoneAbbr(timeZone, date = new Date()) {
  if (TZ_ABBR[timeZone]) return TZ_ABBR[timeZone];
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value || utcOffsetLabel(timeZone, date);
  } catch {
    return 'UTC';
  }
}

const offsetCache = new Map();

/** Friendly dropdown label: "Kolkata · IST (UTC+05:30)" */
export function timezoneOptionLabel(timeZone) {
  if (timeZone === 'UTC') return 'UTC · Coordinated Universal Time';
  if (offsetCache.has(timeZone)) return offsetCache.get(timeZone);
  const city = timeZone.split('/').pop().replaceAll('_', ' ');
  const abbr = TZ_ABBR[timeZone];
  const offset = utcOffsetLabel(timeZone, new Date(computeUnlockISO(timeZone)));
  const label = `${city} · ${abbr ? `${abbr} · ` : ''}${offset}`;
  offsetCache.set(timeZone, label);
  return label;
}

export function allTimezones(favorites, current) {
  const supported =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : favorites.slice();
  const set = new Set([...favorites, ...(current ? [current] : []), ...supported]);
  return [...set];
}

/** "Jan 1, 2027 · 12:00 AM IST" for the actual unlock instant in the owner's timezone. */
export function formatUnlockLabel(unlockISO, timeZone) {
  const date = new Date(unlockISO);
  if (Number.isNaN(date.getTime())) return 'Jan 1, 2027 · 12:00 AM IST';
  try {
    const parts = {};
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
    const abbr = timezoneAbbr(timeZone, date);
    const minute = parts.minute === '00' ? '' : `:${parts.minute}`;
    return `${parts.month} ${parts.day}, ${parts.year} · ${parts.hour}${minute} ${parts.dayPeriod} ${abbr}`;
  } catch {
    return 'Jan 1, 2027 · 12:00 AM IST';
  }
}

export function formatNoteDate(iso, timeZone) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(date);
  } catch {
    return '';
  }
}

export function initialsOf(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words[0][0] + (words[1]?.[0] ?? '')).toUpperCase();
}

export function suggestSlug(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}

export function suggestNameFromEmail(email) {
  const local = String(email ?? '').split('@')[0] || '';
  const cleaned = local.replace(/[._-]+/g, ' ').replace(/\d+/g, ' ').trim();
  return titleCase(cleaned).slice(0, 40) || 'New Year Friend';
}

export function slugStatusMessage(slug) {
  if (!slug) return { ok: false, text: 'Pick a short address for your fridge.' };
  if (slug.length < 3) return { ok: false, text: 'A little longer — at least 3 characters.' };
  if (!/^[a-z0-9_-]+$/.test(slug)) return { ok: false, text: 'Use lowercase letters, numbers, - and _ only.' };
  if (slug.length > 24) return { ok: false, text: 'Keep it to 24 characters or fewer.' };
  return { ok: true, text: '' };
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

