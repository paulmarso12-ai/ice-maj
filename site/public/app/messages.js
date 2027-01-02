// Site ICE : écran Messages. Conversations laissées à l'utilisateur, négociation, réponses, baisse de prix.
// Les réglages sont ceux de l'extension (lib/settings.js) ; ici, seulement ce qui n'est pas un simple champ du formulaire.
import { C, S, sauver } from './v7/etat.js';
import { toast, esc } from './v7/ui.js';
import { v82, auMoins } from './dressing.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

// ---------- Champs du formulaire (appelé par enregistrerReglages, app.js) ----------
export function lireMessages(fd, el) {
  for (const k of ['negoAuto', 'relanceAuto', 'convientPasAuto', 'baisseAuto', 'photoPorteeConv', 'mesuresEstimees', 'prixMarche', 'notifVentes', 'notifOffres', 'notifPourToi']) fd[k] = el[k].checked;
  const nb = (k, d, min, max) => { const v = Number(String(fd[k] ?? '').replace(',', '.')); fd[k] = String(fd[k] ?? '').trim() !== '' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d; };
  nb('negoRythme', 3, 1, 3); nb('negoSouplesse', 0, 0, 5); nb('relanceHeures', 24, 1, 168);
  nb('baisseValeur', 5, 0.5, 50); nb('baisseJours', 7, 1, 90); nb('baisseMaxTotal', 30, 1, 50); nb('repostApresBaisse', 0, 0, 90);
}

