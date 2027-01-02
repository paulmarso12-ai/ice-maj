// ICE v7.0 – photos : pivoter, ranger (face, dos, étiquettes…), ajouter, et fenêtres « Améliorer » / « Portée »
import { C, S, sauver, photosDe } from './etat.js';
import { modal, esc, toast, pivoter, oublierUrl, plur, send } from './ui.js';
import { rangerPhotos, FONDS, DECORS, vueDuRole } from '../lib/ai.js';
import { rangerSelonOrdre } from '../ajouts.js';
import { ouvrirPortee } from '../portee.js';
import { TEXTE_PREMIUM } from '../lib/serveur.js';
import { photosParGemini } from '../lib/serveur.js';

const X = () => C.ctx;

export async function pivoterPhoto(p, quarts = 1) {
  if (!p) return;
  p.blob = await pivoter(p.blob, quarts, 1600, 0.92);
  p.thumb = await pivoter(p.thumb || p.blob, quarts, 256, 0.75);
  oublierUrl(p, X().urls);
  await X().db.put('photos', p);
}

export async function rangerPhotosItem(it) {
  const ph = photosDe(it); if (ph.length < 2) { toast('You need at least 2 photos.'); return; }
  X().status('ICE is arranging the photos (front, back, labels, details)…');
  const { ordre, roles, rolesPhoto = [] } = await rangerPhotos(S(), ph.map(p => p.blob), t => X().status(t));
  // v7.4.1 : le rangement repère aussi le devant et le dos (repère Face / Dos sous les photos), sauf ce que tu as corrigé toi-même
  for (let n = 0; n < ph.length; n++) { const v = vueDuRole(rolesPhoto[n]); if (!v || ph[n].vueV === 2 || ph[n].generated || ph[n].vueSrc === 'main') continue; ph[n].vue = v; ph[n].vueSrc = 'ia'; ph[n].vueIndice = String(rolesPhoto[n]).slice(0, 60); await X().db.put('photos', ph[n]).catch(() => {}); }
  const ids = ordre.map(n => ph[n].id); for (const id of it.photoIds) if (!ids.includes(id)) ids.push(id);
  it.photoIds = ids; if (S().rangerPhotos) rangerSelonOrdre(it); await X().db.put('items', it); X().status(''); X().render();
  toast(`Photos arranged: ${roles.slice(0, 4).join(', ')}${roles.length > 4 ? '…' : ''}`);
}

let heic;
export async function ajouterPhotosItem(it, files) {
  const l = [...files].filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)); let k = 0;
  for (const f of l) {
    X().status(`Adding the photos… ${++k}/${l.length}`);
    let src = f;
    if (/\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/i.test(f.type)) { heic ??= await import('../lib/heic-to.js'); src = await heic.heicTo({ blob: f, type: 'image/jpeg', quality: 0.92 }); }
    const p = { id: X().uid(), name: f.name, blob: await X().resize(src, 1600, 0.9), thumb: await X().resize(src, 256, 0.75), itemId: it.id, order: Date.now() + k, lotId: it.lotId };
    await X().db.put('photos', p); X().photos.push(p); it.photoIds.push(p.id);
  }
  await X().db.put('items', it); X().status(''); X().render();
}

