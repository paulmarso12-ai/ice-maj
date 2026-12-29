// Site ICE : l'écran entre le dépôt des photos et l'écriture des annonces. ICE range les photos par article pendant que tu réponds ;
// une seule question est obligatoire, et cliquer trop tôt n'est pas une erreur : ta réponse lance l'écriture.
import { cube } from './glace.js';
import { C, S, sauver, lotActuel, compter, itemsDe, libresDe, photosDe } from './v7/etat.js';
import { demander, toast, esc } from './v7/ui.js';
import { glisser, enGlisse } from './glisser.js';
import { deplacerIci, nouvelArticle } from './v7/articles.js';
import { templateDe, editerTemplate } from './v7/templates.js';
const $ = s => document.querySelector(s), MAX = 48;
const envois = new Map(); // lot → { n, total, fini, texte }
const attente = new Map(); // lot → imports qui attendent le feu vert
const rangement = new Map(); // lot → photos en train d'être rangées par article
const lances = new Set(), armes = new Set(), annules = new Set(); // lancé ; lancé dès la réponse ; envoi annulé
const petites = new Map(); // lot → alerte « photos trop petites » : texte, ou '' si vérifié ou accepté
let passage = 0, dessine = '', compteur = 0;
const pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;
const repondu = () => (S().lotQ?.genres || []).length > 0;
const enPreparation = id => { const c = compter(id); return c.analyse === c.total; }; // rien d'écrit dans ce lot

export function initPreparer() {
  const h = C.ctx.hooks, importer = h.importProgress, avant = h.avantAnalyse, rendu = h.afterRender, change = h.lotQChange;
  const b = document.createElement('div'); b.id = 'prepBar'; b.hidden = true;
  b.innerHTML = '<div><span class="pb-g"></span><span class="pb-n"><b></b><small></small></span><span class="pb-t" role="status"></span><button type="button" class="vf-lien" data-annuler>Annuler</button><button type="button" class="btn primary"></button></div>';
  $('header').after(b); b.querySelector('.primary').onclick = lancer; b.querySelector('[data-annuler]').onclick = annuler;
  const g = document.createElement('div'); g.id = 'prepPhotos'; $('#uploadBar').before(g);
  // articles déjà rangés : on corrige ICE à la main avant qu'il écrive
  glisser(g, { boite: '.pp-a', neuf: '.pp-neuf', deposer: ({ ids, article, ref }) => { const id = lotActuel()?.id, i = article && C.ctx.itemParId(article); if (!id || lances.has(id)) return; return i ? deplacerIci(ids, i, ref) : article === null && nouvelArticle(ids, id, { sansEcrire: true }); } });
  const a = document.createElement('div'); a.id = 'prepPetites'; a.hidden = true; a.setAttribute('role', 'alert'); g.after(a);
  a.onclick = e => { const x = e.target.closest('button'), id = lotActuel()?.id; if (!x) return; petites.set(id, ''); 'non' in x.dataset ? vider(id) : majPreparer(); };
  const arme = document.createElement('p'); arme.id = 'prepArme'; arme.hidden = true; arme.innerHTML = '<b>Ta réponse lance l\'écriture.</b> <button type="button" class="vf-lien">Ne pas lancer</button>'; $('#blocGenres h2').after(arme);
  arme.querySelector('button').onclick = () => { armes.delete(lotActuel()?.id); clearTimeout(compteur); majPreparer(); };
  // « Enregistré » à côté de la question qu'on vient de changer
  const note = e => { const q = e.target.closest('.bloc')?.querySelector('h2'); if (!q || !document.body.classList.contains('lot-prep')) return; q.querySelector('.enr')?.remove(); const s = document.createElement('span'); s.className = 'enr'; s.textContent = '✓ Enregistré'; q.append(s); setTimeout(() => s.remove(), 1800); };
  $('#lotQ').addEventListener('change', note); $('#lotQ').addEventListener('click', e => e.target.closest('.chips button') && note(e));

  h.importAnnule = id => annules.has(id);
  h.importProgress = (n, total, fini, texte) => {
    const id = lotActuel()?.id;
    if (annules.has(id)) return;
    if (!total || !id || !enPreparation(id)) return importer(n, total, fini, texte);
    if (!envois.has(id)) { lances.delete(id); petites.delete(id); }
    envois.set(id, { n, total, fini, texte }); majPreparer();
  };
  h.avantAnalyse = async (n, id, source) => {
    const ici = !$('#vLot').hidden && lotActuel()?.id === id, prep = enPreparation(id);
    envois.delete(id);
    if (annules.has(id)) { annules.delete(id); await effacer(id); return false; }
    if (!prep || (source === 'telephone' && !ici)) return avant(n, id, source);
    ranger(id); regarder(id);
    if (!lances.has(id)) { const p = new Promise(ok => attente.set(id, [...(attente.get(id) || []), ok])); majPreparer(); if (!await p) return false; }
    await rangement.get(id); return true;
  };
  h.afterRender = (...a) => { rendu(...a); majPreparer(); };
  h.lotQChange = async (...a) => {
    await change(...a); const id = lotActuel()?.id; clearTimeout(compteur);
    if (armes.has(id) && repondu()) compteur = setTimeout(() => { if (armes.has(id) && repondu() && lotActuel()?.id === id) partir(id); }, 1100); // le temps d'en cocher une deuxième
    majPreparer();
  };
}

