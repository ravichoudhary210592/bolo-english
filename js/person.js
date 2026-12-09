// A living, talking character: head and shoulders like a video call. It breathes, blinks, glances around,
// nods while you talk, moves its lips with each word it says, and gestures with its hands.
import { speechEvents } from './speech.js';

const EXTRA = {
  Maya: { iris: '#3b2417', lip: '#b4515e', earrings: '#e8b54a' },
  Arjun: { iris: '#2e1d14', lip: '#9a4c4c' },
  Priya: { iris: '#2b1a12', lip: '#a8445a', earrings: '#e8b54a' },
  Emma: { iris: '#4a7aa3', lip: '#c4646e', earrings: '#d9dde6' },
  Daniel: { iris: '#5a7f9e', lip: '#b56a66', glasses: true },
  James: { iris: '#2a1a12', lip: '#7e3d3a' },
  Sarah: { iris: '#5d7d4e', lip: '#c25b66' },
  Tom: { iris: '#4f6f8f', lip: '#a95e57' },
};
const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');

// Mouth shapes for groups of sounds: half-width, opening, roundness, teeth, tongue.
const VIS = {
  rest: { w: 21, h: 0, r: 0, t: 0, g: 0 },
  A: { w: 19, h: 17, r: 0.15, t: 0.35, g: 1 },
  E: { w: 23, h: 8, r: 0, t: 1, g: 0.2 },
  I: { w: 21, h: 11, r: 0.05, t: 0.8, g: 0.5 },
  O: { w: 13, h: 15, r: 1, t: 0, g: 0.3 },
  U: { w: 10, h: 8, r: 1, t: 0, g: 0 },
  M: { w: 19, h: 0, r: 0, t: 0, g: 0 },
  F: { w: 20, h: 4, r: 0, t: 1, g: 0 },
  T: { w: 19, h: 6, r: 0.1, t: 0.9, g: 0.3 },
  S: { w: 15, h: 6, r: 0.6, t: 1, g: 0 },
  R: { w: 15, h: 9, r: 0.65, t: 0.4, g: 0.2 },
};
function visemes(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i], n = w[i + 1];
    let v;
    if (c === 't' && n === 'h') { v = 'T'; i++; } else if ((c === 's' || c === 'c') && n === 'h') { v = 'S'; i++; }
    else if (c === 'o' && (n === 'o' || n === 'u')) { v = 'U'; i++; }
    else if ('a'.includes(c)) v = 'A'; else if (c === 'e') v = (i === w.length - 1 && w.length > 2) ? null : 'E';
    else if (c === 'i' || (c === 'y' && i > 0)) v = 'I'; else if (c === 'o') v = 'O'; else if (c === 'u') v = 'U';
    else if ('bmp'.includes(c)) v = 'M'; else if ('fv'.includes(c)) v = 'F'; else if ('wq'.includes(c)) v = 'U'; else if (c === 'r') v = 'R';
    else if ('sz'.includes(c)) v = 'S'; else v = 'T';
    if (!v) continue;
    if (out[out.length - 1] !== v) out.push(v);
    if ('AEIOU'.includes(v)) out.push(v); // vowels last longer
  }
  return out.length ? out : ['T'];
}
const wordMs = (w, rate) => (90 + w.replace(/[^a-z]/gi, '').length * 62) / (rate || 1);

