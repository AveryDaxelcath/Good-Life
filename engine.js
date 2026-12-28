// Moteur de règles : aucune interface, aucun stockage. Tout changement passe par ici.
import { seedMissions } from './seed.js';
import { LIBRARY } from './daily.js';
import { emptyMoney, checkMoney, summary, canClose, savedTotal } from './money.js';
export const CATS = ['home','career','arts','health','life','projects'];
export const LEVEL_COINS = 20;
export const need = level => 75 + 25 * level;
export function levelFrom(total) { let level = 1, x = total; while (x >= need(level)) x -= need(level++); return { level, x, need: need(level) }; }
export const localDay = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
export const emptyState = () => upgrade({ schema: 1, createdAt: new Date().toISOString(), lastExport: null, xp: [], coins: [] });

const sum = (list, f = () => true) => list.reduce((t, e) => f(e) ? t + e.amount : t, 0);
export const charXp = s => sum(s.xp, e => e.toChar);
export const catXp = (s, cat) => sum(s.xp, e => e.cat === cat);
export const balance = s => sum(s.coins);
export const net = (list, key) => sum(list, e => e.key === key);
export const isDone = (s, key) => net(s.xp, key) > 0;
const line = (list, e) => ({ id: list.length + 1, at: new Date().toISOString(), ...e });
const copy = s => structuredClone(s);

/** Valide une occurrence. toChar=false : XP de catégorie seule (bonus financiers). */
export function validate(state, { mission, occurrence, title, amount, cat, toChar = true }) {
  const key = `${mission}|${occurrence}`;
  if (isDone(state, key)) return { ok: false, reason: 'already', state };
  if (!CATS.includes(cat) || !Number.isInteger(amount) || amount <= 0) throw new Error('Mission invalide');
  const s = copy(state);
  s.xp.push(line(s.xp, { key, title, cat, amount, toChar }));
  let coins = 0; const unlocked = [];
  for (const g of goals(s)) {
    if (!g.reached || !g.coins || net(s.coins, g.key) > 0) continue;       // jamais payé deux fois
    s.coins.push(line(s.coins, { key: g.key, title: g.title, amount: g.coins })); coins += g.coins; unlocked.push(g.title);
  }
  return { ok: true, state: s, coins, unlocked };
}
/** Annule : ajoute des lignes inverses, n'efface rien. Les pièces ne sont reprises que si le solde suffit. */
export function cancel(state, key) {
  if (!isDone(state, key)) return { ok: false, state };
  const s = copy(state), last = [...s.xp].reverse().find(e => e.key === key && e.amount > 0);
  s.xp.push(line(s.xp, { key, title: `Annulation : ${last.title}`, cat: last.cat, amount: -last.amount, toChar: last.toChar }));
  let kept = 0; const after = new Map(goals(s).map(g => [g.key, g.reached]));
  for (const g of goals(state).reverse()) {
    const paid = net(s.coins, g.key); if (!g.reached || after.get(g.key) || paid <= 0) continue;
    if (balance(s) >= paid) s.coins.push(line(s.coins, { key: g.key, title: `Annulation : ${g.title}`, amount: -paid })); else kept += paid;
  }
  return { ok: true, state: s, kept };
}
export function dailyReward(state, day, amount, title) {
  const key = `daily:${day}`;
  if (net(state.coins, key) > 0) return { ok: false, state };
  if (![5, 10, 15].includes(amount)) throw new Error('Récompense invalide');
  const s = copy(state); s.coins.push(line(s.coins, { key, title, amount })); return { ok: true, state: s };
}
export function spend(state, key, price, title) {
  if (!Number.isInteger(price) || price <= 0) throw new Error('Prix invalide');
  if (net(state.coins, key) < 0) return { ok: false, reason: 'already', state };
  if (balance(state) < price) return { ok: false, reason: 'funds', state };
  const s = copy(state); s.coins.push(line(s.coins, { key, title, amount: -price })); return { ok: true, state: s };
}
/** Refuse toute donnée abîmée avant qu'elle remplace les tiennes. */
export function check(s) {
  const text = v => typeof v === 'string' && v.length < 500;
  const fail = m => { throw new Error(m) };
  if (!s || s.schema !== 1 || !Array.isArray(s.xp) || !Array.isArray(s.coins)) fail('Format non reconnu');
  for (const list of [s.xp, s.coins]) list.forEach((e, i) => {
    if (!e || e.id !== i + 1 || !text(e.key) || !text(e.title) || !text(e.at) || !Number.isInteger(e.amount)) fail('Ligne abîmée');
  });
  if (s.xp.some(e => !CATS.includes(e.cat) || typeof e.toChar !== 'boolean')) fail('Ligne XP abîmée');
  if (balance(s) < 0) fail('Solde négatif');
  upgrade(s);
  if (![s.missions, s.rewards, s.inventory].every(Array.isArray) || !(s.rate > 0)) fail('Données abîmées');
  s.missions.forEach(checkMission);
  checkMoney(s.money);
  if (!Array.isArray(s.events) || !str(s.name)) fail('Données abîmées');
  s.events.forEach(checkEvent);
  const int = v => Number.isInteger(v) && v >= 0 && v <= 1e6;
  if (!Array.isArray(s.tiers) || !Array.isArray(s.achievements) || s.tiers.some(t => !int(t.n) || !t.n || !int(t.coins))
    || s.achievements.some(a => !str(a.id) || !str(a.name) || !str(a.what) || !int(a.goal) || !a.goal || !int(a.coins))) fail('Succès abîmés');
  if (s.daily && (!str(s.daily.date) || !str(s.daily.id))) fail('Daily Quest abîmée'); s.rewards.forEach(checkReward);
  if (s.inventory.some(i => !str(i.id) || !str(i.name) || !str(i.at) || !Number.isInteger(i.price) || typeof i.obtained !== 'boolean')) fail('Inventaire abîmé');
  return s;
}
export const toBackup = s => JSON.stringify({ app: 'averys-good-life', exportedAt: new Date().toISOString(), data: s });
export function fromBackup(txt) {
  let f; try { f = JSON.parse(txt); } catch { throw new Error('Fichier illisible'); }
  if (f?.app !== 'averys-good-life') throw new Error("Ce n'est pas une sauvegarde d'Avery's Good Life");
  return check(f.data);
}

