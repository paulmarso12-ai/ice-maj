// Site ICE : pages « Mon dressing » (toutes tes annonces Vinted) et « À envoyer » (les bordereaux en un seul PDF).
// Tout est lu et fait par l'extension 8.2 ou plus récente ; la dernière lecture est gardée ici pour s'afficher tout de suite.
import { ligneTemps, demanderTemps, initTemps } from './plus-de-temps.js';
import { reserve, stockPret, etiquetteStock } from './stock.js';
import { petit } from './benefice.js';
import { doublons, pasDouble } from './doublons.js';
import { C, S } from './v7/etat.js';
import { esc, euro, plur, modal, demander, toast, send, ilya } from './v7/ui.js';
import { republier, suivreRetouches, enAttente } from './republier.js';
import { autres, etiquette, moiRetenu, sendA, sendDress, rafraichir } from './comptes.js';
import { SITES as AILLEURS, dispos, possible, texteAilleurs, publierSur } from './ailleurs.js';
import { suiviPret, lireColis, listeColis, nbColis, limiteDe, limiteTxt, presse, litColis } from './colis.js';
import { changerPrix } from './prix-dressing.js';
import { modifierAnnonce } from './modifier-annonce.js';
import { dossierPossible, nomDossier, lireDossier, choisirDossier, oublierDossier, accordDossier, rangerPdf } from './dossier.js';
const $ = s => document.querySelector(s), site = window.iceSite, FRAIS = 5 * 6e4, J = 864e5;
export const auMoins = v => { const a = String(site.ext?.version || '0').split('.').map(Number), b = v.split('.').map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return true; };
export const V_MARCHE = '8.9.8'; // modifier une annonce, prix vendus, heure de la première annonce, vendues du dressing
export const v82 = () => !!site.ext && auMoins('8.2');

// ---------- Lecture sur Vinted, une seule à la fois ----------
const LECT = { dressing: { type: 'dressingLire', cle: 'ice-dressing', liste: 'annonces' }, envoyer: { type: 'bordereauxListe', cle: 'ice-envoyer', liste: 'ventes' } };
const etat = { dressing: { l: [], ts: 0, erreur: '', lit: false }, envoyer: { l: [], ts: 0, erreur: '', lit: false } };
for (const k in LECT) try { const x = JSON.parse(localStorage.getItem(LECT[k].cle) || 'null'); if (x?.ts && Array.isArray(x.l)) Object.assign(etat[k], { l: x.l, v: x.v || [], ts: x.ts }); } catch {}
const dessiner = k => k === 'dressing' ? dessinerDressing() : dessinerEnvoyer();
async function lire(k) {
  const e = etat[k]; if (e.lit || !v82()) return; e.lit = true; e.erreur = ''; dessiner(k);
  const r = await send({ type: LECT[k].type }); e.lit = false;
  if (r?.ok) { e.l = r[LECT[k].liste] || []; e.v = r.vendues || []; e.ts = Date.now(); try { localStorage.setItem(LECT[k].cle, JSON.stringify({ l: e.l, v: e.v, ts: e.ts })); } catch {} }
  else e.erreur = r?.error || 'Vinted is not responding';
  if (k === 'dressing') { const la = new Set([...e.l, ...mesAnnonces()].map(a => a.vintedId)); for (const id of choix) if (!la.has(id)) choix.delete(id); }
  dessiner(k); pastille(); if (k === 'dressing') dispatchEvent(new Event('ice-dressing-lu'));
}
const ouvrir = k => { dessiner(k); if (Date.now() - etat[k].ts > FRAIS) lire(k); };
export const ouvrirDressing = () => { ouvrir('dressing'); suivre(); };
export const ouvrirEnvoyer = () => { ouvrir('envoyer'); lireColis('ventes'); if (vueC === 'achats') lireColis('achats'); };
export const voirColis = v => { vueC = v; ouvrirEnvoyer(); };
// Nombre de colis à envoyer, seulement si la lecture a moins de 6 heures
// Vente annulée ou remboursée : jamais dans les colis, même si la liste gardée est ancienne
const annule = v => /cancel|annul|refund|rembours/i.test(String(v.statut || ''));
export const colisAilleurs = () => autres('envoyer').map(x => ({ mid: x.mid, n: (x.r.ventes || []).filter(v => !annule(v)).length })).filter(x => x.n);
export const aEnvoyer = () => Date.now() - etat.envoyer.ts < 36e5 * 6 ? etat.envoyer.l.filter(v => !annule(v)).length : 0;
export const resteACopier = () => etat.dressing.l.filter(a => !a.sauvee).length;
export const relireDressing = () => lire('dressing');
function pastille() { const b = $('#menuSite [data-m="envoyer"]'); if (!b) return; let n = b.querySelector('.nb'); if (!n) { n = document.createElement('i'); n.className = 'nb'; b.append(n); } const k = aEnvoyer(); n.hidden = !k; n.textContent = k; }

