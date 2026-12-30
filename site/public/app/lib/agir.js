// v9 : l'API qui agit, et l'IA de la personne (MCP). Une clé à part (icw_…, 90 jours) créée dans Réglages › API : sans elle, rien ne tourne.
// Un outil demande une action au serveur d'ICE ; l'ordre y attend, chiffré avec une clé tirée de icw_… ; ICE vient le chercher, le fait, rend le résultat.
// Où ICE tourne ne change rien (Mac ou serveur loué) : aucune action n'attend un clic, une notification ou une fenêtre devant.
// Un ordre est noté ici AVANT d'être fait : un redémarrage au milieu ne le refait jamais. Jamais de virement ni de prix minimum rendu.
import { db, uid } from './db.js';
import { urlServeur, enTetesServeur } from './serveur.js';
import { lireCle, serveurSait, sha, hasard, b64, enc } from './api-ice.js';
import { ordrePublier, manqueVinted } from './telecommande.js';
import { preparerPhoto } from './images.js';

const lire = async () => (await chrome.storage.local.get('iceAgir')).iceAgir || null; // { cle, ecr, cree, fin, err, dernier }
const garder = e => chrome.storage.local.set({ iceAgir: e });
const VALIDE = 3600e3, REP_MAX = 480000;
class Refus extends Error {}
const refus = m => { throw new Refus(m); };

// ---------- chiffrement (même calcul que le serveur, « sceller » / « desceller ») ----------
async function cleAes(cle) {
  const ikm = await crypto.subtle.importKey('raw', enc.encode(cle), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ICE-agir-v1'), info: enc.encode('ordres-v1') }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sceller(o, nom, cle) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(nom) }, await cleAes(cle), enc.encode(JSON.stringify(o)))), t = new Uint8Array(12 + ct.length);
  t.set(iv); t.set(ct, 12); return b64(t);
}
async function desceller(txt, nom, cle) {
  const s = atob(txt), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: enc.encode(nom) }, await cleAes(cle), b.subarray(12))));
}
async function appel(st, e, chemin, body = '', delai = 40000, arret) {
  const r = await fetch(`${urlServeur(st)}/v1/cle/agir/${chemin}`, { method: 'POST', cache: 'no-store', signal: arret ? AbortSignal.any([arret, AbortSignal.timeout(delai)]) : AbortSignal.timeout(delai), headers: { ...(await enTetesServeur()), 'x-cle': await sha('ice-agir|' + e.cle), 'x-cle-e': e.ecr, 'content-type': 'text/plain' }, body });
  if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return r.blob();
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error?.message || `le serveur d'ICE a répondu ${r.status}`), { sorte: j?.ice?.type || '', status: r.status });
  return j;
}

// ---------- la clé ----------
let suite = Promise.resolve();
const aSonTour = f => { const p = suite.then(f, f); suite = p.catch(() => {}); return p; };
const vue = (st, e, dispo) => ({ ok: true, dispo, cle: e?.cle || '', cree: e?.cree || 0, fin: e?.fin || 0, erreur: e?.fin && e.fin < Date.now() ? 'Cette clé est arrivée à sa fin. Crée-en une autre.' : e?.err || '', dernier: e?.dernier || 0, mcp: dispo ? urlServeur(st) + '/mcp' : '' });
export async function agirEtat(st) { const e = await lire(); return vue(st, e, !!e || await serveurSait(st, 7)); }
export const agirCreer = (st) => aSonTour(async () => { // remplace la clé d'avant s'il y en a une
  const l = await lireCle(); if (!l) return { ok: false, error: 'Crée d\'abord ta clé de lecture.' };
  if (!(await serveurSait(st, 7))) return { ok: false, error: 'Ce n\'est pas encore ouvert.' };
  const e = { cle: 'icw_' + hasard(), ecr: l.ecr, cree: Date.now(), err: '' };
  try { const r = await appel(st, e, 'creer?lecture=' + await sha('ice-api|' + l.cle), await sceller({ cle: l.cle }, 'lecture', e.cle)); e.fin = r.fin; } catch (x) { return { ok: false, error: x.message }; }
  await garder(e); agirAlarme(true); relancer(); return vue(st, e, true);
});
export const agirSupprimer = st => aSonTour(async () => {
  const e = await lire(); if (!e) return { ok: true };
  try { await appel(st, e, 'supprimer'); } catch (x) { return { ok: false, error: 'Le serveur d\'ICE ne répond pas : la clé marche encore. Réessaie.' }; }
  await chrome.storage.local.remove(['iceAgir', 'iceAgirFaits']); agirAlarme(false); relancer(); return { ok: true };
});
// La clé de lecture est supprimée : le serveur a déjà effacé celle qui agit avec elle
export const agirOublier = async () => { await chrome.storage.local.remove(['iceAgir', 'iceAgirFaits']); agirAlarme(false); relancer(); };
export function agirAlarme(on) { if (on) chrome.alarms.get('ice-agir').then(a => { if (!a) chrome.alarms.create('ice-agir', { delayInMinutes: 0.5, periodInMinutes: 0.5 }); }); else chrome.alarms.clear('ice-agir'); }
export const agirDemarrer = async () => { if (await lire()) agirAlarme(true); };

