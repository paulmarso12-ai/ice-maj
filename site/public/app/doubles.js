// Photos en double et articles qui se ressemblent, dans un lot. Tout se passe dans le navigateur, sans IA.
// Une photo en double est mise de côté (p.double, p.replacedBy = la photo gardée), jamais effacée : « Remettre » la rend à son article.
// Deux articles qui se ressemblent : ICE montre, la personne décide.
import { C, lotActuel, itemsDe, photosDe } from './v7/etat.js';
import { esc, plur, toast, modal } from './v7/ui.js';
import { deplacerIci, modifiable } from './v7/articles.js';
import { semblables } from './doublons.js';
import { enGlisse } from './glisser.js';
import { lire, comparer, copie, reprise, nettete, grain, memeGrain } from './memes-photos.js';
const X = () => C.ctx, $ = s => document.querySelector(s), aFaire = i => i.status === 'brouillon' || i.status === 'prete';
const du = (p, id) => p.lotId ? p.lotId === id : id === 'lot1', souffle = () => new Promise(r => setTimeout(r));
const VUS = 'ice-doubles-vus', vus = () => { try { return JSON.parse(localStorage.getItem(VUS) || '{}'); } catch { return {}; } };
const doutes = new Map(); // article → photos peut-être en double : [gardée, autre]
const sigs = new Map(), paires = new Map(); // signatures ; résultats déjà calculés
async function sig(p) { if (!sigs.has(p.id)) sigs.set(p.id, await lire(p.thumb || p.blob).catch(() => null)); return sigs.get(p.id); }
async function pareilles(a, b) {
  const k = a.id < b.id ? a.id + b.id : b.id + a.id; if (!paires.has(k)) { const x = await sig(a), y = await sig(b); paires.set(k, x && y ? comparer(x, y) : null); } return paires.get(k);
}
const memeImage = async (a, b) => { const m = await pareilles(a, b); return !!m && m.r >= 0.98 && copie(m, memeGrain(await grain(a.blob), await grain(b.blob))); };
const mettre = async p => { await X().db.put('photos', p); };
async function ecarter(p, gardee) { p.double = true; p.replacedBy = gardee.id; p.itemId = null; await mettre(p); }

// ---------- Avant le tri : exactement la même photo, sous un autre nom ou recompressée ----------
async function avantTri(id) {
  const l = X().photos.filter(p => !p.generated && !p.double && (p.itemId ? X().lotDe(X().itemParId(p.itemId) || {}) === id : du(p, id))).sort((a, b) => a.order - b.order), neuves = l.filter(p => !p.itemId && !p.replacedBy && !p.pasDouble);
  if (!neuves.length) return; let t = performance.now();
  for (const p of neuves) {
    if (p.double) continue;
    for (const q of l) {
      if (q === p || q.double || q.pasDouble || (!q.itemId && q.order > p.order)) continue; if (!await memeImage(p, q)) continue;
      // la plus grande reste, sauf si l'autre est déjà dans un article
      const [garde, part] = q.itemId || q.blob.size >= p.blob.size * 0.8 ? [q, p] : [p, q]; await ecarter(part, garde);
      for (const x of l) if (x.double && x.replacedBy === part.id) { x.replacedBy = garde.id; await mettre(x); }
      if (part === p) break;
    }
    if (performance.now() - t > 40) { await souffle(); t = performance.now(); }
  }
}

// ---------- Dans un article : la même vue prise deux fois ----------
async function dansArticle(it) {
  let n = 0; const doute = []; if (!modifiable(it)) return 0; const l = X().originauxDe(it);
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const a = l[i], b = l[j]; if (a.double || b.double || a.pasDouble || b.pasDouble || (a.replacedBy && b.replacedBy)) continue;
    if (a.vue && b.vue && a.vue !== b.vue) continue; const m = await pareilles(a, b); if (!reprise(m)) continue;
    // appareil qui n'a pas bougé : le dos d'un article uni ressemble trop au devant, c'est la personne qui dit
    if (m.dep < 1 && !await memeImage(a, b)) { doute.push([a.id, b.id]); continue; }
    // la plus nette reste, à la première des deux places
    let garde = a; if (b.replacedBy) garde = b; else if (!a.replacedBy) { if (b.blob.size > a.blob.size * 1.5 || await nettete(b.thumb || b.blob) > await nettete(a.thumb || a.blob) * 1.08 && b.blob.size > a.blob.size * 0.7) garde = b; }
    const part = garde === a ? b : a, mis = garde.replacedBy || garde.id, k = Math.min(it.photoIds.indexOf(part.id), it.photoIds.indexOf(mis)); if (k < 0) continue;
    const reste = it.photoIds.filter(x => x !== part.id && x !== mis); reste.splice(k, 0, mis); it.photoIds = reste; await X().db.put('items', it); await ecarter(part, garde); n++;
  }
  doutes.set(it.id, doute); return n;
}
async function chercherPhotos(id) { let n = 0; for (const it of itemsDe(id).filter(aFaire)) { n += await dansArticle(it); await souffle(); } return n; }
const articleDe = p => { const g = X().photoParId(p.replacedBy); return g && X().items.find(i => i.photoIds.includes(g.id) || g.replacedBy && i.photoIds.includes(g.replacedBy)); };
export const doublesDuLot = id => id ? X().photos.filter(p => p.double && X().photoParId(p.replacedBy) && (articleDe(p) ? X().lotDe(articleDe(p)) === id : du(p, id))) : [];
const douteuses = id => itemsDe(id).filter(modifiable).flatMap(i => (doutes.get(i.id) || []).map(([a, b]) => [i, X().photoParId(a), X().photoParId(b)])).filter(([i, a, b]) => { const l = a && b ? X().originauxDe(i) : []; return l.includes(a) && l.includes(b) && !a.pasDouble && !b.pasDouble && !b.replacedBy; });
async function rendre(p) {
  const it = articleDe(p), g = X().photoParId(p.replacedBy); delete p.double; delete p.replacedBy; p.pasDouble = true; p.itemId = it?.id || null; await mettre(p);
  if (it) { const k = Math.max(it.photoIds.indexOf(g.id), it.photoIds.indexOf(g.replacedBy)); it.photoIds.splice(k + 1, 0, p.id); await X().db.put('items', it); }
}

