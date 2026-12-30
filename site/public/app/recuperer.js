// Site ICE : « Récupérer mes annonces Vinted ». L'extension (8.3) copie tout le dressing dans le lot « Mes annonces Vinted » ;
// rien ne change sur Vinted. Le site lance, montre où ça en est, puis demande si ICE doit aussi s'en occuper.
import { C, S } from './v7/etat.js';
import { esc, plur, toast, send } from './v7/ui.js';
import { ouvrirLot } from './v7/main.js';
import { auMoins, resteACopier, relireDressing } from './dressing.js';
const $ = s => document.querySelector(s), site = window.iceSite, VU = 'ice-copie-vue';
let c = null, lance = false, charge = 0;
const pret = () => !!site.ext && auMoins('8.3');
const copiees = () => C.ctx.items.filter(i => i.origine === 'vinted' && !i.venteAjoutee);
const aDecider = () => (S().repostAuto || S().baisseAuto) ? copiees().filter(i => i.copieLe && i.suivi === undefined && i.status === 'publiee') : [];
const vue = () => c?.fin && localStorage.getItem(VU) === String(c.fin);

function corps(ou) {
  if (c?.enCours || lance) {
    const n = c?.enCours ? c.fait || 0 : 0, t = c?.enCours ? c.total || 0 : 0;
    return `<span><b>ICE copie tes annonces${t ? ` : ${n} sur ${t}` : ''}</b><small>${c?.titre && t ? esc(c.titre) : 'Lecture de ton dressing'}</small><i class="cp-b"><u style="width:${t ? Math.round(n / t * 100) : 0}%"></u></i><small>Tu peux continuer sur le site. Garde Chrome ouvert.</small></span><button type="button" class="btn" data-cp="arreter" ${c?.enCours ? '' : 'disabled'}>Arrêter</button>`;
  }
  const rates = c?.rates || [], entier = !c?.erreur && (c?.fait || 0) + rates.length >= (c?.total || 0), d = entier || vue() ? aDecider() : []; // la question vient une fois la copie finie
  if (c?.fin && (!vue() || d.length)) {
    return `<span><b>${c.fait ? plur(c.fait, 'annonce récupérée', 'annonces récupérées') : c.erreur ? 'La copie n\'a pas marché' : 'Tout est déjà dans ICE'}</b>${c.erreur ? `<small class="mal">${/pas connecté|connecte-toi/.test(c.erreur) ? 'Connecte-toi à Vinted dans ce navigateur, puis recommence.' : esc(c.erreur)}</small>` : entier ? '' : `<small>Il en reste ${Math.max(0, c.total - (c.fait || 0) - rates.length)}.</small>`}
      ${rates.length ? `<details><summary>${plur(rates.length, 'annonce n\'a pas pu être copiée', 'annonces n\'ont pas pu être copiées')}</summary><ul>${rates.slice(0, 50).map(r => `<li>${esc(r.titre || 'Sans titre')}</li>`).join('')}</ul></details>` : ''}
      ${d.length ? `<small class="cp-q">${S().repostAuto && S().baisseAuto ? 'La republication et la baisse de prix automatiques sont allumées' : S().repostAuto ? 'La republication automatique est allumée' : 'La baisse de prix automatique est allumée'}. ICE le fait aussi pour ces annonces\u00a0?</small>` : ''}</span>
      ${d.length ? '<button type="button" class="btn" data-cp="non">Non</button><button type="button" class="btn primary" data-cp="oui">Oui</button>' : `<button type="button" class="vf-lien" data-cp="fermer">Fermer</button>${entier && !rates.length ? '' : `<button type="button" class="btn" data-cp="lancer">${c.fait || !c.erreur ? 'Continuer' : 'Réessayer'}</button>`}${c.fait ? '<button type="button" class="btn primary" data-cp="voir">Voir mes annonces</button>' : ''}`}`;
  }
  if (site.ext && !pret()) return ''; // ICE trop ancien : le bandeau de mise à jour (mise-a-jour.js) le dit déjà
  const reste = resteACopier(); if (ou === 'dressing' ? !reste : copiees().length || C.ctx.items.some(i => i.origine !== 'ailleurs')) return '';
  const action = !site.ext ? ['ajouter', 'Installer l\'extension'] : ['lancer', 'Récupérer mes annonces Vinted'];
  return `<span><b>${ou === 'dressing' ? plur(reste, 'annonce n\'est pas encore dans ICE', 'annonces ne sont pas encore dans ICE') : 'Tu as déjà des annonces sur Vinted\u00a0?'}</b><small>ICE les copie ici avec leurs photos, leur texte et leur prix. Rien ne change sur Vinted.</small></span><button type="button" class="btn ${ou === 'dressing' ? 'primary' : ''}" data-cp="${action[0]}">${action[1]}</button>`;
}
const vus = {};
export function dessinerCopie() {
  document.querySelectorAll('[data-copie]').forEach(z => { const h = corps(z.dataset.copie); if (vus[z.dataset.copie] === h) return; vus[z.dataset.copie] = h; const ouvert = z.querySelector('details')?.open; z.innerHTML = h; if (z.hidden !== !h) z.hidden = !h; if (ouvert && z.querySelector('details')) z.querySelector('details').open = true; });
}
async function lancer() {
  if (lance || c?.enCours) return; lance = true; dessinerCopie();
  const r = await send({ type: 'copieDemarrer' }); if (!r?.ok) { lance = false; dessinerCopie(); return toast(/connect/.test(r?.error || '') ? 'Connecte-toi à Vinted dans ce navigateur, puis recommence.' : esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); }
  setTimeout(() => { lance = false; dessinerCopie(); }, c?.enCours ? 0 : 20000);
}
async function decider(suivi) {
  const l = aDecider(); for (const i of l) { i.suivi = suivi; await C.ctx.db.put('items', i); }
  if (c?.fin) localStorage.setItem(VU, String(c.fin)); toast(suivi ? 'C\'est noté : ICE s\'en occupe.' : 'C\'est noté : ICE n\'y touche pas.'); dessinerCopie();
}
const FAIRE = {
  lancer, ajouter: () => dispatchEvent(new Event('ice-installer')), maj: () => site.rpc('page.maj', [], 8000).catch(() => toast('La page de mise à jour ne s\'ouvre pas. Recharge cette page et réessaie.')),
  arreter: () => send({ type: 'copieArreter' }), oui: () => decider(true), non: () => decider(false),
  fermer: () => { localStorage.setItem(VU, String(c.fin)); dessinerCopie(); }, voir: () => { localStorage.setItem(VU, String(c.fin)); $('#menuSite [data-m="lots"]').click(); ouvrirLot('vinted'); dessinerCopie(); },
};
export async function initRecuperer() {
  document.addEventListener('click', e => { const b = e.target.closest('[data-cp]'); if (b && !b.disabled) FAIRE[b.dataset.cp](); });
  chrome.storage.onChanged.addListener(async (ch, zone) => {
    if (zone !== 'local' || !ch.copieDressing) return; const avant = c?.enCours; c = ch.copieDressing.newValue || null; if (c?.enCours || c?.fin) lance = false; dessinerCopie();
    // les annonces copiées apparaissent par paquets, pas une par une
    if (c?.enCours && Date.now() - charge > 30000) { charge = Date.now(); C.ctx.load().catch(() => {}); }
    if (avant && !c?.enCours) { await C.ctx.load(); dessinerCopie(); relireDressing(); }
  });
  addEventListener('ice-dressing-lu', dessinerCopie);
  const h = C.ctx.hooks, avant = h.afterRender; h.afterRender = (...a) => { avant?.(...a); setTimeout(dessinerCopie); };
  c = (await chrome.storage.local.get('copieDressing')).copieDressing || null; dessinerCopie();
}
