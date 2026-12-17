// Lekérdezések és műveletek az állapoton (a nézetek ezt használják).
import { state, mutate, mk, touch, byId, runExercise } from './store.js';
import { dayKey, todayKey, addDays, nowIso, hmToMin } from './util.js';
import * as C from './calc.js';

// ================= Check-in =================
export const checkinFor = (key) => state.checkins.find((c) => c.date === key);

// Egy naphoz egy check-in: ha van, azt frissíti (az egyediséget a kód biztosítja)
export function saveCheckin(key, data) {
  return mutate((s) => {
    let c = s.checkins.find((x) => x.date === key);
    if (c) Object.assign(touch(c), data);
    else { c = mk({ date: key, sleepSource: 'manual', ...data }); s.checkins.push(c); }
    return c;
  });
}

// ================= Szokások =================
const logIndex = () => {
  const m = new Map();
  for (const l of state.habitLogs) m.set(l.habitId + '|' + l.date, l);
  return m;
};
const logsMap = logIndex;
export const bumpVersion = () => {};

export function workoutKindsOn(key) {
  const set = new Set();
  for (const w of state.workouts) if (w.isFinished && dayKey(new Date(w.startedAt)) === key) set.add(w.kind);
  return set;
}

export function habitCtx() {
  const m = logsMap();
  const kindsCache = new Map();
  const checkins = new Map(state.checkins.map((c) => [c.date, c]));
  return {
    log: (id, k) => m.get(id + '|' + k),
    workoutKinds: (k) => { if (!kindsCache.has(k)) kindsCache.set(k, workoutKindsOn(k)); return kindsCache.get(k); },
    checkin: (k) => checkins.get(k),
    settings: state.settings,
  };
}

export function habitStart(habit, ctx) {
  let first = null;
  for (const l of state.habitLogs) if (l.habitId === habit.id && (!first || l.date < first)) first = l.date;
  let s = C.habitStart(habit, first);
  if (habit.autoSource && habit.autoSource !== 'none') {
    // automatikus szokásnál a már meglévő edzés- és alvásadat is számít
    s = earliestAutoData(habit, s);
  }
  return s;
}
function earliestAutoData(habit, fallback) {
  let e = fallback;
  if (habit.autoSource === 'sleepSchedule') for (const c of state.checkins) { if (c.date < e) e = c.date; }
  else for (const w of state.workouts) { const k = dayKey(new Date(w.startedAt)); if (w.isFinished && k < e) e = k; }
  return e;
}

export function habitInfo(habit, key = todayKey(), ctx = habitCtx()) {
  const st = C.habitStatus(habit, key, ctx);
  const start = habitStart(habit, ctx);
  const isDone = (k) => C.habitStatus(habit, k, ctx).done;
  const today = todayKey();
  return {
    ...st,
    start,
    isDone,
    streak: C.streaks(habit, isDone, start, today),
    missedYesterday: C.missedYesterday(habit, isDone, today, start),
  };
}

export const activeHabits = () => state.habits.filter((h) => !h.isArchived).sort((a, b) => a.sortOrder - b.sortOrder);
export const habitsForDay = (key) => activeHabits().filter((h) => C.isScheduled(h, key));

// Érték beállítása egy napra. Automatikus szokásnál ez kézi felülírás.
export function setHabitValue(habit, key, value) {
  mutate((s) => {
    let l = s.habitLogs.find((x) => x.habitId === habit.id && x.date === key);
    const isAuto = habit.autoSource && habit.autoSource !== 'none';
    if (!l) { l = mk({ habitId: habit.id, date: key, value: 0, isAuto: false, isManualOverride: false }); s.habitLogs.push(l); }
    touch(l);
    l.value = Math.max(0, value);
    l.isManualOverride = !!isAuto;
    if (!isAuto && l.value === 0) s.habitLogs.splice(s.habitLogs.indexOf(l), 1);
  });
  bumpVersion();
}
export function toggleHabit(habit, key) {
  const st = C.habitStatus(habit, key, habitCtx());
  if (habit.kind === 'bool') setHabitValue(habit, key, st.done ? 0 : 1);
  else setHabitValue(habit, key, st.value + 1);
  return !st.done;
}

