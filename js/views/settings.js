import { state, mutate, mk, touch, byId, replaceState, getMedia, putMedia, SCHEMA_VERSION } from '../store.js';
import { h, todayKey, num, nowIso, dayKey, fmtClock } from '../util.js';
import { route, rerender, page, go, section, card, empty, stepper, confirmDialog, toast, promptDialog } from '../ui.js';
import { generateSample, deleteSample, hasSample } from '../sample.js';
import { pace } from '../calc.js';

const toggle = (checked, onChange, label) => h('input', { type: 'checkbox', class: 'toggle', checked, 'aria-label': label, onchange: (e) => onChange(e.target.checked) });

route('/settings', () => {
  const st = state.settings;
  const set = (patch) => mutate((s) => Object.assign(s.settings, patch));
  const rowBtn = (ico, label, path, meta) => h('button', { class: 'row', onclick: () => go(path) }, h('span', null, ico), h('span', { class: 'grow' }, label), meta ? h('span', { class: 'meta' }, meta) : null, h('span', { class: 'chev-r' }, '›'));
  return page({
    title: 'Beállítások', backTo: '/',
    body: [
      section('Esti check-in', h('div', { class: 'list' },
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Emlékeztető'), toggle(st.checkInReminderOn, (v) => set({ checkInReminderOn: v }), 'Emlékeztető')),
        st.checkInReminderOn ? h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Időpont'), h('input', { type: 'time', value: st.checkInReminderTime, onchange: (e) => e.target.value && set({ checkInReminderTime: e.target.value }) })) : null),
      h('p', { class: 'hint' }, 'Webappként az iPhone nem tud időzített értesítést küldeni szerver nélkül, ezért az emlékeztető az appban jelenik meg: az időpont után a Ma képernyő kiemeli a check-in kártyát, ha még nincs kitöltve.')),
      section('Edzés', h('div', { class: 'list' },
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Alap pihenőidő'), stepper(st.defaultRestSeconds, { step: 15, min: 15, max: 600, format: fmtClock, onChange: (v) => set({ defaultRestSeconds: v }) })))),
      section('Rendszeres alvás', h('div', { class: 'list' },
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Célzott lefekvés'), h('input', { type: 'time', value: st.targetBedTime, onchange: (e) => e.target.value && set({ targetBedTime: e.target.value }) })),
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Célzott ébredés'), h('input', { type: 'time', value: st.targetWakeTime, onchange: (e) => e.target.value && set({ targetWakeTime: e.target.value }) })),
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Tűrés (perc)'), stepper(st.sleepToleranceMinutes, { step: 5, min: 5, max: 120, onChange: (v) => set({ sleepToleranceMinutes: v }) })))),
      section('Listák', h('div', { class: 'list' },
        rowBtn('💭', 'Érzelmek', '/settings/list/emotions', String(state.emotions.length)),
        rowBtn('🫀', 'Testi érzetek', '/settings/list/sensations', String(state.sensations.length)),
        rowBtn('🏷', 'Helyzetek', '/settings/list/contexts', String(state.contexts.length)),
        rowBtn('🌿', 'Mentes – követett tételek', '/settings/avoid', String(state.avoidItems.filter((a) => a.isActive).length)),
        rowBtn('🩺', 'Figyelt tünetek', '/settings/symptoms', String(state.symptoms.filter((a) => a.isActive).length)))),
      section('Mentés és visszaállítás', h('div', { class: 'list' },
        h('button', { class: 'row', onclick: exportJson }, h('span', null, '⬆️'), h('span', { class: 'grow' }, 'Teljes export (JSON)')),
        h('button', { class: 'row', onclick: () => go('/settings/csv') }, h('span', null, '📄'), h('span', { class: 'grow' }, 'Export modulonként (CSV)'), h('span', { class: 'chev-r' }, '›')),
        h('label', { class: 'row', style: { cursor: 'pointer' } }, h('span', null, '⬇️'), h('span', { class: 'grow' }, 'Visszaállítás JSON-ból'),
          h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importJson(f); } }))),
      h('p', { class: 'hint' }, 'Az adatok csak ezen a telefonon vannak. Készíts rendszeresen exportot, és mentsd a Fájlokba vagy küldd el AirDroppal.'),
      h('p', { class: 'hint', id: 'storage-info' }, '')),
      section('Fejlesztői', h('div', { class: 'list' },
        h('button', { class: 'row', onclick: async () => {
          if (hasSample(state) && !(await confirmDialog('Már van mintaadat. Hozzáadsz még 60 napnyit?', { ok: 'Hozzáadás', danger: false }))) return;
          generateSample(60); toast('60 napnyi mintaadat létrehozva');
        } }, h('span', null, '🧪'), h('span', { class: 'grow' }, '60 napnyi mintaadat generálása')),
        h('button', { class: 'row', onclick: async () => {
          if (await confirmDialog('Törlöd az összes mintaadatot? A saját bejegyzéseid megmaradnak.')) { deleteSample(); toast('Mintaadatok törölve'); }
        } }, h('span', null, '🗑'), h('span', { class: 'grow', style: { color: 'var(--red)' } }, 'Mintaadatok törlése')))),
      section('Alkalmazás', h('div', { class: 'list' },
        h('button', { class: 'row', onclick: forceUpdate }, h('span', null, '🔄'), h('span', { class: 'grow' }, 'Frissítés keresése'), h('span', { class: 'meta' }, APP_VERSION)))),
      h('p', { class: 'hint' }, 'Letölti az app legfrissebb változatát. Az adataid megmaradnak.'),
      h('p', { class: 'hint center', style: { marginTop: '24px' } }, `Életkövető · ${APP_VERSION} · adatséma v${SCHEMA_VERSION}`),
    ],
  });
});

export const APP_VERSION = '2026.12.17-4';

// Programfájlok újratöltése: a gyorsítótár törlése (az adatok az IndexedDB-ben maradnak)
async function forceUpdate() {
  toast('Frissítés…');
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = (await caches?.keys?.()) || [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch (e) { console.warn(e); }
  location.replace(location.pathname + '?v=' + Date.now() + '#/settings');
}

// Tárhely-információ (aszinkron)
async function storageInfo() {
  const el = document.getElementById('storage-info');
  if (!el || !navigator.storage?.estimate) return;
  const [est, persisted] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.() ?? false]);
  el.textContent = `Felhasznált tárhely: ${num((est.usage || 0) / 1048576, 1)} MB${persisted ? ' · tartós tárolás engedélyezve' : ''}.`;
}
window.addEventListener('hashchange', () => { if (location.hash === '#/settings') setTimeout(storageInfo, 50); });
setTimeout(() => { if (location.hash === '#/settings') storageInfo(); }, 500);

// ================= Listák szerkesztése =================
const LISTS = { emotions: 'Érzelmek', sensations: 'Testi érzetek', contexts: 'Helyzetek' };
route('/settings/list/:kind', ({ kind }) => {
  const list = state[kind];
  if (!list || !LISTS[kind]) return page({ title: 'Lista', backTo: '/settings', body: empty('Ismeretlen lista.') });
  const add = async () => {
    const name = await promptDialog('Új elem', { inputmode: 'text' });
    if (!name?.trim()) return;
    if (list.some((x) => x.name.toLowerCase() === name.trim().toLowerCase())) { toast('Már van ilyen.'); return; }
    mutate((s) => s[kind].push(mk({ name: name.trim(), usageCount: 0, ...(kind === 'emotions' ? { valence: 'positive' } : {}) })));
  };
  return page({
    title: LISTS[kind], backTo: '/settings',
    actions: [h('button', { class: 'link', onclick: add }, 'Új')],
    body: [
      h('div', { class: 'list' }, list.slice().sort((a, b) => a.name.localeCompare(b.name, 'hu')).map((it) => h('div', { class: 'row' },
        h('button', { class: 'grow', style: { textAlign: 'left', minHeight: '40px' }, onclick: async () => {
          const n = await promptDialog('Átnevezés', { value: it.name, inputmode: 'text' });
          if (n?.trim()) mutate(() => { touch(it).name = n.trim(); });
        } }, it.name, h('span', { class: 'small muted' }, `  · ${it.usageCount}×`)),
        kind === 'emotions' ? h('button', { class: 'badge ' + (it.valence === 'positive' ? 'green' : 'red'), style: { minHeight: '30px' }, onclick: () => mutate(() => { touch(it).valence = it.valence === 'positive' ? 'negative' : 'positive'; }) }, it.valence === 'positive' ? 'pozitív' : 'negatív') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Törlés', style: { color: 'var(--red)' }, onclick: async () => {
          if (await confirmDialog(`Törlöd: „${it.name}”? A korábbi bejegyzésekből is eltűnik.`)) {
            mutate((s) => {
              s[kind] = s[kind].filter((x) => x.id !== it.id);
              const f = kind === 'emotions' ? 'emotionIds' : kind === 'sensations' ? 'sensationIds' : 'contextIds';
              s.feelings.forEach((e) => { e[f] = e[f].filter((x) => x !== it.id); });
              if (kind === 'contexts') [...s.avoidEvents, ...s.symptomEvents].forEach((e) => { e.contextIds = (e.contextIds || []).filter((x) => x !== it.id); });
            });
          }
        } }, '✕')))),
      kind === 'emotions' ? h('p', { class: 'hint' }, 'A pozitív/negatív jelölés a statisztikához kell; koppints rá a váltáshoz.') : null,
    ],
  });
});

