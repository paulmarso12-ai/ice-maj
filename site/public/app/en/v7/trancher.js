// « Vérifier » : toutes les questions du lot à la suite, en plein écran. Une réponse amène la question suivante,
// la dernière réponse d'un article amène l'article suivant, sans jamais repasser par la liste.
import { C, itemsDe, lotActuel, etape, photosDe, compter, COULEURS, COUL_HEX } from './etat.js';
import { modal, esc, euro, grandeUrl, toast, plur } from './ui.js';
import { grilleTailles } from '../lib/tpl.js';
import { pivoterPhoto } from './photos.js';
import { apresChangement } from './templates.js';
import { choisirTaille, ouvrirFiche, ficheOuverte } from './fiche.js';
import { ouvrirPublication } from './publier.js';
import { aPublier, nbAPublier, texteBouton, aRegarder } from '../prets.js';
import { defautDe } from '../ajouts.js';
import { garder, separer, supprimer, tailleDe, chemin, vu } from './articles.js';

const X = () => C.ctx, pause = ms => new Promise(r => setTimeout(r, ms));
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sans = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const IC = { gauche: 'M15 5l-7 7 7 7', droite: 'M9 5l7 7-7 7', g: 'M4 9h10a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4', d: 'M20 9H10a5 5 0 0 0 0 10h3M20 9l-4-4M20 9l-4 4', loupe: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M11 8v6M8 11h6', ok: 'M5 12.5l4.5 4.5L19 7' };
const ic = k => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
const CHAMP = { 'Taille ?': 'taille', 'Marque ?': 'marque', 'Modèle ?': 'modele', 'Photos ?': 'groupe' };

export function ouvrirTrancher(ids = []) {
  const lot = lotActuel()?.id || (ids[0] && X().lotDe(X().itemParId(ids[0])));
  const aFaire = () => { const l = itemsDe(lot).filter(aRegarder).sort((a, b) => (etape(a) !== 'trancher') - (etape(b) !== 'trancher') || a.createdAt - b.createdAt); return [...ids.map(id => l.find(i => i.id === id)).filter(Boolean), ...l.filter(i => !ids.includes(i.id))]; };
  if (!aFaire().length) { toast('Nothing to check.'); return; }
  const st = { id: '', photo: 0, sel: 0, cherche: '', autre: false, edit: '', separe: null, pris: new Set(), occupe: false, faits: 0 };
  const passees = new Set(), passes = new Set(), histoire = []; // annonces passées, questions passées, réponses à annuler
  let veille = 0;
  const v = modal({ titre: null, classe: 'vf', onClose: () => { clearInterval(veille); document.removeEventListener('keydown', clavier, true); X().render(); } });
  const corps = v.querySelector('.v7-mb');
  corps.innerHTML = `<div class="vf-h"><button type="button" class="vf-lien" id="vfPrec">‹ Previous</button><span class="vf-bar"><i></i></span><span class="vf-n" role="status"></span><button type="button" class="v7-x" title="Close (Esc)" aria-label="Close">✕</button></div><div class="vf-page"></div>`;
  const page = corps.querySelector('.vf-page'), $ = s => corps.querySelector(s);
  const it = () => X().itemParId(st.id);
  const qs = i => X().questions(i).filter(q => !passes.has(i.id + '|' + q));
  const remettre = () => Object.assign(st, { sel: 0, cherche: '', autre: false, edit: '', separe: null }) && st.pris.clear();

  // ---------- Quelles réponses proposer ----------
  const vus = (get, i) => { const m = new Map(); for (const x of X().items) { const val = x !== i && get(x.fields || {}); if (val) m.set(val, (m.get(val) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).map(e => e[0]); };
  const filtre = l => { const c = sans(st.cherche); if (!c) return l; const d = l.filter(o => sans(o.label).startsWith(c)), r = l.filter(o => !d.includes(o) && sans(o.label).includes(c)); return [...d, ...r]; };
  function question(i, q) {
    const f = i.fields, devine = f.provenance?.[CHAMP[q]] === 'deduit';
    if (q === 'Photos ?') return st.separe ? { titre: 'Click the photos to set apart', separe: true } : { titre: 'Do these photos go together?', note: i.doute, opts: [{ label: 'Yes, it\'s the same item', ok: true }, { label: 'No, split them', separe: true }] };
    if (q === 'Taille ?') {
      const t = tailleDe(f);
      if (t && !st.autre) return { titre: `Is it size ${t}?`, note: 'ICE guessed it, without a label.', opts: [{ label: 'Yes, that\'s right', set: {} }, { label: 'No, another size…', autre: true }] };
      return { titre: 'Which size?', grille: true, opts: filtre(grilleTailles(f).map(x => ({ label: x.v, set: x.set }))), cherche: 'Other… (search)' };
    }
    if (q === 'Marque ?') {
      if (f.marque && devine && !st.autre) return { titre: `Is the brand ${f.marque}?`, note: 'Guessed, not read on a label.', opts: [{ label: 'Yes, that\'s right', set: {} }, { label: 'No, another brand…', autre: true }] };
      const l = [...new Set(['Sans marque', 'Vintage Dressing', ...vus(x => x.marque, i)])].map(m => ({ label: m, set: { marque: m } }));
      return { titre: 'Which brand?', opts: filtre(l).slice(0, 9), cherche: 'Write the brand' };
    }
    if (q === 'Modèle ?') {
      if (f.modele && !st.autre) return { titre: `Is it the ${f.modele} model?`, note: 'ICE guessed it.', opts: [{ label: 'Yes, that\'s right', set: {} }, { label: 'No specific model', set: { modele: '' } }, { label: 'Another model…', autre: true }] };
      return { titre: 'Which model?', opts: filtre([...vus(x => x.marque === f.marque && x.modele, i).slice(0, 8), ''].map(m => ({ label: m || 'No specific model', set: { modele: m } }))), cherche: 'Write the model' };
    }
    if (q === 'Catégorie ?') return { titre: 'Which category?', opts: filtre(vus(x => x.categorie, i).map(c => ({ label: chemin(c).join(' › '), set: { categorie: c } }))).slice(0, 9), cherche: 'E.g. Hommes > Vêtements > Jeans > Jeans droits' };
    if (q === 'Prix ?') return { titre: 'Which price?', prix: true, opts: [] };
    return { titre: q.replace(/\s+/g, ' '), opts: [{ label: 'It\'s checked', set: { a_verifier: '' } }, { label: 'Correct the listing', editer: true }], cherche: 'Or write a detail', precision: true };
  }
  const resume = f => [f.prix_conseille ? euro(f.prix_conseille) : '', f.marque, tailleDe(f)].filter(Boolean).map(esc).join(' · ') || 'Price, brand and size to complete';

  // ---------- Dessin ----------
  function tete() {
    const reste = aFaire().filter(i => !passees.has(i.id) && i.id !== st.id).length, ici = it() ? 1 : 0, avant = st.faits + passees.size - (it()?.tranche ? 1 : 0), total = avant + ici + reste;
    const i = it(), t = i ? X().questions(i).length : 0;
    $('.vf-bar i').style.width = `${total ? Math.min(100, Math.round((avant + (i && t ? (t - qs(i).length) / t : 0)) / total * 100)) : 100}%`;
    $('.vf-n').textContent = ici ? `${avant + 1}/${total}` : ''; $('#vfPrec').disabled = !histoire.length;
  }
  function gauche(i) {
    const ph = photosDe(i), p = ph[st.photo] || ph[0]; if (!ph[st.photo]) st.photo = 0;
    return `<div class="vf-out">${ph.length ? `<button type="button" data-rot="-1" title="Rotate left">${ic('g')}</button><button type="button" data-rot="1" title="Rotate right">${ic('d')}</button><button type="button" data-rot="tout">Rotate all</button><button type="button" data-loupe title="Enlarge">${ic('loupe')}</button>` : ''}</div>
      <div class="vf-img">${p ? `<img src="${grandeUrl(p)}" alt="Photo ${st.photo + 1} of the item">` : '<span>No photo</span>'}${ph.length > 1 ? `<button type="button" class="vf-f g" data-ph="-1" aria-label="Previous photo">${ic('gauche')}</button><button type="button" class="vf-f d" data-ph="1" aria-label="Next photo">${ic('droite')}</button><small>${st.photo + 1}/${ph.length}</small>` : ''}</div>
      <div class="vf-rail">${ph.length > 1 ? ph.map((x, n) => `<button type="button" data-n="${n}" class="${n === st.photo ? 'on' : ''}" aria-label="Photo ${n + 1}"><img src="${X().thumbUrl(x)}" alt=""></button>`).join('') : ''}</div>`;
  }
  const LIGNES = [['prix_conseille', 'Price'], ['etat', 'Condition'], ['categorie', 'Category'], ['marque', 'Brand'], ['taille', 'Size'], ['couleurs', 'Colour'], ['matiere', 'Material'], ['defauts', 'Flaws'], ['titre', 'Title'], ['description', 'Description']];
  const valeur = (k, f) => k === 'prix_conseille' ? (f[k] ? euro(f[k]) : '') : k === 'taille' ? tailleDe(f) : k === 'categorie' ? chemin(f[k]).join(' › ') : f[k] || '';
  function editeur(k, f) {
    if (k === 'etat') return `<span class="vf-puces">${X().ETATS.map(e => `<button type="button" data-val="${esc(e)}" class="${f.etat === e ? 'on' : ''}">${esc(e)}</button>`).join('')}</span>`;
    if (k === 'couleurs') { const c = String(f.couleurs || '').split(',').map(s => s.trim()); return `<span class="vf-puces">${COULEURS.map(e => `<button type="button" data-val="${esc(e)}" class="${c.includes(e) ? 'on' : ''}"><i style="background:${COUL_HEX[e]}"></i>${esc(e)}</button>`).join('')}</span>`; }
    if (k === 'description') return `<textarea data-ed rows="7">${esc(f[k] || '')}</textarea>`;
    return `<input data-ed value="${esc(f[k] ?? '')}" ${k === 'prix_conseille' ? 'inputmode="decimal"' : ''} ${k === 'titre' ? 'maxlength="100"' : ''}>`;
  }
  function droite(i) {
    const f = i.fields, q = qs(i)[0], o = q ? question(i, q) : null; st.o = o; st.q = q;
    if (o?.opts && st.sel >= o.opts.length) st.sel = 0;
    const ph = photosDe(i);
    return `<div class="vf-tt"><div><h2>${esc(f.titre || i.apercu || 'Listing')}</h2><p>${resume(f)}</p></div><button type="button" class="vf-lien" data-tout>Edit everything <kbd>E</kbd></button></div>
      ${q !== 'Catégorie ?' && f.categorie ? `<button type="button" class="vf-cat" data-l="categorie"><small>Category</small>${esc(chemin(f.categorie).slice(-2).join(' › '))}</button>` : ''}
      ${!o ? '<div class="vf-ok" role="status">All good.</div>' : `<div class="vf-q"><h3>${esc(o.titre)}</h3>${o.note ? `<p>${esc(o.note)}</p>` : ''}
        ${o.separe ? `<div class="vf-sep">${ph.map(p => `<button type="button" data-prend="${esc(p.id)}" aria-pressed="${st.pris.has(p.id)}"><img src="${X().thumbUrl(p)}" alt=""></button>`).join('')}</div><div class="vf-act"><button type="button" class="btn" data-sepnon>Cancel</button><button type="button" class="btn primary" data-sepok ${st.pris.size ? '' : 'disabled'}>Split${st.pris.size ? ` (${st.pris.size})` : ''}</button></div>` : ''}
        ${o.prix ? `<div class="vf-prix"><input id="vfCherche" inputmode="decimal" placeholder="E.g. 15" aria-label="Price in euros"><span>€</span><button type="button" class="btn primary" data-ok>OK</button></div>` : ''}
        ${o.opts?.length ? `<div class="${o.grille ? 'vf-grille' : 'vf-opts'}">${o.opts.map((x, n) => `<button type="button" data-o="${n}" class="${n === st.sel && (!o.grille || st.cherche) ? 'sel' : ''}">${o.grille ? '' : `<kbd>${n + 1}</kbd>`}${esc(x.label)}</button>`).join('')}</div>` : ''}
        ${o.cherche ? `<div class="vf-ch"><input id="vfCherche" value="${esc(st.cherche)}" placeholder="${esc(o.cherche)}" aria-label="${esc(o.cherche)}" autocomplete="off">${st.cherche && (!o.opts.length || o.precision) ? `<button type="button" class="btn" data-libre>${o.precision ? 'Add' : `Use “${esc(st.cherche)}”`}</button>` : ''}</div>` : ''}
        ${o.separe ? '' : '<button type="button" class="vf-lien vf-pas" data-passer>I don\'t know, skip →</button>'}</div>`}
      <div class="vf-reste"><h4>The rest of the listing <small>click a field to correct it</small></h4>${LIGNES.filter(([k]) => valeur(k, f) || !['defauts', 'matiere'].includes(k)).map(([k, l]) => `<div class="vf-l ${st.edit === k ? 'ed' : ''}" data-l="${k}" ${st.edit === k ? '' : 'role="button" tabindex="0"'}><span>${l}</span>${st.edit === k ? editeur(k, f) : `<b class="${k === 'defauts' && defautDe(i) ? 'def' : ''}">${esc(valeur(k, f)) || '<i>To complete</i>'}</b>`}</div>`).join('')}</div>
      <div class="vf-aide">1-9 answer · ↑↓ choose · Enter confirm · Space skip · ←→ photos · E edit everything · Esc close</div>`;
  }
  const dessinerG = () => { const g = $('.vf-g'); if (g && it()) { g.innerHTML = gauche(it()); } };
  function dessinerD(focus = true) {
    const d = $('.vf-d'), i = it(); if (!d || !i) return;
    const h = d.scrollTop; d.innerHTML = droite(i); d.scrollTop = h; tete();
    const c = $('#vfCherche'); if (focus && c && (st.o.prix || st.cherche || st.autre)) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); }
  }
  function montrer(sens) {
    const i = it(); page.className = 'vf-page'; page.innerHTML = `<div class="vf-g">${gauche(i)}</div><div class="vf-d">${droite(i)}</div>`; tete();
    if (sens && !calme()) page.classList.add(sens < 0 ? 'entre-g' : 'entre');
    if (st.o?.prix) $('#vfCherche')?.focus();
    const s = aFaire().find(x => x.id !== i.id && !passees.has(x.id)); if (s) photosDe(s).slice(0, 3).forEach(p => { new Image().src = grandeUrl(p); }); // l'article suivant s'affiche sans attendre
  }

  // ---------- Avancer ----------
  async function suite() {
    const n = aFaire().find(i => !passees.has(i.id) && i.id !== st.id); remettre(); st.photo = 0;
    if (page.children.length && !calme()) { page.classList.add('sort'); await pause(200); }
    if (!v.isConnected) return;
    st.id = n?.id || ''; n ? montrer(1) : fin();
  }
  async function apres(i) { // après une réponse : question suivante, ou article suivant
    remettre();
    if (qs(i).length) return dessinerD();
    if (X().questions(i).length) { passees.add(i.id); return suite(); }
    if (!i.fields.titre || !(Number(i.fields.prix_conseille) >= 1)) { st.edit = i.fields.titre ? 'prix_conseille' : 'titre'; dessinerD(); toast('The title or price is missing.'); return; }
    i.tranche = true; if (i.status === 'brouillon') i.status = 'prete';
    if (!await garder('items', i)) return;
    st.faits++; X().renderBientot(400); dessinerD(); if (!calme()) await pause(420); await suite();
  }
  const seul = fn => async (...a) => { if (st.occupe) return; st.occupe = true; try { return await fn(...a); } finally { st.occupe = false; } };
  const photo = i => ({ id: i.id, fields: structuredClone(i.fields), vu: { ...(i.vu || {}) }, tranche: i.tranche, status: i.status, faits: st.faits });
  const repondre = seul(async o => {
    const i = it(), q = st.q; if (!i || !o) return;
    if (o.autre) { st.autre = true; st.sel = 0; st.cherche = ''; return dessinerD(); }
    if (o.separe) { st.separe = true; return dessinerD(); }
    if (o.editer) return toutEditer();
    histoire.push(photo(i));
    const avant = { ...i.fields }; Object.assign(i.fields, o.set || {});
    if (CHAMP[q]) vu(i, CHAMP[q]);
    if (o.set && Object.keys(o.set).length) apresChangement(i, avant);
    if (!await garder('items', i)) { histoire.pop(); return; }
    await apres(i);
  });
  const passer = seul(async () => { const i = it(); if (!i || !st.q) return; histoire.push({ ...photo(i), passe: i.id + '|' + st.q }); passes.add(i.id + '|' + st.q); await apres(i); });
  const precedent = seul(async () => {
    const h = histoire.pop(); if (!h) return; const i = X().itemParId(h.id); if (!i) return tete();
    Object.assign(i, { fields: h.fields, vu: h.vu, tranche: h.tranche, status: h.status }); st.faits = h.faits; passees.delete(i.id); if (h.passe) passes.delete(h.passe);
    await garder('items', i); clearInterval(veille); remettre(); const autre = st.id !== i.id; st.id = i.id; if (autre) { st.photo = 0; montrer(-1); } else dessinerD();
  });
  function libre() {
    const c = $('#vfCherche'), val = c?.value.trim(), q = st.q; if (!val) return;
    if (q === 'Prix ?') { const n = Number(val.replace(',', '.').replace('€', '')); return n >= 1 ? repondre({ set: { prix_conseille: Math.round(n * 100) / 100 } }) : toast('A price of at least 1 €.'); }
    if (q === 'Taille ?') { const w = val.match(/^W\s?(\d{2})(?:\s*[x\/]?\s*L?\s?(\d{2}))?$/i) || val.match(/^(\d{2})\s*x\s*(\d{2})$/i); return repondre({ set: w ? { taille_wl: `W${w[1]}${w[2] ? ' L' + w[2] : ''}` } : /^\d?[XSML]{1,4}$/i.test(val) ? { taille_lettres: val.toUpperCase(), taille_fr: val.toUpperCase(), taille_wl: '' } : { taille_fr: val, taille_wl: '', taille_lettres: '' } }); }
    if (q === 'Marque ?') return repondre({ set: { marque: val } });
    if (q === 'Modèle ?') return repondre({ set: { modele: val } });
    if (q === 'Catégorie ?') return repondre({ set: { categorie: chemin(val.replace(/›/g, '>')).join(' > ') } });
    return repondre({ set: { a_verifier: '', notes: `${it().fields.notes || ''} ${val}`.trim() } });
  }
  const separerIci = seul(async () => { const i = it(), ids = i.photoIds.filter(x => st.pris.has(x)); if (!(await separer(i, [ids])).length) return; histoire.length = 0; st.photo = 0; remettre(); if (qs(i).length) montrer(); else await apres(i); });
  function toutEditer() {
    const id = st.id; ouvrirFiche(id, [id]); const f = ficheOuverte(); if (!f) return;
    const ferme = f.fermer; f.fermer = () => { ferme(); const i = X().itemParId(id); if (!v.isConnected) return; if (!i) return suite(); if (etape(i) !== 'trancher' && !qs(i).length) { st.faits++; return suite(); } remettre(); montrer(); };
  }
  // Le champ est enregistré tout de suite, l'écran redessiné un peu après : le clic qui a fait quitter le champ n'est pas perdu
  async function enregistrer(val, attendre = 0) {
    const i = it(), k = st.edit; if (!i || !k) return; st.edit = '';
    const avant = { ...i.fields };
    if (k === 'prix_conseille') { const n = Number(String(val).replace(',', '.')); if (!(n >= 1)) { toast('A price of at least 1 €.'); return dessinerD(false); } i.fields[k] = n; } else i.fields[k] = k === 'categorie' ? chemin(String(val).replace(/›/g, '>')).join(' > ') : val;
    if (k === 'marque') vu(i, 'marque');
    if (k !== 'titre' && k !== 'description') apresChangement(i, avant);
    await garder('items', i); if (attendre) await pause(attendre);
    if (st.id !== i.id || st.edit || st.occupe) return;
    if (!qs(i).length) return seul(apres)(i);
    dessinerD(false);
  }

  // ---------- Fin ----------
  function fin() {
    st.id = ''; st.q = ''; st.o = null; const n = compter(lot), l = aFaire().filter(i => passees.has(i.id)); page.className = 'vf-page fin' + (calme() ? '' : ' entre');
    page.innerHTML = l.length ? `<div class="vf-fin"><h2>${plur(l.length, "listing")} left to check</h2><p>${plur(n.prete, "ready")}</p><div class="vf-pl">${l.map(i => `<div>${photosDe(i)[0] ? `<img src="${X().thumbUrl(photosDe(i)[0])}" alt="">` : ''}<span><b>${esc(i.fields.titre || i.apercu)}</b><small>${esc(X().questions(i).join(' · '))}</small></span><button type="button" class="vf-lien" data-suppr="${esc(i.id)}">Delete</button></div>`).join('')}</div><div class="vf-act"><button type="button" class="btn" data-lot>Back to the batch</button><button type="button" class="btn primary" data-reprendre>${l.length > 1 ? 'Go back to the skipped listings' : 'Go back to the skipped listing'}</button>${aPublier(lot).length ? `<button type="button" class="btn" data-pub>${texteBouton(nbAPublier(lot))}</button>` : ''}</div></div>`
      : `<div class="vf-fin"><span class="vf-rond">${ic('ok')}</span><h2>Everything is checked</h2><p>${n.analyse ? `ICE is still writing ${plur(n.analyse, "listing")}. If it has a question, it shows up here.` : st.faits ? plur(st.faits, "more ready", "more ready") : ''}</p><div class="vf-act"><button type="button" class="btn" data-lot>Back to the batch</button>${aPublier(lot).length ? `<button type="button" class="btn primary" data-pub>${texteBouton(nbAPublier(lot))}</button>` : ''}</div></div>`;
    tete(); X().renderBientot(50); clearInterval(veille);
    if (n.analyse) veille = setInterval(() => { if (!v.isConnected) return clearInterval(veille); if (aFaire().some(i => !passees.has(i.id))) { clearInterval(veille); suite(); } else if (compter(lot).analyse !== n.analyse) { clearInterval(veille); fin(); } }, 900);
  }

  // ---------- Clics et clavier ----------
  corps.addEventListener('click', async e => {
    const b = e.target.closest('button,[data-l]'); if (!b || b.disabled) return; const d = b.dataset, i = it();
    if (b.classList.contains('v7-x') || 'lot' in d) return v.fermer();
    if (b.id === 'vfPrec') return precedent();
    if ('pub' in d) { v.fermer(); return ouvrirPublication(); }
    if ('reprendre' in d) { passees.clear(); passes.clear(); histoire.length = 0; clearInterval(veille); return suite(); }
    if (d.suppr) { if (await supprimer([X().itemParId(d.suppr)])) { passees.delete(d.suppr); fin(); } return; }
    if (!i) return;
    if (d.rot) return X().busy(null, async () => { const ph = photosDe(i); for (const p of d.rot === 'tout' ? ph : [ph[st.photo]]) await pivoterPhoto(p, d.rot === '-1' ? 3 : 1); dessinerG(); });
    if ('loupe' in d) return $('.vf-img img')?.classList.toggle('zoom');
    if (d.ph) return photoVers(Number(d.ph)); if (d.n) { st.photo = Number(d.n); return dessinerG(); }
    if (d.o) return repondre(st.o.opts[Number(d.o)]);
    if ('passer' in d) return passer(); if ('ok' in d || 'libre' in d) return libre(); if ('tout' in d) return toutEditer();
    if (d.prend) { st.pris.has(d.prend) ? st.pris.delete(d.prend) : st.pris.add(d.prend); return dessinerD(false); }
    if ('sepnon' in d) { st.separe = null; st.pris.clear(); return dessinerD(false); } if ('sepok' in d) return separerIci();
    if (d.val) { if (st.edit !== 'couleurs') return enregistrer(d.val); let c = String(i.fields.couleurs || '').split(',').map(s => s.trim()).filter(Boolean); c = c.includes(d.val) ? c.filter(x => x !== d.val) : [...c, d.val].slice(-2); return enregistrer(c.join(', ')); }
    if (d.l && st.edit !== d.l) { if (d.l === 'taille') return choisirTaille(i, () => apres(i)); st.edit = d.l; dessinerD(false); const ed = $('[data-ed]'); ed?.focus(); ed?.select?.(); (ed || $('.vf-l.ed'))?.scrollIntoView({ block: 'nearest' }); }
  });
  corps.addEventListener('focusout', e => { if (e.target.matches('[data-ed]') && st.edit) enregistrer(e.target.value.trim(), 250); });
  corps.addEventListener('input', e => { if (e.target.id === 'vfCherche' && !st.o.prix) { st.cherche = e.target.value; st.sel = 0; dessinerD(); } });
  corps.addEventListener('mousemove', e => { const m = e.target; if (m.matches?.('.vf-img img.zoom')) { const r = m.getBoundingClientRect(); m.style.transformOrigin = `${(e.clientX - r.left) / r.width * 100}% ${(e.clientY - r.top) / r.height * 100}%`; } });
  page.addEventListener('click', e => { if (e.target.matches('.vf-img img')) { e.target.classList.toggle('zoom'); } });
  const photoVers = d => { const n = photosDe(it()).length; if (n) { st.photo = (st.photo + d + n) % n; dessinerG(); } };
  function clavier(e) {
    if (ficheOuverte()) { if (e.key === 'Escape' && [...document.querySelectorAll('.v7-voile')].at(-1) === v) { e.preventDefault(); e.stopPropagation(); ficheOuverte().fermer(); } return; }
    if ([...document.querySelectorAll('.v7-voile')].at(-1) !== v || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target, champ = /^(INPUT|TEXTAREA)$/.test(t.tagName), stop = () => { e.preventDefault(); e.stopPropagation(); }, o = st.o?.opts || [];
    if (t.matches?.('[data-ed]')) { if (e.key === 'Escape') { stop(); st.edit = ''; dessinerD(false); } else if (e.key === 'Enter' && t.tagName === 'INPUT') { stop(); enregistrer(t.value.trim()); } return; }
    if (champ) {
      if (e.key === 'Escape') { stop(); if (st.cherche) { st.cherche = ''; dessinerD(); } else t.blur(); }
      else if (e.key === 'Enter') { stop(); const exact = st.o && !st.o.precision && o[st.sel]; if (st.o?.prix || !exact || !st.cherche) { if (t.value.trim()) libre(); } else repondre(exact); }
      else if (['ArrowDown', 'ArrowUp'].includes(e.key) && o.length) { stop(); st.sel = (st.sel + (e.key === 'ArrowDown' ? 1 : -1) + o.length) % o.length; dessinerD(); }
      return;
    }
    if (!it()) { if (e.key === 'Enter' && t.tagName !== 'BUTTON') { stop(); page.querySelector('.btn.primary, .btn')?.click(); } return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { stop(); return photoVers(e.key === 'ArrowRight' ? 1 : -1); }
    if (e.key === ' ' && st.q) { stop(); return passer(); }
    if (e.key.toLowerCase() === 'e') { stop(); return toutEditer(); }
    if (/^\d$/.test(e.key) && (st.o?.grille || st.o?.prix)) { stop(); st.cherche = e.key; if (st.o.prix) { const c = $('#vfCherche'); c.value = e.key; c.focus(); st.cherche = ''; } else dessinerD(); return; } // taper un chiffre cherche la taille
    if (/^[1-9]$/.test(e.key) && o[e.key - 1]) { stop(); return repondre(o[e.key - 1]); }
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && o.length) { stop(); if (document.activeElement !== document.body) document.activeElement.blur(); st.sel = (st.sel + (e.key === 'ArrowDown' ? 1 : -1) + o.length) % o.length; if (st.o.grille && !st.cherche) corps.querySelectorAll('[data-o]').forEach((b, n) => b.classList.toggle('sel', n === st.sel)); else dessinerD(false); return; }
    if (e.key === 'Enter' && t.dataset?.l) { stop(); return t.click(); }
    if (e.key === 'Enter' && t.tagName !== 'BUTTON' && o[st.sel] && (!st.o.grille || corps.querySelector('.vf-grille .sel'))) { stop(); repondre(o[st.sel]); }
  }
  document.addEventListener('keydown', clavier, true);
  st.id = aFaire()[0].id; montrer();
}
