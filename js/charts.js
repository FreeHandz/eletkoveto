// Egyszerű SVG-grafikonok külső könyvtár nélkül.
import { h, parseDay, fmtShortDay, dayRange, addDays, weekdayIdx, num, MONTHS, WEEKDAYS_SHORT, todayKey } from './util.js';

const s = (tag, attrs = {}, ...children) => h(tag, { ...attrs, svg: true }, ...children);
const W = 340;

function niceRange(min, max) {
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08;
  return [min - pad, max + pad];
}

/**
 * Vonaldiagram dátum szerinti x tengellyel.
 * opts: { days: [dayKey], series: [{ values: Map|obj dayKey->y, color, label, dashed, dots }], yMin, yMax, band: {from,to},
 *         height, yFormat, yTicks }
 */
export function lineChart({ days, series, yMin, yMax, band, height = 170, yFormat = (v) => num(v), yTicks = 4, invertY = false }) {
  const H = height, L = 34, R = 8, T = 10, B = 22;
  const get = (m, k) => (m instanceof Map ? m.get(k) : m[k]);
  const all = series.flatMap((se) => days.map((k) => get(se.values, k)).filter((v) => v != null));
  if (band) all.push(band.from, band.to);
  if (!all.length) return h('div', { class: 'chart-empty' }, 'Nincs adat ebben az időszakban.');
  let [lo, hi] = niceRange(yMin ?? Math.min(...all), yMax ?? Math.max(...all));
  if (yMin != null) lo = yMin; if (yMax != null) hi = yMax;
  const n = Math.max(1, days.length - 1);
  const x = (i) => L + (i / n) * (W - L - R);
  const y = (v) => invertY ? T + ((v - lo) / (hi - lo)) * (H - T - B) : H - B - ((v - lo) / (hi - lo)) * (H - T - B);
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  for (let i = 0; i <= yTicks; i++) {
    const v = lo + (i / yTicks) * (hi - lo);
    g.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 4, y: y(v) + 3, class: 'tick', 'text-anchor': 'end' }, yFormat(v)));
  }
  if (band) g.append(s('rect', { x: L, width: W - L - R, y: Math.min(y(band.from), y(band.to)), height: Math.abs(y(band.to) - y(band.from)), class: 'band' }));
  const labelEvery = Math.ceil(days.length / 6);
  days.forEach((k, i) => { if (i % labelEvery === 0) g.append(s('text', { x: x(i), y: H - 6, class: 'tick', 'text-anchor': 'middle' }, fmtShortDay(k))); });
  for (const se of series) {
    let d = '', pen = false;
    days.forEach((k, i) => {
      const v = get(se.values, k);
      if (v == null) { pen = false; return; }
      d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
      pen = true;
    });
    g.append(s('path', { d, fill: 'none', stroke: se.color || 'var(--accent)', 'stroke-width': se.width || 2, 'stroke-dasharray': se.dashed ? '4 3' : null, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: se.opacity || 1 }));
    if (se.dots !== false && days.length <= 60) days.forEach((k, i) => {
      const v = get(se.values, k);
      if (v != null) g.append(s('circle', { cx: x(i), cy: y(v), r: 2.4, fill: se.color || 'var(--accent)', opacity: se.opacity || 1 }));
    });
  }
  return wrapLegend(g, series);
}

function wrapLegend(svg, series) {
  const labeled = series.filter((x) => x.label);
  if (!labeled.length) return svg;
  return h('div', null, svg, h('div', { class: 'legend' }, labeled.map((x) =>
    h('span', null, h('i', { style: { background: x.color || 'var(--accent)' }, class: x.dashed ? 'dashed' : '' }), x.label))));
}

/** Oszlopdiagram. bars: [{ label, value, color, sub? }] vagy halmozott: [{label, parts:[{value,color}]}] */
export function barChart({ bars, height = 160, yFormat = (v) => num(v, 0), showValues = true }) {
  const H = height, L = 28, R = 6, T = 14, B = 22;
  const totals = bars.map((b) => (b.parts ? b.parts.reduce((a, p) => a + p.value, 0) : b.value || 0));
  const max = Math.max(1, ...totals);
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  const bw = (W - L - R) / Math.max(1, bars.length);
  for (let i = 0; i <= 2; i++) {
    const v = (max * i) / 2, yy = H - B - (v / max) * (H - T - B);
    g.append(s('line', { x1: L, x2: W - R, y1: yy, y2: yy, class: 'grid' }), s('text', { x: L - 4, y: yy + 3, class: 'tick', 'text-anchor': 'end' }, yFormat(v)));
  }
  const labelEvery = Math.ceil(bars.length / 8);
  bars.forEach((b, i) => {
    const x0 = L + i * bw + bw * 0.15, w = bw * 0.7;
    let base = H - B;
    const parts = b.parts || [{ value: b.value || 0, color: b.color }];
    for (const p of parts) {
      const hh = (p.value / max) * (H - T - B);
      if (hh > 0) g.append(s('rect', { x: x0, y: base - hh, width: w, height: hh, rx: Math.min(3, w / 3), fill: p.color || 'var(--accent)' }));
      base -= hh;
    }
    if (showValues && totals[i] > 0 && bars.length <= 16) g.append(s('text', { x: x0 + w / 2, y: base - 3, class: 'tick val', 'text-anchor': 'middle' }, yFormat(totals[i])));
    if (i % labelEvery === 0) g.append(s('text', { x: x0 + w / 2, y: H - 6, class: 'tick', 'text-anchor': 'middle' }, b.label));
  });
  return g;
}