route('/settings/avoid', () => page({
  title: 'Követett tételek', backTo: '/settings',
  actions: [h('button', { class: 'link', onclick: async () => {
    const name = await promptDialog('Új tétel neve (pl. Cukor)', { inputmode: 'text' });
    if (!name?.trim()) return;
    const unit = (await promptDialog('Mértékegység (pl. db)', { inputmode: 'text', value: 'db' })) || 'db';
    mutate((s) => s.avoidItems.push(mk({ name: name.trim(), icon: '⭕️', unit: unit.trim() || 'db', sortOrder: s.avoidItems.length, isActive: true })));
  } }, 'Új')],
  body: [h('div', { class: 'list' }, state.avoidItems.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((it) => h('div', { class: 'form-row' },
    h('button', { class: 'lbl', style: { textAlign: 'left', minHeight: '40px' }, onclick: async () => {
      const n = await promptDialog('Átnevezés', { value: it.name, inputmode: 'text' });
      if (n?.trim()) mutate(() => { touch(it).name = n.trim(); });
    } }, `${it.icon} ${it.name}`, h('span', { class: 'small muted' }, ` (${it.unit})`)),
    toggle(it.isActive, (v) => mutate(() => { touch(it).isActive = v; }), 'Aktív')))),
  h('p', { class: 'hint' }, 'A kikapcsolt tétel eltűnik a Mentes fülről, de az előzményei megmaradnak.')],
}));

