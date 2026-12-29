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
const COLS = { categorie: 'Catégorie', etat: 'État', description: 'Description', marque: 'Marque', modele: 'Modèle', couleurs: 'Couleur', matiere: 'Matière', mesures: 'Mesures', sku: 'SKU' };
const SECTIONS = [['trancher', 'Il manque une info', 'q'], ['analyse', 'ICE écrit', ''], ['prete', 'Prêtes', 'ok'], ['publiee', 'En ligne', ''], ['vendue', 'Vendues', '']];
const choix = new Set(); let limites = {}, lotVu = '', attente = false, branche = false;
const reg = () => ({ cols: ['categorie', 'etat', 'description'], ...(S().tableau8 || {}) });
const ecrit = () => { const a = document.activeElement; return a?.closest?.('#tableau') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'; };
const coches = () => [...choix].map(id => X().itemParId(id)).filter(Boolean);

function cellule(k, i) {
  const f = i.fields, fige = modifiable(i) ? '' : 'disabled';
  if (k === 'etat') return `<select data-k="etat" ${fige} aria-label="État">${X().ETATS.map(e => `<option ${f.etat === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}${X().ETATS.includes(f.etat) ? '' : `<option selected>${esc(f.etat || '')}</option>`}</select>`;
  if (k === 'categorie') { const c = chemin(f.categorie); return `<button type="button" class="t-cat" data-cat ${fige}><small>${esc(c.slice(0, -1).join(' › '))}</small>${esc(c.at(-1) || 'Choisir')}</button>`; }
  if (k === 'description') return `<textarea data-k="description" rows="3" maxlength="2000" ${fige} aria-label="Description">${esc(f.description || '')}</textarea>`;
  if (k === 'mesures') return `<span class="muted">${esc(f.mesures || '')}</span>`;
  return `<input data-k="${k}" value="${esc(f[k] || '')}" ${fige} aria-label="${COLS[k]}">`;
}
function ligne(i, cols) {
  const e = etape(i), f = i.fields, ph = photosDe(i).filter(p => !p.masquee), n = cols.length;
  const img = `<button type="button" class="t-ph" data-ouvrir aria-label="Ouvrir l'annonce">${ph.slice(0, 2).map(p => `<img src="${X().thumbUrl(p)}" alt="" loading="lazy">`).join('') || '<i></i>'}${ph.length > 2 ? `<small>+${ph.length - 2}</small>` : ''}</button>`;
  if (e === 'analyse' || i.enCours) return `<tr data-id="${esc(i.id)}" class="attend"><td></td><td>${img}</td><td colspan="${n + 4}"><span class="os a"></span><span class="os b"></span></td></tr>`;
  const q = e === 'trancher' ? X().questions(i) : [], r = puces(i), d = defautDe(i), fige = modifiable(i) ? '' : 'disabled';
  return `<tr data-id="${esc(i.id)}" class="r-${e}${choix.has(i.id) ? ' coche' : ''}">
    <td class="t-c"><input type="checkbox" data-coche ${choix.has(i.id) ? 'checked' : ''} aria-label="Choisir cette annonce"></td>
    <td>${img}</td>
    <td class="t-ti"><textarea data-k="titre" rows="1" maxlength="100" ${fige} aria-label="Titre">${esc(f.titre || '')}</textarea>
      <div class="tags">${q.map(x => `<button type="button" class="tq" data-verif title="${x === 'Photos ?' ? esc(i.doute || '') : ''}">${esc(x === 'Photos ?' ? 'Photos à vérifier' : x)}</button>`).join('')}${r.map(x => `<button type="button" class="tq doux" data-verif>${esc(x)}</button>`).join('')}${d ? `<span class="td" title="${esc(d)}">Défaut</span>` : ''}${i.photosChangees ? '<button type="button" class="tq" data-refaire>Photos changées, réécrire</button>' : ''}${i.vintedBrouillon ? '<span class="tb">brouillon Vinted</span>' : ''}${i.aVerifier ? '<button type="button" class="tq" data-ouvrir>À vérifier sur Vinted</button>' : ''}</div>
      ${fige ? '' : `<div class="t-act"><button type="button" data-ia="portee">Photo portée</button><button type="button" data-ia="ameliorer">Améliorer la photo</button><button type="button" data-ouvrir>Ouvrir</button>${(q.length || r.length) && complete(i) ? `<button type="button" data-ok="${esc(i.id)}">C'est bon</button>` : ''}</div>`}</td>
    <td class="t-px"><label><input data-k="prix_conseille" inputmode="decimal" value="${esc(String(f.prix_conseille ?? '').replace('.', ','))}" ${fige} aria-label="Prix">€</label>${i.status === 'vendue' && i.prixVente ? `<small>vendu ${euro(i.prixVente)}</small>` : petit(i, Number(f.prix_conseille))}</td>
    <td class="t-ta"><button type="button" data-taille ${fige} class="${tailleDe(f) ? '' : 'vide'}">${esc(tailleDe(f) || 'Choisir')}</button></td>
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
    corps += `<tr class="sec ${cl}" data-sec="${k}"><td class="t-c">${k === 'analyse' ? '' : `<input type="checkbox" data-toutes aria-label="Tout choisir : ${nom}" ${li.every(i => choix.has(i.id)) ? 'checked' : ''}>`}</td><td colspan="${large - 1}">${nom} · ${li.length}${k === 'prete' || k === 'publiee' ? `<span class="muted"> · ${euro(tot)}</span>` : ''}</td></tr>`
      + li.slice(0, lim).map(i => ligne(i, cols)).join('') + (li.length > lim ? `<tr class="plus"><td colspan="${large}"><button type="button" class="btn" data-plus="${k}">Afficher ${Math.min(PAGE, li.length - lim)} de plus</button></td></tr>` : '');
  }
  const tete = `<tr class="t-tete"><th></th><th>Photos</th><th>Titre</th><th>Prix</th><th>Taille</th>${cols.map(k => `<th>${COLS[k]}</th>`).join('')}<th></th></tr>`;
  const y = T.querySelector('.t-def')?.scrollLeft || 0;
  const outils = its.length > 1 ? `<div class="t-outils"><button type="button" class="t-dis" data-disle>Changer plusieurs annonces d'un coup</button>${its.length > 12 ? `<input type="search" id="tbQ" placeholder="Rechercher" value="${esc(cherche)}" aria-label="Rechercher une annonce">` : ''}<details class="t-cols"><summary>Colonnes</summary><div class="pop">${Object.entries(COLS).map(([k, t]) => `<label><input type="checkbox" data-col="${k}" ${cols.includes(k) ? 'checked' : ''}> ${t}</label>`).join('')}</div></details></div>` : '';
  const ouvert = !!T.querySelector('.t-cols[open]');
  T.innerHTML = `${outils}<div class="t-def"><table class="tb8" style="--n:${cols.length}">${tete}${corps || `<tr><td colspan="${large}" class="rien">${libres ? `${plur(libres, 'photo')} à ranger. <button type="button" class="btn" data-grouper>Ranger les photos</button>` : 'Aucune annonce.'}</td></tr>`}</table></div>
    <button type="button" class="t-ajout" data-ajout>＋ Ajouter des articles</button>`;
  if (ouvert) T.querySelector('.t-cols').open = true;
  T.querySelector('.t-def').scrollLeft = y; T.querySelectorAll('.t-ti textarea').forEach(hauteur);
  const f = ficheOuverte(); if (f?.itemId) T.querySelector(`tr[data-id="${CSS.escape(f.itemId)}"]`)?.classList.add('actif');
  brancher(T); barre();
}
const hauteur = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };

