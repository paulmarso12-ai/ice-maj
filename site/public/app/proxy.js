// Proxy du compte Vinted de ce Chrome (Réglages › Comptes Vinted). La personne colle le sien ; l'extension l'essaie, le relie et garde
// les identifiants : le site ne les reçoit jamais. Rien ne s'affiche tant que l'extension ne répond pas dispo:true à proxyEtat.
import { esc, modal, toast, send, demander, ilya } from './v7/ui.js';
const $ = s => document.querySelector(s), site = window.iceSite; let E = null;
async function lire() { if (!site.ext) return; const r = await send({ type: 'proxyEtat' }).catch(() => null); E = r?.ok && r.dispo ? r : null; dessiner(); }
function dessiner() {
  const z = $('#monProxy'); if (!z) return; z.hidden = !E; if (!E) return; const p = E.proxy;
  const ligne = !p ? '<span class="rg-t"><b>Aucun proxy</b><small>Vinted passe par ta connexion normale.</small></span><span class="rg-c"><button type="button" class="btn primary" data-x="ajouter">Ajouter</button></span>'
    : `<span class="rg-t"><b>${esc(p.hote)}:${esc(String(p.port))}</b><small><i class="pt${p.panne ? '" style="background:var(--bad,#e5736b)' : ' ok'}"></i>${p.panne ? esc(p.panne) + ' Vinted ne s\'ouvre plus dans ce Chrome.' : `Marche, ${esc(p.pays)}, adresse ${esc(p.ip)}, testé ${ilya(p.verifieAt)}`}</small></span><span class="rg-c"><button type="button" class="btn" data-x="tester">Tester</button><button type="button" class="btn" data-x="ajouter">Remplacer</button></span>`;
  const h = `<h3 class="rg-st">Proxy de ce compte</h3><div class="rg-carte"><div class="rg-r">${ligne}</div></div>${p ? '<p class="rg-tout"><button type="button" class="vf-lien" data-x="retirer">Retirer le proxy</button></p>' : ''}<p class="muted">Seul Vinted passe par le proxy, dans ce profil Chrome. Un proxy n'empêche pas Vinted de bloquer un compte.</p>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
function ajouter() {
  const v = modal({ titre: E.proxy ? 'Remplacer le proxy' : 'Ajouter un proxy', classe: 'petite fc-moi', corps: '<p>Colle le proxy acheté chez ton fournisseur. Il doit être en France. Tu peux en coller plusieurs, un par ligne : ICE garde le premier qui marche.</p><label>Proxy<textarea id="pxT" rows="4" autocomplete="off" spellcheck="false" placeholder="adresse:port:identifiant:motdepasse"></textarea></label><p class="muted">Le mot de passe reste dans ce Chrome. ICE ne l\'envoie qu\'au proxy.</p><p id="pxE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="pxO">Tester et relier</button>' });
  const t = v.$('#pxT'), b = v.$('#pxO'), e = v.$('#pxE'); t.focus();
  b.onclick = async () => {
    if (!t.value.trim()) { e.textContent = 'Colle au moins un proxy.'; return t.focus(); }
    e.textContent = ''; b.disabled = true; b.textContent = 'Test en cours…';
    const r = await send({ type: 'proxyAjouter', texte: t.value }).catch(x => ({ error: x.message })); b.disabled = false; b.textContent = 'Tester et relier';
    if (!r?.ok) { e.innerHTML = [r?.error || 'Ça n\'a pas marché. Réessaie.', ...(r?.rates?.length > 1 ? r.rates.map(x => `Ligne ${x.ligne} : ${x.raison}`) : [])].map(esc).join('<br>'); return; }
    v.fermer(); E = r; dessiner(); toast(`Proxy relié${r.rates?.length ? ` (ligne ${r.ligne})` : ''}. Recharge tes pages Vinted ouvertes.`);
  };
}
async function agir(b) {
  const x = b.dataset.x; if (x === 'ajouter') return ajouter();
  if (x === 'retirer' && !await demander('Retirer le proxy ?', 'Vinted repasse par ta connexion normale dans ce Chrome.', 'Retirer', 'Annuler')) return;
  b.disabled = true; const r = await send({ type: x === 'tester' ? 'proxyVerifier' : 'proxyRetirer' }).catch(e => ({ error: e.message })); b.disabled = false;
  if (!r?.ok) return toast(esc(r?.error || 'Ça n\'a pas marché. Réessaie.'));
  E = r; dessiner(); toast(x === 'retirer' ? 'Proxy retiré.' : r.panne ? esc(r.panne) : 'Le proxy marche.');
}
export function initProxy() {
  const z = document.createElement('div'); z.id = 'monProxy'; z.hidden = true; ($('#mesComptes') || $('#carteCompte')).after(z);
  z.onclick = e => { const b = e.target.closest('[data-x]'); if (b) agir(b); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) lire(); });
  chrome.runtime.onMessage.addListener(m => { if (m?.type === 'refresh') lire(); });
  lire();
}
