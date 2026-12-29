// ICE – Leboncoin : voir une vente, et retirer une annonce vendue ailleurs (version du dossier seulement).
// Voir : une seule page, « Mes transactions › Ventes », lue dans un onglet en arrière-plan refermé aussitôt. Rien d'autre n'est lu.
// Retirer : « Mes annonces », seulement la carte qui a l'adresse ET le titre gardés sur la fiche ; au moindre doute, rien n'est cliqué.
import { norm, urlAnnonce } from './leboncoin.js';

export const LBC_VENTES = 'https://www.leboncoin.fr/compte/part/mes-transactions?page=ventes';
export const LBC_ANNONCES = 'https://www.leboncoin.fr/compte/part/mes-annonces';
export const PERIODE_MIN = 30, PAUSE_ROBOT = 6 * 3600e3;

// Statut affiché sur la carte → état commun. Seul « Terminée » a été vu en vrai (29/12/2026) ; un statut inconnu n'est jamais « certaine ».
export function etatVente(statut) {
  const n = norm(statut);
  if (/\b(annul\w*|rembours\w*|refus\w*|expir\w*|echou\w*)\b/.test(n)) return 'annulee';
  if (/\b(offre|negociation|reserv\w*|attente (de|du) paiement|paiement en (cours|attente)|litige|incident|reclamation|retour\w*)\b/.test(n)) return 'en-cours';
  if (/\b(terminee?|finalisee?|vendue?|payee?|paiement (valide|recu|confirme)|disponibilite|a (confirmer|expedier|envoyer|preparer)|expedi\w*|envoye\w*|en (transit|livraison)|livree?|livraison en cours)\b/.test(n)) return 'certaine';
  return 'en-cours';
}
export const nombreDe = p => { const x = Number(String(p || '').replace(/[^\d,.]/g, '').replace(',', '.')); return x > 0 ? x : 0; };
const idDe = u => (String(urlAnnonce(u)).match(/(\d{6,14})(?:\.htm)?$/) || [])[1] || '';

// Quelle fiche a été vendue ? D'abord le n° d'annonce, sinon le titre exact s'il ne désigne qu'une seule fiche.
export function rapprocher(vente, items) {
  const enLigne = items.filter(i => ['publiee', 'a-retirer', 'vendue'].includes(i.ailleurs?.leboncoin?.etat));
  const parId = enLigne.filter(i => { const id = idDe(i.ailleurs.leboncoin.url); return id && (vente.ids || []).includes(id); });
  if (parId.length === 1) return { item: parId[0] };
  const t = norm(vente.titre), jour = vente.date ? vente.date + 864e5 : Infinity;
  const parTitre = t ? enLigne.filter(i => { const l = i.ailleurs.leboncoin; return norm(l.titre || i.fields?.titre) === t && !(l.depose && jour < l.depose); }) : [];
  return parTitre.length === 1 ? { item: parTitre[0] } : { candidats: parTitre };
}

