import './style.css';
import {
  BRAND,
  DEFAULT_TIMEZONE,
  MAX_TOTAL_NOTES,
  BACKDROPS,
  SOUND_STORAGE_KEY,
} from './constants.js';
import { api } from './api.js';
import { IS_DEMO } from './firebase.js';
import { setFriendsUser, setupFriends, showVisitedFridge, toggleFreezer } from './friends.js';
import {
  applyFridgePalette,
  getBackdrop,
  mountFridge,
  setCountdownDisplay,
} from './fridge.js';
import { initSnow, launchConfetti } from './particles.js';
import { playSfx, toggleSound } from './sfx.js';
import { createCountdown } from './countdown.js';
import { openDecorator } from './decorate.js';
import { openAuthDialog, openClaimDialog } from './authDialogs.js';
import { openSettingsDialog } from './settingsDialog.js';
import { openNoteComposer, openNoteViewer } from './noteDialogs.js';
import { icon, showToast } from './ui.js';
import {
  computeUnlockISO,
  copyText,
  escapeHtml,
  formatUnlockLabel,
  initialsOf,
  prefersReducedMotion,
} from './utils.js';
import {
  errorViewHTML,
  fridgePageHTML,
  unclaimedFridgeHTML,
  loadingViewHTML,
  notFoundViewHTML,
} from './views.js';

const state = {
  session: null,
  myProfile: null,
  myProfileLoaded: false,
  route: { name: 'root' },
  fridge: null,
  fridgeSlug: null,
  routeToken: 0,
  countdown: null,
  decorating: false,
  decorDraft: null,
  decorator: null,
  celebrated: new Set(),
};

let authChain = Promise.resolve();
let snowController = null;
let confettiCancel = null;
const backdropState = { active: 0, current: 'snowy-night', layers: [] };

function $(id) {
  return document.getElementById(id);
}

function viewEl() {
  return $('view');
}

function firstNameOf(displayName) {
  return String(displayName ?? '').trim().split(/\s+/)[0] || 'friend';
}

function isOwnerOf(profile) {
  return Boolean(state.session && state.myProfile && profile && state.myProfile.id === profile.id);
}

/* ------------------------------- Routing ------------------------------- */

function parseRoute() {
  const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
  if (rawPath === '/') return { name: 'root' };
  const match = rawPath.match(/^\/u\/([^/]+)$/);
  if (!match) return { name: 'notfound' };
  let slug;
  try {
    slug = decodeURIComponent(match[1]);
  } catch {
    slug = match[1];
  }
  return { name: 'fridge', slug: slug.toLowerCase() };
}

async function navigate(path, { replace = false, scrollTop = true } = {}) {
  const method = replace ? 'replaceState' : 'pushState';
  window.history[method]({}, '', path);
  await renderRoute({ scrollTop });
}

/* ------------------------------- Backdrop ------------------------------ */

function initBackdrop() {
  backdropState.layers = [...document.querySelectorAll('[data-backdrop-layer]')];
  for (const b of BACKDROPS) {
    const img = new Image();
    img.src = b.file;
  }
  applyBackdrop('snowy-night', { force: true });
}

function applyBackdrop(themeId, { force = false } = {}) {
  const b = getBackdrop(themeId);
  if (!b) return;
  if (!force && b.id === backdropState.current) return;
  const app = $('app');
  if (app) app.dataset.backdrop = b.id;
  const layers = backdropState.layers;
  if (!layers.length) {
    backdropState.current = b.id;
    return;
  }
  const nextIndex = 1 - backdropState.active;
  const nextLayer = layers[nextIndex];
  const prevLayer = layers[backdropState.active];
  const img = nextLayer?.querySelector('.backdrop-img');
  if (img) img.src = b.file;
  nextLayer?.classList.add('is-active');
  prevLayer?.classList.remove('is-active');
  backdropState.active = nextIndex;
  backdropState.current = b.id;
}

/* --------------------------------- Chrome ------------------------------- */

