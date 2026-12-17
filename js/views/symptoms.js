// Figyelt tünetek és események (pl. köhögés, reflux, sóvárgás): gyors rögzítés és összefüggés-keresés.
import { state, byId } from '../store.js';
import { h, todayKey, addDays, dayKey, weekStart, fmtDateTime, toLocalInput, fromLocalInput, nowIso, num, avg, WEEKDAYS_SHORT, weekdayIdx, haptic } from '../util.js';
import { route, rerender, page, go, section, card, empty, sheet, sheetHeader, chips, rating, confirmDialog, toast } from '../ui.js';
import { activeSymptoms, symptomEventsFor, saveSymptomEvent, deleteSymptomEvent, sortedByUsage, dailyVariables } from '../data.js';
import { findCorrelations } from '../calc.js';
import { barChart, hbars, monthCalendar, monthTitle, shiftMonth } from '../charts.js';
import { insightSentence } from './stats.js';

const LEVELS = ['nagyon enyhe', 'enyhe', 'közepes', 'erős', 'nagyon erős'];
const evDay = (e) => dayKey(new Date(e.timestamp));

export function openSymptomSheet(sym, ev = null) {
  const d = ev
    ? { intensity: ev.intensity, contextIds: [...(ev.contextIds || [])], note: ev.note || '', timestamp: ev.timestamp }
    : { intensity: null, contextIds: [], note: '', timestamp: nowIso() };
  const ctxs = sortedByUsage('contexts');
  return sheet((api) => {
    const valid = d.intensity != null;
    const save = () => {
      if (!valid) { toast('Válaszd ki, mennyire volt erős.'); return; }
      saveSymptomEvent(ev, sym, { ...d, note: d.note.trim() });
      haptic(10);
      api.close();
      toast(ev ? 'Módosítva' : `${sym.icon} ${sym.name} rögzítve ✓`);
    };
    return h('div', null,
      sheetHeader(`${sym.icon} ${sym.name}`, api, h('button', { class: 'link', style: { fontWeight: 600, opacity: valid ? 1 : 0.4 }, onclick: save }, 'Mentés')),
      h('div', { class: 'sheet-body' },
        h('div', { class: 'sheet-label' }, 'Mennyire erős? *'),
        rating(d.intensity, (v) => { d.intensity = v; api.render(); }, { labels: LEVELS }),
        h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, d.intensity ? LEVELS[d.intensity - 1] : '1 = nagyon enyhe, 5 = nagyon erős'),
        h('div', { class: 'sheet-label' }, 'Időpont'),
        h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(d.timestamp), onchange: (e) => { if (e.target.value) d.timestamp = fromLocalInput(e.target.value); } }),
        h('div', { class: 'sheet-label' }, 'Helyzet'),
        chips(ctxs, new Set(d.contextIds), (id) => { d.contextIds = d.contextIds.includes(id) ? d.contextIds.filter((x) => x !== id) : [...d.contextIds, id]; api.render(); }),
        h('div', { class: 'sheet-label' }, 'Jegyzet'),
        h('textarea', { class: 'input', placeholder: 'Mit ettél, ittál, mi előzte meg? (opcionális)', oninput: (e) => { d.note = e.target.value; } }, d.note),
        h('button', { class: 'btn block primary', disabled: !valid, onclick: save }, 'Mentés'),
        ev ? h('button', { class: 'btn block ghost-danger', onclick: async () => {
          if (await confirmDialog('Törlöd ezt a bejegyzést?')) { deleteSymptomEvent(ev); api.close(); }
        } }, 'Törlés') : null));
  }, { tall: true });
}

// Gombsor a Ma képernyőre: egy koppintás = új bejegyzés
export function symptomButtons(day = todayKey()) {
  const syms = activeSymptoms();
  if (!syms.length) return null;
  return h('div', { class: 'sym-grid' }, syms.map((sy) => {
    const n = state.symptomEvents.filter((e) => e.symptomId === sy.id && evDay(e) === day).length;
    return h('button', { class: 'sym-btn' + (n ? ' has' : ''), onclick: () => openSymptomSheet(sy), 'aria-label': `${sy.name} rögzítése${n ? `, ma ${n} alkalom` : ''}` },
      h('span', { class: 'sym-ico', 'aria-hidden': 'true' }, sy.icon),
      h('span', { class: 'sym-name' }, sy.name),
      n ? h('span', { class: 'sym-n' }, String(n)) : null);
  }));
}

