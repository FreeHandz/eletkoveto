// Futtatás: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  circDiff, sleepHoursFrom, sleepSchedule, isScheduled, habitStatus, streaks, completionRate, missedYesterday,
  epley, detectPRs, workoutVolume, pace, movingAvg, pearson, analyzePair, findCorrelations,
  freeStreaks, nextMilestone, freeDayCount,
} from '../js/calc.js';
import { addDays, weekdayIdx, dayKey, parseDay, fmtClock, parseNum, minToHm } from '../js/util.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('dátum segédek: hét hétfővel kezdődik', () => {
  assert.equal(weekdayIdx('2026-12-14'), 0); // hétfő
  assert.equal(weekdayIdx('2026-12-20'), 6); // vasárnap
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayKey(parseDay('2026-03-29')), '2026-03-29');
  assert.equal(addDays('2026-03-28', 1), '2026-03-29'); // téli-nyári óraátállítás
});

test('számformázás és bevitel', () => {
  assert.equal(parseNum('2,5'), 2.5);
  assert.equal(parseNum(''), null);
  assert.equal(fmtClock(95), '1:35');
  assert.equal(minToHm(1399.6), '23:20');
  assert.equal(minToHm(-30), '23:30');
  assert.equal(minToHm(1470), '00:30');
});

test('alvás: körkörös eltérés és időtartam', () => {
  assert.equal(circDiff(10, 1430), 20);
  assert.equal(circDiff(1430, 10), -20);
  near(sleepHoursFrom('23:30', '07:00'), 7.5);
  const s = sleepSchedule('23:20', '07:25', '23:00', '07:00', 30);
  assert.deepEqual(s, { bedDev: 20, wakeDev: 25, ok: true });
  assert.equal(sleepSchedule('00:40', '07:00', '23:00', '07:00', 30).ok, false);
  assert.equal(sleepSchedule(null, '07:00', '23:00', '07:00'), null);
});

const mkCtx = ({ logs = {}, kinds = {}, checkins = {} } = {}) => ({
  log: (id, k) => logs[k],
  workoutKinds: (k) => new Set(kinds[k] || []),
  checkin: (k) => checkins[k],
  settings: { targetBedTime: '23:00', targetWakeTime: '07:00', sleepToleranceMinutes: 30 },
});

test('szokás állapota: igen/nem, számláló, automatikus, kézi felülírás', () => {
  const b = { id: 'h', kind: 'bool', autoSource: 'none' };
  assert.equal(habitStatus(b, '2026-12-01', mkCtx({ logs: { '2026-12-01': { value: 1 } } })).done, true);
  assert.equal(habitStatus(b, '2026-12-02', mkCtx()).done, false);

  const c = { id: 'h', kind: 'counter', target: 8, autoSource: 'none' };
  assert.equal(habitStatus(c, 'd', mkCtx({ logs: { d: { value: 7 } } })).done, false);
  assert.equal(habitStatus(c, 'd', mkCtx({ logs: { d: { value: 8 } } })).done, true);

  const w = { id: 'h', kind: 'bool', autoSource: 'workout' };
  assert.equal(habitStatus(w, 'd', mkCtx({ kinds: { d: ['gym'] } })).done, true);
  assert.equal(habitStatus(w, 'd', mkCtx({ kinds: { d: ['run'] } })).done, false);
  assert.equal(habitStatus({ ...w, autoSource: 'anyWorkout' }, 'd', mkCtx({ kinds: { d: ['run'] } })).done, true);
  // kézi visszavonás felülírja az automatikus pipát
  assert.equal(habitStatus(w, 'd', mkCtx({ kinds: { d: ['gym'] }, logs: { d: { value: 0, isManualOverride: true } } })).done, false);
  // kézi pipa automatikus adat nélkül
  assert.equal(habitStatus(w, 'd', mkCtx({ logs: { d: { value: 1, isManualOverride: true } } })).done, true);

  const sl = { id: 'h', kind: 'bool', autoSource: 'sleepSchedule' };
  assert.equal(habitStatus(sl, 'd', mkCtx({ checkins: { d: { bedTime: '23:10', wakeTime: '06:50' } } })).done, true);
  assert.equal(habitStatus(sl, 'd', mkCtx({ checkins: { d: { bedTime: '23:50', wakeTime: '06:50' } } })).done, false);
});

