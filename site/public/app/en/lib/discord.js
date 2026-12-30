// v8.9 : ICE écrit dans les salons Discord de la personne, un salon par type d'action (Réglages › Discord du site).
// Elle colle l'adresse du webhook de son salon ; sans adresse, rien ne part. L'adresse reste dans ce Chrome : le site ne la reçoit jamais.
// Jamais dans un message : nom de l'acheteur, texte des conversations, prix minimum, adresse, accès Vinted.
import { db } from './db.js';

export const TYPES = ['ventes', 'publication', 'republication', 'baisse', 'reponses', 'favoris', 'nego', 'bordereaux', 'retrait', 'stock', 'apresvente', 'problemes'];
const COULEUR = { ventes: 0x2ecc71, publication: 0x6cc3f5, republication: 0x6cc3f5, baisse: 0xf5b942, reponses: 0x9b8cf5, favoris: 0xf56ca8, nego: 0x9b8cf5, bordereaux: 0xa0aab4, retrait: 0xf5b942, stock: 0x6cc3f5, apresvente: 0x2ecc71, problemes: 0xe5736b };
const NOMS = { vinted: 'Vinted', leboncoin: 'Leboncoin', ebay: 'eBay' }, H = 3600e3, FILE_MAX = 200;
const lire = async () => (await chrome.storage.local.get('iceDiscord')).iceDiscord || null; // { defaut:{url,nom}, types:{ventes:{off,url,nom}}, err, dernier }
const garder = e => chrome.storage.local.set({ iceDiscord: e });
// Une seule écriture à la fois (l'alarme, une vente et un réglage peuvent arriver ensemble)
let suite = Promise.resolve();
const aSonTour = f => { const p = suite.then(f, f); suite = p.catch(() => {}); return p; };

