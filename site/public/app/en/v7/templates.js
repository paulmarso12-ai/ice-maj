// ICE v7.0 – templates d'annonces : l'ordre des infos du titre et le modèle de description.
// ICE remplit les [CASES] avec les infos lues sur les photos ; un modèle se réapplique à tout un lot en un clic.
import { C, S, sauver, majLot, lotActuel, lotParId, itemsDe, photosDe } from './etat.js';
import { esc, euro, modal, toast, demander, el, plur } from './ui.js';
import { TOKENS, TOKENS_TITRE, TOKENS_DESC, TEMPLATE_BASE, TEMPLATE_JEANS, rendre, vides, templatePour, cibleTexte, appliquerRegles, poserSku, colisPour, mesuresTexte } from '../lib/tpl.js';
import { templateDepuisAnnonce } from '../lib/ai.js';
import { allerAccueil, ouvrirLot } from './main.js';
import { pivoterPhoto } from './photos.js';
import { avantModele, apresLecture, avecMots } from '../ajouts.js';

const X = () => C.ctx;
const PORTEE = 'Photo portée à titre indicatif (image retouchée).';
let conteneur = null, edition = null;

export function initTemplates() {}
export function tous() {
  const l = [...(S().templates || [])];
  if (!l.some(t => t.id === 'base')) l.unshift(TEMPLATE_BASE());
  return l;
}
export const templateDe = f => templatePour(f, tous());
async function enregistrerListe(l) { await sauver({ templates: l }); }

// ---------- Ce qu'ICE fait après avoir lu les photos d'un article ----------
const NEUFS = ['Neuf avec étiquette', 'Neuf sans étiquette', 'Très bon état', 'Bon état', 'Satisfaisant'];
const mesMots = f => { const m = String(S()['mot' + NEUFS.indexOf(f.etat)] || '').trim(); return m ? { ...f, etat: m } : f; };
const VOISINE = { Bleu: 'Marine', Marine: 'Bleu', 'Bleu clair': 'Bleu', Noir: 'Gris', Gris: 'Noir', Blanc: 'Crème', Crème: 'Blanc', Beige: 'Crème', Kaki: 'Vert', 'Vert foncé': 'Vert', Bordeaux: 'Rouge', Marron: 'Beige' };
function pipeline(item, f) {
  const t = templateDe(f);
  const g = { ...f };
  if (t) { let r = rendre(t, mesMots(g)); const tm = avecMots(t, r.titre, item); if (tm) r = rendre(tm, mesMots(g)); if (r.titre) g.titre = r.titre; if (r.description) g.description = r.description; }
  appliquerRegles(g, S().appris || {});
  if (photosDe(item).some(p => p.generated === 'portee') && !String(g.description || '').includes('Photo portée à titre indicatif')) g.description = String(g.description || '').trimEnd() + '\n' + PORTEE;
  if (!t || !/\[SKU\]/.test(t.description || '')) poserSku(g); // la case SKU du modèle dit où l'écrire
  return { titre: g.titre, description: g.description, prix: g.prix_conseille };
}
export async function appliquerApresAnalyse(item, data) {
  const f = item.fields;
  f.titre_ia = data.titre; f.description_ia = data.description;
  if (Array.isArray(data.mesures_liste)) { f.mesuresListe = data.mesures_liste.filter(m => m && m.nom && Number(m.cm) > 0); if (f.mesuresListe.length && !f.mesures) f.mesures = mesuresTexte(f); }
  delete f.mesures_liste;
  f.colis = ['Petit', 'Moyen', 'Grand'].includes(data.colis) ? data.colis : colisPour(f);
  const lot = lotParId(X().lotDe(item));
  if (lot && lot.q?.sku === '1' && !f.sku) { const n = Number(lot.skuNext) || 1; lot.skuNext = n + 1; f.sku = (lot.skuPrefixe || '') + n; majLot(lot.id, { skuNext: n + 1 }); }
  await avantModele(item, lot);
  const r = pipeline(item, f); f.titre = r.titre || f.titre; f.description = r.description || f.description; f.prix_conseille = r.prix;
  f.prix_propose = f.prix_conseille;
  if (S().nuance && VOISINE[String(f.couleurs || '').trim()]) f.couleurs = `${f.couleurs.trim()}, ${VOISINE[f.couleurs.trim()]}`;
  item.tranche = false; item.vu = {};
  // photos de travers : ICE les remet droites (si tu l'as demandé dans les questions du lot)
  const rot = Array.isArray(data.rotations) ? data.rotations : [];
  delete f.rotations;
  // v7.4.1 : devant / dos / étiquette… de chaque photo, lu pendant la rédaction (sert aux photos portées et améliorées)
  const vues = Array.isArray(data.vues) ? data.vues : [];
  delete f.vues;
  if (vues.length) {
    const tousV = new Map(X().photos.map(p => [p.id, p]));
    const phV = photosDe(item).map(p => p.generated && p.from ? tousV.get(p.from) || p : p).filter(p => p && p.generated !== 'portee' && p.generated !== 'mesures').slice(0, 12);
    for (let n = 0; n < phV.length; n++) { const v = vues[n]; if (!v || phV[n].vueV === 2 || phV[n].vueSrc === 'main') continue; phV[n].vue = v; phV[n].vueSrc = 'ia'; delete phV[n].vueIndice; await X().db.put('photos', phV[n]).catch(() => {}); }
  }
  if (lot?.q?.redresser && rot.some(a => [90, 180, 270].includes(Number(a)))) {
    const tousP = new Map(X().photos.map(p => [p.id, p]));
    const ph = photosDe(item).map(p => p.generated && p.from ? tousP.get(p.from) || p : p).filter(p => p && p.generated !== 'portee' && p.generated !== 'mesures').slice(0, 12);
    for (let n = 0; n < ph.length; n++) { const a = Number(rot[n]); if ([90, 180, 270].includes(a)) await pivoterPhoto(ph[n], a / 90).catch(() => {}); }
  }
  await apresLecture(item, lot);
}
// Après une réponse (Trancher, fiche) : le titre et la description suivent, sauf si tu les as écrits toi-même
export function apresChangement(item, avant) {
  const f = item.fields, a = pipeline(item, avant), n = pipeline(item, f);
  if (f.titre === a.titre && n.titre) f.titre = n.titre;
  if (f.description === a.description && n.description) f.description = n.description;
}
export async function reappliquer(items) {
  for (const it of items) { const r = pipeline(it, it.fields); if (r.titre) it.fields.titre = r.titre; if (r.description) it.fields.description = r.description; it.fields.prix_conseille = r.prix; await X().db.put('items', it); }
  X().render();
}
const modifiables = lotId => itemsDe(lotId).filter(i => (i.status === 'brouillon' || i.status === 'prete') && i.fields.titre);

