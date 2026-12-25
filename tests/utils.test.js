import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUnlockISO,
  escapeHtml,
  formatNoteDate,
  formatUnlockLabel,
  hash01,
  initialsOf,
  isValidEmail,
  isValidTimezone,
  slugStatusMessage,
  suggestNameFromEmail,
  suggestSlug,
  timezoneAbbr,
  timezoneOptionLabel,
  titleCase,
  utcOffsetLabel,
  zonedTimeToUtc,
} from '../src/utils.js';
import { normalizeSlugInput, timezoneOptionsHTML, unlockPreviewText } from '../src/forms.js';

test('computeUnlockISO resolves local Jan 1 2027 midnight per timezone', () => {
  assert.equal(computeUnlockISO('Asia/Kolkata'), '2026-12-31T18:30:00.000Z');
  assert.equal(computeUnlockISO('UTC'), '2027-01-01T00:00:00.000Z');
  assert.equal(computeUnlockISO('Asia/Kathmandu'), '2026-12-31T18:15:00.000Z');
  assert.equal(computeUnlockISO('Asia/Tokyo'), '2026-12-31T15:00:00.000Z');
  assert.equal(computeUnlockISO('Australia/Sydney'), '2026-12-31T13:00:00.000Z'); // AEDT, UTC+11
  assert.equal(computeUnlockISO('Europe/London'), '2027-01-01T00:00:00.000Z'); // GMT in January
  assert.equal(computeUnlockISO('America/New_York'), '2027-01-01T05:00:00.000Z'); // EST, UTC-5
  assert.equal(computeUnlockISO('America/Los_Angeles'), '2027-01-01T08:00:00.000Z'); // PST, UTC-8
  assert.equal(computeUnlockISO('America/Sao_Paulo'), '2027-01-01T03:00:00.000Z'); // UTC-3
  assert.equal(computeUnlockISO('Pacific/Kiritimati'), '2026-12-31T10:00:00.000Z'); // UTC+14
});

test('computeUnlockISO falls back to IST for unknown timezones', () => {
  assert.equal(computeUnlockISO('Mars/Olympus_Mons'), '2026-12-31T18:30:00.000Z');
  assert.equal(computeUnlockISO(''), '2026-12-31T18:30:00.000Z');
  assert.equal(computeUnlockISO(undefined), '2026-12-31T18:30:00.000Z');
});

test('zonedTimeToUtc respects DST offsets on both sides of the year', () => {
  assert.equal(zonedTimeToUtc(2026, 7, 1, 12, 0, 0, 'America/New_York').toISOString(), '2026-07-01T16:00:00.000Z');
  assert.equal(zonedTimeToUtc(2027, 1, 15, 12, 0, 0, 'America/New_York').toISOString(), '2027-01-15T17:00:00.000Z');
  assert.equal(zonedTimeToUtc(2026, 7, 1, 12, 0, 0, 'Australia/Sydney').toISOString(), '2026-07-01T02:00:00.000Z');
  assert.equal(zonedTimeToUtc(2027, 1, 15, 12, 0, 0, 'Australia/Sydney').toISOString(), '2027-01-15T01:00:00.000Z');
  assert.equal(zonedTimeToUtc(2026, 12, 31, 23, 59, 59, 'Asia/Kolkata').toISOString(), '2026-12-31T18:29:59.000Z');
});

test('formatUnlockLabel renders the local midnight with zone abbreviation', () => {
  assert.equal(formatUnlockLabel(computeUnlockISO('Asia/Kolkata'), 'Asia/Kolkata'), 'Jan 1, 2027 · 12 AM IST');
  assert.equal(formatUnlockLabel(computeUnlockISO('America/New_York'), 'America/New_York'), 'Jan 1, 2027 · 12 AM EST');
  assert.equal(formatUnlockLabel(computeUnlockISO('Europe/London'), 'Europe/London'), 'Jan 1, 2027 · 12 AM GMT');
  assert.equal(formatUnlockLabel('not-a-date', 'Asia/Kolkata'), 'Jan 1, 2027 · 12:00 AM IST');
  assert.equal(formatUnlockLabel(computeUnlockISO('UTC'), 'Not/AZone'), 'Jan 1, 2027 · 12:00 AM IST');
});

test('formatNoteDate formats in the given timezone', () => {
  assert.equal(formatNoteDate('2026-12-20T09:00:00.000Z', 'Asia/Kolkata'), 'Dec 20');
  assert.equal(formatNoteDate('2026-12-20T20:00:00.000Z', 'Asia/Kolkata'), 'Dec 21');
  assert.equal(formatNoteDate('2026-12-20T20:00:00.000Z', 'America/Los_Angeles'), 'Dec 20');
  assert.equal(formatNoteDate('nope', 'UTC'), '');
  assert.equal(formatNoteDate(null, 'UTC'), '');
});

test('utcOffsetLabel produces padded UTC offsets', () => {
  assert.equal(utcOffsetLabel('Asia/Kolkata'), 'UTC+05:30');
  assert.equal(utcOffsetLabel('UTC'), 'UTC+00:00');
  assert.equal(utcOffsetLabel('America/New_York'), 'UTC-05:00');
  assert.equal(utcOffsetLabel('America/Los_Angeles'), 'UTC-08:00');
  const july = new Date('2026-07-01T12:00:00.000Z');
  assert.equal(utcOffsetLabel('America/New_York', july), 'UTC-04:00');
  assert.equal(utcOffsetLabel('Not/AZone'), 'UTC');
});

