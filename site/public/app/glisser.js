// Site ICE : glisser des photos, dans un article ou d'un article à l'autre. Un trait montre où la photo va se poser.
let tire = [], apres = null;
export const enGlisse = suite => { if (tire.length && suite) apres = suite; return tire.length > 0; }; // l'écran n'est pas redessiné pendant le geste
export const moitieDroite = (e, x) => { const r = x.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
export const trait = (x, droite) => { x.classList.toggle('ins-d', droite); x.classList.toggle('ins-g', !droite); };
export const sansTrait = Z => Z.querySelectorAll('.cible,.ins-g,.ins-d').forEach(x => x.classList.remove('cible', 'ins-g', 'ins-d'));

// boite : un article ([data-id]) ; neuf : la case « nouvel article » ; ids : les photos prises ; deposer({ ids, article, ref })
export function glisser(Z, { boite, neuf, ids = p => [p], deposer }) {
  // la photo la plus proche du curseur, sur la même ligne d'abord ; avant ou après selon le côté
  const place = (e, z) => {
    let best = null;
    for (const x of z.querySelectorAll('[data-pid]')) {
      const r = x.getBoundingClientRect(), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom), d = dy * 1e4 + Math.abs(e.clientX - (r.left + r.width / 2));
      if (!best || d < best.d) best = { x, d };
    }
    return best && { x: best.x, pid: best.x.dataset.pid, apres: moitieDroite(e, best.x) };
  };
  const fin = () => { tire = []; sansTrait(Z); Z.querySelectorAll('.tire').forEach(x => x.classList.remove('tire')); const f = apres; apres = null; f?.(); };
  Z.addEventListener('dragstart', e => {
    const p = e.target.closest?.('[data-pid]'); if (!p) return;
    tire = ids(p.dataset.pid); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/ice-groupe', p.dataset.pid);
    const r = p.getBoundingClientRect(); e.dataTransfer.setDragImage(p.querySelector('img') || p, e.clientX - r.left, e.clientY - r.top);
    setTimeout(() => Z.querySelectorAll('[data-pid]').forEach(x => x.classList.toggle('tire', tire.includes(x.dataset.pid))));
  });
  Z.addEventListener('dragend', () => { if (tire.length || apres) fin(); });
  Z.addEventListener('dragover', e => {
    if (!tire.length) return; const z = e.target.closest(`${boite},${neuf}`); sansTrait(Z); if (!z) return;
    e.preventDefault(); z.classList.add('cible'); const p = z.matches(neuf) ? null : place(e, z); if (p) trait(p.x, p.apres);
  });
  Z.addEventListener('drop', e => {
    const z = e.target.closest(`${boite},${neuf}`); if (!tire.length || !z) return; e.preventDefault();
    const d = { ids: tire, article: z.matches(neuf) ? null : z.dataset.id, ref: z.matches(neuf) ? null : place(e, z) }; fin(); deposer(d);
  });
}
