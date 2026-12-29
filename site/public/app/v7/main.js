// ICE v7.0 – écrans du parcours « lot » : « Mes lots », page du lot, tableau des annonces, groupes de photos.
import { C, S, lots, lotParId, lotActuel, sauver, majLot, itemsDe, libresDe, etape, compter, photosDe, LOT_VINTED } from './etat.js';
import { esc, euro, heure, dateCourte, ilya, plur, el, send, toast, demander, fichiersDeposes, dictee, modal } from './ui.js';
import { ouvrirFiche, ficheOuverte, rafraichirFiche } from './fiche.js';
import { ouvrirTrancher } from './trancher.js';
import { rendreTableau, barre as barreChoix } from './tableau.js';
import { rendreGroupes, barre as barrePhotos } from './groupes.js';
import { barreLot } from './lot.js';
import { ouvrirPublication, majBanniere } from './publier.js';
import { nbAPublier, texteBouton, aRegarder } from '../prets.js';
import { coutParType } from '../achats.js';
import { ouvrirEtiquettes } from '../etiquettes.js';
import { dessinerGlace, dessinerVentes, glaconCarte, gainCarte } from '../glace.js';
import { initTemplates, rendreTemplates, appliquerApresAnalyse, suggestionTemplate } from './templates.js';
import { initAppris, rendreAppris, ouvrirDisle, carteApprendre } from './appris.js';
import { initAide, rendreGuide } from './aide.js';
import { initNuages } from '../nuages.js';
import { initTelephone } from './telephone.js'; // v7.5 : photos depuis le téléphone
import { initReglages, ouvrirReglage } from './reglages.js'; // v7.6 : Réglages, une rubrique à la fois
import { rendreRecap, bandeauRecap } from './recap.js'; // v7.6 : « Mon récap »
import { betaOuverte, betaFin } from '../lib/licence.js';

let ctx, $, $$;
let ecran = 'lots'; // 'lots' | 'lot'
const ETAPES = [['analyse', 'En analyse'], ['trancher', 'À compléter'], ['prete', 'Prêtes'], ['publiee', 'Publiées'], ['vendue', 'Vendues']];

