// La même annonce aussi sur Leboncoin et eBay, et une vente sur un site retire les autres. L'extension remplit, la personne publie.
// Un site n'apparaît que si l'extension répond dispo:true (lbcEtat, ebayEtat).
import { C } from './v7/etat.js';
import { esc, euro, plur, modal, toast, send } from './v7/ui.js';
const site = window.iceSite, e = {}; let ts = 0, doute = null;
export const SITES = { lbc: { cle: 'leboncoin', nom: 'Leboncoin', fin: 'then click “Continuer”: the last “Continuer” is the one that publishes.', retrait: '« Supprimer »' }, ebay: { cle: 'ebay', nom: 'eBay', fin: 'especially delivery, then click “Mettre en vente”.', retrait: '« Mettre fin à l\'annonce »' } };
const de = n => /^[aeiou]/i.test(n) ? 'd\'' + n : 'from ' + n;
export async function lireAilleurs(force) {
  if (!site.ext) return []; if (force || Date.now() - ts > 3e5) { ts = Date.now(); await Promise.all(Object.keys(SITES).map(async s => { const r = await send({ type: s + 'Etat' }); e[s] = r?.ok && r.dispo ? r : null; })); doute = (await chrome.storage.local.get('lbcAVerifier')).lbcAVerifier || null; }
  return dispos();
}
export const dispos = () => Object.keys(SITES).filter(s => e[s]);
export const etatDe = (i, s) => e[s] ? i?.ailleurs?.[SITES[s].cle] || null : null;
const MOTS = { 'a-publier': n => n + ' : pending', 'en-cours': n => n + ' : to publish', publiee: n => 'Also on ' + n, 'a-retirer': n => 'To remove ' + de(n), erreur: n => n + ' : not done' };
export const texteAilleurs = i => dispos().map(s => MOTS[etatDe(i, s)?.etat]?.(SITES[s].nom)).filter(Boolean).join(' · ');
export const possible = (i, s) => !!i && !['publiee', 'en-cours', 'a-publier'].includes(etatDe(i, s)?.etat);
export const casesPublier = st => dispos().map(s => `<label class="pub-lbc"><input type="checkbox" data-aussi="${s}" id="pub${s === 'lbc' ? 'Lbc' : 'Ebay'}" ${st['pub' + (s === 'lbc' ? 'Lbc' : 'Ebay')] ? 'checked' : ''}><span><b>Also on ${SITES[s].nom}</b><small>ICE fills in the listing, you publish it yourself.</small></span></label>`).join('');
// Accès donné ? Sinon on ouvre la bonne page, et la personne recommence.
async function prete(s) {
  await lireAilleurs(true); const x = e[s], n = SITES[s].nom; if (!x) return toast(n + ' is not available right now.'), false;
  if (!x.autorise) { await send({ type: s + 'Allow' }); toast(`Click “Autoriser ${n}” on the page that opens, then try again.`); return false; }
  return true;
}
// Pas connecté : l'annonce attend dans l'onglet ouvert par ICE, la personne s'y connecte et la suite se fait seule
const connexion = s => `Log in to ${SITES[s].nom} in the tab ICE opened.`, rate = r => esc(r?.error || 'That didn\'t work. Try again.');
export async function publierSur(s, ids) {
  if (!ids.length || !await prete(s)) return false; const r = await send({ type: s + 'Publish', ids });
  toast(r?.ok ? e[s]?.connecte === false ? connexion(s) : `ICE is filling in ${plur(r.n || ids.length, "listing")} on ${SITES[s].nom}. Check it, ${SITES[s].fin}` : rate(r)); return !!r?.ok;
}

