import { lireMessages } from './messages.js';
import { db as dbBrut, uid } from './lib/db.js';
import './lib/remise.js'; // v7.7 : barème des offres (exemples dans Réglages)
// v7.4.1 : une annonce publiée ou vendue pendant qu'un écran d'ICE la gardait en mémoire (photo IA en cours, fenêtre ouverte…)
// ne repasse jamais « prête » par erreur : elle restait dans les groupes de photos et aurait pu repartir une 2e fois.
// Pour la remettre en vente exprès (republication, « pas en ligne », choix dans le suivi), le code met statutMain = Date.now().
const RANG_STATUT = { brouillon: 0, prete: 1, publiee: 2, vendue: 3 };
const CHAMPS_PUB = ['status', 'publishedAt', 'vintedUrl', 'vintedId', 'vintedBrouillon', 'prixAffiche', 'aVerifier', 'soldAt', 'prixVente', 'prixVenteVinted', 'venteTid', 'ancienneUrl', 'reposts', 'remplacements', 'venteKey', 'venteAuto', 'publieMain', 'acheteur', 'repostsAt'];
async function putItemSur(obj) {
  const voulu = obj.statutMain && Date.now() - obj.statutMain < 120000; delete obj.statutMain;
  const d = obj?.id ? await dbBrut.get('items', obj.id).catch(() => null) : null;
  // v8.3.4 : un prix minimum écrit ailleurs entre-temps (Mon dressing, barre d'ICE sur Vinted) n'est jamais effacé par une copie plus ancienne
  if (d && (Number(d.plancherMainAt) || 0) > (Number(obj.plancherMainAt) || 0)) {
    obj.plancherMain = d.plancherMain; obj.plancherMainAt = d.plancherMainAt; if ('plancherFiche' in d) obj.plancherFiche = d.plancherFiche; else delete obj.plancherFiche;
    if (obj.fields) obj.fields.prix_plancher = d.fields?.prix_plancher ?? null; else obj.fields = { prix_plancher: d.fields?.prix_plancher ?? null }; // même objet : l'écran ouvert garde la main dessus
  }
  if (!voulu && obj?.id) {
    if (d && (RANG_STATUT[d.status] ?? 0) > (RANG_STATUT[obj.status] ?? 0)) {
      const perime = d.status === 'vendue' ? (Number(obj.soldAt) || 0) !== (Number(d.soldAt) || 0) : (Number(obj.publishedAt) || 0) !== (Number(d.publishedAt) || 0);
      if (perime) for (const k of CHAMPS_PUB) { if (k in d) obj[k] = d[k]; else delete obj[k]; }
    }
    // v7.6 : l'acheteur et les dates de republication notés par l'arrière-plan ne sont jamais effacés par une copie plus ancienne
    if (d?.ailleurs) obj.ailleurs = d.ailleurs; if (obj.factureOte) delete obj.factureOte; else if (d?.factureNo && !obj.factureNo) obj.factureNo = d.factureNo;
    if (d?.acheteur && !obj.acheteur && obj.status === 'vendue') obj.acheteur = d.acheteur;
    if ((d?.repostsAt?.length || 0) > (obj.repostsAt?.length || 0)) obj.repostsAt = d.repostsAt;
  }
  return dbBrut.put('items', obj);
}
const db = { ...dbBrut, put: (store, obj) => store === 'items' ? putItemSur(obj) : dbBrut.put(store, obj) };
import { MAJ_URL, infoMaj, mettreAJour, versionActuelle, bilanRedemarrage, redemarrerIce, dossierRetenu } from './lib/maj.js';
import { resize, preparerPhoto, vignettePhoto } from './lib/images.js';
import { getSettings, saveSettings } from './lib/settings.js';
import { ordreEnMasse, reformuler, groupPhotos, analyseItem, testKey, testGemini, listGeminiModels, editImage, IMAGE_PROMPTS, ETATS, verifierServeur, vuesPhotos, vueSimple, optionsPortee, creerPortee, phraseRates, erreurGenre, vueVerifiee } from './lib/ai.js';
import { modeIA, iaPrete, urlServeur, etatServeur, photosIADispo, TEXTE_PREMIUM, photosParGemini } from './lib/serveur.js';
import { recevoirTel, photosTelRecues, oublierTelRecues } from './lib/telephone.js'; // v7.5 : photos du téléphone
import { questions, aTrancher } from './lib/questions.js'; // v7.8
import { appliquerMarche } from './lib/semblables.js'; // v8.9.7 : prix conseillé d'après les annonces semblables de Vinted

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
let settings, items = [], photos = [];
var vueReady = false; // v6.0 : la vue tableau est prête (évite un appel trop tôt pendant le chargement)
// v7.0 : points d'accroche pour les écrans du parcours « lot » (v7/*.js) et lot en cours
const hooks7 = {};
const lotCur = () => settings?.lotCourant || '';
const lotDe = x => x?.lotId || (x?.origine === 'vinted' ? 'vinted' : 'lot1');
// v7.2 : index id → photo / article (un gros lot peut compter des dizaines de milliers de photos : find() ramerait)
let idxP = { a: null, n: -1 }, idxI = { a: null, n: -1 };
const photoParId = id => { if (idxP.a !== photos || idxP.n !== photos.length) idxP = { a: photos, n: photos.length, m: new Map(photos.map(p => [p.id, p])) }; return idxP.m.get(id); };
const itemParId = id => { if (idxI.a !== items || idxI.n !== items.length) idxI = { a: items, n: items.length, m: new Map(items.map(i => [i.id, i])) }; return idxI.m.get(id); };
// v7.2 : le lot peut être donné (travail en arrière-plan sur un lot pendant qu'on en regarde un autre)
const duLot = (x, lot) => !lot || lotDe(x) === lot;
const dansLot = x => duLot(x, lotCur());
const photoDuLot = (p, lot) => { if (!lot) return true; if (p.lotId) return p.lotId === lot; const it = p.itemId && itemParId(p.itemId); return it ? duLot(it, lot) : lot === 'lot1'; };
const photoDansLot = p => photoDuLot(p, lotCur());
const urls = new Map();
const thumbUrl = p => { if (!urls.has(p.id)) { const b = p.thumb || p.blob; urls.set(p.id, b instanceof Blob ? URL.createObjectURL(b) : ''); } return urls.get(p.id); };
const STATUTS = { brouillon: 'Draft', prete: 'Ready', publiee: 'Published', vendue: 'Sold' };

// ---------- Onglets ----------
$$('nav button').forEach(b => b.onclick = () => {
  $$('nav button').forEach(x => x.classList.toggle('on', x === b));
  $$('main > section').forEach(s => s.hidden = s.id !== 'tab-' + b.dataset.tab);
  if (b.dataset.tab === 'suivi') renderSuivi();
  if (b.dataset.tab === 'comptes') renderComptes();
});

// ---------- Messages ----------
function status(text, err = false) {
  const el = $('#status');
  el.hidden = !text; el.textContent = text || ''; el.classList.toggle('err', err);
  if (err && text) hooks7.statusErr?.(text);
}
async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { console.error(e); status('⚠️ ' + (e.message || e), true); }
  finally { if (btn) btn.disabled = false; }
}

// ---------- Chargement ----------
async function load() {
  settings = await getSettings();
  items = (await db.all('items')).sort((a, b) => a.createdAt - b.createdAt);
  photos = await db.all('photos');
  // v7.2 : réparation après une coupure : une photo rattachée à un article qui n'existe pas retourne dans « Photos à trier »
  { const ids = new Set(items.map(i => i.id)); for (const p of photos) if (p.itemId && !ids.has(p.itemId)) { p.itemId = null; await db.put('photos', p); } }
  render();
  { const n = dorment().length; $('#btnDorment').hidden = !n; $('#btnDorment').textContent = `♻️ Prepare the stale listings (${n})`; }
  const t = await chrome.runtime.sendMessage({ type: 'publishedToday' });
  $('#today').textContent = `Published today: ${t.count} / ${t.max} max`;
  const { queue } = await chrome.runtime.sendMessage({ type: 'queueStatus' });
  const active = queue.running || queue.current;
  $('#btnStop').hidden = !active; $('#btnAuto').hidden = !!active;
  const nb = items.filter(i => i.status === 'prete' && dansLot(i)).length;
  $('#btnAuto').textContent = `Publish the ready listings automatically (${nb})` + (settings.modeTest ? ' · test mode' : '');
  $('#queueMsg').textContent = queue.message || '';
  hooks7.afterLoad?.(queue);
}
chrome.runtime.onMessage.addListener(m => { if (m.type === 'refresh') chrome.storage.local.get('copieDressing').then(r => { if (!r.copieDressing?.enCours) load(); }); });

const photosOf = item => item.photoIds.map(photoParId).filter(Boolean);
// Coût unitaire connu seulement si le nombre d'articles du lot est renseigné dans Réglages.
const coutUnitaire = item => { if (item.coutAchat != null) return Number(item.coutAchat); const type = hooks7.coutParType?.(item); if (type !== undefined) return type || 0; const l = hooks7.lotInfo?.(item) || { cout: settings.lotCout, nb: settings.lotNbArticles }; return Number(l.nb) > 0 ? Number(l.cout) / Number(l.nb) : 0; };

// ---------- Import ----------
const natural = new Intl.Collator('fr', { numeric: true });
// Photos iPhone (HEIC/HEIF) : converties en JPEG directement dans Chrome, rien n'est envoyé ailleurs.
// v7.2 : plus de passage par un grand JPEG intermédiaire. Chrome lit la photo lui-même s'il sait le faire,
// sinon 2 ou 3 décodeurs HEIC travaillent en parallèle (chacun dans son propre fil).
const estHeic = f => /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/i.test(f.type);
let heicNatif = null; const heicLibs = []; let heicTour = 0;
const NB_DECODEURS = (navigator.hardwareConcurrency || 4) >= 8 ? 3 : 2; // 3 sur un Mac récent (8 cœurs ou plus)
async function sourcePhoto(f) {
  if (!estHeic(f)) return f;
  if (heicNatif !== false) { try { const b = await createImageBitmap(f); heicNatif = true; return b; } catch { heicNatif = false; } }
  const k = heicTour++ % NB_DECODEURS;
  heicLibs[k] ??= import(`./lib/heic-to.js?decodeur=${k}`);
  return (await heicLibs[k]).heicTo({ blob: f, type: 'bitmap' });
}
// Heure de prise de vue : date EXIF (JPEG et HEIC, lue dans les premiers octets), sinon date du fichier.
async function datePrise(f) {
  try {
    // JPEG : la date est dans les 64 premiers Ko ; HEIC : parfois un peu plus loin (v7.2 : on ne lit plus 384 Ko à chaque fois)
    for (const n of [65536, 393216]) {
      const t = new TextDecoder('latin1').decode(await f.slice(0, n).arrayBuffer());
      const m = t.match(/(20\d\d):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
      if (f.size <= n) break;
    }
  } catch {}
  return f.lastModified || 0;
}
// v7.2 : fait passer une liste par fn, n éléments à la fois
async function enParallele(liste, n, fn) {
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, liste.length) }, async () => { while (k < liste.length) { const i = k++; await fn(liste[i], i); } }));
}
const dureeTxt = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'less than a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
// v7.2 : empreinte d'un fichier photo (même nom, même taille, même date de fichier = même photo)
const empreinte = f => `${f.name}|${f.size}|${f.lastModified}`;
async function importFiles(fileList, opts = {}) {
  // v7.2 : lot fixé au départ (on peut changer d'écran pendant un long import) ; v7.5 : opts.lot (photos du téléphone),
  // opts.apresStockage() appelé dès que les photos sont dans ICE (avant le regroupement et la rédaction), même s'il n'y en a aucune
  let stocke = false; const finStockage = async (n, ok = true) => { if (!stocke) { stocke = true; await opts.apresStockage?.(n, ok); } };
  try { const r = await importerPhotos(fileList, opts, finStockage); await finStockage(0); return r; }
  catch (e) { await finStockage(0, false); throw e; }
}
async function importerPhotos(fileList, opts, finStockage) {
  const lot = (opts.lot !== undefined ? opts.lot : lotCur()) || undefined;
  const prog = (...a) => { if ((lot || '') === lotCur()) hooks7.importProgress?.(...a); }; // barre d'import : seulement sur la page de ce lot
  // v7.5 : une photo du téléphone est reconnue à son nom et à son heure de prise de vue (le téléphone la recompresse à chaque envoi)
  const emp = opts.source === 'telephone' ? f => `tel|${f.name}|${f.lastModified}` : empreinte;
  const toutes = [...fileList].filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name))
    .sort((a, b) => natural.compare(a.webkitRelativePath || a.name, b.webkitRelativePath || b.name));
  if (!toutes.length) return status('No photo found.', true);
  // v7.2 : une photo déjà importée dans ce lot n'est pas reprise. Après une coupure, on redépose le même dossier : seules les photos manquantes entrent.
  const duMemeLot = photos.filter(p => (p.lotId || undefined) === lot);
  const deja = new Set(duMemeLot.map(p => p.src).filter(Boolean));
  let files = toutes.filter(f => !deja.has(emp(f)));
  // ordre de prise de vue (c'est l'ordre dans lequel tu photographies les articles), sinon ordre des noms
  const dates = new Map(); let lus = 0;
  await enParallele(files, 8, async f => {
    dates.set(f, await datePrise(f));
    if (++lus % 100 === 0 || lus === files.length) { status(`Reading the photos… ${lus}/${files.length}`); prog(0, files.length, false, `Reading the photos… ${lus}/${files.length}`); }
  });
  // photos importées avant la v7.2 (sans empreinte) : reconnues à leur nom et à leur heure de prise de vue
  const anciennes = new Set(duMemeLot.filter(p => !p.src).map(p => `${p.name}|${p.taken || 0}`));
  if (anciennes.size) files = files.filter(f => !anciennes.has(`${f.name}|${dates.get(f) || 0}`));
  const sautees = toutes.length - files.length, deDeja = sautees ? ` (${sautees} already in ICE, skipped)` : '';
  if (!files.length) { prog(0, 0, true, `These ${toutes.length} photos are already in ICE`); return status(`These ${toutes.length} photos are already in ICE: nothing new to import.`); }
  if (files.every(f => dates.get(f))) files.sort((a, b) => dates.get(a) - dates.get(b) || natural.compare(a.name, b.name));
  let n = 0; const base = Date.now(), t0 = Date.now();
  const suivi = { lot: lot || '', total: files.length, faits: 0, debut: t0, ...(opts.source ? { source: opts.source } : {}) };
  await chrome.storage.local.set({ iceImport: suivi });
  const importer = () => enParallele(files, 3, async (f, k) => { // 3 photos à la fois (décodage et compression en parallèle)
    if (hooks7.importAnnule?.(lot || '')) return;
    try {
      let blob, thumb;
      if (opts.source === 'telephone') { const v = await vignettePhoto(f); if (v.grande <= 1600) { blob = f.slice(0, f.size, 'image/jpeg'); thumb = v.thumb; } } // déjà à la bonne taille
      if (!blob) ({ blob, thumb } = await preparerPhoto(await sourcePhoto(f), 1600, 0.9, 256, 0.75));
      const p = { id: uid(), name: f.name, src: emp(f), blob, thumb, itemId: null, order: base + k, taken: dates.get(f) || 0, lotId: lot };
      await db.put('photos', p);
      // v7.2 : on garde la photo relue depuis le disque : la copie en mémoire est libérée (20 000 photos ne remplissent pas la mémoire)
      photos.push((await db.get('photos', p.id).catch(() => null)) || p);
    } catch (e) { console.warn('Photo illisible', f.name, e); }
    n++;
    if (n % 5 === 0 || n === files.length) {
      const eta = n >= 20 ? (Date.now() - t0) / n * (files.length - n) : 0;
      status(`Importing the photos… ${n}/${files.length}${eta > 60000 ? ` · about ${dureeTxt(eta)} left` : ''}`);
      prog(n, files.length, false, eta > 60000 ? `about ${dureeTxt(eta)} left` : '');
    }
    if (n % 25 === 0) chrome.storage.local.set({ iceImport: { ...suivi, faits: n } });
    if (n % 300 === 0) renderBientot();
  });
  // un seul import à la fois, et les autres onglets ICE savent qu'il tourne (sinon ils le croiraient coupé)
  if (navigator.locks) await navigator.locks.request('ice-import', importer); else await importer();
  await chrome.storage.local.remove('iceImport');
  await finStockage(n);
  render(); prog(n, files.length, true);
  // Enchaînement automatique : regrouper par article, puis rédiger toutes les annonces
  if (settings.autoChaine !== false && cleIA()) {
    if (hooks7.avantAnalyse && !(await hooks7.avantAnalyse(n, lot || '', opts.source))) return; // v7.0 : « Réponds à 1 question pour lancer »
    status(`${n} photos imported${deDeja}. ICE is grouping them by item, then writes the listings…`);
    await travailler(lot || '');
  } else status(`${n} photos imported${deDeja}. Click “Group the photos (AI)” or drag them yourself onto “New item”.`);
}
$('#pickDir').onchange = e => busy(null, () => importFiles(e.target.files).then(() => e.target.value = ''));
$('#pickFiles').onchange = e => busy(null, () => importFiles(e.target.files).then(() => e.target.value = ''));

