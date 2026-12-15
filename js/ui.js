// Felületi alapelemek: útválasztó, lapok (sheet), toast, megerősítés, közös vezérlők.
import { h, haptic } from './util.js';

// ================= Útválasztó =================
let _render = () => {};
export const setRenderer = (f) => { _render = f; };
export const rerender = () => _render();
const routes = [];
export const route = (pattern, render) => routes.push({ re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), render });
export const go = (path, { replace = false } = {}) => {
  if (replace) location.replace('#' + path); else location.hash = path;
};
// A „Vissza” mindig a szülőoldalra visz (önálló webappban nincs böngészős vissza gomb)
export const back = (fallback) => go(fallback || '/', { replace: true });
export const currentPath = () => location.hash.slice(1) || '/';

export function matchRoute(path) {
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) return { render: r.render, params: m.groups || {} };
  }
  return null;
}

// Időzített frissítések (élő számlálók); minden újrarajzoláskor törlődnek
let ticks = [];
export const onTick = (fn) => ticks.push(fn);
export const clearTicks = () => { ticks = []; };
export const runTicks = () => ticks.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

// ================= Oldalváz =================
export function page({ title, large = false, backTo, actions = [], body, className = '' }) {
  return h('div', { class: 'page ' + className },
    h('header', { class: 'nav' + (large ? ' large' : '') },
      h('div', { class: 'nav-row' },
        backTo !== undefined
          ? h('button', { class: 'nav-back', 'aria-label': 'Vissza', onclick: () => back(backTo) }, h('span', { class: 'chev' }, '‹'), 'Vissza')
          : h('span'),
        large ? h('span') : h('h1', { class: 'nav-title' }, title),
        h('div', { class: 'nav-actions' }, actions),
      ),
    ),
    large ? h('h1', { class: 'large-title' }, title) : null,
    h('div', { class: 'content' }, body),
  );
}

export const iconBtn = (icon, label, onclick, cls = '') => h('button', { class: 'icon-btn ' + cls, 'aria-label': label, title: label, onclick }, icon);

// ================= Lap (sheet) =================
const sheetRoot = () => document.getElementById('sheets');
const openSheets = new Set();
export const closeAllSheets = () => [...openSheets].forEach((s) => s.close());
export function sheet(renderFn, { onClose, tall = false } = {}) {
  const wrap = h('div', { class: 'sheet-wrap' });
  const panel = h('div', { class: 'sheet' + (tall ? ' tall' : ''), role: 'dialog', 'aria-modal': 'true' });
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => api.close() });
  wrap.append(backdrop, panel);
  const api = {
    close() {
      if (!openSheets.has(api)) return;
      openSheets.delete(api);
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 220);
      onClose?.();
    },
    render() {
      const scroll = panel.querySelector('.sheet-body')?.scrollTop || 0;
      panel.replaceChildren(h('div', { class: 'grabber' }), renderFn(api));
      const b = panel.querySelector('.sheet-body'); if (b) b.scrollTop = scroll;
    },
  };
  api.render();
  openSheets.add(api);
  sheetRoot().append(wrap);
  setTimeout(() => wrap.classList.add('open'), 10);
  return api;
}
export const sheetHeader = (title, api, right) => h('div', { class: 'sheet-head' },
  h('button', { class: 'link', onclick: () => api.close() }, 'Mégse'),
  h('h2', null, title),
  right || h('span', { style: { width: '60px' } }),
);

// ================= Toast és megerősítés =================
export function toast(msg, { ms = 2400, action } = {}) {
  const root = document.getElementById('toasts');
  const el = h('div', { class: 'toast' }, h('span', null, msg),
    action ? h('button', { class: 'link', onclick: () => { action.fn(); el.remove(); } }, action.label) : null);
  root.append(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, ms);
}

export function confirmDialog(message, { ok = 'Törlés', danger = true } = {}) {
  return new Promise((resolve) => {
    const s = sheet((api) => h('div', { class: 'sheet-body confirm' },
      h('p', { class: 'confirm-msg' }, message),
      h('button', { class: 'btn block ' + (danger ? 'danger' : 'primary'), onclick: () => { api.close(); resolve(true); } }, ok),
      h('button', { class: 'btn block secondary', onclick: () => { api.close(); } }, 'Mégse'),
    ), { onClose: () => resolve(false) });
    return s;
  });
}

export function promptDialog(title, { value = '', inputmode = 'decimal', placeholder = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    sheet((api) => {
      const inp = h('input', { class: 'input big', value, inputmode, placeholder, enterkeyhint: 'done' });
      const ok = () => { done = true; api.close(); resolve(inp.value); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      setTimeout(() => inp.focus(), 250);
      return h('div', { class: 'sheet-body' }, h('h2', { class: 'center' }, title), inp,
        h('button', { class: 'btn block primary', onclick: ok }, 'Mentés'));
    }, { onClose: () => { if (!done) resolve(null); } });
  });
}

