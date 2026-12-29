// Gestes communs au tableau, aux photos par article, à la fiche et à « Vérifier » : séparer, déplacer, supprimer.
import { C, S, photosDe, itemsDe } from './etat.js';
import { toast, plur, demander, esc } from './ui.js';
const X = () => C.ctx;

export const tailleDe = f => f.taille_wl ? f.taille_wl + (f.taille_fr ? ` (${f.taille_fr})` : '') : f.taille_fr || f.taille || '';
export const chemin = c => String(c || '').split('>').map(s => s.trim()).filter(Boolean);
export const vu = (it, quoi) => { it.vu = { ...(it.vu || {}), [quoi]: true }; };
export const modifiable = it => (it.status === 'brouillon' || it.status === 'prete') && !it.vintedUrl && !it.aVerifier;

// Enregistre sans jamais échouer en silence : l'extension peut avoir été rechargée entre-temps
export async function garder(store, obj) {
  try { await X().db.put(store, obj); return true; }
  catch (e) { console.warn(e); toast('Pas enregistré : recharge la page, puis réessaie.', { ms: 9000 }); return false; }
}

// ICE écrit une annonce en arrière-plan, sans bloquer l'écran
export async function ecrire(it, dire = '') {
  if (dire) toast(dire);
  it.enCours = true; X().renderBientot(50);
  try { await X().analyse(it); it.photosChangees = false; await garder('items', it); return true; }
  catch (e) { toast(`Annonce pas encore écrite : ${String(e.message || e).replace(/[<>&]/g, '')}`, { ms: 9000 }); return false; }
  finally { delete it.enCours; X().renderBientot(50); }
}

// Une photo portée ou améliorée emmène sa photo d'origine : on peut la remettre partout
async function poser(p, itemId, lotId) {
  const o = p.generated && p.from && X().photoParId(p.from);
  for (const x of [p, o?.replacedBy === p.id ? o : null]) if (x) { x.itemId = itemId; if (lotId) x.lotId = lotId; await garder('photos', x); }
}
async function poserPhotos(ids, it) {
  for (const id of ids) { const p = X().photoParId(id); if (p) { await poser(p, it?.id || null, it?.lotId); } }
}
const touche = it => { vu(it, 'groupe'); if (it.fields.titre) it.photosChangees = true; };

// Les photos de chaque paquet deviennent un nouvel article, écrit tout de suite. Renvoie les nouveaux articles.
export async function separer(it, paquets) {
  const pris = new Set(paquets.flat());
  if (!pris.size || pris.size >= it.photoIds.length) { toast('Garde au moins une photo dans l\'article.'); return []; }
  const nouveaux = [];
  for (const ids of paquets.filter(p => p.length)) {
    const n = X().newItem([...ids]); n.lotId = it.lotId; n.createdAt = it.createdAt + nouveaux.length + 1; vu(n, 'groupe');
    await poserPhotos(ids, n); await garder('items', n); X().items.push(n); nouveaux.push(n);
  }
  it.photoIds = it.photoIds.filter(x => !pris.has(x)); touche(it); await garder('items', it);
  X().render();
  toast(nouveaux.length > 1 ? `${nouveaux.length} nouveaux articles, ICE écrit les annonces.` : 'Nouvel article, ICE écrit l\'annonce.');
  (async () => { for (const n of nouveaux) await ecrire(n); })();
  return nouveaux;
}

