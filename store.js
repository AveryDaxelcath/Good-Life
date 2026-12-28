// Base locale IndexedDB. Lecture et écriture se font dans la même transaction.
import { emptyState, check } from './engine.js';
let db;
export async function open() {
  db = await new Promise((ok, no) => { const r = indexedDB.open('avery', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  return read();
}
const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error || new Error('Écriture refusée')); });
export async function read() {
  const t = db.transaction('kv'), r = t.objectStore('kv').get('state'); await done(t);
  return r.result ? check(r.result) : emptyState();
}
/** fn reçoit l'état le plus récent et renvoie { ok, state }. backup=true garde l'ancien état. */
export async function update(fn, backup = false) {
  const t = db.transaction('kv', 'readwrite'), kv = t.objectStore('kv'); let out, err;
  const r = kv.get('state');
  r.onsuccess = () => { try { const old = r.result || emptyState(); if (!backup) check(old); out = fn(old);
    if (out.ok) { if (backup) kv.put(old, 'before-restore'); kv.put(out.state, 'state'); } } catch (e) { err = e; t.abort(); } };
  try { await done(t); } catch (e) { throw err || e; }
  return out;
}
