import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectFirestoreEmulator, doc, getDoc, getFirestore, Timestamp, updateDoc, writeBatch,
} from 'firebase/firestore/lite';
import { ApiError } from '../src/api.js';
import { FirebaseBackend } from '../src/firebase.js';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = 'demo-bad-resolutions';

test('Firestore rules protect sealed notes and keep the game consistent', { skip: !host }, async (t) => {
  const apps = [];
  const prefix = randomUUID().slice(0, 8);
  const slug = `fridge-${prefix}`;
  const [hostname, port] = host.split(':');
  t.after(() => Promise.all(apps.map(deleteApp)));

  function actor(label, uid) {
    const app = initializeApp({ projectId, apiKey: 'demo-key', appId: 'demo-bad-resolutions' }, `${prefix}-${label}`);
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, hostname, Number(port), uid ? { mockUserToken: { sub: uid } } : {});
    return { db, api: new FirebaseBackend(ApiError, db, { currentUser: uid ? { uid } : null }) };
  }

  const firstId = `owner-${prefix}`;
  const otherId = `other-${prefix}`;
  const first = actor('owner', firstId);
  const second = actor('other', otherId);
  const guest = actor('guest');
  const claim = { slug, displayName: 'Player', timezone: 'Asia/Kolkata' };
  const claims = await Promise.allSettled([first.api.createProfile(claim), second.api.createProfile(claim)]);
  const winner = claims.findIndex(({ status }) => status === 'fulfilled');
  assert.notEqual(winner, -1, JSON.stringify(claims));
  const loser = claims[1 - winner];
  assert.equal(loser.status, 'rejected');
  assert.equal(loser.reason.code, 'slug_taken');
  const profile = claims[winner].value;
  const owner = [first, second][winner];
  const stranger = [second, first][winner];
  const uid = profile.id;
  assert.equal(profile.unlock_at, '2026-12-31T18:30:00.000Z');
  assert.equal((await guest.api.getProfileBySlug(slug)).id, uid);
  await assert.rejects(updateDoc(doc(owner.db, 'profiles', uid), { unlock_at: Timestamp.fromMillis(1) }), { code: 'permission-denied' });

  const note = { recipient_id: uid, author_name: 'Anonymous', body: 'A sealed resolution 🌱', note_color: '#FFF59D' };
  await assert.rejects(stranger.api.addResolution({ ...note, is_self: true }), { code: 'permission-denied' });
  await Promise.all([
    guest.api.addResolution(note),
    owner.api.addResolution({ ...note, author_name: 'Owner', body: 'A public resolution', is_self: true }),
  ]);
  const before = await guest.api.getResolutions(uid, profile.unlock_at);
  const sealed = before.find(({ is_self }) => !is_self);
  const visible = before.find(({ is_self }) => is_self);
  assert.equal(sealed.body, null);
  assert.equal(sealed.author_name, 'Anonymous');
  assert.equal(sealed.is_locked, true);
  assert.notEqual(sealed.x_pct, visible.x_pct);
  await assert.rejects(getDoc(doc(guest.db, 'secrets', uid)), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(owner.db, 'secrets', uid)), { code: 'permission-denied' });
  await assert.rejects(owner.api.updateResolution(sealed.id, note), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(guest.db, 'secrets', uid), `bodies.${sealed.id}`, 'Changed'), { code: 'permission-denied' });
  await owner.api.updateResolution(visible.id, { ...note, body: 'Updated resolution' });
  assert.equal((await guest.api.getResolutions(uid, profile.unlock_at)).find(({ is_self }) => is_self).body, 'Updated resolution');

  const renamed = `renamed-${prefix}`;
  const strangerId = [otherId, firstId][winner];
  await stranger.api.rememberFridge(uid);
  await assert.rejects(getDoc(doc(guest.db, 'friends', strangerId)), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(owner.db, 'friends', strangerId)), { code: 'permission-denied' });
  const [saved] = await stranger.api.getVisitedFridges();
  assert.equal(saved.id, uid);
  const magnets = Array.from({ length: 24 }, (_, index) => ({ type: 'star', x: index, y: index }));
  await owner.api.updateProfile(uid, { slug: renamed, timezone: 'America/New_York', magnets });
  assert.equal(await guest.api.getProfileBySlug(slug), null);
  const decorated = await guest.api.getProfileBySlug(renamed);
  assert.equal(decorated.id, uid);
  assert.deepEqual(decorated.magnets, magnets);
  assert.equal((await stranger.api.getVisitedFridges())[0].slug, renamed);

  // Set a past deadline through the emulator's privileged fixture API.
  const path = `http://${host}/v1/projects/${projectId}/databases/(default)/documents/profiles/${uid}`;
  const past = '2000-01-01T00:00:00.000Z';
  const response = await fetch(`${path}?updateMask.fieldPaths=unlock_at`, {
    method: 'PATCH',
    headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ fields: { unlock_at: { timestampValue: past } } }),
  });
  assert.equal(response.status, 200);
  const after = await guest.api.getResolutions(uid, past);
  assert.equal(after.find(({ is_self }) => !is_self).body, note.body);

  const batch = writeBatch(owner.db);
  batch.delete(doc(owner.db, 'slugs', `slug-${renamed}`));
  batch.delete(doc(owner.db, 'boards', uid));
  batch.delete(doc(owner.db, 'secrets', uid));
  batch.set(doc(owner.db, 'profiles', uid), { deleted: true });
  await batch.commit();
  assert.equal(await guest.api.getProfileBySlug(renamed), null);
  await assert.rejects(getDoc(doc(guest.db, 'secrets', uid)), { code: 'permission-denied' });
  await assert.rejects(owner.api.createProfile(claim), { code: 'already_exists' });
});
