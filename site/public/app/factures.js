// Ventes › Factures : une facture numérotée par vente, ventes perso à part, total à déclarer par mois ou trimestre, livre des recettes.
// Règles relues le 29/12/2026 : entreprendre.service-public.gouv.fr F31808 (mentions), F23266 (livre des recettes), F36244 (TVA : « 293 B » accepté jusqu'au 31/12/2027).
import { C, S, sauver } from './v7/etat.js';
import { esc, euro, plur, modal, toast, demander } from './v7/ui.js';
import { ventesAilleurs } from './argent.js';
import { etiquette, moiRetenu, plusieurs as pc } from './comptes.js';
import * as pdf from './pdf.js';
const TVA = 'TVA non applicable, art. 293 B du code général des impôts', TAUX = 12.3, TAUX_AN = 2026; // vente de marchandises
const jour = t => new Date(t).toLocaleDateString('fr-FR'), prix = i => Number(i.prixVente) || 0, sous = n => Math.round(n * 100) / 100, eur = n => sous(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const titre = i => String(i.fields?.titre || i.apercu || 'Article').replace(/\s+/g, ' ').trim();
const toutes = () => S().factures || [], total = f => sous(f.l.reduce((s, [, p]) => s + p, 0));
const miennes = () => [...(moiRetenu() ? C.ctx.items : []), ...ventesAilleurs()], parId = id => miennes().find(x => x.id === id);
const faite = i => i.mid ? toutes().find(f => !f.avoirDe && !f.annulee && f.ids.includes(i.id))?.n || i.factureNo : i.factureNo;
const deVente = i => faite(i) ? toutes().find(f => f.n === faite(i)) : null, perso = i => i.mid ? i.ventePerso || (S().ventesPerso || []).includes(i.id) : i.ventePerso;
// Depuis le 01/01/2027, Vinted prélève et déclare les cotisations des comptes Pro (vinted.fr/help/1682, service-public A18550, relus le 02/01/2027).
// La personne répond une fois par compte ; une vente peut faire exception (mois « Pas de prélèvement », vente de décembre payée en janvier).
const DEBUT = new Date(2027, 0, 1).getTime(), AVANT = new Date(2026, 11, 1).getTime(), AIDE = 'https://www.vinted.fr/help/4/1682-prelevements-des-cotisations-sociales-pour-les-vendeurs-pro';
const surVinted = i => i.origine !== 'ailleurs' && (!i.venduSur || i.venduSur === 'vinted'), compteDe = i => i.mid || 'ici', reponse = i => (S().prelevVinted || {})[compteDe(i)];
const prelevee = i => surVinted(i) && reponse(i) === 'oui' && ((S().prelevVentes || {})[i.id] ?? i.soldAt >= DEBUT);
export const facturee = i => !!i.factureNo;
export const voirFacture = (i, apres) => { const f = deVente(i); if (f) voir(f, apres); else toast('Cette facture n\'est pas dans ce navigateur.'); };

let decal = 0, pas = null, montre = 40;
const parTrim = () => (pas ?? S().factureRythme ?? 'trim') === 'trim';
function periode() {
  const d = new Date(), n = parTrim() ? 3 : 1, m = Math.floor(d.getMonth() / n) * n + decal * n, a = new Date(d.getFullYear(), m, 1), b = new Date(d.getFullYear(), m + n, 1);
  return { a: a.getTime(), b: b.getTime(), an: a.getFullYear(), nom: n === 3 ? `${['1er', '2e', '3e', '4e'][a.getMonth() / 3]} trimestre ${a.getFullYear()}` : a.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) };
}
const ventesDe = p => miennes().filter(i => i.status === 'vendue' && i.soldAt >= p.a && i.soldAt < p.b && prix(i) > 0).sort((x, y) => y.soldAt - x.soldAt);
const ligne = i => {
  const pr = prelevee(i), choix = !perso(i) && surVinted(i) && reponse(i) === 'oui' && i.soldAt >= AVANT, f = deVente(i), change = f && !f.annulee && f.l.length === 1 && f.l[0][1] !== prix(i);
  return `<div class="vt fc-l${perso(i) ? ' perso' : ''}"><span class="vt-t"><b>${esc(titre(i))}</b><small>${pc() ? esc(etiquette(i.mid)) + ' · ' : ''}${jour(i.soldAt)}${i.acheteur ? ' · ' + esc(i.acheteur) : ''}${change ? ' · <i>prix changé depuis la facture</i>' : ''}${pr && !perso(i) ? ' · Déclarée par Vinted' : ''}</small></span><b>${euro(prix(i))}</b>${choix ? `<button type="button" class="vf-lien" data-prel="${esc(i.id)}">${pr ? 'Pas prélevée' : 'Prélevée par Vinted'}</button>` : ''}<button type="button" class="vf-lien" data-perso="${esc(i.id)}" ${faite(i) ? 'hidden' : ''}>${perso(i) ? 'Remettre en pro' : 'Vente perso'}</button>${perso(i) ? '<span class="fc-p">Perso</span>' : `<button type="button" class="btn" data-fac="${esc(i.id)}">${faite(i) ? esc(faite(i)) : 'Facture'}</button>`}</div>`;
};
export function rendreFactures(z) {
  const p = periode(), l = ventesDe(p), pro = l.filter(i => !perso(i)), nPerso = l.length - pro.length, parVinted = pro.filter(prelevee), moiMeme = pro.filter(i => !prelevee(i)), somme = l => sous(l.reduce((s, i) => s + prix(i), 0)), ca = somme(moiMeme), aDire = [...new Map(pro.filter(i => surVinted(i) && i.soldAt >= DEBUT && !reponse(i)).map(i => [compteDe(i), i])).values()], repondus = [...new Map(pro.filter(i => surVinted(i) && i.soldAt >= DEBUT && reponse(i)).map(i => [compteDe(i), i])).values()], reste = new Set(pro.filter(i => !faite(i)).map(i => i.venteTid || i.id)).size;
  z.innerHTML = `<div class="fc"><div class="vt-h"><span class="chips one ac-per" role="group" aria-label="Période">${[['trim', 'Trimestre'], ['mois', 'Mois']].map(([k, t]) => `<button type="button" data-pas="${k}" class="${parTrim() === (k === 'trim') ? 'on' : ''}" aria-pressed="${parTrim() === (k === 'trim')}">${t}</button>`).join('')}</span>
    <span class="fc-n"><button type="button" class="btn" data-de="-1" aria-label="Avant">‹</button><b>${p.nom}</b><button type="button" class="btn" data-de="1" aria-label="Après" ${decal >= 0 ? 'disabled' : ''}>›</button></span></div>
    ${aDire.map(i => `<section class="ac-c fc-q" role="group" aria-label="Cotisations"><div><b>${pc() ? `${esc(etiquette(i.mid))} : ` : ''}Vinted prélève tes cotisations ?</b><p class="muted">Depuis janvier 2027, Vinted le fait pour les comptes Pro. Tu le vois dans ton porte-monnaie Vinted. <a href="${AIDE}" target="_blank" rel="noopener">En savoir plus</a></p></div><span><button type="button" class="btn" data-prelev="oui" data-c="${esc(compteDe(i))}">Oui</button><button type="button" class="btn" data-prelev="non" data-c="${esc(compteDe(i))}">Non</button></span></section>`).join('')}
    <section class="ac-c fc-t"><div><span class="ac-t">Tes ventes pro à déclarer</span><b class="ac-gros">${eur(ca)}</b><small>${plur(moiMeme.length, 'vente')}${nPerso ? ` · ${plur(nPerso, 'vente perso', 'ventes perso')} à part` : ''}${ca ? ` · environ ${euro(Math.round(ca * TAUX / 100))} de cotisations (${String(TAUX).replace('.', ',')} %, taux ${TAUX_AN})` : ''}</small>${parVinted.length ? `<p class="fc-v"><b>${eur(somme(parVinted))}</b> déclarés par Vinted (${plur(parVinted.length, 'vente')}). Ne les déclare pas une deuxième fois.</p>` : ''}</div>
      <div class="fc-b">${reste ? `<button type="button" class="btn primary" data-f="toutes">Faire ${reste > 1 ? `les ${reste} factures` : 'la facture'}</button>` : ''}${pro.length ? '<button type="button" class="btn" data-f="livre">Livre des recettes</button>' : ''}<button type="button" class="vf-lien" data-f="moi">Mes informations</button></div>
      <p class="muted">ICE fait le compte, mais ne déclare rien à ta place : c'est sur <a href="https://www.autoentrepreneur.urssaf.fr/" target="_blank" rel="noopener">le site de l'Urssaf</a>. Elle compte l'argent reçu : une vente des derniers jours peut aller dans la période suivante.${parVinted.length ? ' Si Vinted écrit « Pas de prélèvement » sur une vente, clique « Pas prélevée » : elle peut rester à déclarer.' : ''}</p>${repondus.length ? `<p class="muted">${repondus.map(i => `${pc() ? esc(etiquette(i.mid)) + ' : ' : ''}${reponse(i) === 'oui' ? 'Vinted prélève tes cotisations.' : 'Vinted ne prélève pas tes cotisations.'} <button type="button" class="vf-lien" data-prelev="" data-c="${esc(compteDe(i))}">Changer</button>`).join(' ')}</p>` : ''}</section>
    <div class="ac-c ac-liste">${l.slice(0, montre).map(ligne).join('') || '<p class="ac-vide">Aucune vente sur cette période.</p>'}</div>${l.length > montre ? '<button type="button" class="btn" data-f="suite">Voir plus</button>' : ''}</div>`;
  const redessiner = () => { if (z.isConnected) rendreFactures(z); };
  z.firstElementChild.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const d = b.dataset;
    if (d.pas) { pas = d.pas; decal = 0; await sauver({ factureRythme: pas }); return redessiner(); } if (d.de) { decal = Math.min(0, decal + Number(d.de)); montre = 40; return redessiner(); }
    if (d.perso) { const i = parId(d.perso); if (i.mid) { const l = S().ventesPerso || []; await sauver({ ventesPerso: l.includes(i.id) ? l.filter(x => x !== i.id) : [...l, i.id] }); return redessiner(); } if (i.ventePerso) delete i.ventePerso; else i.ventePerso = true; await C.ctx.db.put('items', i); return redessiner(); }
    if ('prelev' in d) { const m = { ...S().prelevVinted }; if (d.prelev) m[d.c] = d.prelev; else delete m[d.c]; await sauver({ prelevVinted: m }); return redessiner(); }
    if (d.prel) { const i = parId(d.prel), m = { ...S().prelevVentes }, v = !prelevee(i); if (v === i.soldAt >= DEBUT) delete m[i.id]; else m[i.id] = v; await sauver({ prelevVentes: m }); return redessiner(); }
    if (d.f === 'suite') { montre += 60; return redessiner(); } if (d.f === 'moi') return moi(redessiner); if (d.f === 'livre') return livre(p, pro);
    if (d.fac) { const i = parId(d.fac), f = deVente(i); if (!f && faite(i)) return toast(`La facture ${esc(faite(i))} a été faite dans le Chrome de ${esc(etiquette(i.mid))}.`); return f ? voir(f, redessiner) : siMoi(() => une(i, redessiner)); }
    if (d.f === 'toutes') siMoi(() => plusieurs(pro.filter(i => !faite(i)), redessiner));
  };
}

