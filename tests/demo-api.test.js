import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage shim so the demo backend can run under Node.
function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}
globalThis.localStorage = makeStorage();

const { api, DemoBackend, ApiError, isMagnetType, sanitizeMagnets } = await import('../src/api.js');
const { computeUnlockISO } = await import('../src/utils.js');
const { DEMO_STORAGE_KEY, DEMO_SESSION_KEY, NOTE_COLOR_VALUES, MAX_MAGNETS } = await import('../src/constants.js');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const futureISO = (ms = 3600_000) => new Date(Date.now() + ms).toISOString();
const pastISO = (ms = 3600_000) => new Date(Date.now() - ms).toISOString();
const isApiError = (code) => (error) => error instanceof ApiError && error.code === code;

function freshBackend() {
  localStorage.clear();
  return new DemoBackend();
}

/** Mutate the stored (not cloned) demo profile's unlock instant. */
function setUnlock(backend, iso) {
  const stored = backend.store.profiles.find((p) => p.slug === 'demo');
  stored.unlock_at = iso;
  backend.saveStore();
}

test('the exported singleton is a working demo backend when Firebase is unconfigured', () => {
  assert.ok(api instanceof DemoBackend);
  assert.equal(typeof api.getResolutions, 'function');
});

test('demo store seeds one fridge with 3 public and 6 sealed notes', async () => {
  const backend = freshBackend();
  const profile = await backend.getProfileBySlug('demo');
  assert.equal(profile.slug, 'demo');
  assert.equal(profile.display_name, 'Riya');
  assert.equal(profile.timezone, 'Asia/Kolkata');
  assert.equal(profile.unlock_at, '2026-12-31T18:30:00.000Z');
  assert.equal(profile.backdrop_theme, 'snowy-night');
  assert.equal(profile.fridge_color, 'mint-pastel');
  assert.equal(profile.magnets.length, 4);
  assert.ok(profile.magnets.every((m) => isMagnetType(m.type)));

  // Pin the unlock window around "now" so this test is date-independent.
  setUnlock(backend, futureISO());

  const masked = await backend.getResolutions(profile.id);
  assert.equal(masked.length, 9);
  const selfNotes = masked.filter((n) => n.is_self);
  const friendNotes = masked.filter((n) => !n.is_self);
  assert.equal(selfNotes.length, 3);
  assert.equal(friendNotes.length, 6);
  for (const note of selfNotes) {
    assert.equal(note.is_locked, false);
    assert.equal(typeof note.body, 'string');
    assert.ok(note.body.length > 0);
  }
  for (const note of friendNotes) {
    assert.equal(note.is_locked, true);
    assert.equal(note.body, null, 'sealed bodies must never be returned before unlock');
    assert.equal(typeof note.author_name, 'string');
    assert.ok(NOTE_COLOR_VALUES.includes(note.note_color));
  }
  // Oldest first.
  const times = masked.map((n) => Date.parse(n.created_at));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));

  // After unlock every body becomes readable and is_locked flips.
  setUnlock(backend, pastISO());
  const open = await backend.getResolutions(profile.id);
  assert.equal(open.length, 9);
  assert.ok(open.every((n) => n.is_locked === false && typeof n.body === 'string' && n.body.length > 0));
});

test('demo store tolerates corrupted localStorage by reseeding', async () => {
  localStorage.clear();
  localStorage.setItem(DEMO_STORAGE_KEY, '{not json');
  const backend = new DemoBackend();
  const profile = await backend.getProfileBySlug('demo');
  assert.ok(profile);
  assert.equal((await backend.getResolutions(profile.id)).length, 9);

  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ version: 2, profiles: 'nope', resolutions: [] }));
  const second = new DemoBackend();
  assert.equal((await second.getResolutions(profile.id)).length, 9);

  localStorage.setItem(DEMO_SESSION_KEY, '{"user":{}}');
  assert.equal(await second.getSession(), null, 'malformed sessions are ignored');
});

