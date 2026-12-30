// Réglages › Discord : ICE écrit dans les salons de la personne, un salon par type d'action. Elle colle l'adresse du webhook ; l'extension
// la garde et envoie. Le site ne la reçoit jamais, seulement son nom. Rien ne s'affiche si l'extension ne connaît pas Discord.
import { esc, modal, toast, send, demander } from './v7/ui.js';
const $ = s => document.querySelector(s); let E = null, occupe = false;
export const discordPret = () => !!E?.dispo;
const TYPES = [['Annonces', [['publication', 'Mises en ligne'], ['republication', 'Republications'], ['baisse', 'Baisses de prix'], ['stock', 'Stock automatique'], ['retrait', 'Retraits des autres sites', 'Après une vente sur Vinted, Leboncoin ou eBay.']]],
  ['Ventes', [['ventes', 'Ventes'], ['bordereaux', 'Bordereaux téléchargés'], ['apresvente', 'Après la vente', 'Mercis, demandes d\'avis et ventes annulées.']]],
  ['Messages', [['favoris', 'Messages aux favoris'], ['nego', 'Négociation', 'Offres acceptées, prix proposés et relances.'], ['reponses', 'Réponses', 'Les réponses envoyées et celles qui t\'attendent.']]],
  ['À surveiller', [['problemes', 'Problèmes', 'Annonce pas publiée, message pas envoyé, article vendu deux fois.']]]];
