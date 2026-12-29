// ICE – eBay : la même fiche publiée aussi sur eBay.fr. Version du dossier seulement (jamais dans celle du Chrome Web Store).
// ICE ouvre le lien de mise en vente d'eBay (titre, catégorie, état déjà dans l'adresse), complète la page, et s'arrête avant
// « Mettre en vente gratuitement » : c'est la personne qui publie (voir content/ebay.js). Ici : des fonctions sans chrome.*.
// Sur la fiche : item.ailleurs.ebay = { etat, url, ts, erreur } ; mêmes états que Leboncoin (a-publier, en-cours, publiee, a-retirer, retiree).
import { norm, nettoyerDescription } from './leboncoin.js';

export const EBAY_HOTE = 'https://www.ebay.fr/*';
export const EBAY_VENTES = 'https://www.ebay.fr/mys/sold';
export const EBAY_EN_COURS = 'https://www.ebay.fr/mys/active';
export const EBAY_CHOIX = 'https://www.ebay.fr/sl/prelist/suggest?sr=wnstart';
export const MAX_PHOTOS_EBAY = 24, TITRE_MAX = 80;
const propre = s => String(s ?? '').replace(/\s+/g, ' ').trim();

// Annonce eBay : /itm/<n°> ou /itm/<titre>/<n°>, sur www.ebay.fr seulement
export function urlEbay(u) {
  try {
    const x = new URL(String(u || ''), 'https://www.ebay.fr/'); if (x.protocol !== 'https:' || x.hostname !== 'www.ebay.fr') return '';
    const m = x.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,15})\/?$/); return m ? 'https://www.ebay.fr/itm/' + m[1] : '';
  } catch { return ''; }
}
export const refEbay = u => (urlEbay(u).match(/(\d+)$/) || [])[1] || '';

