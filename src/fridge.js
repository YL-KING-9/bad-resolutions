import {
  BACKDROPS,
  FRIDGE_COLORS,
  MAGNETS,
  MAGNET_TYPES,
  NOTE_COLORS,
} from './constants.js';
import {
  computeNoteLayout,
  notePosition,
  sortNotes,
} from './layout.js';
import { formatRemaining } from './countdown.js';
import { clamp, escapeHtml, formatUnlockLabel, hash01, round } from './utils.js';
import { icon } from './ui.js';

export function getFridgePalette(colorId) {
  return FRIDGE_COLORS.find((c) => c.id === colorId) || FRIDGE_COLORS[0];
}

export function getBackdrop(themeId) {
  return BACKDROPS.find((b) => b.id === themeId) || BACKDROPS[0];
}

export function paletteVars(colorId) {
  const p = getFridgePalette(colorId);
  return [
    `--f-light:${p.light}`,
    `--f-base:${p.base}`,
    `--f-mid:${p.mid}`,
    `--f-dark:${p.dark}`,
    `--f-deep:${p.deep}`,
    `--handle-light:${p.handleLight}`,
    `--handle-dark:${p.handleDark}`,
    `--fridge-glow:${p.mid}`,
  ].join(';');
}

export function applyFridgePalette(fridgeEl, colorId) {
  if (!fridgeEl) return;
  const p = getFridgePalette(colorId);
  fridgeEl.dataset.fridgeColor = p.id;
  fridgeEl.style.setProperty('--f-light', p.light);
  fridgeEl.style.setProperty('--f-base', p.base);
  fridgeEl.style.setProperty('--f-mid', p.mid);
  fridgeEl.style.setProperty('--f-dark', p.dark);
  fridgeEl.style.setProperty('--f-deep', p.deep);
  fridgeEl.style.setProperty('--handle-light', p.handleLight);
  fridgeEl.style.setProperty('--handle-dark', p.handleDark);
  fridgeEl.style.setProperty('--fridge-glow', p.mid);
}

export function safeNoteColor(color) {
  return NOTE_COLORS.some((c) => c.value.toLowerCase() === String(color).toLowerCase())
    ? NOTE_COLORS.find((c) => c.value.toLowerCase() === String(color).toLowerCase()).value
    : '#FFF59D';
}

export function isNoteLocked(note) {
  if (!note) return false;
  if (note.is_self === true) return false;
  return note.is_locked === true || note.body == null;
}

function fridgeGeometryVars(layout) {
  return [
    `--fridge-ar:${round(layout.aspect, 5)}`,
    `--freezer-h:${round(layout.freezerPct, 4)}%`,
    `--layer-top:${round(layout.layerTopPct, 4)}%`,
    `--layer-h:${round(layout.layerHeightPct, 4)}%`,
    `--handle-f-top:${round(layout.handleFreezerTopPct, 4)}%`,
    `--handle-f-h:${round(layout.handleFreezerHeightPct, 4)}%`,
    `--handle-m-top:${round(layout.handleMainTopPct, 4)}%`,
    `--handle-m-h:${round(layout.handleMainHeightPct, 4)}%`,
  ].join(';');
}

/* ------------------------------ Countdown ------------------------------ */

export function countdownMarkup(remainingMs) {
  const parts = formatRemaining(Math.max(0, remainingMs));
  const done = remainingMs <= 0;
  return `
    <div class="countdown ${done ? 'is-open' : ''}" data-countdown role="timer" aria-live="off" aria-label="${
      done ? 'Sealed notes are unlocked.' : 'Countdown to the midnight unlock.'
    }">
      <div class="cd-grid" aria-hidden="true">
        <span class="cd-group"><span class="cd-num" data-cd="days">${parts.days}</span><span class="cd-cap">days</span></span>
        <span class="cd-colon">:</span>
        <span class="cd-group"><span class="cd-num" data-cd="hours">${parts.hours}</span><span class="cd-cap">hrs</span></span>
        <span class="cd-colon">:</span>
        <span class="cd-group"><span class="cd-num" data-cd="minutes">${parts.minutes}</span><span class="cd-cap">min</span></span>
        <span class="cd-colon">:</span>
        <span class="cd-group"><span class="cd-num" data-cd="seconds">${parts.seconds}</span><span class="cd-cap">sec</span></span>
      </div>
      <div class="cd-open" aria-hidden="true">
        <span class="cd-open-word">UNLOCKED!</span>
        <span class="cd-open-sub">the secrets are out</span>
      </div>
    </div>`;
}

