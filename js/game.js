// What keeps you coming back: XP and levels, daily quests, badges, streak freezes, celebrations.
import { S, save, today, dayKey, streak, totals, srsStats } from './store.js';
import { sfx } from './sfx.js';

/* ---------- Levels ---------- */
const need = l => 30 * l * l + 30 * l; // XP needed to reach level l+1
export function levelInfo(xp = S.xp || 0) {
  let l = 1; while (xp >= need(l)) l++;
  const lo = l === 1 ? 0 : need(l - 1), hi = need(l);
  return { lv: l, cur: xp - lo, span: hi - lo, pct: (xp - lo) / (hi - lo), toNext: hi - xp };
}
export const LEVEL_NAMES = ['', 'Beginner', 'Warming up', 'Chatty', 'Confident', 'Smooth talker', 'Storyteller', 'Fluent-ish', 'Natural', 'Charmer', 'Orator', 'Legend'];
export const levelName = lv => LEVEL_NAMES[Math.min(lv, LEVEL_NAMES.length - 1)];

/* ---------- Daily quests ---------- */
const QUEST_POOL = [
  { id: 'talk3', text: 'Speak for 3 minutes', metric: 'sec', target: 180, icon: '🗣️' },
  { id: 'talk6', text: 'Speak for 6 minutes', metric: 'sec', target: 360, icon: '🔥' },
  { id: 'call1', text: 'Finish a conversation', metric: 'calls', target: 1, icon: '📞' },
  { id: 'call2', text: 'Finish 2 conversations', metric: 'calls', target: 2, icon: '📞' },
  { id: 'ans12', text: 'Give 12 spoken answers', metric: 'answers', target: 12, icon: '💬' },
  { id: 'shadow5', text: 'Score 80%+ on 5 repeat sentences', metric: 'shadowGood', target: 5, icon: '🎯' },
  { id: 'cards8', text: 'Review 8 word cards', metric: 'cards', target: 8, icon: '📚' },
  { id: 'two1', text: 'Finish a 2-minute challenge', metric: 'two', target: 1, icon: '⏱️' },
  { id: 'xp60', text: 'Earn 60 XP', metric: 'xp', target: 60, icon: '⚡' },
  { id: 'fun1', text: 'Do a rhyme, story or quick-fire', metric: 'fun', target: 1, icon: '🎈' },
  { id: 'sound1', text: 'Finish a sound lab', metric: 'sound', target: 1, icon: '👂' },
  { id: 'long3', text: 'Give 3 answers of 20+ words', metric: 'long', target: 3, icon: '🏅' },
];
function seeded(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = s * 16807 % 2147483647) / 2147483647; }
export function quests() {
  const k = dayKey();
  if (!S.quests || S.quests.day !== k) {
    const rnd = seeded(+k.replace(/-/g, ''));
    const pool = QUEST_POOL.slice().sort(() => rnd() - 0.5);
    // always one talking quest first, then two others of different kinds
    const first = pool.find(q => q.metric === 'sec' || q.metric === 'calls');
    const rest = pool.filter(q => q !== first && q.metric !== first.metric);
    const picked = [first, rest[0], rest.find(q => q.metric !== rest[0].metric)];
    S.quests = { day: k, list: picked.map(q => q.id), done: [], chest: false };
    save();
  }
  const m = metrics();
  return S.quests.list.map(id => { const q = QUEST_POOL.find(x => x.id === id) || QUEST_POOL[0]; const v = Math.min(q.target, m[q.metric] || 0); return { ...q, value: v, done: S.quests.done.includes(id), pct: v / q.target }; });
}
export function metrics() { const d = today(); d.m = d.m || {}; d.m.sec = d.sec; d.m.xp = d.xp || 0; return d.m; }

/* ---------- Events from the screens ---------- */
let listeners = [];
export function onGame(fn) { listeners.push(fn); return () => { listeners = listeners.filter(f => f !== fn); }; }
const emit = e => listeners.forEach(f => { try { f(e); } catch (err) { /* ignore */ } });

export function track(metric, n = 1) {
  const m = metrics();
  m[metric] = (m[metric] || 0) + n;
  save();
  checkQuests();
}
export function addXP(n, why) {
  if (!n) return;
  const before = levelInfo().lv;
  S.xp = (S.xp || 0) + n;
  const d = today(); d.xp = (d.xp || 0) + n;
  save();
  emit({ type: 'xp', n, why });
  const after = levelInfo().lv;
  if (after > before) { emit({ type: 'level', lv: after }); sfx.levelUp(); }
  checkQuests();
  checkBadges();
}
function checkQuests() {
  if (!S.quests) return;
  const list = quests();
  for (const q of list) {
    if (!q.done && q.value >= q.target) {
      S.quests.done.push(q.id); save();
      emit({ type: 'quest', q }); sfx.success();
      S.xp = (S.xp || 0) + 10; const d = today(); d.xp = (d.xp || 0) + 10;
    }
  }
  if (!S.quests.chest && S.quests.done.length >= S.quests.list.length) {
    S.quests.chest = true; S.xp += 25; const d = today(); d.xp = (d.xp || 0) + 25; save();
    emit({ type: 'chest' }); track('allquests', 0);
  }
}

