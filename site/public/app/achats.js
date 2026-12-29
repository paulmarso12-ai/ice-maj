// Site ICE : ce que tu as payé pour un lot. Une ligne par type (nom, nombre, prix à l'unité) et le transport ; ICE calcule le vrai coût
// (prix + part de transport) et le donne à chaque article d'après son type. Celui qui ne connaît que le total écrit le total.
// Lot : achats = { mode: 'type' | 'total', lignes: [{ id, nom, nb, prix }], transport } ; cout et nbArticles en sont déduits.
// Article : typeAchat = ligne choisie par la personne. coutAchat (écrit à la main) passe toujours avant tout.
import { C, lots, lotParId, majLot, itemsDe, photoVisible } from './v7/etat.js';
import { esc, euro, plur, modal } from './v7/ui.js';
const $ = s => document.querySelector(s);
const nombre = v => { const t = String(v ?? '').trim().replace(/\s|€/g, '').replace(',', '.'), n = Number(t); return t && Number.isFinite(n) && n >= 0 ? n : null; };
const ecrire = n => n == null ? '' : String(n).replace('.', ',');
const cent = n => Math.round(n * 100) / 100;
const cle = () => Math.random().toString(36).slice(2, 9);

// ---------- Le compte ----------
const bonne = l => !!l.nom?.trim() && l.nb > 0 && l.prix != null;
const lignesDe = l => l?.achats?.mode === 'type' ? (l.achats.lignes || []).filter(bonne) : [];
export function bilan(a) {
  const l = (a?.lignes || []).filter(bonne), nb = l.reduce((s, x) => s + x.nb, 0), port = nb ? (a.transport || 0) / nb : 0;
  return { nb, total: cent(l.reduce((s, x) => s + x.nb * x.prix, 0) + (nb ? a.transport || 0 : 0)), vrai: x => cent(x.prix + port) };
}