// ---------- dans la page (fonctions autonomes, injectées) ----------
export async function pageVentes() {
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  const texte = e => (e?.innerText || '').trim();
  for (let i = 0; i < 24; i++) {
    if (document.querySelector('iframe[src*="captcha-delivery.com"]')) return { etat: 'robot' };
    if (!/(^|\.)leboncoin\.fr$/.test(location.hostname) || !/mes-transactions/.test(location.pathname) || document.querySelector('input[type=password]')) return { etat: 'connexion' };
    const onglet = [...document.querySelectorAll('[role=tab]')].find(t => /^ventes\b/i.test(texte(t)));
    const pan = onglet?.getAttribute('aria-selected') === 'true' && (document.getElementById(onglet.getAttribute('aria-controls') || '') || document.querySelector('[role=tabpanel]:not([hidden])'));
    if (pan) {
      const cartes = [...pan.querySelectorAll('a[href]')].filter(a => /€/.test(texte(a)));
      if (cartes.length) {
        await attendre(400);
        return { etat: 'ok', ventes: cartes.map(a => {
          const l = texte(a).split('\n').map(x => x.trim()).filter(Boolean), ip = l.findLastIndex(x => /^\d[\d\s\u202f\u00a0.]*(,\d{1,2})?\s*€$/.test(x));
          const estDate = x => /\d{2}\/\d{2}\/\d{4}/.test(x) || /^vente le\b/i.test(x), d = l.join(' ').match(/(\d{2})\/(\d{2})\/(\d{4})/);
          if (ip < 1) return null;
          return { titre: l[ip - 1], statut: l.slice(0, ip - 1).filter(x => !estDate(x)).join(' ').slice(0, 80), prix: l[ip], date: d ? new Date(+d[3], +d[2] - 1, +d[1]).getTime() : 0,
            ids: [...new Set((a.getAttribute('href') || '').match(/\d{9,14}/g) || [])] };
        }).filter(Boolean) };
      }
      if (/pas encore de transactions|aucune (vente|transaction)/i.test(texte(pan))) return { etat: 'ok', ventes: [] };
    }
    await attendre(350);
  }
  return { etat: 'inconnu' };
}