// ---------- v7.5 : photos envoyées depuis le téléphone ----------
// Relevées sur le serveur d'ICE (lib/telephone.js), puis importées comme un dossier : dans le lot ouvert, sinon le dernier lot.
// Un seul onglet ICE les importe (verrou « ice-tel-import »), rendu dès qu'elles sont dans ICE (la rédaction continue ensuite).
async function importerTelephone() {
  if (!navigator.locks) return false;
  return navigator.locks.request('ice-tel-import', { ifAvailable: true }, async verrou => {
    if (!verrou) return false;
    const recues = await photosTelRecues().catch(() => []);
    if (!recues.length) return false;
    const lot = (await hooks7.lotTelephone?.()) ?? lotCur();
    const files = recues.map((r, i) => new File([r.blob], r.nom || `photo-${i + 1}.jpg`, { type: 'image/jpeg', lastModified: r.pris || r.recue || 1 }));
    let fin; const stockees = new Promise(res => { fin = res; });
    busy(null, () => importFiles(files, { lot, source: 'telephone', apresStockage: async (n, ok) => {
      if (ok) await oublierTelRecues(recues.map(r => r.cle)).catch(() => {}); // dans ICE (ou déjà là) : plus besoin de la copie reçue
      if (n) hooks7.telRecues?.(n, lot);
      fin();
    } }));
    await stockees;
    return true;
  });
}
// Relève : en continu pendant un envoi, toutes les 4 s quand le téléphone sert en ce moment (vu depuis moins de 10 min), sinon toutes les 30 s ;
// 3 fois moins souvent quand l'onglet ICE est caché. L'arrière-plan (background.js) relève aussi quand ICE est fermé.
let telTic = 0, telSuite = 0;
async function telTour(force = false) {
  const { iceTel, iceTelVu } = await chrome.storage.local.get(['iceTel', 'iceTelVu']);
  if (!iceTel?.jeton) return;
  if (!force) {
    const actif = Date.now() - (Number(iceTelVu?.tel) || 0) < 10 * 60e3, cache = document.visibilityState !== 'visible';
    if (++telTic % ((actif ? 1 : 8) * (cache ? 3 : 1))) return;
  }
  if (iceTel.lie) {
    const r = await recevoirTel().catch(e => console.warn(e));
    if (r?.ordres?.length) chrome.runtime.sendMessage({ type: 'telOrdres', ordres: r.ordres }).catch(() => {}); // v7.8 : « Publier » depuis le téléphone
    if (r?.envoi) { clearTimeout(telSuite); telSuite = setTimeout(() => telTour(true).catch(e => console.warn(e)), 1000); return; } // des photos arrivent encore
  }
  await importerTelephone();
  if (iceTel.lie) chrome.runtime.sendMessage({ type: 'telSync' }).catch(() => {}); // v7.8 : annonces à jour sur le téléphone (seulement ce qui a changé)
}
chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m?.type === 'telArrivees') { importerTelephone().catch(e => console.warn(e)); reply?.({ ok: true }); } });

// ---------- Regroupement IA ----------
$('#btnGroup').onclick = e => busy(e.target, () => avecVerrou(() => grouperTout()));
async function grouperTout(lot = lotCur()) {
  try { await hooks7.doublesAvant?.(lot); } catch (e) { console.warn('doubles', e); }
  const pool = photos.filter(p => !p.itemId && !p.replacedBy && photoDuLot(p, lot)).sort((a, b) => a.order - b.order);
  if (!pool.length) return status('No photo to sort.');
  const CHUNK = 40, t0 = Date.now(); let reste = [];
  for (let i = 0; i < pool.length; i += CHUNK) {
    if (arretDemande) return; // v7.2 : « Pause » (le paquet en cours est fini, rien n'est perdu)
    // le dernier article d'un paquet peut continuer dans le suivant : on le garde pour le paquet suivant
    const part = [...reste, ...pool.slice(i, i + CHUNK)]; const dernierPaquet = i + CHUNK >= pool.length;
    avancement('tri', i, pool.length, t0, `The AI is grouping the photos by item… (${Math.min(i + CHUNK, pool.length)}/${pool.length})`);
    let res;
    for (let essai = 0; ; essai++) { // v7.2 : un raté de Google ne fait pas tout échouer (1 nouvel essai 20 s plus tard)
      try { res = await groupPhotos(settings, part.map(p => p.blob), t => status(t), part.map(p => p.taken || 0)); break; }
      catch (e) { if (['quota', 'key', 'credit', 'serveur'].includes(e.code) || essai >= 1) throw e; status(`⚠️ ${e.message} · trying again in 20 s…`, true); await new Promise(r => setTimeout(r, 20000)); }
    }
    const { groups } = res;
    reste = [];
    if (!dernierPaquet && groups.length > 1) { const g = groups.reduce((a, b) => Math.max(...b.photos) > Math.max(...a.photos) ? b : a); groups.splice(groups.indexOf(g), 1); reste = g.photos.sort((a, b) => a - b).map(k => part[k]); }
    for (const g of groups) {
      const item = newItem(g.photos.map(k => part[k].id), lot);
      item.apercu = g.apercu;
      const d = douteGroupe(g, part); if (d) item.doute = d;
      for (const k of g.photos) part[k].itemId = item.id;
      await db.putMany([...g.photos.map(k => ['photos', part[k]]), ['items', item]]); items.push(item); // l'article et ses photos ensemble
    }
    renderBientot();
  }
  try { await hooks7.doublesApres?.(lot); } catch (e) { console.warn('doubles', e); }
  avancement('tri', pool.length, pool.length, t0, '');
  status(`Photos grouped into ${items.filter(i => i.status === 'brouillon' && !i.fields.titre && duLot(i, lot)).length} items. Check the photos of each item, then “Write the listings”.`);
  render();
}
// v7.2 : un groupe dont ICE n'est pas sûr est montré (question « Ces photos sont-elles bien le même article ? ») au lieu d'être deviné
function douteGroupe(g, part) {
  if (g.doute) return g.doute;
  if (g.photos.length === 1) return 'only one photo in this group';
  if (g.photos.length > 10) return `${g.photos.length} photos: maybe 2 items`;
  const t = g.photos.map(k => part[k].taken || 0).sort((a, b) => a - b);
  if (t.every(Boolean)) for (let j = 1; j < t.length; j++) if (t[j] - t[j - 1] > 5 * 60000) return 'long time gap between two photos';
  return '';
}

// v8.9.7 : le prix conseillé suit les annonces semblables de Vinted (prix du milieu, prix affichés), sauf si tes prix habituels,
// une règle ou la consigne du lot donnent déjà un prix ; sans assez d'annonces semblables, l'estimation de l'IA reste et ICE le dit.
async function prixDuMarche(item, data, lotS, plancherMin) {
  if ((lotS || settings).prixMarche === false) return;
  const f = { titre: data.titre, marque: data.marque, categorie: data.categorie, genre: data.genre, etat: data.etat };
  let r = null;
  try { r = await Promise.race([chrome.runtime.sendMessage({ type: 'prixSemblables', f, lotQ: lotS?.lotQ || {} }), new Promise(ok => setTimeout(() => ok(null), 25000))]); } catch {}
  if (r?.error && !('ok' in r)) return; // extension plus ancienne que la 8.9.7, ou site sans extension : prix de l'IA, comme avant
  const res = appliquerMarche(data, r, { plancherMin, prixPct: Number(lotS?.lotQ?.prixPct) || 0, perso: r?.perso || '' });
  item.marche = { le: Date.now(), n: Number(r?.n) || 0, requete: r?.requete || '', applique: res.applique, raison: res.applique ? '' : (res.raison || r?.raison || r?.error || 'Vinted pas lu'),
    ...(r?.vendus?.n >= 5 ? { vendus: { n: r.vendus.n, q1: Math.round(r.vendus.q1), q3: Math.round(r.vendus.q3), mediane: Math.round(r.vendus.mediane), le: r.vendus.le } } : {}), // v8.9.8
    ...(r?.n >= 5 ? { q1: Math.round(r.q1), q3: Math.round(r.q3), mediane: Math.round(r.mediane), min: r.min, max: r.max, memeEtat: !!r.memeEtat, proche: r.proche || '', phrase: r.phrase } : {}) };
}

function newItem(photoIds = [], lot = lotCur()) {
  return { id: uid(), createdAt: Date.now(), photoIds, status: 'brouillon', apercu: '', fields: { etat: '' }, prixVente: null, lotId: lot || undefined };
}

// ---------- Rédaction IA ----------
async function analyse(item) {
  // L'IA lit les photos d'origine (avant retouche), jamais les photos portées.
  const ph = photosOf(item).map(p => p.generated && p.from ? photoParId(p.from) || p : p).filter(p => p && p.generated !== 'portee' && p.generated !== 'mesures');
  if (!ph.length) throw new Error('This item has no photo.');
  const lotS = hooks7.settingsPour?.(item) || settings; // v7.0 : questions du lot de CET article
  const { data } = await analyseItem(lotS, ph.map(p => p.blob), { coutUnitaire: coutUnitaire(item), notes: item.fields.notes, onWait: t => status(t) });
  const plancherMin = Math.ceil(coutUnitaire(item)); // 0 si inconnu
  data.prix_conseille = Math.round(data.prix_conseille || 0);
  data.prix_plancher = Math.max(Math.round(data.prix_plancher || 0), plancherMin);
  await prixDuMarche(item, data, lotS, plancherMin); // v8.9.7
  if (Number(item.plancherMain) > 0 && Number(item.fields?.prix_plancher) > 0) { item.plancherFiche = data.prix_plancher; data.prix_plancher = item.fields.prix_plancher; } // v8.3.4 : le minimum écrit par la personne reste
  if (data.prix_ia && data.prix_conseille < data.prix_plancher) data.prix_conseille = data.prix_plancher; // v8.9.7 : le prix de Vinted ne passe jamais sous le minimum
  data.sku = item.fields.sku || (lotS.lotQ?.sku === 'photo' ? data.sku : '') || '';
  item.fields = { ...item.fields, ...data };
  { const c = Math.ceil(coutUnitaire(item)); if (!item.plancherMain && c > (item.fields.prix_plancher || 0)) item.fields.prix_plancher = c; } // le type se lit sur le texte : le coût n'est connu qu'ici
  if (!item.redigeLe) item.redigeLe = Date.now(); // v7.6 : pour « Mon récap »
  if (hooks7.afterAnalyse) await hooks7.afterAnalyse(item, data);
  ensurePorteeMention(item);
  if (!item.apercu) item.apercu = data.titre;
  await db.put('items', item);
}
$('#btnAnalyseAll').onclick = e => busy(e.target, () => avecVerrou(() => redigerTout()));
$('#btnGemAuto').onclick = e => busy(e.target, () => gemAuto(false));
// v8.7 : photos portées seulement si la réponse est « oui » pour ce lot ; seuls les articles du lot sont envoyés
const veutPortees = lot => (hooks7.settingsPour?.({ lotId: lot || 'lot1' }) || settings).lotQ?.portees === 'oui';
const choixPhotos = lot => (hooks7.settingsPour?.({ lotId: lot || 'lot1' }) || settings).lotQ?.portees || '';
const photosAutoVoulues = lot => { const q = choixPhotos(lot); return q ? q !== 'non' : settings.autoGeminiMode === 'ameliorer' && settings.autoGemini !== false; };
async function gemAuto(silencieux, lot) {
  const q = choixPhotos(lot); if (silencieux && lot !== undefined && (q === 'ameliorer' || (q === 'oui' && settings.autoGeminiMode === 'ameliorer'))) return hooks7.photosLot?.(lot, q === 'oui' ? 'portee' : 'ameliorer');
  const itemIds = items.filter(i => (i.status === 'brouillon' || i.status === 'prete') && (lot === undefined ? dansLot(i) : duLot(i, lot)) && !(silencieux && i.sansPhotoIA)).map(i => i.id);
  const r = await chrome.runtime.sendMessage({ type: 'geminiAuto', itemIds, demande: !silencieux });
  if (r?.error) throw new Error(r.error);
  if (r?.premium) { if (!silencieux) status(TEXTE_PREMIUM); return; } // v7.3.3 : l'enchaînement automatique saute cette étape, sans erreur
  if (!r.ajoutees) { if (!silencieux) status(r.file ? `Gemini photos already running: ${r.file} in the queue.` : 'All front and back photos already have their Gemini version.'); return; }
  status(modeIA(settings) === 'serveur' && !photosParGemini(settings) ? `${r.ajoutees} photos (front + back) given to ICE's AI: they arrive in the listings on their own, a few seconds each, without any tab.`
    : `${r.ajoutees} photos (front + back) sent to Gemini, one by one in the background (about 1 to 2 min each). Stay logged in to your Google account on gemini.google.com.`);
}
async function redigerTout(lot = lotCur()) {
  const todo = items.filter(i => i.status === 'brouillon' && !i.fields.titre && i.photoIds.length && duLot(i, lot));
  if (!todo.length) return status('Nothing to write: all drafts already have a title.');
  // 3 articles rédigés en même temps (assez pour aller vite, sans dépasser la limite gratuite de Gemini)
  let n = 0, fini = 0, arret = null; const file = [...todo], t0 = Date.now();
  const ouvrier = async () => { let it; while (!arret && !arretDemande && (it = file.shift())) { const k = ++n;
    try { await analyse(it); }
    catch (err) { if (['quota', 'key', 'credit', 'serveur'].includes(err.code)) { arret = err; break; } status(`⚠️ Item ${k}: ${err.message}`, true); } // v7.2 : limite du jour → on s'arrête net
    fini++; avancement('redaction', fini, todo.length, t0, `The AI is writing the listings… ${fini}/${todo.length}`); renderBientot(); } };
  avancement('redaction', 0, todo.length, t0, `The AI is writing the listings… 0/${todo.length}`);
  await Promise.all([ouvrier(), ouvrier(), ouvrier()]);
  render();
  if (arret) throw arret;
  if (!arretDemande) status(`${fini > 1 ? `${fini} listings written` : '1 listing written'}. Click a listing to read or correct it.`);
}

