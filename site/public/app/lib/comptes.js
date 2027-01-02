// v8.5 : plusieurs comptes Vinted réunis sur le site d'ICE, sans que leurs accès quittent leur Chrome.
// Un ICE par profil Chrome, un compte Vinted chacun, reliés par un code secret copié d'un site à l'autre.
// Chaque ICE dépose sur le serveur d'ICE (v1.4) une copie chiffrée de son compte (dressing, conversations, ventes, à envoyer)
// et exécute les demandes faites à son compte depuis le site d'un autre profil (lire une conversation, accepter une offre…).
// Chiffrement AES-GCM avec une clé tirée du code ; le nom de la ligne (compte destinataire, n° de demande) est dans les données
// associées : le serveur ne peut ni lire, ni fabriquer, ni rejouer, ni détourner une demande. Le code ne va jamais au serveur :
// il reçoit un jeton d'accès tiré du code (HKDF, autre usage que la clé), et n'en garde que l'empreinte. Les accès Vinted restent dans chaque Chrome.
import { urlServeur, enTetesServeur } from './serveur.js';

const enc = new TextEncoder(), dec = new TextDecoder();
export const PARTS = ['compte', 'dressing', 'convs', 'ventes', 'envoyer'];
// ce qu'un autre profil peut demander à ce compte (choix du site : lire, répondre, offres, prix, supprimer, republier sans retouche)
export const PERMISES = new Set(['dressingLire', 'annonceLire', 'convListe', 'convLire', 'offreRepondre', 'reponseEnvoyer', 'bordereauxListe', 'soldes', 'profilLire', 'profilEcrire', 'dressTaches', 'dressPlanchers', 'etatIce', 'vintedSauves', 'ventesListe', 'comptesDeposer', 'reglesRecevoir']);
const CODE = /^[A-Za-z0-9_-]{43}$/;
const DUREE_DEMANDE = 10 * 60000; // une demande plus vieille est refusée (le serveur ne peut pas la rejouer plus tard)

// ---------- chiffrement (gzip puis AES-GCM) ----------
let memo = { code: '', cle: null };
async function cleDe(code) {
  if (memo.code === code && memo.cle) return memo.cle;
  const ikm = await crypto.subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveKey']);
  const cle = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ICE-comptes-v1'), info: enc.encode('donnees-v1') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  memo = { code, cle }; return cle;
}
// jeton d'accès au groupe pour le serveur : tiré du code, mais ne permet pas d'en retrouver la clé
let memoA = { code: '', a: '' };
async function accesDe(code) {
  if (memoA.code === code && memoA.a) return memoA.a;
  const ikm = await crypto.subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ICE-comptes-v1'), info: enc.encode('acces-v1') }, ikm, 256));
  memoA = { code, a: b64url(bits) }; return memoA.a;
}
const enB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = t => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
async function flux(octets, Flux) { return new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(new Flux('gzip'))).arrayBuffer()); }
export async function fermer(obj, nom, code) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(nom) }, await cleDe(code), await flux(enc.encode(JSON.stringify(obj)), CompressionStream)));
  const t = new Uint8Array(12 + ct.length); t.set(iv); t.set(ct, 12); return enB64(t);
}
export async function ouvrir(b64, nom, code) {
  const b = deB64(b64);
  const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: enc.encode(nom) }, await cleDe(code), b.subarray(12));
  return JSON.parse(dec.decode(await flux(new Uint8Array(clair), DecompressionStream)));
}
const hasard = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const b64url = u8 => enB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const nouveauCode = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

// ---------- état gardé dans ce Chrome ----------
export async function etat() { const { iceComptes: e } = await chrome.storage.local.get('iceComptes'); return e && CODE.test(e.code || '') ? e : null; }
async function garder(maj) { const e = (await etat()) || {}; const n = { ...e, ...maj }; await chrome.storage.local.set({ iceComptes: n }); return n; }
async function copies() { return (await chrome.storage.local.get('iceComptesCopies')).iceComptesCopies || {}; }

