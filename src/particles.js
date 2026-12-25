import { prefersReducedMotion } from './utils.js';

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h, ctx };
}

/* ----------------------------- Snowfall ----------------------------- */

export function initSnow(canvas) {
  if (!canvas) return { destroy() {} };
  let { w, h, ctx } = fitCanvas(canvas);
  let flakes = [];
  let raf = null;
  let running = false;
  const reduced = prefersReducedMotion();

  function makeFlake(randomY = true) {
    const depth = Math.random();
    return {
      x: Math.random() * w,
      y: randomY ? Math.random() * h : -12,
      r: 1.1 + depth * 3.2,
      speed: 0.25 + depth * 0.95,
      drift: 0.15 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      sway: 0.4 + Math.random() * 0.9,
      alpha: 0.35 + depth * 0.55,
      depth,
    };
  }

  function populate() {
    const count = Math.round(Math.min(120, Math.max(38, (w * h) / 17500)));
    flakes = Array.from({ length: count }, () => makeFlake(true));
  }

  function drawFlake(f) {
    ctx.beginPath();
    ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
    if (f.depth > 0.72) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${f.alpha * 0.45})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(f.x - f.r * 1.9, f.y);
      ctx.lineTo(f.x + f.r * 1.9, f.y);
      ctx.moveTo(f.x, f.y - f.r * 1.9);
      ctx.lineTo(f.x, f.y + f.r * 1.9);
      ctx.stroke();
    }
  }

  function frame(time) {
    if (!running) return;
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.phase += 0.012;
      f.y += f.speed;
      f.x += Math.sin(f.phase) * f.sway * 0.35 + f.drift * 0.2;
      if (f.y - f.r > h + 6) Object.assign(f, makeFlake(false), { x: Math.random() * w });
      if (f.x > w + 12) f.x = -12;
      if (f.x < -12) f.x = w + 12;
      drawFlake(f);
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    if (reduced) {
      ctx.clearRect(0, 0, w, h);
      flakes.slice(0, 26).forEach(drawFlake);
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  function onResize() {
    ({ w, h, ctx } = fitCanvas(canvas));
    populate();
    if (!running) start();
  }

  function onVisibility() {
    if (document.hidden) stop();
    else start();
  }

  let resizeTimer = null;
  const resizeHandler = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(onResize, 120);
  };

  populate();
  start();
  window.addEventListener('resize', resizeHandler);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    destroy() {
      stop();
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', resizeHandler);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

/* ----------------------------- Confetti ----------------------------- */

const CONFETTI_COLORS = ['#ffd166', '#ff6b7a', '#6fe3b6', '#7cc6ff', '#c8a7ff', '#fff4d6', '#ff9f68'];

export function launchConfetti(canvas, { count = 180, duration = 5200 } = {}) {
  if (!canvas) return;
  if (prefersReducedMotion()) return;
  const { w, h, ctx } = fitCanvas(canvas);
  const reducedCount = Math.min(count, Math.max(60, Math.round((w * h) / 8000)));
  const pieces = [];

  for (let i = 0; i < reducedCount; i += 1) {
    const fromLeft = i % 2 === 0;
    const burstSpeed = 9 + Math.random() * 11;
    const angle = fromLeft ? -Math.PI / 3 + (Math.random() - 0.5) * 0.9 : (-Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.9;
    pieces.push({
      x: fromLeft ? -10 : w + 10,
      y: h * (0.72 + Math.random() * 0.2),
      vx: Math.cos(angle) * burstSpeed * (0.85 + Math.random() * 0.4) + (fromLeft ? 1 : -1),
      vy: Math.sin(angle) * burstSpeed * (0.85 + Math.random() * 0.4),
      w: 6 + Math.random() * 7,
      h: 9 + Math.random() * 10,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.34,
      wobble: Math.random() * Math.PI * 2,
      sway: 0.02 + Math.random() * 0.05,
      round: Math.random() > 0.72,
      life: 0,
    });
  }
  // A gentle top-down shower to keep the celebration going.
  for (let i = 0; i < Math.round(reducedCount * 0.28); i += 1) {
    pieces.push({
      x: Math.random() * w,
      y: -20 - Math.random() * h * 0.35,
      vx: (Math.random() - 0.5) * 1.8,
      vy: 2 + Math.random() * 2.4,
      w: 5 + Math.random() * 6,
      h: 7 + Math.random() * 9,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.26,
      wobble: Math.random() * Math.PI * 2,
      sway: 0.02 + Math.random() * 0.04,
      round: Math.random() > 0.75,
      life: 0,
    });
  }

  let raf = null;
  let startTime = null;
  let lastTime = null;

  function frame(now) {
    if (!startTime) startTime = now;
    const dt = Math.min(34, now - (lastTime ?? now)) / 16.667;
    lastTime = now;
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, w, h);
    let alive = 0;

    for (const p of pieces) {
      p.life += dt;
      p.vy += 0.25 * dt;
      p.vx *= 0.992;
      p.vy *= 0.992;
      p.x += (p.vx + Math.sin(p.wobble) * p.sway * 14) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.wobble += 0.11 * dt;

      const fadeStart = duration * 0.7;
      let alpha = 1;
      if (elapsed > fadeStart) alpha = Math.max(0, 1 - (elapsed - fadeStart) / (duration - fadeStart));
      if (p.y < h + 40 && alpha > 0.01) alive += 1;
      else continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const squish = Math.abs(Math.cos(p.wobble * 1.4));
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.w * 0.55, p.h * 0.4 * (0.4 + squish * 0.6), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * (0.35 + squish * 0.65));
      }
      ctx.restore();
    }

    if (elapsed < duration && alive > 0) {
      raf = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }

  raf = requestAnimationFrame(frame);

  return () => {
    if (raf) cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, w, h);
  };
}
