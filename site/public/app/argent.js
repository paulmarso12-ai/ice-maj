// Site ICE : page « Accueil » (la journée et les finances) et page « Ventes » (prix d'achat, bénéfice, vente faite ailleurs).
import { C, S, sauver, lots, compter, photoVisible } from './v7/etat.js';
import { esc, euro, plur, modal, toast, demander, send } from './v7/ui.js';
import { ouvrirLot } from './v7/main.js';
import { colonnes, calculer, bornes, lireJournal, duree } from './v7/recap.js';
import { cube } from './glace.js';
import { prochaine } from './journal.js';
import { aEnvoyer, auMoins, colisAilleurs, voirColis } from './dressing.js';
import { lireColis, prochaineLimite, limiteTxt, aRetirer, aRegarder } from './colis.js';
import { quiAttend, lireAttente, montrerFiltre } from './discussions.js';
import { autres, etiquette, moiRetenu, sendA } from './comptes.js';
import { aFaireAilleurs, retirerAilleurs, voirDoubles, choisirDoute, lireAilleurs, champOu, vendreSur } from './ailleurs.js';
import { rendreFactures, facturee, voirFacture } from './factures.js';
import { cout, frais, prevu, poserFrais, signe } from './benefice.js';
import { ouvrirPublication } from './v7/publier.js';
import { rendreBallots, aDesBallots } from './ballots.js';
import { excel } from './tableur.js';
import { remettreEnLigne, enReserve, dejaRelance } from './relancer.js';
import { aFaireCredit, voirCredit, initCredit } from './credit.js';
import { oubliees, lireOubliees, bandeauOubliees, voirOubliees } from './oubliees.js';
export { cout };
const $ = s => document.querySelector(s), J = 864e5;
const num = v => { const n = Number(String(v ?? '').trim().replace(/\s|€/g, '').replace(',', '.')); return String(v ?? '').trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const minuit = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0);
const decale = (t, j) => { const d = new Date(t); d.setDate(d.getDate() + j); return d.getTime(); }; // d'un jour à l'autre, même au changement d'heure
const mois = (n = 0, t = Date.now()) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
const nomMois = (t, an) => new Date(t).toLocaleDateString('fr-FR', { month: 'long', ...(an ? { year: 'numeric' } : {}) });
const jourTxt = t => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : 'Date ?';
const champJour = t => { const d = new Date(t || Date.now()); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- Les ventes et ce qu'elles rapportent ----------
// Ventes des autres comptes reliés : lues dans leur Chrome, pas modifiables d'ici
export const ventesAilleurs = () => autres('ventes').flatMap(x => (x.r.ventes || x.r.items || []).map(i => ({ ...i, id: x.mid + '|' + i.id, mid: x.mid, photoIds: [] })));
const vendues = () => [...(moiRetenu() ? C.ctx.items.filter(i => i.status === 'vendue') : []), ...ventesAilleurs()].sort((a, b) => (b.soldAt || 0) - (a.soldAt || 0));
const enLigne = () => (moiRetenu() ? C.ctx.items : []).filter(i => i.status === 'publiee').sort((a, b) => (a.publishedAt || 0) - (b.publishedAt || 0));
// Le stock : tout ce qui n'est pas vendu, en ligne d'abord, puis ce qui attend d'être publié
const affiche = i => Number(i.prixAffiche || i.fields?.prix_conseille) || 0;
const stock = () => [...enLigne(), ...(moiRetenu() ? C.ctx.items : []).filter(i => ['prete', 'brouillon'].includes(i.status) && i.fields?.titre).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))];
const prix = i => Number(i.prixVente) || 0;
const gain = i => { const c = cout(i); return c == null ? null : Math.round((prix(i) - c - frais(i)) * 100) / 100; };
const annulees = () => (moiRetenu() ? C.ctx.items : []).filter(i => i.venteAnnulee && !i.venteAnnulee.vu && i.status !== 'vendue');
const sansCout = () => vendues().filter(i => !i.mid && cout(i) == null && prix(i) > 0);
const somme = l => l.reduce((r, i) => { const g = gain(i); r.n++; r.ca += prix(i); if (g != null) { r.gain += g; r.connus++; } return r; }, { n: 0, ca: 0, gain: 0, connus: 0 });
const entre = (l, a, b) => l.filter(i => i.soldAt >= a && i.soldAt < b);
const photo = i => { if (i.mid) return /^https:\/\/[\w.-]+\.vinted\.net\//.test(i.photo || '') ? `<img src="${esc(i.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i class="ph0"></i>'; const p = photoVisible(i); return p ? `<img src="${C.ctx.thumbUrl(p)}" alt="" loading="lazy">` : /^https:\/\/[\w.-]+\.vinted\.net\//.test(i.vintedPhoto || '') ? `<img src="${esc(i.vintedPhoto)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i class="ph0"></i>'; };
const titre = i => esc(i.fields?.titre || i.apercu || 'Sans titre');
// Le prix payé sur Vinted (offre comprise) est noté par l'extension pendant que la page est ouverte : on le relit avant d'enregistrer.
// prixVenteMain = prix tapé par la personne : l'extension n'y touche plus.
const relire = async i => { const n = await C.ctx.db.get('items', i.id); if (!n) return; for (const k of ['prixVenteVinted', 'venteTid', 'prixVenteMain', 'venduSur']) if (n[k] != null) i[k] = n[k]; if (n.prixVente != null) i.prixVente = n.prixVente; };
const poserPrix = (i, p, montre) => { if (p === montre) { if (!(Number(i.prixVente) > 0)) i.prixVente = p; return; } i.prixVente = p; if (p === i.prixVenteVinted) delete i.prixVenteMain; else i.prixVenteMain = Date.now(); };
const garder = async i => { await C.ctx.db.put('items', i); dessinerArgent(); };

// ---------- Porte-monnaie Vinted : lu par l'extension 8.4. Retrait (8.8) : ICE prépare la page de Vinted, la personne clique le bouton de Vinted ----------
const soldes = new Map(), soldeLu = new Map(); // compte ('' : celui de ce Chrome) → { disponible, attente }
const mesSoldes = () => [...soldes].filter(([mid]) => mid ? autres('ventes').some(x => x.mid === mid) || autres('dressing').some(x => x.mid === mid) || autres('envoyer').some(x => x.mid === mid) : moiRetenu()).map(([mid, r]) => ({ mid, ...r }));
function lireSolde() {
  if (!window.iceSite?.ext || !auMoins('8.4')) return;
  for (const mid of ['', ...new Set(['ventes', 'dressing', 'envoyer'].flatMap(p => autres(p).map(x => x.mid)))]) {
    if (Date.now() - (soldeLu.get(mid) || 0) < 6e5) continue; soldeLu.set(mid, Date.now());
    Promise.resolve(sendA(mid, { type: 'soldes' })).then(r => { if (r?.ok) { soldes.set(mid, r); rendreAccueil().catch(console.error); } }).catch(() => {});
  }
}
const totalSolde = k => Math.round(mesSoldes().reduce((s, x) => s + (Number(x[k]) || 0), 0) * 100) / 100;
function ligneSolde() {
  const l = mesSoldes(); if (!l.length) return ''; const at = totalSolde('attente'), seul = l.length === 1 && l[0].mid ? '' : ' href="https://www.vinted.fr/wallet/balance" target="_blank" rel="noopener"';
  return `<div class="ac-c ac-liste ac-solde"><a class="ac-l"${seul}><span>${l.length > 1 ? 'Tes porte-monnaie Vinted' : 'Ton porte-monnaie Vinted'} : <b>${euro(totalSolde('disponible'))}</b> disponibles${at ? `, ${euro(at)} en attente` : ''}${l.length > 1 ? `<small>${l.map(x => `${esc(etiquette(x.mid))} ${euro(x.disponible)}`).join(' · ')}</small>` : ''}</span>${seul ? '<b>Ouvrir</b>' : ''}</a>${retirable() ? '<button type="button" class="btn" data-a="retirer">Retirer</button>' : ''}</div>`;
}
const retirable = () => auMoins('8.8') && mesSoldes().some(x => !x.mid && Number(x.disponible) >= 0.1); // le compte ouvert dans ce Chrome seulement
function retirer() {
  const max = Number(soldes.get('')?.disponible) || 0, n = x => Math.round(Number(String(x).replace(/\s|€/g, '').replace(',', '.')) * 100) / 100;
  const v = modal({ titre: 'Retirer vers ta banque', classe: 'petite fc-moi', corps: `<p>${euro(max)} disponibles${mesSoldes().length > 1 ? ` sur ${esc(etiquette(''))}` : ''}.</p><label>Montant en euros<input id="rtM" inputmode="decimal" autocomplete="off" value="${max.toFixed(2).replace('.', ',')}"></label><p id="rtE" class="err" role="alert"></p><p class="muted">La page de Vinted s'ouvre avec ce montant. Tu vérifies et tu cliques toi-même sur « Transférer ». ICE ne garde rien de ton compte bancaire.</p>`, pied: '<button type="button" class="btn primary" id="rtO">Continuer sur Vinted</button>' });
  const c = v.$('#rtM'), f = async () => {
    const m = n(c.value), e = !Number.isFinite(m) || m < 0.1 ? 'Écris un montant d\'au moins 0,10 €.' : m > max ? `Tu as ${euro(max)} disponibles.` : ''; v.$('#rtE').textContent = e; if (e) return c.select();
    v.$('#rtO').disabled = true; const r = await send({ type: 'retraitPreparer', montant: m }); if (!r?.ok) { v.$('#rtO').disabled = false; v.$('#rtE').textContent = r?.error || 'Ça n\'a pas marché. Réessaie.'; return; }
    v.fermer(); soldeLu.delete(''); // relu au retour sur le site
  };
  c.focus(); c.select(); c.onkeydown = e => { if (e.key === 'Enter') f(); }; v.$('#rtO').onclick = f;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && soldes.size && !soldeLu.has('')) lireSolde(); });

