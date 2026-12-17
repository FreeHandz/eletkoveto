import { state, byId } from '../store.js';
import { h, todayKey, addDays, dayKey, dayRange, weekStart, num, avg, sum, WEEKDAYS_SHORT, weekdayIdx, fmtDay } from '../util.js';
import { route, rerender, page, section, card, empty, segmented, sheet, sheetHeader } from '../ui.js';
import { dailyVariables, habitCtx, activeHabits, habitStart, finishedWorkouts, avoidEventsFor, activeAvoidItems } from '../data.js';
import { movingAvg, findCorrelations, analyzePair, maxOverlap, completionRate, habitStatus, workoutVolume, PR_LABELS } from '../calc.js';
import { lineChart, barChart, hbars, heatStrip, scatter } from '../charts.js';
import { sleepRhythmCharts } from './habits.js';
import { tasksPerWeekChart } from './projects.js';
import { METRICS } from './checkin.js';
import { fmtSet } from './workout.js';
import { symptomWeekly } from './symptoms.js';

const st = { period: '30', from: addDays(todayKey(), -29), to: todayKey(), module: 'insights', cx: null, cy: null, lag: '0' };

function range() {
  const t = todayKey();
  if (st.period === 'custom') return [st.from <= st.to ? st.from : st.to, st.to >= st.from ? st.to : st.from];
  return [addDays(t, -(Number(st.period) - 1)), t];
}
const az = (w) => (/^[aáeéiíoóöőuúüű]/i.test(w) ? 'Az' : 'A');
const azl = (w) => az(w).toLowerCase();
const fmtVal = (v, x) => (x.type === 'bool' ? Math.round(v * 100) + '%' : num(v, 1) + (x.unit ? ' ' + x.unit : ''));

// Igen/nem változók mondatrésze
function yesPhrase(x) {
  if (x.yes) return x.yes;
  if (x.key.startsWith('habit:')) return `teljesült a(z) „${x.label}” szokás`;
  if (x.key === 'trained') return 'edzettél vagy futottál';
  if (x.key === 'sleepOnTarget') return 'a lefekvés és az ébredés is a célsávon belül volt';
  return x.label;
}

export function insightSentence(c) {
  const { x, y, split, lag, n } = c;
  const xPart = x.type === 'bool' ? `amikor ${yesPhrase(x)}` : x.yes && split.threshold < 1 ? `amikor ${x.yes}` : `amikor ${azl(x.label)} ${x.label} ${num(split.threshold, 1)}${x.unit ? ' ' + x.unit : ''} felett volt`;
  const when = lag ? 'másnap ' : '';
  let yPart;
  if (y.type === 'bool') {
    yPart = `${when}${yesPhrase(y)} a napok ${Math.round(split.hiMean * 100)}%-án, a többi napon ${Math.round(split.loMean * 100)}%-án`;
  } else {
    const isScale = ['sleepQuality', 'energy', 'mood', 'stress', 'focus', 'intensity'].includes(y.key);
    const diff = split.hiMean - split.loMean;
    yPart = `${when}${azl(y.label)} ${y.label} átlaga ${num(split.hiMean, 1)}${y.unit ? ' ' + y.unit : ''} volt, a többi napon ${num(split.loMean, 1)}${y.unit ? ' ' + y.unit : ''}${isScale ? ` (${diff > 0 ? '+' : ''}${num(diff, 1)} pont)` : ''}`;
  }
  return `Azokon a napokon, ${xPart}, ${yPart} (${n} nap alapján).`;
}

function showPair(x, y, lag) {
  const a = analyzePair(x, y, lag, 2);
  sheet((api) => h('div', null, sheetHeader('Összefüggés', api),
    h('div', { class: 'sheet-body' },
      a.r != null && a.split ? h('p', null, insightSentence({ x, y, lag, n: a.n, r: a.r, split: a.split })) : null,
      h('p', { class: 'small muted', style: { margin: '6px 0' } }, a.r == null ? `Kevés vagy változatlan adat (${a.n} közös nap).` : `r = ${num(a.r, 2)} · ${a.n} közös nap`),
      a.r != null ? pairChart(x, y, a) : null,
      h('div', { class: 'note-box' }, 'Az összefüggés nem jelent ok-okozati kapcsolatot.'))), { tall: true });
}

