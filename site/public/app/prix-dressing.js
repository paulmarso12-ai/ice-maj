// Mon dressing : changer le prix et le prix minimum d'une ou plusieurs annonces.
// Le minimum écrit pour un article passe avant le barème ; il est gardé dans ICE, Vinted ne le voit pas.
import { esc, euro, plur, modal } from './v7/ui.js';
import { sendDress } from './comptes.js';
import { auMoins } from './dressing.js';
import { petit, majPetit } from './benefice.js';
import { prixPret, ficheDe, vendusConnus, vendusTexte, lireVendus } from './prix-vendus.js';
const V_MIN = '8.3.4'; // prix minimum par article depuis le dressing
const nb = t => Number(String(t ?? '').trim().replace(',', '.')) || 0, texte = n => n ? String(n).replace('.', ',') : '';
const nouveau = (a, o, plancher) => {
  const x = nb(o.val), n = !x ? a.prix : o.mode === 'pct' ? a.prix * (1 - x / 100) : o.mode === 'eur' ? a.prix - x : x, r = Math.round(n * 100) / 100, min = Math.max(1, plancher);
  return !x || r >= min ? { n: r } : { n: o.mode === 'fixe' ? min : Math.min(a.prix, min), bloque: true }; // une baisse ne monte jamais le prix
};
// l : annonces choisies ; pour : ce que l'extension attend pour une annonce ; fini, chips, lier : outils de la page ; garder : après un minimum changé
export function changerPrix(l, { pour, fini, chips, lier, garder, fiche }) {
  const seul = l.length === 1, o = { mode: seul ? 'fixe' : 'pct', val: seul ? texte(l[0].prix) : '10' }, avecMin = auMoins(V_MIN);
  const avant = new Map(l.map(a => [a.vintedId, pour(a).plancher])), mins = new Map([...avant].map(([k, v]) => [k, texte(v)]));
  const champ = a => `<span class="saisie"><input data-min="${esc(a.vintedId)}" inputmode="decimal" value="${esc(mins.get(a.vintedId))}" placeholder="Aucun" aria-label="Prix minimum${seul ? '' : ' : ' + esc(a.titre)}"> €</span>`;
  const prix = `<span class="saisie"><input id="drV" inputmode="decimal" value="${esc(o.val)}" aria-label="${seul ? 'Nouveau prix' : 'Valeur'}"> <i id="drU"></i></span>`;
  const haut = seul ? `<label><span>Nouveau prix</span>${prix}</label>${avecMin ? `<label><span>Prix minimum</span>${champ(l[0])}</label>` : ''}` : chips('mode', [['pct', 'Baisser en %'], ['eur', 'Baisser en €'], ['fixe', 'Prix fixe']], 'pct') + prix;
  const v = modal({ titre: seul ? 'Changer le prix' : `Changer ${plur(l.length, 'prix', 'prix')}`, classe: 'petite dr-prix', corps: `<div class="dr-o">${haut}</div>
    <div class="dr-px${avecMin && !seul ? ' min' : ''}" id="drPx">${avecMin && !seul ? '<div class="dr-t"><span></span><small>Nouveau prix</small><small>Minimum</small></div>' : ''}${l.map(a => `<div data-l="${esc(a.vintedId)}"><span>${esc(a.titre)}</span><s>${euro(a.prix)}</s><b></b><small></small>${petit(fiche(a), a.prix)}${avecMin && !seul ? champ(a) : ''}</div>`).join('')}</div>
    ${seul && !l[0].mid && !l[0].brouillon && prixPret() ? '<p class="muted dr-vd" id="drVd" role="status"></p>' : ''}${avecMin ? '<p class="muted">ICE ne descend jamais sous ton minimum. Les acheteurs ne le voient pas.</p>' : ''}`, pied: '<button type="button" class="btn primary" id="drGo">Enregistrer</button>' });
  // le minimum du barème dépend du prix : tant qu'on n'y touche pas, il n'empêche pas de baisser le prix
  const borne = a => !change(a) && a.plancherSource === 'bareme' ? 0 : nb(mins.get(a.vintedId));
  const change = a => nb(mins.get(a.vintedId)) !== avant.get(a.vintedId), ligne = a => v.$$('[data-l]').find(x => x.dataset.l === a.vintedId), saisie = a => v.$$('[data-min]').find(x => x.dataset.min === a.vintedId);
  const vu = () => {
    o.val = v.$('#drV').value; v.$('#drU').textContent = o.mode === 'pct' ? '%' : '€'; let bon = /^\s*(\d+([.,]\d*)?)?\s*$/.test(o.val), fait = false;
    for (const a of l) {
      const t = mins.get(a.vintedId), m = nb(t), r = nouveau(a, o, borne(a)), z = ligne(a);
      const mal = avecMin && (!/^\s*(\d+([.,]\d*)?)?\s*$/.test(t) || change(a) && m > Math.max(a.prix, nouveau(a, o, 0).n));
      z.querySelector('b').textContent = euro(r.n); z.querySelector('s').hidden = r.n === a.prix; majPetit(z.querySelector('.bn'), fiche(a), r.n); z.querySelector('small').textContent = mal ? 'minimum trop haut' : r.bloque ? 'ton minimum' : '';
      if (avecMin) saisie(a).classList.toggle('mal', mal);
      if (mal) bon = false; if (r.n !== a.prix || avecMin && change(a)) fait = true;
    }
    v.$('#drGo').disabled = !bon || !fait;
  };
  lier(v, o, vu); v.$('#drV').oninput = vu; for (const i of v.$$('[data-min]')) i.oninput = () => { mins.set(i.dataset.min, i.value); vu(); };
  vu(); v.$('#drV').select();
  if (v.$('#drVd')) { // ce que des articles semblables ont vraiment été vendus, lu sur la page Vinted de cette annonce
    const z = v.$('#drVd'), f = ficheDe(l[0]), dire = x => { z.innerHTML = x?.n ? `${vendusTexte(x)}.` : x ? 'Vinted ne montre pas de prix vendus pour cet article.' : '<button type="button" class="vf-lien">Voir à quel prix ça s\'est vendu</button>'; const b = z.querySelector('button'); if (b) b.onclick = async () => { z.textContent = 'ICE lit les prix vendus sur Vinted…'; try { dire(await lireVendus(l[0], f)); } catch (e) { z.textContent = `${e.message}.`; } }; };
    vendusConnus(f).then(dire);
  }
  for (const i of [v.$('#drV'), ...v.$$('[data-min]')]) i.onkeydown = e => { if (e.key === 'Enter' && !v.$('#drGo').disabled) v.$('#drGo').click(); };
  v.$('#drGo').onclick = async e => {
    e.target.disabled = true; const m = avecMin ? l.filter(change) : [], mini = a => nb(mins.get(a.vintedId)), px = l.filter(a => nouveau(a, o, borne(a)).n !== a.prix);
    if (m.length) {
      const r = await sendDress({ type: 'dressPlanchers', annonces: m.map(a => ({ ...(a.mid ? { compte: a.mid } : {}), vintedId: a.vintedId, itemId: a.iceId || null, plancher: mini(a) || null })) }); if (!r?.ok) { v.fermer(); return fini(r); }
      for (const a of m) { a.plancher = mini(a); a.plancherMain = !!a.plancher; a.plancherSource = a.plancher ? 'main' : ''; }
    }
    const r = px.length ? await sendDress({ type: 'dressTaches', kind: 'edit', annonces: px.map(a => ({ ...pour(a), plancher: borne(a) })), params: { prix: { mode: o.mode, valeur: nb(o.val), min: 0, arrondi: false }, ajout: '', remplacer: { de: '', par: '' } } }) : { ok: true };
    v.fermer(); fini(r, px.length > 1 ? 'ICE change les prix, une annonce après l\'autre.' : px.length ? 'ICE change le prix sur Vinted.' : m.length > 1 ? 'Prix minimums enregistrés.' : 'Prix minimum enregistré.', !px.length);
    if (m.length) garder(m.some(a => !a.plancher)); // minimum retiré : on relit celui qui s'applique maintenant
  };
}
