# 40 — Mentions @ dans les publications (2026-12-12)

## La demande

Benjamin, le 2026-12-12, capture du Studio (« Une belle découverte 😁 @lea » dans « Ton message ») : « Il faut pouvoir marquer les utilisateurs avec le @ dans les posts ».

## Avant

Les commentaires (app-04, ASTRA-24) et les messages de groupe savaient mentionner : boîte de suggestions, `@Nom` cliquable, notification écrite par le serveur (`notifier_mentions`). Le Studio, non : « @lea » restait du texte, sans suggestion, sans lien, et personne n'était prévenu.

## Ce qui change

Un module autonome, `js/mentions-publications.js` (IIFE `window.PassioMentions`), chargé AVANT le bloc app — comme `first-run.js`, parce que `boot()` peint le fil dès sa première microtâche.

- **Écrire.** Dans « Ton message » (`#postText`) et « Modifier le texte » (`#pubTexteEdit`), taper `@` ouvre la boîte `#mentionBoxPublication` : les comptes RÉELS que l'appareil connaît (`state.seed.users`, identifiant uuid), puis, dès 3 lettres, la recherche de personnes (`supaSearchUsers`, app-08 — par nom, ou par identifiant choisi). Ni soi, ni un compte bloqué, ni un personnage de démonstration (`u_…`). `@` seul : les comptes que je suis. Le nom en gras, l'identifiant dessous s'il a été CHOISI (un `membre.<…>` attribué d'office n'est pas montré). Toucher une ligne (ou Entrée, flèches, Échap) insère `@Nom du compte ` ; le champ garde le focus et le clavier reste ouvert (`mousedown` + `preventDefault`, comme la boîte des commentaires). Un nom de plusieurs mots se tape aussi (« @Marc D » propose « Marc Dupont » ; la recherche en base ne part que pour le premier mot). Une composition en cours (clavier prédictif, IME) garde Entrée et Tab.
- **Lire.** `corpsPublicationHTML(texte, p)` (app-02) peint le texte de la carte du fil, de la page de la publication (`openPost`) et de la carte citée : tout est échappé, et chaque `@Nom` d'un compte réel connu devient `<span class="post-mention" role="button" data-mention="<uuid>">` — le toucher ouvre son profil (`openUserProfile(id, "mention")`) et PAS la publication. Le plus long nom gagne (« @Nina Costa » avant « @Nina ») ; comparaison sans casse mais avec les accents, comme le serveur. Un `@…` que l'appareil ne connaît pas — et, après un nom connu, tout nom PLUS LONG possible (« @Marc Dupont » quand seul « Marc » est en mémoire) — est demandé à la base (une requête groupée sur `profiles.username`, 24 noms au plus ; chaque nom est daté à la RÉPONSE de la base et n'est pas redemandé avant 10 min, une minute s'il est resté sans réponse ; pendant la requête, il porte sa promesse), puis le texte est repeint SUR PLACE (pas de `renderFeed()` : une vidéo en lecture ne redémarre pas). Les comptes ainsi résolus sont gardés dans le module (`resolus`) : `cacheRemoteProfile` ignore le compte courant, et `state.seed.users` ne survit pas à un rechargement. « Lire la suite » ne coupe pas une mention (`coupureTextePost`), et la carte tronquée lie exactement ce que le texte ENTIER lie (analyse sur le texte entier, seul le début peint) ; le dépliage la garde (`deplierTextePost` passe par `corpsPublicationHTML`, c'était un `textContent`).
- **Prévenir.** Quand la base a CONFIRMÉ la publication (`_pubDone(true)`, app-08 — les quatre producteurs y passent), tous les noms possibles du texte que l'appareil ne connaît pas sont d'abord RÉSOLUS par la base (`resoudreTexte`), réponse ATTENDUE — celle d'une requête déjà en vol comprise (la carte, peinte avant l'insert, a pu la lancer) ; un nom resté sans réponse est redemandé une fois, et s'il reste douteux, la mention qu'il pourrait prolonger ne prévient personne (une notification manquée plutôt qu'au mauvais compte). La notification ne dépend donc pas de ce que le cache a croisé (publication rejouée depuis la file hors ligne après un rechargement, nom tapé à la main). Puis les identifiants des comptes nommés partent à `notifier_mentions('publication', <id>, [...])`, une fois par publication et par appareil. Une correction enregistrée (`enregistrerTextePublication`, app-04) ne prévient que les comptes NOUVELLEMENT nommés. Puis la push, par `_mentionnerServeur` (inchangé).
- **Le serveur** (`migrations/migration_mentions_publication_2026-12-12.sql`) : le genre `'publication'` exige une publication DE L'APPELANT, publiée dans la journée ou corrigée il y a moins de 10 minutes. Personne n'est prévenu pour une publication masquée, un repartage, ou une publication qui porte ou partage une activité que l'AUTEUR lui-même ne lit pas (`activite_masquee_pour_moi`) — `event_id` et `shared_data` sont libres à l'écriture, et sans cette règle n'importe qui sondait par le compte rendu qui est membre d'une activité privée (relecture indépendante du 2026-12-12). Sinon, seul un compte que le texte NOMME, non bloqué, qui pourra l'OUVRIR — jugé sur ce que l'AUTEUR voit déjà, rien d'autre : compte privé → ses abonnés acceptés ; activité PRIVÉE portée ou partagée → les membres qu'il voit (l'organisation ; s'il organise, invités et inscrits ; s'il vient, les participants validés, `participation_validee`). La réponse et la push (`sent` de `notify-call`) disent, pour un seul destinataire, s'il a été prévenu : une règle qui lirait une liste que l'auteur ne voit pas (invités, inscriptions en attente, blocages entre un tiers et l'organisation) en ferait une sonde (seconde relecture). Une seule fois par publication et par compte ; texte dérivé « <nom> t'a mentionné dans une publication », origine `serveur`. `'commentaire'` et `'message'` inchangés.
- **Toucher la notification.** Une mention vers une publication que l'appareil n'a pas chargée (le fil n'en lit qu'une page) est cherchée en base (`_lienPartageChercherPost`) puis ouverte ; une mention de groupe ouvre la conversation (`PassioMentions.ouvrirNotification`, appelé en tête d'`openNotifTarget`). En mémoire, supprimée ou hors serveur : le chemin d'avant.
- Télémétrie : `mention_inseree`, `mention_ouverte`.

## Pourquoi le NOM et pas l'identifiant @handle

21 comptes sur 23 portent l'identifiant attribué d'office par la migration du 2026-12-09 (`membre.<18 caractères>`) : l'insérer écrirait « @membre.9c1f0e2b… » dans le texte. Le nom est ce que les commentaires écrivent déjà, ce que le serveur sait vérifier et ce qu'un lecteur comprend. Un nom n'est pas une identité : le choix fait dans la boîte tranche entre homonymes ; sans choix, tous les homonymes nommés sont prévenus (la règle des commentaires).

## Invariants

- Coupures : `localStorage.passio_mentions_publications="0"` ou `window.PASSIO_MENTIONS_PUBLICATIONS=false` — le texte redevient du texte (échappé à l'octet près), la boîte ne s'ouvre plus, rien ne part.
- Le gestionnaire de la mention ne porte AUCUNE donnée (`ouvrirMentionPublication(event, this)`, l'identifiant est lu dans `data-mention`).
- La boîte n'a PAS l'identifiant `mention-box` des commentaires : l'écouteur de clic d'app-04 l'aurait arrachée.
- `openPost` n'appelle `corpsPublicationHTML` que derrière `typeof` : la fixture `tests/e2e/medias-proteges-local.cjs` reconstruit `openPost` sans elle.
- Une publication d'EXEMPLE (`_source === "seed"`) n'a jamais de mention.
- Le bloc CSS `MENTIONS-PUBLICATIONS` est en fin de feuille (CRLF).

## Limites connues

- Une légende de BOBINE est prévenue (même table), mais la visionneuse des bobines peint encore sa légende en texte : la mention n'y est pas cliquable.
- Une mention tapée sans passer par la boîte et dont l'orthographe diffère du nom (accent, espace) n'est ni liée ni prévenue — comme dans un commentaire.
- Un compte en blocage avec l'ORGANISATION d'une activité (pas avec l'auteur) est prévenu d'une publication qui porte cette activité, et la publication lui est cachée : la notification reste sans suite. C'est le prix de « pas de sonde » — l'auteur n'a pas à savoir qui l'organisation a bloqué.
- Dans une publication qui porte une activité PRIVÉE, une invitée qui ne vient pas ne prévient que l'organisation : elle ne voit pas la liste des participants, la mention ne la lui révèle pas.
- Si la base ne répond pas au moment de prévenir, une mention qu'un nom plus long pourrait prolonger ne prévient personne.

## Relecture indépendante (2026-12-12)

Cinq défauts trouvés, tous corrigés et verrouillés (chacun réinjecté : son test rougit) : la sonde des membres d'une activité privée (SQL ④) ; un nom court connu qui avalait un nom plus long, et la notification qui dépendait du cache (⑪) ; la carte tronquée qui ne liait pas comme le texte entier (⑫) ; un blocage avec l'organisation d'une activité ignoré (SQL ⑥) ; une boucle de requêtes pour un nom trouvé mais absent des noms connus (⑭) ; Entrée pendant une composition IME (⑬).

Seconde relecture (même jour, sur `d3ef49c`) : quatre corrections confirmées, deux défauts de plus, corrigés et verrouillés :
- **Sonde par un membre (important)** — une invitée qui ne vient pas apprenait, par le compte rendu, qui d'autre était invité ou inscrit en attente : la base ne la laisse pas lire ces listes. Le serveur ne juge plus que sur ce que l'auteur voit (SQL ⑥ bis, deux mutations de plus) ; le blocage d'un tiers avec l'organisation n'est plus lu du tout.
- **Course (important)** — la carte, peinte avant l'insert, lançait la résolution des noms ; si la publication était confirmée pendant qu'elle volait, la notification partait sur l'ancien cache (« @Marc Dupont » prévenait Marc). La requête en vol est attendue ; une panne fait redemander le nom, puis écarte la mention douteuse (⑮, ⑯, ⑰ — chaque défaut réinjecté, son test rougit).

Suite en production (Benjamin, 2026-12-12 au soir) : « @Léa Vulliet » tapé en entier dans « Modifier le texte » laissait la boîte ouverte, posée SOUS le champ — donc sur « Enregistrer » : l'appui choisissait la suggestion, la correction ne partait jamais. Un nom tapé en entier (celui d'un compte proposé) ferme maintenant la boîte (⑱, mesuré par `elementFromPoint`).

Verrous : `tests/e2e/mentions-publications.spec.js` (19) ; `tests/sql/migration-mentions-publication.test.sh` (86 contrôles, six mutations, fixture des définitions de production `tests/sql/fixtures/mentions-publication-prod-2026-12-12.sql`).
