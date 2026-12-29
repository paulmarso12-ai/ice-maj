// Reconnaître deux photos presque identiques, dans le navigateur, sans IA. Pas d'écran ici : seulement la comparaison.
// L'image est réduite à 48 × 64 ; on la fait glisser un peu sur l'autre (photo reprise à main levée), puis on compare case par case :
// le devant et le dos d'un pull se ressemblent partout, sauf au col ou au logo. C'est cette case-là qui décide.
export const L = 48, H = 64, D = 5;
export async function lire(blob) {
  const m = await createImageBitmap(blob); let c;
  try { c = new OffscreenCanvas(L, H); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, L, H); return signature(x.getImageData(0, 0, L, H).data, m.width / m.height); }
  finally { m.close(); }
}
export function signature(px, forme) {
  const g = new Float32Array(L * H), c = [0, 0, 0]; let s = 0;
  for (let i = 0; i < g.length; i++) { const r = px[i * 4], v = px[i * 4 + 1], b = px[i * 4 + 2]; g[i] = 0.3 * r + 0.59 * v + 0.11 * b; s += g[i]; c[0] += r; c[1] += v; c[2] += b; }
  // même image en 12 × 16 : écarte vite deux photos qui n'ont rien à voir
  const p = new Float32Array(192); for (let i = 0; i < g.length; i++) p[(i / L / 4 | 0) * 12 + (i % L / 4 | 0)] += g[i] / 16;
  return { g, p, forme, moy: s / g.length, c: c.map(x => x / g.length) };
}
function accord(a, b, dx, dy, x0, y0, x1, y1) { // corrélation sur une zone, b décalée de dx, dy
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let y = Math.max(y0, -dy); y < Math.min(y1, H - dy); y++) for (let x = Math.max(x0, -dx); x < Math.min(x1, L - dx); x++) { const p = a.g[y * L + x], q = b.g[(y + dy) * L + x + dx]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
  if (n < 12) return null; const va = aa / n - (sa / n) ** 2, vb = bb / n - (sb / n) ** 2, co = ab / n - sa * sb / n / n;
  return { r: co / Math.sqrt(va * vb + 1e-6), va, vb, ec: Math.sqrt(Math.max(0, va + vb - 2 * co)) }; // ec : écart restant, luminosité moyenne mise à part
}
function loin(a, b) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
    for (let y = Math.max(0, -dy); y < Math.min(16, 16 - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(12, 12 - dx); x++) { const u = a.p[y * 12 + x], v = b.p[(y + dy) * 12 + x + dx]; n++; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
    if ((ab / n - sa * sb / n / n) / Math.sqrt((aa / n - (sa / n) ** 2) * (bb / n - (sb / n) ** 2) + 1e-6) > 0.75) return false;
  }
  return true;
}
// { r : ressemblance d'ensemble, pire : plus grand écart dans une case, col : écart de couleur, dep : déplacement }
export function comparer(a, b) {
  if (Math.abs(a.forme - b.forme) > 0.04) return null;
  const col = Math.max(...[0, 1, 2].map(k => Math.abs((a.c[k] - a.moy) - (b.c[k] - b.moy)))), lum = Math.abs(a.moy - b.moy);
  if (col > 12 || lum > 40 || loin(a, b)) return null;
  let m = { r: -1, dx: 0, dy: 0 };
  for (let dy = -D; dy <= D; dy++) for (let dx = -D; dx <= D; dx++) { const r = accord(a, b, dx, dy, 0, 0, L, H).r; if (r > m.r) m = { r, dx, dy }; }
  let pire = 0; for (let y = 0; y < H; y += 8) for (let x = 0; x < L; x += 8) { const z = accord(a, b, m.dx, m.dy, x, y, x + 8, y + 8); if (z && z.ec > pire) pire = z.ec; }
  return { r: m.r, dx: m.dx, dy: m.dy, pire, col, lum, dep: Math.hypot(m.dx, m.dy) };
}
// La même photo, ou une autre photo de la même vue ? Le grain (tapis, tissu, papier) ne se répète jamais d'une prise à l'autre :
// il est identique quand le fichier a seulement été renommé, recompressé ou réduit. 1 = même grain, 0 = rien en commun.
const GL = 144, GH = 192;
export async function grain(blob) {
  const m = await createImageBitmap(blob), c = new OffscreenCanvas(GL, GH), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, GL, GH); m.close();
  return grainDe(x.getImageData(0, 0, GL, GH).data);
}
export function grainDe(px) {
  const g = new Float32Array(GL * GH), o = new Float32Array(GL * GH); for (let i = 0; i < g.length; i++) g[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
  for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GL - 1; x++) { const i = y * GL + x; const v = g[i] - (g[i - 1] + g[i + 1] + g[i - GL] + g[i + GL]) / 4; o[i] = Math.max(-12, Math.min(12, v)); } // bords forts bornés : le contour du vêtement ne doit pas compter plus que le grain
  return o;
}
export function memeGrain(a, b) { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / Math.sqrt(aa * bb + 1e-6); }
// Réglé le 29/12/2026 sur 162 vraies photos : même photo recompressée, grain 0,99 et plus ; toutes les autres 0,25 au plus.
// Même vue reprise à la main : ressemblance 0,97 à 0,98. Devant et dos, deux jeans, deux étiquettes : 0,86 au plus.
export const copie = (m, g) => !!m && m.r >= 0.98 && g >= 0.85;
export const reprise = m => !!m && m.r >= 0.955 && m.pire <= 33;
// Netteté : somme des petits contrastes de la vignette
export async function nettete(blob) {
  const m = await createImageBitmap(blob), w = Math.min(256, m.width), h = Math.round(m.height * w / m.width), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(m, 0, 0, w, h); m.close(); const d = x.getImageData(0, 0, w, h).data; let s = 0;
  for (let i = 0; i < d.length - w * 4 - 4; i += 4) s += Math.abs(d[i + 1] - d[i + 5]) + Math.abs(d[i + 1] - d[i + 1 + w * 4]);
  return s / (w * h);
}
