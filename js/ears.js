// Hearing the learner, as fast as a person would.
//  'apple' — the iPhone's own speech recognition (Web Speech API): words appear while you speak and the
//            answer is ready the moment you stop. No key, no account.
//  'local' — the on-phone Moonshine model with voice detection; it transcribes in pieces while you talk,
//            so only the last second or two is left when you stop. Works offline.
// The app tries 'apple' first and switches to 'local' by itself if the iPhone does not answer.
import { S, save } from './store.js';
import { getMic, stt } from './speech.js';

const SRC = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const standalone = () => window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
const where = () => (standalone() ? 'app' : 'tab');

// Words that mean "I have not finished my sentence" — wait a little longer after them.
const HOLD = new Set('and but so because cause or um uh er erm hmm like the a an to of my your our his her their is was are were be i with for in on at that which if when then also just very really maybe actually basically think'.split(' '));
const SPEED = { quick: 650, natural: 950, relaxed: 1500 };

// In the 2-minute challenge people pause to think mid-story; wait longer before answering.
let slow = false;
export function setSlow(v) { slow = !!v; }
export function endDelay(text) {
  const base = (SPEED[S.settings.replySpeed || 'natural'] || 950) * (slow ? 2.4 : 1);
  const words = (text || '').toLowerCase().replace(/[^a-z' ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return base * 2;
  const last = words[words.length - 1];
  if (HOLD.has(last)) return Math.min(3200, base * 2.3);
  if (words.length < 3) return base * 1.35;
  return base;
}

export function appleAvailable() {
  if (!SRC() || S.settings.ears === 'local') return false;
  const b = (S.earsBroken || {})[where()];
  return !(b && Date.now() - b < 3 * 86400000);
}
export function markAppleBroken(why) {
  S.earsBroken = { ...(S.earsBroken || {}), [where()]: Date.now() };
  S.earsWhy = why || '';
  save();
}
export function engineName() { return appleAvailable() ? 'apple' : 'local'; }
export const localReady = () => stt.installed;

// Join recognition results. iOS sometimes repeats the whole sentence in each new result; drop those repeats.
function joinResults(results) {
  const parts = [];
  for (let i = 0; i < results.length; i++) {
    const t = (results[i][0] && results[i][0].transcript || '').trim();
    if (!t) continue;
    const prev = parts[parts.length - 1];
    const a = t.toLowerCase(), b = prev ? prev.toLowerCase() : '';
    if (prev && a.startsWith(b)) parts[parts.length - 1] = t;
    else if (prev && b.startsWith(a)) continue;
    else parts.push(t);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/* ---------------- Apple speech recognition ---------------- */
class AppleEars {
  constructor(on) { this.on = on; this.kind = 'apple'; }
  start() {
    this.text = ''; this.first = 0; this.lastChange = 0; this.done = false; this.active = true; this.restarts = 0; this.gotAudio = false; this.gotResult = false;
    this.startedAt = performance.now();
    this.open();
    clearInterval(this.tick);
    this.tick = setInterval(() => this.check(), 90);
    // If the iPhone never even opens the microphone for recognition, it is not working in this mode.
    clearTimeout(this.watch);
    this.watch = setTimeout(() => { if (this.active && !this.gotAudio && !this.gotResult) this.broken('no-audio'); }, 3500);
  }
  open() {
    const SR = SRC();
    const r = new SR();
    this.rec = r;
    r.lang = S.settings.recLang || 'en-IN';
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    r.onaudiostart = () => { this.gotAudio = true; this.on.ready && this.on.ready(); };
    r.onstart = () => { this.gotAudio = true; this.on.ready && this.on.ready(); };
    r.onspeechstart = () => { this.on.speech && this.on.speech(true); this.heardAt = this.heardAt || performance.now(); };
    r.onresult = e => {
      if (!this.active || r !== this.rec) return;
      this.gotResult = true;
      const t = joinResults(e.results);
      const full = (this.prefix ? this.prefix + ' ' : '') + t;
      if (full && full !== this.text) {
        this.text = full.trim();
        const now = performance.now();
        if (!this.first) this.first = now;
        this.lastChange = now;
        this.on.interim && this.on.interim(this.text);
        this.on.speech && this.on.speech(true);
      }
    };
    r.onerror = e => {
      if (r !== this.rec) return;
      const err = e.error || '';
      if (err === 'no-speech' || err === 'aborted') return;
      if (/not-allowed|service-not-allowed|audio-capture|language-not-supported|network/.test(err)) {
        if (err === 'not-allowed' && !this.gotAudio) return this.fail('mic-denied');
        return this.broken(err);
      }
    };
    r.onend = () => {
      if (r !== this.rec || !this.active || this.done) return;
      // iOS stops listening on its own after a pause or a minute. Keep what we have and listen on.
      if (this.text && performance.now() - this.lastChange > endDelay(this.text) * 0.7) return this.finish();
      if (++this.restarts > 8 && !this.gotResult) return this.broken('restarts');
      this.prefix = this.text;
      try { this.open(); } catch (e) { this.broken('restart'); }
    };
    try { r.start(); } catch (e) { setTimeout(() => { try { r.start(); } catch (err) { this.broken('start'); } }, 250); }
  }
  check() {
    if (!this.active || this.done) return;
    const now = performance.now();
    if (this.text && now - this.lastChange > endDelay(this.text)) return this.finish();
    if (this.heardAt && !this.gotResult && now - this.heardAt > 5000) return this.broken('no-results'); // mic on, nothing comes back
    if (now - this.startedAt > 90000) return this.finish();
  }
  finish() {
    if (this.done) return;
    this.done = true; this.active = false;
    clearInterval(this.tick); clearTimeout(this.watch);
    try { this.rec.abort(); } catch (e) { /* ignore */ }
    const text = this.text.trim();
    const dur = this.first ? Math.max(0.8, (this.lastChange - this.first) / 1000 + 0.6) : 0;
    if (!text) { this.on.empty && this.on.empty(); return; }
    this.on.final && this.on.final({ text, duration: dur, pcm: null, blob: null, typed: false, engine: 'apple' });
  }
  now() { if (this.text) this.finish(); }
  stop() { this.active = false; this.done = true; clearInterval(this.tick); clearTimeout(this.watch); try { this.rec && this.rec.abort(); } catch (e) { /* ignore */ } }
  broken(why) { if (this.done) return; this.stop(); markAppleBroken(why); this.on.fallback && this.on.fallback(why); }
  fail(why) { this.stop(); this.on.error && this.on.error(why); }
}

/* ---------------- On-phone Moonshine with streaming pieces ---------------- */
let sharedCtx = null;
async function audioCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new AC();
  if (sharedCtx.state === 'suspended') await Promise.race([sharedCtx.resume(), new Promise(r => setTimeout(r, 600))]);
  return sharedCtx;
}
export async function unlockAudio() {
  try { const c = await audioCtx(); const b = c.createBuffer(1, 1, 22050); const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(); } catch (e) { /* ignore */ }
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* ignore */ }
}

class LocalEars {
  constructor(on) { this.on = on; this.kind = 'local'; this.noise = 0.015; }
  async start() {
    this.active = true; this.done = false;
    this.pieces = []; this.chain = Promise.resolve(); this.seg = []; this.pre = []; this.all = [];
    this.heard = 0; this.quiet = 0; this.speechSec = 0; this.first = 0; this.lastVoice = 0; this.segVoice = 0; this.text = '';
    try {
      const stream = await getMic();
      const ctx = await audioCtx();
      if (!this.active) return;
      this.ctx = ctx; this.rate = ctx.sampleRate;
      this.src = ctx.createMediaStreamSource(stream);
      this.node = ctx.createScriptProcessor(2048, 1, 1);
      const sink = ctx.createGain(); sink.gain.value = 0;
      this.src.connect(this.node); this.node.connect(sink); sink.connect(ctx.destination);
      this.node.onaudioprocess = ev => this.onAudio(ev.inputBuffer.getChannelData(0));
      this.startedAt = performance.now();
      this.on.ready && this.on.ready();
      stt.load().catch(() => {});
    } catch (err) {
      this.stop();
      this.on.error && this.on.error(/denied|NotAllowed/i.test(String(err)) ? 'mic-denied' : String(err.message || err));
    }
  }
  onAudio(d) {
    if (!this.active || this.done) return;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i];
    const lvl = Math.sqrt(s / (d.length / 4));
    this.noise = lvl < this.noise ? lvl * 0.4 + this.noise * 0.6 : this.noise * 0.997 + lvl * 0.003;
    const talking = lvl > Math.max(0.011, this.noise * 2.4);
    const dt = d.length / this.rate;
    this.on.level && this.on.level(Math.min(1, lvl * 9), talking);
    // 16 kHz copy of this block
    const ratio = this.rate / 16000, n = Math.floor(d.length / ratio), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.floor(i * ratio), b = Math.min(d.length, Math.floor((i + 1) * ratio)); let v = 0; for (let j = a; j < b; j++) v += d[j]; out[i] = b > a ? v / (b - a) : 0; }
    const now = performance.now();
    if (!this.heard) {
      this.pre.push(out); if (this.pre.length > 4) this.pre.shift();
      if (talking) { this.heard = now; this.first = now; this.seg = this.pre.slice(); this.all = this.pre.slice(); this.pre = []; this.on.speech && this.on.speech(true); }
      else if (now - this.startedAt > 15000) { this.finish(); }
      return;
    }
    this.seg.push(out); this.all.push(out);
    if (talking) { this.quiet = 0; this.lastVoice = now; this.speechSec += dt; this.segVoice += dt; this.on.speech && this.on.speech(true); }
    else this.quiet += dt;
    const segLen = this.seg.length * (out.length / 16000);
    // A short breath mid-sentence: transcribe what we have so far in the background.
    if (this.quiet > 0.32 && segLen > 1.6 && this.segVoice > 0.5) this.flush();
    else if (segLen > 12) this.flush();
    const wait = endDelay(this.text) / 1000;
    if (this.quiet >= wait && this.speechSec > 0.25) this.finish();
    else if ((now - this.heard) / 1000 > 60) this.finish();
  }
  flush() {
    const seg = this.seg; this.seg = []; const voiced = this.segVoice; this.segVoice = 0;
    if (!seg.length || voiced < 0.2) return;
    let len = 0; for (const c of seg) len += c.length;
    const pcm = new Float32Array(len); let o = 0; for (const c of seg) { pcm.set(c, o); o += c.length; }
    const idx = this.pieces.length; this.pieces.push('');
    this.chain = this.chain.then(() => stt.transcribe(pcm)).then(t => {
      this.pieces[idx] = t || '';
      this.text = this.pieces.join(' ').replace(/\s+/g, ' ').trim();
      if (this.text && !this.done) this.on.interim && this.on.interim(this.text);
    }).catch(() => {});
  }
  async finish() {
    if (this.done) return;
    this.done = true;
    this.flush();
    this.release();
    this.on.thinking && this.on.thinking();
    await this.chain;
    const text = this.pieces.join(' ').replace(/\s+/g, ' ').trim();
    if (!text) { this.on.empty && this.on.empty(); return; }
    let len = 0; for (const c of this.all) len += c.length;
    const pcm = new Float32Array(len); let o = 0; for (const c of this.all) { pcm.set(c, o); o += c.length; }
    this.all = [];
    this.on.final && this.on.final({ text, duration: Math.max(0.8, (this.lastVoice - this.first) / 1000 + 0.3), pcm, blob: wav(pcm), typed: false, engine: 'local' });
  }
  now() { if (this.heard) this.finish(); }
  release() { this.active = false; try { this.node && this.node.disconnect(); this.src && this.src.disconnect(); } catch (e) { /* ignore */ } }
  stop() { this.done = true; this.release(); }
}

function wav(pcm) {
  const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}

/* ---------------- One object the screens use ---------------- */
// on: { ready, speech(bool), level(v, talking), interim(text), thinking, final(result), empty, error(code), engine(kind) }
export class Ears {
  constructor(on) { this.on = on; this.cur = null; }
  get kind() { return this.cur ? this.cur.kind : engineName(); }
  async listen() {
    this.stop();
    const useApple = appleAvailable();
    if (!useApple && !stt.installed) { this.on.needPack && this.on.needPack(); return; }
    const on = {
      ...this.on,
      fallback: why => {
        this.on.engine && this.on.engine('local', why);
        if (!stt.installed) { this.on.needPack && this.on.needPack(); return; }
        this.cur = new LocalEars(on); this.cur.start();
      },
    };
    this.cur = useApple ? new AppleEars(on) : new LocalEars(on);
    this.on.engine && this.on.engine(this.cur.kind);
    this.cur.start();
  }
  now() { this.cur && this.cur.now(); }
  stop() { if (this.cur) { this.cur.stop(); this.cur = null; } }
}
