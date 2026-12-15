import { state, mutate, mk, touch, byId, putMedia, deleteMedia, mediaUrl } from '../store.js';
import { h, dayKey, todayKey, addDays, weekStart, fmtDay, fmtTime, fmtClock, num, parseNum, haptic, nowIso, toLocalInput, fromLocalInput, uid, sum, dayRange } from '../util.js';
import { route, rerender, page, iconBtn, go, section, card, empty, segmented, stepper, sheet, sheetHeader, confirmDialog, toast, field, rating, onTick, chips } from '../ui.js';
import { activeWorkout, finishedWorkouts, startWorkout, addSet, deleteSet, finishWorkout, discardWorkout, deleteWorkout, saveRun, lastSessionSets, exerciseHistory } from '../data.js';
import { workoutVolume, pace, epley, PR_LABELS } from '../calc.js';
import { lineChart, barChart } from '../charts.js';
import { muscleMap, MUSCLES, EQUIPMENT, MEASURE } from '../musclemap.js';

const exName = (id) => byId('exercises', id)?.name || 'Törölt gyakorlat';
const fmtW = (v) => num(v, 2) + ' kg';

export function fmtSet(s, ex) {
  const mt = ex?.measureType || 'weightReps';
  if (mt === 'weightReps') return `${num(s.weightKg, 2)} kg × ${s.reps}`;
  if (mt === 'reps') return `${s.reps} ism.`;
  if (mt === 'duration') return fmtClock(s.durationSeconds);
  return `${num(s.distanceKm, 2)} km · ${fmtClock(s.durationSeconds)}`;
}
const fmtPace = (p) => (p == null ? '–' : `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, '0')} /km`);

// ================= Bélyegkép és teljes képernyős nézet =================
function exThumb(ex, { size } = {}) {
  const box = h('button', { class: 'ex-thumb', 'aria-label': ex.name + ' ábrája', style: size ? { width: size, height: size } : null, onclick: (e) => { e.stopPropagation(); showFull(ex); } });
  if (ex.userMedia) {
    mediaUrl(ex.userMedia.id).then((u) => {
      if (!u) { box.append(muscleMap(ex, { compact: true })); return; }
      box.append(ex.userMedia.type === 'video' ? h('video', { src: u, muted: true, playsinline: true, autoplay: true, loop: true }) : h('img', { src: u, alt: '' }));
    });
  } else box.append(muscleMap(ex, { compact: true }));
  return box;
}
function showFull(ex) {
  const ov = h('div', { class: 'media-full', role: 'dialog', onclick: () => ov.remove() });
  if (ex.userMedia) {
    mediaUrl(ex.userMedia.id).then((u) => ov.append(ex.userMedia.type === 'video' ? h('video', { src: u, controls: true, autoplay: true, playsinline: true, loop: true, onclick: (e) => e.stopPropagation() }) : h('img', { src: u, alt: ex.name })));
  } else ov.append(h('div', { style: { background: 'var(--bg2)', borderRadius: '16px', padding: '16px', width: '92%' } }, h('h2', { class: 'center' }, ex.name), muscleMap(ex), ex.tips ? h('p', { class: 'small', style: { marginTop: '8px' } }, ex.tips) : null));
  document.body.append(ov);
}

