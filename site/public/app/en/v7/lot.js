// La page d'un lot : une barre qui reste en haut (où ça en est, une seule action pleine), le nom trouvé tout seul,
// et le panneau « Tes annonces sont prêtes » tant que l'extension n'est pas là.
import { itemsDe, majLot, libresDe } from './etat.js';
import { plur, euro } from './ui.js';
import { dansFile } from '../prets.js';
const $ = s => document.querySelector(s), site = () => window.iceSite;
const nomDeBase = n => /^Lot \d+ · /.test(n || '');

export function barreLot(l, n) {
  let b = $('#lotBar');
  if (!b) { b = document.createElement('div'); b.id = 'lotBar'; b.innerHTML = '<div><span id="lotEtapes" role="status"></span></div>'; $('#lotTabs').before(b); b.firstChild.prepend($('#lotTabs')); b.firstChild.append($('.lotactions')); const p = document.createElement('section'); p.id = 'lotPret'; p.hidden = true; b.before(p); }
  const its = itemsDe(l.id), total = its.length, photos = its.reduce((s, i) => s + i.photoIds.length, 0) + n.libres;
  b.hidden = !total && !n.libres;
  $('#lotTabs [data-v="tableau"]').innerHTML = `Listings <small>${total}</small>`; $('#lotTabs [data-v="groupes"]').innerHTML = `Photos<span> per item</span> <small>${photos}</small>`;
  const f = dansFile(l.id), e = [n.analyse && total ? `<span>${total - n.analyse}/${total} written</span>` : '', n.trancher ? `<span class="q">${n.trancher} to complete</span>` : '', n.prete > f ? `<span class="ok">${plur(n.prete - f, "ready")}</span>` : '', f ? `<span>${f} in the queue</span>` : '', n.publiee ? `<span>${n.publiee} online</span>` : ''].filter(Boolean);
  $('#lotEtapes').innerHTML = e.join('<i>→</i>');
  prete(l, n); nommer(l, n);
}

// Le lot prend le nom de ses marques, tant que tu ne l'as pas renommé
function nommer(l, n) {
  if (l.virtuel || !nomDeBase(l.nom) || n.analyse || !n.total || libresDe(l.id).length) return;
  const m = new Map(); for (const i of itemsDe(l.id)) { const x = String(i.fields.marque || '').trim(); if (x && !/^sans marque$/i.test(x)) m.set(x, (m.get(x) || 0) + 1); }
  const noms = [...m].sort((a, b) => b[1] - a[1]).map(x => x[0]); if (!noms.length) return;
  const nom = noms.slice(0, 3).join(', ').slice(0, 60); l.nom = nom; majLot(l.id, { nom }); if (document.activeElement !== $('#lotNomInp')) $('#lotNomInp').value = nom;
}

function prete(l, n) {
  const p = $('#lotPret'), on = n.prete > dansFile(l.id) && !n.trancher && !n.analyse && !n.libres; p.hidden = !on; if (!on) return;
  const val = plur(n.prete, "listing is ready", "listings are ready"), t = n.prete > 1 ? `Your ${val}` : 'Your listing is ready';
  const avec = !!site()?.ext, essai = !avec && sessionStorage.getItem('ice-cherche-ext');
  document.body.classList.toggle('sans-ext', !avec);
  const h = avec ? `<h2>${t}</h2><p>${euro(n.valeur)} in total. ICE puts them online one by one, you have nothing to do on Vinted.</p>`
    : `<h2>${t}</h2><p>Only the extension is missing: it puts them online from your Chrome.</p><div class="lp-a"><button type="button" class="btn primary" data-inst>Install the extension</button><button type="button" class="vf-lien" data-deja>I've already installed it</button></div><small>Free. It never asks for your Vinted password.</small>${essai ? '<div class="lp-e" role="alert">ICE can\'t find the extension in this Chrome. Install it or turn it on, then try again. <button type="button" class="vf-lien" data-deja>Try again</button></div>' : ''}`;
  if (p.dataset.h === h) return; p.dataset.h = h; p.innerHTML = h;
  p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('inst' in b.dataset) dispatchEvent(new Event('ice-installer')); else { sessionStorage.setItem('ice-cherche-ext', '1'); location.reload(); } };
}
if (window.iceSite?.ext) sessionStorage.removeItem('ice-cherche-ext');

// ---------- Séparer une annonce depuis sa fiche : un trait entre deux photos ----------
export function ciseaux(grille, ids, vignettes, fin) {
  const coupes = new Set();
  const dess = () => { grille.className = 'fi-coupe'; grille.innerHTML = `<p>Click between two photos, where another item starts.</p><div>${ids.map((id, n) => `${n ? `<button type="button" data-c="${n}" class="${coupes.has(n) ? 'on' : ''}" aria-label="Split here">✂</button>` : ''}<img src="${vignettes(id)}" alt="">`).join('')}</div><footer><button type="button" class="btn" data-non>Cancel</button><button type="button" class="btn primary" data-oui ${coupes.size ? '' : 'disabled'}>Done</button></footer>`; };
  grille.onclick = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); if (b.dataset.c) { const n = Number(b.dataset.c); coupes.has(n) ? coupes.delete(n) : coupes.add(n); return dess(); } if ('non' in b.dataset) return fin(null); const l = [...coupes].sort((a, b) => a - b); fin(l.map((d, k) => ids.slice(d, l[k + 1]))); };
  dess();
}