export async function ouvrirDoubles(id) {
  if (!id) return; await chercherPhotos(id); X().render(); if (!doublesDuLot(id).length && !douteuses(id).length) return toast('Aucune photo en double dans ce lot.');
  const v = modal({ titre: 'Photos en double', classe: 'doubles', corps: '<p class="muted">ICE a gardé la plus nette. Les autres sont mises de côté, pas effacées.</p><div class="do-l"></div>', pied: '<button type="button" class="vf-lien" data-tout>Tout remettre</button><button type="button" class="btn primary" data-ok>C\'est bon</button>' });
  const img = p => `<img src="${X().thumbUrl(p)}" alt="">`;
  const des = () => { const l = doublesDuLot(id), d = douteuses(id); if (!l.length && !d.length) return v.fermer(); v.$('.muted').hidden = v.$('[data-tout]').hidden = !l.length; v.$('.do-l').innerHTML = d.map(([, a, b], k) => `<div class="do-p"><figure>${img(a)}</figure><figure>${img(b)}</figure><span><b>La même photo ?</b></span><button type="button" class="btn" data-d="${k}" data-r="1">Oui, enlever l'autre</button><button type="button" class="btn" data-d="${k}">Non</button></div>`).join('') + l.map(p => `<div class="do-p"><figure>${img(X().photoParId(p.replacedBy))}<figcaption>Gardée</figcaption></figure><figure class="cote">${img(p)}<figcaption>De côté</figcaption></figure><button type="button" class="btn" data-id="${esc(p.id)}">Remettre</button></div>`).join(''); };
  v.$('.do-l').onclick = async e => { const b = e.target.closest('button'); if (!b) return; b.disabled = true;
    if (b.dataset.d) { const [i, a, x] = douteuses(id)[b.dataset.d] || []; if (x && b.dataset.r) { i.photoIds = i.photoIds.filter(y => y !== x.id); await X().db.put('items', i); await ecarter(x, a); } else if (x) { x.pasDouble = true; await mettre(x); } X().render(); return des(); } await rendre(X().photoParId(b.dataset.id)); X().render(); des(); };
  v.$('[data-tout]').onclick = async () => { for (const p of doublesDuLot(id)) await rendre(p); X().render(); v.fermer(); toast('Toutes les photos sont remises.'); };
  v.$('[data-ok]').onclick = () => { noter(id); v.fermer(); }; des();
}
const noter = id => { const o = vus(); o[id] = doublesDuLot(id).length; localStorage.setItem(VUS, JSON.stringify(o)); majDoubles(); };

