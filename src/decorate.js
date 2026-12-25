import {
  BACKDROPS,
  FRIDGE_COLORS,
  MAGNETS,
  MAX_MAGNETS,
} from './constants.js';
import { applyFridgePalette, buildMagnetsHTML } from './fridge.js';
import { pickMagnetPosition } from './layout.js';
import { clamp, escapeHtml, round } from './utils.js';

function trayHTML(draft) {
  return `
    <div class="decor-tray" role="region" aria-label="Decorate your fridge">
      <div class="decor-head">
        <div class="decor-title">
          <p class="eyebrow">DECORATE MODE</p>
          <h2>Make it yours</h2>
          <p class="decor-sub">Drag magnets right on the fridge. Everything else is one click.</p>
        </div>
        <div class="decor-actions">
          <button type="button" class="btn btn-ghost btn-small" data-decor-cancel>Cancel</button>
          <button type="button" class="btn btn-primary btn-small" data-decor-save>Done</button>
        </div>
      </div>
      <div class="decor-sections">
        <section class="decor-section">
          <h3>Backdrop</h3>
          <div class="decor-backdrops">
            ${BACKDROPS.map(
              (b) => `
              <button type="button" class="decor-backdrop ${draft.backdrop_theme === b.id ? 'is-active' : ''}" data-decor-backdrop="${b.id}" aria-pressed="${draft.backdrop_theme === b.id}">
                <img src="${b.file}" alt="" draggable="false" />
                <span>${escapeHtml(b.name)}</span>
              </button>`,
            ).join('')}
          </div>
        </section>

        <section class="decor-section">
          <h3>Fridge colour</h3>
          <div class="decor-colors">
            ${FRIDGE_COLORS.map(
              (c) => `
              <button type="button" class="decor-color ${draft.fridge_color === c.id ? 'is-active' : ''}" data-decor-color="${c.id}" aria-pressed="${draft.fridge_color === c.id}" title="${escapeHtml(c.name)}">
                <span class="decor-color-dot" style="--swatch-light:${c.light};--swatch-base:${c.base};--swatch-dark:${c.dark}"></span>
                <span>${escapeHtml(c.name)}</span>
              </button>`,
            ).join('')}
          </div>
        </section>

        <section class="decor-section decor-section--magnets">
          <h3>Magnets <span class="decor-count" data-magnet-count></span></h3>
          <div class="decor-magnets">
            ${MAGNETS.map(
              (m) => `
              <button type="button" class="decor-magnet" data-add-magnet="${m.type}" title="Add ${escapeHtml(m.name)}" aria-label="Add ${escapeHtml(m.name)} magnet">
                <img src="/magnets/${m.type}.svg" alt="" draggable="false" />
                <span>${escapeHtml(m.name)}</span>
              </button>`,
            ).join('')}
          </div>
          <p class="decor-tip">Click a magnet to pin it · drag it on the fridge to move · tap its × to remove.</p>
        </section>
      </div>
    </div>`;
}

/**
 * Wire up decoration mode. `draft` is mutated in place while editing.
 * onSave(draft) should persist and re-render; throw on failure.
 */
