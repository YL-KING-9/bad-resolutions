const DAY_MS = 86_400_000;

/** Split remaining milliseconds into zero-padded parts. */
export function formatRemaining(ms) {
  const total = Math.max(0, Math.floor(Math.min(Number(ms) || 0, 999 * DAY_MS) / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return { days: pad(days), hours: pad(hours), minutes: pad(minutes), seconds: pad(seconds), totalSeconds: total };
}

export function formatCountdownText(ms) {
  const { days, hours, minutes, seconds } = formatRemaining(ms);
  return `${days} : ${hours} : ${minutes} : ${seconds}`;
}

/**
 * Timezone-aware, drift-free countdown.
 * onTick fires once immediately and then whenever the displayed second changes.
 * onUnlock fires only on a live transition from "time remaining" to zero —
 * never when the page is simply loaded after midnight.
 */
export function createCountdown({ targetMs, onTick, onUnlock, now = () => Date.now(), intervalMs = 250 }) {
  const target = Number(targetMs);
  let timer = null;
  let stopped = false;
  let unlocked = false;
  let lastTotal = null;
  let live = false; // becomes true only if we observed remaining > 0
  let initialEvaluation = true;

  function evaluate() {
    if (stopped) return;
    const raw = Number.isFinite(target) ? target - now() : 0;
    const remaining = Math.max(0, raw);
    const parts = formatRemaining(remaining);
    if (parts.totalSeconds !== lastTotal) {
      lastTotal = parts.totalSeconds;
      onTick?.({ remainingMs: remaining, ...parts, done: remaining <= 0 });
    }
    if (remaining > 0) {
      live = true;
    } else if (!unlocked) {
      unlocked = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      // Only celebrate a midnight that happened while this timer was running.
      if (live && !initialEvaluation) onUnlock?.();
    }
    initialEvaluation = false;
  }

  evaluate();
  if (!unlocked) {
    timer = setInterval(evaluate, Math.max(50, intervalMs));
  }

  return {
    tick: evaluate,
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
    get remainingMs() {
      return Math.max(0, Number.isFinite(target) ? target - now() : 0);
    },
    get isUnlocked() {
      return unlocked;
    },
  };
}
