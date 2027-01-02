// Réglages › Comptes Vinted : connecter un compte par token (serveur ice-comptes), et gérer les comptes liés.
// Rien ne s'affiche tant que ce serveur ne répond pas. Le token ne reste que dans la fenêtre ouverte : jamais enregistré ici.
import { esc, toast, modal, demander, ilya } from './v7/ui.js';
const SERVEUR = window.ICE_COMPTES || 'https://ice-comptes.ice-annonces.workers.dev', CLE = 'ice-espace';
let z = null, domaines = [], comptes = [], avis = [], erreur = '', minuteur = 0;
const cle = () => localStorage.getItem(CLE) || '';
async function api(chemin, corps) {
  try { const r = await fetch(SERVEUR + chemin, { method: corps ? 'POST' : 'GET', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { ...(cle() && { authorization: 'Bearer ' + cle() }), ...(corps && { 'content-type': 'application/json' }) }, body: corps && JSON.stringify(corps) }); return await r.json(); } catch { return { ok: false, code: 'reseau', error: 'Le serveur d\'ICE ne répond pas. Vérifie ta connexion et réessaie.' }; }
}
const nom = c => c.login ? '@' + esc(c.login) : 'Compte en cours de vérification', site = c => esc(c.domain.replace('www.', ''));
const ETATS = {
  actif: ['Connecté', true], identite_attendue: ['Token accepté, ICE cherche le nom du compte'], bloque: ['Bloqué temporairement par Vinted, ton token reste bon'],
  incertain: ['Renouvellement interrompu, ICE ne réessaie pas tout seul'], reauth_required: ['Déconnecté par Vinted, à reconnecter'], revocation_a_finir: ['Déconnexion pas encore confirmée par Vinted'],
};
const AVIS = { reauth_required: 'a été déconnecté par Vinted. Reconnecte-le avec un nouveau token.', incertain: 'a un renouvellement interrompu. Clique « Réessayer » sur ce compte.', bloque: 'est bloqué par Vinted depuis plusieurs heures. ICE a arrêté d\'essayer.' };

