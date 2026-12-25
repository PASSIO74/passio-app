# Journal — Partage, liens courts et aperçus, invitation, entonnoir des liens

> **Fiches déplacées TELLES QUELLES de `CLAUDE.md` le 2026-10-05.** `CLAUDE.md` est rechargé à
> chaque session et avait atteint 410 000 caractères (Claude Code alerte dès 40 000) : il ne garde
> plus que les règles qui valent partout. Ici vivent le récit, les mesures et les pièges de chaque
> lot — **à lire AVANT de toucher au domaine.** Un commentaire du code qui cite « CLAUDE.md § … »
> désigne une fiche de ce dossier : `grep -rn "<début du titre>" docs/journal/`.
> **Nouvelle fiche** : à la FIN du fichier de son domaine, titre `## <emoji> <TITRE> (AAAA-MM-JJ)`.
> Si elle porte une règle qui vaut pour TOUTE modification, une seule ligne de plus dans la section
> « Journal par domaine » de `CLAUDE.md` — jamais la fiche elle-même.

## Sommaire

- 🔗 DEUX BOUCLES DE PARTAGE SUR QUATRE ÉTAIENT ROMPUES — publication et profil (2026-10-03)
- 🖼️ LIENS COURTS ET APERÇUS — un partage montre enfin CE contenu (2026-10-04)
- 📣 INVITER JUSTE APRÈS AVOIR ORGANISÉ — le partage existait, personne ne s'en servait (2026-10-04)
- 👋 L'INVITATION — « Léa t'invite », et Léa suivie à la création du compte (2026-10-04)
- 📈 ENTONNOIR DES LIENS — LA MARCHE « COMPTE CRÉÉ » (2026-10-04)
- 🪧 L'AFFICHE DE LA RENCONTRE — un QR imprimable, suivi jusqu'à l'inscription (2026-11-01)
- 💌 « INVITER DES AMIS » — la porte contournait la boucle d'invitation (2026-11-09)
- ✂️ LIEN COMPACT ET MESSAGE COURT — le texte sous l'aperçu WhatsApp était illisible (2026-11-14)
- 🧭 AUDIT DES ROUTES NETLIFY — netlify.toml l'emportait sur _headers (2026-11-15)
- 🤝 « TU Y VAS AVEC QUELQU'UN ? » — le participant invite à son tour (2026-11-30)
- 📲 BANDEAU « INSTALLER » — un lien partagé, puis UN bouton (2026-12-01)
- 🧲 LA PAGE D'UNE PASSION SE PARTAGE — `/passion/<id>`, et on y publie (2026-12-12)
- 📱 INVITER SES CONTACTS DU TÉLÉPHONE — SMS / WhatsApp, rien n'est stocké (2026-12-17)
- 🚪 L'ACCUEIL PAR QR SE VOIT EN DIRECT — vert, rouge, sur le téléphone qui montre le QR (2026-12-25)

---

## 🔗 DEUX BOUCLES DE PARTAGE SUR QUATRE ÉTAIENT ROMPUES — publication et profil (2026-10-03)

