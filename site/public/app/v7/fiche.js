// ICE v7.0 – fiche détaillée d'une annonce (panneau à droite)
import { C, S, photosDe, etape, COULEURS, COUL_HEX, PROV_TXT, itemsDe, lotActuel } from './etat.js';
import { panneau, esc, euro, toast, demander, modal, loupe, el } from './ui.js';
import { grilleTailles, mesuresTexte, colisPour } from '../lib/tpl.js';
import { photoMesures } from '../ajouts.js';
import { ouvrirRetouche, rangerPhotosItem, pivoterPhoto, ajouterPhotosItem } from './photos.js';
import { apresPrix, apresDescription } from './appris.js';
import { templateDe, reappliquer, editerTemplate } from './templates.js';
import { ouvrirTrancher } from './trancher.js';
import { prixVu } from '../marche.js';
import { moitieDroite, trait, sansTrait } from '../glisser.js';
import { remettreOriginale, aRemettre, outilsPhoto, refairePhoto } from '../portees.js';
import { boutonPub, puces } from '../prets.js';
import { ouvrirPublication } from './publier.js';
addEventListener('ice-photo-faite', () => { if (ficheOuverte()) dessiner(false); });
import { blocFiche, lierFiche } from '../benefice.js';
import { separer, supprimer, ecrire } from './articles.js';
import { ciseaux } from './lot.js';
import { reglerAVerifier, noterDejaEnLigne } from './publier.js';

