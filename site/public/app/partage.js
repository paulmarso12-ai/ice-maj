// Partage du bénéfice d'un ballot avec un associé ou un vendeur. ICE calcule et note ce qui a été versé, il n'envoie jamais d'argent.
// Lot : partage = [{ id, nom, part (%), sur: 'benefice' | 'vendu' }], versements = [{ id, qui, t, m }].
import { lotParId, majLot } from './v7/etat.js';
import { esc, euro, toast, demander } from './v7/ui.js';
const cent = n => Math.round(n * 100) / 100, cle = () => Math.random().toString(36).slice(2, 9);
const nombre = v => { const t = String(v ?? '').trim().replace(/\s|€|%/g, '').replace(',', '.'), n = Number(t); return t && Number.isFinite(n) && n > 0 ? cent(n) : null; }, txt = n => String(n).replace('.', ',');
export function parts(l, r) {
  return (l.partage || []).map(p => { const base = p.sur === 'vendu' ? r.vendu : Math.max(0, r.benefice), du = cent(base * p.part / 100), verse = cent((l.versements || []).filter(x => x.qui === p.id).reduce((s, x) => s + x.m, 0)); return { ...p, du, verse, reste: cent(du - verse) }; });
}
// Ce qui te reste : le bénéfice moins toutes les parts
export const maPart = (l, r) => cent(r.benefice - parts(l, r).reduce((s, p) => s + p.du, 0));
export const resumePartage = (l, r) => { const p = parts(l, r); return p.length ? `<p class="bl-pa">${p.map(x => `${esc(x.nom)} : <b>${euro(x.du)}</b>${x.reste > 0 ? `, encore ${euro(x.reste)} à verser` : x.reste < 0 ? `, ${euro(-x.reste)} versés en trop` : x.du ? ', tout est versé' : ''}`).join(' · ')}</p>` : ''; };
export function blocPartage(l, r) {
  const p = parts(l, r), v = l.versements || [];
  return `<h3>Partage du bénéfice</h3><div id="blP">${p.length ? `<p class="muted">Bénéfice de ce ballot : <b>${euro(r.benefice)}</b>${r.perte ? `, après ${euro(r.perte)} d'articles écartés` : ''}. Ta part : <b>${euro(maPart(l, r))}</b>.${r.sansCout ? ` ${r.sansCout} vente${r.sansCout > 1 ? 's' : ''} sans prix d'achat ne compte${r.sansCout > 1 ? 'nt' : ''} pas.` : ''}</p>
    ${p.map(x => `<div class="bl-q" data-p="${esc(x.id)}"><span><b>${esc(x.nom)}</b><small>${txt(x.part)} % ${x.sur === 'vendu' ? 'du prix de vente' : 'du bénéfice'}</small></span><span class="vt-n"><small>Sa part</small><b>${euro(x.du)}</b></span><span class="vt-n"><small>${x.reste < 0 ? 'Versé en trop' : 'À verser'}</small><b>${euro(Math.abs(x.reste))}</b></span><button type="button" class="btn" data-q="verse">C'est versé</button><button type="button" class="vf-lien" data-q="retirer" aria-label="Retirer ${esc(x.nom)}">Retirer</button></div>`).join('')}
    ${v.length ? `<details class="bl-hi"><summary>Versements notés</summary>${[...v].sort((a, b) => b.t - a.t).map(x => `<div><span>${new Date(x.t).toLocaleDateString('fr-FR')} · ${esc(x.nom || '')}</span><b>${euro(x.m)}</b><button type="button" class="vf-lien" data-effacer="${esc(x.id)}">Effacer</button></div>`).join('')}</details>` : ''}` : '<p class="muted">Tu vends avec quelqu\'un ? ICE calcule sa part. C\'est toi qui la verses.</p>'}
    <form class="bl-n"><input name="nom" maxlength="40" placeholder="Prénom" aria-label="Prénom" autocomplete="off"><label><input name="part" inputmode="decimal" placeholder="50" aria-label="Part en pourcentage"> %</label><select name="sur" aria-label="Calculé sur"><option value="benefice">du bénéfice</option><option value="vendu">du prix de vente</option></select><button type="submit" class="btn">Ajouter</button></form></div>`;
}
export function lierPartage(z, id, apres, compte) {
  if (!z) return;
  z.querySelector('.bl-n').onsubmit = async e => {
    e.preventDefault(); const f = e.target, l = lotParId(id), nom = f.elements.nom.value.trim(), part = nombre(f.elements.part.value), sur = f.elements.sur.value; if (!nom) return f.elements.nom.focus();
    if (!part || part > 100) { toast('Écris un pourcentage entre 1 et 100.'); return f.elements.part.select(); }
    if ((l.partage || []).filter(p => p.sur === sur).reduce((s, p) => s + p.part, 0) + part > 100) { toast('Le total des parts dépasse 100 %.'); return f.elements.part.select(); }
    await majLot(id, { partage: [...(l.partage || []), { id: cle(), nom, part, sur }] }); apres();
  };
  z.addEventListener('click', async e => {
    const b = e.target.closest('[data-q],[data-effacer]'); if (!b) return; const l = lotParId(id);
    if (b.dataset.effacer) { await majLot(id, { versements: (l.versements || []).filter(x => x.id !== b.dataset.effacer) }); return apres(); }
    const p = parts(l, compte()).find(x => x.id === b.closest('[data-p]').dataset.p); if (!p) return;
    if (b.dataset.q === 'retirer') { if (p.verse && !await demander(`Retirer ${p.nom} ?`, 'Ses versements notés sont effacés aussi.', 'Retirer', 'Retour', true)) return; await majLot(id, { partage: l.partage.filter(x => x.id !== p.id), versements: (l.versements || []).filter(x => x.qui !== p.id) }); return apres(); }
    // Montant proposé : ce qui reste à verser. Il reste modifiable avant d'être noté.
    const f = document.createElement('form'); f.className = 'bl-ve'; f.innerHTML = `<span class="saisie"><input inputmode="decimal" aria-label="Montant versé" value="${p.reste > 0 ? txt(p.reste) : ''}"> €</span><button type="submit" class="btn primary">Noter</button>`; b.replaceWith(f); const i = f.querySelector('input'); i.focus(); i.select();
    f.onsubmit = async x => { x.preventDefault(); const m = nombre(i.value); if (!m) return i.select(); const n = lotParId(id); await majLot(id, { versements: [...(n.versements || []), { id: cle(), qui: p.id, nom: p.nom, t: Date.now(), m }] }); apres(); };
  });
}