function userMenuHTML(user, profile) {
  const email = user?.email || 'you@example.com';
  const label = profile ? profile.display_name : 'Account';
  return `
    <div class="user-menu">
      <button type="button" class="avatar-btn" data-action="toggle-user-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu for ${escapeHtml(email)}">
        <span class="avatar-circle" aria-hidden="true">${escapeHtml(initialsOf(label))}</span>
        <span class="avatar-name">${escapeHtml(profile ? firstNameOf(profile.display_name) : 'Account')}</span>
        <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="menu-pop" data-user-menu role="menu" hidden>
        <div class="menu-head">
          <small>${profile ? `@${escapeHtml(profile.slug)}` : 'Signed in'}</small>
          <span>${escapeHtml(email)}</span>
        </div>
        ${
          profile
            ? `<a class="menu-item" href="/u/${encodeURIComponent(profile.slug)}" data-link role="menuitem">${icon('fridge')} My fridge</a>
               <button type="button" class="menu-item" data-action="open-settings" role="menuitem">${icon('gear')} Fridge settings</button>`
            : `<button type="button" class="menu-item" data-action="claim-fridge" role="menuitem">${icon('plus')} Claim your fridge</button>`
        }
        <div class="menu-sep" role="separator"></div>
        <button type="button" class="menu-item menu-item--danger" data-action="sign-out" role="menuitem">${icon('logout')} Sign out</button>
      </div>
    </div>`;
}

function renderTopbar() {
  const topbar = $('topbar');
  if (!topbar) return;
  const soundOn = !document.documentElement.classList.contains('sound-off');
  const mine = $('my-fridge-link');
  mine.hidden = state.route.name === 'root' ||
    (state.route.name === 'fridge' && state.route.slug === state.myProfile?.slug);
  topbar.innerHTML = `
    <button type="button" class="icon-btn topbar-icon" data-action="toggle-sound" aria-label="${soundOn ? 'Mute sounds' : 'Unmute sounds'}" aria-pressed="${!soundOn}" title="${soundOn ? 'Sounds on' : 'Sounds off'}">
      ${soundOn ? icon('soundOn') : icon('soundOff')}
    </button>
    ${state.session ? userMenuHTML(state.session.user, state.myProfile) : `<button type="button" class="btn btn-glass btn-small" data-action="open-auth">Sign in</button>`}`;
}

function updateChrome() {
  renderTopbar();
}

function closeUserMenu() {
  const menu = document.querySelector('[data-user-menu]');
  if (menu) menu.hidden = true;
  document.querySelector('[data-action="toggle-user-menu"]')?.setAttribute('aria-expanded', 'false');
}

function toggleUserMenu() {
  const menu = document.querySelector('[data-user-menu]');
  const btn = document.querySelector('[data-action="toggle-user-menu"]');
  if (!menu) return;
  const willOpen = menu.hidden;
  menu.hidden = !willOpen;
  btn?.setAttribute('aria-expanded', String(willOpen));
}

/* ---------------------------------- Auth -------------------------------- */

function normalizeSession(session) {
  if (!session?.user?.id) return null;
  return {
    access_token: session.access_token || '',
    user: {
      id: session.user.id,
      email: session.user.email || '',
    },
  };
}

