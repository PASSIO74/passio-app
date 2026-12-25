# Restauration des identités physiques des médias protégés

Lors d’une restauration sur un autre projet, Storage peut attribuer un nouvel UUID au fichier recréé. Le registre de publication conserve l’identifiant physique dans `media_objects.storage_object_id`. Le restaurateur rapproche ce champ après le chargement des octets et des propriétaires.

Une archive historique dépourvue des trois registres et de fichiers `content-protected` suit le parcours existant. Pour un média protégé, le rapprochement exige les trois tables, l’asset propriétaire, une variante à clé canonique, les index d’octets et de propriétaires liés au manifeste par SHA-256. Le fichier doit appartenir au bon compte et son format doit correspondre à la variante. L’envoi reprend le MIME du registre, y compris pour distinguer audio et vidéo WebM.

Sur la cible de restauration, la requête exige les marqueurs des trois tables, un bucket privé et un objet vivant unique. Elle compare son chemin, ses deux champs de propriété, son MIME, sa taille et son empreinte avec les valeurs archivées. Un UUID source encore attribué à un autre objet, une correspondance ambiguë ou un objet du bucket dépourvu de registre suspendent la preuve. Les réservations sans fichier peuvent être restaurées. Un fichier déjà déposé mais sans publication liée exige un traitement de reprise séparé.

Un ETag MD5 simple permet de comparer les octets directement. Avec un ETag absent, multipart ou non comparable, `--hash-medias` autorise un GET authentifié sur la seule cible de restauration. Les objets concernés sont relus un par un, dans la limite exacte des octets de l’index, avec un délai de 30 secondes par objet. Le MD5 est calculé en flux. Deux lectures de catalogue confirment le même UUID physique et la même version autour du GET. La requête de rapprochement les vérifie encore au moment d’utiliser cette preuve. Un contenu divergent, une version changée ou des octets manquants suspendent le verdict. Le mode `--verifier --hash-medias` effectue uniquement des lectures.

Le restaurateur écrit uniquement le nouvel UUID dans la ligne de registre correspondante. Il accepte un UUID déjà rapproché lors d’un rejeu. Chaque lot de cent objets revalide les conditions dans la requête d’écriture. Un lot incomplet reste retenu ; des lots précédents déjà traités peuvent être rejoués. Les octets et le catalogue de l’archive restent la référence.

`--verifier` recalcule les correspondances en lecture seule. Il exige que l’UUID inscrit dans le registre soit bien l’UUID physique courant. Seul ce champ de la copie de comparaison est normalisé. Les autres colonnes et les vérifications ordinaires de la reprise continuent à compter dans le verdict global. La preuve JSON indique le nombre d’objets et le nombre d’identités physiques différentes, ou une catégorie fixe de refus.

Le générateur de `schema.sql` vérifie dans le catalogue source les trois tables publiques ordinaires et leur marque de migration exacte. Sur une cible vide, le DDL recrée la marque en même temps que chaque registre. Une table préexistante portant le même nom doit déjà porter cette marque. Une source historique dépourvue des trois registres garde son parcours habituel. Un ancien DDL qui a perdu les marques ne permet pas de prouver la reconstruction d’un registre protégé.

Les bancs utilisent des fichiers synthétiques et un PostgreSQL jetable. La preuve de restauration commerciale exige encore une restauration autorisée et une lecture fonctionnelle des médias sur la cible isolée. Le changement ne crée aucune ressource ni activation.

## Qualifier une reprise sur cible isolée

