// Általános segédfüggvények: dátumok, formázás, DOM-építés.

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const nowIso = () => new Date().toISOString();

// ---- Dátumok (a napi kulcs helyi idő szerint YYYY-MM-DD) ----
const pad = (n) => String(n).padStart(2, '0');

export function dayKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
export const todayKey = () => dayKey(new Date());

export function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export function diffDays(a, b) {
  // b - a napokban
  return Math.round((parseDay(b) - parseDay(a)) / 86400000);
}
// A hét napja hétfő=0 ... vasárnap=6
export const weekdayIdx = (key) => (parseDay(key).getDay() + 6) % 7;
export const weekStart = (key) => addDays(key, -weekdayIdx(key));
export function dayRange(from, to) {
  const out = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

export const WEEKDAYS_SHORT = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];
export const WEEKDAYS = ['hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat', 'vasárnap'];
export const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július',
  'augusztus', 'szeptember', 'október', 'november', 'december'];

export function fmtDay(key, opts = {}) {
  const d = parseDay(key);
  const t = todayKey();
  if (!opts.full) {
    if (key === t) return 'Ma';
    if (key === addDays(t, -1)) return 'Tegnap';
    if (key === addDays(t, 1)) return 'Holnap';
  }
  const s = `${MONTHS[d.getMonth()]} ${d.getDate()}.`;
  return opts.weekday ? `${s} ${WEEKDAYS[weekdayIdx(key)]}` : s;
}
export const fmtShortDay = (key) => {
  const d = parseDay(key);
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())}.`;
};
export function fmtTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fmtDateTime(iso) {
  return `${fmtDay(dayKey(new Date(iso)))} ${fmtTime(iso)}`;
}
// "HH:MM" <-> perc éjféltől
export const hmToMin = (hm) => {
  if (!hm) return null;
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};
export const minToHm = (m) => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
};

// datetime-local input érték <-> ISO
export function toLocalInput(iso) {
  const d = new Date(iso);
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (v) => new Date(v).toISOString();

export function fmtDuration(ms, withSeconds = false) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} nap ${h} óra ${m} perc`;
  if (h > 0) return withSeconds ? `${h}:${pad(m)}:${pad(sec)}` : `${h} óra ${m} perc`;
  return withSeconds ? `${m}:${pad(sec)}` : `${m} perc`;
}
export const fmtClock = (sec) => {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

// Magyar számformátum (tizedesvessző)
export function num(v, digits = 1) {
  if (v == null || Number.isNaN(v)) return '–';
  return new Intl.NumberFormat('hu-HU', { maximumFractionDigits: digits }).format(v);
}
export const parseNum = (s) => {
  if (s == null || s === '') return null;
  const v = parseFloat(String(s).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(v) ? v : null;
};

// ---- DOM ----
export function h(tag, attrs, ...children) {
  const el = tag === 'svg' || attrs?.svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false || k === 'svg') continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.setAttribute('class', v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'value' && 'value' in el) el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  appendAll(el, children);
  return el;
}
function appendAll(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) appendAll(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch { /* iOS-en nem támogatott */ }
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const avg = (a) => (a.length ? sum(a) / a.length : null);
export const by = (f) => (a, b) => (f(a) < f(b) ? -1 : f(a) > f(b) ? 1 : 0);