// ---------- v7.2 : le travail de l'IA (trier puis rédiger) continue tout seul ----------
// Après une coupure (Chrome fermé, Mac éteint) ou quand la limite gratuite du jour de Gemini est atteinte,
// ICE reprend là où il s'était arrêté : à la réouverture d'ICE, ou le lendemain vers 9 h (réveil posé dans background.js).
const cleIA = () => iaPrete(settings); // v7.3 : vrai aussi sans clé, avec l'IA incluse dans ICE
let arretDemande = false;
async function chaineGet() { return { lots: [], pause: 0, raison: '', stop: false, essais: 0, ...((await chrome.storage.local.get('iceChaine')).iceChaine || {}) }; }
async function chaineMaj(fn) { const c = await chaineGet(); fn(c); await chrome.storage.local.set({ iceChaine: c }); return c; }
function avancement(etape, fait, total, t0, texte) {
  const ecoule = Date.now() - t0, eta = fait >= 3 && ecoule > 8000 && total > fait ? ecoule / fait * (total - fait) : 0;
  if (hooks7.travail) { hooks7.travail({ etat: etape, fait, total, eta }); if (!$('#status').classList.contains('err')) status(''); } // le bandeau du haut suffit
  else if (texte) status(texte);
  eveilTravail(true);
}
// pendant un long travail, l'ordinateur ne s'endort pas (s'il est branché) : background.js s'en occupe
let eveilT = 0;
function eveilTravail(on) {
  if (on && Date.now() - eveilT < 120000) return;
  eveilT = on ? Date.now() : 0;
  chrome.storage.local.set({ iceTravail: on ? Date.now() + 10 * 60000 : 0 }).then(() => chrome.runtime.sendMessage({ type: 'eveil' })).catch(() => {});
}
// un seul travail à la fois, même avec plusieurs onglets ICE ouverts
async function avecVerrou(fn, silencieux = false) {
  if (!navigator.locks) return fn();
  return navigator.locks.request('ice-ia', { ifAvailable: true }, async l => {
    if (!l) { if (!silencieux) status('ICE is already sorting or writing: it carries on by itself (bar at the top).'); return 'occupe'; }
    return fn();
  });
}
const resteDe = lots => ({
  photos: photos.filter(p => !p.itemId && !p.replacedBy && lots.some(l => photoDuLot(p, l))).length,
  annonces: items.filter(i => i.status === 'brouillon' && !i.fields.titre && i.photoIds.length && lots.some(l => duLot(i, l))).length,
});
async function travailler(lot = lotCur()) {
  await chaineMaj(c => { if (!c.lots.includes(lot || '')) c.lots.push(lot || ''); c.stop = false; });
  arretDemande = false;
  return pompe();
}
async function pompe() {
  if (!cleIA()) return;
  let coupe = false;
  const r = await avecVerrou(async () => {
    try {
      for (;;) {
        const c = await chaineGet();
        if (c.stop || arretDemande) { coupe = true; break; }
        if (c.pause > Date.now()) break;
        if (!c.lots.length) break;
        const lot = c.lots[0];
        try {
          await grouperTout(lot);
          if (!arretDemande) await redigerTout(lot);
          if (!arretDemande && photosAutoVoulues(lot)) await gemAuto(true, lot).catch(e => console.warn(e));
        } catch (e) {
          if (e.code === 'quota' || e.code === 'credit') { await pauseIA(e.reprise, e.code); break; }
          if (e.code === 'key' || e.code === 'serveur') { await chaineMaj(x => { x.stop = true; }); hooks7.travail?.({ etat: 'stop', erreur: e.message, reste: resteDe(c.lots) }); throw e; }
          // autre souci (Google saturé, réseau…) : nouvel essai dans 15 min, 4 fois de suite au plus
          const c2 = await chaineMaj(x => { x.essais = (x.essais || 0) + 1; });
          if (c2.essais > 4) { await chaineMaj(x => { x.stop = true; x.essais = 0; }); hooks7.travail?.({ etat: 'stop', erreur: e.message, reste: resteDe(c.lots) }); throw e; }
          await pauseIA(Date.now() + 15 * 60000, 'erreur'); console.warn(e); if (!hooks7.travail) status(`⚠️ ${e.message} · ICE tries again in 15 min.`, true); break;
        }
        if (arretDemande) { coupe = true; break; }
        await chaineMaj(x => { x.lots = x.lots.filter(l => l !== lot); x.essais = 0; });
      }
    } finally { eveilTravail(false); }
    const c = await chaineGet();
    if (!c.lots.length) hooks7.travail?.({ etat: 'fini' });
    else if (c.stop) hooks7.travail?.({ etat: 'stop', reste: resteDe(c.lots) });
  }, true);
  // « Reprendre » cliqué pendant que la boucle s'arrêtait : on relance
  if (r !== 'occupe' && coupe && !arretDemande && !(await chaineGet()).stop) setTimeout(() => busy(null, pompe), 300);
  return r;
}
async function pauseIA(reprise, raison) {
  const c = await chaineMaj(x => { x.pause = reprise; x.raison = raison; });
  try { await chrome.runtime.sendMessage({ type: 'iceReprise', quand: reprise }); } catch {}
  const h = new Date(reprise).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const jour = new Date(reprise).toDateString() === new Date().toDateString() ? 'today' : 'tomorrow';
  const reste = resteDe(c.lots);
  if ((raison === 'quota' || raison === 'credit') && !hooks7.travail) status(`⏸️ ${raison === 'credit' ? 'ICE\'s AI service is paused' : modeIA(settings) === 'serveur' ? 'ICE\'s daily limit reached' : 'Gemini\'s free limit reached for today'}. ICE starts again on its own ${jour} at ${h}${reste.photos ? ` · ${reste.photos} photos to sort` : ''}${reste.annonces ? ` · ${reste.annonces} listings to write` : ''}.`);
  hooks7.travail?.({ etat: 'pause', reprise, raison, reste, serveur: modeIA(settings) === 'serveur' });
}
// à l'ouverture d'ICE et au réveil posé par background.js
async function reprendre() {
  const c = await chaineGet();
  if (!c.lots.length) return;
  if (c.stop) return hooks7.travail?.({ etat: 'stop', reste: resteDe(c.lots) });
  if (c.pause > Date.now()) { hooks7.travail?.({ etat: 'pause', reprise: c.pause, raison: c.raison, reste: resteDe(c.lots), serveur: modeIA(settings) === 'serveur' }); chrome.runtime.sendMessage({ type: 'iceReprise', quand: c.pause }).catch(() => {}); return; }
  if (c.pause) await chaineMaj(x => { x.pause = 0; x.raison = ''; });
  return busy(null, pompe);
}
async function pauseTravail() {
  arretDemande = true;
  const c = await chaineMaj(x => { x.stop = true; });
  hooks7.travail?.({ etat: 'stop', reste: resteDe(c.lots) });
  if (!hooks7.travail) status('⏸️ Paused. ICE finishes what it was doing, then stops. Nothing is lost: “Resume” picks up from there.');
}
async function reprendreMaintenant() {
  arretDemande = false;
  await chaineMaj(x => { x.stop = false; x.pause = 0; x.raison = ''; x.essais = 0; });
  return busy(null, pompe);
}
chrome.runtime.onMessage.addListener(m => { if (m?.type === 'iceRepriseGo') reprendre(); });

// ---------- Rendu des articles ----------
// v7.2 : pendant un long travail, la page est redessinée au plus une fois par seconde
let renduT = 0;
function renderBientot(ms = 1200) { if (!renduT) renduT = setTimeout(() => { renduT = 0; render(); }, ms); }
function filterItems() {
  const f = $('#filter').value, l = items.filter(dansLot);
  if (f === 'tous') return l;
  if (f === 'actifs') return l.filter(i => i.status === 'brouillon' || i.status === 'prete');
  return l.filter(i => i.status === f);
}
$('#filter').onchange = render;

function thumbEl(p) {
  const d = document.createElement('div');
  d.className = 'thumb'; d.draggable = true; d.title = p.name; d.dataset.pid = p.id;
  const it0 = p.itemId && itemParId(p.itemId);
  if (it0 && it0.photoIds[0] === p.id) d.classList.add('cover');
  const srv = modeIA(settings) === 'serveur', rt = srv ? texteRestePhotos().replace(/^📸 /, ' · ') : ''; // v7.3.1
  const bientot = srv && !!restePhotos()?.premium; // v7.3.3 : photos IA pas encore disponibles (version premium à venir)
  const gem = photosParGemini(settings), tAm = gem ? 'Improve the photo, free with Gemini and your Google account. The original is kept' : bientot ? 'Improve the photo with AI: not available yet (coming soon in the premium version)' : srv ? `Improve the photo (background, light) with ICE's AI: a few seconds, no tab. The original is kept${rt}` : 'Improve the photo (neutral background, light), keeps the original';
  const tPo = gem ? 'Worn photo, free with Gemini and your Google account. The original is kept' : bientot ? 'AI worn photo: not available yet (coming soon in the premium version)' : srv ? `Worn photo with ICE's AI: a few seconds, no tab. The original is kept${rt}` : 'Create a worn photo (a real person, face out of frame)';
  d.innerHTML = `<img src="${thumbUrl(p)}" alt=""><button class="x" title="Delete the photo">✕</button>` +
    (p.generated ? `<span class="tag">${p.generated === 'portee' ? 'worn' : 'retouched'}</span>` : (it0 ? vueChip(p) : '')) +
    (it0 ? `<span class="tools"><button data-t="cover" title="Use as cover photo">⭐</button>` +
      (p.generated ? (p.from ? `<button data-t="undo" title="Undo the retouch (puts the original back)">↩️</button>` : '') : `<button data-t="ameliorer" title="${escH(tAm)}"${bientot ? ' class="bientot"' : ''}>✨</button><button data-t="portee" title="${escH(tPo)}"${bientot ? ' class="bientot"' : ''}>🧍</button>${srv ? '' : '<button data-t="manuel" title="Do it in Gemini (free, by hand)">G</button>'}`) + `</span>` : '');
  d.querySelectorAll('.tools button').forEach(b => b.onclick = ev => { ev.stopPropagation(); busy(null, () => photoTool(b.dataset.t, p, d)); });
  d.ondragstart = e => e.dataTransfer.setData('text/ice-photo', p.id);
  d.querySelector('img').ondblclick = () => window.open(URL.createObjectURL(p.blob));
  d.querySelector('.x').onclick = async () => {
    if (!confirm('Delete this photo?')) return;
    const it = p.itemId && itemParId(p.itemId);
    await db.del('photos', p.id); photos = photos.filter(x => x !== p);
    if (it) { it.photoIds = it.photoIds.filter(x => x !== p.id); ensurePorteeMention(it); await db.put('items', it); }
    render();
  };
  return d;
}

