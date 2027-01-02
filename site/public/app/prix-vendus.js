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
export const fourchette = (a, b) => Math.round(a) === Math.round(b) ? `autour de <b>${rond(a)}</b>` : `<b>${Math.round(a)}</b> à <b>${rond(b)}</b>`;
// phrase courte pour des prix vendus déjà lus
export const vendusTexte = v => v?.n ? `${plur(v.n, 'article semblable vendu', 'articles semblables vendus')} : ${fourchette(v.q1 ?? v.mediane, v.q3 ?? v.mediane)}` : '';
export const ficheDe = a => { const f = (a.iceId && !a.mid && C.ctx.items.find(i => i.id === a.iceId)?.fields) || {}; return { titre: a.titre || '', marque: f.marque || a.marque || '', categorie: f.categorie || '', genre: f.genre || '', etat: f.etat || a.etat || '' }; };
export const vendusConnus = async f => (await send({ type: 'vendusLire', f }))?.vendus || null;
// demande à l'extension de les lire sur la page de cette annonce, puis attend (une page Vinted s'ouvre dans le groupe ICE et se ferme)
export async function lireVendus(a, f = ficheDe(a)) {
  const t = Date.now(), r = await sendDress({ type: 'dressTaches', kind: 'vendus', annonces: [{ vintedId: a.vintedId, url: a.url, titre: a.titre, prix: a.prix }], params: { f } });
  if (!r?.ok) throw new Error(r?.error || 'ICE ne répond pas');
  for (let k = 0; k < 45; k++) { await pause(k < 3 ? 1500 : 3000); const v = await vendusConnus(f); if (v && v.le >= t - 1000) return v; const s = await send({ type: 'dressEtat' }), d = s?.log?.at?.(-1); if (d && d.ts >= t && /^✗/.test(d.t)) throw new Error('Vinted n\'a pas répondu'); }
  throw new Error('Vinted met trop de temps : regarde dans quelques minutes');
}

const GENRES = [['Homme', 'Homme'], ['Femme', 'Femme'], ['', 'Peu importe']], ARTICLES = ['Pull', 'Sweat', 'Gilet', 'Chemise', 'T-shirt', 'Polo', 'Jean', 'Pantalon', 'Jogging', 'Short', 'Jupe', 'Robe', 'Veste', 'Blouson', 'Blazer', 'Manteau', 'Doudoune', 'Polaire', 'Baskets', 'Bottes', 'Sac', 'Casquette'];
const q = { titre: '', marque: '', genre: 'Homme', etat: '', achat: '' }; let res = null, occupe = false, lit = false;
const memeSorte = (f, r) => { const x = requeteVendus(f); return x.ok && x.type === r.type && x.marque === r.marque && (!r.genre || !x.genre || x.genre === r.genre); };
const mesVentes = r => C.ctx.items.filter(i => i.status === 'vendue' && Number(i.prixVente) > 0 && memeSorte(i.fields || {}, r)).map(i => Number(i.prixVente)).sort((a, b) => a - b);
const milieu = l => l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2;

