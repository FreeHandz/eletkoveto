import { state, mutate, mk, touch, byId } from '../store.js';
import { h, todayKey, addDays, parseDay, WEEKDAYS_SHORT, num, hmToMin, minToHm, haptic, parseNum, dayRange } from '../util.js';
import { route, rerender, page, iconBtn, go, section, card, empty, segmented, pressable, promptDialog, confirmDialog, toast, field, stepper } from '../ui.js';
import { habitCtx, habitInfo, habitsForDay, activeHabits, toggleHabit, setHabitValue } from '../data.js';
import { completionRate, sleepSchedule } from '../calc.js';
import { monthCalendar, monthTitle, shiftMonth, lineChart, lastNDays } from '../charts.js';

export const COLORS = ['#007aff', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#30b0c7', '#ff2d55', '#5856d6', '#a2845e', '#8e8e93'];
const ICONS = ['✅', '🧘', '💧', '🏃', '🏋️', '📖', '🎹', '🎧', '🛌', '🥗', '🍎', '💊', '🚶', '🧠', '✍️', '🌅', '🌙', '🦷', '🧹', '📵', '☕', '🚭', '🎸', '🗣️', '💻', '🌿', '❤️', '⏰'];
const TOD = [['morning', 'Reggel'], ['day', 'Napközben'], ['evening', 'Este']];
const KIND = [['bool', 'Igen/nem'], ['counter', 'Számláló'], ['amount', 'Mennyiség']];
const FREQ = [['daily', 'Minden nap'], ['weekdays', 'Napokon'], ['timesPerWeek', 'Heti X']];
const AUTO = [['none', 'Nincs (kézi)'], ['workout', 'Konditermi edzés'], ['run', 'Futás'], ['anyWorkout', 'Bármilyen edzés'], ['sleepSchedule', 'Rendszeres alvás']];

const local = (renderFn) => { const box = h('div'); const r = () => box.replaceChildren(renderFn(r)); r(); return box; };

// ================= Sor és csoportok (a Ma képernyő is ezt használja) =================
export function habitGroups(habits, key, ctx) {
  return TOD.map(([tod, label]) => {
    const list = habits.filter((x) => (x.timeOfDay || 'day') === tod);
    if (!list.length) return null;
    return h('div', { class: 'habit-group' },
      h('div', { class: 'sheet-label', style: { margin: '10px 4px 6px' } }, label),
      h('div', { class: 'list' }, list.map((hb) => habitRow(hb, key, ctx))));
  });
}

export function habitRow(habit, key, ctx) {
  const info = habitInfo(habit, key, ctx);
  const isToday = key === todayKey();
  const now = new Date();
  const reminderDue = isToday && habit.reminderTime && !info.done && now.getHours() * 60 + now.getMinutes() >= hmToMin(habit.reminderTime);
  const sub = [];
  if (info.streak.current > 0) sub.push(`🔥 ${info.streak.current} ${info.streak.unit}`);
  if (habit.kind !== 'bool') sub.push(`${num(info.value, 1)} / ${num(info.target, 1)} ${habit.unit || ''}`.trim());
  if (info.isAuto) sub.push('automatikus');
  if (isToday && info.missedYesterday && !info.done) sub.push('tegnap kimaradt – ma ne hagyd ki!');
  if (reminderDue) sub.push(`⏰ ${habit.reminderTime}`);

  const row = h('div', { class: 'row tap habit-row' + (info.done ? ' done' : '') + (isToday && info.missedYesterday && !info.done ? ' missed' : ''), role: 'button', tabindex: '0', 'aria-label': `${habit.name}, ${info.done ? 'teljesítve' : 'nincs teljesítve'}` },
    h('span', { class: 'hico', 'aria-hidden': 'true' }, habit.icon || '✅'),
    h('div', { class: 'grow' },
      h('div', { class: 'title' }, habit.name),
      sub.length ? h('div', { class: 'sub' }, sub.join(' · ')) : null,
      habit.kind !== 'bool' ? h('div', { class: 'progress-mini' }, h('div', { style: { width: Math.min(100, (info.value / info.target) * 100) + '%', background: habit.color } })) : null),
    h('span', { class: 'check', style: info.done ? { background: habit.color } : { borderColor: habit.color + '88' } }, info.done ? '✓' : habit.kind !== 'bool' && info.value ? '+' : ''),
    h('button', { class: 'icon-btn', 'aria-label': habit.name + ' részletei', style: { width: '32px', color: 'var(--text3)' }, onclick: (e) => { e.stopPropagation(); go('/habits/' + habit.id); } }, '›'),
  );
  return pressable(row, {
    onTap: () => { const done = toggleHabit(habit, key); haptic(done ? 15 : 8); },
    onLong: async () => {
      if (habit.kind === 'bool') { go('/habits/' + habit.id); return; }
      const v = await promptDialog(`${habit.name} (${habit.unit || 'db'})`, { value: String(info.value || '') });
      if (v != null && parseNum(v) != null) setHabitValue(habit, key, parseNum(v));
    },
  });
}

// ================= Lista =================
let selDay = null;
let reorder = false;
let showArchived = false;

route('/habits', () => {
  const t = todayKey();
  if (!selDay || selDay > t || selDay < addDays(t, -6)) selDay = t;
  const ctx = habitCtx();
  const habits = habitsForDay(selDay);
  const all = activeHabits();
  const archived = state.habits.filter((x) => x.isArchived);

  const strip = h('div', { class: 'day-strip' }, dayRange(addDays(t, -6), t).map((k) => h('button', {
    class: k === selDay ? 'on' : '', onclick: () => { selDay = k; rerender(); },
    'aria-label': k,
  }, WEEKDAYS_SHORT[(parseDay(k).getDay() + 6) % 7], h('b', null, String(parseDay(k).getDate())))));

  let list;
  if (reorder) {
    list = h('div', { class: 'list' }, all.map((hb, i) => h('div', { class: 'row' },
      h('span', { class: 'hico' }, hb.icon), h('span', { class: 'grow' }, hb.name),
      h('button', { class: 'icon-btn', 'aria-label': 'Feljebb', disabled: i === 0, onclick: () => move(all, i, -1) }, '▲'),
      h('button', { class: 'icon-btn', 'aria-label': 'Lejjebb', disabled: i === all.length - 1, onclick: () => move(all, i, 1) }, '▼'))));
  } else {
    list = habits.length ? habitGroups(habits, selDay, ctx)
      : card(empty(all.length ? 'Erre a napra nincs ütemezett szokás.' : 'Még nincs szokás. Koppints a + gombra.'));
  }

  return page({
    title: 'Szokások', large: true,
    actions: [
      all.length > 1 ? h('button', { class: 'link', onclick: () => { reorder = !reorder; rerender(); } }, reorder ? 'Kész' : 'Sorrend') : null,
      iconBtn('＋', 'Új szokás', () => go('/habits/edit/new')),
    ],
    body: [
      reorder ? null : strip,
      selDay !== t && !reorder ? h('p', { class: 'small muted center' }, 'Visszamenőleges pipálás: ' + selDay.replace(/-/g, '.') + '.') : null,
      list,
      archived.length ? section(null,
        h('button', { class: 'collapse-head', onclick: () => { showArchived = !showArchived; rerender(); } }, showArchived ? '▾' : '▸', `Archivált (${archived.length})`),
        showArchived ? h('div', { class: 'list' }, archived.map((hb) => h('button', { class: 'row', onclick: () => go('/habits/' + hb.id) }, h('span', { class: 'hico' }, hb.icon), h('span', { class: 'grow muted' }, hb.name), h('span', { class: 'chev-r' }, '›')))) : null) : null,
    ],
  });
});

function move(list, i, d) {
  mutate(() => {
    const a = list[i], b = list[i + d];
    const t = a.sortOrder; a.sortOrder = b.sortOrder; b.sortOrder = t;
    if (a.sortOrder === b.sortOrder) { list.forEach((x, j) => { x.sortOrder = j; }); a.sortOrder = i + d; b.sortOrder = i; }
    touch(a); touch(b);
  });
}

// ================= Részletek =================
let calMonth = null;

route('/habits/:id', ({ id }) => {
  const hb = byId('habits', id);
  if (!hb) return page({ title: 'Szokás', backTo: '/habits', body: empty('Nem található.') });
  const ctx = habitCtx();
  const info = habitInfo(hb, todayKey(), ctx);
  const t = todayKey();
  if (!calMonth || calMonth.id !== id) calMonth = { id, m: t.slice(0, 7) };
  const rateW = completionRate(hb, info.isDone, addDays(t, -6), t, info.start);
  const rateM = completionRate(hb, info.isDone, addDays(t, -29), t, info.start);
  const pct = (r) => (r == null ? '–' : Math.round(r * 100) + '%');

  const cal = local((rr) => h('div', null,
    h('div', { class: 'cal-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Előző hónap', onclick: () => { calMonth.m = shiftMonth(calMonth.m, -1); rr(); } }, '‹'),
      h('b', null, monthTitle(calMonth.m)),
      h('button', { class: 'icon-btn', 'aria-label': 'Következő hónap', onclick: () => { calMonth.m = shiftMonth(calMonth.m, 1); rr(); } }, '›')),
    monthCalendar(calMonth.m, (k) => {
      if (k < info.start) return { off: true };
      const sched = hb.frequency !== 'weekdays' || (hb.weekdays || []).includes((parseDay(k).getDay() + 6) % 7);
      if (!sched) return { off: true };
      return { level: info.isDone(k) ? 1 : null };
    }, { color: hb.color, onDay: (k) => { if (k >= addDays(t, -6) && k <= t) { toggleHabit(hb, k); } else toast('Csak az elmúlt 7 nap pipálható.'); } })));

  const freqText = hb.frequency === 'weekdays' ? (hb.weekdays || []).map((d) => WEEKDAYS_SHORT[d]).join(', ')
    : hb.frequency === 'timesPerWeek' ? `hetente ${hb.timesPerWeek}×` : 'minden nap';

  return page({
    title: hb.name, backTo: '/habits',
    actions: [h('button', { class: 'link', onclick: () => go('/habits/edit/' + hb.id) }, 'Szerkesztés')],
    body: [
      h('div', { class: 'center', style: { fontSize: '2.4rem' } }, hb.icon),
      h('p', { class: 'center muted small' }, [freqText, hb.kind !== 'bool' ? `cél: ${num(hb.target)} ${hb.unit || ''}` : null, AUTO.find((a) => a[0] === hb.autoSource)?.[0] !== 'none' ? 'automatikus: ' + AUTO.find((a) => a[0] === hb.autoSource)[1].toLowerCase() : null].filter(Boolean).join(' · ')),
      h('div', { class: 'stat-grid', style: { marginTop: '12px' } },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `🔥 ${info.streak.current}`), h('div', { class: 'l' }, `aktuális sorozat (${info.streak.unit})`)),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `${info.streak.longest}`), h('div', { class: 'l' }, `leghosszabb sorozat (${info.streak.unit})`)),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, pct(rateW)), h('div', { class: 'l' }, 'teljesítés az elmúlt 7 napban')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, pct(rateM)), h('div', { class: 'l' }, 'teljesítés az elmúlt 30 napban'))),
      section('Naptár', card(cal), h('p', { class: 'small muted', style: { margin: '6px 4px' } }, 'Az elmúlt 7 nap egy koppintással pipálható vagy visszavonható.')),
      hb.autoSource === 'sleepSchedule' ? section('Alvásritmus (30 nap)', card(sleepRhythmCharts(lastNDays(30)))) : null,
      section(null,
        h('button', { class: 'btn block secondary', onclick: () => { mutate(() => { touch(hb).isArchived = !hb.isArchived; }); toast(hb.isArchived ? 'Archiválva – az előzmények megmaradnak.' : 'Visszaállítva.'); } }, hb.isArchived ? 'Visszaállítás' : 'Archiválás'),
        h('button', { class: 'btn block ghost-danger', onclick: async () => {
          if (await confirmDialog(`Biztosan törlöd a(z) „${hb.name}” szokást az összes előzményével együtt? Ez nem vonható vissza.`)) {
            mutate((s) => { s.habits = s.habits.filter((x) => x.id !== hb.id); s.habitLogs = s.habitLogs.filter((l) => l.habitId !== hb.id); });
            go('/habits', { replace: true });
          }
        } }, 'Törlés')),
    ],
  });
});