export async function init7(c) {
  const hash0 = location.hash; // l'adresse demandée (#reglages, #lot=…), avant que l'accueil ne la remplace
  ctx = c; C.ctx = c; $ = c.$; $$ = c.$$;
  await migrer();
  const h = ctx.hooks;
  h.ventes = dessinerVentes; h.coutParType = coutParType;
  h.lotInfo = item => { const l = lotParId(ctx.lotDe(item)); return l && !l.virtuel ? { cout: l.cout, nb: l.nbArticles } : { cout: 0, nb: 0 }; };
  h.settingsPour = item => { const l = lotParId(ctx.lotDe(item)); return !l || l.id === S().lotCourant ? S() : { ...S(), lotQ: l.q || {} }; };
  h.lotQChange = async () => { const l = lotActuel(); if (l && !l.virtuel) await majLot(l.id, { q: { ...(S().lotQ || {}) } }); questionsExtra(); attenteQuestion?.(); };
  h.afterAnalyse = (item, data) => appliquerApresAnalyse(item, data);
  h.renderVue = renderVue;
  h.afterRender = apresRendu;
  h.afterLoad = q => { majBanniere(q); };
  h.importProgress = barreImport;
  h.avantAnalyse = avantAnalyse;
  h.travail = bandeauTravail; // v7.2 : tri / rédaction / pause / reprise du lendemain
  h.importCoupe = importCoupe;
  // v7.5 : photos du téléphone : dans le lot ouvert, sinon le dernier lot (un nouveau lot s'il n'y en a aucun), sans changer d'écran
  h.lotTelephone = async () => {
    const vu = surPageLot() ? lotActuel() : null;
    const l = vu && !vu.virtuel && !vu.archive ? vu : dernierLot();
    if (l) return l.id;
    const lot = nouveauLotObjet();
    await sauver({ lots: [...lots(), lot], ...(ecran === 'lot' ? {} : { lotCourant: lot.id, lotQ: { ...lot.q } }) });
    return lot.id;
  };
  h.telRecues = (n, id) => {
    const l = lotParId(id), ici = surPageLot() && lotActuel()?.id === id;
    toast(`${plur(n, 'photo reçue', 'photos reçues')} du téléphone${l && !ici ? ` · dans « ${esc(l.nom)} »` : ''}`, ici || !l ? {} : { action: 'Voir', onAction: () => ouvrirLot(id), ms: 9000 });
  };
  // une erreur doit se voir partout (accueil, fiche, Trancher…), pas seulement dans la barre de la page du lot
  h.statusErr = t => { if (ecran !== 'lot' || $('#vLot').hidden || document.querySelector('.v7-voile, .v7-panneau')) toast(esc(t), { ms: 9000 }); };

  // Accueil
  $$('#htabs button').forEach(b => b.onclick = () => montrerOnglet(b.dataset.h));
  $('#btnNouveauLot').onclick = nouveauLot;
  $('#lotRetour').onclick = e => { e.preventDefault(); allerAccueil(); };
  $('nav button[data-tab="annonces"]').addEventListener('click', e => { if (!e.isTrusted && ecran === 'lot' && !$('#vLot').hidden) return; allerAccueil(); });
  barreHaut(); outilsLot(); initReglages(ctx);
  // Page du lot
  $('#lotNomInp').onchange = e => { const l = lotActuel(); if (l && !l.virtuel) majLot(l.id, { nom: e.target.value.trim() || l.nom }); };
  $('#btnTrancher').onclick = () => ouvrirTrancher();
  $('#btnPreparer').onclick = () => ouvrirPublication();
  $('#btnDisle').onclick = () => ouvrirDisle();
  $$('#lotTabs button').forEach(b => b.onclick = () => { sauver({ vue7: b.dataset.v }); renderVue(); });
  for (const [k, f] of [['#liCout', 'cout'], ['#liNb', 'nbArticles'], ['#liObj', 'objectif']]) $(k).onchange = e => { const l = lotActuel(); if (l && !l.virtuel) majLot(l.id, { [f]: Number(e.target.value) || 0 }).then(() => { infosResume(); ctx.render(); }); };
  // Grand dépôt de photos (nouveau lot) : dossier ou photos, glisser-déposer
  const drop = $('#bigDrop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
  drop.ondragleave = () => drop.classList.remove('drag');
  drop.ondrop = async e => { e.preventDefault(); drop.classList.remove('drag'); const f = await fichiersDeposes(e.dataTransfer); if (f.length) ctx.busy(null, () => ctx.importFiles(f)); };
  $('#bigDropDir').onchange = e => ctx.busy(null, () => ctx.importFiles(e.target.files).then(() => e.target.value = ''));
  $('#bigDropFiles').onclick = e => { e.preventDefault(); e.stopPropagation(); $('#pickFiles').click(); };
  initNuages(f => ctx.busy(null, () => ctx.importFiles(f)));
  // Glisser des photos n'importe où sur la page du lot
  document.addEventListener('dragover', e => { if (ecran === 'lot' && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', async e => { if (ecran !== 'lot' || ![...(e.dataTransfer?.types || [])].includes('Files') || e.target.closest('#bigDrop')) return; e.preventDefault(); const f = await fichiersDeposes(e.dataTransfer); if (f.length) ctx.busy(null, () => ctx.importFiles(f)); });
  // Questions en plus du lot : part d'enfants, SKU, dictée
  $('#lotMicro').onclick = () => dictee($('#lotPrompt'), $('#lotMicro'));
  $('#lotEtq button').onclick = ouvrirEtiquettes;
  $('#lotSkuPrefixe').onchange = e => { const l = lotActuel(); if (l) majLot(l.id, { skuPrefixe: e.target.value.trim().toUpperCase() }).then(questionsExtra); };
  $('#lotSkuNext').onchange = e => { const l = lotActuel(); if (l) majLot(l.id, { skuNext: Math.max(1, Number(e.target.value) || 1) }).then(questionsExtra); };
  // Ce qui est remplacé par les nouveaux écrans
  $('#btnAuto').hidden = true; $('#publierEn').hidden = true;
  $('#btnAuto').style.display = 'none'; $('#publierEn').style.display = 'none';
  $('#btnStop').style.display = 'none'; $('#queueMsg').style.display = 'none'; // remplacés par le bandeau de publication
  const dir = $('#pickDir').closest('label'); if (dir) dir.firstChild.textContent = 'Ajouter un dossier';

  initTemplates(ctx); initAppris(ctx); initAide(ctx); initTelephone(ctx);
  setInterval(() => majBanniere(), 30000); // v7.3 : le bandeau de publication se voit sur tous les écrans
  // au démarrage : la page d'accueil (ou le lot demandé dans l'adresse), avec les données fraîches d'après la migration
  await ctx.load();
  const m = hash0.match(/^#lot=(.+)$/);
  if (m && lotParId(decodeURIComponent(m[1]))) await ouvrirLot(decodeURIComponent(m[1])); else allerAccueil();
  // v7.1 : la bulle ICE de Vinted (« Ça ne part pas ? ») ouvre directement les réglages, au diagnostic
  // v7.6 : #maj = retour d'une mise à jour (ICE se rouvre tout seul sur Réglages › Mise à jour)
  adresseReglages(hash0);
  addEventListener('hashchange', () => adresseReglages(location.hash));
}
function adresseReglages(h) {
  if (h === '#reglages') setTimeout(() => ouvrirReglage('rgAuto', { diag: true }), 300);
  else if (h === '#maj') setTimeout(() => ouvrirReglage('rgMaj'), 300);
}

// ---------- v7.2 : barre du haut épurée (logo, « Bêta gratuite », Mes lots, ‹ Mon dernier lot, menu du compte) ----------
function barreHaut() {
  const pop = $('#menuPop'), av = $('#avatarBtn'); if (!pop || !av) return;
  const ouvrir = o => { pop.hidden = !o; av.setAttribute('aria-expanded', String(o)); };
  av.addEventListener('click', e => { e.stopPropagation(); ouvrir(pop.hidden); });
  av.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrir(pop.hidden); } });
  pop.addEventListener('click', e => { if (e.target.closest('button')) ouvrir(false); });
  document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('.menu-c')) ouvrir(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) ouvrir(false); });
  // l'avatar s'allume dans Réglages, Suivi et Comptes
  $$('nav button').forEach(b => b.addEventListener('click', () => { av.classList.toggle('on', b.dataset.tab !== 'annonces'); majDernierLot(); }));
  $('#brand').addEventListener('click', () => { $('nav button[data-tab="annonces"]').click(); allerAccueil(); });
  $('#dernierLot').addEventListener('click', e => { e.preventDefault(); const l = dernierLot(); if (l) ouvrirLot(l.id); });
  const bp = $('#topPill');
  if (bp && betaOuverte()) { bp.hidden = false; bp.title = `ICE est gratuit pendant la bêta, jusqu'au ${new Date(betaFin()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`; }
  send({ type: 'compteInfo' }).then(r => { const cv = r?.compteVinted; majAvatar(cv, cv && Date.now() - cv.ts < 45 * 60000); }).catch(() => {});
}
function majAvatar(cv, frais) {
  const av = $('#avatarBtn'); if (!av) return;
  av.textContent = cv?.login ? cv.login[0].toUpperCase() : '⚙';
  av.classList.toggle('lettre', !!cv?.login);
  $('#mpCompte').innerHTML = cv ? `<b>@${esc(cv.login || cv.id)}</b><span class="${frais ? 'ok' : 'muted'}">${frais ? '● Connecté à Vinted' : '○ vu ' + ilya(cv.ts)}</span>` : '<b>Ton compte</b><span class="muted">Aucun compte Vinted vu pour l\'instant</span>';
}
function dernierLot() {
  const ok = l => l && !l.archive && !l.virtuel;
  const cur = lotParId(S().lotCourant); if (ok(cur)) return cur;
  return lots().filter(ok).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
}
function majDernierLot() {
  const a = $('#dernierLot'); if (!a) return;
  const l = dernierLot(), surCeLot = ecran === 'lot' && !$('#vLot').hidden && !$('#tab-annonces').hidden && lotActuel()?.id === l?.id;
  a.hidden = !l || surCeLot; if (l) a.title = l.nom;
}
// Page du lot : les outils (import de photos, IA, Gemini, ancienne vue) sont rangés dans « ⋯ Plus »
function outilsLot() {
  const pop = $('#plusPop'), b = $('#btnPlus'); if (!pop || !b) return;
  const ouvrir = o => { pop.hidden = !o; b.setAttribute('aria-expanded', String(o)); };
  b.onclick = e => { e.stopPropagation(); ouvrir(pop.hidden); };
  pop.addEventListener('click', e => { if (e.target.closest('button, label')) setTimeout(() => ouvrir(false), 0); });
  document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('.plus')) ouvrir(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) ouvrir(false); });
  $('#btnVueCartes').onclick = () => $('#lotTabs [data-v="cartes"]').click();
}
// ---------- Migration : les articles d'avant la v7 forment le « lot 1 » ----------
async function migrer() {
  // on relit tout depuis la base : au démarrage, la liste en mémoire n'est peut-être pas encore chargée
  ctx.settings = await ctx.getSettings();
  ctx.items = (await ctx.db.all('items')).sort((a, b) => a.createdAt - b.createdAt);
  ctx.photos = await ctx.db.all('photos');
  const its = ctx.items, ls = [...lots()];
  const nouveauLot1 = () => ({ id: 'lot1', nom: S().lotNom || 'Mon premier lot', createdAt: Math.min(Date.now(), ...its.map(i => i.createdAt || Date.now())), q: { ...(S().lotQ || {}) }, cout: Number(S().lotCout) || 0, nbArticles: Number(S().lotNbArticles) || 0, objectif: Number(S().objectif) || 0, skuNext: 1 });
  let change = false;
  if (!S().mig70) {
    const sans = its.filter(i => !i.lotId && i.origine !== 'vinted'), libres = ctx.photos.filter(p => !p.lotId && !p.itemId && !p.replacedBy);
    if ((sans.length || libres.length) && !ls.some(l => l.id === 'lot1')) ls.unshift(nouveauLot1());
    for (const i of sans) { i.lotId = 'lot1'; await ctx.db.put('items', i); }
    for (const i of its.filter(x => !x.lotId && x.origine === 'vinted')) { i.lotId = 'vinted'; await ctx.db.put('items', i); }
    for (const p of libres) { p.lotId = 'lot1'; await ctx.db.put('photos', p); }
    change = true;
  }
  // filet de sécurité : un article (ou une photo à trier) dont le lot n'existe plus retrouve un lot, rien ne disparaît
  const connus = new Set(['vinted', ...ls.map(l => l.id)]);
  const perdus = new Set([...its.map(i => ctx.lotDe(i)), ...ctx.photos.filter(p => !p.itemId && !p.replacedBy).map(p => p.lotId || 'lot1')].filter(id => !connus.has(id)));
  for (const id of perdus) { ls.push(id === 'lot1' ? nouveauLot1() : { id, nom: 'Lot retrouvé', createdAt: Date.now(), q: {}, cout: 0, nbArticles: 0, objectif: 0, skuNext: 1 }); change = true; }
  if (change) await sauver({ lots: ls, mig70: true, lotCourant: S().lotCourant && ls.some(l => l.id === S().lotCourant) ? S().lotCourant : ls.some(l => l.id === 'lot1') ? 'lot1' : (ls[0]?.id || '') });
}

