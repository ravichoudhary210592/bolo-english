// Voice in and out: text-to-speech, microphone capture, on-device transcription, AI partner bridge.
import { S, save } from './store.js';

/* ---------- Text to speech (built-in iPhone voices, offline) ---------- */
let voices = [];
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = speechSynthesis.getVoices().filter(v => /^en[-_]/i.test(v.lang));
}
if ('speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.addEventListener('voiceschanged', loadVoices);
}
export function englishVoices() { if (!voices.length) loadVoices(); return voices; }
// Events for the animated faces: 'start', 'boundary' (each word), 'end'.
export const speechEvents = new EventTarget();
const FEMALE = /samantha|ava|allison|susan|zoe|nicky|karen|moira|tessa|kate|serena|fiona|veena|isha|sangeeta|martha|catherine|stephanie|joelle|noelle|shelley|sandy|flo|kathy|princess|victoria|aria|zira|jenny|hazel|sonia|libby|female|woman/i;
const MALE = /daniel|alex|tom|fred|aaron|arthur|oliver|rishi|evan|nathan|gordon|lee|jamie|malcolm|eddy|reed|rocko|grandpa|albert|ralph|junior|david|mark|guy|ryan|george|male|\bman\b/i;
export function voiceGender(v) { const n = v.name + ' ' + v.voiceURI; return FEMALE.test(n) ? 'f' : MALE.test(n) ? 'm' : ''; }
// If the learner picked a specific voice, partners are chosen to match it.
export function forcedGender() {
  const chosen = englishVoices().find(v => v.voiceURI === S.settings.voice);
  return chosen ? voiceGender(chosen) : '';
}
function pickVoice(gender) {
  let list = englishVoices();
  if (!list.length) return null;
  const chosen = list.find(v => v.voiceURI === S.settings.voice);
  if (chosen) return chosen;
  // Prefer a voice in the accent the learner chose (Indian, British or Australian English).
  const want = { in: /^en[-_]IN/i, uk: /^en[-_]GB/i, au: /^en[-_]AU/i }[S.settings.accent || 'in'];
  if (want) { const local = list.filter(v => want.test(v.lang)); if (local.length) list = local; }
  if (gender) { const same = list.filter(v => voiceGender(v) === gender); if (same.length) list = same; }
  // The downloadable Premium / Enhanced iPhone voices sound far more human than the compact defaults.
  const human = list.find(v => /premium/i.test(v.name + v.voiceURI)) || list.find(v => /enhanced/i.test(v.name + v.voiceURI)) || list.find(v => /natural|neural/i.test(v.name));
  if (human) return human;
  const pref = gender === 'm' ? ['Rishi', 'Daniel', 'Lee', 'Aaron', 'Arthur', 'Alex', 'Rishi', 'Microsoft David', 'Microsoft Mark', 'Google UK English Male']
    : ['Isha', 'Veena', 'Kate', 'Serena', 'Karen', 'Samantha', 'Ava', 'Allison', 'Google US English', 'Microsoft Aria', 'Microsoft Zira'];
  for (const p of pref) { const v = list.find(x => x.name.includes(p)); if (v) return v; }
  return list.find(v => /en[-_]US/i.test(v.lang)) || list[0];
}
let speakToken = 0;
/* ---------- Shared audio output (also used by the listener) ---------- */
let sharedCtx = null;
export async function audioCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new AC();
  if (sharedCtx.state === 'suspended') await Promise.race([sharedCtx.resume(), new Promise(r => setTimeout(r, 600))]);
  return sharedCtx;
}

/* ---------- Neural voices on the phone: Piper (processor) and Kokoro (graphics chip) ---------- */
export const VOICES = { f: 'en_US-hfc_female-medium', m: 'en_US-hfc_male-medium' };
export const NATURAL_MB = 120;
export const KOKORO_MB = 310;
export const hasWebGPU = () => !!(navigator.gpu);