test('creating a profile requires a signed-in demo user', async () => {
  const backend = freshBackend();
  await assert.rejects(
    backend.createProfile({ slug: 'riya', displayName: 'Riya', timezone: 'Asia/Kolkata' }),
    isApiError('not_authenticated'),
  );
  await assert.rejects(backend.updateProfile('someone', { display_name: 'X' }), isApiError('not_authenticated'));
  await assert.rejects(backend.deleteAccount(), isApiError('not_authenticated'));
  assert.equal(await backend.getMyProfile(), null);
});

test('demo sign-in, session persistence, and auth events', async () => {
  const backend = freshBackend();
  const events = [];
  const unsubscribe = backend.onAuthStateChange((event, session) => events.push({ event, session }));

  assert.equal(await backend.getSession(), null);
  const result = await backend.signInWithEmail('  Riya.Sharma@Example.COM ');
  assert.deepEqual(result, { demo: true });
  const session = await backend.getSession();
  assert.equal(session.user.email, 'riya.sharma@example.com');
  assert.match(session.user.id, /^aaaaaaaa-aaaa-4aaa-8aaa-[0-9a-f]{12}$/);

  await flush();
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'SIGNED_IN');
  assert.equal(events[0].session.user.email, 'riya.sharma@example.com');

  // A new backend instance restores the stored session.
  const reloaded = new DemoBackend();
  assert.equal((await reloaded.getSession()).user.email, 'riya.sharma@example.com');

  await backend.signOut();
  assert.equal(await backend.getSession(), null);
  await flush();
  assert.equal(events.length, 2);
  assert.equal(events[1].event, 'SIGNED_OUT');
  assert.equal(events[1].session, null);
  assert.equal(localStorage.getItem(DEMO_SESSION_KEY), null);
  assert.equal(new DemoBackend().session, null);

  unsubscribe();
  await backend.signInWithEmail('again@example.com');
  await flush();
  assert.equal(events.length, 2, 'unsubscribed listeners stop receiving events');
});

test('claiming a fridge validates the slug and name, and derives unlock_at from the timezone', async () => {
  const backend = freshBackend();
  await backend.signInWithEmail('riya@example.com');

  await assert.rejects(
    backend.createProfile({ slug: 'AB', displayName: 'Riya', timezone: 'Asia/Kolkata' }),
    isApiError('invalid_slug'),
  );
  await assert.rejects(
    backend.createProfile({ slug: 'bad slug!', displayName: 'Riya', timezone: 'Asia/Kolkata' }),
    isApiError('invalid_slug'),
  );
  await assert.rejects(
    backend.createProfile({ slug: 'demo', displayName: 'Riya', timezone: 'Asia/Kolkata' }),
    isApiError('slug_taken'),
  );
  await assert.rejects(
    backend.createProfile({ slug: 'riya', displayName: '   ', timezone: 'Asia/Kolkata' }),
    isApiError('invalid_name'),
  );
  await assert.rejects(
    backend.createProfile({ slug: 'riya', displayName: 'x'.repeat(41), timezone: 'Asia/Kolkata' }),
    isApiError('invalid_name'),
  );
  assert.equal(await backend.getMyProfile(), null, 'failed attempts must not create a profile');

  const profile = await backend.createProfile({ slug: '  Riya-2027 ', displayName: '  Riya Sharma ', timezone: undefined });
  assert.equal(profile.slug, 'riya-2027');
  assert.equal(profile.display_name, 'Riya Sharma');
  assert.equal(profile.timezone, 'Asia/Kolkata');
  assert.equal(profile.unlock_at, '2026-12-31T18:30:00.000Z');
  assert.equal(profile.unlock_at, computeUnlockISO('Asia/Kolkata'));
  assert.equal(profile.backdrop_theme, 'snowy-night');
  assert.equal(profile.fridge_color, 'mint-pastel');
  assert.deepEqual(profile.magnets, []);
  assert.equal(profile.id, (await backend.getSession()).user.id);

  const mine = await backend.getMyProfile();
  assert.deepEqual(mine, profile);
  assert.deepEqual(await backend.getProfileBySlug('RIYA-2027'), profile, 'slug lookup is case-insensitive');
  assert.equal(await backend.getProfileBySlug('missing'), null);

  await assert.rejects(
    backend.createProfile({ slug: 'riya-2', displayName: 'Riya', timezone: 'Asia/Kolkata' }),
    isApiError('already_exists'),
  );

  // Another user cannot claim the same slug.
  await backend.signInWithEmail('other@example.com');
  await assert.rejects(
    backend.createProfile({ slug: 'riya-2027', displayName: 'Other', timezone: 'Asia/Kolkata' }),
    isApiError('slug_taken'),
  );
  assert.equal(await backend.getMyProfile(), null);
});

