import { MAGNET_SLOTS } from './constants.js';
import { clamp, hash01, round } from './utils.js';

/**
 * Fridge geometry. All static units are percentages of the fridge's width,
 * so the whole board (and every note) scales cleanly at any screen size.
 *
 * - Freezer door occupies the first TOP_UNITS units of height.
 * - Below a GAP_TOP breathing space sits the "notes layer".
 * - The notes layer is always LAYER_UNITS tall (a 4-row board) no matter
 *   how many notes the fridge holds. Extra rows simply overflow beneath it
 *   (y_pct > 100) and stretch the fridge taller. That keeps every stored
 *   x_pct / y_pct stable forever, even for guest notes we can never update.
 */
export const NOTE_COLS = 3;
export const TOP_UNITS = 44;
export const GAP_TOP = 5.5;
export const GAP_BOTTOM = 5.5;
export const X_MARGIN = 5.5;
export const GAP_X = 2.5;
export const GAP_Y = 5.5;
export const CARD_W_UNITS = (100 - 2 * X_MARGIN - 2 * GAP_X) / NOTE_COLS; // 28
export const CARD_ASPECT = 1.04; // height = width * 1.04
export const CARD_H_UNITS = CARD_W_UNITS * CARD_ASPECT; // 29.12
export const ROW_STEP_UNITS = CARD_H_UNITS + GAP_Y; // 34.62
export const BASE_ROWS = 4;
export const LAYER_UNITS = BASE_ROWS * CARD_H_UNITS + (BASE_ROWS - 1) * GAP_Y; // 133
export const X_SLOTS = Array.from({ length: NOTE_COLS }, (_, col) => round(X_MARGIN + col * (CARD_W_UNITS + GAP_X), 4));

export function rowStepPct() {
  return (ROW_STEP_UNITS / LAYER_UNITS) * 100; // 26.03%
}

export function noteHeightPct() {
  return (CARD_H_UNITS / LAYER_UNITS) * 100; // 21.89%
}

export function computeNoteLayout(count) {
  const safeCount = Math.max(0, Number.isFinite(Number(count)) ? Number(count) : 0);
  const rows = Math.max(BASE_ROWS, Math.ceil(Math.max(1, safeCount) / NOTE_COLS));
  const extraRows = rows - BASE_ROWS;
  const totalUnits = TOP_UNITS + GAP_TOP + LAYER_UNITS + extraRows * ROW_STEP_UNITS + GAP_BOTTOM;
  const freezerPct = (TOP_UNITS / totalUnits) * 100;
  const layerTopPct = ((TOP_UNITS + GAP_TOP) / totalUnits) * 100;
  const layerHeightPct = (LAYER_UNITS / totalUnits) * 100;

  return {
    rows,
    cols: NOTE_COLS,
    totalUnits,
    aspect: 100 / totalUnits,
    freezerPct,
    layerTopPct,
    layerHeightPct,
    handleFreezerTopPct: ((TOP_UNITS * 0.34) / totalUnits) * 100,
    handleFreezerHeightPct: ((TOP_UNITS * 0.36) / totalUnits) * 100,
    handleMainTopPct: ((TOP_UNITS + 5) / totalUnits) * 100,
    handleMainHeightPct: (totalUnits > 0 ? (totalUnits * 0.2) / totalUnits : 20) * 100,
    slots: buildSlots(rows),
  };
}

function buildSlots(rows) {
  const step = rowStepPct();
  const slots = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < NOTE_COLS; c += 1) {
      slots.push({ xPct: X_SLOTS[c], yPct: round(r * step, 3), row: r, col: c });
    }
  }
  return slots;
}

/**
 * Slot + deterministic jitter for the note at `index`.
 * `seed` should be the note's id (or a random id before it is inserted).
 */
export function computeNoteCoordinates(index, seed = 'seed') {
  const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
  const step = rowStepPct();
  const col = safeIndex % NOTE_COLS;
  const row = Math.floor(safeIndex / NOTE_COLS);
  const jx = (hash01(`${seed}:x`) * 2 - 1) * 0.8; // percent of fridge width
  const jy = (hash01(`${seed}:y`) * 2 - 1) * 1.15; // percent of notes layer height
  const jr = (hash01(`${seed}:r`) * 2 - 1) * 4; // degrees, -4..+4
  return {
    x_pct: round(clamp(X_SLOTS[col] + jx, 3.8, 95.2), 2),
    y_pct: round(Math.max(0, row * step + jy), 2),
    rotation: round(jr, 1),
  };
}

/** Use stored coordinates when sane; otherwise fall back to the index slot. */
export function notePosition(note, index) {
  const x = Number(note?.x_pct);
  const y = Number(note?.y_pct);
  // Must stay in sync with the DB check on resolutions.y_pct (0–1100): the
  // 40th row for 120 notes sits at roughly 1016% of the 4-row notes layer.
  const hasValid = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 100 && y >= 0 && y <= 1100;
  if (hasValid) return { x_pct: x, y_pct: y };
  const computed = computeNoteCoordinates(index, note?.id ?? `fallback-${index}`);
  return { x_pct: computed.x_pct, y_pct: computed.y_pct };
}

export function nextNoteCoordinates(notes, seed) {
  return computeNoteCoordinates(Array.isArray(notes) ? notes.length : 0, seed);
}

/** Stable display order: oldest first, ties broken by id. */
export function sortNotes(notes) {
  return [...(notes ?? [])].sort((a, b) => {
    const ta = new Date(a.created_at ?? 0).getTime() || 0;
    const tb = new Date(b.created_at ?? 0).getTime() || 0;
    if (ta !== tb) return ta - tb;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
}

/** Pick a sensible starting top-left percent for a newly added magnet. */
export function pickMagnetPosition(magnets, type, fallbackIndex = 0) {
  const list = Array.isArray(magnets) ? magnets : [];
  const offset = Math.abs(Math.floor(hash01(String(type) + fallbackIndex) * MAGNET_SLOTS.length)) % MAGNET_SLOTS.length;
  for (let i = 0; i < MAGNET_SLOTS.length; i += 1) {
    const slot = MAGNET_SLOTS[(offset + i) % MAGNET_SLOTS.length];
    const occupied = list.some((m) => Math.abs(Number(m.x) - slot.x) < 5 && Math.abs(Number(m.y) - slot.y) < 5);
    if (!occupied) return { x: slot.x, y: slot.y };
  }
  const base = MAGNET_SLOTS[list.length % MAGNET_SLOTS.length];
  const nudge = (list.length * 3) % 10;
  return { x: clamp(base.x + (base.x > 50 ? -nudge : nudge), 0.5, 91), y: clamp(base.y + nudge * 0.5, 0.5, 91) };
}