// ---------- Qui vend ----------
const luhn = s => [...s].reverse().reduce((t, c, k) => { let n = Number(c); if (k % 2 && (n *= 2) > 9) n -= 9; return t + n; }, 0) % 10 === 0;
const siMoi = suite => S().factureMoi?.nom ? suite() : moi(suite);
function moi(apres) {
  const m = S().factureMoi || {};
  const v = modal({ titre: 'Tes informations', classe: 'petite fc-moi', corps: `<p>Elles sont écrites en haut de tes factures. Pour une micro-entreprise qui ne facture pas la TVA.</p><label>Prénom et nom<input id="fmN" autocomplete="name" maxlength="80" value="${esc(m.nom || '')}"></label><label>Adresse<textarea id="fmA" rows="2" autocomplete="street-address" maxlength="200">${esc(m.adr || '')}</textarea></label><label>SIREN<input id="fmS" inputmode="numeric" maxlength="20" placeholder="Vide si tu ne l'as pas encore" value="${esc(m.siren || '')}"></label><p id="fmE" class="err" role="alert"></p>`, pied: '<button type="button" class="btn primary" id="fmO">Enregistrer</button>' });
  v.$('#fmO').onclick = async () => {
    const nom = v.$('#fmN').value.trim(), adr = v.$('#fmA').value.trim(), s = v.$('#fmS').value.replace(/\D/g, ''), siren = s.slice(0, 9), non = (id, t) => { v.$('#fmE').textContent = t; v.$(id).focus(); };
    if (!nom) return non('#fmN', 'Il manque ton nom.'); if (!adr) return non('#fmA', 'Il manque ton adresse.'); if (s && (![9, 14].includes(s.length) || !luhn(siren))) return non('#fmS', 'Ce numéro SIREN n\'est pas bon : vérifie les 9 chiffres.');
    await sauver({ factureMoi: { nom, adr, siren } }); v.fermer(); apres?.();
  };
}