// ---------- Suggestion automatique : « Jeans d'ICE » quand le lot a au moins 3 jeans ----------
export function suggestionTemplate(lotId) {
  if (S().sugJeansVu || tous().some(t => /jean/i.test(t.cible?.categorie || ''))) return null;
  const jeans = modifiables(lotId).filter(i => /jean/i.test((i.fields.categorie || '') + ' ' + (i.fields.type || '')));
  if (jeans.length < 3) return null;
  const d = el(`<div class="sug"><span>You have <b>${jeans.length} pairs of jeans</b> in this batch. ICE suggests the template <b>« Jeans d'ICE »</b> : brand, gender, model, fit and W/L size in the right format.</span><button type="button" class="btn" data-a="voir">View</button><button type="button" class="btn primary" data-a="ok">Apply to my jeans</button><button type="button" class="btn ghost" data-a="x">✕</button></div>`);
  d.querySelector('[data-a="x"]').onclick = () => { sauver({ sugJeansVu: true }); d.remove(); };
  d.querySelector('[data-a="voir"]').onclick = () => editerTemplate(null, TEMPLATE_JEANS());
  d.querySelector('[data-a="ok"]').onclick = async () => { await enregistrerListe([...tous(), TEMPLATE_JEANS()]); await reappliquer(jeans); d.remove(); toast(`“Jeans d'ICE” applied to ${plur(jeans.length, "pair of jeans")}.`, { action: 'See the template', onAction: () => editerTemplate('jeans') }); };
  return d;
}

