// Small, cheerful sounds made on the fly (no sound files).
import { S } from './store.js';

let ctx = null;
function ac() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!ctx || ctx.state === 'closed') ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
function tone(freq, at, dur, type = 'sine', vol = 0.12) {
  if (S.settings.sounds === false) return;
  try {
    const c = ac(), t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* ignore */ }
}
export const sfx = {
  unlock() { try { ac(); } catch (e) { /* ignore */ } },
  tap() { tone(880, 0, 0.05, 'triangle', 0.05); },
  listen() { tone(660, 0, 0.09, 'sine', 0.06); tone(990, 0.07, 0.1, 'sine', 0.05); },
  send() { tone(740, 0, 0.07, 'sine', 0.05); },
  good() { tone(784, 0, 0.12, 'triangle', 0.09); tone(1175, 0.09, 0.18, 'triangle', 0.08); },
  success() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.22, 'triangle', 0.09)); },
  xp() { tone(1319, 0, 0.08, 'square', 0.03); tone(1760, 0.06, 0.12, 'square', 0.03); },
  levelUp() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.35, 'triangle', 0.1)); },
  miss() { tone(330, 0, 0.12, 'sine', 0.06); tone(262, 0.1, 0.18, 'sine', 0.05); },
  end() { tone(620, 0, 0.12, 'sine', 0.07); tone(440, 0.12, 0.2, 'sine', 0.07); },
};

// Confetti burst over the whole screen.
export function confetti(n = 90) {
  const c = document.createElement('canvas');
  c.className = 'confetti';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const cols = ['#5548F5', '#E0619F', '#F2A53A', '#35C98A', '#3B82F6', '#FFD166'];
  const parts = Array.from({ length: n }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.38, vx: (Math.random() - 0.5) * 11, vy: -Math.random() * 13 - 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now();
  const step = now => {
    const p = (now - t0) / 1800;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const q of parts) { q.vy += 0.38; q.vx *= 0.99; q.x += q.vx; q.y += q.vy; q.r += q.vr; g.save(); g.globalAlpha = Math.max(0, 1 - p * p); g.translate(q.x, q.y); g.rotate(q.r); g.fillStyle = q.c; g.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); g.restore(); }
    if (p < 1) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}
