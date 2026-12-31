// ICE v8 – négociation des offres reçues, par paliers. Décision calculée par le code, jamais par l'IA.
// Commun au service (background.js) et aux tests. Règles :
// - offre au minimum ou plus (minimum = barème de l'utilisateur, sinon prix plancher de la fiche) : acceptée ;
// - en dessous : contre-offres de plus en plus proches du minimum (par défaut 50 % puis 80 % de la baisse permise,
//   puis le minimum = « dernier prix ») ; jamais sous le minimum, jamais deux fois le même prix, toujours sous le prix affiché ;
// - dernier prix déjà proposé (par ICE, ou par l'offre envoyée au favori) : un refus poli, une seule fois ;
// - « souplesse » : accepter jusqu'à X € sous le minimum (0 par défaut : le minimum est respecté à l'euro près).
(() => {
  const r2 = n => Math.round(n * 100) / 100;
  const RYTHMES = { 1: [1], 2: [0.6, 1], 3: [0.5, 0.8, 1] };
  // o = { prix, min, offre, mesOffres: [prix de mes offres déjà faites dans la conversation], refusDeja, rythme: 1|2|3, souplesse }
  function iceNegocier(o = {}) {
    const P = r2(Number(o.prix) || 0), O = r2(Number(o.offre) || 0);
    if (!(O > 0)) return { action: 'rien', raison: 'montant de l\'offre illisible' };
    if (!(P > 0)) return { action: 'pourToi', raison: 'prix de l\'annonce introuvable' };
    let M = r2(Number(o.min) || 0);
    if (!(M > 0)) return { action: 'pourToi', raison: 'minimum inconnu pour cette annonce (ni barème ni prix plancher)' };
    M = Math.min(M, P);
    const souple = Math.max(0, Math.min(5, Number(o.souplesse) || 0));
    const seuil = Math.max(M - souple, P / 2, 1); // jamais sous la moitié du prix, quoi qu'il arrive
    // v8.9.5 : jamais moins que ce que ce même acheteur a déjà proposé dans la conversation (offre remplacée, acceptée ou refusée) :
    // ICE lui repropose ce montant. Vu le 31/12/2026 : 10 € acceptés, puis sa nouvelle offre à 8 € acceptée aussi.
    const avant = (o.offresAcheteur || []).map(Number).filter(n => n > O && n < P);
    if (avant.length && O < P) {
      const haut = r2(Math.max(...avant)), prix = Math.max(haut, Math.ceil(M - 1e-9));
      if (prix < P) {
        const deja = (o.mesOffres || []).map(Number).some(n => Math.abs(n - prix) < 0.01);
        if (deja) return o.refusDeja ? { action: 'rien', min: M, raison: `${prix} € déjà reproposés à cet acheteur` } : { action: 'refus', prix, min: M, raison: `il avait proposé ${haut} €, ${prix} € déjà reproposés` };
        return { action: prix <= M ? 'dernier' : 'contre', prix, min: M, raison: `il avait déjà proposé ${haut} € dans cette conversation` };
      }
    }
    if (O >= P) return { action: 'accepter', prix: O, min: M, raison: 'offre au prix affiché' };
    if (O >= seuil) return { action: 'accepter', prix: O, min: M, raison: O >= M ? `offre ≥ minimum (${M} €)` : `offre à moins de ${souple} € du minimum (${M} €)` };
    const mes = (o.mesOffres || []).map(Number).filter(n => n > 0 && n < P);
    const dernier = mes.length ? Math.min(...mes) : P;
    if (dernier <= M) return o.refusDeja ? { action: 'rien', min: M, raison: `dernier prix (${M} €) déjà donné, refus déjà envoyé` } : { action: 'refus', prix: M, min: M, raison: `dernier prix (${M} €) déjà proposé` };
    const paliers = RYTHMES[Number(o.rythme)] || RYTHMES[3];
    let k = Math.min(mes.length, paliers.length - 1), prix = 0;
    for (; k < paliers.length; k++) {
      prix = Math.ceil(P - paliers[k] * (P - M) - 1e-9); // euros ronds, arrondis vers le haut : jamais sous le minimum
      prix = Math.max(prix, Math.ceil(M - 1e-9));
      if (prix >= P) prix = Math.max(Math.ceil(M - 1e-9), Math.ceil(P - 1 - 1e-9));
      if (prix < dernier) break; // toujours moins cher que ma dernière proposition
    }
    if (!(prix < dernier) || prix >= P) return { action: 'refus', prix: M, min: M, raison: `plus de marge sous ${dernier} €` };
    return { action: prix <= M ? 'dernier' : 'contre', prix, min: M, etape: k + 1, raison: `palier ${k + 1}/${paliers.length}` };
  }
  // Minimum quand l'annonce n'a ni barème ni prix plancher : baisse maximale permise selon le prix affiché (par tranche).
  // paliers = [{ jusqua: 10, euros: 2 }, …, { jusqua: 0, pct: 15 }] : jusqua 0 (ou vide) = au-delà de la dernière tranche
  const PALIERS = [{ jusqua: 10, euros: 2 }, { jusqua: 20, euros: 4 }, { jusqua: 40, euros: 7 }, { jusqua: 80, euros: 12 }, { jusqua: 0, pct: 15 }];
  function iceMinPalier(prix, paliers) {
    const P = r2(Number(prix) || 0); if (!(P > 0)) return 0;
    const l = (Array.isArray(paliers) && paliers.length ? paliers : PALIERS).filter(x => x && (Number(x.euros) > 0 || Number(x.pct) > 0));
    const bornes = l.filter(x => Number(x.jusqua) > 0).sort((a, b) => a.jusqua - b.jusqua), reste = l.filter(x => !(Number(x.jusqua) > 0));
    const t = bornes.find(x => P <= Number(x.jusqua)) || reste[0] || bornes[bornes.length - 1];
    if (!t) return 0;
    const baisse = Number(t.pct) > 0 ? P * Math.min(50, Number(t.pct)) / 100 : Number(t.euros);
    return Math.ceil(Math.max(P - baisse, P / 2, 1) - 1e-9);
  }
  globalThis.iceNegocier = iceNegocier; globalThis.iceMinPalier = iceMinPalier;
})();
