Tu m'aides à utiliser l'API d'ICE, un outil pour vendre sur Vinted. Voici toute sa documentation.
Règles : n'invente aucune adresse ni aucun champ qui n'est pas écrit ici. Dans le code, écris TA_CLE ou TA_CLE_POUR_AGIR à la place de mes clés et dis-moi où la mettre. Ne me demande jamais de coller ma clé dans cette conversation.
Commence par me demander ce que je veux faire.

---

# L'API d'ICE

Lis tes annonces, ton stock, tes ventes et tes bénéfices depuis un autre outil. Avec une deuxième clé, ton outil ou ton IA peut aussi répondre, changer un prix, créer et publier une annonce.

## Ta clé de lecture

- Ouvre ICE sur l'ordinateur où l'extension est installée.
- Va dans Réglages, puis API.
- Clique « Créer ma clé », puis « Copier ».

Garde-la pour toi : qui a ta clé voit tes chiffres. Si elle a fuité, supprime-la au même endroit et crées-en une autre. Il y a une clé par profil Chrome, donc une par compte Vinted. Cette clé peut seulement lire.

## Dans Google Sheets

Le plus simple : dans Réglages, API, clique « Copier la formule » et colle-la dans une case vide. Elle ressemble à ça :

```
=IMPORTDATA("https://ice-ia.ice-annonces.workers.dev/api/v1/ventes?format=csv&nombres=virgule&cle=TA_CLE")
```

La première fois, Google demande de cliquer « Autoriser l'accès ». Ensuite, il relit les données environ une fois par heure quand la feuille est ouverte. Si ton Google Sheets est en anglais, retire `nombres=virgule&`. La formule contient ta clé, alors ne partage pas cette feuille.

## Dans un autre outil

Toutes les adresses commencent par `https://ice-ia.ice-annonces.workers.dev/api/v1/` et se lisent en `GET`. Envoie ta clé dans l'en-tête `Authorization` :

```
curl -H "Authorization: Bearer TA_CLE" \
  "https://ice-ia.ice-annonces.workers.dev/api/v1/ventes?depuis=2026-12-01"
```

La même chose en JavaScript :

```
const r = await fetch('https://ice-ia.ice-annonces.workers.dev/api/v1/ventes?depuis=2026-12-01', {
  headers: { Authorization: 'Bearer TA_CLE' }
});
const { donnees, total } = await r.json();
```

## Les ventes : `ventes`

| Filtre | Ce que ça fait |
| --- | --- |
| `depuis`, `jusqua` | Dates de vente comprises, comme `2026-12-31` |
| `marque`, `type`, `lot` | Le nom exact, majuscules et accents ignorés |
| `q` | Des mots cherchés dans le titre, la marque et le SKU |
| `page`, `par_page` | 100 lignes par page, 500 au plus |

```
{
  "donnees": [
    {
      "id": "mj4x2k",
      "titre": "Jean Levi's 501 bleu",
      "marque": "Levi's",
      "type": "Jean",
      "taille": "44",
      "sku": "A12",
      "lot": "Lot décembre",
      "prix_achat": 6.5,
      "frais": 0.3,
      "publie_le": "2026-12-18T10:02:00+01:00",
      "lien": "https://www.vinted.fr/items/…",
      "photo": "",
      "vendu_le": "2026-12-27T19:40:00+01:00",
      "prix_vente": 22,
      "benefice": 15.2,
      "vendu_sur": "Vinted",
      "jours_pour_vendre": 9
    }
  ],
  "total": 1,
  "page": 1,
  "pages": 1,
  "mis_a_jour": "2026-12-29T17:05:00.000Z"
}
```

| Champ | Contenu |
| --- | --- |
| `id` | Le numéro de l'article dans ICE, toujours le même |
| `titre`, `marque`, `type`, `taille`, `sku` | Ce qui est écrit dans l'annonce |
| `lot` | Le nom du lot |
| `prix_achat` | Ce que l'article t'a coûté, vide si ICE ne le sait pas |
| `frais` | Tes autres frais pour cet article |
| `publie_le` | Mise en ligne |
| `lien`, `photo` | L'annonce et sa photo sur Vinted, vides si ICE ne les a pas |
| `vendu_le` | La date de vente |
| `prix_vente` | Le prix vraiment payé, offre comprise |
| `benefice` | Prix de vente, moins achat, moins frais. Vide si le prix d'achat manque |
| `vendu_sur` | `Vinted` ou `Ailleurs` |
| `jours_pour_vendre` | Entre la mise en ligne et la vente |

