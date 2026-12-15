import { state, mutate, mk, touch, byId } from '../store.js';
import { h, todayKey, addDays, fmtDay, dayKey, toLocalInput, fromLocalInput, uid, fmtDateTime } from '../util.js';
import { route, rerender, page, iconBtn, go, section, card, empty, segmented, sheet, sheetHeader, confirmDialog, toast, field, swipeable } from '../ui.js';
import { taskSort, setTaskDone, projectProgress } from '../data.js';
import { COLORS } from './habits.js';
import { barChart } from '../charts.js';

const PRIOS = [['high', 'Magas'], ['medium', 'Közepes'], ['low', 'Alacsony']];
const RECUR = [['none', 'Nincs'], ['daily', 'Naponta'], ['weekly', 'Hetente'], ['monthly', 'Havonta']];
const STATUS = { active: 'Aktív', paused: 'Szünetel', done: 'Kész' };

function newTask(title, extra = {}) {
  mutate((s) => s.tasks.push(mk({
    title, note: '', projectId: null, dueDate: null, reminderAt: null, priority: 'medium', recurrence: 'none',
    isDone: false, doneAt: null, sortOrder: s.tasks.length, subtasks: [], ...extra,
  })));
}

function deleteTask(task) {
  const snapshot = JSON.parse(JSON.stringify(task));
  mutate((s) => { s.tasks = s.tasks.filter((t) => t.id !== task.id); });
  toast('Teendő törölve', { action: { label: 'Visszavonás', fn: () => mutate((s) => s.tasks.push(snapshot)) } });
}

function moveTaskSheet(task) {
  sheet((api) => h('div', null, sheetHeader('Áthelyezés', api),
    h('div', { class: 'sheet-body' }, h('div', { class: 'list' },
      h('button', { class: 'row', onclick: () => { mutate(() => { touch(task).projectId = null; }); api.close(); } }, h('span', null, '📥'), h('span', { class: 'grow' }, 'Beérkezettek'), !task.projectId ? h('span', null, '✓') : null),
      state.projects.filter((p) => p.status !== 'done').map((p) => h('button', { class: 'row', onclick: () => { mutate(() => { touch(task).projectId = p.id; }); api.close(); toast('Áthelyezve: ' + p.name); } },
        h('span', { class: 'dot', style: { background: p.color } }), h('span', { class: 'grow' }, p.name), task.projectId === p.id ? h('span', null, '✓') : null))))));
}

function leftActions(task) {
  sheet((api) => h('div', null, sheetHeader(task.title, api),
    h('div', { class: 'sheet-body' },
      h('button', { class: 'btn block secondary', onclick: () => { api.close(); setTimeout(() => moveTaskSheet(task), 250); } }, 'Áthelyezés másik projektbe'),
      h('button', { class: 'btn block danger', onclick: () => { api.close(); deleteTask(task); } }, 'Törlés'))));
}

export function taskRow(task, { showProject = false } = {}) {
  const t = todayKey();
  const proj = task.projectId ? byId('projects', task.projectId) : null;
  const overdue = !task.isDone && task.dueDate && task.dueDate < t;
  const sub = [];
  if (task.dueDate) sub.push(h('span', { style: overdue ? { color: 'var(--red)' } : null }, (overdue ? 'Lejárt: ' : '') + fmtDay(task.dueDate)));
  if (showProject && proj) sub.push(h('span', null, h('span', { class: 'dot', style: { background: proj.color, display: 'inline-block', width: '8px', height: '8px', marginRight: '4px' } }), proj.name));
  if (task.subtasks?.length) sub.push(`${task.subtasks.filter((x) => x.isDone).length}/${task.subtasks.length}`);
  if (task.recurrence && task.recurrence !== 'none') sub.push('🔁');
  if (task.reminderAt && !task.isDone) sub.push('⏰ ' + fmtDateTime(task.reminderAt));
  const row = h('div', { class: 'row task-row' + (task.isDone ? ' done' : '') },
    h('button', { class: 'tcheck', 'aria-label': task.isDone ? 'Visszaállítás' : 'Kész', onclick: (e) => { e.stopPropagation(); setTaskDone(task, !task.isDone); } }, task.isDone ? '✓' : ''),
    h('button', { class: 'grow', style: { textAlign: 'left', minHeight: '40px' }, onclick: () => go('/tasks/' + task.id) },
      h('div', { class: 'title' }, task.priority === 'high' ? h('span', { class: 'prio-high' }, '!! ') : task.priority === 'low' ? null : null, task.title),
      sub.length ? h('div', { class: 'sub flex', style: { gap: '8px' } }, sub) : null));
  return swipeable(row, {
    right: { label: task.isDone ? 'Vissza' : 'Kész ✓', fn: () => setTaskDone(task, !task.isDone) },
    left: { label: 'Törlés / áthelyezés', fn: () => leftActions(task) },
  });
}

