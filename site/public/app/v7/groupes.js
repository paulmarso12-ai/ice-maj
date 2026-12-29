// Photos par article : cocher des photos dans n'importe quel article, puis « Déplacer ici ». « Couper ici » sépare un article en deux.
import { C, lotActuel, itemsDe, libresDe, photosDe } from './etat.js';
import { esc, plur, toast, modal, loupe } from './ui.js';
import { ouvrirFiche } from './fiche.js';
import { pivoterPhoto, rangerPhotosItem } from './photos.js';
import { glisser, enGlisse } from '../glisser.js';
import { remettreOriginale, aRemettre, outilsPhoto, refairePhoto } from '../portees.js';
import { boutonPub } from '../prets.js';
import { ouvrirPublication } from './publier.js';
import { ouvrirTrancher } from './trancher.js';
import { separer, deplacer, deplacerIci, nouvelArticle, supprimer, garder, vu, modifiable } from './articles.js';

const X = () => C.ctx, $ = s => document.querySelector(s), PAGE = 60;
const choix = new Set(); let lotVu = '', limite = PAGE, doutes = false, branche = false, dernier = '';
const articles = id => itemsDe(id).filter(modifiable).sort((a, b) => a.createdAt - b.createdAt);
const douteux = it => !!it.doute && !it.vu?.groupe;
const titre = it => it.fields.titre || it.apercu || 'Article';

function vignette(p, n, it) {
  const ia = it && aRemettre(p) ? p.generated === 'portee' ? 'portée' : 'améliorée' : '';
  return `${n ? '<button type="button" class="g-coupe" data-coupe title="Couper ici : la suite devient un autre article"><span>Couper ici</span></button>' : ''}<span class="g-p${ia ? ' ia' : ''}${choix.has(p.id) ? ' on' : ''}${p.masquee ? ' masq' : ''}" draggable="true" data-pid="${esc(p.id)}"><img src="${X().thumbUrl(p)}" alt="" loading="lazy"><button type="button" class="g-ch" data-prend aria-pressed="${choix.has(p.id)}" aria-label="Choisir cette photo"></button>${ia || (it && !n) ? `<small>${it && !n ? 'Principale' : ia}</small>` : ''}${it ? outilsPhoto(p) : ''}<button type="button" class="g-x" data-retire aria-label="${it ? 'Retirer de cet article' : 'Supprimer'}">✕</button></span>`;
}
function bloc(it, k, tous) {
  const ph = photosDe(it).filter(p => p.generated !== 'mesures'), d = douteux(it), hors = [...choix].filter(id => !it.photoIds.includes(id)).length;
  const lien = ph.length <= 2 ? `<span class="g-avec">${k ? '<button type="button" data-avec="-1">Va avec l\'article d\'avant</button>' : ''}${k < tous.length - 1 ? '<button type="button" data-avec="1">Va avec l\'article d\'après</button>' : ''}</span>` : '';
  return `<div class="g-a${d ? ' doute' : ''}" data-id="${esc(it.id)}"><div class="g-h"><b>${k + 1}</b><button type="button" class="g-t" data-fiche>${esc(titre(it))}</button><span class="muted">${plur(ph.length, 'photo')}</span>${it.enCours ? '<span class="muted">ICE écrit…</span>' : it.photosChangees ? '<button type="button" class="tq" data-refaire>Photos changées, réécrire</button>' : ''}${lien}
      ${hors ? `<button type="button" class="btn g-ici" data-ici>Déplacer ici (${hors})</button>` : ''}<details class="g-m"><summary aria-label="Autres actions">⋯</summary><div class="pop"><button type="button" data-m="ranger">Ranger les photos</button><button type="button" data-m="tout">Tout choisir</button><button type="button" data-m="rot-">Pivoter tout à gauche</button><button type="button" data-m="rot">Pivoter tout à droite</button><button type="button" data-m="suppr">Supprimer l'article</button></div></details>${boutonPub(it)}</div>
    ${d ? `<p class="g-d">ICE hésite : ${esc(it.doute)} <button type="button" class="btn" data-bon>Elles vont ensemble</button></p>` : ''}
    <div class="g-l">${ph.map((p, n) => vignette(p, n, it)).join('')}<button type="button" class="g-plus" data-plus>＋<small>Ajouter</small></button></div></div>`;
}

