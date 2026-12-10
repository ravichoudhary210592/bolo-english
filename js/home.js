// Home, Me (progress and badges), Settings and the first-run welcome.
import { S, save, saveNow, today, streak, lastDays, totals, resetAll, exportData, importData, srsDue, srsStats } from './store.js';
import { UPGRADES, VOCAB, TOPICS } from './data/content.js';
import { stt, speak, englishVoices, removePack, STT_MODELS, natural, NATURAL_MB } from './speech.js';
import { $, esc, I, push, sheet, toast, confirmSheet, speechSetup, voiceSetup, aiSetup, fmtMin, refreshRoot } from './ui.js';
import { ai, AI_MB } from './ai.js';
import { openVoiceLab } from './voicelab.js';
import { coach, ACCENTS } from './avatar.js';
import { mountFace, preloadFace } from './face.js';
import { startCall } from './call.js';
import { nextNode, unitOf, startNode, pathStats } from './path.js';
import { levelInfo, levelName, quests, BADGES, streakCheck, setMastered, onGame } from './game.js';
import { flashcards, ALLWORDS, mistakesPage } from './practice.js';
import { Ears, appleAvailable, unlockAudio } from './ears.js';
import { scenarioOfDay } from './speak.js';
import { sfx, confetti } from './sfx.js';

const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const dayIndex = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

export function topBar() {
  const L = levelInfo(), st = streak(), d = today();
  return `<div class="topbar">
    <button class="tb-chip" data-act="streakinfo"><span class="fl ${d.sec >= 60 ? 'lit' : ''}">🔥</span><b>${st}</b></button>
    <button class="tb-chip" data-act="xpinfo"><span>⚡</span><b>${d.xp || 0}</b><small>XP today</small></button>
    <button class="tb-lvl" data-act="me"><span class="lv">Lv ${L.lv}</span><span class="lvbar"><i style="width:${Math.round(L.pct * 100)}%"></i></span></button>
  </div>`;
}
export const topBarHandlers = {
  streakinfo: () => sheet(`<div class="center"><div style="font-size:64px">🔥</div><h3>${streak()}-day streak</h3><p class="muted">Speak for at least one minute a day to keep it going.</p>
    <div class="gap"></div><div class="card"><b>❄️ Streak freezes: ${S.freezes || 0}/2</b><p class="muted small" style="margin-top:4px">You earn one for every 7 days in a row. If you miss a day, a freeze saves your streak automatically.</p></div>
    <div class="gap"></div><button class="btn" data-act="close">Got it</button></div>`),
  xpinfo: () => { const L = levelInfo(); sheet(`<div class="center"><div style="font-size:56px">⚡</div><h3>Level ${L.lv} · ${esc(levelName(L.lv))}</h3><p class="muted">${S.xp || 0} XP in total. ${L.toNext} XP to level ${L.lv + 1}.</p>
    <div class="lvl-bar" style="margin:14px 0"><i style="width:${Math.round(L.pct * 100)}%"></i></div>
    <div class="card" style="text-align:left"><p class="small">Every spoken answer: <b>+1 to +3 XP</b></p><p class="small">Finishing a conversation: <b>+10 to +25 XP</b></p><p class="small">Each daily quest: <b>+10 XP</b>, all three: <b>+25 XP</b></p><p class="small">A whole unit of the path: <b>+40 XP</b></p></div>
    <div class="gap"></div><button class="btn" data-act="close">Got it</button></div>`); },
};