// ================= Gyakorlatválasztó =================
export function pickExercise(onPick, { title = 'Gyakorlat hozzáadása' } = {}) {
  let q = '';
  const api = sheet((api) => {
    const list = state.exercises.filter((e) => !e.isArchived && e.measureType !== 'distanceTime' && e.name.toLowerCase().includes(q.toLowerCase()));
    const groups = Object.keys(MUSCLES).map((m) => [m, list.filter((e) => e.muscleGroup === m)]).filter(([, l]) => l.length);
    const inp = h('input', { class: 'input', id: 'ex-q', type: 'search', placeholder: 'Keresés', value: q, oninput: (e) => { q = e.target.value; api.render(); api.focus(); } });
    return h('div', null, sheetHeader(title, api),
      h('div', { class: 'sheet-body' }, inp,
        groups.map(([m, l]) => h('div', null, h('div', { class: 'sheet-label' }, MUSCLES[m]),
          h('div', { class: 'list' }, l.map((e) => h('button', { class: 'row', onclick: () => { api.close(); onPick(e.id); } },
            h('span', { class: 'grow' }, e.name), h('span', { class: 'meta small' }, EQUIPMENT[e.equipment])))))),
        !groups.length ? empty('Nincs találat.') : null));
  }, { tall: true });
  api.focus = () => { const i = document.getElementById('ex-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
  return api;
}

// ================= Fő oldal =================
route('/workout', () => {
  const aw = activeWorkout();
  const ws = finishedWorkouts();
  const t = todayKey();
  const wk = weekStart(t);
  const thisWeek = ws.filter((w) => dayKey(new Date(w.startedAt)) >= wk);
  const runKm = (list) => sum(list.filter((w) => w.kind === 'run').flatMap((w) => w.sets.map((s) => s.distanceKm || 0)));
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(wk, -7 * (7 - i)));
  const perWeek = weeks.map((w) => ws.filter((x) => { const k = dayKey(new Date(x.startedAt)); return k >= w && k < addDays(w, 7); }));

  return page({
    title: 'Edzés', large: true,
    actions: [iconBtn('📚', 'Gyakorlatkönyvtár', () => go('/workout/exercises'))],
    body: [
      aw ? h('button', { class: 'card', style: { width: '100%', textAlign: 'left', background: 'var(--accent)', color: '#fff' }, onclick: () => go('/workout/active') },
        h('div', { style: { fontWeight: 700 } }, 'Edzés folyamatban'), h('div', { class: 'small' }, `${aw.sets.length} sorozat · koppints a folytatáshoz`))
        : h('div', null,
          h('button', { class: 'btn block primary', style: { marginTop: 0 }, onclick: () => { startWorkout(); go('/workout/active'); } }, '▶︎ Üres edzés indítása'),
          state.templates.length ? section('Indítás sablonból', h('div', { class: 'list' }, state.templates.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((tp) => h('button', { class: 'row', onclick: () => { startWorkout(tp.id); go('/workout/active'); } },
            h('div', { class: 'grow' }, h('div', { class: 'title' }, tp.name), h('div', { class: 'sub' }, tp.items.map((i) => exName(i.exerciseId)).join(', ') || 'üres')),
            h('span', { class: 'badge blue' }, 'Indítás'))))) : null),
      h('div', { class: 'btn-row', style: { marginTop: '10px' } },
        h('button', { class: 'btn secondary', onclick: () => openRunSheet() }, '🏃 Futás rögzítése'),
        h('button', { class: 'btn secondary', onclick: () => go('/workout/templates') }, '🗂 Sablonok')),
      section('Ezen a héten', h('div', { class: 'stat-grid three' },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, String(thisWeek.length)), h('div', { class: 'l' }, 'edzés')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, num(sum(thisWeek.map((w) => workoutVolume(w.sets))) / 1000, 1)), h('div', { class: 'l' }, 'volumen (t)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, num(runKm(thisWeek), 1)), h('div', { class: 'l' }, 'futás (km)'))),
        card(h('div', { class: 'small muted' }, 'Edzések hetente'), barChart({ bars: perWeek.map((l, i) => ({ label: fmtDay(weeks[i]).replace(/^(\S+) (\d+)\.$/, (m, a, b) => a.slice(0, 3) + ' ' + b), parts: [{ value: l.filter((w) => w.kind === 'gym').length, color: 'var(--accent)' }, { value: l.filter((w) => w.kind === 'run').length, color: 'var(--green)' }] })), height: 130 }),
          h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: 'var(--accent)' } }), 'konditerem'), h('span', null, h('i', { style: { background: 'var(--green)' } }), 'futás')))),
      section(['Legutóbbi edzések', ws.length > 5 ? h('button', { class: 'link', onclick: () => go('/workout/history') }, 'Mind') : null],
        ws.length ? h('div', { class: 'list' }, ws.slice(0, 5).map(workoutRow)) : card(empty('Még nincs rögzített edzés.'))),
      section(null, h('div', { class: 'list' },
        h('button', { class: 'row', onclick: () => go('/workout/exercises') }, h('span', null, '📚'), h('span', { class: 'grow' }, 'Gyakorlatkönyvtár'), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/workout/templates') }, h('span', null, '🗂'), h('span', { class: 'grow' }, 'Edzéssablonok'), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/workout/body') }, h('span', null, '⚖️'), h('span', { class: 'grow' }, 'Testmérések'), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/workout/history') }, h('span', null, '🕘'), h('span', { class: 'grow' }, 'Teljes történet'), h('span', { class: 'chev-r' }, '›')))),
    ],
  });
});

function workoutRow(w) {
  const dur = w.endedAt ? (new Date(w.endedAt) - new Date(w.startedAt)) / 1000 : 0;
  const prs = w.sets.filter((s) => s.isPR).length;
  let sub;
  if (w.kind === 'run') { const s = w.sets[0] || {}; sub = `${num(s.distanceKm, 2)} km · ${fmtClock(s.durationSeconds)} · ${fmtPace(pace(s.distanceKm, s.durationSeconds))}`; }
  else sub = `${fmtClock(dur)} · ${w.sets.length} sorozat · ${num(workoutVolume(w.sets), 0)} kg`;
  const tp = w.templateId ? byId('templates', w.templateId)?.name : null;
  return h('button', { class: 'row', onclick: () => go('/workout/w/' + w.id) },
    h('span', null, w.kind === 'run' ? '🏃' : '🏋️'),
    h('div', { class: 'grow' }, h('div', { class: 'title' }, `${fmtDay(dayKey(new Date(w.startedAt)), { weekday: true })}${tp ? ' · ' + tp : ''}`), h('div', { class: 'sub' }, sub)),
    prs ? h('span', { class: 'pr' }, `PR ${prs}`) : null,
    h('span', { class: 'chev-r' }, '›'));
}

// ================= Edzés közben =================
const drafts = {};
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* nem kritikus */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && location.hash === '#/workout/active') keepAwake(); });

function planOf(w) {
  const items = [...(w.plan || [])];
  for (const s of w.sets) if (!items.some((i) => i.exerciseId === s.exerciseId)) items.push({ exerciseId: s.exerciseId, targetSets: null });
  return items;
}

function defaultEntry(w, ex) {
  const mine = w.sets.filter((s) => s.exerciseId === ex.id);
  const src = mine.at(-1) || lastSessionSets(ex.id, w.id)[mine.length] || lastSessionSets(ex.id, w.id)[0];
  return {
    weightKg: src?.weightKg ?? 20,
    reps: src?.reps ?? 10,
    durationSeconds: src?.durationSeconds ?? 30,
  };
}

