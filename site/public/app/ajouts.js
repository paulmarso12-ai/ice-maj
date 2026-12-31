// Site ICE : demandes des vendeurs. SKU lu sur une photo, ordre des photos choisi une fois, contrôle de la taille
// avec les mesures, et photo des mesures. Appelé à la fin de la rédaction d'une annonce (v7/templates.js).
import { C, S, sauver, photosDe, lotActuel, majLot, lotParId } from './v7/etat.js';
import { oublierUrl } from './v7/ui.js';
const X = () => C.ctx;

// ---------- Ordre des photos ----------
export const ROLES = { face: 'Face', dos: 'Dos', pliee: 'Pliée', portee: 'Portée', detail: 'Détails', etiquette: 'Étiquettes', defaut: 'Défauts', mesures: 'Mesures' };
export const ordreChoisi = () => { const l = (S().ordrePhotos || []).filter(k => ROLES[k]); return [...l, ...Object.keys(ROLES).filter(k => !l.includes(k))]; };
export function rangerSelonOrdre(it) {
  const tous = new Map(X().photos.map(p => [p.id, p])), ordre = ordreChoisi();
  const rang = id => { const p = tous.get(id), v = p?.generated === 'portee' ? 'portee' : p?.generated === 'mesures' ? 'mesures' : (p?.from && tous.get(p.from) || p)?.vue; const n = ordre.indexOf(v); return n < 0 ? 99 : n; };
  const cles = new Map(it.photoIds.map(id => [id, rang(id)]));
  it.photoIds = [...it.photoIds].sort((a, b) => cles.get(a) - cles.get(b)); // tri stable : à rôle égal, l'ordre de prise de vue reste
}

// ---------- Taille et mesures : prévenir seulement quand l'écart est net ----------
const HAUTS = { h: [['XS', 48], ['S', 51], ['M', 54], ['L', 57], ['XL', 60], ['XXL', 64], ['3XL', 68], ['4XL', 72]], f: [['XXS', 39], ['XS', 42], ['S', 45], ['M', 48], ['L', 51], ['XL', 55], ['XXL', 60], ['3XL', 65]] };
const FR_FEMME = { 32: 'XXS', 34: 'XS', 36: 'S', 38: 'M', 40: 'L', 42: 'XL', 44: 'XXL', 46: '3XL' };
const sans = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function ecartTaille(f) {
  const c = sans(`${f.categorie} ${f.genre} ${f.type}`), l = (f.mesuresListe || []).filter(m => Number(m.cm) > 0);
  if (!l.length || f.provenance?.taille === 'deduit' || /enfant|fille|garcon|bebe/.test(c)) return '';
  const mes = r => l.find(m => r.test(sans(m.nom)));
  const w = Number((String(f.taille_wl || '').match(/W\s?(\d{2})/i) || [])[1]);
  const t = w && mes(/tour de taille|ceinture|largeur (a la )?taille|^taille/);
  if (t) { const tour = t.cm < 65 ? t.cm * 2 : Number(t.cm), lu = Math.round(tour / 2.54); return Math.abs(lu - w) >= 4 ? `Taille à revoir : l'étiquette dit W${w}, la ceinture mesurée donne plutôt W${lu}` : ''; }
  if (/jean|pantalon|short|jupe|robe|chaussure|basket/.test(c)) return '';
  const a = mes(/aisselle|poitrine/); if (!a) return '';
  const femme = /femme/.test(c), table = HAUTS[femme ? 'f' : 'h'], brut = String(f.taille_lettres || f.taille_fr || f.taille || '').trim().toUpperCase();
  const i = table.findIndex(([n]) => n === (femme && FR_FEMME[brut] || brut.replace(/^2XL$/, 'XXL').replace(/^XXXL$/, '3XL'))); if (i < 0) return '';
  const cm = a.cm > 80 ? a.cm / 2 : Number(a.cm), p = table.reduce((b, x, n) => Math.abs(x[1] - cm) < Math.abs(table[b][1] - cm) ? n : b, 0);
  if (Math.abs(p - i) < 2 || Math.abs(cm - table[i][1]) < 7 || (p > i && /oversize|ample|large/.test(sans(f.coupe)))) return '';
  return `Taille à revoir : l'étiquette dit ${table[i][0]}, les ${String(Math.round(cm))} cm aux aisselles font plutôt ${table[p][0]}`;
}