function pairChart(x, y, a) {
  if (x.type === 'bool' && a.split) {
    const max = Math.max(a.split.hiMean, a.split.loMean, 1e-9);
    const bar = (v, label, n) => h('div', { class: 'tb' }, h('b', null, fmtVal(v, y)), h('div', { class: 'bar', style: { height: `${(v / max) * 110}px` } }), h('div', null, label), h('div', { class: 'small muted' }, `${n} nap`));
    return h('div', { class: 'two-bars' }, bar(a.split.hiMean, 'igen', a.split.hiN), bar(a.split.loMean, 'nem', a.split.loN));
  }
  return scatter(a.xs.map((v, i) => ({ x: v, y: a.ys[i] })), { xLabel: x.label, yLabel: (a.lag ? 'másnapi ' : '') + y.label });
}

route('/stats', () => {
  const [from, to] = range();
  const days = dayRange(from, to);
  const mods = [['insights', 'Összefüggések'], ['checkin', 'Check-in'], ['habits', 'Szokások'], ['workout', 'Edzés'], ['feelings', 'Érzetek'], ['avoid', 'Mentes'], ['symptoms', 'Tünetek'], ['tasks', 'Teendők']];

  const periodCtl = h('div', null,
    segmented([['7', '7 nap'], ['30', '30 nap'], ['90', '90 nap'], ['custom', 'Egyéni']], st.period, (v) => { st.period = v; rerender(); }),
    st.period === 'custom' ? h('div', { class: 'flex', style: { marginTop: '8px' } },
      h('input', { class: 'input', type: 'date', value: st.from, max: todayKey(), onchange: (e) => { st.from = e.target.value; rerender(); } }),
      h('span', null, '–'),
      h('input', { class: 'input', type: 'date', value: st.to, max: todayKey(), onchange: (e) => { st.to = e.target.value; rerender(); } })) : null);

  const modCtl = h('div', { class: 'chips', style: { marginTop: '12px' } }, mods.map(([k, l]) => h('button', { class: 'chip' + (st.module === k ? ' on' : ''), onclick: () => { st.module = k; rerender(); } }, l)));

  let body;
  try {
    body = ({ insights, checkin, habits, workout, feelings, avoid, symptoms, tasks })[st.module](from, to, days);
  } catch (e) { console.error(e); body = card(empty('Hiba a számításban: ' + e.message)); }

  return page({ title: 'Statisztika', backTo: '/', body: [periodCtl, modCtl, body] });
});

// ---------------- Összefüggések ----------------
function insights(from, to) {
  const vars = dailyVariables(from, to);
  const found = findCorrelations(vars);
  const overlap = maxOverlap(vars);
  const byKey = new Map(vars.map((v) => [v.key, v]));
  if (!st.cx || !byKey.has(st.cx)) st.cx = byKey.has('sleepHours') ? 'sleepHours' : vars[0]?.key;
  if (!st.cy || !byKey.has(st.cy)) st.cy = byKey.has('mood') ? 'mood' : vars[1]?.key;
  const vx = byKey.get(st.cx), vy = byKey.get(st.cy);
  const custom = vx && vy ? analyzePair(vx, vy, Number(st.lag), 2) : null;
  const sel = (val, onCh) => h('select', { class: 'input', onchange: (e) => { onCh(e.target.value); rerender(); } }, vars.map((v) => h('option', { value: v.key, selected: v.key === val ? true : null }, v.label)));

  return h('div', null,
    section('Felismert összefüggések',
      overlap < 14 ? card(h('p', null, `Még kevés az adat: legalább 14 közös nap kell egy változópárhoz. ${overlap ? `Jelenleg legfeljebb ${overlap} nap van, kb. ${14 - overlap} nap múlva lesz elég.` : 'Töltsd ki a check-int és használd a modulokat néhány hétig.'}`))
        : found.length ? h('div', { class: 'list' }, found.slice(0, 25).map((c) => h('button', { class: 'row insight', onclick: () => showPair(c.x, c.y, c.lag) },
          h('div', { class: 'grow' }, h('div', null, insightSentence(c)),
            h('div', { class: 'r' }, `r = ${num(c.r, 2)} ${c.r > 0 ? '(pozitív)' : '(negatív)'}`, h('span', { class: 'insight-strength' }, h('i', { style: { width: Math.abs(c.r) * 100 + '%' } })), c.lag ? ' · következő napi hatás' : '')),
          h('span', { class: 'chev-r' }, '›'))))
          : card(empty('Ebben az időszakban nincs legalább közepes erősségű (|r| ≥ 0,3) összefüggés.'))),
    section('Saját összevetés', card(
      vars.length >= 2 ? [
        h('div', { class: 'field-label' }, 'Első változó'), sel(st.cx, (v) => { st.cx = v; }),
        h('div', { class: 'field-label', style: { marginTop: '8px' } }, 'Második változó'), sel(st.cy, (v) => { st.cy = v; }),
        h('div', { style: { marginTop: '8px' } }, segmented([['0', 'Azonos nap'], ['1', 'Következő nap']], st.lag, (v) => { st.lag = v; rerender(); })),
        h('div', { class: 'spacer' }),
        custom && custom.r != null ? [h('p', { style: { fontWeight: 600 } }, `r = ${num(custom.r, 2)} (${custom.n} közös nap)`), pairChart(vx, vy, custom),
          custom.split ? h('p', { class: 'small', style: { marginTop: '8px' } }, insightSentence({ x: vx, y: vy, lag: Number(st.lag), n: custom.n, r: custom.r, split: custom.split })) : null]
          : h('p', { class: 'muted small' }, `Nincs elég változó adat (${custom?.n ?? 0} közös nap).`),
      ] : empty('Még nincs elég adat a változókhoz.'))),
    h('div', { class: 'note-box' }, 'Az összefüggés nem jelent ok-okozati kapcsolatot. Csak azok a párok jelennek meg, ahol legalább 14 közös nap van és |r| ≥ 0,3.'),
  );
}

