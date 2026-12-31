// Crédit Google du propriétaire d'ICE (serveur v1.8). Google ne donne pas le solde à un programme : la personne le recopie, le serveur en retire
// le prix de chaque demande. Le serveur n'envoie ces chiffres qu'à ses propres ICE : pour tous les autres, rien ne s'affiche.
import { esc, euro, modal, toast } from './v7/ui.js';
import { C } from './v7/etat.js';
import { etatServeur, urlServeur, enTetesServeur } from './lib/serveur.js';
const GOOGLE = 'https://aistudio.google.com/billing';
let s = null;
const poser = x => { const avant = JSON.stringify(s); s = x || null; document.body.classList.toggle('avec-credit', !!s); if (JSON.stringify(s) !== avant) dispatchEvent(new Event('ice-credit')); };
export const lireCredit = (frais = false) => etatServeur(C.ctx.settings, { frais }).then(e => poser(e?.solde)).catch(() => {});
const reste = () => `about ${euro(s.reste)}`;
// Une ligne dans « À faire », seulement quand il y a quelque chose à faire
export const aFaireCredit = () => !s || s.niveau === 'ok' ? [] : [[1, s.niveau === 'vide' ? 'Google credit used up: ICE\'s AI has stopped' : s.niveau === 'bas' ? `Google credit almost used up <small>${reste()}</small>` : 'Enter your Google credit to be warned before it runs out', s.niveau === 'inconnu' ? 'Enter' : 'Top up', 'credit']];
const etat = () => s.niveau === 'vide' ? 'Google is refusing requests: the credit is used up.' : !s.connu ? 'ICE doesn\'t know your balance yet.' : `${reste()} left.`;
export async function voirCredit() {
  await lireCredit(true); if (!s) return toast('The ICE server isn\'t responding. Try again.');
  const v = modal({ titre: 'Google credit', classe: 'petite', corps: `<p><b>${etat()}</b></p>
    <p>Google doesn't let ICE read this balance. ICE estimates it from the price of each request and warns you when about ${euro(s.seuil)} is left.</p>
    <p><a href="${GOOGLE}" target="_blank" rel="noopener">Open Google's page</a></p>
    <div class="vt-f"><label>Balance shown by Google <span class="saisie"><input id="crS" inputmode="decimal" placeholder="5,00"> €</span></label></div><p class="err" id="crE" role="alert"></p>`,
  pied: '<button type="button" class="btn primary" id="crO">Save</button>' });
  const i = v.$('#crS'), b = v.$('#crO'), e = v.$('#crE');
  i.onkeydown = x => { if (x.key === 'Enter') b.click(); }; i.oninput = () => { e.textContent = ''; };
  b.onclick = async () => {
    const t = i.value.replace(/[\s\u00a0\u202f€]/g, '').replace(/[−–]/g, '-').replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) { e.textContent = 'Enter the balance shown by Google, for example 5.00.'; return i.focus(); }
    e.textContent = ''; b.disabled = true;
    try {
      const r = await fetch(urlServeur(C.ctx.settings) + '/v1/credit', { method: 'POST', headers: { ...await enTetesServeur(), 'content-type': 'application/json' }, body: JSON.stringify({ solde: Number(t) }) }), j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message); await lireCredit(true); v.fermer(); toast('Balance saved.');
    } catch (x) { b.disabled = false; e.textContent = 'That didn\'t work. Try again.'; }
  };
}
export function initCredit() {
  setTimeout(() => lireCredit(), 1500);
  chrome.storage.onChanged.addListener((ch, z) => { if (z === 'local' && ch.iceServeurEtat?.newValue?.data) poser(ch.iceServeurEtat.newValue.data.solde); });
}