route('/settings/symptoms', () => page({
  title: 'Figyelt tünetek', backTo: '/settings',
  actions: [h('button', { class: 'link', onclick: async () => {
    const name = await promptDialog('Új tünet vagy esemény (pl. fejfájás)', { inputmode: 'text' });
    if (!name?.trim()) return;
    const icon = (await promptDialog('Ikon (egy emoji, elhagyható)', { inputmode: 'text', value: '🩺' }))?.trim() || '🩺';
    mutate((s) => s.symptoms.push(mk({ name: name.trim(), icon, sortOrder: s.symptoms.length, isActive: true })));
  } }, 'Új')],
  body: [h('div', { class: 'list' }, state.symptoms.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((it) => h('div', { class: 'form-row' },
    h('button', { class: 'lbl', style: { textAlign: 'left', minHeight: '40px' }, onclick: async () => {
      const n = await promptDialog('Átnevezés', { value: it.name, inputmode: 'text' });
      if (n?.trim()) mutate(() => { touch(it).name = n.trim(); });
    } }, `${it.icon} ${it.name}`),
    toggle(it.isActive, (v) => mutate(() => { touch(it).isActive = v; }), 'Aktív')))),
  h('p', { class: 'hint' }, 'Bármit felvehetsz, aminek az okát keresed: tünetet, panaszt vagy eseményt. A kikapcsolt tétel eltűnik a Ma képernyőről, de az előzményei megmaradnak.')],
}));