// Rubriques d'eBay.fr relevées le 29/12/2026 (celles qu'eBay propose lui-même pour ces mots). La première règle qui correspond gagne ;
// d'abord la catégorie Vinted, du plus précis au plus large, puis le titre. 0 : pas de rubrique sûre, la personne la choisit sur eBay.
const F = {
  vetement: [
    [/\b(maillots? de bain|bikinis?)\b/, 63867, 'Maillot de bain'], [/\b(pyjamas?|chemises? de nuit)\b/, 63855, 'Pyjama'], [/\b(soutiens? gorge)\b/, 63853, 'Soutien-gorge'],
    [/\b(survetements?|ensembles?|lingerie|culottes?|collants?|chaussettes?|deguisements?)\b/, 0], [/\b(leggings?)\b/, 260954, 'Legging'],
    [/\b(shorts?|bermudas?)\b/, 11555, 'Short'], [/\b(jupes?)\b/, 63864, 'Jupe'], [/\b(combinaisons?|salopettes?|combishorts?)\b/, 3009, 'Combinaison'], [/\b(robes?)\b/, 63861, 'Robe'],
    [/\b(sweats?|sweatshirts?|hoodies?)\b/, 155226, 'Sweat à capuche'], [/\b(pulls?|gilets?|cardigans?|mailles?|cols? roules?)\b/, 63866, 'Pull'],
    [/\b(manteaux?|vestes?|blousons?|parkas?|doudounes?|trenchs?|blazers?|cabans?|impermeables?)\b/, 63862, 'Veste'], [/\b(jeans?)\b/, 11554, 'Jean'],
    [/\b(pantalons?|chinos?|joggings?|cargos?)\b/, 63863, 'Pantalon'], [/\b(chemisiers?|chemises?|blouses?|tuniques?|hauts?|tops?|t shirts?|tee shirts?|debardeurs?)\b/, 53159, 'Haut'],
  ],
  chaussure: [
    [/\b(baskets?|sneakers?)\b/, 95672, 'Baskets'], [/\b(bottines?|bottes?|boots?)\b/, 53557, 'Bottine'], [/\b(sandales?|nu pieds|tongs?)\b/, 62107, 'Sandale'],
    [/\b(escarpins?|talons?)\b/, 55793, 'Escarpin'], [/\b(ballerines?|mocassins?)\b/, 45333, 'Ballerine'],
  ],
  accessoire: [
    [/\b(lunettes?)\b/, 45246, 'Lunettes de soleil'], [/\b(ceintures?)\b/, 3003, 'Ceinture'], [/\b(echarpes?|foulards?|chales?|etoles?)\b/, 45238, 'Écharpe'], [/\b(bonnets?|casquettes?|chapeaux?|bobs?|berets?)\b/, 45230, 'Chapeau'],
    [/\b(gants?|mitaines?|moufles?)\b/, 105559, 'Gants'], [/\b(portefeuilles?|porte monnaie)\b/, 45258, 'Portefeuille'], [/\b(sacs? a dos|valises?|sacs? de voyage)\b/, 0], [/\b(sacs?|pochettes?|cabas|tote bags?)\b/, 169291, 'Sac'],
  ],
};
const H = {
  vetement: [
    [/\b(maillots? de bain)\b/, 15690, 'Short de bain'], [/\b(pyjamas?)\b/, 11510, 'Ensemble de pyjama'], [/\b(survetements?)\b/, 185708, 'Survêtement'], [/\b(costumes?)\b/, 3001, 'Costume'],
    [/\b(polos?|maillots?|calecons?|boxers?|slips?|chaussettes?|sous vetements?|deguisements?|salopettes?)\b/, 0], [/\b(shorts?|bermudas?)\b/, 15689, 'Short'],
    [/\b(sweats?|sweatshirts?|hoodies?)\b/, 155183, 'Sweatshirt'], [/\b(pulls?|cardigans?|mailles?|cols? roules?)\b/, 11484, 'Pull'],
    [/\b(manteaux?|vestes?|blousons?|parkas?|doudounes?|trenchs?|blazers?|cabans?|gilets?|impermeables?|coupe vent)\b/, 57988, 'Veste'], [/\b(jeans?)\b/, 11483, 'Jean'],
    [/\b(pantalons?|chinos?|joggings?|cargos?)\b/, 57989, 'Pantalons'], [/\b(t shirts?|tee shirts?|debardeurs?)\b/, 15687, 'T-shirt'], [/\b(chemises?)\b/, 57990, 'Chemise'],
  ],
  chaussure: [
    [/\b(baskets?|sneakers?)\b/, 15709, 'Baskets'], [/\b(bottines?|bottes?|boots?)\b/, 11498, 'Botte'], [/\b(sandales?|tongs?|claquettes?)\b/, 11504, 'Sandale'],
    [/\b(derbies|derby|richelieus?|chaussures? (habillees?|de ville))\b/, 53120, 'Chaussures de ville'], [/\b(mocassins?|bateau)\b/, 24087, 'Mocassin'],
  ],
  accessoire: [
    [/\b(lunettes?)\b/, 79720, 'Lunettes de soleil'], [/\b(ceintures?)\b/, 2993, 'Ceinture'], [/\b(echarpes?|foulards?)\b/, 52382, 'Écharpe'], [/\b(bonnets?|casquettes?|chapeaux?|bobs?|berets?)\b/, 52365, 'Chapeau'],
    [/\b(gants?)\b/, 2994, 'Gants'], [/\b(cravates?)\b/, 15662, 'Cravate'], [/\b(portefeuilles?)\b/, 2996, 'Portefeuille'], [/\b(sacs?|sacoches?)\b/, 52357, 'Sac'],
  ],
};
const FILLE = [[/\b(maillots? de bain)\b/, 51567, 'Maillot de bain'], [/\b(pyjamas?)\b/, 99735, 'Pyjama'], [/\b(jupes?)\b/, 51583, 'Jupe'], [/\b(robes?)\b/, 51581, 'Robe'], [/\b(sweats?|sweatshirts?|hoodies?)\b/, 152554, 'Sweat'], [/\b(pulls?|gilets?|cardigans?)\b/, 51582, 'Pull'], [/\b(manteaux?|vestes?|blousons?|parkas?|doudounes?)\b/, 51580, 'Manteau'], [/\b(jeans?)\b/, 77411, 'Jean'], [/\b(pantalons?|leggings?)\b/, 51568, 'Pantalon'], [/\b(t shirts?|tops?|hauts?)\b/, 260965, 'T-shirt'], [/\b(baskets?|chaussures?)\b/, 57974, 'Baskets']];
const GARCON = [[/\b(sweats?|sweatshirts?|hoodies?)\b/, 57916, 'Sweat'], [/\b(pulls?|gilets?|cardigans?)\b/, 51946, 'Pull'], [/\b(manteaux?|vestes?|blousons?|parkas?|doudounes?)\b/, 51933, 'Manteau'], [/\b(chemises?)\b/, 260966, 'Chemise']];