/* ---------- missions et boutique ---------- */
export const XP = [5, 10, 15, 25, 40];
export const DURATIONS = ['10 min ou moins', '11 à 30 min', '31 à 60 min', '1 à 3 h', 'Plus de 3 h'];
export const LEVELS = ['Simple', 'Moyenne', 'Complexe', 'Très complexe'];
export const STATUS = ['À faire', 'En cours', 'En pause', 'Abandonnée'];
export const autoXp = (duration, complexity) => XP[[0, 1, 2, 2, 3, 3, 4, 4][duration + complexity]];
export const coinPrice = (euros, rate) => Math.max(1, Math.round(euros * rate));
const upsert = (list, item) => list.some(x => x.id === item.id) ? list.map(x => x.id === item.id ? item : x) : [...list, item];
const put = (state, field, item) => ({ ok: true, state: { ...state, [field]: upsert(state[field], item) } });
export const saveMission = (s, m) => { checkMission(m); return put(s, 'missions', m); };
export const saveReward = (s, r) => { checkReward(r); return put(s, 'rewards', r); };
export function buy(state, purchaseId, reward) {
  const r = spend(state, `buy:${purchaseId}`, reward.price, `Achat : ${reward.name}`);
  if (r.ok) r.state.inventory = [...r.state.inventory, { id: purchaseId, name: reward.name, price: reward.price, at: new Date().toISOString(), obtained: false }];
  return r;
}
export const obtain = (s, id) => ({ ok: true, state: { ...s, inventory: s.inventory.map(i => i.id === id ? { ...i, obtained: !i.obtained } : i) } });
const str = v => typeof v === 'string' && v.length < 500;
function checkMission(m) {
  if (!(m && str(m.id) && str(m.title) && m.title.trim() && str(m.desc) && str(m.due) && CATS.includes(m.cat) && XP.includes(m.xp)
    && ['once', 'long'].includes(m.type) && STATUS.includes(m.status) && DURATIONS[m.duration] && LEVELS[m.complexity]
    && Array.isArray(m.subs) && m.subs.every(t => str(t.t) && typeof t.done === 'boolean'))) throw new Error('Mission incomplète ou abîmée');
  if (m.repeat) checkRepeat(m.repeat);
}
function checkReward(r) {
  if (!(r && str(r.id) && str(r.name) && r.name.trim() && str(r.cat) && str(r.desc) && typeof r.wish === 'boolean'
    && (r.price === null || (Number.isInteger(r.price) && r.price > 0)) && (r.euros === null || (Number.isFinite(r.euros) && r.euros >= 0))))
    throw new Error('Récompense incomplète ou abîmée');
}
const CATALOGUE = {
  'Beauty & Self-care': ['Huile pour les cheveux', 'Brosse brushing séchante Revlon', 'Maquillage', 'Manucure', 'Massage'],
  'Fashion & Style': ['Tenue de danse', 'Vêtements pour capsule wardrobe', 'Bijoux', 'Ceinture', 'Chaussures', 'Sac', 'Accessoires de danse'],
  'Knowledge & Culture': ['Livres', 'Stage de chant', 'Stage de danse', 'Stage de théâtre', 'Stage de comédie musicale', 'Cours particuliers', 'Livre spécial / édition collector'],
  'Health & Fitness': ['Inscription en salle de sport'],
  'Experiences': ['Date surprise', 'Sortie cinéma', 'Restaurant ou brunch', 'Journée shopping', 'Place de spectacle ou comédie musicale', 'Week-end ou escapade'],
};
export const SHOP_CATS = Object.keys(CATALOGUE);
/** Complète les anciennes sauvegardes, qui n'avaient ni missions ni boutique. */
export function upgrade(s) {
  s.missions ??= [];
  if (!s.seeded) { s.missions = [...seedMissions(autoXp), ...s.missions]; s.seeded = true; }
  s.tiers ??= structuredClone(TIERS); s.achievements ??= structuredClone(ACHIEVEMENTS);
  s.money ??= emptyMoney(); s.events ??= []; s.name ??= 'Avery';
  s.inventory ??= []; s.rate ??= 5;
  s.rewards ??= SHOP_CATS.flatMap((cat, i) => CATALOGUE[cat].map((name, j) => ({ id: `r${i}-${j}`, name, cat, desc: '', euros: null, price: null, wish: false })));
  return s;
}

