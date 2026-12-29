// v7.5 : photos du téléphone vers ICE, sans appli à installer. v7.8 : la même page sert de télécommande (lib/telecommande.js).
// ICE crée un lien secret (32 octets au hasard) gardé dans ce profil Chrome, l'enregistre sur le serveur d'ICE (qui n'en garde
// que l'empreinte) et l'affiche en QR code. Le téléphone ouvre la page du lien (à mettre une fois sur l'écran d'accueil),
// réduit ses photos à 1600 px, les chiffre et les envoie. ICE les récupère ici (toutes les 5 min en arrière-plan, toutes les
// 4 s quand ICE est ouvert et que le téléphone sert, en continu pendant un envoi), les déchiffre et les garde dans le cache « ice-telephone » jusqu'à leur import dans un lot ;
// le serveur les efface dès qu'elles sont arrivées (au plus tard après 7 jours).
import { urlServeur, enTetesServeur } from './serveur.js';

const CACHE = 'ice-telephone';
const enc = new TextEncoder();
const reglages = async () => (await chrome.storage.local.get('settings')).settings || {};
const lire = async () => (await chrome.storage.local.get('iceTel')).iceTel || null;

function nouveauJeton() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function cleDe(jeton) { // même calcul que sur le téléphone : la clé ne passe jamais par le serveur
  const ikm = await crypto.subtle.importKey('raw', enc.encode(jeton), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ICE-photos-v1'), info: enc.encode('aes-gcm') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
function deBase64(t) { const s = atob(t); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
async function appel(url, jeton, opts = {}) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), opts.delai || 30000);
  try { return await fetch(url, { ...opts, cache: 'no-store', signal: ctrl.signal, headers: { ...(await enTetesServeur()), 'x-tel': jeton, ...(opts.headers || {}) } }); }
  finally { clearTimeout(t); }
}

// Le serveur d'ICE sait-il recevoir les photos du téléphone ? (serveur v1.2 et plus)
export async function telDispo(etat) { return !!etat?.tel; }

// Le lien de ce profil Chrome : { jeton, url, lie (serveur où il est enregistré) } ; creer = en fabriquer un s'il n'y en a pas
export async function lienTel({ creer = false } = {}) {
  const srv = urlServeur(await reglages());
  if (!srv) throw new Error('Le serveur d\'ICE n\'est pas configuré.');
  let t = await lire();
  if (!t?.jeton) { if (!creer) return null; t = { jeton: nouveauJeton(), cree: Date.now() }; await chrome.storage.local.set({ iceTel: t }); }
  if (t.lie !== srv) {
    let r, j = null;
    try { r = await appel(srv + '/v1/tel/lier', t.jeton, { method: 'POST' }); j = await r.json().catch(() => null); }
    catch { throw new Error('Le serveur d\'ICE ne répond pas (connexion ?). Réessaie dans un instant.'); }
    if (!r.ok) throw new Error(r.status === 404 ? 'Le serveur d\'ICE n\'a pas encore cette fonction : elle arrive bientôt.' : (j?.error?.message || 'Le serveur d\'ICE a refusé.'));
    t = { ...t, lie: srv }; await chrome.storage.local.set({ iceTel: t });
  }
  chrome.runtime.sendMessage({ type: 'telActiver' }).catch(() => {}); // relève automatique en arrière-plan
  return { ...t, url: `${srv}/m/${t.jeton}` };
}

// « Changer de lien » : l'ancien QR code ne marche plus (et ses photos pas encore reçues sont effacées)
export async function changerLienTel() {
  const t = await lire();
  if (t?.jeton && t.lie) { try { await appel(t.lie + '/v1/tel/delier', t.jeton, { method: 'POST', delai: 10000 }); } catch {} }
  await chrome.storage.local.remove(['iceTel', 'iceTelVu', 'iceTelSync', 'iceTelEnvoi']); // v7.8 : le nouveau lien repart de zéro (annonces renvoyées)
  return lienTel({ creer: true });
}

