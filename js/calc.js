// Tiszta számítási logika (nincs DOM, nincs állapot) – unit tesztekkel lefedve (tests/calc.test.mjs).
import { addDays, dayKey, dayRange, diffDays, weekStart, weekdayIdx, hmToMin, avg, sum } from './util.js';

// ================= Alvás =================
// Körkörös eltérés percben (pl. 23:50 és 00:10 között 20 perc), előjelesen: pozitív = később
export function circDiff(actualMin, targetMin) {
  let d = (actualMin - targetMin) % 1440;
  if (d > 720) d -= 1440;
  if (d < -720) d += 1440;
  return d;
}
export function sleepHoursFrom(bed, wake) {
  const b = hmToMin(bed), w = hmToMin(wake);
  if (b == null || w == null) return null;
  return (((w - b) % 1440) + 1440) % 1440 / 60;
}
export function sleepSchedule(bed, wake, targetBed, targetWake, tolerance = 30) {
  const b = hmToMin(bed), w = hmToMin(wake);
  if (b == null || w == null) return null;
  const bedDev = circDiff(b, hmToMin(targetBed));
  const wakeDev = circDiff(w, hmToMin(targetWake));
  return { bedDev, wakeDev, ok: Math.abs(bedDev) <= tolerance && Math.abs(wakeDev) <= tolerance };
}

// ================= Szokások =================
export function isScheduled(habit, key) {
  if (habit.frequency === 'weekdays') return (habit.weekdays || []).includes(weekdayIdx(key));
  return true; // daily és timesPerWeek: bármelyik nap számíthat
}

/**
 * Egy szokás állapota egy adott napon.
 * ctx: { log(habitId, key) -> HabitLog|undefined, workoutKinds(key) -> Set<'gym'|'run'>,
 *        checkin(key) -> CheckIn|undefined, settings }
 * Az automatikus szokásnál a kézi döntés (isManualOverride) az érvényes.
 */
export function habitStatus(habit, key, ctx) {
  const log = ctx.log(habit.id, key);
  const target = habit.kind === 'bool' ? 1 : Math.max(1, habit.target || 1);
  const auto = habit.autoSource && habit.autoSource !== 'none';
  if (auto && !(log && log.isManualOverride)) {
    let done = false;
    if (habit.autoSource === 'sleepSchedule') {
      const c = ctx.checkin(key);
      const s = c && sleepSchedule(c.bedTime, c.wakeTime, ctx.settings.targetBedTime, ctx.settings.targetWakeTime, ctx.settings.sleepToleranceMinutes);
      done = !!(s && s.ok);
    } else {
      const kinds = ctx.workoutKinds(key);
      done = habit.autoSource === 'workout' ? kinds.has('gym')
        : habit.autoSource === 'run' ? kinds.has('run')
          : kinds.size > 0;
    }
    return { value: done ? target : 0, done, isAuto: true, target };
  }
  const value = log ? log.value : 0;
  return { value, done: value >= target, isAuto: false, target };
}

// A szokás követésének kezdőnapja (létrehozás vagy legkorábbi bejegyzés)
export function habitStart(habit, firstLogKey) {
  const c = dayKey(new Date(habit.createdAt));
  return firstLogKey && firstLogKey < c ? firstLogKey : c;
}

/**
 * Aktuális és leghosszabb sorozat.
 * Napi/hétköznapos szokásnál napokban (csak az ütemezett napok számítanak, a mai még nem teljesített nap nem töri meg),
 * heti X alkalomnál hetekben (a folyamatban lévő hét nem töri meg).
 */
