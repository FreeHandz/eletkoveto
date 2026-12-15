import { state } from '../store.js';
import { h, dayKey, fmtDay, fmtTime, toLocalInput, fromLocalInput, nowIso, todayKey, addDays } from '../util.js';
import { route, rerender, page, iconBtn, sheet, sheetHeader, chips, rating, section, card, empty, segmented, confirmDialog, toast } from '../ui.js';
import { sortedByUsage, saveFeeling, deleteFeeling } from '../data.js';

export function openFeelingSheet(entry = null) {
  const d = entry
    ? { emotionIds: [...entry.emotionIds], intensity: entry.intensity, sensationIds: [...entry.sensationIds], contextIds: [...entry.contextIds], note: entry.note || '', timestamp: entry.timestamp }
    : { emotionIds: [], intensity: null, sensationIds: [], contextIds: [], note: '', timestamp: nowIso() };
  // A lista sorrendje a megnyitáskor rögzül (a leggyakoribbak elöl), hogy koppintás közben ne ugráljon
  const emos = sortedByUsage('emotions'), sens = sortedByUsage('sensations'), ctxs = sortedByUsage('contexts');
  const toggle = (arr, id) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  const api = sheet((api) => {
    const valid = d.emotionIds.length > 0 && d.intensity != null;
    const save = () => {
      if (!valid) { toast('Válassz érzelmet és intenzitást.'); return; }
      saveFeeling(entry, { ...d, note: d.note.trim() });
      api.close();
      toast(entry ? 'Módosítva' : 'Érzet rögzítve ✓');
    };
    return h('div', null,
      sheetHeader(entry ? 'Érzet szerkesztése' : 'Új érzet', api, h('button', { class: 'link', style: { fontWeight: 600, opacity: valid ? 1 : 0.4 }, onclick: save }, 'Mentés')),
      h('div', { class: 'sheet-body' },
        h('div', { class: 'sheet-label' }, 'Érzelem *'),
        chips(emos, new Set(d.emotionIds), (id) => { d.emotionIds = toggle(d.emotionIds, id); api.render(); }),
        h('div', { class: 'sheet-label' }, 'Intenzitás *'),
        rating(d.intensity, (v) => { d.intensity = v; api.render(); }, { labels: ['nagyon enyhe', 'enyhe', 'közepes', 'erős', 'nagyon erős'] }),
        valid && !entry ? h('button', { class: 'btn block primary', onclick: save }, 'Mentés') : null,
        h('div', { class: 'sheet-label' }, 'Testi érzet'),
        chips(sens, new Set(d.sensationIds), (id) => { d.sensationIds = toggle(d.sensationIds, id); api.render(); }),
        h('div', { class: 'sheet-label' }, 'Helyzet'),
        chips(ctxs, new Set(d.contextIds), (id) => { d.contextIds = toggle(d.contextIds, id); api.render(); }),
        h('div', { class: 'sheet-label' }, 'Jegyzet'),
        h('textarea', { class: 'input', placeholder: 'Mi történt? (opcionális)', oninput: (e) => { d.note = e.target.value; } }, d.note),
        h('div', { class: 'sheet-label' }, 'Időpont'),
        h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(d.timestamp), onchange: (e) => { if (e.target.value) d.timestamp = fromLocalInput(e.target.value); } }),
        h('button', { class: 'btn block primary', disabled: !valid, onclick: save }, 'Mentés'),
        entry ? h('button', { class: 'btn block ghost-danger', onclick: async () => {
          if (await confirmDialog('Törlöd ezt a bejegyzést?')) { deleteFeeling(entry); api.close(); }
        } }, 'Törlés') : null,
      ),
    );
  }, { tall: true });
  return api;
}

const filt = { period: '30', emotion: '', context: '', q: '' };

export function feelingRow(f) {
  const em = new Map(state.emotions.map((e) => [e.id, e]));
  const nm = (list, ids) => ids.map((id) => state[list].find((x) => x.id === id)?.name).filter(Boolean);
  const emos = f.emotionIds.map((id) => em.get(id)).filter(Boolean);
  const sub = [...nm('sensations', f.sensationIds), ...nm('contexts', f.contextIds).map((x) => '#' + x)].join(' · ');
  return h('button', { class: 'row feel-entry', onclick: () => openFeelingSheet(f) },
    h('div', { class: 'grow' },
      h('div', null, h('span', { class: 'emos' }, emos.map((e, i) => h('span', { style: { color: e.valence === 'positive' ? 'var(--green)' : 'var(--neg)' } }, (i ? ', ' : '') + e.name))),
        h('span', { class: 'int', 'aria-label': `intenzitás ${f.intensity}` }, [1, 2, 3, 4, 5].map((n) => h('i', { class: n <= f.intensity ? 'on' : '' })))),
      sub ? h('div', { class: 'sub' }, sub) : null,
      f.note ? h('div', { class: 'sub', style: { color: 'var(--text)' } }, f.note) : null),
    h('span', { class: 'meta' }, fmtTime(f.timestamp)));
}

route('/feelings', () => {
  const t = todayKey();
  const from = filt.period === 'all' ? '0000' : addDays(t, -(Number(filt.period) - 1));
  const q = filt.q.trim().toLowerCase();
  const list = state.feelings
    .filter((f) => dayKey(new Date(f.timestamp)) >= from)
    .filter((f) => !filt.emotion || f.emotionIds.includes(filt.emotion))
    .filter((f) => !filt.context || f.contextIds.includes(filt.context))
    .filter((f) => !q || (f.note || '').toLowerCase().includes(q))
    .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  const groups = new Map();
  for (const f of list) { const k = dayKey(new Date(f.timestamp)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }

  const sel = (label, items, key) => h('select', { class: 'input', 'aria-label': label, onchange: (e) => { filt[key] = e.target.value; rerender(); } },
    h('option', { value: '' }, label), items.map((x) => h('option', { value: x.id, selected: filt[key] === x.id ? true : null }, x.name)));

  return h('div', null, page({
    title: 'Érzetnapló', backTo: '/',
    actions: [iconBtn('＋', 'Új érzet', () => openFeelingSheet())],
    body: [
      segmented([['7', '7 nap'], ['30', '30 nap'], ['90', '90 nap'], ['all', 'Mind']], filt.period, (v) => { filt.period = v; rerender(); }),
      h('div', { class: 'flex', style: { marginTop: '10px' } }, sel('Minden érzelem', sortedByUsage('emotions'), 'emotion'), sel('Minden helyzet', sortedByUsage('contexts'), 'context')),
      h('input', { class: 'input search', id: 'feel-q', type: 'search', placeholder: 'Keresés a jegyzetekben', value: filt.q, style: { marginTop: '10px' }, oninput: (e) => { filt.q = e.target.value; rerender(); } }),
      groups.size ? [...groups].map(([k, fs]) => section(fmtDay(k, { weekday: true }), h('div', { class: 'list' }, fs.map(feelingRow))))
        : card(empty(state.feelings.length ? 'Nincs a szűrésnek megfelelő bejegyzés.' : 'Még nincs bejegyzés. A Ma képernyő + gombjával rögzíthetsz.')),
    ],
  }), h('button', { class: 'fab', 'aria-label': 'Új érzet rögzítése', onclick: () => openFeelingSheet() }, '+'));
});
