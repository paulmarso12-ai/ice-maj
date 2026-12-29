// v8.8 : un proxy par compte Vinted, donc un par profil Chrome. La personne colle le sien ; ICE n'en fournit et n'en vend aucun.
// Seules les adresses de Vinted passent par lui (script PAC) ; le reste de Chrome garde sa connexion normale.
// Les identifiants restent dans ce Chrome (chrome.storage.local.iceProxy), comme les autres réglages d'ICE : ni le site (pont.js les retire),
// ni le serveur d'ICE, ni un autre compte relié ne les reçoit.
// Version du dossier seulement : sans l'autorisation « proxy », chrome.proxy n'existe pas et proxyEtat répond dispo:false.
const CLE = 'iceProxy';
// Adresse de ce compte Cloudflare où rien n'est installé : elle rend l'adresse IP et le pays de sortie. Pendant un essai, elle seule
// passe par le proxy essayé ; Vinted garde le proxy déjà relié.
export const HOTE_ESSAI = 'ice-proxy.ice-annonces.workers.dev';
const URLS = ['https://*.vinted.fr/*', 'https://*.vinted.net/*', `https://${HOTE_ESSAI}/*`]; // adresses où ICE a le droit de répondre au proxy
const PAYS_OK = 'FR', MAX_LIGNES = 20, DELAI = 12000;
export const dispo = () => !!(chrome.proxy?.settings && chrome.webRequest?.onAuthRequired);

// ---------- lire ce qui est collé ----------
const HOTE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;
const port = p => /^\d{1,5}$/.test(p) && +p > 0 && +p < 65536 ? +p : 0;
const decoder = t => { try { return decodeURIComponent(t); } catch { return t; } };
export function lireLigne(ligne) {
  let t = String(ligne || '').trim(), type = 'http';
  const m = t.match(/^([a-z0-9]+):\/\//i);
  if (m) {
    type = m[1].toLowerCase(); t = t.slice(m[0].length).replace(/\/+$/, '');
    if (/^socks/.test(type)) return { erreur: 'Ce proxy est en SOCKS. Demande la version HTTP à ton fournisseur.' };
    if (type !== 'http' && type !== 'https') return { erreur: 'ICE accepte les proxys HTTP et HTTPS.' };
  }
  let hote, p, user = '', pass = '';
  const at = t.lastIndexOf('@'), d = t.split(':');
  if (at > 0 && !(HOTE.test(d[0]) && port(d[1] || ''))) { // un mot de passe peut contenir « @ » : adresse:port d'abord // identifiant:motdepasse@hôte:port
    const id = t.slice(0, at), k = id.indexOf(':');
    [user, pass] = k < 0 ? [id, ''] : [id.slice(0, k), id.slice(k + 1)];
    if (m) { user = decoder(user); pass = decoder(pass); } // forme d'adresse : les caractères spéciaux y sont codés
    [hote, p] = t.slice(at + 1).split(':');
  } else { // hôte:port ou hôte:port:identifiant:motdepasse (le mot de passe peut contenir « : »)
    const x = t.split(':'); [hote, p, user = ''] = x; pass = x.slice(3).join(':');
  }
  if (!HOTE.test(hote || '') || !port(p || '')) return { erreur: 'Écris-le comme ça : adresse:port:identifiant:motdepasse' };
  return { type, hote: hote.toLowerCase(), port: port(p), user, pass };
}
const lignes = t => [...new Set(String(t || '').split(/[\r\n]+/).map(x => x.trim()).filter(Boolean))];

// ---------- Chrome ----------
const lire = async () => (await chrome.storage.local.get(CLE))[CLE] || null;
const regle = p => `${p.type === 'https' ? 'HTTPS' : 'PROXY'} ${p.hote}:${p.port}`; // jamais « ; DIRECT » : si le proxy tombe, Vinted ne repasse pas en douce par la connexion normale
export function pac(actuel, essai) {
  const v = actuel ? regle(actuel) : 'DIRECT', e = essai ? regle(essai) : v;
  return `function FindProxyForURL(url, host) {
  if (host === ${JSON.stringify(HOTE_ESSAI)}) return ${JSON.stringify(e)};
  if (/(^|\\.)vinted\\.(fr|net)$/.test(host)) return ${JSON.stringify(v)};
  return "DIRECT";
}`;
}
async function poser(actuel, essai) {
  if (!actuel && !essai) return chrome.proxy.settings.clear({ scope: 'regular' });
  return chrome.proxy.settings.set({ scope: 'regular', value: { mode: 'pac_script', pacScript: { data: pac(actuel, essai), mandatory: true } } });
}
const PRIS = 'Une autre extension ou ton entreprise règle déjà le proxy de ce Chrome. Éteins ton extension de VPN ou de proxy, puis réessaie.';
async function libre() {
  const { levelOfControl: c } = await chrome.proxy.settings.get({});
  return c === 'controllable_by_this_extension' || c === 'controlled_by_this_extension';
}

let enEssai = null; // proxy en cours d'essai
const demandes = new Map(); // demande → déjà répondu une fois (identifiants refusés : on arrête, sinon Chrome redemande sans fin)
export function brancher(surPanne) {
  if (!dispo()) return;
  chrome.webRequest.onAuthRequired.addListener((d, rendre) => {
    if (!d.isProxy) return rendre({});
    lire().then(p => {
      const c = [enEssai, p].find(x => x && x.hote === String(d.challenger?.host || '').toLowerCase() && x.port === d.challenger?.port && (x !== enEssai || d.url.includes(HOTE_ESSAI)));
      if (!c || !c.user || demandes.has(d.requestId)) { if (c) dernierRefus = Date.now(); return rendre({ cancel: true }); }
      demandes.set(d.requestId, 1); if (demandes.size > 500) demandes.delete(demandes.keys().next().value);
      rendre({ authCredentials: { username: c.user, password: c.pass } });
    }).catch(() => rendre({ cancel: true }));
  }, { urls: URLS }, ['asyncBlocking']);
  // ICE redémarré pendant un essai : le réglage de Chrome reprend le proxy relié
  file(async () => { const p = await lire(); if (p || (await chrome.proxy.settings.get({})).levelOfControl === 'controlled_by_this_extension') await poser(p); }).catch(() => {});
  let vu = 0;
  chrome.proxy.onProxyError.addListener(async () => {
    if (enEssai || Date.now() - vu < 60000) return; vu = Date.now();
    const avant = await lire(); if (!avant) return;
    const r = await verifier(); if (r.panne && !avant.panne) surPanne?.(r);
  });
}
let dernierRefus = 0;

// ---------- essai ----------
let suite = Promise.resolve(); // un essai à la fois : le réglage de Chrome est unique
const file = f => { const p = suite.then(f, f); suite = p.catch(() => {}); return p; };
async function sortie() { // adresse et pays vus de l'extérieur
  const debut = Date.now();
  try {
    const r = await fetch(`https://${HOTE_ESSAI}/cdn-cgi/trace?${debut}`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(DELAI) });
    const t = await r.text(), v = k => t.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1].trim() || '';
    if (!v('ip')) return { erreur: 'Le proxy a répondu autre chose que prévu. Réessaie dans une minute.' };
    return { ip: v('ip'), pays: v('loc'), ms: Date.now() - debut };
  } catch { return { erreur: dernierRefus >= debut ? 'Le proxy refuse l\'identifiant ou le mot de passe.' : 'Le proxy ne répond pas.' }; }
}
const nomPays = c => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(c); } catch { return c || 'pays inconnu'; } };
async function essayer(p, actuel) {
  enEssai = p;
  try {
    await poser(actuel, p);
    const r = await sortie(); if (r.erreur) return r;
    if (r.pays !== PAYS_OK) return { erreur: `Ce proxy sort ici : ${nomPays(r.pays)}. Il en faut un en France.` };
    return r;
  } finally { enEssai = null; await poser(actuel).catch(() => {}); }
}
const hacher = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ICE-proxy-v1|' + t)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
// Empreintes données aux autres comptes reliés (dans la copie chiffrée du groupe) : elles servent à refuser un proxy déjà pris.
export async function empreintes(p) {
  p ||= dispo() ? await lire() : null; if (!p) return null;
  return { e: await hacher(`${p.hote}:${p.port}:${p.user}`), i: p.ip ? await hacher(p.ip) : '' };
}