function makeEngine(name, file, packValue, loadMsg) {
  const url = new URL(file, import.meta.url);
  const eng = { name, worker: null, seq: 0, pending: new Map(), loaded: false, loading: null, onProgress: null };
  eng.ensure = () => {
    if (eng.worker) return eng.worker;
    eng.worker = new Worker(url, { type: 'module' });
    eng.worker.onmessage = e => {
      const d = e.data;
      if (d.type === 'progress') { if (eng.onProgress) eng.onProgress(d); return; }
      const p = eng.pending.get(d.id); if (!p) return;
      eng.pending.delete(d.id);
      if (d.type === 'error') p.reject(new Error(d.message)); else p.resolve(d);
    };
    eng.worker.onerror = e => { const err = new Error(e.message || 'Voice engine stopped'); eng.pending.forEach(p => p.reject(err)); eng.pending.clear(); eng.worker = null; eng.loaded = false; for (const k of [...gens.keys()]) if (k.startsWith(name + '|')) gens.delete(k); };
    return eng.worker;
  };
  eng.call = msg => { const w = eng.ensure(); const id = ++eng.seq; return new Promise((resolve, reject) => { eng.pending.set(id, { resolve, reject }); w.postMessage({ ...msg, id }); }); };
  Object.defineProperty(eng, 'installed', { get: () => S.packs[name] === packValue });
  eng.load = onProgress => {
    if (eng.loaded) return Promise.resolve(true);
    if (onProgress) eng.onProgress = onProgress;
    if (eng.loading) return eng.loading;
    eng.loading = eng.call(loadMsg()).then(() => { eng.loaded = true; S.packs[name] = packValue; save(); return true; }).finally(() => { eng.loading = null; });
    return eng.loading;
  };
  eng.warm = () => { if (eng.installed && !eng.loaded && !eng.loading) eng.load().catch(() => {}); };
  eng.remove = async () => {
    try { await eng.call({ type: 'remove' }); } catch (e) { /* ignore */ }
    if (eng.worker) { eng.worker.terminate(); eng.worker = null; }
    S.packs[name] = ''; eng.loaded = false; save();
    if (name === 'kokoro') try { const c = await caches.open('transformers-cache'); for (const k of await c.keys()) if (/Kokoro/i.test(k.url)) await c.delete(k); } catch (e) { /* ignore */ }
  };
  return eng;
}
// Piper keeps its own pack name ('tts') so voices downloaded in 2.1 are still recognised.
export const piper = makeEngine('tts', './tts-worker.js', 'piper-hfc', () => ({ type: 'load', voices: [VOICES.f, VOICES.m] }));
export const kokoro = makeEngine('kokoro', './kokoro-worker.js', 'kokoro-webgpu', () => ({ type: 'load' }));
const engineFor = setting => (setting === 'kokoro' ? kokoro : setting === 'phone' ? null : piper);

// The voice engine in use (Settings → Voice). Same controls as before, so other screens need not care which.
export const natural = {
  get engine() { return engineFor(S.settings.voiceEngine); },
  get installed() { const e = this.engine; return !!e && e.installed; },
  get active() { return this.installed; },
  get loaded() { const e = this.engine; return !!e && e.loaded; },
  set onProgress(f) { piper.onProgress = f; },
  load(onProgress) { return (this.engine || piper).load(onProgress); },
  warm() { const e = this.engine; if (e) e.warm(); },
  remove() { return (this.engine || piper).remove(); },
};