// ---------------- Check-in ----------------
function checkin(from, to, days) {
  const ci = new Map(state.checkins.map((c) => [c.date, c]));
  const colors = { sleepHours: 'var(--indigo)', sleepQuality: 'var(--teal)', energy: 'var(--orange)', mood: 'var(--green)', stress: 'var(--red)', focus: 'var(--purple)' };
  const metric = (k, label, scale) => {
    const raw = days.map((d) => ci.get(d)?.[k] ?? null);
    const ma = movingAvg(raw, 7);
    const vals = raw.filter((v) => v != null);
    return section(`${label}${vals.length ? ` · átlag ${num(avg(vals), 1)}` : ''}`, card(lineChart({
      days, height: 120, yMin: scale ? 1 : undefined, yMax: scale ? 5 : undefined, yTicks: scale ? 4 : 3,
      series: [{ values: new Map(days.map((d, i) => [d, raw[i]])), color: colors[k], opacity: 0.35, width: 1.5, label: 'napi' },
        { values: new Map(days.map((d, i) => [d, ma[i]])), color: colors[k], dots: false, width: 2.5, label: '7 napos mozgóátlag' }],
    })));
  };
  return h('div', null, metric('sleepHours', 'Alvás (óra)', false), METRICS.map(([k, l]) => metric(k, l, true)),
    section('Alvásritmus', card(sleepRhythmCharts(days))));
}

// ---------------- Szokások ----------------
function habits(from, to, days) {
  const ctx = habitCtx();
  const hs = activeHabits();
  if (!hs.length) return card(empty('Még nincs szokás.'));
  const rows = hs.map((hb) => {
    const start = habitStart(hb, ctx);
    const r = completionRate(hb, (k) => habitStatus(hb, k, ctx).done, from, to, start);
    return { label: `${hb.icon} ${hb.name}`, value: r ?? 0, text: r == null ? '–' : Math.round(r * 100) + '%', color: hb.color };
  });
  const starts = new Map(hs.map((hb) => [hb.id, habitStart(hb, ctx)]));
  const dayVal = (k) => {
    const sched = hs.filter((hb) => k >= starts.get(hb.id) && (hb.frequency !== 'weekdays' || (hb.weekdays || []).includes(weekdayIdx(k))));
    if (!sched.length) return null;
    return sched.filter((hb) => habitStatus(hb, k, ctx).done).length / sched.length;
  };
  return h('div', null,
    section('Teljesítési arány', card(hbars(rows, { max: 1 }))),
    section('Hőtérkép – az összes szokás', card(heatStrip(days, dayVal, { color: 'var(--green)' }), h('p', { class: 'small muted', style: { marginTop: '6px' } }, 'Minél sötétebb, annál több aznapi szokás teljesült.'))));
}