// ---------- les ordres ----------
let enCours = false, ecoute = null; // ecoute : l'attente en cours, coupée dès que la clé change
const relancer = () => ecoute?.abort();
export async function agirPasser(ctx) {
  if (enCours) return; enCours = true;
  try {
    const debut = Date.now();
    for (;;) {
      const e = await lire(), st = await ctx.getSettings(); if (!e || e.mort || !urlServeur(st)) return; if (e.fin && e.fin < Date.now()) return;
      let r; try { ecoute = new AbortController(); r = await appel(st, e, 'prendre?attendre=1', '', 40000, ecoute.signal); } catch (x) {
        if ((await lire())?.cle !== e.cle) continue; // clé changée pendant l'attente
        if (['inconnue', 'fin', 'cle'].includes(x.sorte)) await noter(e, { mort: true, err: x.sorte === 'fin' ? 'Cette clé est arrivée à sa fin. Crée-en une autre.' : 'Cette clé ne marche plus. Crée-en une autre.' }); return; // coupure : la prochaine alarme réessaie
      }
      if (r.ordre) await traiter(r.ordre, e, st, ctx); else if (!r.actif || Date.now() - debut > 5000) return;
      if (Date.now() - debut > 4 * 60000) return;
    }
  } finally { enCours = false; }
}
async function noter(e, x) { const a = await lire(); if (a?.cle === e.cle) await garder({ ...a, ...x }); } // la clé a pu changer pendant l'action
async function traiter(ordre, e, st, ctx) {
  const { iceAgirFaits: F = {} } = await chrome.storage.local.get('iceAgirFaits'), now = Date.now(); if (F[ordre.id]) return;
  for (const [k, t] of Object.entries(F)) if (now - t > 2 * 864e5) delete F[k];
  F[ordre.id] = now; await chrome.storage.local.set({ iceAgirFaits: F });
  let rep;
  try {
    const o = await desceller(ordre.data, 'ordre:' + ordre.id, e.cle);
    if (o.v !== 1 || o.id !== ordre.id || !Object.hasOwn(FAIRE, o.nom)) refus('ICE ne connaît pas cette action. Mets l\'extension à jour.');
    if (now - Number(ordre.cree) > VALIDE + 60000) refus('Demande trop ancienne. Rien n\'a été fait.');
    if (!(await ctx.licenceOk())) refus('ICE est bloqué : licence à vérifier.');
    const attente = new Promise((_, non) => setTimeout(() => non(new Refus('Vinted ne répond pas. Regarde si l\'action est faite avant de la redemander.')), 100000));
    rep = { ok: true, resultat: await Promise.race([FAIRE[o.nom](o.args || {}, { ...ctx, st, e }), attente]) };
  } catch (x) { rep = { ok: false, message: phrase(x instanceof Refus ? x.message : 'ICE n\'a pas pu le faire : ' + String(x?.message || x)) }; }
  if (JSON.stringify(rep).length > REP_MAX) rep = { ok: false, message: 'Réponse trop longue. Demande moins de lignes à la fois.' };
  const scelle = await sceller(rep, 'resultat:' + ordre.id, e.cle);
  for (let i = 0; i < 3; i++) { try { await appel(st, e, 'rendre?id=' + ordre.id, scelle); break; } catch (x) { if (x.status >= 400 && x.status < 500) break; await new Promise(r => setTimeout(r, 1500 * (i + 1))); } }
  await noter(e, { dernier: Date.now(), err: '' });
}
const phrase = t => { t = String(t || '').trim().slice(0, 300) || 'Ça n\'a pas marché.'; t = t[0].toUpperCase() + t.slice(1); return /[.!?…)]$/.test(t) ? t : t + '.'; };