// Made sentences, kept so a line said again (or prepared in advance) plays at once.
const gens = new Map();
function synth(eng, text, voice, prio) {
  const key = eng.name + '|' + voice + '|' + text;
  const have = gens.get(key);
  if (have) { if (!prio && have.prio && !have.done) { have.prio = 0; eng.ensure().postMessage({ type: 'gen', text, voice, prio: 0, id: -1 }); } return have.p; }
  const entry = { prio };
  entry.p = eng.call({ type: 'gen', text, voice, prio }).then(r => { entry.done = true; return r; }, err => { gens.delete(key); throw err; });
  gens.set(key, entry);
  if (gens.size > 200) gens.delete(gens.keys().next().value);
  return entry.p;
}
const split = text => {
  const parts = (text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) || [text]).map(s => s.trim()).filter(Boolean);
  return parts.flatMap(s => s.length > 150 ? s.split(/(?<=[—;:])\s+/) : [s]);
};
const voiceOf = (eng, opts) => eng === kokoro ? (opts.kv || (opts.gender === 'm' ? 'am_michael' : 'af_heart')) : (opts.gender === 'm' ? VOICES.m : VOICES.f);
// Prepare lines that will probably be said next (while the learner is talking).
export function prefetch(texts, opts = {}) {
  const eng = natural.engine;
  if (!eng || !eng.loaded) return;
  const voice = voiceOf(eng, opts);
  for (const t of texts) if (t) for (const p of split(t)) synth(eng, p, voice, 1).catch(() => {});
}
export function dropPrefetch() { for (const e of [piper, kokoro]) if (e.worker) e.worker.postMessage({ type: 'drop' }); }
const wordMsEst = w => 90 + w.replace(/[^a-z]/gi, '').length * 62;
function estimate(text) { let t = 0; const re = /[A-Za-z'’]+|[,.!?;:—-]/g; let m; while ((m = re.exec(text))) { const tok = m[0]; if (/^[,;:—-]$/.test(tok)) t += 170; else if (/^[.!?]$/.test(tok)) t += 300; else t += wordMsEst(tok); } return Math.max(200, t); }
const liveSources = new Set();
function stopNatural() { liveSources.forEach(s => { try { s.onended = null; s.stop(); } catch (e) { /* ignore */ } }); liveSources.clear(); }

async function speakNatural(eng, text, opts, my) {
  const ctx = await audioCtx();
  const voice = voiceOf(eng, opts);
  const rateMul = Math.max(0.75, Math.min(1.25, opts.rate || S.settings.rate || 1));
  let offset = 0;
  const t0 = performance.now();
  const jobs = split(text).map(p => { const at = text.indexOf(p, offset); offset = at >= 0 ? at + p.length : offset; return { p, at: Math.max(0, at), job: synth(eng, p, voice, 0) }; });
  let tEnd = ctx.currentTime, first = true;
  for (const j of jobs) {
    let r;
    try { r = await j.job; } catch (e) { if (first) throw e; break; }
    if (my !== speakToken) return false;
    if (first && opts.onFirst) opts.onFirst(performance.now() - t0);
    const buf = ctx.createBuffer(1, r.audio.length, r.rate); buf.copyToChannel(r.audio, 0);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rateMul; src.connect(ctx.destination);
    const dur = buf.duration / rateMul;
    const start = Math.max(ctx.currentTime + 0.03, tEnd);
    src.start(start); tEnd = start + dur; liveSources.add(src); src.onended = () => liveSources.delete(src);
    // Tell the face what is being said and how long it takes, so the lips follow the real audio.
    const lead = Math.max(0, (start - ctx.currentTime) * 1000), durMs = dur * 1000;
    const rate = estimate(j.p) / Math.max(200, durMs - 100);
    setTimeout(() => {
      if (my !== speakToken) return;
      speechEvents.dispatchEvent(new CustomEvent('start', { detail: { text: j.p, rate, t: performance.now() } }));
      let t = 0; const re = /[A-Za-z'’]+|[,.!?;:—-]/g; let m;
      while ((m = re.exec(j.p))) {
        const tok = m[0];
        if (/^[,;:—-]$/.test(tok)) { t += 170 / rate; continue; } if (/^[.!?]$/.test(tok)) { t += 300 / rate; continue; }
        const i = j.at + m.index;
        setTimeout(() => { if (my === speakToken) speechEvents.dispatchEvent(new CustomEvent('boundary', { detail: { i, name: 'caption', text } })); }, t);
        t += wordMsEst(tok) / rate;
      }
    }, lead);
    first = false;
  }
  await new Promise(r => setTimeout(r, Math.max(0, (tEnd - ctx.currentTime) * 1000) + 60));
  return my === speakToken;
}

export function stopSpeaking() { speakToken++; try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } stopNatural(); speechEvents.dispatchEvent(new Event('end')); }
// opts: { gender, kv, rate, engine ('phone' | 'tts' | 'kokoro' to force one, e.g. in the Voice lab), voiceURI, onFirst(ms) }
export function speak(text, opts = {}) {
  if (!text) return Promise.resolve(false);
  const eng = opts.engine ? (opts.engine === 'kokoro' ? kokoro : opts.engine === 'tts' ? piper : null) : natural.engine;
  if (eng && (eng.installed || opts.engine)) {
    stopSpeaking();
    const my = speakToken;
    if (!eng.loaded) { const l = eng.load(); if (!opts.engine) l.catch(() => {}); else return l.then(() => speak(text, opts)); }
    if (eng.loaded) return speakNatural(eng, text, opts, my).then(ok => { if (my === speakToken) speechEvents.dispatchEvent(new Event('end')); return ok; })
      .catch(err => { if (opts.engine) throw err; return speakPhone(text, opts); });
  }
  return speakPhone(text, opts);
}
function speakPhone(text, opts = {}) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window) || !text) return resolve(false);
    stopSpeaking();
    const my = speakToken;
    const u = new SpeechSynthesisUtterance(text);
    const t0 = performance.now();
    const v = (opts.voiceURI && englishVoices().find(x => x.voiceURI === opts.voiceURI)) || pickVoice(opts.gender || 'f');
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = opts.rate || S.settings.rate || 1;
    if (opts.pitch) u.pitch = opts.pitch;
    let done = false;
    const finish = ok => { if (done) return; done = true; clearTimeout(timer); if (my === speakToken) speechEvents.dispatchEvent(new Event('end')); resolve(ok && my === speakToken); };
    let started = false;
    const begin = () => { if (started || my !== speakToken) return; started = true; if (opts.onFirst) opts.onFirst(performance.now() - t0); speechEvents.dispatchEvent(new CustomEvent('start', { detail: { text, rate: u.rate, t: performance.now() } })); };
    u.onstart = begin;
    u.onboundary = e => { begin(); speechEvents.dispatchEvent(new CustomEvent('boundary', { detail: { i: e.charIndex, n: e.charLength || 0, name: e.name, text } })); };
    setTimeout(begin, 120); // some iOS versions never fire 'start'
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    // iOS sometimes never fires 'end'; never let the app hang on it.
    const timer = setTimeout(() => finish(true), 4000 + (text.split(/\s+/).length / (2.2 * u.rate)) * 1000);
    try { speechSynthesis.speak(u); } catch (e) { finish(false); }
  });
}
// Speak a reply sentence by sentence while it is still being written (AI partner).
// push(sentence, meta) queues a sentence; opts.onSentence(meta) fires as each one starts.
export function speakStream(opts = {}) {
  stopSpeaking();
  let chain = Promise.resolve(true), cancelled = false;
  return {
    push(s, meta) {
      if (cancelled || !s) return;
      prefetch([s], opts);
      chain = chain.then(() => { if (cancelled) return false; if (opts.onSentence) opts.onSentence(meta); return speak(s, opts); });
    },
    done() { return chain; },
    cancel() { cancelled = true; stopSpeaking(); },
  };
}
// How human an iPhone voice is, from its identifier.
export function voiceQuality(v) { const s = (v.voiceURI + ' ' + v.name).toLowerCase(); return s.includes('premium') ? 'premium' : s.includes('enhanced') ? 'enhanced' : 'compact'; }