const eventRow = (e, { showName = false } = {}) => {
  const sy = byId('symptoms', e.symptomId);
  const sub = [...(e.contextIds || []).map((c) => '#' + (byId('contexts', c)?.name || '')), e.note || null].filter(Boolean).join(' · ');
  return h('button', { class: 'row feel-entry', onclick: () => sy && openSymptomSheet(sy, e) },
    showName ? h('span', { 'aria-hidden': 'true' }, sy?.icon || '•') : null,
    h('div', { class: 'grow' },
      h('div', null, showName ? `${sy?.name || '?'} · ` : '', fmtDateTime(e.timestamp),
        h('span', { class: 'int', 'aria-label': `erősség ${e.intensity}` }, [1, 2, 3, 4, 5].map((n) => h('i', { class: n <= e.intensity ? 'on' : '' })))),
      sub ? h('div', { class: 'sub' }, sub) : null),
    h('span', { class: 'chev-r' }, '›'));
};

// Áttekintés
route('/symptoms', () => {
  const t = todayKey();
  const from = addDays(t, -29);
  const syms = activeSymptoms();
  const recent = state.symptomEvents.slice().sort((a, b) => (a.timestamp > b.timestamp ? -1 : 1)).slice(0, 20);
  return page({
    title: 'Tünetek', backTo: '/',
    actions: [h('button', { class: 'link', onclick: () => go('/settings/symptoms') }, 'Szerkesztés')],
    body: [
      h('p', { class: 'hint', style: { marginTop: 0 } }, 'Koppints egy tünetre a rögzítéshez. Néhány hét adat után az app megmutatja, mi jár együtt vele (pl. alkohol, alvás, stressz).'),
      symptomButtons(t) || card(empty('Nincs figyelt tünet. Vegyél fel egyet a Szerkesztés gombbal.')),
      syms.length ? section('Az elmúlt 30 nap', h('div', { class: 'list' }, syms.map((sy) => {
        const evs = symptomEventsFor(sy.id).filter((e) => evDay(e) >= from);
        const days = new Set(evs.map(evDay)).size;
        return h('button', { class: 'row', onclick: () => go('/symptoms/' + sy.id) },
          h('span', { 'aria-hidden': 'true' }, sy.icon),
          h('div', { class: 'grow' }, h('div', null, sy.name), h('div', { class: 'sub' }, evs.length ? `${days} napon, ${evs.length} alkalom · átlagos erősség ${num(avg(evs.map((e) => e.intensity)), 1)}` : 'nem volt')),
          h('span', { class: 'chev-r' }, '›'));
      }))) : null,
      section('Legutóbbi bejegyzések', recent.length ? h('div', { class: 'list' }, recent.map((e) => eventRow(e, { showName: true }))) : card(empty('Még nincs bejegyzés.'))),
    ],
  });
});

