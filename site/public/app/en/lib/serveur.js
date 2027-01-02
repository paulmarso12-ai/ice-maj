// v7.3 : l'IA incluse dans ICE. ICE marche dès l'installation, sans clé à coller : il passe par le serveur d'ICE,
// qui garde la clé Gemini du propriétaire et fixe des limites par jour. Une clé perso reste possible (Réglages › Intelligence artificielle).
export const SERVEUR_URL = 'https://ice-ia.ice-annonces.workers.dev'; // adresse du serveur d'ICE (https://….workers.dev), remplie à la mise en service

export const urlServeur = s => String(s?.serveurUrl || SERVEUR_URL || '').trim().replace(/\/+$/, '');

// 'serveur' (IA d'ICE, par défaut), 'cle' (clé Gemini perso choisie dans les réglages), 'claude', ou 'aucune'.
export function modeIA(s = {}) {
  if (s.provider === 'claude') return String(s.apiKey || '').trim() ? 'claude' : 'aucune';
  const cle = String(s.geminiKey || '').trim(), srv = urlServeur(s);
  if (s.iaMode === 'cle' && cle) return 'cle';
  if (srv) return 'serveur';
  return cle ? 'cle' : 'aucune';
}
export const iaPrete = s => modeIA(s) !== 'aucune';

// Identifiant anonyme de cette installation d'ICE (sert seulement aux limites par jour du serveur).
export async function idICE() {
  const { iceId } = await chrome.storage.local.get('iceId');
  if (iceId) return iceId;
  const id = crypto.randomUUID();
  await chrome.storage.local.set({ iceId: id });
  return id;
}
export async function enTetesServeur() {
  return { 'x-ice-id': await idICE(), 'x-ice-v': chrome.runtime.getManifest().version };
}

// État du serveur (modèles proposés, limites du jour, crédit) : relu au plus toutes les 10 minutes.
export async function etatServeur(s, { frais = false } = {}) {
  const url = urlServeur(s); if (!url) return null;
  const { iceServeurEtat: c } = await chrome.storage.local.get('iceServeurEtat');
  if (!frais && c?.url === url && Date.now() - c.at < 10 * 60000 && c.data) return c.data;
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url + '/v1/etat', { headers: await enTetesServeur(), signal: ctrl.signal });
    const data = await r.json();
    if (!r.ok || !data?.ok) throw new Error(data?.error?.message || 'réponse ' + r.status);
    await chrome.storage.local.set({ iceServeurEtat: { url, at: Date.now(), data } });
    return data;
  } catch (e) {
    if (c?.url === url && c.data) return c.data; // dernier état connu
    throw Object.assign(new Error('Le service IA d\'ICE ne répond pas (connexion ?) : ' + (e.name === 'AbortError' ? 'délai dépassé' : e.message)), { code: 'network' });
  } finally { clearTimeout(t); }
}

// Pour lib/ai.js : adresse, en-têtes et modèles du serveur, ou null si ICE utilise une clé perso.
export async function serveurPour(s) {
  if (modeIA(s) !== 'serveur') return null;
  const url = urlServeur(s);
  let etat = null; try { etat = await etatServeur(s); } catch {}
  return { url, headers: await enTetesServeur(), etat };
}

// v7.3.3 : photos IA (portées, améliorées) pas encore ouvertes à tous : elles arriveront dans une version premium (choix du 26/12/2026).
// Le serveur le dit dans son état (limite de photos à 0, dispo: false). Sans état connu, on laisse le serveur répondre.
export const TEXTE_PREMIUM = 'Photos IA : pas disponibles pour l\'instant. Elles arriveront bientôt dans la version premium d\'ICE.';
export function photosIADispo(etat) {
  const im = etat?.quotas?.images; if (!im) return true;
  return im.dispo !== false && Number(im.limiteJour) > 0 && Number(im.limiteMois) > 0;
}

// v8.9.8 (demande du 02/01/2027) : les photos faites par le serveur d'ICE iront dans un abonnement. D'ici là, toutes les photos IA
// passent par le site de Gemini, avec le compte Google de la personne (gratuit). Mettre true le jour où l'abonnement ouvre.
export const PHOTOS_PAYANTES = false;
export const photosParGemini = s => !PHOTOS_PAYANTES && modeIA(s) === 'serveur';
// Google interdit les robots sur gemini.google.com (robots.txt : /app/). false : la personne clique elle-même « Envoyer » puis
// « Ajouter dans ICE », une photo à la fois, jamais en arrière-plan ni par lot. Ne pas passer à true sans l'accord de Paul.
export const GEMINI_AUTO = false;
export const geminiAuto = s => photosParGemini(s) && GEMINI_AUTO;
export const GEMINI_SITE = 'https://gemini.google.com/app';

// Erreur renvoyée par le serveur d'ICE → erreur lisible, avec un code que la suite sait traiter.
export function erreurServeur(j) {
  const ice = j?.ice || {}, msg = j?.error?.message || 'Le service IA d\'ICE a refusé la demande.';
  if (ice.type === 'quota') return Object.assign(new Error(msg), { code: /^images/.test(ice.portee || '') ? 'imgquota' : 'quota', reprise: ice.reprise || Date.now() + 3600e3, serveur: true });
  if (ice.type === 'premium') return Object.assign(new Error(TEXTE_PREMIUM), { code: 'premium', serveur: true });
  if (ice.type === 'credit') return Object.assign(new Error(msg), { code: 'credit', reprise: ice.reprise || Date.now() + 10 * 60000, serveur: true });
  if (ice.type === 'modele') return Object.assign(new Error(msg), { code: 'model', serveur: true });
  if (ice.type === 'config' || ice.type === 'base') return Object.assign(new Error(msg), { code: 'serveur', serveur: true });
  if (ice.type === 'reseau') return Object.assign(new Error(msg), { code: 'overload', serveur: true });
  return Object.assign(new Error(msg), { code: 'other', serveur: true });
}