1. [Vérifier l’archive avec fichiers](SAUVEGARDE_INTEGRALE_MANUELLE.md#préparer-une-reprise-avec-les-fichiers).
   Prévoir un poste hors CI avec Node 21 ou plus récent et `JSON.rawJSON`.
   Obtenir l’autorisation d’utiliser une cible Supabase vide, isolée et
   `ACTIVE_HEALTHY`, distincte de la production et du projet source. Écarter
   les écritures concurrentes et désactiver les envois aux utilisateurs.
   L’outil refuse de s’exécuter dans GitHub Actions (`GITHUB_ACTIONS`). Il
   refuse aussi la référence de production inscrite dans son code (`PROD_REF`)
   et le projet source reconnu dans le manifeste. Vérifier séparément
   l’autorisation et l’isolement de la cible avant le lancement.
   Avant l’exercice, conserver dans l’espace privé une référence de structure et
   de droits : le `schema.sql` de l’archive avec son empreinte au manifeste,
   les règles d’accès et les droits des tables et du stockage, et, pour chaque
   espace de stockage, l’identifiant, le nom, la visibilité, le plafond par
   fichier et la liste exacte des types MIME autorisés. Ne relever ces valeurs
   qu’en lecture. Les contrôles des étapes 4 à 6 comparent la cible autorisée
   et isolée à cette référence, jamais à la production.
   Avant le premier changement de la phase médias, l’outil exige une entrée
   unique dont le nom et l’identifiant concordent pour chaque destination
   existante. Seul `content` peut être public. Une visibilité publique ou
   indéterminée ailleurs, y compris pour les pièces jointes et l’historique,
   bloque le lot entier. L’outil ne change pas la visibilité des espaces.
   Ce refus ne revient pas sur les phases déjà exécutées.
2. Définir avant toute copie le nettoyage de la cible et des fichiers locaux.
   Avec `rencontres_prive` ou `passio_realtime_budget` sur la cible, le script
   refuse `--purger`. Une archive portant ces schémas refuse aussi `--tables`.
   Prévoir un nettoyage dédié autorisé et vérifier ensuite son résultat.
3. Pour `scripts/restaurer-donnees.js`, vérifier que le poste dispose d’un accès
   de gestion au projet cible permettant de récupérer sa clé de service. Même
   `--verifier` interroge la cible. Garder les accès hors des commandes et des
   journaux. Pour le chargement autorisé, fournir `--archive` avec le dossier
   vérifié, `--projet` avec la référence de la cible et `--schema` avec le
   `schema.sql` de cette même archive. Inclure les comptes et les médias.
4. Après le chargement, refaire le contrôle sur la même cible avec `--archive`,
   `--projet` et `--verifier`. Ajouter `--hash-medias` dès le chargement et
   à la relecture si les empreintes des objets exigent de relire leurs octets.
   Conserver les deux sorties `--preuve` séparément dans l’espace privé.
   Exiger `prouvee: true` aux deux étapes. Les preuves brutes peuvent contenir
   des identifiants et des chemins.
5. Pour chaque espace de stockage, comparer la visibilité, le plafond par
   fichier et la liste des types MIME autorisés à la configuration de référence.
   Une archive qui omet `allowed_mime_types` ne permet pas de restituer ces
   restrictions à elle seule. En cas d’écart ou de référence manquante,
   garder la cible isolée et suspendre la remise en service.
   Avec le correctif MIME de la PR 1449, l’index garde le type de fichier sans
   paramètre si Storage fournit un type précis et exploitable. Pour les médias
   protégés, le registre reste prioritaire. Pour les autres, si le type manque
   dans l’index, notamment dans les anciennes archives, le chemin et l’extension
   servent à le déduire.
   Cette déduction peut changer l’étiquette sans être refusée, par exemple une
   pièce jointe audio `.mp4` restituée en `video/mp4`. Un nom ambigu bloque
   toute la phase avant le premier envoi : `.webm` hors vocal ou dossier
   connu, suffixe de transfert partagé ou extension inconnue. Quand la cible
   indique une liste, un type hors de cette liste arrête le lot entier avant
   tout dépôt (`reprise_media_hors_liste_du_seau`). Cela vaut aussi pour une
   ancienne vidéo de `content`, seau réservé aux images depuis le 22/11. Ne
   jamais élargir la liste d’un seau pour faire passer la reprise. Consigner
   le refus et demander une décision de reprise distincte.
6. Rétablir les fonctions et la configuration propres à la cible. Les mots de
   passe et les identités OAuth ne sont pas dans l’archive. Avec un compte
   d’exercice, vérifier la reconnexion, la lecture autorisée d’un média
   protégé et le refus d’un accès sans droit. Consigner uniquement les durées,
   les décomptes et les verdicts, puis appliquer le nettoyage prévu, y compris
   si une étape échoue.

## Rejouer le cycle de lecture hors ligne

`node --test --test-name-pattern "cycle synthétique" tests/unit/restaurer-phases.test.mjs` lance le véritable exporteur avec un compte fictif, une publication, ses trois registres et une image PNG. Le test vérifie l’archive sur disque puis appelle les phases de restauration sur une cible simulée dont le schéma existe déjà. Il contrôle le propriétaire, le changement d’identifiant physique et le caractère privé du stockage.

Le courtier HTTP et son adaptateur servent ensuite les octets restaurés au propriétaire simulé. Le test vérifie que le visiteur anonyme ne reçoit aucun fichier, puis modifie un octet à taille constante et exige le rejet de la reprise. La durée affichée va de la validation de l’archive à la première lecture autorisée. Elle mesure seulement le banc local.

Les services Auth, SQL, RPC et Storage sont simulés. Pour qualifier une reprise réelle, chronométrer séparément sur une cible isolée la reconstruction du schéma, la remise en service des fonctions, la reconnexion, puis les lectures autorisées et refusées sous les règles d’accès réelles. Consigner uniquement les durées, décomptes et résultats. Le banc n’appelle aucun service distant et ne demande aucun secret.

## Note de contre-revue du 25/12/2026 — PR 1449

Contre-revue technique indépendante audit-passio, produite par Claude Code et non humaine, de la version révisée de la PR 1449. SHA relu : `3376ebb71d47495d6be11a0214afd6a8e4d0c502`.

**Verdict : favorable, non bloquant pour le code.** Cet avis ne vaut pas validation d’une reprise réelle.

Motifs :
- Les 32 types de la liste `attachments` du 06/11 sont reconnus, y compris `application/x-zip-compressed`, `audio/x-m4a`, `audio/x-wav` et `image/jpg`.
- Un type archivé n’est envoyé que s’il appartient au registre fermé. Une chaîne libre de l’archive n’atteint jamais l’en-tête. Le repli `application/octet-stream` disparaît, et aucun type HTML ou SVG ne peut être posé.
- Les suffixes de transfert réduits à huit caractères (`webm`, `mp4`, `vndopenx`) ne donnent aucun type quand ils sont partagés. Les vocaux suivent les noms de `_pjCheminNeuf`.
- Le contrôle porte sur tout le lot avant le premier envoi et avant la levée des plafonds. Un type historique devenu interdit arrête la phase sans modifier ni seau ni objet. Les motifs de refus sont des catégories fixes, sans chemin ni nom de fichier.
- Le DDL des seaux accepte le rejeu ou une restriction plus stricte. Toute ouverture annule la transaction. Une liste vide reste distincte de NULL.

Réserves, sans blocage : une archive ancienne peut changer l’étiquette d’un objet audio `.mp4` ou nommé `voice.*`. Un fichier joint nommé `transfert.<extension>` peut bloquer la phase. Sans `--schema`, un seau absent est encore créé sans liste ni plafond. L’étape 5 le détecte.

Portée : lecture statique hors ligne du diff intégral fourni, confrontée sur `main` aux fonctions `_televerserPieceJointeVers` et `_pjCheminNeuf`, aux listes MIME des migrations du 06/11 et du 22/11, et à `medias()` et `validerArchive()`. Aucun test, banc, service, secret ni archive n’a été exécuté ou consulté. Le comportement réel de Storage avec une liste vide et le droit d’écrire `storage.buckets` en SQL sur un projet Supabase restent à vérifier sur la cible autorisée et isolée.
