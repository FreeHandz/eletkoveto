import { state } from '../store.js';
import { h, todayKey, addDays, fmtDay, num, avg, WEEKDAYS, weekdayIdx } from '../util.js';
import { route, page, rating, stepper, go, sheet, sheetHeader, section, empty, card } from '../ui.js';
import { checkinFor, saveCheckin } from '../data.js';
import { sleepHoursFrom } from '../calc.js';

export const METRICS = [
  ['sleepQuality', 'Alvásminőség'],
  ['energy', 'Energia'],
  ['mood', 'Hangulat'],
  ['stress', 'Stressz'],
  ['focus', 'Fókusz'],
];

route('/checkin/:date', ({ date }) => {
  const t = todayKey();
  if (date > t) { go('/checkin/' + t, { replace: true }); return h('div'); }
  const ci = checkinFor(date) || {};
  const set = (patch) => saveCheckin(date, patch);

  const timeInput = (field, label) => h('label', { class: 'ci-time' }, h('span', { class: 'small muted' }, label),
    h('input', {
      type: 'time', value: ci[field] || '', 'aria-label': label,
      onchange: (e) => {
        const patch = { [field]: e.target.value || null };
        const bed = field === 'bedTime' ? patch.bedTime : ci.bedTime;
        const wake = field === 'wakeTime' ? patch.wakeTime : ci.wakeTime;
        const hrs = sleepHoursFrom(bed, wake);
        if (hrs != null) patch.sleepHours = Math.round(hrs * 4) / 4;
        set(patch);
      },
    }));

  const body = h('div', { class: 'checkin' },
    h('div', { class: 'cal-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Előző nap', onclick: () => go('/checkin/' + addDays(date, -1), { replace: true }) }, '‹'),
      h('div', { class: 'center' }, h('b', null, fmtDay(date)), h('div', { class: 'small muted' }, `${fmtDay(date, { full: true })} ${WEEKDAYS[weekdayIdx(date)]}`)),
      h('button', { class: 'icon-btn', 'aria-label': 'Következő nap', disabled: date >= t, style: { opacity: date >= t ? 0.3 : 1 }, onclick: () => date < t && go('/checkin/' + addDays(date, 1), { replace: true }) }, '›'),
    ),
    h('div', { class: 'card ci-card' },
      h('div', { class: 'ci-line' }, h('span', { class: 'ci-label' }, 'Alvás (óra)'),
        stepper(ci.sleepHours ?? null, { step: 0.5, min: 0, max: 16, format: (v) => num(v, 2), label: 'Alvás', onChange: (v) => set({ sleepHours: ci.sleepHours == null ? 7 : v }) })),
      h('div', { class: 'ci-times' }, timeInput('bedTime', 'Lefekvés'), timeInput('wakeTime', 'Ébredés')),
    ),
    h('div', { class: 'card ci-card' }, METRICS.map(([k, label]) => h('div', { class: 'ci-rate' },
      h('span', { class: 'ci-label' }, label),
      rating(ci[k] ?? null, (v) => set({ [k]: v }), { labels: [1, 2, 3, 4, 5].map((n) => `${label}: ${n}`) })))),
    h('div', { class: 'ci-texts' },
      h('input', { class: 'input', id: 'ci-summary', placeholder: 'A nap egy mondatban (opcionális)', value: ci.daySummary || '', enterkeyhint: 'next', onchange: (e) => set({ daySummary: e.target.value }) }),
      h('input', { class: 'input', id: 'ci-well', placeholder: 'Mi ment jól? (opcionális)', value: ci.wentWell || '', enterkeyhint: 'done', onchange: (e) => set({ wentWell: e.target.value }) }),
    ),
    h('button', { class: 'btn block primary', onclick: () => { document.activeElement?.blur(); showSummary(date); } }, 'Kész'),
  );
  return page({ title: 'Esti check-in', backTo: '/', body });
});

// Összegzés: a nap értékei az előző 7 nap átlagához képest
function showSummary(date) {
  const ci = checkinFor(date);
  if (!ci) { go('/'); return; }
  const prev = state.checkins.filter((c) => c.date >= addDays(date, -7) && c.date < date);
  const rows = [['sleepHours', 'Alvás', 'óra'], ...METRICS.map(([k, l]) => [k, l, ''])];
  sheet((api) => h('div', null,
    sheetHeader('Mentve ✓', api, h('button', { class: 'link', onclick: () => { api.close(); go('/'); } }, 'Kész')),
    h('div', { class: 'sheet-body' },
      h('p', { class: 'muted small', style: { marginBottom: '10px' } }, prev.length ? `Az előző 7 nap átlagához képest (${prev.length} nap adata)` : 'Még nincs korábbi adat az összevetéshez.'),
      h('div', { class: 'stat-grid three' }, rows.map(([k, label, unit]) => {
        const v = ci[k];
        const a = avg(prev.map((c) => c[k]).filter((x) => x != null));
        const d = v != null && a != null ? v - a : null;
        const better = d == null ? null : (k === 'stress' ? d < 0 : d > 0);
        return h('div', { class: 'stat' },
          h('div', { class: 'v' }, v == null ? '–' : num(v, 2)),
          h('div', { class: 'l' }, label + (unit ? ` (${unit})` : '')),
          d != null && Math.abs(d) >= 0.05 ? h('div', { class: 'd ' + (better ? 'up' : 'down') }, (d > 0 ? '▲ +' : '▼ ') + num(d, 1)) : h('div', { class: 'd muted' }, a != null ? 'átlagos' : ''));
      })),
    ),
  ));
}

route('/checkins', () => {
  const list = state.checkins.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  const pick = h('input', { type: 'date', class: 'input', max: todayKey(), value: addDays(todayKey(), -1) });
  return page({
    title: 'Check-inek', backTo: '/',
    body: [
      section('Korábbi nap kitöltése', h('div', { class: 'flex' }, pick, h('button', { class: 'btn primary small', onclick: () => pick.value && go('/checkin/' + pick.value) }, 'Megnyitás'))),
      section('Előzmények', list.length ? h('div', { class: 'list' }, list.map((c) => h('button', { class: 'row', onclick: () => go('/checkin/' + c.date) },
        h('div', { class: 'grow' },
          h('div', { class: 'title' }, fmtDay(c.date, { weekday: true })),
          h('div', { class: 'sub' }, [`Alvás ${c.sleepHours != null ? num(c.sleepHours, 2) + ' ó' : '–'}`, `Hangulat ${c.mood ?? '–'}`, `Energia ${c.energy ?? '–'}`, `Stressz ${c.stress ?? '–'}`].join(' · ')),
          c.daySummary ? h('div', { class: 'sub' }, '„' + c.daySummary + '”') : null),
        h('span', { class: 'chev-r' }, '›')))) : card(empty('Még nincs check-in.'))),
    ],
  });
});
