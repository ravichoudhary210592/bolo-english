// The AI partner (on the phone): understands what you said, replies like a person, and rewrites your sentence the
// natural way. Runs Gemma 3 1B on the iPhone's graphics chip. Falls back to the rule-based partner when unavailable.
import { S, save, saveNow } from './store.js';
import { PERSONAS } from './data/chat.js';
import { ACCENTS } from './avatar.js';

export const AI_MODEL = 'onnx-community/gemma-3-1b-it-ONNX';
export const AI_MB = 730;
let worker = null, seq = 0;
const pending = new Map();
let onProgress = null, onToken = {};

function ensure() {
  if (worker) return worker;
  worker = new Worker(new URL('./llm-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => {
    const d = e.data;
    if (d.type === 'progress') { if (onProgress) onProgress(d); return; }
    if (d.type === 'token') { const f = onToken[d.id]; if (f) f(d.text); return; }
    const p = pending.get(d.id); if (!p) return;
    pending.delete(d.id); delete onToken[d.id];
    if (d.type === 'error') p.reject(new Error(d.message)); else p.resolve(d);
  };
  worker.onerror = e => { const err = new Error(e.message || 'AI stopped'); pending.forEach(p => p.reject(err)); pending.clear(); worker = null; ai.loaded = false; };
  return worker;
}
function call(msg, tokenCb) {
  const w = ensure(); const id = ++seq;
  if (tokenCb) onToken[id] = tokenCb;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); w.postMessage({ ...msg, id }); });
}

export const ai = {
  loaded: false, loading: null,
  get supported() { return !!navigator.gpu || S.settings.aiDevice === 'wasm'; },
  get installed() { return S.packs.ai === AI_MODEL; },
  get active() { return this.installed && S.settings.aiBrain !== false && this.supported; },
  load(progress) {
    if (this.loaded) return Promise.resolve(true);
    if (progress) onProgress = progress;
    if (this.loading) return this.loading;
    const device = S.settings.aiDevice === 'wasm' ? 'wasm' : 'webgpu';
    // If iOS closes the app while the model is loading (out of memory), the next launch must not try again by itself.
    S.aiLoadStarted = Date.now(); saveNow();
    // (aiTestModel exists only for testing on a computer without a graphics chip.)
    this.loading = call({ type: 'load', model: S.settings.aiTestModel || AI_MODEL, device, dtype: device === 'wasm' ? 'q8' : 'q4f16' })
      .then(() => { this.loaded = true; S.packs.ai = AI_MODEL; S.aiLoadStarted = 0; save(); return true; })
      .catch(err => { S.aiLoadStarted = 0; save(); if (worker) { worker.terminate(); worker = null; } throw err; })
      .finally(() => { this.loading = null; });
    return this.loading;
  },
  warm() {
    if (S.aiLoadStarted) { // the last load never finished: the app was probably closed for using too much memory
      S.aiLoadStarted = 0; S.settings.aiBrain = false; S.aiCrashed = Date.now(); saveNow();
      return;
    }
    if (this.active && !this.loaded && !this.loading) this.load().catch(() => {});
  },
  stop() { if (worker) worker.postMessage({ type: 'stop' }); },
  async remove() {
    if (worker) { worker.terminate(); worker = null; }
    this.loaded = false; S.packs.ai = ''; save();
    try { const c = await caches.open('transformers-cache'); for (const k of await c.keys()) if (/gemma-3-1b/i.test(k.url)) await c.delete(k); } catch (e) { /* ignore */ }
  },
};

