// Réglages › Comptes Vinted : connecter un compte par token (serveur ice-comptes), et gérer les comptes liés.
// Rien ne s'affiche tant que ce serveur ne répond pas. Le token ne reste que dans la fenêtre ouverte : jamais enregistré ici.
import { esc, toast, modal, demander, ilya } from './v7/ui.js';
const SERVEUR = window.ICE_COMPTES || 'https://ice-comptes.ice-annonces.workers.dev', CLE = 'ice-espace';
let z = null, domaines = [], comptes = [], avis = [], erreur = '', minuteur = 0;
const cle = () => localStorage.getItem(CLE) || '';
async function api(chemin, corps) {
  try { const r = await fetch(SERVEUR + chemin, { method: corps ? 'POST' : 'GET', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { ...(cle() && { authorization: 'Bearer ' + cle() }), ...(corps && { 'content-type': 'application/json' }) }, body: corps && JSON.stringify(corps) }); return await r.json(); } catch { return { ok: false, code: 'reseau', error: 'ICE\'s server isn\'t responding. Check your connection and try again.' }; }
}
const nom = c => c.login ? '@' + esc(c.login) : 'Account being checked', site = c => esc(c.domain.replace('www.', ''));
const ETATS = {
  actif: ['Connected', true], identite_attendue: ['Token accepted, ICE is looking up the account name'], bloque: ['Temporarily blocked by Vinted, your token is still good'],
  incertain: ['Renewal interrupted, ICE won\'t retry on its own'], reauth_required: ['Disconnected by Vinted, needs reconnecting'], revocation_a_finir: ['Sign-out not yet confirmed by Vinted'],
};
const AVIS = { reauth_required: 'was disconnected by Vinted. Reconnect it with a new token.', incertain: 'had its renewal interrupted. Click “Try again” on this account.', bloque: 'has been blocked by Vinted for several hours. ICE has stopped trying.' };

async function lire(annoncer) {
  clearTimeout(minuteur); if (cle()) { const r = await api('/v1/comptes'); if (r.ok) { comptes = r.comptes; if (annoncer && r.avis.length && !avis.length) toast(`${r.avis[0].login ? '@' + esc(r.avis[0].login) : 'An account'} ${AVIS[r.avis[0].type] || ''}`, { ms: 9000 }); avis = r.avis; erreur = ''; } else erreur = r.error; }
  dessiner(); if (cle()) minuteur = setTimeout(() => document.hidden || lire(true), 60000);
}
function dessiner() {
  const h = `<h3 class="rg-st">Accounts connected by token</h3>
  ${avis.length ? `<div class="ct-avis" role="alert">${avis.map(a => `<p><b>${a.login ? '@' + esc(a.login) : 'An account'}</b> ${AVIS[a.type] || ''}</p>`).join('')}<button type="button" class="vf-lien" data-ct="lus">Got it</button></div>` : ''}
  <div class="rg-carte">${comptes.map(c => { const [t, ok] = ETATS[c.status] || [c.status]; return `<div class="rg-r" data-id="${esc(c.id)}"><span class="rg-t"><b>${nom(c)}</b><small><i class="pt${ok ? ' ok' : ''}"></i>${t}</small><small>${site(c)} · last sync ${c.last_refreshed_at ? ilya(c.last_refreshed_at) : 'never'} · linked on ${new Date(c.created_at).toLocaleDateString('en-GB')}</small></span><span class="rg-c">${['bloque', 'incertain', 'identite_attendue'].includes(c.status) ? '<button type="button" class="btn" data-ct="reessayer">Try again</button>' : ''}${c.status === 'reauth_required' ? '<button type="button" class="btn primary" data-ct="connecter">Reconnect</button>' : ''}<button type="button" class="btn" data-ct="delier">Unlink</button></span></div>`; }).join('')}
    <div class="rg-r"><span class="rg-t"><b>Connect a Vinted account</b><small>${erreur ? esc(erreur) : 'You paste a token, never your password. Up to 6 accounts.'}</small></span><button type="button" class="btn primary" data-ct="connecter">Connect</button></div></div>
  ${cle() ? '<p class="rg-tout"><button type="button" class="vf-lien" data-ct="journal">See access log</button> <button type="button" class="vf-lien" data-ct="cle">Copy my ICE key</button></p>' : ''}`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}

