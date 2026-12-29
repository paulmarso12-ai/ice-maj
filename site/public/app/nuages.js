// Photos depuis Dropbox et Google Drive. Une tuile n'apparaît que si sa clé publique est renseignée (cles-publiques.json, à la construction).
import { modal, toast } from './v7/ui.js';
const CLES = {};
const $ = s => document.querySelector(s), EXT = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
const IC = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const charges = {};
const charger = (src, attrs = {}) => charges[src] ||= new Promise((ok, non) => { const s = document.createElement('script'); s.src = src; Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v)); s.onload = ok; s.onerror = () => { delete charges[src]; s.remove(); non(Error('service injoignable')); }; document.head.append(s); });

// Télécharge les photos choisies (4 à la fois) puis les donne à ICE comme un dossier glissé
async function recuperer(liste, importer, nom) {
  if (!liste.length) return;
  const v = modal({ titre: nom, corps: `<p id="nuTxt" role="status">0/${liste.length} photos récupérées</p>`, classe: 'petite', fermable: false });
  const files = []; let fait = 0, rate = 0, i = 0;
  const un = async () => { while (i < liste.length) { const k = i++, f = liste[k]; try { const r = await fetch(f.url, { headers: f.entetes || {} }); if (!r.ok) throw Error(r.status); const b = await r.blob(); files[k] = new File([b], f.nom, { type: f.type || b.type || 'image/jpeg', lastModified: f.date || Date.now() }); } catch { rate++; } v.$('#nuTxt').textContent = `${++fait}/${liste.length} photos récupérées`; } };
  await Promise.all([un(), un(), un(), un()]); v.fermerSans();
  if (rate) toast(rate === liste.length ? `${nom} n'a pas donné les photos. Réessaie.` : `${rate} photo${rate > 1 ? 's' : ''} non récupérée${rate > 1 ? 's' : ''}.`);
  const bons = files.filter(Boolean); if (bons.length) await importer(bons);
}
const NUAGES = {
  dropbox: { nom: 'Dropbox', on: () => CLES.dropbox, icone: IC('<path d="m7 4 5 3.3L7 10.6 2 7.3 7 4zM17 4l5 3.3-5 3.3-5-3.3L17 4zM7 10.7l5 3.3-5 3.3L2 14l5-3.3zM17 10.7l5 3.3-5 3.3-5-3.3 5-3.3z"/>'),
    pret: () => charger('https://www.dropbox.com/static/api/2/dropins.js', { id: 'dropboxjs', 'data-app-key': CLES.dropbox }),
    choisir: importer => Dropbox.choose({ linkType: 'direct', multiselect: true, extensions: EXT, success: l => recuperer(l.map(f => ({ nom: f.name, url: f.link })), importer, 'Dropbox') }) },
  drive: { nom: 'Google Drive', on: () => CLES.googleCle && CLES.googleClient, icone: IC('<path d="M9 4h6l6.5 11-3 5h-13l-3-5L9 4z"/><path d="M9 4l6.5 11H21.5M15 4 5.5 20M2.5 15H15.5"/>'),
    pret: async () => { await Promise.all([charger('https://apis.google.com/js/api.js'), charger('https://accounts.google.com/gsi/client')]); await new Promise(k => gapi.load('picker', k)); },
    choisir: importer => google.accounts.oauth2.initTokenClient({ client_id: CLES.googleClient, scope: 'https://www.googleapis.com/auth/drive.file', callback: t => {
      if (!t.access_token) return; const P = google.picker, vue = new P.DocsView(P.ViewId.DOCS_IMAGES).setIncludeFolders(true).setMode(P.DocsViewMode.LIST);
      new P.PickerBuilder().addView(vue).enableFeature(P.Feature.MULTISELECT_ENABLED).setLocale('fr').setOAuthToken(t.access_token).setDeveloperKey(CLES.googleCle).setAppId(CLES.googleClient.split('-')[0])
        .setCallback(d => { if (d.action === P.Action.PICKED) recuperer(d.docs.map(f => ({ nom: f.name, type: f.mimeType, date: f.lastEditedUtc, url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`, entetes: { Authorization: `Bearer ${t.access_token}` } })), importer, 'Google Drive'); }).build().setVisible(true);
    } }).requestAccessToken() },
};
export function initNuages(importer) {
  const tel = $('#bigDropTel'); if (!tel) return;
  for (const n of Object.values(NUAGES)) {
    if (!n.on()) continue;
    const a = document.createElement('a'); a.href = '#'; a.className = 'tuile'; a.innerHTML = n.icone + n.nom; tel.before(a);
    let pret = false; const prechauffer = () => n.pret().then(() => { pret = true; }); // chargé au survol : la fenêtre s'ouvre alors dans le clic
    a.onpointerenter = () => prechauffer().catch(() => {}); a.onfocus = a.onpointerenter;
    a.onclick = async e => { e.preventDefault(); e.stopPropagation(); try { if (!pret) await prechauffer(); n.choisir(importer); } catch { toast(`${n.nom} ne répond pas. Vérifie ta connexion et réessaie.`); } };
  }
}
