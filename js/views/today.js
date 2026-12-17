import { state } from '../store.js';
import { h, todayKey, fmtDay, WEEKDAYS, weekdayIdx, hmToMin, dayKey } from '../util.js';
import { route, page, iconBtn, go, section, card, empty } from '../ui.js';
import { checkinFor, habitsForDay, habitCtx, tasksDueToday } from '../data.js';
import { habitGroups } from './habits.js';
import { taskRow } from './projects.js';
import { openFeelingSheet } from './feelings.js';
import { symptomButtons } from './symptoms.js';

route('/', () => {
  const t = todayKey();
  const ci = checkinFor(t);
  const now = new Date();
  const st = state.settings;
  const reminderDue = st.checkInReminderOn && !ci && now.getHours() * 60 + now.getMinutes() >= hmToMin(st.checkInReminderTime);

  const checkinCard = h('button', { class: 'card checkin-card' + (reminderDue ? ' reminder-banner' : ''), style: { width: '100%', textAlign: 'left' }, onclick: () => go('/checkin/' + t) },
    h('span', { class: 'big-ico', 'aria-hidden': 'true' }, ci ? '🌙' : '📝'),
    h('div', { class: 'grow' },
      h('div', { style: { fontWeight: 600 } }, ci ? 'Mai check-in kész' : 'Esti check-in'),
      h('div', { class: 'small muted' }, ci
        ? `Hangulat ${ci.mood ?? '–'} · Energia ${ci.energy ?? '–'} · Alvás ${ci.sleepHours != null ? String(ci.sleepHours).replace('.', ',') + ' ó' : '–'}`
        : reminderDue ? 'Itt az ideje kitölteni – kb. egy perc.' : 'Még nincs kitöltve.'),
    ),
    h('span', { class: 'chev-r muted' }, '›'));

  const ctx = habitCtx();
  const habits = habitsForDay(t);
  const tasks = tasksDueToday();
  const todayFeelings = state.feelings.filter((f) => dayKey(new Date(f.timestamp)) === t).length;

  const body = h('div', null,
    checkinCard,
    symptomButtons(t) ? section(['Tünetek', h('button', { class: 'link', onclick: () => go('/symptoms') }, 'Részletek')], symptomButtons(t)) : null,
    section('Szokások', habits.length ? habitGroups(habits, t, ctx) : card(empty('Még nincs szokás. Vegyél fel egyet a Szokások fülön.'))),
    section(['Mai teendők', h('button', { class: 'link', onclick: () => go('/projects/view/today') }, 'Mind')],
      tasks.length ? h('div', { class: 'list' }, tasks.map((x) => taskRow(x, { showProject: true }))) : card(empty('Nincs mára vagy lejárt határidejű teendő.'))),
    section('Napló',
      h('div', { class: 'list' },
        h('button', { class: 'row', onclick: () => go('/feelings') }, h('span', null, '💭'), h('span', { class: 'grow' }, 'Érzetnapló'), h('span', { class: 'meta' }, todayFeelings ? `ma ${todayFeelings}` : ''), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/symptoms') }, h('span', null, '🩺'), h('span', { class: 'grow' }, 'Tünetnapló és összefüggések'), h('span', { class: 'chev-r' }, '›')),
        h('button', { class: 'row', onclick: () => go('/checkins') }, h('span', null, '📅'), h('span', { class: 'grow' }, 'Korábbi check-inek'), h('span', { class: 'chev-r' }, '›')),
      )),
  );

  return h('div', null,
    page({
      title: 'Ma', large: true,
      actions: [iconBtn('📊', 'Statisztika', () => go('/stats')), iconBtn('⚙️', 'Beállítások', () => go('/settings'))],
      body: [h('p', { class: 'date-sub' }, (w => w[0].toUpperCase() + w.slice(1))(WEEKDAYS[weekdayIdx(t)]) + ", " + fmtDay(t, { full: true })), body],
    }),
    h('button', { class: 'fab', 'aria-label': 'Új érzet rögzítése', onclick: () => openFeelingSheet() }, '+'),
  );
});