// ---------- chaque action ----------
const cent = n => Math.round(Number(n) * 100) / 100, iso = t => Number(t) > 0 ? new Date(Number(t)).toISOString() : null;
const plat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const bon = (r, m) => { if (!r || r.ok === false || r.error) refus(r?.error || m || 'Vinted ne répond pas. Réessaie dans un instant.'); return r; };
const pages = (l, a) => { const par = a.par_page || 50, p = a.page || 1; return { donnees: l.slice((p - 1) * par, p * par), total: l.length, page: p, pages: Math.max(1, Math.ceil(l.length / par)) }; };
const fiche = async id => (await db.get('items', String(id)).catch(() => null)) || refus('Aucun article avec ce numéro dans ICE.');
async function modifiable(id, ctx) {
  const it = await fiche(id); if (it.status === 'vendue') refus('Cet article est déjà vendu.');
  if (it.status !== 'brouillon' && it.status !== 'prete') refus('Cette annonce est déjà en ligne. Utilise changer_prix ou completer_description.');
  if ((await ctx.getQueue()).current?.itemId === it.id) refus('ICE est en train de publier cette annonce.'); return it;
}
async function annonce(vid, ctx) { // l'annonce telle qu'elle est sur Vinted, et bien à ce compte
  const r = bon(await ctx.handle({ type: 'dressingLire' })), a = r.annonces.find(x => x.vintedId === String(vid)); return a || refus('Cette annonce n\'est pas dans ton dressing Vinted.');
}
const cible = (a, x = {}) => ({ vintedId: a.vintedId, itemId: a.iceId || null, titre: a.titre, prix: a.prix, url: a.url, plancher: 0, ...x });
const FAITE = 'ICE s\'en occupe dans la minute, avec ses délais habituels.';
const editer = async (a, params, ctx) => { bon(await ctx.handle({ type: 'dressTaches', kind: 'edit', annonces: [cible(a)], params: { prix: { mode: 'garder' }, ajout: '', remplacer: { de: '', par: '' }, ...params } })); return { vinted_id: a.vintedId, titre: a.titre, message: FAITE }; };
function champs(f, a) {
  for (const [k, c] of [['titre', 'titre'], ['description', 'description'], ['categorie', 'categorie'], ['marque', 'marque'], ['etat', 'etat'], ['couleurs', 'couleurs'], ['matiere', 'matiere'], ['colis', 'colis'], ['type', 'type'], ['prix', 'prix_conseille'], ['prix_minimum', 'prix_plancher']]) if (a[k] != null) f[c] = typeof a[k] === 'string' ? a[k].trim() : cent(a[k]);
  if (a.taille != null) f.taille = f.taille_fr = a.taille.trim(); if (a.colis != null) f.colisId = { Petit: 1, Moyen: 2, Grand: 3 }[a.colis];
  if (Number(f.prix_plancher) > 0 && Number(f.prix_conseille) > 0 && f.prix_plancher > f.prix_conseille) refus('Le prix minimum dépasse le prix de vente.');
}
const reste = it => { const m = manqueVinted(it); return { id: it.id, titre: it.fields?.titre || '', photos: it.photoIds?.length || 0, manque_pour_publier: m }; };
const nouveauLot = (nom, x = {}) => ({ id: uid(), nom, createdAt: Date.now(), q: { promptPortee: 'lot' }, cout: 0, nbArticles: 0, objectif: 0, skuNext: 1, ...x });
async function trouverLot(nom, ctx) {
  const st = await ctx.getSettings(), l = st.lots || [];
  if (nom) return (l.find(x => x.id === nom) || l.find(x => plat(x.nom).trim() === plat(nom).trim()) || refus('Aucun lot avec ce nom. La liste : lots.')).id;
  const c = l.find(x => x.id === st.lotCourant) || l.at(-1); if (c) return c.id;
  const n = nouveauLot('Mes annonces'); await ctx.saveSettings({ lots: [n] }); return n.id;
}
export const FAIRE = {
  async mon_dressing(a, ctx) {
    const r = bon(await ctx.handle({ type: 'dressingLire' })), mots = plat(a.q).split(/\s+/).filter(Boolean);
    const l = r.annonces.filter(x => mots.every(m => plat(x.titre + ' ' + x.marque).includes(m))).map(x => ({ vinted_id: x.vintedId, ice_id: x.iceId || null, titre: x.titre, marque: x.marque, taille: x.taille, etat: x.etat, prix: x.prix, vues: x.vues, favoris: x.favoris, brouillon: !!x.brouillon, reserve: !!x.reserve, publie_le: iso(x.publieLe), reserve_en_stock: x.stock?.total ? Math.max(0, x.stock.total - (x.stock.fait || 0)) : 0, lien: x.url, photo: x.photo }));
    return { compte: r.compte?.login || null, ...pages(l, a) };
  },
  async conversations(a, ctx) {
    const r = bon(await ctx.handle({ type: 'convListe', suite: a.suite || '' }));
    return { compte: r.compte?.login || null, donnees: (r.convs || []).map(c => ({ id: c.id, type: c.type, acheteur: c.user, titre: c.titre, vinted_id: c.vintedId || null, dernier_message: c.dernier, le: iso(c.ts), non_lu: c.nonLu, prix: c.prix || null, offre_en_attente: c.offre?.aMoi ? { id: c.offre.id, montant: c.offre.montant } : null })), suite: r.suite || null };
  },
  async conversation(a, ctx) {
    const r = bon(await ctx.handle({ type: 'convLire', id: a.conversation }));
    return { id: r.id, type: r.type, acheteur: r.acheteur, je_vends: r.side !== 'buyer', peut_repondre: r.peutRepondre !== false, prix_affiche: r.prixAffiche || null, articles: (r.articles || []).map(x => ({ vinted_id: x.vintedId, titre: x.titre, prix: x.prix })), offre_en_attente: r.offreEnAttente ? { id: r.offreEnAttente.id, montant: r.offreEnAttente.montant } : null,
      messages: (r.messages || []).slice(-100).map(m => ({ de: m.type === 'info' ? 'vinted' : m.moi ? 'moi' : 'acheteur', le: iso(m.ts), texte: m.texte || '', ...(m.images?.length ? { photos: m.images } : {}), ...(m.offre ? { offre: { id: m.offre.id, montant: m.offre.montant, etat: m.offre.etat } } : {}) })) };
  },
  async colis(a, ctx) { const r = bon(await ctx.handle({ type: 'bordereauxListe' })); return { donnees: (r.ventes || []).map(v => ({ transaction: v.tid, titre: v.titre, prix: v.prix, date: v.date, statut: v.statut, transporteur: v.transporteur, bordereau_pret: !!v.url, conversation: v.conv || null })) }; },
  async porte_monnaie(a, ctx) { const r = bon(await ctx.handle({ type: 'soldes' })); return { disponible: r.disponible, en_attente: r.attente, devise: r.devise }; },
  async etat(a, ctx) {
    const r = bon(await ctx.handle({ type: 'etatIce' })), d = await ctx.handle({ type: 'dressEtat' }), g = r.reglages || {};
    return { compte: r.compte?.login || null, version_ice: r.version, automatique: { messages_favoris: !!(g.envoiAuto && g.autoFavoris), reponses: !!g.autoReponses, offres: !!g.autoAccepter, republication: !!g.repostAuto }, messages: { envoyes_aujourd_hui: r.messages.aujourdhui, limite: r.messages.limite, en_attente: r.messages.file }, publication: { en_cours: !!d.publication?.running, restantes: d.publication?.restantes || 0, message: d.publication?.message || '' }, modifications_en_attente: d.file + (d.current ? 1 : 0), suppressions_en_attente: d.suppr };
  },
  async stock_auto(a, ctx) { const r = bon(await ctx.handle({ type: 'stockListe' })); return { donnees: r.items.map(i => ({ id: i.id, titre: i.titre, prix: i.prix, exemplaires: i.stock.total, deja_remis_en_ligne: i.stock.fait || 0, actif: !!i.stock.actif, statut: i.statut })) }; },
  async repondre(a, ctx) {
    const depuis = Date.now(); bon(await ctx.handle({ type: 'reponseEnvoyer', conv: a.conversation, texte: a.texte }));
    for (let i = 0; i < 45; i++) { // le vrai résultat : envoyé, ou pourquoi pas
      await new Promise(r => setTimeout(r, 1000)); const { msgQ } = await chrome.storage.local.get('msgQ'), x = msgQ?.manuelEtat?.[a.conversation];
      if (x && x.ts >= depuis && x.etat !== 'en file') return x.etat === 'envoyé' ? { conversation: a.conversation, envoye: true } : refus('Pas envoyé : ' + (x.raison || 'Vinted n\'a pas confirmé') + '. Regarde la conversation avant de recommencer');
    }
    return { conversation: a.conversation, envoye: false, message: 'Dans la file d\'ICE, ton message part après ceux en cours. Vérifie avec conversation avant de le renvoyer.' };
  },
  async repondre_offre(a, ctx) {
    const r = await ctx.handle({ type: 'offreRepondre', conv: a.conversation, action: a.action, offreId: a.offre, prix: a.prix });
    if (r?.sousMin) refus('C\'est sous ton prix minimum. ICE n\'a rien fait. Change le minimum, ou réponds sur Vinted.'); bon(r);
    return { conversation: a.conversation, action: a.action, montant: r.montant ?? null, confirme: !r.aVerifier };
  },
  async changer_prix(a, ctx) {
    const x = await annonce(a.vinted_id, ctx); if (x.plancherMain && a.prix < x.plancher) refus('C\'est sous le prix minimum que tu as écrit pour cette annonce. ICE n\'a rien fait.');
    if (cent(a.prix) === cent(x.prix)) return { vinted_id: x.vintedId, titre: x.titre, message: 'L\'annonce est déjà à ce prix.' };
    return { ...(await editer(x, { prix: { mode: 'fixe', valeur: cent(a.prix), min: 0, arrondi: false } }, ctx)), ancien_prix: x.prix, nouveau_prix: cent(a.prix) };
  },
  async completer_description(a, ctx) { return editer(await annonce(a.vinted_id, ctx), { ajout: a.texte.trim() }, ctx); },
  async prix_minimum(a, ctx) {
    const x = await annonce(a.vinted_id, ctx); if (a.prix > x.prix) refus('Le prix minimum dépasse le prix de l\'annonce.'); if (a.prix > 0 && a.prix < 1) refus('Le prix minimum est de 1 € au moins, ou 0 pour l\'enlever.');
    bon(await ctx.handle({ type: 'dressPlanchers', annonces: [{ vintedId: x.vintedId, itemId: x.iceId || null, titre: x.titre, plancher: a.prix || null }] })); return { vinted_id: x.vintedId, titre: x.titre, enregistre: true };
  },
  async republier(a, ctx) {
    const x = await annonce(a.vinted_id, ctx); if (x.reserve) refus('Cette annonce est réservée.'); if (a.prix && x.plancherMain && a.prix < x.plancher) refus('C\'est sous le prix minimum que tu as écrit pour cette annonce. ICE n\'a rien fait.');
    const p = { texte: 'non', prix: a.prix ? 'fixe' : 'garder', ...(a.prix ? { fixe: cent(a.prix) } : {}), espacement: 3, brouillon: false }, it = x.iceId ? await db.get('items', x.iceId).catch(() => null) : null;
    bon(await ctx.handle(it?.photoIds?.length ? { type: 'dressTaches', kind: 'republier', annonces: [cible(x)], params: p } : { type: 'dressTaches', kind: 'sauver', annonces: [cible(x)], params: { puis: 'republier', republier: p } }));
    return { vinted_id: x.vintedId, titre: x.titre, message: 'ICE la republie, puis retire l\'ancienne.' };
  },
  async supprimer_annonce(a, ctx) { const x = await annonce(a.vinted_id, ctx); if (x.reserve) refus('Cette annonce est réservée.'); bon(await ctx.handle({ type: 'dressTaches', kind: 'supprimer', annonces: [cible(x)] })); return { vinted_id: x.vintedId, titre: x.titre, message: FAITE }; },
  async creer_annonce(a, ctx) {
    const it = { id: uid(), createdAt: Date.now(), photoIds: [], status: 'brouillon', apercu: '', fields: { etat: '' }, prixVente: null, lotId: await trouverLot(a.lot, ctx) };
    champs(it.fields, a); if (a.prix_achat != null) it.coutAchat = cent(a.prix_achat); await db.put('items', it); ctx.refreshApp(); return reste(it);
  },
  async modifier_annonce(a, ctx) { const it = await modifiable(a.id, ctx); it.fields = { ...(it.fields || {}) }; champs(it.fields, a); if (a.prix_achat != null) it.coutAchat = cent(a.prix_achat); await db.put('items', it); ctx.refreshApp(); return reste(it); },
  async ajouter_photo(a, ctx) {
    let it = await modifiable(a.id, ctx); if ((it.photoIds || []).length >= 20) refus('20 photos au plus par annonce.');
    let src; if (a.adresse) { try { src = await appel(ctx.st, ctx.e, 'image', a.adresse); } catch (x) { refus(x.message); } } else { try { const s = atob(a.base64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); src = new Blob([u]); } catch { refus('Image illisible.'); } }
    let ph; try { ph = await preparerPhoto(src); } catch { refus('Image illisible. Envoie un JPEG, un PNG ou un WebP.'); }
    it = await modifiable(a.id, ctx); const p = { id: uid(), name: 'photo-api.jpg', ...ph, itemId: it.id, order: Date.now(), taken: 0, lotId: it.lotId }; it.photoIds = [...(it.photoIds || []), p.id];
    await db.putMany([['photos', p], ['items', it]]); ctx.refreshApp(); return reste(it);
  },
  async publier(a, ctx) {
    const it = await modifiable(a.id, ctx), m = it.tranche ? [] : manqueVinted(it); if (m.length) refus(`Il manque : ${m.join(', ')}.`);
    const r = await ordrePublier({ articles: [{ id: it.id }] }, ctx.ctxTel); if (r.refus.length) refus(r.refus[0].raison); ctx.refreshApp();
    return { id: it.id, titre: it.fields.titre, message: r.ajoutees ? 'Dans la file de publication d\'ICE.' : 'Déjà dans la file de publication.' };
  },
  async regler_reserve(a, ctx) { const it = await fiche(a.id); if (it.status !== 'publiee') refus('La réserve se règle sur une annonce en ligne.'); bon(await ctx.handle({ type: 'stockRegler', itemIds: [it.id], total: (it.stock?.fait || 0) + a.exemplaires, actif: a.exemplaires > 0 })); return { id: it.id, titre: it.fields?.titre || '', exemplaires: a.exemplaires }; },
  async prix_achat(a, ctx) { const it = await fiche(a.id); it.coutAchat = cent(a.prix); await db.put('items', it); ctx.refreshApp(); return { id: it.id, titre: it.fields?.titre || '', prix_achat: it.coutAchat }; },
  async creer_lot(a, ctx) { const st = await ctx.getSettings(), l = nouveauLot(a.nom.trim(), { cout: a.cout || 0, nbArticles: a.articles || 0 }); if ((st.lots || []).some(x => plat(x.nom).trim() === plat(l.nom))) refus('Un lot porte déjà ce nom.'); await ctx.saveSettings({ lots: [...(st.lots || []), l] }); ctx.refreshApp(); return { id: l.id, nom: l.nom }; },
};