export function streaks(habit, isDone, start, today) {
  if (habit.frequency === 'timesPerWeek') {
    const target = Math.max(1, habit.timesPerWeek || 1);
    const weeks = [];
    for (let w = weekStart(start); w <= today; w = addDays(w, 7)) {
      let c = 0;
      for (let i = 0; i < 7; i++) {
        const k = addDays(w, i);
        if (k >= start && k <= today && isDone(k)) c++;
      }
      weeks.push({ w, ok: c >= target });
    }
    let longest = 0, run = 0;
    for (const x of weeks) { run = x.ok ? run + 1 : 0; longest = Math.max(longest, run); }
    let current = 0;
    for (let i = weeks.length - 1; i >= 0; i--) {
      if (weeks[i].ok) current++;
      else if (i === weeks.length - 1) continue; // folyamatban lévő hét
      else break;
    }
    return { current, longest, unit: 'hét' };
  }
  let longest = 0, run = 0;
  for (const k of dayRange(start, today)) {
    if (!isScheduled(habit, k)) continue;
    if (isDone(k)) { run++; longest = Math.max(longest, run); } else if (k !== today) run = 0;
  }
  let current = 0;
  for (let k = today; k >= start; k = addDays(k, -1)) {
    if (!isScheduled(habit, k)) continue;
    if (isDone(k)) current++;
    else if (k === today) continue;
    else break;
  }
  return { current, longest, unit: 'nap' };
}

// Teljesítési arány (0..1) egy időszakra
export function completionRate(habit, isDone, from, to, start) {
  const f = from < start ? start : from;
  if (f > to) return null;
  const days = dayRange(f, to);
  if (habit.frequency === 'timesPerWeek') {
    const target = Math.max(1, habit.timesPerWeek || 1);
    const done = days.filter(isDone).length;
    return Math.min(1, done / (target * days.length / 7));
  }
  const sched = days.filter((k) => isScheduled(habit, k));
  if (!sched.length) return null;
  return sched.filter(isDone).length / sched.length;
}

// „Sosem kétszer egymás után”: tegnap ütemezett volt és kimaradt
export function missedYesterday(habit, isDone, today, start) {
  if (habit.frequency === 'timesPerWeek') return false;
  const y = addDays(today, -1);
  return y >= start && isScheduled(habit, y) && !isDone(y);
}

// ================= Edzés =================
export const epley = (w, reps) => (!w || !reps ? 0 : reps === 1 ? w : w * (1 + reps / 30));
export const setVolume = (s) => (s.weightKg || 0) * (s.reps || 0);
export const workoutVolume = (sets) => sum(sets.map(setVolume));
export const pace = (km, sec) => (km > 0 && sec > 0 ? sec / 60 / km : null); // perc/km

/**
 * Személyes rekordok egy új sorozatra az eddigi (korábbi) sorozatokhoz képest.
 * Előzmény nélkül nincs rekord. Visszaad: ['maxWeight'|'repsAtWeight'|'e1rm'|'maxReps'|'maxDuration'|'maxDistance']
 */
export function detectPRs(set, prior, measureType) {
  if (!prior.length) return [];
  const out = [];
  if (measureType === 'weightReps') {
    if (!set.weightKg || !set.reps) return [];
    const maxW = Math.max(...prior.map((p) => p.weightKg || 0));
    if (set.weightKg > maxW) out.push('maxWeight');
    const same = prior.filter((p) => p.weightKg === set.weightKg);
    if (same.length && set.reps > Math.max(...same.map((p) => p.reps || 0))) out.push('repsAtWeight');
    const maxE = Math.max(...prior.map((p) => epley(p.weightKg, p.reps)));
    if (epley(set.weightKg, set.reps) > maxE + 1e-9) out.push('e1rm');
  } else if (measureType === 'reps') {
    if (set.reps > Math.max(...prior.map((p) => p.reps || 0))) out.push('maxReps');
  } else if (measureType === 'duration') {
    if (set.durationSeconds > Math.max(...prior.map((p) => p.durationSeconds || 0))) out.push('maxDuration');
  } else if (measureType === 'distanceTime') {
    if (set.distanceKm > Math.max(...prior.map((p) => p.distanceKm || 0))) out.push('maxDistance');
  }
  return out;
}
export const PR_LABELS = {
  maxWeight: 'Legnagyobb súly', repsAtWeight: 'Legtöbb ismétlés ezen a súlyon', e1rm: 'Becsült 1RM',
  maxReps: 'Legtöbb ismétlés', maxDuration: 'Leghosszabb idő', maxDistance: 'Leghosszabb táv',
};

// ================= Statisztika =================
export function movingAvg(values, window = 7) {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1).filter((v) => v != null);
    return slice.length ? avg(slice) : null;
  });
}