test('isSlugAvailable powers the live slug check', async () => {
  const backend = freshBackend();
  await backend.signInWithEmail('riya@example.com');
  const mine = await backend.createProfile({ slug: 'riya', displayName: 'Riya', timezone: 'Asia/Kolkata' });

  assert.equal(await backend.isSlugAvailable('demo'), false);
  assert.equal(await backend.isSlugAvailable('DEMO'), false);
  assert.equal(await backend.isSlugAvailable('riya'), false);
  assert.equal(await backend.isSlugAvailable('riya', mine.id), true);
  assert.equal(await backend.isSlugAvailable('riya', 'someone-else'), false);
  assert.equal(await backend.isSlugAvailable('brand-new'), true);
  assert.equal(await backend.isSlugAvailable('a'), false);
  assert.equal(await backend.isSlugAvailable('Not Valid'), false);
  assert.equal(await backend.isSlugAvailable(''), false);
});

test('guests can pin sealed notes, but never read them back', async () => {
  const backend = freshBackend();
  const demo = await backend.getProfileBySlug('demo');
  setUnlock(backend, futureISO());

  const payload = {
    recipient_id: demo.id,
    author_name: '  Secret Santa ',
    body: '  I will finally learn to ski this winter.  ',
    is_self: false,
    note_color: '#C9E3FF',
    rotation: 2.5,
    x_pct: 36.4,
    y_pct: 130.5,
  };
  const created = await backend.addResolution(payload);
  assert.equal(created.author_name, 'Secret Santa');
  assert.equal(created.body, 'I will finally learn to ski this winter.');
  assert.equal(created.is_self, false);
  assert.equal(created.note_color, '#C9E3FF');
  assert.equal(created.rotation, 2.5);
  assert.equal(created.x_pct, 36.4);
  assert.equal(created.y_pct, 130.5);
  assert.ok(created.id);
  assert.ok(!Number.isNaN(Date.parse(created.created_at)));

  const notes = await backend.getResolutions(demo.id);
  assert.equal(notes.length, 10);
  const pinned = notes.find((n) => n.id === created.id);
  assert.equal(pinned.body, null);
  assert.equal(pinned.is_locked, true);
  assert.equal(pinned.author_name, 'Secret Santa');

  // Stored raw record keeps the body so it can unlock later.
  const raw = backend.store.resolutions.find((r) => r.id === created.id);
  assert.equal(raw.body, 'I will finally learn to ski this winter.');
});