// ---------- Navigation ----------
function montrerOnglet(h) {
  $$('#htabs button').forEach(b => b.classList.toggle('on', b.dataset.h === h));
  for (const [k, id] of [['lots', '#hLots'], ['recap', '#hRecap'], ['guide', '#hGuide'], ['templates', '#hTemplates'], ['appris', '#hAppris']]) $(id).hidden = k !== h;
  if (h === 'lots') rendreAccueil();
  if (h === 'recap') rendreRecap($('#hRecap'));
  const t = $('.home-head h1'); if (t) t.textContent = h === 'recap' ? 'Mon récap' : 'Tes lots';
  if (h === 'guide') rendreGuide($('#hGuide'));
  if (h === 'templates') rendreTemplates($('#hTemplates'));
  if (h === 'appris') rendreAppris($('#hAppris'));
}
export function allerAccueil(onglet = 'lots') {
  ecran = 'lots'; $('#vLots').hidden = false; $('#vLot').hidden = true;
  history.replaceState(null, '', '#lots');
  ficheOuverte()?.fermer?.();
  montrerOnglet(onglet);
  majDernierLot(); majBanniere();
}
export async function ouvrirLot(id) {
  const l = lotParId(id); if (!l) return;
  if (S().lotCourant !== id || JSON.stringify(S().lotQ || {}) !== JSON.stringify(l.q || {})) await sauver({ lotCourant: id, lotQ: { ...(l.q || {}) } });
  ecran = 'lot'; $('#vLots').hidden = true; $('#vLot').hidden = false;
  history.replaceState(null, '', '#lot=' + encodeURIComponent(id));
  majBanniere();
  $('nav button[data-tab="annonces"]').click();
  ctx.lotQRender(); questionsExtra();
  ctx.status('');
  ctx.render(); await ctx.load();
  window.scrollTo(0, 0);
  majDernierLot();
}
function nouveauLotObjet() {
  const n = lots().length + 1, d = new Date();
  return { id: ctx.uid(), nom: `Lot ${n} · ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`, createdAt: Date.now(), q: { mesures: S().lotQ?.mesures, promptPortee: 'lot' }, cout: 0, nbArticles: 0, objectif: 0, skuNext: 1 };
}
const surPageLot = () => ecran === 'lot' && !$('#vLot').hidden && !$('#tab-annonces').hidden;
async function nouveauLot() {
  const lot = nouveauLotObjet();
  await sauver({ lots: [...lots(), lot] });
  await ouvrirLot(lot.id);
  setTimeout(() => $('#lotNomInp').select(), 50);
}

