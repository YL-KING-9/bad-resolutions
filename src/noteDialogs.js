import {
  AUTHOR_MAX,
  NOTE_COLORS,
  NOTE_COLOR_VALUES,
  NOTE_BODY_MAX,
} from './constants.js';
import { api } from './api.js';
import { computeNoteCoordinates } from './layout.js';
import { noteTextSize, safeNoteColor } from './fridge.js';
import {
  escapeHtml,
  formatNoteDate,
  formatUnlockLabel,
  initialsOf,
  prefersReducedMotion,
  randomId,
  round,
} from './utils.js';
import { icon, openModal, setButtonLoading, setFormError } from './ui.js';

const emojis = [
  ['😊', 'Smile'], ['😂', 'Laugh'], ['❤️', 'Heart'], ['✨', 'Sparkles'],
  ['🎉', 'Party'], ['💪', 'Strong'], ['🌱', 'Sprout'], ['⭐', 'Star'],
];
const noteSizes = ['is-short', 'is-long', 'is-xlong'];

function firstNameOf(displayName) {
  return String(displayName ?? '').trim().split(/\s+/)[0] || 'friend';
}

function colorButtonsHTML(selected) {
  return NOTE_COLORS.map(
    (c) => `
      <button type="button" class="color-swatch ${c.value === selected ? 'is-selected' : ''}" data-note-color="${c.value}" style="--swatch:${c.value}" aria-label="${escapeHtml(c.name)}" aria-pressed="${c.value === selected}" title="${escapeHtml(c.name)}">
        <span class="color-swatch-tick" aria-hidden="true">${icon('check')}</span>
      </button>`,
  ).join('');
}

/* ------------------------------ Note composer --------------------------- */

