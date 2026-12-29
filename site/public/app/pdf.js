// Petit PDF fait dans le navigateur : pages A4, texte Helvetica, traits. t(x, y, texte, { taille, gras, droite, gris }) avec y depuis le haut.
export const L = 595, H = 842;
const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, '‰': 137, 'Š': 138, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, 'œ': 156, 'ž': 158, 'Ÿ': 159, '\u202f': 32, '\u00a0': 32, '−': 45 };
const octets = s => [...s].map(c => { const n = WIN[c] ?? c.codePointAt(0); return n >= 32 && n < 256 ? n : 0; }).filter(Boolean); // émoji et signes inconnus : retirés
const texte = s => '<' + octets(s).map(n => n.toString(16).padStart(2, '0')).join('') + '>';
const toile = new OffscreenCanvas(1, 1).getContext('2d');
export const largeur = (s, taille = 10, gras) => { toile.font = `${gras ? 'bold ' : ''}${taille}px Arial, Helvetica, "Liberation Sans"`; return toile.measureText([...s].filter(c => octets(c).length).join('')).width; };
export function couper(s, max, taille, gras) { // en lignes qui tiennent dans la largeur
  const out = []; for (const par of String(s || '').split('\n')) { let l = ''; for (const m of par.split(/\s+/)) { const e = l ? l + ' ' + m : m; if (l && largeur(e, taille, gras) > max) { out.push(l); l = m; } else l = e; } out.push(l); } return out;
}
export function document() {
  const pages = []; let p;
  const d = {
    page() { pages.push(p = []); return d; },
    t(x, y, s, { taille = 10, gras, droite, gris } = {}) { s = String(s ?? ''); if (droite) x -= largeur(s, taille, gras); p.push(`BT /F${gras ? 2 : 1} ${taille} Tf ${gris ? '0.42 g' : '0 g'} ${x.toFixed(1)} ${(H - y).toFixed(1)} Td ${texte(s)} Tj ET`); return d; },
    trait(x, y, x2) { p.push(`0.8 G 0.7 w ${x} ${H - y} m ${x2} ${H - y} l S`); return d; },
    blob() {
      const n = pages.length, o = [`<</Type/Catalog/Pages 2 0 R>>`, `<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(' ')}]>>`, ...['Helvetica', 'Helvetica-Bold'].map(f => `<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`)];
      for (const [i, c] of pages.entries()) { const s = c.join('\n'); o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${L} ${H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${6 + 2 * i} 0 R>>`, `<</Length ${s.length}>>\nstream\n${s}\nendstream`); }
      let s = '%PDF-1.4\n'; const pos = o.map((x, i) => { const a = s.length; s += `${i + 1} 0 obj\n${x}\nendobj\n`; return a; }), x = s.length;
      s += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n${pos.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${o.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
      return new Blob([s], { type: 'application/pdf' });
    },
  };
  return d;
}
