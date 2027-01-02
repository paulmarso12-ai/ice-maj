// Site ICE : verse d'abord dans l'extension ce qui a été préparé sans elle, puis ouvre l'application.
import { db, dbLocale } from './lib/db.js';
const site = window.iceSite;
async function verser() {
  if (!site.ext) return;
  await site.pret; localStorage.setItem('ice-lie', '1');
  const items = await dbLocale.all('items'), photos = await dbLocale.all('photos');
  const kv = await lireKv(); const mes = kv.settings || {};
  if (!items.length && !photos.length) return;
  const { settings: s = {} } = await chrome.storage.local.get('settings');
  const connus = new Set((s.lots || []).map(l => l.id)), lots = [...(s.lots || []), ...(mes.lots || []).filter(l => !connus.has(l.id))];
  const tpl = new Set((s.templates || []).map(t => t.id)), templates = [...(s.templates || []), ...(mes.templates || []).filter(t => !tpl.has(t.id))];
  for (const p of photos) if (!await db.get('photos', p.id)) await db.put('photos', p);
  for (const i of items) if (!await db.get('items', i.id)) await db.put('items', i);
  await chrome.storage.local.set({ settings: { ...s, lots, templates, lotCourant: s.lotCourant || mes.lotCourant || '' } });
  await dbLocale.clear('items'); await dbLocale.clear('photos'); // seulement après la copie complète
}
const lireKv = () => new Promise(ok => {
  const r = indexedDB.open('ice-site', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => ok({});
  r.onsuccess = () => { const o = {}, c = r.result.transaction('kv').objectStore('kv').openCursor(); c.onsuccess = () => { const x = c.result; if (!x) return ok(o); o[x.key] = x.value; x.continue(); }; c.onerror = () => ok(o); };
});
const { initCoque, lienCoupe } = await import('./coque.js');
try { await verser(); await import('./app.js'); initCoque(); (await import('./ajouts.js')).initAjouts(); (await import('./messages.js')).initMessages(); }
catch (e) { console.error(e); lienCoupe(e.message); }
window.iceLangue?.arriver();