/**
 * Update every countdown display inside `scope`.
 * `remainingMs` is clamped at zero; zero flips the LED panel to its open state.
 */
export function setCountdownDisplay(scope, remainingMs) {
  if (!scope) return;
  const safe = Math.max(0, Number(remainingMs) || 0);
  const parts = formatRemaining(safe);
  const done = safe <= 0;
  scope.querySelectorAll('[data-countdown]').forEach((el) => {
    el.classList.toggle('is-open', done);
    el.querySelectorAll('[data-cd]').forEach((node) => {
      const key = node.dataset.cd;
      const next = parts[key] ?? '00';
      if (node.textContent !== next) node.textContent = next;
    });
    el.setAttribute(
      'aria-label',
      done
        ? 'Countdown finished. Sealed notes are now unlocked.'
        : `Sealed notes unlock in ${Number(parts.days)} days, ${Number(parts.hours)} hours, ${Number(parts.minutes)} minutes, ${Number(parts.seconds)} seconds.`,
    );
  });
  scope.querySelectorAll('[data-unlock-label]').forEach((node) => {
    const next = done ? 'FRIEND NOTES ARE OPEN' : 'FRIEND NOTES UNLOCK IN';
    if (node.textContent !== next) node.textContent = next;
  });
  scope.querySelectorAll('[data-unlock-icon]').forEach((node) => {
    node.dataset.state = done ? 'open' : 'locked';
  });
}

/* ------------------------------- Magnets ------------------------------- */

export function buildMagnetsHTML(magnets, { editable = false } = {}) {
  const list = Array.isArray(magnets) ? magnets : [];
  return list
    .map((m, index) => {
      if (!m || !MAGNET_TYPES.includes(m.type)) return '';
      const meta = MAGNETS.find((entry) => entry.type === m.type);
      const x = clamp(Number(m.x) || 0, 0, 100);
      const y = clamp(Number(m.y) || 0, 0, 100);
      const rot = round((hash01(`${m.type}:${index}`) * 2 - 1) * 9, 1);
      return `
        <div class="magnet ${editable ? 'is-editable' : ''}" data-magnet-index="${index}" style="--mx:${round(x, 2)};--my:${round(y, 2)};--mrot:${rot}deg" title="${editable ? 'Drag to move' : escapeHtml(meta?.name ?? 'Magnet')}">
          <img src="/magnets/${m.type}.svg" alt="" draggable="false" />
          ${
            editable
              ? `<button type="button" class="magnet-remove" data-magnet-remove="${index}" aria-label="Remove ${escapeHtml(meta?.name ?? 'magnet')}">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>
                </button>`
              : ''
          }
        </div>`;
    })
    .join('');
}

/* -------------------------------- Notes -------------------------------- */

function noteAriaLabel(note, locked) {
  if (locked) return `Sealed note from ${note.author_name}. Unlocks January 1st, 2027.`;
  return `Resolution from ${note.author_name}: ${note.body}`;
}