// ---------- Faire une facture ----------
// Suite sans trou : le numéro n'est pris qu'au moment d'enregistrer, un seul onglet à la fois.
async function enregistrer(brouillons) {
  return navigator.locks.request('ice-factures', async () => {
    const { settings } = await chrome.storage.local.get('settings'), l = [...(settings?.factures || toutes())], an = new Date().getFullYear(), rang = n => n?.startsWith(an + '-') ? Number(n.slice(5)) || 0 : 0;
    let k = Math.max(0, ...l.map(f => rang(f.n)), ...miennes().map(i => rang(i.factureNo))); const faites = [];
    for (const b of brouillons) { if (!b.avoirDe && b.ids.some(id => l.some(f => !f.avoirDe && !f.annulee && f.ids.includes(id)))) continue; const f = { n: `${an}-${String(++k).padStart(3, '0')}`, d: Date.now(), s: S().factureMoi, ...b }; l.push(f); faites.push(f); if (b.avoirDe) l.find(x => x.n === b.avoirDe).annulee = f.n; }
    await sauver({ factures: l });
    for (const f of faites) for (const id of f.ids) { if (id.includes('|')) continue; const i = await C.ctx.db.get('items', id); if (!i) continue; if (f.avoirDe) { delete i.factureNo; i.factureOte = true; } else i.factureNo = f.n; await C.ctx.db.put('items', i); const m = C.ctx.items.find(x => x.id === id); if (m) { if (f.avoirDe) delete m.factureNo; else m.factureNo = f.n; } }
    return faites;
  });
}
const memeVente = i => i.venteTid ? miennes().filter(x => x.status === 'vendue' && x.venteTid === i.venteTid && !perso(x) && !faite(x)) : [i]; // un lot vendu d'un coup : une seule facture
const brouillon = (l, c) => ({ v: l[0].soldAt, c, l: l.map(i => [titre(i), prix(i)]), ids: l.map(i => i.id), par: l[0].origine === 'ailleurs' ? '' : 'Vinted' });
function une(i, apres) {
  const l = memeVente(i);
  const v = modal({ titre: 'Nouvelle facture', classe: 'petite fc-moi', corps: `<p><b>${l.map(x => esc(titre(x))).join('<br>')}</b><br>${eur(l.reduce((s, x) => s + prix(x), 0))}, vendu le ${jour(i.soldAt)}</p><label>Nom de l'acheteur<input id="faN" maxlength="80" placeholder="Prénom et nom" value="${esc(i.acheteur || '')}"></label><label>Son adresse<textarea id="faA" rows="2" maxlength="200" placeholder="Celle du bordereau, s'il est d'accord"></textarea></label>`, pied: '<button type="button" class="btn primary" id="faO">Faire la facture</button>' });
  v.$('#faN').select(); v.$('#faO').onclick = async e => { const nom = v.$('#faN').value.trim(); if (!nom) return v.$('#faN').focus(); e.target.disabled = true; const [f] = await enregistrer([brouillon(l, { nom, adr: v.$('#faA').value.trim() })]); v.fermer(); apres(); if (f) voir(f, apres); };
}
async function plusieurs(l, apres) {
  const vus = new Set(), g = []; for (const i of [...l].sort((a, b) => a.soldAt - b.soldAt)) { if (vus.has(i.id)) continue; const m = memeVente(i); m.forEach(x => vus.add(x.id)); g.push(m); }
  if (!await demander(`Faire ${plur(g.length, 'facture')} ?`, 'Elles porteront le pseudo Vinted de l\'acheteur. Pour écrire son vrai nom, fais plutôt sa facture à part. Un numéro donné ne s\'efface plus.', 'Faire les factures', 'Annuler')) return;
  const f = await enregistrer(g.map(m => brouillon(m, { nom: m[0].acheteur ? `${m[0].acheteur} (pseudo Vinted)` : 'Client particulier', adr: '' }))); apres(); if (f.length) { telecharger(f); toast(`${plur(f.length, 'facture faite', 'factures faites')}.`); }
}
function voir(f, apres) {
  const v = modal({ titre: `${f.avoirDe ? 'Avoir' : 'Facture'} ${esc(f.n)}`, classe: 'petite', corps: `<p>${esc(f.c.nom)} · ${jour(f.d)}<br>${f.l.map(([t]) => esc(t)).join('<br>')}</p><b class="ac-gros">${eur(total(f))}</b>`, pied: `${f.avoirDe || f.annulee ? '' : '<button type="button" class="btn" id="fvA">Annuler la facture</button>'}<button type="button" class="btn primary" id="fvT">Télécharger le PDF</button>` });
  v.$('#fvT').onclick = () => { telecharger([f]); v.fermer(); };
  if (v.$('#fvA')) v.$('#fvA').onclick = async () => { v.fermer(); if (!await demander('Annuler cette facture ?', 'Une facture ne s\'efface pas : ICE fait un avoir du même montant. Tu pourras ensuite refaire la facture.', 'Faire l\'avoir', 'Retour')) return; const a = await enregistrer([{ avoirDe: f.n, v: f.v, c: f.c, par: f.par, ids: f.ids, l: f.l.map(([t, p]) => [t, -p]) }]); apres(); telecharger(a); toast(`Avoir ${esc(a[0].n)} fait.`); };
}

