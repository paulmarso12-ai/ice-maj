// ICE – une vente sur un site retire l'annonce des deux autres (demande de Paul, 29/12/2026). Fonctions sans chrome.*, appelées par la
// base elle-même (lib/db.js) : la règle vaut quel que soit l'endroit où la vente est notée. Le retrait est fait par lib/ventes-fond.js.
//   item.venduSur : 'vinted' | 'leboncoin' | 'ebay' (absent : on ne sait pas, par exemple « vendu » coché à la main)
//   item.venteIncertaine : true quand l'annonce a seulement disparu, ou que l'article a été reconnu par son titre : alerte, jamais de retrait seul
//   item.ailleurs.<site>.etat : 'a-retirer' puis 'retiree' ; ailleurs.vinted n'existe que pour une vente faite ailleurs
import { apresVente as apresVenteLbc } from './leboncoin.js';
export const SITES = ['vinted', 'leboncoin', 'ebay'];
export const NOMS = { vinted: 'Vinted', leboncoin: 'Leboncoin', ebay: 'eBay' };
// plusieurs exemplaires (« stock ») : tant qu'il en reste, les annonces des autres sites restent valables
export const resteExemplaire = it => !!(it?.stock?.actif && (Number(it.stock.fait) || 0) < (Number(it.stock.total) || 0));
const poser = (it, site, v) => { it.ailleurs = { ...it.ailleurs, [site]: v }; };
const sansSite = (it, site) => { const a = { ...it.ailleurs }; delete a[site]; if (Object.keys(a).length) it.ailleurs = a; else delete it.ailleurs; };

export function reglerVente(it, now = Date.now()) {
  if (!it || typeof it !== 'object') return it;
  const e = it.ailleurs?.ebay, tsDe = x => Math.max(now, Number(x?.ts || 0) + 1);
  if (it.status === 'vendue') {
    if (resteExemplaire(it)) return it;
    if (it.ailleurs?.leboncoin) apresVenteLbc(it, now);
    // sécurité : jamais de retrait sur le site de la vente (la supprimer pendant la transaction est risqué)
    const l = it.ailleurs?.leboncoin; if (it.venduSur === 'leboncoin' && l?.etat === 'a-retirer') poser(it, 'leboncoin', { ...l, etat: 'vendue', ts: tsDe(l) });
    if (e?.etat === 'publiee' || (it.venduSur === 'ebay' && e?.etat === 'a-retirer')) poser(it, 'ebay', { ...e, etat: it.venduSur === 'ebay' ? 'vendue' : 'a-retirer', avant: 'publiee', ts: tsDe(e), erreur: '' });
    else if (e && ['a-publier', 'en-cours'].includes(e.etat)) sansSite(it, 'ebay');
    if (['leboncoin', 'ebay'].includes(it.venduSur) && it.vintedUrl && (!it.ailleurs?.vinted || it.ailleurs.vinted.etat === 'annulee' || it.ailleurs.vinted.url !== it.vintedUrl)) poser(it, 'vinted', { etat: 'a-retirer', url: it.vintedUrl, ts: tsDe(it.ailleurs?.vinted) });
  } else {
    // vente annulée (ou décochée) avant le retrait : l'annonce est encore en ligne, elle reste. Déjà retirée : rien n'est remis en ligne tout seul.
    for (const s of ['leboncoin', 'ebay']) { const x = it.ailleurs?.[s]; if (x && ['a-retirer', 'vendue'].includes(x.etat) && (x.avant || x.etat === 'vendue')) poser(it, s, { ...x, etat: 'publiee', avant: '', essais: 0, prochain: 0, alerte: 0, ts: tsDe(x), erreur: '' }); }
    if (it.ailleurs?.vinted?.etat === 'a-retirer') poser(it, 'vinted', { ...it.ailleurs.vinted, etat: 'annulee', ts: tsDe(it.ailleurs.vinted) });
    if (it.venduSur) delete it.venduSur; if (it.venteIncertaine) delete it.venteIncertaine;
  }
  return it;
}
// Ce qui reste à retirer pour une fiche vendue
export const aRetirer = it => it?.status === 'vendue' && !resteExemplaire(it) ? SITES.filter(s => it.ailleurs?.[s]?.etat === 'a-retirer' && it.venduSur !== s) : [];