// Lefekvés és ébredés napról napra a célsávval (a Statisztika is használja)
export function sleepRhythmCharts(days) {
  const st = state.settings;
  const tol = st.sleepToleranceMinutes;
  const ci = new Map(state.checkins.map((c) => [c.date, c]));
  // Lefekvés: 18:00-tól számított perc, hogy az éjfél ne törje meg a vonalat
  const bedVal = (hm) => (hm ? ((hmToMin(hm) - 1080 + 1440) % 1440) : null);
  const bed = new Map(), wake = new Map();
  let ok = 0, n = 0;
  for (const k of days) {
    const c = ci.get(k);
    if (!c) continue;
    if (c.bedTime) bed.set(k, bedVal(c.bedTime));
    if (c.wakeTime) wake.set(k, hmToMin(c.wakeTime));
    const s = sleepSchedule(c.bedTime, c.wakeTime, st.targetBedTime, st.targetWakeTime, tol);
    if (s) { n++; if (s.ok) ok++; }
  }
  const tb = bedVal(st.targetBedTime), tw = hmToMin(st.targetWakeTime);
  return h('div', null,
    h('div', { class: 'small muted' }, `Lefekvés (cél ${st.targetBedTime} ±${tol} perc)`),
    lineChart({ days, series: [{ values: bed, color: 'var(--indigo)' }], band: { from: tb - tol, to: tb + tol }, yFormat: (v) => minToHm(v + 1080), invertY: true, height: 140 }),
    h('div', { class: 'small muted', style: { marginTop: '10px' } }, `Ébredés (cél ${st.targetWakeTime} ±${tol} perc)`),
    lineChart({ days, series: [{ values: wake, color: 'var(--orange)' }], band: { from: tw - tol, to: tw + tol }, yFormat: (v) => minToHm(v), invertY: true, height: 140 }),
    h('p', { class: 'small', style: { marginTop: '8px' } }, n ? `Célon belül: ${ok} / ${n} nap (${Math.round((ok / n) * 100)}%)` : 'Még nincs lefekvési és ébredési adat. A check-inben töltheted ki.'),
  );
}