// ---------- Tailles particulières : la lettre que cherchent les acheteurs, et la taille de l'étiquette dans la description ----------
const LACOSTE = { 2: 'XS', 3: 'S', 4: 'M', 5: 'L', 6: 'XL', 7: 'XXL', 8: '3XL', 9: '4XL' };
const COL = { 36: 'XS', 37: 'S', 38: 'S', 39: 'M', 40: 'M', 41: 'L', 42: 'L', 43: 'XL', 44: 'XL', 45: 'XXL', 46: 'XXL' };
const ANS = { f: { 14: ['XS', '34'], 16: ['S', '36'], 18: ['M', '38'] }, h: { 14: ['XS', 'XS'], 16: ['S', 'S'], 18: ['M', 'M'] } };
export function convertirTaille(f, enfantAdulte) {
  delete f.taille_etiquette;
  const c = sans(f.categorie), brut = String(f.taille || f.taille_fr || '').trim(), homme = /^homme/.test(c);
  const poser = (lettres, fr) => { f.taille_etiquette = brut; f.taille_lettres = lettres; f.taille_fr = fr; f.taille_wl = ''; };
  const ans = Number((sans(brut).match(/\b(14|16|18)\s*(?:ans|a|y|years)\b/) || [])[1]);
  if (ans) { if (enfantAdulte && /^(homme|femme)/.test(c)) poser(...ANS[homme ? 'h' : 'f'][ans]); return; }
  if (!homme || /jean|pantalon|short|chaussure|basket|ceinture|costume|veste/.test(c)) return;
  if (/lacoste/.test(sans(f.marque)) && LACOSTE[brut]) return poser(LACOSTE[brut], LACOSTE[brut]);
  if (/chemise/.test(c) && COL[brut]) poser(COL[brut], COL[brut]);
}