export function categorieEbay(f = {}) {
  const parts = String(f.categorie || '').split(/\s*[>›]\s*/).map(propre).filter(Boolean), r = norm(parts[0]), g = norm(f.genre), tout = norm(parts.join(' ') + ' ' + g);
  const univers = /\bfemmes?\b/.test(r) || (!r && /femme/.test(g)) ? 'Femme' : /\bhommes?\b/.test(r) || (!r && /\bhomme/.test(g)) ? 'Homme'
    : /\b(enfants?|bebes?|filles?|garcons?)\b/.test(r) || (!r && /enfant|fille|garcon|bebe/.test(g)) ? (/\bfilles?\b/.test(tout) ? 'Fille' : /\bgarcons?\b/.test(tout) ? 'Garçon' : 'Enfant') : '';
  const genre = /\bchaussures?\b/.test(tout) ? 'chaussure' : /\b(accessoires?|sacs?|bijoux|montres?)\b/.test(norm(parts.slice(1, 2).join(' '))) || (!parts.length && F.accessoire.some(([re]) => re.test(norm(f.titre)))) ? 'accessoire' : 'vetement';
  const mois = /\b\d+ mois\b|\bnaissance\b|\bbebe/.test(norm(`${f.taille_fr || ''} ${f.taille || ''} ${parts.join(' ')}`));
  const regles = univers === 'Femme' ? F[genre] : univers === 'Homme' ? H[genre] : mois ? [] : univers === 'Fille' ? FILLE : univers === 'Garçon' ? GARCON : [];
  // le nom du rayon (« Pulls & gilets », « Sweats et sweats à capuche ») ne sert qu'après la catégorie précise et le titre
  for (const t of [parts.length > 2 ? parts[parts.length - 1] : '', f.titre, ...parts.slice(1, -1).reverse(), parts.length === 2 ? parts[1] : '']) {
    const n = norm(t); if (!n || /^(vetements?|accessoires?|chaussures?|autres?)$/.test(n)) continue;
    const x = regles.find(([re]) => re.test(n)); if (x) return { id: x[1], type: x[2] || '', univers, genre };
  }
  return { id: 0, type: '', univers, genre };
}

// État : eBay dit « Occasion - Parfait état » pour « comme neuf, très peu porté ». « Très bon » et « bon » de Vinted vont tous deux
// dans « Très bon état » d'eBay (« légers signes d'usure »), sans jamais promettre mieux ; « satisfaisant » va dans « Bon état » (« défauts visibles »).
export function etatEbay(e) {
  const n = norm(e);
  if (/neuf avec/.test(n)) return { id: 1000, nom: 'Neuf avec étiquettes' }; if (/neuf sans|comme neuf/.test(n)) return { id: 1500, nom: 'Neuf sans étiquettes' };
  if (/\bbon\b/.test(n)) return { id: 3000, nom: 'Occasion - Très bon état' }; if (/satisf|correct/.test(n)) return { id: 3010, nom: 'Occasion - Bon état' };
  return { id: 0, nom: '' };
}

