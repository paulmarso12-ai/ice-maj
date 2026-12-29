// ICE – mise à jour en un clic (v5.7 ; v7.6 : un seul clic dans tous les cas, messages clairs selon le dossier choisi).
// ICE télécharge la dernière version depuis MAJ_URL, vérifie la signature de Paul, écrit les fichiers
// dans son propre dossier (accès donné une seule fois), puis redémarre. Rien n'est écrit si la signature est fausse.
// v7.6 : le redémarrage est fait par l'arrière-plan d'ICE (même si l'onglet se ferme), puis ICE se rouvre tout seul sur
// Réglages › Mise à jour et vérifie qu'il tourne bien avec la nouvelle version (sinon : Chrome utilise un autre dossier, on le dit).
// Jamais d'écriture dans un dossier qui n'est pas ICE, ni dans une copie plus ancienne que la version qui tourne.
import { LICENCE_CONF } from './licence.js';
export const MAJ_URL = 'https://raw.githubusercontent.com/paulmarso12-ai/ice-maj/main/version.json'; // adresse fixe du fichier version.json (vide = mise à jour en un clic pas encore branchée)

const b64u = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0));
export const plusRecente = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
export const versionActuelle = () => chrome.runtime.getManifest().version;

export async function infoMaj(url = MAJ_URL) {
  if (!url) return null;
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('serveur de mise à jour injoignable (' + r.status + ')');
  const j = await r.json();
  return { ...j, nouvelle: plusRecente(j.version, versionActuelle()), zipUrl: new URL(j.zip, url).href };
}

// --- dossier d'ICE (handle gardé dans IndexedDB) ---
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('ice-maj', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const kv = async (k, v) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', v === undefined ? 'readonly' : 'readwrite'); const s = t.objectStore('kv'); const q = v === undefined ? s.get(k) : s.put(v, k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };

// v7.6 : on compare la version écrite dans le dossier à celle qui tourne, pour dire exactement ce qui se passe
async function versionDuDossier(dir) {
  try { const f = await (await dir.getFileHandle('manifest.json')).getFile(); const m = JSON.parse(await f.text()); return /ICE/.test(m.name || '') ? String(m.version || '') : null; } catch { return null; }
}
export async function verifierDossier(dir) {
  const v = await versionDuDossier(dir), a = versionActuelle();
  if (!v) return { cas: 'pas-ice' };
  if (v === a) return { cas: 'ok', version: v };
  return { cas: plusRecente(v, a) ? 'plus-recent' : 'plus-ancien', version: v };
}
const erreur = (message, extra) => Object.assign(new Error(message), extra);
const AIDE = 'Clique « Voir le dossier d\'ICE » : Chrome affiche son emplacement sous ICE, à « Chargé depuis ». Puis choisis ce dossier-là.';
export const oublierDossier = () => kv('dossier', null).catch(() => {});
export const dossierRetenu = async () => !!(await kv('dossier').catch(() => null)); // l'accès au dossier a déjà été donné

export async function dossierIce(demander = true) {
  let dir = await kv('dossier').catch(() => null);
  if (dir) {
    let p = await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied');
    if (p !== 'granted' && demander) p = await dir.requestPermission({ mode: 'readwrite' }).catch(() => 'denied');
    if (p === 'granted') {
      const e = await verifierDossier(dir);
      if (e.cas === 'ok' || e.cas === 'plus-recent') return dir;
      await oublierDossier(); // ancienne copie, ou dossier vidé : on l'oublie et on redemande le bon
    }
    if (!demander) return null;
  }
  if (!demander) return null;
  if (!window.showDirectoryPicker) throw new Error('ce navigateur ne permet pas la mise à jour automatique');
  try { dir = await window.showDirectoryPicker({ id: 'ice-dossier', mode: 'readwrite' }); }
  catch (e) { if (e.name === 'SecurityError') throw erreur('clique encore une fois sur « Mettre à jour ICE » pour choisir le dossier.', { code: 'reclic' }); throw e; }
  const e = await verifierDossier(dir), a = versionActuelle();
  if (e.cas === 'pas-ice') throw erreur(`ce dossier n'est pas celui d'ICE. Choisis le dossier « ice-vinted » (celui qui contient manifest.json). ${AIDE}`, { code: 'pas-ice', action: 'extensions' });
  if (e.cas === 'plus-ancien') throw erreur(`ce dossier contient une ancienne copie d'ICE (v${e.version}) : ton ICE tourne en v${a} depuis un autre dossier. ${AIDE}`, { code: 'plus-ancien', version: e.version, action: 'extensions' });
  await kv('dossier', dir); return dir;
}

// v7.6 : avant de redémarrer, ICE note la version attendue. L'arrière-plan d'ICE fait le redémarrage (même si cet onglet se ferme),
// puis rouvre ICE sur Réglages › Mise à jour, qui dit si tout s'est bien passé (bilanRedemarrage).
const RECENT = 15 * 60e3;
export async function redemarrerIce(note = null, hash = '#maj') {
  if (note) await chrome.storage.local.set({ iceMaj: { ...note, t: Date.now() } });
  const r = await chrome.runtime.sendMessage({ type: 'iceRedemarrer', hash }).catch(() => null);
  if (!r?.ok) setTimeout(async () => { await chrome.storage.local.set({ iceRouvrir: { t: Date.now(), hash } }).catch(() => {}); chrome.runtime.reload(); }, 800);
}
// Bilan à la réouverture d'ICE après ce redémarrage (affiché une seule fois)
export async function bilanRedemarrage() {
  const { iceMaj: m } = await chrome.storage.local.get('iceMaj'), a = versionActuelle();
  if (!m || m.vu || Date.now() - m.t > RECENT) return null;
  await chrome.storage.local.set({ iceMaj: { ...m, vu: true } });
  if (a === m.version) return { ok: true, version: a, texte: `✓ ICE est à jour : la v${a} est installée.` };
  await oublierDossier(); // les fichiers sont dans un dossier que Chrome n'utilise pas
  return { ok: false, texte: `✗ ICE a redémarré mais tourne toujours en v${a} : Chrome utilise un autre dossier que celui choisi (qui contient la v${m.version}). ${AIDE}`, action: 'extensions' };
}

// --- lecture d'un zip (stockage ou deflate) ---
async function dezipper(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip illisible');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = [];
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('zip abîmé');
    const meth = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const nom = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (nom.endsWith('/')) continue;
    const d0 = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), brut = u8.subarray(d0, d0 + csize);
    let data;
    if (meth === 0) data = brut;
    else if (meth === 8) data = new Uint8Array(await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else throw new Error('zip : compression non gérée');
    out.push({ nom, data });
  }
  return out;
}