export function openNoteComposer({ mode = 'secret', note = null, profile, notes = [], defaultAuthor = '', onSaved } = {}) {
  const isEdit = mode === 'edit';
  const kind = isEdit ? 'self' : mode; // 'secret' | 'self'
  const isSecret = kind === 'secret';
  const firstName = firstNameOf(profile.display_name);
  const initialColor = isEdit
    ? safeNoteColor(note?.note_color)
    : isSecret
      ? NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)].value
      : NOTE_COLORS[0].value;
  const initialBody = isEdit ? String(note?.body ?? '') : '';
  const initialAuthor = String(isEdit ? note?.author_name ?? profile.display_name :
    isSecret ? defaultAuthor : profile.display_name).slice(0, AUTHOR_MAX);
  const anonymous = isEdit && initialAuthor === 'Anonymous';

  const copy = isEdit
    ? {
        title: 'Polish your promise',
        lede: 'Only you can edit public resolutions on your own fridge. Friends’ sealed notes stay untouched — forever.',
        submit: 'Save changes',
        submitIcon: 'check',
        previewCap: 'This is how your promise will look on the fridge.',
      }
    : isSecret
      ? {
          title: `Leave a secret for ${firstName}`,
          lede: `It stays hidden from everyone — even ${firstName} — until ${formatUnlockLabel(profile.unlock_at, profile.timezone)}.`,
          submit: 'Seal & pin it',
          submitIcon: 'lock',
          previewCap: 'Only you can see this preview. Friends will see a sealed note.',
        }
      : {
          title: 'Pin a resolution',
          lede: 'This one goes straight onto the front of your fridge for everyone to read right away.',
          submit: 'Pin it publicly',
          submitIcon: 'plus',
          previewCap: 'This is how your promise will look on the fridge.',
        };

  const modal = openModal({
    className: 'modal-composer',
    cardClass: 'dialog-card dialog-card--composer',
    labelledBy: 'nc-title',
    dismissible: true,
    html: `
      <div class="dialog-head">
        <div>
          <h2 id="nc-title">${escapeHtml(copy.title)}</h2>
        </div>
        <button type="button" class="icon-btn dialog-close" data-modal-close aria-label="Close">${icon('close')}</button>
      </div>
      <p class="dialog-lede">${escapeHtml(copy.lede)}</p>
      <form class="dialog-form composer-form" id="nc-form" novalidate>
        <div class="composer-grid">
          <div class="composer-fields">
            <div class="field">
              <label for="nc-author">Name or alias</label>
              <input id="nc-author" type="text" maxlength="${AUTHOR_MAX}" autocomplete="nickname"
                value="${escapeHtml(anonymous ? '' : initialAuthor)}" ${anonymous ? 'disabled' : ''} />
              <label class="anonymous-option"><input id="nc-anonymous" type="checkbox" ${anonymous ? 'checked' : ''} /> Post anonymously</label>
            </div>
            <div class="field">
              <div class="label-row">
                <label for="nc-body">Your resolution</label>
                <span class="char-count" data-char-count>0 / ${NOTE_BODY_MAX}</span>
              </div>
              <textarea id="nc-body" rows="4" maxlength="${NOTE_BODY_MAX}" placeholder="${
                isSecret ? 'Something you’d only admit to a fridge…' : 'e.g. Run my first 10K without walking the last kilometre.'
              }" autofocus>${escapeHtml(initialBody)}</textarea>
              <details class="emoji-picker">
                <summary>Add emoji</summary>
                <div class="emoji-grid">${emojis.map(([emoji, label]) =>
                  `<button type="button" data-emoji="${emoji}" aria-label="Insert ${label}">${emoji}</button>`).join('')}</div>
              </details>
            </div>
            <div class="field">
              <span class="field-label" id="nc-color-label">Sticky-note colour</span>
              <div class="color-swatches" role="group" aria-labelledby="nc-color-label">${colorButtonsHTML(initialColor)}</div>
            </div>
            <p class="form-error" id="nc-error" role="alert" hidden></p>
            <button type="submit" class="btn btn-primary btn-wide" id="nc-submit">${icon(copy.submitIcon)} ${escapeHtml(copy.submit)}</button>
            <p class="form-fineprint">${
              isSecret
                ? 'Friends only see the note’s colour, position and your alias until the countdown hits zero.'
                : isEdit
                  ? 'Need it gone? For now you can rewrite it as many times as you like — consider it character development.'
                  : 'Public promises can be edited any time from your own fridge.'
            }</p>
          </div>
          <aside class="composer-preview" aria-label="Live note preview">
            <div class="note-preview" data-preview style="--note-bg:${initialColor};--rot:-2.5deg">
              <span class="note-preview-paper">
                <span class="note-tape" aria-hidden="true"></span>
                <span class="note-preview-body" data-pv-body></span>
                <span class="note-preview-footer">
                  <span class="note-preview-author" data-pv-author></span>
                  <span class="note-status ${isSecret ? 'sealed-chip' : 'public-chip'}">${isSecret ? `${icon('lock')} sealed` : 'public'}</span>
                </span>
              </span>
            </div>
            <p class="composer-preview-cap">${escapeHtml(copy.previewCap)}</p>
          </aside>
        </div>
      </form>`,
    onMount({ card, close }) {
      const form = card.querySelector('#nc-form');
      const authorInput = card.querySelector('#nc-author');
      const anonymousInput = card.querySelector('#nc-anonymous');
      const bodyInput = card.querySelector('#nc-body');
      const counter = card.querySelector('[data-char-count]');
      const errorEl = card.querySelector('#nc-error');
      const submit = card.querySelector('#nc-submit');
      const preview = card.querySelector('[data-preview]');
      const pvBody = card.querySelector('[data-pv-body]');
      const pvAuthor = card.querySelector('[data-pv-author]');
      let selectedColor = initialColor;

      const effectiveAuthor = () => anonymousInput.checked ? 'Anonymous' : authorInput.value.trim();

      function updatePreview() {
        const body = bodyInput.value.trim();
        const author = effectiveAuthor();
        preview.style.setProperty('--note-bg', selectedColor);
        pvBody.textContent = body || (isSecret ? 'Your secret appears here…' : 'Your next big promise appears here…');
        pvBody.classList.toggle('is-placeholder', !body);
        pvAuthor.textContent = author ? `— ${author}` : '— your name';
        pvAuthor.classList.toggle('is-placeholder', !author);
        const length = bodyInput.value.length;
        counter.textContent = `${length} / ${NOTE_BODY_MAX}`;
        counter.classList.toggle('is-near', length >= NOTE_BODY_MAX - 30);
        const size = body ? noteTextSize(body) : '';
        for (const name of noteSizes) preview.classList.toggle(name, size === name);
      }

      card.querySelectorAll('[data-note-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedColor = btn.dataset.noteColor;
          card.querySelectorAll('[data-note-color]').forEach((other) => {
            const active = other === btn;
            other.classList.toggle('is-selected', active);
            other.setAttribute('aria-pressed', String(active));
          });
          updatePreview();
        });
      });
      bodyInput.addEventListener('input', updatePreview);
      authorInput.addEventListener('input', updatePreview);
      anonymousInput.addEventListener('change', () => {
        authorInput.disabled = anonymousInput.checked;
        updatePreview();
      });
      card.querySelector('.emoji-grid').addEventListener('click', (event) => {
        const button = event.target.closest('[data-emoji]');
        if (!button) return;
        const { selectionStart: start, selectionEnd: end, value } = bodyInput;
        const emoji = button.dataset.emoji;
        if (value.length - (end - start) + emoji.length > NOTE_BODY_MAX) {
          setFormError(errorEl, `Keep your resolution within ${NOTE_BODY_MAX} characters.`);
          return;
        }
        setFormError(errorEl, '');
        bodyInput.setRangeText(emoji, start, end, 'end');
        button.closest('details').open = false;
        bodyInput.focus();
        updatePreview();
      });
      updatePreview();

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFormError(errorEl, '');
        const body = bodyInput.value.trim();
        const author = effectiveAuthor();
        if (!body) {
          setFormError(errorEl, isSecret ? 'Write the secret you want to seal first.' : 'Write your resolution first — even a small one counts.');
          bodyInput.focus();
          return;
        }
        if (body.length > NOTE_BODY_MAX) {
          setFormError(errorEl, `Keep it under ${NOTE_BODY_MAX} characters.`);
          bodyInput.focus();
          return;
        }
        if (!author || author.length > AUTHOR_MAX) {
          setFormError(errorEl, 'Add a name or alias between 1 and 40 characters.');
          authorInput.focus();
          return;
        }
        if (!NOTE_COLOR_VALUES.includes(selectedColor)) {
          setFormError(errorEl, 'Pick one of the sticky-note colours.');
          return;
        }

        setButtonLoading(submit, true, isEdit ? 'Saving…' : isSecret ? 'Sealing…' : 'Pinning…');
        try {
          if (isEdit) {
            const patch = {
              author_name: author,
              body,
              note_color: selectedColor,
              rotation: Number(note?.rotation) || 0,
              x_pct: Number(note?.x_pct) || 0,
              y_pct: Number(note?.y_pct) || 0,
            };
            await api.updateResolution(note.id, patch);
            close('saved');
            onSaved?.({ type: 'edit', note, patch });
            return;
          }
          const seed = randomId();
          const coords = computeNoteCoordinates(notes.length, seed);
          const payload = {
            recipient_id: profile.id,
            author_name: author,
            body,
            is_self: !isSecret,
            note_color: selectedColor,
            rotation: coords.rotation,
            x_pct: coords.x_pct,
            y_pct: coords.y_pct,
          };
          await api.addResolution(payload);
          close('saved');
          onSaved?.({ type: kind, note: payload });
        } catch (error) {
          setButtonLoading(submit, false);
          setFormError(errorEl, error?.message || 'We couldn’t pin that note. Please try again.');
        }
      });
    },
  });

  return modal;
}