// Un champ quitté est enregistré ; le titre et la description suivent le modèle quand une info change
async function changer(i, k, val) {
  const f = i.fields, avant = { ...f };
  if (k === 'prix_conseille') { const n = Math.round(Number(String(val).replace(',', '.').replace('€', '')) * 100) / 100; if (!(n >= 1)) { toast('Un prix d\'au moins 1 €.'); return false; } f[k] = n; }
  else { if (k === 'titre' && !val.trim()) { toast('Il faut un titre.'); return false; } f[k] = val.trim(); }
  if (f[k] === avant[k]) return false;
  if (k === 'marque' || k === 'modele') vu(i, k);
  if (!['titre', 'description', 'prix_conseille'].includes(k)) apresChangement(i, avant);
  if (!await garder('items', i)) return false;
  if (k === 'prix_conseille') { if (f.prix_plancher && f.prix_conseille < f.prix_plancher) toast(`Plus bas que ton prix minimum (${euro(f.prix_plancher)}) : ICE ne la publiera pas à ce prix.`); await apresPrix(i, avant[k], f[k]); }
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
  const v = modal({ titre: 'Catégorie', classe: 'petite', corps: `<input id="catQ" placeholder="Rechercher, ou Hommes > Vêtements > Jeans" autocomplete="off" aria-label="Rechercher une catégorie"><div class="cat-l"></div>`, pied: '<button type="button" class="btn primary" id="catOk" hidden>Utiliser ce chemin</button>' });
  const q = v.$('#catQ'), dess = () => { const c = q.value.toLowerCase(); v.$('.cat-l').innerHTML = toutes.filter(t => t.toLowerCase().includes(c)).slice(0, 40).map(t => { const p = chemin(t); return `<button type="button" data-v="${esc(t)}" class="${its.every(i => i.fields.categorie === t) ? 'on' : ''}">${esc(p.at(-1))}<small>${esc(p.slice(0, -1).join(' › '))}</small></button>`; }).join('') || '<p class="muted">Écris le chemin complet, avec des « > ».</p>'; v.$('#catOk').hidden = chemin(q.value).length < 3; };
  const poser = async c => { v.fermer(); for (const i of its) { const avant = { ...i.fields }; i.fields.categorie = c; apresChangement(i, avant); await garder('items', i); } X().render(); apres?.(); };
  q.oninput = dess; q.onkeydown = e => { if (e.key === 'Enter') { const b = v.$('.cat-l button'); b ? b.click() : chemin(q.value).length > 2 && poser(chemin(q.value).join(' > ')); } };
  v.$('.cat-l').onclick = e => { const b = e.target.closest('button'); if (b) poser(b.dataset.v); }; v.$('#catOk').onclick = () => poser(chemin(q.value).join(' > ')); dess(); q.focus();
}