/* ---------- périodicité ---------- */
export const UNITS = { day: 'jour(s)', week: 'semaine(s)', month: 'mois' };
const dayNumber = d => { const [y, m, j] = d.split('-').map(Number); return Date.UTC(y, m - 1, j) / 864e5; };
const fromNumber = n => new Date(n * 864e5).toISOString().slice(0, 10);
/** Premier jour de la période qui contient `day`. Les semaines commencent le lundi. */
export function periodStart({ every, unit, start }, day) {
  if (unit === 'month') { const num = d => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1;
    const n = num(start) + Math.floor((num(day) - num(start)) / every) * every;
    return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}-01`; }
  const monday = n => n - (n + 3) % 7, size = unit === 'week' ? 7 * every : every;
  const first = unit === 'week' ? monday(dayNumber(start)) : dayNumber(start);
  return fromNumber(first + Math.floor((dayNumber(day) - first) / size) * size);
}
/** Avancement de la période en cours : nombre fait, prochaine clé libre, dernière clé à annuler. */
export function progress(state, m, day = localDay()) {
  const period = periodStart(m.repeat, day), prefix = `${m.id}|${period}#`;
  const slots = new Set(state.xp.filter(e => e.key.startsWith(prefix)).map(e => +e.key.slice(prefix.length)));
  const done = [...slots].filter(n => isDone(state, prefix + n)).sort((a, b) => a - b);
  let next = 1; while (done.includes(next)) next++;
  const { times, extra } = m.repeat, limit = extra < 0 ? Infinity : times + extra;
  return { period, count: done.length, open: done.length < limit, occurrence: `${period}#${next}`, last: done.length ? prefix + done.at(-1) : null };
}
function checkRepeat(r) {
  const int = v => Number.isInteger(v) && v >= 1 && v <= 99;
  if (!(int(r.times) && int(r.every) && Object.hasOwn(UNITS, r.unit) && [-1, 0, 1].includes(r.extra) && /^\d{4}-\d\d-\d\d$/.test(r.start))) throw new Error('Périodicité abîmée');
}

