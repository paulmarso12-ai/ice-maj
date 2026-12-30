// Mon dressing › En double : deux annonces en ligne qui semblent être le même article. ICE montre, la personne décide.
const CLE = 'ice-pas-doubles', plat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase();
const VIDES = new Set(['from', 'du', 'des', 'la', 'le', 'les', 'en', 'et', 'a', 'au', 'pour', 'avec', 'homme', 'femme', 'taille', 'vintage', 'tres', 'bon', 'etat']);
const TEINTES = new Set(['noir', 'gris', 'blanc', 'creme', 'beige', 'orange', 'corail', 'rouge', 'bordeaux', 'rose', 'violet', 'lilas', 'bleu', 'marine', 'turquoise', 'menthe', 'vert', 'kaki', 'marron', 'moutarde', 'jaune', 'argente', 'dore', 'ecru', 'camel', 'ciel', 'clair', 'fonce']);
const mot = m => m.length > 3 ? m.replace(/(es|e|s)$/, '') : m, teintes = new Set([...TEINTES].map(mot));
const memo = new Map(), mots = t => { if (!memo.has(t)) { if (memo.size > 3000) memo.clear(); memo.set(t, lireMots(t)); } return memo.get(t); };
const lireMots = t => new Set(plat(t).split(/[^a-z0-9]+/).filter(m => m && !VIDES.has(m)).map(mot));
const pareil = (a, b) => { const x = plat(a).trim(), y = plat(b).trim(); return !x || !y || x === y; };
export function semblables(a, b) {
  if (!pareil(a.taille, b.taille) || !pareil(a.marque, b.marque)) return false;
  if (Math.abs(a.prix - b.prix) > Math.max(2, 0.25 * Math.max(a.prix, b.prix))) return false;
  const x = mots(a.titre), y = mots(b.titre); if (x.size < 2 || y.size < 2) return false;
  const ax = [...x].filter(m => !y.has(m)), ay = [...y].filter(m => !x.has(m)), commun = x.size - ax.length;
  // une couleur, un numéro ou une taille différente : ce n'est pas le même article
  if (ax.concat(ay).some(m => /\d/.test(m)) || ax.some(m => teintes.has(m)) && ay.some(m => teintes.has(m))) return false;
  return commun / (x.size + ay.length) >= 0.7;
}
const refus = () => { try { return new Set(JSON.parse(localStorage.getItem(CLE) || '[]')); } catch { return new Set(); } };
const paire = (a, b) => [a.vintedId, b.vintedId].sort().join('-');
// voulu(a) : annonce du stock automatique, plusieurs exemplaires en ligne exprès
export function doublons(l, voulu) {
  const non = refus(), libres = l.filter(a => !a.brouillon && !a.reserve && !voulu(a)), vus = new Set(), out = [];
  for (const a of libres) {
    if (vus.has(a.vintedId)) continue;
    const g = [a, ...libres.filter(b => b !== a && !vus.has(b.vintedId) && (a.mid || '') === (b.mid || '') && !non.has(paire(a, b)) && semblables(a, b))];
    if (g.length > 1) { g.forEach(x => vus.add(x.vintedId)); out.push(g.sort((x, y) => (y.publieLe || 0) - (x.publieLe || 0))); }
  }
  return out;
}
export function pasDouble(g) { const s = refus(); g.forEach((a, i) => g.slice(i + 1).forEach(b => s.add(paire(a, b)))); localStorage.setItem(CLE, JSON.stringify([...s].slice(-500))); }