route('/workout/active', () => {
  const w = activeWorkout();
  if (!w) return page({ title: 'Edzés', backTo: '/workout', body: [card(empty('Nincs folyamatban lévő edzés.')), h('button', { class: 'btn block primary', onclick: () => { startWorkout(); rerender(); } }, 'Üres edzés indítása')] });
  keepAwake();
  const items = planOf(w);
  const cur = Math.min(w.currentIdx ?? 0, Math.max(0, items.length - 1));
  const timer = h('span', { class: 'timer-big' });
  onTick(() => { timer.textContent = fmtClock((Date.now() - new Date(w.startedAt)) / 1000); });

  const setCur = (i) => mutate(() => { w.currentIdx = i; });
  const moveItem = (i, d) => mutate(() => { const p = planOf(w); [p[i], p[i + d]] = [p[i + d], p[i]]; w.plan = p; w.currentIdx = i + d; touch(w); });
  const removeItem = async (i) => {
    const it = items[i];
    const has = w.sets.some((s) => s.exerciseId === it.exerciseId);
    if (has && !(await confirmDialog('A gyakorlat rögzített sorozatai is törlődnek. Folytatod?'))) return;
    mutate(() => { w.plan = planOf(w).filter((_, j) => j !== i); w.sets = w.sets.filter((s) => s.exerciseId !== it.exerciseId); w.currentIdx = Math.max(0, i - 1); touch(w); });
  };
  const replaceItem = (i) => pickExercise((id) => mutate(() => { const p = planOf(w); p[i] = { ...p[i], exerciseId: id }; w.plan = p; touch(w); }), { title: 'Gyakorlat cseréje' });

  const cards = items.map((it, i) => {
    const ex = byId('exercises', it.exerciseId);
    if (!ex) return null;
    const mine = w.sets.filter((s) => s.exerciseId === ex.id).sort((a, b) => a.order - b.order);
    const prev = lastSessionSets(ex.id, w.id);
    const target = it.targetSets ? `${it.targetSets} × ${it.targetRepsMin === it.targetRepsMax ? it.targetRepsMin : `${it.targetRepsMin}–${it.targetRepsMax}`}` : null;
    const isCur = i === cur;
    const head = h('div', { class: 'ex-head' }, exThumb(ex),
      h('div', { class: 'grow' }, h('h3', null, ex.name),
        h('div', { class: 'small muted' }, [target ? 'Terv: ' + target : null, `${mine.length} kész`].filter(Boolean).join(' · '))),
      !isCur ? h('span', { class: 'chev-r muted' }, '›') : null);
    if (!isCur) return h('div', { class: 'ex-card', role: 'button', onclick: () => setCur(i) }, head);

    const key = w.id + ex.id;
    if (!drafts[key]) drafts[key] = defaultEntry(w, ex);
    const d = drafts[key];
    const mt = ex.measureType;
    const rer = () => rerender();
    let entry;
    if (mt === 'weightReps') {
      entry = h('div', { class: 'entry-grid' },
        h('div', null, h('div', { class: 'lbl' }, 'Súly (kg)'), stepper(d.weightKg, { step: ex.weightStep || 2.5, min: 0, max: 500, format: (v) => num(v, 2), label: 'Súly', onChange: (v) => { d.weightKg = v; rer(); } })),
        h('div', null, h('div', { class: 'lbl' }, 'Ismétlés'), stepper(d.reps, { step: 1, min: 0, max: 100, label: 'Ismétlés', onChange: (v) => { d.reps = v; rer(); } })));
    } else if (mt === 'reps') {
      entry = h('div', null, h('div', { class: 'lbl center small muted' }, 'Ismétlés'), stepper(d.reps, { step: 1, min: 0, max: 200, big: true, label: 'Ismétlés', onChange: (v) => { d.reps = v; rer(); } }));
    } else {
      entry = h('div', null, h('div', { class: 'lbl center small muted' }, 'Időtartam'), stepper(d.durationSeconds, { step: 5, min: 0, max: 3600, big: true, format: fmtClock, label: 'Időtartam', onChange: (v) => { d.durationSeconds = v; rer(); } }));
    }
    const doneFn = () => {
      const vals = mt === 'weightReps' ? { weightKg: d.weightKg, reps: d.reps } : mt === 'reps' ? { reps: d.reps } : { durationSeconds: d.durationSeconds };
      if ((mt !== 'duration' && !vals.reps) || (mt === 'duration' && !vals.durationSeconds)) { toast('Adj meg ismétlést vagy időt.'); return; }
      const set = addSet(w, ex.id, vals);
      haptic(20);
      const restSec = ex.defaultRestSeconds || state.settings.defaultRestSeconds;
      mutate((s) => {
        s.ui.rest = { endsAt: new Date(Date.now() + restSec * 1000).toISOString(), workoutId: w.id, notified: false, total: restSec };
        if (it.targetSets && mine.length + 1 >= it.targetSets && i < items.length - 1) w.currentIdx = i + 1;
      });
      if (set.isPR) toast('🏆 Új rekord: ' + set.prTypes.map((p) => PR_LABELS[p]).join(', '), { ms: 3500 });
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    };

    return h('div', { class: 'ex-card current' }, head,
      prev.length ? h('div', { class: 'prev-sets' }, 'Előző alkalom: ' + prev.map((s) => fmtSet(s, ex)).join(', ')) : h('div', { class: 'prev-sets' }, 'Első alkalom ezzel a gyakorlattal.'),
      ex.tips ? h('div', { class: 'prev-sets' }, '💡 ' + ex.tips) : null,
      mine.length ? h('div', { class: 'set-list' }, mine.map((s, j) => h('div', { class: 'set-item' },
        h('span', { class: 'n' }, String(j + 1)), h('span', { class: 'grow' }, fmtSet(s, ex)), s.isPR ? h('span', { class: 'pr', title: s.prTypes.map((p) => PR_LABELS[p]).join(', ') }, 'PR') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Sorozat törlése', style: { color: 'var(--text3)' }, onclick: async () => { if (await confirmDialog('Törlöd ezt a sorozatot?')) deleteSet(w, s.id); } }, '✕')))) : null,
      h('div', { class: 'entry' }, entry, h('button', { class: 'btn block green done-btn', onclick: doneFn }, `✓ Kész – ${mine.length + 1}. sorozat`)),
      h('div', { class: 'flex', style: { justifyContent: 'space-between', marginTop: '6px' } },
        h('button', { class: 'link small', disabled: i === 0, onclick: () => moveItem(i, -1) }, '▲ Feljebb'),
        h('button', { class: 'link small', disabled: i === items.length - 1, onclick: () => moveItem(i, 1) }, '▼ Lejjebb'),
        h('button', { class: 'link small', onclick: () => replaceItem(i) }, '⇄ Csere'),
        h('button', { class: 'link small danger', onclick: () => removeItem(i) }, 'Eltávolítás')));
  });

  // Pihenőidő-panel
  const r = state.ui.rest && state.ui.rest.workoutId === w.id ? state.ui.rest : null;
  let restPanel = null;
  if (r) {
    const clock = h('div', { class: 'clock' });
    restPanel = h('div', { class: 'rest-panel' },
      h('button', { class: 'btn small secondary', onclick: () => adjustRest(-15) }, '−15'),
      clock,
      h('button', { class: 'btn small secondary', onclick: () => adjustRest(15) }, '+15'),
      h('button', { class: 'btn small secondary', onclick: () => mutate((s) => { s.ui.rest = null; }) }, 'Kihagy'));
    const upd = () => {
      const left = (new Date(r.endsAt) - Date.now()) / 1000;
      restPanel.classList.toggle('over', left <= 0);
      clock.textContent = left > 0 ? fmtClock(left) : 'Mehet! +' + fmtClock(-left);
    };
    upd(); onTick(upd);
  }

  return page({
    title: 'Edzés', backTo: '/workout',
    actions: [timer],
    body: [
      restPanel,
      items.length ? cards : card(empty('Adj hozzá egy gyakorlatot az indításhoz.')),
      h('button', { class: 'btn block secondary', onclick: () => pickExercise((id) => mutate(() => { const p = planOf(w); p.push({ exerciseId: id, targetSets: null }); w.plan = p; w.currentIdx = p.length - 1; touch(w); })) }, '＋ Gyakorlat hozzáadása'),
      h('button', { class: 'btn block primary', onclick: () => openFinishSheet(w) }, 'Edzés befejezése'),
    ],
  });
});

function adjustRest(d) {
  mutate((s) => {
    const r = s.ui.rest; if (!r) return;
    const end = new Date(r.endsAt).getTime() + d * 1000;
    r.endsAt = new Date(Math.max(Date.now(), end)).toISOString();
    r.notified = false;
  });
}

function openFinishSheet(w) {
  const d = { note: w.note || '', rating: w.rating ?? null };
  const dur = (Date.now() - new Date(w.startedAt)) / 1000;
  const prs = w.sets.filter((s) => s.isPR);
  sheet((api) => h('div', null,
    sheetHeader('Edzés vége', api),
    h('div', { class: 'sheet-body' },
      h('div', { class: 'stat-grid' },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, fmtClock(dur)), h('div', { class: 'l' }, 'időtartam')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, num(workoutVolume(w.sets), 0)), h('div', { class: 'l' }, 'össz volumen (kg)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, String(w.sets.length)), h('div', { class: 'l' }, 'sorozat')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, String(prs.length)), h('div', { class: 'l' }, 'új rekord'))),
      prs.length ? h('div', { class: 'list', style: { marginTop: '10px' } }, prs.map((s) => h('div', { class: 'row' }, h('span', { class: 'pr' }, 'PR'), h('div', { class: 'grow' }, h('div', null, exName(s.exerciseId)), h('div', { class: 'sub' }, fmtSet(s, byId('exercises', s.exerciseId)) + ' · ' + s.prTypes.map((p) => PR_LABELS[p]).join(', ')))))) : null,
      h('div', { class: 'sheet-label' }, 'Hogy érezted magad?'),
      rating(d.rating, (v) => { d.rating = v; api.render(); }),
      h('div', { class: 'sheet-label' }, 'Jegyzet'),
      h('textarea', { class: 'input', placeholder: 'opcionális', oninput: (e) => { d.note = e.target.value; } }, d.note),
      h('button', { class: 'btn block primary', onclick: () => {
        if (!w.sets.length) { toast('Nincs rögzített sorozat. Elvetheted az edzést.'); return; }
        finishWorkout(w, d); api.close(); go('/workout/w/' + w.id, { replace: true }); toast('Edzés mentve 💪');
      } }, 'Mentés'),
      h('button', { class: 'btn block ghost-danger', onclick: async () => {
        api.close();
        if (await confirmDialog('Elveted az edzést? A rögzített sorozatok törlődnek.', { ok: 'Elvetés' })) { discardWorkout(w); go('/workout', { replace: true }); }
      } }, 'Edzés elvetése'),
    )), { tall: true });
}

// ================= Futás =================
export function openRunSheet() {
  const d = { startedAt: nowIso(), km: '', h: 0, m: 30, s: 0, note: '' };
  sheet((api) => {
    const secs = d.h * 3600 + d.m * 60 + d.s;
    const km = parseNum(d.km);
    const paceEl = h('div', { class: 'v' }, fmtPace(pace(km, secs)));
    const upd = () => { paceEl.textContent = fmtPace(pace(parseNum(d.km), d.h * 3600 + d.m * 60 + d.s)); };
    const numIn = (k, label, max) => h('label', { class: 'grow' }, h('span', { class: 'small muted' }, label),
      h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 0, max, value: String(d[k]), oninput: (e) => { d[k] = Math.max(0, Math.min(max, parseInt(e.target.value || '0', 10))); upd(); } }));
    return h('div', null, sheetHeader('Futás rögzítése', api),
      h('div', { class: 'sheet-body' },
        field('Táv (km)', h('input', { class: 'input big', inputmode: 'decimal', placeholder: '5,0', value: d.km, oninput: (e) => { d.km = e.target.value; upd(); } })),
        h('div', { class: 'field-label' }, 'Idő'),
        h('div', { class: 'flex' }, numIn('h', 'óra', 23), numIn('m', 'perc', 59), numIn('s', 'mp', 59)),
        h('div', { class: 'stat', style: { marginTop: '12px' } }, paceEl, h('div', { class: 'l' }, 'tempó')),
        field('Időpont', h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(d.startedAt), onchange: (e) => { if (e.target.value) d.startedAt = fromLocalInput(e.target.value); } })),
        field('Jegyzet', h('input', { class: 'input', value: d.note, oninput: (e) => { d.note = e.target.value; } })),
        h('button', { class: 'btn block primary', onclick: () => {
          const k = parseNum(d.km), t = d.h * 3600 + d.m * 60 + d.s;
          if (!k || k <= 0 || !t) { toast('Add meg a távot és az időt.'); return; }
          saveRun({ startedAt: d.startedAt, distanceKm: k, durationSeconds: t, note: d.note });
          api.close(); toast(`Futás mentve: ${num(k, 2)} km, ${fmtPace(pace(k, t))}`);
        } }, 'Mentés')));
  }, { tall: true });
}

