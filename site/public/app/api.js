// Réglages › API : une clé pour lire ses données ICE depuis un autre outil (lecture seule). Tout passe par l'extension, qui garde la clé
// et envoie la copie. v29 : une deuxième clé, à part, pour agir depuis un outil ou sa propre IA, et des adresses à prévenir à chaque vente.
// Rien ne s'affiche tant que l'extension répond dispo:false ou ne connaît pas l'API.
import { esc, toast, send, demander, ilya, modal } from './v7/ui.js';
const $ = s => document.querySelector(s), SERVEUR = 'https://ice-ia.ice-annonces.workers.dev/api/v1/', DOC = '/api/';
let e = null, A = null, C = null, occupe = false; // A : la clé pour agir ; C : les adresses à prévenir ; null si l'extension ou le serveur ne savent pas faire
export const apiPrete = () => !!e?.dispo;
const formule = quoi => `=IMPORTDATA("${SERVEUR}${quoi}?format=csv&nombres=virgule&cle=${e.cle}")`;
const FEUILLES = [['ventes', 'Mes ventes'], ['articles', 'Mon stock'], ['resume', 'Mois par mois']];
const jour = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
function agirHtml() {
  if (!A?.dispo) return '';
  if (!A.cle) return `<h3 class="rg-st">Laisser une IA ou un outil agir</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Clé pour agir</b><small>Avec elle, Claude, ChatGPT ou ton outil peut lire tes conversations, répondre, changer un prix, créer et publier une annonce. Il ne peut jamais toucher à ton argent.</small></span><button type="button" class="btn primary" data-api="agirCreer">Créer</button></div></div>`;
  return `<h3 class="rg-st">Laisser une IA ou un outil agir</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Clé pour agir</b><small>${A.erreur ? `<i class="pt"></i>${esc(A.erreur)}` : `${esc(A.cle.slice(0, 8))}…${esc(A.cle.slice(-4))}. Elle marche jusqu'au ${jour(A.fin)}. Garde-la pour toi.`}</small></span>${A.erreur ? '' : '<button type="button" class="btn" data-api="agirCopier">Copier</button>'}<button type="button" class="btn" data-api="agirChanger">${A.erreur ? 'En créer une autre' : 'Changer'}</button></div>
      ${A.erreur ? '' : `<div class="rg-r"><span class="rg-t"><b>Brancher ton IA</b><small>Claude, ChatGPT, Claude Code ou une autre IA qui accepte un serveur MCP.</small></span><button type="button" class="btn primary" data-api="brancher">Voir comment</button></div>`}</div>
    <p class="rg-tout"><button type="button" class="vf-lien" data-api="agirSupprimer">Supprimer la clé pour agir</button></p>`;
}
function prevenirHtml() {
  if (!C?.dispo) return '';
  return `<h3 class="rg-st">Prévenir un outil à chaque vente</h3><div class="rg-carte">${C.liste.map(c => `<div class="rg-r"><span class="rg-t"><b>${esc(new URL(c.url).hostname)}</b><small>${c.erreur ? `<i class="pt"></i>${esc(c.erreur)}` : c.dernier ? `<i class="pt ok"></i>Dernière vente envoyée ${ilya(c.dernier)}.` : 'ICE y enverra ta prochaine vente.'}</small></span><span class="rg-c"><button type="button" class="vf-lien" data-api="crEssai" data-id="${esc(c.id)}">Essayer</button><button type="button" class="vf-lien" data-api="crSecret" data-id="${esc(c.id)}">Copier le secret</button><button type="button" class="vf-lien" data-api="crRetirer" data-id="${esc(c.id)}">Retirer</button></span></div>`).join('')}
    ${C.liste.length < 3 ? `<div class="rg-r"><span class="rg-t"><b>${C.liste.length ? 'Une autre adresse' : 'Une adresse web'}</b><small>Pour Make, Zapier, n8n ou ton propre site. ICE envoie l'article, son prix et ton bénéfice, jamais l'acheteur.</small></span><button type="button" class="btn" data-api="crAjouter">Ajouter</button></div>` : ''}</div>`;
}
function ajouter() {
  const v = modal({ titre: 'Prévenir une adresse', classe: 'petite fc-moi', corps: '<label>Adresse web<input id="crU" type="url" autocomplete="off" spellcheck="false" placeholder="https://…"></label><p class="muted">ICE y envoie un message à chaque nouvelle vente. Le secret, à copier ensuite, permet à ton outil de vérifier que le message vient bien d\'ICE.</p><p id="crE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="crO">Ajouter</button>' });
  const i = v.$('#crU'), b = v.$('#crO'); i.focus(); i.onkeydown = x => { if (x.key === 'Enter') b.click(); };
  b.onclick = async () => { b.disabled = true; const r = await send({ type: 'crochetAjouter', url: i.value }).catch(x => ({ error: x.message })); b.disabled = false; if (!r?.ok) { v.$('#crE').textContent = r?.error || 'Ça n\'a pas marché. Réessaie.'; return; } v.fermer(); toast('Adresse ajoutée. Clique « Essayer » pour vérifier.'); lire().catch(console.error); };
}
const PAS = {
  claude: ['Claude', 'Ouvre <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">les connecteurs de Claude</a>, puis « Add custom connector ».', 'Nomme-le ICE et colle l\'adresse ci-dessus. S\'il demande comment se connecter, choisis « Sign in now » et « Register automatically ».', 'Clique « Connect ». Une page d\'ICE s\'ouvre : colles-y ta clé pour agir.'],
  chatgpt: ['ChatGPT', 'Ouvre <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener">les plugins de ChatGPT</a>, clique « + », puis « Add custom MCP server ».', 'Nomme-le ICE, colle l\'adresse ci-dessus et choisis « OAuth ».', 'Une page d\'ICE s\'ouvre : colles-y ta clé pour agir. Selon ton abonnement, ChatGPT peut ne pas proposer ce menu.'],
};
function brancher() {
  const v = modal({ titre: 'Brancher ton IA', classe: 'petite fc-moi', corps: `<label>Adresse à donner à ton IA<input id="brU" readonly value="${esc(A.mcp)}"></label><p class="br-b"><button type="button" class="btn" id="brA">Copier l'adresse</button><button type="button" class="btn" id="brC">Copier la clé pour agir</button></p>
    ${Object.values(PAS).map(([n, ...l]) => `<h3 class="rg-st">${n}</h3><ol class="dc-e">${l.map(x => `<li>${x}</li>`).join('')}</ol>`).join('')}
    <h3 class="rg-st">Claude Code</h3><p class="br-b"><button type="button" class="btn" id="brT">Copier la commande</button></p>
    <p class="muted">Demande ensuite « Montre-moi mes conversations Vinted ». Ton IA lira tes conversations : garde la validation avant chaque envoi, car un acheteur peut écrire un message fait pour la tromper.</p>` });
  v.$('#brA').onclick = () => copier(A.mcp, 'Adresse copiée.'); v.$('#brC').onclick = () => copier(A.cle, 'Clé copiée. Colle-la seulement sur la page d\'ICE.');
  v.$('#brT').onclick = () => copier(`claude mcp add --transport http ice ${A.mcp} --header "Authorization: Bearer ${A.cle}"`, 'Commande copiée. Elle contient ta clé.');
}
function dessiner() {
  const z = $('#apiCorps'); if (!z) return;
  const h = !e?.cle ? `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Voir tes chiffres ailleurs</b><small>Dans Google Sheets, un tableau de bord ou ton propre outil. Il peut lire, jamais publier ni modifier.</small></span><button type="button" class="btn primary" data-api="creer">Créer ma clé</button></div></div>
    <p class="muted">Avec une clé, ICE garde sur son serveur une copie chiffrée de tes annonces, de tes ventes et de tes bénéfices. Les noms des acheteurs et tes messages n'y sont pas. Supprime la clé et la copie est effacée. <a href="${DOC}" target="_blank" rel="noopener">Documentation</a></p>`
    : `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Ta clé</b><small>${esc(e.cle.slice(0, 8))}…${esc(e.cle.slice(-4))}. Qui a cette clé peut voir tes chiffres.</small></span><button type="button" class="btn primary" data-api="copier">Copier</button></div>
      <div class="rg-r"><span class="rg-t"><b>Tes données</b><small>${e.erreur ? `<i class="pt"></i>Pas envoyées : ${esc(e.erreur)}` : `<i class="pt ok"></i>Envoyées ${ilya(e.envoye)}. ICE les renouvelle quand ton Chrome est ouvert.`}</small></span><button type="button" class="btn" data-api="envoyer">Actualiser</button></div></div>
    <h3 class="rg-st">Dans Google Sheets</h3><div class="rg-carte">${FEUILLES.map(([q, n]) => `<div class="rg-r"><span class="rg-t"><b>${n}</b></span><button type="button" class="btn" data-api="feuille" data-q="${q}">Copier la formule</button></div>`).join('')}</div>
    <p class="muted">Colle la formule dans une case vide et clique « Autoriser l'accès » si Google le demande. La formule contient ta clé, alors ne partage pas cette feuille.</p>
    <h3 class="rg-st">Dans un autre outil</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Documentation</b><small>Les adresses, les filtres et des exemples à copier.</small></span><a class="btn" href="${DOC}" target="_blank" rel="noopener">Ouvrir</a></div>
      <div class="rg-r"><span class="rg-t"><b>La documentation pour une IA</b><small>Toute la documentation en un clic, à coller dans ChatGPT ou Claude. Ta clé n'y est pas.</small></span><button type="button" class="btn" data-api="ia">Tout copier pour l'IA</button></div></div>${agirHtml()}${prevenirHtml()}
    <p class="rg-tout"><button type="button" class="vf-lien" data-api="supprimer">${A?.cle ? 'Supprimer les deux clés' : 'Supprimer la clé'}</button></p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function lire() {
  const avant = apiPrete(), r = await send({ type: 'apiEtat' }); e = r?.ok ? r : null;
  [A, C] = e?.cle ? await Promise.all(['agirEtat', 'crochetsEtat'].map(type => send({ type }).then(x => x?.ok ? x : null, () => null))) : [null, null]; dessiner(); if (apiPrete() !== avant) dispatchEvent(new Event('ice-api'));
}
const copier = async (t, bien) => { try { await navigator.clipboard.writeText(t); toast(bien); } catch { toast('Chrome n\'a pas pu copier. Clique dans la page et réessaie.'); } };
const rate = r => esc(r?.error || 'Ça n\'a pas marché. Réessaie.');
const FAIRE = {
  agirCreer: async () => { const r = await send({ type: 'agirCreer' }); toast(r?.ok ? 'Ta clé pour agir est prête.' : rate(r)); },
  agirCopier: () => copier(A.cle, 'Clé copiée. Garde-la pour toi.'),
  agirChanger: async () => { if (!A.erreur && !await demander('Changer la clé pour agir ?', 'L\'ancienne s\'arrête tout de suite. Il faudra rebrancher ton IA et tes outils avec la nouvelle.', 'Changer', 'Annuler')) return; await FAIRE.agirCreer(); },
  agirSupprimer: async () => { if (!await demander('Supprimer la clé pour agir ?', 'Ton IA et tes outils ne pourront plus rien faire dans ICE. Ta clé de lecture reste.', 'Supprimer', 'Annuler', true)) return; const r = await send({ type: 'agirSupprimer' }); toast(r?.ok ? 'Clé pour agir supprimée.' : rate(r)); },
  brancher, crAjouter: ajouter,
  crEssai: async b => { const r = await send({ type: 'crochetEssai', id: b.dataset.id }); toast(r?.ok ? 'Message d\'essai reçu par ton outil.' : rate(r)); },
  crSecret: b => copier(C.liste.find(c => c.id === b.dataset.id)?.secret || '', 'Secret copié.'),
  crRetirer: async b => { if (!await demander('Retirer cette adresse ?', 'ICE ne la préviendra plus de tes ventes.', 'Retirer', 'Annuler')) return; const r = await send({ type: 'crochetRetirer', id: b.dataset.id }); toast(r?.ok ? 'Adresse retirée.' : rate(r)); },
  creer: async () => { const r = await send({ type: 'apiCreer' }); toast(r?.ok ? 'Ta clé est prête.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); },
  copier: () => copier(e.cle, 'Clé copiée. Garde-la pour toi.'),
  feuille: b => copier(formule(b.dataset.q), 'Formule copiée. Colle-la dans une case vide de Google Sheets.'),
  ia: async () => { let t = ''; try { const r = await fetch(DOC + 'doc.md'); if (r.ok) t = await r.text(); } catch {} if (!t) return toast('La documentation ne se charge pas. Réessaie.'); await copier(t, 'Documentation copiée. Colle-la dans ton IA et dis-lui ce que tu veux faire.'); },
  envoyer: async () => { const r = await send({ type: 'apiEnvoyer' }); toast(r?.ok ? 'Tes données sont à jour.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); },
  supprimer: async () => {
    if (!await demander('Supprimer la clé ?', 'Les outils qui s\'en servent ne verront plus rien. La copie de tes données est effacée du serveur.' + (A?.cle ? ' Ta clé pour agir s\'arrête aussi.' : ''), 'Supprimer', 'Annuler', true)) return;
    const r = await send({ type: 'apiSupprimer' }); toast(r?.ok ? 'Clé supprimée.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.'));
  },
};
export const ouvrirApi = () => lire().catch(console.error);
export function initApi() {
  $('#apiCorps').onclick = async ev => { const b = ev.target.closest('[data-api]'); if (!b || occupe) return; occupe = true; b.disabled = true; try { await FAIRE[b.dataset.api](b); await lire(); } finally { occupe = false; b.disabled = false; } };
  if (window.iceSite?.ext) lire().catch(console.error);
}
