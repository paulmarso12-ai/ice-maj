// Réglages › API : une clé pour lire ses données ICE depuis un autre outil (lecture seule). Tout passe par l'extension, qui garde la clé
// et envoie la copie. v29 : une deuxième clé, à part, pour agir depuis un outil ou sa propre IA, et des adresses à prévenir à chaque vente.
// Rien ne s'affiche tant que l'extension répond dispo:false ou ne connaît pas l'API.
import { esc, toast, send, demander, ilya, modal } from './v7/ui.js';
const $ = s => document.querySelector(s), SERVEUR = 'https://ice-ia.ice-annonces.workers.dev/api/v1/', DOC = '/api/';
let e = null, A = null, C = null, occupe = false; // A : la clé pour agir ; C : les adresses à prévenir ; null si l'extension ou le serveur ne savent pas faire
export const apiPrete = () => !!e?.dispo;
const formule = quoi => `=IMPORTDATA("${SERVEUR}${quoi}?format=csv&nombres=virgule&cle=${e.cle}")`;
const FEUILLES = [['ventes', 'My sales'], ['articles', 'My stock'], ['resume', 'Month by month']];
const jour = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
function agirHtml() {
  if (!A?.dispo) return '';
  if (!A.cle) return `<h3 class="rg-st">Let an AI or a tool act</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Action key</b><small>With it, Claude, ChatGPT or your tool can read your conversations, reply, change a price, create and publish a listing. It can never touch your money.</small></span><button type="button" class="btn primary" data-api="agirCreer">Create</button></div></div>`;
  return `<h3 class="rg-st">Let an AI or a tool act</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Action key</b><small>${A.erreur ? `<i class="pt"></i>${esc(A.erreur)}` : `${esc(A.cle.slice(0, 8))}…${esc(A.cle.slice(-4))}. It works until ${jour(A.fin)}. Keep it to yourself.`}</small></span>${A.erreur ? '' : '<button type="button" class="btn" data-api="agirCopier">Copy</button>'}<button type="button" class="btn" data-api="agirChanger">${A.erreur ? 'Create another one' : 'Change'}</button></div>
      ${A.erreur ? '' : `<div class="rg-r"><span class="rg-t"><b>Connect your AI</b><small>Claude, ChatGPT, Claude Code or any other AI that accepts an MCP server.</small></span><button type="button" class="btn primary" data-api="brancher">See how</button></div>`}</div>
    <p class="rg-tout"><button type="button" class="vf-lien" data-api="agirSupprimer">Delete the action key</button></p>`;
}
function prevenirHtml() {
  if (!C?.dispo) return '';
  return `<h3 class="rg-st">Notify a tool at every sale</h3><div class="rg-carte">${C.liste.map(c => `<div class="rg-r"><span class="rg-t"><b>${esc(new URL(c.url).hostname)}</b><small>${c.erreur ? `<i class="pt"></i>${esc(c.erreur)}` : c.dernier ? `<i class="pt ok"></i>Last sale sent ${ilya(c.dernier)}.` : 'ICE will send your next sale there.'}</small></span><span class="rg-c"><button type="button" class="vf-lien" data-api="crEssai" data-id="${esc(c.id)}">Test</button><button type="button" class="vf-lien" data-api="crSecret" data-id="${esc(c.id)}">Copy the secret</button><button type="button" class="vf-lien" data-api="crRetirer" data-id="${esc(c.id)}">Remove</button></span></div>`).join('')}
    ${C.liste.length < 3 ? `<div class="rg-r"><span class="rg-t"><b>${C.liste.length ? 'Another address' : 'A web address'}</b><small>For Make, Zapier, n8n or your own site. ICE sends the item, its price and your profit, never the buyer.</small></span><button type="button" class="btn" data-api="crAjouter">Add</button></div>` : ''}</div>`;
}
function ajouter() {
  const v = modal({ titre: 'Notify an address', classe: 'petite fc-moi', corps: '<label>Web address<input id="crU" type="url" autocomplete="off" spellcheck="false" placeholder="https://…"></label><p class="muted">ICE sends it a message at every new sale. The secret, which you copy next, lets your tool check that the message really comes from ICE.</p><p id="crE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="crO">Add</button>' });
  const i = v.$('#crU'), b = v.$('#crO'); i.focus(); i.onkeydown = x => { if (x.key === 'Enter') b.click(); };
  b.onclick = async () => { b.disabled = true; const r = await send({ type: 'crochetAjouter', url: i.value }).catch(x => ({ error: x.message })); b.disabled = false; if (!r?.ok) { v.$('#crE').textContent = r?.error || 'That didn\'t work. Try again.'; return; } v.fermer(); toast('Address added. Click “Test” to check it.'); lire().catch(console.error); };
}
const PAS = {
  claude: ['Claude', 'Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">Claude\'s connectors</a>, then “Add custom connector”.', 'Name it ICE and paste the address above. If it asks how to connect, choose “Sign in now” and “Register automatically”.', 'Click “Connect”. An ICE page opens: paste your action key there.'],
  chatgpt: ['ChatGPT', 'Open <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener">ChatGPT\'s plugins</a>, click “+”, then “Add custom MCP server”.', 'Name it ICE, paste the address above and choose “OAuth”.', 'An ICE page opens: paste your action key there. Depending on your plan, ChatGPT may not show this menu.'],
};
function brancher() {
  const v = modal({ titre: 'Connect your AI', classe: 'petite fc-moi', corps: `<label>Address to give your AI<input id="brU" readonly value="${esc(A.mcp)}"></label><p class="br-b"><button type="button" class="btn" id="brA">Copy the address</button><button type="button" class="btn" id="brC">Copy the action key</button></p>
    ${Object.values(PAS).map(([n, ...l]) => `<h3 class="rg-st">${n}</h3><ol class="dc-e">${l.map(x => `<li>${x}</li>`).join('')}</ol>`).join('')}
    <h3 class="rg-st">Claude Code</h3><p class="br-b"><button type="button" class="btn" id="brT">Copy the command</button></p>
    <p class="muted">Then ask “Show me my Vinted conversations”. Your AI will read your conversations: keep approving every message yourself, because a buyer could write a message designed to trick it.</p>` });
  v.$('#brA').onclick = () => copier(A.mcp, 'Address copied.'); v.$('#brC').onclick = () => copier(A.cle, 'Key copied. Paste it only on the ICE page.');
  v.$('#brT').onclick = () => copier(`claude mcp add --transport http ice ${A.mcp} --header "Authorization: Bearer ${A.cle}"`, 'Command copied. It contains your key.');
}
function dessiner() {
  const z = $('#apiCorps'); if (!z) return;
  const h = !e?.cle ? `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>See your numbers elsewhere</b><small>In Google Sheets, a dashboard or your own tool. It can read, never publish or edit.</small></span><button type="button" class="btn primary" data-api="creer">Create my key</button></div></div>
    <p class="muted">With a key, ICE keeps an encrypted copy of your listings, sales and profits on its server. Buyers' names and your messages are not in it. Delete the key and the copy is erased. <a href="${DOC}" target="_blank" rel="noopener">Documentation</a></p>`
    : `<div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Your key</b><small>${esc(e.cle.slice(0, 8))}…${esc(e.cle.slice(-4))}. Anyone with this key can see your numbers.</small></span><button type="button" class="btn primary" data-api="copier">Copy</button></div>
      <div class="rg-r"><span class="rg-t"><b>Your data</b><small>${e.erreur ? `<i class="pt"></i>Not sent: ${esc(e.erreur)}` : `<i class="pt ok"></i>Sent ${ilya(e.envoye)}. ICE refreshes them while your Chrome is open.`}</small></span><button type="button" class="btn" data-api="envoyer">Refresh</button></div></div>
    <h3 class="rg-st">In Google Sheets</h3><div class="rg-carte">${FEUILLES.map(([q, n]) => `<div class="rg-r"><span class="rg-t"><b>${n}</b></span><button type="button" class="btn" data-api="feuille" data-q="${q}">Copy the formula</button></div>`).join('')}</div>
    <p class="muted">Paste the formula in an empty cell and click “Allow access” if Google asks. The formula contains your key, so don't share that sheet.</p>
    <h3 class="rg-st">In another tool</h3><div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>Documentation</b><small>Addresses, filters and examples to copy.</small></span><a class="btn" href="${DOC}" target="_blank" rel="noopener">Open</a></div>
      <div class="rg-r"><span class="rg-t"><b>Documentation for an AI</b><small>All the documentation in one click, to paste into ChatGPT or Claude. Your key is not in it.</small></span><button type="button" class="btn" data-api="ia">Copy everything for the AI</button></div></div>${agirHtml()}${prevenirHtml()}
    <p class="rg-tout"><button type="button" class="vf-lien" data-api="supprimer">${A?.cle ? 'Delete both keys' : 'Delete the key'}</button></p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function lire() {
  const avant = apiPrete(), r = await send({ type: 'apiEtat' }); e = r?.ok ? r : null;
  [A, C] = e?.cle ? await Promise.all(['agirEtat', 'crochetsEtat'].map(type => send({ type }).then(x => x?.ok ? x : null, () => null))) : [null, null]; dessiner(); if (apiPrete() !== avant) dispatchEvent(new Event('ice-api'));
}
const copier = async (t, bien) => { try { await navigator.clipboard.writeText(t); toast(bien); } catch { toast('Chrome couldn\'t copy. Click on the page and try again.'); } };
const rate = r => esc(r?.error || 'That didn\'t work. Try again.');
const FAIRE = {
  agirCreer: async () => { const r = await send({ type: 'agirCreer' }); toast(r?.ok ? 'Your action key is ready.' : rate(r)); },
  agirCopier: () => copier(A.cle, 'Key copied. Keep it to yourself.'),
  agirChanger: async () => { if (!A.erreur && !await demander('Change the action key?', 'The old one stops right away. You will need to reconnect your AI and tools with the new one.', 'Change', 'Cancel')) return; await FAIRE.agirCreer(); },
  agirSupprimer: async () => { if (!await demander('Delete the action key?', 'Your AI and tools won\'t be able to do anything in ICE any more. Your read key stays.', 'Delete', 'Cancel', true)) return; const r = await send({ type: 'agirSupprimer' }); toast(r?.ok ? 'Action key deleted.' : rate(r)); },
  brancher, crAjouter: ajouter,
  crEssai: async b => { const r = await send({ type: 'crochetEssai', id: b.dataset.id }); toast(r?.ok ? 'Test message received by your tool.' : rate(r)); },
  crSecret: b => copier(C.liste.find(c => c.id === b.dataset.id)?.secret || '', 'Secret copied.'),
  crRetirer: async b => { if (!await demander('Remove this address?', 'ICE will stop notifying it of your sales.', 'Remove', 'Cancel')) return; const r = await send({ type: 'crochetRetirer', id: b.dataset.id }); toast(r?.ok ? 'Address removed.' : rate(r)); },
  creer: async () => { const r = await send({ type: 'apiCreer' }); toast(r?.ok ? 'Your key is ready.' : esc(r?.error || 'That didn\'t work. Try again.')); },
  copier: () => copier(e.cle, 'Key copied. Keep it to yourself.'),
  feuille: b => copier(formule(b.dataset.q), 'Formula copied. Paste it in an empty Google Sheets cell.'),
  ia: async () => { let t = ''; try { const r = await fetch(DOC + 'doc.md'); if (r.ok) t = await r.text(); } catch {} if (!t) return toast('The documentation won\'t load. Try again.'); await copier(t, 'Documentation copied. Paste it into your AI and tell it what you want to do.'); },
  envoyer: async () => { const r = await send({ type: 'apiEnvoyer' }); toast(r?.ok ? 'Your data is up to date.' : esc(r?.error || 'That didn\'t work. Try again.')); },
  supprimer: async () => {
    if (!await demander('Delete the key?', 'The tools using it won\'t see anything any more. The copy of your data is erased from the server.' + (A?.cle ? ' Your action key stops too.' : ''), 'Delete', 'Cancel', true)) return;
    const r = await send({ type: 'apiSupprimer' }); toast(r?.ok ? 'Key deleted.' : esc(r?.error || 'That didn\'t work. Try again.'));
  },
};
export const ouvrirApi = () => lire().catch(console.error);
export function initApi() {
  $('#apiCorps').onclick = async ev => { const b = ev.target.closest('[data-api]'); if (!b || occupe) return; occupe = true; b.disabled = true; try { await FAIRE[b.dataset.api](b); await lire(); } finally { occupe = false; b.disabled = false; } };
  if (window.iceSite?.ext) lire().catch(console.error);
}
