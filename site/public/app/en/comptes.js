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
export const nom = mid => { const c = K.l.find(x => x.mid === mid); return c?.login ? '@' + c.login : 'Unnamed account'; };
const retenu = mid => !plusieurs() || choix === 'tous' || choix === mid;
export const moiRetenu = () => retenu(moiMid());
// Les réponses gardées des autres comptes (dressing, convs, envoyer, ventes), selon le compte choisi
export const autres = part => plusieurs() ? K.l.filter(c => c.mid !== moiMid() && retenu(c.mid)).map(c => ({ mid: c.mid, ...(K.parts.get(c.mid)?.parts?.[part] || {}) })).filter(x => x.r?.ok !== false && x.r) : [];
export const etiquette = mid => plusieurs() ? nom(mid || moiMid()) : '';
// Une demande pour un compte : ici directement, sinon par l'autre Chrome
export async function sendA(mid, msg) {
  if (!mid || mid === moiMid()) return send(msg); const r = await send({ type: 'compteMsg', compte: mid, msg });
  return r?.horsLigne ? { ok: false, horsLigne: true, error: `${nom(mid)}'s Chrome is closed. Open it and try again.` } : r;
}
// dressTaches et dressPlanchers : chaque annonce part vers son compte (annonces[].compte)
export async function sendDress(msg) {
  const g = new Map(); for (const { compte, ...a } of msg.annonces) (g.get(compte || '') || g.set(compte || '', []).get(compte || '')).push(a);
  let bon = null, mal = null; for (const [mid, annonces] of g) { const r = await sendA(mid, { ...msg, annonces }); r?.ok ? bon ??= r : mal ??= r || { error: 'That didn\'t work. Try again.' }; }
  if (mal && bon) toast(`Partly done: ${esc(mal.error || 'one account didn\'t respond')}`); return bon || mal;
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
  if (!s) { s = document.createElement('select'); s.id = 'choixCompte'; s.setAttribute('aria-label', 'Account shown'); s.onchange = () => { choix = s.value; localStorage.setItem(CLE, choix); dispatchEvent(new Event('ice-comptes')); }; }
  const h = `<option value="tous">All accounts</option>${K.l.map(c => `<option value="${esc(c.mid)}">${esc(nom(c.mid))}</option>`).join('')}`; if (s.dataset.h !== h) { s.innerHTML = h; s.dataset.h = h; } s.value = choix;
  const t = page?.querySelector('h1'); if (t && t.nextElementSibling !== s) t.after(s);
}

