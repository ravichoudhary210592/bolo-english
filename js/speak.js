// Talk tab: every kind of conversation, each one a call with a living character.
import { S, save, dayKey } from './store.js';
import { SCENARIOS } from './data/scenarios.js';
import { TOPICS } from './data/content.js';
import { RHYMES, STORIES } from './data/fun.js';
import { $, esc, I, sheet } from './ui.js';
import { startCall } from './call.js';
import { coach, personFor } from './avatar.js';
import { mountFace } from './face.js';
import { topBar, topBarHandlers } from './home.js';

let cat = 'All';

export function planFlag(k) {
  const d = dayKey();
  if (!S.plan || S.plan.date !== d) S.plan = { date: d };
  if (k) { S.plan[k] = true; save(); }
  return S.plan;
}
export const scenarioOfDay = () => SCENARIOS[Math.floor(Date.now() / 86400000) % SCENARIOS.length];

export function speakTab(page) {
  const P = coach();
  const cats = ['All', ...new Set(SCENARIOS.map(s => s.category))];
  const list = SCENARIOS.filter(s => cat === 'All' || s.category === cat);
  page.el.innerHTML = `<div class="scroll">
    ${topBar()}
    <div class="big-title" style="margin-top:4px"><div><div class="sub">Pick someone to talk to</div><h1>Let's talk</h1></div></div>
    <button class="talk-hero tap" data-act="chat"><div class="th-person"></div><div class="th-body"><div class="th-name">${esc(P.name)}</div><div class="th-sub">Chat about anything — your day, work, food, cricket…</div><span class="th-call">${I.mic} Call now</span></div></button>
    <div class="grid" style="margin-top:12px">
      <button class="tile tap" data-act="two"><div class="badge w">⏱️</div><div><div class="t">2-minute challenge</div><div class="d">Talk non-stop on one topic</div></div></button>
      <button class="tile tap" data-act="sparks"><div class="badge r">⚡</div><div><div class="t">Quick-fire</div><div class="d">5 fun questions, fast</div></div></button>
      <button class="tile tap" data-act="rhymes"><div class="badge g">🎵</div><div><div class="t">Rhyme time</div><div class="d">Learn rhymes line by line</div></div></button>
      <button class="tile tap" data-act="stories"><div class="badge">📖</div><div><div class="t">Story time</div><div class="d">Listen, then retell</div></div></button>
    </div>
    <div class="sec"><h3>Role-plays</h3><span class="muted small">${SCENARIOS.length}</span></div>
    <div class="chips">${cats.map(c => `<button class="chip ${c === cat ? 'on' : ''}" data-act="cat" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="list">${list.map(s => { const w = personFor(s.id); return `<button class="item" data-act="scene" data-id="${s.id}"><div class="badge">${s.emoji}</div><div class="grow"><div class="t">${esc(s.title)}<span class="lvl">${s.level}</span></div><div class="d">with ${esc(w.name)}, the ${esc(s.partner.toLowerCase())}</div></div>${S.done[s.id] ? `<div class="check on">${I.check}</div>` : `<span class="chev">${I.chev}</span>`}</button>`; }).join('')}</div>
    <div class="sec"><h3>Talk about…</h3><span class="muted small">2-minute topics</span></div>
    <div class="list">${TOPICS.slice(0, 60).map(t => `<button class="item plain" data-act="topic" data-id="${t.id}"><div class="grow"><div class="t" style="font-weight:560">${esc(t.prompt)}</div><div class="d">${esc(t.category)} · ${t.level}</div></div>${S.done[t.id] ? `<div class="check on">${I.check}</div>` : `<span class="chev">${I.chev}</span>`}</button>`).join('')}</div>
  </div>`;
  page.body = $('.scroll', page.el);
  const person = mountFace($('.th-person', page.el), P, { crop: 'card' });
  person.mood('happy');
  page.cleanup.push(() => person.destroy());
  page.on({
    ...topBarHandlers,
    me: () => document.querySelector('.tab[data-tab="me"]').click(),
    chat: () => startCall({ mode: 'chat' }),
    two: () => startCall({ mode: 'challenge', topic2: TOPICS[Math.floor(Math.random() * TOPICS.length)] }),
    sparks: () => startCall({ mode: 'sparks' }),
    cat: b => { cat = b.dataset.c; const top = page.body.scrollTop; speakTab(page); page.body.scrollTop = top; },
    scene: b => startCall({ scn: SCENARIOS.find(s => s.id === b.dataset.id) }),
    topic: b => startCall({ mode: 'challenge', topic2: TOPICS.find(t => t.id === b.dataset.id) }),
    rhymes: () => { const s = sheet(`<h3>Rhyme time 🎵</h3><p class="muted">Pick one. ${esc(coach().name)} says it first, then you repeat it line by line.</p><div class="gap"></div><div class="list">${RHYMES.map(r => `<button class="item plain" data-act="pick" data-id="${r.id}"><div class="grow"><div class="t">${esc(r.title)}</div><div class="d">Practises ${esc(r.focus)}</div></div><span class="chev">${I.chev}</span></button>`).join('')}</div>`, { pick: b => { s.close(); startCall({ mode: 'rhyme', rhyme: RHYMES.find(r => r.id === b.dataset.id) }); } }); },
    stories: () => { const s = sheet(`<h3>Story time 📖</h3><p class="muted">Listen to a short story, retell it in your own words, then answer a few questions.</p><div class="gap"></div><div class="list">${STORIES.map(r => `<button class="item plain" data-act="pick" data-id="${r.id}"><div class="grow"><div class="t">${esc(r.title)}<span class="lvl">${r.level}</span></div></div><span class="chev">${I.chev}</span></button>`).join('')}</div>`, { pick: b => { s.close(); startCall({ mode: 'story', story: STORIES.find(r => r.id === b.dataset.id) }); } }); },
  });
}
