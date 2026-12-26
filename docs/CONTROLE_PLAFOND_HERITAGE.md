# Contrôle préparatoire : plafond des médias historiques

`outils/verifier-plafond-heritage.js` est un contrôle **facultatif, en lecture seule et hors ligne**.
Il dit si les métadonnées d'une archive de sauvegarde (format de `scripts/sauvegarde-donnees.js`)
sont compatibles avec l'**hypothèse du dépôt** pour le compartiment `content-heritage-prive` :
**24 Mio par objet, seuil inclus (25 165 824 octets)**, et l'un des **dix types MIME** de
`scripts/lib/reprise-medias-proteges.js`.

```
node outils/verifier-plafond-heritage.js <dossier-local>
```

## Ce qu'il fait, et ce qu'il ne fait pas

- Il lit **uniquement** `manifeste.json` et `_storage_index.json`, dans un dossier local que vous
  donnez explicitement. Il n'y a ni chemin par défaut, ni URL. L'outil n'écrit rien et ne lit
  aucun objet, compte, clé ni variable d'environnement. Il n'a aucune dépendance.
- Il examine des **métadonnées** : il ne valide **ni une restauration réelle, ni les octets** des objets.
- L'hypothèse ne s'applique qu'aux entrées du compartiment exact `content-heritage-prive`. Ce n'est
  pas la limite réelle d'un autre compartiment (par exemple `content-protected`), et l'outil ne
  l'impose pas au service.
- La correspondance avec l'index passe par le lecteur du dépôt (`lireIndexMedias` de
  `scripts/lib/reprise-verdicts.js`) et par l'empreinte `index_sha256` du manifeste.

## Verdicts

| Verdict | Code | Sens |
|---|---|---|
| `compatible` | 0 | Les métadonnées sont complètes et cohérentes. Chaque objet historique pèse 24 Mio ou moins, et son type, attesté par l'index, figure dans la liste. |
| `incompatible` | 1 | Les métadonnées sont cohérentes **et** au moins un objet dépasse le seuil ou a un type attesté **hors liste**. L'incompatibilité est établie. |
| `non_concluant` | 2 | C'est une absence de preuve. Causes possibles : fichier absent, illisible, lié ou instable ; empreinte absente ou discordante ; index tronqué ou de forme inattendue ; date impossible ; totaux, échecs, `detail_echecs` ou compteurs incohérents ; inventaire des propriétaires incomplet ; aucun objet historique ; type **absent** ou **illisible**. |

Rien n'est déduit d'une extension de fichier. Un type absent reste inconnu, il n'est pas « hors liste ».

La sortie est un seul objet JSON, même en cas d'échec. Il contient des compteurs globaux, le seuil
et des motifs pris dans une liste fixe. Il ne contient jamais de nom d'objet, de chemin, de nom de
projet, d'identifiant, de contenu ni de message d'erreur brut.

## Conditions d'emploi

- Un responsable extrait l'archive sur un **poste privé de confiance**, vers un **volume local**.
  Ce volume ne doit pas être synchronisé (aucun client de partage ou de nuage) et doit rester
  **stable pendant la lecture**.
- Donnez le chemin réel du dossier. L'outil refuse, **avant toute opération de fichier**, les
  éléments suivants : URL et schémas, partages Windows (`\\serveur\…`, `//serveur/…`), préfixes
  `\\?\` et `\\.\`, noms de périphérique Windows (`NUL`, `CON`, `COM1`…), `/dev`, `/proc`, `/sys`
  et les segments `..`. Ensuite, il contrôle par `lstat` chaque composante du chemin, depuis la
  racine du disque, ainsi que les deux fichiers. Il refuse les liens symboliques, les jonctions,
  les liens physiques et les fichiers irréguliers.

## Limites

- Un montage réseau qui se présente comme un répertoire local (lecteur réseau mappé, montage SMB ou
  NFS) ne se distingue pas d'un disque local. Le caractère local du volume relève de la personne
  qui lance l'outil.
- La stabilité est contrôlée entre le `lstat` et la fin de la lecture (inode, taille, date de
  modification). Elle n'est pas garantie contre un volume qu'on modifie délibérément.
- L'empreinte prouve que l'index est celui que le manifeste décrit. Elle ne prouve pas que le
  manifeste lui-même est authentique.
- Le fichier `_storage_proprietaires.json` n'est pas relu. Seuls les compteurs de couverture du
  manifeste sont contrôlés.
- Contrôle de couverture : quand l'inventaire est `complet`, `proprietaires_lus` doit être un
  entier au moins égal à `proprietaires_explicites + proprietaires_nuls` (une valeur supérieure est
  admise) et `proprietaires_non_releves_noms` un tableau vide, faute de quoi le verdict est
  `non_concluant`.

Tests (fixtures synthétiques uniquement) : `node --test tests/unit/plafond-heritage.test.mjs`.
