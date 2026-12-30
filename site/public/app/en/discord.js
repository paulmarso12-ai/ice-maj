// Réglages › Discord : ICE écrit dans les salons de la personne, un salon par type d'action. Elle colle l'adresse du webhook ; l'extension
// la garde et envoie. Le site ne la reçoit jamais, seulement son nom. Rien ne s'affiche si l'extension ne connaît pas Discord.
import { esc, modal, toast, send, demander } from './v7/ui.js';
const $ = s => document.querySelector(s); let E = null, occupe = false;
export const discordPret = () => !!E?.dispo;
const TYPES = [['Listings', [['publication', 'Listings published'], ['republication', 'Relistings'], ['baisse', 'Price drops'], ['stock', 'Automatic stock'], ['retrait', 'Removals from other sites', 'After a sale on Vinted, Leboncoin or eBay.']]],
  ['Sales', [['ventes', 'Sales'], ['bordereaux', 'Shipping labels downloaded'], ['apresvente', 'After the sale', 'Thank-yous, review requests and cancelled sales.']]],
  ['Messages', [['favoris', 'Messages to people who favourite'], ['nego', 'Negotiation', 'Accepted offers, proposed prices and follow-ups.'], ['reponses', 'Replies', 'Replies sent and those waiting for you.']]],
  ['To watch', [['problemes', 'Problems', 'Listing not published, message not sent, item sold twice.']]]];
