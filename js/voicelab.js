// Voice lab: hear every voice option side by side, see how fast each one starts on this iPhone, pick one.
import { S, save } from './store.js';
import { speak, stopSpeaking, englishVoices, voiceQuality, piper, kokoro, hasWebGPU, NATURAL_MB, KOKORO_MB } from './speech.js';
import { $, esc, I, push, toast, confirmSheet, mb } from './ui.js';
import { coach } from './avatar.js';

const QUAL = { premium: ['★ Premium', 'Most human', 'g'], enhanced: ['Enhanced', 'Good', ''], compact: ['Basic', 'Sounds robotic', 'w'] };

export function openVoiceLab(onDone) {
  push(page => {
    const P = coach();
    const sample = () => `Hi${S.profile.name ? ' ' + S.profile.name : ''}! I'm ${P.name}. So, how was your day? Tell me one good thing that happened.`;
    const times = {};
    let busy = '';
    const draw = () => {
      const eng = S.settings.voiceEngine || 'natural';
      const list = englishVoices().slice().sort((a, b) => ['premium', 'enhanced', 'compact'].indexOf(voiceQuality(a)) - ['premium', 'enhanced', 'compact'].indexOf(voiceQuality(b)) || a.name.localeCompare(b.name));
      const good = list.filter(v => voiceQuality(v) !== 'compact');
      const t = k => times[k] !== undefined ? `<span class="vl-time ${times[k] < 700 ? 'g' : times[k] < 1500 ? '' : 'w'}">starts in ${(times[k] / 1000).toFixed(1)} s</span>` : '';
      const useBtn = (k, on) => on ? `<span class="vl-on">${I.check} In use</span>` : `<button class="btn sm" data-act="use" data-k="${k}">Use</button>`;
      const play = (k, label) => `<button class="vl-play" data-act="play" data-k="${k}" ${busy ? 'disabled' : ''}>${busy === k ? '<span class="spin"></span>' : I.play}<span>${label || 'Hear'}</span></button>`;
      const gpu = hasWebGPU();
      page.set({ title: 'Voice lab', body: `
        <p class="muted" style="margin:6px 2px 14px">Tap <b>Hear</b> to listen to each voice say the same sentence. “Starts in” shows how quickly it begins on <b>this</b> iPhone — under 1 second feels like a real conversation. Tap <b>Use</b> on the one you like.</p>

        <div class="sec" style="margin-top:6px"><h3>Studio voice</h3><span class="muted small">Kokoro · graphics chip</span></div>
        <div class="card vl">
          <p class="small">The most human-sounding option. Runs on your iPhone's graphics chip, works offline. Accent follows your partner (American or British).</p>
          ${!gpu ? `<p class="small" style="color:var(--warn);margin-top:8px">This iPhone or iOS version doesn't give web apps access to the graphics chip (needs iOS 26 or later), so the studio voice can't run here.</p>`
            : kokoro.installed ? `<div class="vl-row">${play('kokoro')}${t('kokoro')}<span class="grow"></span>${useBtn('kokoro', eng === 'kokoro')}</div><button class="link small" data-act="rm" data-k="kokoro" style="margin-top:8px">Remove (frees ${KOKORO_MB} MB)</button>`
            : `<div class="vl-row"><button class="btn sm" data-act="get" data-k="kokoro" ${busy ? 'disabled' : ''}>Download · ${KOKORO_MB} MB</button><span class="small muted" id="vl-kokoro"></span></div><div class="progress" style="margin-top:10px"><i id="vl-kokoro-bar" style="width:0%"></i></div>`}
        </div>

        <div class="sec"><h3>iPhone voices</h3><span class="muted small">instant</span></div>
        ${good.length ? '' : `<div class="card vl warnbox"><b>Your iPhone only has basic voices — that's why it sounds robotic.</b>
          <ol class="steps" style="margin-top:10px"><li>Open iPhone <b>Settings → Accessibility → Read &amp; Speak</b> (called <b>Spoken Content</b> on older iOS) <b>→ Voices → English</b>.</li><li>Pick a voice such as <b>Ava</b>, <b>Zoe</b> or <b>Evan</b> (US), or <b>Serena</b> / <b>Daniel</b> (UK), and download the version marked <b>Premium</b> (or Enhanced).</li><li>Come back here: it appears in the list below. Tap <b>Use</b>.</li></ol>
          <p class="tiny muted">Premium voices are free and the most natural iPhone voices, with no delay. If one doesn't show up here after downloading, your iOS version doesn't let web apps use it.</p></div>`}
        <div class="list">${list.slice(0, 40).map(v => { const q = voiceQuality(v), k = 'phone:' + v.voiceURI, on = eng === 'phone' && S.settings.voice === v.voiceURI; return `<div class="item plain vl-voice"><div class="grow"><div class="t">${esc(v.name.replace(/\s*\((premium|enhanced)\)/i, ''))} <span class="lvl ${QUAL[q][2] ? 'q-' + QUAL[q][2] : ''}">${QUAL[q][0]}</span></div><div class="d">${esc(v.lang)} · ${QUAL[q][1]} ${t(k)}</div></div>${play(k, ' ')}${useBtn(k, on)}</div>`; }).join('') || '<div class="item plain muted">No English voices found.</div>'}</div>

        <div class="sec"><h3>Natural voice</h3><span class="muted small">Piper · processor</span></div>
        <div class="card vl">
          <p class="small">A neural voice on the phone's processor (American English). Works offline.</p>
          ${piper.installed ? `<div class="vl-row">${play('tts')}${t('tts')}<span class="grow"></span>${useBtn('tts', eng === 'natural' || eng === 'tts')}</div><button class="link small" data-act="rm" data-k="tts" style="margin-top:8px">Remove (frees ${NATURAL_MB} MB)</button>`
            : `<div class="vl-row"><button class="btn sm" data-act="get" data-k="tts" ${busy ? 'disabled' : ''}>Download · ${NATURAL_MB} MB</button><span class="small muted" id="vl-tts"></span></div><div class="progress" style="margin-top:10px"><i id="vl-tts-bar" style="width:0%"></i></div>`}
        </div>
        <p class="muted tiny center" style="margin-top:16px">Studio voice: Kokoro-82M (Apache 2.0) via kokoro-js. Natural voice: Piper (MIT).</p>` });
    };
    const engOf = k => (k === 'kokoro' ? kokoro : piper);
    const download = async k => {
      const e = engOf(k);
      busy = k; draw();
      const seen = {};
      try {
        await e.load(p => {
          if (!p.total) return;
          seen[p.voice || 'all'] = p; let l = 0, t = 0; for (const x in seen) { l += seen[x].loaded; t += seen[x].total; }
          const bar = page.$(`#vl-${k}-bar`), st = page.$(`#vl-${k}`);
          if (bar) bar.style.width = Math.min(100, (l / t) * 100) + '%';
          if (st) st.textContent = l >= t ? 'Preparing…' : `${mb(l)} of ${mb(t)}`;
        });
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        busy = ''; draw(); toast('Downloaded — tap Hear');
      } catch (err) {
        busy = ''; draw();
        toast(/no-webgpu/.test(err.message) ? 'The graphics chip is not available to web apps on this iPhone.' : navigator.onLine ? 'Download failed: ' + err.message : 'You are offline.', 4500);
      }
    };
    page.on({
      play: async b => {
        const k = b.dataset.k;
        busy = k; draw();
        const opts = { gender: P.g, kv: P.kv, onFirst: ms => { times[k] = ms; busy = ''; draw(); } };
        if (k.startsWith('phone:')) { opts.engine = 'phone'; opts.voiceURI = k.slice(6); } else opts.engine = k;
        try { await speak(sample(), opts); } catch (err) { toast('Could not play: ' + err.message, 3500); }
        busy = ''; draw();
      },
      get: b => download(b.dataset.k),
      use: b => {
        const k = b.dataset.k;
        if (k.startsWith('phone:')) { S.settings.voiceEngine = 'phone'; S.settings.voice = k.slice(6); }
        else { S.settings.voiceEngine = k === 'tts' ? 'natural' : 'kokoro'; }
        S.voiceLabSeen = 1; save(); draw(); toast('Voice changed');
        if (onDone) onDone();
      },
      rm: async b => {
        const k = b.dataset.k, e = engOf(k);
        if (await confirmSheet('Remove this voice?', 'You can download it again any time.', 'Remove', true)) { await e.remove(); if ((k === 'kokoro' && S.settings.voiceEngine === 'kokoro') || (k === 'tts' && S.settings.voiceEngine === 'natural')) S.settings.voiceEngine = 'phone'; save(); draw(); }
      },
    });
    page.cleanup.push(() => stopSpeaking());
    S.voiceLabSeen = 1; save();
    draw();
  });
}
