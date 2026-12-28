// ===== PARAMÈTRES COMPLETS =====
// ⚠️ CINQ INTERRUPTEURS RETIRÉS (LOT-7, audit UX/UI du 2026-11-10, TRA-C04).
// « Nouveaux posts », « Messages », « Likes & commentaires », « Événements IRL » et
// « Système » s'enregistraient dans `passio_config` et rien ne les lisait : ni
// l'émetteur (`supaInsertNotif`), ni `notify-call`. Décocher « Messages » ne
// changeait rien. Même règle que la confidentialité le 2026-11-06 : un réglage ne
// revient qu'avec son effet, branché côté émetteur ET côté `notify-call`.
// Restent : ce qui notifie, dit en une phrase ; l'état de la permission du
// téléphone. Le récap de la semaine et sa case ont été RETIRÉS le 2026-11-14
// (demande de Benjamin) : plus rien à enregistrer ici, donc plus de « Sauvegarder ».

// COMMANDES DES FENÊTRES SANS SCRIPT EN ATTRIBUT (2026-12-26). Chaque bouton de
// commande porte une marque `data-commande-parametres="<jeton>-<clé>"`, où le
// jeton est tiré à CHAQUE rendu : un texte libre de la fenêtre (texte légal,
// crédits, nom d'éditeur) ne peut pas le deviner, donc ne peut pas se faire
// relier. Juste après `openModal`, `_lierCommandesParametres` cherche chaque
// marque dans `#modalContent`, n'en relie qu'une trouvée EXACTEMENT une fois, à
// la fonction FIXE donnée par le code (jamais un nom lu dans le document), puis
// retire la marque. Une réouverture rend des nœuds neufs : un geste = un appel.
var _commandesParametresRendus = 0;
function _jetonCommandesParametres() {
  var alea = "";
  try {
    var t = new Uint32Array(2);
    crypto.getRandomValues(t);
    alea = t[0].toString(36) + t[1].toString(36);
  } catch (e) { alea = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
  _commandesParametresRendus++;
  return "cp" + _commandesParametresRendus + "x" + alea;
}
function _lierCommandesParametres(jeton, actions) {
  var contenu = document.getElementById("modalContent");
  if (!contenu || !jeton || !actions) return;
  Object.keys(actions).forEach(function (cle) {
    var action = actions[cle];
    if (typeof action !== "function") return;
    var marque = jeton + "-" + cle;
    var trouves = contenu.querySelectorAll('[data-commande-parametres="' + marque + '"]');
    trouves.forEach(function (n) { n.removeAttribute("data-commande-parametres"); });
    if (trouves.length !== 1) return;
    trouves[0].addEventListener("click", function () { action(); });
  });
}

function _etatPermissionNotif() {
  try {
    if (typeof Notification === "undefined") return "absent";
    return Notification.permission; // "granted" | "denied" | "default"
  } catch (e) { return "absent"; }
}
function _notifPermissionHTML(jeton) {
  var e = _etatPermissionNotif();
  // Le ton vient d'une classe (styles.css), jamais d'une valeur dans `style`.
  var ligne = function (txt) {
    return '<div class="notif-perm notif-perm-' + e + '" data-notif-perm="' + e + '">' + txt + '</div>';
  };
  if (e === "granted") return ligne("✓ Ce téléphone t'affiche les notifications de PASSIO, même application fermée.");
  if (e === "denied") return ligne("Ce téléphone bloque les notifications de PASSIO. Pour les recevoir, autorise-les dans les réglages du navigateur ou de l'application.");
  if (e === "absent") return ligne("Ce navigateur ne sait pas afficher de notifications : tu les retrouves dans la cloche 🔔.");
  return ligne("Ce téléphone ne t'affiche pas encore les notifications de PASSIO.")
    + '<button type="button" class="btn primary block" id="notifAutoriser" data-commande-parametres="' + jeton + '-autoriser" style="margin:-4px 0 12px;">Autoriser les notifications</button>';
}
async function _notifAutoriser() {
  try {
    window._callNotifAsked = false;   // geste explicite : on redemande
    if (typeof requestCallNotifications === "function") await requestCallNotifications();
  } catch (e) {}
  try { openNotifSettings(); } catch (e) {}
}
function openNotifSettings() {
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Notifications</div>\
    <p class="notif-ce-qui-notifie" style="font-size:13px;line-height:1.5;margin:4px 0 12px;">Tu es prévenu·e de ce qui te concerne : messages et réactions à tes messages, commentaires, réponses et mentions, republications, abonnements, ce que publient les personnes que tu suis (publications, bobines, stories, activités, directs), et tout ce qui se passe autour des activités que tu organises ou que tu as rejointes (dont un rappel la veille et deux heures avant).</p>\
    ' + _notifPermissionHTML(jeton) + '\
    <p style="font-size:12px;color:var(--muted);margin:6px 0 0;">Pour couper une conversation précise : ouvre-la, puis « Paramètres » › « Couper les notifications ».</p>\
    <button class="btn primary block" data-commande-parametres="' + jeton + '-fermer" style="margin-top:14px;">Fermer</button>\
  ');
  _lierCommandesParametres(jeton, {
    autoriser: function () { _notifAutoriser(); },
    fermer: function () { closeModal(); }
  });
}

function openPrivacySettings() {
  var cfg = getCurrentConfig();
  // ⚠️ Quatre réglages retirés (audit 2026-11-06) : « Profil public », « Afficher en ligne »,
  // « Afficher mon activité », « Qui peut m'écrire ? » s'enregistraient et rien ne les lisait.
  // Une personne inquiète après une rencontre croyait avoir fermé sa messagerie.
  // Un réglage de confidentialité ne revient qu'avec sa garde serveur.
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Confidentialité</div>\
    <p style="font-size:13px;line-height:1.5;margin:4px 0 12px;">Pour limiter qui te voit et qui te contacte : passe en compte privé depuis ton profil, ou bloque un compte depuis son profil.</p>\
    <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--border);"><span style="font-size:13px;">Mesure d\'usage<br><span style="font-size:11.5px;color:var(--muted);">Écrans ouverts, erreurs, identifiant d\'appareil. Jamais le contenu de ce que tu écris.</span></span><input type="checkbox" id="privTelemetry" ' + (_mesureUsageActive() ? 'checked' : '') + ' style="width:20px;height:20px;flex:0 0 auto;accent-color:var(--accent);"></label>\
    <button class="btn primary block" data-commande-parametres="' + jeton + '-sauvegarder" style="margin-top:14px;">Sauvegarder</button>\
    <button type="button" class="btn ghost block" id="privExporter" data-commande-parametres="' + jeton + '-exporter" style="margin-top:8px;">Exporter mes données (JSON)</button>\
  ');
  _lierCommandesParametres(jeton, {
    sauvegarder: function () { savePrivacySettings(); },
    exporter: function () { exporterMesDonnees(); }
  });
}

