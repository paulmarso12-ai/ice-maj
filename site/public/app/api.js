// Réglages › API : une clé pour lire ses données ICE depuis un autre outil (lecture seule). Tout passe par l'extension, qui garde la clé
// et envoie la copie. Rien ne s'affiche tant que l'extension répond dispo:false ou ne connaît pas l'API.
import { esc, toast, send, demander, ilya } from './v7/ui.js';
const $ = s => document.querySelector(s), SERVEUR = 'https://ice-ia.ice-annonces.workers.dev/api/v1/', DOC = '/api/';
let e = null, occupe = false;
export const apiPrete = () => !!e?.dispo;
const formule = quoi => `=IMPORTDATA("${SERVEUR}${quoi}?format=csv&nombres=virgule&cle=${e.cle}")`;
const FEUILLES = [['ventes', 'Mes ventes'], ['articles', 'Mon stock'], ['resume', 'Mois par mois']];
function dessiner() {
  const z = $('#apiCorps'); if (!z) return;
  const h = !e?.cle ? `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Voir tes chiffres ailleurs</b><small>Dans Google Sheets, un tableau de bord ou ton propre outil. Il peut lire, jamais publier ni modifier.</small></span><button type="button" class="btn primary" data-api="creer">Créer ma clé</button></div></div>
    <p class="muted">Avec une clé, ICE garde sur son serveur une copie chiffrée de tes annonces, de tes ventes et de tes bénéfices. Les noms des acheteurs et tes messages n'y sont pas. Supprime la clé et la copie est effacée. <a href="${DOC}" target="_blank" rel="noopener">Documentation</a></p>`
    : `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Ta clé</b><small>${esc(e.cle.slice(0, 8))}…${esc(e.cle.slice(-4))}. Qui a cette clé peut voir tes chiffres.</small></span><button type="button" class="btn primary" data-api="copier">Copier</button></div>
      <div class="rg-r"><span class="rg-t"><b>Tes données</b><small>${e.erreur ? `<i class="pt"></i>Pas envoyées : ${esc(e.erreur)}` : `<i class="pt ok"></i>Envoyées ${ilya(e.envoye)}. ICE les renouvelle quand ton Chrome est ouvert.`}</small></span><button type="button" class="btn" data-api="envoyer">Actualiser</button></div></div>
    <h3 class="rg-st">Dans Google Sheets</h3><div class="rg-carte">${FEUILLES.map(([q, n]) => `<div class="rg-r"><span class="rg-t"><b>${n}</b></span><button type="button" class="btn" data-api="feuille" data-q="${q}">Copier la formule</button></div>`).join('')}</div>
    <p class="muted">Colle la formule dans une case vide et clique « Autoriser l'accès » si Google le demande. La formule contient ta clé, alors ne partage pas cette feuille.</p>
    <h3 class="rg-st">Dans un autre outil</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Documentation</b><small>Les adresses, les filtres et des exemples à copier.</small></span><a class="btn" href="${DOC}" target="_blank" rel="noopener">Ouvrir</a></div>
      <div class="rg-r"><span class="rg-t"><b>Pour une IA</b><small>Toute la documentation en un clic, à coller dans ChatGPT ou Claude. Ta clé n'y est pas.</small></span><button type="button" class="btn" data-api="ia">Tout copier pour l'IA</button></div></div>
    <p class="rg-tout"><button type="button" class="vf-lien" data-api="supprimer">Supprimer la clé</button></p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function lire() { const avant = apiPrete(), r = await send({ type: 'apiEtat' }); e = r?.ok ? r : null; dessiner(); if (apiPrete() !== avant) dispatchEvent(new Event('ice-api')); }
const copier = async (t, bien) => { try { await navigator.clipboard.writeText(t); toast(bien); } catch { toast('Chrome n\'a pas pu copier. Clique dans la page et réessaie.'); } };
const FAIRE = {
  creer: async () => { const r = await send({ type: 'apiCreer' }); toast(r?.ok ? 'Ta clé est prête.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); },
  copier: () => copier(e.cle, 'Clé copiée. Garde-la pour toi.'),
  feuille: b => copier(formule(b.dataset.q), 'Formule copiée. Colle-la dans une case vide de Google Sheets.'),
  ia: async () => { let t = ''; try { const r = await fetch(DOC + 'doc.md'); if (r.ok) t = await r.text(); } catch {} if (!t) return toast('La documentation ne se charge pas. Réessaie.'); await copier(t, 'Documentation copiée. Colle-la dans ton IA et dis-lui ce que tu veux faire.'); },
  envoyer: async () => { const r = await send({ type: 'apiEnvoyer' }); toast(r?.ok ? 'Tes données sont à jour.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); },
  supprimer: async () => {
    if (!await demander('Supprimer la clé ?', 'Les outils qui s\'en servent ne verront plus rien. La copie de tes données est effacée du serveur.', 'Supprimer', 'Annuler', true)) return;
    const r = await send({ type: 'apiSupprimer' }); toast(r?.ok ? 'Clé supprimée.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.'));
  },
};
export const ouvrirApi = () => lire().catch(console.error);
export function initApi() {
  $('#apiCorps').onclick = async ev => { const b = ev.target.closest('[data-api]'); if (!b || occupe) return; occupe = true; b.disabled = true; try { await FAIRE[b.dataset.api](b); await lire(); } finally { occupe = false; b.disabled = false; } };
  if (window.iceSite?.ext) lire().catch(console.error);
}
