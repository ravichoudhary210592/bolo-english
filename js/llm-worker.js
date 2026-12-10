// The partner's AI brain: a small language model (Gemma 3 1B) running on the phone's graphics chip (WebGPU).
// No key, no account; works offline once downloaded. Replies stream token by token so speech can start early.
import { pipeline, env, TextStreamer, InterruptableStoppingCriteria } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

env.allowLocalModels = false;

let gen = null, loaded = '', loading = null;
const stopper = new InterruptableStoppingCriteria();
let queue = Promise.resolve();

function progressReporter() {
  const files = {}; let last = 0;
  return p => {
    if (!p || !p.file || (p.status !== 'progress' && p.status !== 'done')) return;
    const f = files[p.file] || (files[p.file] = { loaded: 0, total: 0 });
    if (p.total) f.total = p.total;
    f.loaded = p.status === 'done' ? (f.total || f.loaded) : (p.loaded || 0);
    let l = 0, t = 0; for (const k in files) { l += files[k].loaded; t += files[k].total; }
    const now = Date.now(); if (now - last > 150 || p.status === 'done') { last = now; self.postMessage({ type: 'progress', loaded: l, total: t }); }
  };
}

self.onmessage = e => {
  const d = e.data;
  if (d.type === 'stop') { stopper.interrupt(); return; }
  if (d.type === 'load') {
    if (!loading || loaded !== d.model) {
      loading = (async () => {
        const device = d.device || 'webgpu';
        if (device === 'webgpu') {
          if (!self.navigator || !navigator.gpu) throw new Error('no-webgpu');
          const a = await navigator.gpu.requestAdapter(); if (!a) throw new Error('no-webgpu');
        }
        gen = await pipeline('text-generation', d.model, { dtype: d.dtype || 'q4f16', device, progress_callback: progressReporter() });
        loaded = d.model;
        // Warm up: the first run compiles the graphics-chip programs.
        await gen([{ role: 'user', content: 'Hi' }], { max_new_tokens: 2, do_sample: false });
        return gen;
      })().catch(err => { loading = null; throw err; });
    }
    loading.then(() => self.postMessage({ type: 'ready', id: d.id }), err => self.postMessage({ type: 'error', id: d.id, message: String(err && err.message || err) }));
    return;
  }
  if (d.type === 'chat') {
    // One generation at a time; replies are sent before feedback by the app.
    queue = queue.then(async () => {
      try {
        if (!gen) await loading;
        stopper.reset();
        const t0 = performance.now(); let first = 0, n = 0;
        const streamer = new TextStreamer(gen.tokenizer, {
          skip_prompt: true, skip_special_tokens: true,
          callback_function: t => { n++; if (!first) first = performance.now() - t0; if (d.stream) self.postMessage({ type: 'token', id: d.id, text: t }); },
        });
        const opts = { max_new_tokens: d.maxTokens || 80, streamer, stopping_criteria: stopper };
        if (d.greedy) opts.do_sample = false; else Object.assign(opts, { do_sample: true, temperature: d.temperature || 0.8, top_p: 0.92, top_k: 64, repetition_penalty: 1.08 });
        const out = await gen(d.messages, opts);
        const g = out[0].generated_text;
        const text = Array.isArray(g) ? g[g.length - 1].content : String(g);
        self.postMessage({ type: 'result', id: d.id, text: (text || '').trim(), firstMs: Math.round(first), ms: Math.round(performance.now() - t0), tokens: n });
      } catch (err) { self.postMessage({ type: 'error', id: d.id, message: String(err && err.message || err) }); }
    });
  }
};
