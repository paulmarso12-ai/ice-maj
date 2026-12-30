// ICE v8.6 – Leboncoin : la même fiche publiée aussi sur Leboncoin, puis retirée après une vente.
// Version du dossier seulement (jamais dans celle du Chrome Web Store). Rien n'est déposé ni supprimé sans le clic de la personne :
// ICE remplit le formulaire dans son propre onglet et s'arrête avant le bouton final (voir content/leboncoin.js).
// Ici : des fonctions sans chrome.*, partagées par l'arrière-plan, la base (lib/db.js) et le pont du site.
//
// Sur la fiche : item.ailleurs.leboncoin = { etat, url, ts, erreur }
//   a-publier : demandée, en attente dans la file d'ICE · en-cours : ICE remplit le formulaire, la personne vérifie et publie
//   publiee : déposée sur Leboncoin (url si Leboncoin l'a donnée) · a-retirer : vendue sur Vinted, à supprimer de Leboncoin (sur clic)
//   retiree : supprimée de Leboncoin · erreur : voir « erreur »

export const LBC_HOTE = 'https://www.leboncoin.fr/*';
export const LBC_DEPOT = 'https://www.leboncoin.fr/deposer-une-annonce';
export const LBC_MES_ANNONCES = 'https://www.leboncoin.fr/compte/part/mes-annonces';
export const ETATS_LBC = ['a-publier', 'en-cours', 'publiee', 'a-retirer', 'retiree', 'vendue', 'erreur']; // vendue : vendue SUR Leboncoin, l'annonce n'est pas touchée
export const DEPOSEE = new Set(['publiee']);
export const MAX_PHOTOS_LBC = 20; // annonces « Mode » : jusqu'à 20 photos sans frais

const propre = s => String(s ?? '').replace(/\s+/g, ' ').trim();
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Adresse d'une annonce Leboncoin, gardée seulement si c'est bien une annonce de www.leboncoin.fr (/ad/<rubrique>/<n°> ou ancien /<rubrique>/<n°>.htm)
export function urlAnnonce(u) {
  try {
    const x = new URL(String(u || ''), 'https://www.leboncoin.fr/');
    if (x.protocol !== 'https:' || x.hostname !== 'www.leboncoin.fr') return '';
    return /^\/(?:ad\/[a-z0-9_-]+\/\d{6,14}|[a-z0-9_-]+\/\d{6,14}\.htm)\/?$/i.test(x.pathname) ? 'https://www.leboncoin.fr' + x.pathname.replace(/\/$/, '') : '';
  } catch { return ''; }
}

// Vente sur Vinted (ou annonce Vinted disparue), quel que soit le chemin : une annonce déposée sur Leboncoin passe « à retirer »
// (rien n'est supprimé sans clic) ; une annonce pas encore déposée sort simplement de la file. Renvoie true si la fiche a changé.
export function apresVente(it, now = Date.now()) {
  const l = it?.ailleurs?.leboncoin;
  if (!l || typeof l !== 'object') return false;
  // vendue sur Leboncoin même : son annonce suit la transaction de Leboncoin, ICE n'y touche pas
  if (it.venduSur === 'leboncoin' && (DEPOSEE.has(l.etat) || l.etat === 'a-retirer')) { it.ailleurs = { ...it.ailleurs, leboncoin: { ...l, etat: 'vendue', avant: l.etat, ts: Math.max(now, Number(l.ts || 0) + 1), erreur: '' } }; return true; }
  if (DEPOSEE.has(l.etat)) { it.ailleurs = { ...it.ailleurs, leboncoin: { ...l, etat: 'a-retirer', avant: l.etat, ts: Math.max(now, Number(l.ts || 0) + 1), erreur: '' } }; return true; }
  if (l.etat === 'a-publier' || l.etat === 'en-cours' || (l.etat === 'erreur' && !l.url)) {
    const a = { ...it.ailleurs }; delete a.leboncoin;
    if (Object.keys(a).length) it.ailleurs = a; else delete it.ailleurs;
    return true;
  }
  return false;
}

// Vente annulée avant le retrait : l'annonce Leboncoin, toujours en ligne, redevient « publiee ». Déjà retirée : rien n'est remis en ligne.
export function apresAnnulation(it, now = Date.now()) {
  const l = it?.ailleurs?.leboncoin;
  if (!l || !['a-retirer', 'vendue'].includes(l.etat)) return false;
  const { avant, ...r } = l;
  it.ailleurs = { ...it.ailleurs, leboncoin: { ...r, etat: 'publiee', ts: Math.max(now, Number(l.ts || 0) + 1) } };
  return true;
}