const doneOpen = {};
function taskList(tasks, key, { showProject = true, grouped = false } = {}) {
  const open = tasks.filter((t) => !t.isDone).sort(taskSort);
  const done = tasks.filter((t) => t.isDone).sort((a, b) => ((a.doneAt || '') < (b.doneAt || '') ? 1 : -1));
  return h('div', null,
    open.length ? h('div', { class: 'list' }, open.map((t) => taskRow(t, { showProject }))) : card(empty('Nincs nyitott teendő.')),
    done.length ? h('div', null,
      h('button', { class: 'collapse-head', onclick: () => { doneOpen[key] = !doneOpen[key]; rerender(); } }, doneOpen[key] ? '▾' : '▸', `Kész (${done.length})`),
      doneOpen[key] ? h('div', { class: 'list' }, done.slice(0, 50).map((t) => taskRow(t, { showProject }))) : null) : null);
}

function quickAdd(id, extra) {
  const inp = h('input', { class: 'input', id, placeholder: '＋ Új teendő', enterkeyhint: 'send', autocomplete: 'off',
    onkeydown: (e) => {
      if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); newTask(inp.value.trim(), extra()); inp.value = ''; }
    } });
  return h('div', { class: 'quick-add' }, inp, h('button', { class: 'btn primary small', onclick: () => { if (inp.value.trim()) { newTask(inp.value.trim(), extra()); inp.value = ''; inp.focus(); } } }, 'Hozzáad'));
}

// ================= Áttekintés =================
let showDoneProjects = false;
route('/projects', () => {
  const t = todayKey();
  const inbox = state.tasks.filter((x) => !x.projectId && !x.isDone).length;
  const today = state.tasks.filter((x) => !x.isDone && x.dueDate && x.dueDate <= t).length;
  const week = state.tasks.filter((x) => !x.isDone && x.dueDate && x.dueDate <= addDays(t, 6)).length;
  const projs = state.projects.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const projRow = (p) => {
    const pr = projectProgress(p.id);
    return h('button', { class: 'row', onclick: () => go('/projects/p/' + p.id) },
      h('span', { class: 'dot', style: { background: p.color } }),
      h('div', { class: 'grow' },
        h('div', { class: 'title' }, p.name),
        h('div', { class: 'sub' }, [`${pr.done}/${pr.total} kész`, p.dueDate ? 'határidő: ' + fmtDay(p.dueDate) : null, p.status !== 'active' ? STATUS[p.status] : null].filter(Boolean).join(' · ')),
        h('div', { class: 'progress' }, h('div', { style: { width: pr.ratio * 100 + '%', background: p.color } }))),
      h('span', { class: 'chev-r' }, '›'));
  };
  const active = projs.filter((p) => p.status !== 'done');
  const done = projs.filter((p) => p.status === 'done');
  return page({
    title: 'Projektek', large: true,
    actions: [iconBtn('＋', 'Új projekt', () => go('/projects/edit/new'))],
    body: [
      h('div', { class: 'list' },
        h('button', { class: 'row', onclick: () => go('/projects/view/inbox') }, h('span', null, '📥'), h('span', { class: 'grow' }, 'Beérkezettek'), h('span', { class: 'meta' }, inbox || ''), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/projects/view/today') }, h('span', null, '⭐️'), h('span', { class: 'grow' }, 'Ma'), h('span', { class: 'meta' }, today || ''), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/projects/view/week') }, h('span', null, '📅'), h('span', { class: 'grow' }, 'Következő 7 nap'), h('span', { class: 'meta' }, week || ''), h('span', { class: 'chev-r' }, '›'))),
      quickAdd('qa-inbox', () => ({})),
      h('p', { class: 'small muted', style: { margin: '4px 4px 0' } }, 'Projekt nélkül a Beérkezettekbe kerül.'),
      section('Projektek', active.length ? h('div', { class: 'list' }, active.map(projRow)) : card(empty('Még nincs projekt.'))),
      done.length ? h('div', null, h('button', { class: 'collapse-head', onclick: () => { showDoneProjects = !showDoneProjects; rerender(); } }, showDoneProjects ? '▾' : '▸', `Kész projektek (${done.length})`),
        showDoneProjects ? h('div', { class: 'list' }, done.map(projRow)) : null) : null,
    ],
  });
});