// ---------- Accueil : tes lots ----------
async function rendreAccueil() {
  const tous = lots().filter(l => !l.archive);
  const carte = l => {
    const n = compter(l.id), its = itemsDe(l.id);
    const ph = its.map(i => photosDe(i).find(p => !p.masquee)).filter(Boolean).slice(0, 3);
    const lib = n.libres ? libresDe(l.id).slice(0, 3 - ph.length) : [];
    const imgs = [...ph, ...lib].slice(0, 3);
    const nph = its.reduce((a, i) => a + photosDe(i).filter(p => !p.generated).length, 0) + (n.libres || 0);
    const puces = [];
    if (!n.total && !n.libres) puces.push('<span class="q">Pas encore de photos</span>');
    if (n.libres) puces.push(`<span class="info">${plur(n.libres, 'photo')} à trier</span>`);
    if (n.analyse) puces.push(`<span class="info">${n.analyse} en analyse</span>`);
    if (n.trancher) puces.push(`<span class="q">${n.trancher} à vérifier</span>`);
    if (n.prete) puces.push(`<span class="ok">${plur(n.prete, 'prête')}</span>`);
    if (nph) puces.push(`<span>${plur(nph, 'photo')}</span>`);
    if (n.total) puces.push(`<span>${plur(n.total, 'annonce')}</span>`);
    if (n.publiee) puces.push(`<span class="pub">${n.publiee} en ligne</span>`);
    if (n.vendue) puces.push(`<span class="vdu">${plur(n.vendue, 'vendue')} · ${euro(n.ventes)}</span>`);
    if (n.total && !n.libres && !n.analyse && !n.trancher && !n.prete) puces.push('<span class="ok">✓ Tout est publié</span>');
    return `<div class="lotcard" data-lot="${esc(l.id)}" role="button" tabindex="0">
      ${glaconCarte(l)}<div class="lc-th">${imgs.map(p => `<img src="${ctx.thumbUrl(p)}" alt="">`).join('') || '<span class="vide">📷</span>'}</div>
      <div class="lc-b"><b>${esc(l.nom)}</b><span class="muted">${l.virtuel ? 'Copiées depuis ton dressing' : 'créé le ' + dateCourte(l.createdAt)}</span></div>
      ${gainCarte(l, n)}<div class="lc-st">${puces.join('')}</div>
      ${l.virtuel ? '<span class="lc-menu vide"></span>' : '<button type="button" class="lc-menu" title="Renommer, ranger, supprimer">⋯</button>'}<span class="lc-go">›</span></div>`;
  };
  const fini = l => { const n = compter(l.id); return n.total > 0 && !n.libres && n.analyse + n.trancher + n.prete === 0; };
  const aFinir = tous.filter(l => !fini(l)).sort((a, b) => b.createdAt - a.createdAt), finis = tous.filter(fini).sort((a, b) => b.createdAt - a.createdAt);
  if (itemsDe('vinted').length) finis.push(LOT_VINTED);
  const aucun = !aFinir.length && !finis.length;
  $('#lotsAFinir').innerHTML = aFinir.map(carte).join('') || (aucun
    ? `<div class="vide-accueil" id="lcNouveau" role="button" tabindex="0"><span class="va-ic">⤓</span><b>Aucun lot pour l\'instant</b><ol><li>Ajoute tes photos</li><li>ICE les range et écrit les annonces</li><li>Tu relis, ICE publie</li></ol><span class="btn primary">＋ Nouveau lot</span></div>`
    : '<p class="muted">Rien à finir : tout est publié. « ＋ Nouveau lot » pour la suite.</p>');
  $('#lotsFinis').innerHTML = finis.map(carte).join('');
  $('#lotsFinisBox').hidden = !finis.length;
  $('#nbAFinir').textContent = aFinir.length ? '· ' + aFinir.length : '';
  $('#nbFinis').textContent = finis.length ? '· ' + finis.length : '';
  $('#lcNouveau')?.addEventListener('click', nouveauLot);
  $$('.lotcard[data-lot]').forEach(c => {
    c.onclick = e => { if (e.target.closest('.lc-menu')) return e.target.closest('button.lc-menu') && menuLot(c.dataset.lot, e.target.closest('.lc-menu')); ouvrirLot(c.dataset.lot); };
    c.onkeydown = e => { if (e.key === 'Enter') ouvrirLot(c.dataset.lot); };
  });
  // compte Vinted : rien à dire s'il est connecté (il est dans la barre du haut) ; sinon un bandeau
  const r = await send({ type: 'compteInfo' }); const cv = r?.compteVinted, vus = Object.entries(r?.comptesVus || {}).filter(([id]) => id !== cv?.id).map(([, l]) => l).filter(Boolean);
  const frais = cv && Date.now() - cv.ts < 45 * 60000;
  majAvatar(cv, frais);
  const cc = $('#cardCompte'); cc.hidden = !!frais;
  cc.innerHTML = frais ? '' : `<span class="hb-ic">🔗</span><div class="hb-t"><b>${cv ? `@${esc(cv.login || cv.id)} : vu ${ilya(cv.ts)}` : 'Aucun compte Vinted vu pour l\'instant'}</b><span class="muted">${cv ? 'Ouvre vinted.fr pour vérifier que tu es toujours connecté.' : 'Ouvre vinted.fr et connecte-toi : ICE publie sur le compte connecté dans ce Chrome.'}${vus.length ? ` Aussi vu ici : ${vus.map(v => '@' + esc(v)).join(', ')}.` : ''}</span></div><a class="btn" target="_blank" href="https://www.vinted.fr/">Ouvrir Vinted</a>`;
  carteApprendre($('#cardApprendre'));
  bandeauRecap($('#cardRecap'), () => montrerOnglet('recap')).catch(e => console.warn(e));
}
async function menuLot(id, btn) {
  const l = lotParId(id); if (!l) return;
  const v = modal({ titre: esc(l.nom), corps: `<div class="menu-l"><button type="button" class="btn" data-a="renommer">✏️ Renommer</button><button type="button" class="btn" data-a="archiver">Ranger (masquer de l'accueil)</button><button type="button" class="btn rouge" data-a="suppr">Supprimer le lot de ICE</button></div><p class="muted">Supprimer efface les photos et annonces de ce lot dans ICE seulement. Tes annonces Vinted ne sont pas touchées.</p>`, classe: 'petite' });
  v.$$('[data-a]').forEach(b => b.onclick = async () => {
    const a = b.dataset.a; v.fermer();
    if (a === 'renommer') { const nom = prompt('Nom du lot', l.nom); if (nom?.trim()) { await majLot(id, { nom: nom.trim() }); rendreAccueil(); } }
    if (a === 'archiver') { await majLot(id, { archive: true }); rendreAccueil(); toast('Lot rangé.', { action: 'Annuler', onAction: async () => { await majLot(id, { archive: false }); rendreAccueil(); } }); }
    if (a === 'suppr') {
      const its = itemsDe(id), ph = new Set([...its.flatMap(i => i.photoIds), ...libresDe(id).map(p => p.id)]);
      if (!await demander('Supprimer ce lot ?', `${plur(its.length, 'annonce')} et ${plur(ph.size, 'photo')} seront effacées de ICE (pas de Vinted). On ne peut pas annuler.`, 'Supprimer', 'Annuler', true)) return;
      for (const p of ctx.photos.filter(x => ph.has(x.id) || (x.replacedBy && ph.has(x.replacedBy)))) await ctx.db.del('photos', p.id);
      for (const i of its) await ctx.db.del('items', i.id);
      await sauver({ lots: lots().filter(x => x.id !== id), lotCourant: S().lotCourant === id ? '' : S().lotCourant });
      await ctx.load(); rendreAccueil();
    }
  });
}

