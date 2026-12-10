// App start: tab bar, first-run flow, offline service worker.
import { S, saveNow } from './store.js';
import { stt, natural } from './speech.js';
import { I, setRoot, toast } from './ui.js';
import { homeTab, meTab, onboarding } from './home.js';
import { speakTab } from './speak.js';
import { practiceTab } from './practice.js';
import { pathTab } from './path.js';
import { appleAvailable } from './ears.js';

const TABS = [
  ['home', 'Home', I.home, homeTab],
  ['path', 'Path', I.target, pathTab],
  ['speak', 'Talk', I.chat, speakTab],
  ['practice', 'Practice', I.book, practiceTab],
  ['me', 'Me', I.user, meTab],
];
const tabsEl = document.getElementById('tabs');
let current = 'home';

function drawTabs() {
  tabsEl.innerHTML = TABS.map(([k, label, icon]) => `<button class="tab ${k === current ? 'on' : ''}" data-act="tab" data-tab="${k}" role="tab" aria-selected="${k === current}">${icon}<span>${label}</span></button>`).join('');
}
function go(k) {
  current = k;
  drawTabs();
  setRoot(TABS.find(t => t[0] === k)[3]);
}
tabsEl._handlers = { tab: b => go(b.dataset.tab) };

function start() {
  go('home');
  // The on-phone pack is only needed when instant listening is not available; warm it in that case.
  if (!appleAvailable()) setTimeout(() => stt.warm(), 1200);
  setTimeout(() => natural.warm(), 600);
  setTimeout(() => import('./ai.js').then(m => m.ai.warm()).catch(() => {}), 1500);
}
if (S.onboarded) start(); else onboarding(start);

window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
// Stop iOS double-tap zoom and the rubber-band pull on the fixed shell.
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });

if ('serviceWorker' in navigator && location.protocol !== 'file:' && location.hostname !== 'localhost') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Update ready — close and reopen Bolo to use it', 4000); });
    });
  }).catch(() => {});
}
