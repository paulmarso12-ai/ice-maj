// Un vrai fichier Excel (.xlsx), fabriqué ici sans rien envoyer : une feuille, première ligne en gras et figée, nombres et dates reconnus comme tels.
const te = new TextEncoder(), xml = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
function zip(fichiers) { // rangé sans compression
  const corps = [], index = []; let pos = 0;
  for (const [nom, texte] of fichiers) {
    const n = te.encode(nom), d = te.encode(texte), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), s = crc(d);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, s, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, s, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, pos, true);
    corps.push(h.buffer, n, d); index.push(c.buffer, n); pos += 30 + n.length + d.length;
  }
  const t = index.reduce((s, x) => s + x.byteLength, 0), f = new DataView(new ArrayBuffer(22)); f.setUint32(0, 0x06054b50, true); f.setUint16(8, fichiers.length, true); f.setUint16(10, fichiers.length, true); f.setUint32(12, t, true); f.setUint32(16, pos, true);
  return new Blob([...corps, ...index, f.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const col = k => (k >= 26 ? col(Math.floor(k / 26) - 1) : '') + String.fromCharCode(65 + k % 26);
// lignes : textes comme dans l'export. genres[k] : 'n' (nombre, « 12,5 »), 'd' (date, « 29/12/2026 ») ou rien (texte)
export function excel(lignes, genres, feuille = 'ICE') {
  const cel = (t, k, r) => {
    const ref = `${col(k)}${r + 1}`, v = String(t ?? ''); if (!v) return ''; const n = r && genres[k] === 'n' ? Number(v.replace(',', '.')) : NaN, d = r && genres[k] === 'd' && /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(v);
    if (Number.isFinite(n)) return `<c r="${ref}"><v>${n}</v></c>`; if (d) return `<c r="${ref}" s="2"><v>${Date.UTC(+d[3], d[2] - 1, +d[1]) / 864e5 + 25569}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${r ? '' : ' s="1"'}><is><t xml:space="preserve">${xml(r ? v.replace(/^'(?=[=+@-])/, '') : v)}</t></is></c>`; // une cellule texte n'est jamais lue comme une formule
  };
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', T = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', M = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const larg = lignes[0].map((_, k) => Math.min(48, Math.max(9, ...lignes.slice(0, 300).map(l => String(l[k] ?? '').length + 2))));
  return zip([
    ['[Content_Types].xml', `${T}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${M}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}styles+xml"/></Types>`],
    ['_rels/.rels', `${T}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${T}<workbook ${NS} xmlns:r="${R}"><sheets><sheet name="${xml(feuille.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${T}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${T}<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${T}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larg.map((l, k) => `<col min="${k + 1}" max="${k + 1}" width="${l}" customWidth="1"/>`).join('')}</cols><sheetData>${lignes.map((l, r) => `<row r="${r + 1}">${l.map((t, k) => cel(t, k, r)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ]);
}