// ---------- Reconnaître le type d'un article ----------
const simple = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const MEME = { jeans: 'jean', denim: 'jean', levis: 'levi', doudounes: 'doudoune', puffer: 'doudoune', velour: 'velours', corduroy: 'velours', cotele: 'velours', hoodie: 'sweat', sweatshirt: 'sweat', sweater: 'pull', chandail: 'pull', tricot: 'pull', tee: 'tshirt', veston: 'blazer', basket: 'chaussure', sneaker: 'chaussure' };
const racine = m => { const s = MEME[m] ? m : m.length > 3 && !/(ss|velours|ours)$/.test(m) ? m.replace(/[sx]$/, '') : m; return MEME[s] || s; };
const VIDES = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'en', 'et', 'a', 'au', 'pour', 'avec', 'd', 'l', 'lot', 'piece', 'marque', 'divers', 'mix', 'mixte', 'autre', 'type', 'article']);
const FLOUS = new Set(['premium', 'vintage', 'luxe', 'qualite', 'grade', 'basique', 'classique', 'standard', 'creme', 'neuf', 'b', 'c']); // ne se lisent pas toujours sur une annonce
// Le premier vêtement nommé dans le titre dit ce que c'est : « Veste en jean » est une veste
const HABITS = new Set(['jean', 'pantalon', 'chino', 'jogging', 'legging', 'short', 'bermuda', 'jupe', 'robe', 'combinaison', 'salopette', 'pull', 'gilet', 'cardigan', 'sweat', 'polaire', 'tshirt', 'polo', 'chemise', 'chemisier', 'blouse', 'top', 'debardeur', 'doudoune', 'veste', 'manteau', 'blouson', 'parka', 'trench', 'blazer', 'costume', 'survetement', 'maillot', 'chaussure', 'botte', 'bottine', 'sac', 'ceinture', 'casquette', 'bonnet', 'echarpe']);
const mots = t => simple(String(t || '').replace(/t-?shirt/gi, 'tshirt')).split(' ').filter(Boolean).map(racine);
const memo = new WeakMap();
const habitDe = m => { const h = m.find(x => HABITS.has(x)); return h === 'pantalon' && m.includes('jean') ? 'jean' : h; };
function lus(i) {
  const f = i.fields || {}, sig = [f.titre, f.marque, f.modele, f.matiere, f.categorie, f.genre].join('|'), m = memo.get(i); if (m?.sig === sig) return m;
  const r = { sig, fort: new Set(mots([f.titre, f.marque, f.modele, f.matiere].join(' '))), habit: habitDe(mots(f.titre)), faible: new Set(mots([String(f.categorie || '').replace(/^\s*Hommes?/i, 'homme').replace(/^\s*Femmes?/i, 'femme'), f.genre].join(' '))) };
  memo.set(i, r); return r;
}
// { ligne, sur } : la ligne de l'article ; sur = false quand la personne ferait bien d'y jeter un œil. null = pas trouvé.
export function typeDe(i, lignes) {
  const choisi = lignes.find(l => l.id === i.typeAchat); if (choisi) return { ligne: choisi, sur: true };
  if (!i.fields?.titre || !lignes.length) return null; if (lignes.length === 1) return { ligne: lignes[0], sur: true };
  const { fort, faible, habit } = lus(i), notes = [];
  for (const ligne of lignes) {
    const w = [...new Set(mots(ligne.nom))].filter(m => !VIDES.has(m)); if (!w.length || habit && w.some(m => HABITS.has(m)) && !w.includes(habit)) continue;
    let note = 0, flou = 0, manque = 0; for (const m of w) { if (fort.has(m)) note += 3; else if (faible.has(m)) note += 1; else if (FLOUS.has(m)) flou++; else manque++; }
    if (note && !manque) notes.push({ ligne, note: note - flou, flou });
  }
  notes.sort((a, b) => a.flou - b.flou || b.note - a.note); const [a, b] = notes; if (!a) return null;
  return { ligne: a.ligne, sur: !a.flou && !(b && (b.flou || b.note === a.note)) };
}
// Vrai coût d'un article. undefined : ce lot n'est pas compté par type. null : type pas trouvé.
export function coutParType(i) {
  const l = lotParId(C.ctx.lotDe(i)), lignes = lignesDe(l); if (!lignes.length) return undefined;
  const t = typeDe(i, lignes); return t ? bilan(l.achats).vrai(t.ligne) : null;
}
export const sansType = l => { const lignes = lignesDe(l); return lignes.length ? itemsDe(l.id).filter(i => i.fields?.titre && i.coutAchat == null && !typeDe(i, lignes)).length : 0; };

// ---------- Le formulaire ----------
const vide = () => ({ id: cle(), nom: '', nb: null, prix: null });
// Annonces déjà écrites : les types et les nombres sont proposés, il ne reste que les prix à mettre
function deviner(l) {
  const n = new Map(); for (const i of itemsDe(l.id)) { const m = String(i.fields?.titre || '').trim().split(/\s+/)[0]; if (m) n.set(racine(simple(m)), { nom: m, nb: (n.get(racine(simple(m)))?.nb || 0) + 1 }); }
  return [...n.values()].sort((a, b) => b.nb - a.nb).slice(0, 6).map(x => ({ ...vide(), ...x }));
}
const depart = l => { const a = l.achats; if (a) return { mode: a.mode, transport: a.transport ?? null, lignes: (a.lignes?.length ? a.lignes : [vide()]).map(x => ({ ...x })) }; const d = deviner(l); return { mode: l.cout ? 'total' : 'type', transport: null, lignes: d.length ? d : [vide()] }; };

