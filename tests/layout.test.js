import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_ROWS,
  CARD_H_UNITS,
  CARD_W_UNITS,
  GAP_BOTTOM,
  GAP_TOP,
  GAP_X,
  LAYER_UNITS,
  NOTE_COLS,
  ROW_STEP_UNITS,
  TOP_UNITS,
  X_MARGIN,
  X_SLOTS,
  computeNoteCoordinates,
  computeNoteLayout,
  nextNoteCoordinates,
  noteHeightPct,
  notePosition,
  pickMagnetPosition,
  rowStepPct,
  sortNotes,
} from '../src/layout.js';
import { MAGNET_SLOTS, MAX_TOTAL_NOTES } from '../src/constants.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);

test('geometry constants match a 3-column, 4-row base layer', () => {
  assert.equal(NOTE_COLS, 3);
  assert.equal(BASE_ROWS, 4);
  close(CARD_W_UNITS, 28);
  close(LAYER_UNITS, 4 * CARD_H_UNITS + 3 * 5.5);
  close(X_SLOTS[0], X_MARGIN);
  close(X_SLOTS[1], X_MARGIN + CARD_W_UNITS + GAP_X);
  close(X_SLOTS[2], X_MARGIN + 2 * (CARD_W_UNITS + GAP_X));
  close(rowStepPct(), (ROW_STEP_UNITS / LAYER_UNITS) * 100);
  close(noteHeightPct(), (CARD_H_UNITS / LAYER_UNITS) * 100);
  close(rowStepPct() - noteHeightPct(), (5.5 / LAYER_UNITS) * 100, 1e-9);
});

test('computeNoteLayout keeps the base 4 rows for 0–12 notes', () => {
  for (const count of [0, 1, 3, 4, 11, 12]) {
    const layout = computeNoteLayout(count);
    assert.equal(layout.rows, 4, `count ${count}`);
    assert.equal(layout.cols, 3);
    assert.equal(layout.slots.length, 12);
    close(layout.totalUnits, TOP_UNITS + GAP_TOP + LAYER_UNITS + GAP_BOTTOM);
    close(layout.aspect, 100 / layout.totalUnits);
    close(layout.freezerPct, (TOP_UNITS / layout.totalUnits) * 100);
    close(layout.layerTopPct, ((TOP_UNITS + GAP_TOP) / layout.totalUnits) * 100);
    close(layout.layerHeightPct, (LAYER_UNITS / layout.totalUnits) * 100);
  }
});

test('computeNoteLayout adds a row for every 3 extra notes and stretches the fridge', () => {
  const base = computeNoteLayout(12);
  const one = computeNoteLayout(13);
  const two = computeNoteLayout(15);
  assert.equal(one.rows, 5);
  assert.equal(one.slots.length, 15);
  assert.equal(two.rows, 5);
  assert.equal(computeNoteLayout(16).rows, 6);
  close(one.totalUnits - base.totalUnits, ROW_STEP_UNITS);
  close(two.totalUnits, one.totalUnits);
  assert.ok(one.aspect < base.aspect, 'fridge gets taller as rows are added');
  assert.ok(two.freezerPct < base.freezerPct);
});

test('computeNoteLayout handles the 120-note maximum', () => {
  const layout = computeNoteLayout(MAX_TOTAL_NOTES);
  assert.equal(layout.rows, 40);
  assert.equal(layout.slots.length, 120);
  close(layout.totalUnits, TOP_UNITS + GAP_TOP + LAYER_UNITS + 36 * ROW_STEP_UNITS + GAP_BOTTOM);
  const last = layout.slots[119];
  assert.equal(last.row, 39);
  assert.equal(last.col, 2);
  close(last.yPct, 39 * rowStepPct(), 1e-3);
  assert.ok(last.yPct > 1000 && last.yPct < 1100, 'y_pct stays inside the DB bound');
});

test('slot coordinates are identical no matter how many notes the fridge holds', () => {
  const small = computeNoteLayout(12).slots;
  const big = computeNoteLayout(120).slots;
  for (let i = 0; i < 12; i += 1) {
    assert.deepEqual(big[i], small[i]);
  }
  const rows = computeNoteLayout(12).slots;
  assert.equal(rows[0].xPct, X_SLOTS[0]);
  assert.equal(rows[1].xPct, X_SLOTS[1]);
  assert.equal(rows[2].xPct, X_SLOTS[2]);
  assert.equal(rows[3].xPct, X_SLOTS[0]);
  assert.equal(rows[0].row, 0);
  assert.equal(rows[3].row, 1);
  assert.equal(rows[11].row, 3);
});

test('bad counts fall back to the base layout', () => {
  for (const count of [-5, NaN, undefined, 'nope']) {
    const layout = computeNoteLayout(count);
    assert.equal(layout.rows, 4);
    assert.equal(layout.slots.length, 12);
  }
});

