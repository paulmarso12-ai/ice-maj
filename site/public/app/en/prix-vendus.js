// « À quel prix ça se vend ? » : avant d'acheter, les prix affichés sur Vinted, les prix vraiment vendus et tes propres ventes.
// Les prix vendus viennent de la page d'une de tes annonces (Vinted les montre là) : l'extension les lit, sans rien changer.
import { C, S, sauver } from './v7/etat.js';
import { esc, plur, send, toast, ilya } from './v7/ui.js';
import { V_MARCHE, auMoins, annoncesEnLigne } from './dressing.js';
import { sendDress } from './comptes.js';
import { requeteVendus, prixDeDepart } from './lib/semblables.js';
import { ETATS } from './lib/ai.js';
const $ = s => document.querySelector(s), site = window.iceSite, pause = ms => new Promise(r => setTimeout(r, ms));
const e = x => `${String(Math.round(Number(x) * 100) / 100).replace('.', ',')}\u00a0€`, rond = x => `${Math.round(Number(x) || 0)}\u00a0€`;
const nb = t => Number(String(t ?? '').trim().replace(',', '.')) || 0;
export const prixPret = () => !!site.ext && auMoins(V_MARCHE);
export const fourchette = (a, b) => Math.round(a) === Math.round(b) ? `around <b>${rond(a)}</b>` : `<b>${Math.round(a)}</b> to <b>${rond(b)}</b>`;
// phrase courte pour des prix vendus déjà lus
export const vendusTexte = v => v?.n ? `${plur(v.n, "similar item sold", "similar items sold")} : ${fourchette(v.q1 ?? v.mediane, v.q3 ?? v.mediane)}` : '';
export const ficheDe = a => { const f = (a.iceId && !a.mid && C.ctx.items.find(i => i.id === a.iceId)?.fields) || {}; return { titre: a.titre || '', marque: f.marque || a.marque || '', categorie: f.categorie || '', genre: f.genre || '', etat: f.etat || a.etat || '' }; };
export const vendusConnus = async f => (await send({ type: 'vendusLire', f }))?.vendus || null;
// demande à l'extension de les lire sur la page de cette annonce, puis attend (une page Vinted s'ouvre dans le groupe ICE et se ferme)
export async function lireVendus(a, f = ficheDe(a)) {
  const t = Date.now(), r = await sendDress({ type: 'dressTaches', kind: 'vendus', annonces: [{ vintedId: a.vintedId, url: a.url, titre: a.titre, prix: a.prix }], params: { f } });
  if (!r?.ok) throw new Error(r?.error || 'ICE is not responding');
  for (let k = 0; k < 45; k++) { await pause(k < 3 ? 1500 : 3000); const v = await vendusConnus(f); if (v && v.le >= t - 1000) return v; const s = await send({ type: 'dressEtat' }), d = s?.log?.at?.(-1); if (d && d.ts >= t && /^✗/.test(d.t)) throw new Error('Vinted didn\'t answer'); }
  throw new Error('Vinted is taking too long: check again in a few minutes');
}

const GENRES = [['Men', 'Men'], ['Women', 'Women'], ['', 'Any']], ARTICLES = ['Pull', 'Sweat', 'Gilet', 'Chemise', 'T-shirt', 'Polo', 'Jean', 'Pantalon', 'Jogging', 'Short', 'Jupe', 'Robe', 'Veste', 'Blouson', 'Blazer', 'Manteau', 'Doudoune', 'Polaire', 'Baskets', 'Bottes', 'Sac', 'Casquette'];
const q = { titre: '', marque: '', genre: 'Homme', etat: '', achat: '' }; let res = null, occupe = false, lit = false;
const memeSorte = (f, r) => { const x = requeteVendus(f); return x.ok && x.type === r.type && x.marque === r.marque && (!r.genre || !x.genre || x.genre === r.genre); };
const mesVentes = r => C.ctx.items.filter(i => i.status === 'vendue' && Number(i.prixVente) > 0 && memeSorte(i.fields || {}, r)).map(i => Number(i.prixVente)).sort((a, b) => a - b);
const milieu = l => l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2;

