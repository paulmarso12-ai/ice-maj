// Ce qu'une vente rapporte : prix − prix d'achat − autres frais (emballage, etc.). Prix d'achat pas connu : on n'affiche rien plutôt qu'un faux chiffre.
// settings.fraisVente : frais par article vendu, pour tous. item.autresFrais : ceux de cet article, à la place (0 compris).
import { C, S } from './v7/etat.js';
import { euro } from './v7/ui.js';
const cent = n => Math.round(n * 100) / 100, ecrire = n => n == null ? '' : String(cent(n)).replace('.', ',');
export const lireNombre = v => { const t = String(v ?? '').trim().replace(/\s|€/g, '').replace(',', '.'), n = Number(t); return t && Number.isFinite(n) && n >= 0 ? cent(n) : null; };
// Prix d'achat : celui noté sur l'article, sinon la part du lot. null = pas connu. Article d'un autre compte : lu dans son Chrome.
export const cout = i => i.mid ? i.coutAchat ?? i.coutCalcule ?? null : i.coutAchat != null ? Number(i.coutAchat) : C.ctx.coutUnitaire(i) || null;
export const frais = i => i.mid ? Number(i.frais) || 0 : i.autresFrais != null ? Number(i.autresFrais) || 0 : Number(S().fraisVente) || 0;
export const poserFrais = (i, f) => { if ((f ?? 0) !== frais(i)) i.autresFrais = f ?? 0; };
export const prevu = (i, prix) => { const c = i ? cout(i) : null; return c == null || !(prix > 0) ? null : cent(prix - c - frais(i)); };
export const signe = v => (v > 0 ? '+ ' : v < 0 ? '− ' : '') + euro(Math.abs(cent(v)));
const teinte = g => g > 0 ? 'plus' : g < 0 ? 'mal' : '';
// Petit texte sous un prix : « Gain 12 € » ou « Perte 3 € »
export const court = g => g == null ? '' : `${g < 0 ? 'Perte' : 'Gain'} ${euro(Math.abs(g))}`;
export const petit = (i, prix) => { const g = prevu(i, prix); return `<small class="bn ${teinte(g)}" title="Prix − prix d'achat − autres frais">${court(g)}</small>`; };
export const majPetit = (e, i, prix) => { if (!e) return; const g = prevu(i, prix); e.textContent = court(g); e.className = 'bn ' + teinte(g); };
const phrase = (i, prix) => { const g = prevu(i, prix); return cout(i) == null ? 'Écris ton prix d\'achat pour voir ton bénéfice.' : g == null ? '' : `Bénéfice prévu : <b class="${teinte(g)}">${signe(g)}</b>`; };
// Total d'une sélection (fenêtre Publier)
export function prevuTotal(l, prix) {
  const g = l.map(i => prevu(i, prix(i))).filter(x => x != null); if (!g.length) return '';
  return `Bénéfice prévu : ${signe(g.reduce((s, x) => s + x, 0))}${g.length < l.length ? ` sur ${g.length} (prix d'achat manquant pour ${l.length - g.length})` : ''}`;
}

// ---------- Fiche d'une annonce : prix d'achat, autres frais, bénéfice qui suit ce qu'on tape ----------
export const blocFiche = i => `<section class="fi-2 fi-bn"><label>Prix d'achat <span class="euro"><input data-bn="cout" inputmode="decimal" placeholder="Pas noté" value="${ecrire(cout(i))}"> €</span></label><label>Autres frais <span class="euro"><input data-bn="frais" inputmode="decimal" placeholder="0" title="Emballage, nettoyage…" value="${ecrire(frais(i) || null)}"> €</span></label><p id="fiBn">${phrase(i, Number(i.status === 'vendue' && i.prixVente || i.fields.prix_conseille))}</p></section>`;
export function lierFiche(P, i, garder) {
  const px = P.querySelector('[data-k="prix_conseille"]'), prix = () => i.status === 'vendue' && Number(i.prixVente) || Number(px.value), dire = () => { P.querySelector('#fiBn').innerHTML = phrase(i, prix()); };
  px.addEventListener('input', dire);
  P.querySelectorAll('[data-bn]').forEach(e => {
    e.oninput = () => {
      const v = lireNombre(e.value), mal = !!e.value.trim() && v == null; e.classList.toggle('mal', mal); if (mal) return;
      if (e.dataset.bn === 'frais') poserFrais(i, v); else if (v == null) delete i.coutAchat; else i.coutAchat = v;
      dire();
    };
    e.onchange = async () => { if (e.classList.contains('mal')) { e.value = ecrire(e.dataset.bn === 'frais' ? frais(i) || null : cout(i)); e.classList.remove('mal'); return; } await garder(i); C.ctx.render(); };
  });
}
