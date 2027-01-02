// Mon dressing : « Modifier » une annonce déjà sur Vinted (titre, texte, photos). L'extension ouvre la page « Modifier » de Vinted,
// change seulement ce qui a changé ici, puis enregistre. Si les photos ont bougé entre-temps sur Vinted, elle s'arrête sans rien toucher.
import { esc, modal, send, toast } from './v7/ui.js';
import { resize, toDataUrl } from './lib/images.js';
import { sendDress, sendA } from './comptes.js';
const MAX = 20, vinted = u => /^https:\/\/[\w.-]+\.vinted\.net\//.test(u || '');
export async function modifierAnnonce(a, { pour, fini }) {
  let ferme = false; const v = modal({ titre: 'Modifier l\'annonce', classe: 'petite ma', corps: '<p class="muted" role="status">ICE lit ton annonce sur Vinted…</p>', pied: '<button type="button" class="btn primary" id="maGo" disabled>Enregistrer</button>', onClose: () => { ferme = true; urls.forEach(u => URL.revokeObjectURL(u)); } });
  const urls = [], msg = { type: 'annonceLire', vintedId: a.vintedId }, r = a.mid ? await sendA(a.mid, msg) : await send(msg); if (ferme) return;
  const x = r?.annonce; if (!x) { v.fermer(); return toast(esc(r?.error || 'Vinted ne répond pas. Réessaie.')); }
  // les photos d'un autre compte passeraient par son Chrome : trop lourd, on ne change que le texte
  const avecPhotos = !a.mid && x.photos.length > 0 && x.photos.every(p => p.cle && vinted(p.url)), avant = x.photos.map(p => p.cle); let L = x.photos.map(p => ({ ...p }));
  v.$('.v7-mb').innerHTML = `<label>Titre <small id="maN"></small><input id="maT" maxlength="100"></label><label>Texte<textarea id="maD" rows="9"></textarea></label>
    ${avecPhotos ? '<div class="ma-p" id="maP"></div><p class="muted">La première photo est la principale. Les nouvelles photos vont à la fin.</p>' : a.mid ? '<p class="muted">Les photos se changent depuis le Chrome de ce compte.</p>' : ''}
    <p class="muted">L'annonce garde ses vues et ses favoris.</p>`;
  const T = v.$('#maT'), D = v.$('#maD'), go = v.$('#maGo'); T.value = x.titre; D.value = x.description;
  const net = t => t.replace(/\r/g, ''), photosChangees = () => avecPhotos && (L.length !== avant.length || L.some((p, k) => p.cle !== avant[k]));
  const maj = () => {
    v.$('#maN').textContent = `${T.value.length}/100`; const change = net(T.value) !== net(x.titre) || net(D.value) !== net(x.description) || photosChangees();
    go.disabled = !change || !T.value.trim() || !D.value.trim() || avecPhotos && !L.length;
  };
  const photos = () => { if (!avecPhotos) return; v.$('#maP').innerHTML = L.map((p, k) => `<figure><img src="${esc(p.url)}" alt="Photo ${k + 1}" referrerpolicy="no-referrer">${k ? '' : '<em>Principale</em>'}<button type="button" data-x="${k}" aria-label="Retirer la photo ${k + 1}">×</button></figure>`).join('') + (L.length < MAX ? '<label class="ma-a">Ajouter<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label>' : ''); const f = v.$('#maP input'); if (f) f.onchange = () => ajouter([...f.files]); maj(); };
  async function ajouter(fichiers) {
    for (const f of fichiers) {
      if (L.length >= MAX) { toast('Une annonce a 20 photos au plus.'); break; }
      try { const b = await resize(f, 1600, 0.9), u = URL.createObjectURL(b); urls.push(u); L.push({ url: u, neuve: await toDataUrl(b) }); } catch { toast('Cette photo ne s\'ouvre pas. Essaie en JPEG.'); }
    }
    if (!ferme) photos();
  }
  if (avecPhotos) v.$('#maP').onclick = e => { const b = e.target.closest('[data-x]'); if (!b) return; if (L.length === 1) return toast('Il faut au moins une photo.'); L.splice(Number(b.dataset.x), 1); photos(); };
  T.oninput = D.oninput = maj; photos(); maj();
  go.onclick = async () => {
    const fiche = {}; if (net(T.value) !== net(x.titre)) fiche.titre = T.value.trim(); if (net(D.value) !== net(x.description)) fiche.description = net(D.value).trim();
    const params = { ...(Object.keys(fiche).length ? { fiche } : {}), ...(photosChangees() ? { photos: { avant, garder: L.filter(p => p.cle).map(p => p.cle), ajouter: L.filter(p => p.neuve).map(p => p.neuve) } } : {}) };
    go.disabled = true; const s = await sendDress({ type: 'dressTaches', kind: 'edit', annonces: [pour(a)], params }); v.fermer(); fini(s, 'ICE modifie ton annonce sur Vinted.');
  };
}