/* ---------- One microphone for the whole session ---------- */
// iPhone asks for permission every time a page opens the mic. So open it once and keep it:
// the question appears at most once per launch instead of before every answer.
let micStream = null, micPending = null;
export function getMic() {
  if (micStream && micStream.getAudioTracks().some(t => t.readyState === 'live')) return Promise.resolve(micStream);
  if (micPending) return micPending;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('Microphone is not available in this browser.'));
  micPending = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    .then(st => { micStream = st; return st; }).finally(() => { micPending = null; });
  return micPending;
}

/* ---------- Microphone capture as 16 kHz PCM ---------- */
export class Recorder {
  constructor() { this.level = 0; this.noise = 0.02; this.talking = false; this.chunks = []; this.active = false; }
  async start() {
    this.stream = await getMic();
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    if (this.ctx.state === 'suspended') {
      await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 600))]);
      if (this.ctx.state !== 'running') { // iOS refuses audio that was not started by a tap
        try { this.ctx.close(); } catch (e) { /* ignore */ }
        throw new Error('needs-tap');
      }
    }
    this.rate = this.ctx.sampleRate;
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    this.node.onaudioprocess = ev => {
      const d = ev.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(d));
      let s = 0;
      for (let i = 0; i < d.length; i += 8) s += d[i] * d[i];
      const raw = Math.sqrt(s / (d.length / 8));
      this.level = Math.min(1, raw * 6);
      // Adaptive voice detection: follow the room's background noise and call it speech only when clearly above it.
      this.noise = raw < this.noise ? raw * 0.5 + this.noise * 0.5 : this.noise * 0.995 + raw * 0.005;
      this.talking = raw > Math.max(0.012, this.noise * 2.6);
    };
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.src.connect(this.node);
    this.node.connect(mute);
    mute.connect(this.ctx.destination);
    this.started = performance.now();
    this.active = true;
  }
  elapsed() { return this.active ? (performance.now() - this.started) / 1000 : 0; }
  async stop() {
    if (!this.active) return null;
    this.active = false;
    const duration = (performance.now() - this.started) / 1000;
    try { this.node.disconnect(); this.src.disconnect(); } catch (e) { /* ignore */ }
    try { await this.ctx.close(); } catch (e) { /* ignore */ }
    let len = 0;
    for (const c of this.chunks) len += c.length;
    const full = new Float32Array(len);
    let o = 0;
    for (const c of this.chunks) { full.set(c, o); o += c.length; }
    this.chunks = [];
    const pcm = resample(full, this.rate, 16000);
    return { pcm, duration, blob: wavBlob(pcm, 16000) };
  }
  cancel() { if (this.active) this.stop(); }
}