route('/projects/view/:v', ({ v }) => {
  const t = todayKey();
  let body, title;
  if (v === 'inbox') {
    title = 'Beérkezettek';
    body = [quickAdd('qa-v-inbox', () => ({})), section(null, taskList(state.tasks.filter((x) => !x.projectId), 'inbox', { showProject: false }))];
  } else if (v === 'today') {
    title = 'Ma';
    const list = state.tasks.filter((x) => x.dueDate && ((!x.isDone && x.dueDate <= t) || (x.isDone && x.doneAt && dayKey(new Date(x.doneAt)) === t)));
    body = [quickAdd('qa-v-today', () => ({ dueDate: t })), section(null, taskList(list, 'today'))];
  } else {
    title = 'Következő 7 nap';
    const overdue = state.tasks.filter((x) => !x.isDone && x.dueDate && x.dueDate < t).sort(taskSort);
    body = [
      quickAdd('qa-v-week', () => ({ dueDate: t })),
      overdue.length ? section('Lejárt', h('div', { class: 'list' }, overdue.map((x) => taskRow(x, { showProject: true })))) : null,
      Array.from({ length: 7 }, (_, i) => addDays(t, i)).map((k) => {
        const l = state.tasks.filter((x) => !x.isDone && x.dueDate === k).sort(taskSort);
        return section(fmtDay(k, { weekday: true }), l.length ? h('div', { class: 'list' }, l.map((x) => taskRow(x, { showProject: true }))) : h('p', { class: 'small muted', style: { margin: '0 4px' } }, '–'));
      }),
    ];
  }
  return page({ title, backTo: '/projects', body });
});

// ================= Projekt =================
route('/projects/p/:id', ({ id }) => {
  const p = byId('projects', id);
  if (!p) return page({ title: 'Projekt', backTo: '/projects', body: empty('Nem található.') });
  const pr = projectProgress(p.id);
  const tasks = state.tasks.filter((x) => x.projectId === p.id);
  return page({
    title: p.name, backTo: '/projects',
    actions: [h('button', { class: 'link', onclick: () => go('/projects/edit/' + p.id) }, 'Szerkesztés')],
    body: [
      card(
        h('div', { class: 'flex' }, h('span', { class: 'badge ' + (p.status === 'active' ? 'green' : p.status === 'paused' ? 'orange' : 'blue') }, STATUS[p.status]),
          p.dueDate ? h('span', { class: 'small ' + (p.dueDate < todayKey() && p.status !== 'done' ? 'down' : 'muted') }, 'Határidő: ' + fmtDay(p.dueDate, { full: true })) : null),
        p.details ? h('p', { style: { marginTop: '8px' } }, p.details) : null,
        h('div', { class: 'small muted', style: { marginTop: '10px' } }, `Haladás: ${pr.done}/${pr.total} (${Math.round(pr.ratio * 100)}%)`),
        h('div', { class: 'progress' }, h('div', { style: { width: pr.ratio * 100 + '%', background: p.color } }))),
      quickAdd('qa-p-' + p.id, () => ({ projectId: p.id })),
      section('Teendők', taskList(tasks, 'p' + p.id, { showProject: false })),
      section('Jegyzetek', h('textarea', { class: 'input', id: 'pnotes-' + p.id, style: { minHeight: '120px' }, placeholder: 'Szabad szöveges jegyzet a projekthez', onchange: (e) => mutate(() => { touch(p).notes = e.target.value; }) }, p.notes || '')),
    ],
  });
});