// ================= Edzés =================
export const activeWorkout = () => (state.ui.activeWorkoutId ? byId('workouts', state.ui.activeWorkoutId) : null);
export const finishedWorkouts = () => state.workouts.filter((w) => w.isFinished).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

// Egy gyakorlat összes korábbi sorozata (befejezett edzésekből, adott időpont előtt)
export function priorSets(exerciseId, beforeIso, excludeWorkoutId) {
  const out = [];
  for (const w of state.workouts) {
    if (w.id === excludeWorkoutId) continue;
    for (const s of w.sets) if (s.exerciseId === exerciseId && s.completedAt < beforeIso) out.push(s);
  }
  return out;
}
// Előző alkalom sorozatai egy gyakorlatnál
export function lastSessionSets(exerciseId, excludeWorkoutId) {
  const ws = finishedWorkouts().filter((w) => w.id !== excludeWorkoutId && w.sets.some((s) => s.exerciseId === exerciseId));
  if (!ws.length) return [];
  return ws[0].sets.filter((s) => s.exerciseId === exerciseId).sort((a, b) => a.order - b.order);
}

export function exerciseHistory(exerciseId) {
  // alkalmankénti összesítés: legnagyobb súly, becsült 1RM, volumen
  return finishedWorkouts().slice().reverse().map((w) => {
    const sets = w.sets.filter((s) => s.exerciseId === exerciseId);
    if (!sets.length) return null;
    return {
      date: dayKey(new Date(w.startedAt)),
      maxWeight: Math.max(...sets.map((s) => s.weightKg || 0)),
      e1rm: Math.max(...sets.map((s) => C.epley(s.weightKg, s.reps))),
      volume: C.workoutVolume(sets),
      maxReps: Math.max(...sets.map((s) => s.reps || 0)),
      maxDuration: Math.max(...sets.map((s) => s.durationSeconds || 0)),
    };
  }).filter(Boolean);
}

export function startWorkout(templateId = null) {
  return mutate((s) => {
    const w = mk({ kind: 'gym', startedAt: nowIso(), endedAt: null, note: '', rating: null, isFinished: false, templateId, sets: [], plan: [] });
    if (templateId) {
      const t = s.templates.find((x) => x.id === templateId);
      w.plan = (t?.items || []).slice().sort((a, b) => a.order - b.order).map((it) => ({ exerciseId: it.exerciseId, targetSets: it.targetSets, targetRepsMin: it.targetRepsMin, targetRepsMax: it.targetRepsMax }));
    }
    s.workouts.push(w);
    s.ui.activeWorkoutId = w.id;
    return w;
  });
}

export function addSet(workout, exerciseId, values) {
  const ex = byId('exercises', exerciseId);
  const completedAt = nowIso();
  const prior = priorSets(exerciseId, completedAt, workout.id).concat(workout.sets.filter((s) => s.exerciseId === exerciseId));
  const set = mk({ exerciseId, order: workout.sets.length, weightKg: null, reps: null, durationSeconds: null, distanceKm: null, completedAt, ...values });
  const prs = C.detectPRs(set, prior, ex.measureType);
  set.isPR = prs.length > 0;
  set.prTypes = prs;
  mutate(() => { workout.sets.push(set); touch(workout); });
  return set;
}

export function deleteSet(workout, setId) {
  mutate(() => { workout.sets = workout.sets.filter((s) => s.id !== setId); touch(workout); });
}

export function finishWorkout(workout, { note, rating }) {
  mutate((s) => {
    Object.assign(touch(workout), { endedAt: nowIso(), isFinished: true, note, rating });
    if (s.ui.activeWorkoutId === workout.id) s.ui.activeWorkoutId = null;
    s.ui.rest = null;
  });
  bumpVersion();
}

export function discardWorkout(workout) {
  mutate((s) => {
    s.workouts = s.workouts.filter((w) => w.id !== workout.id);
    if (s.ui.activeWorkoutId === workout.id) s.ui.activeWorkoutId = null;
    s.ui.rest = null;
  });
  bumpVersion();
}

export function deleteWorkout(id) {
  mutate((s) => { s.workouts = s.workouts.filter((w) => w.id !== id); });
  bumpVersion();
}