// Carte de l'annonce dans « Mes annonces ». mode 'voir' : dit seulement si elle est là. mode 'retirer' : la met en pause ou la supprime.
export async function pageRetrait(id, titre, mode) {
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const visible = e => { if (!e?.isConnected) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const nom = e => norm(e.getAttribute('aria-label') || e.innerText || '');
  const actif = b => !b.disabled && b.getAttribute('aria-disabled') !== 'true';
  const boutons = (r, re) => [...r.querySelectorAll('button, [role=button], [role=menuitem]')].filter(b => visible(b) && re.test(nom(b)));
  const coche = c => c.checked === true || c.getAttribute('aria-checked') === 'true';
  const cases = () => [...document.querySelectorAll('main input[type=checkbox], main [role=checkbox]')].filter(c => c.tagName !== 'INPUT' || !c.closest('[role=checkbox]'));
  const liens = () => [...document.querySelectorAll('main a[href]')].filter(a => new RegExp(`/${id}(\\.htm)?/?([?#]|$)`).test(a.getAttribute('href')));
  const dialogue = () => [...document.querySelectorAll('[role=dialog], [role=alertdialog], dialog[open]')].find(visible);
  const compteur = () => [...document.querySelectorAll('[role=tab], main a, main button')].map(e => norm(e.innerText)).find(t => /^en ligne \d+$/.test(t));
  let n = null, zero = 0;
  for (let i = 0; i < 24; i++) {
    if (document.querySelector('iframe[src*="captcha-delivery.com"]')) return { etat: 'robot' };
    if (!/mes-annonces/.test(location.pathname) || document.querySelector('input[type=password]')) return { etat: 'connexion' };
    const c = compteur(); if (c) n = Number(c.split(' ').pop());
    zero = n === 0 ? zero + 1 : 0;
    if (liens().length || zero > 6) break; // « En ligne (0) » peut s'afficher un instant avant la vraie liste
    await attendre(350);
  }
  if (n === null && !liens().length) return { etat: 'inconnu' };
  if (!liens().length) {
    const vues = new Set([...document.querySelectorAll('main a[href]')].map(a => (a.getAttribute('href').match(/\/(?:ad\/[a-z0-9_-]+|[a-z0-9_-]+)\/(\d{6,14})/i) || [])[1]).filter(Boolean)).size;
    return { etat: vues >= n ? 'absente' : 'introuvable' }; // liste sur plusieurs pages : absente de la première ne veut pas dire retirée
  }
  if (mode === 'voir') return { etat: 'presente' };
  // la carte : le plus petit bloc qui contient ce lien et une seule case, sans autre annonce
  let carte = liens()[0];
  while (carte && !carte.querySelector('input[type=checkbox], [role=checkbox]')) carte = carte.parentElement;
  const autres = carte ? [...carte.querySelectorAll('a[href]')].map(a => (a.getAttribute('href').match(/\/(\d{6,14})(?:\.htm)?(?:[/?#]|$)/) || [])[1]).filter(x => x && x !== id) : [];
  if (!carte || carte === document.body || autres.length) return { etat: 'bouton' };
  if (!norm(carte.innerText).includes(norm(titre)) || !norm(titre)) return { etat: 'titre' };
  const dans = cases().filter(c => carte.contains(c));
  if (dans.length !== 1 || cases().some(coche)) return { etat: 'bouton' }; // la personne a peut-être déjà coché autre chose
  const annuler = async () => { if (coche(dans[0])) dans[0].click(); };
  dans[0].click(); await attendre(500);
  if (cases().filter(coche).length > (n === 1 ? 2 : 1) || !coche(dans[0])) { await annuler(); return { etat: 'bouton' }; }
  const hors = b => !carte.contains(b);
  const pause = boutons(document, /^(mettre en )?pause$/).filter(b => hors(b) && actif(b)), suppr = boutons(document, /^supprimer$/).filter(b => hors(b) && actif(b));
  const b = pause.length === 1 ? pause[0] : suppr.length === 1 ? suppr[0] : null, geste = b && b === pause[0] ? 'pause' : 'suppression';
  if (!b || dialogue()) { await annuler(); return { etat: 'bouton' }; }
  b.click();
  for (let i = 0; i < 8; i++) {
    await attendre(400);
    const d = dialogue(); if (!d) continue;
    const t = d.innerText || '';
    if (/€|\bpay(er|ant)|\boption|\babonnement/i.test(t)) return { etat: 'bouton', geste, dialogue: true };
    const raisons = [...d.querySelectorAll('input[type=radio], [role=radio]')];
    if (raisons.length && !raisons.some(coche)) {
      const lib = r => norm((r.id && d.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.innerText) || r.closest('label')?.innerText || r.getAttribute('aria-label') || r.innerText);
      const r = raisons.find(x => /\b(vendu\w*) (ailleurs|autrement|par un autre|sur un autre)\b|\bailleurs\b/.test(lib(x))) || raisons.find(x => /\bautre\b/.test(lib(x)));
      if (!r) return { etat: 'bouton', geste, dialogue: true };
      r.click(); await attendre(400);
    }
    const ok = boutons(d, geste === 'pause' ? /^(confirmer|valider|mettre en pause|pause|oui)\b/ : /^(confirmer|valider|supprimer|oui)\b/).filter(actif);
    if (ok.length !== 1) return { etat: 'bouton', geste, dialogue: true };
    ok[0].click();
    return { etat: 'fait', geste }; // la page peut se recharger : la vérification se fait après, sur une page neuve
  }
  await attendre(800);
  return { etat: 'fait', geste };
}

// Adresses des annonces en ligne (Leboncoin ne la donne pas toujours juste après le dépôt)
export async function pageAdresses() {
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 20; i++) {
    if (document.querySelector('iframe[src*="captcha-delivery.com"]')) return { etat: 'robot' };
    if (!/mes-annonces/.test(location.pathname)) return { etat: 'connexion' };
    const m = new Map();
    for (const a of document.querySelectorAll('main a[href]')) {
      const id = ((a.getAttribute('href') || '').match(/\/(?:ad\/[a-z0-9_-]+\/|[a-z0-9_-]+\/)(\d{6,14})(?:\.htm)?(?:[/?#]|$)/i) || [])[1]; if (!id) continue;
      m.set(id, { url: a.href, lignes: [...(m.get(id)?.lignes || []), ...(a.innerText || a.getAttribute('aria-label') || '').split('\n').map(x => x.trim()).filter(Boolean)] });
    }
    if (m.size) return { etat: 'ok', annonces: [...m.values()] };
    await attendre(350);
  }
  return { etat: 'ok', annonces: [] };
}

// ---------- arrière-plan ----------
// outils : { db, dispo(), autorise(), reglages(), venteVue(msg), aVerifier(info), occupe() }
export function creerLbcVentes(o) {
  let enCours = Promise.resolve();
  const seul = fn => { const p = enCours.then(fn, fn); enCours = p.catch(() => {}); return p; };
  const memoire = async () => ({ vues: {}, lu: 0, pause: 0, connecte: null, ...((await chrome.storage.local.get('lbcVentes')).lbcVentes || {}) });
  const garder = m => chrome.storage.local.set({ lbcVentes: m });
  async function charge(tabId, url) {
    if (url) await chrome.tabs.update(tabId, { url });
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 400));
      const t = await chrome.tabs.get(tabId); // onglet fermé : erreur, traitée par avecOnglet
      if (t.status === 'complete' && /^https:/.test(t.url || '')) return t.url;
    }
    return '';
  }
  async function executer(tabId, func, args = []) {
    const u = (await chrome.tabs.get(tabId)).url || '';
    if (!u.startsWith('https://www.leboncoin.fr/')) return { etat: /leboncoin\.fr\//.test(u) ? 'connexion' : 'inconnu' };
    return (await chrome.scripting.executeScript({ target: { tabId }, func, args }))?.[0]?.result || { etat: 'inconnu' };
  }
  async function avecOnglet(url, fn) {
    const t = await chrome.tabs.create({ url, active: false });
    try { await charge(t.id); return await fn(t.id); } catch (e) { return { etat: 'inconnu', erreur: String(e?.message || e) }; }
    finally { chrome.tabs.remove(t.id).catch(() => {}); }
  }
  const pret = async () => (await o.dispo()) && (await o.autorise());

  const lireVentes = (force = false) => seul(async () => {
    if (!(await pret())) return { ok: false, raison: 'ferme' };
    const m = await memoire(), now = Date.now();
    if (m.pause > now) return { ok: false, raison: 'robot' };
    if (!force && now - m.lu < (PERIODE_MIN - 2) * 60e3) return { ok: true, attente: true };
    const items = (await o.db.all('items')).filter(i => ['publiee', 'a-retirer', 'vendue'].includes(i.ailleurs?.leboncoin?.etat));
    if (!items.some(i => ['publiee', 'a-retirer'].includes(i.ailleurs.leboncoin.etat)) && !items.some(i => now - (i.soldAt || 0) < 30 * 864e5)) return { ok: true, rien: true };
    const sansUrl = items.filter(i => i.ailleurs.leboncoin.etat === 'publiee' && !idDe(i.ailleurs.leboncoin.url));
    let adresses = null;
    const r = await avecOnglet(LBC_VENTES, async id => {
      const v = await executer(id, pageVentes);
      if (v.etat === 'ok' && sansUrl.length && now - (m.adresses || 0) > 2 * 3600e3) { m.adresses = now; await charge(id, LBC_ANNONCES); adresses = await executer(id, pageAdresses); }
      return v;
    });
    m.lu = now;
    for (const i of adresses?.annonces ? sansUrl : []) { // une seule annonce à ce titre, une seule fiche à ce titre
      const t = x => norm(x.ailleurs.leboncoin.titre || x.fields?.titre), n = t(i), a = adresses.annonces.filter(x => x.lignes.some(l => norm(l) === n));
      if (!n || a.length !== 1 || items.filter(x => t(x) === n).length !== 1) continue;
      const it = await o.db.get('items', i.id), l = it?.ailleurs?.leboncoin; if (l?.etat !== 'publiee' || l.url) continue;
      l.url = urlAnnonce(a[0].url); l.ts = Date.now(); if (l.url) await o.db.put('items', it);
    }
    if (r.etat !== 'ok') { if (r.etat === 'robot') m.pause = now + PAUSE_ROBOT; if (r.etat === 'connexion') m.connecte = false; m.erreur = r.etat; await garder(m); return { ok: false, raison: r.etat }; }
    m.connecte = true; m.erreur = '';
    const envoyees = [];
    for (const v of r.ventes) {
      const etat = etatVente(v.statut), cle = [norm(v.titre), v.date, nombreDe(v.prix), ...(v.ids || [])].join('|'), avant = m.vues[cle];
      if (avant?.etat === etat) continue;
      const { item, candidats = [] } = avant?.id ? { item: items.find(i => i.id === avant.id) } : rapprocher(v, items);
      if (!item) { // rien d'ICE (vieille vente, autre objet) ou plusieurs fiches au même titre : la personne tranche
        m.vues[cle] = { etat, ts: now }; if (candidats.length > 1 && etat === 'certaine') await o.aVerifier?.({ site: 'leboncoin', ids: candidats.map(i => i.id), titre: v.titre, prix: nombreDe(v.prix), statut: v.statut }); continue;
      }
      if (etat === 'annulee' && avant?.etat !== 'certaine') { m.vues[cle] = { etat, id: item.id, ts: now }; continue; }
      const msg = { type: 'venteVue', site: 'leboncoin', id: item.id, etat, prix: nombreDe(v.prix), ref: item.ailleurs.leboncoin.url || '', ts: now };
      const rep = await o.venteVue(msg);
      if (rep?.ok === false) continue; // pas pris : ICE le redit à la lecture suivante
      m.vues[cle] = { etat, id: item.id, ts: now }; envoyees.push(msg);
    }
    await garder(m);
    return { ok: true, lues: r.ventes.length, envoyees };
  });

  // { ok:true, geste } seulement si l'annonce n'est plus « En ligne » après coup
  const retirerAuto = item => seul(async () => {
    const non = raison => ({ ok: false, raison });
    if (!(await pret())) return non('connexion');
    if ((await o.reglages()).lbcRetraitAuto !== true) return non('bouton'); // éteint tant qu'un vrai retrait n'a pas été vu avec Paul
    if ((await memoire()).pause > Date.now()) return non('robot');
    if (await o.occupe?.()) return non('bouton');
    const it = await o.db.get('items', item.id), l = it?.ailleurs?.leboncoin, id = idDe(l?.url);
    if (!it || it.status !== 'vendue' || it.venduSur === 'leboncoin' || l?.etat !== 'a-retirer') return non('introuvable');
    if (!id) return non('introuvable');
    const titre = l.titre || it.fields?.titre || '';
    return avecOnglet(LBC_ANNONCES, async tab => {
      const r = await executer(tab, pageRetrait, [id, titre, 'retirer']);
      if (r.etat === 'robot') { const m = await memoire(); m.pause = Date.now() + PAUSE_ROBOT; await garder(m); }
      if (r.etat === 'absente') return { ok: true, geste: 'deja' };
      // « inconnu » : la page s'est rechargée pendant le geste ; seule la liste relue fait foi
      if (!['fait', 'inconnu'].includes(r.etat)) return non({ robot: 'robot', connexion: 'connexion', introuvable: 'introuvable', titre: 'introuvable' }[r.etat] || 'bouton');
      await new Promise(f => setTimeout(f, 2500)); // laisse partir la demande avant de recharger
      await charge(tab, LBC_ANNONCES);
      const v = await executer(tab, pageRetrait, [id, titre, 'voir']);
      return v.etat === 'absente' ? { ok: true, geste: r.geste || 'retrait' } : non('bouton');
    }).then(r => r.ok === undefined ? non('bouton') : r);
  });
  const demarrer = async () => { const a = await chrome.alarms.get('ice-lbc-ventes'); if (a?.periodInMinutes !== PERIODE_MIN) await chrome.alarms.create('ice-lbc-ventes', { delayInMinutes: 2, periodInMinutes: PERIODE_MIN }); };
  chrome.alarms.onAlarm.addListener(a => { if (a.name === 'ice-lbc-ventes') lireVentes().catch(e => console.warn('ICE Leboncoin', e?.message || e)); });
  demarrer().catch(() => {});
  return { lireVentes, retirerAuto, memoire };
}