/* ---------- succès, paliers, régularité ---------- */
const TIERS = [{ n: 10, coins: 10 }, { n: 25, coins: 20 }, { n: 50, coins: 40 }, { n: 100, coins: 75 }];
const ACHIEVEMENTS = [
  { id: 'first', name: 'First Steps', what: 'missions terminées', goal: 10, coins: 10 },
  { id: 'book', name: 'Bookworm', what: 'sessions de lecture', goal: 10, coins: 10, missions: ['s-r-health-5'] },
  { id: 'active', name: 'Active Soul', what: 'séances de sport', goal: 10, coins: 10, missions: ['s-r-health-1'] },
  { id: 'dance', name: 'Dancing Queen', what: 'sessions de danse', goal: 25, coins: 20, missions: ['s-r-arts-0', 's-r-arts-1'] },
  { id: 'walk', name: 'Walking Legend', what: 'réalisations de marche', goal: 50, coins: 40, missions: ['s-r-health-0'] },
  { id: 'routine', name: 'Master of Routine', what: 'missions récurrentes', goal: 100, coins: 75, recurring: true },
];
/** Nombre de validations encore actives, par mission. */
export function counts(state) {
  const keys = new Map(), out = {};
  for (const e of state.xp) if (e.toChar) keys.set(e.key, (keys.get(e.key) || 0) + e.amount);
  for (const [k, v] of keys) if (v > 0) { const id = k.slice(0, k.lastIndexOf('|')); out[id] = (out[id] || 0) + 1; }
  return out;
}
export function achievements(state) {
  const c = counts(state), recurring = new Set(state.missions.filter(m => m.repeat).map(m => m.id));
  return state.achievements.map(a => ({ ...a, count: Object.entries(c).reduce((t, [id, n]) =>
    (a.recurring ? recurring.has(id) : !a.missions || a.missions.includes(id)) ? t + n : t, 0) }));
}
function goals(state) {
  const list = [], c = counts(state);
  for (let l = 2; l <= levelFrom(charXp(state)).level; l++) list.push({ key: `level:${l}`, title: `Niveau ${l}`, coins: LEVEL_COINS, reached: true });
  list.push({ key: 'ach:longsave', title: 'Objectif long terme atteint', coins: state.money.longCoins, reached: state.money.longGoal > 0 && savedTotal(state.money) >= state.money.longGoal });
  for (const a of achievements(state)) list.push({ key: `ach:${a.id}`, title: a.name, coins: a.coins, reached: a.count >= a.goal });
  for (const m of state.missions.filter(m => m.repeat)) state.tiers.forEach((t, i) =>
    list.push({ key: `mile:${m.id}:${i}`, title: `${m.title} × ${t.n}`, coins: t.coins, reached: (c[m.id] || 0) >= t.n }));
  return list;
}
/** Jours d'affilée avec au moins une mission. Aucun bonus, aucune pénalité. */
export function streak(state, today = localDay()) {
  const active = new Map();
  for (const e of state.xp) if (e.toChar) active.set(e.key, { sum: (active.get(e.key)?.sum || 0) + e.amount, day: e.amount > 0 ? localDay(new Date(e.at)) : active.get(e.key)?.day });
  const days = [...new Set([...active.values()].filter(v => v.sum > 0).map(v => dayNumber(v.day)))].sort((a, b) => a - b);
  let best = 0, run = 0, prev;
  for (const d of days) { run = d === prev + 1 ? run + 1 : 1; prev = d; best = Math.max(best, run); }
  return { current: dayNumber(today) - prev <= 1 ? run : 0, best, total: days.length };
}

/* ---------- Daily Quest ---------- */
export function pickDaily(state, day = localDay(), random = Math.random) {
  if (state.daily?.date === day) return { ok: false, state };
  const since = dayNumber(day) - 14, recent = state.dailyRecent || [], lastCat = state.daily && LIBRARY.find(q => q.id === state.daily.id)?.cat;
  const activity = cat => state.xp.filter(e => e.cat === cat && e.toChar && dayNumber(localDay(new Date(e.at))) >= since).reduce((t, e) => t + Math.sign(e.amount), 0);
  // les catégories peu actives sortent plus souvent ; jamais la même que la veille
  const weights = CATS.map(c => c === lastCat ? 0 : 1 / (1 + Math.max(0, activity(c))) ** 1.5);
  let r = random() * weights.reduce((a, b) => a + b), i = 0; while (i < CATS.length - 1 && (r -= weights[i]) >= 0) i++;
  const pool = LIBRARY.filter(q => q.cat === CATS[i] && !recent.includes(q.id)), list = pool.length ? pool : LIBRARY.filter(q => q.cat === CATS[i]);
  const quest = list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  return { ok: true, state: { ...state, daily: { date: day, id: quest.id, ignored: false }, dailyRecent: [...recent, quest.id].slice(-40) } };
}
export const ignoreDaily = (s, ignored) => ({ ok: true, state: { ...s, daily: { ...s.daily, ignored } } });