export function homeTab(page) {
  const fz = streakCheck();
  if (fz === 'used') setTimeout(() => toast('❄️ A streak freeze saved your streak yesterday!', 3800), 600);
  if (fz === 'earned') setTimeout(() => toast('❄️ You earned a streak freeze for 7 days in a row!', 3800), 600);
  setMastered(srsStats(ALLWORDS).mastered);
  preloadFace(coach());
  const d = today(), goal = S.profile.goal * 60, P = coach();
  const h = new Date().getHours();
  const hello = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const sod = scenarioOfDay();
  const nn = nextNode(), u = nn ? unitOf(nn) : null, ps = pathStats();
  const qs = quests();
  const word = VOCAB[dayIndex() % VOCAB.length];
  const tip = UPGRADES[dayIndex() % UPGRADES.length];
  const pct = Math.min(1, d.sec / goal);
  const lines = d.sec >= goal ? ['You hit your goal today! Fancy one more chat?', 'Goal done! I\'m always up for another chat.']
    : d.sec ? [`Just ${fmtMin(goal - d.sec)} more to hit today's goal. Shall we?`, 'Welcome back! Let\'s keep going.']
      : [`Let's talk about <b>${esc(sod.title.toLowerCase())}</b> today!`, 'Ready for a quick chat? Tell me about your day.', 'I\'ve got a fun question for you. Call me!'];
  const line = lines[dayIndex() % lines.length];
  page.el.innerHTML = `<div class="scroll home">
    ${topBar()}
    ${S.aiCrashed && S.settings.aiBrain === false ? `<button class="banner tap w" data-act="aicrash"><div class="badge w">${I.alert}</div><div class="grow"><div class="t">The AI partner was switched off</div><div class="d">iPhone closed Bolo while loading it (not enough memory). Tap for what to try.</div></div><span class="chev">${I.chev}</span></button>` : ''}
    ${!ai.installed && navigator.gpu && !S.aiDismissed ? `<button class="banner tap ai-banner" data-act="getai"><div class="badge">${I.spark}</div><div class="grow"><div class="t">Let ${esc(P.name)} really understand you</div><div class="d">On-phone AI partner, like Stimuler · ${AI_MB} MB once · private</div></div><span class="chev">${I.chev}</span></button>` : ''}
    ${!S.voiceLabSeen ? `<button class="banner tap" data-act="voicelab"><div class="badge">${I.speaker}</div><div class="grow"><div class="t">Find ${esc(P.name)}'s most human voice</div><div class="d">Hear the options side by side and pick one</div></div><span class="chev">${I.chev}</span></button>` : ''}
    ${isIOS && !standalone() && !S.installSeen ? `<button class="banner tap w" data-act="install"><div class="badge w">${I.home}</div><div class="grow"><div class="t">Add Bolo to your Home Screen</div><div class="d">It opens like an app, full screen.</div></div><span class="chev">${I.chev}</span></button>` : ''}
    <div class="hello-card">
      <div class="hc-person"></div>
      <div class="hc-body">
        <div class="hc-hi">${hello}${S.profile.name ? ', ' + esc(S.profile.name) : ''}!</div>
        <div class="hc-say">${line}</div>
        <button class="btn call-btn" data-act="call">${I.mic} Call ${esc(P.name)}</button>
      </div>
    </div>
    <div class="quick-row">
      <button class="qr tap" data-act="two"><span>⏱️</span><b>2-minute</b><small>challenge</small></button>
      <button class="qr tap" data-act="sparks"><span>⚡</span><b>Quick-fire</b><small>5 fun questions</small></button>
      <button class="qr tap" data-act="test"><span>🎯</span><b>Speaking test</b><small>1 min · your band</small></button>
    </div>
    ${nn ? `<button class="path-card tap" data-act="continue" style="--uc:${u.color}">
      <div class="pc-top"><span class="tiny b">UNIT ${u.id.slice(1)} · ${esc(u.title.toUpperCase())}</span><span class="tiny">${ps.done}/${ps.total}</span></div>
      <div class="pc-main"><div class="pc-node">${nn.icon}</div><div class="grow"><div class="pc-t">${esc(nn.title)}</div><div class="pc-s">Next on your path</div></div><span class="pc-go">Start</span></div>
      <div class="pc-bar"><i style="width:${Math.round((ps.done / ps.total) * 100)}%"></i></div></button>` : ''}
    <div class="sec"><h3>Daily quests</h3><span class="muted small">${qs.filter(q => q.done).length}/3 ${S.quests && S.quests.chest ? '🎁 opened' : '🎁'}</span></div>
    <div class="quests">
      <div class="q-goal"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" class="qg-bg"/><circle cx="22" cy="22" r="18" class="qg-fg" stroke-dasharray="113.1" stroke-dashoffset="${(113.1 * (1 - pct)).toFixed(1)}"/></svg><div><b>${Math.floor(d.sec / 60)} of ${S.profile.goal} min</b><small>today's speaking goal</small></div></div>
      ${qs.map(q => `<div class="quest ${q.done ? 'done' : ''}"><span class="qi">${q.icon}</span><div class="grow"><div class="qt">${esc(q.text)}</div><div class="qbar"><i style="width:${Math.round(q.pct * 100)}%"></i></div></div><span class="qv">${q.done ? '✓' : `${q.metric === 'sec' ? Math.floor(q.value / 60) : q.value}/${q.metric === 'sec' ? q.target / 60 : q.target}`}</span></div>`).join('')}
    </div>
    <div class="sec"><h3>Word of the day</h3></div>
    <button class="card tap wod" data-act="word"><div class="row"><div class="grow"><div class="wod-w">${esc(word.w)}</div><div class="muted small">${esc(word.pos)} · ${esc(word.meaning)}</div>${S.settings.hindi ? `<div class="hi">${esc(word.hi)}</div>` : ''}</div><span class="side-btn">${I.speaker}</span></div><div class="wod-ex">“${esc(word.example)}”</div></button>
    <div class="sec"><h3>Sound more natural</h3></div>
    <button class="card tap" data-act="tip" style="display:block;width:100%;text-align:left"><div class="muted" style="text-decoration:line-through;text-decoration-color:var(--bad)">${esc(tip.plain)}</div><div style="font-size:19px;font-weight:700;margin-top:4px;color:var(--good)">${esc(tip.better)}</div><div class="muted small" style="margin-top:6px">${esc(tip.note)}</div></button>
  </div>`;
  page.body = $('.scroll', page.el);
  const person = mountFace($('.hc-person', page.el), P, { crop: 'card' });
  person.mood('happy');
  setTimeout(() => person.gesture('wave'), 700);
  page.cleanup.push(() => person.destroy());
  page.on({
    ...topBarHandlers,
    me: () => document.querySelector('.tab[data-tab="me"]').click(),
    install: () => { S.installSeen = 1; save(); installSheet(); },
    voicelab: () => openVoiceLab(() => {}),
    getai: () => aiSetup(() => refreshRoot()),
    aicrash: () => sheet(`<h3>Free up memory for the AI partner</h3><ol class="steps"><li>Close other apps, especially games and the camera.</li><li>In Bolo Settings, turn off <b>Realistic 3D partner</b> (the drawn partner uses far less memory).</li><li>In Voice lab, use an iPhone voice instead of the Studio voice.</li><li>Then switch the <b>AI partner</b> back on in Settings.</li></ol><div class="gap"></div><button class="btn" data-act="close">OK</button>`).onClose = () => { S.aiCrashed = 0; save(); refreshRoot(); },
    getvoice: () => voiceSetup(() => { refreshRoot(); speak(`Hi${S.profile.name ? ' ' + S.profile.name : ''}! This is my new voice. Much better, right?`, { gender: P.g, kv: P.kv }); }),
    call: () => startCall({ mode: 'chat' }),
    two: () => startCall({ mode: 'challenge', topic2: TOPICS[Math.floor(Math.random() * TOPICS.length)] }),
    sparks: () => startCall({ mode: 'sparks' }),
    scene: () => startCall({ scn: sod }),
    test: () => { const pool = TOPICS.filter(t => /About you|Describe|Opinions/.test(t.category)); startCall({ mode: 'challenge', test: true, seconds: 60, title: 'Speaking test', topic2: pool[Math.floor(Math.random() * pool.length)] || TOPICS[0] }); },
    continue: () => startNode(nn),
    word: () => { speak(word.w + '. ' + word.example, { gender: P.g, kv: P.kv }); if (!S.srs[word.w]) { S.srs[word.w] = { box: 0, due: 0 }; save(); toast('Added to your word review'); } },
    tip: () => speak(tip.better, { gender: P.g, kv: P.kv }),
  });
}

function installSheet() {
  sheet(`<h3>Add to Home Screen</h3><ol class="steps"><li>Tap the <b>Share</b> button in Safari.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>Bolo</b> from your Home Screen.</li></ol><p class="muted small">Tip: if instant listening doesn't work from the Home Screen icon on your iOS version, use Bolo in a Safari tab instead — it works there.</p><div class="gap"></div><button class="btn" data-act="close">Got it</button>`);
}

