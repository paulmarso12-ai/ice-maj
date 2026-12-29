// La même annonce aussi sur Leboncoin et eBay, et une vente sur un site retire les autres. L'extension remplit, la personne publie.
// Un site n'apparaît que si l'extension répond dispo:true (lbcEtat, ebayEtat).
import { C } from './v7/etat.js';
import { esc, euro, plur, modal, toast, send } from './v7/ui.js';
const site = window.iceSite, e = {}; let ts = 0, doute = null;
export const SITES = { lbc: { cle: 'leboncoin', nom: 'Leboncoin', fin: 'puis clique « Continuer » : c\'est le dernier « Continuer » qui publie.', retrait: '« Supprimer »' }, ebay: { cle: 'ebay', nom: 'eBay', fin: 'surtout la livraison, puis clique « Mettre en vente ».', retrait: '« Mettre fin à l\'annonce »' } };
const de = n => /^[aeiou]/i.test(n) ? 'd\'' + n : 'de ' + n;
export async function lireAilleurs(force) {
  if (!site.ext) return []; if (force || Date.now() - ts > 3e5) { ts = Date.now(); await Promise.all(Object.keys(SITES).map(async s => { const r = await send({ type: s + 'Etat' }); e[s] = r?.ok && r.dispo ? r : null; })); doute = (await chrome.storage.local.get('lbcAVerifier')).lbcAVerifier || null; }
  return dispos();
}
export const dispos = () => Object.keys(SITES).filter(s => e[s]);
export const etatDe = (i, s) => e[s] ? i?.ailleurs?.[SITES[s].cle] || null : null;
const MOTS = { 'a-publier': n => n + ' : en attente', 'en-cours': n => n + ' : à publier', publiee: n => 'Aussi sur ' + n, 'a-retirer': n => 'À retirer ' + de(n), erreur: n => n + ' : pas fait' };
export const texteAilleurs = i => dispos().map(s => MOTS[etatDe(i, s)?.etat]?.(SITES[s].nom)).filter(Boolean).join(' · ');
export const possible = (i, s) => !!i && !['publiee', 'en-cours', 'a-publier'].includes(etatDe(i, s)?.etat);
export const casesPublier = st => dispos().map(s => `<label class="pub-lbc"><input type="checkbox" data-aussi="${s}" id="pub${s === 'lbc' ? 'Lbc' : 'Ebay'}" ${st['pub' + (s === 'lbc' ? 'Lbc' : 'Ebay')] ? 'checked' : ''}><span><b>Aussi sur ${SITES[s].nom}</b><small>ICE remplit l'annonce, tu la publies toi-même.</small></span></label>`).join('');
// Accès donné ? Sinon on ouvre la bonne page, et la personne recommence.
async function prete(s) {
  await lireAilleurs(true); const x = e[s], n = SITES[s].nom; if (!x) return toast(n + ' n\'est pas disponible pour l\'instant.'), false;
  if (!x.autorise) { await send({ type: s + 'Autoriser' }); toast(`Clique « Autoriser ${n} » dans la page qui s'ouvre, puis recommence.`); return false; }
  return true;
}
// Pas connecté : l'annonce attend dans l'onglet ouvert par ICE, la personne s'y connecte et la suite se fait seule
const connexion = s => `Connecte-toi dans l'onglet ${SITES[s].nom} qu'ICE a ouvert.`, rate = r => esc(r?.error || 'Ça n\'a pas marché. Réessaie.');
export async function publierSur(s, ids) {
  if (!ids.length || !await prete(s)) return false; const r = await send({ type: s + 'Publier', ids });
  toast(r?.ok ? e[s]?.connecte === false ? connexion(s) : `ICE remplit ${plur(r.n || ids.length, 'annonce')} sur ${SITES[s].nom}. Vérifie, ${SITES[s].fin}` : rate(r)); return !!r?.ok;
}

