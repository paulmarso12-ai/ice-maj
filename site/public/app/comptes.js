// Plusieurs comptes Vinted réunis : un profil Chrome par compte, reliés une fois par un code secret. Tout passe par l'extension
// (chiffré de bout en bout) ; les accès Vinted ne quittent jamais leur Chrome. Rien ne s'affiche tant que l'extension répond dispo:false.
import { auMoins } from './dressing.js';
import { guide, lancerGuide } from './guide-compte.js';
const GUIDE = false; // guide animé gardé pour la toute fin du projet (choix de la personne, 02/01/2027)
import { esc, plur, modal, toast, send, demander, ilya } from './v7/ui.js';
const $ = s => document.querySelector(s), site = window.iceSite, CLE = 'ice-compte';
const K = { dispo: false, moi: null, l: [], parts: new Map() }; let choix = localStorage.getItem(CLE) || 'tous', minuteur = 0, ts = 0;
export const plusieurs = () => K.dispo && K.l.length > 1;
export const moiMid = () => K.moi?.mid || '';
export const nom = mid => { const c = K.l.find(x => x.mid === mid); return c?.login ? '@' + c.login : 'Compte sans nom'; };
const retenu = mid => !plusieurs() || choix === 'tous' || choix === mid;
export const moiRetenu = () => retenu(moiMid());
// Les réponses gardées des autres comptes (dressing, convs, envoyer, ventes), selon le compte choisi
export const autres = part => plusieurs() ? K.l.filter(c => c.mid !== moiMid() && retenu(c.mid)).map(c => ({ mid: c.mid, ...(K.parts.get(c.mid)?.parts?.[part] || {}) })).filter(x => x.r?.ok !== false && x.r) : [];
export const etiquette = mid => plusieurs() ? nom(mid || moiMid()) : '';
// Une demande pour un compte : ici directement, sinon par l'autre Chrome
export async function sendA(mid, msg) {
  if (!mid || mid === moiMid()) return send(msg); const r = await send({ type: 'compteMsg', compte: mid, msg });
  return r?.horsLigne ? { ok: false, horsLigne: true, error: `Le Chrome de ${nom(mid)} est fermé. Ouvre-le et réessaie.` } : r;
}
// dressTaches et dressPlanchers : chaque annonce part vers son compte (annonces[].compte)
export async function sendDress(msg) {
  const g = new Map(); for (const { compte, ...a } of msg.annonces) (g.get(compte || '') || g.set(compte || '', []).get(compte || '')).push(a);
  let bon = null, mal = null; for (const [mid, annonces] of g) { const r = await sendA(mid, { ...msg, annonces }); r?.ok ? bon ??= r : mal ??= r || { error: 'Ça n\'a pas marché. Réessaie.' }; }
  if (mal && bon) toast(`Fait en partie : ${esc(mal.error || 'un compte n\'a pas répondu')}`); return bon || mal;
}

// ---------- Lecture ----------
async function lire() {
  clearTimeout(minuteur); if (!site.ext) return; const r = await send({ type: 'comptesListe' }); const avant = JSON.stringify([K.dispo, K.moi, K.l]);
  if (r?.ok) Object.assign(K, { dispo: !!r.dispo, moi: r.moi, l: r.comptes || [] }); if (!K.dispo) return dessinerComptes();
  if (choix !== 'tous' && !K.l.some(c => c.mid === choix)) choix = 'tous';
  let change = avant !== JSON.stringify([K.dispo, K.moi, K.l]);
  if (plusieurs()) { const e = await send({ type: 'comptesEtat' }); if (e?.ok) for (const c of e.comptes || []) { const v = JSON.stringify(c); if (K.parts.get(c.mid)?.brut !== v) { K.parts.set(c.mid, { ...c, brut: v }); change = true; } } }
  ts = Date.now(); dessinerComptes(); if (change) dire(); minuteur = setTimeout(() => document.hidden || lire(), 30000);
}
const dire = () => { dessinerChoix(); dispatchEvent(new Event('ice-comptes')); };
export const rafraichir = () => { if (plusieurs()) send({ type: 'comptesRafraichir' }).then(() => setTimeout(lire, 4000)); };

