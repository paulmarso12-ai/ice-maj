// Site ICE : Ventes › Ballots. Un ballot = un lot d'ICE : pièces reçues, en ligne, vendues, restantes, et l'argent rentré sur l'argent payé.
// Lot (réglages) : fournisseur, recuLe, ecartes (pièces trop abîmées pour être vendues) ; partage et versements : voir partage.js.
// Annonce groupée : article.contenu = [{ item, masquees }], les articles d'origine tels quels, pour pouvoir les remettre un par un.
import { C, lots, lotParId, majLot, itemsDe, libresDe, photoVisible, photosDe, etape } from './v7/etat.js';
import { esc, euro, plur, modal, toast, demander } from './v7/ui.js';
import { ouvrirAchats, typeDe } from './achats.js';
import { cout, frais, signe } from './benefice.js';
import { plusieurs } from './comptes.js';
import { blocPartage, lierPartage, resumePartage } from './partage.js';
const cent = n => Math.round(n * 100) / 100, prix = i => Number(i.prixVente) || 0, affiche = i => Number(i.prixAffiche || i.fields?.prix_conseille) || 0;
export const pieces = i => i.contenu?.length || 1;
const nb = l => l.reduce((s, i) => s + pieces(i), 0);
const jour = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const jourTxt = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- Le compte d'un ballot ----------
export function compteBallot(l) {
  const its = itemsDe(l.id), vendus = its.filter(i => i.status === 'vendue'), ligne = its.filter(i => i.status === 'publiee'), attente = its.filter(i => !['vendue', 'publiee'].includes(i.status));
  const dansIce = nb(its), ecartes = Math.max(0, Number(l.ecartes) || 0), connu = Number(l.nbArticles) || 0, recus = Math.max(connu, dansIce + ecartes);
  const paye = Number(l.cout) || 0, rentre = cent(vendus.reduce((s, i) => s + prix(i) - frais(i), 0)), avenir = cent([...ligne, ...attente].reduce((s, i) => s + affiche(i), 0));
  const avecCout = vendus.filter(i => cout(i) != null && prix(i) > 0), perte = connu && paye ? cent(ecartes * paye / connu) : 0;
  return { its, recus, connu, ecartes, vendus: nb(vendus), ligne: nb(ligne), attente: nb(attente), photos: recus - dansIce - ecartes, ventes: vendus.length, paye, rentre, avenir, reste: cent(Math.max(0, paye - rentre)), gagne: cent(rentre - paye),
    vendu: cent(vendus.reduce((s, i) => s + prix(i), 0)), benefice: cent(avecCout.reduce((s, i) => s + prix(i) - cout(i) - frais(i), 0) - perte), sansCout: vendus.length - avecCout.length, perte };
}
const visibles = () => lots().filter(l => !l.virtuel && l.id !== 'ailleurs' && (Number(l.cout) > 0 || Number(l.nbArticles) > 0 || itemsDe(l.id).length)).sort((a, b) => !!a.archive - !!b.archive || (b.recuLe || b.createdAt || 0) - (a.recuLe || a.createdAt || 0));

const PARTS = [['vendus', 'vendu', 'vendus'], ['ligne', 'en ligne', 'en ligne'], ['attente', 'pas encore en ligne', 'pas encore en ligne'], ['photos', 'à photographier', 'à photographier'], ['ecartes', 'écarté', 'écartés']];
const barre = r => `<div class="bl-b" role="img" aria-label="${PARTS.filter(([k]) => r[k]).map(([k, a, b]) => `${r[k]} ${r[k] > 1 ? b : a}`).join(', ')}">${PARTS.filter(([k]) => r[k]).map(([k]) => `<i class="bl-${k}" style="flex:${r[k]}"></i>`).join('')}</div>
  <p class="bl-g"><b>${plur(r.recus, 'pièce')}</b>${PARTS.filter(([k]) => r[k]).map(([k, a, b]) => `<span><i class="bl-${k}"></i>${r[k]} ${r[k] > 1 ? b : a}</span>`).join('')}</p>`;
