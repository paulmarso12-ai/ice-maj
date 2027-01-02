export const DEFAULTS = {
  theme: 'sombre', // v7.2 : thème sombre « glacé » par défaut, clair en option
  provider: 'gemini',
  iaMode: 'auto', // v7.3 : 'auto' = IA incluse dans ICE (serveur), 'cle' = clé Gemini perso
  serveurUrl: '', // v7.3 : adresse du serveur d'ICE si elle change (vide = celle d'ICE)
  geminiKey: '',
  geminiModel: 'gemini-flash-latest',
  geminiFallbacks: [],
  imageModel: '',
  retoucheAvertie: false,
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'medium',
  lotNom: 'Mon lot',
  lotCout: 0,
  lotNbArticles: 0,
  objectif: 0,
  multiplicateur: 2,
  maxParJour: 10,
  delaiMin: 3,
  delaiMax: 8,
  modeTest: true,
  style: `Titre : Type + Marque + Modèle + Genre + Couleur/délavage + Taille W/L + taille FR + détail fort.
Ex. « Jean Levi's 550 Homme coupe relaxed noir délavé W36 L32 (46) patch en cuir ». Séparateurs « – » ok. SKU possible en fin.
Description : 1re ligne = taille (« W36 L32, soit 46 FR »), puis 4 à 6 lignes courtes avec emoji : style, modèle/coupe + matière, détails, état (défauts honnêtes), mesures à plat, « 🤝 Prix négociable raisonnablement », « 🚀 Envoi rapide et emballage soigné », 1-2 hashtags.
Pulls : valoriser matière noble (laine, mohair, cachemire, alpaga), épaisseur, broderies, made in Norway/Iceland/Scotland/UK, handknit. Marque « Vintage Dressing » si pas de marque connue.
Prix observés : jeans Levi's 15-30 € (médian ~25), sweats de marque 15-22 €, Lacoste/TNF 20-24 €, pièces rares 85-95 €. Ne pas brader les meilleures pièces.`,
  exemples: '',
  habitudes: `Envoi sous 24 à 48 h après la vente (jours de dépôt : à compléter).
Vêtements lavés et vérifiés avant envoi, emballage soigné.
Mesures à plat sur demande (je mesure et je réponds).
Photos portées = à titre indicatif ; je peux envoyer des photos supplémentaires de l'article.
Réduction possible si achat de plusieurs articles (lot).`,
  repostJours: 14,
  repostBaisse: 10,
  repostIA: true,
  repostAuto: true,
  repostDefroisse: true,
  autoChaine: true,
  autoGemini: true,
  autoGeminiMode: 'portee',
  porteeRemplace: true,
  imageQualite: 'standard', // v7.4.1 : photos IA du serveur : 'standard' (modèle Lite) ou 'haute' (modèle Flash, environ 2 fois plus cher)
  geminiMaxJour: 30,
  favRattrapageH: 72,
  repostMaxJour: 5,
  envoiAuto: true,
  autoFavoris: true,
  autoPostVente: false, // remerciement après la vente
  autoAvis: false, // v7.7 : demande d'avis, seulement quand la commande s'est bien terminée
  autoReponses: false, // v7.7 : seulement les questions simples (mesures, taille, matière, envoi) ; le reste pour l'utilisateur
  autoReponsesSujets: ['mesures', 'question', 'etat', 'disponible', 'envoi'], // v8 : sujets auxquels ICE répond seul (enlever un sujet = il reste pour toi)
  autoAccepter: false,
  // ---- v8 : négociation des offres reçues, par paliers. Éteinte par défaut. Minimum = le barème (s'il est allumé),
  // sinon le prix plancher de la fiche ICE, sinon la baisse maximale par tranche de prix (negoBaisses). ----
  negoAuto: false,
  negoRythme: 3, // 3 = deux contre-offres (50 %, puis 80 % de la baisse permise) puis le dernier prix ; 2 = une contre-offre puis le dernier prix ; 1 = le dernier prix tout de suite
  negoSouplesse: 0, // « rester flexible » : accepter jusqu'à X € sous le minimum (0 à 5 ; 0 = le minimum à l'euro près)
  negoSans: [], // n° d'annonces Vinted sans négociation (en plus de la case « pas de négociation » d'une fiche ICE : negoOff)
  negoBaisses: [{ jusqua: 10, euros: 2 }, { jusqua: 20, euros: 4 }, { jusqua: 40, euros: 7 }, { jusqua: 80, euros: 12 }, { jusqua: 0, pct: 15 }],
  negoTexteContre: `Merci pour votre offre ! Je peux vous le faire à {prix} € 🙂`,
  negoTexteDernier: `Je peux descendre jusqu'à {prix} €, c'est mon dernier prix 🙂`,
  negoTexteRefus: `Désolé, je ne peux pas descendre en dessous de {prix} €. Il reste disponible à ce prix si ça vous tente 🙂`,
  // v8 : offre sur un lot (plusieurs articles) : prix du lot = somme des articles (ou le prix réduit du lot sur Vinted), minimum = somme des minimums
  negoTexteContreLot: 'Merci pour votre offre ! Je peux vous faire le lot à {prix} € 🙂',
  negoTexteDernierLot: "Pour le lot, je peux descendre jusqu'à {prix} €, c'est mon dernier prix 🙂",
  negoTexteRefusLot: 'Désolé, je ne peux pas faire le lot en dessous de {prix} €. Il reste disponible à ce prix si ça vous tente 🙂',
  // v8.8 : questions de prix écrites sans montant : « dernier prix ? » (ton minimum, puis une offre Vinted à ce prix) et demande de lot (invitation).
  // Allumées avec la négociation automatique ; reponsesPrix les allume sans elle.
  reponsesPrix: false,
  negoTexteDeja: 'Le prix affiché est déjà mon dernier prix 🙂',
  negoTexteDejaLot: 'Pour le lot, le prix affiché est déjà mon dernier prix 🙂',
  negoTexteLotInvitation: 'Oui, avec plaisir 🙂 Faites un lot depuis mon profil avec les articles qui vous plaisent, et proposez-moi votre prix !',
  // v8.8 : information absente de l'annonce : un petit mot d'attente part (une fois par conversation), la question reste pour toi
  reponseAttente: false,
  reponseAttenteTexte: 'Bonne question ! Je vérifie et je vous réponds 🙂',
  // ---- v8 : relance quand une offre d'ICE (favori ou contre-offre) reste sans réponse. Éteinte par défaut. ----
  // ---- v8.9.6 : « Demander plus de temps » (À envoyer) : 3 ou 5 jours ouvrés de plus, si l'acheteur accepte. ----
  // prolongerAuto : la veille de la date limite, ICE fait la demande tout seul (une fois par vente). Éteinte par défaut.
  prixMarche: true, // v8.9.7 : prix conseillé d'après les annonces semblables de Vinted (lecture seule), tes prix habituels passent avant
  prixVendus: true, // v8.9.8 : tient compte des prix vraiment vendus que Vinted montre sur la page de l'annonce (lecture seule)
  prolongerAuto: false,
  prolongerJours: 3,
  prolongerMessage: 'Bonjour, j\'ai besoin d\'un peu plus de temps pour envoyer votre colis. Merci beaucoup pour votre patience !',
  relanceAuto: false,
  relanceHeures: 24,
  relanceTexte: `Hello {pseudo} 🙂 Je peux toujours vous le faire à {prix} € si ça vous tente !`,
  // ---- v8 : l'article ne convient pas à l'acheteur (taille, couleur) : ICE propose le bon article de ton dressing, sinon une
  // invitation à voir le dressing, une seule fois par conversation, jamais sur le prix. Avec les réponses automatiques. Éteint par défaut. ----
  convientPasAuto: false,
  convientPasTexteArticle: `Celui-ci ne vous va pas ? J'ai aussi « {titre} » qui pourrait vous plaire : {lien} 🙂`,
  convientPasTexteDressing: `Dommage ! N'hésitez pas à jeter un œil à mon dressing, j'ai d'autres pièces qui pourraient vous plaire 🙂`,
  // ---- v8 : baisse de prix dans le temps : une annonce en ligne qui ne se vend pas baisse tous les baisseJours jours (depuis sa mise
  // en ligne ou sa dernière baisse), jamais sous son plancher : prix plancher de la fiche, minimum « longtemps » du barème, et jamais plus
  // de baisseMaxTotal % sous son premier prix. Vinted prévient lui-même les personnes qui l'ont en favori. Éteint par défaut. ----
  baisseAuto: false,
  baisseJours: 7,
  baisseMode: 'pct', // 'pct' : baisseValeur % (au moins 1 €), arrondi à l'euro ; 'eur' : baisseValeur €
  baisseValeur: 5,
  baisseMaxTotal: 30,
  baisseMaxJour: 10,
  repostApresBaisse: 0, // v8 : republier N jours après une baisse restée sans vente, au même prix (0 = non ; avec la republication automatique)
  // ---- v8 : photo portée envoyée dans la conversation quand l'acheteur en demande une (avec les réponses automatiques).
  // ICE reprend la photo portée de l'annonce, sinon il en crée une (photos IA) à partir de la photo de face. Éteint par défaut. ----
  photoPorteeConv: false,
  // v8.3.2 : mesure absente de l'annonce : réponse avec une estimation tirée de la taille, dite comme telle (« environ », « d'après
  // la taille indiquée, pas mesuré à plat »). Envoie des messages qu'ICE n'envoyait pas : éteint au départ (allumé pour le propriétaire).
  mesuresEstimees: false,
  photoPorteeConvTexte: `Voici un aperçu de l'article porté (photo retouchée) 🙂`,
  // v8.1 : « il fait quelle taille et quel poids sur la photo ? » (photo portée créée par ordinateur) : avec les mesures, sinon la taille
  photoPersonneTexte: `La photo portée est un aperçu créé par ordinateur, donc je préfère vous donner les vraies mesures : {mesures}. Dites-moi votre taille et votre poids, je vous dis si ça devrait vous aller 🙂`,
  photoPersonneTexteTaille: `La photo portée est un aperçu créé par ordinateur, donc je préfère vous donner la vraie taille de l'article : {taille}. Dites-moi votre taille et votre poids, je vous dis si ça devrait vous aller 🙂`,
  // v8.7.2 : photo portée dont ICE ne sait pas qu'elle a été créée par ordinateur : jamais « créée par ordinateur »
  // v8.7.2 : mesure demandée qu'ICE n'a pas (ni dans l'annonce, ni d'après la taille) : il répond quand même avec ce qu'il sait
  mesureAbsenteTexte: `Je n'ai pas cette mesure précise, mais c'est un {taille} 🙂`,
  mesureAbsenteTexteMesures: `Je n'ai pas cette mesure précise, mais voici les mesures de l'article : {mesures} 🙂`,
  photoPersonneTexteInconnue: `Je n'ai pas les mensurations de la personne de la photo, mais voici les mesures de l'article : {mesures}. Dites-moi votre taille et votre poids, je vous dis si ça devrait vous aller 🙂`,
  photoPersonneTexteInconnueTaille: `Je n'ai pas les mensurations de la personne de la photo, mais voici la taille de l'article : {taille}. Dites-moi votre taille et votre poids, je vous dis si ça devrait vous aller 🙂`,
  // ---- v8 (demande des utilisateurs) : notifications au choix. Une même conversation ne notifie qu'une fois toutes les 6 h. ----
  notifPourToi: true, // « à toi de répondre » : questions laissées, offres à accepter, envois ratés, messages prêts à envoyer
  notifOffres: true, // offre acceptée, article du dressing proposé
  notifVentes: true, // articles vendus cochés dans le suivi
  // v8 (demande des utilisateurs) : réponses automatiques corrigées par le vendeur depuis la conversation Vinted (bouton « corriger »),
  // données à l'IA pour qu'elle ne refasse pas la même erreur : [{ question, mauvaise, bonne, type, ts }], 20 au plus, la plus récente d'abord
  reponsesCorrigees: [],
  // ---- v8 : jours où les colis partent (0 = dimanche, 1 = lundi … 6 = samedi). Vide : ICE n'en parle pas. ----
  joursEnvoi: [],
  msgDelaiMin: 1,
  msgDelaiMax: 3,
  msgMaxJour: 40,
  autoDebut: 7,
  autoFin: 24,
  compte: '',
  modeles: [],
  sauvegardeAuto: true,
  favActif: true,
  postVenteActif: true,
  // v7.7 : textes plus courts (comme le message favori), avec le pseudo de l'acheteur
  msgVente: `Hello {pseudo}, merci beaucoup pour votre achat 🙏 Je prépare votre colis avec soin, il part sous 24 à 48 h. Belle journée !`,
  msgAvis: `Hello {pseudo}, merci pour la commande ! J'espère que l'article vous plaît 😊 Si tout est ok, un petit avis sur mon profil m'aiderait beaucoup. Belle journée !`,
  // ---- v7.0 ----
  lots: [], lotCourant: '', templates: [], appris: { prixFin: null, textes: [] }, prixAppris: [], styleAppris: null,
  pubEspacement: 3, imageOptions: { ameliorer: { fond: 'interieur' }, portee: { decor: 'simple' } }, imageDemander: true,
  sauvegardeVintedAuto: true, dressEspacement: 40, dressDock: { ouvert: true, ameliore: false },
  stockAuto: { actif: true, delaiMin: 2, delaiMax: 6, baisse: 0, ia: false, brouillon: false },
  favRemise: 9,
  favMessage: `Hello {pseudo}, merci pour le favori ! Je peux vous le faire à {remise}€ au lieu de {prix}€ si ça vous tente 🙂`, // v7.7 : plus court, l'offre Vinted suit
  // ---- v7.1 (comme un autre outil) ----
  favOffre: true, // vraie offre Vinted au prix remisé, envoyée juste après le message : l'acheteur l'accepte en un clic
  favUnite: 'pct', // remise en % ('pct') ou en euros ('eur')
  favArrondi: 'euro', // 'euro' (à l'euro) ou 'fin' (10 c sous 15 €, 50 c jusqu'à 25 €, 1 € au-dessus)
  favLot: true, // plusieurs favoris du même acheteur : un seul message « lot »
  favLotAttente: 3, // minutes d'attente pour regrouper les favoris d'un même acheteur
  favRemiseLot: 15,
  favMessageLot: `Hello {pseudo}, merci pour vos {n} favoris ! Si vous prenez les {n}, je vous fais le tout à {remiseLot}€ au lieu de {prixLot}€ : faites un lot depuis mon profil et proposez-moi ce prix 🙂`,
  // ---- v7.7 : offre directe selon le type d'article (barème). Coupé par défaut : chacun choisit le sien. ----
  favBareme: false,
  barBaisse: 5, // € de moins sur le prix affiché
  barBaisseLong: 2, // € de moins en plus si l'article est en ligne depuis longtemps
  barJours: 14, // « depuis longtemps » = en ligne depuis au moins N jours, ou déjà republié par ICE
  barVelours: 10, barVeloursLong: 8, // pantalons en velours : jamais sous ce prix (0 = pas de minimum)
  barJean: 20, barJeanLong: 18, // jeans
  barAutres: '', // règles en plus, une par ligne : « mot du titre : minimum / minimum si longtemps »
  barPct: '', // v8.9.10 : baisse en % par catégorie, une par ligne : « pull : 10 », « doudoune, gilet : 15 / 20 » (si longtemps), « jean levi's : 12 »
  garderEveille: true, // choix de Paul (26/12) : le Mac branché ne s'endort pas, pour qu'ICE travaille la nuit
  bulle: { cote: 'gauche' },
};
// v7.1 : ancien message favori par défaut (sans {pseudo}) : remplacé par le nouveau s'il n'a jamais été modifié
export const ANCIEN_FAV_MESSAGE = `Bonjour 👋
Merci d'avoir mis mon annonce en favoris ! Pour vous remercier, je vous propose une petite remise : {remise}€ au lieu de {prix}€, valable jusqu'à ce soir : )`;
// v7.7 : anciens textes par défaut, remplacés par les nouveaux s'ils n'ont jamais été modifiés
export const ANCIENS_TEXTES = {
  favMessage: `Bonjour {pseudo} 👋
Merci d'avoir mis mon annonce en favoris ! Pour vous remercier, je vous propose une petite remise : {remise}€ au lieu de {prix}€, valable jusqu'à ce soir : )`,
  favMessageLot: `Bonjour {pseudo} 👋
Merci pour vos {n} favoris ! Je vous fais une petite remise sur celui-ci : {remise}€ au lieu de {prix}€. Et si vous prenez les {n}, je vous laisse le lot à {remiseLot}€ au lieu de {prixLot}€ (faites un lot depuis mon profil et proposez-moi ce prix) : )`,
  msgVente: `Bonjour, merci beaucoup pour votre achat 🙏
Je prépare votre colis avec soin, il part sous 24 à 48 h. Je vous tiens au courant !`,
  msgAvis: `Merci pour la transaction, j'espère que l'article vous plaît 😊
Si tout est ok, un petit avis sur mon profil m'aiderait beaucoup. Belle journée !`,
};
// v7.7 : les réglages du propriétaire du serveur (27/12/2026), appliqués une seule fois à ses propres installations d'ICE
export const PRESET_PROPRIO = {
  favActif: true, autoFavoris: true, favOffre: true, favBareme: true,
  barBaisse: 5, barBaisseLong: 2, barJours: 14, barVelours: 10, barVeloursLong: 8, barJean: 20, barJeanLong: 18,
  autoPostVente: true, autoAvis: true, autoReponses: true, autoAccepter: false, postVenteActif: true,
};
export async function getSettings() {
  const s = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...(s.settings || {}) };
}
export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}