route('/projects/edit/:id', ({ id }) => {
  const existing = id === 'new' ? null : byId('projects', id);
  const d = existing ? { ...existing } : { name: '', color: COLORS[0], details: '', status: 'active', dueDate: null, notes: '' };
  const box = h('div');
  const r = () => box.replaceChildren(
    field('Név', h('input', { class: 'input', id: 'pj-name', value: d.name, oninput: (e) => { d.name = e.target.value; } })),
    field('Szín', h('div', { class: 'color-pick' }, COLORS.map((c) => h('button', { class: d.color === c ? 'on' : '', style: { background: c }, 'aria-label': 'Szín', onclick: () => { d.color = c; r(); } })))),
    field('Rövid leírás', h('textarea', { class: 'input', oninput: (e) => { d.details = e.target.value; } }, d.details || '')),
    field('Státusz', segmented(Object.entries(STATUS), d.status, (v) => { d.status = v; r(); })),
    field('Határidő (opcionális)', h('div', { class: 'flex' }, h('input', { class: 'input', type: 'date', value: d.dueDate || '', onchange: (e) => { d.dueDate = e.target.value || null; } }),
      d.dueDate ? h('button', { class: 'link', onclick: () => { d.dueDate = null; r(); } }, 'Törlés') : null)),
  );
  r();
  const saveFn = () => {
    if (!d.name.trim()) { toast('Adj nevet a projektnek.'); return; }
    let target = existing;
    mutate((s) => {
      if (target) Object.assign(touch(target), d, { name: d.name.trim() });
      else { target = mk({ ...d, name: d.name.trim(), sortOrder: s.projects.length }); s.projects.push(target); }
    });
    go('/projects/p/' + target.id, { replace: true });
  };
  return page({
    title: existing ? 'Projekt szerkesztése' : 'Új projekt', backTo: existing ? '/projects/p/' + existing.id : '/projects',
    actions: [h('button', { class: 'link', style: { fontWeight: 600 }, onclick: saveFn }, 'Mentés')],
    body: [box, h('button', { class: 'btn block primary', onclick: saveFn }, 'Mentés'),
      existing ? h('button', { class: 'btn block ghost-danger', onclick: async () => {
        const n = state.tasks.filter((t) => t.projectId === existing.id).length;
        if (await confirmDialog(`Törlöd a(z) „${existing.name}” projektet? ${n ? `A ${n} teendője a Beérkezettekbe kerül.` : ''}`)) {
          mutate((s) => { s.projects = s.projects.filter((x) => x.id !== existing.id); s.tasks.forEach((t) => { if (t.projectId === existing.id) t.projectId = null; }); });
          go('/projects', { replace: true });
        }
      } }, 'Projekt törlése') : null],
  });
});

