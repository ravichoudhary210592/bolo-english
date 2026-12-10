// The partner's mind: instant, rule-based replies that react to what was actually said, the way a friendly
// person would — then keep the conversation going. No key, no account; online look-ups use free public pages.
import { S } from './store.js';
import { PERSONAS, CHAT_TOPICS, REACT, SPARKS } from './data/chat.js';
import { RHYMES, STORIES, FUNFACTS } from './data/fun.js';
import { VOCAB, PHRASES } from './data/content.js';
import { checkGrammar, words as wordsOf, compare } from './analysis.js';

const STOP = new Set('i me my we our you your he she it they them a an the and or but so to of in on at for with from by as is am are was were be been being have has had do does did not no yes yeah ok okay um uh like just really very that this there then than what which who when where why how about also too can could would should will shall may might must its im ive dont didnt cant wont thats theres lot lots some any much many more most well actually basically know think mean get got go went going'.split(' '));
const POS = /\b(good|great|nice|happy|love|loved|enjoy|enjoyed|excited|amazing|awesome|fun|wonderful|fantastic|best|interesting|beautiful|relaxing|relaxed|promoted|promotion|won|passed|delicious|tasty|lovely|perfect|brilliant|cool|glad|proud|peaceful)\b/i;
const NEG = /\b(bad|tired|sick|stress|stressed|stressful|sad|problem|problems|difficult|hard|boring|bored|worried|angry|hate|terrible|lost|missed|late|pain|ill|unfortunately|upset|exhausting|exhausted|hectic|busy|traffic|fever|headache|awful|annoying|frustrating|crazy)\b|\bnot (good|great|well|nice|happy)\b/i;
const SURPRISE = /\b(never|first time|million|lakh|crore|hundreds|thousands|whole night|all night|\d{2,} (years|hours|km|kilometres|kilometers))\b/i;
const LAUGH = /\b(haha|hahaha|lol|funny|joke|hilarious|laughed)\b/i;
const HINGLISH = /\b(hai|nahi|nahin|kya|accha|achha|matlab|haan|bhai|yaar|theek|thik|kaise|kyun|kuch|bahut|mera|meri|tum|aap|hum)\b/gi;

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const lc = s => s && !/^I\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
const ACKS = /^(got it|that makes sense|thanks for sharing( that)?|thanks for that|okay|ok|right|i see|great|perfect|sure|alright|all right|fair enough|understood|thanks|thank you|good|nice|lovely|brilliant|excellent|wonderful|interesting|that's (helpful|great|good|clear|fair|useful|interesting|really helpful)|makes sense|good to know|appreciate (that|it))[^.!?]{0,40}[.!?]\s+/i;

// A shuffle bag: no line repeats until the whole set has been used.
function bag(list) {
  let pool = [];
  const fill = () => { if (!pool.length) pool = list.slice().sort(() => Math.random() - 0.5); };
  const take = () => { fill(); return pool.pop(); };
  take.peek = () => { fill(); return pool[pool.length - 1]; };
  return take;
}

function salient(text) {
  // A proper noun or a number with a unit is what a listener would echo back ("Bengaluru — nice!").
  const caps = (text.match(/(?:^|[^.!?]\s)([A-Z][a-z]{2,}(?: [A-Z][a-z]{2,})?)/g) || []).map(s => s.replace(/^[^A-Z]*/, '').trim()).filter(w => !/^(I|I'm|I've|I'd|Im|The|And|But|So|Yes|No|Yeah|Okay|Ok|Well|My|We|It|In|On|At|Actually|Basically|Honestly|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/.test(w));
  if (caps.length) return caps[caps.length - 1];
  const num = text.match(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty) (years?|months?|hours?|kids?|children|days?|weeks?)\b/i);
  return num ? num[0] : '';
}

function lookupLocal(word) {
  const w = word.toLowerCase();
  const v = VOCAB.find(x => x.w.toLowerCase() === w);
  if (v) return { meaning: v.meaning, example: v.example };
  const p = PHRASES.find(x => x.p.toLowerCase() === w);
  return p ? { meaning: p.meaning, example: p.example } : null;
}
async function fetchJSON(url, ms = 3500) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; } finally { clearTimeout(t); }
}
async function lookupWord(word) {
  const local = lookupLocal(word);
  if (local) return local;
  if (!navigator.onLine) return null;
  const j = await fetchJSON('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word));
  try {
    const d = j[0].meanings[0].definitions.find(x => x.definition) || j[0].meanings[0].definitions[0];
    return { meaning: d.definition, example: d.example || '' };
  } catch (e) { return null; }
}
async function lookupTopic(topic) {
  if (!navigator.onLine) return null;
  const j = await fetchJSON('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(topic.trim().replace(/\s+/g, '_')));
  if (!j || !j.extract || j.type === 'disambiguation') return null;
  const s = j.extract.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  return s.length > 320 ? s.slice(0, 300).replace(/\s\S*$/, '') + '…' : s;
}

function findRhyme(text) {
  const t = text.toLowerCase();
  let best = null, score = 0;
  for (const r of RHYMES) {
    const keys = r.title.toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter(w => w.length > 2);
    const s = keys.filter(k => t.includes(k)).length + (t.includes(r.id) ? 2 : 0);
    if (s > score) { score = s; best = r; }
  }
  return score > 0 ? best : null;
}

/* =========================================================================
   makeBrain({ mode, persona (from avatar PEOPLE), scn, topic, rhyme, story })
   mode: 'chat' | 'scene' | 'challenge' | 'rhyme' | 'story' | 'sparks'
   Each reply(): { say, wait?: true (do not advance), end?: true, lookup?: Promise, slow?: true, mood, gesture }
   ========================================================================= */
export function makeBrain(o) {
  const P = o.persona, me = PERSONAS[P.name] || PERSONAS.Maya;
  const user = (S.profile.name || '').trim();
  const R = {}; for (const k in REACT) R[k] = bag(REACT[k]);
  const fill = s => s.replace(/\{name\}/g, user || 'there').replace(/\s+,/g, ',');
  const state = { turn: 0, probed: false, dk: 0, last: '', topicIdx: 0, qIdx: 0, inTopic: 0, asked: new Set(), rhymeLine: 0, shared: new Set(), rhyme: o.rhyme || null, story: o.story || null, storyStep: 0, spark: 0, sparks: [], mode: o.mode };
  const issues = []; // grammar notes collected for the summary

  // Chat: topic order starts with the day, then shuffles.
  const topics = CHAT_TOPICS.slice();
  if (o.topic) { const i = topics.findIndex(t => t.id === o.topic); if (i > 0) topics.unshift(topics.splice(i, 1)[0]); }
  else { const rest = topics.slice(1).sort(() => Math.random() - 0.5); topics.splice(1, rest.length, ...rest); }
  const topic = () => topics[state.topicIdx % topics.length];

  function nextChatQuestion(withTransition) {
    let t = topic();
    if (state.inTopic >= 3) { state.topicIdx++; state.inTopic = 0; t = topic(); }
    const qs = t.questions.filter(q => !state.asked.has(q.q));
    if (!qs.length) { state.topicIdx++; state.inTopic = 0; return nextChatQuestion(withTransition); }
    const q = qs[0];
    state.asked.add(q.q); state.inTopic++; state.cur = q; state.followed = false;
    if (withTransition && state.inTopic === 1 && state.turn > 1) { const tr = R.transition(); return tr + ' ' + (/[—,-]$/.test(tr) && !/^I\b/.test(q.q) ? q.q[0].toLowerCase() + q.q.slice(1) : q.q); }
    return q.q;
  }

  function react(text) {
    const n = wordsOf(text).length;
    let line, mood = 'happy', gesture = null;
    if (LAUGH.test(text)) { line = R.laugh(); }
    else if (NEG.test(text) && !POS.test(text)) { line = R.negative(); mood = 'concern'; }
    else if (SURPRISE.test(text)) { line = R.surprise(); mood = 'surprise'; }
    else if (POS.test(text)) { line = R.positive(); gesture = Math.random() < 0.25 ? 'thumb' : null; }
    else line = R.neutral();
    const echo = salient(text);
    if (echo && mood !== 'concern' && Math.random() < 0.45) line = `${cap(echo)}${/[!?]$/.test(echo) ? '' : '!'} ${line}`;
    // A gentle recast, as a good teacher does in conversation: say the correct form back, no lecture.
    const gi = checkGrammar(text).filter(i => i.type === 'g' && i.better && i.better.split(' ').length <= 4 && !/\.\.\./.test(i.better));
    if (gi.length && Math.random() < 0.4) line = `${cap(gi[0].better)}? ${line}`;
    if (n >= 28 && Math.random() < 0.4) line += ' ' + R.praise();
    return { line, mood, gesture };
  }

  // Requests that work in every mode.
  async function intents(text) {
    const t = text.toLowerCase().trim();
    if (/\b(repeat( that| it)?|say (that|it) again|once more|come again|pardon|didn'?t (get|catch|hear|understand) (that|you|it)|what did you say|sorry\?$|slowly|slower)\b/.test(t))
      return { say: state.last ? state.last : 'Sure!', wait: true, slow: true, kind: 'repeat' };
    if (/\b(bye|goodbye|good bye|end (the )?call|that'?s all|i (have|need) to go|got to go|gotta go|talk later|see you)\b/.test(t) && wordsOf(t).length <= 9)
      return { say: fill(R.bye()), end: true, gesture: 'wave' };
    const hin = (text.match(HINGLISH) || []).length;
    if (/[ऀ-ॿ]/.test(text) || hin >= 2) return { say: R.hindi() + ' ' + (state.last || ''), wait: true, kind: 'hindi' };
    let m = t.match(/\b(?:what does|what do you mean by|meaning of|what is the meaning of|what'?s the meaning of|define)\s+(?:the word\s+)?["'“]?([a-z][a-z' -]{1,30}?)["'”]?(?:\s+mean)?\??$/);
    if (m) {
      const word = m[1].trim();
      const lookup = lookupWord(word).then(r => r ? `“${cap(word)}” means ${r.meaning.replace(/\.$/, '')}.${r.example ? ' For example: ' + r.example : ''} Anyway — ${lc(state.last)}` : `Hmm, I'm not sure about “${word}”. Let's keep going — ${lc(state.last)}`);
      return { say: 'Good question — one sec.', lookup, wait: true, kind: 'meaning' };
    }
    if (/\b(rhyme|poem|nursery)\b/.test(t) && /\b(teach|tell|sing|say|learn|recite|know|want)\b/.test(t)) {
      const r = findRhyme(t) || RHYMES[Math.floor(Math.random() * RHYMES.length)];
      state.mode = 'rhyme'; state.rhyme = r; state.rhymeLine = 0; state.rhymeStage = 'whole';
      return { say: `Oh, I love that one! Here's “${r.title}”. Just listen first. ${r.lines.join(' ')} Now say it with me, line by line. Repeat after me: ${r.lines[0]}`, kind: 'rhyme', gesture: 'explain' };
    }
    m = t.match(/\b(?:tell me about|who (?:is|was)|what (?:is|are|was)|do you know about)\s+(?:a |an |the )?([a-z0-9][a-z0-9 .'-]{2,40}?)\??$/);
    if (m && !/\b(you|your|it|this|that|there|meaning)\b/.test(m[1]) && state.mode !== 'scene') {
      const topicName = m[1].trim();
      const lookup = lookupTopic(topicName).then(r => r ? `${r} Interesting, right? So — ${lc(state.last)}` : (navigator.onLine ? `Hmm, I don't know much about that one. ${state.last}` : `I can't look that up right now — we're offline. ${state.last}`));
      return { say: 'Ooh, let me think.', lookup, wait: true, kind: 'lookup', gesture: 'think' };
    }
    if (/\b(what about you|how about you|and you\??$|and yourself|what do you (do|think|like)|tell me about yourself|where are you from|you\?$)/.test(t)) {
      const key = state.mode === 'chat' && state.cur ? topic().id : 'work';
      let fact = state.mode === 'scene' ? me.intro : me.facts[key] || me.intro;
      if (state.shared.has(fact)) fact = Object.values(me.facts).find(f => !state.shared.has(f)) || me.intro;
      state.shared.add(fact);
      return { say: `${R.thanksback()} ${fact} ${R.transition()} ${state.mode === 'chat' ? nextChatQuestion(false) : state.last}`, kind: 'aboutme', gesture: 'explain' };
    }
    if (/\b(i don'?t know|no idea|not sure|i can'?t think|nothing really|i don'?t remember)\b/.test(t) && wordsOf(t).length <= 7 && state.dk < 1 && (state.cur || state.scnTurn)) {
      state.dk++;
      const sample = state.mode === 'chat' ? state.cur.sample : state.scnTurn && state.scnTurn.sample;
      return { say: `${R.dontknow()}${sample ? ' You could say something like: ' + sample : ''}`, wait: true, kind: 'dontknow', mood: 'happy' };
    }
    return null;
  }

  /* ---------------- per mode ---------------- */
  let scn = o.scn;
  if (scn) {
    const all = [scn.aiPrompt, scn.closing, ...scn.turns.map(t => t.partner)].join(' ');
    const m = all.match(/\b(?:I'm|I am|[Mm]y name is|[Mm]y name's|[Tt]his is)\s+(?!Sorry|Glad|Happy|Afraid|Sure|Here|Just|Not|So|Really|Still|Also|Calling|Going|From|With|Back)([A-Z][a-z]{2,})\b/);
    if (m && m[1] !== P.name) {
      const re = new RegExp('\\b' + m[1] + '\\b', 'g');
      scn = { ...scn, closing: (scn.closing || '').replace(re, P.name), turns: scn.turns.map(t => ({ ...t, partner: t.partner.replace(re, P.name), sample: (t.sample || '').replace(re, P.name) })) };
    }
  }
  const scnLine = i => { const turn = scn.turns[i]; return turn ? turn.partner : ''; };

  async function reply(text) {
    state.turn++;
    const gi = checkGrammar(text); if (gi.length) issues.push(...gi);
    const special = await intents(text);
    if (special) { if (!special.wait && special.kind !== 'repeat') state.dk = 0; return remember(special); }
    state.dk = 0;
    const n = wordsOf(text).length;
    const r = react(text);

    if (state.mode === 'rhyme') return remember(rhymeReply(text));
    if (state.mode === 'story') return remember(storyReply(text, r));
    if (state.mode === 'sparks') return remember(sparkReply(text, r, n));
    if (state.mode === 'challenge') return remember(challengeReply(text, n));

    // Very short answer: ask for a little more, once.
    if (n <= 3 && !state.probed && !/^(yes|yeah|yep|no|nope|sure|okay|ok)\b/i.test(text)) { state.probed = true; return remember({ say: R.probe(), wait: true, mood: 'happy' }); }
    state.probed = false;

    if (state.mode === 'scene') {
      state.scnIdx = (state.scnIdx || 0) + 1;
      if (state.scnIdx >= scn.turns.length) return remember({ say: `${r.line} ${scn.closing}`, end: true, mood: 'happy', gesture: 'wave' });
      state.scnTurn = scn.turns[state.scnIdx];
      const nextLine = scnLine(state.scnIdx).replace(ACKS, '');
      return remember({ say: `${r.line} ${cap(nextLine)}`, mood: r.mood, gesture: r.gesture });
    }
    // chat
    if (!state.followed && state.cur && n >= 5 && Math.random() < 0.55) {
      state.followed = true;
      const f = state.cur.follow[Math.floor(Math.random() * state.cur.follow.length)];
      return remember({ say: `${r.line} ${f}`, mood: r.mood, gesture: r.gesture });
    }
    // Now and then, share something about themselves, as friends do.
    let share = '';
    if (state.turn % 4 === 2 && me.facts[topic().id] && !state.shared.has(me.facts[topic().id])) { share = ' ' + me.facts[topic().id]; state.shared.add(me.facts[topic().id]); }
    else if (state.turn % 7 === 5) share = ' Oh, fun fact: ' + FUNFACTS[Math.floor(Math.random() * FUNFACTS.length)].text;
    return remember({ say: `${r.line}${share} ${nextChatQuestion(true)}`, mood: r.mood, gesture: r.gesture || (share ? 'explain' : null) });
  }

  function rhymeReply(text) {
    const r = state.rhyme;
    const target = r.lines[state.rhymeLine];
    const c = compare(target, text);
    const good = c.score >= 70;
    if (!good && !state.rhymeRetry) { state.rhymeRetry = true; return { say: `Close! Listen again: ${target}`, wait: true, slow: true, score: c.score, line: target }; }
    state.rhymeRetry = false;
    state.rhymeLine++;
    if (state.rhymeLine >= r.lines.length) {
      state.mode = o.mode === 'rhyme' ? 'rhyme-done' : (scn ? 'scene' : 'chat');
      return { say: `${good ? 'Lovely!' : 'Good effort!'} You've done the whole of “${r.title}”. Want another one? Just say “teach me a rhyme”.`, end: o.mode === 'rhyme', score: c.score, line: target, mood: 'happy', gesture: 'thumb' };
    }
    return { say: `${good ? ['Nice!', 'Perfect.', 'Great.', 'Lovely.'][state.rhymeLine % 4] : 'Okay!'} Next: ${r.lines[state.rhymeLine]}`, score: c.score, line: target };
  }

  function storyReply(text, r) {
    const st = state.story;
    state.storyStep++;
    if (state.storyStep === 1) {
      const hit = st.keywords.filter(k => text.toLowerCase().includes(k)).length;
      return { say: `${hit >= 3 ? 'Great retelling — you got the main points!' : 'Nice try!'} Now tell me: ${st.questions[0]}`, mood: 'happy' };
    }
    if (state.storyStep <= st.questions.length) return { say: `${r.line} ${st.questions[state.storyStep - 1]}`, mood: r.mood };
    return { say: `${r.line} That was a fun one. Thanks for listening!`, end: true, mood: 'happy', gesture: 'wave' };
  }

  function sparkReply(text, r, n) {
    state.spark++;
    const praise = n >= 25 ? R.praise() : n >= 10 ? r.line : R.probe().replace(/\?$/, '') + ' — next time, try to say a bit more!';
    if (state.spark >= state.sparks.length) return { say: `${praise} That's all the quick-fire for now. Great energy!`, end: true, mood: 'happy', gesture: 'thumb' };
    return { say: `${praise} Next one: ${state.sparks[state.spark].text}`, mood: r.mood, spark: state.spark };
  }

  function challengeReply(text, n) {
    // In the 2-minute challenge the partner only nudges; the learner does the talking.
    const pts = (o.topic2 && o.topic2.points) || [];
    const nudges = ['Mm-hm, go on.', 'And then?', 'Oh, interesting — keep going.', 'Why was that?', 'Tell me more.', 'Yes? And?'];
    const p = pts.length && Math.random() < 0.5 ? `What about ${pts[state.turn % pts.length].replace(/\.$/, '').toLowerCase()}?` : nudges[state.turn % nudges.length];
    return { say: p, short: true };
  }

  function remember(r) { if (r && r.say && !r.wait) state.last = lastQuestion(r.say); return r; }
  function lastQuestion(say) { const parts = say.split(/(?<=[.!?])\s+/); const q = parts.filter(p => /\?$/.test(p)); return q.length ? q[q.length - 1] : parts[parts.length - 1]; }

  function opening() {
    let say;
    if (o.mode === 'scene') { state.scnIdx = 0; state.scnTurn = scn.turns[0]; say = scn.turns[0].partner; }
    else if (o.mode === 'challenge') say = `Okay${user ? ', ' + user : ''}! Your two-minute challenge: ${o.topic2.prompt} Take a breath, and go for it — I'll just listen.`;
    else if (o.mode === 'rhyme') { state.rhyme = o.rhyme; state.rhymeLine = 0; say = `Let's do “${o.rhyme.title}”! Listen first. ${o.rhyme.lines.join(' ')} Now you. Repeat after me: ${o.rhyme.lines[0]}`; }
    else if (o.mode === 'story') say = `Story time! It's called “${o.story.title}”. Listen carefully, then tell it back to me in your own words. ${o.story.text} Okay — your turn! Tell me the story.`;
    else if (o.mode === 'sparks') { state.sparks = SPARKS.slice().sort(() => Math.random() - 0.5).slice(0, 5); say = `Quick-fire time! Five fun questions, about thirty seconds each. First one: ${state.sparks[0].text}`; }
    else say = `${fill(R.greet())} ${nextChatQuestion(false)}`;
    state.last = lastQuestion(say);
    return { say, gesture: 'wave', mood: 'happy' };
  }
  function hint() {
    if (state.mode === 'scene' && state.scnTurn) return { hint: state.scnTurn.hint, sample: state.scnTurn.sample };
    if (state.mode === 'chat' && state.cur) return { hint: state.cur.hint, sample: state.cur.sample };
    if (state.mode === 'rhyme' && state.rhyme) return { hint: 'Repeat the line you just heard.', sample: state.rhyme.lines[state.rhymeLine] };
    if (state.mode === 'story' && state.story) return { hint: 'Start with: "It was about a man who..."', sample: '' };
    return { hint: 'Answer in two or three sentences. Add a reason or an example.', sample: '' };
  }
  // Lines that are likely to come next — prepared in advance so the reply can start at once.
  function upcoming() {
    const out = [R.neutral.peek(), R.positive.peek(), R.negative.peek(), R.probe.peek()];
    if (state.mode === 'scene' && scn) { const t = scn.turns[(state.scnIdx || 0) + 1]; if (t) out.push(cap(t.partner.replace(ACKS, ''))); else if (scn.closing) out.push(scn.closing); }
    if (state.mode === 'chat') {
      if (state.cur && !state.followed) out.push(...state.cur.follow);
      const t = topic(); const q = t.questions.find(x => !state.asked.has(x.q)); if (q) out.push(q.q);
    }
    if (state.mode === 'rhyme' && state.rhyme) { const nx = state.rhyme.lines[state.rhymeLine + 1]; if (nx) out.push(nx); }
    return out;
  }
  async function intent(text) { const sp = await intents(text); return sp ? remember(sp) : null; }
  function setLast(t) { state.last = lastQuestion(t); }
  return { opening, reply, hint, issues, upcoming, intent, setLast, get last() { return state.last; }, get mode() { return state.mode; }, get line() { return state.rhyme ? state.rhyme.lines[state.rhymeLine] : ''; } };
}
export { RHYMES, STORIES, SPARKS };
