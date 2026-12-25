import { api } from './api.js';
import { FRIENDS_LIMIT, SLUG_REGEX } from './constants.js';
import { IS_DEMO } from './firebase.js';
import { setFormError } from './ui.js';

const historyKey = 'bad-resolutions-visited-fridges';
let accountId;
let visited = [];

function guestHistory() {
  try {
    const entries = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
    return entries.filter((entry) => typeof entry?.id === 'string' &&
      typeof entry.display_name === 'string' && SLUG_REGEX.test(entry.slug)).slice(0, FRIENDS_LIMIT);
  } catch {
    return [];
  }
}

function render() {
  document.querySelectorAll('[data-fridge-friends]').forEach((list) => {
    list.replaceChildren();
    if (!visited.length) {
      const empty = document.createElement('span');
      empty.className = 'freezer-friends-empty';
      empty.textContent = 'Fridges you visit will show up here.';
      list.append(empty);
      return;
    }
    for (const { slug, display_name: name } of visited) {
      const link = document.createElement('a');
      link.className = 'friend-link';
      link.href = `/u/${encodeURIComponent(slug)}`;
      link.dataset.link = '';
      link.textContent = name;
      if (location.pathname === link.pathname) link.setAttribute('aria-current', 'page');
      list.append(link);
    }
  });
}

export function setupFriends(onJoin) {
  document.addEventListener('input', (event) => {
    if (event.target.matches('[data-join-form] input')) {
      setFormError(event.target.closest('form').querySelector('[role="alert"]'), '');
    }
  });
  document.addEventListener('submit', (event) => {
    const form = event.target.closest?.('[data-join-form]');
    if (!form) return;
    event.preventDefault();
    const input = form.querySelector('input');
    const error = form.querySelector('[role="alert"]');
    const code = input.value.trim().toLowerCase();
    if (!SLUG_REGEX.test(code)) {
      setFormError(error, 'Use a code with 3–24 letters, numbers, hyphens, or underscores.');
      input.focus();
      return;
    }
    form.reset();
    const fridge = form.closest('[data-fridge]');
    if (fridge) closeFreezer(fridge);
    onJoin(code);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const fridge = document.querySelector('.is-freezer-open');
    if (!fridge) return;
    event.preventDefault();
    const handle = fridge.querySelector('[data-action="toggle-freezer"]');
    closeFreezer(fridge);
    handle?.focus();
  });
}

function closeFreezer(fridge) {
  fridge.classList.remove('is-freezer-open');
  const handle = fridge.querySelector('[data-action="toggle-freezer"]');
  const panel = fridge.querySelector('.freezer-panel');
  handle?.setAttribute('aria-expanded', 'false');
  handle?.setAttribute('aria-label', 'Open friends and fridge codes');
  if (panel) panel.inert = true;
}

export function toggleFreezer(handle) {
  const fridge = handle?.closest('[data-fridge]');
  const panel = fridge?.querySelector('.freezer-panel');
  if (!fridge || !panel) return;
  const open = !fridge.classList.contains('is-freezer-open');
  fridge.classList.toggle('is-freezer-open', open);
  handle.setAttribute('aria-expanded', String(open));
  handle.setAttribute('aria-label', open ? 'Close friends and fridge codes' : 'Open friends and fridge codes');
  panel.inert = !open;
  if (open) panel.focus({ preventScroll: true });
}

export async function setFriendsUser(uid) {
  const nextId = IS_DEMO ? null : uid;
  if (nextId === accountId) return;
  accountId = nextId;
  visited = nextId ? [] : guestHistory();
  render();
  if (!nextId) return;
  try {
    const loaded = await api.getVisitedFridges();
    if (accountId !== nextId) return;
    const seen = new Set(visited.map(({ id }) => id));
    visited = [...visited, ...loaded.filter(({ id }) => !seen.has(id))].slice(0, FRIENDS_LIMIT);
    render();
  } catch (error) {
    console.warn('Could not load visited fridges', error);
  }
}

export function showVisitedFridge(profile, viewerId) {
  if (!profile || profile.id === viewerId) {
    render();
    return;
  }
  const { id, slug, display_name } = profile;
  const previous = visited[0];
  if (previous?.id !== id || previous.slug !== slug || previous.display_name !== display_name) {
    visited = [{ id, slug, display_name }, ...visited.filter((entry) => entry.id !== id)].slice(0, FRIENDS_LIMIT);
    if (accountId) {
      api.rememberFridge(id).catch((error) => console.warn('Could not save visited fridge', error));
    } else {
      try { localStorage.setItem(historyKey, JSON.stringify(visited)); } catch { /* Optional guest history. */ }
    }
  }
  render();
}
