// ICE v7.6 – Réglages : une rubrique à la fois, choisie dans le menu de gauche (icônes au trait, même style que la barre du dressing).
// Le menu et l'en-tête de chaque rubrique sont fabriqués à partir des attributs data-* des blocs .rg-sec d'app.html.
const IC = {
  ia: '<path d="M10.5 4.5c.6 3.7 2.3 5.4 6 6-3.7.6-5.4 2.3-6 6-.6-3.7-2.3-5.4-6-6 3.7-.6 5.4-2.3 6-6z"/><path d="M18 14.5c.25 1.5.95 2.2 2.5 2.5-1.55.3-2.25 1-2.5 2.5-.25-1.5-.95-2.2-2.5-2.5 1.55-.3 2.25-1 2.5-2.5z"/>',
  photos: '<rect x="3.5" y="6.5" width="13" height="13" rx="2"/><path d="M7.5 3.5h11a2 2 0 0 1 2 2v11"/><circle cx="8" cy="10.5" r="1.3"/><path d="M16.5 16.5l-4-4-7 7"/>',
  tel: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  pub: '<path d="M21 3L10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/>',
  republier: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4.5V9h-4.5"/>',
  style: '<path d="M4 20h4.2L19 9.2a2 2 0 0 0 0-2.83l-1.37-1.37a2 2 0 0 0-2.83 0L4 15.8V20z"/><path d="M13.5 6.5l4 4"/>',
  fav: '<path d="M12 20.5s-8-4.7-8-10.6A4.4 4.4 0 0 1 8.4 5.5c1.6 0 2.9.8 3.6 2 .7-1.2 2-2 3.6-2A4.4 4.4 0 0 1 20 9.9c0 5.9-8 10.6-8 10.6z"/>',
  auto: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6l1-8z"/>',
  msg: '<path d="M20.5 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.4A8 8 0 1 1 20.5 11.5z"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01"/>',
  compte: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  sauve: '<path d="M4.5 8.5h15v10a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5v-10z"/><rect x="3" y="4.5" width="18" height="4" rx="1"/><path d="M10 12.5h4"/>',
  maj: '<path d="M12 3.5v11"/><path d="M7.5 10L12 14.5 16.5 10"/><path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
};
export const icone = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;
const CLE = 'ice-rg-rubrique'; // dernière rubrique ouverte (retrouvée à la prochaine visite)
let secs = [], nav = null, courante = null;

export function initReglages(ctx) {
  nav = document.getElementById('rgNav'); secs = [...document.querySelectorAll('#settings > .rg-sec')];
  if (!nav || !secs.length) return;
  let groupe = null, html = '';
  for (const s of secs) {
    const d = s.dataset;
    s.setAttribute('role', 'tabpanel'); s.setAttribute('aria-labelledby', 'rgL-' + s.id);
    s.insertAdjacentHTML('afterbegin', `<div class="rg-h"><span class="rg-hic">${icone(d.ic)}</span><div><h2>${d.titre}</h2>${d.desc ? `<p>${d.desc}</p>` : ''}</div></div>`);
    if (d.groupe !== groupe) { if (groupe !== null) html += '</div>'; groupe = d.groupe; html += `<div class="rg-g" role="presentation"><div class="rg-gt">${groupe}</div>`; }
    html += `<a href="#" id="rgL-${s.id}" data-go="${s.id}" role="tab" aria-controls="${s.id}">${icone(d.ic)}<span>${d.nav || d.titre}</span><i class="rg-pt"${s.hasAttribute('data-pt') ? '' : ' hidden'} title="Nouvelle version disponible"></i></a>`;
  }
  nav.innerHTML = html + '</div>';
  nav.addEventListener('click', e => { const a = e.target.closest('a[data-go]'); if (!a) return; e.preventDefault(); montrer(a.dataset.go); });
  // flèches haut / bas dans le menu, comme une liste d'onglets
  nav.addEventListener('keydown', e => {
    const k = e.key, ids = secs.map(s => s.id); if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(k)) return;
    e.preventDefault(); let i = ids.indexOf(courante);
    i = k === 'ArrowDown' ? (i + 1) % ids.length : k === 'ArrowUp' ? (i - 1 + ids.length) % ids.length : k === 'Home' ? 0 : ids.length - 1;
    montrer(ids[i], { focus: true });
  });
  let derniere = null; try { derniere = localStorage.getItem(CLE); } catch {}
  montrer(derniere, { garder: false });
  ctx.hooks.ouvrirReglage = ouvrirReglage;
  ctx.hooks.pastilleReglage = pastille;
}

// Montre une seule rubrique (la 1re si l'id est inconnu), sans rien perdre de ce qui est tapé dans les autres
function montrer(id, { focus = false, garder = true } = {}) {
  const s = secs.find(x => x.id === id) || secs[0]; if (!s) return;
  const change = courante !== s.id;
  for (const x of secs) x.hidden = x !== s;
  for (const a of nav.querySelectorAll('a[data-go]')) { const on = a.dataset.go === s.id; a.classList.toggle('on', on); a.setAttribute('aria-selected', String(on)); a.tabIndex = on ? 0 : -1; }
  courante = s.id;
  if (garder) try { localStorage.setItem(CLE, s.id); } catch {}
  if (change && !document.getElementById('tab-reglages')?.hidden) window.scrollTo({ top: 0 });
  if (focus) nav.querySelector(`a[data-go="${s.id}"]`)?.focus();
}

// Ouvre l'onglet Réglages sur une rubrique (bulle « Ça ne part pas ? », retour de mise à jour, bandeau…)
export function ouvrirReglage(id, { diag = false } = {}) {
  const b = document.querySelector('nav button[data-tab="reglages"]');
  if (b && document.getElementById('tab-reglages')?.hidden) b.click();
  montrer(id);
  if (diag) { const d = document.getElementById('rgDiag'); if (d) d.open = true; setTimeout(() => document.getElementById('btnDiag')?.scrollIntoView({ block: 'center' }), 50); }
}

// Petit point bleu dans le menu (ex. nouvelle version d'ICE disponible)
export function pastille(id, on) {
  document.getElementById(id)?.toggleAttribute('data-pt', !!on);
  const p = nav?.querySelector(`a[data-go="${id}"] .rg-pt`); if (p) p.hidden = !on;
}