export async function mettreAJour(etape = () => {}, url = MAJ_URL) {
  const info = await infoMaj(url); if (!info) throw new Error('mise à jour en un clic pas encore branchée');
  if (!info.nouvelle) return { deja: true, version: versionActuelle() };
  const a = versionActuelle();
  const dir = await dossierIce(true); // demande l'accès au dossier la 1re fois
  const e = await verifierDossier(dir);
  // v7.6 : la nouvelle version est déjà dans le dossier (mise à jour faite depuis un autre profil Chrome, ou redémarrage interrompu) :
  // rien à télécharger, ICE redémarre simplement pour l'utiliser
  if (e.version === info.version || plusRecente(e.version, info.version)) {
    const { iceMaj: m } = await chrome.storage.local.get('iceMaj');
    if (m?.vu && m.depuis === a && m.version === e.version && Date.now() - m.t < RECENT) { // déjà redémarré pour elle, sans effet
      await oublierDossier();
      throw erreur(`ce dossier contient déjà ICE v${e.version}, mais Chrome fait tourner la v${a} depuis un autre dossier. ${AIDE}`, { code: 'autre-dossier', action: 'extensions' });
    }
    etape(`La v${e.version} est déjà dans ton dossier : ICE redémarre pour l'utiliser…`);
    await redemarrerIce({ version: e.version, depuis: a, ecrit: false });
    return { recharge: true, version: e.version };
  }
  etape(`Téléchargement de la v${info.version}…`);
  const r = await fetch(info.zipUrl, { cache: 'no-store' }); if (!r.ok) throw new Error('téléchargement impossible (' + r.status + ')');
  const buf = await r.arrayBuffer();
  etape('Vérification de la signature…');
  const k = await crypto.subtle.importKey('jwk', LICENCE_CONF.PUB, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64u(info.sig || ''), new Uint8Array(buf));
  if (!ok) throw new Error('signature fausse : mise à jour refusée, rien n\'a été changé');
  const fichiers = (await dezipper(buf)).map(f => ({ ...f, nom: f.nom.replace(/^ice-vinted\//, '') })).filter(f => f.nom && !f.nom.includes('..') && !f.nom.startsWith('/'));
  const man = fichiers.find(f => f.nom === 'manifest.json'); if (!man) throw new Error('zip sans manifest');
  if (JSON.parse(new TextDecoder().decode(man.data)).version !== info.version) throw new Error('version du zip incohérente');
  etape(`Installation (${fichiers.length} fichiers)…`);
  fichiers.sort((a, b) => (a.nom === 'manifest.json') - (b.nom === 'manifest.json')); // manifest en dernier
  for (const f of fichiers) {
    const parts = f.nom.split('/'); let d = dir;
    for (const s of parts.slice(0, -1)) d = await d.getDirectoryHandle(s, { create: true });
    const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable(); await w.write(f.data); await w.close();
  }
  etape(`ICE v${info.version} installé, redémarrage…`);
  await redemarrerIce({ version: info.version, depuis: a, ecrit: true });
  return { ok: true, version: info.version };
}