const nomDe = k => k === 'defaut' ? 'Ton salon' : TYPES.flatMap(x => x[1]).find(x => x[0] === k)[1];
const relie = () => !!E && (!!E.defaut || Object.values(E.types).some(t => t.salon));
function ligne([k, nom, aide]) {
  const t = E.types[k], ou = t.mort ? '<i class="pt" style="background:var(--bad,#e5736b)"></i>Salon supprimé sur Discord' : t.salon ? esc(t.salon) : E.defaut ? '' : 'Pas de salon';
  return `<div class="rg-r"><span class="rg-t"><b>${nom}</b>${aide || ou ? `<small>${[aide, ou].filter(Boolean).join(' ')}</small>` : ''}</span><span class="rg-c"><button type="button" class="vf-lien" data-x="salon" data-k="${k}">${t.salon ? 'Changer' : E.defaut ? 'Autre salon' : 'Choisir un salon'}</button><input type="checkbox" class="sw" data-on="${k}" ${t.on ? 'checked' : ''} aria-label="${nom}"></span></div>`;
}
function dessiner() {
  const z = $('#discordCorps'); if (!z || !E) return; const d = E.defaut;
  const h = `<p class="muted">ICE écrit dans ton serveur Discord ce qu'il fait pour toi, au moment où ça arrive.</p>
    <div class="rg-carte"><div class="rg-r"><span class="rg-t"><b>${d ? esc(d.nom) : 'Ton salon'}</b><small>${d ? d.mort ? '<i class="pt" style="background:var(--bad,#e5736b)"></i>Salon supprimé sur Discord. Relie-le à nouveau.' : '<i class="pt ok"></i>Relié. Tout arrive ici, sauf ce que tu envoies ailleurs.' : 'Relie un salon pour tout recevoir au même endroit.'}</small></span><span class="rg-c">${d ? '<button type="button" class="btn" data-x="essai" data-k="defaut">Essayer</button><button type="button" class="btn" data-x="salon" data-k="defaut">Changer</button>' : '<button type="button" class="btn primary" data-x="salon" data-k="defaut">Relier un salon</button>'}</span></div></div>
    ${E.erreur ? `<p class="err" role="alert">${esc(E.erreur)}</p>` : ''}
    ${TYPES.map(([g, l]) => `<h3 class="rg-st">${g}</h3><div class="rg-carte">${l.map(ligne).join('')}</div>`).join('')}
    <p class="muted">Les noms des acheteurs et leurs messages ne sont jamais envoyés à Discord. Ces réglages valent pour ce profil Chrome.</p>
    ${d ? '<p class="rg-tout"><button type="button" class="vf-lien" data-x="retirer" data-k="defaut">Retirer ce salon</button></p>' : ''}`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function lire() { const avant = discordPret(), r = await send({ type: 'discordEtat' }).catch(() => null); E = r?.ok && r.dispo ? r : null; dessiner(); if (discordPret() !== avant) dispatchEvent(new Event('ice-api')); }
function salon(k) {
  const deja = k !== 'defaut' && E.types[k].salon;
  const v = modal({ titre: k === 'defaut' ? 'Relier un salon Discord' : `Salon pour « ${nomDe(k)} »`, classe: 'petite fc-moi', corps: `<ol class="dc-e"><li>Sur Discord, ouvre les paramètres du salon (la roue à côté de son nom).</li><li>Va dans Intégrations, puis Webhooks, puis « Nouveau webhook ».</li><li>Clique « Copier l'URL du webhook » et colle-la ici.</li></ol><label>Adresse du webhook<input id="dcU" type="password" autocomplete="off" spellcheck="false" placeholder="https://discord.com/api/webhooks/…"></label><p class="muted">Garde cette adresse pour toi : qui l'a peut écrire dans ton salon. Elle reste dans ce Chrome.</p><p id="dcE" class="err" role="alert"></p>`, pied: `${deja ? `<button type="button" class="btn" id="dcR">${E.defaut ? 'Remettre le salon commun' : 'Retirer ce salon'}</button>` : ''}<button type="button" class="btn primary" id="dcO">Relier</button>` });
  const i = v.$('#dcU'), b = v.$('#dcO'), e = v.$('#dcE'); i.focus(); i.onkeydown = x => { if (x.key === 'Enter') b.click(); };
  b.onclick = async () => {
    if (!i.value.trim()) { e.textContent = 'Colle l\'adresse du webhook.'; return i.focus(); }
    e.textContent = ''; b.disabled = true; b.textContent = 'Vérification…';
    const r = await send({ type: 'discordRelier', quoi: k, url: i.value }).catch(x => ({ error: x.message })); b.disabled = false; b.textContent = 'Relier';
    if (!r?.ok) { e.textContent = r?.error || 'Ça n\'a pas marché. Réessaie.'; return; }
    E = r; v.fermer(); dessiner(); const t = await send({ type: 'discordEssai', quoi: k }).catch(() => null); if (t?.ok) E = t; dessiner(); toast(t?.ok ? 'Salon relié. ICE vient d\'y écrire un message.' : esc(t?.error || 'Salon relié.'));
  };
  if (deja) v.$('#dcR').onclick = async () => { const r = await send({ type: 'discordRetirer', quoi: k }); if (r?.ok) E = r; v.fermer(); dessiner(); toast('C\'est fait.'); };
}
async function agir(b) {
  const { x, k } = b.dataset; if (x === 'salon') return salon(k);
  if (x === 'retirer' && !await demander('Retirer ce salon ?', 'ICE n\'y écrira plus. Les salons choisis pour une seule action restent reliés.', 'Retirer', 'Annuler')) return;
  const r = await send({ type: x === 'essai' ? 'discordEssai' : 'discordRetirer', quoi: k }).catch(e => ({ error: e.message }));
  if (r?.ok) E = r; else await lire(); dessiner(); toast(r?.ok ? x === 'essai' ? 'Message envoyé. Regarde ton salon.' : 'Salon retiré.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.'));
}
export const ouvrirDiscord = () => lire().catch(console.error);
export function initDiscord() {
  const z = $('#discordCorps');
  z.onclick = async e => { const b = e.target.closest('[data-x]'); if (!b || occupe) return; occupe = true; try { await agir(b); } finally { occupe = false; } };
  z.onchange = async e => { const k = e.target.dataset.on; if (!k) return; const r = await send({ type: 'discordRegler', quoi: k, on: e.target.checked }).catch(() => null); if (r?.ok) E = r; else { e.target.checked = !e.target.checked; toast('Ça n\'a pas marché. Réessaie.'); } if (r?.ok && !relie() && e.target.checked) toast('Relie d\'abord un salon.'); dessiner(); };
  if (window.iceSite?.ext) lire().catch(console.error);
}
