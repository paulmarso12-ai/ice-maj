// Stock automatique : un article en plusieurs pièces est remis en ligne tout seul après une vente. L'extension garde le stock et publie ;
// ici, la réserve se note depuis Mon dressing et le délai se règle dans Réglages › Stock automatique.
import { S, sauver } from './v7/etat.js';
import { esc, euro, plur, modal, toast, send, demander } from './v7/ui.js';
const $ = s => document.querySelector(s); let L = null, occupe = false;
export const stockPret = () => !!L;
const reste = s => s?.actif ? Math.max(0, (Number(s.total) || 0) - (Number(s.fait) || 0)) : 0;
export const etiquetteStock = a => { const n = reste(a.stock); return n && !a.mid ? `<small class="dr-cpt">${n} in reserve</small>` : ''; };
const DELAIS = { rapide: ['2 to 6 hours', 2, 6], moyen: ['6 to 18 hours', 6, 18], lent: ['12 to 24 hours', 12, 24] };
const reglage = () => ({ actif: true, delaiMin: 2, delaiMax: 6, baisse: 0, ia: false, brouillon: false, ...(S().stockAuto || {}) });
const garder = p => sauver({ stockAuto: { ...reglage(), ...p } });
const quand = t => new Date(t).toLocaleString('en-GB', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
function dessiner() {
  const z = $('#stockCorps'); if (!z || !L) return; const r = reglage(), l = L.items.filter(i => reste(i.stock)), d = Object.keys(DELAIS).find(k => DELAIS[k][1] === Number(r.delaiMin) && DELAIS[k][2] === Number(r.delaiMax));
  const h = `<div class="rg-carte"><label class="rg-r"><span class="rg-t"><b>Put back online after a sale</b><small>For items you have several of.</small></span><input type="checkbox" class="sw" data-s="actif" ${r.actif ? 'checked' : ''}></label>
    <div class="rg-r"><span class="rg-t"><b>Delay after the sale</b></span><span class="chips one" role="group" aria-label="Delay after the sale">${Object.entries(DELAIS).map(([k, x]) => `<button type="button" data-d="${k}" class="${k === d ? 'on' : ''}" aria-pressed="${k === d}">${x[0]}</button>`).join('')}</span></div>
    <div class="rg-r"><span class="rg-t"><b>Lower the price</b><small>Compared to the first price, never below your minimum.</small></span><span class="saisie"><input type="number" data-s="baisse" min="0" max="50" value="${Number(r.baisse) || 0}" aria-label="Price drop in percent"> %</span></div>
    <label class="rg-r"><span class="rg-t"><b>Rewrite the text</b></span><input type="checkbox" class="sw" data-s="ia" ${r.ia ? 'checked' : ''}></label>
    <label class="rg-r"><span class="rg-t"><b>Leave as a draft</b><small>You put the listing online yourself.</small></span><input type="checkbox" class="sw" data-s="brouillon" ${r.brouillon ? 'checked' : ''}></label></div>
    <h3 class="rg-st">Your items in several pieces</h3>${l.length ? `<div class="rg-carte">${l.map(i => { const f = L.file.find(x => x.itemId === i.id); return `<div class="rg-r"><span class="rg-t"><b>${esc(i.titre || 'Untitled')}</b><small>${euro(i.prix)}, ${reste(i.stock)} in reserve${f ? `. Back online ${esc(quand(f.at))}` : ''}</small></span><span class="rg-c"><button type="button" class="vf-lien" data-q="${esc(i.id)}">Change</button></span></div>`; }).join('')}</div>` : '<p class="muted">None for now. In My wardrobe, select a listing, then click “Spare stock”.</p>'}`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function lire() { const avant = stockPret(), r = await send({ type: 'stockListe' }).catch(() => null); L = r?.suite ? { items: r.items || [], file: r.file || [] } : null; dessiner(); if (stockPret() !== avant) dispatchEvent(new Event('ice-api')); }
export const ouvrirStock = () => lire().catch(console.error);
// l : [{ titre, itemId, stock, ... }] ; pour(a) donne ce que l'extension attend pour copier une annonce qu'elle n'a pas encore
export function reserve(l, pour, apres) {
  const v = modal({ titre: 'Pieces in reserve', classe: 'petite dr-prix', corps: `<p>How many do you have left, not counting the one online? After a sale, ICE puts the listing back online on its own.</p><div class="dr-px">${l.map((a, k) => `<div><span>${esc(a.titre || 'Untitled')}</span><span class="saisie st-n"><input type="number" min="0" max="99" data-k="${k}" value="${reste(a.stock)}" aria-label="In reserve: ${esc(a.titre || 'Untitled')}"></span></div>`).join('')}</div>${reglage().actif ? '' : '<p class="muted">Automatic stock is off. ICE turns it on if you save.</p>'}`, pied: '<button type="button" class="btn primary" id="stO">Save</button>' });
  const c = v.$$('[data-k]'), n = i => Math.min(99, Math.max(0, Math.floor(Number(i.value) || 0))); c[0].select();
  v.$('#stO').onclick = async e => {
    e.target.disabled = true; let copies = 0;
    try {
      for (const i of c) {
        const a = l[i.dataset.k], x = n(i); if (x === reste(a.stock)) continue;
        if (a.itemId && a.sauvee !== false) { const r = await send({ type: 'stockRegler', itemIds: [a.itemId], total: x ? (Number(a.stock?.fait) || 0) + x : 0, actif: x > 0 }); if (!r?.ok) throw new Error(r?.error); a.stock = x ? { total: (Number(a.stock?.fait) || 0) + x, fait: Number(a.stock?.fait) || 0, actif: true } : null; }
        else if (x) { const r = await send({ type: 'dressTaches', kind: 'sauver', annonces: [pour(a)], params: { puis: 'stock', stock: x } }); if (!r?.ok) throw new Error(r?.error); copies++; } // une annonce vendue n'existe plus sur Vinted : ICE la copie d'abord
      }
      if (!reglage().actif && c.some(n)) await garder({ actif: true });
      v.fermer(); toast(copies ? `ICE is copying ${plur(copies, "listing")}, then notes your spare stock. Keep Chrome open.` : 'Spare stock saved.'); apres?.(copies); lire();
    } catch (x) { e.target.disabled = false; toast(esc(x.message || 'That didn\'t work. Try again.')); }
  };
}
export function initStock() {
  const z = $('#stockCorps');
  z.onclick = e => { const b = e.target.closest('[data-d],[data-q]'); if (!b) return; if (b.dataset.d) { const [, a, c] = DELAIS[b.dataset.d]; garder({ delaiMin: a, delaiMax: c }); return dessiner(); } const i = L.items.find(x => x.id === b.dataset.q); if (i) reserve([{ titre: i.titre, itemId: i.id, stock: i.stock }], null); };
  z.onchange = e => { const k = e.target.dataset.s; if (!k) return; garder({ [k]: k === 'baisse' ? Math.min(50, Math.max(0, Number(e.target.value) || 0)) : e.target.checked }); dessiner(); };
  if (window.iceSite?.ext) lire().catch(console.error);
}
