// ICE v8.9.7 : prix conseillé d'après les annonces semblables de Vinted.
// ICE lit la page de recherche publique de Vinted (comme une personne qui cherche « pull chaps homme ») : lecture seule,
// une recherche par sorte d'article (type + marque + genre), gardée 3 jours. De chaque annonce, ICE ne garde que
// son numéro, son prix affiché, son état, sa marque et les mots de son adresse. Ce sont des prix affichés, pas des prix de vente.
export const MIN_SEMBLABLES = 5;
export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dans = (texte, mot) => (' ' + texte + ' ').includes(' ' + mot + ' ');

// type d'article → mots qui le désignent dans l'adresse d'une annonce (faite avec son titre)
export const TYPES = {
  pull: ['pull', 'pulls', 'pullover', 'sweater', 'tricot'],
  sweat: ['sweat', 'sweats', 'sweatshirt', 'hoodie', 'sweat shirt'],
  gilet: ['gilet', 'gilets', 'cardigan'],
  cardigan: ['cardigan', 'cardigans', 'gilet'],
  chemise: ['chemise', 'chemises', 'shirt'],
  chemisier: ['chemisier', 'blouse', 'chemise'],
  blouse: ['blouse', 'chemisier'],
  't-shirt': ['t shirt', 'tshirt', 'tee shirt', 'tee'],
  polo: ['polo', 'polos'],
  top: ['top', 'tops', 'debardeur'],
  debardeur: ['debardeur', 'top', 'marcel'],
  jean: ['jean', 'jeans', 'denim'],
  pantalon: ['pantalon', 'pantalons', 'chino', 'chinos'],
  jogging: ['jogging', 'joggings', 'survetement'],
  survetement: ['survetement', 'jogging', 'ensemble'],
  short: ['short', 'shorts', 'bermuda'],
  jupe: ['jupe', 'jupes'],
  robe: ['robe', 'robes'],
  combinaison: ['combinaison', 'salopette'],
  salopette: ['salopette', 'combinaison'],
  legging: ['legging', 'leggings'],
  veste: ['veste', 'vestes', 'jacket', 'blouson'],
  blouson: ['blouson', 'blousons', 'veste', 'bomber'],
  blazer: ['blazer', 'veste'],
  manteau: ['manteau', 'manteaux', 'coat', 'trench'],
  doudoune: ['doudoune', 'doudounes', 'puffer', 'parka'],
  parka: ['parka', 'parkas', 'doudoune'],
  polaire: ['polaire', 'fleece'],
  baskets: ['baskets', 'basket', 'sneakers'],
  chaussures: ['chaussures', 'baskets', 'sneakers', 'mocassins', 'derbies'],
  bottes: ['bottes', 'bottines', 'boots'],
  sac: ['sac', 'sacoche', 'bag'],
  casquette: ['casquette', 'cap'],
  bonnet: ['bonnet'],
  echarpe: ['echarpe', 'foulard'],
  ceinture: ['ceinture'],
  maillot: ['maillot'],
  pyjama: ['pyjama'],
};
// mot tapé dans la recherche de Vinted pour chaque type
const TEXTE_TYPE = { 't-shirt': 't-shirt', debardeur: 'débardeur', survetement: 'survêtement', echarpe: 'écharpe' };
const SYNONYMES = Object.entries(TYPES).flatMap(([t, l]) => [[norm(t), t], ...l.map(m => [m, t])]);
const typeDuMot = m => { m = norm(m); if (!m) return ''; const x = SYNONYMES.find(([s]) => s === m); if (x) return x[1]; const sing = m.replace(/s$/, ''); const y = SYNONYMES.find(([s]) => s === sing); return y ? y[1] : ''; };
// type : d'après le début du titre (« Pull Chaps Homme… »), sinon d'après la catégorie (« … > Pulls »)
export function typeDe(f = {}) {
  const t = norm(f.titre).split(' ');
  for (const n of [2, 1]) { const x = typeDuMot(t.slice(0, n).join(' ')); if (x) return x; }
  const segs = String(f.categorie || '').split('>').map(s => s.trim()).filter(Boolean).reverse();
  for (const s of segs) { const w = norm(s).split(' '); for (const n of [2, 1]) { const x = typeDuMot(w.slice(0, n).join(' ')); if (x) return x; } }
  return '';
}
const GENERIQUES = new Set(['', 'sans marque', 'aucune', 'aucune marque', 'no name', 'noname', 'vintage', 'vintage dressing', 'autre', 'autres', 'inconnue', 'fait main', 'handmade', 'marque inconnue', 'unbranded']);
export const marqueUtile = m => !GENERIQUES.has(norm(m));
export function genreDe(f = {}) {
  const g = norm(f.genre || String(f.categorie || '').split('>')[0]);
  if (/^(homme|hommes|men|masculin)\b/.test(g)) return 'homme';
  if (/^(femme|femmes|women|feminin)\b/.test(g)) return 'femme';
  return '';
}
// états de Vinted (numéros vérifiés sur la vraie page de recherche le 02/01/2027)
export const ETATS_VINTED = { 'neuf avec etiquette': 6, 'neuf sans etiquette': 1, 'tres bon etat': 2, 'bon etat': 3, 'satisfaisant': 4 };
export const etatCode = e => ETATS_VINTED[norm(e)] || 0;
const ETATS_NEUFS = [6, 1], ETATS_OCCASION = [2, 3, 4];