// ---------- après une vente ----------
// Vinted : l'extension retire elle-même ; il n'apparaît ici que si elle n'y arrive pas
export const aRetirer = () => C.ctx.items.filter(i => i.status === 'vendue').flatMap(i => [...dispos().map(s => [s, SITES[s].cle, SITES[s].nom]), ['vinted', 'vinted', 'Vinted']].filter(([s, c]) => i.ailleurs?.[c]?.etat === 'a-retirer' && i.venduSur !== c && (s !== 'vinted' || i.ailleurs.vinted.alerte)).map(([s, , nom]) => ({ i, s, nom })));
const doubles = () => C.ctx.items.filter(i => i.status === 'vendue' && i.venteDouble), NOMS = { vinted: 'Vinted', leboncoin: 'Leboncoin', ebay: 'eBay' };
export function aFaireAilleurs() {
  const l = aRetirer(), noms = [...new Set(l.map(x => x.nom))], n = new Set(l.map(x => x.i.id)).size, d = doubles().length, out = [];
  if (d) out.push([d, plur(d, "item sold twice", "items sold twice"), 'View', 'double']);
  if (n) out.push([n, plur(n, "item sold", "items sold") + ' still on ' + noms.join(', ').replace(/, ([^,]*)$/, ' et $1'), 'Remove', 'ailleurs']);
  if (e.lbc && doute?.ids?.some(id => C.ctx.items.find(i => i.id === id && i.status !== 'vendue'))) out.push([1, 'A Leboncoin sale: which item?', 'Choose', 'doute']);
  return out;
}
export function retirerAilleurs(apres) {
  const l = aRetirer(); if (!l.length) return;
  const v = modal({ titre: 'To remove', classe: 'petite', corps: `<p>These items are sold. Remove them so you don't sell them twice.</p><div class="lb-l">${l.map((x, k) => `<label><input type="checkbox" checked data-k="${k}"><span>${esc(x.i.fields?.titre || 'Item')}${x.i.venteIncertaine ? '<small>Sale to check on Vinted first</small>' : ''}</span><b>${x.nom}</b></label>`).join('')}</div>`, pied: '<button type="button" class="btn" id="lbD">Already removed</button><button type="button" class="btn primary" id="lbO">Remove</button>' });
  const pris = () => v.$$('[data-k]').filter(x => x.checked).map(x => l[x.dataset.k]); v.$('.lb-l').onchange = () => { v.$('#lbO').disabled = v.$('#lbD').disabled = !pris().length; };
  v.$('#lbD').onclick = async () => { const p = pris(); v.fermer(); let ko = 0; for (const { i, s } of p) if (!(await send({ type: s + 'Mark', id: i.id, etat: 'retiree' }))?.ok) ko++; toast(ko ? 'That didn\'t work. Try again.' : 'Got it.'); apres?.(); };
  v.$('#lbO').onclick = async b => {
    b.target.disabled = true; const p = pris(), dits = [];
    for (const s of ['vinted', ...Object.keys(SITES)]) {
      const ids = p.filter(x => x.s === s).map(x => x.i.id); if (!ids.length) continue;
      if (s === 'vinted') { const r = await send({ type: 'vintedMarquer', ids, etat: 'reessayer' }); dits.push(r?.ok ? 'ICE is trying again to remove them from Vinted.' : rate(r)); continue; }
      if (!await prete(s)) return v.fermer(); const r = await send({ type: s + 'Remove', ids }); dits.push(r?.ok ? e[s]?.connecte === false ? connexion(s) : `ICE opens ${SITES[s].nom}: click ${SITES[s].retrait} for each listing.` : rate(r));
    }
    v.fermer(); toast(dits.join(' ')); apres?.();
  };
}
export function voirDoubles(apres) {
  const l = doubles(); if (!l.length) return;
  const v = modal({ titre: 'Sold twice', classe: 'petite', corps: `<p>Quickly cancel one of the two sales on the site concerned.</p><div class="lb-l">${l.map(i => `<label><span>${esc(i.fields?.titre || 'Item')}</span><b>${NOMS[i.venduSur] || 'Vinted'} and ${NOMS[i.venteDouble.site] || ''}</b></label>`).join('')}</div>`, pied: '<button type="button" class="btn primary" id="lbO">It\'s sorted</button>' });
  v.$('#lbO').onclick = async () => { v.fermer(); for (const i of l) { const x = await C.ctx.db.get('items', i.id); if (x) { delete x.venteDouble; await C.ctx.db.put('items', x); } } apres?.(); };
}
export function choisirDoute(apres) { // deux fiches au même titre : la personne dit laquelle est vendue
  const l = (doute?.ids || []).map(id => C.ctx.items.find(i => i.id === id)).filter(i => i && i.status !== 'vendue'); if (!l.length) return;
  const v = modal({ titre: 'Which one was sold?', classe: 'petite', corps: `<p>“${esc(doute.titre)}”, sold on Leboncoin${doute.prix ? ' ' + euro(doute.prix) : ''}.</p><div class="lb-l">${l.map((i, k) => `<label><input type="radio" name="dt" value="${esc(i.id)}" ${k ? '' : 'checked'}><span>${esc(i.fields?.titre || 'Item')}<small>${esc([i.fields?.taille, i.fields?.couleurs, i.fields?.sku].filter(Boolean).join(' · '))}</small></span><b>${euro(i.prixAffiche || i.fields?.prix_conseille || 0)}</b></label>`).join('')}</div>`, pied: '<button type="button" class="btn" id="lbD">None</button><button type="button" class="btn primary" id="lbO">It\'s this one</button>' });
  const fin = async () => { await chrome.storage.local.remove('lbcAVerifier'); doute = null; v.fermer(); apres?.(); };
  v.$('#lbD').onclick = fin; v.$('#lbO').onclick = async () => { const r = await send({ type: 'lbcMarquer', id: v.$('[name=dt]:checked').value, etat: 'vendue', prix: doute.prix }); if (!r?.ok) return toast(rate(r)); await fin(); };
}
// « Vendu ! » : sur quel site ? Demandé seulement si l'article est aussi en ligne ailleurs.
export const vendable = i => dispos().filter(s => ['publiee', 'a-retirer'].includes(etatDe(i, s)?.etat));
export const champOu = i => vendable(i).length ? `<div class="vt-f"><label class="large">Sold on <select id="vfS"><option value="">Vinted</option>${vendable(i).map(s => `<option value="${s}">${SITES[s].nom}</option>`).join('')}</select></label></div>` : '';
export async function vendreSur(s, i, prix) { const r = await send({ type: s + 'Mark', id: i.id, etat: 'vendue', prix }); if (!r?.ok) toast(rate(r)); else if (!r.exemplaire) toast('ICE is taking care of removing your other listings.'); return r; }