// ================= Export / import =================
async function shareOrDownload(filename, content, type) {
  const blob = new Blob([content], { type });
  const file = new File([blob], filename, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

async function exportJson() {
  const data = JSON.parse(JSON.stringify(state));
  data.ui = { activeWorkoutId: data.ui.activeWorkoutId, rest: null };
  const media = {};
  for (const ex of state.exercises) if (ex.userMedia) { const b = await getMedia(ex.userMedia.id); if (b) media[ex.userMedia.id] = await blobToDataUrl(b); }
  const out = { app: 'eletkoveto', exportedAt: nowIso(), schemaVersion: SCHEMA_VERSION, state: data, media };
  await shareOrDownload(`eletkoveto-mentes-${todayKey()}.json`, JSON.stringify(out), 'application/json');
}

async function importJson(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('Nem olvasható JSON-fájl.'); return; }
  if (data?.app !== 'eletkoveto' || !data.state || !Array.isArray(data.state.checkins)) { toast('Ez nem Életkövető-mentés.'); return; }
  const s = data.state;
  const summary = `${s.checkins.length} check-in, ${s.habits.length} szokás, ${s.workouts.length} edzés, ${s.tasks.length} teendő, ${s.feelings.length} érzet`;
  if (!(await confirmDialog(`Visszaállítod a mentést (${dayKey(new Date(data.exportedAt))})? ${summary}. A jelenlegi adatok felülíródnak.`, { ok: 'Felülírás' }))) return;
  for (const [id, url] of Object.entries(data.media || {})) {
    try { await putMedia(id, await (await fetch(url)).blob()); } catch (e) { console.warn('Média visszaállítási hiba', e); }
  }
  replaceState(s);
  toast('Visszaállítva ✓');
  go('/', { replace: true });
}

// ---- CSV ----
const csvCell = (v) => {
  if (v == null) return '';
  if (typeof v === 'number') return String(v).replace('.', ',');
  const s = String(v);
  return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\n');
const names = (list, ids) => (ids || []).map((id) => byId(list, id)?.name).filter(Boolean).join(', ');

const CSV = {
  checkin: ['Check-in', () => [['dátum', 'alvás (óra)', 'lefekvés', 'ébredés', 'alvásminőség', 'energia', 'hangulat', 'stressz', 'fókusz', 'a nap egy mondatban', 'mi ment jól']]
    .concat(state.checkins.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((c) => [c.date, c.sleepHours, c.bedTime, c.wakeTime, c.sleepQuality, c.energy, c.mood, c.stress, c.focus, c.daySummary, c.wentWell]))],
  habits: ['Szokások', () => [['dátum', 'szokás', 'érték', 'kézi felülírás']]
    .concat(state.habitLogs.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((l) => [l.date, byId('habits', l.habitId)?.name, l.value, l.isManualOverride ? 'igen' : 'nem']))],
  workouts: ['Edzés', () => [['dátum', 'típus', 'gyakorlat', 'sorozat', 'súly (kg)', 'ismétlés', 'idő (mp)', 'táv (km)', 'tempó (perc/km)', 'PR']]
    .concat(state.workouts.filter((w) => w.isFinished).sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1)).flatMap((w) => w.sets.map((s, i) => [dayKey(new Date(w.startedAt)), w.kind === 'run' ? 'futás' : 'konditerem', byId('exercises', s.exerciseId)?.name, i + 1, s.weightKg, s.reps, s.durationSeconds, s.distanceKm, s.distanceKm ? Math.round(pace(s.distanceKm, s.durationSeconds) * 100) / 100 : null, s.isPR ? 'igen' : ''])))],
  body: ['Testmérések', () => [['dátum', 'testsúly (kg)', 'derékbőség (cm)']].concat(state.bodyMeasurements.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((m) => [m.date, m.weightKg, m.waistCm]))],
  tasks: ['Teendők', () => [['cím', 'projekt', 'határidő', 'prioritás', 'ismétlődés', 'kész', 'elvégezve', 'jegyzet']]
    .concat(state.tasks.map((t) => [t.title, byId('projects', t.projectId)?.name || 'Beérkezettek', t.dueDate, t.priority, t.recurrence, t.isDone ? 'igen' : 'nem', t.doneAt ? dayKey(new Date(t.doneAt)) : '', t.note]))],
  feelings: ['Érzetek', () => [['időpont', 'érzelmek', 'intenzitás', 'testi érzetek', 'helyzetek', 'jegyzet']]
    .concat(state.feelings.slice().sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)).map((f) => [new Date(f.timestamp).toLocaleString('hu-HU'), names('emotions', f.emotionIds), f.intensity, names('sensations', f.sensationIds), names('contexts', f.contextIds), f.note]))],
  symptoms: ['Tünetek', () => [['időpont', 'tünet', 'erősség', 'helyzetek', 'jegyzet']]
    .concat(state.symptomEvents.slice().sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)).map((e) => [new Date(e.timestamp).toLocaleString('hu-HU'), byId('symptoms', e.symptomId)?.name, e.intensity, names('contexts', e.contextIds), e.note]))],
  avoid: ['Mentes', () => [['időpont', 'tétel', 'mennyiség', 'helyzetek', 'jegyzet']]
    .concat(state.avoidEvents.slice().sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)).map((e) => [new Date(e.timestamp).toLocaleString('hu-HU'), byId('avoidItems', e.itemId)?.name, e.amount, names('contexts', e.contextIds), e.note]))],
};

route('/settings/csv', () => page({
  title: 'CSV-export', backTo: '/settings',
  body: [h('div', { class: 'list' }, Object.entries(CSV).map(([k, [label, fn]]) => h('button', { class: 'row', onclick: () => shareOrDownload(`eletkoveto-${k}-${todayKey()}.csv`, toCsv(fn()), 'text/csv') },
    h('span', { class: 'grow' }, label), h('span', { class: 'meta' }, `${fn().length - 1} sor`), h('span', { class: 'chev-r' }, '⬆︎')))),
  h('p', { class: 'hint' }, 'Pontosvesszővel tagolt, tizedesvesszős fájl – a magyar Excel és a Numbers közvetlenül megnyitja.')],
}));