function formulaire(z, l, fini) {
  const a = depart(l); let cout = l.cout || null, nb = l.nbArticles || null;
  const noms = [...new Set(lots().flatMap(x => (x.achats?.lignes || []).map(y => y.nom?.trim())).filter(Boolean))];
  const garder = async () => {
    const b = bilan(a), type = a.mode === 'type'; if (type && !b.nb && !l.achats) return; // rien d'écrit encore
    await majLot(l.id, { achats: { mode: a.mode, transport: a.transport, lignes: a.lignes.filter(x => x.nom.trim() || x.prix != null) }, cout: type ? b.total : cout || 0, nbArticles: type ? b.nb : nb || 0 });
    l = lotParId(l.id) || l; fini?.();
  };
  const compte = () => {
    const b = bilan(a); a.lignes.forEach((x, k) => { const e = z.querySelectorAll('.pt-v')[k]; if (e) e.textContent = bonne(x) ? euro(b.vrai(x)) : ''; });
    const t = z.querySelector('.pt-t'); if (t) t.innerHTML = b.nb ? `<b>${euro(b.total)}</b> pour ${plur(b.nb, 'article')}` : ''; z.querySelector('.pt-z')?.classList.toggle('plein', !!b.nb);
  };
  const dessiner = () => {
    const type = a.mode === 'type';
    z.innerHTML = `<div class="chips one pt-m" role="group" aria-label="Comment"><button type="button" data-m="type" aria-pressed="${type}" class="${type ? 'on' : ''}">Par type</button><button type="button" data-m="total" aria-pressed="${!type}" class="${type ? '' : 'on'}">Juste le total</button></div>`
      + (type ? `<div class="pt-z"><div class="pt-l pt-h"><span>Type</span><span>Nombre</span><span>Prix l'un</span><span class="pt-v0">Vrai coût</span><i></i></div>
        ${a.lignes.map((x, k) => `<div class="pt-l" data-k="${k}"><input data-c="nom" list="ptNoms" maxlength="40" value="${esc(x.nom)}" placeholder="${['Jeans Levi\'s', 'Doudounes', 'Pantalons velours'][k] || 'Type'}" aria-label="Type"><input data-c="nb" inputmode="numeric" value="${ecrire(x.nb)}" placeholder="0" aria-label="Nombre"><label class="pt-e"><input data-c="prix" inputmode="decimal" value="${ecrire(x.prix)}" placeholder="0" aria-label="Prix d'un article"> €</label><b class="pt-v"></b><button type="button" data-x aria-label="Retirer ce type" ${a.lignes.length > 1 ? '' : 'disabled'}>✕</button></div>`).join('')}
        <div class="pt-b"><button type="button" class="vf-lien" data-plus>+ Ajouter un type</button></div>
        <div class="pt-b pt-p"><label>Transport <span class="pt-e"><input data-c="transport" inputmode="decimal" value="${ecrire(a.transport)}" placeholder="0" aria-label="Transport"> €</span></label><span class="pt-t"></span></div><datalist id="ptNoms">${noms.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>`
        : `<div class="pt-b pt-p"><label>Payé en tout <span class="pt-e"><input data-c="cout" inputmode="decimal" value="${ecrire(cout)}" placeholder="0" aria-label="Payé en tout"> €</span></label><label>Nombre d'articles <input data-c="n" inputmode="numeric" value="${ecrire(nb)}" placeholder="0" aria-label="Nombre d'articles"></label></div>`);
    if (type) compte();
  };
  z.oninput = e => {
    const c = e.target.dataset.c; if (!c) return; const v = e.target.value, n = nombre(v), entier = n == null ? null : Math.round(n);
    if (c === 'transport') a.transport = n; else if (c === 'cout') cout = n; else if (c === 'n') nb = entier; else a.lignes[e.target.closest('[data-k]').dataset.k][c] = c === 'nom' ? v : c === 'nb' ? entier : n;
    e.target.classList.toggle('mal', c !== 'nom' && !!v.trim() && n == null); if (a.mode === 'type') compte();
  };
  z.onchange = garder;
  z.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { a.mode = b.dataset.m; dessiner(); if (bilan(a).nb || cout) await garder(); }
    else if ('plus' in b.dataset) { a.lignes.push(vide()); dessiner(); [...z.querySelectorAll('[data-c="nom"]')].at(-1).focus(); }
    else if ('x' in b.dataset) { a.lignes.splice(b.closest('[data-k]').dataset.k, 1); dessiner(); await garder(); }
  };
  z.onkeydown = e => { // Entrée : le champ suivant, puis une nouvelle ligne
    if (e.key !== 'Enter' || !e.target.dataset.c) return; e.preventDefault(); const l = [...z.querySelectorAll('input[data-c]')], s = l[l.indexOf(e.target) + 1];
    if (e.target.dataset.c === 'prix' && (!s || s.dataset.c === 'transport') && bonne(a.lignes.at(-1))) z.querySelector('[data-plus]').click(); else s ? s.focus() : e.target.blur();
  };
  dessiner();
}