// Déplace des photos vers un article (ou un nouveau, ou « à ranger » avec null). Un article vidé disparaît.
// ref = { pid, apres } : la photo près de laquelle les poser ; sinon à la fin.
export async function deplacer(ids, cible, ref) {
  const venues = cible ? ids.some(x => !cible.photoIds.includes(x)) : false, avant = cible ? [...cible.photoIds] : [];
  const sources = new Set();
  for (const id of ids) { const p = X().photoParId(id), o = p?.itemId && X().itemParId(p.itemId); if (o && o !== cible) { o.photoIds = o.photoIds.filter(x => x !== id); sources.add(o); } }
  if (cible) { const k = ref ? avant.indexOf(ref.pid) + (ref.apres ? 1 : 0) : avant.length, reste = l => l.filter(x => !ids.includes(x)); cible.photoIds = [...reste(avant.slice(0, k)), ...ids, ...reste(avant.slice(k))]; if (venues) touche(cible); await garder('items', cible); }
  await poserPhotos(ids, cible);
  for (const o of sources) { if (o.photoIds.length) { touche(o); await garder('items', o); } else { await X().db.del('items', o.id); X().items = X().items.filter(i => i !== o); } }
  X().render();
}
// Même geste, avec « Annuler » quand des photos changent d'article
export async function deplacerIci(ids, cible, ref) {
  if (ids.every(x => cible.photoIds.includes(x))) { const a = cible.photoIds.join(); await deplacer(ids, cible, ref); return cible.photoIds.join() !== a; }
  const ph = ids.map(id => X().photoParId(id)).filter(Boolean).map(p => [p, p.itemId || null]);
  const its = [...new Set([cible, ...ph.map(x => x[1] && X().itemParId(x[1]))])].filter(Boolean).map(i => [i.id, i, [...i.photoIds], i.vu, i.photosChangees]);
  await deplacer(ids, cible, ref);
  toast(`${plur(ids.length, 'photo déplacée', 'photos déplacées')} dans ${cible.fields.titre || cible.apercu ? `« ${esc(cible.fields.titre || cible.apercu)} »` : `l'article ${1 + itemsDe(X().lotDe(cible)).sort((a, b) => a.createdAt - b.createdAt).indexOf(cible)}`}.`, { ms: 8000, action: 'Annuler', onAction: async () => {
    for (const [id, vieux, photoIds, vus, changees] of its) { let i = X().itemParId(id); if (!i) { i = vieux; X().items.push(i); } i.photoIds = photoIds; i.vu = vus; i.photosChangees = changees; await garder('items', i); }
    for (const [p, id] of ph) { const q = X().photoParId(p.id); if (q) await poser(q, id); }
    X().render();
  } });
  return true;
}
export async function nouvelArticle(ids, lotId, { sansEcrire = false } = {}) {
  const n = X().newItem([], lotId); vu(n, 'groupe'); X().items.push(n);
  await deplacer(ids, n); if (!sansEcrire) ecrire(n, 'Nouvel article, ICE écrit l\'annonce.'); return n;
}

export async function supprimer(its) {
  const ph = its.reduce((a, i) => a + photosDe(i).length, 0);
  if (!its.length || !await demander(`Supprimer ${its.length > 1 ? `ces ${its.length} annonces` : 'cette annonce'} ?`, `${plur(ph, 'photo')} ${ph > 1 ? 'partent' : 'part'} avec. Rien ne change sur Vinted, mais on ne peut pas annuler.`, 'Supprimer', 'Annuler', true)) return false;
  const morts = new Set(its.map(i => i.id));
  const photos = X().photos.filter(p => morts.has(p.itemId) || its.some(i => i.photoIds.includes(p.id)));
  const ids = new Set(photos.map(p => p.id));
  for (const tour of [1, 2]) for (const p of X().photos) if (p.replacedBy && ids.has(p.replacedBy)) ids.add(p.id); // la photo d'origine, puis ses doubles mis de côté
  for (const id of ids) await X().db.del('photos', id);
  for (const id of morts) await X().db.del('items', id);
  X().photos = X().photos.filter(p => !ids.has(p.id)); X().items = X().items.filter(i => !morts.has(i.id));
  X().render(); toast(plur(its.length, 'annonce supprimée', 'annonces supprimées')); return true;
}

// Photo IA pour plusieurs annonces : la photo de face de chacune (mêmes choix que la fenêtre « Améliorer » / « Portée »)
export async function photosIA(its, mode) {
  const r = X().restePhotos?.(); if (r && !r.n) { toast(X().texteRestePhotos?.() || 'Plus de photos IA aujourd\'hui.'); return; }
  const l = r ? its.slice(0, r.n) : its;
  if (!await demander(mode === 'portee' ? 'Créer les photos portées ?' : 'Améliorer les photos ?', `La 1re photo de ${l.length > 1 ? `chacune des ${l.length} annonces` : 'l\'annonce'}. L'originale est gardée.${l.length < its.length ? ` Il te reste ${plur(r.n, 'photo')} aujourd'hui.` : ''}`, 'Lancer')) return;
  let n = 0;
  for (const it of l) {
    const p = (X().originauxDe?.(it) || photosDe(it).filter(x => !x.generated))[0]; if (!p) continue;
    toast(`Photo ${++n} sur ${l.length}…`, { ms: 60000 });
    try { await X().photoTool(mode, p, document.createElement('div')); } catch (e) { toast(String(e.message || e).replace(/[<>&]/g, ''), { ms: 9000 }); return; }
  }
  toast(plur(n, 'photo prête', 'photos prêtes')); X().render();
}