// ---------- Page « Modèles d\'annonce » ----------
export function rendreTemplates(c) {
  conteneur = c || conteneur; if (!conteneur) return;
  if (edition) return dessinerEditeur();
  const lot = lotActuel(), ex = exemple(null);
  conteneur.innerHTML = `<div class="tp-head"><div><h2>Listing templates</h2><p class="muted">The shape of your titles and descriptions. ICE fills in the boxes with each item's information.</p></div><button type="button" class="btn primary" id="tpNouveau">＋ Create a template</button></div>
    <div class="tp-list">${tous().map(t => { const n = lot ? modifiables(lot.id).filter(i => templateDe(i.fields)?.id === t.id).length : 0; const e = exemple(t); return `<div class="tp ${t.off ? 'off' : ''}" data-id="${esc(t.id)}">
      <div class="tp-t"><b>${esc(t.nom)}</b><span class="muted">for ${esc(cibleTexte(t))}</span>${t.off ? '<span class="pill">off</span>' : ''}</div>
      <div class="tp-ex"><small class="muted">Example:</small> ${esc(rendre(t, e.fields).titre)}</div>
      <div class="tp-chips">${(t.titre || []).map(k => `<span class="tk">${esc(typeof k === 'string' ? TOKENS[k]?.label || k : '« ' + k.lit + ' »')}</span>`).join('')}</div>
      <div class="tp-a">${lot && !lot.virtuel && n ? `<span class="muted">${plur(n, "listing")} of “${esc(lot.nom)}” follow it</span>` : ''}<button type="button" class="btn" data-a="edit">Edit</button><button type="button" class="btn ghost" data-a="off">${t.off ? 'Turn on' : 'Turn off'}</button>${t.id !== 'base' ? '<button type="button" class="btn ghost" data-a="suppr">Delete</button>' : ''}</div></div>`; }).join('')}</div>
    ${ex.exemple ? '' : '<p class="muted">The examples use a made-up item until your batch has a written listing.</p>'}`;
  conteneur.querySelector('#tpNouveau').onclick = creer;
  conteneur.querySelectorAll('.tp [data-a]').forEach(b => b.onclick = async () => {
    const id = b.closest('.tp').dataset.id, l = tous(), t = l.find(x => x.id === id);
    if (b.dataset.a === 'edit') return editerTemplate(id);
    if (b.dataset.a === 'off') { t.off = !t.off; await enregistrerListe(l); rendreTemplates(); return; }
    if (b.dataset.a === 'suppr' && await demander('Delete this template?', `“${esc(t.nom)}” will be deleted. Listings already written don't change.`, 'Delete', 'Cancel', true)) { await enregistrerListe(l.filter(x => x.id !== id)); rendreTemplates(); }
  });
}
const FICTIF = { titre: '', type: 'Jean', marque: "Levi's", modele: '501', coupe: 'droite', detail: 'patch cuir', mots_cles: 'vintage', matiere: '100 % coton', couleurs: 'Bleu', genre: 'Homme', categorie: 'Hommes > Vêtements > Jeans > Jeans droits', taille_wl: 'W32 L34', taille_fr: '42', taille: 'W32 L34', etat: 'Très bon état', defauts: '', mesuresListe: [{ nom: 'tour de taille', cm: 41 }, { nom: 'longueur', cm: 104 }], texte: 'Jean Levi\'s 501 coupe droite, denim épais.\nDélavage bleu moyen, patch cuir au dos.\nBoutons d\'origine.', hashtags: '#levis #501 #jeanvintage #levis501 #w32', prix_conseille: 26.9, sku: 'A12' };
function exemple(t) {
  const lot = lotActuel(); const l = lot ? itemsDe(lot.id).filter(i => i.fields?.titre) : [];
  const ok = t?.cible ? l.filter(i => templatePour(i.fields, [t])) : l;
  const i = ok[0] || X().items.find(x => x.fields?.titre && (!t?.cible || templatePour(x.fields, [t])));
  return i ? { fields: i.fields, item: i, exemple: true } : { fields: FICTIF, item: null, exemple: false };
}