// Les photos sont rangées tout de suite, sans attendre la réponse. Un raté n'est pas grave : le rangement reprend au lancement.
function ranger(id) {
  const p = (rangement.get(id) || Promise.resolve()).then(() => C.ctx.avecVerrou(() => C.ctx.grouperTout(id), true)).catch(e => console.warn('rangement', e))
    .finally(() => { if (rangement.get(id) === p) { rangement.delete(id); if (!lances.has(id)) C.ctx.hooks.travail?.({ etat: 'fini' }); } majPreparer(); });
  rangement.set(id, p); majPreparer();
}
// Une photo de moins de 900 pixels ne laisse pas lire les étiquettes : le dire avant d'écrire
async function regarder(id) {
  if (petites.has(id)) return; petites.set(id, '');
  const ph = C.ctx.photos.filter(p => p.lotId === id), pas = Math.max(1, Math.floor(ph.length / 16)); let vues = 0, trop = 0, ex = '';
  for (let k = 0; k < ph.length; k += pas) { try { const m = await createImageBitmap(ph[k].blob); vues++; if (Math.max(m.width, m.height) < 900) { trop++; ex = `${m.width} × ${m.height}`; } m.close(); } catch {} }
  if (vues && trop / vues >= 0.5) { petites.set(id, ex); majPreparer(); }
}

function lancer() {
  const l = lotActuel(); if (!l) return;
  if (!repondu()) { armes.add(l.id); majPreparer(); const q = $('#blocGenres'); q.scrollIntoView({ block: 'center', behavior: 'smooth' }); q.classList.remove('ici'); void q.offsetWidth; q.classList.add('ici'); return; }
  partir(l.id);
}
async function partir(id) {
  armes.delete(id); lances.add(id); petites.set(id, ''); scrollTo({ top: 0, behavior: 'smooth' }); majPreparer();
  const l = attente.get(id); attente.delete(id);
  if (l) return l.forEach((ok, n) => ok(!n)); // un seul lance l'écriture, elle prend tout le lot
  if (!envois.has(id)) { await rangement.get(id); C.ctx.busy(null, () => C.ctx.travailler(id)); } // page rechargée entre-temps
}
async function annuler() { const id = lotActuel()?.id; if (id && await demander('Annuler cet envoi ?', 'Les photos sont retirées de ce lot. Celles de ton ordinateur ne bougent pas.', 'Retirer les photos', 'Continuer', true)) vider(id); }
async function vider(id) {
  if (envois.has(id) && !envois.get(id).fini) annules.add(id); // l'envoi en cours s'arrête, puis efface ce qui est entré
  envois.delete(id); armes.delete(id); lances.delete(id); const l = attente.get(id); attente.delete(id);
  await rangement.get(id); await effacer(id); l?.forEach(ok => ok(false)); toast('Photos retirées.');
}
async function effacer(id) {
  if (!enPreparation(id)) return; const { db } = C.ctx, its = itemsDe(id), ids = new Set([...its.flatMap(i => i.photoIds), ...libresDe(id).map(p => p.id)]);
  for (const p of ids) await db.del('photos', p); for (const i of its) await db.del('items', i.id);
  C.ctx.photos = C.ctx.photos.filter(p => !ids.has(p.id)); C.ctx.items = C.ctx.items.filter(i => !its.includes(i)); petites.delete(id); C.ctx.render();
}

// L'annonce telle qu'elle sera écrite : ton modèle, sur ta dernière annonce
function apercu() {
  const b = $('#prepModele'); if (!b) return;
  const i = C.ctx.items.filter(x => x.fields?.titre && x.fields.description).at(-1), t = templateDe(i?.fields || {});
  b.querySelector('.pm').innerHTML = i ? `<b>${esc(i.fields.titre)}</b><p>${esc(i.fields.description.split('\n').slice(0, 5).join('\n'))}</p>` : '<b>Jean Levi\'s 501 Homme Bleu W32 L34</b><p>Taille W32 L34\nTrès bon état\nEnvoi rapide et soigné</p>';
  b.querySelector('small').textContent = t?.nom || ''; b.querySelector('button').onclick = () => editerTemplate(t?.id || 'base');
}