// ---------- ce que le site demande ----------
export async function etat() {
  if (!dispo()) return { ok: true, dispo: false, proxy: null };
  const p = await lire();
  return { ok: true, dispo: true, libre: await libre(), proxy: p && { hote: p.hote, port: p.port, protege: !!p.user, ip: p.ip, pays: nomPays(p.pays), ms: p.ms, verifieAt: p.verifieAt, panne: p.panne || '' } };
}
// texte : une ligne par proxy. ICE garde le premier qui marche, sort en France et n'est pas pris par un autre compte relié.
// L'ancien proxy reste en place tant que le nouveau n'a pas réussi l'essai.
export const ajouter = (texte, pris = []) => file(async () => {
  if (!dispo()) return { ok: false, error: 'Les proxys ne sont pas dans cette version d\'ICE.' };
  const l = lignes(texte);
  if (!l.length) return { ok: false, error: 'Colle au moins un proxy.' };
  if (l.length > MAX_LIGNES) return { ok: false, error: `${MAX_LIGNES} proxys au plus à la fois.` };
  if (!(await libre())) return { ok: false, error: PRIS };
  const actuel = await lire(), rates = [];
  for (const [k, x] of l.entries()) {
    const p = lireLigne(x), rate = raison => rates.push({ ligne: k + 1, raison });
    if (p.erreur) { rate(p.erreur); continue; }
    const deja = e => pris.find(c => c.e === e.e || (e.i && c.i === e.i));
    let d = deja(await empreintes(p)); if (d) { rate(`Déjà pris par ${d.nom}.`); continue; }
    const r = await essayer(p, actuel); if (r.erreur) { rate(r.erreur); continue; }
    const neuf = { ...p, ip: r.ip, pays: r.pays, ms: r.ms, verifieAt: Date.now(), panne: '' };
    d = deja(await empreintes(neuf)); if (d) { rate(`Même adresse de sortie que ${d.nom}.`); continue; }
    await poser(neuf); await chrome.storage.local.set({ [CLE]: neuf });
    return { ...(await etat()), ligne: k + 1, rates };
  }
  return { ok: false, error: l.length === 1 ? rates[0].raison : 'Aucun de ces proxys ne convient.', rates };
});
export const verifier = () => file(async () => {
  const p = dispo() ? await lire() : null; if (!p) return { ok: false, error: 'Aucun proxy relié.' };
  if (!(await libre())) return { ok: false, error: PRIS };
  const r = await essayer(p, p);
  const n = r.erreur ? { ...p, verifieAt: Date.now(), panne: r.erreur } : { ...p, ip: r.ip, pays: r.pays, ms: r.ms, verifieAt: Date.now(), panne: '' };
  await chrome.storage.local.set({ [CLE]: n });
  return { ...(await etat()), panne: n.panne };
});
export const retirer = () => file(async () => { if (dispo()) await poser(null); await chrome.storage.local.remove(CLE); return etat(); });
