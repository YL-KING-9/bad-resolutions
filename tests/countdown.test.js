import test from 'node:test';
import assert from 'node:assert/strict';
import { createCountdown, formatCountdownText, formatRemaining } from '../src/countdown.js';

test('formatRemaining splits milliseconds into zero-padded parts', () => {
  assert.deepEqual(formatRemaining(0), { days: '00', hours: '00', minutes: '00', seconds: '00', totalSeconds: 0 });
  assert.deepEqual(formatRemaining(-5000), { days: '00', hours: '00', minutes: '00', seconds: '00', totalSeconds: 0 });
  assert.deepEqual(formatRemaining(999), { days: '00', hours: '00', minutes: '00', seconds: '00', totalSeconds: 0 });
  assert.deepEqual(formatRemaining(1000), { days: '00', hours: '00', minutes: '00', seconds: '01', totalSeconds: 1 });
  assert.deepEqual(formatRemaining(1_999), { days: '00', hours: '00', minutes: '00', seconds: '01', totalSeconds: 1 });
  assert.deepEqual(formatRemaining(90_061_000), {
    days: '01',
    hours: '01',
    minutes: '01',
    seconds: '01',
    totalSeconds: 90_061,
  });
  const sevenDays = 7 * 86_400_000;
  assert.deepEqual(formatRemaining(sevenDays), { days: '07', hours: '00', minutes: '00', seconds: '00', totalSeconds: 604_800 });
  assert.equal(formatRemaining(undefined).totalSeconds, 0);
  assert.equal(formatRemaining('nonsense').totalSeconds, 0);
});

test('formatRemaining caps at 999 days like the LED panel', () => {
  const huge = formatRemaining(5000 * 86_400_000);
  assert.equal(huge.days, '999');
  assert.equal(huge.hours, '00');
  assert.equal(huge.totalSeconds, 999 * 86_400);
});

test('formatCountdownText uses the DD : HH : MM : SS layout', () => {
  assert.equal(formatCountdownText(0), '00 : 00 : 00 : 00');
  assert.equal(formatCountdownText(((3 * 24 + 4) * 60 + 5) * 60_000 + 6000), '03 : 04 : 05 : 06');
});

test('countdown ticks immediately and only when the displayed second changes', (t) => {
  let now = 1_000_000;
  const ticks = [];
  const unlocks = [];
  const cd = createCountdown({
    targetMs: now + 10_500,
    now: () => now,
    intervalMs: 10_000, // make sure the interval never fires during the test
    onTick: (tick) => ticks.push(tick),
    onUnlock: () => unlocks.push('unlocked'),
  });
  t.after(() => cd.stop());

  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].days, '00');
  assert.equal(ticks[0].hours, '00');
  assert.equal(ticks[0].minutes, '00');
  assert.equal(ticks[0].seconds, '10');
  assert.equal(ticks[0].remainingMs, 10_500);
  assert.equal(ticks[0].done, false);

  now += 200; // 10.3s left — still displays 10
  cd.tick();
  assert.equal(ticks.length, 1, 'no tick while the displayed second is unchanged');

  now += 300; // exactly 10.0s left — still 10
  cd.tick();
  assert.equal(ticks.length, 1);

  now += 500; // 9.5s left — rolls over to 09
  cd.tick();
  assert.equal(ticks.length, 2);
  assert.equal(ticks[1].seconds, '09');
  assert.equal(ticks[1].remainingMs, 9500);

  now += 300; // 9.2s left — still 09
  cd.tick();
  assert.equal(ticks.length, 2, 'no duplicate tick inside the same second');

  now += 400; // 8.8s left — rolls over to 08
  cd.tick();
  assert.equal(ticks.length, 3);
  assert.equal(ticks[2].seconds, '08');
  assert.equal(ticks[2].minutes, '00');
  assert.equal(ticks[2].hours, '00');
  assert.equal(ticks[2].days, '00');
  assert.equal(unlocks.length, 0);
  assert.equal(cd.isUnlocked, false);
  assert.equal(cd.remainingMs, 8800);
});

test('midnight reached while running fires onUnlock exactly once and stops', (t) => {
  let now = 2_000_000;
  const ticks = [];
  const unlocks = [];
  const cd = createCountdown({
    targetMs: now + 3000,
    now: () => now,
    intervalMs: 60_000,
    onTick: (tick) => ticks.push(tick),
    onUnlock: () => unlocks.push(now),
  });
  t.after(() => cd.stop());

  assert.equal(ticks.at(-1).seconds, '03');
  now += 1000;
  cd.tick();
  assert.equal(ticks.at(-1).seconds, '02');
  assert.equal(unlocks.length, 0);

  now += 1000;
  cd.tick();
  assert.equal(ticks.at(-1).seconds, '01');
  assert.equal(unlocks.length, 0);

  now += 1000;
  cd.tick();
  assert.equal(ticks.at(-1).seconds, '00');
  assert.equal(ticks.at(-1).done, true);
  assert.equal(ticks.at(-1).remainingMs, 0);
  assert.equal(unlocks.length, 1, 'unlock fires on the live transition');
  assert.equal(cd.isUnlocked, true);

  now += 5000;
  cd.tick();
  cd.tick();
  assert.equal(unlocks.length, 1, 'unlock never fires twice');
  assert.equal(ticks.filter((tick) => tick.done).length, 1, 'done tick is only emitted once');
  assert.equal(cd.remainingMs, 0);
});

