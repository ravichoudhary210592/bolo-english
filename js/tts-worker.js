// Natural voice: the open-source Piper neural voice engine, running on the phone. No key; works offline once the
// voice is downloaded (stored in the phone's private app storage). Lines the app will probably say next are made in
// advance, but anything that must be said now jumps the queue.
import * as piper from 'https://esm.sh/@mintplex-labs/piper-tts-web@1.0.5?deps=onnxruntime-web@1.18.0';

const jobs = []; // { key, text, voice, prio, ids: [] }
let busy = false;

function wavToFloat(buf) {
  const v = new DataView(buf);
  let rate = 22050, off = 12;
  while (off < v.byteLength - 8) {
    const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
    const size = v.getUint32(off + 4, true);
    if (id === 'fmt ') rate = v.getUint32(off + 12, true);
    if (id === 'data') {
      const n = Math.floor(size / 2), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = v.getInt16(off + 8 + i * 2, true) / 32768;
      return { audio: out, rate };
    }
    off += 8 + size + (size & 1);
  }
  throw new Error('Bad audio');
}

async function pump() {
  if (busy) return;
  busy = true;
  while (jobs.length) {
    jobs.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
    const j = jobs.shift();
    try {
      const wav = await piper.predict({ text: j.text, voiceId: j.voice });
      const { audio, rate } = wavToFloat(await wav.arrayBuffer());
      j.ids.forEach((id, k) => { const a = k === j.ids.length - 1 ? audio : audio.slice(); self.postMessage({ type: 'audio', id, audio: a, rate }, [a.buffer]); });
    } catch (err) { j.ids.forEach(id => self.postMessage({ type: 'error', id, message: String(err && err.message || err) })); }
  }
  busy = false;
}

let seq = 0;
self.onmessage = async e => {
  const d = e.data;
  if (d.type === 'load') {
    try {
      const have = await piper.stored().catch(() => []);
      for (const v of d.voices) if (!have.includes(v)) await piper.download(v, p => self.postMessage({ type: 'progress', loaded: p.loaded, total: p.total, voice: v }));
      // warm up the engine so the first real sentence is quick
      await piper.predict({ text: 'Hi.', voiceId: d.voices[0] });
      self.postMessage({ type: 'ready', id: d.id });
    } catch (err) { self.postMessage({ type: 'error', id: d.id, message: String(err && err.message || err) }); }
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
  if (d.type === 'drop') { for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].prio > 0) { jobs[i].ids.forEach(id => self.postMessage({ type: 'error', id, message: 'dropped' })); jobs.splice(i, 1); } return; }
  if (d.type === 'remove') { try { await piper.flush(); } catch (err) { /* ignore */ } self.postMessage({ type: 'ready', id: d.id }); }
};