// ---------- serveur ----------
let srvVu = { url: '', at: 0, ok: false };
export async function serveurSait(st) { // le serveur en ligne sait-il relier des comptes (v1.4 ou plus) ?
  const url = urlServeur(st); if (!url) return false;
  if (srvVu.url === url && Date.now() - srvVu.at < 10 * 60000) return srvVu.ok;
  let ok = false;
  try { const t = await (await fetch(url + '/', { cache: 'no-store' })).text(); const m = t.match(/\(v(\d+)\.(\d+)/); ok = !!m && (Number(m[1]) > 1 || (Number(m[1]) === 1 && Number(m[2]) >= 4)); } catch { return srvVu.url === url ? srvVu.ok : false; }
  srvVu = { url, at: Date.now(), ok }; return ok;
}
async function appel(st, e, chemin, { method = 'GET', body, delai = 30000 } = {}) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), delai);
  try {
    const r = await fetch(`${urlServeur(st)}/v1/cpt/${chemin}`, { method, cache: 'no-store', signal: ctrl.signal, headers: { ...(await enTetesServeur()), 'x-cpt': await accesDe(e.code), 'x-cpt-m': e.mid, ...(body ? { 'content-type': 'text/plain' } : {}) }, ...(body ? { body } : {}) });
    let j = null; try { j = await r.json(); } catch {}
    if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error?.message || `le serveur d'ICE a répondu ${r.status}`), { status: r.status, type: j?.ice?.type || '' });
    return j;
  } catch (err) { if (err.name === 'AbortError') throw Object.assign(new Error('le serveur d\'ICE ne répond pas'), { type: 'reseau' }); throw err; }
  finally { clearTimeout(t); }
}

// ---------- relier, délier ----------
export async function lier(st, code, compte) {
  code = String(code || '').trim();
  if (!CODE.test(code)) throw new Error('code illisible : copie-le en entier depuis l\'autre profil');
  const avant = await etat();
  if (avant && avant.code !== code) await delier(st).catch(() => {});
  const e = { code, mid: (avant?.code === code && avant.mid) || hasard(20), lie: avant?.code === code ? avant.lie : Date.now() };
  const j = await appel(st, e, 'rejoindre', { method: 'POST' });
  await chrome.storage.local.set({ iceComptes: { ...e, membres: avant?.code === code ? avant.membres || {} : {}, depuis: 0, envoye: {}, fait: avant?.code === code ? avant.fait || {} : {} }, ...(avant?.code === code ? {} : { iceComptesCopies: {} }) });
  if (compte) await deposer(st, 'compte', compte).catch(() => {});
  return j.membres || [];
}
export async function creerOuCode(st, compte) {
  const e = await etat(); if (e) return e.code;
  const code = nouveauCode(); await lier(st, code, compte); return code;
}
export async function delier(st) {
  const e = await etat();
  if (e) await appel(st, e, 'quitter', { method: 'POST' }).catch(() => {});
  await chrome.storage.local.remove(['iceComptes', 'iceComptesCopies']);
}

// ---------- copies des comptes ----------
export async function deposer(st, part, r) {
  const e = await etat(); if (!e || !PARTS.includes(part)) return false;
  await appel(st, e, 'etat/' + part, { method: 'PUT', body: await fermer({ part, ts: Date.now(), r }, `e:${e.mid}:${part}`, e.code), delai: 60000 });
  await garder({ envoye: { ...(e.envoye || {}), [part]: Date.now() } });
  return true;
}
// les comptes du groupe (copies « compte » déchiffrées) et leurs autres parties, gardées dans ce Chrome
export async function relever(st) {
  const e = await etat(); if (!e) return null;
  const [m, l] = await Promise.all([appel(st, e, 'membres'), appel(st, e, 'etat?depuis=' + (Number(e.depuis) || 0))]);
  const c = await copies(); let depuis = Number(e.depuis) || 0;
  for (const x of l.parts || []) {
    depuis = Math.max(depuis, x.maj);
    try { const o = await ouvrir(x.data, `e:${x.m}:${x.p}`, e.code); if (o?.part === x.p) (c[x.m] ||= {})[x.p] = { ts: o.ts || x.maj, r: o.r }; } catch {} // partie illisible : ignorée
  }
  const ids = new Set((m.membres || []).map(x => x.m));
  for (const k of Object.keys(c)) if (!ids.has(k)) delete c[k]; // compte retiré du groupe
  const membres = {}; for (const x of m.membres || []) membres[x.m] = { vu: x.vu, parts: x.parts || [] };
  await chrome.storage.local.set({ iceComptesCopies: c });
  await garder({ membres, depuis, releve: Date.now(), decalage: (Number(m.maintenant) || Date.now()) - Date.now() });
  return { e: await etat(), copies: c };
}
export async function lireCopies() { return { e: await etat(), copies: await copies() }; }