test('computeNoteCoordinates is deterministic, jittered within bounds, and spread across columns', () => {
  const step = rowStepPct();
  for (let index = 0; index < MAX_TOTAL_NOTES; index += 1) {
    const a = computeNoteCoordinates(index, `note-${index}`);
    const b = computeNoteCoordinates(index, `note-${index}`);
    assert.deepEqual(a, b);
    const col = index % 3;
    const row = Math.floor(index / 3);
    assert.ok(a.x_pct >= 3.8 && a.x_pct <= 95.2, `x ${a.x_pct}`);
    assert.ok(Math.abs(a.x_pct - X_SLOTS[col]) <= 0.8 + 1e-9, `x jitter at ${index}`);
    assert.ok(a.y_pct >= 0, `y ${a.y_pct}`);
    assert.ok(a.y_pct <= row * step + 1.15 + 1e-9, `y jitter at ${index}`);
    assert.ok(a.y_pct >= Math.max(0, row * step - 1.15) - 1e-9, `y lower jitter at ${index}`);
    assert.ok(a.y_pct <= 1100, 'DB y bound');
    assert.ok(a.rotation >= -4 && a.rotation <= 4, `rotation ${a.rotation}`);
    assert.equal(Math.round(a.rotation * 10) / 10, a.rotation, 'rotation is rounded to 1 decimal');
    assert.equal(Math.round(a.x_pct * 100) / 100, a.x_pct, 'x is rounded to 2 decimals');
    assert.equal(Math.round(a.y_pct * 100) / 100, a.y_pct, 'y is rounded to 2 decimals');
  }
  const last = computeNoteCoordinates(MAX_TOTAL_NOTES - 1, 'last');
  assert.ok(last.y_pct > 1000 && last.y_pct < 1100);
});

test('different seeds jitter differently but keep the same slot', () => {
  const seeds = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot'];
  const results = seeds.map((seed) => computeNoteCoordinates(4, seed));
  for (const r of results) {
    assert.ok(Math.abs(r.x_pct - X_SLOTS[1]) <= 0.8 + 1e-9);
    assert.ok(Math.abs(r.y_pct - rowStepPct()) <= 1.15 + 1e-9);
  }
  const unique = new Set(results.map((r) => `${r.x_pct}|${r.y_pct}|${r.rotation}`));
  assert.ok(unique.size >= 5, 'jitter should vary with the seed');
});

test('nextNoteCoordinates appends after existing notes and survives junk input', () => {
  const notes = Array.from({ length: 14 }, (_, i) => ({ id: `n${i}` }));
  assert.deepEqual(nextNoteCoordinates(notes, 'fresh'), computeNoteCoordinates(14, 'fresh'));
  assert.deepEqual(nextNoteCoordinates(null, 'fresh'), computeNoteCoordinates(0, 'fresh'));
});

test('notePosition trusts stored coordinates only when sane', () => {
  assert.deepEqual(notePosition({ x_pct: 41.5, y_pct: 250, id: 'x' }, 0), { x_pct: 41.5, y_pct: 250 });
  assert.deepEqual(notePosition({ x_pct: '33.3', y_pct: '0', id: 'x' }, 5), { x_pct: 33.3, y_pct: 0 });
  assert.deepEqual(notePosition({ x_pct: 0, y_pct: 1016.3, id: 'x' }, 0), { x_pct: 0, y_pct: 1016.3 });
  for (const bad of [
    { x_pct: 101, y_pct: 5, id: 'bad-x' },
    { x_pct: -1, y_pct: 5, id: 'neg-x' },
    { x_pct: 10, y_pct: 1101, id: 'big-y' },
    { x_pct: 'oops', y_pct: 10, id: 'nan-x' },
    { id: 'missing' },
  ]) {
    const index = 7;
    const expected = computeNoteCoordinates(index, bad.id);
    assert.deepEqual(notePosition(bad, index), { x_pct: expected.x_pct, y_pct: expected.y_pct }, bad.id);
  }
  const fallback = notePosition({}, 3);
  assert.deepEqual(fallback, (() => {
    const c = computeNoteCoordinates(3, 'fallback-3');
    return { x_pct: c.x_pct, y_pct: c.y_pct };
  })());
});

test('sortNotes orders oldest first, breaks ties by id, and does not mutate', () => {
  const notes = [
    { id: 'c', created_at: '2026-12-20T00:00:02.000Z' },
    { id: 'b', created_at: '2026-12-20T00:00:01.000Z' },
    { id: 'a', created_at: '2026-12-20T00:00:01.000Z' },
  ];
  const snapshot = JSON.stringify(notes);
  assert.deepEqual(sortNotes(notes).map((n) => n.id), ['a', 'b', 'c']);
  assert.equal(JSON.stringify(notes), snapshot);
  assert.deepEqual(sortNotes(null), []);
  assert.deepEqual(sortNotes(undefined), []);
  const withJunk = sortNotes([{ id: 'z', created_at: 'not-a-date' }, { id: 'y', created_at: '2026-01-01T00:00:00.000Z' }]);
  assert.deepEqual(withJunk.map((n) => n.id), ['z', 'y']);
});

test('pickMagnetPosition picks free preset slots and stays within bounds', () => {
  const first = pickMagnetPosition([], 'snowflake');
  assert.ok(MAGNET_SLOTS.some((s) => s.x === first.x && s.y === first.y));
  assert.deepEqual(first, pickMagnetPosition([], 'snowflake'), 'deterministic for the same input');

  const taken = [{ ...first }];
  const second = pickMagnetPosition(taken, 'snowflake');
  assert.ok(MAGNET_SLOTS.some((s) => s.x === second.x && s.y === second.y));
  assert.ok(!(Math.abs(second.x - first.x) < 5 && Math.abs(second.y - first.y) < 5), 'avoids occupied slots');

  let magnets = [];
  const types = ['snowflake', 'holly', 'star', 'tree', 'bell', 'gift', 'mitten', 'reindeer', 'santa-hat', 'letter-a', 'candy-cane', 'gingerbread'];
  for (let i = 0; i < 40; i += 1) {
    const pos = pickMagnetPosition(magnets, types[i % types.length], i);
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y));
    assert.ok(pos.x >= 0 && pos.x <= 92, `x ${pos.x}`);
    assert.ok(pos.y >= 0 && pos.y <= 96, `y ${pos.y}`);
    magnets = [...magnets, { type: types[i % types.length], ...pos }];
  }
  assert.deepEqual(pickMagnetPosition(null, 'star'), pickMagnetPosition([], 'star'));
});
