// Studio voice: the open-source Kokoro neural voice on the phone's graphics chip (WebGPU). No key; works offline
// once downloaded. Lines that must be said now jump ahead of lines being prepared in advance.
import { KokoroTTS } from 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null, loading = null, busy = false, seq = 0;
const jobs = [];

function progressReporter() {
  const files = {}; let last = 0;
  return p => {
    if (!p || !p.file || (p.status !== 'progress' && p.status !== 'done')) return;
    const f = files[p.file] || (files[p.file] = { loaded: 0, total: 0 });
    if (p.total) f.total = p.total;
    f.loaded = p.status === 'done' ? (f.total || f.loaded) : (p.loaded || 0);
    let loaded = 0, total = 0; for (const k in files) { loaded += files[k].loaded; total += files[k].total; }
    const now = Date.now(); if (now - last > 150 || p.status === 'done') { last = now; self.postMessage({ type: 'progress', loaded, total }); }
  };
}

async function pump() {
  if (busy) return;
  busy = true;
  while (jobs.length) {
    jobs.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
    const j = jobs.shift();
    try {
      if (!tts) await loading;
      const t0 = performance.now();
      const out = await tts.generate(j.text, { voice: j.voice || 'af_heart' });
      const ms = performance.now() - t0;
      const audio = out.audio instanceof Float32Array ? out.audio : new Float32Array(out.audio);
      j.ids.forEach((id, k) => { const a = k === j.ids.length - 1 ? audio : audio.slice(); self.postMessage({ type: 'audio', id, audio: a, rate: out.sampling_rate || 24000, ms }, [a.buffer]); });
    } catch (err) { j.ids.forEach(id => self.postMessage({ type: 'error', id, message: String(err && err.message || err) })); }
  }
  busy = false;
}

self.onmessage = async e => {
  const d = e.data;
  if (d.type === 'load') {
    if (!loading) loading = (async () => {
      if (!self.navigator || !navigator.gpu) throw new Error('no-webgpu');
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error('no-webgpu');
      const t = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'webgpu', progress_callback: progressReporter() });
      await t.generate('Hi there.', { voice: 'af_heart' }); // warm up the graphics chip
      tts = t; return t;
    })().catch(err => { loading = null; throw err; });
    loading.then(() => self.postMessage({ type: 'ready', id: d.id }), err => self.postMessage({ type: 'error', id: d.id, message: String(err && err.message || err) }));
    return;
  }
  if (d.type === 'gen') {
    const key = d.voice + '|' + d.text;
    const same = jobs.find(j => j.key === key);
    if (same) { same.ids.push(d.id); same.prio = Math.min(same.prio, d.prio || 0); return; }
    jobs.push({ key, text: d.text, voice: d.voice, prio: d.prio || 0, seq: ++seq, ids: [d.id] });
    pump();
    return;
  }
  if (d.type === 'drop') { for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].prio > 0) { jobs[i].ids.forEach(id => self.postMessage({ type: 'error', id, message: 'dropped' })); jobs.splice(i, 1); } }
};