/* ------------------------------ Note viewer ----------------------------- */

export function openNoteViewer({ note, sourceEl, profile, isOwner = false, onEdit } = {}) {
  if (!note || note.body == null) return null;
  const locked = note.is_locked === true || note.body == null;
  if (locked) return null;

  const canEdit = Boolean(isOwner && note.is_self === true);
  const bg = safeNoteColor(note.note_color);
  const rotation = Math.max(-4, Math.min(4, Number(note.rotation) || 0));
  const author = String(note.author_name || 'Someone');
  const dateLabel = formatNoteDate(note.created_at, profile.timezone);
  const badge = note.is_self ? 'Public promise' : 'Newly unsealed';
  const subtitle = note.is_self
    ? `${escapeHtml(profile.display_name)}’s public promise${dateLabel ? ` · pinned ${escapeHtml(dateLabel)}` : ''}`
    : `For ${escapeHtml(profile.display_name)}${dateLabel ? ` · sealed ${escapeHtml(dateLabel)}` : ''}`;

  let closing = false;
  let requestAnimatedClose = null;

  const modal = openModal({
    className: 'modal-zoom',
    cardClass: 'modal-card--bare',
    ariaLabel: `Resolution from ${author}`,
    dismissible: true,
    html: `
      <div class="zoom-note ${noteTextSize(note.body)}" data-zoom-card style="--note-bg:${bg};--rot:${round(rotation, 1)}deg">
        <span class="note-tape note-tape--zoom" aria-hidden="true"></span>
        <div class="zoom-head">
          <span class="zoom-badge">${escapeHtml(badge)}</span>
          <button type="button" class="zoom-close" data-modal-close aria-label="Close note">${icon('close')}</button>
        </div>
        <p class="zoom-body">${escapeHtml(note.body)}</p>
        <div class="zoom-footer">
          <div class="zoom-author">
            <span class="zoom-avatar" aria-hidden="true">${escapeHtml(initialsOf(author))}</span>
            <div class="zoom-author-text">
              <strong>${escapeHtml(author)}</strong>
              <small>${subtitle}</small>
            </div>
          </div>
          ${canEdit ? `<button type="button" class="btn btn-small btn-ink" data-zoom-edit>${icon('edit')} Edit note</button>` : ''}
        </div>
      </div>`,
    onMount({ dialog, card, close }) {
      const zoomEl = card.querySelector('[data-zoom-card]');
      const reduced = prefersReducedMotion();

      const animateOpen = () => {
        if (reduced) return;
        try {
          const from = sourceEl?.isConnected ? sourceEl.getBoundingClientRect() : null;
          const to = zoomEl.getBoundingClientRect();
          if (!from || !to.width || !to.height) return;
          const dx = from.left + from.width / 2 - (to.left + to.width / 2);
          const dy = from.top + from.height / 2 - (to.top + to.height / 2);
          const sx = Math.max(0.18, Math.min(1.2, from.width / to.width));
          const sy = Math.max(0.18, Math.min(1.2, from.height / to.height));
          zoomEl.animate(
            [
              { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(${rotation}deg)`, opacity: 0.55, borderRadius: '10px' },
              { transform: 'translate(0, 0) scale(1, 1) rotate(0deg)', opacity: 1, borderRadius: '24px 30px 24px 8px' },
            ],
            { duration: 400, easing: 'cubic-bezier(.2,.85,.25,1.06)' },
          );
        } catch {
          // The zoom still works without the FLIP animation.
        }
      };
      requestAnimationFrame(animateOpen);

      const editBtn = card.querySelector('[data-zoom-edit]');
      editBtn?.addEventListener('click', () => {
        closing = true;
        close('edit');
      });

      requestAnimatedClose = (proceed) => {
        if (closing) return;
        closing = true;
        if (reduced) {
          proceed();
          return;
        }
        try {
          const to = sourceEl?.isConnected ? sourceEl.getBoundingClientRect() : null;
          const from = zoomEl.getBoundingClientRect();
          if (!to || !from.width) {
            proceed();
            return;
          }
          const dx = to.left + to.width / 2 - (from.left + from.width / 2);
          const dy = to.top + to.height / 2 - (from.top + from.height / 2);
          const sx = Math.max(0.18, Math.min(1.2, to.width / from.width));
          const sy = Math.max(0.18, Math.min(1.2, to.height / from.height));
          let finished = false;
          const done = () => {
            if (finished) return;
            finished = true;
            proceed();
          };
          const anim = zoomEl.animate(
            [
              { transform: 'translate(0, 0) scale(1, 1) rotate(0deg)', opacity: 1 },
              { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(${rotation}deg)`, opacity: 0.15 },
            ],
            { duration: 240, easing: 'cubic-bezier(.4,0,.8,.4)' },
          );
          if (anim?.finished?.then) {
            anim.finished.then(done).catch(done);
            setTimeout(done, 320);
          } else {
            done();
          }
        } catch {
          proceed();
        }
      };
    },
    onRequestClose(proceed) {
      if (requestAnimatedClose) requestAnimatedClose(proceed);
      else proceed();
    },
    onClose(result) {
      if (result === 'edit') onEdit?.(note);
    },
  });

  return modal;
}