export function saveRun({ startedAt, distanceKm, durationSeconds, note }) {
  const ex = runExercise();
  mutate((s) => {
    const w = mk({ kind: 'run', startedAt, endedAt: new Date(new Date(startedAt).getTime() + durationSeconds * 1000).toISOString(), note, rating: null, isFinished: true, templateId: null, sets: [], plan: [] });
    const prior = priorSets(ex.id, startedAt, null);
    const set = mk({ exerciseId: ex.id, order: 0, distanceKm, durationSeconds, completedAt: startedAt, weightKg: null, reps: null });
    set.prTypes = C.detectPRs(set, prior, 'distanceTime');
    set.isPR = set.prTypes.length > 0;
    w.sets.push(set);
    s.workouts.push(w);
  });
  bumpVersion();
}

// ================= Teendők =================
const PRIO = { high: 0, medium: 1, low: 2 };
export const taskSort = (a, b) => (PRIO[a.priority] - PRIO[b.priority]) || ((a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : 0) || a.sortOrder - b.sortOrder;

export const tasksDueToday = () => {
  const t = todayKey();
  return state.tasks.filter((x) => !x.isDone && x.dueDate && x.dueDate <= t).sort(taskSort);
};

export function setTaskDone(task, done) {
  mutate((s) => {
    touch(task);
    task.isDone = done;
    task.doneAt = done ? nowIso() : null;
    // Ismétlődő teendő: a kész mellé létrejön a következő példány
    if (done && task.recurrence && task.recurrence !== 'none' && !task.nextCreated) {
      const base = task.dueDate || todayKey();
      const next = task.recurrence === 'daily' ? addDays(base, 1)
        : task.recurrence === 'weekly' ? addDays(base, 7)
          : addMonth(base);
      s.tasks.push(mk({
        title: task.title, note: task.note, projectId: task.projectId, dueDate: next,
        reminderAt: null, priority: task.priority, recurrence: task.recurrence, isDone: false, doneAt: null,
        sortOrder: task.sortOrder, subtasks: task.subtasks.map((st) => ({ ...st, isDone: false })),
      }));
      task.nextCreated = true;
    }
  });
}
function addMonth(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m, 1);
  const last = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
  dt.setDate(Math.min(d, last));
  return dayKey(dt);
}

export function projectProgress(projectId) {
  const ts = state.tasks.filter((t) => t.projectId === projectId);
  if (!ts.length) return { done: 0, total: 0, ratio: 0 };
  const done = ts.filter((t) => t.isDone).length;
  return { done, total: ts.length, ratio: done / ts.length };
}

// ================= Érzetek =================
export const sortedByUsage = (list) => state[list].slice().sort((a, b) => (b.usageCount - a.usageCount) || a.name.localeCompare(b.name, 'hu'));

export function saveFeeling(entry, data) {
  mutate((s) => {
    const bumpAll = (ids, list, d) => ids.forEach((id) => { const x = s[list].find((y) => y.id === id); if (x) x.usageCount = Math.max(0, x.usageCount + d); });
    if (entry) {
      bumpAll(entry.emotionIds, 'emotions', -1); bumpAll(entry.sensationIds, 'sensations', -1); bumpAll(entry.contextIds, 'contexts', -1);
      Object.assign(touch(entry), data);
    } else {
      entry = mk(data);
      s.feelings.push(entry);
    }
    bumpAll(entry.emotionIds, 'emotions', 1); bumpAll(entry.sensationIds, 'sensations', 1); bumpAll(entry.contextIds, 'contexts', 1);
  });
}
export function deleteFeeling(entry) {
  mutate((s) => {
    for (const [ids, list] of [[entry.emotionIds, 'emotions'], [entry.sensationIds, 'sensations'], [entry.contextIds, 'contexts']]) {
      ids.forEach((id) => { const x = s[list].find((y) => y.id === id); if (x) x.usageCount = Math.max(0, x.usageCount - 1); });
    }
    s.feelings = s.feelings.filter((f) => f.id !== entry.id);
  });
}

