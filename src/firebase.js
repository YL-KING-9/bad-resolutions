import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, deleteUser, getAuth, GoogleAuthProvider, onAuthStateChanged,
  reauthenticateWithPopup, signInWithPopup, signOut,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, doc, getDoc, getFirestore, runTransaction,
  serverTimestamp, Timestamp, updateDoc,
} from 'firebase/firestore/lite';
import { DEFAULT_TIMEZONE, FRIENDS_LIMIT, MAX_TOTAL_NOTES, SLUG_REGEX } from './constants.js';
import { computeNoteCoordinates, sortNotes } from './layout.js';
import { computeUnlockISO, isValidTimezone } from './utils.js';

const env = import.meta.env ?? {};
const emulator = env.VITE_FIREBASE_EMULATORS === 'true';
const config = emulator
  ? { apiKey: 'demo-key', authDomain: 'demo-bad-resolutions.firebaseapp.com', projectId: 'demo-bad-resolutions', appId: 'demo-bad-resolutions' }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY?.trim(),
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
      projectId: env.VITE_FIREBASE_PROJECT_ID?.trim(),
      appId: env.VITE_FIREBASE_APP_ID?.trim(),
    };

export const IS_DEMO = !Object.values(config).some(Boolean);
if (!IS_DEMO && !Object.values(config).every(Boolean)) {
  throw new Error('Complete the Firebase web configuration in .env.local.');
}

