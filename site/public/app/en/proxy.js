// Proxy du compte Vinted de ce Chrome (Réglages › Comptes Vinted). La personne colle le sien ; l'extension l'essaie, le relie et garde
// les identifiants : le site ne les reçoit jamais. Rien ne s'affiche tant que l'extension ne répond pas dispo:true à proxyEtat.
import { esc, modal, toast, send, demander, ilya } from './v7/ui.js';
const $ = s => document.querySelector(s), site = window.iceSite; let E = null;
async function lire() { if (!site.ext) return; const r = await send({ type: 'proxyEtat' }).catch(() => null); E = r?.ok && r.dispo ? r : null; dessiner(); }
function dessiner() {
  const z = $('#monProxy'); if (!z) return; z.hidden = !E; if (!E) return; const p = E.proxy;
  const ligne = !p ? '<span class="rg-t"><b>No proxy</b><small>Vinted goes through your normal connection.</small></span><span class="rg-c"><button type="button" class="btn primary" data-x="ajouter">Add</button></span>'
    : `<span class="rg-t"><b>${esc(p.hote)}:${esc(String(p.port))}</b><small><i class="pt${p.panne ? '" style="background:var(--bad,#e5736b)' : ' ok'}"></i>${p.panne ? esc(p.panne) + ' Vinted no longer opens in this Chrome.' : `Working, ${esc(p.pays)}, address ${esc(p.ip)}, tested ${ilya(p.verifieAt)}`}</small></span><span class="rg-c"><button type="button" class="btn" data-x="tester">Test</button><button type="button" class="btn" data-x="ajouter">Replace</button></span>`;
  const h = `<h3 class="rg-st">Proxy for this account</h3><div class="rg-carte"><div class="rg-r">${ligne}</div></div>${p ? '<p class="rg-tout"><button type="button" class="vf-lien" data-x="retirer">Remove the proxy</button></p>' : ''}<p class="muted">Only Vinted goes through the proxy, in this Chrome profile. A proxy doesn't stop Vinted from blocking an account.</p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
function ajouter() {
  const v = modal({ titre: E.proxy ? 'Replace the proxy' : 'Add a proxy', classe: 'petite fc-moi', corps: '<p>Paste the proxy bought from your provider. It must be in France. You can paste several, one per line: ICE keeps the first one that works.</p><label>Proxy<textarea id="pxT" rows="4" autocomplete="off" spellcheck="false" placeholder="address:port:username:password"></textarea></label><p class="muted">The password stays in this Chrome. ICE only sends it to the proxy.</p><p id="pxE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="pxO">Test and connect</button>' });
  const t = v.$('#pxT'), b = v.$('#pxO'), e = v.$('#pxE'); t.focus();
  b.onclick = async () => {
    if (!t.value.trim()) { e.textContent = 'Paste at least one proxy.'; return t.focus(); }
    e.textContent = ''; b.disabled = true; b.textContent = 'Testing…';
    const r = await send({ type: 'proxyAjouter', texte: t.value }).catch(x => ({ error: x.message })); b.disabled = false; b.textContent = 'Test and connect';
    if (!r?.ok) { e.innerHTML = [r?.error || 'That didn\'t work. Try again.', ...(r?.rates?.length > 1 ? r.rates.map(x => `Line ${x.ligne}: ${x.raison}`) : [])].map(esc).join('<br>'); return; }
    v.fermer(); E = r; dessiner(); toast(`Proxy connected${r.rates?.length ? ` (line ${r.ligne})` : ''}. Reload your open Vinted pages.`);
  };
}
async function agir(b) {
  const x = b.dataset.x; if (x === 'ajouter') return ajouter();
  if (x === 'retirer' && !await demander('Remove the proxy?', 'Vinted goes back to your normal connection in this Chrome.', 'Remove', 'Cancel')) return;
  b.disabled = true; const r = await send({ type: x === 'tester' ? 'proxyVerifier' : 'proxyRetirer' }).catch(e => ({ error: e.message })); b.disabled = false;
  if (!r?.ok) return toast(esc(r?.error || 'That didn\'t work. Try again.'));
  E = r; dessiner(); toast(x === 'retirer' ? 'Proxy removed.' : r.panne ? esc(r.panne) : 'The proxy works.');
}
export function initProxy() {
  const z = document.createElement('div'); z.id = 'monProxy'; z.hidden = true; ($('#mesComptes') || $('#carteCompte')).after(z);
  z.onclick = e => { const b = e.target.closest('[data-x]'); if (b) agir(b); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) lire(); });
  chrome.runtime.onMessage.addListener(m => { if (m?.type === 'refresh') lire(); });
  lire();
}
