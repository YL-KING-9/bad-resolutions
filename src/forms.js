import {
  DEFAULT_TIMEZONE,
  FAVORITE_TIMEZONES,
  SLUG_REGEX,
} from './constants.js';
import {
  allTimezones,
  computeUnlockISO,
  debounce,
  escapeHtml,
  formatUnlockLabel,
  slugStatusMessage,
  timezoneOptionLabel,
} from './utils.js';

export function timezoneOptionsHTML(current = DEFAULT_TIMEZONE) {
  const tz = current || DEFAULT_TIMEZONE;
  const favs = [...FAVORITE_TIMEZONES];
  if (!favs.includes(tz)) favs.unshift(tz);
  const rest = allTimezones(favs, tz)
    .filter((z) => !favs.includes(z))
    .sort((a, b) => timezoneOptionLabel(a).localeCompare(timezoneOptionLabel(b)));
  const option = (z) =>
    `<option value="${escapeHtml(z)}" ${z === tz ? 'selected' : ''}>${escapeHtml(timezoneOptionLabel(z))}</option>`;
  return `
    <optgroup label="Popular">${favs.map(option).join('')}</optgroup>
    <optgroup label="Every time zone">${rest.map(option).join('')}</optgroup>`;
}

export function unlockPreviewText(timeZone) {
  try {
    const iso = computeUnlockISO(timeZone);
    return `Sealed notes open ${formatUnlockLabel(iso, timeZone)}`;
  } catch {
    return 'Sealed notes open Jan 1, 2027 · 12:00 AM IST';
  }
}

export function normalizeSlugInput(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24);
}

/**
 * Wire a slug input to a status line with debounced availability checks.
 * Returns helpers for programmatic value updates and final validation.
 */
export function createSlugField({
  input,
  statusEl,
  api,
  exceptId = null,
  initialValue = '',
  currentSlug = '',
  labels = {},
  onState,
}) {
  const copy = {
    idle: '3–24 characters: a–z, 0–9, - or _',
    checking: 'Checking if it’s free…',
    free: 'Free! This address is yours.',
    current: 'This is your current fridge address.',
    ...labels,
  };
  let seq = 0;
  let state = { value: '', status: 'idle', message: copy.idle, available: false };
  let touched = false;

  function render() {
    if (!statusEl) return;
    statusEl.classList.remove('is-ok', 'is-bad', 'is-checking');
    if (state.status === 'ok') statusEl.classList.add('is-ok');
    else if (state.status === 'bad') statusEl.classList.add('is-bad');
    else if (state.status === 'checking') statusEl.classList.add('is-checking');
    statusEl.textContent = state.message;
    statusEl.dataset.status = state.status;
    input.setAttribute('aria-invalid', state.status === 'bad' ? 'true' : 'false');
    onState?.({ ...state });
  }

  function setState(status, message, available = false) {
    state = { ...state, status, message, available };
    render();
  }

  async function validate({ immediate = false } = {}) {
    const slug = normalizeSlugInput(input.value);
    if (input.value !== slug) input.value = slug;
    state.value = slug;
    const local = slugStatusMessage(slug);
    if (!local.ok) {
      seq += 1;
      setState(slug ? 'bad' : 'idle', slug ? local.text : copy.idle, false);
      return false;
    }
    if (exceptId && slug === currentSlug) {
      seq += 1;
      setState('ok', copy.current, true);
      return true;
    }
    const mySeq = ++seq;
    void immediate;
    setState('checking', copy.checking, false);
    try {
      const ok = await api.isSlugAvailable(slug, exceptId);
      if (mySeq !== seq || normalizeSlugInput(input.value) !== slug) return false;
      if (ok) {
        setState('ok', copy.free, true);
        return true;
      }
      setState('bad', 'Taken! Try a different spelling.', false);
      return false;
    } catch (error) {
      if (mySeq !== seq) return false;
      setState('bad', error?.message || 'Couldn’t check that address right now.', false);
      return false;
    }
  }

  const debouncedValidate = debounce(() => validate(), 320);

  function onInput() {
    input.value = normalizeSlugInput(input.value);
    state.value = input.value;
    seq += 1;
    debouncedValidate.cancel();
    const slug = input.value;
    if (!slug) {
      setState('idle', copy.idle, false);
      return;
    }
    const local = slugStatusMessage(slug);
    if (!local.ok) {
      setState('bad', local.text, false);
      return;
    }
    setState('checking', copy.checking, false);
    debouncedValidate();
  }

  /** Programmatically set the slug (e.g. auto-suggest) and re-check it. */
  function setValue(value, { validateNow = false } = {}) {
    input.value = normalizeSlugInput(value);
    state.value = input.value;
    if (validateNow) return validate();
    onInput();
    return undefined;
  }

  input.addEventListener('input', onInput);
  if (initialValue) {
    // Initial availability check (no debounce needed on open).
    input.value = normalizeSlugInput(initialValue);
    validate();
  } else {
    setState('idle', copy.idle, false);
  }

  return {
    validate,
    setValue,
    getValue: () => normalizeSlugInput(input.value),
    getState: () => ({ ...state }),
    isValid: () => state.status === 'ok' || (Boolean(exceptId) && normalizeSlugInput(input.value) === currentSlug && SLUG_REGEX.test(input.value)),
    markTouched: () => {
      touched = true;
    },
    wasTouched: () => touched,
    destroy() {
      debouncedValidate.cancel();
      seq += 1;
      input.removeEventListener('input', onInput);
    },
  };
}
