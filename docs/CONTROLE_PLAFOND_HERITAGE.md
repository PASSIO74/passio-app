# Contrôle hors ligne du plafond des médias historiques

Contrôle **préparatoire, facultatif, en lecture seule** (#1516), avant toute décision de plafond
sur le compartiment `content-heritage-prive`. Il ne change aucun comportement, aucun réglage de
stockage, ni le code de sauvegarde ou de reprise.

```
node outils/verifier-plafond-heritage.js <dossier>
```

- `<dossier>` : une archive de `scripts/sauvegarde-donnees.js --avec-medias`, **déjà extraite par
  un responsable sur un poste privé**. Aucun chemin par défaut, aucune URL.
- L'outil lit **seulement** `manifeste.json` et `_storage_index.json`, sans suivre de lien. Il
  n'ouvre aucun objet, aucun compte, aucune clé, et n'écrit rien.
- Il compare les seules entrées du compartiment exact `content-heritage-prive` à une
  **hypothèse** : 24 Mio par objet (25 165 824 octets, inclus) et les dix types MIME
  d'`EXTENSIONS` (`scripts/lib/reprise-medias-proteges.js`). Ce n'est ni la limite réelle d'un
  autre compartiment, ni une règle imposée au service.

**Il examine des métadonnées : il ne valide ni une restauration réelle ni les octets.**

## Lecture du résultat

Un seul objet JSON (compteurs globaux, seuil, motifs fixes ; jamais un nom d'objet, un chemin,
un projet, un identifiant ni une erreur brute).

| Code | Verdict | Sens |
|---|---|---|
| 0 | `compatible` | chaque objet historique a un type attesté de la liste et une taille ≤ seuil |
| 1 | `incompatible` | incompatibilité **établie** : dépassement du seuil, ou type attesté hors liste |
| 2 | `non_concluant` | **absence de preuve** : type non attesté (une extension ne prouve rien), index absent ou altéré, empreinte `index_sha256` absente, archive partielle (échecs, écarts), dates ou totaux incohérents, aucun objet historique, fichier illisible ou lien |

## Limites

- Le type vient du seul `mime_type` de l'index, lui-même recopié des métadonnées Storage au moment
  de la sauvegarde ; les archives d'avant ce champ sortent `non_concluant`.
- La liste des dix types est recopiée (la référence ne l'exporte pas) ; le test
  `tests/unit/plafond-heritage.test.mjs` verrouille l'égalité.
- Emplacement : la spécification visait `scripts/verifier-plafond-heritage.js` ; l'agent n'avait
  pas le droit d'écrire sous `scripts/`. Le fichier peut y être déplacé tel quel.