// ---------- L'espace : une clé secrète tient lieu de compte ICE ----------
function ouvrirEspace() {
  const v = modal({ titre: 'Open your ICE space', classe: 'petite fc-moi', corps: '<p>Paste your opening code, or your ICE key if you already have a space.</p><label>Code or key<input id="ctC" type="password" autocomplete="off" spellcheck="false"></label><p id="ctE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="ctO">Continue</button>' });
  const i = v.$('#ctC'), b = v.$('#ctO'), f = async () => {
    const t = i.value.trim(); if (!t) return i.focus(); b.disabled = true; v.$('#ctE').textContent = ''; let r;
    if (/^ics_[\w-]{43}$/.test(t)) { localStorage.setItem(CLE, t); r = await api('/v1/comptes'); if (!r.ok) localStorage.removeItem(CLE); } else { r = await api('/v1/espace', { code: t }); if (r.ok) localStorage.setItem(CLE, r.cle); }
    b.disabled = false; if (!r.ok) { v.$('#ctE').textContent = r.error; return i.select(); } v.fermer(); await lire(); connecter();
  };
  i.focus(); i.onkeydown = e => { if (e.key === 'Enter') f(); }; b.onclick = f;
}

// ---------- L'import ----------
const nettoyer = t => t.replace(/\s+/g, '').replace(/^refresh_token_web[=:]/, '').replace(/^["']|["';]+$/g, '');
export const apercu = t => t.length < 20 ? '' : `${t.slice(0, 6)}…${t.slice(-6)}`;
function connecter(domain = 'www.vinted.fr') {
  if (!cle()) return ouvrirEspace(); let token = '';
  const v = modal({ titre: 'Connect a Vinted account', classe: 'ct-m fc-moi', corps: '<div id="ctV"></div>', pied: '<button type="button" class="btn" id="ctR" hidden>See the instructions again</button><button type="button" class="btn primary" id="ctO" disabled>Connect this account</button>', onClose: () => { token = ''; } });
  const b = v.$('#ctO'), revoir = v.$('#ctR');
  const ecranImport = () => {
    revoir.hidden = true; b.textContent = 'Connect this account'; b.onclick = envoyer;
    v.$('#ctV').innerHTML = `<ol class="etapes"><li>Open a private browsing window: <kbd>Ctrl+Shift+N</kbd>, or <kbd>Cmd+Shift+N</kbd> on Mac.</li><li>Sign in to Vinted with the account you want to connect.</li><li>Press <kbd>F12</kbd> (on Mac <kbd>Cmd+Option+I</kbd>), then Application, Storage, Cookies, and choose the Vinted domain shown.</li><li>Copy the full value of the row <code>refresh_token_web</code>.</li><li>Paste it here and confirm.</li><li><b>Close the private window without signing out of Vinted.</b></li></ol>
      <div class="ct-avis"><b>Don't sign out of Vinted in that window, and don't use it again.</b><p>Otherwise Vinted cancels the token and the account disconnects from ICE within minutes.</p></div>
      <label>Vinted site for this account<select id="ctD">${domaines.map(d => `<option${d === domain ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
      <label>Value of refresh_token_web<input id="ctT" type="password" autocomplete="off" spellcheck="false" maxlength="20000"></label><p id="ctP" class="muted" aria-live="polite"></p><p class="muted">This token gives full access to the Vinted account. Don't paste it anywhere else.</p>`;
    const i = v.$('#ctT'), maj = () => { token = nettoyer(i.value); const a = apercu(token); v.$('#ctP').textContent = a ? `Pasted: ${a} (${token.length} characters)` : token ? 'Too short: copy the full value.' : ''; b.disabled = !a; };
    i.value = token; maj(); i.oninput = maj; i.onkeydown = e => { if (e.key === 'Enter' && !b.disabled) envoyer(); }; v.$('#ctD').onchange = e => { domain = e.target.value; }; i.focus();
  };
  const ecranErreur = r => {
    const garde = ['bloque', 'incertain', 'reseau', 'en_cours', 'occupe', 'interne', 'rythme', 'trop'].includes(r.code); if (!garde) token = '';
    v.$('#ctV').innerHTML = `<div class="ct-err" role="alert"><b>${r.code === 'bloque' ? 'Temporarily blocked' : garde ? 'Not connected yet' : 'Token refused'}</b><p>${esc(r.error || 'That didn\'t work. Try again.')}</p></div>`;
    revoir.hidden = false; revoir.onclick = ecranImport; b.disabled = false; b.textContent = garde ? 'Try again with the same token' : 'Paste another token'; b.onclick = garde ? envoyer : ecranImport;
  };
  const envoyer = async () => {
    b.disabled = true; b.textContent = 'Checking…'; revoir.hidden = true; const r = await api('/v1/comptes', { domain, token }); if (!v.isConnected) return lire(); if (!r.ok) return ecranErreur(r);
    token = ''; avis = []; await api('/v1/avis/lus', {}); await lire();
    v.$('#ctV').innerHTML = `<p><b>${r.compte.login ? '@' + esc(r.compte.login) + ' is connected.' : 'Token accepted. ICE is looking up the account name.'}</b></p><div class="ct-avis"><b>Now close the private window without signing out of Vinted.</b></div>`; b.disabled = false; b.textContent = 'Done'; b.onclick = () => v.fermer(); navigator.clipboard?.writeText('').catch(() => {});
  };
  ecranImport();
}

// ---------- Gérer ----------
async function delier(c) {
  if (!await demander(`Unlink ${nom(c)}?`, 'ICE signs its session out of Vinted, then deletes the token. Your listings don\'t change.', 'Unlink', 'Cancel', true)) return;
  let r = await api(`/v1/comptes/${c.id}/delier`, {});
  if (r.code === 'revocation' && await demander('Vinted didn\'t confirm', 'The token is still there. You can try again later, or delete it from ICE now. If you delete it, the session may stay open at Vinted: close it by changing your Vinted password.', 'Delete anyway', 'Try again later', true)) r = await api(`/v1/comptes/${c.id}/delier`, { oublier: true });
  toast(r.ok ? (r.revoque ? 'Account unlinked, its Vinted session is closed.' : 'Token deleted from ICE. Remember to change your Vinted password.') : esc(r.error)); lire();
}
const ACTIONS = { import: 'Import', identite: 'Account name read', lecture_token: 'Token opened in memory', refresh: 'Renewal', logout: 'Vinted sign-out', delier: 'Account unlinked', rechiffrement: 'New encryption key', verrou_abandonne: 'Renewal interrupted', espace: 'Space opened' };
async function journal() {
  const r = await api('/v1/journal'); if (!r.ok) return toast(esc(r.error));
  modal({ titre: 'Access to your tokens', corps: `<div class="ct-j">${r.journal.map(l => `<p><time>${new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</time><span>${esc(ACTIONS[l.action] || l.action)}</span><small>${l.acteur === 'personne' ? 'you' : 'ICE, automatic'} · ${esc(l.resultat)}</small></p>`).join('') || '<p>Nothing yet.</p>'}</div>` });
}
// Pendant l'essai, l'écran se montre seulement après être passé une fois par /app/?essai=token (ou si un espace est déjà ouvert ici)
const visible = () => { try { if (new URLSearchParams(location.search).get('essai') === 'token') localStorage.setItem('ice-essai-token', '1'); return !!cle() || localStorage.getItem('ice-essai-token') === '1'; } catch { return false; } };
export async function initComptesToken(ancre) {
  if (!visible()) return;
  const e = await api('/v1/etat'); if (!e.ok) return; domaines = e.domaines;
  z = document.createElement('div'); z.id = 'comptesToken'; ancre.after(z);
  z.onclick = async ev => {
    const b = ev.target.closest('[data-ct]'); if (!b) return; const c = comptes.find(x => x.id === b.closest('[data-id]')?.dataset.id), a = b.dataset.ct;
    if (a === 'connecter') connecter(c?.domain); if (a === 'journal') journal(); if (a === 'lus') { await api('/v1/avis/lus', {}); lire(); }
    if (a === 'cle') { try { await navigator.clipboard.writeText(cle()); toast('Key copied. Keep it to yourself: it reopens your space on another browser.'); } catch { toast('Chrome couldn\'t copy.'); } }
    if (a === 'delier' || a === 'reessayer') { b.disabled = true; if (a === 'delier') await delier(c); else { const r = await api(`/v1/comptes/${c.id}/reessayer`, {}); if (!r.ok) toast(esc(r.error)); await lire(); } b.disabled = false; }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cle()) lire(true); }); await lire(true);
}