// ⚠️ PORTABILITÉ EN LIBRE-SERVICE (EXP-08, RGPD art. 20, 2026-09-14). La
// politique promettait « accès, portabilité » par e-mail et rien n'existait.
// L'Edge Function `export-account` (JWT de la personne, service_role côté
// serveur) rend un JSON de tout ce qui lui appartient — `_shared/export-compte.js`
// dit ce qui entre et ce qui reste dehors (les données d'autrui). Le fichier
// est proposé au téléchargement ; rien n'est écrit. Sans compte réel, rien à
// exporter que l'état local — on le dit.
async function exporterMesDonnees() {
  var btn = document.getElementById("privExporter");
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte()) || !window._supaReal || typeof supa === "undefined" || !supa) {
    toast("Sans compte, tes données ne vivent que sur cet appareil : rien à exporter du serveur.");
    return false;
  }
  if (btn) { btn.disabled = true; btn.textContent = "Préparation de l'export…"; }
  var verdict = null;
  try { verdict = await supa.functions.invoke("export-account"); } catch (e) { verdict = { error: e }; }
  if (btn) { btn.disabled = false; btn.textContent = "Exporter mes données (JSON)"; }
  if (await _demandeReconnexion(verdict)) return false;
  if (!verdict || verdict.error || !verdict.data || verdict.data.format !== "passio-export/1") {
    var msg = (verdict && verdict.error && verdict.error.message) || "";
    toast(/429|Trop/.test(msg) ? "Export déjà demandé : réessaie dans une minute." : "⚠️ Export impossible pour le moment — réessaie, ou écris à " + PASSIO_EDITEUR.email, "warning");
    try { if (typeof diagLog === "function") diagLog("export_compte KO " + msg); } catch (e) {}
    return false;
  }
  _telechargerJson(verdict.data, "passio-export-" + String(MY_UID).slice(0, 8) + ".json");
  // ⚠️ ASTRA-14 (2026-09-15) : le BILAN de l'export est affiché — complet, ou
  // incomplet et pourquoi (tables tronquées au plafond, tables ou médias
  // illisibles). Un export incomplet présenté comme un succès est un faux
  // succès de plus ; le fichier porte le même bilan en tête (`bilan`).
  var b = verdict.data.bilan || {};
  var n = typeof b.tables_exportees === "number" ? b.tables_exportees : Object.keys(verdict.data.tables || {}).length;
  var nMedias = typeof b.medias === "number" ? b.medias : (verdict.data.medias || []).length;
  var manques = [];
  if ((b.tables_tronquees || verdict.data.tronquees || []).length) manques.push((b.tables_tronquees || verdict.data.tronquees).length + " table(s) tronquée(s) au plafond de " + (b.plafond_par_table || 5000) + " lignes");
  if ((b.erreurs || verdict.data.erreurs || []).length) manques.push((b.erreurs || verdict.data.erreurs).length + " table(s) ou dossier(s) illisible(s)");
  // ⚠️ ASTRA-44 (2026-09-15) : sans INSTANTANÉ serveur (`bilan.instantane`), les
  // tables ont été lues page par page à des instants différents — l'export
  // n'est pas cohérent et ne peut pas être dit complet. Le serveur le sait
  // (`complet:false`) ; ici on le nomme pour la personne.
  if (b.complet === false && !b.instantane) manques.push("lecture sans instantané cohérent (fonction serveur absente)");
  var complet = b.complet === true && !!b.instantane;
  toast((complet ? "Export complet : " : "⚠️ Export INCOMPLET : ") + n + " table" + (n > 1 ? "s" : "") + ", " + nMedias + " média(s) listé(s)" + (manques.length ? " — " + manques.join(", ") + " (détail dans le fichier, écris-nous)" : ""), complet ? "success" : "warning");
  try { if (!complet && typeof diagLog === "function") diagLog("export_compte incomplet " + manques.join(" | ")); } catch (e) {}
  return true;
}
// Le serveur exige une connexion récente pour les gestes sans retour (audit 2026-11-06). Sur une
// réponse non-2xx le SDK rend `error.context`, une Response dont on ne lit le corps qu'UNE fois :
// d'où un clone. Rien n'a été purgé ni exporté : la personne se reconnecte et recommence.
async function _demandeReconnexion(verdict) {
  var ctx = verdict && verdict.error && verdict.error.context;
  if (!ctx || ctx.status !== 403 || typeof ctx.clone !== "function") return false;
  var corps = null;
  try { corps = await ctx.clone().json(); } catch (e) { return false; }
  if (!corps || corps.code !== "reauth_requise") return false;
  toast("🔒 " + (corps.message || "Par sécurité, reconnecte-toi, puis recommence."), "warning");
  setTimeout(function () { try { doLogout("signin"); } catch (e) {} }, 1800);
  return true;
}
function _telechargerJson(objet, nom) {
  try {
    var blob = new Blob([JSON.stringify(objet, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = nom; document.body.appendChild(a); a.click();
    setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 2000);
  } catch (e) { toast("Téléchargement impossible sur ce navigateur"); }
}

// La mesure d'usage est-elle active ? Elle l'est PAR DÉFAUT ; seule la valeur
// "0" la coupe (même convention que tous les drapeaux du dépôt : un drapeau ne
// sait qu'enlever).
//
// ⚠️ SA COUPURE N'ÉTAIT ATTEIGNABLE QUE PAR `?telemetry=0` DANS L'URL — donc par
// personne. Une opposition qu'on ne peut pas exercer n'est pas une opposition,
// et la politique de confidentialité s'engage désormais à la rendre possible
// (point 3). Le choix vit dans `localStorage.passio_telemetry`, clé d'APPAREIL
// hors `ACCOUNT_SCOPED_KEYS` : il ne suit pas le compte, il reste sur le
// téléphone où il a été fait, et il survit à une déconnexion.
function _mesureUsageActive() {
  try { return localStorage.getItem("passio_telemetry") !== "0"; } catch (e) { return true; }
}

function savePrivacySettings() {
  var cfg = getCurrentConfig();
  // `cfg.privacy` : plus aucun champ à écrire (voir openPrivacySettings).
  // La mesure d'usage n'entre PAS dans `cfg.privacy` : ce blob part dans
  // `user_state` et suivrait le compte d'un appareil à l'autre, alors que le
  // refus est celui de CET appareil. `setEnabled` écrit la clé et coupe la
  // capture immédiatement — `track()` teste ce drapeau à chaque événement, donc
  // il n'y a rien à recharger.
  //
  // ⚠️ ON N'ÉCRIT QUE CE QUI CHANGE, ET RÉACTIVER EFFACE LA CLÉ AU LIEU D'ÉCRIRE
  // « 1 ». Pour `telemetry.js`, « 1 » ne veut pas dire « activée » mais
  // **capture complète FORCÉE** : elle court-circuite l'échantillonnage de
  // production ET la règle « localhost n'émet jamais par défaut », posée le
  // 2026-08-16 après avoir mesuré 40 625 événements de test dans la table de
  // production. Un simple « Sauvegarder » sans toucher à la case aurait donc
  // abonné tout le monde à la capture intégrale. Effacer la clé rend la main au
  // défaut ; seul le REFUS s'écrit en dur, parce que lui doit être durable.
  var tel = document.getElementById("privTelemetry");
  if (tel && tel.checked !== _mesureUsageActive()) {
    try {
      if (!tel.checked) {
        if (window.PassioTelemetry && typeof PassioTelemetry.setEnabled === "function") PassioTelemetry.setEnabled(false);
        else localStorage.setItem("passio_telemetry", "0");
      } else {
        // ⚠️ L'ORDRE COMPTE : `setEnabled(true)` écrit « 1 » lui aussi. On le
        // laisse rallumer la capture EN MÉMOIRE (sinon rien ne repart avant le
        // prochain chargement), PUIS on efface la clé qu'il vient de poser.
        if (window.PassioTelemetry && typeof PassioTelemetry.setEnabled === "function") PassioTelemetry.setEnabled(true);
        localStorage.removeItem("passio_telemetry");
      }
    } catch (e) {}
  }
  saveConfig(cfg); closeModal(); toast("Confidentialité mise à jour");
}

// Politique commune aux vidéos publiques. Le mode économe interdit toute lecture
// automatique ; un geste explicite reste toujours possible. Les references
// protegees passent d'abord par le Blob authentifie ; appels/live gardent leur transport.
function preferencesVideoPublique() {
  var cfg = (typeof getCurrentConfig === "function" ? getCurrentConfig() : {}) || {};
  var content = cfg.content || {};
  var reseau = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return {
    autoplay: content.autoplay !== false,
    dataEco: typeof content.dataEco === "boolean" ? content.dataEco : !!(reseau && reseau.saveData)
  };
}

function videoPubliqueAutoplay() {
  var prefs = preferencesVideoPublique();
  // LOT-14 (audit UX/UI du 2026-11-10, BOB-C06) : « réduire les animations »
  // est une demande de l'appareil — aucune vidéo ne part seule ; le bouton
  // « ▶ Lire » reste la porte (WCAG 2.2.2).
  var reduit = false;
  try { reduit = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  return prefs.autoplay && !prefs.dataEco && !document.hidden && !reduit;
}

function _clicLecturePublique(e) {
  lireVideoPubliqueBouton(e.currentTarget, e);
}

// Chaque appel se limite aux commandes du lecteur rendu. Les bobines ont leur
// propre liaison. La fonction nommée évite le double clic au réaffichage.
function lierLecteursPublication(racine) {
  racine.querySelectorAll("[data-video-public-shell] > button[data-video-public-play]").forEach(function (b) {
    b.addEventListener("click", _clicLecturePublique);
  });
}

function boutonVideoPubliqueHTML() {
  return '<button type="button" data-video-public-play aria-label="Lire la vidéo" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:4;min-width:48px;min-height:48px;border:1px solid #fff8;border-radius:999px;padding:12px 18px;background:#111c;color:#fff;cursor:pointer;">▶ Lire</button>';
}

function videoPubliqueBouton(video, visible) {
  var shell = video && video.closest('[data-video-public-shell],.reel-item,#storyCard');
  var bouton = shell && shell.querySelector('[data-video-public-play]');
  if (bouton) bouton.hidden = !visible;
}

function lancerVideoPublique(video, volontaire) {
  if (!video || (!volontaire && !videoPubliqueAutoplay())) return Promise.resolve(false);
  var brutProtege = video.getAttribute("data-video-public-src") || "";
  var protege = passioMediaProteges.route(brutProtege);
  if (!protege && /media\.passio\.invalid/i.test(brutProtege)) return Promise.resolve(false);
  if (passioMediaProteges.local(protege || "") && !passioMediaProteges.pret(video)) return passioMediaProteges.jouer(video, protege, volontaire);
  if (volontaire) video.dataset.videoPublicVolontaire = "1";
  var src = video.getAttribute("data-video-public-src");
  if (src && !video.getAttribute("src")) video.src = src;
  var lecture = String((Number(video.dataset.videoPublicLecture) || 0) + 1);
  video.dataset.videoPublicLecture = lecture;
  var tentative;
  try { tentative = video.play(); } catch (e) { videoPubliqueBouton(video, true); return Promise.resolve(false); }
  return Promise.resolve(tentative).then(function () {
    // play() peut se résoudre APRÈS changement d'écran/arrière-plan : ne pas
    // masquer la porte de reprise d'une vidéo qui vient d'être arrêtée.
    if (video.dataset.videoPublicLecture !== lecture || !video.hasAttribute("src")) return false;
    videoPubliqueBouton(video, false);
    // LOT-26 (FIL-C21) : les commandes natives n'apparaissent qu'une fois la
    // lecture lancée — avant, « ▶ Lire » et la barre native se superposaient.
    // ⚠️ Pas dans les lecteurs de bobines et de stories (2026-11-27) : ils ont LEURS
    // commandes (toucher = pause, bouton son, zones de la story). La barre native y
    // CAPTAIT les touchers — tracé : sur une bobine en lecture, aucun `click`
    // n'atteignait plus la page, donc ni la pause au toucher (BOB-C06) ni le
    // double toucher « j'aime » ne répondaient au centre de la vidéo.
    try { if (video.hasAttribute("data-video-public-src") && !video.closest(".reel-item, #storyCard")) video.controls = true; } catch (e) {}
    return true;
  }, function () {
    // Un navigateur peut refuser la lecture auto sonore. Garder une vraie porte
    // de lecture plutôt que contourner le choix de l'utilisateur en boucle.
    videoPubliqueBouton(video, true);
    return false;
  });
}

function lireVideoPubliqueBouton(bouton, evenement) {
  if (evenement) evenement.stopPropagation();
  var shell = bouton && bouton.closest('[data-video-public-shell],.reel-item,#storyCard');
  var video = shell && shell.querySelector('video[data-video-public-src]');
  return lancerVideoPublique(video, true);
}

function arreterVideoPublique(video) {
  if (!video) return;
  passioMediaProteges.arreterLecture(video);
  video.dataset.videoPublicLecture = String((Number(video.dataset.videoPublicLecture) || 0) + 1);
  try { video.pause(); } catch (e) {}
  delete video.dataset.videoPublicVolontaire;
  if (video.hasAttribute("src")) {
    video.removeAttribute("src");
    try { video.load(); } catch (e) {}
  }
  videoPubliqueBouton(video, true);
}

function arreterVideosPubliquesHorsEcran() {
  document.querySelectorAll('.screen:not(.active) video[data-video-public-src]').forEach(arreterVideoPublique);
}

function videoPubliqueHTML(src) {
  return '<div class="post-media" data-video-public-shell style="position:relative;min-height:220px;background:#000;">' +
    '<video data-video-public-src="' + safeUrlAttr(src) + '" playsinline preload="none" style="width:100%;min-height:220px;display:block;background:#000;max-height:560px;"></video>' +
    boutonVideoPubliqueHTML() + '</div>';
}

// LOT-14 (audit UX/UI du 2026-11-10, BOB-C05) : une bobine vidéo SANS poster
// montre une image de sa vidéo (`preload=metadata`, `#t=0.5` : la première
// image, jamais une lecture), au lieu d'un aplat violet identique pour toutes.
// En économie de données, on garde l'aplat : pas un octet de vidéo pour un aperçu.
function miniatureVideoPubliqueHTML(poster, video) {
  var eco = false;
  try { eco = preferencesVideoPublique().dataEco; } catch (e) {}
  var brut = (!poster && video && !eco) ? String(video).split("#")[0] : "";
  // Sans poster protege, garder l'aplat : aucun GET natif pour extraire une frame.
  if(passioMediaProteges.parser(brut)||passioMediaProteges.local(brut))brut="";
  if (brut && safeUrlAttr(brut) !== "#") {
    var apercuVideo = brut + "#t=0.5";
    return '<video class="miniature-video" src="' + safeUrlAttr(apercuVideo) + '" preload="metadata" muted playsinline tabindex="-1" aria-label="Aperçu de la bobine" style="width:100%;height:100%;object-fit:cover;pointer-events:none;background:#2e1065;"></video>';
  }
  return poster
    ? '<img loading="lazy" decoding="async" ' + passioMediaProteges.attributImage(poster) + '="' + safeUrlAttr(poster) + '" alt="Aperçu de la bobine" style="width:100%;height:100%;object-fit:cover;"/>'
    : '<div aria-label="Bobine vidéo" style="width:100%;height:100%;background:linear-gradient(135deg,#4c1d95,#7c3aed);display:flex;align-items:center;justify-content:center;color:#fff;font-size:28px;">▶</div>';
}

document.addEventListener("visibilitychange", function () {
  if (!document.hidden) return;
  document.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
});

function openContentSettings() {
  var cfg = getCurrentConfig();
  // LOT-17 (audit UX/UI du 2026-11-10, TRA-C07) : « Afficher contenu sensible »
  // et « Langue » étaient écrits et lus NULLE PART (l'interface n'existe qu'en
  // français) — retirés. Restent les deux réglages branchés (lus par
  // `preferencesVideoPublique`), sous un nom qui dit ce qu'ils règlent.
  var content = Object.assign({}, cfg.content || {}, preferencesVideoPublique());
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Vidéos et données</div>\
    <label style="display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--border);"><span style="font-size:13px;">Lecture auto des vidéos</span><input type="checkbox" id="contentAutoplay" ' + (content.autoplay ? 'checked' : '') + ' style="width:20px;height:20px;accent-color:var(--accent);"></label>\
    <label style="display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--border);"><span style="font-size:13px;">Mode économie de données</span><input type="checkbox" id="contentDataEco" ' + (content.dataEco ? 'checked' : '') + ' style="width:20px;height:20px;accent-color:var(--accent);"></label>\
    <button class="btn primary block" data-commande-parametres="' + jeton + '-sauvegarder" style="margin-top:14px;">Sauvegarder</button>\
  ');
  _lierCommandesParametres(jeton, { sauvegarder: function () { saveContentSettings(); } });
}
function saveContentSettings() {
  var cfg = getCurrentConfig();
  cfg.content = { autoplay: document.getElementById("contentAutoplay").checked, dataEco: document.getElementById("contentDataEco").checked };
  saveConfig(cfg);
  if (!videoPubliqueAutoplay()) document.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
  closeModal(); toast("Préférences de contenu mises à jour");
}

// ⚠️ « BIEN-ÊTRE DIGITAL » RETIRÉ (LOT-7, audit UX/UI du 2026-11-10, TRA-C05).
// Temps d'écran, limite quotidienne, code parental et mode pause ne faisaient
// rien : `passio_usage_min` n'était écrit nulle part (compteur toujours à 0),
// `passio_limit_sec` n'était lu que par l'écran lui-même (aucune coupure), et
// « Mode pause » n'affichait qu'un toast. Une personne, ou un parent, croyait
// avoir limité l'usage. Ne revient qu'avec un effet RÉEL (ex. une pause qui
// suspend les notifications poussées), visible dans le panneau.

// LOT-17 (audit UX/UI du 2026-11-10, TRA-C25) : la version affichée est celle
// qui TOURNE (identifiant du build et commit, `window.PASSIO_RELEASE` posé par
// le build) — on peut enfin la citer en écrivant au support ; le logo de l'app
// remplace l'emoji.
function versionAffichee() {
  var r = window.PASSIO_RELEASE || null;
  if (!r || (!r.buildId && !r.commit)) return "Version de développement";
  return "Version " + String(r.buildId || "").slice(0, 12) + (r.commit ? " · " + String(r.commit).slice(0, 8) : "");
}
function openAbout() {
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div style="text-align:center;margin-bottom:16px;">\
      <img src="icon-192.png" alt="" width="56" height="56" style="border-radius:14px;margin-bottom:8px;"/>\
      <div class="modal-title" style="font-weight:900;font-size:22px;color:var(--text);">PASSIO</div>\
      <div class="a-propos-version" style="font-size:12px;color:var(--muted);margin-top:4px;">' + escapeHtml(versionAffichee()) + '</div>\
    </div>\
    <div style="font-size:13px;color:var(--text);line-height:1.6;margin-bottom:14px;">Le premier réseau social pensé pour tes passions. Crée, partage, rencontre — autour de ce qui t\'anime vraiment.</div>\
    <div style="font-size:11px;color:var(--muted);line-height:1.5;">\
      ' + (_editeurParticulier() ? '' : _editeurNomPro() + '<br>') + '\
      ' + escapeHtml(PASSIO_EDITEUR.email) + '<br>\
      ' + escapeHtml(PASSIO_EDITEUR.site) + '<br><br>\
      Fondé avec ❤️ par des passionnés.\
    </div>\
    <div style="display:flex;gap:8px;margin-top:14px;">\
      <button class="btn block" data-commande-parametres="' + jeton + '-mentions" style="flex:1;">Mentions légales</button>\
      <button class="btn primary block" data-commande-parametres="' + jeton + '-fermer" style="flex:1;">Fermer</button>\
    </div>\
  ');
  _lierCommandesParametres(jeton, {
    mentions: function () { openLegalNotice(); },
    fermer: function () { closeModal(); }
  });
}

function openLogoutConfirm() {
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Se déconnecter ?</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:16px;">Tu garderas ton compte et ton contenu. Tu pourras te reconnecter à tout moment.</p>\
    <div style="display:flex;gap:8px;">\
      <button class="btn ghost" data-commande-parametres="' + jeton + '-annuler" style="flex:1;">Annuler</button>\
      <button class="btn primary" data-commande-parametres="' + jeton + '-deconnecter" style="flex:1;background:#ef4444;">Se déconnecter</button>\
    </div>\
  ');
  _lierCommandesParametres(jeton, {
    annuler: function () { closeModal(); },
    deconnecter: function () { closeModal(); doLogout("signin"); }
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   🔑 SE CONNECTER À UN COMPTE EXISTANT / CHANGER DE COMPTE  (2026-09-02)
   ───────────────────────────────────────────────────────────────────────────
   Le parcours de première visite (`js/first-run.js`, actif par défaut) fait
   entrer un appareil SANS compte directement dans le fil : plus de landing,
   donc plus de formulaire de connexion à l'écran. Le seul chemin vers ce
   formulaire était le gate d'action engageante (« J'ai déjà un compte »), qu'il
   faut déclencher par un like ou un commentaire — introuvable pour qui veut
   simplement retrouver SON compte.

   ⚠️ ET LA DÉCONNEXION NE SERT PAS DE SORTIE DE SECOURS, elle aggrave le
   piège : `purgeAccountScopedData` efface `STATE_KEY` et `passio_uid`, donc au
   rechargement `compteExistant()` rend `false` et l'appareil retombe dans le
   parcours invité — sans jamais montrer l'écran de connexion. D'où l'INTENTION
   ci-dessous, posée APRÈS la purge (elle survit donc au nettoyage) sur une clé
   d'APPAREIL délibérément absente d'`ACCOUNT_SCOPED_KEYS`, et consommée une
   seule fois par `boot()`.
   ═══════════════════════════════════════════════════════════════════════════ */
var AUTH_INTENT_KEY = "passio_auth_intent_v1";
// ⚠️ HORODATÉE, ET C'EST INDISPENSABLE. Entre `setItem` et le rechargement il
// s'écoule 1,2 s : une application fermée, un onglet tué ou un plantage dans
// cette fenêtre laisserait la clé sur l'appareil POUR TOUJOURS, et le prochain
// démarrage — le lendemain, ou pour quelqu'un d'autre sur un appareil partagé —
// s'ouvrirait sur un mur de connexion au lieu du fil de découverte. Ce serait
// exactement le contraire de « l'application est elle-même le pitch ».
var AUTH_INTENT_TTL_MS = 10 * 60 * 1000;

function poserIntentionAuth(mode) {
  try { localStorage.setItem(AUTH_INTENT_KEY, JSON.stringify({ mode: mode || "signin", t: Date.now() })); } catch (e) {}
}

// Lit l'intention, l'EFFACE toujours, et ne rend son mode que si elle est
// encore fraîche : une clé périmée doit disparaître, pas s'appliquer.
function consommerIntentionAuth() {
  var brut = null;
  try { brut = localStorage.getItem(AUTH_INTENT_KEY); } catch (e) {}
  if (!brut) return null;
  try { localStorage.removeItem(AUTH_INTENT_KEY); } catch (e) {}
  var o = null;
  try { o = JSON.parse(brut); } catch (e) { o = null; }
  if (!o || typeof o !== "object" || typeof o.t !== "number") return null;
  if (Date.now() - o.t > AUTH_INTENT_TTL_MS) return null;
  return o.mode === "signup" ? "signup" : "signin";
}
window.poserIntentionAuth = poserIntentionAuth;
window.consommerIntentionAuth = consommerIntentionAuth;

/* Ouvre le formulaire d'authentification, où qu'on se trouve dans l'app.
   Renvoie `false` si le balisage d'onboarding est absent — l'appelant garde
   alors la main plutôt que de laisser l'écran dans un état intermédiaire. */
// `ctx` (facultatif, 2026-11-20) : la porte qui ouvre l'écran, telle que la
// télémétrie et le retour (`prefs().retour.action`) la retiennent. Sans lui,
// une connexion vaut « J'ai déjà un compte » (`deja_compte`) : une ouverture
// AUTOMATIQUE (lien refusé) se compterait comme un clic sur cette porte.
function openAuthScreen(mode, ctx) {
  var onb = document.getElementById("onboarding");
  if (!onb) return false;
  try { closeModal(); } catch (e) {}
  var panel = document.getElementById("devPanel");
  if (panel) panel.classList.remove("active");
  var landing = document.getElementById("landing");
  if (landing) landing.classList.remove("active");

  // ⚠️ UN SEUL MOTEUR D'OUVERTURE. `ouvrirAuth` (first-run.js) connaît déjà
  // l'étape « splash », la remise à zéro d'`onbStepIdx` et la porte de sortie :
  // le jour où le formulaire déménage, il n'y a qu'UN endroit à corriger. Le
  // repli ci-dessous ne sert que si le module n'est pas chargé.
  try {
    if (window.PassioFirstRun) {
      if (mode === "signup" && PassioFirstRun.allerInscription) PassioFirstRun.allerInscription(ctx || "");
      else if (PassioFirstRun.allerConnexion) PassioFirstRun.allerConnexion(ctx || "deja_compte");
      if (onb.classList.contains("active")) return true;
    }
  } catch (e) { if (typeof diagLog === "function") diagLog("openAuthScreen (module) : " + e); }

  onb.classList.add("active");
  // ⚠️ LE FORMULAIRE VIT SUR L'ÉTAPE « splash », PAS SUR « auth » : cette
  // dernière existe encore dans le balisage mais porte `display:none!important`
  // — l'ouvrir afficherait un écran VIDE, sans la moindre erreur. Et
  // `onbStepIdx` doit repartir de 0, sinon le `onbNext()` d'une inscription
  // réussie sauterait l'âge ou le prénom.
  onbStepIdx = 0;
  // ⚠️ CATCH QUI RAPPORTE, ET QUI RENONCE. Avaler l'erreur en rendant `true`
  // laisserait `#onboarding` actif SANS aucune `.onb-step.active` : un écran
  // vide, sans message en console, et l'application inatteignable. On rend
  // `false` pour que l'appelant (`boot()`) reprenne son chemin normal.
  try {
    showOnbStep("splash");
  } catch (e) {
    if (typeof diagLog === "function") diagLog("openAuthScreen : showOnbStep a échoué — " + e);
    onb.classList.remove("active");
    return false;
  }
  try { switchAuthTab(mode === "signup" ? "signup" : "signin"); }
  catch (e) { if (typeof diagLog === "function") diagLog("openAuthScreen : switchAuthTab — " + e); }
  // Porte de sortie : l'onboarding est un écran plein SANS retour. En mode
  // invité, first-run.js sait poser son « ← Continuer à explorer » ; sans elle,
  // quelqu'un qui change d'avis est enfermé dans le formulaire.
  try {
    if (window.PassioFirstRun && PassioFirstRun.actif() && PassioFirstRun.poserSortieExploration) {
      PassioFirstRun.poserSortieExploration();
    }
  } catch (e) {}
  return true;
}
window.openAuthScreen = openAuthScreen;

// ── UN LIEN REÇU PAR E-MAIL QUI N'OUVRE RIEN DIT POURQUOI (2026-11-20) ──────
//
// Parcours du nouvel inscrit. Un lien de confirmation (ou de nouveau mot de
// passe) périmé, DÉJÀ UTILISÉ — un antivirus de messagerie qui le
// « prévisite » suffit — ou refusé revient avec
// `#error=access_denied&error_code=otp_expired&error_description=…` (ou en
// paramètres de requête). Rien ne le lisait : la personne qui venait de créer
// son compte retombait sur le fil, en visiteur, sans un mot — exactement le
// refus sans sortie que la règle du 17/09 interdit. Mesuré en production le
// 20/11 : 2 inscriptions par e-mail sur 10 jamais confirmées, aucun renvoi
// demandé.
//
// ⚠️ AUCUNE DURÉE ÉCRITE : la validité d'un lien est un réglage serveur
// (`mailer_otp_exp`) qui peut changer sans que ce texte le sache.
// ⚠️ LE CODE NE VOYAGE QUE DANS UNE LISTE FERMÉE : il vient de l'adresse, donc de
// n'importe qui. Une simple forme (`[a-z0-9_]`) laissait passer
// `jean_dupont_0612345678` jusqu'au pilotage (contre-revue du lot) — une
// cardinalité libre, et une donnée personnelle injectable par un lien forgé.
const CODES_REFUS_LIEN_AUTH = ["otp_expired", "access_denied", "flow_state_expired", "flow_state_not_found",
  "bad_code_verifier", "bad_oauth_state", "bad_oauth_callback", "email_not_confirmed",
  "provider_email_needs_verification", "signup_disabled", "user_banned", "server_error", "unexpected_failure"];
function lireRefusLienAuth() {
  var sources = [];
  try { sources.push(String(window.location.hash || "").replace(/^#/, "")); } catch (e) {}
  try { sources.push(String(window.location.search || "").replace(/^\?/, "")); } catch (e) {}
  for (var i = 0; i < sources.length; i++) {
    var brut = sources[i];
    if (!brut || brut.indexOf("error") === -1) continue;
    var p;
    try { p = new URLSearchParams(brut); } catch (e) { continue; }
    var code = p.get("error_code") || "";
    var err = p.get("error") || "";
    // Une réponse d'Auth porte `error_code`, ou `error` ET sa description :
    // un fragment qui ne fait que contenir le mot « error » n'en est pas une.
    if (!code && !(err && p.get("error_description"))) continue;
    var c = String(code || err).toLowerCase();
    return { code: CODES_REFUS_LIEN_AUTH.indexOf(c) !== -1 ? c : "autre" };
  }
  return null;
}

// Retire la réponse d'Auth de l'adresse : un rechargement ne doit pas la
// rejouer, et un partage de l'adresse ne doit pas l'emporter.
function nettoyerRefusLienAuth() {
  try {
    var u = new URL(window.location.href);
    ["error", "error_code", "error_description"].forEach(function (k) { u.searchParams.delete(k); });
    if (/(^|[#&])(error|error_code|error_description)=/.test(u.hash || "")) u.hash = "";
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  } catch (e) {}
}

// Ouvre la connexion avec l'explication et les sorties sous les yeux.
//
// ⚠️ LE TEXTE NE PRÉSUME RIEN DE L'ÉTAT DU COMPTE (contre-revue du lot). La même
// adresse de retour sert à la confirmation, au nouveau mot de passe ET à
// Google : un lien refusé peut venir d'une confirmation périmée (le compte
// attend), d'une confirmation déjà consommée par un antivirus de messagerie (le
// compte est CONFIRMÉ), ou d'un lien de nouveau mot de passe (la connexion est
// impossible). Le message nomme donc les trois sorties, et le texte fixe de
// `#authResendTop` (« Ton compte attend… ») est tu (`sansAdresse`).
// ⚠️ GOOGLE A SON PROPRE MESSAGE : un retour annulé ou refusé n'est pas un lien
// d'e-mail, et le drapeau `passio_oauth_pending`, sinon jamais retiré sur ce
// chemin, est consommé ici.
function montrerRefusLienAuth(refus) {
  if (!refus) return false;
  let google = false;
  try { google = !!localStorage.getItem("passio_oauth_pending"); if (google) localStorage.removeItem("passio_oauth_pending"); } catch (e) {}
  try { window.tel && tel.action("auth_link_refused", { rc: refus.code, voie: google ? "google" : "lien" }); } catch (e) {}
  if (!openAuthScreen("signin", "lien_refuse")) return false;
  if (google) {
    _showAuthMsg("La connexion avec Google n'a pas abouti. Réessaie avec le bouton Google ci-dessous, ou utilise ton adresse e-mail.", "error");
    return true;
  }
  _showAuthMsg("Ce lien n'ouvre plus rien : un lien reçu par e-mail ne sert qu'une fois, et pas indéfiniment. Adresse déjà confirmée ? Connecte-toi ci-dessous. Lien de nouveau mot de passe ? Touche « Mot de passe oublié ? » sous le bouton de connexion. Adresse jamais confirmée ? Entre ton e-mail et renvoie-toi un lien.", "error");
  _showResendConfirmation("", true);
  return true;
}
window.lireRefusLienAuth = lireRefusLienAuth;
window.nettoyerRefusLienAuth = nettoyerRefusLienAuth;
window.montrerRefusLienAuth = montrerRefusLienAuth;

/* Entrée « Compte » du panneau Paramètres. Deux situations, un seul bouton :
   • visiteur sans compte  → rien à déconnecter, on ouvre la connexion ;
   • compte connecté       → confirmation, puis déconnexion AVEC intention de
                             reconnexion (l'écran de connexion s'ouvre après le
                             rechargement). */
function openAccountSwitch() {
  // ⚠️ Fermé ICI, pas seulement par le `onclick` du bouton : tout appel
  // programmatique laisserait sinon le panneau Paramètres par-dessus l'écran
  // d'authentification.
  var panneau = document.getElementById("devPanel");
  if (panneau) panneau.classList.remove("active");
  var visiteur = false;
  try { visiteur = !!(window.PassioFirstRun && PassioFirstRun.estVisiteur()); } catch (e) {}
  if (visiteur) {
    // Aucun compte sur cet appareil : rien à déconnecter, on ouvre le
    // formulaire EXISTANT (aucun second système d'auth).
    openAuthScreen("signin");
    return;
  }
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Se connecter avec un autre compte</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:16px;">Tu vas être déconnecté de ce compte, puis l\'écran de connexion s\'ouvrira. Ce compte et tout son contenu restent intacts — tu pourras y revenir quand tu veux.</p>\
    <div style="display:flex;gap:8px;">\
      <button class="btn ghost" data-commande-parametres="' + jeton + '-annuler" style="flex:1;">Annuler</button>\
      <button class="btn primary" data-commande-parametres="' + jeton + '-continuer" style="flex:1;">Continuer</button>\
    </div>\
  ');
  _lierCommandesParametres(jeton, {
    annuler: function () { closeModal(); },
    continuer: function () { closeModal(); doLogout("signin"); }
  });
}
window.openAccountSwitch = openAccountSwitch;

// Caches persistants LIÉS AU COMPTE (jamais au device). Ils DOIVENT être purgés
// à la déconnexion, sinon le compte suivant connecté DANS LE MÊME NAVIGATEUR
// hérite des données du précédent : conversations privées (localStorage + IndexedDB),
// profil de config, historique IA, brouillon de vlog… (fuite d'isolation inter-comptes
// corrigée le 2026-08-12). On NE touche PAS aux clés device/consentement
// (passio_gate_v1 — session ET appareil depuis le 2026-09-10, passio_telemetry opt-out, passio_realtime_* flags
// de test, passio_parental_code) qui n'appartiennent pas à un compte.
var ACCOUNT_SCOPED_KEYS = [
  STATE_KEY,                 // profils, posts perso, notifications, likes…
  "passio_uid",              // id (anonyme) du compte courant
  "passio_conversations_v1", // messagerie (vocaux base64 inclus) — cache localStorage
  "passio_config",           // config de profil
  "passio_ai_history",       // historique de l'assistant IA
  "passio_vlog_draft_v1",    // brouillon de publication
  "passio_oauth_pending",    // jeton transitoire de retour OAuth
  // Sa jumelle : l'accord aux CGU donné AVANT le départ vers Google, en attente
  // d'être posé sur le compte au retour. Transitoire comme elle, et de compte —
  // un accord en attente ne doit pas survivre au changement de compte.
  "passio_oauth_cgu",        // consentement en attente de pose (retour OAuth)
  // Ajoutés le 2026-08-14 après inventaire exhaustif des clés réellement écrites
  // par l'application : ces quatre-là portent du CONTENU de compte et survivaient
  // à la déconnexion.
  "passio_cdv_lives",        // carnets de voyage (étapes, photos) — vrai contenu
  "passio_cdv_geo_v1",       // cache de géocodage des lieux visités — données de lieu
  "passio_passion_requests", // demandes de passion faites par la personne
  "passio_event_reminded",   // événements pour lesquels un rappel a été posé
  "passio_conv_deleted_v1",  // journal des suppressions de conversations/messages (ADR-008)
  // Ajoutées le 2026-09-14 (AUTH-06) : les files d'attente hors-ligne portent
  // du TEXTE de compte — un message privé, un commentaire — et survivaient à la
  // déconnexion, lisibles par le compte suivant. Elles portent désormais aussi
  // leur propriétaire (`owner` / `uid`) et le rejeu le vérifie : la purge est
  // la première ceinture, le filtre au rejeu la seconde.
  "passio_outbox_v1",        // file des messages en attente d'envoi
  "passio_cmt_outbox_v1",    // file des commentaires en attente d'envoi
  // Ajoutée le 2026-11-07 : les pièces jointes dont le DÉPÔT attend le réseau
  // (app-09, `_pjFileVider`). Elle ne porte que des identifiants et son `owner`,
  // mais elle désigne des messages du compte, dont la copie locale part avec lui.
  "passio_pj_outbox_v1",     // file des dépôts de pièces jointes en attente
  // Ajoutée le 2026-11-13 : la preuve qu'une session de CE compte a fini en cours
  // de route (`_marquerSessionExpiree`, plus haut). Elle part avec le compte.
  CLE_SESSION_EXPIREE,       // "passio_session_expiree_v1"
  // Récap de la semaine RETIRÉ le 2026-11-14 : la clé reste ici pour que la marque
  // laissée sur les appareils parte encore avec le compte.
  "passio_recap_semaine_v1",
  // Ajoutée le 2026-10-23 : les dernières villes choisies dans « Rencontrer »
  // (app-07, `irlVillesRecentes`). Une donnée de LIEU de la personne.
  "passio_irl_villes_recentes_v1",
  // Ajoutée le 2026-11-28 (sujet 123) : la ville de référence choisie à la main
  // (app-07, `_irlVilleEcrire`). Elle porte aussi son propriétaire.
  "passio_irl_ville_reference_v1",
  // Ajoutées le 2026-11-06 (audit) : encore des lieux cherchés et des choix de la
  // personne, restés lisibles sur l'appareil après la déconnexion.
  "passio_geo_cache_v1",        // adresses géocodées (app-07)
  "passio_passions_demandes",   // passions demandées (passions-flat)
  "passio_passions_recentes",   // passions récemment choisies (passions-flat)
  "passio_rappels_proposes_v1", // rappels déjà proposés (app-07)
  //   passio_post_delete_outbox_v1 — PAS ici, délibérément : elle ne porte que
  //     des identifiants (aucun texte), porte déjà le compte (`uid`, filtré au
  //     rejeu), et son rôle est de finir une suppression pour les AUTRES comptes
  //     au retour de son auteur — la purger perdrait ce rattrapage.
  // ⚠️ NE PAS ajouter ici, et c'est délibéré :
  //   passio_parental_code / passio_limit_sec — le contrôle parental est posé sur
  //     l'APPAREIL par un parent ; le purger à la déconnexion offrirait à l'enfant
  //     un contournement en un clic.
  //   passio_device_id, passio_telemetry, passio_pwa_*, passio_logo_variant,
  //     passio_debug — propres à l'appareil, sans lien avec un compte.
  //   passio_trafic — « appareil de l'équipe » (`?equipe=1`, telemetry.js) :
  //     c'est le TÉLÉPHONE qu'on sort des chiffres d'audience, quel que soit le
  //     compte qui s'y connecte ensuite.
  //   passio_auth_intent_v1 — l'intention de reconnexion, posée APRÈS cette
  //     purge par `doLogout` et consommée par `boot()`. L'ajouter ici
  //     refermerait le piège qu'elle ouvre : la déconnexion redeviendrait un
  //     aller simple vers le fil invité, sans écran de connexion.
];

// Efface TOUTE trace du compte courant côté device (localStorage + IndexedDB).
// best-effort : ne throw jamais. Renvoie une promesse résolue quand IndexedDB est vidé.
function purgeAccountScopedData() {
  passioMediaProteges.invalider();
  // ⚠️ EN PREMIER : le verrou. Tout ce qui suit serait vain si une écriture
  // survenait pendant les 1,2 s qui séparent la purge du rechargement.
  _accountPurged = true;
  _stateDirty = false;
  discardPendingStateSave();
  // ⚠️ ASTRA-21 : PÉRIMER CE QUI EST EN VOL, et pas seulement ce qui est écrit.
  // Purger la file ne suffisait pas — une réponse d'envoi partie avant la purge
  // revenait après elle et la REPEUPLAIT, avec le compte devenu courant pour
  // propriétaire. La génération rend ces continuations inopérantes.
  try { if (typeof _outboxInvaliderEnVol === "function") _outboxInvaliderEnVol(); } catch (e) {}
  // L'identité aussi : les fonctions d'écriture testent `!MY_UID` et s'abstiennent.
  try { MY_UID = null; window.MY_UID = null; } catch (e) {}
  try { passioParticipation(); } catch (_) {}
  try { if (typeof retirerAvisLectureSorties === "function") retirerAvisLectureSorties(); } catch (_) {}
  // Caches en mémoire : le rechargement les emporte, mais il peut échouer ou tarder.
  try { if (typeof _clearProfileCache === "function") _clearProfileCache(); } catch (e) {}
  // ⚠️ Le cache « ligne profiles assurée » est indexé par UID, donc un changement
  // d'utilisateur le manque naturellement. On le vide quand même à la purge :
  // laisser un UID marqué assuré après une déconnexion ferait sauter l'insert
  // du compte suivant si les identifiants venaient à se recouvrir.
  try { if (typeof _resetProfilAssure === "function") _resetProfilAssure(); } catch (e) {}
  try { ACCOUNT_SCOPED_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
  // ⚠️ Les files de sauvegarde en attente sont suffixées par compte : elles ne
  // peuvent donc pas figurer en dur dans la liste ci-dessus. Chacune contient le
  // blob d'état COMPLET (profils, notifications, likes…) — le laisser sur
  // l'appareil après une déconnexion, c'est le laisser lisible par le compte
  // suivant. doLogout pousse déjà l'état avant de partir : il n'y a rien à
  // sauver ici, seulement quelque chose à ne pas abandonner derrière soi.
  try {
    const aPurger = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(PENDING_USER_STATE_PREFIX) === 0) aPurger.push(k);
    }
    aPurger.forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
  // Les conversations ont un second store DURABLE (IndexedDB, idb-store.js) que
  // localStorage.removeItem ne touche pas : sans ça, hydrateConvsFromIDB() au boot
  // ré-injecte les messages du compte précédent chez le suivant.
  // Idem pour les BROUILLONS de story / bobine (2026-11-27) : des photos et des
  // vidéos du compte, gardées en IndexedDB — elles ne doivent pas attendre le suivant.
  var _purgesDurables = [];
  try { if (typeof idbConvClear === "function") _purgesDurables.push(Promise.resolve(idbConvClear()).catch(function () {})); } catch (e) {}
  try { if (typeof idbBrouillonsClear === "function") _purgesDurables.push(Promise.resolve(idbBrouillonsClear()).catch(function () {})); } catch (e) {}
  return Promise.all(_purgesDurables).then(function () {});
}
window.purgeAccountScopedData = purgeAccountScopedData;

// ══════════════════════════════════════════════════════════════════════════
// L'ÉTAT LOCAL APPARTIENT À UN COMPTE, JAMAIS À L'APPAREIL  (2026-09-02)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin, après essai réel : « j'étais dans l'app sans compte
// pour découvrir, j'ai mis plein de passions pour voir, ensuite je me suis
// connecté à mon vrai compte et tu as mélangé les infos de la page de
// découverte avec mon compte… les infos enregistrées dans un compte doivent
// être enregistrées au compte. »
//
// ⚠️ CE N'ÉTAIT PAS UNE FUSION D'AFFICHAGE : L'EXPLORATION ÉCRASAIT LE SERVEUR.
// Le chemin, mesuré dans le code, tenait en quatre lignes de `onbDoAuth` :
//     MY_UID = data.session.user.id;      // ① l'identité devient celle du compte
//     state.onboarded = true;             // ② l'état ANONYME devient « onboardé »
//     saveState();                        // ③ _stateDirty = true
//     window.location.reload();           // ④ pagehide → supaSaveUserStateBeacon
// Le beacon voit une identité de compte, un état onboardé et un drapeau sale :
// ses trois gardes passent, et il POSTe `_syncableState()` — c'est-à-dire l'état
// de l'EXPLORATION ANONYME — dans `user_state` du vrai compte, en
// `resolution=merge-duplicates`, donc en REMPLAÇANT la ligne. Les passions
// cochées « pour voir » devenaient celles du compte, sur tous ses appareils, et
// le rechargement les restituait ensuite comme si elles en venaient.
//
// La règle est donc antérieure à tout affichage : un état local ne part JAMAIS
// sous une identité qui n'est pas la sienne. Quand l'appareil adopte un compte
// dont l'état local ne provient pas, cet état est purgé AVANT que quoi que ce
// soit puisse l'attribuer au compte — le serveur le restituera, lui seul fait foi.
//
// ⚠️ LE DISCRIMINANT EST `passio_uid`, ET IL DOIT ÊTRE LU AVANT D'ÊTRE RÉÉCRIT.
// Les deux points d'entrée (`onbDoAuth` et `boot`) écrivaient l'identifiant du
// compte dans `localStorage` AVANT tout le reste : lu après, il aurait toujours
// dit « c'est déjà le sien ». `getMyUserId` fabrique par ailleurs un placeholder
// local `u_xxxxxxxx` pour tout le monde — un appareil qui explore en porte donc
// un, et il ne prouve aucun compte (même piège que `MY_UID`, cf. first-run.js).
// Seul un uuid Supabase compte.
//
// ⚠️ ELLE NE TOURNE PAS EN BOUCLE. `purgeAccountScopedData` retire `passio_uid`
// de la liste des clés purgées : on le RÉÉCRIT donc aussitôt avec l'identifiant
// du compte adopté. Sans cette ligne, le rechargement retrouverait un appareil
// « sans compte connu », re-purgerait, rechargerait — indéfiniment.
//
// ⚠️ ELLE NE PURGE PAS UN RETOUR SUR SON PROPRE COMPTE : même identifiant ⇒
// rien à faire. Un utilisateur dont la session a expiré et qui se reconnecte
// garde ses écritures locales pas encore synchronisées.
//
// L'appelant RECHARGE la page : `_accountPurged` reste levé (il fige le beacon,
// la file et la synchronisation débouncée), donc plus aucune écriture ne peut
// partir sous la nouvelle identité avec l'ancien état.
const RE_UID_COMPTE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ⚠️⚠️ LE DISCRIMINANT EST UN INSTANTANÉ PRIS AU CHARGEMENT, PAS UNE RELECTURE.
// C'est LA correction du 2026-09-02 (revue adversariale, constat bloquant), et
// sans elle tout ce qui précède ne sert à rien sur le chemin le plus courant.
//
// Trois points du code écrivent `localStorage.passio_uid` : `getMyUserId`
// (placeholder au chargement), `onbDoAuth`, et le handler `onAuthStateChange`
// (app-08). Or supabase-js NOTIFIE SES ABONNÉS PENDANT `signInWithPassword`,
// avant d'en résoudre la promesse — le dépôt le documente lui-même (« le client
// tient un verrou auth pendant l'émission de l'événement »). Donc, sur le
// parcours réel « j'explore sans compte → J'ai déjà un compte » :
//     ① le visiteur se connecte ;
//     ② `onAuthStateChange` reçoit SIGNED_IN et écrit `passio_uid = <uuid>` ;
//     ③ la promesse de `signInWithPassword` résout ENFIN ;
//     ④ `adopterCompteConnecte` relit `passio_uid`… et y trouve l'uuid.
// La garde concluait « l'état local est déjà le sien », ne purgeait RIEN, et le
// beacon de `pagehide` repartait avec l'état anonyme : le défaut d'origine,
// intact, sur le chemin exact qui l'avait fait remonter.
//
// L'instantané est pris à l'ÉVALUATION de ce fichier — avant `getMyUserId`
// (app-08, chargé après), donc avant tout événement d'auth, donc hors d'atteinte
// des trois écrivains. Il répond à la seule question qui compte : « à quelle
// identité appartenait l'état local quand cette page s'est ouverte ? »
let _uidProprietaireEtat = null;
try { _uidProprietaireEtat = localStorage.getItem("passio_uid"); } catch (e) {}

async function adopterCompteConnecte(uidCompte) {
  if (typeof uidCompte !== "string" || !RE_UID_COMPTE.test(uidCompte)) return false;
  if (_uidProprietaireEtat === uidCompte) return false;   // l'état local est DÉJÀ le sien
  // ⚠️ ON NE PURGE QUE SI L'ON PEUT MÉMORISER LE COMPTE ADOPTÉ. Sans
  // `localStorage` utilisable (navigation privée stricte, stockage refusé),
  // l'écriture finale échouerait en silence, `passio_uid` resterait vide, et le
  // démarrage suivant re-purgerait puis rechargerait — une boucle de
  // rechargement infinie, très au-dessus du défaut qu'on corrige.
  //
  // ⚠️ LA SONDE D'ÉCRITURE EST UNE CLÉ JETABLE, PAS `passio_uid` (constat majeur
  // de la même revue). Sonder avec la clé qu'on garde ouvrait une fenêtre —
  // entre la sonde et la purge — où l'appareil « connaissait » le compte tout en
  // portant encore l'état anonyme : l'exact contraire de l'invariant. Une
  // interruption là (onglet fermé, plantage) laissait la garde désarmée À VIE,
  // puisque le démarrage suivant lisait `passio_uid` = compte. La clé jetable
  // prouve la même chose sans jamais mentir sur la propriété de l'état.
  let memorise = false;
  try {
    const sonde = "passio_probe_ecriture";
    localStorage.setItem(sonde, "1");
    memorise = (localStorage.getItem(sonde) === "1");
    localStorage.removeItem(sonde);
  } catch (e) {}
  if (!memorise) return false;
  try { if (typeof diagLog === "function") diagLog("adoption_compte purge_etat_anonyme"); } catch (e) {}
  // ⚠️ ARMÉ AVANT LA PURGE, et volontairement : à partir de l'instant où l'état
  // local peut être vide, plus rien ne doit pouvoir le pousser dans `user_state`
  // tant que le compte n'a pas été RELU. `purgeAccountScopedData` ne touche pas
  // cette clé (elle n'est pas dans `ACCOUNT_SCOPED_KEYS`), et c'est nécessaire :
  // elle doit survivre au rechargement que l'appelant déclenche.
  _exigerRestaurationAvantEcriture(uidCompte);
  try { await purgeAccountScopedData(); } catch (e) {}
  // ⚠️ ÉCRIT UNE SEULE FOIS, ET APRÈS LA PURGE (qui retire `passio_uid`) : c'est
  // ce qui ferme la boucle purge → rechargement → purge, sans jamais laisser
  // l'appareil affirmer qu'il possède un état qu'il n'a pas encore purgé.
  _uidProprietaireEtat = uidCompte;   // l'instantané suit, sinon un second appel dans la même page re-purgerait
  try { localStorage.setItem("passio_uid", uidCompte); } catch (e) {}
  return true;
}
window.adopterCompteConnecte = adopterCompteConnecte;

// L'ÉTAT LOCAL DEVIENT DÉLIBÉRÉMENT CELUI DE CE COMPTE — sans rien purger.
//
// ⚠️ LA CONTREPARTIE INDISPENSABLE D'`adopterCompteConnecte`. Il existe des
// chemins où l'état local DOIT suivre l'identité qui vient d'être créée : une
// inscription qui rend une session, et `onbSkipAuth` (session anonyme). Là,
// l'état local porte l'onboarding qu'on vient de saisir — âge, prénom,
// passions — et il appartient bel et bien au compte qui naît. Le purger serait
// jeter le travail de la personne au milieu de son inscription.
//
// Sans cette fonction, le handler `onAuthStateChange` (app-08), qui adopte
// désormais toute session arrivant sur une page qui n'en avait pas, purgerait
// exactement ces deux chemins : `signInAnonymously` rend un VRAI uuid, donc
// différent de l'instantané, donc « un autre compte » pour la garde.
//
// Elle ne fait qu'une chose : déclarer le propriétaire. Aucune purge, aucun
// rechargement, aucune écriture serveur.
function attribuerEtatLocalAuCompte(uidCompte) {
  if (typeof uidCompte !== "string" || !RE_UID_COMPTE.test(uidCompte)) return false;
  _uidProprietaireEtat = uidCompte;
  try { localStorage.setItem("passio_uid", uidCompte); } catch (e) {}
  return true;
}
window.attribuerEtatLocalAuCompte = attribuerEtatLocalAuCompte;

/* Ferme la session CÔTÉ APPAREIL en retirant le jeton que le SDK relit au
   démarrage. À n'appeler qu'en DERNIER RECOURS, quand `supa.auth.signOut()` n'a
   pas abouti (hors ligne, jeton non révocable) : pour supabase-js, ce jeton EST
   la session, donc le laisser en place fait rouvrir le compte quitté au
   prochain démarrage — et `ACCOUNT_SCOPED_KEYS` ne le connaît pas, puisqu'il
   appartient au SDK et non à l'application.

   ⚠️ La clé est nommée d'après la RÉFÉRENCE du projet Supabase
   (`sb-<ref>-auth-token`) : on la retrouve par motif plutôt qu'en la recopiant
   en dur, pour qu'un changement de projet ne laisse pas ici une clé fantôme
   qui ne correspondrait plus à rien. Ne détruit rien côté serveur : le compte
   reste intact, seule sa session locale est fermée. */
function purgerJetonAuthLocal() {
  try {
    var aPurger = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && /^sb-.+-auth-token$/.test(k)) aPurger.push(k);
    }
    aPurger.forEach(function (k) { localStorage.removeItem(k); });
    return aPurger.length;
  } catch (e) { return 0; }
}
window.purgerJetonAuthLocal = purgerJetonAuthLocal;

// L'abonnement push de CET appareil quitte le compte avec la session (audit 2026-11-06).
// Sinon la ligne de `push_subscriptions` survit et les notifications du compte quitté
// (nom du correspondant, titre d'une activité) s'affichent sur l'écran verrouillé, y
// compris sous le compte suivant. Le navigateur se désabonne même si le serveur est
// injoignable : la ligne restante se nettoie alors au premier envoi (réponse 410).
// Borné : une déconnexion n'attend jamais le service worker ni le réseau.
async function _retirerAbonnementPush(opts) {
  opts = opts || {};
  var travail = (async function () {
    if (window.PassioPushIOS) {
      // Le retrait natif part TOUJOURS, et vite : la page se recharge juste après. L'adresse est celle
      // déjà connue ; sinon on la demande AVANT le retrait (après, l'app n'en a plus), 1,2 s au plus.
      var adresse = null;
      if (!opts.navigateurSeul) {
        adresse = window.PassioPushIOS.connue() || await Promise.race([
          window.PassioPushIOS.adresse(), new Promise(function (ok) { setTimeout(function () { ok(null); }, 1200); })]);
      }
      window.PassioPushIOS.retirer();
      if (adresse && window._supaReal && typeof supa !== "undefined" && supa && supa.from) {
        var ri = await supa.from("push_subscriptions").delete().eq("endpoint", adresse);
        if (ri && ri.error && typeof diagLog === "function") diagLog("push_retrait serveur " + ri.error.message);
      }
      return;
    }
    if (!("serviceWorker" in navigator)) return;
    var reg = await navigator.serviceWorker.getRegistration();
    var sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if (!sub) return;
    // En parallèle : un DELETE qui traîne ne doit pas empêcher le désabonnement avant le rechargement. Le SDK
    // ne lève pas sur un refus RLS : on lit `{ error }`.
    var taches = [sub.unsubscribe()];
    if (!opts.navigateurSeul && window._supaReal && typeof supa !== "undefined" && supa && supa.from) {
      taches.push(Promise.resolve(supa.from("push_subscriptions").delete().eq("endpoint", sub.endpoint)).then(function (r) {
        if (r && r.error && typeof diagLog === "function") diagLog("push_retrait serveur " + r.error.message);
      }));
    }
    var bilan = await Promise.allSettled(taches);
    bilan.forEach(function (x) { if (x.status === "rejected" && typeof diagLog === "function") diagLog("push_retrait " + (x.reason && x.reason.message)); });
  })().catch(function (e) { if (typeof diagLog === "function") diagLog("push_retrait " + (e && e.message)); });
  return Promise.race([travail, new Promise(function (ok) { setTimeout(ok, 2500); })]);
}
window._retirerAbonnementPush = _retirerAbonnementPush;

async function doLogout(intention) {
  passioMediaProteges.invalider();
  // ⚠️ AVANT `supaSaveUserState` et `signOut` : ce sont des appels réseau, et le
  // rechargement qui suit coupe ce qui est encore en vol (voir `annoncerRechargement`).
  annoncerRechargement();
  // Le DELETE a besoin du jeton : avant `signOut`.
  await _retirerAbonnementPush();
  // Flush immédiat : pousse les changements en attente (debounce 2500ms non encore
  // déclenché) vers Supabase AVANT la déconnexion. Sans ça, toute modification faite
  // dans les 2,5 s précédant le logout est perdue à la reconnexion.
  try { if (typeof supaSaveUserState === "function") await supaSaveUserState(); } catch(e) {}
  // ⚠️ LE SDK NE LÈVE PAS SUR UN REFUS : sans lire `{ error }`, une déconnexion
  // qui ÉCHOUE (hors ligne, jeton non révocable) passait pour réussie — la
  // session survivait au rechargement et la personne se retrouvait dans le
  // compte qu'elle venait de quitter, alors que tout son cache local, lui,
  // avait bien été purgé. On ferme alors la session côté appareil.
  var echecSignOut = false;
  try {
    // ⚠️ PORTÉE LOCALE (ETAT-02, audit de stabilisation du 2026-11-10). Sans argument,
    // le SDK embarqué prend `scope: "global"` et révoque TOUTES les sessions du compte :
    // se déconnecter de l'ordinateur tuait la session du téléphone. Seule la
    // suppression de compte (`doDeleteAccount`) ferme tout, et c'est voulu.
    var so = await supa.auth.signOut({ scope: "local" });
    if (so && so.error) echecSignOut = true;
  } catch(e) { echecSignOut = true; }
  if (echecSignOut) { try { purgerJetonAuthLocal(); } catch (e) {} }
  discardPendingStateSave();
  // ⚠️ Isolation inter-comptes : purge complète des caches liés au compte, y compris
  // les conversations en IndexedDB (sinon fuite de messages privés vers le compte suivant).
  try { await purgeAccountScopedData(); } catch(e) {}
  // ⚠️ APRÈS la purge, JAMAIS avant : `purgeAccountScopedData` ne connaît que les
  // clés de compte, mais un `removeItem` posé avant celle-ci serait de toute façon
  // suivi d'une écriture perdue. L'intention est une clé d'APPAREIL (absente
  // d'`ACCOUNT_SCOPED_KEYS`), consommée une seule fois par `boot()`.
  //
  // ⚠️ L'INTENTION SUIT LE PARAMÈTRE, elle n'est pas posée d'office. Une
  // déconnexion VOLONTAIRE (les deux boutons des Paramètres) demande l'écran de
  // connexion : sans ça, le rechargement repart sur un appareil « sans compte »
  // et le parcours de première visite le renvoie dans le fil invité, sans le
  // moindre formulaire. Mais tout appelant FUTUR — une suppression de compte,
  // une expiration de session — hériterait de cet écran sans l'avoir demandé :
  // `doLogout()` sans argument reste donc l'ancien comportement, à l'octet près.
  if (intention === "signin") poserIntentionAuth("signin");
  toast(intention === "signin" ? "Déconnecté — connecte-toi avec ton autre compte" : "Déconnecté — à bientôt !");
  setTimeout(() => location.reload(), 1200);
}

/* Changement de mot de passe SANS email : pour un utilisateur déjà connecté,
   via la session active (supa.auth.updateUser). L'envoi d'e-mails EST
   opérationnel depuis le branchement du SMTP (2026-08-30, docs/SETUP_SMTP_AUTH.md) ;
   ce chemin reste le plus court pour qui est déjà connecté — il évite un
   aller-retour par la boîte mail — et la seule sortie si le mail n'arrive pas.

   ⚠️ DEUX GARDES SERVEUR, ALLUMÉES LE 2026-09-13 (Supabase → Authentication →
   Sign In / Providers → Email), et ce formulaire est leur contrepartie :
   · « Require current password when updating » → `current_password` part avec
     la demande. Sans lui, UNE SESSION VOLÉE SUFFISAIT à changer le mot de passe
     et à verrouiller le compte hors de son propriétaire. Un compte SANS mot de
     passe (Google seul) en est exempté par le serveur : le champ est masqué.
   · « Secure password change » → une session de plus de 24 h reçoit
     `reauthentication_needed` : on demande alors un code par e-mail
     (`supa.auth.reauthenticate()`) et on renvoie `nonce` avec la demande.
   La récupération par lien (`_ouvrirRecuperationMotDePasse`) n'est PAS
   concernée : une session de récupération est exemptée des deux gardes côté
   serveur (GoTrue ≥ 2.189 ; prod en 2.196). */
function openChangePassword() {
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Changer mon mot de passe</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:14px;">Choisis un nouveau mot de passe (' + MOT_DE_PASSE_MIN + ' caractères minimum). Tu resteras connecté.</p>\
    <label class="field" id="cpCurrentWrap"><span>Mot de passe actuel</span>\
      <input type="password" class="input" id="cpCurrent" autocomplete="current-password" placeholder="••••••••"/></label>\
    <label class="field" style="margin-top:8px;"><span>Nouveau mot de passe</span>\
      <input type="password" class="input" id="cpNew" autocomplete="new-password" minlength="' + MOT_DE_PASSE_MIN + '" placeholder="••••••••"/></label>\
    <label class="field" style="margin-top:8px;"><span>Confirme le mot de passe</span>\
      <input type="password" class="input" id="cpConfirm" autocomplete="new-password" minlength="' + MOT_DE_PASSE_MIN + '" placeholder="••••••••"/></label>\
    <label class="field" id="cpNonceWrap" style="display:none;margin-top:8px;"><span>Code reçu par e-mail</span>\
      <input type="text" class="input" id="cpNonce" inputmode="numeric" autocomplete="one-time-code" placeholder="Code reçu par e-mail"/></label>\
    <div id="cpMsg" style="font-size:12px;min-height:16px;margin:8px 0 2px;"></div>\
    <div style="display:flex;gap:8px;margin-top:10px;">\
      <button class="btn ghost" data-commande-parametres="' + jeton + '-annuler" style="flex:1;">Annuler</button>\
      <button class="btn primary" id="cpBtn" data-commande-parametres="' + jeton + '-valider" style="flex:1;">Valider</button>\
    </div>\
  ');
  _lierCommandesParametres(jeton, {
    annuler: function () { closeModal(); },
    valider: function () { doChangePassword(); }
  });
  _cpMasquerMotDePasseActuelSiAbsent();
}

// Un compte créé par Google n'a pas de mot de passe : le serveur ne lui demande
// pas l'ancien (user.HasPassword() faux), et le lui demander à l'écran le
// bloquerait devant un champ qu'il ne peut pas remplir. La preuve est
// `app_metadata.providers` de la session : « email » = un mot de passe existe.
async function _cpMasquerMotDePasseActuelSiAbsent() {
  try {
    var gs = await supa.auth.getSession();
    var u = gs && gs.data && gs.data.session && gs.data.session.user;
    var providers = (u && u.app_metadata && u.app_metadata.providers) || [];
    if (Array.isArray(providers) && providers.length && providers.indexOf("email") === -1) {
      var w = document.getElementById("cpCurrentWrap");
      if (w) w.style.display = "none";
    }
  } catch (e) {}
}

async function doChangePassword() {
  var curEl = document.getElementById("cpCurrent");
  var curWrap = document.getElementById("cpCurrentWrap");
  var nEl = document.getElementById("cpNew");
  var cEl = document.getElementById("cpConfirm");
  var nonceWrap = document.getElementById("cpNonceWrap");
  var nonceEl = document.getElementById("cpNonce");
  var msg = document.getElementById("cpMsg");
  var btn = document.getElementById("cpBtn");
  var cur = curEl ? curEl.value : "";
  var n = nEl ? nEl.value : "";
  var c = cEl ? cEl.value : "";
  var nonce = nonceEl ? String(nonceEl.value || "").trim() : "";
  // ⚠️ `[hidden]` ne replie rien sur un `label.field` (display:block en CSS,
  // fiche 19) : la visibilité se pilote et se lit par `style.display`.
  var motDePasseActuelDemande = !!(curWrap && curWrap.style.display !== "none");
  function err(t) { if (msg) { msg.style.color = "#e11d48"; msg.textContent = t; } }
  function info(t) { if (msg) { msg.style.color = "var(--muted)"; msg.textContent = t; } }
  function rendreBouton() { if (btn) { btn.disabled = false; btn.textContent = "Valider"; } }
  if (motDePasseActuelDemande && !cur) { err("Saisis ton mot de passe actuel."); return; }
  if (n.length < MOT_DE_PASSE_MIN) { err("Au moins " + MOT_DE_PASSE_MIN + " caractères."); return; }
  if (n !== c) { err("Les mots de passe ne correspondent pas."); return; }
  if (nonceWrap && nonceWrap.style.display !== "none" && !nonce) { err("Saisis le code reçu par e-mail."); return; }
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  // S'assurer que la session est bien chargée en mémoire avant updateUser
  // (sinon supabase-js renvoie « Auth session missing »).
  try {
    var gs = await supa.auth.getSession();
    if (!gs || !gs.data || !gs.data.session) {
      err("Session expirée. Reconnecte-toi puis réessaie.");
      rendreBouton();
      return;
    }
  } catch (e) {}
  try {
    // `current_password` et `nonce` sont des champs du SERVEUR (PUT /auth/v1/user) :
    // supabase-js transmet l'objet tel quel, quelle que soit sa version.
    var attrs = { password: n };
    if (cur) attrs.current_password = cur;
    if (nonce) attrs.nonce = nonce;
    var r = await supa.auth.updateUser(attrs);
    if (r && r.error) {
      var code = r.error.code || "";
      var m = r.error.message || "";
      if (code === "reauthentication_needed" || /reauthentication/i.test(m)) {
        // Session de plus de 24 h : le serveur exige une preuve fraîche. On
        // demande le code (e-mail), on ouvre le champ, et on laisse la personne
        // valider à nouveau — le mot de passe saisi reste dans le formulaire.
        var ra = null;
        try { ra = await supa.auth.reauthenticate(); } catch (e2) { ra = { error: e2 }; }
        if (ra && ra.error) { err("Impossible d'envoyer le code de vérification. Réessaie dans un instant."); rendreBouton(); return; }
        if (nonceWrap) nonceWrap.style.display = "";
        // Aucun nombre de chiffres ici : la longueur du code est un réglage
        // serveur (`mailer_otp_length`, 8 en production le 2026-11-21) qui
        // peut changer sans que ce texte le sache — « 6 chiffres » était faux.
        info("Pour ta sécurité, un code de vérification vient de t'être envoyé par e-mail. Saisis-le puis valide à nouveau.");
        rendreBouton();
        try { if (nonceEl) nonceEl.focus(); } catch (e3) {}
        return;
      }
      if (code === "reauthentication_not_valid" || /nonce|not valid/i.test(m)) m = "Code incorrect ou expiré. Reprends celui du dernier e-mail reçu.";
      else if (code === "current_password_required" || /current password required/i.test(m)) m = "Saisis ton mot de passe actuel.";
      else if (code === "current_password_invalid" || /current password/i.test(m)) m = "Mot de passe actuel incorrect.";
      else if (/different from the old/i.test(m)) m = "Le nouveau mot de passe doit être différent de l'ancien.";
      else if (/session/i.test(m)) m = "Session expirée. Reconnecte-toi puis réessaie.";
      else if (traduireRefusMotDePasse(m) !== m) m = traduireRefusMotDePasse(m);
      else if (!m) m = "Impossible de changer le mot de passe.";
      err(m);
      rendreBouton();
      return;
    }
    closeModal();
    toast("Mot de passe mis à jour", "success");
  } catch (e) {
    err("Erreur réseau. Réessaie.");
    rendreBouton();
  }
}
window.openChangePassword = openChangePassword;
window.doChangePassword = doChangePassword;

/* ============================================================
   🛡 RGPD 2026-06-10 — Suppression de compte réelle + politique
   de confidentialité. Avant : "Supprimer mon compte" ne vidait
   que le localStorage, les données Supabase restaient en base.
   ============================================================ */

function openDeleteAccountConfirm() {
  var jeton = _jetonCommandesParametres();
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title" style="color:#ef4444;">Supprimer mon compte</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:10px;">Cette action est <strong>définitive</strong>. Seront supprimés :</p>\
    <ul style="font-size:13px;color:var(--muted);margin:0 0 12px 18px;line-height:1.7;">\
      <li>ton profil et tes passions ;</li>\
      <li>toutes tes publications, photos, vidéos et stories ;</li>\
      <li>tes messages, conversations et notifications ;</li>\
      <li>tes commentaires, abonnements, activités et anciennes réactions.</li>\
    </ul>\
    <p style="font-size:12px;color:var(--muted);margin-bottom:14px;">Ton compte et ton adresse e-mail sont retirés de nos serveurs immédiatement ; en cas d’incident technique, au plus tard sous 30 jours (art. 17 RGPD). Pour toute question : ' + escapeHtml(PASSIO_EDITEUR.email) + '</p>\
    <div class="suppression-export">\
      <p style="margin:0 0 8px;font-size:13px;line-height:1.45;"><b>Avant de partir</b>, garde une copie de tes publications, messages et réglages.</p>\
      <button type="button" class="btn ghost block" id="privExporter" data-commande-parametres="' + jeton + '-exporter">Télécharger mes données</button>\
    </div>\
    <label class="field"><span>Tape <strong>SUPPRIMER</strong> pour confirmer</span>\
      <input type="text" class="input" id="deleteConfirmInput" autocomplete="off" placeholder="SUPPRIMER"/></label>\
    <div style="display:flex;gap:8px;margin-top:12px;">\
      <button class="btn ghost" data-commande-parametres="' + jeton + '-annuler" style="flex:1;">Annuler</button>\
      <button class="btn primary" data-commande-parametres="' + jeton + '-supprimer" style="flex:1;background:#ef4444;white-space:nowrap;">Supprimer</button>\
    </div>\
  ');
  _lierCommandesParametres(jeton, {
    exporter: function () { exporterMesDonnees(); },
    annuler: function () { closeModal(); },
    supprimer: function () { doDeleteAccount(); }
  });
}

async function doDeleteAccount() {
  var input = document.getElementById("deleteConfirmInput");
  if (!input || input.value.trim().toUpperCase() !== "SUPPRIMER") {
    toast("Tape SUPPRIMER pour confirmer");
    return;
  }
  const _lienApple = await _codeAppleSuppression();
  if (_lienApple.annule) { toast("Suppression annulée : ton compte est toujours là"); return false; }
  closeModal();
  toast("Suppression en cours…");
  // ⚠️ PLUS AUCUNE SUPPRESSION CÔTÉ CLIENT AVANT LE VERDICT (ASTRA-12, 2026-09-15).
  // Ce bloc faisait onze `delete()` par RLS — messages compris — AVANT d'appeler
  // la fonction serveur. Deux défauts : la fonction relevait alors les pièces
  // jointes dans des messages déjà effacés (donc rien), et un 409 laissait un
  // compte à moitié vidé mais toujours ouvert. La purge est SERVEUR, vérifiée,
  // relançable, et fondée sur la propriété des objets — pas sur ce que le client
  // a laissé derrière lui. Ici : un appel, un verdict, rien d'autre.
  if (typeof supa !== "undefined" && supa && typeof MY_UID !== "undefined" && MY_UID) {
    // Suppression du compte auth côté serveur. L'Edge Function `delete-account`
    // EST déployée et active — vérifié de bout en bout le 2026-08-17 : elle
    // supprime le compte (reconnexion impossible ensuite) ET les MÉDIAS du
    // Storage, que ce code client ne touche jamais.
    //
    // Le commentaire précédent affirmait le contraire (« tant que l'Edge
    // Function n'est pas déployée… la purge manuelle sous 30 jours s'applique »).
    // Il était périmé et trompeur au pire endroit : il donnait à lire une
    // suppression incomplète là où elle est complète. Non-régression :
    // `tests/e2e/suppression-compte.spec.js` (opt-in PASSIO_E2E_MULTI) —
    // nécessaire parce qu'une Edge Function se redéploie sans que le dépôt bouge.
    // ⚠️ ON LIT LE VERDICT (AUTH-05 / SUP-10, 2026-09-14). L'appel était avalé
    // et « Compte supprimé » s'affichait quoi qu'il arrive — même sans réseau,
    // même quand la fonction rendait une erreur. La fonction purge désormais,
    // RELIT, et ne supprime le compte Auth que si rien ne reste (409 sinon) :
    // ici, sans `ok: true`, rien n'est annoncé, rien n'est purgé localement,
    // la session reste — la suppression est relançable.
    // ⚠️ AUCUNE ÉCRITURE D'ÉTAT PENDANT LA PURGE (SUP-10, 2026-09-15). `closeModal`
    // et le premier toast viennent de passer par `saveState()`, dont le debounce
    // de 2,5 s tirerait EN PLEIN MILIEU de la purge serveur : elle efface
    // `user_state`, relit, trouve la ligne que ce client vient de repousser, et
    // refuse (« Suppression incomplète ») — vécu en CI sur le staging. Le timer
    // armé est jeté et `_peutPousserEtat` refuse (debounce, envoi direct,
    // beacon de `pagehide`) jusqu'au verdict ; un refus rend la main.
    discardPendingStateSave();
    window._suppressionEnCours = true;
    // LOT E : la chaîne la plus sensible (RGPD) n'avait ni flow ni action —
    // seul `diagLog`. Le flow s'ouvre juste avant l'appel (le hook fetch tague
    // la requête `functions/v1/delete-account`) et se règle sur le VERDICT lu.
    var _delCid = null;
    try { if (window.tel && tel.flowStart) _delCid = tel.flowStart("delete_account"); } catch (e) {}
    var verdict = null;
    try { verdict = await supa.functions.invoke("delete-account", _lienApple.code ? { body: { appleCode: _lienApple.code } } : undefined); } catch (e) { verdict = { error: e }; }
    if (await _demandeReconnexion(verdict)) {
      try { if (_delCid && window.tel && tel.settle) tel.settle(_delCid, "saved", false, { message: "reauth_requise", code: "reauth_requise" }); } catch (e) {}
      window._suppressionEnCours = false;
      return false;
    }
    // ⚠️ ASTRA-42 (2026-09-15) : « Compte supprimé » N'EST ANNONCÉ QUE SUR UN SUCCÈS
    // DÉFINITIF — `ok: true` ET `garantie: "barriere"`. La fonction distingue
    // désormais ses arrêts par un `code` (infrastructure absente, suppression
    // déjà en cours, écritures en vol, restes, compte Auth non supprimé après
    // purge…) et chacun a son message : une suppression non garantie ne se
    // présente plus comme un succès, ni comme un simple « réessaie ».
    // ⚠️ Sur une réponse non-2xx, le SDK rend `{ data: null, error: FunctionsHttpError }`
    // et le CORPS est dans `error.context` (une Response) : l'ancien code lisait
    // `verdict.data.restes` sur un 409 — toujours vide. On lit le corps.
    var corps = (verdict && verdict.data) || null;
    if (!corps && verdict && verdict.error && verdict.error.context && typeof verdict.error.context.json === "function") {
      try { corps = await verdict.error.context.json(); } catch (e) { corps = null; }
    }
    var okServeur = !!(verdict && !verdict.error && corps && corps.ok === true && corps.garantie === "barriere");
    // ⚠️ ASTRA-56 (2026-09-16) : `finalisation_refusee` = le compte Auth EST
    // parti et les données ont été purgées, mais le marqueur n'a pas pu être
    // finalisé par cette tentative. Ce n'est PAS un succès garanti (pas de
    // `garantie`), et ce n'est pas non plus « réessaie » : il n'y a plus de
    // compte pour réessayer. On ferme la session et le local, et on le DIT
    // tel quel, avec le contact.
    var compteFermeSansGarantie = !!(corps && corps.code === "finalisation_refusee" && corps.auth_supprimee === true);
    // LOT E : le verdict au pilotage. Le `code` serveur devient `rc` (settle
    // renomme message→detail, code→rc) — jamais le message, qui cite l'adresse
    // de contact. Une fermeture SANS garantie n'est pas un succès : elle sonne
    // comme un échec avec son code, pour être relue par un humain.
    try {
      if (_delCid && window.tel && tel.settle) {
        var _delCode = (corps && corps.code) || (verdict && verdict.error ? "sans_verdict" : "sans_code");
        tel.settle(_delCid, "saved", okServeur, okServeur ? null : { message: _delCode, code: _delCode });
        // Le succès purge `localStorage` (backlog compris) puis recharge : on
        // écoule tout de suite, en keepalive.
        if (tel.flush) tel.flush({ keepalive: true });
      }
    } catch (e) {}
    if (!okServeur && !compteFermeSansGarantie) {
      var code = (corps && corps.code) || "";
      var restes = (corps && (corps.restes || corps.echecs)) || [];
      try { if (typeof diagLog === "function") diagLog("suppression_compte KO " + (code || "sans code") + " " + (restes.length ? restes.slice(0, 5).join(" ") : String((verdict && verdict.error && verdict.error.message) || "sans verdict"))); } catch (e) {}
      // Le serveur dit quand les données sont DÉJÀ parties (reprise) : on ne
      // dit plus « rien n'a été supprimé » dans ce cas.
      var dejaPurgees = !!(corps && corps.donnees_purgees === true);
      var message;
      if (code === "infrastructure_absente") message = "⚠️ Suppression indisponible pour le moment : rien n'a été supprimé. Réessaie plus tard, ou écris à " + PASSIO_EDITEUR.email;
      else if (code === "deja_en_cours" || code === "jeton_perdu") message = "⏳ Une suppression est déjà en cours pour ce compte. Réessaie dans quelques minutes.";
      else if (code === "deja_supprimee") message = "Ce compte est déjà supprimé.";
      else if (code === "en_vol") message = dejaPurgees ? "⚠️ Tes données ont déjà été supprimées ; la fermeture du compte n'a pas pu se terminer cette fois. Réessaie." : "⚠️ Des opérations étaient encore en cours : rien n'a été supprimé. Réessaie.";
      else if (code === "auth_non_supprime") message = "⚠️ Tes données ont été supprimées, mais la fermeture du compte a échoué. Réessaie pour terminer, ou écris à " + PASSIO_EDITEUR.email;
      else message = dejaPurgees ? "⚠️ Tes données ont déjà été supprimées ; la fermeture du compte n'a pas pu se terminer cette fois. Réessaie, ou écris à " + PASSIO_EDITEUR.email : "⚠️ Suppression incomplète : ton compte n'a PAS été supprimé. Réessaie, ou écris à " + PASSIO_EDITEUR.email;
      toast(message);
      window._suppressionEnCours = false;
      return false;
    }
    if (compteFermeSansGarantie) {
      try { if (typeof diagLog === "function") diagLog("suppression_compte finalisation_refusee marqueur=" + String(corps.marqueur || "?") + " protection=" + String(corps.protection)); } catch (e) {}
    }
    try { await supa.auth.signOut(); } catch (e) {}
  }
  // Purge locale complète
  // ⚠️ `purgeAccountScopedData` D'ABORD (audit 2026-11-06) : elle seule baisse le verrou
  // `_accountPurged`. Sans lui, le `beforeunload` du rechargement annoncé plus bas
  // réécrivait les conversations (localStorage ET IndexedDB) du compte supprimé, lisibles
  // ensuite depuis l'onglet Messages par quiconque utilise le navigateur.
  try { await purgeAccountScopedData(); } catch (e) {}
  // La ligne serveur est déjà partie avec la purge du compte : reste le navigateur.
  await _retirerAbonnementPush({ navigateurSeul: true });
  discardPendingStateSave();
  try {
    Object.keys(localStorage)
      // Le jeton du SDK se nomme d'après le projet VISÉ (`sb-<ref>-auth-token`) :
      // par motif, jamais en dur — sinon un client qui vise le staging (SUP-04)
      // laisserait ici la session du staging intacte.
      .filter(function (k) { return k.indexOf("passio") !== -1 || /^sb-.+-auth-token$/.test(k); })
      .forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
  // Conversations durables en IndexedDB : non couvertes par le nettoyage localStorage.
  try { if (typeof idbConvClear === "function") await Promise.resolve(idbConvClear()).catch(function () {}); } catch (e) {}
  try { if (typeof idbBrouillonsClear === "function") await Promise.resolve(idbBrouillonsClear()).catch(function () {}); } catch (e) {}
  try { sessionStorage.clear(); } catch (e) {}
  if (compteFermeSansGarantie) {
    toast("Ton compte est fermé et tes données supprimées, mais la confirmation finale n'a pas pu être enregistrée. Écris à " + PASSIO_EDITEUR.email + " si tu constates quoi que ce soit.");
    setTimeout(function () { location.reload(); }, 4000);
    return true;
  }
  toast("Compte supprimé. Au revoir");
  setTimeout(function () { location.reload(); }, 1500);
  return true;
}

// ═══════════════════════════════════════════════════════════════════════════
// TEXTES LÉGAUX — CGU, MENTIONS LÉGALES, POLITIQUE DE CONFIDENTIALITÉ
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LES TEXTES ET L'IDENTITÉ DE L'ÉDITEUR NE VIVENT PLUS ICI (2026-09-11) :
// ils sont dans `js/legal-textes.js`, chargé en <head> AVANT l'application.
// Raison : en production, ce bloc (dist/app/, 9 scripts) n'est injecté qu'APRÈS le code
// d'accès, et la LCEN (art. 1-1) impose des mentions légales lisibles par le
// PUBLIC — donc aussi par un visiteur sans code. L'écran du gate et ces trois
// modales rendent le MÊME corps de texte (`passioTexteMentionsLegales`,
// `passioTexteCGU`, `passioTextePolitique`) ; ici on ne pose que la modale,
// son titre et ses boutons. `PASSIO_EDITEUR`, `PASSIO_CGU_VERSION` et
// `PASSIO_CONFIDENTIALITE_VERSION` restent des globales, définies là-bas.
// Verrou : tests/e2e/access-gate.spec.js « les textes du gate sont ceux de
// l'application, à l'octet près ».

// Le cadre commun des trois modales légales : titre, corps défilant, boutons.
function _legalModale(titre, corps, boutons, jeton, actions) {
  openModal(
    '<div class="modal-handle"></div>' +
    '<div class="modal-title">' + escapeHtml(titre) + '</div>' +
    '<nav class="legal-sommaire" aria-label="Sommaire" hidden></nav>' +
    '<div class="legal-corps" style="font-size:12.5px;color:var(--muted);line-height:1.65;max-height:55vh;overflow-y:auto;padding-right:4px;">' + corps + '</div>' +
    boutons
  );
  _lierCommandesParametres(jeton, actions);
  _legalSommaire();
}
// LOT-44 (audit UX/UI du 2026-11-10, TRA-C26) : 6 000 à 7 500 caractères dans une
// feuille de 600 px, sans sommaire. Le sommaire se construit À L'AFFICHAGE à
// partir des points numérotés (« 1. », « 2 bis. »…) — le TEXTE légal
// (js/legal-textes.js, seule source) n'est pas touché — ni même annoté : le corps
// de la fenêtre reste, à l'octet près, celui du rideau d'accès (access-gate).
// Rendu DOM : textContent.
function _legalSommaire() {
  try {
    var nav = document.querySelector(".modal .legal-sommaire, #modalContent .legal-sommaire");
    var corps = document.querySelector(".modal .legal-corps, #modalContent .legal-corps");
    if (!nav || !corps) return;
    var points = [];
    corps.querySelectorAll("p").forEach(function (p, i) {
      var t = p.querySelector("strong");
      var txt = t ? String(t.textContent || "").trim() : "";
      if (!/^\d+( bis| ter)?\.\s/.test(txt)) return;
      points.push({ p: p, txt: txt.replace(/\.$/, "") });
    });
    if (points.length < 3) return;
    points.forEach(function (x) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "legal-sommaire-lien";
      b.textContent = x.txt;
      b.addEventListener("click", function () { corps.scrollTop = x.p.offsetTop - corps.offsetTop; });
      nav.appendChild(b);
    });
    nav.hidden = false;
  } catch (e) { try { diagLog("legal_sommaire " + (e && e.message)); } catch (_) {} }
}

function openPrivacyPolicy() {
  var jeton = _jetonCommandesParametres();
  _legalModale("Politique de confidentialité", passioTextePolitique(),
    '<button class="btn primary block" data-commande-parametres="' + jeton + '-fermer" style="margin-top:14px;">J\'ai compris</button>',
    jeton, { fermer: function () { closeModal(); } });
}

// ---------------------------------------------------------------------------
// Conditions générales d'utilisation
// ---------------------------------------------------------------------------
function openTermsOfService() {
  var jeton = _jetonCommandesParametres();
  _legalModale("Conditions générales d'utilisation", passioTexteCGU(),
    '<div style="display:flex;gap:8px;margin-top:14px;">' +
      '<button class="btn block" data-commande-parametres="' + jeton + '-mentions" style="flex:1;">Mentions légales</button>' +
      '<button class="btn primary block" data-commande-parametres="' + jeton + '-fermer" style="flex:1;">J\'ai compris</button>' +
    '</div>',
    jeton, {
      mentions: function () { openLegalNotice(); },
      fermer: function () { closeModal(); }
    });
}

// ---------------------------------------------------------------------------
// Mentions légales
// ---------------------------------------------------------------------------
function openLegalNotice() {
  var jeton = _jetonCommandesParametres();
  _legalModale("Mentions légales", passioTexteMentionsLegales(),
    '<div style="display:flex;gap:8px;margin-top:14px;">' +
      '<button class="btn block" data-commande-parametres="' + jeton + '-credits" style="flex:1;">Crédits photos</button>' +
      '<button class="btn primary block" data-commande-parametres="' + jeton + '-fermer" style="flex:1;">Fermer</button>' +
    '</div>',
    jeton, {
      credits: function () { openCreditsPhotosPassions(); },
      fermer: function () { closeModal(); }
    });
}

// ---------------------------------------------------------------------------
// Crédits des photos des passions (2026-12-02) — data/passions-photos-credits.json,
// produit par scripts/passions-photos/telecharger.py. Chargé À LA DEMANDE (jamais
// au démarrage). Auteur et licence viennent de Wikimedia : texte d'un tiers,
// toujours échappé ; le lien est RECONSTRUIT ici depuis le nom de fichier.
// ---------------------------------------------------------------------------
function openCreditsPhotosPassions() {
  var jeton = _jetonCommandesParametres();
  openModal('<div class="modal-handle"></div><div class="modal-title">Crédits photos</div>' +
    '<div id="creditsPhotosPassions" style="font-size:12.5px;color:var(--muted);">Chargement…</div>' +
    '<button class="btn primary block" data-commande-parametres="' + jeton + '-retour" style="margin-top:14px;">Retour</button>');
  _lierCommandesParametres(jeton, { retour: function () { openLegalNotice(); } });
  fetch("data/passions-photos-credits.json", { cache: "force-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      var cible = document.getElementById("creditsPhotosPassions");
      if (!cible) return;
      var photos = (d && d.photos) || {};
      var lignes = Object.keys(photos).map(function (id) {
        var c = photos[id] || [];
        var nom = String(c[0] || ""), libelle = id;
        try { var m = passionById(id); if (m && m.label && m.label !== "Passion") libelle = m.label; } catch (e) {}
        return { libelle: libelle, nom: nom, auteur: String(c[1] || ""), licence: String(c[2] || "") };
      }).sort(function (a, b) { return a.libelle.localeCompare(b.libelle, "fr"); });
      cible.innerHTML = '<p style="margin:0 0 10px;">Photos de Wikimedia Commons, sous licences libres. Une passion sans photo propre reprend celle de la passion plus générale.</p>' +
        lignes.map(function (l) {
          var lien = "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(l.nom.replace(/ /g, "_"));
          return '<div style="padding:6px 0;border-bottom:1px solid var(--border);"><strong style="color:var(--text);">' + escapeHtml(l.libelle) + '</strong> — ' +
            (l.auteur || l.licence ? escapeHtml(l.auteur || "auteur non précisé") + (l.licence ? ' · ' + escapeHtml(l.licence) : '') : 'auteur et licence indiqués sur la page source') +
            ' · <a href="' + safeUrlAttr(lien) + '" target="_blank" rel="noopener noreferrer">source</a></div>';
        }).join("");
    })
    .catch(function () {
      var cible = document.getElementById("creditsPhotosPassions");
      if (cible) cible.textContent = "Les crédits n'ont pas pu être chargés. Réessaie plus tard.";
    });
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".hamburger") && !e.target.closest(".dev-panel")) {
    $("#devPanel").classList.remove("active");
  }
});

