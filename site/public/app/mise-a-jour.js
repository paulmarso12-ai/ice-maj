// Site ICE : dit quand une nouvelle version de l'extension est prête. Le bouton ouvre la page de mise à jour d'ICE ; au retour, le site se recharge.
// Rien avec la version du Chrome Web Store : Chrome la met à jour tout seul. Rien non plus pendant une publication.
import { toast } from './v7/ui.js';
const site = window.iceSite, VERSION = 'https://raw.githubusercontent.com/paulmarso12-ai/ice-maj/main/version.json', HEURE = 36e5, CLE = 'ice-maj-plus-tard';
const plusRecente = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const duStore = () => (document.documentElement.dataset.iceTous || '').split(' ').some(x => { const [id, , canal] = x.split('|'); return id === site.ext.id && canal === 'store'; });
let vu = 0, parti = false, derniere = '';

// La version d'ICE installée, en bas du menu (et sous le compte quand le menu est en haut)
function dessinerVersion() {
  const v = site.ext?.version, neuve = v && !duStore() && derniere && plusRecente(derniere, v), e = !v ? 'aucune' : neuve ? 'neuve' : derniere || duStore() ? 'ok' : 'seule';
  document.querySelectorAll('.ver-ice').forEach(z => {
    if (z.dataset.e === e + v + derniere) return; z.dataset.e = e + v + derniere;
    z.innerHTML = e === 'aucune' ? '<button type="button">Installer l\'extension ICE</button>' : `<span></span>${neuve ? '<button type="button">Mettre à jour</button>' : ''}`;
    if (v) z.firstChild.textContent = 'ICE ' + v + (e === 'ok' ? ' · à jour' : ''); const b = z.querySelector('button'); if (!b) return;
    if (neuve) b.title = `ICE ${derniere} est prête`;
    b.onclick = async () => { if (!v) return dispatchEvent(new Event('ice-installer')); b.disabled = true; if (!await ouvrirMaj()) toast('La page de mise à jour ne s\'ouvre pas. Recharge cette page et réessaie.'); b.disabled = false; };
  });
}
const ouvrirMaj = async () => { try { await site.rpc('page.maj', [], 8000); return parti = true; } catch { return false; } };

async function regarder() {
  dessinerVersion();
  if (!site.ext || duStore() || Date.now() - vu < HEURE) return; vu = Date.now();
  const r = await fetch(VERSION + '?t=' + vu, { cache: 'no-store' }); if (!r.ok) return;
  const v = String((await r.json()).version || ''); if (!/^\d+(\.\d+){0,3}$/.test(v)) return;
  derniere = v; dessinerVersion(); if (!plusRecente(v, site.ext.version)) return;
  const [refusee, quand] = (localStorage.getItem(CLE) || '').split('|'); if (refusee === v && Date.now() - quand < 24 * HEURE) return;
  const q = await chrome.runtime.sendMessage({ type: 'queueStatus' }).catch(() => null); if (q?.queue?.running) { vu = 0; return; }
  if (!document.getElementById('majIce')) montrer(v);
}
function montrer(v) {
  const b = document.createElement('div'); b.id = 'majIce'; b.setAttribute('role', 'status');
  b.innerHTML = '<span></span><button type="button" class="btn primary">Mettre à jour</button><button type="button" class="vf-lien">Plus tard</button>';
  b.firstChild.textContent = `ICE ${v} est prête.`;
  const [maj, tard] = b.querySelectorAll('button');
  maj.onclick = async () => { maj.disabled = true; if (!await ouvrirMaj()) b.firstChild.textContent = 'La page de mise à jour ne s\'ouvre pas. Recharge cette page et réessaie.'; maj.disabled = false; };
  tard.onclick = () => { localStorage.setItem(CLE, v + '|' + Date.now()); b.remove(); };
  document.querySelector('header').after(b);
}
export function initMiseAJour() {
  const f = () => regarder().catch(() => {}); f();
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (parti) return location.reload(); f(); });
}