export function rendreGroupes() {
  if (enGlisse(rendreGroupes)) return;
  const l = lotActuel(), G = $('#groupes'); if (!l || !G) return;
  if (lotVu !== l.id) { lotVu = l.id; limite = PAGE; doutes = false; choix.clear(); }
  const its = articles(l.id), libres = libresDe(l.id).sort((a, b) => a.order - b.order), nd = its.filter(douteux).length; if (!nd) doutes = false;
  const ici = new Set([...its.flatMap(i => i.photoIds), ...libres.map(p => p.id)]); for (const id of choix) if (!ici.has(id)) choix.delete(id);
  const vus = (doutes ? its.filter(douteux) : its).slice(0, limite), nph = its.reduce((s, i) => s + i.photoIds.length, 0);
  const aide = G.querySelector('.g-as')?.open;
  G.innerHTML = `<div class="g-tete"><b>${plur(nph, 'photo')} dans ${plur(its.length, 'article')}</b><span class="muted">Glisse une photo pour changer l'ordre ou la mettre dans un autre article.</span>${nd ? `<button type="button" class="tq" data-doutes>${doutes ? 'Voir tous les articles' : `${nd} à vérifier`}</button>` : ''}<details class="g-as" ${aide ? 'open' : ''}><summary>Comment faire ?</summary><ul><li>Coche des photos, puis « Déplacer ici » sur le bon article.</li><li>Passe entre deux photos et clique « Couper ici » pour séparer deux articles.</li><li>Double-clique une photo pour la voir en grand.</li></ul></details></div>
    ${libres.length ? `<div class="g-a libres" data-id=""><div class="g-h"><span class="g-t">Photos à ranger</span><span class="muted">${plur(libres.length, 'photo')}</span><button type="button" class="btn" data-grouper>Laisser ICE les ranger</button></div><div class="g-l">${libres.slice(0, 300).map(p => vignette(p, 0, null)).join('')}</div></div>` : ''}
    ${vus.map(i => bloc(i, its.indexOf(i), its)).join('')}
    ${(doutes ? nd : its.length) > vus.length ? '<button type="button" class="t-ajout" data-encore>Afficher la suite</button>' : ''}<div class="g-neuf" data-neuf>${choix.size ? `<button type="button" class="btn" data-a="neuf">Nouvel article avec ${plur(choix.size, 'photo')}</button>` : 'Glisse une photo ici pour en faire un nouvel article'}</div>`;
  brancher(G); barre();
}