function enqueueAuthSync(rawSession, { force = false } = {}) {
  const run = async () => {
    const session = normalizeSession(rawSession);
    const uid = session?.user?.id ?? null;
    const prevUid = state.session?.user?.id ?? null;
    const sameUser = uid === prevUid && (session?.user?.email || '') === (state.session?.user?.email || '');
    if (sameUser && state.myProfileLoaded && !force) {
      return { changed: false, signedIn: false, profile: state.myProfile, session: state.session };
    }
    const profile = session ? await api.getMyProfile() : null;
    state.session = session;
    state.myProfile = profile;
    state.myProfileLoaded = true;
    return {
      changed: force || prevUid !== uid || Boolean(session),
      signedIn: Boolean(uid && prevUid !== uid),
      profile,
      session,
    };
  };
  const next = authChain.then(run, run);
  authChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function discardDecorState() {
  if (state.decorator) {
    try {
      state.decorator.destroy();
    } catch {
      // ignore
    }
    state.decorator = null;
  }
  state.decorating = false;
  state.decorDraft = null;
  const root = $('decor-root');
  if (root) root.innerHTML = '';
  document.body.classList.remove('is-decorating');
}

async function syncSession(rawSession, { source = 'external' } = {}) {
  const res = await enqueueAuthSync(rawSession, { force: source === 'boot' });
  if (!res.changed) return res;

  if (state.decorating) discardDecorState();
  updateChrome();

  void setFriendsUser(state.session?.user.id ?? null);

  await renderRoute({ silent: true });

  if (res.signedIn && !res.profile && source === 'external') {
    openClaimFlow({ welcome: true });
  }
  return res;
}

async function handleAuthEvent(event, rawSession) {
  if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
  try {
    await syncSession(event === 'SIGNED_OUT' ? null : rawSession, { source: 'external' });
  } catch (error) {
    console.error('Auth change failed', error);
    showToast(error?.message || 'We couldn’t refresh your account just now.', 'error');
  }
}

function openClaimFlow({ welcome = false, presetSlug = '' } = {}) {
  if (document.querySelector('dialog.modal-claim')) return;
  if (!state.session) {
    openAuthDialog({ reason: 'claim' });
    return;
  }
  if (state.myProfile) {
    navigate(`/u/${encodeURIComponent(state.myProfile.slug)}`);
    return;
  }
  openClaimDialog({
    session: state.session,
    welcome,
    presetSlug,
    onCreated: handleProfileCreated,
  });
}

async function handleProfileCreated(profile) {
  state.myProfile = profile;
  updateChrome();
  showToast(`Your fridge is live at /u/${profile.slug}!`, 'success', { duration: 5000 });
  playSfx('chime', 0.35);
  await navigate(`/u/${encodeURIComponent(profile.slug)}`, { replace: parseRoute().name === 'root' || parseRoute().name === 'notfound' });
}

async function doSignOut() {
  closeUserMenu();
  try {
    await api.signOut();
    await syncSession(null, { source: 'local' });
    showToast('Signed out. See you at midnight!', 'info');
  } catch (error) {
    showToast(error?.message || 'We couldn’t sign you out. Please try again.', 'error');
  }
}

async function handleProfileUpdated(updated, meta = {}) {
  state.myProfile = updated;
  updateChrome();
  const viewingOwnFridge = state.route.name === 'fridge' && state.fridge?.profile?.id === updated.id;
  showToast(
    meta.slugChanged
      ? `Saved! Your fridge now lives at /u/${updated.slug}.`
      : meta.timezoneChanged
        ? 'Saved! Your unlock time moved with your new timezone.'
        : 'Settings saved.',
    'success',
  );
  if (viewingOwnFridge && meta.slugChanged) {
    await navigate(`/u/${encodeURIComponent(updated.slug)}`, { replace: true });
  } else {
    await renderRoute({ silent: true });
  }
}

async function handleAccountDeleted() {
  closeUserMenu();
  try {
    await syncSession(null, { source: 'local' });
  } catch {
    // account is already gone; return to the game
  }
  if (state.route.name !== 'root') {
    window.history.replaceState({}, '', '/');
    await renderRoute();
  } else {
    await renderRoute({ silent: true });
  }
  showToast('Your fridge has melted away. Account deleted.', 'success', { duration: 5500 });
}

function openSettingsFlow() {
  closeUserMenu();
  if (!state.session) {
    openAuthDialog({});
    return;
  }
  if (!state.myProfile) {
    openClaimFlow({});
    return;
  }
  openSettingsDialog({
    profile: state.myProfile,
    session: state.session,
    onUpdated: handleProfileUpdated,
    onDeleted: handleAccountDeleted,
    onSignOut: doSignOut,
  });
}

/* ------------------------------ Countdown ------------------------------- */

function stopCountdown() {
  state.countdown?.stop?.();
  state.countdown = null;
}

function startCountdown(unlockAt = state.fridge?.profile.unlock_at) {
  stopCountdown();
  const targetMs = Date.parse(unlockAt);
  if (!Number.isFinite(targetMs)) return;
  const slug = state.fridgeSlug;
  const key = `${slug}:${unlockAt}`;
  state.countdown = createCountdown({
    targetMs,
    onTick: ({ remainingMs }) => {
      setCountdownDisplay(viewEl(), remainingMs);
    },
    onUnlock: () => {
      if (slug) handleMidnightUnlock(slug, key);
    },
  });
}

async function handleMidnightUnlock(slug, key) {
  if (state.celebrated.has(key)) return;
  if (state.route.name !== 'fridge' || state.route.slug !== slug || !state.fridge) return;

  try {
    const notes = await api.getResolutions(state.fridge.profile.id, state.fridge.profile.unlock_at);
    if (state.route.name !== 'fridge' || state.route.slug !== slug || !state.fridge) return;
    if (notes.some((note) => note.is_locked)) return;
    state.celebrated.add(key);
    state.fridge = { ...state.fridge, notes };
    paintFridgePage({ decorating: false });
    playSfx('chime', 0.6);
    if (!prefersReducedMotion()) {
      confettiCancel?.();
      confettiCancel = launchConfetti($('confetti-canvas'), { count: 230, duration: 6400 });
    }
    showToast(`Midnight! ${firstNameOf(state.fridge.profile.display_name)}’s sealed notes are open.`, 'success', { duration: 6000 });
  } catch (error) {
    console.error('Midnight refresh failed', error);
    showToast('The timer hit zero, but the fridge didn’t refresh. Give it a reload.', 'error', { duration: 6000 });
  }
}

/* ------------------------------- Rendering ------------------------------ */

async function renderRoute({ silent = false, scrollTop = false } = {}) {
  const route = parseRoute();
  state.route = route;
  const token = ++state.routeToken;

  if (state.decorating) discardDecorState();
  stopCountdown();
  updateChrome();
  showVisitedFridge(null, state.session?.user.id);
  const view = viewEl();

  if (route.name === 'root') {
    if (state.myProfile) {
      window.history.replaceState({}, '', `/u/${encodeURIComponent(state.myProfile.slug)}`);
      return renderRoute({ silent, scrollTop });
    }
    state.fridge = null;
    state.fridgeSlug = null;
    applyBackdrop('snowy-night', { force: true });
    document.title = BRAND;
    view.innerHTML = unclaimedFridgeHTML();
    startCountdown(computeUnlockISO(DEFAULT_TIMEZONE));
    if (scrollTop) window.scrollTo(0, 0);
    return;
  }

  if (route.name === 'notfound') {
    state.fridge = null;
    state.fridgeSlug = null;
    applyBackdrop('snowy-night', { force: true });
    document.title = `Page not found · ? ${BRAND}`;
    view.innerHTML = notFoundViewHTML({ state, isUnknownRoute: true });
    if (scrollTop) window.scrollTo(0, 0);
    return;
  }

  // Fridge route
  const cached = state.fridge && state.fridgeSlug === route.slug ? state.fridge : null;
  if (cached) {
    applyBackdrop(cached.profile.backdrop_theme);
  } else if (!silent) {
    applyBackdrop('snowy-night', { force: true });
    view.innerHTML = loadingViewHTML();
    document.title = `Opening the fridge… · ? ${BRAND}`;
    if (scrollTop) window.scrollTo(0, 0);
  }

  try {
    const profile = await api.getProfileBySlug(route.slug);
    if (token !== state.routeToken) return;
    if (!profile) {
      state.fridge = null;
      state.fridgeSlug = null;
      applyBackdrop('snowy-night', { force: true });
      document.title = `Fridge not found · ? ${BRAND}`;
      view.innerHTML = notFoundViewHTML({ slug: route.slug, state });
      if (scrollTop) window.scrollTo(0, 0);
      return;
    }
    const notes = await api.getResolutions(profile.id, profile.unlock_at);
    if (token !== state.routeToken) return;
    state.fridge = { profile, notes };
    state.fridgeSlug = route.slug;
    showVisitedFridge(profile, state.session?.user.id);
    paintFridgePage({ decorating: false });
    if (scrollTop) window.scrollTo(0, 0);
  } catch (error) {
    if (token !== state.routeToken) return;
    console.error('Failed to load fridge', error);
    state.fridge = null;
    state.fridgeSlug = null;
    applyBackdrop('snowy-night', { force: true });
    document.title = `Something frosted over · ? ${BRAND}`;
    view.innerHTML = errorViewHTML(error?.message);
  }
}

function paintFridgePage({ decorating = false, highlightIndex = null } = {}) {
  const fridge = state.fridge;
  if (!fridge) return;
  stopCountdown();
  if (state.decorator) {
    try {
      state.decorator.destroy();
    } catch {
      // ignore
    }
    state.decorator = null;
  }
  const root = $('decor-root');
  if (root) root.innerHTML = '';

  const view = viewEl();
  const owner = isOwnerOf(fridge.profile);
  applyBackdrop(fridge.profile.backdrop_theme);
  view.innerHTML = fridgePageHTML({
    profile: fridge.profile,
    notes: fridge.notes,
    isOwner: owner,
    decorating,
  });
  document.body.classList.toggle('is-decorating', Boolean(decorating));
  document.title = `${fridge.profile.display_name}’s fridge · ${BRAND}`;

  mountFridge(view, {
    notes: fridge.notes,
    onOpenNote: handleOpenNote,
    onSealedClick: () => playSfx('pop', 0.2),
  });
  startCountdown();

  if (highlightIndex != null) {
    requestAnimationFrame(() => highlightFreshNote(highlightIndex));
  }
}

function highlightFreshNote(index) {
  const noteEl = viewEl().querySelector(`.notes-layer .note[data-note-index="${index}"]`);
  if (!noteEl) return;
  noteEl.classList.add('is-fresh');
  setTimeout(() => noteEl.classList.remove('is-fresh'), 1700);
}

async function refreshFridge({ highlightIndex = null } = {}) {
  const fridge = state.fridge;
  if (!fridge) return;
  const notes = await api.getResolutions(fridge.profile.id, fridge.profile.unlock_at);
  if (state.route.name !== 'fridge' || state.fridgeSlug !== fridge.profile.slug) return;
  state.fridge = { ...fridge, notes };
  paintFridgePage({ decorating: false, highlightIndex });
}

/* ---------------------------------- Notes -------------------------------- */

function handleOpenNote(note, sourceEl) {
  if (!state.fridge) return;
  const profile = state.fridge.profile;
  playSfx('pop', 0.16);
  openNoteViewer({
    note,
    sourceEl,
    profile,
    isOwner: isOwnerOf(profile),
    onEdit: (targetNote) => openEditNote(targetNote),
  });
}

function ensureRoomForAnotherNote() {
  const count = state.fridge?.notes?.length ?? 0;
  if (count >= MAX_TOTAL_NOTES) {
    showToast('This fridge is completely packed (120 notes). It can’t hold another Post-it!', 'info', { duration: 5000 });
    return false;
  }
  return true;
}

function openAddSelf() {
  const fridge = state.fridge;
  if (!fridge || !isOwnerOf(fridge.profile) || !ensureRoomForAnotherNote()) return;
  openNoteComposer({
    mode: 'self',
    profile: fridge.profile,
    notes: fridge.notes,
    onSaved: handleNoteSaved,
  });
}

function openPinSecret() {
  const fridge = state.fridge;
  if (!fridge || !ensureRoomForAnotherNote()) return;
  openNoteComposer({
    mode: 'secret',
    profile: fridge.profile,
    notes: fridge.notes,
    defaultAuthor: state.myProfile?.display_name || '',
    onSaved: handleNoteSaved,
  });
}

function openEditNote(note) {
  const fridge = state.fridge;
  if (!fridge || !isOwnerOf(fridge.profile) || !note?.is_self) return;
  openNoteComposer({
    mode: 'edit',
    note,
    profile: fridge.profile,
    notes: fridge.notes,
    onSaved: handleNoteSaved,
  });
}

async function handleNoteSaved(result) {
  const fridge = state.fridge;
  if (!fridge) return;
  const newIndex = result.type === 'edit' ? null : fridge.notes.length;
  try {
    await refreshFridge({ highlightIndex: newIndex });
  } catch (error) {
    console.error('Could not refresh fridge after save', error);
    showToast('That saved, but the fridge didn’t refresh. Give it a reload.', 'error');
    return;
  }
  if (result.type === 'secret') {
    const when = formatUnlockLabel(fridge.profile.unlock_at, fridge.profile.timezone);
    showToast(`Sealed & pinned! It stays secret until ${when}.`, 'lock', { duration: 5000 });
    playSfx('pop', 0.55);
  } else if (result.type === 'self') {
    showToast('Pinned! Your promise is live on the fridge.', 'success');
    playSfx('pop', 0.55);
  } else {
    showToast('Promise updated.', 'success');
    playSfx('pop', 0.35);
  }
}

/* ------------------------------- Decorating ------------------------------ */

function enterDecorate() {
  const fridge = state.fridge;
  if (!fridge || !isOwnerOf(fridge.profile)) return;
  state.decorating = true;
  state.decorDraft = {
    backdrop_theme: fridge.profile.backdrop_theme,
    fridge_color: fridge.profile.fridge_color,
    magnets: Array.isArray(fridge.profile.magnets) ? fridge.profile.magnets.map((m) => ({ ...m })) : [],
  };
  paintFridgePage({ decorating: true });
  const fridgeEl = viewEl().querySelector('[data-fridge]');
  if (!fridgeEl) {
    discardDecorState();
    paintFridgePage({ decorating: false });
    return;
  }
  state.decorator = openDecorator({
    root: $('decor-root'),
    fridgeEl,
    profile: fridge.profile,
    draft: state.decorDraft,
    onPreviewBackdrop: (theme) => applyBackdrop(theme),
    onSave: saveDecoration,
    onCancel: cancelDecoration,
    toast: (message) => showToast(message, 'info'),
  });
}

async function saveDecoration(draft) {
  const fridge = state.fridge;
  if (!fridge) return;
  try {
    const updated = await api.updateProfile(fridge.profile.id, {
      backdrop_theme: draft.backdrop_theme,
      fridge_color: draft.fridge_color,
      magnets: draft.magnets,
    });
    if (state.fridge && state.fridge.profile.id === updated.id) {
      state.fridge = { ...state.fridge, profile: updated };
    }
    state.myProfile = updated;
    state.decorating = false;
    state.decorDraft = null;
    updateChrome();
    applyBackdrop(updated.backdrop_theme, { force: true });
    paintFridgePage({ decorating: false });
    showToast('Fridge makeover saved!', 'success');
    playSfx('pop', 0.45);
  } catch (error) {
    showToast(error?.message || 'We couldn’t save your makeover. Please try again.', 'error');
    throw error;
  }
}

function cancelDecoration() {
  const fridge = state.fridge;
  if (!fridge) return;
  state.decorating = false;
  state.decorDraft = null;
  applyBackdrop(fridge.profile.backdrop_theme, { force: true });
  paintFridgePage({ decorating: false });
}

/* --------------------------------- Actions ------------------------------- */

async function shareFridge() {
  const fridge = state.fridge;
  if (!fridge) return;
  const url = `${window.location.origin}/u/${encodeURIComponent(fridge.profile.slug)}`;
  const title = `${fridge.profile.display_name}’s fridge · ${BRAND}`;
  const text = `Pin a secret resolution for ${firstNameOf(fridge.profile.display_name)} — it stays sealed until Jan 1, 2027.`;
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
  if (isTouch && navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  const ok = await copyText(url);
  if (ok) {
    showToast('Fridge link copied — go spread the secret.', 'success', { duration: 3200 });
  } else {
    showToast(`Copy this link to share: ${url}`, 'info', { duration: 8000 });
  }
}

async function handleAction(action, element, event) {
  switch (action) {
    case 'toggle-freezer':
      toggleFreezer(element);
      return;
    case 'open-auth':
      openAuthDialog({});
      break;
    case 'claim-fridge': {
      if (state.session) {
        const preset = state.route.name === 'fridge' && !state.fridge ? state.route.slug : '';
        openClaimFlow({ presetSlug: preset });
      } else {
        openAuthDialog({ reason: 'claim' });
      }
      break;
    }
    case 'toggle-user-menu':
      toggleUserMenu();
      return;
    case 'open-settings':
      openSettingsFlow();
      break;
    case 'sign-out':
      await doSignOut();
      break;
    case 'toggle-sound': {
      const on = toggleSound();
      document.documentElement.classList.toggle('sound-off', !on);
      renderTopbar();
      showToast(on ? 'Sounds on' : 'Sounds off', 'info', { duration: 1800 });
      break;
    }
    case 'share':
      await shareFridge();
      break;
    case 'copy-code': {
      const code = state.fridge?.profile.slug;
      if (code) {
        const copied = await copyText(code);
        showToast(copied ? 'Fridge code copied.' : `Fridge code: ${code}`, copied ? 'success' : 'info');
      }
      break;
    }
    case 'add-self':
      openAddSelf();
      break;
    case 'pin-secret':
      openPinSecret();
      break;
    case 'decorate':
      enterDecorate();
      break;
    case 'retry-route':
      await renderRoute({ silent: false });
      break;
    default:
      break;
  }
  if (action !== 'toggle-user-menu') closeUserMenu();
  void element;
  void event;
}

/* --------------------------------- Events -------------------------------- */

function bindGlobalEvents() {
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-link]');
    if (link) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const href = link.getAttribute('href');
      if (!href || /^(https?:)?\/\//.test(href) || href.startsWith('#')) return;
      event.preventDefault();
      closeUserMenu();
      navigate(href);
      return;
    }

    const actionEl = event.target.closest?.('[data-action]');
    if (actionEl) {
      event.preventDefault();
      handleAction(actionEl.dataset.action, actionEl, event);
      return;
    }

    if (!event.target.closest?.('.user-menu')) closeUserMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeUserMenu();
  });

  window.addEventListener('popstate', () => {
    closeUserMenu();
    renderRoute({ scrollTop: false });
  });
}