// ================= Történet =================
route('/workout/history', () => {
  const ws = finishedWorkouts();
  const byMonth = new Map();
  for (const w of ws) { const m = dayKey(new Date(w.startedAt)).slice(0, 7); if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(w); }
  return page({
    title: 'Edzéstörténet', backTo: '/workout',
    body: ws.length ? [...byMonth].map(([m, l]) => section(m.replace('-', '. '), h('div', { class: 'list' }, l.map(workoutRow)))) : card(empty('Még nincs rögzített edzés.')),
  });
});

route('/workout/w/:id', ({ id }) => {
  const w = byId('workouts', id);
  if (!w) return page({ title: 'Edzés', backTo: '/workout', body: empty('Nem található.') });
  const groups = [];
  for (const s of w.sets.slice().sort((a, b) => a.order - b.order)) {
    let g = groups.find((x) => x.id === s.exerciseId);
    if (!g) { g = { id: s.exerciseId, sets: [] }; groups.push(g); }
    g.sets.push(s);
  }
  const dur = w.endedAt ? (new Date(w.endedAt) - new Date(w.startedAt)) / 1000 : 0;
  return page({
    title: w.kind === 'run' ? 'Futás' : 'Edzés', backTo: '/workout/history',
    body: [
      h('p', { class: 'center muted' }, `${fmtDay(dayKey(new Date(w.startedAt)), { weekday: true })}, ${fmtTime(w.startedAt)}`),
      h('div', { class: 'stat-grid three', style: { marginTop: '10px' } },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, fmtClock(dur)), h('div', { class: 'l' }, 'időtartam')),
        w.kind === 'run'
          ? h('div', { class: 'stat' }, h('div', { class: 'v' }, num(w.sets[0]?.distanceKm, 2)), h('div', { class: 'l' }, 'km'))
          : h('div', { class: 'stat' }, h('div', { class: 'v' }, num(workoutVolume(w.sets), 0)), h('div', { class: 'l' }, 'volumen (kg)')),
        w.kind === 'run'
          ? h('div', { class: 'stat' }, h('div', { class: 'v' }, fmtPace(pace(w.sets[0]?.distanceKm, w.sets[0]?.durationSeconds))), h('div', { class: 'l' }, 'tempó'))
          : h('div', { class: 'stat' }, h('div', { class: 'v' }, String(w.sets.length)), h('div', { class: 'l' }, 'sorozat'))),
      w.kind === 'gym' ? groups.map((g) => {
        const ex = byId('exercises', g.id);
        return section(null, h('button', { class: 'card', style: { width: '100%', textAlign: 'left' }, onclick: () => ex && go('/workout/exercises/' + ex.id) },
          h('div', { style: { fontWeight: 600 } }, ex?.name || 'Törölt gyakorlat'),
          g.sets.map((s, j) => h('div', { class: 'set-item' }, h('span', { class: 'n' }, String(j + 1)), h('span', { class: 'grow' }, fmtSet(s, ex)),
            s.isPR ? h('span', { class: 'pr' }, 'PR') : null))));
      }) : null,
      w.rating || w.note ? section('Értékelés', card(w.rating ? h('div', null, '★'.repeat(w.rating) + '☆'.repeat(5 - w.rating)) : null, w.note ? h('p', { style: { marginTop: '6px' } }, w.note) : null)) : null,
      h('button', { class: 'btn block ghost-danger', onclick: async () => {
        if (await confirmDialog('Törlöd ezt az edzést? Ha aznap nincs másik edzés, az automatikus szokáspipa is eltűnik.')) { deleteWorkout(w.id); go('/workout/history', { replace: true }); }
      } }, 'Edzés törlése'),
    ],
  });
});