// v8.9.8 : deux voies côte à côte : la gratuite (site de Gemini), et celle d'ICE, visible mais fermée jusqu'à l'abonnement
export const voiesPhotos = () => `<div class="voies"><div class="voie on"><b>Free, with Gemini</b><small>ICE prepares everything. You click “Send”, then “Ajouter dans ICE”.</small></div><div class="voie ferme" aria-disabled="true" title="Not available for now"><b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Fast, with ICE</b><small>Not available. Coming soon, with the subscription.</small></div></div>`;
// ---------- Améliorer / Portée ----------
const PERSONNES = [['auto', 'Depending on the item'], ['femme', 'Women'], ['homme', 'Men'], ['fille', 'Girls'], ['garcon', 'Boys']];
export function ouvrirRetouche(it, mode) {
  if (mode === 'portee' && ouvrirPortee(it)) return;
  const st = S(), opt = { ...(st.imageOptions?.[mode] || {}) }, srv = X().modeIA?.(st) === 'serveur';
  // v7.3.1 : avec l'IA d'ICE, la photo se fait directement (aucun onglet) ; le site Gemini n'est proposé qu'une fois les photos IA du jour utilisées
  const reste = srv ? X().restePhotos?.() : null, epuise = !!reste && !reste.n;
  if (reste?.premium) { toast(TEXTE_PREMIUM); return; } // v7.3.3 : pas d'onglet Gemini proposé à la place
  const gem = photosParGemini(st); // v8.9.8
  let moteur = gem ? 'api' : srv ? (epuise ? 'site' : 'api') : (st.imageMoteur || 'site');
  const orig = X().originauxDe?.(it) || photosDe(it).filter(p => !p.generated); // v7.4.1 : y compris celles remplacées par une photo IA (pour la refaire)
  if (!orig.length) { toast('Add a photo to this listing first.'); return; }
  const choisies = new Set([orig[0].id]);
  if (st.imageDemander === false) return lancer(it, mode, opt, srv ? 'api' : moteur, [...choisies]);
  const puce = p => X().vueChip?.(p, X().vueDevinee?.(it, p)) || ''; // v7.4.1 : repère Face / Dos / Détail, un clic le change
  const v = modal({ titre: mode === 'portee' ? 'Worn photo' : '✨ Improve the photo', classe: 'retouche', corps: `
    <div class="lbl">WHICH PHOTOS?</div>
    <div class="rt-ph">${orig.map(p => `<label class="${choisies.has(p.id) ? 'on' : ''}"><input type="checkbox" data-id="${esc(p.id)}" ${choisies.has(p.id) ? 'checked' : ''}><img src="${X().thumbUrl(p)}" alt=""><span class="rt-vue">${puce(p)}</span></label>`).join('')}</div>
    <p class="rt-note" id="rtVues">${orig.some(p => !p.vue) ? 'ICE is looking at the front and back of each photo (pockets, fly, buttons)…' : 'Front or back: ICE recognised it on each photo (pockets, fly, buttons). Click a marker to correct it.'}</p>
    <p class="muted">Keep the photos of labels and flaws as they are.</p>
    ${mode === 'ameliorer' ? `<div class="lbl">BACKGROUND</div><div class="chips one" data-o="fond">${Object.entries(FONDS).map(([k, f]) => `<button type="button" data-v="${k}">${esc(f.label)}</button>`).join('')}</div>`
      : `<div class="lbl">PERSON</div><div class="chips one" data-o="personne">${PERSONNES.map(([k, l]) => `<button type="button" data-v="${k}">${l}</button>`).join('')}</div><div class="lbl">SETTING</div><div class="chips one" data-o="decor">${Object.entries(DECORS).map(([k, f]) => `<button type="button" data-v="${k}">${esc(f.label)}</button>`).join('')}</div>`}
    <details ${opt.perso ? 'open' : ''}><summary>Customise</summary><textarea id="rtPerso" rows="2" placeholder="E.g. warmer light, garment a bit more centred">${esc(opt.perso || '')}</textarea></details>
    ${gem ? `<div class="lbl">WITH</div>${voiesPhotos()}<input type="radio" name="rtM" value="api" checked hidden>` : srv ? (epuise ? `<div class="lbl">WITH</div><p class="rt-reste">${esc(X().texteRestePhotos?.() || '')}.</p>
    <label class="radio"><input type="radio" name="rtM" value="site" checked> <b>Gemini, the website (free)</b> · ICE opens it in a background tab, with your Google account, about 1 min per photo. Otherwise, wait until midnight.</label>`
      : `<p class="rt-reste">✨ Done by ICE's AI: nothing to open, a few seconds per photo${reste ? ` · <b data-reste-photos data-reste-court>${esc((X().texteRestePhotos?.() || '').replace(/^📸 /, ''))}</b>` : ''}</p><p class="rt-trop" id="rtTrop" hidden></p><input type="radio" name="rtM" value="api" checked hidden>`)
    : `<div class="lbl">WITH</div><label class="radio"><input type="radio" name="rtM" value="site" ${moteur === 'site' ? 'checked' : ''}> <b>Gemini, the website (free)</b> · ICE opens it in the background with your Google account, about 1 min per photo</label>
    <label class="radio"><input type="radio" name="rtM" value="api" ${moteur === 'api' ? 'checked' : ''}> <b>Gemini API (paid)</b> · faster, about 3 to 5 cents per photo (Google billing must be enabled)</label>`}
    <p class="fid">The garment's colour, shape and flaws never change: that's the rule given to the AI. Check the result anyway (the original is kept, ↩️ to restore it).</p>
    <label><input type="checkbox" id="rtPlus"> Don't ask me again (keep these choices)</label>`,
    pied: '<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" id="rtGo">Start</button>' });
  const maj = () => { v.$$('[data-o]').forEach(c => c.querySelectorAll('button').forEach(b => b.classList.toggle('on', (opt[c.dataset.o] || (c.dataset.o === 'personne' ? 'auto' : 'interieur')) === b.dataset.v))); v.$('#rtGo').textContent = `Start (${plur(choisies.size, 'photo')})`; v.$('#rtGo').disabled = !choisies.size;
    const w = v.$('#rtTrop'); if (w) { const trop = !!reste && !epuise && choisies.size > reste.n; w.hidden = !trop; if (trop) w.textContent = `You have ${plur(reste.n, "AI photo", "AI photos")} left today: ICE will only do ${reste.n > 1 ? 'les ' + reste.n + ' first ones' : 'the first one'}.`; } };
  v.$$('[data-o]').forEach(c => c.onclick = e => { const b = e.target.closest('button'); if (!b) return; opt[c.dataset.o] = b.dataset.v; maj(); });
  v.$$('.rt-ph input').forEach(c => c.onchange = () => { c.checked ? choisies.add(c.dataset.id) : choisies.delete(c.dataset.id); c.closest('label').classList.toggle('on', c.checked); maj(); });
  v.$('[data-x]').onclick = () => v.fermer();
  v.$('#rtGo').onclick = async () => {
    opt.perso = v.$('#rtPerso').value.trim(); moteur = v.$('input[name="rtM"]:checked').value;
    await sauver({ imageOptions: { ...(S().imageOptions || {}), [mode]: opt }, ...(srv ? {} : { imageMoteur: moteur }), ...(v.$('#rtPlus').checked ? { imageDemander: false } : {}) }); // v7.3.1 : le site n'est jamais gardé par défaut avec l'IA d'ICE
    v.fermer(); lancer(it, mode, opt, moteur, [...choisies]);
  };
  maj();
  if (orig.some(p => !p.vue)) X().assurerVues?.(it).then(() => { // v7.4.1 : les repères se mettent à jour dès que l'IA a répondu
    if (!v.isConnected) return;
    v.$$('.rt-vue').forEach((s, k) => { if (orig[k]) s.innerHTML = puce(orig[k]); });
    const n = v.$('#rtVues'); if (n) n.textContent = orig.every(p => p.vue) ? 'Front or back: ICE recognised it on each photo (pockets, fly, buttons). Click a marker to correct it.' : 'Front or back: check the markers (one click to correct).';
  }).catch(() => { const n = v.$('#rtVues'); if (n) n.textContent = 'Front or back: check the markers (one click to correct).'; });
}
async function lancer(it, mode, opt, moteur, ids) {
  let ph = ids.map(id => X().photoParId(id)).filter(Boolean);
  if (moteur === 'site') {
    await X().assurerVues?.(it).catch(() => {}); // v7.4.1 : devant ou dos d'après la photo, plus d'après l'ordre
    const taches = ph.map(p => { const vue = X().vueOf(it, p); return { site: true, itemId: it.id, photoId: p.id, mode, vue, options: opt, label: (it.fields.titre || 'Item') + (vue === 'dos' ? ' (back)' : vue === 'face' ? ' (front)' : '') }; });
    const r = await send({ type: 'geminiFile', taches });
    if (r?.error) { toast('⚠️ ' + r.error); return; }
    if (r?.pauseJusqua) { toast(`Gemini est en pause jusqu'à ${new Date(r.pauseJusqua).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} (limite gratuite atteinte, ou connexion Google à refaire). ${plur(taches.length, "photo is waiting", "photos are waiting")} et partira${taches.length > 1 ? 'nt' : ''} toute${taches.length > 1 ? 's' : ''} seule${taches.length > 1 ? 's' : ''} à ce moment-là.`, { ms: 9000 }); return; }
    toast(`${plur(taches.length, "photo sent", "photos sent")} to Gemini (free website), in the background. They arrive in the listing on their own (about 1 min each). Stay logged in to your Google account on gemini.google.com.`, { ms: 9000 });
    return;
  }
  const r = X().modeIA?.(S()) === 'serveur' ? X().restePhotos?.() : null; // v7.3.1 : pas plus que les photos IA qu'il reste aujourd'hui
  if (r && !r.n) ph = ph.slice(0, 1); // ICE relit le compteur et explique (ou la fait si minuit est passé)
  else if (r && ph.length > r.n) { toast(`You have ${plur(r.n, "AI photo", "AI photos")} left today: ICE is doing ${r.n > 1 ? 'les ' + r.n + ' first ones' : 'the first one'}.`); ph = ph.slice(0, r.n); }
  for (const p of ph) {
    const d = document.querySelector(`.fp[data-pid="${CSS.escape(p.id)}"]`) || document.createElement('div');
    await X().busy(null, () => X().photoTool(mode, p, d));
  }
}
