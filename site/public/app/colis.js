// À envoyer › En route et Mes achats : où en est chaque colis, avec la date limite d'envoi. Lu par l'extension 8.7 ou plus récente.
// Le code de retrait n'est ni lu ni gardé : il s'ouvre sur Vinted. Les achats (adresse du relais) ne sont jamais enregistrés ici.
import { esc, plur, send, ilya } from './v7/ui.js';
import { auMoins, image } from './dressing.js';
import { moiRetenu } from './comptes.js';
const site = window.iceSite, FRAIS = 10 * 6e4, CLE = 'ice-suivi';
export const suiviPret = () => !!site.ext && auMoins('8.7');
const Q = { ventes: { type: 'ventesSuivi', l: [], ts: 0, lit: false, erreur: '' }, achats: { type: 'achatsListe', l: [], ts: 0, lit: false, erreur: '' } };
try { const x = JSON.parse(localStorage.getItem(CLE) || 'null'); if (x?.ts && Array.isArray(x.l)) Object.assign(Q.ventes, { l: x.l, ts: x.ts }); } catch {}
export async function lireColis(k, { age = FRAIS } = {}) {
  const e = Q[k]; if (!suiviPret() || e.lit || Date.now() - e.ts < age) return false; e.lit = true; e.erreur = ''; dispatchEvent(new Event('ice-colis'));
  const r = await send({ type: e.type }); e.lit = false;
  if (r?.ok && Array.isArray(r[k])) { e.l = r[k]; e.ts = Date.now(); if (k === 'ventes') try { localStorage.setItem(CLE, JSON.stringify({ l: e.l, ts: e.ts })); } catch {} }
  else e.erreur = r?.error || 'Vinted ne répond pas';
  dispatchEvent(new Event('ice-colis')); return !e.erreur;
}
export const litColis = () => Q.ventes.lit || Q.achats.lit;
const RANG = { probleme: 0, relais: 1, 'en-route': 2, livre: 3 }, trier = l => [...l].sort((a, b) => (RANG[a.etape] ?? 2) - (RANG[b.etape] ?? 2) || (b.maj || 0) - (a.maj || 0));
const mesVentes = () => moiRetenu() && suiviPret() ? Q.ventes.l : [], enRoute = () => trier(mesVentes().filter(v => v.etape !== 'a-envoyer')), achats = () => moiRetenu() && suiviPret() ? trier(Q.achats.l) : [];
export const nbColis = () => ({ route: enRoute().length, achats: achats().length });

// ---------- La date limite d'envoi ----------
export const venteSuivie = tid => mesVentes().find(v => v.tid === String(tid)) || null;
export const limiteDe = tid => mesVentes().find(v => v.tid === String(tid))?.limite || null;
const hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', ' h ');
export function dateCourte(t) {
  const j = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return j === 0 ? `aujourd'hui avant ${hm(t)}` : j === 1 ? `demain avant ${hm(t)}` : `avant ${new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hm(t)}`;
}
export const limiteTxt = t => !t ? '' : t < Date.now() ? 'La date limite est passée' : `À envoyer ${dateCourte(t)}`;
export const presse = t => !!t && t - Date.now() < 864e5;
export const prochaineLimite = () => mesVentes().filter(v => v.etape === 'a-envoyer' && v.limite).map(v => v.limite).sort((a, b) => a - b)[0] || null;

// ---------- À faire, sur l'accueil ----------
export const aRetirer = () => achats().filter(a => a.etape === 'relais').length;
export const aRegarder = () => mesVentes().filter(v => v.etape === 'probleme').length;

// ---------- Les deux listes ----------
const NOM = { probleme: 'Problème', relais: 'Au point relais', 'en-route': 'En route', livre: 'Livré', 'a-envoyer': 'Pas encore envoyé' };
const conv = v => /^[\w-]{3,80}$/.test(v.conv || '') ? 'https://www.vinted.fr/inbox/' + v.conv : '', suivre = v => /^https:\/\//.test(v.suivi?.url || '') ? v.suivi.url : '';
const lien = (u, t) => u ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>` : '';
function ligne(v, achat) {
  const qui = achat ? v.vendeur && 'De ' + v.vendeur : v.acheteur && 'Pour ' + v.acheteur, prevu = v.prevu && ['en-route'].includes(v.etape) ? 'Arrivée prévue : ' + v.prevu.replace(/\s*-\s*/, ' au ') : '';
  const relais = achat && v.relais?.nom && ['relais', 'en-route'].includes(v.etape) ? [v.relais.nom, v.relais.adresse].filter(Boolean).join(', ') : '';
  return `<div class="ac-l en co">${image(v.photo)}<span><b>${esc(v.titre || 'Article')}</b><small>${esc([qui, v.transporteur, v.prix].filter(Boolean).join(' · '))}</small>${relais || prevu ? `<small>${esc(relais || prevu)}</small>` : ''}</span><span class="co-e ${v.etape === 'probleme' ? 'mal' : ['relais', 'livre'].includes(v.etape) ? 'plus' : ''}"><b>${NOM[v.etape] || 'En route'}</b><small>${esc(v.etapeTxt || '')}${v.maj ? ` · ${ilya(v.maj)}` : ''}</small></span><span class="co-b">${achat && v.etape === 'relais' ? lien(conv(v), 'Voir le code') : lien(conv(v), 'Ouvrir')}${lien(suivre(v), 'Suivre')}</span></div>`;
}
export function listeColis(vue) {
  const achat = vue === 'achats', e = Q[achat ? 'achats' : 'ventes'], l = achat ? achats() : enRoute();
  if (!e.ts) return `<div class="ac-c ac-vide jo-v"><b>${e.erreur ? 'Vinted ne répond pas' : 'ICE lit tes colis'}</b><span>${/pas connecté/.test(e.erreur) ? 'Connecte-toi à Vinted dans ce navigateur, puis clique « Actualiser ».' : e.erreur ? 'Réessaie dans un instant.' : 'Ça prend quelques secondes.'}</span></div>`;
  return (e.erreur ? `<p class="dr-err" role="alert">Vinted n'a pas répondu. Tu vois la liste lue ${ilya(e.ts)}.</p>` : '') + (l.length ? `<div class="ac-c ac-liste">${l.map(v => ligne(v, achat)).join('')}</div>` : `<div class="ac-c ac-vide jo-v"><b>${achat ? 'Pas d\'achat en cours' : 'Aucun colis en route'}</b><span>${achat ? 'Tes achats Vinted s\'afficheront ici jusqu\'à leur arrivée.' : 'Tes colis s\'afficheront ici dès leur envoi.'}</span></div>`);
}