// ================= Gyakorlatkönyvtár =================
let exQuery = '';
let showArchivedEx = false;
route('/workout/exercises', () => {
  const q = exQuery.toLowerCase();
  const list = state.exercises.filter((e) => (showArchivedEx || !e.isArchived) && e.name.toLowerCase().includes(q));
  const groups = Object.keys(MUSCLES).map((m) => [m, list.filter((e) => e.muscleGroup === m)]).filter(([, l]) => l.length);
  return page({
    title: 'Gyakorlatok', backTo: '/workout',
    actions: [iconBtn('＋', 'Új gyakorlat', () => go('/workout/exercises/edit/new'))],
    body: [
      h('input', { class: 'input search', id: 'exlib-q', type: 'search', placeholder: 'Keresés', value: exQuery, oninput: (e) => { exQuery = e.target.value; rerender(); } }),
      groups.map(([m, l]) => section(MUSCLES[m], h('div', { class: 'list' }, l.map((e) => h('button', { class: 'row', onclick: () => go('/workout/exercises/' + e.id) },
        exThumb(e, { size: '40px' }),
        h('div', { class: 'grow' }, h('div', { class: 'title' + (e.isArchived ? ' muted' : '') }, e.name), h('div', { class: 'sub' }, `${EQUIPMENT[e.equipment]} · ${MEASURE[e.measureType]}`)),
        h('span', { class: 'chev-r' }, '›')))))),
      h('button', { class: 'link', onclick: () => { showArchivedEx = !showArchivedEx; rerender(); } }, showArchivedEx ? 'Archiváltak elrejtése' : 'Archiváltak mutatása'),
    ],
  });
});