// Le site enregistre parfois une fiche lue avant un changement fait par ICE : pour chaque site, l'état le plus récent (ts) gagne,
// et une fiche enregistrée sans « ailleurs » garde celui de la base.
export function fusionAilleurs(cur, neuf) {
  const a = cur && typeof cur === 'object' ? { ...cur } : {};
  if (neuf && typeof neuf === 'object') for (const [k, v] of Object.entries(neuf)) {
    if (!v || typeof v !== 'object') continue;
    if (!a[k] || Number(v.ts || 0) > Number(a[k].ts || 0)) a[k] = v;
  }
  return Object.keys(a).length ? a : undefined;
}

// Rubrique Leboncoin d'après la catégorie Vinted (« Hommes > Vêtements > Jeans > Jeans slim ») : rubrique, univers, types possibles
export function categorieLbc(f = {}) {
  const parts = String(f.categorie || '').split(/\s*[>›]\s*/).map(propre).filter(Boolean);
  const c = norm(parts.join(' ')), r = norm(parts[0] || ''), g = norm(f.genre);
  const univers = /^(femmes?|filles?)\b/.test(r) || (!r && /femme/.test(g)) ? 'Femme'
    : /^hommes?\b/.test(r) || (!r && /homme/.test(g)) ? 'Homme'
    : /^(enfants?|bebes?|garcons?)\b/.test(r) || (!r && /enfant|fille|garcon/.test(g)) ? 'Enfant' : '';
  let rubrique = 'Vêtements';
  const bebe = univers === 'Enfant' && /\b(\d+ )?mois\b|\bnaissance\b|\bprematures?\b|^[0-2] ans?\b/.test(norm(f.taille_fr || f.taille)); // Leboncoin range à part les vêtements avant 3 ans
  if (/\b(bijoux|montres?|colliers?|bracelets?|bagues?|boucles d oreilles|pendentifs?)\b/.test(c)) rubrique = 'Montres & Bijoux';
  else if (/\b(chaussures?|baskets?|bottes?|bottines?|sandales?|escarpins?|mocassins?|sneakers?|tongs?|derbies|chaussons?)\b/.test(c)) rubrique = 'Chaussures';
  else if (/\b(sacs?|bagagerie|valises?|portefeuilles?|ceintures?|echarpes?|foulards?|chapeaux?|casquettes?|bonnets?|gants?|lunettes?|accessoires?)\b/.test(c)) rubrique = 'Accessoires & Bagagerie';
  const types = parts.length > 2 ? [parts[parts.length - 1], parts[parts.length - 2]].filter((x, i, a) => x && a.indexOf(x) === i && !/^(vetements?|chaussures?|accessoires?|autres?)$/i.test(norm(x))) : [];
  const t = typeLbc(rubrique, parts, f.titre);
  if (t) types.splice(0, types.length, t, ...types.filter(x => x !== t));
  if (bebe && rubrique === 'Vêtements') return { rubriques: ['Vêtements bébé', 'Famille'], univers, types };
  return { rubriques: [rubrique, 'Mode'], univers, types };
}

