// ICE – licence (bêta gratuite puis abonnement) via Polar (polar.sh), sans serveur à nous.
// Paul crée dans Polar un produit « ICE » (gratuit pour la bêta, abonnement plus tard) avec l'avantage « License Keys ».
// Remplis ORG_ID (Polar › Settings › Organization ID). Tant que ORG_ID est vide, la licence est désactivée.
// Lemon Squeezy (premier choix) n'accepte plus de nouveaux vendeurs (déc. 2026).
// MODE 'local' (v5.4) : clés signées par Paul, vérifiées dans ICE sans serveur. Paul les donne en message privé.
// Une clé révoquée : ajouter son numéro dans REVOQUEES (prend effet à la mise à jour suivante).
// MODE 'polar' : clés Polar (remplir ORG_ID).
// BETA_FIN : jusqu'à cette date, chacun peut activer la bêta gratuite tout seul (pseudo). Repousser = changer la date + nouvelle version.
export const LICENCE_CONF = { BETA_FIN: '2027-03-31', MODE: 'local', PUB: {"kty":"EC","crv":"P-256","x":"V4ahMOMtzhOJAomLY-Y_kbLALK7mnYbRXJDBZsVY7R4","y":"-RVTJrr-7cJaxumHHV4oCLOskvhHD1ZFITtapHrApqo"}, REVOQUEES: [], ORG_ID: '', BENEFIT_ID: '', ACHAT_URL: '' };
const b64u = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0));
async function cleLocale(cle) {
  const m = /^ICE-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{80,90})$/.exec(String(cle).replace(/\s+/g, ''));
  if (!m) throw new Error('Clé mal copiée : elle commence par « ICE- ». Recopie-la en entier.');
  const k = await crypto.subtle.importKey('jwk', LICENCE_CONF.PUB, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64u(m[2]), new TextEncoder().encode(m[1]));
  if (!ok) throw new Error('Clé inconnue.');
  let d = {}; try { d = JSON.parse(new TextDecoder().decode(b64u(m[1]))); } catch { throw new Error('Clé inconnue.'); }
  if (LICENCE_CONF.REVOQUEES.includes(d.i)) throw new Error('Cette clé a été coupée.');
  if (d.e && Date.now() > d.e) throw new Error('Cette clé a expiré.');
  return d;
}
const API = 'https://api.polar.sh/v1/customer-portal/license-keys/';
const GRACE = 72 * 3600e3, RECHECK = 12 * 3600e3;

export const licenceActive = () => LICENCE_CONF.MODE === 'local' || !!LICENCE_CONF.ORG_ID;
async function post(action, body) {
  const r = await fetch(API + action, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ organization_id: LICENCE_CONF.ORG_ID, ...body }) });
  let j = {}; try { j = await r.json(); } catch {}
  return { http: r.status, j };
}
const msgErreur = (http, j) => {
  const d = typeof j?.detail === 'string' ? j.detail : Array.isArray(j?.detail) ? j.detail.map(x => x.msg).join(', ') : '';
  if (http === 404) return 'Clé inconnue, coupée ou expirée.';
  if (http === 403) return d || 'Clé refusée (coupée, expirée ou déjà utilisée sur un autre navigateur).';
  return d || `Erreur ${http}`;
};
const bonAvantage = k => !LICENCE_CONF.BENEFIT_ID || String(k?.benefit_id) === String(LICENCE_CONF.BENEFIT_ID);
const lire = async () => (await chrome.storage.local.get('licence')).licence || null;
const ecrire = l => chrome.storage.local.set({ licence: l });

