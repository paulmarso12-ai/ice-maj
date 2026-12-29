// Site ICE : page « Journal ». Ce qu'ICE va faire (publier, écrire, republier, baisser) et ce qu'il a fait, jour par jour.
import { C, S } from './v7/etat.js';
import { esc, euro, plur } from './v7/ui.js';
const $ = s => document.querySelector(s), J = 864e5;
const minuit = t => new Date(t).setHours(0, 0, 0, 0), plus = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const nom = i => `« ${i?.fields?.titre || i?.apercu || 'Sans titre'} »`, heure = t => new Date(t).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', ' h ');
const jour = t => { const n = Math.round((minuit(t) - minuit(Date.now())) / J); return n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : n === -1 ? 'Hier' : new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase()); };
const nombre = (v, d) => Number(v) > 0 ? Number(v) : d;

// Étale les tâches quotidiennes : au plus `max` par jour, la plus ancienne d'abord
function etaler(l, max) { const n = new Map(); return l.sort((a, b) => a.ts - b.ts).map(x => { let d = Math.max(minuit(x.ts), minuit(Date.now())); while ((n.get(d) || 0) >= max) d = plus(d, 1); n.set(d, (n.get(d) || 0) + 1); return { ...x, ts: d, flou: true }; }); }
export async function aVenir() {
  const { queue: q, msgQ } = await chrome.storage.local.get(['queue', 'msgQ']), st = S(), out = [], now = Date.now(), items = new Map(C.ctx.items.map(i => [i.id, i]));
  if (q?.running) {
    if (q.current) out.push({ ts: now, t: `Publie ${q.current.titre ? `« ${q.current.titre} »` : nom(items.get(q.current.itemId))}`, q: 'En cours', g: 'annonces' });
    const pas = nombre(q.espacement, (nombre(st.delaiMin, 3) + nombre(st.delaiMax, 8)) / 2) * 6e4; let t = Math.max(now, q.pauseJusqua || q.nextAt || now);
    for (const id of q.ids || []) { if (items.has(id)) out.push({ ts: t, t: `Publier ${nom(items.get(id))}`, q: `vers ${heure(t)}`, g: 'annonces' }); t += pas; }
  }
  const m = (msgQ?.tasks || []).length; if (m && st.envoiAuto) { const t = Math.max(now, msgQ.nextAt || now); out.push({ ts: t, t: plur(m, 'message à envoyer', 'messages à envoyer'), q: `à partir de ${heure(t)}`, g: 'messages' }); }
  const el = C.ctx.items.filter(i => i.status === 'publiee' && i.vintedUrl && i.publishedAt), fin = plus(minuit(now), 8), prevu = new Set();
  if (st.repostAuto) for (const x of etaler(el.map(i => ({ i, ts: i.publishedAt + nombre(st.repostJours, 14) * J })), nombre(st.repostMaxJour, 5))) if (x.ts < fin) { prevu.add(x.i.id); out.push({ ts: x.ts, flou: true, t: `Republier ${nom(x.i)}`, q: 'dans la journée', g: 'annonces' }); }
  if (st.baisseAuto) for (const x of etaler(el.filter(i => !prevu.has(i.id)).map(i => ({ i, ts: Math.max(i.publishedAt, i.baisseAt || 0) + nombre(st.baisseJours, 7) * J })), nombre(st.baisseMaxJour, 10))) if (x.ts < fin) out.push({ ts: x.ts, flou: true, t: `Baisser le prix de ${nom(x.i)}`, q: 'jamais sous ton minimum', g: 'annonces' });
  return out.sort((a, b) => a.ts - b.ts);
}
// Une ligne pour l'accueil : la prochaine chose qu'ICE fera tout seul
export async function prochaine() {
  const l = await aVenir(); if (!l.length) return null; const n = l.filter(x => minuit(x.ts) === minuit(l[0].ts)).length;
  return { t: l[0].t + (n > 1 ? ` et ${plur(n - 1, 'autre action', 'autres actions')}` : ''), q: l[0].flou ? jour(l[0].ts) : minuit(l[0].ts) === minuit(Date.now()) ? l[0].q : `${jour(l[0].ts)} ${l[0].q}` };
}
async function passe() {
  const [{ msgQ }, dr] = await Promise.all([chrome.storage.local.get('msgQ'), chrome.runtime.sendMessage({ type: 'dressEtat' }).catch(() => null)]), out = [];
  for (const l of dr?.log || []) { const m = /^([✓✗])\s*(.+)$/.exec(l.t || ''); if (m && l.ts && !/^baisse de prix/.test(m[2])) out.push({ ts: l.ts, t: m[2].replace(/^./, c => c.toUpperCase()), q: m[1] === '✗' ? 'Pas fait' : '', g: 'annonces', mal: m[1] === '✗' }); }
  for (const i of C.ctx.items) {
    const copie = i.origine === 'vinted' || i.origine === 'ailleurs', re = i.repostsAt || [];
    if (i.publishedAt && (!copie || re.length)) out.push({ ts: i.publishedAt, t: `${re.length ? 'Republié' : i.vintedBrouillon ? 'Envoyé en brouillon' : 'Mis en ligne'} ${nom(i)}`, q: i.prixAffiche ? euro(i.prixAffiche) : '', g: 'annonces' });
    for (const b of i.baisses || []) if (b.ts) out.push({ ts: b.ts, t: `Prix baissé ${nom(i)}`, q: `${euro(b.avant)}, puis ${euro(b.apres)}`, g: 'annonces' });
    if (i.status === 'vendue' && i.soldAt) out.push({ ts: i.soldAt, t: `Vendu ${nom(i)}`, q: euro(Number(i.prixVente) || 0), g: 'ventes', bien: true });
  }
  for (const l of msgQ?.log || []) { const m = /^([✓→✗⏸])\s*(.+)$/.exec(l.t || ''); if (m && l.ts) out.push({ ts: l.ts, t: m[2].replace(/^./, c => c.toUpperCase()), q: '', g: 'messages', mal: m[1] === '✗' }); }
  return out.filter(x => x.ts <= Date.now() + 6e4).sort((a, b) => b.ts - a.ts);
}