// ---------- Accueil : la journée ----------
let vue = 'jour', periode = '30', rendu = 0;
function objectif(v) {
  const but = Number(S().objectifMois) || 0, m = somme(entre(v, mois(), mois(1))), reste = Math.round((mois(1) - minuit()) / J);
  if (!but) return `<label class="ac-but"><span>Combien veux-tu vendre en ${nomMois(Date.now())} ?</span><span class="saisie"><input id="acBut" inputmode="decimal" placeholder="500" aria-label="Objectif du mois"> €</span></label>`;
  const part = m.ca / but, jour = new Date().getDate(), rythme = jour > 2 && m.ca && part < 1 ? ` À ce rythme : ${euro(Math.round(m.ca / jour * new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()))} en fin de mois.` : '';
  return `<div class="ac-obj"><span class="ac-cube">${cube(part, `${Math.round(part * 100)} % de l'objectif`)}</span><div><b class="ac-gros">${euro(m.ca)}</b><span>sur ${euro(but)} en ${nomMois(Date.now())}</span>
    <small>${part >= 1 ? 'Objectif atteint, bravo\u00a0!' : `Encore ${euro(but - m.ca)}, soit ${euro(Math.ceil((but - m.ca) / reste))} par jour.${rythme}`}</small></div><button type="button" class="ac-mod" data-a="but">Modifier</button></div>`;
}
function aFaire(attente) {
  const vrais = lots().filter(l => !l.archive), n = vrais.map(l => ({ l, n: compter(l.id) })), plus = k => [...n].sort((a, b) => b.n[k] - a.n[k])[0]?.l.id, tot = k => n.reduce((s, x) => s + x.n[k], 0);
  const jr = Number(S().repostJours) || 14, dort = enLigne().filter(i => i.publishedAt && Date.now() - i.publishedAt >= jr * J).length, sc = sansCout().length, out = [];
  const sur = mid => etiquette(mid) ? ` <small>${esc(etiquette(mid))}</small>` : '', moi = moiRetenu();
  for (const x of quiAttend()) if (x.offres) out.push([x.offres, plur(x.offres, 'offre attend', 'offres attendent') + ' ta réponse' + sur(x.mid), 'Répondre', 'offres']);
  if (attente && moi) out.push([attente, plur(attente, 'acheteur attend', 'acheteurs attendent') + ' ta réponse' + sur(''), 'Répondre', 'messages']);
  for (const x of quiAttend()) if (x.mid && x.messages) out.push([x.messages, plur(x.messages, 'nouveau message', 'nouveaux messages') + sur(x.mid), 'Répondre', 'arepondre']);
  if (aEnvoyer() && moi) out.push([1, plur(aEnvoyer(), 'colis', 'colis') + ' à envoyer' + (prochaineLimite() ? ` <small>${esc(limiteTxt(prochaineLimite()).replace('À envoyer ', ''))}</small>` : '') + sur(''), 'Voir', 'envoyer']);
  if (aRegarder()) out.push([1, plur(aRegarder(), 'colis', 'colis') + ' avec un problème', 'Regarder', 'colisroute']);
  if (aRetirer()) out.push([1, plur(aRetirer(), 'achat') + ' à retirer au point relais', 'Voir', 'colisachats']);
  for (const x of colisAilleurs()) out.push([1, plur(x.n, 'colis', 'colis') + ' à envoyer' + sur(x.mid), 'Voir', 'envoyer']);
  if (annulees().length) out.push([1, plur(annulees().length, 'vente annulée', 'ventes annulées'), 'Voir', 'annulees']);
  if (oubliees().length) out.push([1, plur(oubliees().length, 'vente Vinted n\'est pas dans ICE', 'ventes Vinted ne sont pas dans ICE'), 'Ajouter', 'oubliees']);
  out.push(...aFaireAilleurs(), ...aFaireCredit());
  if (tot('trancher')) out.push([tot('trancher'), plur(tot('trancher'), 'annonce') + ' à vérifier', 'Vérifier', 'lot:' + plus('trancher')]);
  if (tot('prete')) out.push([tot('prete'), plur(tot('prete'), 'annonce prête', 'annonces prêtes') + ' à publier', 'Publier', 'lot:' + plus('prete')]);
  if (sc) out.push([sc, plur(sc, 'vente') + ' sans prix d\'achat', 'Remplir', 'couts']);
  if (dort && !S().repostAuto) out.push([dort, `${plur(dort, 'annonce')} en ligne depuis plus de ${jr} jours`, 'Republier', 'repost']);
  return out.length ? out.map(([, t, b, a]) => `<button type="button" class="ac-l" data-a="${a}"><span>${t}</span><b>${b}</b></button>`).join('') : '<p class="ac-vide">Tout est fait. ICE s\'occupe du reste.</p>';
}
const ligneVente = i => { const g = gain(i); return `<button type="button" class="ac-l ac-v" data-vente="${esc(i.id)}">${photo(i)}<span><b>${titre(i)}</b><small>${jourTxt(i.soldAt)}</small></span><span class="ac-px"><b>${euro(prix(i))}</b><small class="${g > 0 ? 'plus' : ''}">${g == null ? 'coût ?' : signe(g)}</small></span></button>`; };
function records(v) {
  const l = v.filter(i => i.soldAt); if (l.length < 3) return '';
  const par = f => { const m = new Map(); for (const i of l) m.set(f(i.soldAt), (m.get(f(i.soldAt)) || 0) + prix(i)); return [...m].sort((a, b) => b[1] - a[1])[0]; };
  const j = par(t => minuit(t)), m = par(t => mois(0, t)), g = [...l].sort((a, b) => prix(b) - prix(a))[0];
  const r = (t, x, s) => `<div><span>${t}</span><b>${euro(x)}</b><small>${s}</small></div>`;
  return `<h2>Tes records</h2><div class="ac-rec">${r('Meilleur jour', j[1], jourTxt(j[0]))}${r('Meilleur mois', m[1], nomMois(m[0], true))}${r('Plus grosse vente', prix(g), titre(g))}</div>`;
}
async function rendreJour(b, n) {
  const [{ msgQ }, dj, suite] = await Promise.all([chrome.storage.local.get('msgQ'), lireJournal(), prochaine()]); if (n !== rendu) return;
  const v = vendues(), a = minuit(), auj = somme(entre(v, a, decale(a, 1))), hier = somme(entre(v, decale(a, -1), a)), h = calculer(bornes('7', dj), dj);
  b.innerHTML = `<div class="ac-2"><section class="ac-c"><span class="ac-t">Vendu aujourd'hui</span><b class="ac-gros">${euro(auj.ca)}</b><small>${auj.n ? plur(auj.n, 'vente') : 'Pas encore de vente'} · hier ${euro(hier.ca)}</small>${v.length ? '<div class="rc-g-c" id="acG"></div>' : ''}</section>
    <section class="ac-c"><span class="ac-t">Objectif du mois</span>${objectif(v)}</section></div>
    ${ligneSolde()}
    <h2>À faire</h2><div class="ac-c ac-liste">${aFaire((msgQ?.pourToi || []).length)}</div>
    ${suite ? `<h2>ICE s'en occupe<button type="button" class="ac-mod" data-a="journal">Journal</button></h2><div class="ac-c ac-liste"><div class="ac-l"><span>${esc(suite.t)}</span><small>${esc(suite.q)}</small></div></div>` : ''}
    ${v.length ? `<h2>Dernières ventes<button type="button" class="ac-mod" data-a="ventes">Tout voir</button></h2><div class="ac-c ac-liste">${v.slice(0, 5).map(ligneVente).join('')}</div>` : ''}
    ${records(v)}
    ${h.minutes ? `<button type="button" class="ac-c ac-l ac-temps" data-a="recap"><span>ICE t'a fait gagner environ <b>${duree(h.minutes)}</b> ces 7 derniers jours</span><b>Voir</b></button>` : ''}`;
  if (v.length) graphe($('#acG'), Array.from({ length: 30 }, (_, k) => [decale(a, k - 29), decale(a, k - 28)]), v, prix, 'Vendu jour par jour', 84);
}
function graphe(boite, seaux, v, f, nom, hauteur = 130) {
  const parMois = seaux.length === 12;
  colonnes(boite, seaux.map(([a, b]) => ({ v: Math.max(0, entre(v, a, b).reduce((s, i) => s + (f(i) || 0), 0)), l: parMois ? nomMois(a, true) : new Date(a).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), c: parMois ? new Date(a).toLocaleDateString('fr-FR', { month: 'short' }) : jourTxt(a) })),
    { hauteur, etiqueterMax: false, unite: { titre: nom, mot: () => '€', dire: x => euro(x) } });
}

// ---------- En combien de temps ça se vend ----------
let critere = 'type';
const TRANCHES = [['Le jour même', 1], ['1 à 7 jours', 8], ['8 à 30 jours', 31], ['1 à 3 mois', 91], ['Plus de 3 mois', Infinity]];
const CRITERES = { type: ['Type', i => (i.fields?.type || (i.fields?.titre || '').trim().split(/\s+/)[0] || '').trim()], marque: ['Marque', i => (i.fields?.marque || '').trim()], taille: ['Taille', i => String(i.fields?.taille_fr || i.fields?.taille || '').trim()], prix: ['Prix', i => prix(i) < 10 ? 'Moins de 10 €' : prix(i) < 20 ? '10 à 20 €' : prix(i) < 40 ? '20 à 40 €' : '40 € et plus'] };
const mediane = l => { const t = [...l].sort((a, b) => a - b), m = t.length >> 1; return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
const enJours = d => d < 1 ? 'moins d\'un jour' : plur(Math.round(d), 'jour');
function vitesse(v) {
  const l = v.filter(i => i.soldAt && i.publishedAt && i.soldAt >= i.publishedAt).map(i => ({ i, d: (i.soldAt - i.publishedAt) / J })); if (l.length < 3) return '';
  const tout = mediane(l.map(x => x.d)), n = TRANCHES.map(([, max], k) => l.filter(x => x.d < max && (!k || x.d >= TRANCHES[k - 1][1])).length), haut = Math.max(...n), g = new Map();
  for (const x of l) { const k = CRITERES[critere][1](x.i); if (k) { const c = k.toLowerCase(); (g.get(c) || g.set(c, { nom: k, d: [] }).get(c)).d.push(x.d); } }
  const lignes = [...g.values()].map(x => ({ ...x, m: mediane(x.d) })).sort((a, b) => a.m - b.m || b.d.length - a.d.length).slice(0, 8);
  return `<h2>En combien de temps ça se vend</h2><div class="ac-2"><section class="ac-c"><span class="ac-t">Une vente sur deux part en</span><b class="ac-gros">${enJours(tout)}</b><small>Depuis la dernière mise en ligne, sur ${plur(l.length, 'vente')}</small>
    <div class="vi">${TRANCHES.map(([t], k) => `<span>${t}</span><i><u style="width:${haut ? n[k] / haut * 100 : 0}%"></u></i><b>${n[k]}</b>`).join('')}</div></section>
    <section class="ac-c"><span class="ac-t">Ce qui part le plus vite</span><span class="chips one vi-c" role="group" aria-label="Trier par">${Object.entries(CRITERES).map(([k, [t]]) => `<button type="button" data-cri="${k}" class="${k === critere ? 'on' : ''}" aria-pressed="${k === critere}">${t}</button>`).join('')}</span>
    <div class="vi-l">${lignes.map(x => `<div><span>${esc(x.nom)}</span><small>${plur(x.d.length, 'vente')}</small><b class="${x.m < tout ? 'plus' : ''}">${enJours(x.m)}</b></div>`).join('') || '<p class="muted">Pas encore assez d\'informations.</p>'}</div></section></div>`;
}

// ---------- Accueil : les finances ----------
const PERIODES = [['7', '7 jours'], ['30', '30 jours'], ['mois', 'Ce mois-ci'], ['an', '12 mois']];
function tranche(p) { // la période, et la précédente de même durée
  const a = minuit(), fin = decale(a, 1);
  if (p === 'mois') { const d = mois(), avant = mois(-1), jour = new Date().getDate(); return { a: d, b: fin, pa: avant, pb: Math.min(decale(avant, jour), d), avant: 'au mois dernier, à la même date' }; }
  if (p === 'an') return { a: mois(-11), b: fin, pa: mois(-23), pb: mois(-11), avant: 'aux 12 mois d\'avant' };
  const n = Number(p); return { a: decale(fin, -n), b: fin, pa: decale(fin, -2 * n), pb: decale(fin, -n), avant: `aux ${n} jours d'avant` };
}
const evolution = (x, y) => y > 0 ? `<i class="${x >= y ? 'plus' : ''}">${x >= y ? '+' : '−'} ${Math.abs(Math.round((x / y - 1) * 100))} %</i>` : '';
function rendreFinances(b) {
  const v = vendues(), t = tranche(periode), dans = entre(v, t.a, t.b), r = somme(dans), av = somme(entre(v, t.pa, t.pb)), el = enLigne();
  const seaux = periode === 'an' ? Array.from({ length: 12 }, (_, k) => [mois(k - 11), mois(k - 10)]) : (() => { const o = []; for (let d = t.a; d < t.b; d = decale(d, 1)) o.push([d, decale(d, 1)]); return o; })();
  const immobilise = el.reduce((s, i) => s + (cout(i) || 0), 0), vieux = el.filter(i => i.publishedAt && Date.now() - i.publishedAt > 90 * J).length;
  const ch = (l, x, s = '') => `<div class="ch"><span>${l}</span><b>${x}</b><small>${s}</small></div>`;
  const manque = r.n - r.connus;
  const marques = Object.values(dans.reduce((m, i) => { const k = (i.fields?.marque || '').trim(); if (k) { const x = m[k.toLowerCase()] ??= { nom: k, n: 0, ca: 0 }; x.n++; x.ca += prix(i); } return m; }, {})).sort((x, y) => y.ca - x.ca).slice(0, 5);
  const parMois = new Map(); for (const i of v) if (i.soldAt) { const k = mois(0, i.soldAt); (parMois.get(k) || parMois.set(k, []).get(k)).push(i); }
  b.innerHTML = `<span class="chips one ac-per" role="group" aria-label="Période">${PERIODES.map(([k, x]) => `<button type="button" data-per="${k}" class="${k === periode ? 'on' : ''}" aria-pressed="${k === periode}">${x}</button>`).join('')}</span>
    <div class="ac-c ac-chiffres">${ch('Vendu', euro(r.ca), evolution(r.ca, av.ca))}${ch('Bénéfice', r.connus ? signe(r.gain) : '?', manque ? `<button type="button" class="ac-mod" data-a="couts">${plur(manque, 'prix d\'achat', 'prix d\'achat')} à remplir</button>` : evolution(r.gain, av.gain))}${ch('Ventes', r.n, evolution(r.n, av.n))}${ch('Prix moyen', r.n ? euro(Math.round(r.ca / r.n * 10) / 10) : '0 €')}</div>
    ${av.n ? `<p class="ac-note">Comparé ${t.avant}.</p>` : ''}
    <div class="ac-2"><section class="ac-c"><span class="ac-t">Vendu</span><div class="rc-g-c" id="acG1"></div></section><section class="ac-c"><span class="ac-t">Bénéfice</span><div class="rc-g-c" id="acG2"></div></section></div>
    ${mesSoldes().length ? `<h2>Ton argent sur Vinted</h2><div class="ac-c ac-chiffres">${ch('Disponible', euro(totalSolde('disponible')), 'à virer sur ta banque')}${ch('En attente', euro(totalSolde('attente')), 'jusqu\'à la fin des ventes en cours')}</div>` : ''}
    ${vitesse(v)}
    <h2>Ton stock en ligne</h2><div class="ac-c ac-chiffres">${ch('Annonces', el.length)}${ch('Prix affichés', euro(el.reduce((s, i) => s + (Number(i.prixAffiche || i.fields?.prix_conseille) || 0), 0)))}${ch('Argent bloqué', immobilise ? euro(immobilise) : '?', 'ce que ces articles t\'ont coûté')}${ch('Plus de 90 jours', vieux, vieux ? '<button type="button" class="ac-mod" data-a="repost">Republier</button>' : '')}</div>
    ${marques.length ? `<h2>Tes marques qui se vendent</h2><div class="ac-c ac-liste">${marques.map(m => `<div class="ac-l"><span>${esc(m.nom)}</span><small>${plur(m.n, 'vente')}</small><b>${euro(m.ca)}</b></div>`).join('')}</div>` : ''}
    ${parMois.size ? `<h2>Mois par mois</h2><div class="ac-c ac-liste"><table class="ac-tab"><thead><tr><th>Mois</th><th>Ventes</th><th>Vendu</th><th>Bénéfice</th></tr></thead><tbody>${[...parMois].sort((x, y) => y[0] - x[0]).slice(0, 12).map(([k, l]) => { const s = somme(l); return `<tr><td>${nomMois(k, true)}</td><td>${s.n}</td><td>${euro(s.ca)}</td><td>${s.connus ? signe(s.gain) : '?'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
  graphe($('#acG1'), seaux, v, prix, 'Vendu'); graphe($('#acG2'), seaux, v, gain, 'Bénéfice');
}
async function rendreAccueil() {
  const b = $('#acCorps'), n = ++rendu; if ($('#tab-accueil').hidden || b.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  document.querySelectorAll('#acVues button').forEach(x => { x.classList.toggle('on', x.dataset.vue === vue); x.setAttribute('aria-pressed', String(x.dataset.vue === vue)); });
  if (vue === 'jour') { lireSolde(); for (const k of ['ventes', 'achats']) lireColis(k, { age: 30 * 6e4 }).then(x => x && rendreAccueil()).catch(console.error); lireAttente().then(x => x && rendreAccueil()).catch(console.error); lireOubliees().then(x => x && rendreAccueil()).catch(console.error); await rendreJour(b, n); } else { lireSolde(); rendreFinances(b); }
}

// ---------- Ventes ----------
let liste = 'vendues', montre = 40, perV = 'tout', cherche = '', tri = 'date', ordre = [];
const PER_V = [['30', '30 jours'], ['90', '90 jours'], ['an', '12 mois'], ['tout', 'Tout']];
const TRIS = { date: ['Plus récentes', (a, b) => (b.soldAt || 0) - (a.soldAt || 0)], gain: ['Meilleur bénéfice', (a, b) => (gain(b) ?? -1e9) - (gain(a) ?? -1e9)], prix: ['Prix le plus haut', (a, b) => prix(b) - prix(a)] };
const plat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase();
const trouve = i => { const t = plat([i.fields?.titre, i.fields?.marque, i.fields?.sku, i.acheteur].join(' ')); return plat(cherche).split(/\s+/).every(m => t.includes(m)); };
const choisies = () => { const d = perV === 'an' ? mois(-11) : perV === 'tout' ? -1 : decale(minuit(), 1 - Number(perV)); return vendues().filter(i => (d < 0 || i.soldAt >= d) && trouve(i)).sort(TRIS[tri][1]); };
const lv = i => { const c = cout(i), g = gain(i); return `<div class="vt" data-vente="${esc(i.id)}" tabindex="0" role="button">${photo(i)}<span class="vt-t"><b>${titre(i)}</b><small>${[esc(etiquette(i.mid)), jourTxt(i.soldAt), i.fields?.sku ? 'SKU ' + esc(i.fields.sku) : ''].filter(Boolean).join(' · ')}</small></span><span class="vt-n"><small>Vendu</small><b>${euro(prix(i))}</b></span><span class="vt-n"><small>Acheté</small><button type="button" ${i.mid ? 'disabled ' : ''}class="vt-c${c == null ? ' vide' : ''}" data-cout="${esc(i.id)}">${c == null ? 'coût ?' : euro(c)}</button></span><span class="vt-n"><small>Bénéfice</small><b class="${g > 0 ? 'plus' : ''}">${g == null ? '' : signe(g)}</b></span></div>`; };
const le = i => { const j = i.status === 'publiee' && i.publishedAt ? Math.floor((Date.now() - i.publishedAt) / J) : null; return `<div class="vt vt-e">${photo(i)}<span class="vt-t"><b>${titre(i)}</b><small>${i.status !== 'publiee' ? 'Pas encore en ligne' : j == null ? 'En ligne' : j ? `En ligne depuis ${plur(j, 'jour')}` : 'En ligne depuis aujourd\'hui'}</small></span><span class="vt-n"><small>Prix</small><b>${euro(affiche(i))}</b></span><span class="vt-n"><small>Acheté</small><button type="button" class="vt-c${cout(i) == null ? ' vide' : ''}" data-cout="${esc(i.id)}">${cout(i) == null ? 'coût ?' : euro(cout(i))}</button></span><span class="vt-n"><small>Bénéfice prévu</small><b class="${prevu(i, affiche(i)) > 0 ? 'plus' : ''}">${prevu(i, affiche(i)) == null ? '' : signe(prevu(i, affiche(i)))}</b></span><button type="button" class="btn" data-vendu="${esc(i.id)}">Vendu</button></div>`; };
function rendreListe() {
  if (liste === 'factures') return rendreFactures($('#vtL')); if (liste === 'ballots') return rendreBallots($('#vtL'));
  const vd = liste === 'vendues', l = vd ? choisies() : stock().filter(trouve), s = somme(l), achete = l.reduce((t, i) => t + (cout(i) || 0), 0), fr = l.reduce((t, i) => t + (vd && gain(i) == null ? 0 : frais(i)), 0), pv = l.map(i => prevu(i, affiche(i))).filter(x => x != null), gp = pv.reduce((t, x) => t + x, 0), tot = (t, x, c = '') => `<span><small>${t}</small><b class="${c}">${x}</b></span>`, filtre = cherche.trim() || perV !== 'tout'; if (vd) ordre = l.map(i => i.id);
  $('#vtL').innerHTML = `${vd ? '' : `<label class="vt-fr"><span>Autres frais par article <small>Emballage, étiquettes…</small></span><span class="saisie"><input id="vtFr" inputmode="decimal" placeholder="0" value="${Number(S().fraisVente) ? String(S().fraisVente).replace('.', ',') : ''}"> €</span></label>`}<div class="ac-c ac-liste">${l.slice(0, montre).map(vd ? lv : le).join('') || `<p class="ac-vide">${cherche.trim() ? 'Rien ne correspond à ta recherche.' : vd ? (filtre ? 'Aucune vente sur cette période.' : 'Tes ventes Vinted arrivent ici toutes seules.') : 'Ton stock est vide pour l\'instant.'}</p>`}</div>
    ${l.length > montre ? '<button type="button" class="btn" data-a="suite">Voir plus</button>' : ''}
    ${l.length ? `<div class="vt-tot">${vd ? tot('Ventes', s.n) + tot('Vendu', euro(s.ca)) : tot('Articles', l.length) + tot('Prix', euro(l.reduce((t, i) => t + affiche(i), 0)))}${tot('Acheté', (vd ? s.connus : pv.length) ? euro(achete) : '?')}${fr ? tot('Frais', euro(fr)) : ''}${vd ? tot('Bénéfice', s.connus ? signe(s.gain) : '?', s.gain > 0 ? 'plus' : '') : tot('Bénéfice prévu', pv.length ? signe(gp) : '?', gp > 0 ? 'plus' : '')}<button type="button" class="btn" data-a="exporter">Exporter</button></div>` : ''}`;
}
function rendreVentes() {
  const z = $('#ventes'); if ($('#tab-suivi').hidden || z.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const v = vendues(), el = stock(), sc = sansCout(), part = v.length ? Math.round((1 - sc.length / v.length) * 100) : 100, vd = liste === 'vendues';
  lireOubliees().then(x => x && dessinerArgent());
  z.innerHTML = `${bandeauOubliees()}${sc.length ? `<div class="ac-c vt-enc"><span><b>Vois ce que tu gagnes sur chaque vente</b><small>Prix d'achat remplis : ${part} %</small></span><button type="button" class="btn primary" data-a="couts">Remplir mes prix d'achat</button></div>` : ''}
    <div class="vt-h"><span class="chips one ac-per" role="group" aria-label="Annonces affichées"><button type="button" data-l="vendues" class="${vd ? 'on' : ''}">Vendues ${v.length}</button><button type="button" data-l="ligne" class="${liste === 'ligne' ? 'on' : ''}">Stock ${el.length}</button>${aDesBallots() ? `<button type="button" data-l="ballots" class="${liste === 'ballots' ? 'on' : ''}">Ballots ${aDesBallots()}</button>` : ''}${v.length ? `<button type="button" data-l="factures" class="${liste === 'factures' ? 'on' : ''}">Factures</button>` : ''}</span>
      ${!['factures', 'ballots'].includes(liste) && (vd ? v : el).length > 3 ? `<input type="search" id="vtQ" placeholder="Article, marque ou SKU" aria-label="Chercher" value="${esc(cherche)}">` : ''}</div>
    ${vd && v.length > 3 ? `<div class="vt-h"><span class="chips one ac-per" role="group" aria-label="Période">${PER_V.map(([k, t]) => `<button type="button" data-pv="${k}" class="${k === perV ? 'on' : ''}" aria-pressed="${k === perV}">${t}</button>`).join('')}</span><select id="vtTri" aria-label="Trier">${Object.entries(TRIS).map(([k, [t]]) => `<option value="${k}" ${k === tri ? 'selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}
    <div id="vtL"></div>`;
  rendreListe();
}
// Les ventes ou le stock affichés (période et recherche), à ouvrir dans un tableur ou à coller dans un tableau de bord
function tableauExport() {
  const vd = liste === 'vendues', l = vd ? choisies() : stock().filter(trouve), n = x => x == null ? '' : String(Math.round(x * 100) / 100).replace('.', ','), d = t => t ? new Date(t).toLocaleDateString('fr-FR') : '', f = i => i.fields || {};
  const nomLot = i => i.lotId && i.lotId !== 'ailleurs' ? lots().find(x => x.id === i.lotId)?.nom || '' : '', fin = i => vd ? i.soldAt : i.status === 'publiee' ? Date.now() : null, pvu = i => vd ? prix(i) : affiche(i);
  const cols = [...(vd ? [['Vendu le', i => d(i.soldAt)]] : [['État', i => i.status === 'publiee' ? 'En ligne' : 'Pas encore en ligne']]), ['Article', i => f(i).titre], ['Marque', i => f(i).marque], ['Type', i => f(i).type], ['Taille', i => f(i).taille_fr || f(i).taille], ['SKU', i => f(i).sku], ['Lot', nomLot], ['Compte', i => etiquette(i.mid)], ...(vd ? [['Vendu sur', i => i.origine === 'ailleurs' ? 'Ailleurs' : 'Vinted']] : []),
    ['Mis en ligne le', i => d(i.publishedAt)], ['Jours en ligne', i => i.publishedAt && fin(i) >= i.publishedAt ? String(Math.floor((fin(i) - i.publishedAt) / J)) : ''], [vd ? 'Vendu (€)' : 'Prix (€)', i => n(pvu(i))], ['Acheté (€)', i => n(cout(i))], ['Autres frais (€)', i => n(frais(i))], [vd ? 'Bénéfice (€)' : 'Bénéfice prévu (€)', i => n(vd ? gain(i) : prevu(i, pvu(i)))]];
  return { vd, n: l.length, t: [cols.map(c => c[0]), ...l.map(i => cols.map(([, x]) => { const t = String(x(i) ?? '').replace(/[\t\r\n]+/g, ' ').trim(); return /^[=+@]|^-(?!\d)/.test(t) ? '\'' + t : t; }))] };
}
function exporter() {
  const x = tableauExport(), nom = plur(x.n, x.vd ? 'vente' : 'article');
  const v = modal({ titre: x.vd ? 'Exporter tes ventes' : 'Exporter ton stock', classe: 'petite', corps: `<p>${nom}, avec le prix d'achat, les frais et le bénéfice.${x.vd && (perV !== 'tout' || cherche.trim()) ? ' Seulement ce qui est affiché en ce moment.' : ''}</p><div class="ex"><button type="button" class="btn big" id="exE"><b>Fichier Excel</b><small>Pour Excel, Numbers ou Google Sheets</small></button><button type="button" class="btn big" id="exF"><b>Fichier CSV</b><small>Pour un logiciel de comptabilité ou un tableau de bord</small></button><button type="button" class="btn big" id="exC"><b>Copier le tableau</b><small>À coller dans Google Sheets ou Notion</small></button></div>` });
  v.$('#exE').onclick = () => { const a = document.createElement('a'), g = x.t[0].map(c => / le$/.test(c) ? 'd' : /\(€\)$|^Jours/.test(c) ? 'n' : ''); a.href = URL.createObjectURL(excel(x.t, g, x.vd ? 'Ventes' : 'Stock')); a.download = `${x.vd ? 'ventes' : 'stock'}-ice-${champJour()}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); v.fermer(); toast('Fichier téléchargé.'); };
  v.$('#exF').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + x.t.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `${x.vd ? 'ventes' : 'stock'}-ice-${champJour()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); v.fermer(); toast('Fichier téléchargé.'); };
  v.$('#exC').onclick = async () => { try { await navigator.clipboard.writeText(x.t.map(r => r.map(c => c.replace(/"/g, '″')).join('\t')).join('\n')); v.fermer(); toast('Tableau copié. Colle-le dans ton tableur.'); } catch { toast('Ton navigateur a refusé la copie. Prends plutôt le fichier.'); } };
}
// ---------- Ventes annulées : l'extension a déjà remis l'article dans le stock, il reste à décider ----------
function voirAnnulees() {
  const v = modal({ titre: 'Ventes annulées', classe: 'petite', corps: '<div id="vaC"></div>', onClose: dessinerArgent });
  const vu = async i => { const n = await C.ctx.db.get('items', i.id); if (n?.venteAnnulee) { n.venteAnnulee.vu = true; await C.ctx.db.put('items', n); } if (i.venteAnnulee) i.venteAnnulee.vu = true; };
  const dessin = () => {
    const l = annulees(); if (!l.length) return v.fermer();
    v.$('#vaC').innerHTML = `<p>Elles ne comptent plus dans tes ventes, tes gains et tes colis.</p>${l.map(i => `<div class="va" data-id="${esc(i.id)}">${photo(i)}<span><b>${titre(i)}</b><small>${i.venteAnnulee.prix ? euro(i.venteAnnulee.prix) + ' · ' : ''}${i.status === 'publiee' ? 'De nouveau en ligne' : 'Plus en ligne'}</small></span>${facturee(i) ? '<button type="button" class="btn" data-av="avoir">Annuler la facture</button>' : ''}${i.status === 'publiee' ? '' : '<button type="button" class="btn primary" data-av="vente">Remettre en vente</button>'}<button type="button" class="vf-lien" data-av="ok">C'est vu</button></div>`).join('')}`;
  };
  v.$('#vaC').onclick = async e => {
    const b = e.target.closest('[data-av]'), i = b && C.ctx.items.find(x => x.id === b.closest('[data-id]').dataset.id); if (!i) return;
    if (b.dataset.av === 'avoir') return voirFacture(i, async () => { await C.ctx.load(); dessin(); });
    await vu(i); if (b.dataset.av === 'ok') return dessin();
    v.fermer(); $('#menuSite [data-m="lots"]').click(); await ouvrirLot(C.ctx.lotDe(i)); ouvrirPublication([i.id]);
  };
  dessin();
}
// Écrire le prix d'achat directement dans la ligne
function saisirCout(b) {
  const i = C.ctx.items.find(x => x.id === b.dataset.cout), e = document.createElement('input'); e.inputMode = 'decimal'; e.className = 'vt-c'; e.setAttribute('aria-label', 'Prix d\'achat'); e.value = cout(i) == null ? '' : String(cout(i)).replace('.', ',');
  let fini = false; const fin = async ok => { if (fini) return; fini = true; const v = num(e.value), avant = cout(i); e.blur(); e.remove(); if (ok && v !== avant && (v != null || i.coutAchat != null)) { await relire(i); if (v == null) delete i.coutAchat; else i.coutAchat = v; await garder(i); } else dessinerArgent(); };
  e.onclick = x => x.stopPropagation(); e.onkeydown = x => { x.stopPropagation(); if (x.key === 'Enter') fin(true); if (x.key === 'Escape') { x.preventDefault(); fin(false); } }; e.onblur = () => fin(true);
  b.replaceWith(e); e.focus(); e.select();
}
// Toutes les ventes sans prix d'achat, une par une : on tape, Entrée, la suivante arrive
export function remplirCouts() {
  const l = sansCout(); if (!l.length) return toast('Tous tes prix d\'achat sont remplis.');
  let k = 0, ajoute = new Map();
  const v = modal({ titre: 'Tes prix d\'achat', classe: 'petite couts', corps: '<div id="ctC"></div>', onClose: dessinerArgent });
  const fini = () => { const g = [...ajoute.values()].reduce((a, b) => a + b, 0); v.$('#ctC').innerHTML = `<div class="ct-fin"><span class="ac-cube">${cube(1)}</span><b>C'est rempli</b><p>${ajoute.size ? `Bénéfice ajouté : ${signe(g)}` : 'Tu pourras y revenir quand tu veux.'}</p><button type="button" class="btn primary" id="ctOk">Voir mes ventes</button></div>`; v.$('#ctOk').onclick = v.fermer; v.$('#ctOk').focus(); };
  const dessin = () => {
    if (k >= l.length) return fini(); const i = l[k], g = [...ajoute.values()].reduce((a, b) => a + b, 0);
    v.$('#ctC').innerHTML = `<div class="ct">${photo(i)}<div><small>${k + 1} sur ${l.length}</small><b>${titre(i)}</b><span>Vendu ${euro(prix(i))}</span><label>Tu l'avais payé combien ?<span class="saisie"><input id="ctP" inputmode="decimal" autocomplete="off" value="${i.coutAchat != null ? String(i.coutAchat).replace('.', ',') : ''}"> €</span></label></div></div>
      <div class="ct-p"><button type="button" class="btn" id="ctAv" ${k ? '' : 'disabled'}>Précédent</button><span>${ajoute.size ? `Bénéfice ajouté : ${signe(g)}` : 'Entrée pour passer au suivant'}</span><button type="button" class="btn primary" id="ctSu">Suivant</button></div>`;
    const p = v.$('#ctP'), suivant = async () => { const x = num(p.value); if (p.value.trim() && x == null) { p.select(); return; } await relire(i); if (x != null) { i.coutAchat = x; ajoute.set(i.id, prix(i) - x - frais(i)); await C.ctx.db.put('items', i); } else if (i.coutAchat != null) { delete i.coutAchat; ajoute.delete(i.id); await C.ctx.db.put('items', i); } k++; dessin(); };
    p.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); suivant(); } }; v.$('#ctSu').onclick = suivant; v.$('#ctAv').onclick = () => { k--; dessin(); }; p.focus(); p.select();
  };
  dessin();
}
const champs = (p, d, c, f) => `<div class="vt-f"><label>Vendu <span class="saisie"><input id="vfP" inputmode="decimal" value="${p}"> €</span></label><label>Acheté <span class="saisie"><input id="vfC" inputmode="decimal" placeholder="Facultatif" value="${c}"> €</span></label><label>Autres frais <span class="saisie"><input id="vfF" inputmode="decimal" placeholder="0" title="Emballage, étiquettes…" value="${f ? String(f).replace('.', ',') : ''}"> €</span></label><label>Date <input id="vfD" type="date" max="${champJour()}" value="${d}"></label></div>`;
const lireChamps = v => ({ p: num(v.$('#vfP').value), c: num(v.$('#vfC').value), f: num(v.$('#vfF').value) || 0, t: v.$('#vfD').value ? new Date(v.$('#vfD').value + 'T12:00').getTime() : Date.now() });
export function ouvrirVente(id) {
  if (id.includes('|')) return toast(`Cette vente est sur ${esc(etiquette(id.split('|')[0]))}. Ouvre son Chrome pour la modifier.`);
  const i = C.ctx.items.find(x => x.id === id); if (!i) return; const c = cout(i), montre = prix(i), vinted = Number(i.prixVenteVinted) || 0, txt = x => x == null ? '' : String(x).replace('.', ',');
  const lien = /^https:\/\/www\.vinted\.fr\/items\/\d+/.test(i.vintedUrl || '') ? i.vintedUrl : '';
  const v = modal({ titre: titre(i), classe: 'petite', corps: `<div class="ct">${photo(i)}<div>${champs(txt(prix(i) || null), champJour(i.soldAt), txt(c), frais(i))}<p id="vfG"></p>${vinted && vinted !== montre ? `<button type="button" class="vf-lien" id="vfV" title="Reprendre ce prix">Payé sur Vinted : ${euro(vinted)}</button>` : ''}</div></div>${lien ? `<a href="${esc(lien)}" target="_blank" rel="noopener">Voir sur Vinted</a>` : ''}${i.origine === 'ailleurs' ? '' : `<div class="vf-rl"><span><b>${enReserve(i) ? 'ICE le remet en ligne tout seul' : 'Tu l\'as encore à vendre ?'}</b><small>${enReserve(i) ? `${enReserve(i)} en réserve.` : 'Nouvelle annonce, mêmes photos et même texte. Cette vente reste comptée.'}</small></span>${enReserve(i) ? '' : `<button type="button" class="btn" id="vfR">${dejaRelance(i) ? 'Voir l\'annonce' : 'Remettre en ligne'}</button>`}</div>`}`,
    pied: `${ordre.length > 1 && ordre.includes(id) ? '<span class="vf-n"><button type="button" class="btn" id="vfH" aria-label="Vente précédente">↑</button><button type="button" class="btn" id="vfB" aria-label="Vente suivante">↓</button></span>' : ''}<button type="button" class="btn" id="vfN">${i.origine === 'ailleurs' ? 'Supprimer' : 'Pas vendu'}</button><button type="button" class="btn primary" id="vfO">Enregistrer</button>` });
  const g = () => { const x = lireChamps(v); v.$('#vfG').innerHTML = x.p != null && x.c != null ? `Bénéfice : <b class="${x.p - x.c - x.f > 0 ? 'plus' : ''}">${signe(x.p - x.c - x.f)}</b>` : ''; }; g(); v.$('.vt-f').oninput = g;
  if (v.$('#vfV')) v.$('#vfV').onclick = () => { v.$('#vfP').value = txt(vinted); g(); };
  // flèches : la vente d'avant ou d'après, en gardant ce qui vient d'être tapé
  const k = ordre.indexOf(id), aller = async d => { const suite = ordre[k + d]; if (!suite || !(await enregistrer())) return; ouvrirVente(suite); };
  if (v.$('#vfH')) { v.$('#vfH').disabled = k < 1; v.$('#vfB').disabled = k >= ordre.length - 1; v.$('#vfH').onclick = () => aller(-1); v.$('#vfB').onclick = () => aller(1); v.$('.vt-f').onkeydown = e => { if (e.target.type !== 'date' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); aller(e.key === 'ArrowUp' ? -1 : 1); } }; }
  const enregistrer = async () => { const x = lireChamps(v); if (!x.p) { v.$('#vfP').focus(); return false; } await relire(i); if (champJour(i.soldAt) !== v.$('#vfD').value) { i.soldAt = x.t; i.venteAuto = false; } poserPrix(i, x.p, montre); if (x.c == null) delete i.coutAchat; else if (x.c !== c) i.coutAchat = x.c; poserFrais(i, x.f); v.fermer(); await garder(i); return true; };
  v.$('#vfO').onclick = enregistrer;
  if (v.$('#vfR')) v.$('#vfR').onclick = async e => { e.target.disabled = true; if (await enregistrer()) remettreEnLigne(id); else e.target.disabled = false; };
  v.$('#vfN').onclick = async () => {
    if (facturee(i)) return toast('Cette vente a une facture. Annule d\'abord la facture, dans Ventes, Factures.');
    if (i.origine === 'ailleurs') { v.fermer(); if (!await demander('Supprimer cette vente ?', 'Elle disparaît de tes chiffres.', 'Supprimer', 'Annuler', true)) return; await C.ctx.db.del('items', i.id); await C.ctx.load(); return dessinerArgent(); }
    i.status = i.vintedUrl || i.publishedAt ? 'publiee' : 'prete'; await relire(i); delete i.prixVenteMain; i.soldAt = null; i.statutMain = Date.now(); if (i.venteKey) i.venteManuelleAnnulee = i.venteKey; i.venteAuto = false; v.fermer(); await garder(i); };
}
export function marquerVendu(id) {
  const i = C.ctx.items.find(x => x.id === id); if (!i) return;
  const montre = num(String(i.prixAffiche || i.fields?.prix_conseille || ''));
  const v = modal({ titre: 'Vendu !', classe: 'petite', corps: `<div class="ct">${photo(i)}<div><b>${titre(i)}</b>${champs(String(i.prixAffiche || i.fields?.prix_conseille || '').replace('.', ','), champJour(), cout(i) == null ? '' : String(cout(i)).replace('.', ','), frais(i))}${champOu(i)}</div></div>`, pied: '<button type="button" class="btn primary" id="vfO">Enregistrer</button>' });
  v.$('#vfP').select(); v.$('#vfO').onclick = async () => { const x = lireChamps(v), c = cout(i); if (!x.p) return v.$('#vfP').focus(); const s = v.$('#vfS')?.value; if (s) { const r = await vendreSur(s, i, x.p); if (!r?.ok) return; if (r.exemplaire) { v.fermer(); return relu(); } } await relire(i); if (!i.venteTid && !i.prixVenteMain) delete i.prixVente; poserPrix(i, x.p, montre); Object.assign(i, { status: 'vendue', soldAt: x.t, statutMain: Date.now() }); if (x.c != null && x.c !== c) i.coutAchat = x.c; poserFrais(i, x.f); delete i.venteAnnulee; v.fermer(); await garder(i); };
}
function venteAilleurs() {
  const v = modal({ titre: 'Ajouter une vente', classe: 'petite', corps: `<p class="muted">Pour une vente faite ailleurs que sur Vinted.</p><div class="vt-f"><label class="large">Article <input id="vfT" maxlength="100" placeholder="Jean Levi's 501"></label></div>${champs('', champJour(), '', Number(S().fraisVente) || 0)}`, pied: '<button type="button" class="btn primary" id="vfO">Ajouter</button>' });
  v.$('#vfT').focus(); v.$('#vfO').onclick = async () => { const x = lireChamps(v), t = v.$('#vfT').value.trim(); if (!t) return v.$('#vfT').focus(); if (!x.p) return v.$('#vfP').focus();
    await C.ctx.db.put('items', { id: C.ctx.uid(), lotId: 'ailleurs', origine: 'ailleurs', status: 'vendue', fields: { titre: t, prix_conseille: x.p }, photoIds: [], createdAt: Date.now(), soldAt: x.t, prixVente: x.p, ...(x.c != null ? { coutAchat: x.c } : {}), ...(x.f !== (Number(S().fraisVente) || 0) ? { autresFrais: x.f } : {}) }); v.fermer(); liste = 'vendues'; await C.ctx.load(); dessinerArgent(); };
}

// ---------- Mise en place ----------
export function dessinerArgent() { if (!$('#tab-suivi').hidden) C.ctx.renderSuivi(); rendreVentes(); rendreAccueil().catch(console.error); }
const relu = async () => { await C.ctx.load(); dessinerArgent(); };
const ALLER = { retirer, but: () => { const v = modal({ titre: 'Objectif du mois', classe: 'petite', corps: `<div class="vt-f"><label>Je veux vendre <span class="saisie"><input id="obN" inputmode="decimal" value="${Number(S().objectifMois) || ''}"> €</span></label></div>`, pied: '<button type="button" class="btn primary" id="obO">Enregistrer</button>' }); const e = v.$('#obN'), f = async () => { await sauver({ objectifMois: num(e.value) || 0 }); v.fermer(); dessinerArgent(); }; e.focus(); e.select(); e.onkeydown = x => { if (x.key === 'Enter') f(); }; v.$('#obO').onclick = f; },
  offres: () => { $('#menuSite [data-m="messages"]').click(); $('#cote [data-c="discussions"]')?.click(); montrerFiltre('offres'); }, arepondre: () => { ALLER.offres(); montrerFiltre('repondre'); },
  ailleurs: () => retirerAilleurs(relu), double: () => voirDoubles(relu), doute: () => choisirDoute(relu), annulees: voirAnnulees, oubliees: () => voirOubliees(relu), credit: voirCredit, couts: remplirCouts, envoyer: () => { voirColis('envoyer'); $('#menuSite [data-m="envoyer"]').click(); }, colisroute: () => { $('#menuSite [data-m="envoyer"]').click(); voirColis('route'); }, colisachats: () => { $('#menuSite [data-m="envoyer"]').click(); voirColis('achats'); }, messages: () => { $('#menuSite [data-m="messages"]').click(); $('#cote [data-c="rgPourToi"]').click(); }, ventes: () => $('#menuSite [data-m="suivi"]').click(), recap: () => $('#popCompte [data-m="recap"]').click(), suite: () => { montre += 60; rendreListe(); }, exporter, journal: () => $('#popCompte [data-m="journal"]').click(),
  repost: () => { $('#popCompte [data-m="reglages"]').click(); $('#cote [data-c="rgRepost"]').click(); } };
export function initArgent() {
  setTimeout(() => lireAilleurs().then(l => l.length && dessinerArgent()), 1200);
  $('#acVues').onclick = e => { const b = e.target.closest('[data-vue]'); if (b) { vue = b.dataset.vue; rendreAccueil(); } };
  $('#btnVente').onclick = venteAilleurs;
  for (const z of [$('#acCorps'), $('#ventes')]) {
    z.onclick = e => {
      const c = e.target.closest('[data-cout]'), b = e.target.closest('[data-a],[data-per],[data-pv],[data-cri],[data-l],[data-vendu],[data-vente]'); if (c) return saisirCout(c); if (!b) return; const d = b.dataset;
      if (d.a?.startsWith('lot:')) { $('#menuSite [data-m="lots"]').click(); ouvrirLot(d.a.slice(4)); } else if (d.a) ALLER[d.a]();
      else if (d.per) { periode = d.per; rendreAccueil(); } else if (d.pv) { perV = d.pv; montre = 40; rendreVentes(); } else if (d.cri) { const y = scrollY; critere = d.cri; rendreAccueil(); scrollTo(0, y); } else if (d.l) { liste = d.l; montre = 40; cherche = ''; rendreVentes(); } else if (d.vendu) marquerVendu(d.vendu); else ouvrirVente(d.vente);
    };
    z.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.vt[data-vente]')) ouvrirVente(e.target.dataset.vente); };
  }
  $('#ventes').addEventListener('input', e => { if (e.target.id === 'vtQ') { cherche = e.target.value; montre = 40; rendreListe(); } });
  $('#ventes').addEventListener('change', async e => { if (e.target.id === 'vtFr') { const v = num(e.target.value); if (v == null && e.target.value.trim()) { e.target.value = Number(S().fraisVente) ? String(S().fraisVente).replace('.', ',') : ''; return; } e.target.blur(); await sauver({ fraisVente: v || 0 }); return dessinerArgent(); } if (e.target.id === 'vtTri') { tri = e.target.value; rendreListe(); } });
  $('#acCorps').addEventListener('change', async e => { if (e.target.id !== 'acBut') return; const v = num(e.target.value); e.target.blur(); if (v) { await sauver({ objectifMois: v }); dessinerArgent(); } });
  const h = C.ctx.hooks, avant = h.afterRender; h.afterRender = (...a) => { avant?.(...a); setTimeout(dessinerArgent); };
  chrome.storage.onChanged.addListener((ch, zone) => { if (zone === 'local' && (ch.msgQ || ch.queue)) rendreAccueil().catch(() => {}); });
  addEventListener('ice-comptes', dessinerArgent);
  initCredit(); addEventListener('ice-credit', dessinerArgent);
  addEventListener('ice-oubliees', () => lireOubliees().then(x => x && dessinerArgent()));
  let l = innerWidth; addEventListener('resize', () => { if (innerWidth !== l) { l = innerWidth; rendreAccueil(); } });
}
// On arrive sur l'accueil dès qu'il y a quelque chose à y voir
export const aDesVentes = () => C.ctx.items.some(i => i.status === 'publiee' || i.status === 'vendue');