// ================= Teendő részletei (azonnal mentődik) =================
route('/tasks/:id', ({ id }) => {
  const task = byId('tasks', id);
  if (!task) return page({ title: 'Teendő', backTo: '/projects', body: empty('Nem található.') });
  const upd = (patch) => mutate(() => Object.assign(touch(task), patch));
  const backTo = task.projectId ? '/projects/p/' + task.projectId : '/projects/view/inbox';
  const subIn = h('input', { class: 'input', id: 'sub-add', placeholder: '＋ Alfeladat', enterkeyhint: 'send', onkeydown: (e) => {
    if (e.key === 'Enter' && subIn.value.trim()) { e.preventDefault(); const v = subIn.value.trim(); subIn.value = ''; upd({ subtasks: [...task.subtasks, { id: uid(), title: v, isDone: false, order: task.subtasks.length }] }); }
  } });
  return page({
    title: 'Teendő', backTo,
    body: [
      h('div', { class: 'flex' },
        h('button', { class: 'tcheck', style: { width: '30px', height: '30px', borderRadius: '15px', border: '2px solid var(--text3)', background: task.isDone ? 'var(--green)' : 'none', color: '#fff' }, 'aria-label': 'Kész', onclick: () => setTaskDone(task, !task.isDone) }, task.isDone ? '✓' : ''),
        h('input', { class: 'input', id: 'task-title', style: { fontWeight: 600, fontSize: '1.1rem' }, value: task.title, onchange: (e) => e.target.value.trim() && upd({ title: e.target.value.trim() }) })),
      h('div', { class: 'spacer' }),
      field('Jegyzet', h('textarea', { class: 'input', id: 'task-note', onchange: (e) => upd({ note: e.target.value }) }, task.note || '')),
      h('div', { class: 'list' },
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Projekt'), h('select', { onchange: (e) => upd({ projectId: e.target.value || null }) },
          h('option', { value: '' }, 'Beérkezettek'), state.projects.map((p) => h('option', { value: p.id, selected: task.projectId === p.id ? true : null }, p.name)))),
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Határidő'), h('div', { class: 'flex' },
          h('input', { type: 'date', value: task.dueDate || '', onchange: (e) => upd({ dueDate: e.target.value || null }) }),
          task.dueDate ? h('button', { class: 'link', 'aria-label': 'Határidő törlése', onclick: () => upd({ dueDate: null }) }, '✕') : null)),
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Emlékeztető'), h('div', { class: 'flex' },
          h('input', { type: 'datetime-local', value: task.reminderAt ? toLocalInput(task.reminderAt) : '', onchange: (e) => upd({ reminderAt: e.target.value ? fromLocalInput(e.target.value) : null }) }),
          task.reminderAt ? h('button', { class: 'link', 'aria-label': 'Emlékeztető törlése', onclick: () => upd({ reminderAt: null }) }, '✕') : null)),
        h('div', { class: 'form-row' }, h('span', { class: 'lbl' }, 'Ismétlődés'), h('select', { onchange: (e) => upd({ recurrence: e.target.value, nextCreated: false }) },
          RECUR.map(([v, l]) => h('option', { value: v, selected: (task.recurrence || 'none') === v ? true : null }, l))))),
      field('Prioritás', segmented(PRIOS, task.priority, (v) => upd({ priority: v })), null),
      section('Alfeladatok', h('div', { class: 'card' },
        task.subtasks.map((st, i) => h('div', { class: 'subtask' },
          h('input', { type: 'checkbox', checked: st.isDone, 'aria-label': st.title, onchange: (e) => { const subs = task.subtasks.map((x) => ({ ...x })); subs[i].isDone = e.target.checked; upd({ subtasks: subs }); } }),
          h('span', { class: 'grow', style: st.isDone ? { textDecoration: 'line-through', color: 'var(--text2)' } : null }, st.title),
          h('button', { class: 'icon-btn', 'aria-label': 'Alfeladat törlése', style: { color: 'var(--text3)' }, onclick: () => upd({ subtasks: task.subtasks.filter((x) => x.id !== st.id) }) }, '✕'))),
        subIn)),
      h('button', { class: 'btn block ghost-danger', onclick: () => { go(backTo, { replace: true }); deleteTask(task); } }, 'Teendő törlése'),
    ],
  });
});

// Elvégzett teendők hetente (a statisztika használja)
export function tasksPerWeekChart(weeks) {
  const projs = state.projects;
  const bars = weeks.map((w) => {
    const done = state.tasks.filter((t) => t.isDone && t.doneAt && dayKey(new Date(t.doneAt)) >= w && dayKey(new Date(t.doneAt)) < addDays(w, 7));
    const parts = projs.map((p) => ({ value: done.filter((t) => t.projectId === p.id).length, color: p.color }));
    parts.push({ value: done.filter((t) => !t.projectId).length, color: 'var(--text3)' });
    return { label: w.slice(5).replace('-', '.'), parts };
  });
  return barChart({ bars, height: 140 });
}
