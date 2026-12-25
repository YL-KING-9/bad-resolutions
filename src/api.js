import {
  DEFAULT_TIMEZONE,
  DEMO_SESSION_KEY,
  DEMO_STORAGE_KEY,
  MAGNET_TYPES,
  NOTE_COLOR_VALUES,
  SLUG_REGEX,
} from './constants.js';
import { computeUnlockISO } from './utils.js';
import { computeNoteCoordinates, sortNotes } from './layout.js';
import { FirebaseBackend, IS_DEMO } from './firebase.js';

export class ApiError extends Error {
  constructor(message, code = 'unknown', raw = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.raw = raw;
  }
}

// localStorage demo used when Firebase is unconfigured.
const DEMO_PROFILE_ID = '11111111-1111-4111-8111-111111111111';

function emptyStore() {
  return { version: 2, profiles: [], resolutions: [] };
}

function seedDemoStore() {
  const store = emptyStore();
  const baseTime = Date.parse('2026-12-20T09:00:00.000Z');
  const at = (minutes) => new Date(baseTime + minutes * 60000).toISOString();
  store.profiles.push({
    id: DEMO_PROFILE_ID,
    slug: 'demo',
    display_name: 'Riya',
    timezone: 'Asia/Kolkata',
    unlock_at: computeUnlockISO('Asia/Kolkata'),
    backdrop_theme: 'snowy-night',
    fridge_color: 'mint-pastel',
    magnets: [
      { type: 'snowflake', x: 2, y: 2.2 },
      { type: 'holly', x: 89, y: 2.2 },
      { type: 'candy-cane', x: 89, y: 27 },
      { type: 'gingerbread', x: 89, y: 86 },
    ],
    created_at: '2026-12-18T10:00:00.000Z',
  });

  const seed = [
    {
      author_name: 'Riya',
      body: 'Run my first 10K without walking the last kilometre.',
      is_self: true,
      note_color: '#FFC9D8',
    },
    {
      author_name: 'Riya',
      body: 'Call Amma every Sunday. No excuses, no “I’ll do it tomorrow”.',
      is_self: true,
      note_color: '#FFF59D',
    },
    {
      author_name: 'Meera',
      body: 'Learn to make my grandmother’s biryani without burning the onions.',
      is_self: false,
      note_color: '#C9E3FF',
    },
    {
      author_name: 'Riya',
      body: 'Read 12 books — one for every month of the year.',
      is_self: true,
      note_color: '#C8F2DC',
    },
    {
      author_name: 'Arjun',
      body: 'Finally beat Riya at chess. All is fair in love and board games.',
      is_self: false,
      note_color: '#FFF59D',
    },
    {
      author_name: 'anonymous elf',
      body: 'Take the pottery class I keep talking about — and actually bring home a wobbly mug.',
      is_self: false,
      note_color: '#FFD8B5',
    },
    {
      author_name: 'Kabir',
      body: 'Send one handwritten letter a month. Stamps are cheaper than therapy.',
      is_self: false,
      note_color: '#E5D4FF',
    },
    {
      author_name: 'Tara',
      body: 'Camp under the stars at least three times this year.',
      is_self: false,
      note_color: '#C8F2DC',
    },
    {
      author_name: 'Nikhil',
      body: 'Learn five songs on the guitar without apologising to the neighbours.',
      is_self: false,
      note_color: '#FFC9D8',
    },
  ];

  seed.forEach((entry, index) => {
    const id = `22222222-2222-4222-8222-${String(index + 1).padStart(12, '0')}`;
    const coords = computeNoteCoordinates(index, id);
    store.resolutions.push({
      id,
      recipient_id: DEMO_PROFILE_ID,
      ...entry,
      rotation: coords.rotation,
      x_pct: coords.x_pct,
      y_pct: coords.y_pct,
      created_at: at(index * 37 + 10),
    });
  });
  return store;
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private modes; the demo still works in memory.
  }
}

function demoIdForEmail(email) {
  // Stable, UUID-looking id so demo accounts survive reloads.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < email.length; i += 1) {
    h1 = Math.imul(h1 ^ email.charCodeAt(i), 16777619);
    h2 = Math.imul(h2 + email.charCodeAt(i) + i, 2246822519);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return `aaaaaaaa-aaaa-4aaa-8aaa-${hex(h1)}${hex(h2)}`.slice(0, 36);
}

export class DemoBackend {
  constructor() {
    this.listeners = new Set();
    this.store = this.loadStore();
    this.session = this.loadSession();
  }

  loadStore() {
    let store = readJson(DEMO_STORAGE_KEY, null);
    if (!store || !Array.isArray(store.profiles) || !Array.isArray(store.resolutions)) {
      store = seedDemoStore();
      writeJson(DEMO_STORAGE_KEY, store);
    }
    return store;
  }

