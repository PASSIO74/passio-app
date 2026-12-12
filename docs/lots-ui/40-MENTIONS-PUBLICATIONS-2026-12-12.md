# 40 — Mentions @ dans les publications (2026-12-12)

## La demande

Benjamin, le 2026-12-12, capture du Studio (« Une belle découverte 😁 @lea » dans « Ton message ») : « Il faut pouvoir marquer les utilisateurs avec le @ dans les posts ».

## Avant

Les commentaires (app-04, ASTRA-24) et les messages de groupe savaient mentionner : boîte de suggestions, `@Nom` cliquable, notification écrite par le serveur (`notifier_mentions`). Le Studio, non : « @lea » restait du texte, sans suggestion, sans lien, et personne n'était prévenu.

## Ce qui change

Un module autonome, `js/mentions-publications.js` (IIFE `window.PassioMentions`), chargé AVANT le bloc app — comme `first-run.js`, parce que `boot()` peint le fil dès sa première microtâche.

- **Écrire.** Dans « Ton message » (`#postText`) et « Modifier le texte » (`#pubTexteEdit`), taper `@` ouvre la boîte `#mentionBoxPublication` : les comptes RÉELS que l'appareil connaît (`state.seed.users`, identifiant uuid), puis, dès 3 lettres, la recherche de personnes (`supaSearchUsers`, app-08 — par nom, ou par identifiant choisi). Ni soi, ni un compte bloqué, ni un personnage de démonstration (`u_…`). `@` seul : les comptes que je suis. Le nom en gras, l'identifiant dessous s'il a été CHOISI (un `membre.<…>` attribué d'office n'est pas montré). Toucher une ligne (ou Entrée, flèches, Échap) insère `@Nom du compte ` ; le champ garde le focus et le clavier reste ouvert (`mousedown` + `preventDefault`, comme la boîte des commentaires). Un nom de plusieurs mots se tape aussi (« @Marc D » propose « Marc Dupont » ; la recherche en base ne part que pour le premier mot). Une composition en cours (clavier prédictif, IME) garde Entrée et Tab.
- **Lire.** `corpsPublicationHTML(texte, p)` (app-02) peint le texte de la carte du fil, de la page de la publication (`openPost`) et de la carte citée : tout est échappé, et chaque `@Nom` d'un compte réel connu devient `<span class="post-mention" role="button" data-mention="<uuid>">` — le toucher ouvre son profil (`openUserProfile(id, "mention")`) et PAS la publication. Le plus long nom gagne (« @Nina Costa » avant « @Nina ») ; comparaison sans casse mais avec les accents, comme le serveur. Un `@…` que l'appareil ne connaît pas — et, après un nom connu, tout nom PLUS LONG possible (« @Marc Dupont » quand seul « Marc » est en mémoire) — est demandé à la base (une requête groupée sur `profiles.username`, 24 noms au plus ; chaque nom demandé est daté et n'est pas redemandé avant 10 min, une minute après une panne), puis le texte est repeint SUR PLACE (pas de `renderFeed()` : une vidéo en lecture ne redémarre pas). Les comptes ainsi résolus sont gardés dans le module (`resolus`) : `cacheRemoteProfile` ignore le compte courant, et `state.seed.users` ne survit pas à un rechargement. « Lire la suite » ne coupe pas une mention (`coupureTextePost`), et la carte tronquée lie exactement ce que le texte ENTIER lie (analyse sur le texte entier, seul le début peint) ; le dépliage la garde (`deplierTextePost` passe par `corpsPublicationHTML`, c'était un `textContent`).
- **Prévenir.** Quand la base a CONFIRMÉ la publication (`_pubDone(true)`, app-08 — les quatre producteurs y passent), tous les noms possibles du texte que l'appareil ne connaît pas sont d'abord RÉSOLUS par la base (attendus, `resoudreTexte`) — la notification ne dépend pas de ce que le cache a croisé (publication rejouée depuis la file hors ligne après un rechargement, nom tapé à la main) — puis les identifiants des comptes nommés partent à `notifier_mentions('publication', <id>, [...])`, une fois par publication et par appareil. Une correction enregistrée (`enregistrerTextePublication`, app-04) ne prévient que les comptes NOUVELLEMENT nommés. Puis la push, par `_mentionnerServeur` (inchangé).
- **Le serveur** (`migrations/migration_mentions_publication_2026-12-12.sql`) : le genre `'publication'` exige une publication DE L'APPELANT, publiée dans la journée ou corrigée il y a moins de 10 minutes. Personne n'est prévenu pour une publication masquée, un repartage, ou une publication qui porte ou partage une activité que l'AUTEUR lui-même ne lit pas (`activite_masquee_pour_moi`) — `event_id` et `shared_data` sont libres à l'écriture, et sans cette règle n'importe qui sondait par le compte rendu qui est membre d'une activité privée (relecture indépendante du 2026-12-12). Sinon, seul un compte que le texte NOMME, non bloqué, qui pourra l'OUVRIR (compte privé → abonnés acceptés ; activité portée ou partagée → ceux à qui elle est ouverte et qui ne sont pas en blocage avec son organisation) ; une seule fois par publication et par compte ; texte dérivé « <nom> t'a mentionné dans une publication », origine `serveur`. `'commentaire'` et `'message'` inchangés.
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

## Relecture indépendante (2026-12-12)

Cinq défauts trouvés, tous corrigés et verrouillés (chacun réinjecté : son test rougit) : la sonde des membres d'une activité privée (SQL ④) ; un nom court connu qui avalait un nom plus long, et la notification qui dépendait du cache (⑪) ; la carte tronquée qui ne liait pas comme le texte entier (⑫) ; un blocage avec l'organisation d'une activité ignoré (SQL ⑥) ; une boucle de requêtes pour un nom trouvé mais absent des noms connus (⑭) ; Entrée pendant une composition IME (⑬).

Verrous : `tests/e2e/mentions-publications.spec.js` (15) ; `tests/sql/migration-mentions-publication.test.sh` (69 contrôles, quatre mutations, fixture des définitions de production `tests/sql/fixtures/mentions-publication-prod-2026-12-12.sql`).