## Le stock : `articles`

Tout ce qui n'est pas vendu.

| Filtre | Ce que ça fait |
| --- | --- |
| `statut` | `en_ligne` ou `a_publier` |
| `marque`, `type`, `lot` | Le nom exact, majuscules et accents ignorés |
| `q` | Des mots cherchés dans le titre, la marque et le SKU |
| `page`, `par_page` | 100 lignes par page, 500 au plus |

Les mêmes champs que pour les ventes, de `id` à `photo`, avec en plus :

| Champ | Contenu |
| --- | --- |
| `statut` | `en_ligne` ou `a_publier` |
| `prix` | Le prix affiché, ou celui prévu |
| `benefice_prevu` | Si tu vends à ce prix |
| `etat`, `couleurs`, `matiere` | Ce qui est écrit dans l'annonce |
| `cree_le` | Ajout de l'article dans ICE |

## Les totaux : `resume`

Le vendu, le bénéfice et le stock, avec le détail mois par mois. Filtres : `depuis` et `jusqua`. Le stock est toujours celui d'aujourd'hui.

```
{
  "ventes": 12,
  "montant_vendu": 214,
  "benefice": 131.4,
  "ventes_sans_prix_achat": 1,
  "prix_moyen": 17.83,
  "stock": {
    "en_ligne": 58,
    "prix_en_ligne": 1120,
    "a_publier": 14
  },
  "par_mois": [
    {
      "mois": "2026-12",
      "ventes": 12,
      "montant_vendu": 214,
      "benefice": 131.4,
      "ventes_sans_prix_achat": 1
    }
  ],
  "mis_a_jour": "2026-12-29T17:05:00.000Z"
}
```

Le bénéfice ne compte que les ventes dont ICE connaît le prix d'achat. `ventes_sans_prix_achat` dit combien il en manque.

## Les lots : `lots`

Chaque lot avec `nom`, `cout` (ce que tu as payé), `articles`, `en_ligne`, `vendus`, `montant_vendu` et `benefice`.

## Vérifier la clé : `compte`

Le compte Vinted, le nombre d'annonces et de ventes, et les demandes qu'il te reste aujourd'hui.

## En CSV

Ajoute `format=csv` à `ventes`, `articles`, `lots` ou `resume` (mois par mois). Les nombres ont un point, ou une virgule avec `nombres=virgule`. Les dates sont comme `2026-12-31`, et tout tient sur une page de 5 000 lignes. C'est le seul format où la clé peut aller dans l'adresse, avec `cle=`.

## Agir depuis un outil

Dans Réglages, API, crée une « clé pour agir ». Elle commence par `icw_`, marche 90 jours et sait aussi lire. Elle va seulement dans l'en-tête `Authorization`, jamais dans une adresse. Dans les exemples, `TA_CLE_POUR_AGIR` la remplace.

```
curl -X POST -H "Authorization: Bearer TA_CLE_POUR_AGIR" \
  -H "Content-Type: application/json" \
  -d '{"vinted_id":"7654321098","prix":18}' \
  "https://ice-ia.ice-annonces.workers.dev/api/v1/actions/changer_prix"
```

C'est ton ICE qui fait l'action, sur ton compte Vinted : il doit être ouvert. Il répond en général en quelques secondes.

```
{
  "ordre": "4f1c…",
  "etat": "fait",
  "resultat": {
    "vinted_id": "7654321098",
    "titre": "Jean Levi's 501 bleu",
    "message": "ICE s'en occupe dans la minute, avec ses délais habituels.",
    "ancien_prix": 22,
    "nouveau_prix": 18
  }
}
```

