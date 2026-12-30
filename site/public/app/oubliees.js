// Site ICE : ventes faites sur Vinted qui ne sont pas dans ICE (extension 8.9.3). La personne les ajoute ou les ignore ; rien ne part vers Vinted.
import { esc, euro, plur, modal, toast, send } from './v7/ui.js';
import { auMoins } from './dressing.js';
let l = [], lu = 0, enCours = null;
const site = window.iceSite, ps = n => plur(n, 'vente');
export const oubliees = () => l;
// vrai si la liste a changé. Une réponse perdue (lien avec l'extension coupé un instant, ICE qui redémarre) est redemandée, jamais retenue comme « rien ».
let rates = 0, relance = 0;
export function lireOubliees(age = 5 * 6e4) {
  if (!site.ext || !auMoins('8.9.3') || Date.now() - lu < age) return Promise.resolve(false);
  return enCours ||= Promise.race([send({ type: 'ventesHorsIce' }), new Promise(r => setTimeout(r, 30000))]).then(r => {
    if (!r?.ok) { if (++rates <= 6) { clearTimeout(relance); relance = setTimeout(() => dispatchEvent(new Event('ice-oubliees')), 3000 * rates); } return false; }
    lu = Date.now(); rates = 0; const avant = JSON.stringify(l); l = r.liste || []; return JSON.stringify(l) !== avant;
  }).finally(() => { enCours = null; });
}
// ICE a relu les commandes Vinted : la liste a pu changer
chrome.storage.onChanged.addListener((ch, z) => { if (z === 'local' && (ch.iceVentesVinted || ch.iceVentesIgnorees)) { lu = 0; dispatchEvent(new Event('ice-oubliees')); } });
export const bandeauOubliees = () => l.length ? `<div class="ac-c vt-enc"><span><b>${plur(l.length, 'vente Vinted n\'est pas dans ICE', 'ventes Vinted ne sont pas dans ICE')}</b><small>Ajoute-les pour que tes gains soient justes.</small></span><button type="button" class="btn primary" data-a="oubliees">Voir</button></div>` : '';
const jour = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const image = v => /^https:\/\/[\w.-]+\.vinted\.net\//.test(v.photo) ? `<img src="${esc(v.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i class="ph0"></i>';
const nom = v => v.articles.length > 1 ? plur(v.articles.length, 'article') + ' ensemble' : esc(v.titre || v.articles[0]?.titre || 'Article vendu sur Vinted');
export function voirOubliees(relu) {
  let occupe = false, change = false; const v = modal({ titre: 'Ventes à ajouter', classe: 'petite', corps: '<div id="ouC"></div>', pied: '<button type="button" class="btn primary" id="ouT"></button>', onClose: () => change && relu() });
  const dessin = () => {
    if (!l.length) return v.fermer();
    v.$('#ouC').innerHTML = `<p>Vendues sur Vinted, mais pas comptées dans ICE. Rien ne change sur Vinted.</p>${l.map(x => `<div class="va" data-tid="${esc(x.tid)}">${image(x)}<span><b>${nom(x)}</b><small>${euro(x.total)} · ${jour(x.date)}</small></span><button type="button" class="vf-lien" data-ou="non" ${occupe ? 'disabled' : ''}>Ignorer</button><button type="button" class="btn" data-ou="oui" ${occupe ? 'disabled' : ''}>Ajouter</button></div>`).join('')}`;
    const t = v.$('#ouT'); t.hidden = l.length < 2; t.disabled = occupe; t.textContent = `Tout ajouter (${l.length})`;
  };
  const faire = async (type, tids) => {
    if (occupe) return; occupe = true; dessin();
    const r = await send({ type, tids }); occupe = false;
    if (!r?.ok) { dessin(); return toast('Ça n\'a pas marché. Réessaie.'); }
    change = true; lu = 0; await lireOubliees(0); 
    if (type === 'ventesIgnorer') toast(`${ps(tids.length)} hors de tes chiffres.`, { action: 'Annuler', onAction: async () => { await send({ type, tids, remettre: true }); lu = 0; await lireOubliees(0); relu(); } });
    else toast(`Ajouté à tes ventes : ${ps(tids.length)}.${r.stock?.length ? ' Il t\'en reste en réserve : remets l\'article en vente depuis Stock.' : ''}`);
    dessin();
  };
  v.$('#ouC').onclick = e => { const b = e.target.closest('[data-ou]'); if (b) faire(b.dataset.ou === 'oui' ? 'ventesAjouter' : 'ventesIgnorer', [b.closest('[data-tid]').dataset.tid]); };
  v.$('#ouT').onclick = () => faire('ventesAjouter', l.map(x => x.tid));
  dessin();
}
