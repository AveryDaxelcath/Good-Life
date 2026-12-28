// Écrans Quests et Shop.
import * as E from './engine.js';
import { LIBRARY } from './daily.js';
import * as store from './store.js';
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const CAT = ['Home & Lifestyle', 'Career & Education', 'Arts & Creativity', 'Health & Fitness', 'Life Management', 'Personal Projects'];
const opts = (list, sel, val = (x, i) => i) => list.map((x, i) => `<option value="${esc(val(x, i))}" ${val(x, i) == sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
const date = d => d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR') : '';

export function init({ get, act, ask, toast, celebrate, ready }) {
  function form(html, onsave) {
    const d = $('#dlg');
    d.innerHTML = `<form>${html}<div class="row" style="margin-top:14px"><button type="button" id="no">Retour</button><button class="main">Enregistrer</button></div></form>`;
    d.showModal(); d.querySelector('#no').onclick = () => d.close();
    d.querySelector('form').onsubmit = e => { e.preventDefault(); onsave(Object.fromEntries(new FormData(e.target)), e.target); d.close(); };
    return d.querySelector('form');
  }
  function missionForm(m, type) {
    m ??= { id: uid(), title: '', desc: '', cat: 'home', type, duration: 1, complexity: 0, xp: null, due: '', status: 'À faire', subs: [] };
    const rep = m.repeat ?? { times: 1, every: 1, unit: 'week', extra: 0, start: E.localDay() };
    const manual = m.xp !== null && m.xp !== E.autoXp(m.duration, m.complexity);
    const f = form(`<h2>${m.type === 'long' ? 'Mission long terme' : 'Mission ponctuelle'}</h2>
      <label>Titre<input name="title" required maxlength="120" value="${esc(m.title)}"></label>
      <label>Description<textarea name="desc" maxlength="400">${esc(m.desc)}</textarea></label>
      <label>Catégorie<select name="cat">${opts(CAT, m.cat, (x, i) => E.CATS[i])}</select></label>
      ${m.type === 'long' ? `<label>Périodicité<select name="on"><option value="">Aucune (à terminer une fois)</option><option value="1" ${m.repeat ? 'selected' : ''}>Se répète</option></select></label>
      <div id="rep"><label>Nombre de fois<input name="times" type="number" inputmode="numeric" min="1" max="99" value="${rep.times}"></label>
      <label>Tous les<input name="every" type="number" inputmode="numeric" min="1" max="99" value="${rep.every}"></label>
      <label>Unité<select name="unit">${opts(Object.values(E.UNITS), E.UNITS[rep.unit], x => x)}</select></label>
      <label>Au-delà de l'objectif<select name="extra">${opts(['Pas d\'XP en plus', 'XP pour 1 fois de plus', 'XP sans limite'], rep.extra, (x, i) => [0, 1, -1][i])}</select></label></div>` : ''}
      <label>Temps estimé (par séance si la mission se répète)<select name="duration">${opts(E.DURATIONS, m.duration)}</select></label>
      <label>Complexité<select name="complexity">${opts(E.LEVELS, m.complexity)}</select></label>
      <label>Gain<select name="xp"><option value="">Automatique</option>${opts(E.XP.map(x => x + ' XP'), manual ? m.xp : '-', (x, i) => E.XP[i])}</select></label>
      <p id="gain" class="px"></p>
      <label>Date limite (facultative)<input type="date" name="due" value="${esc(m.due)}"></label>
      ${m.type === 'long' ? `<label>Sous-tâches, une par ligne<textarea name="subs" rows="4">${esc(m.subs.map(s => s.t).join('\n'))}</textarea></label>` : ''}`,
      v => {
        const duration = +v.duration, complexity = +v.complexity;
        const subs = (v.subs || '').split('\n').map(t => t.trim()).filter(Boolean).map(t => ({ t, done: m.subs.find(s => s.t === t)?.done || false }));
        const next = { ...m, title: v.title.trim(), desc: v.desc.trim(), cat: v.cat, duration, complexity, xp: +v.xp || E.autoXp(duration, complexity), due: v.due, subs,
          repeat: v.on ? { times: +v.times || 1, every: +v.every || 1, unit: Object.keys(E.UNITS).find(k => E.UNITS[k] === v.unit), extra: +v.extra, start: rep.start } : null };
        if (next.title) act(s => E.saveMission(s, next), () => toast('Mission enregistrée'));
      });
    const show = () => {
      const box = f.querySelector('#rep'); if (box) box.hidden = !f.on.value;
      f.querySelector('#gain').textContent = `Tu gagneras +${+f.xp.value || E.autoXp(+f.duration.value, +f.complexity.value)} XP${box && f.on.value ? ' à chaque fois' : ''}`;
    };
    f.oninput = show; show();
  }
  function rewardForm(r) {
    const rate = get().rate;
    r ??= { id: uid(), name: '', cat: E.SHOP_CATS[0], desc: '', euros: null, price: null, wish: false };
    const custom = r.price !== null && (r.euros === null || r.price !== E.coinPrice(r.euros, rate));
    const f = form(`<h2>Récompense</h2>
      <label>Nom<input name="name" required maxlength="120" value="${esc(r.name)}"></label>
      <label>Catégorie<select name="cat">${opts(E.SHOP_CATS, r.cat, x => x)}</select></label>
      <label>Description<textarea name="desc" maxlength="400">${esc(r.desc)}</textarea></label>
      <label>Valeur réelle en euros<input name="euros" type="number" inputmode="decimal" min="0" max="100000" step="0.01" value="${r.euros ?? ''}"></label>
      <label>Prix en pièces (vide = calculé)<input name="price" type="number" inputmode="numeric" min="1" max="1000000" step="1" value="${custom ? r.price : ''}"></label>
      <p id="gain" class="px"></p>`,
      v => {
        const euros = v.euros === '' ? null : +v.euros;
        const price = v.price ? +v.price : euros ? E.coinPrice(euros, rate) : null;
        const next = { ...r, name: v.name.trim(), cat: v.cat, desc: v.desc.trim(), euros, price };
        if (next.name) act(s => E.saveReward(s, next), () => toast('Récompense enregistrée'));
      });
    const show = () => { const p = +f.price.value || (+f.euros.value ? E.coinPrice(+f.euros.value, rate) : 0); f.querySelector('#gain').textContent = p ? `Prix : ${p} pièces` : 'Prix à définir'; };
    f.oninput = show; show();
  }
  const mission = id => get().missions.find(m => m.id === id);
  const reward = id => get().rewards.find(r => r.id === id);
  const key = id => `${id}|once`;

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    const { do: what, id } = b.dataset;
    if (what === 'new-once') missionForm(null, 'once');
    if (what === 'new-long') missionForm(null, 'long');
    if (what === 'edit') missionForm(mission(id));
    if (what === 'done') { const m = mission(id);
      ask(`<h2>${esc(m.title)}</h2><p>Mission terminée ? Tu vas gagner <b>+${m.xp} XP</b>.</p>`, () =>
        act(s => E.validate(s, { mission: m.id, occurrence: 'once', title: m.title, amount: m.xp, cat: m.cat }), r => celebrate(r, m.xp))); }
    if (what === 'again') { const m = mission(id), p = E.progress(get(), m);
      ask(`<h2>${esc(m.title)}</h2><p>Une fois de plus de faite ? Tu vas gagner <b>+${m.xp} XP</b>.</p>`, () =>
        act(s => E.validate(s, { mission: m.id, occurrence: p.occurrence, title: m.title, amount: m.xp, cat: m.cat }), r => celebrate(r, m.xp))); }
    if (what === 'undo') act(s => E.cancel(s, mission(id).repeat ? E.progress(s, mission(id)).last : key(id)), r => toast(r.kept ? 'Annulé. Les pièces déjà dépensées restent acquises' : 'Validation annulée'));
    if (what === 'new-reward') rewardForm();
    if (what === 'edit-reward') rewardForm(reward(id));
    if (what === 'wish') { const r = reward(id); act(s => E.saveReward(s, { ...r, wish: !r.wish })); }
    if (what === 'buy') { const r = reward(id), pid = uid();
      ask(`<h2>${esc(r.name)}</h2><p>Acheter pour <b>${r.price} pièces</b> ?</p>`, () => act(s => E.buy(s, pid, r), () => toast('Ajouté à ton inventaire'))); }
    if (what === 'obtain') act(s => E.obtain(s, id));
    if (what === 'rate') { const f = form(`<h2>Taux de conversion</h2><label>Pièces pour 1 €<input name="rate" type="number" min="1" max="100" step="1" required value="${get().rate}"></label><p>Les prix calculés seront mis à jour. Les prix saisis à la main ne changent pas.</p>`,
      v => { const rate = +v.rate; if (rate > 0) act(s => ({ ok: true, state: { ...s, rate, rewards: s.rewards.map(r => r.euros && r.price === E.coinPrice(r.euros, s.rate) ? { ...r, price: E.coinPrice(r.euros, rate) } : r) } })); }); }
  });
  document.addEventListener('change', e => {
    const { status, sub } = e.target.dataset;
    if (status) act(s => E.saveMission(s, { ...s.missions.find(m => m.id === status), status: e.target.value }));
    if (sub) act(s => { const m = structuredClone(s.missions.find(m => m.id === sub)); const t = m.subs[+e.target.dataset.i]; t.done = e.target.checked; if (m.repeat) t.on = E.progress(s, m).period; return E.saveMission(s, m); });
  });

  let filter = '';
  $('#filter').innerHTML = '<option value="">Toutes les catégories</option>' + opts(CAT, null, (x, i) => E.CATS[i]);
  $('#filter').onchange = e => { filter = e.target.value; render(); };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    const what = b.dataset.do, q = LIBRARY.find(q => q.id === get().daily?.id);
    if (what === 'daily-ok') act(s => E.dailyReward(s, s.daily.date, q.coins, `Daily Quest : ${q.title}`), () => celebrate({ coins: q.coins, unlocked: [] }, 0));
    if (what === 'daily-skip' || what === 'daily-back') act(s => E.ignoreDaily(s, what === 'daily-skip'));
    if (what === 'goals') { const S = get(), num = (name, v) => `<input name="${name}" type="number" inputmode="numeric" required min="${name[0] === 'c' ? 0 : 1}" max="100000" value="${v}">`;
      form(`<h2>Seuils et gains</h2><p>Les récompenses déjà reçues restent acquises.</p>`
        + S.achievements.map((a, i) => `<fieldset><legend>${esc(a.name)}</legend><label>Objectif${num('g' + i, a.goal)}</label><label>Pièces${num('c' + i, a.coins)}</label></fieldset>`).join('')
        + S.tiers.map((t, i) => `<fieldset><legend>Palier ${i + 1} (par mission régulière)</legend><label>Réalisations${num('n' + i, t.n)}</label><label>Pièces${num('cn' + i, t.coins)}</label></fieldset>`).join(''),
      v => act(s => ({ ok: true, state: { ...s, achievements: s.achievements.map((a, i) => ({ ...a, goal: +v['g' + i], coins: +v['c' + i] })), tiers: s.tiers.map((t, i) => ({ n: +v['n' + i], coins: +v['cn' + i] })) } }))); }
  });
  let picking = false;
  function renderDaily() {
    const S = get(), day = E.localDay(), box = $('#daily');
    if (S.daily?.date !== day) {
      box.innerHTML = '<p>La mission du jour arrive…</p>';
      if (!picking && ready()) { picking = true; store.update(s => E.pickDaily(s, day)).then(() => { picking = false; act(s => ({ ok: true, state: s })); }, () => { picking = false; box.innerHTML = '<p>Daily Quest indisponible pour le moment.</p>'; }); }
      return;
    }
    const q = LIBRARY.find(q => q.id === S.daily.id);
    if (E.net(S.coins, 'daily:' + day) > 0) box.innerHTML = '<p>Mission du jour accomplie. Rendez-vous demain !</p>';
    else if (!q || S.daily.ignored) box.innerHTML = '<p>Pas de souci. Une nouvelle idée t\'attendra demain.</p>' + (q ? '<button data-do="daily-back">Finalement, la revoir</button>' : '');
    else box.innerHTML = `<p><b>${esc(q.title)}</b><br><small>${CAT[E.CATS.indexOf(q.cat)]} · facultative</small></p><p class="px"><i class="coin"></i> +${q.coins} pièces</p><div class="row"><button data-do="daily-skip">Ignorer</button><button class="main" data-do="daily-ok">Valider</button></div>`;
  }
  function renderProgress() {
    const S = get(), st = E.streak(S), c = E.counts(S), bar = (a, b) => `<div class="bar"><i style="width:${Math.min(100, 100 * a / b)}%"></i></div>`;
    const list = E.achievements(S).map(a => { const paid = E.net(S.coins, 'ach:' + a.id) > 0;
      return `<div class="q"><div><b>${paid ? '★' : '☆'} ${esc(a.name)}</b><small>${Math.min(a.count, a.goal)} / ${a.goal} ${esc(a.what)} · <i class="coin"></i> ${a.coins}</small>${bar(a.count, a.goal)}</div></div>`; }).join('');
    const miles = S.missions.filter(m => m.repeat && c[m.id]).map(m => { const n = c[m.id], next = S.tiers.filter(t => t.n > n).sort((a, b) => a.n - b.n)[0], got = S.tiers.filter(t => n >= t.n).length;
      return `<div class="q"><div><b>${esc(m.title)} ${'★'.repeat(got)}</b><small>${n} réalisation(s)${next ? ` · prochain palier : ${next.n} (+${next.coins} pièces)` : ' · tous les paliers atteints'}</small>${next ? bar(n, next.n) : ''}</div></div>`; }).join('');
    $('#progress-page').innerHTML = `<section class="card"><h2>Régularité</h2><p><b>${st.current}</b> jour(s) d'affilée en ce moment<br><b>${st.best}</b> jour(s), ta meilleure série<br><b>${st.total}</b> jour(s) actifs au total</p><small>Juste pour le plaisir : ni bonus, ni pénalité.</small></section>
      <section class="card"><h2>Succès</h2>${list}<p><button data-do="goals">Seuils et gains</button></p></section>
      <section class="card"><h2>Succès spécial</h2><p><b>${E.net(S.coins, 'ach:longsave') > 0 ? '★' : '☆'} Objectif d’épargne long terme</b><br><small><i class="coin"></i> ${S.money.longCoins} · se règle dans tes finances</small></p></section>
      <section class="card"><h2>Paliers</h2>${miles || '<p>Valide une mission régulière pour commencer un palier.</p>'}</section>`;
  }
  return render;
  function render() {
    renderDaily(); renderProgress();
    const S = get(), bal = E.balance(S);
    const card = m => {
      const p = m.repeat && E.progress(S, m), done = !p && E.isDone(S, key(m.id));
      const r = m.repeat, when = r && (r.every > 1 ? `tous les ${r.every} ${E.UNITS[r.unit]}` : `par ${{ day: 'jour', week: 'semaine', month: 'mois' }[r.unit]}`);
      const checked = t => t.done && (!p || t.on === p.period);
      const buttons = p
        ? `<span><button class="${p.open ? 'main' : ''}" data-do="again" data-id="${m.id}" ${p.open ? '' : 'disabled'}>${p.open ? 'Valider' : '✓ Fait'}</button>${p.last ? ` <button data-do="undo" data-id="${m.id}">Annuler</button>` : ''}</span>`
        : `<button class="${done ? '' : 'main'}" data-do="${done ? 'undo' : 'done'}" data-id="${m.id}">${done ? 'Annuler' : 'Valider'}</button>`;
      return `<div class="q ${done ? 'done' : ''}"><div><b>${esc(m.title)}</b><small>${CAT[E.CATS.indexOf(m.cat)]} · +${m.xp} XP${m.due ? ' · pour le ' + date(m.due) : ''}</small>
        ${p ? `<small><b>${p.count} / ${r.times}</b> ${when}${p.count >= r.times ? ' · objectif atteint ✓' : ''}</small>` : ''}
        ${m.desc ? `<small>${esc(m.desc)}</small>` : ''}${m.subs.map((t, i) => `<label class="sub"><input type="checkbox" data-sub="${m.id}" data-i="${i}" ${checked(t) ? 'checked' : ''}> ${esc(t.t)}</label>`).join('')}
        ${done ? '' : `<select data-status="${m.id}" aria-label="Statut">${opts(E.STATUS, m.status, x => x)}</select> <button data-do="edit" data-id="${m.id}">Modifier</button>`}</div>
        ${buttons}</div>`;
    };
    const all = S.missions.filter(m => !E.isDone(S, key(m.id)) || m.repeat);
    const aside = m => m.status === 'En pause' || m.status === 'Abandonnée';
    const inCat = m => !filter || m.cat === filter;
    const open = all.filter(m => !aside(m));
    const block = (title, list, empty) => `<section class="card"><h2>${title}</h2>${list.length ? list.map(card).join('') : `<p>${empty}</p>`}</section>`;
    const shown = open.filter(inCat);
    $('#mlist').innerHTML = block('Régulières', shown.filter(m => m.repeat), 'Aucune mission régulière ici.')
      + block('Ponctuelles', shown.filter(m => m.type === 'once' && !m.repeat), 'Aucune mission ponctuelle. Ajoutes-en une !')
      + block('Long terme', shown.filter(m => m.type === 'long' && !m.repeat), 'Aucun projet à long terme pour le moment.')
      + block('Mises de côté', all.filter(m => aside(m) && inCat(m)), 'Rien en pause.')
      + block('Terminées', S.missions.filter(m => !m.repeat && E.isDone(S, key(m.id)) && inCat(m)), 'Tes réussites apparaîtront ici.');
    $('#balance').textContent = bal; $('#rate').textContent = S.rate;
    const item = r => `<div class="q"><div><b>${esc(r.name)}</b><small>${r.price ? `<i class="coin"></i> ${r.price} pièces` : 'Prix à définir'}${r.euros ? ' · ' + r.euros + ' €' : ''}${r.price && r.price > bal ? ' · encore ' + (r.price - bal) : ''}</small>${r.desc ? `<small>${esc(r.desc)}</small>` : ''}
      <button data-do="wish" data-id="${r.id}" aria-pressed="${r.wish}">${r.wish ? '♥ Souhaité' : '♡ Souhait'}</button> <button data-do="edit-reward" data-id="${r.id}">${r.price ? 'Modifier' : 'Fixer le prix'}</button></div>
      ${r.price ? `<button class="main" data-do="buy" data-id="${r.id}" ${r.price > bal ? 'disabled' : ''}>Acheter</button>` : ''}</div>`;
    const shop = (title, list) => list.length ? `<section class="card"><h2>${title}</h2>${list.map(item).join('')}</section>` : '';
    const inv = S.inventory.length ? S.inventory.map(i => `<div class="q"><div><b>${esc(i.name)}</b><small>${new Date(i.at).toLocaleDateString('fr-FR')} · ${i.price} pièces</small></div><button data-do="obtain" data-id="${i.id}">${i.obtained ? '✓ Obtenue' : 'Marquer obtenue'}</button></div>`).join('') : '<p>Tes achats apparaîtront ici.</p>';
    $('#rlist').innerHTML = `<section class="card"><h2>Inventaire et achats</h2>${inv}</section>` + shop('Liste de souhaits', S.rewards.filter(r => r.wish)) + E.SHOP_CATS.map(c => shop(c, S.rewards.filter(r => r.cat === c && !r.wish))).join('');
    // Home : quotidiennes d'abord, le reste replié
    const regular = open.filter(m => m.repeat);
    const daily = regular.filter(m => m.repeat.unit === 'day' && m.repeat.every === 1);
    const done = daily.filter(m => E.progress(S, m).count >= m.repeat.times).length;
    $('#daybar').style.width = (daily.length ? 100 * done / daily.length : 0) + '%';
    $('#daytxt').textContent = `${done} / ${daily.length} quotidiennes faites`;
    const rest = regular.filter(m => !daily.includes(m) && E.progress(S, m).count < m.repeat.times);
    const current = open.filter(m => !m.repeat && m.status === 'En cours');
    const more = $('#quests details')?.open;
    $('#quests').innerHTML = [...current, ...daily].map(card).join('') + (rest.length ? `<details ${more ? 'open' : ''}><summary>Cette semaine et ce mois (${rest.length})</summary>${rest.map(card).join('')}</details>` : '');
    const due = open.filter(m => m.due && !m.repeat).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4);
    const up = document.querySelector('[data-b="Upcoming"]');
    up.innerHTML = '<h2>Upcoming</h2>' + (due.length ? due.map(m => `<div class="q"><div><b>${esc(m.title)}</b><small>${date(m.due)}</small></div></div>`).join('') : '<p>Pas de date limite en vue. Ajoute une date à une mission dans Quests.</p>');
    }
}