let uid = 0;
function svg(P, opts) {
  const id = 'p' + (++uid);
  const x = EXTRA[P.name] || {};
  const skin = P.skin, skinD = shade(skin, 0.86), skinDD = shade(skin, 0.74), hair = P.hair, hairD = shade(hair, 0.8);
  const lip = x.lip || shade(skin, 0.7);
  const hairBack = {
    long: `<path d="M120 200 C108 118 150 70 200 70 C250 70 292 118 280 200 L292 340 C262 364 230 360 200 360 C170 360 138 364 108 340 Z" fill="${hair}"/>`,
    bob: `<path d="M118 196 C108 116 150 72 200 72 C250 72 292 116 282 196 L286 268 C262 288 236 290 200 290 C164 290 138 288 114 268 Z" fill="${hair}"/>`,
    bun: `<circle cx="200" cy="66" r="30" fill="${hair}"/><path d="M126 190 C120 118 156 80 200 80 C244 80 280 118 274 190 Z" fill="${hair}"/>`,
  }[P.style] || '';
  const hairTop = {
    long: `<path d="M124 196 C118 116 158 78 204 78 C252 80 284 118 276 196 C270 150 248 126 214 116 C188 134 152 150 124 196 Z" fill="${hair}"/><path d="M214 116 C232 124 248 136 258 152" stroke="${hairD}" stroke-width="3" fill="none" opacity=".5"/>`,
    bob: `<path d="M122 192 C116 114 158 76 202 76 C250 78 286 116 278 192 C272 150 252 128 220 122 C186 120 150 140 122 192 Z" fill="${hair}"/><path d="M150 128 C170 112 196 108 226 118" stroke="${hairD}" stroke-width="3" fill="none" opacity=".45"/>`,
    bun: `<path d="M124 186 C120 116 158 82 200 82 C242 82 280 116 276 186 C268 146 244 124 200 120 C156 124 132 146 124 186 Z" fill="${hair}"/><path d="M162 98 C182 90 218 90 238 98" stroke="${hairD}" stroke-width="3" fill="none" opacity=".45"/>`,
    short: `<path d="M124 178 C116 108 156 74 202 74 C250 74 288 108 276 178 C272 140 252 118 226 112 C196 106 156 114 138 132 C130 144 126 160 124 178 Z" fill="${hair}"/><path d="M150 108 C176 96 214 94 246 104" stroke="${hairD}" stroke-width="3" fill="none" opacity=".45"/>`,
    side: `<path d="M124 180 C114 106 160 70 210 72 C256 76 288 112 276 180 C272 146 258 124 236 114 C204 104 170 112 150 128 C138 140 128 156 124 180 Z" fill="${hair}"/><path d="M146 116 C176 92 224 88 258 112" stroke="${hairD}" stroke-width="3.5" fill="none" opacity=".5"/>`,
  }[P.style];
  return `<svg class="person" viewBox="0 0 400 460" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <defs>
    <clipPath id="${id}eL"><path d="M-17 0 Q0 -13 17 0 Q0 11 -17 0Z"/></clipPath>
    <clipPath id="${id}eR"><path d="M-17 0 Q0 -13 17 0 Q0 11 -17 0Z"/></clipPath>
    <clipPath id="${id}m"><path class="mclip" d=""/></clipPath>
    <radialGradient id="${id}sh" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".06"/></radialGradient>
  </defs>
  <g class="body">
    <path d="M24 470 C30 398 74 364 142 352 L172 344 Q200 360 228 344 L258 352 C326 364 370 398 376 470 Z" fill="${P.shirt}"/>
    <path d="M24 470 C30 398 74 364 142 352 L150 350 C110 380 96 420 98 470 Z" fill="#000" opacity=".08"/>
    <path d="M302 470 C304 420 290 380 250 350 L258 352 C326 364 370 398 376 470 Z" fill="#000" opacity=".08"/>
    <path d="M172 266 L172 348 Q200 368 228 348 L228 266 Z" fill="${skinD}"/>
    <path d="M172 300 Q200 318 228 300 L228 284 Q200 300 172 284 Z" fill="${skinDD}" opacity=".45"/>
    <path d="M166 344 L200 400 L234 344 Q200 362 166 344 Z" fill="${skinD}"/>
    <path d="M150 348 L200 404 L176 412 L140 356 Z" fill="${shade(P.shirt, 0.82)}"/><path d="M250 348 L200 404 L224 412 L260 356 Z" fill="${shade(P.shirt, 0.82)}"/>
  </g>
  <g class="head">
    ${hairBack}
    <ellipse cx="124" cy="206" rx="13" ry="21" fill="${skinD}"/><ellipse cx="276" cy="206" rx="13" ry="21" fill="${skinD}"/>
    <ellipse cx="126" cy="207" rx="6" ry="11" fill="${skinDD}" opacity=".5"/><ellipse cx="274" cy="207" rx="6" ry="11" fill="${skinDD}" opacity=".5"/>
    ${x.earrings ? `<circle cx="122" cy="232" r="4.5" fill="${x.earrings}"/><circle cx="278" cy="232" r="4.5" fill="${x.earrings}"/>` : ''}
    <path d="M126 190 C126 118 160 86 200 86 C240 86 274 118 274 190 C274 246 250 292 200 300 C150 292 126 246 126 190 Z" fill="${skin}"/>
    <path d="M126 190 C126 118 160 86 200 86 C240 86 274 118 274 190 C274 246 250 292 200 300 C150 292 126 246 126 190 Z" fill="url(#${id}sh)"/>
    ${P.beard ? `<path d="M130 222 C136 280 166 304 200 306 C234 304 264 280 270 222 C262 262 238 282 200 284 C162 282 138 262 130 222 Z" fill="${hair}" opacity=".82"/><path d="M176 250 Q200 238 224 250 Q200 245 176 250 Z" fill="${hair}" opacity=".9"/>` : ''}
    <ellipse cx="158" cy="238" rx="16" ry="9" fill="#f07c8f" opacity=".16"/><ellipse cx="242" cy="238" rx="16" ry="9" fill="#f07c8f" opacity=".16"/>
    <g class="eye eL" transform="translate(166 196)"><g class="lid"><path d="M-17 0 Q0 -13 17 0 Q0 11 -17 0Z" fill="#fff"/>
      <g clip-path="url(#${id}eL)"><g class="iris"><circle r="8.4" fill="${x.iris || '#3a2418'}"/><circle r="4.3" fill="#140c0a"/><circle cx="2.6" cy="-2.6" r="2.1" fill="#fff"/></g></g>
      <path d="M-18.5 1 Q0 -15 18.5 1" stroke="#26170f" stroke-width="2.8" fill="none" stroke-linecap="round"/></g></g>
    <g class="eye eR" transform="translate(234 196)"><g class="lid"><path d="M-17 0 Q0 -13 17 0 Q0 11 -17 0Z" fill="#fff"/>
      <g clip-path="url(#${id}eR)"><g class="iris"><circle r="8.4" fill="${x.iris || '#3a2418'}"/><circle r="4.3" fill="#140c0a"/><circle cx="2.6" cy="-2.6" r="2.1" fill="#fff"/></g></g>
      <path d="M-18.5 1 Q0 -15 18.5 1" stroke="#26170f" stroke-width="2.8" fill="none" stroke-linecap="round"/></g></g>
    <g class="brows" stroke="${shade(hair, 0.85)}" stroke-width="5.5" stroke-linecap="round" fill="none"><path class="bL" d="M146 170 Q166 159 187 167"/><path class="bR" d="M213 167 Q234 159 254 170"/></g>
    <path d="M199 206 Q195 226 191 233 Q199 240 210 234" stroke="${skinDD}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <g class="mouth" transform="translate(200 260)">
      <g clip-path="url(#${id}m)"><path class="min" d="" fill="#5a1b26"/><rect class="teeth" x="-30" y="-20" width="60" height="7" rx="3" fill="#fbfbf7"/><ellipse class="tongue" cx="0" cy="8" rx="11" ry="5" fill="#d96b7d"/></g>
      <path class="mlip" d="" fill="none" stroke="${lip}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>
    </g>
    ${x.glasses ? `<g fill="none" stroke="#2b2b33" stroke-width="3.2"><rect x="141" y="179" width="50" height="34" rx="11"/><rect x="209" y="179" width="50" height="34" rx="11"/><path d="M191 192 Q200 186 209 192 M141 190 L128 186 M259 190 L272 186"/></g>` : ''}
    ${hairTop}
  </g>
  <g class="hand hR" transform="translate(330 600)">
    <rect x="-24" y="2" width="48" height="170" rx="22" fill="${shade(P.shirt, 0.92)}"/>
    <g fill="${skin}"><rect x="-21" y="-46" width="42" height="50" rx="18"/>
      <rect x="-19" y="-82" width="9.5" height="44" rx="4.7"/><rect x="-8" y="-90" width="9.5" height="50" rx="4.7"/><rect x="3" y="-86" width="9.5" height="47" rx="4.7"/><rect x="13" y="-74" width="8.5" height="38" rx="4.2"/>
      <rect x="-36" y="-40" width="10" height="34" rx="5" transform="rotate(-34 -26 -10)"/></g>
  </g>
  <g class="hand hL" transform="translate(70 600) scale(-1 1)">
    <rect x="-24" y="2" width="48" height="170" rx="22" fill="${shade(P.shirt, 0.92)}"/>
    <g fill="${skin}"><rect x="-21" y="-46" width="42" height="50" rx="18"/>
      <rect x="-19" y="-82" width="9.5" height="44" rx="4.7"/><rect x="-8" y="-90" width="9.5" height="50" rx="4.7"/><rect x="3" y="-86" width="9.5" height="47" rx="4.7"/><rect x="13" y="-74" width="8.5" height="38" rx="4.2"/>
      <rect x="-36" y="-40" width="10" height="34" rx="5" transform="rotate(-34 -26 -10)"/></g>
  </g>
</svg>`;
}

