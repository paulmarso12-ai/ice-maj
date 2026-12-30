// ICE v7.0 – onglet « Guide » de l'accueil et bouton d'aide « ? » (présent sur tous les écrans)
import { modal, esc } from './ui.js';

const ETAPES = [
  ['📸', 'Ajoute tes photos', 'Crée un lot, puis glisse ton dossier de photos ou clique « Mon téléphone ». Les photos HEIC de l\'iPhone passent. Environ 4 photos par article : face, dos, étiquettes, détails.'],
  ['❓', 'Réponds à une question', 'C\'est pour qui ? Le reste est facultatif.'],
  ['🧠', 'ICE trie et écrit', 'Il regroupe les photos par article, lit les étiquettes et écrit titre, description, prix, taille, état, couleurs, mesures et taille du colis, avec tes modèles.'],
  ['✂️', 'Vérifie', 'ICE ne te demande que ce dont il n\'est pas sûr (taille, marque, modèle…). Touche 1, 2, 3 ou Entrée : quelques secondes par annonce.'],
  ['🚀', 'Publie', 'En ligne ou en brouillon, et le rythme. ICE publie une annonce à la fois, avec un délai humain. Tu peux fermer l\'onglet ICE, mais laisse Chrome ouvert.'],
  ['♻️', 'Ensuite, ICE s\'occupe du reste', 'Message aux favoris, republication des annonces qui dorment, sauvegarde de ton dressing, stock auto. Sur ton dressing Vinted, la barre ICE à gauche fait le reste en masse, et la bulle ICE en bas à gauche montre si tout tourne.'],
];
const RACCOURCIS = [['1 à 9', 'choisir une réponse'], ['↑ ↓ puis Entrée', 'choisir au clavier'], ['Espace', 'tout est bon, annonce suivante'], ['← →', 'photo précédente ou suivante'], ['E', 'modifier le reste de l\'annonce'], ['Échap', 'fermer']];
export const FAQ = [
  ['Mes photos sont sur mon téléphone', 'Dans un nouveau lot, clique « Mon téléphone » et vise le QR code avec l\'appareil photo du téléphone. Une seule fois : mets la page sur l\'écran d\'accueil (iPhone : ••• › Partager › « Sur l\'écran d\'accueil »). Ensuite, ouvre ICE sur le téléphone et choisis tes photos : elles arrivent dans ton lot, et ICE les range et rédige les annonces. Ordinateur éteint ? Elles attendent jusqu\'à 7 jours.'],
  ['Publier depuis mon téléphone', 'Sur la page ICE du téléphone, « À publier » montre les annonces prêtes. Touche une annonce pour la relire et changer son prix, puis « Publier » : ton ordinateur les met en ligne avec les délais habituels (Réglages › Publication). Il doit être allumé, Chrome ouvert ; sinon elles partent dès que Chrome s\'ouvre. Une annonce n\'est jamais publiée deux fois.'],
  ['Dropbox ou Google Drive', 'Installe l\'application Dropbox ou Google Drive pour ordinateur : le dossier apparaît dans le Finder (ou l\'Explorateur), et tu le glisses dans ICE comme n\'importe quel dossier.'],
  ['L\'intelligence artificielle', 'Elle est incluse dans ICE : rien à coller, rien à payer. Une limite par jour évite les abus, elle repart toute seule à minuit (Réglages › Intelligence artificielle › « Vérifier » montre où tu en es). Tu as ta propre clé Gemini ? Même endroit, « Utiliser ma propre clé ».'],
  ['ICE retient mes corrections ?', 'Si tu changes un prix (26,90 au lieu de 27) ou ajoutes une phrase à une description, ICE te propose de le faire partout. Tout est dans Réglages › « Tes habitudes », et se retire en un clic.'],
  ['La retouche photo', '« Améliorer » change le fond et la lumière, « Portée » le montre porté par une vraie personne, chez soi, visage hors champ. C\'est l\'IA d\'ICE qui les fait, en quelques secondes et sans ouvrir d\'onglet (quelques photos par jour et par mois ; ce qu\'il reste aujourd\'hui est affiché à côté des boutons). Une fois la limite atteinte, ICE propose le site Gemini gratuit (ton compte Google, ouvert en arrière-plan). La couleur, la forme et les défauts ne changent jamais, et l\'originale est gardée (↩️).'],
  ['Plusieurs comptes Vinted', 'Le plus sûr : un profil Chrome par compte, avec ICE dans chacun. ICE voit quel compte est connecté et range ses messages par compte.'],
  ['Les mises à jour', 'Quand une version sort, un petit bouton « Passer à la … » apparaît en haut à gauche d\'ICE, à côté du numéro de version. Un clic : ICE l\'installe, redémarre, se rouvre tout seul et te dit si c\'est bon. La 1re fois, Chrome te demande le dossier « ice-vinted » : choisis-le et accepte. Tes lots, photos et annonces sont gardés. Ne supprime jamais l\'extension : ça efface tes annonces.'],
  ['Mon récap', 'Ton compte, en haut à droite › Récap : le temps qu\'ICE t\'a fait gagner, tes ventes, ce qu\'ICE a fait pour toi jour par jour et tes lots en route vers ×2. Le temps est une estimation (environ 6 min par annonce rédigée, 4 par mise en ligne, 5 par photo IA ou republication, 1 par message). Une vente n\'est comptée « après un message d\'ICE » que si c\'est le même acheteur et le même article.'],
  ['ICE marche-t-il ordinateur éteint ?', 'Non : une extension ne tourne que quand Chrome est ouvert. Coche « Empêcher l\'ordinateur de dormir quand il est branché » (Réglages, ou la bulle ICE) : Mac ou PC branché, couvercle ouvert et Chrome ouvert, ICE travaille toute la nuit. Ce qui était prévu part dès que Chrome se rouvre, rien n\'est perdu.'],
  ['La bulle ICE sur Vinted', 'Le rond ICE en bas à gauche : vert, tout tourne ; orange, quelque chose est en pause (envoi coupé, hors des heures, ordinateur sur batterie) ; rouge, il manque quelque chose (connexion Vinted, clé Gemini). Clique dessus pour tout régler sans ouvrir ICE. « ⇄ » la passe à droite.'],
  ['La vraie offre Vinted aux favoris', 'En plus du message, ICE envoie une vraie offre Vinted : l\'acheteur l\'accepte en un clic. Avec « Offre selon le type d\'article », c\'est ton barème : par exemple 5 € de moins, un jean jamais sous 20 €, un pantalon en velours jamais sous 10 €, et un peu moins quand l\'article est là depuis longtemps. Jamais sous la moitié du prix, et jamais si une offre est déjà dans la conversation. Réglages › Message aux favoris.'],
  ['Un acheteur met plusieurs favoris', 'ICE attend quelques minutes et lui envoie un seul message « lot » : la remise sur l\'article, plus un prix pour le tout (jamais sous la somme de tes planchers). L\'acheteur fait le lot depuis ton profil.'],
  ['Imprimer tous mes bordereaux', 'Menu › « À envoyer » : « Tout télécharger » met tous les bordereaux dans un seul PDF, « Télécharger » prend celui d\'une seule vente. Tu peux choisir le dossier de ton ordinateur où ils se rangent. Le PDF de tous les bordereaux commence par une page pour préparer les colis (photo, titre, SKU, acheteur). Imprime à 100 %, sans « ajuster à la page ».'],
  ['J\'utilise aussi un autre outil qui écrit aux favoris', 'Garde un seul outil pour le message aux favoris, sinon l\'acheteur en reçoit deux : coupe-le dans l\'autre outil ou dans ICE. ICE n\'écrit jamais un 2e message : si l\'autre outil a déjà dit merci pour le favori, ICE ajoute seulement la vraie offre. La barre et la bulle ICE sont à gauche pour laisser la place aux boutons des autres outils.'],
  ['Ce qu\'ICE ne fait jamais', 'Entrer un mot de passe, vendre sous tes minimums, inventer une mesure, ou parler de prix à ta place. Merci après la vente, demande d\'avis et réponses aux questions simples (mesures, taille, matière, envoi) seulement si tu les allumes : Messages › Merci et questions.'],
  ['ICE répond à mes acheteurs ?', 'Seulement si tu l\'allumes, et seulement aux questions simples dont la réponse est écrite dans l\'annonce : mesures, taille, matière, état, disponibilité, envoi. Une mesure qui n\'est pas dans l\'annonce, une question de prix, un souci de commande ou une question inhabituelle : ICE n\'envoie rien, la conversation reste non lue et tu reçois une notification « à toi de répondre ».'],
];