// ================= Vezérlők =================
// 1–5 gombsor
export function rating(value, onChange, { labels } = {}) {
  return h('div', { class: 'rating', role: 'radiogroup' },
    [1, 2, 3, 4, 5].map((n) => h('button', {
      class: 'rate' + (value === n ? ' on' : ''), role: 'radio', 'aria-checked': value === n ? 'true' : 'false',
      'aria-label': labels ? labels[n - 1] : String(n),
      onclick: () => { haptic(); onChange(value === n ? null : n); },
    }, String(n))));
}

// +/- léptető
export function stepper(value, { step = 1, min = 0, max = Infinity, format = String, onChange, big = false, label }) {
  const set = (v) => { haptic(); onChange(Math.min(max, Math.max(min, Math.round(v * 1000) / 1000))); };
  return h('div', { class: 'stepper' + (big ? ' big' : '') },
    h('button', { class: 'step', 'aria-label': (label || '') + ' csökkentése', onclick: () => set((value || 0) - step) }, '−'),
    h('div', { class: 'step-val' }, value == null ? '–' : format(value)),
    h('button', { class: 'step', 'aria-label': (label || '') + ' növelése', onclick: () => set((value || 0) + step) }, '+'),
  );
}

// Chipek: items [{id,name}], selected Set
export function chips(items, selected, onToggle, { cls = '' } = {}) {
  return h('div', { class: 'chips ' + cls }, items.map((it) => h('button', {
    class: 'chip' + (selected.has(it.id) ? ' on' : '') + (it.valence ? ' ' + it.valence : ''),
    'aria-pressed': selected.has(it.id) ? 'true' : 'false',
    onclick: () => { haptic(); onToggle(it.id); },
  }, it.name)));
}

export function segmented(options, value, onChange) {
  return h('div', { class: 'segmented', role: 'tablist' }, options.map(([v, label]) => h('button', {
    class: 'seg' + (v === value ? ' on' : ''), role: 'tab', 'aria-selected': v === value ? 'true' : 'false',
    onclick: () => onChange(v),
  }, label)));
}

export const section = (title, ...children) => h('section', { class: 'section' },
  title ? h('h3', { class: 'section-title' }, title) : null, ...children);
export const card = (...children) => h('div', { class: 'card' }, ...children);
export const empty = (text) => h('p', { class: 'empty' }, text);
export const field = (label, control, hint) => h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'hint' }, hint) : null);

// Hosszú nyomás + koppintás
export function pressable(el, { onTap, onLong, ms = 500 }) {
  let timer = null, long = false, moved = false, sx = 0, sy = 0;
  el.addEventListener('pointerdown', (e) => {
    long = false; moved = false; sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => { long = true; haptic(20); onLong?.(); }, ms);
  });
  el.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) { moved = true; clearTimeout(timer); } });
  const end = () => clearTimeout(timer);
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('pointerleave', end);
  el.addEventListener('click', (e) => { if (long || moved) { e.preventDefault(); return; } onTap?.(e); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return el;
}

// Vízszintes húzás egy listaelemen: jobbra / balra művelet
export function swipeable(content, { right, left }) {
  const row = h('div', { class: 'swipe-row' });
  const bgR = right ? h('div', { class: 'swipe-bg right ' + (right.cls || '') }, right.label) : null;
  const bgL = left ? h('div', { class: 'swipe-bg left ' + (left.cls || '') }, left.label) : null;
  const fg = h('div', { class: 'swipe-fg' }, content);
  row.append(...[bgR, bgL].filter(Boolean), fg);
  let sx = 0, sy = 0, dx = 0, active = false, decided = false;
  fg.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; active = true; decided = false; fg.style.transition = 'none'; }, { passive: true });
  fg.addEventListener('touchmove', (e) => {
    if (!active) return;
    const x = e.touches[0].clientX - sx, y = e.touches[0].clientY - sy;
    if (!decided) { if (Math.abs(x) < 8 && Math.abs(y) < 8) return; decided = true; if (Math.abs(y) > Math.abs(x)) { active = false; return; } }
    dx = x;
    if ((dx > 0 && !right) || (dx < 0 && !left)) dx = 0;
    fg.style.transform = `translateX(${dx}px)`;
    row.classList.toggle('arm-right', dx > 80); row.classList.toggle('arm-left', dx < -80);
  }, { passive: true });
  fg.addEventListener('touchend', () => {
    fg.style.transition = '';
    fg.style.transform = '';
    if (active && dx > 80 && right) { haptic(); right.fn(); }
    else if (active && dx < -80 && left) { haptic(); left.fn(); }
    active = false; row.classList.remove('arm-right', 'arm-left');
  });
  return row;
}
