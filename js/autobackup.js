// Automatic backups: once a day, when the app opens, a copy of your data is kept inside the
// browser, the last 3. A copy undoes a mistake (a bad edit, a bad restore, Delete all data), but
// it lives in the same browser as the data, so it's no replacement for a backup on Drive.
// Settings → Automatic backups lists them and restores one.
//
// The copies are in IndexedDB, not localStorage: localStorage holds about 5 MB and already keeps
// the data itself, and filling it would make the next save fail. Nothing here throws: if
// IndexedDB can't be used, there are simply no copies.

import { db, restoreBackup } from './storage.js';
import { compactJSON } from './normalize.js';
import { todayISO } from './util.js';

export const AUTO_KEEP = 3;
const DB_NAME = 'tenpin-notebook';
const STORE = 'autoBackups';
// Settings that aren't your games: they change by themselves (an update, a manual backup), so
// they don't make a new copy, and restoring a copy leaves them as they are.
const NOT_DATA = ['seenVersion', 'lastBackup', 'sessionsSinceBackup', 'autoBackup'];

let opening = null;
function openDB() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

const result = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

// Your data as a copy keeps it: everything but the settings in NOT_DATA.
function dataText() {
  const settings = { ...db.settings };
  for (const k of NOT_DATA) delete settings[k];
  return compactJSON({ ...db, settings });
}
const hasData = () => db.sessions.length || db.practice.length || db.laneNotes.length || db.balls.length;

// Takes today's copy, unless the switch is off, there's no data yet, today's copy exists, or
// nothing changed since the last one. The oldest copies beyond AUTO_KEEP go in the same step,
// so two open copies of the app can't both add one. True when a copy was taken.
export async function maybeAutoBackup(now = new Date()) {
  if (db.settings.autoBackup === false || !hasData()) return false;
  try {
    const text = dataText();
    const day = todayISO(now);
    const idb = await openDB();
    const tx = idb.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const all = (await result(store.getAll())).sort((a, b) => a.id.localeCompare(b.id));
    const newest = all.at(-1);
    if (newest && (newest.day === day || newest.text === text)) return false;
    store.put({
      id: now.toISOString(), day, text,
      sessions: db.sessions.length,
      games: db.sessions.reduce((n, s) => n + s.games.length, 0),
    });
    for (const old of all.slice(0, Math.max(0, all.length + 1 - AUTO_KEEP))) store.delete(old.id);
    await finished(tx);
    return true;
  } catch {
    return false;
  }
}

// The copies, newest first: [{ id, day, sessions, games }].
export async function listAutoBackups() {
  try {
    const idb = await openDB();
    const all = await result(idb.transaction(STORE).objectStore(STORE).getAll());
    return all.sort((a, b) => b.id.localeCompare(a.id)).map(({ text, ...info }) => info);
  } catch {
    return [];
  }
}

// Puts copy `id` back, like restoring a backup file (so it can be undone), keeping the backup
// reminder and the switch as they are. Returns its number of sessions, or null if it's gone.
export async function restoreAutoBackup(id) {
  let copy = null;
  try {
    const idb = await openDB();
    copy = await result(idb.transaction(STORE).objectStore(STORE).get(id));
  } catch { /* no copies */ }
  if (!copy) return null;
  return restoreBackup(copy.text, { keep: NOT_DATA });
}

// Removes every copy (for the tests).
export async function clearAutoBackups() {
  try {
    const idb = await openDB();
    const tx = idb.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    await finished(tx);
  } catch { /* nothing to clear */ }
}