const COULEURS = [[/\b(argent\w*)\b/, 'Argenté'], [/\b(dore\w*)\b/, 'Doré'], [/\b(multicolore|imprime|bariole)\b/, 'Multicouleur'], [/\b(beige|camel|sable|taupe)\b/, 'Beige'], [/\b(creme|ecru|ivoire|blanc casse)\b/, 'Ivoire'], [/\b(blanc)\b/, 'Blanc'], [/\b(bleu|marine|turquoise|ciel)\b/, 'Bleu'], [/\b(gris|anthracite)\b/, 'Gris'], [/\b(jaune|moutarde)\b/, 'Jaune'], [/\b(marron|chocolat|cognac)\b/, 'Marron'], [/\b(noir)\b/, 'Noir'], [/\b(orange|corail|abricot)\b/, 'Orange'], [/\b(rose|fuchsia)\b/, 'Rose'], [/\b(rouge|bordeaux)\b/, 'Rouge'], [/\b(vert|kaki|menthe)\b/, 'Vert'], [/\b(violet|mauve|prune|lilas|lavande)\b/, 'Violet']];
export const couleursEbay = c => String(c || '').split(/[,/]| et /).map(x => (COULEURS.find(([re]) => re.test(norm(x))) || [])[1]).filter((x, i, a) => x && a.indexOf(x) === i);

// Tailles : listes fermées d'eBay (« 2XL », « 42 », « US 32 » pour un jean W32, « Taille unique »)
export function taillesEbay(t, genre = 'vetement') {
  const s = propre(t); if (!s) return [];
  if (/\bunique\b|^tu$/i.test(s)) return ['Taille unique'];
  const out = [], add = x => { if (x && !out.includes(x)) out.push(x); };
  if (genre === 'chaussure') { const p = (s.match(/\b(\d{2}(?:[.,]5)?)\b/) || [])[1]; if (p) { const v = p.replace(',', '.'); [v, 'EU ' + v, v.replace('.', ','), 'EU ' + v.replace('.', ',')].forEach(add); } return out; }
  const W = (s.match(/\bW\s?(\d{2})\b/i) || [])[1]; if (W) { add('US ' + W); add('W' + W); }
  const an = s.match(/(\d{1,2})\s*(?:[-/]\s*\d{1,2}\s*)?ans?\b/i); if (an) { add(an[1] + ' ans'); return out; }
  let l = (s.toUpperCase().match(/(?:^|[^A-Z0-9])(\d?X{0,4}[SL]|M)(?![A-Z0-9])/) || [])[1];
  if (l) { l = l.replace(/^(X{2,4})([SL])$/, (_, x, y) => x.length + 'X' + y).replace(/^1X/, 'X'); add(l); }
  const fr = (s.match(/\bFR\s?(\d{2})\b/i) || s.replace(/[WL]\s?\d{2}/gi, ' ').match(/(?:^|[\s|/(])(\d{2})(?=$|[\s|/)])/) || [])[1]; if (fr && !W) { add(fr); add('FR ' + fr); }
  return out;
}

const STYLES = [[/\bskinny|slim\b/, 'Skinny'], [/\b(droite?|straight|501)\b/, 'Straight'], [/\bbootcut\b/, 'Bootcut'], [/\b(flare|evase)\b/, 'Flared'], [/\bcargo\b/, 'Cargo'], [/\bchino\b/, 'Chino'], [/\bjogg\w*\b/, 'Jogger'], [/\b(baggy|large|wide)\b/, 'Wide-Leg'], [/\b(tapered|fusele|mom)\b/, 'Tapered'],
  [/\bdoudoune\b/, 'Doudoune'], [/\bparka\b/, 'Parka'], [/\btrench\b/, 'Trench'], [/\bbombers?\b/, 'Bombers'], [/\bcaban\b/, 'Caban'], [/\bcoupe vent\b/, 'Coupe vent'], [/\bimpermeable\b/, 'Imperméable'], [/\bcasquette\b/, 'Casquette de baseball'], [/\bbonnet\b/, 'Bonnet'], [/\bbob\b/, 'Bob']];

export function couperTitre(t) { const s = propre(t); if (s.length <= TITRE_MAX) return s; const c = s.slice(0, TITRE_MAX + 1), i = c.lastIndexOf(' '); return (i > 50 ? c.slice(0, i) : s.slice(0, TITRE_MAX)).trim(); }