function resample(data, from, to) {
  if (from === to) return data;
  const ratio = from / to;
  const n = Math.floor(data.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(data.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += data[j];
    out[i] = b > a ? s / (b - a) : data[a] || 0;
  }
  return out;
}

function wavBlob(pcm, rate) {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const x = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/* ---------- Worker bridge shared by speech recognition and the AI partner ---------- */
class Bridge {
  constructor(url) { this.url = url; this.worker = null; this.pending = new Map(); this.seq = 0; this.onProgress = null; this.onToken = null; }
  ensure() {
    if (this.worker) return;
    this.worker = new Worker(this.url, { type: 'module' });
    this.worker.onmessage = e => {
      const d = e.data;
      if (d.type === 'progress') { if (this.onProgress) this.onProgress(d); return; }
      if (d.type === 'token') { if (this.onToken) this.onToken(d.text); return; }
      const p = this.pending.get(d.id);
      if (!p) return;
      this.pending.delete(d.id);
      if (d.type === 'error') p.reject(new Error(d.message)); else p.resolve(d);
    };
    this.worker.onerror = e => {
      const err = new Error(e.message || 'The engine stopped unexpectedly.');
      this.pending.forEach(p => p.reject(err));
      this.pending.clear();
      this.reset();
    };
  }
  call(msg, transfer) {
    this.ensure();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...msg, id }, transfer || []);
    });
  }
  reset() { if (this.worker) { this.worker.terminate(); this.worker = null; } }
}

