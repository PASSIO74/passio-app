# Checklist de commercialisation — PASSIO

**Refondue le 2026-09-10.** La version précédente datait du **2026-06-12** et cochait
« Wallet — score, Passia, quêtes, boutique » et « CDV — carnets, favoris, lives » :
deux fonctionnalités **retirées** depuis par ADR-009 et ADR-011. Elle affirmait donc
que le produit était prêt sur des écrans qui n'existent plus.

> ⚠️ **Une checklist périmée est pire qu'aucune checklist** : elle donne la
> confiance sans la preuve. Toute ligne cochée ici porte sa date et sa mesure.
> Ce qui n'a pas été mesuré est écrit « non mesuré », jamais coché.

---

## ⛔ Les deux seuils, à ne jamais confondre

|  | **A — Envoyer à des testeurs** | **B — Commercialiser** |
|---|---|---|
| Quoi | beta gratuite, quelques dizaines de personnes | encaisser de l'argent, ouvrir au public |
| Statut au 2026-09-10 | **possible**, une fois les trois points ① ② ③ ci-dessous réglés | **impossible en l'état** — voir « Ce qui bloque B » |

Un défaut acceptable en A peut être rédhibitoire en B. L'inverse n'est jamais vrai.

---

## ⛔ Ce qui bloque B (commercialiser) — aucun n'est un détail

- [ ] **Aucun chemin d'encaissement n'existe.** Pas une ligne : ni Stripe, ni PayPal,
      ni Paddle, ni achat intégré. Recherche exhaustive du dépôt, 2026-09-10.
      `openPassionPaywall` le dit d'ailleurs honnêtement à l'écran : « Cette formule
      n'est pas encore ouverte : aucun paiement n'est possible aujourd'hui ».
      **« Je commercialise » est aujourd'hui une intention, pas un état du produit.**
- [ ] **Les CGU en vigueur décrivent un service GRATUIT — et l'exonération de
      responsabilité repose explicitement dessus.** Art. 2 : « fourni gratuitement,
      EN L'ÉTAT, sans aucune garantie ». Art. 10 : « **Le service étant fourni
      gratuitement**, en phase de test et sans garantie, sa responsabilité ne peut
      être engagée… ». Encaisser un euro rend ces deux articles faux et fait tomber
      le bouclier avec eux (clause abusive présumée, art. R212-1 code de la
      consommation). Les articles 2 et 10 doivent être **réécrits**, pas complétés,
      et `PASSIO_CGU_VERSION` incrémentée avec eux.
- [ ] **Aucune CGV, aucune information précontractuelle, aucun droit de
      rétractation.** Les mots « CGV », « rétractation », « remboursement »
      n'existent nulle part dans le code. Vendre exige : information précontractuelle
      (L221-5), bouton « commande avec obligation de paiement » (L221-14),
      rétractation 14 jours (L221-18) ou renonciation expresse pour un contenu
      numérique fourni immédiatement (L221-28 13°), confirmation sur support durable
      (L221-13). **Aucun de ces éléments n'existe.**