Question de Benjamin : « comment avoir des millions d'utilisateurs ? ». Mesuré d'abord (canal ①) : **10 comptes, 0 créé
en 7 jours, 1 connecté en 7 jours, 8 appareils, 42 sessions de production en une semaine**. Le mur n'est pas la
capacité (500 comptes simultanés, visiteurs illimités) : c'est la **diffusion**. Or un lien partagé est le SEUL chemin
d'entrée de quelqu'un qui ne connaît pas PASSIO — et sur les quatre types de partage, deux menaient nulle part :
« Partager en dehors » une **publication** envoyait l'URL de l'accueil **en dur** (depuis le retrait de `#carnet-<id>`,
rien ne l'avait remplacé) ; « Partager le profil » fabriquait **`#user-<id>`, que personne ne lisait**. Bobines
(`#reel=`), rencontres (`#irl-event-`) et lives (`?live=`) étaient routés. Même famille que `#irl-event-` (2026-07-21)
et `#reel=` : **un lien fabriqué, envoyé, et lu par personne — sans une erreur nulle part.**
⚠️ **`_ouvrirLienPartage` (app-06) est le routeur des deux**, avec les règles des deux routeurs voisins (attendre l'app
sans consommer d'essai, cible mémorisée, corps sous `try`, hash nettoyé AVANT l'ouverture et seulement sur succès, rien
par-dessus landing/onboarding) plus deux propres : ⑥ une publication absente de la page chargée est cherchée **UNE
fois, de façon CIBLÉE** (`posts.author_id` puis `supaLoadPosts(0, auteur)`, fusion dans `supabasePosts`, jamais
`seed.posts` — la RLS tranche pour un compte privé, et le lien le DIT) ; ⑦ un compte **bloqué** n'est jamais ouvert.
⚠️ **`#post-<id>` est un préfixe RÉSERVÉ AU PARTAGE** : `openPost` pose `#post` SANS identifiant, donc le routeur ne
réagit jamais à sa propre navigation. Ne pas faire poser `#post-<id>` par `openPost`. `lienPartagePublication(id)` est
la seule source de cette URL. `first-run.js` reconnaît `user-` comme lien profond, et `ecranOccupe()` regarde
`#postDetailPage` (le hash est nettoyé avant l'ouverture : seul l'affichage dit qu'elle est à l'écran).
⚠️ **`openUserProfile` relit TOUJOURS le profil en base avant d'ouvrir** : au démarrage, cette lecture attend
l'initialisation du SDK — 15,7 s mesurées hors réseau (bac local), quelques ms en CI. D'où le délai large du cas ②.
⚠️ **LA GARDE DE BLOCAGE REGARDAIT LA VALEUR REÇUE, PAS LE COMPTE OUVERT — trouvé par la revue de sécurité
automatique APRÈS la fusion de #567, refermé en suite.** `openUserProfile` sait aussi retrouver un compte par son
**PSEUDO** (local, puis `ilike` en base, où `%` et `_` sont des jokers) : un lien `#user-<pseudo>` ouvrait donc un
compte BLOQUÉ, la garde ayant examiné une chaîne qui n'était pas son identifiant. Deux couches, chacune mesurée seule :
① le routeur n'accepte qu'un **identifiant de compte** (`LIEN_PARTAGE_COMPTE_RE` : uuid d'auth, ou `u_…` de
démonstration — pour qui `openUserProfile` ne tente jamais le pseudo), sinon « Profil introuvable » ; ② `openUserProfile`
re-juge le blocage sur le compte **RÉSOLU** quand la source est `"lien"`, et seulement elle — les autres appelants
gardent leur comportement. **Une garde posée sur l'entrée d'une fonction qui résout l'entrée autrement ne garde rien.**
⚠️ **« CE QUI RESTE » DE CE LOT EST FAIT LE LENDEMAIN** : les liens courts et leurs aperçus (section suivante).
Verrou : `tests/e2e/liens-partage-post-profil.spec.js` (9), **éprouvé par RÉINJECTION de six mutations** — routeur
rendu muet (3 rouges), recherche ciblée retirée (1), garde de blocage retirée (1), partage rendu à l'accueil (1), garde
de forme retirée (1 : ⑧), re-jugement sur le compte résolu retiré (1 : ⑧ bis).

## 🖼️ LIENS COURTS ET APERÇUS — un partage montre enfin CE contenu (2026-10-04)

Suite directe de la section précédente. Tous les liens étaient des **hash** (`/#post-<id>`) : un robot d'aperçu
(WhatsApp, iMessage, Messenger, Telegram…) ne lit JAMAIS le fragment, donc chaque partage s'affichait avec la carte
générique d'`index.html` — la même pour une randonnée, un profil ou une rencontre. En production, les trois boutons
« Partager en dehors » diffusent désormais **`/p/<id>`, `/u/<id>`, `/e/<id>`**, servis par
`netlify/edge-functions/apercu.js` : un **humain reçoit un 302** vers le lien profond en hash (les routeurs d'app-06 et
d'app-07 l'ouvrent comme avant, `?plk=` conservé s'il est valide), un **robot d'aperçu reçoit une page** qui décrit le
contenu. Cœur PUR dans `netlify/lib/apercu-coeur.js`, testé tel quel en Node.
⚠️ **C'EST DU CONTENU D'AUTRUI ÉCRIT DANS DU HTML SUR L'ORIGINE DE L'APPLICATION — un lot de sécurité.** Sept règles,
écrites en tête du cœur : lecture sous la **clé ANON seule** (jamais `service_role` « pour voir plus » : l'aperçu
publierait ce que la RLS refuse), auteur privé **re-vérifié** sur son profil (défense en profondeur sur la RLS de
`posts`), **un carnet (`vlog` non nul) n'a JAMAIS d'aperçu** (sa visibilité vit dans le jsonb, hors RLS — c'est le
client qui l'écarte), un compte privé ne livre ni bio ni photo, textes bornés en points de code et purgés des marques
bidirectionnelles puis échappés, image seulement depuis le seau PUBLIC `content` (`attachments`, `data:`, autre hôte,
`..` ou `%2e` : rien — `new URL` NORMALISE `a/%2e%2e/b` en `b`, d'où un refus sur la forme BRUTE), libellé de passion
seulement s'il est `active` (une passion retirée par la modération se tait), page **sans script** sous
`default-src 'none'` + `sandbox`, `noindex` (partager n'est pas publier sur Google).
⚠️ **JAMAIS `/bot/i` POUR RECONNAÎTRE UN ROBOT** : « CUBOT » est une marque de téléphone Android. La liste est
nominative ; un robot non reconnu retombe sur l'aperçu générique (l'état d'avant), un humain pris pour un robot voit un
lien « Ouvrir sur PASSIO ». Personne n'est bloqué. ⚠️ **ET UN JETON N'Y ENTRE QUE S'IL EST PROPRE AU ROBOT, jamais
au NAVIGATEUR INTÉGRÉ de la même application** — trouvé par la contre-revue `passio-red-team` du jour, après des gates
vertes : `snapchat` et `pinterest/` reconnaissaient aussi les vues web de Snapchat (« Snapchat/12.x ») et de Pinterest
(« [Pinterest/iOS] »), qui sont des HUMAINS — ils recevaient la page nue au lieu du 302, un tap de plus sur le canal
même que ce lot vise. Les robots y ont leur propre jeton (« Snap URL Preview », « Pinterestbot », « Pinterest/0. ») ;
Viber, Tumblr, Zalo, Mattermost, Rocket.Chat sont SORTIS faute de jeton propre connu, et Applebot aussi (indexation).
Le test ③ porte désormais sept navigateurs intégrés réels. Au passage : la liste des caractères invisibles est passée
aux classes Unicode (`\p{Cc}\p{Cf}\p{Zl}\p{Zp}`, le liant U+200D excepté) — la liste écrite à la main laissait passer
U+061C et U+200B, de quoi fabriquer un « PASSIO » visuellement identique sous le domaine officiel ; `imageSure` refuse
tout blanc dans l'URL brute (`new URL` retire tabulations et sauts de ligne AVANT de résoudre `..`) ; et
`shareMyProfile` (app-06), qui diffusait `location.href` sans aucun appelant dans le dépôt, est RETIRÉE — une fonction
morte qui double une vivante offre au prochain correctif un endroit plausible où se poser.
⚠️ **LA FORME COURTE N'EXISTE QUE LÀ OÙ LA FONCTION TOURNE** (production et previews Netlify) : en local, `/p/<id>`
serait un 404, `lienPartageDe` (app-06, SEULE source des trois formes) garde le hash. Un identifiant hors des formes
que la fonction accepte (mêmes expressions qu'elle, dont `LIEN_PARTAGE_COMPTE_RE` : un pseudo n'est pas un compte)
garde aussi le hash — sinon elle le renverrait à l'accueil. Coupures : `localStorage.passio_liens_courts_v1="0"` ou
`window.PASSIO_LIENS_COURTS=false`. Le service worker ne met JAMAIS `/p/`, `/u/`, `/e/` en cache (son
stale-while-revalidate garderait sinon un 302 ou une page d'aperçu à vie) : réseau seul pour une navigation, et HORS
LIGNE — une PWA installée capte le lien — il redirige vers le lien profond, que l'app ouvre depuis son repli
`index.html`, plutôt que vers la page d'erreur du navigateur.
⚠️ **La fonction n'est pas joignable depuis un bac de session** (HTTP `000` sur `passio-app.netlify.app`) : la preuve
en production est le job « Déploiement production » vert (le CLI assemble les Edge Functions, `../lib/` compris) puis
un `curl -A "WhatsApp/2.24" https://passio-app.netlify.app/p/<id>` depuis un poste.
Verrous : `tests/unit/apercu-liens.test.mjs` (14, dans `npm run verif` — l'enveloppe est appelée avec un faux
PostgREST qui NOTE chaque lecture et sa clé) et `tests/e2e/liens-partage-post-profil.spec.js` (+3 : ⑨ forme selon
l'hôte, coupure et hors forme ; ⑩ le CÂBLAGE des trois boutons ; ⑪ la branche du service worker). **Éprouvés par
RÉINJECTION de vingt mutations**, chacune rouge sur son cas : carnet non écarté (2), guillemet non échappé (2),
détection `/bot/i` (2), seau non vérifié (1), profil privé ignoré (2), page servie aux humains (1), auteur privé ignoré
(2), passion non filtrée (1), `plk` non validé (1), profil et activité contournant `lienPartageDe` (1 chacun), coupure
ignorée (1), forme non vérifiée (1), service worker sans garde (1) ; puis, après la contre-revue, jetons de navigateur
intégré remis (1), liste d'invisibles d'origine (1), blancs admis dans l'URL d'image (1), moitié de paire orpheline (1),
service worker qui intercepte hors navigation (1) ou qui met en cache (1).
⚠️ **RÉSIDUS NOMMÉS** : n'importe qui peut se dire robot et coûter jusqu'à trois lectures PostgREST par requête (la
fonction n'a pas `cache: "manual"`, donc rien n'est gardé au bord — c'est le cache du ROBOT que `max-age=300` vise) ;
le partage d'une BOBINE reste en `#reel=`, sans aperçu ; et l'assemblage de l'import `../lib/` par le CLI Netlify ne se
prouve qu'au déploiement.

## 📣 INVITER JUSTE APRÈS AVOIR ORGANISÉ — le partage existait, personne ne s'en servait (2026-10-04)

Mesuré en production le jour même (canal ① d'ADR-012) : **aucun lien partagé en sept jours** — pas un seul événement
`link` dans `telemetry_events` (rétention 7 j) — pour **six activités créées en trente**, 45 sessions de production et
2 comptes actifs dans la semaine. Les boucles de partage réparées la veille (liens courts, aperçus) ne servent à rien
si personne ne partage, et personne ne revient sur la fiche de SA propre activité pour l'envoyer. Le moment où l'on a
le plus envie d'inviter est celui où l'on vient d'organiser : `submitEvent` (app-07) appelle désormais
`proposerInvitationActivite(ev)` à la fin d'une CRÉATION réussie — fenêtre « Ton activité est en ligne », bouton
« Inviter mes amis » → `inviterActivite`, qui diffuse le lien de `lienPartageDe` (donc court en production, avec
l'aperçu titre/date/ville) et un texte qui nomme l'activité.
⚠️ **LE PARTAGE PART DU CLIC, JAMAIS DE LA FIN DE LA PUBLICATION** : la publication est asynchrone et
`navigator.share` exige un geste de l'utilisateur — appelé après un `await`, il est refusé. D'où une fenêtre et un
bouton, pas une feuille de partage ouverte d'office.
⚠️ **SEULEMENT SI L'ACTIVITÉ EXISTE POUR LES AUTRES** (`ok && backend && !editId`) : en local, hors ligne ou sur un
refus, le lien mènerait à « introuvable » ; une édition n'est pas une création. ⚠️ **On ne remplace jamais une fenêtre
ouverte pendant la publication** (envoi de la couverture, géocodage) : `openModal` n'empile pas. ⚠️ Télémétrie
`activite_invite_proposee` / `_partagee` / `_plus_tard` — **jamais un nom en `irl_create_`/`irl_join_`**, que le funnel
IRL compte (`irl-funnel.spec.js`). Coupures : `localStorage.passio_invite_apres_creation_v1="0"` ou
`window.PASSIO_INVITE_APRES_CREATION=false`.
⚠️ **LE CAS « ÉDITION » ÉTAIT VERT POUR UNE MAUVAISE RAISON** : le banc stubbait `supaUpdateEvent` à `null`, donc
l'enregistrement échouait et l'invitation ne pouvait pas partir de toute façon — la mutation « édition non exclue »
restait verte. Le cas pose désormais une écriture qui RÉUSSIT et vérifie que l'édition a abouti. **Un cas négatif qui
peut être vert pour une autre raison que la sienne ne prouve rien** : prouver d'abord que la prémisse tient.
Verrou : `tests/e2e/invitation-activite.spec.js` (6), **éprouvé par RÉINJECTION de sept mutations** — appel retiré
(3 rouges), serveur ignoré (1), édition non exclue (1), fenêtre ouverte remplacée (1), coupure ignorée (1), titre non
échappé (1), lien recopié à la main au lieu de `lienPartageDe` (1 — un espion est le seul moyen de le voir en local,
où les deux formes coïncident).

## 👋 L'INVITATION — « Léa t'invite », et Léa suivie à la création du compte (2026-10-04)

Suite des liens courts et de l'invitation après création d'activité. Un lien partagé arrivait ANONYME : rien ne
disait qui l'avait envoyé, et le compte créé au bout repartait sans un seul abonnement — un fil vide, alors que la
personne qui l'a fait venir est celle qu'il veut retrouver. Module unique en fin de section partage d'app-06.
① `lienPartageDe` signe le lien `?inv=<uuid>` quand un VRAI compte partage (jamais un `u_…`) ; l'Edge Function
(`destination`) et le service worker hors ligne ne laissent passer `inv` que s'il est un uuid. ⚠️ Il désigne
l'auteur d'ORIGINE et survit aux transferts. ② `capterInvitation()` tourne au CHARGEMENT d'app-06 : mémorise
`passio_invitation_v1` (clé d'APPAREIL, hors `ACCOUNT_SCOPED_KEYS` — elle doit survivre à la purge d'adoption),
retire `inv` de l'URL, ignore un appareil qui porte déjà un compte. ⚠️ **`MY_UID` est un `let` d'app-08 : dans le
monolithe de prod il est en TDZ à cet instant** — `_uidEstUnCompte` avale l'erreur, d'où le repli sur `passio_uid`
(`_appareilPorteUnCompte`). Le toast « Léa t'invite » part de la reprise bornée (dev) ou de `passio:app-ready` (prod).
③ `#authInvite` (création seulement, peinte par `majInvitationAuth`, appelée par `switchAuthTab`) ANNONCE
l'abonnement — ou la DEMANDE vers un compte privé — et porte « Ne pas suivre » (44 px).
④ **L'ABONNEMENT AUTOMATIQUE N'A LIEU QUE SI L'ANNONCE ÉTAIT À L'ÉCRAN.** `signUp` n'emporte `invite_de` dans
`user_metadata` que si `#authInvite` est visible ET nomme l'invitant en attente (`data-de` : un autre onglet peut
remplacer l'invitation pendant que le formulaire montre l'ancienne ; l'événement `storage` repeint). L'invitation
locale est consommée par l'envoi. ⑤ `appliquerInvitation(session)` — `boot` (après `supaInit`) et `onbFinish`
(quand `signUp` a rendu une session) — suit l'invitant annoncé UNE fois ; ⑥ une invitation de l'APPAREIL seul
(Google, téléphone partagé, lien fabriqué) est **PROPOSÉE** (« Suivre Léa ? » / « Non merci »), jamais imposée.
⚠️ **DEUX REVUES DE SÉCURITÉ AUTOMATIQUES ont refusé les deux premières rédactions**, à raison : la première
suivait d'office sur la seule foi de la clé locale (abonner quelqu'un à un compte qu'il n'a jamais vu nommé), la
seconde emportait l'invitation COURANTE au lieu de celle AFFICHÉE. **Un consentement vaut pour ce qui a été
montré, pas pour ce qui est en mémoire au moment du clic.**
⚠️ **`audit-passio` en a trouvé deux autres APRÈS 19 tests verts** : ① aucun test n'exerçait l'accueil AUTOMATIQUE
(tous appelaient `accueillirInvitation()` à la main — câblage supprimable sans un rouge) ; ② `invite_de` est
PERMANENTE, et le seul verrou (`state.user.invitationTraitee`, blob « le dernier qui écrit gagne ») ne tenait pas
un désabonnement fait entre un premier démarrage en « attente » et le suivant. Remèdes : fenêtre de **7 jours**
après la création du compte, et **tout geste manuel sur l'invitant clôt l'invitation** (`invitationGesteManuel`,
appelé par `toggleFollowUser`). ⚠️ **On n'efface PAS la métadonnée par `updateUser`** : l'événement `USER_UPDATED`
atteint le gestionnaire `onAuthStateChange` du chemin `onbFinish`, dont la garde d'appropriation bloquerait toute
écriture d'état — un effet de bord pire que le défaut. ⚠️ `Date.parse(created_at)` et PAS `supaTs` : `supaTs`
replie sur `Date.now()`, ce qui ferait passer un compte EXISTANT pour neuf ; `NaN` retombe du côté sûr.
⚠️ La proposition n'écrit son verdict que sur une RÉPONSE : fermée sans choix, remplacée (`openModal` n'empile pas)
ou « Suivre » qui échoue → reposée au démarrage suivant, trois fois au plus (`ignoree`). Un compte sans nom valable
n'est jamais annoncé (on ne fait pas consentir à suivre quelqu'un qu'on ne nomme pas). `diagLog` n'écrit qu'en
mémoire : les `catch` du module passent aussi par `tel.error` (`_invitationEchec`).
Coupures : `passio_invitations_v1="0"` ou `window.PASSIO_INVITATIONS=false`. Télémétrie : `invitation_accueil`,
`invitation_proposee`, `invitation_refusee`, `invitation_suivie` (`verdict`, `source` : compte | appareil).
Verrous : `tests/e2e/invitation-arrivee.spec.js` (27) et `apercu-liens.test.mjs` ② bis, **éprouvés par RÉINJECTION
de vingt-six mutations, chacune rouge**. ⚠️ **RÉSIDUS NOMMÉS** : l'invitation est perdue si le nom n'était pas résolu
avant l'envoi du formulaire et que la confirmation s'ouvre dans un autre navigateur ; une bobine (`#reel=`) n'est
pas signée ; au banc, une bulle `.fr-tip` recouvre la rangée d'onglets du formulaire d'auth (à vérifier en usage
réel, hors lot) ; l'annonce ajoute ~90 px en création, sous laquelle « Créer mon compte » descend d'autant.

## 📈 ENTONNOIR DES LIENS — LA MARCHE « COMPTE CRÉÉ » (2026-10-04)

Le pilotage suivait un lien partagé jusqu'à « ouvert (confirmé) » (`?plk=`), et s'arrêtait là : il ne
disait pas si l'ouverture avait fait NAÎTRE un compte — la seule mesure qui dise si les partages et les
invitations font venir du monde. ① `captureLinkOpen` (js/telemetry.js) mémorise le lien d'arrivée de
l'appareil, `passio_lien_arrivee_v1 = { lk, at }` (clé d'APPAREIL, hors `ACCOUNT_SCOPED_KEYS`, TTL
14 j, le DERNIER lien ouvert l'emporte) ; ② `tel.linkSignup(voie, { invite })` émet `link_signup`
(`correlation_id` = le lien) et CONSOMME la mémoire — une inscription, un signal.
⚠️ **ÉMIS SUR L'APPAREIL D'ARRIVÉE, PAS À LA CONFIRMATION** : `onbDoAuth` l'appelle quand `signUp`
rend un compte neuf (après la sortie « déjà utilisé », qui n'est PAS une inscription, et avant la
branche « à confirmer ») — le lien de confirmation s'ouvre souvent dans un autre navigateur, qui ne
sait rien du lien d'arrivée. Le chemin **Google** n'appelle jamais `signUp` sur l'appareil :
`signalerInscriptionViaLien(session)` (app-08, aux DEUX entrées de session, à côté de
`signalerInscriptionConfirmee`) le reconnaît à la première session d'un compte NEUF — créé il y a
moins de 30 min ET après l'ouverture du lien (`Date.parse`, jamais `supaTs`, qui replie sur
`Date.now()`). Un compte existant OUBLIE le lien (`tel.linkArrivalForget`), sinon il s'attribuerait au
prochain compte créé sur l'appareil. Sur une inscription qui rend une session, `onAuthStateChange`
passe AVANT la fin de `signUp` : c'est lui qui émet, et la mémoire consommée empêche le doublon.
⚠️ **LE PILOTAGE NE DÉDUIT RIEN** (`_touchLink`, dashboard/server/store.js) : il compte `link_signup`,
statut `signed_up` (« a fait venir un compte »), et `signupRate` se lit parmi les liens CONFIRMÉS
ouverts, jamais parmi les créés. Seul un `invite === true` compte comme invitant, un `delai_s` non
numérique devient `null` — une valeur venue du client ne fabrique rien. Visiteurs : « … puis inscrits »
croise les deux signaux du MÊME appareil.
⚠️ **LE TEST ③ ter D'`invitation-arrivee` A BLOQUÉ LE DÉPLOIEMENT DE #573** : `INVITANT` était
l'identifiant d'un VRAI compte de production — en CI le vrai SDK atteint la base et lisait son vrai
nom, en local la base n'est pas joignable (vert local et sur la PR, rouge sur `main`). Un identifiant
d'essai est FICTIF et mesuré absent de `profiles`, jamais recopié d'une requête.
Verrous : `tests/e2e/lien-inscription.spec.js` (8) et `dashboard/test/links-inscriptions.test.js` (5),
**éprouvés par RÉINJECTION de dix mutations**, chacune rouge (mémoire non posée, appel retiré, émis
avant « déjà utilisé », garde « compte neuf » retirée, mémoire non consommée, péremption retirée ;
inscription ignorée, taux sur tous les liens, invitant non booléen, statut absent).

---

## 🪧 L'AFFICHE DE LA RENCONTRE — un QR imprimable, suivi jusqu'à l'inscription (2026-11-01)

Lancement gratuit (`docs/PLAN_MONETISATION_2026-11-01.md`, phase 1 : recruter les hôtes, QR dans les
lieux partenaires). `js/affiche-rencontre.js` (hors bloc app, `window.PassioAffiche`) pose, à côté du
« QR d'accueil des participants » de l'organisateur, un bouton « Affiche à imprimer · QR d'inscription » :
une image A4 (1240 × 1754, 150 ppp) — passion, titre, date, lieu, prix, grand QR — à partager
(`navigator.share` avec fichier) ou enregistrer.

⚠️ **Le QR ne porte que 106 octets** (`qrEncode`, version 6 maximum, vérifiée par aller-retour). Lien
court `/e/<id>` (50, 69 avec un uuid) + `?plk=lk_…` (33) tiennent ; `?inv=<compte>` (41) en plus, non. Les candidats sont
ESSAYÉS dans l'ordre — tout, sans invitation, lien nu — et **le suivi prime sur l'invitation** : c'est
lui qui dit au pilotage combien de scans une affiche a produits. Le lien est créé (`link_create`) à la
fabrication, partagé (`link_share`, canal `affiche` ou `affiche_image`) au geste.

⚠️ **L'affiche est une IMAGE** : titre, lieu et passion (contenu d'un tiers pour qui scanne) sont
DESSINÉS sur un canevas, jamais injectés dans le DOM ; le prix passe par `fmtEventPrice` (ADR-009).
Le repli générique de `passionById` (« ✨ Passion », sans `id`) n'est jamais imprimé : on écrit
« Rencontre ».

⚠️ **La porte s'ancre sur `data-orga-qr`**, posé par la fiche (app-07) sur le bouton du QR d'accueil :
il n'existe que pour qui gère la rencontre, à venir et non annulée. La fiche est repeinte en
`innerHTML` : le module POSE un frère après chaque repeinte (observateur sur `#eventDetailContent`),
sans doublon, et `PassioAffiche.ouvrir` refuse à son tour une rencontre d'autrui.

**L'affiche générale des lieux** (`docs/lancement/affiche-lieu-partenaire.pdf`) porte un lien
fabriqué à la main, `?plk=affiche_lieu` : le pilotage l'accepte sans `link_create` (le magasin des
liens crée l'entrée à la première ouverture) — toutes ces affiches se comptent ensemble.

Mesuré le 01/11 : les QR d'une affiche à titre court et à titre de trois lignes, et celui de l'affiche
générale, **décodés par jsQR** depuis l'image produite (Chromium sans `BarcodeDetector` : le cas ③ de
la suite se saute là où le détecteur manque). Coupures : `localStorage.passio_affiche_rencontre="0"`,
`window.PASSIO_AFFICHE_RENCONTRE=false`. Verrou : `tests/e2e/affiche-rencontre.spec.js` (6).

**Audit `audit-passio` du même jour (aucun bloquant, quatre points repris avant fusion)** : ① le
doublon se cherche dans TOUTE la fiche, pas chez le voisin — UI-4B peut déplacer le bouton, et le
contrôle du seul voisin en reposait un second ; ② `qrAccepte` ne rend faux que sur « trop long »,
toute autre exception passe par `fail()` (sinon une panne du générateur se déguisait en « lien trop
long ») ; ③ le lien suivi n'est CRÉÉ (`link_create`) que si un identifiant de sa longueur
(`GABARIT_SUIVI`, 30 caractères) tient dans le QR — sinon le pilotage comptait un lien qui ne peut
pas s'ouvrir ; ④ le cas ③ de la suite ne dépend plus de `BarcodeDetector` : il relit l'image produite
au centre de CHAQUE module et la compare à `qrEncode` (0 écart exigé). Réinjections : QR décalé
d'un module, contrôle du seul voisin — chacune rend son cas rouge.

---

## 💌 « INVITER DES AMIS » — la porte contournait la boucle d'invitation (2026-11-09)

Le seul bouton « Inviter des amis » vivait dans Paramètres → Support (`shareBeta`, app-08) et ouvrait
une fenêtre « Partager la beta » qui diffusait **l'accueil nu** (`origin + pathname`) : sans `?inv=`,
l'invité n'était ni accueilli par le nom de l'invitant ni abonné à lui en créant son compte — toute
la boucle de la fiche 👋, contournée par sa propre porte. Le texte parlait avec la voix du fondateur
(« la beta… que je prépare, 5 min de test ») et promettait « leurs données restent sur leur
appareil », **faux depuis les comptes Supabase**.
① `inviterDesAmis(porte)` (app-06, fin de la section invitation) est la SEULE autorité : un vrai
compte (`_uidEstUnCompte`) diffuse le lien de SON profil, `lienPartageDe("user", MY_UID)` — signé
`?inv=`, court en production ; un visiteur, l'accueil sans invitant. Jamais `location.href` (jetons de
connexion dans le fragment, audit du 2026-11-06). Texte à la première personne
(`INVITATION_AMIS_TEXTE`). ② Le partage part du CLIC (`partagerOuCopier`, natif sinon presse-papiers) :
`shareBeta` et l'entrée du menu ⋯ l'appellent SANS `await`. ③ `link_create` + `link_share` partent au
geste par `tel.shareLink` ; le type reste `beta` (continuité du pilotage), la CIBLE nomme la porte :
`invite` (Support, inchangée), `invite_profil`, `invite_fil`.
④ **Trois portes** : Support (gardée), le menu ⋯ de mon profil (`openMainProfileMenu`, sixième entrée —
`ui-v6b-profil.spec.js` compte désormais 6), et le séparateur « Exemples PASSIO » du fil
(`.feed-exemples-sep-invite`, **compte seulement** : le lien d'un visiteur ne fait suivre personne ;
jamais sur une panne réseau — fiche ⚠️ de `passions-fil.md` du même jour). Le séparateur compare aussi
`data-invite` dans sa garde d'idempotence : sans elle, un compte connu APRÈS la première peinture
gardait le séparateur de visiteur. La classe `.share-box` est partie avec la fenêtre (seul émetteur).
Verrou : `tests/e2e/invitation-amis.spec.js` (4), **éprouvé par RÉINJECTION de sept mutations**, chacune
rouge : lien sans `?inv=` (①③④), ancien texte (①②), ancien `shareBeta` à fenêtre (①②), entrée du menu
retirée (③), bouton du séparateur retiré (④) ou offert au visiteur (④), lien de profil pour un
visiteur (②).

---

## ✂️ LIEN COMPACT ET MESSAGE COURT — le texte sous l'aperçu WhatsApp était illisible (2026-11-14)

Capture de Benjamin : sous l'aperçu (photo + titre), WhatsApp affichait le message suivi de
`https://passio-app.netlify.app/e/<id>?inv=<uuid 36>&plk=lk_<25>` — 150 caractères dont 90 de bruit.
① **Le lien court part en `?s=<jeton>`** : `compacterLienPartage(url)` (app-02) appliquée aux DEUX puits,
`ouvrirFeuillePartage` (après le calcul de `signe`, qui lit encore `inv=`) et `partagerOuCopier`. Jeton =
l'uuid de l'invitant en base64url (22) + le suivi sans son `lk_` (10) ; longueurs 32, 22 ou 10, rien d'autre.
② **L'application ne voit rien changer** : l'Edge Function (`lireJetonPartage`, `destination`) et le service
worker hors ligne redéploient `?plk=…&inv=…` vers le lien profond ; les formes longues restent lues (liens
déjà envoyés). Un morceau hors forme invalide le jeton ENTIER.
③ `tel.linkCreate` fabrique désormais `lk_` + 10 caractères `[a-z0-9]` (au lieu de `uid16()`, 25).
④ **Seule la forme courte `/[pue]/<id>` est compactée** ; en local (hash), avec un paramètre inconnu ou un
suivi à l'ancien format, le lien reste INTACT — on ne perd jamais une donnée pour gagner des caractères.
⑤ Messages raccourcis (l'aperçu montre déjà titre et photo) : « Ça te dit ? <titre>, <quand> à <ville> 👇 »,
« Je t'invite ! … Tu viens ? 👇 », « Viens voir <nom> sur PASSIO 👇 », « Regarde ce qu'a partagé <auteur> sur
PASSIO 👀 » (l'extrait n'est plus recopié — PAR-C10 tient : l'auteur reste nommé), « Regarde la bobine de… 🎬 ».
Verrous : `apercu-liens.test.mjs` ② ter et `lot12-partage.spec.js` ②bis.

---

## 🧭 AUDIT DES ROUTES NETLIFY — netlify.toml l'emportait sur _headers (2026-11-15)

Relevé né de la relecture de #920 : chaque route de `netlify.toml`, de `_headers` et des trois Edge Functions
(`/p/* /u/* /e/*` apercu, `/demo/*`, `/media/*`) confrontée à ce que `scripts/build.js` met dans `dist/`, puis
**mesurée en production** par `curl -D -` (jamais par le seul banc). Il n'existe ni `_redirects` ni règle
`[[redirects]]` : l'app route par le hash, les liens courts passent par l'Edge Function.

**Faux, corrigé :**
- **`netlify.toml` gagne sur `_headers`** pour un même en-tête sur un même chemin. `/sw.js` et `/manifest.json` étaient
  servis `no-cache` (règle du toml) pendant que `_headers` — et le banc `entetes-coherence` ②, qui ne lit QUE ce
  fichier — disaient `no-store`. Un vert sur une intention qui n'était pas servie. Le cache n'a plus qu'une source :
  `_headers` ; le toml ne garde que le bloc `/*` (CSP identique, ①). Verrou ⑤.
- **`/pilotage/manifest.webmanifest` servi en `application/octet-stream`** → `application/manifest+json`.
- Verrou ⑥ : toute règle de `_headers` doit correspondre à une source de `dist/` (aucune route morte aujourd'hui).

**Mesuré juste, laissé tel quel :**
- `js/vendor/*` (supabase-js, maplibre) et `fonts/*` sont servis `max-age=0, must-revalidate` (un 304 par ouverture),
  quand `app/*` est `immutable`. Écart VOULU, pas un défaut : Netlify applique la règle de cache aux 404 aussi, et un
  onglet resté sur l'ancienne version qui redemande `supabase-js-<ancienne>.js` après une montée, puis un retour arrière,
  garderait ce 404 un an — `app/*` a dû s'en défendre par une redemande `cache: "reload"` (scripts/build.js), les
  chargeurs de `js/vendor/` n'en ont pas. Ne pas y poser de cache long sans leur donner la même reprise.
- `/p/<id>?plk=…&a=1` → `302 Location: /?plk=…#post-<id>` : le 302 de l'aperçu ne recopie PAS la requête d'origine
  (seul `plk` passe, voulu). `/u/<id>` invalide → `/`. Un robot d'aperçu reçoit la carte (`max-age=300`, CSP bac à sable).
- `/media/…?width=192&quality=75&next=…` → `301` vers Supabase AVEC `&next=…` : le piège du 12/11 (Netlify recopie la
  requête dans le `Location` d'un 301 dont la cible n'a pas de requête), toujours là, toujours inoffensif — l'hôte cible reste
  Supabase, `object/public` ignore les paramètres. À re-mesurer si ce renvoi vise un jour autre chose qu'un objet public.
- Les réponses d'Edge Function ne reçoivent pas les `[[headers]]` : chacune pose son bac à sable (`sandbox; default-src 'none'`).
- 404 : page Netlify, `max-age=0` — aucune règle `immutable` n'y fuit (`/app.js` n'a plus de règle).

---

## 🤝 « TU Y VAS AVEC QUELQU'UN ? » — le participant invite à son tour (2026-11-30)

Question de Benjamin : « que peut-on faire pour améliorer l'app maintenant ? ». Mesuré d'abord (canal ①) :
**18 profils, 4 actifs sur 7 jours, 7 sur 30, 5 publications et 3 activités en 30 jours**. La technique tient ;
l'app est vide. Le levier codable : faire de chaque geste une occasion d'en amener un autre.

L'organisateur se voit proposer d'inviter juste après avoir créé (`proposerInvitationActivite`, 2026-10-04). Le
**participant**, jamais — or c'est à l'instant où il dit « je viens » qu'il a le plus envie de ne pas y aller seul.
`proposerInviterAmi(ev)` (app-07) pose, après une inscription « je viens » réussie, un bandeau non bloquant
(mêmes classes que `bandeauRappels`) : « Tu y vas avec quelqu'un ? » → `inviterActivite` (lien de `lienPartageDe`).

- **Un seul bandeau à la fois** : si `proposerRappelsActivite` rend `"proposer"`, on se tait (les rappels d'abord).
- **Seulement** une activité publique, du serveur, pas la mienne, pas annulée. Une **demande** en attente de
  validation compte quand même : toute participation à une activité serveur est une demande tant que
  l'organisation n'a pas validé — l'exclure éteignait le bandeau presque partout (piège trouvé en relisant
  `_etatParticipationAffiche`).
- **Une fois par activité** (`passio_inviter_ami_vus_v1`, 50 dernières). Télémétrie : `inviter_ami_propose`,
  `inviter_ami_plus_tard`, et le partage se compte déjà par `activite_invite_partagee` + `tel.shareLink`.
- Coupures : `localStorage.passio_invite_apres_inscription_v1 = "0"`, `window.PASSIO_INVITE_APRES_INSCRIPTION = false`.

Dans le même lot : **`goTo` ne rend plus rien tant que `state` est nul** (app-02). Un toucher de navigation
précédant la fin de `boot()` levait « reading 'currentMood' » (Android, production, 2026-11-30).

Verrou : `tests/e2e/inviter-ami-apres-inscription.spec.js` (5) — le ⑤ réinjecté sans la garde : rouge.

---

## 📲 BANDEAU « INSTALLER » — un lien partagé, puis UN bouton (2026-12-01)

Demande de Benjamin : « cliquer sur le lien et ensuite directement un bouton INSTALLER, tout très simple ».

**Mesuré avant** (iPhone 13 et Pixel 7 émulés, visiteur neuf) : le lien ouvre DIRECTEMENT le fil (`first-run.js`,
entrée directe). Le seul bouton « Installer l'application » (`#btn-install-app`) vivait sur la landing, qui n'est
plus montrée à un visiteur ; l'« entrée des Paramètres » citée par platform.js n'existe pas. **Aucune porte
d'installation visible au premier clic**, ni sur iPhone ni sur Android.

**Ce qui est posé** — `js/installer-bandeau.js` (autonome, styles injectés, enfant de `<body>`) : bandeau en bas du
fil, au-dessus de la barre de navigation : logo · « Installe l'app sur ton téléphone » · **INSTALLER** · ×.
- Android Chrome/Edge/Samsung/Opera : la fenêtre NATIVE (`beforeinstallprompt`, capté par platform.js) ; jusqu'à
  3 s d'attente si elle n'est pas encore arrivée (bouton « … »), sinon guide du menu ⋮ / ≡.
- Android dans une appli (WebView `; wv)`, Instagram, Facebook, Messenger…) ou Firefox : le MÊME lien part dans
  Chrome (`intent://…;package=com.android.chrome;S.browser_fallback_url=…`). Le fragment `#…` ne survit pas à
  la syntaxe intent ; chemin et paramètres (`?plk`) oui.
- iPhone Safari : Apple n'autorise AUCUNE installation par un bouton — guide en 3 étapes + flèche vers le bas.
- iPhone hors Safari (Chrome iOS, navigateurs intégrés) : « Ouvrir dans Safari » par `x-safari-https://` (iOS 17+).
  ⚠️ L'ancien bouton du même nom (app-09, cas 3) faisait `location.href = "https://…"` : il RESTAIT dans le même
  navigateur. Repli écrit si l'appli hôte bloque le schéma.

**Invariants** : jamais de mur (seulement sur `body.screen-feed-active`, z-index 900 < modales 10001) ; × le range
3 jours (`passio_installer_ferme_le`) ; disparaît sur `appinstalled` ou en mode installé. Coupures :
`localStorage.passio_ui_installer="0"`, `window.PASSIO_INSTALLER=false`. **Sous automate (`navigator.webdriver`)
il se tait** — une vingtaine de suites émulent un téléphone et un fixe imprévu y intercepterait des clics ; sa
suite l'appelle par `passio_installer_test="1"`. Verrou : `tests/e2e/installer-bandeau.spec.js` (8).

> **2026-12-03 → 2026-12-04** : réservé une journée à un compte connecté (#1200), le bandeau repart de nouveau au
> chargement, pour tout visiteur — fiche « L'INSTALLATION SE PROPOSE DE NOUVEAU DÈS LA PREMIÈRE OUVERTURE » de
> `docs/journal/comptes-inscription-legal.md`.

---

## 🧲 LA PAGE D'UNE PASSION SE PARTAGE — `/passion/<id>`, et on y publie (2026-12-12)

Demande de Benjamin : « il faut pouvoir partager une page de passion complète à l'extérieur de l'app — là je
voudrais envoyer le lien de la passion Métallerie dans un groupe WhatsApp pour qu'ils mettent du contenu, mais je
ne peux pas ». **Mesuré avant** : la page d'une passion (`openPassionExplorer`, une modale) n'avait ni bouton de
partage ni adresse — aucun routeur ne lisait un lien de passion, l'Edge Function ne connaissait que `/p/ /u/ /e/`.
La cinquième boucle de partage n'existait pas, et c'est celle qui sert à remplir une passion.

**Ce qui est posé** (interface : `docs/lots-ui/40-PARTAGE-PAGE-PASSION-2026-12-12.md`) :
① `lienPartageDe("passion", id)` (app-06) — `/passion/<id>` en production, `#passion-<id>` ailleurs. Un MOT et pas
une lettre : posté dans un groupe, le lien dit ce qu'il ouvre avant qu'on le touche. `compacterLienPartage` (app-02)
compacte aussi cette forme (`?s=`) ; le service worker la traite comme `/p/` (jamais en cache, hors ligne → lien profond).
② **Le routeur `_ouvrirLienPartage` lit `#passion-<id>`** (mêmes règles ①–⑤), plus trois propres : ⑧ la passion est
lue UNE fois en base (`passions`, lisible par tous ; une seconde lecture sur panne) et retenue pour la session
(`PassioPassions.retenirLue`, même chemin que `resoudreNomsManquants`) — hors ligne, l'appareil tranche seul
(`passionById` : son générique n'a pas d'`id`, c'est ce qui le distingue d'une vraie passion) ; ⑨ seule une passion
ACTIVE s'ouvre, et c'est la BASE qui le dit, même pour une passion que l'appareil sait nommer — retirée par la
modération, « Cette passion n'est plus disponible » ; ⑩ une page de ses publications est lue EN MÊME TEMPS
(`supaLoadPosts(0, null, { pagePassions })`, bornée à 2,5 s, `feedAddRealtimePost`) — arrivée plus tard, elle est
repeinte dans la page (`pexRafraichirPublications`, hôte `#pexPublications`).
⚠️ **UNE RÉPONSE DÉFINITIVE VIDE L'ADRESSE, UNE ABSENCE DE RÉPONSE LA GARDE** (`_lienPassionConclure`, seconde
contre-revue) : forme invalide, absente de la base ET inconnue de l'appareil, ou retirée → le hash part, sinon il
restait la première entrée d'historique — chaque fenêtre fermée depuis le Fil y retombait (`hashchange`, toast
« Passion introuvable » de nouveau) et `lienProfond()` (first-run) bloquait la carte de bienvenue. Sans réponse (hors
ligne, base muette) → « Impossible d'ouvrir cette passion pour l'instant », l'adresse est GARDÉE pour un rechargement
(règle ④), et un retour arrière qui y retombe ne réarme pas le routeur dans la session (`_lienPassionAbandons`).
③ **Aperçu** : `apercuPassion` (cœur PUR) — « <emoji> <nom> sur PASSIO », la photo PARTAGÉE de la passion (seau
public, règle ⑤), sinon l'illustration du référentiel (`/img/passions/<id>.webp`, `curated`/`legacy` seulement —
192 px, d'où `petite` → carte `summary`) ; lecture `status=eq.active` sous anon, UNE seule.
④ **Le visiteur** : « Publier » → porte de compte ; la page (modale) est REMPLACÉE par la porte, d'où `data-pex-page`
lu par `cibleOuverte` (first-run) pour la rouvrir après la création du compte (`rouvrirCible`, ou
`ouvrirLienPassion(id, rappel)` quand l'appareil ne la nomme pas encore — poser le hash y serait écrasé par le
`goTo` qui suit dans la même tâche) ; « Continuer à explorer » la rend (`continuerExploration`), et le
« ← Continuer à explorer » du formulaire aussi (`retourExploration`).
⚠️ **LA CONTRE-REVUE A TROUVÉ LE TROU APRÈS 8 TESTS VERTS** : `ouvrirAuth` (« Créer mon compte ») ferme la porte
puis RÉÉCRIT `retour.cible = cibleOuverte()` — or la page avait été remplacée par la porte : la cible devenait
`null`, et le compte créé retombait sur le Fil. Les cas ④ et ⑧ s'arrêtaient au bouton « Continuer », jamais à
« Créer mon compte ». Remède : la cible passion relevée par CETTE porte (même action) est gardée
(`passionGardee`) ; verrou ⑨ (le parcours entier, jusqu'à `apresAuthentification`).
⚠️ **Une ouverture PROGRAMMÉE appartient au compte ET à l'écran qui l'ont demandée** : un autre `MY_UID` ou un
autre écran principal l'annule ; une FENÊTRE ouverte entre-temps la fait attendre (20 essais, compteur à part) au
lieu d'être recouverte ; un hash de lien RESTÉ dans l'adresse (règle ④) ne la remplace pas — seul un lien NOUVEAU
(`hashchange`) le fait ; elle ne touche pas à l'adresse. La lecture ⑧/⑩ se règle dans tous les cas
(`.then(fin, fin)`) : un rejet laissait `_lienPassionEnVol` levé pour la session.
⚠️ **`#passion-<id>` est un préfixe RÉSERVÉ AU PARTAGE**, comme `#post-<id>` : la page pose « #modal ».
⚠️ **« metallerie » est AUSSI une passion d'exemple** (`PASSIONS_EXEMPLES`, app-01) : un banc qui veut exercer la
lecture en base ⑧ doit prendre un identifiant que rien ne connaît — le premier jet du cas ⑥ était vert pour une
autre raison que la sienne.
⚠️ **Le cas ⑧ ne mesurait pas l'adresse au bon moment** : la page pose « #modal » par-dessus, si bien que
« l'adresse n'est pas vide » restait vrai sur le défaut. Il la mesure APRÈS fermeture (retour sur « #explore »).
⚠️ **« Cuisine » a des dizaines d'exemples** : la page n'en montre que six, une publication réelle arrivée en retard
y est classée loin derrière — le cas ⑩ prend une passion sans exemple.
**Résidu nommé** : une confirmation d'e-mail ouverte dans un AUTRE navigateur (iPhone : WhatsApp ne partage pas le
stockage de Safari) ne retrouve pas la page — la mémoire du retour est locale. Le compte arrive au Fil ; la passion
se retrouve par la recherche.
Verrous : `tests/unit/apercu-liens.test.mjs` ⑯ (4), `tests/e2e/partage-page-passion.spec.js` (10) et
`tests/integration/outils-netlify-edge.test.mjs` (la route `/passion/*` au manifeste), **éprouvés par RÉINJECTION
de dix-neuf mutations, chacune rouge** : routeur muet, lecture en base neutralisée, passion retirée ouverte,
partage hors `lienPartageDe`, coupure ignorée, cible passion oubliée, « Continuer » sans rouvrir, ouverture
programmée qui vide l'adresse, visiteur sans porte, `ouvrirAuth` qui oublie la page, formulaire quitté sans la
page, pas de repeint tardif, appareil consulté avant la base, hash resté adopté, ouverture par-dessus une fenêtre,
lien mort gardé, retour arrière qui réarme le routeur, changement d'écran ignoré, lien sans réponse vidé.
⚠️ La mutation « retour arrière qui réarme » restait VERTE tant que le cas ⑤ comptait les toasts au bout de 2,5 s
(le second cycle n'en sort qu'après ~8 s) : il lit désormais l'état du routeur (`_lienPartage` nul).
`liens-partage-post-profil.spec.js` ⑪ suit la branche du service worker.

## Story de la rencontre — 2026-12-16

Benjamin : « quand je crée un événement il faut pouvoir le partager où on veut, en story par exemple ! S'il
reste 4 places et que je veux faire la promotion, il faut pouvoir le montrer et le partager où on veut ».

`js/story-rencontre.js` (`window.PassioStoryRencontre`) : une image 9:16 (1080 × 1920) — passion, titre,
date, lieu, prix, badge des places (« 🔥 Plus que 4 places ! », « Dernière place », « Complet · liste
d'attente »), QR + lien. Fenêtre « 📣 Faire la promo » : partager l'image (feuille du téléphone, image SEULE
pour qu'Instagram reste proposé), publier dans sa story PASSIO (image + sticker 📍 Activité), enregistrer,
copier le lien (sticker « Lien » d'Instagram), envoyer le message de promo. Portes : bouton « 📸 Partager en
story » de la feuille de partage d'une activité (option `story` d'`ouvrirFeuillePartage`), et pour
l'organisateur « 📣 Faire la promo en story » juste AVANT le QR d'accueil (l'affiche A4 garde sa place après).
Le message de partage d'une activité dit aussi les places quand il en reste ≤ 10 (`_messagePartageActivite`).

Invariants : un nombre d'inscrits INCONNU (`_inscritsInconnus`) ou une activité sans limite ne dessine aucun
badge ; titre et lieu sont DESSINÉS, jamais injectés ; une couverture qui teinte le canevas → image redessinée
sans photo ; le partage n'est compté (`tel.linkShare`) qu'au clic. Coupure : `passio_story_rencontre="0"`.
Verrou : `tests/e2e/story-rencontre.spec.js` (6).

---

## 📱 INVITER SES CONTACTS DU TÉLÉPHONE — SMS / WhatsApp, rien n'est stocké (2026-12-17)

Demande de Benjamin : inviter à une activité des gens qui n'ont pas encore PASSIO, et les pousser à installer l'app.
`openEventInvite` (app-07) s'appelle désormais « Inviter des personnes » et ouvre sur un bloc « Pas encore sur
PASSIO ? » → **📱 Inviter mes contacts** (`inviterContactsTelephone`).
- **Android (Chrome)** : sélecteur de contacts du SYSTÈME (`navigator.contacts.select`, ouvert DANS le geste — le
  lien est fabriqué après), plusieurs à la fois ; une ligne par contact AVEC numéro, boutons `sms:` et `wa.me`
  préremplis. Le nom est peint en `textContent`.
- **iPhone / ordinateur** : aucun sélecteur sur le Web → la feuille de partage (`_inviterParLien`, ou le lien
  privé `#ic-` pour une activité privée gérée).
- Le message porte le lien de partage signé `?inv=` (canal de suivi `contacts`) et « Installe PASSIO (gratuit)
  pour voir qui vient » ; l'arrivée reprend le circuit existant (aperçu, bandeau Installer, invitant suivi).
⚠️ **PASSIO ne lit pas le répertoire, ne stocke AUCUN numéro et n'envoie aucun SMS** : le message part du téléphone
de qui invite (RGPD — les contacts sont des tiers ; et zéro coût). Ne pas « améliorer » en remontant les contacts
au serveur. Les numéros passent par `_numeroSms` / `_numeroWhatsApp` (chiffres seuls) avant tout `href` (socle
d'échappement). Coupures : `localStorage.passio_invite_contacts_v1="0"`, `window.PASSIO_INVITE_CONTACTS=false`.
Verrou : `tests/e2e/inviter-contacts.spec.js` (4).

> **2026-12-17 (suite, retour de Benjamin : « je ne peux pas envoyer à mes contacts » depuis le formulaire de
> création)** : le bouton n'existait que sur la fiche d'une activité DÉJÀ créée. Le formulaire « Créer une
> activité » (bandeau d'invitation directe) porte désormais **📱 Mes contacts (SMS, WhatsApp)** : l'activité n'a
> pas encore de lien, on note l'intention (`ctx.contacts`, bouton de publication « Publier et inviter mes
> contacts ») ; la fenêtre d'après publication (`proposerInvitationActivite(ev, null, true)`) met alors
> **📱 Inviter mes contacts** en premier, qui ouvre « Inviter des personnes » ET le carnet dans le même geste.
> Sans demande, ce bouton y reste proposé en second. ⚠️ Classe propre `ev-invite-contacts-creation`, JAMAIS
> `ev-invite-ajouter` (les suites de l'invitation directe la visent en mode strict). Verrou : ⑥ ⑦ de
> `tests/e2e/inviter-contacts.spec.js`.

---

## 🔒 INVITATION PRIVÉE — LA PAGE S'OUVRE SANS COMPTE (2026-12-18)

Demande de Benjamin : le lien d'une activité doit ouvrir SA page, même sans l'app ; puis on installe pour s'inscrire.
**Cas vécu** : sur iPhone, une personne qui a l'app touche un lien `#ic-` → Safari s'ouvre, SANS session, sur le Fil.

- **Page `#invitationApercu`** (app-07, `_ouvrirApercuInvitation`) : montrée dès le chargement quand l'appareil n'a
  aucune session ; titre, date, lieu, description, « Je participe », « J'ai déjà un compte », « Installer l'app ».
  Contenu d'autrui en `textContent`. Enfant de `<body>`, z-index 950 (bandeau 900 < page < formulaire 10000).
- **`apercu_invitation_activite(id, code)`** (`migration_apercu_invitation_2026-12-18.sql`) : SEULE lecture ouverte à
  `anon`, sur présentation du code du lien. Jamais l'adresse exacte, le contact, ni les inscrits ; n'inscrit personne.
  Sans la migration, la page s'ouvre quand même, sans les détails.
- ⚠️ **iPhone : un site ne peut PAS ouvrir l'app de l'écran d'accueil depuis un lien**, et elle ne partage pas sa
  session avec Safari. `webapp://` (iOS 26) a été écarté : non documenté, chemin ignoré, erreurs rapportées dans Safari.
  Contournement : « J'ai déjà l'app sur mon iPhone » copie le lien ; dans l'app installée, Rencontrer porte
  « Coller une invitation » (`collerInvitation`, liens privés ET publics). Android ouvre les liens dans l'app
  installée par le système.
- ⚠️ Le lien est un secret AU PORTEUR : une personne retirée qui l'a gardé revoit l'aperçu hors connexion tant que
  l'organisation n'a pas touché « Renouveler le lien ». Elle ne rejoint pas pour autant (`rejoindre_par_code`).
- ⚠️ Une session présente mais pas encore prête n'est pas un visiteur : on lui laisse ~8 s avant de montrer la page.

Verrous : `tests/e2e/invitation-sans-compte.spec.js` (7), ⑨ de `tests/sql/migration-activites-privees.test.sh`.

---

## 🚪 L'ACCUEIL PAR QR SE VOIT EN DIRECT — vert, rouge, sur le téléphone qui montre le QR (2026-12-25)

Demande de Benjamin après les essais du 24/12 (7 arrivées pointées sur 10 au réveillon) : l'organisation ne voyait
que « N sur place », relu toutes les 12 s ; un REFUS ne se voyait que sur le téléphone qui scannait.

- Fenêtre du QR (`_suivreAccueilDirect`, app-07l) : bandeau AU-DESSUS du QR (jamais dessus : la personne suivante
  scanne pendant ce temps), puis la liste des passages. Vert ✓ validé·e ou déjà arrivé·e ; rouge ✕ pas inscrit·e, en
  attente, « plus de place », hors horaires ; orange ! entré·e par le code alors que sa demande n'est pas validée (la
  règle « le code remis sur place est la preuve » n'a pas changé : l'organisation le voit et tranche).
- Lecture toutes les 2 s (`ACCUEIL_DIRECT_MS`, délestable), fenêtre ouverte et page visible seulement ; l'écran reste
  allumé ; 8 s sans lecture réussie → « Connexion perdue » (un écran figé ne vaut pas « personne n'a scanné »).
- Base : `migration_accueil_en_direct_2026-12-25.sql`. `accueil_direct` (organisation seule) lit les arrivées et le
  dernier refus par personne, noté dans `pointage_essais` APRÈS le bon code, effacé sous 24 h. Sans la migration :
  l'écran d'avant.
- Activité PRIVÉE : `supaLoadEvents` ne rend rien à qui n'est pas invité, et son scan n'atteignait jamais la base. Il
  part maintenant quand même (`_chargerSortieDuPointage`).
- ⚠️ Limite : une personne SANS compte (ou déconnectée) ne laisse rien à l'accueil, son téléphone lui demande de se
  connecter. Ne pas ouvrir `pointer_par_code` à `anon` pour cela sans plafond ni revue.

- Un passage n'est ANNONCÉ que s'il est nouveau ET récent à l'heure du serveur (`maintenant`) : ni l'historique à
  l'ouverture, ni un vieux passage qui remonte dans les 30. Le 11e essai en 10 min et un code faux n'affichent rien.

Verrous : ⑥ à ⑫ de `tests/e2e/pointage-serveur.spec.js`, `tests/sql/migration-accueil-en-direct.test.sh` (20).
