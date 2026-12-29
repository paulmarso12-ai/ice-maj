// ICE v7.0 – templates d'annonces, règles apprises (« corrige une fois ») et grilles de tailles.
// Tout est calculé ici, sans IA : un template se réapplique instantanément à tout un lot.

const propre = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const sansAccent = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const lower = s => sansAccent(s).toLowerCase();

// ---------- Jetons ----------
function genreMot(f) {
  const c = lower(f.categorie), g = lower(f.genre);
  if (/^enfants?/.test(c) || /enfant/.test(g)) return /fille/.test(c + ' ' + g) ? 'Fille' : /garcon/.test(c + ' ' + g) ? 'Garçon' : 'Enfant';
  if (/^femmes?/.test(c) || /femme/.test(g)) return 'Femme';
  if (/^hommes?/.test(c) || /homme/.test(g)) return 'Homme';
  return /unisexe/.test(g) ? 'Unisexe' : '';
}
const couleur1 = f => propre(String(f.couleurs || '').split(/[,/]| et /)[0]);
const matiereCourte = m => { const t = propre(m).replace(/\b\d+\s*%\s*/g, '').split(/[,/]/)[0]; return propre(t).replace(/^./, c => c.toUpperCase()); };
// Taille au format Vinted : « W34 L32 (44) » pour un jean, sinon « M » ou « M (38) ».
function tailleTitre(f) {
  const wl = propre(f.taille_wl), fr = propre(f.taille_fr), lt = propre(f.taille_lettres);
  if (wl) { const n = (fr.match(/\b(\d{2})\b/) || [])[1]; return wl + (n ? ` (${n})` : ''); }
  if (lt && fr && lt !== fr) return `${lt} (${fr})`;
  return fr || lt || propre(f.taille);
}
function tailleTexte(f) { const t = tailleLue(f); return t && propre(f.taille_etiquette) ? `${t} (${propre(f.taille_etiquette)} sur l'étiquette)` : t; }
function tailleLue(f) {
  const wl = propre(f.taille_wl), fr = propre(f.taille_fr), lt = propre(f.taille_lettres);
  if (wl) { const n = (fr.match(/\b(\d{2})\b/) || [])[1]; return wl + (n ? `, soit ${n} FR` : ''); }
  if (lt && fr && lt !== fr) return `${lt}, soit ${fr} FR`;
  return fr || lt || propre(f.taille);
}
export function mesuresTexte(f) {
  const l = Array.isArray(f.mesuresListe) ? f.mesuresListe.filter(m => m && m.nom && Number(m.cm)) : [];
  if (l.length) return l.map(m => `${m.nom} ${String(m.cm).replace('.', ',')} cm`).join(' · ');
  return propre(f.mesures);
}
const sansDefaut = d => !propre(d) || /^(aucun|rien|ras|r\.a\.s|neant|néant|-|non)\.?$/i.test(propre(d));
export function hashtags(f, n = 5) {
  let tags = String(f.hashtags || '').match(/#[\p{L}\p{N}_]+/gu) || [];
  if (!tags.length) {
    const mot = s => lower(s).replace(/[^a-z0-9]+/g, '');
    tags = [f.type, f.marque && !/sans marque/i.test(f.marque) ? f.marque : '', couleur1(f), f.taille_fr ? 'taille' + f.taille_fr : '', f.modele, genreMot(f)].map(mot).filter(Boolean).map(t => '#' + t);
  }
  return [...new Set(tags.map(t => t.toLowerCase()))].slice(0, Math.max(0, n)).join(' ');
}

export const TOKENS = {
  TYPE: { label: 'TYPE', aide: 'Le type d\'article : Jean, Pull, Polo…', get: f => propre(f.type) },
  MARQUE: { label: 'MARQUE', aide: 'La marque lue sur l\'étiquette', get: f => /^(sans marque|aucune|inconnue)$/i.test(propre(f.marque)) ? '' : propre(f.marque) },
  MODELE: { label: 'MODÈLE', aide: 'Le modèle : 501, Custom Slim Fit…', get: f => propre(f.modele) },
  COUPE: { label: 'COUPE', aide: 'Droite, slim, oversize…', get: f => propre(f.coupe) },
  DETAIL: { label: 'DÉTAIL', aide: 'Le détail qui fait vendre : logo brodé, patch cuir…', get: f => propre(f.detail) },
  MOTS: { label: 'MOTS POUR RÉFÉRENCEMENT', aide: 'Des mots que les acheteurs tapent (vintage, y2k…), choisis par ICE selon l\'article', get: f => propre(f.mots_cles) },
  MATIERE: { label: 'MATIÈRE', aide: 'La matière principale', get: f => matiereCourte(f.matiere) },
  COULEUR: { label: 'COULEUR', aide: 'La couleur principale', get: f => couleur1(f) },
  GENRE: { label: 'GENRE', aide: 'Homme, Femme, Fille, Garçon', get: genreMot },
  TAILLE: { label: 'TAILLE', aide: 'La taille au bon format : W34 L32 (44) pour un jean, M (38) sinon', get: tailleTitre },
  TAILLE_WL: { label: 'TAILLE W/L', aide: 'W32 L34', get: f => propre(f.taille_wl) },
  TAILLE_FR: { label: 'TAILLE FR', aide: '42, 38…', get: f => propre(f.taille_fr) },
  TAILLE_LETTRES: { label: 'TAILLE EN LETTRES', aide: 'S, M, L…', get: f => propre(f.taille_lettres) },
  MADE_IN: { label: 'MADE IN', aide: 'Made in Italy…', get: f => propre(f.made_in) ? 'Made in ' + propre(f.made_in).replace(/^made in\s*/i, '') : '' },
  // jetons de description
  TAILLE_TEXTE: { label: 'TAILLE', aide: 'W32 L34, soit 42 FR', get: tailleTexte, desc: true },
  TEXTE: { label: 'TEXTE D\'ICE', aide: 'Le texte écrit par ICE pour cet article (style, coupe, matière, détails)', get: f => String(f.texte || '').trim(), desc: true },
  ETAT: { label: 'ÉTAT', aide: 'Très bon état…', get: f => propre(f.etat), desc: true },
  DEFAUTS: { label: 'DÉFAUTS', aide: 'Les défauts vus sur les photos (la ligne disparaît s\'il n\'y en a pas)', get: f => sansDefaut(f.defauts) ? '' : propre(f.defauts), desc: true },
  MESURES: { label: 'MESURES', aide: 'Les mesures à plat (la ligne disparaît s\'il n\'y en a pas)', get: mesuresTexte, desc: true },
  HASHTAGS: { label: 'HASHTAGS', aide: 'Les hashtags (nombre réglable)', get: (f, t) => hashtags(t?.hashtagsFixes ? { ...f, hashtags: t.hashtagsFixes + ' ' + (f.hashtags || '') } : f, t?.hashtags ?? 5), desc: true },
  SKU: { label: 'SKU', aide: 'Ta référence, ex. #A12. Sans cette case, ICE l\'écrit à la fin', get: f => propre(f.sku) ? '#' + propre(f.sku).replace(/^#/, '') : '', desc: true },
};
export const TOKENS_TITRE = ['TYPE', 'MARQUE', 'MODELE', 'COUPE', 'DETAIL', 'MOTS', 'MATIERE', 'COULEUR', 'GENRE', 'TAILLE', 'TAILLE_WL', 'TAILLE_FR', 'TAILLE_LETTRES', 'MADE_IN', 'SKU'];
export const TOKENS_DESC = ['TAILLE_TEXTE', 'TEXTE', 'ETAT', 'DEFAUTS', 'MESURES', 'COULEUR', 'MATIERE', 'MARQUE', 'MODELE', 'TYPE', 'COUPE', 'DETAIL', 'MADE_IN', 'GENRE', 'HASHTAGS', 'SKU'];
// Ordre d'abandon quand le titre dépasse 100 caractères (le moins utile d'abord)
const PRIORITE_COUPE = ['MOTS', 'MADE_IN', 'MATIERE', 'DETAIL', 'COUPE', 'TAILLE_LETTRES', 'GENRE', 'COULEUR', 'MODELE'];

export const TEMPLATE_BASE = () => ({
  id: 'base', nom: 'Modèle de base', cible: null,
  titre: ['TYPE', 'MARQUE', 'MODELE', 'GENRE', 'COULEUR', 'TAILLE', 'DETAIL'],
  description: 'Taille : [TAILLE_TEXTE]\n[TEXTE]\nÉtat : [ETAT]\nDéfauts : [DEFAUTS]\nMesures : [MESURES]\n🤝 Prix négociable raisonnablement\n🚀 Envoi rapide et emballage soigné\n[HASHTAGS]',
  hashtags: 5,
});
// Template proposé par ICE pour les jeans
export const TEMPLATE_JEANS = () => ({
  id: 'jeans', nom: 'Jeans d\'ICE', cible: { categorie: 'Jeans' }, auto: true,
  titre: ['TYPE', 'MARQUE', 'GENRE', 'MODELE', 'COUPE', 'DETAIL', 'MATIERE', 'COULEUR', 'TAILLE'],
  description: 'Taille : [TAILLE_TEXTE]\n[TEXTE]\nÉtat : [ETAT]\nDéfauts : [DEFAUTS]\nMesures : [MESURES]\n[HASHTAGS]',
  hashtags: 5,
});

function rendreTitre(t, f) {
  const parts = (t.titre || []).map(c => typeof c === 'string' ? { k: c, v: TOKENS[c]?.get(f, t) || '' } : { k: null, v: propre(c.lit) });
  const vus = new Set(); const garde = [];
  for (const p of parts) { // pas de doublon (ex. « Homme » déjà dans le type)
    const v = propre(p.v); if (!v) continue;
    const key = lower(v); if (vus.has(key)) continue; vus.add(key); garde.push({ ...p, v });
  }
  let titre = garde.map(p => p.v).join(' ');
  for (const k of PRIORITE_COUPE) { if (titre.length <= 100) break; const i = garde.findIndex(p => p.k === k); if (i >= 0) { garde.splice(i, 1); titre = garde.map(p => p.v).join(' '); } }
  return titre.slice(0, 100).trim();
}
function rendreDescription(t, f) {
  const out = [];
  for (const ligne of String(t.description || '').split('\n')) {
    const jetons = [...ligne.matchAll(/\[([A-Z_]+)\]/g)].map(m => m[1]).filter(k => TOKENS[k]);
    if (!jetons.length) { out.push(ligne); continue; }
    const vals = jetons.map(k => TOKENS[k].get(f, t) || '');
    if (vals.some(v => !String(v).trim())) continue; // « Vide sur cet article » : la ligne disparaît
    let l = ligne; jetons.forEach((k, i) => { l = l.replace(`[${k}]`, vals[i]); });
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000);
}
export function rendre(t, f) { return { titre: rendreTitre(t, f), description: rendreDescription(t, f) }; }
export function longueurs(t, f) { const r = rendre(t, f); return { titre: r.titre.length, description: r.description.length, r }; }
// jetons vides sur cet article (pour « Vide sur cet article : … »)
export function vides(t, f) {
  const tt = (t.titre || []).filter(c => typeof c === 'string' && !TOKENS[c]?.get(f, t));
  const dd = [...String(t.description || '').matchAll(/\[([A-Z_]+)\]/g)].map(m => m[1]).filter(k => TOKENS[k] && !TOKENS[k].get(f, t));
  return { titre: [...new Set(tt)], description: [...new Set(dd)] };
}
const cibleOk = (cible, f) => !cible || ((!cible.categorie || lower(f.categorie).includes(lower(cible.categorie))) && (!cible.marque || lower(f.marque) === lower(cible.marque)));
// Le template le plus précis qui correspond à l'article (catégorie > base), ou null.
export function templatePour(f, templates = []) {
  const ok = (templates || []).filter(t => t && !t.off && cibleOk(t.cible, f));
  ok.sort((a, b) => (b.cible ? (b.cible.categorie || '').length + (b.cible.marque ? 50 : 0) : -1) - (a.cible ? (a.cible.categorie || '').length + (a.cible.marque ? 50 : 0) : -1));
  return ok[0] || null;
}
export function cibleTexte(t) { if (!t?.cible) return 'toutes tes annonces'; return [t.cible.marque, t.cible.categorie].filter(Boolean).join(' › '); }

// ---------- Règles apprises (« Corrige une fois, ICE s'en souvient ») ----------
// prixFin : 0.9 → 27 € devient 26,90 € ; 0 → prix ronds.
export function finirPrix(p, fin, plancher = 0) {
  p = Number(p) || 0; if (!p || fin == null) return p;
  let n = fin === 0 ? Math.round(p) : Math.round(p) - 1 + fin;
  if (n < 1) n = fin === 0 ? 1 : fin;
  const pl = Number(plancher) || 0;
  if (pl && n < pl) n = fin === 0 ? Math.ceil(pl) : Math.ceil(pl - fin) + fin;
  return Math.round(n * 100) / 100;
}
// Une terminaison « voulue » dans un prix tapé à la main : 26,9 → 0.9 ; 19,99 → 0.99 ; 24,5 → 0.5
export function terminaison(v) {
  const c = Math.round((Number(v) % 1) * 100) / 100;
  return [0.9, 0.99, 0.5, 0.95].includes(c) ? c : null;
}
export const finTexte = fin => fin === 0 ? 'des prix ronds' : ',' + String(Math.round(fin * 100)).padStart(2, '0');
function ajouterTexte(desc, texte) {
  const d = String(desc || '').trimEnd(); if (!texte || d.includes(texte)) return d;
  const lignes = d.split('\n'); let i = lignes.length;
  while (i > 0 && /^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(lignes[i - 1])) i--; // avant les hashtags et le SKU
  lignes.splice(i, 0, texte); return lignes.join('\n');
}
export function appliquerRegles(f, appris = {}) {
  if (appris.prixFin != null && f.prix_conseille) f.prix_conseille = finirPrix(f.prix_conseille, appris.prixFin, f.prix_plancher);
  for (const t of appris.textes || []) if (t?.texte && cibleOk(t.cible, f)) f.description = ajouterTexte(f.description, t.texte);
  return f;
}
// SKU : toujours le dernier mot de la description (compatible avec un autre outil)
export function poserSku(f) {
  const s = propre(f.sku).replace(/^#/, ''); if (!s) return f;
  const d = String(f.description || '').replace(new RegExp('\\s*#' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$'), '').trimEnd();
  f.description = d + (d ? '\n' : '') + '#' + s; return f;
}

// ---------- Taille du colis (Vinted : Petit / Moyen / Grand) ----------
export function colisPour(f) {
  const c = lower(f.categorie + ' ' + f.type);
  if (/manteau|doudoune|parka|blouson|trench|chaussure|basket|botte|sneaker|sac a dos|valise|combinaison de ski/.test(c)) return 'Moyen';
  return 'Petit';
}

// ---------- Grilles de tailles (fenêtre « Trancher ») ----------
const W_FR = [[23, 32], [24, 34], [25, 34], [26, 36], [27, 36], [28, 38], [29, 38], [30, 40], [31, 40], [32, 42], [33, 42], [34, 44], [35, 44], [36, 46], [38, 48], [40, 50], [42, 52], [44, 54], [46, 56], [48, 58], [50, 60], [52, 62], [54, 64]];
const AGES = [['1 mois', 56], ['3 mois', 62], ['6 mois', 68], ['9 mois', 74], ['12 mois', 80], ['18 mois', 86], ['2 ans', 92], ['3 ans', 98], ['4 ans', 104], ['5 ans', 110], ['6 ans', 116], ['7 ans', 122], ['8 ans', 128], ['9 ans', 134], ['10 ans', 140], ['11 ans', 146], ['12 ans', 152], ['13 ans', 158], ['14 ans', 164], ['16 ans', 176]];
export function grilleTailles(f) {
  const c = lower(f.categorie + ' ' + f.type);
  const fin = [{ v: 'Taille unique', set: { taille_fr: 'Taille unique', taille_wl: '', taille_lettres: '' } }];
  if (/^enfant|fille|garcon|bebe/.test(c)) return [...AGES.map(([a, cm]) => ({ v: `${a} / ${cm} cm`, set: { taille_fr: a, taille_lettres: '', taille_wl: '' } })), ...fin];
  if (/chaussure|basket|botte|sneaker|sandale|escarpin|mocassin/.test(c)) return [...Array.from({ length: 27 }, (_, i) => 34 + i * 0.5).map(p => ({ v: String(p).replace('.', ','), set: { taille_fr: String(p).replace('.', ','), taille_wl: '', taille_lettres: '' } })), ...fin];
  const lettres = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
  const nFemme = { XXS: 32, XS: 34, S: 36, M: 38, L: 40, XL: 42, XXL: 44, '3XL': 46, '4XL': 48 };
  if (/jean|pantalon|chino|short|bermuda|jogging/.test(c)) return [...W_FR.map(([w, fr]) => ({ v: `W${w} | FR ${fr}`, set: { taille_wl: 'W' + w, taille_fr: String(fr), taille_lettres: '' } })), ...lettres.map(l => ({ v: l, set: { taille_lettres: l, taille_fr: l, taille_wl: '' } })), ...fin];
  if (/^femme/.test(c)) return [...lettres.map(l => ({ v: `${l} / ${nFemme[l]}`, set: { taille_lettres: l, taille_fr: String(nFemme[l]), taille_wl: '' } })), ...fin];
  return [...lettres.map(l => ({ v: l, set: { taille_lettres: l, taille_fr: l, taille_wl: '' } })), ...fin];
}
