// A realistic 3D human for the call screen (three.js). The face is driven directly: lips follow each word as the
// iPhone voice speaks it, eyes blink and glance, the head nods while you talk, the chest breathes.
// Models come from the open-source TalkingHead project (see Credits in Settings).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { speechEvents } from './speech.js';

const BASE = 'https://raw.githubusercontent.com/met4citizen/TalkingHead/46b32ee539c41eb7c6b41fcfc74ae030d1b800a7/avatars/';
export const MODELS = {
  avaturn: { file: 'avaturn.glb', mb: 13, credit: 'Avaturn (non-commercial use)' },
  avatarsdk: { file: 'avatarsdk.glb', mb: 12, credit: 'Avatar SDK (non-commercial use)' },
  brunette: { file: 'brunette.glb', mb: 4.5, credit: 'Ready Player Me (CC BY-NC 4.0)' },
  'brunette-t': { file: 'brunette-t.glb', mb: 2.7, credit: 'Ready Player Me (CC BY-NC 4.0)' },
};
export const modelURL = key => BASE + MODELS[key].file;

/* ---------- sounds of a word → mouth shapes (Oculus visemes) ---------- */
const VIS = ['viseme_sil', 'viseme_PP', 'viseme_FF', 'viseme_TH', 'viseme_DD', 'viseme_kk', 'viseme_CH', 'viseme_SS', 'viseme_nn', 'viseme_RR', 'viseme_aa', 'viseme_E', 'viseme_I', 'viseme_O', 'viseme_U'];
function visemes(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, ''); const out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i], n = w[i + 1]; let v;
    if (c === 't' && n === 'h') { v = 'TH'; i++; } else if ((c === 's' || c === 'c') && n === 'h') { v = 'CH'; i++; }
    else if (c === 'o' && (n === 'o' || n === 'u')) { v = 'U'; i++; } else if (c === 'e' && n === 'e') { v = 'I'; i++; }
    else if (c === 'a') v = 'aa'; else if (c === 'e') v = i === w.length - 1 && w.length > 2 ? null : 'E'; else if (c === 'i' || (c === 'y' && i > 0)) v = 'I';
    else if (c === 'o') v = 'O'; else if (c === 'u') v = 'U'; else if ('bmp'.includes(c)) v = 'PP'; else if ('fv'.includes(c)) v = 'FF';
    else if (c === 'w') v = 'U'; else if (c === 'r') v = 'RR'; else if ('sz'.includes(c)) v = 'SS'; else if ('kgqcx'.includes(c)) v = 'kk';
    else if ('nl'.includes(c)) v = 'nn'; else if (c === 'j') v = 'CH'; else if (c === 'h') v = null; else v = 'DD';
    if (!v) continue;
    if (out[out.length - 1] !== v) out.push(v);
    if (['aa', 'E', 'I', 'O', 'U'].includes(v)) out.push(v);
  }
  return out.length ? out : ['DD'];
}
const wordMs = (w, rate) => (90 + w.replace(/[^a-z]/gi, '').length * 62) / (rate || 1);

/* ---------- loading (shared, cached) ---------- */
const cache = {};
function load(key, onProgress) {
  if (!cache[key]) {
    cache[key] = new Promise((resolve, reject) => {
      new GLTFLoader().load(modelURL(key), g => resolve(g), x => { if (onProgress && x.total) onProgress(x.loaded / x.total); }, e => { delete cache[key]; reject(e); });
    });
  }
  return cache[key];
}
export function preload(key) { return load(key).catch(() => {}); }

// Point a bone along a world direction (used once to bring the arms down from the T-pose).
function aim(bone, child, dir) {
  bone.updateWorldMatrix(true, true);
  const a = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  const b = new THREE.Vector3().setFromMatrixPosition(child.matrixWorld);
  const cur = b.sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
  const wq = new THREE.Quaternion(); bone.getWorldQuaternion(wq);
  const pq = new THREE.Quaternion(); bone.parent.getWorldQuaternion(pq);
  bone.quaternion.copy(pq.invert().multiply(q.multiply(wq)));
  bone.updateWorldMatrix(false, true);
}

let liveRenderers = 0;
export function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