/* ---------- finances ---------- */
/** Modifie les finances, puis paie ou reprend le succès d'épargne long terme. */
export function moneyChange(state, fn) {
  const s = copy(state); fn(s.money); checkMoney(s.money);
  const before = goals(state).find(g => g.key === 'ach:longsave'), after = goals(s).find(g => g.key === 'ach:longsave');
  const paid = net(s.coins, 'ach:longsave'); let coins = 0; const unlocked = [];
  if (after.reached && paid <= 0 && after.coins) { s.coins.push(line(s.coins, { key: after.key, title: after.title, amount: after.coins })); coins = after.coins; unlocked.push(after.title); }
  else if (before.reached && !after.reached && paid > 0 && balance(s) >= paid) s.coins.push(line(s.coins, { key: after.key, title: `Annulation : ${after.title}`, amount: -paid }));
  return { ok: true, state: s, coins, unlocked };
}
/** Clôture : bonus en Life Management seulement, jamais retirés. */
export function closeMonth(state, month, today) {
  if (!canClose(state.money, month, today)) return { ok: false, state };
  const x = summary(state.money, month, today);
  const budgetOk = x.budget > 0 && x.spent > 0 && x.spent <= x.budget, savingOk = state.money.savingGoal > 0 && x.saved >= state.money.savingGoal;
  let s = copy(state), gained = 0;
  for (const [ok, id, title, amount] of [[budgetOk, 'bonus-budget', 'Budget respecté', s.money.bonus.budget], [savingOk, 'bonus-saving', 'Épargne atteinte', s.money.bonus.saving]]) {
    if (!ok || !amount) continue;
    const r = validate(s, { mission: id, occurrence: month, title: `${title} (${month})`, amount, cat: 'life', toChar: false });
    if (r.ok) { s = r.state; gained += amount; }
  }
  s.money.months[month] = { ...s.money.months[month], closed: { at: new Date().toISOString(), budgetOk, savingOk } };
  return { ok: true, state: s, gained };
}

/* ---------- calendrier et statistiques ---------- */
export const addDays = (day, n) => fromNumber(dayNumber(day) + n);
export const mondayOf = day => addDays(day, -((dayNumber(day) + 3) % 7));
/** Validations encore actives, avec leur jour réel. */
export function history(state) {
  const map = new Map();
  for (const e of state.xp) {
    const v = map.get(e.key) || { sum: 0 }; v.sum += e.amount;
    if (e.amount > 0) Object.assign(v, { key: e.key, id: e.key.slice(0, e.key.lastIndexOf('|')), day: localDay(new Date(e.at)), amount: e.amount, title: e.title, cat: e.cat, toChar: e.toChar });
    map.set(e.key, v);
  }
  return [...map.values()].filter(v => v.sum > 0);
}
/** Régularité des habitudes déjà commencées, sur 30 jours au plus. */
export function habitRate(state, today = localDay()) {
  const all = history(state).filter(h => h.toChar); let got = 0, expected = 0;
  for (const m of state.missions.filter(m => m.repeat && m.status !== 'En pause' && m.status !== 'Abandonnée')) {
    const mine = all.filter(h => h.id === m.id); if (!mine.length) continue;
    const first = mine.map(h => h.day).sort()[0], from = first > addDays(today, -29) ? first : addDays(today, -29);
    const span = dayNumber(today) - dayNumber(from) + 1, size = m.repeat.every * { day: 1, week: 7, month: 30 }[m.repeat.unit];
    const want = m.repeat.times * Math.max(1, span / size);
    got += Math.min(mine.filter(h => h.day >= from && h.day <= today).length, want); expected += want;
  }
  return expected ? Math.round(100 * got / expected) : null;
}
export function series(state) {
  const days = [...new Set(history(state).filter(h => h.toChar).map(h => h.day))].sort(), out = [];
  for (const d of days) { const last = out.at(-1); if (last && addDays(last.end, 1) === d) { last.end = d; last.length++; } else out.push({ start: d, end: d, length: 1 }); }
  return out;
}
export function checkEvent(e) {
  if (!(e && str(e.id) && str(e.title) && e.title.trim() && /^\d{4}-\d\d-\d\d$/.test(e.date) && str(e.time) && str(e.note))) throw new Error('Événement incomplet ou abîmé');
}
export const saveEvent = (s, e) => { checkEvent(e); return put(s, 'events', e); };
export const removeEvent = (s, id) => ({ ok: true, state: { ...s, events: s.events.filter(e => e.id !== id) } });