// Libellés exacts des listes de Leboncoin, relevés sur leboncoin.fr le 29/12/2026 (filtres de recherche des rubriques Mode).
// Du plus précis au plus général : la première règle qui correspond gagne ; d'abord la catégorie Vinted, puis le titre.
const TYPES_LBC = {
  'Vêtements': [
    [/\b(maillots? de bain|bikinis?|paréos?|pareos?|plage)\b/, 'Maillots de bain & vêtements de plage'],
    [/\b(mariage|mariee)\b/, 'Mariage'], [/\b(deguisements?|costumes? et tenues particulieres)\b/, 'Déguisement'],
    [/\b(pyjamas?|chemises? de nuit|nuit|chaussettes?|calecons?|boxers?|slips?|sous vetements?|peignoirs?|robes? de chambre)\b/, 'Sous-vêtements & vêtements de nuit'],
    [/\b(lingerie|soutiens? gorge|culottes?|collants?|nuisettes?)\b/, 'Lingerie'],
    [/\b(shorts?|bermudas?|pantacourts?)\b/, 'Shorts / Pantacourts / Bermudas'],
    [/\b(robes?|jupes?)\b/, 'Robes / jupes'],
    [/\b(costumes?|tailleurs?|blazers?)\b/, 'Costumes / Tailleurs'],
    [/\b(manteaux?|vestes?|blousons?|parkas?|doudounes?|trenchs?|impermeables?|cabans?|capes?)\b/, 'Manteaux & Vestes'],
    [/\b(pulls?|gilets?|cardigans?|sweats?|sweatshirts?|hoodies?|mailles?|cols? roules?)\b/, 'Pulls / Gilets / Mailles'],
    [/\b(chemises?|chemisiers?|blouses?)\b/, 'Chemises / Chemisiers'],
    [/\b(jeans?)\b/, 'Jeans'],
    [/\b(pantalons?|chinos?|leggings?|joggings?|salopettes?|combinaisons?|cargos?)\b/, 'Pantalons'],
    [/\b(hauts?|t shirts?|tee shirts?|tops?|polos?|debardeurs?|tuniques?|maillots?|bodys?)\b/, 'Hauts / T-Shirts / Polos'],
    [/\b(sports?|danse)\b/, 'Sports / Danse'],
  ],
  'Chaussures': [
    [/\b(baskets?|sneakers?|tennis)\b/, 'Baskets & Sneakers'], [/\b(randonnees?|trek\w*)\b/, 'Chaussures de randonnées'],
    [/\b(bottines?|low ?boots?|boots)\b/, 'Bottines & lowboots'], [/\b(bottes?)\b/, 'Bottes'], [/\b(escarpins?|talons?)\b/, 'Escarpins'],
    [/\b(sandales?|nu pieds|tongs?|mules?|claquettes?|espadrilles?)\b/, 'Sandales & Nu-pieds'], [/\b(chaussons?|pantoufles?)\b/, 'Chaussons & Pantoufles'],
    [/\b(ballerines?|babies)\b/, 'Ballerines'], [/\b(mocassins?|bateau)\b/, 'Mocassins'], [/\b(derbies|derby|richelieus?|lacets?|chaussures? habillees?)\b/, 'Chaussures à lacets'],
    [/\b(scratch)\b/, 'Chaussures à scratch'], [/\b(aquatiques?)\b/, 'Chaussures aquatiques'],
  ],
  'Accessoires & Bagagerie': [
    [/\b(cheveux|barrettes?|serre tete)\b/, 'Accessoire pour cheveux'], [/\b(casquettes?)\b/, 'Casquette'], [/\b(bonnets?|bobs?|berets?)\b/, 'Bonnet, bob, béret'],
    [/\b(chapeaux?)\b/, 'Chapeau'], [/\b(ceintures?)\b/, 'Ceinture'], [/\b(bretelles?)\b/, 'Bretelles'], [/\b(chales?|etoles?)\b/, 'Châle et étole'],
    [/\b(cravates?|noeuds? papillons?)\b/, 'Cravate & noeud papillon'], [/\b(echarpes?|foulards?)\b/, 'Echarpe & foulard'], [/\b(gants?|mitaines?|moufles?)\b/, 'Gants, mitaines & moufles'],
    [/\b(lunettes?)\b/, 'Lunettes'], [/\b(porte cartes?)\b/, 'Porte-cartes'], [/\b(porte cles?)\b/, 'Porte-clés'], [/\b(portefeuilles?|porte monnaie)\b/, 'Porte-monnaie & portefeuille'],
    [/\b(sacs? a dos)\b/, 'Sac à dos'], [/\b(bandoulieres?)\b/, 'Sac en bandoulière'], [/\b(tote bags?|cabas)\b/, 'Tote bag'], [/\b(sacs? de voyage)\b/, 'Sac de voyage'],
    [/\b(sacoches?|sacs? banane|bananes?)\b/, 'Sacoche'], [/\b(mallettes?)\b/, 'Mallette'], [/\b(cartables?)\b/, 'Cartable'], [/\b(trousses?)\b/, 'Trousse'],
    [/\b(sacs? a main|pochettes?)\b/, 'Sac à main'],
  ],
};
export function typeLbc(rubrique, parts = [], titre = '') {
  const regles = TYPES_LBC[rubrique]; if (!regles) return '';
  // de la plus précise (« Jeans slim ») à la plus large (« Vêtements »), sans la première (Hommes, Femmes…), puis le titre
  for (const texte of [...parts.slice(1).reverse(), titre]) {
    const n = norm(texte); if (!n || /^(vetements?|accessoires?|chaussures?)$/.test(n)) continue;
    for (const [re, v] of regles) if (re.test(n)) return v;
  }
  return '';
}

