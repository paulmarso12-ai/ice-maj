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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="QR code du lien"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const texteTel = vu => vu?.tel ? `Téléphone relié ✓ · vu ${ilya(vu.tel)}` : '⏳ En attente du téléphone : scanne le QR code';

export async function ouvrirTelephone() {
  const v = modal({ titre: 'Ton téléphone', classe: 'tel-modal', corps: '<p class="muted">Préparation du lien…</p>', pied: '<button type="button" class="btn primary" data-x>Fermer</button>' });
  v.$('[data-x]').onclick = () => v.fermer();
  let lien;
  try { lien = await lienTel({ creer: true }); }
  catch (e) { v.$('.v7-mb').innerHTML = `<p>⚠️ ${esc(e.message)}</p>`; return; }
  const dessiner = () => {
    v.$('.v7-mb').innerHTML = `
      <div class="tel-grille">
        <div class="tel-qr">${qrSvg(lien.url)}</div>
        <ol class="tel-etapes">
          <li><b>Vise ce QR code</b> avec l'appareil photo de ton téléphone, puis touche le lien.</li>
          <li><b>Une seule fois :</b> mets la page sur ton écran d'accueil.<br><span class="muted">iPhone : ••• › Partager <span aria-hidden="true">⬆️</span> › « Sur l'écran d'accueil ». Android : ⋮ › « Ajouter à l'écran d'accueil ».</span></li>
          <li>Ensuite, ouvre <b>ICE</b> sur ton téléphone et choisis tes photos : elles arrivent ici, dans ton lot, et ICE les range et rédige les annonces.</li>
          <li>Relis les annonces sur le téléphone, change le prix si besoin et touche <b>Publier</b> : cet ordinateur les met en ligne, avec les délais habituels.</li>
        </ol>
      </div>
      <p class="tel-etat" id="telEtat">${esc(texteTel(null))}</p>
      <p class="muted tel-note">Ordinateur éteint ? Les photos attendent sur le serveur d'ICE jusqu'à 7 jours, et les annonces que tu publies depuis le téléphone partent dès que Chrome s'ouvre. Photos et annonces sont chiffrées entre ton téléphone et ICE : le serveur ne peut pas les lire.</p>
      <details class="tel-plus"><summary>Autres options</summary>
        <p class="muted">Le lien, pour l'ouvrir sur le téléphone autrement (garde-le pour toi : il permet d'envoyer des photos à ton ICE et de publier tes annonces) :</p>
        <div class="tel-lien"><input type="text" readonly value="${esc(lien.url)}" aria-label="Lien du téléphone"><button type="button" class="btn" id="telCopier">Copier</button></div>
        <p><button type="button" class="btn ghost" id="telChanger">Changer de lien</button> <span class="muted">téléphone perdu ? l'ancien lien ne marchera plus</span></p>
      </details>`;
    v.$('#telCopier').onclick = async () => { try { await navigator.clipboard.writeText(lien.url); toast('Lien copié.'); } catch { v.$('.tel-lien input').select(); } };
    v.$('#telChanger').onclick = async () => {
      if (!(await demander('Changer de lien ?', 'L\'ancien QR code et l\'icône ICE déjà sur ton téléphone ne marcheront plus (les photos pas encore reçues et les publications pas encore arrivées sont perdues). Sur le téléphone, supprime l\'ancienne icône puis scanne le nouveau QR code.', 'Changer de lien'))) return;
      try { lien = await changerLienTel(); dessiner(); toast('Nouveau lien prêt : scanne le nouveau QR code.'); } catch (e) { toast('⚠️ ' + e.message); }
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
const resteTxt = ms => { const s = Math.round(ms / 1000); return s < 10 ? 'encore quelques secondes' : s < 60 ? `encore ${Math.ceil(s / 5) * 5} s` : `encore ${Math.ceil(s / 60)} min`; };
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
    t.textContent = plurP(e.recues, 'photo reçue', 'photos reçues'); p.textContent = 'ICE les range dans ton lot.'; i.style.width = '100%';
    cacher = setTimeout(() => { barre.hidden = true; cacher = 0; }, 6000);
  } else {
    t.textContent = 'Photos du téléphone';
    p.textContent = !e.recues ? 'Elles arrivent…' : `${e.recues >= 4 && total > e.recues ? resteTxt(ms / e.recues * (total - e.recues)).replace(/^e/, 'E') + '. ' : ''}ICE les trie dès qu'elles sont toutes là.`;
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
    b.textContent = !iceTel?.jeton ? 'Pas encore relié' : iceTelVu?.tel ? `Téléphone relié ✓ · vu ${ilya(iceTelVu.tel)}` : 'QR code prêt, pas encore scanné';
    b.classList.toggle('ok', !!iceTelVu?.tel);
    const bt = $('#btnTelRg'); if (bt) bt.textContent = iceTel?.jeton ? 'Revoir le QR code' : 'Relier mon téléphone';
  };
  document.querySelector('nav button[data-tab="reglages"]')?.addEventListener('click', () => majReglages());
  chrome.storage.onChanged.addListener((ch, zone) => { if (zone === 'local' && (ch.iceTel || ch.iceTelVu)) majReglages(); if (zone === 'local' && ch.iceTelEnvoi) majBarre(ch.iceTelEnvoi.newValue); });
  majReglages();
  chrome.storage.local.get('iceTelEnvoi').then(r => majBarre(r.iceTelEnvoi)).catch(() => {});
}
