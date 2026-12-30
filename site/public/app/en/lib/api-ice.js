// v8.8 : l'API d'ICE (lecture seule). ICE dépose sur son serveur une copie chiffrée de ses articles, ventes et lots ; un autre outil
// la lit avec la clé de la personne. Rien ne part tant qu'elle n'a pas créé de clé. Jamais dedans : noms des acheteurs, messages, photos
// de la base, prix minimum, accès Vinted.
import { db } from './db.js';
import { urlServeur, enTetesServeur } from './serveur.js';
import { coutArticle, lotDe } from './achats.js';

export const enc = new TextEncoder();
export const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export const hasard = () => b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
export const lireCle = async () => (await chrome.storage.local.get('iceApi')).iceApi || null; // { cle, ecr, cree, at, h }

let vu = { url: '', at: 0, v: 0 };
export async function serveurSait(st, min = 6) { // v9 : 7 = l'API qui agit
  // l'API existe à partir du serveur v1.6
  const url = urlServeur(st); if (!url) return false;
  if (vu.url === url && Date.now() - vu.at < 10 * 60000) return vu.v >= min;
  let v = 0;
  try { const m = (await (await fetch(url + '/', { cache: 'no-store', signal: AbortSignal.timeout(10000) })).text()).match(/\(v(\d+)\.(\d+)/); v = m ? Number(m[1]) > 1 ? 99 : Number(m[1]) === 1 ? Number(m[2]) : 0 : 0; } catch { return vu.url === url && vu.v >= min; }
  vu = { url, at: Date.now(), v }; return v >= min;
}
async function appel(st, e, chemin, method, body) {
  const r = await fetch(`${urlServeur(st)}/v1/cle/${chemin}`, { method, cache: 'no-store', signal: AbortSignal.timeout(40000), headers: { ...(await enTetesServeur()), 'x-cle': await sha('ice-api|' + e.cle), 'x-cle-e': e.ecr, ...(body ? { 'content-type': 'text/plain' } : {}) }, ...(body ? { body } : {}) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error?.message || `le serveur d'ICE a répondu ${r.status}`);
}

// ---------- ce que l'API montre ----------
const cent = n => Math.round(n * 100) / 100;
const nb = v => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : cent(n); };
const prixOk = v => { const n = nb(v); return n > 0 ? n : null; };
const p2 = n => String(n).padStart(2, '0');
function quand(t) { // heure de l'ordinateur, avec son décalage : 2026-12-29T18:05:00+01:00
  const n = Number(t); if (!(n > 0)) return null; const d = new Date(n), z = -d.getTimezoneOffset(), a = Math.abs(z);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}${z < 0 ? '-' : '+'}${p2(a / 60 | 0)}:${p2(a % 60)}`;
}
export async function copieApi(st, compte) {
  const lots = st.lots || [], noms = new Map(lots.map(l => [l.id, l.nom || ''])), tous = await db.all('items');
  const fr = i => i.autresFrais != null && i.autresFrais !== '' ? Number(i.autresFrais) || 0 : Number(st.fraisVente) || 0;
  const commun = i => { const f = i.fields || {}, c = coutArticle(i, st); return { id: String(i.id), titre: f.titre || i.apercu || '', marque: f.marque || '', type: f.type || '', taille: f.taille_fr || f.taille || '', sku: f.sku || '', lot: noms.get(lotDe(i)) || '', prix_achat: c == null ? null : nb(c), frais: nb(fr(i)) || 0, publie_le: quand(i.publishedAt), lien: /^https:\/\//.test(i.vintedUrl || '') ? i.vintedUrl : '', photo: /^https:\/\//.test(i.vintedPhoto || '') ? i.vintedPhoto : '' }; };
  const gain = (p, x) => p == null || x.prix_achat == null ? null : cent(p - x.prix_achat - x.frais);
  const enLigne = i => i.status === 'publiee' && !i.vintedBrouillon;
  const articles = tous.filter(i => i.status !== 'vendue' && (i.fields?.titre || i.status === 'publiee')).sort((a, b) => (b.publishedAt || b.createdAt || 0) - (a.publishedAt || a.createdAt || 0)).map(i => {
    const x = commun(i), f = i.fields || {}, prix = prixOk(i.prixAffiche) ?? prixOk(f.prix_conseille);
    return { ...x, statut: enLigne(i) ? 'en_ligne' : 'a_publier', etat: f.etat || '', couleurs: String(f.couleurs || ''), matiere: String(f.matiere || ''), prix, benefice_prevu: gain(prix, x), cree_le: quand(i.createdAt) };
  });
  const ventes = tous.filter(i => i.status === 'vendue').sort((a, b) => (b.soldAt || 0) - (a.soldAt || 0)).map(i => {
    const x = commun(i), prix = prixOk(i.prixVente), j = i.soldAt && i.publishedAt && i.soldAt >= i.publishedAt ? Math.floor((i.soldAt - i.publishedAt) / 864e5) : null;
    return { ...x, vendu_le: quand(i.soldAt), prix_vente: prix, benefice: gain(prix, x), vendu_sur: i.origine === 'ailleurs' ? 'Ailleurs' : 'Vinted', jours_pour_vendre: j };
  });
  const somme = l => cent(l.reduce((s, n) => s + n, 0));
  const parLot = lots.map(l => {
    const its = tous.filter(i => lotDe(i) === l.id), ids = new Set(its.map(i => String(i.id))), v = ventes.filter(x => ids.has(x.id)), g = v.map(x => x.benefice).filter(x => x != null);
    return { id: String(l.id), nom: l.nom || '', cout: prixOk(l.cout), articles: its.length, en_ligne: its.filter(enLigne).length, vendus: v.length, montant_vendu: somme(v.map(x => x.prix_vente || 0)), benefice: g.length ? somme(g) : null };
  });
  return { compte: compte?.login || null, version: chrome.runtime.getManifest().version, articles, ventes, lots: parLot };
}
async function fermer(txt, cle) {
  const ikm = await crypto.subtle.importKey('raw', enc.encode(cle), 'HKDF', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ICE-api-v1'), info: enc.encode('donnees-v1') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const zip = await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('api') }, k, zip)), t = new Uint8Array(12 + ct.length);
  t.set(iv); t.set(ct, 12); return b64(t);
}

// ---------- ce que le site demande ----------
// Une seule écriture à la fois : une clé supprimée pendant un envoi ne doit pas être recréée par cet envoi.
let suite = Promise.resolve();
const aSonTour = f => { const p = suite.then(f, f); suite = p.catch(() => {}); return p; };
const HEURE = 3600e3;
async function envoyer(st, compte, e, force) {
  const txt = JSON.stringify(await copieApi(st, compte)), h = await sha(txt);
  if (!force && e.h === h && Date.now() - (e.at || 0) < HEURE) return e; // rien de neuf : un envoi par heure suffit à dire qu'ICE est là
  await appel(st, e, 'deposer', 'PUT', await fermer(txt, e.cle));
  const n = { ...e, h, at: Date.now(), err: '' }; await chrome.storage.local.set({ iceApi: n }); return n;
}
const vue = (e, dispo) => ({ ok: true, dispo, cle: e?.cle || '', cree: e?.cree || 0, envoye: e?.at || 0, erreur: e?.err || '' });
export async function apiEtat(st) { const e = await lireCle(); return vue(e, !!e || await serveurSait(st)); }
export const apiCreer = (st, compte) => aSonTour(async () => {
  const deja = await lireCle(); if (deja) return vue(deja, true);
  if (!(await serveurSait(st))) return { ok: false, error: 'L\'API n\'est pas encore ouverte.' };
  try { return vue(await envoyer(st, compte, { cle: 'ice_' + hasard(), ecr: hasard(), cree: Date.now() }, true), true); } catch (x) { return { ok: false, error: x.message }; }
});
// La clé n'est oubliée ici que si le serveur a bien effacé la copie : sinon elle marcherait encore sans qu'on le sache.
export const apiSupprimer = st => aSonTour(async () => {
  const e = await lireCle(); if (!e) return { ok: true };
  try { await appel(st, e, 'supprimer', 'POST'); } catch { return { ok: false, error: 'Le serveur d\'ICE ne répond pas : la clé marche encore. Réessaie.' }; }
  await chrome.storage.local.remove('iceApi'); return { ok: true };
});
export const apiEnvoyer = (st, compte, force = false) => aSonTour(async () => {
  const e = await lireCle(); if (!e) return { ok: false };
  try { return vue(await envoyer(st, compte, e, force), true); }
  catch (x) { await chrome.storage.local.set({ iceApi: { ...e, err: x.message } }); return { ok: false, error: x.message }; }
});