// Va chercher les photos envoyées par le téléphone : déchiffrées dans le cache local, puis effacées du serveur.
// Une seule relève à la fois dans ce contexte ; le verrou « ice-tel » évite que l'onglet ICE et l'arrière-plan la fassent ensemble.
let enCours = null;
export function recevoirTel() {
  return enCours ||= (async () => {
    try {
      if (!navigator.locks) return await relever();
      return await navigator.locks.request('ice-tel', { ifAvailable: true }, verrou => verrou ? relever() : { n: 0, occupe: true });
    } finally { enCours = null; }
  })();
}
async function relever() {
  const t = await lire(); if (!t?.jeton || !t.lie) return { n: 0 };
  const srv = t.lie;
  let r;
  try { r = await appel(srv + '/v1/tel/liste', t.jeton); } catch { return { n: 0, horsLigne: true }; }
  if (r.status === 404) { // le serveur ne connaît plus ce lien (oublié, ou serveur remis à zéro) : ICE le réenregistrera à la prochaine ouverture du QR code
    await chrome.storage.local.set({ iceTel: { ...t, lie: null } });
    return { n: 0, perdu: true };
  }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) return { n: 0, erreur: j?.error?.message || 'serveur' };
  await chrome.storage.local.set({ iceTelVu: { tel: Number(j.tel) || 0, at: Date.now() } });
  const ordres = Array.isArray(j.ordres) ? j.ordres : []; // v7.8 : ordres du téléphone (« Publier »…), traités par l'arrière-plan
  const liste = j.photos || [], ev = j.envoi || null; // serveur v1.5 : { id, total, fini, age }
  // Suivi pour la barre « Photos du téléphone » ; tant que l'envoi dure, les photos reçues attendent (tout le lot est trié d'un coup).
  let E = (await chrome.storage.local.get('iceTelEnvoi')).iceTelEnvoi || null;
  const neuf = ev && E?.id !== ev.id && (!ev.fini || liste.length);
  if (neuf || (liste.length && (!E || E.fini))) E = { id: ev?.id || '', total: 0, recues: 0, debut: Date.now(), maj: Date.now(), fini: false };
  if (!E || E.fini) return { n: 0, ordres };
  const fermee = !ev || ev.id !== E.id || ev.fini; // le téléphone n'enverra plus rien pour cet envoi
  const noter = async () => {
    E.total = fermee ? E.recues + reste : Math.max(ev.total, E.recues + reste);
    await chrome.storage.local.set({ iceTelEnvoi: E });
  };
  let reste = liste.length;
  await noter();
  const cle = await cleDe(t.jeton), cache = await caches.open(CACHE); let n = 0, illisibles = 0, coupe = false, aDire = [];
  const accuser = async () => { // le serveur efface ce qui est arrivé ; le téléphone voit le nombre avancer
    const ids = aDire; aDire = []; if (!ids.length) return;
    try { await appel(srv + '/v1/tel/recu', t.jeton, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) }); } catch {}
  };
  const arrivee = async (id, compte = true) => { aDire.push(id); reste--; if (compte) { n++; E.recues++; } E.maj = Date.now(); await noter(); if (aDire.length >= 8) await accuser(); };
  const une = async p => {
    const k = `https://ice.local/tel/${p.id}`;
    if (await cache.match(k)) return arrivee(p.id, false); // déjà reçue et comptée (coupure juste avant l'effacement)
    try {
      const rr = await appel(`${srv}/v1/tel/photo/${p.id}`, t.jeton, { delai: 60000 });
      if (rr.status === 404) { reste--; return; }
      if (!rr.ok) { coupe = true; return; }
      const brut = deBase64(await rr.text());
      const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: brut.subarray(0, 12) }, cle, brut.subarray(12));
      await cache.put(k, new Response(new Blob([clair], { type: 'image/jpeg' }), { headers: {
        'content-type': 'image/jpeg', 'x-nom': encodeURIComponent(p.nom || 'photo.jpg'), 'x-pris': String(Number(p.pris) || 0), 'x-recue': String(Date.now()),
      } }));
      await arrivee(p.id);
    } catch (e) {
      if (e?.name === 'OperationError' || e?.name === 'InvalidCharacterError') { illisibles++; await arrivee(p.id, false); return; } // jamais lisible : on ne la garde pas sur le serveur
      coupe = true; // réseau coupé : la suite à la prochaine relève
    }
  };
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(6, liste.length) }, async () => { while (!coupe && k < liste.length) await une(liste[k++]); })); // 6 à la fois
  await accuser();
  // Fini : le téléphone l'a dit et tout est là. Téléphone éteint ou coupé en route : on n'attend pas plus d'une minute la suite.
  if ((fermee && !reste && liste.length < 300) || Date.now() - E.maj > SILENCE) E.fini = true;
  await noter();
  return { n, illisibles, restantes: reste, ordres, envoi: !E.fini };
}
const SILENCE = 60e3;
// Un envoi est-il en route ? (sans nouvelle depuis 5 min, ICE prend ce qui est arrivé)
const envoiEnRoute = async () => { const e = (await chrome.storage.local.get('iceTelEnvoi')).iceTelEnvoi; return !!e && !e.fini && Date.now() - e.maj < 5 * 60e3; };

// Photos reçues, pas encore importées dans un lot
export async function photosTelRecues() {
  if (await envoiEnRoute()) return []; // le tri attend la fin de l'envoi : un vêtement n'est jamais coupé en deux
  const cache = await caches.open(CACHE), out = [];
  for (const req of await cache.keys()) {
    const r = await cache.match(req); if (!r) continue;
    let nom = 'photo.jpg'; try { nom = decodeURIComponent(r.headers.get('x-nom') || nom); } catch {}
    out.push({ cle: req.url, nom, pris: Number(r.headers.get('x-pris')) || 0, recue: Number(r.headers.get('x-recue')) || 0, blob: await r.blob() });
  }
  return out.sort((a, b) => (a.pris || a.recue) - (b.pris || b.recue));
}
export async function nbTelRecues() { if (await envoiEnRoute()) return 0; return (await (await caches.open(CACHE)).keys()).length; }
export async function oublierTelRecues(cles) { const cache = await caches.open(CACHE); await Promise.all(cles.map(k => cache.delete(k))); }