/* ---------------------------------- Boot --------------------------------- */

async function boot() {
  // keep the sound icon in sync with the persisted preference
  try {
    const stored = localStorage.getItem(SOUND_STORAGE_KEY);
    if (stored === 'off') document.documentElement.classList.add('sound-off');
  } catch {
    // ignore storage failures
  }

  bindGlobalEvents();
  setupFriends((code) => navigate(`/u/${encodeURIComponent(code)}`, { scrollTop: true }));
  initBackdrop();
  snowController = initSnow($('snow-canvas'));

  let session = null;
  let bootError = null;
  try {
    session = await api.getSession();
  } catch (error) {
    bootError = error?.message || 'We couldn’t restore your session. Try signing in again.';
    console.warn('Session restore failed', error);
  }

  try {
    await syncSession(session, { source: 'boot' });
  } catch (error) {
    bootError = bootError || error?.message || 'We couldn’t load your account. Refresh and try again.';
    console.error('Boot sync failed', error);
    state.myProfileLoaded = true;
    updateChrome();
    await renderRoute();
  }

  if (bootError) {
    showToast(bootError, 'error', { duration: 6000 });
  }

  api.onAuthStateChange((event, newSession) => {
    handleAuthEvent(event, newSession);
  });
}

boot().catch((error) => {
  console.error('Fatal boot error', error);
  const view = viewEl();
  if (view) view.innerHTML = errorViewHTML('Something went wrong while plugging in the fridge. Give it a refresh.');
});

window.addEventListener('beforeunload', () => {
  snowController?.destroy?.();
  confettiCancel?.();
});

export { DEFAULT_TIMEZONE };
