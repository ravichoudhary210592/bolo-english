// Shows the partner as a realistic 3D person when the phone can, and falls back to the drawn character when it
// cannot (no WebGL, or the model could not be downloaded yet). Callers get the same controls either way.
import { S } from './store.js';
import { mountPerson } from './person.js';

let gl = null;
const webgl = () => { if (gl === null) { try { const c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { gl = false; } } return gl; };
export const realistic = () => S.settings.realistic !== false && webgl();

export function mountFace(host, P, opts = {}) {
  if (!realistic()) { const p = mountPerson(host, P, opts); p.ready = Promise.resolve(p); return p; }
  let inner = null, dead = false;
  const last = { state: 'idle', mood: 'happy' };
  const proxy = {
    set(s) { last.state = s; inner && inner.set(s); },
    mood(m) { last.mood = m; inner && inner.mood(m); },
    nod(a) { inner && inner.nod(a); },
    gesture(g) { inner && inner.gesture(g); },
    raise() { inner && inner.raise(); },
    destroy() { dead = true; inner && inner.destroy(); },
  };
  const fallback = () => { if (dead) return; if (inner) inner.destroy(); host.classList.remove('human-host'); inner = mountPerson(host, P, opts); inner.set(last.state); inner.mood(last.mood); proxy.kind = 'drawn'; };
  proxy.ready = import('./human.js').then(m => {
    if (dead) return;
    inner = m.mountHuman(host, P, opts); proxy.kind = 'human';
    inner.set(last.state); inner.mood(last.mood);
    return inner.ready;
  }).catch(fallback);
  return proxy;
}
export function preloadFace(P) { if (realistic()) import('./human.js').then(m => m.preload(P.model || 'avaturn')).catch(() => {}); }
