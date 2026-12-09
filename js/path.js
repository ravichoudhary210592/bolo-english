// The learning path: units of short lessons that unlock one after another, with stars to collect.
import { S, save } from './store.js';
import { SCENARIOS } from './data/scenarios.js';
import { SHADOW, SOUNDS, TOPICS } from './data/content.js';
import { RHYMES, STORIES } from './data/fun.js';
import { $, esc, I, sheet, toast } from './ui.js';
import { startCall } from './call.js';
import { repeatDrill, flashcards, soundLesson, ALLWORDS } from './practice.js';
import { addXP } from './game.js';
import { coach } from './avatar.js';
import { mountFace } from './face.js';

const UNITS = [
  { id: 'u1', title: 'Say hello', sub: 'Small talk with new people', color: '#5548F5', cats: ['Social'], chat: 'day', shadow: 'Small talk', words: 'Everyday', sound: 'v-w', two: 'About you', fun: ['rhyme', 'johny'] },
  { id: 'u2', title: 'Everyday life', sub: 'Shops, doctors, banks and food', color: '#0E9F8E', cats: ['Daily life'], chat: 'food', shadow: 'Daily life', words: 'Everyday', sound: 'th-t', two: 'Describe', fun: ['story', 'st1'] },
  { id: 'u3', title: 'At the office', sub: 'Stand-ups, colleagues and feedback', color: '#E0619F', cats: ['Work'], levels: ['B1', 'B2'], chat: 'work', shadow: 'Work', words: 'Work', sound: 'z-j-s', two: 'Work', fun: ['sparks'] },
  { id: 'u4', title: 'Calls & video', sub: 'Phone calls and online meetings', color: '#F08A3C', cats: ['Phone & video'], chat: 'weekend', shadow: 'Opinions', words: 'Opinions', sound: 's-sh', two: 'Opinions', fun: ['story', 'st2'] },
  { id: 'u5', title: 'On the move', sub: 'Airports, hotels and directions', color: '#3B82F6', cats: ['Travel'], chat: 'travel', shadow: 'Stories', words: 'Feelings', sound: 'i-ee', two: 'Stories', fun: ['rhyme', 'twinkle'] },
  { id: 'u6', title: 'Big moments', sub: 'Interviews, raises and tough talks', color: '#7C4DF2', cats: ['Work'], levels: ['C1'], chat: 'goals', shadow: 'Opinions', words: 'Work', sound: 'stress', two: 'Hypothetical', fun: ['sparks'] },
];
const ICON = { chat: '💬', scene: '🎭', shadow: '🎧', words: '📚', sound: '👂', two: '⏱️', rhyme: '🎵', story: '📖', sparks: '⚡' };
const TYPE = { chat: 'Chat', scene: 'Role-play', shadow: 'Repeat after me', words: 'New words', sound: 'Sound lab', two: '2-minute challenge', rhyme: 'Rhyme', story: 'Story', sparks: 'Quick-fire' };

let built = null;
export function units() {
  if (built) return built;
  built = UNITS.map(u => {
    const sc = SCENARIOS.filter(s => u.cats.includes(s.category) && (!u.levels || u.levels.includes(s.level))).sort((a, b) => a.level.localeCompare(b.level));
    const nodes = [{ type: 'chat', ref: u.chat, title: 'Warm-up chat' }];
    const extras = [
      { type: 'shadow', ref: u.shadow, title: 'Repeat after me' },
      { type: 'words', ref: u.words, title: 'New words' },
      { type: 'sound', ref: u.sound, title: (SOUNDS.find(s => s.id === u.sound) || {}).title || 'Sound lab' },
      { type: u.fun[0], ref: u.fun[1] || '', title: u.fun[0] === 'rhyme' ? (RHYMES.find(r => r.id === u.fun[1]) || RHYMES[0]).title : u.fun[0] === 'story' ? (STORIES.find(s => s.id === u.fun[1]) || STORIES[0]).title : 'Quick-fire questions' },
    ];
    sc.forEach((s, i) => { nodes.push({ type: 'scene', ref: s.id, title: s.title }); if (extras[i]) nodes.push(extras[i]); });
    extras.slice(sc.length).forEach(e => nodes.push(e));
    nodes.push({ type: 'two', ref: u.two, title: '2-minute challenge' });
    nodes.forEach((n, i) => { n.id = `${u.id}-${i}`; n.unit = u.id; n.icon = ICON[n.type]; });
    return { ...u, nodes };
  });
  return built;
}
export const allNodes = () => units().flatMap(u => u.nodes);
export function nextNode() { return allNodes().find(n => !S.path[n.id]) || null; }
export function unitOf(node) { return units().find(u => u.id === node.unit); }
export function pathStats() { const all = allNodes(); const done = all.filter(n => S.path[n.id]).length; return { done, total: all.length, stars: all.reduce((a, n) => a + (S.path[n.id] || 0), 0) }; }

let pending = null;
export function completeNode(id, stars) {
  if (!id) return;
  const was = S.path[id] || 0;
  S.path[id] = Math.max(was, stars || 1);
  save();
  if (!was) {
    addXP(5, 'lesson');
    const u = units().find(x => x.nodes.some(n => n.id === id));
    if (u && u.nodes.every(n => S.path[n.id])) { addXP(40, 'unit'); setTimeout(() => toast(`Unit complete: ${u.title}! +40 XP 🎉`, 3500), 900); }
  }
}
// For lessons that are not calls (drills, words, sounds): they report back when finished.
export function finishPending(stars) { if (pending) { completeNode(pending, stars); pending = null; } }