// ---------- À toi de répondre ----------
const adresse = l => { try { const u = new URL(l, 'https://www.vinted.fr'); return u.origin === 'https://www.vinted.fr' ? u.href : 'https://www.vinted.fr/inbox'; } catch { return 'https://www.vinted.fr/inbox'; } };
const quand = ts => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
async function traiter(m) { const r = await chrome.runtime.sendMessage({ type: 'pourToiFait', ...m }); if (r?.error) toast(esc(r.error)); await dessinerPourToi(); }
// Avec l'extension 8.2 : la conversation se lit et la réponse s'écrit ici. Avant : un lien vers Vinted.
const lireListe = async () => { const r = v82() ? await chrome.runtime.sendMessage({ type: 'pourToiListe' }).catch(() => null) : null; if (r?.ok) return { ...r, liste: r.liste.sort((x, y) => y.ts - x.ts) }; const { msgQ } = await chrome.storage.local.get('msgQ'); return { liste: [...(msgQ?.pourToi || [])].sort((a, b) => b.ts - a.ts) }; };
const brouillons = new Map(); let ouverte = '', suivies = new Set(), tour = 0;
const bulles = t => String(t || '').split('\n').reduce((l, x) => { const m = /^(ACHETEUR(?: \([^)]*\))?|MOI \(vendeur\)|Vinted) : (.*)$/.exec(x); if (m) l.push({ q: m[1][0] === 'A' ? 'eux' : m[1][0] === 'M' ? 'moi' : 'vinted', t: m[2] }); else if (l.length && x.trim()) l.at(-1).t += '\n' + x; return l; }, []).slice(-8);
async function envoyer(x, zone, b) {
  const texte = zone.value.trim(); if (!texte) return zone.focus(); b.disabled = true;
  const r = await chrome.runtime.sendMessage({ type: 'reponseEnvoyer', conv: x.conv, texte }).catch(e => ({ error: e.message }));
  if (!r?.ok) { b.disabled = false; return toast(esc((r?.error || 'Pas envoyé').replace(/^./, c => c.toUpperCase()))); }
  brouillons.set(x.conv, texte); suivies.add(x.conv); ouverte = ''; toast('Ta réponse part dans un instant.'); await dessinerPourToi(true);
}
function ligne(x) {
  const d = document.createElement('div'); d.className = 'pt-c'; const ici = !!x.conv, attend = x.envoi?.etat === 'en file', rate = x.envoi && !attend && x.envoi.etat !== 'envoyé', o = ici && !attend && ouverte === x.conv;
  d.innerHTML = `<div class="rg-r"><span class="rg-t"><b></b><small></small><p class="pt-m"></p></span><span class="rg-c">${ici && !attend ? `<button type="button" class="btn" data-rep aria-expanded="${o}">Répondre</button>` : ici ? '' : '<a class="btn" target="_blank" rel="noopener">Répondre</a>'}<button type="button" class="btn ghost" data-fait>Traité</button></span></div>`;
  d.querySelector('b').textContent = x.user || 'Un acheteur'; d.querySelector('small').textContent = [x.titre, x.raison, quand(x.ts)].filter(Boolean).join(' · ');
  const m = d.querySelector('.pt-m'); m.textContent = attend ? 'Ta réponse part…' : rate ? `Pas envoyé : ${x.envoi.raison || 'réessaie'}` : o ? '' : x.texte || ''; m.hidden = !m.textContent; m.classList.toggle('mal', !!rate);
  const a = d.querySelector('a'); if (a) a.href = adresse(x.link);
  d.querySelector('[data-fait]').onclick = () => traiter({ link: x.link });
  const r = d.querySelector('[data-rep]'); if (r) r.onclick = () => { ouverte = o ? '' : x.conv; dessinerPourToi(true).then(() => $('#pourToi textarea')?.focus()); };
  if (o) {
    const z = document.createElement('div'); z.className = 'pt-o'; const l = bulles(x.conversation);
    z.innerHTML = '<div class="ap-c"></div><textarea rows="3" maxlength="1000" placeholder="Ta réponse" aria-label="Ta réponse"></textarea><div class="pt-b"><a class="vf-lien" target="_blank" rel="noopener">Ouvrir sur Vinted</a><button type="button" class="btn primary">Envoyer</button></div>';
    const c = z.querySelector('.ap-c'); c.replaceChildren(...(l.length ? l : x.texte ? [{ q: 'eux', t: x.texte }] : []).map(y => { const p = document.createElement(y.q === 'vinted' ? 'small' : 'p'); if (y.q === 'moi') p.className = 'moi'; p.textContent = y.t; return p; })); c.hidden = !c.children.length;
    const t = z.querySelector('textarea'); t.value = brouillons.get(x.conv) || ''; t.oninput = () => brouillons.set(x.conv, t.value); t.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) envoyer(x, t, z.querySelector('.primary')); };
    z.querySelector('a').href = adresse(x.link); z.querySelector('.primary').onclick = e => envoyer(x, t, e.target); d.append(z); requestAnimationFrame(() => { c.scrollTop = c.scrollHeight; });
  }
  return d;
}
export async function dessinerPourToi(force = false) {
  const n = ++tour, { liste: l, envois = [] } = await lireListe(), bloc = $('#pourToi'); if (n !== tour) return;
  for (const e of envois) if (suivies.has(e.conv) && e.etat !== 'en file') { suivies.delete(e.conv); if (e.etat === 'envoyé') { brouillons.delete(e.conv); toast(`Réponse envoyée${e.user ? ' à ' + esc(e.user) : ''}.`); } else toast(`Pas envoyé : ${esc(e.raison || 'réessaie')}`); }
  pastille(l.length);
  if (!force && bloc.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA' && l.some(x => x.conv === ouverte)) return; // on ne redessine pas sous les doigts
  bloc.replaceChildren(...l.map(ligne));
  if (!l.length) bloc.innerHTML = '<div class="rg-r"><span class="rg-t"><b>Tout est à jour</b><small>Quand ICE ne sait pas répondre, la conversation arrive ici.</small></span></div>';
  $('.rg-tout').hidden = l.length < 2;
}
function pastille(k) { const b = $('[data-m="messages"]'); let n = b.querySelector('.nb'); if (!n) { n = document.createElement('i'); n.className = 'nb'; b.append(n); } n.hidden = !k; n.textContent = k; }

// ---------- Baisse maximale par tranche de prix ----------
const tranches = () => (S().negoBaisses || []).map(b => ({ ...b }));
const signe = l => JSON.stringify(l.map(b => [b.jusqua, b.euros, b.pct]));
let affiche = ''; // ce qui est à l'écran : on ne redessine pas sous les doigts de la personne
function dessinerBaisses() {
  const l = tranches(), bloc = $('#negoBaisses'); if (affiche === signe(l) || bloc.contains(document.activeElement)) return; affiche = signe(l);
  bloc.innerHTML = l.map((b, i) => `<div class="rg-r"><span class="rg-t"><b>${b.jusqua ? `Jusqu'à ${Number(b.jusqua)} €` : `Au-delà${i ? ` de ${Number(l[i - 1].jusqua)} €` : ''}`}</b></span><span class="rg-c"><input type="number" min="0" max="${b.pct != null ? 50 : 100}" step="0.5" class="rg-num" data-i="${i}" aria-label="Baisse maximale" value="${Number(b.pct ?? b.euros) || 0}"><select class="rg-sel" data-i="${i}" aria-label="Unité"><option value="euros">€</option><option value="pct" ${b.pct != null ? 'selected' : ''}>%</option></select></span></div>`).join('');
}
async function changerBaisse(e) {
  const l = tranches(), i = Number(e.target.dataset.i), bloc = $('#negoBaisses'); if (!l[i]) return;
  const u = bloc.querySelector(`select[data-i="${i}"]`).value, v = Math.min(u === 'pct' ? 50 : 100, Math.max(0, Number(bloc.querySelector(`input[data-i="${i}"]`).value) || 0));
  l[i] = { jusqua: l[i].jusqua, [u]: v }; affiche = signe(l); await sauver({ negoBaisses: l });
}

// ---------- Choix multiples et parties qui dépendent d'un interrupteur ----------
function majChoix() {
  const el = $('#settings').elements;
  $$('[data-si]').forEach(d => { d.hidden = !el[d.dataset.si].checked; });
  const m = !(C.ctx && auMoins('8.3.2')); if ($('#rgMesures').hidden !== m) $('#rgMesures').hidden = m; const n = !(C.ctx && auMoins('8.8')); if ($('#rg88').hidden !== n) $('#rg88').hidden = n; const pm = $('[name="prixMarche"]')?.closest('.rg-r'), pc = !(C.ctx && auMoins('8.9.7')); if (pm && pm.hidden !== pc) pm.hidden = pc; const bp = $('[name="barPct"]')?.closest('.rg-r'), bc = !(C.ctx && auMoins('8.9.10')); if (bp && bp.hidden !== bc) bp.hidden = bc;
  $('#negoSuite').hidden = !el.negoAuto.checked;
  $$('.envoi-off').forEach(d => { d.hidden = !el.negoAuto.checked || el.envoiAuto.checked; });
  $$('[data-liste]').forEach(c => { const l = (S()[c.dataset.liste] || []).map(String); c.querySelectorAll('button').forEach(b => { const on = l.includes(b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); });
  dessinerBaisses();
}
export function initMessages() {
  $('#pourToiTout').onclick = () => traiter({ tout: true });
  $('#negoBaisses').addEventListener('change', changerBaisse);
  $$('[data-liste]').forEach(c => { c.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const k = c.dataset.liste, v = k === 'joursEnvoi' ? Number(b.dataset.v) : b.dataset.v, l = S()[k] || [];
    await sauver({ [k]: l.includes(v) ? l.filter(x => x !== v) : [...l, v] }); majChoix();
  }; });
  $('[data-allumer]').onclick = () => { const x = $('#settings').elements.envoiAuto; x.checked = true; x.dispatchEvent(new Event('change', { bubbles: true })); };
  $('#settings').addEventListener('change', majChoix);
  chrome.storage.onChanged.addListener((ch, zone) => { if (zone !== 'local') return; if (ch.msgQ) dessinerPourToi().catch(() => {}); if (ch.settings) setTimeout(majChoix, 50); });
  C.ctx.hooks.reglagesLus = majChoix; // après chaque relecture des réglages, les champs viennent d'être remplis
  majChoix(); dessinerPourToi().catch(() => {});
}