// ---------- Page du lot ----------
function entete() {
  const l = lotActuel(); if (!l) return;
  if (document.activeElement !== $('#lotNomInp')) $('#lotNomInp').value = l.nom;
  $('#lotNomInp').readOnly = !!l.virtuel;
  $('#lotDate').textContent = l.virtuel ? 'copie de tes annonces Vinted' : 'créé le ' + dateCourte(l.createdAt);
  const n = compter(l.id); dessinerGlace(l, n); barreLot(l, n);
  $('#pipeline').innerHTML = ETAPES.map(([k, lbl], i) => `${i ? '<span class="fl">→</span>' : ''}<button type="button" class="pp ${k} ${n[k] ? '' : 'zero'}" data-e="${k}"><b>${n[k] + (k === 'analyse' && n.libres ? '' : '')}</b>${lbl}${k === 'analyse' && n.libres ? `<small>+ ${plur(n.libres, 'photo')} à regrouper</small>` : ''}${k === 'prete' && n.valeur ? `<small>${euro(n.valeur)}</small>` : ''}${k === 'vendue' && n.ventes ? `<small>${euro(n.ventes)}</small>` : ''}</button>`).join('');
  $$('#pipeline .pp').forEach(b => b.onclick = () => { sauver({ vue7: 'tableau', table7: { ...(S().table7 || {}), filtre: b.dataset.e === 'analyse' ? 'tout' : b.dataset.e } }); renderVue(); });
  // v7.2 : une seule action principale, celle de l'étape suivante ; « Dis-le à ICE » reste discret
  const bt = $('#btnTrancher'); bt.textContent = `Vérifier (${n.trancher})`; bt.disabled = !n.trancher; bt.hidden = !n.trancher; bt.classList.remove('alerte'); bt.classList.toggle('primary', !!n.trancher);
  const bp = $('#btnPreparer'); const np = nbAPublier(l.id), nv = itemsDe(l.id).filter(aRegarder).length; bp.textContent = texteBouton(np); bp.disabled = !np; bp.hidden = !np; bp.classList.toggle('primary', !!np);
  bt.textContent = `Vérifier (${nv})`; bt.disabled = !nv; bt.hidden = !nv; bt.classList.toggle('primary', !np && !!nv);
  const vide = !n.total && !n.libres;
  $('#lotVide').hidden = !vide;
  $('#lotQ').open = vide || ($('#lotQ').open && !$('#lotQ').dataset.auto);
  for (const s of ['#lotTabs', '#tableau', '#groupes', '#items', '#dropNew', '.toolbar', '#lotInfos']) { const e = $(s); if (e && vide) e.hidden = true; }
  if (!vide) { $('#lotTabs').hidden = false; $('.toolbar').hidden = false; $('#lotInfos').hidden = !!l.virtuel; }
  $('#lotQ').hidden = !!l.virtuel;
  if (document.activeElement?.closest?.('#lotInfos') == null) { $('#liCout').value = l.cout || ''; $('#liNb').value = l.nbArticles || ''; $('#liObj').value = l.objectif || ''; }
  infosResume();
  $('#lotSuggest').innerHTML = ''; const sug = suggestionTemplate(l.id); if (sug) $('#lotSuggest').appendChild(sug);
}
function infosResume() {
  const l = lotActuel(); if (!l) return;
  const u = Number(l.nbArticles) > 0 ? Number(l.cout) / Number(l.nbArticles) : 0;
  $('#lotInfosResume').textContent = l.cout ? `${euro(l.cout)}${l.nbArticles ? ` · ${l.nbArticles} articles · ${euro(u)} l'article` : ' · indique le nombre d\'articles'}${l.objectif ? ` · objectif ${euro(l.objectif)}` : ''}` : 'coût du lot, nombre d\'articles, objectif';
}
function questionsExtra() {
  const q = S().lotQ || {}, l = lotActuel();
  $('#lotEnfantPart').hidden = !(q.genres || []).includes('enfant');
  $('#lotSkuBox').hidden = q.sku !== '1'; $('#lotEtq').hidden = q.sku !== 'photo';
  if (document.activeElement !== $('#lotMots')) $('#lotMots').value = q.motsTitre || '';
  if (l && document.activeElement !== $('#lotSkuPrefixe')) $('#lotSkuPrefixe').value = l.skuPrefixe || '';
  if (l && document.activeElement !== $('#lotSkuNext')) $('#lotSkuNext').value = l.skuNext || 1;
  $('#lotSkuEx').textContent = q.sku ? `→ ex. « #${(l?.skuPrefixe || '')}${l?.skuNext || 1} » en dernier mot de la description` : '';
}
function apresRendu() {
  if (ecran === 'lots' && !$('#hLots').hidden) { clearTimeout(apresRendu.t); apresRendu.t = setTimeout(rendreAccueil, 300); }
  if (ecran === 'lots' && !$('#hRecap').hidden) { clearTimeout(apresRendu.r); apresRendu.r = setTimeout(() => rendreRecap($('#hRecap')), 400); }
  if (ecran === 'lot') entete();
  if (ficheOuverte()) rafraichirFiche();
}

