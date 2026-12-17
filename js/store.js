// Adattárolás: a teljes állapot a memóriában él, minden módosítás után azonnal IndexedDB-be mentődik.
import { uid, nowIso } from './util.js';

const DB_NAME = 'eletkoveto';
const STORE = 'kv';
export const SCHEMA_VERSION = 1;

export let state = null;
const listeners = new Set();

export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

// Új entitás közös mezőkkel
export function mk(obj) {
  const t = nowIso();
  return { id: uid(), createdAt: t, updatedAt: t, ...obj };
}
export const touch = (o) => { o.updatedAt = nowIso(); return o; };

export function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    checkins: [],        // CheckIn
    habits: [],          // Habit
    habitLogs: [],       // HabitLog
    exercises: [],       // Exercise
    templates: [],       // WorkoutTemplate (items: TemplateItem[])
    workouts: [],        // Workout (sets: WorkoutSet[])
    bodyMeasurements: [],
    projects: [],
    tasks: [],           // TaskItem (subtasks: Subtask[])
    feelings: [],        // FeelingEntry (emotionIds, sensationIds, contextIds)
    emotions: [],
    sensations: [],
    contexts: [],
    avoidItems: [],
    avoidEvents: [],
    symptoms: [],        // figyelt tünetek / események
    symptomEvents: [],   // { symptomId, timestamp, intensity 1–5, note, contextIds }
    settings: defaultSettings(),
    ui: { activeWorkoutId: null, rest: null },
  };
}

export function defaultSettings() {
  return {
    checkInReminderTime: '21:30',
    checkInReminderOn: true,
    defaultRestSeconds: 90,
    targetBedTime: '23:00',
    targetWakeTime: '07:00',
    sleepToleranceMinutes: 30,
    devMode: false,
  };
}

// ---- Alapadatok ----
const EMOTIONS = [
  ['nyugodt', 'positive'], ['boldog', 'positive'], ['motivált', 'positive'], ['fókuszált', 'positive'],
  ['hálás', 'positive'], ['fáradt', 'negative'], ['unott', 'negative'], ['ideges', 'negative'],
  ['szorongó', 'negative'], ['frusztrált', 'negative'], ['szomorú', 'negative'], ['túlterhelt', 'negative'],
];
const SENSATIONS = ['energikus', 'fáradt test', 'feszült váll vagy nyak', 'fejfájás', 'izomláz', 'nyugtalanság', 'éhség'];
const CONTEXTS = ['edzés', 'zongora', 'stúdió', 'fellépés', 'munka', 'család', 'barátok', 'közösségi média', 'közlekedés', 'otthon'];

