// Everything lives in this browser's IndexedDB. A write only counts once the database confirms it.
const STORES = ['entries', 'foods', 'meals', 'kv'];
let dbp;
const open = () => (dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('food-log', 1);
  r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
  r.onerror = () => no(r.error); r.onblocked = () => no(new Error('Close other tabs of this app and try again.'));
}));
export async function loadAll() {
  const db = await open(), out = {};
  await Promise.all(STORES.map((s) => new Promise((ok, no) => {
    const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => { out[s] = r.result; ok(); }; r.onerror = () => no(r.error);
  })));
  return out;
}
/** ops: [{ store, put: [...], del: [...ids], clear }] applied in one all-or-nothing transaction. */
export async function write(ops) {
  const db = await open();
  await new Promise((ok, no) => {
    const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
    for (const o of ops) { const s = tx.objectStore(o.store); if (o.clear) s.clear(); for (const id of o.del ?? []) s.delete(id); for (const v of o.put ?? []) s.put(v); }
    tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error ?? new Error('The save was cancelled.'));
  });
  channel?.postMessage('changed');
}
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('food-log') : null;
export const onOtherTab = (fn) => { if (channel) channel.onmessage = fn; };