export async function majPreparer() {
  if (enGlisse(majPreparer)) return;
  const tour = ++passage, l = lotActuel(), ici = !$('#vLot').hidden && !$('#tab-annonces').hidden;
  const c = l && !l.virtuel && ici ? compter(l.id) : null, e = l && envois.get(l.id);
  let on = !!c && enPreparation(l.id) && (!!c.total || !!c.libres || !!e) && !(lances.has(l.id) && !e);
  if (on && !e && !attente.has(l.id)) on = !(await C.ctx.chaineGet()).lots.includes(l.id);
  if (tour !== passage) return;
  document.body.classList.toggle('lot-prep', on); $('#prepBar').hidden = !on;
  if (!on) { dessine = ''; return; }
  $('#lotQ').open = true;
  const ph = C.ctx.photos.filter(p => !p.replacedBy && (p.lotId === l.id || itemsDe(l.id).some(i => i.photoIds.includes(p.id)))).sort((a, x) => a.order - x.order);
  const n = ph.length, total = Math.max(e && !e.fini ? n - (e.n || 0) + e.total : 0, n), r = repondu(), attend = lances.has(l.id), arme = armes.has(l.id), envoi = e && !e.fini, range = rangement.has(l.id), prets = !envoi && !range && c.total && !c.libres;
  const b = $('#prepBar'), fait = total ? Math.round(n / total * 100) : 0, articles = pl(c.total, 'article');
  b.querySelector('.pb-n b').textContent = envoi ? `${n}/${pl(total, 'photo')}` : pl(total, 'photo');
  b.querySelector('.pb-n small').textContent = envoi ? 'Garde cette page ouverte' : prets ? `✓ ${articles}` : '';
  if (b.dataset.fait !== String(fait)) { b.dataset.fait = fait; b.querySelector('.pb-g').innerHTML = cube(fait / 100); }
  b.querySelector('.pb-t').innerHTML = attend || arme && r ? 'Ça démarre…' : !r ? '<span class="q">Encore 1 question</span>' : range ? '<i class="tourne"></i>ICE range tes photos par article…' : esc(e?.texte || '');
  const bt = b.querySelector('.primary'); bt.textContent = attend ? 'Ça démarre…' : envoi ? 'Écrire après l\'envoi' : prets ? (c.total > 1 ? `Écrire les ${c.total} annonces` : 'Écrire l\'annonce') : 'Écrire les annonces'; bt.disabled = attend; bt.classList.toggle('pale', !r || !!envoi);
  b.querySelector('[data-annuler]').hidden = attend;
  $('#blocGenres .arep').hidden = r; $('#prepArme').hidden = !arme || attend;
  const px = petites.get(l.id), a = $('#prepPetites'); if (a.hidden !== !px) a.hidden = !px; // réécrire la même valeur relancerait l'observateur de la page
  if (px) a.innerHTML = `<div><b>Tes photos sont petites (${esc(px)})</b><p>ICE lira mal les étiquettes. Si tu les as reçues par message, reprends plutôt les originales.</p></div><span><button type="button" class="btn" data-non>Reprendre les originales</button><button type="button" class="vf-lien" data-oui>Continuer quand même</button></span>`;
  const arts = prets && !attend ? itemsDe(l.id).sort((x, y) => x.createdAt - y.createdAt) : null, cle = `${l.id}|${n}|${total}|${arts ? arts.map(i => i.photoIds.join()).join('/') : ''}`; if (cle === dessine) return; dessine = cle; apercu();
  $('#prepPhotos').classList.toggle('ranges', !!arts);
  if (arts) { $('#prepPhotos').innerHTML = `<p>ICE a rangé tes photos par article. Glisse une photo pour changer l'ordre ou la mettre dans un autre article.</p><div>${arts.map((i, k) => `<div class="pp-a" data-id="${esc(i.id)}"><em>${k + 1}</em>${photosDe(i).map(p => `<span draggable="true" data-pid="${esc(p.id)}"><img src="${C.ctx.thumbUrl(p)}" alt="" loading="lazy"></span>`).join('')}</div>`).join('')}<div class="pp-neuf">Nouvel article</div></div>`; return; }
  const cases = Math.min(total, MAX), ordre = ph.map(p => [p, '']);
  $('#prepPhotos').innerHTML = Array.from({ length: cases }, (_, i) => ordre[i] ? `<span class="${ordre[i][1] ? 'debut' : ''}"><img src="${C.ctx.thumbUrl(ordre[i][0])}" alt="Photo ${i + 1}">${ordre[i][1] ? `<em>${ordre[i][1]}</em>` : ''}</span>` : `<span>${i + 1}</span>`).join('') + (total > cases ? `<span class="reste">+ ${total - cases}</span>` : '');
}