// [név, fő izom, másodlagos izmok, eszköz, mérés, pihenő, súlylépés, tipp]
const EXERCISES = [
  ['Fekvenyomás', 'chest', ['triceps', 'shoulders'], 'barbell', 'weightReps', 120, 2.5, 'Lapockák hátra-le, enyhe ív a hátban, a rúd a mellkas aljához ér.'],
  ['Ferde fekvenyomás kézisúlyzóval', 'chest', ['shoulders', 'triceps'], 'dumbbell', 'weightReps', 90, 2, 'Pad 30°-ban, könyök kb. 45°-ban a törzshöz.'],
  ['Tárogatás kábellel', 'chest', ['shoulders'], 'cable', 'weightReps', 60, 2.5, 'Enyhén hajlított könyök, a mozgás a vállból jön.'],
  ['Tolódzkodás', 'chest', ['triceps', 'shoulders'], 'bodyweight', 'reps', 90, 2.5, 'Enyhe előredőlés a mellizomhoz, könyök ne nyíljon szét.'],
  ['Fekvőtámasz', 'chest', ['triceps', 'shoulders', 'abs'], 'bodyweight', 'reps', 60, 2.5, 'Egyenes test fejtől sarokig, könyök 45°-ban.'],
  ['Húzódzkodás', 'lats', ['biceps', 'upperBack'], 'bodyweight', 'reps', 120, 2.5, 'Teljes nyújtásból indulj, a mellkas a rúd felé.'],
  ['Mellhez húzás csigán', 'lats', ['biceps', 'upperBack'], 'cable', 'weightReps', 90, 2.5, 'Mellkas fel, könyököt húzd le és hátra.'],
  ['Döntött törzsű evezés rúddal', 'upperBack', ['lats', 'biceps', 'lowerBack'], 'barbell', 'weightReps', 120, 2.5, 'Homorított hát, a rúd a köldök felé.'],
  ['Egykezes evezés kézisúlyzóval', 'lats', ['upperBack', 'biceps'], 'dumbbell', 'weightReps', 90, 2, 'Csípő felé húzd, a váll ne forduljon ki.'],
  ['Ülő evezés kábellel', 'upperBack', ['lats', 'biceps'], 'cable', 'weightReps', 90, 2.5, 'Lapockák össze a mozdulat végén.'],
  ['Vállból nyomás rúddal', 'shoulders', ['triceps', 'upperBack'], 'barbell', 'weightReps', 120, 2.5, 'Feszes has és far, a rúd egyenesen fel.'],
  ['Vállból nyomás kézisúlyzóval', 'shoulders', ['triceps'], 'dumbbell', 'weightReps', 90, 2, 'Könyök kissé előre, ne ívelj hátra.'],
  ['Oldalemelés', 'shoulders', [], 'dumbbell', 'weightReps', 60, 1, 'Könyök vezet, vállmagasságig emeld.'],
  ['Face pull', 'shoulders', ['upperBack'], 'cable', 'weightReps', 60, 2.5, 'Kötél az arc felé, könyök magasan, kifelé forgatás.'],
  ['Bicepszhajlítás rúddal', 'biceps', ['forearms'], 'barbell', 'weightReps', 60, 2.5, 'Könyök a törzs mellett, ne lendíts.'],
  ['Kalapács bicepsz', 'biceps', ['forearms'], 'dumbbell', 'weightReps', 60, 1, 'Semleges fogás, lassú leengedés.'],
  ['Tricepsz letolás kábellel', 'triceps', [], 'cable', 'weightReps', 60, 2.5, 'Könyök rögzítve, teljes nyújtás lent.'],
  ['Francia nyomás', 'triceps', [], 'barbell', 'weightReps', 60, 2.5, 'Könyök a mennyezet felé, csak az alkar mozog.'],
  ['Guggolás', 'quads', ['glutes', 'hamstrings', 'lowerBack'], 'barbell', 'weightReps', 150, 2.5, 'Térd a lábfej irányába, legalább párhuzamosig.'],
  ['Guggolás Smith-gépen', 'quads', ['glutes'], 'smith', 'weightReps', 120, 2.5, 'A láb kissé a rúd előtt, egyenes hát.'],
  ['Lábtolás', 'quads', ['glutes', 'hamstrings'], 'machine', 'weightReps', 120, 5, 'A derék ne emelkedjen el a háttámlától.'],
  ['Kitörés kézisúlyzóval', 'quads', ['glutes', 'hamstrings'], 'dumbbell', 'weightReps', 90, 2, 'Hosszú lépés, a hátsó térd majdnem leér.'],
  ['Lábnyújtás', 'quads', [], 'machine', 'weightReps', 60, 2.5, 'Fent tartsd meg egy pillanatig.'],
  ['Román felhúzás', 'hamstrings', ['glutes', 'lowerBack'], 'barbell', 'weightReps', 120, 2.5, 'Csípő hátra, a rúd a combon csúszik, egyenes hát.'],
  ['Felhúzás', 'lowerBack', ['glutes', 'hamstrings', 'upperBack', 'forearms'], 'barbell', 'weightReps', 180, 2.5, 'Rúd a lábközép felett, feszes hát, tolj a lábbal.'],
  ['Lábhajlítás', 'hamstrings', [], 'machine', 'weightReps', 60, 2.5, 'Csípő a padon marad, lassú visszaengedés.'],
  ['Csípőemelés rúddal', 'glutes', ['hamstrings'], 'barbell', 'weightReps', 90, 2.5, 'Fent szorítsd a farizmot, áll behúzva.'],
  ['Vádliemelés', 'calves', [], 'machine', 'weightReps', 60, 2.5, 'Teljes mozgástartomány, fent kitartás.'],
  ['Plank', 'abs', ['lowerBack'], 'bodyweight', 'duration', 60, 2.5, 'Egyenes test, has és far feszes.'],
  ['Függő lábemelés', 'abs', ['forearms'], 'bodyweight', 'reps', 60, 2.5, 'Ne lendülj, a medence billenjen.'],
  ['Futás', 'quads', ['hamstrings', 'calves', 'glutes'], 'bodyweight', 'distanceTime', 0, 2.5, 'Laza váll, rövid, gyakori lépések.'],
];

