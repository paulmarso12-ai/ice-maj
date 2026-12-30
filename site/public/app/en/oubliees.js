// Site ICE : ventes faites sur Vinted qui ne sont pas dans ICE (extension 8.9.3). La personne les ajoute ou les ignore ; rien ne part vers Vinted.
import { esc, euro, plur, modal, toast, send } from './v7/ui.js';
import { auMoins } from './dressing.js';
let l = [], lu = 0, enCours = null;
const site = window.iceSite, ps = n => plur(n, "sale");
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
export const bandeauOubliees = () => l.length ? `<div class="ac-c vt-enc"><span><b>${plur(l.length, "Vinted sale is not in ICE", "Vinted sales are not in ICE")}</b><small>Add them so your earnings are right.</small></span><button type="button" class="btn primary" data-a="oubliees">View</button></div>` : '';
const jour = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const image = v => /^https:\/\/[\w.-]+\.vinted\.net\//.test(v.photo) ? `<img src="${esc(v.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i class="ph0"></i>';
const nom = v => v.articles.length > 1 ? plur(v.articles.length, "item") + ' together' : esc(v.titre || v.articles[0]?.titre || 'Item sold on Vinted');
export function voirOubliees(relu) {
  let occupe = false, change = false; const v = modal({ titre: 'Sales to add', classe: 'petite', corps: '<div id="ouC"></div>', pied: '<button type="button" class="btn primary" id="ouT"></button>', onClose: () => change && relu() });
  const dessin = () => {
    if (!l.length) return v.fermer();
    v.$('#ouC').innerHTML = `<p>Sold on Vinted, but not counted in ICE. Nothing changes on Vinted.</p>${l.map(x => `<div class="va" data-tid="${esc(x.tid)}">${image(x)}<span><b>${nom(x)}</b><small>${euro(x.total)} · ${jour(x.date)}</small></span><button type="button" class="vf-lien" data-ou="non" ${occupe ? 'disabled' : ''}>Ignore</button><button type="button" class="btn" data-ou="oui" ${occupe ? 'disabled' : ''}>Add</button></div>`).join('')}`;
    const t = v.$('#ouT'); t.hidden = l.length < 2; t.disabled = occupe; t.textContent = `Add all (${l.length})`;
  };
  const faire = async (type, tids) => {
    if (occupe) return; occupe = true; dessin();
    const r = await send({ type, tids }); occupe = false;
    if (!r?.ok) { dessin(); return toast('That didn\'t work. Try again.'); }
    change = true; lu = 0; await lireOubliees(0); 
    if (type === 'ventesIgnorer') toast(`${ps(tids.length)} left out of your numbers.`, { action: 'Cancel', onAction: async () => { await send({ type, tids, remettre: true }); lu = 0; await lireOubliees(0); relu(); } });
    else toast(`Added to your sales: ${ps(tids.length)}.${r.stock?.length ? ' You have more in reserve: put the item back on sale from Stock.' : ''}`);
    dessin();
  };
  v.$('#ouC').onclick = e => { const b = e.target.closest('[data-ou]'); if (b) faire(b.dataset.ou === 'oui' ? 'ventesAjouter' : 'ventesIgnorer', [b.closest('[data-tid]').dataset.tid]); };
  v.$('#ouT').onclick = () => faire('ventesAjouter', l.map(x => x.tid));
  dessin();
}