// ---------- après une vente ----------
// Vinted : l'extension retire elle-même ; il n'apparaît ici que si elle n'y arrive pas
export const aRetirer = () => C.ctx.items.filter(i => i.status === 'vendue').flatMap(i => [...dispos().map(s => [s, SITES[s].cle, SITES[s].nom]), ['vinted', 'vinted', 'Vinted']].filter(([s, c]) => i.ailleurs?.[c]?.etat === 'a-retirer' && i.venduSur !== c && (s !== 'vinted' || i.ailleurs.vinted.alerte)).map(([s, , nom]) => ({ i, s, nom })));
const doubles = () => C.ctx.items.filter(i => i.status === 'vendue' && i.venteDouble), NOMS = { vinted: 'Vinted', leboncoin: 'Leboncoin', ebay: 'eBay' };
export function aFaireAilleurs() {
  const l = aRetirer(), noms = [...new Set(l.map(x => x.nom))], n = new Set(l.map(x => x.i.id)).size, d = doubles().length, out = [];
  if (d) out.push([d, plur(d, 'article vendu deux fois', 'articles vendus deux fois'), 'Voir', 'double']);
  if (n) out.push([n, plur(n, 'article vendu', 'articles vendus') + ' encore sur ' + noms.join(', ').replace(/, ([^,]*)$/, ' et $1'), 'Retirer', 'ailleurs']);
  if (e.lbc && doute?.ids?.some(id => C.ctx.items.find(i => i.id === id && i.status !== 'vendue'))) out.push([1, 'Une vente Leboncoin : quel article ?', 'Choisir', 'doute']);
  return out;
}
export function retirerAilleurs(apres) {
  const l = aRetirer(); if (!l.length) return;
  const v = modal({ titre: 'À retirer', classe: 'petite', corps: `<p>Ces articles sont vendus. Retire-les pour ne pas les vendre deux fois.</p><div class="lb-l">${l.map((x, k) => `<label><input type="checkbox" checked data-k="${k}"><span>${esc(x.i.fields?.titre || 'Article')}${x.i.venteIncertaine ? '<small>Vente à vérifier d\'abord sur Vinted</small>' : ''}</span><b>${x.nom}</b></label>`).join('')}</div>`, pied: '<button type="button" class="btn" id="lbD">Déjà retirés</button><button type="button" class="btn primary" id="lbO">Retirer</button>' });
  const pris = () => v.$$('[data-k]').filter(x => x.checked).map(x => l[x.dataset.k]); v.$('.lb-l').onchange = () => { v.$('#lbO').disabled = v.$('#lbD').disabled = !pris().length; };
  v.$('#lbD').onclick = async () => { const p = pris(); v.fermer(); let ko = 0; for (const { i, s } of p) if (!(await send({ type: s + 'Marquer', id: i.id, etat: 'retiree' }))?.ok) ko++; toast(ko ? 'Ça n\'a pas marché. Réessaie.' : 'C\'est noté.'); apres?.(); };
  v.$('#lbO').onclick = async b => {
    b.target.disabled = true; const p = pris(), dits = [];
    for (const s of ['vinted', ...Object.keys(SITES)]) {
      const ids = p.filter(x => x.s === s).map(x => x.i.id); if (!ids.length) continue;
      if (s === 'vinted') { const r = await send({ type: 'vintedMarquer', ids, etat: 'reessayer' }); dits.push(r?.ok ? 'ICE réessaie de les retirer de Vinted.' : rate(r)); continue; }
      if (!await prete(s)) return v.fermer(); const r = await send({ type: s + 'Retirer', ids }); dits.push(r?.ok ? e[s]?.connecte === false ? connexion(s) : `ICE ouvre ${SITES[s].nom} : clique sur ${SITES[s].retrait} pour chaque annonce.` : rate(r));
    }
    v.fermer(); toast(dits.join(' ')); apres?.();
  };
}
export function voirDoubles(apres) {
  const l = doubles(); if (!l.length) return;
  const v = modal({ titre: 'Vendu deux fois', classe: 'petite', corps: `<p>Annule vite l'une des deux ventes sur le site concerné.</p><div class="lb-l">${l.map(i => `<label><span>${esc(i.fields?.titre || 'Article')}</span><b>${NOMS[i.venduSur] || 'Vinted'} et ${NOMS[i.venteDouble.site] || ''}</b></label>`).join('')}</div>`, pied: '<button type="button" class="btn primary" id="lbO">C\'est réglé</button>' });
  v.$('#lbO').onclick = async () => { v.fermer(); for (const i of l) { const x = await C.ctx.db.get('items', i.id); if (x) { delete x.venteDouble; await C.ctx.db.put('items', x); } } apres?.(); };
}
export function choisirDoute(apres) { // deux fiches au même titre : la personne dit laquelle est vendue
  const l = (doute?.ids || []).map(id => C.ctx.items.find(i => i.id === id)).filter(i => i && i.status !== 'vendue'); if (!l.length) return;
  const v = modal({ titre: 'Laquelle est vendue ?', classe: 'petite', corps: `<p>« ${esc(doute.titre)} », vendu sur Leboncoin${doute.prix ? ' ' + euro(doute.prix) : ''}.</p><div class="lb-l">${l.map((i, k) => `<label><input type="radio" name="dt" value="${esc(i.id)}" ${k ? '' : 'checked'}><span>${esc(i.fields?.titre || 'Article')}<small>${esc([i.fields?.taille, i.fields?.couleurs, i.fields?.sku].filter(Boolean).join(' · '))}</small></span><b>${euro(i.prixAffiche || i.fields?.prix_conseille || 0)}</b></label>`).join('')}</div>`, pied: '<button type="button" class="btn" id="lbD">Aucune</button><button type="button" class="btn primary" id="lbO">C\'est celle-ci</button>' });
  const fin = async () => { await chrome.storage.local.remove('lbcAVerifier'); doute = null; v.fermer(); apres?.(); };
  v.$('#lbD').onclick = fin; v.$('#lbO').onclick = async () => { const r = await send({ type: 'lbcMarquer', id: v.$('[name=dt]:checked').value, etat: 'vendue', prix: doute.prix }); if (!r?.ok) return toast(rate(r)); await fin(); };
}
// « Vendu ! » : sur quel site ? Demandé seulement si l'article est aussi en ligne ailleurs.
export const vendable = i => dispos().filter(s => ['publiee', 'a-retirer'].includes(etatDe(i, s)?.etat));
export const champOu = i => vendable(i).length ? `<div class="vt-f"><label class="large">Vendu sur <select id="vfS"><option value="">Vinted</option>${vendable(i).map(s => `<option value="${s}">${SITES[s].nom}</option>`).join('')}</select></label></div>` : '';
export async function vendreSur(s, i, prix) { const r = await send({ type: s + 'Marquer', id: i.id, etat: 'vendue', prix }); if (!r?.ok) toast(rate(r)); else if (!r.exemplaire) toast('ICE s\'occupe de retirer tes autres annonces.'); return r; }
