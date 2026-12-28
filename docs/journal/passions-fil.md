# Journal — Passions, référentiel plat, création de passion, fil

> **Fiches déplacées TELLES QUELLES de `CLAUDE.md` le 2026-10-05.** `CLAUDE.md` est rechargé à
> chaque session et avait atteint 410 000 caractères (Claude Code alerte dès 40 000) : il ne garde
> plus que les règles qui valent partout. Ici vivent le récit, les mesures et les pièges de chaque
> lot — **à lire AVANT de toucher au domaine.** Un commentaire du code qui cite « CLAUDE.md § … »
> désigne une fiche de ce dossier : `grep -rn "<début du titre>" docs/journal/`.
> **Nouvelle fiche** : à la FIN du fichier de son domaine, titre `## <emoji> <TITRE> (AAAA-MM-JJ)`.
> Si elle porte une règle qui vaut pour TOUTE modification, une seule ligne de plus dans la section
> « Journal par domaine » de `CLAUDE.md` — jamais la fiche elle-même.

## Sommaire

- ✍️ CRÉER UNE PASSION DEPUIS L'APP (2026-09-08) — migration à appliquer
- ♾️ « PASSIONS ILLIMITÉES » — RÉSERVÉ AU COMPTE DE L'ÉDITEUR (2026-09-18)
- 🎵 UNE BULLE « MUSIQUE » QUE TAPER NE FAISAIT RIEN — LE PROFIL DE REMPLISSAGE SE PRENAIT POUR UNE PASSION (2026-09-22)
- 🎯 LES PASSIONS DU FIL SONT CELLES DU COMPTE (2026-09-18)
- 🔢 LE RÉFÉRENTIEL PASSE À 5 001 PASSIONS (vague 3, 2026-09-10)
- 🎿 « ON EST CENSÉ AVOIR 5 000 PASSIONS ? » — TROIS SURFACES CHERCHAIENT DANS 19 (2026-09-12)
- 🔤 ALIAS À LA CRÉATION D'UNE PASSION (2026-09-10)
- 👥 « JEREM A PUBLIÉ, ÇA N'APPARAÎT PAS DANS MON FIL » — LA DÉMO PASSAIT DEVANT LES COMPTES SUIVIS (2026-10-23)
- 🕒 LE FIL DEVIENT CHRONOLOGIQUE : LE PLUS RÉCENT EN HAUT, TOUJOURS (2026-10-24)
- 🚀 LANCEMENT GRATUIT : LE MUR DES TROIS PASSIONS EST LEVÉ POUR TOUS (2026-11-01)
- 🧱 LE RÉEL D'ABORD, LES EXEMPLES ENSUITE — ET DES EXEMPLES CRÉDIBLES (2026-11-01)
- 🔁 « INFINITE RECURSION » SUR `passion_requests` — PLUS UNE DEMANDE NE PASSAIT, ET LA CORRECTION NAÏVE ROUVRAIT UN ORACLE (2026-11-04) — migration à appliquer APRÈS le client
- 🌀 LA BOUCLE DU BAS DU FIL — LE ROUGE CI « Received: 12 » ÉTAIT UN DÉFAUT DU FENÊTRAGE, RÉVÉLÉ PAR CHROMIUM 158 (2026-11-07)
- 📡 UNE PANNE N'EST PAS UNE COMMUNAUTÉ VIDE — le séparateur du fil dit l'échec de lecture (2026-11-09)
- 🧷 « MA PASSION ET MON POST ONT DISPARU À LA RÉOUVERTURE » — L'APPAREIL PERDAIT CE QUE LA BASE GARDAIT (2026-11-14)
- 📍 UNE ACTIVITÉ PARTAGÉE SE MET EN AVANT : PHOTO + BLOC DATE CORAIL, PAREIL AU FIL ET AU PROFIL (2026-11-14)
- 🎯 « CRÉER UNE ACTIVITÉ » NE PROPOSE QUE LES PASSIONS DU PROFIL (2026-11-15)
- 🏁 UNE SORTIE TERMINÉE QUITTE LE FIL ; LES SOUVENIRS VONT À L'ALBUM (2026-12-16)
- 🖼️ UNE PHOTO PAR PASSION, LA MÊME POUR TOUT LE MONDE (2026-12-02) — migration à appliquer AVANT le client
- 🧪 UN TEST NE POSE JAMAIS `#feedList` À LA MAIN — LE FIL SE REPEINT ET EMPORTE LA CARTE (2026-12-24)
- 🔎 REVUE DE LA PR 1460 — COMMANDES DES CARTES SANS `onclick` (2026-12-25)
- 🔎 REVUE FINALE DE LA PR 1486 — BOBINES SANS ATTRIBUT DE SCRIPT, CLAVIER CORRIGÉ (2026-12-26)
- ✍️ PUBLIER DANS UNE PASSION QU'ON N'A PAS SUR SON PROFIL (2026-12-27)
- 👆 APPUI LONG SUR UN MOOD = LUI SEUL, COMME UNE PASSION (2026-12-28)

---

## ✍️ CRÉER UNE PASSION DEPUIS L'APP (2026-09-08) — migration à appliquer

Le premier reproche des testeurs : un nom absent du référentiel ne donnait qu'une **DEMANDE** (« en vérification »), jamais publiable. Le bouton du pied du sélecteur **CRÉE** désormais la passion, la sélectionne, et elle est **publiable tout de suite** ; son libellé dit lequel des deux gestes va se produire (« Créer « X » » / « Demander l'ajout de « X » »).
⚠️ **`public.passions` RESTE EN LECTURE SEULE POUR UN CLIENT** : aucune policy INSERT n'a été ajoutée, l'écriture passe par la SEULE fonction `SECURITY DEFINER` `creer_passion(p_label, p_emoji)` (`migrations/migration_creation_passion_utilisateur.sql`, **à appliquer par psql ou le SQL Editor** — ADR-012). Le client ne choisit que le **NOM** ; `id`, `status`, `source='user_suggested'`, `normalized_label`, `created_by` sont écrits par le serveur, qui tient aussi le dédoublonnage (libellé **et alias** : « jogging » → `running`), les plafonds (5/24 h, 30/compte) et les noms refusés.
⚠️ **Le client fonctionne AVANT comme APRÈS la migration** : fonction absente, hors ligne ou sans compte → repli sur la demande, annoncé (`repli: "demande"`), jamais un échec muet. ⚠️ **`MY_UID` ne prouve pas qu'un compte existe** — `creationDisponible()` exige un vrai uuid Supabase. ⚠️ **Créée puis invisible / créée puis refusée** sont les deux défauts de famille du lot : `injecterPassion` ajoute la passion au référentiel EN MÉMOIRE (index + registre `_creees`, consulté par `parId()` même sans référentiel chargé, sinon « ✨ Passion »), et `enregistrerPassionCanonique(id)` (app-02) l'inscrit dans un Set **SÉPARÉ** de `_referentielPassions` — écrire dans ce cache à un seul coup interdirait le chargement du vrai référentiel pour toute la session. ⚠️ Le bouton porte un `data-tel` explicite : sans lui, `telemetry.js` nommerait le clic avec la **recherche libre** de la personne.
⚠️ **TROIS CRÉATIONS OFFERTES, ENSUITE C'EST PAYANT** (2026-09-08 au soir, `migrations/migration_passion_creations_offertes.sql`) : le plafond produit remplace l'anti-abus du premier jet (5/24 h + 30). **Trois créations À VIE par compte, et ce n'est PAS « trois passions vivantes »** — le compteur est `count(*) where created_by`, **sans condition de statut** : archiver ne rend pas un droit de création (sinon la porte dérobée du 2026-09-02 se rouvre par le bas). Le **dédoublonnage passe AVANT le plafond** : une passion qui existe déjà ne crée rien et reste ajoutable au plafond. Le refus serveur `quota_creation` ouvre `openPassionPaywall({creation:true})`, qui titre « Trois créations offertes » — **trois plafonds distincts aboutissent au même mur, et il doit dire lequel a refusé** (sinon on lit « tu suis déjà 3 passions », parfois faux). Aucun montant nulle part.
⚠️ **`revoke ... from public` NE FERME RIEN SUR SUPABASE** (mesuré en prod le 2026-09-08) : les privilèges par défaut du projet accordent `EXECUTE` à `anon` et `authenticated` sur toute fonction créée dans `public`, par des grants **NOMINATIFS** que le retrait du pseudo-rôle `PUBLIC` laisse entiers — d'où un `revoke ... from anon` explicite. Et **un PostgreSQL nu n'a pas cette règle** : le banc était vert par accident, il pose désormais le grant AVANT d'appliquer la migration.
⚠️ **MODÉRATION ET DROIT PAR COMPTE (2026-09-09, `migrations/migration_passion_moderation.sql`)** — **aucune file nouvelle** : signaler une passion, c'est `supaReport("passion", …)` dans `public.reports`, qui porte déjà `target_type`/`target_id` (index unique **PARTIEL** `where target_type='passion'` — un index global aurait changé le signalement de compte et de publication). Porte : lien discret **en bas** de `openPassionExplorer`, `requireAuthentication` avant l'écriture, et **on lit le verdict** (`supaReport` rend `false` sur un refus RLS comme sur un doublon). **Retirer = ARCHIVER** (`status='archived'`) : la ligne survit, les publications gardent leur FK, et le nom ne peut pas être recréé (`nom_indisponible`). ⚠️ **Pour que l'archivage ait un EFFET RÉEL, `chargerReferentielPassions` filtre `.eq("status","active")`** — sans ce filtre une passion retirée restait publiable, le retrait n'était qu'un décor (la liste locale `PASSIONS` reste le plancher, donc rien n'est rétracté). Revue : `npm run passions:moderation` (canal ② d'ADR-012, jamais le navigateur ; `archiver` refuse toute passion dont la `source` n'est pas `user_suggested` ; aucun identifiant de signaleur affiché).
⚠️ **UN DRAPEAU CLIENT NE PEUT PAS LEVER UN PLAFOND SERVEUR** : `passio_passions_illimitees_v1` ouvre les gardes de l'ÉCRAN, `creer_passion` refusera quand même la 4ᵉ création. Le droit étendu vit en base — `public.passion_quotas (user_id, creations_max)` : `NULL` = illimité, un entier = ce plafond, **aucune ligne** = le défaut (3). ⚠️ **« Pas de ligne » et « ligne à NULL » sont DEUX états** — la fonction tranche sur `found`, jamais sur un `coalesce` de la valeur, sinon la table donnerait l'illimité à tout le monde par le simple fait d'exister. RLS : chacun LIT sa ligne, personne ne l'écrit (aucune policy) ; seul l'opérateur accorde (`passions:moderation quota --uid … --max illimite|<n>|defaut`). C'est la brique du futur paiement.
⚠️ **`chargerReferentielPassions` PAGINE** (2026-09-09) : PostgREST plafonne une réponse à `max-rows` (1 000), et il y a **1 912 passions actives** — une requête simple n'en ramenait que la moitié, et les autres, parfaitement légitimes, étaient **refusées à la publication** sans message utile. La boucle est bornée (20 pages) et **ne publie le Set qu'à la fin** : un chargement interrompu ne doit jamais installer une liste partielle pour la session. ⚠️ **Défaut révélé par un TEST, pas par un rapport** : sans `order by`, quelles 1 000 lignes reviennent dépend du PLAN — ajouter le filtre `status` l'a changé, et `user-passions-miroir` est tombé parce que sa prémisse (« moto-enduro absente du référentiel serveur ») était **périmée depuis la migration du 2026-09-01** et ne tenait plus que par cet accident. Un test qui tient par accident finit toujours par le dire.
Verrous : `scripts/verifier-migration-creation-passion.sh` (l'EXÉCUTE sur un PostgreSQL jetable — les TROIS migrations dans l'ordre, CI) et `tests/e2e/creation-passion.spec.js` (13). Détail : `docs/lots-ui/21-CREER-UNE-PASSION-2026-09-08.md`.

## ♾️ « PASSIONS ILLIMITÉES » — RÉSERVÉ AU COMPTE DE L'ÉDITEUR (2026-09-18)

Demande de Benjamin : « il y a un mode illimité pour les passions, applique-le seulement pour le
compte **passioadmin@gmail.com**. Tous les autres non, moi seul doit en bénéficier. » Le mode du
2026-09-04 était un fait de l'**APPAREIL** : une ligne de `localStorage` — ou un
`window.PASSIO_PASSIONS_ILLIMITEES` de console — levait le plafond de trois passions ET le quota de
trois changements sur n'importe quel téléphone et pour n'importe quel compte, et **la porte était
offerte à tout le monde dans Paramètres → Démo, en un tap**.

⚠️ **UNE SEULE AUTORITÉ, ET ELLE ÉCHOUE FERMÉ.** `compteAutorisePassionsIllimitees()` (app-06)
compare l'adresse de la session à `COMPTE_PASSIONS_ILLIMITEES` ; pas de jeton lisible, pas de
`user.email`, une autre adresse → le plafond et le quota **s'appliquent**. C'est l'**inverse VOULU**
de `requireAdmission` (18+), qui échoue OUVERT parce qu'elle double une frontière tenue par la RLS :
ici **rien ne double la garde**, donc un inconnu n'est jamais servi. Refuser à tort à l'éditeur ne
coûte qu'une reconnexion ; accorder à tort, c'est très exactement le défaut qu'on referme.

⚠️ **LE DROIT SE VÉRIFIE AVANT LE DRAPEAU**, et l'ordre est le lot entier : la garde est la PREMIÈRE
ligne de `passionsIllimitees()`, donc ni la clé de stockage ni un `window.PASSIO_PASSIONS_ILLIMITEES
= true` ne passent pour un autre compte. Les deux interrupteurs (`plafondPassionsActif`,
`quotaChangementsActif`) et tout ce qui en découle par lecture n'ont pas bougé d'une ligne — c'est ce
qui rend le lot petit.

⚠️ **ON LIT LA SESSION, JAMAIS `MY_UID` NI L'ÉTAT LOCAL.** `getMyUserId()` fabrique un
`u_<aléatoire>` pour tout visiteur et `state.user` est un fichier de l'appareil que la console
réécrit : ni l'un ni l'autre ne prouve un compte. Seul le jeton du SDK le fait, et
`_sessionSdkPersistee()` (app-08) reste le **SEUL** endroit du dépôt qui le lit (règle du 2026-09-13 :
une seule lecture du jeton pour tous les verdicts).