function mouthPath(m, smile) {
  const w = m.w, h = m.h, k = 0.5 + 0.42 * m.r, sm = smile;
  if (h < 0.9) return { open: false, d: `M${-w} ${-sm} Q0 ${sm * 1.3 + 2.2} ${w} ${-sm}` };
  const ht = h * 0.42 * 1.33, hb = h * 0.58 * 1.33;
  return { open: true, d: `M${-w} ${-sm} C${-w * k} ${-ht - sm * 0.4} ${w * k} ${-ht - sm * 0.4} ${w} ${-sm} C${w * k} ${hb} ${-w * k} ${hb} ${-w} ${-sm} Z`, ht, hb };
}

// Mount a character. opts: { lipsync: true for the one who speaks, size }
export function mountPerson(host, P, opts = {}) {
  host.innerHTML = svg(P, opts);
  const root = host.querySelector('svg');
  const q = s => root.querySelector(s);
  const head = q('.head'), body = q('.body'), lids = root.querySelectorAll('.lid'), irises = root.querySelectorAll('.iris');
  const bL = q('.bL'), bR = q('.bR'), mIn = q('.min'), mLip = q('.mlip'), mClip = q('.mclip'), teeth = q('.teeth'), tongue = q('.tongue');
  const hR = q('.hR'), hL = q('.hL');
  let state = 'idle', mood = 'happy', raf = 0, alive = true;
  const m = { ...VIS.rest };
  let gaze = { x: 0, y: 0 }, gazeT = { x: 0, y: 0 }, nextGaze = 0, nextBlink = performance.now() + 1500, blinkUntil = 0;
  let nodStart = -1, nodAmp = 0, gesture = null, gestureStart = 0;
  let speech = null; // { words: [{w, i, start, dur, vis}], t0, rate, boundary: {idx, t} }
  let emph = 0, browUp = 0;

  const onStart = e => {
    if (!opts.lipsync) return;
    const text = e.detail ? e.detail.text : '';
    const rate = e.detail ? e.detail.rate : 1;
    const words = []; let t = 0; const re = /[A-Za-z'’]+|[,.!?;:—-]/g; let mm;
    while ((mm = re.exec(text))) {
      const tok = mm[0];
      if (/^[,;:—-]$/.test(tok)) { t += 170 / rate; continue; }
      if (/^[.!?]$/.test(tok)) { t += 300 / rate; continue; }
      const dur = wordMs(tok, rate);
      words.push({ w: tok, i: mm.index, start: t, dur, vis: visemes(tok) });
      t += dur;
    }
    speech = { words, t0: performance.now(), rate, boundary: null, question: /\?\s*$/.test(text) };
  };
  const onBoundary = e => {
    if (!speech || !e.detail || e.detail.name === 'sentence' || e.detail.name === 'caption') return;
    const i = e.detail.i;
    let idx = speech.words.findIndex(w => w.i >= i);
    if (idx < 0) idx = speech.words.length - 1;
    speech.boundary = { idx, t: performance.now() };
    if (idx % 3 === 0) emph = 1; // a small head movement every few words, as people do
  };
  const onEnd = () => { speech = null; };
  speechEvents.addEventListener('start', onStart);
  speechEvents.addEventListener('boundary', onBoundary);
  speechEvents.addEventListener('end', onEnd);

  function currentViseme(now) {
    if (!speech || !speech.words.length) return 'rest';
    let idx, into;
    if (speech.boundary) {
      idx = speech.boundary.idx; into = now - speech.boundary.t;
      const w = speech.words[idx];
      if (into > w.dur) { // ran past the word: move on by estimate until the next boundary
        let t = into - w.dur; idx++;
        while (idx < speech.words.length && t > speech.words[idx].dur) { t -= speech.words[idx].dur; idx++; }
        into = t;
      }
    } else {
      const t = now - speech.t0; idx = speech.words.findIndex(w => t < w.start + w.dur);
      if (idx < 0) return 'rest';
      into = t - speech.words[idx].start;
      if (into < 0) return 'rest';
    }
    const w = speech.words[idx];
    if (!w) return 'rest';
    if (speech.question && idx >= speech.words.length - 2) browUp = Math.max(browUp, 1);
    const p = Math.max(0, Math.min(0.999, into / w.dur));
    return w.vis[Math.floor(p * w.vis.length)];
  }

  function frame(now) {
    if (!alive) return;
    const t = now / 1000;
    // Gaze: people look at you while listening, glance away briefly while thinking or talking.
    if (now > nextGaze) {
      if (state === 'thinking') gazeT = { x: -4 + Math.random() * 2, y: -4 + Math.random() * 1.5 };
      else if (state === 'speaking') gazeT = Math.random() < 0.7 ? { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 1.4 } : { x: (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2), y: -1 + Math.random() * 2 };
      else gazeT = { x: (Math.random() - 0.5) * 2.2, y: (Math.random() - 0.5) * 1.5 };
      nextGaze = now + (state === 'listening' ? 1600 : 900) + Math.random() * 2200;
    }
    gaze.x += (gazeT.x - gaze.x) * 0.35; gaze.y += (gazeT.y - gaze.y) * 0.35;
    irises.forEach(el => el.setAttribute('transform', `translate(${gaze.x.toFixed(2)} ${gaze.y.toFixed(2)})`));
    // Blinks
    if (now > nextBlink) { blinkUntil = now + 130; nextBlink = now + 2200 + Math.random() * 3800; if (Math.random() < 0.18) nextBlink = now + 260; }
    const sy = now < blinkUntil ? 0.08 : 1;
    lids.forEach(el => el.setAttribute('transform', `scale(1 ${sy})`));
    // Head: slow sway, a nod when you are talking to them, small emphasis while they speak.
    let rot = Math.sin(t * 0.55) * 1.4 + Math.sin(t * 1.63 + 1) * 0.5, dy = Math.sin(t * 0.9) * 1.3, dx = Math.sin(t * 0.37) * 1.2;
    if (state === 'listening') rot += 2.5;
    if (state === 'thinking') rot -= 3;
    if (nodStart >= 0) { const p = (now - nodStart) / 520; if (p >= 1) nodStart = -1; else dy += Math.sin(p * Math.PI) * nodAmp; }
    emph *= 0.9; dy += emph * 2.2; rot += emph * 1.2;
    head.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)}) rotate(${rot.toFixed(2)} 200 300)`);
    body.setAttribute('transform', `translate(0 ${(Math.sin(t * 1.35) * 1.4).toFixed(2)})`);
    // Brows
    browUp *= 0.95;
    let by = -browUp * 4.5, tilt = 0;
    if (mood === 'surprise') by -= 6; if (state === 'listening') by -= 1.5; if (state === 'thinking') { by -= 2; tilt = 4; }
    if (mood === 'concern') tilt = -6;
    bL.setAttribute('transform', `translate(0 ${by.toFixed(2)}) rotate(${tilt} 166 166)`);
    bR.setAttribute('transform', `translate(0 ${(by + (state === 'thinking' ? -2 : 0)).toFixed(2)}) rotate(${-tilt} 234 166)`);
    // Mouth
    const target = VIS[state === 'speaking' || speech ? currentViseme(now) : (mood === 'surprise' ? 'O' : 'rest')] || VIS.rest;
    for (const k in m) m[k] += (target[k] - m[k]) * 0.42;
    const smile = state === 'speaking' || speech ? 1.2 : mood === 'happy' ? 3.4 : mood === 'concern' ? -1.5 : 1.8;
    const mp = mouthPath(m, smile);
    mLip.setAttribute('d', mp.d);
    if (mp.open) {
      mIn.setAttribute('d', mp.d); mClip.setAttribute('d', mp.d);
      teeth.setAttribute('y', (-mp.ht * 0.82).toFixed(1)); teeth.setAttribute('opacity', m.t.toFixed(2));
      tongue.setAttribute('cy', (mp.hb * 0.62).toFixed(1)); tongue.setAttribute('rx', (m.w * 0.55).toFixed(1)); tongue.setAttribute('opacity', m.g.toFixed(2));
    } else { mIn.setAttribute('d', ''); mClip.setAttribute('d', ''); }
    // Hands
    hR.setAttribute('transform', handPose('R', now));
    hL.setAttribute('transform', handPose('L', now));
    raf = requestAnimationFrame(frame);
  }

  function handPose(side, now) {
    const away = side === 'R' ? 'translate(330 600)' : 'translate(70 600) scale(-1 1)';
    if (!gesture) return away;
    const p = (now - gestureStart) / 1000;
    const g = gesture;
    if (g === 'wave' && side === 'R') {
      if (p > 2.4) { gesture = null; return away; }
      const up = Math.min(1, p * 3, (2.4 - p) * 3);
      return `translate(318 ${(560 - up * 290).toFixed(1)}) rotate(${(Math.sin(p * 11) * 14 - 8).toFixed(1)})`;
    }
    if (g === 'explain') {
      if (p > 3) { gesture = null; return away; }
      const up = Math.min(1, p * 2.5, (3 - p) * 2.5), bob = Math.sin(p * 6 + (side === 'L' ? 1.5 : 0)) * 6;
      return side === 'R' ? `translate(${300} ${(560 - up * 160 + bob).toFixed(1)}) rotate(${(-18 + bob).toFixed(1)})` : `translate(${100} ${(560 - up * 150 - bob).toFixed(1)}) scale(-1 1) rotate(${(-18 - bob).toFixed(1)})`;
    }
    if (g === 'think' && side === 'R') {
      if (p > 2.2) { gesture = null; return away; }
      const up = Math.min(1, p * 3, (2.2 - p) * 3);
      return `translate(${(330 - up * 80).toFixed(1)} ${(600 - up * 250).toFixed(1)}) rotate(${(-up * 38).toFixed(1)}) scale(.92)`;
    }
    if (g === 'thumb' && side === 'R') {
      if (p > 1.6) { gesture = null; return away; }
      const up = Math.min(1, p * 4, (1.6 - p) * 4);
      return `translate(300 ${(560 - up * 200).toFixed(1)}) rotate(-6)`;
    }
    return away;
  }

  raf = requestAnimationFrame(frame);
  return {
    set(s) { state = s; if (s === 'listening') nextGaze = 0; },
    mood(md) { mood = md; },
    nod(a = 5) { if (nodStart < 0 || performance.now() - nodStart > 420) { nodStart = performance.now(); nodAmp = a; } },
    gesture(g) { gesture = g; gestureStart = performance.now(); },
    raise() { browUp = 1; },
    destroy() { alive = false; cancelAnimationFrame(raf); speechEvents.removeEventListener('start', onStart); speechEvents.removeEventListener('boundary', onBoundary); speechEvents.removeEventListener('end', onEnd); },
  };
}

// Video-call backgrounds (soft and slightly blurred, like a real camera).
export function sceneSVG(kind) {
  const S = {
    office: `<rect width="400" height="460" fill="#dfe7f1"/><rect x="230" y="40" width="150" height="190" rx="6" fill="#bcd6ee"/><g stroke="#e9f1f8" stroke-width="5">${[70, 100, 130, 160, 190].map(y => `<line x1="232" y1="${y}" x2="378" y2="${y}"/>`).join('')}</g><rect x="20" y="260" width="120" height="200" fill="#c9d3df"/><circle cx="60" cy="170" r="42" fill="#8fbf8a"/><rect x="48" y="200" width="24" height="60" fill="#a2785a"/><rect x="0" y="420" width="400" height="40" fill="#cdd6e1"/>`,
    cafe: `<rect width="400" height="460" fill="#f1e2cf"/><rect x="0" y="0" width="400" height="120" fill="#e9d3b8"/><rect x="20" y="140" width="160" height="10" fill="#b38a62"/><rect x="220" y="150" width="160" height="10" fill="#b38a62"/>${[40, 80, 120].map(x => `<rect x="${x}" y="112" width="22" height="28" rx="4" fill="#fff8ee"/>`).join('')}${[240, 290, 335].map(x => `<rect x="${x}" y="118" width="26" height="32" rx="5" fill="#d98b5f"/>`).join('')}<circle cx="320" cy="40" r="18" fill="#ffd98a"/><line x1="320" y1="0" x2="320" y2="22" stroke="#8a6a4a" stroke-width="3"/>`,
    home: `<rect width="400" height="460" fill="#efe6f6"/><rect x="40" y="60" width="110" height="80" rx="6" fill="#d9c7ea"/><rect x="50" y="70" width="90" height="60" fill="#f6eefc"/><circle cx="95" cy="100" r="16" fill="#f2b8c6"/><rect x="0" y="330" width="400" height="130" fill="#d7c3e6"/><rect x="250" y="80" width="10" height="200" fill="#bfa6d4"/><path d="M230 80 L280 80 L270 40 L240 40 Z" fill="#ffe0a6"/>`,
    travel: `<rect width="400" height="460" fill="#dcecf6"/><rect x="0" y="40" width="400" height="200" fill="#bfe0f5"/><g stroke="#e9f5fc" stroke-width="10">${[0, 100, 200, 300, 400].map(x => `<line x1="${x}" y1="40" x2="${x}" y2="240"/>`).join('')}</g><path d="M90 130 l70 -14 l18 -26 l8 2 l-8 28 l50 -8 l6 6 l-50 14 l8 26 l-8 2 l-22 -22 l-66 6 z" fill="#ffffff" opacity=".9"/><rect x="0" y="240" width="400" height="220" fill="#cfdbe6"/>`,
    park: `<rect width="400" height="460" fill="#cfe8f7"/><circle cx="330" cy="70" r="30" fill="#ffe7a1"/><circle cx="60" cy="230" r="80" fill="#9fcf8d"/><circle cx="340" cy="250" r="90" fill="#8cc47c"/><rect x="0" y="300" width="400" height="160" fill="#b4dc9a"/>`,
    studio: `<rect width="400" height="460" fill="#e8e4ff"/><circle cx="80" cy="90" r="120" fill="#f7d6ec" opacity=".8"/><circle cx="350" cy="360" r="150" fill="#d6e6ff" opacity=".9"/>`,
  };
  return `<svg viewBox="0 0 400 460" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${S[kind] || S.studio}</svg>`;
}
export function sceneFor(category) {
  return { Work: 'office', 'Daily life': 'home', Travel: 'travel', Social: 'cafe', 'Phone & video': 'home' }[category] || 'studio';
}