// Ce qui empêche d'afficher la page : pas d'extension, extension trop ancienne, Vinted pas connecté
const vide = (t, s, b = '') => `<div class="ac-c ac-vide jo-v"><b>${t}</b><span>${s}</span>${b}</div>`;
function blocage(e) {
  if (!site.ext) return vide('The ICE extension is needed', 'It reads your Vinted account.', '<button type="button" class="btn primary" data-b="ajouter">Install the extension</button>');
  if (!v82()) return vide('Update ICE', 'This page needs the latest version of ICE.', '<button type="button" class="btn primary" data-b="maj">Update</button>');
  if (/pas connecté/.test(e.erreur)) return vide('Log in to Vinted', 'Open Vinted in this browser, log in, then come back here.', '<a class="btn primary" href="https://www.vinted.fr/" target="_blank" rel="noopener">Open Vinted</a>');
  if (e.erreur && !e.ts) return vide('Vinted is not responding', 'Try again in a moment.', '<button type="button" class="btn primary" data-b="relire">Try again</button>');
  if (!e.ts) return vide('ICE is reading your Vinted account', 'It takes a few seconds.');
  return '';
}
function bouger(k, b) {
  if (b === 'ajouter') dispatchEvent(new Event('ice-installer')); if (b === 'relire') { lire(k); rafraichir(); }
  if (b === 'maj') site.rpc('page.maj', [], 8000).catch(() => toast('The update page won\'t open. Reload this page and try again.'));
}
const relire = (k, e) => { const b = $(`#tab-${k} [data-b="relire"]`); b.hidden = !v82() || !e.ts; b.disabled = e.lit; b.textContent = e.lit ? 'Reading…' : 'Refresh'; b.title = e.ts ? `Read ${ilya(e.ts)}` : ''; };
const souci = e => e.erreur && e.ts ? `<p class="dr-err" role="alert">Vinted didn't respond. You are seeing the list read ${ilya(e.ts)}.</p>` : '';
export const image = u => /^https:\/\/[\w.-]+\.vinted\.net\//.test(u || '') ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i class="ph0"></i>';
export const lien = u => { try { const x = new URL(u); return x.origin === 'https://www.vinted.fr' ? x.href : 'https://www.vinted.fr/'; } catch { return 'https://www.vinted.fr/'; } };