let calMonth = null;
route('/symptoms/:id', ({ id }) => {
  const sy = byId('symptoms', id);
  if (!sy) return page({ title: 'Tünet', backTo: '/symptoms', body: [card(empty('Nincs ilyen tünet.'))] });
  if (!calMonth) calMonth = todayKey().slice(0, 7);
  const t = todayKey();
  const evs = symptomEventsFor(sy.id);
  const since = dayKey(new Date(sy.createdAt));
  const firstEv = evs.length ? evDay(evs[0]) : since;
  const start = firstEv < since ? firstEv : since;
  const byDay = new Map();
  evs.forEach((e) => byDay.set(evDay(e), Math.max(byDay.get(evDay(e)) || 0, e.intensity)));
  const span = (n) => { const f = addDays(t, -(n - 1)); return f < start ? start : f; };
  const cnt = (n) => { const f = span(n); return [...byDay.keys()].filter((k) => k >= f).length; };
  const len = (n) => Math.round((new Date(t) - new Date(span(n))) / 86400000) + 1;

  // Összefüggések az elmúlt 90 napból
  const key = 'sym:' + sy.id;
  const vars = dailyVariables(addDays(t, -89), t);
  const me = vars.find((v) => v.key === key);
  const found = me ? findCorrelations(vars).filter((c) => c.x.key === key || c.y.key === key) : [];
  const nDays = me ? me.values.size : 0;

  const wk = weekStart(t);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(wk, -7 * (7 - i)));
  const tod = [['Reggel', 5, 11], ['Napközben', 11, 17], ['Este', 17, 22], ['Éjjel', 22, 29]];
  const hourOf = (e) => { const hh = new Date(e.timestamp).getHours(); return hh < 5 ? hh + 24 : hh; };
  const ctxCount = new Map();
  evs.forEach((e) => (e.contextIds || []).forEach((c) => ctxCount.set(c, (ctxCount.get(c) || 0) + 1)));

  return page({
    title: `${sy.icon} ${sy.name}`, backTo: '/symptoms',
    actions: [h('button', { class: 'link', onclick: () => openSymptomSheet(sy) }, 'Rögzítés')],
    body: [
      h('div', { class: 'stat-grid three' },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `${cnt(7)} / ${len(7)}`), h('div', { class: 'l' }, 'nap volt (7 nap)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `${cnt(30)} / ${len(30)}`), h('div', { class: 'l' }, 'nap volt (30 nap)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, evs.length ? num(avg(evs.map((e) => e.intensity)), 1) : '–'), h('div', { class: 'l' }, 'átlagos erősség'))),
      section('Mi jár együtt vele? (90 nap)',
        nDays < 14 ? card(h('p', null, `Legalább 14 nap adat kell az összefüggésekhez. Most ${nDays} nap van, kb. ${14 - nDays} nap múlva lesz elég. Rögzítsd akkor is, ha enyhe volt, és töltsd ki az esti check-int – a „nem volt” napok is számítanak.`))
          : found.length ? h('div', { class: 'list' }, found.slice(0, 10).map((c) => h('div', { class: 'row insight' },
            h('div', { class: 'grow' }, h('div', null, insightSentence(c)),
              h('div', { class: 'r' }, `r = ${num(c.r, 2)}`, h('span', { class: 'insight-strength' }, h('i', { style: { width: Math.abs(c.r) * 100 + '%' } })), c.lag ? ' · következő napi hatás' : '')))))
            : card(empty('Még nem látszik legalább közepes erősségű összefüggés. Gyűjts tovább adatot.')),
        h('div', { class: 'note-box' }, 'Az összefüggés nem jelent ok-okozati kapcsolatot, de jó kiindulópont, hogy mire figyelj (és mit kérdezz meg az orvostól).')),
      section('Napok', card(
        h('div', { class: 'cal-nav' },
          h('button', { class: 'icon-btn', 'aria-label': 'Előző hónap', onclick: () => { calMonth = shiftMonth(calMonth, -1); rerender(); } }, '‹'),
          h('b', null, monthTitle(calMonth)),
          h('button', { class: 'icon-btn', 'aria-label': 'Következő hónap', onclick: () => { calMonth = shiftMonth(calMonth, 1); rerender(); } }, '›')),
        monthCalendar(calMonth, (k) => (k < start || k > t ? { off: true } : { level: byDay.has(k) ? byDay.get(k) / 5 : null }), { color: 'var(--red)' }),
        h('p', { class: 'small muted' }, 'A szín erőssége a nap legerősebb bejegyzését mutatja.'))),
      section('Hetente', card(barChart({ bars: weeks.map((w) => ({ label: w.slice(5).replace('-', '.'), value: evs.filter((e) => { const k = evDay(e); return k >= w && k < addDays(w, 7); }).length, color: 'var(--red)' })), height: 120 }))),
      evs.length ? section('Napszak szerint', card(hbars(tod.map(([l, a, b]) => { const n = evs.filter((e) => hourOf(e) >= a && hourOf(e) < b).length; return { label: l, value: n, text: String(n), color: 'var(--red)' }; })))) : null,
      evs.length ? section('A hét napjai szerint', card(hbars(WEEKDAYS_SHORT.map((w, i) => { const n = evs.filter((e) => weekdayIdx(evDay(e)) === i).length; return { label: w, value: n, text: String(n), color: 'var(--red)' }; })))) : null,
      ctxCount.size ? section('Helyzet szerint', card(hbars([...ctxCount].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ label: byId('contexts', c)?.name || '?', value: n, text: String(n), color: 'var(--red)' }))))) : null,
      section('Bejegyzések', evs.length ? h('div', { class: 'list' }, evs.slice().reverse().slice(0, 40).map((e) => eventRow(e))) : card(empty('Még nincs bejegyzés.'))),
    ],
  });
});

// Statisztika modul
export function symptomWeekly(from, to) {
  const syms = activeSymptoms();
  if (!syms.length) return card(empty('Nincs figyelt tünet.'));
  const weeks = [];
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
  return h('div', null, syms.map((sy) => {
    const evs = symptomEventsFor(sy.id).filter((e) => { const k = evDay(e); return k >= from && k <= to; });
    const days = new Set(evs.map(evDay)).size;
    return section(`${sy.icon} ${sy.name} · ${days} napon${evs.length ? `, átl. erősség ${num(avg(evs.map((e) => e.intensity)), 1)}` : ''}`,
      card(barChart({ bars: weeks.map((w) => ({ label: w.slice(5).replace('-', '.'), value: evs.filter((e) => { const k = evDay(e); return k >= w && k < addDays(w, 7); }).length, color: 'var(--red)' })), height: 110 }),
        h('button', { class: 'link', style: { marginTop: '6px' }, onclick: () => go('/symptoms/' + sy.id) }, 'Részletek és összefüggések ›')));
  }));
}
