// Site ICE : ranger les PDF dans un dossier de l'ordinateur, choisi une fois et retenu (Chrome, Edge). Sans dossier, le PDF part dans les téléchargements.
const peut = () => typeof window.showDirectoryPicker === 'function';
let poignee = null;
const base = (mode, f) => new Promise((ok, ko) => {
  const o = indexedDB.open('ice-dossier', 1); o.onupgradeneeded = () => o.result.createObjectStore('d'); o.onerror = () => ko(o.error);
  o.onsuccess = () => { const b = o.result, t = b.transaction('d', mode), r = f(t.objectStore('d')); t.oncomplete = () => { b.close(); ok(r.result); }; t.onerror = t.onabort = () => { b.close(); ko(t.error); }; };
});
export const dossierPossible = peut;
export const nomDossier = () => poignee?.name || '';
export async function lireDossier() { if (peut()) poignee = await base('readonly', m => m.get('bordereaux')).catch(() => null) || null; }
// Renvoie true si un dossier est choisi, false si la personne ferme la fenêtre
export async function choisirDossier() {
  try { const p = await window.showDirectoryPicker({ id: 'ice-bordereaux', mode: 'readwrite', startIn: 'documents' }); await base('readwrite', m => m.put(p, 'bordereaux')); poignee = p; return true; }
  catch (e) { if (e.name === 'AbortError') return false; throw e; }
}
export async function oublierDossier() { poignee = null; await base('readwrite', m => m.delete('bordereaux')); }
// À appeler dès le clic : Chrome ne demande l'accord que juste après un geste de la personne
export async function accordDossier() {
  if (!poignee) return false; const o = { mode: 'readwrite' };
  try { return await poignee.queryPermission(o) === 'granted' || await poignee.requestPermission(o) === 'granted'; } catch { return false; }
}
const propre = n => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '');
const existe = async n => { try { await poignee.getFileHandle(n); return true; } catch (e) { if (e.name === 'NotFoundError') return false; if (e.name === 'TypeMismatchError') return true; throw e; } };
function telecharger(blob, nom) { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }
// Range le PDF ; rien n'est jamais écrasé (« nom (2).pdf »). Renvoie { dossier } ou { dossier: '', rate } si le PDF est parti dans les téléchargements
export async function rangerPdf(octets, nom, accord) {
  const blob = new Blob([octets], { type: 'application/pdf' }); nom = propre(nom) || 'bordereaux.pdf';
  if (accord && poignee) try {
    const [, b, x] = nom.match(/^(.*?)(\.pdf)?$/i); let n = b + (x || '.pdf'); for (let i = 2; await existe(n); i++) n = `${b} (${i}).pdf`;
    const w = await (await poignee.getFileHandle(n, { create: true })).createWritable(); await w.write(blob); await w.close(); return { dossier: poignee.name };
  } catch (e) { console.warn('dossier', e); }
  telecharger(blob, nom); return { dossier: '', rate: !!poignee };
}