// ---------- demandes d'un compte à l'autre ----------
const attentes = new Map(); let releveEnCours = null;
async function releverReponses(st) {
  if (releveEnCours) return releveEnCours;
  releveEnCours = (async () => {
    try {
      while (attentes.size) {
        const e = await etat(); if (!e) break;
        const j = await appel(st, e, 'recevoir/r', { method: 'POST' }).catch(() => null);
        for (const x of j?.lignes || []) {
          const w = attentes.get(x.id); if (!w) continue;
          try { const o = await ouvrir(x.data, `r:${e.mid}:${x.id}`, e.code); if (o?.id === x.id && o.de === w.pour) { attentes.delete(x.id); w.ok(o.r); } } catch {}
        }
        for (const [id, w] of attentes) if (Date.now() > w.fin) { attentes.delete(id); w.ok({ ok: false, horsLigne: true, error: 'ce compte ne répond pas : son Chrome est sans doute fermé ou endormi' }); }
        if (attentes.size) await new Promise(r => setTimeout(r, 1500));
      }
    } finally { releveEnCours = null; }
  })();
  return releveEnCours;
}
export async function demander(st, pour, msg, delai = 60000) {
  const e = await etat(); if (!e) return { ok: false, error: 'aucun autre compte relié' };
  if (!PERMISES.has(msg?.type)) return { ok: false, error: 'demande pas permise sur un autre compte' };
  const id = hasard(24);
  const p = new Promise(ok => attentes.set(id, { ok, pour, fin: Date.now() + delai }));
  try { await appel(st, e, `envoyer/d/${pour}/${id}`, { method: 'POST', body: await fermer({ id, de: e.mid, ts: Date.now(), msg }, `d:${pour}:${id}`, e.code) }); }
  catch (err) { attentes.delete(id); return { ok: false, error: err.message }; }
  releverReponses(st);
  return p;
}
// demandes faites à ce compte : déchiffrées, vérifiées (permise, récente, pas déjà faite), exécutées, puis la réponse repart
export async function traiterDemandes(st, executer) {
  const e = await etat(); if (!e) return 0;
  const j = await appel(st, e, 'recevoir/d', { method: 'POST' });
  let n = 0; const fait = { ...(e.fait || {}) };
  for (const x of j.lignes || []) {
    let o = null; try { o = await ouvrir(x.data, `d:${e.mid}:${x.id}`, e.code); } catch {}
    if (!o || o.id !== x.id || o.de !== x.de || fait[x.id]) continue;
    let r;
    if (Math.abs(Date.now() + (Number(e.decalage) || 0) - Number(o.ts)) > DUREE_DEMANDE) r = { ok: false, error: 'demande trop ancienne, pas exécutée' };
    else if (!PERMISES.has(o.msg?.type)) r = { ok: false, error: 'demande pas permise sur un autre compte' };
    else { fait[x.id] = Date.now(); await garder({ fait }); try { r = await executer(o.msg); } catch (err) { r = { ok: false, error: String(err?.message || err) }; } n++; }
    const repondre = async rep => appel(st, e, `envoyer/r/${x.de}/${x.id}`, { method: 'POST', body: await fermer({ id: x.id, de: e.mid, r: rep ?? null }, `r:${x.de}:${x.id}`, e.code) });
    await repondre(r).catch(err => err?.status === 413 ? repondre({ ok: false, error: 'réponse trop lourde pour passer d\'un compte à l\'autre' }).catch(() => {}) : null);
  }
  for (const [k, t] of Object.entries(fait)) if (Date.now() - t > 7 * 864e5) delete fait[k];
  await garder({ fait });
  return n;
}
