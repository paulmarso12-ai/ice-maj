// Les annonces d'un lot, modifiables sur place : prix, taille, catégorie, état, texte. Cocher des lignes ouvre la barre du bas.
import { petit, majPetit, lireNombre } from '../benefice.js';
import { C, S, sauver, lotActuel, itemsDe, libresDe, etape, photosDe } from './etat.js';
import { esc, euro, plur, modal, toast } from './ui.js';
import { ouvrirFiche, ficheOuverte, choisirTaille } from './fiche.js';
import { ouvrirTrancher } from './trancher.js';
import { ouvrirPublication } from './publier.js';
import { boutonPub, puces } from '../prets.js';
import { apresPrix, apresDescription, ouvrirDisle } from './appris.js';
import { apresChangement, reappliquer } from './templates.js';
import { ouvrirRetouche } from './photos.js';
import { complete, validerDepuisListe, defautDe } from '../ajouts.js';
import { garder, supprimer, photosIA, tailleDe, chemin, vu, modifiable } from './articles.js';

const X = () => C.ctx, $ = s => document.querySelector(s), PAGE = 100;
const COLS = { categorie: 'Category', etat: 'Condition', description: 'Description', marque: 'Brand', modele: 'Model', couleurs: 'Colour', matiere: 'Material', mesures: 'Measurements', sku: 'SKU' };
const SECTIONS = [['trancher', 'Some information is missing', 'q'], ['analyse', 'ICE is writing', ''], ['prete', 'Ready', 'ok'], ['publiee', 'Online', ''], ['vendue', 'Sold', '']];
const choix = new Set(); let limites = {}, lotVu = '', attente = false, branche = false;
const reg = () => ({ cols: ['categorie', 'etat', 'description'], ...(S().tableau8 || {}) });
const ecrit = () => { const a = document.activeElement; return a?.closest?.('#tableau') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'; };
const coches = () => [...choix].map(id => X().itemParId(id)).filter(Boolean);

function cellule(k, i) {
  const f = i.fields, fige = modifiable(i) ? '' : 'disabled';
  if (k === 'etat') return `<select data-k="etat" ${fige} aria-label="Condition">${X().ETATS.map(e => `<option ${f.etat === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}${X().ETATS.includes(f.etat) ? '' : `<option selected>${esc(f.etat || '')}</option>`}</select>`;
  if (k === 'categorie') { const c = chemin(f.categorie); return `<button type="button" class="t-cat" data-cat ${fige}><small>${esc(c.slice(0, -1).join(' › '))}</small>${esc(c.at(-1) || 'Choose')}</button>`; }
  if (k === 'description') return `<textarea data-k="description" rows="3" maxlength="2000" ${fige} aria-label="Description">${esc(f.description || '')}</textarea>`;
  if (k === 'mesures') return `<span class="muted">${esc(f.mesures || '')}</span>`;
  return `<input data-k="${k}" value="${esc(f[k] || '')}" ${fige} aria-label="${COLS[k]}">`;
}
function ligne(i, cols) {
  const e = etape(i), f = i.fields, ph = photosDe(i).filter(p => !p.masquee), n = cols.length;
  const img = `<button type="button" class="t-ph" data-ouvrir aria-label="Open the listing">${ph.slice(0, 2).map(p => `<img src="${X().thumbUrl(p)}" alt="" loading="lazy">`).join('') || '<i></i>'}${ph.length > 2 ? `<small>+${ph.length - 2}</small>` : ''}</button>`;
  if (e === 'analyse' || i.enCours) return `<tr data-id="${esc(i.id)}" class="attend"><td></td><td>${img}</td><td colspan="${n + 4}"><span class="os a"></span><span class="os b"></span></td></tr>`;
  const q = e === 'trancher' ? X().questions(i) : [], r = puces(i), d = defautDe(i), fige = modifiable(i) ? '' : 'disabled';
  return `<tr data-id="${esc(i.id)}" class="r-${e}${choix.has(i.id) ? ' coche' : ''}">
    <td class="t-c"><input type="checkbox" data-coche ${choix.has(i.id) ? 'checked' : ''} aria-label="Select this listing"></td>
    <td>${img}</td>
    <td class="t-ti"><textarea data-k="titre" rows="1" maxlength="100" ${fige} aria-label="Title">${esc(f.titre || '')}</textarea>
      <div class="tags">${q.map(x => `<button type="button" class="tq" data-verif title="${x === 'Photos ?' ? esc(i.doute || '') : ''}">${esc(x === 'Photos ?' ? 'Photos to check' : x)}</button>`).join('')}${r.map(x => `<button type="button" class="tq doux" data-verif>${esc(x)}</button>`).join('')}${d ? `<span class="td" title="${esc(d)}">Flaw</span>` : ''}${i.photosChangees ? '<button type="button" class="tq" data-refaire>Photos changed, rewrite</button>' : ''}${i.vintedBrouillon ? '<span class="tb">Vinted draft</span>' : ''}${i.aVerifier ? '<button type="button" class="tq" data-ouvrir>To check on Vinted</button>' : ''}</div>
      ${fige ? '' : `<div class="t-act"><button type="button" data-ia="portee">Worn photo</button><button type="button" data-ia="ameliorer">Improve the photo</button><button type="button" data-ouvrir>Open</button>${(q.length || r.length) && complete(i) ? `<button type="button" data-ok="${esc(i.id)}">All good</button>` : ''}</div>`}</td>
    <td class="t-px"><label><input data-k="prix_conseille" inputmode="decimal" value="${esc(String(f.prix_conseille ?? '').replace('.', ','))}" ${fige} aria-label="Price">€</label>${i.status === 'vendue' && i.prixVente ? `<small>sold ${euro(i.prixVente)}</small>` : petit(i, Number(f.prix_conseille))}</td>
    <td class="t-ta"><button type="button" data-taille ${fige} class="${tailleDe(f) ? '' : 'vide'}">${esc(tailleDe(f) || 'Choose')}</button></td>
    ${cols.map(k => `<td class="t-${k}">${cellule(k, i)}</td>`).join('')}<td class="t-pub">${boutonPub(i)}</td></tr>`;
}

export function rendreTableau() {
  const l = lotActuel(), T = $('#tableau'); if (!l || !T) return;
  if (ecrit()) { attente = true; return; } // on ne redessine pas sous les doigts : ce sera fait en quittant le champ
  attente = false;
  if (lotVu !== l.id) { lotVu = l.id; limites = {}; choix.clear(); }
  const its = itemsDe(l.id), { cols } = reg(), libres = libresDe(l.id).length, large = cols.length + 6;
  for (const id of choix) if (!its.some(i => i.id === id)) choix.delete(id);
  const cherche = (T.querySelector('#tbQ')?.value || '').trim().toLowerCase();
  const garde = i => !cherche || [i.fields.titre, i.apercu, i.fields.marque, i.fields.categorie, tailleDe(i.fields), i.fields.sku].join(' ').toLowerCase().includes(cherche);
  let corps = '';
  for (const [k, nom, cl] of SECTIONS) {
    const li = its.filter(i => etape(i) === k && garde(i)); if (!li.length) continue;
    const lim = limites[k] || PAGE, tot = li.reduce((s, i) => s + (Number(i.fields.prix_conseille) || 0), 0);
    corps += `<tr class="sec ${cl}" data-sec="${k}"><td class="t-c">${k === 'analyse' ? '' : `<input type="checkbox" data-toutes aria-label="Select all: ${nom}" ${li.every(i => choix.has(i.id)) ? 'checked' : ''}>`}</td><td colspan="${large - 1}">${nom} · ${li.length}${k === 'prete' || k === 'publiee' ? `<span class="muted"> · ${euro(tot)}</span>` : ''}</td></tr>`
      + li.slice(0, lim).map(i => ligne(i, cols)).join('') + (li.length > lim ? `<tr class="plus"><td colspan="${large}"><button type="button" class="btn" data-plus="${k}">Show ${Math.min(PAGE, li.length - lim)} more</button></td></tr>` : '');
  }
  const tete = `<tr class="t-tete"><th></th><th>Photos</th><th>Title</th><th>Price</th><th>Size</th>${cols.map(k => `<th>${COLS[k]}</th>`).join('')}<th></th></tr>`;
  const y = T.querySelector('.t-def')?.scrollLeft || 0;
  const outils = its.length > 1 ? `<div class="t-outils"><button type="button" class="t-dis" data-disle>Change several listings at once</button>${its.length > 12 ? `<input type="search" id="tbQ" placeholder="Search" value="${esc(cherche)}" aria-label="Search for a listing">` : ''}<details class="t-cols"><summary>Columns</summary><div class="pop">${Object.entries(COLS).map(([k, t]) => `<label><input type="checkbox" data-col="${k}" ${cols.includes(k) ? 'checked' : ''}> ${t}</label>`).join('')}</div></details></div>` : '';
  const ouvert = !!T.querySelector('.t-cols[open]');
  T.innerHTML = `${outils}<div class="t-def"><table class="tb8" style="--n:${cols.length}">${tete}${corps || `<tr><td colspan="${large}" class="rien">${libres ? `${plur(libres, 'photo')} to arrange. <button type="button" class="btn" data-grouper>Arrange the photos</button>` : 'No listing.'}</td></tr>`}</table></div>
    <button type="button" class="t-ajout" data-ajout>＋ Add items</button>`;
  if (ouvert) T.querySelector('.t-cols').open = true;
  T.querySelector('.t-def').scrollLeft = y; T.querySelectorAll('.t-ti textarea').forEach(hauteur);
  const f = ficheOuverte(); if (f?.itemId) T.querySelector(`tr[data-id="${CSS.escape(f.itemId)}"]`)?.classList.add('actif');
  brancher(T); barre();
}
const hauteur = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };

// Un champ quitté est enregistré ; le titre et la description suivent le modèle quand une info change
async function changer(i, k, val) {
  const f = i.fields, avant = { ...f };
  if (k === 'prix_conseille') { const n = Math.round(Number(String(val).replace(',', '.').replace('€', '')) * 100) / 100; if (!(n >= 1)) { toast('A price of at least 1 €.'); return false; } f[k] = n; }
  else { if (k === 'titre' && !val.trim()) { toast('A title is needed.'); return false; } f[k] = val.trim(); }
  if (f[k] === avant[k]) return false;
  if (k === 'marque' || k === 'modele') vu(i, k);
  if (!['titre', 'description', 'prix_conseille'].includes(k)) apresChangement(i, avant);
  if (!await garder('items', i)) return false;
  if (k === 'prix_conseille') { if (f.prix_plancher && f.prix_conseille < f.prix_plancher) toast(`Lower than your minimum price (${euro(f.prix_plancher)}): ICE won't publish it at this price.`); await apresPrix(i, avant[k], f[k]); }
  if (k === 'description') await apresDescription(i, avant[k], f[k]);
  return true;
}

function brancher(T) {
  if (branche) return; branche = true;
  const item = e => X().itemParId(e.target.closest('tr[data-id]')?.dataset.id);
  const ordre = () => [...T.querySelectorAll('tr[data-id]')].map(t => t.dataset.id);
  T.addEventListener('focusout', () => setTimeout(() => { if (attente && !ecrit()) rendreTableau(); }, 200));
  T.addEventListener('input', e => { if (e.target.matches('.t-ti textarea')) hauteur(e.target); if (e.target.matches('.t-px input')) majPetit(e.target.closest('td').querySelector('.bn'), item(e), lireNombre(e.target.value)); if (e.target.id === 'tbQ') { clearTimeout(T.q); T.q = setTimeout(() => { const p = e.target.selectionStart; e.target.blur(); rendreTableau(); const n = $('#tbQ'); n?.focus(); n?.setSelectionRange(p, p); }, 250); } });
  T.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input[data-k], .t-ti textarea')) { e.preventDefault(); e.target.blur(); } if (e.key === 'Escape' && e.target.matches('[data-k]')) { const i = item(e); e.target.value = i?.fields[e.target.dataset.k] ?? ''; e.target.blur(); } });
  T.addEventListener('change', async e => {
    const t = e.target, i = item(e);
    if (t.dataset.col) { const c = reg().cols.filter(k => k !== t.dataset.col); if (t.checked) c.push(t.dataset.col); await sauver({ tableau8: { ...reg(), cols: Object.keys(COLS).filter(k => c.includes(k)) } }); return rendreTableau(); }
    if ('toutes' in t.dataset) { const k = t.closest('tr').dataset.sec; for (const x of itemsDe(lotVu)) if (etape(x) === k) t.checked ? choix.add(x.id) : choix.delete(x.id); return rendreTableau(); }
    if ('coche' in t.dataset && i) { t.checked ? choix.add(i.id) : choix.delete(i.id); t.closest('tr').classList.toggle('coche', t.checked); return barre(); }
    if (t.dataset.k && i) { const ok = await changer(i, t.dataset.k, t.value); if (!ok) t.value = String(i.fields[t.dataset.k] ?? ''); attente = true; if (!ecrit()) X().renderBientot(200); }
  });
  T.addEventListener('click', e => {
    const b = e.target.closest('button'), i = item(e), d = b?.dataset || {};
    if (!b) { if (i && e.target.matches('td') && !e.target.closest('.t-c')) ouvrirFiche(i.id, ordre()); return; }
    if ('ajout' in d) return $('#pickFiles').click(); if ('disle' in d) return ouvrirDisle();
    if ('grouper' in d) return X().busy(b, () => X().travailler());
    if (d.plus) { limites[d.plus] = (limites[d.plus] || PAGE) + PAGE; return rendreTableau(); }
    if (!i) return;
    if ('ouvrir' in d) return ouvrirFiche(i.id, ordre()); if ('verif' in d || 'verif1' in d) return ouvrirTrancher([i.id]); if ('pub1' in d) return ouvrirPublication([i.id]);
    if ('refaire' in d) return import('./articles.js').then(m => m.ecrire(i));
    if (d.ok) return X().busy(b, () => validerDepuisListe(i)); if (d.ia) return ouvrirRetouche(i, d.ia);
    if ('taille' in d) { const avant = { ...i.fields }; return choisirTaille(i, async () => { apresChangement(i, avant); await garder('items', i); X().render(); }); }
    if ('cat' in d) return choisirCategorie([i]);
  });
}

// ---------- Choisir une catégorie : celles de tes annonces, ou le chemin Vinted ----------
export function choisirCategorie(its, apres) {
  const toutes = [...new Set(X().items.map(i => i.fields?.categorie).filter(Boolean))].sort();
  const v = modal({ titre: 'Category', classe: 'petite', corps: `<input id="catQ" placeholder="Search, or Hommes > Vêtements > Jeans" autocomplete="off" aria-label="Search for a category"><div class="cat-l"></div>`, pied: '<button type="button" class="btn primary" id="catOk" hidden>Use this path</button>' });
  const q = v.$('#catQ'), dess = () => { const c = q.value.toLowerCase(); v.$('.cat-l').innerHTML = toutes.filter(t => t.toLowerCase().includes(c)).slice(0, 40).map(t => { const p = chemin(t); return `<button type="button" data-v="${esc(t)}" class="${its.every(i => i.fields.categorie === t) ? 'on' : ''}">${esc(p.at(-1))}<small>${esc(p.slice(0, -1).join(' › '))}</small></button>`; }).join('') || '<p class="muted">Write the full path, with “>”.</p>'; v.$('#catOk').hidden = chemin(q.value).length < 3; };
  const poser = async c => { v.fermer(); for (const i of its) { const avant = { ...i.fields }; i.fields.categorie = c; apresChangement(i, avant); await garder('items', i); } X().render(); apres?.(); };
  q.oninput = dess; q.onkeydown = e => { if (e.key === 'Enter') { const b = v.$('.cat-l button'); b ? b.click() : chemin(q.value).length > 2 && poser(chemin(q.value).join(' > ')); } };
  v.$('.cat-l').onclick = e => { const b = e.target.closest('button'); if (b) poser(b.dataset.v); }; v.$('#catOk').onclick = () => poser(chemin(q.value).join(' > ')); dess(); q.focus();
}

// ---------- Prix de plusieurs annonces ----------
function changerPrix(its) {
  const v = modal({ titre: `Price · ${plur(its.length, "listing")}`, classe: 'petite', corps: '<div class="px-f"><select id="pxM" aria-label="How"><option value="-">Lower by</option><option value="+">Raise by</option><option value="=">Set to</option></select><input id="pxN" inputmode="decimal" aria-label="How many"><select id="pxU" aria-label="Unit"><option value="%">%</option><option value="e">€</option></select></div><p class="muted" id="pxA"></p>', pied: '<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" id="pxOk" disabled>Change</button>' });
  const calc = p => { const n = Number(v.$('#pxN').value.replace(',', '.')), m = v.$('#pxM').value; if (!(n > 0)) return 0; const x = m === '=' ? n : v.$('#pxU').value === '%' ? p * (1 + (m === '+' ? n : -n) / 100) : p + (m === '+' ? n : -n); return m === '=' ? Math.round(x * 100) / 100 : Math.max(1, Math.round(x)); };
  const maj = () => { v.$('#pxU').hidden = v.$('#pxM').value === '='; const p = Number(its[0].fields.prix_conseille) || 0, n = calc(p), sous = n ? its.filter(i => i.fields.prix_plancher && calc(Number(i.fields.prix_conseille) || 0) < i.fields.prix_plancher).length : 0; v.$('#pxOk').disabled = !(n >= 1); v.$('#pxA').textContent = n ? `E.g. ${euro(p)} becomes ${euro(n)}.${sous ? ` ${plur(sous, "listing goes", "listings go")} below your minimum price: ICE won't publish ${sous > 1 ? 'les' : 'la'}.` : ''}` : ''; };
  v.addEventListener('input', maj); v.addEventListener('change', maj); v.$('[data-x]').onclick = () => v.fermer(); v.$('#pxN').focus(); maj();
  v.$('#pxN').onkeydown = e => { if (e.key === 'Enter' && !v.$('#pxOk').disabled) v.$('#pxOk').click(); };
  v.$('#pxOk').onclick = async () => {
    const avant = its.map(i => [i, i.fields.prix_conseille]); for (const i of its) { i.fields.prix_conseille = calc(Number(i.fields.prix_conseille) || 0); await garder('items', i); } v.fermer(); X().render();
    toast(`${plur(its.length, "price changed", "prices changed")}`, { action: 'Cancel', onAction: async () => { for (const [i, p] of avant) { i.fields.prix_conseille = p; await garder('items', i); } X().render(); } });
  };
}

// ---------- La barre du bas quand des lignes sont cochées ----------
export function barre(cachee = false) {
  let b = $('#choixBar'); const n = cachee ? 0 : choix.size;
  if (!n) { b?.remove(); return; }
  if (!b) {
    b = document.createElement('div'); b.id = 'choixBar'; b.className = 'bas'; b.setAttribute('role', 'toolbar'); document.body.append(b);
    b.onclick = async e => {
      const a = e.target.closest('button')?.dataset.a, l = coches(), m = l.filter(modifiable); if (!a) return;
      if (a === 'x') { choix.clear(); return rendreTableau(); }
      if (a === 'tout') { itemsDe(lotVu).filter(i => etape(i) !== 'analyse').forEach(i => choix.add(i.id)); return rendreTableau(); }
      if (a === 'suppr') { if (await supprimer(l)) { choix.clear(); rendreTableau(); } return; }
      if (!m.length) return toast('These listings are already online.');
      if (a === 'publier') { const p = m.filter(i => etape(i) === 'prete'); return p.length ? ouvrirPublication(p.map(i => i.id)) : toast('They are still missing some information.'); }
      if (a === 'prix') changerPrix(m); if (a === 'cat') choisirCategorie(m); if (a === 'ameliorer' || a === 'portee') photosIA(m, a);
      if (a === 'modele') { await reappliquer(m); toast(`Template applied again to ${plur(m.length, "listing")}.`); }
    };
  }
  b.innerHTML = `<button type="button" data-a="x" aria-label="Clear the selection">✕</button><b>${n}</b><button type="button" class="lien" data-a="tout">Select all</button><i></i><button type="button" data-a="prix">Price</button><button type="button" data-a="cat">Category</button><button type="button" data-a="ameliorer">Improve</button><button type="button" data-a="portee">Worn</button><button type="button" data-a="modele">Apply the template again</button><button type="button" data-a="publier">Publish</button><button type="button" class="rouge" data-a="suppr">Delete</button>`;
}