// ---------------- Edzés ----------------
function workout(from, to) {
  const ws = finishedWorkouts().filter((w) => { const k = dayKey(new Date(w.startedAt)); return k >= from && k <= to; });
  const weeks = [];
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
  const inWeek = (w) => ws.filter((x) => { const k = dayKey(new Date(x.startedAt)); return k >= w && k < addDays(w, 7); });
  const label = (w) => w.slice(5).replace('-', '.');
  const prs = ws.flatMap((w) => w.sets.filter((s) => s.isPR).map((s) => ({ s, w }))).sort((a, b) => (a.s.completedAt < b.s.completedAt ? 1 : -1));
  const bm = state.bodyMeasurements.filter((m) => m.date >= from && m.date <= to && m.weightKg != null);
  return h('div', null,
    h('div', { class: 'stat-grid three', style: { marginTop: '12px' } },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(ws.length)), h('div', { class: 'l' }, 'edzés')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, num(sum(ws.map((w) => workoutVolume(w.sets))) / 1000, 1)), h('div', { class: 'l' }, 'volumen (t)')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, num(sum(ws.filter((w) => w.kind === 'run').flatMap((w) => w.sets.map((s) => s.distanceKm || 0))), 1)), h('div', { class: 'l' }, 'futás (km)'))),
    section('Edzések hetente', card(barChart({ bars: weeks.map((w) => ({ label: label(w), parts: [{ value: inWeek(w).filter((x) => x.kind === 'gym').length, color: 'var(--accent)' }, { value: inWeek(w).filter((x) => x.kind === 'run').length, color: 'var(--green)' }] })), height: 130 }))),
    section('Volumen hetente (kg)', card(barChart({ bars: weeks.map((w) => ({ label: label(w), value: sum(inWeek(w).map((x) => workoutVolume(x.sets))), color: 'var(--accent)' })), height: 130, yFormat: (v) => (v >= 1000 ? num(v / 1000, 1) + 'e' : num(v, 0)) }))),
    section('Futás hetente (km)', card(barChart({ bars: weeks.map((w) => ({ label: label(w), value: sum(inWeek(w).filter((x) => x.kind === 'run').flatMap((x) => x.sets.map((s) => s.distanceKm || 0))), color: 'var(--green)' })), height: 120, yFormat: (v) => num(v, 1) }))),
    section('Rekordok idővonalon', prs.length ? h('div', { class: 'list' }, prs.slice(0, 30).map(({ s, w }) => {
      const ex = byId('exercises', s.exerciseId);
      return h('div', { class: 'row' }, h('span', { class: 'pr' }, 'PR'),
        h('div', { class: 'grow' }, h('div', { class: 'title' }, ex?.name || '?'), h('div', { class: 'sub' }, `${fmtSet(s, ex)} · ${s.prTypes.map((p) => PR_LABELS[p]).join(', ')}`)),
        h('span', { class: 'meta' }, fmtDay(dayKey(new Date(w.startedAt)))));
    })) : card(empty('Nincs rekord ebben az időszakban.'))),
    bm.length ? section('Testsúly', card(lineChart({ days: dayRange(from, to), series: [{ values: new Map(bm.map((m) => [m.date, m.weightKg])), color: 'var(--accent)' }] }))) : null,
  );
}

