/* ═══════════════════════════════════════════════════════════════════════════
   PASSIO — PREMIÈRE VISITE  (drapeau `first_run_experience_v1`)
   ───────────────────────────────────────────────────────────────────────────
   « L'application est elle-même le pitch. »

   Un visiteur qui n'a pas de compte entre DIRECTEMENT dans « Découvrir »,
   comprend la valeur du produit en s'en servant, et ne crée un compte qu'au
   moment où il tente une action engageante.

   ── DRAPEAU : ACTIF PAR DÉFAUT depuis le 2026-09-01 ────────────────────────
       (rien)                                            → ACTIF
       localStorage.passio_first_run_experience_v1 = "0"  → coupure prioritaire
       window.PASSIO_FIRST_RUN_V1 = false                → coupure en mémoire

   Le drapeau ne sait plus qu'ENLEVER — même patron qu'UI-3A et les lots UI-4 :
   aucune valeur positive n'active, et rien n'est écrit dans `localStorage`.
   Coupé ⇒ landing + onboarding + tour historiques, à l'octet près : ce module
   n'écrit alors rien, n'observe rien, et `entreeDirecte()` rend `false` pour
   que `boot()` appelle `showLanding()`.

   ⚠️ UN COMPTE EXISTANT N'ENTRE JAMAIS DANS CE PARCOURS, drapeau actif compris :
   `entreeDirecte()` sort sur sa garde `compteExistant()`. Le basculement ne
   change donc RIEN pour qui possède déjà un compte — il ne change la porte
   d'entrée que pour un appareil qui n'en a aucun.

   ⚠️ LE PARAMÈTRE `?passio_preview=first-run-v1` NE DÉCIDE PLUS RIEN, et sa
   persistance a été RETIRÉE avec lui. Elle existait pour une raison précise,
   qui a disparu avec le basculement : le parcours traverse une inscription, et
   la confirmation d'e-mail (SMTP Brevo, 2026-08-30) ramène la personne par un
   LIEN NEUF, donc sans le paramètre — sans persistance, elle aurait terminé son
   inscription hors du parcours qu'elle testait. Le défaut étant désormais
   « actif », ce lien neuf tombe sur le parcours de toute façon.

   ── CE QUE CE MODULE NE FAIT JAMAIS ────────────────────────────────────────
   • aucune écriture Supabase en mode invité — ni `signInAnonymously` (le
     chemin historique `onbSkipAuth` en crée un, celui-ci PAS), ni `supaInit`
     (qui upserte la ligne `profiles`), ni `supaSaveUserState` ;
   • aucune demande de géolocalisation, aucune demande de notification ;
   • aucune action à effet externe rejouée automatiquement après inscription ;
   • aucun desserrage de RLS : le fil invité lit ce que la policy
     « Lecture respectant les comptes privés » laisse déjà lire sans session.

   ── ARCHITECTURE ───────────────────────────────────────────────────────────
   IIFE `"use strict"` : n'expose que `window.PassioFirstRun` et
   `window.requireAuthentication` (aucun global de haut niveau → `audit:globals`
   reste vert). Chargé HORS du bloc BUILD:APP, donc inliné et exécuté AVANT
   le bloc app (`app/`, 9 scripts) en production : à l'évaluation, ni `state`, ni `boot`, ni
   `renderFeed` n'existent. Toute reprise passe donc par `passio:app-ready`
   avec compteurs remis à zéro, et par des `setTimeout` bornés — JAMAIS par
   `requestAnimationFrame` (il ne part pas sur une page qui ne compose pas de
   frames : onglet en arrière-plan, headless, machine saturée).
   ═════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var CLE_DRAPEAU   = "passio_first_run_experience_v1";
  var CLE_PREFS     = "passio_first_run_v1";
  var VERSION_PREFS = 1;
  var CLASSE_RACINE = "passio-first-run";

  // ══════════════════════════════════════════════════════════════════════════
  // 1. DRAPEAU
  // ══════════════════════════════════════════════════════════════════════════

  // ⚠️ ACTIF PAR DÉFAUT depuis le 2026-09-01, sur ordre de Benjamin (« allume »).
  // Le drapeau ne sait plus qu'ENLEVER — même patron qu'UI-3A et les lots UI-4 :
  // aucune valeur positive n'active, et RIEN n'est écrit dans `localStorage`.
  // Coupures, prioritaires sur tout : `window.PASSIO_FIRST_RUN_V1 = false` et
  // `localStorage.passio_first_run_experience_v1 = "0"`.
  //
  // ⚠️ La persistance de l'aperçu N'A PLUS LIEU D'ÊTRE, et c'est ce qui permet
  // de la retirer sans rouvrir le défaut qu'elle fermait. Elle existait pour une
  // raison précise : le parcours traverse une inscription, et la confirmation
  // d'e-mail ramène par un lien NEUF, donc sans `?passio_preview=…` — la
  // personne aurait terminé son inscription hors du parcours qu'elle testait.
  // Le défaut étant désormais « actif », ce lien neuf tombe sur le parcours de
  // toute façon. Le paramètre d'aperçu reste TOLÉRÉ mais ne décide plus rien.
  //
  // ⚠️ Le `"1"` d'un appareil qui a testé l'aperçu reste lu, et c'est voulu :
  // on cesse d'en écrire, on ne le renie pas. La coupure `"0"` est testée AVANT
  // lui, donc un kill switch posé sur un tel appareil gagne quand même.
  function actif() {
    if (window.PASSIO_FIRST_RUN_V1 === false) return false;
    var stocke = null;
    try { stocke = localStorage.getItem(CLE_DRAPEAU); } catch (e) {}
    if (stocke === "0") return false;
    return true;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 2. ACCÈS PRUDENT À L'ÉTAT DE L'APPLICATION
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ `state` est un `let` de portée SCRIPT déclaré dans app-01 : il n'est PAS
  // une propriété de `window` (`window.state` vaut toujours `undefined`), et il
  // vaut `null` — pas `undefined` — tant que `boot()` n'a pas fait
  // `state = loadState()`. Le motif `typeof state === "undefined" || !state.x`
  // lève donc un TypeError sur `null`, non rattrapé quand il vient d'un
  // `setTimeout` : c'est exactement ce qui a tué la reprise de `ui-v4b-fiche.js`
  // le 2026-08-28. D'où cet accesseur unique, sous `try`.
  function etat() {
    try { return (typeof state !== "undefined" && state) ? state : null; } catch (e) { return null; }
  }

  function appPrete() { return !!etat(); }

  // ⚠️ `MY_UID` N'EST PAS UNE PREUVE DE COMPTE, et c'est le piège central de ce
  // lot. `getMyUserId()` (app-08) FABRIQUE un identifiant local `u_xxxxxxxx` au
  // chargement du script — pour tout le monde, toujours — et l'écrit dans
  // `localStorage.passio_uid`. Tester « MY_UID est-il posé ? » rendait donc
  // TOUJOURS vrai : `entreeDirecte()` sortait par sa garde « compte existant »
  // et la landing historique s'affichait, drapeau actif. Mesuré au premier
  // démarrage réel — aucun test unitaire, aucune erreur, aucun symptôme.
  //
  // Le seul identifiant qui prouve un compte est un uuid Supabase. Le
  // placeholder local n'en a ni la forme ni le rôle : il ne sert qu'à attribuer
  // du contenu local à « moi » tant qu'aucun compte n'existe.
  var RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function uidSupabase() {
    var v = null;
    try { if (typeof MY_UID !== "undefined" && MY_UID) v = MY_UID; } catch (e) {}
    if (!v) { try { v = localStorage.getItem("passio_uid"); } catch (e) {} }
    return (typeof v === "string" && RE_UUID.test(v)) ? v : null;
  }

  // Un compte existe-t-il sur cet appareil ? Deux preuves, chacune suffisante :
  // `state.onboarded` (l'onboarding local a été mené à son terme) et un uuid
  // Supabase connu (un compte s'est déjà connecté ici, même si sa session n'est
  // pas encore rétablie au moment où `boot()` décide).
  //
  // ⚠️ EXIGENCE DU LOT : « Les utilisateurs déjà inscrits ou ayant terminé leur
  // onboarding ne doivent jamais être renvoyés dans le nouveau parcours. » Cette
  // fonction est le seul endroit qui en décide.
  function compteExistant() {
    var s = etat();
    if (s && s.onboarded) return true;
    if (uidSupabase()) return true;
    return false;
  }

  function estVisiteur() { return actif() && appPrete() && !compteExistant(); }

  // ══════════════════════════════════════════════════════════════════════════
  // LES TROIS REPÈRES ATTEIGNENT AUSSI UN COMPTE NEUF  (2026-09-12)
  // ──────────────────────────────────────────────────────────────────────────
  // Rapport d'essai réel : « les bulles de présentation ». Mesuré : elles
  // existent, mais `estVisiteur()` les éteignait à la seconde où un compte
  // existe — donc pour exactement les personnes à qui l'application est
  // envoyée. Quelqu'un qui explore d'abord sans compte les voit ; quelqu'un qui
  // crée son compte directement (lien de confirmation sur un appareil neuf,
  // chemin NORMAL depuis « Confirm email ») ne les voit JAMAIS, et ne peut même
  // pas les rejouer : « Revoir les repères » est masqué dès qu'un compte existe.
  // Même famille que le défaut du 2026-09-10 sur `filDecouverte()` : c'est
  // l'ÉTAT qui doit décider, jamais la présence d'un compte.
  //
  // ⚠️ CETTE FONCTION NE COUVRE QUE LES TROIS REPÈRES, JAMAIS LA CARTE DE
  // BIENVENUE. Le texte de la carte tranche tout seul : « Crée ton compte pour
  // les garder », « Personnaliser mon expérience » — c'est une carte de
  // CONVERSION, écrite pour un visiteur. La montrer à quelqu'un qui vient de
  // créer son compte serait sourd. `poserBienvenue` garde donc `estVisiteur()`.
  //
  // ⚠️ LE DISCRIMINANT NE PEUT PAS ÊTRE « PRÉFÉRENCES VIDES ». Un habitué qui se
  // connecte sur un téléphone neuf en a d'aussi vides : `adopterCompteConnecte`
  // vient de tout purger. On tranche donc sur l'ÉTAT DU COMPTE, par
  // `comptePasEncoreGarni()` — aucune passion voulue, personne de suivi — la
  // même autorité que `filDecouverte()` utilise depuis le 2026-09-10.
  //
  // ⚠️ ET IL FAUT ATTENDRE LE VERDICT D'HYDRATATION. Interrogé trop tôt,
  // `comptePasEncoreGarni()` dit « vide » pendant que `user_state` arrive
  // encore : on servirait les repères à quelqu'un qui utilise PASSIO depuis des
  // semaines. `window._etatCompteCharge` (app-02) est posé à CHAQUE sortie de
  // l'hydratation, y compris les précoces. Sans verdict, on s'abstient — le
  // silence est le bon sens de l'échec ici.
  var _rejeuDemande = false; // Une demande explicite vaut pour ce tour, sur cet appareil.
  function reperesAutorises() {
    if (!actif() || !appPrete()) return false;
    if (_rejeuDemande) return true;
    if (!compteExistant()) return true;                    // visiteur : inchangé
    if (window._etatCompteCharge !== true) return false;   // le compte n'a pas parlé
    return comptePasEncoreGarni();
  }

  // La présentation est-elle encore en cours ? Sert à mettre les aides
  // contextuelles historiques en pause tant qu'elle occupe l'écran.
  function reperesEnCours() {
    if (!reperesAutorises()) return false;
    var t = prefs().tour || {};
    return !t.abandonne && !t.termine;
  }

  // ⚠️ DEUX SYSTÈMES D'AIDE NE PEUVENT TOUJOURS PAS COHABITER À L'ÉCRAN, et
  // c'est `montrerHint` (app-02) qui consulte cette fonction. Sa garde lisait
  // `estVisiteur()` : dès que les repères atteignent un compte, elle ne protège
  // plus rien et les quatre aides contextuelles se superposeraient aux trois
  // repères — le défaut exact mesuré en capture 390 px (« une bulle POSÉE SUR
  // la carte de bienvenue »).
  //
  // ⚠️ LA BRANCHE VISITEUR EST RENDUE À L'OCTET PRÈS : pour lui, la pause dure
  // toute la session, comme avant. Pour un COMPTE, elle ne dure que le temps de
  // la présentation — sans quoi on lui retirerait des aides qu'il recevait
  // hier.
  function aidesHistoriquesEnPause() {
    if (!actif() || !appPrete()) return false;
    if (!compteExistant()) return true;      // visiteur : comportement inchangé
    return reperesEnCours();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 3. PRÉFÉRENCES LOCALES DU VISITEUR — format VERSIONNÉ
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Clé dédiée, séparée de `passio_mvp_state_v1` : c'est ce qui permet à la
  // migration vers le compte d'être idempotente et relançable (elle a une
  // source distincte de sa cible). N'y entre QUE des identifiants — jamais de
  // média, de base64, d'adresse, ni le moindre texte saisi.
  function prefsVides() {
    return {
      v: VERSION_PREFS,
      passions: [],      // ids de passions du catalogue
      specialites: [],   // ids de spécialités (rattachées à une passion)
      intents: [],       // envies du Fil
      tour: {},          // { decouvrir:1, rencontrer:1, creer:1, abandonne:1 }
      bienvenue: "",     // "" | "vue" | "fermee"
      retour: null,      // { screen, hash } — jamais de contenu, juste une route
      migre: false,
      debut: 0
    };
  }

  var _prefsCache = null;

  function prefs() {
    if (_prefsCache) return _prefsCache;
    var brut = null;
    try { brut = localStorage.getItem(CLE_PREFS); } catch (e) {}
    var o = null;
    if (brut) { try { o = JSON.parse(brut); } catch (e) { o = null; } }
    // Version inconnue (future, ou fichier corrompu) : on repart d'un objet
    // vide plutôt que de raisonner sur une forme qu'on ne connaît pas.
    if (!o || typeof o !== "object" || o.v !== VERSION_PREFS) o = prefsVides();
    var d = prefsVides();
    if (!Array.isArray(o.passions))    o.passions = d.passions;
    if (!Array.isArray(o.specialites)) o.specialites = d.specialites;
    if (!Array.isArray(o.intents))     o.intents = d.intents;
    if (!o.tour || typeof o.tour !== "object") o.tour = {};
    _prefsCache = o;
    return o;
  }

  function sauverPrefs() {
    try { localStorage.setItem(CLE_PREFS, JSON.stringify(prefs())); } catch (e) {}
  }

  function oublierPrefs() {
    _premierFil = null;
    _prefsCache = null;
    try { localStorage.removeItem(CLE_PREFS); } catch (e) {}
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 4. TÉLÉMÉTRIE — identifiants et compteurs seulement
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ `js/telemetry.js` filtre `meta` par une liste NOIRE de noms de clés
  // (`DENY_KEY`) : elle rejette `label`, `name`, `title`, `query`, `search`,
  // `city`, `email`… mais laisserait passer une clé nouvelle porteuse de texte.
  // La garantie vient donc de ce qu'on ENVOIE : ici, uniquement des nombres et
  // des mots-clés fermés (`ctx` ∈ liste finie ci-dessous). Jamais un libellé de
  // passion, jamais une recherche libre, jamais une position.
  function tel(nom, meta) {
    try { if (window.tel && window.tel.action) window.tel.action(nom, meta || {}); } catch (e) {}
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 5. CATALOGUE — spécialités et synonymes, en COUCHE ADDITIVE
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ AUCUNE PASSION N'EST REDÉFINIE ICI. La source de vérité reste
  // `PASSIONS` (app-01, socle canonique minimal embarqué — ADR-010) complétée
  // par le référentiel serveur : ce module lit `allPassions()` / `passionById()`
  // et n'en garde aucune copie. Ce qui suit est une couche PAR-DESSUS, indexée
  // par identifiant de passion existant, qui n'apporte que ce que le catalogue
  // n'a pas encore : des spécialités et des synonymes de recherche.
  //
  // `specialitesDe()` et `chercher()` restent les deux SEULS points de lecture
  // de cette couche : la remplacer un jour par le référentiel plat en entier
  // (ses 5 001 entrées et leur champ `broader`) ne demandera de toucher qu'eux.
  //
  // ⚠️ CE QU'UNE SPÉCIALITÉ FAIT : elle sélectionne sa passion parente ET
  // s'ajoute elle-même aux intérêts du fil. Ce qu'elle ne fait pas : rendre
  // quoi que ce soit publiable — `estPassionCanonique` (app-02) reste la seule
  // autorité de publication, et la clé étrangère de `posts.passion_id` la
  // dernière barrière.
  //
  // ⚠️ CHAQUE SPÉCIALITÉ EST UNE VRAIE PASSION DU RÉFÉRENTIEL, ET C'EST TOUT
  // L'INTÉRÊT (corrigé le 2026-09-02). Les identifiants étaient auparavant
  // fabriqués ici (« sport:velo ») : ils ne désignaient rien que le reste de
  // l'application sache lire, donc ils ne pouvaient PAS entrer dans
  // `_activeFeedPassions` — le fil ne retenait que la passion PARENTE. Quelqu'un
  // qui choisissait « Sport » puis « Vélo » validait, arrivait sur le fil, et n'y
  // voyait que « Sport » : son choix précis était enregistré et sans le moindre
  // effet. Mesuré à l'écran par Benjamin.
  //
  // Chaque ligne porte donc l'identifiant CANONIQUE du référentiel plat
  // (`data/passions/*.js`, 5 001 passions) et son libellé, recopié de la même
  // source. `tests/e2e/first-run.spec.js` et `npm run passions:verifier`
  // refusent un identifiant qui n'y existerait pas : une faute de frappe ne peut
  // pas survivre à la CI.
  //
  // Format : passion parente → [[identifiant canonique, libellé], …]
  var SPECIALITES = {
    musique:     [["musique-guitare","Guitare"],["musique-piano","Piano"],["musique-chant","Chant"],["musique-beatmaking","Beatmaking"],["musique-batterie","Batterie"]],
    photo:       [["photo-argentique","Argentique"],["photo-portrait","Portrait"],["photo-street-photo","Street photo"],["photo-paysage","Paysage"],["photo-retouche","Retouche"]],
    voyage:      [["voyage-randonnee-voyage","Voyage en randonnée"],["voyage-road-trip","Road trip"],["voyage-backpacking","Backpacking"],["voyage-vanlife","Vanlife"],["voyage-city-break","City break"]],
    cuisine:     [["cuisine-patisserie","Pâtisserie"],["cuisine-vegan","Vegan"],["cuisine-boulangerie","Boulangerie"],["cuisine-barbecue","Barbecue"],["cuisine-fermentation","Fermentation"]],
    sport:       [["running","Course à pied"],["sport-escalade","Escalade"],["cyclisme","Vélo et cyclisme"],["fitness-musculation","Musculation"],["nautisme-nage","Natation"]],
    litterature: [["litterature-romans","Romans"],["litterature-poesie","Poésie"],["litterature-manga","Manga"],["litterature-ecriture","Écriture"],["litterature-club-lecture","Club de lecture"]],
    cinema:      [["cinema-courts-metrages","Courts-métrages"],["cinema-realisation","Réalisation"],["cinema-cineclub","Ciné-club"],["cinema-documentaires","Documentaires"]],
    tech:        [["dev","Développement et code"],["ia","Intelligence artificielle"],["tech-hardware","Hardware"],["design-design-produit","Design produit"],["tech-domotique","Domotique"]],
    art:         [["art-dessin","Dessin"],["art-peinture","Peinture"],["art-ceramique","Céramique"],["art-illustration","Illustration"],["art-street-art","Street art"]],
    jardinage:   [["jardinage-potager","Potager"],["jardinage-permaculture","Permaculture"],["jardinage-plantes-interieur","Plantes d'intérieur"],["jardinage-bonsai","Bonsaï"]],
    metier:      [["metier-menuiserie","Menuiserie"],["mode-couture","Couture"],["metier-maroquinerie","Maroquinerie"],["metier-forge","Forge"],["metier-bijouterie","Bijouterie"]],
    jeuxvideo:   [["jeuxvideo-indie","Jeux indés"],["jeuxvideo-retrogaming","Rétrogaming"],["jeuxvideo-esport","Esport"],["jeuxvideo-game-design","Game design"],["jeux-jeux-de-role","Jeux de rôle"]],
    yoga:        [["yoga-hatha","Hatha yoga"],["yoga-vinyasa","Vinyasa"],["yoga-meditation","Méditation"],["yoga-respiration","Respiration"],["yoga-sophrologie","Sophrologie"]],
    mode:        [["mode-upcycling","Upcycling"],["mode-vintage","Vintage"],["mode-stylisme","Stylisme"],["mode-sneakers","Sneakers"]],
    danse:       [["danse-hip-hop","Hip-hop"],["danse-contemporaine","Danse contemporaine"],["danse-salsa","Salsa"],["danse-classique-danse","Danse classique"],["danse-afro","Danse afro"]],
    podcast:     [["podcast-interviews","Interviews"],["podcast-fiction-audio","Fiction audio"],["podcast-montage-audio","Montage audio"],["podcast-radio","Radio"]],
    moto:        [["moto-roadster","Roadster"],["moto-trail-moto","Moto trail"],["moto-mecanique","Mécanique"],["moto-balade","Balade"],["moto-custom","Custom"]],
    animaux:     [["animaux-chiens","Chiens"],["animaux-chats","Chats"],["sport-equitation","Équitation"],["animaux-aquariophilie","Aquariophilie"],["animaux-ornithologie","Ornithologie"]],
    actu:        [["actu-geopolitique","Géopolitique"],["sciences","Sciences"],["nature-climat","Climat"],["actu-medias","Médias"]]
  };

  // Index inverse spécialité → passion parente, construit une fois. Le premier
  // parent déclaré gagne : une même passion ne se rattache qu'à un seul bloc de
  // chips, sinon la décocher depuis un bloc la laisserait cochée dans l'autre.
  var _PARENT_SPEC = null;
  function parentSpec() {
    if (_PARENT_SPEC) return _PARENT_SPEC;
    _PARENT_SPEC = Object.create(null);
    Object.keys(SPECIALITES).forEach(function (pid) {
      SPECIALITES[pid].forEach(function (s) {
        if (!_PARENT_SPEC[s[0]]) _PARENT_SPEC[s[0]] = pid;
      });
    });
    return _PARENT_SPEC;
  }

  // Synonymes de RECHERCHE des passions. Le libellé du catalogue est toujours
  // cherché en plus — ceci ne fait qu'ajouter des portes d'entrée.
  //
  // ⚠️ LES PORTES QU'UN LIBELLÉ PERD, CETTE TABLE LES REPREND. Aligner les
  // spécialités sur le référentiel (2026-09-02) a changé quelques libellés :
  // « Travail du bois » est devenu « Menuiserie », « Sac à dos » « Backpacking »,
  // « Photo de rue » « Street photo », « BD & manga » « Manga »… La recherche
  // lisait ces mots-là dans le libellé et ne les lit plus. Un correctif qui
  // retire des portes d'entrée est un correctif qui coûte quelque chose : les
  // mots perdus sont donc réinscrits ici, où ils n'ont aucun effet de bord.
  var SYNONYMES = {
    musique: ["zik","concert","instrument","son"],
    photo: ["appareil","photographie","argentique","objectif","photo de rue","paysage"],
    voyage: ["vacances","aventure","monde","trip","sac a dos","sac à dos","van life"],
    cuisine: ["food","recette","chef","gastronomie","vegetale","végétale","boulange"],
    sport: ["fitness","running","entrainement","muscu","velo","vélo"],
    litterature: ["livre","lecture","bouquin","roman","bd","bande dessinee","bande dessinée"],
    cinema: ["film","serie","realisation","video","court metrage","court-métrage"],
    tech: ["informatique","code","ia","numerique","geek"],
    art: ["dessin","peinture","creation","artiste"],
    jardinage: ["plantes","potager","jardin","nature"],
    metier: ["artisanat","bricolage","diy","fait main","artisan","bois","travail du bois","metal","métal"],
    jeuxvideo: ["gaming","jeu","console","gamer","creation de jeux","création de jeux"],
    yoga: ["bien-etre","meditation","zen","relaxation","sophrologie"],
    mode: ["style","vetement","fringues","couture"],
    danse: ["danser","choregraphie","bal"],
    podcast: ["audio","emission","micro","radio"],
    moto: ["deux roues","scooter","biker","roadtrip"],
    animaux: ["chien","chat","animalier","pet"],
    actu: ["news","information","journal","monde","politique"]
  };

  // Les 12 passions mises en avant dans le panneau (§ « 10 à 12 passions
  // populaires »). Filtrées contre le catalogue réel : une passion retirée du
  // socle ne doit pas laisser un trou.
  var POPULAIRES = ["musique","sport","cuisine","voyage","photo","art","cinema","tech","jeuxvideo","yoga","litterature","moto"];

  // ── POPULAIRES EN DIRECT (2026-10-06) ─────────────────────────────────────
  // La liste ci-dessus est écrite à la main depuis le lot. Mesuré le 2026-10-06
  // sur 90 jours de publications visibles d'un visiteur : Yoga 8 (2 auteurs),
  // Podcast 2, puis Musculation, Photo, Voyage, Tech, Cuisine — et RIEN en
  // Musique, Sport ni Art, trois des quatre premières tuiles. Un visiteur qui
  // coche ce qu'on lui montre en premier arrivait sur un fil sans une seule
  // publication de sa passion.
  // Désormais les passions où des gens PUBLIENT passent en tête. La lecture est
  // celle du fil invité (clé anon, mêmes policies : la publication d'un compte
  // privé n'y compte pas, le visiteur ne la verrait pas). La liste écrite
  // COMPLÈTE, elle ne disparaît jamais : au plus 8 tuiles vivantes, donc au
  // moins 4 grands domaines toujours là ; sans réponse, rien ne change.
  var NB_POPULAIRES = 12;
  var POPULAIRES_VIVANTES_MAX = 8;
  var POPULAIRES_FENETRE_J = 90;
  var POPULAIRES_ECHANTILLON = 300;
  var _populairesVivantes = null;   // identifiants classés ; null = rien n'est revenu
  var _populairesEnVol = false;

  // PURE. Lignes `{ passion_id, author_id, created_at }` → identifiants classés :
  // d'abord le nombre de PERSONNES qui publient (un seul compte prolixe ne fait
  // pas une communauté), puis le nombre de publications, puis la plus récente.
  // Un identifiant réservé (`_parDefaut`, profil de remplissage) n'est une
  // passion nulle part — ni ici.
  function classerPopulaires(lignes) {
    var par = Object.create(null);
    (Array.isArray(lignes) ? lignes : []).forEach(function (l) {
      var id = l && l.passion_id;
      if (typeof id !== "string" || !id || id.charAt(0) === "_") return;
      var e = par[id] || (par[id] = { id: id, auteurs: Object.create(null), n: 0, dernier: "" });
      if (l.author_id) e.auteurs[String(l.author_id)] = 1;
      e.n++;
      var t = String(l.created_at || "");
      if (t > e.dernier) e.dernier = t;
    });
    return Object.keys(par).map(function (k) { var e = par[k]; e.a = Object.keys(e.auteurs).length; return e; })
      .sort(function (x, y) { return (y.a - x.a) || (y.n - x.n) || (y.dernier > x.dernier ? 1 : y.dernier < x.dernier ? -1 : 0); })
      .map(function (e) { return e.id; });
  }

  function catalogue() {
    try {
      if (typeof allPassions === "function") {
        var l = allPassions();
        if (Array.isArray(l) && l.length) return l;
      }
    } catch (e) {}
    try { if (typeof PASSIONS !== "undefined" && Array.isArray(PASSIONS)) return PASSIONS; } catch (e) {}
    return [];
  }

  // ⚠️ `passionById()` NE REND JAMAIS `null` : sur un identifiant inconnu elle
  // rend un objet de repli `{ emoji: "✨", label: "Passion", … }` SANS `id`.
  // L'utiliser comme test d'existence rendait donc TOUJOURS vrai — et la
  // migration transférait au compte des identifiants morts, produisant un filtre
  // de fil qui ne montre rien, sans explication. Mesuré par le test de
  // migration, pas déduit.
  //
  // Le seul discriminant fiable est la liste BLANCHE du référentiel
  // (`estPassionCanonique`, ADR-010) — ni le drapeau `custom`, ni le préfixe
  // `custom_`, qui ne couvrent ni « autre », ni « test », ni la chaîne vide.
  function passionConnue(id) {
    if (typeof id !== "string" || !id) return false;
    try { if (typeof estPassionCanonique === "function") return estPassionCanonique(id); } catch (e) {}
    var l = catalogue();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return true;
    return false;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LE RÉFÉRENTIEL PLAT DANS CE PANNEAU — 2026-09-12
  // ──────────────────────────────────────────────────────────────────────────
  // ⚠️ CE PANNEAU NE CHERCHAIT QUE DANS LE SOCLE EMBARQUÉ : 19 passions. Taper
  // « ski » rendait « Aucune passion ne correspond. Essaie un autre mot. »
  // alors que la production porte 5 003 passions actives, dont 15 de ski
  // (mesuré le 2026-09-12). C'est EXACTEMENT le défaut corrigé le 2026-09-03
  // sur la page « Rechercher » (`_exChercherPassions`, app-07) — le correctif
  // n'était jamais venu jusqu'ici, c'est-à-dire jusqu'au SEUL écran que tout
  // nouveau visiteur traverse. Rapporté à l'écran par Benjamin, pas déduit.
  //
  // ⚠️ UNE PASSION QUE CE PANNEAU A MONTRÉE EST RÉELLE PAR CONSTRUCTION : elle
  // vient du référentiel, donc de la table `passions`. La re-soumettre à
  // `estPassionCanonique` la ferait JETER EN SILENCE par `interetsDuVisiteur`
  // tant que le Set du référentiel n'est pas rempli — on choisit « Ski alpin »,
  // on valide, et le fil ne change pas. C'est le piège déjà nommé plus haut
  // pour les spécialités ; le registre ci-dessous est la même réponse.
  //
  // ⚠️ ON N'INSCRIT RIEN DANS LA LISTE BLANCHE DE PUBLICATION, et la première
  // version de ce lot le faisait (`enregistrerPassionCanonique`). Elle affirmait
  // « on n'y inscrit QUE ce que le référentiel a rendu » — le code ne le
  // vérifiait pas : quand le `fetch` échoue, `charger()` bâtit ses données
  // depuis `repliHorsLigne()`, c'est-à-dire le socle PLUS `state.user.profiles`,
  // dont rien ne vient de la table `passions`. Une recherche pouvait donc rendre
  // un `custom_*` et le lot le déclarait publiable (mesuré : `false` → `true`).
  // `estPassionCanonique` reste la SEULE autorité de publication, et un lot
  // d'AFFICHAGE n'y touche pas. `_refVues` suffit à ce qu'on corrige ici.
  var _refVues = Object.create(null);

  function memoriserPassionRef(p) {
    if (!p || typeof p.id !== "string" || !p.id) return null;
    var meta = { id: p.id, emoji: p.emoji || "\u2728", label: p.label || "Passion", color: p.color };
    _refVues[p.id] = meta;
    return meta;
  }

  // ⚠️ `_refVues` NE SURVIT PAS À UN RECHARGEMENT, et s'y fier seul rouvrait le
  // défaut au tour suivant : rouvrir le panneau et valider un ajout faisait
  // JETER la passion déjà choisie par `interetsDuVisiteur` (mesuré). Pire,
  // `migrerPreferences` passe par le même chemin et tourne APRÈS le
  // `location.reload()` de « Se connecter » — c'est-à-dire au moment exact où
  // le choix devient durable.
  //
  // Le référentiel plat, lui, est le MIROIR de la table `passions` : s'il
  // connaît l'identifiant, la passion existe. Cette réponse-là se refabrique à
  // chaque session, sans rien persister.
  //
  // ⚠️ SAUF EN REPLI HORS LIGNE : `repliHorsLigne()` fabrique ses entrées depuis
  // le socle et `state.user.profiles`, donc `parId` y répondrait sur des
  // identifiants qui ne viennent pas de la base. On l'exclut explicitement.
  function passionPlate(id) {
    if (typeof id !== "string" || !id) return null;
    try {
      var m = window.PassioPassions;
      if (!m || !m.actif() || !m.pret() || m.horsLigne()) return null;
      var p = m.parId(id);
      if (!p || !p.id) return null;
      return { id: p.id, emoji: p.emoji || "\u2728", label: p.label || "Passion", color: p.color };
    } catch (e) { journal("passion_plate", e); return null; }
  }

  // Les métadonnées d'affichage d'une passion CONNUE. Rend `null` pour tout le
  // reste — c'est ce que `passionById` aurait dû faire.
  function metaPassion(id) {
    if (typeof id === "string" && _refVues[id]) return _refVues[id];
    var plate = passionPlate(id);
    if (plate) return plate;
    if (!passionConnue(id)) return null;
    try { if (typeof passionById === "function") return passionById(id) || null; } catch (e) {}
    var l = catalogue();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  function specialitesDe(passionId) {
    var brut = SPECIALITES[passionId];
    if (!Array.isArray(brut)) return [];
    return brut.map(function (s) { return { id: s[0], label: s[1], passion: passionId }; });
  }

  // Une spécialité n'existe que rattachée à une passion VIVANTE du catalogue :
  // c'est ce qui garantit qu'un identifiant retenu par la migration désigne
  // toujours quelque chose.
  //
  // ⚠️ ON N'INTERROGE PAS `metaPassion(id)` SUR LA SPÉCIALITÉ ELLE-MÊME, et
  // c'est délibéré. `metaPassion` passe par `estPassionCanonique`, qui ne
  // connaît hors ligne que les 19 du socle embarqué et n'apprend les 5 000
  // autres qu'après une réponse de la table `passions` — attendre cette réponse
  // ferait retomber le choix précis sur sa passion parente, EN SILENCE et de
  // façon intermittente. C'est exactement le défaut qu'on corrige. La table
  // ci-dessus est vérifiée contre `data/passions/` par la CI : elle est déjà la
  // preuve que l'identifiant existe. Un intérêt de LECTURE n'a de toute façon
  // besoin d'aucune autorisation serveur — le filtre du fil est local.
  function specialiteValide(id) {
    if (typeof id !== "string" || !id) return false;
    var parent = parentSpec()[id];
    return !!(parent && metaPassion(parent));
  }

  function passionDeSpecialite(id) {
    if (typeof id !== "string" || !id) return "";
    var parent = parentSpec()[id];
    if (parent) return parent;
    // ⚠️ COMPATIBILITÉ AVEC LES PRÉFÉRENCES DÉJÀ POSÉES SUR UN APPAREIL. Avant
    // le 2026-09-02 une spécialité s'écrivait « <passion>:<spécialité> ». Ces
    // identifiants-là ne désignent aucune passion réelle — `specialiteValide`
    // les refuse donc — mais on sait encore lire la passion parente qu'ils
    // portaient, et c'est elle qui doit survivre à la mise à jour.
    var i = id.indexOf(":");
    return i > 0 ? id.slice(0, i) : "";
  }

  // Normalisation de recherche : minuscules, accents retirés. `normalize` est
  // disponible partout où l'app tourne (iOS 10.3+, Chrome 34+) ; le repli ne
  // sert qu'aux environnements exotiques et dégrade sans casser.
  function norm(s) {
    var t = String(s || "").toLowerCase();
    try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return t.trim();
  }

  // Recherche COMMUNE passions / spécialités / synonymes (exigence du lot).
  // Rend une liste de passions à afficher, chacune éventuellement accompagnée
  // des spécialités qui ont provoqué la correspondance.
  function chercher(terme) {
    var q = norm(terme);
    var liste = catalogue();
    if (!q) return liste.map(function (p) { return { passion: p, specialites: [] }; });
    var out = [];
    liste.forEach(function (p) {
      var touche = norm(p.label).indexOf(q) !== -1 || norm(p.id).indexOf(q) !== -1;
      if (!touche) {
        var syn = SYNONYMES[p.id] || [];
        for (var i = 0; i < syn.length; i++) { if (norm(syn[i]).indexOf(q) !== -1) { touche = true; break; } }
      }
      var specs = specialitesDe(p.id).filter(function (s) { return norm(s.label).indexOf(q) !== -1; });
      if (touche || specs.length) out.push({ passion: p, specialites: specs });
    });
    return out;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 6. LIENS PROFONDS — priorité absolue, le tour est simplement DIFFÉRÉ
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Les routages existants (`#reel=` en app-06, `#irl-event-` et
  // `#irl-checkin-` en app-07) attendent que l'application soit prête et
  // ouvrent eux-mêmes leur destination. Ce module ne les double PAS : il se
  // contente de ne rien poser par-dessus. La carte de bienvenue et le tour
  // attendent que l'écran redevienne le Fil, sans overlay ouvert.
  // ⚠️ LE HASH D'ARRIVÉE N'EST PAS CELUI QU'ON RETROUVE. Mesuré : ouvrir
  // `#irl-event-e1` amène `openEventDetails`, qui repose `#event-e1`. Un test
  // qui n'aurait retenu que la forme d'ENTRÉE aurait conclu que le lien profond
  // était perdu, alors que la destination était bien ouverte. Les deux formes
  // sont donc reconnues — mais la vérité, c'est l'ÉCRAN, pas le hash : voir
  // `ecranOccupe()`, qui regarde ce qui est réellement affiché.
  // `user-` : le lien de partage d'un profil (app-06, 2026-10-03).
  // `passion-` : le lien de partage de la page d'une passion (app-06, 2026-12-12).
  var RE_LIEN_PROFOND = /^#(reel=|irl-event-|irl-checkin-|event-|post-|user-|passion-|profil-|conv-)/;

  function lienProfond() {
    try { return RE_LIEN_PROFOND.test(window.location.hash || ""); } catch (e) { return false; }
  }

  // Une destination est-elle en train d'occuper l'écran ? On ne pose jamais la
  // carte de bienvenue ni une bulle par-dessus : le lecteur de bobines est en
  // z-index 9999, la fiche d'activité en 200, les feuilles basses en 1200 —
  // une bulle « non bloquante » posée dessous serait dans le DOM et INVISIBLE.
  function ecranOccupe() {
    try {
      if (lienProfond()) return true;
      if (typeof reelsState !== "undefined" && reelsState && reelsState.open) return true;
    } catch (e) {}
    if (document.getElementById("invitationApercu")) return true;   // invitation privée sans compte (app-07)
    var m = document.getElementById("modalBackdrop");
    if (m && m.classList.contains("active")) return true;
    // ⚠️ La fiche d'activité N'A PAS de classe d'état : elle reste dans le DOM et
    // c'est `style.display` qui l'ouvre et la ferme (`openEventDetails`,
    // `closeEventDetails`). Chercher une classe « active » ou « open » rendait
    // TOUJOURS false — et une bulle d'aide était posée par-dessus une fiche
    // ouverte par lien profond, soit exactement ce que « le tour est différé »
    // interdit. Mesuré, pas déduit.
    var ev = document.getElementById("eventDetailPage");
    if (ev && ev.style && ev.style.display !== "none" && ev.style.display !== "") return true;
    // Même mécanique pour la page d'une publication, que le lien `#post-<id>`
    // (app-06) ouvre — et dont il NETTOIE le hash avant : `lienProfond()` ne la
    // voit donc plus, seul son affichage la dit.
    var pd = document.getElementById("postDetailPage");
    if (pd && pd.style && pd.style.display !== "none" && pd.style.display !== "") return true;
    // Feuille basse / panneau plein écran ouverts par un autre lot.
    if (document.querySelector("#storyViewer.active, #v2CreateSheet:not([hidden]), .ctx-tools-root.open, #convFullpage.active, #conv-fullpage.active")) return true;
    // Les Paramètres (2026-11-20, contre-revue du parcours du nouvel inscrit) :
    // une bulle posée pendant qu'ils sont ouverts tombait SOUS leur fond
    // (z-index 9000 contre 49999) et prenait le focus clavier sur un bouton
    // invisible. La fenêtre s'est allongée quand la bulle a appris à attendre la
    // fin d'un toast (3,3 s au lieu de 0,7).
    var dp = document.getElementById("devPanel");
    if (dp && dp.classList.contains("active")) return true;
    var l = document.getElementById("landing");
    if (l && l.classList.contains("active")) return true;
    var o = document.getElementById("onboarding");
    if (o && o.classList.contains("active")) return true;
    return false;
  }

  function ecranActif() {
    var s = document.querySelector(".screen.active");
    return s ? String(s.id || "").replace(/^screen-/, "") : "";
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 7. CONTENU PUBLIC EN LECTURE SEULE
  // ══════════════════════════════════════════════════════════════════════════
  //
  // La policy « Lecture respectant les comptes privés » (migration_posts_privacy_rls)
  // autorise déjà, SANS session, la lecture des publications dont l'auteur n'est
  // pas privé : `auth.uid()` vaut NULL et la deuxième branche du OU suffit. On
  // utilise donc les VRAIES données publiques — aucune RLS n'est desserrée, et
  // aucun contenu privé, « abonnés uniquement » ou de conversation n'est demandé.
  //
  // ⚠️ Ce chemin ne passe SURTOUT PAS par `supaInit()`, qui écrit : il upserte la
  // ligne `profiles` du compte courant (`supaEnsureProfileExists`) et déclenche
  // `supaSaveUserState`. En mode invité, MY_UID est nul et ces écritures seraient
  // soit refusées, soit — pire — attribuées à l'identifiant d'un compte
  // précédemment vu sur cet appareil.
  var _contenuCharge = false;

  function chargerContenuPublic() {
    if (_contenuCharge) return;
    _contenuCharge = true;
    var s = etat();
    if (!s) return;
    // Lecture seule, best-effort : un échec laisse le contenu de démonstration
    // en place, ce qui reste un fil vivant. Aucun `catch` muet — on trace.
    var lancement = window.PassioLancement;
    try {
      if (typeof supaLoadPosts === "function") {
        // L'écran de lancement attend ce fil : sinon il se lève sur les exemples.
        if (lancement) lancement.attendre();
        supaLoadPosts().then(function (posts) {
          if (!Array.isArray(posts) || !posts.length) return;
          var s2 = etat(); if (!s2) return;
          var ids = new Set(posts.map(function (post) { return post.id; }));
          s2.supabasePosts = posts.concat((window._feedExtraPosts || []).filter(function (post) { return !ids.has(post.id); }));
          rendreFil();
          return ids;
        }).catch(function (e) { journal("posts publics", e); })
          .then(function (ids) { if (lancement) lancement.contenu(ids); });
      }
    } catch (e) { journal("posts publics", e); }
    try {
      if (typeof rafraichirEvenements === "function") rafraichirEvenements();
    } catch (e) { journal("activités publiques", e); }
  }

  // ⚠️ Un `catch(e){}` muet sur un chemin de rendu a déjà coûté six jours de fil
  // vide (bug `diagLog`). Tout échec de ce module passe donc par ici.
  function journal(quoi, e) {
    try { if (typeof diagLog === "function") diagLog("first-run: " + quoi + " — " + (e && e.message ? e.message : e)); } catch (_) {}
  }

  function rendreFil() {
    try { if (ecranActif() === "feed" && typeof renderFeed === "function") renderFeed(); } catch (e) { journal("renderFeed", e); }
  }

  // Armée uniquement au choix explicite du visiteur. Une réponse ne peut
  // publier que dans le contexte qui l’a demandée.
  var _premierFil = null;

  function choixFilCourant(choix) {
    return choix === _premierFil && estVisiteur() && choix.owner === MY_UID && choix.ids.length > 0
      && choix.ids.length === _activeFeedPassions.size
      && choix.ids.every(function (id) { return _activeFeedPassions.has(id); });
  }

  async function chercherPremierFil(choix) {
    choix.phase = "chargement";
    try {
      // Au plus trois pages DE CES PASSIONS par geste. Le curseur progresse
      // aussi lorsqu’une page entière contient des bobines ou des posts masqués.
      for (var page = 0; page < 3; page++) {
        if (!window._supaReal) { choix.phase = "panne"; break; }
        // Borne aussi la longueur de l’URL pour une très grande sélection.
        var lecture = { ids: choix.ids.slice(choix.debut, choix.debut + 24) };
        var posts = await supaLoadPosts(0, null, { pagePassions: lecture, cursor: choix.cursor, propagerErreur: true });
        if (!choixFilCourant(choix)) return;
        if (lecture.suite === undefined) { choix.phase = "panne"; break; }
        posts.forEach(feedAddRealtimePost);
        choix.cursor = lecture.suite;
        // Le rendu décide déjà quelles cartes sont montrables (blocages,
        // suppressions, bobines, carnets). Le verdict emploie le même filtre.
        if (allFeedPosts().some(function (p) { return !estExempleDuFil(p) && _activeFeedPassions.has(p.passion); })) {
          choix.phase = !choix.cursor && choix.debut + lecture.ids.length >= choix.ids.length ? "complet" : "trouve";
          break;
        }
        if (!choix.cursor) {
          choix.debut += lecture.ids.length;
          if (choix.debut >= choix.ids.length) { choix.phase = "vide"; break; }
        }
      }
      if (choix.phase === "chargement") choix.phase = "suite";
    } catch (e) {
      if (!choixFilCourant(choix)) return;
      choix.phase = "panne";
      journal("lecture du premier fil", e);
    }
    // Différé même si le SDK est hors ligne : la lecture peut être lancée
    // depuis renderFeed, qui doit pouvoir terminer son rendu avant le suivant.
    if (choixFilCourant(choix)) queueMicrotask(rendreFil);
  }

  function etatPremierFil(posts, neutre) {
    var choix = _premierFil;
    if (!choix) return "";
    if (!choixFilCourant(choix)) { _premierFil = null; return ""; }
    if (!neutre) return "";
    if (posts.some(function (p) { return !estExempleDuFil(p) && _activeFeedPassions.has(p.passion); })) {
      // Un fil déjà alimenté garde sa complétion normale avant les exemples.
      // Une lecture ciblée en cours ou exhaustive la rend redondante.
      return choix.phase === "chargement" || choix.phase === "complet" ? "trouve" : "";
    }
    if (choix.phase === "trouve" || choix.phase === "complet") {
      choix.phase = "initial";
      choix.cursor = null;
      choix.debut = 0;
    }
    if (choix.phase === "initial") chercherPremierFil(choix);
    return choix.phase;
  }

  function reprendrePremierFil() {
    if (!_premierFil || !choixFilCourant(_premierFil)
        || (_premierFil.phase !== "panne" && _premierFil.phase !== "suite")) return;
    _premierFil.phase = "initial";
    rendreFil();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 8. CONTENU DE DÉMONSTRATION — étiqueté « Exemple PASSIO »
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Le contenu de démonstration (`state.seed`, app-01) couvre déjà les 19
  // passions et tous les formats demandés : photo, vidéo, création personnelle,
  // passion sportive, passion créative, activité IRL, profil public. On ne le
  // duplique donc pas — on le SIGNALE, ce qui est le seul manque : rien ne le
  // distinguait d'un contenu réel.
  //
  // ⚠️ L'étiquette n'est posée QUE pour un visiteur (`estVisiteur()`), et donc
  // jamais pour un compte existant : le drapeau coupé rend le fil à l'octet près.
  // `_source` est posé par `allFeedPosts` (app-02) : "seed" = contenu de
  // démonstration, "supabase" = publication réelle, "me" = la mienne. C'est le
  // SEUL discriminant — deviner d'après la forme de l'identifiant étiquetterait
  // un jour une vraie publication comme un exemple.
  function estDemo(p) {
    return !!p && p._source === "seed";
  }

  // Identifiants du contenu de démonstration, pour l'étiquette et pour interdire
  // la participation à une activité fictive.
  function evenementDemo(ev) {
    if (!ev) return false;
    // Une activité venue du serveur porte un identifiant long (jamais « e<N> ») ; les 36 activités livrées
    // dans `app-01-diag-seed.js` portent toutes un identifiant court posé par
    // `buildSeed` (« e1 », « e2 »…). C'est le SEUL discriminant sûr.
    //
    // ⚠️ « ORGANISATEUR EN `u_` » A ÉTÉ RETIRÉ LE 2026-09-10, ET C'ÉTAIT UN
    // PIÈGE. Tant que ces garanties ne valaient que pour un VISITEUR, cette
    // seconde règle était sans danger : un visiteur n'organise rien. Étendues à
    // tout le monde, elle devenait fausse — `getMyUserId()` fabrique un
    // `u_<aléatoire>` pour TOUT appareil sans session Supabase, donc la
    // rencontre qu'une personne vient de créer était prise pour un exemple, et
    // sa propre participation refusée. Défaut mesuré par `ui-v4b-fiche` (6 cas)
    // avant d'atteindre qui que ce soit. Les 36 activités du seed sont couvertes
    // par la forme de leur identifiant, sans exception : cette règle n'apportait
    // rien qu'un risque.
    return /^e\d+$/.test(String(ev.id || ""));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 9. CARTE DE BIENVENUE
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ POSÉE EN FRÈRE DE `#feedList`, JAMAIS DEDANS. `renderFeed` réécrit
  // `#feedList.innerHTML` en entier (et `renderProfileStrip` fait de même avec
  // `#profileStrip`, cache `_lastHtml` compris) : rien d'injecté à l'intérieur
  // n'y survit — c'est le piège ① du lot UI-7. Et le fenêtrage du Fil
  // (`feed_window_v1`) remplace en plus le contenu de chaque carte à la
  // réhydratation. En frère, la carte ne dépend d'aucun de ces cycles.
  // ⚠️ FERMER LA CARTE EST UNE DÉCISION DE SESSION, PAS UNE DÉCISION DÉFINITIVE.
  //
  // La première version écrivait `prefs().bienvenue = "fermee"` dans
  // `localStorage` : la carte ne revenait alors JAMAIS. Benjamin l'a fermée pour
  // « réessayer » et s'est retrouvé sans aucun moyen de rouvrir le panneau de
  // passions — la seule autre porte étant une entrée du menu Paramètres, que
  // personne ne va chercher. Le parcours devenait un aller simple, et le panneau
  // n'a tout simplement jamais été vu.
  //
  // Tant qu'AUCUN COMPTE n'existe, rien n'est acquis : les choix ne vivent que
  // sur cet appareil, et la carte est le rappel de ce fait autant que la porte
  // du panneau. Elle revient donc à chaque nouvelle visite, et la fermeture ne
  // vaut que pour la session en cours. Dès qu'un compte existe, `estVisiteur()`
  // devient faux et la carte ne se pose plus du tout.
  var CLE_BIENVENUE_SESSION = "passio_first_run_bienvenue_fermee";

  var _accueilSession = "";
  function accueilCetteSession() {
    try { return sessionStorage.getItem(CLE_BIENVENUE_SESSION) || _accueilSession; } catch (e) { return _accueilSession; }
  }

  function marquerBienvenueFermee(mode) {
    _accueilSession = mode === "lecture" ? "lecture" : "1";
    try { sessionStorage.setItem(CLE_BIENVENUE_SESSION, _accueilSession); } catch (e) {}
  }

  function lectureLibre() {
    return estVisiteur() && accueilCetteSession() === "lecture";
  }

  function carteBienvenueHTML() {
    // Le message suit l'état réel. Répéter « Bienvenue sur PASSIO » à quelqu'un
    // qui a DÉJÀ choisi ses passions serait sourd : à ce stade, ce qu'il ignore
    // n'est plus ce qu'est PASSIO, c'est que ses choix ne vivent que sur cet
    // appareil tant qu'il n'a pas de compte.
    var dejaChoisi = prefs().passions.length > 0;
    var titre = dejaChoisi ? "Tes passions sont sur cet appareil" : "Bienvenue sur PASSIO";
    var texte = dejaChoisi
      ? "Crée ton compte pour les garder."
      : "Découvre ce que les autres partagent et trouve des sorties autour de tes passions.";
    // ⚠️ UN SEUL BOUTON, ET C'EST CELUI QUE LE MESSAGE ANNONCE (2026-11-03). La
    // carte en alignait quatre à poids presque égal — « Personnaliser mon
    // expérience », « Explorer d'abord », « Créer mon compte », « J'ai déjà un
    // compte » — dont deux en double : « Explorer d'abord » faisait exactement
    // ce que fait le ×, et « Créer mon compte » ce que faisait la pastille de la
    // barre du haut (retirée le 2026-11-04, à la demande de Benjamin).
    // Nouveau venu → choisir ses passions ; passions déjà choisies → créer le
    // compte qui les garde. Le reste devient des LIENS sous le bouton.
    // ⚠️ « Modifier mes passions » NE PART PAS : cette carte est la seule porte
    // visible vers le panneau (l'autre est une entrée des Paramètres, que
    // personne ne va chercher — cf. CARTE DE BIENVENUE ci-dessus).
    // ⚠️ « J'ai déjà un compte » NON PLUS : c'est la seule porte VISIBLE, sans
    // geste préalable, vers un compte déjà créé — le gate de l'action
    // engageante demande d'avoir tenté un like ou un commentaire (2026-09-02).
    // ⚠️ LE NOUVEAU VENU GARDE UNE PORTE VERS L'INSCRIPTION (2026-11-04). La
    // pastille de la barre du haut retirée, plus rien n'y menait à l'arrivée :
    // le défaut même des essais du 2026-10-23 (« il manque sur la première page
    // la possibilité de créer un compte »). Un lien et non un bouton : la carte
    // reste à une seule action principale.
    // ⚠️ AUCUN `onclick` DANS CE BALISAGE (2026-12-25, compatibilité CSP) : une
    // politique qui interdit les gestionnaires intégrés bloquait les clics de la
    // carte. Les actions sont branchées par `brancherBienvenue`, sur la carte
    // créée, juste avant son insertion (cf. `poserBienvenue`).
    return ''
      + '<section class="fr-welcome" id="frWelcome" role="region" aria-labelledby="frWelcomeTitle">'
      +   (dejaChoisi ? '<button type="button" class="fr-welcome-close" aria-label="Fermer la carte de bienvenue">×</button>' : '')
      +   '<div class="fr-welcome-title" id="frWelcomeTitle">' + escapeHtml(titre) + '</div>'
      +   '<div class="fr-welcome-text">' + escapeHtml(texte) + '</div>'
      +   '<div class="fr-welcome-actions">'
      +     (dejaChoisi
            ? '<button type="button" class="btn primary fr-welcome-cta">Créer mon compte</button>'
            : '<button type="button" class="btn primary fr-welcome-cta">Choisir mes passions</button>')
      +   '</div>'
      +   '<div class="fr-welcome-liens">'
      +     (dejaChoisi ? '' : '<button type="button" class="fr-welcome-lien fr-welcome-parcourir">Parcourir le fil</button>')
      +     (dejaChoisi
            ? '<button type="button" class="fr-welcome-lien fr-welcome-passions">Modifier mes passions</button>'
            : '<button type="button" class="fr-welcome-lien fr-welcome-signup">Créer un compte</button>')
      +     '<button type="button" class="fr-welcome-lien fr-welcome-signin">'
      +       (dejaChoisi ? 'Me connecter' : 'J\'ai déjà un compte')
      +     '</button>'
      +   '</div>'
      + '</section>';
  }

  // Branche les actions de la carte FRAÎCHEMENT créée, une seule fois, avant
  // son insertion. Sélecteurs FIXES, gestes et arguments identiques à ceux des
  // anciens `onclick` : l'appel passe par `window.PassioFirstRun` au moment du
  // clic, comme le faisait l'attribut, et ne transmet jamais l'événement
  // (`fermerBienvenue()` sans argument ≠ `fermerBienvenue(event)`).
  function brancherBienvenue(carte, dejaChoisi) {
    function sur(selecteur, action) {
      var b = carte.querySelector(selecteur);
      if (b) b.addEventListener("click", function () { action(window.PassioFirstRun); });
    }
    sur(".fr-welcome-close", function (fr) { fr.fermerBienvenue(); });
    sur(".fr-welcome-cta", dejaChoisi
      ? function (fr) { fr.allerInscription("bienvenue"); }
      : function (fr) { fr.ouvrirPersonnalisation("bienvenue"); });
    sur(".fr-welcome-parcourir", function (fr) { fr.fermerBienvenue("lecture"); });
    sur(".fr-welcome-passions", function (fr) { fr.ouvrirPersonnalisation("bienvenue"); });
    sur(".fr-welcome-signup", function (fr) { fr.allerInscription("bienvenue"); });
    sur(".fr-welcome-signin", function (fr) { fr.allerConnexion("deja_compte"); });
  }

  function poserBienvenue() {
    if (!estVisiteur()) return false;
    var p = prefs();
    // Fermée dans CETTE session : on n'insiste pas. Elle reviendra à la
    // prochaine visite, tant qu'aucun compte n'existe (cf. la note ci-dessus).
    if (accueilCetteSession()) return false;
    if (document.getElementById("frWelcome")) return true;
    if (ecranOccupe() || ecranActif() !== "feed") return false;
    var premierBloc = document.getElementById("feedPassionsBlock");
    if (!premierBloc || !premierBloc.parentNode) return false;
    var hote = document.createElement("div");
    hote.innerHTML = carteBienvenueHTML();
    var carte = hote.firstChild;
    // Même source que `carteBienvenueHTML`, lue dans le même tour synchrone.
    brancherBienvenue(carte, p.passions.length > 0);
    premierBloc.parentNode.insertBefore(carte, premierBloc);
    if (p.bienvenue !== "vue") { p.bienvenue = "vue"; sauverPrefs(); }
    // Entonnoir d'inscription (2026-12-01) : la carte est la première marche
    // entre l'arrivée et le compte. Agrégée par appareil et par jour
    // (`bienvenue_vue`, migration_croissance_entonnoir) : un second envoi le
    // même jour ne compte pas double.
    tel("welcome_shown", { known: p.passions.length ? 1 : 0 });
    // Les populaires vivantes, lues AVANT que le panneau ne s'ouvre : les tuiles
    // ne doivent pas se réordonner sous le doigt (2026-10-06). Différé, jamais
    // attendu — le démarrage ne dépend d'aucune requête.
    setTimeout(chargerPopulairesVivantes, 1500);
    return true;
  }

  function fermerBienvenue(mode) {
    var el = document.getElementById("frWelcome");
    if (el && el.parentNode) el.parentNode.removeChild(el);
    marquerBienvenueFermee(mode);
    if (mode === "lecture") {
      fermerBulle();
      var fil = document.getElementById("feedList");
      if (fil) fil.focus({ preventScroll: true });
      return;
    }
    // La carte partie, la première indication contextuelle peut prendre sa place.
    planifierTour();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 10. PANNEAU « QU'EST-CE QUI TE PASSIONNE ? »
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Réutilise `openModal` — la feuille basse maison, qui injecte déjà son « × »
  // et se ferme au fond et à Échap. Aucune seconde identité visuelle.
  //
  // ⚠️ Tous les boutons sont des `<button>` NATIFS, jamais des
  // `<div role="button">`. app-08 porte un délégué clavier générique qui active
  // tout `[role="button"]` non natif : un second écouteur, ou un `role="button"`
  // portant son propre `onkeydown`, produirait DEUX activations pour une touche
  // — et une bascule s'annulerait, donc la touche ne ferait plus rien du tout.
  // Les natifs sont explicitement exclus par ce délégué.
  var _panneauTout = false;   // « Voir toutes les passions » déplié ?
  var _panneauQuery = "";
  var _selPassions = null;    // sélection EN COURS dans le panneau
  var _selSpecialites = null;
  var _panneauOrigine = "";
  var _selAmorce = "";        // la sélection telle qu'à l'OUVERTURE du panneau

  function signatureSelection() {
    return Object.keys(_selPassions || {}).sort().join(",") + "|"
      + Object.keys(_selSpecialites || {}).sort().join(",");
  }

  // ⚠️ « REVOIR LES REPÈRES » NE JETTE PLUS LE CHOIX EN COURS (2026-12-02).
  // Le bouton vit sous « Voir mon fil », dans le panneau même : le toucher
  // fermait la feuille sans rien enregistrer. Mesuré en production : le seul
  // nouveau visiteur des trois derniers jours à avoir personnalisé son fil a
  // coché quatre passions, touché « Revoir les repères »… et perdu les quatre,
  // sans un mot. Le choix MODIFIÉ (jamais la seule amorce, qui n'est pas un
  // choix) est donc gardé avant que le tour reparte. Le panneau doit être
  // OUVERT : depuis les Paramètres, `_selPassions` est un reste d'une ouverture
  // précédente, qui ne dit plus rien de ce que la personne veut.
  function garderSelectionEnCours() {
    if (!_selPassions || !document.querySelector("#modalBackdrop.active #frGrid")) return false;
    if (signatureSelection() === _selAmorce) return false;
    var ids = Object.keys(_selPassions);
    if (!ids.length) return false;
    var p = prefs();
    p.passions = ids.slice();
    p.specialites = Object.keys(_selSpecialites || {}).filter(specialiteValide);
    if (!p.debut) p.debut = Date.now();
    p.migre = false;
    sauverPrefs();
    _premierFil = { ids: interetsDuVisiteur(p), owner: MY_UID, phase: "initial", cursor: null, debut: 0 };
    appliquerPrefs();
    tel("guest_passions_saved", { n: p.passions.length, s: p.specialites.length, from: "reperes" });
    return true;
  }

  function ouvrirPersonnalisation(origine) {
    _panneauOrigine = String(origine || "menu");
    var p = prefs();
    // Amorce sur ce qui est déjà choisi — le panneau est aussi l'écran de
    // MODIFICATION (« Tu pourras tout modifier ensuite »).
    _selPassions = {};
    (p.passions.length ? p.passions : passionsDuFil()).forEach(function (id) { _selPassions[id] = 1; });
    _selSpecialites = {};
    p.specialites.forEach(function (id) { _selSpecialites[id] = 1; });
    _selAmorce = signatureSelection();
    _panneauTout = false;
    _panneauQuery = "";
    // Une recherche laissée en vol par une ouverture précédente ne doit pas
    // repeindre ce panneau-ci : le jeton la rend caduque.
    _panneauJeton++;
    _panneauResultats = null;
    _panneauEnVol = false;
    if (_panneauTimer) { clearTimeout(_panneauTimer); _panneauTimer = null; }
    if (_panneauOrigine === "bienvenue") tel("welcome_personalize_clicked", {});
    assurerReferentiel();   // les libellés des spécialités viennent du référentiel plat
    chargerPopulairesVivantes();
    try { openModal(panneauHTML()); } catch (e) { journal("ouverture du panneau", e); return; }
    try { lierPanneau(); } catch (e) { journal("liaison du panneau", e); }
    // ⚠️ LE FOCUS SEULEMENT AVEC UNE SOURIS (parcours du nouvel inscrit,
    // 2026-11-20). Sur un téléphone, poser le focus dans le champ ouvre le
    // clavier — Chrome Android comme Safari iOS le font encore 60 ms après le
    // toucher — et le clavier recouvre la grille et « Voir mon fil » : la
    // personne venait choisir des tuiles, elle doit d'abord fermer un clavier
    // qu'elle n'a pas demandé. La recherche reste à un toucher.
    if (!pointeurFin()) return;
    setTimeout(function () {
      var champ = document.getElementById("frSearch");
      if (champ) { try { champ.focus(); } catch (e) {} }
    }, 60);
  }

  // Pointeur fin = souris ou pavé : poser le focus n'y ouvre aucun clavier
  // virtuel. Même règle que le champ de commentaire : `_pointeurFin` (app-04)
  // fait autorité ; le repli local ne sert que si ce script manquait. Sans
  // `matchMedia`, on s'abstient — le choix qui ne peut pas ouvrir un clavier.
  function pointeurFin() {
    try {
      if (typeof window._pointeurFin === "function") return !!window._pointeurFin();
      return !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
    } catch (e) { return false; }
  }

  function passionsDuFil() {
    var s = etat();
    if (!s || !Array.isArray(s.selectedFeedPassions)) return [];
    return s.selectedFeedPassions.slice();
  }

  function nbSelection() { return Object.keys(_selPassions || {}).length; }

  function panneauHTML() {
    var specialites = specialitesHTML();
    return ''
      + '<div class="modal-handle"></div>'
      + '<div class="modal-title">Qu\'est-ce qui te passionne ?</div>'
      + '<div class="modal-subtitle">Une passion suffit pour découvrir ton fil. Tu pourras tout modifier ensuite.</div>'
      + '<div class="fr-search-wrap">'
      +   '<input type="search" id="frSearch" class="input fr-search" autocomplete="off"'
      +     ' placeholder="Chercher une passion, une spécialité…"'
      +     ' aria-label="Chercher une passion ou une spécialité"/>'
      + '</div>'
      + '<div id="frGrid" class="fr-grid">' + grilleHTML() + '</div>'
      + '<details id="frSpecs" class="fr-specs"' + (specialites ? "" : " hidden")
      +   (Object.keys(_selSpecialites).length ? " open" : "") + '>'
      +   '<summary>Préciser mes goûts</summary>'
      +   '<div id="frSpecsContenu">' + specialites + '</div>'
      + '</details>'
      + '<div class="fr-panel-footer">'
      +   '<button type="button" id="frValider" class="btn primary block fr-valider"'
      +     (nbSelection() ? "" : " disabled") + '>' + libelleValidation() + '</button>'
      +   '<button type="button" class="btn ghost block fr-revoir">Revoir les repères</button>'
      + '</div>';
  }

  // ⚠️ AUCUN SCRIPT DANS LES ATTRIBUTS DU PANNEAU (CSP, 2026-12-26). Les
  // commandes sont reliées ici, par des écouteurs FIXES posés sur les nœuds
  // que `openModal` vient de créer : chaque ouverture remplace `#modalContent`,
  // donc ses nœuds — les écouteurs de l'ouverture précédente partent avec eux,
  // jamais doublés. `#frGrid` et `#frSpecsContenu` survivent aux
  // reconstructions de `rafraichirPanneau` (seul leur `innerHTML` change) :
  // une délégation sur ces deux conteneurs couvre les tuiles repeintes.
  // L'identifiant se lit dans `data-fr-passion` / `data-fr-spec` comme une
  // DONNÉE (échappée par `escapeHtml`), jamais comme du code ni un nom de
  // fonction.
  function lierPanneau() {
    var champ = document.getElementById("frSearch");
    if (champ) champ.addEventListener("input", function () { chercherDansPanneau(champ.value); });
    var valider = document.getElementById("frValider");
    if (valider) valider.addEventListener("click", function () { validerPersonnalisation(); });
    var revoir = document.querySelector("#modalContent .fr-revoir");
    if (revoir) revoir.addEventListener("click", function () { relancerTour(); });
    var grille = document.getElementById("frGrid");
    if (grille) grille.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!b || !grille.contains(b)) return;
      if (b.hasAttribute("data-fr-passion")) basculerPassion(b.getAttribute("data-fr-passion"));
      else if (b.classList.contains("fr-tile-more")) voirToutes();
    });
    var specs = document.getElementById("frSpecsContenu");
    if (specs) specs.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[data-fr-spec]") : null;
      if (!b || !specs.contains(b)) return;
      basculerSpecialite(b.getAttribute("data-fr-spec"));
    });
  }

  // ⚠️ LE COMPTE ANNONCE CE QUI VA RÉELLEMENT ENTRER DANS LE FIL — passions ET
  // spécialités. Il ne comptait que les passions : quelqu'un qui cochait
  // « Sport » puis « Vélo et cyclisme » lisait « Voir mon fil (1) », le même
  // chiffre que s'il n'avait rien affiné. Le bouton disait déjà, en petit, ce
  // que le fil faisait en grand — oublier le choix précis.
  //
  // Le bouton reste commandé par les PASSIONS seules (`nbSelection`) : une
  // spécialité sélectionne toujours sa parente, donc zéro passion veut bien
  // dire zéro choix.
  function nbInterets() {
    var n = nbSelection();
    Object.keys(_selSpecialites || {}).forEach(function (sid) { if (specialiteValide(sid)) n++; });
    return n;
  }

  function libelleValidation() {
    if (!nbSelection()) return "Choisis au moins une passion";
    return "Voir mon fil (" + nbInterets() + ")";
  }

  // ⚠️ ON NE PEINT JAMAIS 5 001 TUILES. La grille est un APERÇU ; la RECHERCHE
  // est le chemin vers le reste (même règle que la page « Rechercher », fiche
  // 20). Sans cette borne, « Voir toutes les passions » demanderait au
  // navigateur d'un téléphone de poser cinq mille boutons d'un coup.
  var PANNEAU_LIMITE = 60;

  // Résultats du référentiel plat pour `_panneauQuery`. `null` = rien n'est
  // encore revenu pour cette frappe — ce n'est PAS « aucun résultat ».
  var _panneauResultats = null;
  var _panneauEnVol = false;

  // ══════════════════════════════════════════════════════════════════════════
  // LA RECHERCHE PASSE PAR LE RÉFÉRENTIEL PLAT — anti-rebond et annulation
  // ──────────────────────────────────────────────────────────────────────────
  // Repris à l'identique du correctif de la page « Rechercher » (app-07,
  // 2026-09-03), avec les deux défauts de flux qu'il avait relevés :
  //   ① sans anti-rebond, taper « guitare » lance sept recherches réseau ;
  //   ② sans jeton, une réponse lente partie sur « gui » écrase « guitare ».
  // ══════════════════════════════════════════════════════════════════════════
  var _panneauJeton = 0;
  var _panneauTimer = null;
  var PANNEAU_DEBOUNCE = 160;

  // ⚠️ UN `catch` NU ICI REND EXACTEMENT LE DÉFAUT QU'ON CORRIGE — la recherche
  // retombe sur les 19 du socle — et personne ne le sait. On journalise.
  function referentielUtilisable() {
    try { return !!(window.PassioPassions && PassioPassions.actif()); }
    catch (e) { journal("referentiel_utilisable", e); return false; }
  }

  // ⚠️ LE RÉFÉRENTIEL D'ABORD, LES PASSIONS PERSO ENSUITE. Une passion perso
  // n'est pas dans le référentiel : elle vit sur le profil de cette personne.
  // La jeter la rendrait introuvable depuis l'écran qui sert à la retrouver
  // (défaut ③ de la fiche 20). Le socle complète, il ne remplace pas.
  function fusionnerAvecReferentiel(resultatsSocle) {
    var out = [];
    var vus = Object.create(null);
    function pousser(passion, specs) {
      if (!passion || !passion.id || vus[passion.id]) return;
      vus[passion.id] = 1;
      out.push({ passion: passion, specialites: specs || [] });
    }
    if (_panneauResultats) {
      _panneauResultats.forEach(function (p) { pousser(p, specialitesDe(p.id)); });
    }
    (resultatsSocle || []).forEach(function (r) { pousser(r.passion, r.specialites); });
    return out.slice(0, PANNEAU_LIMITE);
  }

  // Lance la recherche référentiel pour la frappe COURANTE. Ne peint rien
  // elle-même : elle pose le résultat et redemande un rafraîchissement.
  function lancerRechercheReferentiel(q) {
    var jeton = ++_panneauJeton;
    // ⚠️ TOUTE SORTIE QUI BAISSE LE DRAPEAU DOIT REPEINDRE. Deux d'entre elles
    // ne le faisaient pas : l'écran gardait « Recherche… » POUR TOUJOURS, ce
    // qui est pire que le message trompeur qu'on est venu retirer — on ne peut
    // même plus savoir qu'il n'y a rien. Le `.catch` asynchrone le faisait déjà,
    // et c'est la seule branche que le banc couvrait.
    function abandonner(e, ou) {
      if (e) journal(ou || "referentiel_recherche", e);
      _panneauEnVol = false;
      rafraichirPanneau();
    }
    if (!referentielUtilisable()) { abandonner(null); return; }
    _panneauEnVol = true;
    var promesse;
    try {
      promesse = PassioPassions.chercherAsync(q, { limite: PANNEAU_LIMITE, serveur: true });
    } catch (e) { abandonner(e); return; }
    // ⚠️ Le `try` n'enveloppait que l'APPEL : un retour non-thenable levait une
    // `TypeError` dans un `setTimeout`, que personne ne rattrape.
    if (!promesse || typeof promesse.then !== "function") {
      abandonner(new Error("chercherAsync n'a pas rendu de promesse"));
      return;
    }
    promesse.then(function (r) {
      // Une réponse devenue caduque ne doit RIEN écrire : ni le résultat, ni
      // l'état « en vol », que la frappe suivante a déjà repris à son compte.
      if (jeton !== _panneauJeton) return;
      _panneauEnVol = false;
      _panneauResultats = (r || []).map(memoriserPassionRef).filter(Boolean);
      rafraichirPanneau();
    }).catch(function (e) {
      if (jeton !== _panneauJeton) return;
      // ⚠️ ON LOGUE AVANT DE REPLIER. Le repli, c'est le comportement d'avant :
      // 19 libellés. Sans log, une erreur dans le `.then` est indiscernable
      // d'un référentiel qui n'a rien à proposer, et personne ne la voit.
      abandonner(e);
    });
  }

  // Les tuiles par défaut : d'abord les passions VIVANTES (où des gens publient),
  // seulement celles dont on connaît le libellé ; puis la liste écrite, dans son
  // ordre, jusqu'à 12. Une passion du référentiel retenue ici est mémorisée
  // comme celles de la recherche (`_refVues`) : validée, elle atteint le fil.
  function populairesVisibles(resultatsSocle) {
    var socle = Object.create(null);
    (resultatsSocle || []).forEach(function (r) { if (r && r.passion && r.passion.id) socle[r.passion.id] = r.passion; });
    var out = [], vus = Object.create(null), vivantes = 0;
    function pousser(p, vivante) {
      if (!p || !p.id || vus[p.id] || out.length >= NB_POPULAIRES) return;
      if (vivante && vivantes >= POPULAIRES_VIVANTES_MAX) return;
      vus[p.id] = 1;
      if (vivante) vivantes++;
      out.push({ passion: p, specialites: [] });
    }
    (_populairesVivantes || []).forEach(function (id) {
      var meta = socle[id] || metaPassion(id);
      if (meta && !socle[id]) meta = memoriserPassionRef(meta);
      pousser(meta, true);
    });
    POPULAIRES.forEach(function (id) { pousser(socle[id], false); });
    return out;
  }

  // Une lecture, au plus une fois en vol, gardée pour la session (une page :
  // `_populairesVivantes`). Sans client réel (SDK absent, hors ligne), on ne
  // fait rien et la prochaine ouverture réessaiera — jamais en boucle.
  function chargerPopulairesVivantes() {
    if (_populairesVivantes || _populairesEnVol) return;
    var client = window.supa;
    if (!window._supaReal || !client || typeof client.from !== "function") return;
    _populairesEnVol = true;
    var requete;
    try {
      var depuis = new Date(Date.now() - POPULAIRES_FENETRE_J * 864e5).toISOString();
      requete = client.from("posts").select("passion_id,author_id,created_at")
        .gte("created_at", depuis).order("created_at", { ascending: false }).limit(POPULAIRES_ECHANTILLON);
    } catch (e) { _populairesEnVol = false; journal("populaires", e); return; }
    Promise.resolve(requete).then(function (r) {
      _populairesEnVol = false;
      // ⚠️ Le SDK ne LÈVE PAS sur un refus : `{ error }` se lit, et se dit.
      if (r && r.error) { journal("populaires", r.error.message || r.error); return; }
      _populairesVivantes = classerPopulaires(r && r.data);
      if (!_populairesVivantes.length) return;   // rien de vivant : la grille ne bouge pas
      assurerMetasPopulaires();
      rafraichirPanneau();
    }, function (e) { _populairesEnVol = false; journal("populaires", e); });
  }

  // Une passion précise (« Musculation ») n'a de libellé qu'une fois le
  // référentiel chargé : sa tuile attend, elle n'est jamais peinte « Passion ».
  function assurerMetasPopulaires() {
    try {
      var m = window.PassioPassions;
      if (!m || !m.actif() || m.pret()) return;
      if (!(_populairesVivantes || []).some(function (id) { return !metaPassion(id); })) return;
      m.charger().then(function () { rafraichirPanneau(); }).catch(function (e) { journal("populaires_referentiel", e); });
    } catch (e) { journal("populaires_referentiel", e); }
  }

  // Grille : les 12 populaires par défaut, le catalogue entier une fois déplié
  // ou dès qu'une recherche est en cours.
  //
  // ⚠️ LE SOCLE RESTE PEINT IMMÉDIATEMENT, le référentiel s'y AJOUTE quand il
  // répond. L'inverse — attendre le référentiel pour peindre quoi que ce soit —
  // rendrait la grille vide à chaque frappe sur un réseau lent.
  function grilleHTML() {
    var resultats = chercher(_panneauQuery);
    var visibles;
    if (_panneauQuery) {
      visibles = fusionnerAvecReferentiel(resultats);
    } else if (_panneauTout) {
      visibles = fusionnerAvecReferentiel(resultats);
    } else {
      visibles = populairesVisibles(resultats);
    }
    if (!visibles.length) {
      // ⚠️ « Aucune passion ne correspond » PENDANT que le référentiel répond
      // est un mensonge, et c'est le message que Benjamin a lu à l'écran. Tant
      // qu'une recherche est en vol, on dit qu'on cherche.
      if (_panneauEnVol) {
        return '<div class="fr-vide" role="status">Recherche\u2026</div>';
      }
      return '<div class="fr-vide">Aucune passion ne correspond. Essaie un autre mot.</div>';
    }
    var html = visibles.map(function (r) { return tuileHTML(r.passion); }).join("");
    if (!_panneauQuery && !_panneauTout) {
      html += '<button type="button" class="fr-tile fr-tile-more">'
            + '<span class="fr-tile-emoji" aria-hidden="true">➕</span>'
            + '<span class="fr-tile-label">Voir toutes les passions</span></button>';
    }
    return html;
  }

  function tuileHTML(p) {
    var choisie = !!(_selPassions && _selPassions[p.id]);
    return '<button type="button" class="fr-tile' + (choisie ? " is-on" : "") + '"'
      + ' data-fr-passion="' + escapeHtml(p.id) + '"'
      + ' aria-pressed="' + (choisie ? "true" : "false") + '">'
      + '<span class="fr-tile-emoji" aria-hidden="true">' + escapeHtml(p.emoji || "✨") + '</span>'
      + '<span class="fr-tile-label">' + escapeHtml(p.label || "Passion") + '</span>'
      + '</button>';
  }

  // Spécialités des passions RETENUES : « les spécialités rattachées à une
  // passion » n'ont de sens qu'une fois la passion choisie.
  function specialitesHTML() {
    var ids = Object.keys(_selPassions || {});
    if (!ids.length) return "";
    return ids.map(function (pid) {
      var meta = metaPassion(pid);
      var specs = specialitesDe(pid);
      if (!meta || !specs.length) return "";
      return '<div class="fr-spec-bloc">'
        + '<div class="fr-spec-titre">' + escapeHtml((meta.emoji || "") + " " + (meta.label || "")) + '</div>'
        + '<div class="fr-spec-row">'
        + specs.map(function (s) {
            var on = !!(_selSpecialites && _selSpecialites[s.id]);
            return '<button type="button" class="fr-chip' + (on ? " is-on" : "") + '"'
              + ' data-fr-spec="' + escapeHtml(s.id) + '"'
              + ' aria-pressed="' + (on ? "true" : "false") + '">'
              + escapeHtml(s.label) + '</button>';
          }).join("")
        + '</div></div>';
    }).join("");
  }

  function rafraichirPanneau() {
    var g = document.getElementById("frGrid");
    if (!g) return;
    var actif = document.activeElement;
    var attribut = actif && actif.hasAttribute("data-fr-passion") ? "data-fr-passion" : "data-fr-spec";
    var choixActif = actif && actif.getAttribute(attribut);
    g.innerHTML = grilleHTML();
    var s = document.getElementById("frSpecs");
    var contenu = document.getElementById("frSpecsContenu");
    if (s && contenu) {
      var specialites = specialitesHTML();
      contenu.innerHTML = specialites;
      s.hidden = !specialites;
      if (s.hidden) s.open = false;
    }
    // Le volet natif conserve son ouverture. Rendre aussi le focus au choix
    // repeint pour que Tab poursuive le parcours au même endroit.
    if (choixActif) {
      var choix = document.querySelector("[" + attribut + '="' + CSS.escape(choixActif) + '"]');
      if (choix) choix.focus({ preventScroll: true });
    }
    var v = document.getElementById("frValider");
    if (v) { v.textContent = libelleValidation(); v.disabled = nbSelection() === 0; }
  }

  function basculerPassion(id) {
    if (!_selPassions) _selPassions = {};
    if (_selPassions[id]) {
      delete _selPassions[id];
      // Une spécialité orpheline n'a plus de parent : elle part avec.
      Object.keys(_selSpecialites || {}).forEach(function (sid) {
        if (passionDeSpecialite(sid) === id) delete _selSpecialites[sid];
      });
    } else {
      _selPassions[id] = 1;
    }
    rafraichirPanneau();
  }

  // « Choisir une spécialité sélectionne automatiquement sa passion principale. »
  function basculerSpecialite(id) {
    if (!specialiteValide(id)) return;
    if (!_selSpecialites) _selSpecialites = {};
    if (_selSpecialites[id]) {
      delete _selSpecialites[id];
    } else {
      _selSpecialites[id] = 1;
      var parent = passionDeSpecialite(id);
      if (parent && _selPassions && !_selPassions[parent]) _selPassions[parent] = 1;
    }
    rafraichirPanneau();
  }

  // Déplier, c'est demander au référentiel un APERÇU large — jamais les 5 001.
  // `chercherAsync("")` rend les suggestions du moteur (récentes, puis précis
  // et généraux alternés), déjà bornées par `PANNEAU_LIMITE`.
  function voirToutes() {
    _panneauTout = true;
    if (_panneauTimer) { clearTimeout(_panneauTimer); _panneauTimer = null; }
    lancerRechercheReferentiel("");
    rafraichirPanneau();
  }

  function chercherDansPanneau(v) {
    _panneauQuery = String(v || "");
    // ⚠️ La recherche libre n'est JAMAIS envoyée à la télémétrie (§ « ne jamais
    // envoyer une recherche libre »). Aucun appel `tel()` ici, délibérément.
    if (_panneauTimer) { clearTimeout(_panneauTimer); _panneauTimer = null; }

    var q = _panneauQuery.trim();
    if (!q) {
      // Toute réponse en vol devient caduque, et le champ vidé retombe sur
      // l'aperçu — populaires, ou suggestions si la grille est dépliée.
      _panneauJeton++;
      _panneauEnVol = false;
      _panneauResultats = null;
      if (_panneauTout) lancerRechercheReferentiel("");
      rafraichirPanneau();
      return;
    }

    // Le résultat du socle est peint TOUT DE SUITE ; le référentiel s'y ajoute.
    // `_panneauEnVol` posé ici (et non dans le timer) évite le clignotement
    // « Aucune passion ne correspond » pendant les 160 ms d'anti-rebond —
    // c'est très exactement le message trompeur qu'on corrige.
    _panneauResultats = null;
    if (referentielUtilisable()) _panneauEnVol = true;
    rafraichirPanneau();
    _panneauTimer = setTimeout(function () {
      _panneauTimer = null;
      lancerRechercheReferentiel(q);
    }, PANNEAU_DEBOUNCE);
  }

  function validerPersonnalisation() {
    var ids = Object.keys(_selPassions || {});
    if (!ids.length) { try { toast("Choisis au moins une passion"); } catch (e) {} return; }
    _lectureApresValidation = true;
    _rejeuDemande = false;
    var p = prefs();
    p.passions = ids.slice();
    p.specialites = Object.keys(_selSpecialites || {}).filter(specialiteValide);
    if (!p.debut) p.debut = Date.now();
    p.migre = false; // de nouveaux choix : la migration a de nouveau du travail
    // La carte a joué son rôle POUR CETTE SESSION : elle invitait à
    // personnaliser, c'est fait, et la laisser en tête du fil occuperait la
    // place du premier repère. Elle reviendra à la prochaine visite — sous une
    // autre forme, « Tes passions sont sur cet appareil » — tant qu'aucun compte
    // ne les met à l'abri.
    p.bienvenue = "vue";
    sauverPrefs();
    marquerBienvenueFermee();
    var carte = document.getElementById("frWelcome");
    if (carte && carte.parentNode) carte.parentNode.removeChild(carte);
    var interets = interetsDuVisiteur(p);
    if (!_premierFil || _premierFil.phase !== "chargement" || _premierFil.owner !== MY_UID
        || _premierFil.ids.length !== interets.length || !interets.every(function (id) { return _premierFil.ids.includes(id); })) {
      _premierFil = { ids: interets, owner: MY_UID, phase: "initial", cursor: null, debut: 0 };
    }
    appliquerPrefs();
    try { closeModal(); } catch (e) {}
    // « Dès validation, le Fil doit visuellement se personnaliser immédiatement.
    //   Aucun rechargement ou passage par un second onboarding. »
    try { if (typeof goTo === "function" && ecranActif() !== "feed") goTo("feed"); } catch (e) {}
    rendreFil();
    try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
    tel("guest_passions_saved", { n: p.passions.length, s: p.specialites.length, from: _panneauOrigine });
    // Le fil reste lisible même si un repère était ouvert derrière le panneau.
    try { fermerBulle(); } catch (e) { journal("bulle avant validation", e); }
    var notePosee = false;
    try { notePosee = poserNoteLocale(); } catch (e) { journal("note locale", e); }
    var noteVue = notePosee && aLEcran(document.getElementById("frNoteLocale"));
    if (!noteVue) { try { toast("Ton fil est à toi ✨"); } catch (e) {} }
  }

  // Un élément est-il dans la fenêtre, au moins en partie ?
  function aLEcran(el) {
    if (!el) return false;
    try {
      var r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > 0 && r.top < (window.innerHeight || 0);
    } catch (e) { return false; }
  }

  // Les passions du visiteur sont conservées sur cet appareil. La note propose
  // le compte qui permet de les retrouver, une seule fois, et peut être fermée.
  function poserNoteLocale() {
    if (!estVisiteur()) return false;
    var p = prefs();
    if (p.noteLocaleVue || document.getElementById("frNoteLocale")) return false;
    var rangee = document.getElementById("profileStrip");
    if (!rangee || !rangee.parentNode) return false;
    var n = document.createElement("div");
    n.id = "frNoteLocale";
    n.className = "fr-note-locale";
    n.setAttribute("role", "status");
    n.innerHTML = '<span class="fr-note-locale-texte">Tes passions sont enregistrées sur cet appareil.</span>'
      + '<button type="button" class="fr-note-locale-cta" aria-description="Retrouve tes passions sur tes autres appareils.">Créer mon compte</button>'
      + '<button type="button" class="fr-note-locale-fermer" aria-label="Fermer">×</button>';
    n.querySelector(".fr-note-locale-cta").addEventListener("click", function () {
      if (n.parentNode) n.parentNode.removeChild(n);
      ouvrirAuth("signup", "passions_locales");
    });
    n.querySelector(".fr-note-locale-fermer").addEventListener("click", function () {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    rangee.parentNode.insertBefore(n, rangee.nextSibling);
    p.noteLocaleVue = true;
    sauverPrefs();
    return true;
  }

  // Applique les préférences du visiteur au moteur EXISTANT du fil. Aucun
  // second moteur : `setFeedPassions` (app-02) reste le seul point d'écriture
  // des intérêts, et `_activeFeedPassions` la seule source lue par le rendu.
  function appliquerPrefs() {
    var s = etat();
    if (!s) return;
    var p = prefs();
    var valides = interetsDuVisiteur(p);
    if (!valides.length) return;
    try { if (typeof setFeedPassions === "function") setFeedPassions(valides); } catch (e) { journal("setFeedPassions", e); }
    if (p.intents && p.intents.length) {
      try { if (typeof setFeedIntents === "function") setFeedIntents(p.intents); } catch (e) { journal("setFeedIntents", e); }
    }
    assurerReferentiel(valides);
  }

  // Les intérêts du fil = les passions choisies ET les spécialités cochées
  // dessous, dans cet ordre : la parente d'abord (c'est elle qui a été choisie
  // en premier, et `setFeedPassions` fait du premier le primaire), puis ses
  // spécialités, chacune juste derrière la sienne.
  //
  // ⚠️ LES DEUX, JAMAIS L'UNE À LA PLACE DE L'AUTRE. Ne garder que la parente,
  // c'était le défaut corrigé le 2026-09-02 : « Vélo » disparaissait au profit
  // de « Sport ». Ne garder que la spécialité serait le défaut symétrique — on
  // retirerait un critère que la personne n'a jamais décoché, et le fil se
  // viderait de tout ce que la passion large apportait. Les critères du fil
  // sont un OU inclusif (ADR-011) : ajouter n'enlève rien.
  function interetsDuVisiteur(p) {
    var vus = Object.create(null);
    var out = [];
    function pousser(id) { if (id && !vus[id]) { vus[id] = 1; out.push(id); } }
    (p.passions || []).forEach(function (pid) {
      if (!metaPassion(pid)) return;
      pousser(pid);
      (p.specialites || []).forEach(function (sid) {
        if (specialiteValide(sid) && passionDeSpecialite(sid) === pid) pousser(sid);
      });
    });
    return out;
  }

  // Le référentiel plat porte le LIBELLÉ et l'EMOJI des spécialités : sans lui,
  // `passionById` (app-02) retombe sur « ✨ Passion » et la bulle du fil
  // n'annonce plus le choix qu'on vient de faire. Personne ne le charge au
  // démarrage — seul le sélecteur de passions le demande, à son ouverture.
  //
  // ⚠️ ON NE LE DEMANDE QUE SI ON EN A BESOIN, et `ids` sert exactement à ça.
  // « 568 Ko de référentiel sur le chemin critique du démarrage, pour une donnée
  // dont la plupart des sessions n'ont jamais besoin » est une décision
  // d'architecture tenue par un test (`passions-plates.spec.js` ⑤). Or
  // `appliquerPrefs` tourne à CHAQUE entrée directe : appeler sans condition
  // l'aurait retournée pour tout visiteur qui repasse. Les 19 du socle embarqué
  // s'affichent sans lui ; seule une passion qu'`allPassions()` ne connaît pas —
  // donc une spécialité — a besoin qu'il arrive. Sans `ids`, on le demande (cas
  // du panneau, où l'on sait déjà que des spécialités vont s'afficher).
  //
  // Il n'est jamais attendu : le fil s'affiche tout de suite, et se repeint quand
  // les libellés arrivent.
  // ⚠️ LE MOTEUR N'EXISTE PAS ENCORE AU DÉMARRAGE, ET C'EST LE PIÈGE MAISON.
  // `js/passions-flat.js` est chargé APRÈS le bloc `BUILD:APP` dans `index.html`,
  // et `app-09` lance `boot()` dans une microtâche : à l'instant où
  // `entreeDirecte()` applique les préférences, `window.PassioPassions` est
  // encore `undefined`. La première version rendait la main là, en silence — la
  // bulle restait « ✨ Passion », exactement le symptôme qu'on corrige, et sur le
  // seul chemin qui compte pour un visiteur qui REVIENT. Trouvé par le test, pas
  // par relecture.
  var _refEssais = 0;
  var REF_ESSAIS_MAX = 12;      // ~3,6 s : au-delà, le module n'arrivera pas
  var REF_DELAI_MS = 300;
  function assurerReferentiel(ids) {
    try {
      var m = window.PassioPassions;
      if (!m) return reessayerReferentiel(ids);
      if (!m.actif() || m.pret()) return;
      if (ids && !ids.some(function (id) { return !metaLocale(id); })) return;
      m.charger().then(function () {
        try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
        try { if (typeof renderFeed === "function") renderFeed(); } catch (e) {}
      }).catch(function (e) { journal("referentiel", e); });
    } catch (e) { journal("referentiel", e); }
  }

  // ⚠️ UNE REPRISE BORNÉE, ET SURTOUT PAS UN ÉCOUTEUR `passio:app-ready` SEUL.
  // Cet événement n'est émis QUE par la production : `scripts/build.js` l'injecte
  // après le bundle inliné, et en développement — les quinze fichiers chargés
  // séparément — il ne part JAMAIS. S'y fier aurait donné un correctif vert en
  // production et mort en local, c'est-à-dire invérifiable par la suite e2e, qui
  // tourne sur les fichiers séparés. On réessaie donc au tour de boucle, un
  // nombre BORNÉ de fois : un module qui n'est pas là après trois secondes ne
  // viendra pas, et une boucle sans fin coûterait la batterie du téléphone à
  // quelqu'un dont le référentiel a simplement été coupé.
  function reessayerReferentiel(ids) {
    if (_refEssais >= REF_ESSAIS_MAX) return;
    _refEssais++;
    var copie = ids ? ids.slice() : null;
    setTimeout(function () {
      if (!window.PassioPassions) return reessayerReferentiel(copie);
      _refEssais = 0;
      assurerReferentiel(copie);
    }, _refEssais === 1 ? 0 : REF_DELAI_MS);
  }

  // L'identifiant s'affiche-t-il DÉJÀ, sans le référentiel plat ? La source est
  // celle qu'`allPassions()` (app-02) rend — socle embarqué et passions
  // personnelles du compte — la seule que `passionById` sache lire hors ligne.
  function metaLocale(id) {
    var l = catalogue();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i];
    return null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 11. ÉCHAPPEMENT — les helpers maison, appelés PAR LEUR NOM
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ AUCUNE ENVELOPPE. La première version de ce module passait par des alias
  // locaux (`escHtml` / `escJs`) délégant aux helpers d'app-02 avec un repli.
  // `audit:echappement` l'a refusée, et il a raison : un handler inline doit se
  // relire À L'ŒIL, sans remonter la provenance de la chaîne — c'est la même
  // règle qui a fait réécrire `_passionTileOnclick` (ADR-011) et
  // `_passionFilterRowHTML` (lot UI-8) en toutes lettres.
  //
  // Les trois helpers sont donc appelés directement, chacun selon le CONTEXTE :
  //   `escapeHtml`  → texte HTML ;
  //   `escapeJsArg` → argument de chaîne JS simple-quotée dans un `onclick`
  //                   (le HTML décode `&#39;` AVANT le parse JS : `escapeHtml`
  //                   seul y casse le bouton) ;
  //   `safeUrlAttr` → URL d'un autre utilisateur (aucune ici : ce module n'en
  //                   rend aucune).
  //
  // Ils vivent dans app-02, donc absents à l'ÉVALUATION de ce fichier en
  // production (bloc app chargé après). Ce n'est pas un problème : aucune des
  // fonctions ci-dessous n'est atteignable avant que l'application tourne —
  // toutes passent par `estVisiteur()`, qui exige `state`, ou sont appelées par
  // un moteur d'app-02 lui-même.

  // ══════════════════════════════════════════════════════════════════════════
  // 12. GATE D'AUTHENTIFICATION — `requireAuthentication(actionContext)`
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Point d'entrée UNIQUE de toutes les actions engageantes. Rend `true` quand
  // l'action peut continuer, `false` quand elle doit s'arrêter — et affiche
  // alors une fenêtre qui EXPLIQUE l'action, jamais un simple « Connecte-toi ».
  //
  // Contrat d'appel, à respecter partout :
  //     if (!requireAuthentication("suivre")) return;
  //
  // Hors mode invité (drapeau coupé, ou compte existant) elle rend TOUJOURS
  // `true` sans rien afficher : le comportement des comptes existants n'est pas
  // modifié d'un octet.
  var CONTEXTES = {
    commenter:   { titre: "Crée ton compte pour commenter" },
    suivre:      { titre: "Crée ton compte pour suivre cette personne" },
    message:     { titre: "Crée ton compte pour envoyer un message" },
    publier:     { titre: "Crée ton compte pour publier ta création" },
    bobine:      { titre: "Crée ton compte pour publier ta bobine" },
    activite:    { titre: "Crée ton compte pour proposer une activité" },
    rejoindre:   { titre: "Crée ton compte pour participer à cette activité" },
    // ⚠️ SIGNALER A SON PROPRE CONTEXTE (2026-09-10). Les cinq portes de
    // signalement empruntaient `preferences` ou `activite` : un visiteur qui
    // signalait un compte lisait « Crée ton compte pour conserver tes
    // passions », et qui signalait une rencontre, « pour proposer une
    // activité ». Dire autre chose que le geste demandé, sur l'action la plus
    // sensible d'une application 18+ qui organise des rencontres physiques, est
    // exactement le mensonge que ce lot est venu retirer ailleurs.
    signaler:    { titre: "Crée ton compte pour signaler ce contenu" },
    preferences: { titre: "Crée ton compte pour conserver tes passions" }
  };
  var TEXTE_COMMUN = "Tes passions et tes préférences seront conservées.";

  function requireAuthentication(actionContext) {
    // ⚠️ SESSION EXPIRÉE (UXO-02, app-02) : le compte existe, la session non.
    // L'action ne part pas (elle serait refusée en 401) et la fenêtre le DIT,
    // avec la sortie : se reconnecter. Testé AVANT `estVisiteur()`, qui rend
    // faux pour tout compte existant et laisserait passer l'écriture.
    if (typeof window.sessionExpiree === "function" && window.sessionExpiree()) {
      var ctxE = CONTEXTES[actionContext] ? actionContext : "preferences";
      tel("session_expiree_gate_shown", { ctx: ctxE });
      try { openModal(gateSessionExpireeHTML(ctxE)); brancherPorteExpiree(); } catch (e) { journal("gate expirée " + ctxE, e); }
      return false;
    }
    if (!estVisiteur()) return true;
    var ctx = CONTEXTES[actionContext] ? actionContext : "preferences";
    memoriserRetour(ctx);
    tel("guest_auth_gate_shown", { ctx: ctx });
    try { openModal(gateHTML(ctx)); brancherPorte(ctx); } catch (e) { journal("gate " + ctx, e); }
    return false;
  }

  function gateHTML(ctx) {
    return ''
      + '<div class="modal-handle"></div>'
      + '<div class="modal-title fr-gate-title">' + escapeHtml(CONTEXTES[ctx].titre) + '</div>'
      + '<div class="modal-subtitle">' + escapeHtml(TEXTE_COMMUN) + '</div>'
      + '<div class="fr-gate-pitch">' + escapeHtml(PITCH) + '</div>'
      + '<div class="fr-gate-actions">'
      +   '<button type="button" class="btn primary block fr-gate-inscription">Créer mon compte</button>'
      +   '<button type="button" class="btn ghost block fr-gate-connexion">J\'ai déjà un compte</button>'
      +   '<button type="button" class="btn ghost block fr-gate-stay fr-gate-explorer">Continuer à explorer</button>'
      + '</div>';
  }

  // Commandes des deux portes reliées par écouteur fixe, juste après
  // `openModal` : aucun gestionnaire intégré dans le gabarit. On ne vise que
  // `#modalContent > .fr-gate-actions`, bloc statique de nos gabarits, jamais
  // un nœud de contenu libre. L'appel passe par `window.PassioFirstRun` AU
  // MOMENT DU CLIC, comme le faisait l'attribut ; `ctx` est capturé (il sort
  // de la liste fermée `CONTEXTES`). Le marqueur `commandeFixe` empêche une
  // double liaison si le même nœud était revisité.
  function lierCommandePorte(selecteur, action) {
    var b = document.querySelector("#modalContent > .fr-gate-actions > " + selecteur);
    if (!b || b.dataset.commandeFixe === "1") return;
    b.dataset.commandeFixe = "1";
    b.addEventListener("click", function () { action(); });
  }
  function brancherPorte(ctx) {
    lierCommandePorte(".fr-gate-inscription", function () { window.PassioFirstRun.allerInscription(ctx); });
    lierCommandePorte(".fr-gate-connexion", function () { window.PassioFirstRun.allerConnexion(ctx); });
    lierCommandePorte(".fr-gate-explorer", function () { window.PassioFirstRun.continuerExploration(); });
  }
  function brancherPorteExpiree() {
    lierCommandePorte(".fr-gate-reconnecter", function () { reconnecterSession(); });
    lierCommandePorte(".fr-gate-lecture", function () { closeModal(); });
  }

  function gateSessionExpireeHTML(ctx) {
    var titre = CONTEXTES[ctx].titre.replace(/^Crée ton compte pour/, "Reconnecte-toi pour");
    return ''
      + '<div class="modal-handle"></div>'
      + '<div class="modal-title fr-gate-title">' + escapeHtml(titre) + '</div>'
      + '<div class="modal-subtitle">Ta session a expiré. Tes données restent sur cet appareil, en lecture seule : rien n\'est perdu, rien ne partira sans toi.</div>'
      + '<div class="fr-gate-actions">'
      +   '<button type="button" class="btn primary block fr-gate-reconnecter">Se reconnecter</button>'
      +   '<button type="button" class="btn ghost block fr-gate-stay fr-gate-lecture">Continuer en lecture</button>'
      + '</div>';
  }

  // ── Mémorisation du contexte, pour le RETOUR STABLE après authentification ──
  //
  // On ne mémorise QU'UNE ROUTE : l'écran, le hash, et l'action demandée. Jamais
  // un brouillon, jamais un média, jamais le texte d'un message — ni ici, ni
  // dans `localStorage` (§ « Ne pas transférer de média, de message ou de
  // publication non validée »).
  function memoriserRetour(ctx) {
    var p = prefs();
    var h = "";
    try { h = window.location.hash || ""; } catch (e) {}
    p.retour = {
      screen: ecranActif() || "feed",
      hash: RE_LIEN_PROFOND.test(h) ? h : "",
      action: ctx || "",
      scroll: mesurerScroll(),
      // LOT-2 (audit UX/UI du 2026-11-10, PAR-C02) : la CIBLE lue à l'écran.
      // L'adresse ne suffisait pas : le routeur de `#post-<id>` la nettoie
      // AVANT d'ouvrir (mesuré : `retour.hash` vide, la publication jamais
      // rouverte), et une fiche d'activité repose `#event-<id>`, que le routeur
      // `#irl-event-` ne relit pas. Un genre et un identifiant, rien d'autre.
      cible: cibleOuverte()
    };
    sauverPrefs();
  }

  // ── Le contenu ouvert par-dessus l'écran (LOT-2, PAR-C01 / PAR-C02) ─────────
  // Publication, fiche d'activité ou bobine : ce que la personne regardait quand
  // elle a demandé un compte. Lu dans ce qui est AFFICHÉ, jamais dans l'adresse.
  function cibleOuverte() {
    var discussion = document.querySelector("#modalBackdrop.active #commentsBox[data-thread]");
    if (discussion) return { genre: "discussion", id: discussion.getAttribute("data-thread") };
    try {
      if (typeof reelsState !== "undefined" && reelsState && reelsState.open) {
        var it = reelsState.items && reelsState.items[reelsState.current];
        if (it && it.id) return { genre: "bobine", id: String(it.id) };
      }
    } catch (e) {}
    try {
      var ev = document.getElementById("eventDetailPage");
      if (ev && ev.style && ev.style.display && ev.style.display !== "none" && window._openEventDetailId) {
        return { genre: "activite", id: String(window._openEventDetailId) };
      }
      var pd = document.getElementById("postDetailPage");
      if (pd && pd.style && pd.style.display && pd.style.display !== "none") {
        var art = pd.querySelector("[data-postid]");
        if (art && art.getAttribute("data-postid")) return { genre: "publication", id: art.getAttribute("data-postid") };
      }
      // La page d'une PASSION (2026-12-12) est une modale : la porte de compte la
      // REMPLACE (`openModal` n'empile pas). Sans ce relevé, « Publier » depuis
      // un lien partagé ramenait le nouveau compte sur le Fil, la page perdue.
      var pex = document.querySelector("#modalBackdrop.active [data-pex-page]");
      if (pex && pex.getAttribute("data-pex-page")) return { genre: "passion", id: pex.getAttribute("data-pex-page") };
    } catch (e) {}
    return null;
  }
  // Le contenu est-il déjà à l'écran (resté ouvert sous le formulaire) ?
  function memeCible(a, b) { return !!(a && b && a.genre === b.genre && String(a.id) === String(b.id)); }
  // Rouvre le contenu par sa fonction d'ouverture — jamais en reposant une
  // adresse. Rend `true` seulement si le contenu EST à l'écran ensuite (déjà
  // ouvert, ou ouvert maintenant) ; sinon le retour retombe sur l'écran mémorisé.
  function rouvrirCible(c) {
    if (!c || !c.id) return false;
    if (memeCible(cibleOuverte(), c)) return true;
    try {
      if (c.genre === "discussion" && typeof openComments === "function") {
        var post = findPostAnywhere(c.id);
        if (!post || postSupprime(c.id) || isBlocked(post.authorId || post.userId)) return false;
        openComments(c.id);
      } else if (c.genre === "publication" && typeof openPost === "function"
          && typeof findPostAnywhere === "function" && findPostAnywhere(c.id)) openPost(c.id);
      else if (c.genre === "activite" && typeof openEventDetails === "function") openEventDetails(c.id);
      else if (c.genre === "bobine" && typeof openReelById === "function") openReelById(c.id);
      else if (c.genre === "passion" && typeof openPassionExplorer === "function" && typeof passionById === "function") {
        // Seulement si l'appareil la NOMME déjà : sinon `passionById` rendrait
        // « ✨ Passion ». Le routeur de lien sait la lire en base (app-06,
        // `ouvrirLienPassion`) — c'est le repli de `apresAuthentification`.
        var pc = passionById(c.id);
        if (pc && pc.id === c.id && pc.label) openPassionExplorer(c.id, "", pc.label);
      }
    } catch (e) { journal("rouvrir cible", e); }
    return memeCible(cibleOuverte(), c);
  }

  // « Continuer à explorer » depuis la porte de compte. La page d'une passion
  // est une modale que la porte a REMPLACÉE : continuer, c'est la retrouver —
  // pas tomber sur le Fil (2026-12-12). Pour toute autre cible, rien ne
  // change : le contenu est resté ouvert sous la porte.
  function continuerExploration() {
    try { if (typeof closeModal === "function") closeModal(); } catch (e) {}
    try {
      var r = prefs().retour;
      if (r && r.cible && r.cible.genre === "passion") rouvrirCible(r.cible);
    } catch (e) { journal("continuer exploration", e); }
  }

  function mesurerScroll() {
    try {
      var m = document.getElementById("appMain");
      var v = m ? m.scrollTop : 0;
      return (typeof v === "number" && isFinite(v)) ? Math.round(v) : 0;
    } catch (e) { return 0; }
  }

  // ── Bascule vers l'inscription / la connexion ────────────────────────────
  //
  // ⚠️ AUCUN SECOND SYSTÈME D'AUTH. On rouvre l'onboarding EXISTANT à son étape
  // « auth » et on laisse `onbDoAuth` faire tout le travail : validation de
  // format, `signUp`/`signInWithPassword`, confirmation d'e-mail par Brevo,
  // anti-énumération, lien de renvoi. Rien n'est désactivé, rien n'est doublé.
  //
  // ⚠️ ORDRE OBLIGATOIRE : `switchAuthTab` D'ABORD, message ensuite —
  // `switchAuthTab` remet `#authMsg` à zéro, donc tout ce qu'on veut voir
  // survivre à la bascule se pose APRÈS elle (piège ① du 2026-08-30).
  function ouvrirAuth(mode, ctx, discussionId) {
    var discussion = ctx === "commenter" && discussionId && estVisiteur();
    if (discussion) memoriserRetour(ctx);
    // La page d'une PASSION est une MODALE (2026-12-12) : la porte qui mène ici
    // l'a déjà REMPLACÉE, et `cibleOuverte()` ne la voit plus après la fermeture
    // ci-dessous. Sa cible, relevée par `memoriserRetour` à l'ouverture de CETTE
    // porte (même action), est gardée — sinon le compte créé retombait sur le
    // Fil, la page perdue (contre-revue du 2026-12-12).
    var passionGardee = null;
    try {
      var _r0 = prefs().retour;
      if (!discussion && _r0 && _r0.cible && _r0.cible.genre === "passion" && _r0.action === (ctx || "")) passionGardee = _r0.cible;
    } catch (e) {}
    try { closeModal(); } catch (e) {}
    var onb = document.getElementById("onboarding");
    if (!onb) return;
    // LOT-2 (PAR-C01, P0) : le formulaire passe AU-DESSUS du contenu ouvert
    // (publication, fiche d'activité, bobine), qui reste ouvert dessous — le
    // fermer reprenait son entrée d'historique et laissait un retour mort
    // (relecture du lot). Pour un VISITEUR seulement, le contenu est rangé comme
    // cible du retour, que la connexion recharge la page ou non (PAR-C02) ;
    // toujours écrite, même nulle, pour qu'une cible ancienne ne ressorte pas.
    // Une reconnexion (session expirée) n'écrit rien : elle n'est pas une
    // inscription, et `retour` la ferait compter comme telle.
    try { document.body.classList.add("fr-auth-dessus"); } catch (e) {}
    if (estVisiteur()) {
      try {
        var _p = prefs();
        if (!_p.retour) _p.retour = { screen: ecranActif() || "feed", hash: "", action: ctx || "", scroll: mesurerScroll() };
        _p.retour.cible = discussion ? { genre: "discussion", id: discussionId } : (cibleOuverte() || passionGardee);
        sauverPrefs();
      } catch (e) {}
    }
    // ⚠️ LA BULLE DE REPÈRE NE SURVIT PAS À L'INSCRIPTION (2026-11-09). `.fr-tip`
    // est en `fixed`, z-index 9000 ; `#onboarding` en 50 : mesuré sur iPhone, la
    // bulle « Découvrir » couvrait les onglets puis les champs. `ecranOccupe()`
    // empêche d'en POSER une, rien ne retirait celle déjà posée — même geste que
    // `surNavigation`. Fermée sans « abandon » : au retour (`retourExploration`
    // → `goTo("feed")`), le planificateur décide seul de la suite.
    fermerBulle();
    onb.classList.add("active");
    var landing = document.getElementById("landing");
    if (landing) landing.classList.remove("active");
    // ⚠️ LE FORMULAIRE D'AUTH VIT SUR L'ÉTAPE « splash », PAS SUR « auth ».
    // L'étape `data-onb-step="auth"` existe encore dans le balisage mais porte
    // `style="display:none!important"` : c'est un alias mort. L'ouvrir
    // afficherait un écran VIDE — l'onboarding paraîtrait cassé sans la moindre
    // erreur. Et `onbStepIdx` doit repartir de 0, sinon le `onbNext()` que
    // `onbDoAuth` déclenche en cas de succès sauterait l'âge ou le prénom.
    try {
      if (typeof showOnbStep === "function") showOnbStep("splash");
      onbStepIdx = 0;
    } catch (e) { journal("ouverture auth", e); }
    try { if (typeof switchAuthTab === "function") switchAuthTab(mode); } catch (e) {}
    // Rappel du POURQUOI, posé APRÈS switchAuthTab (qui l'aurait effacé).
    try {
      var msg = document.getElementById("authMsg");
      if (msg && ctx && CONTEXTES[ctx]) {
        msg.className = "onb-auth-msg";
        msg.textContent = CONTEXTES[ctx].titre + " " + TEXTE_COMMUN;
      }
    } catch (e) {}
    poserSortieExploration();
    // LOT-2 (ENT-C01) : le formulaire pose son entrée d'historique, comme une
    // modale — le retour système le ferme (`closeCurrentOverlay` → `fermerAuthParRetour`)
    // au lieu de changer l'écran dessous, ou de quitter PASSIO.
    try { if (!_authHistoriquePose && typeof pushOverlayHistory === "function") { pushOverlayHistory("compte"); _authHistoriquePose = true; } } catch (e) {}
    if (mode === "signup") tel("guest_signup_started", { ctx: ctx || "" });
    // Sans cette mesure, les trois portes vers un compte EXISTANT (carte de
    // bienvenue, Paramètres, déconnexion) seraient indiscernables de portes
    // cassées : rien ne comptait les connexions, `guest_signup_started` étant
    // réservé à la création. `ctx` reste une liste fermée de mots-clés.
    else tel("guest_signin_started", { ctx: ctx || "" });
  }

  // ⚠️ SANS CETTE PORTE, LE PARCOURS SE REFERME. L'onboarding est un écran plein
  // sans sortie : une fois dedans, un visiteur qui change d'avis — ou qui vient
  // de créer un compte et doit attendre son e-mail de confirmation — n'a plus
  // aucun moyen de revenir au fil. « Continuer à explorer » est une des trois
  // issues promises par le gate : elle doit rester vraie une fois l'écran ouvert.
  function poserSortieExploration() {
    if (document.getElementById("frBackToExplore")) return;
    var onb = document.getElementById("onboarding");
    if (!onb) return;
    var b = document.createElement("button");
    b.type = "button";
    b.id = "frBackToExplore";
    b.className = "fr-back-explore";
    b.textContent = "← Continuer à explorer";
    b.addEventListener("click", retourExploration);
    // ENT-C03 (audit UX/UI du 2026-11-10) : une BARRE en tête du conteneur
    // (colonne flex), plus une pastille flottante — elle ne recouvre plus le
    // logo ni la première ligne d'un refus.
    onb.insertBefore(b, onb.firstChild);
  }

  var _authHistoriquePose = false;

  // Retour système pendant le formulaire de compte (LOT-2, ENT-C01). Seulement
  // tant que la personne est sur le formulaire d'accès : une fois le compte créé,
  // les étapes suivantes (âge, prénom, passions) ne se ferment pas par un retour.
  function fermerAuthParRetour() {
    var onb = document.getElementById("onboarding");
    if (!onb || !onb.classList.contains("active")) return false;
    if (!document.getElementById("frBackToExplore")) return false; // pas ouvert par ce parcours
    try { if (typeof _compteAuthReel === "function" && _compteAuthReel()) return false; } catch (e) {}
    // Une fenêtre ouverte PAR-DESSUS le formulaire (CGU, confidentialité, une
    // histoire, des outils) se ferme d'abord : c'est elle que vise ce retour.
    try {
      var mb = document.getElementById("modalBackdrop");
      if (mb && mb.classList.contains("active")) return false;
      var sv = document.getElementById("storyViewer");
      if (sv && (sv.classList.contains("active") || sv.classList.contains("open"))) return false;
      if (window.ContextualTools && ContextualTools.isOpen && ContextualTools.isOpen()) return false;
    } catch (e) {}
    _authHistoriquePose = false; // l'entrée vient d'être consommée par le retour
    retourExploration(true);
    return true;
  }

  function retourExploration(parRetour) {
    var b = document.getElementById("frBackToExplore");
    if (b && b.parentNode) b.parentNode.removeChild(b);
    var onb = document.getElementById("onboarding");
    if (onb) onb.classList.remove("active");
    var l = document.getElementById("landing");
    if (l) l.classList.remove("active");
    // Fermé au doigt (« ← Continuer à explorer ») : on reprend l'entrée posée à
    // l'ouverture. Fermé par le retour système : elle vient d'être consommée.
    if (parRetour !== true && _authHistoriquePose) {
      _authHistoriquePose = false;
      try { if (typeof releaseOverlayHistory === "function") releaseOverlayHistory(); } catch (e) {}
    }
    try { document.body.classList.remove("fr-auth-dessus"); } catch (e) {}
    var p = prefs();
    var retour = p.retour;
    if (retour && retour.cible && retour.cible.genre === "discussion") {
      // Après envoi du mail, la confirmation doit encore retrouver cette cible
      // dans un nouvel onglet. Une simple annulation termine cette intention.
      if (!retour.confirmationEnAttente) {
        p.retour = null;
        sauverPrefs();
      }
      if (rouvrirCible(retour.cible)) return;
      if (typeof toast === "function") toast("Cette discussion n’est plus disponible.");
    }
    // LOT-2 (PAR-C01) : le contenu est resté ouvert SOUS le formulaire —
    // « continuer à explorer », c'est le retrouver tel quel, sans changer d'écran.
    if (cibleOuverte()) return;
    // La page d'une PASSION, elle, a été remplacée par la porte (une modale) :
    // la retrouver, c'est la rouvrir (2026-12-12).
    if (retour && retour.cible && retour.cible.genre === "passion" && rouvrirCible(retour.cible)) return;
    try { document.body.classList.add("screen-feed-active"); } catch (e) {}
    // ⚠️ AUCUN RÉARMEMENT DE L'ACCUEIL ICI, ET C'EST DÉLIBÉRÉ. Le budget de
    // `planifierAccueil` se consomme bien pendant que le formulaire occupe
    // l'écran (`ecranOccupe()` rend `true` tant que `#onboarding.active` est
    // là), mais `goTo("feed")` ci-dessus appelle `surNavigation("feed")`, qui
    // remet DÉJÀ `_essaisAccueil` à zéro et replanifie. Une seconde remise à
    // zéro ici serait un second moteur pour un travail déjà fait — mesuré :
    // le retirer ne change rien au comportement observé.
    try { if (typeof goTo === "function") goTo("feed"); } catch (e) { journal("retour exploration", e); }
  }

  function allerInscription(ctx, discussionId) { ouvrirAuth("signup", ctx, discussionId); }
  function allerConnexion(ctx) { ouvrirAuth("signin", ctx); }
  function noterConfirmationDiscussion() {
    var retour = prefs().retour;
    if (retour && retour.cible && retour.cible.genre === "discussion" && !retour.confirmationEnAttente) {
      retour.confirmationEnAttente = true;
      sauverPrefs();
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 13. TOUR CONTEXTUEL — trois indications, pas un carrousel
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Le tour historique (`TOUR_STEPS`, app-08) est un overlay plein écran de
  // plusieurs étapes qui masque l'application pour la décrire. Ici, chaque
  // indication est ANCRÉE à l'élément dont elle parle, ne bloque ni le
  // défilement ni le tap, se ferme, et se mémorise. Les trois sont
  // INDÉPENDANTES : chacune a son propre déclencheur, aucune n'attend son tour.
  //
  // ⚠️ PAS D'ÉCOUTEUR CLAVIER SUR UN `role="button"`. app-08 en porte déjà un,
  // générique, pour tout `[role="button"]` non natif. Les boutons ci-dessous
  // sont des `<button>` natifs, que ce délégué exclut explicitement : Entrée et
  // Espace passent par le navigateur, une seule fois.
  // Les formulations courtes servent de titres aux repères.
  var FORMULES = {
    decouvrir: "Ce qui t'inspire",
    creer: "Ce que tu veux partager",
    rencontrer: "Ce que tu veux vivre",
    profil: "Tout ce qui te passionne"
  };

  // Le pitch principal. Il n'a PAS d'écran à lui : « l'application est
  // elle-même le pitch ». Il n'apparaît qu'au seul moment où il sert vraiment —
  // quand quelqu'un décide s'il crée un compte.
  var PITCH = "Toutes tes passions. Une seule identité. Découvre des contenus, "
            + "partage ce que tu aimes et rencontre des personnes pour vivre tes "
            + "passions dans le monde réel.";

  var ETAPES = {
    decouvrir: {
      titre: FORMULES.decouvrir,
      texte: "Parcours les publications. Pour trouver une sortie, ouvre l’onglet Rencontrer.",
      cible: function () {
        return document.querySelector('#appNavV2 [data-v2-key="meet"]')
            || document.querySelector('#appNav [data-screen="irl"]');
      }
    },
    rencontrer: {
      titre: FORMULES.rencontrer,
      texte: "Cherche une activité ou une ville. Tu peux explorer sans partager ta position.",
      cible: function () {
        return document.getElementById("v4a0Search") || document.getElementById("irlCitySearch");
      }
    },
    creer: {
      titre: FORMULES.creer,
      texte: "Dans Créer, choisis Publication pour partager une idée ou Activité pour proposer une sortie.",
      // ⚠️ LE BOUTON « CRÉER » VISIBLE N'EST PAS `.app-nav .nav-cta`. Le lot UI-1
      // (`ui-v2-shell.js`, actif par défaut) construit une barre NEUVE
      // `nav#appNavV2.app-nav-v2` et met la barre historique en `display:none` :
      // le sélecteur d'origine trouvait donc un nœud de rectangle NUL, la garde
      // `offsetParent` refusait l'ancrage, et l'indication ne se posait jamais —
      // sans erreur, sans symptôme. Mesuré, pas déduit. La V2 d'abord,
      // l'historique en repli pour que la coupure d'UI-1 reste servie.
      cible: function () {
        return document.querySelector(".app-nav-v2 .nav-v2-cta")
            || document.querySelector('.app-nav-v2 [data-v2-key="create"]')
            || document.querySelector(".app-nav .nav-cta");
      }
    },

    // ── Au-delà du premier tour ────────────────────────────────────────────
    // « Les explications de Profil, Messages et Studio ne font pas partie du
    // premier tour. Elles peuvent apparaître une seule fois lors de la première
    // ouverture de ces écrans. » Elles vivent donc dans la même table, avec la
    // même mémorisation et la même fermeture — mais AUCUNE n'est déclenchée par
    // `planifierTour()` : seule `surNavigation` les pose, à l'ouverture de leur
    // écran. C'est ce qui garantit que le premier tour reste à trois étapes.
    profil: {
      titre: FORMULES.profil,
      texte: "Une seule identité publique, et autant de passions que tu veux.",
      cible: function () { return document.getElementById("mainProfileCover") || document.getElementById("screen-profiles"); }
    },
    messages: {
      titre: "Tes conversations",
      texte: "Les échanges nés de tes passions se retrouvent ici.",
      cible: function () { return document.getElementById("screen-messages"); }
    },
    studio: {
      titre: FORMULES.creer,
      texte: "Un texte, une photo, une vidéo — la passion se choisit juste en dessous.",
      cible: function () { return document.getElementById("screen-studio"); }
    },

    // ── Aides AU GESTE ─────────────────────────────────────────────────────
    // Demandées par Benjamin après essai : « une petite bulle d'explication pour
    // toutes les fonctionnalités — les moods, les bulles de profil en haut… ».
    //
    // ⚠️ ELLES NE SONT PAS DES ÉTAPES DE TOUR, et c'est ce qui les rend
    // acceptables. Le lot remplace justement un tour long par des indications
    // contextuelles ; en empiler une par commande à l'ouverture reviendrait à
    // reconstruire le tutoriel qu'on vient de retirer, en pire — six bulles
    // d'affilée sur le premier écran. Chacune se déclenche donc au PREMIER
    // GESTE sur la commande dont elle parle : on explique ce qu'on vient de
    // toucher, au moment où la question se pose, une seule fois, jamais avant.
    // La garde `bulleVisible()` interdit qu'il y en ait deux à l'écran.
    suivis: {
      titre: "Les personnes que tu suis",
      texte: "Active Suivis pour inclure leurs publications dans ton fil.",
      cible: function () { return document.querySelector('#profileStrip [data-passion-tile="__suivis__"]'); }
    },
    passions: {
      titre: "Tes passions dans le fil",
      texte: "Sélectionne plusieurs passions pour voir leurs publications ensemble.",
      cible: function () { return document.getElementById("profileStrip"); }
    },
    envies: {
      titre: "Filtrer les publications",
      texte: "Choisis une envie pour affiner ton fil. Retire toutes les envies pour retrouver le fil complet.",
      cible: function () { return document.getElementById("feedIntentSelector") || document.getElementById("moodSelector"); }
    },
    stories: {
      titre: "Les stories durent 24 h",
      texte: "Touche un autre portrait pour voir ce que cette personne a partagé.",
      cible: function () { return document.getElementById("storiesRowFeed"); }
    },
    // ⚠️ PAS D'AIDE « BOBINES », ET C'EST DÉLIBÉRÉ. Elle a existé, elle a été
    // retirée le 2026-09-01 après mesure : elle ne pouvait PAS s'afficher.
    // ① Son ancre n'existait pas. `.app-nav-v2 [data-v2-key="reels"]` ne matche
    //    rien — `DESTINATIONS` (ui-v2-shell) ne contient que discover, meet,
    //    create, messages et profile ; et le repli `.app-nav .nav-bobines`
    //    existe bien dans index.html mais vit dans la nav HISTORIQUE, que UI-1
    //    met en `display: none` : mesuré à 0×0, `offsetParent` nul, donc refusé
    //    par la garde de `montrerEtape`. Même piège que l'étape « Créer », qui
    //    visait `.app-nav .nav-cta` avant correction.
    // ② Et même avec une ancre valide, il n'y a aucun MOMENT où la montrer :
    //    toute porte vers les bobines ouvre le lecteur en z-index 9999, quand
    //    `.fr-tip` est à 9000. `ecranOccupe()` la refuserait donc — et relâcher
    //    cette garde pour un cas particulier rouvrirait exactement le défaut ④
    //    du lot (une bulle posée par-dessus une destination déjà ouverte).
    // Les bobines restent expliquées là où c'est vrai : la rangée d'actions
    // qu'UI-5 pose dans `.reel-info`, à l'intérieur du lecteur.
  };

  // Quelle aide au geste correspond à l'élément touché ? La correspondance se
  // fait par ZONE (un conteneur stable), jamais par le nœud exact : les rangées
  // de passions, d'envies et de stories sont repeintes en entier à chaque rendu.
  var ZONES_GESTE = [
    ['#profileStrip [data-passion-tile="__suivis__"]', "suivis"],
    ['#profileStrip [data-passion-tile]:not([data-passion-tile="__suivis__"])', "passions"],
    ["#feedIntentSelector", "envies"],
    ["#moodSelector", "envies"]
  ];
  // ⚠️ SEULES CES TROIS ÉTAPES forment le premier tour. Ajouter une entrée à
  // `ETAPES` n'y change rien — il faudrait l'ajouter ici aussi, et le lot
  // l'interdit (« trois indications principales maximum »).
  var ORDRE_ETAPES = ["decouvrir", "rencontrer", "creer"];
  // ENT-C05 (audit UX/UI du 2026-11-10) : plus aucun repère d'ÉCRAN posé à
  // l'ouverture de Profil, Messages ou Studio — neuf repères interrompaient
  // chaque premier passage. Les trois marches du tour restent ; les textes de
  // `ETAPES.profil/messages/studio` restent appelables (`montrerEtape`).
  var ETAPES_ECRAN = {};

  function etapeVue(id) { return !!prefs().tour[id]; }
  function tourAbandonne() { return !!prefs().tour.abandonne; }

  function bulleVisible() { return !!document.querySelector(".fr-tip"); }

  var _retourFilPrioritaire = false;
  var _tourAttendFil = false;

  function prioriserRetourFil(prioritaire) {
    if (prioritaire === _retourFilPrioritaire) return;
    _retourFilPrioritaire = prioritaire;
    if (ecranActif() !== "feed") {
      _tourAttendFil = false;
      return;
    }
    var bulle = document.querySelector(".fr-tip");
    if (bulle) {
      // Un repère déjà vu retrouve sa place après le geste, sans seconde vue.
      bulle.hidden = prioritaire;
      var cible = ETAPES[bulle.getAttribute("data-fr-tip")].cible();
      if (cible) cible.classList.toggle("fr-tip-cible", !prioritaire);
    }
    if (!prioritaire && _tourAttendFil) {
      _tourAttendFil = false;
      planifierTour();
    }
  }

  function fermerBulle(raison) {
    // ENT-C05 : le contour de la cible part avec sa bulle.
    try { Array.prototype.forEach.call(document.querySelectorAll(".fr-tip-cible"), function (n) { n.classList.remove("fr-tip-cible"); }); } catch (_) {}
    var el = document.querySelector(".fr-tip");
    if (!el) return;
    var id = el.getAttribute("data-fr-tip") || "";
    if (el.parentNode) el.parentNode.removeChild(el);
    if (raison === "abandon") {
      _rejeuDemande = false;
      var p = prefs();
      p.tour.abandonne = true;
      sauverPrefs();
      tel("tour_dismissed", { step: id });
    }
    // Le tour est fini quand les trois indications ont été vues.
    // ⚠️ « Terminé » se mesure sur les TROIS étapes du premier tour, jamais sur
    // `ETAPES` : les indications de Profil, Messages et Studio n'en font pas
    // partie et peuvent très bien n'être jamais vues.
    if (ORDRE_ETAPES.every(etapeVue) && !prefs().tour.termine) {
      var p2 = prefs();
      _rejeuDemande = false;
      p2.tour.termine = true;
      sauverPrefs();
      tel("first_run_completed", { n: ORDRE_ETAPES.length });
    }
  }

  function montrerEtape(id) {
    if (!reperesAutorises()) return false;
    // Vérifier à l'affichage couvre aussi les rappels déjà armés par un geste
    // ou une navigation avant que le visiteur ne choisisse de parcourir le fil.
    if (lectureLibre()) return false;
    var e = ETAPES[id];
    if (!e || etapeVue(id) || tourAbandonne() || bulleVisible()) return false;
    if (ecranOccupe()) return false;
    if (_retourFilPrioritaire && ecranActif() === "feed") {
      if (id === "decouvrir" || id === "creer") _tourAttendFil = true;
      return false;
    }
    var cible = null;
    try { cible = e.cible(); } catch (_) { cible = null; }
    // `offsetParent` nul = élément dans un conteneur masqué : une bulle ancrée
    // là serait invisible (même garde que `montrerHint`, app-02).
    if (!cible || !cible.offsetParent) return false;
    var r = cible.getBoundingClientRect();
    if (!r.width && !r.height) return false;

    var bulle = document.createElement("div");
    bulle.className = "fr-tip";
    bulle.setAttribute("data-fr-tip", id);
    bulle.setAttribute("role", "dialog");
    bulle.setAttribute("aria-modal", "false");
    bulle.setAttribute("aria-labelledby", "frTipTitle");
    bulle.setAttribute("aria-describedby", "frTipText");
    // Contenu strictement statique (constantes ci-dessus) — aucune donnée
    // utilisateur n'entre ici. Échappé quand même : la règle ne souffre pas
    // d'exception, et le jour où un libellé devient dynamique, c'est déjà bon.
    bulle.innerHTML = ''
      + '<div class="fr-tip-title" id="frTipTitle">' + escapeHtml(e.titre) + '</div>'
      + '<div class="fr-tip-text" id="frTipText">' + escapeHtml(e.texte) + '</div>'
      + '<div class="fr-tip-actions">'
      +   '<button type="button" class="fr-tip-skip">Ne plus afficher</button>'
      +   '<button type="button" class="fr-tip-ok">Compris</button>'
      + '</div>';
    // Écouteurs fixes sur la bulle FRAÎCHEMENT créée (une seule fois, nœud
    // neuf) ; appel résolu au clic par `window.PassioFirstRun`, sans
    // transmettre l'événement (`fermerBulle()` sans argument).
    var btnPasser = bulle.querySelector(".fr-tip-actions > .fr-tip-skip");
    if (btnPasser) btnPasser.addEventListener("click", function () { window.PassioFirstRun.abandonnerTour(); });
    var btnCompris = bulle.querySelector(".fr-tip-actions > .fr-tip-ok");
    if (btnCompris) btnCompris.addEventListener("click", function () { window.PassioFirstRun.fermerBulle(); });

    // Ancrage borné à la fenêtre, en respectant les safe areas basses (la barre
    // de navigation occupe le bas de l'écran sur mobile).
    // ENT-C05 (audit UX/UI du 2026-11-10) : la bulle ne se pose plus SUR ce
    // qu'elle présente. C'est une carte en bas de l'écran, au-dessus de la barre
    // d'onglets, et la cible reçoit un contour ; si la cible occupe elle-même
    // ce bas d'écran, la carte monte en haut.
    var largeur = Math.min(360, window.innerWidth - 24);
    bulle.classList.add("fr-tip-carte");
    bulle.style.width = largeur + "px";
    document.body.appendChild(bulle);
    var h = bulle.offsetHeight || 120;
    var BAS = 84;
    var basCarte = window.innerHeight - BAS;
    var enHaut = r.bottom > basCarte - h - 8 && r.top < basCarte;
    bulle.style.left = Math.round((window.innerWidth - largeur) / 2) + "px";
    if (enHaut) bulle.style.top = "calc(12px + env(safe-area-inset-top, 0px))";
    else bulle.style.bottom = "calc(" + BAS + "px + env(safe-area-inset-bottom, 0px))";
    try { cible.classList.add("fr-tip-cible"); } catch (_) {}

    // Échap ferme la bulle. Écouteur porté par la BULLE, pas par `document` :
    // celui d'app-02 ferme déjà la modale sur Échap, et un second écouteur
    // global fermerait les deux d'un coup.
    bulle.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") { ev.stopPropagation(); fermerBulle(); }
    });
    var ok = bulle.querySelector(".fr-tip-ok");
    if (ok) { try { ok.focus({ preventScroll: true }); } catch (_) { try { ok.focus(); } catch (__) {} } }

    var p = prefs();
    p.tour[id] = true;
    sauverPrefs();
    tel("tour_step_seen", { step: id });
    return true;
  }

  // ⚠️ ÉCOUTEUR DE CLIC SEULEMENT, JAMAIS DE CLAVIER. app-08 porte déjà un
  // délégué qui active tout `[role="button"]` non natif à Entrée/Espace en
  // appelant `el.click()` : la frappe nous parvient donc par ce clic-là, une
  // seule fois. Ajouter ici un second écouteur clavier produirait DEUX
  // déclenchements pour une touche — le piège documenté dans app-02.
  //
  // Ni `preventDefault`, ni `stopPropagation` : l'aide s'affiche APRÈS le geste,
  // elle ne le remplace pas. Le petit délai laisse le rendu se terminer, sinon
  // la bulle s'ancre sur une rangée que le repeint va déplacer.
  //
  // ⚠️ EN PHASE DE CAPTURE, ET C'EST OBLIGATOIRE. Une tuile de passion porte un
  // `onclick` inline qui appelle `toggleProfileFilter` → `renderFeed` →
  // `renderProfileStrip`, laquelle RÉÉCRIT `#profileStrip` en entier. En phase
  // bubbling, cet `onclick` a donc déjà tourné quand l'événement atteint
  // `document` : la tuile cliquée est DÉTACHÉE du document, et
  // `ev.target.closest("#profileStrip")` remonte dans un arbre orphelin sans
  // jamais trouver la zone. L'aide ne se posait jamais — mesuré, aucun symptôme
  // visible. Même famille que le piège d'UI-4A4, où une chip déplacée était
  // « arrachée par son propre clic ». En capture, on lit la cible AVANT que
  // quiconque n'ait pu la remplacer.
  var _gesteArme = false;

  function armerAidesAuGeste() {
    if (_gesteArme) return;
    _gesteArme = true;
    document.addEventListener("click", function (ev) {
      try {
        if (!estVisiteur() || tourAbandonne() || bulleVisible()) return;
        var t = ev.target;
        if (!t || !t.closest) return;
        for (var i = 0; i < ZONES_GESTE.length; i++) {
          if (t.closest(ZONES_GESTE[i][0])) {
            var id = ZONES_GESTE[i][1];
            if (etapeVue(id)) return;
            setTimeout(function () { try { montrerEtape(id); } catch (e) { journal("aide " + id, e); } }, 450);
            return;
          }
        }
      } catch (e) { journal("aide au geste", e); }
    }, true);
  }

  // Le lecteur occupe tout l’écran. Le repère attend le retour sur le fil.
  function apresLectureStory() {
    if (estVisiteur() && ecranActif() === "feed") montrerEtape("stories");
  }

  // Déclencheur des étapes du Fil (1 et 3). L'étape « Rencontrer » a le sien,
  // posé à la première ouverture de l'écran IRL (cf. `surNavigation`).
  var _tourPlanifie = null;

  var _lectureApresValidation = false;

  function planifierTour() {
    if (!reperesAutorises() || lectureLibre() || tourAbandonne() || _tourPlanifie) return;
    _tourPlanifie = setTimeout(function () {
      _tourPlanifie = null;
      if (ecranActif() !== "feed" || document.getElementById("frWelcome")) return;
      var visiteur = estVisiteur();
      if (visiteur && _lectureApresValidation) return;
      if (!etapeVue("decouvrir")) {
        if (_rejeuDemande || !visiteur || !prefs().passions.length) {
          montrerEtape("decouvrir");
          return;
        }
        // Une fois les passions choisies, Découvrir se revoit sur demande.
        // Créer peut encore se présenter au retour de Rencontrer.
        if (!etapeVue("rencontrer")) return;
      }
      if (!etapeVue("creer")) montrerEtape("creer");
    }, 700);
  }

  function abandonnerTour() { fermerBulle("abandon"); }

  // « relançable depuis l'aide ou les options » : remet les trois indications à
  // zéro et repart de la première. Utilisable même quand le tour a été abandonné.
  function relancerTour() {
    if (!actif() || !appPrete()) return;
    var choixGarde = false;
    try { choixGarde = garderSelectionEnCours(); } catch (e) { journal("choix avant repères", e); }
    fermerBulle();
    if (typeof fermerHint === "function") fermerHint();
    _lectureApresValidation = false;
    _rejeuDemande = true;
    var p = prefs();
    // Remet TOUT à zéro — les trois étapes du premier tour comme les aides au
    // geste. « Revoir les repères » doit rendre l'écran tel qu'un nouveau venu
    // le découvre, sinon l'entrée ment sur ce qu'elle fait.
    p.tour = {};
    sauverPrefs();
    try { closeModal(); } catch (e) {}
    if (estVisiteur()) fermerBienvenue();
    try { if (typeof goTo === "function" && ecranActif() !== "feed") goTo("feed"); } catch (e) {}
    if (choixGarde) {
      rendreFil();
      try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
    }
    planifierTour();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 14. MIGRATION DES PRÉFÉRENCES DU VISITEUR VERS LE COMPTE
  // ══════════════════════════════════════════════════════════════════════════
  //
  // IDEMPOTENTE ET RELANÇABLE. Cinq propriétés exigées par le lot :
  //
  //  ① elle ne tourne qu'une fois utile — le drapeau `migre` est posé APRÈS
  //    l'écriture, donc une coupure réseau au milieu la laisse à refaire, et la
  //    refaire ne produit aucun doublon (fusion par ensemble) ;
  //  ② elle NE TOUCHE PAS à un compte qui a déjà ses passions : elle les lui
  //    abandonne entièrement (2026-09-02 — voir `comptePossedeSesPassions`).
  //    L'ancienne rédaction disait « n'écrase pas, ajoute en queue » : ajouter
  //    EST une modification du compte, et c'est le défaut qui a été corrigé ;
  //  ③ elle fusionne et dédoublonne ;
  //  ④ elle nettoie les identifiants archivés ou inconnus — un filtre qui
  //    désigne une passion disparue vide l'écran sans explication ;
  //  ⑤ elle survit à une interruption : la source (`passio_first_run_v1`) est
  //    une clé SÉPARÉE de la cible (`state.selectedFeedPassions`), donc lisible
  //    tant que le travail n'est pas fait.
  //
  // ⚠️ Elle ne dépend PAS du drapeau. La confirmation d'e-mail ramène la
  // personne par un lien neuf, éventuellement sans le paramètre d'aperçu : si
  // des préférences d'invité existent, c'est qu'elles ont été créées sous le
  // parcours — les perdre parce que l'URL a changé serait le pire des deux
  // mondes. Rien à migrer ⇒ elle ne fait rien.
  function passionArchivee(id) {
    var s = etat();
    if (!s || !s.user || !Array.isArray(s.user.profiles)) return false;
    for (var i = 0; i < s.user.profiles.length; i++) {
      var pr = s.user.profiles[i];
      if (pr && pr.passion === id && pr.archived) return true;
    }
    return false;
  }

  function idsRetenus(liste) {
    var vus = {}, out = [];
    (liste || []).forEach(function (id) {
      if (typeof id !== "string" || !id) return;
      if (vus[id]) return;                 // ③ dédoublonnage
      // ④ identifiant inconnu : ni une passion du catalogue, ni une spécialité
      // du panneau (qui est elle aussi une passion réelle du référentiel plat).
      if (!metaPassion(id) && !specialiteValide(id)) return;
      if (passionArchivee(id)) return;     // ④ passion rangée par ce compte
      vus[id] = 1; out.push(id);
    });
    return out;
  }

  // ── LE COMPTE A-T-IL DÉJÀ SES PROPRES PASSIONS ? ─────────────────────────
  //
  // ⚠️ LA QUESTION NE SE POSE PAS À `state`, ET C'EST TOUT LE PIÈGE. Sur un
  // appareil qui vient d'explorer, `state.selectedFeedPassions` contient les
  // passions de l'EXPLORATION (`appliquerPrefs` les y a mises pour personnaliser
  // le fil du visiteur) : les lire reviendrait à demander au visiteur si le
  // compte lui ressemble, et il répondrait toujours oui.
  //
  // La seule autorité est le serveur : `supaLoadUserState` (app-02) pose
  // `window._comptePassionsServeur` d'après le blob `user_state` RÉELLEMENT
  // renvoyé pour ce compte — `false` quand la ligne n'existe pas encore (compte
  // neuf), `true` dès qu'il porte une passion vivante ou une sélection de fil.
  //
  // Repli quand le verdict n'a pas pu être rendu (hors ligne, SDK absent,
  // test) : on ne retient QUE ce qui ne peut pas venir de l'exploration — un
  // profil-passion vivant (le visiteur n'en crée aucun) ou une passion
  // sélectionnée que le visiteur n'a PAS choisie.
  function comptePossedeSesPassions() {
    if (window._comptePassionsServeur === true) return true;
    if (window._comptePassionsServeur === false) return false;
    var s = etat();
    if (!s) return false;
    try {
      var profils = (s.user && Array.isArray(s.user.profiles)) ? s.user.profiles : [];
      for (var i = 0; i < profils.length; i++) {
        // ⚠️ `_parDefaut` EXCLU : `boot()` (app-08) fabrique un profil de
        // remplissage — « Musique » — pour tout compte dont le serveur ne rend
        // aucun profil. Le compter revenait à dire « ce compte a déjà ses
        // passions » d'un compte qui vient de naître, et à JETER les trois
        // passions que le visiteur venait de choisir.
        if (profils[i] && profils[i].passion && !profils[i].archived && !profils[i]._parDefaut) return true;
      }
    } catch (e) {}
    try {
      var duVisiteur = {};
      prefs().passions.forEach(function (id) { duVisiteur[id] = 1; });
      var sel = Array.isArray(s.selectedFeedPassions) ? s.selectedFeedPassions : [];
      for (var j = 0; j < sel.length; j++) if (sel[j] && !duVisiteur[sel[j]]) return true;
    } catch (e) {}
    return false;
  }

  // Les préférences d'exploration ont fini leur vie : elles ne doivent plus
  // jamais être proposées à un compte. On les vide plutôt que de seulement
  // poser `migre`, pour qu'aucun chemin futur ne puisse les relire.
  function abandonnerPrefsVisiteur() {
    var p = prefs();
    p.passions = [];
    p.specialites = [];
    p.intents = [];
    p.migre = true;
    sauverPrefs();
  }

  // Le démarrage peut être terminé sans session ou après une coupure réseau.
  // Dans ces deux cas, un état local vide ne dit rien des passions du compte.
  // Seule la lecture réussie dans app-02 lève l'exigence pour ce compte.
  function restaurationEnAttente() {
    var uid = uidSupabase();
    try { return !!uid && localStorage.getItem("passio_restauration_requise") === uid; }
    catch (e) { return false; }
  }

  function migrerPreferences() {
    var s = etat();
    if (!s || restaurationEnAttente()) return false;
    var p = prefs();
    var rien = !p.passions.length && !p.specialites.length && !p.intents.length;
    if (p.migre || rien) return false;

    // ⚠️ UN COMPTE QUI A SES PASSIONS NE REÇOIT PAS CELLES D'UNE EXPLORATION.
    // Demande de Benjamin le 2026-09-02, après essai réel : « j'étais dans l'app
    // sans compte pour découvrir, j'ai mis plein de passions pour voir, ensuite
    // je me suis connecté à mon vrai compte et tu as mélangé les infos de la
    // page de découverte avec mon compte… les infos enregistrées dans un compte
    // doivent être enregistrées au compte. »
    //
    // La version précédente FUSIONNAIT (les passions du compte d'abord, celles
    // du visiteur en queue) en se croyant prudente parce qu'elle n'écrasait
    // rien. Mais « ne rien écraser » n'est pas « ne rien ajouter » : douze
    // passions cochées « pour voir » se retrouvaient dans le fil d'un compte
    // qui n'en avait jamais voulu — et repartaient au serveur avec le reste.
    //
    // L'adoption ne vaut donc que pour un compte SANS passion : celui qu'on
    // vient de créer au bout de l'exploration, et qui n'a rien à défendre.
    if (comptePossedeSesPassions()) {
      var nAbandonnees = p.passions.length;   // mesuré AVANT le vidage
      abandonnerPrefsVisiteur();
      tel("guest_preferences_discarded", { n: nAbandonnees });
      return false;
    }

    // ② LES CHOIX DU VISITEUR PASSENT EN TÊTE, et l'ordre porte le sens : le
    // premier identifiant est la passion PRIMAIRE (cf. `setFeedPassions`).
    //
    // ⚠️ L'ordre inverse était un défaut mesuré. Le compte n'a rien à lui (garde
    // ci-dessus), donc `selectedFeedPassions` ne contient au mieux que le profil
    // de remplissage fabriqué par `boot()` — « Musique ». Le concaténer d'abord
    // en faisait la passion primaire de quelqu'un qui avait choisi Cuisine,
    // Photo et Randonnée. Le reste est conservé en queue : la fusion par
    // ensemble est ce qui rend la fonction relançable sans produire de doublon.
    var duCompte = Array.isArray(s.selectedFeedPassions) ? s.selectedFeedPassions : [];
    // ⚠️ `interetsDuVisiteur` et non `p.passions` : les spécialités cochées sont
    // des intérêts à part entière depuis le 2026-09-02, et les oublier ici
    // referait perdre le choix précis au moment MÊME où le visiteur crée son
    // compte — le pire endroit, puisque c'est là qu'il devient durable.
    // Et les choix du visiteur restent EN TÊTE (règle ② ci-dessus).
    //
    // ③ LES CHOIX DU VISITEUR DEVIENNENT LES PASSIONS DU COMPTE (2026-09-18).
    // Jusqu'ici ils n'entraient que comme INTÉRÊTS de fil : le compte lisait
    // quatre passions dans son Fil et son Profil disait « 0 » — puis « 3 »
    // après « Mes passions », le Fil montant à SEPT. C'est la capture de
    // Benjamin. On les ATTACHE donc (`ajouterPassionAuCompte`, le seul moteur
    // d'ajout, plafond compris), et `setFeedPassions` — borné aux passions
    // possédées dès qu'il y en a — ne garde que celles-là.
    var choix = idsRetenus(interetsDuVisiteur(p));
    var attache = attacherPassionsAuCompte(choix);
    var retenus = attache.faite ? attache.attachees : choix;
    var fusion = idsRetenus(retenus.concat(duCompte));
    if (fusion.length) {
      try { if (typeof setFeedPassions === "function") setFeedPassions(fusion); } catch (e) { journal("migration passions", e); return false; }
    }
    // ⚠️ UN REFUS QUI NE SE PRONONCE PAS EST INDISCERNABLE D'UNE PANNE : au-delà
    // du plafond, on dit ce qui a été gardé plutôt que de laisser chercher.
    if (attache.ecartees.length) {
      try {
        var offertes = (typeof PASSIONS_OFFERTES !== "undefined") ? PASSIONS_OFFERTES : attache.attachees.length;
        // Plafond levé (lancement gratuit, 2026-11-01) : un écart n'est plus une
        // limite atteinte mais un ajout qui a échoué — le dire tel quel.
        var plafonne = (typeof plafondPassionsActif === "function") ? plafondPassionsActif() : true;
        if (typeof toast === "function") {
          toast(plafonne
            ? "Ton compte garde tes " + attache.attachees.length + " premières passions (" + offertes + " offertes)."
            : attache.ecartees.length + " passion" + (attache.ecartees.length > 1 ? "s n'ont" : " n'a")
              + " pas pu être ajoutée" + (attache.ecartees.length > 1 ? "s" : "") + " — tu peux les reprendre depuis ton profil.");
        }
      } catch (e) {}
    }

    // Envies du Fil : même règle, union sans écrasement.
    if (p.intents.length) {
      try {
        var actuelles = (typeof feedIntentsSelected === "function") ? (feedIntentsSelected() || []) : [];
        var vus = {}, envies = [];
        actuelles.concat(p.intents).forEach(function (i) {
          if (typeof i === "string" && i && !vus[i]) { vus[i] = 1; envies.push(i); }
        });
        if (typeof setFeedIntents === "function") setFeedIntents(envies);
      } catch (e) { journal("migration envies", e); }
    }

    // Spécialités : conservées telles quelles sur le compte (elles disent ce que
    // la personne a précisément coché, pas seulement ce que le fil filtre),
    // débarrassées de celles dont la passion parente n'a pas survécu au filtre
    // ci-dessus.
    var gardees = {};
    fusion.forEach(function (id) { gardees[id] = 1; });
    var specs = p.specialites.filter(function (sid) {
      return specialiteValide(sid) && gardees[passionDeSpecialite(sid)];
    });
    try {
      s.user = s.user || {};
      var deja = Array.isArray(s.user.passionSpecialites) ? s.user.passionSpecialites : [];
      var vus2 = {}, union = [];
      deja.concat(specs).forEach(function (x) { if (typeof x === "string" && x && !vus2[x]) { vus2[x] = 1; union.push(x); } });
      s.user.passionSpecialites = union;
    } catch (e) { journal("migration spécialités", e); }

    // État du tour : reporté tel quel, pour ne pas relancer depuis le début.
    try {
      s.firstRunTour = p.tour;
      if (typeof saveState === "function") saveState();
    } catch (e) { journal("migration tour", e); }

    // ① Drapeau posé APRÈS le travail : une coupure avant cette ligne laisse la
    // migration à refaire, et la refaire est sans effet de bord.
    p.migre = true;
    sauverPrefs();
    tel("guest_preferences_migrated", { n: fusion.length, s: specs.length, n_ecartees: attache.ecartees.length });
    return true;
  }

  // ── LES CHOIX DU VISITEUR S'ATTACHENT AU COMPTE (2026-09-18) ──────────────
  //
  // Rend `{ faite, attachees, ecartees }`. `faite` vaut `false` quand le moteur
  // d'ajout n'est pas là (app-06 absent) : l'appelant retombe alors sur les
  // simples intérêts, comme avant — jamais sur rien.
  //
  // ⚠️ `ajouterPassionAuCompte` EST LE SEUL MOTEUR (app-06) : plafond, doublon,
  // Fil, sauvegarde et synchronisation y sont déjà. On ne recopie rien. Mais au
  // plafond il OUVRE la fenêtre payante — d'où la mesure des places AVANT
  // chaque appel : ici personne n'a rien demandé, une fenêtre serait un
  // mur posé sur un geste automatique.
  //
  // ⚠️ LE PROFIL DE REMPLISSAGE DE `boot()` CÈDE LA PLACE. « Musique »
  // (`_parDefaut`) n'est pas un choix, et laissé là il prendrait l'une des
  // trois places offertes : le visiteur qui a choisi trois passions n'en
  // garderait que deux, plus une qu'il n'a jamais demandée. Il ne part que si
  // l'on attache réellement quelque chose (sinon `currentProfileId` pointerait
  // dans le vide).
  //
  // ⚠️ ON JUGE SUR L'ÉTAT, PAS SUR LE RETOUR : `ajouterPassionAuCompte` rend
  // `null` aussi quand elle RESTAURE une archivée (chemin qui se suffit à
  // lui-même). « Attachée » = une entrée vivante qui porte cet identifiant.
  function attacherPassionsAuCompte(ids) {
    var res = { faite: false, attachees: [], ecartees: [] };
    var s = etat();
    if (!s || !ids || !ids.length) return res;
    if (typeof ajouterPassionAuCompte !== "function") return res;
    res.faite = true;
    s.user = s.user || {};
    if (!Array.isArray(s.user.profiles)) s.user.profiles = [];
    var sansRemplissage = s.user.profiles.filter(function (pr) { return !(pr && pr._parDefaut); });
    if (sansRemplissage.length !== s.user.profiles.length) s.user.profiles = sansRemplissage;
    var premiere = null;
    ids.forEach(function (id) {
      var places = Infinity;
      try { if (typeof passionsRestantesOffertes === "function") places = passionsRestantesOffertes(); } catch (e) {}
      if (!(places > 0)) { res.ecartees.push(id); return; }
      try { ajouterPassionAuCompte(id, ""); } catch (e) { journal("attacher passion", e); }
      var vivante = null;
      for (var i = 0; i < s.user.profiles.length; i++) {
        var pr = s.user.profiles[i];
        if (pr && pr.passion === id && !pr.archived) { vivante = pr; break; }
      }
      if (vivante) { res.attachees.push(id); if (!premiere) premiere = vivante; }
      else res.ecartees.push(id);
    });
    // La passion de départ du Studio est la PREMIÈRE choisie, pas la dernière
    // attachée (`ajouterPassionAuCompte` rebascule `currentProfileId` à chaque appel).
    if (premiere) s.user.currentProfileId = premiere.id;
    return res;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 15. ENTRÉE DIRECTE — appelée par `boot()` à la place de `showLanding()`
  // ══════════════════════════════════════════════════════════════════════════
  //
  // Rend `true` quand elle a pris la main. `boot()` n'appelle `showLanding()`
  // que si elle rend `false` — donc drapeau coupé, ou compte existant.
  //
  // Ce qui n'est PAS affiché avant le fil, par construction : long carrousel,
  // présentation plein écran, formulaire d'inscription, demande de GPS, demande
  // de notification, demande de profil complet. Aucun de ces appels n'existe
  // ici, et le tour lui-même est différé.
  var _entree = false;

  function entreeDirecte() {
    if (!actif()) return false;
    if (!appPrete()) return false;      // `boot()` a posé `state` avant d'appeler
    if (compteExistant()) return false; // exigence : jamais pour un compte existant
    if (_entree) return true;
    _entree = true;

    document.documentElement.classList.add(CLASSE_RACINE);
    var l = document.getElementById("landing");   if (l) l.classList.remove("active");
    var o = document.getElementById("onboarding"); if (o) o.classList.remove("active");

    var p = prefs();
    if (!p.debut) { p.debut = Date.now(); sauverPrefs(); }

    // Préférences déjà choisies lors d'une visite précédente : le fil est
    // personnalisé AVANT le premier rendu, pas après.
    appliquerPrefs();

    try { if (typeof renderEverything === "function") renderEverything(); } catch (e) { journal("renderEverything", e); }
    try { document.body.classList.add("screen-feed-active"); } catch (e) {}

    // ⚠️ Lecture seule, et JAMAIS `supaInit()` (qui écrit).
    chargerContenuPublic();

    armerAidesAuGeste();

    tel("first_run_started", { deep: lienProfond() ? 1 : 0, known: p.passions.length ? 1 : 0 });

    // Carte de bienvenue et tour : différés, et jamais posés par-dessus une
    // destination de lien profond. La reprise est bornée — un lien profond qui
    // n'aboutit pas ne doit pas laisser tourner un minuteur pour toujours.
    planifierAccueil();
    return true;
  }

  var _essaisAccueil = 0;
  var ESSAIS_ACCUEIL_MAX = 40;   // ~24 s à 600 ms — le temps d'un réseau mobile froid

  function planifierAccueil() {
    if (!estVisiteur()) return;
    if (_essaisAccueil >= ESSAIS_ACCUEIL_MAX) return;
    _essaisAccueil++;
    // Sans lien profond, la carte se pose SOUS l'écran de lancement (340 ms de pose,
    // js/ecran-lancement.js) : 600 ms plus tard, elle poussait tout le fil vers le bas
    // sous les yeux du visiteur (2026-12-20).
    var premiereTentative = _essaisAccueil === 1 && !lienProfond();
    setTimeout(function () {
      try {
        if (!estVisiteur()) return;
        if (ecranOccupe() || ecranActif() !== "feed") { planifierAccueil(); return; }
        if (accueilCetteSession()) { planifierTour(); return; }
        if (!poserBienvenue()) { planifierAccueil(); return; }
      } catch (e) {
        // Le corps entier est sous `try` et REPLANIFIE au lieu de conclure :
        // une exception venue d'un `setTimeout` n'est rattrapée par personne, et
        // conclure ici tuerait la chaîne en silence (piège des liens profonds).
        journal("accueil", e);
        planifierAccueil();
      }
    }, premiereTentative ? 50 : 600);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 16. RETOUR STABLE APRÈS AUTHENTIFICATION
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ AUCUNE ACTION N'EST REJOUÉE. On remet la personne devant l'écran et le
  // contenu qu'elle regardait, et on RAPPELLE ce qu'elle voulait faire — le
  // dernier geste lui appartient. Publier, envoyer un message ou s'inscrire à
  // une activité automatiquement après une création de compte serait un effet
  // externe qu'elle n'a pas confirmé.
  var RAPPELS = {
    commenter: "Tu peux écrire ton commentaire.",
    suivre:    "Tu peux suivre cette personne.",
    message:   "Tu peux envoyer ton message.",
    publier:   "Tu peux publier ta création.",
    bobine:    "Tu peux publier ta bobine.",
    activite:  "Tu peux proposer ton activité.",
    rejoindre: "Tu peux confirmer ta participation."
  };

  var _apresFait = false;

  function apresAuthentification() {
    // ⚠️ DEUX CHEMINS MÈNENT ICI, et un seul passe par `onbFinish`.
    //   • inscription → âge → prénom → passions → `onbFinish` → ici ;
    //   • « J'ai déjà un compte » → `onbDoAuth` fait `location.reload()`, et
    //     la confirmation d'e-mail ramène par un LIEN NEUF : dans les deux cas
    //     `onbFinish` n'est jamais atteint, c'est `reprise()` qui appelle ici.
    // Sans ce garde, les deux chemins se croiseraient un jour et enverraient
    // deux fois `guest_signup_completed`.
    // Garder le retour et les préférences tant que la relecture est attendue.
    if (_apresFait || restaurationEnAttente()) return;
    // ⚠️ `onbFinish` (app-02) appelle ici SANS CONDITION, donc aussi pour une
    // inscription qui n'a jamais traversé le parcours de première visite —
    // drapeau coupé, ou compte créé par le chemin historique. Sans cette sortie,
    // ces inscriptions-là émettraient `guest_signup_completed`, et le centre de
    // pilotage compterait comme « venues du mode invité » des créations de
    // compte qui n'en viennent pas. `debut` est posé par `entreeDirecte()` : sa
    // présence est la seule preuve que le parcours a bien eu lieu.
    var pref = prefs();
    if (!pref.debut && !pref.retour && !pref.passions.length && !pref.specialites.length) return;
    _apresFait = true;
    var migre = migrerPreferences();
    tel("guest_signup_completed", { migrated: migre ? 1 : 0 });

    var r = pref.retour;
    // Le retour ne sert qu'une fois : le garder ferait re-naviguer à chaque
    // rechargement suivant, longtemps après que la personne soit passée à autre chose.
    pref.retour = null;
    // LOT-2 : le formulaire de compte est fini — son entrée d'historique (posée
    // par `ouvrirAuth`) est reprise, sinon elle resterait un retour mort.
    try { document.body.classList.remove("fr-auth-dessus"); } catch (e) {}
    if (_authHistoriquePose) {
      _authHistoriquePose = false;
      try { if (typeof releaseOverlayHistory === "function") releaseOverlayHistory(); } catch (e) {}
    }
    sauverPrefs();

    setTimeout(async function () {
      try {
        // LOT-2 (PAR-C02) : la CIBLE d'abord — la publication, l'activité ou la
        // bobine que la personne regardait est rouverte par sa fonction
        // d'ouverture, et le rappel s'affiche dessus. Aucune action n'est rejouée.
        function rappelerSurLaFiche() {
          if (r.action && RAPPELS[r.action] && memeCible(cibleOuverte(), r.cible) && typeof toast === "function") {
            toast(RAPPELS[r.action]);
          }
        }
        if (r && r.cible && r.cible.genre === "discussion") {
          // Une confirmation d'e-mail peut ouvrir un onglet dont le fil n'a
          // pas encore chargé cette publication. Même lecture que le lien partagé.
          if (!findPostAnywhere(r.cible.id) && !postSupprime(r.cible.id) && typeof _lienPartageChercherPost === "function") {
            var ecranInitial = ecranActif();
            var hashInitial = window.location.hash;
            await _lienPartageChercherPost(r.cible.id);
            if (ecranActif() !== ecranInitial || window.location.hash !== hashInitial || ecranOccupe()) return;
          }
          if (rouvrirCible(r.cible)) {
            var champ = document.getElementById("newComment");
            if (champ && pointeurFin()) champ.focus({ preventScroll: true });
            setTimeout(rappelerSurLaFiche, 400);
          } else if (typeof toast === "function") toast("Cette discussion n’est plus disponible.");
          return;
        }
        if (r && r.cible && rouvrirCible(r.cible)) {
          setTimeout(rappelerSurLaFiche, 400);
          return;
        }
        // Une passion que l'appareil ne nomme pas encore (créée dans l'app, ou
        // référentiel pas encore chargé) : le routeur de lien la lit, l'ouvre,
        // puis le rappel s'affiche dessus (app-06, 2026-12-12).
        if (r && r.cible && r.cible.genre === "passion"
            && typeof ouvrirLienPassion === "function" && ouvrirLienPassion(r.cible.id, rappelerSurLaFiche)) return;
        // Après la confirmation d'e-mail, la fiche peut manquer du nouveau
        // cache. Son hash d'historique (#event-…) ne rouvre pas l'invitation.
        if (r && r.cible && r.cible.genre === "activite"
            && typeof _ouvrirLienActivite === "function" && _ouvrirLienActivite(r.cible.id, rappelerSurLaFiche)) return;
        if (r && r.hash) {
          // Destination de lien profond : on redonne la main aux routages
          // existants (`#reel=`, `#irl-event-`…) en reposant le hash.
          try { if (window.location.hash !== r.hash) window.location.hash = r.hash; } catch (e) {}
        } else if (r && r.screen && r.screen !== "feed") {
          // « Si la destination n'existe plus, revenir proprement dans Découvrir. »
          var cible = document.getElementById("screen-" + r.screen);
          try { if (typeof goTo === "function") goTo(cible ? r.screen : "feed"); } catch (e) {}
        }
        if (r && typeof r.scroll === "number" && r.scroll > 0) {
          var m = document.getElementById("appMain");
          if (m) { try { m.scrollTop = r.scroll; } catch (e) {} }
        }
        if (r && r.action && RAPPELS[r.action]) {
          try { if (typeof toast === "function") toast(RAPPELS[r.action]); } catch (e) {}
        }
      } catch (e) { journal("retour", e); }
    }, 350);

    // Le parcours de première visite est terminé : la classe racine part, les
    // gates cessent (le compte existe), et les prochaines visites sont des
    // visites normales. Les préférences restent en place tant que la migration
    // n'est pas confirmée — elles seront rejouées au prochain boot sinon.
    try { document.documentElement.classList.remove(CLASSE_RACINE); } catch (e) {}
    if (migre) tel("first_run_completed", { via: "signup" });
  }

  // Pré-remplit l'étape « passions » de l'onboarding avec ce que le visiteur a
  // déjà choisi : lui redemander serait un second onboarding.
  function prefiller() {
    var p = prefs();
    var ids = idsRetenus(p.passions);
    if (!ids.length) return;
    try {
      if (typeof selectedPassions !== "undefined") {
        selectedPassions = ids.slice();
        if (typeof renderPassionGrid === "function") renderPassionGrid();
      }
    } catch (e) { journal("préremplissage", e); }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 17. CROCHETS APPELÉS PAR LES MOTEURS
  // ══════════════════════════════════════════════════════════════════════════

  // Appelé par `goTo` (app-02) après le changement d'écran.
  function surNavigation(screen) {
    if (!reperesAutorises()) return;
    if (screen !== "feed") _lectureApresValidation = false;
    fermerBulle();
    if (screen === "irl") {
      // « Ne jamais déclencher automatiquement la géolocalisation. » UI-4A0 arme
      // déjà ce marqueur avant chaque rendu ; on le réarme ici pour que la
      // garantie tienne aussi lorsque ce lot est coupé. Le marqueur est à usage
      // unique et consommé par `renderIRL` : la position reste demandable par un
      // geste explicite.
      try { window._passioIrlSkipGeoOnce = true; } catch (e) {}
      setTimeout(function () { try { montrerEtape("rencontrer"); } catch (e) { journal("étape IRL", e); } }, 700);
      return;
    }
    var secondaire = ETAPES_ECRAN[screen];
    if (secondaire) {
      setTimeout(function () { try { montrerEtape(secondaire); } catch (e) { journal("étape " + screen, e); } }, 700);
      return;
    }
    if (screen === "feed") {
      // ⚠️ UN COMPTE N'A PAS DE CARTE DE BIENVENUE, DONC PAS DE `planifierAccueil`.
      // Celle-ci est gardée par `estVisiteur()` et sortirait en silence : le
      // retour sur le Fil ne reposerait alors JAMAIS de repère pour un compte
      // neuf, et le lot serait muet — indiscernable d'un lot cassé.
      if (!estVisiteur()) { planifierTour(); return; }
      // Le budget d'essais est REMIS À ZÉRO à chaque retour sur le fil : sinon
      // une navigation un peu longue (Rencontrer, une fiche, un profil) le
      // consommerait entièrement et la carte de bienvenue ne serait jamais
      // posée — un lot muet, indiscernable d'un lot cassé.
      _essaisAccueil = 0;
      planifierAccueil();
    }
  }

  // Ouverture d'un contenu par un visiteur. `kind` appartient à une liste FERMÉE
  // ("post" | "profil" | "activite") : aucun identifiant, aucun titre, aucun
  // pseudo ne quitte l'appareil — c'est un compteur d'usage, pas une trace.
  var CONTENUS = { post: 1, profil: 1, activite: 1 };

  function contenuOuvert(kind) {
    if (!estVisiteur()) return;
    tel("guest_content_opened", { kind: CONTENUS[kind] ? kind : "autre" });
  }

  // Appelé par `renderFeed` (app-02) : le fil de DÉCOUVERTE d'un visiteur qui
  // n'a encore rien choisi. Voir le commentaire au point d'appel — c'est lui qui
  // porte le raisonnement.
  //
  // ⚠️ La condition est « aucune SOURCE choisie », pas « aucun contenu » : dès
  // qu'une passion est cochée, la sélection normale reprend, y compris si elle
  // ne donne rien (ce vide-là est un choix, et le repli d'exploration d'app-02
  // s'en charge déjà).
  //
  // ⚠️ UNE ENVIE COCHÉE NE FERME PLUS CE FIL (2026-09-09). Elle le fermait tant
  // que les envies étaient une source : le visiteur qui touchait « Apprendre »
  // basculait alors sur la sélection additive, où son envie ramenait du contenu.
  // Depuis qu'une envie ne fait plus que FILTRER (amendement d'ADR-011 §1), elle
  // n'apporte plus rien : sortir d'ici sur ce seul geste aurait rendu un fil VIDE
  // à un visiteur qui n'a encore rien pu choisir — un cul-de-sac créé par le
  // correctif lui-même. La découverte reste donc sa source, et l'envie la filtre.
  // ⚠️ UN COMPTE NEUF ATTERRISSAIT SUR UN FIL VIDE (2026-09-10). Depuis que la
  // confirmation d'e-mail est active (2026-08-30), `signUp` ne rend pas de
  // session : `onbDoAuth` s'arrête sur « Vérifie tes e-mails » et l'onboarding
  // (âge → prénom → passions) n'est JAMAIS atteint. Le lien de confirmation
  // ouvre une session, `boot()` pose `onboarded = true` et entre directement
  // dans l'app avec un profil de REMPLISSAGE (`_parDefaut`), que
  // `restoreFeedPassions()` écarte volontairement — donc aucune passion active.
  // `feedFollowingOn` valant `true` et la personne ne suivant personne, le
  // premier écran après l'inscription était : « Tu ne suis encore personne ».
  //
  // Ce fil de découverte l'aurait sauvée, mais il exigeait `estVisiteur()`. Or
  // ce compte est, du point de vue de ce qu'il y a à MONTRER, dans exactement
  // l'état d'un visiteur : rien de choisi, personne de suivi. C'est cet état-là
  // qui décide, pas la présence d'un compte.
  function comptePasEncoreGarni() {
    var s = etat();
    if (!s || !s.user) return false;
    // Une passion VIVANTE et voulue ? Le profil de remplissage de `boot()` n'en
    // est pas une — il est marqué `_parDefaut` et n'est compté nulle part.
    var choisies = (s.user.profiles || []).filter(function (p) { return p && !p.archived && !p._parDefaut; });
    if (choisies.length) return false;
    if ((s.user.following || []).length) return false;
    return true;
  }

  function filDecouverte() {
    if (!actif() || !appPrete()) return false;
    if (prefs().passions.length) return false;
    try { if (typeof _activeFeedPassions !== "undefined" && _activeFeedPassions && _activeFeedPassions.size) return false; } catch (e) {}
    if (estVisiteur()) return true;
    return comptePasEncoreGarni();
  }

  // ⚠️ LE CONTENU FABRIQUÉ SE DIT À TOUT LE MONDE, PAS AUX SEULS VISITEURS
  // (2026-09-10). Ces trois garanties étaient conditionnées à `estVisiteur()`,
  // donc elles S'ÉTEIGNAIENT à la seconde où quelqu'un créait un compte — c'est
  // à dire pour exactement les personnes à qui l'application est envoyée. Le fil
  // porte 550 publications de démonstration signées par 29 comptes fabriqués,
  // contre 33 publications réelles mesurées en production : un testeur inscrit
  // voyait donc un fil fabriqué à 94 %, SANS la moindre étiquette, et pouvait
  // s'inscrire à une rencontre qui n'existe pas, chez un organisateur qui
  // n'existe pas. Un compte ne rend pas le décor vrai.
  //
  // Le discriminant reste `actif()` (le kill switch du lot rend le fil d'avant
  // à l'octet près) et `appPrete()` — jamais l'existence d'un compte.
  function contenuDemoSignale() { return actif() && appPrete(); }

  // Appelé par le rendu d'une carte de publication (app-02) : étiquette
  // « Exemple PASSIO » sur le contenu de démonstration, pour TOUT LE MONDE.
  // Rend une chaîne HTML, ou "" — jamais `null`.
  function etiquetteDemo(p) {
    if (!contenuDemoSignale() || !estDemo(p)) return "";
    return '<span class="fr-demo-tag" title="Contenu de démonstration">Exemple PASSIO</span>';
  }

  // Les chiffres d'une activité de démonstration ne doivent RIEN promettre :
  // ni une proximité (la distance vient d'un point de référence, pas de la
  // position de la personne — qu'on ne demande jamais), ni des participants qui
  // n'existent pas. Consommée par `ui-v4a2-cartes.js`, aux deux endroits qui
  // fabriquent ces lignes. Vaut pour tout le monde : un faux « 12 participants »
  // ment autant à un inscrit qu'à un visiteur.
  function masquerChiffresDemo(ev) {
    return contenuDemoSignale() && evenementDemo(ev);
  }

  // Une activité de démonstration n'est jamais présentée comme une rencontre
  // réellement disponible : la participation y est refusée AVANT même le gate
  // d'authentification, avec sa propre explication — et pour tout le monde,
  // compte ou pas. Un compte inscrit qui répond « j'y vais » à l'activité `e1`
  // écrivait vers un `event_id` absent de la base : refus RLS silencieux (le SDK
  // ne lève pas), donc une participation affichée à l'écran et inexistante en
  // vrai. Le jour dit, personne au rendez-vous.
  function participationPossible(ev) {
    if (!contenuDemoSignale()) return true;
    if (evenementDemo(ev)) {
      try { if (typeof toast === "function") toast("Cette activité est un exemple : elle n'accueille pas de vraie participation."); } catch (e) {}
      return false;
    }
    return true;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 18. API PUBLIQUE
  // ══════════════════════════════════════════════════════════════════════════
  window.PassioFirstRun = {
    actif: actif,
    estVisiteur: estVisiteur,
    etatPremierFil: etatPremierFil,
    reprendrePremierFil: reprendrePremierFil,
    // Autorité UNIQUE des trois repères, et sa lecture par `montrerHint`
    // (app-02). Exposées pour que le verrou mesure la fonction RÉELLE.
    reperesAutorises: reperesAutorises,
    reperesEnCours: reperesEnCours,
    aidesHistoriquesEnPause: aidesHistoriquesEnPause,
    entreeDirecte: entreeDirecte,
    prefs: prefs,
    passionsChoisies: function () { return interetsDuVisiteur(prefs()); },
    oublierPrefs: oublierPrefs,
    // Panneau
    ouvrirPersonnalisation: ouvrirPersonnalisation,
    basculerPassion: basculerPassion,
    basculerSpecialite: basculerSpecialite,
    voirToutes: voirToutes,
    chercherDansPanneau: chercherDansPanneau,
    validerPersonnalisation: validerPersonnalisation,
    poserNoteLocale: poserNoteLocale,
    chercher: chercher,
    specialitesDe: specialitesDe,
    // Exposée pour que le banc éprouve le classement RÉEL (2026-10-06).
    classerPopulaires: classerPopulaires,
    // Bienvenue
    fermerBienvenue: fermerBienvenue,
    // Tour
    prioriserRetourFil: prioriserRetourFil,
    apresLectureStory: apresLectureStory,
    relancerTour: relancerTour,
    abandonnerTour: abandonnerTour,
    fermerBulle: fermerBulle,
    montrerEtape: montrerEtape,
    // Exposés pour que le verrou « toute aide déclarée a une ancre atteignable »
    // interroge la table RÉELLE, et non une copie recopiée dans le test — une
    // copie serait restée verte le jour où la production a perdu son ancre.
    zonesGeste: function () { return ZONES_GESTE.slice(); },
    cibleEtape: function (id) {
      var e = ETAPES[id];
      if (!e || typeof e.cible !== "function") return null;
      try { return e.cible() || null; } catch (_) { return null; }
    },
    // Auth
    requireAuthentication: requireAuthentication,
    allerInscription: allerInscription,
    allerConnexion: allerConnexion,
    noterConfirmationDiscussion: noterConfirmationDiscussion,
    // Exposée pour `openAuthScreen` (app-02) : quand l'écran de connexion est
    // ouvert depuis les Paramètres ou après une déconnexion, la porte
    // « ← Continuer à explorer » doit exister là aussi — sinon l'onboarding
    // reste un écran plein sans retour pour qui change d'avis.
    poserSortieExploration: poserSortieExploration,
    apresAuthentification: apresAuthentification,
    retourExploration: retourExploration,
    fermerAuthParRetour: fermerAuthParRetour,
    cibleOuverte: cibleOuverte,
    continuerExploration: continuerExploration,
    migrerPreferences: migrerPreferences,
    // Exposée pour que le verrou interroge la RÈGLE réelle plutôt qu'une copie
    // recopiée dans le test — une copie ne prouverait que sa propre cohérence.
    comptePossedeSesPassions: comptePossedeSesPassions,
    prefiller: prefiller,
    // Crochets moteurs
    surNavigation: surNavigation,
    apresRestauration: apresRestauration,
    filDecouverte: filDecouverte,
    contenuOuvert: contenuOuvert,
    etiquetteDemo: etiquetteDemo,
    // Exposée pour `_irlWeeklyDigest` (app-07, 2026-11-09) : le résumé de la
    // semaine comptait les activités d'exemple — un SEUL discriminant, celui-ci.
    evenementDemo: evenementDemo,
    participationPossible: participationPossible,
    masquerChiffresDemo: masquerChiffresDemo
  };

  // Fonction commune demandée par le lot, appelable telle quelle depuis
  // n'importe quel moteur : `if (!requireAuthentication("suivre")) return;`
  // Posée sur `window` (et non déclarée en haut niveau) pour ne créer aucun
  // global susceptible d'être écrasé en silence par un autre script.
  window.requireAuthentication = requireAuthentication;

  // ── Reprise ───────────────────────────────────────────────────────────────
  //
  // ⚠️ En production, ce fichier est INLINÉ et s'exécute avant le bloc app (`app/`) : au
  // moment où il est évalué, ni `state` ni `boot` n'existent. `entreeDirecte()`
  // est appelée par `boot()` lui-même, donc rien à attendre pour l'entrée. Il
  // reste deux cas à rattraper : la migration d'un retour de confirmation
  // d'e-mail (l'application démarre avec une session, sans passer par
  // `onbFinish`), et la remise à zéro des compteurs.
  //
  // Compteurs remis à zéro sur `passio:app-ready` : sans ça, un module inliné
  // brûle son budget de reprise PENDANT la saisie du code d'accès, quand
  // l'application n'existe pas encore (piège ③ du 2026-08-28).
  // ⚠️ ON N'ADOPTE RIEN AVANT QUE LE COMPTE AIT PARLÉ. `passio:app-ready` part
  // au CHARGEMENT du script d'application, donc AVANT que `boot()` ait fini
  // d'attendre `supaLoadUserState` : à 1 200 ms, un vrai compte peut encore
  // ressembler à un compte neuf, et `migrerPreferences` lui verserait alors les
  // passions de l'exploration en croyant bien faire. On attend donc le verdict
  // `window._etatCompteCharge` (app-02), posé à CHAQUE sortie de la fonction
  // d'hydratation, y compris les sorties précoces.
  //
  // ⚠️ L'ATTENTE EST BORNÉE, et son épuisement n'annule pas le travail : hors
  // ligne, l'hydratation ne rend jamais son verdict, et ne rien faire du tout
  // ferait perdre au visiteur les passions qu'il vient de choisir. Au bout des
  // essais, `comptePossedeSesPassions` retombe sur son repli local, qui ne
  // retient que ce qui ne peut PAS venir de l'exploration.
  var ESSAIS_HYDRATATION = 12;      // 12 × 600 ms ≈ 7 s
  var _essaisHydratation = 0;
  // app-02 confirme la lecture de ce compte, même tardivement. Différer d'un
  // tour pour finir l'hydratation et revérifier l'identité avant la migration.
  function apresRestauration(compte) {
    if (!compte || uidSupabase() !== compte || restaurationEnAttente()) return;
    _essaisHydratation = 0;
    planifierMigration(0, compte);
  }

  // Le minuteur d'un compte en restauration ne doit pas migrer les choix
  // vers un autre compte connecté dans l'intervalle.
  function planifierMigration(delai, compte) {
    var attendu = compte || uidSupabase();
    setTimeout(function () {
      if (!attendu || uidSupabase() === attendu) migrerQuandLeCompteAParle();
    }, delai);
  }

  function migrerQuandLeCompteAParle() {
    try {
      if (!appPrete() || !compteExistant()) return;
      var p = prefs();
      var aFaire = (!p.migre && (p.passions.length || p.specialites.length || p.intents.length)) || !!p.retour;
      if (!aFaire) return;
      if (restaurationEnAttente()) return; // seule la confirmation de cette lecture peut relancer
      if (window._etatCompteCharge !== true && _essaisHydratation < ESSAIS_HYDRATATION) {
        _essaisHydratation++;
        planifierMigration(600);
        return;
      }
      apresAuthentification();
      try { if (typeof renderFeed === "function" && ecranActif() === "feed") renderFeed(); } catch (e) {}
      // Les passions attachées au compte doivent se voir sur les DEUX rails.
      try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
      try { if (typeof renderProfilesScreen === "function") renderProfilesScreen(); } catch (e) {}
    } catch (e) {
      // Corps entier sous `try` qui REPLANIFIE au lieu de conclure : une
      // exception venue d'un `setTimeout` n'est rattrapée par personne.
      journal("reprise", e);
      if (_essaisHydratation < ESSAIS_HYDRATATION) {
        _essaisHydratation++;
        planifierMigration(600);
      }
    }
  }

  // ⚠️ SANS CE POINT D'ENTRÉE, LE LOT RESTE MUET POUR UN COMPTE. `planifierTour`
  // n'a que deux appelants : `planifierAccueil` (gardé par `estVisiteur()`) et
  // `surNavigation("feed")`. Or `entreeDirecte()` — qui appelle le premier —
  // rend `false` dès qu'un compte existe : au DÉMARRAGE, rien ne planifiait
  // donc les repères pour un compte neuf, et relâcher les gardes n'aurait
  // suffi qu'au retour sur le Fil depuis un autre écran. Tester les fonctions
  // n'aurait rien vu ; c'est le CÂBLAGE qui manquait.
  //
  // ⚠️ L'ATTENTE EST BORNÉE ET NE CONCLUT PAS : hors ligne, le verdict
  // d'hydratation n'arrive jamais, et on préfère ne rien montrer plutôt que
  // servir la présentation à un habitué (`reperesAutorises` s'en charge).
  var ESSAIS_REPERES = 40;      // 40 × 600 ms ≈ 24 s — même budget que l'accueil
  var _essaisReperes = 0;

  function reessayerReperes() {
    if (_essaisReperes >= ESSAIS_REPERES) return;
    _essaisReperes++;
    setTimeout(planifierReperesCompte, 600);
  }

  function planifierReperesCompte() {
    try {
      if (!actif() || !appPrete()) { reessayerReperes(); return; }
      if (!compteExistant()) return;       // le visiteur a déjà son chemin
      var t = prefs().tour || {};
      if (t.abandonne || t.termine) return;
      // Le compte n'a pas encore parlé : on attend son verdict, sans conclure.
      if (window._etatCompteCharge !== true) { reessayerReperes(); return; }
      if (!comptePasEncoreGarni()) return;  // compte déjà garni : rien à présenter
      if (etapeVue("decouvrir") || bulleVisible()) return;  // posé, ou déjà à l'écran
      // ⚠️ ET C'EST ICI QUE LA PREMIÈRE RÉDACTION ÉCHOUAIT, EN SILENCE. Elle
      // appelait `planifierTour()` UNE FOIS. Or `planifierTour` temporise 700 ms
      // puis abandonne sans reprise si l'écran n'est pas prêt — et à ~2,1 s le
      // Fil n'a pas fini de peindre : `#feedPassionsBlock` n'existe pas encore,
      // `montrerEtape` refuse l'ancrage sur `offsetParent`, et RIEN ne se
      // reproduit. Chez un visiteur le défaut n'existe pas : `planifierAccueil`
      // réessaie 40 fois et rappelle `planifierTour` à chaque tour. Un compte
      // n'avait pas cette boucle — mesuré, la fonction rendait `true` en appel
      // direct à 5 s pendant que le câblage, lui, ne posait jamais rien.
      if (ecranActif() !== "feed" || ecranOccupe()) { reessayerReperes(); return; }
      if (!montrerEtape("decouvrir")) { reessayerReperes(); return; }
      // Posée. Les deux autres marches ont leurs propres déclencheurs
      // (`surNavigation` : « Rencontrer » à l'ouverture de l'IRL, « Créer » au
      // retour sur le Fil) — exactement comme pour un visiteur.
    } catch (e) {
      // Corps entier sous `try` qui REPLANIFIE au lieu de conclure : une
      // exception venue d'un `setTimeout` n'est rattrapée par personne, et
      // conclure ici tuerait la chaîne en silence.
      journal("repères compte", e);
      reessayerReperes();
    }
  }

  function reprise() {
    _essaisAccueil = 0;
    _essaisHydratation = 0;
    _essaisReperes = 0;
    // Après la migration : l'ordre n'a pas d'importance (les deux attendent le
    // même verdict), mais le délai laisse `boot()` peindre le Fil.
    setTimeout(planifierReperesCompte, 1400);
    // Compte retrouvé (session, ou onboarding terminé) + préférences d'invité en
    // attente ⇒ migration. Indépendante du drapeau, et sans effet si rien à faire.
    planifierMigration(1200);
  }

  window.addEventListener("passio:app-ready", reprise);
  if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(reprise, 0);
  else window.addEventListener("DOMContentLoaded", function () { setTimeout(reprise, 0); });
})();