// Mount a 3D human. Returns the same controls as the drawn character, plus `ready` (a promise).
export function mountHuman(host, P, opts = {}) {
  const key = P.model || 'brunette';
  host.classList.add('human-host');
  host.innerHTML = `<div class="human-load"><div class="spin"></div><span>Connecting…</span></div>`;
  let alive = true, raf = 0, state = 'idle', mood = 'happy';
  const api = {
    set(s) { state = s; }, mood(m) { mood = m; }, nod(a = 1) { nod = { t: performance.now(), a: Math.min(1.5, a / 4) }; }, gesture() {}, raise() { browUp = 1; },
    destroy() { alive = false; cancelAnimationFrame(raf); off(); if (renderer) { renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); liveRenderers--; } host.innerHTML = ''; },
  };
  let renderer, scene, camera, morphs = {}, bones = {}, rest = {}, nod = null, browUp = 0, speech = null;
  let gaze = { x: 0, y: 0 }, gazeT = { x: 0, y: 0 }, nextGaze = 0, nextBlink = performance.now() + 1200, blinkUntil = 0, emph = 0;
  const weights = {};

  const onStart = e => {
    if (!opts.lipsync) return;
    const text = e.detail ? e.detail.text : '', rate = e.detail ? e.detail.rate : 1;
    const words = []; let t = 0; const re = /[A-Za-z'’]+|[,.!?;:—-]/g; let m;
    while ((m = re.exec(text))) { const tok = m[0]; if (/^[,;:—-]$/.test(tok)) { t += 170 / rate; continue; } if (/^[.!?]$/.test(tok)) { t += 300 / rate; continue; } const dur = wordMs(tok, rate); words.push({ i: m.index, start: t, dur, vis: visemes(tok) }); t += dur; }
    speech = { words, t0: performance.now(), boundary: null, question: /\?\s*$/.test(text) };
  };
  const onBoundary = e => {
    if (!speech || !e.detail || e.detail.name === 'sentence' || e.detail.name === 'caption') return;
    let idx = speech.words.findIndex(w => w.i >= e.detail.i); if (idx < 0) idx = speech.words.length - 1;
    speech.boundary = { idx, t: performance.now() };
    if (idx % 3 === 0) emph = 1;
  };
  const onEnd = () => { speech = null; };
  speechEvents.addEventListener('start', onStart); speechEvents.addEventListener('boundary', onBoundary); speechEvents.addEventListener('end', onEnd);
  const off = () => { speechEvents.removeEventListener('start', onStart); speechEvents.removeEventListener('boundary', onBoundary); speechEvents.removeEventListener('end', onEnd); };

  function currentViseme(now) {
    if (!speech || !speech.words.length) return null;
    let idx, into;
    if (speech.boundary) {
      idx = speech.boundary.idx; into = now - speech.boundary.t;
      const w = speech.words[idx];
      if (w && into > w.dur) { let t = into - w.dur; idx++; while (idx < speech.words.length && t > speech.words[idx].dur) { t -= speech.words[idx].dur; idx++; } into = t; }
    } else {
      const t = now - speech.t0; idx = speech.words.findIndex(w => t < w.start + w.dur);
      if (idx < 0) return null; into = t - speech.words[idx].start; if (into < 0) return null;
    }
    const w = speech.words[idx]; if (!w) return null;
    if (speech.question && idx >= speech.words.length - 2) browUp = Math.max(browUp, 1);
    return 'viseme_' + w.vis[Math.floor(Math.max(0, Math.min(0.999, into / w.dur)) * w.vis.length)];
  }

  const setW = (name, v) => { const list = morphs[name]; if (!list) return; for (const [mesh, i] of list) mesh.morphTargetInfluences[i] = v; };
  const ease = (name, target, k = 0.35) => { const cur = weights[name] || 0; const v = cur + (target - cur) * k; weights[name] = v; setW(name, v); };

  api.ready = load(key, p => { const s = host.querySelector('.human-load span'); if (s) s.textContent = `Connecting… ${Math.round(p * 100)}%`; }).then(gltf => {
    if (!alive) return;
    const model = gltf.scene; // single use per host: clone so two screens can show the same person
    const root = cloneSkinned(model);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    liveRenderers++;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a70, 0.6));
    const key1 = new THREE.DirectionalLight(0xfff2e6, 1.6); key1.position.set(1.2, 2, 2.4); scene.add(key1);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6); fill.position.set(-2, 1, 1.5); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(0, 2, -2.5); scene.add(rim);
    scene.add(root);
    root.traverse(o => {
      if (o.isBone) bones[o.name] = o;
      if ((o.isMesh || o.isSkinnedMesh) && o.morphTargetDictionary) for (const [n, i] of Object.entries(o.morphTargetDictionary)) (morphs[n] = morphs[n] || []).push([o, i]);
      if (o.isMesh) {
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        o.material = mats.length > 1 ? mats.map(m => m.clone()) : mats[0].clone(); // own copy, so tints do not leak to other screens
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (/hair|eyelash|brow/i.test(o.name + m.name) && m.map) { m.alphaTest = 0.2; m.alphaToCoverage = true; m.transparent = false; m.depthWrite = true; }
          if (P.hairTint && /hair|brow/i.test(o.name + m.name)) m.color.multiply(new THREE.Color(P.hairTint));
          if (P.skinTint && /head|body/i.test(o.name) && !/outfit|look/i.test(o.name + m.name)) m.color.multiply(new THREE.Color(P.skinTint));
          if (P.eyeTint && /eyeball|^eye_mesh$/i.test(o.name)) m.color.multiply(new THREE.Color(P.eyeTint));
          // Hair and beard painted into the face texture (male model): turn saturated, dark red-brown into dark brown/black.
          if (P.darkHair && /^AvatarHead$/i.test(o.name)) {
            m.onBeforeCompile = sh => {
              sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
                { vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
                  float sat = (mx - mn) / max(0.001, mx); float l = dot(c, vec3(0.299, 0.587, 0.114));
                  float hair = smoothstep(0.42, 0.62, sat) * (1.0 - smoothstep(0.10, 0.22, l)) * step(c.b * 1.6, c.r);
                  diffuseColor.rgb = mix(c, vec3(0.035, 0.025, 0.02) + c * 0.18, hair * ${P.darkHair.toFixed(2)}); }`);
            };
            m.customProgramCacheKey = () => 'darkhair' + P.darkHair;
          }
          if (P.shirt && /^outfit_top$/i.test(o.name)) { m.map = null; m.color.set(P.shirt); m.roughness = 0.85; m.needsUpdate = true; }
        }
      }
    });
    // Arms down and slightly bent, like someone sitting for a video call.
    const down = side => new THREE.Vector3(side * 0.18, -1, 0.06);
    if (bones.LeftArm && bones.LeftForeArm) aim(bones.LeftArm, bones.LeftForeArm, down(1));
    if (bones.RightArm && bones.RightForeArm) aim(bones.RightArm, bones.RightForeArm, down(-1));
    const hand = (fa, h, side) => { if (bones[fa] && bones[h]) aim(bones[fa], bones[h], new THREE.Vector3(side * 0.12, -0.75, 0.55)); };
    hand('LeftForeArm', 'LeftHand', 1); hand('RightForeArm', 'RightHand', -1);
    for (const n of ['Head', 'Neck', 'Spine2', 'Spine1']) if (bones[n]) rest[n] = bones[n].quaternion.clone();
    root.updateMatrixWorld(true);
    // Frame head and shoulders.
    const head = new THREE.Vector3(); (bones.Head || root).getWorldPosition(head);
    const crop = opts.crop || 'call';
    camera = new THREE.PerspectiveCamera(crop === 'card' ? 24 : 22, 1, 0.05, 20);
    const lookY = head.y + (crop === 'card' ? 0.0 : -0.06);
    camera.position.set(head.x, lookY + 0.03, head.z + (crop === 'card' ? 0.95 : 1.4));
    camera.lookAt(head.x, lookY, head.z);
    host.innerHTML = ''; host.appendChild(renderer.domElement);
    renderer.domElement.className = 'human-canvas';
    const fit = () => { const w = host.clientWidth || 300, h = host.clientHeight || 400; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    fit(); new ResizeObserver(fit).observe(host);
    raf = requestAnimationFrame(frame);
    return api;
  });
  api.ready.catch(() => { if (alive) host.innerHTML = '<div class="human-load"><span>Could not load the video. Check the internet connection.</span></div>'; });

  const qTmp = new THREE.Quaternion(), eTmp = new THREE.Euler();
  function turn(name, x, y, z) { const b = bones[name]; if (!b || !rest[name]) return; eTmp.set(x, y, z); qTmp.setFromEuler(eTmp); b.quaternion.copy(rest[name]).multiply(qTmp); }

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    // Do not draw when the screen is hidden or covered by another page.
    if (document.hidden || !host.isConnected || host.closest('.page.under')) return;
    const t = now / 1000;
    // Gaze
    if (now > nextGaze) {
      gazeT = state === 'thinking' ? { x: -0.35, y: 0.4 } : state === 'speaking' && Math.random() < 0.3 ? { x: (Math.random() < 0.5 ? -1 : 1) * 0.35, y: Math.random() * 0.2 } : { x: (Math.random() - 0.5) * 0.18, y: (Math.random() - 0.5) * 0.12 };
      nextGaze = now + 900 + Math.random() * 2400;
    }
    gaze.x += (gazeT.x - gaze.x) * 0.3; gaze.y += (gazeT.y - gaze.y) * 0.3;
    setW('eyeLookOutLeft', Math.max(0, gaze.x)); setW('eyeLookInRight', Math.max(0, gaze.x));
    setW('eyeLookInLeft', Math.max(0, -gaze.x)); setW('eyeLookOutRight', Math.max(0, -gaze.x));
    setW('eyeLookUpLeft', Math.max(0, gaze.y)); setW('eyeLookUpRight', Math.max(0, gaze.y));
    setW('eyeLookDownLeft', Math.max(0, -gaze.y)); setW('eyeLookDownRight', Math.max(0, -gaze.y));
    // Blink
    if (now > nextBlink) { blinkUntil = now + 140; nextBlink = now + 2200 + Math.random() * 3600; if (Math.random() < 0.15) nextBlink = now + 300; }
    const bl = now < blinkUntil ? 1 : 0; setW('eyeBlinkLeft', bl); setW('eyeBlinkRight', bl);
    // Head and body
    emph *= 0.9; browUp *= 0.95;
    let nodV = 0; if (nod) { const p = (now - nod.t) / 560; if (p >= 1) nod = null; else nodV = Math.sin(p * Math.PI) * 0.09 * nod.a; }
    const pitch = Math.sin(t * 0.8) * 0.018 + nodV + emph * 0.03 + (state === 'thinking' ? -0.05 : 0);
    const yaw = Math.sin(t * 0.43) * 0.05 + (state === 'thinking' ? 0.1 : 0);
    const roll = Math.sin(t * 0.61 + 1) * 0.025 + (state === 'listening' ? 0.06 : 0);
    turn('Head', pitch, yaw, roll); turn('Neck', pitch * 0.4, yaw * 0.4, roll * 0.3);
    turn('Spine2', Math.sin(t * 1.3) * 0.012, Math.sin(t * 0.37) * 0.015, 0); turn('Spine1', 0, 0, Math.sin(t * 0.5) * 0.01);
    // Expression
    const talking = !!speech;
    const smile = talking ? 0.18 : mood === 'happy' ? 0.42 : mood === 'concern' ? 0 : 0.22;
    ease('mouthSmileLeft', smile, 0.08); ease('mouthSmileRight', smile, 0.08);
    ease('cheekSquintLeft', smile * 0.4, 0.08); ease('cheekSquintRight', smile * 0.4, 0.08);
    ease('browInnerUp', Math.min(1, browUp * 0.5 + (mood === 'concern' ? 0.45 : 0) + (state === 'listening' ? 0.12 : 0) + (mood === 'surprise' ? 0.5 : 0)), 0.15);
    ease('browOuterUpLeft', browUp * 0.35 + (mood === 'surprise' ? 0.4 : 0), 0.15); ease('browOuterUpRight', browUp * 0.35 + (mood === 'surprise' ? 0.4 : 0), 0.15);
    ease('mouthFrownLeft', mood === 'concern' ? 0.25 : 0, 0.1); ease('mouthFrownRight', mood === 'concern' ? 0.25 : 0, 0.1);
    // Lips
    const v = talking ? currentViseme(now) : null;
    for (const name of VIS) ease(name, name === v ? 1 : 0, 0.5);
    ease('jawOpen', v === 'viseme_aa' ? 0.18 : v === 'viseme_O' ? 0.12 : 0, 0.4);
    renderer.render(scene, camera);
  }
  return api;
}

// Clone a skinned model so each screen gets its own skeleton (three's SkeletonUtils.clone, inlined).
function cloneSkinned(source) {
  const sourceLookup = new Map(), cloneLookup = new Map();
  const clone = source.clone();
  parallel(source, clone, (a, b) => { sourceLookup.set(b, a); cloneLookup.set(a, b); });
  clone.traverse(node => {
    if (!node.isSkinnedMesh) return;
    const src = sourceLookup.get(node);
    node.skeleton = src.skeleton.clone();
    node.bindMatrix.copy(src.bindMatrix);
    node.skeleton.bones = src.skeleton.bones.map(b => cloneLookup.get(b));
    node.bind(node.skeleton, node.bindMatrix);
    if (node.morphTargetInfluences) node.morphTargetInfluences = node.morphTargetInfluences.slice();
  });
  return clone;
}
function parallel(a, b, cb) { cb(a, b); for (let i = 0; i < a.children.length; i++) parallel(a.children[i], b.children[i], cb); }
