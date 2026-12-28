// Écran Real Life Finance.
import * as E from './engine.js';
import * as M from './money.js';
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const val = c => c ? (c / 100).toFixed(2).replace('.', ',') : '';
const amount = (name, label, c, required) => `<label>${label}<input name="${name}" inputmode="decimal" autocomplete="off" value="${val(c)}" ${required ? 'required' : ''} placeholder="0,00"></label>`;
const LIGHT = { none: ['#777', '—'], green: ['#2f9e56', 'VERT'], orange: ['#d97706', 'ORANGE'], red: ['#c0392b', 'ROUGE'] };
const TYPE = { expense: 'Dépense', income: 'Revenu', saving: 'Vers l’épargne' };
const monthName = m => new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const shift = (m, d) => { const [y, mo] = m.split('-').map(Number), x = new Date(y, mo - 1 + d, 15); return E.localDay(x).slice(0, 7); };

export function init({ get, act, ask, toast, celebrate, open }) {
  let month = E.localDay().slice(0, 7);
  const money = () => get().money;
  const change = (fn, msg) => act(s => E.moneyChange(s, fn), r => r.coins ? celebrate(r, 0) : msg && toast(msg));
  function form(html, save) {
    const d = $('#dlg');
    d.innerHTML = `<form>${html}<p id="err" role="alert" style="color:#b3261e"></p><div class="row"><button type="button" id="no">Retour</button><button class="main">Enregistrer</button></div></form>`;
    d.showModal(); d.querySelector('#no').onclick = () => d.close();
    d.querySelector('form').onsubmit = e => { e.preventDefault(); const error = save(Object.fromEntries(new FormData(e.target)));
      if (error) d.querySelector('#err').textContent = error; else d.close(); };
    return d.querySelector('form');
  }
  const BAD = 'Montant non reconnu. Exemple : 12,50';
  function txForm(type, t) {
    t ??= { id: uid(), type, cents: 0, cat: 1, label: '', date: E.localDay(), fixed: false, deleted: false };
    const f = form(`<h2>${TYPE[t.type]}</h2>${amount('cents', 'Montant en euros', t.cents, true)}
      ${t.type === 'expense' ? `<label>Catégorie<select name="cat">${M.SPEND.map((c, i) => `<option value="${i}" ${i === t.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
      <label>Libellé<input name="label" maxlength="120" value="${esc(t.label)}"></label><label>Date<input type="date" name="date" required value="${t.date}"></label>
      ${t.type === 'expense' ? `<label><input type="checkbox" name="fixed" ${t.fixed ? 'checked' : ''}> Charge fixe (loyer, abonnement)</label>` : ''}`,
      v => { const c = M.cents(v.cents); if (!c) return BAD;
        const next = { ...t, cents: c, cat: t.type === 'expense' ? +v.cat : 0, label: v.label.trim(), date: v.date, fixed: !!v.fixed };
        month = next.date.slice(0, 7);
        change(m => { const i = m.tx.findIndex(x => x.id === next.id); if (i < 0) m.tx.push(next); else m.tx[i] = next; }, 'Enregistré'); });
    if (t.type === 'expense' && !t.cents) f.cat.onchange = () => f.fixed.checked = f.cat.value === '0';
  }
  function budgetForm() {
    const p = M.plan(money(), month), m = money();
    form(`<h2>Budget · ${monthName(month)}</h2>${amount('budget', 'Budget mensuel global', p.budget, true)}
      <fieldset><legend>Enveloppes (facultatives)</legend>${M.SPEND.map((c, i) => amount('e' + i, c, p.envelopes[i])).join('')}</fieldset>
      ${amount('goal', 'Objectif d’épargne mensuel', m.savingGoal)}${amount('long', 'Objectif d’épargne à long terme', m.longGoal)}
      <label>Bonus XP : épargne atteinte<input name="bs" type="number" min="0" max="500" required value="${m.bonus.saving}"></label>
      <label>Bonus XP : budget respecté<input name="bb" type="number" min="0" max="500" required value="${m.bonus.budget}"></label>
      <label>Pièces du succès long terme<input name="lc" type="number" min="0" max="10000" required value="${m.longCoins}"></label>`,
      v => { const read = t => t.trim() ? M.cents(t) : 0;
        const budget = read(v.budget), goal = read(v.goal), long = read(v.long), env = M.SPEND.map((_, i) => read(v['e' + i]));
        if ([budget, goal, long, ...env].includes(null)) return BAD;
        change(x => { x.months[month] = { ...x.months[month], budget, envelopes: Object.fromEntries(env.map((c, i) => [i, c])) };
          Object.assign(x, { savingGoal: goal, longGoal: long, longCoins: +v.lc, bonus: { saving: +v.bs, budget: +v.bb } }); }, 'Budget enregistré'); });
  }
  function plannedForm() {
    form(`<h2>Dépense prévue</h2><label>Quoi ?<input name="label" required maxlength="120" placeholder="Crème hydratante"></label>${amount('cents', 'Montant estimé', 0)}<label>Date (facultative)<input type="date" name="date"></label>`,
      v => { const c = v.cents.trim() ? M.cents(v.cents) : 0; if (c === null) return BAD;
        change(m => { m.planned.push({ id: uid(), label: v.label.trim(), cents: c, date: v.date }); }, 'Ajoutée'); });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-money]'); if (!b) return;
    const what = b.dataset.money, id = b.dataset.id;
    if (what === 'open') open('Finance');
    if (what === 'home') open('Home');
    if (TYPE[what]) txForm(what);
    if (what === 'edit') { const t = money().tx.find(t => t.id === id); txForm(t.type, t); }
    if (what === 'delete') ask('<h2>Retirer cette ligne ?</h2><p>Elle ne comptera plus dans tes totaux.</p>', () => change(m => { m.tx.find(t => t.id === id).deleted = true; }, 'Ligne retirée'));
    if (what === 'budget') budgetForm();
    if (what === 'planned') plannedForm();
    if (what === 'unplan') change(m => { m.planned = m.planned.filter(p => p.id !== id); });
    if (what === 'prev' || what === 'next') { month = shift(month, what === 'prev' ? -1 : 1); render(); }
    if (what === 'close') ask(`<h2>Clôturer ${monthName(month)} ?</h2><p>Confirme que <b>tout est saisi</b>. La clôture est définitive pour les bonus.</p>`,
      () => act(s => E.closeMonth(s, month, E.localDay()), r => toast(r.gained ? `Bonus Life Management : +${r.gained} XP` : 'Mois clôturé. On continue !')));
  });
  function render() {
    const m = money(), today = E.localDay(), x = M.summary(m, month, today), now = M.summary(m, today.slice(0, 7), today);
    const light = s => `<span class="light px" style="background:${LIGHT[s.light][0]}">${LIGHT[s.light][1]}</span>`;
    const tiles = s => `<div class="fin"><div>Restant<b>${s.budget ? M.euros(s.left) : '—'}</b></div><div>Dépenses<b>${M.euros(s.spent)}</b></div><div>Revenus<b>${M.euros(s.income)}</b></div><div>Épargne<b>${M.euros(s.saved)}</b></div></div>`;
    const bar = (a, b) => `<div class="bar"><i style="width:${b ? Math.min(100, 100 * a / b) : 0}%"></i></div>`;
    const goal = s => m.savingGoal ? `<p>Objectif d’épargne : ${M.euros(s.saved)} / ${M.euros(m.savingGoal)}</p>${bar(s.saved, m.savingGoal)}` : '';
    $('[data-b="Real Life Budget"]').innerHTML = `<h2>Real Life Budget</h2><div class="row"><span>${now.why}</span>${light(now)}</div><div style="margin-top:10px">${tiles(now)}</div>${goal(now)}<p><button data-money="open" class="main">Ouvrir mes finances</button></p>`;
    const closed = m.months[month]?.closed;
    const rows = [...x.list].sort((a, b) => b.date.localeCompare(a.date)).map(t => `<div class="q"><div><b>${esc(t.label || (t.type === 'expense' ? M.SPEND[t.cat] : TYPE[t.type]))}</b><small>${new Date(t.date + 'T12:00').toLocaleDateString('fr-FR')} · ${t.type === 'expense' ? M.SPEND[t.cat] + (t.fixed ? ' · fixe' : '') : TYPE[t.type]}</small></div><b>${t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}${M.euros(t.cents)}</b><span><button data-money="edit" data-id="${t.id}">Modifier</button> <button data-money="delete" data-id="${t.id}" aria-label="Retirer">✕</button></span></div>`).join('');
    const months = [0, -1, -2, -3, -4, -5].map(d => M.summary(m, shift(month, d), today)).filter(s => s.list.length);
    const total = M.savedTotal(m);
    $('#finance-page').innerHTML = `<div class="wide row" style="flex-wrap:wrap"><button data-money="home">← Home</button><span><button data-money="prev" aria-label="Mois précédent">◀</button> <b class="px">${monthName(month)}</b> <button data-money="next" aria-label="Mois suivant">▶</button></span><button data-money="budget">Budget et objectifs</button></div>
      <div class="wide"><button class="main" data-money="expense">+ Dépense</button> <button class="main" data-money="income">+ Revenu</button> <button class="main" data-money="saving">+ Épargne</button></div>
      <section class="card"><h2>Vue du mois</h2><div class="row"><span>${x.why}</span>${light(x)}</div><p>Budget : <b>${x.budget ? M.euros(x.budget) : 'à définir'}</b> · consommé à ${x.rate} %</p>${bar(x.spent, x.budget)}<div style="margin-top:10px">${tiles(x)}</div>${goal(x)}
        ${closed ? `<p>Mois clôturé · budget ${closed.budgetOk ? 'respecté ✓' : 'non retenu'} · épargne ${closed.savingOk ? 'atteinte ✓' : 'non retenue'}</p>` : M.canClose(m, month, today) ? '<p><button class="main" data-money="close">Clôturer le mois</button></p>' : '<p><small>La clôture et ses bonus XP s’ouvrent le dernier jour du mois.</small></p>'}</section>
      <section class="card"><h2>Enveloppes</h2>${x.env.filter(e => e.limit || e.spent).map(e => `<p>${e.name}<br><small>${M.euros(e.spent)}${e.limit ? ' / ' + M.euros(e.limit) : ''}</small></p>${e.limit ? bar(e.spent, e.limit) : ''}`).join('') || '<p>Aucune enveloppe pour le moment.</p>'}</section>
      <section class="card wide"><h2>Transactions</h2>${rows || '<p>Rien de saisi ce mois-ci.</p>'}</section>
      <section class="card"><h2>Épargne et évolution</h2><p>Épargne cumulée : <b>${M.euros(total)}</b></p>${m.longGoal ? `<p>Objectif long terme : ${M.euros(m.longGoal)}</p>${bar(total, m.longGoal)}` : ''}${months.map(s => `<p><b>${monthName(s.month)}</b><br><small>Revenus ${M.euros(s.income)} · dépenses ${M.euros(s.spent)} · épargne ${M.euros(s.saved)}</small></p>`).join('')}</section>
      <section class="card"><h2>Dépenses prévues</h2><p><small>Pour l’hygiène et le nécessaire : jamais verrouillé, aucune pièce requise.</small></p>${m.planned.map(p => `<div class="q"><div><b>${esc(p.label)}</b><small>${p.cents ? M.euros(p.cents) : ''}${p.date ? ' · ' + new Date(p.date + 'T12:00').toLocaleDateString('fr-FR') : ''}</small></div><button data-money="unplan" data-id="${p.id}" aria-label="Retirer">✕</button></div>`).join('')}<p><button data-money="planned">+ Prévoir</button></p></section>`;
  }
  return render;
}