let P = null, ordre = [];
const ctx = () => C.ctx;
const ETIQ = { analyse: 'En analyse', trancher: 'À vérifier', prete: 'Prête', publiee: 'Publiée', vendue: 'Vendue' };
export const ficheOuverte = () => (P?.isConnected ? P : null);
// v8.9.7 : ce qu'ICE a vu sur Vinted pour le prix (annonces semblables), ou pourquoi l'estimation de l'IA est restée
function ligneMarche(m, f) {
  if (!m) return '';
  if (m.applique) return Number(f.prix_ia) > 0 && Number(f.prix_ia) !== Number(f.prix_conseille) ? `<p class="muted"><a href="#" data-a="prixIA">↺ Prendre l'estimation de l'IA (${euro(f.prix_ia)})</a></p>` : '';
  const vu = m.n >= 5 ? ` Sur Vinted : ${m.q1 === m.q3 ? `autour de ${euro(m.q1)}` : `entre ${m.q1} et ${m.q3} €`} (${m.n} annonces semblables, prix affichés).` : '';
  return m.raison || vu ? `<p class="muted">Prix de l'IA gardé${m.raison ? ' : ' + esc(m.raison) : ''}.${vu}</p>` : '';
}
export function ouvrirFiche(id, o) {
  if (o?.length) ordre = o;
  if (!ficheOuverte()) P = panneau({ classe: 'fiche', onClose: () => { P = null; document.querySelectorAll('#tableau tr.actif').forEach(t => t.classList.remove('actif')); } });
  P.itemId = id; dessiner(true);
  document.querySelectorAll('#tableau tr.actif').forEach(t => t.classList.remove('actif'));
  document.querySelector(`#tableau tr[data-id="${CSS.escape(id)}"]`)?.classList.add('actif');
}
export function rafraichirFiche() {
  if (!ficheOuverte()) return;
  if (P.dataset.coupe) return;
  const a = document.activeElement; if (P.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; // on ne redessine pas pendant que tu écris
  dessiner(false);
}
const sauverIt = it => ctx().db.put('items', it);
let tSave = null, tRendu = null;
function plusTard(it) { clearTimeout(tSave); tSave = setTimeout(() => sauverIt(it), 350); clearTimeout(tRendu); tRendu = setTimeout(() => { P && (P.dataset.calme = '1'); ctx().render(); P && delete P.dataset.calme; }, 900); }

function dessiner(haut) {
  const it = ctx().items.find(i => i.id === P.itemId); if (!it) { P.fermer(); return; }
  const f = it.fields, k = ordre.indexOf(it.id), e = etape(it), q = e === 'trancher' ? ctx().questions(it) : [];
  const ph = photosDe(it), pv = f.provenance || {}, vu = it.vu || {};
  const defaut = String(f.defauts || '').trim() && !/^(aucun|rien|ras|-|non|néant)\.?$/i.test(String(f.defauts).trim());
  const t = templateDe(f);
  const scroll = haut ? 0 : P.querySelector('.fi-b')?.scrollTop || 0;
  const prov = c => vu[c] ? '<span class="prov ok">confirmé par toi</span>' : pv[c] && pv[c] !== 'inconnu' ? `<span class="prov ${pv[c]}">${PROV_TXT[pv[c]]}</span>` : '';
  const marques = [...new Set(ctx().items.map(i => i.fields?.marque).filter(Boolean))].sort();
  const cats = [...new Set(ctx().items.map(i => i.fields?.categorie).filter(Boolean))].sort();
  const coul = String(f.couleurs || '').split(',').map(s => s.trim()).filter(Boolean);
  const mes = Array.isArray(f.mesuresListe) ? f.mesuresListe : [];
  P.innerHTML = `
  <div class="fi-h">
    <button type="button" class="nav" data-nav="-1" ${k <= 0 ? 'disabled' : ''} title="Annonce précédente">‹</button><button type="button" class="nav" data-nav="1" ${k < 0 || k >= ordre.length - 1 ? 'disabled' : ''} title="Annonce suivante">›</button>
    <span class="muted">${k >= 0 ? `${k + 1} / ${ordre.length}` : ''}</span><span class="pill ${e}">${ETIQ[e]}</span>${it.vintedUrl ? `<a class="muted" href="${esc(it.vintedUrl)}" target="_blank">Voir sur Vinted ›</a>` : ''}
    <button type="button" class="x" title="Fermer (Échap)">✕</button>
  </div>
  <div class="fi-b">
    ${defaut ? `<div class="ban def">⚠️ <b>Défaut repéré :</b> ${esc(f.defauts)}<br><small>Il est écrit dans l'annonce. Vérifie-le sur les photos (il doit rester visible).</small></div>` : ''}
    ${it.aVerifier ? `<div class="ban q">⚠️ <b>Publication à vérifier :</b> ICE a cliqué « Ajouter » mais Vinted n'a pas confirmé. Elle est sans doute en ligne : ICE ne la refera pas toute seule. <span class="fi-av"><button type="button" class="btn" data-a="enLigne">✓ Elle est en ligne</button><button type="button" class="btn" data-a="pasEnLigne">Elle n'y est pas : la remettre</button></span></div>` : ''}
    ${it.photosChangees ? '<div class="ban q"><b>Les photos ont changé.</b> L\'annonce parle peut-être d\'un autre article. <button type="button" class="btn" data-a="refaire">Réécrire l\'annonce</button></div>' : ''}
    ${puces(it).length ? `<p class="muted fi-doux">À relire, sans obligation : ${puces(it).map(esc).join(' · ')}</p>` : ''}${q.length ? `<div class="ban q">❓ <b>À vérifier :</b> ${q.map(esc).join(' · ')} <button type="button" class="btn alerte" data-a="trancher">Vérifier cette annonce</button></div>` : ''}
    <section><div class="fi-st"><b>Photos</b> <span class="muted">${ph.length} · glisse pour changer l'ordre · la 1re est la couverture</span></div>
      <div class="fi-tools">${ph.length > 1 && (it.status === 'brouillon' || it.status === 'prete') ? '<button type="button" class="btn" data-a="separer">✂ Séparer</button>' : ''}<button type="button" class="btn" data-a="ranger">Ranger les photos</button><button type="button" class="btn" data-a="pivoterTout">↻ Tout pivoter</button>${f.mesuresListe?.length ? '<button type="button" class="btn" data-a="photoMes">Photo des mesures</button>' : ''}${(() => { const b = ctx().restePhotos?.()?.premium ? ' bientot" title="Pas disponible pour l\'instant : bientôt dans la version premium' : ''; return `<button type="button" class="btn${b}" data-a="ameliorer">✨ Améliorer</button><button type="button" class="btn${b}" data-a="portee">Portée</button>`; })()}<label class="btn">＋ Photos<input type="file" accept="image/*,.heic,.heif" multiple hidden data-a="ajout"></label>${ctx().modeIA?.(S()) === 'serveur' ? `<span class="fi-reste" data-reste-photos>${esc(ctx().texteRestePhotos?.() || '')}</span>` : ''}</div>
      <div class="fi-grid">${ph.map((p, i) => `<div class="fp ${p.masquee ? 'masq' : ''}" draggable="true" data-pid="${esc(p.id)}"><img src="${ctx().thumbUrl(p)}" alt=""><span class="n">${i === 0 ? '★ couverture' : i + 1}</span>${p.generated ? `<span class="g">${p.generated === 'portee' ? 'portée' : p.generated === 'mesures' ? 'mesures' : 'retouchée'}</span>` : ctx().vueChip?.(p) || ''}${p.masquee ? '<span class="m">masquée</span>' : ''}
        <div class="fp-t"><button type="button" data-p="cover" title="Mettre en couverture">⭐</button><button type="button" data-p="rot" title="Pivoter">↻</button><button type="button" data-p="masq" title="${p.masquee ? 'Remettre dans l\'annonce' : 'Masquer (pas publiée)'}">${p.masquee ? '👁' : '🙈'}</button><button type="button" data-p="dep" title="Déplacer vers une autre annonce">⇄</button><button type="button" data-p="del" title="Supprimer">🗑</button></div>${it.status === 'brouillon' || it.status === 'prete' ? outilsPhoto(p) : aRemettre(p) ? '<button type="button" class="remettre" data-remettre>Remettre ma photo</button>' : ''}</div>`).join('') || '<p class="muted">Aucune photo.</p>'}</div>
    </section>
    <section><div class="fi-st"><b>Titre</b><span class="cnt" data-cnt="titre">${(f.titre || '').length}/100</span></div><input data-k="titre" maxlength="100" value="${esc(f.titre || '')}">
      <div class="fi-st"><b>Description</b><span class="cnt" data-cnt="description">${(f.description || '').length}/2000</span></div><textarea data-k="description" rows="11" maxlength="2000">${esc(f.description || '')}</textarea>
      <div class="fi-tpl">${t ? `Modèle : <b>${esc(t.nom)}</b> · <a href="#" data-a="reappliquer">réappliquer</a> · <a href="#" data-a="editTpl">modifier le modèle</a>` : 'Aucun modèle actif'}${f.description_ia ? ' · <a href="#" data-a="texteIA">reprendre le texte d\'ICE</a>' : ''}</div>
    </section>
    <section class="fi-2"><label>Prix <span class="euro"><input data-k="prix_conseille" type="number" step="0.1" min="1" value="${esc(f.prix_conseille ?? '')}"> €</span></label><label>Prix plancher <span class="euro"><input data-k="prix_plancher" type="number" step="0.5" min="0" value="${esc(f.prix_plancher ?? '')}"> €</span></label></section>${blocFiche(it)}
    ${S().negoAuto || S().baisseAuto ? `<section class="fi-non">${S().negoAuto ? `<label><input type="checkbox" data-non="negoOff" ${it.negoOff ? 'checked' : ''}> Ne pas négocier cet article</label>` : ''}${S().baisseAuto ? `<label><input type="checkbox" data-non="baisseOff" ${it.baisseOff ? 'checked' : ''}> Ne pas baisser son prix</label>` : ''}</section>` : ''}
    ${f.prix_propose && Number(f.prix_propose) !== Number(f.prix_conseille) ? `<p><a href="#" data-a="prixPropose">↺ Revenir au prix proposé (${euro(f.prix_propose)})</a></p>` : ''}
    ${prixVu(it, f)}
    <section><div class="fi-st"><b>État</b></div><div class="chips one" data-ch="etat">${ctx().ETATS.map(x => `<button type="button" data-v="${esc(x)}" class="${f.etat === x ? 'on' : ''}">${esc(x)}</button>`).join('')}</div></section>
    <section><div class="fi-st"><b>Taille du colis</b><span class="muted">Vinted calcule les frais de port avec</span></div><div class="chips one" data-ch="colis">${['Petit', 'Moyen', 'Grand'].map(x => `<button type="button" data-v="${x}" class="${(f.colis || colisPour(f)) === x ? 'on' : ''}">${x}</button>`).join('')}</div></section>
    <section class="attrs">
      <label>Marque ${prov('marque')}<input data-k="marque" list="fiMarques" value="${esc(f.marque || '')}"><span class="sugg">${['Sans marque', 'Vintage Dressing'].map(m => `<button type="button" data-set="marque" data-v="${m}">${m}</button>`).join('')}</span></label>
      <label>Modèle ${prov('modele')}<input data-k="modele" value="${esc(f.modele || '')}" placeholder="ex. 501, Custom Slim Fit…"></label>
      <label class="w2">Catégorie <input data-k="categorie" list="fiCats" value="${esc(f.categorie || '')}" placeholder="Hommes > Vêtements > Jeans > Jeans droits"></label>
      <label>Taille ${prov('taille')}<span class="taille"><b>${esc(f.taille_wl ? f.taille_wl + (f.taille_fr ? ' (' + f.taille_fr + ')' : '') : f.taille_fr || f.taille || '—')}</b><button type="button" class="btn" data-a="taille">Choisir</button></span><small class="muted">étiquette : ${esc(f.taille || '—')}</small></label>
      <label>Matière ${prov('matiere')}<input data-k="matiere" value="${esc(f.matiere || '')}"></label>
      <label>Type <input data-k="type" value="${esc(f.type || '')}" placeholder="Jean, Pull…"></label>
      <label>Genre <input data-k="genre" value="${esc(f.genre || '')}"></label>
      <div class="w2"><b>Couleur</b> <span class="muted">(2 au plus)</span><div class="coul">${COULEURS.map(c => `<button type="button" data-coul="${esc(c)}" class="${coul.includes(c) ? 'on' : ''}" title="${esc(c)}"><i style="background:${COUL_HEX[c]}"></i>${esc(c)}</button>`).join('')}</div></div>
    </section>
    <datalist id="fiMarques">${marques.map(m => `<option value="${esc(m)}">`).join('')}<option value="Sans marque"><option value="Vintage Dressing"></datalist>
    <datalist id="fiCats">${cats.map(m => `<option value="${esc(m)}">`).join('')}</datalist>
    <section><div class="fi-st"><b>Mensurations</b><span class="muted">à plat, en cm</span></div>
      <div class="mes">${mes.map((m, i) => `<div class="me"><input data-mn="${i}" value="${esc(m.nom)}" placeholder="largeur aisselles"><input data-mc="${i}" type="number" step="0.5" value="${esc(m.cm)}"> cm<button type="button" class="btn ghost" data-mdel="${i}">✕</button></div>`).join('')}</div>
      <button type="button" class="btn" data-a="mesAjout">＋ Ajouter une mesure</button></section>
    <section class="fi-2"><label>SKU (ta référence) <input data-k="sku" value="${esc(f.sku || '')}" placeholder="A12"></label><label>Notes pour l'IA <input data-k="notes" value="${esc(f.notes || '')}" placeholder="ex. petite tache manche gauche"></label></section>
    <details class="fi-an"><summary>▸ Analyse des photos</summary>
      ${f.a_verifier ? `<p><b>À vérifier :</b> ${esc(f.a_verifier)}</p>` : ''}
      <p>Provenance des infos : ${['marque', 'taille', 'matiere', 'modele'].map(c => `${c} : ${vu[c] ? 'confirmé par toi' : PROV_TXT[pv[c]] || '—'}`).join(' · ')}</p>
      ${f.mots_cles ? `<p>Mots pour le référencement : ${esc(f.mots_cles)}</p>` : ''}${f.made_in ? `<p>Made in : ${esc(f.made_in)}</p>` : ''}
      ${it.remplacements?.length ? `<p>≈ Remplacements à la publication : ${esc(it.remplacements.join(' · '))}</p>` : ''}
      ${f.titre_ia ? `<p class="muted">Titre écrit par ICE : ${esc(f.titre_ia)}</p>` : ''}
    </details>
  </div>
  <div class="fi-f"><button type="button" class="btn ghost" data-a="suppr">Supprimer</button><button type="button" class="btn" data-a="ia">Réécrire</button>${it.status === 'brouillon' || it.status === 'prete' ? `<button type="button" class="btn ghost fi-deja" data-a="dejaEnLigne" title="Tu l'as déjà mise en ligne sur Vinted : ICE la note publiée, elle quitte les groupes de photos et ne repartira pas">Déjà en ligne ?</button><button type="button" class="btn" data-a="ok">${it.status === 'prete' && it.tranche ? 'Suivante' : 'C\'est bon'}</button>${boutonPub(it)}` : ''}</div>`;
  P.querySelector('.fi-b').scrollTop = scroll;
  lier(it);
}

function lier(it) {
  const f = it.fields, X = ctx();
  P.querySelector('.x').onclick = () => P.fermer();
  P.querySelector('[data-pub1]')?.addEventListener('click', () => { const id = it.id; P.fermer(); ouvrirPublication([id]); }); P.querySelector('[data-verif1]')?.addEventListener('click', () => { P.fermer(); ouvrirTrancher([it.id]); });
  P.querySelectorAll('.fp [data-photo-ia], .fp [data-remettre]').forEach(b => b.onclick = e => { e.stopPropagation(); const p = X.photoParId(b.closest('.fp').dataset.pid); if (!p) return; if (!b.dataset.photoIa) return remettreOriginale(p).then(() => dessiner(false)); refairePhoto(p, b.dataset.photoIa); dessiner(false); });
  P.querySelectorAll('[data-non]').forEach(b => b.onchange = async () => { it[b.dataset.non] = b.checked; await sauverIt(it); });
  P.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => aller(Number(b.dataset.nav)));
  // champs texte
  P.querySelectorAll('[data-k]').forEach(inp => {
    const k = inp.dataset.k, avant = f[k];
    inp.oninput = () => {
      f[k] = inp.type === 'number' ? (inp.value === '' ? null : Number(inp.value)) : inp.value;
      const c = P.querySelector(`[data-cnt="${k}"]`); if (c) c.textContent = `${inp.value.length}/${k === 'titre' ? 100 : 2000}`;
      if (k === 'marque') it.vu = { ...(it.vu || {}), marque: true };
      if (k === 'modele') it.vu = { ...(it.vu || {}), modele: true };
      if (k === 'prix_plancher') { // v8.3.4 : prix minimum écrit par la personne : il passe avant le barème (offres, négociation, baisses)
        if (Number(f[k]) > 0) { if (!(Number(it.plancherMain) > 0) && !('plancherFiche' in it)) it.plancherFiche = Number(avant) || 0; it.plancherMain = Date.now(); }
        else { it.plancherMain = 0; delete it.plancherFiche; }
        it.plancherMainAt = Date.now();
      }
      plusTard(it);
    };
    inp.onchange = async () => {
      if (k === 'prix_conseille') { const ok = await apresPrix(it, avant, f.prix_conseille); if (ok === false) return; if (f.prix_plancher && f.prix_conseille < f.prix_plancher) toast('⚠️ Le prix est sous ton prix plancher : ICE ne publiera pas sous le plancher.'); }
      if (k === 'description') await apresDescription(it, avant, f.description);
      await sauverIt(it); X.render(); dessiner(false);
    };
  });
  lierFiche(P, it, sauverIt);
  P.querySelectorAll('[data-ch]').forEach(c => c.onclick = async e => { const b = e.target.closest('button'); if (!b) return; f[c.dataset.ch] = b.dataset.v; await sauverIt(it); X.render(); dessiner(false); });
  P.querySelectorAll('[data-set]').forEach(b => b.onclick = async e => { e.preventDefault(); f[b.dataset.set] = b.dataset.v; it.vu = { ...(it.vu || {}), [b.dataset.set]: true }; await sauverIt(it); X.render(); dessiner(false); });
  P.querySelectorAll('[data-coul]').forEach(b => b.onclick = async () => {
    let l = String(f.couleurs || '').split(',').map(s => s.trim()).filter(Boolean); const c = b.dataset.coul;
    l = l.includes(c) ? l.filter(x => x !== c) : [...l, c].slice(-2); f.couleurs = l.join(', '); await sauverIt(it); X.render(); dessiner(false);
  });
  // mensurations
  const majMes = async () => { f.mesures = mesuresTexte({ mesuresListe: f.mesuresListe }); await sauverIt(it); X.render(); };
  P.querySelectorAll('[data-mn]').forEach(i => i.onchange = () => { f.mesuresListe[Number(i.dataset.mn)].nom = i.value.trim(); majMes(); });
  P.querySelectorAll('[data-mc]').forEach(i => i.onchange = () => { f.mesuresListe[Number(i.dataset.mc)].cm = Number(i.value) || 0; majMes(); });
  P.querySelectorAll('[data-mdel]').forEach(b => b.onclick = async () => { f.mesuresListe.splice(Number(b.dataset.mdel), 1); await majMes(); dessiner(false); });
  // photos
  P.querySelectorAll('.fp').forEach(d => {
    const p = X.photoParId(d.dataset.pid); if (!p) return;
    d.querySelector('img').onclick = () => loupe(photosDe(it), photosDe(it).indexOf(p));
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = ev => { ev.stopPropagation(); X.busy(null, () => actionPhoto(b.dataset.p, p, it)); });
    d.ondragstart = e => { e.dataTransfer.setData('text/ice-photo', p.id); e.dataTransfer.setData('text/ice-fiche', p.id); d.classList.add('drag'); };
    d.ondragend = () => d.classList.remove('drag');
    d.ondragover = e => { if ([...e.dataTransfer.types].includes('text/ice-fiche')) { e.preventDefault(); trait(d, moitieDroite(e, d)); } };
    d.ondragleave = () => sansTrait(d.parentNode);
    d.ondrop = async e => { const id = e.dataTransfer.getData('text/ice-fiche'); sansTrait(d.parentNode); if (!id || id === p.id) return; e.preventDefault(); e.stopPropagation();
      const l = it.photoIds.filter(x => x !== id); l.splice(l.indexOf(p.id) + (moitieDroite(e, d) ? 1 : 0), 0, id); it.photoIds = l; await sauverIt(it); X.render(); dessiner(false); };
  });
  const aj = P.querySelector('input[data-a="ajout"]'); aj.onchange = () => X.busy(null, async () => { await ajouterPhotosItem(it, aj.files); dessiner(false); });
  P.querySelectorAll('[data-a]:not(input)').forEach(b => b.onclick = ev => { ev.preventDefault(); X.busy(b.tagName === 'BUTTON' ? b : null, () => actionFiche(b.dataset.a, it)); });
}

async function actionPhoto(a, p, it) {
  const X = ctx();
  if (a === 'cover') it.photoIds = [p.id, ...it.photoIds.filter(x => x !== p.id)];
  if (a === 'rot') await pivoterPhoto(p, 1);
  if (a === 'masq') { p.masquee = !p.masquee; await X.db.put('photos', p); toast(p.masquee ? 'Photo masquée : elle reste dans ICE mais ne sera pas publiée.' : 'Photo remise dans l\'annonce.'); }
  if (a === 'undo' || (a === 'del' && aRemettre(p))) return remettreOriginale(p);
  if (a === 'del') {
    if (!await demander('Supprimer cette photo ?', 'Elle est effacée de ICE.', 'Supprimer', 'Annuler', true)) return;
    await X.db.del('photos', p.id); X.photos = X.photos.filter(x => x !== p); it.photoIds = it.photoIds.filter(x => x !== p.id); X.ensurePorteeMention(it);
  }
  if (a === 'dep') {
    const autres = itemsDe(lotActuel()?.id || X.lotDe(it)).filter(i => i.id !== it.id && (i.status === 'brouillon' || i.status === 'prete'));
    const v = modal({ titre: 'Déplacer la photo vers…', corps: `<div class="dep-l"><button type="button" class="btn" data-to="__nouveau">＋ Un nouvel article</button><button type="button" class="btn" data-to="__pool">Photos à trier</button>${autres.map(i => `<button type="button" class="dep" data-to="${esc(i.id)}">${photosDe(i)[0] ? `<img src="${X.thumbUrl(photosDe(i)[0])}">` : ''}<span>${esc(i.fields.titre || i.apercu || 'Article')}</span></button>`).join('')}</div>`, classe: 'petite' });
    const cible = await new Promise(res => { v.$$('[data-to]').forEach(b => b.onclick = () => { res(b.dataset.to); v.fermer(); }); v.querySelector('.v7-x').addEventListener('click', () => res(null)); });
    if (!cible) return;
    it.photoIds = it.photoIds.filter(x => x !== p.id);
    let t = null;
    if (cible === '__nouveau') { t = X.newItem([p.id]); t.lotId = it.lotId; X.items.push(t); }
    else if (cible !== '__pool') { t = X.items.find(i => i.id === cible); t.photoIds.push(p.id); }
    p.itemId = t?.id || null; await X.db.put('photos', p); if (t) await X.db.put('items', t);
  }
  await sauverIt(it); X.render(); dessiner(false);
}

async function actionFiche(a, it) {
  const X = ctx(), f = it.fields;
  if (a === 'trancher') { P.fermer(); return ouvrirTrancher([it.id]); }
  if (a === 'refaire') { await ecrire(it, 'ICE réécrit l\'annonce.'); return ficheOuverte() && dessiner(false); }
  if (a === 'separer') { P.dataset.coupe = '1'; const g = P.querySelector('.fi-grid'); return ciseaux(g, it.photoIds, id => X.thumbUrl(X.photoParId(id)), async paquets => { delete P?.dataset.coupe; if (paquets) await separer(it, paquets); if (ficheOuverte()) dessiner(false); }); }
  // v7.4.1 : publication à vérifier, ou déjà mise en ligne à la main
  if (a === 'enLigne' || a === 'pasEnLigne') { await reglerAVerifier(it.id, a === 'enLigne'); return dessiner(false); }
  if (a === 'dejaEnLigne') { if (!await demander('Déjà en ligne sur Vinted ?', 'ICE la note publiée : elle quitte les groupes de photos et ne repartira pas.', 'Oui, elle est en ligne')) return; await noterDejaEnLigne(it.id); return dessiner(false); }
  if (a === 'photoMes') { await photoMesures(it); X.render(); return dessiner(false); }
  if (a === 'ranger') { await rangerPhotosItem(it); return dessiner(false); }
  if (a === 'pivoterTout') { for (const p of photosDe(it)) await pivoterPhoto(p, 1); X.render(); return dessiner(false); }
  if (a === 'ameliorer' || a === 'portee') return ouvrirRetouche(it, a);
  if (a === 'reappliquer') { await reappliquer([it]); toast('Modèle réappliqué.'); return dessiner(false); }
  if (a === 'editTpl') { const t = templateDe(f); P.fermer(); return editerTemplate(t?.id || 'base'); }
  if (a === 'texteIA') { if (!await demander('Reprendre le texte d\'ICE ?', 'Le titre et la description écrits par ICE (sans template) remplacent les actuels.', 'Reprendre')) return; f.titre = f.titre_ia || f.titre; f.description = f.description_ia || f.description; X.ensurePorteeMention(it); }
  if (a === 'prixPropose') { f.prix_conseille = f.prix_propose; }
  if (a === 'prixIA' && Number(f.prix_ia) > 0) { f.prix_conseille = Number(f.prix_ia); if (Number(f.plancher_ia) > 0 && !(Number(it.plancherMain) > 0)) f.prix_plancher = Math.min(Number(f.plancher_ia), f.prix_conseille); if (f.justification_ia) f.justification_prix = f.justification_ia; if (it.marche) it.marche.repris = Date.now(); } // v8.9.7
  if (a === 'taille') return choisirTaille(it);
  if (a === 'mesAjout') { f.mesuresListe = [...(Array.isArray(f.mesuresListe) ? f.mesuresListe : []), { nom: '', cm: 0 }]; await sauverIt(it); dessiner(false); P.querySelector(`[data-mn="${f.mesuresListe.length - 1}"]`)?.focus(); return; }
  if (a === 'ia') { if (f.titre && !await demander('Réécrire avec l\'IA ?', 'ICE relit les photos et réécrit toute l\'annonce. Tes corrections sur cette annonce seront remplacées (tes règles et ton template restent appliqués).', 'Réécrire')) return; X.status('L\'IA rédige l\'annonce…'); await X.analyse(it); X.status(''); }
  if (a === 'suppr') { if (!await supprimer([it])) return; const n = ordre.indexOf(it.id); ordre = ordre.filter(x => x !== it.id); if (ordre[n]) ouvrirFiche(ordre[n]); else P.fermer(); return; }
  if (a === 'ok') {
    if (!f.titre || !f.prix_conseille) return toast('Il faut au moins un titre et un prix.');
    if (f.prix_plancher && f.prix_conseille < f.prix_plancher) return toast('Le prix est sous le prix plancher : corrige l\'un des deux.');
    it.tranche = true; if (it.status === 'brouillon') it.status = 'prete';
    await sauverIt(it); X.render();
    const n = ordre.indexOf(it.id); if (n >= 0 && n < ordre.length - 1) return ouvrirFiche(ordre[n + 1]);
    return dessiner(false);
  }
  await sauverIt(it); X.render(); dessiner(false);
}
function aller(d) { const k = ordre.indexOf(P.itemId) + d; if (k >= 0 && k < ordre.length) ouvrirFiche(ordre[k]); }

// Grille des tailles (jeans en W/FR, femme en lettres et chiffres, enfants en âges, chaussures en pointures)
export function choisirTaille(it, apres) {
  const f = it.fields, g = grilleTailles(f);
  const cur = f.taille_wl ? `W${String(f.taille_wl).replace(/^W/i, '').split(/\s/)[0]}` : '';
  const v = modal({ titre: 'Choisir la taille', classe: 'tailles', corps: `<p class="muted">Étiquette lue : <b>${esc(f.taille || '—')}</b>${f.provenance?.taille === 'deduit' ? ' · taille devinée par ICE' : ''}</p>
    <div class="grille">${g.map((x, i) => `<button type="button" data-i="${i}" class="${(x.set.taille_wl && x.set.taille_wl === cur) || (!x.set.taille_wl && x.set.taille_fr === f.taille_fr && !f.taille_wl) ? 'on' : ''}">${esc(x.v)}</button>`).join('')}</div>
    <details><summary>Autre taille</summary><div class="fi-2"><label>W / L (jean) <input id="tWl" value="${esc(f.taille_wl || '')}" placeholder="W32 L34"></label><label>Taille FR <input id="tFr" value="${esc(f.taille_fr || '')}" placeholder="42 ou M"></label><label>Lettres <input id="tLt" value="${esc(f.taille_lettres || '')}" placeholder="M"></label></div><button type="button" class="btn primary" id="tOk">Valider</button></details>` });
  const fin = async set => { Object.assign(f, set); it.vu = { ...(it.vu || {}), taille: true }; await sauverIt(it); v.fermer(); ctx().render(); if (ficheOuverte()) dessiner(false); apres?.(); };
  v.$$('[data-i]').forEach(b => b.onclick = () => { const x = g[Number(b.dataset.i)]; const set = { ...x.set }; if (set.taille_wl && f.taille_wl && /L\d+/i.test(f.taille_wl)) set.taille_wl = set.taille_wl + ' ' + f.taille_wl.match(/L\d+/i)[0].toUpperCase(); fin(set); });
  v.$('#tOk').onclick = () => fin({ taille_wl: v.$('#tWl').value.trim(), taille_fr: v.$('#tFr').value.trim(), taille_lettres: v.$('#tLt').value.trim() });
}