export function openDecorator({ root, fridgeEl, profile, draft, onPreviewBackdrop, onSave, onCancel, toast }) {
  let saving = false;
  let destroyed = false;
  let activeDragCleanup = null;

  root.innerHTML = trayHTML(draft);
  const tray = root.querySelector('.decor-tray');

  const magnetsLayer = () => fridgeEl.querySelector('[data-magnets]');

  function updateCounts() {
    const count = draft.magnets.length;
    tray.querySelectorAll('[data-magnet-count]').forEach((el) => {
      el.textContent = `${count} / ${MAX_MAGNETS}`;
    });
    const atLimit = count >= MAX_MAGNETS;
    tray.querySelectorAll('[data-add-magnet]').forEach((btn) => {
      btn.disabled = atLimit;
    });
  }

  function syncTray() {
    tray.querySelectorAll('[data-decor-backdrop]').forEach((btn) => {
      const active = btn.dataset.decorBackdrop === draft.backdrop_theme;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    tray.querySelectorAll('[data-decor-color]').forEach((btn) => {
      const active = btn.dataset.decorColor === draft.fridge_color;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    updateCounts();
  }

  function persistMagnet(m, index, el) {
    const c = clamp(Number(m.x) || 0, 0, 100);
    const cy = clamp(Number(m.y) || 0, 0, 100);
    draft.magnets[index].x = round(c, 2);
    draft.magnets[index].y = round(cy, 2);
    el.style.setProperty('--mx', String(round(c, 2)));
    el.style.setProperty('--my', String(round(cy, 2)));
  }

  function attachDrag(el, index) {
    el.addEventListener('pointerdown', (event) => {
      if (saving) return;
      if (event.button !== undefined && event.button !== 0) return;
      if (event.target.closest?.('[data-magnet-remove]')) return;
      event.preventDefault();
      activeDragCleanup?.();
      const rect = fridgeEl.getBoundingClientRect();
      const mRect = el.getBoundingClientRect();
      const grabX = (event.clientX - mRect.left) / Math.max(1, mRect.width);
      const grabY = (event.clientY - mRect.top) / Math.max(1, mRect.height);
      const widthPct = (el.offsetWidth / rect.width) * 100;
      const heightPct = (el.offsetHeight / rect.height) * 100;
      let moved = false;

      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // pointer capture is a nice-to-have
      }
      el.classList.add('is-dragging');

      const onMove = (ev) => {
        if (ev.pointerId !== event.pointerId) return;
        moved = true;
        const nx = ((ev.clientX - rect.left - grabX * el.offsetWidth) / rect.width) * 100;
        const ny = ((ev.clientY - rect.top - grabY * el.offsetHeight) / rect.height) * 100;
        persistMagnet(
          { x: clamp(nx, 0, Math.max(0, 100 - widthPct)), y: clamp(ny, 0, Math.max(0, 100 - heightPct)) },
          index,
          el,
        );
      };
      const finish = (ev) => {
        if (ev && ev.pointerId !== undefined && ev.pointerId !== event.pointerId) return;
        el.classList.remove('is-dragging');
        try {
          if (el.hasPointerCapture?.(event.pointerId)) el.releasePointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', finish);
        el.removeEventListener('pointercancel', finish);
        el.removeEventListener('lostpointercapture', finish);
        if (activeDragCleanup === cleanup) activeDragCleanup = null;
        void moved;
      };
      const cleanup = () => finish();
      activeDragCleanup = cleanup;
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', finish);
      el.addEventListener('lostpointercapture', finish);
    });
  }

  function refreshMagnets() {
    if (destroyed) return;
    activeDragCleanup?.();
    const layer = magnetsLayer();
    if (!layer) return;
    layer.innerHTML = buildMagnetsHTML(draft.magnets, { editable: true });
    layer.querySelectorAll('.magnet.is-editable').forEach((el) => {
      const index = Number(el.dataset.magnetIndex);
      attachDrag(el, index);
    });
    layer.querySelectorAll('[data-magnet-remove]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (saving) return;
        const removeIndex = Number(btn.dataset.magnetRemove);
        if (Number.isInteger(removeIndex)) {
          draft.magnets.splice(removeIndex, 1);
          refreshMagnets();
        }
      });
    });
    updateCounts();
  }

  function addMagnet(type) {
    if (saving) return;
    if (draft.magnets.length >= MAX_MAGNETS) {
      toast?.(`That’s the magnet limit (${MAX_MAGNETS}). Remove one first.`, 'info');
      return;
    }
    const pos = pickMagnetPosition(draft.magnets, type, draft.magnets.length);
    draft.magnets.push({ type, x: pos.x, y: pos.y });
    refreshMagnets();
    const layer = magnetsLayer();
    const newest = layer?.querySelector(`.magnet[data-magnet-index="${draft.magnets.length - 1}"]`);
    newest?.classList.add('is-dropped');
    setTimeout(() => newest?.classList.remove('is-dropped'), 500);
  }

  const onClick = (event) => {
    if (saving) return;
    const backdropBtn = event.target.closest('[data-decor-backdrop]');
    if (backdropBtn) {
      draft.backdrop_theme = backdropBtn.dataset.decorBackdrop;
      onPreviewBackdrop?.(draft.backdrop_theme);
      syncTray();
      return;
    }
    const colorBtn = event.target.closest('[data-decor-color]');
    if (colorBtn) {
      draft.fridge_color = colorBtn.dataset.decorColor;
      applyFridgePalette(fridgeEl, draft.fridge_color);
      syncTray();
      return;
    }
    const addBtn = event.target.closest('[data-add-magnet]');
    if (addBtn) {
      addMagnet(addBtn.dataset.addMagnet);
      return;
    }
    if (event.target.closest('[data-decor-cancel]')) {
      onCancel?.();
      return;
    }
    const saveBtn = event.target.closest('[data-decor-save]');
    if (saveBtn) {
      saving = true;
      const original = saveBtn.innerHTML;
      saveBtn.disabled = true;
      saveBtn.innerHTML = '<span class="btn-spinner" aria-hidden="true"></span><span>Saving…</span>';
      tray.querySelector('[data-decor-cancel]')?.setAttribute('disabled', '');
      Promise.resolve()
        .then(() => onSave?.(draft))
        .catch(() => {
          saving = false;
          saveBtn.disabled = false;
          saveBtn.innerHTML = original;
          tray.querySelector('[data-decor-cancel]')?.removeAttribute('disabled');
        });
    }
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && !saving && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      onCancel?.();
    }
  };

  tray.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  refreshMagnets();
  syncTray();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      activeDragCleanup?.();
      tray.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
      root.innerHTML = '';
    },
  };
}
