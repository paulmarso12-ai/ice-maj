// Retouche simple d'une photo : lumière, contraste, couleurs, inclinaison, cadrage. Aucune IA, tout se fait dans le navigateur.
// L'aperçu (CSS) et la photo finale (canvas) suivent exactement les mêmes réglages.
export const NEUTRE = { lumiere: 1, contraste: 1, couleurs: 1, angle: 0, cadrage: 1 };
export const CURSEURS = { lumiere: ['Lumière', 0.7, 1.4, 0.01], contraste: ['Contraste', 0.7, 1.4, 0.01], couleurs: ['Couleurs', 0.5, 1.6, 0.01], angle: ['Inclinaison', -10, 10, 0.5], cadrage: ['Zoom', 1, 1.4, 0.01] };
const entre = (v, a, b) => Math.min(b, Math.max(a, v)), r3 = v => Math.round(v * 1000) / 1000;
export const neutre = r => !r || Object.keys(NEUTRE).every(k => (r[k] ?? NEUTRE[k]) === NEUTRE[k]) && !r.auto;
// Réglages de la personne par-dessus la correction automatique de cette photo
export const cumuler = (r, a) => a ? { ...r, lumiere: r3(r.lumiere * a.lumiere), contraste: r3(r.contraste * a.contraste), couleurs: r3(r.couleurs * a.couleurs) } : r;
export const filtre = r => `brightness(${r.lumiere}) contrast(${r.contraste}) saturate(${r.couleurs})`;
// Agrandissement qu'il faut pour qu'aucun coin vide n'apparaisse quand la photo est penchée
export const grossir = (r, w, h) => { const t = Math.abs(r.angle) * Math.PI / 180; return r.cadrage * (Math.cos(t) + Math.max(w / h, h / w) * Math.sin(t)); };
export const enCss = (r, w, h) => ({ filter: filtre(r), transform: `rotate(${r.angle}deg) scale(${r3(grossir(r, w, h))})` });

// Correction automatique : une photo sombre est éclaircie, une photo terne reprend du contraste. Reste léger : le vêtement garde sa vraie couleur.
export async function auto(blob) {
  const b = await createImageBitmap(blob, { resizeWidth: 64, resizeHeight: 64 }), c = new OffscreenCanvas(64, 64), g = c.getContext('2d'); g.drawImage(b, 0, 0); b.close();
  const d = g.getImageData(0, 0, 64, 64).data, l = []; let s = 0;
  for (let i = 0; i < d.length; i += 4) { l.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); s += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }
  l.sort((x, y) => x - y); const m = l.reduce((x, y) => x + y, 0) / l.length, bas = l[Math.floor(l.length * 0.03)], haut = l[Math.floor(l.length * 0.97)];
  return { lumiere: r3(entre(1 + (135 - m) / 135 * 0.5, haut > 245 ? 0.95 : 0.97, haut > 245 ? 1.08 : 1.25)), contraste: r3(entre(1 + (200 - (haut - bas)) / 200 * 0.35, 1, 1.18)), couleurs: s / l.length < 60 ? 1.05 : 1 };
}
export async function appliquer(blob, r, max = 1600, q = 0.92) {
  const b = await createImageBitmap(blob), k = Math.min(1, max / Math.max(b.width, b.height)), w = Math.round(b.width * k), h = Math.round(b.height * k), c = new OffscreenCanvas(w, h), g = c.getContext('2d'), z = grossir(r, w, h);
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.filter = filtre(r); g.translate(w / 2, h / 2); g.rotate(r.angle * Math.PI / 180); g.scale(z, z); g.drawImage(b, -w / 2, -h / 2, w, h); b.close();
  return c.convertToBlob({ type: 'image/jpeg', quality: q });
}
