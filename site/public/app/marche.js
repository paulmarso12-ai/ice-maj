// Prix d'après les annonces semblables de Vinted (extension 8.9.7), montré dans la fiche : la fourchette, ou pourquoi le prix de l'IA est resté.
import { esc, plur } from './v7/ui.js';
const euros = x => `${String(Math.round(Number(x) * 100) / 100).replace('.', ',')}\u00a0€`;
const RAISONS = [[/^pas de marque connue/, () => 'marque pas connue'], [/^type d'article/, () => 'type d\'article pas reconnu'], [/^(seulement|aucune annonce)/, () => 'pas assez d\'annonces semblables sur Vinted'], [/pause/, () => 'Vinted a demandé une pause'], [/^assez de recherches/, () => 'beaucoup de recherches cette heure-ci'], [/vérification/, () => 'Vinted demande une vérification'],
  [/^tes prix habituels/, () => 'tes prix habituels passent avant'], [/^ta règle/, () => 'ta règle de prix passe avant'], [/^ta consigne pour ce lot/, () => 'ta consigne pour ce lot passe avant'], [/^ta consigne pour tous/, () => 'ta consigne pour tous tes lots passe avant']];
export function prixVu(it, f) {
  const m = it.marche, n = Number(m?.n) || 0, vu = n >= 5, pris = m?.applique && f.justification_prix === m.phrase;
  const ia = !pris && f.justification_prix ? `<p class="muted">${esc(f.justification_prix)}</p>` : ''; if (!m || m.raison === 'réglage éteint') return ia;
  const ou = m.q1 === m.q3 ? `<b>${euros(m.q1)}</b>` : `<b>${euros(m.q1)}</b> à <b>${euros(m.q3)}</b>`;
  const fourchette = vu ? `<p class="muted mc-v"><span>${plur(n, 'annonce semblable', 'annonces semblables')} sur Vinted : ${ou}, prix du milieu <b>${euros(m.mediane)}</b>.</span> <small>Prix affichés, pas prix de vente.</small></p>` : '';
  const vendus = m.vendus?.n ? `<p class="muted mc-v"><span>${plur(m.vendus.n, 'article semblable vendu', 'articles semblables vendus')} : ${m.vendus.q1 === m.vendus.q3 ? `<b>${euros(m.vendus.q1)}</b>` : `<b>${euros(m.vendus.q1)}</b> à <b>${euros(m.vendus.q3)}</b>`}.</span>${m.applique && vu ? ' <small>ICE part d\'un prix entre les deux.</small>' : ''}</p>` : '';
  const retour = pris && Number(f.prix_ia) > 0 && Number(f.prix_ia) !== Number(f.prix_conseille) ? `<p><a href="#" data-a="prixIA">Prendre plutôt le prix de l'IA (${euros(f.prix_ia)})</a></p>` : '';
  const r = !m.applique && (RAISONS.find(([x]) => x.test(m.raison || ''))?.[1]() || 'Vinted n\'a pas répondu');
  return ia + fourchette + vendus + retour + (r ? `<p class="muted">Prix de l'IA gardé : ${r}.</p>` : '');
}