async function lire(annoncer) {
  clearTimeout(minuteur); if (cle()) { const r = await api('/v1/comptes'); if (r.ok) { comptes = r.comptes; if (annoncer && r.avis.length && !avis.length) toast(`${r.avis[0].login ? '@' + esc(r.avis[0].login) : 'Un compte'} ${AVIS[r.avis[0].type] || ''}`, { ms: 9000 }); avis = r.avis; erreur = ''; } else erreur = r.error; }
  dessiner(); if (cle()) minuteur = setTimeout(() => document.hidden || lire(true), 60000);
}
function dessiner() {
  const h = `<h3 class="rg-st">Comptes connectés par token</h3>
  ${avis.length ? `<div class="ct-avis" role="alert">${avis.map(a => `<p><b>${a.login ? '@' + esc(a.login) : 'Un compte'}</b> ${AVIS[a.type] || ''}</p>`).join('')}<button type="button" class="vf-lien" data-ct="lus">J'ai compris</button></div>` : ''}
  <div class="rg-carte">${comptes.map(c => { const [t, ok] = ETATS[c.status] || [c.status]; return `<div class="rg-r" data-id="${esc(c.id)}"><span class="rg-t"><b>${nom(c)}</b><small><i class="pt${ok ? ' ok' : ''}"></i>${t}</small><small>${site(c)} · dernière synchro ${c.last_refreshed_at ? ilya(c.last_refreshed_at) : 'jamais'} · lié le ${new Date(c.created_at).toLocaleDateString('fr-FR')}</small></span><span class="rg-c">${['bloque', 'incertain', 'identite_attendue'].includes(c.status) ? '<button type="button" class="btn" data-ct="reessayer">Réessayer</button>' : ''}${c.status === 'reauth_required' ? '<button type="button" class="btn primary" data-ct="connecter">Reconnecter</button>' : ''}<button type="button" class="btn" data-ct="delier">Délier</button></span></div>`; }).join('')}
    <div class="rg-r"><span class="rg-t"><b>Connecter un compte Vinted</b><small>${erreur ? esc(erreur) : 'Tu colles un token, jamais ton mot de passe. 6 comptes au plus.'}</small></span><button type="button" class="btn primary" data-ct="connecter">Connecter</button></div></div>
  ${cle() ? '<p class="rg-tout"><button type="button" class="vf-lien" data-ct="journal">Voir les accès</button> <button type="button" class="vf-lien" data-ct="cle">Copier ma clé ICE</button></p>' : ''}`;
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}

// ---------- L'espace : une clé secrète tient lieu de compte ICE ----------
function ouvrirEspace() {
  const v = modal({ titre: 'Ouvrir ton espace ICE', classe: 'petite fc-moi', corps: '<p>Colle ton code d\'ouverture, ou ta clé ICE si tu as déjà un espace.</p><label>Code ou clé<input id="ctC" type="password" autocomplete="off" spellcheck="false"></label><p id="ctE" class="err" role="alert"></p>', pied: '<button type="button" class="btn primary" id="ctO">Continuer</button>' });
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
  const v = modal({ titre: 'Connecter un compte Vinted', classe: 'ct-m fc-moi', corps: '<div id="ctV"></div>', pied: '<button type="button" class="btn" id="ctR" hidden>Revoir les instructions</button><button type="button" class="btn primary" id="ctO" disabled>Connecter ce compte</button>', onClose: () => { token = ''; } });
  const b = v.$('#ctO'), revoir = v.$('#ctR');
  const ecranImport = () => {
    revoir.hidden = true; b.textContent = 'Connecter ce compte'; b.onclick = envoyer;
    v.$('#ctV').innerHTML = `<ol class="etapes"><li>Ouvre une fenêtre de navigation privée : <kbd>Ctrl+Maj+N</kbd>, ou <kbd>Cmd+Maj+N</kbd> sur Mac.</li><li>Connecte-toi à Vinted avec le compte à connecter.</li><li>Appuie sur <kbd>F12</kbd> (sur Mac <kbd>Cmd+Option+I</kbd>), puis Application, Storage, Cookies, et choisis le domaine Vinted affiché.</li><li>Copie toute la valeur de la ligne <code>refresh_token_web</code>.</li><li>Colle-la ici et valide.</li><li><b>Ferme la fenêtre privée sans te déconnecter de Vinted.</b></li></ol>
      <div class="ct-avis"><b>Ne te déconnecte pas de Vinted dans cette fenêtre, et ne t'en sers plus.</b><p>Sinon Vinted annule le token et le compte se déconnecte d'ICE en quelques minutes.</p></div>
      <label>Site Vinted de ce compte<select id="ctD">${domaines.map(d => `<option${d === domain ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
      <label>Valeur de refresh_token_web<input id="ctT" type="password" autocomplete="off" spellcheck="false" maxlength="20000"></label><p id="ctP" class="muted" aria-live="polite"></p><p class="muted">Ce token donne accès à tout le compte Vinted. Ne le colle nulle part ailleurs.</p>`;
    const i = v.$('#ctT'), maj = () => { token = nettoyer(i.value); const a = apercu(token); v.$('#ctP').textContent = a ? `Collé : ${a} (${token.length} caractères)` : token ? 'Trop court : copie la valeur entière.' : ''; b.disabled = !a; };
    i.value = token; maj(); i.oninput = maj; i.onkeydown = e => { if (e.key === 'Enter' && !b.disabled) envoyer(); }; v.$('#ctD').onchange = e => { domain = e.target.value; }; i.focus();
  };
  const ecranErreur = r => {
    const garde = ['bloque', 'incertain', 'reseau', 'en_cours', 'occupe', 'interne', 'rythme', 'trop'].includes(r.code); if (!garde) token = '';
    v.$('#ctV').innerHTML = `<div class="ct-err" role="alert"><b>${r.code === 'bloque' ? 'Bloqué temporairement' : garde ? 'Pas encore connecté' : 'Token refusé'}</b><p>${esc(r.error || 'Ça n\'a pas marché. Réessaie.')}</p></div>`;
    revoir.hidden = false; revoir.onclick = ecranImport; b.disabled = false; b.textContent = garde ? 'Réessayer avec le même token' : 'Coller un autre token'; b.onclick = garde ? envoyer : ecranImport;
  };
  const envoyer = async () => {
    b.disabled = true; b.textContent = 'Vérification…'; revoir.hidden = true; const r = await api('/v1/comptes', { domain, token }); if (!v.isConnected) return lire(); if (!r.ok) return ecranErreur(r);
    token = ''; avis = []; await api('/v1/avis/lus', {}); await lire();
    v.$('#ctV').innerHTML = `<p><b>${r.compte.login ? '@' + esc(r.compte.login) + ' est connecté.' : 'Token accepté. ICE cherche le nom du compte.'}</b></p><div class="ct-avis"><b>Maintenant, ferme la fenêtre privée sans te déconnecter de Vinted.</b></div>`; b.disabled = false; b.textContent = 'C\'est fait'; b.onclick = () => v.fermer(); navigator.clipboard?.writeText('').catch(() => {});
  };
  ecranImport();
}

// ---------- Gérer ----------
async function delier(c) {
  if (!await demander(`Délier ${nom(c)} ?`, 'ICE déconnecte sa session chez Vinted, puis efface le token. Tes annonces ne bougent pas.', 'Délier', 'Annuler', true)) return;
  let r = await api(`/v1/comptes/${c.id}/delier`, {});
  if (r.code === 'revocation' && await demander('Vinted n\'a pas confirmé', 'Le token est toujours là. Tu peux réessayer plus tard, ou l\'effacer d\'ICE maintenant. Si tu l\'effaces, la session peut rester ouverte chez Vinted : ferme-la en changeant ton mot de passe Vinted.', 'Effacer quand même', 'Réessayer plus tard', true)) r = await api(`/v1/comptes/${c.id}/delier`, { oublier: true });
  toast(r.ok ? (r.revoque ? 'Compte délié, sa session Vinted est fermée.' : 'Token effacé d\'ICE. Pense à changer ton mot de passe Vinted.') : esc(r.error)); lire();
}
const ACTIONS = { import: 'Import', identite: 'Nom du compte lu', lecture_token: 'Token ouvert en mémoire', refresh: 'Renouvellement', logout: 'Déconnexion chez Vinted', delier: 'Compte délié', rechiffrement: 'Nouvelle clé de chiffrement', verrou_abandonne: 'Renouvellement interrompu', espace: 'Espace ouvert' };
async function journal() {
  const r = await api('/v1/journal'); if (!r.ok) return toast(esc(r.error));
  modal({ titre: 'Les accès à tes tokens', corps: `<div class="ct-j">${r.journal.map(l => `<p><time>${new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</time><span>${esc(ACTIONS[l.action] || l.action)}</span><small>${l.acteur === 'personne' ? 'toi' : 'ICE, automatique'} · ${esc(l.resultat)}</small></p>`).join('') || '<p>Rien pour l\'instant.</p>'}</div>` });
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
    if (a === 'cle') { try { await navigator.clipboard.writeText(cle()); toast('Clé copiée. Garde-la pour toi : elle rouvre ton espace sur un autre navigateur.'); } catch { toast('Chrome n\'a pas pu copier.'); } }
    if (a === 'delier' || a === 'reessayer') { b.disabled = true; if (a === 'delier') await delier(c); else { const r = await api(`/v1/comptes/${c.id}/reessayer`, {}); if (!r.ok) toast(esc(r.error)); await lire(); } b.disabled = false; }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cle()) lire(true); }); await lire(true);
}
