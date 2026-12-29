// Redimensionne une image en JPEG (pour stocker et pour envoyer à l'IA).
export async function resize(blob, max, quality = 0.85) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return c.convertToBlob({ type: 'image/jpeg', quality });
}
// v7.2 : import — la photo n'est décodée qu'une fois pour la grande image (1600 px) et la vignette (256 px)
export async function preparerPhoto(src, max = 1600, quality = 0.9, tmax = 256, tquality = 0.75) {
  const bmp = src instanceof ImageBitmap ? src : await createImageBitmap(src);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
  const kt = Math.min(1, tmax / Math.max(w, h)), tw = Math.round(w * kt), th = Math.round(h * kt);
  const t = new OffscreenCanvas(tw, th), gt = t.getContext('2d');
  gt.imageSmoothingQuality = 'high'; gt.drawImage(c, 0, 0, tw, th);
  const [blob, thumb] = await Promise.all([c.convertToBlob({ type: 'image/jpeg', quality }), t.convertToBlob({ type: 'image/jpeg', quality: tquality })]);
  return { blob, thumb };
}
// Photo déjà réduite par le téléphone : seulement la vignette, la photo n'est pas recompressée (plus rapide, et aucune perte)
export async function vignettePhoto(src, tmax = 256, tquality = 0.75) {
  const bmp = await createImageBitmap(src), k = Math.min(1, tmax / Math.max(bmp.width, bmp.height)), grande = Math.max(bmp.width, bmp.height);
  const t = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k))), g = t.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, t.width, t.height); bmp.close();
  return { grande, thumb: await t.convertToBlob({ type: 'image/jpeg', quality: tquality }) };
}
export async function toBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function toDataUrl(blob) {
  return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + await toBase64(blob);
}

// Republication : la photo est rendue unique sans rien changer à ce qu'on voit.
// Recadrage de 1 à 2 % (bords seulement), lumière ±1,5 %, quelques pixels modifiés d'un cran,
// nouvelle compression JPEG et aucune métadonnée d'origine. L'article, ses couleurs et ses défauts restent identiques.
export async function varierPhoto(blob) {
  const bmp = await createImageBitmap(blob);
  const r = (a, b) => a + Math.random() * (b - a);
  const cx = Math.round(bmp.width * r(0.005, 0.01)), cy = Math.round(bmp.height * r(0.005, 0.01));
  const w = bmp.width - 2 * cx + Math.round(r(-2, 2)), h = bmp.height - 2 * cy + Math.round(r(-2, 2));
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  g.filter = `brightness(${r(0.985, 1.015).toFixed(3)}) contrast(${r(0.99, 1.01).toFixed(3)})`;
  g.drawImage(bmp, cx + Math.round(r(-2, 2)), cy + Math.round(r(-2, 2)), w, h, 0, 0, w, h);
  bmp.close();
  g.filter = 'none';
  const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < 400; i++) { const p = (Math.floor(Math.random() * w * h)) * 4, k = Math.random() < 0.5 ? -1 : 1; for (let j = 0; j < 3; j++) d.data[p + j] = Math.max(0, Math.min(255, d.data[p + j] + k)); }
  g.putImageData(d, 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: r(0.86, 0.93) });
}
