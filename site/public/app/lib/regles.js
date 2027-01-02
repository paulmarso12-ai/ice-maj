// v8.8 : les mêmes règles d'assistant sur tous les comptes réunis. Un compte donne ses règles, l'autre les vérifie une par une.
// Jamais dans la copie : ce qui est allumé ou éteint (envois, négociation, réponses, acceptation d'offres…). Chaque compte garde ses interrupteurs.
import { DEFAULTS } from './settings.js';
const nb = (min, max) => v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? (n => Number.isFinite(n) && n >= min && n <= max ? n : undefined)(Number(v)) : undefined;
const texte = max => v => typeof v === 'string' && v.length <= max ? v : undefined, message = v => typeof v === 'string' && v.trim() && v.length <= 1500 ? v : undefined;
const parmi = (...l) => v => l.includes(v) ? v : undefined, liste = (ok, max) => v => Array.isArray(v) && v.length <= max && v.every(ok) ? [...new Set(v)] : undefined;
const paliers = v => {
  if (!Array.isArray(v) || !v.length || v.length > 12) return undefined; const n = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 100000;
  return v.every(b => b && n(b.jusqua) && (n(b.euros) || (n(b.pct) && b.pct <= 100))) ? v.map(b => ({ jusqua: b.jusqua, ...(n(b.euros) ? { euros: b.euros } : { pct: b.pct }) })) : undefined;
};
const REGLES = {
  negoRythme: nb(1, 3), negoSouplesse: nb(0, 5), negoBaisses: paliers, negoTexteContre: message, negoTexteDernier: message, negoTexteRefus: message, negoTexteContreLot: message, negoTexteDernierLot: message, negoTexteRefusLot: message,
  relanceHeures: nb(1, 168), relanceTexte: message, autoReponsesSujets: liste(x => DEFAULTS.autoReponsesSujets.includes(x), 5), joursEnvoi: liste(x => Number.isInteger(x) && x >= 0 && x <= 6, 7), habitudes: texte(4000),
  convientPasTexteArticle: message, convientPasTexteDressing: message, photoPorteeConvTexte: message, photoPersonneTexte: message, photoPersonneTexteTaille: message, msgVente: message, msgAvis: message,
  photoPersonneTexteInconnue: message, photoPersonneTexteInconnueTaille: message, mesureAbsenteTexte: message, mesureAbsenteTexteMesures: message, // v8.7.2
  negoTexteDeja: message, negoTexteDejaLot: message, negoTexteLotInvitation: message, reponseAttenteTexte: message, // v8.8 : textes seulement (reponsesPrix et reponseAttente restent à chaque compte)
  favUnite: parmi('pct', 'eur'), favArrondi: parmi('euro', 'fin'), favRemise: nb(0, 1000), favRemiseLot: nb(0, 1000), favLotAttente: nb(0, 120), favMessage: message, favMessageLot: message,
  favBareme: v => typeof v === 'boolean' ? v : undefined, // prix minimum par type d'article ou non : une règle de prix, pas un envoi
  barBaisse: nb(0, 1000), barBaisseLong: nb(0, 1000), barJours: nb(0, 365), barVelours: nb(0, 10000), barVeloursLong: nb(0, 10000), barJean: nb(0, 10000), barJeanLong: nb(0, 10000), barAutres: texte(4000), barPct: texte(4000), // v8.9.10 : % par catégorie
  baisseJours: nb(1, 90), baisseMode: parmi('pct', 'eur'), baisseValeur: nb(0.5, 50), baisseMaxTotal: nb(1, 50),
  autoDebut: nb(0, 24), autoFin: nb(0, 24), msgDelaiMin: nb(0, 120), msgDelaiMax: nb(0, 120), msgMaxJour: nb(0, 200),
};
export function trier(r) { const out = {}; if (r && typeof r === 'object') for (const k of Object.keys(REGLES)) if (Object.hasOwn(r, k)) { const v = REGLES[k](r[k]); if (v !== undefined) out[k] = v; } return out; }
// Chrome range les champs dans un autre ordre en les gardant : on compare après le même tri
export const differences = (st, r) => { const a = trier(st), b = trier(r); return Object.keys(b).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])); };
