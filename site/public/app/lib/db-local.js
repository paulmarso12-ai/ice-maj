// Petite base locale (IndexedDB) : photos + articles. Rien ne quitte l'ordinateur sauf vers l'API Claude.
import { reglerVente } from './ventes.js';
// v8.6 : une fiche vendue (vente vue par ICE, cochée à la main, sur le site…) : son annonce Leboncoin passe « à retirer », quel que soit le chemin
// puis, pour les trois sites : une vente sur l'un retire les annonces des deux autres (lib/ventes.js).
const avantEcrire = (store, obj) => store === 'items' ? reglerVente(obj) : obj;
const DB_NAME = 'ice-vinted';
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('photos', { keyPath: 'id' });
      db.createObjectStore('items', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const db = {
  put: (store, obj) => tx(store, 'readwrite', s => req(s.put(avantEcrire(store, obj)))),
  get: (store, id) => tx(store, 'readonly', s => req(s.get(id))),
  all: (store) => tx(store, 'readonly', s => req(s.getAll())),
  del: (store, id) => tx(store, 'readwrite', s => req(s.delete(id))),
  clear: (store) => tx(store, 'readwrite', s => req(s.clear())),
  // v8.3.1 : passage des lots vers une autre installation d'ICE, par paquets (sans charger toutes les photos d'un coup)
  count: (store) => tx(store, 'readonly', s => req(s.count())),
  keys: (store) => tx(store, 'readonly', s => req(s.getAllKeys())),
  getMany: (store, ids) => tx(store, 'readonly', s => Promise.all(ids.map(id => req(s.get(id))))),
  // v7.2 : plusieurs écritures d'un seul coup (tout ou rien) : un article et ses photos, même si Chrome se ferme au milieu
  putMany: (liste) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction([...new Set(liste.map(([st]) => st))], 'readwrite');
    for (const [st, obj] of liste) t.objectStore(st).put(avantEcrire(st, obj));
    t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('écriture annulée'));
  })),
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