let vue = 'venir', genre = 'tout', montre = 60, rendu = 0;
const GENRES = [['tout', 'Tout'], ['annonces', 'Annonces'], ['ventes', 'Ventes'], ['messages', 'Messages']];
export async function dessinerJournal() {
  if ($('#tab-journal').hidden) return; const n = ++rendu, tout = vue === 'venir' ? await aVenir() : await passe(); if (n !== rendu) return;
  document.querySelectorAll('#joVues button').forEach(b => { b.classList.toggle('on', b.dataset.vue === vue); b.setAttribute('aria-pressed', String(b.dataset.vue === vue)); });
  const l = vue === 'passe' && genre !== 'tout' ? tout.filter(x => x.g === genre) : tout, jours = new Map(); for (const x of l.slice(0, montre)) { const k = minuit(x.ts); (jours.get(k) || jours.set(k, []).get(k)).push(x); }
  $('#joCorps').innerHTML = (vue === 'passe' && tout.length ? `<span class="chips one ac-per" role="group" aria-label="Quoi">${GENRES.map(([k, t]) => `<button type="button" data-g="${k}" class="${k === genre ? 'on' : ''}" aria-pressed="${k === genre}">${t}</button>`).join('')}</span>` : '')
    + ([...jours].map(([k, x]) => `<h2>${jour(k)}</h2><div class="ac-c ac-liste">${x.map(e => `<div class="ac-l jo"><time>${e.flou ? '' : heure(e.ts)}</time><span>${esc(e.t)}</span><small class="${e.bien ? 'plus' : e.mal ? 'mal' : ''}">${esc((vue === 'venir' && !e.flou && e.q !== 'En cours' ? '' : e.q) || (e.mal ? 'Pas envoyé' : ''))}</small></div>`).join('')}</div>`).join('')
      || `<div class="ac-c ac-vide jo-v"><b>${vue === 'venir' ? 'Rien de prévu' : 'Rien pour l\'instant'}</b><span>${vue === 'venir' ? 'Quand tu publies un lot, ou si la republication est allumée, tout ce qu\'ICE va faire s\'affiche ici.' : 'Ce qu\'ICE fait pour toi s\'affichera ici, jour par jour.'}</span></div>`)
    + (l.length > montre ? '<button type="button" class="btn" data-suite>Voir plus</button>' : '');
}
export function initJournal() {
  $('#joVues').onclick = e => { const b = e.target.closest('[data-vue]'); if (b) { vue = b.dataset.vue; montre = 60; dessinerJournal(); } };
  $('#joCorps').onclick = e => { const b = e.target.closest('[data-g],[data-suite]'); if (!b) return; if (b.dataset.g) { genre = b.dataset.g; montre = 60; } else montre += 100; dessinerJournal(); };
  chrome.storage.onChanged.addListener((ch, zone) => { if (zone === 'local' && (ch.queue || ch.msgQ)) dessinerJournal().catch(() => {}); });
}