// ================= Szerkesztés =================
route('/habits/edit/:id', ({ id }) => {
  const existing = id === 'new' ? null : byId('habits', id);
  const d = existing ? JSON.parse(JSON.stringify(existing)) : {
    name: '', icon: '✅', color: COLORS[0], kind: 'bool', target: 1, unit: '', frequency: 'daily', weekdays: [0, 1, 2, 3, 4],
    timesPerWeek: 3, timeOfDay: 'day', reminderTime: null, autoSource: 'none', isArchived: false,
  };
  const st = state.settings;
  const sleepDraft = { targetBedTime: st.targetBedTime, targetWakeTime: st.targetWakeTime, sleepToleranceMinutes: st.sleepToleranceMinutes };

  const form = local((rr) => h('div', null,
    field('Név', h('input', { class: 'input', id: 'hb-name', value: d.name, placeholder: 'pl. Meditáció', oninput: (e) => { d.name = e.target.value; } })),
    field('Ikon', h('div', { class: 'icon-pick' }, ICONS.map((ic) => h('button', { class: d.icon === ic ? 'on' : '', 'aria-label': 'Ikon ' + ic, onclick: () => { d.icon = ic; rr(); } }, ic)))),
    field('Szín', h('div', { class: 'color-pick' }, COLORS.map((c) => h('button', { class: d.color === c ? 'on' : '', style: { background: c }, 'aria-label': 'Szín ' + c, onclick: () => { d.color = c; rr(); } })))),
    field('Típus', segmented(KIND, d.kind, (v) => { d.kind = v; if (v === 'counter' && d.target < 2) { d.target = 8; d.unit = 'pohár'; } if (v === 'amount' && d.target < 2) { d.target = 8000; d.unit = 'lépés'; } rr(); })),
    d.kind !== 'bool' ? h('div', { class: 'flex' },
      field('Célérték', h('input', { class: 'input', inputmode: 'decimal', value: String(d.target).replace('.', ','), oninput: (e) => { d.target = parseNum(e.target.value) || 1; } })),
      field('Egység', h('input', { class: 'input', value: d.unit || '', placeholder: d.kind === 'counter' ? 'pohár' : 'lépés', oninput: (e) => { d.unit = e.target.value; } }))) : null,
    field('Gyakoriság', segmented(FREQ, d.frequency, (v) => { d.frequency = v; rr(); })),
    d.frequency === 'weekdays' ? h('div', { class: 'weekday-pick', style: { marginBottom: '12px' } }, WEEKDAYS_SHORT.map((w, i) => h('button', {
      class: d.weekdays.includes(i) ? 'on' : '', onclick: () => { d.weekdays = d.weekdays.includes(i) ? d.weekdays.filter((x) => x !== i) : [...d.weekdays, i].sort(); rr(); },
    }, w))) : null,
    d.frequency === 'timesPerWeek' ? h('div', { class: 'form-row', style: { borderRadius: '10px', marginBottom: '12px' } }, h('span', { class: 'lbl' }, 'Alkalom hetente'), stepper(d.timesPerWeek, { min: 1, max: 7, onChange: (v) => { d.timesPerWeek = v; rr(); } })) : null,
    field('Napszak', segmented(TOD, d.timeOfDay, (v) => { d.timeOfDay = v; rr(); })),
    field('Emlékeztető időpont (opcionális)', h('div', { class: 'flex' },
      h('input', { class: 'input', type: 'time', value: d.reminderTime || '', onchange: (e) => { d.reminderTime = e.target.value || null; } }),
      d.reminderTime ? h('button', { class: 'link', onclick: () => { d.reminderTime = null; rr(); } }, 'Törlés') : null),
    'Az időpont után a szokás kiemelve jelenik meg, ha még nincs kész.'),
    field('Automatikus pipálás', h('select', { class: 'input', onchange: (e) => { d.autoSource = e.target.value; if (d.autoSource !== 'none') d.kind = 'bool'; rr(); } },
      AUTO.map(([v, l]) => h('option', { value: v, selected: d.autoSource === v ? true : null }, l))),
    d.autoSource === 'none' ? null : d.autoSource === 'sleepSchedule'
      ? 'Akkor pipálódik, ha a check-inben megadott lefekvés és ébredés is a tűrésen belül van.'
      : 'Akkor pipálódik, ha aznap befejezel egy ilyen edzést. Kézzel is felülírható.'),
    d.autoSource === 'sleepSchedule' ? h('div', { class: 'list', style: { marginBottom: '12px' } },
      h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Célzott lefekvés'), h('input', { type: 'time', value: sleepDraft.targetBedTime, onchange: (e) => { sleepDraft.targetBedTime = e.target.value; } })),
      h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Célzott ébredés'), h('input', { type: 'time', value: sleepDraft.targetWakeTime, onchange: (e) => { sleepDraft.targetWakeTime = e.target.value; } })),
      h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Tűrés (perc)'), stepper(sleepDraft.sleepToleranceMinutes, { step: 5, min: 5, max: 120, onChange: (v) => { sleepDraft.sleepToleranceMinutes = v; rr(); } }))) : null,
  ));

  const saveFn = () => {
    if (!d.name.trim()) { toast('Adj nevet a szokásnak.'); document.getElementById('hb-name')?.focus(); return; }
    if (d.frequency === 'weekdays' && !d.weekdays.length) { toast('Válassz legalább egy napot.'); return; }
    if (d.kind === 'bool') d.target = 1;
    mutate((s) => {
      if (d.autoSource === 'sleepSchedule') Object.assign(s.settings, sleepDraft);
      if (existing) Object.assign(touch(existing), d);
      else s.habits.push(mk({ ...d, name: d.name.trim(), sortOrder: s.habits.length ? Math.max(...s.habits.map((x) => x.sortOrder)) + 1 : 0 }));
    });
    go(existing ? '/habits/' + existing.id : '/habits', { replace: true });
  };

  return page({
    title: existing ? 'Szokás szerkesztése' : 'Új szokás', backTo: existing ? '/habits/' + existing.id : '/habits',
    actions: [h('button', { class: 'link', style: { fontWeight: 600 }, onclick: saveFn }, 'Mentés')],
    body: [form, h('button', { class: 'btn block primary', onclick: saveFn }, 'Mentés')],
  });
});
