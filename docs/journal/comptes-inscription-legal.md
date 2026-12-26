# Journal — Comptes, inscription, connexion, textes légaux, majorité, première visite

> **Fiches déplacées TELLES QUELLES de `CLAUDE.md` le 2026-10-05.** `CLAUDE.md` est rechargé à
> chaque session et avait atteint 410 000 caractères (Claude Code alerte dès 40 000) : il ne garde
> plus que les règles qui valent partout. Ici vivent le récit, les mesures et les pièges de chaque
> lot — **à lire AVANT de toucher au domaine.** Un commentaire du code qui cite « CLAUDE.md § … »
> désigne une fiche de ce dossier : `grep -rn "<début du titre>" docs/journal/`.
> **Nouvelle fiche** : à la FIN du fichier de son domaine, titre `## <emoji> <TITRE> (AAAA-MM-JJ)`.
> Si elle porte une règle qui vaut pour TOUTE modification, une seule ligne de plus dans la section
> « Journal par domaine » de `CLAUDE.md` — jamais la fiche elle-même.

## Sommaire

- 🏢 L'ÉDITEUR EST UN ENTREPRENEUR INDIVIDUEL — fin de l'anonymat des mentions légales (2026-12-24)
- 🏪 LES TEXTES LÉGAUX ONT UNE ADRESSE — pages publiques exigées par les stores (2026-12-19)
- 📲 INSTALLER MARCHE DEPUIS CHAQUE NAVIGATEUR D'IPHONE (2026-12-20)
- 🪪 VRAIS NOMS — FIN DE L'ANONYMAT (2026-12-16)
- 📲 L'INSTALLATION SE PROPOSE DE NOUVEAU DÈS LA PREMIÈRE OUVERTURE (2026-12-04)
- 📲 L'INSTALLATION SE PROPOSE À LA CRÉATION DU COMPTE, PLUS À LA PREMIÈRE OUVERTURE (2026-12-03) — remplacée le lendemain
- 📉 L'ENTONNOIR D'INSCRIPTION SURVIT À LA PURGE — chaque étape agrégée par appareil et par jour (2026-12-01)
- 🪪 LA FEUILLE « AVANT DE CONTINUER » DIT VRAI À CHAQUE COMPTE (2026-11-22)
- 🚧 CONNEXION — CHAQUE IMPASSE LAISSE UNE TRACE ET DIT VRAI (2026-11-21)
- 🧭 PARCOURS DU NOUVEL INSCRIT — cinq frictions retirées avant les premiers testeurs (2026-11-20)
- 🧪 FIXTURES À COMPTES RÉELS — reprise bornée des429 et adhésion vérifiée (2026-11-17)
- 🔞 L'ANNÉE À L'INSCRIPTION, PUIS LA PROPOSITION IRL ALLUMÉE POUR TOUS (2026-11-01)
- 🤖 CAPTCHA TURNSTILE À L'INSCRIPTION — le client d'abord, l'interrupteur ensuite (2026-09-13)
- 🔑 MOT DE PASSE : 8 CARACTÈRES, ET LES REFUS DU SERVEUR EN FRANÇAIS (2026-09-13)
- 🔑 CHOISIR SON MOT DE PASSE — ON AIDE, ON N'EXIGE PAS PLUS (2026-09-16)
- 📱 DEUX TESTEUSES iPHONE, DEUX REFUS SANS SORTIE ATTEIGNABLE (2026-09-18)
- 📧 Confirmation d'e-mail ACTIVE depuis le 2026-08-30 (SMTP Brevo)
- 🙋 NOM D'UTILISATEUR DEMANDÉ À LA CRÉATION DU COMPTE (2026-09-09)
- 🎬 LE VIEUX TOUR REVENAIT SUR TOUT COMPTE NEUF — « Confirm email » avait tué son seul garde-fou (2026-09-12)
- 💬 LES TROIS REPÈRES ATTEIGNENT AUSSI UN COMPTE NEUF (2026-09-12, l'après-midi)
- ⚖️ TEXTES LÉGAUX LISIBLES SANS CODE D'ACCÈS (2026-09-11)
- ⚖️ CGU, MENTIONS LÉGALES ET CONSENTEMENT (2026-09-08)
- 🔞 PASSIO EST RÉSERVÉ AUX MAJEURS (2026-09-09) — la règle change, pas la barrière
- 🔞 ADMISSION 18+ ET COLONNES EXPLICITES — le CLIENT (2026-09-08)
- 🔞 ADMISSION 18+ — fondation serveur APPLIQUÉE EN PRODUCTION le 2026-09-08, interrupteur **ALLUMÉ** (mesuré le 2026-09-10)
- 🚪 PREMIÈRE VISITE — « l'application est elle-même le pitch » (ACTIF PAR DÉFAUT)
- 🔥 PREMIÈRE VISITE — LES PASSIONS POPULAIRES EN DIRECT : la grille suit les publications (2026-10-06)
- 🖥️ L'ANCIENNE LANDING REVENAIT SUR UN ORDINATEUR — compte connu, ni session ni état local (2026-10-13)
- 🔞 LA PORTE D'ÂGE AVALAIT LA CRÉATION D'ACTIVITÉ — la saisie perdue, rien publié (2026-10-23)
- ➕ CRÉER UN COMPTE SE VOIT DÈS L'ARRIVÉE — carte de bienvenue et barre du haut (2026-10-23)
- 1️⃣ LA CARTE DE BIENVENUE N'A PLUS QU'UN BOUTON — celui que son message annonce (2026-11-03)
- ➖ LE BOUTON « CRÉER UN COMPTE » QUITTE LA BARRE DU HAUT (2026-11-04)
- 🔔 UXO-11 — « MISE À JOUR DISPONIBLE » AU TOUT PREMIER ÉCRAN : le worker annonçait sa première installation (2026-11-04)
- 🔗 LE NOUVEAU VENU RETROUVE UNE PORTE D'INSCRIPTION — un lien sur la carte (2026-11-04)
- ↩️ ROUVRIR UNE MODALE PENDANT LE RETOUR DE FERMETURE NE SORT PLUS DE L'APPLICATION — un seul geste d'historique à la fois (2026-11-08)
- 📱 INSCRIPTION SUR iPHONE — trois frictions au moment de créer son compte (2026-11-09)
- 🔐 UNE SESSION QUI FINIT AILLEURS NE DÉTRUIT RIEN ICI — déconnexion locale, SIGNED_OUT écouté, bandeau qui ne purge plus (2026-11-10)
- 🌍 UN COMPTE NEUF NAÎT PUBLIC — décision du 2026-11-12, les comptes existants inchangés (2026-11-12)

---
- 🍎 « CONTINUER AVEC APPLE » — application iPhone seulement (2026-12-21)

## 🤖 CAPTCHA TURNSTILE À L'INSCRIPTION — le client d'abord, l'interrupteur ensuite (2026-09-13)

SEC-06 du go/no-go : sans captcha, un script vide le quota d'e-mails (150/h Supabase, 300/j Brevo) et rend l'inscription
indisponible 24 h. Moteur `captcha*` (app-02, avant `switchAuthTab`), conteneur `#authCaptcha` (index.html, juste avant
`#authSubmitBtn`), sitekey **publique** `PASSIO_TURNSTILE_SITEKEY` (app-08, à côté du CDN). **Sitekey VIDE = inactif** : aucun
script chargé, aucun jeton envoyé, l'appel part comme avant — c'est ce qui rend le client déployable AVANT l'interrupteur.
⚠️ **ORDRE D'ALLUMAGE, et il n'est pas négociable** : ① widget Turnstile créé chez Cloudflare (hostname `passio-app.netlify.app`) ;
② sitekey posée dans app-08 ET déployée ; ③ seulement alors, Supabase → Authentication → Attack Protection → « Enable Captcha
protection » + secret (ou `PATCH /v1/projects/<ref>/config/auth` : `security_captcha_enabled`, `security_captcha_provider: turnstile`,
`security_captcha_secret`). **Allumer avant ② casse 100 % des inscriptions** (`captcha_failed` sur signup, `/token` mot de passe,
`/recover`, `/resend`). ⚠️ **Un jeton ne sert qu'une fois** : `captchaReinitialiser()` après CHAQUE appel, réussi ou non. `captchaJeton()`
attend jusqu'à 20 s (mode Managed : une case à cocher parfois) et rend `""` sinon — le serveur refuse, `traduireRefusCaptcha` le dit.
⚠️ **LE BANC DE COMPTES RÉELS N'ENTRE PLUS PAR LE MOT DE PASSE** : `creerCompteE2E` (compte-e2e.js) demande un
`generate_link` (magiclink, service_role) et la page fait `verifyOtp({ token_hash })` — `/verify` n'est PAS gardé par le captcha,
`/token?grant_type=password` l'est. Prouvé contre la prod le 2026-09-13 (compte jetable, purgé). Repli sur le mot de passe si l'API
ne rend pas de jeton. ⚠️ **La CSP admet UN hôte tiers, et un seul** : `https://challenges.cloudflare.com` en `script-src` ET en
`frame-src` (netlify.toml ET `_headers`) — c'est un service, pas une copie flottante d'une bibliothèque (le verrou d'ouverture-publique
a été réécrit pour le dire). Verrous : `tests/e2e/captcha-turnstile.spec.js` (9, dont ①/③/④/⑥ éprouvés par RÉINJECTION — jeton
jamais joint → 2 rouges), faux `window.turnstile` posé AVANT l'app (donc rien ne part vers Cloudflare, et ① le mesure).

## 🔑 MOT DE PASSE : 8 CARACTÈRES, ET LES REFUS DU SERVEUR EN FRANÇAIS (2026-09-13)

Le minimum serveur (Supabase → Authentication → Sign In / Providers → **Email** → « Minimum password length ») passe de 6 à **8**,
avec « Password requirements » = lettres et chiffres. **`MOT_DE_PASSE_MIN` (app-02) est la SEULE source du nombre côté client** —
inscription (`onbDoAuth`), changement depuis les Paramètres (`#cpNew`), récupération par lien (`#pwdRecoveryInput`) : trois portes,
un seul nombre, et le `minlength` de chaque champ le suit (verrou ①). Le serveur tranche ; le client refuse plus tôt, en français.
⚠️ **Les refus du serveur partaient en anglais** (« Password should be at least… », « Password is known to be weak and easy to
guess… » — EM-6 du go/no-go, mesuré deux fois le 2026-09-11) : `traduireRefusMotDePasse(m)` (app-02) est la SEULE table, appelée
sur les DEUX chemins (inscription ET changement), et rend le message INTACT s'il n'est pas un refus de mot de passe (verrou ⑤).
⚠️ **Ordre de bascule** : ce client d'abord (il refuse à 8 quoi que dise le serveur), le réglage serveur ensuite — l'inverse
aurait affiché l'erreur anglaise à tout inscrit entre 6 et 7 caractères.
⚠️ **LES DEUX GARDES DE CHANGEMENT SONT ALLUMÉES CÔTÉ SERVEUR (2026-09-13)** — « Require current password when updating » et
« Secure password change » — et `openChangePassword`/`doChangePassword` (app-02) en sont la contrepartie : le champ « Mot de passe
actuel » part en `current_password` (champ du SERVEUR : supabase-js transmet l'objet tel quel, quelle que soit sa version), et un
refus `reauthentication_needed` (session > 24 h) déclenche `supa.auth.reauthenticate()` → champ « Code reçu par e-mail » → renvoi
avec `nonce`, le mot de passe saisi restant dans le formulaire. **Sans ce client, une session volée suffisait à changer le mot de
passe et à verrouiller le compte hors de son propriétaire.** ⚠️ Un compte **Google seul** n'a pas de mot de passe : le serveur ne
lui demande pas l'ancien (`user.HasPassword()` faux) et le champ est MASQUÉ (`app_metadata.providers` sans « email ») — le lui
demander l'aurait bloqué devant un champ qu'il ne peut pas remplir. ⚠️ La récupération par lien est EXEMPTÉE des deux gardes
(session `recovery`, GoTrue ≥ 2.189 — prod en 2.196) : ne pas y ajouter de champ. ⚠️ `[hidden]` ne replie rien sur un `label.field`
(display:block, fiche 19) : la visibilité des deux champs se pilote et se LIT par `style.display`. Verrou :
`tests/e2e/changement-mdp-securise.spec.js` (12, dont ① et ④ éprouvés par RÉINJECTION — `current_password` retiré → 2 rouges).
`LICENSE` (racine) dit « Tous droits réservés » — il ne bloque ni la lecture ni le fork d'un dépôt PUBLIC (CGU GitHub D.5) ;
seul le passage en privé le fait. Verrou : `tests/e2e/mot-de-passe-minimum.spec.js` (7, dont ①/②/④ éprouvés par RÉINJECTION à 6).

## 🔑 CHOISIR SON MOT DE PASSE — ON AIDE, ON N'EXIGE PAS PLUS (2026-09-16)

Capture d'un essai réel : quelqu'un tape « [valeur retirée] » et lit « Ce mot de passe apparaît dans des
fuites de données connues. Choisis-en un autre, plus original. » — message posé EN HAUT du
formulaire, à quatre champs du mot de passe, donc hors de l'écran d'un téléphone quand on regarde le
champ, et qui ne dit NI ce qui est attendu, NI quoi faire ensuite. Demande de Benjamin : « ne
complique pas trop la sélection ».

⚠️ **AUCUNE RÈGLE N'A ÉTÉ AJOUTÉE, ET C'EST TOUT LE LOT.** Les trois exigences affichées
(`MOT_DE_PASSE_REGLES`, app-02) sont EXACTEMENT celles que le serveur applique déjà :
`MOT_DE_PASSE_MIN` caractères, des lettres, des chiffres. Les ÉCRIRE, ce n'est pas compliquer la
sélection — c'est cesser de la faire deviner refus après refus. **Ne jamais y ajouter majuscule,
symbole ni jauge de « force »** : le serveur ne les demande pas, et une règle affichée que rien
n'applique est une friction pure. `motDePasseVerdict`/`motDePasseAccepte` sont la SEULE autorité
côté client (même contrat que `nomCompteValide` : l'appelant ne re-teste rien).

⚠️ **LE RÉGLAGE « leaked passwords » N'EST PAS DESSERRÉ.** Il est allumé depuis le 2026-09-12 et le
reste : ce qui manquait n'était pas la permission de choisir un mot de passe fuité, c'était une
SORTIE. « Choisis-en un autre » est un ordre, pas une sortie — quelqu'un dont les trois mots de
passe habituels ont fuité n'a aucune idée du suivant, et c'est là qu'on abandonne une inscription.

⚠️ **LA CAUSE SILENCIEUSE ÉTAIT UN `autocomplete`.** `#authPassword` était figé sur
`current-password` pour les DEUX onglets : en création, le trousseau iOS et les gestionnaires du
navigateur se taisaient, donc personne ne se voyait proposer « Mot de passe fort » et chacun
inventait le sien — d'où les mots de passe déjà fuités. `switchAuthTab` bascule désormais l'attribut
avec l'onglet, et lui seul (verrou ⑥). Il pose aussi le `minlength` en création **seulement** :
en connexion il barrerait un mot de passe de 6 caractères d'avant le 2026-09-13, parfaitement valide
côté serveur — enfermer un compte dehors pour un attribut d'affichage.

⚠️ **LE REFUS SE PRONONCE LÀ OÙ L'ON TAPE**, en plus du bandeau (que `mot-de-passe-minimum.spec.js`
mesure, et qui ne bouge pas) : `#authPwdRefus`, sous le champ, avec la sortie nommée. Le
discriminant « est-ce un refus de mot de passe ? » se prend sur le message **BRUT**, AVANT les
réécritures qui suivent dans `onbDoAuth` (captcha, « déjà utilisé », quota d'e-mails) — après, la
table ne reconnaîtrait plus son propre refus. Retaper efface le refus : répondre, c'est répondre.

⚠️ **« Proposer un mot de passe » remplit les DEUX champs et les affiche EN CLAIR** — un mot de
passe proposé qu'on ne peut pas lire est un mot de passe perdu, et ne remplir que le premier ferait
tomber « les mots de passe ne correspondent pas » à la ligne suivante. `motDePasseSuggere()` rend
deux mots tirés au sort et quatre chiffres (`lavande-colibri-4917`) : prononçable, conforme par
construction, et hors de toute fuite puisqu'il vient d'être tiré. Tirage par **REJET** sur
`crypto.getRandomValues` (`_aleaEntier`) — un simple `% max` favoriserait les premiers mots de la
liste ; `Math.random()` n'est qu'un repli, jamais le chemin nominal.

⚠️ **LA GARDE « lettres + chiffres » NE VAUT QU'EN CRÉATION.** Posée en connexion, elle refuserait à
la porte un mot de passe choisi avant le réglage serveur — le compte serait inaccessible sans que
rien ne l'explique. Même raison que le `minlength`. Verrou ⑤, qui mesure les DEUX sens.

⚠️ **L'AIDE VIT HORS DU `<label>` VOISIN** : un bouton posé DANS un label voit son clic détourné
vers le champ du label (même famille que le piège des liens dans la case de consentement). Elle est
peinte par `majAideMotDePasse` et par lui seul ; l'état d'une règle ne repose JAMAIS sur la couleur
(✓ / ○), et le vert retenu est `#15803d` — `#16a34a` tombe à 3,9:1 sur fond clair, sous le seuil AA
d'un texte de 12 px. Aucune ligne de `styles.css` n'a été touchée (styles en ligne, comme le reste
du formulaire) : le bloc UI-4A5 reste le dernier.

⚠️ **UN FIXTURE DE TEST PEUT DEVENIR INVALIDE SANS ÊTRE FAUX** : `exploration-anonyme-vs-compte` ⑯
posait `"motdepasse"` (sans chiffre) pour mesurer le CÂBLAGE DE PROPRIÉTÉ de la branche `signup` —
la garde le faisait sortir avant son sujet. Le mot de passe du fixture a changé, aucune assertion
n'a bougé. Même famille que « sculpture sur glace » entrée au référentiel : un test qui tient par
une prémisse finit par le dire.

Verrou : `tests/e2e/mot-de-passe-aide.spec.js` (8), **éprouvé par RÉINJECTION de cinq mutations** —
câblage de `switchAuthTab` retiré (2 rouges), écho du refus coupé (2), garde lettres+chiffres
neutralisée (1), `autocomplete` refigé (1), confirmation non remplie (1).

## 📱 DEUX TESTEUSES iPHONE, DEUX REFUS SANS SORTIE ATTEIGNABLE (2026-09-18)

Capture d'écran à l'appui, le 17/09 au soir. ① « Moi ça bloque ici, je n'arrive pas à cliquer sur
l'encadré pour confirmer mon adresse mail » — l'écran de connexion, l'encadré rouge « Confirme ton
e-mail », et rien d'autre à l'écran. ② « Moi ça bloque quand j'appuie sur les différentes options » —
le détail d'une publication, avec sa rangée ❤️ 💬 😊 partage.

⚠️ **AUCUNE DES DEUX N'A LAISSÉ LA MOINDRE TRACE D'ERREUR.** `client_errors` ne porte **rien** d'iOS
sur cinq jours, et la télémétrie ne montre que des `POST /auth/v1/token` en 400 — le refus attendu.
C'est l'angle mort déjà écrit pour la Sentinelle : *un bouton qui n'émet rien ressemble exactement au
calme*. Ces deux défauts ne pouvaient être trouvés QUE par la mesure au navigateur, en gabarit de
téléphone, sur le geste réel.

### ⚠️ ① LA SORTIE EXISTAIT DEPUIS TROIS SEMAINES — SOUS LE PLI

Le renvoi du lien de confirmation (`#authResendLink`, 2026-08-30) est posé **après** « Se connecter »
et après « Mot de passe oublié ». Mesuré sur un iPhone 12 (390 × **664** px — la hauteur UTILE sous
Safari, pas les 844 du gabarit Playwright) : le lien occupe **647–669 px captcha ÉTEINT** — à cheval sur le pli,
17 px visibles sur 22 — et **724–746 px** avec le widget Turnstile de la production, soit **82 px sous
le pli**, entièrement hors écran. La
capture s'arrête exactement sur « Se connecter ».
⚠️ **ET LA BASE LE CONFIRME, ce n'est pas une déduction** : le compte bloqué porte un
`confirmation_sent_at` égal à son `created_at`, **jamais renouvelé**. Personne n'avait jamais atteint
cette sortie — ni elle, ni quiconque.
⚠️ **ON N'A PAS DÉPLACÉ LA SORTIE, ON EN A POSÉ UNE SECONDE** là où le refus s'écrit :
`#authResendTop` (index.html), juste sous `#authMsg`, un bouton plein de 44 px avec sa phrase
d'explication — **vraie sur les DEUX chemins qui l'affichent** (« Compte créé ! » comme « confirme ton
e-mail ») : la première rédaction disait « ton compte existe déjà » à qui venait de s'inscrire, relevé
par `audit-passio`. ⚠️ **Et la branche « e-mail déjà utilisé » de l'inscription était le dernier
cul-de-sac** : recréer son compte est le geste le plus naturel de qui n'a pas reçu son lien, et cette
branche répondait « déjà utilisé » sans proposer le renvoi — même relecture. Les TROIS branches
appellent désormais `_showResendConfirmation`. Le défilement cale **le message en haut** (`block:
"start"` sur `#authMsg`), pas le bloc au centre : centré, il renvoyait « Se connecter » 18 px sous
le pli avec le captcha — le défaut qu'on venait de corriger, déplacé d'un bouton. Le lien du bas reste **à l'octet près** — six cas de `confirmation-email.spec.js` le
visent, et un verrou qui cesse d'exercer un geste cesse de le protéger.
⚠️ **`_showResendConfirmation` (app-02) reste l'autorité UNIQUE des DEUX sorties** : elle les montre,
les cache (`switchAuthTab` l'appelle avec `""` à chaque bascule) et amène la seconde à l'écran par
`scrollIntoView`. Deux pilotages pour un même état finissent toujours par diverger sur celui qu'on
oublie. ⚠️ Et le refus **NOMME** désormais sa sortie : « Confirme ton e-mail avant de te connecter :
ouvre le lien qu'on t'a envoyé, ou fais-le renvoyer juste en dessous. » Un refus sans porte de sortie
est ce qui fait abandonner une inscription — même règle que le mot de passe fuité (2026-09-16).

### ⚠️ ② ELLE ÉTAIT ENFERMÉE DANS LA PAGE DÉTAIL — ET LA VIDÉO L'A MONTRÉ, PAS LA CAPTURE

La capture montrait le détail d'une publication ; la **vidéo** (VID-20260916-WA0005, 11 s) montre le
mécanisme : l'onglet du bas s'allume à chaque tap — Profil, Messages, Rencontrer, Découvrir — et
**l'écran ne change pas**. La page détail est rendue ENTRE la barre du haut et la barre d'onglets,
son en-tête « ← Post » est hors de vue, et la barre d'onglets reste tapable par-dessus. Deux causes,
deux correctifs, et le second vaut même sans le premier :

⚠️ **UNE PAGE `position: fixed` NE VIT JAMAIS DANS `#appMain`.** `#postDetailPage`, `#eventDetailPage`
et `#offlineBanner` étaient les **seules** surfaces plein écran du dépôt posées DANS le conteneur
défilant (`overflow-y: auto; -webkit-overflow-scrolling: touch`) — toutes les autres (`#reelsViewer`,
`#modalBackdrop`, `#conv-fullpage`, `#storyViewer`, `#mediaEditor`) sont des sœurs de `<main>`. Sur
Chromium, `fixed` se cale sur le viewport quoi qu'il arrive : **le défaut est INVISIBLE au banc**
(Chromium seul ici, et `closeCurrentOverlay` fonctionnait — c'est le geste de retour que personne
ne trouve sans bouton). Sur WebKit, la page est rendue dans le scroller, défile avec lui, et la barre
d'onglets reste au-dessus. Les trois blocs sont sortis de `<main>` (index.html), et les comptes de
balises structurelles sont **identiques** avant/après (main 1, section 6, div 417/418 — l'écart
préexistant compris). Aucun style ni script ne dépendait de l'ancien emplacement (mesuré au grep).

⚠️ **ET `goTo` FERME LES DEUX PAGES DE DÉTAIL AVANT LA BASCULE D'ÉCRAN**, comme il le fait déjà pour
« Mes passions » — la règle de la fiche 19 (« toute page plein écran doit avoir son entrée dans
`closeCurrentOverlay` ET `goTo` doit la fermer avant la bascule ») n'était appliquée qu'à moitié :
les deux pages étaient dans `closeCurrentOverlay`, aucune dans `goTo`. Un onglet du bas est une
NAVIGATION : il referme ce qui est ouvert. C'est ce qui aurait libéré la testeuse dès son premier
tap, quel que soit le moteur. L'entrée d'historique de la page devient orpheline, comme pour « Mes
passions » — coût déjà accepté par `goTo` (`_navOverlayDepth = 0`).

⚠️ **ET LA SEULE SORTIE RESTANTE FAISAIT 18 PIXELS.** DEV-01 (2026-09-14) a élargi à 44/40 px la
cloche, les croix de panneau et les actions de **COMMENTAIRE**. Il s'est arrêté là. Mesuré au
navigateur sur le détail d'une publication — l'écran même de la capture : **« ← » 18×22** (la seule
sortie VISIBLE de la page — le geste de retour du système la ferme aussi, mais personne ne le trouve
sans bouton), actions **55×27 / 47×27 / 31×27 / 35×31**, tri des commentaires **91×22**, « ⋯ »
d'un commentaire **24×24**, « ⋯ » d'une publication **30×30**. Apple demande 44 pt. **Corriger une
surface, c'est corriger une surface** — et la famille se re-traque après CHAQUE correctif de ce type.

⚠️ **L'ÉLARGISSEMENT SE PREND VERS LE HAUT, JAMAIS AUTOUR.** Les quatre actions d'une publication
sont séparées de 4 px : un `inset` symétrique ferait que la zone d'une action recouvre sa voisine et
lui vole ses taps — on aurait remplacé « trop petit » par « ça fait autre chose ». D'où
`left: 0; right: 0` (la largeur vient de `min-width: 44px` — les deux boutons étroits 😊 et partage
s'ÉLARGISSENT vraiment, de 31 et 35 à 44 px, et le partage glisse de 13 px : c'est le seul déplacement
visible du lot avec `.v3-bridge`, la hauteur de rangée et de carte étant identiques — sans déborder :
la rangée fait 324 px pour 202 px d'actions) et `top: -17px; bottom: 0` — au-dessus il n'y a que le corps de la
carte, dont le seul geste est « ouvrir la publication », c'est-à-dire l'issue d'un tap raté.

⚠️ **UNE ZONE DE 44 px NE VAUT QUE SI PERSONNE NE LA PREND, et un voisin la prenait déjà.** Sur les
cartes qui portent le pont IRL, `.v3-tempt` (lot UI-3) réclame ses 44 px par `margin: -11px 0` +
`z-index: 1`, et sa moitié haute remontait **dans la boîte VISIBLE** du bouton « partager » :
mesurée à **22 px de zone pour 31 px de bouton**. Taper l'icône de partage ouvrait « Trouver une
expérience ». **Défaut ANTÉRIEUR à ce lot**, invisible parce qu'aucune des deux zones n'est peinte.
Deux zones de 44 px ne tiennent pas dans 42 px de rangée + 2 px de marge : on ne désigne pas un
gagnant (l'autre resterait volée), on **donne la place** — `.post-actions + .v3-bridge { padding-top: 11px }`,
soit 9 px de plus sous la rangée, **sur les seules cartes où le pont SUIT la rangée** (5 sur 20 :
ailleurs l'aperçu de commentaires les sépare déjà — la première rédaction l'appliquait aux 20, relevé
par `audit-passio`). En-tête, hauteur de rangée, hauteur de carte et hauteur du fil sont mesurés
identiques ; ce qui bouge est dit au paragraphe précédent.

⚠️ **ON MESURE LA ZONE PAR `elementFromPoint`, JAMAIS PAR `getComputedStyle(::after)`.** Un
pseudo-élément parfaitement dimensionné mais recouvert ne reçoit aucun tap, et l'attribut serait vert
sur le défaut — c'est très exactement comme ça que `.v3-tempt` est passé. ⚠️ **Et la première mesure
était fausse** : les bulles d'aide `.fr-tip` couvraient la rangée, la sonde rendait 1 px partout. Une
sonde qui rend une valeur absurde ne mesure pas un défaut, elle mesure un obstacle — le retrait des
bulles fait partie du banc, et la sonde NOMME qui borne la zone (`borneHaut`/`borneBas`), sinon un
rouge dit « 29 au lieu de 44 » sans dire qui vole les pixels.

⚠️ **`.comment-menu-btn` est DÉJÀ en `position: absolute`** : on ne lui pose pas `position: relative`
— c'est la leçon `.modal-close` (rouge CI #400).

⚠️ **RÉSIDUS NOMMÉS, PAS RÉGLÉS** : les actions d'un COMMENTAIRE (❤️ 💬 😊) sont à 40 px de haut mais
24–38 px de large (DEV-01 n'avait traité que la hauteur). Essayé ici par `padding` + marge négative :
mesuré, les boîtes se recouvrent alors de 10 px et le voisin reprend exactement ce qu'on donne — la
rangée (`gap: 12px`) n'a pas la place de trois zones de 44 px, ce sera une autre mise en page, pas un
élargissement ; l'avatar d'un commentaire reste 30×30. Sur l'écran d'auth, les liens « Mot de passe oublié » / « Renvoyer » passent à 44 px de
haut et les deux « 👁 » de 18×21 à 44×44 (glyphe au même endroit, le champ garde son `padding-right`).

Verrous : `ios-navigation-et-zoom.spec.js` (+3 : les trois pages hors de `#appMain` à la SOURCE, un
onglet du bas referme la publication, un onglet du bas referme la fiche d'activité),
`accessibilite-cibles.spec.js` (+3 : ⑤ les options fil ET détail, ⑥ le « ← », ⑦ les deux
« ⋯ ») et `confirmation-email.spec.js` (+3 : ⑧ la sortie tient dans un écran de 664 px **avec** le
captcha, ⑨ le bouton du haut renvoie comme le lien du bas, ⑩ les deux sorties obéissent à la même
autorité). **Éprouvés par RÉINJECTION de cinq mutations** : bloc CSS retiré → 2 rouges ; « ← »
rendu à 18×22 → 1 rouge ; `#authResendTop` retiré → 3 rouges ; pages remises dans `<main>` → 1 rouge ;
fermeture retirée de `goTo` → 2 rouges.

## 📧 Confirmation d'e-mail ACTIVE depuis le 2026-08-30 (SMTP Brevo)

`signUp` ne rend **plus** de session : le compte existe, il est inutilisable tant que l'adresse n'est pas confirmée. Depuis le 2026-09-11, PASSIO a sa propre identité : contact `passioadmin@gmail.com` (`PASSIO_EDITEUR.email`, source unique), domaine d'envoi `passio-app.fr` sur des comptes OVH et Brevo dédiés — **plus aucune référence à une autre activité de l'éditeur**. Montage complet, enregistrements DKIM/DMARC, bascule SMTP et gabarits français : `docs/SETUP_SMTP_AUTH.md`.
Deux règles à ne pas enfreindre : **`switchAuthTab` d'abord, message ensuite** (il remet `#authMsg` à zéro — tout ce qu'on veut voir survivre à une bascule se pose APRÈS elle) ; et les comptes de test ne se créent JAMAIS par `signUp` mais par `tests/e2e/compte-e2e.js` (pré-confirmés via `service_role`, aucun e-mail envoyé).
Verrou : `tests/e2e/confirmation-email.spec.js` (7). Les quatre conséquences détaillées (chemins morts d'`onbDoAuth`, renvoi de lien, anti-énumération, `authz-critical` comme barrière RLS, risque R11 DKIM/DMARC) : `docs/CONFIRMATION_EMAIL.md`.

## 🙋 NOM D'UTILISATEUR DEMANDÉ À LA CRÉATION DU COMPTE (2026-09-09)

Rapport d'un testeur : « à l'inscription le nom d'utilisateur n'est pas demandé ». Il l'était — à l'étape `name` de l'onboarding, qu'un compte neuf **peut ne jamais atteindre** depuis « Confirm email » (2026-08-30) : quand `signUp` ne rend pas de session, la personne revient par « Se connecter », branche qui pose `onboarded = true` et RECHARGE, et `boot()` entre directement dans l'app — le compte s'appelle alors « **Passionné** » (repli local) ou « **Profil** » (repli de `supaEnsureProfileExists`). La question est désormais posée au **SEUL écran que tout compte traverse** : le formulaire de création (`#authName`, premier champ, montré par `switchAuthTab` en mode `signup` uniquement).
⚠️ **CE QUE LA PRODUCTION DIT VRAIMENT (mesuré le 2026-09-10, et il faut le lire avant de raisonner sur ce lot).** « Tout compte créé depuis le 30/08 s'appelle Passionné » était une DÉDUCTION, pas une mesure, et elle est **fausse** : `select count(*) filter (where username in ('Passionné','Profil','Moi')) from public.profiles` rend **0 sur 6 comptes**. Le seul compte créé depuis a sa ligne `profiles` **26 secondes** après son compte auth, **avec son nom ET sa passion** — donc `signUp` LUI A RENDU UNE SESSION et l'onboarding a continué (lien de confirmation ouvert en 21 s sur le même téléphone). **Les DEUX chemins sont vivants**, et la moitié « sans session » n'a simplement pas encore de cas en base. Ne jamais réécrire ce paragraphe en « le nom n'était jamais demandé » : le défaut rapporté par le testeur est que le **formulaire d'inscription** ne le demandait pas, ce qui est vrai et corrigé ; « le compte s'appelle Passionné » reste un chemin POSSIBLE, jamais un fait constaté.
⚠️ **LA MÊME QUESTION NE SE POSE PAS DEUX FOIS** (2026-09-10) : ce chemin vivant fait justement enchaîner le formulaire (« Nom d'utilisateur ») sur l'étape « Comment t'appelles-tu ? ». `onbNext`/`onbPrev` sautent donc l'étape `name` quand `nomCompteValide(state.user.name)` rend un nom — **dans les DEUX SENS**, sinon le « ← Retour » de l'écran des passions rouvre l'étape évitée. ⚠️ **Sauter une étape, c'est sauter ce qu'elle PRÉPARAIT** : `onbValidateName` peignait la grille des passions et rejouait `PassioFirstRun.prefiller()` APRÈS son `onbNext()` — c'est passé dans `_onbPreparerEtape`, sans quoi l'écran suivant s'ouvre VIDE, défaut muet qu'aucune gate ne voit.
⚠️ **`nomCompteValide` (app-02) est la SEULE autorité** : normalise les blancs, refuse hors de `[2, 40]`, et l'appelant ne re-teste rien. Le refus se prononce **avant** tous les autres contrôles — c'est le premier champ de l'écran.
⚠️ **`user_metadata` est la seule mémoire qui VOYAGE** (créer sur le téléphone, confirmer sur l'ordinateur) : le nom part dans `signUp` sous DEUX clés de même valeur (`name`, relue par `nomCompteDepuisSession` ; `display_name`, affichée par le tableau de bord Supabase), et `boot()` l'applique par `appliquerNomCompte(session)` **après** `supaLoadUserState` (l'état du compte fait foi) et **avant** le profil de repli, qui lit `state.user.name`. `full_name` couvre au passage le retour Google.
⚠️ **On n'écrase JAMAIS un nom déjà choisi** — seuls les noms de remplissage (`""`, `Passionné`, `Profil`, `Moi`) cèdent, sinon un compte renommé depuis les Paramètres retrouverait son pseudo d'origine à chaque reconnexion ; et `general.username` PRIME sur `state.user.name` dans `supaEnsureProfileExists`, donc les deux sont écrits. ⚠️ **Aucune unicité n'est promise** : `profiles.username` n'a pas d'index unique en production.
⚠️ **UN SERVEUR `dist/` LAISSÉ EN VIE FAUSSE TOUS LES TESTS LOCAUX** (mesuré le 2026-09-10) : `webServer` de Playwright RÉUTILISE un serveur déjà à l'écoute sur le port 8080. Un `node scripts/servir-dist.js` oublié fait donc mesurer l'ARTEFACT PRÉCÉDENT au lieu des sources — ici, quatre cas neufs rouges et onze verts qui ne prouvaient rien. Symptôme : une fonction que l'on vient d'écrire est `<absente>` de la page. `pkill -f servir-dist.js` avant tout `npm run test:local`.
Verrou : `tests/e2e/nom-utilisateur-inscription.spec.js` (14), dont ⑦ qui mesure le CÂBLAGE à la source et sa position — le seul appelant vit dans un chemin de `boot()` qu'un banc local ne parcourt pas. Détail et point ouvert (les comptes déjà nommés « Passionné ») : `docs/lots-ui/22-NOM-UTILISATEUR-INSCRIPTION-2026-09-09.md`.

## 🎬 LE VIEUX TOUR REVENAIT SUR TOUT COMPTE NEUF — « Confirm email » avait tué son seul garde-fou (2026-09-12)

Rapport d'essai réel : « je viens de créer un compte, la validation par mail a fonctionné, mais en
arrivant sur l'app c'était l'ancien système de présentation ». Mesuré : compte créé à 11:06:37,
confirmé à 11:07:39, et le **tour historique plein écran** (`#tourOverlay`, « Étape 1 / 5 ») s'ouvrait
par-dessus le Fil — au lieu de l'arrivée directe et des aides au geste. Reproduit au banc.
⚠️ **CE N'EST PAS UNE RÉGRESSION DU LOT PREMIÈRE VISITE : C'EST SON GARDE-FOU QUI EST MORT DE VIEILLESSE.**
La règle §8 (« le tour long ne doit pas suivre l'inscription, la compréhension vient du produit ») a été
posée le 2026-08-23 **dans `onbFinish`**, qui pose `tourSeen = true` au lieu d'appeler `launchTourSafe`.
Son propre commentaire disait déjà pourquoi sauter le seul appel ne suffisait pas — quatre appelants, trois
gardés par `if (!state.tourSeen)`. Sept jours plus tard, « Confirm email » (2026-08-30) a rendu `onbFinish`
**inatteignable pour tout compte neuf** : `signUp` ne rend plus de session. **Un remède posé à UN endroit
meurt le jour où cet endroit cesse d'être sur le chemin, et rien ne le signale.**
⚠️ **LA CHAÎNE, ET LE MAILLON QUE PERSONNE NE REGARDAIT** : lien de confirmation (ou « Se connecter ») →
`adopterCompteConnecte` **PURGE `STATE_KEY`, donc `tourSeen`** → rechargement → `boot()` pose
`onboarded = true` et rend le Fil → **et ~600 ms plus tard `emoji-misc.js` appelle `initApp()`**, qui teste
`!state.tourSeen` et lance le tour. L'appelant fatal n'est ni `boot()` ni l'onboarding : c'est un
`setTimeout` de fin de fichier, écrit en 2026-06 pour un tout autre motif. Chercher « qui lance le tour »
dans `boot()` ne le trouve jamais.
⚠️ **LA RÈGLE VIT DÉSORMAIS DANS `launchTourSafe` (app-08), seul entonnoir des lancements AUTOMATIQUES** :
`if (typeof onbV2Actif === "function" && onbV2Actif()) return;`. Aucun appelant, présent ou futur, ne peut
plus imposer le tour. `startTour()` (bouton « Tour démo », panneau de dev) ne passe pas par là et reste
entier — **un refus d'imposer n'est pas un retrait** — et la coupure `PASSIO_ONBOARDING_V2 = false` rend le
parcours historique à l'octet près, `onbFinish` compris.
⚠️ **L'ANGLE MORT ÉTAIT DANS LE FIXTURE, ET C'EST LE VRAI ENSEIGNEMENT** : `onboardedState` (`app-helper.js`)
pose `tourSeen: true`. Les ~120 suites qui l'utilisent démarrent donc **toutes dans le seul état où le défaut
ne peut pas se produire**. Aucune n'était fausse ; ensemble elles étaient aveugles. **Un fixture qui neutralise
la condition d'un défaut le rend invisible à toute la batterie** — vérifier ce qu'un fixture pose *en dur*
avant de conclure qu'un chemin est couvert.
⚠️ **`offsetParent` NE MESURE RIEN SUR UN ÉLÉMENT `position: fixed`** : il y vaut `null` affiché comme masqué.
Écrit ainsi, le cas ① bis restait VERT sous réinjection du défaut. Pour un élément fixe, mesurer le `display`
calculé et le rectangle. Trouvé parce que la réinjection était faite, pas parce qu'on l'a relu.
⚠️ **Les bulles, elles, fonctionnaient** : `montrerHint` ne s'efface que tant que `PassioFirstRun.estVisiteur()`
est vrai, donc un compte les reçoit (`hint_shown` mesuré sur le compte neuf à 11:07:50). Le défaut n'était pas
« les bulles ont disparu », c'était « le vieux tour se posait par-dessus » — ne pas partir chercher les aides.
⚠️ **POINT OUVERT, DE LA MÊME FAMILLE, NON CORRIGÉ ICI** : un appareil qui PORTE un compte (`passio_uid` ou
`state.onboarded`) mais dont la session n'est pas retrouvée au démarrage (jeton expiré, hors ligne, SDK non
chargé) sort de `boot()` par **`showLanding()`** — donc sur la landing historique, ses 8 piliers, sa mention
« Beta privée » et sa promesse « Documente tes voyages » (Carnet de voyage RETIRÉ par ADR-011). Elle reste
fonctionnelle (elle porte « Se connecter »), mais elle raconte une application qui n'existe plus.
Verrou : `tests/e2e/tour-jamais-impose.spec.js` (5), dont ①, ① bis et ④ éprouvés par RÉINJECTION (② et ③
restent verts, ils gardent la coupure et le geste manuel) et ④ qui mesure à la SOURCE que `showTour()` n'a
pas d'appelant hors du moteur du tour.

## 💬 LES TROIS REPÈRES ATTEIGNENT AUSSI UN COMPTE NEUF (2026-09-12, l'après-midi)

Suite directe de la fiche précédente. Question de Benjamin : « toutes les bulles d'explications sont
en place sur les nouveaux comptes ? » **Mesuré : non.** Les trois repères (« Ce qui t'inspire » ·
« Ce que tu veux vivre » · « Ce que tu veux partager ») étaient gardés par `estVisiteur()` : ils
s'éteignaient à la seconde où un compte existe — **pour exactement les personnes à qui l'application
est envoyée**. Quelqu'un qui explore d'abord les voit ; quelqu'un qui crée son compte directement
(lien de confirmation sur un appareil neuf, chemin NORMAL depuis « Confirm email ») ne les voyait
JAMAIS, et ne pouvait pas les rejouer — « Revoir les repères » portait `.fr-only`, donc
`display:none` dès qu'un compte existe. Troisième occurrence de la même famille après
`contenuDemoSignale()` et `filDecouverte()` (2026-09-10) : **c'est l'ÉTAT qui décide, jamais la
présence d'un compte.**
⚠️ **LA CARTE DE BIENVENUE, ELLE, RESTE VISITEUR — ET C'EST SON TEXTE QUI TRANCHE.** « Crée ton
compte pour les garder », « Personnaliser mon expérience » : c'est une carte de **CONVERSION**. La
montrer à quelqu'un qui vient de créer son compte serait sourd. `poserBienvenue` garde `estVisiteur()`,
et le verrou ⑦ l'exige à la source. Ne pas « harmoniser » les deux gardes : elles ne disent pas la
même chose.
⚠️ **`reperesAutorises()` (js/first-run.js) EST LA SEULE AUTORITÉ**, et elle a deux marches : sans
compte → visiteur, inchangé ; avec compte → **il faut le verdict d'hydratation PUIS
`comptePasEncoreGarni()`**.
⚠️ **LE DISCRIMINANT NE PEUT PAS ÊTRE « PRÉFÉRENCES LOCALES VIDES ».** Un habitué qui se connecte sur
un téléphone neuf en a d'aussi vides : `adopterCompteConnecte` vient de tout purger. On tranche sur
l'état du COMPTE (`comptePasEncoreGarni()` — aucune passion voulue, personne de suivi), la même
autorité que `filDecouverte()`. Le verrou ② mesure ce cas-là, c'est lui qui protège les habitués.
⚠️ **ET IL FAUT ATTENDRE `window._etatCompteCharge`.** Interrogé trop tôt, `comptePasEncoreGarni()`
dit « vide » pendant que `user_state` arrive encore : on servirait la présentation à quelqu'un qui
utilise PASSIO depuis des semaines. Sans verdict, on s'abstient — le silence est le bon sens de
l'échec ici.
⚠️ **LE DÉFAUT INTRODUIT PAR LA PREMIÈRE RÉDACTION, ET IL ÉTAIT MUET.** `planifierReperesCompte`
appelait `planifierTour()` **UNE FOIS**. Or `planifierTour` temporise 700 ms puis abandonne **sans
reprise** si l'écran n'est pas prêt : à ~2,1 s le Fil n'a pas fini de peindre, `#feedPassionsBlock`
n'existe pas encore, `montrerEtape` refuse l'ancrage sur `offsetParent`, et **rien ne se reproduit**.
Chez un visiteur le défaut n'existe pas — `planifierAccueil` réessaie 40 fois et rappelle
`planifierTour` à chaque tour ; un compte n'avait pas cette boucle. **Mesuré** : la fonction rendait
`true` en appel direct à 5 s pendant que le câblage ne posait jamais rien. Le planificateur du compte
est donc une BOUCLE DE REPRISE bornée (40 × 600 ms, même budget que l'accueil). **Relâcher une garde
ne suffit pas : il faut vérifier qui APPELLE, et à quel moment l'écran est prêt.**
⚠️ **SANS POINT D'ENTRÉE, LE LOT SERAIT RESTÉ MUET.** `planifierTour` n'avait que deux appelants —
`planifierAccueil` (gardé `estVisiteur()`) et `surNavigation("feed")` — et `entreeDirecte()`, qui
appelle le premier, rend `false` dès qu'un compte existe. Au DÉMARRAGE, rien ne planifiait donc les
repères pour un compte. `surNavigation("feed")` bifurque désormais : visiteur → `planifierAccueil`,
compte → `planifierTour` directement (sinon le retour sur le Fil ne reposerait jamais rien).
⚠️ **LA GARDE DE `montrerHint` (app-02) DEVAIT SUIVRE, SOUS PEINE DE ROUVRIR UN DÉFAUT CONNU.** Elle
lisait `estVisiteur()` ; dès que les repères atteignent un compte, elle ne protège plus rien et les
quatre aides contextuelles se seraient posées SUR les repères — le défaut exact mesuré en capture
390 px (« une bulle POSÉE SUR la carte de bienvenue »). `aidesHistoriquesEnPause()` est la seule
autorité : **branche visiteur rendue à l'octet près** (pause toute la session), et pour un compte la
pause ne dure que le temps de la présentation — sinon on lui retirerait des aides qu'il recevait hier.
⚠️ **LA PORTE DE REJEU EST PILOTÉE EN JS, PAS EN CSS, ET DÉLIBÉRÉMENT.** `majBoutonReperes()`
(app-02, appelée par `toggleDevPanel` comme `majSectionCompte` et `majBoutonPassionsIllimitees`) :
la règle `html:not(.passio-first-run) .fr-only` ne sait pas exprimer « le module est chargé », et
ajouter une règle obligerait à toucher `styles.css`, **dont le bloc UI-4A5 doit rester le DERNIER**.
Sa condition n'est **ni « visiteur » ni « compte neuf »** : c'est le KILL SWITCH du lot, et rien
d'autre — un compte qui a déjà vu les trois repères doit pouvoir les revoir, c'est ce que le libellé
promet. Lot coupé → le bouton DISPARAÎT plutôt que de rendre un tap mort (`relancerTour` sortirait
sur la garde `actif()` : un refus qui ne se prononce pas est indiscernable d'une panne, 2026-09-04).
⚠️ **`armerAidesAuGeste` RESTE VISITEUR**, et c'est un choix de PÉRIMÈTRE : il n'est armé que par
`entreeDirecte()`. Le relâcher ajouterait trois à quatre bulles de plus (passions, envies, stories)
à un compte neuf — hors de ce qui a été demandé. Sa garde interne est restée `estVisiteur()` pour ne
pas laisser de code inerte derrière.
⚠️ **MESURER `offsetParent` SUR UN BOUTON DU PANNEAU PARAMÈTRES NE PROUVE RIEN** : la section
« Démo » est REPLIÉE au repos, donc `offsetParent` y est nul pour tous ses boutons, quoi qu'on
fasse. Le verrou ⑤ mesure le `display` calculé. (Deuxième piège `offsetParent` de la journée, après
celui du `position: fixed` — les deux trouvés par la mesure, aucun par la relecture.)
Verrou : `tests/e2e/reperes-compte-neuf.spec.js` (7), éprouvé par RÉINJECTION de **quatre** mutations
(garde de `montrerEtape`, câblage du planificateur, garde de `montrerHint`, pilotage de la porte) —
elles rougissent respectivement 4, 3, 2 et 1 cas.

## ⚖️ TEXTES LÉGAUX LISIBLES SANS CODE D'ACCÈS (2026-09-11)

La LCEN (art. 1-1) impose des mentions légales à la disposition du PUBLIC ; le rideau du code d'accès masquait tout, et **en production `dist/app.js` — où vivaient les textes — n'est injecté qu'APRÈS le déverrouillage** : un visiteur sans code ne pouvait lire ni qui édite, ni qui héberge, ni comment joindre l'éditeur. Les textes et l'identité de l'éditeur vivent désormais dans **`js/legal-textes.js`**, script de TÊTE chargé juste après `access-gate.js` (donc inliné dans `index.html` par `scripts/build.js`, jamais dans `app.js`) : `PASSIO_EDITEUR`, `PASSIO_CGU_VERSION`, `PASSIO_CONFIDENTIALITE_VERSION`, et trois fonctions qui rendent le CORPS de chaque texte — `passioTexteMentionsLegales()`, `passioTexteCGU()`, `passioTextePolitique()`. L'écran du rideau (trois liens sous le pied, panneau `#pgLegalPanel`) et les modales d'app-02 (`openLegalNotice`, `openTermsOfService`, `openPrivacyPolicy`, réduites à l'enveloppe `_legalModale`) rendent le MÊME HTML.
⚠️ **UNE SEULE SOURCE, MESURÉE À L'OCTET** : `access-gate.spec.js` compare l'`innerHTML` du panneau du rideau à celui de la modale d'app-02 pour les trois textes. Toute retouche d'un texte se fait dans `legal-textes.js`, jamais dans une enveloppe. Les rendus des quatre modales ont été mesurés identiques avant/après le déplacement (1 812, 7 557, 4 713 et 1 654 caractères).
⚠️ **Ce fichier s'exécute AVANT l'application** : aucune fonction d'app-* n'y existe (`escapeHtml`, `openModal`, `$`). D'où `_legalEscapeHtml`, même table que `escapeHtml`, inscrite comme désinfectant dans `scripts/audit-echappement.js` — ne jamais faire diverger les deux tables.
⚠️ **Lire n'est pas entrer — et `aria-modal` n'isole RIEN par lui-même.** La relecture indépendante du lot a trouvé que Shift+Tab depuis le bouton × rejoignait les trois liens puis LE CHAMP DU CODE, invisibles sous l'overlay : quatre chiffres tapés là déverrouillaient l'application pendant la lecture. D'où, à l'ouverture, **`card.inert = true`** sur la carte du code (levé à la fermeture), le focus posé sur le × (`legalClose.focus()`), `focusInput` qui s'abstient tant que `legalOuvert` est posé (le focus différé de 700 ms du démarrage — mesuré avec `page.clock`, sans horloge simulée le clic arrive toujours après `load` et le cas ne mesure rien), et une garde de saisie qui vide le champ si un chiffre l'atteint quand même (navigateurs sans `inert`). Échap s'écoute au niveau du **document** (un clic sur un `<p>` du corps pose le focus sur `<body>`, et un keydown ciblé sur `<body>` ne traverse jamais `#passioGate`) et la carte du panneau est focalisable (`tabindex="-1"`). `#pgLegalPanel[hidden]{display:none}` est obligatoire : `[hidden]` ne replie rien sur un `display:flex` (fiche 19).
⚠️ **Pas de repli silencieux** : si `legal-textes.js` manque, le panneau ÉCRIT « Texte indisponible » ; `dist-build.spec.js` l'attrape sur l'ARTEFACT, où c'est le build qui décide de ce qui vit en tête de page.
⚠️ **`npm run verif` sur un poste Windows en `core.autocrlf=true`** (mesuré le 2026-09-11) : `audit-supa-stub`, `generer-ouverture --verifier` et `passions:verifier` rougissent sur des fichiers INTACTS — ils cherchent ou comparent des fins de ligne LF, et le poste a des CRLF (`git ls-files --eol` : `i/lf w/crlf`). Verts sur un worktree LF du même HEAD. Ce n'est pas le lot qui est rouge, c'est le poste ; la CI (Linux) fait foi. Les cinq autres gates ne dépendent pas des fins de ligne.
Verrous : `tests/e2e/access-gate.spec.js` (+6 : lisibles sans code · lire ne saisit rien · première seconde · inerte, mesuré APRÈS CHAQUE Shift+Tab · Échap après un clic dans le texte · source unique) et `tests/e2e/dist-build.spec.js` (+1 : sans `app.js`). **Réinjection** (sept mutations) : script de tête retiré, focus non déplacé, source unique cassée, `inert` retiré, et `inert` + garde de saisie retirés ensemble **rougissent** chacun sur le cas visé ; la garde de `focusInput` seule et `tabindex=-1` seul **restent verts** — chacun est doublé par une couche plus forte (`inert`, l'écoute d'Échap sur le document). C'est une défense en profondeur assumée : le verrou protège le comportement, pas chaque couche. Détail : `docs/CGU_ET_MENTIONS_LEGALES.md` §5 bis.

## ⚖️ CGU, MENTIONS LÉGALES ET CONSENTEMENT (2026-09-08)

Trois manques comblés avant l'ouverture à de vrais utilisateurs : le contrat (`openTermsOfService`), l'identité de l'éditeur (`openLegalNotice`) et le geste qui forme le contrat (case `#authConsent`). La politique de confidentialité, elle, existait déjà.
⚠️ **`PASSIO_EDITEUR` (app-02 jusqu'au 2026-09-11, désormais `js/legal-textes.js`) est la SEULE source de l'identité de l'éditeur, et elle n'invente RIEN.** `openAbout()` affichait « PASSIO SAS · France · contact@passio.app » — une forme juridique, un pays et une adresse qu'aucun document du dépôt n'établit, la dernière contredisant l'adresse réelle de la politique de confidentialité.
⚠️ **UN TROU N'EST PAS TOUJOURS UN TROU, et la première version a fait la faute SYMÉTRIQUE** : elle affichait huit « [à compléter] » parce qu'elle supposait un éditeur PROFESSIONNEL. Il n'y a pas de société — PASSIO est édité par une **personne physique à titre non professionnel** — et **annoncer huit manquements là où la loi n'en constate aucun est une deuxième façon de dire faux**. D'où **`PASSIO_EDITEUR.regime`, seul interrupteur** : `"particulier"` (actuel) publie l'identité COMPLÈTE de l'hébergeur du site et **rien d'autre**, sans aucun `[à compléter]` ; `"societe"` exige les huit champs et affiche « [à compléter] » EN CLAIR tant qu'ils sont vides. **Basculer est OBLIGATOIRE au premier encaissement** (les passions payantes en sont le déclencheur) : l'anonymat suppose un service non professionnel, c'est un abri temporaire, pas une destination.
⚠️ **NE PLUS CITER L'ARTICLE 6-III DE LA LCEN : il est ABROGÉ** (loi n° 2024-449 du 21 mai 2024, dite SREN). L'identification de l'éditeur est à l'**art. 1-1**, l'anonymat du non-professionnel à l'**art. 1-1, II**. **L'art. 6-I-5 est abrogé aussi** — le signalement de contenu illicite relève du **DSA (règlement UE 2022/2065), art. 16** depuis le 17 février 2024. **Une mention légale qui cite un article mort est une mention légale fausse** ; le verrou ⑧ refuse `6-III` et `6-I-5` dans le texte rendu.
⚠️ **L'anonymat tient à DEUX conditions CUMULATIVES** : publier le nom ET l'adresse postale complète de l'hébergeur du SITE (Netlify, Inc., 101 2nd Street, San Francisco — dans ce régime ce n'est pas un détail, c'est la SEULE identité publiée), et lui avoir communiqué ses éléments d'identification. **L'hébergeur du site (LCEN) n'est pas le sous-traitant des données (RGPD, Supabase)** : les confondre publierait la mauvaise identité. Un juriste doit relire les deux textes.
⚠️ **Le consentement n'est demandé qu'où un contrat se forme** : la case n'est à l'écran qu'en mode `signup` (`switchAuthTab`), et `onbGoogleAuth` l'exige dans ce mode SEULEMENT — le bouton Google est unique pour les deux modes. `state.user.cgu = { version, acceptedAt }` : **sans la version, « a accepté » ne dit rien**, une réécriture des CGU rendrait la trace inexploitable (`PASSIO_CGU_VERSION`).
⚠️ **Le piège du `<label>`** : les liens vers les CGU et la politique vivent DANS le label de la case — l'activation d'un label part du clic sur un de ses descendants, donc ouvrir les CGU COCHERAIT le consentement, un accord donné par le geste qui sert à le lire. D'où `preventDefault` + `stopPropagation` sur les deux liens (même famille que « `input.click()` remonte à son conteneur »). ⚠️ `switchAuthTab` pose `display: "flex"` et **jamais `""`** : `label.field` est `display:block` en CSS, rendre la main au CSS remettrait le texte SOUS la case.
⚠️ **Les CGU ne décrivent que ce que le code applique** (13 ans → `onbValidateAge` ; majorité IRL → `requireAdmission` ; signalement → `reportUser`/`blockUser` ; suppression du compte). Changer une de ces portes rend le texte MENTEUR, et aucun test ne peut le voir.
Verrou : `tests/e2e/cgu-consentement.spec.js` (11), dont ⑧/⑧ bis qui mesurent les DEUX régimes et ⑩ qui n'ouvre les Paramètres que par des GESTES. Détail, champs à renseigner et points ouverts : `docs/CGU_ET_MENTIONS_LEGALES.md`.

## 🔞 PASSIO EST RÉSERVÉ AUX MAJEURS (2026-09-09) — la règle change, pas la barrière

L'app passe de **13 ans** à **18 ans révolus** : `onbValidateAge` (app-02) refuse en dessous de 18, la case de consentement, les CGU (§2, §3, §7, §10, §11) et la politique de confidentialité (§6) le disent, et `PASSIO_CGU_VERSION` passe à `"2026-09-09"` — **la version SUIT le texte**, sinon un accord donné sur les CGU « 13 ans » vaudrait pour celles « 18 ans ».
⚠️ **« Réservé aux majeurs » est une règle CONTRACTUELLE, pas une garde technique, et le texte le dit.** L'âge est **DÉCLARATIF** : rien ne le vérifie. La seule barrière SERVEUR de majorité est la RLS de l'IRL (`irl_adult_only`) ; le fil, les messages et les publications n'en ont AUCUNE. Ne jamais écrire ni laisser croire que l'âge est contrôlé.
⚠️ **NE PAS remonter à 18 le pré-filtre d'`admissionValiderAnnee` (app-07)** — erreur commise puis défaite le jour même, révélée par le verrou « l'année part quand même au serveur ». Entre 13 et 17 ans la déclaration doit **PARTIR au serveur** pour y être enregistrée : c'est elle qui rend le refus DURABLE. Refuser localement ne garde RIEN, donc la personne ressaisit une autre année et passe. Le pré-filtre n'écarte qu'une saisie absurde (< 13 ans), et son message ne cite plus aucun seuil d'accès.
⚠️ **Cible supprimée = tout ce qui la vise part avec** : `admissionRefusHTML` promettait « le fil, les passions, les messages te reste ouvert » — faux dès que l'app entière est 18+. Le texte ET son verrou sont partis avec la règle.
⚠️ **UN `+` EN TROP A AVALÉ UN ARTICLE ENTIER DES CGU, sans une erreur.** L'insertion du §11 a laissé `p(§11) + +p(§12)` : le `+` unaire sur une chaîne rend **`NaN`**, et « 12. Fin du contrat » a disparu du rendu, remplacé par le texte `NaN`. **`node --check` était vert, les 8 gates étaient vertes** — seul le verrou e2e `/supprimer ton compte/i` l'a vu. Toute insertion dans une chaîne concaténée par `+` se relit **au rendu**, jamais au parseur.

**Les clauses de protection du lancement** (beta diffusée à des testeurs) sont dans les CGU et **verrouillées une par une** par `cgu-consentement.spec.js` ⑦ : service EN L'ÉTAT sans garantie, données pouvant être perdues, aucune vérification des membres, rencontres « à tes risques et périls », obligation de moyens, §11 « Ta responsabilité » (seul responsable + garantie de l'éditeur). ⚠️ **La réserve d'ordre public est ce qui rend la limitation OPPOSABLE** : une clause qui exonère de TOUT est réputée non écrite (clause abusive) et peut faire tomber l'article entier — `dol, faute lourde, dommage corporel` restent réservés, et le verrou l'exige. Ne jamais « nettoyer » cette phrase comme une redite.

## 🔞 ADMISSION 18+ ET COLONNES EXPLICITES — le CLIENT (2026-09-08)

Une migration appliquée en production le 2026-09-08 retire à `anon` le droit de lire `events.address` et `events.contact` (l'adresse exacte d'un rendez-vous et le téléphone de son organisateur étaient lisibles SANS COMPTE), et réserve `event_attendees` aux comptes connectés. Ce lot est la contrepartie CLIENT, obligatoire.
⚠️ **`select("*")` EST LE PIÈGE.** PostgREST refuse la requête ENTIÈRE (42501) dès qu'UNE colonne manque au rôle : un `*` ne masque pas deux champs, il fait **disparaître toutes les rencontres** pour tout visiteur sans compte. `supaLoadEvents` demande donc `_EVENT_COLS_PUBLIC` / `_EVENT_COLS_PRIVE` en toutes lettres, avec repli mémorisé sur la liste publique au premier refus — il fonctionne donc avant comme après la migration. **Toute colonne ajoutée à `events` doit l'être AUSSI dans ces listes**, sinon elle ne remonte pas : un oubli se voit comme une donnée vide, jamais comme une erreur.
**La porte d'admission 18+** (`requireAdmission(ctx)`, app-07) est posée sur `setEventRsvp` et `submitEvent`, APRÈS `requireAuthentication` — on ne demande pas son âge à quelqu'un sans compte. Le RETRAIT n'est jamais gardé (`null` et `declined` passent toujours). `admissionRappelServeur()` pousse au démarrage l'année déjà saisie, pour que les comptes EXISTANTS soient admis sans rien ressaisir.
⚠️ **CETTE PORTE ÉCHOUE OUVERT, et c'est l'inverse VOULU de `irlProposalVerdict`** : elle double une frontière déjà tenue par la RLS, donc un statut illisible (règle serveur absente, réseau coupé) la rend TRANSPARENTE — retenir couperait l'IRL à tout le monde pour une panne de courtoisie. Ne jamais la « durcir » en fail-closed.
⚠️ **`MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE, et la porte l'a enfreint** : `getMyUserId()` fabrique un `u_<aléatoire>` pour TOUT visiteur, donc la garde s'ouvrait AU BOOT et le rappel partait appeler le RPC en production sous une identité inexistante — en consommant son drapeau « une fois par session ». **Invisible en local** (le SDK vient d'un CDN, `_supaReal` reste faux) et **rouge en CI**, qui l'atteint : un test vert en local et rouge en CI est presque toujours une divergence d'environnement de cette famille. `admissionCompteReel()` exige désormais un vrai uuid Supabase.
Verrou : `tests/e2e/admission-18-plus.spec.js` (17).

## 🔞 ADMISSION 18+ — fondation serveur APPLIQUÉE EN PRODUCTION le 2026-09-08, interrupteur **ALLUMÉ** (mesuré le 2026-09-10)

`migrations/migration_admission_18_plus.sql` branche enfin la garde de majorité de #136 sur les surfaces d'écriture IRL : **organiser** (`events` INSERT), **s'inscrire / changer d'avis / pointer** (`event_attendees` INSERT et UPDATE) et **rejoindre la conversation** (`can_join_event_conversation`) exigent `user_safety.majority_at <= CURRENT_DATE`. Le défaut qu'elle ferme (audit IRL-02/MOD-08) n'était pas une barrière cassée : la barrière existait depuis #136 et **rien ne l'appelait** — `irl_interaction_allowed` ne vivait que sous `passio_irl_proposal_v1`, éteint.
**Le RETRAIT n'est JAMAIS conditionné** : passer en `declined` et supprimer sa ligne restent permis à tous — un compte rattrapé par la règle doit pouvoir sortir, jamais revenir (et le check-in réécrit `rsvp='going'`, donc il est couvert par la même policy UPDATE).
⚠️ **Interrupteur SERVEUR** (`public.access_policies`, clé `irl_adult_only`) — le premier du dépôt, les 35 autres drapeaux étant côté client : `UPDATE … SET enabled = TRUE` par le canal ③ d'ADR-012. **Il est ALLUMÉ depuis (au plus tard) le 2026-09-10 : `enabled = true`, mesuré.** Cette fiche a annoncé « ÉTEINT » jusque-là — une affirmation de sécurité fausse, et la plus coûteuse des trois familles de dette documentaire : elle décide d'un geste. **L'état d'un interrupteur SERVEUR ne se lit pas dans un fichier du dépôt, il se mesure** (`select key, enabled from public.access_policies`, canal ① d'ADR-012). Conséquence VIVANTE : sur 7 comptes de production, **2 seulement** ont une ligne `user_safety` — les 5 autres passent donc par la fenêtre « Ton année de naissance » (`requireAdmission` → `undeclared` → `admissionOuvrirPorte`) avant de pouvoir organiser ou rejoindre une rencontre. C'est le comportement VOULU, pas un défaut : le vérifier avant de « réparer » quoi que ce soit. **Ne JAMAIS supprimer la ligne pour éteindre** : `adult_access_enforced()` est fail-closed, ligne absente = admission **EXIGÉE**. La table n'est ni lisible ni écrivable par `anon`/`authenticated` (aucun GRANT, aucune policy).
**La porte CLIENT est branchée** (`requireAdmission(ctx)`, app-07, posée sur `setEventRsvp` et `submitEvent` APRÈS `requireAuthentication`) et `admissionRappelServeur()` pousse au démarrage l'année déjà saisie, pour que les comptes EXISTANTS soient admis sans rien ressaisir. ⚠️ **CETTE PORTE ÉCHOUE OUVERT, et c'est l'inverse VOULU de `irlProposalVerdict`** : elle double une frontière déjà tenue par la RLS, donc un statut illisible (migration non appliquée, réseau coupé) la rend TRANSPARENTE — retenir couperait l'IRL à tout le monde pour une panne de courtoisie. C'est ce qui rend le lot déployable AVANT la migration. Ne jamais la « durcir » en fail-closed. ⚠️ ORDRE D'ALLUMAGE : migration → contrôles verts → client déployé → PUIS `enabled = TRUE`. Allumer avant le client couperait l'IRL à tout le monde (2 lignes `user_safety` pour 6 comptes en prod).
⚠️ **`MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE, et la porte l'a enfreint** : `getMyUserId()` fabrique un `u_<aléatoire>` pour TOUT visiteur, donc `admissionCanalPret()` s'ouvrait AU BOOT et `admissionRappelServeur()` partait appeler le RPC en production sous une identité inexistante — en consommant son drapeau « une fois par session ». **Invisible en local** (le SDK vient d'un CDN, `_supaReal` reste faux) et **rouge en CI**, qui l'atteint : un test vert en local et rouge en CI est presque toujours une divergence d'environnement de cette famille. `admissionCompteReel()` exige désormais un vrai uuid Supabase. Le client demande sa propre porte par `adult_access_status()` → `off` | `admitted` | `undeclared` | `minor` ; `adult_access_enforced()` et `is_adult_declared()` sont des aides internes **sans EXECUTE pour `authenticated`**. ⚠️ **Un `WITH CHECK` ne voit que la ligne FINALE, jamais l'ancienne** : l'exception « declined » laissait un compte non admis écrire `checked_in_at`, `rating` et `feedback` (une preuve de participation) dans la même requête, et la policy « Update organisateurs », sans `WITH CHECK`, rendait `author_id` réassignable par un co-organisateur. Les deux passent donc par des TRIGGERS (`trg_event_attendees_admission`, `trg_events_admission`), seuls à voir `OLD`. ⚠️ Un garde de dérive qui ne cherche que `cmd = 'INSERT'`/`'UPDATE'` est AVEUGLE à une policy `FOR ALL` (`cmd = 'ALL'`) — le gabarit « Enable all operations » du tableau de bord Supabase, donc la dérive la plus probable. Verrous : `tests/sql/migration-admission-18-plus.test.sh` (133 contrôles, gate CI) et `tests/e2e/admission-18-plus.spec.js` (16), qui joue les DEUX états de l'interrupteur, 14 mutations et 26 contrôles d'exploitation. Procédure, retour arrière et les huit points ouverts : `docs/ADMISSION_18_PLUS.md`.

## 🚪 PREMIÈRE VISITE — « l'application est elle-même le pitch » (ACTIF PAR DÉFAUT)

`js/first-run.js` (IIFE `window.PassioFirstRun`) : un visiteur sans compte entre DIRECTEMENT dans le fil — aucune landing, aucun formulaire, **aucune demande de permission** (GPS, notifications, caméra) — et ne rencontre l'inscription qu'à la première action engageante (`requireAuthentication(ctx)`). Coupures : `localStorage.passio_first_run_experience_v1="0"` et `window.PASSIO_FIRST_RUN_V1=false`. **Un compte existant n'entre JAMAIS dans ce parcours.** Aucun compte anonyme n'est créé, aucune RLS n'est desserrée.
Trois règles générales : **`MY_UID` ne prouve PAS qu'un compte existe** (seul un uuid Supabase le prouve) ; garder la fonction qui ÉCRIT ne suffit pas, il faut garder celle qui **OUVRE LA PORTE** (cas `meOpen` → caméra) ; tout module inliné hors bloc `BUILD:APP` doit écouter `passio:app-ready` et y remettre ses compteurs à zéro. ⚠️ **`js/first-run.js` doit être chargé AVANT le bloc `BUILD:APP`** dans `index.html` : `app-09` lance `boot()` dans une microtâche qui part dès que la pile se vide, donc avant l'exécution du script suivant — placé après, le module n'est pas encore évalué quand `boot()` le cherche.
Convention de test : une suite qui démarre d'un appareil VIERGE et attend la landing historique pose `poserGateSansPremiereVisite(page)` (`tests/e2e/gate-helper.js`) et garde TOUTES ses assertions. Verrou : `tests/e2e/first-run.spec.js` (38).
**Se connecter à un compte DÉJÀ créé (2026-09-02)** — sans landing, le formulaire n'est plus à l'écran, et un appareil neuf/vidé/déconnecté fait passer un inscrit pour un visiteur. Trois portes : le lien de la carte de bienvenue, l'entrée « Compte » des Paramètres (libellé réécrit par `majSectionCompte()` à chaque ouverture — le panneau est du balisage STATIQUE, et tout ce qui suppose un compte y est masqué pour un visiteur), et toute déconnexion volontaire. ⚠️ `doLogout('signin')` pose l'intention `passio_auth_intent_v1` **APRÈS** `purgeAccountScopedData` (clé d'APPAREIL hors `ACCOUNT_SCOPED_KEYS`, HORODATÉE — TTL 10 min, sinon un « mur de connexion » resurgit des jours plus tard) ; `boot()` la consomme au tout début et l'applique **APRÈS** `entreeDirecte()`, jamais avant : c'est `entreeDirecte()` qui CONSTRUIT le mode invité (classe racine, contenu public, bienvenue), la sauter rendait un fil à moitié bâti derrière « ← Continuer à explorer », sans une erreur. Une session survivante + une intention = déconnexion inachevée : on lit `{ error }` de `signOut` (le SDK ne lève pas), `purgerJetonAuthLocal()` ferme la session CÔTÉ APPAREIL (le jeton `sb-<ref>-auth-token` EST la session pour le SDK, et `ACCOUNT_SCOPED_KEYS` ne le connaît pas), puis on RECHARGE — la purge ne vide pas la MÉMOIRE, et `saveConversations` n'a pas de garde `_accountPurged` : poursuivre sans recharger réinstallerait les messages privés du compte quitté pour le suivant. Aucun second système d'auth : `openAuthScreen` délègue à `PassioFirstRun.allerConnexion` (étape `splash`, jamais `auth`, alias mort en `display:none`). Verrou : `tests/e2e/connexion-compte-existant.spec.js` (14).
⚠️ **L'ÉTAT LOCAL APPARTIENT À UN COMPTE, JAMAIS À L'APPAREIL (2026-09-02).** Explorer sans compte puis se connecter POUSSAIT l'état de l'exploration dans `user_state` du vrai compte, via le beacon de `pagehide` (`supaSaveUserStateBeacon`), dont `onbDoAuth` levait les TROIS gardes avant son `reload`. `adopterCompteConnecte(uid)` (app-02) purge l'état local quand l'appareil adopte un compte dont il ne provient pas, aux **TROIS** entrées (`onbDoAuth` signin, `boot()`, et `onAuthStateChange` — qui, lui, PROTÈGE sans purger ni recharger : y adopter casserait les quatre suites e2e à comptes réels, donc la CI, donc le déploiement). ⚠️ **Le discriminant est un INSTANTANÉ pris à l'évaluation d'app-02, jamais une relecture** : supabase-js notifie ses abonnés PENDANT `signInWithPassword`, donc `onAuthStateChange` a déjà réécrit `passio_uid` quand la garde le consulterait — elle ne se déclenchait alors JAMAIS sur le chemin le plus courant. Sonde d'écriture sur clé JETABLE (jamais `passio_uid`, sinon une interruption désarme la garde à vie). ⚠️ **`_peutPousserEtat()` interdit toute écriture d'état** (les DEUX chemins : `supaSaveUserState` et le beacon) tant que la restauration n'est pas confirmée (`passio_restauration_requise`, persisté, levé au premier verdict RÉUSSI de `supaLoadUserState`) ou que l'état appartient à un autre compte — sans quoi une seule lecture ratée après la purge EFFACE le compte. ⚠️ `attribuerEtatLocalAuCompte` est la contrepartie : inscription et `signInAnonymously` DÉCLARENT la propriété sans purger, sinon l'onboarding en cours est jeté. ⚠️ Le profil de remplissage fabriqué par `boot()` (`allPassions()[0]` = « Musique ») porte `_parDefaut` et n'est compté NULLE PART — ni dans le verdict serveur, ni dans `restoreFeedPassions`, ni dans le repli local ; les choix du visiteur passent en TÊTE de la fusion. ⚠️ Le parcours « mot de passe oublié » ne se recharge JAMAIS en cours de route (fragment consommé, lien à usage unique) : l'adoption est déplacée au changement effectif du mot de passe, et la branche « déconnexion inachevée » de #250 porte la même exception. ⚠️ **Tester la fonction ne suffit pas** : le câblage, non couvert, pouvait être supprimé sans un seul rouge.
⚠️ Une passion du référentiel plat s'affichait « ✨ Passion » sans son nom tant que le sélecteur n'avait pas été ouvert. `js/passions-flat.js` charge désormais le référentiel **uniquement si un identifiant à l'écran n'est pas nommé par le socle embarqué**, et APRÈS l'hydratation — l'invariant « 568 Ko jamais au démarrage » (`passions-plates.spec.js` ⑤ et ⑰ bis) tient. Charger ne suffit pas : il faut invalider `_lastHtml` et `_feedDomSig` avant de repeindre.
Les quatorze pièges mesurés, le fil de découverte, le catalogue additif `SPECIALITES`/`SYNONYMES`, la migration des préférences, la propriété de l'état local et les corrections après essai réel : `docs/PREMIERE_VISITE.md`. Verrous dédiés : `tests/e2e/exploration-anonyme-vs-compte.spec.js` (12) et `tests/e2e/connexion-compte-existant.spec.js` (15).
⚠️ **Une spécialité proposée sous une passion EST une passion du référentiel plat**, avec son identifiant canonique (`["cyclisme","Vélo et cyclisme"]`) : les identifiants fabriqués (`"sport:velo"`) n'entraient pas dans `_activeFeedPassions` et le fil ne montrait que la passion PARENTE. Les intérêts du fil sont **parente PUIS spécialités** (`interetsDuVisiteur`), jamais l'une à la place de l'autre, aux DEUX points d'écriture (`appliquerPrefs` et `migrerPreferences`) ; `npm run passions:verifier` refuse un identifiant absent de `data/passions/`.

---

## 🔥 PREMIÈRE VISITE — LES PASSIONS POPULAIRES EN DIRECT : la grille suit les publications (2026-10-06)

Les 12 tuiles du panneau « Qu'est-ce qui te passionne ? » étaient une liste écrite à la main le jour du lot (`POPULAIRES`, `js/first-run.js`) : Musique, Sport, Cuisine, Voyage en tête. Mesuré le 2026-10-06 sur 90 jours de publications VISIBLES d'un visiteur : Yoga 8 (2 auteurs), Podcast 2, puis Musculation, Photo, Voyage, Tech, Cuisine — et rien en Musique, Sport ni Art, trois des quatre premières tuiles. Un visiteur qui coche ce qu'on lui montre en premier arrivait sur un fil sans une publication de sa passion.

**Ce qui change** : les passions où des gens PUBLIENT passent en tête (`classerPopulaires` : d'abord le nombre de PERSONNES qui publient, puis le nombre de publications, puis la plus récente). La liste écrite COMPLÈTE, elle ne disparaît jamais : au plus 8 tuiles vivantes (`POPULAIRES_VIVANTES_MAX`), donc au moins 4 grands domaines toujours là, et sans réponse — base vide, refus, hors ligne, SDK absent — la grille est celle d'avant, à l'identique.
- **La lecture est celle du fil invité** : `posts`, trois colonnes (`passion_id, author_id, created_at`), 90 jours, 300 lignes au plus, clé anon — mêmes policies, donc la publication d'un compte privé n'y compte pas (le visiteur ne la verrait pas). Aucune écriture, aucun socket.
- **Quand** : différée de 1,5 s après la pose de la carte de bienvenue (pour que les tuiles ne se réordonnent pas sous le doigt), sinon à l'ouverture du panneau ; une seule en vol, gardée pour la page ; sans client réel (`window._supaReal`), rien — la prochaine ouverture réessaie, jamais en boucle. `{ error }` est LU et journalisé (`journal("populaires")`) : le SDK ne lève pas sur un refus.
- **Une passion précise du référentiel** (« Musculation ») n'est peinte qu'avec son libellé : tant que le référentiel n'est pas chargé, sa tuile attend (`assurerMetasPopulaires` le charge puis repeint) — jamais une tuile « Passion ✨ ». Retenue, elle est mémorisée dans `_refVues` comme un résultat de recherche : validée, elle atteint le fil (`_activeFeedPassions`).
- `_parDefaut` (profil de remplissage) et tout identifiant réservé `_…` ne sont une passion nulle part — ni ici.

⚠️ **LES SUITES VISITEUR NE LE VOIENT PAS, ET C'EST VOULU** : `bootVisiteur` coupe tout ce qui contient « supabase » — le SDK local compris (`js/vendor/supabase-js-…`) —, donc `_supaReal` reste faux et la grille reste la liste écrite : les 56 cas de `first-run.spec.js` et `premiere-visite-referentiel.spec.js` qui cliquent « moto » ou « musique » ne dépendent pas de la production. Le banc dédié, `tests/e2e/populaires-vivantes.spec.js` (6), charge le VRAI client et sert la lecture par une route posée APRÈS `sansDonneesDistantes`. Mutations éprouvées : plafond de 8 retiré, classement par publications avant les personnes, vivantes plus en tête — chacune rougit ; la mémorisation `_refVues` retirée ne rougit pas (au clic, le référentiel est chargé), c'est dit dans l'en-tête du banc.

## 🖥️ L'ANCIENNE LANDING REVENAIT SUR UN ORDINATEUR — compte connu, ni session ni état local (2026-10-13)

Capture de Benjamin (Edge, Windows) : `passio-app.netlify.app` ouvrait le pitch d'avant la première visite, coiffé du bandeau rouge « Session expirée ». L'appareil portait l'uuid d'un compte connecté autrefois (`passio_uid`) et un jeton SDK périmé, mais **aucun état onboardé** : `compteExistant()` (first-run) refusait l'entrée invitée, `entrerEnSessionExpiree()` (qui exige `state.onboarded`) aussi, et `boot()` retombait sur `showLanding()`.
Remède : `sortirCompteSansSession()` (app-08), appelée juste avant `showLanding()` — elle termine la déconnexion que la session morte a commencée, comme le bouton « Se reconnecter » (`doLogout("signin")`) : purge des clés de compte et du jeton, intention `signin`, rechargement → fil invité + écran de connexion. **Jamais** sur un état onboardé (UXO-02 le garde, en lecture), jamais quand `getSession()` a dépassé son délai (la session peut arriver), jamais pendant une adoption (`passio_restauration_requise`), une seule fois par onglet.
Verrou : `tests/e2e/compte-sans-session-landing.spec.js` (3) — réinjection faite : sans l'appel, ① rougit.

## 🔞 LA PORTE D'ÂGE AVALAIT LA CRÉATION D'ACTIVITÉ — la saisie perdue, rien publié (2026-10-23)

**Vécu** : un compte neuf (inscrit à 19:22, Android/Chrome) remplit « Créer une activité » et tape
« Publier l'activité » à 19:38:19. Télémétrie : `admission_porte` (statut `undeclared`, ctx
`activite`) → « Valider » → `admission_declaree` **admis** → `ui_close` → **aucun POST `events`**,
aucune ligne `client_errors`. L'activité n'existe nulle part.

**Cause** : `requireAdmission` ouvrait la question d'âge par `openModal`, qui **n'empile pas** : elle
REMPLAÇAIT le formulaire (déjà dans la modale). « Valider » fermait la modale et rendait `true` à
personne — `submitEvent` était sorti depuis longtemps. Même défaut, sans perte de saisie, sur
« Je viens » (`setEventRsvp`). Invisible en test : le cas « année jamais déclarée » appelait
`requireAdmission` seul, jamais depuis un formulaire.

**Correctif** : `requireAdmission(ctx, reprise)`. La porte met les NŒUDS de la modale de côté
(`admissionMettreDeCote` — valeurs, photo, rangement UI-6A0 compris) ; après validation
`admissionReprendre` les remet en place et rejoue l'action. Un mineur ne rejoue rien. Verrous :
deux cas de `tests/e2e/admission-18-plus.spec.js` (réinjection : rouge sans la reprise).

**Règle** : une porte qui s'interpose AVANT une action la rejoue après, ou dit qu'il faut recommencer
— jamais un « Merci — c'est enregistré » sur une action abandonnée.

## ➕ CRÉER UN COMPTE SE VOIT DÈS L'ARRIVÉE — carte de bienvenue et barre du haut (2026-10-23)

Retour d'essais de Benjamin avec d'autres personnes : « il manque sur la première page la possibilité de créer un compte ». Depuis la première visite, un visiteur entre dans le fil sans landing ; l'inscription ne s'offrait qu'au détour d'une action engageante (`requireAuthentication`), et la carte de bienvenue ne proposait que « Personnaliser » et « J'ai déjà un compte ». Qui VOULAIT un compte ne trouvait pas la porte.
Deux portes, toutes deux vers `PassioFirstRun.allerInscription` (aucun second système d'auth, onglet « Créer un compte » du formulaire existant) :
- **carte de bienvenue** : bouton « Créer mon compte » pleine largeur (`.fr-welcome-signup`), sous la rangée — un troisième bouton DANS la rangée en `flex: 1 1 auto` couperait les libellés ;
- **barre du haut** : pastille « Créer un compte » (`#topbarSignup`), STATIQUE dans `index.html`, affichée seulement sous `:root.passio-first-run` — elle reste là carte fermée, et un compte existant ou la première visite coupée ne la voient jamais. Télémétrie : `guest_signup_started` avec `ctx` `bienvenue` ou `topbar`.
⚠️ Mesuré à 360 px : la pastille CHEVAUCHAIT « PASSIO » (la partie gauche ne rétrécit pas). Sous 440 px, en mode visiteur, le nom et la puce Beta cèdent la place, le logo reste. Verrou : `tests/e2e/creer-compte-accueil.spec.js` (8) — dont un contrôle de non-chevauchement à 320/360/390/430 px, réinjection faite (la règle 440 px retirée → 2 rouges), et le bouton de la carte retiré → ① rouge.

## 🔞 L'ANNÉE À L'INSCRIPTION, PUIS LA PROPOSITION IRL ALLUMÉE POUR TOUS (2026-11-01)

**Ordre de Benjamin** : ouvrir la proposition IRL (`passio_irl_proposal_v1`, bouton 📍 d'une conversation privée) à tout le monde, « l'âge d'abord ».

**Le défaut qui l'interdisait** : le parcours « Première visite » (actif depuis le 2026-09-01) ne demande l'année NULLE PART. `irl_interaction_allowed` exige deux majeurs DÉCLARÉS et échoue fermé : allumé tel quel, le bouton restait invisible pour tout compte né depuis septembre. Et `irlProposalServerVerdict` refusait (`birth_year_unavailable`) dès que l'appareil n'avait pas l'année EN LOCAL, même pour un compte admis côté serveur depuis un autre appareil.

**Ce qui change** :
- `#authBirthYear` au formulaire de création (mode `signup` seulement). **Sous 18 ans, rien ne part** : la politique (§ 10) dit que l'inscription est refusée, et le message laisse corriger une faute de frappe. Ne pas confondre avec `admissionValiderAnnee`, où le compte existe déjà : son pré-filtre reste à 13 ans, et le serveur fait de l'année un refus durable.
- L'année voyage dans `user_metadata.birth_year` (`signUp` ne rend pas de session). `admissionAnneeDuCompte` (app-07) la relit à la première session et elle part par `declare_birth_year`, une fois par compte et par page. Elle n'est plus recopiée en local à cette occasion.
- La déclaration locale n'est plus une condition du verdict : le serveur reste seul juge. Un visiteur et une session expirée s'arrêtent avant le réseau (`server_unavailable`).
- `irlProposalEnabled()` : ACTIF par défaut, ne sait plus qu'enlever (`"0"`, `PASSIO_IRL_PROPOSAL_V1=false`, coupure distante — la clé était déjà dans la liste blanche).
- Politique de confidentialité §2 : l'année figure parmi les données d'inscription (version `2026-11-04`, jour de sa mise en ligne : la date affichée ne précède pas la publication).

⚠️ **Reste hors champ** : un compte créé par Google n'a pas de formulaire, donc pas d'année avant sa première action IRL (la porte d'admission la demande alors). Les comptes nés entre le 2026-09-01 et ce lot non plus : le bouton leur apparaît dès qu'ils ont déclaré leur année par la porte d'admission.

⚠️ **Relecture adversariale avant la mise en ligne (2026-11-04) : deux défauts graves, vérifiés dans le code puis corrigés.**
- **L'année de A partait sous le jeton de B, et c'est définitif.** `declare_birth_year` part avec le jeton de la SESSION, alors que `state` et `MY_UID` peuvent être ceux d'un autre compte : le rappel part au démarrage, avant l'adoption, et un lien de confirmation ouvert dans ce navigateur apporte la session de B sur l'état de A. Le serveur ne reculant jamais une date de majorité, un adulte pouvait rester classé mineur, et un compte sans âge déclaré être admis. `admissionAnneeDuCompte` est désormais la seule autorité : l'année locale ne vaut que si `_uidProprietaireEtat`, `MY_UID` et la session désignent le même compte, sinon seule compte `user_metadata`. Le défaut date de septembre ; demander l'année à tous l'aurait armé.
- **Un compte déclaré de 13 à 17 ans était créé et conservé**, alors que le § 10 dit « refusée » et « supprimé » : PASSIO aurait gardé l'e-mail et l'année d'une personne qu'il sait mineure, sans aucun chemin de suppression dans le code. D'où le refus à 18 ans à la création, sans appel à `signUp`.
- Corrigés aussi : l'année n'entre dans l'état que sur un compte créé AVEC une session (un refus laissait 2012 sur l'état du compte suivant) ; le verrou du rappel se pose après la lecture de session ; une déclaration par compte et par page au lieu de trois par démarrage et une par conversation ; l'étape « âge » est sautée quand l'année est connue ; une coupure réseau d'`irlTsFail` est un `warn` ; § 2 vrai pour un compte Google.

⚠️ **Résidus laissés, délibérément** :
- `irl_interaction_allowed` reste un oracle : tout compte connecté peut l'appeler sans plafond sur les identifiants publics, et `false` couvre « mineur », « non déclaré » et « bloqué ». Refuser sous 18 ans à la création lui retire l'essentiel de son intérêt ; le fermer demande une migration (exiger une conversation commune, patron `appel_autorise`), donc une contre-revue.
- `irlProposerEstMineur` lit `state.user.isMinor` sans le recalculer : le refus local reste prudent, et un cas de la suite IRL le fixe tel quel.
- `birthYear` et `isMinor` restent dans `_syncableState` (`user_state`, lisible par son seul propriétaire) ; `irl_proposal_guard` peut porter `reason=self_minor` ; `DENY_KEY` ne liste pas ces noms, car aucun appelant ne les envoie.

Verrous : `tests/e2e/annee-inscription.spec.js` (12, dont ③ le refus à 18 ans, ⑦ l'année d'un autre compte, ⑧ une seule déclaration, ⑨ visiteur et session expirée, ⑩ le verrou), `tests/e2e/irl-trust-safety.spec.js` (drapeau par défaut ACTIF, « 0 » coupe), `tests/e2e/admission-18-plus.spec.js`.

## 1️⃣ LA CARTE DE BIENVENUE N'A PLUS QU'UN BOUTON — celui que son message annonce (2026-11-03)

Constat en ouvrant la production comme un visiteur, à 375 px : la carte alignait QUATRE actions à poids presque égal — « Personnaliser mon expérience » (plein), « Explorer d'abord » (contour), « Créer mon compte » (contour, pleine largeur, ajouté le 2026-10-23) et « J'ai déjà un compte — me connecter » (lien). Deux étaient des DOUBLES : « Explorer d'abord » appelait `fermerBienvenue()`, exactement comme le ×, et « Créer mon compte » ouvrait l'inscription comme la pastille `#topbarSignup`, visible dès l'arrivée juste au-dessus de la carte.
Désormais, UN bouton (`.fr-welcome-cta`), et c'est celui que le message de la carte annonce :
- **nouveau venu** (« Bienvenue sur PASSIO ») → « Choisir mes passions » (ex-« Personnaliser mon expérience » : le libellé dit ce qui s'ouvre) ; lien « J'ai déjà un compte — me connecter » ;
- **passions déjà choisies** (« Tes passions sont sur cet appareil / Crée ton compte pour les garder. ») → « Créer mon compte » (`allerInscription('bienvenue')`, même `ctx` de télémétrie qu'avant) ; liens « Modifier mes passions » (`.fr-welcome-passions`) et « Me connecter ».
⚠️ **« Modifier mes passions » NE PART PAS** : la carte reste la seule porte VISIBLE vers le panneau (l'autre est l'entrée `.fr-only` des Paramètres — la leçon du 2026-09-01). **« J'ai déjà un compte » non plus** : seule porte visible, sans geste préalable, vers un compte existant (2026-09-02).
⚠️ **L'inscription n'a pas quitté la première page** : pour un nouveau venu, sa porte est la pastille de la barre du haut, et le verrou ① bis exige qu'elle soit visible EN MÊME TEMPS que la carte — sans elle, ce lot rouvrirait le défaut du 2026-10-23.
⚠️ Les liens partagent une rangée `.fr-welcome-liens` qui PASSE À LA LIGNE : à 320 px, « Modifier mes passions » et « Me connecter » s'empilent au lieu de se couper (mesuré par ① ter). Cibles de 44 px tenues par la boîte de chaque lien. CSS mort retiré avec son émetteur : `.fr-welcome-signup`, `.fr-welcome-cta { min-width: 60% }`. `styles.css` porte 61 lignes en LF seul (8750–8810) au milieu de ses CRLF : un outil d'édition qui normalise les fins de ligne les convertit en silence — comparer le diff à l'octet avant de committer.
Verrous : `tests/e2e/first-run.spec.js` (« une seule action principale… » compte les `.btn` de la carte — un bouton réintroduit sous un autre nom rougit ; carte « passions choisies » mise à jour) et `tests/e2e/creer-compte-accueil.spec.js` (① réécrit, ① bis, ① ter à 320 et 390 px). **Réinjection** : un second `.btn` (« Plus tard », libellé SANS apostrophe — la première tentative cassait la syntaxe du module et rougissait pour une autre raison) remis dans la carte → 3 rouges (les deux comptes de `.btn` et ①), le témoin « elle s'affiche… » restant vert.

## ➖ LE BOUTON « CRÉER UN COMPTE » QUITTE LA BARRE DU HAUT (2026-11-04)

Demande de Benjamin : « supprime créer mon compte en haut, il y est déjà une fois dans le fil ». `#topbarSignup` et son style sont retirés, ainsi que la règle qui masquait le nom et la puce Beta du visiteur sous 440 px : elle n'existait que pour lui faire de la place.
⚠️ **Ce qui reste comme porte** : « Créer mon compte » sur la carte du fil, seulement si des passions sont déjà choisies ; la fenêtre d'une action engageante (like, commentaire…) ; l'onglet du formulaire ouvert par « J'ai déjà un compte ». **Le nouveau venu n'a plus de bouton d'inscription direct à l'arrivée** : c'est un choix de Benjamin, qui revient sur le verrou ① bis du 2026-11-03. Verrou : `tests/e2e/creer-compte-accueil.spec.js`.

## 🔔 UXO-11 — « MISE À JOUR DISPONIBLE » AU TOUT PREMIER ÉCRAN : le worker annonçait sa première installation (2026-11-04)

Relevé par l'audit de septembre (UXO-11, P3, confirmé, jamais corrigé), retrouvé en contrôlant la carte de bienvenue en production : sur un navigateur vierge (worker, caches et stockage vidés), « ✨ Mise à jour disponible — recharge pour l'appliquer » paraissait 0,85 s après l'ouverture. Rien à mettre à jour, et 3 s de bruit sur le premier écran d'un nouveau visiteur.
Cause : `sw.js` postait `SW_UPDATED` à CHAQUE `activate`, installation initiale comprise, et `app-09` en fait un toast sans condition. `pwa-detect.js` portait déjà la garde pour le RECHARGEMENT (`hadController`), pas pour le toast. Correctif à la SOURCE : le worker n'annonce que s'il trouve le cache d'une version précédente (`passio-v*` différent de `CACHE`). Le cache, et non une variable posée dans `install` : le navigateur peut arrêter le worker entre les deux événements.
⚠️ **PAS DE GARDE CÔTÉ PAGE, contrairement à ce que proposait l'audit.** Une page ouverte sans contrôleur (une première visite encore ouverte au moment d'un déploiement) ne recharge pas toute seule : pour elle, ce toast est la seule façon d'apprendre la mise à jour. Le filtrer sur `navigator.serviceWorker.controller` l'aurait laissée sur l'ancienne version, en silence (② le mesure).
⚠️ **LE PRÉFIXE COMPTE** : le centre de pilotage écrit `passio-pilotage-*` sur la même origine. « N'importe quel autre cache » aurait déclenché l'annonce sur un appareil passé par `/pilotage/` (③). Le worker de l'application continue d'effacer ce cache à chaque activation : comportement existant, hors de ce lot.
⚠️ **UN CHANGEMENT DE `sw.js` SEUL NE CHANGE PAS LE NOM DU CACHE** (mesuré : même `buildId` que la production avant ce lot). Le navigateur réinstalle bien le worker, ses octets ayant changé, mais il ne trouve aucun « ancien cache » : pas d'annonce, et c'est juste, l'application n'a pas changé. Les pages contrôlées rechargent quand même, par `controllerchange`.
⚠️ **UN TOAST VIT 3 s, `bootVisiteur` EN ATTEND 3,2** : lire l'écran à la fin du démarrage serait vert sur le code défectueux. La sonde compte les toasts au vol, par un `MutationObserver` posé en tête de document.
Verrou : `tests/e2e/pwa-premiere-installation.spec.js` (3), le VRAI worker dans un contexte vierge. **Réinjection** : ancien défaut → ① et ③ rouges ; préfixe retiré → ③ rouge ; message supprimé → ② rouge (c'est le témoin : sans lui, une sonde cassée rendrait ① vert). Contrôle ponctuel hors suite, visiteur déjà installé avec deux workers réels (`register('./sw.js?maj=1')`) : la page recharge seule et l'ancien cache disparaît.
⚠️ **Le rouge de CI de cette PR n'était pas ce lot** : `compte-suspendu.spec.js` était la seule des sept suites passant de « Créer un compte » à l'onglet de connexion à ne pas attendre `#authTabSignup.active`, alors qu'`exitLandingAsAuth` repose l'onglet 50 ms après le clic. Sous la charge de la CI, son clic passait avant le minuteur (« Choisis un nom d'utilisateur » au lieu du refus). Mesuré : 50/50 vert en local avec et sans ce correctif ; minuteur élargi à 600 ms → même message que la CI, et vert une fois l'attente ajoutée.

## 🔗 LE NOUVEAU VENU RETROUVE UNE PORTE D'INSCRIPTION — un lien sur la carte (2026-11-04)

Retirer le bouton de la barre du haut (fiche ➖) reposait sur « il y est déjà une fois dans le fil » : ce n'était vrai que si des passions étaient déjà choisies, depuis la carte à un seul bouton du 2026-11-03. Un nouveau venu n'avait donc plus aucune porte d'inscription visible à l'arrivée, le défaut même des essais du 2026-10-23. Benjamin tranche le jour même : un LIEN « Créer un compte » (`.fr-welcome-signup`, `allerInscription('bienvenue')`, même `ctx` de télémétrie que le bouton) à côté de « J'ai déjà un compte ». La barre du haut reste vide.
⚠️ **UN LIEN, JAMAIS UN BOUTON** : la carte reste à une seule action principale, et le compte des `.btn` le verrouille. Quand des passions sont déjà choisies, le lien n'existe pas : « Créer mon compte » y est déjà le bouton.
⚠️ **« J'ai déjà un compte — me connecter » DEVIENT « J'ai déjà un compte » sur la carte** : le libellé long ne tenait pas sur la rangée. Mesuré à 375 px : 110 + 20 + 127 = 257 px dans une rangée de 280 px, sur une ligne, sans que la carte grandisse ; à 320 px les deux liens s'empilent. C'est la paire de mots du gate d'action engageante ; l'entrée des Paramètres garde le libellé long.
⚠️ **UN `PASSIO_PORT` CHOISI À LA MAIN N'EST PAS UN PORT LIBRE.** Une autre session servait son propre worktree sur 8097 : `reuseExistingServer` a fait mesurer à cette suite SES fichiers, soit quatre rouges identiques avec et sans le lien. Lire ce que sert le port (`curl …/js/first-run.js`) avant de croire un résultat, surtout un résultat qui ne change pas entre deux variantes.
Verrous : `tests/e2e/creer-compte-accueil.spec.js` (① bis, le geste complet jusqu'au formulaire ; ① quater, les deux états de la carte à 320 et 390 px) et `tests/e2e/first-run.spec.js` (« une seule action principale… »). **Réinjection** : lien retiré → 4 rouges ; lien changé en bouton → 2 rouges ; le témoin « elle s'affiche… » reste vert.

## ↩️ ROUVRIR UNE MODALE PENDANT LE RETOUR DE FERMETURE NE SORT PLUS DE L'APPLICATION — un seul geste d'historique à la fois (2026-11-08)

**Le défaut** (trouvé par #759, consigné « NON corrigé » au n° 1 de la fiche 🧪 de `docs/journal/telemetrie-pilotage-sentinelle.md`) : `closeModal()` reprend l'entrée de la modale par un `history.back()` ASYNCHRONE. Une écriture faite avant qu'il atterrisse ne l'arrête pas : le moteur atterrit quand même sur l'entrée d'écran, sous la modale rouverte entre-temps, avec `_navOverlayDepth` à 1. Le `closeModal(); openModal()` suivant (le remplacement courant, `openModal` n'empile pas) prenait la branche `replaceState` et **réécrivait l'entrée d'ÉCRAN** ; la fermeture d'après reculait hors de l'application — `about:blank` en test, le site d'origine pour un utilisateur. Fenêtre : ~2 ms sur Chromium, **30 à 90 ms sur WebKit**, donc à portée d'un `closeModal(); setTimeout(…, 200)` sur un iPhone occupé.

**La règle : UN SEUL GESTE D'HISTORIQUE À LA FOIS** (`js/app-02-state-utils.js`, en-tête ③ du bloc historique). Pendant qu'un retour lancé par nous est en vol (`_navExpectingBack`, 0 ou 1), toute écriture — ouverture d'overlay (`pushOverlayHistory`, `pushOverlayToHistory`), fermeture (`releaseOverlayHistory`), entrée d'écran de `goTo` — est REPORTÉE (`_navReporterSiEnVol`) et rejouée à l'atterrissage, sur l'état réel de la pile. **Seul l'affichage n'attend pas** : la modale s'ouvre tout de suite, seule son entrée d'historique attend.

⚠️ **Le filet appartient à SON retour.** L'ancien filet (400 ms, jamais annulé) désarmait le retour SUIVANT : son `popstate` passait pour un geste de la personne et refermait ce qui était ouvert. Le filet est désormais posé par retour (`_navFiletRetour`, 1 500 ms, large exprès) et annulé à l'atterrissage (`_navRetourAtterri`).
⚠️ **Le compte ne suffit jamais pour réécrire.** `pushOverlayHistory` ne remplace l'entrée courante que si elle est À NOUS (`_sommetEstOverlay()`, `history.state.passioOverlay`) ; sinon il remet le compte à zéro et pousse. Un compte faux ne peut plus coûter l'entrée d'écran.
⚠️ **Ouvert puis refermé pendant le même vol = rien.** Les deux gestes reportés s'annulent au lieu de coûter une écriture et un retour de plus.

Verrous : `tests/e2e/historique-retour-en-vol.spec.js` (13 cas, dans `SUITES_WEBKIT`) — son journal rejoue la suite du geste JUSTE APRÈS le `history.back()` (`apresRetour`), donc en vol à coup sûr sur les deux moteurs. Le contournement posé dans `first-run.spec.js` (« attendre que le retour de fermeture ait atterri ») est retiré : le test du gate ne dépend plus de l'historique.

## 🔒 LA PREMIÈRE VISITE NE PARLE PLUS QU'À PASSIO — police et images d'illustration servies par nous (2026-11-08)

`index.html`, `styles.css` (fin), `fonts/`, `netlify/edge-functions/demo.js`, `imageDemo` (app-01), `js/legal-textes.js` §6. Audit de sécurité du 06/11, G-03 : une première visite sans compte contactait Google Fonts et Unsplash avant tout choix, et des replis picsum.photos et loremflickr.com que la politique ne nommait pas.

- **Manrope** est servie par PASSIO : deux sous-ensembles woff2 (latin, latin étendu), police variable 600 à 800, licence OFL dans `fonts/OFL.txt`. Copiée par `scripts/build.js` (étape 8 bis). Google Fonts ne reste qu'une police **choisie dans l'éditeur de texte** (app-04) : la CSP le garde, la politique le dit ainsi.
- **Images d'illustration** : `/demo/u/<identifiant>/<format>`, une Edge Function qui va chercher l'image chez Unsplash **sans rien relayer du visiteur**. Un simple relais Netlify transmet l'adresse IP dans `X-Forwarded-For` : il ne réglait rien.
- **Replis tiers retirés** : une photo qui ne charge pas laisse le dégradé ou l'emoji, plus jamais une photo au hasard chez un tiers.
- **Vidéos d'exemple** : toujours chez Pexels, nommé au §6. Les servir demande les requêtes par plage d'iOS (voir `media.js`) : non fait.

⚠️ **LA LISTE DES IMAGES EST FERMÉE.** Un identifiant Unsplash ajouté au code doit l'être aussi dans `IDS` de `demo.js`, sinon l'image ne s'affiche pas (404, sans lecture d'origine). Le banc `tests/unit/demo-edge.test.mjs` ⑧ échoue dans les deux sens.

⚠️ **EN LOCAL, `/demo/*` N'EXISTE PAS** : `npm run serve` ne lance pas les Edge Functions. Les exemples y montrent le dégradé ; c'est normal.

Version de la politique : 2026-11-08. Verrous : `politique-tiers-appeles.spec.js` ①bis, `demo-edge.test.mjs`.

## 📱 INSCRIPTION SUR iPHONE — trois frictions au moment de créer son compte (2026-11-09)

`index.html` (écran d'auth), `styles.css` (`label.field > span`, `.fr-grid`, `.fr-specs`, `.fr-panel-footer`), `js/first-run.js` (`ouvrirAuth`). Mesuré sur iPhone, à l'instant où le visiteur décide de s'inscrire.

- **La case de consentement est JUSTE AU-DESSUS de Google** (`#authConsentWrap` + son écho `#authConsentRefus`, avant `#authGoogleBloc`). 3 inscriptions sur 4 passent par Google depuis octobre ; la case vivait ~640 px plus bas, le premier toucher était REFUSÉ et le refus défilait vers la case — Google sortait de l'écran. Mesuré après : case 356-428 / Google 440-487 sur 390 × 664 ; 372-462 / 474-521 sur 320 × 568. Toujours UNE case, en création seulement (`switchAuthTab`, `display: flex`) ; le formulaire e-mail, en dessous, exige la même, et `_amenerConsentementAuxYeux` reste le filet de ses refus (la case est alors HORS champ, vers le haut).
- **Capitales espacées : l'intitulé seulement** (`label.field > span:first-child`). Posées sur toute `> span`, elles prenaient les aides du nom et de l'année, les 164 caractères du consentement et ceux de la modale `consentRequisCase`. Inventaire fait (`index.html` et `js/`) : dans chaque `label.field`, l'intitulé est TOUJOURS le premier enfant ; une case à cocher passe son `input` d'abord, donc son texte n'est plus en capitales.
- **La bulle `.fr-tip` ne survit plus à l'inscription** : `ouvrirAuth` appelle `fermerBulle()` (sans « abandon ») — même geste que `surNavigation`. `ecranOccupe()` empêchait d'en POSER une, rien ne retirait celle déjà posée (9000 contre 50 pour `#onboarding`, elle couvrait les onglets). Au retour, `retourExploration` → `goTo("feed")` laisse le planificateur décider.
- **« Voir mon fil » reste à l'écran** : pied de panneau COLLANT, et un SEUL défilement — la feuille. `.fr-grid` (44vh) et `.fr-specs` (26vh) ont perdu leur défilement propre : trois défilements imbriqués sur iPhone SE. Avant : 564-612 → 712-760 px après un choix (390 × 664), hors écran dès l'ouverture sur 320 × 568 ; après : 536-584 et 440-488, à l'ouverture comme après trois choix.
  ⚠️ **`bottom` NÉGATIF, voulu** : un `sticky` se cale sur la boîte de CONTENU du conteneur qui défile, padding déduit (mesuré : 24 px sous Chromium). Avec `bottom: 0`, une bande de 24 px laissait les tuiles défiler, visibles, sous les boutons. Le pied descend de `--fr-pied-bas`, porte ce padding lui-même (safe area comprise), opaque, et la marge négative rend au flux sa place. **`--fr-pied-bas` RECOPIE le `padding-bottom` de `.modal`** : changer l'un, c'est changer l'autre.

Verrou : `tests/e2e/inscription-frictions-iphone.spec.js` (7), en hauteurs UTILES Safari (390 × 664, 320 × 568), par les gestes. Réinjection : case remise sous le formulaire → ① rouge (×2) ; capitales sur toute `> span` → ① ter rouge ; `fermerBulle()` retiré → ② rouge ; pied statique → ③ rouge (×2, 725 et 704 px) ; défilements imbriqués rendus → ③ rouge ; `bottom: 0` → ③ rouge (bande de 24 px).

**Relecture adverse du même jour — deux défauts introduits par le déplacement de la case, refermés :**
- **Un INVITÉ perdait Google sous le pli** : l'annonce `#authInvite` (« Léa t'invite… », 104 à 123 px)
  + la case remontée poussaient Google à 611–658 px pour 568 (iPhone SE) et 558–605 pour 553 (iPhone 8
  sous Safari) ; sur main il était visible. L'annonce vit maintenant **sous Google, au-dessus du
  formulaire e-mail** : elle ne vaut accord QUE pour le chemin e-mail (`invitationPourInscription`, qui
  ne lit que `display:block` + `data-de`) ; le chemin Google redemande « Suivre … ? » au retour (⑥ de la
  fiche 👋 de `partage-liens-invitation.md`). Elle se lit donc là où elle engage.
- **Cocher faisait sauter Google sous le doigt** : l'écho `#authConsentRefus` vit désormais ENTRE la case
  et Google ; l'effondrer au cochage remontait Google de 56 à 74 px et le toucher suivant tombait sur
  « Nom d'utilisateur ». Cocher le rend `visibility: hidden` (sa place reste) ; `_majRefusConsentement`
  (bascule d'onglet, nouveau refus) le replie ou le remontre pour de bon. `capacite-sans-investir` ②
  quater mesure désormais la VISIBILITÉ (display ET visibility).
- ⚠️ **Non mesuré sous WebKit** : le pied collant à `bottom` négatif est mesuré sous Chromium seulement
  (WebKit indisponible dans le bac de ce lot). À contrôler sur iPhone réel ou `PASSIO_WEBKIT=1`.
Verrous ajoutés : `inscription-frictions-iphone.spec.js` ① quater (invité, 320 × 568 et 375 × 553) et
① quinquies (refus → case → Google n'a pas bougé), chacun rouge en réinjection.

## 🔐 UNE SESSION QUI FINIT AILLEURS NE DÉTRUIT RIEN ICI — déconnexion locale, SIGNED_OUT écouté, bandeau qui ne purge plus (2026-11-10)

Deux défauts de l'audit de stabilisation du 10/11 (ETAT-02, ETAT-06), revérifiés dans le code et dans le SDK embarqué.
Verrou : `tests/e2e/session-fin-a-distance.spec.js` (①–⑤), rouge par mutation sur `app-02` (① ④) et `app-08` (② ③ ⑤).

**ETAT-02.** `doLogout` appelait `supa.auth.signOut()` sans argument ; dans supabase-js 2.116, `_signOut` vaut alors
`scope: "global"` : se déconnecter de l'ordinateur révoquait la session du téléphone. Là-bas, au premier rafraîchissement
refusé avec un jeton expiré, le SDK retire la session et émet `SIGNED_OUT` — que personne n'écoutait quand le démarrage
avait trouvé une session (R19 : `onAuthStateChange` n'est enregistré que dans la branche « sans session »). L'écran restait
« connecté », les lectures « de moi » rendaient vide, les écritures partaient en 401.
⚠️ **Déconnexion = cet appareil.** `signOut({ scope: "local" })` dans `doLogout` et dans la branche « déconnexion
inachevée » de `boot()`. Seule la suppression de compte garde la portée globale.
⚠️ **`_ecouterFinDeSession()` (app-08)**, appelé par la branche « session trouvée » : sur `SIGNED_OUT`, par
`setTimeout(…, 0)` (verrou auth), pose le mode « session expirée » et son bandeau — jamais une purge. Pas pendant un
rechargement annoncé (`rechargementImminent`), une suppression de compte, ni pour un visiteur.

**ETAT-06.** Le bouton du bandeau ROUGE « Session expirée » (sonde 401) appelait `doLogout("signin")`, donc
`purgeAccountScopedData` : file des messages, publications à reprendre, état non synchronisé — ce que le mode « session
expirée » promet de garder. Il fait désormais ce que fait le bandeau orange : mode posé, `reconnecterSession()`
(rafraîchissement d'abord, puis l'écran de connexion), sans purge. Un AUTRE compte qui se connecte reste adopté et purgé
par le démarrage (`adopterCompteConnecte`).

**Ce que ce lot ne fait pas.** Au démarrage suivant d'une session perdue, `entrerEnSessionExpiree()` exige toujours un jeton
SDK persisté (que le SDK vient de retirer) : l'appareil peut encore retomber sur l'ancienne landing. `session-expiree.spec.js`
② fige ce comportement ; le changer touche l'ordre de démarrage de tous les bancs — lot à part.

## 🌍 UN COMPTE NEUF NAÎT PUBLIC — décision du 2026-11-12, les comptes existants inchangés (2026-11-12)

`_confidentialiteDeLaLigneMinimale` (app-08). Décision de Benjamin le 12/11 (audit de stabilisation, STAB-04) : une
ligne `profiles` NEUVE, sans choix privé exprimé, naît **publique**. Mesuré en production le 10/11 : 9 profils sur 13
privés, dont 7 des 8 créés depuis septembre sans l'avoir choisi ; un visiteur ne lisait qu'une publication réelle.

⚠️ **Ce qui ne change pas, et c'était le cœur du P0 du 31/08.** La valeur ne sert qu'à l'INSERT d'une ligne absente
(`_insertProfilMinimalSiAbsent`, insert-only, conflit de clé = « elle existe ») : une ligne existante n'est jamais
réécrite, un compte privé ne redevient jamais public tout seul, et `supaSavePublicProfile` n'écrit toujours
`is_private` que sur une preuve de choix. Un `isPrivate === true` local est respecté à la création.
⚠️ **Les comptes existants ne sont PAS basculés** : passer un compte privé en public sans son geste serait l'écrasement
même que la règle du 31/08 interdit. Verrous : `profil-identite-serveur-autoritaire` ① ⑦ ⑦ bis (rouges sur l'ancienne
règle) et ⑦ ter ; trois cas qui partaient de « la ligne neuve naît privée » partent désormais d'une ligne serveur privée
explicite (`profil-confidentialite-interface`, `profil-trois-autorites` ⑤ bis).

## 🧪 FIXTURES À COMPTES RÉELS — reprise bornée des429 et adhésion vérifiée (2026-11-17)

La préparation des comptes de test conservait seulement le message d'un refus Auth : un HTTP429
échouait immédiatement. `creerCompteE2E` garde désormais le statut et reprend ce seul refus au plus
trois fois (1, 3 puis6secondes), avec le même compte confirmé par l'API admin et le même jeton.
Les autres refus, le transport incertain et l'absence de session restent des échecs. Avant de
mémoriser la connexion, l'UID doit être celui créé et le bearer doit être présent.

La préparation IRL pouvait également réinsérer une adhésion déjà créée. Le seul INSERT de fixture
`conv_members` utilise maintenant `ignore-duplicates` sur `(conv_id,user_id)`, puis relit l'unique
couple exact sous le même JWT. Un409, un403 ou une ligne invisible/divergente reste rouge. Le
transport réel de cette suite renvoie `{status,body}` ; le helper lit `body`, pas `Response.json()`.
Les unités exercent ce transport réel dans une VM avec un fetch synthétique.

Verrous : `tests/unit/fixtures-comptes-reels.test.mjs` et `verrou-comptes-reels.test.mjs`.
Les barrières production, la sérialisation des comptes réels, les quotas, le captcha et les
assertions de majorité/blocage/RLS ne sont pas modifiés. Ce lot ne prouve pas le débit commercial
d'inscription : la CI hébergée reste nécessaire avant livraison.

### Première adhésion : lecture préalable et INSERT simple (2026-11-17)

La CI de cette PR a ensuite refusé la première adhésion du créateur en403. La
lecture du catalogue en production, explicitement en transaction de lecture seule,
confirme que la création de conversation n'ajoute pas son membre : la policy INSERT
autorise le créateur, mais SELECT exige une adhésion existante. PostgreSQL vérifie
également SELECT sur la ligne proposée quand `ON CONFLICT DO NOTHING` désigne un
index explicite. `on_conflict=conv_id,user_id` ne convient donc pas au premier membre.
Il s'agit d'un mécanisme reproduit localement avec le transport réel et des réponses
synthétiques ; aucune donnée utilisateur n'a été lue pour attribuer le refus historique.

`assurerMembreE2E` lit maintenant d'abord le couple exact sous le JWT de l'acteur.
S'il est déjà prouvé, aucune écriture ne part. S'il manque, le helper suit le produit
`supaCreateConversation` : INSERT simple `return=minimal`, puis relecture exacte sous
le même JWT. Aucun conflit, refus403/409/429 ou transport ambigu n'est récupéré ; une
course qui rend409 reste rouge, même si un tiers a créé la ligne entre-temps.
Lectures refusées, malformées, multiples ou divergentes restent également rouges.

Les unités conservent les quatre tests Auth et les cinq tests du verrou, et exercent
les neuf cas d'adhésion via les vrais helpers et l'adaptateur IRL `{status,body}` en VM.
Les assertions majorité/blocage/RLS, la cadence, les quotas et le backend sont inchangés.
Risque critique de gouvernance des fixtures privilégiées ; implémentation Codex,
contre-revue Root et CI hébergée requises avant livraison. Centre/Sentinelle : les
contrôles GitHub existants suffisent, aucun nouvel événement ni automatisme.

## 🧭 PARCOURS DU NOUVEL INSCRIT — cinq frictions retirées avant les premiers testeurs (2026-11-20)

Demande de Benjamin : relire le parcours d'un nouveau venu, du lien jusqu'au premier geste, et retirer les frictions avant d'inviter des testeurs. Parcours refait à 390 × 664 (hauteur utile d'un iPhone sous Safari), en visiteur, sur le code de `main` servi en local.

**Mesuré en production le 20/11, au canal ① (lecture seule).**
- **Comptes.** 13 comptes hors comptes de test de Benjamin, dont **10 nés par le formulaire e-mail** et 3 par Google : le « 3 sur 4 par Google » de la fiche 📱 du 09/11 ne tient pas sur l'ensemble. 2 inscriptions e-mail sur 10 n'ont jamais été confirmées, sans aucun renvoi demandé ; 9 des confirmées l'ont été en moins de 10 minutes. 7 comptes sur 13 n'ont fait aucun geste (publication, commentaire, abonnement, inscription à une activité, message).
- **Lien de confirmation.** Après une période à 24 h commencée le 2026-11-21, le délai est revenu à **une heure** le 2026-12-23 (« Validité des liens », plus bas).
- **Télémétrie.** Les 11 « visiteurs » des trois derniers jours ont l'allure d'un trafic automatisé (6 appareils Windows en 90 s, des sessions de 0 à 13 s, aucun lien d'origine, aucun geste) : la télémétrie récente ne dit rien d'un parcours humain.

**Ce qui change**
- **① Le clavier ne s'ouvre plus tout seul au choix des passions.** `ouvrirPersonnalisation` posait le focus dans la recherche 60 ms après le toucher, et sur un téléphone le clavier recouvrait la grille et « Voir mon fil ». Le focus n'est posé qu'avec un pointeur fin (`pointeurFin`, qui délègue à `_pointeurFin` d'app-04, la règle du champ de commentaire). Le poste de travail garde son raccourci.
- **② Un message à la fois après « Voir mon fil ».** Le toast « Ton fil est à toi » (3 s), la note « Gardées sur cet appareil » et la bulle « Un Fil construit autour de tes passions » (700 ms) arrivaient ensemble, le toast posé sur la rangée « Ne plus afficher / Compris ».
  - Quand la note se pose À L'ÉCRAN (`aLEcran`), le toast se tait.
  - Sinon (note déjà vue, ou posée au-dessus du pli d'un fil défilé), `planifierTour(delaiMs)` attend la fin du toast, mesurée par `dureeToast` d'app-02.
  - **Une échéance posée n'est jamais avancée** (`_tourEcheance`) : le retour au fil replanifiait l'accueil, qui rappelait `planifierTour()` à 700 ms, sous le toast.
  - Une bulle restée sous le panneau est retirée à la validation (`fermerBulle()`, comme `surNavigation`).
  - Les Paramètres ouverts bloquent la pose d'une bulle (`ecranOccupe`).
- **③ La note « Gardées sur cet appareil » tient en deux lignes.** À 390 px, texte, bouton et × passaient chacun sur leur ligne (124 px, le × seul en bas à gauche). Le × sort du flux, à droite et centré : 69 px. La modification est faite en CRLF, octet par octet.
- **④ Un lien reçu par e-mail qui n'ouvre rien dit pourquoi.** Supabase revient avec `#error=access_denied&error_code=otp_expired&error_description=…`, ou en paramètres de requête, pour un lien périmé, déjà utilisé (un antivirus de messagerie qui le prévisite suffit) ou refusé. Rien ne le lisait : la personne retombait sur le fil en visiteur, sans un mot.
  - `lireRefusLienAuth` (app-02) le relève en tête de `boot()`. `nettoyerRefusLienAuth` le retire de l'adresse.
  - Pour un visiteur, une fois l'entrée invitée construite (même règle d'ordre que l'intention de connexion), `montrerRefusLienAuth` ouvre la connexion (`openAuthScreen(mode, ctx)`, contexte `lien_refuse`).
  - **Le message ne présume rien de l'état du compte** : la même adresse de retour sert à la confirmation, au nouveau mot de passe et à Google. Il nomme les trois sorties : se connecter, « Mot de passe oublié ? », se renvoyer un lien. Le texte fixe de `#authResendTop` (« Ton compte attend… », faux quand un antivirus a consommé le lien) est tu par `_showResendConfirmation(email, sansAdresse)` ; seul le bouton reste, et `onbResendConfirmation` lit l'adresse saisie.
  - Un retour de Google en échec (drapeau `passio_oauth_pending`, jamais retiré sur ce chemin auparavant) a son propre message, sans renvoi, et consomme le drapeau.
  - Télémétrie : `auth_link_refused { rc, voie }`. Le code ne voyage que dans une **liste fermée** (`CODES_REFUS_LIEN_AUTH`, sinon `autre`) : une simple forme `[a-z0-9_]` laissait passer `jean_dupont_0612345678` jusqu'au pilotage.
- **⑤ Plus de « Confirmer le mot de passe ».** C'était le cinquième champ du formulaire par lequel naissent 10 comptes sur 13.
  - Le bouton 👁, « Proposer un mot de passe » (en clair) et « Mot de passe oublié ? » couvrent la faute de frappe. Le formulaire de nouveau mot de passe gagne lui aussi son 👁.
  - Comptage des balises avant et après : exactement une `label`, une `div`, un `button`, un `span` et un `input` de moins, et le déséquilibre préexistant de `div` (377/378) est inchangé.
  - 14 suites remplissaient le champ ; elles ne le font plus, et `mot-de-passe-aide` ③ vérifie qu'il ne revient pas.

**Contre-revue du lot.** Deux relectures en lecture seule (red team, `audit-passio`), avant la fusion. Aucun P0 ni P1. Le P2 (texte du lien refusé qui présumait l'état du compte) et les P3 (Google, code libre, contexte `deja_compte`, bulle sous les Paramètres, note hors écran, échéance avancée, `catch` muet au démarrage) sont tous corrigés et verrouillés ci-dessus. Reste, non corrigé ici : un antivirus qui consomme AUSSI le lien de nouveau mot de passe enferme qui a fait une faute de frappe. La parade documentée par Supabase (modèle d'e-mail `{{ .TokenHash }}` vers une page qui appelle `verifyOtp` au clic) est un lot à part.

**Pièges**
- ⚠️ **AUCUNE DURÉE ÉCRITE DANS LE MESSAGE DU LIEN REFUSÉ** : la validité est un réglage serveur qui peut changer sans que le texte le sache.
- ⚠️ **« ci-dessus » était faux** : le bouton de renvoi du haut (`#authResendTop`) est AU-DESSUS du champ e-mail. Le message nomme le champ et l'amène sous le doigt (focus voulu : la personne vient de demander l'envoi).
- ⚠️ **Une sonde de visibilité par `offsetParent` ne voit jamais un élément `position: fixed`** : la première version du verrou ② ne voyait pas la bulle, et « jamais ensemble » passait à vide. Chaque cas exige désormais d'avoir vu le toast ET la bulle.
- ⚠️ **« La première fois qu'on trouve `.fr-tip` » n'est pas « l'instant où elle se pose »** : une bulle posée au démarrage reste dans la page sous une fenêtre ouverte. C'est ce qu'une sonde de débogage a fait prendre pour une bulle neuve à 265 ms.
- ⚠️ **Pour un lien refusé en FRAGMENT, l'historique des écrans réécrit déjà l'ancre** (`#feed` au démarrage, `#compte` à l'ouverture du formulaire) : seule la variante en paramètres de requête prouve le nettoyage (④ bis).
- ⚠️ **Le premier contenu réel montré à un visiteur venait des comptes de test de Benjamin** : la publication d'une activité (14/11), des commentaires « aaa », « Vhh » et « Top », et un compte de test parmi les « Passionnés à découvrir ». Trois de ces comptes sont publics à nouveau, et la grille des passions populaires place leur passion en tête. C'est un geste de Benjamin dans l'application, pas un correctif : le ménage du 12/11 avait demandé une migration attestée, et l'audit avait critiqué le masquage « hors mécanisme » du 04/11.

**Verrou** : `tests/e2e/parcours-nouvel-inscrit.spec.js` (13 cas).

**Réinjection** : chaque mutation fait rougir le cas visé, et les témoins restent verts.

| Mutation | Effet |
|---|---|
| Focus toujours posé | ① rouge, le témoin « souris » reste vert |
| Toast toujours | ② rouge |
| Bulle à 700 ms après un toast | ② bis rouge |
| Bulle périmée gardée | ② ter rouge |
| Note supposée visible | ② ter rouge |
| Échéance avancée | ② quinquies rouge |
| Paramètres ignorés | ② quater rouge |
| × dans le flux | ③ rouge aux deux largeurs |
| Crochet de démarrage retiré | ④ et ④ bis rouges |
| Sortie sans adresse cachée | ④ et ④ bis rouges |
| Texte « Ton compte attend… » montré | ④ rouge |
| Contexte `deja_compte` | ④ rouge |
| Google traité en lien | ④ quater rouge |
| Code de forme libre | ④ ter rouge |
| Code non nettoyé | ④ ter rouge |
| Adresse non nettoyée | ④ bis rouge |

**Validité des liens depuis le 2026-12-23.** Benjamin a choisi une heure pour la confirmation et la récupération du compte. La valeur de `mailer_otp_exp` est de 3 600 s sur les deux environnements. En cas d'expiration, demander un nouveau lien.

**Historique du 2026-11-21 au 2026-12-23** (« Oui, passe à 24 h »)
- `mailer_otp_exp` est passé de 3 600 à 86 400 s par l'API de gestion (`PATCH /v1/projects/<ref>/config/auth`, jeton de la CLI). Relu ensuite : c'est la seule clé changée de toute la configuration d'Auth.
- ⚠️ **SUPABASE N'A QU'UN RÉGLAGE POUR TOUS LES LIENS ET CODES ENVOYÉS PAR E-MAIL.** Le lien de nouveau mot de passe et le code de vérification du changement de mot de passe valent donc 24 h, eux aussi.
- `get_advisors` signale depuis `auth_otp_long_expiry` (WARN : moins d'une heure recommandé). **C'est voulu** : ne pas le « corriger » sans rouvrir la décision. Retour arrière : le même appel avec 3 600.
- Aucun texte ne donne de durée chiffrée, ni l'app ni les gabarits d'e-mail. Ceux du lien magique (jamais envoyé par l'app) et du code de vérification disent encore « Il expire rapidement ».

**Non fait, délibérément**
- **Garder les passions d'un visiteur quand le lien de confirmation s'ouvre dans un AUTRE navigateur.** Elles ne voyagent pas dans `user_metadata`, contrairement à l'année et à l'invitation : lot à part.
- **Instrumenter l'affichage de la carte de bienvenue, l'intention Google et les étapes d'onboarding.** Sans quoi l'entonnoir de la première visite reste aveugle entre l'arrivée et la création du compte.

## 🚧 CONNEXION — CHAQUE IMPASSE LAISSE UNE TRACE ET DIT VRAI (2026-11-21)

Trou T6 de l'audit « la surveillance tient-elle à 100 000 utilisateurs ? » (`docs/AUDIT_SURVEILLANCE_100K_2026-11-20.md`), volet client. Le retour d'un lien d'e-mail en erreur est traité depuis la veille (fiche 🧭 ci-dessus, point ④) ; ce lot ferme ce qui restait muet autour : une connexion qui plante, un service de connexion en panne, un e-mail qui ne part pas, « Mot de passe oublié ? », le départ vers Google, le nouveau mot de passe et le renvoi du lien. Un seul fichier produit, `js/app-02-state-utils.js`. Aucune migration, aucun geste de Benjamin.

**Mesuré le 21/11, en lecture seule.**
- **Télémétrie de production** (`telemetry_events`, fenêtre conservée). `auth_submitted` 4, `signin_ok` 6, aucun `signin_refused`, `signup_refused` ni `auth_link_refused`. Côté requêtes : `POST /auth/v1/token` en statut 0, 10 lignes, toutes du 15/11 ; `/auth/v1/signup`, un 400 et un 422 le 16/11 ; aucun 5xx.
- **Journaux d'authentification Supabase**, sept tranches de 24 h (du 14 au 21/11). Aucune ligne « error sending » ni « smtp » ; un seul 500, sur le chemin `/`. **Le libellé du 5xx d'envoi d'e-mail n'a donc pas été vu en production**, et la recherche dans la documentation Supabase ne le donne pas non plus.
- **SDK embarqué** (`js/vendor/supabase-js-2.116.0.js`). Statut 0 (`AuthRetryableFetchError`) : aucune réponse lisible — requête jamais arrivée, réponse bloquée par le navigateur (page d'erreur d'une passerelle sans en-têtes CORS), ou 2xx qui n'est pas du JSON. Statut 500 à 504 ou 520 à 530 : la même classe, avec le statut HTTP ; son message est le champ connu du corps JSON, le corps JSON ENTIER s'il n'a aucun champ connu (« {} » pour un corps `{}`, et une adresse s'il en cite une), `statusText` ou « HTTP n » si le corps est illisible. Toute autre réponse illisible (403 ou 429 en HTML d'un pare-feu, 5xx hors liste comme 540) : `AuthUnknownError`, SANS statut, dont le message est l'erreur d'analyse, en anglais. Toutes sont RENDUES dans `{ error }`, pas levées. Mesuré par le banc ③ quater, qui fait répondre le vrai SDK.
- **Géométrie du formulaire** (Chromium, hauteurs utiles d'un iPhone sous Safari). « Continuer avec Google » est SOUS `#authMsg` dans les deux onglets. Après « Créer mon compte », tout en bas du formulaire de création, `#authMsg` est à −165…−87 px sur 390 × 664 et à −338…−245 px sur 320 × 568 : au-dessus de l'écran. Sur le formulaire de connexion, le message de « Mot de passe oublié ? » reste entier à l'écran (haut à 145 px au plus serré) ; par le lien de renvoi du BAS, à 320 × 568, son haut sort de 20 px.

**Ce qui était muet, ou faux**
- Le `catch` d'`onbDoAuth` n'émettait rien et affichait « Pas de connexion internet » pour TOUTE exception, défaut de code compris. Ceux de « Mot de passe oublié ? » et du renvoi du lien disaient la même chose.
- `rcRefusAuth` ne lisait pas `error.status` : un 5xx et une requête jamais arrivée tombaient en `autre` (ou en `mdp` si le texte citait « password »), et le message brut du serveur partait à l'écran — de l'anglais, « {} », parfois une adresse technique.
- « Mot de passe oublié ? », le départ vers Google et le formulaire de nouveau mot de passe n'émettaient rien, réussite comprise.

**Ce qui change**
- **① `rcRefusAuth` lit le statut avant le texte**, juste après `captcha`. Quatre codes de plus dans la liste fermée : `sdk` (le SDK n'a pas pu se charger, `window._supaReal` faux — lu sur l'état, pas sur le texte du client de repli), `reseau` (statut 0, ou pas de statut et un message d'échec réseau selon `estEchecReseau`), `envoi` (statut ≥ 500 ET un message « Error sending… ») et `serveur` (tout autre 5xx, et toute `AuthUnknownError` : une réponse illisible). Liste complète : captcha · sdk · reseau · envoi · serveur · banni · non_confirme · deja_utilise · quota · mdp · autre. Les seize cas du banc ③ bis, sans statut, rendent ce qu'ils rendaient.
- **② Une panne a son message, et sa sortie existe** (`messagePanneAuth(rc, porte)`). `serveur` : « Le service de connexion ne répond pas pour l'instant. Réessaie dans quelques minutes — rien n'est perdu. » `envoi` : « L'e-mail n'a pas pu partir pour l'instant. Réessaie plus tard, ou passe par « Continuer avec Google », un peu plus bas : ce chemin n'a pas besoin d'e-mail. » — et, sur la porte `recover`, la forme SOUS CONDITION : « … Réessaie plus tard. Si ton compte PASSIO porte ton adresse Google, « Continuer avec Google », un peu plus bas, y entre sans e-mail. » `reseau` : « Impossible de joindre PASSIO pour l'instant. Vérifie ta connexion, puis réessaie dans un instant. » (le message hors ligne seulement si `navigator.onLine` est faux). `sdk` : « Ça n'a pas abouti de notre côté. Recharge la page, puis réessaie. » — recharger est ici la vraie sortie. Tout autre code rend `null` et l'appelant garde sa traduction du refus. Branché dans `onbDoAuth`, `onbForgotPassword`, `onbResendConfirmation` et le départ vers Google (où `envoi`, qui n'a pas de sens, rend le texte de `serveur`).
- **③ Une exception se classe et se signale en un seul point.** `rcExceptionAuth(e)` rend `reseau`, `code` (TypeError, ReferenceError, RangeError, SyntaxError) ou `autre` ; `signalerExceptionAuth(kind, e)` émet `auth_exception { kind, rc }`, écrit l'exception dans la console quand ce n'est pas une coupure, et rend `rc`. Le texte est choisi par `messageExceptionAuth` : celui de `reseau` pour une coupure, sinon « Ça n'a pas abouti de notre côté. Recharge la page, puis réessaie. » Cinq appels : `onbDoAuth` (`kind` = la porte POUSSÉE, figée dans `_mode` en tête de fonction — `switchAuthTab("signin")` change `_authMode` dans le même `try` après une inscription réussie), `recover`, `resend`, `google`, `reset`.
- **④ Une panne se LIT** (`_showPanneAuth`). Le message est calé en haut de l'écran (`scrollIntoView`, `block: "start"`, la règle de `_showResendConfirmation`) : Google se retrouve dessous, sur le même écran. Employé par `onbDoAuth` et par le renvoi du lien, les deux endroits où la mesure montre un message hors champ.
- **⑤ Dans `onbDoAuth`, une panne ne déclenche aucun effet de bord décidé sur le TEXTE du refus** (`_panne` calculé juste après `_rc`, trois gardes `!_panne`) : ni l'aide au mot de passe (un 5xx dont le texte cite « password »), ni le bloc « Renvoyer le lien » (un 5xx dont le corps cite « Email not confirmed »), ni l'erreur prioritaire `signup_quota_email` (un 503 « too many connections » est une saturation du service, pas le quota d'e-mails).

**Les signaux** — tous des `tel.action` (type `action`, gravité `info`, gardés 3 jours), sans jamais le message ni l'adresse.

| Signal | Meta | Émis quand |
|---|---|---|
| `signin_refused`, `signup_refused` | `rc` (gagne `sdk`, `reseau`, `envoi`, `serveur`) | inchangé : l'appel a RENDU une erreur |
| `auth_exception` | `kind` : signin · signup · recover · reset · google · resend, sinon `autre` ; `rc` : reseau · code · autre | le `catch` d'une de ces portes |
| `password_reset_requested` | `ok`, et `rc` si refus | « Mot de passe oublié ? » a répondu |
| `password_reset_done` | `ok`, et `rc` si refus | le formulaire de nouveau mot de passe a répondu ; `flush` keepalive à la réussite (la page recharge 900 ms plus loin) |
| `google_refused` | `rc` | le départ vers Google a rendu une erreur |
| `confirmation_resent` | `ok` — forme INCHANGÉE | une ligne par tentative de renvoi, exception comprise |

**Contrat de lecture des codes — pour le lot qui les fera sonner**
- **`sdk`** : le SDK ne s'est pas chargé sur cet appareil, AUCUNE requête d'authentification n'est partie. Le crochet réseau ne voit rien : ce code est la seule trace. Un appareil isolé = une coupure à la première visite ; plusieurs appareils d'un même build = un fichier absent après un déploiement.
- **`reseau`** : requête restée sans réponse lisible alors que l'appareil se disait EN LIGNE (`authHorsLigne()` sort avant toute émission quand il se dit hors ligne). Coupure locale OU service injoignable — passerelle en panne dont la page d'erreur n'a pas d'en-têtes CORS, DNS, 2xx qui n'est pas du JSON. **Ne jamais l'écarter comme du bruit de réseau mobile : c'est son TAUX sur des appareils distincts qui sonne.** C'est la seule forme que prend « GoTrue cassé derrière la passerelle ». En production, 10 lignes `/auth/v1/token` en statut 0 le seul 15/11, cause inconnue : exactement cette ambiguïté.
- **`serveur`** : le service a répondu, en 5xx ou par une réponse illisible (pare-feu, 5xx hors liste du SDK).
- **`envoi`** : le service a répondu qu'il n'a pas pu remettre l'e-mail au relais.

**Pièges**
- ⚠️ **« Pas de connexion internet » ne se dit qu'à un appareil qui se dit hors ligne.** La première version l'affichait pour tout code `reseau` : à un appareil en ligne, devant un service injoignable, elle faisait vérifier un Wi-Fi qui marche. **Trois chemins rendaient ce texte, pas deux** : `authHorsLigne()` (qui lit `navigator.onLine`), `messagePanneAuth("reseau")` (qui le lit depuis la contre-revue) et `traduireRefusCaptcha`, qui le rendait à tout message d'échec réseau sans rien lire. Ce troisième était inatteignable — ses trois appelants passent par `messagePanneAuth` d'abord — mais rien n'y obligeait un quatrième appelant : il rend désormais `messagePanneAuth("reseau")`, et la constante n'est plus rendue qu'à un endroit (cas ⑬).
- ⚠️ **À la récupération, Google est une sortie SOUS CONDITION.** La personne a déjà un compte ; Google ouvre celui qui porte son adresse Google et en CRÉE un autre sinon (leçon AUTH-03). Mesuré le 21/11 : 17 comptes, 12 par e-mail, dont 4 à une adresse hors Gmail. À l'inscription la forme sans condition est juste ; au renvoi du lien elle est gardée (le compte en attente n'a aucun contenu).
- ⚠️ **`!!supa` ne dit pas que le SDK est là** : le client de repli est un objet lui aussi. Le harnais du banc attend `window._supaReal` (ou son absence, cas ⑭).
- ⚠️ **« Continuer avec Google » est SOUS le message, pas au-dessus.** Le texte dit « un peu plus bas » (la case de consentement et le bloc de renvoi peuvent s'intercaler). Le banc mesure la géométrie dans les trois formulaires où ce texte s'affiche, et refuse « au-dessus » dans le texte : c'est la même faute que le « ci-dessus » du 20/11.
- ⚠️ **Aucune durée dans le message d'envoi.** Un e-mail qui ne part pas, c'est le relais ou son quota du jour : des heures, que le texte ne connaît pas.
- ⚠️ **Un message écrit n'est pas un message lu.** Sans `_showPanneAuth`, les textes de ce lot auraient été posés au-dessus de l'écran sur le formulaire par lequel naissent 10 comptes sur 13.
- ⚠️ **Le formulaire de nouveau mot de passe ne propose jamais de recharger.** Recharger pendant qu'il est affiché condamne un lien à usage unique : son `catch` garde « Erreur réseau. » et n'emploie pas le texte « Recharge la page ».
- ⚠️ **Un `fetch` coupé est un TypeError** : `rcExceptionAuth` teste le réseau AVANT le nom, sinon toute coupure devient un défaut de code.
- ⚠️ **Le statut avant le texte, mais après `captcha`** : un captcha refusé peut accompagner n'importe quelle réponse, 5xx compris.
- ⚠️ **`kind` est une liste fermée à l'émission** (`PORTES_EXCEPTION_AUTH`) : `_authMode` reçoit ce que reçoit `switchAuthTab`, et une valeur de forme libre voyagerait jusqu'au pilotage.
- ⚠️ **`confirmation_resent { ok }` n'a pas bougé** : le renvoi qui lève émet toujours `{ ok: false }`, et `auth_exception` en plus.

**Verrou** : `tests/e2e/telemetrie-inscription.spec.js`, 24 cas dont 16 neufs — ③ ter (table du statut et des textes), ③ quater (le VRAI SDK face à des réponses illisibles, servies par une route vers un hôte de banc), ④ bis et ④ ter (renvoi en panne, et lisible à 320 × 568), ⑧, ⑧ bis, ⑧ ter et ⑧ quater (service en panne, inscription en panne, lisible à 390 × 664 et 320 × 568, aucun effet de bord sous une panne), ⑨ et ⑨ bis (exception), ⑩ (mot de passe oublié), ⑪ (Google), ⑫ (nouveau mot de passe), ⑬ (contrat de source), ⑭ (SDK non chargé : le client de repli, sans double). Aucun compte créé, aucun e-mail envoyé : `supa.auth` est doublé dans la page, sauf en ③ quater et ⑭.

**Réinjection** : 38 mutations du produit et une du balisage à l'écriture, douze de plus à la contre-revue, chacune jouée, constatée rouge sur le cas visé, puis le fichier restauré à l'octet près (empreinte comparée) ; les témoins restent verts.

| Mutation | Effet |
|---|---|
| Ligne `serveur` retirée de `rcRefusAuth` | ③ ter et ⑧ rouges |
| Statut 0 non lu ; échec réseau sans statut non lu (une mutation chacun) | ③ ter rouge (et ⑧ pour le statut 0) |
| Ligne `envoi` retirée | ③ ter, ④ bis, ⑧ bis, ⑧ ter, ⑩ rouges |
| Statut lu après `mdp` ; statut lu avant `captcha` | ③ ter rouge, ③ bis vert |
| `onbDoAuth` affiche le message brut malgré la panne | ⑧, ⑧ bis, ⑧ ter rouges |
| Garde `!_panne` retirée | ⑧ bis rouge |
| `_showPanneAuth` sans défilement | ⑧ ter (deux tailles) et ④ ter rouges |
| Panne ou exception affichée par `_showAuthMsg` (`onbDoAuth`, son `catch`, le renvoi, son `catch`) | ⑧ ter ou ④ ter rouge |
| `signalerExceptionAuth` retiré d'une des cinq portes | le cas de la porte (④ bis, ⑨, ⑩, ⑪, ⑫) et ⑬ rouges |
| « Hors ligne » sans condition dans un des trois `catch` | ④ bis, ⑨ ou ⑩ rouge, et ⑬ |
| Nom testé avant le réseau | ④ bis, ⑨, ⑨ bis, ⑩ rouges |
| `rcExceptionAuth` rend le message ; ne tolère plus `null` | ⑨ et ⑨ bis rouges ; ⑨ bis rouge |
| Filtre de porte retiré ; liste des portes amputée | ⑨ bis rouge ; ④ bis et ⑬ rouges |
| Une émission `password_reset_requested` retirée (deux mutations) | ⑩ rouge |
| `messagePanneAuth` retiré de « Mot de passe oublié ? » ou du renvoi | ⑩ rouge ; ④ bis rouge, ④ vert |
| `google_refused` retiré | ⑪ rouge |
| Une émission `password_reset_done` retirée ; `flush` retiré | ⑫ rouge |
| Texte d'envoi « juste au-dessus » ; texte d'envoi avec une durée chiffrée | ③ ter rouge ; ⑧ bis rouge |
| `messagePanneAuth` sans `reseau` | ③ ter et ⑧ rouges |
| Émission `signin_refused` retirée (mutation du banc existant) | ③ et ⑧ rouges |
| Balisage : bloc Google caché | ④ bis, ⑧ bis, ⑧ ter, ⑩ rouges |

Douze mutations de plus à la contre-revue, même protocole (le fichier produit restauré à l'octet, 24 cas verts ensuite). Le produit d'AVANT la contre-revue, rejoué contre le banc d'après : 10 cas rouges (③ ter, ③ quater, ④ bis, ⑧, ⑧ quater, ⑨, ⑩, ⑪, ⑬, ⑭).

| Mutation | Effet |
|---|---|
| Ligne `sdk` retirée de `rcRefusAuth` | ③ ter et ⑭ rouges |
| `reseau` rend le message hors ligne sans lire `navigator.onLine` | ③ ter, ③ quater, ④ bis, ⑧, ⑨, ⑩, ⑬ rouges |
| Une exception `reseau` rend le message hors ligne sans condition | ③ ter, ④ bis, ⑨, ⑩, ⑬ rouges |
| Porte `recover` : Google sans condition | ③ ter et ⑩ rouges |
| Porte `google` : le texte d'envoi, qui nomme Google | ③ ter rouge |
| Ligne `AuthUnknownError` retirée | ③ ter et ③ quater rouges |
| `!_panne` retiré de « Email not confirmed » ; du quota (une mutation chacun) | ⑧ quater rouge |
| `console.warn` retiré de `signalerExceptionAuth` | ⑨ rouge |
| « Recharge la page » dans le `catch` du nouveau mot de passe | ⑫ rouge |
| `_authMode` au lieu de `_mode` dans le `catch` d'`onbDoAuth` | ⑨ et ⑬ rouges |
| `messagePanneAuth` retiré du départ vers Google | ⑪ et ⑭ rouges |

Deux mutations de plus à la seconde relecture, même protocole.

| Mutation | Effet |
|---|---|
| Argument de porte retiré au départ vers Google (`messagePanneAuth(rc)`) | ⑪ rouge (le message nomme « Continuer avec Google ») |
| `traduireRefusCaptcha` rend de nouveau `AUTH_HORS_LIGNE` | `lot13-entree` ⑥ et ⑬ rouges |

**Limites connues**
- **Ces signaux ne font encore rien sonner.** Aucune veille ne lit `auth_exception`, `google_refused`, `password_reset_*` ni les codes `serveur`, `envoi`, `reseau` : ils existent en base, la lecture en taux et la ligne « À faire » sont le lot suivant. Une panne de connexion demain laisserait des lignes, pas une alerte.
- **Une exception APRÈS une connexion réussie émet `signin_ok` PUIS `auth_exception`** (l'adoption du compte, l'enregistrement de l'état et la suite de l'onboarding sont dans le même `try`). Le futur lecteur ne doit pas additionner les deux comme deux personnes bloquées.
- **`google_refused` et `password_reset_requested` sont des « effets »** pour la détection des boutons morts (`scripts/sentinelle-detecter.mjs` retient le type `action`) : un bouton Google qui échoue ne sera plus jamais vu comme un bouton mort. « Mot de passe oublié ? » y gagne au contraire un effet mesuré.
- **`rc: "code"` dit le NOM de l'exception, pas sa cause.** Une TypeError, une RangeError ou une SyntaxError naissent aussi de données illisibles (une réponse qui n'est pas du JSON, un état local abîmé) : la leçon du pilotage vaut ici (`supabase/functions/pilotage/index.ts`, « seule la ReferenceError le prouve »). Le texte à l'écran n'en dépend pas — `code` et `autre` affichent la même phrase —, mais le futur lecteur ne devra pas lire `code` comme la preuve d'un défaut.
- **Signal forgeable** : n'importe quel client, même sans compte, peut insérer un faux `auth_exception`. Le lecteur devra pondérer par compte ancien ou s'appuyer sur une vérité serveur, comme l'audit l'exige pour T6.
- **Le motif « Error sending » n'a pas été vu en production** (aucun cas en sept jours de journaux). Il couvre les libellés connus de GoTrue (« Error sending confirmation email », « … confirmation mail », « Error sending recovery email ») ; un 5xx d'envoi libellé autrement tombe en `serveur` — message vrai, la mention de Google en moins.
- **Des textes restent bruts, et ce lot ne promet pas le contraire** : le quota sur « Mot de passe oublié ? » (anglais, avec des secondes) ; tout REFUS rendu au départ vers Google (ses pannes ont désormais leur message) ; toute erreur rendue au nouveau mot de passe, panne comprise (ce formulaire ne peut pas dire « Recharge la page », et « Erreur réseau. » y répond à toute exception) ; et, à chaque porte, un refus de code `autre` — dont le message peut être un corps JSON sans champ connu, recopié entier par le SDK en 4xx. Ce lot pose leur trace, pas leur traduction.
- **Le renvoi du lien ne dit pas `sdk`** : `confirmation_resent` garde sa forme `{ ok }`, sans `rc`. Sur cette porte, un SDK non chargé se lit à l'écran (« Recharge la page ») mais pas dans le signal ; les quatre autres portes le portent.
- **Une exception levée APRÈS « ✅ Compte créé » remplace ce message par « Ça n'a pas abouti de notre côté… »** alors que le compte existe (la tentative suivante répondra « déjà utilisé », avec le renvoi du lien). La porte émise est désormais la bonne (`kind: "signup"`), le texte non : il faudrait savoir ce qui a déjà été écrit à l'écran. Entre la création et la fin du `try` il n'y a que de l'affichage ; aucun cas vu.
- **Trouvé en mesurant, non corrigé ici** : sur le formulaire de CRÉATION, aux hauteurs d'iPhone, tout refus écrit dans `#authMsg` seul est au-dessus de l'écran. « Adresse e-mail invalide. » : −120…−87 px (390 × 664), −278…−245 px (320 × 568). Le message de quota « Beaucoup de monde s'inscrit… » : −150…−87 px et −323…−245 px. `authHorsLigne()` passe par le même appel. Seuls les refus qui ont leur écho près du champ (mot de passe, consentement) ou leur défilement (« confirme ton e-mail », et désormais les pannes) sont lus. Lot à part : il touche tous les refus du formulaire et les bancs qui en mesurent la position.
- **Géométrie mesurée sous Chromium seulement**, pas sous WebKit.
- **Le dashboard local n'est pas mis à jour** (`RC_REFUS_SIGNAL` de `dashboard/server/alerts.js`, liste des actions de `dashboard/server/traces.js`) : sans effet sur la production, et `auth_link_refused` n'y est pas non plus.

**Non fait, délibérément**
- **La vérité serveur de T6** (une lecture d'état de l'authentification côté base, un contrôle de fumée en production) : classée critique par l'audit, hors du volet client.
- **La voie prioritaire (`warn`) pour ces signaux** : il faudrait passer par `tel.track`, et personne ne les lit encore.
- **L'intention Google** (`auth_submitted` avec un `kind` google) : changer la sémantique d'`auth_submitted` toucherait les compteurs d'inscriptions.

**Contre-revue du lot (même jour).** Huit constats, tous justes, vérifiés contre le code puis corrigés ; aucun réfuté.
- **Le SDK non chargé restait dit en jargon** (« Supabase non disponible ») et rangé en `autre` — l'impasse où plus personne n'entre, et où aucune requête ne part. Code `sdk`, texte « Recharge la page », cas ⑭ sur le vrai client de repli. Aucun des 21 cas ne le jouait : le harnais attendait `!!supa`, vrai pour le repli aussi.
- **`reseau` affichait « Pas de connexion internet » à un appareil en ligne**, pour ce qui est aussi la seule forme d'une passerelle en panne. Texte neuf, et contrat de lecture écrit plus haut.
- **Sur « Mot de passe oublié ? », Google était désigné comme LA sortie** : pour un compte ouvert avec une autre adresse, ce chemin crée un second compte. Forme sous condition sur cette porte.
- **Une réponse illisible hors de la liste du SDK** (`AuthUnknownError`) restait brute, en anglais : désormais `serveur`. Le cas ③ quater fait répondre le vrai SDK plutôt que de l'imiter.
- **Deux effets de bord se déclenchaient sous une panne** (bloc de renvoi, `signup_quota_email`) : `_panne` est calculé avant eux.
- **Deux gardes n'avaient aucun test** (`console.warn`, pas de « Recharge la page » au nouveau mot de passe) : volets ajoutés en ⑨ et ⑫, réinjections rejouées.
- **Trois phrases fausses** (« {} » pour un corps illisible, « le pilotage le compte », « statut 0 = jamais arrivée ») : réécrites d'après la mesure.
- **`kind` lu dans `_authMode` au moment du `catch`** : figé en tête de fonction (`_mode`).

**Seconde relecture (même jour).** Aucune objection bloquante ; deux remarques mineures, justes toutes les deux, soldées.
- **La porte « google » n'était verrouillée qu'au niveau de la fonction** : retirer l'argument au point d'appel laissait les 24 cas verts. Le cas ⑪ joue désormais un `signInWithOAuth` qui rend un 500 « Error sending confirmation email » : le message est celui du service en panne, sans « Continuer avec Google », signal `google_refused { rc: "envoi" }`. Le SDK ne rend pas ce texte à cette porte aujourd'hui : le volet tient l'argument, pas un cas vu.
- **`traduireRefusCaptcha` rendait encore « Pas de connexion internet » sans lire `navigator.onLine`.** Il passe par `messagePanneAuth("reseau")`. ⚠️ Le relecteur écrivait que `lot13-entree` resterait vert : faux. Son cas ⑥ appelait la fonction AVANT de couper le réseau, appareil en ligne, et exigeait le message hors ligne — il verrouillait le défaut. Il mesure maintenant les deux états : en ligne, « Impossible de joindre PASSIO… » et jamais « Pas de connexion internet » ; hors ligne, le texte d'avant, à l'identique. Le parcours du formulaire hors ligne (`authHorsLigne()`) n'a pas bougé.

**Contre-vérification.** Le plan a été contredit contre le code avant l'écriture. Corrections reprises : la porte « Renvoyer le lien », oubliée ; le code `envoi` et son message ; `rcExceptionAuth(null)` ; la garde `!_panne` ; les textes affirmés par le cas ⑩. Deux écarts au plan, nés de la mesure dans le navigateur : la sortie Google est dite « plus bas » (et non « juste au-dessus »), et `_showPanneAuth` amène le message à l'écran.

## 🪪 LA FEUILLE « AVANT DE CONTINUER » DIT VRAI À CHAQUE COMPTE (2026-11-22)

**Constat** (simulation à 10 comptes, PR #1012, sur les captures) : la feuille de consentement
requis (AUTH-03, `ouvrirConsentementRequis`, app-02) s'ouvre pour TOUT compte sans
`user_metadata.cgu_accepted_at`, y compris les comptes e-mail d'avant le 10/09 que le test ③
sollicite exprès. Elle leur disait « Ton compte vient d'être créé avec Google » : faux.

**Le texte dépend du motif** (`_motifConsentement`, posé par `_verifierConsentementApresOAuth`) :
- `google_neuf` (né par Google il y a moins de 30 min) : on garde l'alerte, qui est UTILE. Ce
  compte est souvent le DOUBLON d'un compte e-mail (même personne, autre adresse Google, depuis
  l'écran de connexion). Le texte donne la sortie : « refuse et reconnecte-toi avec lui ».
  ⚠️ Une première version neutre unique l'avait effacée : relecture indépendante, constat 1.
- `sans_trace` (tous les autres, et le motif inconnu) : « Nous n'avons pas de trace de ton accord
  aux conditions en vigueur, réservées aux 18 ans et plus ». Un accord redemandé dit pourquoi.
- Les deux gardent « rien n'a été accepté à ta place », la phrase qui compte juridiquement.

Toasts alignés : « Merci — c'est enregistré » ; « Conditions refusées : tu es déconnecté » (« Compte
non activé » était faux pour un compte ancien). Diagnostic : `cgu_requis sans accord (<motif>)`.
Verrous : `consentement-google.spec.js` ⑥ ⑦, par le vrai chemin, sur `#consentRequisIntro` (le
libellé de la case contient déjà « accepte les conditions générales » : lire toute la modale
laisserait passer la disparition de l'intro).
Hors périmètre, relevé : un compte dont l'accord date d'une version ANTÉRIEURE des CGU (régime
13 ans) n'est jamais re-sollicité, car le critère ignore `cgu_version`.

## 📉 L'ENTONNOIR D'INSCRIPTION SURVIT À LA PURGE — chaque étape agrégée par appareil et par jour (2026-12-01)

Demande de Benjamin : « parcours d'inscription ». **Mesuré au canal ① le 01/12, avant toute modification.**
- **Comptes (auth.users, hors e2e et éditeur).** 90 j : 13 créés (4 par Google), 12 confirmés, délai médian de confirmation **20 s**, 1 seul jamais confirmé. 30 j : 5 créés, 4 confirmés. **La confirmation n'est pas le maillon faible.**
- **Haut de l'entonnoir.** `croissance_jour` : 130 visites (appareil-jour) et 4 inscriptions en 30 j. La télémétrie brute (3 j) ne contenait qu'**un** nouveau visiteur public : aucune étape entre l'arrivée et le compte ne pouvait être désignée comme le point de décrochage. Le correctif utile n'était donc pas une modification d'écran au jugé, mais la mesure.

**Ce qui change**
- `migration_croissance_entonnoir_2026-12-01.sql` ① : `telemetrie_protegee` protège les huit actions de l'entonnoir de la purge courte, comme `acq_signup`. ② `agreger_croissance(date)` ajoute huit mesures à `croissance_jour`, une clé par appareil et par jour (`premiere_visite`, `bienvenue_vue`, `passions_choisies`, `formulaire_inscription`, `inscription_envoyee`, `depart_google`, `inscription_refusee`, `inscription_attente`). Le reste de la fonction est recopié de la définition LUE EN PROD (`pg_get_functiondef`), pas des fichiers. Aucune table, aucun droit, aucune planification ne change.
- Client : deux signaux manquaient. `welcome_shown { known }` à la pose de la carte de bienvenue (`poserBienvenue`) ; `auth_google_started { kind }` dans `onbGoogleAuth`, APRÈS le refus sans accord (le départ vers Google n'émet pas `auth_submitted` : un tiers des comptes naissaient hors mesure).
- Pilotage : section « Parcours d'inscription » de l'onglet Croissance (`entonnoir()` de `_shared/croissance.js`) : quatre étapes OBLIGATOIRES (visite sans compte → carte vue → formulaire ouvert → inscription envoyée, e-mail + Google de création), le passage depuis l'étape d'avant, le plus faible nommé ; passions choisies (facultatif), comptes en attente et refus à côté.

**Pièges**
- ⚠️ **UN AGRÉGAT QUI SE RÉÉCRIT DOIT LIRE UNE SOURCE QUI VIT** (contre-revue, P0, trouvé AVANT la fusion) : `agreger_croissance` réécrit le jour ENTIER, et `purge_telemetrie_breve` (:52) le ré-agrège chaque heure en retirant les `action` de plus de 26 h. Sans protection, chaque jour de l'entonnoir retombait à zéro en ~50 h. Toute nouvelle mesure de `croissance_jour` passe par `telemetrie_protegee` (banc ⑦).
- ⚠️ **Un entonnoir n'a que des étapes OBLIGATOIRES** : « passions choisies » est facultatif (« Créer un compte » y mène sans), et le départ Google n'émet pas `auth_submitted`. Les mettre dans la chaîne désignait un faux maillon faible ; un passage > 100 % n'est jamais le maillon faible.
- ⚠️ **Des appareils-jours, pas des personnes** : un appareil revenu deux jours compte deux fois à chaque étape. Le RAPPORT entre étapes se lit, l'absolu non.
- ⚠️ `auth_submitted` porte aussi la CONNEXION : seule `kind = 'signup'` entre dans `inscription_envoyee` (banc ③).
- ⚠️ Une étape à 0 ne donne pas « 0 % » à la suivante : `passage = null` (« — »), même règle que la rétention.
- ⚠️ Les jours déjà purgés ne gagnent rien : l'entonnoir commence à la date d'application (J-2 rejoués par la migration).

**Verrous** : `tests/e2e/entonnoir-inscription.spec.js` (3, réinjection : retirer chaque signal rougit son cas, le témoin reste vert) · `tests/unit/croissance.test.mjs` ⑩ ⑪ · banc `tests/sql/migration-croissance-entonnoir.test.sh`.

**Non fait, délibérément** : modifier l'écran d'inscription sans mesure. À relire dans 2 à 4 semaines dans le pilotage : l'étape au plus faible passage désigne le prochain lot.

## 📲 L'INSTALLATION SE PROPOSE À LA CRÉATION DU COMPTE, PLUS À LA PREMIÈRE OUVERTURE (2026-12-03)

> ⚠️ **Remplacée le 2026-12-04** : le bandeau INSTALLER repart dès la première ouverture (fiche suivante). Restent de celle-ci : la landing sans lien d'installation, `#authInstallTop` sous « Compte créé ! » et les redirections inertes de `platform.js`.

**Demande** (Benjamin) : ne plus proposer l'installation de l'app à la première ouverture — « trop d'info d'un coup » — mais à la création du compte.

**Ce que voyait vraiment un nouveau venu** : pas la landing (plus montrée à un visiteur depuis la première visite directe, `first-run.js`), mais le **bandeau INSTALLER** de `js/installer-bandeau.js` (#1171, 2026-12-01), posé sur le fil 1,2 s après le chargement. ⚠️ Un premier jet ne visait que la landing : des captures prises avec `passio_first_run_experience_v1="0"` montrent un écran qu'aucun visiteur ne voit — vérifier le parcours RÉEL avant de corriger.

**Fait** :
- `installer-bandeau.js` ne part plus au chargement : seulement par `PassioInstaller.proposer()`, appelé par `proposerInstallationCompte(session)` (app-09) quand un VRAI compte est connecté (boot + onAuthStateChange, app-08, à côté de `signalerInscriptionViaLien` ; un compte anonyme n'en est pas un). Ses autres règles ne changent pas (fil seulement, × = 3 jours, téléphone seulement).
- ① Sous « ✅ Compte créé ! » (inscription par e-mail) : bloc secondaire `#authInstallTop` (`proposerInstallationInscription`, app-09), retiré à chaque `switchAuthTab` ; son bouton prend le geste du bandeau sur téléphone (`installerDepuisInscription` → `PassioInstaller.installer`), `pwaInstall` ailleurs.
- Le lien « Installer l'application » de la landing (`#btn-install-app`) est retiré aussi, avec tout ce qui le visait : `js/pwa-landing.js` (supprimé), ses deux affichages dans `platform.js`, son masquage dans `pwaInstall`, la classe CSS `.landing-cta-lien`.

**Piège trouvé** : dans `platform.js`, les redirections « iOS autre navigateur → adresse canonique » et « Firefox Android → Chrome » étaient accrochées par un `else` au `if (btn)` du bouton — toujours présent, donc **jamais exécutées**. Retirer le bouton les aurait réveillées en silence ; elles restent inertes, explicitement (`_redirectionsNavigateurInertes`).

**Verrous** : `tests/e2e/installation-a-l-inscription.spec.js` (4 : landing muet, bloc sous « Compte créé ! » + prompt, rien sans moyen d'installer, bandeau absent sans compte puis présent avec) · `tests/e2e/installer-bandeau.spec.js` ⑥ (visiteur, compte anonyme : aucun bandeau) ; ses autres cas simulent un compte connecté (`bootCompte`).

## 📲 INSTALLER MARCHE DEPUIS CHAQUE NAVIGATEUR D'IPHONE (2026-12-20)

**Signalé** : une testeuse sur iPhone, dans Chrome, déjà inscrite, ne parvenait pas à installer l'app ; elle l'attribuait à son compte. Le compte n'y est pour rien.

**Cause** : `installer-bandeau.js` classait tout navigateur autre que Safari comme incapable d'installer (« seul Safari sait installer une app web »). Faux depuis iOS 16.4 (mars 2023) : Apple ouvre « Sur l'écran d'accueil » aux autres navigateurs (webkit.org/blog/13878), et Chrome iOS le propose depuis l'été 2023. Le guide Safari, lui, montrait « Partager en bas de l'écran » alors que Safari 26 le range sous « ··· ».

**Fait** :
- `cheminIPhone(ua)` (pure, `PassioInstaller._cheminIPhone`) est la SEULE autorité : `safari26` · `safari` · `chrome` · `edge` · `firefox` · `opera` · `safari-requis` (appli, vue web, iOS < 16.4). Un guide par chemin.
- ⚠️ Safari 26 fige « iPhone OS 18_x » dans sa signature : lire `Version/26`, jamais le numéro d'iOS.
- ⚠️ Une page ouverte DANS une appli (SFSafariViewController) porte la signature exacte de Safari sans offrir l'installation : indétectable, d'où le repli « Ouvrir dans Safari » sous TOUS les guides ; « Copier le lien » quand le schéma `x-safari-https://` peut être bloqué.
- Porte permanente : Paramètres → « 📲 Installer l'app » (`#settingsInstaller`, `majBoutonInstaller`), compte ou non, même après le × du bandeau.
- Le guide dit de se connecter avec son compte existant : l'app installée ne partage pas la session du navigateur.

**Non vérifié sur appareil** : les signatures sont rejouées sous Chromium ; l'emplacement des boutons vient de la documentation des navigateurs.

**Verrous** : `tests/e2e/installer-bandeau.spec.js` ②, ②bis, ②ter, ②quater, ⑦.

## 📲 L'INSTALLATION SE PROPOSE DE NOUVEAU DÈS LA PREMIÈRE OUVERTURE (2026-12-04)

**Demande** (Benjamin, le lendemain de #1200) : « Il faut remettre la possibilité d'installer passio dès la première ouverture ».

**Ce qui manquait** : depuis #1200 (2026-12-03 au soir), le bandeau INSTALLER n'apparaissait qu'à un compte connecté. Un visiteur arrivé par un lien partagé (la bio Instagram comprise) n'avait plus aucune porte d'installation : la landing, qui en portait une, n'est montrée à aucun visiteur (entrée directe, `first-run.js`).

**Fait** :
- `js/installer-bandeau.js` repart au **chargement** (`load` + 1,2 s), pour tout visiteur sur téléphone, avec ou sans compte — le départ de #1171 (2026-12-01). Ses règles ne changent pas : fil seulement (`body.screen-feed-active`), sous toute modale, × = 3 jours, coupures `passio_ui_installer="0"` / `PASSIO_INSTALLER=false`, muet sous automate sans `passio_installer_test="1"`.
- Retirés, parce qu'un bandeau posé à l'ouverture les rendait sans objet : `proposerInstallationCompte` (app-09), ses deux appels dans `boot()` et `onAuthStateChange` (app-08), `PassioInstaller.proposer` et `window._passioInstallerDemande`.
- Gardés de #1200 : `#authInstallTop` sous « ✅ Compte créé ! » (seconde porte, sur ordinateur aussi quand le navigateur sait installer), la landing sans lien d'installation, les redirections inertes de `platform.js`.
- Position vérifiée avec la barre du bas en pilule (NAV-PILULE, #1195) : le bandeau est à `86px + inset` du bas, la pilule occupe `72px + inset` — 14 px d'écart, rien de couvert.

**Verrous** : `tests/e2e/installer-bandeau.spec.js` (tous les cas partent d'une première ouverture de visiteur ; ⑥ : visiteur sans compte → bandeau visible, au-dessus de la barre du bas ; ④ : × le tait au rechargement, avec témoin) · `tests/e2e/installation-a-l-inscription.spec.js` ④ (Android, première ouverture sans compte → bandeau ; plus de déclenchement par compte).

## 🪪 VRAIS NOMS — FIN DE L'ANONYMAT (2026-12-16)

**Décision** (Benjamin) : « Il faut que les comptes aient les vrais noms. Plus d'anonymat. Nom / prénom obligatoire et contrôlé. » Choix du jour : le vrai prénom et le vrai nom d'abord ; la pièce d'identité vient dans un second temps (prestataire certifié, pièce jamais conservée par Passio). Les pseudos des comptes existants sont **masqués, pas détruits**.

**Serveur — l'autorité** (`migrations/migration_vrais_noms_2026-12-16.sql`, banc `tests/sql/migration-vrais-noms.test.sh`, 12 cas) :
- `profiles.first_name`, `last_name`, `identite_statut` (`a_completer` → `declare` → `verifie`), `identite_declaree_le`.
- Trigger `ac_profiles_vrai_nom` (BEFORE INSERT/UPDATE, SECURITY DEFINER) : **écrit lui-même `username` = « Prénom Nom »** ; sans nom déclaré, `username` = « Membre en vérification ». Le `username` envoyé par un client (ancien ou nouveau) est ignoré : un pseudo ne peut pas revenir. Le statut n'appartient pas au client (seul un appel sans `auth.uid()` peut poser `verifie`) ; un nom `verifie` est figé (`vrai_nom_verifie_fige`).
- `vrai_nom_normaliser` : lettres latines (accents compris), séparées par un espace, un tiret ou une apostrophe ; 2 à 30 caractères par partie, 40 au total (`profiles_username_forme`) ; tout en minuscules → majuscule à chaque mot. Refus : `vrai_nom_invalide`, `vrai_nom_trop_long`.
- À la création, le trigger lit `auth.users.raw_user_meta_data` : `first_name`/`last_name` (formulaire PASSIO) ou `given_name`/`family_name` (Google). Les comptes Google existants sont déclarés par la migration elle-même.
- `pseudos_masques` : archive des anciens pseudos, RLS sans policy ni GRANT. Retour arrière en pied de migration.
- ⚠️ **`trg_propager_identite` était `AFTER UPDATE OF username`** : il ne voit QUE les colonnes nommées dans la requête, jamais celle qu'un trigger BEFORE réécrit. Un compte qui n'envoie que `first_name`/`last_name` aurait gardé l'ancien nom dans `video_lives`, `event_comments`, `cdv_live_comments`, `step_interactions`. Recréé sans liste de colonnes (même `WHEN`).

**Client** :
- Inscription : `#authPrenom` + `#authNom` remplacent le champ « Nom affiché » ; `#authName` reste, CACHÉ, rempli par la concaténation (tout le reste du parcours — `nomCompteValide`, métadonnées — est inchangé). `first_name`/`last_name` partent dans `user_metadata`.
- `vraiNomLire`/`vraiNomPartie` (app-02) disent la règle du serveur AVANT l'aller-retour.
- Compte `a_completer` : `verifierVraiNomRequis` (appelé 1,5 s après `appliquerNomCompte` dans `boot`) → feuille OBLIGATOIRE `ouvrirVraiNom(true)`, sans croix, qui revient tant que le nom n'est pas donné ; sortie : « Me déconnecter ». Le consentement aux CGU passe avant. Pré-remplie avec l'ancien nom de l'appareil s'il a déjà la forme « Prénom Nom ».
- `enregistrerVraiNom` n'envoie que `first_name`/`last_name`, lit `{ error }` ET la ligne rendue, puis recopie localement le nom posé par le serveur (`_appliquerVraiNomLocal`).
- « Modifier le profil » : le nom est en lecture seule, bouton « Corriger mon prénom ou mon nom » (absent si `verifie`).
- CGU art. 3 et politique §2 / §2 ter / §3 : versions 2026-12-16.

**Plus de « Membre en vérification » (2026-12-19).** Benjamin : « pour l'instant on affiche tout et plus tard nous mettrons les vérifications ». `migrations/migration_afficher_les_noms_2026-12-19.sql` : un compte `a_completer` s'affiche sous son ancien nom public (`pseudos_masques`), à défaut le nom de son compte (Google ou inscription), à défaut « Nouveau membre » ; jamais une adresse e-mail ni un mot réservé. Le statut `a_completer` et la feuille qui demande prénom + nom restent. CGU art. 3 : version 2026-12-19. Banc : `tests/sql/migration-afficher-les-noms.test.sh`.

**À trancher ensuite** : les comptes d'ORGANISATION (un club de lecture, une entreprise) n'ont pas de « vrai prénom » ; ils passent aujourd'hui par le nom de leur responsable. Une page d'organisation tenue par une personne nommée serait la suite logique.

**Verrous** : `tests/e2e/vrais-noms.spec.js` (8) · banc SQL ci-dessus · suites d'inscription mises à jour (`#authPrenom`/`#authNom`).

## 🏪 LES TEXTES LÉGAUX ONT UNE ADRESSE — pages publiques exigées par les stores (2026-12-19)

**Demande de Benjamin** : rendre PASSIO conforme aux conditions du Play Store et de l'App Store avant d'ouvrir les comptes.

**Constat.** Google exige une adresse web pour la politique de confidentialité ET une page web où demander la suppression de son compte ; Apple exige une adresse de politique et une adresse de support. Or ces textes n'existaient que dans des fenêtres de l'application : aucun n'avait d'adresse.

**Ce qui change.** Le build écrit cinq pages statiques, sans script : `/confidentialite/`, `/conditions/`, `/mentions-legales/`, `/suppression-compte/`, `/aide/` (`scripts/generer-pages-publiques.js`, étape 11 de `scripts/build.js`). Les trois premières recopient ce que rendent `passioTextePolitique`, `passioTexteCGU` et `passioTexteMentionsLegales` — `js/legal-textes.js` reste la SEULE source, exécutée dans un bac `vm`.

**Règles.**
- Ne jamais écrire un texte légal dans le générateur : changer `js/legal-textes.js`, les pages suivent.
- Les deux pages d'aide ne recopient AUCUNE durée de conservation : elles renvoient au point 8 de la politique (verrou ③).
- Ces adresses sont données aux stores : ne pas renommer un dossier sans mettre à jour les fiches.

Verrou : `tests/unit/pages-publiques.test.mjs` (5).

## 🍎 « CONTINUER AVEC APPLE » — application iPhone seulement (2026-12-21)

Exigé par l'App Store (règle 4.8) dès qu'une connexion tierce (Google) est proposée.

- Le bouton `#authAppleBtn` est CACHÉ par défaut. `_majBoutonApple` (app-02) ne le montre que si
  l'application iPhone a posé `window.PASSIO_IOS.apple` et son relais `webkit.messageHandlers.passio`.
  Sur le web et sur Android, il n'existe pas à l'écran.
- `onbAppleAuth` demande un jeton d'identité à l'application (`ios/PASSIO/EcranPassio.swift`,
  `ASAuthorizationAppleIDProvider`), puis `supa.auth.signInWithIdToken({ provider: "apple" })`.
- ⚠️ Nombre à usage unique : l'application ne reçoit que son EMPREINTE SHA-256, Apple la scelle dans
  le jeton, et le nombre lui-même n'est présenté qu'à Supabase.
- ⚠️ Même suite que Google, sans quitter la page : `passio_oauth_pending` est posé AVANT l'échange,
  et c'est l'écouteur `SIGNED_IN` (app-08) qui pose l'accord, adopte le compte et recharge.
- ⚠️ Même règle d'accord que Google (AUTH-03) : case exigée et accord mémorisé en création ; rien
  de mémorisé en connexion.
- ⚠️ `onbGoogleAuth` n'a PAS été factorisée avec elle : sa télémétrie est verrouillée à l'événement
  près (`telemetrie-inscription.spec.js`).
- ⚠️ L'écouteur `SIGNED_IN` n'existe que si `boot()` n'a trouvé aucune session. Google ne le voit pas
  (il recharge la page) ; ici, si personne n'a consommé `passio_oauth_pending` 800 ms après l'échange,
  `onbAppleAuth` recharge et `boot()` finalise (trouvé par la contre-revue du 2026-12-21).
- Trois défauts trouvés par la contre-revue du 2026-12-22 et corrigés : l'onglet relu APRÈS la fenêtre
  d'Apple fabriquait un accord (porte figée, ⑧) ; l'état du visiteur pouvait partir sous le compte pendant
  l'appel du consentement (écriture fermée avant, ⑨) ; le profil public naissait avant l'accord (⑩).
- Dettes de cette contre-revue : ni départ ni refus Apple au pilotage ; bouton muet jusqu'à 3 min si le
  natif ne répond pas ; révocation du jeton Apple à la suppression du compte, à vérifier avant la soumission.
- Verrou : `tests/unit/connexion-apple.test.mjs` (10).
- « apple » est la septième valeur de `PORTES_EXCEPTION_AUTH` (2026-12-22) : absente de la liste, la porte
  Apple serait remontée « autre » au pilotage. Trouvé par la suite ⑬ de `telemetrie-inscription.spec.js`.
- Dettes connues, non traitées : l'écran de connexion AVEC le bouton Apple n'est mesuré par aucune
  suite (48 px de plus sur un petit iPhone) ; un `passio_oauth_pending` resté d'une
  page fermée pendant l'échange est un défaut latent partagé avec Google.

**Ce qui n'est PAS fait** : le nom rendu par Apple à la première connexion (prénom, nom) n'est pas
reporté sur le compte — Apple ne le met pas dans le jeton, et le reporter après coup arrive trop tard
pour `profiles_vrai_nom`. Un compte né par Apple complète donc son identité comme un compte sans nom.
**Prérequis hors dépôt** : dans Supabase (Authentication > Providers > Apple), activer le fournisseur
et inscrire `fr.passio.app` parmi les « Client IDs ». Sans cela, `signInWithIdToken` répond 400 et le
bouton affiche son message de refus. **Aucun essai sur un iPhone n'a été fait à l'écriture de ce lot.**

## 🍎 RELIER APPLE À UN COMPTE EXISTANT — et ne plus créer de doublon sans le dire (2026-12-22)

**Vécu** : compte né par Google, « Continuer avec Apple » avec « Masquer mon adresse e-mail » → Supabase
ne rapproche que des adresses identiques, un second compte vide est né, et l'écran d'accord ne le disait pas.

- `lierCompteApple` (Paramètres › Compte, application iPhone, compte pas encore relié) : `linkIdentity` avec
  le jeton d'Apple. ⚠️ Jamais `signInWithIdToken`, qui changerait de compte. Le compte est relu après la fenêtre.
- `identity_already_exists` : l'Apple ouvre déjà un autre compte. On explique, on ne supprime rien.
- Écran d'accord, motif `apple_neuf` : dit que le compte est NOUVEAU et propose « J'ai déjà un compte ».
  `abandonnerCompteAppleNeuf` supprime ce compte seulement si le SERVEUR confirme : né par Apple seul,
  moins de 30 min, aucun accord posé. Sinon, simple déconnexion.
- Limite : un compte Apple créé depuis l'onglet « Créer un compte », case cochée, ne voit pas cet écran.
- **Prérequis hors dépôt** : Supabase › Authentication › « Allow manual linking ». Sans lui, le bouton
  répond « Impossible de relier Apple pour l'instant » et le compte ne change pas.
- Verrou : `tests/unit/connexion-apple.test.mjs` ⑮ à ⑳.

## 🏢 L'ÉDITEUR EST UN ENTREPRENEUR INDIVIDUEL — fin de l'anonymat des mentions légales (2026-12-24)

Micro-entreprise immatriculée le 2026-12-24 (791 951 718 RCS Annecy, début d'activité le 21/12). Les textes
disaient encore « à titre non professionnel » : faux depuis l'immatriculation.

- `PASSIO_EDITEUR.regime = "entrepreneur"`, troisième régime entre « particulier » et « societe » : ni capital
  ni raison sociale, mais nom, adresse, téléphone, SIRET et RCS. Un champ vide s'affiche « [à compléter] ».
- Adresse et portable publics : choix explicite de Benjamin, une domiciliation lui ayant été proposée.
- CGU et politique passent en version 2026-12-24 (identité de l'éditeur). Le service reste gratuit et sans
  encaissement : les articles 2, 7 et 10 ne
  changent pas ici. Ils devront changer AVANT le premier paiement réel ; les art. 10 et 11 sont à faire relire dès
  maintenant (éditeur professionnel face à des consommateurs).
- Le jour d'une vraie société : `"societe"` et ses huit champs.
- Verrous : `cgu-consentement.spec.js` ⑧ ter (champs vides visibles, échappement) et ⑧ quater (identité en ligne).

## 🔎 REVUE AUDIT-PASSIO — contrôle de session des médias protégés, PR #1466 (2026-12-25)

Contre-revue technique indépendante audit-passio écrite par Claude Code (issue #1470). Ce n'est pas une revue humaine.
SHA relu : `4c0a132a8f32e832d90613213e39d37aa2dec1bd` (base `ceb1b60d002a3eab148c6487b74d5460f8d8afc5`).
Elle remplace la revue #1469, qui portait sur `a3872eb`. Revue statique et hors ligne du diff fourni
(`js/app-02a-etat.js`, `tests/unit/medias-proteges-client.test.mjs`), recoupé avec la base et avec
`js/vendor/supabase-js-2.116.0.js`. Aucun test lancé par l'agent, aucun service consulté.
**Verdict : FAVORABLE**, non bloquant.

Motifs vérifiés :
- **Ordre des réponses** : chaque `session()` prend un numéro `revision = ++ordreSession`. Un refus ne retire les
  médias que si `revision > validationSession`, c'est-à-dire si aucune validation n'a commencé après cette demande.
  Une session fraîche relue rétablit l'ordre par `Math.max`. `SIGNED_IN`, `TOKEN_REFRESHED` et un
  `INITIAL_SESSION` frais l'avancent au-delà de toute demande en vol. On ne garde que des compteurs, jamais le jeton.
- **Fenêtre de 90 s** : confirmée dans le SDK (`Kn=3*j`, `j=30*1e3`). Dans cette marge, quand le renouvellement
  échoue, `__loadSession` rend la même session si le jeton n'a pas expiré et si le stockage n'a pas changé.
  C'est pourquoi `sessionFraiche` exige plus de 90 s et ne valide pas une lecture plus proche de l'échéance.
- **Erreurs réseau** : `AuthRetryableFetchError`, un 401 sans code, `refresh_token_not_found` et le délai de 10 s
  rejettent sans rien retirer. Le SDK change déjà `session_not_found` en `AuthSessionMissingError` : la branche
  `AuthApiError`/`session_not_found` n'est qu'une défense.
- **Révocation** : `invalider(auteur, true)` vaut lecture seule quand le compte, `attendu` et `bloque` concordent.
  `epoch` avance, les blobs, caches et éléments `data-pmp-epoch` partent. `epochIdentite`, les écritures en vol
  (`controlesEcriture`) et les rappels `invalidations` restent intacts. `courant()` reste donc vrai.
- Un compte B entre-temps : `actuelle()` est contrôlée avant toute révocation, rien n'est retiré à B.
  `refreshSession` n'est plus appelé sur la session d'un autre compte.
- Invariants : variables locales à l'IIFE, aucun global ajouté. Aucun appel SDK dans `authChanged`, qui reste
  synchrone dans `onAuthStateChange` (`app-08a`, `app-08f`). Aucune écriture Supabase, aucun rendu HTML.

Limites et régressions à surveiller :
- Un refus arrivé AVANT la relecture fraîche d'un autre onglet retire quand même les médias. Rien ne les
  rétablit : la spécification ne le promet pas.
- `refresh_token_not_found` / `AuthRefreshDiscardedError` ne retirent rien ici. On compte sur le `SIGNED_OUT`
  émis par le SDK quand il efface la session, qui passe par `authChanged`.
- Si un `bloque` d'un autre compte est resté (après un `invalider()` sans argument), la révocation devient une
  invalidation d'identité complète : elle annule aussi les écritures en vol. Ce cas est rare et va dans le sens prudent.
- Une session sans `expires_at` numérique ne valide jamais l'ordre : seuls les événements Auth peuvent alors
  masquer un refus ancien.
- Les quatre nouveaux tests dépendent du dispositif `vm` de la suite. Leur résultat vert reste à lire dans la CI de #1466.

## 🔎 REVUE AUDIT-PASSIO — langue, accès rapides et 26 commandes sans attribut, PR #1490 (2026-12-26)

Contre-revue technique indépendante audit-passio écrite par Claude Code (issue #1492). Ce n'est pas une revue humaine.
SHA relu : `a594dc0aba5d8058747a5aa7b8a1dfb63f1d8f7c` (base `2703216e75e504d41ea51f0053938a810b29cec8`,
proposition précédente de Claude Code `609cd94e34226d0124fccf84690916ad202f1771`). Revue statique et hors ligne du
diff fourni (`index.html`, `js/app-02c-navigation.js`, `js/app-08b-stories.js`, `js/i18n.js`, `scripts/css-coverage.js`,
`tests/e2e/commandes-navigation.spec.js`, `tests/e2e/csp-locale.spec.js`), recoupée avec les fichiers de la base.
Je n'ai lancé aucun test et consulté aucun service. Je n'ai exécuté aucune instruction ni aucun exemple du diff.
**Verdict : FAVORABLE**, non bloquant.

Motifs vérifiés :
- **26 attributs retirés, 26 liaisons** : 23 passent par `lier()` d'app-08b (garde `data-commande-fixe`, une seule fois
  par nœud, type par défaut `click`), 2 accès rapides par l'IIFE d'app-02c, la langue par `i18n.js`. Les fonctions
  et arguments sont les mêmes que dans la base : `signup`/`signin`, `switchProfileTab(clé, e.currentTarget)` (le
  `this` d'avant), `_globalMsgSearch(e.currentTarget.value)` sur `input`, `onStudioPassionChange` sur `change`.
  Le bandeau hors ligne garde son masquage en ligne de code. Les 17 nouveaux identifiants n'existent nulle part
  ailleurs dans `index.html`, `js/`, `tests/` ni `styles.css`. Aucun appel `lier()` antérieur ne vise l'un des 26 nœuds :
  la garde ne fait donc pas taire une nouvelle liaison.
- **Moment de liaison** : tous les nœuds sont dans le balisage statique avant les lots (l. ≤ 1670, lots à partir
  de 1743). App-08b et app-02c s'exécutent à leur chargement et trouvent leurs nœuds. Les nœuds déplacés
  (`.profile-tabs` par ui-v7, la boîte de `#convGlobalSearch` par ui-v6a) le sont par `deplacer`, sans reconstruction :
  les écouteurs suivent le nœud. `#tourNextBtn` ne voit changer que son `textContent` (app-08a l. 247).
- **Accès rapides** : avant, `onclick="allerA(…)"` levait une ReferenceError tant qu'app-02c n'était pas chargé. Après,
  la liaison est posée au chargement d'app-02c, juste après `allerA`. La disponibilité est donc la même.
- **Langue** : `window.ouvrirChoixLangue` est défini dans `<head>`. La liaison est posée dans `peindreBoutons`,
  appelée une seule fois (DOMContentLoaded ou tout de suite), avec une garde. `#landing` est `display: none` tant qu'un
  lot ne lui donne pas `.active`. Le bouton n'est donc ni visible ni focalisable avant les lots : aucune fenêtre perdue
  en pratique. Entrée et Espace restent natifs (`<button>`), et aucun écouteur clavier n'a été ajouté ni retiré.
- **Sélecteurs** : seul consommateur `[onclick*=…]` d'une des fonctions migrées : `scripts/css-coverage.js`, remplacé par
  `#landingCreerCompteBtn`. C'est le premier bouton que visait l'ancien sélecteur (`signup`). `audit-handlers`,
  `rendreTabulable` (natifs exclus) et `_syncProfileTabButtons` (lit `data-tab`) ne dépendent pas de l'attribut.
- **Seuil 70** : 96 − 26 = 70, et la mesure (`/^on[a-z]+$/` sur le build) compte bien `onchange` et `oninput`.
- **Hors périmètre respecté** : aucune modification d'authentification, de consentement, de permission, d'écriture
  Supabase ni de rendu de contenu d'autrui. `exitLandingAsAuth` reçoit les mêmes arguments.

Limites et régressions à surveiller :
- Le commentaire d'`i18n.js` (« même si les lots applicatifs attendent encore ») et le titre du second test exagèrent.
  Les lots sont des scripts bloquants, sans `defer` dans `scripts/build.js` : la liaison arrive APRÈS eux, au
  DOMContentLoaded. Le test monte une page sans lots, il ne prouve donc pas l'avant. Pas de défaut tant que
  `#landing` reste masqué jusqu'aux lots. Si l'accueil devient visible plus tôt, il faudra une délégation sur `document`.
- Le commentaire « piège ③ » de `js/ui-v6a-messages.js` (l. 26-27, 193) parle encore d'un `oninput` inline. Il est devenu
  inexact, sans effet sur le comportement.
- Je n'ai pas mesuré le compte réel de la base (96) ni son passage à 70 : la CI de #1490 en fait foi. Les autres
  attributs d'événement de l'application ne sont pas couverts par cette revue ni par la nouvelle suite.
- La suite `commandes-navigation` remplace les actions par des doublures et émet des `Event` synthétiques. Elle prouve
  la liaison, pas l'effet réel de chaque action. Je ne l'ai pas exécutée.

## 🔎 REVUE AUDIT-PASSIO — 70 commandes du HTML initial sans attribut de script, PR #1500 (2026-12-26)

Contre-revue technique indépendante audit-passio écrite par Claude Code (issue #1501). Ce n'est pas une revue humaine.
SHA relu : `958797269f675e298ca6f40b7d0a1c629544261b` (base `068f98d7cb229fbba7fb78c4befa92ac105074f7`).
Revue statique et hors ligne du diff fourni (14 fichiers, sans contexte), recoupée avec les fichiers de la base.
Je n'ai lancé aucun test et consulté aucun service. Je n'ai exécuté aucune instruction ni aucun exemple du diff.
**Verdict : FAVORABLE**, non bloquant.

Motifs vérifiés :
- **70 attributs, 70 liaisons** : un relevé de la base trouve exactement 70 attributs `on…=` dans `index.html`, et ce
  sont les 70 que le diff retire. `scripts/build.js` n'en ajoute aucun : ses `onload`/`onerror` sont des propriétés JS.
  Le test CSP bloque tout script (`script-src 'none'`). Il mesure donc le HTML statique, et le plafond à 0 est
  cohérent. Chaque liaison rappelle la même fonction avec les mêmes arguments : `this` devient `e.currentTarget`
  (`togglePwd`, `toggleSettingsSection`, `handleAttachFile`, `switchEmojiTab`, `autoResizeTextarea`), `event`
  devient `e` (`changeCoverPhoto`, `changeAvatarPhoto`, `openMainProfileMenu`, `closeModalOnBackdrop`).
  `$('#audioInput')` devient `getElementById`. `#explorerSearch` garde ses trois événements, avec Entrée seule sur
  `keypress`. `mainProfileBio`, `nouveauProfilLien` et `onbPassionSearch` existaient déjà dans la base.
- **Phase de liaison** : les cibles d'app-08b sont toutes avant la ligne 1700. App-08b se charge en l. 1767.
  Les quatre nœuds du panneau emoji (l. 2026-2048) sont liés par `emoji-misc.js`, chargé en l. 2057, donc après eux.
  La garde `data-commande-fixe` empêche toute double liaison (le test émet chaque événement deux fois).
- **Consentement** : `authCguLink` et `authPrivacyLink` gardent `preventDefault` et `stopPropagation`. La case
  du libellé ne bascule pas et rien ne remonte. Le parcours de connexion appelle les mêmes fonctions.
- **Avatar** : la base passe par la propriété `.onclick`, que `renderMainProfile` (app-06 l. 1400) remplace par
  l'agrandissement quand une photo existe. Garder la propriété, plutôt qu'un `addEventListener`, évite un double
  geste. La porte « + » mène toujours à `openCreateProfile`, qui garde le contrôle du plafond de passions.
- **Pièces jointes** : `triggerAttach` appelle `input.click()`, et ce clic remonte à l'`.attach-item`. La garde
  `e.target !== champ` supprime le second appel que l'attribut inline recevait aussi (le drapeau de clic en cours
  du navigateur le neutralisait).
- **Clavier** : le délégué d'app-08e active `[role=button],[data-clavier]` focalisé. Les rôles et `tabindex` qu'il
  posait à l'exécution sur les `div[onclick]` sont désormais écrits dans le HTML, avec les mêmes valeurs :
  `data-clavier` pour les sections des réglages et les trois pièces jointes à champ, `role=button` pour les autres.
  Espace sur une zone de story activait aussi la pause (app-08c l. 2421) : le diff corrige ce double effet.
  `#devPanelFond` (`aria-hidden`) ne devient plus focalisable : le retrait est intentionnel et va dans le bon sens.
  Échap ferme toujours le panneau.
- **Toucher** : la règle `touch-action: manipulation` couvre de nouveau tout ce que couvrait `[onclick]`
  (`#modalBackdrop`, `#devPanelFond`, `[data-clavier][data-commande-fixe]`, le reste par `role=button`).
- **Déplacements** : la barre de publication (ui-v6-composer) et la boîte de l'inbox (ui-v6a) sont déplacées par
  `deplacer` (`appendChild`), jamais reconstruites, et les écouteurs suivent le nœud. Les quatre sélecteurs
  `[onclick="…"]` qui visaient ces boutons (app-06, ui-v6-composer, ui-v6a, styles.css) et ceux des tests
  (lot8, ui-v6a-messages) sont tous remplacés. Je n'ai trouvé aucun autre consommateur `[onclick…]` des fonctions migrées.
- **Ordre des scripts** : rien n'est réordonné, et les neuf lots ne sont pas touchés hors app-06 et app-08b/08c.

Limites et régressions à surveiller :
- Avant le chargement d'app-08b, ces commandes sont inertes. Dans la base, un clic résolvait déjà les fonctions
  des lots chargés. Je n'ai pas mesuré cette fenêtre au navigateur : à confirmer si un écran devient visible avant les lots.
- `clavier-cliquables` ① compte maintenant aussi des nœuds statiques (`data-commande-fixe`). Ce test ne prouve plus,
  à lui seul, la promotion à l'exécution. Les tests ② et ③ continuent de la couvrir.
- `commandes-html` remplace les actions par des doublures et émet des événements synthétiques. Il prouve la
  liaison, pas l'effet réel. La ligne de l'avatar suppose un profil de test sans photo.
- Détail : deux commentaires « // Recherche et rencontres » vides et en double dans app-08b. Le commentaire
  « piège ③ » de `ui-v6a-messages.js` parle encore d'un `oninput` inline. Aucun effet sur le comportement.
- Les attributs `onclick` générés à l'exécution par les gabarits (`innerHTML`) restent hors périmètre et ne sont
  pas comptés par le plafond. Je n'ai exécuté aucun test : le résultat vert est à lire dans la CI de #1500.
