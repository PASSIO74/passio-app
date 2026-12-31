// ══════════════════════════════════════════════════════════════════════════
// PASSIO — ORDINATEUR : UN SITE EN COLONNES (2026-12-30)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « il faut retravailler la page web de l'app sur PC,
// fais une refonte complète, inspire-toi de LinkedIn », puis : « travaille
// uniquement sur la version PC, on ne touche pas la version mobile ».
//
// À partir de 1024 px de large, l'application devient un site en colonnes :
//   · la navigation monte dans l'en-tête (CSS seul : `#appNavV2` n'est ni
//     déplacé ni recréé), à côté d'un champ de recherche ;
//   · à GAUCHE du fil : ma carte (couverture, photo, nom, abonnés) et mes
//     passions ;
//   · au-dessus du fil : la carte « Partager » ;
//   · à DROITE : les prochaines sorties, des passions et des passionnés à
//     découvrir, les liens du pied de page.
// La disposition vit dans le bloc ORDINATEUR-COLONNES de `styles.css`, ancré
// à la classe racine que ce module pose.
//
// ⚠️ SUR UN APPAREIL AU DOIGT, OU DONT L'ÉCRAN FAIT MOINS DE 1024 px (téléphone,
// tablette), CE MODULE NE FAIT RIEN : ni classe, ni nœud, ni observateur. Ils
// restent ceux d'avant, à l'octet près.
// ⚠️ SOUS 1024 px IL N'AGIT QUE SUR UN ORDINATEUR (2026-12-30, soir : « quand la
// fenêtre est petite il y a encore la formule mobile ») — une souris ET un écran
// d'ordinateur, fenêtre de 500 px au moins. La disposition du site y tient en
// RÉÉCRIVANT les conditions de largeur de la feuille chargée (classe racine
// `passio-pc-etroit`) : voir « La fenêtre étroite », plus bas, AVANT d'écrire une
// requête `@media` de 1024, 1023 ou 599 px où que ce soit dans `styles.css`.
// ⚠️ IL N'ÉCRIT JAMAIS : ni état, ni localStorage, ni base. Chaque carte lit ce
// que l'application sait déjà (`state`, `allEvents()`, le fil peint) et chaque
// geste rouvre une porte existante (`goTo`, `openEventDetails`, `openUserProfile`…).
// ⚠️ TOUT TEXTE D'UN MEMBRE passe par `textContent`, jamais par `innerHTML` ;
// seules des icônes constantes sont écrites en balisage.
//
// Coupures, prioritaires sur tout (le drapeau ne sait qu'ENLEVER — on retrouve
// alors la disposition du 2026-11-14 : en-tête, menu latéral, colonne de lecture) :
//   window.PASSIO_PC_COLONNES === false
//   localStorage.passio_pc_colonnes === "0"
// Et pour la seule fenêtre étroite (la formule téléphone revient sous 1024 px) :
//   window.PASSIO_PC_ETROIT === false
//   localStorage.passio_pc_etroit === "0"
// Fiche : docs/lots-ui/45-ORDINATEUR-COLONNES-2026-12-30.md
// Verrou : tests/e2e/ordinateur-colonnes.spec.js
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var CLASSE = "passio-pc-colonnes";
  var CLE = "passio_pc_colonnes";
  var REQUETE = "(min-width: 1024px)";
  // ── La fenêtre ÉTROITE d'un ordinateur (2026-12-30, soir) ──────────────────
  // Demande de Benjamin, capture à l'appui (l'application installée, dans une
  // fenêtre de 980 px) : « ça marche en grand écran mais quand la fenêtre est
  // petite il y a encore la formule mobile, fais en sorte que ça fonctionne même
  // en petit écran ». Sur un ORDINATEUR, la disposition du site tient donc aussi
  // sous 1024 px ; un téléphone et une tablette gardent la leur.
  // Un ordinateur, ici : une SOURIS (`hover` et pointeur fin, pointeur PRINCIPAL)
  // ET un ÉCRAN d'ordinateur (l'écran, pas la fenêtre). Les deux : un téléphone à
  // stylet se dit parfois « pointeur fin », et aucun téléphone n'a 1024 px
  // d'écran ; un grand écran au doigt garde la formule tablette. ⚠️ Une GRANDE
  // tablette (écran de 1024 px ou plus) pilotée à la souris, si son navigateur
  // déclare la souris comme pointeur principal, est donc un ordinateur ici — c'est
  // voulu (une souris, un grand écran), et ce n'est mesuré sur aucun appareil réel.
  // Sous 500 px de fenêtre, la formule téléphone reste la bonne, même sur
  // ordinateur (un navigateur d'ordinateur ne descend d'ailleurs pas en dessous).
  var CLASSE_ETROIT = "passio-pc-etroit";
  var CLE_ETROIT = "passio_pc_etroit";
  var REQUETE_SOURIS = "(hover: hover) and (pointer: fine)";
  var REQUETE_PLANCHER = "(min-width: 500px)";
  var ECRAN_ORDINATEUR = 1024;
  var SORTIES_MAX = 3;      // prochaines sorties montrées
  var PASSIONS_MAX = 8;     // mes passions, dans la colonne de gauche
  var DECOUVRIR_MAX = 5;    // passions à découvrir
  var GENS_MAX = 3;         // passionnés à découvrir
  var ESSAIS_MAX = 40;      // reprises tant que l'application n'est pas prête (40 × 500 ms)

  var noeuds = {};          // gauche, composer, droite, recherche, et les cartes
  var observateurs = [];
  var minuteur = null;
  var reprise = null;
  var essais = 0;
  var abonnesLus = false;
  var filtreSignale = false; // le filtre des sorties a déjà journalisé son échec
  var ecouteRecherche = false;

  // ── Gardes ────────────────────────────────────────────────────────────────
  function actif() {
    try { if (window.PASSIO_PC_COLONNES === false) return false; } catch (e) {}
    try { if (localStorage.getItem(CLE) === "0") return false; } catch (e) {}
    return true;
  }
  // La requête de largeur est créée UNE fois : `rafraichir` est appelé à chaque
  // enregistrement de l'état (`saveState`, app-02), téléphone compris — il doit
  // y sortir pour le prix d'une lecture de propriété.
  var largeur = null;
  function large() {
    try {
      if (!largeur && window.matchMedia) largeur = window.matchMedia(REQUETE);
      return !!(largeur && largeur.matches);
    } catch (e) { return false; }
  }
  // La navigation de l'en-tête EST la barre V2 (`#appNavV2`) : sans elle, pas de
  // disposition en colonnes — on laisse la disposition d'avant, qui sait placer
  // la barre historique.
  function barreV2() {
    try { return !(window.PassioUIV2 && typeof PassioUIV2.isEnabled === "function" && !PassioUIV2.isEnabled()); } catch (e) { return true; }
  }
  // Coupure propre à la fenêtre étroite (elle ne sait qu'ENLEVER : on retrouve la
  // formule téléphone sous 1024 px, et les colonnes au-delà) :
  //   window.PASSIO_PC_ETROIT === false · localStorage.passio_pc_etroit === "0"
  function etroitPermis() {
    try { if (window.PASSIO_PC_ETROIT === false) return false; } catch (e) {}
    try { if (localStorage.getItem(CLE_ETROIT) === "0") return false; } catch (e) {}
    return true;
  }
  var souris = null, plancher = null;
  function ordinateur() {
    try {
      if (!window.matchMedia) return false;
      if (!souris) souris = window.matchMedia(REQUETE_SOURIS);
      if (!plancher) plancher = window.matchMedia(REQUETE_PLANCHER);
      return souris.matches && plancher.matches && !!window.screen && window.screen.width >= ECRAN_ORDINATEUR;
    } catch (e) { return false; }
  }
  // Sous 1024 px, mais sur un ordinateur : la disposition du site tient quand même.
  // `ordinateur()` d'abord : sur un téléphone il rend faux à la première lecture,
  // sans toucher au stockage (`rafraichir` passe par ici à chaque enregistrement).
  function etroit() { return !large() && ordinateur() && etroitPermis(); }
  function enService() { return (large() || etroit()) && actif() && barreV2(); }
  function fail(etape, e) {
    try { if (typeof diagLog === "function") diagLog("pc_colonnes " + etape + " : " + (e && e.message)); } catch (x) {}
  }
  // `state` est un `let` de portée script (app-01) : jamais `window.state`, et
  // il vaut `null` — pas `undefined` — tant que `boot()` n'a pas lu l'état.
  function etat() {
    try { return (typeof state !== "undefined" && state && state.user) ? state : null; } catch (e) { return null; }
  }
  function appel(nom) {
    var args = Array.prototype.slice.call(arguments, 1);
    try {
      if (typeof window[nom] !== "function") { dire("Cette action n'est pas disponible ici."); return false; }
      window[nom].apply(window, args);
      return true;
    } catch (e) {
      fail("geste " + nom, e);
      dire("Action indisponible pour le moment.");
      return false;
    }
  }
  function dire(msg) { try { if (typeof toast === "function") toast(msg); } catch (e) {} }
  function suivre(cible) {
    // Une clé de liste fermée, jamais un contenu (filtre PII de telemetry.js).
    try { if (window.tel && typeof tel.action === "function") tel.action("pc_colonne", { cible: cible }); } catch (e) {}
  }
  function estVisiteur() {
    try { return !!(window.PassioFirstRun && typeof PassioFirstRun.estVisiteur === "function" && PassioFirstRun.estVisiteur()); } catch (e) { return false; }
  }
  function mesIdentifiants() {
    var ids = ["me"];
    try { if (typeof MY_UID !== "undefined" && MY_UID) ids.push(String(MY_UID)); } catch (e) {}
    return ids;
  }

  // ── Petits outils de construction ─────────────────────────────────────────
  function el(balise, classe, texte) {
    var n = document.createElement(balise);
    if (classe) n.className = classe;
    if (texte != null) n.textContent = String(texte);
    return n;
  }
  function bouton(classe, texte, geste) {
    var b = el("button", classe, texte);
    b.type = "button";
    if (geste) b.addEventListener("click", geste);
    return b;
  }
  // Contenu d'un membre : jamais traduit par js/i18n.js, même s'il coïncide avec un libellé.
  function contenu(n) { n.setAttribute("data-no-i18n", ""); return n; }
  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICONES = {
    photo: SVG + '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10.5" r="1.8"/><path d="M4.5 17l4.6-4.2 3.4 3 3-2.6 4 3.6"/></svg>',
    sortie: SVG + '<rect x="4" y="5.5" width="16" height="14" rx="3"/><path d="M8 3.5v4"/><path d="M16 3.5v4"/><path d="M4 10.5h16"/></svg>',
    plus: SVG + '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/></svg>',
    chevron: SVG + '<path d="M9 6l6 6-6 6"/></svg>',
    bulle: SVG + '<path d="M21 15a2 2 0 0 1 -2 2h-9l-4 3v-14a2 2 0 0 1 2 -2h11a2 2 0 0 1 2 2z"/></svg>',
  };
  function icone(nom) {
    var s = el("span", "pc-ico");
    s.innerHTML = ICONES[nom] || "";   // balisage CONSTANT, aucune donnée
    return s;
  }
  function carte(classe, titre) {
    var c = el("section", "pc-carte " + classe);
    if (titre) c.appendChild(el("h2", "pc-titre", titre));
    return c;
  }
  // Une signature d'état par carte : on ne réécrit qu'au changement (les
  // observateurs voient aussi nos propres écritures).
  function inchangee(n, sig) {
    if (n._pcSig === sig) return true;
    n._pcSig = sig;
    return false;
  }

  // ── Photo de profil : la photo si elle existe, les initiales sinon ────────
  function initiales(nom) {
    try { if (typeof _profileInitials === "function") return _profileInitials(nom) || ""; } catch (e) {}
    var mots = String(nom || "").trim().split(/\s+/).filter(Boolean);
    return mots.slice(0, 2).map(function (m) { return m.charAt(0); }).join("").toUpperCase();
  }
  function vignette(url, largeur) {
    try { if (typeof passioThumb === "function") return passioThumb(url, largeur) || url; } catch (e) {}
    return url;
  }
  // Une adresse d'image n'entre dans le style que passée par `safeUrlAttr`, qui
  // en VALIDE le schéma (http(s), data:image, blob) — et l'échappe pour un
  // ATTRIBUT HTML. Or la valeur est posée ici par le CSSOM : aucun analyseur HTML
  // ne redécodera `&amp;`, et une adresse à plusieurs paramètres ne chargerait
  // pas. On défait donc CET échappement-là (`&amp;` en dernier, pour ne rien
  // décoder deux fois), puis on ENCODE ce qui refermerait `url("…")` : le
  // guillemet, la barre oblique inverse et le saut de page (qui termine aussi une
  // chaîne CSS). Encoder, pas retirer : une image `data:` écrite avec des
  // guillemets reste la même image. Les retours à la ligne, eux, sont retirés —
  // c'est ce que fait déjà l'analyseur d'adresses.
  var ENCODAGE_CSS = { '"': "%22", "\\": "%5C", "\f": "%0C" };
  function adresseCss(sure) {
    return String(sure)
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
      .replace(/[\n\r]/g, "")
      .replace(/["\\\f]/g, function (c) { return ENCODAGE_CSS[c]; });
  }
  // Rend vrai seulement si le style a GARDÉ l'image : une valeur que le CSSOM
  // refuse laisserait une bulle vide, sans photo ni initiales.
  function fondImage(n, url, largeur) {
    var sure = "#";
    try { if (url && typeof safeUrlAttr === "function") sure = safeUrlAttr(vignette(url, largeur)); } catch (e) { sure = "#"; }
    n.style.backgroundImage = "";
    if (!url || sure === "#") return false;
    n.style.backgroundImage = 'url("' + adresseCss(sure) + '")';
    return !!n.style.backgroundImage;
  }
  function peindreMaPhoto(n, g, nom) {
    n.textContent = "";
    if (!fondImage(n, g && g.avatarPhoto, 352)) contenu(n).textContent = initiales(nom) || "✨";
  }

  // ══════════════════════════════════════════════════════════════════════════
  // COLONNE DE GAUCHE
  // ══════════════════════════════════════════════════════════════════════════
  function peindreIdentite() {
    var c = noeuds.identite, st = etat();
    if (!c || !st) return;
    var g = st.user.general || {};
    var visiteur = estVisiteur();
    var nom = String(g.username || st.user.name || "").trim();
    var bio = String(g.bio || "").split(/\r?\n/)[0].trim();
    var ident = "";
    try { var h = document.getElementById("mainProfileHandle"); if (h && !h.hidden) ident = String(h.textContent || "").trim(); } catch (e) {}
    var abonnes = (typeof window._followersCount === "number") ? window._followersCount : null;
    var abonnements = (st.user.following || []).length;
    var publications = 0;
    try {
      publications = (st.userPosts || []).filter(function (p) {
        return !(typeof estSouvenirSortie === "function" && estSouvenirSortie(p));
      }).length;
    } catch (e) { publications = (st.userPosts || []).length; }
    if (inchangee(c, JSON.stringify([visiteur, nom, bio, ident, g.avatarPhoto || "", g.coverPhoto || "", abonnes, abonnements, publications]))) return;

    c.textContent = "";
    c.classList.toggle("pc-identite-visiteur", visiteur);
    if (visiteur) {
      // Sans compte : la carte dit ce que le compte ouvre, et y mène.
      c.appendChild(el("div", "pc-identite-couv"));
      var corpsV = el("div", "pc-identite-corps");
      corpsV.appendChild(el("div", "pc-identite-nom", "Rejoins la communauté"));
      corpsV.appendChild(el("p", "pc-identite-bio", "Crée ton compte pour publier, suivre des passionnés et rejoindre des sorties."));
      corpsV.appendChild(bouton("btn primary block pc-bouton", "Créer mon compte", function () { suivre("inscription"); appel("openAuthScreen", "signup", "pc_colonne"); }));
      corpsV.appendChild(bouton("pc-lien", "J'ai déjà un compte", function () { suivre("connexion"); appel("openAuthScreen", "login", "deja_compte"); }));
      c.appendChild(corpsV);
      return;
    }

    var couv = el("div", "pc-identite-couv");
    fondImage(couv, g.coverPhoto, 880);
    c.appendChild(couv);

    var photo = bouton("pc-identite-photo", null, function () { suivre("profil"); appel("goTo", "profiles"); });
    photo.setAttribute("aria-label", "Voir mon profil");
    peindreMaPhoto(photo, g, nom);
    c.appendChild(photo);

    var corps = el("div", "pc-identite-corps");
    var lienNom = bouton("pc-identite-nom", nom || "Mon profil", function () { suivre("profil"); appel("goTo", "profiles"); });
    corps.appendChild(contenu(lienNom));
    if (ident) corps.appendChild(contenu(el("div", "pc-identite-ident", ident)));
    if (bio) corps.appendChild(contenu(el("p", "pc-identite-bio", bio)));
    c.appendChild(corps);

    var chiffres = el("div", "pc-chiffres");
    function chiffre(mot, n, geste, cible) {
      var b = bouton("pc-chiffre", null, function () { suivre(cible); geste(); });
      b.appendChild(el("span", "pc-chiffre-mot", mot));
      b.appendChild(el("span", "pc-chiffre-n", n == null ? "–" : String(n)));
      chiffres.appendChild(b);
    }
    chiffre("Abonnés", abonnes, function () { appel("openFollowersList"); }, "abonnes");
    chiffre("Abonnements", abonnements, function () { appel("openFollowingList"); }, "abonnements");
    chiffre("Publications", publications, function () { if (appel("goTo", "profiles")) appel("openMyPostsTab"); }, "publications");
    c.appendChild(chiffres);
  }

  function mesPassions() {
    var st = etat();
    if (!st) return [];
    var liste = [];
    try {
      liste = (typeof passionsUnifieesActives === "function" && passionsUnifieesActives() && typeof passionsVivantes === "function")
        ? passionsVivantes() : (st.user.profiles || []);
    } catch (e) { fail("mes passions", e); liste = st.user.profiles || []; }
    var vues = Object.create(null);
    return (liste || []).filter(function (p) {
      if (!p || !p.passion || p.archived || vues[p.passion]) return false;
      vues[p.passion] = 1;
      return true;
    });
  }
  function fichePassion(id, profil) {
    var meta = null;
    try { meta = (typeof passionById === "function") ? passionById(id) : null; } catch (e) { meta = null; }
    var photo = null;
    try { if (typeof photoBullePassion === "function") photo = photoBullePassion(id, profil || null, meta); } catch (e) { photo = null; }
    return {
      id: String(id),
      libelle: String((meta && meta.label) || "Passion"),
      emoji: String((meta && meta.emoji) || (profil && profil.emoji) || "✨"),
      photo: photo || null,
    };
  }
  // La bulle d'une passion : l'emoji dessous, la photo partagée en calque
  // par-dessus — `photoPassionCalque` (app-02) retire l'image qui ne charge pas.
  function bullePassion(f) {
    var b = el("span", "pc-bulle");
    contenu(b).textContent = f.emoji;
    try {
      if (f.photo && typeof photoPassionCalque === "function") {
        var calque = photoPassionCalque(f.photo);   // balisage produit par l'application, adresse passée par safeUrlAttr
        if (calque) b.insertAdjacentHTML("beforeend", calque);
      }
    } catch (e) {}
    return b;
  }
  function lignePassion(f, sous, cible) {
    var b = bouton("pc-ligne", null, function () { suivre(cible); appel("openPassionExplorer", f.id); });
    b.setAttribute("data-pc-passion", f.id);
    b.appendChild(bullePassion(f));
    var corps = el("span", "pc-ligne-corps");
    corps.appendChild(contenu(el("span", "pc-ligne-titre", f.libelle)));
    if (sous) corps.appendChild(el("span", "pc-ligne-sous", sous));
    b.appendChild(corps);
    b.appendChild(icone("chevron"));
    return b;
  }

  function peindrePassions() {
    var c = noeuds.passions, st = etat();
    if (!c || !st) return;
    var visiteur = estVisiteur();
    var fiches = visiteur ? [] : mesPassions().map(function (p) { return fichePassion(p.passion, p); });
    if (inchangee(c, JSON.stringify([visiteur, fiches]))) return;
    c.textContent = "";
    c.hidden = visiteur;
    if (visiteur) return;
    c.appendChild(el("h2", "pc-titre", "Mes passions"));
    if (!fiches.length) {
      c.appendChild(el("p", "pc-vide", "Ajoute une passion pour composer ton fil."));
    } else {
      var liste = el("div", "pc-liste");
      fiches.slice(0, PASSIONS_MAX).forEach(function (f) { liste.appendChild(lignePassion(f, "", "ma_passion")); });
      c.appendChild(liste);
    }
    c.appendChild(bouton("pc-pied-carte", "Gérer mes passions", function () { suivre("gerer_passions"); appel("ouvrirGestionPassions"); }));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // AU-DESSUS DU FIL : « PARTAGER »
  // ══════════════════════════════════════════════════════════════════════════
  function peindreComposer() {
    var c = noeuds.composer, st = etat();
    if (!c || !st) return;
    var g = st.user.general || {};
    var nom = String(g.username || st.user.name || "").trim();
    var visiteur = estVisiteur();
    if (inchangee(c, JSON.stringify([visiteur, nom, g.avatarPhoto || ""]))) return;
    c.textContent = "";
    // Sans compte, on ne publie pas : la carte se retire (la colonne de gauche
    // et la carte de bienvenue du fil mènent à l'inscription).
    c.hidden = visiteur;
    if (visiteur) return;
    var haut = el("div", "pc-composer-haut");
    var photo = el("span", "pc-composer-photo");
    photo.setAttribute("aria-hidden", "true");
    peindreMaPhoto(photo, g, nom);
    haut.appendChild(photo);
    haut.appendChild(bouton("pc-composer-champ", "Partage quelque chose avec ta communauté…", function () {
      suivre("composer");
      if (!appel("ouvrirStudioPublication")) appel("goTo", "studio");
    }));
    c.appendChild(haut);
    var gestes = el("div", "pc-composer-gestes");
    function geste(nomIcone, mot, action, cible) {
      var b = bouton("pc-composer-geste", null, function () { suivre(cible); action(); });
      b.appendChild(icone(nomIcone));
      b.appendChild(el("span", null, mot));
      gestes.appendChild(b);
    }
    geste("photo", "Photo ou vidéo", function () { if (!appel("ouvrirStudioPublication")) appel("goTo", "studio"); }, "composer_media");
    geste("sortie", "Proposer une sortie", function () { appel("openCreateEvent"); }, "composer_sortie");
    geste("plus", "Autres formats", function () {
      try { if (window.PassioUIV2 && typeof PassioUIV2.openCreateSheet === "function") { PassioUIV2.openCreateSheet(); return; } } catch (e) { fail("feuille creer", e); }
      appel("goTo", "studio");
    }, "composer_formats");
    c.appendChild(gestes);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // COLONNE DE DROITE
  // ══════════════════════════════════════════════════════════════════════════
  function estExemple(ev) {
    try { return !!(window.PassioFirstRun && typeof PassioFirstRun.evenementDemo === "function" && PassioFirstRun.evenementDemo(ev)); } catch (e) { return false; }
  }
  // Les prochaines sorties : à venir, ni annulées ni terminées, jamais une sortie
  // privée où je ne suis pas, jamais celle d'un compte que j'ai bloqué. Les
  // vraies d'abord ; des exemples seulement s'il n'y en a aucune — et la carte le dit.
  function prochainesSorties() {
    var st = etat();
    if (!st || typeof allEvents !== "function") return { liste: [], exemples: false };
    var tout = [];
    try { tout = allEvents() || []; } catch (e) { fail("sorties", e); return { liste: [], exemples: false }; }
    var bloques = st.user.blocked || [];
    var visibles = tout.filter(function (e) {
      if (!e || e.id == null) return false;
      try {
        if (typeof _eventIsCancelled === "function" && _eventIsCancelled(e)) return false;
        if (typeof _eventIsOver === "function" && _eventIsOver(e)) return false;
        if (e.organizerId && bloques.indexOf(e.organizerId) > -1) return false;
        if (typeof activiteEstPrivee === "function" && activiteEstPrivee(e)) {
          var mienne = (typeof _isMyEvent === "function" && _isMyEvent(e)) || (typeof myRsvp === "function" && !!myRsvp(e.id));
          if (!mienne) return false;
        }
      } catch (x) {
        // Une sortie qu'on ne sait pas juger ne s'affiche pas — mais on le dit,
        // une fois : cinq aides de l'application sont appelées ici, et un défaut
        // d'ordre de chargement viderait la carte sans laisser de trace.
        if (!filtreSignale) { filtreSignale = true; fail("filtre des sorties", x); }
        return false;
      }
      return true;
    });
    var reelles = visibles.filter(function (e) { return !estExemple(e); });
    return { liste: (reelles.length ? reelles : visibles).slice(0, SORTIES_MAX), exemples: !reelles.length && visibles.length > 0 };
  }
  function dateSortie(ts) {
    try { if (typeof fmtEventDate === "function") return fmtEventDate(ts); } catch (e) {}
    var d = new Date(ts);
    return { day: d.getDate(), month: d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""), time: "" };
  }
  function peindreSorties() {
    var c = noeuds.sorties, st = etat();
    if (!c || !st) return;
    var r = prochainesSorties();
    var lignes = r.liste.map(function (e) {
      var d = dateSortie(e.date);
      return { id: String(e.id), titre: String(e.title || "Activité"), jour: String(d.day), mois: String(d.month), heure: String(d.time || ""), ville: String(e.city || "") };
    });
    if (inchangee(c, JSON.stringify([r.exemples, lignes]))) return;
    c.textContent = "";
    c.appendChild(el("h2", "pc-titre", "Prochaines sorties"));
    if (r.exemples) c.appendChild(el("p", "pc-note", "Des exemples, en attendant les premières sorties."));
    if (!lignes.length) {
      c.appendChild(el("p", "pc-vide", "Aucune sortie prévue pour l'instant."));
      c.appendChild(bouton("btn primary block pc-bouton", "Proposer une sortie", function () { suivre("proposer_sortie"); appel("openCreateEvent"); }));
      return;
    }
    var liste = el("div", "pc-liste");
    lignes.forEach(function (l) {
      var b = bouton("pc-ligne pc-sortie", null, function () { suivre("sortie"); appel("openEventDetails", l.id); });
      b.setAttribute("data-pc-sortie", l.id);
      var date = el("span", "pc-date");
      date.appendChild(el("span", "pc-date-jour", l.jour));
      date.appendChild(el("span", "pc-date-mois", l.mois));
      b.appendChild(date);
      var corps = el("span", "pc-ligne-corps");
      corps.appendChild(contenu(el("span", "pc-ligne-titre", l.titre)));
      var ou = el("span", "pc-ligne-sous");
      if (l.ville) ou.appendChild(contenu(el("span", null, l.ville)));
      if (l.ville && l.heure) ou.appendChild(document.createTextNode(" · "));
      if (l.heure) ou.appendChild(el("span", null, l.heure));
      corps.appendChild(ou);
      b.appendChild(corps);
      liste.appendChild(b);
    });
    c.appendChild(liste);
    c.appendChild(bouton("pc-pied-carte", "Voir toutes les sorties", function () { suivre("toutes_sorties"); appel("goTo", "irl"); }));
  }

  // Des passions à découvrir : celles où l'on publie vraiment, que je n'ai pas ;
  // le socle ne fait que compléter un réseau encore jeune (même règle que
  // l'écran Explorer — jamais un compteur inventé).
  function passionsADecouvrir() {
    var miennes = Object.create(null);
    mesPassions().forEach(function (p) { miennes[p.passion] = 1; });
    var out = [], vues = Object.create(null);
    var actives = [];
    try { if (typeof passionsAvecPublications === "function") actives = passionsAvecPublications() || []; } catch (e) { fail("passions actives", e); }
    actives.forEach(function (p) {
      if (!p || !p.id || miennes[p.id] || vues[p.id] || out.length >= DECOUVRIR_MAX) return;
      vues[p.id] = 1;
      out.push({ id: String(p.id), n: Number(p.count) || 0 });
    });
    try {
      if (out.length < DECOUVRIR_MAX && typeof PASSIONS !== "undefined" && Array.isArray(PASSIONS)) {
        PASSIONS.forEach(function (p) {
          if (!p || !p.id || miennes[p.id] || vues[p.id] || out.length >= DECOUVRIR_MAX) return;
          vues[p.id] = 1;
          out.push({ id: String(p.id), n: 0 });
        });
      }
    } catch (e) {}
    return out;
  }
  function peindreDecouvrir() {
    var c = noeuds.decouvrir, st = etat();
    if (!c || !st) return;
    var fiches = passionsADecouvrir().map(function (p) {
      var f = fichePassion(p.id, null);
      f.n = p.n;
      return f;
    });
    if (inchangee(c, JSON.stringify(fiches))) return;
    c.textContent = "";
    c.hidden = !fiches.length;
    if (!fiches.length) return;
    c.appendChild(el("h2", "pc-titre", "Passions à découvrir"));
    var liste = el("div", "pc-liste");
    fiches.forEach(function (f) {
      var sous = f.n > 0 ? (f.n + (f.n > 1 ? " publications" : " publication")) : "";
      liste.appendChild(lignePassion(f, sous, "passion"));
    });
    c.appendChild(liste);
    c.appendChild(bouton("pc-pied-carte", "Explorer toutes les passions", function () { suivre("explorer"); appel("goTo", "explore"); }));
  }

  // Des passionnés à découvrir : les auteurs RÉELLEMENT présents dans le fil
  // peint — jamais moi, jamais un compte suivi, demandé ou bloqué, jamais un
  // personnage d'exemple, jamais une Page (elle n'ouvre pas un profil).
  function gensADecouvrir() {
    var st = etat();
    if (!st || typeof findPostAnywhere !== "function") return [];
    var suivis = st.user.following || [], attente = st.user.followingPending || [], bloques = st.user.blocked || [];
    var moi = mesIdentifiants();
    var vus = Object.create(null), out = [];
    var cartes = document.querySelectorAll("#feedList .post[data-postid]");
    for (var i = 0; i < cartes.length && out.length < GENS_MAX; i++) {
      var noeud = cartes[i];
      if (noeud.hasAttribute("data-page") || noeud.querySelector("[data-page]")) continue;
      var p = null;
      try { p = findPostAnywhere(noeud.getAttribute("data-postid")); } catch (e) { p = null; }
      if (!p || !p.authorId || p._source === "seed" || p._source === "me") continue;
      var id = String(p.authorId);
      if (vus[id]) continue;
      vus[id] = 1;
      if (moi.indexOf(id) > -1 || suivis.indexOf(id) > -1 || attente.indexOf(id) > -1 || bloques.indexOf(id) > -1) continue;
      try { if (typeof estPersonneExemple === "function" && estPersonneExemple(id)) continue; } catch (e) { continue; }
      var u = null;
      try { u = (typeof userById === "function") ? userById(id) : null; } catch (e) { u = null; }
      var f = fichePassion(p.passion, null);
      out.push({
        id: id,
        nom: String(p.authorName || (u && u.name) || "Profil"),
        emoji: String(p.authorEmoji || (u && (u.profileEmoji || u.emoji)) || "✨"),
        couleur: String(p.authorColor || (u && (u.avatar || u.color)) || ""),
        // Comme la carte du fil (app-02) : le cache vivant, sinon la photo que le
        // serveur a rendue AVEC la publication — un auteur absent du cache en a une.
        photo: (u && (u.photoUrl || u.avatarPhoto || u.avatar_url)) || p.authorAvatar || "",
        passion: f.libelle === "Passion" ? "" : f.libelle,
      });
    }
    return out;
  }
  function peindreGens() {
    var c = noeuds.gens, st = etat();
    if (!c || !st) return;
    var gens = gensADecouvrir();
    if (inchangee(c, JSON.stringify(gens))) return;
    c.textContent = "";
    c.hidden = !gens.length;
    if (!gens.length) return;
    c.appendChild(el("h2", "pc-titre", "Passionnés à découvrir"));
    var liste = el("div", "pc-liste");
    gens.forEach(function (g) {
      var b = bouton("pc-ligne pc-personne", null, function () { suivre("personne"); appel("openUserProfile", g.id, "pc-colonne"); });
      b.setAttribute("data-pc-personne", g.id);
      var photo = el("span", "pc-bulle pc-bulle-ronde");
      // Couleur venue d'un autre compte : bornée à une notation hexadécimale.
      photo.style.backgroundColor = /^#[0-9a-f]{3,8}$/i.test(g.couleur) ? g.couleur : "#8b5cf6";
      if (!fondImage(photo, g.photo, 192)) contenu(photo).textContent = g.emoji;
      b.appendChild(photo);
      var corps = el("span", "pc-ligne-corps");
      corps.appendChild(contenu(el("span", "pc-ligne-titre", g.nom)));
      if (g.passion) corps.appendChild(contenu(el("span", "pc-ligne-sous", g.passion)));
      b.appendChild(corps);
      b.appendChild(el("span", "pc-voir", "Voir"));
      liste.appendChild(b);
    });
    c.appendChild(liste);
  }

  function peindrePied() {
    var c = noeuds.pied;
    if (!c || c._pcSig) return;
    c._pcSig = "1";
    var liens = el("nav", "pc-pied-liens");
    liens.setAttribute("aria-label", "Informations");
    [
      ["À propos", "openAbout", "a_propos"],
      ["Aide", "feedbackModal", "aide"],
      ["Confidentialité", "openPrivacyPolicy", "confidentialite"],
      ["Conditions", "openTermsOfService", "conditions"],
      ["Mentions légales", "openLegalNotice", "mentions"],
      ["Inviter des amis", "shareBeta", "inviter"],
    ].forEach(function (l) {
      liens.appendChild(bouton("pc-pied-lien", l[0], function () { suivre(l[2]); appel(l[1]); }));
    });
    c.appendChild(liens);
    var marque = el("div", "pc-pied-marque");
    marque.appendChild(contenu(el("span", "pc-pied-nom", "PASSIO")));
    marque.appendChild(contenu(el("span", null, " © " + new Date().getFullYear())));
    c.appendChild(marque);
  }

  // ── Tout repeindre (chaque carte ne réécrit que si son état a changé) ─────
  // ⚠️ `enPeinture` : `rafraichir` est appelé par `saveState`. Si une aide de
  // l'application lue par un peintre enregistrait l'état (une normalisation
  // paresseuse, un jour), chaque peinture en redemanderait une — sans fin, une
  // écriture de l'état toutes les 60 ms. Un rappel reçu PENDANT la peinture est
  // donc ignoré : ce qu'il annonce, la peinture en cours le lit déjà.
  var enPeinture = false;
  function peindre() {
    minuteur = null;
    if (!enService() || !noeuds.gauche) return;
    if (!etat()) { reprendre(); return; }
    enPeinture = true;
    try {
      [["identite", peindreIdentite], ["passions", peindrePassions], ["composer", peindreComposer],
       ["sorties", peindreSorties], ["decouvrir", peindreDecouvrir], ["gens", peindreGens], ["pied", peindrePied]]
        .forEach(function (p) { try { p[1](); } catch (e) { fail(p[0], e); } });
      try { coller(); } catch (e) { fail("coller", e); }
    } finally { enPeinture = false; }
    lireAbonnes();
  }
  // `setTimeout`, jamais `requestAnimationFrame` : il ne part pas sur une page
  // qui ne compose pas d'images (onglet en arrière-plan).
  function planifier() {
    if (minuteur || enPeinture || !enService()) return;
    minuteur = setTimeout(peindre, 60);
  }
  // L'application n'a pas encore lu son état : on reprend, sans s'acharner.
  function reprendre() {
    if (reprise || essais >= ESSAIS_MAX) return;
    essais++;
    reprise = setTimeout(function () { reprise = null; planifier(); }, 500);
  }
  // Le nombre d'abonnés n'est lu par l'application qu'à l'ouverture du Profil.
  // La carte le demande UNE fois, pour un COMPTE seulement (un visiteur n'a rien
  // à lire), par la fonction existante — elle écrit `#mainStatFollowers`, que
  // l'observateur du profil voit.
  function lireAbonnes() {
    if (abonnesLus || typeof window._followersCount === "number") return;
    var compte = false;
    try { compte = typeof _uidEstUnCompte === "function" && !!_uidEstUnCompte(); } catch (e) { compte = false; }
    if (!compte || estVisiteur() || typeof loadFollowersCount !== "function") return;
    abonnesLus = true;
    try { Promise.resolve(loadFollowersCount()).then(planifier, function () {}); } catch (e) { fail("abonnes", e); }
  }

  // ── Le champ de recherche de l'en-tête ────────────────────────────────────
  // `#topbarExplorer` reste le bouton qu'il était (son écouteur ouvre Explorer) ;
  // sur ordinateur il prend la forme d'un champ, et le clic y pose le curseur.
  function poserRecherche() {
    var porte = document.getElementById("topbarExplorer");
    if (!porte) return;
    if (!noeuds.recherche || !noeuds.recherche.isConnected) {
      noeuds.recherche = el("span", "pc-recherche-mot", "Rechercher une passion, une personne…");
      porte.appendChild(noeuds.recherche);
    }
    if (ecouteRecherche) return;
    ecouteRecherche = true;
    porte.addEventListener("click", function () {
      if (!enService()) return;
      setTimeout(function () {
        try {
          var champ = document.getElementById("explorerSearch");
          if (champ && document.querySelector("#screen-explore.active")) champ.focus();
        } catch (e) {}
      }, 80);
    });
  }

  // ── Construire, déposer ───────────────────────────────────────────────────
  function construire() {
    var main = document.getElementById("appMain");
    if (!main) return false;
    if (!noeuds.gauche || !noeuds.gauche.isConnected) {
      var g = el("aside", "pc-col pc-gauche");
      g.id = "pcGauche";
      g.setAttribute("aria-label", "Mon profil et mes passions");
      var pileG = el("div", "pc-pile");
      noeuds.identite = carte("pc-identite");
      noeuds.passions = carte("pc-passions");
      pileG.appendChild(noeuds.identite);
      pileG.appendChild(noeuds.passions);
      g.appendChild(pileG);
      main.insertBefore(g, main.firstChild);
      noeuds.gauche = g;
    }
    if (!noeuds.composer || !noeuds.composer.isConnected) {
      var c = carte("pc-composer");
      c.id = "pcComposer";
      c.setAttribute("aria-label", "Partager");
      main.insertBefore(c, noeuds.gauche.nextSibling);
      noeuds.composer = c;
    }
    if (!noeuds.droite || !noeuds.droite.isConnected) {
      var d = el("aside", "pc-col pc-droite");
      d.id = "pcDroite";
      d.setAttribute("aria-label", "À découvrir");
      var pileD = el("div", "pc-pile");
      noeuds.sorties = carte("pc-sorties");
      noeuds.decouvrir = carte("pc-decouvrir");
      noeuds.gens = carte("pc-gens");
      noeuds.pied = el("footer", "pc-pied");
      pileD.appendChild(noeuds.sorties);
      pileD.appendChild(noeuds.decouvrir);
      pileD.appendChild(noeuds.gens);
      pileD.appendChild(noeuds.pied);
      d.appendChild(pileD);
      main.appendChild(d);
      noeuds.droite = d;
    }
    if (!noeuds.volet || !noeuds.volet.isConnected) {
      // Messages en deux volets : tant qu'aucune conversation n'est ouverte, le
      // volet de droite le dit (la conversation, elle, se pose par-dessus).
      var v = el("div", "pc-volet-vide");
      v.id = "pcVoletVide";
      v.appendChild(icone("bulle"));
      v.appendChild(el("div", "pc-volet-titre", "Tes messages"));
      v.appendChild(el("p", "pc-volet-texte", "Choisis une conversation dans la liste pour l'afficher ici."));
      main.appendChild(v);
      noeuds.volet = v;
    }
    poserRecherche();
    return true;
  }
  // ── Les colonnes se collent en haut, ou par le bas ────────────────────────
  // Une pile plus haute que l'écran défile avec la page jusqu'à son pied, puis
  // reste en place : `top` devient négatif de ce qui dépasse. Recalculé quand
  // une HAUTEUR change (ResizeObserver) — jamais au défilement.
  function coller() {
    var main = document.getElementById("appMain");
    if (!main) return;
    [noeuds.gauche, noeuds.droite].forEach(function (col) {
      if (!col) return;
      var pile = col.firstElementChild;
      if (!pile) return;
      // Le repère du collage est le haut du CONTENU (sous la marge de 24 px) :
      // 0 colle la pile à sa place ; il reste 24 px de marge en bas.
      var haut = Math.min(0, main.clientHeight - 48 - pile.offsetHeight);
      var valeur = Math.round(haut) + "px";
      if (col._pcColle !== valeur) { col._pcColle = valeur; col.style.setProperty("--pc-colle", valeur); }
    });
  }
  function observer() {
    if (observateurs.length || typeof MutationObserver !== "function") return;
    // Ce que l'application repeint quand une donnée des cartes change. On ne lit
    // pas ces nœuds : ils ne servent que de signal.
    [["feedList", { childList: true }],
     ["eventList", { childList: true }],
     ["profileStrip", { childList: true }],
     ["mainProfileCard", { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "hidden"] }]]
      .forEach(function (o) {
        var cible = document.getElementById(o[0]);
        if (!cible) return;
        var obs = new MutationObserver(planifier);
        obs.observe(cible, o[1]);
        observateurs.push(obs);
      });
    // Tout ce que les cartes lisent ne passe pas par ces quatre nœuds (un
    // abonnement ne repeint que ses boutons, une réponse à une sortie rien du
    // tout hors de « Rencontrer »). Les changements connus appellent
    // `rafraichir` ; pour les autres, les cartes se recalculent quand on CHANGE
    // D'ÉCRAN et quand la page REVIENT AU PREMIER PLAN — une signature par
    // carte, donc rien n'est réécrit si rien n'a changé.
    var ecrans = new MutationObserver(planifier);
    Array.prototype.forEach.call(document.querySelectorAll("#appMain > .screen"), function (ecran) {
      ecrans.observe(ecran, { attributes: true, attributeFilter: ["class"] });
    });
    observateurs.push(ecrans);
    document.addEventListener("visibilitychange", auPremierPlan);
    if (typeof ResizeObserver === "function") {
      var tailles = new ResizeObserver(coller);
      [document.getElementById("appMain"), noeuds.gauche && noeuds.gauche.firstElementChild, noeuds.droite && noeuds.droite.firstElementChild]
        .forEach(function (n) { if (n) tailles.observe(n); });
      observateurs.push(tailles);
    }
  }
  function auPremierPlan() { try { if (!document.hidden) planifier(); } catch (e) {} }

  // ── Fenêtre étroite : « ordinateur » ne se lit plus à la seule largeur ─────
  // Toute la feuille dit « ordinateur » par `@media (min-width: 1024px)`,
  // « téléphone ou tablette » par `@media (max-width: 1023px)` et « téléphone »
  // par `@media (max-width: 599px)` : quatre blocs pour le premier (le tiroir
  // des filtres, ORDINATEUR-PLEINE-PAGE, le pied de la fiche d'activité,
  // ORDINATEUR-COLONNES), deux pour le deuxième (la feuille des filtres
  // recentrée, la barre du bas en pilule), six pour le troisième (les
  // publications d'un bord à l'autre, la barre de défilement masquée). Les
  // recopier sous une classe ferait deux exemplaires de chaque règle, à tenir
  // d'accord à la main.
  // Dans la fenêtre étroite d'un ordinateur, on RÉÉCRIT donc ces conditions-là,
  // dans la feuille chargée : `(min-width: 1024px)` tombe (la règle s'applique),
  // `(max-width: 1023px)` et `(max-width: 599px)` deviennent `not all` (elles ne
  // s'appliquent plus). La cascade est alors EXACTEMENT celle d'au-delà de
  // 1024 px — celle qui est éprouvée — et le bloc ORDINATEUR-COLONNES n'y ajoute
  // que ce qu'une fenêtre plus étroite demande (`:root.passio-pc-etroit`).
  // ⚠️ Ce sont ces trois textes-là, et eux seuls, que la réécriture reconnaît
  // (joints par `and` à d'autres conditions, ils le sont aussi). Une règle
  // écrite pour l'ordinateur s'écrit donc `@media (min-width: 1024px)`, une
  // règle écrite pour le téléphone `(max-width: 1023px)` ou `(max-width: 599px)`
  // — et une règle propre à la fenêtre étroite ne peut PAS s'écrire avec l'une
  // de ces deux dernières (elle s'éteindrait elle-même).
  // ⚠️ Tout est remis à l'identique dès que la fenêtre n'est plus étroite, que
  // le lot est coupé ou que la souris disparaît : le texte d'origine est gardé.
  // ⚠️ UNE FEUILLE PEUT ARRIVER APRÈS COUP. En production, la reprise d'intégrité
  // (scripts/build.js, étape 2) REMPLACE le <link> de `styles.css` quand un cache
  // en gardait une autre version : la feuille qu'on avait réécrite s'en va, celle
  // qui la remplace ne l'est pas — la classe serait posée sur une feuille de
  // téléphone. On ne retient donc jamais « c'est fait » : chaque passage relit les
  // feuilles PRÉSENTES, oublie celles qui sont parties et réécrit les nouvelles ;
  // et tout <link> de feuille qui finit de charger fait refaire le point (plus bas).
  var reecrites = [];            // [règle, texte d'origine, feuille]
  var lues = [];                 // feuilles déjà parcourues, encore présentes
  function sansEspace(t) { return String(t).replace(/\s+/g, "").toLowerCase(); }
  function transposer(texte) {
    var change = false;
    var requetes = String(texte).split(",").map(function (requete) {
      var termes = requete.trim().split(/\s+and\s+/i);
      var nus = termes.map(sansEspace);
      if (nus.indexOf("(max-width:1023px)") > -1 || nus.indexOf("(max-width:599px)") > -1) { change = true; return "not all"; }
      var gardes = termes.filter(function (t, i) { return nus[i] !== "(min-width:1024px)"; });
      if (gardes.length === termes.length) return requete.trim();
      change = true;
      return gardes.length ? gardes.join(" and ") : "all";
    });
    return change ? requetes.join(", ") : null;
  }
  function parcourir(regles, feuille) {
    for (var i = 0; i < regles.length; i++) {
      var r = regles[i];
      if (r.media && typeof r.media.mediaText === "string" && r.cssRules) {
        var d = r.media.mediaText, neuf = transposer(d);
        if (neuf !== null) { reecrites.push([r, d, feuille]); r.media.mediaText = neuf; }
      }
      if (r.cssRules && r.cssRules.length) parcourir(r.cssRules, feuille);
    }
  }
  function reecrire() {
    try {
      var presentes = Array.prototype.slice.call(document.styleSheets);
      // Une feuille partie n'est plus une feuille réécrite : ce qui compte, c'est
      // ce que la page applique maintenant.
      lues = lues.filter(function (f) { return presentes.indexOf(f) > -1; });
      reecrites = reecrites.filter(function (paire) { return presentes.indexOf(paire[2]) > -1; });
      presentes.forEach(function (feuille) {
        if (lues.indexOf(feuille) > -1) return;
        var regles = null;
        try { regles = feuille.cssRules; } catch (e) { regles = null; }   // autre origine, ou pas finie de charger
        if (!regles || !regles.length) return;                             // on y reviendra quand elle sera là
        lues.push(feuille);
        parcourir(regles, feuille);
      });
    } catch (e) { fail("réécriture", e); retablir(); return false; }
    // Sans une seule règle réécrite (feuille illisible, pas encore chargée), la
    // disposition ne tiendrait pas debout : on garde la formule téléphone.
    return reecrites.length > 0;
  }
  function retablir() {
    reecrites.forEach(function (paire) { try { paire[0].media.mediaText = paire[1]; } catch (e) {} });
    reecrites = [];
    lues = [];
  }
  // Pose ou retire tout ce qui fait la fenêtre étroite ; rend vrai si la
  // disposition en colonnes peut s'appliquer à cette fenêtre.
  function regler() {
    var racine = document.documentElement;
    if (enService() && etroit()) {
      if (reecrire()) { racine.classList.add(CLASSE_ETROIT); return true; }
      racine.classList.remove(CLASSE_ETROIT);
      return false;
    }
    racine.classList.remove(CLASSE_ETROIT);
    retablir();
    return enService();
  }

  function deposer() {
    observateurs.forEach(function (o) { try { o.disconnect(); } catch (e) {} });
    observateurs = [];
    try { document.removeEventListener("visibilitychange", auPremierPlan); } catch (e) {}
    if (minuteur) { clearTimeout(minuteur); minuteur = null; }
    if (reprise) { clearTimeout(reprise); reprise = null; }
    ["gauche", "composer", "droite", "volet", "recherche"].forEach(function (k) {
      var n = noeuds[k];
      if (n && n.parentNode) n.parentNode.removeChild(n);
    });
    noeuds = {};
    document.documentElement.classList.remove(CLASSE);
    document.documentElement.classList.remove(CLASSE_ETROIT);
    retablir();
  }

  // ── Activation ────────────────────────────────────────────────────────────
  function appliquer() {
    var racine = document.documentElement;
    if (!regler()) { deposer(); return false; }
    racine.classList.add(CLASSE);
    try {
      if (!construire()) return false;
      observer();
      planifier();
    } catch (e) { fail("construction", e); deposer(); return false; }
    return true;
  }

  // La classe est posée DÈS le chargement du script (avant la première image de
  // l'application) ; les colonnes se construisent dès que `#appMain` existe.
  try { if (regler()) document.documentElement.classList.add(CLASSE); } catch (e) {}
  function demarrer() { essais = 0; try { appliquer(); } catch (e) { fail("demarrage", e); } }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer, { once: true });
  else demarrer();
  // En production le bloc app n'est injecté qu'après coup : on repart de zéro.
  window.addEventListener("passio:app-ready", demarrer);
  window.addEventListener("passio:coupures", demarrer);
  // La largeur franchit 1024 px, une souris arrive ou s'en va : on refait le
  // point. L'écouteur tourne AVANT le calcul des styles de l'image suivante : la
  // fenêtre qu'on rétrécit ne montre jamais la formule téléphone entre deux.
  // (Le plancher de 500 px et l'écran se relisent au redimensionnement, plus bas.)
  [REQUETE, REQUETE_SOURIS].forEach(function (requete) {
    try {
      var mql = window.matchMedia(requete);
      if (mql.addEventListener) mql.addEventListener("change", demarrer);
      else if (mql.addListener) mql.addListener(demarrer);
    } catch (e) {}
  });

  // LE PLANCHER ET L'ÉCRAN SE RELISENT AU REDIMENSIONNEMENT. L'écran n'a pas
  // d'événement à lui : une fenêtre qui passe d'un grand moniteur à un écran de
  // moins de 1024 px, un zoom qui change `screen.width` — aucune requête ne bouge,
  // et la classe resterait posée sur une feuille réécrite alors que `enService()`
  // dit non (les cartes ne se repeindraient plus). On compare donc ce qui est POSÉ
  // à ce qui devrait l'être — deux lectures de requête dans le cas courant,
  // téléphone compris. `resize` part, comme `change`, avant le calcul des styles.
  window.addEventListener("resize", function () {
    try {
      var pose = document.documentElement.classList.contains(CLASSE_ETROIT);
      if (pose === (!large() && ordinateur())) return;
      if (pose !== (enService() && etroit())) demarrer();
    } catch (e) {}
  });

  // Une feuille de style qui finit de charger (`load` ne remonte pas : on l'écoute
  // en capture). Sur un téléphone et au-delà de 1024 px, `etroit()` rend faux à la
  // première lecture : rien d'autre ne se passe.
  document.addEventListener("load", function (e) {
    var l = e && e.target;
    try {
      if (l && l.tagName === "LINK" && /(^|\s)stylesheet(\s|$)/i.test(l.rel || "") && etroit()) demarrer();
    } catch (x) {}
  }, true);

  // Surface publique unique (aucun global de premier niveau).
  window.PassioOrdinateur = {
    actif: actif,
    enService: enService,
    etroit: function () { return document.documentElement.classList.contains(CLASSE_ETROIT); },
    appliquer: appliquer,
    rafraichir: planifier,
  };
})();