const nomDe = k => k === 'defaut' ? 'Your channel' : TYPES.flatMap(x => x[1]).find(x => x[0] === k)[1];
const relie = () => !!E && (!!E.defaut || Object.values(E.types).some(t => t.salon));
function ligne([k, nom, aide]) {
  const t = E.types[k], ou = t.mort ? '<i class="pt" style="background:var(--bad,#e5736b)"></i>Channel deleted on Discord' : t.salon ? esc(t.salon) : E.defaut ? '' : 'No channel';
  return `<div class="rg-r"><span class="rg-t"><b>${nom}</b>${aide || ou ? `<small>${[aide, ou].filter(Boolean).join(' ')}</small>` : ''}</span><span class="rg-c"><button type="button" class="vf-lien" data-x="salon" data-k="${k}">${t.salon ? 'Change' : E.defaut ? 'Another channel' : 'Choose a channel'}</button><input type="checkbox" class="sw" data-on="${k}" ${t.on ? 'checked' : ''} aria-label="${nom}"></span></div>`;
}
function dessiner() {
  const z = $('#discordCorps'); if (!z || !E) return; const d = E.defaut;
  const h = `<p class="muted">ICE writes in your Discord server what it does for you, as it happens.</p>
    <div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>${d ? esc(d.nom) : 'Your channel'}</b><small>${d ? d.mort ? '<i class="pt" style="background:var(--bad,#e5736b)"></i>Channel deleted on Discord. Connect it again.' : '<i class="pt ok"></i>Connected. Everything arrives here, except what you send elsewhere.' : 'Connect a channel to receive everything in one place.'}</small></span><span class="rg-c">${d ? '<button type="button" class="btn" data-x="essai" data-k="defaut">Test</button><button type="button" class="btn" data-x="salon" data-k="defaut">Change</button>' : '<button type="button" class="btn primary" data-x="salon" data-k="defaut">Connect a channel</button>'}</span></div></div>
    ${E.erreur ? `<p class="err" role="alert">${esc(E.erreur)}</p>` : ''}
    ${TYPES.map(([g, l]) => `<h3 class="rg-st">${g}</h3><div class="rg-carte">${l.map(ligne).join('')}</div>`).join('')}
    <p class="muted">Buyers' names and their messages are never sent to Discord. These settings apply to this Chrome profile.</p>
    ${d ? '<p class="rg-tout"><button type="button" class="vf-lien" data-x="retirer" data-k="defaut">Remove this channel</button></p>' : ''}`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function lire() { const avant = discordPret(), r = await send({ type: 'discordEtat' }).catch(() => null); E = r?.ok && r.dispo ? r : null; dessiner(); if (discordPret() !== avant) dispatchEvent(new Event('ice-api')); }
function salon(k) {
  const deja = k !== 'defaut' && E.types[k].salon;
  const v = modal({ titre: k === 'defaut' ? 'Connect a Discord channel' : `Channel for “${nomDe(k)}”`, classe: 'petite fc-moi', corps: `<ol class="dc-e"><li>On Discord, open the channel settings (the cog next to its name).</li><li>Go to Integrations, then Webhooks, then “New Webhook”.</li><li>Click “Copy Webhook URL” and paste it here.</li></ol><label>Webhook address<input id="dcU" type="password" autocomplete="off" spellcheck="false" placeholder="https://discord.com/api/webhooks/…"></label><p class="muted">Keep this address to yourself: anyone who has it can write in your channel. It stays in this Chrome.</p><p id="dcE" class="err" role="alert"></p>`, pied: `${deja ? `<button type="button" class="btn" id="dcR">${E.defaut ? 'Use the shared channel again' : 'Remove this channel'}</button>` : ''}<button type="button" class="btn primary" id="dcO">Connect</button>` });
  const i = v.$('#dcU'), b = v.$('#dcO'), e = v.$('#dcE'); i.focus(); i.onkeydown = x => { if (x.key === 'Enter') b.click(); };
  b.onclick = async () => {
    if (!i.value.trim()) { e.textContent = 'Paste the webhook address.'; return i.focus(); }
    e.textContent = ''; b.disabled = true; b.textContent = 'Checking…';
    const r = await send({ type: 'discordRelier', quoi: k, url: i.value }).catch(x => ({ error: x.message })); b.disabled = false; b.textContent = 'Connect';
    if (!r?.ok) { e.textContent = r?.error || 'That didn\'t work. Try again.'; return; }
    E = r; v.fermer(); dessiner(); const t = await send({ type: 'discordEssai', quoi: k }).catch(() => null); if (t?.ok) E = t; dessiner(); toast(t?.ok ? 'Channel connected. ICE has just written a message there.' : esc(t?.error || 'Channel connected.'));
  };
  if (deja) v.$('#dcR').onclick = async () => { const r = await send({ type: 'discordRetirer', quoi: k }); if (r?.ok) E = r; v.fermer(); dessiner(); toast('Done.'); };
}
async function agir(b) {
  const { x, k } = b.dataset; if (x === 'salon') return salon(k);
  if (x === 'retirer' && !await demander('Remove this channel?', 'ICE will stop writing there. Channels chosen for a single action stay connected.', 'Remove', 'Cancel')) return;
  const r = await send({ type: x === 'essai' ? 'discordEssai' : 'discordRetirer', quoi: k }).catch(e => ({ error: e.message }));
  if (r?.ok) E = r; else await lire(); dessiner(); toast(r?.ok ? x === 'essai' ? 'Message sent. Check your channel.' : 'Channel removed.' : esc(r?.error || 'That didn\'t work. Try again.'));
}
export const ouvrirDiscord = () => lire().catch(console.error);
export function initDiscord() {
  const z = $('#discordCorps');
  z.onclick = async e => { const b = e.target.closest('[data-x]'); if (!b || occupe) return; occupe = true; try { await agir(b); } finally { occupe = false; } };
  z.onchange = async e => { const k = e.target.dataset.on; if (!k) return; const r = await send({ type: 'discordRegler', quoi: k, on: e.target.checked }).catch(() => null); if (r?.ok) E = r; else { e.target.checked = !e.target.checked; toast('That didn\'t work. Try again.'); } if (r?.ok && !relie() && e.target.checked) toast('Connect a channel first.'); dessiner(); };
  if (window.iceSite?.ext) lire().catch(console.error);
}
