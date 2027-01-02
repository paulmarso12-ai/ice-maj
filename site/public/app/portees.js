// Site ICE : les photos faites par ICE. Une question par lot (lot.q.portees) : 'oui' = photos portées, 'ameliorer' = photos améliorées,
// 'non' = garder ses photos. Sans réponse, ICE n'en fait aucune tout seul. La vraie photo est toujours gardée et se remet d'un clic.
// Posée dans l'écran de préparation (lot.html) ; ici, pour un lot déjà commencé qui n'a pas encore de réponse.
import { C, S, lotActuel, majLot, sauver, itemsDe, photosDe, compter, libresDe } from './v7/etat.js';
import { esc, plur, toast, modal } from './v7/ui.js';
import { photoEnCours } from './prets.js';
import { geminiAuto } from './lib/serveur.js';
import { voiesPhotos } from './v7/photos.js';
const $ = s => document.querySelector(s), aFaire = i => i.status === 'brouillon' || i.status === 'prete';
const demande = m => chrome.runtime.sendMessage(m).catch(e => ({ error: e.message }));
const photosIA = () => { if (geminiAuto(S())) return true; const r = C.ctx.restePhotos?.(); return !!r && !r.premium; };
export const aRemettre = p => (p?.generated === 'portee' || p?.generated === 'ameliorer') && !!p.from && !!C.ctx.photoParId(p.from);
// Sur chaque photo : « Portée » et « Améliorer », toujours visibles ; ou le retour à la vraie photo
const TRAITS = { portee: 'M12 4a2.6 2.6 0 1 0 0 5.2A2.6 2.6 0 0 0 12 4zM6 20v-3.5a4.5 4.5 0 0 1 4.5-4.5h3a4.5 4.5 0 0 1 4.5 4.5V20', ameliorer: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8zM19 4v3M17.5 5.5h3' };
const encours = new Set(); // photos en train d'être refaites sur cette page
export function outilsPhoto(p) {
  if (aRemettre(p)) return '<button type="button" class="remettre" data-remettre>Remettre ma photo</button>';
  if (p.generated) return '';
  if (encours.has(p.id) || photoEnCours(p)) return '<span class="ph-ia fait" role="status">ICE s\'en occupe…</span>';
  return `<span class="ph-ia">${[['portee', 'Portée'], ['ameliorer', 'Améliorer']].map(([k, t]) => `<button type="button" data-photo-ia="${k}" aria-label="${k === 'portee' ? 'En faire une photo portée' : 'Améliorer cette photo'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${TRAITS[k]}"/></svg>${t}</button>`).join('')}</span>`;
}
export async function refairePhoto(p, mode) {
  if (encours.has(p.id)) return; const r = C.ctx.restePhotos?.(); if (r && !r.n) return toast(esc(C.ctx.texteRestePhotos?.() || 'Plus de photo IA aujourd\'hui.'));
  encours.add(p.id); C.ctx.render(); if (!S().retoucheAvertie) await sauver({ retoucheAvertie: true });
  try { await C.ctx.photoTool(mode, p, document.createElement('div')); toast(`${mode === 'portee' ? 'Photo portée' : 'Photo améliorée'} : c'est fait. Regarde-la bien, « Remettre ma photo » remet la tienne.`); }
  catch (e) { toast('⚠️ ' + esc(e.message || String(e))); }
  finally { encours.delete(p.id); C.ctx.status?.(''); C.ctx.render(); dispatchEvent(new Event('ice-photo-faite')); }
}
export const photosIADuLot = id => id ? itemsDe(id).filter(aFaire).flatMap(photosDe).filter(aRemettre) : [];
let apres = ''; // lot où l'on vient de garder ses photos et qui a déjà des photos faites par ICE

// ---------- Remettre la vraie photo ----------
export async function remettreOriginale(p) {
  if (!aRemettre(p)) return; const mode = p.generated, blob = p.blob, de = p.from;
  const r = await demande({ type: 'undoRetouche', photoId: p.id }); if (r?.error) return toast(esc(r.error));
  C.ctx.status?.(''); await C.ctx.load?.();
  toast('Ta photo d\'origine est remise.', { ms: 8000, action: 'Annuler', onAction: () => { const o = C.ctx.photoParId(de); if (o) C.ctx.busy(null, () => C.ctx.photoTool(mode, o, document.createElement('div'), blob)); } });
}
async function remettre(l, b) {
  let n = 0; if (b) b.disabled = true;
  for (const p of l) { if (b) b.textContent = `${n + 1}/${l.length}…`; const r = await demande({ type: 'undoRetouche', photoId: p.id }); if (r?.error) { toast(esc(r.error)); break; } n++; }
  await C.ctx.load?.(); return n === l.length;
}
export async function remettreLot(id, b) { await retirerFile(id); if (await remettre(photosIADuLot(id), b)) toast('Tes photos d\'origine sont remises.'); apres = ''; majPortees(); }
// Les photos pas encore faites de ces articles ne se font plus. Une republication en cours garde les siennes.
async function retirerFile(id, garder = () => false) {
  const ids = new Set(itemsDe(id).filter(i => aFaire(i) && !i.attenteGemini).map(i => i.id)), { gemQ } = await chrome.storage.local.get('gemQ');
  const reste = gemQ?.tasks?.filter(t => !ids.has(t.itemId) || garder(t)); if (reste && reste.length < gemQ.tasks.length) await chrome.storage.local.set({ gemQ: { ...gemQ, tasks: reste } });
}

// ---------- Le devant et le dos de chaque article du lot, en arrière-plan ----------
// item.sansPhotoIA : article décoché dans « Quels articles ? », il garde ses photos
export const voulu = i => !i.sansPhotoIA;
// Au plus une photo du devant et une du dos par article, sans celles déjà faites
function nbPhotos(i, mode) {
  const X = C.ctx, orig = X.originauxDe(i); if (!orig.some(p => X.vueOf(i, p) || p.vueDoute)) return orig.slice(0, 2).filter(p => !X.photos.some(x => x.from === p.id && x.generated === mode)).length; // pas encore regardées
  const vues = orig.map(p => X.vueOf(i, p)), f = vues.indexOf('face'), d = vues.indexOf('dos');
  return [f < 0 && d < 0 && mode === 'ameliorer' ? 0 : f, d].filter(k => orig[k] && !X.photos.some(x => x.from === orig[k].id && x.generated === mode)).length;
}
// Choisir article par article. Renvoie false si la personne ferme sans valider.
export function choisirArticles(id, v) {
  const l = itemsDe(id).filter(i => aFaire(i) && i.photoIds.length).sort((a, b) => a.createdAt - b.createdAt), mode = v === 'oui' ? 'portee' : 'ameliorer';
  if (l.length < 2) return Promise.resolve(true);
  const sel = new Set(l.filter(voulu).map(i => i.id)), nb = new Map(l.map(i => [i.id, nbPhotos(i, mode)]));
  return new Promise(res => {
    const f = modal({ titre: v === 'oui' ? 'Photos portées : quels articles ?' : 'Photos améliorées : quels articles ?', classe: 'choix-art', onClose: () => res(false),
      corps: `<div class="ca-h"><button type="button" class="btn" data-t="1">Tous</button><button type="button" class="btn" data-t="">Aucun</button></div><div class="bl-l">${l.map((i, k) => { const p = photosDe(i)[0]; return `<label class="bl-v"><input type="checkbox" value="${esc(i.id)}">${p ? `<img src="${C.ctx.thumbUrl(p)}" alt="" loading="lazy">` : '<i></i>'}<span>${esc(i.fields.titre || i.apercu || `Article ${k + 1}`)}${nb.get(i.id) ? '' : '<small>Déjà fait</small>'}</span></label>`; }).join('')}</div>`,
      pied: '<span role="status"></span><button type="button" class="btn primary" data-ok>Valider</button>' });
    const maj = () => {
      f.$$('.bl-v input').forEach(x => { x.checked = sel.has(x.value); }); const n = [...sel].reduce((a, x) => a + (nb.get(x) || 0), 0), r = C.ctx.restePhotos?.();
      f.$('.v7-mf span').innerHTML = !sel.size ? 'Coche au moins un article.' : `<b>${plur(sel.size, 'article')}</b> · ${n ? `jusqu'à ${plur(n, 'photo')}` : 'déjà fait'}${r && !r.premium ? `<br>${n > r.n ? `Il en reste ${r.n} aujourd'hui, ICE fera la suite après.` : `Il t'en reste ${r.n} aujourd'hui.`}` : ''}`;
      f.$('[data-ok]').disabled = !sel.size;
    };
    f.$('.bl-l').onchange = e => { if (e.target.checked) sel.add(e.target.value); else sel.delete(e.target.value); maj(); };
    f.$$('[data-t]').forEach(b => b.onclick = () => { sel.clear(); if (b.dataset.t) l.forEach(i => sel.add(i.id)); maj(); });
    f.$('[data-ok]').onclick = async () => { f.fermerSans(); for (const i of l) { const non = !sel.has(i.id); if (non !== !!i.sansPhotoIA) { i.sansPhotoIA = non; await C.ctx.db.put('items', i); } } res(true); };
    maj();
  });
}
// Avant l'écriture, on choisit dès que les photos sont rangées
const ranges = id => !libresDe(id).length && itemsDe(id).filter(aFaire).length > 1;
const ecrit = id => itemsDe(id).some(i => aFaire(i) && i.fields.titre);
// Depuis le menu du lot : la même chose, quelle que soit la réponse du lot
export async function demanderPhotos(v) {
  const id = lotActuel()?.id; if (!id) return; if (!photosIA()) return toast(esc(C.ctx.texteRestePhotos?.() || 'Pas de photos IA pour le moment.'));
  if (await choisirArticles(id, v)) return repondre(id, v);
}

export async function photosLot(id, mode) {
  const X = C.ctx, taches = [];
  for (const it of itemsDe(id).filter(i => aFaire(i) && voulu(i) && i.photoIds.length && !i.attenteGemini)) {
    await X.assurerVues?.(it).catch(() => {});
    const orig = X.originauxDe(it), vues = orig.map(p => X.vueOf(it, p)), devant = vues.indexOf('face'), dos = vues.indexOf('dos');
    for (const [k, vue] of [[devant < 0 && dos < 0 && mode === 'ameliorer' ? 0 : devant, devant < 0 ? null : 'face'], [dos, 'dos']]) {
      const p = orig[k]; if (!p || X.photos.some(x => x.from === p.id && x.generated === mode)) continue;
      taches.push({ itemId: it.id, photoId: p.id, mode, vue, options: mode === 'ameliorer' ? S().imageOptions?.ameliorer || {} : {}, label: (it.fields.titre || it.apercu || 'Article') + (vue === 'dos' ? ' (dos)' : ' (face)') });
    }
  }
  if (!taches.length) return { ajoutees: 0 }; const r = await demande({ type: 'geminiFile', taches }); return r?.error ? r : { ajoutees: r?.n || 0 };
}

// La réponse vient de changer, pour un lot dont les annonces sont déjà écrites
async function suite(id, v) {
  const fait = v === 'oui' ? 'portee' : v, pris = new Set(itemsDe(id).filter(i => aFaire(i) && voulu(i)).map(i => i.id)); apres = '';
  if (v !== 'oui' && v !== 'ameliorer') { const n = photosIADuLot(id).length; await retirerFile(id); apres = v === 'non' && n ? id : ''; majPortees(); return v && !apres ? toast('D\'accord, tes photos restent comme elles sont.') : null; }
  // seuls les articles cochés changent ; un article décoché ne reçoit plus ce genre de photo, mais garde le reste
  const autre = photosIADuLot(id).filter(p => p.generated !== fait && pris.has(p.itemId));
  await retirerFile(id, t => !pris.has(t.itemId) && t.mode !== fait); if (autre.length) await remettre(autre);
  const r = v === 'ameliorer' || S().autoGeminiMode === 'ameliorer' ? await photosLot(id, fait) : await demande({ type: 'geminiAuto', itemIds: [...pris], demande: true });
  toast(r?.error ? esc(r.error) : r?.ajoutees ? `C'est parti : ${v === 'oui' ? plur(r.ajoutees, 'photo portée', 'photos portées') + ' à faire' : plur(r.ajoutees, 'photo') + ' à améliorer'}.` : 'C\'est noté pour ce lot.'); majPortees();
}
async function repondre(id, v) {
  if (lotActuel()?.id !== id) return;
  await sauver({ lotQ: { ...(S().lotQ || {}), portees: v } }); await majLot(id, { q: { ...(lotActuel().q || {}), portees: v } });
  C.ctx.lotQRender?.(); majPortees(); return suite(id, v);
}
export function majPortees() {
  const q = $('#blocPhotos'), sans = !photosIA(); if (q && q.hidden !== sans) q.hidden = sans;
  let b = $('#lotPortees'); const l = lotActuel(), c = l && !l.virtuel ? compter(l.id) : null;
  if (!b) { const barre = $('#lotBar'); if (!barre) return; b = document.createElement('section'); b.id = 'lotPortees'; b.hidden = true; barre.after(b); }
  majChoix(l, q); const vo = $('#voiesLot'), vh = geminiAuto(S()) ? voiesPhotos() : ''; if (vo && vo.dataset.h !== vh) { vo.dataset.h = vh; vo.innerHTML = vh; }
  const v = S().lotQ?.portees, fin = !!l && apres === l.id && v === 'non', n = fin ? photosIADuLot(l.id).length : 0;
  const on = !!c && photosIA() && !document.body.classList.contains('lot-prep') && (fin ? n > 0 : !v && itemsDe(l.id).some(aFaire));
  if (b.hidden !== !on) b.hidden = !on; if (!on) return;
  const h = fin ? `<b>ICE a déjà refait ${plur(n, 'photo')} dans ce lot</b><span><button type="button" class="btn primary" data-remettre>Remettre mes photos</button><button type="button" class="vf-lien" data-garder>Les garder</button></span>`
    : '<b>Qu\'est-ce qu\'ICE fait de tes photos ?<small>Sans réponse, elles restent comme elles sont.</small></b><span><button type="button" class="btn" data-v="oui">Photos portées</button><button type="button" class="btn" data-v="ameliorer">Photos améliorées</button><button type="button" class="btn" data-v="non">Garder mes photos</button></span>';
  if (b.dataset.h === h) return; b.dataset.h = h; b.innerHTML = h;
  b.onclick = e => { const x = e.target.closest('button'), id = lotActuel()?.id; if (!x || !id) return; if (x.dataset.v === 'non') repondre(id, 'non'); else if (x.dataset.v) choisirArticles(id, x.dataset.v).then(ok => ok && repondre(id, x.dataset.v)); else if ('remettre' in x.dataset) remettreLot(id, x); else { apres = ''; majPortees(); } };
}
// Sous les trois choix : pour quels articles
function majChoix(l, q) {
  let c = $('#choixArts'); if (!q) return; if (!c) { c = document.createElement('p'); c.id = 'choixArts'; q.querySelector('.chips').after(c); }
  const v = S().lotQ?.portees, on = !!l && !l.virtuel && (v === 'oui' || v === 'ameliorer'), its = on ? itemsDe(l.id).filter(aFaire) : [], n = its.filter(voulu).length;
  const h = !on ? '' : ranges(l.id) ? `<b>${n === its.length ? 'Tous les articles' : `${plur(n, 'article')} sur ${its.length}`}</b><button type="button" class="btn">Choisir les articles</button>` : libresDe(l.id).length ? 'Tu pourras choisir les articles dès qu\'ICE les a rangés.' : '';
  if ((c.dataset.h || '') === h) return; c.dataset.h = h; c.innerHTML = h;
  const b = c.querySelector('button'); if (b) b.onclick = async () => { const id = lotActuel()?.id, r = S().lotQ?.portees; if (await choisirArticles(id, r)) { if (ecrit(id)) await suite(id, r); majPortees(); } };
}
export function initPortees() {
  const h = C.ctx.hooks, avant = h.afterRender, change = h.lotQChange; h.photosLot = photosLot;
  h.afterRender = (...a) => { avant?.(...a); setTimeout(majPortees); };
  h.lotQChange = async (...a) => { const l = lotActuel(), v = l?.q?.portees || ''; await change?.(...a); majPortees(); const n = S().lotQ?.portees || ''; if (!l || l.virtuel || n === v || lotActuel()?.id !== l.id) return;
    const deja = ecrit(l.id), choix = n === 'oui' || n === 'ameliorer', ok = !choix || !ranges(l.id) || await choisirArticles(l.id, n);
    if (!deja) return majPortees(); // avant l'écriture : fermer sans valider garde le choix précédent des articles
    if (ok) return suite(l.id, n).catch(console.error);
    await sauver({ lotQ: { ...(S().lotQ || {}), portees: v } }); await majLot(l.id, { q: { ...(lotActuel().q || {}), portees: v } }); C.ctx.lotQRender?.(); majPortees(); };
  // le nombre de photos IA du jour arrive après l'affichage
  C.ctx.majEtatIA?.().then(majPortees).catch(() => {}); chrome.storage.onChanged.addListener(ch => { if (ch.iceServeurEtat) setTimeout(majPortees); });
}