⚠️ **LA PORTE DES PARAMÈTRES EST MASQUÉE, PAS DÉSARMÉE**, et son `display:none` est **en dur dans
`index.html`** : c'est la position par défaut, donc le sens sûr de l'échec — si app-06 ne se charge
pas, la porte reste fermée au lieu de s'ouvrir à tous. Un `disabled` n'aurait de toute façon jamais
été une garde (revirement du 2026-09-04, fiche 19) ; celle-ci est dans `passionsIllimitees()`. La
visibilité se pilote et se **LIT** par `style.display` — `[hidden]` ne replie rien sur un élément
dont le CSS impose un `display`. `basculerPassionsIllimitees()` est **globale** : elle porte donc la
même condition, **prononce** son refus (un refus muet est indiscernable d'une panne) et le TRACE
(`diagLog`), plutôt que d'écrire un drapeau qui ne lèverait rien — un interrupteur qui s'allume sans
rien faire est pire qu'un refus.

⚠️ **CE DROIT N'EST PAS CELUI DE CRÉER DES PASSIONS, ET AUCUN DRAPEAU CLIENT NE PEUT L'ÊTRE** : le
plafond des créations (3 à vie) est tenu par `creer_passion` + `public.passion_quotas`. Mesuré le
2026-09-18 (canal ① d'ADR-012) : la table porte **UNE seule ligne**, `creations_max = NULL`
(illimité) — et c'est celle de **`[adresse retirée]`** (`20762060-…`), **pas** celle de
`passioadmin@gmail.com` (`812aee2b-…`), qui n'a **aucune ligne**, donc le défaut de 3. Déplacer ce
droit est un geste d'**exploitation**, hors dépôt (canal ②, jamais depuis la CI) :
`npm run passions:moderation quota --uid <compte-réel> --max illimite` puis
`--uid <compte-réel> --max defaut`. ⚠️ « Pas de ligne » et « ligne à NULL »
sont DEUX états (la fonction tranche sur `found`) : **l'état de la base ne se lit pas dans un fichier
du dépôt, il se mesure.**

⚠️ **PIÈGE DE BANC MESURÉ, ET IL A FAIT ROUGIR TROIS CAS SUR LEUR PRÉMISSE** : un jeton posé avec un
`access_token` qui n'est pas un JWT de **forme** valide **DISPARAÎT** du stockage au premier appel du
SDK (supabase-js 2.116 le décode, échoue, appelle `_removeSession`) — la clé `sb-…-auth-token`
n'existait plus entre la pose et le premier rendu. `poserSession` fabrique donc trois segments
base64url (la signature n'est jamais vérifiée côté client). ⚠️ Et le jeton se pose **APRÈS** le
démarrage, jamais en `addInitScript` : posé avant, c'est le produit qui le purge — et comme « pas de
jeton » = refus, le cas serait **vert quoi qu'il arrive**. C'est la prémisse mesurée qui a sauvé
l'enquête : sans elle, le rouge aurait été lu comme un défaut du produit.

Verrou : `tests/e2e/mes-passions-page.spec.js` ⑭ → ⑭ septies (7 cas). Les quatre d'origine passent
désormais par le compte servi ; trois cas neufs mesurent le **REFUS** — un autre compte (drapeau ET
`window` forcés, l'écran **et** le geste d'archivage qui doit buter), aucune session (échec fermé, et
la cohérence de l'adresse avec `PASSIO_EDITEUR.email` : deux constantes qui dérivent en silence
déplaceraient ce droit vers un compte que personne n'a choisi), et la porte des Paramètres (masquée
pour un autre compte, présente pour celui servi, bascule refusée et prononcée). **Éprouvé par
RÉINJECTION de trois mutations** — garde retirée de `passionsIllimitees` (**2 rouges** : quinquies et
sexies), masquage du bouton neutralisé (**1**), refus de la bascule neutralisé (**1**). Les quatre cas
d'origine, eux, restent **verts sous la mutation 1** : c'est bien le REFUS qu'aucun d'eux ne mesurait.

## 🎵 UNE BULLE « MUSIQUE » QUE TAPER NE FAISAIT RIEN — LE PROFIL DE REMPLISSAGE SE PRENAIT POUR UNE PASSION (2026-09-22)

Rapport de Benjamin, capture à l'appui : « je viens de rajouter une passion (musique) sur mon
profil mais je n'arrive pas à la sélectionner ». Le rail du Fil peint « Suivis · **Musique
(grisée)** · Metallerie · Course à pied · Wakeboard » ; taper « Musique » ne change rien, et **rien
ne se prononce**.

⚠️ **MESURÉ EN PRODUCTION LE JOUR MÊME (canal ① d'ADR-012), ET C'EST LA MESURE QUI A DÉSIGNÉ LA
CAUSE.** `user_state` du compte de la capture porte bien une entrée « musique » — et elle porte
`_parDefaut: true`. C'est le profil de **REMPLISSAGE** fabriqué par `boot()` quand le serveur ne rend
aucun profil (`allPassions()[0]` = « Musique »), **pas une passion choisie**, et
`selectedFeedPassions` ne la contient pas. Benjamin n'avait rien ajouté : il essayait d'adopter un
fantôme que l'application lui montrait comme une possession.

⚠️ **DEUX DÉFAUTS, ET IL FALLAIT LES DEUX POUR PRODUIRE LE SYMPTÔME.** ① `passionsVivantes()`
(app-06) ne l'excluait pas → la bulle était **PEINTE** ; mais `passionsPossedeesIds()` (app-02)
l'exclut depuis le 2026-09-18, donc `setFeedPassions` **JETAIT** l'identifiant à chaque tap : le rail
se repeignait à l'identique, sans un mot. Une **promesse d'affichage que l'écriture refuse** — et
ici il n'y avait même rien à refuser, la bulle n'aurait pas dû exister. ② `ajouterPassionAuCompte()`
prenait le remplissage pour une possession (`_existante`) : aller l'ajouter dans « Mes passions »
rendait « déjà là », donc **aucune écriture, aucun passage par `ajouterPassionAuFil`, marqueur
intact**. Le seul geste qui pouvait réparer la situation était muet.

⚠️ **LA RÈGLE, UNE FOIS POUR TOUTES : LE REMPLISSAGE N'EST UNE PASSION NULLE PART** — ni peint, ni
compté dans le plafond, ni passion d'écriture, ni publié. Et « ajouter » cette passion-là le
**PROMEUT** (`delete _parDefaut`, même objet, aucune seconde entrée) **APRÈS** le contrôle du
plafond : il n'occupe aucune place, donc l'adopter en prend une, et au plafond la fenêtre payante
refuse et **se prononce**, comme pour n'importe quelle autre passion.

⚠️ **LE COMPTEUR DU PLAFOND ÉTAIT LE DERNIER À NE PAS LE SAVOIR, ET ÇA COÛTAIT UNE PLACE SUR TROIS.**
Le commentaire de `nbPassionsTotales` affirmait déjà que le remplissage « n'est compté NULLE PART
ailleurs » — c'était **faux dans `nbPassionsVivantes`**, juste au-dessus. Conséquence vivante pour
tout compte entré par « Se connecter » (chemin où `attacherPassionsAuCompte` ne passe pas et où le
remplissage survit) : trois passions choisies + le remplissage = quatre vivantes, donc
`plafondPassionsAtteint()` **à TROIS** — la porte d'ajout refusait la troisième passion d'un compte
qui n'en possédait que deux. **Une affirmation écrite dans un commentaire n'est pas une garantie ;
seule la ligne de code qui la tient l'est.**

⚠️ **LE REPLI EST CONSERVÉ À L'OCTET PRÈS** : un compte qui n'a QUE son remplissage garde sa bulle et
sa passion de destination au Studio (`passionsVivantes()` retombe sur les vivantes quand aucune
possession n'existe). Sans compte possédant, `interetsBornesAuCompte()` est faux et la bulle reste
cochable — c'est-à-dire qu'elle n'est **jamais** morte. La bulle morte n'existait qu'à partir de la
PREMIÈRE vraie passion : le discriminant de l'affichage est le même que celui de l'écriture.

### ⚠️ ET UNE SEPTIÈME, TROUVÉE PAR BENJAMIN DANS L'HEURE QUI A SUIVI LE DÉPLOIEMENT

« La passion musique ne fonctionne plus du tout. » Le lot avait retiré la bulle morte (juste) et
réparé `ajouterPassionAuCompte` pour qu'il PROMEUVE le remplissage (juste aussi) — mais
**`mesPassions()` (js/passions-flat-ui.js), lue BRUTE, la comptait encore comme possédée**, et le
`deja` d'`ouvrirAjoutPassions` court-circuite le moteur : `if (deja.indexOf(id) >= 0) return;`.
Choisir « Musique » et valider ne produisait **RIEN** — ni passion, ni toast, ni refus. **On était
passé d'une bulle qui ne répond pas à une passion INTROUVABLE, c'est-à-dire PIRE QU'AVANT.**

⚠️ **LA LEÇON DÉPASSE LE REMPLISSAGE, ET C'EST LA PLUS CHÈRE DU LOT** : **réparer un MOTEUR ne sert
à rien tant qu'un garde EN AMONT décide, sur une AUTRE lecture, qu'il n'y a rien à lui demander.**
C'est le défaut `confirmArchivePassion` du même lot — sauf qu'ici le garde n'était **pas dans le
même fichier**, et qu'**aucun des 14 verrous ne passait par la porte réelle** : tous appelaient
`ajouterPassionAuCompte` à la main. **Un verrou qui appelle le moteur à la main ne mesure pas la
porte.** Le cas ⑮ exerce désormais le GESTE (`ouvrirAjoutPassions` → `onValider(["musique"])`).

⚠️ **DEUX AUTRES DÉCISIONS DE POSSESSION LISAIENT BRUT**, refermées avec : `quickCreateProfile`
(app-07) trouvait le remplissage après un refus au plafond et basculait `currentProfileId` dessus,
sans un mot (`np` nul, donc pas de toast) ; et la fiche d'une passion annonçait « tu as cette
passion » sur le seul remplissage (`hasProfile`). **Résidu nommé** : `publishPost` (app-06) teste
« pas archivée » sur la liste brute — le durcir produirait le message FAUX « cette passion est
archivée », et `#postPassion` ne propose plus le remplissage, donc le chemin est inatteignable.

⚠️ **ET MON PROPRE CAS ⑯ ÉTAIT VERT SUR SON DÉFAUT** : le fixture posait `currentProfileId` **déjà**
sur le remplissage, donc « avant === après » passait quoi qu'il arrive, et `currentProfile()` — qui
écarte le remplissage — masquait le reste. On part d'une VRAIE passion d'écriture et on lit
l'identifiant **BRUT**, celui qui est persisté. Trouvé par la RÉINJECTION, pas par la relecture.

⚠️ **CE QU'ON NE PEUT PAS PROUVER DEPUIS UN BAC DE SESSION** : `passio-app.netlify.app` n'y est pas
joignable (HTTP `000`, quand `api.github.com` rend 200). La preuve « le fichier servi porte le
changement » est donc **hors de portée d'une session distante** ; il reste le job vert et l'essai
réel. Une sonde qui ne peut pas joindre sa cible rend un faux négatif, pas une mesure — ne jamais
lire son silence comme « le déploiement a échoué ».

### ⚠️ SIX SURFACES DE PLUS, TROUVÉES PAR `audit-passio` APRÈS HUIT VERROUS VERTS

« Corriger une surface, c'est corriger une surface. » Le premier jet redressait trois fonctions ;
six autres endroits lisaient encore `state.user.profiles` **BRUT**, et **trois devenaient faux à
cause du lot** — c'est le mode d'échec à retenir : **un correctif qui déplace une règle doit être
suivi partout où l'ancienne servait.**

⚠️ **[P1] LA PORTE ET LE POINT D'ÉCRITURE NE COMPTAIENT PLUS PAREIL.** `archiverPassion` avait été
redressée, **pas `confirmArchivePassion`**. Un compte « remplissage + une vraie passion » en voyait
DEUX à la porte : la confirmation s'ouvrait, annonçait le coût, l'utilisateur validait — et le point
d'écriture en comptait UNE et refusait. **Lire, comprendre, valider, se faire refuser** : la leçon
`meOpen` prise par son autre bout, enfreinte par le correctif qui n'avait redressé qu'un des deux
bouts. ⚠️ **Et le verrou était vert dessus** : il appelait `archiverPassion` à la main, jamais sa
porte — il mesurait la fonction, pas le câblage.

⚠️ **[P1] AU STUDIO, ON PUBLIAIT SOUS LA PASSION QUE LE MUR VENAIT DE REFUSER.** `ouvrirChoixStudio`
(passions-flat-ui) testait la possession sur la liste brute : au plafond, `ajouterPassionAuCompte`
refusait bien et ouvrait la fenêtre payante, mais `possedee` rendait quand même `true`, donc
`#postPassion` — la SEULE source de vérité de `publishPost` — pointait la passion refusée. **EN
SILENCE, pendant que le mur s'affichait.** Le commentaire immédiatement au-dessus décrit ce piège en
toutes lettres et le déclarait fermé : **le plafond ayant cessé de compter le remplissage, la
branche s'était rouverte par en dessous.**

⚠️ **[P1] L'ALLER-RETOUR SERVEUR BLANCHISSAIT LE MARQUEUR — le défaut ressuscité par la base.** Le
jsonb `profiles.passions` est la SAUVEGARDE de mes passions, relue par la reconstruction du boot ;
il ne portait pas `_parDefaut`, et le boot ne le restituait pas. Sur un appareil neuf, le
remplissage revenait en **vraie passion** : quatre vivantes pour un plafond de trois, et la bulle
morte de retour. **Tant que le marqueur ne décidait de rien, le perdre ne coûtait rien ; il décide
désormais de la bulle, du plafond et de la passion d'écriture.** Il voyage donc et se restitue,
**exactement comme `archived`, qui avait déjà payé ce défaut** — et `passionsPubliques()` le retire à
l'affichage, sans quoi mon profil annonçait **quatre passions aux visiteurs** quand le mien en
comptait trois.

⚠️ **[P2] « Mes passions » disait 0 et peignait 1 carte.** L'en-tête lit `nbPassionsVivantes()` (qui
exclut), la liste peignait `passionsVivantes()` (qui le rend en repli). **La carte était le mensonge,
pas le compteur** : ce compte ne possède rien et ses trois places sont libres. La carte est retirée
sur cette page seulement — toucher l'autorité et son repli aurait atteint dix autres surfaces.

⚠️ **[P2] LA FENÊTRE D'ÉCHANGE PROPOSAIT DE « RANGER » LE REMPLISSAGE**, ligne qui ne pouvait
débloquer **RIEN** : il n'occupe aucune place, donc l'archiver consommait un changement puis
l'échange butait sur le plafond et se reprenait (« rien n'a changé »). **Une sortie proposée qui ne
sort de nulle part est pire qu'une absence de sortie.**

⚠️ **[P2] RÉACTIVER UN REMPLISSAGE ARCHIVÉ CONSOMMAIT UN CHANGEMENT SANS RIEN FAIRE RÉAPPARAÎTRE** —
ni carte, ni bulle, ni compteur, `passionsVivantes()` l'écartant. **Un geste payant sans effet
visible est pire qu'un refus** : `restaurerPassion` le promeut, comme `ajouterPassionAuCompte`.

⚠️ **RÉSIDUS NOMMÉS, PAS RÉGLÉS** : sous la coupure `passio_ui_8="0"`, `renderProfileStrip` et
`renderStudio` retombent sur la liste brute et le remplissage redevient peint — chemin de coupure,
comportement d'avant, assumé. `currentProfile()` (app-02) teste `_parDefaut` en ligne plutôt que
d'appeler `_estRemplissagePassion` (app-06) : délibéré, cette autorité est appelée très tôt et ne
doit pas dépendre d'un fichier chargé après elle.

⚠️ **PIÈGE D'ENVIRONNEMENT DE LA JOURNÉE** : le bac ne porte pas la révision de Chromium attendue
par le `@playwright/test` du dépôt. **Ne pas réinstaller** : la config prévoit déjà
`PASSIO_CHROMIUM=<chemin du binaire>`, qui pose `launchOptions.executablePath`. En local,
`creation-passion` ⑭ et trois cas de `profil-entete-passions` sont **ROUGES sur `origin/main` PUR**
(rejoué en worktree séparé, port 8099) — divergence d'environnement déjà écrite, étrangère au lot.

Verrou : `tests/e2e/passion-remplissage-bulle-morte.spec.js` (**14**), dont ② qui est la formulation
GÉNÉRALE du défaut et vaut pour toute bulle future (« aucune bulle peinte n'est refusée par
l'écriture »), ⑨ qui mesure la porte **par le geste**, ⑩ le Studio au plafond, ⑪ l'aller-retour
serveur à la source, et ⑧ le câblage de `boot()` — un chemin qu'aucun banc local ne parcourt.
**Éprouvé par RÉINJECTION de DIX mutations**, chacune rougissant sa cible : bulle repeinte (3
rouges), ajout rendu muet (2), plafond qui recompte le remplissage (3), garde de `currentProfile`
retirée (1), porte d'archivage rendue au filtre brut (1), Studio rendu à la lecture brute (1),
`passionsPubliques` rendue à l'ancien filtre (1), restauration qui ne promeut plus (1), échange rendu
à la liste brute (1), cartes rendues au repli (1).

## 🎯 LES PASSIONS DU FIL SONT CELLES DU COMPTE (2026-09-18)

Rapport de Benjamin, deux captures prises à la même minute : le rail du Fil peignait « Suivis ·
Metallerie · Course à pied · Wakeboard · Ski freestyle · … », le Profil disait « 3 PASSIONS ».
Mesuré en base (canal ① d'ADR-012) sur le compte de la capture (`passioadmin@gmail.com`) :
`user.profiles` porte TROIS passions vivantes, `selectedFeedPassions` en porte SEPT — les quatre
de trop (`glisse-ski-freestyle`, `sport`, `cuisine`, `photo`) sont les choix d'une exploration
SANS compte, migrés par `migrerPreferences` comme **intérêts** de fil, jamais devenus des passions
du compte ; le compte a ensuite ajouté ses trois passions dans « Mes passions »
(`ajouterPassionAuFil` AJOUTE, ne retranche jamais) et le Fil a EMPILÉ les deux.

⚠️ **LA RÈGLE EXISTAIT DEPUIS LE 2026-09-01, ELLE N'ÉTAIT TENUE NULLE PART.** `passions-flat-ui`
l'écrit en toutes lettres (« le rail du Fil reste une commande de LECTURE — on y coche et décoche
ce qu'on possède ; on acquiert au Profil »), mais trois points d'écriture des intérêts la
contredisaient : `migrerPreferences` (intérêts sans passions), `onbFinish` V2 (UN profil, jusqu'à
SEPT intérêts — spec §6 d'avant ADR-011 et d'avant le plafond) et `renderProfileStrip`, qui
COMPLÉTAIT le rail par les intérêts sans profil (`_interet_…`) — remède du 2026-08-30 pour rendre
ces intérêts décochables, devenu la surface même du défaut. Un intérêt que le compte ne possède
pas est une bulle de plus que le plafond n'a jamais accordée.

⚠️ **UNE SEULE BORNE, AU SEUL POINT D'ÉCRITURE.** `setFeedPassions` (app-02) ne garde, pour un
compte qui possède des passions, que `passionsPossedeesIds()` (vivantes, hors `_parDefaut`) ;
`interetsBornesAuCompte()` est le discriminant : `comptePassioReel()` ET au moins une passion
possédée. Posée à chaque porte, la prochaine porte l'oublierait (`quickCreateProfile`, le Studio —
déjà payé pour le plafond). `restoreFeedPassions` y passe au démarrage et **PERSISTE** si la borne
a retiré quelque chose : le blob `user_state` de production s'assainit au premier rendu.
`_repriseUserState` (rejeu réseau) rappelle `restoreFeedPassions` — un blob rejoué laissait le Set
d'avant. `renderProfileStrip` ne rajoute rien pour un compte : les deux rails comptent pareil par
construction (verrou ③ : Set pollué HORS de l'autorité, aucune bulle fantôme).

⚠️ **UN VISITEUR N'EST PAS BORNÉ, ET C'EST VOULU** : pas de compte, ses intérêts SONT ses passions
du moment (`appliquerPrefs`), et le rail les peint sans profil comme avant. `comptePassioReel()`
tranche — jamais `state.user.profiles.length` seul : un visiteur peut avoir ajouté une passion au
Profil, et sa recherche de première visite aurait continué de lui être jetée.

⚠️ **LES CHOIX DU VISITEUR DEVIENNENT LES PASSIONS DU COMPTE QU'IL CRÉE**
(`attacherPassionsAuCompte`, first-run.js) par `ajouterPassionAuCompte`, le SEUL moteur d'ajout —
plafond, doublon, Fil, synchronisation compris. Les places se mesurent AVANT chaque appel : au
plafond, le moteur ouvre la fenêtre payante, un mur posé sur un geste automatique. Le profil de
remplissage de `boot()` (« Musique », `_parDefaut`) CÈDE LA PLACE — laissé là, il prenait l'une des
trois places offertes. Au-delà du plafond, un toast dit ce qui a été gardé. La passion de départ du
Studio est le PREMIER choix (le moteur rebascule `currentProfileId` à chaque appel). On juge sur
l'ÉTAT, pas sur le retour du moteur, qui rend `null` aussi quand il RESTAURE une archivée.

⚠️ **L'ONBOARDING V2 CRÉE UNE PASSION PAR CHOIX ET NE LAISSE COCHER QUE `PASSIONS_OFFERTES`**
(`onbMaxPassions()`, lu paresseusement — app-06 charge après app-02 ; plafond coupé = les sept de
la spec). Laisser cocher sept pour n'en garder que trois serait un mensonge d'interface. Au
passage, `deleteProfile` retirait la passion des filtres du PROFIL mais pas du FIL — même famille
qu'`archiverPassion` avant le 2026-08-30.

⚠️ **POINT OUVERT, NOMMÉ** : `nbPassionsVivantes()` compte le remplissage `_parDefaut` tant qu'il
est vivant — un compte neuf qui n'est pas passé par l'exploration voit « Musique » occuper une
place sur trois jusqu'à l'archiver. Antérieur au lot, hors périmètre.

Verrou : `tests/e2e/fil-passions-du-compte.spec.js` (10), dont ① sur l'état EXACT de la capture
(transposé sur le socle embarqué : « metallerie » est une passion créée en production, absente du
référentiel livré), ⑤ la migration (plafond, remplissage, passion de départ) et ⑦ le câblage à la
source. **Éprouvé par RÉINJECTION de quatre mutations** : borne retirée de `setFeedPassions` →
**6 rouges** ; garde du rail retirée → **2** (③ et le câblage) ; attache retirée de la migration →
**3** ; onboarding rendu à « un seul profil » → **1**. Suites réalignées : `onboarding-v2` (« un
seul profil » → une par choix), `onboarding-acceptation` ONB-02/03, `onboarding-passions-v2` §4,
`multi-passion-audit-restant` ③/③ bis (le cas « UNE créée, TROIS en intérêts » n'existe plus ; les
bulles d'intérêt ne survivent que chez un visiteur), `first-run` (fixture à trois intérêts), et
**trois fixtures qui COCHAIENT une passion sans la posséder** — `feed-envie-filtre` (« musculation »,
« cuisine » : cocher, c'est posséder, le fixture les ajoute au compte), `feed-premier-rendu` §7
(« moto » choisie à l'onboarding), `multi-passion-integrite` ⑥ (par `ajouterPassionAuCompte`, le
moteur réel, et non `ajouterPassionAuFil` à la main), `feed-vues-adr010` ⑩ (« cuisine » au compte
avant de la cocher) et ⑬ (les dix passions recochées APRÈS avoir été données au compte — sinon neuf
bulles grisées à `scale(0.95)` et « toutes les bulles ont la MÊME largeur » mesurait l'état coché,
pas la mise en page ; trouvé par le shard 2/6 de la CI, dont le journal est ILLISIBLE d'ici, d'où
le rapporteur `github` : les échecs Playwright sont désormais des annotations du check-run).
⚠️ En local, `creation-passion` ⑭ et trois cas
de `profil-entete-passions` (③ decies quater, sexies, septies) sont ROUGES **sur `origin/main` pur
aussi** (worktree séparé, port 8099) : divergence d'environnement déjà écrite plus haut, pas ce lot.
Détail : `docs/lots-ui/25-FIL-PASSIONS-DU-COMPTE-2026-09-18.md`.

## 🔢 LE RÉFÉRENTIEL PASSE À 5 001 PASSIONS (vague 3, 2026-09-10)

2 088 → **5 001 passions**, 4 350 → **9 100 alias**. L'objectif fixé par l'étude de
capacité (`docs/PASSIONS_CAPACITE_ETUDE_2026-09-09.md`, §5 ter) est atteint. Les plafonds
mesurés n'ont pas bougé : plafond DUR du code 20 000, maximum produit recommandé 12 000.
⚠️ **Zéro identifiant d'origine perdu, zéro libellé d'origine modifié** — et ce n'est pas
une intention, c'est un contrôle qui doit être REJOUÉ à chaque vague (comparer la liste
d'ids d'`origin/main` à celle du dépôt).

⚠️ **LE DÉFAUT LE PLUS GRAVE DE LA VAGUE A ÉTÉ VU PAR UN CONTRÔLE QUI NE CHERCHAIT PAS ÇA.**
En traitant une collision, le lot de corrections a retiré `finance-salaire` — une entrée
**curée**, référencée par `posts.passion_id` en production. Le validateur ne l'a pas vue
par son libellé ni par son id : il l'a vue par la **relation orpheline** qu'elle laissait
(une autre entrée la visait en `broader`). **Un identifiant absent ne lève RIEN** : il rend
« ✨ Passion » sur toutes les publications qui le portent, et ne se voit qu'à l'écran, sur
du contenu réel, donc après la mise en ligne.

⚠️ **LE DÉCOUPAGE EN FICHIERS EST UNE COMMODITÉ DE RELECTURE, PAS UNE FRONTIÈRE DE SENS.**
La moitié des ~212 collisions étaient INTER-FICHIERS : « Ornithologie » vivait dans
`70-vivant`, « Archéologie » dans `80-culture`, « Microbiote » et « Bain de forêt » dans
`90-bienetre`, « Herbier » dans `85-savoirs`. Aucune relecture par domaine ne pouvait les
voir. Seul `npm run passions:valider` les voit — c'est très exactement pour ça qu'il existe,
et il faut le lancer APRÈS CHAQUE LOT, pas à la fin.
⚠️ **Un sigle n'appartient à personne** : « OCR » était déjà l'alias d'une course
d'obstacles, « VAE » celui du vélo à assistance électrique. « SIG », « JO », « BAFA »,
« SCOP » : mêmes télescopages. Un alias en sigle se relit deux fois.
⚠️ Taux de redondance mesuré : **~7 %** (3 125 écrites, 212 retirées). La vague 1 était à
15 % — l'écart ne dit pas la qualité de la méthode, il dit à quel point le domaine visé
était DÉJÀ couvert. Budgéter ~3 200 rédactions pour 3 000 nouvelles.

⚠️ **LE GÉNÉRATEUR DE DELTA NE RÉPOND PAS À CETTE VAGUE, ET IL FAUT SAVOIR POURQUOI.**
`sort_order` est un index **GLOBAL** (`p.sort_order = i + 1`, `referentiel-passions.js`) :
insérer 2 913 entrées décale la valeur de PRESQUE TOUTES les lignes déjà en base. Un delta
« ce qui a changé », même en mode `--etat`, vaudrait donc le miroir entier. L'outil de la
vague 2 reste juste ; le cas est simplement différent.
La réponse est **`scripts/decouper-migration-passions.js`** : le miroir (1,45 Mo) est
découpé en **7 parties de ~240 Ko**, collables une par une dans l'éditeur SQL.
⚠️ **Le découpage CHANGE UNE GARANTIE** : le miroir entier est un `begin; … commit;` unique
(tout ou rien) ; découpé, chaque partie est sa propre transaction, donc un échec à la
partie 4 laisse 1 à 3 appliquées. Acceptable UNIQUEMENT parce que le miroir est additif et
idempotent — on reprend à la partie qui a échoué, jamais depuis la première. Ne pas
réutiliser ce découpeur sur une migration qui, elle, aurait besoin de l'atomicité.
⚠️ **Un découpeur qui perd une instruction en silence est pire que pas de découpeur** : on
croirait avoir tout appliqué. D'où DEUX contrôles à deux niveaux — le script réassemble ses
parties et compare la liste d'instructions au fichier d'origine (le TEXTE) ;
`tests/sql/decoupage-migration-passions.test.sh` (gate CI) **exécute** les deux chemins sur
deux bases PostgreSQL jetables et compare l'empreinte **ligne à ligne** (l'EXÉCUTION). Une
instruction peut être intacte au texte et le découpage faux à l'exécution. Le banc
redécoupe avant de mesurer : un miroir régénéré sans redécoupage ferait appliquer
l'ANCIENNE version, en silence.

⚠️ **« 568 Ko jamais au démarrage » — l'invariant tient, il devient PLUS cher à enfreindre.**
`data/passions-v1.json` passe de 154 à **568 Ko**. Il n'est toujours chargé qu'au premier
usage réel (`passions-plates` ⑤ et ⑰ bis). Les commentaires qui citaient « 160 Ko » ont été
corrigés dans le CODE VIVANT ; ceux des documents d'époque ont été laissés — ce sont des
mesures datées, les réécrire falsifierait l'histoire.

⚠️ **UN TEST QUI TIENT PAR ACCIDENT FINIT TOUJOURS PAR LE DIRE, et c'est arrivé encore.**
`creation-passion.spec.js` utilisait « sculpture sur glace » comme exemple de nom INCONNU
du référentiel. Nom parfaitement plausible… donc entré au référentiel à la vague 3 : six cas
sont tombés d'un coup, pour une prémisse périmée, pas pour un défaut du code (même famille
que `user-passions-miroir` le 2026-09-09). Le nom d'essai est désormais une chaîne que
personne n'écrira jamais (`NOM_ESSAI`/`ID_ESSAI`/`LIBELLE_ESSAI` en tête de fichier), et le
cas ⓪ **VÉRIFIE** son absence au lieu de l'espérer, avec un message qui dit quoi changer.
⚠️ Au passage : ces constantes vivent côté **Node**, jamais dans le navigateur — chaque
`page.evaluate` doit les recevoir en ARGUMENT, sinon `ReferenceError` dans la page.

Reste ouvert : **1 021 passions n'ont encore qu'UN alias** (cible 2, plancher 1). Le plancher
ne passera à 2 que quand l'alerte sera à zéro — un objectif laissé en alerte permanente est
un objectif que plus personne ne lit. Détail complet : `docs/PASSIONS_CAPACITE_ETUDE_2026-09-09.md`
§5 ter · application : `docs/APPLIQUER_MIGRATION_PASSIONS.md` (mise à jour du 2026-09-10).

## 🎿 « ON EST CENSÉ AVOIR 5 000 PASSIONS ? » — TROIS SURFACES CHERCHAIENT DANS 19 (2026-09-12)

Rapport d'écran de Benjamin, capture à l'appui : dans « Qu'est-ce qui te passionne ? », taper
« Ski » rendait **« Aucune passion ne correspond. Essaie un autre mot. »**
Mesuré le jour même, dans cet ordre — et c'est l'ordre qui compte :
**la base est bonne** (`select count(*) … where status='active'` = **5 003**, dont **15** de ski,
canal ① d'ADR-012), **le dépôt est bon** (`data/passions-v1.json` livre 5 001 entrées, dont **21**
de ski). Le défaut était **entièrement côté client**, et il ne touchait pas le référentiel : il
touchait **qui le consulte**.

⚠️ **LA QUESTION « LES 5 000 SONT-ELLES ACTIVÉES ? » N'A PAS UNE RÉPONSE, ELLE EN A UNE PAR
SURFACE.** Activées en base, livrées dans l'artefact, et pourtant invisibles sur trois écrans.
Répondre « oui, la migration est appliquée » aurait été exact et inutile. **Un référentiel n'est
actif que là où quelqu'un l'interroge** ; partout ailleurs il est un fichier sur un disque.

### Le défaut, et pourquoi il est passé sous tous les filets

`allPassions()` (app-02) = **socle embarqué (19) + passions perso du compte**. Il ne contient
AUCUNE des 5 001. Trois surfaces s'appuyaient dessus pour laisser quelqu'un **choisir** :

- **`js/first-run.js`** — `catalogue()`/`chercher()` du panneau de première visite. C'est celui de
  la capture, et **le seul écran que tout nouveau visiteur traverse**.
- **`openCreateGroup`** (app-05) — `allPassions().filter(p => myPassionIds.includes(p.id))`
  INTERSECTAIT les passions du compte avec le socle : un compte dont les passions viennent du
  référentiel obtenait une grille **VIDE**, et « Passion(s) du groupe (1 à 3) » est obligatoire.
  **Impasse dure, sans message.**
- **`openCreateEvent`** (app-07) — le `<select>` listait `passionsPubliables()`, donc le socle. Sur
  le **MÊME écran** on pouvait **filtrer** parmi 5 001 rencontres et n'en **organiser** que dans 19.

⚠️ **C'EST EXACTEMENT LE DÉFAUT CORRIGÉ LE 2026-09-03 SUR LA PAGE « RECHERCHER » (fiche 20), ET LE
CORRECTIF N'ÉTAIT ALLÉ QUE LÀ.** Son propre commentaire dit « ELLE NE CHERCHAIT QUE DANS LE SOCLE
EMBARQUÉ » — neuf jours plus tard, trois surfaces disaient encore la même chose. **Corriger une
surface, c'est corriger une surface** : la famille se traque au `grep` (`allPassions`,
`passionsPubliables`, `PASSIONS.filter`) et se re-traque après CHAQUE correctif de ce type.

⚠️ **LE MODE ÉDITION D'`openCreateEvent` PORTAIT DÉJÀ LA PREUVE DU MANQUE** : il réinjectait à la
main la passion d'origine « (non publiable) » quand elle était absente de la liste. Le trou était
connu et n'avait été rustiné que du côté où il faisait une erreur VISIBLE. **Une rustine locale sur
un défaut général est un panneau indiquant où chercher.**

### Les trois pièges du correctif

⚠️ **① CHOISIE PUIS INVISIBLE.** `interetsDuVisiteur` (first-run) filtre par `metaPassion`, qui
passe par `estPassionCanonique` — laquelle ne connaît **hors ligne que les 19**. « Ski alpin » était
donc choisi, validé, puis **JETÉ EN SILENCE** : le fil ne changeait pas et rien ne le disait.
D'où le registre `_refVues` : **une passion que ce panneau a MONTRÉE est réelle par construction**
(elle vient du référentiel, donc de la table `passions`), et `enregistrerPassionCanonique` (app-02)
l'inscrit dans le Set `_passionsCreees`, **séparé** de `_referentielPassions` — écrire dans ce
cache à un seul coup interdirait le chargement du vrai référentiel pour toute la session. Rien
n'est desserré : on n'inscrit QUE ce que le référentiel a rendu.

⚠️ **② « AUCUNE PASSION NE CORRESPOND » PENDANT QUE LE RÉFÉRENTIEL RÉPOND EST UN MENSONGE**, et
c'est très exactement le message lu à l'écran. Le socle est peint **immédiatement** (résultat
instantané, hors ligne compris), le référentiel s'y **ajoute** ; tant qu'une réponse est en vol la
grille dit « Recherche… ». `_panneauEnVol` se pose **à la frappe**, pas dans le timer : sinon les
160 ms d'anti-rebond rouvrent la fenêtre du message trompeur.

⚠️ **③ ON NE PEINT JAMAIS 5 001 TUILES** (fiche 20) : la grille est un **aperçu** borné à 60, la
recherche est le chemin vers le reste. « Voir toutes les passions » demande `chercherAsync("")`,
qui rend les suggestions du moteur, déjà classées.

Anti-rebond 160 ms et jeton d'annulation sont repris **à l'identique** d'app-07 : sans eux, taper
« guitare » lance sept recherches et une réponse lente partie sur « gui » écrase « guitare ».

### ⚠️ DEUX PIÈGES DE BANC, ET LES DEUX RENDAIENT UN TEST VERT SUR LE DÉFAUT

⚠️ **`_activeFeedPassions` EST UN `let` DE PORTÉE SCRIPT (app-01), PAS UNE PROPRIÉTÉ DE `window`.**
`window._activeFeedPassions` rend `undefined`, donc `(… || []).slice()` rend `[]`, donc l'assertion
« la passion est dans le fil » passait **sur un tableau vide**. Il se lit par son **nom nu** dans
`page.evaluate`. Même famille que `studioType` et `photoDataUrl`.

⚠️ **LE SERVICE WORKER SERT `data/passions-v1.json` HORS DU ROUTAGE DE PLAYWRIGHT.** Mesuré : un
`page.route("**/data/passions-v1.json")` **n'est jamais appelé** (compteur à 0) alors que
`page.on("request")` voit bien la requête partir et que les données arrivent. Un cas bâti sur une
route retenue ou abandonnée est donc **vert quoi qu'il arrive** — et le cas « repli hors ligne »
écrit ainsi ne prouvait rien, d'autant qu'il cherchait « Musique », qui est dans le socle. On mute
donc **`PassioPassions.chercherAsync`**, comme la maison mute `window.supa.from`.
⚠️ Corollaire : `bootVisiteur` pose `page.route("**/*")` et **capte tout** ; une route ajoutée après
lui n'est pas consultée.

Verrous : `tests/e2e/premiere-visite-referentiel.spec.js` (6) et
`tests/e2e/passions-organiser-et-groupe.spec.js` (4, dont ⓪ qui **VÉRIFIE** que la passion d'essai
est absente du socle au lieu de l'espérer, et ③ que le repeint ne change pas le choix — repeindre
un `<select>` en perdant la sélection ferait publier sous une AUTRE passion, en silence).
**Éprouvés par RÉINJECTION** : la grille rendue au socle fait rougir 3 cas sur 6 ; le registre
retiré fait rougir exactement celui qui mesure « choisie puis invisible » ; les deux surfaces
remises à `allPassions()` font rougir 3 cas sur 4, la prémisse restant verte.

### ⚠️ QUATRE DÉFAUTS INTRODUITS PAR LE CORRECTIF LUI-MÊME, TROUVÉS PAR `audit-passio`

Les gates étaient vertes, 111 tests au vert, et le lot rouvrait **deux fois** le défaut qu'il
fermait. À conserver : **la famille commune est « le correctif marche pendant la démonstration »**.

⚠️ **① LA COCHE DU GROUPE ÉTAIT EFFACÉE PAR LE REPEINT — la même impasse dure, décalée de deux
secondes.** `_groupeAssurerLibelles` réécrivait `innerHTML` ; `confirmCreateGroup` relit
`.group-passion-option.selected`. Mesuré : coches avant repeint **1**, après **0**. La grille est
le premier bloc interactif après le nom, donc on coche AVANT que les 568 Ko arrivent, et « Créer le
groupe » répond « Choisis au moins 1 passion ». **Le même lot le faisait correctement dans app-07**
(`sel.value = choix`) : c'est l'asymétrie entre deux surfaces sœurs qui a laissé passer le défaut.

⚠️ **② `_refVues` EST UNE MÉMOIRE DE SESSION, ET « CHOISIE PUIS INVISIBLE » REVENAIT AU
RECHARGEMENT.** Première visite : le ski entre dans le fil. Rechargement : il y est encore
(`restoreFeedPassions` ne filtre rien). On rouvre le panneau, on ajoute « Musique », on valide →
**le ski est jeté**, `estPassionCanonique` le rendant `false` et le registre étant vide. Et le pire
endroit est `migrerPreferences`, appelée depuis `reprise()` **après le `location.reload()`** de
« Se connecter » : la passion est perdue au moment exact où elle devrait s'attacher au compte. La
réponse n'est pas de persister un registre, c'est `passionPlate(id)` — **le référentiel plat est le
MIROIR de la table `passions`**, sa réponse se refabrique à chaque session. ⚠️ **Hors repli hors
ligne** : `repliHorsLigne()` fabrique ses entrées depuis le socle et `state.user.profiles`.

⚠️ **③ LE LOT ÉLARGISSAIT LA LISTE BLANCHE DE PUBLICATION.** Il appelait
`enregistrerPassionCanonique` sur tout résultat affiché, avec le commentaire « on n'y inscrit QUE ce
que le référentiel a rendu » — **que le code ne vérifiait pas**. En repli hors ligne, `charger()`
bâtit ses données depuis `state.user.profiles` : mesuré, `estPassionCanonique("custom_…")` passait
de `false` à **`true`**. L'appel n'était même pas nécessaire (`metaPassion` consulte `_refVues`
AVANT `passionConnue`). **`estPassionCanonique` reste la SEULE autorité de publication, et un lot
d'AFFICHAGE n'y touche pas** — `_exChercherPassions`, le correctif du 03/09 dont ce lot se réclame,
n'inscrit rien du tout.

⚠️ **④ `PassioPassions.charger()` ET `chargerReferentielPassions()` SONT DEUX MÉCANISMES DISJOINTS,
et un commentaire du lot les confondait.** Le premier remplit le JSON d'**affichage**, le second
`_referentielPassions`, la liste blanche que `requiredCanonicalPassion` consulte à
l'**enregistrement**. Mesuré : référentiel plat chargé, `estPassionCanonique("glisse-ski-alpin")`
rend encore **`false`**. Conséquence vivante : le `<select>` proposait une passion que « Publier »
refusait — là où, avant le lot, elle n'était pas proposée du tout. On demande donc les **deux** à
l'ouverture. ⚠️ Et filtrer par `estPassionCanonique` **seule** ramènerait les 19 : la liste accepte
aussi ce que le référentiel plat connaît.

⚠️ **AU PASSAGE, DEUX VERROUS QUI NE VERROUILLAIENT RIEN.** ⓐ « Voir toutes les passions » assertait
`> 12` — or `voirToutes()` peignait DÉJÀ les 19 du socle avant le lot, et le cas restait vert
**référentiel entièrement coupé**. L'élargissement se mesure contre `allPassions().length`, pas
contre une constante. ⓑ Les cas de la seconde suite **n'exerçaient jamais le repeint** :
`PassioPassions.pret()` est déjà vrai à l'ouverture quand le compte porte une passion hors socle
(`evaluerBesoinDeNoms` a chargé au boot), donc les deux fonctions neuves sortaient sur leur garde
`m.pret()` — **c'est très exactement pourquoi le défaut ① est passé**. Il faut RETARDER le
référentiel dans le banc. Corollaire : le cas « 568 Ko jamais au démarrage » vaut pour un
**visiteur sans passion**, pas pour un compte dont une passion est hors socle.

### ⚠️ LE PIÈGE D'ENVIRONNEMENT EN SENS INVERSE : ROUGE EN LOCAL, VERT EN CI

La maison connaît « vert en local, rouge en CI » (divergence du vrai SDK) et le cherche partout.
**L'inverse existe aussi, et il fait perdre autant de temps.** Mesuré le 2026-09-12 en cherchant
pourquoi le lot était rouge après une fusion de `main` :

- `tests/e2e/profil-visite-options.spec.js` (5 cas) et trois cas de `profil-entete-passions`
  échouent **en local**, sur `origin/main` PUR, dans un worktree neuf — donc sans aucun apport du
  lot en cours. Symptôme : `.modal.modal-fullscreen` « element(s) not found » après
  `openUserProfile("u_lea")`.
- Les mêmes sont **VERTS en CI sur ce même commit** (run 2642).

⚠️ **CONSÉQUENCE DE MÉTHODE, ET C'EST LE VRAI ENSEIGNEMENT** : rejouer le shard en échec en local
a produit **8 échecs qui n'étaient pas ceux de la CI**. Une reproduction qui rougit n'est une
reproduction que si elle rougit **pour la même raison** — sinon elle envoie enquêter à côté, avec
la conviction d'avoir trouvé. Le contrôle qui tranche tient en une commande : **rejouer la suite
suspecte sur `origin/main` dans un worktree séparé** (`git worktree add`, `PASSIO_PORT=8099` pour
ne pas percuter le serveur du port 8080). Si elle y rougit aussi, le lot est hors de cause et il
faut chercher ailleurs.

⚠️ **ET LA COMPOSITION D'UN SHARD N'EST PAS STABLE ENTRE DEUX COMMITS** : Playwright répartit des
CAS, pas des fichiers. Ajouter des tests — le lot en ajoute, la fusion de `main` en apporte deux
suites de plus — **décale tout le découpage** : le « shard 4/6 » d'avant et celui d'après ne
contiennent pas les mêmes tests. Comparer « le shard 4 était vert, il est rouge » n'a donc aucun
sens sans regarder ce qu'il contient. Rejouer `--shard=4/6` en local ne rejoue le même ensemble
que si le nombre total de cas est identique.

⚠️ **POINT OUVERT, ET IL EST DÉLIBÉRÉMENT LAISSÉ** : le moteur IA local (`aiGenerateResponse`,
app-06) ne sait nommer que 19 passions dans sa branche « 🎯 Passions trouvées », et ses cartes sont
cliquables — donc c'est une surface de découverte, bornée au socle, en comparaison littérale sans
alias ni accents. Ce n'est **pas** un blocage (c'est le repli de l'Edge Function Claude, qui répond
en temps normal) ; c'est le prochain de la famille.

## 🔤 ALIAS À LA CRÉATION D'UNE PASSION (2026-09-10)

Trouvé en VÉRIFIANT un autre lot, pas par un rapport : après le rattrapage des alias (3 674, plus une seule des 2 088 passions curées sans alias), la base rendait encore **six lignes à zéro** — exactement l'écart entre la base (2 094) et le dépôt (2 088), c'est-à-dire les passions **créées depuis l'application**. `creer_passion` écrivait `aliases = '{}'` EN DUR. « GRS » existe depuis le 2026-09-09 et reste introuvable en tapant « gymnastique rythmique ». **Inégalité structurelle** : une passion curée a deux ou trois portes d'entrée, une passion créée n'en a qu'une — alors que son auteur est justement celui qui sait comment on la nomme autrement.
⚠️ **LE LIBELLÉ SEUL DÉCIDE DU DOUBLON, UN ALIAS N'A JAMAIS CE POUVOIR.** Créer « Course nocturne » avec l'alias « running » n'en fait pas un doublon de Running — l'alias y est plus général. Un alias qui percute l'existant est **ÉCARTÉ, jamais un motif de refus** (le banc mesure les deux sens : l'alias part, la passion est créée quand même).
⚠️ **ÉCARTÉ, MAIS PAS EN SILENCE** : un alias qui est le LIBELLÉ d'une autre passion fait remonter DEUX entrées pour le même mot, et `rechercher_passions` départage alors sur un critère que personne n'a choisi — l'erreur que `valider-referentiel-passions.js` refuse dans le dépôt et que la base ne refusait **nulle part**. `creer_passion` RETOURNE donc les alias RETENUS, et le client remonte `aliasRetenus` : ce que le serveur a gardé, jamais ce qu'on a demandé.
⚠️ **UNE SURCHARGE, PAS UN REMPLACEMENT.** Un troisième paramètre `default null` sur la même fonction rendrait tout appel à DEUX arguments **AMBIGU** (« function is not unique ») — et un appel ambigu, côté PostgREST, se lit comme « la fonction n'existe pas », donc comme un repli sur la demande non publiable. `creer_passion(text,text)` survit en déléguant à `creer_passion(text,text,text[])`. ⚠️ Le changement de type de retour impose un `DROP`, qui **efface les grants des DEUX signatures** : les `revoke`/`grant` sont rejoués pour chacune, et **nommément pour `anon`** (les privilèges par défaut de Supabase les redonnent par un grant NOMINATIF qu'un `revoke ... from public` laisse entier).
⚠️ **DÉPLOYABLE AVANT SA MIGRATION, et c'est mesuré** (verrou ⑮) : `creerPassion` n'ajoute `p_aliases` **que si des alias ont été saisis** — sans saisie, la charge utile est identique à l'octet près. Sinon une base à deux arguments répondrait `PGRST202`, que `creerPassion` traite comme un **verrouillage DÉFINITIF de la création pour toute la session**.
⚠️ **`rendrePied` POSE `innerHTML` À CHAQUE FRAPPE** : le champ d'alias garde sa valeur sur l'INSTANCE (`this.alias`), l'écoute est **déléguée** (elle survit au remplacement du nœud) et ne déclenche aucun re-rendu — même famille que le cache `_lastHtml` de `renderProfileStrip`. Le champ n'apparaît **que si la création est possible** : sous le chemin de demande les alias ne seraient transmis à personne, et un champ qui ne sert à rien est un mensonge d'interface.
Rattrapage des passions déjà créées : `npm run passions:moderation alias --id … --ajouter "a,b"` (canal ② d'ADR-012). ⚠️ Il **REFUSE** un alias qui percute, là où le serveur l'écarte — ici il y a un humain devant. ⚠️ Réservé aux `user_suggested` : les alias des entrées curées vivent dans `data/passions/` et une retouche en base serait **écrasée au prochain delta**.
Verrous : `scripts/verifier-migration-creation-passion.sh` (70 contrôles, gate CI — dont ⑥ quater) et `tests/e2e/creation-passion.spec.js` (18, dont ⑭–⑱). ⚠️ Le contrôle de retour arrière du banc ne supprimait **qu'une** des deux signatures : il annonçait « exécuté » en laissant la fonction vivante sous l'autre forme. Détail et points ouverts (4 résidus de test `active` en prod) : `docs/lots-ui/24-ALIAS-A-LA-CREATION-2026-09-10.md`.

## 👥 « JEREM A PUBLIÉ, ÇA N'APPARAÎT PAS DANS MON FIL » — LA DÉMO PASSAIT DEVANT LES COMPTES SUIVIS (2026-10-23)

Rapport de Benjamin après un essai à trois comptes réels (Jerem, compte **privé**, suivi après demande acceptée). **Mesuré, et ce n'était ni la RLS ni le suivi** : `follows` = `accepted`, `user_state` de Ben portait Jerem dans `following`, « Suivis » coché ; la télémétrie montre le post **reçu en temps réel** (`rt_recv post`, 19:28:36), puis Ben qui bascule ses bulles sans le trouver et finit par l'aimer **depuis le profil de Jerem**. Reproduit dans le vrai code : le post est dans `allFeedPosts()`, et `rankFeedPostsForIntents` le classe **19e sur 40** (1,35 contre 2,00 pour « Léa Moreau — Exemple PASSIO »).
**Cause** : le défaut du 2026-09-02 (« je viens de publier »), que la garantie n'avait réglé que pour l'auteur. Une publication neuve a un engagement **nul** ; la démo a des dates recalculées à chaque ouverture (toujours fraîche) et un engagement fabriqué. Le fil ne peint que 20 cartes.
**Correctif** (`feedPostScore`, app-02) : `FEED_SUIVI_BONUS = 2,2` pendant `FEED_SUIVI_HEURES = 48` pour une **vraie** publication d'un compte suivi — au pire 0,368 + 0,35 + 2,2 = 2,92 > 2,83 (meilleur score ordinaire **avec** bonus d'envie). `FEED_MA_PUBLI_BONUS` passe de 1,2 à **4,5** pour que ma publication fraîche reste devant (5,46 > 5,02). ⚠️ **Jamais pour la démo** (`_source === "seed"`, le discriminant de l'étiquette « Exemple PASSIO ») : « Léa » est suivie sur des comptes réels. ⚠️ Un barème qui garantit une place doit compter le **bonus d'envie** (jusqu'à 0,56), que le calcul du 2026-09-02 oubliait.
Verrou : `tests/e2e/fil-suivi-garantie.spec.js` (5) — ① et ② tombent quand on remet le bonus à 0 (réinjection faite).

## 🕒 LE FIL DEVIENT CHRONOLOGIQUE : LE PLUS RÉCENT EN HAUT, TOUJOURS (2026-10-24)

Demande de Benjamin, le lendemain du rapport sur Jerem : « il faut mettre toujours les posts les plus récents en haut du feed ». `renderFeed` et le repli d'exploration ordonnent désormais par **`trierFilChronologique`** (app-02) : `createdAt` décroissant, ex-æquo départagés par l'identifiant. **Les envies FILTRENT toujours** (`_envieRetient`), elles ne réordonnent plus rien.
⚠️ `rankFeedPosts`, `rankFeedPostsForIntent(s)`, `feedPostScore` et les garanties `FEED_MA_PUBLI_BONUS` / `FEED_SUIVI_BONUS` (fiche précédente) **n'ordonnent plus le Fil** ; ils restent en place, gardés par leurs suites (`feed-ranking`, `feed-intents`, `fil-suivi-garantie`). Les rebrancher, c'est rouvrir cette décision.
⚠️ Le contenu de démonstration a des dates recalculées à chaque ouverture : en chronologique, il s'intercale avec les vraies publications selon cette date fabriquée.
⚠️ **Dépassé le 2026-11-01** (fiche 🧱 ci-dessous) : le réel passe désormais DEVANT toute la démo ; le chronologique ne vaut plus qu'à l'intérieur de chaque groupe.
Verrou : `tests/e2e/fil-chronologique.spec.js` (3) — ① et ② tombent quand on rebranche l'ancien classement (réinjection faite).

---

## 🚀 LANCEMENT GRATUIT : LE MUR DES TROIS PASSIONS EST LEVÉ POUR TOUS (2026-11-01)

Demande de Benjamin, après le plan `docs/PLAN_MONETISATION_2026-11-01.md` : « c'est parti, je lance
l'app en gratuit, mets tout en place ». Mesuré le 01/11 : 14 comptes, aucune connexion sur 7 jours,
aucune rencontre payante. Le plafond de 3 passions vivantes et le quota de 3 changements ne servaient
qu'une offre payante inexistante ; ils coûtaient la découverte (plus de passions = plus de croisements).

**Le levier est UN SEUL interrupteur, en amont des deux qui existaient** : `PLAFOND_PASSIONS_EN_VIGUEUR
= false` (app-06) fait rendre faux à `plafondPassionsArme()`, donc à `plafondPassionsActif()`, donc à
`quotaChangementsActif()` — le chemin même du mode « passions illimitées » de l'éditeur, déjà verrouillé
(fiche ♾️ ci-dessus) : `passionsRestantesOffertes` → Infinity, l'écran retire seul « sur N » et
l'alerte de quota, l'onboarding revient à `ONB_MAX_PASSIONS` (7).

⚠️ **Le sens est celui du rideau d'accès (2026-09-11) : levé par défaut, armé par adhésion de
l'appareil** — `window.PASSIO_PLAFOND_PASSIONS = true` ou `localStorage.passio_plafond_passions_v1 =
"1"`. Armer une limite sur SON appareil ne donne rien à personne ; aucune lecture ne lève une limite
que le produit applique. Les **9 suites** qui éprouvent le plafond l'arment par `armerPlafondPassions`
(app-helper, variable de `window` reposée à chaque navigation, insensible à un `localStorage.clear()`) —
dont `contraste-aa.spec.js` ①, qui mesure l'état « porte pleine » qui n'existe que plafond armé.

⚠️ **Ce que le lancement ne coûtera pas au retour du plafond (PASSIO+, phase 3)** : un compte qui a pris
cinq passions les GARDE (la fusion ne rétrograde jamais l'état serveur), et un changement fait pendant
le lancement n'est jamais facturé (le journal fige `compte: quotaChangementsActif()` À L'ÉCRITURE — faux
ici). Les deux sont mesurés par `lancement-gratuit.spec.js` ③ et ⑤.

⚠️ **Ce qui n'est PAS levé** : les 3 CRÉATIONS de passion (noms absents du catalogue), tenues par le
serveur (`creer_passion` + `passion_quotas`). Un drapeau client ne lève jamais un plafond serveur, et
elles servent aussi d'anti-abus (modération).

⚠️ **Plafond levé = rafales d'écritures de la vitrine** (audit `audit-passio` du même jour) : chaque
ajout appelle `supaSavePassionState`, qui envoie la liste COMPLÈTE lue au départ ; l'onboarding en
attache jusqu'à sept d'un coup, et la dernière écriture ARRIVÉE gagnait — parfois la plus courte,
jusqu'à la réconciliation du démarrage suivant. Défaut préexistant, amplifié de 3 à N : la fonction
est désormais une FILE (app-08) — une écriture en vol au plus, les appels qui arrivent pendant
qu'une écriture attend se fondent en elle, et elle lit l'état AU MOMENT DE PARTIR ; une écriture
bloquée ne retient pas la file plus de 20 s. L'écriture elle-même est `_supaSavePassionStateMaintenant`.
Les textes qui annonçaient encore « 3 offertes » / « retour à 3 passions » se taisent plafond levé
(la bascule « illimité » de l'éditeur disparaît : elle ne lèverait rien).

Verrou : `tests/e2e/lancement-gratuit.spec.js` (6) — **réinjection** : `PLAFOND_PASSIONS_EN_VIGUEUR =
true` rend ①②③④ rouges, ⑤ (le réarmement) reste vert ; la file retirée rend ⑥ rouge.

---

## 🧱 LE RÉEL D'ABORD, LES EXEMPLES ENSUITE — ET DES EXEMPLES CRÉDIBLES (2026-11-01)

Demande de Benjamin : « le contenu exemple PASSIO est là juste pour remplir le feed en attendant qu'il y ait
beaucoup d'utilisateurs ; il faut toujours afficher les contenus des vrais utilisateurs en priorité en haut et
faire passer en second plan les exemples. Ensuite fais un gros travail sur ces exemples pour améliorer leur
qualité et leur réalisme, et rajoutes-en ».

**① L'ordre.** `ordonnerFil` (app-02) : TOUTES les publications réelles (serveur, les miennes, le direct) en
chronologique, PUIS les exemples, en chronologique entre eux. Utilisé par `renderFeed` et par le repli
d'exploration. Le discriminant est `p._source === "seed"` (celui de l'étiquette « Exemple PASSIO ») — jamais la
forme d'un identifiant : `getMyUserId()` fabrique un `u_<aléatoire>` pour un appareil sans session, et sa
publication est réelle. Avant, la démo — datée à chaque ouverture, donc toujours fraîche — passait devant une
vraie publication d'avant-hier.
Coupures : `localStorage.passio_fil_reel_dabord_v1 = "0"` / `window.PASSIO_FIL_REEL_DABORD = false` (l'ordre
redevient celui du 2026-10-24 et le séparateur disparaît).

**② Le séparateur « Exemples PASSIO »** (`poserSeparateurExemples`, app-02 ; style `.feed-exemples-sep`, posé
AVANT le bloc UI-4A5). Juste avant la première carte d'exemple de la fenêtre peinte ; deux textes : après du
réel (« Tu es à jour… ») ou seul (aucune vraie publication, bouton « Publier la première »). ⚠️ **Frère des
cartes, jamais dedans** : le fenêtrage ne compte que les `.post[data-postid]` et la réhydratation régénère
l'INTÉRIEUR d'une carte. Il est reposé après chaque peinture (rapide, complément différé, incrémentale, no-op) et
APRÈS `PassioUIV2.decorateFeed`, pour qu'un module « après la Nᵉ carte » se glisse devant lui. Son état entre
dans `_feedDomSig`.

**③ Le réel plus ancien est chargé AVANT de laisser lire les exemples** (`completerFilAvecLeReel`, app-08). Une
page serveur fait 20 lignes ; sans ce geste, une vraie publication de la page 2 n'arrivait qu'à la sentinelle
du bas — après une vingtaine d'exemples, et insérée AU-DESSUS de ce qu'on lisait. ⚠️ **Borné** :
`FIL_REEL_PAGES_MAX = 3` lectures par compte et par session, une seule en vol (`_feedPageLoading`, partagé avec
« Charger plus »), la fenêtre (`_feedRenderLimit`) n'est PAS élargie. Sans borne, un compte dont les passions ne
croisent aucune vraie publication balaierait toute la table à chaque rendu. La boucle de pagination est
désormais `_chargerPageServeurSuivante`, partagée avec `loadMoreFeedPosts` (corps inchangé).
⚠️ **Trouvé par la CI sur la première version** (`capacite-fil-cache`, 3 rouges) : la lecture automatique
partage `_feedPageLoading`, et un « Charger plus » (ou la sentinelle) tombant pendant elle ressortait SANS RIEN
FAIRE — un geste perdu en silence. `loadMoreFeedPosts` attend désormais la lecture automatique en vol
(`_filReelEnVol`), puis suit son cours : jamais deux lectures en même temps, jamais un geste perdu.

**④ Le réalisme — ce qui trahissait la démo n'était pas le texte, c'était la STRUCTURE.** Mesuré sur les 369
exemples : médiane 27 h et un quart dans les 14 dernières heures, des séries d'un même auteur espacées de
48 minutes (« Léa » cinq fois en tête du fil Musique) ; médiane **134 « j'aime »**, maximum 1 203, pour un réseau
de 14 comptes ; **365 cartes sur 369** avec l'une des 19 mêmes photos (la même forêt 36 fois). `curerExemples`
(app-01, en fin de `buildSeed`, DÉTERMINISTE — une graine FNV par identifiant) : chaque auteur publie à son
rythme sur 21 jours (≈ 22 exemples par jour, jamais entre 1 h et 7 h), les commentaires gardent leur écart à la
publication ; les compteurs suivent `2 + 2,2·√ancien` avec une maturité (une carte d'une heure n'a pas encore ses
« j'aime ») — médiane 26, maximum 70 ; une couverture sur deux environ passe en TEXTE SEUL (questions et listes
d'abord), les autres tournent dans une famille de photos et ne se répètent jamais d'une carte à la suivante.
⚠️ **Aucune photo nouvelle n'a été devinée** : `images.unsplash.com` est fermé dans la session de travail, donc
les 26 clés ajoutées à `COVER_PHOTOS` (app-02) sont TOUTES des photos déjà servies par l'application (catalogue
`PASSIONS`, affiches des bobines d'exemple). Une famille n'a que des photos dont le sujet convient à toute
publication de la passion (la photo de pizza présumée a été écartée de la cuisine) ; une famille à une seule
photo sûre alterne photo et texte seul. Sur une photo CHARGÉE, la capsule « 🎸 Musique » se masque
(`.cover-ok`) : l'en-tête de la carte nomme déjà la passion. Textes retouchés : p1 et p4 (slogans « l'esprit
PASSIO », « meet-up Passio », coquille « Quiqui »), le journal de Clara, p413 (copie de p414 : même lieu, même
commentaire) et le commentaire jumeau de p408.

**⑤ Les exemples des passions PRÉCISES.** Les 369 exemples ne portaient que les 19 passions larges ; or les vrais
comptes cochent « Course à pied », « Football », « Trail », « Escalade », « Sport senior », « Via ferrata »…
(`user_state.selectedFeedPassions`, mesuré le 01/11) : leur fil n'avait AUCUN exemple. `exemplesPassionsPrecises`
(app-01) ajoute **39 personas et 99 publications** sur 46 passions précises, écrites une par une (lieux réels,
gestes précis, aucune mention de l'application), dont deux passions créées par des comptes (`metallerie`,
`dark-romance`). ⚠️ Aucune n'a d'`eventId` : un exemple ne promet pas une activité qui n'existe pas.
⚠️ **Nommées SANS le référentiel** : `PASSIONS_EXEMPLES` (app-01) est lue par `passionById` (après le référentiel,
avant le générique « ✨ Passion ») et comptée comme connue par `socleConnu` (passions-flat.js) — sinon chaque
démarrage téléchargerait 568 Ko pour nommer de la démo. Libellés, emojis et couleurs sont RECOPIÉS de
`data/passions-v1.json` ; le verrou ⑦ refuse toute divergence. C'est de l'affichage : `estPassionCanonique`
ne la lit pas.
⚠️ **Une passion de cette table n'est plus « inconnue du socle »** : `passions-plates` ⑰ ter, quinquies et
sexies éprouvaient le chargement du référentiel avec « sport-escalade » — ⑰ quinquies est tombé en CI, les deux
autres restaient verts sans plus rien prouver. Ils éprouvent désormais « sport-squash », et un cas « ⑰ prémisse »
vérifie qu'elle n'est nommée par rien d'embarqué. Tout test qui veut une passion « hors socle » doit la choisir
hors de `PASSIONS_EXEMPLES` aussi.

⚠️ **UN INVARIANT DE RÉALISME DOIT TENIR À TOUTE HEURE** (même jour, après la fusion) : ⑨ était vert sur la PR
et ROUGE sur `main` une heure plus tard — le déploiement a été sauté. Le renvoi des publications nocturnes à la
veille au soir (`_heureVraisemblable`) dépend de l'heure d'ouverture et recollait parfois deux cartes d'un même
auteur (8 instants sur 144, balayage sur 48 h). `_separerAuteurs` défait chaque adjacence par échange de dates
avec une carte plus ancienne d'un autre auteur : l'invariant est désormais GARANTI, et ⑪ le vérifie à 144
instants simulés (`Date.now` remplacé le temps de `buildSeed`) — rouge sans le correctif, aux instants mêmes de
la CI de `main`. Leçon : un contenu calculé à partir de l'heure se teste sur un balayage d'heures, jamais à
l'instant du run.

Verrou : `tests/e2e/fil-reel-dabord.spec.js` (11) — ⑪ tombe sans `_separerAuteurs` et ⑩ sans l'attente de
`_filReelEnVol` (réinjections faites) ; ①②⑤ tombent si `renderFeed` retrouve
`trierFilChronologique` ; ⑥ compte les lectures (exactement 3) ; ⑦⑧ tiennent la table et la couverture des
passions cochées en production ; ⑨ les invariants de réalisme (plafond de « j'aime », étalement, aucune rafale
d'auteur, aucune photo répétée deux fois de suite, commentaires dans le cadre, même fil à chaque ouverture).

## 🔁 « INFINITE RECURSION » SUR `passion_requests` — PLUS UNE DEMANDE NE PASSAIT, ET LA CORRECTION NAÏVE ROUVRAIT UN ORACLE (2026-11-04) — migration à appliquer APRÈS le client

**Défaut** (mesuré au canal ①, catalogue, journaux et agrégats seuls). Toute INSERT cliente dans
`public.passion_requests` échouait au **PARSE** : `42P17 infinite recursion detected in policy for relation
"passion_requests"`, 162 fois en 24 h dans postgres_logs, une seule forme de requête — celle que PostgREST bâtit
pour `deposerDemande` (`js/passions-flat.js`), recopiée dans le verdict et le banc, et attestée par un second
témoin : `pg_stat_statements` ne connaît qu'UNE forme d'INSERT PostgREST sur la table (md5 `daa27ef6…`,
785 caractères normalisés), que le banc retrouve — et HTTP 500 côté API.
Les 158 POST de la fenêtre portaient **tous le jeton anon**, HeadlessChrome, référent `127.0.0.1:8080`,
81 adresses aux États-Unis : selon toute vraisemblance les suites e2e de la CI, qui envoyaient leurs demandes de
visiteur à la production. Aucun compte dans la fenêtre — mais une demande de compte (repli de `creerPassion`
quand la RPC `creer_passion` échoue) prenait la même erreur. La table n'a que 2 lignes, du 2026-09-08.

**Cause — deux défauts empilés et deux trous, tous prouvés au banc** :
① **La récursion** (depuis le 2026-09-14). La WITH CHECK de l'INSERT comptait les demandes de l'appelant par
une sous-requête SUR `passion_requests`. Le réécrivain (`fireRIRrules`) applique à cette sous-requête la policy
SELECT de la même table, qui est déjà dans sa pile : dès que CETTE policy porte une sous-requête, il lève 42P17.
`migration_rls_initplan_2026-09-14.sql` la lui a donnée en écrivant `auth.uid()` en `(select auth.uid())` ;
avec `auth.uid()` nu (`migration_passions_plat.sql`), la même INSERT ne lève rien. Une lecture, elle, passe.
② **La contradiction, latente** (masquée par ①). `trg_passion_request_auto` — BEFORE INSERT, né **hors dépôt** —
fait créer la passion par `creer_passion`, la rattache dans `user_passions` pour `new.user_id`, puis pose
`status = 'approved'` et `resolved_passion_id`. Or la WITH CHECK juge la ligne **après** les déclencheurs BEFORE,
et exigeait `status = 'pending' AND resolved_passion_id IS NULL` : la correction naïve (policy SELECT rendue à
`auth.uid()` nu) guérit 42P17, et **aucune demande conforme ne passe** (42501). Pire, elle **rouvre un oracle** :
au nom d'un autre compte, le déclencheur écrit dans `user_passions` AVANT que la policy ne juge, et le refus
nomme « user_passions » si ce compte est en cours de suppression, « passion_requests » sinon.
③ **Le trou de la limite**, préexistant : `created_at` est écrit par le client (droit d'INSERT de TABLE, aucun
droit de colonne) ; une demande antidatée sortait de la fenêtre de 24 h, et rien ne sérialisait le compte.
④ **Le trou des doublons** (trouvé par la contre-revue de la version 1, SEC-01/02) : `normalized_label`, seule
colonne de l'index unique avec `user_id`, était écrit par le client ; et un dépôt en conflit sous
`Prefer: resolution=ignore-duplicates` (`ON CONFLICT DO NOTHING`) n'est écarté qu'APRÈS les déclencheurs
BEFORE — `creer_passion` avait tourné, la passion était rattachée, aucune ligne n'était écrite : le quota ne
comptait jamais ces passages.

**Correction** — `migrations/migration_passion_requests_recursion_2026-11-04.sql` (version 2, contre-revue intégrée) :
- une **garde** `aa_passion_requests_garde` (BEFORE INSERT ; « aa_ » pour passer AVANT
  `trg_passion_request_auto`, les déclencheurs se suivant par nom) sur `passion_requests_garde()`, SECURITY
  DEFINER, search_path vide, exécutable par aucun rôle client. Elle refuse en 42501 (le message même d'un refus
  RLS) un rôle CLIENT sans identité — un visiteur : `current_setting('role')` vaut `anon` ou `authenticated`,
  `auth.uid()` nul —, sans plus dépendre de `creer_passion` pour cela ; pour une session à identité, une demande
  au nom d'autrui, non `pending` ou déjà résolue — jugée sur les valeurs du CLIENT ; pose `id`, `created_at`,
  `updated_at` ET `normalized_label` (`passion_plier(label)`) du serveur ; puis, sous un verrou consultatif de
  TRANSACTION du compte, refuse un doublon (23505, le message de l'index unique) AVANT tout effet de
  `creer_passion`, et la 6ᵉ demande en 24 h (42501, indice « quota ») — exacte sous deux dépôts simultanés ;
- la policy d'INSERT ne garde que le compte appelant et la barrière de suppression — la forme de
  `user_passions_insert_own` — et **ne lit plus sa table**. La policy SELECT, `trg_passion_request_auto`,
  `creer_passion` et la barrière ne bougent pas d'un octet ; aucune fonction appelable n'est ajoutée ;
- **fermée sur échec** (SEC-04) : les 23 lignes du verdict sont relevées dans une table temporaire AVANT
  `commit;`. Une ligne de catalogue en échec — policies, présence et RANG de la garde, son corps (md5) et ses
  droits, les corps de production de `passion_request_auto_creer`, de la barrière et des DEUX `creer_passion`,
  la RLS — ou, dès que le décor a mesuré (ligne 1 OK), une ligne de comportement en échec, lève 55000 en
  nommant les lignes : RIEN n'est appliqué (ni le correctif, ni une trace du décor, ni la ligne de journal de
  l'outil), et la production reste fermée (42P17) plutôt qu'à moitié ouverte. Seule une PANNE du décor (ligne 1
  en ECHEC : rien n'a été mesuré) ne bloque pas.
Écartés (détail dans l'en-tête) : la policy SELECT rendue à `auth.uid()` nu (guérit ① seul, rouvre l'oracle,
et le générateur d'initplan la recasserait) ; une fonction SECURITY DEFINER de comptage dans la WITH CHECK
(guérit ①, mais jugée encore APRÈS le déclencheur : ② et l'oracle demeurent) ; le déclencheur automatique passé
en AFTER (réécrit une fonction née hors dépôt) ; des droits de colonne (ne règlent ni ①, ni ②).

**Le client change AVEC la migration** (EXP-01, P2 de la contre-revue : la migration n'était pas applicable
seule). Dès qu'une demande de compte PASSE, `trg_passion_request_auto` la résout et rattache la passion dans le
même INSERT — en CRÉANT la passion si le nom est nouveau (l'une des 3 créations du compte), ce que la RPC fait
aussi, et en la RATTACHANT, ce que la RPC ne fait pas. L'ancien client insérait sans lire la réponse, annonçait
« en vérification », ne sélectionnait rien, et son enregistrement suivant (`_supaSavePassionStateMaintenant`,
app-08 : il réécrit `profiles.passions` depuis l'état LOCAL puis retire de `user_passions` ce qui y manque)
défaisait le rattachement ; tous ses refus disaient « elle partira à la prochaine connexion », sans rejeu.
Désormais (`js/passions-flat.js`, `js/passion-selector.js`) :
- `deposerDemande` n'envoie que pour un vrai compte (`uidReel()`, comme `creerPassion`) : un visiteur garde sa
  demande sur l'appareil, et l'écran le dit ;
- `.insert({…}).select("status,resolved_passion_id")` : une réponse `approved` est traitée comme une CRÉATION
  (`passionResolue` : le référentiel en mémoire, sinon une relecture de `passions`, sinon un repli au libellé ;
  `enregistrerPassionCanonique`, puis `basculer`) — la passion est SÉLECTIONNÉE, l'état local la tient, et le
  message dit ce que le serveur a fait : « « X » ajoutée à tes passions. » ;
- chaque refus est nommé par son SQLSTATE (`motifDemande`) : 42501 + quota → « 5 demandes en 24 h »,
  42501 → refusée, 23505 → déjà demandée, 22023 → nom refusé, 53400 → plafond des créations (le mur), réseau →
  « la demande n'est pas partie » ; plus jamais de « partira à la prochaine connexion » sans rejeu ;
- l'invariant de `js/passions-flat.js` (« une demande n'est pas une passion ») dit ce qui est vrai.
**L'ordre est tenu par l'outil, pas par un commentaire** : la migration déclare
`-- PREREQUIS-CLIENT: passion_requests:reponse-lue`, littéral porté par `js/passions-flat.js`
(`REPONSE_DEMANDE_LUE`, journalisé à chaque réponse lue) ; `npm run migration:appliquer` refuse la production
tant que la page SERVIE ne le porte pas.
⚠️ **Un prérequis porté par un script INLINÉ vit dans la PAGE, pas dans `app.js`** : `scripts/build.js` inline
`passions-flat.js` dans `index.html` (hors bloc BUILD:APP) ; la règle ④ de `scripts/lib/barriere-migration.js`
ne lisait que le bundle et aurait refusé à tort — elle lit maintenant la page ET le bundle
(`tests/unit/barriere-migration.test.mjs`, deux cas). Vérifié sur le VRAI build : `node scripts/build.js`, puis
`html-minifier-terser` aux options de la CI — le littéral survit (une fois, au point d'usage), la règle ④ passe
sur la page minifiée et refuse sans le motif.

⚠️ **Une policy ne lit JAMAIS sa propre table par une sous-requête** : il suffit que la policy SELECT de cette
table porte UNE sous-requête — un simple `(select auth.uid())` — pour que le réécrivain lève 42P17, au parse,
pour tout rôle. Compter dans un déclencheur ou une fonction SECURITY DEFINER. Recherche de survivants faite au
canal ① le 2026-11-04 : aucune autre policy de `public`, `storage`, `realtime` ne lit sa table ni ne forme de
cycle par sous-requête (fonctions exclues : le réécrivain ne les développe pas). Règle durable recopiée dans
`docs/PIEGES_CONNUS.md`.
⚠️ **Une WITH CHECK juge la ligne APRÈS les déclencheurs BEFORE** : elle ne sait pas ce que le client a écrit
dès qu'un déclencheur réécrit la colonne — ce contrat se juge dans un déclencheur qui passe AVANT.
⚠️ **`ON CONFLICT DO NOTHING` n'écarte la ligne qu'APRÈS les déclencheurs BEFORE**, dont les effets ont eu
lieu : un doublon se refuse DANS le déclencheur, sur une clé que le SERVEUR calcule — une colonne d'index unique
écrite par le client n'est pas une clé.
⚠️ **Un refus doit être le même quel que soit l'état du compte visé** : un déclencheur qui écrit pour
`new.user_id` avant la policy fait parler les barrières des AUTRES tables — et un refus qui dépend d'une
fonction tierce (`auth_requise` de `creer_passion`) rouvre l'oracle le jour où elle change : la garde refuse
elle-même.

**Mesure** :
- `tests/sql/migration-passion-requests-recursion.test.sh` — **136 ✅ / 0 ❌** (≈ 25 s ; la version finale passée
  deux fois, dont une sous charge CPU, puis par `scripts/bancs-sql-restants.sh` : 40 bancs, 0 rouge). Socle =
  production, bâti et migré par un `postgres` NON superutilisateur (BYPASSRLS, membre
  d'anon / authenticated / service_role, search_path de production — EXP-03) ; témoin externe
  `pg_stat_statements` ; helpers qui lisent le code de sortie de psql (VB-07). Défaut reproduit (42P17 au
  PREPARE sous `authenticated` et `anon`), correction naïve réfutée, migration réinjectée sur la production :
  REFUSÉE par son garde-fou (lignes 2 à 14, 17, 19, 20), et sans garde-fou son tableau rougit exactement ces
  lignes. Verdict 23/23 par `psql -f`, en rejeu, en UNE requête (`psql -c`), en CRLF. Comportement sous les
  vrais rôles : quota par compte, antidate, `normalized_label` du serveur (et « Photo » déguisée en « yoga »
  reste SA demande), la ligne écrite relue comme la relit le nouveau client (`RETURNING` : « approved » et la
  passion, sans 42P17), oracle fermé (comptes ET visiteur, message compris), concurrence, connexion restée ouverte
  après son commit (VB-02), fenêtre de 24 h amorcée à −23 h 30 / −24 h 30 (VB-01), doublon sous
  ignore-duplicates refusé avant tout effet (SEC-01), et une `creer_passion` qui DÉRIVERAIT après application :
  le visiteur reste refusé par la garde (VB-03). Décor sans trace ni verrou. **Fermé sur échec** : huit dérives
  du catalogue (déclencheur trié avant « aa_ », les trois corps de production, auto coupé, RLS coupée, troisième
  policy, droit de colonne) et six mutations du fichier (corps sans empreinte, droits, ordre, récursion,
  barrière, INVOKER) — chaque refus nomme ses lignes, la base reste celle d'avant (et fermée). Retour arrière à
  l'octet (défaut revenu, puis 23/23). **Quinze mutations de comportement**, empreinte recalculée comme le ferait
  un développeur : le garde-fou refuse chacune en nommant exactement ses lignes (limite, heure, pli, doublon,
  propriétaire, statut, visiteur, comptage global, fenêtre 25 h et 1 h, verrou de session, décor gardé) ; sans
  lui, le banc voit la garde mutée à l'œuvre (la passion rangée qui ressort, l'oracle du visiteur qui rouvre,
  55P03 sur la connexion ouverte) ; le décor cassé ou hors rôle client le DIT sans bloquer ; seul le verrou
  retiré échappe au verdict — une session seule ne voit pas une course —, et la concurrence l'attrape.
- e2e (`tests/e2e/creation-passion.spec.js`) : ⑲ un visiteur n'envoie rien et le message le dit ; ⑳ une demande
  approuvée est sélectionnée, canonique, annoncée « ajoutée à tes passions », la requête porte exactement
  `label, normalized_label, status, user_id` et lit `status,resolved_passion_id` ; ⑳ bis le repli au libellé ;
  ㉑–㉔ 42501 quota, 23505, 22023, réseau : chacun son message, jamais la fausse promesse ; ㉕ 53400 ouvre le
  mur. RÉINJECTÉ sur l'ancien client : les huit tombent. Les douze suites du domaine (sélecteur, référentiel,
  profil, première visite), navigateur COUPÉ du réseau : 260 ✅, 5 ❌ — et les cinq tombent À L'IDENTIQUE sur le
  client d'avant, dans le même environnement (⑭ de `creation-passion`, ⑥ d'`isolation-referentiel-passions`
  qui attend un libellé d'erreur réseau précis, trois cas de profil visité de `profil-entete-passions`) : ce
  sont des effets du réseau coupé, pas du lot. WebKit non joué (pas de binaire sur le poste).

**Ce qui reste** (hors lot, dit tel quel) :
- SEC-03 : rien ne surveille la garde APRÈS l'application (présence, rang, md5) — une vérification permanente
  du catalogue (veille ou Sentinelle, en lecture seule) est à faire ; ou, quand `trg_passion_request_auto` sera
  versionné, lui faire refuser `new.user_id is distinct from auth.uid()::text` lui-même ;
- `creer_passion` (lot à part) : sa branche de création passe en `approved` les demandes EN ATTENTE de TOUS les
  comptes du même nom, et la barrière en fait un oracle (inaccessible tant qu'aucune demande ne reste en
  attente, SEC-05) ; elle ignore la barrière de suppression par la RPC et accepte des caractères de contrôle
  (SEC-06) ; le commentaire de `passion_request_auto_creer` annonce des quotas qui n'existent pas
  (« 5 créations / 24 h, 30 au total » ; la règle est `passion_quotas`, 3 par défaut — SEC-08) ;
- la CI : avec ce lot, un visiteur n'envoie plus rien (les ~160 POST anon par jour s'arrêtent dès le
  déploiement du client) ; mais `tests/e2e/app-helper.js` ne détourne toujours pas `passion_requests` : une
  suite qui simulerait un compte (uuid factice, sans session) enverrait encore une demande, refusée en 42501 ;
- `trg_passion_request_auto` et `passion_request_auto_creer` restent hors dépôt : le verdict ferme sur leur
  empreinte, aucune migration ne les versionne ;
- le miroir GÉNÉRÉ `migrations/migration_passions_plat.sql` (et `parties/partie-07.sql`) recrée encore les
  policies du 2026-09-01 (`auth.uid()` nu, sans barrière) : rejoué EN ENTIER en production, il rendrait la
  WITH CHECK contradictoire (plus une demande ne passerait — la garde, restée, empêcherait l'oracle) et
  défairait l'initplan et la barrière de `user_passions`. Les vagues passent par un delta
  (`generer-delta-passions.js`), qui ne touche pas aux policies ; aligner le miroir est un autre lot ;
- `submitPassionRequest` (`js/app-02-state-utils.js`) est du code mort : sa porte (`openCreateCustomPassion`)
  est fermée par `passionsPersoSuspendues()`, sa requête ne part jamais (constructeur sans `.then` ni `await` :
  supabase-js n'envoie qu'au `then`), et elle viserait des colonnes absentes (`name`, `emoji`, `reason`,
  `link`, `is_creator`) avec un `id` qui n'est pas un uuid. À retirer dans un lot à part ;
- PostgreSQL 17.6 (la production) n'est éprouvé par aucun banc : seuls les binaires 16 sont installés.

**Livré en DEUX PR**, parce que la gouvernance l'impose : une PR qui touche `migrations/` n'a ni preview ni
production sans une contre-revue de PASSIO74 ancrée sur son SHA (job « Gouvernance critique »). Le CLIENT,
la règle ④ de la barrière et la documentation partent d'abord, hors périmètre critique. Avant la migration,
une demande de compte reçoit encore 42P17 (HTTP 500), et le nouveau client le dit (« Le serveur n'a pas pu
traiter la demande : rien n'a été ajouté »). Ensuite la migration, son banc et le verrou unitaire qui
relie son `PREREQUIS-CLIENT` au littéral du client, avec la contre-revue.

**Appliquer** — DANS CET ORDRE (canal ③, poste de Benjamin, APRÈS la contre-revue et son attestation dans
`.passio/migrations/attestations.json`) :
1. le client de ce lot fusionné et DÉPLOYÉ (job « Déploiement production » vert) — sinon l'outil refuse
   (`prerequis_client_absent`) ;
2. `npm run migration:appliquer -- migrations/migration_passion_requests_recursion_2026-11-04.sql --projet njkiyoklssvefstljemx`
   — verdict attendu : 23 lignes, 23 OK. Un refus 55000 = RIEN n'est appliqué : lire les lignes nommées, ne pas
   insister. Une ligne 1 en ECHEC = passée SANS mesure : mesurer au canal ① avant toute autre chose ;
3. puis mesurer au canal ①, jamais le tableau : WITH CHECK de `passion_requests_insert_own` (`pg_get_expr`),
   déclencheurs de la table (`aa_passion_requests_garde` en tête) ; dans postgres_logs, **0 nouvelle 42P17** ;
   dans edge_logs, un POST `/rest/v1/passion_requests` sous le jeton anon rend **401** (plus 500) ; pour les
   comptes, lire le SQLSTATE dans postgres_logs (42501 garde ou quota, 23505 doublon, 22023 nom refusé, 53400
   plafond des créations) plutôt que le seul code HTTP.
Retour arrière : le bloc `--|` de l'en-tête — il rend aussi le défaut.

**Appliquée le 2026-11-05 à 07:23:32 UTC** depuis le poste de Benjamin, et mesurée au canal ①.
- Préalables : contre-revue n°5780548656 sur `ab61c057` (auto-revue de mainteneur unique, ASTRA-61 bis), postée par une autre session sur l'ordre de Benjamin ; attestation inscrite ; prérequis client trouvé sur le site servi (`app.js?v=d5761604e4`) ; verdict **23/23 OK** ; journal écrit dans la transaction.
- Mesuré au canal ① à 07:24 UTC :
  - déclencheurs `aa_passion_requests_garde`, `trg_passion_request_auto`, `zz_barriere_suppression`, tous actifs, la garde EN TÊTE ;
  - WITH CHECK `user_id = (select auth.uid())::text AND NOT suppression_de_mon_compte()`, policy SELECT inchangée (`100a0f66…`), deux policies, RLS active ;
  - garde `SECURITY DEFINER`, `search_path` vide, corps `6a382282…` (celui du fichier), non exécutable par `anon` ni `authenticated` ;
  - journal `cb1e697bf51d` ; aucune trace du décor (0 demande, 0 rattachement, 0 passion, 0 marqueur synthétiques).
- `postgres_logs` : aucune erreur depuis l'application. La dernière 42P17 date du 2026-11-04 vers 20:00 UTC : les envois de visiteur ont cessé avec #722 (21:38 UTC), AVANT l'application. Ce chiffre ne départage donc plus rien ; ce sont les mesures de catalogue ci-dessus qui font foi.

**Revue indépendante de la version 2** (trois agents Claude Code en lecture seule, 2026-11-05 : intégration des constats, red team, applicabilité en production) : aucun P0, P1 ni P2. Les 23 lignes avaient été prédites OK sur le catalogue de production. Ce qui reste :
- P3 : une panne TARDIVE du décor (ligne 1 en ECHEC) rend non bloquantes des lignes de comportement déjà mesurées. Avec ce fichier, le risque reste théorique : la garde est épinglée par la ligne 20, qui est bloquante. Remède pour une version 3 : bloquer chaque ligne dès que SA mesure existe, et isoler chaque `set_config('role', …)` ;
- P4 :
  - `set local search_path` est à épingler : une session dont le chemin porte `auth` serait refusée à tort, en fermant ;
  - le verdict mesure l'ancienne forme de requête (`RETURNING 1`), pas `return=representation` ;
  - deux contrôles du banc sont faibles (table temporaire mal nommée ; première connexion de `fuite()` non relue) ;
  - le client nomme mal deux refus rares (23514, et 23505 sur `passions_pkey`) ;
  - le décor dépend de `user_passions_update_own` ;
  - le verrou exclusif dure quelques secondes ;
  - le prérequis client ne tient, dans la page minifiée, que par l'appel `journal(…)`.
Aucun ne justifiait de retoucher un fichier contre-revu et attesté.

---

## 🌀 LA BOUCLE DU BAS DU FIL — LE ROUGE CI « Received: 12 » ÉTAIT UN DÉFAUT DU FENÊTRAGE, RÉVÉLÉ PAR CHROMIUM 158 (2026-11-07)

**Symptôme.** `feed-window.spec.js:166` (« le premier lot puis les suivants arrivent en scrollant, sans doublon »)
rouge sur des PR sans rapport avec le fil : 3 essais sur 3 dans le shard 3/6 de #749 (run 42366429993) et de #747
(job 128376839792), « flaky » sur `main` à 2d56426 (deux échecs puis un vert), un échec encore sur la relance de
#749. Toujours le même chiffre : 12 cartes au lieu de plus de 20 — `FAST`, la peinture rapide de `renderFeed`.

**Ce qui avait changé : le navigateur, pas le code.** La CI installe Playwright SANS version
(`npm install --no-save @playwright/test`, `deploy.yml`) : Playwright 1.65.0, publié le 2026-11-05 à 18:30 UTC,
a amené Chrome for Testing 158.0.8127.18 (révision chromium 1254) ; le shard 3/6 du 05/11 à 09:35 tournait
encore sur 156.0.8078.4 (1248), sans échec. Reproduit sur le poste avec le binaire même de la CI
(`chrome-headless-shell` 158.0.8127.18, de `storage.googleapis.com/chrome-for-testing-public`, lancé par
`PASSIO_CHROMIUM=…`) : **4 échecs sur 8**. Même test, même Playwright 1.65.0, même machine, Chromium 153
(révision 1243 de l'image) : **8 sur 8 verts**. Les essais d'un même job tombaient ensemble parce que la cause
était le navigateur du job, pas un aléa de charge.

**Le mécanisme, instrumenté** (`renderFeed`, `feedWindowPaintIncremental`, la sentinelle, `requestIdleCallback`).
60 publications, fenêtre de 20 : 20 → 40 → 60, en incrémental. Au 3ᵉ défilement la liste est épuisée, mais
`feedWindowTailHtml` posait la sentinelle QUOI QU'IL ARRIVE : `loadMoreFeedPosts` passait la limite à 80,
`feedWindowPaintIncremental` refusait (`n=60 >= visible=60` — rien à ajouter), et le rendu complet repartait
(12 cartes, `_fwSigs` à null, complément différé 12 ms plus tard).
- Chromium 153 : la liste ramenée à 12 cartes ramène le défilement à 3 917 px au lieu de 22 097 — **le lecteur
  arrivé en bas du fil était renvoyé vers la 11ᵉ carte** — et la nouvelle sentinelle est loin : un lot fantôme
  par arrivée en bas, puis plus rien. Défaut réel, jamais signalé (le drapeau est coupé par défaut).
- Chromium 158 : une fois la liste regonflée par le complément, l'ancrage de défilement remet la page à
  22 097 px ; la nouvelle sentinelle est aussitôt dans la marge, un autre lot part — **limite 80 → 400 en une
  demi-seconde, une reconstruction complète toutes les deux trames**, et un `feed_window_batch` de télémétrie
  à chaque tour. Le test lisait la liste au hasard du cycle : 12 cartes, ou 60. Preuve que c'est l'ancrage :
  avec `overflow-anchor: none`, Chromium 158 reste à 3 912 px et le test passe 3 sur 3.

**La même boucle, côté réseau — la plus coûteuse.** Quand le serveur « a peut-être encore »
(`_feedServerMayHaveMore`, posé sur la taille BRUTE de la page) mais que ses pages ne contiennent rien que le fil
affiche (un compte aux passions étroites), chaque page sans carte repeignait tout et, sous Chromium 158, la
sentinelle repartait aussitôt : **45 pages serveur en 1,5 s sans un geste** — le fil parcourait la table `posts`,
quatre requêtes par page.

**Correctif** (app-02, drapeau `feed_window_v1` seulement ; le rendu historique est inchangé, sauf ⑤) :
1. `feedWindowTailHtml` ne pose la sentinelle que si `hasMore`, comme le bouton « Charger plus » dont elle est le
   jumeau automatique. Rien à charger, rien à guetter.
2. **Frein** `_feedWindowFrein` : un lot qui n'a pas changé le nombre de cartes peintes (`_feedWindowVisibles`,
   tenu par `renderFeed` via `_feedWindowNoterVisibles`) empêche le suivant de partir avant que la sentinelle soit
   sortie de la marge (un vrai défilement) ou que ce nombre ait changé (temps réel, autre chargement). Levé aussi
   par `feedWindowTeardown` ; lisible dans `feedWindowStats().frein`.
3. ⚠️ **Seule une sentinelle ENCORE dans la page lève le frein** (`el.isConnected`). Un repeint complet détache
   l'ancienne, et l'observateur rend pour elle une dernière entrée « hors marge » qui n'est le geste de personne :
   sans cette garde, le frein tombait juste avant que la nouvelle sentinelle, ramenée en bas par l'ancrage, ne
   relance la boucle — **35 lots en 1,5 s, frein en place**. Un test vert sous Chromium 153 ne l'aurait jamais vu.
4. ⚠️ **Le frein part de la position ACTUELLE de la sentinelle** : il la fait réobserver en se posant. Relevé par
   `audit-passio` et mesuré sous les deux moteurs : un rendu pendant l'attente du serveur (temps réel,
   `completerFilAvecLeReel`) peint déjà la limite que le lot vient de relever ; le repeint du lot n'est plus qu'un
   no-op, sans sentinelle neuve, et un lecteur remonté PENDANT la lecture avait déjà « quitté la marge » avant que
   le frein n'existe — en redescendant, plus rien ne partait (1 lot au lieu de 2).
5. **Un rendu vide périme le complément différé** (`_feedRenderToken` incrémenté dans la branche « aucune
   publication »). Défaut ANTÉRIEUR, drapeau coupé compris, relevé par la même revue : le complément d'un rendu
   complet de plus de 12 cartes s'ajoutait 300 ms plus tard sous l'état vide ou le repli — 8 cartes périmées, un
   second `#feedLoadMoreBtn` et, fil fenêtré, une sentinelle de plus qui relançait un lot.
6. Un lot qui lève n'est plus avalé en silence (`diagLog("feedWindow.lot", …)`) : il pose maintenant le frein.

**Ce qui reste, connu — préalable à la levée du drapeau.** Un lot serveur qui n'apporte aucune carte visible
repeint encore le fil en entier, une fois (`renderLimit` est dans `_domSig`, et il n'y a rien à ajouter en queue) :
sous Chromium ≤ 157 (mesuré : 2 992 px du bas après le lot, puis 3 917 px de défilement sur 60 cartes) — et
probablement sous WebKit, la cible de PERF-IOS (non mesuré : aucun WebKit sur le poste) — le lecteur est ENCORE
renvoyé vers la 11ᵉ carte, et ce saut lève le frein. Le frein en borne le coût à un lot par geste. Supprimer ce
repeint demande de séparer, dans la signature, ce qui change les cartes de ce qui ne change que la queue — sans
perdre le rafraîchissement des temps relatifs (tranche de 5 min), du pont IRL ni de la liste de blocage, qui passent
tous par ce repeint ; et sans laisser le bouton « Charger plus » figé sur « Chargement… » (drapeau coupé, c'est le
repeint qui le rétablit). Fil court (moins haut que l'écran plus la marge de 1 400 px) : la sentinelle ne sort
jamais de la marge, donc après un lot stérile plus rien ne part tout seul — le bouton, visible, prend le relais ;
avant, ce cas bouclait sous les deux moteurs.
**La CI change de navigateur sans commit** : devant un rouge soudain sur des PR sans rapport, comparer d'abord la
ligne « Downloading Chrome for Testing … » d'un job vert et d'un job rouge.

**Verrous** (`feed-window.spec.js`) : ② est inchangé, assertions comprises, et devient déterministe ; « en fin de
liste, la sentinelle se tait : ni lot fantôme, ni repeint, ni saut » (rouge sur l'ancien code sous les DEUX
moteurs) ; « un lot qui n'ajoute aucune carte ne se relance pas tout seul », à 8 cartes (queue posée dans la
peinture rapide : la liste ne rétrécit pas, le cas éprouve le frein sous TOUS les moteurs) et à 20 cartes (complément
différé : seul Chromium ≥ 158 l'éprouve, le saut levant le frein ailleurs) ; « un geste fait pendant un lot lent
n'est pas perdu » ; « un rendu vide annule le complément différé du rendu précédent ». Les suites qui tiennent sur
`_feedServerMayHaveMore = true` attendent la fin de la chaîne de démarrage et coupent le filet de rafraîchissement,
comme les suites `capacite-*` : sans quoi un `supaLoadPosts` tardif le remettrait à false sous elles.
Réinjections une à une, sous les deux moteurs : sentinelle toujours posée → « fin de liste » rouge ; frein désactivé
→ 92 et 91 lots (8 cartes), 45 sous 158 (20 cartes) ; garde `isConnected` retirée → 92 et 47 lots (8 cartes) ;
réobservation retirée → « geste pendant un lot lent » rouge ; jeton du rendu vide retiré → 8 cartes périmées.

---

## 📡 UNE PANNE N'EST PAS UNE COMMUNAUTÉ VIDE — le séparateur du fil dit l'échec de lecture (2026-11-09)

**Reproduit** en coupant `*.supabase.co` : `navigator.onLine` reste vrai (`#offlineBanner` caché, aucun
`#serveurBanner`), `supaLoadPosts` rend `[]` — exactement comme une table vide — et le séparateur
« Exemples PASSIO » (fiche 🧱) passait en `data-genre="seul"` : « Pas encore de publication de ta
communauté par ici » + « Publier la première ». Un mensonge sur la communauté, surtout pour un compte
neuf ou un visiteur (un compte qui revient a souvent une page réelle en mémoire, `supabasePosts` étant
gardé dans le blob local).
**Correctif.** ① La lecture de TÊTE de `supaLoadPosts` (app-08 : `offset 0`, sans auteur ni curseur)
rend son verdict à `noterLectureTeteFil` (app-02) : `estEchecReseau(error)` sur une erreur du SDK (une
erreur SERVEUR — 401, 42501 — prouve que le réseau répond), `true` sur une exception RÉSEAU du `catch`
final (une autre exception ne dit rien du réseau : verdict inchangé), `false` dès que la tête est
servie (`servir`). Même garde de fraîcheur que D-06 : une lecture dépassée par une tête plus récente ne
parle pas. ② `filCommunauteInjoignable()` : panne ET rien de réel en mémoire (`supabasePosts`,
`_feedExtraPosts`) — une page déjà lue, même ancienne, dit vrai sur la communauté. ③ Troisième genre
`panne` : « Impossible de charger les publications de ta communauté pour l'instant. » + **Réessayer**
(`reessayerFilCommunaute`, UNE lecture au geste, fusion du tirer-pour-rafraîchir, `_feedDomSig = null`
puis `renderFeed`). ⚠️ **Le démarrage ne repeint pas le fil sur une page vide** (`if (initPosts.length
> 0 || …)`) : un changement de verdict repose donc lui-même le séparateur DÉJÀ peint
(`_majSeparateurExemples`, repère relu dans le DOM, cartes intactes). Inutile d'invalider
`_feedDomSig` : tous les chemins de `renderFeed`, no-op compris, reposent le séparateur selon le même
verdict. ⚠️ **Aucun minuteur de plus** : le filet du fil et le retour en ligne relisent déjà la tête,
et leur succès efface la panne. supabase-js réessaie trois fois une lecture coupée : la panne s'affiche
~6 s après le démarrage, pas avant.
⚠️ **Une passerelle en 5xx ou un 429 n'est PAS une réponse** (relecture adverse du 09/11) : supabase-js
rend le statut HORS de l'objet `error`, et un corps HTML n'a pas de `code` — `estEchecReseau` seul y
voyait « le serveur a répondu » et, après « Réessayer », réannonçait une communauté vide. Le verdict de
tête lit donc aussi `status` (`estEchecReseau(error) || status >= 500 || status === 429`). Ce verdict ne
sert QU'À l'affichage : `estEchecReseau` reste seul juge du rejeu. Un refus 401/403/42501 reste « seul ».
Verrou ② ter (503 HTML → la panne reste, toast « Toujours impossible… »), rouge en réinjection.
**Hors lot, connu** : l'état VIDE du fil (aucun exemple ni réel pour la sélection : « Sois le premier à
publier ») ne distingue toujours pas la panne ; seul le séparateur le fait.
Verrou : `tests/e2e/fil-panne-reseau.spec.js` (4) — démarrage avec Supabase coupé, puis réseau rendu ;
le banc pose le projet vide du CONTEXTE avant la coupure, pour que « Réessayer » n'atteigne jamais la
production. **Éprouvé par RÉINJECTION de sept mutations**, chacune rouge : verdict d'erreur retiré (4
rouges), genre `panne` jamais choisi (4), toute erreur prise pour une panne (②), mémoire ignorée (③),
« Réessayer » sans lecture (①②②bis), changement de verdict sans repeint du séparateur (4), succès sans
verdict (② bis).

## 💬 APERÇUS DU FIL : LES RÉPONSES, LES « J'AIME » ET LE PSEUDO D'UN COMMENTAIRE (2026-11-13)

Retour de Benjamin, deux captures de la même publication : sur la carte du fil, le commentaire s'affichait sous le pseudo « ? », sans réponse, bulle à « 1 » ; sur la page de la publication, « ROMAIN cavagnoud », quatre réponses, sept « j'aime ». Il fallait ouvrir la publication pour voir qu'on avait répondu.

- **Cause ①** : `fil_compteurs` rend le TEXTE des deux aperçus, pas leurs interactions ; seule l'ouverture de la discussion les lisait (`hydrateCommentInteractions`). `supaLoadPosts` (app-08) lit maintenant `comment_interactions` pour les aperçus PEINTS (`FIL_APERCUS_PEINTS` = 2 par publication, 40 identifiants au plus par page), en parallèle des profils. La carte montre « ▼ N réponses », le vrai compte de « j'aime », et la bulle compte les réponses comme la page.
- **Cause ②** : la carte lisait le pseudo dans le seul cache local (`userById`), alors que le commentaire porte `authorName`. `renderPostHTML` (app-02) le préfère, comme `_renderCommentsList`.
- **Piège** : l'objet commentaire est REFAIT à chaque tour du filet. Une lecture en échec, ou sans ligne pour un aperçu, reporte les interactions de la copie précédente (même règle que l'hydratation, qui ne touche pas un commentaire sans ligne) — sinon une réponse encore en file disparaissait de la carte toutes les 60 s.
- **Coût** : une lecture de plus par page de fil. Les suites qui comptent les lectures le disent (`capacite-fil-compteurs`, `retrait-interactions-direct` ②, qui ne compte plus que les lectures d'identifiants).
- **Même jour, suite** (« fais comme Facebook et Instagram ») : « ▼ N réponses » déplie les réponses SOUS le commentaire, dans la carte, sans ouvrir la discussion (`_apercuReponsesHtml`, app-04). Le rendu d’une ligne est UNE fonction partagée avec la discussion (`_reponseLigneHtml`). Une réponse écrite depuis la carte y apparaît aussitôt : `_refreshCommentThreadUINow` repeint en place le lien et le bloc de chaque copie de l’aperçu (`_rafraichirApercusCarte`). La carte liste `_reponsesComptees` — les réactions emoji y comptent depuis toujours (verrou `reactions-commentaire-bloque`), elles s’y montrent donc aussi en ligne, comme dans le panneau des bobines.
- Verrou : `capacite-fil-compteurs.spec.js` « carte du fil : « ▼ N réponses » déplie les réponses sur place… ».
- Verrou : `capacite-fil-compteurs.spec.js` « aperçus du fil : les réponses et les « j'aime »… ».

---

## 🧷 « MA PASSION ET MON POST ONT DISPARU À LA RÉOUVERTURE » — L'APPAREIL PERDAIT CE QUE LA BASE GARDAIT (2026-11-14)

**Signalement (Benjamin, compte « ben test ordi », ordinateur)** : publication « soirée trkl a la
maisons » en Course à pied, l'app quittée puis rouverte → la bulle Course à pied et le post ont
disparu du profil (l'autre compte, sur téléphone, voyait toujours le post dans son fil).

**Mesuré en base (canal ①)** : le post `x5d0niqt4mwgrbnqu` (`passion_id = running`, 18:46 UTC)
est INTACT dans `posts`. `user_state` (réécrit à 19:08, à la réouverture) porte `userPosts: []`
et le profil `running` en `archived: true, archivedAt = 2026-09-01` ; `profiles.passions` idem.
Rien n'avait été supprimé : l'appareil avait perdu sa copie, puis l'avait republiée.

**Trois causes cumulées** :
1. `_applyUserState` (app-02) recopiait les clés du blob serveur une à une : `userPosts` était
   REMPLACÉ par celui d'un blob plus ancien → la publication locale disparaissait.
2. L'onglet « Publications » (`renderProfileContent`, app-06) ne lisait QUE `state.userPosts` —
   jamais la table `posts`, qui est pourtant la vérité.
3. La fusion des passions (`supaLoadUserState`) ne réinjectait l'état « archivée » local que si le
   serveur n'en avait aucun : le serveur gagnait TOUJOURS, faute de date. La réactivation de
   Course à pied (choisie au Studio → `ajouterPassionAuCompte` → `restaurerPassion`), dont l'envoi
   n'avait pas abouti, était re-archivée par le blob du 1er septembre.

**Correctif** :
- `_applyUserState` UNIT `userPosts` : garde les publications locales absentes du blob, et
  SEULEMENT celles dont `authorId === MY_UID` (uuid de compte) — jamais l'état d'un autre compte.
- `mesPublicationsConnues()` (app-06) = `userPosts` ∪ `window._mesPublicationsServeur` ∪ mes posts
  de `supabasePosts`, dédoublonnés, pierres tombales exclues ; c'est ce que lit le profil.
- `rapatrierMesPublications()` relit mes 60 dernières publications (`supaLoadPosts(0, MY_UID)`)
  au démarrage, compte réel seulement (étape 1bis du boot, app-08).
- `restaurerPassion` DATE le geste (`restoredAt`). La fusion donne raison au geste daté le plus
  récent : restauration locale > archivage serveur plus ancien ; archivage local > restauration
  serveur DATÉE plus ancienne. Un archivage sans date (`archivedAt: 0`) ne gagne jamais.
- `reactiverPassionsPubliees()` : une passion archivée dans laquelle j'ai publié APRÈS son
  archivage revient (le Studio refuse de publier dans une passion archivée — elle était donc
  vivante). Un archivage postérieur à ma dernière publication reste respecté. Appelée après la
  fusion serveur et après le rapatriement : c'est elle qui répare le compte de Benjamin à la
  prochaine ouverture, sans écriture manuelle en base.

**Règle** : la table `posts` est la vérité de MES publications ; une copie locale ne décide
jamais de ce qui disparaît. Aucun contenu ni aucune passion ne sort de l'écran sans un geste de
l'utilisateur (supprimer, archiver).

Verrou : `tests/e2e/publications-passions-persistantes.spec.js` (4) — ①③④ rouges sans le
correctif (réinjection faite).

## 📍 UNE ACTIVITÉ PARTAGÉE SE MET EN AVANT : PHOTO + BLOC DATE CORAIL, PAREIL AU FIL ET AU PROFIL (2026-11-14)

Demande de Benjamin, captures à l'appui : dans le fil, une activité partagée n'était que trois lignes de texte et un lien ; sur le profil, la sous-carte historique sortait en violet (« ce n'est pas bon »).
- UNE fabrique, `carteActiviteFilHTML(p)` (app-02) : photo de l'activité (si elle en a une), titre, puis le rectangle de la fiche — tuile corail jour/mois, « Samedi 14 novembre · 18:00 », ville. Le fil et le profil la peignent tous deux.
- La règle CSS d'UI-3B qui MASQUAIT `.post-vlog-card` sur une carte décorée est retirée : la sous-carte est la mise en avant. Elle n'a plus de bouton « Voir » ; le lien « Voir l'activité » du bas reste la porte nommée, la carte entière ouvre aussi la fiche.
- Le texte stocké (« 📍 A partagé une activité » + titre + passion · ville · date) n'est pas modifié ; seule sa première ligne est peinte (`texteActivitePartagee`), la carte porte le reste.
- La photo vient de l'activité chargée (`coverUrl`), sinon de `sharedReelData.coverUrl`, écrit désormais au partage (URL http seulement, jamais de base64). Une carte ancienne dont l'activité n'est pas chargée s'affiche sans photo.
- Les styles `.post-activite*` ne sont ancrés à AUCUN drapeau : la carte est la même sous kill switch.
Verrou : `tests/e2e/ui-v3b-activite.spec.js` (« un seul CTA »).

## 🎯 « CRÉER UNE ACTIVITÉ » NE PROPOSE QUE LES PASSIONS DU PROFIL (2026-11-15)

Demande de Benjamin (capture du sélecteur, 12 passions dont 7 marquées « ✦ ») : « quand je crée une activité il faut afficher seulement les passions sélectionnées dans le profil ». 🔁 Revirement sur le 2026-09-12, où le catalogue publiable suivait les passions du compte.
- `_irlPassionsOrganisables` (app-07) rend les passions VIVANTES du compte qui peuvent aboutir, et elles seules. Le catalogue publiable n'est plus qu'un REPLI (`liste.repli = true`, `data-repli="1"` sur `#evPassion`) quand aucune n'est résolue : compte sans passion, référentiel pas encore arrivé, hors ligne — un `<select>` vide rendrait la création impossible. Le repeint du référentiel SORT du repli dès que les passions du compte sont résolues, même si l'option retenue par défaut n'en était pas.
- Le « ✦ » a disparu du `<select>` : tout ce qui est listé est à soi.
- Édition : la passion d'origine reste réinjectée ; « (non publiable) » n'est plus écrit que si elle l'est vraiment (une passion retirée du profil depuis reste publiable).
- Préremplissages (pont Fil → IRL, « Proposer un IRL » d'une conversation) : la passion visée n'est posée que si elle est au profil ; `ui-v6c` construit le titre suggéré sur la passion RETENUE par le formulaire, jamais sur celle visée.
Verrous : `tests/e2e/passions-organiser-et-groupe.spec.js` (③, ⑤, ⑤ bis, ⑤ ter), `tests/e2e/ui-v6c-proposer-irl.spec.js`.

## Carte d'activité après relecture — restauration du snapshot (2026-11-19)

Benjamin constate la disparition de la photo et du rectangle corail. La PR #969
avait conditionné l'écriture ET la relecture de `shared_data` à une publication
source (`sharedReel` / `shared_from_post_id`). Or une carte d'activité possède
un snapshot `kind: "event"`, sans publication source. Les cartes anciennes
revenaient donc comme du texte et les nouvelles perdaient leur snapshot à l'envoi.

Correction ciblée dans app-08 : conserver les snapshots d'activité à l'envoi,
les relire sans exiger de post source (objet non nul, kind event, identifiant
texte non vide). Les métadonnées `passio_media` seules ne deviennent jamais une
republication ; les republications ordinaires gardent leur lien source.
Le rendu commun fil/profil et les contrôles de médias privés restent en place.

Critères : photo chargée, titre, description et bloc corail après lecture réseau,
y compris sans activité en cache ; le vrai envoi suivi de la relecture conserve
le snapshot intact. `feed-activite-relue.spec.js` couvre les formes texte/objet,
le profil, les données invalides et une republication ordinaire. Les trois cas
lecture/envoi échouent sur le code précédent puis passent avec le correctif.

Risque normal ; implémentation Codex, contre-revue indépendante Codex sans défaut
bloquant. Aucune migration ni modification d'autorisation. Centre de pilotage /
Sentinelle : les signaux `publish_post` et `saved` existants sont conservés ; pas
de nouvelle collecte. Prévention par tests et CI, retour arrière par revert de
la PR. Limite : une publication écrite pendant la régression sans `shared_data`
ne peut pas retrouver un snapshot que le serveur n'a jamais reçu ; aucune
reconstruction approximative ni réécriture de données de production.

## 🧭 LES PASSIONS D'UN MEMBRE NE SE LISENT PLUS QUE PAR LUI, ET PLUS DU TOUT SANS COMPTE (D10-03 — 2026-11-22)

`user_passions` (une ligne par passion et par membre, le miroir normalisé du 2026-09-01) était lisible EN ENTIER par tous, visiteurs compris : une seule règle de lecture, `true`. C'est la table qui grandit avec l'audience, et la lecture imbriquée la plus coûteuse qui restait ouverte sans compte après la fermeture des liens du référentiel (2026-11-20).

- **Personne ne la lisait.** Le client n'y fait qu'un `upsert … on conflict` et un `delete` filtrés sur son propre compte (`supaMiroirUserPassions`, app-08). Les six fonctions qui la lisent pour un autre compte sont SECURITY DEFINER, sans droit pour `anon`. Aucune policy ni aucune vue ne la nomme, et elle n'est pas publiée en temps réel. `pg_stat_statements` (cumul depuis le 13/05) compte 6 appels de `anon`, tous des sondes d'audit.
- `migration_securite_p1_passions_membres_2026-11-22.sql` :
  - ① `anon` perd tout droit sur la table : une imbrication sans compte qui la traverse est refusée en entier (42501) ;
  - ② la lecture devient `user_passions_select_own` : un compte connecté ne lit que SES lignes, ce qui suffit à l'`upsert` et au `delete` du client.
- La garde s'arrête si une policy d'une autre table, une vue ou une fonction SECURITY INVOKER lit la table : sous l'identité de l'appelant, elle se mettrait à rendre vide sans un mot.
- Banc : `tests/sql/migration-securite-p1-passions-membres-2026-11-22.test.sh`. Il mesure le défaut, joue la migration deux fois, puis éprouve les deux écritures du client, le refus du visiteur, la fonction DEFINER et la garde.

⚠️ **UNE RÈGLE DE LECTURE `true` SE JUSTIFIE PAR UN LECTEUR.** Quand aucun écran ne lit une table, sa lecture ouverte ne sert qu'à qui veut la parcourir ou l'imbriquer. Avant d'ouvrir une table en lecture, nommer l'écran qui la lit ; et si cet écran disparaît, refermer la table avec lui.

---

## 🖼️ UNE PHOTO PAR PASSION, LA MÊME POUR TOUT LE MONDE (2026-12-02) — migration à appliquer AVANT le client

Demande de Benjamin : « associer une photo à une bulle et que tout le monde voie la même » ; « si je crée une passion, je peux personnaliser la photo, visible par tous » ; « toutes les passions enregistrées dans l'app ont une photo représentative ». Avant : la bulle montrait la photo PERSONNELLE de chacun (`prof.photoUrl`), et seules les 19 passions du socle avaient une illustration.

**Une seule autorité : `passionPhotoPartagee(id)` (app-02)** — ① `passions.photo_url` si posée en base (créateur d'une passion créée dans l'app, ou éditeur) ; ② sinon l'image du catalogue servie par PASSIO, `img/passions/<id>.webp` ; ③ `null` pour une passion créée sans photo (l'emoji). Toutes les bulles (Fil `renderProfileStrip`, rail du Profil, cartes « Passions actives », profil visité, modale « Modifier ») passent par `photoBullePassion`. La photo personnelle n'est plus lue par une bulle ; chacun garde la photo de FOND de sa carte.
⚠️ **Écriture : jamais directe.** `passions` n'a qu'une policy SELECT ; `definir_photo_passion(p_id, p_url)` (SECURITY DEFINER, `migrations/migration_passion_photo_partagee_2026-12-02.sql`) vérifie le DROIT (`created_by = auth.uid()` ou ligne dans `passion_photo_editeurs`) et la FORME de l'URL : une image du seau `content` sous `passion_photos/<l'appelant>/` (`storage_chemin_autorise` impose déjà ce dossier : l'URL prouve que l'appelant a déposé le fichier), ou `/img/passions/<slug>.webp`, ou NULL. Jamais une adresse tierce : l'image s'affiche chez tout le monde. Le client relit la même règle (`_photoPassionUrlValide`) sur son cache, que n'importe quel script peut écrire. `peutChangerPhotoPassion` ne décide QUE d'afficher le 📷.
⚠️ **Un refus serveur annule l'aperçu** (`changerPhotoPartageePassion`, app-06) : le SDK ne lève pas, `{ error }` est lu.
⚠️ **Les images ne viennent jamais de Wikimedia au moment de l'affichage** (même règle que `/demo/`, G-03) : `scripts/passions-photos/` les choisit (Wikidata P18 de l'article FR du libellé, puis Commons), vérifie la licence, les produit en WebP 192 px, et une passion sans image propre COPIE celle de sa passion plus générale (`broader`). Crédits : `data/passions-photos-credits.json`, écran « Crédits photos » des mentions légales (les licences BY l'exigent).
⚠️ **Wikimedia bride l'IP partagée du conteneur** (429 + Retry-After, ~1 image / 5 s) : l'API de recherche passion par passion est inutilisable à cette échelle ; une requête SPARQL résout 250 libellés d'un coup.
⚠️ **Ordre de livraison** : la migration AVANT le client — sans la colonne `photo_url`, `chargerPhotosPassions` reçoit un 400, le journalise et garde le catalogue (rien ne casse, mais rien ne se pose).
Coupure : `localStorage.passio_photo_passion_partagee_v1 = "0"` (ou `window.PASSIO_PHOTO_PASSION_PARTAGEE = false`) — retour à la photo personnelle. Verrou : `tests/e2e/photo-passion-partagee.spec.js` (6), `fil-bulle-photo-passion.spec.js` (2, dont la règle du 12-01 sous la coupure).

## 🏁 UNE SORTIE TERMINÉE QUITTE LE FIL ; LES SOUVENIRS VONT À L'ALBUM (2026-12-16)

Demande de Benjamin, sur capture du post de Marc (« Sortie passée » dans le fil) :
① une activité terminée n'est plus montrée que dans les profils, et seulement à qui y était ;
② une photo / vidéo publiée par « Partager mon expérience » ne vit que dans l'album de la fiche.

- **Présent** = `_etaisPresentActivite(ev)` (app-07) : organisation (co-organisateurs compris),
  pointage, ou réponse « je viens ». `activiteTermineeMasqueePourMoi(ev)` est la SEULE autorité ;
  « peut-être », liste d'attente ou aucune réponse → l'activité terminée disparaît.
- **Profils** : `_myProfileEvents` (app-06) et `_visitedEvents` (app-04) filtrent par cette autorité
  (un co-participant voit encore la sortie sur le profil de l'organisateur).
- **Fiche** : `openEventDetails` refuse d'OUVRIR une terminée à qui n'y était pas (lien, notification,
  recherche) — toast « Cette activité est terminée. ». Un re-rendu d'une fiche déjà ouverte passe.
- **Fil** : `postHorsDuFilSortie(p)` (app-02), appliqué dans `renderFeed`, la section des autres
  passions et le recalcul de mood : toute publication reliée (eventId direct ou carte partagée) à une
  sortie TERMINÉE sort ; un souvenir sort toujours — drapeau local `souvenirSortie`, ou, pour la copie
  serveur qui ne le porte pas, lien direct + publié après le début. Une sortie inconnue de l'appareil
  ne masque rien (on ne masque que sur preuve) ; `chargerSortieDuFil` repeint si la sortie lue est finie.
- **Profils** (ajout du même jour, demande de Benjamin) : `estSouvenirSortie(p)` (app-02) retire aussi
  le souvenir des publications de MON profil (liste + compteur) et du profil visité. Une annonce
  publiée avant la sortie reste au profil.
- **Studio** : un souvenir publié ramène sur la fiche (Rencontrer + `openEventDetails`), pas au fil.
- Rencontrer masquait déjà les terminées (`irlShowPast` sans porte). Verrous :
  `sortie-terminee-visibilite.spec.js`, `ui-v3b-activite.spec.js` (dernier test),
  `partage-experience-passion.spec.js`, `ui-v7-parcours.spec.js` ⑦.

## 🧪 UN TEST NE POSE JAMAIS `#feedList` À LA MAIN — LE FIL SE REPEINT ET EMPORTE LA CARTE (2026-12-24)

**Constat.** « fiche depuis le fil » (`couverture-fiche-activite.spec.js`) rougissait au hasard : trois
passages de CI sur huit le 23/12, dont un sur ses trois essais — la fusion de #1421 a attendu une relance.

**Cause, prouvée.** Le test remplaçait `state.seed.events`, puis écrivait sa carte dans
`#feedList.innerHTML`. Les publications d'exemple reliées à une activité devenaient orphelines :
`_lireSortiesFil` relisait ces activités puis forçait un repeint complet du fil, 384 ms après la pose
sur le passage instrumenté — et la carte posée à la main disparaissait. Clic retardé de 0 ou 150 ms :
vert ; de 300, 600 ou 1 500 ms : rouge à chaque fois. L'app n'est pas en cause.

**Correctif.** Les tests posent leurs DONNÉES (`state.userPosts` ou `state.supabasePosts`,
`state.seed.posts = []`), invalident `_feedDomSig`, et laissent `goTo("feed")` peindre. Le premier
provoque en plus un repeint avant de cliquer : l'ancien montage y rougit à coup sûr.

**Survivants, mesurés** (même test, attente de 2 à 6 s après la pose ; le délai dépend de la machine) : `verifierCarteRelue`
(`feed-activite-relue.spec.js`) perdait sa carte dans ses trois tests — corrigé. La republication hors
page du même fichier (elle vide `state.seed.posts`) et « Fil et détail »
(`capacite-medias-publics.spec.js`) la gardent — laissés tels quels. **Non mesurés** :
`fil-plein-ecran.spec.js` et `contenu-sans-bordure.spec.js` insèrent aussi des cartes à la main
(`insertAdjacentHTML`) ; s'ils rougissent au hasard, commencer par là.

**Règle.** Un test ne pose pas `#feedList` à la main : il pose ses données et laisse le fil peindre.

## 🔎 REVUE DE LA PR 1460 — COMMANDES DES CARTES SANS `onclick` (2026-12-25)

Contre-revue technique indépendante audit-passio, **statique et hors ligne**, par Claude Code (pas une
revue humaine). Tête lue : `66a244a30d51cafe6665e90162808015d7686f6b`, base
`55fa76d9c83c9b7d651afc31ed74f441127182e2`, diff fourni par l'issue #1461, lu contre `main`.
**Aucun test, audit ni navigateur exécuté** par ce relecteur.

**Verdict : FAVORABLE, avec réserves. Aucun changement requis avant fusion.**

**Vérifié.**
- Branchement : les 5 appelants de `_renderPostHTMLSafe` (seul chemin `fil === true`) sont suivis de `_lierCartesFil` dans la même tâche (repli d'exploration, réhydratation y compris repli sur `_fwHtml`, peinture incrémentale, peinture rapide, complément différé), avant `feedWindowSync`. `#feedLoadMoreBtn` est lié sur les 5 chemins qui le posent. Liaisons répétées : même fonction, donc dédoublonnées par le DOM.
- Hors fil : recherche (`posts.slice(0,6).map`), profils (app-04, app-06) et pages (`pages-pro.js`) gardent leurs `onclick` ; `fil === true` écarte l'index de `Array.map`.
- Propagation et arguments : chaque écouteur est posé sur la commande (`currentTarget` exact pour `ouvrirMediaFilPleinEcran`) ; `stopPropagation` est conservé (partager, profil du commentaire, et dans `deplierTextePost`, `replyToComment`, `_ouvrirPassionDepuisPost`) ; `preventDefault` sur retour `false` comme avant. Les valeurs passent par `escapeHtml` puis `getAttribute` ; `data-passion-id` existait déjà ; `cSrc` ne vaut que `me`/`seed`. Aucun nom de fonction ne vient du DOM.
- Clavier et focus : le délégué d'app-08e (`[role="button"],[data-clavier]`) déclenche `click()` sur chaque commande non native ; la promotion en `role="button"` suit la règle DEV-02 ; l'onkeydown de la carte d'activité est retiré, donc pas de double ouverture.
- Rencontrer : liste, état vide, avis d'exemples, aperçu des commentaires (`CSS.escape` ajouté) et `_patchEventCardJoin` sont liés ; `ui-v4a2-cartes.js` ne régénère aucun nœud.
- `pages-pro.js` : son `el.onclick` est enregistré après l'écouteur, et `_clicCarteFil` lui cède la main.
- Robot visiteur (`GESTE`), CSS (`cursor`, sélecteur de partage V2) et tests suivent les nouveaux sélecteurs. Sentinelle : la télémétrie compte les clics par `button,[role=button]`, rôles inchangés, libellés inchangés. Ni CSP ni activation globale touchées ; aucune collision de globals relevée.

**Limites et réserves (pas des régressions sous la CSP actuelle).**
- Conversion **partielle** : les cartes conditionnelles du fil gardent des handlers inline — carte citée (`carteCiteeHTML`), activité partagée (`carteActiviteFilHTML`), réponses dépliables (`_apercuReponsesHtml`, app-04), mentions, CTA du séparateur et du repli, bulle d'aide. Le test « attributs: 0 » ne regarde que les nœuds `data-carte-*`. Le fil n'est donc **pas prêt pour une CSP stricte** : ne pas l'annoncer ainsi.
- `mentions-publications.js` : si « Lire la suite » n'est plus le dernier enfant du corps, la branche `innerHTML` le clone sans écouteur — bouton mort dans le fil, sans repli inline.
- `_lierCartesFil` ne compte pas `[data-carte-clic]` parmi les enfants interactifs avant de promouvoir un conteneur en bouton (point ARIA mineur).

**À surveiller après fusion.** « Lire la suite » après résolution d'une mention ; ouverture de la page d'un post de page pro après réhydratation (`data-page` reste sur l'article : défaut antérieur, non vérifié, hors champ) ; perte du focus sur les bascules de commentaires d'une activité (antérieure) ; clics rageurs Sentinelle sur `.post-body` et `.event-card`.

## 🔎 REVUE FINALE DE LA PR 1486 — BOBINES SANS ATTRIBUT DE SCRIPT, CLAVIER CORRIGÉ (2026-12-26)

Contre-revue technique indépendante audit-passio, **statique et hors ligne**, par Claude Code (pas une
revue humaine), après le premier avis 1489. Tête lue : `3ec3ba85d002ea9c38cf57d896c3b0236490b74f`,
base `2703216e75e504d41ea51f0053938a810b29cec8`. Le diff vient de l'issue #1491. Je l'ai lu contre `main` = la base :
7 fichiers (app-02d, app-04, app-05, app-06, trois suites e2e). **Je n'ai exécuté aucun test, audit ni navigateur.**

**Verdict : FAVORABLE, avec réserves. Aucune anomalie bloquante.**

**Vérifié.**
- Commandes : `brancherCommandesBobines` suit chaque `innerHTML` de `#reelsList`, l'état vide compris. La liste est reconstruite à chaque ouverture et vidée par `closeReels`, donc pas de double liaison. Le bouton « ▶ Lire » n'est jamais recréé (`videoPubliqueBouton` bascule `hidden`). Les autres appelants de `boutonVideoPubliqueHTML` et `_commentairesSuiteHtml` gardent leur `onclick` (option absente). Pas de collision de nom ; les sélecteurs liés sont toujours émis par `renderReelHTML`.
- Médias : l'erreur `<video>`/`<img>` ne remonte pas, d'où l'écouteur direct. Le repli est protégé par `fallbackUsed`, `isConnected` et `src` présent (`reelVideoFallback`). Après `closeReels` (`replaceChildren`), une erreur tardive ne relance rien. `once` sur l'image vaut l'ancien `this.onerror=null`.
- URL : le secours passe par `passioMediaProteges.route(…, {type:"posts", id})` puis `safeUrlAttr`. Il est relu décodé par `dataset`. `javascript:` ou un hôte protégé non routable donnent `#` ou `""` : pas de secours, placeholder `_reelVideoError` au lieu de l'ancienne chaîne `escapeJsArg` dans `onerror`. C'est un progrès.
- Capture Suivre : l'écouteur en CAPTURE sur `#reelsList` (`stopPropagation`) empêche le clic d'atteindre `.reel-author`, désormais écouté en phase de bulle. Le nom reste cliquable (test ② adapté).
- Espace : app-06 (chargé avant app-08e) sort sur Espace dans `.reel-media-container` ou `.reel-author` ; le délégué d'app-08e active alors la zone focalisée (`el === cible`, `data-clavier`) une seule fois. Sur une option de sondage ou « Suivre », le délégué remonte à l'ancêtre `data-clavier` ≠ cible et se retire. Le bouton natif agit, et le vote est capté par `_storyStickersBrancher` (capture, `stopPropagation`), donc pas de pause parasite.
- Rôles imbriqués : les stickers de bobine (sondage, mention, activité) sont des `<button>`, donc la zone passe à `group`. L'auteur est `group` avec « Suivre », `button` sinon. Flèches, PageUp/PageDown et Échap restent servis par app-06.
- Discussion : `comments.map` est 1:1 (aucun filtre), donc l'indice du `forEach` égale celui du gabarit (`reel-replies-${idx}`, `replyToReelCommentBox`). Chaque repeint (`_refreshCommentThreadUINow` → `loadReelComments`, pagination comprise) relie le nouveau DOM. Identifiants via `escapeHtml` puis `dataset`, nom via `textContent` : aucune donnée d'autrui dans un gestionnaire.
- Confidentialité : aucune lecture ni écriture Supabase ajoutée, aucune télémétrie touchée, aucun nom de fonction lu dans le DOM. Les suites e2e coupent tout hôte non local.

**Limites et réserves.**
- Couverture **limitée au lecteur et au panneau de discussion des bobines** : le reste de l'application garde des attributs `on*`. Ne pas annoncer l'application compatible avec une CSP stricte.
- Rôle ARIA : `role` d'auteur figé à l'ouverture. Après retrait de « Suivre », il reste `group` (activable par `data-clavier`, sémantique imparfaite). Une zone `group` porte un `aria-label` de commande.
- Antérieur, hors champ : Espace sur Répondre, Partager, Plus, son ou « ▶ Lire » (hors zone et auteur) passe toujours la bobine (`preventDefault` + `nextReel`).
- Discussion vide (`comments.length === 0`) : aucun bouton de suite rendu, comme avant.
- La CSP des tests est posée par `<meta>` après le démarrage : elle ne prouve que les nœuds peints ensuite.

**À surveiller après fusion.** Repli vidéo d'une bobine à média protégé sur iPhone ; Espace et Entrée au
lecteur d'écran sur une bobine à sondage ; profil ouvert depuis l'auteur puis retour (`_bobineRetourProfil`).

## ✍️ PUBLIER DANS UNE PASSION QU'ON N'A PAS SUR SON PROFIL (2026-12-27)

Demande de Benjamin : « il faut pouvoir partager du contenu même si on n'a pas la passion dans son profil ». 🔁 Revirement sur le 2026-11-14 (« ne propose de partager que dans mes passions sélectionnées sur mon profil »). Rien à changer en base : les policies de `posts` ne regardent que l'auteur.
- Le sélecteur du Studio et de la bobine (`ouvrirChoixPassion`) montre les passions du profil d'abord (`miennes`), puis cherche dans tout le référentiel. La liste fermée `parmi` est retirée. `estPassionCanonique` reste la seule autorité de publication.
- **Choisir n'acquiert rien** : ni passion ajoutée, ni passion active changée, ni bulle au Fil. « Publier » sur la page d'une passion (`publierSurPassion`) suit la même règle, il n'ajoute plus la passion au compte.
- `renderStudio` reconstruit `#postPassion` depuis le profil : la destination hors profil est gardée par `definirPassionStudioHorsProfil` (mémoire seule, liée au compte), sinon un aller-retour d'écran changeait la passion de la publication en cours sans le dire. Rendue après publication et dès qu'une passion du profil est choisie.
- Une passion archivée se publie si elle est choisie exprès ; un `<select>` périmé reste refusé (PRO-05).
- Fil : une passion hors profil n'a pas de bulle, l'auteur n'aurait pas vu sa publication partir. Elle y entre pendant `FEED_MA_PUBLI_HEURES`, puis vit sur son profil et chez ceux qui ont la passion.
- Inchangé : « Créer une activité » ne propose que les passions du profil (2026-11-15).
Verrou : `tests/e2e/publier-hors-profil.spec.js` (7).

## 👆 APPUI LONG SUR UN MOOD = LUI SEUL, COMME UNE PASSION (2026-12-28)

Demande de Benjamin : « sur la sélection des moods, fais comme la sélection des profils passion. Quand on reste appuyé sur un mood, ça le sélectionne. Et quand on appuie dessus, ça revient comme [avant] ».
- Le geste des bulles de passion (2026-11-29, `APPUI_LONG_BULLE_MS`, app-06) couvre aussi `#feedIntentSelector`. Appui long = ce mood seul. Le retoucher, ou un second appui long, rétablit la sélection d'avant. Un appui long sur un autre mood déplace le focus et garde la même mémoire. Toucher un autre mood sort du focus. L'appui court reste une bascule.
- Mémoire à part, `state.feedIntentFocus`, sur l'appareil seulement (`_syncableState` la retire comme `feedFocus`). Une passion et un mood peuvent être en focus ensemble : défaire l'un ne défait pas l'autre.
- **Un mood déjà seul ne mémorise rien.** Le mémoriser ferait du toucher suivant un retour sans effet, qui se lirait comme une panne. Le retoucher le décoche, donc rend tout le fil.
- « Voir tout mon fil » (`setFeedIntent("for_you")`) décoche tout, il ne rétablit pas. L'ancien rail `#moodSelector` (coupure des envies) ne change pas.
- Mesure : `feed_intent_selected` et `feed_intent_reset`, comme pour un toucher (`_poserEnvies`). Aucun événement neuf.
- Piège de test : l'aide de l'appui long (`bulles_appui_long`) se pose SUR la rangée des moods et prend le geste à sa place ; la marquer vue avant de viser un mood.
Verrou : `tests/e2e/appui-long-bulle-solo.spec.js` (7 cas « Moods »).