/* ---------- Prompts ---------- */
function systemPrompt(P, scn, user) {
  const me = PERSONAS[P.name] || PERSONAS.Maya, acc = ACCENTS[P.acc] || ACCENTS.in;
  let s = `You are ${P.name}, a friendly ${acc.adj} ${me.job.toLowerCase()} from ${me.city}. ${me.intro} `
    + `You are on a relaxed video call with ${user || 'a friend'}, an Indian professional who is practising spoken English with you. `
    + `How to talk: like a real person on a call — warm, natural, with contractions. In every reply, first react to what they just said in a few words (agree, sympathise, laugh, or share one small detail about your own life), then ask ONE short follow-up question about what they said. `
    + `Keep every reply under 30 words. Do not correct their English. Never use lists, emojis, asterisks or stage directions. Never say you are an AI or an assistant.`;
  if (scn) {
    // Scripts sometimes name the speaker ("I'm Alex"): use this partner's own name instead.
    const plan = scn.turns.map((t, i) => `${i + 1}. ${t.partner}`).join(' ')
      .replace(/\b(I'm|I am|my name is|this is)\s+(?!Sorry|Glad|Happy|Afraid|Sure|Here|Just|Not|So|Really|Still|Also|Calling|Going|From|With|Back)[A-Z][a-z]{2,}\b/g, (m, a) => a + ' ' + P.name);
    s += ` This is a role-play. ${scn.aiPrompt} You are the ${scn.partner}; they are the ${scn.you}. Stay in role. Work through these points in order, one per reply, adapting the wording to what they say: ${plan}`;
  }
  return s;
}

// Stream the partner's reply. onSentence(sentence) is called as each sentence is complete.
export async function aiReply({ P, scn, user, history, onSentence, maxTokens = 70 }) {
  const msgs = [{ role: 'system', content: systemPrompt(P, scn, user) }];
  // One example exchange in the partner's style (react to the detail, share a little, ask one question).
  if (!scn) msgs.push({ role: 'user', content: 'I just came back from Goa last week, it was really nice.' }, { role: 'assistant', content: `Oh, Goa! Lucky you — I haven't been in years. What was the best part of the trip?` });
  // Chat models expect user/assistant turns to alternate, starting with the user.
  const h = history.slice(-12);
  if (h.length && h[0].role === 'assistant') msgs.push({ role: 'user', content: 'Hi!' }); // the partner opened the call
  for (const m of h) { const last = msgs[msgs.length - 1]; if (last.role === m.role) last.content += ' ' + m.content; else msgs.push({ role: m.role, content: m.content }); }
  let buf = '', sent = 0, stopped = false;
  const spoken = [];
  const flush = force => {
    const re = force ? /^[\s\S]+$/ : /^[\s\S]*?[.!?](?=\s|$)/;
    for (;;) {
      const m = buf.match(re); if (!m) break;
      const s = clean(m[0]); buf = buf.slice(m[0].length);
      if (s && sent < 2) { sent++; spoken.push(s); onSentence(s); }
      // People on a call say a line or two, then let you talk: stop the model after two sentences.
      if (sent >= 2 && !stopped) { stopped = true; ai.stop(); }
      if (force) break;
    }
  };
  const r = await call({ type: 'chat', messages: msgs, maxTokens, stream: true }, t => { buf += t; flush(false); });
  if (!stopped) flush(true);
  return { text: spoken.join(' ') || clean(r.text), firstMs: r.firstMs, ms: r.ms, sentences: sent };
}
const clean = s => s.replace(/[*_#`]|\([^)]*\)|\[[^\]]*\]/g, '').replace(/^\s*[A-Z][a-z]+:\s*/, '').replace(/\s+/g, ' ').trim();

// Rewrite one spoken answer the natural way and list the mistakes.
export async function aiFeedback(said) {
  // Examples are given as earlier chat turns: small models copy that pattern far more reliably than instructions.
  const msgs = [
    { role: 'system', content: 'You correct spoken English from Indian learners. Reply with exactly two lines. Line 1: "Better: " and how a fluent speaker would say the same thing (keep their meaning and most of their words; ignore punctuation and capitals). Line 2: "Mistakes: " and each grammar or word-choice mistake as wrong -> right, separated by semicolons, or "none".' },
    { role: 'user', content: 'i am having two brother and both are elder to me' },
    { role: 'assistant', content: 'Better: I have two brothers, and both are older than me.\nMistakes: am having -> have; two brother -> two brothers; elder to me -> older than me' },
    { role: 'user', content: 'we went to the beach last sunday and it was really relaxing' },
    { role: 'assistant', content: 'Better: We went to the beach last Sunday and it was really relaxing.\nMistakes: none' },
    { role: 'user', content: 'today morning i discussed about the budget with my manager and he told that it is fine' },
    { role: 'assistant', content: 'Better: This morning I discussed the budget with my manager, and he said it was fine.\nMistakes: today morning -> this morning; discussed about -> discussed; told that -> said' },
    { role: 'user', content: said },
  ];
  const r = await call({ type: 'chat', messages: msgs, maxTokens: 140, greedy: true });
  const t = r.text;
  // Small models sometimes ignore the format: fall back to a quoted sentence in the answer.
  const quoted = (t.match(/["“]([^"”]{8,})["”]/) || [])[1];
  // The prompt ends with "Better:", so the answer usually starts with the sentence itself.
  const firstLine = (t.split('\n').find(l => l.trim() && !/^mistakes?:/i.test(l.trim())) || '').replace(/^better:\s*/i, '');
  const better = ((t.match(/Better:\s*(.+)/i) || [])[1] || firstLine || quoted || '').replace(/^["“]|["”]$/g, '').trim();
  const mline = ((t.match(/Mistakes?:\s*(.+)/i) || [])[1] || '').trim();
  const mistakes = /^none\.?$/i.test(mline) || !mline ? [] : mline.split(/\s*;\s*/).map(x => { const p = x.split(/\s*(?:->|→|=>)\s*/); return p.length === 2 ? { found: p[0].replace(/^["“']|["”']$/g, ''), better: p[1].replace(/^["“']|["”']\.?$/g, '') } : null; }).filter(m => m && m.found && m.better && m.found.toLowerCase() !== m.better.toLowerCase());
  const norm = s => s.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
  // Guard against nonsense from a small model: the better version must keep most of the learner's words,
  // and every listed mistake must really be in what they said.
  const ws = s => new Set(norm(s).split(' ').filter(Boolean));
  const a = ws(said), b = ws(better);
  let common = 0; a.forEach(x => { if (b.has(x)) common++; });
  const overlap = a.size ? common / a.size : 0, ratio = b.size / Math.max(1, a.size);
  const sane = better && overlap >= 0.5 && ratio > 0.55 && ratio < 1.7 && !/\b(suggestion|instructions|sentence|rewrite|improved version)\b/i.test(better);
  const real = mistakes.filter(m => norm(said).includes(norm(m.found)) && norm(m.found).length > 1);
  const same = !sane || norm(better) === norm(said);
  return { better: same ? '' : better, mistakes: same ? [] : real, ms: r.ms, raw: t };
}