- [x] **FAIT le 2026-12-24 : régime « entrepreneur » (SIRET, RCS Annecy).** Ce qui suit est l'état d'avant. ~~Le régime de l'éditeur est « particulier ».~~ `PASSIO_EDITEUR.regime =
      "particulier"` : l'anonymat vis-à-vis du public est réservé au **non-professionnel**
      (LCEN art. 1-1, II). Commercialiser fait tomber cet abri. Il faut une structure,
      un SIRET, et basculer sur `"societe"`. ⚠️ **La branche `"societe"` exige en dur
      `capital`, `rcs` et `tvaIntra`** — trois champs qu'un micro-entrepreneur en
      franchise de TVA n'a pas : elle afficherait « [à compléter] » sur des lignes que
      la loi ne lui demande pas. À adapter **avant** de basculer.
- [x] **Le consentement aux CGU est enregistré côté serveur (corrigé le 2026-09-10).**
      Il ne vivait que dans `state.user.cgu`, EN MÉMOIRE : deux chemins l'effaçaient (le
      retour par « Se connecter », puisque `signUp` ne rend pas de session depuis
      « Confirm email », et `purgeAccountScopedData()`, dont `STATE_KEY` est le premier
      élément). En cas de litige — typiquement une rencontre qui tourne mal — rien ne
      prouvait que la personne avait accepté l'art. 7 ni l'art. 10 : c'était le bouclier
      lui-même qui était en cause. Il part désormais dans `user_metadata` (`cgu_version`,
      `cgu_accepted_at`, `confidentialite_version`), la seule mémoire qui survive à la
      confirmation d'e-mail, au changement d'appareil et à la purge locale ; le retour
      Google a son propre chemin (`passio_oauth_cgu` relu puis posé par `updateUser`,
      avec lecture de `{ error }`). ⚠️ **La version compte autant que la date** : sans
      elle, « a accepté » ne dit pas QUOI.
      ⚠️ **Re-mesuré le 2026-09-12 : 0 compte sur 7 porte `cgu_version`, et ce n'est PAS
      un défaut** — le dernier compte de production date du 2026-09-09, la veille du
      correctif. À revérifier sur le PREMIER compte créé après l'ouverture
      (`raw_user_meta_data ? 'cgu_version'`), et pas avant : zéro trace ne prouve rien
      tant que personne ne s'est inscrit.
- [ ] **« PASSIO » n'est ni déposé, ni disponible en domaine**, et les CGU affirment
      pourtant en détenir la propriété. À vérifier auprès de l'INPI avant toute
      dépense de communication.

---

## 🚀 Ouverture PUBLIQUE et GRATUITE — le lot du 2026-09-11 (seuil A′)

Benjamin a précisé le sens de « commercialiser » : **rendre l'application publique,
gratuitement, et la faire utiliser par un maximum de personnes** — pas encaisser. Le
seuil B ci-dessous ne s'applique donc pas ; c'est le seuil A poussé au public. Ce qui le
séparait de l'état du matin (re-mesure du 11/09) est fermé par un lot serveur + client +
exploitation : `docs/OUVERTURE_PUBLIQUE_2026-09-11.md` (mode d'emploi et gestes restants).

- [x] Oracle `is_conv_member` fermé à `anon` ; `events.conv_id` privé ; policies de messagerie
      au rôle `authenticated` (zéro ligne, aucune erreur pour un visiteur).
- [x] Bloquer a un effet : follows, messages 1:1, commentaires, j'aime, commentaires de
      rencontre, notifications.
- [x] Débit borné par compte sur 12 tables (3 + 9) et plafond global sur les deux tables à
      INSERT anonyme.
- [x] `reports.status` + `npm run moderation traiter` + **alerte quotidienne** (issue
      `[MODÉRATION]`) — un signalement a enfin un destinataire ET un statut.
- [x] Canaux Realtime privés (policies + client avec sonde de repli).
- [x] Seau `attachments` privé, pièces jointes par URL signée.
- [x] Compte privé = abonnement sur demande (statut serveur, Accepter/Refuser depuis la cloche).
- [x] Code d'accès levé par défaut ; SDK et MapLibre auto-hébergés et épinglés, CSP sans CDN.
- [x] Sauvegarde quotidienne chiffrée, déchiffrée et relue à chaque run (artefact 30 jours).
- [x] Politique §8 alignée sur les purges réelles (7 j / 30 j), version `2026-09-11`.
- [x] **Red team du lot** (agent adversarial, lecture seule, vérifié en prod) : XSS par
      sonnerie d'appel (P0) fermé ; UPDATE de `conv_messages`/`post_comments` gardés et
      identifiants figés (P1) ; sonnerie refusée à un compte bloqué et bornée en cadence ;
      identifiant d'appel aléatoire ; demandes d'abonnement en attente masquées aux tiers ;
      `realtime:db`/`conv_specific:` privés avec policy ; ordres d'hôte d'un live vérifiés ;
      URL signée à 1 h ; `target_type` sous liste blanche + CHECK ; notification
      d'abonnement écrite par le serveur.
- [x] **Collée le 2026-09-12** : `migrations/migration_ouverture_publique_2026-09-11.sql`,
      verdict **13 × OK**, et c'est la version CORRIGÉE (PR #341) qui est en base — vérifié
      sur le texte de la policy et la définition du trigger, ce que le verdict ne distingue pas.
- [ ] **Tableau de bord Supabase** : Realtime « Allow public access » OFF ; Anonymous
      sign-ins OFF ; HaveIBeenPwned ON. **C'est tout ce qui reste**, et cela ne vit ni dans
      le dépôt ni dans la base.
- [x] **DKIM/DMARC de `passio-app.fr`** : les quatre enregistrements résolvent (mesuré le
      2026-09-12, `npm run verif:dns`). Reste chez Brevo à marquer le domaine « authentifié ».
- [x] Sauvegarde lancée le 2026-09-12, run **vert**, archive chiffrée déchiffrée et relue
      dans le même run.

## ① ② ③ Ce qui doit être réglé avant d'envoyer à des testeurs (seuil A)

- [x] **① DKIM et DMARC sont POSÉS (mesuré le 2026-09-12, pas déduit).** Ce point a
      longtemps été décrit comme **le** défaut qui tue une beta en silence, et il est resté
      « ouvert » des jours durant faute d'un moyen de le MESURER — une absence de plainte
      ressemble à une absence de défaut. Contrôle sur le DNS public (8.8.8.8 et 1.1.1.1),
      avec témoin négatif : les **quatre** enregistrements résolvent (`brevo-code`, les deux
      CNAME `brevo1/brevo2._domainkey`, `_dmarc` en `p=none`), et la cible des CNAME n'est
      **pas** complétée par le domaine — le point final a bien été posé. Rejouable :
      **`npm run verif:dns`**.
      ⚠️ **Nécessaire n'est pas suffisant** : Brevo doit encore marquer le domaine
      « authentifié », et cela ne se lit pas depuis le DNS. Quota gratuit : **300 e-mails/jour**,
      donc ~300 inscriptions confirmables par jour au plus.
- [x] **② Le code d'accès est LEVÉ (2026-09-11).** Il ne s'arme plus que sur adhésion
      (`passio_gate_actif = "1"`) ; `access-gate.spec.js` l'arme lui-même. Quand il est
      armé (préproduction), **les mentions légales, les CGU et la politique se lisent
      SANS lui**, depuis l'écran du rideau (LCEN art. 1-1 — `js/legal-textes.js`, verrous
      dans `access-gate.spec.js` et `dist-build.spec.js`). Ce n'était pas une barrière de
      sécurité : le hash est dans le JavaScript livré et un code à 4 chiffres se retrouve
      par force brute en quelques secondes.
- [x] **③ Les signalements ont un destinataire (2026-09-11)** : statut en base
      (migration à coller), `npm run moderation traiter`, et l'alerte quotidienne qui
      ouvre une issue `[MODÉRATION]` dès qu'un signalement attend plus de 24 h.

---

## ✅ Corrigé le 2026-09-10 (audit go/no-go)

- [x] **Le contenu de démonstration se dit à tout le monde.** L'étiquette
      « Exemple PASSIO », les chiffres muets et le refus de participation étaient
      conditionnés à `estVisiteur()` : ils s'éteignaient **à la création du compte**,
      donc pour exactement les personnes à qui l'app est envoyée. Mesuré :
      **550 publications de démonstration et 29 comptes fabriqués** contre
      **33 publications réelles** en production — un fil fabriqué à 94 %, sans
      étiquette, et une inscription possible à une rencontre qui n'existe pas.
      Verrous : `first-run.spec.js` (47 verts, dont 2 cas neufs).
- [x] **La notification de message privé était branchée sur une fonction morte.**
      `_notifierMessage` n'était appelée que par `supaSendMessage`, **sans aucun
      appelant dans le dépôt** : le correctif du 2026-09-09, ses 12 verrous et sa
      fiche portaient sur un chemin que personne n'emprunte. Mesuré : **0 ligne
      `notifications` de type `message`** en production, y compris après déploiement.
      Rebranché sur les deux vraies voies (texte et média), fonction morte retirée,
      et un 13ᵉ verrou mesure désormais **le câblage**, pas la fonction.
- [x] **Quatre portes de signalement sur cinq annonçaient un succès sans le vérifier.**
      `reportUser`, `reportPost`, `reportCommentEntry`, `reportEvent` n'attendaient
      pas `supaReport` et ne lisaient pas son verdict — un visiteur sans compte, à qui
      « Signaler cet événement » est proposé, lisait « Notre équipe va vérifier »
      alors que la RLS avait refusé. Elles suivent maintenant le patron de
      `reportPassion` : porte d'authentification, `await`, verdict lu, message vrai.
      **Et un motif est enfin demandé** — les 2 signalements de production ont un
      `reason` vide.
- [x] **Le numéro de téléphone obligatoire à l'inscription a été retiré.** Il était
      exigé (8–15 chiffres) et **lu nulle part** : aucun SMS, aucune récupération,
      aucune vérification. Donnée identifiante réclamée pour une finalité inexistante
      (minimisation, art. 5.1.c), et la politique affichée au même écran ne le
      mentionnait même pas. 3 comptes sur 7 en portaient un.
      ⚠️ **Reste à faire (canal ③)** : effacer les valeurs déjà en base —
      `update auth.users set raw_user_meta_data = raw_user_meta_data - 'phone'`.
- [x] **La politique de confidentialité a été réécrite** (version `2026-09-10`).
      L'ancienne datait de juin, décrivait les « carnets » (retirés par ADR-011) et
      **ne déclarait ni la télémétrie, ni les rapports d'erreur, ni la
      géolocalisation**. Elle porte maintenant : responsable de traitement, mesure
      d'usage et identifiant d'appareil, position, bases légales, sous-traitants et
      transferts hors UE, tiers qui reçoivent l'IP, durées, droits.
- [x] **La coupure de la mesure d'usage est enfin atteignable** : Paramètres →
      Confidentialité → « Mesure d'usage ». Elle n'existait que via `?telemetry=0`
      dans l'URL — donc pour personne. *Une opposition qu'on ne peut pas exercer
      n'est pas une opposition.*
- [x] **Le canal de retour de la beta n'envoyait rien.** « Feedback & aide » écrivait
      dans `state.feedbacks`, que **rien ne relit** (0 ligne en base sur 85), et
      promettait un export inexistant. Il part maintenant par e-mail, avec le contexte
      technique, et le message ne prétend plus que l'envoi est accompli.
- [x] **Injection de prompt dans la chaîne autonome.** `client_errors` accepte un
      INSERT **anonyme**, et son texte était recopié tel quel dans le corps **et le
      titre** d'une issue `[SENTINELLE]` — dont la PR est fusionnée automatiquement.
      Le titre porte maintenant l'**empreinte normalisée** (rien de librement choisi)
      et le corps passe par `desamorcer()` : lignes en forme d'instruction retirées,
      marqueurs de structure neutralisés, longueur bornée. **6 verrous unitaires**,
      dont un qui exige qu'un **vrai** message d'erreur survive intact.
- [x] **Le contenu de démonstration composait de vrais numéros** (7 numéros au format
      mobile attribuable, en lien `tel:` cliquable), une adresse Gmail et un domaine
      externe. Numéros remplacés par la plage **réservée à la fiction** (06 39 98 XX XX),
      e-mail en `@example.com`. ⚠️ Au passage : le lien `tel:` était posé **même sur
      une adresse e-mail** — corrigé, le schéma suit maintenant la forme du contact.
- [x] **`CLAUDE.md` affirmait que l'interrupteur 18+ était ÉTEINT.** Il est **ALLUMÉ**
      (`access_policies.irl_adult_only = true`, mesuré). Sur 7 comptes, **2** ont une
      ligne `user_safety` : les 5 autres passent par la fenêtre « Ton année de
      naissance » avant d'organiser ou de rejoindre. C'est le comportement voulu.

---

## 🗄️ À appliquer en base — canal ③ d'ADR-012 (psql ou SQL Editor)

`migrations/migration_fuites_2026-09-10.sql` — **APPLIQUÉE, mesuré le 2026-09-11** :
`reads_select` porte `is_conv_member(conv_id, auth.uid())`, `client_errors.auth_uid`
existe et le trigger `trg_client_errors_identite` est posé. Les deux lignes ci-dessous
restent pour l'histoire du défaut.

- [x] **`conv_reads` était lisible sans compte.** Policy `reads_select`, rôle `public`,
      `qual = true`, plus le GRANT à `anon`. Mesuré : **37 lignes, 24 `user_id`,
      21 `conv_id`**. Deux `user_id` sur un même `conv_id` = ces deux personnes ont
      une conversation privée, avec l'heure de dernière lecture ; croisé avec
      `profiles` (public), ce sont des **pseudos**. Le contenu des messages, lui, est
      bien protégé — **c'est le graphe social qui fuit**, souvent l'information la
      plus sensible d'une messagerie.
- [x] **`client_errors.auth_uid`** : colonne posée par le serveur (`default auth.uid()`),
      non écrivable par le client, pour que la sentinelle n'enquête que sur des
      erreurs d'origine vérifiée. Le détecteur la gère déjà **avant comme après**
      (repli signalé si la colonne n'existe pas).

---

## 🔐 Sécurité — mesuré le 2026-09-10

- [x] RLS active sur les **41 tables publiques**, sans exception. La seule sans policy
      (`access_policies`) l'est délibérément : fail-closed, aucun privilège `anon`.
- [x] Messages privés cloisonnés par `is_conv_member()` **côté serveur** ;
      `anon` n'a plus INSERT sur `conv_messages`.
- [x] Compte privé respecté par la RLS (`post_is_visible`), pas par l'affichage.
- [x] **828 appels d'échappement** : 427 `escapeHtml`, 345 `escapeJsArg`, 56 `safeUrlAttr`.
- [x] CSP stricte en liste blanche (9 destinations), `frame-ancestors 'none'`,
      `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`.
- [x] Aucun SDK d'analytics ni de publicité tiers.
- [x] Seau `attachments` : l'**énumération est fermée** (`passio_media_read` a disparu,
      remplacée par une policy réservée aux membres authentifiés).
- [ ] ⚠️ **Mais le seau reste déclaré `public = true`** : la route `/object/public/…`
      contourne la RLS, donc une pièce jointe de conversation privée **reste lisible
      à vie par son URL exacte**. La partie B (seau privé + URL signées aux deux
      points de dépôt et à l'affichage, avec renouvellement) est **un lot client
      entier** — l'appliquer sans lui ferait disparaître toutes les pièces jointes.
- [ ] ⚠️ **Les canaux Realtime d'appel sont publics** (`ring:`, `call:`, `typing:`,
      `vlive:` créés sans `{ private: true }`). Comme `profiles` est en lecture
      publique, la liste des `uid` s'obtient sans compte : on peut voir qui appelle
      qui, faire sonner un téléphone **sous une fausse identité**, ou couper un appel
      en cours. Le mécanisme privé existe pourtant déjà ailleurs dans le code.
      **Correctif = client + policies `realtime.messages` ensemble**, jamais l'un sans
      l'autre (les poser seules couperaient les appels).
- [ ] Protection des mots de passe compromis (HaveIBeenPwned) **désactivée** — un
      interrupteur dans le tableau de bord Supabase.
- [ ] Le tableau de bord de pilotage écoute sur **toutes les interfaces** avec
      `admin/admin` et un secret par défaut (`dashboard/`, hors déploiement Netlify —
      donc sans effet tant qu'il n'est pas lancé sur une machine exposée).

---

### Re-mesuré le 2026-09-11 (canal ① d'ADR-012, `get_advisors` + `pg_policies`)

Ce qui a été **fermé** depuis la veille : `conv_reads` (membres seulement),
`client_errors.auth_uid`, les téléphones effacés d'`auth.users` (**0** sur 7), la
purge de télémétrie **planifiée** (`cron` 04:00, 7 jours ; `client_errors` 30 jours à
03:00 — `telemetry_events` est retombée à **8,7 Mo / 20 572 lignes**, base à 51 Mo),
et `scripts/moderation.js` (`npm run moderation`) lit enfin **tous** les signalements.
Toujours vrai : RLS sur les 41 tables, `anon` ne lit ni `events.address` ni
`events.contact` ni `event_attendees`, aucune clé `service_role` dans le code livré
(un seul JWT embarqué, rôle `anon`), Edge Functions authentifiées par `getUser()`,
relais `/media/*` borné à l'hôte Supabase, 8 gates statiques vertes.

**Quatre constats NOUVEAUX**, absents de l'audit du 10 :

- [ ] **`is_conv_member(conv_id, uid)` est `SECURITY DEFINER` et exécutable par `anon`**
      via `/rest/v1/rpc/is_conv_member` (signalé par `get_advisors`, vérifié par
      `has_function_privilege`). C'est un **oracle d'appartenance** : sans compte, on
      peut demander « X est-il membre de la conversation Y ? ». Les identifiants de
      conversation sont aléatoires et `conversations` n'est pas lisible par `anon`,
      donc le graphe des messages privés ne se reconstitue pas… **sauf pour les
      rencontres** : `events.conv_id` est dans la liste des colonnes accordées à `anon`,
      et `profiles.id` est public. Pour toute rencontre dotée d'une conversation, la
      liste **nominative** des participants se reconstitue sans compte — la porte que
      la migration du 08/09 a fermée sur `event_attendees`, rouverte par une autre
      table. Aujourd'hui : 1 rencontre avec conversation, 1 membre. Correctif (canal ③) :
      retirer `conv_id` du GRANT colonne à `anon`, et remplacer l'oracle par une
      fonction **sans paramètre `uid`** (`auth.uid()` lu en interne, comme
      `post_is_visible`) avant de révoquer l'EXECUTE d'`anon` — les policies de
      `conv_messages`/`conversations`/`conv_members`/`conv_reads` l'appellent au rôle
      courant, révoquer seul ferait lever « permission denied » au lieu de rendre vide.
      Les 5 autres `SECURITY DEFINER` ouverts à `anon` (`can_edit_post`,
      `comment_target_visible`, `post_is_visible`, deux fonctions de trigger) sont
      inoffensifs à l'appel mais gagnent à être fermés dans le même geste.
- [ ] **« Compte privé » sans approbation d'abonnement.** `follows` n'a que deux
      colonnes (`follower_id`, `following_id`), l'INSERT n'exige que
      `follower_id = auth.uid()`, et la RLS de `posts` et `stories` ouvre le contenu à
      **tout abonné**. Un compte privé est donc caché des visiteurs sans compte et des
      non-abonnés, mais **n'importe quel compte s'abonne d'un tap et lit tout** — il n'y
      a ni demande, ni acceptation, ni notification de refus. 0 profil privé en
      production aujourd'hui ; la ligne « Compte privé respecté par la RLS » ci-dessus
      est vraie au sens technique et fausse au sens de la promesse à l'écran
      (« Ce compte est privé »). À trancher avant l'ouverture : soit une table de
      demandes (`follow_requests` + policy `posts` sur `accepted`), soit un texte qui
      dit ce que « privé » veut vraiment dire.
- [ ] **Les limites de débit ne couvrent que 3 tables** (`comment_interactions` 60/min,
      `event_reactions` 30/min, `reports` 10/min). Rien sur `posts`, `post_comments`,
      `conv_messages`, `follows`, `stories`, `events`, ni sur `notifications` — dont
      l'INSERT (`from_id = auth.uid()`) vise **n'importe quel `user_id`** : un compte
      peut faire sonner la cloche de tous, sans borne (le texte est neutralisé à
      l'entrée par `_neutraliserBalisesNotif`, vérifié : pas de XSS). Et les INSERT
      **anonymes** de `client_errors` et `telemetry_events` (`user_id IS NULL` accepté)
      n'ont aucune borne : un script sans compte peut remplir la base jusqu'au mur
      lecture seule du plan gratuit (500 Mo ; 51 Mo aujourd'hui). Les purges à 7 et
      30 jours bornent la durée, pas le débit. `rate_limit_insert()` existe déjà :
      c'est une ligne `CREATE TRIGGER` par table.
- [ ] **`supabase-js` est chargé depuis jsDelivr à la version flottante `@2`**
      (`js/supabase-loader.js`), sans épinglage ni SRI ; MapLibre vient d'unpkg en
      4.7.1 sans SRI ; la CSP autorise `'unsafe-inline'` et ces deux CDN. Une
      publication cassée ou compromise du SDK atteint la production **sans aucun
      déploiement de notre côté**, et sans qu'aucune gate ne puisse le voir. Épingler
      `@2.x.y`, ou auto-héberger (le build inline déjà tout le reste).

Non mesurable depuis un poste : les interrupteurs du tableau de bord Supabase Auth
(fournisseur **Anonymous** — `onbSkipAuth` est un chemin mort et il y a 0 compte
anonyme, mais s'il reste allumé, un `signInAnonymously()` ouvre toutes les policies
`authenticated`, dont la liste des participants), la protection HaveIBeenPwned, les
quotas d'e-mail ; et DKIM/DMARC de `passio-app.fr` (DNS inaccessible depuis cet
environnement). À lire à l'écran, pas à supposer.

---

## 🛡️ Confiance et sécurité des personnes — le point le plus lourd

PASSIO organise des **rencontres physiques entre inconnus**. C'est la responsabilité
la plus grave du produit, et c'est là que la dette est la plus visible.

- [ ] **Un signalement n'arrive nulle part.** `reports` n'a que 6 colonnes —
      `id, reporter_id, target_type, target_id, reason, created_at` — et **aucun
      statut**. Il est *structurellement impossible* de savoir si un signalement a été
      lu. Les 2 signalements de production (1 `user`, 1 `comment`) ont **22 et
      75 jours** au 2026-09-11. `scripts/moderation.js` (`npm run moderation`) les lit
      désormais tous — **mais il faut penser à le lancer** : le Centre de pilotage ne
      surveille pas la table, aucune alerte, aucun e-mail, aucun statut.
      **Une testeuse signale un comportement inquiétant, lit « notre équipe va
      vérifier », et personne n'est prévenu.** À faire : colonnes de statut (canal ③),
      un `scripts/moderation.js` sur le modèle de `passions-moderation.js`, `reports`
      dans `SAFE_TABLES` du dashboard, et une alerte au-delà de 24 h.
- [x] **Bloquer quelqu'un l'empêche désormais de vous suivre, de vous écrire en privé, de
      commenter ou d'aimer vos publications, et de vous notifier** (RLS, 2026-09-11 —
      migration à coller).
- [ ] Aucun dispositif de sécurité des rencontres : pas de partage de trajet à un
      proche, pas de bouton d'alerte, aucune vérification d'identité — ce que les CGU
      §7 disent honnêtement (« aucun membre n'est vérifié »).
- [x] L'âge est **déclaratif** et le texte le dit — jamais l'inverse.
- [x] CGU §7 : l'éditeur n'est pas organisateur, la responsabilité et l'assurance sont
      à la charge des membres.

---

## 🧯 Exploitation

- [x] **Sauvegarde automatique quotidienne (2026-09-11)** : `.github/workflows/sauvegarde.yml`
      exporte, vérifie, chiffre, **déchiffre et relit** l'archive à chaque run, puis la
      dépose 30 jours. ⚠️ Reste à la lancer une fois à la main et à déchiffrer en local :
      une sauvegarde jamais restaurée par un humain reste une intention.
- [ ] Le retour arrière n'a jamais été exercé.
- [x] `telemetry_events` occupait **~60 % de la base** sans purge. **Planifiée depuis
      (mesuré le 2026-09-11)** : `cron.job` « `select public.purge_telemetry(7)` » à
      04:00 et purge de `client_errors` à 30 jours à 03:00 ; la table est à 8,7 Mo.
      ⚠️ 7 jours de rétention côté base, 13 mois promis par la politique : le texte
      dit plus que la base ne garde — c'est le texte qui doit rejoindre la mesure.
- [ ] **Aucune continuité humaine** : un seul contributeur, aucun suppléant, aucune
      procédure d'absence.
- [x] Monitoring `client_errors` câblé, sentinelle horaire (~41 % des créneaux tenus
      par GitHub, écarts de 4 à 5 h — le seuil de contrôle est « moins de 6 h »).
- [x] 28 déploiements verts sur 30 en 23 heures.

---

## 🧪 Qualité

- [x] **1 620 cas automatisés** à chaque commit : 1 221 e2e navigateur, 15 e2e en base
      réelle, 365 unitaires du dashboard, 25 unitaires de la sentinelle.
- [x] **~224 contrôles SQL** sur 7 bancs, joués sur un PostgreSQL jetable avec les
      policies réelles de production reconstituées.
- [x] Les **8 gates statiques** vertes (`npm run verif`, ~2 s).
- [x] 11 scénarios REST bruts d'usurpation joués contre la vraie production à chaque
      déploiement.
- [ ] **12 cas ne s'exécutent jamais en CI**, dont le seul qui prouve que
      « Supprimer mon compte » fonctionne réellement.
- [ ] Messagerie de groupe : **non testée**. Appels audio/vidéo et Live : **~1 300
      lignes atteignables d'un tap, sans un seul test**.

---

## 📱 Performance et accessibilité

- [ ] **Lighthouse mobile n'a jamais été mesuré sur l'application** : le « 100/100 »
      des archives porte sur la page **verrouillée** par le code d'accès.
- [ ] **116 cibles tactiles sous 24×24 px** (les actions d'un commentaire font 27×14).
- [ ] **333 des 348 éléments interactifs du fil** sont invisibles au clavier et aux
      lecteurs d'écran.
- [ ] Le premier rendu dépend de `fonts.googleapis.com`.
- [x] Zoom non bloqué, champs ≥ 16 px (anti-zoom iOS).

---

## 📌 En un mot

**A (testeurs) :** oui, une fois ① l'authentification du domaine d'envoi faite,
② le code d'accès tranché, ③ les signalements dotés d'un destinataire.

**B (commercialiser) :** non. Il n'existe **aucun chemin d'encaissement**, et le
contrat en vigueur **interdit** de facturer — il promet la gratuité et fonde son
exonération dessus. C'est un chantier juridique et technique à part entière, pas un
réglage.

**Re-mesuré le 2026-09-11 :** le socle (RLS, cloisonnement des messages, colonnes
privées des rencontres, secrets, Edge Functions) tient ; `conv_reads` et
`client_errors.auth_uid` sont appliqués ; restent ouverts le seau `attachments`
public, les canaux d'appel publics, l'absence de sauvegarde automatique, et quatre
constats neufs (oracle `is_conv_member` + `events.conv_id`, compte privé sans
approbation, débit non borné, SDK à version flottante). **Sûre pour des testeurs
avertis, pas pour le public, pas pour vendre.**

**Re-mesuré le 2026-09-12** (canal ① d'ADR-012, après le déploiement de `3e1e825`) — le paragraphe
ci-dessus est daté, il n'est pas réécrit ; voici ce qui a bougé depuis. Le lot d'ouverture est
**déployé côté client**, mais sa migration n'est **PAS collée** : `follows.status` absent, zéro
policy `passio_rt_*`, seau `attachments` toujours `public = true`. Les deux points « canaux d'appel
publics » et « seau public » restent donc ouverts **par ce seul geste**. « Absence de sauvegarde
automatique » est en revanche périmé — le workflow existe et est quotidien — mais il n'a **jamais
tourné** : zéro exécution. ⚠️ Une sauvegarde configurée n'est pas une sauvegarde. Et le consentement
aux CGU est enregistré depuis le 2026-09-10 (voir plus haut). **Zéro `client_errors` sur 24 h.**

Détail complet des 107 constats et de leurs contre-expertises :
[`AUDIT_COMMERCIALISATION_2026-09-10.md`](AUDIT_COMMERCIALISATION_2026-09-10.md).