let exChart = 'maxWeight';
route('/workout/exercises/:id', ({ id }) => {
  const ex = byId('exercises', id);
  if (!ex) return page({ title: 'Gyakorlat', backTo: '/workout/exercises', body: empty('Nem található.') });
  const hist = exerciseHistory(ex.id);
  const opts = ex.measureType === 'weightReps' ? [['maxWeight', 'Max súly'], ['e1rm', 'Becsült 1RM'], ['volume', 'Volumen']]
    : ex.measureType === 'reps' ? [['maxReps', 'Max ismétlés']] : ex.measureType === 'duration' ? [['maxDuration', 'Max idő']] : [];
  if (!opts.some((o) => o[0] === exChart)) exChart = opts[0]?.[0];
  const days = hist.map((x) => x.date);
  const uniqDays = [...new Set(days)];
  const values = new Map(hist.map((x) => [x.date, x[exChart]]));
  const best = ex.measureType === 'weightReps' && hist.length ? {
    w: Math.max(...hist.map((x) => x.maxWeight)), e: Math.max(...hist.map((x) => x.e1rm)),
  } : null;
  const media = exThumb(ex, { size: '100%' });
  media.style.aspectRatio = '4/3';
  media.style.height = 'auto';
  return page({
    title: ex.name, backTo: '/workout/exercises',
    actions: [h('button', { class: 'link', onclick: () => go('/workout/exercises/edit/' + ex.id) }, 'Szerkesztés')],
    body: [
      ex.userMedia ? media : null,
      card(muscleMap(ex)),
      h('p', { class: 'center small muted', style: { marginTop: '8px' } }, `${EQUIPMENT[ex.equipment]} · ${MEASURE[ex.measureType]} · pihenő ${fmtClock(ex.defaultRestSeconds || state.settings.defaultRestSeconds)}`),
      ex.tips ? section('Végrehajtási tippek', card(h('p', null, ex.tips))) : null,
      best ? h('div', { class: 'stat-grid', style: { marginTop: '12px' } },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, fmtW(best.w)), h('div', { class: 'l' }, 'legnagyobb súly')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, fmtW(best.e)), h('div', { class: 'l' }, 'legjobb becsült 1RM (Epley)'))) : null,
      opts.length ? section('Fejlődés', card(
        opts.length > 1 ? segmented(opts, exChart, (v) => { exChart = v; rerender(); }) : null,
        h('div', { class: 'spacer' }),
        uniqDays.length ? lineChart({ days: uniqDays, series: [{ values, color: 'var(--accent)' }], yFormat: (v) => exChart === 'maxDuration' ? fmtClock(v) : num(v, 0) }) : h('div', { class: 'chart-empty' }, 'Még nincs adat ehhez a gyakorlathoz.'))) : null,
      hist.length ? section('Alkalmak', h('div', { class: 'list' }, hist.slice().reverse().slice(0, 20).map((x) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, fmtDay(x.date, { full: true })),
        h('span', { class: 'meta' }, ex.measureType === 'weightReps' ? `${fmtW(x.maxWeight)} · 1RM ${num(x.e1rm, 1)}` : ex.measureType === 'reps' ? `${x.maxReps} ism.` : fmtClock(x.maxDuration)))))) : null,
    ],
  });
});