// ---------- l'adresse ----------
export function adresseWebhook(t) { // seulement un vrai webhook Discord ; le salon et le jeton sont relus, le reste est jeté
  let u; try { u = new URL(String(t || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || !/^((ptb|canary)\.)?discord(app)?\.com$/.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/api\/(?:v\d+\/)?webhooks\/(\d{15,22})\/([\w-]{20,120})\/?$/); return m ? `https://discord.com/api/webhooks/${m[1]}/${m[2]}` : null;
}
const cible = (e, type) => { const t = e?.types?.[type]; if (!e || t?.off) return null; return (t?.url ? t : e.defaut?.url ? e.defaut : null); };
const branche = e => !!e && TYPES.some(t => cible(e, t));
const vue = e => ({ ok: true, dispo: true, defaut: e?.defaut ? { nom: e.defaut.nom, mort: !!e.defaut.mort } : null, types: Object.fromEntries(TYPES.map(k => { const t = e?.types?.[k] || {}; return [k, { on: !t.off, salon: t.url ? t.nom : '', mort: !!t.mort }]; })), erreur: e?.err || '', dernier: e?.dernier || 0 });
export const discordEtat = async () => vue(await lire());
const ailleurs = quoi => quoi !== 'defaut' && !TYPES.includes(quoi);
export async function discordRelier({ quoi, url } = {}) {
  if (ailleurs(quoi)) return { ok: false, error: 'Type inconnu.' };
  const a = adresseWebhook(url); if (!a) return { ok: false, error: 'Ce n\'est pas une adresse de webhook Discord. Elle commence par https://discord.com/api/webhooks/.' };
  let nom = '';
  try {
    const r = await fetch(a, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(15000) }), j = await r.json().catch(() => null);
    if (r.status === 404 || r.status === 401) return { ok: false, error: 'Discord ne connaît pas ce webhook. Copie-le à nouveau depuis ton salon.' };
    if (!r.ok) return { ok: false, error: r.status === 429 ? 'Discord demande d\'attendre un peu. Réessaie dans une minute.' : `Discord a répondu ${r.status}. Réessaie.` };
    nom = String(j?.name || 'Webhook').slice(0, 80);
  } catch { return { ok: false, error: 'Discord ne répond pas. Réessaie dans un instant.' }; }
  return aSonTour(async () => {
    const e = (await lire()) || { types: {} }, neuf = !branche(e), x = { url: a, nom };
    if (quoi === 'defaut') e.defaut = x; else e.types = { ...e.types, [quoi]: x };
    e.err = ''; await garder(e); if (neuf) await reperer(); return vue(e); // tout ce qui est déjà arrivé n'est pas annoncé
  });
}
export const discordRetirer = ({ quoi } = {}) => aSonTour(async () => {
  const e = await lire(); if (!e || ailleurs(quoi)) return vue(e);
  if (quoi === 'defaut') delete e.defaut; else { const { url, nom, mort, ...t } = e.types?.[quoi] || {}; e.types = { ...e.types, [quoi]: t }; }
  e.err = ''; await garder(e); if (!branche(e)) await chrome.storage.local.remove(['iceDiscordVu', 'iceDiscordFile']); return vue(e);
});
export const discordRegler = ({ quoi: type, on } = {}) => aSonTour(async () => {
  if (!TYPES.includes(type)) return { ok: false, error: 'Type inconnu.' };
  const e = (await lire()) || { types: {} }, avant = branche(e); e.types = { ...e.types, [type]: { ...(e.types?.[type] || {}), off: !on } };
  await garder(e); if (!avant && branche(e)) await reperer(); return vue(e);
});
export const discordEssai = ({ quoi } = {}) => aSonTour(async () => {
  const e = await lire(), c = quoi === 'defaut' ? e?.defaut : TYPES.includes(quoi) ? cible(e, quoi) : null; if (!c?.url) return { ok: false, error: 'Aucun salon relié.' };
  const r = await poster(c.url, [{ title: 'ICE est relié à ce salon', description: 'Ce qu\'ICE fait pour toi s\'affichera ici.', color: 0x6cc3f5 }]);
  if (r.mort) { c.mort = true; await garder(e); return { ok: false, error: 'Ce webhook n\'existe plus sur Discord. Relie le salon à nouveau.' }; }
  if (!r.ok) return { ok: false, error: r.attendre ? 'Discord demande d\'attendre un peu. Réessaie dans une minute.' : 'Discord ne répond pas. Réessaie dans un instant.' };
  delete c.mort; e.err = ''; e.dernier = Date.now(); await garder(e); return vue(e);
});

// ---------- l'envoi ----------
async function poster(url, embeds) {
  try {
    const r = await fetch(url, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ICE', allowed_mentions: { parse: [] }, embeds }) });
    if (r.ok) return { ok: true }; if (r.status === 404 || r.status === 401) return { mort: true };
    if (r.status === 429) { const j = await r.json().catch(() => null); return { attendre: Math.min(H, Math.max(1000, (Number(j?.retry_after) || 5) * 1000)) }; }
    return { refus: r.status >= 400 && r.status < 500, code: r.status };
  } catch { return { code: 0 }; }
}
const propre = (t, n) => String(t || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/([\\*_~`|>[\]()#])/g, '\\$1').slice(0, n);
async function mettre(l) { // l : [{ type, titre, texte, url, photo, ts }]
  const e = await lire(); l = l.filter(x => cible(e, x.type)); if (!l.length) return;
  const { iceDiscordFile: f = [], compteVinted } = await chrome.storage.local.get(['iceDiscordFile', 'compteVinted']), pied = compteVinted?.login ? `ICE · ${compteVinted.login}` : 'ICE';
  for (const x of l) f.push({ type: x.type, ts: Date.now(), e: { title: propre(x.titre, 200), ...(x.texte ? { description: propre(x.texte, 600) } : {}), ...(/^https:\/\/www\.vinted\.fr\/items\/\d/.test(x.url || '') ? { url: x.url } : {}), color: COULEUR[x.type], ...(/^https:\/\/[\w.-]+\.vinted\.net\//.test(x.photo || '') ? { thumbnail: { url: x.photo } } : {}), footer: { text: pied }, timestamp: new Date(x.ts || Date.now()).toISOString() } });
  await chrome.storage.local.set({ iceDiscordFile: f.slice(-FILE_MAX) });
}
async function vider() {
  const e = await lire(); let { iceDiscordFile: f = [] } = await chrome.storage.local.get('iceDiscordFile'); if (!f.length) return;
  f = f.filter(x => Date.now() - x.ts < 24 * H); const par = new Map(); let attente = 0;
  for (const x of f) { const c = cible(e, x.type); if (!c || c.mort) { x.fini = true; continue; } if ((x.pas || 0) > Date.now()) { attente = Math.min(attente || Infinity, x.pas); continue; } (par.get(c.url) || par.set(c.url, { c, l: [] }).get(c.url)).l.push(x); }
  const poids = x => JSON.stringify(x.e).length; // plus que ce que Discord compte (titres, textes, pieds)
  for (const { c, l } of par.values()) for (let i = 0, n = 0; i < l.length && !c.mort; i += n) { // 10 lignes au plus par message Discord, moins si elles sont longues (6 000 caractères au plus)
    let s = 0; n = 0; while (i + n < l.length && n < 10 && (n === 0 || s + poids(l[i + n]) <= 5000)) s += poids(l[i + n++]);
    const p = l.slice(i, i + n), r = await poster(c.url, p.map(x => x.e));
    if (r.ok) { p.forEach(x => { x.fini = true; }); e.err = ''; e.dernier = Date.now(); }
    else if (r.mort) { c.mort = true; l.forEach(x => { x.fini = true; }); e.err = `Le webhook « ${c.nom} » n'existe plus sur Discord. Relie ce salon à nouveau.`; }
    else if (r.refus) { p.forEach(x => { x.fini = true; }); e.err = `Discord a refusé un message (${r.code}).`; }
    else { const n = Date.now() + (r.attendre || 5 * 60000); l.slice(i).forEach(x => { x.pas = n; }); attente = Math.min(attente || Infinity, n); if (!r.attendre) e.err = 'Discord ne répond pas. ICE réessaie tout seul.'; break; }
    await chrome.storage.local.set({ iceDiscordFile: f.filter(x => !x.fini) }); // une ligne partie ne repart jamais
  }
  await chrome.storage.local.set({ iceDiscordFile: f.filter(x => !x.fini) }); await garder(e);
  if (attente) chrome.alarms.create('ice-discord-suite', { when: Math.max(attente, Date.now() + 1000) });
}

// ---------- ce qui s'est passé : la base comparée au dernier passage ----------
const derniere = i => Math.max(0, ...(i.baisses || []).map(b => Number(b.ts) || 0));
const retires = i => Object.keys(NOMS).filter(s => i.ailleurs?.[s]?.etat === 'retiree'), alertes = i => Object.keys(NOMS).filter(s => i.ailleurs?.[s]?.alerte);
const marque = i => [i.status === 'vendue' ? 1 : 0, i.status === 'publiee' || i.status === 'vendue' ? Number(i.publishedAt) || 0 : 0, derniere(i), retires(i).join('+'), alertes(i).join('+'), i.venteAnnulee ? 1 : 0, i.venteDouble ? 1 : 0].join('|');
async function reperer() { await chrome.storage.local.set({ iceDiscordVu: { at: Date.now(), m: Object.fromEntries((await db.all('items')).map(i => [i.id, marque(i)])) } }); }
const euro = n => `${(Math.round(Number(n) * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
const nomDe = i => i.fields?.titre || i.apercu || 'Article sans titre';
export function evenements(items, vu, { queue, repostLog, now = Date.now() } = {}) {
  const out = [], frais = t => now - (Number(t) || 0) < 48 * H, parId = new Map(items.map(i => [i.id, i]));
  for (const i of items) {
    const neuf = marque(i), av = vu.m[i.id]; if (av === neuf) continue;
    const [v0, p0, b0, r0, a0, n0, d0] = (av || '0|0|0||||').split('|'), base = { url: i.vintedUrl, photo: i.vintedPhoto }, nom = nomDe(i), importe = i.origine === 'vinted' || i.origine === 'ailleurs';
    if (i.status === 'vendue' && v0 !== '1' && frais(i.soldAt)) {
      if (i.venteIncertaine) out.push({ ...base, type: 'ventes', titre: `À vérifier : ${nom}`, texte: 'Cette annonce n\'est plus en vente sur Vinted. Elle est vendue ou supprimée.' });
      else out.push({ ...base, type: 'ventes', titre: `Vendu : ${nom}`, texte: [Number(i.prixVente) > 0 && euro(i.prixVente), `sur ${NOMS[i.venduSur] || (importe && i.origine === 'ailleurs' ? 'un autre site' : 'Vinted')}`].filter(Boolean).join(' '), ts: i.soldAt });
    }
    const p = Number(i.publishedAt) || 0, re = (i.repostsAt || []).length > 0;
    if (i.status === 'publiee' && p > Number(p0) && frais(p) && !i.aVerifier && (!importe || re)) {
      const prix = Number(i.prixAffiche || i.fields?.prix_conseille), px = prix > 0 ? euro(prix) : '';
      if (i.stockSource && !re) { const s = i.stock || parId.get(i.stockSource)?.stock, reste = s ? Math.max(0, (Number(s.total) || 0) - (Number(s.fait) || 0)) : null; out.push({ ...base, type: 'stock', titre: `Remis en ligne : ${nom}`, texte: [px, reste == null ? '' : reste ? `encore ${reste} en réserve` : 'c\'était le dernier en réserve'].filter(Boolean).join(', '), ts: p }); }
      else out.push({ ...base, type: re ? 'republication' : 'publication', titre: `${re ? 'Republié' : i.vintedBrouillon ? 'Envoyé en brouillon' : 'Mis en ligne'} : ${nom}`, texte: px, ts: p });
    }
    const b = (i.baisses || []).at(-1); if (b && derniere(i) > Number(b0) && frais(b.ts)) out.push({ ...base, type: 'baisse', titre: `Prix baissé : ${nom}`, texte: `${euro(b.avant)}, maintenant ${euro(b.apres)}`, ts: b.ts });
    if (av !== undefined) {
      for (const s of retires(i)) if (!r0.split('+').includes(s)) out.push({ type: 'retrait', titre: `Retiré de ${NOMS[s]} : ${nom}`, texte: i.venduSur ? `Vendu sur ${NOMS[i.venduSur] || 'un autre site'}.` : '' });
      for (const s of alertes(i)) if (!a0.split('+').includes(s)) out.push({ ...base, type: 'problemes', titre: `À retirer de ${NOMS[s]} : ${nom}`, texte: 'ICE n\'a pas pu retirer cette annonce tout seul.' });
      if (i.venteAnnulee && n0 !== '1') out.push({ ...base, type: 'apresvente', titre: `Vente annulée : ${nom}`, texte: '' });
      if (i.venteDouble && d0 !== '1') out.push({ ...base, type: 'problemes', titre: `Vendu deux fois : ${nom}`, texte: 'Annule vite l\'une des deux ventes.' });
    }
  }
  for (const x of queue?.miseDeCote || []) if ((x.at || 0) > vu.at) out.push({ type: 'problemes', titre: `Pas publié : ${x.titre || 'une annonce'}`, texte: x.raison || '', ts: x.at });
  for (const x of repostLog || []) if ((x.ts || 0) > vu.at && /^✗/.test(x.t || '')) out.push({ type: 'problemes', titre: 'À regarder', texte: String(x.t).replace(/^✗\s*/, ''), ts: x.ts });
  return out;
}
async function passer() {
  const e = await lire(); if (!branche(e)) return;
  const { iceDiscordVu: vu, queue, repostLog } = await chrome.storage.local.get(['iceDiscordVu', 'queue', 'repostLog']);
  if (!vu?.m) return reperer();
  const now = Date.now(), items = await db.all('items'), l = evenements(items, vu, { queue, repostLog, now });
  const m = Object.fromEntries(items.map(i => [i.id, marque(i)]));
  if (l.length || Object.keys(m).length !== Object.keys(vu.m).length || items.some(i => vu.m[i.id] !== m[i.id])) { await mettre(l); await chrome.storage.local.set({ iceDiscordVu: { at: now, m } }); }
  await vider();
}
let pret = 0;
export function discordVoir() { if (pret) return; pret = setTimeout(() => { pret = 0; aSonTour(passer).catch(x => console.warn('ICE Discord', x)); }, 5000); } // la vente et son vrai prix arrivent ensemble
export const discordMaintenant = () => aSonTour(passer);

// ---------- les messages envoyés sur Vinted ----------
export function lignesMessage(c, { ok, how = '', pourToi } = {}, item) {
  const h = String(how), m = h.match(/(\d+(?:[.,]\d+)?)\s*€/), prix = m ? euro(Number(m[1].replace(',', '.'))) : '', nom = item ? nomDe(item) : 'un article', base = { url: item?.vintedUrl, photo: item?.vintedPhoto };
  if (!ok) return [{ ...base, type: 'problemes', titre: `Message pas envoyé : ${nom}`, texte: 'Regarde la conversation sur Vinted.' }];
  if (pourToi) return [{ ...base, type: 'reponses', titre: `À toi de répondre : ${nom}`, texte: '' }];
  if (/^pas envoyé|^pas de |^rien à|^déjà|^ignoré|^préparé/.test(h)) return [];
  if (c.kind === 'fav') return [{ ...base, type: 'favoris', titre: `Message envoyé après un favori : ${nom}`, texte: /offre Vinted [^·]*envoyée|^offre seule/.test(h) && prix ? `Avec une offre à ${prix}` : '' }];
  if (c.kind === 'vente' || c.kind === 'avis') return [{ ...base, type: 'apresvente', titre: `${c.kind === 'vente' ? 'Merci envoyé' : 'Avis demandé'} : ${nom}`, texte: '' }];
  if (/^offre acceptée/.test(h)) return [{ ...base, type: 'nego', titre: `Offre acceptée : ${nom}`, texte: prix }];
  if (c.kind === 'relance') return [{ ...base, type: 'nego', titre: `Relance envoyée : ${nom}`, texte: prix }];
  if (c.nego || /offre|négoci/.test(h)) return [{ ...base, type: 'nego', titre: `Prix proposé : ${nom}`, texte: prix }];
  return [{ ...base, type: 'reponses', titre: `Réponse envoyée : ${nom}`, texte: '' }];
}
export const discordMessage = (c, r) => aSonTour(async () => {
  if (!branche(await lire())) return; const id = String(c.item || '').match(/\d+$/)?.[0];
  const item = id ? (await db.all('items')).find(i => String(i.vintedId || '') === id || [i.vintedUrl, i.ancienneUrl].some(u => (u || '').includes('/items/' + id))) : null;
  await mettre(lignesMessage(c, r, item)); await vider();
}).catch(() => {});
export const discordBordereaux = n => aSonTour(async () => { const k = Math.min(100, Math.max(1, Number(n) || 1)); await mettre([{ type: 'bordereaux', titre: k > 1 ? `${k} bordereaux téléchargés` : 'Bordereau téléchargé', texte: '' }]); await vider(); }).catch(() => {});