function resultat() {
  const z = $('#pvR'); if (!z) return; if (!res) { z.innerHTML = ''; return; }
  if (occupe) { z.innerHTML = '<p class="muted" role="status">ICE is looking on Vinted…</p>'; return; }
  const r = requeteVendus(res.f), v = res.vendus, miens = r.ok ? mesVentes(r) : [];
  if (!res.ok && !(v?.n >= 5) && !miens.length) { z.innerHTML = `<div class="ac-c pv-c"><b>No price</b><p class="muted">${esc(res.error || res.raison || 'Vinted didn\'t answer')}.</p></div>`; return; }
  const p = Math.round(prixDeDepart(res)) || (miens.length ? Math.round(milieu(miens)) : 0), achat = nb(q.achat), frais = Number(S().fraisVente) || 0, g = p && achat ? p - achat - frais : null;
  const source = !(v?.n >= 5) && r.ok ? annoncesEnLigne().find(a => !a.mid && !a.reserve && memeSorte(ficheDe(a), r)) : null;
  const ligne = (t, x, s = '') => `<div class="pv-l"><span>${t}</span><div>${x}${s ? `<small>${s}</small>` : ''}</div></div>`;
  z.innerHTML = `<div class="ac-c pv-c">${p ? `<div class="pv-h"><small>List it for around</small><strong>${rond(p)}</strong>${g != null ? `<span class="${g > 0 ? 'bien' : 'mal'}">${g >= 0 ? 'Gain' : 'Loss'} ${e(Math.abs(g))}</span>` : ''}</div>` : ''}
    ${ligne('For sale right now', res.n >= 5 ? fourchette(res.q1, res.q3) : 'Not enough listings', res.n ? plur(res.n, "similar listing", "similar listings") : '')}
    ${ligne('Actually sold', v?.n ? fourchette(v.q1 ?? v.mediane, v.q3 ?? v.mediane) : v ? 'Vinted shows none' : 'Not read yet', v?.n ? `${plur(v.n, "item")}, read ${ilya(v.le)}` : source || v ? '' : 'ICE reads them as soon as you publish this kind of item.')}
    ${source ? `<p class="pv-s"><button type="button" class="btn" data-pv="lire" ${lit ? 'disabled' : ''}>${lit ? 'Reading on Vinted…' : 'Read sold prices'}</button><small class="muted">ICE opens your listing "${esc(source.titre)}" and reads what Vinted shows. Nothing is changed.</small></p>` : ''}
    ${miens.length ? ligne('Your sales', fourchette(miens[0], miens.at(-1)), plur(miens.length, "item")) : ''}</div>`;
  const b = z.querySelector('[data-pv="lire"]'); if (b) b.onclick = async () => {
    lit = true; resultat(); const f = ficheDe(source), pour = res;
    try { await lireVendus(source, f); if (res === pour) { const x = await send({ type: 'marcheChercher', f: pour.f }); if (x && !x.error) res = { ...x, f: pour.f }; } } catch (x) { toast(esc(x.message)); }
    lit = false; resultat();
  };
}
async function chercher() {
  if (occupe) return; const f = { titre: q.titre.trim(), marque: q.marque.trim(), genre: q.genre, etat: q.etat };
  if (!f.titre || !f.marque) { toast('Enter the item and the brand.'); $(f.titre ? '#pvM' : '#pvA').focus(); return; }
  occupe = true; res = { f }; resultat(); const r = await send({ type: 'marcheChercher', f }); occupe = false;
  res = { ...(r || { ok: false }), f }; resultat();
}
export function ouvrirPrix() {
  const z = $('#prixCorps'); if (!z) return; if (z.dataset.fait) return resultat(); z.dataset.fait = '1';
  const marques = [...new Set(C.ctx.items.map(i => i.fields?.marque).filter(Boolean))].sort().slice(0, 200);
  z.innerHTML = `<form class="ac-c pv-f"><label>Item<input id="pvA" list="pvLa" autocomplete="off" placeholder="Pull"><datalist id="pvLa">${ARTICLES.map(x => `<option value="${x}">`).join('')}</datalist></label>
    <label>Brand<input id="pvM" list="pvLm" autocomplete="off" placeholder="Lacoste"><datalist id="pvLm">${marques.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
    <label>Condition<select id="pvE"><option value="">Any</option>${ETATS.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
    <label>Purchase price<span class="saisie"><input id="pvP" inputmode="decimal" placeholder="Optional"> €</span></label>
    <div class="chips one" role="group" aria-label="For">${GENRES.map(([k, t]) => `<button type="button" data-g="${k}" class="${k === q.genre ? 'on' : ''}" aria-pressed="${k === q.genre}">${t}</button>`).join('')}</div>
    <button type="submit" class="btn primary">Search</button></form><div id="pvR" aria-live="polite"></div>
    <label class="pv-o"><input type="checkbox" id="pvO" ${S().prixVendus === false ? '' : 'checked'}> Use sold prices when pricing my new listings</label>`;
  z.querySelector('form').onsubmit = x => { x.preventDefault(); chercher(); };
  for (const [id, k] of [['#pvA', 'titre'], ['#pvM', 'marque'], ['#pvE', 'etat'], ['#pvP', 'achat']]) $(id).oninput = x => { q[k] = x.target.value; if (k === 'achat') resultat(); };
  z.querySelector('.chips').onclick = x => { const b = x.target.closest('[data-g]'); if (!b) return; q.genre = b.dataset.g; z.querySelectorAll('[data-g]').forEach(y => { y.classList.toggle('on', y === b); y.setAttribute('aria-pressed', String(y === b)); }); };
  $('#pvO').onchange = async x => { await sauver({ prixVendus: x.target.checked }); toast('Saved.'); };
}
export const majPrix = () => document.body.classList.toggle('prix-pret', prixPret());
