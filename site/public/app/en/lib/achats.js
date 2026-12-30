// v8.5 : coût d'achat d'un article, calculé comme le site (même règles que son écran « Achats ») : pour un autre compte,
// le site n'a pas la base de ce Chrome, ICE lui donne le coût. coutAchat écrit à la main passe toujours avant tout.
// Lot : achats = { mode: 'type' | 'total', lignes: [{ id, nom, nb, prix }], transport } ; cout et nbArticles en sont déduits.
const cent = n => Math.round(n * 100) / 100;
// ---------- Le compte ----------
const bonne = l => !!l.nom?.trim() && l.nb > 0 && l.prix != null;
export const lignesDe = l => l?.achats?.mode === 'type' ? (l.achats.lignes || []).filter(bonne) : [];
export function bilan(a) {
  const l = (a?.lignes || []).filter(bonne), nb = l.reduce((s, x) => s + x.nb, 0), port = nb ? (a.transport || 0) / nb : 0;
  return { nb, total: cent(l.reduce((s, x) => s + x.nb * x.prix, 0) + (nb ? a.transport || 0 : 0)), vrai: x => cent(x.prix + port) };
}

// ---------- Reconnaître le type d'un article ----------
const simple = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const MEME = { jeans: 'jean', denim: 'jean', levis: 'levi', doudounes: 'doudoune', puffer: 'doudoune', velour: 'velours', corduroy: 'velours', cotele: 'velours', hoodie: 'sweat', sweatshirt: 'sweat', sweater: 'pull', chandail: 'pull', tricot: 'pull', tee: 'tshirt', veston: 'blazer', basket: 'chaussure', sneaker: 'chaussure' };
const racine = m => { const s = MEME[m] ? m : m.length > 3 && !/(ss|velours|ours)$/.test(m) ? m.replace(/[sx]$/, '') : m; return MEME[s] || s; };
const VIDES = new Set(['from', 'des', 'du', 'la', 'le', 'les', 'en', 'et', 'a', 'au', 'pour', 'avec', 'd', 'l', 'lot', 'piece', 'marque', 'divers', 'mix', 'mixte', 'autre', 'type', 'article']);
const FLOUS = new Set(['premium', 'vintage', 'luxe', 'qualite', 'grade', 'basique', 'classique', 'standard', 'creme', 'neuf', 'b', 'c']); // ne se lisent pas toujours sur une annonce
// Le premier vêtement nommé dans le titre dit ce que c'est : « Veste en jean » est une veste
const HABITS = new Set(['jean', 'pantalon', 'chino', 'jogging', 'legging', 'short', 'bermuda', 'jupe', 'robe', 'combinaison', 'salopette', 'pull', 'gilet', 'cardigan', 'sweat', 'polaire', 'tshirt', 'polo', 'chemise', 'chemisier', 'blouse', 'top', 'debardeur', 'doudoune', 'veste', 'manteau', 'blouson', 'parka', 'trench', 'blazer', 'costume', 'survetement', 'maillot', 'chaussure', 'botte', 'bottine', 'sac', 'ceinture', 'casquette', 'bonnet', 'echarpe']);
const mots = t => simple(String(t || '').replace(/t-?shirt/gi, 'tshirt')).split(' ').filter(Boolean).map(racine);
const memo = new WeakMap();
const habitDe = m => { const h = m.find(x => HABITS.has(x)); return h === 'pantalon' && m.includes('jean') ? 'jean' : h; };
function lus(i) {
  const f = i.fields || {}, sig = [f.titre, f.marque, f.modele, f.matiere, f.categorie, f.genre].join('|'), m = memo.get(i); if (m?.sig === sig) return m;
  const r = { sig, fort: new Set(mots([f.titre, f.marque, f.modele, f.matiere].join(' '))), habit: habitDe(mots(f.titre)), faible: new Set(mots([String(f.categorie || '').replace(/^\s*Hommes?/i, 'homme').replace(/^\s*Femmes?/i, 'femme'), f.genre].join(' '))) };
  memo.set(i, r); return r;
}
// { ligne, sur } : la ligne de l'article ; sur = false quand la personne ferait bien d'y jeter un œil. null = pas trouvé.
export function typeDe(i, lignes) {
  const choisi = lignes.find(l => l.id === i.typeAchat); if (choisi) return { ligne: choisi, sur: true };
  if (!i.fields?.titre || !lignes.length) return null; if (lignes.length === 1) return { ligne: lignes[0], sur: true };
  const { fort, faible, habit } = lus(i), notes = [];
  for (const ligne of lignes) {
    const w = [...new Set(mots(ligne.nom))].filter(m => !VIDES.has(m)); if (!w.length || habit && w.some(m => HABITS.has(m)) && !w.includes(habit)) continue;
    let note = 0, flou = 0, manque = 0; for (const m of w) { if (fort.has(m)) note += 3; else if (faible.has(m)) note += 1; else if (FLOUS.has(m)) flou++; else manque++; }
    if (note && !manque) notes.push({ ligne, note: note - flou, flou });
  }
  notes.sort((a, b) => a.flou - b.flou || b.note - a.note); const [a, b] = notes; if (!a) return null;
  return { ligne: a.ligne, sur: !a.flou && !(b && (b.flou || b.note === a.note)) };
}
// lot d'un article (comme app.js : lotId, sinon « vinted » pour les annonces récupérées de Vinted, sinon lot1)
export const lotDe = x => x?.lotId || (x?.origine === 'vinted' ? 'vinted' : 'lot1');
// vrai coût d'un article, ou null s'il n'est pas connu (pas de coût écrit, lot sans prix, type pas reconnu)
export function coutArticle(i, st = {}) {
  if (i?.coutAchat != null && i.coutAchat !== '' && Number.isFinite(Number(i.coutAchat))) return cent(Number(i.coutAchat));
  const id = lotDe(i); if (id === 'vinted') return null;
  const l = (st.lots || []).find(x => x.id === id) || (id === 'lot1' ? { cout: st.lotCout, nbArticles: st.lotNbArticles } : null);
  if (!l) return null;
  const lignes = lignesDe(l);
  if (lignes.length) { const t = typeDe(i, lignes); return t ? bilan(l.achats).vrai(t.ligne) : null; }
  return Number(l.nbArticles) > 0 && Number(l.cout) > 0 ? cent(Number(l.cout) / Number(l.nbArticles)) : null;
}