/* ---------- Badges ---------- */
export const BADGES = [
  { id: 'first_call', icon: '📞', name: 'First call', desc: 'Finish your first conversation', test: t => t.calls >= 1 },
  { id: 'calls10', icon: '☎️', name: 'Chatterbox', desc: 'Finish 10 conversations', test: t => t.calls >= 10 },
  { id: 'calls50', icon: '🎙️', name: 'Talk show host', desc: 'Finish 50 conversations', test: t => t.calls >= 50 },
  { id: 'streak3', icon: '🔥', name: 'On fire', desc: '3-day streak', test: t => t.streak >= 3 },
  { id: 'streak7', icon: '🌟', name: 'One week strong', desc: '7-day streak', test: t => t.streak >= 7 },
  { id: 'streak30', icon: '👑', name: 'Unstoppable', desc: '30-day streak', test: t => t.streak >= 30 },
  { id: 'min30', icon: '⏳', name: 'Half an hour', desc: 'Speak for 30 minutes in total', test: t => t.sec >= 1800 },
  { id: 'min180', icon: '🏃', name: 'Marathon talker', desc: 'Speak for 3 hours in total', test: t => t.sec >= 10800 },
  { id: 'two1', icon: '⏱️', name: 'Two whole minutes', desc: 'Finish a 2-minute challenge', test: t => t.two >= 1 },
  { id: 'two10', icon: '🏆', name: 'Non-stop', desc: 'Finish ten 2-minute challenges', test: t => t.two >= 10 },
  { id: 'words25', icon: '📚', name: 'Word collector', desc: 'Master 25 words', test: t => t.mastered >= 25 },
  { id: 'perfect', icon: '🎯', name: 'Bullseye', desc: 'Score 100% on a repeat sentence', test: t => t.perfect >= 1 },
  { id: 'rhyme', icon: '🎵', name: 'Rhyme time', desc: 'Finish a nursery rhyme', test: t => t.rhymes >= 1 },
  { id: 'story', icon: '📖', name: 'Storyteller', desc: 'Retell a story', test: t => t.stories >= 1 },
  { id: 'quests', icon: '🎁', name: 'Quest master', desc: 'Finish all daily quests 5 times', test: t => t.chests >= 5 },
  { id: 'lv5', icon: '⭐', name: 'Level 5', desc: 'Reach level 5', test: t => t.lv >= 5 },
  { id: 'lv10', icon: '💎', name: 'Level 10', desc: 'Reach level 10', test: t => t.lv >= 10 },
  { id: 'night', icon: '🦉', name: 'Night owl', desc: 'Practise after 10 pm', test: t => t.night },
  { id: 'early', icon: '🐦', name: 'Early bird', desc: 'Practise before 7 am', test: t => t.early },
];
function lifetime() {
  const t = totals();
  const sum = k => Object.values(S.days).reduce((a, d) => a + ((d.m && d.m[k]) || 0), 0);
  const h = new Date().getHours();
  return { ...t, calls: sum('calls'), two: sum('two'), perfect: sum('perfect'), rhymes: sum('rhymes'), stories: sum('stories'), chests: Object.values(S.days).filter(d => d.m && d.m.allquests !== undefined).length, streak: streak(), lv: levelInfo().lv, mastered: S._mastered || 0, night: h >= 22 && t.sec > 0, early: h < 7 && t.sec > 0 };
}
export function setMastered(n) { S._mastered = n; }
export function checkBadges() {
  const t = lifetime();
  S.badges = S.badges || {};
  for (const b of BADGES) if (!S.badges[b.id] && b.test(t)) { S.badges[b.id] = Date.now(); save(); emit({ type: 'badge', b }); }
}

/* ---------- Streak freeze ---------- */
// One freeze is earned for every 7 days of streak (max 2). A missed day is covered automatically.
export function streakCheck() {
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yk = dayKey(y);
  const y2 = new Date(); y2.setDate(y2.getDate() - 2);
  const yd = S.days[yk], y2d = S.days[dayKey(y2)];
  S.frozen = S.frozen || {};
  if (!(yd && yd.sec >= 60) && !S.frozen[yk] && ((y2d && y2d.sec >= 60) || S.frozen[dayKey(y2)]) && (S.freezes || 0) > 0) {
    S.freezes--; S.frozen[yk] = 1; S.days[yk] = { ...(yd || { sec: 0, sessions: 0, words: 0, wpmSum: 0, wpmN: 0, pronSum: 0, pronN: 0 }), sec: 60, frozen: 1 };
    save();
    return 'used';
  }
  const st = streak();
  S.freezeEarned = S.freezeEarned || 0;
  if (st >= 7 && Math.floor(st / 7) > S.freezeEarned) { S.freezeEarned = Math.floor(st / 7); S.freezes = Math.min(2, (S.freezes || 0) + 1); save(); return 'earned'; }
  return '';
}