// ---------- Prix de plusieurs annonces ----------
function changerPrix(its) {
  const v = modal({ titre: `Prix · ${plur(its.length, 'annonce')}`, classe: 'petite', corps: '<div class="px-f"><select id="pxM" aria-label="Comment"><option value="-">Baisser de</option><option value="+">Monter de</option><option value="=">Mettre à</option></select><input id="pxN" inputmode="decimal" aria-label="Combien"><select id="pxU" aria-label="Unité"><option value="%">%</option><option value="e">€</option></select></div><p class="muted" id="pxA"></p>', pied: '<button type="button" class="btn" data-x>Annuler</button><button type="button" class="btn primary" id="pxOk" disabled>Changer</button>' });
  const calc = p => { const n = Number(v.$('#pxN').value.replace(',', '.')), m = v.$('#pxM').value; if (!(n > 0)) return 0; const x = m === '=' ? n : v.$('#pxU').value === '%' ? p * (1 + (m === '+' ? n : -n) / 100) : p + (m === '+' ? n : -n); return m === '=' ? Math.round(x * 100) / 100 : Math.max(1, Math.round(x)); };
  const maj = () => { v.$('#pxU').hidden = v.$('#pxM').value === '='; const p = Number(its[0].fields.prix_conseille) || 0, n = calc(p), sous = n ? its.filter(i => i.fields.prix_plancher && calc(Number(i.fields.prix_conseille) || 0) < i.fields.prix_plancher).length : 0; v.$('#pxOk').disabled = !(n >= 1); v.$('#pxA').textContent = n ? `Ex. : ${euro(p)} devient ${euro(n)}.${sous ? ` ${plur(sous, 'annonce passe', 'annonces passent')} sous ton prix minimum : ICE ne ${sous > 1 ? 'les' : 'la'} publiera pas.` : ''}` : ''; };
  v.addEventListener('input', maj); v.addEventListener('change', maj); v.$('[data-x]').onclick = () => v.fermer(); v.$('#pxN').focus(); maj();
  v.$('#pxN').onkeydown = e => { if (e.key === 'Enter' && !v.$('#pxOk').disabled) v.$('#pxOk').click(); };
  v.$('#pxOk').onclick = async () => {
    const avant = its.map(i => [i, i.fields.prix_conseille]); for (const i of its) { i.fields.prix_conseille = calc(Number(i.fields.prix_conseille) || 0); await garder('items', i); } v.fermer(); X().render();
    toast(`${plur(its.length, 'prix changé', 'prix changés')}`, { action: 'Annuler', onAction: async () => { for (const [i, p] of avant) { i.fields.prix_conseille = p; await garder('items', i); } X().render(); } });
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
      if (!m.length) return toast('Ces annonces sont déjà en ligne.');
      if (a === 'publier') { const p = m.filter(i => etape(i) === 'prete'); return p.length ? ouvrirPublication(p.map(i => i.id)) : toast('Il leur manque encore une info.'); }
      if (a === 'prix') changerPrix(m); if (a === 'cat') choisirCategorie(m); if (a === 'ameliorer' || a === 'portee') photosIA(m, a);
      if (a === 'modele') { await reappliquer(m); toast(`Modèle remis sur ${plur(m.length, 'annonce')}.`); }
    };
  }
  b.innerHTML = `<button type="button" data-a="x" aria-label="Ne plus rien choisir">✕</button><b>${n}</b><button type="button" class="lien" data-a="tout">Tout choisir</button><i></i><button type="button" data-a="prix">Prix</button><button type="button" data-a="cat">Catégorie</button><button type="button" data-a="ameliorer">Améliorer</button><button type="button" data-a="portee">Portée</button><button type="button" data-a="modele">Remettre le modèle</button><button type="button" data-a="publier">Publier</button><button type="button" class="rouge" data-a="suppr">Supprimer</button>`;
}