function resultat() {
  const z = $('#pvR'); if (!z) return; if (!res) { z.innerHTML = ''; return; }
  if (occupe) { z.innerHTML = '<p class="muted" role="status">ICE regarde sur Vinted…</p>'; return; }
  const r = requeteVendus(res.f), v = res.vendus, miens = r.ok ? mesVentes(r) : [];
  if (!res.ok && !(v?.n >= 5) && !miens.length) { z.innerHTML = `<div class="ac-c pv-c"><b>Pas de prix</b><p class="muted">${esc(res.error || res.raison || 'Vinted n\'a pas répondu')}.</p></div>`; return; }
  const p = Math.round(prixDeDepart(res)) || (miens.length ? Math.round(milieu(miens)) : 0), achat = nb(q.achat), frais = Number(S().fraisVente) || 0, g = p && achat ? p - achat - frais : null;
  const source = !(v?.n >= 5) && r.ok ? annoncesEnLigne().find(a => !a.mid && !a.reserve && memeSorte(ficheDe(a), r)) : null;
  const ligne = (t, x, s = '') => `<div class="pv-l"><span>${t}</span><div>${x}${s ? `<small>${s}</small>` : ''}</div></div>`;
  z.innerHTML = `<div class="ac-c pv-c">${p ? `<div class="pv-h"><small>Mets-le en vente autour de</small><strong>${rond(p)}</strong>${g != null ? `<span class="${g > 0 ? 'bien' : 'mal'}">${g >= 0 ? 'Gain' : 'Perte'} ${e(Math.abs(g))}</span>` : ''}</div>` : ''}
    ${ligne('En vente en ce moment', res.n >= 5 ? fourchette(res.q1, res.q3) : 'Pas assez d\'annonces', res.n ? plur(res.n, 'annonce semblable', 'annonces semblables') : '')}
    ${ligne('Vraiment vendus', v?.n ? fourchette(v.q1 ?? v.mediane, v.q3 ?? v.mediane) : v ? 'Vinted n\'en montre pas' : 'Pas encore lus', v?.n ? `${plur(v.n, 'article')}, lu ${ilya(v.le)}` : source || v ? '' : 'ICE les lit dès que tu publies un article de cette sorte.')}
    ${source ? `<p class="pv-s"><button type="button" class="btn" data-pv="lire" ${lit ? 'disabled' : ''}>${lit ? 'Lecture sur Vinted…' : 'Lire les prix vendus'}</button><small class="muted">ICE ouvre ton annonce « ${esc(source.titre)} » et lit ce que Vinted affiche. Rien n'est modifié.</small></p>` : ''}
    ${miens.length ? ligne('Tes ventes', fourchette(miens[0], miens.at(-1)), plur(miens.length, 'article')) : ''}</div>`;
  const b = z.querySelector('[data-pv="lire"]'); if (b) b.onclick = async () => {
    lit = true; resultat(); const f = ficheDe(source), pour = res;
    try { await lireVendus(source, f); if (res === pour) { const x = await send({ type: 'marcheChercher', f: pour.f }); if (x && !x.error) res = { ...x, f: pour.f }; } } catch (x) { toast(esc(x.message)); }
    lit = false; resultat();
  };
}
async function chercher() {
  if (occupe) return; const f = { titre: q.titre.trim(), marque: q.marque.trim(), genre: q.genre, etat: q.etat };
  if (!f.titre || !f.marque) { toast('Écris l\'article et la marque.'); $(f.titre ? '#pvM' : '#pvA').focus(); return; }
  occupe = true; res = { f }; resultat(); const r = await send({ type: 'marcheChercher', f }); occupe = false;
  res = { ...(r || { ok: false }), f }; resultat();
}
export function ouvrirPrix() {
  const z = $('#prixCorps'); if (!z) return; if (z.dataset.fait) return resultat(); z.dataset.fait = '1';
  const marques = [...new Set(C.ctx.items.map(i => i.fields?.marque).filter(Boolean))].sort().slice(0, 200);
  z.innerHTML = `<form class="ac-c pv-f"><label>Article<input id="pvA" list="pvLa" autocomplete="off" placeholder="Pull"><datalist id="pvLa">${ARTICLES.map(x => `<option value="${x}">`).join('')}</datalist></label>
    <label>Marque<input id="pvM" list="pvLm" autocomplete="off" placeholder="Lacoste"><datalist id="pvLm">${marques.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
    <label>État<select id="pvE"><option value="">Peu importe</option>${ETATS.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
    <label>Prix d'achat<span class="saisie"><input id="pvP" inputmode="decimal" placeholder="Facultatif"> €</span></label>
    <div class="chips one" role="group" aria-label="Pour">${GENRES.map(([k, t]) => `<button type="button" data-g="${k}" class="${k === q.genre ? 'on' : ''}" aria-pressed="${k === q.genre}">${t}</button>`).join('')}</div>
    <button type="submit" class="btn primary">Chercher</button></form><div id="pvR" aria-live="polite"></div>
    <label class="pv-o"><input type="checkbox" id="pvO" ${S().prixVendus === false ? '' : 'checked'}> Tenir compte des prix vendus dans le prix de mes nouvelles annonces</label>`;
  z.querySelector('form').onsubmit = x => { x.preventDefault(); chercher(); };
  for (const [id, k] of [['#pvA', 'titre'], ['#pvM', 'marque'], ['#pvE', 'etat'], ['#pvP', 'achat']]) $(id).oninput = x => { q[k] = x.target.value; if (k === 'achat') resultat(); };
  z.querySelector('.chips').onclick = x => { const b = x.target.closest('[data-g]'); if (!b) return; q.genre = b.dataset.g; z.querySelectorAll('[data-g]').forEach(y => { y.classList.toggle('on', y === b); y.setAttribute('aria-pressed', String(y === b)); }); };
  $('#pvO').onchange = async x => { await sauver({ prixVendus: x.target.checked }); toast('Enregistré.'); };
}
export const majPrix = () => document.body.classList.toggle('prix-pret', prixPret());
