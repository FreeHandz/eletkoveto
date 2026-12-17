// Belépési pont: betöltés, útválasztás, fülsáv, élő időzítők.
import { load, state, subscribe, mutate } from './store.js';
import { h, fmtClock, haptic } from './util.js';
import { matchRoute, currentPath, go, clearTicks, runTicks, toast, setRenderer, closeAllSheets } from './ui.js';
import { activeWorkout } from './data.js';

import './views/today.js';
import './views/checkin.js';
import './views/habits.js';
import './views/workout.js';
import './views/projects.js';
import './views/feelings.js';
import './views/avoid.js';
import './views/symptoms.js';
import './views/stats.js';
import './views/settings.js';

const TABS = [
  ['/', 'Ma', '☀️'],
  ['/habits', 'Szokások', '✅'],
  ['/workout', 'Edzés', '🏋️'],
  ['/projects', 'Projektek', '📋'],
  ['/avoid', 'Mentes', '🌿'],
];
const tabFor = (path) => {
  if (path.startsWith('/habits')) return '/habits';
  if (path.startsWith('/workout')) return '/workout';
  if (path.startsWith('/projects') || path.startsWith('/tasks')) return '/projects';
  if (path.startsWith('/avoid')) return '/avoid';
  return '/';
};
// Fülönként megjegyzett utolsó oldal
const lastInTab = {};

function renderTabbar(path) {
  const active = tabFor(path);
  document.getElementById('tabbar').replaceChildren(...TABS.map(([p, label, ico]) => h('button', {
    class: 'tab' + (p === active ? ' on' : ''), 'aria-label': label, 'aria-current': p === active ? 'page' : null,
    onclick: () => {
      if (p === active) go(p); // újra koppintás: a fül gyökeréhez
      else go(lastInTab[p] || p);
    },
  }, h('span', { class: 'ti', 'aria-hidden': 'true' }, ico), label)));
}

let lastPath = null;
const scrollPos = {};

export function render() {
  const path = currentPath();
  const view = document.getElementById('view');
  if (lastPath) scrollPos[lastPath] = window.scrollY;
  const focusId = document.activeElement?.id;
  const sel = focusId && 'selectionStart' in document.activeElement ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  clearTicks();
  const m = matchRoute(path);
  let el;
  try {
    el = m ? m.render(m.params) : h('div', { class: 'content' }, h('p', { class: 'empty' }, 'Nincs ilyen oldal.'));
  } catch (e) {
    console.error(e);
    el = h('div', { class: 'content' }, h('p', { class: 'empty' }, 'Hiba történt: ' + e.message));
  }
  view.replaceChildren(el);
  lastInTab[tabFor(path)] = path;
  renderTabbar(path);
  renderWorkoutBar(path);
  if (path !== lastPath) window.scrollTo(0, scrollPos[path] && lastPath && sameTab(path, lastPath) ? scrollPos[path] : 0);
  else window.scrollTo(0, scrollPos[path] || 0);
  lastPath = path;
  if (focusId) {
    const f = document.getElementById(focusId);
    if (f) { f.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in f) try { f.setSelectionRange(...sel); } catch { /* */ } }
  }
  runTicks();
}
const sameTab = (a, b) => tabFor(a) === tabFor(b);

function renderWorkoutBar(path) {
  const bar = document.getElementById('workout-bar');
  const w = activeWorkout();
  const show = !!w && path !== '/workout/active';
  bar.hidden = !show;
  document.body.classList.toggle('has-workout', show);
  if (!show) return;
  const elapsed = h('span', { class: 'timer-big' });
  const rest = h('span', { class: 'rest', hidden: true });
  bar.replaceChildren(h('span', null, '🏋️'), h('span', { class: 'grow' }, 'Edzés folyamatban'), rest, elapsed);
  bar.onclick = () => go('/workout/active');
  const upd = () => {
    elapsed.textContent = fmtClock((Date.now() - new Date(w.startedAt)) / 1000);
    const r = state.ui.rest;
    if (r && r.workoutId === w.id) {
      const left = (new Date(r.endsAt) - Date.now()) / 1000;
      rest.hidden = false;
      rest.textContent = left > 0 ? '⏱ ' + fmtClock(left) : '⏱ Indulhat!';
    } else rest.hidden = true;
  };
  upd();
  barUpdater = upd;
}
let barUpdater = null;

// ---- Pihenőidő lejárata: hang + rezgés + jelzés ----
let audioCtx = null;
document.addEventListener('pointerdown', () => {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* */ } }
  else if (audioCtx.state === 'suspended') audioCtx.resume();
}, { passive: true });
export function beep() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  [0, 0.25, 0.5].forEach((d) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.4, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
    o.start(t + d); o.stop(t + d + 0.2);
  });
}
function checkRest() {
  const r = state.ui.rest;
  if (r && !r.notified && Date.now() >= new Date(r.endsAt)) {
    mutate((s) => { s.ui.rest.notified = true; }, { silent: true });
    beep(); haptic([200, 100, 200]);
    toast('⏱ Lejárt a pihenőidő');
    if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
      navigator.serviceWorker?.ready.then((reg) => reg.showNotification('Lejárt a pihenőidő', { body: 'Jöhet a következő sorozat.', tag: 'rest' })).catch(() => {});
    }
  }
}

// ---- Indítás ----
async function start() {
  await load();
  setRenderer(render);
  // Több egymás utáni módosítás egyetlen újrarajzolást kap
  let pending = false;
  subscribe(() => { if (!pending) { pending = true; setTimeout(() => { pending = false; render(); }, 0); } });
  window.addEventListener('hashchange', () => { closeAllSheets(); render(); });
  setInterval(() => { runTicks(); barUpdater?.(); checkRest(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Új verzió érkezésekor egyszer újratöltünk, hogy azonnal a friss fájlok fussanak
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch((e) => console.warn('Service worker hiba', e));
  }
}
start();