// Activer une clé sur ce navigateur (1 activation = 1 profil Chrome, si Paul a mis une limite d'activations)
export async function activerCle(cle, nom = 'ICE') {
  cle = String(cle || '').trim();
  if (!cle) throw new Error('Colle ta clé de licence.');
  if (LICENCE_CONF.MODE === 'local') {
    const d = await cleLocale(cle);
    const l = { cle: cle.replace(/\s+/g, ''), mode: 'local', numero: d.i, ok: true, statut: 'granted', expire: d.e ? new Date(d.e).toISOString() : null, nom: d.n || '', okAt: Date.now(), checkedAt: Date.now(), erreur: '' };
    await ecrire(l); return l;
  }
  let { http, j } = await post('activate', { key: cle, label: nom.slice(0, 60) });
  let activationId = '', k = null;
  if (http === 200) { activationId = j.id; k = j.license_key; }
  else if (http === 403 && /activation/i.test(JSON.stringify(j)) && !/limit/i.test(JSON.stringify(j))) {
    // produit sans limite d'activations : on valide simplement la clé
    ({ http, j } = await post('validate', { key: cle })); if (http !== 200) throw new Error(msgErreur(http, j)); k = j;
  } else throw new Error(msgErreur(http, j));
  if (!bonAvantage(k)) throw new Error('Cette clé n\'est pas une clé ICE.');
  if (k?.status && k.status !== 'granted') throw new Error('Clé ' + k.status);
  const l = { cle, activationId, ok: true, statut: k?.status || 'granted', expire: k?.expires_at || null, nom: k?.customer?.name || k?.customer?.email || '', okAt: Date.now(), checkedAt: Date.now(), erreur: '' };
  await ecrire(l); return l;
}
export async function retirerCle() {
  const l = await lire();
  if (l?.cle && l.activationId) { try { await post('deactivate', { key: l.cle, activation_id: l.activationId }); } catch {} }
  await chrome.storage.local.remove('licence');
}
// Vérifie (au plus toutes les 12 h, sauf force). Hors ligne : la dernière vérification réussie reste valable 72 h.
export async function verifierLicence(force = false) {
  if (!licenceActive()) return { ok: true, desactivee: true };
  const l = await lire();
  // v5.6 : pendant la bêta, ICE marche tout de suite, sans pseudo ni clé
  if (betaOuverte() && !l?.cle) return { ok: true, mode: 'beta', nom: '', expire: new Date(betaFin()).toISOString(), checkedAt: Date.now() };
  if (l?.mode === 'beta') {
    Object.assign(l, { ok: betaOuverte(), expire: new Date(betaFin()).toISOString(), erreur: betaOuverte() ? '' : 'la bêta gratuite est terminée, il faut une clé', checkedAt: Date.now() });
    await ecrire(l); return l;
  }
  if (!l?.cle) return { ok: false, raison: 'aucune clé' };
  if (LICENCE_CONF.MODE === 'local') {
    try { await cleLocale(l.cle); Object.assign(l, { ok: true, erreur: '', checkedAt: Date.now() }); }
    catch (e) { Object.assign(l, { ok: false, statut: 'coupée', erreur: e.message, checkedAt: Date.now() }); }
    await ecrire(l); return l;
  }
  if (!force && l.ok && Date.now() - l.checkedAt < RECHECK) return l;
  try {
    const { http, j } = await post('validate', { key: l.cle, ...(l.activationId ? { activation_id: l.activationId } : {}) });
    if (http >= 500 || http === 0) throw new Error('serveur');
    const ok = http === 200 && (j.status || 'granted') === 'granted' && bonAvantage(j);
    Object.assign(l, { ok, statut: http === 200 ? j.status : 'coupée', expire: j.expires_at ?? l.expire, checkedAt: Date.now(), erreur: ok ? '' : msgErreur(http, j) });
    if (ok) l.okAt = Date.now();
  } catch (e) { // pas de réseau : on garde la dernière réponse pendant 72 h
    Object.assign(l, { checkedAt: Date.now() - RECHECK + 3600e3, ok: Date.now() - (l.okAt || 0) < GRACE, erreur: 'vérification impossible (réseau)' });
  }
  await ecrire(l); return l;
}
export async function licenceOk() { const l = await verifierLicence(); return !!l.ok; }

// Bêta gratuite : activation en libre-service, valable jusqu'à BETA_FIN (fin de journée).
export const betaFin = () => new Date(LICENCE_CONF.BETA_FIN + 'T23:59:59').getTime();
export const betaOuverte = () => !!LICENCE_CONF.BETA_FIN && Date.now() <= betaFin();
export async function activerBeta(pseudo) {
  pseudo = String(pseudo || '').trim().slice(0, 40);
  if (!pseudo) throw new Error('Tape ton pseudo (Discord ou Vinted).');
  if (!betaOuverte()) throw new Error('La bêta gratuite est terminée. Il faut maintenant une clé.');
  const l = { cle: '', mode: 'beta', nom: pseudo, ok: true, statut: 'bêta', expire: new Date(betaFin()).toISOString(), okAt: Date.now(), checkedAt: Date.now(), erreur: '' };
  await ecrire(l); return l;
}
