// Site ICE : « Remettre en ligne » un article vendu. La vente reste telle quelle ; une nouvelle annonce (mêmes photos, même texte) est prête à relire et à publier.
import { C, lotParId } from './v7/etat.js';
import { toast } from './v7/ui.js';
import { ouvrirLot } from './v7/main.js';
import { ouvrirFiche } from './v7/fiche.js';
import { ouvrirPublication } from './v7/publier.js';
import { manque } from './lib/questions.js';
// tout ce qui raconte l'ancienne annonce ou sa vente : jamais repris
const VENTE = ['vintedUrl', 'vintedId', 'vintedBrouillon', 'vintedPhoto', 'ancienneUrl', 'publishedAt', 'publieMain', 'prixAffiche', 'soldAt', 'prixVente', 'prixVenteVinted', 'prixVenteMain', 'venteTid', 'venteAuto', 'venteKey', 'venteAjoutee', 'venteAnnulee', 'venteManuelleAnnulee', 'venduSur', 'venteIncertaine', 'venteDouble', 'ventePerso', 'acheteur', 'factureNo', 'factureOte', 'autresFrais', 'statutMain', 'stock', 'stockSource', 'ailleurs', 'leboncoin', 'origine', 'copieLe', 'suivi', 'sauvegardeAt', 'vues', 'favoris', 'reposts', 'repostsAt', 'baisses', 'baisseAt', 'remplacements', 'supprimerAncienne', 'supprimeVintedLe', 'publierEn', 'aVerifier', 'aFinir', 'enCours', 'plan', 'attenteGemini', 'titrePublie', 'photosChangees', 'ajoutCliqueAt', 'doublonOk', 'dejaEssayee', 'transport', 'relance', 'repostEchec', 'avantRepost'];
export const enReserve = i => i.stock?.actif ? Math.max(0, (Number(i.stock.total) || 0) - (Number(i.stock.fait) || 0)) : 0;
const attend = i => C.ctx.items.find(x => x.relance === i.id && x.status !== 'vendue' && x.status !== 'publiee');
export const dejaRelance = i => !!attend(i);
async function copier(src) {
  const { db, uid } = C.ctx, n = structuredClone(src); for (const k of VENTE) delete n[k];
  const lot = C.ctx.lotDe(src); Object.assign(n, { id: uid(), createdAt: Date.now(), photoIds: [], lotId: lotParId(lot) ? lot : 'vinted', relance: src.id, pasPareil: [src.id], ...(src.venteKey ? { venteManuelleAnnulee: src.venteKey } : {}) }); // l'ancienne vente, relue dans la messagerie, ne coche jamais la nouvelle annonce
  if (Number(src.prixAffiche) >= 1) n.fields.prix_conseille = Number(src.prixAffiche);
  // les photos, et l'originale de chaque photo IA pour que « Remettre ma photo » marche encore
  const vues = (await Promise.all((src.photoIds || []).map(p => db.get('photos', p)))).filter(Boolean), id = new Map(vues.map(p => [p.id, uid()])), orig = [];
  for (const p of vues) if (p.generated && p.from && !id.has(p.from)) { const o = await db.get('photos', p.from); if (o) { id.set(o.id, uid()); orig.push(o); } }
  for (const p of [...vues, ...orig]) { const q = { ...p, id: id.get(p.id), itemId: n.id, lotId: n.lotId }; if (q.from) { if (id.has(q.from)) q.from = id.get(q.from); else delete q.from; } if (q.replacedBy) { if (id.has(q.replacedBy)) q.replacedBy = id.get(q.replacedBy); else delete q.replacedBy; } await db.put('photos', q); }
  n.photoIds = vues.map(p => id.get(p.id)); n.status = n.fields?.titre && !manque(n).length ? 'prete' : 'brouillon';
  await db.put('items', n); return n;
}
let occupe = false;
export async function remettreEnLigne(idVente) {
  if (occupe) return; occupe = true;
  try {
    const src = await C.ctx.db.get('items', idVente); if (!src || src.status !== 'vendue') return;
    let n = attend(src); if (!n) { n = await copier(src); await C.ctx.load(); }
    document.querySelector('#menuSite [data-m="lots"]').click(); await ouvrirLot(C.ctx.lotDe(n));
    const m = manque(n);
    if (n.status === 'prete' && !m.length) return ouvrirPublication([n.id]);
    ouvrirFiche(n.id, [n.id]); toast(m.length ? `Missing: ${m.join(', ')}. Complete the listing, then publish it.` : 'Check the listing, then publish it.', { ms: 8000 });
  } catch (e) { console.error(e); toast('That didn\'t work. Try again.'); } finally { occupe = false; }
}
