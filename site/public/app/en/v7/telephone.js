// v7.5 : « Depuis le téléphone » : un QR code à scanner une seule fois, puis les photos du téléphone arrivent dans le lot.
// v7.8 : la même page sert aussi de télécommande (relire les annonces et les publier depuis le téléphone).
import { modal, toast, demander, esc, ilya } from './ui.js';
import { C } from './etat.js';
import { lienTel, changerLienTel, recevoirTel } from '../lib/telephone.js';
import qrcode from '../lib/qrcode.js';

// QR code en SVG (net à toutes les tailles), avec sa marge blanche
export function qrSvg(texte) {
  const q = qrcode(0, 'M'); q.addData(texte); q.make();
  const n = q.getModuleCount(), m = 4; let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!q.isDark(r, c)) continue;
      let k = c; while (k + 1 < n && q.isDark(r, k + 1)) k++;
      d += `M${c + m} ${r + m}h${k - c + 1}v1h-${k - c + 1}z`; c = k;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="QR code of the link"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const texteTel = vu => vu?.tel ? `Phone connected ✓ · seen ${ilya(vu.tel)}` : '⏳ Waiting for the phone: scan the QR code';

export async function ouvrirTelephone() {
  const v = modal({ titre: 'Your phone', classe: 'tel-modal', corps: '<p class="muted">Preparing the link…</p>', pied: '<button type="button" class="btn primary" data-x>Close</button>' });
  v.$('[data-x]').onclick = () => v.fermer();
  let lien;
  try { lien = await lienTel({ creer: true }); }
  catch (e) { v.$('.v7-mb').innerHTML = `<p>⚠️ ${esc(e.message)}</p>`; return; }
  const dessiner = () => {
    v.$('.v7-mb').innerHTML = `
      <div class="tel-grille">
        <div class="tel-qr">${qrSvg(lien.url)}</div>
        <ol class="tel-etapes">
          <li><b>Scan this QR code</b> with your phone's camera, then tap the link.</li>
          <li><b>Just once:</b> add the page to your home screen.<br><span class="muted">iPhone: ••• › Share <span aria-hidden="true">⬆️</span> › “Add to Home Screen”. Android: ⋮ › “Add to Home screen”.</span></li>
          <li>After that, open <b>ICE</b> on your phone and choose your photos: they arrive here, in your batch, and ICE sorts them and writes the listings.</li>
          <li>Read the listings on the phone, change the price if needed and tap <b>Publish</b> : this computer puts them online, with the usual delays.</li>
        </ol>
      </div>
      <p class="tel-etat" id="telEtat">${esc(texteTel(null))}</p>
      <p class="muted tel-note">Computer off? The photos wait on ICE's server for up to 7 days, and the listings you publish from the phone go out as soon as Chrome opens. Photos and listings are encrypted between your phone and ICE: the server can't read them.</p>
      <details class="tel-plus"><summary>Other options</summary>
        <p class="muted">The link, to open it on the phone another way (keep it to yourself: it can send photos to your ICE and publish your listings):</p>
        <div class="tel-lien"><input type="text" readonly value="${esc(lien.url)}" aria-label="Phone link"><button type="button" class="btn" id="telCopier">Copy</button></div>
        <p><button type="button" class="btn ghost" id="telChanger">Change the link</button> <span class="muted">lost your phone? the old link will stop working</span></p>
      </details>`;
    v.$('#telCopier').onclick = async () => { try { await navigator.clipboard.writeText(lien.url); toast('Link copied.'); } catch { v.$('.tel-lien input').select(); } };
    v.$('#telChanger').onclick = async () => {
      if (!(await demander('Change the link?', 'The old QR code and the ICE icon already on your phone will stop working (photos not received yet and publications not arrived yet are lost). On the phone, delete the old icon, then scan the new QR code.', 'Change the link'))) return;
      try { lien = await changerLienTel(); dessiner(); toast('New link ready: scan the new QR code.'); } catch (e) { toast('⚠️ ' + e.message); }
    };
  };
  dessiner();
  // Tant que la fenêtre est ouverte : on regarde si le téléphone est passé, et on relève ses photos
  const tour = async () => {
    if (!v.isConnected) return;
    const r = await recevoirTel().catch(() => null);
    if (r?.ordres?.length) chrome.runtime.sendMessage({ type: 'telOrdres', ordres: r.ordres }).catch(() => {}); // v7.8
    const { iceTelVu } = await chrome.storage.local.get('iceTelVu');
    const e = v.$('#telEtat'); if (e) { e.textContent = texteTel(iceTelVu); e.classList.toggle('ok', !!iceTelVu?.tel); }
    if (r?.n && !r.envoi) C.ctx.importerTelephone?.();
    setTimeout(tour, r?.envoi || r?.n ? 1000 : 3000);
  };
  setTimeout(tour, 1500);
}

