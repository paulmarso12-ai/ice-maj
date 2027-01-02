// Prix d'après les annonces semblables de Vinted (extension 8.9.7), montré dans la fiche : la fourchette, ou pourquoi le prix de l'IA est resté.
import { esc, plur } from './v7/ui.js';
const euros = x => `${String(Math.round(Number(x) * 100) / 100).replace('.', ',')}\u00a0€`;
const RAISONS = [[/^pas de marque connue/, () => 'brand not known'], [/^type d'article/, () => 'item type not recognised'], [/^(seulement|aucune annonce)/, () => 'not enough similar listings on Vinted'], [/pause/, () => 'Vinted asked for a break'], [/^assez de recherches/, () => 'many searches this hour'], [/vérification/, () => 'Vinted asks for a check'],
  [/^tes prix habituels/, () => 'your usual prices come first'], [/^ta règle/, () => 'your price rule comes first'], [/^ta consigne pour ce lot/, () => 'your instruction for this batch comes first'], [/^ta consigne pour tous/, () => 'your instruction for all your batches comes first']];
export function prixVu(it, f) {
  const m = it.marche, n = Number(m?.n) || 0, vu = n >= 5, pris = m?.applique && f.justification_prix === m.phrase;
  const ia = !pris && f.justification_prix ? `<p class="muted">${esc(f.justification_prix)}</p>` : ''; if (!m || m.raison === 'réglage éteint') return ia;
  const ou = m.q1 === m.q3 ? `<b>${euros(m.q1)}</b>` : `<b>${euros(m.q1)}</b> to <b>${euros(m.q3)}</b>`;
  const fourchette = vu ? `<p class="muted mc-v"><span>${plur(n, "similar listing", "similar listings")} on Vinted: ${ou}, middle price <b>${euros(m.mediane)}</b>.</span> <small>Listed prices, not sale prices.</small></p>` : '';
  const vendus = m.vendus?.n ? `<p class="muted mc-v"><span>${plur(m.vendus.n, "similar item sold", "similar items sold")} : ${m.vendus.q1 === m.vendus.q3 ? `<b>${euros(m.vendus.q1)}</b>` : `<b>${euros(m.vendus.q1)}</b> to <b>${euros(m.vendus.q3)}</b>`}.</span>${m.applique && vu ? ' <small>ICE starts from a price in between.</small>' : ''}</p>` : '';
  const retour = pris && Number(f.prix_ia) > 0 && Number(f.prix_ia) !== Number(f.prix_conseille) ? `<p><a href="#" data-a="prixIA">Use the AI price instead (${euros(f.prix_ia)})</a></p>` : '';
  const r = !m.applique && (RAISONS.find(([x]) => x.test(m.raison || ''))?.[1]() || 'Vinted didn\'t answer');
  return ia + fourchette + vendus + retour + (r ? `<p class="muted">AI price kept: ${r}.</p>` : '');
}