// ---------- Mon dressing ----------
let vue = 'ligne', cherche = '', tri = 'recent', montre = 60; const choix = new Set();
const jours = a => a.publieLe ? Math.max(0, Math.floor((Date.now() - a.publieLe) / J)) : null;
const age = a => { const j = jours(a); return j == null ? '' : j < 1 ? 'today' : plur(j, "day"); };
const TRIS = { recent: ['Newest', (a, b) => b.publieLe - a.publieLe], ancien: ['Oldest', (a, b) => a.publieLe - b.publieLe], favoris: ['Most favourites', (a, b) => b.favoris - a.favoris], vues: ['Most views', (a, b) => b.vues - a.vues], cher: ['Most expensive', (a, b) => b.prix - a.prix], moins: ['Cheapest', (a, b) => a.prix - b.prix] };
const fiche = a => a.iceId && !a.mid ? C.ctx.items.find(i => i.id === a.iceId) : null;
const plat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase();
const mesAnnonces = () => [...(moiRetenu() ? etat.dressing.l : []), ...autres('dressing').flatMap(x => (x.r.annonces || []).map(a => ({ ...a, mid: x.mid })))];
const vendues = () => [...(moiRetenu() ? etat.dressing.v || [] : []), ...autres('dressing').flatMap(x => (x.r.vendues || []).map(a => ({ ...a, mid: x.mid })))].map(a => ({ ...a, vendu: true }));
const partie = v => v === 'vendu' ? vendues() : mesAnnonces().filter(a => v === 'brouillon' ? a.brouillon : !a.brouillon && (v === 'reserve' ? a.reserve : v === 'masque' ? a.masque : true));
export const annoncesEnLigne = () => partie('ligne');
// « En ligne » compte tout ce qui n'est pas un brouillon ; les autres vues n'apparaissent que s'il y a quelque chose dedans
const VUES = [['ligne', 'Online'], ['reserve', 'Reserved'], ['masque', 'Hidden'], ['brouillon', 'Drafts'], ['vendu', 'Sold']];
const filtrees = () => { const m = plat(cherche).split(/\s+/).filter(Boolean); return partie(vue).filter(a => { const t = plat([a.titre, a.marque, a.taille, fiche(a)?.fields?.sku].join(' ')); return m.every(x => t.includes(x)); }).sort(TRIS[tri][1]); };
const doubles = () => { const src = new Set(C.ctx.items.map(i => i.stockSource).filter(Boolean)), stock = new Set(C.ctx.items.filter(i => i.stockSource || src.has(i.id)).map(i => i.id)); return doublons(mesAnnonces(), a => !a.mid && stock.has(a.iceId)); };
const choisies = () => mesAnnonces().filter(a => choix.has(a.vintedId));
const OEIL = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/></svg>', COEUR = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 19.5s-7.5-4.6-7.5-9.8A4.1 4.1 0 0 1 12 7.5a4.1 4.1 0 0 1 7.5 2.2c0 5.2-7.5 9.8-7.5 9.8z"/></svg>';
const carte = a => `<article class="dr ${choix.has(a.vintedId) ? 'on' : ''}" data-id="${esc(a.vintedId)}"><label class="dr-p">${image(a.photo)}${a.vendu ? '' : `<input type="checkbox" ${choix.has(a.vintedId) ? 'checked' : ''} aria-label="Select ${esc(a.titre)}">`}${a.vendu ? '<em>Sold</em>' : a.reserve ? '<em>Reserved</em>' : a.masque ? '<em>Hidden</em>' : ''}</label>
  <a href="${esc(lien(a.url))}" target="_blank" rel="noopener" title="Open on Vinted"><b>${esc(a.titre || 'Untitled')}</b></a><small>${esc([a.marque, a.taille].filter(Boolean).join(' · ')) || '&nbsp;'}</small>${etiquette() ? `<small class="dr-cpt">${esc(etiquette(a.mid))}</small>` : ''}${etiquetteStock(a)}${texteAilleurs(fiche(a)) ? `<small class="dr-cpt">${texteAilleurs(fiche(a))}</small>` : ''}
  <div class="dr-b"><b>${euro(a.prix)}${petit(fiche(a), a.prix)}</b>${a.brouillon ? '' : `<span title="Views">${OEIL}${Number(a.vues) || 0}</span><span title="Favourites">${COEUR}${Number(a.favoris) || 0}</span>`}</div>${a.brouillon || a.vendu || !age(a) ? '' : `<small class="${jours(a) >= (Number(S().repostJours) || 14) ? 'vieux' : ''}">Online: ${age(a)}</small>`}</article>`;