// ---------- Créer un modèle ----------
function creer() {
  const v = modal({ titre: 'Create a template', corps: `
    <div class="lbl">FOR WHICH LISTINGS?</div>
    <div class="chips one" id="crPour"><button type="button" data-v="tout" class="on">All my listings</button><button type="button" data-v="type">One type of item</button></div>
    <div id="crType" hidden class="fi-2"><label>The category contains <input id="crCat" placeholder="Jeans, Pulls, Chaussures…"></label><label>Brand (optional) <input id="crMarque" placeholder="Levi's"></label></div>
    <div class="lbl" style="margin-top:14px">START FROM…</div>
    <div class="cr-src">
      <button type="button" class="btn" data-s="annonce">One of my listings<small>Paste a listing you like: ICE turns it into a template</small></button>
      <button type="button" class="btn" data-s="vinted" ${S().styleAppris?.template ? '' : 'disabled'}>Mes annonces Vinted<small>${S().styleAppris?.template ? 'The template learned from your account' : 'First “Learn from my account” (home page)'}</small></button>
      <button type="button" class="btn" data-s="zero">✏️ From scratch<small>Start from the basic template</small></button>
    </div>
    <div id="crColle" hidden><textarea id="crTxt" rows="8" placeholder="Paste the title, then the description of a listing"></textarea><p><button type="button" class="btn primary" id="crGo">Create the template →</button> <span class="muted" id="crMsg"></span></p></div>`, classe: 'petite' });
  let pour = 'tout';
  v.$('#crPour').onclick = e => { const b = e.target.closest('button'); if (!b) return; pour = b.dataset.v; v.$$('#crPour button').forEach(x => x.classList.toggle('on', x === b)); v.$('#crType').hidden = pour !== 'type'; if (pour === 'type') v.$('#crCat').focus(); };
  const cible = () => pour === 'type' ? { categorie: v.$('#crCat').value.trim(), marque: v.$('#crMarque').value.trim() || undefined } : null;
  const nomDe = c => c ? `${c.categorie || ''}${c.marque ? ' ' + c.marque : ''}`.trim() || 'Mon modèle' : 'Mon modèle';
  const ouvrir = base => { const c = cible(); if (pour === 'type' && !c.categorie) { toast('Enter the type of item (e.g. Jeans).'); return; } v.fermer(); editerTemplate(null, { id: X().uid(), nom: nomDe(c), cible: c, hashtags: 5, ...base }); };
  v.$$('[data-s]').forEach(b => b.onclick = () => {
    const s = b.dataset.s;
    if (s === 'zero') { const t = TEMPLATE_BASE(); return ouvrir({ titre: t.titre, description: t.description }); }
    if (s === 'vinted') { const t = S().styleAppris.template; return ouvrir({ titre: t.titre, description: t.description }); }
    v.$('#crColle').hidden = false; v.$('#crTxt').focus();
  });
  v.$('#crGo').onclick = () => X().busy(v.$('#crGo'), async () => {
    const txt = v.$('#crTxt').value.trim(); if (txt.length < 20) { v.$('#crMsg').textContent = 'Paste a full listing (title and description).'; return; }
    v.$('#crMsg').textContent = 'ICE is reading the listing…';
    const { data } = await templateDepuisAnnonce(S(), txt, t => { v.$('#crMsg').textContent = t; });
    const titre = (data.titre || []).map(k => String(k).toUpperCase().replace(/[^A-Z_]/g, '')).filter(k => TOKENS[k]);
    ouvrir({ titre: titre.length ? titre : TEMPLATE_BASE().titre, description: data.description || TEMPLATE_BASE().description });
  });
}

