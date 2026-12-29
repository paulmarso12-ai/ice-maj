// ICE – arrière-plan : file eBay (une annonce à la fois, publiée par la personne), ventes vues sur eBay et Leboncoin, et retrait des
// autres annonces après une vente certaine. Une vente seulement probable, ou un site dont le retrait n'est pas encore éprouvé :
// notification avec un clic qui ouvre la bonne page. Rien n'est remis en ligne tout seul après une vente annulée.
import { EBAY_HOTE, EBAY_VENTES, EBAY_EN_COURS, MAX_PHOTOS_EBAY, ficheEbay, lienEbay, urlEbay, refEbay, etatVenteEbay } from './ebay.js';
import { NOMS, aRetirer, resteExemplaire } from './ventes.js';
import { norm } from './leboncoin.js';

const MIN = 60e3, SUR_EBAY = /^https:\/\/www\.ebay\.fr\//, PAGE_EBAY = /^https:\/\/[a-z0-9.-]*ebay\.fr\//;
const ESSAIS_MAX = 3, PERIODE_VENTES = 15, PAUSE_ROBOT = 6 * 60 * MIN;

export function creerVentes({ db, getSettings, ongletTravail, encoreEnVente, notifier, photosDe, refresh, dossier, journal, retirerVinted, garderVinted, lbc = {}, uid }) {
  let verrou = Promise.resolve(); const seul = fn => { const p = verrou.then(fn, fn); verrou = p.catch(() => {}); return p; };
  const vide = () => ({ publier: [], retirer: [], cour: null, onglet: null, connecte: null, lecture: null, pause: 0, luLe: 0 });
  const lire = async () => ({ ...vide(), ...((await chrome.storage.local.get('ebayFile')).ebayFile || {}) });
  const sauver = f => chrome.storage.local.set({ ebayFile: f });
  const annoncer = () => { refresh(); chrome.runtime.sendMessage({ type: 'refresh', quoi: 'ebay' }).catch(() => {}); };
  const autorise = () => chrome.permissions.contains({ origins: [EBAY_HOTE] }).catch(() => false);
  const deEbay = s => !!s?.tab?.id && s.id === chrome.runtime.id && SUR_EBAY.test(s.url || '');
  const injecter = tabId => chrome.scripting.executeScript({ target: { tabId }, files: ['content/ebay.js'] }).catch(e => console.warn('ICE eBay', e?.message || e));
  const idsDe = m => [...new Set((Array.isArray(m?.ids) ? m.ids : [m?.id]).filter(x => x != null && x !== '').map(String))].slice(0, 50);
  const ouvrir = async url => { const t = await chrome.tabs.create({ url, active: true }); chrome.windows.update(t.windowId, { focused: true }).catch(() => {}); return t; };

  // D'abord sur les ICE du propriétaire, comme Leboncoin. Réglage « ebay » : true l'ouvre, false le ferme. Jamais dans la version Store.
  async function dispo() {
    if (!dossier) return false; const s = await getSettings(); if (typeof s.ebay === 'boolean') return s.ebay;
    return (await chrome.storage.local.get('preset77')).preset77?.oui === true;
  }
  async function poser(id, site, v) {
    const it = await db.get('items', id); if (!it) return null; const a = { ...it.ailleurs }, x = a[site];
    if (v) a[site] = { ...v, ts: Math.max(Date.now(), Number(x?.ts || 0) + 1) }; else delete a[site];
    if (Object.keys(a).length) it.ailleurs = a; else delete it.ailleurs;
    await db.put('items', it); return it;
  }
  const maj = async (id, site, v) => { const it = await db.get('items', id); return it && poser(id, site, { ...it.ailleurs?.[site], ...v }); };

  // ---------- eBay : publier ----------
  async function etat() {
    if (!(await dispo())) return { ok: true, dispo: false, autorise: false, connecte: null };
    const f = await lire(), ouvert = f.cour ? !!(await chrome.tabs.get(f.cour.tabId).catch(() => null)) : false;
    return { ok: true, dispo: true, autorise: await autorise(), connecte: f.connecte === false && !ouvert ? null : f.connecte, enCours: ouvert ? { id: f.cour.id, quoi: f.cour.quoi } : null, enAttente: f.publier.length + f.retirer.length, luLe: f.luLe, pause: f.pause > Date.now() ? f.pause : 0 };
  }
  async function autoriser(sender) {
    if (!(await dispo())) return { ok: false, error: 'eBay n\'est pas encore ouvert dans ton ICE.' };
    if (await autorise()) return { ok: true, deja: true };
    const t = await ouvrir(chrome.runtime.getURL('ebay-autoriser.html'));
    await chrome.storage.session.set({ ebayOuvreur: { page: t.id, site: sender?.tab?.id ?? null } }); return { ok: true, ouvert: true };
  }
  async function autoriseVu(sender) {
    if (!String(sender?.url || '').startsWith(chrome.runtime.getURL('ebay-autoriser.html')) || !(await autorise())) return { ok: false };
    const { ebayOuvreur: o } = await chrome.storage.session.get('ebayOuvreur'); annoncer();
    if (o?.site != null) { const t = await chrome.tabs.get(o.site).catch(() => null); if (t) await chrome.tabs.update(t.id, { active: true }).catch(() => {}); }
    if (sender.tab?.id) setTimeout(() => chrome.tabs.remove(sender.tab.id).catch(() => {}), 1500);
    await chrome.storage.session.remove('ebayOuvreur'); return { ok: true };
  }
  async function pret() {
    if (!(await dispo())) return { ok: false, error: 'eBay n\'est pas encore ouvert dans ton ICE.' };
    return (await autorise()) ? null : { ok: false, autorisation: true, error: 'Autorise d\'abord ICE sur eBay.' };
  }
  async function publier(msg) {
    const non = await pret(); if (non) return non; const refus = []; let n = 0; const ids = idsDe(msg);
    await seul(async () => {
      const f = await lire();
      for (const id of ids) {
        const it = await db.get('items', id), e = it?.ailleurs?.ebay?.etat;
        const raison = !it ? 'fiche introuvable dans ICE' : it.status === 'vendue' ? 'déjà vendue' : !it.fields?.titre ? 'fiche sans titre' : ['publiee', 'a-retirer', 'vendue'].includes(e) ? 'déjà sur eBay' : '';
        if (raison) { refus.push({ id, raison }); continue; }
        if (f.cour?.id !== id && !f.publier.includes(id)) { await poser(id, 'ebay', { etat: 'a-publier', url: '', erreur: '' }); f.publier.push(id); }
        n++;
      }
      await sauver(f);
    });
    annoncer(); suivant().catch(e => console.warn('ICE eBay', e));
    return { ok: n > 0, n, refus, ...(n ? {} : { error: refus[0] ? `Pas sur eBay : ${refus[0].raison}.` : 'Aucune fiche à publier.' }) };
  }
  async function retirer(msg) { // retrait guidé : ICE ouvre l'annonce et entoure le bouton, la personne clique
    const non = await pret(); if (non) return non; let n = 0; const ids = idsDe(msg);
    await seul(async () => { const f = await lire(); for (const id of ids) { const e = (await db.get('items', id))?.ailleurs?.ebay?.etat; if (!['a-retirer', 'publiee'].includes(e)) continue; if (f.cour?.id !== id && !f.retirer.includes(id)) f.retirer.push(id); n++; } await sauver(f); });
    suivant().catch(e => console.warn('ICE eBay', e)); return { ok: n > 0, n, ...(n ? {} : { error: 'Rien à retirer d\'eBay.' }) };
  }
  // Dit par la personne sur le site : publiée, retirée, vendue sur eBay, ou oublier eBay pour cette fiche
  async function marquer(msg) {
    const id = String(msg?.id || ''), e = String(msg?.etat || ''), it = id && await db.get('items', id);
    if (!it || !['publiee', 'retiree', 'oublier', 'vendue'].includes(e)) return { ok: false, error: 'demande inconnue' };
    if (e === 'vendue') return venteVue({ site: 'ebay', id, etat: 'certaine', prix: msg.prix, ts: Date.now() });
    await poser(id, 'ebay', e === 'oublier' ? null : { etat: e, url: urlEbay(msg.url) || it.ailleurs?.ebay?.url || '', erreur: '' }); annoncer(); return { ok: true };
  }
  async function liste() {
    const annonces = (await db.all('items')).filter(i => i.ailleurs?.ebay?.etat).map(i => ({ iceId: i.id, id: i.id, titre: i.fields?.titre || '', ...i.ailleurs.ebay, vendue: i.status === 'vendue' })).sort((a, b) => b.ts - a.ts);
    return { ok: true, annonces };
  }
  const suivant = () => seul(async () => {
    const f = await lire();
    if (f.cour) { const t = await chrome.tabs.get(f.cour.tabId).catch(() => null); if (t && Date.now() - f.cour.depuis < 45 * MIN) return; await arreterDans(f); return; }
    let quoi = null, it = null;
    while (!quoi && f.retirer.length) { const x = await db.get('items', f.retirer.shift()); if (['a-retirer', 'publiee'].includes(x?.ailleurs?.ebay?.etat)) { quoi = 'retirer'; it = x; } }
    while (!quoi && f.publier.length) { const x = await db.get('items', f.publier.shift()); if (x && x.status !== 'vendue' && x.ailleurs?.ebay?.etat === 'a-publier') { quoi = 'publier'; it = x; } }
    if (!quoi) { await sauver(f); return; }
    const url = quoi === 'publier' ? lienEbay(ficheEbay(it)) : urlEbay(it.ailleurs.ebay.url) || EBAY_EN_COURS;
    let tab = f.onglet != null ? await chrome.tabs.get(f.onglet).catch(() => null) : null;
    tab = tab ? await chrome.tabs.update(tab.id, { url, active: true }) : await ouvrir(url);
    f.onglet = tab.id; f.cour = { id: it.id, quoi, tabId: tab.id, depuis: Date.now() };
    if (quoi === 'publier') await poser(it.id, 'ebay', { etat: 'en-cours', url: '', erreur: '' });
    await sauver(f); annoncer();
    const t = await chrome.tabs.get(tab.id).catch(() => null); if (t?.status === 'complete' && SUR_EBAY.test(t.url || '')) injecter(tab.id);
  });
  async function arreterDans(f) {
    for (const id of [...(f.cour?.quoi === 'publier' ? [f.cour.id] : []), ...f.publier]) if (['a-publier', 'en-cours'].includes((await db.get('items', id))?.ailleurs?.ebay?.etat)) await poser(id, 'ebay', null);
    Object.assign(f, { publier: [], retirer: [], cour: null, onglet: null }); await sauver(f); annoncer();
  }
  // Ce que l'onglet eBay ouvert par ICE doit faire
  async function fiche(sender) {
    if (!deEbay(sender)) return { ok: false }; const f = await lire(), tabId = sender.tab.id;
    if (f.lecture?.tabId === tabId) {
      if (f.lecture.quoi !== 'retirer-auto') return { ok: true, quoi: f.lecture.quoi };
      const it = await db.get('items', f.lecture.id), ref = refEbay(it?.ailleurs?.ebay?.url);
      return it?.status === 'vendue' && it.ailleurs.ebay.etat === 'a-retirer' && ref ? { ok: true, quoi: 'retirer-auto', fiche: { titre: ficheEbay(it).titre, ref } } : { ok: false, rien: true };
    }
    if (f.cour?.tabId !== tabId) return { ok: false, rien: true };
    const it = await db.get('items', f.cour.id); if (!it) return { ok: false, rien: true };
    if (f.cour.quoi === 'retirer') return { ok: true, quoi: 'retirer', fiche: { titre: ficheEbay(it).titre, ref: refEbay(it.ailleurs?.ebay?.url) } };
    if (it.status === 'vendue') return { ok: false, vendue: true, titre: it.fields?.titre || '' };
    return { ok: true, quoi: 'publier', fiche: { ...ficheEbay(it), photos: await photosDe(it, MAX_PHOTOS_EBAY) } };
  }
  const page = (msg, sender) => !deEbay(sender) ? { ok: false } : seul(async () => {
    const f = await lire(), tabId = sender.tab.id;
    if (f.lecture?.tabId === tabId) return lectureFinie(f, msg);
    if (f.cour?.tabId !== tabId) return { ok: false };
    if (msg.quoi === 'connecte') { if (f.connecte !== true) { f.connecte = true; await sauver(f); annoncer(); } return { ok: true }; }
    if (msg.quoi === 'arreter') { await arreterDans(f); return { ok: true }; }
    const it = await db.get('items', f.cour.id), fini = async () => { f.cour = null; await sauver(f); annoncer(); const suite = f.publier.length + f.retirer.length; if (suite) setTimeout(() => suivant().catch(() => {}), 4000); return { ok: true, suite }; };
    if (msg.quoi === 'depose' && f.cour.quoi === 'publier') {
      if (it) await poser(it.id, 'ebay', { etat: 'publiee', url: urlEbay(msg.adUrl), publieLe: Date.now(), erreur: '' }); // vendue entre-temps : la base la passe « à retirer »
      return fini();
    }
    if (msg.quoi === 'retire' && f.cour.quoi === 'retirer') { if (it) await maj(it.id, 'ebay', { etat: 'retiree', erreur: '' }); return fini(); }
    return { ok: false };
  });

  // ---------- ventes ----------
  // Point d'entrée commun : { site, id, etat: 'certaine' | 'en-cours' | 'annulee', prix, ref, ts }
  async function venteVue(v) {
    const site = String(v?.site || ''), it = v?.id && await db.get('items', String(v.id)); if (!it || !NOMS[site]) return { ok: false, error: 'fiche introuvable' };
    const titre = it.fields?.titre || 'Article';
    if (v.etat === 'annulee') {
      if (it.status !== 'vendue' || it.venduSur !== site) return { ok: true, rien: true };
      for (const k of ['soldAt', 'prixVente', 'acheteur']) delete it[k];
      const enLigne = it.vintedUrl && it.ailleurs?.vinted?.etat !== 'retiree' ? await encoreEnVente(it.vintedUrl) : false;
      const partis = Object.keys(NOMS).filter(s => it.ailleurs?.[s]?.etat === 'retiree').map(s => NOMS[s]);
      it.status = enLigne ? 'publiee' : 'prete'; await db.put('items', it); await garderVinted?.(it.id); annoncer();
      await notifier('ventes', 'ice-annul-', { title: 'ICE · vente annulée', message: `« ${titre} » sur ${NOMS[site]}.${partis.length ? ` Déjà retiré de ${partis.join(' et ')} : remets-le en ligne si tu veux.` : ''}`, priority: 2 }, `annul|${it.id}|${site}`);
      return { ok: true };
    }
    if (v.etat === 'certaine' && resteExemplaire(it) && it.venduSur !== site && it.ailleurs?.[site]) return vendreExemplaire(it, site, v);
    if (it.status === 'vendue') {
      if (v.etat !== 'certaine' || !it.venduSur || it.venduSur === site) { if (!it.venduSur && v.etat === 'certaine') { it.venduSur = site; await db.put('items', it); } return { ok: true, deja: true }; }
      return doubleVente(it, site);
    }
    if (v.etat !== 'certaine') {
      await notifier('ventes', 'ice-vente-', { title: `ICE · commande sur ${NOMS[site]}`, message: `« ${titre} » : pas encore payée. ICE laisse tes autres annonces en ligne et regarde encore.`, priority: 2 }, `encours|${it.id}|${site}`);
      return { ok: true, enCours: true };
    }
    const affiche = Number(it.prixAffiche || it.fields?.prix_conseille) || 0, prix = Number(v.prix) || 0;
    Object.assign(it, { status: 'vendue', venduSur: site, soldAt: Number(v.ts) || Date.now(), prixVente: prix > 0 && (!affiche || prix <= affiche * 1.2) ? prix : affiche || null });
    await db.put('items', it); annoncer(); // la base passe les autres annonces « à retirer »
    const reste = aRetirer(it).map(s => NOMS[s]);
    await notifier('ventes', 'ice-vente-', { title: `ICE · vendu sur ${NOMS[site]} 🎉`, message: `« ${titre} »${reste.length ? ` : ICE s'occupe de ${reste.join(' et ')}.` : '.'}${v.main ? ` Pense à marquer l'annonce ${NOMS[site]} comme vendue.` : ''}`, priority: 2 });
    voir(); return { ok: true };
  }
  // Plusieurs exemplaires : la vente est notée sur une fiche à part, la fiche garde ses autres annonces pour les exemplaires qui restent
  async function vendreExemplaire(src, site, v) {
    const prix = Number(v.prix) || Number(src.prixAffiche || src.fields?.prix_conseille) || null, x = src.ailleurs[site], id = uid();
    const vendu = { ...structuredClone(src), id, createdAt: Date.now(), status: 'vendue', venduSur: site, soldAt: Number(v.ts) || Date.now(), prixVente: prix, photoIds: [], stock: null, stockSource: src.id, vintedUrl: '', vintedId: '', ancienneUrl: '', publishedAt: null, venteTid: null, venteKey: null, venteAuto: false, acheteur: null, prixVenteVinted: null, prixVenteMain: null, ailleurs: { [site]: { ...x, etat: 'vendue', ts: Date.now() } } };
    for (const k of ['venteIncertaine', 'venteDouble']) delete vendu[k];
    for (const pid of src.photoIds || []) { const ph = await db.get('photos', pid); if (ph) { const n = { ...ph, id: uid(), itemId: id }; await db.put('photos', n); vendu.photoIds.push(n.id); } }
    await db.put('items', vendu);
    const a = { ...src.ailleurs }; delete a[site]; if (Object.keys(a).length) src.ailleurs = a; else delete src.ailleurs;
    src.stock = { ...src.stock, fait: (Number(src.stock.fait) || 0) + 1 }; await db.put('items', src); annoncer(); // plus d'exemplaire et déjà vendue : la base passe le reste « à retirer »
    const n = Math.max(0, (Number(src.stock.total) || 0) - src.stock.fait) + (src.status === 'vendue' ? 0 : 1);
    await notifier('ventes', 'ice-vente-', { title: `ICE · vendu sur ${NOMS[site]} 🎉`, message: `« ${src.fields?.titre || 'Article'} » : ${n ? `il t'en reste ${n}, tes autres annonces restent en ligne.` : 'c\'était le dernier.'}`, priority: 2 });
    voir(); return { ok: true, exemplaire: true };
  }
  async function doubleVente(it, site) {
    if (resteExemplaire(it)) { await notifier('ventes', 'ice-vente-', { title: `ICE · vendu aussi sur ${NOMS[site]}`, message: `« ${it.fields?.titre || 'Article'} » : c'est un autre exemplaire. Vérifie ton stock.`, priority: 2 }, `stock|${it.id}|${site}`); return { ok: true, exemplaire: true }; }
    if (it.venteDouble?.site !== site) { it.venteDouble = { site, ts: Date.now() }; await db.put('items', it); annoncer(); }
    await notifier('ventes', 'ice-double-', { title: 'ICE · vendu deux fois ⚠️', message: `« ${it.fields?.titre || 'Article'} » : vendu sur ${NOMS[it.venduSur] || 'un autre site'} et sur ${NOMS[site]}. Annule vite l'une des deux ventes.`, priority: 2, requireInteraction: true }, `double|${it.id}|${site}`);
    return { ok: true, double: true };
  }

  // ---------- retrait des autres annonces ----------
  let enRoute = false, encore = false;
  function voir() { if (enRoute) { encore = true; return; } enRoute = true; pomper().catch(e => console.warn('ICE retraits', e)).finally(() => { enRoute = false; if (encore) { encore = false; voir(); } }); }
  async function alerter(it, site, raison) {
    const x = it.ailleurs?.[site]; if (x?.alerte) return; await maj(it.id, site, { alerte: Date.now(), erreur: raison }); annoncer();
    await notifier('ventes', `ice-retrait-${site}-${encodeURIComponent(it.id)}-`, { title: `ICE · à retirer de ${NOMS[site]}`, message: `« ${it.fields?.titre || 'Article'} » est vendu${it.venduSur ? ' sur ' + NOMS[it.venduSur] : ''}. ${raison} Clique ici pour le retirer.`, priority: 2, requireInteraction: true });
  }
  const RAISONS = { connexion: 'Tu n\'es plus connecté.', robot: 'Le site demande une vérification.', introuvable: 'ICE n\'est pas sûr de l\'annonce.', bouton: 'Ce site demande ton clic.' };
  async function rate(it, site, raison) {
    const n = (Number(it.ailleurs?.[site]?.essais) || 0) + 1, frais = await maj(it.id, site, { essais: n, prochain: Date.now() + 5 * MIN });
    if (n >= ESSAIS_MAX || raison !== 'delai') await alerter(frais, site, RAISONS[raison] || 'ICE n\'y est pas arrivé.');
  }
  async function pomper() {
    const st = await getSettings(); if (st.retraitPartout === false) return;
    const auto = { vinted: true, leboncoin: st.lbcRetraitAuto === true, ebay: false, ...(st.retraitAuto || {}) }; // vrai retrait jamais vu sur Leboncoin ni eBay : allumés après un essai avec la personne
    for (const v of await db.all('items')) for (const site of aRetirer(v)) {
      const it = await db.get('items', v.id), x = it?.ailleurs?.[site]; if (!aRetirer(it).includes(site)) continue;
      if (x.alerte) { if (!x.rappel && Date.now() - x.alerte > 120 * MIN) { await maj(it.id, site, { alerte: 0, rappel: Date.now() }); await alerter(await db.get('items', it.id), site, 'Toujours en ligne.'); } continue; } // un seul rappel, 2 h après
      if ((x.prochain || 0) > Date.now()) continue;
      if (it.venteIncertaine) { await alerter(it, site, 'ICE n\'est pas certain de cette vente : vérifie d\'abord.'); continue; }
      if (!auto[site]) { await alerter(it, site, RAISONS.bouton); continue; }
      if (site === 'vinted') {
        const la = await encoreEnVente(x.url);
        if (la === false) { await maj(it.id, 'vinted', { etat: 'retiree', erreur: '' }); annoncer(); } // vendue, réservée ou déjà supprimée
        else if (la === null) await rate(it, 'vinted', 'delai');
        else { await maj(it.id, 'vinted', { prochain: Date.now() + 40 * MIN }); await retirerVinted(it); } // suite : vintedResultat
      } else if (site === 'leboncoin') {
        const r = lbc.retirerAuto ? await lbc.retirerAuto(it).catch(() => null) : { ok: false, raison: 'bouton' };
        if (r?.ok) { await maj(it.id, 'leboncoin', { etat: 'retiree', erreur: '' }); annoncer(); } else await rate(it, 'leboncoin', r?.raison || 'delai');
      } else {
        if (!refEbay(x.url)) { await alerter(it, 'ebay', RAISONS.introuvable); continue; }
        if (!(await autorise())) { await alerter(it, 'ebay', RAISONS.bouton); continue; }
        await lancerLecture('retirer-auto', urlEbay(x.url), it.id); return; // un seul onglet eBay à la fois ; la suite au retour
      }
    }
  }
  async function vintedResultat(itemId, ok, raison) {
    const it = await db.get('items', itemId); if (it?.ailleurs?.vinted?.etat !== 'a-retirer') return;
    if (!ok && await encoreEnVente(it.ailleurs.vinted.url) === false) ok = true; // supprimée, mais Vinted ne l'a pas dit à ICE
    if (ok) { await maj(itemId, 'vinted', { etat: 'retiree', erreur: '' }); await journal(`✓ « ${it.fields?.titre || ''} » vendu sur ${NOMS[it.venduSur]} : retiré de Vinted.`); annoncer(); }
    else await alerter(it, 'vinted', raison ? `ICE n'y est pas arrivé (${raison}).` : 'ICE n\'y est pas arrivé.');
  }

  // ---------- lecture de « Mon eBay » : une page toutes les 15 min au plus, seulement s'il y a une annonce eBay en ligne ----------
  const lancerLecture = (quoi, url, id = null) => seul(async () => {
    const f = await lire(); if (f.lecture && Date.now() - f.lecture.depuis < 2 * MIN) return; if (f.pause > Date.now()) return;
    if (f.lecture) chrome.tabs.remove(f.lecture.tabId).catch(() => {});
    const tab = await ongletTravail({ url }); f.lecture = { quoi, id, tabId: tab.id, depuis: Date.now() }; await sauver(f);
    chrome.alarms.create('ice-ebay-wd', { delayInMinutes: 2 });
    const t = await chrome.tabs.get(tab.id).catch(() => null); if (t?.status === 'complete' && SUR_EBAY.test(t.url || '')) injecter(tab.id);
  });
  async function lireVentes(force = false) {
    if (!(await dispo()) || !(await autorise())) return; const f = await lire(); if (!force && Date.now() - f.luLe < (PERIODE_VENTES - 1) * MIN) return;
    const its = (await db.all('items')).filter(i => i.ailleurs?.ebay?.etat === 'publiee' || (i.venduSur === 'ebay' && Date.now() - (i.soldAt || 0) < 15 * 864e5)); if (!its.length) return;
    // annonce publiée dont l'adresse manque : la retrouver d'abord dans « En cours » (titre identique), au plus une fois par heure
    const sans = its.some(i => i.ailleurs?.ebay?.etat === 'publiee' && !refEbay(i.ailleurs.ebay.url)) && Date.now() - (f.enCoursLe || 0) > 60 * MIN;
    await lancerLecture(sans ? 'en-cours' : 'ventes', sans ? EBAY_EN_COURS : EBAY_VENTES);
  }
  async function lectureFinie(f, msg) { // appelée sous verrou
    const l = f.lecture; if (!['lu', 'illisible', 'connexion', 'robot', 'retire', 'rate'].includes(msg.quoi)) return { ok: false };
    f.lecture = null; if (msg.quoi === 'robot') f.pause = Date.now() + PAUSE_ROBOT; if (msg.quoi === 'connexion') f.connecte = false; if (msg.quoi === 'lu') { f.connecte = true; if (l.quoi === 'ventes') f.luLe = Date.now(); else f.enCoursLe = Date.now(); }
    if (msg.quoi !== 'lu' && l.quoi === 'ventes') f.luLe = Date.now(); // pas de relecture en boucle
    await sauver(f); chrome.tabs.remove(l.tabId).catch(() => {});
    setTimeout(async () => {
      if (l.quoi === 'retirer-auto') { const it = await db.get('items', l.id); if (msg.quoi === 'retire') { await maj(l.id, 'ebay', { etat: 'retiree', erreur: '' }); annoncer(); } else if (it) await rate(it, 'ebay', msg.raison || msg.quoi); return voir(); }
      if (msg.quoi === 'robot' || msg.quoi === 'connexion') return void notifier('ventes', 'ice-ebay-', { title: 'ICE · eBay', message: msg.quoi === 'robot' ? 'eBay demande une vérification : ICE ne regarde plus tes ventes eBay pendant 6 h. Surveille-les toi-même.' : 'Tu n\'es plus connecté à eBay : ICE ne voit plus tes ventes. Reconnecte-toi.', priority: 2 }, 'ebay|' + msg.quoi);
      if (msg.quoi === 'lu') await (l.quoi === 'ventes' ? ventesLues : enCoursLu)(Array.isArray(msg.lignes) ? msg.lignes.slice(0, 200) : []);
    }, 0);
    return { ok: true };
  }
  async function ventesLues(lignes) {
    const items = (await db.all('items')).filter(i => i.ailleurs?.ebay);
    for (const it of items) {
      const ref = refEbay(it.ailleurs.ebay.url), l = ref && lignes.find(x => String(x.ref) === ref); if (!l) continue;
      await venteVue({ site: 'ebay', id: it.id, etat: etatVenteEbay(l.texte), prix: l.prix, ref, ts: Date.now() });
    }
  }
  async function enCoursLu(lignes) {
    const items = (await db.all('items')).filter(i => i.ailleurs?.ebay?.etat === 'publiee' && !refEbay(i.ailleurs.ebay.url)), pris = new Set((await db.all('items')).map(i => refEbay(i.ailleurs?.ebay?.url)).filter(Boolean));
    for (const it of items) {
      const t = norm(ficheEbay(it).titre), l = lignes.filter(x => norm(x.titre) === t && !pris.has(String(x.ref))), jumeaux = items.filter(i => norm(ficheEbay(i).titre) === t);
      if (l.length === 1 && jumeaux.length === 1) { pris.add(String(l[0].ref)); await maj(it.id, 'ebay', { url: urlEbay('/itm/' + l[0].ref) }); annoncer(); }
    }
  }
  // Clic sur la notification « à retirer » : la bonne page, tout de suite
  async function clicNotif(id) {
    const m = /^ice-retrait-(vinted|leboncoin|ebay)-(.+)-\d+$/.exec(id); if (!m) return false; chrome.notifications.clear(id);
    const it = await db.get('items', decodeURIComponent(m[2])); if (!it) return true;
    if (m[1] === 'ebay') { if (!(await retirer({ id: it.id })).ok) await ouvrir(urlEbay(it.ailleurs?.ebay?.url) || EBAY_EN_COURS); }
    else if (m[1] === 'leboncoin' && lbc.retirer) await lbc.retirer({ id: it.id });
    else if (/^https:\/\/www\.vinted\.fr\//.test(it.vintedUrl || '')) await ouvrir(it.vintedUrl);
    return true;
  }
  async function marquerVinted(msg) { // « déjà retiré de Vinted », ou « réessaie », dit par la personne
    if (msg?.etat === 'reessayer') { let n = 0; for (const id of idsDe(msg)) if ((await db.get('items', id))?.ailleurs?.vinted?.etat === 'a-retirer') { await maj(id, 'vinted', { alerte: 0, rappel: 0, essais: 0, prochain: 0, erreur: '' }); n++; } voir(); return { ok: n > 0, n }; }
    const it = await db.get('items', String(msg?.id || '')); if (!it?.ailleurs?.vinted) return { ok: false }; await maj(it.id, 'vinted', { etat: 'retiree', erreur: '' }); annoncer(); return { ok: true };
  }

  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.status !== 'complete') return;
    lire().then(f => {
      if (f.cour?.tabId !== tabId && f.lecture?.tabId !== tabId) return; const u = tab.url || '';
      if (SUR_EBAY.test(u)) return injecter(tabId);
      if (/^https:\/\/signin\.ebay\.fr\//.test(u)) return seul(async () => { const g = await lire(); if (g.lecture?.tabId === tabId) return lectureFinie(g, { quoi: 'connexion' }); if (g.connecte !== false) { g.connecte = false; await sauver(g); annoncer(); } });
      if (PAGE_EBAY.test(u) && f.lecture?.tabId === tabId) return seul(async () => lectureFinie(await lire(), { quoi: 'illisible' }));
    }).catch(() => {});
  });
  chrome.tabs.onRemoved.addListener(tabId => { lire().then(f => { if (f.onglet === tabId || f.cour?.tabId === tabId) seul(async () => { const g = await lire(); if (g.onglet === tabId || g.cour?.tabId === tabId) await arreterDans(g); }); }).catch(() => {}); });
  chrome.alarms.onAlarm.addListener(a => {
    if (a.name === 'ice-ventes') lireVentes().catch(() => {}).then(voir);
    if (a.name === 'ice-ebay-wd') seul(async () => { const f = await lire(); if (f.lecture && Date.now() - f.lecture.depuis > 100e3) await lectureFinie(f, { quoi: 'rate', raison: 'delai' }); }).catch(() => {});
  });
  return { etat, autoriser, autoriseVu, publier, retirer, marquer, liste, fiche, page, venteVue, doubleVente, voir, vintedResultat, marquerVinted, clicNotif, lireVentes };
}