export function dessinerDressing() {
  if ($('#tab-dressing').hidden) return; const e = etat.dressing, bl = blocage(e), z = $('#drCorps'); relire('dressing', e);
  if (bl) { z.innerHTML = bl; $('#drBarre').hidden = true; return; }
  const db = doubles().length, vues = VUES.filter(([k]) => k === 'ligne' || partie(k).length), nb = vues.length > 1; if (vue === 'double' ? !db : !vues.some(([k]) => k === vue)) vue = 'ligne';
  z.innerHTML = `${souci(e)}<div class="vt-h">${nb || db ? `<span class="chips one ac-per" role="group" aria-label="Listings">${[...vues, ...(db ? [['double', 'Duplicates']] : [])].map(([k, t]) => `<button type="button" data-v="${k}" class="${k === vue ? 'on' : ''}" aria-pressed="${k === vue}">${t} ${k === 'double' ? db : partie(k).length}</button>`).join('')}</span>` : `<span class="muted">${plur(partie('ligne').length, "listing")} online</span>`}
    <input type="search" id="drQ" placeholder="Item, brand or SKU" aria-label="Search" value="${esc(cherche)}"><select id="drTri" aria-label="Sort">${Object.entries(TRIS).map(([k, [t]]) => `<option value="${k}" ${k === tri ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div id="drL"></div>`;
  liste();
}
function liste() {
  const l = filtrees(), z = $('#drL'); if (!z) return; if (vue === 'double') { rendreDoubles(z); return barre(); }
  z.innerHTML = l.length ? `<div class="dr-g">${l.slice(0, montre).map(carte).join('')}</div>${l.length > montre ? '<button type="button" class="btn dr-suite" data-b="suite">See more</button>' : ''}` : vide(cherche ? 'Nothing found' : 'Your wardrobe is empty', cherche ? 'Try another word.' : 'Your Vinted listings will show up here.');
  barre();
}
function rendreDoubles(z) {
  const t = plat(cherche), l = doubles().filter(g => g.some(a => plat(a.titre).includes(t)));
  z.innerHTML = l.length ? `<p class="muted">These listings look very similar. If it's the same item, select the extra one, then click “Delete”.</p>${l.map(g => `<section class="ac-c db"><div class="dr-g">${g.map(carte).join('')}</div><button type="button" class="vf-lien" data-pd="${esc(g.map(a => a.vintedId).join())}">These are different items</button></section>`).join('')}` : vide('Nothing found', 'Try another word.');
}
const modifiable = l => auMoins(V_MARCHE) && l.length === 1 && !l[0].brouillon && !l[0].reserve;
function barre() {
  const b = $('#drBarre'), l = choisies(), br = l.length && l.every(a => a.brouillon), li = l.length && l.every(a => !a.brouillon); if (b.hidden !== !l.length) b.hidden = !l.length; if (!l.length) return;
  b.innerHTML = `<b>${plur(l.length, "selected")}</b><button type="button" class="vf-lien" data-b="rien">Cancel</button><button type="button" class="vf-lien" data-b="tout">${vue === 'double' ? 'Select the oldest' : 'Select all'}</button><span></span><button type="button" class="btn rougeatre" data-b="suppr">Delete</button>${l.some(a => a.brouillon) ? '' : '<button type="button" class="btn" data-b="prix">Change the price</button>'}${modifiable(l) ? '<button type="button" class="btn" data-b="modifier">Edit</button>' : ''}${li && stockPret() && l.every(a => !a.mid) ? '<button type="button" class="btn" data-b="stock">Spare stock</button>' : ''}${li ? dispos().filter(s => l.every(a => possible(fiche(a), s))).map(s => `<button type="button" class="btn" data-b="${s}">${AILLEURS[s].nom}</button>`).join('') : ''}${br ? '<button type="button" class="btn primary" data-b="publier">Put online</button>' : li ? '<button type="button" class="btn primary" data-b="republier">Relist</button>' : ''}`;
}
const pour = a => ({ ...(a.mid ? { compte: a.mid } : {}), vintedId: a.vintedId, url: a.url, titre: a.titre, prix: a.prix, brouillon: !!a.brouillon, itemId: a.iceId || null, plancher: Number(a.plancher ?? fiche(a)?.fields?.prix_plancher) || 0 });
const apercu = l => `<div class="dr-l">${l.slice(0, 6).map(a => image(a.photo)).join('')}${l.length > 6 ? `<span>+ ${l.length - 6}</span>` : ''}</div>`;
const essai = () => S().modeTest ? '<p class="muted">Test mode is on: nothing will be published.</p>' : '';
const fini = (r, texte, calme) => { if (!r?.ok) return toast(esc(r?.error || 'That didn\'t work. Try again.')); choix.clear(); liste(); toast(texte); if (!calme) suivre(true); };
const chips = (nom, l, v) => `<div class="chips one" data-o="${nom}" role="group">${l.map(([k, t]) => `<button type="button" data-k="${k}" class="${k === v ? 'on' : ''}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>`;
const lier = (v, o, f) => v.$$('[data-o]').forEach(z => { z.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; o[z.dataset.o] = b.dataset.k; z.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); f?.(); }; });