// ================= Mentes =================
export const activeAvoidItems = () => state.avoidItems.filter((a) => a.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
export const avoidEventsFor = (itemId) => state.avoidEvents.filter((e) => e.itemId === itemId).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
export function logAvoid(item, data = {}) {
  return mutate((s) => {
    const e = mk({ itemId: item.id, timestamp: nowIso(), amount: null, note: '', contextIds: [], ...data });
    s.avoidEvents.push(e);
    return e;
  });
}

// ================= Tünetek / figyelt események =================
export const activeSymptoms = () => state.symptoms.filter((x) => x.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
export const symptomEventsFor = (id) => state.symptomEvents.filter((e) => e.symptomId === id).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
export function saveSymptomEvent(ev, sym, d) {
  return mutate((s) => {
    const old = new Set(ev?.contextIds || []);
    for (const c of s.contexts) { const was = old.has(c.id), now = d.contextIds.includes(c.id); if (was !== now) c.usageCount = Math.max(0, c.usageCount + (now ? 1 : -1)); }
    if (ev) { Object.assign(touch(ev), d); return ev; }
    const e = mk({ symptomId: sym.id, ...d });
    s.symptomEvents.push(e);
    return e;
  });
}
export function deleteSymptomEvent(ev) {
  mutate((s) => {
    for (const c of s.contexts) if ((ev.contextIds || []).includes(c.id)) c.usageCount = Math.max(0, c.usageCount - 1);
    s.symptomEvents = s.symptomEvents.filter((x) => x.id !== ev.id);
  });
}

// ================= Napi változók a statisztikához =================
export function dailyVariables(from, to) {
  const vars = [];
  const add = (key, label, type, group, unit = '') => { const v = { key, label, type, group, unit, values: new Map() }; vars.push(v); return v; };
  const inRange = (k) => k >= from && k <= to;

  const sleep = add('sleepHours', 'alvás', 'num', 'sleep', 'óra');
  const quality = add('sleepQuality', 'alvásminőség', 'num', 'q');
  const energy = add('energy', 'energia', 'num', 'energy');
  const mood = add('mood', 'hangulat', 'num', 'mood');
  const stress = add('stress', 'stressz', 'num', 'stress');
  const focus = add('focus', 'fókusz', 'num', 'focus');
  const bedDev = add('bedDev', 'lefekvés eltérése a céltól', 'num', 'rhythm', 'perc');
  const wakeDev = add('wakeDev', 'ébredés eltérése a céltól', 'num', 'rhythm', 'perc');
  const onTarget = add('sleepOnTarget', 'rendszeres alvás (célon belül)', 'bool', 'rhythm');
  const st = state.settings;
  for (const c of state.checkins) {
    if (!inRange(c.date)) continue;
    if (c.sleepHours != null) sleep.values.set(c.date, c.sleepHours);
    for (const [v, f] of [[quality, 'sleepQuality'], [energy, 'energy'], [mood, 'mood'], [stress, 'stress'], [focus, 'focus']]) if (c[f] != null) v.values.set(c.date, c[f]);
    const sch = C.sleepSchedule(c.bedTime, c.wakeTime, st.targetBedTime, st.targetWakeTime, st.sleepToleranceMinutes);
    if (sch) { bedDev.values.set(c.date, Math.abs(sch.bedDev)); wakeDev.values.set(c.date, Math.abs(sch.wakeDev)); onTarget.values.set(c.date, sch.ok ? 1 : 0); }
  }

  // Napok, amelyekről van bármilyen adat (ezeken számít a 0 / nem)
  const firstData = earliestDataDay();
  const days = [];
  for (let k = from < firstData ? firstData : from; k <= to; k = addDays(k, 1)) days.push(k);

  const ctx = habitCtx();
  for (const hb of activeHabits()) {
    const src = hb.autoSource || 'none';
    const grp = src === 'sleepSchedule' ? 'rhythm' : src !== 'none' ? 'workout' : 'habit:' + hb.id;
    const v = add('habit:' + hb.id, hb.name, 'bool', grp);
    const start = habitStart(hb, ctx);
    for (const k of days) if (k >= start && C.isScheduled(hb, k)) v.values.set(k, C.habitStatus(hb, k, ctx).done ? 1 : 0);
  }

  const trained = add('trained', 'edzés vagy futás', 'bool', 'workout');
  const volume = add('volume', 'napi edzésvolumen', 'num', 'workout', 'kg');
  const volByDay = new Map();
  for (const w of state.workouts) if (w.isFinished) {
    const k = dayKey(new Date(w.startedAt));
    volByDay.set(k, (volByDay.get(k) || 0) + C.workoutVolume(w.sets));
  }
  for (const k of days) { trained.values.set(k, volByDay.has(k) ? 1 : 0); volume.values.set(k, volByDay.get(k) || 0); }

  const pos = add('posFeelings', 'pozitív érzet-bejegyzések', 'num', 'feel');
  const neg = add('negFeelings', 'negatív érzet-bejegyzések', 'num', 'feel');
  const inten = add('intensity', 'érzetek átlagos intenzitása', 'num', 'feelI');
  const valence = new Map(state.emotions.map((e) => [e.id, e.valence]));
  const fByDay = new Map();
  for (const f of state.feelings) {
    const k = dayKey(new Date(f.timestamp));
    if (!fByDay.has(k)) fByDay.set(k, []);
    fByDay.get(k).push(f);
  }
  for (const k of days) {
    const fs = fByDay.get(k) || [];
    let p = 0, n = 0;
    for (const f of fs) {
      const vs = f.emotionIds.map((id) => valence.get(id));
      if (vs.includes('positive') && !vs.includes('negative')) p++;
      else if (vs.includes('negative')) n++;
    }
    pos.values.set(k, p); neg.values.set(k, n);
    if (fs.length) inten.values.set(k, fs.reduce((s, f) => s + f.intensity, 0) / fs.length);
  }

  for (const it of state.avoidItems) {
    const v = add('avoid:' + it.id, it.name.toLowerCase() + ' (alkalom)', 'num', 'avoid:' + it.id);
    v.yes = it.name === 'Dohányzás' ? 'rágyújtottál' : it.name === 'Alkohol' ? 'ittál' : `volt „${it.name}” alkalom`;
    const since = dayKey(new Date(it.createdAt));
    const cnt = new Map();
    for (const e of state.avoidEvents) if (e.itemId === it.id) { const k = dayKey(new Date(e.timestamp)); cnt.set(k, (cnt.get(k) || 0) + 1); }
    for (const k of days) if (k >= since || cnt.size) v.values.set(k, cnt.get(k) || 0);
  }

  // Tünetek: volt-e aznap (igen/nem)
  for (const sy of state.symptoms) {
    const v = add('sym:' + sy.id, sy.name.toLowerCase(), 'bool', 'sym:' + sy.id);
    v.yes = `volt „${sy.name.toLowerCase()}”`;
    const since = dayKey(new Date(sy.createdAt));
    const hit = new Set(state.symptomEvents.filter((e) => e.symptomId === sy.id).map((e) => dayKey(new Date(e.timestamp))));
    for (const k of days) if (k >= since || hit.size) v.values.set(k, hit.has(k) ? 1 : 0);
  }

  const tasksDone = add('tasksDone', 'elvégzett teendők', 'num', 'tasks');
  const tcnt = new Map();
  for (const t of state.tasks) if (t.isDone && t.doneAt) { const k = dayKey(new Date(t.doneAt)); tcnt.set(k, (tcnt.get(k) || 0) + 1); }
  for (const k of days) tasksDone.values.set(k, tcnt.get(k) || 0);

  // Változók szórás nélkül kimaradnak
  return vars.filter((v) => new Set(v.values.values()).size > 1);
}

export function earliestDataDay() {
  let e = todayKey();
  const upd = (k) => { if (k && k < e) e = k; };
  state.checkins.forEach((c) => upd(c.date));
  state.habitLogs.forEach((l) => upd(l.date));
  state.workouts.forEach((w) => upd(dayKey(new Date(w.startedAt))));
  state.feelings.forEach((f) => upd(dayKey(new Date(f.timestamp))));
  state.avoidEvents.forEach((a) => upd(dayKey(new Date(a.timestamp))));
  state.symptomEvents.forEach((a) => upd(dayKey(new Date(a.timestamp))));
  state.tasks.forEach((t) => t.doneAt && upd(dayKey(new Date(t.doneAt))));
  return e;
}

export { hmToMin };