// ---------- Qui est quoi : les articles rangés par type ----------
function rangement(z, idLot) {
  const pris = new Set();
  const dessiner = () => {
    const l = lotParId(idLot), lignes = lignesDe(l), its = lignes.length > 1 ? itemsDe(idLot).filter(i => i.fields?.titre) : []; z.hidden = !its.length; if (!its.length) return;
    const groupes = new Map([[null, []], ...lignes.map(x => [x.id, []])]); for (const i of its) { const t = typeDe(i, lignes); groupes.get(t?.ligne.id ?? null).push([i, t?.sur !== false]); }
    const vignette = ([i, sur]) => { const p = photoVisible(i); return `<button type="button" data-i="${esc(i.id)}" class="${pris.has(i.id) ? 'on' : ''}${sur ? '' : ' doute'}" aria-pressed="${pris.has(i.id)}" title="${esc(i.fields.titre)}">${p ? `<img src="${C.ctx.thumbUrl(p)}" alt="${esc(i.fields.titre)}" loading="lazy">` : '<i></i>'}</button>`; };
    z.innerHTML = `<h3>Qui est quoi</h3><p class="po-n">${pris.size ? `${plur(pris.size, 'article choisi', 'articles choisis')} : clique sur le bon type.` : 'ICE a rangé tes articles. Une erreur ? Clique sur la photo, puis sur le bon type.'}</p>`
      + [[null, 'Pas trouvé'], ...lignes.map(x => [x.id, x.nom, x.nb])].filter(([id]) => id || groupes.get(null).length).map(([id, nom, nb]) => { const g = groupes.get(id);
        return `<div class="qq${id ? '' : ' qq0'}"><${id && pris.size ? `button type="button" class="btn" data-t="${esc(id)}"` : 'b'}>${esc(nom)}</${id && pris.size ? 'button' : 'b'}><small class="${id && g.length > nb ? 'trop' : ''}">${g.length}${id ? ` sur ${nb}` : ''}</small><div>${g.map(vignette).join('')}</div></div>`; }).join('');
  };
  z.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.i) { pris.has(b.dataset.i) ? pris.delete(b.dataset.i) : pris.add(b.dataset.i); return dessiner(); }
    const l = [...pris]; pris.clear(); for (const id of l) { const i = C.ctx.itemParId(id); if (i) { i.typeAchat = b.dataset.t; await C.ctx.db.put('items', i); } } dessiner();
  };
  dessiner(); return dessiner;
}

export function ouvrirAchats(idLot) {
  const l = lotParId(idLot); if (!l || l.virtuel) return;
  const v = modal({ titre: 'Ce que tu as payé', classe: 'achats', corps: '<div id="ptF"></div><div id="ptQ"></div>', pied: '<button type="button" class="btn primary" data-ok>Terminé</button>', onClose: () => { dessine = ''; C.ctx.render(); } });
  const refaire = rangement(v.$('#ptQ'), idLot); formulaire(v.$('#ptF'), l, refaire);
  v.$('[data-ok]').onclick = async () => { document.activeElement?.blur?.(); await Promise.resolve(); v.fermer(); };
}

// Le même formulaire dans les questions du lot
let dessine = '';
export function dessinerAchats(l) {
  const z = $('#payeLot'); if (!z || l.virtuel) return; const sig = l.id + JSON.stringify([l.achats, l.cout, l.nbArticles]);
  if (dessine === sig || dessine.startsWith(l.id) && z.contains(document.activeElement)) return; dessine = sig; formulaire(z, l, () => { const x = lotParId(l.id); if (x) dessine = x.id + JSON.stringify([x.achats, x.cout, x.nbArticles]); });
}