test('a timer loaded after midnight does not celebrate', (t) => {
  let now = 5_000_000;
  const ticks = [];
  const unlocks = [];
  const cd = createCountdown({
    targetMs: now - 60_000,
    now: () => now,
    intervalMs: 60_000,
    onTick: (tick) => ticks.push(tick),
    onUnlock: () => unlocks.push('unlocked'),
  });
  t.after(() => cd.stop());

  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].done, true);
  assert.equal(ticks[0].seconds, '00');
  assert.equal(unlocks.length, 0, 'no confetti for a fridge opened after New Year');
  assert.equal(cd.isUnlocked, true);

  now += 10_000;
  cd.tick();
  assert.equal(unlocks.length, 0);
  assert.equal(ticks.length, 1);
});

test('a timer created exactly at midnight does not celebrate', (t) => {
  const now = 9_000_000;
  const unlocks = [];
  const cd = createCountdown({
    targetMs: now,
    now: () => now,
    intervalMs: 60_000,
    onTick: () => {},
    onUnlock: () => unlocks.push('unlocked'),
  });
  t.after(() => cd.stop());
  cd.tick();
  assert.equal(cd.isUnlocked, true);
  assert.equal(unlocks.length, 0);
});

test('a one-second remaining timer still counts as a live transition', (t) => {
  let now = 3_000_000;
  const unlocks = [];
  const cd = createCountdown({
    targetMs: now + 1000,
    now: () => now,
    intervalMs: 60_000,
    onUnlock: () => unlocks.push('unlocked'),
  });
  t.after(() => cd.stop());
  now += 1000;
  cd.tick();
  assert.equal(unlocks.length, 1);
});

test('unlock fires when crossing the target between ticks even after overshooting', (t) => {
  let now = 4_000_000;
  const ticks = [];
  const unlocks = [];
  const cd = createCountdown({
    targetMs: now + 3000,
    now: () => now,
    intervalMs: 60_000,
    onTick: (tick) => ticks.push(tick),
    onUnlock: () => unlocks.push('unlocked'),
  });
  t.after(() => cd.stop());
  now += 9000; // browser tab was asleep for a while
  cd.tick();
  assert.equal(unlocks.length, 1);
  assert.equal(ticks.at(-1).done, true);
  assert.equal(ticks.at(-1).remainingMs, 0);
});

test('stop() halts ticks and unlocks', () => {
  let now = 6_000_000;
  let tickCount = 0;
  let unlockCount = 0;
  let intervalFn = null;
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  let cleared = false;
  globalThis.setInterval = (fn, ms) => {
    intervalFn = fn;
    assert.equal(ms, 250);
    return 123;
  };
  globalThis.clearInterval = (id) => {
    if (id === 123) cleared = true;
  };
  try {
    const cd = createCountdown({
      targetMs: now + 3000,
      now: () => now,
      onTick: () => {
        tickCount += 1;
      },
      onUnlock: () => {
        unlockCount += 1;
      },
    });
    assert.equal(typeof intervalFn, 'function');
    assert.equal(tickCount, 1);
    now = 6_003_000;
    intervalFn();
    assert.equal(tickCount, 2);
    assert.equal(unlockCount, 1);
    assert.equal(cleared, true, 'interval is cleared once midnight is reached');

    const cd2 = createCountdown({
      targetMs: now + 60_000,
      now: () => now,
      intervalMs: 250,
      onTick: () => {
        tickCount += 1;
      },
      onUnlock: () => {
        unlockCount += 1;
      },
    });
    cd2.stop();
    assert.equal(cleared, true);
    const before = tickCount;
    intervalFn = null;
    cd2.tick();
    assert.equal(tickCount, before, 'stopped countdown ignores manual ticks');
    void cd;
  } finally {
    globalThis.setInterval = realSetInterval;
    globalThis.clearInterval = realClearInterval;
  }
});

test('invalid targets resolve to zero without throwing', (t) => {
  const ticks = [];
  const cd = createCountdown({
    targetMs: NaN,
    now: () => 1234,
    intervalMs: 60_000,
    onTick: (tick) => ticks.push(tick),
  });
  t.after(() => cd.stop());
  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].done, true);
  assert.equal(cd.remainingMs, 0);
  assert.equal(cd.isUnlocked, true);
});
