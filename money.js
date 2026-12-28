// Calculs financiers. Tous les montants sont en centimes (entiers).
export const SPEND = ['Logement et charges','Courses et alimentation','Transport','Santé et beauté','Shopping et vêtements','Loisirs et sorties','Études et professionnel','Autres'];
export const emptyMoney = () => ({ tx: [], months: {}, savingGoal: 0, longGoal: 0, longCoins: 75, bonus: { saving: 40, budget: 40 }, planned: [] });
export function cents(text) {
  const t = String(text).replace(/[\s€]/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(+t * 100);
}
export const euros = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const live = m => m.tx.filter(t => !t.deleted);
export const savedTotal = m => live(m).reduce((s, t) => t.type === 'saving' ? s + t.cents : s, 0);
/** Budget du mois : celui saisi, sinon le dernier mois précédent. */
export function plan(money, month) {
  const past = Object.keys(money.months).filter(k => k <= month && money.months[k].budget !== undefined).sort().at(-1);
  return { budget: past ? money.months[past].budget : 0, envelopes: past ? money.months[past].envelopes : {} };
}
export function summary(money, month, today) {
  const list = live(money).filter(t => t.date.startsWith(month)), add = f => list.reduce((s, t) => f(t) ? s + t.cents : s, 0);
  const { budget, envelopes } = plan(money, month);
  const spent = add(t => t.type === 'expense'), income = add(t => t.type === 'income'), saved = add(t => t.type === 'saving');
  const variable = add(t => t.type === 'expense' && !t.fixed), variableBudget = Math.max(0, budget - (spent - variable));
  const current = today.startsWith(month), [y, mo] = month.split('-').map(Number), days = new Date(y, mo, 0).getDate();
  const elapsed = current ? +today.slice(8) / days : 1;
  const env = SPEND.map((name, i) => ({ name, limit: envelopes[i] || 0, spent: add(t => t.type === 'expense' && t.cat === i), variable: add(t => t.type === 'expense' && t.cat === i && !t.fixed) }));
  let light = 'none', why = 'Fixe un budget mensuel pour activer l’indicateur.';
  if (budget) {
    const tight = env.find(e => e.limit && (e.spent > e.limit || (e.variable && e.spent >= 0.85 * e.limit)));
    if (spent > budget) [light, why] = ['red', 'Le budget du mois est dépassé.'];
    else if (current && variable > 0.2 * variableBudget && variable > variableBudget * elapsed * 1.15) [light, why] = ['orange', 'Les dépenses vont un peu vite pour la date.'];
    else if (tight) [light, why] = ['orange', `Enveloppe « ${tight.name} » presque épuisée ou dépassée.`];
    else [light, why] = ['green', 'Budget maîtrisé.'];
  }
  return { month, list, budget, spent, income, saved, left: budget - spent, rate: budget ? Math.round(100 * spent / budget) : 0, env, light, why };
}
/** Un mois se clôture une fois terminé, ou le dernier jour. */
export function canClose(money, month, today) {
  const [y, mo] = month.split('-').map(Number), last = `${month}-${new Date(y, mo, 0).getDate()}`;
  return !money.months[month]?.closed && today >= last && live(money).some(t => t.date.startsWith(month));
}
export function checkMoney(m) {
  const n = v => Number.isInteger(v) && v >= 0 && v <= 1e10, s = v => typeof v === 'string' && v.length < 500;
  const ok = m && Array.isArray(m.tx) && Array.isArray(m.planned) && m.months && typeof m.months === 'object'
    && [m.savingGoal, m.longGoal, m.longCoins, m.bonus?.saving, m.bonus?.budget].every(n)
    && m.tx.every(t => s(t.id) && ['income','expense','saving'].includes(t.type) && n(t.cents) && s(t.label) && /^\d{4}-\d\d-\d\d$/.test(t.date))
    && m.planned.every(p => s(p.id) && s(p.label) && n(p.cents) && s(p.date))
    && Object.values(m.months).every(x => (x.budget === undefined || n(x.budget)) && Object.values(x.envelopes || {}).every(n));
  if (!ok) throw new Error('Données financières abîmées');
}