function buildNotePaper(note, locked) {
  const author = escapeHtml(note.author_name || 'Someone');
  if (locked) {
    return `
      <span class="note-paper">
        <span class="note-tape" aria-hidden="true"></span>
        <span class="sealed-body" aria-hidden="true">
          <span class="sealed-lock">${icon('lock')}</span>
          <span class="sealed-word">Sealed</span>
          <span class="sealed-lines"><i></i><i></i><i></i></span>
        </span>
        <span class="note-footer">
          <span class="note-author">${author}</span>
        </span>
      </span>`;
  }
  return `
    <span class="note-paper">
      <span class="note-tape" aria-hidden="true"></span>
      <span class="note-body">${escapeHtml(note.body ?? '')}</span>
      <span class="note-footer">
        <span class="note-author">${author}</span>
      </span>
    </span>`;
}

export function noteTextSize(body) {
  const length = Array.from(body).length;
  if (length <= 24 && body.split('\n').length <= 2) return 'is-short';
  if (length > 150) return 'is-xlong';
  return length > 85 ? 'is-long' : '';
}

export function buildNoteCardHTML(note, index, { interactive = true } = {}) {
  const locked = isNoteLocked(note);
  const body = String(note.body ?? '');
  const pos = notePosition(note, index);
  const rotation = clamp(Number(note.rotation) || 0, -6, 6);
  const lengthClass = noteTextSize(body);
  const classes = [
    'note',
    locked ? 'is-sealed' : 'is-unlocked',
    note.is_self ? 'is-self' : 'is-guest',
    lengthClass,
    interactive ? 'is-interactive' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const tag = interactive ? 'button' : 'div';
  const attrs = interactive ? `type="button" aria-label="${escapeHtml(noteAriaLabel(note, locked))}"` : 'aria-hidden="true"';
  const style = `--nx:${round(pos.x_pct, 2)}%;--ny:${round(pos.y_pct, 2)}%;--rot:${round(rotation, 1)}deg;--note-bg:${safeNoteColor(note.note_color)}`;
  return `
    <${tag} class="${classes}" data-note-id="${escapeHtml(note.id ?? '')}" data-note-index="${index}" style="${style}" ${attrs}>
      ${buildNotePaper(note, locked)}
      ${locked && interactive ? '<span class="note-tooltip" role="status">Unlocks Jan 1st!</span>' : ''}
    </${tag}>`;
}

/* ------------------------------- Fridge -------------------------------- */

export function buildFridgeHTML(profile, notes, options = {}) {
  const {
    preview = false,
    interactive = !preview,
    decorating = false,
    emptyMessage = '',
    emptyAction = false,
    remainingMs: remainingOverride,
  } = options;

  const safeProfile = {
    display_name: 'Someone',
    unlock_at: new Date().toISOString(),
    timezone: 'Asia/Kolkata',
    fridge_color: 'mint-pastel',
    backdrop_theme: 'snowy-night',
    magnets: [],
    ...profile,
  };
  const sorted = sortNotes(notes ?? []);
  const layout = computeNoteLayout(sorted.length);
  const magnets = Array.isArray(safeProfile.magnets) ? safeProfile.magnets : [];
  const unlockMs = new Date(safeProfile.unlock_at).getTime();
  const remaining =
    remainingOverride !== undefined ? remainingOverride : Math.max(0, (Number.isFinite(unlockMs) ? unlockMs : 0) - Date.now());
  const done = remaining <= 0;
  const unlockLabel = done ? 'FRIEND NOTES ARE OPEN' : 'FRIEND NOTES UNLOCK IN';
  const empty = emptyAction
    ? `<div class="fridge-empty fridge-empty--claim">
         <button type="button" class="claim-note" data-action="claim-fridge">
           <span class="claim-note-title">Claim this fridge</span>
           <span class="claim-note-detail">Pin your first resolution ${icon('arrow')}</span>
         </button>
       </div>`
    :
    !preview && sorted.length === 0
      ? `<div class="fridge-empty">
           <span class="fridge-empty-script">So much cold space…</span>
           <span class="fridge-empty-note">${escapeHtml(emptyMessage || 'No notes yet. Pin the first one!')}</span>
         </div>`
      : '';

  const style = `${paletteVars(safeProfile.fridge_color)};${fridgeGeometryVars(layout)}`;

  return `
    <div class="fridge-wrap ${preview ? 'fridge-wrap--preview' : ''}">
      <div class="fridge ${decorating ? 'is-decorating' : ''}" data-fridge data-fridge-color="${escapeHtml(getFridgePalette(safeProfile.fridge_color).id)}" style="${style}">
        <div class="fridge-door fridge-freezer" aria-hidden="true"></div>
        <div class="fridge-door fridge-main" aria-hidden="true"><span class="fridge-vents"></span></div>
        <div class="fridge-seam" aria-hidden="true"></div>
        <button type="button" class="fridge-handle fridge-handle--freezer" data-action="toggle-freezer" aria-label="Open friends and fridge codes" aria-expanded="false"></button>
        <div class="fridge-handle fridge-handle--main" aria-hidden="true"></div>

        <section class="freezer-panel" aria-label="Friends’ fridges" tabindex="-1" inert>
          <div class="freezer-panel-heading">Friends’ fridges</div>
          <div class="freezer-friends" data-fridge-friends></div>
          <form class="freezer-join" data-join-form novalidate>
            <label class="sr-only" for="join-code">Enter a fridge code</label>
            <input id="join-code" name="code" type="text" maxlength="24" autocapitalize="none" autocomplete="off" spellcheck="false" aria-describedby="join-error" placeholder="Enter a fridge code" required />
            <button class="btn btn-primary btn-small" type="submit">Open</button>
            <p class="form-error" id="join-error" role="alert" hidden></p>
          </form>
        </section>

        <div class="freezer-content">
          <div class="unlock-card">
            <div class="unlock-eyebrow" data-unlock-icon data-state="${done ? 'open' : 'locked'}">
              ${done ? icon('unlock') : icon('lock')}
              <span data-unlock-label>${unlockLabel}</span>
            </div>
            ${countdownMarkup(remaining)}
            <div class="unlock-date">${escapeHtml(formatUnlockLabel(safeProfile.unlock_at, safeProfile.timezone))}</div>
          </div>
        </div>

        <div class="notes-layer" role="${preview ? 'presentation' : 'group'}" aria-label="Notes pinned to this fridge">
          ${sorted.map((note, index) => buildNoteCardHTML(note, index, { interactive: interactive && !decorating })).join('')}
          ${empty}
        </div>

        <div class="magnets-layer" data-magnets>${buildMagnetsHTML(magnets, { editable: decorating })}</div>
      </div>
    </div>`;
}

/* ----------------------------- Interactions ---------------------------- */

const shakeTimers = new WeakMap();

export function shakeSealedNote(noteEl) {
  if (!noteEl) return;
  const existing = shakeTimers.get(noteEl);
  if (existing) clearTimeout(existing);
  noteEl.classList.remove('is-shaking');
  // Force a reflow so the animation restarts on rapid clicks.
  void noteEl.offsetWidth;
  noteEl.classList.add('is-shaking');
  const timer = setTimeout(() => {
    noteEl.classList.remove('is-shaking');
    shakeTimers.delete(noteEl);
  }, 1800);
  shakeTimers.set(noteEl, timer);
}

export function mountFridge(container, { notes = [], onOpenNote, onSealedClick } = {}) {
  if (!container) return;
  const list = Array.isArray(notes) ? notes : [];
  container.querySelectorAll('.note.is-interactive').forEach((el) => {
    if (el.dataset.bound === '1') return;
    el.dataset.bound = '1';
    const note = list.find((n) => String(n.id) === String(el.dataset.noteId));
    if (!note) return;
    el.addEventListener('click', (event) => {
      if (isNoteLocked(note)) {
        event.preventDefault();
        event.stopPropagation();
        shakeSealedNote(el);
        onSealedClick?.(note, el);
        return;
      }
      onOpenNote?.(note, el);
    });
  });
}

export function previewRemainingFor(profile) {
  const target = new Date(profile?.unlock_at ?? 0).getTime();
  return Number.isFinite(target) ? Math.max(0, target - Date.now()) : 0;
}