// ---------- Mes comptes ----------
const ETAT = { ici: 'In this browser', 'en ligne': 'Its Chrome is open', endormi: 'Its Chrome is closed', 'en attente': 'Not connected yet' };
function dessinerComptes() {
  const z = $('#mesComptes'); if (!z) return; if (z.hidden === K.dispo) z.hidden = !K.dispo; if (!K.dispo) return;
  const h = `<h3 class="rg-st">Your accounts together</h3><div class="rg-carte">${K.l.map(c => `<div class="rg-r"><span class="rg-t"><b>${esc(nom(c.mid))}</b><small><i class="pt${c.etat === 'ici' || c.etat === 'en ligne' ? ' ok' : ''}"></i>${ETAT[c.etat] || esc(c.etat)}${c.etat === 'endormi' && c.vu ? `, seen ${ilya(c.vu)}` : ''}${c.proxy ? ', proxy connected' : ''}</small></span></div>`).join('')}
    <div class="rg-r"><span class="rg-t"><b>Add an account</b><small>One Chrome profile per Vinted account, with ICE in it. 6 accounts at most.</small></span><span class="rg-c"><button type="button" class="btn primary" data-c="ajouter">Add</button><button type="button" class="btn" data-c="code">I have a code</button></span></div></div>
    ${K.l.length > 1 && auMoins('8.8') ? `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>The same rules everywhere</b><small>Minimum prices, discounts, texts, schedule and topics from ${esc(nom(moiMid()))}, copied to your other accounts.</small></span><button type="button" class="btn" data-c="regles">Copy</button></div></div>` : ''}
    ${K.l.length > 1 ? '<p class="rg-tout"><button type="button" class="vf-lien" data-c="delier">Separate this account from the others</button></p>' : ''}<p class="muted">Vinted accepts one personal account and one Pro account per person. The other accounts may be closed.</p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function ajouter() {
  const v = modal({ titre: 'Add an account', classe: GUIDE ? 'petite avec-guide' : 'petite', corps: (GUIDE ? guide() : '<ol class="etapes"><li>Open another Chrome profile, logged in to your other Vinted account.</li><li>Add ICE to it, then open this site.</li><li>Go to Settings, Vinted accounts, and click “I have a code”.</li><li>Paste the code you copy here.</li></ol>') + '<p class="muted">This code gives access to your accounts in ICE. Don\'t give it to anyone.</p>', pied: '<button type="button" class="btn primary" id="ccO">Copy the code</button>' }); if (GUIDE) lancerGuide(v);
  v.$('#ccO').onclick = async e => { const b = e.target; b.disabled = true; const r = await send({ type: 'compteCode' }); b.disabled = false; if (!r?.ok) return toast(esc(r?.error || 'No code for now. Try again.')); try { await navigator.clipboard.writeText(r.code); b.textContent = 'Code copied'; } catch { toast('Chrome couldn\'t copy. Click on the page and try again.'); } };
}
function coller() {
  const v = modal({ titre: 'Connect this account', classe: 'petite fc-moi', corps: '<p>Paste the code copied from your other Chrome profile.</p><label>Code<input id="clC" type="password" autocomplete="off" spellcheck="false"></label><p id="clE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="clO">Connect</button>' });
  const c = v.$('#clC'), f = async () => { const code = c.value.trim(); if (!/^[\w-]{43}$/.test(code)) { v.$('#clE').textContent = 'This code is incomplete. Copy it again.'; return c.select(); } v.$('#clO').disabled = true; const r = await send({ type: 'compteLier', code }); v.$('#clO').disabled = false; if (!r?.ok) { v.$('#clE').textContent = r?.error || 'That didn\'t work. Try again.'; return; } v.fermer(); toast('Account connected. Your accounts are together in ICE.'); lire(); };
  c.focus(); c.onkeydown = e => { if (e.key === 'Enter') f(); }; v.$('#clO').onclick = f;
}
// Les règles de l'assistant, d'ici vers les autres comptes. Les interrupteurs de chaque compte ne bougent pas.
function copierRegles() {
  const l = K.l.filter(c => c.mid !== moiMid()), v = modal({ titre: 'The same rules everywhere', classe: 'petite', corps: `<p>The rules from ${esc(nom(moiMid()))} replace those of these accounts:</p><div class="rg-carte" id="crL">${l.map(c => `<label class="rg-r"><span class="rg-t"><b>${esc(nom(c.mid))}</b><small data-e="${esc(c.mid)}">${c.etat === 'endormi' ? 'Its Chrome is closed, open it first' : 'Ready'}</small></span><input type="checkbox" value="${esc(c.mid)}"${c.etat === 'endormi' ? '' : ' checked'}></label>`).join('')}</div><p class="muted">What is on or off on each account doesn't change: no new automatic sending starts.</p>`, pied: '<button type="button" class="btn" id="crA" hidden>Put back as before</button><button type="button" class="btn primary" id="crO">Copy the rules</button>' });
  const cases = () => [...v.$('#crL').querySelectorAll('input')], dire = (mid, t) => { const e = v.$('#crL').querySelector(`[data-e="${CSS.escape(mid)}"]`); if (e) e.textContent = t; }, faits = new Set();
  const envoyer = async (mids, msg, bon) => { v.$('#crO').disabled = v.$('#crA').disabled = true; await Promise.all(mids.map(async mid => { dire(mid, 'In progress, up to 2 minutes…'); const r = await sendA(mid, msg); if (r?.ok) bon(mid, r); else dire(mid, /pas permise/.test(r?.error || '') ? 'Update ICE in its Chrome first' : (r?.error || 'No answer. Try again.').replace(/^./, c => c.toUpperCase())); })); v.$('#crO').disabled = v.$('#crA').disabled = false; v.$('#crA').hidden = !faits.size; };
  v.$('#crO').onclick = async () => {
    const mids = cases().filter(x => x.checked).map(x => x.value); if (!mids.length) return toast('Tick at least one account.'); const r = await send({ type: 'reglesLire' }); if (!r?.ok) return toast(esc(r?.error || 'That didn\'t work. Try again.'));
    await envoyer(mids, { type: 'reglesRecevoir', regles: r.regles }, (mid, x) => { if (x.changees) faits.add(mid); dire(mid, x.changees ? `Done, ${plur(x.changees, "rule changed", "rules changed")}` : 'Already the same rules'); });
  };
  v.$('#crA').onclick = () => envoyer([...faits], { type: 'reglesRecevoir', annuler: true }, mid => { faits.delete(mid); dire(mid, 'Its previous rules are back'); });
}
export function initComptes() {
  const z = document.createElement('div'); z.id = 'mesComptes'; z.hidden = true; $('#carteCompte').after(z);
  z.onclick = async e => { const c = e.target.closest('[data-c]')?.dataset.c; if (c === 'ajouter') ajouter(); if (c === 'code') coller(); if (c === 'regles') copierRegles(); if (c === 'delier' && await demander('Separate this account?', 'Its listings stay on Vinted and in this Chrome. It is no longer shown with the others.', 'Split up', 'Cancel')) { const r = await send({ type: 'compteDelier' }); toast(r?.ok ? 'Account separated.' : esc(r?.error || 'That didn\'t work. Try again.')); lire(); } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && K.dispo && Date.now() - ts > 15000) lire(); });
  lire().catch(console.error);
}