test('addResolution validates author, body, colour, and target fridge', async () => {
  const backend = freshBackend();
  const demo = await backend.getProfileBySlug('demo');
  const base = {
    recipient_id: demo.id,
    author_name: 'Meera',
    body: 'A fine resolution',
    is_self: false,
    note_color: '#FFF59D',
    rotation: 0,
    x_pct: 10,
    y_pct: 5,
  };

  await assert.rejects(backend.addResolution({ ...base, body: '   ' }), isApiError('invalid_body'));
  await assert.rejects(backend.addResolution({ ...base, body: 'x'.repeat(281) }), isApiError('invalid_body'));
  await assert.rejects(backend.addResolution({ ...base, author_name: '' }), isApiError('invalid_author'));
  await assert.rejects(backend.addResolution({ ...base, author_name: 'x'.repeat(41) }), isApiError('invalid_author'));
  await assert.rejects(backend.addResolution({ ...base, note_color: '#123456' }), isApiError('invalid_color'));
  await assert.rejects(
    backend.addResolution({ ...base, recipient_id: '00000000-0000-4000-8000-000000000000' }),
    isApiError('not_found'),
  );

  // Guests cannot pin public owner notes.
  await assert.rejects(backend.addResolution({ ...base, is_self: true }), isApiError('not_authenticated'));

  // Boundary values are accepted.
  const long = await backend.addResolution({ ...base, body: 'y'.repeat(280), author_name: 'z'.repeat(40) });
  assert.equal(long.body.length, 280);
  assert.equal(long.author_name.length, 40);
});

test('owners can pin and edit public notes on their own fridge only', async () => {
  const backend = freshBackend();
  const demo = await backend.getProfileBySlug('demo');
  await backend.signInWithEmail('riya@example.com');
  const mine = await backend.createProfile({ slug: 'riya', displayName: 'Riya', timezone: 'Asia/Kolkata' });

  const selfPayload = {
    recipient_id: mine.id,
    author_name: 'Riya',
    body: 'Paint one watercolour a month.',
    is_self: true,
    note_color: '#FFC9D8',
    rotation: -1.5,
    x_pct: 5.5,
    y_pct: 0,
  };
  const note = await backend.addResolution(selfPayload);
  assert.equal(note.is_self, true);
  const listed = (await backend.getResolutions(mine.id)).find((n) => n.id === note.id);
  assert.equal(listed.body, 'Paint one watercolour a month.');
  assert.equal(listed.is_locked, false, 'owner notes are never sealed');

  // ...but not on someone else's fridge.
  await assert.rejects(backend.addResolution({ ...selfPayload, recipient_id: demo.id, body: 'Hijack' }), isApiError('forbidden'));

  // Owner edits keep their position, rotation, and is_self flag.
  const updated = await backend.updateResolution(note.id, {
    author_name: ' Riya ',
    body: '  Paint twelve watercolours.  ',
    note_color: '#C8F2DC',
    rotation: 1.25,
    x_pct: 5.5,
    y_pct: 0,
  });
  assert.equal(updated.body, 'Paint twelve watercolours.');
  assert.equal(updated.author_name, 'Riya');
  assert.equal(updated.note_color, '#C8F2DC');
  assert.equal(updated.is_self, true);
  assert.equal(updated.rotation, -1.5, 'position fields are not silently rewritten by the demo update');
  assert.equal(updated.recipient_id, mine.id);
  assert.equal(updated.id, note.id);
  const after = (await backend.getResolutions(mine.id)).find((n) => n.id === note.id);
  assert.equal(after.body, 'Paint twelve watercolours.');
  assert.equal(after.is_locked, false);

  await assert.rejects(backend.updateResolution(note.id, { body: '  ' }), isApiError('invalid_body'));
  await assert.rejects(backend.updateResolution(note.id, { body: 'x'.repeat(281) }), isApiError('invalid_body'));
  await assert.rejects(backend.updateResolution(note.id, { note_color: '#000000' }), isApiError('invalid_color'));
  await assert.rejects(backend.updateResolution('nope', { body: 'Valid body' }), isApiError('not_found'));

  // Friend notes can never be edited, even by the fridge owner.
  const friendNote = backend.store.resolutions.find((r) => r.recipient_id === demo.id && r.is_self === false);
  await assert.rejects(backend.updateResolution(friendNote.id, { body: 'Tampered' }), isApiError('forbidden'));
  assert.equal(backend.store.resolutions.find((r) => r.id === friendNote.id).body, friendNote.body);

  // Another signed-in user cannot edit Riya's note.
  await backend.signInWithEmail('mallory@example.com');
  await assert.rejects(backend.updateResolution(note.id, { body: 'Defaced' }), isApiError('forbidden'));
  await assert.rejects(backend.updateProfile(mine.id, { display_name: 'Mallory' }), isApiError('forbidden'));

  // Signed-out visitors cannot edit either.
  await backend.signOut();
  await assert.rejects(backend.updateResolution(note.id, { body: 'Defaced' }), isApiError('not_authenticated'));
  assert.equal((await backend.getResolutions(mine.id))[0].body, 'Paint twelve watercolours.');
});

