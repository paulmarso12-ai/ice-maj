// Documentation de l'API : « Copier » sur chaque exemple, et un essai avec sa propre clé (jamais gardée).
const $ = s => document.querySelector(s);
document.querySelectorAll('.cd').forEach(d => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copier';
  b.onclick = async () => { try { await navigator.clipboard.writeText(d.querySelector('code').textContent); b.textContent = 'Copié'; } catch { b.textContent = 'Pas copié'; } setTimeout(() => { b.textContent = 'Copier'; }, 1500); };
  d.append(b);
});
$('#essai').onsubmit = async e => {
  e.preventDefault(); const b = $('#essai button'), z = $('#eR'), dire = t => { z.hidden = false; z.querySelector('code').textContent = t; };
  const cle = $('#eC').value.trim(); if (!/^ice_[\w-]{43}$/.test(cle)) return dire('Cette clé n\'est pas complète. Copie-la depuis ICE : Réglages, API.');
  b.disabled = true;
  try { const r = await fetch('https://ice-ia.ice-annonces.workers.dev/api/v1/' + $('#eQ').value, { headers: { Authorization: 'Bearer ' + cle } }); dire(JSON.stringify(await r.json(), null, 2)); }
  catch { dire('Le serveur d\'ICE ne répond pas. Réessaie dans un instant.'); }
  b.disabled = false;
};
// La documentation entière en texte, avec une consigne prête pour une IA. La clé n'y est jamais.
$('#copieIA').onclick = async e => {
  const b = e.target; b.disabled = true;
  try { const r = await fetch('/api/doc.md'); if (!r.ok) throw 0; await navigator.clipboard.writeText(await r.text()); b.textContent = 'Copié'; } catch { b.textContent = 'Pas copié, réessaie'; }
  b.disabled = false; setTimeout(() => { b.textContent = 'Tout copier pour l\'IA'; }, 2000);
};