export const defaultSymptoms = () => [
  mk({ name: 'Erős köhögés', icon: '🤧', sortOrder: 0, isActive: true }),
  mk({ name: 'Reflux', icon: '🔥', sortOrder: 1, isActive: true }),
  mk({ name: 'Sóvárgás cigi után', icon: '🚬', sortOrder: 2, isActive: true }),
];

export function seed(s) {
  s.emotions = EMOTIONS.map(([name, valence]) => mk({ name, valence, usageCount: 0 }));
  s.sensations = SENSATIONS.map((name) => mk({ name, usageCount: 0 }));
  s.contexts = CONTEXTS.map((name) => mk({ name, usageCount: 0 }));
  s.avoidItems = [
    mk({ name: 'Dohányzás', icon: '🚬', unit: 'szál', sortOrder: 0, isActive: true }),
    mk({ name: 'Alkohol', icon: '🍺', unit: 'ital', sortOrder: 1, isActive: true }),
  ];
  s.symptoms = defaultSymptoms();
  s.exercises = EXERCISES.map(([name, muscleGroup, secondaryMuscles, equipment, measureType, defaultRestSeconds, weightStep, tips]) =>
    mk({ name, muscleGroup, secondaryMuscles, equipment, measureType, defaultRestSeconds, weightStep, tips, userMedia: null, isArchived: false, builtin: true }));
  return s;
}

export const RUN_EXERCISE_NAME = 'Futás';
export const runExercise = () => state.exercises.find((e) => e.measureType === 'distanceTime' && e.builtin) || state.exercises.find((e) => e.measureType === 'distanceTime');

// ---- IndexedDB ----
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function idbGet(key) {
  const d = await db();
  return new Promise((res, rej) => {
    const r = d.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbPut(key, val) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function load() {
  let s = null;
  try { s = await idbGet('state'); } catch (e) { console.error('Betöltési hiba', e); }
  if (!s) {
    s = seed(emptyState());
    state = s;
    await save();
  } else {
    state = migrate(s);
  }
  try { await navigator.storage?.persist?.(); } catch { /* nem kritikus */ }
  return state;
}

// Hiányzó kulcsok pótlása régebbi mentésekhez
export function migrate(s) {
  const base = emptyState();
  const hadSymptoms = s.symptoms != null;
  for (const k of Object.keys(base)) if (s[k] == null) s[k] = base[k];
  s.settings = { ...defaultSettings(), ...s.settings };
  s.ui = { ...base.ui, ...s.ui };
  if (!hadSymptoms) s.symptoms = defaultSymptoms();
  s.schemaVersion = SCHEMA_VERSION;
  return s;
}

let saving = Promise.resolve();
export function save() {
  // sorba állított, azonnali mentés
  const snapshot = JSON.parse(JSON.stringify(state));
  saving = saving.then(() => idbPut('state', snapshot)).catch((e) => console.error('Mentési hiba', e));
  return saving;
}

// Minden módosítás ezen keresztül megy: módosít, ment, újrarajzol.
export function mutate(fn, { silent = false } = {}) {
  const r = fn(state);
  save();
  if (!silent) listeners.forEach((l) => l());
  return r;
}

export function replaceState(s) {
  state = migrate(s);
  save();
  listeners.forEach((l) => l());
}

export const byId = (list, id) => state[list].find((x) => x.id === id);

// ---- Saját képek és videók külön kulcson (nem terhelik a minden módosításkor mentett állapotot) ----
const mediaUrls = new Map();
export async function putMedia(id, blob) { await idbPut('media:' + id, blob); mediaUrls.delete(id); }
export async function getMedia(id) { return idbGet('media:' + id); }
export async function deleteMedia(id) {
  const d = await db();
  await new Promise((res) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete('media:' + id); tx.oncomplete = res; tx.onerror = res; });
  mediaUrls.delete(id);
}
export async function mediaUrl(id) {
  if (mediaUrls.has(id)) return mediaUrls.get(id);
  const b = await getMedia(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  mediaUrls.set(id, u);
  return u;
}