export function initAide() {
  if (document.querySelector('#aide7')) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'aide7'; b.title = 'Aide : guide pas à pas et questions fréquentes'; b.innerHTML = '<span>?</span> Aide';
  b.onclick = ouvrirAide; document.body.appendChild(b);
}
function ouvrirAide() {
  const v = modal({ titre: 'Comment ça marche', classe: 'aide', corps: `<div class="guide">${etapesHtml()}</div><h3>Raccourcis de « Vérifier »</h3>${raccourcisHtml()}<p class="muted">Tout le guide et les questions fréquentes : Mes lots › Guide.</p>`, pied: '<button type="button" class="btn" data-g>Ouvrir le guide</button><button type="button" class="btn primary" data-x>OK</button>' });
  v.$('[data-x]').onclick = () => v.fermer();
  v.$('[data-g]').onclick = () => { v.fermer(); document.querySelector('nav button[data-tab="annonces"]')?.click(); setTimeout(() => document.querySelector('#htabs button[data-h="guide"]')?.click(), 50); };
}
const etapesHtml = () => ETAPES.map(([ic, t, d], k) => `<div class="g-et"><div class="g-n">${k + 1}</div><div class="g-ic">${ic}</div><div><b>${esc(t)}</b><p>${esc(d)}</p></div></div>`).join('');
const raccourcisHtml = () => `<div class="g-kbd">${RACCOURCIS.map(([k, d]) => `<span><kbd>${esc(k)}</kbd> ${esc(d)}</span>`).join('')}</div>`;

export function rendreGuide(c) {
  c.innerHTML = `<div class="guide"><h2>Comment ça marche</h2><p class="muted">De tes photos à tes annonces en ligne, étape par étape.</p>${etapesHtml()}
    <h3>Raccourcis de « Vérifier »</h3>${raccourcisHtml()}
    <h3>Questions fréquentes</h3>${FAQ.map(([q, r]) => `<details class="g-faq"><summary>${esc(q)}</summary><p>${esc(r)}</p></details>`).join('')}</div>`;
}