// ---------- Retouche photo ----------
const PORTEE_MENTION = 'Photo portée à titre indicatif (image retouchée).';
function ensurePorteeMention(item) {
  const has = item.photoIds.some(id => photoParId(id)?.generated === 'portee');
  const d = item.fields.description || '';
  if (has && !d.includes('Photo portée à titre indicatif')) item.fields.description = (d ? d.trimEnd() + '\n' : '') + PORTEE_MENTION;
  if (!has && d.includes(PORTEE_MENTION)) item.fields.description = d.replace('\n' + PORTEE_MENTION, '').replace(PORTEE_MENTION, '');
}
// v7.4.1 : le côté reconnu par ICE (poches, braguette, boutons…) ou choisi par toi passe avant l'ordre des photos.
// Sans cette info : null, la photo est « À vérifier » (avant : 1re photo = face, 2e = dos, d'où des photos de devant prises pour le dos)
const originauxDe = item => photosOf(item).map(x => x.generated && x.from ? photoParId(x.from) || x : x).filter(x => x && !x.generated);
function vueDevinee(item, p) {
  const ref = p.generated && p.from ? p.from : p.id;
  const o = photoParId(ref) || p; return o.vue ? vueSimple(o.vue) : null; // v8.9.5 : plus jamais d'après l'ordre des photos
}
function vueOf(item, p) {
  const ref = p.generated && p.from ? photoParId(p.from) || p : p;
  return vueVerifiee(ref) ? vueSimple(ref.vue) : null; // v8.9.5 : pas vérifié = pas sûr (null), jamais deviné
}
// Demande à l'IA de reconnaître le devant et le dos des photos d'origine qui ne le sont pas encore (une seule demande par article, environ un dixième de centime)
const vuesEnCours = new Map();
function assurerVues(item) {
  const orig = originauxDe(item).slice(0, 12);
  if (!orig.length || orig.every(vueVerifiee)) return Promise.resolve(false);
  if (modeIA(settings) === 'aucune') return Promise.resolve(false);
  if (vuesEnCours.has(item.id)) return vuesEnCours.get(item.id);
  const pr = (async () => {
    const r = await vuesPhotos(settings, orig.map(x => x.blob));
    let n = 0;
    for (let k = 0; k < orig.length; k++) {
      const x = orig[k], v = r[k];
      if (!v || x.vueSrc === 'main') continue;
      if (['sku', 'pliee', 'mesures'].includes(x.vue)) { x.vueV = 2; await db.put('photos', x); continue; }
      if (v.doute) { delete x.vue; x.vueDoute = true; } else { x.vue = v.vue; delete x.vueDoute; }
      x.vueV = 2; x.vueSrc = 'ia'; x.vueIndice = v.indice; await db.put('photos', x); n++;
    }
    return n > 0;
  })().finally(() => vuesEnCours.delete(item.id));
  vuesEnCours.set(item.id, pr);
  return pr;
}
// Petit repère « Face / Dos / Détail » sous une photo d'origine : un clic le change
const VUE_LIB = { face: 'Front', dos: 'Back', detail: 'Detail' };
function vueChip(p, devine) {
  if (!p || p.generated) return '';
  const v = vueSimple(p.vue) || devine;
  if (!v) return `<button type="button" class="vue-c devine" data-vue-pid="${escH(p.id)}" data-vue-v="" title="ICE n'est pas sûr. Clique : une fois pour le devant, deux fois pour le dos, trois fois pour un détail.">To check</button>`;
  const quoi = v === 'face' ? 'the front' : v === 'dos' ? 'the back' : 'a detail (label, flaw…)';
  const t = !p.vue ? `Not checked by ICE yet (based on the photo order: ${quoi}). Click to change.` : p.vueSrc === 'main' ? `You chose: ${quoi}. Click to change.` : `ICE sees ${quoi}${p.vueIndice ? ' (' + p.vueIndice + ')' : ''}. Click to change.`;
  return `<button type="button" class="vue-c v-${v}${vueVerifiee(p) ? '' : ' devine'}" data-vue-pid="${escH(p.id)}" data-vue-v="${v}" title="${escH(t)}">${VUE_LIB[v]}${vueVerifiee(p) ? '' : ' ?'}</button>`;
}
async function changerVue(pid, depuis) {
  const p = photoParId(pid); if (!p) return null;
  const ordre = ['face', 'dos', 'detail'], v = vueSimple(p.vue) || depuis || '';
  p.vue = ordre[(ordre.indexOf(v) + 1) % 3]; p.vueSrc = 'main'; delete p.vueIndice; delete p.vueDoute;
  await db.put('photos', p); return p;
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-vue-pid]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  changerVue(b.dataset.vuePid, b.dataset.vueV).then(p => { if (p) document.querySelectorAll(`[data-vue-pid="${CSS.escape(p.id)}"]`).forEach(x => { x.outerHTML = vueChip(p); }); }).catch(() => {});
}, true);
async function photoTool(tool, p, el, pret) {
  const item = items.find(i => i.id === p.itemId); if (!item) return;
  if (tool === 'undo') {
    if (!confirm('Undo this retouch and put the original photo back?')) return;
    const r = await chrome.runtime.sendMessage({ type: 'undoRetouche', photoId: p.id });
    if (r?.error) throw new Error(r.error);
    return load();
  }
  if (tool === 'cover') {
    item.photoIds = [p.id, ...item.photoIds.filter(x => x !== p.id)];
    await db.put('items', item); render(); return;
  }
  if (tool === 'manuel' && modeIA(settings) === 'serveur') tool = 'portee'; // v7.3.1 : l'IA d'ICE la fait directement, sans onglet Gemini
  if (tool === 'manuel') {
    const mode = confirm('In Gemini (free): OK = worn photo (a real person) Cancel = improve the photo (background, light)') ? 'portee' : 'ameliorer';
    const prompt = 'Génère une image. ' + IMAGE_PROMPTS[mode](item.fields.genre || item.fields.categorie, vueOf(item, p), mode === 'portee' ? optionsPortee(settings, item) : (settings.imageOptions?.[mode] || {}));
    await navigator.clipboard.writeText(prompt).catch(() => {});
    const r = await chrome.runtime.sendMessage({ type: 'geminiJobStart', itemId: item.id, photoId: p.id, mode, prompt, label: item.fields.titre || item.apercu || '' });
    if (!r?.error) {
      status('Gemini opens with your photo and the instructions. When the picture appears, click “➜ ' + (mode === 'portee' ? 'Add' : 'Replace') + ' in ICE” on the picture: it arrives here on its own.');
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(p.blob); a.download = (p.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg'; a.click();
    window.open('https://gemini.google.com/app', '_blank');
    status('Instructions copied and photo downloaded. In Gemini: add the photo, paste the instructions (Ctrl/Cmd+V), download the result, then “Import photos” in ICE and drop it on the item. Check that nothing changed on the garment.');
    return;
  }
  if (!settings.retoucheAvertie && !pret) {
    if (!confirm('Photo retouching, the rules: • Don\'t retouch photos of flaws or labels (keep them as they are). • Check that the colour, shape and flaws haven\'t changed: otherwise delete the retouched photo. • The original is always kept. Continue?')) return;
    settings = await saveSettings({ retoucheAvertie: true });
  }
  const srvIA = modeIA(settings) === 'serveur';
  if (srvIA && !pret) { // v7.3.1 : photos IA du jour déjà utilisées → message clair, sans rien ouvrir
    let r = restePhotos(); if (r && !r.n) { await majEtatIA({ frais: true }); r = restePhotos(); }
    if (r?.premium) { status(TEXTE_PREMIUM); return; } // v7.4.1 : simple message, ce n'est pas une erreur
    if (r && !r.n) throw new Error(r.mois ? `Today's ${r.limiteJour} AI photos are used up. It starts again at midnight.` : `This month's ${r.limiteMois} AI photos are used up. It starts again on the 1st.`);
  }
  el.classList.add('busy');
  try {
    if (tool === 'portee' && optionsPortee(settings, item).inconnu) throw erreurGenre();
    if (!vueVerifiee(p.generated && p.from ? photoParId(p.from) || p : p)) { // v7.4.1 : devant ou dos ? ICE regarde les poches, la braguette, les boutons…
      status('ICE is checking whether the photo shows the front or the back…');
      await assurerVues(item).catch(() => {});
    }
    const vue = vueOf(item, p);
    status((tool === 'portee' ? 'Creating the worn photo' : 'Improving the photo') + (vue === 'dos' ? ' (back view)' : vue === 'face' ? ' (front view)' : '') + `… (${photosParGemini(settings) ? 'click Send in Gemini, then “Ajouter dans ICE”' : srvIA ? 'a few seconds' : 'up to 1 min'})`);
    const { blob, rates = [] } = pret ? { blob: pret } : await (tool === 'portee' ? creerPortee(settings, p.blob, { genre: item.fields.genre || item.fields.categorie, vue, options: optionsPortee(settings, item) }) : editImage(settings, p.blob, tool, { genre: item.fields.genre || item.fields.categorie, vue })); // v8.7 : photo portée contrôlée, refaite une fois si elle est ratée
    const np = { id: uid(), name: (p.name || 'photo').replace(/\.[^.]+$/, '') + (tool === 'portee' ? '-portee.jpg' : '-retouche.jpg'), blob, thumb: await resize(blob, 256, 0.75), itemId: item.id, order: p.order + 0.5, generated: tool, from: p.id };
    await db.put('photos', np); photos.push(np);
    { const frais = await dbBrut.get('items', item.id).catch(() => null); if (Array.isArray(frais?.photoIds)) item.photoIds = frais.photoIds; } // v7.4.1 : liste des photos à jour (une autre photo IA a pu arriver pendant ces secondes)
    let i = item.photoIds.indexOf(p.id), ancienne = null;
    // v7.4.1 : photo déjà remplacée par une photo IA (refait depuis la fiche) : la nouvelle prend la place de l'ancienne photo IA
    if (i < 0 && p.replacedBy) { const j = item.photoIds.indexOf(p.replacedBy), a = photoParId(p.replacedBy); if (j >= 0 && a?.generated && a.from === p.id) { i = j; ancienne = a; } }
    // v7.4.1 : comme l'enchaînement automatique, la photo IA prend la place de la photo choisie (même rang) ; l'originale est gardée pour ↩️
    const remplace = i >= 0 && (tool !== 'portee' || settings.porteeRemplace !== false || !!ancienne);
    if (remplace) { item.photoIds[i] = np.id; p.replacedBy = np.id; await db.put('photos', p); }
    else item.photoIds.splice(i < 0 ? item.photoIds.length : i + 1, 0, np.id);
    if (ancienne) { await db.del('photos', ancienne.id).catch(() => {}); photos = photos.filter(x => x !== ancienne); }
    ensurePorteeMention(item);
    await db.put('items', item);
    status(remplace ? `✅ Photo ${tool === 'portee' ? 'worn' : 'retouched'}${vue === 'dos' ? ' (back)' : vue === 'face' ? ' (front)' : ''} put in place of the original. Check it carefully: “Put my photo back” restores the original.`
      : `✅ Photo ${tool === 'portee' ? 'worn' : 'retouched'} added next to the original. Compare them and keep the one you prefer (✕ to delete, ⭐ to make it the cover).`);
    if (rates.length) status(`⚠️ Look closely at this photo: ${phraseRates(rates)}. “Put my photo back” restores the original.`, true);
    render();
  } finally { el.classList.remove('busy'); if (srvIA) majEtatIA({ frais: true }); }
}

function dropZone(el, targetItemFn) {
  el.ondragover = e => { e.preventDefault(); el.classList.add('drag-over'); };
  el.ondragleave = () => el.classList.remove('drag-over');
  el.ondrop = async e => {
    e.preventDefault(); el.classList.remove('drag-over');
    const pid = e.dataTransfer.getData('text/ice-photo');
    const p = photoParId(pid); if (!p) return;
    const target = await targetItemFn();
    if (p.itemId === (target?.id || null)) return;
    const old = p.itemId && itemParId(p.itemId);
    if (old) { old.photoIds = old.photoIds.filter(x => x !== pid); await db.put('items', old); }
    p.itemId = target?.id || null; await db.put('photos', p);
    if (target) { target.photoIds.push(pid); await db.put('items', target); }
    render();
  };
}
dropZone($('#pool'), () => null);
$('#poolVider').onclick = async () => {
  const pool = photos.filter(p => !p.itemId && !p.replacedBy && photoDansLot(p));
  if (!pool.length) return;
  if (!confirm(`Delete the ${pool.length} photos to sort? Photos already placed in items are not affected. This can't be undone.`)) return;
  const ids = new Set(pool.map(p => p.id));
  // les originaux cachés que ces photos remplaçaient (hors articles) partent aussi
  const morts = photos.filter(p => ids.has(p.id) || (!p.itemId && p.replacedBy && ids.has(p.replacedBy)));
  for (const p of morts) await db.del('photos', p.id);
  const set = new Set(morts.map(p => p.id)); photos = photos.filter(p => !set.has(p.id));
  render(); status(`${pool.length} photos to sort deleted.`);
};
dropZone($('#dropNew'), async () => { const it = newItem(); await db.put('items', it); items.push(it); return it; });

function render() {
  clearTimeout(renduT); renduT = 0;
  const pool = photos.filter(p => !p.itemId && !p.replacedBy && photoDansLot(p)).sort((a, b) => a.order - b.order);
  $('#pool').hidden = !pool.length;
  // v7.2 : on ne dessine que ce qui se voit (vue tableau : ni vignettes à trier ni anciennes cartes), et au plus 300 vignettes à trier
  const v7 = !!hooks7.renderVue, vue7 = settings?.vue7 || 'tableau';
  if (!v7 || vue7 !== 'tableau') {
    const MAXV = 300, th = pool.slice(0, MAXV).map(thumbEl);
    if (pool.length > MAXV) { const m = document.createElement('p'); m.className = 'muted pool-plus'; m.textContent = `… and ${pool.length - MAXV} more photos to sort: ICE is arranging them by item.`; th.push(m); }
    $('#poolThumbs').replaceChildren(...th);
  } else $('#poolThumbs').replaceChildren();
  if (!v7 || vue7 === 'cartes') {
    const list = filterItems();
    $('#items').replaceChildren(...list.map(itemEl));
    if (!list.length && !pool.length) $('#items').innerHTML = '<p class="muted">No item here. Start by importing your batch\'s photo folder.</p>';
  } else $('#items').replaceChildren();
  if (vueReady) renderVue();
  hooks7.afterRender?.();
}

function itemEl(item) {
  const el = $('#tplItem').content.firstElementChild.cloneNode(true);
  el.dataset.item = item.id;
  if (modeIA(settings) === 'serveur') { const g = $('[data-a="img-manuel"]', el); if (g) g.hidden = true; } // v7.3.1
  const th = $('.thumbs', el);
  // réparation : une photo rangée dans l'article mais dont le lien vers l'article s'est perdu (boutons ✨ G absents)
  for (const p of photosOf(item)) if (p.itemId !== item.id) { p.itemId = item.id; db.put('photos', p); }
  th.replaceChildren(...photosOf(item).map(thumbEl));
  dropZone(th, () => item);
  const badge = $('.badge', el); badge.textContent = STATUTS[item.status]; badge.classList.add(item.status);
  $('.apercu', el).textContent = item.apercu || '';
  $('.cost', el).textContent = (coutUnitaire(item) ? `Cost ≈ ${coutUnitaire(item).toFixed(2)} €` : 'Cost: enter the number of items in the batch (Batch info)') + (item.status === 'vendue' ? ` · ✅ sold${item.prixVente ? ' ' + item.prixVente + ' €' : ''}${item.soldAt ? ' le ' + new Date(item.soldAt).toLocaleDateString('en-GB') : ''}` : item.prixVente ? ` · sold ${item.prixVente} €` : '');
  const sel = $('select[data-f="etat"]', el);
  sel.innerHTML = '<option value="">—</option>' + ETATS.map(e => `<option>${e}</option>`).join('');
  let t;
  $$('[data-f]', el).forEach(inp => {
    inp.value = item.fields[inp.dataset.f] ?? '';
    inp.oninput = () => {
      item.fields[inp.dataset.f] = inp.type === 'number' ? Number(inp.value) : inp.value;
      clearTimeout(t); t = setTimeout(() => db.put('items', item), 400);
    };
  });
  const f = item.fields;
  if (f.a_verifier) { const v = $('.verif', el); v.hidden = false; v.textContent = 'To check: ' + f.a_verifier; }
  if (f.justification_prix) { const j = $('.justif', el); j.hidden = false; j.textContent = 'Price: ' + f.justification_prix; }
  const ts = $('.tplSel', el);
  ts.innerHTML = '<option value="">Template…</option>' + (settings.modeles || []).map((m, i) => `<option value="${i}"></option>`).join('') + '<option value="save">Save this listing as a template</option>' + ((settings.modeles || []).length ? '<option value="del">Delete a template</option>' : '');
  (settings.modeles || []).forEach((m, i) => { ts.options[i + 1].textContent = '📋 ' + m.nom; });
  ts.onclick = e => e.stopPropagation();
  ts.onchange = async () => { const v = ts.value; ts.value = ''; await modele(v, item); };
  $('[data-a="publish"]', el).hidden = item.status !== 'prete';
  $('[data-a="prete"]', el).hidden = item.status !== 'brouillon';
  $('[data-a="sold"]', el).hidden = item.status !== 'publiee';
  if (item.remplacements?.length) { const v = $('.verif', el); v.hidden = false; v.textContent = '≈ Published with replacements: ' + item.remplacements.join(' · '); }
  const age = joursEnLigne(item);
  $('[data-a="repost"]', el).hidden = !(item.status === 'publiee' && age >= (Number(settings.repostJours) || 14));
  if (item.status === 'publiee' && age !== null) $('.cost', el).textContent += ` · online for ${age} d${age >= (Number(settings.repostJours) || 14) ? ' to relist' : ''}` + (item.reposts ? ` · relisted ${item.reposts}×` : '');
  el.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    busy(e.target, () => action(a, item));
  };
  return el;
}

// Modèles : champs communs à des articles similaires (catégorie, marque, matière, prix, description type…)
const TPL_KEYS = ['categorie', 'genre', 'marque', 'modele', 'matiere', 'couleurs', 'etat', 'prix_conseille', 'prix_plancher', 'description'];
async function modele(v, item) {
  const mods = [...(settings.modeles || [])];
  if (v === 'save') {
    const nom = prompt('Template name (e.g. “Men\'s Levi\'s 501”)', item.fields.titre?.slice(0, 40) || '');
    if (!nom) return;
    const fields = {}; for (const k of TPL_KEYS) if (item.fields[k]) fields[k] = item.fields[k];
    mods.push({ nom, fields }); settings = await saveSettings({ modeles: mods });
    status(`Template “${nom}” saved. Pick it in “Template…” on a similar item.`); return load();
  }
  if (v === 'del') {
    const n = prompt('Number of the template to delete:\n' + mods.map((m, i) => `${i + 1}. ${m.nom}`).join('\n'));
    const i = Number(n) - 1; if (!(i >= 0 && i < mods.length)) return;
    mods.splice(i, 1); settings = await saveSettings({ modeles: mods }); return load();
  }
  const m = mods[Number(v)]; if (!m) return;
  for (const [k, val] of Object.entries(m.fields)) {
    if (k === 'description' && item.fields.description && !confirm('Replace this item\'s description with the template\'s?')) continue;
    item.fields[k] = val;
  }
  await db.put('items', item);
  status(`Template “${m.nom}” applied. Fill in the size, measurements and flaws of this item, then “Approve”.`);
  load();
}
const joursEnLigne = i => i.publishedAt ? Math.floor((Date.now() - i.publishedAt) / 864e5) : null;
const dorment = () => items.filter(i => i.status === 'publiee' && joursEnLigne(i) >= (Number(settings.repostJours) || 14));
function prixRepost(f) {
  const prix = Math.round(Number(f.prix_conseille) || 0), pl = Math.round(Number(f.prix_plancher) || 0);
  let n = Math.round(prix * (1 - (Number(settings.repostBaisse) || 0) / 100));
  if (pl && n < pl) n = pl; if (n > prix) n = prix;
  return n;
}
async function preparerRepost(item) {
  const f = item.fields, ancien = f.prix_conseille, nouveau = prixRepost(f);
  if (settings.repostIA) {
    try { const { data } = await reformuler(settings, f); if (data.titre && data.description) { f.titre = data.titre.slice(0, 100); f.description = data.description; } }
    catch (e) { status('AI rewriting impossible (' + e.message + '): relisting with the same text.', true); }
  }
  f.prix_conseille = nouveau;
  item.ancienneUrl = item.vintedUrl || ''; item.vintedUrl = ''; item.reposts = (item.reposts || 0) + 1; item.repostsAt = [...(item.repostsAt || []), Date.now()].slice(-30);
  item.status = 'prete'; item.publishedAt = null; item.prixAffiche = null; item.statutMain = Date.now();
  await db.put('items', item);
  return { ancien, nouveau };
}
$('#btnDorment').onclick = e => busy(e.target, async () => {
  const d = dorment(); if (!d.length) return;
  if (!confirm(`${d.length} listing(s) online for more than ${settings.repostJours} days. Set them back to “Ready” with -${settings.repostBaisse}% (never below the minimum)${settings.repostIA ? ' and a rewritten text' : ''}?`)) return;
  let n = 0; for (const it of d) { status(`Preparing ${++n}/${d.length}…`); await preparerRepost(it); }
  status(`${d.length} listing(s) ready to relist. Publish them (by hand or 🤖), then delete the old ones when ICE opens them.`);
  await load();
});

async function action(a, item) {
  const f = item.fields;
  if (a === 'repost') {
    const n = prixRepost(f);
    if (!confirm(`Relist “${f.titre}” at ${n} € (instead of ${f.prix_conseille} €)${settings.repostIA ? ', with a text rewritten by the AI' : ''}?`)) return;
    status('Preparing the relisting…');
    const r = await preparerRepost(item);
    status(`Ready to relist at ${r.nouveau} €. Click “Publish on Vinted”; ICE will then open the old listing for you to delete.`);
  }
  if (a.startsWith('img-')) {
    const src = photosOf(item).find(p => !p.generated);
    if (!src) return status('Add a photo to this item first.', true);
    const el = [...document.querySelectorAll('.thumb')].find(t => t.dataset.pid === src.id) || document.createElement('div');
    return photoTool(a.slice(4), src, el);
  }
  if (a === 'analyse') {
    if (f.titre && !confirm('Rewrite this listing with AI? Your corrections will be replaced.')) return;
    status('The AI is writing the listing…'); await analyse(item); status('Listing written. Read it over, then “Approve”.');
  }
  if (a === 'prete') {
    if (!f.titre || !f.prix_conseille) return status('You need at least a title and a price before approving.', true);
    if (f.prix_plancher && f.prix_conseille < f.prix_plancher) return status('The suggested price is below the minimum price.', true);
    item.status = 'prete'; await db.put('items', item);
  }
  if (a === 'publish') {
    const t = await chrome.runtime.sendMessage({ type: 'publishedToday' });
    if (t.count >= t.max && !confirm(`You have already published ${t.count} listings today (recommended: ${t.max}). Publish anyway?`)) return;
    await chrome.runtime.sendMessage({ type: 'publish', itemId: item.id });
    status('Vinted tab open: ICE fills in the whole form. Check it, then click “Ajouter” on Vinted.');
  }
  if (a === 'sold') {
    const v = prompt('Sold for how much (€)?', f.prix_conseille || '');
    if (v === null) return;
    item.prixVente = Number(String(v).replace(',', '.')) || 0; item.status = 'vendue'; item.soldAt = Date.now();
    if (item.prixVente && item.prixVente !== Number(f.prix_conseille)) item.prixVenteMain = Date.now(); // v8.3.3 : prix tapé à la main, jamais remplacé par celui de Vinted
    await db.put('items', item);
  }
  if (a === 'delete') {
    if (!confirm('Delete this item? Its photos go back to “Photos to sort”.')) return;
    for (const p of photosOf(item)) { p.itemId = null; await db.put('photos', p); }
    await db.del('items', item.id); items = items.filter(i => i !== item);
  }
  await load();
}

// ---------- Publication automatique ----------
$('#btnAuto').onclick = e => busy(e.target, async () => {
  const ready = items.filter(i => i.status === 'prete' && !i.attenteGemini && dansLot(i));
  if (!ready.length) return status('No “Ready” listing. Approve your listings first (✅ Approve button).', true);
  const t = await chrome.runtime.sendMessage({ type: 'publishedToday' });
  const left = Math.max(0, t.max - t.count);
  if (!left) return status(`Daily limit reached (${t.count}/${t.max}). Try again tomorrow.`, true);
  const n = Math.min(left, ready.length);
  const msg = settings.modeTest
    ? `Test mode: ICE will fill in the 1st listing without publishing it, to check that everything works. Continue?`
    : `ICE will publish ${n} listing(s) on your Vinted account, one every ${settings.delaiMin}-${settings.delaiMax} min. Keep Chrome open. Continue?`;
  if (!confirm(msg)) return;
  const r = await chrome.runtime.sendMessage({ type: 'queueStart', itemIds: ready.slice(0, settings.modeTest ? 1 : n).map(i => i.id) });
  if (r.error) throw new Error(r.error);
  status(settings.modeTest ? 'Test mode started: watch the Vinted tab that opens.' : 'Automatic publishing started. You can follow it here.');
  load();
});
$('#btnStop').onclick = e => busy(e.target, async () => { await chrome.runtime.sendMessage({ type: 'queueStop' }); load(); });

// ---------- Suivi ----------
function renderSuivi() {
  const vendus = items.filter(i => i.status === 'vendue');
  const enVente = items.filter(i => i.status === 'publiee');
  const ca = vendus.reduce((s, i) => s + (i.prixVente || 0), 0);
  const potentiel = enVente.reduce((s, i) => s + (i.fields.prix_conseille || 0), 0);
  const cout = Number(settings.lotCout) || 0, obj = Number(settings.objectif) || 0;
  $('#kpis').innerHTML = [
    ['Batch cost', cout.toFixed(0) + ' €'],
    ['Items', `${items.length} (${enVente.length} online, ${vendus.length} sold)`],
    ['Sales', ca.toFixed(0) + ' €'],
    ['Gross profit', (ca - cout).toFixed(0) + ' €'],
    ['For sale (listed prices)', potentiel.toFixed(0) + ' €'],
  ].map(([k, v]) => `<div class="kpi">${k}<b>${v}</b></div>`).join('');
  hooks7.ventes?.(ca, potentiel);
  $('#bar').style.width = Math.min(100, obj ? ca / obj * 100 : 0) + '%';
  $('#bar').parentElement.title = `${ca.toFixed(0)} € / goal ${obj} €`;
  const tb = $('#table tbody'); tb.innerHTML = '';
  for (const i of items) {
    const p = photosOf(i)[0];
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${p ? `<img src="${thumbUrl(p)}">` : ''}</td><td></td>
      <td><select>${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}" ${k === i.status ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td>${i.fields.prix_conseille || ''} €</td><td>${i.fields.prix_plancher || ''} €</td>
      <td style="text-align:center"><input type="checkbox" data-v ${i.status === 'vendue' ? 'checked' : ''} title="Ticked automatically when ICE sees the sale on Vinted; you can tick or untick it"></td>
      <td><input type="date" data-d value="${i.soldAt ? new Date(i.soldAt - new Date(i.soldAt).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : ''}" ${i.status === 'vendue' ? '' : 'disabled'}>${i.venteAuto ? ' <span class="muted" title="Sale seen by ICE on Vinted">auto</span>' : ''}</td>
      <td><input type="number" data-p value="${i.prixVente ?? ''}" style="width:70px"></td>`;
    tr.children[1].textContent = i.fields.titre || i.apercu || '(untitled)';
    tr.querySelector('select').onchange = async e => { i.status = e.target.value; i.statutMain = Date.now(); if (i.status === 'vendue') i.soldAt ??= Date.now(); else i.soldAt = null; if (i.status === 'publiee' && !i.publishedAt) i.publishedAt = Date.now(); await db.put('items', i); renderSuivi(); };
    tr.querySelector('[data-p]').onchange = async e => { i.prixVente = Number(e.target.value) || null; if (i.prixVente) { i.status = 'vendue'; i.soldAt ??= Date.now(); i.prixVenteMain = Date.now(); } else delete i.prixVenteMain; await db.put('items', i); renderSuivi(); };
    tr.querySelector('[data-v]').onchange = async e => {
      if (e.target.checked) { i.status = 'vendue'; i.soldAt ??= Date.now(); if (i.prixVente == null) i.prixVente = i.prixAffiche || i.fields.prix_conseille || null; }
      else { i.status = i.vintedUrl || i.publishedAt ? 'publiee' : 'prete'; i.soldAt = null; i.statutMain = Date.now(); if (i.venteKey) i.venteManuelleAnnulee = i.venteKey; i.venteAuto = false; }
      await db.put('items', i); renderSuivi(); };
    tr.querySelector('[data-d]').onchange = async e => { if (!e.target.value) return; i.soldAt = new Date(e.target.value + 'T12:00').getTime(); i.venteAuto = false; await db.put('items', i); renderSuivi(); };
    tb.appendChild(tr);
  }
}
$('#btnCsv').onclick = () => {
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Title', 'Brand', 'Size', 'Condition', 'Status', 'Listed price', 'Minimum', 'Sold for', 'Published on', 'Sold on', 'SKU']];
  for (const i of items) rows.push([i.fields.titre, i.fields.marque, i.fields.taille, i.fields.etat, STATUTS[i.status], i.fields.prix_conseille, i.fields.prix_plancher, i.prixVente,
    i.publishedAt ? new Date(i.publishedAt).toLocaleDateString('en-GB') : '', i.soldAt ? new Date(i.soldAt).toLocaleDateString('en-GB') : '', i.fields.sku]);
  const blob = new Blob(['﻿' + rows.map(r => r.map(esc).join(';')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `suivi-${(settings.lotNom || 'lot').replace(/\W+/g, '-')}.csv`; a.click();
};

// ---------- Lien avec le CRM ----------
function crmPayload() {
  const day = t => t ? new Date(t).toISOString().slice(0, 10) : '';
  const arts = items.filter(i => i.status === 'publiee' || i.status === 'vendue').map(i => ({
    iceId: i.id, sku: i.fields.sku || '', titre: i.fields.titre || '', marque: i.fields.marque || '',
    taille: [i.fields.taille, i.fields.taille_fr ? '(' + i.fields.taille_fr + ')' : ''].filter(Boolean).join(' '),
    etat: i.fields.etat || '', categorie: i.fields.categorie || '', prix: i.prixAffiche || i.fields.prix_conseille || 0,
    lien: /^https:\/\/www\.vinted\.fr\/items\/\d+/.test(i.vintedUrl || '') ? i.vintedUrl : '',
    statut: i.status === 'vendue' ? 'vendu' : 'enligne', dateEnLigne: day(i.publishedAt),
    prixVente: i.prixVente || null, dateVente: day(i.soldAt)
  }));
  return { source: 'ICE', v: 1, lot: settings.lotNom || '', date: new Date().toISOString(), articles: arts };
}
$('#btnCrm').onclick = async () => {
  const data = crmPayload();
  if (!data.articles.length) { $('#crmMsg').textContent = 'No published or sold listing to send yet.'; return; }
  const txt = JSON.stringify(data);
  try { await navigator.clipboard.writeText(txt); $('#crmMsg').textContent = `✓ ${data.articles.length} article(s) copiés. Dans le CRM : Articles → « Importer depuis ICE » → Cmd+V.`; }
  catch (e) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = 'ice-pour-crm.json'; a.click();
    $('#crmMsg').textContent = 'Copie impossible : fichier « ice-pour-crm.json » téléchargé, ouvre-le et copie son contenu dans le CRM.';
  }
};
$('#btnRapport').onclick = async () => {
  const r = await chrome.runtime.sendMessage({ type: 'rapport' });
  $('#crmMsg').textContent = r?.error ? '✗ ' + r.error : `✓ Rapport « ${r.compte} » écrit dans Téléchargements/ICE-rapports (ICE le met à jour tout seul chaque heure). Dans le CRM : onglet Comptes → « Charger les rapports ».`;
};
// v7.6 : « Recharger ICE » rouvre ICE tout seul au même endroit (plus besoin de recliquer sur l'icône)
$('#btnReload').onclick = () => { majMsg('ICE is restarting…'); redemarrerIce(null, '#maj'); };
// ICE ne redémarre jamais tout seul (nouvelle version déjà dans le dossier) pendant qu'on s'en sert
let usageT = 0; const usage = () => { const n = Date.now(); if (n - usageT > 20000) { usageT = n; chrome.storage.session.set({ iceUsage: n }).catch(() => {}); } };
addEventListener('pointerdown', usage, true); addEventListener('keydown', usage, true);
// v5.7 : mise à jour en un clic · v7.6 : version affichée, message clair selon le dossier, bouton vers le bon dossier, bilan après le redémarrage
// « La 1re fois, Chrome te demande le dossier… » : seulement tant que le dossier n'a pas été choisi
const majAideMaj = () => dossierRetenu().then(r => { $('#majAide').hidden = !MAJ_URL || r; });
$('#majAide').hidden = true; majAideMaj();
function majMsg(t, err = false) { $('#majRetour').hidden = !t; $('#majMsg').textContent = t || ''; $('#majMsg').classList.toggle('err', !!err); }
const majAction = a => { $('#btnMajExt').hidden = a !== 'extensions'; };
async function lancerMaj(b) {
  if (!MAJ_URL) { majMsg('Automatic update not available yet: replace the files in the folder, then “Reload ICE”.'); return; }
  if (b) b.disabled = true; majAction(null);
  try { const r = await mettreAJour(t => majMsg(t)); if (r.deja) { majMsg(`✓ You already have the latest version (v${r.version}).`); majEtatMaj(false); } }
  catch (err) { majMsg('✗ ' + (err.name === 'AbortError' ? 'folder not chosen.' : err.message), true); majAction(err.action); }
  finally { if (b) b.disabled = false; majAideMaj(); }
}
$('#btnMaj').onclick = e => lancerMaj(e.currentTarget);
// bouton de l'en-tête : ouvre Réglages › Mise à jour (pour suivre les étapes) et lance tout de suite la mise à jour, dans le même clic
$('#topMaj').onclick = () => { hooks7.ouvrirReglage?.('rgMaj'); lancerMaj($('#btnMaj')); };
// la page d'ICE dans chrome://extensions : Chrome y écrit le dossier utilisé (« Chargé depuis »)
$('#btnMajExt').onclick = () => chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id }).catch(() => majMsg('Open chrome://extensions in the address bar, then “Details” under ICE: the “Loaded from” line shows the folder.', true));
function majEtatMaj(nouvelle, version) {
  const t = $('#topMaj'); t.hidden = !nouvelle; t.title = nouvelle ? `ICE v${version} is available. One click to install it: your batches, photos and listings are kept.` : '';
  // v7.7.1 : le bouton, à côté du numéro de version, dit vers quelle version on passe
  if (nouvelle && version) $('#topMajTxt').textContent = `Switch to ${String(version).replace(/^v/i, '')}`;
  const e = $('#majEtat'); e.hidden = nouvelle == null;
  e.textContent = nouvelle ? `v${version} available` : 'up to date'; e.className = 'rg-badge ' + (nouvelle ? 'nouv' : 'ok');
  if (hooks7.pastilleReglage) hooks7.pastilleReglage('rgMaj', !!nouvelle); else $('#rgMaj').toggleAttribute('data-pt', !!nouvelle);
}
$('#majVer').textContent = 'v' + versionActuelle();
setTimeout(async () => {
  // retour d'un redémarrage (mise à jour, ou nouvelle version trouvée dans le dossier d'ICE) : ICE dit si c'est bon
  let bilan = null; try { bilan = await bilanRedemarrage(); } catch {}
  if (bilan) { majMsg(bilan.texte, !bilan.ok); majAction(bilan.action); majAideMaj(); }
  let i = null; try { i = await infoMaj(); } catch {}
  if (i) majEtatMaj(!!i.nouvelle, i.version);
}, 1200);

// ---------- Journal des envois automatiques ----------
async function msgLog() {
  const r = await chrome.runtime.sendMessage({ type: 'msgLog' });
  $('#msgStat').textContent = `· ${r.count} sent today · ${r.file} waiting${r.autre ? ` (including ${r.autre} for your other account: log in to it so they get sent)` : ''}${r.current ? ' · sending' : r.prochain ? ' · next at ' + new Date(r.prochain).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}${r.attente?.length ? ' · ' + r.attente.join(', ') : ''}`;
  $('#msgLog').innerHTML = ''; for (const l of [...r.log].reverse()) { const li = document.createElement('li'); li.textContent = new Date(l.ts).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' ' + l.t; $('#msgLog').appendChild(li); }
}
$('#btnDiag').onclick = async () => {
  const r = await chrome.runtime.sendMessage({ type: 'diagnostic' });
  $('#diagOut').hidden = false; $('#diagOut').textContent = r.txt;
  try { await navigator.clipboard.writeText(r.txt); $('#diagMsg').textContent = 'Copié ✓ : colle-le à Françoise.'; } catch { $('#diagMsg').textContent = 'Sélectionne le texte et copie-le pour Françoise.'; }
};
$('#btnMsgNow').onclick = async () => { await chrome.runtime.sendMessage({ type: 'msgPump' }); setTimeout(msgLog, 1500); };
setInterval(() => { if (!$('#tab-reglages').hidden) msgLog(); }, 10000);

// ---------- Comptes : rapports de tous les profils Chrome ----------
// Le dossier choisi est gardé (IndexedDB) pour être relu tout seul.
const hdb = () => new Promise((res, rej) => { const r = indexedDB.open('ice-handles', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const hGet = async () => { const d = await hdb(); return new Promise(res => { const q = d.transaction('h').objectStore('h').get('rapports'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); };
const hSet = async v => { const d = await hdb(); return new Promise(res => { const t = d.transaction('h', 'readwrite'); t.objectStore('h').put(v, 'rapports'); t.oncomplete = res; }); };
const ilya = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const escH = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function lireRapports() {
  const out = new Map();
  const moi = await chrome.runtime.sendMessage({ type: 'rapportLive' }).catch(() => null);
  const h = await hGet();
  let etat = 'aucun';
  if (h) {
    etat = await h.queryPermission({ mode: 'read' });
    if (etat === 'granted') {
      for await (const [name, f] of h.entries()) {
        if (f.kind !== 'file' || !/\.json$/i.test(name)) continue;
        try { const r = JSON.parse(await (await f.getFile()).text()); if (r.ice === 'rapport' && r.compte) { const o = out.get(r.compte); if (!o || Date.parse(r.date) > Date.parse(o.date)) out.set(r.compte, r); } } catch {}
      }
    }
  }
  if (moi && !moi.error) out.set(moi.compte, { ...moi, moi: true }); // ce profil : données en direct
  return { list: [...out.values()].sort((a, b) => (b.moi ? 1 : 0) - (a.moi ? 1 : 0) || String(a.compte).localeCompare(String(b.compte))), etat, dossier: h?.name };
}
async function renderComptes() {
  const { list, etat, dossier } = await lireRapports();
  $('#btnAutoriser').hidden = !(etat === 'prompt');
  $('#btnDossier').textContent = dossier ? `Folder: ${dossier} (change)` : 'Choose the ICE-rapports folder';
  $('#cptMsg').textContent = etat === 'aucun' ? 'Choose the Downloads/ICE-rapports folder to see your other accounts.' : etat === 'prompt' ? 'Chrome asks you to allow reading the folder again.' : etat === 'denied' ? 'Access to the folder denied: choose it again.' : `Updated at ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  const sum = f => list.reduce((a, r) => a + (Number(f(r)) || 0), 0);
  $('#cptTot').innerHTML = [['Accounts', list.length], ['Sales 7 d', sum(r => r.vinted?.ventesSemaine)], ['Favourites 7 d', sum(r => r.vinted?.favorisSemaine)], ['Messages sent today', sum(r => r.messages?.envoyesJour)], ['Your turn to reply', sum(r => r.messages?.aToi)]]
    .map(([k, v]) => `<div class="kpi">${k}<b>${v}</b></div>`).join('');
  const K = { fav: '❤️', vente: '🛍️', avis: '⭐' };
  $('#cptList').innerHTML = list.map(r => {
    const t = Date.parse(r.date) || 0, vieux = !r.moi && Date.now() - t > 3 * 3600e3, a = r.annonces || {}, v = r.vinted || {}, m = r.messages || {};
    const c = (lbl, val, al) => `<div class="${al ? 'alerte' : ''}">${lbl}<b>${Number(val) || 0}</b></div>`;
    return `<div class="cpt"><h3>${escH(r.compte)}${r.moi ? ' <span class="muted">(this profile)</span>' : ''}</h3>
      <div class="muted ${vieux ? 'old' : ''}">${r.moi ? 'live' : 'rapport ' + ilya(t)}${vieux ? ' : Chrome or ICE closed on this profile?' : ''} · ICE v${escH(r.version)} · auto sending ${r.auto ? 'on' : 'off'}</div>
      <div class="grid">${c('Sales today', v.ventesJour)}${c('Sales 7 d', v.ventesSemaine)}${c('Favourites today', v.favorisJour)}${c('Favourites 7 d', v.favorisSemaine)}${c('Messages sent', m.envoyesJour)}${c('Your turn to reply', m.aToi, m.aToi)}${c('Online', a.enLigne)}${c('Ready', a.pretes)}${c('To relist', a.dorment, a.dorment)}</div>
      ${(r.evenements || []).length ? '<ul>' + r.evenements.slice(0, 5).map(e => `<li>${K[e.kind] || '•'} ${ilya(e.ts)} · ${escH(e.text)}</li>`).join('') + '</ul>' : ''}
      ${(r.journal || []).length ? `<p class="muted" style="font-size:12px">Last sent: ${r.journal.slice(0, 3).map(j => escH(j.t)).join(' · ')}</p>` : ''}</div>`;
  }).join('') || '<p class="muted">No report yet.</p>';
}
$('#btnDossier').onclick = async () => {
  try { const h = await window.showDirectoryPicker({ id: 'ice-rapports', mode: 'read', startIn: 'downloads' }); await hSet(h); renderComptes(); }
  catch (e) { if (e.name !== 'AbortError') $('#cptMsg').textContent = '✗ ' + e.message; }
};
$('#btnAutoriser').onclick = async () => { const h = await hGet(); if (h) await h.requestPermission({ mode: 'read' }); renderComptes(); };
$('#btnRafraichir').onclick = () => { chrome.runtime.sendMessage({ type: 'rapport' }).catch(() => {}); renderComptes(); };
setInterval(() => { if (!$('#tab-comptes').hidden) renderComptes(); }, 60000);

// ---------- Réglages ----------
async function fillSettings() {
  msgLog().catch(() => {});
  chrome.runtime.sendMessage({ type: 'geminiAutoEtat' }).then(r => { if (!r) return; $('#gemLog').textContent = `Gemini photos: ${r.file} in the queue${r.current ? ' · in progress: ' + r.current.label : ''} · ${r.count} done today${r.pauseJusqua > Date.now() ? ' · paused until ' + new Date(r.pauseJusqua).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''}\n` + r.log.slice().reverse().map(l => l.t).join('\n'); }).catch(() => {});
  chrome.runtime.sendMessage({ type: 'repostLog' }).then(r => { $('#repostLog').textContent = (r?.log || []).slice(-8).reverse().map(l => new Date(l.ts).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' ' + l.t).join('\n') + (r?.attente ? `\n${r.attente} old listing(s) to delete…` : ''); }).catch(() => {});
  settings = await getSettings();
  const form = $('#settings');
  { const srvM = modeIA(settings) === 'serveur' && !photosParGemini(settings); $$('#rgPhotos .ia-site').forEach(e => e.hidden = srvM); $$('#rgPhotos .ia-srv').forEach(e => e.hidden = !srvM); } // v7.3.1
  const gm = form.elements.geminiModel;
  if (settings.geminiModel && ![...gm.options].some(o => o.value === settings.geminiModel)) gm.add(new Option(settings.geminiModel, settings.geminiModel));
  for (const [k, v] of Object.entries(settings)) if (form.elements[k]) { if (form.elements[k].type === 'checkbox') form.elements[k].checked = !!v; else form.elements[k].value = v; }
  if (form.elements.iaCle) form.elements.iaCle.checked = settings.iaMode === 'cle';
  showProvider(); majEveil(); majIA(); majBareme(); hooks7.reglagesLus?.();
}
// v7.7 : le barème remplace la remise en % ; exemples calculés avec les réglages affichés
function majBareme() {
  const el = $('#settings').elements, on = el.favBareme.checked;
  $$('#rgFav .rg-bareme').forEach(e => e.hidden = !on); $$('#rgFav .rg-remise').forEach(e => e.hidden = on);
  const ex = $('#barExemple'); if (!ex || !on) return;
  const v = k => el[k].value;
  const b = { baisse: v('barBaisse'), baisseLong: v('barBaisseLong'), jours: v('barJours'), velours: v('barVelours'), veloursLong: v('barVeloursLong'), jean: v('barJean'), jeanLong: v('barJeanLong'), autres: globalThis.iceReglesTexte(v('barAutres')), pct: globalThis.icePctTexte?.(el.barPct?.value || '') || [] };
  const f = (titre, prix, long) => { const r = globalThis.iceBareme(prix, { titre, jours: long ? 999 : 0 }, b); return r.remise ? `${prix} € → ${r.remise} €` : `${prix} € → no offer`; };
  ex.textContent = `Jeans: ${f('Jean', 25)} (${f('Jean', 25, true).split('→ ')[1]} if long) · Corduroy trousers: ${f('Pantalon velours', 12)} (${f('Pantalon velours', 12, true).split('→ ')[1]}) · Jumper: ${f('Pull', 15)} (${f('Pull', 15, true).split('→ ')[1]})`;
}
$('#settings').addEventListener('input', e => { if (/^(favBareme|bar)/.test(e.target.name || '')) majBareme(); });
$('#settings').addEventListener('change', e => { if (/^(favBareme|bar)/.test(e.target.name || '')) majBareme(); });
// v7.3 : l'IA incluse dans ICE (aucune clé) ou la clé perso, au choix
let etatIA = null; // dernier état connu du service IA d'ICE (limites du jour)
async function majEtatIA({ frais = false } = {}) { if (modeIA(settings) !== 'serveur') return null; try { etatIA = await etatServeur(settings, { frais }); } catch {} majRestePhotos(); return etatIA; }
const limitePhotos = () => etatIA?.quotas ? `${etatIA.quotas.images.limiteJour} per day and ${etatIA.quotas.images.limiteMois} per month` : '';
// v7.3.1 : photos IA (portées, améliorées) qu'il reste aujourd'hui avec l'IA d'ICE, affichées près des boutons et ✨
function restePhotos() {
  if (photosParGemini(settings)) return null; // v8.9.8 : site de Gemini, pas de compteur
  const im = modeIA(settings) === 'serveur' && etatIA?.quotas?.images; if (!im) return null;
  if (!photosIADispo(etatIA)) return { n: 0, premium: true, jour: 0, mois: 0, limiteJour: 0, limiteMois: 0 }; // v7.3.3 : bientôt en version premium
  const jour = Math.max(0, im.limiteJour - im.jour), mois = Math.max(0, im.limiteMois - im.mois);
  return { n: Math.min(jour, mois), jour, mois, limiteJour: im.limiteJour, limiteMois: im.limiteMois };
}
function texteRestePhotos() {
  const r = restePhotos(); if (!r) return '';
  if (r.premium) return 'AI photos: coming soon, in the premium version';
  if (r.n) return `${r.n} AI photo${r.n > 1 ? 's' : ''} left today`;
  return r.mois ? `Today's ${r.limiteJour} AI photos are used up · it starts again at midnight` : `This month's ${r.limiteMois} AI photos are used up · it starts again on the 1st`;
}
function majRestePhotos() { const t = texteRestePhotos(); document.querySelectorAll('[data-reste-photos]').forEach(e => { e.textContent = e.dataset.resteCourt != null ? t.replace(/^📸 /, '') : t; e.hidden = !t; }); }
chrome.storage.onChanged.addListener((ch, zone) => { const d = zone === 'local' && ch.iceServeurEtat?.newValue?.data; if (d && modeIA(settings) === 'serveur') { etatIA = d; majRestePhotos(); } });
function majIA(etat) {
  if (etat) etatIA = etat;
  const el = $('#settings').elements, srv = !!urlServeur(settings);
  $('#iaInclus').hidden = !srv; $('#iaClePerso').hidden = srv && !el.iaCle.checked;
  if (el.iaCle) el.iaCle.closest('label').hidden = !srv;
  const m = modeIA({ ...settings, iaMode: el.iaCle?.checked ? 'cle' : 'auto', geminiKey: el.geminiKey.value, provider: el.provider.value, apiKey: el.apiKey.value });
  $('#iaEtat').textContent = m === 'serveur' ? '✓ Included in ICE: nothing to paste, nothing to pay.' : m === 'cle' ? '✓ ICE uses your own Gemini key.' : m === 'claude' ? '✓ ICE uses your Claude key.' : '';
  if (etat?.quotas) {
    const q = etat.quotas;
    $('#iaQuota').textContent = etat.credit === 'epuise' ? '⏸️ Service paused for now (it restarts on its own).'
      : `Today: ${Math.min(100, Math.round(q.unites.utilise / Math.max(1, q.unites.limite) * 100))}% of the daily limit used · photos retouched: ${photosParGemini(settings) ? 'free, with Gemini and your Google account.' : photosIADispo(etat) ? `${q.images.jour} / ${q.images.limiteJour} today, ${q.images.mois} / ${q.images.limiteMois} this month.` : 'coming soon, in the premium version.'}`;
  }
}
$('#settings').elements.iaCle?.addEventListener('change', () => majIA());
$('#btnIaVerif')?.addEventListener('click', e => busy(e.target, async () => {
  const out = $('#iaQuota'); out.textContent = 'Checking…';
  try { const etat = await verifierServeur(settings); majIA(etat); if (etat.credit !== 'epuise') $('#iaEtat').textContent = '✓ ICE\'s AI is ready.'; }
  catch (err) { out.textContent = '✗ ' + err.message; }
}));
// v7.1 : état du « Mac éveillé » (branché / sur batterie)
async function majEveil() {
  const r = await chrome.runtime.sendMessage({ type: 'eveil' }).catch(() => null); const el = $('#eveilEtat'); if (!el || !r) return;
  const e = r.eveil || {}, b = r.batterie?.branche;
  el.textContent = !settings.garderEveille ? '' : e.actif ? (b === true ? '· right now: plugged in, computer kept awake ✓' : '· computer kept awake ✓') : b === false ? '· right now: on battery, it may go to sleep' : '';
}
function showProvider() {
  const v = $('#settings').elements.provider.value;
  $$('[data-prov]').forEach(d => d.hidden = d.dataset.prov !== v);
}
$('#settings').elements.provider.onchange = showProvider;
$('#btnModels').onclick = e => busy(e.target, async () => {
  const form = $('#settings'), key = form.elements.geminiKey.value.trim();
  if (!key) { $('#testRes').textContent = 'Paste your Gemini key first.'; return; }
  $('#testRes').textContent = 'Loading…';
  try {
    const models = await listGeminiModels(key);
    const sel = form.elements.geminiModel, cur = sel.value;
    sel.innerHTML = '<option value="gemini-flash-latest">Gemini Flash (latest version)</option>' + models.map(m => `<option value="${m.id}">${m.label} (${m.id})</option>`).join('');
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'gemini-flash-latest';
    $('#testRes').textContent = models.length + ' models found. Tip: keep a “Flash” model (free).';
  } catch (err) { $('#testRes').textContent = '✗ ' + err.message; }
});
// v7.6 : les réglages s'enregistrent tout seuls dès qu'un choix change (plus de bouton « Enregistrer »)
let rechargerApres = false;
async function enregistrerReglages() {
  const f = $('#settings'), el = f.elements;
  const { iaCle, ...fd } = Object.fromEntries(new FormData(f));
  for (const k of ['lotCout', 'lotNbArticles', 'objectif', 'multiplicateur', 'maxParJour', 'delaiMin', 'delaiMax']) fd[k] = Number(fd[k]) || 0;
  fd.modeTest = el.modeTest.checked; for (const k of ['nuance', 'rangerPhotos', 'photoMesures', 'montrerSku', 'enfantAdulte']) fd[k] = el[k].checked;
  fd.iaMode = el.iaCle?.checked ? 'cle' : 'auto';
  fd.repostIA = el.repostIA.checked; fd.repostAuto = el.repostAuto.checked; fd.autoChaine = el.autoChaine.checked; fd.autoGemini = el.autoGemini.checked; fd.repostDefroisse = el.repostDefroisse.checked; fd.porteeRemplace = el.porteeRemplace.checked; fd.geminiMaxJour = Number(fd.geminiMaxJour) || 30; fd.repostMaxJour = Number(fd.repostMaxJour) || 5; fd.repostJours = Number(fd.repostJours) || 14; fd.repostBaisse = Number(fd.repostBaisse) || 0;
  for (const k of ['envoiAuto', 'autoFavoris', 'autoPostVente', 'autoAvis', 'autoReponses', 'autoAccepter']) fd[k] = el[k].checked;
  for (const k of ['msgDelaiMin', 'msgDelaiMax', 'msgMaxJour', 'autoDebut', 'autoFin']) fd[k] = Number(fd[k]) || 0;
  if (fd.msgDelaiMin < 1) fd.msgDelaiMin = 1; if (fd.msgDelaiMax < fd.msgDelaiMin) fd.msgDelaiMax = fd.msgDelaiMin;
  fd.sauvegardeAuto = el.sauvegardeAuto.checked;
  fd.favActif = el.favActif.checked; fd.postVenteActif = el.postVenteActif.checked;
  // v7.1 : remise en % (1 à 50) ou en € (0,5 à 100), offre Vinted, message « lot », Mac éveillé
  fd.favRemise = fd.favUnite === 'eur' ? Math.min(100, Math.max(0.5, Number(String(fd.favRemise).replace(',', '.')) || 2)) : Math.min(50, Math.max(1, Number(String(fd.favRemise).replace(',', '.')) || 9));
  for (const k of ['favOffre', 'favLot', 'garderEveille', 'favBareme']) fd[k] = el[k].checked;
  // v7.7 : barème (euros, jours, minimums par type d'article)
  const nb = (k, d, max = 1000, min = 0) => { const v = Number(String(fd[k] ?? '').replace(',', '.')); fd[k] = Number.isFinite(v) && String(fd[k] ?? '').trim() !== '' ? Math.min(max, Math.max(min, v)) : d; };
  nb('barBaisse', 5, 100); nb('barBaisseLong', 2, 100); nb('barJours', 14, 365, 1); nb('barVelours', 10); nb('barVeloursLong', 8); nb('barJean', 20); nb('barJeanLong', 18);
  fd.favRemiseLot = Math.min(50, Math.max(1, Number(fd.favRemiseLot) || 15)); fd.favLotAttente = Math.min(30, Math.max(0, Number(fd.favLotAttente) || 0));
  lireMessages(fd, el);
  if (fd.delaiMin < 1) fd.delaiMin = 1; if (fd.delaiMax < fd.delaiMin) fd.delaiMax = fd.delaiMin;
  settings = await saveSettings(fd);
  chrome.runtime.sendMessage({ type: 'eveil' }).then(majEveil).catch(() => {});
  $('#compteLbl').textContent = settings.compte || '';
  appliquerTheme(settings.theme);
  const sv = $('#saved'); sv.textContent = '✓ Saved'; sv.classList.add('on'); clearTimeout(sv._t); sv._t = setTimeout(() => sv.classList.remove('on'), 1800);
  // l'écran des lots est caché pendant les réglages : on le rafraîchit en sortant (une seule fois)
  if ($('#tab-reglages').hidden) load(); else rechargerApres = true;
}
let tSauve = null;
const sauverBientot = ms => { clearTimeout(tSauve); tSauve = setTimeout(() => { tSauve = null; enregistrerReglages().catch(err => status('✗ Settings: ' + err.message, true)); }, ms); };
$('#settings').addEventListener('change', e => { if (e.target.name && e.target.type !== 'file') sauverBientot(250); });
$('#settings').addEventListener('input', e => { const t = e.target; if (t.name && t.type !== 'checkbox' && t.type !== 'file' && t.tagName !== 'SELECT') sauverBientot(1200); });
$('#settings').onsubmit = e => { e.preventDefault(); sauverBientot(0); };
addEventListener('pagehide', () => { if (tSauve) { clearTimeout(tSauve); tSauve = null; enregistrerReglages().catch(() => {}); } });
$$('nav button').forEach(b => b.addEventListener('click', () => { if (rechargerApres && b.dataset.tab !== 'reglages') { rechargerApres = false; load(); } }));
$('#btnTest').onclick = e => busy(e.target, async () => {
  const el = $('#settings').elements, out = $('#testRes');
  out.style.whiteSpace = 'pre-line';
  const cfg = { ...settings, provider: el.provider.value, geminiKey: el.geminiKey.value.trim(), geminiModel: el.geminiModel.value, apiKey: el.apiKey.value.trim(), model: el.model.value, effort: 'low' };
  try {
    if (cfg.provider === 'claude') {
      out.textContent = 'Testing…';
      await testKey(cfg); out.textContent = 'Claude key OK ✓';
    } else {
      if (!cfg.geminiKey) { out.textContent = 'Paste your Gemini key first.'; return; }
      const { model, models, fallbacks } = await testGemini(cfg, t => out.textContent = t);
      const sel = el.geminiModel;
      sel.innerHTML = '<option value="gemini-flash-latest">Gemini Flash (latest version)</option>' + models.map(m => `<option value="${m.id}">${m.label} (${m.id})</option>`).join('');
      sel.value = model;
      settings = await saveSettings({ provider: 'gemini', geminiKey: cfg.geminiKey, geminiModel: model, geminiFallbacks: fallbacks });
      out.textContent = `Key OK ✓ Model chosen: ${model} (saved).\nBackup models if overloaded: ${fallbacks.join(', ') || 'aucun'}.`;
    }
  } catch (err) { out.textContent = '✗ ' + err.message; }
});
const blobToUrl = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const urlToBlob = u => fetch(u).then(r => r.blob());
$('#btnSave').onclick = e => busy(e.target, async () => {
  const its = await db.all('items'), phs = await db.all('photos'), s = await getSettings();
  const { geminiKey, apiKey, ...reglages } = s;
  const photosOut = [];
  for (const p of phs) photosOut.push({ ...p, blob: await blobToUrl(p.blob), thumb: p.thumb ? await blobToUrl(p.thumb) : null });
  const data = { ice: 1, version: chrome.runtime.getManifest().version, date: new Date().toISOString(), reglages, items: its, photos: photosOut };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `ice-sauvegarde-${(s.compte || 'compte').replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  $('#saveMsg').textContent = `✓ Backup downloaded: ${its.length} listing(s), ${phs.length} photo(s).`;
});
$('#fileRestore').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (!d.ice || !Array.isArray(d.items)) throw new Error('this file is not an ICE backup');
    if (!confirm(`Restore ${d.items.length} listing(s) and ${(d.photos || []).length} photo(s) from ${new Date(d.date).toLocaleDateString('en-GB')}? Existing listings with the same identifier will be replaced, the others are kept.`)) return;
    for (const p of d.photos || []) await db.put('photos', { ...p, blob: await urlToBlob(p.blob), thumb: p.thumb ? await urlToBlob(p.thumb) : await resize(await urlToBlob(p.blob), 256, 0.75) });
    for (const it of d.items) await db.put('items', it);
    if (d.reglages) { const { geminiKey, apiKey, ...r } = d.reglages; settings = await saveSettings(r); }
    $('#saveMsg').textContent = '✓ Backup restored.'; await fillSettings(); load();
  } catch (err) { $('#saveMsg').textContent = '✗ ' + err.message; }
};
$('#btnWipe').onclick = async () => {
  if (!confirm('Erase all photos and items from ICE? (Your Vinted listings are not affected.)')) return;
  await db.clear('photos'); await db.clear('items'); urls.clear(); load();
};

$('#ver').textContent = chrome.runtime.getManifest().version;
getSettings().then(async s => { if (window.iceSite?.ext && !localStorage.getItem('ice-sombre-une-fois')) { localStorage.setItem('ice-sombre-une-fois', '1'); if (s.theme === 'clair') { settings = s = await saveSettings({ theme: 'sombre' }); const sel = $('#settings')?.elements?.theme; if (sel) sel.value = 'sombre'; } } $('#compteLbl').textContent = s.compte || ''; document.title = 'ICE' + (s.compte ? ' · ' + s.compte : ''); appliquerTheme(s.theme); });
// v7.2 : thème sombre (par défaut) ou clair, gardé aussi dans localStorage pour l'appliquer avant l'affichage (theme.js)
function appliquerTheme(t) {
  const clair = t === 'clair';
  if (clair) document.documentElement.dataset.theme = 'clair'; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('ice-theme', clair ? 'clair' : 'sombre'); } catch {}
  const b = $('#themeBtn'); if (b) { b.textContent = clair ? '🌙' : '☀️'; b.title = clair ? 'Switch to dark mode' : 'Switch to light mode'; b.setAttribute('aria-label', b.title); }
}
// v7.2 : bouton clair / sombre en un clic dans la barre du haut (même réglage que Réglages › Apparence)
async function basculerTheme() {
  const t = document.documentElement.dataset.theme === 'clair' ? 'sombre' : 'clair';
  appliquerTheme(t);
  settings = await saveSettings({ theme: t });
  const sel = $('#settings')?.elements?.theme; if (sel) sel.value = t;
}
$('#themeBtn')?.addEventListener('click', basculerTheme);
$('#themeBtn')?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); basculerTheme(); } });
await fillSettings();
await load();
majEtatIA().then(e => e && majIA(e)).catch(() => {});
if (!iaPrete(settings)) status('Welcome! Start by pasting your (free) Gemini key in the Settings tab.');

// ---------- Licence (bêta) ----------
async function licence(force = false) {
  const r = await chrome.runtime.sendMessage({ type: 'licenceEtat', force }).catch(() => null);
  if (!r || !r.active) { $('#licenceLock').hidden = true; return; }
  $('#licBloc').hidden = false;
  $('#licEtat').textContent = r.mode === 'beta' ? `Free beta${r.nom ? ' · ' + r.nom : ''} · ${r.ok ? 'active until ' + new Date(r.expire).toLocaleDateString('en-GB') : 'ended: a key is needed'}` : r.cle ? `Key …${r.cle.slice(-6)}${r.nom ? ' · ' + r.nom : ''} · ${r.ok ? 'valide ✓' : 'NOT valid: ' + (r.erreur || r.statut)}${r.expire ? ' · expires on ' + new Date(r.expire).toLocaleDateString('en-GB') : ''} · checked ${new Date(r.checkedAt).toLocaleString('fr-FR')}` : 'No key.';
  if (r.achat) $('#licAide').innerHTML = `No key? <a href="${r.achat}" target="_blank">Get my key</a>, or ask for it on the ICE Discord.`;
  $('#licBeta').hidden = true;
  if (r.betaFin) $('#licBetaFin').textContent = `until ${new Date(r.betaFin + 'T12:00').toLocaleDateString('en-GB')}`;
  $('#licenceLock').hidden = !!r.ok;
  if (!r.ok && (r.cle || r.mode === 'beta')) $('#licMsg').textContent = '⚠️ ' + (r.erreur || 'invalid key');
}
$('#licActiver').onclick = async () => {
  $('#licMsg').textContent = 'Checking…';
  const r = await chrome.runtime.sendMessage({ type: 'licenceActiver', cle: $('#licCle').value });
  if (r?.error) { $('#licMsg').textContent = '✗ ' + r.error; return; }
  $('#licMsg').textContent = '✓ ICE is activated'; licence();
};
$('#licBetaBtn').onclick = async () => {
  const r = await chrome.runtime.sendMessage({ type: 'licenceBeta', pseudo: $('#licPseudo').value });
  if (r?.error) { $('#licBetaMsg').textContent = '✗ ' + r.error; return; }
  $('#licBetaMsg').textContent = '✓ ICE is activated'; licence();
};
$('#licVerif').onclick = () => licence(true);
$('#licRetirer').onclick = async () => { if (!confirm('Remove the key from this browser? ICE will be locked until you enter a key again.')) return; await chrome.runtime.sendMessage({ type: 'licenceRetirer' }); licence(); };
licence();
setInterval(() => licence(), 30 * 60000);


// ================= v6.0 : parcours « lot » (questions, tableau, À trancher, Dis-le à ICE) =================
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const prixOf = i => Number(i.fields.prix_conseille) || 0;

// --- Questions du lot ---
function lotQ() { return settings.lotQ || {}; }
async function lotQSave(patch) { settings = await saveSettings({ lotQ: { ...lotQ(), ...patch } }); await hooks7.lotQChange?.(); lotQRender(); }
function lotQRender() {
  const l = lotQ();
  $$('#lotQ .chips[data-q]').forEach(c => { const q = c.dataset.q; c.querySelectorAll('button').forEach(b => {
    const v = b.dataset.v; b.classList.toggle('on', q === 'genres' ? (l.genres || []).includes(v) : q === 'uneCategorie' || q === 'mesures' ? (l[q] === undefined ? (q === 'mesures') === !!v : String(!!l[q]) === String(!!v)) : (l[q] ?? (['metre', 'redresser', 'sku'].includes(q) ? '' : undefined)) === v); }); });
  $('#lotEnfant').hidden = !(l.genres || []).includes('enfant');
  const pct = Number(l.prixPct) || 0; $('#lotPrix').value = pct;
  $('#lotPrixTxt').textContent = pct ? `usual price ${pct > 0 ? '+' : ''}${pct}%` : 'usual price';
  if (document.activeElement !== $('#lotPrompt')) $('#lotPrompt').value = l.promptPortee === 'tous' ? (settings.promptTous || '') : (l.prompt || '');
  $$('#lotPromptPortee button').forEach(b => b.classList.toggle('on', (l.promptPortee || 'lot') === b.dataset.v));
  const r = [(l.genres || []).join(' · '), pct ? `price ${pct > 0 ? '+' : ''}${pct}%` : '', l.enfant ? 'enfant : ' + l.enfant : ''].filter(Boolean).join(' · ');
  $('#lotQResume').textContent = r || 'answer before “Write”: the AI uses it for the whole batch';
}
$$('#lotQ .chips[data-q]').forEach(c => c.onclick = e => { const b = e.target.closest('button'); if (!b) return; const q = c.dataset.q, v = b.dataset.v, l = lotQ();
  if (q === 'genres') { const g = new Set(l.genres || []); g.has(v) ? g.delete(v) : g.add(v); lotQSave({ genres: [...g] }); }
  else if (q === 'uneCategorie' || q === 'mesures') lotQSave({ [q]: !!v });
  else lotQSave({ [q]: l[q] === v ? '' : v }); });
$('#lotPrix').oninput = e => lotQSave({ prixPct: Number(e.target.value) });
$('#lotPrompt').onchange = async e => { if ((lotQ().promptPortee || 'lot') === 'tous') { settings = await saveSettings({ promptTous: e.target.value }); } else await lotQSave({ prompt: e.target.value }); };
$('#lotPromptPortee').onclick = e => { const b = e.target.closest('button'); if (b) lotQSave({ promptPortee: b.dataset.v }); };

// --- Vue cartes / tableau ---
$('#vue').onclick = async e => { const b = e.target.closest('button'); if (!b) return; settings = await saveSettings({ vue: b.dataset.v }); render(); };
// v7.8 : questions() et aTrancher() viennent de lib/questions.js (partagées avec l'arrière-plan)
function renderVue() {
  if (hooks7.renderVue) return hooks7.renderVue();
  const tab = settings.vue === 'tableau';
  $$('#vue button').forEach(b => b.classList.toggle('on', b.dataset.v === (tab ? 'tableau' : 'cartes')));
  $('#items').hidden = tab; $('#dropNew').hidden = tab; $('#tableau').hidden = !tab;
  const actifs = items.filter(i => (i.status === 'brouillon' || i.status === 'prete') && i.fields.titre);
  const nT = actifs.filter(aTrancher).length;
  $('#trancherBadge').innerHTML = nT ? `<span class="q">⚠️ ${nT} listing(s) to decide</span>` : actifs.length ? '<span class="muted">✓ nothing to decide</span>' : '';
  $('#disle').hidden = !actifs.length;
  disleGroupes(actifs);
  if (tab) renderTableau(filterItems().filter(i => i.fields.titre || i.photoIds.length));
}
function renderTableau(list) {
  const t = list.filter(aTrancher), p = list.filter(i => !aTrancher(i));
  const tot = l => l.reduce((a, i) => a + prixOf(i), 0).toFixed(2).replace('.', ',');
  const ligne = i => {
    const f = i.fields, ph = photosOf(i)[0], q = aTrancher(i) ? questions(i) : [];
    return `<tr data-id="${esc(i.id)}"><td>${ph ? `<img data-src="${esc(ph.id)}">` : ''}</td>
      <td><input data-k="titre" value="${esc(f.titre || i.apercu || '')}" style="width:100%;min-width:200px"><div class="muted" style="font-size:11px">${esc(f.marque || 'marque ?')}${f.modele ? ' · ' + esc(f.modele) : ''} · ${esc(i.status === 'prete' ? 'ready' : 'brouillon')}</div>
        ${q.length ? `<div class="q">❓ ${q.map(esc).join(' · ')}</div>` : ''}${f.defauts ? `<div class="def">⚠️ ${esc(f.defauts)}</div>` : ''}</td>
      <td><input data-k="prix_conseille" type="number" step="0.1" value="${esc(f.prix_conseille || '')}" style="width:70px"> €</td>
      <td><input data-k="taille_fr" value="${esc(f.taille_fr || '')}" placeholder="${esc(f.taille || '?')}" style="width:70px"></td>
      <td style="font-size:12px;max-width:170px">${esc((f.categorie || '').split('>').slice(-2).join(' › ') || '—')}</td>
      <td><select data-k="etat"><option value=""></option>${ETATS.map(e => `<option ${f.etat === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></td>
      <td><div class="desc">${esc(f.description || '')}</div></td>
      <td>${q.length ? '<button class="btn" data-ok>✓ All good</button>' : i.status === 'brouillon' && f.titre ? '<button class="btn" data-ok>Approve</button>' : ''}</td></tr>`;
  };
  const head = '<tr><th></th><th>Title</th><th>Price</th><th>Size</th><th>Category</th><th>Condition</th><th>Description</th><th></th></tr>';
  $('#tableau').innerHTML = `<table>${head}${t.length ? `<tr class="sec"><td colspan="8">⚠️ To decide · ${t.length}</td></tr>${t.map(ligne).join('')}` : ''}
    <tr class="sec"><td colspan="8">✓ Ready or almost · ${p.length} · total value ${tot(p)} €</td></tr>${p.map(ligne).join('')}</table>`;
  $$('#tableau img[data-src]').forEach(img => { const ph = photoParId(img.dataset.src); if (ph) img.src = URL.createObjectURL(ph.blob); });
  $$('#tableau tr[data-id]').forEach(tr => {
    const it = items.find(x => x.id === tr.dataset.id);
    tr.querySelectorAll('[data-k]').forEach(inp => inp.onchange = async () => {
      const k = inp.dataset.k; it.fields[k] = k === 'prix_conseille' ? Number(inp.value) || 0 : inp.value; await db.put('items', it); renderVue(); });
    const ok = tr.querySelector('[data-ok]');
    if (ok) ok.onclick = async () => {
      const f = it.fields; if (!f.titre || !f.prix_conseille) return status('You need at least a title and a price.', true);
      it.tranche = true; it.status = 'prete'; await db.put('items', it); render(); };
    tr.querySelector('img')?.addEventListener('click', () => { settings.vue = 'cartes'; saveSettings({ vue: 'cartes' }); render(); setTimeout(() => document.querySelector(`[data-item="${it.id}"]`)?.scrollIntoView({ block: 'center' }), 100); });
  });
}

// --- Dis-le à ICE ---
let disleSel = 'tout';
function groupeDe(i) { const c = (i.fields.categorie || '').split('>').map(s => s.trim()); return c.length > 1 ? `${c.length >= 4 ? c.at(-2) : c.at(-1)} ${(c[0] || '').toLowerCase().replace(/s$/, '')}` : 'Others'; }
function disleGroupes(actifs) {
  const g = {}; actifs.forEach(i => { const k = groupeDe(i); g[k] = (g[k] || 0) + 1; });
  const btn = (v, l, n) => `<button type="button" data-v="${esc(v)}" class="${disleSel === v ? 'on' : ''}">${esc(l)} ${n}</button>`;
  $('#disleGroupes').innerHTML = btn('tout', 'All', actifs.length) + Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, n]) => btn(k, k, n)).join('');
  const r = settings.regles || [];
  $('#disleRegles').innerHTML = r.length ? `Rules kept for your next batches: ${r.map((x, k) => `<span>« ${esc(x)} » <a href="#" data-del="${k}">retirer</a></span>`).join(' · ')}` : '';
  $$('#disleRegles [data-del]').forEach(a => a.onclick = async e => { e.preventDefault(); const rr = [...(settings.regles || [])]; rr.splice(Number(a.dataset.del), 1); settings = await saveSettings({ regles: rr }); disleMaj(); });
}
const disleActifs = () => items.filter(i => (i.status === 'brouillon' || i.status === 'prete') && i.fields.titre && dansLot(i));
const disleMaj = () => disleGroupes(disleActifs());
$('#disleGroupes').onclick = e => { const b = e.target.closest('button'); if (!b) return; disleSel = b.dataset.v; disleMaj(); };
$('#disleTxt').onkeydown = e => { if (e.key === 'Enter') $('#disleGo').click(); };
const NOMS = { prix_conseille: 'prix', prix_plancher: 'plancher', etat: 'condition', marque: 'marque', categorie: 'category', titre: 'titre', description: 'description', taille_fr: 'taille', couleurs: 'couleurs', matiere: 'material' };
$('#disleGo').onclick = e => busy(e.target, async () => {
  const consigne = $('#disleTxt').value.trim(); if (!consigne) return status('Write what you want to change.', true);
  const cible = disleActifs().filter(i => disleSel === 'tout' || groupeDe(i) === disleSel);
  if (!cible.length) return status('No listing in this group.', true);
  $('#disleRes').innerHTML = '<p class="muted">ICE is thinking…</p>';
  const { data } = await ordreEnMasse(settings, cible, consigne, t => status(t));
  const ch = (data.changes || []).map(c => ({ ...c, it: cible.find(i => i.id === c.id) })).filter(c => c.it && NOMS[c.champ]);
  if (!ch.length) { $('#disleRes').innerHTML = `<p class="muted">${esc(data.resume || 'Nothing to change.')}</p>`; return; }
  $('#disleRes').innerHTML = `<p><b>${esc(data.resume)}</b></p><div class="prev">${ch.map((c, k) => `<label><input type="checkbox" checked data-k="${k}"> ${esc((c.it.fields.titre || '').slice(0, 60))} · ${NOMS[c.champ]} : <s>${esc(String(c.it.fields[c.champ] ?? '').slice(0, 40))}</s> → <b>${esc(String(c.valeur).slice(0, 60))}</b></label>`).join('')}</div>
    ${data.regle ? `<label style="font-size:13px"><input type="checkbox" id="disleRetenir" checked> Keep for my next batches: “${esc(data.regle)}”</label>` : ''}
    <p><button class="btn primary" id="disleOk">Apply</button> <button class="btn" id="disleNon">Cancel</button></p>`;
  $('#disleNon').onclick = () => { $('#disleRes').innerHTML = ''; };
  hooks7.disleApercu?.(ch.map(c => c.it));
  $('#disleOk').onclick = async () => {
    let n = 0;
    for (const inp of $$('#disleRes .prev input:checked')) { const c = ch[Number(inp.dataset.k)], f = c.it.fields;
      f[c.champ] = /^prix/.test(c.champ) ? Math.max(1, Math.round(parseFloat(String(c.valeur).replace(',', '.')) * 10) / 10 || f[c.champ]) : String(c.valeur);
      if (c.champ === 'prix_plancher') { c.it.plancherMain = Date.now(); c.it.plancherMainAt = Date.now(); } // v8.3.4 : minimum choisi par la personne
      if (f.prix_plancher && f.prix_conseille && f.prix_plancher > f.prix_conseille) f.prix_plancher = f.prix_conseille;
      await db.put('items', c.it); n++; }
    if (data.regle && $('#disleRetenir')?.checked) settings = await saveSettings({ regles: [...new Set([...(settings.regles || []), data.regle])] });
    const retenu = data.regle && $('#disleRetenir')?.checked;
    $('#disleRes').innerHTML = `<p>✅ Done: ${n} change(s).${retenu ? ' Rule kept for your next batches.' : ''}</p>`; $('#disleTxt').value = '';
    hooks7.disleFait?.(consigne, `✅ Done: ${n} change${n > 1 ? 's' : ''}${retenu ? ' · rule kept for your next batches' : ''}.`);
    render();
  };
});
// --- Brouillon Vinted ou en ligne ---
function publierEnRender() { $$('#publierEn button').forEach(b => b.classList.toggle('on', (settings.publierEn || 'ligne') === b.dataset.v)); }
$('#publierEn').onclick = async e => { const b = e.target.closest('button'); if (!b) return; settings = await saveSettings({ publierEn: b.dataset.v }); publierEnRender();
  status(b.dataset.v === 'brouillon' ? 'The listings will arrive as drafts in your Vinted wardrobe: you read them over and put them online yourself.' : 'The listings will go online directly.'); };
publierEnRender();
vueReady = true; lotQRender(); renderVue();

// ================= v7.0 : écrans du parcours « lot » (Mes lots, tableau, fiche, Trancher, publication, templates…) =================
const ctx7 = {
  disleGroupes, groupeDe, disleMaj, disleActifs,
  get settings() { return settings; }, set settings(v) { settings = v; },
  get items() { return items; }, set items(v) { items = v; },
  get photos() { return photos; }, set photos(v) { photos = v; },
  $, $$, db, uid, resize, render, load, status, busy, analyse, photosOf, thumbUrl, urls, newItem, importFiles, grouperTout, redigerTout,
  photoTool, ensurePorteeMention, vueOf, assurerVues, vueChip, vueDevinee, originauxDe, questions, aTrancher, prixOf, gemAuto, action, renderTableau, ETATS, IMAGE_PROMPTS, editImage,
  hooks: hooks7, dropZone, thumbEl, itemEl, saveSettings, getSettings, lotQRender, coutUnitaire, filterItems, esc, lotCur, lotDe, dansLot, photoDansLot,
  ordreEnMasse, reformuler, renderSuivi, modeIA, limitePhotos, majEtatIA, restePhotos, texteRestePhotos, majRestePhotos,
  photoParId, itemParId, duLot, photoDuLot, travailler, reprendre, pauseTravail, reprendreMaintenant, chaineGet, resteDe, renderBientot, avecVerrou,
  importerTelephone, telTour,
};
try { const { init7 } = await import('./v7/main.js'); await init7(ctx7); }
catch (e) { console.error(e); status('⚠️ Écrans v7 : ' + (e.message || e), true); }
// v7.2 : import coupé (Chrome fermé pendant l'import) et travail à reprendre
setTimeout(async () => {
  try {
    const { iceImport } = await chrome.storage.local.get('iceImport');
    const enCours = navigator.locks ? (await navigator.locks.query()).held?.some(l => l.name === 'ice-import') : false;
    if (iceImport && !enCours) { hooks7.importCoupe?.(iceImport); await chrome.storage.local.remove('iceImport'); }
  } catch (e) { console.warn(e); }
  reprendre().catch(e => console.warn(e));
  telTour(true).catch(e => console.warn(e)); // v7.5 : photos du téléphone arrivées pendant qu'ICE était fermé
  setInterval(() => telTour().catch(e => console.warn(e)), 4000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') telTour(true).catch(e => console.warn(e)); }); // on revient sur ICE : les photos arrivent tout de suite
}, 1500);