const ch = (t, x, s = '', c = '') => `<div class="ch"><span>${t}</span><b class="${c}">${x}</b>${s ? `<small>${s}</small>` : ''}</div>`;
const argent = r => `<div class="ac-chiffres bl-a">${ch('Payé', r.paye ? euro(r.paye) : '?')}${ch('Rentré', euro(r.rentre), r.ventes ? plur(r.ventes, 'vente') : '')}${!r.paye ? ch('Gagné', '?') : r.reste ? ch('Encore à rentrer', euro(r.reste)) : ch('Gagné', signe(r.gagne), 'ballot remboursé', 'plus')}${ch('Prix affichés', euro(r.avenir), 'ce qui n\'est pas vendu')}</div>`;

// ---------- La liste ----------
export const aDesBallots = () => visibles().length;
export function rendreBallots(z) {
  const l = visibles().map(x => ({ l: x, r: compteBallot(x) }));
  if (!l.length) { z.innerHTML = '<div class="ac-c ac-liste"><p class="ac-vide">Tes ballots arrivent ici dès que tu crées un lot dans « Mes lots ».</p></div>'; return; }
  const t = k => cent(l.reduce((s, x) => s + x.r[k], 0)), paye = l.filter(x => x.r.paye), p = cent(paye.reduce((s, x) => s + x.r.paye, 0)), rentre = cent(paye.reduce((s, x) => s + x.r.rentre, 0));
  const four = new Map(); for (const x of paye) { const n = (x.l.fournisseur || '').trim(); if (n) { const f = four.get(n.toLowerCase()) || four.set(n.toLowerCase(), { nom: n, n: 0, paye: 0, rentre: 0 }).get(n.toLowerCase()); f.n++; f.paye += x.r.paye; f.rentre += x.r.rentre; } }
  z.innerHTML = `${l.length > 1 ? `<div class="ac-c ac-chiffres bl-tout">${ch('Ballots', l.length)}${ch('Payé', p ? euro(p) : '?')}${ch('Rentré', euro(rentre))}${p > rentre || !p ? ch('Encore à rentrer', p ? euro(cent(p - rentre)) : '?') : ch('Gagné', signe(cent(rentre - p)), '', 'plus')}</div>` : ''}
    ${l.map(({ l: b, r }) => `<section class="ac-c bl${b.archive ? ' bl-fini' : ''}"><div class="bl-h"><div><b>${esc(b.nom)}</b><small>${[b.fournisseur ? esc(b.fournisseur) : '', `${b.recuLe ? 'reçu' : 'créé'} le ${jourTxt(b.recuLe || b.createdAt || Date.now())}`].filter(Boolean).join(' · ')}</small></div><button type="button" class="btn" data-ballot="${esc(b.id)}">Ouvrir</button></div>
      ${barre(r)}${argent(r)}${resumePartage(b, r)}${r.paye ? '' : `<button type="button" class="vf-lien" data-paye="${esc(b.id)}">Écrire ce que tu as payé</button>`}</section>`).join('')}
    ${four.size > 1 ? `<h2>Tes fournisseurs</h2><div class="ac-c ac-liste"><table class="ac-tab"><thead><tr><th>Fournisseur</th><th>Ballots</th><th>Payé</th><th>Rentré</th></tr></thead><tbody>${[...four.values()].sort((a, b) => b.rentre / b.paye - a.rentre / a.paye).map(f => `<tr><td>${esc(f.nom)}</td><td>${f.n}</td><td>${euro(cent(f.paye))}</td><td>${euro(cent(f.rentre))}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${plusieurs() ? '<p class="ac-note">Les ventes faites depuis tes autres comptes ne sont pas comptées ici.</p>' : ''}`;
  z.querySelectorAll('[data-ballot]').forEach(b => b.onclick = e => { e.stopPropagation(); ouvrirBallot(b.dataset.ballot); });
  z.querySelectorAll('[data-paye]').forEach(b => b.onclick = e => { e.stopPropagation(); ouvrirAchats(b.dataset.paye); });
}

// ---------- Un ballot ----------
// Une ligne par type acheté (« Ce que tu as payé »). Un article groupé compte pour chacun des articles dedans.
export function parType(l, r) {
  const lignes = l.achats?.mode === 'type' ? (l.achats.lignes || []).filter(x => x.nom?.trim() && x.nb > 0) : []; if (!lignes.length) return [];
  const o = new Map([...lignes.map(x => [x.id, { nom: x.nom, recus: x.nb, ligne: 0, vendus: 0, rentre: 0 }]), [null, { nom: 'Type pas trouvé', recus: null, ligne: 0, vendus: 0, rentre: 0 }]]);
  for (const i of r.its) {
    const dedans = i.contenu?.length ? i.contenu.map(x => x.item) : [i], tot = dedans.reduce((s, x) => s + affiche(x), 0);
    for (const x of dedans) { const t = o.get(typeDe(x, lignes)?.ligne.id ?? null); if (i.status === 'publiee') t.ligne++; if (i.status === 'vendue') { t.vendus++; t.rentre += (prix(i) - frais(i)) * (tot ? affiche(x) / tot : 1 / dedans.length); } }
  }
  return [...o.values()].filter(x => x.recus != null || x.ligne || x.vendus);
}
export function ouvrirBallot(id) {
  if (!lotParId(id)) return; let type = '';
  const v = modal({ titre: esc(lotParId(id).nom), classe: 'ballot', corps: '<div id="blC"></div>', onClose: () => C.ctx.render() });
  const dessin = () => {
    const l = lotParId(id); if (!l) return v.fermer(); const r = compteBallot(l), t = parType(l, r), groupes = r.its.filter(i => i.contenu?.length && i.status !== 'vendue');
    v.$('#blC').innerHTML = `${barre(r)}${argent(r)}
      <div class="bl-i"><label>Fournisseur <input id="blF" maxlength="60" list="blFs" placeholder="Facultatif" value="${esc(l.fournisseur || '')}"></label><datalist id="blFs">${[...new Set(lots().map(x => (x.fournisseur || '').trim()).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        <label>Reçu le <input id="blD" type="date" max="${jour(Date.now())}" value="${l.recuLe ? jour(l.recuLe) : ''}"></label><label>Écartés <input id="blE" inputmode="numeric" placeholder="0" title="Pièces trop abîmées pour être vendues" value="${r.ecartes || ''}"></label></div>
      ${t.length ? `<h3>Par type</h3><table class="ac-tab"><thead><tr><th>Type</th><th>Reçus</th><th>En ligne</th><th>Vendus</th><th>Rentré</th></tr></thead><tbody>${t.map(x => `<tr><td>${esc(x.nom)}</td><td>${x.recus ?? ''}</td><td>${x.ligne}</td><td>${x.vendus}</td><td>${euro(cent(x.rentre))}</td></tr>`).join('')}</tbody></table>` : ''}
      <h3>Annonces</h3><div class="bl-x"><button type="button" class="btn" data-x="grouper">Vendre plusieurs articles ensemble</button><button type="button" class="btn" data-x="ranger">Ajouter des annonces à ce ballot</button><button type="button" class="btn" data-x="paye">Ce que tu as payé</button></div>
      ${groupes.length ? `<div class="bl-gr">${groupes.map(i => `<div><span><b>${esc(i.fields?.titre || 'Annonce groupée')}</b><small>${plur(pieces(i), 'article')} · ${euro(affiche(i))} · ${i.status === 'publiee' ? 'en ligne' : 'pas encore en ligne'}</small></span>${i.status === 'publiee' ? '' : `<button type="button" class="vf-lien" data-defaire="${esc(i.id)}">Séparer</button>`}</div>`).join('')}</div>` : ''}
      ${blocPartage(l, r)}`;
    lierPartage(v.$('#blP'), id, dessin, () => compteBallot(lotParId(id)));
  };
  v.$('#blC').addEventListener('change', async e => {
    const x = e.target.id, w = e.target.value.trim(); if (!['blF', 'blD', 'blE'].includes(x)) return;
    if (x === 'blF') await majLot(id, { fournisseur: w }); else if (x === 'blD') await majLot(id, { recuLe: w ? new Date(w + 'T12:00').getTime() : null });
    else { const n = /^\d{1,5}$/.test(w) ? Number(w) : w ? null : 0, r = compteBallot(lotParId(id)); if (n == null) toast('Écris un nombre.'); else if (r.connu && n > r.connu - nb(r.its)) toast(`Il ne reste que ${plur(Math.max(0, r.connu - nb(r.its)), 'pièce')} hors d'ICE dans ce ballot.`); else await majLot(id, { ecartes: n }); }
    dessin();
  });
  v.$('#blC').addEventListener('click', async e => {
    const b = e.target.closest('[data-x],[data-defaire]'); if (!b) return;
    if (b.dataset.defaire) { if (!await demander('Séparer cette annonce ?', 'Chaque article reprend sa propre annonce. L\'annonce groupée disparaît d\'ICE.', 'Séparer', 'Retour')) return; const ok = await separer(b.dataset.defaire); toast(ok ? 'Articles séparés.' : 'Cette annonce est déjà en ligne ou vendue.'); return dessin(); }
    if (b.dataset.x === 'paye') { v.fermer(); return ouvrirAchats(id); }
    if (b.dataset.x === 'grouper') grouper(id, dessin); else ranger(id, dessin);
  });
  dessin();
}

// ---------- Choisir des articles ----------
const vignette = (i, on) => { const p = photoVisible(i); return `<label class="bl-v">${p ? `<img src="${C.ctx.thumbUrl(p)}" alt="" loading="lazy">` : '<i></i>'}<input type="checkbox" data-i="${esc(i.id)}" ${on ? 'checked' : ''}><span>${esc(i.fields?.titre || 'Sans titre')}<small>${[i.fields?.taille_fr || i.fields?.taille, euro(affiche(i))].filter(Boolean).map(esc).join(' · ')}</small></span></label>`; };
function choisir({ titre, note, l, bouton, mini, fin, suite = '' }) {
  if (!l.length) return toast(note.vide);
  const pris = new Set(), v = modal({ titre, classe: 'ballot', corps: `<p class="muted">${note.t}</p>${l.length > 8 ? '<input type="search" id="blQ" placeholder="Titre, marque ou taille" aria-label="Chercher"><button type="button" class="vf-lien" id="blT">Tout cocher</button>' : ''}<div class="bl-l"></div>${suite}`, pied: `<span id="blN"></span><button type="button" class="btn primary" id="blO" disabled></button>` });
  const plat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), vus = () => { const q = plat(v.$('#blQ')?.value).trim(); return l.filter(i => !q || q.split(/\s+/).every(m => plat([i.fields?.titre, i.fields?.marque, i.fields?.taille_fr, i.fields?.taille].join(' ')).includes(m))); };
  const maj = () => { v.$('#blO').disabled = pris.size < mini; v.$('#blO').textContent = bouton(pris.size); v.$('#blN').textContent = pris.size ? plur(pris.size, 'article') : ''; v.dispatchEvent(new CustomEvent('choix')); };
  const liste = () => { v.$('.bl-l').innerHTML = vus().map(i => vignette(i, pris.has(i.id))).join('') || '<p class="muted">Rien ne correspond.</p>'; };
  v.$('.bl-l').onchange = e => { const i = e.target.dataset.i; e.target.checked ? pris.add(i) : pris.delete(i); maj(); };
  if (v.$('#blQ')) { v.$('#blQ').oninput = liste; v.$('#blT').onclick = () => { const x = vus(), tous = x.every(i => pris.has(i.id)); x.forEach(i => tous ? pris.delete(i.id) : pris.add(i.id)); liste(); maj(); }; }
  v.$('#blO').onclick = async () => { v.$('#blO').disabled = true; if (await fin(l.filter(i => pris.has(i.id)), v) === false) maj(); else v.fermer(); };
  v.pris = () => l.filter(i => pris.has(i.id)); liste(); maj(); return v;
}
// Des annonces déjà en ligne, copiées du dressing ou rangées dans un autre lot : elles comptent alors dans ce ballot
function ranger(id, apres) {
  const l = C.ctx.items.filter(i => i.fields?.titre && C.ctx.lotDe(i) !== id && C.ctx.lotDe(i) !== 'ailleurs').sort((a, b) => (C.ctx.lotDe(b) === 'vinted') - (C.ctx.lotDe(a) === 'vinted') || (b.createdAt || 0) - (a.createdAt || 0));
  choisir({ titre: 'Ajouter des annonces', l, mini: 1, note: { t: 'Coche les annonces qui viennent de ce ballot. Rien ne change sur Vinted.', vide: 'Toutes tes annonces sont déjà dans ce ballot.' }, bouton: n => n ? `Ajouter ${n}` : 'Ajouter',
    fin: async pris => { for (const i of pris) { const x = await C.ctx.db.get('items', i.id); if (!x) continue; x.lotId = id; delete x.typeAchat; await C.ctx.db.put('items', x); } await C.ctx.load(); apres(); toast(`${plur(pris.length, 'annonce ajoutée', 'annonces ajoutées')}.`); } });
}

// ---------- Une seule annonce pour plusieurs articles ----------
const MAX_PHOTOS = 20; // limite de Vinted par annonce
const commun = (l, f) => { const x = [...new Set(l.map(i => String(f(i) || '').trim()).filter(Boolean))]; return { tous: x, seul: x.length === 1 && l.every(i => String(f(i) || '').trim()) ? x[0] : '' }; };
const plusFrequent = l => [...l.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
const ETATS = ['Neuf avec étiquette', 'Neuf sans étiquette', 'Très bon état', 'Bon état', 'Satisfaisant'];
const taille = i => i.fields?.taille_fr || i.fields?.taille || '';
export function annonceGroupee(l, prixVoulu) {
  const f = k => i => i.fields?.[k], marque = commun(l, f('marque')), type = commun(l, f('type')), t = commun(l, taille), cat = plusFrequent(l.map(f('categorie')).filter(Boolean));
  const pire = ETATS[Math.max(...l.map(i => ETATS.indexOf(i.fields?.etat)))] || ''; // l'état annoncé est celui de l'article le plus usé
  const couleurs = [...new Set(l.flatMap(i => String(i.fields?.couleurs || '').split(',').map(x => x.trim())).filter(Boolean))].slice(0, 2).join(', ');
  const nom = type.seul ? `${type.seul.toLowerCase()}${/[sx]$/i.test(type.seul) || /\s/.test(type.seul) ? '' : 's'}` : 'vêtements', titre = `Lot de ${l.length} ${nom}${marque.seul ? ' ' + marque.seul : ''}${t.seul ? ' taille ' + t.seul : ''}`.slice(0, 100);
  const lignes = l.map((i, k) => { const m = i.fields.mesures ? `, ${i.fields.mesures}` : '', d = i.fields.defauts && !/^(aucun|rien|ras|-)/i.test(i.fields.defauts.trim()) ? `, défaut : ${i.fields.defauts}` : ''; return `${k + 1}. ${i.fields.titre}${taille(i) && !i.fields.titre.split(/[\s,()]+/).includes(taille(i)) ? `, taille ${taille(i)}` : ''}, ${String(i.fields.etat || '').toLowerCase()}${m}${d}`.replace(/, (?=,|$)/g, ''); });
  const plancher = Math.ceil(Math.max(l.reduce((s, i) => s + (cout(i) || 0), 0), prixVoulu * .8)); // jamais vendu tout seul sous 80 % du prix choisi, ni sous ce qu'il a coûté
  return { titre, description: `${titre}, vendus ensemble.\n\n${lignes.join('\n')}\n\nLe prix est pour le lot complet.`, categorie: cat, genre: commun(l, f('genre')).seul, marque: marque.seul, modele: '', taille: t.seul || taille(l[0]), taille_fr: t.seul || taille(l[0]), etat: pire, couleurs, matiere: commun(l, f('matiere')).seul, mesures: '', defauts: '', sku: [...new Set(l.map(f('sku')).filter(Boolean))].join(' ').slice(0, 60), type: 'Lot', colis: l.length > 3 ? 'Grand' : 'Moyen',
    prix_conseille: prixVoulu, prix_plancher: Math.min(prixVoulu, Math.max(1, plancher)), a_verifier: '', provenance: { marque: 'photo', matiere: 'photo', modele: 'inconnu', taille: t.seul ? 'etiquette' : 'deduit' } };
}
function grouper(id, apres) {
  const l = itemsDe(id).filter(i => i.fields?.titre && etape(i) === 'prete' && !i.contenu && !i.vintedUrl);
  const v = choisir({ titre: 'Vendre plusieurs articles ensemble', l, mini: 2, note: { t: 'Coche les articles à mettre dans la même annonce. Ceux qui sont déjà en ligne n\'apparaissent pas.', vide: 'Aucune annonce prête dans ce ballot. Vérifie d\'abord celles qui attendent.' }, bouton: () => 'Créer l\'annonce',
    suite: '<label class="bl-p">Prix du lot <span class="saisie"><input id="blPx" inputmode="decimal" autocomplete="off"> €</span><small id="blPn"></small></label>',
    fin: async (pris, w) => {
      const p = Math.round(Number(w.$('#blPx').value.replace(',', '.').replace(/\s|€/g, '')) * 100) / 100; if (!(p >= 1)) { toast('Écris le prix du lot.'); w.$('#blPx').select(); return false; }
      const frais = (await Promise.all(pris.map(i => C.ctx.db.get('items', i.id)))).filter(x => x && !x.vintedUrl && ['prete', 'brouillon'].includes(x.status)); if (frais.length !== pris.length) { toast('Un de ces articles vient de changer. Recommence.'); await C.ctx.load(); return; }
      const q = (await chrome.storage.local.get('queue')).queue, file = new Set([q?.current?.itemId, ...(q?.ids || [])]); if (frais.some(i => file.has(i.id))) { toast('Un de ces articles est en train de partir sur Vinted.'); return false; }
      await creerGroupe(id, frais, p); await C.ctx.load(); apres(); toast('Annonce créée. Relis-la dans « Mes lots » avant de la publier.');
    } });
  if (!v) return; let touche = false; v.$('#blPx').oninput = () => { touche = true; };
  v.addEventListener('choix', () => { const x = v.pris(), s = x.reduce((a, i) => a + affiche(i), 0), c = x.map(cout); if (!touche) v.$('#blPx').value = x.length > 1 && s ? String(Math.max(1, Math.round(s * .8))) : ''; v.$('#blPn').textContent = s ? `Un par un : ${euro(cent(s))}${c.every(y => y != null) ? ` · payé ${euro(cent(c.reduce((a, b) => a + b, 0)))}` : ''}` : ''; });
}
export async function creerGroupe(id, l, p) {
  const g = { ...C.ctx.newItem([], id), fields: annonceGroupee(l, p), apercu: `Lot de ${l.length} articles`, redigeLe: Date.now(), contenu: [] }, couts = l.map(cout); if (couts.every(x => x != null)) g.coutAchat = cent(couts.reduce((a, b) => a + b, 0));
  // Photos : une de chaque article d'abord, puis les autres, chacun son tour. Au-delà de 20, elles restent cachées dans l'annonce.
  const par = l.map(i => { const ph = photosDe(i), vis = ph.filter(x => !x.masquee && x.vue !== 'sku'); return { vis, cache: ph.filter(x => !vis.includes(x)) }; }), montre = [];
  for (let k = 0; par.some(x => x.vis[k]); k++) for (const x of par) if (x.vis[k]) montre.push(x.vis[k]);
  const ecrits = [];
  l.forEach((item, k) => { g.contenu.push({ item, masquees: par[k].cache.filter(x => x.masquee).map(x => x.id) }); });
  const suite = [...montre.slice(MAX_PHOTOS), ...par.flatMap(x => x.cache)]; g.photoIds = [...montre.slice(0, MAX_PHOTOS), ...suite].map(x => x.id);
  for (const ph of [...montre, ...suite.filter(x => !montre.includes(x))]) { ph.itemId = g.id; if (suite.includes(ph)) ph.masquee = true; ecrits.push(['photos', ph]); }
  await C.ctx.db.putMany([['items', g], ...ecrits]); for (const i of l) await C.ctx.db.del('items', i.id); // l'annonce groupée est écrite avant : rien ne peut se perdre
  return g;
}
export async function separer(id) {
  const g = await C.ctx.db.get('items', id); if (!g?.contenu?.length || g.vintedUrl || !['prete', 'brouillon'].includes(g.status)) return false; const ecrits = [];
  for (const { item, masquees } of g.contenu) { item.lotId = C.ctx.lotDe(g); ecrits.push(['items', item]); for (const pid of item.photoIds || []) { const ph = await C.ctx.db.get('photos', pid); if (!ph) continue; ph.itemId = item.id; if (masquees.includes(pid)) ph.masquee = true; else delete ph.masquee; ecrits.push(['photos', ph]); } }
  await C.ctx.db.putMany(ecrits); await C.ctx.db.del('items', g.id); await C.ctx.load(); return true;
}