// ---------- Vues : tableau / groupes de photos / cartes ----------
// v7.4.1 : à l'ouverture d'un lot, ICE demande à l'onglet Vinted ouvert de relire ton dressing (une annonce déjà en ligne passe « publiée »)
let derniereSynchro = 0;
function demanderSynchro() { if (Date.now() - derniereSynchro < 120000) return; derniereSynchro = Date.now(); chrome.storage.local.set({ iceSyncDemande: Date.now() }).catch(() => {}); }
function renderVue() {
  const l = lotActuel(); const vue = S().vue7 || 'tableau';
  if (l) demanderSynchro();
  $$('#lotTabs button').forEach(b => b.classList.toggle('on', b.dataset.v === vue));
  const vide = l && !compter(l.id).total && !compter(l.id).libres;
  $('.viewbar').hidden = true; if (!$('#disle').closest('.v7-panneau')) $('#disle').hidden = true;
  $('#tableau').hidden = vide || vue !== 'tableau';
  $('#groupes').hidden = vide || vue !== 'groupes';
  $('#items').hidden = vide || vue !== 'cartes';
  $('#dropNew').hidden = vide || vue === 'tableau';
  $('#filter').hidden = vue !== 'cartes';
  const pool = $('#pool'); if (vue === 'tableau' && pool) pool.hidden = true;
  $('#lotTabsRight').innerHTML = '';
  if (vue === 'tableau') { rendreTableau(); barrePhotos(true); }
  if (vue === 'groupes') { rendreGroupes(); barreChoix(true); }
  if (ecran === 'lot') entete();
}

