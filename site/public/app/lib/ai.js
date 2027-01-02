// Appels à l'API Claude (clé API de l'utilisateur, stockée localement dans Chrome).
import { toBase64, resize } from './images.js';
import { serveurPour, erreurServeur, etatServeur, photosParGemini, geminiAuto } from './serveur.js';

const API_URL = 'https://api.anthropic.com/v1/messages';
const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Choisit le fournisseur (Gemini gratuit par défaut, ou Claude).
async function call(settings, opts) {
  return settings.provider === 'claude' ? callClaude(settings, opts) : callGemini(settings, opts);
}

// ---------- Google Gemini (clé gratuite AI Studio) ----------
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
function toGeminiParts(content) {
  return content.map(c => c.type === 'image'
    ? { inlineData: { mimeType: c.source.media_type, data: c.source.data } }
    : { text: c.text });
}
function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); }
  catch { throw new Error('Réponse illisible de Gemini. Réessaie, ou choisis un autre modèle dans Réglages.'); }
}

// fetch avec délai maximum : plus jamais de « ça mouline » sans fin.
async function fetchTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error(`Gemini n'a pas répondu en ${Math.round(ms / 1000)} s. Vérifie ta connexion ou essaie un autre modèle.`), { code: 'timeout' });
    throw Object.assign(new Error('Impossible de joindre Gemini (réseau, VPN ou bloqueur de pub ?) : ' + e.message), { code: 'network' });
  } finally { clearTimeout(t); }
}

// Analyse une erreur 429 de Google : quota par minute (on peut attendre) ou modèle sans quota gratuit / quota du jour épuisé.
function quotaInfo(j) {
  const msg = j?.error?.message || '';
  const details = j?.error?.details || [];
  const retry = details.find(d => /RetryInfo/.test(d['@type'] || ''))?.retryDelay;
  const retryMs = retry ? Math.ceil(parseFloat(retry) * 1000) : 0;
  const ids = details.flatMap(d => d.violations || []).map(v => (v.quotaId || '') + ' ' + (v.quotaMetric || '')).join(' ') + ' ' + msg;
  const noFree = /limit:\s*0\b/i.test(msg);
  const perDay = /PerDay|per day|RequestsPerDay/i.test(ids);
  return { msg, retryMs, noFree, perDay };
}

// v7.2 : les quotas « par jour » de Gemini repartent à minuit, heure du Pacifique (9 h à Paris, hiver comme été).
export function prochaineRemiseGemini(now = Date.now()) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(now)).map(x => [x.type, x.value]));
    const depuisMinuit = ((Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second)) * 1000;
    return now - depuisMinuit + 864e5 + 5 * 60000; // + 5 min de marge
  } catch { const f = new Date(now); f.setHours(24, 5, 0, 0); return f.getTime(); }
}
// Erreur « limite gratuite du jour atteinte sur tous les modèles » : le travail s'arrête et reprend à l'heure dite.
const erreurQuota = reprise => Object.assign(new Error('Limite gratuite de Gemini atteinte pour aujourd\'hui.'), { code: 'quota', reprise });

const isGemma = m => /^gemma/i.test(m);
const TEMP_CODES = ['overload', 'timeout', 'nofree', 'model', 'daily', 'rate'];

