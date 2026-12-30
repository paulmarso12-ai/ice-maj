// v9 : prévenir un autre outil à chaque vente (Réglages › API). La personne donne jusqu'à 3 adresses https ; ICE y envoie la vente, signée avec
// le secret de cette adresse. Passe par le serveur d'ICE, qui ne garde rien. Jamais dedans : l'acheteur, ses messages, le prix minimum.
import { db, uid } from './db.js';
import { urlServeur, enTetesServeur } from './serveur.js';
import { lireCle, serveurSait, sha, hasard, enc, copieApi } from './api-ice.js';
const H = 3600e3, ESSAIS = [1, 5, 30, 120, 360].map(m => m * 60000);
const lire = async () => (await chrome.storage.local.get('iceCrochets')).iceCrochets || [];
let suite = Promise.resolve(); const aSonTour = f => { const p = suite.then(f, f); suite = p.catch(() => {}); return p; };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function signer(secret, quand, corps) { const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return hex(await crypto.subtle.sign('HMAC', k, enc.encode(`${quand}.${corps}`))); }
async function envoyer(st, c, o) { // { recu, code } ; code 0 : pas de réponse
  const e = await lireCle(), corps = JSON.stringify(o), quand = String(Math.floor(Date.now() / 1000));
  const r = await fetch(urlServeur(st) + '/v1/cle/prevenir', { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(25000), headers: { ...(await enTetesServeur()), 'x-cle': await sha('ice-api|' + e.cle), 'x-cle-e': e.ecr, 'content-type': 'text/plain' }, body: JSON.stringify({ url: c.url, corps, quand, signature: await signer(c.secret, quand, corps) }) });
  const j = await r.json().catch(() => null); if (!r.ok || !j?.ok) throw new Error(j?.error?.message || `le serveur d'ICE a répondu ${r.status}`); return j;
}
const vue = l => ({ ok: true, liste: l.map(({ id, url, secret, err, dernier }) => ({ id, url, secret, erreur: err || '', dernier: dernier || 0 })) });
export async function crochetsEtat(st) { return { ...vue(await lire()), dispo: !!(await lireCle()) && await serveurSait(st, 7) }; }
export const crochetAjouter = ({ url } = {}) => aSonTour(async () => {
  let u; try { u = new URL(String(url || '').trim()); } catch { return { ok: false, error: 'Cette adresse est mal écrite.' }; }
  if (u.protocol !== 'https:' || u.username || u.port || u.href.length > 1000 || !/\.[a-z][a-z0-9-]+$/i.test(u.hostname)) return { ok: false, error: 'Il faut une adresse qui commence par https://.' };
  const l = await lire(); if (l.length >= 3) return { ok: false, error: '3 adresses au plus.' }; if (l.some(x => x.url === u.href)) return { ok: false, error: 'Cette adresse est déjà là.' };
  if (!l.length) await reperer(); l.push({ id: uid(), url: u.href, secret: 'ics_' + hasard(), cree: Date.now() }); await chrome.storage.local.set({ iceCrochets: l }); return vue(l);
});
export const crochetRetirer = ({ id } = {}) => aSonTour(async () => { const l = (await lire()).filter(x => x.id !== id); if (l.length) await chrome.storage.local.set({ iceCrochets: l }); else await chrome.storage.local.remove(['iceCrochets', 'iceCrochetsVu', 'iceCrochetsFile']); return vue(l); });
export const crochetEssai = (st, { id } = {}) => aSonTour(async () => {
  const c = (await lire()).find(x => x.id === id); if (!c) return { ok: false, error: 'Adresse inconnue.' }; let r;
  try { r = await envoyer(st, c, { type: 'essai', id: 'essai-' + uid(), cree_le: new Date().toISOString(), donnees: { message: 'ICE est relié.' } }); } catch (x) { return { ok: false, error: x.message }; }
  return r.recu ? { ok: true } : { ok: false, error: r.code ? `Cette adresse a répondu ${r.code}.` : 'Cette adresse ne répond pas.' };
});
const vendues = async () => (await db.all('items')).filter(i => i.status === 'vendue' && !i.venteIncertaine);
async function reperer() { await chrome.storage.local.set({ iceCrochetsVu: (await vendues()).map(i => String(i.id)) }); } // les ventes d'avant ne sont pas annoncées
async function passer(st, compte) {
  const l = await lire(); if (!l.length || !(await lireCle())) return;
  const { iceCrochetsVu, iceCrochetsFile: f0 = [] } = await chrome.storage.local.get(['iceCrochetsVu', 'iceCrochetsFile']); if (!iceCrochetsVu) return reperer();
  const vu = new Set(iceCrochetsVu), v = await vendues(), neuves = v.filter(i => !vu.has(String(i.id))); let f = f0.filter(x => l.some(c => c.id === x.c));
  if (neuves.length) {
    const recentes = new Set(neuves.filter(i => Date.now() - (Number(i.soldAt) || 0) < 48 * H).map(i => String(i.id))), lignes = recentes.size ? (await copieApi(st, compte)).ventes.filter(x => recentes.has(x.id)) : [];
    for (const d of lignes) for (const c of l) f.push({ c: c.id, n: 0, at: 0, o: { type: 'vente', id: 'vente-' + d.id, cree_le: new Date().toISOString(), compte: compte?.login || null, donnees: d } });
    await chrome.storage.local.set({ iceCrochetsVu: v.map(i => String(i.id)), iceCrochetsFile: f = f.slice(-300) });
  } else if (v.length < iceCrochetsVu.length) await chrome.storage.local.set({ iceCrochetsVu: v.map(i => String(i.id)) });
  for (const x of f) {
    if (x.at > Date.now()) continue; const c = l.find(y => y.id === x.c); let r = null; try { r = await envoyer(st, c, x.o); } catch {}
    if (r?.recu) { x.fini = true; c.err = ''; c.dernier = Date.now(); }
    else { c.err = r?.code ? `Cette adresse a répondu ${r.code}.` : 'Cette adresse ne répond pas.'; if (x.n >= ESSAIS.length) x.fini = true; else x.at = Date.now() + ESSAIS[x.n++]; }
    await chrome.storage.local.set({ iceCrochetsFile: f.filter(y => !y.fini), iceCrochets: l });
  }
}
export const crochetsPasser = (st, compte) => aSonTour(() => passer(st, compte));
