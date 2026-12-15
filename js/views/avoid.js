import { state, mutate, touch, byId } from '../store.js';
import { h, todayKey, addDays, dayKey, weekStart, fmtDateTime, toLocalInput, fromLocalInput, num, WEEKDAYS_SHORT, weekdayIdx, parseNum, haptic, diffDays } from '../util.js';
import { route, rerender, page, onTick, section, card, empty, segmented, sheet, sheetHeader, chips, confirmDialog, toast, field } from '../ui.js';
import { activeAvoidItems, avoidEventsFor, logAvoid, sortedByUsage } from '../data.js';
import { freeStreaks, nextMilestone, freeDayCount, MILESTONES } from '../calc.js';
import { barChart, hbars, monthCalendar, monthTitle, shiftMonth } from '../charts.js';

const actionLabel = (it) => (it.name === 'Dohányzás' ? 'Rágyújtottam' : it.name === 'Alkohol' ? 'Ittam' : 'Megtörtént');
const split = (ms) => ({ d: Math.floor(ms / 86400000), h: Math.floor((ms % 86400000) / 3600000), m: Math.floor((ms % 3600000) / 60000) });
const fmtDays = (ms) => { const x = split(ms); return x.d ? `${x.d} nap ${x.h} óra` : `${x.h} óra ${x.m} perc`; };

export function editAvoidEvent(ev) {
  const item = byId('avoidItems', ev.itemId);
  const d = { timestamp: ev.timestamp, amount: ev.amount == null ? '' : String(ev.amount).replace('.', ','), contextIds: [...(ev.contextIds || [])], note: ev.note || '' };
  const ctxs = sortedByUsage('contexts');
  sheet((api) => h('div', null,
    sheetHeader(item?.name || 'Bejegyzés', api, h('button', { class: 'link', style: { fontWeight: 600 }, onclick: () => save(api) }, 'Mentés')),
    h('div', { class: 'sheet-body' },
      field('Időpont', h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(d.timestamp), onchange: (e) => { if (e.target.value) d.timestamp = fromLocalInput(e.target.value); } })),
      field(`Mennyiség (${item?.unit || 'db'})`, h('input', { class: 'input', inputmode: 'decimal', placeholder: item?.name === 'Alkohol' ? 'pl. 2' : '1', value: d.amount, oninput: (e) => { d.amount = e.target.value; } }),
        item?.name === 'Alkohol' ? 'A jegyzetbe írhatod, mit ittál (pl. 2 sör, 1 pohár bor).' : null),
      h('div', { class: 'sheet-label' }, 'Helyzet'),
      chips(ctxs, new Set(d.contextIds), (id) => { d.contextIds = d.contextIds.includes(id) ? d.contextIds.filter((x) => x !== id) : [...d.contextIds, id]; api.render(); }),
      h('div', { class: 'sheet-label' }, 'Jegyzet'),
      h('textarea', { class: 'input', oninput: (e) => { d.note = e.target.value; } }, d.note),
      h('button', { class: 'btn block primary', onclick: () => save(api) }, 'Mentés'),
      h('button', { class: 'btn block ghost-danger', onclick: async () => {
        if (await confirmDialog('Törlöd ezt a bejegyzést?')) { mutate((s) => { s.avoidEvents = s.avoidEvents.filter((x) => x.id !== ev.id); }); api.close(); }
      } }, 'Törlés'))), { tall: true });
  function save(api) {
    mutate((s) => {
      const old = new Set(ev.contextIds || []);
      for (const c of s.contexts) { const was = old.has(c.id), now = d.contextIds.includes(c.id); if (was !== now) c.usageCount = Math.max(0, c.usageCount + (now ? 1 : -1)); }
      Object.assign(touch(ev), { timestamp: d.timestamp, amount: parseNum(d.amount), contextIds: d.contextIds, note: d.note.trim() });
    });
    api.close();
  }
}

let statItem = null;
let calMonth = null;