test('updateProfile changes slug, name, timezone, and decoration; slug changes are validated', async () => {
  const backend = freshBackend();
  await backend.signInWithEmail('riya@example.com');
  const mine = await backend.createProfile({ slug: 'riya', displayName: 'Riya', timezone: 'Asia/Kolkata' });

  const moved = await backend.updateProfile(mine.id, {
    timezone: 'America/New_York',
    backdrop_theme: 'aurora',
    fridge_color: 'cherry-red',
    magnets: [{ type: 'star', x: 2, y: 2.2 }],
  });
  assert.equal(moved.timezone, 'America/New_York');
  assert.equal(moved.unlock_at, '2027-01-01T05:00:00.000Z');
  assert.equal(moved.unlock_at, computeUnlockISO('America/New_York'));
  assert.equal(moved.backdrop_theme, 'aurora');
  assert.equal(moved.fridge_color, 'cherry-red');
  assert.deepEqual(moved.magnets, [{ type: 'star', x: 2, y: 2.2 }]);
  assert.equal(moved.display_name, 'Riya');

  const renamed = await backend.updateProfile(mine.id, { display_name: '  Riya   Sharma ', slug: 'Riya-Sharma' });
  assert.equal(renamed.display_name, 'Riya   Sharma', 'outer whitespace is trimmed');
  assert.equal(renamed.slug, 'riya-sharma');
  assert.equal(renamed.unlock_at, '2027-01-01T05:00:00.000Z', 'unrelated edits keep the unlock instant');

  const backToIst = await backend.updateProfile(mine.id, { timezone: 'Asia/Kolkata' });
  assert.equal(backToIst.unlock_at, '2026-12-31T18:30:00.000Z');
  assert.equal(await backend.getProfileBySlug('riya'), null, 'old slug stops resolving');
  assert.equal((await backend.getProfileBySlug('riya-sharma')).id, mine.id);
  assert.equal(await backend.isSlugAvailable('riya'), true, 'old slug is free again');

  // Protected fields are ignored.
  const protectedPatch = await backend.updateProfile(mine.id, {
    unlock_at: '2000-01-01T00:00:00.000Z',
    id: 'hacked',
    created_at: '2000-01-01T00:00:00.000Z',
    is_admin: true,
  });
  assert.equal(protectedPatch.unlock_at, '2026-12-31T18:30:00.000Z');
  assert.equal(protectedPatch.id, mine.id);
  assert.notEqual(protectedPatch.created_at, '2000-01-01T00:00:00.000Z');
  assert.equal(protectedPatch.is_admin, undefined);

  await assert.rejects(backend.updateProfile(mine.id, { slug: 'demo' }), isApiError('slug_taken'));
  await assert.rejects(backend.updateProfile(mine.id, { slug: 'No' }), isApiError('invalid_slug'));
  await assert.rejects(backend.updateProfile(mine.id, { display_name: '   ' }), isApiError('invalid_name'));
  await assert.rejects(backend.updateProfile('another-id', { display_name: 'X' }), isApiError('forbidden'));

  const edited = await backend.updateProfile(mine.id, { display_name: 'Riya S.' });
  assert.equal(edited.slug, 'riya-sharma', 'partial patches keep other fields');
  assert.equal(edited.timezone, 'Asia/Kolkata');
  assert.equal(edited.backdrop_theme, 'aurora');
});