// ---------- Mots voulus dans tous les titres du lot ----------
export function avecMots(t, titre, item) {
  const mots = String(lotParId(X().lotDe(item))?.q?.motsTitre || '').trim().split(/\s+/).filter(m => m && !sans(titre).split(/[^a-z0-9']+/).includes(sans(m)));
  return mots.length ? { ...t, titre: [...(t.titre || []), { lit: mots.join(' ') }] } : null;
}

// ---------- Valider depuis la liste ----------
// Possible quand l'annonce est complète et qu'il ne reste qu'un doute à lever ; une info absente se remplit dans la fiche.
export const complete = i => { const f = i.fields; return !!(f.titre && f.marque && f.categorie && Number(f.prix_conseille) >= 1 && (f.taille_fr || f.taille || f.taille_wl || /sans taille|taille unique/i.test(f.categorie))); };
export async function validerDepuisListe(it) { it.tranche = true; it.vu = { ...(it.vu || {}), groupe: true }; if (it.status === 'brouillon') it.status = 'prete'; await X().db.put('items', it); X().render(); }
export const defautDe = i => { const d = String(i.fields.defauts || '').trim(); return /^(aucun.*|rien|ras|-|non|néant)?\.?$/i.test(d) ? '' : d; };

// ---------- Photo des mesures : une copie de la face, avec les mesures écrites dessous ----------
export async function photoMesures(it) {
  const l = (it.fields.mesuresListe || []).filter(m => m?.nom && Number(m.cm) > 0).slice(0, 8), ph = photosDe(it);
  const src = ph.find(p => p.vue === 'face' && !p.generated) || ph.find(p => !p.generated && !p.masquee && p.vue !== 'mesures'); if (!l.length || !src) return false;
  const im = await createImageBitmap(src.blob), L = 1200, hi = Math.round(im.height * L / im.width), rg = Math.ceil(l.length / 2), hb = 56 + rg * 92;
  const c = document.createElement('canvas'); c.width = L; c.height = hi + hb; const x = c.getContext('2d');
  x.drawImage(im, 0, 0, L, hi); im.close?.(); x.fillStyle = '#fff'; x.fillRect(0, hi, L, hb); x.textBaseline = 'middle';
  l.forEach((m, n) => { const x0 = 56 + (n % 2) * (L / 2 - 16), y = hi + 28 + Math.floor(n / 2) * 92 + 46, v = String(m.cm).replace('.', ',') + ' cm', d = x0 + L / 2 - 96;
    x.font = '600 36px Inter, system-ui, sans-serif'; const lv = x.measureText(v).width; x.fillStyle = '#111'; x.fillText(v, d - lv, y);
    x.font = '400 34px Inter, system-ui, sans-serif'; x.fillStyle = '#555'; const nom = m.nom.charAt(0).toUpperCase() + m.nom.slice(1); x.fillText(nom, x0, y, d - lv - x0 - 20); });
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
  const avant = ph.find(p => p.generated === 'mesures'); // refaite : elle garde sa place et reste masquée si elle l'était
  const p = avant || { id: X().uid(), name: 'mesures.jpg', itemId: it.id, order: Date.now(), lotId: it.lotId, generated: 'mesures' };
  p.blob = blob; p.thumb = await X().resize(blob, 256, 0.75);
  if (avant) oublierUrl(p, X().urls);
  else { X().photos.push(p); const i = Math.max(...it.photoIds.map((id, n) => ph.find(y => y.id === id)?.vue === 'mesures' ? n : -1)); i < 0 ? it.photoIds.push(p.id) : it.photoIds.splice(i, 0, p.id); }
  await X().db.put('photos', p); await X().db.put('items', it); return true;
}

// ---------- À la fin de la rédaction d'une annonce ----------
const noter = (f, t) => { f.a_verifier = [/^(rien|aucun|-|ras)?\.?$/i.test(String(f.a_verifier || '').trim()) ? '' : f.a_verifier.trim().replace(/\.$/, ''), t].filter(Boolean).join('. '); };
export async function avantModele(it, lot) { // avant que le titre et la description soient assemblés
  const f = it.fields; f.sku = String(f.sku || '').trim().replace(/^#/, '').replace(/\s+/g, '-');
  if (lot?.q?.sku === 'photo') {
    if (!f.sku) noter(f, 'SKU introuvable sur les photos');
    else if (X().items.some(i => i.id !== it.id && X().lotDe(i) === lot.id && String(i.fields?.sku || '').toLowerCase() === f.sku.toLowerCase())) noter(f, `Le SKU #${f.sku} est déjà pris dans ce lot`);
  }
  convertirTaille(f, S().enfantAdulte);
  const e = ecartTaille(f); if (e) noter(f, e);
}
export async function apresLecture(it, lot) {
  if (lot?.q?.sku === 'photo') for (const p of photosDe(it)) if (p.vue === 'sku' && !p.skuVu) { p.masquee = !S().montrerSku; p.skuVu = true; await X().db.put('photos', p); } // une seule fois : si tu la remets, elle reste
  if (S().photoMesures) await photoMesures(it).catch(e => console.warn(e));
  if (S().rangerPhotos && !it.range) { await X().assurerVues?.(it).catch(() => {}); rangerSelonOrdre(it); it.range = true; }
}

// ---------- Réglages : la liste à ordonner ----------
export function initAjouts() {
  const mots = document.querySelector('#lotMots');
  mots.onchange = async () => { const l = lotActuel(), motsTitre = mots.value.trim().replace(/\s+/g, ' '); await sauver({ lotQ: { ...(S().lotQ || {}), motsTitre } }); if (l && !l.virtuel) await majLot(l.id, { q: { ...(l.q || {}), motsTitre } }); };
  const b = document.querySelector('#ordrePhotos'), sw = document.querySelector('#settings').elements.rangerPhotos; if (!b) return;
  const dessiner = () => { b.hidden = !sw.checked; const l = ordreChoisi();
    b.innerHTML = l.map((k, n) => `<li><b>${n + 1}</b><span>${ROLES[k]}</span><button type="button" data-k="${k}" data-d="-1" aria-label="Monter ${ROLES[k]}" ${n ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button><button type="button" data-k="${k}" data-d="1" aria-label="Descendre ${ROLES[k]}" ${n < l.length - 1 ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></li>`).join(''); };
  b.onclick = async e => { const x = e.target.closest('button'); if (!x) return; e.preventDefault(); const l = ordreChoisi(), i = l.indexOf(x.dataset.k), j = i + Number(x.dataset.d); [l[i], l[j]] = [l[j], l[i]]; await sauver({ ordrePhotos: l }); dessiner(); b.querySelector(`[data-k="${x.dataset.k}"][data-d="${x.dataset.d}"]:not(:disabled)`)?.focus(); };
  sw.addEventListener('change', dessiner); dessiner();
  new MutationObserver(dessiner).observe(document.querySelector('#rgLit'), { attributes: true, attributeFilter: ['hidden', 'class'] });
}