// Un appel à un modèle précis (avec réessais sur surcharge 503 / quota par minute).
const FAST_OK = {}; // réglage « sans réflexion » accepté par chaque modèle (mémorisé)
async function callGeminiModel(settings, model, { system, content, schema, maxTokens = 16000, timeoutMs = 120000, retries = 2, onWait, fast = false, srv = null }) {
  const key = (settings.geminiKey || '').trim();
  const sys = system + '\nRéponds uniquement en JSON valide conforme au schéma demandé, sans texte autour.';
  // Les modèles Gemma n'acceptent ni instruction système ni mode JSON : on met tout dans le message.
  const base = isGemma(model)
    ? { contents: [{ role: 'user', parts: [{ text: sys + (schema ? '\nSchéma JSON : ' + JSON.stringify(schema) : '') }, ...toGeminiParts(content)] }] }
    : { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: toGeminiParts(content) }] };
  const configs = isGemma(model) ? [{ maxOutputTokens: Math.min(maxTokens, 8192) }] : [
    { maxOutputTokens: maxTokens, responseMimeType: 'application/json', responseJsonSchema: schema },
    { maxOutputTokens: maxTokens, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } } },
    { maxOutputTokens: maxTokens, responseMimeType: 'application/json' },
  ];
  // Mode rapide : sans « réflexion » (c'est elle qui rend Gemini lent). Syntaxe Gemini 3 puis Gemini 2.5.
  // fast === 'low' (rédaction) : un peu de réflexion pour rester précis ; fast === true (tri) : aucune.
  const fk = model + (fast === 'low' ? ':low' : '');
  const fastCfgs = fast === 'low' ? [{ thinkingLevel: 'low' }, { thinkingBudget: 1024 }] : [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, { thinkingBudget: 0 }];
  if (fast && !isGemma(model)) configs.unshift(...[...(FAST_OK[fk] ? [FAST_OK[fk]] : []), ...fastCfgs].map(t => ({ ...configs[0], thinkingConfig: t })));
  let lastErr;
  for (const generationConfig of configs) {
    for (let attempt = 0; ; attempt++) {
      // v7.3 : par le serveur d'ICE (rien à coller) ou directement chez Google avec la clé perso
      const r = await fetchTimeout(srv ? `${srv.url}/v1/models/${encodeURIComponent(model)}:generateContent` : `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: srv ? { 'content-type': 'application/json', ...srv.headers } : { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ ...base, generationConfig }),
      }, timeoutMs);
      const j = await r.json().catch(() => ({}));
      if (srv && j?.ice?.type) throw erreurServeur(j);
      const msg = j?.error?.message || r.statusText;
      if (r.status === 429) {
        const q = quotaInfo(j);
        if (q.noFree) throw Object.assign(new Error(`pas de quota gratuit pour ce modèle.`), { code: 'nofree' });
        if (q.perDay) throw Object.assign(new Error(`quota gratuit du jour épuisé pour ce modèle.`), { code: 'daily' });
        if (attempt >= retries) throw Object.assign(new Error('trop de demandes à la minute (offre gratuite).'), { code: 'rate' });
        const wait = Math.min(Math.max(q.retryMs, 15000), 65000);
        onWait?.(`Limite gratuite atteinte sur ${model} : nouvelle tentative dans ${Math.round(wait / 1000)} s…`);
        await sleep(wait); continue;
      }
      if (r.status === 503 || r.status === 500 || r.status === 502 || r.status === 504) {
        if (attempt >= retries) throw Object.assign(new Error(`surchargé chez Google (${r.status}${msg ? ' : ' + msg : ''}).`), { code: 'overload' });
        const wait = 5000 * (attempt + 1);
        onWait?.(`${model} surchargé : nouvelle tentative dans ${wait / 1000} s…`);
        await sleep(wait); continue;
      }
      if (r.status === 400 && /responseJsonSchema|responseFormat|Unknown name|Invalid JSON payload|JSON mode is not enabled|system_instruction|Developer instruction|thinking/i.test(msg)) {
        lastErr = Object.assign(new Error(msg), { code: 'model' }); break; // syntaxe non reconnue → config suivante
      }
      if (!r.ok) {
        if (/API key not valid|API_KEY_INVALID/i.test(msg)) throw Object.assign(new Error('Clé Gemini invalide : recopie-la depuis aistudio.google.com (elle commence par « AIza »).'), { code: 'key' });
        if (r.status === 403) throw Object.assign(new Error('Clé Gemini non autorisée (403) : ' + msg), { code: 'key' });
        if (r.status === 404) throw Object.assign(new Error('modèle introuvable.'), { code: 'model' });
        if (/location is not supported|User location/i.test(msg)) throw Object.assign(new Error('Gemini n\'est pas disponible depuis ta connexion (pays/VPN).'), { code: 'key' });
        throw Object.assign(new Error('erreur ' + r.status + ' : ' + msg), { code: r.status === 400 ? 'model' : 'other' });
      }
      const cand = j.candidates?.[0];
      if (!cand) throw new Error('Gemini a bloqué la demande : ' + (j.promptFeedback?.blockReason || 'raison inconnue'));
      if (cand.finishReason === 'MAX_TOKENS') throw new Error('Réponse coupée (trop longue). Réessaie avec moins de photos.');
      const text = (cand.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
      if (!text) throw Object.assign(new Error('réponse vide (' + (cand.finishReason || '?') + ').'), { code: 'model' });
      if (generationConfig.thinkingConfig) FAST_OK[fk] = generationConfig.thinkingConfig;
      return { data: parseJson(text), usage: j.usageMetadata || {}, model };
    }
  }
  throw lastErr || new Error('Gemini n\'a pas répondu.');
}

// v8.7 : modèle Flash complet (pas « Lite ») quand il faut l'œil juste : contrôle des photos portées. Le Lite ne voyait pas une poche ajoutée
// ou une ceinture changée (essai du 29/12). Indisponible : null, l'appelant prend le chemin habituel.
async function callPrecis(settings, opts) {
  if (settings.provider === 'claude') return null;
  const srv = await serveurPour(settings), m = (srv ? srv.etat?.modeles?.texte || [] : [settings.geminiModel, ...(settings.geminiFallbacks || [])]).find(x => /flash/i.test(x || '') && !/lite/i.test(x));
  if (!m) return null;
  try { return await callGeminiModel(settings, m.replace(/^models\//, ''), { ...opts, srv, retries: 0 }); } catch { return null; }
}

// Appel avec bascule automatique : modèle choisi, puis modèles de secours enregistrés lors du test de la clé.
async function callGemini(settings, opts) {
  const srv = await serveurPour(settings);
  if (!srv && !(settings.geminiKey || '').trim()) throw Object.assign(new Error('Ajoute ta clé Gemini dans Réglages (gratuite sur aistudio.google.com).'), { code: 'key' });
  let models = (srv ? (srv.etat?.modeles?.texte?.length ? srv.etat.modeles.texte.slice(0, 4) : ['gemini-flash-lite-latest', 'gemini-flash-latest'])
    : [settings.geminiModel || 'gemini-flash-latest', ...(settings.geminiFallbacks || [])])
    .map(m => m.replace(/^models\//, '')).filter((m, i, a) => a.indexOf(m) === i);
  // Mémoire : le dernier modèle qui a marché passe en premier, ceux indisponibles sont sautés un moment.
  const st = await santeGet(); const now = Date.now(); st.code ||= {};
  const ok = models.filter(m => !(st.bad[m] > now)), ko = models.filter(m => st.bad[m] > now);
  // v7.2 : tous les modèles sont au bout de leur quota du jour → inutile d'insister (chaque essai compterait pour rien)
  const jour = ko.filter(m => st.code[m] === 'daily');
  if (!ok.length && jour.length && ko.every(m => ['daily', 'nofree', 'model'].includes(st.code[m]))) throw erreurQuota(Math.min(...jour.map(m => st.bad[m])));
  models = [...ok.filter(m => m === st.good), ...ok.filter(m => m !== st.good), ...ko];
  const errors = [];
  for (let i = 0; i < models.length; i++) {
    const m = models[i], dernier = i === models.length - 1;
    try {
      // tant qu'il reste un modèle de secours, on bascule tout de suite au lieu d'attendre
      const r = await callGeminiModel(settings, m, { ...opts, srv, retries: dernier ? 1 : 0, timeoutMs: Math.min(opts.timeoutMs || 90000, dernier ? 120000 : 60000) });
      if (st.good !== m || st.bad[m]) { st.good = m; delete st.bad[m]; delete st.code[m]; santeSet(st); }
      return r;
    } catch (e) {
      if (!TEMP_CODES.includes(e.code)) throw e;
      const fin = new Date(); fin.setHours(24, 0, 0, 0);
      st.bad[m] = e.code === 'daily' ? prochaineRemiseGemini() : e.code === 'nofree' ? fin.getTime() : e.code === 'model' ? now + 864e5 : now + 10 * 60000;
      st.code[m] = e.code;
      santeSet(st);
      errors.push(`${m} : ${e.message}`);
      if (!dernier) opts.onWait?.(`${m} indisponible, passage à ${models[i + 1]}…`);
    }
  }
  { const jour = models.filter(m => st.code[m] === 'daily' && st.bad[m] > Date.now());
    if (jour.length && models.every(m => ['daily', 'nofree', 'model'].includes(st.code[m]))) throw erreurQuota(Math.min(...jour.map(m => st.bad[m]))); }
  throw new Error('Aucun modèle Gemini disponible pour le moment. Réessaie dans quelques minutes.\n' + errors.join('\n'));
}
let santeCache = null;
async function santeGet() {
  // v7.2 : relu à chaque appel (l'onglet ICE et le service d'arrière-plan partagent cet état : modèle à éviter, limite du jour…)
  try { const s = (await chrome.storage.local.get('geminiSante')).geminiSante; if (s) santeCache = s; } catch {}
  return (santeCache = { good: '', bad: {}, code: {}, ...(santeCache || {}) });
}
function santeSet(st) { santeCache = st; try { chrome.storage.local.set({ geminiSante: st }); } catch {} }

export async function listGeminiModels(key) {
  const r = await fetchTimeout(`${GEMINI}/models?pageSize=200`, { headers: { 'x-goog-api-key': key.trim() } }, 20000);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || ('Erreur ' + r.status);
    if (/API key not valid|API_KEY_INVALID/i.test(msg) || r.status === 400 || r.status === 403) throw new Error('Clé Gemini invalide ou non autorisée : ' + msg);
    throw new Error(msg);
  }
  return (j.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini|gemma/i.test(m.name) && !/embed|tts|image|audio|live|robotics|computer|native/i.test(m.name))
    .map(m => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
}

// Ordre d'essai : Flash et Flash-Lite récents d'abord, puis Gemma (gros quotas gratuits), puis le reste.
function rankModels(models) {
  const fam = id => /gemma/.test(id) ? 2 : /flash/.test(id) ? 0 : 3;
  const ver = id => parseFloat((id.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1]);
  const pen = id => (/preview|exp/.test(id) ? 0.05 : 0);
  return models.map(m => m.id).sort((a, b) => fam(a) - fam(b) || (ver(b) - pen(b)) - (ver(a) - pen(a)) || a.length - b.length);
}

// v7.3 : vérifie le service IA d'ICE (en ligne, crédit, limites du jour).
export async function verifierServeur(settings) { return etatServeur(settings, { frais: true }); }

// Test de la clé : vérifie la clé, trouve un modèle qui répond et enregistre des modèles de secours.
export async function testGemini(settings, onStep = () => {}) {
  onStep('Vérification de la clé…');
  const models = await listGeminiModels(settings.geminiKey);
  const ids = models.map(m => m.id);
  const ranked = rankModels(models);
  const order = [settings.geminiModel, ...ranked].filter((m, i, a) => m && a.indexOf(m) === i)
    .filter(m => ids.includes(m) || m === 'gemini-flash-latest').slice(0, 12);
  const errors = [], dead = new Set();
  for (const m of order) {
    onStep(`Essai du modèle ${m}…`);
    try {
      await callGeminiModel(settings, m, {
        system: 'Réponds en JSON.', content: [{ type: 'text', text: 'Dis ok.' }],
        schema: { type: 'object', properties: { ok: { type: 'string' } }, required: ['ok'], additionalProperties: false },
        maxTokens: 1000, timeoutMs: 45000, retries: 1, onWait: onStep,
      });
      const fallbacks = order.filter(x => x !== m && !dead.has(x) && x !== 'gemini-flash-latest').concat(ranked.filter(x => !order.includes(x))).slice(0, 8);
      return { model: m, models, fallbacks };
    } catch (e) {
      if (e.code === 'key' || e.code === 'network') throw e;
      if (e.code === 'nofree' || e.code === 'model') dead.add(m);
      errors.push(`${m} : ${e.message}`);
    }
  }
  const allBusy = errors.every(x => /surchargé|répondu/.test(x));
  throw new Error((allBusy ? 'Clé valide ✓ mais les serveurs gratuits de Google sont saturés en ce moment. Réessaie dans 15-30 minutes.' : 'Clé valide, mais aucun modèle n\'a répondu.') + '\n' + errors.join('\n'));
}


// ---------- Retouche photo (modèles image Gemini « Nano Banana ») ----------
const IMAGE_PREFS = ['gemini-nano-banana-2.1', 'gemini-nano-banana-3', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image', 'gemini-3-pro-image'];
const FIDELITE = `RÈGLES ABSOLUES : le vêtement doit rester strictement identique à la photo d'origine : même couleur exacte, même forme, même coupe, même longueur, même matière, mêmes motifs, logos, coutures, boutons, délavage et usure. Ne masque, n'efface et n'atténue AUCUN défaut (tache, trou, accroc, bouloches, décoloration). N'ajoute aucun élément au vêtement. Pas de texte, pas de filigrane. Seule différence voulue sur le vêtement : il est défroissé, repassé à la vapeur (plus aucune froissure ni pli de rangement).`;
// v7.4.1 : défroissage décrit en clair et donné comme la SEULE chose à changer (le modèle d'image Lite du serveur gardait les plis pour rester « identique »)
const DEFROISSE = `Le vêtement est impeccablement repassé à la vapeur : tissu bien lisse et tendu, aucune froissure, aucun pli de rangement ou de pliage, aucune marque de cintre, cols, manches, coutures et ourlets bien à plat. Défroisser est la seule chose à changer sur le vêtement : garde les plis naturels de la coupe (fronces, plis cousus, pinces) et TOUS les défauts.`;
// v8.7 : photos portées. Le modèle rapide du serveur recopiait les plis de la photo à plat : le repassage passe en premier, et ce qui
// doit rester (vrais défauts, usure, couleur, coupe) est dit à part, pour ne jamais tromper l'acheteur.
const REPASSE_PORTEE = `LE PLUS IMPORTANT : le vêtement sort du repassage. Sur la photo d'origine il est posé à plat et chiffonné : ces froissures, plis en travers, plis de rangement et marques de pliage viennent du rangement, ne les reproduis pas. Sur la personne, le tissu est lisse, net et tombe bien droit, comme un vêtement repassé à la vapeur juste avant la photo ; seulement un léger pli naturel là où le corps bouge.`;
const FIDELITE_PORTEE = `C'est bien CE vêtement, pas un autre : même couleur exacte, aussi claire ou aussi foncée que sur la photo, même matière et même texture que sur la photo, même longueur, même coupe (largeur du haut jusqu'en bas : droite, évasée ou fuselée comme sur la photo), mêmes poches, boutons, coutures, motifs et logos. Garde visibles l'usure, le délavage et TOUS les vrais défauts (tache, trou, accroc, bouloches, réparation) : ne les efface pas, ne les atténue pas, n'en ajoute pas. Aucun texte, aucun filigrane.`;
// vue : 'face' (1re photo), 'dos' (2e photo), 'detail' (les suivantes)
const VUE_AMELIORER = { face: 'Cette photo montre le DEVANT du vêtement : garde-le vu de face, ne le retourne pas, ne montre pas le dos.', dos: 'Cette photo montre le DOS du vêtement : garde-le vu de dos, ne le retourne pas, ne montre pas le devant.', detail: 'Garde exactement le même angle et le même cadrage que la photo d\'origine.' };
// v7.3.1 : une VRAIE personne (le mot « mannequin » donnait des mannequins de vitrine avec le modèle d'image du serveur)
// v7.4.1 : la photo d'origine dit quel côté du vêtement on voit (reconnu par ICE ou choisi par toi), et la pose suit
const VUE_PORTEE = {
  face: 'La photo d\'origine montre le DEVANT du vêtement. La personne est debout DE FACE, tournée vers l\'objectif : on voit le devant du vêtement exactement comme sur la photo (mêmes poches, même ceinture et sa patte, même fermeture, mêmes boutons, même logo)',
  dos: 'La photo d\'origine montre le DOS du vêtement. La personne est vue DE DOS : elle tourne le dos à l\'objectif, on voit l\'arrière de ses épaules, de ses bras et de ses jambes, et l\'arrière de ses chaussures. On voit le dos du vêtement exactement comme sur la photo (poches arrière : même nombre, du même côté et de la même forme, n\'en ajoute pas ; même empiècement, même étiquette de ceinture) ; le devant du vêtement n\'est pas visible du tout',
  detail: 'La personne est debout de face',
};
// v7.0 : choix du fond, de la personne et du décor (fenêtres « Améliorer » et « Portée »). Par défaut : l'intérieur naturel voulu par Paul.
export const FONDS = {
  interieur: { label: 'Intérieur naturel', txt: 'un intérieur naturel et simple, comme chez quelqu\'un (pièce de maison ordinaire et rangée : mur clair, parquet ou porte, sans objets qui attirent l\'œil)' },
  mur: { label: 'Mur clair', txt: 'un mur clair uni d\'une pièce de maison, avec un bout de parquet' },
  bois: { label: 'Parquet bois clair', txt: 'un parquet en bois clair vu de dessus, vêtement posé à plat' },
  tapis: { label: 'Tapis crème', txt: 'un tapis crème moelleux posé sur un parquet, vêtement posé à plat' },
  beton: { label: 'Béton gris', txt: 'un sol en béton gris clair, vêtement posé à plat' },
  studio: { label: 'Studio blanc', txt: 'un fond blanc uni de studio photo' },
};
export const DECORS = {
  interieur: { label: 'Intérieur naturel', txt: 'un intérieur naturel et simple comme chez quelqu\'un (pièce de maison ordinaire et rangée : mur clair, parquet, porte ou petit meuble)' },
  couloir: { label: 'Couloir', txt: 'un couloir d\'appartement clair, avec une porte et un parquet' },
  murclair: { label: 'Mur clair', txt: 'devant un mur clair uni d\'une maison' },
  salon: { label: 'Salon', txt: 'un salon simple et lumineux (canapé ou plante en arrière-plan, sans désordre)' },
  armoire: { label: 'Chambre', txt: 'une chambre simple avec une armoire ou un miroir' },
};
const personneTxt = (p, genre) => ({ femme: 'femme', homme: 'homme', fille: 'petite fille', garcon: 'petit garçon', enfant: 'enfant' }[p] || (/femme/i.test(genre || '') ? 'femme' : /fille/i.test(genre || '') ? 'petite fille' : /garçon|garcon/i.test(genre || '') ? 'petit garçon' : /enfant/i.test(genre || '') ? 'enfant' : /homme/i.test(genre || '') ? 'homme' : 'adulte'));

// ---------- v8.3.2 : photo portée cohérente avec l'article ----------
// La personne vient de la fiche : homme ou femme (catégorie, genre), carrure (taille : lettres, FR, W), âge (style), jamais en
// dessous de l'adulte pour une taille adulte. Vêtement d'enfant, sous-vêtement ou maillot : aucune personne, photo sur cintre.
// La personne corrige d'un clic (item.portee, gardé sur l'annonce) ; le fond (settings.imageOptions.portee.decor) est retenu
// d'une annonce à l'autre. Visage : au plus le bas (menton, bouche), jamais les yeux.
export const CHOIX_PORTEE = {
  personne: { femme: 'Femme', homme: 'Homme' },
  carrure: { mince: 'Mince', moyenne: 'Moyenne', large: 'Large' },
  age: { jeune: 'Jeune adulte', adulte: 'Adulte', mur: 'Plus mûr' },
  decor: { simple: 'Très simple', plante: 'Plante verte', chambre: 'Chambre', rue: 'Rue', autre: 'Autre…' },
};
export const DECORS_PORTEE = {
  simple: 'un intérieur naturel et simple, comme chez quelqu\'un : mur clair, parquet, sans objet qui attire l\'œil',
  plante: 'un intérieur naturel et simple, comme chez quelqu\'un (mur clair, parquet), avec une petite plante verte en pot posée sur le côté ou au fond, un peu en retrait : son feuillage vert frais attire l\'œil sans jamais cacher le vêtement ni prendre plus de place que lui',
  chambre: 'une chambre simple et rangée, comme chez quelqu\'un (lit fait, armoire ou miroir)',
  rue: 'une rue calme de ville en journée (trottoir propre, façade claire), sans aucun passant',
};
const ANCIENS_DECORS = { interieur: 'simple', murclair: 'simple', couloir: 'simple', salon: 'simple', armoire: 'chambre' };
// décor choisi (ancien ou nouveau) → l'une des cases de la fenêtre
export const decorChoisi = d => (CHOIX_PORTEE.decor[d] ? d : ANCIENS_DECORS[d] || 'simple');
// texte « Autre… » : un lieu de 40 caractères au plus, lettres, chiffres et ponctuation simple seulement
export const lieuPropre = t => String(t || '').replace(/[^\p{L}\p{N} '’,.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
const sansAcc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const graine = s => { let h = 2166136261; for (const c of String(s || 'ice')) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };
const parmi = (liste, h, k) => liste[(Math.imul((h ^ Math.imul(k + 1, 0x9e3779b9)) >>> 0, 2246822519) >>> 0) % liste.length];
const typeDe = t => /\b(manteaux?|vestes?|blousons?|doudounes?|parkas?|trenchs?|blazers?|impermeables?|cabans?|bombers?|perfectos?)\b/.test(t) ? 'veste'
  : /\b(robes?|combinaisons?|combishorts?|salopettes?)\b/.test(t) ? 'robe'
  : /\b(jeans?|pantalons?|chinos?|shorts?|bermudas?|jupes?|leggings?|joggings?|joggers?|cargos?)\b/.test(t) ? 'bas' : 'haut';
const JEUNE = /\b(streetwear|skate|y2k|vintage|90s|annees 90|annees 2000|crop|cropped|baggy|cargo|oversized?|hoodie|capuche|jogging|survetement|mom|taille basse|low waist|carhartt|dickies|stussy|supreme|nike|adidas|jordan|new balance|vans|converse|champion|ellesse|fila|kappa|bershka|jennyfer|brandy melville|urban outfitters|the north face|obey|quiksilver|billabong|kaporal)\b/;
const MUR = /\b(tailleur|cachemire|mocassins?|a pinces|chemisier|twin-?set|cyrillus|damart|daxon|barbour|faconnable|caroll|breal|christine laure|blancheporte|devred|brice)\b/;
const SANS_PERSONNE = /\b(lingerie|soutien-?gorge|culottes?|strings?|boxers?|calecons?|slips?|maillots? de bain|bikinis?|nuisettes?|bodys?)\b/;

// v8.9.5 : homme, femme ou enfant répondu pour le lot de l'article (lots[].q.genres). '' = pas répondu, ou plusieurs genres dans le lot.
export function genreDuLot(st = {}, item = {}) {
  const id = item?.lotId || (item?.origine === 'vinted' ? 'vinted' : 'lot1'), l = (st?.lots || []).find(x => x.id === id);
  const q = l ? (l.id === st.lotCourant ? { ...(l.q || {}), ...(st.lotQ || {}) } : l.q || {}) : id === 'lot1' && !st?.lots?.length ? st?.lotQ || {} : {};
  const g = (q.genres || []).filter(x => ['homme', 'femme', 'enfant'].includes(x));
  return g.length === 1 ? g[0] : '';
}
// Proposition d'après la fiche (item.fields) : { personne, carrure, age, enfant, raison, hauteur, coupe, type, taille }.
// Taille vide : carrure moyenne, adulte.
// lot : genre répondu pour le lot (genreDuLot), il passe avant la fiche. Genre inconnu : inconnu = true et personne = null, donc aucune photo portée.
export function proposerPortee(f = {}, lot = '') {
  const cat = sansAcc(f.categorie), g = sansAcc(f.genre), titre = sansAcc(f.titre);
  const [t1, t2] = [String(f.taille_fr || '').trim(), String(f.taille || '').trim()];
  const tailleTxt = !t1 || sansAcc(t2).includes(sansAcc(t1)) ? t2 : !t2 || sansAcc(t1).includes(sansAcc(t2)) ? t1 : `${t1} / ${t2}`; // sans doublon
  const T = sansAcc(tailleTxt).toUpperCase();
  const tout = `${cat} ${titre} ${sansAcc(f.marque)} ${sansAcc(String(f.description || '').slice(0, 400))}`;
  const type = typeDe(`${cat.split('>').slice(1).join(' ')} ${titre}`);
  const adulte = /^\s*(femmes?|hommes?)\b/.test(cat);
  const enfant = lot === 'enfant' || !adulte && (/^\s*enfants?\b/.test(cat) || /enfant|bebe|fille|garcon/.test(g)
    || /\b\d{1,2}\s*(ANS|MOIS)\b/.test(T) || /\b(5\d|[6-9]\d|1[0-7]\d)\s*CM\b/.test(T) || /\b(enfants?|bebes?|junior|kids?)\b/.test(titre));
  const sansPersonne = SANS_PERSONNE.test(`${cat} ${titre}`);
  if (enfant || sansPersonne) return { personne: null, carrure: null, age: null, enfant, sansPersonne: !enfant && sansPersonne, raison: enfant ? 'vêtement d\'enfant' : 'sous-vêtement ou maillot', type, taille: tailleTxt };
  // homme ou femme
  const tH = /\bhommes?\b/.test(titre), tF = /\bfemmes?\b/.test(titre);
  let personne = null, rp = '';
  if (lot === 'homme' || lot === 'femme') [personne, rp] = [lot, 'lot ' + lot];
  else if (/^\s*femmes?\b/.test(cat) || /\bfemmes?\b|\bwom[ae]n\b/.test(g)) [personne, rp] = ['femme', 'rayon femme'];
  else if (/^\s*hommes?\b/.test(cat) || /\bhommes?\b|\bm[ae]n\b/.test(g)) [personne, rp] = ['homme', 'rayon homme'];
  else if (/mixte|unisexe|unisex/.test(`${g} ${titre}`)) personne = graine(f.titre) % 2 ? 'homme' : 'femme';
  else if (tH !== tF) [personne, rp] = tH ? ['homme', 'article homme'] : ['femme', 'article femme'];
  // carrure d'après la taille
  let carrure = 'moyenne', rc = '', m;
  if ((m = T.match(/\bW\s?(\d{2})\b/))) { const w = +m[1]; carrure = personne === 'homme' ? (w <= 29 ? 'mince' : w <= 34 ? 'moyenne' : 'large') : (w <= 27 ? 'mince' : w <= 31 ? 'moyenne' : 'large'); rc = 'taille W' + w; }
  else if ((m = T.match(/(?:^|[^A-Z0-9])(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL)(?![A-Z0-9])/))) { const l = m[1]; carrure = /^(XXXS|XXS|XS|S)$/.test(l) ? 'mince' : /^(M|L)$/.test(l) ? 'moyenne' : 'large'; rc = 'taille ' + l; }
  else if ((m = T.match(/\bT\s?([0-6])\b/))) { const n = +m[1]; carrure = n <= 1 ? 'mince' : n <= 3 ? 'moyenne' : 'large'; rc = 'taille T' + n; }
  else if ((m = T.match(/(?:^|[^0-9])(3[0-9]|4[0-9]|5[0-9]|6[0-2])(?![0-9])/))) {
    const n = +m[1]; rc = 'taille ' + n;
    if (personne === 'homme') carrure = (type === 'bas' || n < 44) ? (n <= 38 ? 'mince' : n <= 44 ? 'moyenne' : 'large') : (n <= 46 ? 'mince' : n <= 52 ? 'moyenne' : 'large');
    else carrure = n <= 36 ? 'mince' : n <= 42 ? 'moyenne' : 'large';
  }
  const L = (T.match(/\bL\s?(\d{2})\b/) || [])[1];
  const hauteur = !L ? '' : +L <= 30 ? 'petite' : +L <= 32 ? '' : +L <= 34 ? 'grande' : 'tres grande';
  const age = MUR.test(tout) ? 'mur' : JEUNE.test(tout) ? 'jeune' : 'adulte';
  const coupe = /\b(slim|skinny|ajustee?s?|moulante?s?|cigarette|fitted)\b/.test(`${cat} ${titre}`) ? 'ajuste'
    : /\b(oversized?|amples?|baggy|loose|wide|palazzo|mom|boyfriend|relaxed|larges?)\b/.test(`${cat} ${titre}`.replace(/taille large/g, '')) ? 'ample' : '';
  return { personne, inconnu: !personne, carrure, age, enfant: false, raison: !personne ? 'homme ou femme : pas indiqué' : rc || rp || 'taille non indiquée', raisons: { personne: rp, carrure: rc }, hauteur, coupe, type, taille: tailleTxt };
}

// Options d'une photo portée : la proposition, puis les choix gardés sur l'annonce (item.portee), puis le fond retenu
// (settings.imageOptions.portee). extra : choix de la fenêtre pas encore écrits sur l'annonce (facultatif).
export function optionsPortee(settings = {}, item = {}, extra = {}) {
  const choix = item?.portee || {}, qui = extra?.personne ?? choix.personne;
  const prop = proposerPortee(item?.fields || {}, CHOIX_PORTEE.personne[qui] && genreDuLot(settings, item) !== 'enfant' ? qui : genreDuLot(settings, item)), g = settings?.imageOptions?.portee || {};
  const o = { ...prop, graine: item?.id || item?.fields?.titre || '', perso: extra?.perso ?? g.perso ?? '' };
  if (!prop.enfant && !prop.sansPersonne) for (const k of ['personne', 'carrure', 'age']) { const v = extra?.[k] ?? choix[k]; if (CHOIX_PORTEE[k][v]) o[k] = v; }
  o.inconnu = !o.enfant && !o.sansPersonne && !o.personne;
  const d = extra?.decor ?? g.decor;
  o.decor = decorChoisi(d);
  o.decorAncien = DECORS[d] && !CHOIX_PORTEE.decor[d] && d !== 'interieur' ? d : ''; // ancien décor choisi exprès : son texte reste
  o.decorTexte = o.decor === 'autre' ? lieuPropre(extra?.decorTexte ?? g.decorTexte) : '';
  if (o.decor === 'autre' && !o.decorTexte) o.decor = 'simple';
  return o;
}

// ---------- v8.3.2 : mesures estimées d'après la taille (réponses aux acheteurs) ----------
// Mesure absente de l'annonce : estimation tirée de la taille (W/L, lettres, FR), repères habituels du prêt-à-porter (largeurs à
// plat). Toujours dite comme telle à l'acheteur ; une vraie mesure de l'annonce passe toujours avant ; jamais écrite dans l'annonce.
// Pas d'estimation pour l'enfant, les sous-vêtements, les robes, ni sans taille exploitable.
// (prudence : une « largeur » chiffrée dans l'annonce compte comme la vraie mesure de taille d'un bas, ou de poitrine d'un haut)
const SORTES_MESURE = {
  taille: /tour de taille|taille (?:a|en) plat|ceinture|\blargeur\b/,
  entrejambe: /entre-?jambes?|longueur (?:de |d')?jambes?|inseam/,
  longueur: /longueur|hauteur/,
  aisselles: /aisselles?|poitrine|dessous de bras|\bbuste\b|\blargeur\b/,
  epaules: /epaule a epaule|largeur (?:d'|des |aux )?epaules?|carrure|\bepaules?\s*:/, // v8.7.2
  manches: /\bmanches?\b|longueur (?:de |du )?bras/, // v8.7.2
};
const LETTRE_TAILLE = /(?:^|[^A-Z0-9])(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-4]XL)(?![A-Z0-9])/;
const lettreNorm = l => ({ '2XL': 'XXL', '3XL': 'XXXL', '4XL': 'XXXL' }[l] || l);
export function estimerMesures(f = {}, autres = {}) {
  // v8.7.2 : sans titre ni catégorie, ICE ne sait pas quel vêtement c'est : pas d'estimation (avant, un pantalon sans fiche passait pour un haut de femme)
  if (!String(f.titre || '').trim() && !String(f.categorie || '').trim()) return null;
  const prop = proposerPortee(f, autres.genreLot || '');
  if (prop.enfant || prop.sansPersonne || prop.type === 'robe') return null;
  const T = sansAcc([f.taille_fr, f.taille, autres.taille].filter(Boolean).join(' / ')).toUpperCase();
  const homme = prop.personne === 'homme', mots = sansAcc(`${f.categorie || ''} ${f.titre || ''}`);
  const out = []; let base = '';
  if (prop.type === 'bas') {
    const W = +(T.match(/\bW\s?(\d{2})\b/) || [])[1] || 0, L = +(T.match(/\bL\s?(\d{2})\b/) || [])[1] || 0;
    let tour = 0, l, n;
    if (W >= 22 && W <= 50) { tour = Math.round(W * 2.54); base = 'W' + W; }
    else if ((l = (T.match(LETTRE_TAILLE) || [])[1])) { l = lettreNorm(l); tour = (homme ? { XS: 72, S: 76, M: 82, L: 88, XL: 94, XXL: 100, XXXL: 106 } : { XXS: 60, XS: 63, S: 67, M: 72, L: 78, XL: 84, XXL: 90, XXXL: 96 })[l] || 0; base = l; }
    else if ((n = +(T.match(/(?:^|[^0-9])(3[2-9]|4[0-9]|5[0-6])(?![0-9])/) || [])[1] || 0)) { tour = homme ? 2 * n - 4 : 2 * n - 6; base = String(n); }
    if (tour) out.push({ sorte: 'taille', nom: 'tour de taille', cm: tour }, { sorte: 'taille', nom: 'largeur de taille à plat', cm: Math.round(W >= 22 && W <= 50 ? W * 1.27 : tour / 2) });
    if (L >= 26 && L <= 38 && /\b(jeans?|pantalons?|chinos?|cargos?|joggings?|joggers?|leggings?)\b/.test(mots) && !/\b(shorts?|bermudas?|jupes?)\b/.test(mots)) { out.push({ sorte: 'entrejambe', nom: 'entrejambe', cm: Math.round(L * 2.54) }); base = (base ? base + ' ' : '') + 'L' + L; }
    // v8.6.3 : pantalon long sans « L » : entrejambe habituel du prêt-à-porter (homme 80 cm, femme 78 cm), jamais pour un court, un 7/8 ou un enfant
    else if (tour && /\b(jeans?|pantalons?|chinos?|cargos?|joggings?|joggers?|leggings?)\b/.test(mots) && !/\b(shorts?|bermudas?|jupes?|corsaires?|pantacourts?|courts?|cropp?ed|7\/8|capri|3\/4)\b/.test(mots)) out.push({ sorte: 'entrejambe', nom: 'entrejambe', cm: homme ? 80 : 78 });
  } else {
    let l = (T.match(LETTRE_TAILLE) || [])[1], n;
    if (l) { l = lettreNorm(l); base = l; }
    else if ((n = +(T.match(/(?:^|[^0-9])(3[2-9]|4[0-9]|5[0-8])(?![0-9])/) || [])[1] || 0)) {
      base = String(n);
      if (!homme) l = n <= 32 ? 'XXS' : n <= 34 ? 'XS' : n <= 36 ? 'S' : n <= 38 ? 'M' : n <= 40 ? 'L' : n <= 42 ? 'XL' : n <= 44 ? 'XXL' : 'XXXL';
      else if (/chemise/.test(mots) && n >= 37 && n <= 46) l = n <= 38 ? 'S' : n <= 40 ? 'M' : n <= 42 ? 'L' : n <= 44 ? 'XL' : 'XXL'; // tour de cou
      else if (n >= 44) l = n <= 44 ? 'XS' : n <= 46 ? 'S' : n <= 48 ? 'M' : n <= 50 ? 'L' : n <= 52 ? 'XL' : n <= 54 ? 'XXL' : 'XXXL';
    }
    const AISS = homme ? { XS: 48, S: 50, M: 53, L: 56, XL: 59, XXL: 62, XXXL: 65 } : { XXS: 41, XS: 43, S: 45, M: 48, L: 51, XL: 54, XXL: 57, XXXL: 60 };
    const LONG = homme ? { XS: 66, S: 68, M: 70, L: 72, XL: 74, XXL: 76, XXXL: 78 } : { XXS: 56, XS: 58, S: 60, M: 62, L: 64, XL: 66, XXL: 68, XXXL: 70 };
    if (l && AISS[l]) {
      const veste = prop.type === 'veste', motsT = sansAcc(`${String(f.categorie || '').split('>').pop()} ${f.titre || ''}`); // titre + dernière catégorie (pas « Manteaux et vestes » en entier)
      const a = AISS[l] + (prop.coupe === 'ample' ? 5 : prop.coupe === 'ajuste' ? -2 : 0) + (veste ? 2 : 0);
      out.push({ sorte: 'aisselles', nom: 'largeur d\'aisselle à aisselle à plat', cm: a });
      if (prop.type === 'haut' && !/\bcrop|court\b/.test(mots)) out.push({ sorte: 'longueur', nom: 'longueur, du haut de l\'épaule au bas', cm: LONG[l] + (prop.coupe === 'ample' ? 3 : 0) });
      // v8.7.2 (demande du propriétaire, 29/12) : vestes et doudounes : longueur aussi (pas pour un manteau long, une parka ou un trench, trop variables)
      if (veste && !/\b(manteaux?|trenchs?|parkas?|impermeables?|longue?s?|mi-longue?s?|cabans?)\b/.test(motsT)) out.push({ sorte: 'longueur', nom: 'longueur, du haut de l\'épaule au bas', cm: LONG[l] + 2 });
      // v8.7.2 : largeur d'épaule à épaule et longueur des manches, repères habituels du prêt-à-porter (pas pour un haut sans manches ou à manches courtes)
      const EP = homme ? { XS: 42, S: 44, M: 46, L: 48, XL: 50, XXL: 52, XXXL: 54 } : { XXS: 34, XS: 35, S: 36, M: 38, L: 40, XL: 42, XXL: 44, XXXL: 46 };
      const MAN = homme ? { XS: 61, S: 62, M: 63, L: 64, XL: 65, XXL: 66, XXXL: 67 } : { XXS: 57, XS: 58, S: 59, M: 60, L: 61, XL: 62, XXL: 63, XXXL: 63 };
      const sansManches = /\b(debardeurs?|sans manches?|bretelles?|bustiers?|brassieres?|crop tops?|tops?|gilets? sans manches?|doudounes? sans manches?|bodywarmers?)\b/.test(motsT);
      const manchesCourtes = /\b(t-?shirts?|tee-?shirts?|tees?|polos?|manches? courtes?|chemisettes?)\b/.test(motsT);
      if (!sansManches && EP[l]) out.push({ sorte: 'epaules', nom: 'largeur d\'épaule à épaule', cm: EP[l] + (veste ? 1 : 0) + (prop.coupe === 'ample' ? 2 : 0) });
      if (!sansManches && !manchesCourtes && MAN[l] && (veste || /\b(pulls?|sweats?|sweat-?shirts?|hoodies?|chemises?|chemisiers?|blouses?|gilets?|cardigans?|chandails?|polaires?|manches? longues?|col roule)\b/.test(motsT))) out.push({ sorte: 'manches', nom: 'longueur de manche', cm: MAN[l] + (veste ? 1 : 0) });
    }
  }
  // les sortes déjà mesurées dans l'annonce (fiche ou description) : la vraie mesure passe avant, pas d'estimation
  const reel = sansAcc([f.mesures, (Array.isArray(f.mesures_liste) ? f.mesures_liste : []).map(m => `${m?.nom} ${m?.cm}`).join(' '), f.description, autres.description].filter(Boolean).join('\n'));
  const reste = out.filter(m => !new RegExp(`(?:${SORTES_MESURE[m.sorte].source})[^\\d\\n]{0,30}\\d`).test(reel));
  if (!reste.length || !base) return null;
  return { base: 'taille ' + base, mesures: reste, texte: reste.map(m => `${m.nom} environ ${m.cm} cm`).join(' ; '), nombres: [...new Set(reste.map(m => String(m.cm)))] };
}
// L'acheteur veut la mesure exacte (ou demande de mesurer). v8.7.2 : n'arrête plus la réponse (décision du propriétaire, 29/12), il reçoit « comptez environ »
export const demandeMesureExacte = t => /\bexact|\bpr[ée]cis|\bau (?:cm|centim[eè]tre) pr[eè]s|\b(?:pouvez|pourriez|pourrais|peux|pouvais)[- ]vous mesurer|\b(?:pouvez|pourriez|peux|pourrais)[- ](?:tu |vous )?(?:le |la |les )?mesurer|\bmesurer (?:svp|s'il|pour moi)|\bvous (?:pouvez|pourriez) (?:le |la |les )?mesurer/i.test(String(t || ''));

const AGE_TXT = { jeune: 'jeune adulte d\'une vingtaine d\'années', adulte: 'adulte d\'environ 30 à 40 ans', mur: 'adulte d\'une cinquantaine d\'années' };
const CARRURE_TXT = {
  femme: { mince: 'mince, à la silhouette fine', moyenne: 'à la silhouette moyenne, ni mince ni ronde', large: 'grande et solide, aux épaules et aux hanches un peu larges, au ventre plat, sans rondeurs marquées' },
  homme: { mince: 'mince, à la carrure fine', moyenne: 'de carrure moyenne', large: 'grand et solide, aux épaules larges, au ventre plat, sans embonpoint' },
};
const HAUTEUR_TXT = { femme: { petite: 'plutôt petite (environ 1,60 m)', grande: 'grande (environ 1,75 m)', 'tres grande': 'très grande (environ 1,80 m)' }, homme: { petite: 'plutôt petit (environ 1,68 m)', grande: 'grand (environ 1,85 m)', 'tres grande': 'très grand (environ 1,92 m)' } };
const TEINTS = ['peau claire', 'peau claire avec des taches de rousseur', 'peau mate', 'peau olive', 'peau brun clair', 'peau foncée'];
const CHEVEUX = {
  femme: ['longs cheveux châtains', 'cheveux blonds mi-longs', 'cheveux bruns attachés en queue de cheval', 'cheveux noirs bouclés aux épaules', 'carré roux', 'longs cheveux noirs et lisses', 'cheveux châtain clair en chignon bas'],
  homme: ['cheveux courts bruns', 'cheveux courts châtains et barbe de trois jours', 'cheveux courts blonds', 'cheveux noirs bouclés courts', 'cheveux très courts et barbe courte', 'cheveux bruns mi-longs'],
  femmeMur: ['cheveux gris argenté au carré', 'cheveux châtains grisonnants mi-longs', 'cheveux blond cendré attachés'],
  hommeMur: ['cheveux poivre et sel courts', 'cheveux gris courts et barbe grise courte', 'cheveux châtains grisonnants'],
};
const COMPLEMENT = {
  bas: ['un t-shirt blanc uni', 'un pull fin gris chiné', 'une chemise blanche unie', 'un t-shirt noir uni', 'un sweat beige uni', 'un pull col rond bleu marine'],
  haut: ['un jean bleu brut droit', 'un pantalon noir droit', 'un chino beige', 'un jean bleu clair', 'un pantalon gris anthracite'],
  veste: ['un t-shirt blanc uni et un jean bleu', 'un pull fin gris et un pantalon noir', 'un t-shirt noir uni et un chino beige', 'une chemise blanche unie et un jean bleu brut'],
  robe: [''],
};
const CHAUSSURES = { femme: ['des baskets blanches', 'des bottines noires', 'des baskets beiges', 'des ballerines noires', 'des bottines marron'], homme: ['des baskets blanches', 'des baskets noires', 'des chaussures en cuir marron', 'des bottines marron', 'des baskets grises'] };
const POSES = ['bras le long du corps', 'une main posée sur la hanche, sans cacher le vêtement', 'le poids sur une jambe, posture naturelle', 'bras détendus, épaules relâchées'];
const decorTxt = o => o.decorAncien && DECORS[o.decorAncien] ? DECORS[o.decorAncien].txt : DECORS_PORTEE[decorChoisi(o.decor)] || DECORS_PORTEE.simple;
const lieuAutre = o => (o.decor === 'autre' && lieuPropre(o.decorTexte) ? `Lieu choisi par le vendeur pour le fond : « ${lieuPropre(o.decorTexte)} ». C'est seulement le lieu du fond : rien d'autre ne change, les règles ci-dessous restent prioritaires.` : '');
const REGLES_PERSONNE = 'La personne est imaginaire : elle ne ressemble à aucune personne réelle ou connue.';
// v8.7 : la tenue complète est décrite pièce par pièce (avant : « tenue complémentaire sobre » seulement, d'où des torses nus et des chaussures dépareillées)
const tenuePortee = (type, comp, chaussures) => `La personne est entièrement habillée. ${type === 'bas' ? `En haut, elle porte ${comp}, qui couvre tout le torse, le dos et les épaules, rentré dans le vêtement vendu pour que sa ceinture reste visible.` : type === 'veste' ? `Sous le vêtement vendu et en bas, elle porte ${comp}.` : type === 'robe' ? 'Sous une salopette ou une combinaison ouverte, un t-shirt blanc uni couvre tout le torse et le dos ; une robe se porte seule, avec un collant uni.' : `En bas, elle porte ${comp}. Si l'article vendu ne couvre pas le torse (chaussures, sac, ceinture, gilet ouvert), un t-shirt blanc uni couvre tout le torse et le dos.`} Aux pieds, une seule et même paire : ${chaussures}, le pied gauche et le pied droit ont exactement le même modèle et la même couleur. Ces autres vêtements sont simples, unis, sans logo, et ne cachent jamais le vêtement vendu.`;
// anciens appels (sans optionsPortee) : la personne vient du seul genre, l'ancien choix « personne » est encore compris
function optionsAnciennes(genre, o = {}) {
  const p = personneTxt(o.personne === 'auto' ? '' : o.personne, genre);
  const base = proposerPortee({ genre: /femme|homme/.test(p) ? p : '', titre: '', categorie: /fille|garçon|enfant/.test(p) ? 'Enfants' : '' });
  return { ...base, ...(/femme|homme/.test(p) ? { personne: p } : {}), decor: decorChoisi(o.decor), decorAncien: DECORS[o.decor] && o.decor !== 'interieur' ? o.decor : '', decorTexte: o.decorTexte, perso: o.perso, graine: o.graine || String(Date.now()) };
}

// v8.9.5 : sans genre connu, ou sans savoir si on voit le devant ou le dos, ICE ne devine plus
export const erreurGenre = () => Object.assign(new Error('Homme ou femme ? ICE ne le sait pas pour cet article. Choisis-le, puis relance la photo portée.'), { code: 'genre' });
export const erreurVue = () => Object.assign(new Error('Devant ou dos ? ICE n\'est pas sûr pour cette photo. Clique sur « À vérifier » sous la photo, puis relance.'), { code: 'vue' });
export const IMAGE_PROMPTS = {
  ameliorer: (genre, vue = 'face', o = {}) => `Retouche fidèle de cette photo de vêtement d'occasion pour une annonce Vinted. ${VUE_AMELIORER[vue] || VUE_AMELIORER.detail} ${DEFROISSE} Remplace l'arrière-plan par ${(FONDS[o.fond] || FONDS.interieur).txt}. Le fond doit être NET, pas flou, pas de bokeh${o.fond === 'studio' ? '' : ', pas de décor de studio'}. Lumière naturelle douce de fenêtre, ombres légères, vêtement entier, centré et bien droit, cadrage vertical 3:4.${o.perso ? ' Demande du vendeur : ' + o.perso + '.' : ''} ${FIDELITE}`,
  // v8.3.2 : vêtement d'enfant, sous-vêtement ou maillot : jamais de personne, le vêtement sur un cintre
  cintre: (genre, vue = 'face', o = {}) => `Photo réaliste de CE vêtement exact, sans aucune personne, suspendu sur un cintre en bois (avec des pinces pour un bas), accroché devant ${decorTxt(o)}. ${VUE_AMELIORER[vue] || VUE_AMELIORER.face} ${DEFROISSE} Le fond doit être NET, pas flou, pas de bokeh, pas de studio. Lumière naturelle douce de fenêtre, ombres légères, vêtement entier, centré et bien droit, cadrage vertical 3:4. ${lieuAutre(o)} ${FIDELITE}`.replace(/\s{2,}/g, ' '),
  portee: (genre, vue = 'face', o = {}) => {
    const p = CHOIX_PORTEE.personne[o.personne] || o.enfant || o.sansPersonne ? o : optionsAnciennes(genre, o);
    if (p.enfant || p.sansPersonne) return IMAGE_PROMPTS.cintre(genre, vue, p);
    if (!CHOIX_PORTEE.personne[p.personne]) throw erreurGenre();
    const qui = p.personne === 'homme' ? 'un homme' : 'une femme', h = graine(p.graine), sexe = p.personne === 'homme' ? 'homme' : 'femme';
    const carrure = CARRURE_TXT[sexe][p.carrure] || CARRURE_TXT[sexe].moyenne, taille = HAUTEUR_TXT[sexe][p.hauteur];
    const cheveux = parmi(p.age === 'mur' ? CHEVEUX[sexe + 'Mur'] : CHEVEUX[sexe], h, 1), teint = parmi(TEINTS, h, 2);
    const comp = parmi(COMPLEMENT[p.type] || COMPLEMENT.haut, h, 3), chaussures = parmi(CHAUSSURES[sexe], h, 4), pose = vue === 'dos' ? 'bras le long du corps' : parmi(POSES, h, 5);
    const coupe = p.coupe === 'ajuste' ? ' ; il est ajusté, près du corps, comme il est coupé' : p.coupe === 'ample' ? ' ; il tombe ample, comme il est coupé (sa vraie largeur, sa vraie longueur)' : '';
    const rue = decorChoisi(p.decor) === 'rue' && !p.decorAncien;
    return `Crée une photo portée réaliste de CE vêtement exact, porté par ${qui} ${AGE_TXT[p.age] || AGE_TXT.adulte}, ${carrure}${taille ? ', ' + taille : ''}, ${teint}, ${cheveux} : une personne ordinaire, en chair et en os, photographiée au smartphone par un proche pour une annonce Vinted. ${o.corriger ? `ATTENTION, l'essai précédent était raté : ${o.corriger}.` : ''} ${REPASSE_PORTEE} ${tenuePortee(p.type, comp, chaussures)} ${VUE_PORTEE[vue] || VUE_PORTEE.face}, ${pose}, dans ${decorTxt(p)}. Le vêtement lui va bien, à sa taille réelle${p.taille ? ' (' + p.taille + ')' : ''}${coupe}. Fond net, ${rue ? 'lumière naturelle du jour' : 'lumière naturelle douce de fenêtre'}, photo réaliste et soignée. Cadrage vertical 3:4 : le vêtement est visible EN ENTIER, avec un peu de marge${p.type === 'bas' ? ', des épaules jusqu\'aux chaussures' : ''}. Le haut de la tête est hors du cadre : on voit au plus le bas du visage (menton, bouche), jamais les yeux ni le visage entier. ${REGLES_PERSONNE}${p.perso ? ' Demande du vendeur : ' + p.perso + '.' : ''} ${lieuAutre(p)} ${FIDELITE_PORTEE}`.replace(/\s{2,}/g, ' ');
  },
};

async function pickImageModel(key, preferred) {
  if (preferred) return preferred;
  try {
    const r = await fetchTimeout(`${GEMINI}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } }, 20000);
    const j = await r.json();
    const ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
    return IMAGE_PREFS.find(m => ids.includes(m)) || ids.find(id => /image|banana/i.test(id) && !/imagen/i.test(id)) || IMAGE_PREFS[0];
  } catch { return IMAGE_PREFS[0]; }
}

// v8.7 : chaque photo portée est regardée avant d'être gardée (une demande de texte, bien moins chère qu'une photo).
// L'IA DÉCRIT d'abord (haut, chaussure gauche, chaussure droite), puis juge : en vrai ou faux direct, elle laissait passer un torse nu (essai du 29/12).
const T_ = { type: 'string' }, B_ = { type: 'boolean' };
const CONTROLE_PROPS = { haut: T_, bas: T_, chaussure_gauche: T_, chaussure_droite: T_, chaussures_pareilles: B_, yeux_visibles: B_, corps_normal: B_, personne: { type: 'string', enum: ['homme', 'femme', 'aucune', 'pas clair'] }, carrure: { type: 'string', enum: ['mince', 'moyenne', 'large', 'forte', 'pas clair'] }, indices_cote_1: T_, cote_1: { type: 'string', enum: ['devant', 'dos', 'pas clair'] }, indices_cote_2: T_, cote_2: { type: 'string', enum: ['devant', 'dos', 'pas clair'] }, details_1: T_, details_2: T_, meme_vetement: B_, froissures: { type: 'string', enum: ['aucune', 'légères', 'fortes'] } };
const CONTROLE_SCHEMA = { type: 'object', properties: CONTROLE_PROPS, required: Object.keys(CONTROLE_PROPS), additionalProperties: false };
export const RATES_PORTEE = {
  torse_ou_dos_nu: ['la personne est torse nu', 'le torse et le dos doivent être entièrement couverts par un haut'],
  jambes_sans_vetement: ['il manque un bas', 'la personne doit porter un bas'],
  chaussures_differentes: ['les deux chaussures sont différentes', 'les deux chaussures doivent être exactement identiques'],
  yeux_visibles: ['le visage se voit', 'le haut du visage doit rester hors du cadre'],
  corps_anormal: ['le corps est déformé', 'le corps doit être naturel : deux bras, deux jambes, deux mains'],
  mauvaise_personne: ['ce n\'est pas la bonne personne (homme ou femme)', 'la personne doit être exactement celle demandée, homme ou femme'],
  mauvaise_carrure: ['la carrure ne va pas avec la taille', 'la personne doit avoir la carrure demandée, au ventre plat, sans embonpoint'],
  mauvais_cote: ['le devant et le dos sont mélangés', 'la photo doit montrer le même côté du vêtement que la photo d\'origine'],
  tres_froisse: ['le vêtement est froissé', 'le vêtement doit être lisse et repassé'],
  autre_vetement: ['le vêtement n\'est plus le même', 'le vêtement doit être exactement celui de la photo d\'origine (couleur, coupe, poches, boutons, ceinture)'],
};
// Ce que l'IA a décrit → la liste des défauts graves ([] = bonne photo)
export function ratesPortee(d, { sansPersonne = false, robe = false, personne: voulue = '', carrure = '', vue: cote = '' } = {}) {
  const nu = t => /\b(peau|nue?s?|torse nu)\b/.test(sansAcc(t)), personne = !/aucune personne/.test(sansAcc(d.haut)), vue = t => !!String(t || '').trim() && !/pas visible|aucune/.test(sansAcc(t));
  const l = [];
  if (sansPersonne) { if (personne && (nu(d.haut) || nu(d.bas))) l.push('corps_anormal'); }
  else {
    if (nu(d.haut)) l.push('torse_ou_dos_nu');
    if (!robe && nu(d.bas)) l.push('jambes_sans_vetement');
    if (d.chaussures_pareilles === false && vue(d.chaussure_gauche) && vue(d.chaussure_droite)) l.push('chaussures_differentes');
    if (d.yeux_visibles === true) l.push('yeux_visibles');
    if (d.corps_normal === false) l.push('corps_anormal');
    if (voulue && d.personne && d.personne !== 'pas clair' && d.personne !== voulue) l.push('mauvaise_personne');
    if (d.carrure === 'forte' || (d.carrure === 'large' && carrure === 'mince') || (d.carrure === 'mince' && carrure === 'large')) l.push('mauvaise_carrure');
  }
  const attendu = { face: 'devant', dos: 'dos' }[cote], net = x => x === 'devant' || x === 'dos';
  if ((attendu && net(d.cote_2) && d.cote_2 !== attendu) || (net(d.cote_1) && net(d.cote_2) && d.cote_1 !== d.cote_2) || (attendu && net(d.cote_1) && d.cote_1 !== attendu)) l.push('mauvais_cote');
  if (d.froissures === 'fortes') l.push('tres_froisse');
  if (d.meme_vetement === false) l.push('autre_vetement');
  return l;
}
// Liste des défauts graves, ou null si le contrôle n'a pas pu se faire.
export async function controlerPortee(settings, avant, apres, opts = {}) {
  try {
    const [a, b] = await Promise.all([imageBlock(avant, 768), imageBlock(apres, 1024)]);
    const demande = { system: 'Tu contrôles des photos d\'annonces Vinted avant leur mise en ligne. Tu décris exactement ce que tu vois. Réponds uniquement avec le JSON demandé.', schema: CONTROLE_SCHEMA, maxTokens: 2000, fast: 'low', timeoutMs: 45000, content: [
      { type: 'text', text: 'Photo 1 : le vrai vêtement à vendre, posé à plat.' }, a, { type: 'text', text: 'Photo 2 : la photo créée à partir de ce vêtement.' }, b,
      { type: 'text', text: `Décris d'abord ce que tu vois, puis juge :
- haut : ce qui couvre le torse ou le dos de la personne sur la photo 2, avec la couleur (par exemple « t-shirt blanc »), ou « peau nue » si on voit la peau du torse, du ventre ou du dos, ou « aucune personne ».
- bas : ce qui couvre les jambes sur la photo 2, ou « peau nue ».
- chaussure_gauche : couleur et type de la chaussure la plus à gauche dans l'image, ou « pas visible ».
- chaussure_droite : couleur et type de la chaussure la plus à droite dans l'image, ou « pas visible ».
- chaussures_pareilles : vrai si ces deux chaussures forment une paire (même couleur, même modèle).
- yeux_visibles : vrai si on voit les yeux.
- corps_normal : vrai si le corps est naturel (deux bras, deux jambes, rien de déformé).
- personne : la personne de la photo 2 est un « homme » ou une « femme » (mains, épaules, hanches, cheveux, poitrine), « aucune », ou « pas clair » si rien ne permet de le dire.
- carrure : silhouette de la personne de la photo 2 : « mince », « moyenne », « large » (épaules larges, ventre plat), « forte » (ventre ou formes rondes bien visibles), ou « pas clair ».
- indices_cote_1 et cote_1 : ce qui montre le devant ou le dos du vêtement sur la photo 1 (braguette, boutons, fermeture, poches plaquées, encolure), puis le côté visible. « pas clair » si tu hésites.
- indices_cote_2 et cote_2 : la même chose pour la photo 2.
- details_1 : poches, fermeture, ceinture et boutons visibles sur le vêtement de la photo 1, avec leur nombre et leur côté.
- details_2 : les mêmes choses sur la photo 2.
- meme_vetement : vrai si c'est le même vêtement, même mieux éclairé ou repassé. Faux si le type, la couleur, le nombre de poches, la ceinture ou la fermeture ont changé.
- froissures : « aucune », « légères » ou « fortes » sur la photo 2.` } ] };
    const { data } = await callPrecis(settings, demande) || await call(settings, demande);
    if (typeof data?.haut !== 'string') return null;
    return ratesPortee(data, opts);
  } catch { return null; }
}
export const phraseRates = l => (l || []).map(k => RATES_PORTEE[k]?.[0]).filter(Boolean).join(', ');
// Photo portée contrôlée : refaite UNE fois si elle est ratée (jamais plus : chaque photo se paie). « rates » dit ce qui ne va toujours pas.
export async function creerPortee(settings, blob, { genre, vue, options = {}, onEtape } = {}) {
  if (!options.enfant && !options.sansPersonne && !CHOIX_PORTEE.personne[options.personne]) throw erreurGenre();
  if (!vue) throw erreurVue();
  const sansPersonne = !!(options.enfant || options.sansPersonne), voir1 = r => controlerPortee(settings, blob, r.blob, { sansPersonne, robe: options.type === 'robe', personne: options.personne, carrure: options.carrure, vue }), voir = async r => await voir1(r) || await voir1(r);
  const un = await editImage(settings, blob, 'portee', { genre, vue, options }), r1 = await voir(un);
  if (!r1?.length) return { ...un, rates: [], controle: !!r1, essais: 1 };
  if (photosParGemini(settings) && !geminiAuto(settings)) return { ...un, rates: r1, controle: true, essais: 1 }; // v8.9.8 : c'est la personne qui relance
  onEtape?.('refaire', r1);
  let deux; try { deux = await editImage(settings, blob, 'portee', { genre, vue, options: { ...options, corriger: r1.map(k => RATES_PORTEE[k][1]).join(' ; ') } }); } catch { return { ...un, rates: r1, controle: true, essais: 1 }; }
  const r2 = await voir(deux);
  if (!r2) return { ...deux, rates: r1, controle: false, essais: 2 }; // pas vérifiée après un raté : à regarder
  return r2.length > r1.length ? { ...un, rates: r1, controle: true, essais: 2 } : { ...deux, rates: r2, controle: true, essais: 2 };
}

const AMEL_PROPS = { fond_2: T_, montage: B_, cote_1: { type: 'string', enum: ['devant', 'dos', 'pas clair'] }, cote_2: { type: 'string', enum: ['devant', 'dos', 'pas clair'] }, personne_1: { type: 'string', enum: ['homme', 'femme', 'aucune', 'pas clair'] }, personne_2: { type: 'string', enum: ['homme', 'femme', 'aucune', 'pas clair'] }, details_1: T_, details_2: T_, meme_vetement: B_ };
const AMEL_SCHEMA = { type: 'object', properties: AMEL_PROPS, required: Object.keys(AMEL_PROPS), additionalProperties: false };
export const RATES_AMELIOREE = { montage: 'le fond est un montage raté', cote: 'le devant et le dos sont mélangés', personne: 'la personne a changé', vetement: 'le vêtement n\'est plus le même' };
export function ratesAmelioree(d) {
  const l = [], net = x => x && x !== 'pas clair';
  if (d.montage === true) l.push('montage');
  if (net(d.cote_1) && net(d.cote_2) && d.cote_1 !== d.cote_2) l.push('cote');
  if (net(d.personne_1) && net(d.personne_2) && d.personne_1 !== d.personne_2) l.push('personne');
  if (d.meme_vetement === false) l.push('vetement');
  return l;
}
// Liste des défauts ([] = bonne photo), ou null si le contrôle n'a pas pu se faire
export async function controlerAmelioree(settings, avant, apres) {
  try {
    const [a, b] = await Promise.all([imageBlock(avant, 768), imageBlock(apres, 1024)]);
    const demande = { system: 'Tu contrôles des photos d\'annonces Vinted avant leur mise en ligne. Tu décris exactement ce que tu vois. Réponds uniquement avec le JSON demandé.', schema: AMEL_SCHEMA, maxTokens: 1500, fast: 'low', timeoutMs: 45000, content: [
      { type: 'text', text: 'Photo 1 : la photo d\'origine.' }, a, { type: 'text', text: 'Photo 2 : la même photo retouchée.' }, b,
      { type: 'text', text: `Décris d'abord, puis juge :
- fond_2 : ce qu'il y a derrière et sous le vêtement sur la photo 2, de haut en bas.
- montage : vrai si la photo 2 a l'air d'un collage : vêtement qui flotte devant une pièce, rectangle ou bande d'un autre fond, deux décors superposés. Faux si c'est une seule photo crédible.
- cote_1, cote_2 : le côté du vêtement visible sur chaque photo, « pas clair » si tu hésites.
- personne_1, personne_2 : la personne qui porte le vêtement sur chaque photo, « aucune » s'il n'y a personne.
- details_1, details_2 : poches, fermeture, boutons, motifs et logos visibles sur chaque photo.
- meme_vetement : vrai si c'est le même vêtement, même mieux éclairé ou repassé.` } ] };
    const { data } = await callPrecis(settings, demande) || await call(settings, demande);
    return typeof data?.fond_2 === 'string' ? ratesAmelioree(data) : null;
  } catch { return null; }
}
// v8.9.8 : la photo est faite sur le site de Gemini (Nano Banana, gratuit, compte Google de la personne) par l'extension, dans un
// onglet en arrière-plan. Les écrans et le site passent par un message ; l'extension elle-même branche voieGemini.appel.
export const voieGemini = { appel: null, pas: 2000 };
const ERREURS_GEMINI = {
  connexion: 'Connecte-toi à Gemini avec ton compte Google, puis relance la photo.',
  limite: 'Tu as atteint la limite gratuite de Gemini pour le moment. Réessaie dans quelques heures.',
};
async function parSiteGemini(blob, mode, prompt) {
  const appel = voieGemini.appel || (m => chrome.runtime.sendMessage(m)), err = (code, msg, plus) => Object.assign(new Error(msg), { code, ...plus });
  const d = await appel({ type: 'geminiPhoto', mode, prompt: 'Génère une image, au format vertical 3:4. ' + prompt, dataUrl: 'data:image/jpeg;base64,' + await toBase64(await resize(blob, 1600, 0.9)) });
  if (!d?.id) throw err('gemini', /inconnu/.test(d?.error || '') ? 'Mets à jour l\'extension ICE pour faire cette photo.' : d?.error || 'L\'extension ICE ne répond pas.');
  const fin = Date.now() + 30 * 60000; let muets = 0;
  while (Date.now() < fin) {
    await sleep(voieGemini.pas);
    let e = null; try { e = await appel({ type: 'geminiPhotoEtat', id: d.id }); } catch {}
    if (!e?.etat) { if (++muets > 15) throw err('gemini', 'L\'extension ICE ne répond plus.'); continue; }
    muets = 0;
    if (e.etat === 'fait') return await (await fetch(e.dataUrl)).blob();
    if (e.etat === 'rate') throw err(e.stop === 'limite' ? 'limite' : e.stop === 'connexion' ? 'connexion' : 'gemini', ERREURS_GEMINI[e.stop] || `Gemini n'a pas fait la photo (${e.reason || 'raison inconnue'}). Réessaie.`, { reprise: e.reprise });
  }
  throw err('gemini', 'Gemini met trop de temps. Réessaie.');
}
// Renvoie un Blob JPEG retouché. mode = 'ameliorer' | 'portee'.
export async function editImage(settings, blob, mode, { genre, vue, options } = {}) {
  if (photosParGemini(settings)) return { blob: await resize(await parSiteGemini(blob, mode, IMAGE_PROMPTS[mode](genre, vue, options || settings.imageOptions?.[mode] || {})), 1600, 0.9), model: 'gemini-site' }; // v8.9.8
  const key = (settings.geminiKey || '').trim();
  const srv = await serveurPour(settings);
  if (!srv && !key) throw Object.assign(new Error('La retouche photo utilise ta clé Gemini : ajoute-la dans Réglages.'), { code: 'key' });
  const imgs = srv?.etat?.modeles?.image || [];
  // v7.4.1 : « Meilleure qualité » (Réglages) = le modèle d'image non « lite » du serveur, environ 2 fois plus cher par photo
  const model = srv ? ((settings.imageQualite === 'haute' && imgs.find(m => !/lite/i.test(m))) || imgs[0] || 'gemini-2.5-flash-image') : await pickImageModel(key, settings.imageModel);
  const small = await resize(blob, 1536, 0.9);
  const body = {
    contents: [{ role: 'user', parts: [
      { inlineData: { mimeType: 'image/jpeg', data: await toBase64(small) } },
      { text: IMAGE_PROMPTS[mode](genre, vue, options || settings.imageOptions?.[mode] || {}) },
    ] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4' } },
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetchTimeout(srv ? `${srv.url}/v1/models/${encodeURIComponent(model)}:generateContent` : `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: srv ? { 'content-type': 'application/json', ...srv.headers } : { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
    }, 120000);
    const j = await r.json().catch(() => ({}));
    if (srv && j?.ice?.type) throw erreurServeur(j);
    const msg = j?.error?.message || r.statusText;
    if (r.status === 503 || r.status === 500) { await sleep(6000 * (attempt + 1)); continue; }
    if (r.status === 400 && /imageConfig|aspectRatio|Unknown name/i.test(msg) && body.generationConfig.imageConfig) { delete body.generationConfig.imageConfig; attempt--; continue; }
    if (r.status === 429) {
      const q = quotaInfo(j);
      if (q.noFree || /free.?tier|billing|not available/i.test(msg))
        throw Object.assign(new Error(`La retouche photo par l'API Gemini n'est pas incluse dans l'offre gratuite. Pour l'utiliser, active la facturation sur aistudio.google.com (environ 3 à 5 centimes par photo). Sinon, utilise le bouton « Faire dans Gemini (gratuit) ».`), { code: 'billing' });
      if (attempt < 2) { await sleep(Math.max(q.retryMs, 20000)); continue; }
      throw new Error('Quota de retouche photo atteint, réessaie plus tard.');
    }
    if (r.status === 403 && /billing|permission|not enabled/i.test(msg))
      throw Object.assign(new Error('La retouche photo demande d\'activer la facturation Google sur ta clé (environ 3 à 5 centimes par photo). Sinon : bouton « Faire dans Gemini (gratuit) ».'), { code: 'billing' });
    if (r.status === 404) throw Object.assign(new Error(`Modèle de retouche « ${model} » introuvable.`), { code: 'model' });
    if (!r.ok) throw new Error('Erreur retouche (' + r.status + ') : ' + msg);
    const parts = j.candidates?.[0]?.content?.parts || [];
    const img = parts.find(p => p.inlineData?.data || p.inline_data?.data);
    if (!img) {
      const why = j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || parts.map(p => p.text).join(' ').slice(0, 150);
      throw new Error('Gemini n\'a pas renvoyé d\'image (' + (why || 'raison inconnue') + ').');
    }
    const d = img.inlineData || img.inline_data;
    const bin = atob(d.data); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return { blob: await resize(new Blob([arr], { type: d.mimeType || d.mime_type || 'image/png' }), 1600, 0.9), model };
  }
  throw new Error('Gemini (retouche) est surchargé, réessaie dans quelques minutes.');
}

// ---------- Claude (payant) ----------
async function callClaude(settings, { system, content, schema, maxTokens = 16000 }) {
  if (!settings.apiKey) throw new Error('Ajoute ta clé API Claude dans Réglages.');
  const body = {
    model: settings.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort: settings.effort, format: { type: 'json_schema', schema } },
  };
  const headers = {
    'content-type': 'application/json',
    'x-api-key': settings.apiKey,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (FALLBACK_MODELS.includes(settings.model)) {
    body.fallbacks = 'default';
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  }
  const r = await fetchTimeout(API_URL, { method: 'POST', headers, body: JSON.stringify(body) }, 180000);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || r.statusText;
    if (r.status === 401) throw new Error('Clé API refusée : vérifie-la dans Réglages.');
    if (r.status === 429) throw new Error('Trop de demandes d\'un coup, réessaie dans une minute.');
    throw new Error('Erreur API (' + r.status + ') : ' + msg);
  }
  if (j.stop_reason === 'refusal') throw new Error('L\'IA a refusé cette demande.');
  if (j.stop_reason === 'max_tokens') throw new Error('Réponse coupée (trop longue). Réessaie avec moins de photos.');
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const usage = j.usage || {};
  return { data: JSON.parse(text), usage };
}

async function imageBlock(blob, max) {
  const small = await resize(blob, max, 0.8);
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await toBase64(small) } };
}

// v7.4.1 : ce que montre chaque photo (surtout le devant et le dos), pour que les photos portées et améliorées partent du bon côté
export const VUES = ['face', 'dos', 'pliee', 'sku', 'etiquette', 'detail', 'defaut', 'mesures', 'portee', 'autre'];
export const vueSimple = v => v === 'face' || v === 'dos' ? v : v ? 'detail' : null;
// Rôle écrit en toutes lettres (« vue de face », « étiquette marque »…) → vue
export const vueDuRole = r => { r = String(r || '').toLowerCase(); return !r ? null : /[ée]tiquette/.test(r) ? 'etiquette' : /d[ée]faut/.test(r) ? 'defaut' : /d[ée]tail/.test(r) ? 'detail' : /\bdos\b|arri[èe]re/.test(r) ? 'dos' : /face|devant/.test(r) ? 'face' : /d[ée]faut/.test(r) ? 'defaut' : /mesure/.test(r) ? 'mesures' : /\bport[ée]/.test(r) ? 'portee' : /d[ée]tail|logo|bouton|mati[èe]re/.test(r) ? 'detail' : 'autre'; };
const VUES_REGLE = `Pour savoir si une photo montre le DEVANT ou le DOS du vêtement, regarde d'abord les poches, puis les fermetures :
- Jean, pantalon, short, jupe : DEVANT = braguette (fermeture ou boutons), bouton de ceinture, poches avant en biais ou arrondies (souvent avec la petite poche à monnaie). DOS = poches plaquées cousues à plat sur les fesses, empiècement en V sous la ceinture, étiquette en cuir ou en carton sur la ceinture, pas de braguette.
- Haut, pull, sweat, t-shirt, chemise, veste, manteau : DEVANT = boutons, fermeture éclair, poche poitrine ou poche kangourou, encolure plus creusée, cordons de capuche, logo ou imprimé principal ; l'étiquette du col se voit souvent à l'intérieur, à travers l'encolure. DOS = encolure plus haute et fermée, aucun bouton ni fermeture, empiècement d'épaules, pli creux d'une chemise, capuche posée à plat sur le dos.
- Photo couchée ou à l'envers : retrouve d'abord où sont la ceinture ou l'encolure.
- L'ordre des photos ne veut rien dire : la première n'est pas toujours le devant, et il peut y avoir deux fois le même côté.`;
const SYSTEME_VUES = 'Tu reconnais ce que montre chaque photo d\'une annonce Vinted, en particulier le devant et le dos du vêtement. Tu préfères dire que tu n\'es pas sûr plutôt que deviner. Réponds uniquement avec le JSON demandé.';
const VUES_CONSIGNE = `"cadrage" ; "vu_du_devant" = les indices du devant visibles sur CETTE photo (braguette, bouton, fermeture, boutonnage, logo), ou « rien » ; "vu_du_dos" = les indices du dos visibles sur CETTE photo (poches plaquées, empiècement, étiquette de ceinture, encolure haute fermée), ou « rien ». Ensuite "vue" = ce qu'elle montre : "face" (le DEVANT du vêtement entier ou presque), "dos" (le DOS du vêtement entier ou presque), "etiquette", "detail", "defaut", "mesures" (mètre ruban), "portee" (porté par une personne), "autre", ou "incertain" si c'est le vêtement entier mais que rien ne dit si c'est le devant ou le dos. "sur" = vrai seulement si un indice net décide entre devant et dos. "indice" = en 2 à 6 mots, ce qui t'a décidé (ex. « poches plaquées arrière », « braguette visible »).`;
const VUES_PROPS = { photo: { type: 'integer' }, cadrage: { type: 'string', enum: ['vetement entier', 'gros plan', 'porte par une personne'] }, vu_du_devant: { type: 'string' }, vu_du_dos: { type: 'string' }, vue: { type: 'string', enum: [...VUES, 'incertain'] }, sur: { type: 'boolean' }, indice: { type: 'string' } };
const VUES_SCHEMA = { type: 'object', properties: { vues: { type: 'array', items: { type: 'object', properties: VUES_PROPS, required: Object.keys(VUES_PROPS), additionalProperties: false } } }, required: ['vues'], additionalProperties: false };
// Renvoie pour chaque photo { vue, indice } ; v8.9.5 : { vue: '', doute: true, indice } quand l'IA n'est pas sûre du côté ; null si elle ne l'a pas classée.
export async function vuesPhotos(settings, blobs, onWait) {
  const content = [];
  const imgs = await Promise.all(blobs.map(b => imageBlock(b, 1024)));
  imgs.forEach((im, i) => { content.push({ type: 'text', text: `Photo ${i + 1}` }); content.push(im); });
  content.push({ type: 'text', text: `Ces ${blobs.length} photos montrent UN même vêtement à vendre sur Vinted. Pour chaque photo, décris d'abord ce que tu vois vraiment, sans deviner : ${VUES_CONSIGNE}
${VUES_REGLE}` });
  const demande = { system: SYSTEME_VUES, content, schema: VUES_SCHEMA, maxTokens: 4000, onWait, fast: 'low', timeoutMs: 60000 };
  const un = blobs.length > 1 ? lireVues((await call(settings, demande)).data, blobs.length) : [null];
  // v8.9.5 : devant ou dos, chaque photo est jugée SEULE. Montrées ensemble, deux photos de devant devenaient « devant + dos »
  // (vraies photos du 31/12 : 5 paires sur 6 fausses avant, 0 photo fausse sur 35 une par une). Étiquettes et détails : l'avis d'ensemble suffit.
  const out = [...un], aVoir = un.map((v, k) => !v || v.doute || v.vue === 'face' || v.vue === 'dos' ? k : -1).filter(k => k >= 0);
  await Promise.all([0, 1, 2, 3].map(async () => { while (aVoir.length) { const k = aVoir.shift(); out[k] = await cotePhotoSeule(settings, imgs[k]); } }));
  return out;
}

async function cotePhotoSeule(settings, im) {
  const demande = { system: SYSTEME_VUES, schema: VUES_SCHEMA, maxTokens: 1500, fast: 'low', timeoutMs: 45000, content: [{ type: 'text', text: 'Photo 1' }, im, { type: 'text', text: `Cette photo montre un vêtement à vendre sur Vinted. Décris d'abord ce que tu vois vraiment, sans deviner : ${VUES_CONSIGNE}
${VUES_REGLE.replace(/\n- L'ordre des photos[^\n]*$/, '')}
- Un pli, une couture ou une ombre ne suffit pas : cite seulement un indice que tu vois nettement.` }] };
  const r = await call(settings, demande).catch(() => null), v = r && lireVues(r.data, 1)[0];
  if (v && !v.doute) return v;
  const p = await callPrecis(settings, demande); // pas sûr : le modèle plus précis regarde
  return p && lireVues(p.data, 1)[0] || v || { vue: '', doute: true, indice: '' };
}

// v8.9.5 : côté choisi par la personne, ou reconnu par vuesPhotos (vueV 2). Les anciens repères, posés pendant la rédaction, sont relus une fois.
export const vueVerifiee = p => p?.vueSrc === 'main' || p?.vueV === 2;
export const dejaPortee = l => (l || []).some(p => p && (p.generated === 'portee' || p.vue === 'portee'));
export function lireVues(data, n) {
  const out = Array(n).fill(null);
  for (const v of data?.vues || []) {
    const k = Number(v.photo) - 1; if (!(k >= 0 && k < n) || out[k] || !(VUES.includes(v.vue) || v.vue === 'incertain')) continue;
    const indice = String(v.indice || '').slice(0, 60), cote = v.vue === 'face' || v.vue === 'dos';
    if (v.cadrage === 'porte par une personne') { out[k] = { vue: 'portee', indice }; continue; }
    out[k] = v.vue === 'incertain' || (cote && v.sur === false) ? { vue: '', doute: true, indice } : { vue: v.vue, indice };
  }
  return out;
}

// 1) Regrouper les photos par vêtement.
const GROUP_SCHEMA = {
  type: 'object',
  properties: {
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: { photos: { type: 'array', items: { type: 'integer' } }, apercu: { type: 'string' }, doute: { type: 'string' } },
        required: ['photos', 'apercu', 'doute'], additionalProperties: false,
      },
    },
  },
  required: ['groups'], additionalProperties: false,
};
export async function groupPhotos(settings, blobs, onWait, dates = []) {
  const content = [];
  // petites images (320 px suffisent pour reconnaître un vêtement), préparées en parallèle
  const imgs = await Promise.all(blobs.map(b => imageBlock(b, 320)));
  const hh = t => new Date(t).toLocaleTimeString('fr-FR');
  for (let i = 0; i < blobs.length; i++) {
    const t = dates[i], dt = t && dates[i - 1] ? Math.round((t - dates[i - 1]) / 1000) : null;
    content.push({ type: 'text', text: `Photo ${i + 1}` + (t ? ` (prise à ${hh(t)}${dt !== null ? `, ${dt} s après la précédente` : ''})` : '') });
    content.push(imgs[i]);
  }
  content.push({ type: 'text', text: `Regroupe ces ${blobs.length} photos par vêtement : un groupe = un article à vendre.
Comment le vendeur photographie : article par article, dans l'ordre. En général 4 photos par article (souvent 2 à 8) : vue de face à plat, vue de dos, étiquette de marque, étiquette de taille/composition, détails ou défauts, mesures.
Règles :
- Une photo d'étiquette, de détail ou de défaut (gros plan) appartient à l'article photographié juste avant ou juste après, même si on ne voit pas tout le vêtement : compare la couleur, la matière, le motif.
- Un nouvel article commence quand on voit un vêtement entier différent (autre couleur, autre forme, autre motif).
${dates.some(Boolean) ? '- Un long écart de temps entre deux photos (plus d\'une minute environ) indique souvent un nouvel article ; des photos à quelques secondes d\'intervalle sont presque toujours le même article.\n' : ''}- Ne mélange jamais deux vêtements dans un groupe, et ne coupe pas un article en deux.
Chaque photo doit apparaître dans exactement un groupe, groupes dans l'ordre des photos. "apercu" = 3-6 mots décrivant l'article.
"doute" = chaîne vide si tu es sûr du groupe. Si tu hésites vraiment (couleurs ou matières qui ne collent pas, étiquette ou gros plan qu'on ne sait pas à quel article rattacher, peut-être 2 articles dans le groupe), écris la raison en quelques mots simples, par exemple « 2 couleurs différentes » ou « étiquette seule ».` });
  const { data, usage } = await call(settings, {
    system: 'Tu tries des photos de vêtements de seconde main pour une revendeuse Vinted. Réponds uniquement avec le JSON demandé.',
    content, schema: GROUP_SCHEMA, maxTokens: 8000, onWait, fast: true, timeoutMs: 60000,
  });
  // Nettoyage : indices 1..n, sans doublon ; photos oubliées → groupe à part.
  const seen = new Set();
  const groups = data.groups.map(g => ({
    apercu: g.apercu, doute: String(g.doute || '').trim().slice(0, 120),
    photos: g.photos.map(n => n - 1).filter(n => n >= 0 && n < blobs.length && !seen.has(n) && seen.add(n)),
  })).filter(g => g.photos.length);
  const left = blobs.map((_, i) => i).filter(i => !seen.has(i));
  if (left.length) groups.push({ apercu: 'Photos non classées', photos: left, doute: 'photos que l\'IA n\'a pas su ranger' });
  return { groups, usage };
}

// 2) Créer l'annonce d'un article.
export const ETATS = ['Neuf avec étiquette', 'Neuf sans étiquette', 'Très bon état', 'Bon état', 'Satisfaisant'];
const str = { type: 'string' };
const PROV = { type: 'string', enum: ['etiquette', 'photo', 'deduit', 'inconnu'] };
const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    titre: str, description: str, categorie: str, genre: str, marque: str, modele: str,
    taille: str, taille_fr: str, etat: { type: 'string', enum: ETATS }, couleurs: str, matiere: str,
    mesures: str, sku: str, defauts: str,
    prix_conseille: { type: 'number' }, prix_plancher: { type: 'number' }, justification_prix: str,
    a_verifier: str,
    // v7.0 : morceaux pour les templates, provenance des infos, colis, mesures détaillées
    type: str, coupe: str, detail: str, mots_cles: str, made_in: str, texte: str, hashtags: str,
    taille_wl: str, taille_lettres: str,
    mesures_liste: { type: 'array', items: { type: 'object', properties: { nom: str, cm: { type: 'number' } }, required: ['nom', 'cm'], additionalProperties: false } },
    provenance: { type: 'object', properties: { marque: PROV, taille: PROV, matiere: PROV, modele: PROV }, required: ['marque', 'taille', 'matiere', 'modele'], additionalProperties: false },
    colis: { type: 'string', enum: ['Petit', 'Moyen', 'Grand'] },
    rotations: { type: 'array', items: { type: 'integer' } },
    vues: { type: 'array', items: { type: 'string', enum: VUES } }, // v7.4.1
  },
  additionalProperties: false,
};
ITEM_SCHEMA.required = Object.keys(ITEM_SCHEMA.properties);

// v6.0 : questions du lot + règles retenues (« Dis-le à ICE »), ajoutées à la rédaction
export function lotTexte(settings) {
  const l = settings.lotQ || {}, t = [];
  if (l.genres?.length) t.push(`Dans ce lot il y a : ${l.genres.join(', ')}.`);
  if (l.genres?.length === 1 && ['homme', 'femme'].includes(l.genres[0])) t.push(`Le vendeur l'a dit lui-même : tout le lot est pour ${l.genres[0]}. "categorie" commence par « ${l.genres[0] === 'homme' ? 'Hommes' : 'Femmes'} », "genre" = « ${l.genres[0] === 'homme' ? 'Homme' : 'Femme'} », et le titre dit la même chose. Si l'étiquette dit clairement le contraire, garde quand même ce choix et écris-le dans "a_verifier".`);
  if (l.genres?.includes('enfant') && l.enfant) t.push(`Les articles enfant sont pour : ${l.enfant}.`);
  if (settings.enfantAdulte) t.push('Vêtement enfant taille 14, 16 ou 18 ans : classe-le dans la catégorie ADULTE équivalente (« Femmes > … » pour fille, « Hommes > … » pour garçon) et garde dans "taille" la taille exacte de l\'étiquette (ex. « 16 ans »). En dessous de 14 ans, il reste en Enfants.');
  if (l.uneCategorie) t.push('Tout le lot est de la même catégorie.');
  if (Number(l.prixPct)) t.push(`Prix : place le prix conseillé à ${l.prixPct > 0 ? '+' : ''}${l.prixPct} % du prix du marché.`);
  if (l.genres?.includes('enfant') && l.enfantPart) t.push(`Part d'articles enfant dans le lot, à peu près : ${l.enfantPart}.`);
  if (l.mesures === false) t.push('Ne lis pas les mesures sur les photos (laisse "mesures" vide et "mesures_liste" vide).');
  if (l.metre) t.push('Si l\'étiquette de taille est illisible ou absente, déduis la taille à partir des mesures lues sur le mètre ruban (tour de taille, longueur, largeur aux aisselles…) et précise-le dans "a_verifier".');
  if (l.sku === 'photo') t.push('Le vendeur montre SA référence (SKU) sur une photo : papier, post-it ou étiquette ajoutée. Recopie-la dans "sku" caractère par caractère, avec ses points et ses tirets (ex. « L18.06 »). Ce n\'est jamais la référence du fabricant, la taille ou la composition. Un caractère douteux : écris ta meilleure lecture et ajoute « SKU à relire » dans "a_verifier". Pas de référence du vendeur : "".');
  if (l.redresser) t.push('Photos de travers : dans "rotations", donne pour chaque photo (dans l\'ordre) l\'angle en degrés (0, 90, 180 ou 270, sens des aiguilles d\'une montre) qui la remet droite ; 0 si elle est déjà droite.');
  const ed = [['aucun défaut visible', settings.etatAucun], ['petit défaut (léger boulochage, micro-tache, fil tiré)', settings.etatPetit], ['défaut marqué (trou, tache visible, usure nette)', settings.etatMarque]].filter(x => ETATS.includes(x[1]));
  if (ed.length) t.push('Choix de "etat" voulu par le vendeur (sauf article neuf) : ' + ed.map(x => `${x[0]} → ${x[1]}`).join(' ; ') + '. Les défauts restent toujours écrits dans "defauts" et dans la description.');
  if (l.prompt) t.push(`Consigne du vendeur pour ce lot : ${l.prompt}`);
  if (settings.promptTous) t.push(`Consigne du vendeur pour tous ses lots : ${settings.promptTous}`);
  if (settings.regles?.length) t.push('Règles retenues du vendeur (à appliquer) :\n- ' + settings.regles.join('\n- '));
  if (settings.prixAppris?.length) t.push('Prix habituels du vendeur sur Vinted (sers-t\'en comme repère) : ' + settings.prixAppris.slice(0, 25).map(p => `${p.cle} ≈ ${p.prix} €`).join(' ; ') + '.');
  return t.length ? 'Infos sur le lot :\n' + t.join('\n') : '';
}

// v6.0 : « Dis-le à ICE » : une consigne en français → liste de changements à valider
const MASSE_SCHEMA = { type: 'object', properties: {
  resume: str,
  changes: { type: 'array', items: { type: 'object', properties: { id: str, champ: { type: 'string', enum: ['prix_conseille', 'prix_plancher', 'etat', 'marque', 'categorie', 'titre', 'description', 'taille_fr', 'couleurs', 'matiere'] }, valeur: str }, required: ['id', 'champ', 'valeur'], additionalProperties: false } },
  regle: str,
}, required: ['resume', 'changes', 'regle'], additionalProperties: false };
export async function ordreEnMasse(settings, items, consigne, onWait) {
  const liste = items.map(i => ({ id: i.id, titre: i.fields.titre || i.apercu || '', marque: i.fields.marque || '', categorie: i.fields.categorie || '', prix_conseille: i.fields.prix_conseille || 0, prix_plancher: i.fields.prix_plancher || 0, etat: i.fields.etat || '', taille_fr: i.fields.taille_fr || '', couleurs: i.fields.couleurs || '', matiere: i.fields.matiere || '' }));
  return call(settings, {
    system: 'Tu modifies en masse des annonces Vinted selon la consigne du vendeur. Réponds uniquement avec le JSON demandé.',
    content: [{ type: 'text', text: `Annonces (JSON) :\n${JSON.stringify(liste)}\n\nConsigne du vendeur : « ${consigne} »\n
Règles :
- Ne change QUE ce que la consigne demande, et seulement les annonces concernées (ex. « les Levi's » = marque Levi's).
- Prix : en euros, arrondis à 0,10 € près (ou à l'euro si les prix sont entiers). Jamais sous 1 €. Un prix plancher ne dépasse jamais le prix conseillé.
- "etat" : un de ${ETATS.join(' / ')}. "categorie" : chemin Vinted séparé par « > ».
- "valeur" : la nouvelle valeur, en texte.
- "resume" : une phrase qui reformule exactement l'action (ex. « Je vais changer le prix de 6 annonces de +20 % »).
- "regle" : si la consigne est une habitude à garder pour les prochains lots (ex. « mets toujours les jeans en Très bon état »), écris la règle en une phrase ; sinon "".` }],
    schema: MASSE_SCHEMA, maxTokens: 8000, onWait, fast: 'low',
  });
}

export async function analyseItem(settings, blobs, { coutUnitaire, notes, onWait }) {
  const content = [];
  // 8 photos max en 1024 px (assez pour lire les étiquettes), préparées en parallèle
  const imgsA = await Promise.all(blobs.slice(0, 12).map(b => imageBlock(b, 1024)));
  imgsA.forEach((im, i) => { content.push({ type: 'text', text: `Photo ${i + 1}` }); content.push(im); }); // v7.4.1 : numérotées (vues, rotations)
  content.push({ type: 'text', text:
`Crée l'annonce Vinted (France) de ce vêtement à partir des photos.
Coût d'achat de cet article : ${coutUnitaire ? coutUnitaire.toFixed(2) + ' €' : 'inconnu'} ; objectif de revente : environ x${settings.multiplicateur} sur le lot.
${notes ? 'Notes du vendeur : ' + notes : ''}
${lotTexte(settings)}
Règles :
- Lis marque, modèle, taille, composition sur les étiquettes visibles. "sku" = "" sauf consigne dans les infos du lot. Lis les mesures si un mètre ruban est visible (en cm, à plat).
- N'invente rien : si une info est illisible ou absente, laisse le champ vide et indique-le dans "a_verifier".
- "etat" : un des états Vinted. Signale honnêtement les défauts visibles dans "defauts" et dans la description.
- "prix_conseille" : prix médian réaliste sur Vinted France pour cet article (euros entiers). "prix_plancher" : prix minimum à accepter en négociation, jamais sous le coût d'achat.
- "categorie" : chemin EXACT de la catégorie Vinted, séparé par « > », en commençant par Femmes, Hommes ou Enfants, avec les noms du site Vinted France (ex. « Hommes > Vêtements > Jeans > Jeans slim », « Femmes > Vêtements > Pulls & sweats > Pulls col roulé »).
- "marque" : nom de marque tel qu'écrit sur Vinted (ex. « Levi's », « The North Face »). "taille" : comme sur l'étiquette ; "taille_fr" : équivalent Vinted (ex. « M », « 38 », « W32 »).
- "couleurs" : 1 ou 2 couleurs parmi les couleurs Vinted (Noir, Blanc, Gris, Bleu, Marine, Rouge, Vert, Beige, Marron, Rose, Jaune, Orange, Violet, Kaki, Crème, Multicolore…), séparées par une virgule.
- Titre ≤ 100 caractères. Description en français, au style maison ci-dessous : "description" = l'annonce complète.
- Morceaux pour les templates du vendeur : "type" = type d'article en 1-2 mots (Jean, Polo, Pull col roulé…) ; "coupe" (droite, slim, oversize… ou "") ; "detail" = LE détail qui fait vendre en 2-5 mots (ou "") ; "mots_cles" = 1 à 3 mots que les acheteurs tapent (vintage, y2k, workwear… ou "") ; "made_in" = pays si écrit sur l'étiquette, sinon "" ; "texte" = le corps de l'annonce SANS les lignes taille, état, défauts, mesures, prix négociable, envoi et hashtags (3 à 5 lignes courtes : style, coupe et matière, détails) ; "hashtags" = 5 à 12 hashtags pertinents (ex. « #polo #ralphlauren #bleu #taillel »).
- "taille_wl" = « W32 L34 » si c'est une taille de jean (sinon "") ; "taille_lettres" = S, M, L… si connue (sinon "").
- "mesures_liste" = chaque mesure lue sur un mètre ruban : nom court (« largeur aisselles », « longueur », « tour de taille », « entrejambe », « épaules ») et valeur en cm ; [] si aucune. Regarde CHAQUE photo où un mètre est visible : il y en a souvent plusieurs, une par mesure. Lis le chiffre au bord du tissu, pas au bout du mètre, et nomme la mesure d'après l'endroit où le mètre est posé. Chiffre illisible : ne mets pas la mesure et dis-le dans "a_verifier". Ne devine jamais une mesure.
- "provenance" : pour marque, taille, matière et modèle, d'où vient l'info : "etiquette" (lue sur une étiquette), "photo" (vue sur le vêtement), "deduit" (supposée) ou "inconnu".
- "colis" : Petit (vêtement plié, la plupart des cas), Moyen (manteau épais, chaussures) ou Grand.
- "rotations" : [] sauf si on te le demande dans les infos du lot.
- "vues" : pour chaque photo, dans l'ordre (Photo 1, Photo 2…), ce qu'elle montre : "face" (le DEVANT du vêtement entier), "dos" (le DOS du vêtement entier), "pliee" (le vêtement plié ou roulé), "sku" (la photo sert seulement à montrer la référence du vendeur : papier, post-it ou étiquette ajoutée avec un code), "etiquette", "detail", "defaut", "mesures" (mètre ruban), "portee" (porté par une personne) ou "autre".
${VUES_REGLE}`});
  const system = `Tu es l'assistant annonces Vinted du vendeur (revente de vêtements de seconde main achetés en lots). Style maison à respecter :
${settings.style}
${settings.exemples ? '\nExemples d\'annonces du vendeur (imite ce ton et ce format) :\n' + settings.exemples : ''}`;
  return call(settings, { system, content, schema: ITEM_SCHEMA, maxTokens: 16000, onWait, fast: 'low' });
}

export async function testKey(settings) {
  return call(settings, {
    system: 'Réponds en JSON.', content: [{ type: 'text', text: 'Dis ok.' }],
    schema: { type: 'object', properties: { ok: { type: 'string' } }, required: ['ok'], additionalProperties: false }, maxTokens: 2000,
  });
}

// ---------- Assistant messages acheteurs ----------
// Décision de négociation calculée par le code (jamais par l'IA) : règles du vendeur.
export function negocier(prix, plancher, offre) {
  prix = Math.round(Number(prix) || 0); plancher = Math.round(Number(plancher) || 0); offre = Number(offre) || 0;
  if (!offre) return null;
  if (prix && offre >= prix) return { action: 'accepter', offre, texte: `Offre de ${offre} € au prix affiché : accepte-la.` };
  if (!plancher) return { action: 'demander', offre, texte: `Offre de ${offre} € : prix plancher inconnu pour cette annonce, à toi de décider.` };
  if (offre >= plancher) return { action: 'accepter', offre, texte: `Offre de ${offre} € ≥ plancher (${plancher} €) : accepte-la avec le bouton de Vinted.` };
  let contre = Math.max(plancher, Math.ceil((offre + (prix || plancher)) / 2));
  if (prix && contre >= prix) contre = Math.max(plancher, prix - 1);
  return { action: 'contre', offre, contre, texte: `Offre de ${offre} € < plancher (${plancher} €) : contre-proposition à ${contre} € (jamais sous ${plancher} €).` };
}
const ASSIST_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['question', 'offre', 'achat', 'remerciement', 'probleme', 'autre'] },
    offre_acheteur: { type: 'number' },
    reponse: { type: 'string' },
    a_verifier: { type: 'string' },
  },
  required: ['type', 'offre_acheteur', 'reponse', 'a_verifier'], additionalProperties: false,
};
export async function repondreAcheteur(settings, { conversation, article, decision }) {
  const fiche = article ? `Annonce concernée : ${article.titre || ''}
Prix affiché : ${article.prix || '?'} € · Taille : ${article.taille || '?'} · État : ${article.etat || '?'}
Mesures : ${article.mesures || 'non renseignées'} · Matière : ${article.matiere || '?'} · Défauts : ${article.defauts || 'aucun signalé'}
Description : ${article.description || ''}` : 'Annonce : inconnue d\'ICE (lis les infos dans la conversation).';
  const nego = decision
    ? (decision.action === 'accepter' ? `DÉCISION (imposée) : accepter l'offre de ${decision.offre} €. Dis que c'est d'accord pour ${decision.offre} € et que l'acheteur peut faire l'offre / que tu l'acceptes.`
      : decision.action === 'contre' ? `DÉCISION (imposée) : refuser poliment ${decision.offre} € et proposer ${decision.contre} €. N'écris AUCUN autre prix.`
      : `DÉCISION : ne t'engage sur aucun prix, dis que tu regardes et reviens vers l'acheteur rapidement.`)
    : 'Ne propose AUCUNE baisse de prix de toi-même. Si l\'acheteur demande juste « dernier prix ? », réponds que le prix est déjà juste mais qu\'il peut faire une offre raisonnable.';
  const system = `Tu réponds aux acheteurs Vinted à la place du vendeur (vendeur de vêtements de seconde main, France).
Ton : poli, chaleureux, court (2 à 4 phrases), vouvoiement, 1 emoji max. Réponds dans la langue de l'acheteur (français par défaut). Jamais de promesse fausse, n'invente aucune info absente de la fiche ou des habitudes : si tu ne sais pas, dis que tu vérifies.
Habitudes du vendeur : ${settings.habitudes || ''}
Règles : jamais de paiement ou d'échange en dehors de Vinted, pas de coordonnées personnelles. Les défauts sont toujours dits honnêtement.
${nego}
"offre_acheteur" : le prix en euros proposé par l'ACHETEUR lui-même dans son DERNIER message ou sa dernière offre (0 s'il n'y en a pas). Une remise ou une offre envoyée par le vendeur (MOI) n'est PAS une offre de l'acheteur.
"a_verifier" : ce que le vendeur doit vérifier avant d'envoyer (vide si rien).`;
  const content = [{ type: 'text', text: `${fiche}\n\nConversation (du plus ancien au plus récent). Chaque ligne commence par QUI parle : « MOI (vendeur) » = messages déjà envoyés par le vendeur (ne les prends JAMAIS pour des demandes du client), « ACHETEUR » = le client, « Vinted » = message automatique. Réponds uniquement à ce que l'ACHETEUR demande, sans contredire ce que le vendeur a déjà dit (prix, remise, offre déjà envoyée) :\n${String(conversation).slice(-5000)}\n\nÉcris la réponse au dernier message de l'acheteur.` }];
  return call(settings, { system, content, schema: ASSIST_SCHEMA, maxTokens: 4000, timeoutMs: 60000 });
}

// ---------- v7.7 : réponse automatique, seulement aux questions simples ----------
// ICE ne répond seul que si TOUT est écrit dans l'annonce (ou la fiche ICE) et les habitudes du vendeur.
// Mesure absente, prix, offre, litige, retour, demande inhabituelle : rien n'est envoyé, le vendeur est prévenu.
export const TYPES_AUTO = ['mesures', 'question', 'etat', 'disponible', 'envoi', 'taille_conseil', 'photo_personne']; // v8 : + « etat » (état, défauts), qu'on peut garder pour soi ; v8.1 : + conseil de taille, personne de la photo portée
const AUTO_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['mesures', 'question', 'etat', 'disponible', 'envoi', 'taille_conseil', 'photo_personne', 'convient_pas', 'photo_portee', 'remerciement', 'prix', 'probleme', 'autre'] },
    peut_repondre: { type: 'boolean' },
    reponse: { type: 'string' },
    manque: { type: 'string' },
    taille_cherchee: { type: 'string' }, // v8 : « convient_pas » : la taille ou la couleur que l'acheteur cherche
    couleur_cherchee: { type: 'string' },
    autres_questions: { type: 'array', items: { type: 'string', enum: ['mesures', 'question', 'etat', 'disponible', 'envoi', 'taille_conseil', 'photo_personne', 'convient_pas', 'photo_portee', 'remerciement', 'prix', 'probleme', 'autre'] } }, // v8 : plusieurs questions dans un message
  },
  required: ['type', 'peut_repondre', 'reponse', 'manque', 'taille_cherchee', 'couleur_cherchee', 'autres_questions'], additionalProperties: false,
};
// v8 (demande des utilisateurs) : réponses que le vendeur a corrigées (bouton « corriger » dans la conversation Vinted)
export function corrigesTxt(settings) {
  const l = (Array.isArray(settings.reponsesCorrigees) ? settings.reponsesCorrigees : []).filter(c => c && c.bonne).slice(0, 10);
  if (!l.length) return '';
  const c = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  return `\nRéponses corrigées par le vendeur : ne refais jamais l'ancienne réponse, réponds comme le vendeur le veut (et seulement si c'est vrai pour cette annonce) :\n${l.map(x => `- question « ${c(x.question) || '?'} » : ICE avait répondu « ${c(x.mauvaise)} » ; le vendeur veut « ${c(x.bonne)} »`).join('\n')}`;
}
export async function repondreAuto(settings, { conversation, infos }) {
  const system = `Tu aides un vendeur Vinted (vêtements de seconde main, France) à répondre à ses acheteurs.
Tu ne réponds QUE si la réponse est entièrement écrite dans les infos de l'annonce ou dans les habitudes du vendeur. Sinon, tu laisses la question au vendeur.
Ton : poli, chaleureux, court (1 à 3 phrases), vouvoiement, 1 emoji au plus, dans la langue de l'acheteur (français par défaut).
Interdit :
- inventer ou calculer une mesure, une taille, une matière, un défaut, un délai : recopie exactement ce qui est écrit (seule exception : les « Mesures estimées d'après la taille » des infos, voir plus bas) ;
- parler de prix, de remise, d'offre, de lot à un prix, de frais de port (c'est pour le vendeur) ;
- accepter ou refuser une offre, promettre une photo, un échange, un retour ou un remboursement ;
- promettre de faire quelque chose plus tard (mesurer, vérifier, regarder, revenir vers l'acheteur) : dans ce cas peut_repondre = false, le vendeur s'en occupe ;
- donner des coordonnées ou proposer de payer en dehors de Vinted.
Pour « mesures », la réponse donne les mesures demandées, recopiées de l'annonce : une vraie mesure de l'annonce passe toujours avant. Si une mesure demandée n'est pas dans l'annonce mais figure dans « Mesures estimées d'après la taille », tu la donnes sur un ton sûr et utile, toujours avec « environ » ou « comptez environ », en rappelant la taille (ex. « C'est un 44, comptez environ 80 cm d'entrejambe. »), puis tu lui demandes sa taille pour lui dire si ça devrait lui aller (ex. « Vous faites quelle taille ? Je vous dis si ça devrait bien vous aller 🙂 ») ; n'écris jamais « estimation », « estimé » ni « pas mesuré », et ne présente jamais ce chiffre comme une vraie mesure (jamais « mesuré », « exactement », « pile »). Même s'il demande la mesure exacte ou précise, ou de mesurer : tu donnes la même réponse (la vraie mesure de l'annonce, sinon « comptez environ »), sans promettre de mesurer ni de vérifier. Pour un pantalon, un jean ou un autre bas long, « la longueur » ou « la longueur des jambes » se donne par l'entrejambe (ex. « C'est un 40, comptez environ 80 cm d'entrejambe. »), sauf s'il demande la longueur totale. Si une mesure demandée n'est ni dans l'annonce ni dans les estimations, tu réponds quand même (peut_repondre = true) : tu dis simplement que tu n'as pas cette mesure précise (sans promettre de la prendre ni de revenir vers lui), puis tu donnes la taille de l'article et les autres mesures que tu as (vraies d'abord, sinon les estimées avec « environ ») ; peut_repondre = false seulement si l'annonce n'a ni taille ni aucune mesure.
Pour « taille_conseil », recopie la taille indiquée et les mesures de l'annonce. S'il a donné sa taille, son poids ou la taille qu'il porte d'habitude, dis avec prudence si l'article devrait lui aller, d'après les correspondances habituelles des tailles (« devrait », « en général ») ; ne promets jamais que ça ira, et propose-lui de comparer avec un vêtement à lui. S'il n'a rien donné, donne la taille et les mesures, et demande-lui sa taille et son poids. N'écris aucun chiffre qui ne soit ni dans les infos de l'annonce ni dans ses messages. Si l'annonce n'a ni taille ni mesures, peut_repondre = false.
Pour « photo_personne » : n'invente jamais la taille, le poids ou ce que porte la personne de la photo. Si les infos disent « Photo portée : créée par ordinateur », la personne n'existe pas et la réponse commence par « La photo portée est un aperçu créé par ordinateur, donc je préfère vous donner les vraies mesures : » ; sinon, ne dis jamais qu'elle est créée par ordinateur et commence par « Je n'ai pas les mensurations de la personne de la photo, mais voici les mesures de l'article : » ; dans les deux cas, suivi des mesures recopiées de l'annonce, sinon de celles des « Mesures estimées d'après la taille » avec « environ », sinon de la taille indiquée, puis « Dites-moi votre taille et votre poids, je vous dis si ça devrait vous aller 🙂 » ; s'il a déjà donné sa taille ou son poids, remplace cette dernière phrase par ton avis prudent, comme pour taille_conseil.
Types du dernier message de l'acheteur :
- mesures : il demande des mesures ou la taille réelle ;
- taille_conseil : il demande si l'article lui ira, quelle taille prendre ou comment ça taille, souvent en donnant sa taille (1m75), son poids (70 kg) ou la taille qu'il porte d'habitude ;
- photo_personne : il demande la taille, le poids ou la taille de vêtement de la personne (mannequin) sur une photo portée (« il fait quelle taille sur la photo ? ») ;
- question : autre question sur l'article (matière, couleur, marque, coupe, taille indiquée, homme ou femme), ou sur les habitudes du vendeur quand la réponse y est écrite (non-fumeur, animaux, lavage, emballage…) ;
- etat : état de l'article, défauts, usure, taches, trous, bouloches ;
- convient_pas : l'article ne lui convient pas (taille, couleur, coupe) ou il cherche le même dans une autre taille ou couleur ; peut_repondre = false (le vendeur s'en occupe) ;
- photo_portee : il demande une photo de l'article porté (« porté », « sur vous », « sur quelqu'un ») ; peut_repondre = false ;
- disponible : « toujours disponible ? » ;
- envoi : délai ou façon d'envoyer ;
- remerciement : simple merci ou politesse, rien à répondre ;
- prix : prix, remise, offre, lot, « dernier prix » ;
- probleme : souci avec une commande (colis, défaut découvert, retour, remboursement, litige) ;
- autre : tout le reste (autres photos, échange, question personnelle…).
"type" : la question principale (jamais « remerciement » si le message pose aussi une question).
"autres_questions" : si le dernier message de l'acheteur pose plusieurs questions, les types des AUTRES questions (même liste) ; vide s'il n'y en a qu'une.
Plusieurs questions : ta réponse répond à chacune, dans l'ordre. Si tu ne peux pas répondre à l'une d'elles, peut_repondre = false et « manque » dit laquelle.
Homme, femme ou enfant : regarde « Pour » et « Catégorie » dans les infos (Femmes, Hommes, Enfants…).
"peut_repondre" : true seulement pour mesures, question, etat, disponible, envoi, taille_conseil ou photo_personne, et seulement si chaque chose que tu écris est dans les infos ci-dessous (ou, pour sa taille et son poids, dans ses messages).
"manque" : si peut_repondre est false, ce qui manque ou pourquoi, en quelques mots (ex. « la longueur d'entrejambe n'est pas dans l'annonce »). Vide sinon.
"reponse" : le message à envoyer si peut_repondre est true, sinon vide.
"taille_cherchee" et "couleur_cherchee" : pour convient_pas seulement, la taille ou la couleur que l'acheteur cherche, recopiée telle qu'il l'écrit (ex. « L », « 40 », « W32 », « bleu ») ; s'il dit seulement que c'est trop petit, écris « plus grand » dans taille_cherchee, et « plus petit » si c'est trop grand ; vide sinon.
Habitudes du vendeur : ${settings.habitudes || '(aucune)'}${corrigesTxt(settings)}`;
  const text = `Infos de l'annonce :\n${String(infos || 'inconnues').slice(0, 4000)}\n\nConversation (du plus ancien au plus récent). « MOI (vendeur) » = messages du vendeur, « ACHETEUR » = le client, « Vinted » = message automatique :\n${String(conversation).slice(-4000)}\n\nRéponds au dernier message de l'ACHETEUR.`;
  return call(settings, { system, content: [{ type: 'text', text }], schema: AUTO_SCHEMA, maxTokens: 2000, timeoutMs: 60000 });
}
// v8.8 : question de prix écrite sans montant : « dernier prix ? » (ICE donne le minimum) ou demande de lot (invitation à faire un lot).
// Un chiffre dans le message (« 15 € ? », « je vous propose 20 ») : c'est une offre écrite, elle reste pour toi. Frais de port : pour toi aussi.
export function demandePrix(texte) {
  const t = String(texte || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u2019`]/g, "'");
  if (/\bport\b|livraison|\benvoi|\bfrais\b|expedi|\bcolis\b|relais|\bposte\b/.test(t)) return '';
  if (/\d/.test(t.replace(/\bles [234]\b|\b[234] (?:articles?|pieces?|vetements?|annonces?)\b/g, ' '))) return '';
  if (/\blots?\b|\bles (?:deux|trois|quatre|[234])\b|\bplusieurs (?:articles|pieces|vetements|annonces|choses)|\bensemble\b|\bavec (?:l'autre|un autre|une autre|celui|celle)|\bd'autres (?:articles|pieces|vetements|annonces)|\bsi je (?:vous )?(?:prends?|achete|commande) (?:aussi|plusieurs|les|deux|[234])|\ben (?:prenant|achetant) (?:aussi|plusieurs|les|deux|[234])/.test(t)) return 'lot';
  if (/dernier prix|\bprix (?:le plus bas|minimum|mini\b|final|plancher|d'ami)|meilleur prix|\bplus bas\b|\b(?:a|pour|au) combien\b|\bcombien (?:minimum|au minimum|au mini|au plus bas|le minimum)|\bnegoc|\bnego\b|\bbaiss|\bdescendre\b|\b(?:faire|fais|faites|feriez|ferais|faisez) (?:un |une )?(?:petit |petite )?(?:prix|geste|remise|ristourne|reduc|reduction|rabais|effort)\b|\b(?:petit|petite) (?:prix|geste|remise|ristourne|reduc|reduction|rabais)\b|\bmoins cher\b|\bun geste\b|\bune (?:remise|reduc|reduction|ristourne)\b/.test(t)) return 'dernier';
  return '';
}
// Garde-fous sans IA : chaque chiffre de la réponse doit être écrit dans les infos ; jamais de prix ; aucune promesse
// qu'ICE ne pourrait pas tenir (« je mesure et je reviens vers vous ») ; une réponse sur les mesures contient des mesures.
export function verifierReponseAuto(reponse, infos, type = '', acheteur = '', { estimees = [], infosReelles = null, exacte = false } = {}) {
  const r = String(reponse || '');
  if (!r.trim()) return 'réponse vide';
  if (/€|\beuros?\b|\bremise|\boffre|\bprix\b|\brabais|\bréduc/i.test(r)) return 'la réponse parlait de prix';
  if (/\bje (?:vous )?(?:le |la |les |l'|ça |ca )?(?:mesure|regarde|v[ée]rifie|redis|reviens)\b|\bje vais (?:vous )?(?:le |la |les |l')?(?:mesurer|regarder|v[ée]rifier|envoyer|prendre)|\bje vous tiens au courant|\bje reviens vers|\bphotos? (?:en plus|supplémentaires?)|\b(?:envoyer|envoie|envoierai|enverrai) (?:une|des|d'autres) photos?/i.test(r)) return 'la réponse promettait quelque chose pour plus tard';
  const nums = t => (String(t || '').match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.').replace(/\.0+$/, ''));
  // v8.1 : conseil de taille (acheteur = ses messages) : sa taille et son poids peuvent être repris ; jamais de promesse que ça ira
  if (acheteur && /\bc'est s[uû]r\b|\bgaranti|\bà coup s[uû]r|\bsans (?:aucun )?doute|\bparfaitement\b|\bc'est certain|\bpile (?:poil|votre taille)/i.test(r)) return 'la réponse promettait que la taille irait';
  const connus = new Set([...nums(infos), ...nums(acheteur)]);
  const inconnus = nums(r).filter(n => !connus.has(n));
  if (inconnus.length) return `chiffre absent de l'annonce (${[...new Set(inconnus)].slice(0, 3).join(', ')})`;
  // v8.7.2 : sans aucun chiffre, la réponse doit au moins donner la taille de l'annonce (XL, M…) : « je n'ai pas cette mesure précise, mais c'est un XL »
  const lettres = t => new Set(String(t || '').toUpperCase().match(/(?<![A-Z0-9])(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL)(?![A-Z0-9])/g) || []);
  if (type === 'mesures' && !nums(r).length) { const ti = lettres((String(infos).match(/Taille[^\n]*/g) || []).join(' ')); if (![...lettres(r)].some(x => ti.has(x))) return 'aucune mesure dans la réponse'; }
  // v8.3.2 : chiffre pris dans les mesures estimées (et pas dans l'annonce elle-même) : dit comme une estimation, jamais pour une mesure exacte
  const reels = new Set([...nums(infosReelles ?? infos), ...nums(acheteur)]);
  const estimes = nums(r).filter(n => (estimees || []).map(String).includes(n) && !reels.has(n));
  if (estimes.length) {
    // v8.7.2 : mesure exacte demandée : même réponse (« comptez environ »), décision du propriétaire du 29/12 ; « exacte » n'arrête plus rien
    // v8.7.2 : l'IA répond dans la langue de l'acheteur : « cerca de », « aproximadamente », « circa », « about »… comptent aussi
    if (!/\benviron\b|\bà peu près\b|\bapproximativement\b|\bcerca de\b|\baproximadamente\b|\bmais ou menos\b|\bpor volta de\b|\balrededor de\b|\bmás o menos\b|\bcirca\b|\bpiù o meno\b|\babout\b|\baround\b|\bapprox(?:imately)?\b|\broughly\b|\betwa\b|\bungefähr\b|\bongeveer\b/i.test(r)) return 'estimation pas dite comme telle';
    if (/\bj'ai mesur|(?<!\bpas )(?<!\bnon )\bmesur[ée]e?s? (?:à plat|par moi|par mes soins|moi-m[eê]me)|\bexactement\b|\bpile\b|\bpr[ée]cis[ée]ment\b|\bau (?:cm|centim[eè]tre) pr[eè]s/i.test(r)) return 'estimation présentée comme une vraie mesure';
  }
  return '';
}

// ---------- Republication : nouvelle formulation, mêmes faits ----------
const REFORM_SCHEMA = { type: 'object', properties: { titre: { type: 'string' }, description: { type: 'string' } }, required: ['titre', 'description'], additionalProperties: false };
export async function reformuler(settings, f) {
  const system = `Tu réécris une annonce Vinted pour la republier (France). Style maison :\n${settings.style}`;
  const text = `Annonce actuelle :\nTitre : ${f.titre}\nDescription :\n${f.description}\n\nInfos : marque ${f.marque || '?'}, taille ${f.taille || '?'} ${f.taille_fr || ''}, état ${f.etat || '?'}, mesures ${f.mesures || '?'}, défauts ${f.defauts || 'aucun'}.
Réécris le titre (≤ 100 caractères, mots-clés recherchés en premier) et la description avec une formulation différente pour que l'annonce paraisse nouvelle.
INTERDIT de changer un fait : même marque, taille, état, mesures, matière, défauts (toujours mentionnés), mêmes mentions (dont « Photo portée à titre indicatif » si présente). N'ajoute aucune info inventée.`;
  return call(settings, { system, content: [{ type: 'text', text }], schema: REFORM_SCHEMA, maxTokens: 4000, timeoutMs: 60000 });
}


// ================= v7.0 =================
// « Ranger les photos » : face, dos, étiquettes, détails
const RANGER_SCHEMA = { type: 'object', properties: { ordre: { type: 'array', items: { type: 'integer' } }, roles: { type: 'array', items: { type: 'string' } } }, required: ['ordre', 'roles'], additionalProperties: false };
export async function rangerPhotos(settings, blobs, onWait) {
  const content = [];
  const imgs = await Promise.all(blobs.map(b => imageBlock(b, 384)));
  imgs.forEach((im, i) => { content.push({ type: 'text', text: `Photo ${i + 1}` }); content.push(im); });
  content.push({ type: 'text', text: `Ces ${blobs.length} photos montrent UN même vêtement à vendre sur Vinted. Range-les dans l'ordre idéal d'une annonce :
1. vue de face entière (la plus belle), 2. vue de dos entière, 3. étiquette de marque, 4. étiquette de taille / composition, 5. détails (logo, boutons, matière), 6. défauts, 7. mesures au mètre ruban, puis le reste.
Les photos portées ou retouchées vont juste après la photo dont elles viennent (même vue).
${VUES_REGLE}
"ordre" = les numéros des photos (1 à ${blobs.length}) dans le nouvel ordre, chacun une seule fois. "roles" = le rôle de chaque photo dans ce nouvel ordre (face, dos, étiquette marque, étiquette taille, détail, défaut, mesures, autre).` });
  const { data } = await call(settings, { system: 'Tu ranges les photos d\'une annonce Vinted. Réponds uniquement avec le JSON demandé.', content, schema: RANGER_SCHEMA, maxTokens: 2000, onWait, fast: true, timeoutMs: 60000 });
  const vus = new Set(); const ordre = (data.ordre || []).map(n => n - 1).filter(n => n >= 0 && n < blobs.length && !vus.has(n) && vus.add(n));
  for (let i = 0; i < blobs.length; i++) if (!vus.has(i)) ordre.push(i);
  // v7.4.1 : le rôle de chaque photo (dans l'ordre d'arrivée), pour le repère Face / Dos
  const rolesPhoto = blobs.map(() => '');
  (data.ordre || []).forEach((n, k) => { const i = Number(n) - 1; if (i >= 0 && i < blobs.length && !rolesPhoto[i]) rolesPhoto[i] = String((data.roles || [])[k] || ''); });
  return { ordre, roles: data.roles || [], rolesPhoto };
}

// « Apprendre de mon compte » : le style et les prix du vendeur, lus sur ses annonces Vinted
const STYLE_SCHEMA = { type: 'object', properties: {
  style: str, exemples: { type: 'array', items: { type: 'integer' } },
  prix: { type: 'array', items: { type: 'object', properties: { cle: str, prix: { type: 'number' } }, required: ['cle', 'prix'], additionalProperties: false } },
  template_titre: { type: 'array', items: str }, template_description: str,
}, required: ['style', 'exemples', 'prix', 'template_titre', 'template_description'], additionalProperties: false };
export async function apprendreStyle(settings, annonces, onWait) {
  const liste = annonces.slice(0, 40).map((a, i) => `#${i + 1} · ${a.prix ? a.prix + ' € · ' : ''}${a.marque ? a.marque + ' · ' : ''}${a.categorie ? a.categorie + ' · ' : ''}${a.taille ? 'taille ' + a.taille : ''}\nTitre : ${a.titre}${a.description ? '\nDescription : ' + String(a.description).slice(0, 700) : ''}`).join('\n\n');
  return call(settings, {
    system: 'Tu analyses les annonces Vinted d\'un vendeur pour écrire les prochaines exactement comme lui. Réponds uniquement avec le JSON demandé.',
    content: [{ type: 'text', text: `Annonces du vendeur :\n\n${liste}\n\nÀ faire :
- "style" : la fiche style du vendeur en 6 à 12 lignes courtes, concrètes et réutilisables : construction des titres (ordre des mots, taille, séparateurs), structure des descriptions (1re ligne, emojis, lignes fixes de fin, hashtags), ton, longueur. Cite 1 exemple de titre réel.
- "exemples" : les numéros des 3 annonces les plus représentatives.
- "prix" : ses prix habituels regroupés par type d'article et marque quand c'est utile (ex. « Jean Levi's » ≈ 25), médiane arrondie à l'euro, 3 à 20 lignes.
- "template_titre" : l'ordre des éléments de ses titres, avec ces jetons uniquement : ${TOKENS_TITRE_IA.join(', ')}.
- "template_description" : le modèle de ses descriptions, ligne par ligne, avec ses lignes fixes telles quelles et ces jetons entre crochets à la place des infos de l'article : [TAILLE_TEXTE], [TEXTE], [ETAT], [DEFAUTS], [MESURES], [HASHTAGS]. Exemple : « Taille : [TAILLE_TEXTE]\n[TEXTE]\nÉtat : [ETAT]\n🚀 Envoi rapide\n[HASHTAGS] ».` }],
    schema: STYLE_SCHEMA, maxTokens: 8000, onWait, fast: 'low', timeoutMs: 120000,
  });
}
const TOKENS_TITRE_IA = ['TYPE', 'MARQUE', 'MODELE', 'COUPE', 'DETAIL', 'MOTS', 'MATIERE', 'COULEUR', 'GENRE', 'TAILLE', 'MADE_IN'];
// « Créer un template » → « Partir d'une annonce » : une annonce collée → un template avec jetons
const TPL_SCHEMA = { type: 'object', properties: { titre: { type: 'array', items: str }, description: str }, required: ['titre', 'description'], additionalProperties: false };
export async function templateDepuisAnnonce(settings, annonce, onWait) {
  return call(settings, {
    system: 'Tu transformes une annonce Vinted en modèle réutilisable. Réponds uniquement avec le JSON demandé.',
    content: [{ type: 'text', text: `Annonce modèle :\n${annonce}\n\nÉcris le template qui permet d'écrire d'autres annonces exactement sur ce modèle :
- "titre" : l'ordre des éléments du titre, avec ces jetons uniquement : ${TOKENS_TITRE_IA.join(', ')}.
- "description" : la description ligne par ligne ; garde telles quelles les lignes fixes (envoi, négociation, emojis…) et remplace ce qui dépend de l'article par ces jetons entre crochets : [TAILLE_TEXTE], [TEXTE] (le corps propre à l'article), [ETAT], [DEFAUTS], [MESURES], [COULEUR], [MATIERE], [MARQUE], [HASHTAGS].` }],
    schema: TPL_SCHEMA, maxTokens: 3000, onWait, fast: 'low', timeoutMs: 60000,
  });
}
