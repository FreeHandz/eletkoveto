// Izomtérkép: elöl- és hátulnézeti sziluett, kiemelt fő és másodlagos izomcsoporttal (saját rajz, SVG).
import { h } from './util.js';

export const MUSCLES = {
  chest: 'mell', shoulders: 'váll', biceps: 'bicepsz', triceps: 'tricepsz', forearms: 'alkar', abs: 'has',
  lats: 'széles hátizom', upperBack: 'felső hát', lowerBack: 'alsó hát', glutes: 'farizom',
  quads: 'comb elülső', hamstrings: 'comb hátsó', calves: 'vádli',
};
export const EQUIPMENT = { barbell: 'rúd', dumbbell: 'kézisúlyzó', machine: 'gép', cable: 'kábel', smith: 'Smith-gép', bodyweight: 'saját testsúly' };
export const MEASURE = { weightReps: 'súly × ismétlés', reps: 'ismétlés (testsúlyos)', duration: 'időtartam', distanceTime: 'táv + idő' };

const s = (tag, attrs = {}, ...c) => h(tag, { ...attrs, svg: true }, ...c);
const el = (cx, cy, rx, ry, extra = {}) => ({ t: 'ellipse', a: { cx, cy, rx, ry, ...extra } });
const rr = (x, y, w, hh, r = 4) => ({ t: 'rect', a: { x, y, width: w, height: hh, rx: r } });
const mirror = (shape) => {
  const a = { ...shape.a };
  if (shape.t === 'ellipse') a.cx = 100 - a.cx;
  else a.x = 100 - a.x - a.width;
  return { t: shape.t, a };
};
const both = (shape) => [shape, mirror(shape)];

// Közös sziluett
function silhouette() {
  return [
    s('circle', { cx: 50, cy: 16, r: 11, class: 'base' }),
    s('rect', { x: 45, y: 25, width: 10, height: 8, class: 'base' }),
    s('path', { d: 'M28 36 Q50 30 72 36 L70 112 Q50 120 30 112 Z', class: 'base' }),
    s('rect', { x: 15, y: 40, width: 13, height: 46, rx: 6, class: 'base' }),
    s('rect', { x: 72, y: 40, width: 13, height: 46, rx: 6, class: 'base' }),
    s('rect', { x: 12, y: 84, width: 12, height: 40, rx: 6, class: 'base' }),
    s('rect', { x: 76, y: 84, width: 12, height: 40, rx: 6, class: 'base' }),
    s('rect', { x: 31, y: 112, width: 18, height: 96, rx: 8, class: 'base' }),
    s('rect', { x: 51, y: 112, width: 18, height: 96, rx: 8, class: 'base' }),
  ];
}

const FRONT = {
  shoulders: both(el(28, 43, 8, 7)),
  chest: both(rr(32, 42, 17, 22, 6)),
  biceps: both(el(21.5, 62, 5.5, 13)),
  forearms: both(el(18, 100, 5, 15)),
  abs: [rr(40, 67, 20, 42, 5)],
  quads: both(el(40, 145, 8.5, 26)),
  calves: both(el(40, 188, 6, 14)),
};
const BACK = {
  upperBack: [{ t: 'path', a: { d: 'M36 34 Q50 30 64 34 L60 56 Q50 60 40 56 Z' } }],
  shoulders: both(el(28, 43, 8, 7)),
  lats: both({ t: 'path', a: { d: 'M31 50 L44 58 L46 92 L34 84 Z' } }),
  lowerBack: [rr(42, 88, 16, 22, 5)],
  triceps: both(el(21.5, 62, 5.5, 13)),
  forearms: both(el(18, 100, 5, 15)),
  glutes: both(el(41, 121, 9.5, 10)),
  hamstrings: both(el(40, 152, 8.5, 22)),
  calves: both(el(40, 186, 7, 15)),
};

function view(map, primary, secondary, label) {
  const g = s('svg', { viewBox: '0 0 100 215', role: 'img', 'aria-label': label, class: 'mm' });
  g.append(...silhouette());
  for (const [m, shapes] of Object.entries(map)) {
    const cls = m === primary ? 'm primary' : secondary.includes(m) ? 'm secondary' : 'm';
    for (const sh of shapes) g.append(s(sh.t, { ...sh.a, class: cls }));
  }
  return g;
}

export function muscleMap(exercise, { compact = false } = {}) {
  const p = exercise.muscleGroup, sec = exercise.secondaryMuscles || [];
  const backFirst = ['lats', 'upperBack', 'lowerBack', 'glutes', 'hamstrings', 'triceps'].includes(p);
  const front = view(FRONT, p, sec, 'Elölnézet');
  const back = view(BACK, p, sec, 'Hátulnézet');
  if (compact) return backFirst ? back : front;
  return h('div', null,
    h('div', { class: 'muscle-map' }, front, back),
    h('p', { class: 'small center', style: { marginTop: '6px' } },
      h('span', { style: { color: 'var(--red)' } }, '● '), MUSCLES[p] || p,
      sec.length ? [h('span', { style: { color: 'var(--orange)', marginLeft: '10px' } }, '● '), sec.map((m) => MUSCLES[m] || m).join(', ')] : null));
}