route('/avoid', () => {
  const items = activeAvoidItems();
  if (!statItem || !items.some((i) => i.id === statItem)) statItem = items[0]?.id;
  if (!calMonth) calMonth = todayKey().slice(0, 7);

  const cards = items.map((it) => {
    const evs = avoidEventsFor(it.id);
    const cD = h('b'), cH = h('b'), cM = h('b');
    const curEl = h('b'), longEl = h('b'), nextEl = h('b');
    const track = h('div');
    const upd = () => {
      const fs = freeStreaks(evs.map((e) => e.timestamp), it.createdAt, new Date());
      const x = split(fs.current);
      cD.textContent = x.d; cH.textContent = x.h; cM.textContent = x.m;
      curEl.textContent = fmtDays(fs.current);
      longEl.textContent = fmtDays(fs.longest);
      const nm = nextMilestone(fs.current);
      nextEl.textContent = nm ? `${nm.days} nap` : '🏆';
      const prev = [0, ...MILESTONES].filter((m) => m * 86400000 <= fs.current).pop();
      track.style.width = nm ? `${((fs.current - prev * 86400000) / ((nm.days - prev) * 86400000)) * 100}%` : '100%';
    };
    upd(); onTick(upd);
    return h('div', { class: 'avoid-card' },
      h('h2', null, `${it.icon} Utolsó ${it.name === 'Dohányzás' ? 'cigaretta' : it.name === 'Alkohol' ? 'ital' : it.name.toLowerCase()} óta`),
      h('div', { class: 'counter', 'aria-live': 'off' }, h('div', null, cD, h('span', null, 'nap')), h('div', null, cH, h('span', null, 'óra')), h('div', null, cM, h('span', null, 'perc'))),
      h('div', { class: 'avoid-meta' },
        h('div', null, curEl, 'aktuális'), h('div', null, longEl, 'leghosszabb'), h('div', null, nextEl, 'következő mérföldkő')),
      h('div', { class: 'milestone-track' }, track),
      h('button', { class: 'big-action', onclick: () => {
        const before = freeStreaks(evs.map((e) => e.timestamp), it.createdAt, new Date());
        const ev = logAvoid(it);
        haptic(15);
        const msg = before.longest > 86400000
          ? `Rögzítve. Semmi gond, a számláló újraindul – a rekordod (${fmtDays(before.longest)}) megmarad.`
          : 'Rögzítve. A számláló újraindult.';
        toast(msg, { ms: 5000, action: { label: 'Részletek', fn: () => editAvoidEvent(ev) } });
      } }, actionLabel(it)));
  });

  // ---- Statisztika ----
  let stats = null;
  const it = items.find((i) => i.id === statItem);
  if (it) {
    const evs = avoidEventsFor(it.id);
    const t = todayKey();
    const wk = weekStart(t);
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(wk, -7 * (7 - i)));
    const dayKeys = evs.map((e) => dayKey(new Date(e.timestamp)));
    const since = dayKey(new Date(it.createdAt));
    const span = (n) => { const from = addDays(t, -(n - 1)); return from < since ? since : from; };
    const tod = [['Reggel', 5, 11], ['Napközben', 11, 17], ['Este', 17, 22], ['Éjjel', 22, 29]];
    const hourOf = (e) => { const hh = new Date(e.timestamp).getHours(); return hh < 5 ? hh + 24 : hh; };
    const ctxCount = new Map();
    evs.forEach((e) => (e.contextIds || []).forEach((c) => ctxCount.set(c, (ctxCount.get(c) || 0) + 1)));
    const evSet = new Set(dayKeys);
    stats = h('div', null,
      items.length > 1 ? segmented(items.map((i) => [i.id, i.name]), statItem, (v) => { statItem = v; rerender(); }) : null,
      h('div', { class: 'stat-grid', style: { marginTop: '10px' } },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `${freeDayCount(dayKeys, span(7), t)} / ${1 + diffDays(span(7), t)}`), h('div', { class: 'l' }, 'mentes nap (7 nap)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `${freeDayCount(dayKeys, span(30), t)} / ${1 + diffDays(span(30), t)}`), h('div', { class: 'l' }, 'mentes nap (30 nap)'))),
      section('Hetente', card(barChart({
        bars: weeks.map((w) => {
          const l = evs.filter((e) => { const k = dayKey(new Date(e.timestamp)); return k >= w && k < addDays(w, 7); });
          return { label: w.slice(5).replace('-', '.'), value: l.length, color: 'var(--orange)' };
        }), height: 130,
      }), h('p', { class: 'small muted' }, (() => {
        const l = evs.filter((e) => dayKey(new Date(e.timestamp)) >= weeks[0]);
        const amt = l.reduce((a, e) => a + (e.amount || 0), 0);
        return `Az elmúlt 8 hétben ${l.length} alkalom${amt ? `, összesen ${num(amt)} ${it.unit}` : ''}.`;
      })()))),
      evs.length ? section('Napszak szerint', card(hbars(tod.map(([l, a, b]) => ({ label: l, value: evs.filter((e) => hourOf(e) >= a && hourOf(e) < b).length, text: String(evs.filter((e) => hourOf(e) >= a && hourOf(e) < b).length), color: 'var(--orange)' }))))) : null,
      evs.length ? section('A hét napjai szerint', card(hbars(WEEKDAYS_SHORT.map((w, i) => { const n = dayKeys.filter((k) => weekdayIdx(k) === i).length; return { label: w, value: n, text: String(n), color: 'var(--orange)' }; })))) : null,
      ctxCount.size ? section('Helyzet szerint', card(hbars([...ctxCount].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ label: byId('contexts', c)?.name || '?', value: n, text: String(n), color: 'var(--orange)' }))))) : null,
      section('Mentes napok', card(
        h('div', { class: 'cal-nav' },
          h('button', { class: 'icon-btn', 'aria-label': 'Előző hónap', onclick: () => { calMonth = shiftMonth(calMonth, -1); rerender(); } }, '‹'),
          h('b', null, monthTitle(calMonth)),
          h('button', { class: 'icon-btn', 'aria-label': 'Következő hónap', onclick: () => { calMonth = shiftMonth(calMonth, 1); rerender(); } }, '›')),
        monthCalendar(calMonth, (k) => (k < since ? { off: true } : { level: evSet.has(k) ? null : 1 }), { color: 'var(--green)' }))),
      section('Bejegyzések', evs.length ? h('div', { class: 'list' }, evs.slice().reverse().slice(0, 30).map((e) => h('button', { class: 'row', onclick: () => editAvoidEvent(e) },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, fmtDateTime(e.timestamp)),
          h('div', { class: 'sub' }, [e.amount != null ? `${num(e.amount)} ${it.unit}` : null, ...(e.contextIds || []).map((c) => '#' + (byId('contexts', c)?.name || '')), e.note || null].filter(Boolean).join(' · '))),
        h('span', { class: 'chev-r' }, '›')))) : card(empty('Még nincs bejegyzés.'))),
    );
  }

  return page({
    title: 'Mentes', large: true,
    body: [items.length ? cards : card(empty('Nincs követett tétel. A Beállításokban adhatsz hozzá.')), stats ? section('Statisztika', stats) : null],
  });
});