route('/workout/exercises/edit/:id', ({ id }) => {
  const existing = id === 'new' ? null : byId('exercises', id);
  const d = existing ? JSON.parse(JSON.stringify(existing)) : {
    name: '', muscleGroup: 'chest', secondaryMuscles: [], equipment: 'barbell', measureType: 'weightReps',
    defaultRestSeconds: state.settings.defaultRestSeconds, weightStep: 2.5, tips: '', userMedia: null, isArchived: false, builtin: false,
  };
  let pendingMedia = null; // { blob, type } vagy 'remove'
  const box = h('div');
  const r = () => box.replaceChildren(
    field('Név', h('input', { class: 'input', id: 'ex-name', value: d.name, oninput: (e) => { d.name = e.target.value; } })),
    field('Fő izomcsoport', h('select', { class: 'input', onchange: (e) => { d.muscleGroup = e.target.value; d.secondaryMuscles = d.secondaryMuscles.filter((m) => m !== d.muscleGroup); r(); } },
      Object.entries(MUSCLES).map(([k, v]) => h('option', { value: k, selected: d.muscleGroup === k ? true : null }, v)))),
    field('Másodlagos izmok', chips(Object.entries(MUSCLES).filter(([k]) => k !== d.muscleGroup).map(([k, v]) => ({ id: k, name: v })), new Set(d.secondaryMuscles),
      (k) => { d.secondaryMuscles = d.secondaryMuscles.includes(k) ? d.secondaryMuscles.filter((x) => x !== k) : [...d.secondaryMuscles, k]; r(); })),
    card(muscleMap(d)),
    h('div', { class: 'spacer' }),
    field('Eszköz', h('select', { class: 'input', onchange: (e) => { d.equipment = e.target.value; } }, Object.entries(EQUIPMENT).map(([k, v]) => h('option', { value: k, selected: d.equipment === k ? true : null }, v)))),
    field('Mérés típusa', h('select', { class: 'input', onchange: (e) => { d.measureType = e.target.value; r(); } }, Object.entries(MEASURE).map(([k, v]) => h('option', { value: k, selected: d.measureType === k ? true : null }, v)))),
    h('div', { class: 'list', style: { marginBottom: '12px' } },
      h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Pihenőidő'), stepper(d.defaultRestSeconds, { step: 15, min: 0, max: 600, format: fmtClock, onChange: (v) => { d.defaultRestSeconds = v; r(); } })),
      d.measureType === 'weightReps' ? h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Súlylépés'),
        h('select', { onchange: (e) => { d.weightStep = parseFloat(e.target.value); } }, [0.5, 1, 1.25, 2, 2.5, 5].map((v) => h('option', { value: v, selected: d.weightStep === v ? true : null }, num(v, 2) + ' kg')))) : null),
    field('Végrehajtási tippek', h('textarea', { class: 'input', placeholder: 'pl. homorított hát, könyök 45°-ban', oninput: (e) => { d.tips = e.target.value; } }, d.tips || '')),
    field('Saját kép vagy videó', h('div', null,
      h('input', { type: 'file', accept: 'image/*,video/*', class: 'input', onchange: async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        if (f.type.startsWith('video/')) {
          if (f.size > 60 * 1024 * 1024) { toast('A videó legfeljebb 60 MB lehet.'); return; }
          pendingMedia = { blob: f, type: 'video' };
        } else pendingMedia = { blob: await shrinkImage(f), type: 'image' };
        toast('Kiválasztva – mentéskor kerül a gyakorlathoz.');
      } }),
      (d.userMedia && pendingMedia !== 'remove') ? h('button', { class: 'link danger', onclick: () => { pendingMedia = 'remove'; r(); } }, 'Saját média eltávolítása') : null),
    'Felülírja a beépített izomtérképet a bélyegképen.'),
    existing ? h('button', { class: 'btn block secondary', onclick: () => { mutate(() => { touch(existing).isArchived = !existing.isArchived; }); go('/workout/exercises', { replace: true }); } }, existing.isArchived ? 'Visszaállítás' : 'Archiválás') : null,
  );
  r();
  const saveFn = async () => {
    if (!d.name.trim()) { toast('Adj nevet a gyakorlatnak.'); return; }
    let target = existing;
    if (pendingMedia === 'remove' && d.userMedia) { await deleteMedia(d.userMedia.id); d.userMedia = null; }
    else if (pendingMedia && pendingMedia !== 'remove') {
      if (d.userMedia) await deleteMedia(d.userMedia.id);
      const mid = uid();
      await putMedia(mid, pendingMedia.blob);
      d.userMedia = { id: mid, type: pendingMedia.type };
    }
    mutate((s) => {
      if (target) Object.assign(touch(target), d, { name: d.name.trim() });
      else { target = mk({ ...d, name: d.name.trim() }); s.exercises.push(target); }
    });
    go('/workout/exercises/' + target.id, { replace: true });
  };
  return page({
    title: existing ? 'Gyakorlat szerkesztése' : 'Új gyakorlat', backTo: existing ? '/workout/exercises/' + existing.id : '/workout/exercises',
    actions: [h('button', { class: 'link', style: { fontWeight: 600 }, onclick: saveFn }, 'Mentés')],
    body: [box, h('button', { class: 'btn block primary', onclick: saveFn }, 'Mentés')],
  });
});

// Kép kicsinyítése (max. 1200 px, JPEG), hogy kevés helyet foglaljon
function shrinkImage(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => resolve(b || file), 'image/jpeg', 0.85);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

// ================= Sablonok =================
route('/workout/templates', () => page({
  title: 'Edzéssablonok', backTo: '/workout',
  actions: [iconBtn('＋', 'Új sablon', () => go('/workout/templates/new'))],
  body: state.templates.length ? h('div', { class: 'list' }, state.templates.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((tp) => h('button', { class: 'row', onclick: () => go('/workout/templates/' + tp.id) },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, tp.name), h('div', { class: 'sub' }, `${tp.items.length} gyakorlat`)), h('span', { class: 'chev-r' }, '›'))))
    : [card(empty('Még nincs sablon. Hozz létre egyet, pl. „Felsőtest A”.')), h('button', { class: 'btn block primary', onclick: () => go('/workout/templates/new') }, 'Új sablon')],
}));

