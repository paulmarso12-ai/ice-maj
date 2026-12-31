// Site ICE : « Demander plus de temps » pour envoyer un colis (extension 8.9.6). La personne choisit et envoie ; ICE fait la demande sur Vinted, l'acheteur accepte ou non.
import { S, sauver } from './v7/etat.js';
import { esc, modal, toast, send } from './v7/ui.js';
import { auMoins } from './dressing.js';
import { venteSuivie, lireColis } from './colis.js';
const site = window.iceSite, $ = s => document.querySelector(s), suivis = new Map(), LIMITE = 250;
const MESSAGE = 'Bonjour, j\'ai besoin d\'un peu plus de temps pour envoyer votre colis. Merci beaucoup pour votre patience !';
export const tempsPret = () => !!site.ext && auMoins('8.9.6');
const message = () => S().prolongerMessage ?? MESSAGE, jours = () => Number(S().prolongerJours) === 5 ? 5 : 3;
const etatDe = (tid, v) => { const a = suivis.get(tid), b = v?.prolongation; return !a ? b : !b ? a : (b.at || 0) > (a.at || 0) || (b.at === a.at && a.etat === 'en cours') ? b : a; };
const TEXTES = { 'en cours': () => 'Demande en cours…', 'envoyée': () => 'Demande envoyée, l\'acheteur doit accepter', 'acceptée': () => 'Délai prolongé', 'refusée': () => 'Refusée par l\'acheteur', 'annulée': () => 'Demande annulée', 'échec': p => `La demande n'est pas partie${p.raison ? ' : ' + esc(p.raison) : ''}`, 'à vérifier': () => 'À vérifier dans la conversation Vinted' };
const FINIS = ['en cours', 'envoyée', 'acceptée', 'à vérifier'];
// Sous la date limite d'un colis : l'état de la demande, et le bouton quand il a du sens
export function ligneTemps(tid) {
  tid = String(tid || ''); const v = tempsPret() && venteSuivie(tid); if (!v) return '';
  const p = etatDe(tid, v), t = p && Object.hasOwn(TEXTES, p.etat) ? TEXTES[p.etat](p) : '', mal = ['refusée', 'échec', 'à vérifier'].includes(p?.etat);
  return (t ? `<small class="${mal ? 'vieux' : p.etat === 'acceptée' ? 'plus' : ''}">${t}</small>` : '') + (v.peutProlonger && v.conv && !FINIS.includes(p?.etat) ? `<button type="button" class="vf-lien en-t" data-b="temps" data-tid="${esc(tid)}">Demander plus de temps</button>` : '');
}
const dire = () => dispatchEvent(new Event('ice-colis'));
// Toutes les 5 secondes, 3 minutes au plus
async function suivre(tid) {
  for (let k = 0; k < 36; k++) {
    await new Promise(r => setTimeout(r, 5000)); const r = await send({ type: 'prolongationsLire' }), p = r?.ok && r.prolongations?.[tid];
    if (!p || p.etat === 'en cours') continue;
    suivis.set(tid, p); dire(); if (Object.hasOwn(TEXTES, p.etat)) toast(p.etat === 'envoyée' ? 'Demande envoyée. L\'acheteur doit accepter.' : TEXTES[p.etat](p)); return void lireColis('ventes', { age: 0 });
  }
  suivis.delete(tid); dire(); lireColis('ventes', { age: 0 });
}
export function demanderTemps(tid) {
  const x = venteSuivie(tid); if (!x) return; let n = jours();
  const v = modal({ titre: 'Demander plus de temps', classe: 'petite', corps: `<p>Pour <b>${esc(x.titre || 'ce colis')}</b>. Le délai change seulement si l'acheteur accepte.</p>
    <div class="chips one" role="group" aria-label="Temps en plus">${[3, 5].map(k => `<button type="button" data-j="${k}" class="${k === n ? 'on' : ''}" aria-pressed="${k === n}">${k} jours ouvrés</button>`).join('')}</div>
    <label class="pt-ms">Message à l'acheteur (facultatif)<textarea id="ptM" rows="3" maxlength="${LIMITE}">${esc(message().slice(0, LIMITE))}</textarea></label><p class="err" id="ptE" role="alert"></p>`,
  pied: '<button type="button" class="btn primary" id="ptO">Envoyer la demande</button>' });
  v.$('.chips').onclick = e => { const b = e.target.closest('[data-j]'); if (!b) return; n = Number(b.dataset.j); v.$$('[data-j]').forEach(y => { y.classList.toggle('on', y === b); y.setAttribute('aria-pressed', String(y === b)); }); };
  v.$('#ptO').onclick = async e => {
    e.target.disabled = true; const r = await send({ type: 'prolongerEnvoi', tid: String(tid), conv: x.conv, jours: n, message: v.$('#ptM').value.trim(), titre: x.titre || '' });
    if (!r?.ok) { e.target.disabled = false; v.$('#ptE').textContent = r?.error || 'Ça n\'a pas marché. Réessaie.'; return; }
    v.fermer(); suivis.set(String(tid), { etat: 'en cours', jours: n, at: Date.now() }); dire(); toast('ICE envoie ta demande. Garde Chrome ouvert.'); suivre(String(tid));
  };
}
// ---------- Réglage (Messages › Merci, avis, réponses) : éteint au départ ----------
function dessiner() {
  const z = $('#rgTemps'); if (!z) return; const m = !tempsPret(); if (z.hidden !== m) z.hidden = m; if (m || z.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
  const a = !!S().prolongerAuto, h = `<h3 class="rg-st">Quand tu n'as pas encore envoyé</h3><div class="rg-carte"><label class="rg-r"><span class="rg-t"><b>Demander plus de temps tout seul</b><small>La veille de la date limite, une seule fois par colis.</small></span><input type="checkbox" class="sw" data-pt="auto" ${a ? 'checked' : ''}></label>${a ? `
    <div class="rg-r"><span class="rg-t"><b>Temps demandé</b></span><span class="chips one" role="group" aria-label="Temps demandé">${[3, 5].map(k => `<button type="button" data-j="${k}" class="${k === jours() ? 'on' : ''}" aria-pressed="${k === jours()}">${k} jours ouvrés</button>`).join('')}</span></div>
    <label class="rg-r col"><span class="rg-t"><b>Message à l'acheteur</b></span><textarea data-pt="message" rows="2" maxlength="${LIMITE}">${esc(message())}</textarea></label>` : ''}</div>`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
export function initTemps() {
  const z = $('#rgTemps'); if (!z) return; dessiner();
  z.addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (b) { sauver({ prolongerJours: Number(b.dataset.j) }); dessiner(); } });
  z.addEventListener('change', e => { e.stopPropagation(); const k = e.target.dataset.pt; if (k === 'auto') sauver({ prolongerAuto: e.target.checked }); else if (k === 'message') sauver({ prolongerMessage: e.target.value.trim() }); dessiner(); });
  z.addEventListener('input', e => e.stopPropagation());
}