function brancher(G) {
  if (branche) return; branche = true;
  const it = e => X().itemParId(e.target.closest('.g-a')?.dataset.id), photo = e => X().photoParId(e.target.closest('[data-pid]')?.dataset.pid);
  const basculer = (id, plage) => { // Maj + clic : toutes les photos entre les deux
    const t = [...G.querySelectorAll('[data-pid]')].map(x => x.dataset.pid), a = t.indexOf(dernier), b = t.indexOf(id);
    if (plage && a >= 0) t.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => choix.add(x)); else choix.has(id) ? choix.delete(id) : choix.add(id);
    dernier = id; rendreGroupes();
  };
  G.addEventListener('click', async e => {
    const b = e.target.closest('button'), i = it(e), p = photo(e), d = b?.dataset || {};
    if (!b) { if (p) { clearTimeout(G.t); G.t = setTimeout(() => basculer(p.id, e.shiftKey), 210); } return; }
    if ('doutes' in d) { doutes = !doutes; limite = PAGE; return rendreGroupes(); } if ('encore' in d) { limite += PAGE; return rendreGroupes(); }
    if ('grouper' in d) return X().busy(b, () => X().travailler());
    if (d.a === 'neuf') { const ids = [...choix]; choix.clear(); return nouvelArticle(ids, lotVu); }
    if ('prend' in d) return basculer(p.id, e.shiftKey);
    if ('remettre' in d) return remettreOriginale(p); if (d.photoIa) return refairePhoto(p, d.photoIa);
    if ('pub1' in d) return ouvrirPublication([i.id]); if ('verif1' in d) return ouvrirTrancher([i.id]);
    if ('retire' in d && p) {
      if (i && aRemettre(p)) return remettreOriginale(p); // retirer une photo d'ICE remet la vraie
      if (!i) { await X().db.del('photos', p.id); X().photos = X().photos.filter(x => x !== p); return X().render(); }
      const rang = i.photoIds.indexOf(p.id), seule = i.photoIds.length === 1; if (seule) return supprimer([i]);
      await deplacer([p.id], null); toast('Photo retirée de l\'article.', { action: 'Annuler', onAction: async () => { const c = X().itemParId(i.id); if (!c) return; await deplacer([p.id], c); c.photoIds = c.photoIds.filter(x => x !== p.id); c.photoIds.splice(rang, 0, p.id); await garder('items', c); X().render(); } }); return;
    }
    if (!i) return;
    if ('fiche' in d) return ouvrirFiche(i.id, articles(lotVu).map(x => x.id));
    if ('bon' in d) { vu(i, 'groupe'); await garder('items', i); return X().render(); }
    if ('refaire' in d) return import('./articles.js').then(m => m.ecrire(i));
    if ('ici' in d) { const ids = [...choix].filter(x => !i.photoIds.includes(x)); choix.clear(); return deplacerIci(ids, i); }
    if ('coupe' in d) { const apres = b.nextElementSibling.dataset.pid, k = i.photoIds.indexOf(apres); return separer(i, [i.photoIds.slice(k)]); }
    if (d.avec) { const l = articles(lotVu), c = l[l.indexOf(i) + Number(d.avec)]; if (c) { await deplacer([...i.photoIds], c); toast(`Réuni avec « ${esc(titre(c))} ».`); } return; }
    if ('plus' in d) { const f = document.createElement('input'); f.type = 'file'; f.multiple = true; f.accept = 'image/*,.heic,.heif'; f.onchange = () => X().busy(null, async () => { const { ajouterPhotosItem } = await import('./photos.js'); await ajouterPhotosItem(i, f.files); if (i.fields.titre) { i.photosChangees = true; await garder('items', i); X().render(); } }); return f.click(); }
    if (d.m) {
      if (d.m === 'tout') { i.photoIds.forEach(x => choix.add(x)); return rendreGroupes(); } if (d.m === 'suppr') return supprimer([i]);
      return X().busy(null, async () => { if (d.m === 'ranger') return rangerPhotosItem(i); for (const x of photosDe(i)) await pivoterPhoto(x, d.m === 'rot' ? 1 : 3); X().render(); });
    }
  });
  G.addEventListener('dblclick', e => { const p = photo(e), i = it(e); clearTimeout(G.t); if (p && !e.target.closest('button')) { const l = i ? photosDe(i) : [p]; loupe(l, Math.max(0, l.indexOf(p))); } });
  // glisser : une photo, ou toutes les photos cochées si elle en fait partie
  const rang = l => { const t = [...G.querySelectorAll('[data-pid]')].map(x => x.dataset.pid); return l.sort((a, b) => t.indexOf(a) - t.indexOf(b)); };
  glisser(G, { boite: '.g-a', neuf: '.g-neuf', ids: p => choix.has(p) ? rang([...choix]) : [p], deposer: ({ ids, article, ref }) => {
    choix.clear(); const i = article && X().itemParId(article); if (article === null) return nouvelArticle(ids, lotVu);
    return i ? deplacerIci(ids, i, ref) : deplacer(ids, null);
  } });
  document.addEventListener('click', e => G.querySelectorAll('.g-m[open]').forEach(m => { if (!m.contains(e.target) || e.target.closest('.pop button')) m.open = false; }));
}

export function barre(cachee = false) {
  let b = $('#photosBar'); if (cachee || !choix.size) { b?.remove(); return; }
  if (!b) {
    b = document.createElement('div'); b.id = 'photosBar'; b.className = 'bas'; b.setAttribute('role', 'toolbar'); document.body.append(b);
    b.onclick = async e => {
      const a = e.target.closest('button')?.dataset.a, ids = [...choix]; if (!a) return;
      if (a === 'x') { choix.clear(); return rendreGroupes(); }
      if (a === 'neuf') { choix.clear(); return nouvelArticle(ids, lotVu); }
      if (a === 'retirer') { choix.clear(); return deplacer(ids, null); }
      const v = modal({ titre: `Déplacer ${plur(ids.length, 'photo')} vers…`, classe: 'petite', corps: `<div class="cat-l">${articles(lotVu).map(i => `<button type="button" data-v="${esc(i.id)}" class="avec-img">${photosDe(i)[0] ? `<img src="${X().thumbUrl(photosDe(i)[0])}" alt="">` : ''}<span>${esc(titre(i))}</span></button>`).join('')}</div>` });
      v.$('.cat-l').onclick = async x => { const t = X().itemParId(x.target.closest('button')?.dataset.v); if (!t) return; v.fermer(); choix.clear(); await deplacer(ids, t); };
    };
  }
  b.innerHTML = `<button type="button" data-a="x" aria-label="Annuler">✕</button><b>${plur(choix.size, 'photo')}</b><i></i><button type="button" data-a="vers">Déplacer vers…</button><button type="button" data-a="neuf">Nouvel article</button><button type="button" data-a="retirer">Retirer</button>`;
}
