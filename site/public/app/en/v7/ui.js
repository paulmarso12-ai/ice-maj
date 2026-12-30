// ICE v7.0 – petits outils d'interface partagés (fenêtres, panneau latéral, messages, formats)
export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const euro = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
export const heure = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const jourHeure = t => new Date(t).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const dateCourte = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const ilya = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
export const plur = (n, s, p) => `${n} ${n > 1 ? ({ 'pair of jeans': 'pairs of jeans', ready: 'ready', sold: 'sold', selected: 'selected', price: 'prices', parcel: 'parcels', 'purchase price': 'purchase prices' }[s] || p || s + 's') : s}`;
export function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
export function debounce(fn, ms = 400) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export const send = m => chrome.runtime.sendMessage(m).catch(e => ({ error: e.message }));

// ---------- Fenêtre (modale) ----------
const pile = [];
export function modal({ titre = '', corps = '', pied = '', classe = '', fermable = true, onClose } = {}) {
  const v = el(`<div class="v7-voile"><div class="v7-modal ${classe}" role="dialog" aria-modal="true">
    ${titre !== null ? `<div class="v7-mh"><h2>${titre}</h2>${fermable ? '<button type="button" class="v7-x" title="Close (Esc)">✕</button>' : ''}</div>` : ''}
    <div class="v7-mb">${corps}</div>${pied ? `<div class="v7-mf">${pied}</div>` : ''}</div></div>`);
  document.body.appendChild(v); pile.push(v);
  const fermer = () => { if (!v.isConnected) return; v.remove(); pile.splice(pile.indexOf(v), 1); onClose?.(); };
  v.fermer = fermer;
  v.fermerSans = () => { if (!v.isConnected) return; v.remove(); pile.splice(pile.indexOf(v), 1); }; // sans « onClose »
  v.querySelector('.v7-x')?.addEventListener('click', fermer);
  if (fermable) v.addEventListener('mousedown', e => { if (e.target === v) fermer(); });
  v.$ = s => v.querySelector(s); v.$$ = s => [...v.querySelectorAll(s)];
  return v;
}
export const modaleOuverte = () => pile.length > 0;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && pile.length && !e.defaultPrevented) { const v = pile.at(-1); if (v.querySelector('.v7-x')) { e.preventDefault(); v.fermer(); } } });

// Question oui / non (remplace confirm())
export function demander(titre, texte, oui = 'Yes', non = 'Cancel', danger = false) {
  return new Promise(res => {
    const v = modal({ titre, corps: `<p>${texte}</p>`, pied: `<button type="button" class="btn" data-r="0">${non}</button><button type="button" class="btn ${danger ? 'rouge' : 'primary'}" data-r="1">${oui}</button>`, classe: 'petite', onClose: () => res(false) });
    v.$$('[data-r]').forEach(b => b.onclick = () => { v.fermerSans(); res(b.dataset.r === '1'); });
    v.$('[data-r="1"]').focus();
  });
}
// Choix parmi plusieurs boutons → renvoie la valeur choisie (ou null)
export function choisir(titre, texte, options) {
  return new Promise(res => {
    const v = modal({ titre, corps: `<p>${texte}</p>`, pied: options.map((o, i) => `<button type="button" class="btn ${o.primary ? 'primary' : ''}" data-i="${i}">${o.label}</button>`).join(''), classe: 'petite', onClose: () => res(null) });
    v.$$('[data-i]').forEach(b => b.onclick = () => { v.fermerSans(); res(options[Number(b.dataset.i)].value); });
  });
}

// ---------- Panneau latéral (fiche d'une annonce, Dis-le à ICE, aide) ----------
export function panneau({ classe = '', onClose } = {}) {
  document.querySelector('.v7-panneau.' + (classe || 'x'))?.fermer?.();
  const p = el(`<aside class="v7-panneau ${classe}"></aside>`);
  document.body.appendChild(p); document.body.classList.add('v7-avec-panneau');
  requestAnimationFrame(() => p.classList.add('on'));
  p.fermer = () => { if (!p.isConnected) return; p.remove(); if (!document.querySelector('.v7-panneau')) document.body.classList.remove('v7-avec-panneau'); onClose?.(); };
  p.$ = s => p.querySelector(s); p.$$ = s => [...p.querySelectorAll(s)];
  return p;
}

// ---------- Message bref en bas de l'écran ----------
export function toast(html, { action, onAction, ms = 5000 } = {}) {
  document.querySelector('.v7-toast')?.remove();
  const t = el(`<div class="v7-toast"><span>${html}</span>${action ? `<button type="button">${action}</button>` : ''}</div>`);
  document.body.appendChild(t);
  t.querySelector('button')?.addEventListener('click', () => { t.remove(); onAction?.(); });
  setTimeout(() => t.remove(), ms);
  return t;
}