// ---------- Le choix du compte, en haut de la page ouverte ----------
const PAGES = ['dressing', 'envoyer', 'suivi', 'discussions', 'accueil'];
export function dessinerChoix() {
  let s = $('#choixCompte'); if (!plusieurs()) return s?.remove(); const page = PAGES.map(p => $('#tab-' + p)).find(x => x && !x.hidden);
  if (!s) { s = document.createElement('select'); s.id = 'choixCompte'; s.setAttribute('aria-label', 'Compte affiché'); s.onchange = () => { choix = s.value; localStorage.setItem(CLE, choix); dispatchEvent(new Event('ice-comptes')); }; }
  const h = `<option value="tous">Tous les comptes</option>${K.l.map(c => `<option value="${esc(c.mid)}">${esc(nom(c.mid))}</option>`).join('')}`; if (s.dataset.h !== h) { s.innerHTML = h; s.dataset.h = h; } s.value = choix;
  const t = page?.querySelector('h1'); if (t && t.nextElementSibling !== s) t.after(s);
}

// ---------- Mes comptes ----------
const ETAT = { ici: 'Dans ce navigateur', 'en ligne': 'Son Chrome est ouvert', endormi: 'Son Chrome est fermé', 'en attente': 'Pas encore relié' };
function dessinerComptes() {
  const z = $('#mesComptes'); if (!z) return; if (z.hidden === K.dispo) z.hidden = !K.dispo; if (!K.dispo) return;
  const h = `<h3 class="rg-st">Tes comptes réunis</h3><div class="rg-carte">${K.l.map(c => `<div class="rg-r"><span class="rg-t"><b>${esc(nom(c.mid))}</b><small><i class="pt${c.etat === 'ici' || c.etat === 'en ligne' ? ' ok' : ''}"></i>${ETAT[c.etat] || esc(c.etat)}${c.etat === 'endormi' && c.vu ? `, vu ${ilya(c.vu)}` : ''}${c.proxy ? ', proxy relié' : ''}</small></span></div>`).join('')}
    <div class="rg-r"><span class="rg-t"><b>Ajouter un compte</b><small>Un profil Chrome par compte Vinted, avec ICE dedans. 6 comptes au plus.</small></span><span class="rg-c"><button type="button" class="btn primary" data-c="ajouter">Ajouter</button><button type="button" class="btn" data-c="code">J'ai un code</button></span></div></div>
    ${K.l.length > 1 && auMoins('8.8') ? `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Les mêmes règles partout</b><small>Prix minimum, remises, textes, horaires et sujets de ${esc(nom(moiMid()))}, copiés sur tes autres comptes.</small></span><button type="button" class="btn" data-c="regles">Copier</button></div></div>` : ''}
    ${K.l.length > 1 ? '<p class="rg-tout"><button type="button" class="vf-lien" data-c="delier">Séparer ce compte des autres</button></p>' : ''}<p class="muted">Vinted accepte un compte particulier et un compte Pro par personne. Les autres comptes risquent d'être fermés.</p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function ajouter() {
  const v = modal({ titre: 'Ajouter un compte', classe: GUIDE ? 'petite avec-guide' : 'petite', corps: (GUIDE ? guide() : '<ol class="etapes"><li>Ouvre un autre profil Chrome, connecté à ton autre compte Vinted.</li><li>Ajoute ICE dedans, puis ouvre ce site.</li><li>Va dans Réglages, Comptes Vinted, et clique « J\'ai un code ».</li><li>Colle le code que tu copies ici.</li></ol>') + '<p class="muted">Ce code donne accès à tes comptes dans ICE. Ne le donne à personne.</p>', pied: '<button type="button" class="btn primary" id="ccO">Copier le code</button>' }); if (GUIDE) lancerGuide(v);
  v.$('#ccO').onclick = async e => { const b = e.target; b.disabled = true; const r = await send({ type: 'compteCode' }); b.disabled = false; if (!r?.ok) return toast(esc(r?.error || 'Pas de code pour l\'instant. Réessaie.')); try { await navigator.clipboard.writeText(r.code); b.textContent = 'Code copié'; } catch { toast('Chrome n\'a pas pu copier. Clique dans la page et réessaie.'); } };
}
function coller() {
  const v = modal({ titre: 'Relier ce compte', classe: 'petite fc-moi', corps: '<p>Colle le code copié depuis ton autre profil Chrome.</p><label>Code<input id="clC" type="password" autocomplete="off" spellcheck="false"></label><p id="clE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="clO">Relier</button>' });
  const c = v.$('#clC'), f = async () => { const code = c.value.trim(); if (!/^[\w-]{43}$/.test(code)) { v.$('#clE').textContent = 'Ce code n\'est pas complet. Copie-le à nouveau.'; return c.select(); } v.$('#clO').disabled = true; const r = await send({ type: 'compteLier', code }); v.$('#clO').disabled = false; if (!r?.ok) { v.$('#clE').textContent = r?.error || 'Ça n\'a pas marché. Réessaie.'; return; } v.fermer(); toast('Compte relié. Tes comptes sont réunis sur ICE.'); lire(); };
  c.focus(); c.onkeydown = e => { if (e.key === 'Enter') f(); }; v.$('#clO').onclick = f;
}
// Les règles de l'assistant, d'ici vers les autres comptes. Les interrupteurs de chaque compte ne bougent pas.
function copierRegles() {
  const l = K.l.filter(c => c.mid !== moiMid()), v = modal({ titre: 'Les mêmes règles partout', classe: 'petite', corps: `<p>Les règles de ${esc(nom(moiMid()))} remplacent celles de ces comptes :</p><div class="rg-carte" id="crL">${l.map(c => `<label class="rg-r"><span class="rg-t"><b>${esc(nom(c.mid))}</b><small data-e="${esc(c.mid)}">${c.etat === 'endormi' ? 'Son Chrome est fermé, ouvre-le d\'abord' : 'Prêt'}</small></span><input type="checkbox" value="${esc(c.mid)}"${c.etat === 'endormi' ? '' : ' checked'}></label>`).join('')}</div><p class="muted">Ce qui est allumé ou éteint sur chaque compte ne change pas : aucun nouvel envoi automatique ne démarre.</p>`, pied: '<button type="button" class="btn" id="crA" hidden>Remettre comme avant</button><button type="button" class="btn primary" id="crO">Copier les règles</button>' });
  const cases = () => [...v.$('#crL').querySelectorAll('input')], dire = (mid, t) => { const e = v.$('#crL').querySelector(`[data-e="${CSS.escape(mid)}"]`); if (e) e.textContent = t; }, faits = new Set();
  const envoyer = async (mids, msg, bon) => { v.$('#crO').disabled = v.$('#crA').disabled = true; await Promise.all(mids.map(async mid => { dire(mid, 'En cours, jusqu\'à 2 minutes…'); const r = await sendA(mid, msg); if (r?.ok) bon(mid, r); else dire(mid, /pas permise/.test(r?.error || '') ? 'Mets d\'abord ICE à jour dans son Chrome' : (r?.error || 'Pas de réponse. Réessaie.').replace(/^./, c => c.toUpperCase())); })); v.$('#crO').disabled = v.$('#crA').disabled = false; v.$('#crA').hidden = !faits.size; };
  v.$('#crO').onclick = async () => {
    const mids = cases().filter(x => x.checked).map(x => x.value); if (!mids.length) return toast('Coche au moins un compte.'); const r = await send({ type: 'reglesLire' }); if (!r?.ok) return toast(esc(r?.error || 'Ça n\'a pas marché. Réessaie.'));
    await envoyer(mids, { type: 'reglesRecevoir', regles: r.regles }, (mid, x) => { if (x.changees) faits.add(mid); dire(mid, x.changees ? `Fait, ${plur(x.changees, 'règle changée', 'règles changées')}` : 'Déjà les mêmes règles'); });
  };
  v.$('#crA').onclick = () => envoyer([...faits], { type: 'reglesRecevoir', annuler: true }, mid => { faits.delete(mid); dire(mid, 'Ses règles d\'avant sont remises'); });
}
export function initComptes() {
  const z = document.createElement('div'); z.id = 'mesComptes'; z.hidden = true; $('#carteCompte').after(z);
  z.onclick = async e => { const c = e.target.closest('[data-c]')?.dataset.c; if (c === 'ajouter') ajouter(); if (c === 'code') coller(); if (c === 'regles') copierRegles(); if (c === 'delier' && await demander('Séparer ce compte ?', 'Ses annonces restent sur Vinted et dans ce Chrome. Il ne s\'affiche plus avec les autres.', 'Séparer', 'Annuler')) { const r = await send({ type: 'compteDelier' }); toast(r?.ok ? 'Compte séparé.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); lire(); } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && K.dispo && Date.now() - ts > 15000) lire(); });
  lire().catch(console.error);
}