const republierChoisies = () => republier(choisies(), { pour, fini: (...a) => { fini(...a); suivreRetouches(() => suivre(true)); }, chips, lier, apercu, essai, fiche });
const prixChoisis = () => changerPrix(choisies(), { pour, fini, chips, lier, fiche, garder: relis => { try { localStorage.setItem(LECT.dressing.cle, JSON.stringify({ l: etat.dressing.l, v: etat.dressing.v, ts: etat.dressing.ts })); } catch {} if (relis) lire('dressing'); } });
async function mettreEnLigne() { const l = choisies(); if (!await demander(`Put ${plur(l.length, "draft")} online?`, 'Everyone will be able to see them on Vinted.', 'Put online')) return; fini(await sendDress({ type: 'dressTaches', kind: 'publier', annonces: l.map(pour), params: {} }), 'ICE is putting your drafts online, one after the other.'); }
async function supprimer() {
  const l = choisies(), sans = l.filter(a => !a.sauvee).length;
  if (!await demander(`Delete ${plur(l.length, "listing")} from Vinted?`, `This is permanent.${sans ? ` ICE has no copy of ${sans === l.length ? (sans > 1 ? 'these listings' : 'this listing') : plur(sans, "listing")}: you won't be able to put ${sans > 1 ? 'les' : 'la'} back online.` : ''}`, 'Delete', 'Cancel', true)) return;
  fini(await sendDress({ type: 'dressTaches', kind: 'supprimer', annonces: l.map(pour) }), l.length > 1 ? 'ICE is deleting them, one after the other.' : 'ICE is deleting it from Vinted.');
}
// Pendant qu'ICE travaille : une ligne dit où il en est, puis la liste est relue
let minuteur = 0, occupe = false;
async function suivre(debut = false) {
  clearTimeout(minuteur); const z = $('#drEtat'); if ($('#tab-dressing').hidden || !v82()) return; if (debut) occupe = true;
  const r = await send({ type: 'dressEtat' }), n = r && !r.error ? (r.file || 0) + (r.current ? 1 : 0) + (r.suppr || 0) : 0, d = r?.log?.at?.(-1), rate = !n && d && /^✗/.test(d.t) && Date.now() - d.ts < 36e5;
  const k = enAttente(); z.hidden = !n && !rate && !k; z.textContent = k ? `ICE is copying ${plur(k, "listing")} before retouching the photos. Leave this page open.` : n ? `ICE is working on your wardrobe: ${plur(n, 'action')} left. Keep Chrome open.` : rate ? d.t.replace(/^✗\s*/, 'Not done: ') : '';
  if (n || k) { occupe = true; minuteur = setTimeout(suivre, 5000); } else if (occupe) { occupe = false; if (!debut) lire('dressing'); }
}

// ---------- À envoyer ----------
let telecharge = false, vueC = 'envoyer';
const chipsC = () => { if (!suiviPret() || !moiRetenu()) { vueC = 'envoyer'; return ''; } const n = nbColis(); return `<span class="chips one ac-per" role="group" aria-label="Parcels">${[['envoyer', 'To ship', colisDe().length], ['route', 'On its way', n.route], ['achats', 'My purchases', n.achats]].map(([k, t, x]) => `<button type="button" data-vc="${k}" class="${k === vueC ? 'on' : ''}" aria-pressed="${k === vueC}">${t}${x ? ' ' + x : ''}</button>`).join('')}</span>`; };
const avant = v => v.mid ? null : limiteDe(v.tid), parLimite = l => [...l].sort((a, b) => (avant(a) || 9e15) - (avant(b) || 9e15));
const RAISON = { 'pas encore d\'envoi': 'Vinted is preparing the label', 'bordereau pas encore prêt': 'Vinted is preparing the label' };
const skuDe = v => C.ctx.items.find(i => (v.items || []).some(id => [i.vintedUrl, i.ancienneUrl].some(u => (u || '').includes('/items/' + id))))?.fields?.sku;
const colisDe = () => [...(moiRetenu() ? etat.envoyer.l : []), ...autres('envoyer').flatMap(x => (x.r.ventes || []).map(v => ({ ...v, mid: x.mid })))].filter(v => !annule(v));
const estPret = v => v.pret === true || /^https:\/\//.test(v.url || '');
const colis = v => { const sku = skuDe(v), pret = estPret(v); return `<div class="ac-l en">${image(v.photo)}<span><b>${esc(v.titre || 'Item')}</b><small>${esc([etiquette() && etiquette(v.mid), v.acheteur && 'For ' + v.acheteur, v.transporteur, sku && 'SKU ' + String(sku).replace(/^#/, '')].filter(Boolean).join(' · '))}</small>${avant(v) ? `<small class="${presse(avant(v)) ? 'vieux' : ''}">${esc(limiteTxt(avant(v)))}</small>` : ''}${v.mid ? '' : ligneTemps(v.tid)}</span><small class="${pret ? 'plus' : ''}">${pret ? 'Label ready' : esc(RAISON[v.erreur] || 'Label not read')}</small><span class="ac-px"><b>${esc(v.prix)}</b></span>${pret ? `<button type="button" class="btn" data-b="un" data-tid="${esc(v.tid)}" data-mid="${esc(v.mid || '')}" aria-label="Download the shipping label: ${esc(v.titre || 'Item')}" ${telecharge ? 'disabled' : ''}>Download</button>` : ''}${v.conv ? `<a class="vf-lien" href="https://www.vinted.fr/inbox/${encodeURIComponent(v.conv)}" target="_blank" rel="noopener">View on Vinted</a>` : ''}</div>`; };
const rangement = () => !dossierPossible() ? '' : `<p class="en-d">${nomDossier() ? `Saved in the folder <b>${esc(nomDossier())}</b><button type="button" class="vf-lien" data-b="dossier">Change</button><button type="button" class="vf-lien" data-b="sansDossier">Stop saving here</button>` : 'PDFs go to your downloads.<button type="button" class="vf-lien" data-b="dossier">Choose a folder</button>'}</p>`;
async function dossier() { try { if (await choisirDossier()) toast(`Your next shipping labels will go to “${esc(nomDossier())}”.`); } catch (e) { console.warn(e); toast('Chrome couldn\'t open this folder. Choose another one.'); } dessinerEnvoyer(); }
export function dessinerEnvoyer() {
  if ($('#tab-envoyer').hidden) return; const e = etat.envoyer, bl = blocage(e), z = $('#enCorps'); relire('envoyer', e); if (bl) { z.innerHTML = bl; return; }
  const ch = chipsC(); if (vueC !== 'envoyer') { if (litColis()) { const b = $('#tab-envoyer [data-b="relire"]'); b.disabled = true; b.textContent = 'Reading…'; } z.innerHTML = ch + listeColis(vueC); return; }
  const n = colisDe().filter(estPret).length;
  z.innerHTML = ch + souci(e) + (colisDe().length ? `<div class="ac-c en-h"><span><b class="ac-gros">${plur(colisDe().length, "parcel", "parcel")}</b><small>${n ? `${plur(n, "label ready", "labels ready")}, with the list of parcels on the first page` : 'The labels are coming soon'}</small></span><button type="button" class="btn primary" data-b="pdf" ${n && !telecharge ? '' : 'disabled'}>${telecharge ? 'Preparing…' : n > 1 ? 'Download all' : 'Download the label'}</button></div>${n ? rangement() : ''}<div class="ac-c ac-liste">${parLimite(colisDe()).map(colis).join('')}</div>` : vide('Nothing to ship', 'Your next sales will show up here with their shipping label.'));
}
// un : { tid, mid } pour un seul bordereau, rien pour tous
async function pdf(un) {
  if (telecharge) return; telecharge = true; const accord = accordDossier(); dessinerEnvoyer(); // l'accord se demande tout de suite, pendant le clic
  try {
    // les bordereaux d'un autre compte se demandent à son Chrome au moment d'imprimer
    let l = !un ? moiRetenu() ? etat.envoyer.l : [] : un.mid ? [] : etat.envoyer.l; const muets = [];
    for (const mid of un ? [un.mid].filter(Boolean) : new Set(colisDe().map(v => v.mid).filter(Boolean))) { const x = await sendA(mid, { type: 'bordereauxListe' }); if (x?.ok) l = [...l, ...(x.ventes || [])]; else muets.push(etiquette(mid) || 'an account'); }
    l = l.filter(v => !annule(v) && (!un || String(v.tid) === un.tid));
    if (!l.length) throw new Error(muets.length ? `No answer from ${muets.join(', ')}. Open its Chrome and try again.` : 'No shipping label to print right now.');
    const r = await site.rpc('bordereauxPdf', [l, { recap: !un, pied: true }]), ou = await rangerPdf(r.pdf, un ? `Shipping label ${String(l[0].titre || 'Vinted').slice(0, 70)}.pdf` : r.nom || 'bordereaux.pdf', await accord), k = (r.lignes || []).filter(x => !x.ok).length;
    const fait = ou.dossier ? `PDF saved in “${esc(ou.dossier)}”` : ou.rate ? 'Folder not accessible: PDF saved in your downloads' : 'PDF downloaded';
    toast(k ? `${fait}, but ${plur(k, "label is missing", "labels are missing")}. Click “Refresh” and try again.` : muets.length ? `${fait}, but without ${esc(muets.join(', '))}: its Chrome didn't respond.` : fait + '.');
  } catch (e) { toast(/7 jours/.test(e.message) ? 'These labels have expired. Click “Refresh” and try again.' : esc(e.message)); }
  telecharge = false; dessinerEnvoyer();
}

const ailleurs = async s => { if (await publierSur(s, choisies().map(a => a.iceId))) { choix.clear(); liste(); } };
export function initDressing() {
  const B = { suite: () => { montre += 60; liste(); }, rien: () => { choix.clear(); liste(); }, tout: () => { (vue === 'double' ? doubles().flatMap(g => g.slice(1)) : filtrees()).forEach(a => choix.add(a.vintedId)); liste(); }, republier: republierChoisies, lbc: () => ailleurs('lbc'), ebay: () => ailleurs('ebay'), prix: prixChoisis, modifier: () => { const l = choisies(); if (modifiable(l)) modifierAnnonce(l[0], { pour, fini }); }, stock: () => reserve(choisies().map(a => Object.assign(a, { itemId: a.iceId || null })), pour, n => { choix.clear(); liste(); if (n) suivre(true); }), publier: mettreEnLigne, suppr: supprimer };
  $('#tab-dressing').onclick = e => { const b = e.target.closest('[data-b],[data-v],[data-pd]'); if (!b) return; if (b.dataset.pd) { const g = b.dataset.pd.split(',').map(id => mesAnnonces().find(a => a.vintedId === id)).filter(Boolean); pasDouble(g); g.forEach(a => choix.delete(a.vintedId)); return dessinerDressing(); } if (b.dataset.v) { vue = b.dataset.v; montre = 60; choix.clear(); return dessinerDressing(); } B[b.dataset.b] ? B[b.dataset.b]() : bouger('dressing', b.dataset.b); };
  $('#tab-dressing').addEventListener('change', e => { if (e.target.id === 'drTri') { tri = e.target.value; return liste(); } const c = e.target.closest('.dr'); if (!c) return; e.target.checked ? choix.add(c.dataset.id) : choix.delete(c.dataset.id); c.classList.toggle('on', e.target.checked); barre(); });
  $('#tab-dressing').addEventListener('input', e => { if (e.target.id === 'drQ') { cherche = e.target.value; montre = 60; liste(); } });
  $('#tab-envoyer').onclick = e => { const b = e.target.closest('[data-b],[data-vc]'); if (!b) return; if (b.dataset.vc) { vueC = b.dataset.vc; dessinerEnvoyer(); return void lireColis(vueC === 'achats' ? 'achats' : 'ventes'); } if (b.dataset.b === 'relire') { lireColis('ventes', { age: 0 }); if (vueC === 'achats') lireColis('achats', { age: 0 }); if (vueC !== 'envoyer') return; } b.dataset.b === 'temps' ? demanderTemps(b.dataset.tid) : b.dataset.b === 'pdf' ? pdf() : b.dataset.b === 'un' ? pdf({ tid: b.dataset.tid, mid: b.dataset.mid }) : b.dataset.b === 'dossier' ? dossier() : b.dataset.b === 'sansDossier' ? oublierDossier().then(dessinerEnvoyer) : bouger('envoyer', b.dataset.b); };
  addEventListener('ice-colis', dessinerEnvoyer);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!$('#tab-dressing').hidden) ouvrirDressing(); if (!$('#tab-envoyer').hidden) ouvrirEnvoyer(); } });
  addEventListener('ice-comptes', () => { choix.clear(); dessinerDressing(); dessinerEnvoyer(); });
  initTemps(); lireDossier().then(dessinerEnvoyer); pastille(); suivreRetouches(() => suivre(true));
}
