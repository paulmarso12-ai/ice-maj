// v7.8 : ce qu'ICE doit encore savoir avant de publier une annonce (« Trancher »). Partagé par l'écran d'ICE (app.js)
// et l'arrière-plan (télécommande du téléphone : une annonce avec une question reste « à finir sur l'ordi »).
export const questions = i => {
  const f = i.fields || {}, q = [], pv = f.provenance || {};
  if (!f.titre) return q;
  if (i.doute && !i.vu?.groupe) q.push('Photos?'); // v7.2 : ICE n'est pas sûr que ces photos vont ensemble
  if ((!f.taille_fr && !f.taille && !f.taille_wl && !/sans taille|taille unique/i.test(f.categorie || '')) || (pv.taille === 'deduit' && !i.vu?.taille)) q.push('Size?');
  if (!f.marque || (pv.marque === 'deduit' && !i.vu?.marque)) q.push('Brand?');
  if (f.modele && pv.modele === 'deduit' && !i.vu?.modele) q.push('Model?');
  if (!f.categorie) q.push('Category?');
  if (!(Number(f.prix_conseille) >= 1)) q.push('Price?'); // v7.3.2 : un prix vide, 0 ou illisible bloque la publication
  if (f.a_verifier && !/^(rien|aucun|-|ras)\.?$/i.test(f.a_verifier.trim())) q.push(f.a_verifier.trim());
  return q;
};
const SANS_TAILLE = /sans taille|taille unique|\bsacs?\b|bijou|montre|lunettes|parfum|beaut|portefeuille|porte-cl|parapluie|jouet|peluche|livre|maison|d[ée]coration/i; // Vinted n'y demande pas de taille
export const manque = i => {
  const f = i.fields || {}, m = [];
  if (!f.titre) return m;
  if (!(Number(f.prix_conseille) >= 1)) m.push('the price');
  if (!f.categorie) m.push('the category');
  if (!f.taille_fr && !f.taille && !f.taille_wl && !SANS_TAILLE.test(f.categorie || '')) m.push('the size');
  if (!i.photoIds?.length) m.push('a photo');
  return m;
};
export const doutes = i => i.tranche ? [] : questions(i).filter(q => !(q === 'Taille ?' && !i.fields.taille_fr && !i.fields.taille && !i.fields.taille_wl));
// Les doutes, en clair
export const rappels = i => { const f = i.fields || {}, t = f.taille_wl || f.taille_fr || f.taille; return doutes(i).map(q => q === 'Photos ?' ? 'Check that the photos go together' : q === 'Taille ?' ? `Guessed size: ${t}` : q === 'Marque ?' ? f.marque ? `Guessed brand: ${f.marque}` : 'No brand: it will go out as “Sans marque”' : q === 'Modèle ?' ? `Guessed model: ${f.modele}` : q); };
export const aTrancher = i => !i.tranche && manque(i).length > 0;
