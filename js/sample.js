// Fejlesztői mintaadat: 60 nap összefüggő, véletlenszerű adat a statisztikák kipróbálásához.
// Minden létrehozott elem `sample: true` jelölést kap, így külön törölhető.
import { mutate, mk, runExercise } from './store.js';
import { todayKey, addDays, parseDay, minToHm, weekdayIdx, clamp } from './util.js';
import { detectPRs } from './calc.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const chance = (p) => Math.random() < p;
const r15 = (x) => Math.round(clamp(x, 1, 5));
const at = (key, hour, min = 0) => { const d = parseDay(key); d.setHours(hour, min, 0, 0); return d.toISOString(); };

export function generateSample(days = 60) {
  mutate((s) => {
    const t = todayKey();
    const start = addDays(t, -days);
    const created = at(start, 8);
    const habit = (o) => { const x = mk({ icon: '✅', color: '#007aff', kind: 'bool', target: 1, unit: '', frequency: 'daily', weekdays: [], timesPerWeek: 3, timeOfDay: 'day', reminderTime: null, autoSource: 'none', isArchived: false, sortOrder: s.habits.length, sample: true, ...o }); x.createdAt = created; s.habits.push(x); return x; };
    const med = habit({ name: 'Meditáció', icon: '🧘', color: '#5856d6', timeOfDay: 'morning' });
    const water = habit({ name: 'Víz', icon: '💧', color: '#30b0c7', kind: 'counter', target: 8, unit: 'pohár' });
    const piano = habit({ name: 'Zongora', icon: '🎹', color: '#ff9500', frequency: 'timesPerWeek', timesPerWeek: 4, timeOfDay: 'evening' });
    habit({ name: 'Edzés', icon: '🏋️', color: '#34c759', autoSource: 'anyWorkout' });
    habit({ name: 'Rendszeres alvás', icon: '🛌', color: '#af52de', autoSource: 'sleepSchedule', timeOfDay: 'evening' });

    const proj = mk({ name: 'Minta projekt', color: '#ff2d55', details: 'Mintaadat', status: 'active', dueDate: addDays(t, 20), notes: '', sortOrder: s.projects.length, sample: true });
    s.projects.push(proj);

    const smoke = s.avoidItems.find((a) => a.name === 'Dohányzás');
    const alco = s.avoidItems.find((a) => a.name === 'Alkohol');
    const emo = (n) => s.emotions.find((e) => e.name === n)?.id;
    const posE = ['nyugodt', 'boldog', 'motivált', 'fókuszált', 'hálás'].map(emo).filter(Boolean);
    const negE = ['fáradt', 'ideges', 'szorongó', 'frusztrált', 'túlterhelt', 'unott'].map(emo).filter(Boolean);
    const ctx = s.contexts.map((c) => c.id);
    const exs = ['Fekvenyomás', 'Guggolás', 'Döntött törzsű evezés rúddal', 'Vállból nyomás rúddal', 'Román felhúzás', 'Mellhez húzás csigán']
      .map((n) => s.exercises.find((e) => e.name === n)).filter(Boolean);
    const base = { 'Fekvenyomás': 70, 'Guggolás': 90, 'Döntött törzsű evezés rúddal': 60, 'Vállból nyomás rúddal': 40, 'Román felhúzás': 80, 'Mellhez húzás csigán': 55 };
    const run = runExercise();
    const allSets = [];

    let drankYesterday = 0, trainedYesterday = false, smokedYesterday = false, weight = 82;
    for (let i = 0; i <= days; i++) {
      const k = addDays(start, i);
      const wd = weekdayIdx(k);
      const weekend = wd >= 4;
      // Alkohol: inkább hétvégén; másnap rosszabb alvás
      const drinks = chance(weekend ? 0.45 : 0.08) ? Math.ceil(rnd(0, 3)) : 0;
      const meditated = chance(0.6);
      // Lefekvés/ébredés
      const bedMin = 23 * 60 + gauss() * 35 + drankYesterday * 15 + (weekend ? 30 : 0);
      const wakeMin = 7 * 60 + gauss() * 25 + (weekend ? 45 : 0);
      const sleep = clamp((wakeMin + 1440 - bedMin) / 60 - rnd(0, 0.4), 4.5, 9.5);
      const quality = r15(3 + (sleep - 7) * 0.6 - drankYesterday * 0.5 + gauss() * 0.6);
      const energy = r15(3 + (sleep - 7) * 0.5 + (trainedYesterday ? 0.6 : 0) + gauss() * 0.7);
      const stress = r15(3 - (meditated ? 0.7 : 0) + (wd < 5 ? 0.3 : -0.4) + gauss() * 0.8);
      const mood = r15(3 + (sleep - 7) * 0.45 + (meditated ? 0.4 : 0) - (stress - 3) * 0.3 + gauss() * 0.6);
      const focus = r15(3 + (sleep - 7) * 0.4 + (meditated ? 0.5 : 0) + gauss() * 0.7);
      if (i < days || chance(0.5)) {
        s.checkins.push(mk({ date: k, sleepHours: Math.round(sleep * 2) / 2, bedTime: minToHm(Math.round(bedMin)), wakeTime: minToHm(Math.round(wakeMin)), sleepSource: 'manual', sleepQuality: quality, energy, mood, stress, focus, daySummary: '', wentWell: '', sample: true }));
      }
      if (meditated) s.habitLogs.push(mk({ habitId: med.id, date: k, value: 1, isAuto: false, isManualOverride: false, sample: true }));
      s.habitLogs.push(mk({ habitId: water.id, date: k, value: Math.round(clamp(rnd(3, 10), 0, 12)), isAuto: false, isManualOverride: false, sample: true }));
      if (chance(0.55)) s.habitLogs.push(mk({ habitId: piano.id, date: k, value: 1, isAuto: false, isManualOverride: false, sample: true }));

      // Edzés: H, Sze, P nagy eséllyel; futás szombaton
      let trained = false;
      if ([0, 2, 4].includes(wd) && chance(0.8)) {
        trained = true;
        const st = at(k, 18, Math.floor(rnd(0, 50)));
        const w = mk({ kind: 'gym', startedAt: st, endedAt: new Date(new Date(st).getTime() + rnd(50, 80) * 60000).toISOString(), note: '', rating: r15(3 + gauss()), isFinished: true, templateId: null, sets: [], plan: [], sample: true });
        const pick = wd === 0 ? exs.slice(0, 3) : wd === 2 ? exs.slice(3, 6) : [exs[0], exs[1], exs[5]];
        let order = 0;
        pick.forEach((ex) => {
          const prog = base[ex.name] * (1 + (i / days) * 0.08);
          for (let j = 0; j < 3; j++) {
            const set = mk({ exerciseId: ex.id, order: order++, weightKg: Math.round(prog / 2.5) * 2.5, reps: Math.round(clamp(10 - j + gauss(), 5, 12)), durationSeconds: null, distanceKm: null, completedAt: new Date(new Date(st).getTime() + order * 180000).toISOString() });
            set.prTypes = detectPRs(set, allSets.filter((x) => x.exerciseId === ex.id), ex.measureType);
            set.isPR = set.prTypes.length > 0;
            allSets.push(set); w.sets.push(set);
          }
        });
        s.workouts.push(w);
      }
      if (wd === 5 && run && chance(0.75)) {
        trained = true;
        const km = Math.round(rnd(4, 9) * 10) / 10;
        const dur = Math.round(km * rnd(5.2, 6.3) * 60);
        const st = at(k, 9);
        const set = mk({ exerciseId: run.id, order: 0, distanceKm: km, durationSeconds: dur, completedAt: st, weightKg: null, reps: null });
        set.prTypes = detectPRs(set, allSets.filter((x) => x.exerciseId === run.id), 'distanceTime'); set.isPR = set.prTypes.length > 0;
        allSets.push(set);
        s.workouts.push(mk({ kind: 'run', startedAt: st, endedAt: new Date(new Date(st).getTime() + dur * 1000).toISOString(), note: '', rating: null, isFinished: true, templateId: null, sets: [set], plan: [], sample: true }));
      }

      // Érzetek: a hangulathoz igazodva
      const nF = Math.floor(rnd(0, 3.2));
      for (let j = 0; j < nF; j++) {
        const positive = chance(0.25 + mood * 0.12);
        const e = positive ? posE[Math.floor(rnd(0, posE.length))] : negE[Math.floor(rnd(0, negE.length))];
        const ts = at(k, Math.floor(rnd(8, 22)), Math.floor(rnd(0, 59)));
        const c = chance(0.7) ? [ctx[Math.floor(rnd(0, ctx.length))]] : [];
        s.feelings.push(mk({ timestamp: ts, intensity: r15(3 + gauss()), note: '', emotionIds: [e], sensationIds: [], contextIds: c, sample: true }));
      }
      // Mentes
      if (alco && drinks) s.avoidEvents.push(mk({ itemId: alco.id, timestamp: at(k, 20, Math.floor(rnd(0, 59))), amount: drinks, note: '', contextIds: [ctx.find((x) => s.contexts.find((c) => c.id === x)?.name === 'barátok')].filter(Boolean), sample: true }));
      const smoked = smoke && chance(drinks ? 0.6 : 0.06);
      if (smoked) s.avoidEvents.push(mk({ itemId: smoke.id, timestamp: at(k, 21, Math.floor(rnd(0, 59))), amount: 1, note: '', contextIds: [], sample: true }));
      // Tünetek: reflux inkább ivás után másnap, köhögés dohányzás után, sóvárgás stresszes napokon
      const sym = (n) => s.symptoms.find((x) => x.name === n);
      const addSym = (n, p, hour) => { const x = sym(n); if (x && chance(p)) s.symptomEvents.push(mk({ symptomId: x.id, timestamp: at(k, hour, Math.floor(rnd(0, 59))), intensity: r15(3 + gauss()), note: '', contextIds: [], sample: true })); };
      addSym('Reflux', drankYesterday ? 0.65 : 0.12, 8);
      addSym('Sóvárgás cigi után', stress >= 4 ? 0.7 : 0.15, 16);
      addSym('Erős köhögés', smokedYesterday ? 0.6 : 0.1, 7);
      // Teendők
      const nT = Math.floor(rnd(0, 4));
      for (let j = 0; j < nT; j++) s.tasks.push(mk({ title: `Minta teendő ${i}-${j}`, note: '', projectId: chance(0.6) ? proj.id : null, dueDate: k, reminderAt: null, priority: ['high', 'medium', 'low'][j % 3], recurrence: 'none', isDone: true, doneAt: at(k, 15), sortOrder: 0, subtasks: [], sample: true }));
      if (wd === 6) { weight += gauss() * 0.4 - 0.08; s.bodyMeasurements.push(mk({ date: k, weightKg: Math.round(weight * 10) / 10, waistCm: Math.round((86 + (weight - 82) * 0.8) * 10) / 10, sample: true })); }

      drankYesterday = drinks; trainedYesterday = trained; smokedYesterday = smoked;
    }
    for (let j = 0; j < 4; j++) s.tasks.push(mk({ title: `Nyitott minta teendő ${j + 1}`, note: '', projectId: proj.id, dueDate: addDays(t, j - 1), reminderAt: null, priority: ['high', 'medium', 'low', 'medium'][j], recurrence: 'none', isDone: false, doneAt: null, sortOrder: j, subtasks: [], sample: true }));
    // A követési kezdőpont a mintaadat eleje legyen
    for (const a of s.avoidItems) if (a.createdAt > created) a.createdAt = created;
    for (const a of s.symptoms) if (a.createdAt > created) a.createdAt = created;
  });
}

export function deleteSample() {
  mutate((s) => {
    const habitIds = new Set(s.habits.filter((x) => x.sample).map((x) => x.id));
    for (const k of ['checkins', 'habits', 'workouts', 'bodyMeasurements', 'projects', 'tasks', 'feelings', 'avoidEvents', 'symptomEvents']) s[k] = s[k].filter((x) => !x.sample);
    s.habitLogs = s.habitLogs.filter((l) => !l.sample && !habitIds.has(l.habitId));
    if (s.ui.activeWorkoutId && !s.workouts.some((w) => w.id === s.ui.activeWorkoutId)) s.ui.activeWorkoutId = null;
  });
}

export const hasSample = (s) => ['checkins', 'habits', 'workouts', 'feelings', 'tasks'].some((k) => s[k].some((x) => x.sample));
