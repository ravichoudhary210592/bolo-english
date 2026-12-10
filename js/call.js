// The call: a full-screen video call with a living character. You speak, it hears you as you talk,
// replies the moment you stop, and you can interrupt it at any time — like talking to a person.
import { S, save, logPractice, logSession, markDone, addMistakes } from './store.js';
import { speak, speakStream, stopSpeaking, speechEvents, stt, prefetch, dropPrefetch, natural } from './speech.js';
import { ai, aiReply, aiFeedback } from './ai.js';
import { Ears, unlockAudio, appleAvailable, setSlow } from './ears.js';
import { makeBrain } from './brain.js';
import { mountPerson, sceneSVG, sceneFor } from './person.js';
import { mountFace } from './face.js';
import { personFor, coach, ACCENTS } from './avatar.js';
import { $, esc, I, push, pop, replace, sheet, toast, speechSetup, voiceSetup, issuesHTML, fmtMin, playBlob } from './ui.js';
import { repeatDrill } from './practice.js';
import { fluency, words as wordsOf, sessionScores, checkGrammar } from './analysis.js';
import { addXP, track, levelInfo } from './game.js';
import { sfx, confetti } from './sfx.js';
import { completeNode } from './path.js';

// Call this straight from a tap: iPhone only lets sound start from a tap.
export function startCall(opts) {
  unlockAudio(); sfx.unlock();
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* ignore */ }
  if (!appleAvailable() && !stt.installed) return speechSetup(() => push(p => callScreen(p, opts)));

  push(p => callScreen(p, opts));
}