export function startNode(n) {
  pending = null;
  if (n.type === 'chat') return startCall({ mode: 'chat', topic: n.ref, node: n.id, title: 'Warm-up chat' });
  if (n.type === 'scene') { const scn = SCENARIOS.find(s => s.id === n.ref); return startCall({ scn, node: n.id }); }
  if (n.type === 'two') { const pool = TOPICS.filter(t => t.category === n.ref); const t = pool[Math.floor(Math.random() * pool.length)] || TOPICS[0]; return startCall({ mode: 'challenge', topic2: t, node: n.id }); }
  if (n.type === 'rhyme') return startCall({ mode: 'rhyme', rhyme: RHYMES.find(r => r.id === n.ref) || RHYMES[0], node: n.id });
  if (n.type === 'story') return startCall({ mode: 'story', story: STORIES.find(s => s.id === n.ref) || STORIES[0], node: n.id });
  if (n.type === 'sparks') return startCall({ mode: 'sparks', node: n.id });
  pending = n.id;
  if (n.type === 'shadow') { const pool = SHADOW.filter(x => x.topic === n.ref); return repeatDrill({ title: 'Repeat after me', kind: 'Shadowing', plan: 'sh', items: pool.sort(() => Math.random() - 0.5).slice(0, 6).map(x => ({ text: x.text, pre: x.topic })) }); }
  if (n.type === 'words') return flashcards(ALLWORDS.filter(v => v.tag === n.ref), true);
  if (n.type === 'sound') return soundLesson(SOUNDS.find(s => s.id === n.ref) || SOUNDS[0]);
}

export function openNode(n) {
  const next = nextNode();
  const all = allNodes();
  const locked = next && all.indexOf(n) > all.indexOf(next);
  if (locked) { toast('Finish the lessons before this one first 🔒'); return; }
  const u = unitOf(n), stars = S.path[n.id] || 0;
  const s = sheet(`<div class="node-sheet" style="--uc:${u.color}"><div class="ns-icon">${n.icon}</div><div class="tiny b muted">${esc(u.title.toUpperCase())} · ${esc(TYPE[n.type])}</div><h3 style="margin-top:4px">${esc(n.title)}</h3>
    ${stars ? `<div class="stars small">${[1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}">★</span>`).join('')}</div>` : '<p class="muted">About 3 minutes · +5 XP for finishing</p>'}
    <div class="gap"></div><button class="btn" data-act="go" style="background:${u.color}">${stars ? 'Practise again' : 'Start'}</button></div>`, { go: () => { s.close(); startNode(n); } });
}

/* ---------- The path screen ---------- */
export function pathTab(page) {
  const next = nextNode(), st = pathStats();
  const all = allNodes();
  const nIdx = next ? all.indexOf(next) : all.length;
  let html = `<div class="big-title"><div><div class="sub">${st.done} of ${st.total} lessons · ${st.stars} ★</div><h1>Your path</h1></div></div>`;
  for (const u of units()) {
    const d = u.nodes.filter(n => S.path[n.id]).length;
    html += `<div class="unit-head" style="--uc:${u.color}"><div><div class="tiny b" style="opacity:.85">UNIT ${u.id.slice(1)}</div><div class="ut">${esc(u.title)}</div><div class="us">${esc(u.sub)}</div></div><div class="up">${d}/${u.nodes.length}</div></div><div class="nodes">`;
    u.nodes.forEach((n, i) => {
      const gi = all.indexOf(n), done = S.path[n.id], cur = gi === nIdx, locked = gi > nIdx;
      const x = Math.round(Math.sin(i * 0.9) * 26);
      html += `<div class="node-row" style="transform:translateX(${Math.round(x * 2.2)}px)"><button class="node ${done ? 'done' : ''} ${cur ? 'cur' : ''} ${locked ? 'locked' : ''}" style="--uc:${u.color}" data-act="node" data-id="${n.id}" aria-label="${esc(n.title)}">${cur ? '<span class="start-tip">START</span>' : ''}<span class="ni">${locked ? '🔒' : n.icon}</span></button>
        ${done ? `<div class="nstars">${[1, 2, 3].map(k => `<span class="${k <= done ? 'on' : ''}">★</span>`).join('')}</div>` : `<div class="nlabel">${esc(n.title)}</div>`}${cur ? '<div class="node-coach"></div>' : ''}</div>`;
    });
    html += '</div>';
  }
  page.el.innerHTML = `<div class="scroll path-scroll">${html}<div style="height:40px"></div></div>`;
  page.body = $('.scroll', page.el);
  const nc = page.el.querySelector('.node-coach');
  if (nc) { const p = mountFace(nc, coach(), { crop: 'card' }); p.mood('happy'); page.cleanup.push(() => p.destroy()); }
  page.on({ node: b => openNode(allNodes().find(n => n.id === b.dataset.id)) });
  const cur = page.el.querySelector('.node.cur');
  if (cur) requestAnimationFrame(() => cur.scrollIntoView({ block: 'center' }));
}