// ---------- Éditeur ----------
export function editerTemplate(id, brouillon) {
  const t = brouillon ? structuredClone(brouillon) : structuredClone(tous().find(x => x.id === id) || TEMPLATE_BASE());
  edition = { t, ex: null, nouveau: !!brouillon && !tous().some(x => x.id === brouillon.id) };
  allerAccueil('templates');
}
function dessinerEditeur() {
  const { t } = edition; const c = conteneur;
  const exs = (() => { const lot = lotActuel(); const l = (lot ? itemsDe(lot.id) : X().items).filter(i => i.fields?.titre); return l.length ? l : []; })();
  const ex = exs.find(i => i.id === edition.ex) || exs.find(i => !t.cible || templatePour(i.fields, [{ ...t, off: false }])) || exs[0];
  const f = ex?.fields || FICTIF, r = rendre(t, mesMots(f)), vd = vides(t, f), ph = ex ? photosDe(ex).find(p => !p.masquee) : null;
  c.innerHTML = `<div class="tpe">
    <div class="tpe-l">
      <a href="#" class="retour" id="tpRetour">‹ Listing templates</a>
      <input class="tpe-nom" id="tpNom" value="${esc(t.nom)}" ${t.id === 'base' ? 'readonly' : ''}>
      <div class="muted">${t.id === 'base' ? 'Used for all the listings that don\'t have a more specific template.' : `For: <b>${esc(cibleTexte(t))}</b>`} ${t.id !== 'base' ? '<a href="#" id="tpCible">change</a>' : ''}</div>
      <h3>Title <span class="cnt ${r.titre.length > 100 ? 'trop' : ''}">example: ${r.titre.length}/100</span></h3>
      <div class="tchips" id="tpChips">${(t.titre || []).map((k, i) => `<span class="tk ${typeof k === 'string' && !TOKENS[k]?.get(f, t) ? 'vide' : ''}" draggable="true" data-i="${i}" title="${esc(typeof k === 'string' ? TOKENS[k]?.aide || '' : 'Fixed text')}">${esc(typeof k === 'string' ? TOKENS[k]?.label || k : '« ' + k.lit + ' »')}<button type="button" data-del="${i}">✕</button></span>`).join('')}<span class="tadd"><button type="button" class="btn" id="tpAdd">＋ Add</button></span></div>
      <div class="tmenu" id="tpMenu" hidden>${TOKENS_TITRE.map(k => `<button type="button" data-k="${k}" title="${esc(TOKENS[k].aide)}">${esc(TOKENS[k].label)}</button>`).join('')}<button type="button" data-k="__lit">“Free text”</button></div>
      <p class="muted">Drag the boxes to change the order. If the title is over 100 characters, ICE first removes the least useful information (search keywords, made in, material…).${vd.titre.length ? ` Empty for this item: ${vd.titre.map(k => TOKENS[k].label).join(', ')}.` : ''}</p>
      <h3>Description <span class="cnt ${r.description.length > 2000 ? 'trop' : ''}">example: ${r.description.length}/2000</span></h3>
      <div class="tins">${TOKENS_DESC.map(k => `<button type="button" data-ins="${k}" title="${esc(TOKENS[k].aide)}">${esc(TOKENS[k].label)}</button>`).join('')}</div>
      <textarea id="tpDesc" rows="12">${esc(t.description || '')}</textarea>
      <p class="muted">Click a box to insert it where the cursor is. A line with an empty box disappears (e.g. no flaw → no “Défauts” line).${vd.description.length ? ` <b>Empty for this item:</b> ${vd.description.map(k => TOKENS[k].label).join(', ')}.` : ''}</p>
      <label>Always these hashtags <input id="tpFixes" maxlength="120" placeholder="#vintage #levis" value="${esc(t.hashtagsFixes || '')}"></label>
      <label>Number of hashtags <input type="number" id="tpHash" min="0" max="20" value="${Number(t.hashtags ?? 5)}" style="width:70px"></label>
      <div class="tpe-act"><button type="button" class="btn" id="tpAnnuler">Cancel</button><button type="button" class="btn primary" id="tpSave">Save</button></div>
    </div>
    <div class="tpe-r">
      <div class="muted">Preview on ${exs.length ? `<select id="tpEx">${exs.slice(0, 60).map(i => `<option value="${esc(i.id)}" ${i === ex ? 'selected' : ''}>${esc((i.fields.titre || '').slice(0, 50))}</option>`).join('')}</select>` : 'a made-up item'}</div>
      <div class="phone"><div class="ph-img">${ph ? `<img src="${X().thumbUrl(ph)}" alt="">` : '👖'}</div><div class="ph-c"><div class="ph-p">${euro(f.prix_conseille || 0)}</div><div class="ph-t">${esc(r.titre)}</div><div class="ph-s">${esc([f.taille_fr || f.taille, f.etat, f.marque].filter(Boolean).join(' · '))}</div><div class="ph-d">${esc(r.description)}</div></div></div>
    </div></div>`;
  lierEditeur();
}
function lierEditeur() {
  const c = conteneur, { t } = edition, $ = s => c.querySelector(s);
  const redessiner = () => { const d = $('#tpDesc'); const pos = d.selectionStart; t.description = d.value; dessinerEditeur(); const n = $('#tpDesc'); n.setSelectionRange(pos, pos); };
  $('#tpRetour').onclick = e => { e.preventDefault(); edition = null; rendreTemplates(); };
  $('#tpAnnuler').onclick = () => { edition = null; rendreTemplates(); };
  $('#tpNom').onchange = e => { t.nom = e.target.value.trim() || t.nom; };
  $('#tpCible')?.addEventListener('click', e => { e.preventDefault(); const cat = prompt('The category contains (e.g. Jeans, Pulls):', t.cible?.categorie || ''); if (cat === null) return; const m = prompt('Brand (optional):', t.cible?.marque || ''); t.cible = cat.trim() ? { categorie: cat.trim(), marque: (m || '').trim() || undefined } : null; dessinerEditeur(); });
  $('#tpEx')?.addEventListener('change', e => { edition.ex = e.target.value; dessinerEditeur(); });
  $('#tpFixes').onchange = e => { t.hashtagsFixes = (e.target.value.match(/[\p{L}\p{N}_]+/gu) || []).map(x => '#' + x.toLowerCase()).join(' '); dessinerEditeur(); };
  $('#tpHash').onchange = e => { t.hashtags = Math.max(0, Math.min(20, Number(e.target.value) || 0)); dessinerEditeur(); };
  $('#tpDesc').oninput = () => { t.description = $('#tpDesc').value; clearTimeout(lierEditeur.t); lierEditeur.t = setTimeout(redessiner, 700); };
  c.querySelectorAll('[data-ins]').forEach(b => b.onclick = () => { const d = $('#tpDesc'); const s = d.selectionStart ?? d.value.length, e = d.selectionEnd ?? s; const ins = `[${b.dataset.ins}]`; d.value = d.value.slice(0, s) + ins + d.value.slice(e); t.description = d.value; d.focus(); d.setSelectionRange(s + ins.length, s + ins.length); redessiner(); });
  c.querySelectorAll('[data-del]').forEach(b => b.onclick = e => { e.stopPropagation(); t.titre.splice(Number(b.dataset.del), 1); dessinerEditeur(); });
  $('#tpAdd').onclick = () => { $('#tpMenu').hidden = !$('#tpMenu').hidden; };
  c.querySelectorAll('#tpMenu [data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; if (k === '__lit') { const lit = prompt('Fixed text to put in the title (e.g. “Vintage”, “Y2K”, “ - ”):'); if (lit?.trim()) t.titre.push({ lit: lit.trim() }); } else t.titre.push(k); dessinerEditeur(); });
  // glisser-déposer des cases du titre
  let de = null;
  c.querySelectorAll('#tpChips .tk').forEach(ch => {
    ch.ondragstart = e => { de = Number(ch.dataset.i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'tk'); ch.classList.add('drag'); };
    ch.ondragend = () => ch.classList.remove('drag');
    ch.ondragover = e => { e.preventDefault(); ch.classList.add('cible'); };
    ch.ondragleave = () => ch.classList.remove('cible');
    ch.ondrop = e => { e.preventDefault(); const a = Number(ch.dataset.i); if (de === null || de === a) return; const [x] = t.titre.splice(de, 1); t.titre.splice(a, 0, x); de = null; dessinerEditeur(); };
  });
  $('#tpSave').onclick = async () => {
    t.description = $('#tpDesc').value;
    if (!t.titre.length) return toast('The title must have at least one box.');
    const l = tous(); const i = l.findIndex(x => x.id === t.id); if (i >= 0) l[i] = t; else l.push(t);
    await enregistrerListe(l);
    edition = null;
    const lot = lotActuel(); const concernes = lot && !lot.virtuel ? modifiables(lot.id).filter(it => templateDe(it.fields)?.id === t.id) : [];
    if (!concernes.length) { rendreTemplates(); toast(`Template “${esc(t.nom)}” saved.`); return; }
    const v = modal({ titre: 'Template saved ✓', classe: 'petite', corps: `<p><b>${plur(concernes.length, "listing")}</b> of “${esc(lot.nom)}” ${concernes.length > 1 ? 'peuvent' : 'peut'} follow this template.</p><p class="muted">ICE rewrites their title and description with the new template (each item's information doesn't change).</p>`, pied: '<button type="button" class="btn" data-r="tard">Later</button><button type="button" class="btn primary" data-r="go">Rewrite and go back to the batch</button>' });
    v.$('[data-r="tard"]').onclick = () => { v.fermer(); rendreTemplates(); };
    v.$('[data-r="go"]').onclick = async () => { v.fermer(); await reappliquer(concernes); await ouvrirLot(lot.id); toast(`${plur(concernes.length, "listing rewritten", "listings rewritten")} with “${esc(t.nom)}”.`); };
  };
}