export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const mx = avg(xs), my = avg(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Egy változópár elemzése.
 * x, y: { key, type: 'num'|'bool', values: Map<dayKey, number> }; lag: 0 = azonos nap, 1 = x napja után y következő napja.
 */
export function analyzePair(x, y, lag = 0, minDays = 14) {
  const xs = [], ys = [];
  for (const [k, xv] of x.values) {
    const yv = y.values.get(lag ? addDays(k, lag) : k);
    if (xv == null || yv == null) continue;
    xs.push(xv); ys.push(yv);
  }
  const n = xs.length;
  if (n < minDays) return { n, r: null };
  const r = pearson(xs, ys);
  if (r == null) return { n, r: null };
  // Csoportosítás: igen/nem x-nél igen vs nem, számszerű x-nél a medián felett vs alatt
  let threshold = null, hi, lo;
  if (x.type === 'bool') {
    hi = ys.filter((_, i) => xs[i] >= 0.5); lo = ys.filter((_, i) => xs[i] < 0.5);
  } else {
    threshold = median(xs);
    hi = ys.filter((_, i) => xs[i] > threshold); lo = ys.filter((_, i) => xs[i] <= threshold);
    if (!hi.length || !lo.length) { // sok azonos érték: átlag szerinti vágás
      threshold = avg(xs);
      hi = ys.filter((_, i) => xs[i] > threshold); lo = ys.filter((_, i) => xs[i] <= threshold);
    }
  }
  const split = hi.length && lo.length
    ? { threshold, hiMean: avg(hi), loMean: avg(lo), hiN: hi.length, loN: lo.length, diff: avg(hi) - avg(lo) }
    : null;
  return { n, r, split, xs, ys };
}

/**
 * Felismert összefüggések: minden pár azonos napra és következő napra, legalább minDays közös nap, |r| >= minR.
 * Az azonos csoportba tartozó (egymásból következő) változókat nem veti össze, pl. a lefekvés eltérését és a célon belüli napot.
 */
export function findCorrelations(vars, { minDays = 14, minR = 0.3 } = {}) {
  const out = [];
  for (let i = 0; i < vars.length; i++) {
    for (let j = 0; j < vars.length; j++) {
      if (i === j) continue;
      for (const lag of [0, 1]) {
        if (lag === 0 && j < i) continue; // azonos napon a pár szimmetrikus
        if (vars[i].group && vars[i].group === vars[j].group) continue; // azonos forrás (pl. automatikus szokás és az edzés) kimarad
        const a = analyzePair(vars[i], vars[j], lag, minDays);
        if (a.r != null && Math.abs(a.r) >= minR && a.split && a.split.hiN >= 3 && a.split.loN >= 3) {
          out.push({ x: vars[i], y: vars[j], lag, r: a.r, n: a.n, split: a.split });
        }
      }
    }
  }
  return out.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
}

// Legtöbb közös nap bármely két változó között (a „kevés adat” jelzéshez)
export function maxOverlap(vars) {
  let best = 0;
  for (let i = 0; i < vars.length; i++) for (let j = i + 1; j < vars.length; j++) {
    let n = 0;
    for (const [k, v] of vars[i].values) if (v != null && vars[j].values.get(k) != null) n++;
    best = Math.max(best, n);
  }
  return best;
}

// ================= Mentes =================
export const MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 365];

/** Mentes időszakok ms-ban. events: időbélyegek (ISO), since: követés kezdete (ISO), now: Date */
export function freeStreaks(events, since, now = new Date()) {
  const ts = events.map((e) => new Date(e).getTime()).sort((a, b) => a - b);
  const t = now.getTime();
  const last = ts.length ? ts[ts.length - 1] : null;
  const current = last != null ? t - last : t - new Date(since).getTime();
  let longest = current;
  let prev = new Date(since).getTime();
  for (const x of ts) { longest = Math.max(longest, x - prev); prev = x; }
  return { current: Math.max(0, current), longest: Math.max(0, longest), last };
}
export function nextMilestone(currentMs) {
  const days = currentMs / 86400000;
  const m = MILESTONES.find((d) => d > days);
  return m ? { days: m, remainingMs: m * 86400000 - currentMs } : null;
}
export function freeDayCount(eventDayKeys, from, to) {
  const set = new Set(eventDayKeys);
  return dayRange(from, to).filter((k) => !set.has(k)).length;
}

export { diffDays };