  saveStore() {
    writeJson(DEMO_STORAGE_KEY, this.store);
  }

  loadSession() {
    const s = readJson(DEMO_SESSION_KEY, null);
    if (s?.user?.id && s?.user?.email) return s;
    return null;
  }

  emit(event) {
    const session = this.session ? structuredClone(this.session) : null;
    for (const cb of [...this.listeners]) {
      queueMicrotask(() => cb(event, session));
    }
  }

  async getSession() {
    return this.session ? structuredClone(this.session) : null;
  }

  onAuthStateChange(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  async signInWithEmail(email) {
    const clean = String(email).trim().toLowerCase();
    this.session = {
      access_token: 'demo',
      user: { id: demoIdForEmail(clean), email: clean },
    };
    writeJson(DEMO_SESSION_KEY, this.session);
    this.emit('SIGNED_IN');
    return { demo: true };
  }

  async signOut() {
    this.session = null;
    try {
      localStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // ignore
    }
    this.emit('SIGNED_OUT');
  }

  requireUser() {
    if (!this.session?.user?.id) throw new ApiError('Please sign in first.', 'not_authenticated');
    return this.session.user;
  }

  async getMyProfile() {
    if (!this.session?.user?.id) return null;
    const found = this.store.profiles.find((p) => p.id === this.session.user.id);
    return found ? structuredClone(found) : null;
  }

  async getProfileBySlug(slug) {
    const clean = String(slug ?? '').trim().toLowerCase();
    const found = this.store.profiles.find((p) => p.slug === clean);
    return found ? structuredClone(found) : null;
  }

  async isSlugAvailable(slug, exceptId = null) {
    const clean = String(slug ?? '').trim().toLowerCase();
    if (!SLUG_REGEX.test(clean)) return false;
    const found = this.store.profiles.find((p) => p.slug === clean);
    return !found || found.id === exceptId;
  }

  async createProfile({ slug, displayName, timezone }) {
    const user = this.requireUser();
    const cleanSlug = String(slug).trim().toLowerCase();
    const cleanName = String(displayName).trim();
    const tz = timezone || DEFAULT_TIMEZONE;
    if (!SLUG_REGEX.test(cleanSlug)) throw new ApiError('Slug must be 3–24 lowercase letters, numbers, - or _.', 'invalid_slug');
    if (!cleanName || cleanName.length > 40) throw new ApiError('Display name must be 1–40 characters.', 'invalid_name');
    if (this.store.profiles.some((p) => p.slug === cleanSlug)) {
      throw new ApiError('That slug is already taken. Try another one.', 'slug_taken');
    }
    if (this.store.profiles.some((p) => p.id === user.id)) {
      throw new ApiError('You already have a fridge.', 'already_exists');
    }
    const profile = {
      id: user.id,
      slug: cleanSlug,
      display_name: cleanName,
      timezone: tz,
      unlock_at: computeUnlockISO(tz),
      backdrop_theme: 'snowy-night',
      fridge_color: 'mint-pastel',
      magnets: [],
      created_at: new Date().toISOString(),
    };
    this.store.profiles.push(profile);
    this.saveStore();
    return structuredClone(profile);
  }

  async updateProfile(id, patch) {
    const user = this.requireUser();
    if (user.id !== id) throw new ApiError('You can only edit your own fridge.', 'forbidden');
    const idx = this.store.profiles.findIndex((p) => p.id === id);
    if (idx === -1) throw new ApiError('Fridge not found.', 'not_found');
    const current = this.store.profiles[idx];
    const next = { ...current };
    const allowed = ['slug', 'display_name', 'timezone', 'backdrop_theme', 'fridge_color', 'magnets'];
    for (const key of allowed) {
      if (patch[key] !== undefined) next[key] = patch[key];
    }
    if (patch.slug !== undefined) {
      next.slug = String(next.slug).trim().toLowerCase();
      if (!SLUG_REGEX.test(next.slug)) throw new ApiError('Slug must be 3–24 lowercase letters, numbers, - or _.', 'invalid_slug');
      if (this.store.profiles.some((p) => p.slug === next.slug && p.id !== id)) {
        throw new ApiError('That slug is already taken. Try another one.', 'slug_taken');
      }
    }
    if (patch.display_name !== undefined) {
      next.display_name = String(next.display_name).trim();
      if (!next.display_name || next.display_name.length > 40) throw new ApiError('Display name must be 1–40 characters.', 'invalid_name');
    }
    if (patch.timezone !== undefined) {
      next.unlock_at = computeUnlockISO(next.timezone);
    }
    next.updated_at = new Date().toISOString();
    this.store.profiles[idx] = next;
    this.saveStore();
    return structuredClone(next);
  }

  async getResolutions(recipientId) {
    const profile = this.store.profiles.find((p) => p.id === recipientId);
    if (!profile) return [];
    const now = Date.now();
    const unlockAt = new Date(profile.unlock_at).getTime();
    const rows = this.store.resolutions
      .filter((r) => r.recipient_id === recipientId)
      .map((r) => {
        const locked = r.is_self === false && now < unlockAt;
        return {
          id: r.id,
          recipient_id: r.recipient_id,
          author_name: r.author_name,
          body: r.is_self === true || !locked ? r.body : null,
          is_locked: locked,
          is_self: r.is_self,
          note_color: r.note_color,
          rotation: r.rotation,
          x_pct: r.x_pct,
          y_pct: r.y_pct,
          created_at: r.created_at,
        };
      });
    return sortNotes(rows);
  }

  validateNoteFields(payload) {
    const author = String(payload.author_name ?? '').trim();
    const body = String(payload.body ?? '').trim();
    if (author.length < 1 || author.length > 40) throw new ApiError('Your name should be 1–40 characters.', 'invalid_author');
    if (body.length < 1 || body.length > 280) throw new ApiError('A resolution should be 1–280 characters.', 'invalid_body');
    if (!NOTE_COLOR_VALUES.includes(payload.note_color)) throw new ApiError('Pick one of the sticky-note colours.', 'invalid_color');
    return { author, body };
  }

  async addResolution(payload) {
    const profile = this.store.profiles.find((p) => p.id === payload.recipient_id);
    if (!profile) throw new ApiError('That fridge doesn’t exist anymore.', 'not_found');
    const { author, body } = this.validateNoteFields(payload);
    const isSelf = payload.is_self === true;
    if (isSelf) {
      const user = this.requireUser();
      if (user.id !== payload.recipient_id) throw new ApiError('You can only add public resolutions to your own fridge.', 'forbidden');
    }
    const record = {
      id: crypto.randomUUID ? crypto.randomUUID() : `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      recipient_id: payload.recipient_id,
      author_name: author,
      body,
      is_self: isSelf,
      note_color: payload.note_color,
      rotation: Number.isFinite(Number(payload.rotation)) ? Number(payload.rotation) : 0,
      x_pct: Number.isFinite(Number(payload.x_pct)) ? Number(payload.x_pct) : 10,
      y_pct: Number.isFinite(Number(payload.y_pct)) ? Number(payload.y_pct) : 10,
      created_at: new Date().toISOString(),
    };
    this.store.resolutions.push(record);
    this.saveStore();
    return structuredClone(record);
  }

  async updateResolution(id, patch) {
    const user = this.requireUser();
    const idx = this.store.resolutions.findIndex((r) => r.id === id);
    if (idx === -1) throw new ApiError('That resolution doesn’t exist anymore.', 'not_found');
    const current = this.store.resolutions[idx];
    if (!current.is_self || current.recipient_id !== user.id) {
      throw new ApiError('Only your own public resolutions can be edited.', 'forbidden');
    }
    const merged = { ...current, ...patch };
    const { author, body } = this.validateNoteFields(merged);
    if (!NOTE_COLOR_VALUES.includes(merged.note_color)) throw new ApiError('Pick one of the sticky-note colours.', 'invalid_color');
    const updated = {
      ...current,
      author_name: author,
      body,
      note_color: merged.note_color,
      updated_at: new Date().toISOString(),
    };
    this.store.resolutions[idx] = updated;
    this.saveStore();
    return structuredClone(updated);
  }

  /** Remove the profile and all notes on its fridge. */
  async deleteAccount() {
    const user = this.requireUser();
    this.store.profiles = this.store.profiles.filter((p) => p.id !== user.id);
    this.store.resolutions = this.store.resolutions.filter((r) => r.recipient_id !== user.id);
    this.saveStore();
    this.session = null;
    try {
      localStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // ignore
    }
    this.emit('SIGNED_OUT');
  }
}

export const api = IS_DEMO ? new DemoBackend() : new FirebaseBackend(ApiError);

export function isMagnetType(type) {
  return MAGNET_TYPES.includes(type);
}

/** Keep only well-formed magnets (defends against hand-edited JSON). */
export function sanitizeMagnets(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m) => m && typeof m === 'object' && MAGNET_TYPES.includes(m.type))
    .slice(0, 24)
    .map((m) => ({
      type: m.type,
      x: Math.min(92, Math.max(0, Number(m.x) || 0)),
      y: Math.min(96, Math.max(0, Number(m.y) || 0)),
    }));
}