// la recherche à faire pour une fiche, ou pourquoi il n'y en a pas
export function requete(f = {}) {
  const type = typeDe(f), marque = String(f.marque || '').trim();
  if (!marqueUtile(marque)) return { ok: false, raison: 'pas de marque connue' };
  if (!type) return { ok: false, raison: 'type d\'article pas reconnu' };
  const genre = genreDe(f), texte = [TEXTE_TYPE[type] || type, marque, genre].filter(Boolean).join(' ').slice(0, 80);
  return { ok: true, cle: norm(texte), texte, type, marque: norm(marque), genre, etat: etatCode(f.etat) };
}

// annonces lues sur la page (content/lecture.js) → forme courte gardée 3 jours
export const compacter = (cartes = []) => cartes.slice(0, 96).map(c => ({ i: String(c.id || ''), p: Math.round((Number(c.prix) || 0) * 100) / 100, e: etatCode(c.etat), m: norm(c.marque), s: norm(c.slug).slice(0, 120) })).filter(c => c.i && c.p > 0);

const quantile = (p, q) => { const x = q * (p.length - 1), b = Math.floor(x), h = Math.ceil(x); return p[b] + (p[h] - p[b]) * (x - b); };
// annonces semblables : même marque, même type d'article ; même état d'abord s'il y en a assez
export function calculer(cartes = [], q = {}, { exclure = [] } = {}) {
  const ex = new Set(exclure.map(String)), syn = (TYPES[q.type] || []).concat(norm(q.type));
  const bonnes = cartes.filter(c => !ex.has(String(c.i)) && c.p >= 1 && c.p <= 2000 && c.m && dans(c.m, q.marque) && syn.some(s => dans(c.s, s)));
  const meme = q.etat ? bonnes.filter(c => c.e === q.etat) : [];
  // pas assez dans le même état : d'abord les états voisins (occasion avec occasion, neuf avec neuf), pour qu'un article porté ne prenne pas le prix du neuf
  const groupe = !q.etat ? null : ETATS_NEUFS.includes(q.etat) ? ETATS_NEUFS : ETATS_OCCASION;
  const proches = groupe ? bonnes.filter(c => groupe.includes(c.e)) : [];
  const base = meme.length >= MIN_SEMBLABLES ? meme : proches.length >= MIN_SEMBLABLES ? proches : bonnes;
  if (base.length < MIN_SEMBLABLES) return { n: base.length, raison: base.length ? `seulement ${base.length} annonce${base.length > 1 ? 's' : ''} semblable${base.length > 1 ? 's' : ''} sur Vinted` : 'aucune annonce semblable sur Vinted' };
  const p = base.map(c => c.p).sort((a, b) => a - b);
  return { n: p.length, memeEtat: base === meme, proche: base === proches ? (groupe === ETATS_NEUFS ? 'neuf' : 'occasion') : '', min: p[0], q1: quantile(p, 0.25), mediane: quantile(p, 0.5), q3: quantile(p, 0.75), max: p[p.length - 1] };
}
// v8.9.8 : prix vraiment vendus. Vinted les montre sur la page « Modifier » ou « Vendre » d'une annonce (« Articles similaires vendus ») :
// ICE les lit là, et garde par sorte d'article { t, l : [{ p : prix, e : état, m : marque }], conseil : { bas, ideal, haut } }.
export const genreTitre = f => genreDe(f) || (/\b(homme|hommes)\b/.test(norm(f.titre)) ? 'homme' : /\b(femme|femmes)\b/.test(norm(f.titre)) ? 'femme' : '');
export const requeteVendus = (f = {}) => requete({ ...f, genre: genreTitre(f) });
export function compacterVendus(v = {}) {
  const px = x => Math.round((Number(x) || 0) * 100) / 100, c = v.conseil || {};
  return { t: Date.now(), l: (v.l || []).slice(0, 60).map(x => ({ p: px(x.prix), e: etatCode(x.etat), m: norm(x.marque) })).filter(x => x.p > 0), conseil: c.ideal > 0 ? { bas: px(c.bas), ideal: px(c.ideal), haut: px(c.haut) } : null };
}
// même marque d'abord s'il y en a assez, puis même état s'il y en a assez
export function calculerVendus(x, q = {}) {
  if (!x?.l?.length) return x ? { n: 0, le: x.t, conseil: x.conseil || null } : null;
  const mm = x.l.filter(v => v.m && dans(v.m, q.marque)), parMarque = mm.length >= MIN_SEMBLABLES ? mm : x.l;
  const me = q.etat ? parMarque.filter(v => v.e === q.etat) : [], base = me.length >= MIN_SEMBLABLES ? me : parMarque, p = base.map(v => v.p).sort((a, b) => a - b);
  return { n: p.length, le: x.t, memeMarque: parMarque === mm, memeEtat: base === me, min: p[0], q1: quantile(p, 0.25), mediane: quantile(p, 0.5), q3: quantile(p, 0.75), max: p[p.length - 1], conseil: x.conseil || null };
}
// prix de départ : entre le prix affiché et le prix vendu (la place de négocier) ; un seul des deux connu : celui-là (pour les vendus, le haut)
export function prixDeDepart(r = {}) {
  const a = r.n >= MIN_SEMBLABLES && r.mediane > 0 ? r.mediane : 0, v = r.vendus?.n >= MIN_SEMBLABLES ? r.vendus : null;
  return a && v ? (a + v.mediane) / 2 : a || (v ? v.q3 : 0);
}
export function phraseVendus(v, r = {}) {
  if (!(v?.n >= MIN_SEMBLABLES)) return '';
  const a = Math.round(v.q1), b = Math.round(v.q3);
  return `Vraiment vendus : ${v.n} articles semblables, ${a === b ? `autour de ${a} €` : `entre ${a} et ${b} €`}, prix du milieu ${Math.round(v.mediane)} €.${r.n >= MIN_SEMBLABLES ? ' ICE part d\'un prix entre les deux.' : ''}`;
}
const e = x => `${Math.round(x)} €`;
export function phrase(r = {}) {
  if (!(r.n >= MIN_SEMBLABLES)) return r.raison || '';
  const a = Math.round(r.q1), b = Math.round(r.q3);
  return `${r.n} annonces semblables sur Vinted${r.memeEtat ? ' (même état)' : r.proche === 'occasion' ? ' (d\'occasion)' : r.proche === 'neuf' ? ' (neuves)' : ''} : ${a === b ? `autour de ${e(a)}` : `entre ${a} et ${b} €`}, prix du milieu ${e(r.mediane)}. Ce sont des prix affichés, pas des prix de vente.`;
}

