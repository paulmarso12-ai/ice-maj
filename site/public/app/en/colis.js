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
  else e.erreur = r?.error || 'Vinted is not responding';
  dispatchEvent(new Event('ice-colis')); return !e.erreur;
}
export const litColis = () => Q.ventes.lit || Q.achats.lit;
const RANG = { probleme: 0, relais: 1, 'en-route': 2, livre: 3 }, trier = l => [...l].sort((a, b) => (RANG[a.etape] ?? 2) - (RANG[b.etape] ?? 2) || (b.maj || 0) - (a.maj || 0));
const mesVentes = () => moiRetenu() && suiviPret() ? Q.ventes.l : [], enRoute = () => trier(mesVentes().filter(v => v.etape !== 'a-envoyer')), achats = () => moiRetenu() && suiviPret() ? trier(Q.achats.l) : [];
export const nbColis = () => ({ route: enRoute().length, achats: achats().length });

// ---------- La date limite d'envoi ----------
export const venteSuivie = tid => mesVentes().find(v => v.tid === String(tid)) || null;
export const limiteDe = tid => mesVentes().find(v => v.tid === String(tid))?.limite || null;
const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
export function dateCourte(t) {
  const j = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return j === 0 ? `today before ${hm(t)}` : j === 1 ? `tomorrow before ${hm(t)}` : `before ${new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hm(t)}`;
}
export const limiteTxt = t => !t ? '' : t < Date.now() ? 'The deadline has passed' : `Ship ${dateCourte(t)}`;
export const presse = t => !!t && t - Date.now() < 864e5;
export const prochaineLimite = () => mesVentes().filter(v => v.etape === 'a-envoyer' && v.limite).map(v => v.limite).sort((a, b) => a - b)[0] || null;

// ---------- À faire, sur l'accueil ----------
export const aRetirer = () => achats().filter(a => a.etape === 'relais').length;
export const aRegarder = () => mesVentes().filter(v => v.etape === 'probleme').length;

// ---------- Les deux listes ----------
const NOM = { probleme: 'Problem', relais: 'At the pickup point', 'en-route': 'On its way', livre: 'Delivered', 'a-envoyer': 'Not shipped yet' };
const conv = v => /^[\w-]{3,80}$/.test(v.conv || '') ? 'https://www.vinted.fr/inbox/' + v.conv : '', suivre = v => /^https:\/\//.test(v.suivi?.url || '') ? v.suivi.url : '';
const lien = (u, t) => u ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>` : '';
function ligne(v, achat) {
  const qui = achat ? v.vendeur && 'From ' + v.vendeur : v.acheteur && 'For ' + v.acheteur, prevu = v.prevu && ['en-route'].includes(v.etape) ? 'Expected arrival: ' + v.prevu.replace(/\s*-\s*/, ' au ') : '';
  const relais = achat && v.relais?.nom && ['relais', 'en-route'].includes(v.etape) ? [v.relais.nom, v.relais.adresse].filter(Boolean).join(', ') : '';
  return `<div class="ac-l en co">${image(v.photo)}<span><b>${esc(v.titre || 'Item')}</b><small>${esc([qui, v.transporteur, v.prix].filter(Boolean).join(' · '))}</small>${relais || prevu ? `<small>${esc(relais || prevu)}</small>` : ''}</span><span class="co-e ${v.etape === 'probleme' ? 'mal' : ['relais', 'livre'].includes(v.etape) ? 'plus' : ''}"><b>${NOM[v.etape] || 'On its way'}</b><small>${esc(v.etapeTxt || '')}${v.maj ? ` · ${ilya(v.maj)}` : ''}</small></span><span class="co-b">${achat && v.etape === 'relais' ? lien(conv(v), 'See the code') : lien(conv(v), 'Open')}${lien(suivre(v), 'Track')}</span></div>`;
}
export function listeColis(vue) {
  const achat = vue === 'achats', e = Q[achat ? 'achats' : 'ventes'], l = achat ? achats() : enRoute();
  if (!e.ts) return `<div class="ac-c ac-vide jo-v"><b>${e.erreur ? 'Vinted is not responding' : 'ICE is reading your parcels'}</b><span>${/pas connecté/.test(e.erreur) ? 'Log in to Vinted in this browser, then click “Refresh”.' : e.erreur ? 'Try again in a moment.' : 'It takes a few seconds.'}</span></div>`;
  return (e.erreur ? `<p class="dr-err" role="alert">Vinted didn't respond. You are seeing the list read ${ilya(e.ts)}.</p>` : '') + (l.length ? `<div class="ac-c ac-liste">${l.map(v => ligne(v, achat)).join('')}</div>` : `<div class="ac-c ac-vide jo-v"><b>${achat ? 'No purchase in progress' : 'No parcel on its way'}</b><span>${achat ? 'Your Vinted purchases will show up here until they arrive.' : 'Your parcels will show up here once shipped.'}</span></div>`);
}