// ---------- v7.2 : bandeau « ICE travaille » en haut de toutes les pages ----------
const nb = n => Number(n || 0).toLocaleString('fr-FR');
const duree = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'moins d\'une minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
function resteTxt(r) { if (!r) return ''; const t = [r.photos ? `${nb(r.photos)} photos à trier` : '', r.annonces ? `${nb(r.annonces)} annonces à rédiger` : ''].filter(Boolean); return t.length ? ' · reste ' + t.join(' et ') : ''; }
let dernierTravail = null;
function bandeauTravail(e) {
  dernierTravail = e;
  const b = $('#travail'); if (!b) return;
  if (!e || e.etat === 'fini') { b.hidden = true; b.innerHTML = ''; return; }
  const heure = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const jour = t => new Date(t).toDateString() === new Date().toDateString() ? 'aujourd\'hui' : 'demain';
  let ic = '⏳', txt = '', bouton = '', pct = null;
  if (e.etat === 'tri') { txt = `<b>ICE range tes photos par article</b> · ${nb(e.fait)} / ${nb(e.total)} photos`; pct = e.total ? e.fait / e.total : 0; bouton = 'pause'; }
  else if (e.etat === 'redaction') { ic = '✍️'; txt = `<b>ICE rédige les annonces</b> · ${nb(e.fait)} / ${nb(e.total)}`; pct = e.total ? e.fait / e.total : 0; bouton = 'pause'; }
  else if (e.etat === 'pause' && e.raison === 'quota') { ic = '🌙'; txt = `<b>${e.serveur ? 'Limite du jour d\'ICE atteinte.' : 'Limite gratuite de Gemini atteinte pour aujourd\'hui.'}</b> ICE reprend tout seul ${jour(e.reprise)} à ${heure(e.reprise)}${resteTxt(e.reste)}.`; bouton = 'essai'; }
  else if (e.etat === 'pause' && e.raison === 'credit') { ic = '⏸️'; txt = `<b>Le service IA d'ICE est en pause.</b> ICE réessaie tout seul à ${heure(e.reprise)}${resteTxt(e.reste)}.`; bouton = 'essai'; }
  else if (e.etat === 'pause') { ic = '⏸️'; txt = `<b>${e.serveur ? 'L\'IA ne répond pas pour l\'instant.' : 'Google ne répond pas pour l\'instant.'}</b> ICE réessaie tout seul à ${heure(e.reprise)}${resteTxt(e.reste)}.`; bouton = 'essai'; }
  else if (e.etat === 'stop') { ic = '⏸️'; txt = `<b>En pause.</b> ${e.erreur ? esc(e.erreur) + ' · ' : ''}Rien n'est perdu${resteTxt(e.reste)}.`; bouton = 'reprendre'; }
  if (pct !== null && e.eta) txt += ` · encore environ ${duree(e.eta)}`;
  if (pct !== null && e.eta > 15 * 60000) txt += ' · <span class="muted">garde cet onglet ouvert</span>';
  b.hidden = false;
  b.innerHTML = `<span class="tv-ic">${ic}</span><span class="tv-t">${txt}</span>${pct !== null ? `<span class="tv-bar"><i style="width:${Math.round(pct * 100)}%"></i></span>` : ''}`
    + (bouton === 'pause' ? '<button type="button" class="btn ghost" data-tv="pause">Pause</button>' : bouton === 'essai' ? '<button type="button" class="btn ghost" data-tv="go">Réessayer maintenant</button>' : '<button type="button" class="btn primary" data-tv="go">Reprendre</button>');
  b.querySelector('[data-tv="pause"]')?.addEventListener('click', () => ctx.pauseTravail());
  b.querySelector('[data-tv="go"]')?.addEventListener('click', () => { b.querySelector('[data-tv="go"]').disabled = true; ctx.reprendreMaintenant(); });
}
function importCoupe(info) {
  if (info.source === 'telephone') return; // v7.5 : les photos du téléphone attendent toujours dans ICE : elles repartent toutes seules
  const l = lotParId(info.lot);
  toast(`L'import de ${nb(info.total)} photos${l ? ` dans « ${esc(l.nom)} »` : ''} s'est arrêté à ${nb(info.faits)}. Redépose le même dossier : ICE ne reprend que les photos qui manquent.`, { ms: 30000 });
}
// ---------- Import : barre de progression et question avant l'analyse ----------
let attenteQuestion = null;
function barreImport(n, total, fini, texte = '') {
  const b = $('#uploadBar'); b.hidden = false;
  const q = S().lotQ || {};
  if (!n && texte) { b.innerHTML = `<div class="ub-l"><b>${fini ? 'ℹ️' : '⏳'} ${esc(texte)}</b>${fini ? '' : ' · Garde cette page ouverte'}</div>`; if (fini) setTimeout(() => { b.hidden = true; }, 6000); return; }
  b.innerHTML = `<div class="ub-l"><b>${fini ? '✓' : '⏳'} ${n}/${total} photos importées</b>${fini ? '' : ` · ${texte ? esc(texte) + ' · ' : ''}Garde cette page ouverte`}${!(q.genres || []).length ? ' · <span class="q">Encore 1 question</span>' : ''}</div><div class="ub-bar"><div style="width:${Math.round(n / total * 100)}%"></div></div>${!(q.genres || []).length ? questionBar() : ''}`;
  lierQuestionBar(b);
  if (fini && (q.genres || []).length) setTimeout(() => { if (!attenteQuestion) b.hidden = true; }, 4000);
}
const questionBar = () => `<div class="ub-q"><b>Dans ce lot, il y a…</b> <span class="chips">${[['femme', 'Femme'], ['homme', 'Homme'], ['enfant', 'Enfant'], ['autre', 'Pas des vêtements']].map(([v, t]) => `<button type="button" data-g="${v}">${t}</button>`).join('')}</span> <button type="button" class="btn ghost" data-g="">Passer</button></div>`;
function lierQuestionBar(b) {
  b.querySelectorAll('[data-g]').forEach(x => x.onclick = () => {
    const v = x.dataset.g;
    if (!v) { attenteQuestion?.(true); return; }
    $(`#lotQ .chips[data-q="genres"] button[data-v="${v}"]`)?.click(); // même enregistrement que le panneau « Ton lot »
  });
}
function avantAnalyse(n, lotId, source) {
  if (source === 'telephone' && !(surPageLot() && (lotActuel()?.id || '') === lotId)) return true; // v7.5 : photos du téléphone arrivées pendant que ce lot n'est pas à l'écran : ICE devine le genre lui-même
  if ((S().lotQ?.genres || []).length) return true;
  const b = $('#uploadBar'); b.hidden = false;
  b.innerHTML = `<div class="ub-l"><b>✓ ${n} photos importées</b> · <span class="q">Réponds à 1 question pour lancer l'analyse</span></div>${questionBar()}`;
  lierQuestionBar(b); b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  return new Promise(res => {
    attenteQuestion = (force) => { if (!force && !(S().lotQ?.genres || []).length) return; attenteQuestion = null; b.innerHTML = '<div class="ub-l"><b>✓ C\'est parti</b> : ICE regroupe les photos par vêtement puis rédige les annonces.</div>'; setTimeout(() => { b.hidden = true; }, 6000); res(true); };
  });
}
export { ecran, entete };