// tes propres prix passent avant : prix habituels retenus, règles ou consignes qui donnent un prix pour ce genre d'article
export function prixPersonnel(f = {}, st = {}, lotQ = {}) {
  const q = requete(f); if (!q.ok) return '';
  const syn = (TYPES[q.type] || []).concat(norm(q.type));
  for (const p of st.prixAppris || []) { const c = norm(p?.cle); if (c && dans(c, q.marque) && syn.some(s => dans(c, s))) return `tes prix habituels (${p.cle} ≈ ${p.prix} €)`; }
  const avecPrix = t => /\d\s*(€|euros?\b)/i.test(t || '');
  for (const r of st.regles || []) { const c = norm(r); if (avecPrix(r) && (dans(c, q.marque) || syn.some(s => dans(c, s)))) return 'ta règle « ' + String(r).slice(0, 60) + ' »'; }
  if (avecPrix(lotQ.prompt)) return 'ta consigne pour ce lot';
  if (avecPrix(st.promptTous)) return 'ta consigne pour tous tes lots';
  return '';
}

// applique le prix du marché à une rédaction de l'IA (data) : le prix du milieu des annonces semblables, +/- le % du lot ;
// le plancher garde le même écart, jamais sous le coût d'achat, jamais au-dessus du prix ; l'estimation de l'IA reste dans prix_ia
export function appliquerMarche(data, r, { plancherMin = 0, prixPct = 0, perso = '' } = {}) {
  const depart = r ? prixDeDepart(r) : 0; // v8.9.8 : tient compte des prix vraiment vendus quand ICE les connaît
  if (!(depart > 0)) return { applique: false, raison: r?.raison || 'Vinted pas lu' };
  if (perso) return { applique: false, raison: perso + ' passe avant' };
  const ia = Math.round(Number(data.prix_conseille) || 0), pl = Math.round(Number(data.prix_plancher) || 0);
  const p = Math.max(1, Math.ceil(plancherMin || 0), Math.round(depart * (1 + (Number(prixPct) || 0) / 100)));
  data.prix_ia = ia; data.plancher_ia = pl; data.justification_ia = data.justification_prix || '';
  data.prix_conseille = p;
  data.prix_plancher = Math.min(p, Math.max(Math.ceil(plancherMin || 0), ia > 0 && pl > 0 ? Math.round(pl * p / ia) : Math.round(p * 0.8)));
  data.justification_prix = r.phrase || phrase(r);
  return { applique: true, prix: p, ia };
}