// ---------- Le PDF ----------
export function dessinerPdf(liste) {
  const d = pdf.document(), G = 50, D = pdf.L - 50;
  for (const f of liste) {
    d.page(); let y = 70; d.t(G, y, f.avoirDe ? 'AVOIR' : 'FACTURE', { taille: 22, gras: true }).t(D, y - 6, `N° ${f.n}`, { gras: true, taille: 12, droite: true }).t(D, y + 10, `Date : ${jour(f.d)}`, { droite: true, gris: true });
    if (f.avoirDe) d.t(G, y + 18, `Annule la facture n° ${f.avoirDe}`, { gris: true });
    y = 130; const bloc = (x, t, l) => { d.t(x, y, t, { gris: true, taille: 9 }); l.filter(Boolean).forEach((s, k) => d.t(x, y + 16 + k * 14, s, { gras: !k })); return l.filter(Boolean).length; };
    const h = Math.max(bloc(G, 'Vendeur', [...pdf.couper(`${f.s.nom}, EI`, 230, 10, true), ...pdf.couper(f.s.adr, 230), f.s.siren ? `SIREN ${f.s.siren.replace(/(\d{3})(?=\d)/g, '$1 ')}` : 'SIRET en cours d\'attribution']), bloc(320, 'Client', [...pdf.couper(f.c.nom, 225, 10, true), ...pdf.couper(f.c.adr, 225)]));
    y += 50 + h * 14; d.t(G, y, 'Article', { gris: true, taille: 9 }).t(410, y, 'Qté', { gris: true, taille: 9, droite: true }).t(480, y, 'Prix HT', { gris: true, taille: 9, droite: true }).t(D, y, 'Total HT', { gris: true, taille: 9, droite: true }).trait(G, y + 8, D); y += 26;
    for (const [t, p] of f.l) { const l = pdf.couper(`${t} (article d'occasion)`, 310); l.forEach((s, k) => d.t(G, y + k * 13, s)); d.t(410, y, '1', { droite: true }).t(480, y, eur(p), { droite: true }).t(D, y, eur(p), { droite: true }); y += l.length * 13 + 9; if (y > 700) { d.page(); y = 70; } }
    d.trait(G, y - 6, D); y += 18; d.t(480, y, 'Total à payer', { gras: true, taille: 12, droite: true }).t(D, y, eur(total(f)), { gras: true, taille: 12, droite: true }); y += 18; d.t(D, y, TVA, { droite: true, gris: true, taille: 9 });
    y += 40; for (const s of [`Date de la vente : ${jour(f.v)}`, f.avoirDe ? '' : `Facture déjà payée${f.par ? ` par ${f.par}` : ''}. Rien à régler.`, 'Escompte pour paiement anticipé : néant.'].filter(Boolean)) { d.t(G, y, s, { taille: 9 }); y += 14; }
  }
  return d.blob();
}
const donner = (blob, nom) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const telecharger = l => donner(dessinerPdf(l), l.length > 1 ? `factures-${l[0].n}-a-${l.at(-1).n}.pdf` : `${l[0].avoirDe ? 'avoir' : 'facture'}-${l[0].n}.pdf`);

// ---------- Livre des recettes : dans l'ordre des dates, avec le total ----------
function livre(p, pro) {
  const cel = x => { const t = String(x ?? '').replace(/"/g, '""'); return `"${/^[=+@\t\r]|^-(?!\d)/.test(t) ? '\'' + t : t}"`; }, n = x => String(sous(x)).replace('.', ','), l = [...pro].sort((a, b) => a.soldAt - b.soldAt);
  const t = [['Date', 'Client', 'Article', 'Montant (€)', 'Payé par', 'Facture', 'Cotisations'], ...l.map(i => [jour(i.soldAt), deVente(i)?.c.nom || i.acheteur || '', titre(i), n(prix(i)), i.origine === 'ailleurs' ? '' : 'Vinted', faite(i) || '', prelevee(i) ? 'prélevées par Vinted' : '']), ['Total', '', p.nom, n(l.reduce((s, i) => s + prix(i), 0)), '', '', '']];
  donner(new Blob(['\ufeff' + t.map(r => r.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `livre-des-recettes-${p.nom.replace(/\s+/g, '-')}.csv`); toast('Livre des recettes téléchargé.');
}