route('/workout/templates/:id', ({ id }) => {
  const existing = id === 'new' ? null : byId('templates', id);
  if (!existing && id !== 'new') return page({ title: 'Sablon', backTo: '/workout/templates', body: empty('Nem található.') });
  const d = existing ? JSON.parse(JSON.stringify(existing)) : { name: '', items: [] };
  const box = h('div');
  const r = () => box.replaceChildren(
    field('Név', h('input', { class: 'input', value: d.name, placeholder: 'pl. Felsőtest A', oninput: (e) => { d.name = e.target.value; } })),
    d.items.length ? d.items.map((it, i) => card(
      h('div', { class: 'flex' }, h('b', { class: 'grow' }, exName(it.exerciseId)),
        h('button', { class: 'icon-btn', 'aria-label': 'Feljebb', disabled: i === 0, onclick: () => { [d.items[i - 1], d.items[i]] = [d.items[i], d.items[i - 1]]; r(); } }, '▲'),
        h('button', { class: 'icon-btn', 'aria-label': 'Lejjebb', disabled: i === d.items.length - 1, onclick: () => { [d.items[i + 1], d.items[i]] = [d.items[i], d.items[i + 1]]; r(); } }, '▼'),
        h('button', { class: 'icon-btn', 'aria-label': 'Eltávolítás', style: { color: 'var(--red)' }, onclick: () => { d.items.splice(i, 1); r(); } }, '✕')),
      h('div', { class: 'form-row', style: { padding: '4px 0', background: 'none' } }, h('span', { class: 'lbl small' }, 'Sorozat'), stepper(it.targetSets, { min: 1, max: 10, onChange: (v) => { it.targetSets = v; r(); } })),
      h('div', { class: 'form-row', style: { padding: '4px 0', background: 'none' } }, h('span', { class: 'lbl small' }, 'Ismétlés min.'), stepper(it.targetRepsMin, { min: 1, max: 50, onChange: (v) => { it.targetRepsMin = v; if (it.targetRepsMax < v) it.targetRepsMax = v; r(); } })),
      h('div', { class: 'form-row', style: { padding: '4px 0', background: 'none' } }, h('span', { class: 'lbl small' }, 'Ismétlés max.'), stepper(it.targetRepsMax, { min: 1, max: 50, onChange: (v) => { it.targetRepsMax = v; if (it.targetRepsMin > v) it.targetRepsMin = v; r(); } })),
    )) : card(empty('Adj hozzá gyakorlatokat.')),
    h('button', { class: 'btn block secondary', onclick: () => pickExercise((exId) => { d.items.push({ id: uid(), exerciseId: exId, targetSets: 3, targetRepsMin: 8, targetRepsMax: 12 }); r(); }) }, '＋ Gyakorlat'),
  );
  r();
  const saveFn = () => {
    if (!d.name.trim()) { toast('Adj nevet a sablonnak.'); return; }
    d.items.forEach((it, i) => { it.order = i; });
    mutate((s) => {
      if (existing) Object.assign(touch(existing), { name: d.name.trim(), items: d.items });
      else s.templates.push(mk({ name: d.name.trim(), items: d.items, sortOrder: s.templates.length }));
    });
    go('/workout/templates', { replace: true });
  };
  return page({
    title: existing ? 'Sablon szerkesztése' : 'Új sablon', backTo: '/workout/templates',
    actions: [h('button', { class: 'link', style: { fontWeight: 600 }, onclick: saveFn }, 'Mentés')],
    body: [box, h('button', { class: 'btn block primary', onclick: saveFn }, 'Mentés'),
      existing ? h('button', { class: 'btn block secondary', onclick: () => { saveFn(); if (!activeWorkout()) { startWorkout(existing.id); go('/workout/active'); } else toast('Már fut egy edzés.'); } }, '▶︎ Indítás') : null,
      existing ? h('button', { class: 'btn block ghost-danger', onclick: async () => {
        if (await confirmDialog(`Törlöd a(z) „${existing.name}” sablont? A korábbi edzések megmaradnak.`)) { mutate((s) => { s.templates = s.templates.filter((x) => x.id !== existing.id); }); go('/workout/templates', { replace: true }); }
      } }, 'Sablon törlése') : null],
  });
});

// ================= Testmérések =================
route('/workout/body', () => {
  const list = state.bodyMeasurements.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  const d = { date: todayKey(), weight: '', waist: '' };
  const asc = list.slice().reverse();
  const days = asc.length ? dayRange(asc[0].date, todayKey()) : [];
  const wMap = new Map(asc.filter((m) => m.weightKg != null).map((m) => [m.date, m.weightKg]));
  const cMap = new Map(asc.filter((m) => m.waistCm != null).map((m) => [m.date, m.waistCm]));
  return page({
    title: 'Testmérések', backTo: '/workout',
    body: [
      card(
        h('div', { class: 'flex' },
          field('Testsúly (kg)', h('input', { class: 'input', inputmode: 'decimal', placeholder: '80,5', oninput: (e) => { d.weight = e.target.value; } })),
          field('Derékbőség (cm)', h('input', { class: 'input', inputmode: 'decimal', placeholder: '85', oninput: (e) => { d.waist = e.target.value; } }))),
        field('Dátum', h('input', { class: 'input', type: 'date', value: d.date, max: todayKey(), onchange: (e) => { d.date = e.target.value; } })),
        h('button', { class: 'btn block primary', onclick: () => {
          const w = parseNum(d.weight), c = parseNum(d.waist);
          if (w == null && c == null) { toast('Adj meg legalább egy értéket.'); return; }
          mutate((s) => {
            const ex = s.bodyMeasurements.find((m) => m.date === d.date);
            if (ex) { touch(ex); if (w != null) ex.weightKg = w; if (c != null) ex.waistCm = c; }
            else s.bodyMeasurements.push(mk({ date: d.date, weightKg: w, waistCm: c }));
          });
          toast('Mérés mentve');
        } }, 'Mentés')),
      wMap.size ? section('Testsúly', card(lineChart({ days, series: [{ values: wMap, color: 'var(--accent)', dots: true }], yFormat: (v) => num(v, 1) }))) : null,
      cMap.size ? section('Derékbőség', card(lineChart({ days, series: [{ values: cMap, color: 'var(--orange)' }], yFormat: (v) => num(v, 0) }))) : null,
      list.length ? section('Mérések', h('div', { class: 'list' }, list.map((m) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, fmtDay(m.date, { full: true })),
        h('span', { class: 'meta' }, [m.weightKg != null ? num(m.weightKg, 1) + ' kg' : null, m.waistCm != null ? num(m.waistCm, 1) + ' cm' : null].filter(Boolean).join(' · ')),
        h('button', { class: 'icon-btn', 'aria-label': 'Törlés', style: { color: 'var(--text3)' }, onclick: async () => { if (await confirmDialog('Törlöd ezt a mérést?')) mutate((s) => { s.bodyMeasurements = s.bodyMeasurements.filter((x) => x.id !== m.id); }); } }, '✕'))))) : null,
    ],
  });
});

export { epley };