| Réponse | `etat` | Ce que ça veut dire |
| --- | --- | --- |
| 200 | `fait` | ICE a fait l'action, ou l'a mise dans sa file quand `message` le dit |
| 422 | `refuse` | ICE ne l'a pas faite, et `message` dit pourquoi |
| 202 | `en_attente` | ICE n'a pas encore pris la demande. Après 1 heure, elle est abandonnée |
| 202 | `en_cours` | ICE est en train de la faire |

Après une réponse 202, demande la suite avec le numéro `ordre` : `GET /api/v1/ordres/NUMERO`. Deux autres états sont possibles : `abandonne` (jamais faite) et `a_verifier` (ICE s'est arrêté au milieu : regarde sur Vinted avant de recommencer). La même action envoyée deux fois en 10 minutes n'est faite qu'une fois, et la réponse contient alors `deja`.

La liste à jour, avec les limites de chaque paramètre, se lit sans clé : `GET https://ice-ia.ice-annonces.workers.dev/api/v1/actions`. Limites : 20 demandes par minute, 300 actions et 1 000 lectures par jour.

- Il n'existe aucune action pour retirer ou envoyer de l'argent.
- ICE refuse d'accepter une offre sous ton prix minimum, et ne donne jamais ce minimum.
- Le texte complet d'une annonce déjà en ligne ne se remplace pas : tu peux changer son prix ou compléter sa description.

## Les actions qui lisent en direct

### `mon_dressing`

Les annonces en ligne sur Vinted en ce moment, avec prix, vues et favoris.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `q` | Mots cherchés dans le titre et la marque. |
| `page` | Page, à partir de 1. (nombre entier) |
| `par_page` | Lignes par page, 100 au plus. (nombre entier) |

### `conversations`

Les dernières conversations Vinted, avec le dernier message et l'offre en attente.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `suite` | Valeur « suite » de la réponse d'avant, pour voir les plus anciennes. |

### `conversation`

Tous les messages et offres d'une conversation.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `conversation` | Obligatoire. Numéro de la conversation (champ id de conversations). |

### `colis`

Les ventes qui attendent d'être envoyées.

### `porte_monnaie`

L'argent disponible et en attente sur Vinted. Lecture seule : ICE ne fait aucun virement.

### `etat`

Le compte Vinted relié, les files en cours et ce qui tourne tout seul.

### `stock_auto`

Les articles que tu as en plusieurs exemplaires et ce qu'il en reste.

## Les actions qui changent quelque chose

### `repondre`

Envoie un message dans une conversation Vinted.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `conversation` | Obligatoire. Numéro de la conversation (champ id de conversations). |
| `texte` | Obligatoire. Le message, 1 000 caractères au plus. |

### `repondre_offre`

Accepte, refuse ou contre une offre. Sous ton prix minimum, ICE refuse.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `conversation` | Obligatoire. Numéro de la conversation (champ id de conversations). |
| `action` | Obligatoire. Ce qu'il faut faire. (`accepter`, `refuser`, `contre`) |
| `offre` | Numéro de l'offre (champ offre_en_attente.id). Pas utile pour une contre-offre. |
| `prix` | Prix de la contre-offre. (nombre) |

### `changer_prix`

Change le prix d'une annonce en ligne sur Vinted.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `vinted_id` | Obligatoire. Numéro de l'annonce sur Vinted (champ vinted_id de mon_dressing). |
| `prix` | Obligatoire. Nouveau prix en euros. (nombre) |

### `completer_description`

Ajoute un texte à la fin de la description d'une annonce en ligne.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `vinted_id` | Obligatoire. Numéro de l'annonce sur Vinted (champ vinted_id de mon_dressing). |
| `texte` | Obligatoire. Le texte à ajouter. |

### `prix_minimum`

Le plus bas qu'ICE peut accepter pour une annonce. 0 pour l'enlever.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `vinted_id` | Obligatoire. Numéro de l'annonce sur Vinted (champ vinted_id de mon_dressing). |
| `prix` | Obligatoire. Prix minimum en euros, ou 0. (nombre) |

### `republier`

Remet une annonce en haut : ICE en publie une neuve et retire l'ancienne. Les favoris et les vues repartent à zéro.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `vinted_id` | Obligatoire. Numéro de l'annonce sur Vinted (champ vinted_id de mon_dressing). |
| `prix` | Nouveau prix, si tu veux le changer. (nombre) |

### `supprimer_annonce`

Retire une annonce de Vinted. La fiche reste dans ICE.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `vinted_id` | Obligatoire. Numéro de l'annonce sur Vinted (champ vinted_id de mon_dressing). |

### `creer_annonce`

Crée une fiche dans ICE. Elle n'est pas publiée : ajoute des photos, puis utilise publier.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `titre` | Obligatoire. Titre, 100 caractères au plus. |
| `description` | Description. |
| `prix` | Prix de vente en euros. (nombre) |
| `prix_minimum` | Le plus bas qu'ICE peut accepter en négociant. (nombre) |
| `categorie` | Chemin Vinted, par exemple « Hommes > Vêtements > Jeans > Jeans droits ». |
| `marque` | Marque. |
| `taille` | Taille comme sur Vinted. |
| `etat` | État de l'article. (`Neuf avec étiquette`, `Neuf sans étiquette`, `Très bon état`, `Bon état`, `Satisfaisant`) |
| `couleurs` | Une ou deux couleurs, séparées par une virgule. |
| `matiere` | Matière. |
| `colis` | Taille du colis. (`Petit`, `Moyen`, `Grand`) |
| `type` | Type d'article, par exemple Jean ou Pull. |
| `prix_achat` | Ce que l'article t'a coûté, en euros. (nombre) |
| `lot` | Nom ou numéro d'un lot existant. |

### `modifier_annonce`

Change la fiche d'un article pas encore publié. Pour une annonce en ligne : changer_prix ou completer_description.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `id` | Obligatoire. Numéro de l'article dans ICE (champ id de articles, ou ice_id de mon_dressing). |
| `titre` | Titre, 100 caractères au plus. |
| `description` | Description. |
| `prix` | Prix de vente en euros. (nombre) |
| `prix_minimum` | Le plus bas qu'ICE peut accepter en négociant. (nombre) |
| `categorie` | Chemin Vinted, par exemple « Hommes > Vêtements > Jeans > Jeans droits ». |
| `marque` | Marque. |
| `taille` | Taille comme sur Vinted. |
| `etat` | État de l'article. (`Neuf avec étiquette`, `Neuf sans étiquette`, `Très bon état`, `Bon état`, `Satisfaisant`) |
| `couleurs` | Une ou deux couleurs, séparées par une virgule. |
| `matiere` | Matière. |
| `colis` | Taille du colis. (`Petit`, `Moyen`, `Grand`) |
| `type` | Type d'article, par exemple Jean ou Pull. |
| `prix_achat` | Ce que l'article t'a coûté, en euros. (nombre) |

### `ajouter_photo`

Ajoute une photo à une fiche pas encore publiée. Donne une adresse https publique, ou l'image en base64.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `id` | Obligatoire. Numéro de l'article dans ICE (champ id de articles, ou ice_id de mon_dressing). |
| `adresse` | Adresse https de l'image, 10 Mo au plus. |
| `base64` | Image JPEG, PNG ou WebP en base64, 500 Ko au plus. |

### `publier`

Met une fiche prête dans la file de publication d'ICE, avec l'espacement habituel.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `id` | Obligatoire. Numéro de l'article dans ICE (champ id de articles, ou ice_id de mon_dressing). |

### `regler_reserve`

Dit combien d'exemplaires tu as encore : à chaque vente, ICE remet l'annonce en ligne. 0 pour arrêter.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `id` | Obligatoire. Numéro de l'article dans ICE (champ id de articles, ou ice_id de mon_dressing). |
| `exemplaires` | Obligatoire. Exemplaires en réserve. (nombre entier) |

### `prix_achat`

Écrit ce qu'un article t'a coûté, pour le bénéfice.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `id` | Obligatoire. Numéro de l'article dans ICE (champ id de articles, ou ice_id de mon_dressing). |
| `prix` | Obligatoire. Prix d'achat en euros. (nombre) |

### `creer_lot`

Crée un lot dans ICE.

| Paramètre | Ce qu'il contient |
| --- | --- |
| `nom` | Obligatoire. Nom du lot. |
| `cout` | Ce que le lot a coûté, en euros. (nombre) |
| `articles` | Nombre d'articles du lot. (nombre entier) |

## Brancher ton IA

ICE est aussi un serveur MCP : Claude, ChatGPT ou une autre IA peut se servir de toutes ces actions. L'adresse à donner :

```
https://ice-ia.ice-annonces.workers.dev/mcp
```

### Claude

- Va dans Customize, Connectors, puis « Add custom connector ».
- Nomme-le ICE et colle l'adresse. S'il demande comment se connecter, choisis « Sign in now » et « Register automatically ».
- Clique « Connect » : une page d'ICE s'ouvre, colles-y ta clé pour agir.

### ChatGPT

- Ouvre `chatgpt.com/plugins`, clique « + », puis « Add custom MCP server ».
- Nomme-le ICE, colle l'adresse et choisis « OAuth ».
- Sur la page d'ICE, colle ta clé pour agir. Selon ton abonnement, ChatGPT peut ne pas proposer ce menu.

### Claude Code et les outils qui acceptent un en-tête

```
claude mcp add --transport http ice https://ice-ia.ice-annonces.workers.dev/mcp --header "Authorization: Bearer TA_CLE_POUR_AGIR"
```

Ton IA lira tes conversations. Un acheteur peut écrire un message fait pour la tromper : garde la validation avant chaque envoi, suppression ou publication. Pour tout couper, supprime la clé pour agir dans ICE.

## Être prévenu à chaque vente

Dans Réglages, API, ajoute jusqu'à 3 adresses https. À chaque nouvelle vente, ICE y envoie un `POST` :

```
{
  "type": "vente",
  "id": "vente-mj4x2k",
  "cree_le": "2026-12-30T18:05:00.000Z",
  "compte": "ton_pseudo",
  "donnees": { "id": "mj4x2k", "titre": "Jean Levi's 501 bleu", "prix_vente": 22, "benefice": 15.2 }
}
```

`donnees` a les mêmes champs que `ventes`. Le bouton « Essayer » envoie un message de `type` `essai`. Réponds avec un code 200 à 299. Sinon, ICE réessaie 5 fois en 9 heures environ. Une même vente peut arriver deux fois : garde son `id`.

Pour vérifier que le message vient d'ICE, calcule le HMAC SHA-256 de l'heure, d'un point et du corps reçu, avec le secret copié dans ICE :

```
import { createHmac, timingSafeEqual } from 'node:crypto';

function vientDIce(corps, entetes, secret) {
  const quand = entetes['x-ice-timestamp'];
  if (Math.abs(Date.now() / 1000 - Number(quand)) > 300) return false;
  const attendu = 'sha256=' + createHmac('sha256', secret).update(quand + '.' + corps).digest('hex');
  const recu = entetes['x-ice-signature'] || '';
  return recu.length === attendu.length && timingSafeEqual(Buffer.from(recu), Buffer.from(attendu));
}
```

## À savoir

- Les données viennent de ton Chrome : ICE les renouvelle toutes les 5 minutes environ quand il est ouvert et que quelque chose a changé. Chrome fermé, tu lis la dernière copie, et `mis_a_jour` donne son heure.
- 1 000 demandes par jour et par clé, remises à zéro à minuit, heure de Paris.
- Les noms des acheteurs et tes messages ne sont jamais dans la copie que lit la clé de lecture.
- Un champ peut s'ajouter plus tard. Ceux d'ici ne changeront pas de nom dans `v1`.

## Les erreurs

```
{
  "erreur": {
    "code": "cle",
    "message": "Clé absente ou incomplète. Crée-la dans ICE : Réglages, API."
  }
}
```

| Code | Nom | Pourquoi |
| --- | --- | --- |
| 400 | `parametre` | Filtre inconnu ou mal écrit |
| 401 | `cle` | Clé absente, fausse ou supprimée |
| 404 | `adresse` | Cette adresse n'existe pas |
| 405 | `methode` | Autre chose que `GET` |
| 429 | `limite` | Limite du jour atteinte. L'en-tête `Retry-After` dit dans combien de secondes réessayer |
| 500 | `copie` | Copie illisible : ouvre ICE, il en renvoie une |
| 503 | `indisponible` | Serveur en panne : réessaie dans quelques minutes |
