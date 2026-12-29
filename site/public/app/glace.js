// Le style d'ICE sur la page d'un lot : le glaçon se remplit avec l'avancement, et l'argent est toujours visible.
import { C, lots, itemsDe, compter, etape, majLot } from './v7/etat.js';
import { euro, plur } from './v7/ui.js';
import { frais } from './benefice.js';
import { ouvrirAchats, sansType, dessinerAchats } from './achats.js';
const $ = s => document.querySelector(s);
const PART = { analyse: 0.2, trancher: 0.5, prete: 0.75, publiee: 1, vendue: 1 };

// Le glaçon du logo : ses quatre facettes, vides puis remplies par le bas
const FACETTES = '<path class="f1" d="M30.89 35.5h38.22L83.84 27 50 7.46 16.16 27z"/><path class="f2" d="M27.89 40.7 13.16 32.2v39.07L47 90.8v-17z"/><path class="f3" d="M72.11 40.7 53 73.8v17l33.84-19.53V32.2z"/><path class="f4" d="M35.28 41.5 50 67l14.72-25.5z"/>';
let nb = 0;
export const cube = (part, titre = '') => {
  const id = 'niveau' + ++nb, y = (91 - 84 * Math.min(1, Math.max(0, part))).toFixed(1);
  return `<svg class="cube" viewBox="8 4 84 90" role="img" aria-label="${titre}"><defs><clipPath id="${id}"><rect x="0" y="${y}" width="100" height="100"/></clipPath></defs><g class="vide">${FACETTES}</g><g clip-path="url(#${id})">${FACETTES}</g></svg>`;
};

const chiffre = (titre, valeur, classe = '') => `<div class="ch ${classe}"><span>${titre}</span><b>${valeur}</b></div>`;
const SAISIE = '<label class="ch"><span>Payé</span><span class="saisie"><input type="number" min="0" step="0.01" placeholder="Combien ?" aria-label="Ce que tu as payé pour ce lot"> €</span></label><button type="button" class="vf-lien" data-payer>Par type</button>';

const signe = v => (v > 0 ? '+ ' : v < 0 ? '− ' : '') + euro(Math.abs(v));
const fois = r => `<div class="fois${r >= 2 ? ' ok' : ''}">×${(Math.floor(r * 10 + 1e-6) / 10).toLocaleString('fr-FR')}</div>`;
// Où en est le lot, de 0 (rien d'écrit) à 1 (tout est en ligne ou vendu)
const avance = l => { const its = itemsDe(l.id); return its.length ? its.reduce((s, i) => s + PART[etape(i)], 0) / its.length : 0; };
function argent(l, n) {
  const attendu = itemsDe(l.id).reduce((s, i) => s + (i.status === 'vendue' ? 0 : Number(i.fields.prix_conseille) || 0), 0) + n.ventes, paye = Number(l.cout) || 0;
  // Lot dont une partie seulement est dans ICE : le gain compare ces articles à leur coût à eux, pas à tout le lot
  const its = itemsDe(l.id), nb = Number(l.nbArticles) || 0, part = nb > its.length && its.length > 0, moyen = nb ? paye / nb : 0;
  const cout = part ? its.reduce((s, i) => s + (i.coutAchat ?? (C.ctx.coutUnitaire(i) || moyen)), 0) : paye;
  return { attendu, paye, cout, sur: part ? its.length : 0, gain: attendu - cout - its.reduce((s, i) => s + frais(i), 0) };
}

// Dans la liste : le glaçon devant chaque lot, et ce qu'il peut rapporter
export const glaconCarte = l => `<span class="lc-cube">${cube(avance(l), l.nom.replace(/[<>"&]/g, ''))}</span>`;
export function gainCarte(l, n) {
  const { attendu, paye, cout, gain } = argent(l, n); if (l.virtuel || !paye || !n.total) return '';
  return `<div class="lc-gain${gain > 0 ? ' gain' : ''}" title="Gain prévu"><b>${signe(gain)}</b>${fois(attendu / (cout || paye))}</div>`;
}

// Ventes : ce que tu as payé, vendu et gagné. Le bénéfice compte les ventes dont le prix d'achat est connu.
export function dessinerVentes(vendu) {
  const enVente = C.ctx.items.filter(i => i.status === 'publiee').reduce((s, i) => s + (Number(i.prixAffiche || i.fields.prix_conseille) || 0), 0);
  const connus = lots().filter(l => !l.virtuel && Number(l.cout) > 0), paye = connus.reduce((s, l) => s + Number(l.cout), 0), rentre = connus.reduce((s, l) => s + compter(l.id).ventes, 0);
  const g = C.ctx.items.filter(i => i.status === 'vendue' && Number(i.prixVente) > 0).map(i => [Number(i.prixVente), i.coutAchat ?? (C.ctx.coutUnitaire(i) || null), frais(i)]).filter(x => x[1] != null), gain = g.reduce((s, [v, c, f]) => s + v - c - f, 0);
  $('#kpis').innerHTML = chiffre('Vendu', euro(vendu)) + chiffre('Bénéfice', g.length ? signe(gain) : '?', !g.length ? 'pale' : gain > 0 ? 'gain' : '') + chiffre('En vente', euro(enVente)) + (paye ? chiffre('Payé pour tes lots', euro(paye)) : '') + (paye && rentre ? fois(rentre / paye) : '');
}

export function dessinerGlace(l, n) {
  let g = $('#glacon'), a = $('#argent');
  if (!g) {
    g = document.createElement('span'); g.id = 'glacon'; $('#lotNomInp').before(g);
    a = document.createElement('div'); a.id = 'argent'; $('.lothead').after(a);
  }
  a.onclick = e => { if (e.target.closest('[data-payer]')) ouvrirAchats(l.id); };
  dessinerAchats(l);
  g.hidden = a.hidden = !!l.virtuel || !n.total;
  if (g.hidden) return;
  const part = avance(l);
  const mot = part === 1 ? 'Tout est en ligne' : `${n.publiee + n.vendue} sur ${n.total} en ligne`;
  g.innerHTML = cube(part, mot); g.title = mot;
  if (a.contains(document.activeElement)) return;
  const { attendu, paye, cout, sur, gain } = argent(l, n);
  if (paye) {
    const manque = sansType(l);
    a.innerHTML = `<button type="button" class="ch" data-payer title="Modifier ce que tu as payé"><span>Payé</span><b>${euro(paye)}</b>${manque ? `<small>${plur(manque, 'article')} sans type</small>` : ''}</button>` + chiffre('Prix de vente', euro(attendu)) + `<div class="ch${gain > 0 ? ' gain' : ''}"><span>Gain prévu</span><b>${signe(gain)}</b>${sur ? `<small>sur ${plur(sur, 'article')}</small>` : ''}</div>` + fois(attendu / (cout || paye));
    return;
  }
  a.innerHTML = SAISIE + chiffre('Prix de vente', euro(attendu)) + chiffre('Gain prévu', '?', 'pale');
  const champ = a.querySelector('input');
  champ.onchange = async () => {
    const v = Number(champ.value); champ.blur();
    if (v > 0) { await majLot(l.id, { cout: v }); dessinerGlace({ ...l, cout: v }, n); }
  };
}