/* ---------- Me: progress, badges, settings ---------- */
export function meTab(page) {
  const t = totals(), L = levelInfo(), st = streak(), week = lastDays(7), goal = S.profile.goal * 60;
  const max = Math.max(goal, ...week.map(d => d.sec), 1), ps = pathStats();
  const got = BADGES.filter(b => S.badges && S.badges[b.id]).length;
  page.el.innerHTML = `<div class="scroll">
    <div class="me-head"><div class="me-av">${esc((S.profile.name || 'You').slice(0, 1).toUpperCase())}</div><div class="grow"><h1>${esc(S.profile.name || 'You')}</h1><div class="muted">Level ${L.lv} · ${esc(levelName(L.lv))}</div><div class="lvl-bar" style="margin-top:8px"><i style="width:${Math.round(L.pct * 100)}%"></i></div><div class="tiny muted" style="margin-top:4px">${S.xp || 0} XP · ${L.toNext} to level ${L.lv + 1}</div></div><button class="icon-btn" data-act="settings" style="background:var(--card);box-shadow:var(--shadow)">${I.gear}</button></div>
    <div class="grid">
      <div class="stat"><div class="v">🔥 ${st}</div><div class="k">Day streak · ❄️ ${S.freezes || 0}</div></div>
      <div class="stat"><div class="v">${t.sec < 3600 ? Math.round(t.sec / 60) + '<small> min</small>' : (t.sec / 3600).toFixed(1) + '<small> h</small>'}</div><div class="k">Speaking time</div></div>
      <div class="stat"><div class="v">${t.words.toLocaleString()}</div><div class="k">Words spoken</div></div>
      <div class="stat"><div class="v">${ps.stars} ★</div><div class="k">${ps.done} lessons done</div></div>
    </div>
    <div class="sec"><h3>This week</h3><span class="muted small">Goal ${S.profile.goal} min/day</span></div>
    <div class="card"><div class="bars">${week.map((d, i) => `<div class="col ${i === 6 ? 'now' : ''}"><div class="bar ${d.sec >= goal ? 'hit' : ''}" style="height:${Math.max(3, (d.sec / max) * 100)}%"></div><span>${d.label}</span></div>`).join('')}</div>
      <p class="muted small" style="margin-top:10px">${Math.round(week.reduce((s, d) => s + d.sec, 0) / 60)} minutes this week${t.wpm ? ` · average pace ${t.wpm} words/min` : ''}</p></div>
    <div class="sec"><h3>Badges</h3><span class="muted small">${got}/${BADGES.length}</span></div>
    <div class="badges">${BADGES.map(b => `<button class="bdg ${S.badges && S.badges[b.id] ? 'got' : ''}" data-act="badge" data-id="${b.id}"><span>${b.icon}</span><small>${esc(b.name)}</small></button>`).join('')}</div>
    <div class="sec"><h3>More</h3></div>
    <div class="list">
      <button class="item" data-act="mistakes"><div class="badge w">${I.alert}</div><div class="grow"><div class="t">My mistakes</div><div class="d">${S.mistakes.filter(m => !m.done).length} to practise</div></div><span class="chev">${I.chev}</span></button>
      <button class="item" data-act="history"><div class="badge">${I.clock}</div><div class="grow"><div class="t">Recent sessions</div><div class="d">${t.sessions} in total</div></div><span class="chev">${I.chev}</span></button>
      <button class="item" data-act="settings"><div class="badge g">${I.gear}</div><div class="grow"><div class="t">Settings</div><div class="d">Partner, voice, listening, data</div></div><span class="chev">${I.chev}</span></button>
    </div></div>`;
  page.body = $('.scroll', page.el);
  page.on({
    settings: () => settingsPage(),
    mistakes: () => mistakesPage(),
    badge: b => { const x = BADGES.find(y => y.id === b.dataset.id); const when = S.badges && S.badges[x.id]; sheet(`<div class="center"><div style="font-size:64px;${when ? '' : 'filter:grayscale(1);opacity:.5'}">${x.icon}</div><h3>${esc(x.name)}</h3><p class="muted">${esc(x.desc)}</p>${when ? `<p class="small" style="margin-top:6px">Earned ${new Date(when).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>` : ''}<div class="gap"></div><button class="btn" data-act="close">OK</button></div>`); },
    history: () => push(p => p.set({ title: 'Recent sessions', body: S.history.length ? `<div class="list" style="margin-top:8px">${S.history.slice(0, 60).map(x => `<div class="item plain"><div class="grow"><div class="t" style="font-weight:580;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(x.title)}</div><div class="d">${esc(x.kind)} · ${new Date(x.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}${x.sec ? ' · ' + fmtMin(x.sec) : ''}</div></div>${x.score !== null && x.score !== undefined ? `<span class="lvl">${x.score}</span>` : ''}</div>`).join('')}</div>` : '<div class="empty"><div class="e">🗓️</div>Your sessions will appear here.</div>' })),
  });
}

function settingsPage() {
  push(page => {
    const draw = async () => {
      const voices = englishVoices();
      let est = '';
      try { const e = await navigator.storage.estimate(); est = (e.usage / 1048576).toFixed(0) + ' MB used on this device'; } catch (e) { /* ignore */ }
      const sw = (k, on) => `<button class="switch ${on ? 'on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${on}"></button>`;
      const seg = (act, cur, opts) => `<div class="seg" style="margin:0">${opts.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
      const broken = S.earsBroken && Object.keys(S.earsBroken).length;
      page.set({ title: 'Settings', body: `
        <div class="sec"><h3>You</h3></div>
        <div class="card"><label class="field" style="margin-top:0"><span>Name</span><input id="s-name" value="${esc(S.profile.name)}" placeholder="Your name" autocomplete="off"></label>
          <label class="field"><span>Level</span><select id="s-level">${[['B1', 'Intermediate (B1)'], ['B2', 'Upper intermediate (B2)'], ['C1', 'Advanced (C1)']].map(([v, l]) => `<option value="${v}" ${S.profile.level === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field"><span>Daily speaking goal</span><select id="s-goal">${[5, 10, 15, 20, 30].map(g => `<option value="${g}" ${S.profile.goal === g ? 'selected' : ''}>${g} minutes</option>`).join('')}</select></label></div>
        <div class="sec"><h3>Your partner</h3></div>
        <div class="card"><div class="tiny b muted" style="margin:0 4px 6px">ACCENT</div>${seg('acc', S.settings.accent, Object.entries(ACCENTS).map(([k, a]) => [k, a.label]))}
          <div class="tiny b muted" style="margin:12px 4px 6px">WHO</div>${seg('gender', S.settings.partner || 'any', [['any', 'Either'], ['f', 'Woman'], ['m', 'Man']])}</div>
        <div class="sec"><h3>AI partner</h3></div>
        <div class="card"><div class="row"><div class="badge ${ai.installed ? 'g' : ''}">${I.spark}</div><div class="grow"><div class="b">Understands and corrects you</div><div class="small muted">${!navigator.gpu ? 'Needs iOS 26 or later (graphics chip)' : ai.installed ? (S.settings.aiBrain === false ? 'Downloaded · switched off' : 'On · runs on your iPhone, offline') : `Not downloaded · ${AI_MB} MB`}</div></div>
          ${ai.installed ? `<button class="switch ${S.settings.aiBrain !== false ? 'on' : ''}" data-act="toggle" data-k="aiBrain" role="switch"></button>` : navigator.gpu ? `<button class="btn sm" data-act="get-ai">Get</button>` : ''}</div>
          ${ai.installed ? `<div class="gap"></div><button class="link small" data-act="rm-ai">Remove (frees ${AI_MB} MB)</button>` : ''}
          <p class="muted tiny" style="margin-top:8px">Off or not downloaded: your partner uses quick built-in replies instead.</p></div>
        <div class="sec"><h3>Conversation speed</h3></div>
        <div class="card"><div class="tiny b muted" style="margin:0 4px 6px">REPLY AFTER I STOP TALKING</div>${seg('speed', S.settings.replySpeed || 'natural', [['quick', 'Quick'], ['natural', 'Natural'], ['relaxed', 'Relaxed']])}
          <p class="muted tiny" style="margin-top:10px">Quick ≈ ⅔ second, Natural ≈ 1 second, Relaxed ≈ 1½ seconds. It always waits longer if you stop on “and”, “because”, “um”…</p>
          <div class="tiny b muted" style="margin:14px 4px 6px">LISTENING</div>${seg('ears', S.settings.ears || 'auto', [['auto', '⚡ Instant + backup'], ['local', '📱 On-phone only']])}
          <label class="field"><span>My English is closest to</span><select id="s-reclang">${[['en-IN', 'Indian English'], ['en-US', 'American English'], ['en-GB', 'British English']].map(([v, l]) => `<option value="${v}" ${(S.settings.recLang || 'en-IN') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${broken ? `<div class="gap"></div><button class="btn soft sm" data-act="retry-ears" style="width:100%">Try instant listening again</button><p class="muted tiny" style="margin-top:6px">Instant listening was switched off because the iPhone did not respond (${esc(S.earsWhy || '')}).</p>` : ''}
          <p class="muted tiny" style="margin-top:10px">Instant uses your iPhone's own speech recognition (no account or key needed). If it is not available, the small on-phone pack is used and works offline.</p></div>
        <div class="sec"><h3>Voice</h3></div>
        <button class="card tap vl-entry" data-act="voicelab" style="display:block;width:100%;text-align:left"><div class="row"><div class="badge">${I.speaker}</div><div class="grow"><div class="b">Voice lab</div><div class="small muted">Now using: ${S.settings.voiceEngine === 'kokoro' ? 'Studio voice (Kokoro)' : S.settings.voiceEngine === 'phone' ? 'iPhone voice' : natural.installed ? 'Natural voice (Piper)' : 'iPhone voice'} · hear and compare all voices</div></div><span class="chev">${I.chev}</span></div></button>
        <div class="gap"></div>
        <div class="card"><label class="field" style="margin-top:0"><span>iPhone voice (used when “iPhone voice” is chosen)</span><select id="s-voice"><option value="">Automatic (matches the partner)</option>${voices.map(v => `<option value="${esc(v.voiceURI)}" ${S.settings.voice === v.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></label>
          <label class="field"><span>Speed · <b id="s-rate-l">${S.settings.rate.toFixed(2)}×</b></span><input id="s-rate" type="range" min="0.7" max="1.2" step="0.05" value="${S.settings.rate}"></label>
          <div class="gap"></div><button class="btn soft sm" data-act="test" style="width:100%">${I.speaker} Test voice</button>
          <p class="muted tiny" style="margin-top:10px">For voices that sound like real people, download “Enhanced” or “Premium” English voices — e.g. Rishi or Veena (India), Kate or Daniel (UK), Karen or Lee (Australia) — in iPhone Settings → Accessibility → Spoken Content → Voices → English. Bolo uses them automatically.</p></div>
        <div class="gap"></div>
        <div class="list">
          <div class="item plain"><div class="grow"><div class="t">Realistic 3D partner</div><div class="d">Off: an illustrated character (lighter, works offline right away)</div></div>${sw('realistic', S.settings.realistic !== false)}</div>
          <div class="item plain"><div class="grow"><div class="t">Captions in calls</div></div>${sw('captions', S.settings.captions !== false)}</div>
          <div class="item plain"><div class="grow"><div class="t">Sound effects</div></div>${sw('sounds', S.settings.sounds !== false)}</div>
          <div class="item plain"><div class="grow"><div class="t">Hindi explanations</div><div class="d">Show हिंदी notes with corrections and words</div></div>${sw('hindi', S.settings.hindi)}</div></div>
        <div class="sec"><h3>On-phone speech pack</h3></div>
        <div class="card"><div class="row"><div class="badge ${stt.installed ? 'g' : ''}">${I.wave}</div><div class="grow"><div class="b">Backup listening</div><div class="small muted">${stt.installed ? 'Installed · works offline' : 'Not downloaded — used only if instant listening is unavailable'}</div></div>
          ${stt.installed ? `<button class="btn danger sm" data-act="rm-stt">Remove</button>` : `<button class="btn sm" data-act="get-stt">Get</button>`}</div>
          <label class="field"><span>Pack</span><select id="s-stt">${Object.entries(STT_MODELS).map(([k, v]) => `<option value="${k}" ${S.settings.sttModel === k ? 'selected' : ''}>${v.label} · ${v.size}</option>`).join('')}</select></label></div>
        <div class="sec"><h3>Your data</h3></div>
        <div class="card"><p class="muted small">Progress is stored only on this iPhone. Recordings are never saved or uploaded. ${est ? esc(est) + '.' : ''}</p><div class="gap"></div>
          <div class="btns"><button class="btn ghost sm" data-act="export">Back up</button><button class="btn ghost sm" data-act="import">Restore</button></div>
          <div class="gap"></div><button class="btn danger sm" data-act="reset" style="width:100%">Erase all progress</button></div>
        <div class="sec"><h3>Credits</h3></div>
        <div class="card"><p class="muted small">3D people: sample avatars by <b>Avaturn</b> and <b>Avatar SDK (MetaPerson)</b>, distributed with the open-source <b>TalkingHead</b> project by Mika Suominen, for non-commercial use. 3D engine: <b>three.js</b> (MIT). On-phone speech: <b>Moonshine</b> by Useful Sensors (MIT) via <b>Transformers.js</b>. Natural voices: <b>Piper</b> (MIT) with the Hi-Fi Captain voices, via piper-tts-web. AI partner: <b>Gemma 3 1B</b> by Google (Gemma terms of use). Word look-ups: Free Dictionary API and Wikipedia.</p></div>
        <p class="muted tiny center" style="margin-top:18px">Bolo English · version 2.0 · personal, non-commercial use</p>` });
      const bind = (id, fn) => page.$(id).addEventListener('change', e => { fn(e.target.value); save(); });
      bind('#s-name', v => { S.profile.name = v.trim(); });
      bind('#s-level', v => { S.profile.level = v; });
      bind('#s-goal', v => { S.profile.goal = +v; });
      bind('#s-voice', v => { S.settings.voice = v; });
      bind('#s-reclang', v => { S.settings.recLang = v; });
      bind('#s-stt', v => { S.settings.sttModel = v; stt.loaded = false; draw(); });
      page.$('#s-rate').addEventListener('input', e => { S.settings.rate = +e.target.value; page.$('#s-rate-l').textContent = S.settings.rate.toFixed(2) + '×'; save(); });
    };
    draw();
    page.on({
      toggle: b => { const k = b.dataset.k; const on = !b.classList.contains('on'); S.settings[k] = on; b.classList.toggle('on', on); save(); },
      acc: b => { S.settings.accent = b.dataset.v; save(); draw(); },
      gender: b => { S.settings.partner = b.dataset.v; save(); draw(); },
      speed: b => { S.settings.replySpeed = b.dataset.v; save(); draw(); },
      voicelab: () => openVoiceLab(draw),
      'get-ai': () => aiSetup(draw),
      'rm-ai': async () => { if (await confirmSheet('Remove the AI partner?', 'Frees about ' + AI_MB + ' MB. Your partner goes back to quick built-in replies.', 'Remove', true)) { await ai.remove(); draw(); } },
      voiceeng: b => { S.settings.voiceEngine = b.dataset.v; save(); draw(); if (b.dataset.v === 'natural' && !natural.installed) voiceSetup(draw); },
      'get-voice': () => voiceSetup(draw),
      'rm-voice': async () => { if (await confirmSheet('Remove natural voices?', 'Frees about ' + NATURAL_MB + ' MB. Your partner will use the iPhone voice until you download them again.', 'Remove', true)) { await natural.remove(); draw(); } },
      ears: b => { S.settings.ears = b.dataset.v; save(); draw(); },
      'retry-ears': () => { S.earsBroken = {}; save(); draw(); toast('Instant listening will be tried again'); },
      test: () => { const P = coach(); speak(`Hi, it's ${P.name}. So, what shall we talk about today?`, { gender: P.g, kv: P.kv }); },
      'get-stt': () => speechSetup(draw),
      'rm-stt': async () => { if (await confirmSheet('Remove speech pack?', 'Instant listening still works when available. Offline, you would need to download it again.', 'Remove', true)) { await removePack('stt'); draw(); } },
      export: async () => {
        const file = new File([exportData()], 'bolo-backup.json', { type: 'application/json' });
        try {
          if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Bolo backup' });
          else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); }
        } catch (e) { /* cancelled */ }
      },
      import: () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
        inp.onchange = async () => { try { importData(await inp.files[0].text()); toast('Backup restored'); draw(); } catch (e) { toast('That file is not a Bolo backup'); } };
        inp.click();
      },
      reset: async () => { if (await confirmSheet('Erase all progress?', 'Your streak, XP, badges, path, word cards and saved mistakes will be deleted from this iPhone. Downloaded packs stay. This cannot be undone.', 'Erase everything', true)) { const packs = { ...S.packs }; resetAll(); S.packs = packs; S.onboarded = true; saveNow(); location.reload(); } },
    });
  });
}

/* ---------- Welcome (voice first: nothing to type) ---------- */
function nameFrom(text) {
  const t = (text || '').replace(/[.!?,]/g, ' ').trim();
  const m = t.match(/(?:my name is|my name's|i am|i'm|this is|call me|it's|it is|myself|name is)\s+([A-Za-z]+)/i);
  const w = m ? m[1] : (t.split(/\s+/).filter(x => !/^(hi|hello|hey|yes|yeah|ok|okay|um|uh|well|so|the|a|maya|arjun|priya|emma|daniel|james|sarah|tom)$/i.test(x))[0] || '');
  return w && w.length < 20 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '';
}

export function onboarding(done) {
  const el = document.createElement('section');
  el.className = 'page fade onb-page';
  el.style.zIndex = 10;
  document.getElementById('stack').appendChild(el);
  document.getElementById('tabs').classList.add('hidden');
  const handlers = {};
  el._page = { handlers };
  let person = null, ears = null, P = coach(), level = 'B2', goal = 10;
  const talk = async text => { if (person) person.set('speaking'); await speak(text, { gender: P.g, kv: P.kv }); if (person) person.set('idle'); };
  const stage = (html, big) => {
    if (person) person.destroy(); if (ears) ears.stop();
    el.innerHTML = `<div class="onb"><div class="onb-person ${big ? 'big' : ''}"></div>${html}</div>`;
    person = mountFace($('.onb-person', el), P, { lipsync: true, crop: 'card' });
    person.mood('happy');
  };
  const step1 = () => {
    stage(`<h1 class="center">Hi! I'm ${esc(P.name)} 👋</h1><p class="lead center">Let's talk in English every day — real conversations, like a video call with a friend. I listen, I answer straight away, and I help you sound natural.</p>
      <div class="onb-feats"><span>🗣️ Just talk</span><span>⚡ Instant replies</span><span>🔥 Daily streaks</span></div>
      <div class="spacer"></div><button class="btn" data-act="go">Let's start</button>`, true);
    setTimeout(() => person && person.gesture('wave'), 500);
  };
  const stepName = () => {
    stage(`<h1 class="center">What's your name?</h1><p class="lead center" id="o-heard">Just say it — “My name is …”</p><div class="o-live"></div>
      <div class="spacer"></div><button class="btn call-mic-inline" data-act="listen" id="o-mic">${I.mic} Tap and say your name</button><div class="gap"></div><button class="btn ghost" data-act="skipname">Skip</button>`);
    talk(`Hi! I'm ${P.name}. What's your name?`).then(() => listenName());
  };
  const listenName = () => {
    if (ears) ears.stop();
    const live = $('.o-live', el), heard = $('#o-heard', el), mic = $('#o-mic', el);
    if (!live) return;
    mic.classList.add('on'); mic.innerHTML = `${I.mic} Listening…`;
    person.set('listening');
    ears = new Ears({
      interim: t => { live.textContent = t; person.nod(3); },
      final: r => {
        mic.classList.remove('on'); mic.innerHTML = `${I.mic} Say it again`;
        const n = nameFrom(r.text);
        if (!n) { heard.textContent = 'Sorry, I missed that. Try once more?'; talk('Sorry, I missed that. Could you say it again?'); return; }
        S.profile.name = n; save();
        heard.innerHTML = `Nice to meet you, <b>${esc(n)}</b>!`;
        const b = $('[data-act=skipname]', el); b.textContent = `That's me — continue`; b.className = 'btn';
        sfx.good(); person.gesture('thumb');
        talk(`Nice to meet you, ${n}!`);
      },
      empty: () => { mic.classList.remove('on'); mic.innerHTML = `${I.mic} Tap and say your name`; person.set('idle'); },
      needPack: () => { mic.classList.remove('on'); mic.innerHTML = `${I.mic} Tap and say your name`; speechSetup(() => listenName()); },
      engine: () => {},
      error: code => { mic.classList.remove('on'); mic.innerHTML = `${I.mic} Tap and say your name`; heard.textContent = code === 'mic-denied' ? 'Please allow the microphone, then tap again.' : 'Microphone problem — tap to try again.'; },
    });
    ears.listen();
  };
  const stepYou = () => {
    stage(`<h1 class="center" style="font-size:26px">${S.profile.name ? esc(S.profile.name) + ', a' : 'A'} few quick choices</h1>
      <div class="field"><span>Your English today</span><div class="list">${[['B1', 'I manage, but search for words'], ['B2', 'I speak well, but not smoothly'], ['C1', 'Fluent — I want polish']].map(([v, l]) => `<button class="item plain" data-act="lvl" data-v="${v}"><div class="grow"><div class="t" style="font-weight:560">${l}</div></div><div class="check ${v === level ? 'on' : ''}">${I.check}</div></button>`).join('')}</div></div>
      <div class="field"><span>Talk to someone with an accent from</span><div class="seg" style="margin:0">${Object.entries(ACCENTS).map(([k, a]) => `<button class="${(S.settings.accent || 'in') === k ? 'on' : ''}" data-act="acc" data-v="${k}">${a.label}</button>`).join('')}</div></div>
      <div class="field"><span>Daily goal</span><div class="seg" style="margin:0">${[5, 10, 15, 20].map(g => `<button class="${g === goal ? 'on' : ''}" data-act="goal" data-v="${g}">${g} min</button>`).join('')}</div></div>
      <div class="spacer"></div><button class="btn" data-act="finish">Let's talk!</button>`);
  };
  const finish = () => { if (person) person.destroy(); if (ears) ears.stop(); S.profile.level = level; S.profile.goal = goal; S.onboarded = true; saveNow(); el.remove(); confetti(); sfx.success(); done(); };
  Object.assign(handlers, {
    go: () => { unlockAudio(); sfx.unlock(); try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* ignore */ } stepName(); },
    listen: () => listenName(),
    skipname: stepYou,
    lvl: b => { level = b.dataset.v; stepYou(); },
    goal: b => { goal = +b.dataset.v; stepYou(); },
    acc: b => { S.settings.accent = b.dataset.v; save(); P = coach(); stepYou(); },
    finish,
  });
  step1();
}

// Celebrations that can appear on any screen.
onGame(e => {
  if (e.type === 'level') { confetti(140); sheet(`<div class="center"><div style="font-size:72px">🎉</div><h3>Level ${e.lv}!</h3><p class="muted">You're now a <b>${esc(levelName(e.lv))}</b>. Keep talking!</p><div class="gap"></div><button class="btn" data-act="close">Yay!</button></div>`); }
  else if (e.type === 'quest') toast(`${e.q.icon} Quest complete: ${e.q.text} · +10 XP`, 3200);
  else if (e.type === 'chest') { confetti(); toast('🎁 All daily quests done! +25 XP', 3500); }
  else if (e.type === 'badge') setTimeout(() => { sfx.success(); toast(`${e.b.icon} New badge: ${e.b.name}`, 3500); }, 1200);
});
export { refreshRoot };