// Barre « Photos du téléphone » : visible sur tous les écrans pendant qu'elles arrivent, avec le nombre et le temps restant
const plurP = (n, a, b) => `${n} ${n > 1 ? b : a}`;
const resteTxt = ms => { const s = Math.round(ms / 1000); return s < 10 ? 'a few more seconds' : s < 60 ? `${Math.ceil(s / 5) * 5} s left` : `${Math.ceil(s / 60)} min left`; };
let barre = null, cacher = 0, vuEnRoute = '';
function majBarre(e) {
  const cle = e ? `${e.id}|${e.debut}` : '', vieux = !e || Date.now() - e.maj > 5 * 60e3;
  if (vieux || (e.fini && vuEnRoute !== cle)) { if (barre && !cacher) barre.hidden = true; return; } // rien en route : pas de barre au chargement de la page
  if (!barre) {
    barre = document.createElement('div'); barre.id = 'telBarre'; barre.setAttribute('role', 'status');
    barre.innerHTML = '<div class="tb-l"><b></b><span></span></div><div class="tb-b"><i></i></div><p></p>'; document.body.append(barre);
  }
  clearTimeout(cacher); cacher = 0; barre.hidden = false; vuEnRoute = cle;
  const [t, nb, i, p] = ['b', 'span', 'i', 'p'].map(x => barre.querySelector(x)), total = Math.max(1, e.total, e.recues), ms = e.maj - e.debut;
  nb.textContent = e.recues || !e.fini ? `${e.recues} / ${total}` : ''; i.style.width = Math.round(e.recues / total * 100) + '%';
  barre.classList.toggle('attend', !e.recues && !e.fini);
  if (e.fini) {
    t.textContent = plurP(e.recues, 'photo received', 'photos received'); p.textContent = 'ICE is sorting them into your batch.'; i.style.width = '100%';
    cacher = setTimeout(() => { barre.hidden = true; cacher = 0; }, 6000);
  } else {
    t.textContent = 'Photos from the phone';
    p.textContent = !e.recues ? 'They are arriving…' : `${e.recues >= 4 && total > e.recues ? resteTxt(ms / e.recues * (total - e.recues)).replace(/^e/, 'E') + '. ' : ''}ICE sorts them as soon as they are all here.`;
  }
}

// Boutons « Depuis le téléphone » (accueil, page du lot, grand dépôt) et section des Réglages
export function initTelephone(ctx) {
  const $ = s => document.querySelector(s);
  for (const id of ['#btnTel', '#btnTelAccueil', '#bigDropTel', '#btnTelRg']) {
    $(id)?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); ouvrirTelephone(); });
  }
  const majReglages = async () => {
    const b = $('#telRgEtat'); if (!b) return;
    const { iceTel, iceTelVu } = await chrome.storage.local.get(['iceTel', 'iceTelVu']);
    b.textContent = !iceTel?.jeton ? 'Not connected yet' : iceTelVu?.tel ? `Phone connected ✓ · seen ${ilya(iceTelVu.tel)}` : 'QR code ready, not scanned yet';
    b.classList.toggle('ok', !!iceTelVu?.tel);
    const bt = $('#btnTelRg'); if (bt) bt.textContent = iceTel?.jeton ? 'See the QR code again' : 'Connect my phone';
  };
  document.querySelector('nav button[data-tab="reglages"]')?.addEventListener('click', () => majReglages());
  chrome.storage.onChanged.addListener((ch, zone) => { if (zone === 'local' && (ch.iceTel || ch.iceTelVu)) majReglages(); if (zone === 'local' && ch.iceTelEnvoi) majBarre(ch.iceTelEnvoi.newValue); });
  majReglages();
  chrome.storage.local.get('iceTelEnvoi').then(r => majBarre(r.iceTelEnvoi)).catch(() => {});
}