/** Vízszintes sávok (pl. teljesítési arány): items [{label, value (0..1 vagy szám), text, color}] */
export function hbars(items, { max } = {}) {
  const m = max ?? Math.max(1e-9, ...items.map((i) => i.value));
  return h('div', { class: 'hbars' }, items.map((it) => h('div', { class: 'hbar' },
    h('div', { class: 'hbar-label' }, it.label),
    h('div', { class: 'hbar-track' }, h('div', { class: 'hbar-fill', style: { width: `${Math.max(0, Math.min(1, it.value / m)) * 100}%`, background: it.color || 'var(--accent)' } })),
    h('div', { class: 'hbar-val' }, it.text ?? num(it.value)))));
}

/** Szórásdiagram: points [{x,y}] */
export function scatter(points, { xLabel, yLabel, height = 200 } = {}) {
  const H = height, L = 34, R = 8, T = 10, B = 30;
  if (!points.length) return h('div', { class: 'chart-empty' }, 'Nincs adat.');
  const [x0, x1] = niceRange(Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)));
  const [y0, y1] = niceRange(Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y)));
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  for (let i = 0; i <= 3; i++) {
    const v = y0 + (i / 3) * (y1 - y0);
    g.append(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'grid' }), s('text', { x: L - 4, y: Y(v) + 3, class: 'tick', 'text-anchor': 'end' }, num(v)));
    const xv = x0 + (i / 3) * (x1 - x0);
    g.append(s('text', { x: X(xv), y: H - 16, class: 'tick', 'text-anchor': 'middle' }, num(xv)));
  }
  // kis véletlen eltolás az átfedő pontokhoz
  const seen = new Map();
  for (const p of points) {
    const key = p.x + '|' + p.y; const c = seen.get(key) || 0; seen.set(key, c + 1);
    const j = c ? ((c % 4) - 1.5) * 3 : 0;
    g.append(s('circle', { cx: X(p.x) + j, cy: Y(p.y) - (c > 3 ? 3 : 0), r: 3.5, fill: 'var(--accent)', opacity: 0.6 }));
  }
  if (xLabel) g.append(s('text', { x: (L + W - R) / 2, y: H - 2, class: 'tick axis', 'text-anchor': 'middle' }, xLabel));
  if (yLabel) g.append(s('text', { x: 10, y: (T + H - B) / 2, class: 'tick axis', 'text-anchor': 'middle', transform: `rotate(-90 10 ${(T + H - B) / 2})` }, yLabel));
  return g;
}

/** Havi naptár: monthKey 'YYYY-MM', cellFn(dayKey) -> { level: 0..1 | null, text? } */
export function monthCalendar(monthKey, cellFn, { color = 'var(--accent)', onDay } = {}) {
  const [y, m] = monthKey.split('-').map(Number);
  const first = `${monthKey}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const t = todayKey();
  const cells = [];
  for (let i = 0; i < weekdayIdx(first); i++) cells.push(h('div', { class: 'cal-cell blank' }));
  for (let d = 1; d <= lastDay; d++) {
    const k = `${monthKey}-${String(d).padStart(2, '0')}`;
    const c = k <= t ? cellFn(k) : null;
    const lvl = c?.level;
    cells.push(h('div', {
      class: 'cal-cell' + (k === t ? ' today' : '') + (k > t ? ' future' : '') + (c?.off ? ' off' : ''),
      style: lvl ? { background: color, opacity: String(0.25 + 0.75 * lvl), color: lvl > 0.5 ? '#fff' : null } : null,
      onclick: onDay ? () => onDay(k) : null,
      title: c?.text || null,
    }, String(d)));
  }
  return h('div', { class: 'calendar' },
    h('div', { class: 'cal-grid head' }, WEEKDAYS_SHORT.map((w) => h('div', null, w))),
    h('div', { class: 'cal-grid' }, cells));
}
export const monthTitle = (monthKey) => { const [y, m] = monthKey.split('-').map(Number); return `${y}. ${MONTHS[m - 1]}`; };
export const shiftMonth = (monthKey, d) => { const [y, m] = monthKey.split('-').map(Number); const x = new Date(y, m - 1 + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };

/** Hőtérkép-sor napokra (pl. összes szokás): days, valueFn(k) -> 0..1|null */
export function heatStrip(days, valueFn, { color = 'var(--accent)' } = {}) {
  const weeks = [];
  let cur = [];
  const start = days[0];
  for (let i = 0; i < weekdayIdx(start); i++) cur.push(null);
  for (const k of days) { cur.push(k); if (cur.length === 7) { weeks.push(cur); cur = []; } }
  if (cur.length) weeks.push(cur);
  return h('div', { class: 'heat' }, weeks.map((w) => h('div', { class: 'heat-col' }, w.map((k) => {
    if (!k) return h('div', { class: 'heat-cell blank' });
    const v = valueFn(k);
    return h('div', { class: 'heat-cell', title: `${fmtShortDay(k)} ${v == null ? '' : Math.round(v * 100) + '%'}`, style: v != null ? { background: color, opacity: String(0.12 + 0.88 * v) } : null });
  }))));
}

export const lastNDays = (n, end = todayKey()) => dayRange(addDays(end, -(n - 1)), end);
export { parseDay };