export const STT_MODELS = {
  'onnx-community/moonshine-tiny-ONNX': { label: 'Fast', size: '27 MB' },
  'onnx-community/moonshine-base-ONNX': { label: 'More accurate', size: '60 MB' },
  'onnx-community/whisper-base.en': { label: 'Classic (slow)', size: '77 MB' },
};
export const LLM_MODELS = {
  'onnx-community/Qwen2.5-0.5B-Instruct': { label: 'Compact partner', size: '483 MB' },
  'onnx-community/Llama-3.2-1B-Instruct-q4f16': { label: 'Smarter partner', size: '1.2 GB' },
};

const sttBridge = new Bridge(new URL('./stt-worker.js', import.meta.url));
const llmBridge = new Bridge(new URL('./llm-worker.js', import.meta.url));

export const stt = {
  loaded: false, loading: null,
  get installed() { return !!S.packs.stt && S.packs.stt === S.settings.sttModel; },
  async load(onProgress) {
    if (this.loaded === S.settings.sttModel) return true;
    if (this.loading) { sttBridge.onProgress = onProgress || sttBridge.onProgress; return this.loading; }
    sttBridge.onProgress = onProgress || null;
    const model = S.settings.sttModel;
    this.loading = sttBridge.call({ type: 'load', model }).then(() => {
      this.loaded = model; S.packs.stt = model; save(); return true;
    }).finally(() => { this.loading = null; });
    return this.loading;
  },
  async transcribe(pcm) {
    await this.load();
    const copy = new Float32Array(pcm);
    const r = await sttBridge.call({ type: 'transcribe', pcm: copy }, [copy.buffer]);
    return cleanTranscript(r.text);
  },
  // Warm the model in the background once it is installed, so the first answer is fast.
  warm() { if (this.installed && !this.loaded && !this.loading) this.load().catch(() => {}); },
};

function cleanTranscript(t) {
  t = (t || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(you|thank you\.?|thanks for watching\.?|\.)$/i.test(t)) return ''; // typical output for silence
  return t;
}

export const llm = {
  loaded: false, loading: null,
  get supported() { return 'gpu' in navigator; },
  get installed() { return !!S.packs.llm && S.packs.llm === S.settings.llmModel; },
  async load(onProgress) {
    if (this.loaded === S.settings.llmModel) return true;
    if (this.loading) return this.loading;
    llmBridge.onProgress = onProgress || null;
    const model = S.settings.llmModel;
    this.loading = llmBridge.call({ type: 'load', model }).then(() => {
      this.loaded = model; S.packs.llm = model; save(); return true;
    }).catch(err => { llmBridge.reset(); throw err; }).finally(() => { this.loading = null; });
    return this.loading;
  },
  async chat(messages, onToken, maxTokens) {
    await this.load();
    llmBridge.onToken = onToken || null;
    const r = await llmBridge.call({ type: 'chat', messages, maxTokens });
    return r.text;
  },
  unload() { llmBridge.reset(); this.loaded = false; },
};

export async function removePack(kind) {
  if (kind === 'llm') { llm.unload(); S.packs.llm = ''; } else { sttBridge.reset(); stt.loaded = false; S.packs.stt = ''; }
  save();
  // Model files live in the transformers.js cache; clear the ones for this kind.
  try {
    const cache = await caches.open('transformers-cache');
    const keys = await cache.keys();
    const pat = kind === 'llm' ? /Qwen|Llama/i : /whisper|moonshine/i;
    await Promise.all(keys.filter(k => pat.test(k.url)).map(k => cache.delete(k)));
  } catch (e) { /* ignore */ }
}
