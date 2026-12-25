let modalSeq = 0;

/**
 * Open an accessible native <dialog> modal.
 * Handles backdrop click, Escape, body scroll lock, focus restoration and
 * an optional async close-animation hook via onRequestClose(proceed).
 */
export function openModal({
  html,
  className = '',
  cardClass = '',
  ariaLabel = '',
  labelledBy = '',
  dismissible = true,
  onMount,
  onClose,
  onRequestClose,
}) {
  const root = document.getElementById('modal-root');
  const dialog = document.createElement('dialog');
  modalSeq += 1;
  const fallbackLabelId = `modal-title-${modalSeq}`;
  dialog.className = `modal ${className}`.trim();
  if (ariaLabel) dialog.setAttribute('aria-label', ariaLabel);
  else if (labelledBy) dialog.setAttribute('aria-labelledby', labelledBy);
  dialog.innerHTML = `<div class="modal-card ${cardClass}">${html}</div>`;

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closing = false;
  let removed = false;

  function finish(result) {
    if (removed) return;
    removed = true;
    dialog.remove();
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('modal-open');
    try {
      previousFocus?.focus?.({ preventScroll: true });
    } catch {
      // previous element may be gone after a re-render
    }
    onClose?.(result);
  }

  function close(result) {
    if (!dialog.open) {
      finish(result);
      return;
    }
    try {
      dialog.close(result ?? '');
    } catch {
      finish(result);
    }
  }

  function requestClose() {
    if (closing || !dismissible) return;
    if (onRequestClose) {
      onRequestClose(() => {
        closing = true;
        close();
      });
      return;
    }
    closing = true;
    close();
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    requestClose();
  });
  dialog.addEventListener('click', (event) => {
    // Clicking directly on the dialog element means the backdrop was clicked.
    if (event.target === dialog) requestClose();
  });
  dialog.addEventListener('close', () => finish(dialog.returnValue));
  dialog.addEventListener('click', (event) => {
    const closer = event.target.closest?.('[data-modal-close]');
    if (closer && dialog.contains(closer)) {
      event.preventDefault();
      requestClose();
    }
  });

  root.appendChild(dialog);
  document.body.classList.add('modal-open');
  dialog.showModal();
  if (labelledBy && !dialog.querySelector(`#${CSS.escape(labelledBy)}`)) {
    dialog.setAttribute('aria-label', ariaLabel || 'Dialog');
    dialog.removeAttribute('aria-labelledby');
    void fallbackLabelId;
  }

  const card = dialog.querySelector('.modal-card');
  // Focus an explicit autofocus target once the dialog is painted.
  requestAnimationFrame(() => {
    const preferred = dialog.querySelector('[autofocus]') || dialog.querySelector('input:not([type="hidden"]), textarea, select, button');
    if (preferred && dialog.open) {
      try {
        preferred.focus({ preventScroll: true });
        if (preferred.select && preferred.dataset.selectOnFocus === 'true') preferred.select();
      } catch {
        // ignore focus failures
      }
    }
  });

  onMount?.({ dialog, card, close, requestClose });

  return { dialog, card, close, requestClose };
}

/** Bottom-center toast with optional icon. */
export function showToast(message, tone = 'info', { duration = 4200 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const icons = {
    success: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    error: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 17h.01M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16v-5M12 8h.01"/><circle cx="12" cy="12" r="9"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
  };
  const el = document.createElement('div');
  el.className = `toast toast--${tone}`;
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast-icon">${icons[tone] || icons.info}</span><span class="toast-text"></span>`;
  el.querySelector('.toast-text').textContent = message;
  while (root.children.length >= 3) root.firstElementChild?.remove();
  root.appendChild(el);

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 280);
  };
  const timer = setTimeout(remove, Math.max(1600, duration));
  el.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
  return remove;
}

export function setButtonLoading(button, loading, loadingText = 'One sec…') {
  if (!button) return;
  if (loading) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-loading');
    button.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${loadingText}</span>`;
  } else {
    button.disabled = false;
    button.classList.remove('is-loading');
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

/** Set or clear an inline form error region. */
export function setFormError(el, message = '') {
  if (!el) return;
  if (message) {
    el.textContent = message;
    el.hidden = false;
    el.classList.remove('shake-once');
    // retrigger the shake
    void el.offsetWidth;
    el.classList.add('shake-once');
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

/** Inline SVG sprite for UI icons (kept tiny and stroke-based). */
export function icon(name, cls = '') {
  const paths = {
    share:
      '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.7 6.8-4M8.6 13.3l6.8 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    unlock: '<rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>',
    sparkles:
      '<path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7z"/><path d="M19 15.5 19.8 18l2.2.8-2.2.8-.8 2.4-.8-2.4-2.2-.8 2.2-.8zM5 2.5l.6 1.8L7.5 5l-1.9.7L5 7.5l-.6-1.8L2.5 5l1.9-.7z"/>',
    palette:
      '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2.2-1 2-2.2-.2-1.5.8-2.8 2.4-2.8H18a3.3 3.3 0 0 0 3-3.3C21 7.6 17 3 12 3Z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.2" cy="7.2" r="1"/><circle cx="14.8" cy="7.2" r="1"/>',
    gear:
      '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.7 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.7a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.8 9c.07.3.22.57.44.79.23.22.52.35.83.35H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.03Z"/>',
    soundOn: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    soundOff: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 6 6M22 9l-6 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    snow: '<path d="M12 2v20M4 6l16 12M20 6 4 18M9 4l3 2 3-2M9 20l3-2 3 2M4 10l.6 3.5L8 15M20 10l-.6 3.5L16 15M4 14l3.4-1.5M20 14l-3.4-1.5"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
    fridge:
      '<rect x="6" y="2.5" width="12" height="19" rx="3.2"/><path d="M6 10h12M9 6v2.2M9 13v3.2"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="3"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  };
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
}