// ---------- Photos ----------
const urlsGrandes = new Map();
export function grandeUrl(p) { if (!urlsGrandes.has(p.id) || urlsGrandes.get(p.id).blob !== p.blob) { if (urlsGrandes.has(p.id)) URL.revokeObjectURL(urlsGrandes.get(p.id).u); urlsGrandes.set(p.id, { u: URL.createObjectURL(p.blob), blob: p.blob }); } return urlsGrandes.get(p.id).u; }
export function oublierUrl(p, urls) { if (urlsGrandes.has(p.id)) { URL.revokeObjectURL(urlsGrandes.get(p.id).u); urlsGrandes.delete(p.id); } if (urls?.has(p.id)) { URL.revokeObjectURL(urls.get(p.id)); urls.delete(p.id); } }
// Pivote une image de 90° × n (sens des aiguilles d'une montre) → nouveau Blob JPEG
export async function pivoter(blob, quarts = 1, max = 1600, q = 0.92) {
  const n = ((quarts % 4) + 4) % 4; if (!n) return blob;
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = new OffscreenCanvas(n % 2 ? h : w, n % 2 ? w : h); const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2); g.rotate(n * Math.PI / 2); g.drawImage(bmp, -w / 2, -h / 2, w, h); bmp.close();
  return c.convertToBlob({ type: 'image/jpeg', quality: q });
}
// Agrandir une photo (clic pour zoomer, flèches pour passer à la suivante)
export function loupe(photos, i = 0) {
  let k = i;
  const v = el(`<div class="v7-loupe"><img alt=""><button type="button" class="g">‹</button><button type="button" class="d">›</button><button type="button" class="x">✕</button><span class="n"></span></div>`);
  const img = v.querySelector('img');
  const montrer = () => { img.src = grandeUrl(photos[k]); img.classList.remove('zoom'); v.querySelector('.n').textContent = `${k + 1} / ${photos.length}`; };
  img.onclick = e => { e.stopPropagation(); img.classList.toggle('zoom'); if (img.classList.contains('zoom')) suivre(e); };
  const suivre = e => { if (!img.classList.contains('zoom')) return; const r = img.getBoundingClientRect(); img.style.transformOrigin = `${(e.clientX - r.left) / r.width * 100}% ${(e.clientY - r.top) / r.height * 100}%`; };
  img.onmousemove = suivre;
  const fermer = () => { v.remove(); document.removeEventListener('keydown', kb, true); };
  const kb = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); } if (e.key === 'ArrowRight') { k = (k + 1) % photos.length; montrer(); } if (e.key === 'ArrowLeft') { k = (k - 1 + photos.length) % photos.length; montrer(); } };
  v.querySelector('.g').onclick = e => { e.stopPropagation(); k = (k - 1 + photos.length) % photos.length; montrer(); };
  v.querySelector('.d').onclick = e => { e.stopPropagation(); k = (k + 1) % photos.length; montrer(); };
  v.querySelector('.x').onclick = fermer; v.onclick = e => { if (e.target === v) fermer(); };
  document.addEventListener('keydown', kb, true); document.body.appendChild(v); montrer();
}

// ---------- Dictée (le micro du navigateur, en français) ----------
export function dictee(cible, bouton) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Dictation is not available in this browser.'); return; }
  if (bouton._rec) { bouton._rec.stop(); return; }
  const r = new SR(); r.lang = 'fr-FR'; r.interimResults = true; r.continuous = true;
  const base = cible.value ? cible.value.trimEnd() + ' ' : '';
  r.onresult = e => { let t = ''; for (const x of e.results) t += x[0].transcript; cible.value = base + t; };
  r.onend = () => { bouton.classList.remove('rec'); bouton._rec = null; cible.dispatchEvent(new Event('change')); };
  r.onerror = e => { toast(e.error === 'not-allowed' ? 'Allow the microphone to dictate.' : 'Dictation interrupted (' + e.error + ').'); };
  bouton._rec = r; bouton.classList.add('rec'); r.start();
}

// ---------- Fichiers déposés (dossier ou photos) ----------
export async function fichiersDeposes(dt) {
  const out = [];
  const lireEntree = async e => {
    if (!e) return;
    if (e.isFile) { const f = await new Promise((res, rej) => e.file(res, rej)).catch(() => null); if (f) out.push(f); return; }
    if (e.isDirectory) { const r = e.createReader(); let lot; do { lot = await new Promise(res => r.readEntries(res, () => res([]))); for (const x of lot) await lireEntree(x); } while (lot.length); }
  };
  const entrees = [...(dt.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entrees.length) for (const e of entrees) await lireEntree(e); else out.push(...(dt.files || []));
  return out;
}