test('time zone labels and abbreviations', () => {
  assert.equal(timezoneAbbr('Asia/Kolkata'), 'IST');
  assert.equal(timezoneAbbr('America/New_York'), 'EST');
  assert.ok(timezoneAbbr('Not/AZone').length > 0);
  assert.equal(timezoneOptionLabel('UTC'), 'UTC · Coordinated Universal Time');
  assert.equal(timezoneOptionLabel('Asia/Kolkata'), 'Kolkata · IST · UTC+05:30');
  assert.equal(timezoneOptionLabel('America/New_York'), 'New York · EST · UTC-05:00');
  assert.match(unlockPreviewText('Asia/Kolkata'), /^Sealed notes open Jan 1, 2027 · 12 AM IST$/);
  assert.match(unlockPreviewText('America/New_York'), /^Sealed notes open Jan 1, 2027 · 12 AM EST$/);
});

test('timezoneOptionsHTML marks the current zone and includes popular zones', () => {
  const html = timezoneOptionsHTML('Asia/Kolkata');
  assert.match(html, /<optgroup label="Popular">/);
  assert.match(html, /<optgroup label="Every time zone">/);
  assert.match(html, /<option value="Asia\/Kolkata" selected>Kolkata · IST · UTC\+05:30<\/option>/);
  assert.match(html, /<option value="America\/New_York" >New York · EST · UTC-05:00<\/option>/);
  const custom = timezoneOptionsHTML('America/Argentina/Buenos_Aires');
  assert.match(custom, /<option value="America\/Argentina\/Buenos_Aires" selected>/);
  assert.match(timezoneOptionsHTML(), /<option value="Asia\/Kolkata" selected>/);
});

test('escapeHtml neutralises markup in text and attributes', () => {
  assert.equal(escapeHtml(`<img src="x" onerror='alert(1)'> & more`), '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; more');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(0), '0');
  assert.equal(escapeHtml('Riya & Meera'), 'Riya &amp; Meera');
});

test('slug helpers normalise, suggest, and validate', () => {
  assert.equal(suggestSlug('Riya’s Café!!'), 'riya-s-cafe');
  assert.equal(suggestSlug('  Hello   World  '), 'hello-world');
  assert.equal(suggestSlug('Winter_Fridge-2027'), 'winter_fridge-2027');
  assert.equal(suggestSlug(''), '');
  assert.equal(suggestSlug('a'.repeat(40)).length, 24);
  assert.equal(suggestSlug('___'), '___');
  assert.equal(normalizeSlugInput('My Fridge! 2027'), 'myfridge2027');
  assert.equal(normalizeSlugInput('Riya’s Fridge'), 'riyasfridge');
  assert.equal(normalizeSlugInput('UPPER_Case-123'), 'upper_case-123');
  assert.equal(normalizeSlugInput(null), '');
  assert.equal(normalizeSlugInput('x'.repeat(40)).length, 24);

  assert.deepEqual(slugStatusMessage(''), { ok: false, text: 'Pick a short address for your fridge.' });
  assert.equal(slugStatusMessage('ab').ok, false);
  assert.equal(slugStatusMessage('Bad Slug').ok, false);
  assert.equal(slugStatusMessage('a'.repeat(25)).ok, false);
  assert.deepEqual(slugStatusMessage('riya-2027'), { ok: true, text: '' });
  assert.equal(slugStatusMessage('a_b-9').ok, true);
});

test('small formatting helpers', () => {
  assert.equal(titleCase('riya  SHARMA'), 'Riya Sharma');
  assert.equal(titleCase(''), '');
  assert.equal(initialsOf('Riya Sharma'), 'RS');
  assert.equal(initialsOf('  riya   '), 'R');
  assert.equal(initialsOf(''), '?');
  assert.equal(initialsOf(null), '?');
  assert.equal(suggestNameFromEmail('riya.sharma1996@example.com'), 'Riya Sharma');
  assert.equal(suggestNameFromEmail('arjun_99@example.com'), 'Arjun');
  assert.equal(suggestNameFromEmail('12345@example.com'), 'New Year Friend');
  assert.equal(suggestNameFromEmail(''), 'New Year Friend');
  assert.equal(isValidEmail('riya@example.com'), true);
  assert.equal(isValidEmail(' riya@example.co.in '), true);
  assert.equal(isValidEmail('riya@example'), false);
  assert.equal(isValidEmail('riya.example.com'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidTimezone('Asia/Kolkata'), true);
  assert.equal(isValidTimezone('Not/AZone'), false);
  assert.equal(isValidTimezone(''), false);
});

test('hash01 is deterministic and stays in [0, 1)', () => {
  assert.equal(hash01('seed'), hash01('seed'));
  assert.notEqual(hash01('seed'), hash01('seeds'));
  for (const input of ['', 'a', 'Riya', 'note:12:x', '❄️']) {
    const v = hash01(input);
    assert.ok(v >= 0 && v < 1, `${input} -> ${v}`);
  }
});

