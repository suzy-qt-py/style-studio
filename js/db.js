// Tiny IndexedDB wrapper — everything is stored on the user's own device.
// Stores: items (closet pieces), outfits, kv (profile & settings).
const DB = (() => {
  let db = null;

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('style-studio', 1);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('outfits')) d.createObjectStore('outfits', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      req.onsuccess = () => { db = req.result; resolve(); };
      req.onerror = () => reject(req.error);
    });
  }

  function request(store, mode, op) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const r = op(tx.objectStore(store));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  return {
    open,
    all: (store) => request(store, 'readonly', (s) => s.getAll()),
    get: (store, key) => request(store, 'readonly', (s) => s.get(key)),
    put: (store, val) => request(store, 'readwrite', (s) => s.put(val)),
    del: (store, key) => request(store, 'readwrite', (s) => s.delete(key)),
    kvGet: (key) => request('kv', 'readonly', (s) => s.get(key)),
    kvSet: (key, val) => request('kv', 'readwrite', (s) => s.put(val, key)),
  };
})();
