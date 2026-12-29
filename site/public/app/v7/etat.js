// ICE v7.0 – état partagé entre les écrans (lots, articles, réglages)
export const C = { ctx: null };
export const S = () => C.ctx.settings;
export const LOT_VINTED = { id: 'vinted', nom: 'Mes annonces Vinted', virtuel: true, q: {}, createdAt: 0 };
export const lots = () => S().lots || [];
export const lotParId = id => lots().find(l => l.id === id) || (id === 'vinted' ? LOT_VINTED : null);
export const lotActuel = () => lotParId(S().lotCourant);

// Sauvegarde des réglages à la suite (jamais deux écritures en même temps)
let chaine = Promise.resolve();
export function sauver(patch) {
  Object.assign(C.ctx.settings, patch);
  chaine = chaine.then(() => C.ctx.saveSettings(patch)).then(s => { Object.assign(C.ctx.settings, s, patch); }).catch(e => console.error(e));
  return chaine;
}
export function majLot(id, patch) {
  const l = lots().map(x => x.id === id ? { ...x, ...patch } : x);
  return sauver({ lots: l });
}

// Articles et photos d'un lot
export const itemsDe = id => C.ctx.items.filter(i => C.ctx.lotDe(i) === id);
export const libresDe = id => C.ctx.photos.filter(p => !p.itemId && !p.replacedBy && (p.lotId ? p.lotId === id : id === 'lot1'));
export const enAnalyse = i => i.status === 'brouillon' && !i.fields?.titre;
export function etape(i) {
  if (i.status === 'vendue') return 'vendue';
  if (i.status === 'publiee') return 'publiee';
  if (enAnalyse(i)) return 'analyse';
  if (i.status === 'prete') return Number(i.fields?.prix_conseille) >= 1 || !i.fields?.titre ? 'prete' : 'trancher'; // v7.3.2 : sans vrai prix, l'annonce repasse par « Vérifier » (question « Prix ? »)
  return C.ctx.aTrancher(i) ? 'trancher' : 'prete';
}
export const pret = i => etape(i) === 'prete' && !i.attenteGemini;
export function compter(id) {
  const its = itemsDe(id), n = { analyse: 0, trancher: 0, prete: 0, publiee: 0, vendue: 0, libres: libresDe(id).length, total: its.length, valeur: 0, ventes: 0 };
  for (const i of its) { const e = etape(i); n[e]++; if (e === 'prete') n.valeur += Number(i.fields.prix_conseille) || 0; if (e === 'vendue') n.ventes += Number(i.prixVente) || 0; }
  return n;
}
export const photosDe = it => it.photoIds.map(id => C.ctx.photoParId(id)).filter(Boolean); // v7.2 : index (gros lots)
export const photoVisible = it => photosDe(it).find(p => !p.masquee) || photosDe(it)[0];
export async function sauverItem(it) { await C.ctx.db.put('items', it); }

// Couleurs Vinted (pour les puces de la fiche et de « Vérifier »)
export const COULEURS = ['Noir', 'Gris', 'Blanc', 'Crème', 'Beige', 'Abricot', 'Orange', 'Corail', 'Rouge', 'Bordeaux', 'Rose', 'Violet', 'Lila', 'Bleu clair', 'Bleu', 'Marine', 'Turquoise', 'Menthe', 'Vert', 'Vert foncé', 'Kaki', 'Marron', 'Moutarde', 'Jaune', 'Argenté', 'Doré', 'Multicolore'];
export const COUL_HEX = { Noir: '#111', Gris: '#9a9a9a', Blanc: '#fff', Crème: '#f4ecd6', Beige: '#d9c3a0', Abricot: '#f6b98a', Orange: '#f08a24', Corail: '#f37a68', Rouge: '#d0302b', Bordeaux: '#7b1f2b', Rose: '#f3a6c0', Violet: '#7d4aa8', Lila: '#c6a8e0', 'Bleu clair': '#9cc8ef', Bleu: '#2f6fd1', Marine: '#1d2b55', Turquoise: '#2bb7b3', Menthe: '#a6e3c8', Vert: '#3c9a48', 'Vert foncé': '#1f5a2c', Kaki: '#7a7a45', Marron: '#7a4b2a', Moutarde: '#d1a32a', Jaune: '#f3d43a', Argenté: '#c9ccd1', Doré: '#d4af37', Multicolore: 'linear-gradient(135deg,#f33,#fc3,#3c3,#39f,#c3f)' };
export const PROV_TXT = { etiquette: 'lu sur l\'étiquette', photo: 'vu sur la photo', deduit: 'deviné par ICE', inconnu: 'inconnu' };
