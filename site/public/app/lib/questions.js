// v7.8 : ce qu'ICE doit encore savoir avant de publier une annonce (« Trancher »). Partagé par l'écran d'ICE (app.js)
// et l'arrière-plan (télécommande du téléphone : une annonce avec une question reste « à finir sur l'ordi »).
export const questions = i => {
  const f = i.fields || {}, q = [], pv = f.provenance || {};
  if (!f.titre) return q;
  if (i.doute && !i.vu?.groupe) q.push('Photos ?'); // v7.2 : ICE n'est pas sûr que ces photos vont ensemble
  if ((!f.taille_fr && !f.taille && !f.taille_wl && !/sans taille|taille unique/i.test(f.categorie || '')) || (pv.taille === 'deduit' && !i.vu?.taille)) q.push('Taille ?');
  if (!f.marque || (pv.marque === 'deduit' && !i.vu?.marque)) q.push('Marque ?');
  if (f.modele && pv.modele === 'deduit' && !i.vu?.modele) q.push('Modèle ?');
  if (!f.categorie) q.push('Catégorie ?');
  if (!(Number(f.prix_conseille) >= 1)) q.push('Prix ?'); // v7.3.2 : un prix vide, 0 ou illisible bloque la publication
  if (f.a_verifier && !/^(rien|aucun|-|ras)\.?$/i.test(f.a_verifier.trim())) q.push(f.a_verifier.trim());
  return q;
};
export const aTrancher = i => !i.tranche && questions(i).length > 0;
