// ICE v7.1 – prix remisé d'un favori, commun au service (background.js) et aux onglets Vinted (content/auto.js).
// v7.7 : + barème d'offre directe par type d'article (iceBareme).
// Règles : toujours sous le prix affiché, jamais sous le plancher, jamais sous la moitié du prix, jamais sous 1 €.
(() => {
  const r2 = n => Math.round(n * 100) / 100;
  // Arrondi : à l'euro (règle de départ de Paul) ou « au plus juste » comme un autre outil (10 c sous 15 €, 50 c jusqu'à 25 €, 1 € au-dessus).
  const pasDe = (v, arrondi) => arrondi === 'fin' ? (v < 15 ? 0.1 : v <= 25 ? 0.5 : 1) : 1;
  const fmt = n => { n = r2(Number(n) || 0); return Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','); };
  // o = { plancher, valeur (9), unite ('pct' | 'eur'), arrondi ('euro' | 'fin') }
  function iceRemise(prix, o = {}) {
    prix = r2(Number(prix) || 0); const plancher = r2(Number(o.plancher) || 0);
    if (!prix) return { remise: null };
    const val = Math.max(0, Number(o.valeur ?? 9) || 0);
    let r = o.unite === 'eur' ? prix - val : prix * (1 - val / 100);
    const pas = pasDe(r, o.arrondi);
    r = r2(Math.round(r / pas) * pas);
    if (r >= prix) r = r2(Math.floor((prix - 0.001) / pas) * pas); // au moins un cran sous le prix
    const min = Math.max(plancher, prix / 2, 1);
    if (r < min) r = r2(Math.ceil((min - 0.001) / pas) * pas);
    if (r >= prix) return { remise: null, alerte: plancher && plancher >= prix - pas ? `Pas de remise possible : le prix (${fmt(prix)} €) est déjà au plancher (${fmt(plancher)} €). Vérifie le prix plancher.` : `Pas de remise possible sur ${fmt(prix)} €.` };
    return { remise: r };
  }
  // ---------- v7.7 : barème d'offre directe par type d'article ----------
  // Barème (27/12/2026) : -5 € sur le prix affiché (-2 € de plus si l'article est en ligne depuis longtemps),
  // jamais sous un minimum par type : pantalon en velours 10 € (8 € si longtemps), jean 20 € (18 € si longtemps).
  // Toujours : jamais moins de la moitié du prix, jamais sous 1 €, offre en euros ronds.
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const PIECES = ['pantalon', 'jean', 'jeans', 'chino', 'cargo', 'jogging', 'jogger', 'short', 'bermuda', 'pull', 'sweat', 'sweatshirt', 'hoodie', 'gilet', 'cardigan', 'veste', 'blouson', 'doudoune', 'manteau', 'parka', 'trench', 'blazer', 'chemise', 'surchemise', 'tshirt', 't-shirt', 'tee-shirt', 'polo', 'debardeur', 'top', 'jupe', 'robe', 'salopette', 'combinaison', 'legging', 'sac', 'casquette', 'bonnet', 'echarpe', 'chaussures', 'baskets', 'bottes', 'boots'];
  // Le type d'un article, d'après son titre : le premier vêtement nommé (« Veste en jean » = une veste, pas un jean)
  function iceTypeArticle(titre) {
    const t = norm(titre), mots = t.split(/[^a-z0-9'-]+/).filter(Boolean);
    let piece = '';
    for (let i = 0; i < mots.length; i++) {
      const m = mots[i];
      if (!PIECES.includes(m)) continue;
      if ((m === 'jean' || m === 'jeans') && ['en', 'de', 'facon', 'style', 'bleu', 'effet'].includes(mots[i - 1])) continue; // matière ou couleur
      piece = m; break;
    }
    const velours = /velours|cotele|corduroy/.test(t);
    if (['pantalon', 'jean', 'jeans', 'chino'].includes(piece) && velours) return 'velours';
    if (piece === 'jean' || piece === 'jeans' || (piece === 'pantalon' && /\b(jean|jeans|denim)\b/.test(t))) return 'jean';
    return '';
  }
  // « Ajouté il y a 3 semaines » (page Vinted d'une annonce) → nombre de jours
  function iceJoursTexte(txt) {
    const t = norm(txt).replace(/\s+/g, ' ');
    if (!t) return null;
    if (/seconde|minute|heure|instant|aujourd|hour|minute|second|just now|today/.test(t)) return 0;
    if (/hier|yesterday/.test(t)) return 1;
    const n = (t.match(/(\d+)/) || [])[1], k = n ? Number(n) : /\b(un|une|a|an|one)\b/.test(t) ? 1 : null;
    if (k == null) return null;
    if (/jour|day/.test(t)) return k;
    if (/semaine|week/.test(t)) return 7 * k;
    if (/mois|month/.test(t)) return 30 * k;
    if (/\ban|ans|annee|year/.test(t)) return 365 * k;
    return null;
  }
  // Règles en plus, écrites par l'utilisateur : une par ligne, « mot du titre : minimum / minimum si longtemps »
  function iceReglesTexte(txt) {
    return String(txt || '').split(/\n+/).map(l => l.match(/^\s*([^:]{2,40}?)\s*:\s*(\d+(?:[.,]\d+)?)\s*(?:€\s*)?(?:\/\s*(\d+(?:[.,]\d+)?))?/)).filter(Boolean)
      .map(m => ({ mot: norm(m[1]).trim(), min: Number(m[2].replace(',', '.')), minLong: m[3] != null ? Number(m[3].replace(',', '.')) : null }))
      .filter(r => r.mot && r.min >= 0);
  }
  // v8.9.10 : baisse en % par catégorie, une règle par ligne : « pull : 10 », « doudoune, gilet : 15 / 20 » (20 % si l'annonce est là
  // depuis longtemps), « jean levi's : 12 ». Le signe moins et le « % » sont permis (« pull : -10 % »). Une virgule sépare des mots
  // qui ont le même pourcentage ; plusieurs mots sans virgule doivent tous être là (une marque et une pièce).
  const motsDe = x => norm(x).replace(/[’'`]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  function icePctTexte(txt) {
    return String(txt || '').split(/\n+/).map((l, ligne) => {
      const m = l.match(/^\s*([^:]{2,80}?)\s*:\s*-?\s*(\d+(?:[.,]\d+)?)\s*%?\s*(?:\/\s*-?\s*(\d+(?:[.,]\d+)?)\s*%?)?\s*$/); if (!m) return null;
      const pct = Number(m[2].replace(',', '.')), pctLong = m[3] != null ? Number(m[3].replace(',', '.')) : null;
      const bouts = m[1].split(/[,;]|\bet\b/i).map(x => x.trim().toLowerCase()).filter(x => motsDe(x).length), groupes = bouts.map(motsDe);
      if (!groupes.length || !(pct > 0 && pct <= 90) || (pctLong != null && !(pctLong > 0 && pctLong <= 90))) return null;
      return { groupes, noms: bouts.map(x => x.slice(0, 40)), pct, pctLong, ligne, texte: m[1].trim().slice(0, 60) };
    }).filter(Boolean);
  }
  // Une pièce écrite dans une règle (« pulls », « jeans », « doudounes », « cardigan ») sous sa forme simple ; '' si ce n'est pas une pièce
  const pieceMot = w => { for (const m of [w, w.replace(/[sx]$/, ''), w + 's']) if (m.length > 1 && PIECES.includes(m)) return SYNO[m] || m; return ''; };
  // La pièce de l'article : celle du titre (« Veste en jean Levi's » = une veste ; « Pantalon Levi's denim » = un jean),
  // sinon la dernière nommée par sa catégorie Vinted (« Pulls et sweats > Sweats à capuche » = un sweat)
  function pieceArticle(titre, categorie) {
    let p = icePiece(titre);
    if (p === 'pantalon' && /\b(jean|jeans|denim)\b/.test(norm(titre))) p = 'jean';
    if (p) return p;
    const mots = norm(categorie).split(/[^a-z0-9'-]+/).filter(Boolean);
    for (let i = mots.length - 1; i >= 0; i--) { const m = pieceMot(mots[i]); if (m && !(m === 'jean' && ['en', 'de', 'facon', 'style', 'effet'].includes(mots[i - 1]))) return m; }
    return '';
  }
  const FAMILLE = { pantalon: ['jean', 'chino', 'cargo'] }; // un jean est aussi un pantalon : « pantalon velours » va à un « Jean velours côtelé »
  // La règle la plus précise qui va à l'article : le plus de mots, puis la pièce exacte, puis la marque, puis un mot du titre, puis la première écrite.
  // Une pièce de la règle doit être LA pièce de l'article (un « pull » ne prend pas la règle « jean » parce que son titre dit « façon jean ») ;
  // les autres mots (marque, matière, homme / femme) peuvent être dans le titre, la marque ou la catégorie.
  function icePctRegle(regles, info = {}) {
    if (!regles?.length) return null;
    const ens = x => new Set(motsDe(x)), titre = ens(info.titre), marque = ens(info.marque), tout = new Set([...titre, ...marque, ...ens(info.categorie)]);
    const a = (S, w) => S.has(w) || S.has(w + 's') || S.has(w + 'x') || (w.length > 3 && /[sx]$/.test(w) && S.has(w.slice(0, -1)));
    const piece = pieceArticle(info.titre, info.categorie);
    const mieux = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
    let best = null, bs = null;
    for (const r of regles) for (const [gi, g] of (r.groupes || []).entries()) {
      let ok = true, exacte = 1;
      for (const w of g) {
        const p = g.length > 1 && a(marque, w) ? '' : pieceMot(w); // « polo ralph lauren » sur une marque « Polo Ralph Lauren » : « polo » est la marque
        if (!p) { if (!a(tout, w)) { ok = false; break; } }
        else if (p !== piece) { if (FAMILLE[p]?.includes(piece)) exacte = 0; else { ok = false; break; } }
      }
      if (!ok) continue;
      const sc = [g.length, exacte, g.some(w => a(marque, w)) ? 1 : 0, g.some(w => a(titre, w)) ? 1 : 0, -r.ligne];
      if (!bs || mieux(sc, bs)) { best = { ...r, mots: r.noms?.[gi] || g.join(' ') }; bs = sc; }
    }
    return best;
  }
  // b = { baisse, baisseLong, jours, velours, veloursLong, jean, jeanLong, autres: [{ mot, min, minLong }], pct: [règles en %] }
  // v8.9.10 : info peut aussi porter marque et categorie (fiche ICE ou page Vinted) : elles servent aux règles en %
  // info = { titre, jours (âge de l'annonce en jours), reposts (republications par ICE) }
  function iceBareme(prix, info = {}, b = {}) {
    prix = r2(Number(prix) || 0);
    if (!prix) return { remise: null };
    const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && v !== '' && v != null ? n : d; };
    const seuil = num(b.jours, 14);
    const long = (Number(info.reposts) || 0) > 0 || (info.jours != null && Number(info.jours) >= seuil);
    const t = norm(info.titre), type = iceTypeArticle(info.titre);
    const perso = (b.autres || []).find(r => r.mot && new RegExp('(^|[^a-z0-9])' + r.mot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(t));
    let min = 0, regle = 'le reste';
    if (perso) { min = long && perso.minLong != null ? perso.minLong : perso.min; regle = perso.mot; }
    else if (type === 'velours') { min = long ? num(b.veloursLong, 8) : num(b.velours, 10); regle = 'pantalon en velours'; }
    else if (type === 'jean') { min = long ? num(b.jeanLong, 18) : num(b.jean, 20); regle = 'jean'; }
    const P = icePctRegle(b.pct, info); // v8.9.10 : baisse en % de sa catégorie, à la place de la baisse en euros
    if (P) {
      const pct = long && P.pctLong != null ? P.pctLong : P.pct, rp = `${P.mots} (-${String(pct).replace('.', ',')} %)`;
      const r = Math.max(Math.ceil(prix * (1 - pct / 100) - 0.5 - 1e-9), Math.ceil(Math.max(min, prix / 2, 1) - 1e-9)); // euro le plus proche, un demi-euro pour l'acheteur
      if (r >= prix) return { remise: null, regle: rp, long, min, pct, alerte: min && min >= prix ? `Pas d'offre : ${fmt(prix)} € est déjà au minimum de ton barème pour « ${regle} » (${fmt(min)} €).` : `Pas d'offre : -${String(pct).replace('.', ',')} % de ${fmt(prix)} € ne fait pas 1 € de moins.` };
      return { remise: r, regle: rp, long, min, pct };
    }
    const baisse = num(b.baisse, 5) + (long ? num(b.baisseLong, 2) : 0);
    const r = Math.ceil(Math.max(prix - baisse, min, prix / 2, 1) - 1e-9);
    if (r >= prix) return { remise: null, regle, long, min, alerte: min && min >= prix ? `Pas d'offre : ${fmt(prix)} € est déjà au minimum de ton barème pour « ${regle} » (${fmt(min)} €).` : `Pas d'offre possible sur ${fmt(prix)} €.` };
    return { remise: r, regle, long, min };
  }
  // v8 : la pièce d'un titre (« Veste en jean Levi's » → veste), synonymes regroupés
  const SYNO = { jeans: 'jean', sweatshirt: 'sweat', hoodie: 'sweat', 't-shirt': 'tshirt', 'tee-shirt': 'tshirt', jogger: 'jogging', boots: 'bottes', cardigan: 'gilet', baskets: 'chaussures' };
  function icePiece(titre) {
    const mots = norm(titre).split(/[^a-z0-9'-]+/).filter(Boolean);
    for (let i = 0; i < mots.length; i++) {
      const m = mots[i]; if (!PIECES.includes(m)) continue;
      if ((m === 'jean' || m === 'jeans') && ['en', 'de', 'facon', 'style', 'bleu', 'effet'].includes(mots[i - 1])) continue;
      return SYNO[m] || m;
    }
    return '';
  }
  // v8 : tailles écrites dans un texte : lettres (XS … 3XL), tailles françaises (32 à 56), W/L des jeans. « 40 » et « W30 » restent distincts.
  function iceTailles(txt) {
    const out = new Set(), t = String(txt || '').toUpperCase().replace(/['’]S\b/g, '').replace(/X{2,3}L/g, m => (m.length - 1) + 'XL').replace(/\b(\d)\s*XL\b/g, '$1XL');
    for (const tok of t.split(/[^A-Z0-9]+/).filter(Boolean)) {
      if (/^(XXS|XS|S|M|L|XL|[2-4]XL)$/.test(tok)) out.add(tok);
      else if (/^(3[2-9]|4\d|5[0-6])$/.test(tok)) out.add(tok);
      else if (/^W\d{2}$/.test(tok)) out.add(tok);
    }
    return out;
  }
  // v8 : couleurs écrites dans un texte, sous leur forme simple (« bleue », « bleus » → bleu ; « marine » compte aussi comme bleu)
  const COULEURS = { noir: 'noir noire noirs noires', blanc: 'blanc blanche blancs blanches', gris: 'gris grise grises anthracite', bleu: 'bleu bleue bleus bleues', marine: 'marine marines',
    rouge: 'rouge rouges', vert: 'vert verte verts vertes', beige: 'beige beiges', marron: 'marron marrons brun brune bruns brunes chocolat', rose: 'rose roses fuchsia', jaune: 'jaune jaunes moutarde',
    orange: 'orange oranges', violet: 'violet violette violets violettes mauve mauves lilas lila prune', kaki: 'kaki kakis', creme: 'creme cremes ecru ecrue ecrus ecrues ivoire', bordeaux: 'bordeaux',
    camel: 'camel cognac', multicolore: 'multicolore multicolores', dore: 'dore doree dores dorees', argente: 'argente argentee argentes argentees', turquoise: 'turquoise turquoises', corail: 'corail', taupe: 'taupe' };
  const MOT_COULEUR = {}; for (const [c, v] of Object.entries(COULEURS)) for (const m of v.split(' ')) MOT_COULEUR[m] = c;
  function iceCouleurs(txt) {
    const out = new Set();
    for (const m of norm(txt).split(/[^a-z]+/)) if (MOT_COULEUR[m]) out.add(MOT_COULEUR[m]);
    if (out.has('marine')) out.add('bleu');
    return out;
  }
  // v8 : la taille au-dessus (sens 1) ou en dessous (sens -1) de celles écrites dans un texte (M → L ; 38 → 39 ou 40 ; W32 → W33 ou W34)
  const LETTRES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
  function iceTaillesVoisines(txt, sens) {
    const out = new Set();
    for (const z of iceTailles(txt)) {
      const i = LETTRES.indexOf(z);
      if (i >= 0) { if (LETTRES[i + sens]) out.add(LETTRES[i + sens]); continue; }
      const w = /^W/.test(z), n = Number(z.replace('W', ''));
      for (const d of [1, 2]) out.add((w ? 'W' : '') + (n + d * sens));
    }
    return out;
  }
  // v8.9.4 : chemin de catégorie d'une page d'annonce Vinted (fil d'Ariane), lu dans le HTML : marche dans un onglet comme dans le service.
  // Balisage de Vinted fin 2026 : <a data-testid="breadcrumb" href="/catalog/2536-doudounes…"><span itemprop="title">Doudounes</span></a>.
  // Le dernier lien « Marque + catégorie » (/brand/) n'est pas une catégorie. L'ancien balisage (itemprop="name") et le JSON-LD restent lus.
  function iceFilAriane(html) {
    const h = String(html || '');
    const dec = s => String(s).replace(/<[^>]*>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(+x))
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    let noms = [], catalogId = 0;
    for (const m of h.matchAll(/<a\b([^>]*\bdata-testid="breadcrumb"[^>]*)>([\s\S]*?)<\/a>/g)) {
      const href = (m[1].match(/\bhref="([^"]*)"/) || [])[1] || '';
      const id = Number((href.match(/\/catalog\/(\d+)/) || [])[1]) || 0;
      if (!id || /\/brand\//.test(href)) continue;
      const t = dec(m[2]); if (t) { noms.push(t); catalogId = id; }
    }
    if (!noms.length) { // ancien balisage (schema.org)
      const i = h.search(/itemtype="[^"]*BreadcrumbList"/);
      if (i >= 0) noms = [...h.slice(i, i + 6000).matchAll(/itemprop="name"[^>]*>([\s\S]*?)<\/(?:span|a|li|div)>/g)].map(m => dec(m[1])).filter(Boolean);
    }
    if (!noms.length) { // JSON-LD
      for (const m of h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
        try { const j = JSON.parse(m[1]); const b = [].concat(j['@graph'] || j).find(o => o && o['@type'] === 'BreadcrumbList'); if (b) { noms = (b.itemListElement || []).map(e => dec(e.name || e.item?.name || '')).filter(Boolean); break; } } catch {}
      }
    }
    noms = noms.filter(n => !/^(accueil|vinted|home)$/i.test(n));
    if (noms.length > 1 && noms.at(-1).endsWith(noms.at(-2))) noms.pop(); // « Marque + catégorie »
    return { chemin: noms.join(' > ').slice(0, 200), catalogId: noms.length ? catalogId : 0 };
  }
  globalThis.iceFilAriane = iceFilAriane;
  globalThis.iceRemise = iceRemise; globalThis.iceFmtPrix = fmt; globalThis.icePiece = icePiece; globalThis.iceTailles = iceTailles;
  globalThis.iceCouleurs = iceCouleurs; globalThis.iceTaillesVoisines = iceTaillesVoisines;
  globalThis.iceBareme = iceBareme; globalThis.iceTypeArticle = iceTypeArticle; globalThis.iceJoursTexte = iceJoursTexte; globalThis.iceReglesTexte = iceReglesTexte;
  globalThis.icePctTexte = icePctTexte; globalThis.icePctRegle = icePctRegle; // v8.9.10
})();