const app = IS_DEMO ? null : initializeApp(config);
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
if (emulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099');
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

function sessionFor(user) {
  return user ? { user: { id: user.uid, email: user.email } } : null;
}

function publicProfile(data) {
  if (!data || data.deleted) return null;
  const magnets = typeof data.magnets === 'string'
    ? data.magnets.split(';').filter(Boolean).map((encoded) => {
        const [type, x, y] = encoded.split(':');
        return { type, x: Number(x), y: Number(y) };
      })
    : data.magnets;
  return { ...data, magnets, unlock_at: data.unlock_at.toDate().toISOString(), created_at: data.created_at.toDate().toISOString() };
}

function slugValue(value) {
  return String(value ?? '').trim().toLowerCase();
}

function noteFields(data) {
  return {
    author_name: String(data.author_name ?? '').trim(),
    body: String(data.body ?? '').trim(),
    note_color: data.note_color,
  };
}

export class FirebaseBackend {
  constructor(ApiError, firestore = db, authClient = auth) {
    this.ApiError = ApiError;
    this.db = firestore;
    this.auth = authClient;
  }

  async getSession() {
    await this.auth.authStateReady();
    return sessionFor(this.auth.currentUser);
  }

  onAuthStateChange(callback) {
    return onAuthStateChanged(this.auth, (user) => {
      callback(user ? 'SIGNED_IN' : 'SIGNED_OUT', sessionFor(user));
    });
  }

  async signInWithGoogle() {
    try {
      await signInWithPopup(this.auth, new GoogleAuthProvider());
    } catch (error) {
      const messages = {
        'auth/popup-blocked': 'Allow pop-ups for this site, then try again.',
        'auth/popup-closed-by-user': 'Google sign-in was closed. Try again when you’re ready.',
        'auth/unauthorized-domain': 'Google sign-in isn’t enabled for this site.',
        'auth/network-request-failed': 'Check your connection and try signing in again.',
      };
      throw new this.ApiError(messages[error.code] || 'Google sign-in could not finish. Please try again.', error.code, error);
    }
  }

  signOut() {
    return signOut(this.auth);
  }

  profileDoc(uid) {
    return doc(this.db, 'profiles', uid);
  }

  slugDoc(slug) {
    return doc(this.db, 'slugs', `slug-${slug}`);
  }

  requireUser() {
    if (!this.auth.currentUser) throw new this.ApiError('Please sign in first.', 'not_authenticated');
    return this.auth.currentUser;
  }

  async getMyProfile() {
    const user = this.auth.currentUser;
    if (!user) return null;
    const data = (await getDoc(this.profileDoc(user.uid))).data();
    if (data?.deleted) {
      // A previous attempt removed the fridge but did not finish deleting the Auth account.
      try {
        await deleteUser(user);
      } catch (error) {
        await this.signOut();
        throw new this.ApiError('Sign in again to finish deleting your account.', error.code, error);
      }
      return null;
    }
    return publicProfile(data);
  }

  async getProfileBySlug(slug) {
    const clean = slugValue(slug);
    if (!SLUG_REGEX.test(clean)) return null;
    const reservation = (await getDoc(this.slugDoc(clean))).data();
    if (!reservation) return null;
    const profile = publicProfile((await getDoc(this.profileDoc(reservation.id))).data());
    return profile?.slug === clean ? profile : null;
  }

  async getVisitedFridges() {
    const { uid } = this.requireUser();
    const history = (await getDoc(doc(this.db, 'friends', uid))).data()?.ids ?? '';
    const ids = [...new Set(history.split('|').filter(Boolean))];
    const profiles = await Promise.all(ids.map((id) => getDoc(this.profileDoc(id))));
    return profiles.map((profile) => publicProfile(profile.data())).filter(Boolean);
  }

  async rememberFridge(id) {
    const { uid } = this.requireUser();
    const ref = doc(this.db, 'friends', uid);
    await runTransaction(this.db, async (tx) => {
      const ids = ((await tx.get(ref)).data()?.ids ?? '').split('|').filter(Boolean);
      if (ids[0] === id) return;
      tx.set(ref, { ids: [id, ...ids.filter((item) => item !== id)].slice(0, FRIENDS_LIMIT).join('|') });
    });
  }

  async isSlugAvailable(slug, exceptId = null) {
    const clean = slugValue(slug);
    if (!SLUG_REGEX.test(clean)) return false;
    const reservation = (await getDoc(this.slugDoc(clean))).data();
    return !reservation || reservation.id === exceptId;
  }

  cleanProfilePatch(patch) {
    const update = {};
    if (patch.slug !== undefined) {
      update.slug = slugValue(patch.slug);
      if (!SLUG_REGEX.test(update.slug)) throw new this.ApiError('Slug must be 3–24 lowercase letters, numbers, - or _.', 'invalid_slug');
    }
    if (patch.display_name !== undefined) {
      update.display_name = String(patch.display_name).trim();
      if (!update.display_name || update.display_name.length > 40) throw new this.ApiError('Display name must be 1–40 characters.', 'invalid_name');
    }
    if (patch.timezone !== undefined) {
      if (!isValidTimezone(patch.timezone)) throw new this.ApiError('Pick a valid timezone.', 'invalid_timezone');
      update.timezone = patch.timezone;
      update.unlock_at = Timestamp.fromDate(new Date(computeUnlockISO(patch.timezone)));
    }
    for (const field of ['backdrop_theme', 'fridge_color']) {
      if (patch[field] !== undefined) update[field] = patch[field];
    }
    if (patch.magnets !== undefined) {
      update.magnets = patch.magnets.map(({ type, x, y }) => `${type}:${x.toFixed(2)}:${y.toFixed(2)};`).join('');
    }
    return update;
  }

  async createProfile({ slug, displayName, timezone }) {
    const { uid } = this.requireUser();
    const profile = {
      id: uid,
      ...this.cleanProfilePatch({ slug, display_name: displayName, timezone: timezone || DEFAULT_TIMEZONE }),
      backdrop_theme: 'snowy-night',
      fridge_color: 'mint-pastel',
      magnets: '',
      created_at: serverTimestamp(),
    };
    const ref = this.profileDoc(uid);
    const slugRef = this.slugDoc(profile.slug);
    await runTransaction(this.db, async (tx) => {
      const [current, reservation] = await Promise.all([tx.get(ref), tx.get(slugRef)]);
      if (current.exists()) throw new this.ApiError('You already have a fridge.', 'already_exists');
      if (reservation.exists()) throw new this.ApiError('That slug is already taken. Try another one.', 'slug_taken');
      tx.set(ref, profile);
      tx.set(slugRef, { id: uid });
      tx.set(doc(this.db, 'boards', uid), { notes: {}, last_id: '' });
      tx.set(doc(this.db, 'secrets', uid), { bodies: {} });
    });
    return publicProfile((await getDoc(ref)).data());
  }

  async updateProfile(id, patch) {
    if (this.requireUser().uid !== id) throw new this.ApiError('You can only edit your own fridge.', 'forbidden');
    const update = this.cleanProfilePatch(patch);
    const ref = this.profileDoc(id);
    return runTransaction(this.db, async (tx) => {
      const current = (await tx.get(ref)).data();
      if (!current || current.deleted) throw new this.ApiError('Fridge not found.', 'not_found');
      if (update.slug && update.slug !== current.slug) {
        const slugRef = this.slugDoc(update.slug);
        if ((await tx.get(slugRef)).exists()) throw new this.ApiError('That slug is already taken. Try another one.', 'slug_taken');
        tx.set(slugRef, { id });
        tx.delete(this.slugDoc(current.slug));
      }
      if (Object.keys(update).length) tx.update(ref, update);
      return publicProfile({ ...current, ...update });
    });
  }

  async getResolutions(recipientId, unlockAt) {
    const board = (await getDoc(doc(this.db, 'boards', recipientId))).data();
    const entries = Object.entries(board?.notes ?? {});
    let bodies;
    if (entries.some(([, note]) => !note.is_self) && Date.now() >= Date.parse(unlockAt)) {
      try {
        bodies = (await getDoc(doc(this.db, 'secrets', recipientId))).data()?.bodies;
      } catch (error) {
        // Firestore enforces the time lock even if this browser's clock is ahead.
        if (error.code !== 'permission-denied') throw error;
      }
    }
    return sortNotes(entries.map(([id, note]) => ({
      ...note,
      id,
      recipient_id: recipientId,
      body: note.is_self ? note.body : bodies?.[id] ?? null,
      is_locked: !note.is_self && bodies?.[id] == null,
      created_at: note.created_at.toDate().toISOString(),
    })));
  }

  async addResolution(payload) {
    const boardRef = doc(this.db, 'boards', payload.recipient_id);
    const id = doc(collection(this.db, 'boards')).id;
    const { body, ...fields } = noteFields(payload);
    const isSelf = payload.is_self === true;
    await runTransaction(this.db, async (tx) => {
      const board = (await tx.get(boardRef)).data();
      if (!board) throw new this.ApiError('That fridge doesn’t exist anymore.', 'not_found');
      const count = Object.keys(board.notes).length;
      if (count >= MAX_TOTAL_NOTES) throw new this.ApiError('This fridge is completely packed (120 notes).', 'fridge_full');
      tx.update(boardRef, `notes.${id}`, {
        ...fields,
        ...computeNoteCoordinates(count, id),
        is_self: isSelf,
        body: isSelf ? body : null,
        created_at: serverTimestamp(),
      }, 'last_id', id);
      if (!isSelf) tx.update(doc(this.db, 'secrets', payload.recipient_id), `bodies.${id}`, body);
    }, { maxAttempts: 8 });
  }

  async updateResolution(id, patch) {
    const { uid } = this.requireUser();
    const { author_name, body, note_color } = noteFields(patch);
    await updateDoc(doc(this.db, 'boards', uid),
      `notes.${id}.author_name`, author_name,
      `notes.${id}.body`, body,
      `notes.${id}.note_color`, note_color,
      'last_id', id);
  }

  async deleteAccount() {
    const user = this.requireUser();
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
    const ref = this.profileDoc(user.uid);
    await runTransaction(this.db, async (tx) => {
      const profile = (await tx.get(ref)).data();
      tx.delete(doc(this.db, 'friends', user.uid));
      if (!profile || profile.deleted) return;
      tx.delete(this.slugDoc(profile.slug));
      tx.delete(doc(this.db, 'boards', user.uid));
      tx.delete(doc(this.db, 'secrets', user.uid));
      tx.set(ref, { deleted: true });
    });
    await deleteUser(user);
  }
}