// ---------------- Érzetek ----------------
function feelings(from, to, days) {
  const fs = state.feelings.filter((f) => { const k = dayKey(new Date(f.timestamp)); return k >= from && k <= to; });
  if (!fs.length) return card(empty('Nincs érzet-bejegyzés ebben az időszakban.'));
  const val = new Map(state.emotions.map((e) => [e.id, e]));
  const cnt = new Map();
  fs.forEach((f) => f.emotionIds.forEach((id) => cnt.set(id, (cnt.get(id) || 0) + 1)));
  const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => ({ label: val.get(id)?.name || '?', value: n, text: String(n), color: val.get(id)?.valence === 'positive' ? 'var(--green)' : 'var(--neg)' }));
  const isPos = (f) => { const v = f.emotionIds.map((id) => val.get(id)?.valence); return v.includes('positive') && !v.includes('negative'); };
  const byDay = (k) => fs.filter((f) => dayKey(new Date(f.timestamp)) === k);
  const showDays = days.length > 31 ? null : days;
  const tod = [['Reggel', 5, 11], ['Napközben', 11, 17], ['Este', 17, 22], ['Éjjel', 22, 29]];
  const hr = (f) => { const x = new Date(f.timestamp).getHours(); return x < 5 ? x + 24 : x; };
  const ctxI = new Map();
  fs.forEach((f) => f.contextIds.forEach((c) => { if (!ctxI.has(c)) ctxI.set(c, []); ctxI.get(c).push(f.intensity); }));
  const posN = fs.filter(isPos).length;
  return h('div', null,
    h('div', { class: 'stat-grid three', style: { marginTop: '12px' } },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(fs.length)), h('div', { class: 'l' }, 'bejegyzés')),
      h('div', { class: 'stat' }, h('div', { class: 'v up' }, Math.round((posN / fs.length) * 100) + '%'), h('div', { class: 'l' }, 'pozitív')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, num(avg(fs.map((f) => f.intensity)), 1)), h('div', { class: 'l' }, 'átlagos intenzitás'))),
    section('Leggyakoribb érzelmek', card(hbars(top))),
    showDays ? section('Pozitív és negatív naponta', card(barChart({ bars: showDays.map((k) => { const l = byDay(k); return { label: k.slice(8), parts: [{ value: l.filter(isPos).length, color: 'var(--green)' }, { value: l.filter((f) => !isPos(f)).length, color: 'var(--neg)' }] }; }), height: 130, showValues: false }))) : null,
    section('Napszak szerint', card(hbars(tod.map(([l, a, b]) => { const n = fs.filter((f) => hr(f) >= a && hr(f) < b).length; return { label: l, value: n, text: String(n) }; })))),
    section('A hét napjai szerint', card(hbars(WEEKDAYS_SHORT.map((w, i) => { const n = fs.filter((f) => weekdayIdx(dayKey(new Date(f.timestamp))) === i).length; return { label: w, value: n, text: String(n) }; })))),
    ctxI.size ? section('Átlagos intenzitás helyzetenként', card(hbars([...ctxI].map(([c, l]) => ({ label: byId('contexts', c)?.name || '?', value: avg(l), text: num(avg(l), 1), color: 'var(--purple)' })).sort((a, b) => b.value - a.value), { max: 5 }))) : null,
  );
}

// ---------------- Mentes ----------------
function avoid(from, to) {
  const items = activeAvoidItems();
  if (!items.length) return card(empty('Nincs követett tétel.'));
  const weeks = [];
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
  return h('div', null, items.map((it) => {
    const evs = avoidEventsFor(it.id).filter((e) => { const k = dayKey(new Date(e.timestamp)); return k >= from && k <= to; });
    const since = dayKey(new Date(it.createdAt));
    const f = from < since ? since : from;
    const span = dayRange(f, to);
    const evDays = new Set(evs.map((e) => dayKey(new Date(e.timestamp))));
    const free = span.filter((k) => !evDays.has(k)).length;
    return section(`${it.icon} ${it.name} · mentes napok: ${free}/${span.length} (${span.length ? Math.round((free / span.length) * 100) : 0}%)`,
      card(barChart({ bars: weeks.map((w) => ({ label: w.slice(5).replace('-', '.'), value: evs.filter((e) => { const k = dayKey(new Date(e.timestamp)); return k >= w && k < addDays(w, 7); }).length, color: 'var(--orange)' })), height: 120 })));
  }));
}

// ---------------- Tünetek ----------------
function symptoms(from, to) {
  return symptomWeekly(from, to);
}

// ---------------- Teendők ----------------
function tasks(from, to) {
  const weeks = [];
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
  const done = state.tasks.filter((t) => t.isDone && t.doneAt && dayKey(new Date(t.doneAt)) >= from && dayKey(new Date(t.doneAt)) <= to);
  const perProj = state.projects.map((p) => ({ label: p.name, value: done.filter((t) => t.projectId === p.id).length, color: p.color })).filter((x) => x.value);
  const inbox = done.filter((t) => !t.projectId).length;
  if (inbox) perProj.push({ label: 'Beérkezettek', value: inbox, color: 'var(--text3)' });
  return h('div', null,
    section(`Elvégzett teendők hetente · összesen ${done.length}`, card(tasksPerWeekChart(weeks))),
    perProj.length ? section('Projektenként', card(hbars(perProj.map((p) => ({ ...p, text: String(p.value) }))))) : null);
}
