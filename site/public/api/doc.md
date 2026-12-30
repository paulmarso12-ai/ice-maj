Tu m'aides à utiliser l'API d'ICE, un outil pour vendre sur Vinted. Voici toute sa documentation.
Règles : n'invente aucune adresse ni aucun champ qui n'est pas écrit ici. Dans le code, écris TA_CLE à la place de ma clé et dis-moi où la mettre. Ne me demande jamais de coller ma clé dans cette conversation.
Commence par me demander ce que je veux faire.

---

# L'API d'ICE

Lis tes annonces, ton stock, tes ventes et tes bénéfices depuis un autre outil. L'API est en lecture seule : personne ne peut publier, modifier ou supprimer avec ta clé.

## Ta clé

- Ouvre ICE sur l'ordinateur où l'extension est installée.
- Va dans Réglages, puis API.
- Clique « Créer ma clé », puis « Copier ».

Garde-la pour toi : qui a ta clé voit tes chiffres. Si elle a fuité, supprime-la au même endroit et crées-en une autre. Il y a une clé par profil Chrome, donc une par compte Vinted.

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

## À savoir

- Les données viennent de ton Chrome : ICE les renouvelle toutes les 5 minutes environ quand il est ouvert et que quelque chose a changé. Chrome fermé, tu lis la dernière copie, et `mis_a_jour` donne son heure.
- 1 000 demandes par jour et par clé, remises à zéro à minuit, heure de Paris.
- Les noms des acheteurs et tes messages ne sont jamais dans l'API.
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