// Ce que la page d'eBay reçoit (sans les photos, ajoutées par l'arrière-plan). details : [nom du champ d'eBay, valeurs possibles, plusieurs ?]
export function ficheEbay(it) {
  const f = it?.fields || {}, cat = categorieEbay(f), etat = etatEbay(f.etat), taille = propre(f.taille_fr || f.taille), brut = propre(`${f.taille || ''} ${f.taille_fr || ''} ${f.titre || ''}`);
  const nombre = x => Number(String(x ?? '').replace(',', '.')) || 0, prix = Math.round(nombre(it?.prixAffiche ?? f.prix_conseille) * 100) / 100, plancher = Math.round(nombre(f.prix_plancher) * 100) / 100;
  const sans = !f.marque || /sans marque/i.test(f.marque), mots = norm(`${f.titre || ''} ${String(f.categorie || '').split('>').pop()}`);
  const W = (brut.match(/\bW\s?(\d{2})\b/i) || [])[1], L = (brut.match(/\bL\s?(\d{2})\b/) || [])[1], levis = /levi/i.test(f.marque || '') && (mots.match(/\b(5\d\d)\b/) || [])[1];
  const matieres = String(f.matiere || '').split(/[,/;+]| et /).map(x => propre(x.replace(/\d+(?:[.,]\d+)?\s*%/g, ''))).filter(x => x && x.length < 40).map(x => x[0].toUpperCase() + x.slice(1).toLowerCase()).slice(0, 4);
  const style = STYLES.filter(([re]) => re.test(mots)).map(x => x[1]);
  const details = [
    ['Marque', sans ? ['- Sans marque/Générique -', 'Sans marque'] : [propre(f.marque)], false, !sans],
    ['Taille|Pointure', taillesEbay(taille, cat.genre), false, false],
    ['Département', { Femme: ['Femme'], Homme: ['Homme'], Fille: ['Fille'], 'Garçon': ['Garçon'] }[cat.univers] || [], false, false],
    ['Type', cat.type ? [cat.type] : [], false, true], ['Style', style, false, false], ['Couleur', couleursEbay(f.couleurs).slice(0, 1), false, false],
    ['Matière', matieres, true, true], ['Tour de taille', cat.genre === 'vetement' && W ? [W + ' in'] : [], false, true], ["Longueur d'entre-jambe", cat.genre === 'vetement' && W && L ? [L + ' in'] : [], false, true],
    ['Modèle', levis ? ["Levi's " + levis] : [], false, false],
  ].map(([nom, valeurs, plusieurs, libre]) => ({ nom, valeurs, plusieurs, libre }));
  return { id: String(it?.id ?? ''), titre: couperTitre(f.titre), titreCoupe: propre(f.titre).length > TITRE_MAX, description: nettoyerDescription(f.description), prix: prix > 0 ? prix : 0, plancher: plancher > 0 && plancher < prix ? plancher : 0, categorie: cat.id, etat, details };
}
export function lienEbay(fiche) {
  if (!fiche.categorie) return EBAY_CHOIX; // rubrique pas sûre : la personne la choisit sur eBay, ICE remplit la suite
  const p = new URLSearchParams({ mode: 'AddItem', title: fiche.titre, categoryId: String(fiche.categorie) }); if (fiche.etat.id) p.set('condition', String(fiche.etat.id));
  return 'https://www.ebay.fr/sl/list?' + p;
}

// « Mon eBay › Commandes » : certaine seulement si le paiement est écrit noir sur blanc. Tout le reste est à regarder par la personne.
export function etatVenteEbay(texte) {
  const n = norm(texte);
  if (/\b(annule\w*|annulation|rembours\w*)\b/.test(n)) return 'annulee';
  if (/\b(en attente (de|du) paiement|paiement en attente|pas (encore )?paye\w*|non paye\w*|impaye\w*|n a pas (encore )?paye)\b/.test(n)) return 'en-cours';
  if (/\b(paye|payee|paiement recu|a expedier|expedier avant|expediez avant|expediee?|livree?|bordereau)\b/.test(n)) return 'certaine';
  return 'en-cours';
}