// Couleurs : la liste de Leboncoin est plus courte que celle de Vinted (« Rouge / Bordeaux », « Marine / Turquoise »…)
const COULEURS_LBC = [
  [/\b(multicolore|bariole)\b/, 'Multicolore'], [/\b(imprime|leopard|fleuri|motifs?)\b/, 'Imprimé'], [/\b(argent\w*|acier)\b/, 'Argenté / Acier'],
  [/\b(dor[ée]\w*|bronze|cuivre)\b/, 'Doré / Bronze / Cuivre'], [/\b(marine|turquoise)\b/, 'Marine / Turquoise'], [/\b(creme|ecru|blanc casse|ivoire)\b/, 'Crème / Blanc cassé / Écru'],
  [/\b(beige|camel|sable)\b/, 'Beige / Camel'], [/\b(bordeaux|rouge)\b/, 'Rouge / Bordeaux'], [/\b(corail|orange|abricot)\b/, 'Orange / Corail'],
  [/\b(moutarde|jaune)\b/, 'Jaune / Moutarde'], [/\b(lilas?|lavande)\b/, 'Lavande / Lilas'], [/\b(violet|mauve|prune)\b/, 'Violet / Mauve'], [/\b(rose|fuchsia)\b/, 'Rose / Fuchsia'],
  [/\b(kaki)\b/, 'Kaki'], [/\b(menthe|vert)\b/, 'Vert'], [/\b(gris|anthracite)\b/, 'Gris / Anthracite'], [/\b(marron|chocolat|cognac)\b/, 'Marron'],
  [/\b(bleu|ciel)\b/, 'Bleu / Ciel'], [/\b(noir)\b/, 'Noir'], [/\b(blanc)\b/, 'Blanc'],
];
export function couleursLbc(c) {
  const vues = String(c || '').split(/[,/]| et /).map(propre).filter(Boolean), out = [];
  for (const v of vues) { const n = norm(v), l = (COULEURS_LBC.find(([re]) => re.test(n)) || [])[1]; for (const x of [l, v]) if (x && !out.includes(x)) out.push(x); }
  return out;
}

// État Vinted → libellés possibles chez Leboncoin, du plus proche au moins proche (le formulaire choisit celui qui existe)
export function etatsLbc(e) {
  const n = norm(e);
  if (!n) return [];
  if (/neuf avec/.test(n)) return ['Neuf avec étiquette', 'État neuf', 'Neuf'];
  if (/neuf sans|comme neuf/.test(n)) return ['Neuf sans étiquette', 'État neuf', 'Comme neuf', 'Neuf'];
  if (/tres bon/.test(n)) return ['Très bon état'];
  if (/\bbon\b/.test(n)) return ['Bon état'];
  if (/satisf|correct|usage/.test(n)) return ['État satisfaisant', 'Satisfaisant', 'État correct'];
  return [propre(e)];
}

