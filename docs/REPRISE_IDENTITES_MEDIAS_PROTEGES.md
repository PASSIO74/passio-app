# Restauration des identités physiques des médias protégés

Lors d’une restauration sur un autre projet, Storage peut attribuer un nouvel UUID au fichier recréé. Le registre de publication conserve l’identifiant physique dans `media_objects.storage_object_id`. Le restaurateur rapproche ce champ après le chargement des octets et des propriétaires.

Une archive historique dépourvue des trois registres et de fichiers `content-protected` suit le parcours existant. Pour un média protégé, le rapprochement exige les trois tables, l’asset propriétaire, une variante à clé canonique, les index d’octets et de propriétaires liés au manifeste par SHA-256. Le fichier doit appartenir au bon compte et son format doit correspondre à la variante. L’envoi reprend le MIME du registre, y compris pour distinguer audio et vidéo WebM.

Sur la cible de restauration, la requête exige les marqueurs des trois tables, un bucket privé et un objet vivant unique. Elle compare son chemin, ses deux champs de propriété, son MIME, sa taille et son empreinte avec les valeurs archivées. Un UUID source encore attribué à un autre objet, une correspondance ambiguë ou un objet du bucket dépourvu de registre suspendent la preuve. Les réservations sans fichier peuvent être restaurées. Un fichier déjà déposé mais sans publication liée exige un traitement de reprise séparé.

Un ETag MD5 simple permet de comparer les octets directement. Avec un ETag absent, multipart ou non comparable, `--hash-medias` autorise un GET authentifié sur la seule cible de restauration. Les objets concernés sont relus un par un, dans la limite exacte des octets de l’index, avec un délai de 30 secondes par objet. Le MD5 est calculé en flux. Deux lectures de catalogue confirment le même UUID physique et la même version autour du GET. La requête de rapprochement les vérifie encore au moment d’utiliser cette preuve. Un contenu divergent, une version changée ou des octets manquants suspendent le verdict. Le mode `--verifier --hash-medias` effectue uniquement des lectures.

Le restaurateur écrit uniquement le nouvel UUID dans la ligne de registre correspondante. Il accepte un UUID déjà rapproché lors d’un rejeu. Chaque lot de cent objets revalide les conditions dans la requête d’écriture. Un lot incomplet reste retenu ; des lots précédents déjà traités peuvent être rejoués. Les octets et le catalogue de l’archive restent la référence.

`--verifier` recalcule les correspondances en lecture seule. Il exige que l’UUID inscrit dans le registre soit bien l’UUID physique courant. Seul ce champ de la copie de comparaison est normalisé. Les autres colonnes et les vérifications ordinaires de la reprise continuent à compter dans le verdict global. La preuve JSON indique le nombre d’objets et le nombre d’identités physiques différentes, ou une catégorie fixe de refus.

Le générateur de `schema.sql` vérifie dans le catalogue source les trois tables publiques ordinaires et leur marque de migration exacte. Sur une cible vide, le DDL recrée la marque en même temps que chaque registre. Une table préexistante portant le même nom doit déjà porter cette marque. Une source historique dépourvue des trois registres garde son parcours habituel. Un ancien DDL qui a perdu les marques ne permet pas de prouver la reconstruction d’un registre protégé.

Les bancs utilisent des fichiers synthétiques et un PostgreSQL jetable. La preuve de restauration commerciale exige encore une restauration autorisée et une lecture fonctionnelle des médias sur la cible isolée. Le changement ne crée aucune ressource ni activation.

## Rejouer le cycle de lecture hors ligne

`node --test --test-name-pattern "cycle synthétique" tests/unit/restaurer-phases.test.mjs` lance le véritable exporteur avec un compte fictif, une publication, ses trois registres et une image PNG. Le test vérifie l’archive sur disque puis appelle les phases de restauration sur une cible simulée dont le schéma existe déjà. Il contrôle le propriétaire, le changement d’identifiant physique et le caractère privé du stockage.

Le courtier HTTP et son adaptateur servent ensuite les octets restaurés au propriétaire simulé. Le test vérifie que le visiteur anonyme ne reçoit aucun fichier, puis modifie un octet à taille constante et exige le rejet de la reprise. La durée affichée va de la validation de l’archive à la première lecture autorisée. Elle mesure seulement le banc local.

Les services Auth, SQL, RPC et Storage sont simulés. Pour qualifier une reprise réelle, chronométrer séparément sur une cible isolée la reconstruction du schéma, la remise en service des fonctions, la reconnexion, puis les lectures autorisées et refusées sous les règles d’accès réelles. Consigner uniquement les durées, décomptes et résultats. Le banc n’appelle aucun service distant et ne demande aucun secret.