test('deleting an account removes its profile, notes, and session but leaves other fridges alone', async () => {
  const backend = freshBackend();
  const demo = await backend.getProfileBySlug('demo');

  await backend.signInWithEmail('other@example.com');
  const other = await backend.createProfile({ slug: 'other-fridge', displayName: 'Other', timezone: 'Europe/London' });
  await backend.addResolution({
    recipient_id: other.id,
    author_name: 'Other',
    body: 'Keep existing.',
    is_self: true,
    note_color: '#FFF59D',
    rotation: 0,
    x_pct: 5.5,
    y_pct: 0,
  });

  await backend.signInWithEmail('riya@example.com');
  const mine = await backend.createProfile({ slug: 'riya', displayName: 'Riya', timezone: 'Asia/Kolkata' });
  const note = await backend.addResolution({
    recipient_id: mine.id,
    author_name: 'Riya',
    body: 'Temporary resolution.',
    is_self: true,
    note_color: '#FFF59D',
    rotation: 0,
    x_pct: 5.5,
    y_pct: 0,
  });
  await backend.addResolution({
    recipient_id: mine.id,
    author_name: 'Friend',
    body: 'Sealed note on the deleted fridge.',
    is_self: false,
    note_color: '#C9E3FF',
    rotation: 0,
    x_pct: 36,
    y_pct: 0,
  });
  const demoCountBefore = backend.store.resolutions.filter((r) => r.recipient_id === demo.id).length;

  const events = [];
  backend.onAuthStateChange((event, session) => events.push({ event, session }));
  await backend.deleteAccount();
  await flush();

  assert.equal(events.at(-1).event, 'SIGNED_OUT');
  assert.equal(events.at(-1).session, null);
  assert.equal(await backend.getSession(), null);
  assert.equal(await backend.getMyProfile(), null);
  assert.equal(await backend.getProfileBySlug('riya'), null);
  assert.deepEqual(await backend.getResolutions(mine.id), []);
  assert.equal(backend.store.profiles.some((p) => p.id === mine.id), false);
  assert.equal(backend.store.resolutions.some((r) => r.recipient_id === mine.id || r.id === note.id), false);

  // Unrelated data survives (including the other user's new fridge and the seeded demo).
  assert.ok(await backend.getProfileBySlug('other-fridge'));
  assert.equal((await backend.getResolutions(other.id)).length, 1);
  assert.equal((await backend.getResolutions(demo.id)).length, demoCountBefore);
  assert.equal(await backend.isSlugAvailable('riya'), true, 'deleted slug can be claimed again');

  // The deleted user's session storage was cleared, so a reload stays signed out.
  assert.equal(localStorage.getItem(DEMO_SESSION_KEY), null);
  const reloaded = new DemoBackend();
  assert.equal(await reloaded.getSession(), null);
  assert.equal(await reloaded.getProfileBySlug('riya'), null);
});

test('magnet and note sanitisation helpers', () => {
  assert.equal(isMagnetType('snowflake'), true);
  assert.equal(isMagnetType('dragon'), false);
  assert.equal(isMagnetType(''), false);

  assert.deepEqual(sanitizeMagnets(null), []);
  assert.deepEqual(sanitizeMagnets('nope'), []);
  assert.deepEqual(sanitizeMagnets([null, 5, 'x', { type: 'dragon', x: 1, y: 2 }]), []);
  assert.deepEqual(
    sanitizeMagnets([
      { type: 'star', x: 120, y: -5 },
      { type: 'holly', x: '33.3', y: '44.4', extra: true },
      { type: 'nope', x: 1, y: 1 },
    ]),
    [
      { type: 'star', x: 92, y: 0 },
      { type: 'holly', x: 33.3, y: 44.4 },
    ],
  );
  const many = Array.from({ length: 40 }, () => ({ type: 'snowflake', x: 2, y: 2 }));
  assert.equal(sanitizeMagnets(many).length, MAX_MAGNETS);
});
