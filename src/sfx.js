import { SOUND_STORAGE_KEY } from './constants.js';

let enabled = true;
try {
  const stored = localStorage.getItem(SOUND_STORAGE_KEY);
  if (stored === 'off') enabled = false;
} catch {
  // ignore storage failures
}

const cache = new Map();

function getAudio(name) {
  if (cache.has(name)) return cache.get(name);
  const audio = new Audio(`/sfx/${name}.mp3`);
  audio.preload = 'auto';
  cache.set(name, audio);
  return audio;
}

export function isSoundEnabled() {
  return enabled;
}

export function toggleSound() {
  enabled = !enabled;
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore
  }
  fieldTick();
  return enabled;
}

function fieldTick() {
  if (!enabled) return;
  try {
    const audio = getAudio('pop');
    audio.volume = 0.12;
    audio.currentTime = 0;
    audio.play().catch(() => {});
  } catch {
    // ignore
  }
}

/** Play a bundled synthetic CC0 sound. Fails silently if audio is blocked. */
export function playSfx(name, volume = 0.45) {
  if (!enabled) return;
  try {
    const audio = getAudio(name);
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.currentTime = 0;
    const attempt = audio.play();
    if (attempt?.catch) attempt.catch(() => {});
  } catch {
    // Audio is a nice-to-have; never break an interaction over it.
  }
}