// ---------- Deux articles qui se ressemblent ----------
const trouves = new Map(), cles = new Map(); let cherche = 0;
const fiche = i => ({ taille: i.fields.taille_wl || i.fields.taille_fr || i.fields.taille, marque: i.fields.marque, titre: i.fields.titre, prix: Number(i.prixVente || i.fields.prix_conseille) || 0 });
const separes = (a, b) => (a.pasPareil || []).includes(b.id) || (b.pasPareil || []).includes(a.id);
async function chercherArticles(id) {
  const l = itemsDe(id).filter(i => modifiable(i) && i.photoIds.length).sort((a, b) => a.createdAt - b.createdAt), out = []; let t = performance.now();
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const a = l[i], b = l[j]; if (separes(a, b)) continue; let r = '';
    // une photo pareille dans les deux articles ; sinon, une fois écrits : même marque, même taille, presque le même titre
    for (const p of X().originauxDe(a)) { for (const q of X().originauxDe(b)) if (reprise(await pareilles(p, q))) { r = 'Une photo est la même dans les deux.'; break; } if (r) break; }
    if (!r && a.fields.titre && b.fields.titre && a.fields.marque && semblables(fiche(a), fiche(b))) r = 'Même marque, même taille, presque le même titre.';
    if (r) out.push({ a: a.id, b: b.id, r }); if (performance.now() - t > 40) { await souffle(); t = performance.now(); }
  }
  trouves.set(id, out);
}
const semblablesDe = id => (trouves.get(id) || []).filter(x => { const a = X().itemParId(x.a), b = X().itemParId(x.b); return a && b && modifiable(a) && modifiable(b) && !separes(a, b); });
export function ouvrirSemblables(id) {
  const v = modal({ titre: 'Le même article, ou deux ?', classe: 'doubles', corps: '<div class="do-l"></div>' });
  const carte = i => `<div class="do-a"><div>${photosDe(i).slice(0, 4).map(p => `<img src="${X().thumbUrl(p)}" alt="">`).join('')}</div><b>${esc(i.fields.titre || i.apercu || 'Article')}</b></div>`;
  const des = () => { const l = semblablesDe(id); if (!l.length) return v.fermer(); v.$('.do-l').innerHTML = l.map((x, k) => `<div class="do-s"><small>${x.r}</small><div class="do-2">${carte(X().itemParId(x.a))}${carte(X().itemParId(x.b))}</div><span><button type="button" class="btn" data-k="${k}" data-r="meme">C'est le même</button><button type="button" class="btn" data-k="${k}" data-r="deux">J'en ai deux</button></span></div>`).join(''); };
  v.$('.do-l').onclick = async e => {
    const b = e.target.closest('[data-k]'); if (!b) return; const x = semblablesDe(id)[b.dataset.k], a = x && X().itemParId(x.a), c = x && X().itemParId(x.b); if (!c) return des(); v.$$('.do-l button').forEach(y => { y.disabled = true; });
    if (b.dataset.r === 'deux') { a.pasPareil = [...(a.pasPareil || []), c.id]; await X().db.put('items', a); }
    else { const [g, p] = c.fields.titre && !a.fields.titre ? [c, a] : [a, c]; await deplacerIci([...p.photoIds], g); await dansArticle(g); X().render(); } // « Annuler » remet les deux articles
    des(); majDoubles();
  }; des();
}

// ---------- Ce qui s'affiche dans le lot ----------
export function majDoubles() {
  if (enGlisse()) return void setTimeout(majDoubles, 500); // rien ne bouge sous la souris pendant qu'on déplace une photo
  let b = $('#lotDoubles'); if (!b) { const p = $('#prepPhotos'); if (!p) return; b = document.createElement('section'); b.id = 'lotDoubles'; b.hidden = true; p.before(b); b.onclick = clic; }
  const l = lotActuel(), ici = !!l && !l.virtuel && !$('#vLot').hidden, n = ici ? doublesDuLot(l.id).length : 0, d = ici ? douteuses(l.id).length : 0, s = ici ? semblablesDe(l.id).length : 0;
  const h = (d && !(n && vus()[l.id] !== n) ? `<div><span><b>${plur(d, 'photo')} peut-être en double</b></span><button type="button" class="btn" data-a="voir">Voir</button></div>` : n && vus()[l.id] !== n ? `<div><span><b>${plur(n, 'photo')} en double</b> ${n > 1 ? 'mises' : 'mise'} de côté</span><button type="button" class="btn" data-a="voir">Voir</button><button type="button" class="vf-lien" data-a="ok">C'est bon</button></div>` : '')
    + (s ? `<div><span><b>${s > 1 ? `${2 * s} articles` : '2 articles'} se ressemblent beaucoup</b></span><button type="button" class="btn" data-a="comparer">Comparer</button></div>` : '');
  if (b.hidden !== !h) b.hidden = !h; if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; }
  if (ici) guetter(l.id);
}
const clic = e => { const a = e.target.closest('button')?.dataset.a, id = lotActuel()?.id; if (a === 'voir') ouvrirDoubles(id); else if (a === 'ok') noter(id); else if (a === 'comparer') ouvrirSemblables(id); };
// Les articles du lot ont changé : chercher à nouveau, une fois les choses calmées
function guetter(id) {
  const cle = itemsDe(id).filter(aFaire).map(i => i.id + i.photoIds.length + (i.fields.titre || '') + (i.fields.taille_fr || i.fields.taille || '')).join('|'); if (cles.get(id) === cle) return;
  clearTimeout(cherche); cherche = setTimeout(async () => { cles.set(id, cle); await guerir(); await chercherArticles(id).catch(console.warn); majDoubles(); }, 900);
}
// « Annuler » a remis dans son article une photo mise de côté entre-temps
async function guerir() { for (const p of X().photos) if (p.double && p.itemId && X().itemParId(p.itemId)?.photoIds.includes(p.id)) { delete p.double; delete p.replacedBy; await mettre(p); } }
export function initDoubles() {
  const h = C.ctx.hooks, avant = h.afterRender; h.doublesAvant = lot => avantTri(lot || 'lot1'); h.doublesApres = lot => chercherPhotos(lot || 'lot1');
  h.afterRender = (...a) => { avant?.(...a); setTimeout(majDoubles); };
}
