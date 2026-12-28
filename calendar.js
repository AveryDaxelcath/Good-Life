// Calendrier, statistiques et réglages.
import * as E from './engine.js';
import * as M from './money.js';
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmt = (d, o) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', o);
const long = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });

export function init({ get, act, ask }) {
  let view = 'week', selected = E.localDay();
  function eventForm(ev) {
    ev ??= { id: uid(), title: '', date: selected, time: '', note: '' };
    const d = $('#dlg');
    d.innerHTML = `<form><h2>Événement personnel</h2><label>Titre<input name="title" required maxlength="120" value="${esc(ev.title)}"></label>
      <label>Date<input type="date" name="date" required value="${ev.date}"></label><label>Heure (facultative)<input type="time" name="time" value="${esc(ev.time)}"></label>
      <label>Note<textarea name="note" maxlength="400">${esc(ev.note)}</textarea></label>
      <div class="row"><button type="button" id="no">Retour</button><button class="main">Enregistrer</button></div></form>`;
    d.showModal(); d.querySelector('#no').onclick = () => d.close();
    d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
      if (v.title.trim()) { selected = v.date; act(s => E.saveEvent(s, { ...ev, ...v, title: v.title.trim() })); d.close(); } };
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cal]'); if (!b) return;
    const what = b.dataset.cal, id = b.dataset.id;
    if (what === 'day') selected = id;
    if (what === 'week' || what === 'month') view = what;
    if (what === 'today') selected = E.localDay();
    if (what === 'prev' || what === 'next') { const dir = what === 'next' ? 1 : -1;
      if (view === 'week') selected = E.addDays(selected, 7 * dir);
      else { const [y, m] = selected.split('-').map(Number); selected = E.localDay(new Date(y, m - 1 + dir, 1, 12)); } }
    if (what === 'new') eventForm();
    if (what === 'edit') eventForm(get().events.find(x => x.id === id));
    if (what === 'remove') ask('<h2>Retirer cet événement ?</h2>', () => act(s => E.removeEvent(s, id)));
    if (what === 'name') { const d = $('#dlg'); d.innerHTML = `<form><h2>Profil</h2><label>Nom du personnage<input name="name" required maxlength="30" value="${esc(get().name)}"></label><div class="row"><button type="button" id="no">Retour</button><button class="main">Enregistrer</button></div></form>`;
      d.showModal(); d.querySelector('#no').onclick = () => d.close();
      d.querySelector('form').onsubmit = ev => { ev.preventDefault(); const name = ev.target.name.value.trim(); if (name) act(s => ({ ok: true, state: { ...s, name } })); d.close(); }; }
    render();
  });

  function render() {
    const S = get(), today = E.localDay(), done = E.history(S).filter(h => h.toChar);
    const open = S.missions.filter(m => m.status !== 'Abandonnée' && m.status !== 'En pause');
    const deadlines = d => open.filter(m => m.due === d && !E.isDone(S, `${m.id}|once`));
    const events = d => S.events.filter(x => x.date === d).sort((a, b) => a.time.localeCompare(b.time));
    const marks = d => `${events(d).length ? '●' : ''}${deadlines(d).length ? '⚑' : ''}${done.some(h => h.day === d) ? '✓' : ''}`;
    // Calendrier
    const first = view === 'week' ? E.mondayOf(selected) : E.mondayOf(selected.slice(0, 8) + '01');
    const count = view === 'week' ? 7 : 42;
    const cells = Array.from({ length: count }, (_, i) => E.addDays(first, i)).map(d =>
      `<button class="day ${d === selected ? 'main' : ''} ${d === today ? 'now' : ''} ${view === 'month' && d.slice(0, 7) !== selected.slice(0, 7) ? 'out' : ''}" data-cal="day" data-id="${d}" aria-label="${long(d)}">
        <span>${view === 'week' ? fmt(d, { weekday: 'short' }) + '<br>' : ''}${+d.slice(8)}</span><small>${marks(d) || '&nbsp;'}</small></button>`).join('');
    const item = (title, sub, extra = '') => `<div class="q"><div><b>${esc(title)}</b><small>${esc(sub)}</small></div>${extra}</div>`;
    const dayList = d => {
      const past = done.filter(h => h.day === d);
      const daily = d >= today ? open.filter(m => m.repeat?.unit === 'day' && m.repeat.every === 1 && !past.some(h => h.id === m.id)) : [];
      return [...events(d).map(x => item(x.title, [x.time, x.note].filter(Boolean).join(' · ') || 'Événement', `<span><button data-cal="edit" data-id="${x.id}">Modifier</button> <button data-cal="remove" data-id="${x.id}" aria-label="Retirer">✕</button></span>`)),
        ...deadlines(d).map(m => item('⚑ ' + m.title, 'Échéance')),
        ...past.map(h => item('✓ ' + h.title, `Fait · +${h.amount} XP`)),
        ...daily.map(m => item(m.title, 'Quotidienne'))].join('') || '<p>Rien de noté ce jour-là, et c’est très bien.</p>';
    };
    const flexible = open.filter(m => m.repeat && !(m.repeat.unit === 'day' && m.repeat.every === 1)).map(m => ({ m, p: E.progress(S, m, selected) })).filter(x => x.p.count < x.m.repeat.times);
    $('#calendar-page').innerHTML = `<section class="card wide"><h2>Today · ${long(today)}</h2><p>${events(today).length} événement(s) · ${deadlines(today).length} échéance(s) · ${done.filter(h => h.day === today).length} mission(s) faite(s)</p></section>
      <section class="card wide"><div class="row" style="flex-wrap:wrap"><span><button data-cal="week" class="${view === 'week' ? 'main' : ''}">Semaine</button> <button data-cal="month" class="${view === 'month' ? 'main' : ''}">Mois</button></span>
        <span><button data-cal="prev" aria-label="Précédent">◀</button> <button data-cal="today">Aujourd’hui</button> <button data-cal="next" aria-label="Suivant">▶</button></span></div>
        <h2 style="margin-top:12px">${fmt(selected, { month: 'long', year: 'numeric' })}</h2><div class="days">${cells}</div><small>● événement · ⚑ échéance · ✓ mission faite</small></section>
      <section class="card"><h2>${long(selected)}</h2>${dayList(selected)}<p><button class="main" data-cal="new">+ Événement</button></p></section>
      <section class="card"><h2>Quand tu veux</h2>${selected >= today ? `<details><summary>Habitudes souples de la période (${flexible.length})</summary>${flexible.map(x => item(x.m.title, `${x.p.count} / ${x.m.repeat.times}`)).join('')}</details>` : '<p>Les jours passés montrent seulement ce que tu as fait.</p>'}</section>`;
    // Upcoming : objectifs de la semaine et événements
    const up = $('[data-b="Upcoming"]'), end = E.addDays(today, 30);
    const soon = S.events.filter(x => x.date >= today && x.date <= end).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
    const weekly = open.filter(m => m.repeat?.unit === 'week' && m.repeat.every === 1), reached = weekly.filter(m => E.progress(S, m).count >= m.repeat.times).length;
    up.querySelector('.more')?.remove();
    up.insertAdjacentHTML('beforeend', `<div class="more">${soon.map(x => item(x.title, long(x.date))).join('')}<p>Objectifs de la semaine : <b>${reached} / ${weekly.length}</b></p></div>`);
    // Statistiques
    const sum = list => list.reduce((t, h) => t + h.amount, 0);
    const chart = (title, rows) => { const max = Math.max(1, ...rows.map(r => r[1])); return `<section class="card"><h2>${title}</h2>${rows.map(([l, v]) => `<div class="stat"><span>${l}</span><div class="bar"><i style="width:${100 * v / max}%"></i></div><b>${v}</b></div>`).join('')}</section>`; };
    const weeks = Array.from({ length: 8 }, (_, i) => E.addDays(E.mondayOf(today), -7 * (7 - i))).map(w => [fmt(w, { day: 'numeric', month: 'short' }), sum(done.filter(h => E.mondayOf(h.day) === w))]);
    const [y, mo] = today.split('-').map(Number);
    const months = Array.from({ length: 6 }, (_, i) => E.localDay(new Date(y, mo - 6 + i, 15)).slice(0, 7)).map(m => [fmt(m + '-15', { month: 'short', year: '2-digit' }), sum(done.filter(h => h.day.startsWith(m)))]);
    const projects = S.missions.filter(m => m.type === 'long' && !m.repeat && E.isDone(S, `${m.id}|once`)).length;
    const unlocked = new Set(S.coins.filter(c => /^(ach|mile):/.test(c.key) && E.net(S.coins, c.key) > 0).map(c => c.key)).size;
    const rate = E.habitRate(S), past = E.series(S).reverse().slice(0, 5);
    const money = [...new Set(S.money.tx.filter(t => !t.deleted).map(t => t.date.slice(0, 7)))].sort().slice(-6).map(m => M.summary(S.money, m, today));
    $('#stats')?.remove();
    $('#progress-page').insertAdjacentHTML('beforeend', `<div id="stats" style="display:contents"><section class="card"><h2>En bref</h2><p>Niveau général : <b>${E.levelFrom(E.charXp(S)).level}</b><br>Missions réalisées : <b>${done.length}</b><br>Projets terminés : <b>${projects}</b><br>Succès et paliers débloqués : <b>${unlocked}</b><br>Habitudes commencées, 30 jours : <b>${rate === null ? '—' : rate + ' %'}</b></p></section>
      ${chart('XP par semaine', weeks)}${chart('XP par mois', months)}
      <section class="card"><h2>Tes séries</h2>${past.map(s => `<p>${s.length} jour(s)<br><small>${fmt(s.start)} – ${fmt(s.end)}</small></p>`).join('') || '<p>Ta première série commencera avec ta première mission.</p>'}</section>
      <section class="card"><h2>Finances</h2><p>Épargne cumulée : <b>${M.euros(M.savedTotal(S.money))}</b></p>${money.map(s => `<p><b>${fmt(s.month + '-15', { month: 'long', year: 'numeric' })}</b><br><small>dépenses ${M.euros(s.spent)} · épargne ${M.euros(s.saved)}</small></p>`).join('')}</section></div>`);
    // Profil et rappel de sauvegarde
    $('#pname').textContent = S.name;
    const since = S.lastExport || S.xp[0]?.at, late = since && Date.now() - new Date(since) > 7 * 864e5;
    $('#remind').hidden = !late;
  }
  return render;
}