test('sorozatok: napi szokás, a mai nap még nem töri meg', () => {
  const h = { frequency: 'daily' };
  const done = new Set(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14']);
  const isDone = (k) => done.has(k);
  assert.deepEqual(streaks(h, isDone, '2026-12-08', '2026-12-15'), { current: 1, longest: 3, unit: 'nap' });
  done.add('2026-12-13');
  assert.equal(streaks(h, isDone, '2026-12-08', '2026-12-15').current, 5);
  done.add('2026-12-15');
  assert.equal(streaks(h, isDone, '2026-12-08', '2026-12-15').current, 6);
});

test('sorozatok: hét kiválasztott napjai', () => {
  const h = { frequency: 'weekdays', weekdays: [0, 2, 4] }; // H, Sze, P
  assert.equal(isScheduled(h, '2026-12-15'), false); // kedd
  const done = new Set(['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-14']);
  const r = streaks(h, (k) => done.has(k), '2026-12-07', '2026-12-15');
  assert.equal(r.current, 4);
  assert.equal(r.longest, 4);
});

test('sorozatok: heti X alkalom, hetekben', () => {
  const h = { frequency: 'timesPerWeek', timesPerWeek: 2 };
  const done = new Set(['2026-11-30', '2026-12-02', '2026-12-08', '2026-12-10']);
  const r = streaks(h, (k) => done.has(k), '2026-11-30', '2026-12-15');
  assert.equal(r.current, 2); // a folyamatban lévő hét nem töri meg
  assert.equal(r.unit, 'hét');
});

test('teljesítési arány és „sosem kétszer”', () => {
  const h = { frequency: 'daily' };
  const done = new Set(['2026-12-01', '2026-12-02']);
  near(completionRate(h, (k) => done.has(k), '2026-12-01', '2026-12-04', '2026-11-01'), 0.5);
  assert.equal(completionRate(h, () => true, '2026-12-01', '2026-12-04', '2026-12-10'), null);
  assert.equal(missedYesterday(h, (k) => done.has(k), '2026-12-04', '2026-12-01'), true);
  assert.equal(missedYesterday(h, (k) => done.has(k), '2026-12-03', '2026-12-01'), false);
});

test('edzés: Epley, volumen, tempó', () => {
  near(epley(100, 10), 133.3333333);
  assert.equal(epley(100, 1), 100);
  assert.equal(workoutVolume([{ weightKg: 50, reps: 10 }, { weightKg: 60, reps: 5 }]), 800);
  near(pace(5, 1500), 5);
  assert.equal(pace(0, 100), null);
});

test('PR-felismerés', () => {
  const prior = [{ weightKg: 80, reps: 8 }, { weightKg: 85, reps: 5 }];
  assert.deepEqual(detectPRs({ weightKg: 90, reps: 3 }, prior, 'weightReps'), ['maxWeight']); // e1RM: 99 < 99,17
  assert.deepEqual(detectPRs({ weightKg: 90, reps: 5 }, prior, 'weightReps'), ['maxWeight', 'e1rm']);
  assert.deepEqual(detectPRs({ weightKg: 80, reps: 9 }, prior, 'weightReps'), ['repsAtWeight', 'e1rm']);
  assert.deepEqual(detectPRs({ weightKg: 70, reps: 9 }, prior, 'weightReps'), []);
  assert.deepEqual(detectPRs({ weightKg: 90, reps: 5 }, [], 'weightReps'), []);
  assert.deepEqual(detectPRs({ reps: 12 }, [{ reps: 10 }], 'reps'), ['maxReps']);
  assert.deepEqual(detectPRs({ durationSeconds: 70 }, [{ durationSeconds: 60 }], 'duration'), ['maxDuration']);
});

test('mozgóátlag kihagyott napokkal', () => {
  const m = movingAvg([1, null, 3, 5], 2);
  assert.deepEqual(m, [1, 1, 3, 4]);
});

test('Pearson-féle r', () => {
  near(pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  near(pearson([1, 2, 3, 4], [8, 6, 4, 2]), -1);
  assert.equal(pearson([1, 1, 1], [1, 2, 3]), null);
});

function series(fn, n = 30, start = '2026-10-01') {
  const m = new Map();
  for (let i = 0; i < n; i++) { const v = fn(i); if (v != null) m.set(addDays(start, i), v); }
  return m;
}

test('párelemzés: számszerű és igen/nem változó, következő napi hatás', () => {
  const sleep = { key: 'sleep', type: 'num', values: series((i) => 6 + (i % 4)) };
  const mood = { key: 'mood', type: 'num', values: series((i) => 2 + (i % 4) * 0.8) };
  const a = analyzePair(sleep, mood, 0);
  near(a.r, 1);
  assert.equal(a.n, 30);
  assert.ok(a.split.diff > 0);

  const gym = { key: 'gym', type: 'bool', values: series((i) => (i % 2)) };
  const energyNext = { key: 'energy', type: 'num', values: series((i) => (i % 2 ? 2 : 4)) }; // edzés után másnap 4
  const b = analyzePair(gym, energyNext, 1);
  near(b.r, 1);
  near(b.split.hiMean, 4);
  near(b.split.loMean, 2);

  const few = { key: 'few', type: 'num', values: series((i) => i, 10) };
  assert.equal(analyzePair(few, mood).r, null);
});

test('felismert összefüggések: küszöbök és rendezés', () => {
  const x = { key: 'x', type: 'num', values: series((i) => i % 5) };
  const y = { key: 'y', type: 'num', values: series((i) => (i % 5) * 2 + (i % 3 === 0 ? 1 : 0)) };
  const noise = { key: 'z', type: 'num', values: series((i) => [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9][i % 15]) };
  const g1 = { key: 'g1', group: 'g', type: 'num', values: series((i) => i) };
  const g2 = { key: 'g2', group: 'g', type: 'num', values: series((i) => i * 2) };
  const res = findCorrelations([x, y, noise, g1, g2]);
  assert.ok(res.length > 0);
  assert.ok(res.every((c) => Math.abs(c.r) >= 0.3 && c.n >= 14));
  assert.ok(!res.some((c) => c.x.group === 'g' && c.y.group === 'g'), 'azonos csoport egyik eltolással sem kerül be');
  for (let i = 1; i < res.length; i++) assert.ok(Math.abs(res[i - 1].r) >= Math.abs(res[i].r));
  assert.equal(findCorrelations([x, y], { minDays: 40 }).length, 0);
});

test('mentes időszakok és mérföldkövek', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const r = freeStreaks(['2026-12-01T12:00:00Z', '2026-12-11T12:00:00Z'], '2026-11-25T12:00:00Z', now);
  assert.equal(r.current, 4 * 86400000);
  assert.equal(r.longest, 10 * 86400000);
  const empty = freeStreaks([], '2026-12-13T12:00:00Z', now);
  assert.equal(empty.current, 2 * 86400000);
  assert.deepEqual(nextMilestone(4 * 86400000), { days: 7, remainingMs: 3 * 86400000 });
  assert.equal(nextMilestone(400 * 86400000), null);
  assert.equal(freeDayCount(['2026-12-02'], '2026-12-01', '2026-12-07'), 6);
});
