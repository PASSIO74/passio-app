// ======== INIT ========
function renderEverything(reouverture = false) {
  renderTopbar();
  renderFeed();
  renderBell();
  try { renderMsgBadge(); } catch(e) {}
  // Re-render les écrans déjà ouverts si nécessaire
  try { if (typeof renderMessages === "function") renderMessages(); } catch(e) {}
  try {
    // L'écran des activités est peint à sa première entrée et à la fin de
    // supaInit. Garder la ville dès maintenant pour les autres vues.
    if (reouverture === true && !document.querySelector("#screen-irl.active")) _irlVilleRestaurer();
    else if (typeof renderIRL === "function") renderIRL();
  } catch(e) {}
}

function initApp() {
  try { renderEverything(); } catch(e) {}
  document.body.classList.add("screen-feed-active");
  try { ouvrirEcranDeLAncre(); } catch(e) {}
  try { if (typeof supaInit === "function") supaInit(); } catch(e) {}
  // ✅ LANCER LE TOUR SEULEMENT SI C'EST LA PREMIÈRE VISITE
  if (!state.tourSeen) {
    state.tourSeen = true;
    saveState();
    launchTourSafe();
  }
}

// ENT-C09 (audit UX/UI du 2026-11-10) : recharger sur « Messages » rouvrait le
// Fil, et l'adresse gardait #messages — l'écran et l'adresse se contredisaient.
// L'ancre n'est suivie que si elle nomme un écran de la liste FERMÉE NAV_SCREENS ;
// tout autre ancre (#post-…, retour d'authentification) reste à son lecteur.
// Aucune entrée d'historique n'est poussée : on RÉÉCRIT celle du chargement.
function ouvrirEcranDeLAncre() {
  var h = "";
  try { h = (location.hash || "").replace(/^#/, ""); } catch (e) { return false; }
  if (!h || h === "feed" || typeof NAV_SCREENS === "undefined" || NAV_SCREENS.indexOf(h) < 0) return false;
  // Déjà sur cet écran (la personne a navigué avant l'appel différé d'initApp) : rien à faire.
  var deja = document.getElementById("screen-" + h);
  if (deja && deja.classList.contains("active")) return false;
  isNavigatingBack = true;
  try { goTo(h); } finally { isNavigatingBack = false; }
  try { if (typeof replaceHistorySafe === "function") replaceHistorySafe({ screen: h }, "#" + h); } catch (e) {}
  return true;
}

// navigateTo — alias de goTo pour la compatibilité (utilisé dans les cartes IA)
function navigateTo(screen) {
  try { goTo(screen); } catch(e) { console.warn("navigateTo error:", e); }
}

// Délai maximal accordé à `getSession()` au démarrage (voir UXO-02 dans `boot`).
const DELAI_SESSION_BOOT_MS = 8000;
// LOT E (2026-09-18) : « inscription confirmée » = la PREMIÈRE session vue sur
// un appareil qui porte le marqueur `passio_signup_pending` (posé par onbDoAuth
// à « compte créé, confirme ton e-mail »). Deux appelants — `boot` (lien de
// confirmation qui ouvre une session, connexion après rechargement) et le
// handler SIGNED_IN (connexion dans la page) — mais UNE émission : le marqueur
// est retiré à la première, la seconde ne trouve rien. Le marqueur est un
// horodatage : aucune adresse, aucun identifiant. `delai_s` = temps entre la
// création du compte et cette première session (la confirmation peut se faire
// sur un autre appareil : le délai est alors celui du retour ici, et c'est dit).
function signalerInscriptionConfirmee(session) {
  try {
    if (!session || !session.user) return false;
    var brut = localStorage.getItem("passio_signup_pending");
    if (!brut) return false;
    localStorage.removeItem("passio_signup_pending");
    var depuis = Number(brut);
    var delai = (isFinite(depuis) && depuis > 0) ? Math.max(0, Math.round((Date.now() - depuis) / 1000)) : null;
    if (window.tel && tel.action) tel.action("signup_confirmed", { delai_s: delai });
    return true;
  } catch (e) { return false; }
}

// ── Inscription arrivée par un lien partagé (2026-10-04) ───────────────────
// Le chemin e-mail émet `link_signup` à l'appel de `signUp` (app-02). Le chemin
// Google n'appelle jamais `signUp` sur cet appareil : le compte naît au RETOUR,
// donc on le reconnaît ici, à la première session vue. Un compte est « neuf »
// s'il a été créé il y a moins de 30 min ET après l'ouverture du lien ; sinon
// c'est quelqu'un qui avait déjà un compte, et le lien d'arrivée est OUBLIÉ —
// sans quoi il s'attribuerait au prochain compte créé sur l'appareil.
// ⚠️ `Date.parse`, jamais `supaTs` : `supaTs` replie sur `Date.now()` quand il
// ne sait pas lire, ce qui ferait passer un compte existant pour neuf.
var INSCRIPTION_LIEN_FENETRE_MS = 30 * 60 * 1000;
function signalerInscriptionViaLien(session) {
  try {
    if (!session || !session.user || !window.tel || typeof tel._lienArrivee !== "function") return "sans_objet";
    var cree = Date.parse(session.user.created_at || "");
    var fournisseur = (session.user.app_metadata && session.user.app_metadata.provider) || "?";
    // Toute inscription Google compte pour l'onglet Croissance, lien ou pas
    // (2026-11-01) ; `acqSignup` ne la compte qu'une fois par compte.
    if (Date.now() - cree <= INSCRIPTION_LIEN_FENETRE_MS && typeof tel.acqSignup === "function") tel.acqSignup(fournisseur, session.user.id);
    var a = tel._lienArrivee();
    if (!a) return "aucun_lien";
    var neuf = (Date.now() - cree <= INSCRIPTION_LIEN_FENETRE_MS) && (cree >= a.at - 2 * 60 * 1000);
    if (!neuf) { tel.linkArrivalForget(); return "compte_existant"; }
    var invite = !!(session.user.user_metadata && session.user.user_metadata.invite_de);
    return tel.linkSignup(fournisseur, { invite: invite, compte: session.user.id }) ? "signale" : "aucun_lien";
  } catch (e) {
    try { if (window.tel && tel.error) tel.error(e, { action: "inscription_via_lien", severity: "warn" }); } catch (e2) {}
    return "erreur";
  }
}

async function boot() {
  try { _surveillerAutresOnglets(); } catch (e) {}
  // Les logos AVANT toute attente : un `<img>` sans `src` peint une image cassée.
  $("#logoTopbar").src = LOGO_SRC;
  $("#logoOnb1").src = LOGO_SRC;
  const ll = document.getElementById("logoLanding");
  if (ll) ll.src = LOGO_SRC;
  const lp = document.getElementById("pwaLogoImg");
  if (lp) lp.src = LOGO_SRC;

  // Charge le SDK Supabase à la demande (lazy, hors page verrouillée) PUIS
  // construit le vrai client, avant le moindre appel `supa.*` ci-dessous.
  try { if (typeof ensureSupabase === "function") await ensureSupabase(); } catch(e) { console.warn("Supabase SDK load failed:", e); }
  _initRealSupa();

  state = loadState();
  // 🔑 Intention de reconnexion posée par `doLogout` (app-02). Lue et EFFACÉE
  // ici, tout au début : consommée une seule fois, quel que soit le chemin de
  // démarrage emprunté ensuite (et périmée au-delà de son TTL). La laisser en
  // place ferait rouvrir l'écran de
  // connexion à chaque rechargement suivant.
  let _authIntent = null;
  try { _authIntent = consommerIntentionAuth(); } catch (e) {}
  // 🪦 Filet de démarrage : un état local écrit par une version antérieure au
  // correctif du 2026-09-01 peut encore contenir, dans `userPosts`, des
  // publications que l'utilisateur a supprimées et qui étaient revenues. On les
  // évacue une bonne fois, avant le premier rendu.
  try { purgerPostsSupprimes(); } catch (e) {}
  // Intérêts du Fil : restaurés pour TOUS les chemins de démarrage, pas seulement
  // pour une session Supabase retrouvée. Sans cet appel ici, un utilisateur hors
  // ligne ou dont la session n'est pas encore rétablie repartait sur un fil vide
  // alors que ses intérêts étaient bien persistés — mesuré par le test
  // « les intérêts choisis survivent à un rechargement complet ».
  // Idempotent : la branche authentifiée le rappelle après hydratation user_state.
  try { restoreFeedPassions(); } catch (e) {}

  // Restaure les conversations depuis le store DURABLE (IndexedDB) — toujours,
  // quel que soit le chemin de boot. Async + auto-gardé (s'exécute une seule
  // fois), fusionne sans perte avec localStorage/seed/Supabase.
  try { hydrateConvsFromIDB(); } catch(e) {}

  // Retour depuis un lien « mot de passe oublié » : l'URL contient type=recovery.
  // On affiche l'UI de nouveau mot de passe par-dessus l'écran courant.
  //
  // ⚠️ CE PARCOURS NE DOIT JAMAIS ÊTRE RECHARGÉ EN COURS DE ROUTE (2026-09-02,
  // revue adversariale). Le lien de récupération ouvre une session, donc la
  // garde d'adoption plus bas la voyait arriver sur un appareil qui ne connaît
  // pas ce compte, purgeait, et RECHARGEAIT — ce qui détruisait le formulaire de
  // nouveau mot de passe qu'on vient d'afficher, alors que le fragment
  // `type=recovery` a DÉJÀ été consommé par le SDK. La personne se retrouvait
  // devant une application ordinaire, sans aucun moyen de finir sa
  // réinitialisation : le lien reçu par e-mail est à usage unique.
  //
  // L'adoption n'est donc pas annulée, elle est DÉPLACÉE au seul moment sûr :
  // juste avant le rechargement que `_showPasswordRecoveryUI` déclenche
  // lui-même, une fois le mot de passe changé (app-02).
  const _recuperationEnCours = (window.location.hash || "").indexOf("type=recovery") !== -1;
  // Lien reçu par e-mail REFUSÉ (périmé, déjà utilisé) : relevé avant tout le
  // reste, puis retiré de l'adresse. Il ne s'affiche qu'à un visiteur, plus bas,
  // une fois l'entrée invitée construite — une session présente n'a rien à
  // apprendre d'un lien devenu inutile (2026-11-20, `lireRefusLienAuth`, app-02).
  let _refusLienAuth = null;
  // Pas de `catch` muet (audit du lot) : un renommage ferait taire la fonction
  // sans une trace — le démarrage continue, mais la console le dit.
  try { _refusLienAuth = lireRefusLienAuth(); if (_refusLienAuth) nettoyerRefusLienAuth(); } catch (e) { console.warn("lien refusé (lecture):", e); }
  if (_recuperationEnCours) {
    try { if (typeof _showPasswordRecoveryUI === "function") _showPasswordRecoveryUI(); } catch(e) {}
  }

  // Vrai quand `getSession()` n'a pas répondu à temps : la session peut encore
  // arriver, rien ne doit alors être conclu sur son absence (voir plus bas).
  let _sessionDelaiEcoule = false;
  // Vérifie si l'utilisateur est déjà connecté via Supabase Auth
  try {
    // ⚠️ BORNÉ (UXO-02, 2026-09-15). Avec un jeton persisté mais EXPIRÉ et
    // pas de réseau, `getSession()` tente le rafraîchissement en boucle avec
    // repli exponentiel tant que « moins de 30 s » (supabase-js 2.116,
    // `_refreshAccessToken`) : l'application restait BLANCHE une demi-minute
    // avant de montrer quoi que ce soit — mesuré au banc, route coupée. Passé
    // le délai, on continue SANS session : le mode « session expirée » prend
    // la main ; si le SDK finit par obtenir la session (réseau lent), il émet
    // TOKEN_REFRESHED et le gestionnaire plus bas RECHARGE — rien n'est perdu.
    const { data: { session } } = await Promise.race([
      supa.auth.getSession(),
      new Promise(function (r) { setTimeout(function () { _sessionDelaiEcoule = true; r({ data: { session: null } }); }, DELAI_SESSION_BOOT_MS); }),
    ]);
    // ⚠️ SESSION SURVIVANTE + RECONNEXION DEMANDÉE = DÉCONNEXION INACHEVÉE.
    // `supa.auth.signOut()` est sous un `try` avale-tout et `ACCOUNT_SCOPED_KEYS`
    // ne touche pas le jeton `sb-…-auth-token` : hors ligne, la session peut
    // survivre à un `doLogout` dont la purge locale, elle, a bien eu lieu.
    // Entrer ici remettrait la personne EN SILENCE dans le compte qu'elle vient
    // de quitter, avec un état local déjà vidé. On termine donc le travail —
    // ET ON RECHARGE, exactement comme `doLogout`.
    //
    // ⚠️ LE RECHARGEMENT N'EST PAS UN DÉTAIL DE CONFORT, c'est ce qui ferme une
    // FUITE INTER-COMPTES. `purgeAccountScopedData` vide `localStorage` et
    // IndexedDB, mais pas la MÉMOIRE : `conversationsState` (app-04) porte
    // encore les messages privés du compte quitté, et ni `saveConversations` ni
    // `saveConversationsNow` ne consultent le verrou `_accountPurged` — la
    // première écriture venue les réinstallerait sur l'appareil, à la
    // disposition du compte suivant. Même famille que la fuite corrigée le
    // 2026-08-12. Poursuivre `boot()` sans recharger, c'est la rouvrir.
    //
    // ⚠️ ET IL NE PEUT PAS BOUCLER : `purgerJetonAuthLocal()` retire le jeton
    // que le SDK relit au démarrage, donc le prochain `getSession()` ne trouve
    // plus rien et cette branche n'est pas réatteignable. L'intention est
    // re-posée pour que ce prochain démarrage aboutisse bien à l'écran demandé.
    // ⚠️ `!_recuperationEnCours` AJOUTÉ À LA FUSION (2026-09-02). Cette branche
    // de #250 s'exécute AVANT la garde d'adoption, qui porte déjà cette
    // exception — la sienne était donc contournée par le haut. Une intention de
    // reconnexion encore posée (déconnexion dont le rechargement n'a pas eu lieu :
    // application suspendue, onglet tué) faisait révoquer la session de
    // récupération et RECHARGER pendant que le formulaire « Nouveau mot de
    // passe » était à l'écran. Or le fragment `type=recovery` est déjà consommé
    // par le SDK et le lien reçu par e-mail est à USAGE UNIQUE : la personne se
    // retrouvait sans aucun moyen de terminer sa réinitialisation.
    //
    // On s'abstient donc, et on REPOSE l'intention juste après : la déconnexion
    // inachevée sera terminée au rechargement que `_showPasswordRecoveryUI`
    // déclenche lui-même une fois le mot de passe changé, où plus rien n'est en
    // jeu — et l'écran de connexion demandé n'est pas perdu pour autant.
    if (session?.user && _authIntent && _recuperationEnCours) {
      try { poserIntentionAuth(_authIntent); } catch (e) {}
    }
    if (session?.user && _authIntent && !_recuperationEnCours) {
      // On lit `{ error }` : le SDK ne LÈVE PAS sur un refus, et une
      // déconnexion qui échoue en silence est précisément ce qui nous a amenés ici.
      try {
        // Portée LOCALE : ne pas révoquer les sessions des autres appareils (ETAT-02).
        const _so = await supa.auth.signOut({ scope: "local" });
        if (_so && _so.error) console.warn("signOut refusé :", _so.error.message || _so.error);
      } catch (e) { console.warn("signOut indisponible :", e); }
      try { purgerJetonAuthLocal(); } catch (e) {}
      try { await purgeAccountScopedData(); } catch (e) {}
      try { poserIntentionAuth(_authIntent); } catch (e) {}
      setTimeout(function () { try { location.reload(); } catch (e) {} }, 0);
      return;
    }
    if (session?.user && (!_authIntent || _recuperationEnCours)) {
      // Une session est là : la marque d'une session perdue n'a plus de cause.
      try { if (typeof _oublierMarqueSessionExpiree === "function") _oublierMarqueSessionExpiree(); } catch (e) {}
      // Une session anonyme ne posera pas de marque si elle meurt (app-02).
      try { window._sessionAnonyme = session.user.is_anonymous === true; } catch (e) {}
      // ⚠️ AVANT `MY_UID` ET AVANT `passio_uid` : le discriminant est l'INSTANTANÉ
      // pris au chargement (`_uidProprietaireEtat`, app-02). Ce chemin-ci couvre
      // les entrées qui ne passent PAS par `onbDoAuth` : retour de
      // `signInWithOAuth`, lien de confirmation d'e-mail qui ouvre directement
      // une session. Sans lui, l'état d'une exploration anonyme serait poussé
      // dans `user_state` du compte à la première sauvegarde.
      //
      // ⚠️ IL VIENT APRÈS LA BRANCHE « DÉCONNEXION INACHEVÉE » DE #250, ET C'EST
      // L'ORDRE QUI CONVIENT : celle-ci termine une déconnexion et RECHARGE, donc
      // il n'y a rien à adopter tant qu'elle n'a pas rendu la main. Adopter avant
      // aurait purgé puis rechargé à sa place, en perdant l'intention d'auth
      // qu'elle repose — la personne serait retombée dans le fil invité au lieu
      // de l'écran de connexion qu'elle a demandé.
      if (!_recuperationEnCours
          && typeof adopterCompteConnecte === "function"
          && await adopterCompteConnecte(session.user.id)) { window.location.reload(); return; }
      // ⚠️ RÉCUPÉRATION EN COURS : l'adoption est différée, donc l'état local
      // appartient encore à quelqu'un d'autre — ou à personne. Sans cette
      // ligne, `supaLoadUserState` pourrait juger le local plus récent et
      // POUSSER l'état du propriétaire précédent dans le compte qu'on est en
      // train de récupérer : le défaut d'origine, par une autre porte (constat
      // majeur de la revue du 2026-09-02). On interdit donc toute écriture
      // d'état jusqu'à l'adoption, qui aura lieu au changement effectif du mot
      // de passe (`_showPasswordRecoveryUI`, app-02).
      if (_recuperationEnCours) {
        try { _exigerRestaurationAvantEcriture(session.user.id); } catch (e) {}
      }
      MY_UID = session.user.id;
      // ⚠️ `MY_UID` est un `let` de portée script : `window.MY_UID` (lu par
      // telemetry.js et platform.js) n'en est PAS le reflet. emoji-misc le pose
      // 100 ms après le chargement depuis `passio_uid` — donc AVANT que
      // `getSession()` n'ait répondu, et avec l'ancienne valeur (2026-09-16).
      window.MY_UID = MY_UID;
      try { passioParticipation(); } catch (_) {}
      // LOT E : première session vue après une inscription faite sur cet appareil.
      try { signalerInscriptionConfirmee(session); } catch (e) {}
      try { signalerInscriptionViaLien(session); } catch (e) {}
      // ⚠️ PENDANT UNE RÉCUPÉRATION, ON N'ÉCRIT PAS `passio_uid` (constat majeur
      // de la seconde passe). L'adoption est différée ; écrire la clé ferait
      // croire au démarrage SUIVANT que cet appareil possède déjà l'état du
      // compte — et si la personne abandonne le formulaire, la garde reste
      // désarmée POUR TOUJOURS, avec l'état de l'exploration attribué au compte.
      // La clé sera écrite par l'adoption, au changement effectif du mot de passe.
      if (!_recuperationEnCours) localStorage.setItem("passio_uid", MY_UID);
      if (localStorage.getItem("passio_oauth_pending")) localStorage.removeItem("passio_oauth_pending");
      // ⚠️ C'EST ICI QUE PASSE LE RETOUR DE GOOGLE, PAS DANS `onAuthStateChange`.
      // Le SDK a déjà reconstruit la session depuis l'URL au moment où `boot()`
      // regarde : on entre donc dans CETTE branche, qui se termine par un
      // `return` AVANT même que `onAuthStateChange` ne soit enregistré (il ne
      // l'est que s'il n'y a AUCUNE session). La ligne juste au-dessus le prouve
      // — c'est elle qui consomme `passio_oauth_pending`.
      //
      // Sans cet appel, l'accord aux CGU donné avant le départ vers Google
      // restait dans `localStorage` et n'atteignait JAMAIS le compte. Le défaut
      // était invisible aux tests parce qu'ils appelaient `_poserConsentementOAuth`
      // en direct : « tester la fonction ne suffit pas, il faut mesurer le
      // CÂBLAGE ». Idempotente et sans effet sans accord mémorisé, elle est donc
      // inoffensive sur tous les autres chemins de démarrage.
      try { if (typeof _poserConsentementOAuth === "function") await _poserConsentementOAuth(); } catch (e) {}
      // 🔑 Une session Supabase valide = compte réel connecté → on entre dans l'app,
      // même si le flag d'onboarding local est absent (nouvel appareil, réinstallation,
      // connexion directe par email, user_state purgé…). Sans ça, un utilisateur
      // pourtant authentifié retombait sur la landing (« ça me renvoie à la première
      // page sans me connecter »).
      // ⚠️ ORDRE IMPORTANT : on pose onboarded=true AVANT supaLoadUserState — sinon
      // la sync ré-applique l'état serveur (sauvé à onboarded=false) et écrase le flag.
      state.onboarded = true;
      try { saveState(); } catch(e) {}
      // 🔄 SYNC CROSS-APPAREIL : restaure tout l'état du compte (profils, réglages,
      // carnets, passions custom, listes…) depuis Supabase. Sur un appareil vierge
      // ça reconstitue le compte ; le profil par défaut ci-dessous ne sert plus
      // que de filet ultime si le serveur n'a vraiment rien.
      // Sur un appareil déjà connu, la lecture du profil public peut voyager
      // avec celle de l'état. Aucune adoption avant le verdict de restauration.
      let ouverture = null;
      try {
        if (!_recuperationEnCours && state.user.profiles?.length && state.tourSeen)
          ouverture = preparerReouverture();
      } catch (e) {}
      try { if (typeof supaLoadUserState === "function") await supaLoadUserState(ouverture); } catch(e) {}
      // Rejoue une sauvegarde d'état restée en file (session précédente coupée en plein
      // vol) — après le load pour respecter la garde anti-écrasement par timestamp.
      try { if (typeof _flushPendingUserState === "function") _flushPendingUserState(); } catch(e) {}
      // supaLoadUserState a pu ré-appliquer un état serveur sans le flag → on le
      // re-garantit (on a une session valide, donc accès).
      state.onboarded = true;
      // ⚠️ ICI, ET PAS AILLEURS : c'est le SEUL passage qu'emprunte un compte
      // neuf. Avec « Confirm email », l'onboarding (âge → prénom → passions)
      // n'est jamais atteint : la personne revient par « Se connecter », qui
      // recharge, et `boot()` entre directement dans l'app. Sans cette ligne,
      // le nom choisi au formulaire de création resterait dans `user_metadata`
      // et le compte s'appellerait « Passionné ». Elle est posée APRÈS
      // `supaLoadUserState` (l'état du compte fait foi et gagne) et AVANT le
      // profil de repli ci-dessous, qui lit `state.user.name`.
      try { if (typeof appliquerNomCompte === "function") appliquerNomCompte(session); } catch (e) {}
      // VRAIS NOMS (2026-12-16) : un compte sans vrai nom déclaré le donne avant tout
      // (feuille obligatoire), un compte déclaré reprend le nom posé par le serveur.
      // Hors du chemin critique : `setTimeout`, jamais d'attente ici.
      try { if (typeof verifierVraiNomRequis === "function") setTimeout(verifierVraiNomRequis, 1500); } catch (e) {}
      if (state.onboarded) {
        // Session active + déjà onboardé → accès direct à l'app
        // Crée un profil par défaut si l'utilisateur n'en a pas (connexion sans onboarding)
        if (!state.user.profiles || state.user.profiles.length === 0) {
          ouverture = null; // la reconstruction relit aussi les passions du compte
          // Aucun profil local → lire la table `profiles` (identité publique) ET
          // `profiles.passions` (liste de TOUTES les passions du compte, colonne jsonb
          // ajoutée par migration_profile_passions) pour reconstruire tous les profils-passion.
          // Sans ça, on créait 1 seul profil avec la passion principale et l'utilisateur
          // perdait tous ses autres profils-passion après une déconnexion.
          let srvProf = null;
          try {
            const { data } = await supa.from("profiles")
              .select("username,emoji,color,passion_id,avatar_url,bio,passions")
              .eq("id", MY_UID).maybeSingle();
            if (data && data.username) srvProf = data;
          } catch(e) {}

          const _name = (srvProf && srvProf.username) || state.user.name || "Passionné";
          const defPassion = allPassions()[0];

          // Reconstruit TOUS les profils-passion depuis profiles.passions si disponible
          const srvPassions = (srvProf && Array.isArray(srvProf.passions) && srvProf.passions.length > 0)
            ? srvProf.passions : null;
          if (srvPassions) {
            state.user.profiles = srvPassions.map(function(ps, idx) {
              const pd = (typeof passionById === "function") ? passionById(ps.id) : null;
              return {
                id: uid(),
                name: _name,
                passion: ps.id,
                emoji: ps.emoji || (pd && pd.emoji) || "✨",
                color: (pd && pd.color) || "#8b5cf6",
                // Bio et photos voyagent aussi dans le jsonb depuis le 2026-07-20 :
                // ne pas les relire, c'était rendre une passion nue à un compte qui
                // l'avait renseignée.
                bio: ps.bio || "",
                photoUrl: ps.photoUrl || null,
                coverUrl: ps.coverUrl || null,
                // ⚠️ Restituer le rangement. Sans ce report, une passion archivée
                // revenait VIVANTE sur un appareil neuf — l'archivage ne survivait
                // pas à un changement de téléphone (symétrique du défaut corrigé
                // dans `supaUpsertProfile`, qui, lui, la faisait disparaître).
                archived: !!ps.archived,
                // ⚠️ Et le REMPLISSAGE, même symétrie : sans ce report, il
                // revenait en passion possédée à chaque reconstruction.
                ...(ps._parDefaut ? { _parDefaut: true } : {}),
                createdAt: Date.now() - idx,
              };
            });
          } else {
            // Fallback : 1 seul profil avec la passion principale
            //
            // ⚠️ CE PROFIL N'EST PAS UN CHOIX, ET IL DOIT LE DIRE (2026-09-02).
            // Quand le serveur ne rend RIEN, `defPassion` vaut `allPassions()[0]`,
            // c'est-à-dire « Musique » — une valeur de remplissage que personne
            // n'a demandée. Trois défauts en découlaient, tous mesurés :
            //   • `comptePossedeSesPassions` (first-run) y voyait une passion
            //     vivante et JETAIT les passions du visiteur ;
            //   • le verdict serveur `_comptePassionsServeur` passait à vrai dès
            //     que ce profil avait été poussé dans `user_state` — donc pour un
            //     compte neuf dont le lien de confirmation a été ouvert ailleurs ;
            //   • `migrerPreferences` le concaténait EN TÊTE, et « Musique »
            //     devenait la passion primaire de quelqu'un qui avait choisi
            //     Cuisine, Photo et Randonnée.
            // Le marqueur ne change RIEN à l'affichage : il dit seulement « ceci
            // est un remplissage », pour que personne ne le prenne pour un choix.
            const _sansProfilServeur = !(srvProf && srvProf.passion_id);
            state.user.profiles = [{
              id: uid(),
              name: _name,
              passion: (srvProf && srvProf.passion_id) || defPassion.id,
              emoji: (srvProf && srvProf.emoji) || defPassion.emoji,
              color: (srvProf && srvProf.color) || defPassion.color,
              bio: (srvProf && srvProf.bio) || "",
              createdAt: Date.now(),
              ...(_sansProfilServeur ? { _parDefaut: true } : {}),
            }];
          }
          // La passion active ne doit JAMAIS être archivée (invariant du lot UI-8) :
          // `profiles[0]` peut l'être maintenant que le rangement est restitué.
          // ⚠️ ET ELLE NE DOIT PAS NON PLUS POINTER LE REMPLISSAGE quand une
          // vraie passion existe : `passionsVivantes()` (app-06) ne le peint
          // plus, donc `#postPassion` n'en porte plus l'option — désigner ce
          // profil comme passion d'écriture ferait publier sous une passion
          // absente du sélecteur, que le compte ne possède pas.
          state.user.currentProfileId = (state.user.profiles.find(function (p) { return p && !p.archived && !p._parDefaut; })
            || state.user.profiles.find(function (p) { return p && !p.archived; })
            || state.user.profiles[0]).id;
          if (srvProf) {
            state.user.general = state.user.general || {};
            if (srvProf.username) state.user.general.username = srvProf.username;
            if (srvProf.avatar_url) state.user.general.avatarPhoto = srvProf.avatar_url;
            if (!state.user.name && srvProf.username) state.user.name = srvProf.username;
          }
          saveState();
          // Flush immédiat vers user_state pour que la prochaine reconnexion n'ait
          // pas à retomber sur ce fallback (user_state sera désormais peuplé).
          try { if (typeof supaSaveUserState === "function") await supaSaveUserState(); } catch(e) {}
        }
        // Restaure les intérêts persistés (state.selectedFeedPassions) au lieu de
        // repartir d'un fil vide. Avant le 2026-08-22 cette ligne faisait
        // `_activeFeedPassions = new Set()` : les passions choisies à l'inscription
        // ne survivaient donc à AUCUN rechargement. restoreFeedPassions() migre
        // aussi un compte antérieur depuis les passions de ses profils.
        try { restoreFeedPassions(); } catch (e) { _activeFeedPassions = new Set(); }
        try { renderEverything(ouverture?.etatLu); } catch(e) {}
        document.body.classList.add("screen-feed-active");
        // La fin de session, sur CE chemin aussi (ETAT-02 / R19) : le gestionnaire plus bas
        // n'est enregistré que lorsqu'aucune session n'a été trouvée.
        try { _ecouterFinDeSession(); } catch (e) {}
        try { supaInit(ouverture); } catch(e) {}
        // Compte NEUF venu par un lien d'invitation (app-06) : il suit l'invitant
        // qui lui a été ANNONCÉ à l'inscription, ou on lui DEMANDE s'il veut le
        // suivre (invitation de l'appareil seul). Après `supaLoadUserState` —
        // l'état du compte dit si l'invitation a déjà servi — et sans retenir
        // le démarrage.
        // Un lien d'invitation PRIVÉE ouvert avant de se connecter (app-07).
        try { if (typeof reprendreInvitationActivite === "function") setTimeout(reprendreInvitationActivite, 0); } catch (e) {}
        try {
          if (typeof appliquerInvitation === "function") {
            Promise.resolve(appliquerInvitation(session)).catch(function (e) {
              diagLog("invitation_boot", e && e.message);
              try { if (window.tel && tel.error) tel.error(e, { action: "invitation_boot", severity: "warn" }); } catch (_) {}
            });
          }
        } catch (e) {}
        return;
      }
    }
  } catch(e) { /* pas de session */ }

  // ⚠️ AUCUNE SESSION ⇒ LE VERDICT D'HYDRATATION EST RENDU, ET IL EST « RIEN ».
  // `supaLoadUserState` pose `window._etatCompteCharge` à chacune de ses
  // sorties, mais elle n'est appelée QUE sur la branche « session retrouvée »
  // ci-dessus (qui se termine par un `return`). Arriver ici, c'est donc savoir
  // qu'aucun état de compte n'arrivera : sans cette ligne, tout module qui
  // attend le verdict (`first-run.js` pour la migration, `passions-flat.js`
  // pour les noms manquants) brûlerait son budget d'attente à chaque démarrage
  // hors ligne ou sans compte, pour finir par trancher sur les mêmes données.
  try { window._etatCompteCharge = true; } catch (e) {}

  // Écouter les changements d'état auth (connexion depuis un autre appareil, confirmation email, etc.)
  try {
    supa.auth.onAuthStateChange((event, session) => {
      passioMediaProteges.authChanged(session,event);
      // Lien « mot de passe oublié » → afficher l'UI de nouveau mot de passe.
      if (event === "PASSWORD_RECOVERY") {
        try { if (typeof _showPasswordRecoveryUI === "function") _showPasswordRecoveryUI(); } catch(e) {}
        return;
      }
      // Une session anonyme ne posera pas de marque si elle meurt (app-02).
      try { if (session?.user) window._sessionAnonyme = session.user.is_anonymous === true; } catch (e) {}
      if (session?.user && window._sessionExpiree === true) {
        // SESSION REVENUE EN MODE EXPIRÉ (UXO-02) : le SDK a rafraîchi seul le
        // jeton (retour du réseau), ou une connexion vient d'aboutir. On ne
        // « lève » pas le mode à chaud — on RECHARGE : `boot()` reprend le
        // chemin normal (adoption si c'est un AUTRE compte, hydratation
        // `user_state`, files rejouées), et rien de ce mode ne survit.
        try { toast("Session rétablie ✓", "reward"); } catch (e) {}
        try { annoncerRechargement(); } catch (e) {}
        setTimeout(function () { try { location.reload(); } catch (e) {} }, 300);
        return;
      }
      if (session?.user) {
        // ⚠️⚠️ TROISIÈME POINT D'ENTRÉE, ET LE PLUS PIÉGEUX (2026-09-02, revue
        // adversariale). Ce handler n'est enregistré que lorsque `boot()` n'a
        // trouvé AUCUNE session — donc précisément pour un visiteur en première
        // visite — et il refaisait ici le défaut d'origine mot pour mot :
        // `MY_UID` + `passio_uid` + `onboarded` + `saveState()` + `reload()`,
        // c'est-à-dire les quatre gestes qui lèvent les trois gardes du beacon
        // et poussent l'état ANONYME dans `user_state` du compte.
        //
        // Pire : en écrivant `passio_uid` ici, il DÉSARMAIT la garde de
        // `onbDoAuth`, qui relisait cette clé juste après. supabase-js notifie
        // ses abonnés PENDANT `signInWithPassword`, avant d'en résoudre la
        // promesse — l'ordre réel est donc ② ce handler, puis ④ la garde. C'est
        // pourquoi le discriminant est désormais un INSTANTANÉ pris au
        // chargement (`_uidProprietaireEtat`, app-02) : l'écriture ci-dessous ne
        // peut plus lui mentir, quel que soit l'ordre.
        //
        // ⚠️ L'ADOPTION EST DIFFÉRÉE PAR `setTimeout(…, 0)`, comme tout le reste
        // de ce handler : le client tient un verrou auth pendant l'émission, et
        // ce qui part d'ici doit sortir du callback avant d'agir.
        const _uidSession = session.user.id;
        const _oauthEnAttente = !!localStorage.getItem("passio_oauth_pending");
        MY_UID = _uidSession;
        window.MY_UID = MY_UID;   // reflet pour telemetry.js / platform.js (`let` de portée script)
        try { passioParticipation(); } catch (_) {}
        localStorage.setItem("passio_uid", MY_UID);
        // LOT E : même signal que dans `boot` (garde par retrait du marqueur).
        try { signalerInscriptionConfirmee(session); } catch (e) {}
        try { signalerInscriptionViaLien(session); } catch (e) {}
        // Retour OAuth (Google) arrivé après le boot : finaliser + recharger dans l'app.
        if (event === "SIGNED_IN" && _oauthEnAttente) {
          localStorage.removeItem("passio_oauth_pending");
          // ⚠️ L'ÉCRITURE D'ÉTAT SE FERME AVANT LA PREMIÈRE ATTENTE (2026-12-22) : `MY_UID` désigne
          // déjà le compte, l'état local est encore celui du visiteur, et l'adoption n'arrive qu'après
          // l'appel réseau du consentement. Rare avec Google (page rechargée) ; c'est le chemin NOMINAL
          // de la connexion Apple, qui ne quitte pas la page.
          try {
            if (typeof _exigerRestaurationAvantEcriture === "function"
                && _uidProprietaireEtat !== _uidSession) _exigerRestaurationAvantEcriture(_uidSession);
          } catch (e) { console.warn("protection OAuth:", e); }
          setTimeout(async () => {
            // ⚠️ LE CONSENTEMENT AUX CGU SE POSE ICI, ET AVANT L'ADOPTION, parce
            // que l'adoption RECHARGE la page : tout ce qui n'est pas fait avant
            // ne sera jamais fait. Sur le chemin Google, l'accord a été donné
            // sur l'écran d'avant, `signInWithOAuth` a quitté la page, et c'est
            // le premier instant où une session existe pour l'écrire.
            // (`_poserConsentementOAuth` n'écrase jamais un accord déjà posé.)
            try {
              if (typeof _poserConsentementOAuth === "function") await _poserConsentementOAuth();
            } catch (e) { console.warn("consentement OAuth:", e); }
            try {
              // Adopter AVANT `state.onboarded = true` + `saveState()` : c'est
              // cette paire qui arme le beacon de `pagehide` déclenché par le
              // rechargement. Si l'adoption purge, elle a déjà levé
              // `_accountPurged` et plus rien ne peut partir.
              if (typeof adopterCompteConnecte === "function"
                  && await adopterCompteConnecte(_uidSession)) {
                try { window.location.reload(); } catch(e) {}
                return;
              }
            } catch (e) { console.warn("adoption OAuth:", e); }
            if (typeof state !== "undefined") { state.onboarded = true; try { saveState(); } catch(e) {} }
            try { window.location.reload(); } catch(e) {}
          }, 0);
          return;
        }
        // Toute autre arrivée de session sur une page ouverte SANS compte
        // (connexion faite dans un autre onglet, confirmation d'e-mail,
        // rafraîchissement de jeton après un changement d'identité) : l'état
        // local de cette page-ci n'appartient pas au compte qui vient
        // d'arriver, et cette page continuerait à le sauvegarder sous sa
        // nouvelle identité. On adopte, donc on purge et on recharge.
        // ⚠️ ON PROTÈGE, ON NE PURGE PAS, ET SURTOUT ON NE RECHARGE PAS. La
        // première rédaction de ce garde adoptait ici comme ailleurs — et c'était
        // un défaut à elle seule (constat bloquant de la seconde passe de revue) :
        // ce handler reçoit SIGNED_IN pour toute session ouverte sur une page qui
        // n'en avait pas, y compris une connexion faite par le SDK sans passer par
        // `onbDoAuth`. Il aurait donc rechargé la page sous les pieds des suites
        // e2e à comptes réels (`authz-critical`, `blocage-acces`,
        // `user-state-horodatage`, `multi-comptes`), qui ouvrent l'app sans
        // session puis se connectent — CI rouge, déploiement sauté.
        //
        // Or purger n'est pas nécessaire ici : le seul dommage possible est une
        // ÉCRITURE de l'état local sous la nouvelle identité. Il suffit donc de
        // l'interdire jusqu'à ce que l'appareil ait vu le compte. L'adoption, elle,
        // aura lieu au prochain démarrage, où `adopterCompteConnecte` dispose de
        // l'instantané et où un rechargement ne coûte rien à personne.
        //
        // Aucune exception à faire pour `type=recovery` : on n'ouvre plus rien, on
        // ne fait que fermer une porte.
        try {
          if (typeof _exigerRestaurationAvantEcriture === "function"
              && _uidProprietaireEtat !== _uidSession) {
            _exigerRestaurationAvantEcriture(_uidSession);
          }
        } catch (e) { console.warn("protection auth-change:", e); }
        // ✅ FIX CRITIQUE : déclencher supaInit() dès qu'une session est établie
        // Sans ça, les posts Supabase ne chargent jamais sur un nouvel appareil
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          // Un jeton frais lève le silence des analytics : le coupe-circuit de
          // `supaTrack` ne doit pas survivre à la cause qu'il protégeait.
          try { window._analyticsMuetJusqua = 0; } catch (e) {}
          // Même raison pour les participants : un refus mémorisé parce que le
          // jeton manquait ou avait expiré n'a plus de cause une fois la session
          // rétablie — sinon les compteurs d'inscrits resteraient vides jusqu'au
          // prochain rechargement complet.
          // ⚠️ ET LE MÉMO DES COLONNES D'UNE RENCONTRE AVEC (2026-09-12) : il
          // survivait, lui, à la cause qu'il protégeait — `address`, `contact` et
          // `conv_id` revenaient vides jusqu'au prochain rechargement complet.
          // UNE SEULE levée pour les deux (`_oublierRefusLecturesIRL`) : deux
          // levées côte à côte finissent par diverger, et c'est la seconde qu'on
          // oublie.
          try { if (typeof _oublierRefusLecturesIRL === "function") _oublierRefusLecturesIRL(); } catch (e) {}
          // ⚠️ setTimeout OBLIGATOIRE (piège supabase-js documenté) : le client tient
          // un verrou auth pendant l'émission de l'événement ; toute requête Supabase
          // lancée DANS le callback attend ce verrou → deadlock, et la promesse de
          // signInAnonymously()/signUp() ne résout jamais (onboarding figé sur l'auth).
          setTimeout(() => {
            try { supaInit(); } catch(e) { console.warn("supaInit on auth change:", e); }
            // Garantir l'abonnement au topic user même si supaSubscribe a déjà
            // tourné avant que MY_UID soit posé (idempotent via _userTopicChan).
            // Tous les modes depuis R25 : il porte aussi ajouts et notifications.
            try { if (typeof _subscribeUserTopic === "function") _subscribeUserTopic(); } catch(e) {}
          }, 0);
        }
      }
    });
  } catch(e) {}

  // ── PREMIÈRE VISITE (drapeau `first_run_experience_v1`) ──────────────────
  // « L'application est elle-même le pitch » : un visiteur sans compte entre
  // DIRECTEMENT dans le fil, sans landing, sans onboarding, sans formulaire.
  // `entreeDirecte()` rend `false` quand le drapeau est coupé OU qu'un compte
  // existe déjà sur cet appareil — le parcours historique reprend alors la main,
  // à l'octet près. Elle est appelée ICI, après la tentative de session : un
  // compte connecté a déjà quitté `boot()` par le `return` plus haut.
  //
  // ⚠️ L'ENTRÉE INVITÉE D'ABORD, L'ÉCRAN DE CONNEXION PAR-DESSUS — l'ordre est
  // le correctif. `entreeDirecte()` est ce qui CONSTRUIT le mode invité : classe
  // racine `passio-first-run` (sans elle, `.fr-only` masque « Mes passions » et
  // « Revoir les repères » dans les Paramètres), contenu public chargé, carte de
  // bienvenue planifiée, aides au geste armées. La sauter pour ouvrir le
  // formulaire tout de suite laissait derrière lui un fil à MOITIÉ CONSTRUIT :
  // la personne qui clique « ← Continuer à explorer » y tombait, sans une seule
  // erreur en console. Et `entreeDirecte()` retire `#onboarding.active` : elle
  // doit donc passer AVANT `openAuthScreen`, jamais après.
  let _entreeInvite = false;
  try {
    _entreeInvite = !!(window.PassioFirstRun && PassioFirstRun.entreeDirecte());
  } catch (e) { console.warn("first-run:", e); }

  // ── Reconnexion demandée (déconnexion volontaire, « changer de compte ») ──
  // La déconnexion a effacé `STATE_KEY` et `passio_uid` : l'appareil n'a plus de
  // compte aux yeux du parcours de première visite, qui l'enverrait dans le fil
  // invité — sans jamais montrer le formulaire que la personne vient justement
  // de demander.
  //
  // ⚠️ SEULEMENT QUAND L'ENTRÉE INVITÉE A EU LIEU. Drapeau coupé, la landing
  // historique reprend la main et porte DÉJÀ « Se connecter » : lui voler
  // l'écran romprait la promesse de la coupure (« le parcours historique, à
  // l'octet près »), et priverait au passage la personne du seul retour vers le
  // pitch. Il n'y a pas de piège à défaire dans ce cas-là.
  if (_authIntent && _entreeInvite) {
    try { openAuthScreen(_authIntent); } catch (e) { console.warn("auth intent:", e); }
  }

  // ── Lien reçu par e-mail refusé : l'écran de connexion, le pourquoi, les sorties ──
  // Même règle d'ordre que l'intention ci-dessus : l'entrée invitée d'abord.
  if (_refusLienAuth && _entreeInvite) {
    try { montrerRefusLienAuth(_refusLienAuth); } catch (e) { console.warn("lien refusé:", e); }
  }

  if (_entreeInvite) return;

  // ── Compte présent, session absente (UXO-02) : le fil local, en lecture ──
  if (entrerEnSessionExpiree()) return;

  // ── Compte connu, jamais onboardé ici, session perdue (2026-10-13) ──
  if (!_sessionDelaiEcoule && sortirCompteSansSession()) return;

  showLanding();
}