function callScreen(page, opts) {
  const scn = opts.scn || null;
  const P = opts.person || (scn ? personFor(scn.id) : coach());
  const mode = opts.mode || (scn ? 'scene' : 'chat');
  const brain = makeBrain({ mode, persona: P, scn, topic: opts.topic, topic2: opts.topic2, rhyme: opts.rhyme, story: opts.story });
  const kind = opts.scene || (scn ? sceneFor(scn.category) : { rhyme: 'park', story: 'home', challenge: 'studio', sparks: 'studio' }[mode] || 'home');
  const title = opts.title || (scn ? scn.title : { chat: 'Just chat', challenge: '2-minute challenge', rhyme: 'Rhyme time', story: 'Story time', sparks: 'Quick-fire' }[mode]);
  const isTwo = mode === 'challenge';
  const target = opts.seconds || 120; // seconds of speaking: 120 for the challenge, 60 for the speaking test
  const isTest = !!opts.test;

  page.el.classList.add('call-page');
  page.el.innerHTML = `
    <div class="call-scene">${sceneSVG(kind)}</div>
    <div class="call-person"></div>
    <div class="call-shade"></div>
    <header class="call-top">
      <button class="call-x" data-act="end" aria-label="End">${I.back}</button>
      <div class="call-who"><b>${esc(P.name)}</b><span>${esc(title)}</span></div>
      <div class="call-meta"><span class="call-timer">0:00</span><span class="call-eng" data-act="enginfo"></span></div>
    </header>
    ${isTwo ? `<div class="two-ring"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="26" class="tr-bg"/><circle cx="30" cy="30" r="26" class="tr-fg" stroke-dasharray="163.4" stroke-dashoffset="163.4"/></svg><span class="two-left">${Math.floor(target / 60)}:${String(target % 60).padStart(2, '0')}</span></div>` : ''}
    <div class="xp-float"></div>
    <div class="call-caps ${S.settings.captions === false ? 'off' : ''}">
      <div class="cap-them"></div>
      <div class="cap-me"></div>
      <div class="fb-chips"></div>
    </div>
    <footer class="call-bar">
      <button class="cb" data-act="cc" aria-label="Captions"><span>CC</span></button>
      <button class="cb" data-act="hint" aria-label="Hint">${I.bulb}</button>
      <button class="call-mic" data-act="mic" aria-label="Talk"><span class="cm-ring"></span><span class="cm-ic">${I.mic}</span></button>
      <button class="cb" data-act="replay" aria-label="Say again">${I.redo}</button>
      <button class="cb end" data-act="end" aria-label="End call">${I.x}</button>
    </footer>
    <div class="call-status"></div>`;

  const person = mountFace($('.call-person', page.el), P, { lipsync: true, crop: 'call' });
  const capThem = $('.cap-them', page.el), capMe = $('.cap-me', page.el), status = $('.call-status', page.el), mic = $('.call-mic', page.el);
  const timerEl = $('.call-timer', page.el), engEl = $('.call-eng', page.el), xpEl = $('.xp-float', page.el);
  const voice = { gender: P.g, kv: P.kv };
  const turns = [], answers = [], aiHistory = [];
  let useAI = ai.active && (mode === 'chat' || mode === 'scene'), aiTurns = 0, curStream = null;
  const useAIfb = ai.active;
  if (useAIfb && !useAI) ai.load().catch(() => {});
  if (useAI) ai.load().catch(() => { useAI = false; });
  let st = 'idle', ended = false, spoken = 0, liveStart = 0, lastNodWords = 0, quietTimer = 0;
  const t0 = Date.now();
  if (isTwo) setSlow(true);

  const setStatus = t => { status.textContent = t; };
  const setState = s => {
    st = s; mic.dataset.s = s;
    person.set(s === 'listening' ? 'listening' : s === 'thinking' ? 'thinking' : s === 'speaking' ? 'speaking' : 'idle');
    mic.querySelector('.cm-ic').innerHTML = s === 'speaking' ? I.stop : s === 'thinking' ? '<span class="spin"></span>' : I.mic;
    setStatus(s === 'speaking' ? 'Tap to interrupt' : s === 'listening' ? (spokenNow() ? '' : 'Your turn — just talk') : s === 'thinking' ? '' : '');
  };
  const showEngine = k => { engEl.textContent = k === 'apple' ? '⚡ Instant' : '📱 On-phone'; };
  showEngine(appleAvailable() ? 'apple' : 'local');
  const spokenNow = () => !!capMe.textContent;

  // Clock
  const clock = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    timerEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (isTwo) {
      const now = spoken + (liveStart ? (performance.now() - liveStart) / 1000 : 0);
      const p = Math.min(1, now / target);
      const fg = page.el.querySelector('.tr-fg'); if (fg) fg.setAttribute('stroke-dashoffset', (163.4 * (1 - p)).toFixed(1));
      const left = Math.max(0, target - Math.floor(now));
      const l = page.el.querySelector('.two-left'); if (l) l.textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '🎉';
      if (now >= target && !ended && !page._twoDone) { page._twoDone = true; ears.stop(); liveStart = 0; finishTwo(); }
    }
  }, 250);

  // Caption that lights up word by word as the character speaks.
  let capText = '', capBase = 0;
  function caption(text, append) {
    const base = append && capText ? capText.length + 1 : 0;
    if (!append) { capText = ''; capThem.innerHTML = ''; }
    capText = append && capText ? capText + ' ' + text : text;
    let html = '', re = /\S+/g, m;
    while ((m = re.exec(text))) html += `<span data-i="${base + m.index}">${esc(m[0])}</span> `;
    capThem.insertAdjacentHTML('beforeend', html);
    return base;
  }
  const onBoundary = e => {
    if (!e.detail) return;
    const at = capBase + e.detail.i;
    const spans = capThem.querySelectorAll('span');
    let cur = null; spans.forEach(sp => { const i = +sp.dataset.i; if (i <= at) { sp.className = 'said'; cur = sp; } });
    if (cur) cur.className = 'cur';
  };
  speechEvents.addEventListener('boundary', onBoundary);

  async function say(r) {
    if (ended) return;
    if (r.mood) person.mood(r.mood);
    if (r.gesture) person.gesture(r.gesture);
    caption(r.say); capBase = 0;
    turns.push({ who: 'them', text: r.say });
    aiHistory.push({ role: 'assistant', content: r.say });
    setState('speaking');
    await speak(r.say, { ...voice, rate: r.slow ? 0.82 * (S.settings.rate || 1) : undefined });
    capThem.querySelectorAll('span').forEach(sp => { sp.className = 'said'; });
    if (ended) return;
    if (r.lookup) { const more = await r.lookup; return say({ say: more }); }
    if (r.end) return finish(true);
    listen();
  }

  const ears = new Ears({
    ready: () => {},
    engine: (k, why) => { showEngine(k); if (why) toast('Switched to on-phone listening', 2600); },
    speech: () => {},
    level: (v) => { mic.style.setProperty('--lvl', v.toFixed(2)); },
    interim: text => {
      if (ended) return;
      if (!liveStart) liveStart = performance.now();
      capMe.textContent = text;
      setStatus('');
      clearTimeout(quietTimer);
      const n = wordsOf(text).length;
      if (n - lastNodWords >= 4) { lastNodWords = n; person.nod(3 + Math.random() * 2); }
    },
    thinking: () => setState('thinking'),
    final: r => onAnswer(r),
    empty: () => { if (!ended) { setStatus('I didn\'t catch that — try again'); listen(); } },
    needPack: () => { setState('idle'); speechSetup(() => listen()); },
    error: code => {
      setState('idle');
      if (code === 'mic-denied') sheet(`<h3>Microphone needed</h3><p class="muted">Allow the microphone for this site: iPhone Settings → Apps → Safari → Settings for Websites → Microphone → Allow.</p><div class="gap"></div><button class="btn" data-act="close">OK</button>`);
      else toast('Microphone problem: ' + code, 3500);
    },
  });

  function listen() {
    if (ended) return;
    capMe.textContent = ''; capMe.classList.remove('last'); lastNodWords = 0;
    setState('listening'); sfx.listen();
    ears.listen();
    prefetch(brain.upcoming(), voice);
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => { if (st === 'listening' && !spokenNow()) setStatus('Take your time — tap 💡 if you need an idea'); }, 9000);
  }

  async function onAnswer(r) {
    if (ended) return;
    clearTimeout(quietTimer);
    if (liveStart) { spoken += Math.max(r.duration, (performance.now() - liveStart) / 1000); liveStart = 0; } else spoken += r.duration;
    capMe.textContent = r.text;
    turns.push({ who: 'me', text: r.text, blob: r.blob });
    const fl = fluency(r.text, r.duration, null);
    answers.push({ ...r, fl });
    const me0 = answers[answers.length - 1];
    logPractice({ sec: r.duration, words: fl.words, wpm: fl.words >= 6 ? fl.wpm : 0 });
    track('answers'); if (fl.words >= 20) track('long');
    const gain = fl.words >= 20 ? 3 : fl.words >= 6 ? 2 : 1;
    addXP(gain, 'answer'); floatXP(gain);
    if (useAIfb && (isTwo || mode === 'story')) aiFeedback(r.text).then(fb => { me0.fb = fb; }).catch(() => {});
    if (page._twoDone) return;
    setState('thinking');
    const me = answers[answers.length - 1];
    if (useAI && ai.loaded) {
      const sp = await brain.intent(r.text);
      if (sp) { if (ended) return; aiHistory.push({ role: 'user', content: r.text }); return say(sp); }
      return aiTurn(r.text, me);
    }
    const reply = await brain.reply(r.text);
    me.issues = checkGrammar(r.text);
    if (reply.score !== undefined && reply.score >= 85) sfx.good();
    if (ended) return;
    say(reply);
  }

  // AI partner: the reply is written and spoken sentence by sentence; feedback on the answer follows in the background.
  async function aiTurn(text, me) {
    aiHistory.push({ role: 'user', content: text });
    aiTurns++;
    if (scn && aiTurns >= scn.turns.length) return say({ say: brain.react ? brain.react(text) + ' ' + scn.closing : scn.closing, end: true, mood: 'happy', gesture: 'wave' });
    capMe.textContent = text; capMe.classList.add('last');
    let started = false, full = '';
    const stream = speakStream({ ...voice, onSentence: base => { capBase = base; } });
    curStream = stream;
    try {
      const res = await aiReply({ P, scn, user: S.profile.name, history: aiHistory, onSentence: sent => {
        if (ended) return;
        if (!started) { started = true; setState('speaking'); capThem.innerHTML = ''; capText = ''; }
        const base = caption(sent, true);
        full += (full ? ' ' : '') + sent;
        stream.push(sent, base);
      } });
      if (ended) return;
      const said = res.text || full || 'Sorry, could you say that again?';
      // A reply that is too short or rambles is not good enough: use the built-in partner for this turn.
      const nw = said.split(/\s+/).length;
      if (!started && (nw < 3 || nw > 55)) throw new Error('weak reply');
      if (!started) { const base = caption(said); stream.push(said, base); setState('speaking'); }
      aiHistory.push({ role: 'assistant', content: said });
      turns.push({ who: 'them', text: said });
      brain.setLast(said);
      // Rewrite the learner's answer while the partner is speaking.
      aiFeedback(text).then(fb => { me.fb = fb; showChip(me); }).catch(() => { me.issues = checkGrammar(text); });
      await stream.done();
    } catch (err) {
      if (ended) return;
      // The AI could not answer: carry on with the rule-based partner.
      useAI = false;
      const reply = await brain.reply(text);
      me.issues = checkGrammar(text);
      return say(reply);
    }
    curStream = null;
    capThem.querySelectorAll('span').forEach(sp => { sp.className = 'said'; });
    if (!ended) listen();
  }
  function showChip(a) {
    if (ended || !a.fb) return;
    const n = a.fb.mistakes.length;
    const chip = document.createElement('button');
    chip.className = 'fb-chip ' + (a.fb.better ? 'fix' : 'ok');
    chip.textContent = a.fb.better ? `${n || 1} fix${n > 1 ? 'es' : ''} · View` : '✓ Sounded good';
    chip.dataset.act = 'fbview'; chip.dataset.i = answers.indexOf(a);
    const host = page.el.querySelector('.fb-chips'); if (!host) return;
    host.innerHTML = ''; host.appendChild(chip);
    setTimeout(() => { if (chip.isConnected) chip.remove(); }, 9000);
  }

  function floatXP(n) {
    xpEl.textContent = `+${n} XP`; xpEl.classList.remove('go'); void xpEl.offsetWidth; xpEl.classList.add('go');
  }

  function improveSheet(a) {
    sheet(`<h3>Say it the better way</h3><div class="imp"><div class="imp-k">What you said</div><div class="imp-said sel">${esc(a.text)}</div>
      <div class="imp-k" style="margin-top:12px">A more natural way</div><div class="imp-better sel">${esc(a.fb.better || a.text)}</div>
      ${a.fb.mistakes.length ? `<div class="imp-k" style="margin-top:12px">Fixes</div>${a.fb.mistakes.map(m => `<div class="imp-fix"><span class="x">${esc(m.found)}</span> → <span class="ok">${esc(m.better)}</span></div>`).join('')}` : ''}</div>
      <div class="gap"></div><button class="btn soft" data-act="hear">${I.speaker} Listen to the better version</button><div class="gap"></div><button class="btn" data-act="close">Back to the call</button>`, { hear: () => speak(a.fb.better || a.text, voice) });
  }

  async function finishTwo() {
    sfx.success(); confetti();
    await say({ say: isTest ? `Time's up! Well done${S.profile.name ? ', ' + S.profile.name : ''}. Let's look at your scores.` : `Two minutes! Brilliant${S.profile.name ? ', ' + S.profile.name : ''} — you kept going the whole time. That's real fluency practice.`, mood: 'happy', gesture: 'thumb', end: true });
  }

  async function finish(natural) {
    if (ended) return;
    ended = true;
    if (useAIfb && answers.some(a => !a.fb)) { ears.stop(); stopSpeaking(); setState('thinking'); setStatus('Preparing your feedback…'); await Promise.race([new Promise(r => { const t = setInterval(() => { if (answers.every(a => a.fb)) { clearInterval(t); r(); } }, 200); }), new Promise(r => setTimeout(r, 6000))]); }
    clearInterval(clock); clearTimeout(quietTimer); ears.stop(); stopSpeaking(); dropPrefetch(); setSlow(false);
    speechEvents.removeEventListener('boundary', onBoundary);
    person.destroy();
    const mine = answers;
    if (!mine.length) return pop();
    const sec = Math.max(spoken, 1);
    const words = mine.reduce((a, x) => a + x.fl.words, 0);
    const timed = mine.filter(x => x.fl.words >= 6);
    const wpm = timed.length ? Math.round(timed.reduce((a, x) => a + x.fl.wpm, 0) / timed.length) : 0;
    const issues = []; brain.issues.forEach(i => { if (!issues.find(x => x.found.toLowerCase() === i.found.toLowerCase())) issues.push(i); });
    mine.forEach(a => (a.fb ? a.fb.mistakes : []).forEach(m => { if (!issues.find(x => x.found.toLowerCase() === m.found.toLowerCase())) issues.push({ type: 'g', found: m.found, better: m.better, why: 'Suggested by your AI partner.', hi: '' }); }));
    const td = S.days[Object.keys(S.days).sort().pop()] || {};
    const sc = sessionScores(mine, { pron: td.pronN ? Math.round(td.pronSum / td.pronN) : null });
    const better = mine.filter(a => a.fb && a.fb.better);
    if (issues.length) addMistakes(issues);
    const done = natural || mine.length >= 5 || (isTwo && page._twoDone);
    let bonus = 0;
    if (done) {
      track('calls');
      bonus = mode === 'scene' ? 15 : mode === 'challenge' ? 25 : 10;
      if (isTwo && page._twoDone) track('two');
      if (['rhyme', 'story', 'sparks'].includes(mode)) track('fun');
      if (mode === 'rhyme') track('rhymes'); if (mode === 'story') track('stories');
      if (scn) markDone(scn.id);
      addXP(bonus, 'complete');
    }
    const stars = !done ? 0 : mine.length >= 7 || (isTwo && page._twoDone) ? 3 : mine.length >= 4 ? 2 : 1;
    if (opts.node && done) completeNode(opts.node, stars);
    logSession({ kind: title, title: scn ? scn.title : title, sec, score: timed.length ? Math.round(timed.reduce((a, x) => a + x.fl.score, 0) / timed.length) : null, wpm });
    const earned = mine.reduce((a, x) => a + (x.fl.words >= 20 ? 3 : x.fl.words >= 6 ? 2 : 1), 0) + bonus;
    if (done) { sfx.success(); setTimeout(() => confetti(), 250); } else sfx.end();
    const L = levelInfo();
    replace(p => {
      p.set({ title: '', backLabel: 'Done',
        body: `<div class="sum-hero">
            <div class="sum-face"></div>
            <h1>${isTest ? `Your level: IELTS ~${sc.band.toFixed(1)}` : done ? ['Great talk!', 'Lovely chat!', 'You did it!', 'Brilliant!'][Math.floor(Math.random() * 4)] : 'Nice practice'}</h1>
            <p class="muted">${esc(title)} with ${esc(P.name)}</p>
            ${stars ? `<div class="stars">${[1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}">★</span>`).join('')}</div>` : ''}
            <div class="xp-big">+<span class="count" data-to="${earned}">0</span> XP</div>
            <div class="lvl-bar"><i style="width:${Math.round(L.pct * 100)}%"></i></div><p class="tiny muted">Level ${L.lv} · ${L.toNext} XP to level ${L.lv + 1}</p>
          </div>
          <div class="grid" style="margin-top:14px">
            <div class="stat"><div class="v">${fmtMin(sec)}</div><div class="k">You spoke</div></div>
            <div class="stat"><div class="v">${words}</div><div class="k">Words</div></div>
            <div class="stat"><div class="v">${wpm || '–'}</div><div class="k">Words / min</div></div>
            <div class="stat"><div class="v">${mine.length}</div><div class="k">Answers</div></div>
          </div>
          <div class="sec"><h3>Your scores</h3><span class="band">IELTS ~${sc.band.toFixed(1)}</span></div>
          <div class="scores">${sc.items.map(x => `<div class="score-card"><div class="sc-top"><span>${x.k}</span><b class="${x.v === null ? '' : x.v >= 80 ? 'g' : x.v >= 60 ? 'w' : 'r'}">${x.v === null ? '–' : x.v}</b></div><div class="sc-bar"><i style="width:${x.v || 0}%"></i></div><p>${esc(x.note)}</p></div>`).join('')}</div>
          <p class="tiny muted" style="margin:6px 4px 0">Estimated from this conversation — a guide, not an official IELTS score.</p>
          ${better.length ? `<div class="sec"><h3>Improve your answers</h3><button data-act="drill">Practise all</button></div>
            ${better.map(a => `<div class="card imp"><div class="imp-k">What you said</div><div class="imp-said sel">${esc(a.text)}</div><div class="imp-k" style="margin-top:10px">Better</div><div class="imp-better sel">${esc(a.fb.better)}</div><div class="btns" style="margin-top:10px"><button class="btn ghost sm" data-act="hearb" data-t="${esc(a.fb.better)}">${I.speaker} Listen</button><button class="btn soft sm" data-act="sayb" data-t="${esc(a.fb.better)}">${I.mic} Say it</button></div></div>`).join('')}`
          : `<div class="sec"><h3>${issues.length ? 'Say it this way next time' : 'No slips caught 👏'}</h3></div>
          ${issues.length ? `<div class="card" style="padding-top:5px">${issuesHTML(issues.slice(0, 6))}</div>` : `<div class="card muted">Nothing to fix this time. Keep stretching your answers with “because…” and “for example…”.</div>`}`}
          <div class="sec"><h3>Conversation</h3></div>
          <div class="chat">${turns.map((x, i) => `<div class="bubble ${x.who === 'me' ? 'me' : 'them'} sel">${esc(x.text)}${x.blob ? `<div class="tools"><button data-act="mine" data-i="${i}" style="color:inherit">${I.play} Hear yourself</button></div>` : ''}</div>`).join('')}</div>`,
        footer: `<div class="footer"><div class="btns"><button class="btn ghost" data-act="again">Talk again</button><button class="btn" data-act="back">${opts.node ? 'Continue' : 'Done'}</button></div></div>` });
      const sf = mountFace($('.sum-face', p.el), P, { crop: 'card' }); sf.mood('happy'); p.cleanup.push(() => sf.destroy());
      const cnt = p.el.querySelector('.count'); let v = 0; const to = earned;
      const tick = () => { v = Math.min(to, v + Math.max(1, Math.ceil(to / 25))); cnt.textContent = v; if (v < to) { if (v % 3 === 0) sfx.xp(); requestAnimationFrame(tick); } };
      setTimeout(tick, 400);
      p.on({ again: () => { unlockAudio(); replace(pp => callScreen(pp, opts)); }, mine: b => { const t = turns[+b.dataset.i]; if (t && t.blob) playBlob(t.blob); },
        hearb: b => speak(b.dataset.t, voice),
        sayb: b => repeatDrill({ title: 'Say it better', kind: 'Say it better', items: [{ text: b.dataset.t }] }),
        drill: () => repeatDrill({ title: 'Say it better', kind: 'Say it better', items: better.map(a => ({ text: a.fb.better })) }) });
    });
  }

  page.on({
    mic: () => {
      if (st === 'speaking') { if (curStream) { curStream.cancel(); curStream = null; } ai.stop(); stopSpeaking(); listen(); }
      else if (st === 'listening') { if (spokenNow()) ears.now(); else sfx.tap(); }
      else if (st === 'idle') listen();
    },
    fbview: b => { const a = answers[+b.dataset.i]; if (a && a.fb) improveSheet(a); },
    end: () => finish(false),
    back: () => finish(false),
    replay: () => { if (st === 'thinking') return; ears.stop(); say({ say: brain.last || capThem.textContent, slow: true }); },
    cc: () => { S.settings.captions = S.settings.captions === false; save(); $('.call-caps', page.el).classList.toggle('off', S.settings.captions === false); },
    hint: () => {
      const h = brain.hint();
      sheet(`<h3>Need an idea?</h3><p style="font-size:17px">${esc(h.hint)}</p>${h.sample ? `<div class="sample"><div class="k"><span>You could say</span><button class="link small" data-act="hear">Listen</button></div><div class="sel">${esc(h.sample)}</div></div>` : ''}<div class="gap"></div><button class="btn" data-act="close">Back to the call</button>`, { hear: () => speak(h.sample, voice) });
    },
    enginfo: () => sheet(`<h3>How I'm listening</h3><p class="muted">${ears.kind === 'apple' ? '⚡ <b>Instant</b>: using your iPhone\'s own speech recognition, so your words appear as you speak and I answer the moment you stop.' : '📱 <b>On-phone</b>: a small speech model running on your iPhone. It works offline. For instant replies, open the app in Safari and allow the microphone and speech recognition.'}</p><div class="gap"></div><button class="btn" data-act="close">OK</button>`),
  });
  page.cleanup.push(() => { if (!ended) { ended = true; clearInterval(clock); ears.stop(); stopSpeaking(); setSlow(false); speechEvents.removeEventListener('boundary', onBoundary); person.destroy(); } });

  setState('idle');
  // Like a video call: "Calling…" until the picture is there (at most a few seconds), then they greet you.
  setStatus(`Calling ${P.name}…`);
  Promise.race([person.ready, new Promise(r => setTimeout(r, 6000))]).then(() => setTimeout(() => { if (!ended) { setStatus(''); say(brain.opening()); } }, 350));
}
export { ACCENTS };