// Tailles : Leboncoin a une seule liste par univers (relevée le 29/12/2026). Femme : « 38 - M ». Homme : lettres seulement, même pour un
// jean. Enfant : « 8 ans / 128 cm ». Les libellés exacts d'abord, puis ce qui est écrit sur la fiche.
const FEMME = { 30: 'XXXS', 32: 'XXS', 34: 'XS', 36: 'S', 38: 'M', 40: 'L', 42: 'XL', 44: 'XXL', 46: 'XXXL', 48: '4XL', 50: '5XL', 52: '6XL', 54: '7XL', 56: '8XL et plus' };
const lettre = t => { // « 2XL » → XXL, « 3XL » → XXXL
  const m = String(t).toUpperCase().match(/(?:^|[^A-Z0-9])(XXXL|XXL|XL|XXXS|XXS|XS|[SML]|[2-9]XL)(?![A-Z0-9])/); if (!m) return '';
  const l = { '2XL': 'XXL', '3XL': 'XXXL', '8XL': '8XL et plus', '9XL': '8XL et plus' }; return l[m[1]] || m[1];
};
// tour de taille (pantalons) ou de poitrine (hauts) en cm → lettre, bornes de la norme européenne EN 13402-3
const parMesure = (cm, bornes) => ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'][bornes.findIndex(b => cm < b)] || '';
const TAILLE_CM = [70, 78, 86, 94, 102, 113, 124], POITRINE_CM = [86, 94, 102, 110, 118, 129, 141];
export function tailleConvertie(t, { univers = '', rubrique = '', type = '' } = {}) {
  const s = propre(t); if (!s || rubrique === 'Chaussures') return '';
  if (/\btaille unique\b|^tu$|\bunique\b/i.test(s)) return univers === 'Enfant' ? '' : 'Taille unique';
  const l = lettre(s), w = Number((s.match(/\bW\s?(\d{2})\b/i) || [])[1]) || 0;
  const fr = Number((s.match(/\bFR\s?(\d{2})\b/i) || s.match(/(?:^|[\s|/(])(\d{2})(?=$|[\s|/)])/) || [])[1]) || 0;
  if (univers === 'Enfant') {
    const cm = Number((s.match(/(\d{2,3})\s*cm/i) || [])[1]) || 0; let a = Number((s.match(/(\d{1,2})(?:\s*[-/]\s*\d{1,2})?\s*ans?\b/i) || [])[1]) || 0;
    if (!a && cm >= 98) a = Math.round((cm - 80) / 6);
    if (a === 17) a = 16;
    return a >= 3 && a <= 16 ? `${a} ans / ${80 + a * 6} cm` : a >= 18 ? '18 ans / 182 cm +' : '';
  }
  if (univers === 'Femme') {
    let n = !w && FEMME[fr] ? fr : 0;
    if (!n && l) n = Number(Object.keys(FEMME).find(k => FEMME[k] === l)) || 0;
    if (!n && w >= 23 && w <= 40) n = 2 * Math.round((w + 10) / 2); // W28 ≈ 38
    return FEMME[n] ? `${n} - ${FEMME[n]}` : '';
  }
  if (univers === 'Homme') {
    if (l) return l;
    const bas = /Jeans|Pantalons|Shorts/.test(type);
    if (w >= 24 && w <= 48) return parMesure(w * 2.54, TAILLE_CM);
    if (fr && bas && fr >= 32 && fr <= 62) return parMesure(fr * 2, TAILLE_CM);
    if (fr && !bas && /Manteaux|Costumes/.test(type) && fr >= 42 && fr <= 70) return parMesure(fr * 2, POITRINE_CM);
  }
  return '';
}
export function taillesLbc(t, ctx) {
  const s = propre(t); if (!s) return [];
  const parts = s.split(/\s*[|/,]\s*/).map(propre).filter(Boolean);
  const nombres = [...s.matchAll(/\d+(?:[.,]\d+)?/g)].map(m => m[0]);
  const fr = parts.filter(p => /\bfr\b/i.test(p)).map(p => p.replace(/\bfr\b\s*/i, ''));
  return [s, ...parts, ctx ? tailleConvertie(s, ctx) : '', ...fr, ...nombres.reverse()].filter((x, i, a) => x && a.indexOf(x) === i);
}

// Mots-clés (#jean #levis…) : inutiles sur Leboncoin, ils sortent de la description
export function nettoyerDescription(d) {
  return String(d || '').replace(/\r/g, '').split('\n')
    .filter(l => !/^\s*(#[\p{L}\p{N}_-]+[\s,]*)+$/u.test(l))
    .map(l => /\bvinted\b/i.test(l) ? l.split(/(?<=[.!?])\s+/).filter(p => !/\bvinted\b/i.test(p)).join(' ') : l) // pas de renvoi vers un autre site
    .join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Ce que le formulaire de Leboncoin reçoit (sans les photos, ajoutées par l'arrière-plan)
export function ficheLbc(it) {
  const f = it?.fields || {};
  const prixTxt = it?.prixAffiche ?? f.prix_conseille ?? '';
  const prix = Math.round(Number(String(prixTxt).replace(',', '.')) || 0);
  const cat = categorieLbc(f), taille = propre(f.taille_fr || f.taille), tailles = taillesLbc(taille, { univers: cat.univers, rubrique: cat.rubriques[0], type: cat.types[0] });
  let description = nettoyerDescription(f.description);
  // jean W32 rangé en « M » chez Leboncoin : la vraie taille reste écrite dans l'annonce
  const etiquette = propre(f.taille) || taille, contient = norm(description + ' ' + (f.titre || ''));
  const approx = !!taille && cat.univers === 'Homme' && !lettre(taille) && !!tailleConvertie(taille, { univers: 'Homme', rubrique: cat.rubriques[0], type: cat.types[0] }) && !/unique/i.test(taille);
  if (approx && !norm(etiquette).split(' ').filter(x => /\d/.test(x)).some(x => contient.split(' ').includes(x))) description = (description + `\n\nTaille sur l'étiquette : ${etiquette}`).trim();
  return {
    id: String(it?.id ?? ''),
    titre: propre(f.titre),
    description,
    prix: prix > 0 ? prix : 0,
    marque: /sans marque/i.test(f.marque || '') ? '' : propre(f.marque),
    tailles, tailleApprox: approx ? taille : '',
    couleurs: couleursLbc(f.couleurs),
    etats: etatsLbc(f.etat),
    matiere: propre(String(f.matiere || '').replace(/\b\d+\s*%\s*/g, '').split(/[,/]/)[0]),
    ...cat,
  };
}
