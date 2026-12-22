// ======== TOPBAR ========
function renderTopbar() {
  const prof = currentProfile();
  // ADR-009 : le solde Passia n'est plus affiché (le nœud `#topPassia` a été
  // retiré du DOM). Cette ligne y écrivait SANS garde — la laisser aurait fait
  // lever renderTopbar, appelé à chaque publication, commentaire et RSVP.
  // Ne pas afficher la passion, juste PASSIO
  if (prof) {
    $("#currentProfilePassion").textContent = "";
  }
  renderBell();
}

// ======== MODALS ========
// LOT E (2026-09-18) : identifiant STATIQUE d'une modale pour la télémétrie
// (`ui_open`/`ui_close` {panel}). L'ouverture d'un panneau n'émettait rien : la
// sentinelle ne pouvait pas distinguer un bouton mort d'un bouton qui ouvre une
// fenêtre. L'identifiant vient du premier `data-panel="…"` ou `id="…"` du
// gabarit — des identifiants ÉCRITS DANS LE CODE — jamais du titre, qui peut
// être un texte de la personne. Les chiffres et ce qui suit sont retirés (un id
// suffixé par un identifiant d'objet redevient sa famille).
var _modalPanelCourant = null;
function _panelDepuisHtml(html) {
  try {
    var s = String(html || "");
    var m = /\bdata-panel="([A-Za-z][\w-]*)"/.exec(s) || /\bid="([A-Za-z][\w-]*)"/.exec(s);
    if (!m) return "modal";
    var p = m[1].replace(/[0-9][\s\S]*$/, "").replace(/[-_]+$/, "").slice(0, 40);
    return p || "modal";
  } catch (e) { return "modal"; }
}
function openModal(html, panel) {
  const backdrop = $("#modalBackdrop");
  // Si un modal est déjà ouvert, on remplace son contenu sans empiler une nouvelle entrée history.
  // Sinon on pousse une seule entrée pour que le bouton back ferme le modal.
  if (backdrop && !backdrop.classList.contains("active")) {
    pushOverlayHistory("modal", "#modal");
    // LOT-17 (TRA-C21) : d'où l'on vient — le focus y retourne à la fermeture.
    try { _modalFocusAvant = document.activeElement; } catch (e) { _modalFocusAvant = null; }
  }

  // LOT-16 (PRO-C22) : une fenêtre qui en REMPLACE une autre n'hérite pas de son
  // plein écran (« Signaler ce compte » prenait celui du profil visité). Celle
  // qui le veut le repose après l'ouverture (`openUserProfile`).
  try { const _m = document.querySelector(".modal"); if (_m) _m.classList.remove("modal-fullscreen"); } catch (e) {}
  // Injecte un bouton × de fermeture en haut à droite de tous les modals
  const closeBtn = `<button type="button" class="modal-close" onclick="closeModal()" aria-label="Fermer">×</button>`;
  $("#modalContent").innerHTML = closeBtn + html;
  if (backdrop) backdrop.classList.add("active");
  try { _modalAccessible(); } catch (e) {}
  // `panel` explicite (appelant) sinon dérivé du gabarit — voir _panelDepuisHtml.
  _modalPanelCourant = (typeof panel === "string" && panel) ? panel.slice(0, 40) : _panelDepuisHtml(html);
  try { window.tel && tel.action("ui_open", { panel: _modalPanelCourant }); } catch (e) {}
}
// LOT-17 (audit UX/UI du 2026-11-10, TRA-C21) — LA FENÊTRE COMMUNE EST UNE
// FENÊTRE pour le clavier et le lecteur d'écran : elle se nomme (son premier
// titre), reçoit le focus, le garde (tabulation bouclée), et le rend en se
// fermant. Une modification ici corrige les 69 fenêtres qui passent par elle.
var _modalFocusAvant = null;
function _modalAccessible() {
  var boite = document.querySelector("#modalBackdrop .modal") || document.getElementById("modalContent");
  var contenu = document.getElementById("modalContent");
  if (!boite || !contenu) return;
  boite.setAttribute("role", "dialog");
  boite.setAttribute("aria-modal", "true");
  var titre = contenu.querySelector(".modal-title, h2, h3");
  if (titre) {
    if (!titre.id) titre.id = "modalTitreCourant";
    boite.setAttribute("aria-labelledby", titre.id);
    boite.removeAttribute("aria-label");
  } else {
    boite.removeAttribute("aria-labelledby");
    boite.setAttribute("aria-label", "Fenêtre");
  }
  // Le focus entre dans la fenêtre — sauf si l'appelant l'y a déjà mis (un champ).
  if (!contenu.contains(document.activeElement)) {
    var cible = titre || contenu.querySelector("button, [href], input, select, textarea, [tabindex]");
    if (cible) {
      if (cible === titre && !titre.hasAttribute("tabindex")) titre.setAttribute("tabindex", "-1");
      try { cible.focus({ preventScroll: true }); } catch (e) {}
    }
  }
}
document.addEventListener("keydown", function (e) {
  if (e.key !== "Tab") return;
  var bd = document.getElementById("modalBackdrop");
  var contenu = document.getElementById("modalContent");
  if (!bd || !contenu || !bd.classList.contains("active")) return;
  var f = Array.prototype.filter.call(contenu.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'), function (el) { return el.offsetParent !== null; });
  if (!f.length) return;
  var premier = f[0], dernier = f[f.length - 1];
  var dedans = contenu.contains(document.activeElement);
  if (e.shiftKey && (document.activeElement === premier || !dedans)) { e.preventDefault(); dernier.focus(); }
  else if (!e.shiftKey && (document.activeElement === dernier || !dedans)) { e.preventDefault(); premier.focus(); }
});
function closeModal() {
  // ⚠️ Le nettoyage du CDV Live (arrêt du polling, retrait du spectateur) a été
  // retiré avec la fonctionnalité (§6). `cdvLiveRefreshInterval` et
  // `removeCdvLiveViewer` n'existent plus — les garder ici aurait levé un
  // ReferenceError à CHAQUE fermeture de modale, c'est-à-dire partout.
  const bd = $("#modalBackdrop");
  // L'entrée d'historique n'est à reprendre que si une modale était RÉELLEMENT
  // ouverte : `closeModal()` est appelée par précaution en plusieurs endroits,
  // et reculer sur une modale déjà fermée ferait quitter l'écran.
  const etaitOuverte = !!(bd && bd.classList.contains("active"));
  if (bd) bd.classList.remove("active");
  if (etaitOuverte) {
    // LOT-17 (TRA-C21) : le focus revient d'où l'on est parti, s'il existe encore.
    var _retour = _modalFocusAvant; _modalFocusAvant = null;
    try { if (_retour && document.contains(_retour) && typeof _retour.focus === "function") _retour.focus({ preventScroll: true }); } catch (e) {}
    releaseOverlayHistory();
    // Seulement quand une modale ÉTAIT ouverte : `closeModal()` est appelée par
    // précaution un peu partout, et un `ui_close` sans `ui_open` serait un mensonge.
    try { window.tel && tel.action("ui_close", { panel: _modalPanelCourant || "modal" }); } catch (e) {}
    _modalPanelCourant = null;
  }
}
function closeModalOnBackdrop(e) {
  if (e.target.id === "modalBackdrop") closeModal();
}
// Ferme le modal avec la touche Escape
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#modalBackdrop").classList.contains("active")) {
    closeModal();
  }
});
// La poignée en haut du modal ferme aussi par tap
document.addEventListener("click", (e) => {
  if (e.target && e.target.classList && e.target.classList.contains("modal-handle")) {
    closeModal();
  }
});

// ======== TOUR (demo investisseurs) ========
const TOUR_STEPS = [
  {
    screen: "profiles",
    emoji: "👤",
    title: "Un seul profil, plusieurs passions",
    lede: "Range ce que tu publies, choisis ce que tu vois.",
    points: [
      "Skate, lecture, photo, cuisine : tu publies dans la passion qui correspond",
      "Ton fil réunit les passions que tu choisis et les personnes que tu suis",
      "Un seul pseudo, un seul profil : les gens te suivent, toi"
    ]
  },
  {
    screen: "feed",
    emoji: "🏠",
    title: "Ton fil, à ton rythme",
    lede: "Le contenu s'adapte à ton humeur du moment.",
    points: [
      "Tu choisis : envie de créer, d'apprendre ou de te détendre ?",
      "Pas d'algorithme qui te garde captif",
      "Tu lis ce que tu veux, quand tu veux"
    ]
  },
  {
    screen: "irl",
    emoji: "🤝",
    title: "Retrouvez-vous en vrai",
    lede: "Le cœur de PASSIO : transformer une passion en moments réels avec d'autres.",
    points: [
      "Activités près de chez toi, organisées par la communauté",
      "Carte interactive France et Europe",
      "Skate jam, atelier, dégustation, book club…"
    ]
  },
  {
    screen: "studio",
    emoji: "🎙",
    title: "Crée tout ce que tu veux",
    lede: "Texte, photo, vidéo, bobine, podcast, tout au même endroit.",
    points: [
      "Pas besoin d'outils externes",
      "Templates pour démarrer facilement",
      "Tu publies quand ça t'inspire, pas quand un algo te dit"
    ]
  },
  {
    screen: "explore",
    emoji: "🔍",
    title: "Trouve ta communauté",
    lede: "Découvre les passions et les gens qui partagent les tiennes.",
    points: [
      "Toutes les passions, du skate à la céramique",
      "Tu peux créer la tienne si elle n'existe pas",
      "Des créateurs à découvrir, près de chez toi"
    ]
  },
  // ⚠️ L'étape « Raconte tes voyages » du tour a été retirée avec le Carnet de
  // voyage (§6) : elle promettait un écran qui n'existe plus.
];

let tourIdx = 0;

function startTour() {
  // Forcer le retrait de landing et onboarding
  const landing = document.getElementById("landing");
  if (landing) landing.classList.remove("active");
  const onb = document.getElementById("onboarding");
  if (onb) onb.classList.remove("active");
  
  $("#devPanel").classList.remove("active");
  tourIdx = 0;
  state.tourSeen = true;
  saveState();
  showTour();
}

function showTour() {
  const step = TOUR_STEPS[tourIdx];

  // Changement d'écran silencieux sans déclencher les re-renders
  $$(".screen").forEach(s => s.classList.remove("active"));
  const el = document.getElementById("screen-" + step.screen);
  if (el) el.classList.add("active");

  $("#tourOverlay").classList.add("active");
  $("#tourStepLabel").textContent = `Étape ${tourIdx + 1} / ${TOUR_STEPS.length}`;
  const emojiEl = $("#tourEmoji");
  if (emojiEl) emojiEl.textContent = step.emoji || "✨";
  $("#tourTitle").textContent = step.title;
  const ledeEl = $("#tourLede");
  if (ledeEl) ledeEl.textContent = step.lede || "";

  // Points ou mood cards
  const pointsEl = $("#tourPoints");
  if (pointsEl) {
    if (step.moodCards) {
      pointsEl.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:4px;list-style:none;padding:0;">
        ${step.moodCards.map(m => `
          <div style="background:linear-gradient(135deg,${m.color}18,${m.color}08);border:1.5px solid ${m.color}40;border-radius:16px;padding:14px 10px;text-align:center;">
            <div style="font-size:28px;margin-bottom:6px;">${m.emoji}</div>
            <div style="font-weight:800;font-size:13px;color:${m.color};margin-bottom:3px;">${m.label}</div>
            <div style="font-size:11px;color:var(--muted);">${m.desc}</div>
          </div>`).join("")}
      </div>`;
    } else {
      pointsEl.innerHTML = (step.points || []).map(pt => `<li>${pt}</li>`).join("");
    }
  }

  const oldText = document.getElementById("tourText");
  if (oldText) oldText.style.display = "none";
  $("#tourDots").innerHTML = TOUR_STEPS.map((_, i) => `<div class="tour-dot ${i === tourIdx ? "active" : ""}"></div>`).join("");
  $("#tourNextBtn").textContent = tourIdx === TOUR_STEPS.length - 1 ? "Terminer ✨" : "Suivant →";

  // Carte interactive pour l'étape IRL
  const mapWrap = $("#tourMapWrap");
  if (mapWrap) {
    if (step.screen === "irl") {
      mapWrap.style.display = "block";
      if (_tourMap) { _tourMap.remove(); _tourMap = null; }
      ensureLeaflet().then(() => setTimeout(() => {
        _tourMap = L.map("tourMap", { zoomControl: true, attributionControl: false, dragging: true, scrollWheelZoom: true, doubleClickZoom: true, touchZoom: true });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(_tourMap);
        _tourMap.setView([46.6, 2.5], 5);
        [
          { lat: 48.86, lng: 2.35, emoji: "🛹" },
          { lat: 45.75, lng: 4.83, emoji: "🎨" },
          { lat: 43.30, lng: 5.37, emoji: "🎸" },
          { lat: 44.84, lng: -0.58, emoji: "📸" },
          { lat: 47.22, lng: -1.55, emoji: "🤿" },
        ].forEach(e => {
          const icon = L.divIcon({ className: "", html: `<div style="width:28px;height:28px;border-radius:50%;background:linear-gradient(135deg,#8b5cf6,#6d28d9);display:flex;align-items:center;justify-content:center;font-size:14px;border:2px solid #fff;box-shadow:0 4px 10px rgba(124,58,237,0.45)">${e.emoji}</div>`, iconSize: [28,28], iconAnchor: [14,14] });
          L.marker([e.lat, e.lng], { icon }).addTo(_tourMap);
        });
      }, 80)).catch(function(){});
    } else {
      mapWrap.style.display = "none";
      if (_tourMap) { _tourMap.remove(); _tourMap = null; }
    }
  }
}

let _tourMap = null;

function tourNext() {
  tourIdx++;
  if (tourIdx >= TOUR_STEPS.length) return endTour();
  showTour();
}

function endTour() {
  $("#tourOverlay").classList.remove("active");
  if (_tourMap) { _tourMap.remove(); _tourMap = null; }
  // Remettre les stories
  const storiesRow = $("#storiesRowFeed");
  if (storiesRow) storiesRow.style.display = "";
  if (typeof goTo === "function") goTo("feed");
}

// ======== SHARE / FEEDBACK ========
// « Inviter des amis » de Paramètres → Support. ⚠️ Plus de lien ni de texte
// fabriqués ici (2026-11-09) : l'accueil nu, sans `?inv=`, court-circuitait la
// boucle d'invitation, et le texte (« la beta… que je prépare », « leurs données
// restent sur leur appareil ») parlait avec la voix du fondateur et promettait
// le faux. Seule autorité : `inviterDesAmis` (app-06), appelée SANS `await`
// depuis le clic — `navigator.share` exige le geste.
function shareBeta() {
  var panneau = $("#devPanel");
  if (panneau) panneau.classList.remove("active");
  inviterDesAmis();
}

// ⚠️ CE FORMULAIRE N'ENVOYAIT RIEN, ET C'EST LE SEUL CANAL DE RETOUR DE LA BETA
// (2026-09-10). Il écrivait dans `state.feedbacks`, un tableau que RIEN ne
// relit : ni un écran, ni un script, ni le tableau de bord — et sa promesse
// « tu pourras l'exporter au créateur » désignait un export qui n'existe pas.
// Mesuré en production : `user_state` porte 85 lignes, dont **zéro** avec une
// clé `feedbacks`. Une application envoyée à des testeurs POUR RECUEILLIR LEURS
// RETOURS avait donc son unique canal de retour en cul-de-sac : le testeur écrit
// son bug, lit « Merci pour ton retour ! », et personne ne le lira jamais.
//
// Le retour part maintenant par `mailto:` — aucune table, aucune migration,
// aucune RLS, et il fonctionne hors ligne comme en ligne. La copie locale est
// CONSERVÉE : elle est le filet quand aucun client mail n'est installé, et c'est
// ce que le texte dit désormais, au lieu de promettre un export imaginaire.
function feedbackModal() {
  $("#devPanel").classList.remove("active");
  // LOT-21 (audit UX/UI du 2026-11-10, TRA-C29) : « Feedback & aide » n'offrait
  // aucune aide. « Aide et retour » commence par les réponses qui existent déjà
  // (limites du pilote, confidentialité), et le bouton dit où part l'envoi.
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Aide et retour</div>
    <div class="aide-liens">
      <button type="button" class="btn ghost block" onclick="openLimitesPilote()">Ce que cette version pilote fait (et ne fait pas)</button>
      <button type="button" class="btn ghost block" onclick="openPrivacyPolicy()">Tes données et la confidentialité</button>
    </div>
    <div class="modal-subtitle">Ton retour part par e-mail à l'équipe, et une copie reste sur ton téléphone.</div>
    <label class="field"><span>Ce que tu as aimé</span><textarea class="textarea" id="fbLike"></textarea></label>
    <label class="field"><span>Ce qui ne va pas / bugs</span><textarea class="textarea" id="fbBad"></textarea></label>
    <label class="field"><span>Une fonctionnalité à ajouter</span><textarea class="textarea" id="fbIdea"></textarea></label>
    <button class="btn primary block" onclick="saveFeedback()">Envoyer (s'ouvre dans ta messagerie)</button>
  `);
}

// ⚠️ PILOTE GRATUIT (2026-09-16) — CE QUE CETTE VERSION NE FAIT PAS, DIT DANS
// L'APPLICATION. Pas de certification, pas de promesse de fiabilité absolue :
// ce qui est indisponible, ce qui est en test, où écrire. Le contact est celui
// des mentions légales (`PASSIO_EDITEUR.email`), jamais un texte à part.
function openLimitesPilote() {
  $("#devPanel") && $("#devPanel").classList.remove("active");
  const mail = (typeof PASSIO_EDITEUR !== "undefined" && PASSIO_EDITEUR && PASSIO_EDITEUR.email) ? PASSIO_EDITEUR.email : "";
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Limites de cette version pilote</div>
    <div class="modal-subtitle">PASSIO est ouvert gratuitement, à un petit nombre de personnes, pour observer les vrais parcours. Voici ce qu'il faut savoir.</div>
    <ul style="font-size:13px;color:var(--muted);margin:0 0 12px 18px;line-height:1.7;">
      <li><strong>Indisponible pour l'instant</strong> : les appels audio et vidéo. La messagerie, les photos et les vocaux fonctionnent.</li>
      <li><strong>En test</strong> : les notifications, l'export de tes données, la suppression de compte. Elles fonctionnent ; si l'une d'elles te répond par une erreur, elle te dit quoi faire — et rien n'est annoncé comme fait s'il ne l'est pas.</li>
      <li><strong>Pas de garantie de disponibilité</strong> : c'est une beta. Garde une copie de ce qui compte pour toi (« Exporter mes données » dans les réglages).</li>
      <li><strong>Tes données</strong> : la <span role="button" tabindex="0" onclick="openPrivacyPolicy()" style="color:var(--accent);font-weight:700;cursor:pointer;text-decoration:underline;">politique de confidentialité</span> dit ce qui est collecté et pourquoi. Tu peux supprimer ton compte à tout moment.</li>
      <li><strong>Un problème, une question, un contenu à signaler</strong> : ${mail ? `<strong style="color:var(--accent);user-select:all;">${escapeHtml(mail)}</strong> (bouton « Aide et retour » pour écrire depuis l'app)` : "le bouton « Aide et retour »"}, ou le bouton « Signaler » sur chaque contenu.</li>
    </ul>
    <button class="btn primary block" onclick="closeModal()">Compris</button>
  `);
}
window.openLimitesPilote = openLimitesPilote;

function saveFeedback() {
  const champ = (id) => { const el = $("#" + id); return el ? el.value.trim() : ""; };
  const fb = {
    at: Date.now(),
    like: champ("fbLike"),
    bad: champ("fbBad"),
    idea: champ("fbIdea"),
  };
  // Un envoi vide n'apprend rien à personne et ouvrirait un client mail pour rien.
  if (!fb.like && !fb.bad && !fb.idea) { toast("Écris au moins une ligne 🙂", "warning"); return; }

  state.feedbacks = state.feedbacks || [];
  state.feedbacks.unshift(fb);
  saveState();

  // Le contexte technique évite le premier aller-retour (« sur quel téléphone ? »).
  // Aucune donnée de compte n'y entre : ni e-mail, ni identifiant.
  let contexte = "";
  try {
    contexte = "\n\n---\nÉcran : " + (document.querySelector(".screen.active") || {}).id
      + "\nAppareil : " + navigator.userAgent;
  } catch (e) {}

  const corps = (fb.like ? "CE QUE J'AI AIMÉ\n" + fb.like + "\n\n" : "")
    + (fb.bad ? "CE QUI NE VA PAS\n" + fb.bad + "\n\n" : "")
    + (fb.idea ? "UNE IDÉE\n" + fb.idea + "\n\n" : "")
    + contexte;

  let envoye = false;
  try {
    const dest = (typeof PASSIO_EDITEUR !== "undefined" && PASSIO_EDITEUR.email) ? PASSIO_EDITEUR.email : "";
    if (dest) {
      window.location.href = "mailto:" + dest
        + "?subject=" + encodeURIComponent("PASSIO beta — retour")
        + "&body=" + encodeURIComponent(corps);
      envoye = true;
    }
  } catch (e) {}

  closeModal();
  // ⚠️ ON NE DIT PAS « ENVOYÉ » QUAND ON N'EN SAIT RIEN. `mailto:` ouvre le
  // client mail de la personne ; c'est elle qui appuie sur « Envoyer ». Annoncer
  // un envoi accompli serait le même mensonge que celui qu'on vient de retirer.
  toast(envoye ? "Ton message est prêt dans ta messagerie 📩" : "Retour enregistré sur ton téléphone", "reward");
}

// ======== RESET ========
// `resetApp` RETIRÉE (LOT-6, TRA-C11) : plus aucun appelant, et elle portait une
// boîte native qui effaçait tout l'état local.

// ======== LANDING ========
function showLanding() {
  $("#landing").classList.add("active");
  setTimeout(function() { try { applyConfig(); } catch(e) {} }, 150);
}

// ======== SESSION EXPIRÉE (UXO-02, 2026-09-15) ========
// Appelée par `boot()` là où il appelait `showLanding()` : un appareil qui
// porte un compte (état local complet) ET un jeton SDK persisté — donc une
// session qui a existé et que le SDK n'a pas pu rétablir — entre dans le fil
// avec son état local, en LECTURE. Rend `false` (et `boot()` garde la landing)
// quand l'appareil n'a jamais eu de session : là, il n'y a rien à protéger, et
// c'est aussi l'état de tout banc local, qui ne pose jamais de jeton.
// ⚠️ PAS de `supaInit()` : il lit les tables privées sous `MY_UID`, et
// `supaLoadMyConversations` REMPLACE l'entrée locale par son résultat — vide
// sans session. Lire le public serait possible, écraser le local ne l'est pas.
// ⚠️ LE JETON OU LA MARQUE (2026-11-13, suite d'ETAT-02) : une session finie en
// cours de route (`SIGNED_OUT`, 401) a vu le SDK retirer son jeton — la preuve est
// alors la marque `passio_session_expiree_v1` que `poserSessionExpiree` (app-02) a
// posée, pour ce même `passio_uid`. Sans elle, ce démarrage-là tombait sur la landing.
function entrerEnSessionExpiree() {
  if (!(state && state.onboarded)) return false;
  const jeton = typeof _sessionSdkPersistee === "function" && !!_sessionSdkPersistee();
  const marque = typeof _marqueSessionExpiree === "function" && _marqueSessionExpiree();
  if (!jeton && !marque) return false;
  window._sessionExpiree = true;
  try { document.documentElement.classList.add("passio-session-expiree"); } catch (e) {}
  try { restoreFeedPassions(); } catch (e) {}
  try { purgeConvDuplicates(); } catch (e) {}
  try { renderEverything(); } catch (e) {}
  try { document.body.classList.add("screen-feed-active"); } catch (e) {}
  _poserBandeauSessionExpiree();
  try { if (window.tel && window.tel.action) window.tel.action("session_expiree_mode", {}); } catch (e) {}
  try { diagLog("session expirée : fil local en lecture seule"); } catch (e) {}
  return true;
}

// ======== COMPTE CONNU SANS SESSION NI ÉTAT LOCAL (2026-10-13) ========
// Mesuré par Benjamin sur un ordinateur de bureau : l'ANCIENNE landing (le
// pitch d'avant la première visite) s'affichait, coiffée du bandeau rouge
// « Session expirée ». L'appareil portait l'uuid d'un compte connecté autrefois
// (`passio_uid`) et un jeton SDK périmé, mais aucun état onboardé : la garde
// `compteExistant()` de first-run refusait l'entrée invitée, et
// `entrerEnSessionExpiree()` (qui exige `state.onboarded`) aussi — `boot()`
// retombait sur `showLanding()`, un écran qu'aucun appareil ne devrait plus voir.
//
// Il n'y a ici RIEN de local à protéger (pas d'état onboardé) : on termine donc
// la déconnexion que la session morte a commencée — purge des clés de
// compte et du jeton, intention « signin », rechargement. Le démarrage suivant
// entre dans le fil invité avec l'écran de connexion par-dessus.
// ⚠️ Pas quand `getSession()` a dépassé son délai (appelant) : la session peut
// encore arriver, on ne jette pas un jeton peut-être valide. Ni pendant une
// adoption de compte (`CLE_RESTAURATION_REQUISE`).
// ⚠️ Ne peut pas boucler : la purge retire `passio_uid`, et une marque de
// `sessionStorage` interdit une seconde tentative dans le même onglet.
function sortirCompteSansSession() {
  try {
    if (!(window.PassioFirstRun && PassioFirstRun.actif())) return false;
    if (state && state.onboarded) return false;
    var u = localStorage.getItem("passio_uid");
    if (!(typeof u === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u))) return false;
    // Adoption en cours (`adopterCompteConnecte` vient de purger et recharger) :
    // ce compte-là est VIVANT, sa restauration attend seulement le réseau.
    if (localStorage.getItem(CLE_RESTAURATION_REQUISE)) return false;
    if (sessionStorage.getItem("passio_sortie_compte_v1")) return false;
    sessionStorage.setItem("passio_sortie_compte_v1", "1");
  } catch (e) { return false; }
  try { if (window.tel && window.tel.action) window.tel.action("compte_sans_session_sortie", {}); } catch (e) {}
  try { annoncerRechargement(); } catch (e) {}
  try { purgerJetonAuthLocal(); } catch (e) {}
  Promise.resolve()
    .then(function () { return purgeAccountScopedData(); })
    .catch(function () {})
    .then(function () {
      try { poserIntentionAuth("signin"); } catch (e) {}
      try { location.reload(); } catch (e) {}
    });
  return true;
}

// ======== UNE SESSION QUI FINIT AILLEURS (ETAT-02 / R19, 2026-11-10) ========
// Quand le démarrage trouve une session, `boot()` rend la main AVANT d'enregistrer
// `onAuthStateChange` : la fin de cette session n'était entendue par personne. Or
// elle arrive sans geste ici — déconnexion « partout » faite ailleurs, jeton révoqué,
// rafraîchissement refusé : le SDK retire la session et émet `SIGNED_OUT`. L'écran
// restait « connecté », les lectures privées rendaient vide, les écritures partaient
// en 401. On pose alors le mode « session expirée » (lecture seule, files gardées,
// bandeau « Se reconnecter ») — jamais une purge.
// ⚠️ AUCUNE requête dans le rappel (verrou auth du SDK) : `setTimeout(…, 0)`.
// ⚠️ Pas pendant une déconnexion ou un rechargement annoncés (`rechargementImminent`),
// ni pour un visiteur. Enregistré une seule fois par page.
function _ecouterFinDeSession() {
  if (window._finDeSessionEcoutee) return;
  try {
    if (!(supa && supa.auth && typeof supa.auth.onAuthStateChange === "function")) return;
    window._finDeSessionEcoutee = true;
    supa.auth.onAuthStateChange(function (event, session) {
      // Révocation synchrone sur le chemin qui démarre déjà connecté aussi.
      // Aucun appel SDK ici : seul le bandeau de fin de session reste différé.
      if (typeof passioMediaProteges !== "undefined" && passioMediaProteges) passioMediaProteges.authChanged(session, event);
      if (event !== "SIGNED_OUT") return;
      setTimeout(function () {
        try {
          if (typeof rechargementImminent === "function" && rechargementImminent()) return;
          if (window._suppressionEnCours) return;
          if (!_compteAuthReel()) return;
          if (typeof poserSessionExpiree === "function") poserSessionExpiree("signed_out");
          _poserBandeauSessionExpiree();
        } catch (e) { try { diagLog("fin de session : " + (e && e.message)); } catch (_) {} }
      }, 0);
    });
  } catch (e) { window._finDeSessionEcoutee = false; }
}

// Le bandeau vit entre la barre du haut et `#appMain`, en flux (l'app-shell
// est une colonne flex) : il pousse le contenu, il ne le recouvre pas. Styles
// en ligne, fonds OPAQUES (le contrôle de contraste ignore l'alpha) — et pas
// une ligne dans `styles.css`, dont le bloc UI-4A5 doit rester le dernier.
function _poserBandeauSessionExpiree() {
  if (document.getElementById("sessionExpireeBandeau")) return;
  var top = document.querySelector(".app-topbar");
  if (!top || !top.parentNode) return;
  var b = document.createElement("div");
  b.id = "sessionExpireeBandeau";
  b.setAttribute("role", "status");
  b.style.cssText = "display:flex;align-items:center;gap:10px;padding:8px 14px;background:#fff4e5;color:#6b3f00;border-bottom:1px solid #f0c48a;font-size:13px;line-height:1.3;flex:0 0 auto;";
  var t = document.createElement("span");
  t.style.flex = "1";
  t.textContent = "Session expirée — lecture seule jusqu'à ta reconnexion.";
  var btn = document.createElement("button");
  btn.type = "button";
  btn.id = "sessionExpireeReconnecter";
  btn.className = "btn primary";
  btn.style.cssText = "padding:6px 12px;font-size:13px;white-space:nowrap;";
  btn.textContent = "Se reconnecter";
  btn.addEventListener("click", function () { try { reconnecterSession(); } catch (e) {} });
  b.appendChild(t);
  b.appendChild(btn);
  top.parentNode.insertBefore(b, top.nextSibling);
}

// Fonction robuste pour lancer le tour quoi qu'il arrive
//
// ⚠️ LE TOUR LONG N'EST JAMAIS IMPOSÉ EN V2, ET LA RÈGLE VIT ICI — PAS CHEZ SES
// APPELANTS (2026-09-12). Spec §8 : « le tour long actuel ne doit pas suivre
// l'inscription, la compréhension doit venir du produit lui-même ». Elle avait
// été posée le 2026-08-23 dans `onbFinish`, qui marquait `tourSeen = true` au
// lieu d'appeler ici — et le commentaire d'`onbFinish` disait déjà pourquoi
// sauter le seul appel ne suffisait pas : `launchTourSafe` a QUATRE appelants,
// les trois autres sont gardés par `if (!state.tourSeen)`, donc laisser le
// drapeau à false les laissait relancer le tour.
//
// ⚠️ CE REMÈDE EST MORT AVEC « CONFIRM EMAIL » (2026-08-30), ET PERSONNE NE L'A
// VU. `signUp` ne rend plus de session : un compte neuf n'atteint JAMAIS
// `onbFinish` — il revient par le lien de confirmation ou par « Se connecter »,
// et `adopterCompteConnecte` PURGE `STATE_KEY` (donc `tourSeen`) puis recharge.
// `boot()` entre alors directement dans l'app, pose `onboarded = true`, et
// `emoji-misc.js` appelle `initApp()` ~600 ms plus tard : `tourSeen` est faux,
// le tour historique s'ouvre par-dessus le Fil. Mesuré en production le
// 2026-09-12 sur le compte créé à 11:06 — « Étape 1 / 5 », reproduit au banc.
//
// La règle est donc exprimée là où le tour se DÉCIDE, une seule fois : aucun
// appelant, présent ou futur, ne peut plus l'imposer. Le tour reste lançable à
// la main par « Tour démo » (`startTour`, panneau de dev) — c'est un geste, pas
// une imposition — et la coupure `PASSIO_ONBOARDING_V2 = false` rend le
// parcours historique à l'octet près, `onbFinish` compris.
function launchTourSafe() {
  if (typeof onbV2Actif === "function" && onbV2Actif()) return;
  function tryLaunch() {
    var overlay = document.getElementById("tourOverlay");
    if (!overlay) { setTimeout(tryLaunch, 500); return; }
    // Forcer retrait de tout ce qui bloque
    var l = document.getElementById("landing"); if (l) l.classList.remove("active");
    var o = document.getElementById("onboarding"); if (o) o.classList.remove("active");
    var d = document.getElementById("devPanel"); if (d) d.classList.remove("active");
    // Lancer le tour
    tourIdx = 0;
    overlay.classList.add("active");
    showTour();
  }
  setTimeout(tryLaunch, 800);
}

function exitLanding() {
  document.getElementById("landing").classList.remove("active");
  state.landingSeen = true;
  saveState();
  if (!state.onboarded) {
    document.getElementById("onboarding").classList.add("active");
    onbStepIdx = 0;
    showOnbStep(onbSteps[0]);
  } else {
    try { purgeConvDuplicates(); } catch(e) {} // nettoyer les doublons au boot
    try { renderEverything(); } catch(e) {}
    document.body.classList.add("screen-feed-active");
    try { if (typeof supaInit === "function") supaInit(); } catch(e) {}
    // ✅ LANCER LE TOUR SEULEMENT SI C'EST LA PREMIÈRE VISITE
    if (!state.tourSeen) {
      state.tourSeen = true;
      saveState();
      launchTourSafe();
    }
  }
}

// Accès direct : pré-remplit tout et lance l'app immédiatement (utile pour les démos répétées)
function skipToApp() {
  state.user.name = state.user.name || "Benjamin";
  state.user.birthYear = state.user.birthYear || 1995;
  state.landingSeen = true;
  state.onboarded = true;
  // Sélectionne 3 passions par défaut si pas déjà fait
  if (!state.user.profiles || state.user.profiles.length === 0) {
    const defaultPassions = ["voyage", "musique", "photo"];
    defaultPassions.forEach(pid => {
      const p = passionById(pid);
      if (!p) return;
      const np = {
        id: uid(),
        name: state.user.name,
        passion: pid,
        emoji: p.emoji,
        bio: `Profil ${p.label}`,
        color: p.color,
        createdAt: Date.now(),
      };
      state.user.profiles.push(np);
    });
    state.user.currentProfileId = state.user.profiles[0].id;
  }
  saveState();
  document.getElementById("landing").classList.remove("active");
  document.getElementById("onboarding").classList.remove("active");
  try { renderEverything(); } catch(e) {}
  document.body.classList.add("screen-feed-active");
  try { if (typeof supaInit === "function") supaInit(); } catch(e) {}
  // ✅ LANCER LE TOUR SEULEMENT SI C'EST LA PREMIÈRE VISITE
  if (!state.tourSeen) {
    state.tourSeen = true;
    saveState();
    launchTourSafe();
  }
}

// ======== STORIES ========
// Identifiant de l'utilisateur courant côté stories (auth Supabase ou "me").
function _myStoryAuthorId() {
  return (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
}

// Regroupe state.seed.stories PAR AUTEUR (façon Instagram) : une seule bulle par
// profil, qui contient toutes ses stories. L'ordre des groupes suit l'activité
// la plus récente (les stories sont déjà unshift => plus récentes en tête).
// Dans chaque groupe, on joue de la plus ancienne à la plus récente.
function buildStoryGroups() {
  // ⚠️ LE BLOCAGE S'APPLIQUE ICI, ET NULLE PART AILLEURS POUR LES STORIES.
  // Cette fonction est la source UNIQUE du rail (renderStories) ET du visionneur
  // (openStoryGroup / openStoryViewerAt / playCurrentStory) : filtrer ici couvre
  // les quatre. Avant le 2026-08-30 il n'y avait AUCUN filtre — bloquer quelqu'un
  // laissait sa bulle en tête du fil et son contenu s'ouvrait en plein écran,
  // alors que `isBlocked` (app-02) annonçait en commentaire couvrir les stories
  // et l'appliquait déjà à dix-sept autres endroits. La garantie était écrite,
  // pas tenue.
  const stories = (state.seed.stories || []).filter(s =>
    !(typeof isBlocked === "function" && isBlocked(s.authorId)));
  const map = new Map();
  const order = [];
  stories.forEach(s => {
    const id = String(s.authorId || "unknown");
    if (!map.has(id)) {
      const u = userById(s.authorId) || {};
      map.set(id, {
        authorId: s.authorId,
        name: s.authorName || u.name || "Passionné",
        emoji: s.authorEmoji || u.profileEmoji || "✨",
        color: s.authorColor || u.avatar || "#8b5cf6",
        stories: [],
      });
      order.push(id);
    }
    map.get(id).stories.push(s);
  });
  const groups = order.map(id => map.get(id));
  groups.forEach(g => g.stories.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)));
  // Instagram : les groupes entièrement vus passent EN FIN de barre (tri stable,
  // l'ordre d'activité est conservé dans chaque partition). `allSeen` est posé
  // sur le groupe pour que renderStories/le viewer n'aient pas à recalculer.
  const seen = (state.user && state.user.seenStories) || [];
  groups.forEach(g => { g.allSeen = g.stories.every(s => seen.includes(s.id)); });
  // Anneau VERT (Instagram) : une story « Amis proches » pas encore vue dans le groupe.
  groups.forEach(g => { g.proches = g.stories.some(s => s && s.audience === "proches" && !seen.includes(s.id)); });
  return groups.filter(g => !g.allSeen).concat(groups.filter(g => g.allSeen));
}

// Miniature de la bulle d'un groupe : la story la plus récente avec un visuel,
// sinon l'emoji du profil.
function _storyBubbleInner(g) {
  const withMedia = g.stories.slice().reverse().find(s => s.media && s.mediaType !== "video");
  if (withMedia) {
    return `<img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(passioMediaProteges.route(withMedia.media,{type:"stories",id:withMedia.id}))}="${safeUrlAttr(passioMediaProteges.route(withMedia.media,{type:"stories",id:withMedia.id}))}" alt="${escapeHtml(g.name)}" onerror="this.style.display='none'"/>`;
  }
  const withPhoto = g.stories.slice().reverse().find(s => s.photo);
  if (withPhoto) {
    // `photo` est un identifiant d'exemple : hors de la liste servie par PASSIO, `imageDemo` rend null et l'emoji reste.
    const photoUrl = imageDemo(withPhoto.photo, "mini");
    if (photoUrl) return `<img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(photoUrl)}="${safeUrlAttr(photoUrl)}" alt="${escapeHtml(g.name)}" onerror="this.style.display='none'"/>`;
  }
  // `profiles.emoji` est un champ libre d'un autre compte (aucune contrainte en base) :
  // ce retour part tel quel dans le HTML du rail (audit 2026-11-06).
  return escapeHtml(g.emoji || "✨");
}

function renderStories() {
  // Chercher #storiesRowFeed (feed) OU #storiesRow (explorer)
  const row = $("#storiesRowFeed") || $("#storiesRow");
  if (!row) return;
  const groups = buildStoryGroups();
  const myId = String(_myStoryAuthorId());

  // Mon groupe (toutes MES stories) : affiché UNE SEULE fois via la bulle "Ta story".
  // Les autres profils suivent, un par bulle.
  const myGroup = groups.find(g => String(g.authorId) === myId || String(g.authorId) === "me");
  const others = groups.filter(g => g !== myGroup);

  const me = (typeof currentProfile === "function" && currentProfile()) || {};
  const myColor = (myGroup && myGroup.color) || me.color || "#8b5cf6";
  const myEmoji = (myGroup && myGroup.emoji) || me.emoji || "✨";
  const myAvatar = (state.user && state.user.general && state.user.general.avatarPhoto) || me.avatarPhoto || "";
  const myAvatarHtml = myAvatar
    ? `<img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(myAvatar)}="${safeUrlAttr(myAvatar)}" alt="Moi" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" onerror="this.style.display='none'"/>`
    : escapeHtml(myEmoji);

  let html;
  if (myGroup && myGroup.stories.length) {
    // J'ai déjà des stories : la bulle ouvre MON groupe ; le petit "+" en ajoute une.
    // Anneau dégradé tant que je n'ai pas regardé ma propre story, gris ensuite (Instagram).
    const allSeen = !!myGroup.allSeen;
    html = `
      <div class="story-item" onclick="openStoryGroup('${escapeJsArg(escapeHtml(String(myGroup.authorId)))}')" title="Voir ta story">
        <div class="story-ring ${allSeen ? "seen" : ""}${myGroup.proches ? " proches" : ""}">
          <div class="story-inner" style="background:${myColor};">${myAvatarHtml}</div>
        </div>
        <button class="story-add-badge" onclick="event.stopPropagation();meOpen('story')" aria-label="Ajouter une story">+</button>
        <div class="story-label">Ta story</div>
      </div>
    `;
  } else {
    // Pas encore de story : bulle de création.
    html = `
      <div class="story-item" onclick="meOpen('story')" title="Créer une story">
        <div class="story-ring create">
          <div class="story-inner" style="background:${myColor};">${myAvatarHtml}</div>
        </div>
        <div class="story-label">Ta story</div>
      </div>
    `;
  }

  // Live vidéo : les directs EN COURS, mêlés aux autres bulles de la barre.
  // ⚠️ La bulle « Live » de CRÉATION a été retirée le 2026-08-28, sur demande de
  // Benjamin : lancer un live est une action de création, sa place est dans le
  // « + » central avec les autres formats — pas en tête de la barre des stories,
  // qui montre ce que les gens PUBLIENT. L'entrée vit désormais dans le
  // sélecteur « Créer » → « Plus » → « Live vidéo » (js/ui-v2-shell.js).
  // Ne PAS la remettre ici : ce serait un doublon, et c'est exactement ce qui a
  // été retiré. Les directs réels, eux, restent affichés ci-dessous.
  if (typeof _vliveChipsHtml === "function") { try { html += _vliveChipsHtml(); } catch (e) {} }

  html += others.map(g => {
    const allSeen = !!g.allSeen;
    return `
      <div class="story-item" onclick="openStoryGroup('${escapeJsArg(g.authorId)}')">
        <div class="story-ring ${allSeen ? "seen" : ""}${g.proches ? " proches" : ""}">
          <div class="story-inner" style="background: ${_cssColor(g.color)};">${_storyBubbleInner(g)}</div>
        </div>
        <div class="story-label">${escapeHtml(g.name.split(" ")[0])}</div>
      </div>
    `;
  }).join("");

  // Perf : renderStories est rappelée par CHAQUE renderFeed (refresh 60 s,
  // filtres, realtime) — reconstruire des bulles identiques re-décode les
  // avatars (flash visible) et invalide le layout pour rien.
  if (row._lastHtml !== html) { row.innerHTML = html; row._lastHtml = html; }
  const rowFeed = $("#storiesRowFeed");
  if (rowFeed && rowFeed !== row && rowFeed._lastHtml !== html) { rowFeed.innerHTML = html; rowFeed._lastHtml = html; }
}

// ======== CRÉATION DE STORY ========
const STORY_BGS = [
  "linear-gradient(135deg,#7c3aed,#a78bfa)",
  "linear-gradient(135deg,#ec4899,#f97316)",
  "linear-gradient(135deg,#0ea5e9,#22d3ee)",
  "linear-gradient(135deg,#10b981,#84cc16)",
  "linear-gradient(135deg,#f43f5e,#fb7185)",
  "linear-gradient(135deg,#1e293b,#475569)",
  // Ajouts du 2026-11-26 — TOUJOURS en fin de liste : une story publiée porte
  // l'INDICE de son fond (overlay `{type:"bg", i}`), réordonner changerait le
  // fond des stories déjà en ligne.
  "linear-gradient(135deg,#f59e0b,#ef4444)",
  "linear-gradient(160deg,#0f172a,#7c3aed)",
  "linear-gradient(135deg,#fde68a,#f472b6)",
  "linear-gradient(135deg,#14b8a6,#6366f1)",
];
let _storyBg = STORY_BGS[0];

function openStoryComposer() {
  _storyBg = STORY_BGS[0];
  const swatches = STORY_BGS.map((bg, i) =>
    `<button class="story-bg-swatch ${i === 0 ? "active" : ""}" data-bg="${escapeHtml(bg)}" style="background:${bg};" onclick="selectStoryBg(this)" aria-label="Fond ${i + 1}"></button>`
  ).join("");
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Créer une story</div>
    <div class="modal-subtitle">Visible 24 h par ta communauté.</div>
    <div class="story-compose-preview" id="storyPreview" style="background:${_storyBg};">
      <div id="storyPreviewText">Ton texte ici…</div>
    </div>
    <div class="story-bg-row">${swatches}</div>
    <textarea class="textarea" id="storyComposeText" maxlength="180" placeholder="Quoi de neuf dans ta passion ?" oninput="_onStoryComposeInput(this)" style="margin-top:10px;min-height:64px;"></textarea>
    <button class="btn primary block" style="margin-top:12px;" onclick="publishStoryFromComposer()">Publier ma story</button>
  `);
}

function _onStoryComposeInput(ta) {
  const prev = document.getElementById("storyPreviewText");
  if (prev) prev.textContent = ta.value || "Ton texte ici…";
}

function selectStoryBg(btn) {
  _storyBg = btn.getAttribute("data-bg") || STORY_BGS[0];
  document.querySelectorAll(".story-bg-swatch").forEach(s => s.classList.remove("active"));
  btn.classList.add("active");
  const prev = document.getElementById("storyPreview");
  if (prev) prev.style.background = _storyBg;
}

function publishStoryFromComposer() {
  const ta = document.getElementById("storyComposeText");
  const text = (ta && ta.value || "").trim();
  if (text.length < 1) { toast("Écris quelque chose pour ta story"); return; }
  if (contientInterdit(text)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }
  const p = (typeof currentProfile === "function" && currentProfile()) || {};
  const story = {
    id: "story_" + uid(),
    authorId: (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me",
    authorName: p.name || state.user.name || "Moi",
    authorEmoji: p.emoji || "✨",
    authorColor: p.color || "#8b5cf6",
    text, content: text,
    bg: _storyBg,
    emoji: p.emoji || "✨",
    passion: p.passion || null,
    createdAt: Date.now(),
    fromSupabase: false,
  };
  state.seed.stories = state.seed.stories || [];
  state.seed.stories.unshift(story);
  // Rendre l'auteur résoluble par userById() (pour les rendus qui s'y fient)
  try {
    const meId = story.authorId;
    state.seed.users = (state.seed.users || []).filter(u => u.id !== meId);
    state.seed.users.push({ id: meId, name: story.authorName, profileEmoji: story.authorEmoji, avatar: story.authorColor });
  } catch(e) {}
  saveState();
  closeModal();
  try { renderStories(); } catch(e) {}
  _publierStoryAvecVerdict(story);
}

// ⚠️ « STORY PUBLIÉE » N'EST DIT QUE SI LE SERVEUR L'A ÉCRITE (CONT-06,
// 2026-09-14). Les deux composeurs appelaient `supaPublishStory` sans attendre
// ni lire son verdict, puis annonçaient la publication : un refus (RLS,
// média non uploadé, réseau) laissait une story visible sur cet appareil
// seulement, annoncée comme publiée. Optimiste à l'écran, puis le verdict : un
// échec retire la story locale et le dit. Sans compte réel ou sans SDK, la
// story reste locale et on le dit.
async function _publierStoryAvecVerdict(story) {
  const local = !window._supaReal || typeof supaPublishStory !== "function"
    || !(typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
  if (local) { toast("Story enregistrée sur cet appareil", "success"); return true; }
  let ok = false;
  try { ok = await supaPublishStory(story); } catch (e) { ok = false; }
  if (ok) { toast(story.audience === "proches" ? "Story publiée pour tes amis proches" : "Story publiée", "success"); return true; }
  state.seed.stories = (state.seed.stories || []).filter(function (s) { return s.id !== story.id; });
  saveState();
  try { renderStories(); } catch (e) {}
  toast("⚠️ Story non publiée — réessaie", "warning");
  try { if (typeof diagLog === "function") diagLog("story KO " + story.id); } catch (e) {}
  return false;
}

// Conservé pour compat : redirige vers l'éditeur média.
function openStudioAsStory() { meOpen("story"); }

// ════════════════════════════════════════════════════════════════════════
// ÉDITEUR MÉDIA façon Instagram — partagé par STORIES et BOBINES.
// Média (photo/vidéo) ou fond dégradé (story) + overlays déplaçables :
// texte, emoji, GIF. Publie en story (24h) ou en bobine (is_reel).
// ════════════════════════════════════════════════════════════════════════
var meState = { mode: "story", media: null, mediaType: null, bg: STORY_BGS[0], bgIdx: 0, overlays: [], dessin: [], filtre: "normal", _seq: 0 };
// État de la caméra live (capture façon Instagram).
var meCam = { stream: null, facing: "user", recorder: null, chunks: [], recording: false, recTimer: null, recStart: 0, holdTimer: null, maxTimer: null, _boundShutter: false };
// Outils de la capture (colonne de gauche + flash), façon appareil photo
// Instagram (2026-11-27). Remis à zéro à chaque ouverture de l'éditeur.
//   boomerang   : story — un toucher = courte vidéo en aller-retour ;
//   mainsLibres : story — un toucher lance la vidéo, un toucher l'arrête ;
//   minuteur    : 0 | 3 | 10 secondes avant le déclenchement ;
//   duree       : bobine — durée maximale (15 | 30 | 60 s) ;
//   flash       : torche si la caméra en a une, sinon l'écran éclaire.
//   prises      : bobine — plusieurs prises à la suite (toucher = filmer, toucher = pause,
//                 « Terminer » = aperçu) ; un seul enregistreur, mis en pause entre deux prises.
var meCap = { boomerang: false, mainsLibres: false, minuteur: 0, duree: 60, flash: false, prises: false, compteTimer: null, compteReste: 0, boomEnCours: false, boomTimer: null, nbBrouillons: 0, brouillonEnCours: false };
var ME_DUREES_BOBINE = [15, 30, 60];
var ME_MINUTEURS = [0, 3, 10];

// LOT-15 (audit UX/UI du 2026-11-10, CRE-C10) : avant « Publier », une ligne dit
// POUR QUI et COMBIEN DE TEMPS — « Visible 24 h par ta communauté · 🎸 Musique ».
// Un compte privé lit « par tes abonnés ». Texte calculé ici, jamais saisi.
function ligneAudience(mode) {
  var prive = !!(state.user && state.user.general && state.user.general.isPrivate);
  var qui = prive ? "tes abonnés" : "ta communauté";
  var prof = (typeof currentProfile === "function") ? currentProfile() : null;
  var p = (prof && prof.passion && typeof passionById === "function") ? passionById(prof.passion) : null;
  var passion = (p && p.label && mode === "story") ? " · " + (p.emoji ? p.emoji + " " : "") + p.label : "";
  return (mode === "story" ? "Visible 24 h par " : "Visible par ") + qui + passion;
}
function peindreLigneAudience(bouton, mode) {
  if (!bouton || !bouton.parentNode) return;
  var id = "ligneAudience_" + (bouton.id || mode);
  var l = document.getElementById(id);
  if (!l) { l = document.createElement("p"); l.id = id; l.className = "ligne-audience"; bouton.parentNode.insertBefore(l, bouton); }
  l.textContent = ligneAudience(mode);
}

function meOpen(mode) {
  // ⚠️ GARDE AVANT TOUT LE RESTE. `mePublish` était gardée, pas `meOpen` — or
  // c'est `meOpen` qui ouvre l'éditeur média en `phase-capture`, donc qui
  // déclenche la demande d'accès CAMÉRA. Mesuré le 2026-09-01 : un visiteur
  // sans compte touchant « Ta story » dans la rangée du Fil se retrouvait dans
  // la capture caméra plein écran, à une tape de l'entrée directe. Deux règles
  // du lot y passaient d'un coup — « aucune demande de permission à l'entrée »
  // et « l'inscription arrive au moment de l'action engageante », publier une
  // story en étant une. Rien à voir avec un écran : `screen-feed` reste actif,
  // seul `#mediaEditor` se pose par-dessus — un contrôle d'écran ne le voit pas.
  if (window.requireAuthentication && !requireAuthentication(mode === "bobine" ? "bobine" : "publier")) return;
  _meMontageDemonter();
  meState = { mode: mode || "story", media: null, mediaType: null, bg: STORY_BGS[0], bgIdx: 0, overlays: [], dessin: [], filtre: "normal", _seq: 0, source: null, montage: null };
  // Une ouverture repart d'un écran LIBRE : un drapeau d'écriture de brouillon resté
  // levé rendrait le geste retour inerte pour toute la session.
  meCap.brouillonEnCours = false;
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  ed.classList.remove("me-video", "me-montage");
  document.getElementById("meMedia").innerHTML = "";
  document.getElementById("meOverlays").innerHTML = "";
  _meDessinRendre();
  // Fond noir pendant la capture (pas le dégradé de l'ancien composer).
  document.getElementById("meCanvas").style.background = "#000";
  // Placeholder gardé masqué : il ne sert que de fallback si la caméra échoue.
  document.getElementById("mePlaceholder").classList.add("hidden");
  // Outils de capture : chaque ouverture repart d'un appareil photo « neutre ».
  _meAnnulerCompte();
  _meBoomerangAbandonner();
  meCam._flashEnCours = false;
  meCap.boomerang = false; meCap.mainsLibres = false; meCap.minuteur = 0; meCap.duree = 60; meCap.flash = false; meCap.prises = false; meCap.boomEnCours = false;
  // Phase capture par défaut (le loader caméra s'affiche le temps de l'init).
  meFermerDessin();
  ed.classList.remove("phase-edit", "me-recording", "me-cam-on", "me-no-cam", "me-fond", "me-texte-ouvert", "me-dessin", "me-filtres-ouverts", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises");
  ed.classList.add("me-vide");
  _meAppliquerMode(mode);
  _meTeReinitialiser();
  // Entrée d'historique : ce panneau recouvre tout, CAMÉRA ALLUMÉE. Sans elle,
  // le geste de retour ne le fermait pas — l'écran changeait dessous et
  // l'objectif restait actif.
  if (!ed.classList.contains("open")) pushOverlayHistory("media", "#media");
  ed.classList.add("open", "phase-capture");
  ed.setAttribute("aria-hidden", "false");
  lockBodyScroll("mediaEditor");
  _meBindShutter();
  _meBrancherGlisseModes();
  _mePeindreFiltres();
  _meMajRail();
  _meMajRetour();
  _meMajModes(true);   // l'éditeur vient d'être affiché : l'onglet actif se centre maintenant
  _meMajBrouillons();
  meStartCamera();
}

// ── MODE (story | bobine) — UNE fonction pour l'ouverture ET pour les onglets ──
// Tout ce qui dépend du mode est posé ici : textes, galerie (une bobine est une
// vidéo), outils du rail, consigne. Changer d'onglet ne rallume PAS la caméra.
function _meAppliquerMode(mode) {
  var isBob = (mode === "bobine");
  meState.mode = isBob ? "bobine" : "story";
  var ed = document.getElementById("mediaEditor");
  if (ed) { ed.classList.toggle("me-mode-bobine", isBob); ed.classList.toggle("me-mode-story", !isBob); }
  var phTitle = document.getElementById("mePhTitle"); if (phTitle) phTitle.textContent = isBob
    ? "Ajoute une vidéo pour ta bobine" : "Ajoute une photo ou une vidéo";
  // Bobine = VIDÉO uniquement (galerie filtrée sur les vidéos, pas de photo).
  var mediaInput = document.getElementById("meMediaInput"); if (mediaInput) mediaInput.accept = isBob ? "video/*" : "image/*,video/*";
  var galThumb = document.getElementById("meGalleryThumb"); if (galThumb) galThumb.setAttribute("aria-label", isBob ? "Choisir une vidéo" : "Choisir dans la galerie");
  var gradBtn = document.getElementById("meGradientBtn"); if (gradBtn) gradBtn.style.display = isBob ? "none" : "";
  var title = document.getElementById("meTitle"); if (title) title.textContent = isBob ? "Bobine" : "Story";
  var pub = document.getElementById("mePublishBtn");
  if (pub) pub.textContent = isBob ? "Publier ma bobine" : "Publier ma story";
  try { peindreLigneAudience(pub, isBob ? "bobine" : "story"); } catch (e) {}
  try { _mePeindreBoutonProches(); } catch (e) {}
  // Les outils propres à la story s'éteignent en passant à la bobine.
  if (isBob) { meCap.boomerang = false; meCap.mainsLibres = false; }
  else meCap.prises = false;
  _meMajRail();
  _meMajModes();
  _meMajConsigne();
}

// Onglets du bas : Publier · Story · Bobine · Live. Story et Bobine se changent
// SUR PLACE (même caméra) ; Publier et Live rendent la main aux moteurs
// existants (Studio, direct) — l'éditeur se ferme d'abord, caméra comprise.
function meChoisirMode(m) {
  var ed = document.getElementById("mediaEditor");
  if (!ed || !ed.classList.contains("open") || !ed.classList.contains("phase-capture")) return;
  if (meCam.recording || meCap.compteTimer || meCap.boomEnCours || meCam._flashEnCours) return;   // pas en plein tournage
  // ⚠️ La suite part 80 ms APRÈS la fermeture (même patron que les capsules des
  // bobines) : `meClose()` rend son entrée d'historique par un retour différé, et
  // une navigation posée avant lui laisserait cette entrée orpheline sous l'écran
  // suivant — un geste retour sans effet.
  if (m === "post") {
    meClose();
    setTimeout(function () {
      if (typeof ouvrirStudioPublication !== "function" || !ouvrirStudioPublication()) { try { goTo("studio"); } catch (e) {} }
    }, 80);
    return;
  }
  if (m === "live") {
    if (typeof startVideoLive !== "function") { toast("Le direct n'est pas disponible ici"); return; }
    meClose();
    setTimeout(function () { startVideoLive(); }, 80);
    return;
  }
  if (m !== "story" && m !== "bobine") return;
  if (meState.mode === m) { _meMajModes(); return; }
  _meAppliquerMode(m);
}
function _meMajModes(sansAnimation) {
  var bande = document.getElementById("meModes"); if (!bande) return;
  var actif = null;
  bande.querySelectorAll(".me-mode").forEach(function (b) {
    var oui = b.getAttribute("data-mode") === meState.mode;
    b.classList.toggle("actif", oui);
    b.setAttribute("aria-selected", oui ? "true" : "false");
    if (oui) actif = b;
  });
  // L'onglet actif se place au CENTRE de la bande (comme Instagram).
  if (actif && bande.clientWidth) {
    var cible = actif.offsetLeft - (bande.clientWidth - actif.offsetWidth) / 2;
    try { bande.scrollTo({ left: cible, behavior: sansAnimation ? "auto" : "smooth" }); } catch (e) { bande.scrollLeft = cible; }
  }
}
// Glisser sur la scène (capture seulement) passe de Story à Bobine et retour.
function _meBrancherGlisseModes() {
  if (meCam._boundGlisse) return;
  var c = document.getElementById("meCanvas"); if (!c) return;
  meCam._boundGlisse = true;
  var depart = null;
  c.addEventListener("pointerdown", function (e) {
    var ed = document.getElementById("mediaEditor");
    depart = (ed && ed.classList.contains("phase-capture") && e.isPrimary !== false) ? { x: e.clientX, y: e.clientY, t: Date.now() } : null;
  });
  c.addEventListener("pointerup", function (e) {
    var d = depart; depart = null;
    if (!d) return;
    var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - d.t > 700) return;
    meChoisirMode(dx < 0 ? "bobine" : "story");
  });
  c.addEventListener("pointercancel", function () { depart = null; });
}

// ── RAIL D'OUTILS (colonne de gauche) ───────────────────────────────────────
function _meBoomerangPossible() {
  return !!(window.MediaRecorder && window.HTMLCanvasElement && HTMLCanvasElement.prototype.captureStream);
}
function _meMajRail() {
  var ed = document.getElementById("mediaEditor");
  document.querySelectorAll("#meRail .me-rail-btn[data-modes]").forEach(function (b) {
    var modes = " " + b.getAttribute("data-modes") + " ";
    var montre = modes.indexOf(" " + meState.mode + " ") !== -1;
    if (b.id === "meBoomBtn" && !_meBoomerangPossible()) montre = false;
    if (b.id === "meBrouillonsBtn" && !(meCap.nbBrouillons > 0)) montre = false;
    b.hidden = !montre;
  });
  var poser = function (id, actif) {
    var b = document.getElementById(id); if (!b) return;
    b.classList.toggle("actif", !!actif); b.setAttribute("aria-pressed", actif ? "true" : "false");
  };
  poser("meBoomBtn", meCap.boomerang);
  poser("meMainsBtn", meCap.mainsLibres);
  poser("mePrisesBtn", meCap.prises);
  var pastB = document.getElementById("meBrouillonsPastille"); if (pastB) pastB.textContent = meCap.nbBrouillons > 0 ? String(meCap.nbBrouillons) : "";
  var btnB = document.getElementById("meBrouillonsBtn"); if (btnB) btnB.setAttribute("aria-label", "Mes brouillons" + (meCap.nbBrouillons > 0 ? " (" + meCap.nbBrouillons + ")" : ""));
  poser("meEffetsBtn", !!(ed && ed.classList.contains("me-filtres-ouverts") && ed.classList.contains("phase-capture")));
  var min = document.getElementById("meMinuteurBtn");
  if (min) {
    min.classList.toggle("actif", meCap.minuteur > 0);
    min.setAttribute("aria-label", meCap.minuteur ? "Minuteur : " + meCap.minuteur + " secondes" : "Minuteur désactivé");
    var past = document.getElementById("meMinuteurPastille"); if (past) past.textContent = meCap.minuteur ? meCap.minuteur + " s" : "";
    var libMin = document.getElementById("meMinuteurLib"); if (libMin) libMin.textContent = meCap.minuteur ? "Minuteur · " + meCap.minuteur + " s" : "Minuteur";
  }
  var dur = document.getElementById("meDureeBtn");
  if (dur) {
    dur.setAttribute("aria-label", "Durée maximale de la bobine : " + meCap.duree + " secondes");
    var ico = document.getElementById("meDureeIco"); if (ico) ico.textContent = String(meCap.duree);
    var libDur = dur.querySelector(".me-rail-lib"); if (libDur) libDur.textContent = "Durée · " + meCap.duree + " s";
  }
  var flash = document.getElementById("meFlashBtn");
  if (flash) {
    flash.classList.toggle("actif", meCap.flash); flash.setAttribute("aria-pressed", meCap.flash ? "true" : "false");
    flash.setAttribute("aria-label", meCap.flash ? "Flash activé" : "Flash désactivé");
  }
  // Choix gardé d'une ouverture à l'autre ; lu UNE fois (sans stockage, il vit en mémoire).
  if (meCap.railReplie == null) {
    meCap.railReplie = false;
    try { meCap.railReplie = localStorage.getItem("passio_me_rail_replie") === "1"; } catch (e) {}
  }
  var replie = !!meCap.railReplie;
  if (ed) ed.classList.toggle("me-rail-replie", replie);
  var plier = document.getElementById("meRailPlier");
  if (plier) { plier.setAttribute("aria-expanded", replie ? "false" : "true"); plier.setAttribute("aria-label", replie ? "Afficher les noms des outils" : "Masquer les noms des outils"); }
}
// La consigne sous le déclencheur dit TOUJOURS ce que fait le prochain toucher.
function _meMajConsigne() {
  var h = document.getElementById("meCaptureHint"); if (!h) return;
  var ed = document.getElementById("mediaEditor");
  var cam = !!(ed && ed.classList.contains("me-cam-on"));
  var t;
  if (meCap.boomEnCours) t = "Création du boomerang…";
  else if (meCap.compteTimer) t = "Touche le bouton pour annuler";
  else if (meCam.recording && meCam.enPause) t = meCap.minuteur
    ? "Appuie · la suite démarre dans " + meCap.minuteur + " s · « Terminer » pour l'aperçu"
    : "Appuie pour filmer la suite · « Terminer » pour l'aperçu";
  else if (meCam.recording && _mePlusieursPrises()) t = "Appuie pour mettre en pause";
  else if (meCam.recording) t = "Appuie pour arrêter";
  else if (!cam) t = meState.mode === "bobine" ? "Appuie pour choisir une vidéo" : "Appuie pour choisir une photo ou une vidéo";
  else if (meCap.minuteur) {
    // Minuteur armé : tout part au relâché, après le décompte (un maintien ne filme pas).
    var quoi = (meState.mode === "bobine" || meCap.mainsLibres) ? "la vidéo démarre" : (meCap.boomerang ? "boomerang" : "photo");
    t = "Appuie · " + quoi + " dans " + meCap.minuteur + " s";
  }
  else if (_mePlusieursPrises()) t = "Appuie pour filmer une prise · appuie encore pour la mettre en pause";
  else if (meState.mode === "bobine") t = "Appuie pour filmer · appuie encore pour arrêter";
  else if (meCap.boomerang) t = "Appuie pour un boomerang";
  else if (meCap.mainsLibres) t = "Appuie pour filmer · appuie encore pour arrêter";
  else t = "Appuie pour une photo · maintiens pour une vidéo";
  h.textContent = t;
}
function meBasculerBoomerang() {
  if (meState.mode !== "story" || meCam.recording || meCap.boomEnCours) return;
  if (!_meBoomerangPossible()) { toast("Boomerang indisponible sur cet appareil"); return; }
  meCap.boomerang = !meCap.boomerang;
  if (meCap.boomerang) meCap.mainsLibres = false;   // un seul sens pour le toucher
  _meMajRail(); _meMajConsigne();
}
function meBasculerMainsLibres() {
  if (meState.mode !== "story" || meCam.recording || meCap.boomEnCours) return;
  meCap.mainsLibres = !meCap.mainsLibres;
  if (meCap.mainsLibres) meCap.boomerang = false;
  _meMajRail(); _meMajConsigne();
}
function meChangerMinuteur() {
  if (meCam.recording || meCap.boomEnCours) return;
  _meAnnulerCompte();
  meCap.minuteur = ME_MINUTEURS[(ME_MINUTEURS.indexOf(meCap.minuteur) + 1) % ME_MINUTEURS.length];
  _meMajRail();   // la pastille du bouton dit la durée : pas de toast par-dessus le déclencheur
  _meMajConsigne();
}
function meChangerDuree() {
  if (meState.mode !== "bobine" || meCam.recording) return;
  meCap.duree = ME_DUREES_BOBINE[(ME_DUREES_BOBINE.indexOf(meCap.duree) + 1) % ME_DUREES_BOBINE.length];
  _meMajRail();   // le rond du bouton porte le nombre de secondes
}
// Effets = la rangée de filtres, repliée par défaut (l'écran de capture reste net).
function meBasculerEffets() {
  var ed = document.getElementById("mediaEditor");
  if (!ed || !ed.classList.contains("phase-capture") || meCam.recording) return;
  _mePeindreFiltres();
  ed.classList.toggle("me-filtres-ouverts");
  _meMajRail();
}
function meBasculerRail() {
  meCap.railReplie = !meCap.railReplie;
  try { localStorage.setItem("passio_me_rail_replie", meCap.railReplie ? "1" : "0"); } catch (e) {}
  _meMajRail();
}

// ── FLASH ──────────────────────────────────────────────────────────────────
// Torche matérielle quand la piste vidéo en propose une (caméra arrière,
// Android) ; sinon c'est l'ÉCRAN qui éclaire (caméra avant, iPhone) : plein
// blanc le temps d'une photo, anneau lumineux pendant une vidéo.
function meBasculerFlash() {
  if (meCam.recording) return;
  meCap.flash = !meCap.flash;
  _meMajRail();
}
function _meTorche(oui) {
  try {
    var piste = meCam.stream && meCam.stream.getVideoTracks && meCam.stream.getVideoTracks()[0];
    var caps = piste && piste.getCapabilities ? piste.getCapabilities() : null;
    if (!piste || !caps || !caps.torch) return Promise.resolve(false);
    // Un pilote qui ne répond jamais ne doit pas retenir la prise : 1 s, puis on fait sans.
    return Promise.race([
      piste.applyConstraints({ advanced: [{ torch: !!oui }] }).then(function () { return true; }, function () { return false; }),
      new Promise(function (res) { setTimeout(function () { res(false); }, 1000); })
    ]);
  } catch (e) { return Promise.resolve(false); }
}

// ── MINUTEUR ───────────────────────────────────────────────────────────────
function _meLancerCompte(secondes, puis) {
  _meAnnulerCompte();
  var el = document.getElementById("meCompte");
  var ed = document.getElementById("mediaEditor");
  meCap.compteReste = secondes;
  if (el) el.textContent = String(secondes);
  if (ed) ed.classList.add("me-compte-actif");
  setTimeout(_meMajConsigne, 0);   // après la pose du minuteur ci-dessous
  meCap.compteTimer = setInterval(function () {
    meCap.compteReste--;
    if (meCap.compteReste > 0) { if (el) el.textContent = String(meCap.compteReste); return; }
    _meAnnulerCompte();
    // L'éditeur a pu être fermé ou la caméra coupée pendant le décompte.
    var e2 = document.getElementById("mediaEditor");
    if (e2 && e2.classList.contains("open") && e2.classList.contains("phase-capture") && e2.classList.contains("me-cam-on")) puis();
  }, 1000);
}
function _meAnnulerCompte() {
  if (meCap.compteTimer) { clearInterval(meCap.compteTimer); meCap.compteTimer = null; }
  meCap.compteReste = 0;
  var el = document.getElementById("meCompte"); if (el) el.textContent = "";
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-compte-actif");
  _meMajConsigne();
}
// Enregistrement « verrouillé » : lancé par un toucher, il continue doigt levé.
function _meVerrouiller(oui) {
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.toggle("me-verrouille", !!oui);
  _meMajConsigne();
}
// Page masquée (appel entrant, changement d'application) : une prise verrouillée
// continuait « dans le vide » — horloge au-delà de la durée choisie, image figée.
// Elle s'arrête sur son aperçu ; un décompte ou un boomerang s'annule.
if (!window._meVeilleArmee) {
  window._meVeilleArmee = true;
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) return;
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("open")) return;
    try {
      if (meCap.compteTimer) _meAnnulerCompte();
      if (meCap.boomEnCours) { _meBoomerangAbandonner(); _meMajConsigne(); }
      if (meCam.recording && _mePlusieursPrises()) { if (!meCam.enPause) _meMettreEnPause(); }
      else if (meCam.recording) meStopRecording();
    } catch (e) { try { if (typeof diagLog === "function") diagLog("editeur en veille: " + ((e && e.message) || e)); } catch (_) {} }
  });
}
// Ce que fait UN toucher du déclencheur, selon le mode et les outils armés.
function _meDeclencher() {
  var action = function () {
    if (meState.mode === "story" && meCap.boomerang) { meCaptureBoomerang(); return; }
    if (meCam.recording && meCam.enPause) { _meReprendrePrise(); if (meCam.recording && !meCam.enPause) _meVerrouiller(true); return; }
    if (meState.mode === "bobine" || meCap.mainsLibres) {
      if (window.MediaRecorder) meStartRecording();
      if (meCam.recording) _meVerrouiller(true);
      else toast("Enregistrement impossible ici — choisis une vidéo dans la galerie");
      return;
    }
    meCapturePhoto();
  };
  if (meCap.minuteur) _meLancerCompte(meCap.minuteur, action); else action();
}

function meClose() {
  var ed = document.getElementById("mediaEditor");
  _meAnnulerCompte();
  _meBoomerangAbandonner();
  meStopRecording(true);
  _meOublierPriseEnFin();
  meStopCamera();
  const _meEtaitOuvert = !!(ed && ed.classList.contains("open"));
  _meTeReinitialiser();
  meFermerDessin();
  _meMusiqueArreter();
  var _pst = document.getElementById("meStickerPanel"); if (_pst) _pst.remove();
  var _pbr = document.getElementById("meBrouillonsPanel"); if (_pbr) _pbr.remove();
  _meMontageDemonter();
  meState.source = null; meState.montage = null;
  if (ed) { ed.classList.remove("open", "phase-edit", "phase-capture", "me-recording", "me-cam-on", "me-fond", "me-texte-ouvert", "me-filtres-ouverts", "me-video", "me-montage", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises"); ed.setAttribute("aria-hidden", "true"); }
  unlockBodyScroll("mediaEditor");
  if (_meEtaitOuvert && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
  try { var v = document.querySelector("#meMedia video"); if (v) v.pause(); } catch(e) {}
  _meRemoveVideoControls();
  _meRevokePreviewUrl();
  var bar = document.getElementById("meEmojiBar"); if (bar) bar.remove();
}
// Bouton du haut : en édition (‹) → revient à la capture ; en capture (✕) → ferme.
// ⚠️ Ce qui a été préparé (photo, vidéo, textes, dessin) ne se jette plus d'un
// seul toucher (2026-11-27) : on DEMANDE avant d'abandonner, comme Instagram.
function meTopBack() {
  var ed = document.getElementById("mediaEditor");
  if (ed && ed.classList.contains("me-texte-ouvert")) { meFermerEditeurTexte(true); return; }
  if (ed && ed.classList.contains("me-montage")) { meFermerMontage(false); return; }
  if (ed && ed.classList.contains("phase-edit")) {
    if (_meADuContenu()) { _meDemanderAbandon(); return; }
    meBackToCapture(); return;
  }
  // En capture : des prises déjà filmées (en cours ou en pause) ne se jettent pas d'un toucher.
  if (ed && meCam.recording && _meTempsFilme() > 500 && typeof ouvrirFeuilleConfirmation === "function") {
    _meAnnulerCompte();   // sous la question, un décompte de reprise ne doit pas relancer la prise
    ouvrirFeuilleConfirmation({
      titre: "Abandonner " + (meState.mode === "bobine" ? "cette bobine" : "cette story") + " ?",
      texte: "Ce que tu as filmé sera perdu.",
      actions: [{ id: "abandonner", libelle: "Abandonner", danger: true, agir: function () { meClose(); } }],
      annuler: "Continuer"
    });
    return;
  }
  meClose();
}
function _meADuContenu() {
  return !!(meState && (meState.media || (meState.overlays && meState.overlays.length) || (meState.dessin && meState.dessin.length)));
}
function _meDemanderAbandon() {
  if (typeof ouvrirFeuilleConfirmation !== "function") { meBackToCapture(); return; }
  var quoi = meState.mode === "bobine" ? "cette bobine" : "cette story";
  var actions = [];
  // « Enregistrer le brouillon » (2026-11-27, comme Instagram) : on retrouve son
  // travail depuis l'écran de capture. Proposé seulement là où le stockage durable existe.
  if (_meBrouillonsPossibles()) actions.push({ id: "brouillon", libelle: "Enregistrer le brouillon", agir: function () {
    var edition = meState;
    meEnregistrerBrouillon().then(function (ok) {
      // L'écriture d'une vidéo prend du temps : l'éditeur a pu être fermé entre-temps
      // (`meBackToCapture` rallumerait alors la caméra d'un éditeur invisible), ou
      // rouvert sur autre chose (`meOpen` repart d'un état neuf).
      var e = document.getElementById("mediaEditor");
      if (ok && meState === edition && e && e.classList.contains("open") && e.classList.contains("phase-edit")) meBackToCapture();
    }).catch(function (err) {
      try { if (typeof diagLog === "function") diagLog("brouillon: " + ((err && err.message) || err)); } catch (e2) {}
      toast("⚠️ Brouillon non enregistré — réessaie", "warning");
    });
  } });
  actions.push({ id: "abandonner", libelle: "Abandonner", danger: true, agir: function () { meBackToCapture(); } });
  ouvrirFeuilleConfirmation({
    titre: "Abandonner " + quoi + " ?",
    texte: actions.length > 1 ? "Enregistre un brouillon pour la reprendre plus tard, ou abandonne : ce que tu as préparé sera perdu." : "Ce que tu as préparé sera perdu.",
    actions: actions,
    annuler: "Continuer la modification"
  });
}

// ── BROUILLONS (story et bobine, 2026-11-27) ─────────────────────────────────
// Un brouillon garde le média (BLOB), les textes, stickers, dessin, filtre et fond
// dans IndexedDB (`idb-store.js`) : il survit au rechargement. Six au plus par
// compte, quatorze jours.
// Stockage : UNE CLÉ PAR BROUILLON + un index de fiches légères. Compter et lister
// ne lisent que l'index ; un média n'est remonté qu'à la reprise de SON brouillon.
// ⚠️ UN BROUILLON APPARTIENT À UN COMPTE (`_fileProprietaire`, règle AUTH-06) et
// part avec lui (`purgeAccountScopedData`, `doDeleteAccount`). PAS DE COMPTE, PAS
// DE BROUILLON : un propriétaire « visiteur » serait le même pour tous les
// visiteurs de l'appareil — le travail de l'un proposé au suivant.
// ⚠️ Écritures : on LIT le verdict de la transaction — un brouillon qu'on croit
// enregistré et qui ne l'est pas, c'est un travail perdu sans le savoir.
var ME_BROUILLONS_MAX = 6;
var ME_BROUILLON_JOURS = 14;
function _meBrouillonCompte() {
  try { return (typeof _fileProprietaire === "function" && _fileProprietaire()) || null; } catch (e) { return null; }
}
function _meBrouillonsPossibles() {
  return typeof idbBrouillonsIndex === "function" && typeof idbBrouillonsModifier === "function"
    && typeof idbBrouillonLire === "function" && !!window.indexedDB && !!_meBrouillonCompte();
}
function _meBrouillonPerime(f) {
  return !(Number(f && f.at) > Date.now() - ME_BROUILLON_JOURS * 86400000);
}
function _meBrouillonValide(f, compte) {
  return !!f && typeof f.id === "string" && !!compte && f.compte === compte
    && (f.mode === "story" || f.mode === "bobine") && !_meBrouillonPerime(f);
}
// Les FICHES des brouillons de CE compte, les plus récentes d'abord (sans média).
// Une lecture impossible rend [] (rien à montrer) — elle ne sert jamais de base à une écriture.
async function meBrouillonsLire() {
  if (!_meBrouillonsPossibles()) return [];
  var compte = _meBrouillonCompte(), index;
  try { index = await idbBrouillonsIndex(); } catch (e) { index = undefined; }
  if (!Array.isArray(index) || _meBrouillonCompte() !== compte) return [];
  // Un brouillon PÉRIMÉ n'est plus montré : il ne doit pas non plus rester sur
  // l'appareil (jusqu'à ~27 Mo chacun, que personne ne pourrait plus supprimer).
  if (index.some(function (f) { return !f || typeof f.id !== "string" || _meBrouillonPerime(f); })) _mePurgerBrouillonsPerimes();
  return index.filter(function (f) { return _meBrouillonValide(f, compte); })
    .sort(function (a, b) { return Number(b.at) - Number(a.at); });
}
// Retire du stockage les brouillons périmés (de tous les comptes) et les fiches illisibles.
function _mePurgerBrouillonsPerimes() {
  if (meCap.purgeBrouillons || typeof idbBrouillonsModifier !== "function") return;
  meCap.purgeBrouillons = true;
  Promise.resolve(idbBrouillonsModifier(function (index) {
    var dehors = index.filter(function (f) { return f && typeof f.id === "string" && _meBrouillonPerime(f); });
    return {
      index: index.filter(function (f) { return f && typeof f.id === "string" && !_meBrouillonPerime(f); }),
      retirer: dehors.map(function (f) { return f.id; })
    };
  })).catch(function () {}).then(function () { meCap.purgeBrouillons = false; });
}
// Le voile qui TIENT l'écran pendant une lecture ou une écriture de brouillon (durée
// inconnue : pas de faux pourcentage). Rend faux si un autre traitement tient déjà
// l'écran — on ne lui retire pas son voile.
function _meVoileBrouillon(texte) {
  if (document.getElementById("meProgressOv")) return false;
  _meShowProgress(texte);
  ["meProgressPct", "meProgressBar"].forEach(function (id) {
    var n = document.getElementById(id); if (!n) return;
    (id === "meProgressBar" && n.parentNode ? n.parentNode : n).remove();
  });
  return true;
}
// Vignette de la liste : une image réduite de ce qui est à l'écran (photo, ou image courante de la vidéo).
function _meBrouillonApercu() {
  try {
    var src = document.querySelector("#meMedia img, #meMedia video");
    if (!src) return null;
    var w = src.videoWidth || src.naturalWidth, h = src.videoHeight || src.naturalHeight;
    if (!w || !h) return null;
    var k = Math.min(1, 220 / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  } catch (e) { return null; }
}
async function meEnregistrerBrouillon() {
  if (!_meADuContenu()) return false;
  // Un seul enregistrement à la fois : un second toucher pendant l'écriture d'une
  // vidéo lourde créerait un second brouillon du même travail.
  if (meCap.brouillonEnCours) return false;
  var refus = function (pourquoi) { toast("⚠️ Brouillon non enregistré — " + pourquoi, "warning"); return false; };
  if (!_meBrouillonsPossibles()) return refus(_meBrouillonCompte() ? "indisponible sur cet appareil" : "connecte-toi pour garder un brouillon");
  var ed = document.getElementById("mediaEditor");
  if (ed && ed.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  var compte = _meBrouillonCompte();
  var edition = meState;   // l'édition qu'on enregistre (`meOpen` en crée une autre)
  var blob = meState.media ? _meDataUrlToBlob(meState.media) : null;
  if (meState.media && !blob) return refus("média illisible");
  // L'écran est TENU pendant l'écriture (une bobine pèse jusqu'à ~27 Mo) : sans
  // voile, on pouvait retoucher l'édition, publier ou fermer pendant qu'un état
  // déjà dépassé s'enregistrait. Un autre traitement tient déjà l'écran : pas maintenant.
  if (!_meVoileBrouillon("Enregistrement du brouillon…")) return false;
  meCap.brouillonEnCours = true;
  var res = null, enr = null;
  try {
    enr = {
      v: 2,
      id: meState.brouillonId || ("br_" + uid()),
      compte: compte,
      mode: meState.mode === "bobine" ? "bobine" : "story",
      mediaType: meState.media ? (meState.mediaType === "video" ? "video" : "photo") : null,
      blob: blob,
      // Copies à plat : ni l'identifiant d'écran d'un élément, ni une référence vivante.
      overlays: meState.overlays.map(function (o) { var c = JSON.parse(JSON.stringify(o)); delete c.id; return c; }),
      dessin: JSON.parse(JSON.stringify(meState.dessin || [])),
      filtre: _storyFiltreId(meState.filtre),
      bgIdx: meState.media ? null : meState.bgIdx,
      at: Date.now()
    };
    var fiche = { id: enr.id, compte: compte, mode: enr.mode, mediaType: enr.mediaType, bgIdx: enr.bgIdx, apercu: _meBrouillonApercu(), at: enr.at };
    // UNE transaction : la fiche, l'enregistrement et le ménage partent ensemble.
    res = await idbBrouillonsModifier(function (index) {
      var autres = index.filter(function (f) { return f && typeof f.id === "string" && f.id !== enr.id; });
      var dehors = {};
      // On ne retire QUE ce qui est périmé, et — au-delà du plafond — MES plus
      // anciens : jamais le brouillon d'un autre compte (sa purge est celle de son compte).
      autres.filter(_meBrouillonPerime).forEach(function (f) { dehors[f.id] = true; });
      var evinces = autres.filter(function (f) { return !dehors[f.id] && f.compte === compte; })
        .sort(function (a, b) { return Number(b.at) - Number(a.at); })
        .slice(ME_BROUILLONS_MAX - 1);
      evinces.forEach(function (f) { dehors[f.id] = true; });
      return {
        index: [fiche].concat(autres.filter(function (f) { return !dehors[f.id]; })),
        poser: [enr],
        retirer: Object.keys(dehors),
        rendu: { evinces: evinces.length }
      };
    });
  } catch (e) {
    // Une erreur de PROGRAMME n'est pas un stockage plein : elle laisse une trace.
    try { if (typeof diagLog === "function") diagLog("brouillon enregistrer: " + ((e && e.message) || e)); } catch (e2) {}
    res = null;
  } finally {
    // Quoi qu'il arrive, l'écran est rendu : un drapeau resté levé rendait le retour
    // inerte et retenait les mises à jour de l'application.
    meCap.brouillonEnCours = false;
    _meHideProgress();
  }
  if (!res || res.ok !== true) {
    return refus(res && res.cause === "quota" ? "plus assez de place sur l'appareil"
      : res && res.cause === "delai" ? "l'appareil n'a pas répondu, réessaie"
      : "stockage de l'appareil indisponible");
  }
  // Le compte a changé PENDANT l'écriture (déconnexion, autre compte) : la purge du
  // compte est passée avant la fin de la transaction — ce brouillon n'a plus de propriétaire ici.
  if (_meBrouillonCompte() !== compte) { meSupprimerBrouillon(enr.id); return false; }
  // Le lien « cette édition = ce brouillon » ne se pose que sur l'édition ENREGISTRÉE :
  // posé sur une autre (éditeur rouvert pendant l'écriture), sa publication
  // supprimerait ce brouillon-ci.
  if (meState === edition) meState.brouillonId = enr.id;
  var evinces = (res.rendu && res.rendu.evinces) || 0;
  toast(evinces ? "Brouillon enregistré — le plus ancien a été retiré (" + ME_BROUILLONS_MAX + " au plus)" : "Brouillon enregistré", "success");
  _meMajBrouillons();
  return true;
}
// Retire un brouillon (fiche + média) par son identifiant. Pas de garde de compte :
// l'identifiant est aléatoire, et la suppression doit aussi pouvoir suivre une
// publication arrivée ou un changement de compte.
async function meSupprimerBrouillon(id) {
  if (!id || typeof idbBrouillonsModifier !== "function") return false;
  var res = null;
  try {
    res = await idbBrouillonsModifier(function (index) {
      return { index: index.filter(function (f) { return f && f.id !== id; }), retirer: [id] };
    });
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("brouillon supprimer: " + ((e && e.message) || e)); } catch (e2) {}
    res = null;
  }
  _meMajBrouillons();
  return !!(res && res.ok === true);
}
// Le bouton « Brouillons » de la colonne ne se montre que s'il y en a.
function _meMajBrouillons() {
  return meBrouillonsLire().then(function (liste) {
    meCap.nbBrouillons = liste.length;
    _meMajRail();
    return liste;
  }, function () { meCap.nbBrouillons = 0; _meMajRail(); return []; });
}
function meOuvrirBrouillons() {
  var exist = document.getElementById("meBrouillonsPanel"); if (exist) { exist.remove(); return; }
  if (meCam.recording || meCap.compteTimer || meCap.boomEnCours) return;
  var panneau = document.createElement("div");
  panneau.id = "meBrouillonsPanel"; panneau.className = "me-panneau me-panneau-liste me-panneau-brouillons";
  panneau.setAttribute("role", "dialog"); panneau.setAttribute("aria-label", "Mes brouillons");
  var titre = document.createElement("div"); titre.className = "me-tiroir-titre"; titre.textContent = "Brouillons";
  panneau.appendChild(titre);
  var liste = document.createElement("div"); liste.className = "me-brouillons-liste";
  panneau.appendChild(liste);
  document.body.appendChild(panneau);
  var peindre = function (brouillons) {
    liste.textContent = "";
    if (!brouillons.length) {
      var vide = document.createElement("div"); vide.className = "me-sticker-vide"; vide.textContent = "Aucun brouillon.";
      liste.appendChild(vide); return;
    }
    brouillons.forEach(function (b) {
      var ligne = document.createElement("div"); ligne.className = "me-brouillon"; ligne.setAttribute("data-brouillon", b.id);
      var reprendre = document.createElement("button"); reprendre.type = "button"; reprendre.className = "me-brouillon-reprendre";
      var vignette = document.createElement("span"); vignette.className = "me-brouillon-vignette";
      if (typeof b.apercu === "string" && b.apercu.indexOf("data:image/") === 0) {
        var im = document.createElement("img"); im.alt = ""; im.src = b.apercu; vignette.appendChild(im);
      } else {
        vignette.style.background = b.mediaType ? "#111" : (STORY_BGS[Number(b.bgIdx) % STORY_BGS.length] || STORY_BGS[0]);
        vignette.textContent = b.mediaType === "video" ? "🎬" : "Aa";
      }
      var texte = document.createElement("span"); texte.className = "me-brouillon-texte";
      var quoi = document.createElement("b"); quoi.textContent = (b.mode === "bobine" ? "Bobine" : "Story") + (b.mediaType === "video" ? " · vidéo" : b.mediaType === "photo" ? " · photo" : " · texte");
      var quand = document.createElement("span"); quand.textContent = (typeof fmtTime === "function") ? fmtTime(b.at) : "";
      texte.appendChild(quoi); texte.appendChild(quand);
      reprendre.appendChild(vignette); reprendre.appendChild(texte);
      reprendre.setAttribute("aria-label", "Reprendre ce brouillon de " + (b.mode === "bobine" ? "bobine" : "story"));
      reprendre.addEventListener("click", function () { meReprendreBrouillon(b.id); });
      var suppr = document.createElement("button"); suppr.type = "button"; suppr.className = "me-brouillon-suppr";
      suppr.textContent = "✕"; suppr.setAttribute("aria-label", "Supprimer ce brouillon");
      suppr.addEventListener("click", function () {
        var effacer = function () {
          meSupprimerBrouillon(b.id).then(function (ok) {
            if (!ok) { toast("⚠️ Brouillon non supprimé — réessaie", "warning"); return; }
            meBrouillonsLire().then(function (l) { if (l.length) peindre(l); else panneau.remove(); });
          });
        };
        // Un brouillon ne se jette pas d'un toucher : la croix est à 8 px de « Reprendre ».
        if (typeof ouvrirFeuilleConfirmation !== "function") { effacer(); return; }
        ouvrirFeuilleConfirmation({
          titre: "Supprimer ce brouillon ?",
          texte: "Il sera effacé de cet appareil.",
          actions: [{ id: "supprimer", libelle: "Supprimer", danger: true, agir: effacer }],
          annuler: "Garder"
        });
      });
      ligne.appendChild(reprendre); ligne.appendChild(suppr);
      liste.appendChild(ligne);
    });
  };
  meBrouillonsLire().then(peindre);
}
// Reprendre : le brouillon redevient l'édition en cours (il reste enregistré tant
// qu'il n'est ni publié, ni supprimé — un rechargement en route ne le perd pas).
async function meReprendreBrouillon(id) {
  var ed = document.getElementById("mediaEditor");
  // La capture au repos : ni prise, ni décompte, ni boomerang, ni photo au flash en route.
  var auRepos = function () {
    return !!ed && ed.classList.contains("open") && ed.classList.contains("phase-capture")
      && !meCam.recording && !meCap.compteTimer && !meCap.boomEnCours && !meCam._flashEnCours;
  };
  if (!auRepos()) return false;
  var compte = _meBrouillonCompte();
  var fiche = (await meBrouillonsLire()).find(function (x) { return x.id === id; });
  var panneau = document.getElementById("meBrouillonsPanel"); if (panneau) panneau.remove();
  if (!fiche) { toast("Ce brouillon n'existe plus"); _meMajBrouillons(); return false; }
  // L'écran est TENU pendant la lecture du média (une vidéo lourde prend du temps) : un
  // déclencheur touché à ce moment posait un autre média sous le lien de CE brouillon —
  // et sa publication aurait supprimé le brouillon.
  if (!auRepos() || !_meVoileBrouillon("Ouverture du brouillon…")) return false;
  var b, data = null, illisible = false;
  try {
    // L'enregistrement complet (avec son média) n'est lu qu'ICI, pour CE brouillon.
    try { b = await idbBrouillonLire(id); } catch (e) { b = undefined; }
    if (b && b.blob) {
      try { data = await _meReadFile(b.blob); } catch (e) { data = null; }
      if (!data) illisible = true;
    }
  } finally { _meHideProgress(); }
  if (b === undefined || illisible) { toast("⚠️ Brouillon illisible sur cet appareil", "warning"); return false; }
  // Fiche sans enregistrement, ou enregistrement d'un autre compte : rien à reprendre.
  if (!b || b.compte !== compte || _meBrouillonCompte() !== compte) {
    if (!b) meSupprimerBrouillon(id);
    toast("Ce brouillon n'existe plus"); return false;
  }
  // L'éditeur a pu être fermé pendant la lecture (retour système, appel entrant).
  if (!auRepos()) return false;
  var zoneMedia = document.getElementById("meMedia"), zoneOverlays = document.getElementById("meOverlays");
  var toile = document.getElementById("meCanvas"), attente = document.getElementById("mePlaceholder");
  if (!zoneMedia || !zoneOverlays || !toile) return false;
  if (meState.mode !== b.mode) _meAppliquerMode(b.mode);
  meState.overlays = []; meState.dessin = []; meState._seq = 0;
  zoneOverlays.innerHTML = "";
  if (data) {
    meSetMedia(data, b.mediaType === "video" ? "video" : "photo");
    meState.source = null; meState.montage = null;   // ✂️ repartira de la vidéo posée
    meChoisirFiltre(b.filtre || "normal");
  } else {
    // Mode Créer : le fond choisi (un INDICE de STORY_BGS, jamais une chaîne CSS).
    meState.media = null; meState.mediaType = null;
    meState.bgIdx = Number.isInteger(b.bgIdx) ? ((b.bgIdx % STORY_BGS.length) + STORY_BGS.length) % STORY_BGS.length : 0;
    meState.bg = STORY_BGS[meState.bgIdx];
    zoneMedia.innerHTML = "";
    toile.style.background = meState.bg;
    if (attente) attente.classList.add("hidden");
    meEnterEditPhase();
    ed.classList.add("me-fond");
    _meMajBoutonsFond();
  }
  (Array.isArray(b.overlays) ? b.overlays : []).forEach(function (o) { if (o && typeof o === "object") meAddOverlay(JSON.parse(JSON.stringify(o))); });
  document.querySelectorAll("#meOverlays .me-overlay.selected").forEach(function (e) { e.classList.remove("selected"); });
  meState.dessin = JSON.parse(JSON.stringify(Array.isArray(b.dessin) ? b.dessin : []));
  _meDessinRendre();
  _meMajVide();
  meState.brouillonId = b.id;
  toast("Brouillon repris");
  return true;
}
// Geste RETOUR du système (app-02, `closeCurrentOverlay`) : en édition avec du
// contenu, il ne ferme pas tout — il pose la même question que le bouton ‹.
// Rend `true` quand l'éditeur RESTE ouvert (l'appelant repose son entrée d'historique).
function meRetourGarde() {
  var ed = document.getElementById("mediaEditor");
  if (!ed || !ed.classList.contains("open")) return false;
  // Un brouillon en cours d'écriture : l'écran est tenu, le retour ne fait rien.
  if (meCap.brouillonEnCours) return true;
  // Une question déjà à l'écran (« Abandonner ? », « Supprimer ce brouillon ? ») : le
  // retour vaut « Continuer », en capture comme en édition, et il ne fait QUE cela.
  // Placée plus bas, elle laissait le retour arrêter une prise SOUS la feuille.
  if (document.getElementById("feuilleConfirmation") && typeof window._fermerFeuilleConf === "function") { window._fermerFeuilleConf(); return true; }
  // En capture : une prise en cours s'ARRÊTE sur son aperçu (elle n'est pas jetée),
  // un décompte ou un boomerang s'annule. Le retour suivant fermera l'éditeur.
  if (meCam.recording) { meStopRecording(); return true; }
  if (meCap.compteTimer) { _meAnnulerCompte(); return true; }
  if (meCap.boomEnCours) { _meBoomerangAbandonner(); _meMajConsigne(); return true; }
  var brouillons = document.getElementById("meBrouillonsPanel");
  if (brouillons) { brouillons.remove(); return true; }
  if (!ed.classList.contains("phase-edit")) return false;
  // La feuille de finition de la bobine (lot UI-7) : le retour la referme, elle seule.
  var finition = document.getElementById("v7BobineSheet");
  if (finition && !finition.hidden && window.PassioUIV7 && typeof PassioUIV7.closeReelSheet === "function") { PassioUIV7.closeReelSheet(); return true; }
  // Un tiroir ouvert (stickers, emoji, GIF) : le retour le referme, lui seul.
  var tiroir = ["meStickerPanel", "meEmojiBar", "meGifPanel"].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if (tiroir.length) { tiroir.forEach(function (p) { p.remove(); }); _meMusiqueArreterSiLibre(); return true; }
  if (!_meADuContenu()) return false;
  _meDemanderAbandon();
  return true;
}
// Aperçu musical lancé depuis le tiroir puis tiroir fermé sans choisir : il s'arrête.
function _meMusiqueArreterSiLibre() {
  try { if (!meState.overlays.some(function (o) { return o.type === "musique"; })) _meMusiqueArreter(); } catch (e) {}
}
// Les NOMS des outils d'édition s'affichent à l'arrivée, puis s'effacent : il
// ne reste que les ronds, et la story est dégagée (comme Instagram).
var ME_NOMS_OUTILS_MS = 4500;
function _meMontrerNomsOutils() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  clearTimeout(meCam._nomsTimer);
  ed.classList.add("me-noms-outils");
  meCam._nomsTimer = setTimeout(function () { ed.classList.remove("me-noms-outils"); }, ME_NOMS_OUTILS_MS);
}
// Le bouton du haut dit ce qu'il fait : ✕ ferme (capture), ‹ revient à l'appareil photo (édition).
function _meMajRetour() {
  var b = document.getElementById("meBackBtn"), ed = document.getElementById("mediaEditor");
  if (!b || !ed) return;
  var edition = ed.classList.contains("phase-edit");
  b.textContent = edition ? "‹" : "✕";
  b.classList.toggle("me-retour-chevron", edition);
  b.setAttribute("aria-label", edition ? "Revenir à l'appareil photo" : "Fermer");
}
function meBackToCapture() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  _meMontageDemonter();
  meState.media = null; meState.mediaType = null; meState.overlays = []; meState.dessin = []; meState._seq = 0;
  meState.source = null; meState.montage = null; meState.brouillonId = null;
  ed.classList.remove("me-video");
  _meMusiqueArreter();
  meFermerDessin(); _meDessinRendre();
  _meRemoveVideoControls();
  _meRevokePreviewUrl();
  document.getElementById("meMedia").innerHTML = "";
  document.getElementById("meOverlays").innerHTML = "";
  document.getElementById("meCanvas").style.background = "#000";
  document.getElementById("mePlaceholder").classList.add("hidden");
  _meTeReinitialiser();
  ed.classList.remove("phase-edit", "me-no-cam", "me-fond", "me-texte-ouvert", "me-filtres-ouverts", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises"); ed.classList.add("phase-capture", "me-vide");
  meState.filtre = "normal"; _mePeindreFiltres();
  _meAnnulerCompte();
  ["meStickerPanel", "meEmojiBar", "meGifPanel", "meBrouillonsPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  try { if (window.PassioUIV7 && typeof PassioUIV7.closeReelSheet === "function") PassioUIV7.closeReelSheet(); } catch (e) {}
  _meMajRail(); _meMajRetour(); _meMajModes(true); _meMajConsigne();
  _meMajBrouillons();
  meStartCamera();
}
function meEnterEditPhase() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  _meAnnulerCompte();
  _meBoomerangAbandonner();   // un média posé par un autre chemin ne sera pas remplacé par une rafale en vol
  meStopRecording(true);
  meStopCamera();
  // La rangée d'effets ouverte en capture se replie : le filtre choisi RESTE
  // appliqué, et le bouton ✨ de l'édition la rouvre.
  ed.classList.remove("phase-capture", "me-filtres-ouverts", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises"); ed.classList.add("phase-edit");
  _meMajRetour();
  _meMontrerNomsOutils();
  meState._enteredEditAt = Date.now(); // anti clic-fantôme : bloque une publication immédiate
}
// Absorbe le prochain clic (le « ghost click » émis après un pointerup tactile),
// pour qu'il n'atteigne pas le bouton Publier qui vient d'apparaître sous le doigt.
function _meSwallowNextClick() {
  var t;
  var swallow = function(e) {
    e.stopPropagation(); e.preventDefault();
    document.removeEventListener("click", swallow, true);
    clearTimeout(t);
  };
  document.addEventListener("click", swallow, true);
  t = setTimeout(function() { document.removeEventListener("click", swallow, true); }, 700);
}

// ---- Caméra live ----
async function meStartCamera() {
  if (meState.mode !== "bobine" && meState.mode !== "story") return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { _meNoCamera(); return; }
  // ⚠️ `getUserMedia` rend la main APRÈS un délai (permission, matériel). Entre
  // temps la personne a pu fermer l'éditeur, toucher « Publier » ou « Créer », ou
  // rechanger de caméra : sans ce jeton, le flux arrivé en retard restait allumé,
  // éditeur fermé (relecture du 2026-11-27).
  var jetonCam = meCam._jetonCam = (meCam._jetonCam || 0) + 1;
  try {
    meStopCamera();
    var stream = await navigator.mediaDevices.getUserMedia({
      // 1080p : qualité « niveau Instagram » pour photos ET vidéos (le poids
      // reste maîtrisé par le bitrate plafonné de meStartRecording). Micro
      // TRAITÉ mono (anti-écho/bruit/gain — le stéréo désactive l'anti-écho).
      video: { facingMode: meCam.facing, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 }, sampleRate: 48000 }
    });
    var edCam = document.getElementById("mediaEditor");
    if (jetonCam !== meCam._jetonCam || !edCam || !edCam.classList.contains("open") || !edCam.classList.contains("phase-capture")) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      return;
    }
    meCam.stream = stream;
    var v = document.getElementById("meCamVideo");
    if (!v) { meStopCamera(); _meNoCamera(); return; }
    v.srcObject = stream; v.muted = true;
    v.style.transform = (meCam.facing === "user") ? "scaleX(-1)" : "none";
    var ed = document.getElementById("mediaEditor"); if (ed) { ed.classList.remove("me-no-cam"); ed.classList.add("me-cam-on"); }
    _meMajConsigne();
    try { await v.play(); } catch(e) {}
  } catch(e) { if (jetonCam === meCam._jetonCam) _meNoCamera(); }
}
function meStopCamera() {
  try { if (meCam.stream) meCam.stream.getTracks().forEach(function(t) { t.stop(); }); } catch(e) {}
  meCam.stream = null;
  var v = document.getElementById("meCamVideo"); if (v) { try { v.srcObject = null; } catch(e) {} }
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-cam-on");
}
function _meNoCamera() {
  // Pas d'accès caméra → on masque le loader et on retombe sur le placeholder galerie/fond.
  var ed = document.getElementById("mediaEditor"); if (ed) { ed.classList.remove("me-cam-on"); ed.classList.add("me-no-cam"); }
  var ph = document.getElementById("mePlaceholder"); if (ph) ph.classList.remove("hidden");
  _meMajConsigne();
}
function meFlipCamera() {
  if (meCam.recording || meCap.boomEnCours) return;   // changer de caméra couperait la prise
  if (!meCam.stream) { meStartCamera(); return; }
  meCam.facing = (meCam.facing === "user") ? "environment" : "user";
  meStartCamera();
}

// Capture photo : on dessine l'image de la vidéo dans un canvas.
function meCapturePhoto() {
  // Une bobine est une vidéo : pas de capture photo.
  if (meState.mode === "bobine") { toast("Une bobine est une vidéo : appuie pour filmer"); return; }
  var v = document.getElementById("meCamVideo");
  if (!v || !v.videoWidth) { mePickMedia(); return; }
  // Flash : la torche s'allume (ou l'écran passe au blanc) un court instant
  // AVANT la prise, le temps que l'exposition de la caméra s'y fasse.
  if (meCap.flash && !meCam._flashEnCours) {
    meCam._flashEnCours = true;
    var edF = document.getElementById("mediaEditor");
    _meTorche(true).then(function (torche) {
      if (!torche && edF) edF.classList.add("me-flash-plein");
      setTimeout(function () {
        try {
          // Éditeur fermé ou caméra coupée pendant l'éclair : on ne prend rien
          // (sans image, `meCapturePhoto` ouvrirait la galerie — après coup).
          if (edF && edF.classList.contains("open") && edF.classList.contains("phase-capture") && edF.classList.contains("me-cam-on")) meCapturePhoto();
        } finally {
          meCam._flashEnCours = false;
          if (torche) _meTorche(false);
          if (edF) edF.classList.remove("me-flash-plein");
        }
      }, torche ? 380 : 240);
    });
    return;
  }
  try {
    var c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    var ctx = c.getContext("2d");
    if (meCam.facing === "user") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, c.width, c.height);
    var url = c.toDataURL("image/jpeg", 0.88);
    meSetMedia(url, "photo");
  } catch(e) { toast("Impossible de prendre la photo"); }
}

// Meilleur format d'ENREGISTREMENT vidéo : mp4/H.264 D'ABORD — c'est le seul
// format lisible PARTOUT (iPhone/Safari compris). Un webm (VP8/VP9) filmé sur
// Android/desktop était INVISIBLE pour les testeurs iOS. webm reste le repli
// pour les navigateurs sans encodeur H.264 (Chrome récent sait faire du mp4).
function _passioBestVideoMime() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  var prefs = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  for (var i = 0; i < prefs.length; i++) {
    try { if (MediaRecorder.isTypeSupported(prefs[i])) return prefs[i]; } catch (e) {}
  }
  return "";
}

// Enregistrement vidéo (maintien du déclencheur).
// Attente maximale de la fin d'une prise arrêtée (voir `meStartRecording`).
var ME_FIN_PRISE_MAX_MS = 5000;
function _mePriseEnFin() {
  return !!meCam._finAttendueA && Date.now() - meCam._finAttendueA < ME_FIN_PRISE_MAX_MS;
}
// L'éditeur se ferme, ou revient à une capture neuve : la fin d'une prise encore
// attendue ne doit plus poser son aperçu (sur un éditeur fermé, ou sur la capture).
function _meOublierPriseEnFin() {
  if (meCam.recorder) meCam.recorder._jete = true;
  meCam._finAttendueA = 0;
}
function meStartRecording() {
  if (!meCam.stream || !window.MediaRecorder || meCam.recording) return;
  // ⚠️ UNE PRISE QUI FINIT N'EST PAS ÉCRASÉE PAR LA SUIVANTE. Entre `stop()` et la fin
  // réelle de l'enregistreur (`onstop`), `meCam.recording` est déjà faux : un second
  // toucher (double toucher pour arrêter, « Terminer » puis le déclencheur) lançait
  // un NOUVEL enregistreur et la prise qui finissait était perdue. Tant que son aperçu
  // est attendu, on ne filme pas ; l'attente est bornée (un `onstop` qui ne viendrait
  // jamais ne condamne pas la caméra).
  if (_mePriseEnFin()) return;
  meCam._finAttendueA = 0;
  var mime = _passioBestVideoMime();
  // Bitrate plafonné : sans ça le navigateur enregistre à 5-8 Mbps → une
  // vidéo de 60 s pèse 40+ Mo et sature le Storage (1 Go en gratuit).
  // 3,5 Mbps vidéo (1080p30 H.264 net) + 128 kbps audio → 60 s ≈ 27 Mo,
  // dans le budget du timeout d'upload proportionnel (~5 s/Mo, cap 3 min).
  var recOpts = { videoBitsPerSecond: 3500000, audioBitsPerSecond: 128000 };
  if (mime) recOpts.mimeType = mime;
  try { meCam.recorder = new MediaRecorder(meCam.stream, recOpts); }
  catch(e) {
    try { meCam.recorder = mime ? new MediaRecorder(meCam.stream, { mimeType: mime }) : new MediaRecorder(meCam.stream); }
    catch(e2) { return; }
  }
  // ⚠️ UN ENREGISTREUR NE PARLE QUE POUR LUI. Ses morceaux et sa fin sont liés à SON
  // instance, et « jeté » (`_jete`, posé par un arrêt silencieux) est SON drapeau :
  // un drapeau commun (`meCam._silent`) restait levé quand l'enregistreur était déjà
  // inactif, et avalait la prise suivante ; la fin tardive d'une prise jetée versait
  // son dernier morceau dans la suivante.
  var rec = meCam.recorder, morceaux = [];
  rec._jete = false;
  rec.ondataavailable = function(ev) { if (ev.data && ev.data.size) morceaux.push(ev.data); };
  rec.onstop = function () { _meOnRecordingStop(rec, morceaux); };
  try { rec.start(); } catch(e) { return; }
  meCam.chunks = morceaux;
  meCam.recording = true; meCam.recStart = Date.now();
  // Temps RÉELLEMENT filmé : cumul des prises terminées + prise en cours (les pauses
  // d'une bobine en plusieurs prises ne comptent pas).
  meCam.recCumul = 0; meCam.segStart = meCam.recStart; meCam.enPause = false; meCam.nbPrises = 1; meCam.recDuree = null;
  var ed = document.getElementById("mediaEditor"); if (ed) { ed.classList.add("me-recording"); ed.classList.toggle("me-prises", _mePlusieursPrises()); }
  if (meCap.flash) _meTorche(true).then(function (torche) { if (!torche && ed && meCam.recording) ed.classList.add("me-flash-anneau"); });
  _meMajConsigne();
  meCam.recTimer = setInterval(_meUpdateRecTime, 200);
  meCam.maxTimer = setTimeout(function() { meStopRecording(); }, _meDureeMaxMs());
}
// Durée maximale d'une prise : celle choisie pour la bobine (15 / 30 / 60 s), 60 s en story.
function _meDureeMaxMs() {
  return (meState.mode === "bobine" ? (meCap.duree || 60) : 60) * 1000;
}
// Temps réellement filmé (ms), pauses exclues.
function _meTempsFilme() {
  return (meCam.recCumul || 0) + (meCam.recording && !meCam.enPause ? Date.now() - (meCam.segStart || meCam.recStart) : 0);
}

// ── PLUSIEURS PRISES (bobine, 2026-11-27) ────────────────────────────────────
// Comme Instagram : on filme, on s'arrête, on reprend ailleurs, puis « Terminer ».
// UN SEUL MediaRecorder, mis en `pause()` entre deux prises : le fichier produit ne
// contient que ce qui a été filmé, sans montage ni assemblage après coup. Entre deux
// prises on ne change ni de caméra ni de mode (l'enregistreur est lié au flux).
function _mePlusieursPrises() { return meState.mode === "bobine" && !!meCap.prises; }
function meBasculerPrises() {
  if (meState.mode !== "bobine" || meCam.recording || meCap.boomEnCours) return;
  meCap.prises = !meCap.prises;
  _meMajRail(); _meMajConsigne();
}
// Une pause ne dure pas indéfiniment : la caméra reste allumée, et une mise à jour
// de l'application attend la fin de l'enregistrement (pwa-detect.js). Passé ce
// délai, les prises filmées vont à leur aperçu — elles ne sont pas jetées.
var ME_PAUSE_MAX_MS = 180000;
function _meMettreEnPause() {
  if (!meCam.recording || meCam.enPause || !meCam.recorder) return;
  // Durée presque atteinte : il ne resterait rien à filmer — l'aperçu, pas une pause
  // dont le toucher suivant ne pourrait que terminer.
  if (_meDureeMaxMs() - _meTempsFilme() < 400) { meStopRecording(); return; }
  // Navigateur sans pause() : la prise se termine (aperçu), elle n'est pas perdue.
  try { meCam.recorder.pause(); } catch (e) { meStopRecording(); return; }
  meCam.recCumul = _meTempsFilme();
  meCam.enPause = true;
  clearTimeout(meCam.maxTimer); clearInterval(meCam.recTimer);
  clearTimeout(meCam.pauseTimer);
  meCam.pauseTimer = setTimeout(function () {
    if (!meCam.recording || !meCam.enPause) return;
    _meAnnulerCompte();
    var f = document.getElementById("feuilleConfirmation");
    if (f && typeof window._fermerFeuilleConf === "function") window._fermerFeuilleConf();
    toast("Pause trop longue — voici l'aperçu de tes prises");
    meStopRecording();
  }, ME_PAUSE_MAX_MS);
  var ed = document.getElementById("mediaEditor");
  if (ed) { ed.classList.remove("me-recording", "me-verrouille", "me-flash-anneau"); ed.classList.add("me-pause"); }
  if (meCap.flash) _meTorche(false);
  _meUpdateRecTime();
  _meMajConsigne();
}
function _meReprendrePrise() {
  if (!meCam.recording || !meCam.enPause || !meCam.recorder) return;
  var reste = _meDureeMaxMs() - (meCam.recCumul || 0);
  if (reste < 400) { meStopRecording(); return; }   // durée atteinte : l'aperçu
  try { meCam.recorder.resume(); } catch (e) { meStopRecording(); return; }
  clearTimeout(meCam.pauseTimer);
  meCam.enPause = false; meCam.segStart = Date.now(); meCam.nbPrises = (meCam.nbPrises || 1) + 1;
  var ed = document.getElementById("mediaEditor");
  if (ed) { ed.classList.remove("me-pause"); ed.classList.add("me-recording"); }
  if (meCap.flash) _meTorche(true).then(function (torche) { if (!torche && ed && meCam.recording && !meCam.enPause) ed.classList.add("me-flash-anneau"); });
  meCam.recTimer = setInterval(_meUpdateRecTime, 200);
  meCam.maxTimer = setTimeout(function () { meStopRecording(); }, reste);
  _meMajConsigne();
}
// « Terminer » : l'aperçu de ce qui a été filmé.
function mePrisesTerminer() {
  if (!meCam.recording) return;
  _meAnnulerCompte();   // minuteur armé : le décompte d'une reprise ne survit pas à « Terminer »
  meStopRecording();
}
// « Refaire » : on jette les prises — après l'avoir demandé.
function mePrisesRecommencer() {
  if (!meCam.recording) return;
  _meAnnulerCompte();
  var jeter = function () { _meAnnulerCompte(); meStopRecording(true); _meMajRail(); _meMajConsigne(); };
  if (typeof ouvrirFeuilleConfirmation !== "function") { jeter(); return; }
  ouvrirFeuilleConfirmation({
    titre: "Refaire la bobine ?",
    texte: "Les prises déjà filmées seront perdues.",
    actions: [{ id: "recommencer", libelle: "Refaire", danger: true, agir: jeter }],
    annuler: "Garder mes prises"
  });
}
function meStopRecording(silent) {
  clearTimeout(meCam.maxTimer); clearInterval(meCam.recTimer); clearTimeout(meCam.pauseTimer);
  if (!meCam.recording) return;
  meCam.recDuree = _meTempsFilme();   // AVANT de baisser le drapeau : la durée exclut les pauses
  meCam.recording = false; meCam.enPause = false;
  // Un décompte armé pour une REPRISE (minuteur + plusieurs prises) ne survit pas à
  // l'arrêt : arrivé à zéro, il relançait un enregistreur sous l'aperçu ou sous la question.
  _meAnnulerCompte();
  if (!silent) _mediaEnPreparation();
  var rec = meCam.recorder, actif = false;
  try { actif = !!rec && rec.state !== "inactive"; } catch (e) {}
  if (rec) rec._jete = !!silent;
  // Fin NON silencieuse d'un enregistreur encore actif : son aperçu arrive (`onstop`).
  meCam._finAttendueA = (!silent && actif) ? Date.now() : 0;
  try { if (actif) rec.stop(); } catch(e) { meCam._finAttendueA = 0; }
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-recording", "me-verrouille", "me-flash-anneau", "me-pause", "me-prises");
  if (meCap.flash) _meTorche(false);
  var sh = document.getElementById("meShutter"); if (sh) sh.style.setProperty("--p", 0);
  _meMajConsigne();
}
function _meUpdateRecTime() {
  var elapsed = _meTempsFilme();
  var el = document.getElementById("meRecTime");
  if (el) {
    var s = Math.floor(elapsed / 1000);
    var texte = Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
    // En pause entre deux prises : le badge dit aussi combien de prises sont dans la boîte.
    if (meCam.enPause) texte += " · " + (meCam.nbPrises || 1) + (meCam.nbPrises > 1 ? " prises" : " prise");
    el.textContent = texte;
  }
  // Anneau de progression (0→100 % sur la durée maximale de la prise).
  var sh = document.getElementById("meShutter");
  if (sh) sh.style.setProperty("--p", Math.min(100, (elapsed / _meDureeMaxMs()) * 100));
}
function _meOnRecordingStop(rec, morceaux) {
  // Prise JETÉE (« Refaire », fermeture, média posé par un autre chemin) : rien à montrer.
  if (rec && rec._jete) return;
  // La fin d'un enregistreur REMPLACÉ ne regarde plus personne (ne se produit qu'au-delà
  // de `ME_FIN_PRISE_MAX_MS` : on le note, on ne pose pas son aperçu sous la prise en cours).
  if (rec && rec !== meCam.recorder) { try { if (typeof diagLog === "function") diagLog("capture: fin tardive d'un enregistreur remplacé"); } catch (e) {} return; }
  meCam._finAttendueA = 0;
  morceaux = morceaux || meCam.chunks || [];
  // ⚠️ L'ENREGISTREUR S'EST ARRÊTÉ TOUT SEUL (piste coupée par le système, caméra
  // reprise par une autre application — surtout pendant une pause) : personne n'a
  // appelé `meStopRecording`. Sans ce bloc l'écran restait « en pause » sur un
  // enregistreur mort, et « Terminer » n'aboutissait à rien. On range l'état comme
  // le ferait un arrêt, et ce qui a été filmé part à son aperçu.
  if (meCam.recording) {
    clearTimeout(meCam.maxTimer); clearInterval(meCam.recTimer); clearTimeout(meCam.pauseTimer);
    meCam.recDuree = _meTempsFilme();
    meCam.recording = false; meCam.enPause = false;
    _meAnnulerCompte();
    _mediaEnPreparation();
    var edA = document.getElementById("mediaEditor"); if (edA) edA.classList.remove("me-recording", "me-verrouille", "me-flash-anneau", "me-pause", "me-prises");
    if (meCap.flash) _meTorche(false);
    var shA = document.getElementById("meShutter"); if (shA) shA.style.setProperty("--p", 0);
    _meMajConsigne();
  }
  // Durée RÉELLEMENT filmée (les pauses entre deux prises ne comptent pas).
  var dur = (meCam.recDuree != null) ? meCam.recDuree : (Date.now() - meCam.recStart);
  var hasData = morceaux.length > 0;
  if (meState.mode === "bobine") {
    // Prise trop brève (deux touchers coup sur coup) : rien à montrer, on le dit.
    if (dur < 500) { toast("Vidéo trop courte — appuie pour filmer, appuie encore pour arrêter"); return; }
    if (!hasData) { toast("Enregistrement impossible — réessaie ou choisis une vidéo dans la galerie"); return; }
  } else if (meCap.mainsLibres) {
    // Mains libres : c'est une VIDÉO qu'on voulait — jamais une photo de repli.
    if (dur < 500 || !hasData) { toast("Vidéo trop courte — appuie pour filmer, appuie encore pour arrêter"); return; }
  } else if (dur < 700 || !hasData) { meCapturePhoto(); return; } // story : appui bref → photo
  // ⚠️ Type SANS paramètres codecs : « video/mp4;codecs=avc1…,mp4a… » contient
  // une VIRGULE, or une data URL est coupée à la première virgule (RFC 2397) →
  // le readAsDataURL produisait une URL invalide (aperçu noir + upload cassé
  // dès qu'il y avait une piste audio). On garde juste « video/mp4 »/« video/webm ».
  var recType = ((morceaux[0] && morceaux[0].type) || "video/webm").split(";")[0];
  var blob = new Blob(morceaux, { type: recType });
  if (!blob.size) {
    if (meState.mode === "bobine") toast("Enregistrement vide — réessaie");
    else meCapturePhoto();
    return;
  }
  // Toujours afficher l'aperçu (phase édition) avant publication.
  var r = new FileReader();
  // La SOURCE est gardée pour ✂️ (durée mesurée : MediaRecorder annonce souvent
  // une durée infinie).
  r.onload = function() { meSetMedia(r.result, "video"); meState.source = { blob: blob, duree: dur / 1000, origine: "camera" }; meState.montage = null; };
  r.onerror = function() { toast("Impossible de lire la vidéo"); };
  r.readAsDataURL(blob);
}

// Déclencheur (2026-11-27, façon Instagram) :
//  • Story        : toucher = photo, maintien = vidéo (relâcher l'arrête).
//  • Bobine       : toucher = filmer, toucher encore = arrêter ; maintenir filme
//                   aussi, et relâcher arrête. Avant, il fallait MAINTENIR le
//                   doigt pendant toute la bobine (jusqu'à 60 s).
//  • Mains libres : la story se filme comme une bobine (toucher / toucher).
//  • Boomerang    : toucher = courte vidéo en aller-retour.
//  • Minuteur     : le toucher lance le décompte ; un second toucher l'annule.
function _meBindShutter() {
  if (meCam._boundShutter) return;
  var sh = document.getElementById("meShutter"); if (!sh) return;
  meCam._boundShutter = true;
  var held = false, appuiA = 0, arretAuRelache = false, pauseAuRelache = false, ignorer = false, appuiEnCours = false;
  function toucherFilme() { return meState.mode === "bobine" || meCap.mainsLibres; }
  sh.addEventListener("pointerdown", function(e) {
    e.preventDefault();
    ignorer = false; held = false; arretAuRelache = false; pauseAuRelache = false; appuiA = Date.now();
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("me-cam-on")) { ignorer = true; mePickMedia(); return; }
    // Décompte en cours : ce toucher l'annule, rien d'autre.
    if (meCap.compteTimer) { ignorer = true; _meAnnulerCompte(); return; }
    // Boomerang en cours, ou photo au flash déjà partie : ce toucher ne déclenche rien de plus.
    if (meCap.boomEnCours || meCam._flashEnCours) { ignorer = true; return; }
    // Une prise vient d'être arrêtée : son aperçu arrive — ce toucher (le second d'un
    // double toucher) ne relance rien, et n'annonce pas un enregistrement « impossible ».
    if (_mePriseEnFin()) { ignorer = true; return; }
    appuiEnCours = true;
    try { sh.setPointerCapture(e.pointerId); } catch(_) {}
    // Plusieurs prises : en pause, ce toucher REPREND (le relâché décide : bref = la
    // prise continue, maintien = pause au relâché) ; en cours, il met en pause.
    if (meCam.recording && _mePlusieursPrises()) {
      if (meCam.enPause) {
        if (meCap.minuteur) return;            // minuteur : la reprise part au relâché, après le décompte
        held = true; _meReprendrePrise();
      } else pauseAuRelache = true;
      return;
    }
    // Prise verrouillée (lancée par un toucher) : celui-ci l'arrête, au relâché.
    if (meCam.recording) { arretAuRelache = true; return; }
    // Boomerang ou minuteur : tout part au relâché.
    if (meCap.minuteur || (meState.mode === "story" && meCap.boomerang)) return;
    if (toucherFilme()) {
      // Pas de MediaRecorder (vieux navigateur) → repli galerie vidéo.
      if (!window.MediaRecorder) { ignorer = true; try { sh.releasePointerCapture(e.pointerId); } catch(_) {} mePickMedia(); return; }
      held = true;
      meStartRecording();   // filme dès l'appui : le relâché décide (toucher = verrouille, maintien = arrête)
      if (!meCam.recording) { ignorer = true; held = false; toast("Enregistrement impossible ici — choisis une vidéo dans la galerie"); }
      return;
    }
    meCam.holdTimer = setTimeout(function() { held = true; meStartRecording(); }, 320);
  });
  function end(e) {
    if (e) { e.preventDefault(); try { sh.releasePointerCapture(e.pointerId); } catch(_) {} }
    clearTimeout(meCam.holdTimer);
    if (ignorer) { ignorer = false; appuiEnCours = false; return; }
    if (!appuiEnCours) return;   // relâché sans appui sur le déclencheur : rien à conclure
    appuiEnCours = false;
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("me-cam-on")) return;
    var annule = !!(e && e.type === "pointercancel");
    // « Bref » va jusqu'à 500 ms, la durée minimale d'une prise : un toucher un peu
    // lent verrouille la prise au lieu de l'arrêter sur une vidéo trop courte.
    var bref = (Date.now() - appuiA) < 500;
    if (pauseAuRelache) {
      pauseAuRelache = false;
      if (meCam.recording && !meCam.enPause) _meMettreEnPause();
      return;
    }
    if (arretAuRelache) {
      arretAuRelache = false;
      if (meCam.recording) { _meSwallowNextClick(); meStopRecording(); }
      return;
    }
    if (meCam.recording && _mePlusieursPrises()) {
      // En pause ici = minuteur armé : la reprise part après le décompte.
      if (meCam.enPause) { held = false; if (!annule) _meDeclencher(); return; }
      // Toucher bref : la prise continue, doigt levé. Maintien : pause au relâché.
      var tenuP = held; held = false;
      if (tenuP && bref && !annule) { _meVerrouiller(true); return; }
      _meMettreEnPause();
      return;
    }
    if (meCam.recording) {
      // Toucher bref là où « toucher = filmer » : la prise continue, doigt levé.
      if (held && bref && !annule && toucherFilme()) { held = false; _meVerrouiller(true); return; }
      held = false;
      _meSwallowNextClick(); meStopRecording();
      return;
    }
    var etaitTenu = held; held = false;
    // pointercancel = geste interrompu par le système : on ne déclenche rien.
    if (annule || etaitTenu) return;
    _meSwallowNextClick();
    _meDeclencher();
  }
  sh.addEventListener("pointerup", end);
  // pointercancel = relâché/interrompu → on arrête aussi (avec touch-action:none il
  // ne se déclenche normalement plus en plein enregistrement).
  sh.addEventListener("pointercancel", end);
}

// ── BOOMERANG ──────────────────────────────────────────────────────────────
// Une rafale d'images de la caméra (~1 s), rejouée en aller-retour et encodée
// en une courte vidéo par le MÊME couple canvas + MediaRecorder que la
// compression vidéo (`passioCompressVideo`). Le résultat suit ensuite le chemin
// d'une vidéo de story ordinaire (aperçu, outils, publication).
// ⚠️ Cadencé par `setInterval`, JAMAIS par requestAnimationFrame (règle maison :
// une page qui ne compose pas de frames ne le déclencherait pas).
var ME_BOOM = { images: 16, intervalle: 70, boucles: 3, ips: 22, cote: 720, delaiMax: 20000 };
function _meBoomerangAbandonner() {
  if (meCap.boomTimer) { clearInterval(meCap.boomTimer); meCap.boomTimer = null; }
  meCap.boomJeton = (meCap.boomJeton || 0) + 1;   // un encodage en vol ne posera plus rien
  // … et il s'arrête pour de bon (sans effet s'il a déjà conclu).
  if (meCap.boomArreter) { var _arret = meCap.boomArreter; meCap.boomArreter = null; try { _arret(); } catch (e) {} }
  meCap.boomEnCours = false;
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-boom-capture");
  var sh = document.getElementById("meShutter"); if (sh) sh.style.setProperty("--p", 0);
}
function meCaptureBoomerang() {
  if (meCap.boomEnCours) return;
  var v = document.getElementById("meCamVideo");
  if (!v || !v.videoWidth || !_meBoomerangPossible()) { toast("Boomerang indisponible sur cet appareil"); return; }
  var ed = document.getElementById("mediaEditor"), sh = document.getElementById("meShutter");
  var echelle = Math.min(1, ME_BOOM.cote / Math.max(v.videoWidth, v.videoHeight));
  // Dimensions PAIRES (H.264), comme le compresseur vidéo.
  var w = Math.max(2, Math.round(v.videoWidth * echelle / 2) * 2), h = Math.max(2, Math.round(v.videoHeight * echelle / 2) * 2);
  var miroir = meCam.facing === "user";   // ce qu'on voit est ce qu'on obtient (comme la photo)
  var images = [];
  meCap.boomEnCours = true;
  var jeton = meCap.boomJeton = (meCap.boomJeton || 0) + 1;
  if (ed) ed.classList.add("me-boom-capture");
  _meMajConsigne();
  var finir = function (message) {
    if (jeton !== meCap.boomJeton) return false;   // abandonné entre-temps (fermeture, retour)
    _meBoomerangAbandonner();
    _meMajConsigne();
    if (message) toast(message);
    return true;
  };
  meCap.boomTimer = setInterval(function () {
    try {
      var c = document.createElement("canvas"); c.width = w; c.height = h;
      var x = c.getContext("2d");
      if (miroir) { x.translate(w, 0); x.scale(-1, 1); }
      x.drawImage(v, 0, 0, w, h);
      images.push(c);
    } catch (e) { finir("Boomerang impossible — réessaie"); return; }
    // Première moitié de l'anneau : la rafale ; seconde moitié : l'encodage.
    if (sh) sh.style.setProperty("--p", Math.round(images.length / ME_BOOM.images * 50));
    if (images.length < ME_BOOM.images) return;
    clearInterval(meCap.boomTimer); meCap.boomTimer = null;
    _meBoomerangEncoder(images, w, h, function (part) { if (sh && jeton === meCap.boomJeton) sh.style.setProperty("--p", 50 + Math.round(part * 50)); })
      .then(function (dataUrl) {
              if (!finir()) return;
              meSetMedia(dataUrl, "video");
              // ✂️ Montage : pas de source caméra pour un boomerang — il se coupe depuis la vidéo posée.
              meState.source = null; meState.montage = null;
            },
            function (e) {
              try { if (typeof diagLog === "function") diagLog("boomerang KO: " + ((e && e.message) || e)); } catch (_) {}
              finir("Boomerang impossible sur cet appareil — filme une vidéo à la place");
            });
  }, ME_BOOM.intervalle);
}
function _meBoomerangEncoder(images, w, h, surProgres) {
  return new Promise(function (resolve, reject) {
    var canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext("2d");
    try { ctx.drawImage(images[0], 0, 0); } catch (e) { reject(e); return; }
    var flux, rec, morceaux = [], minuteur = null, garde = null, regle = false;
    function conclure(ok, v) {
      if (regle) return; regle = true;
      clearInterval(minuteur); clearTimeout(garde);
      try { flux.getTracks().forEach(function (t) { t.stop(); }); } catch (_) {}
      if (ok) resolve(v); else reject(v);
    }
    try {
      flux = canvas.captureStream(30);
      var mime = (typeof _passioBestVideoMime === "function") ? _passioBestVideoMime() : "";
      var opts = { videoBitsPerSecond: 2500000 };
      if (mime) opts.mimeType = mime;
      rec = new MediaRecorder(flux, opts);
    } catch (e) { reject(e); return; }
    // Aller puis retour (sans doubler les deux bouts), répété.
    var cycle = images.concat(images.slice(1, -1).reverse());
    var ordre = [];
    for (var b = 0; b < ME_BOOM.boucles; b++) ordre = ordre.concat(cycle);
    var i = 0;
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) morceaux.push(ev.data); };
    rec.onerror = function (ev) { conclure(false, (ev && ev.error) || new Error("boomerang-encodeur")); };
    rec.onstop = function () {
      // Type SANS paramètres codecs (virgule interdite dans une data URL — cf. _meOnRecordingStop).
      var type = ((morceaux[0] && morceaux[0].type) || "video/webm").split(";")[0];
      var blob = new Blob(morceaux, { type: type });
      if (!blob.size) { conclure(false, new Error("boomerang-vide")); return; }
      var r = new FileReader();
      r.onload = function () { conclure(true, r.result); };
      r.onerror = function () { conclure(false, r.error || new Error("boomerang-lecture")); };
      r.readAsDataURL(blob);
    };
    try { rec.start(); } catch (e) { conclure(false, e); return; }
    meCap.boomArreter = function () { try { if (rec.state !== "inactive") rec.stop(); } catch (_) {} conclure(false, new Error("boomerang-abandonne")); };
    // Un encodeur qui ne conclut jamais ne doit pas laisser l'écran en attente.
    garde = setTimeout(function () { try { if (rec.state !== "inactive") rec.stop(); } catch (_) {} conclure(false, new Error("boomerang-sans-verdict")); }, ME_BOOM.delaiMax);
    minuteur = setInterval(function () {
      if (i >= ordre.length) {
        clearInterval(minuteur);
        try { if (rec.state !== "inactive") rec.stop(); } catch (e) { conclure(false, e); }
        return;
      }
      try { ctx.drawImage(ordre[i], 0, 0); } catch (e) {}
      i++;
      if (surProgres) { try { surProgres(i / ordre.length); } catch (_) {} }
    }, Math.round(1000 / ME_BOOM.ips));
  });
}

function mePickMedia() { var i = document.getElementById("meMediaInput"); if (i) i.click(); }
// MODE « CRÉER » façon Instagram (2026-11-26). Le bouton « Aa » de la capture
// remplissait l'écran d'un dégradé et s'arrêtait là : aucune consigne, aucun
// curseur, il fallait trouver « Aa » tout en bas puis remplir une feuille.
// Désormais : fond coloré ET clavier ouvert d'un seul toucher, on écrit
// directement sur la story ; le fond se change depuis l'éditeur ou la barre.
// ⚠️ `focus()` doit partir DANS le geste (clic) : iOS n'ouvre pas le clavier
// sur un focus différé.
function meCycleBg() {
  if (meState.mode === "bobine") return;
  var ed = document.getElementById("mediaEditor");
  if (ed && ed.classList.contains("phase-edit") && ed.classList.contains("me-fond")) { meChangerFond(); return; }
  _meMontageDemonter();
  meState.media = null; meState.mediaType = null; meState.source = null; meState.montage = null;
  if (ed) ed.classList.remove("me-video");
  _meRemoveVideoControls();
  _meRevokePreviewUrl();
  document.getElementById("meMedia").innerHTML = "";
  meState.bg = STORY_BGS[meState.bgIdx] || STORY_BGS[0];
  meChoisirFiltre("normal");
  document.getElementById("meCanvas").style.background = meState.bg;
  document.getElementById("mePlaceholder").classList.add("hidden");
  meEnterEditPhase();
  if (ed) ed.classList.add("me-fond");
  _meMajVide(); _meMajBoutonsFond();
  meOuvrirEditeurTexte(null);
}
// Fond suivant (mode Créer uniquement).
function meChangerFond() {
  if (meState.mode === "bobine" || meState.media) return;
  meState.bgIdx = (meState.bgIdx + 1) % STORY_BGS.length;
  meState.bg = STORY_BGS[meState.bgIdx];
  var c = document.getElementById("meCanvas"); if (c) c.style.background = meState.bg;
  _meMajBoutonsFond();
  // Le focus reste dans le champ si l'éditeur est ouvert (le clavier ne retombe pas).
  var champ = document.getElementById("meTeChamp");
  var ed = document.getElementById("mediaEditor");
  if (champ && ed && ed.classList.contains("me-texte-ouvert")) { try { champ.focus(); } catch (e) {} }
}
function _meMajBoutonsFond() {
  var suivant = STORY_BGS[(meState.bgIdx + 1) % STORY_BGS.length];
  ["meFondBtn", "meTeFond"].forEach(function (id) { var b = document.getElementById(id); if (b) { b.style.background = suivant; b.style.setProperty("--me-fond-suivant", suivant); } });
}
function _meMajVide() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  ed.classList.toggle("me-vide", !meState.overlays.length && !(meState.dessin && meState.dessin.length));
}
function _meReadFile(file) {
  return new Promise(function(res, rej) { var r = new FileReader(); r.onload = function() { res(r.result); }; r.onerror = function() { rej(r.error); }; r.readAsDataURL(file); });
}

// ── Overlay de progression (compression vidéo) ──
// LOT-15 (CRE-C18) : `surAnnuler` pose un bouton « Annuler » — la préparation
// d'une vidéo lourde pouvait durer 90 s sans aucune commande.
function _meShowProgress(label, surAnnuler) {
  _meHideProgress();
  var d = document.createElement("div");
  d.id = "meProgressOv";
  d.style.cssText = "position:fixed;inset:0;z-index:5200;background:rgba(0,0,0,0.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#fff;padding:24px;text-align:center;";
  d.innerHTML = '<div style="font-weight:800;font-size:15px;">' + escapeHtml(label || "Traitement…") + '</div>'
    + '<div style="width:min(260px,70vw);height:8px;border-radius:999px;background:rgba(255,255,255,0.2);overflow:hidden;"><div id="meProgressBar" style="height:100%;width:0%;background:var(--accent);transition:width 120ms linear;"></div></div>'
    + '<div id="meProgressPct" style="font-size:12px;color:rgba(255,255,255,0.7);">0 %</div>';
  if (typeof surAnnuler === "function") {
    var b = document.createElement("button");
    b.type = "button"; b.id = "meProgressAnnuler"; b.className = "btn ghost"; b.textContent = "Annuler";
    b.style.cssText = "min-height:44px;min-width:120px;color:#fff;border-color:rgba(255,255,255,0.6);";
    b.addEventListener("click", function () { surAnnuler(); });
    d.appendChild(b);
  }
  document.body.appendChild(d);
}
function _meUpdateProgress(p) {
  var bar = document.getElementById("meProgressBar");
  var pct = document.getElementById("meProgressPct");
  var v = Math.max(0, Math.min(100, Math.round((p || 0) * 100)));
  if (pct && pct.textContent === v + " %") return;
  if (bar) bar.style.width = v + "%";
  if (pct) pct.textContent = v + " %";
}
// iOS : la lecture sonore exige un toucher. Un bouton DANS l'overlay de
// progression ; `relancer` est appelé dans le gestionnaire de clic (le geste).
function _meDemanderToucher(relancer) {
  var d = document.getElementById("meProgressOv");
  if (!d) return false;
  var b = document.getElementById("meProgressToucher");
  if (b) b.remove();
  b = document.createElement("button");
  b.type = "button"; b.id = "meProgressToucher"; b.className = "btn primary";
  b.textContent = "Toucher pour préparer la vidéo";
  b.style.cssText = "min-height:48px;min-width:220px;font-weight:800;";
  b.addEventListener("click", function () { b.remove(); relancer(); });
  var annuler = document.getElementById("meProgressAnnuler");
  if (annuler) d.insertBefore(b, annuler); else d.appendChild(b);
  return true;
}
function _meHideProgress() { var d = document.getElementById("meProgressOv"); if (d) d.remove(); }

// Le son peut aller au bout alors que le MP4 prolonge sa dernière image
// pendant des dizaines de secondes. Vérifier les horodatages des images du
// résultat encodé, avant de le proposer à la publication.
function verifierImagesEncodees(blob, duree, signal, apercu) {
  return new Promise(function (resolve, reject) {
    var lecteur = document.createElement("video");
    var url = URL.createObjectURL(blob);
    var derniere = null, rappel, termine = false;
    var tolerance = Math.min(2, duree / 2);
    function finir(ok) {
      if (termine) return;
      termine = true;
      clearTimeout(delai);
      signal.removeEventListener("abort", interrompre);
      if (rappel !== undefined) lecteur.cancelVideoFrameCallback(rappel);
      lecteur.onerror = lecteur.onended = null;
      lecteur.pause();
      lecteur.removeAttribute("src");
      lecteur.load();
      lecteur.remove();
      URL.revokeObjectURL(url);
      if (ok) resolve(); else reject(new Error("video-images-incompletes"));
    }
    function interrompre() { finir(false); }
    function image(_maintenant, meta) {
      if (meta.mediaTime - (derniere || 0) > 2) { interrompre(); return; }
      derniere = meta.mediaTime;
      rappel = lecteur.requestVideoFrameCallback(image);
    }
    var delai = setTimeout(interrompre, duree * 1000 + 5000);
    signal.addEventListener("abort", interrompre);
    if (signal.aborted || !lecteur.requestVideoFrameCallback) { interrompre(); return; }
    lecteur.muted = lecteur.playsInline = true;
    if (apercu && apercu.isConnected) {
      lecteur.style.cssText = apercu.style.cssText;
      lecteur.setAttribute("aria-hidden", "true");
      apercu.replaceWith(lecteur);
    }
    lecteur.onerror = interrompre;
    lecteur.onended = function () {
      var fin = lecteur.currentTime;
      finir(derniere !== null && Math.abs(fin - duree) <= 1 && derniere >= Math.max(duree, fin) - tolerance);
    };
    lecteur.src = url;
    lecteur.playbackRate = Math.min(4, Math.max(1, duree / 5));
    rappel = lecteur.requestVideoFrameCallback(image);
    lecteur.play().catch(interrompre);
  });
}

// Compresse/ré-encode une vidéo côté client (canvas + MediaRecorder), avec
// dimensions réduites et débit cible : l'encodeur ne garantit pas ce débit.
// Rejette si le navigateur ne supporte pas ; le routage WebAudio préserve le son.
// `ctl` (4ᵉ argument, facultatif) : pilotage de l'appelant — dureeMax, surCoupe,
// surDemarrage, demanderGeste, abandon. Séparé de `opts` (profil d'encodage).
function passioCompressVideo(file, opts, onProgress, ctl) {
  opts = opts || {}; ctl = ctl || {};
  var maxDim = opts.maxDim || 720, bitrate = opts.bitrate || 1200000;
  return new Promise(function(resolve, reject) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { reject(new Error("unsupported")); return; }
    var url = URL.createObjectURL(file);
    var actx = null; // AudioContext du routage audio (fermé au cleanup)
    function cleanup() {
      video.onerror = video.onended = video.ontimeupdate = video.onloadedmetadata = null;
      video.remove();
      if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
      URL.revokeObjectURL(url);
      if (actx) { var a = actx; actx = null; a.close().catch(function () {}); }
    }
    var video = document.createElement("video");
    video.playsInline = true; video.preload = "auto"; video.src = url; video.volume = 0;
    var progression = document.getElementById("meProgressOv");
    if (progression) {
      // Garder le décodeur source visible pendant la recapture sur mobile.
      video.style.cssText = "width:min(260px,70vw);height:min(24vh,180px);object-fit:contain;pointer-events:none;";
      video.setAttribute("aria-hidden", "true");
      progression.prepend(video);
    }
    video.onerror = function() { cleanup(); reject(new Error("video load failed")); };
    video.onloadedmetadata = function() {
      var dur = video.duration;
      // Une vidéo FILMÉE dans l'app (MediaRecorder) annonce souvent une durée
      // infinie : l'appelant qui la connaît (durée d'enregistrement) la passe.
      if (!isFinite(dur) || dur <= 0) dur = Number(ctl.dureeConnue) || NaN;
      if (!isFinite(dur) || dur <= 0) { cleanup(); reject(new Error("bad duration")); return; }
      // ⚠️ UNE VIDÉO LONGUE SE COUPE, ELLE NE SE REFUSE PLUS (2026-11-22). La
      // garde `dur > 65 → reject("too long")` faisait de TOUTE vidéo de
      // galerie de plus d'une minute un refus — mesuré : une testeuse iPhone,
      // vidéo de 34 Mo, refusée deux fois de suite. On encode les
      // VIDEO_DUREE_MAX premières secondes (comme une story ailleurs).
      // MONTAGE (2026-11-26) : `ctl.debut` / `ctl.fin` (secondes) choisissent le
      // passage encodé — c'est le ✂️ de l'éditeur ; la borne VIDEO_DUREE_MAX
      // s'applique au PASSAGE, pas à la vidéo source.
      var durMax = ctl.dureeMax || 60;
      var debut = Math.max(0, Math.min(Number(ctl.debut) || 0, dur - 0.2));
      // Sur un WebM sans index, un seek peut avancer l'horloge avant que la
      // première image du passage soit décodée. Amorcer la lecture en amont.
      var amorce = Math.max(0, debut - 1);
      var fin = (Number(ctl.fin) > debut) ? Math.min(Number(ctl.fin), dur) : dur;
      var coupee = (fin - debut) > durMax + 0.5;
      if (coupee) fin = debut + durMax;
      var durEff = fin - debut;
      var arretA = (fin < dur - 0.05) ? fin : 0;   // 0 : jusqu'à la fin naturelle
      var sansSon = !!ctl.sansSon;                 // « Son d'origine » coupé au montage
      var scale = Math.min(1, maxDim / Math.max(video.videoWidth || maxDim, video.videoHeight || maxDim));
      // H.264 attend des dimensions paires : 1920×1080 ramené à 720 donnerait
      // sinon 720×405, refusé par certains encodeurs matériels.
      var w = Math.max(2, Math.round((video.videoWidth || maxDim) * scale / 2) * 2);
      var h = Math.max(2, Math.round((video.videoHeight || maxDim) * scale / 2) * 2);
      var canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext("2d");
      var cstream, pisteCanvas, pisteAudio;
      // AUDIO GARANTI : l'élément est routé via WebAudio vers un
      // MediaStreamDestination dont la piste est ajoutée à l'enregistrement.
      // createMediaElementSource DÉTOURNE la sortie de l'élément vers le graphe
      // (rien n'est joué sur les haut-parleurs pendant l'optimisation), et comme
      // le gain de l'élément s'applique au graphe, il faut volume=1 non-muet.
      // L'ancien video.captureStream() perdait le son (piste absente avant play
      // sur certains navigateurs, ou muette à cause de volume=0).
      // Sans son (montage) : aucune piste audio, élément muet — iOS lit alors
      // sans exiger de toucher.
      if (sansSon) { video.muted = true; }
      else try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          actx = new AC();
          var srcNode = actx.createMediaElementSource(video);
          video.muted = false; video.volume = 1;
          try { actx.resume(); } catch (e) {}
        }
      } catch (e) { actx = null; }
      if (!actx && !sansSon) {
        // Repli historique (pas d'AudioContext — quasi inexistant en pratique).
        try {
          var vstream = video.captureStream ? video.captureStream() : (video.mozCaptureStream ? video.mozCaptureStream() : null);
          pisteAudio = vstream && vstream.getAudioTracks && vstream.getAudioTracks()[0];
        } catch (e) {}
      }
      // mp4/H.264 en priorité (lisible sur iPhone) — même logique que meStartRecording.
      var mime = (typeof _passioBestVideoMime === "function") ? _passioBestVideoMime() : "";
      var recOpts = { videoBitsPerSecond: bitrate, audioBitsPerSecond: 96000 };
      if (mime) recOpts.mimeType = mime;
      var rec;
      var chunks = [], raf = 0, imageDessinee = -1;
      var verification = new AbortController();
      async function terminerEncodage() {
        cancelAnimationFrame(raf);
        cstream.getTracks().forEach(function (piste) { piste.stop(); });
        if (abandonne) return;
        // Type sans paramètres codecs (virgule interdite dans une data URL — cf. _meOnRecordingStop).
        var blob = new Blob(chunks, { type: ((chunks[0] && chunks[0].type) || "video/webm").split(";")[0] });
        var statut = progression && progression.querySelector("#meProgressPct");
        if (statut) statut.textContent = "Vérification des images…";
        try { await verifierImagesEncodees(blob, durEff, verification.signal, video); }
        catch (e) { cleanup(); reject(e); return; }
        var r = new FileReader();
        r.onload = function() { cleanup(); if (coupee && ctl.surCoupe) { try { ctl.surCoupe(durMax); } catch (_) {} } resolve(r.result); };
        r.onerror = function() { cleanup(); reject(r.error); };
        r.readAsDataURL(blob);
      }
      function dessinerImage() {
        if (!pisteCanvas || !rec || rec.state !== "recording" || video.readyState < 2) return;
        // Une horloge audio qui avance ne crée pas une nouvelle image.
        var qualite = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality();
        var image = qualite && qualite.totalVideoFrames - qualite.droppedVideoFrames;
        if (image > 0 && image === imageDessinee) return;
        try {
          ctx.drawImage(video, 0, 0, w, h);
          if (pisteCanvas && pisteCanvas.requestFrame) pisteCanvas.requestFrame();
          imageDessinee = image;
        } catch (e) { echec(e); }
      }
      function draw() {
        dessinerImage();
        if (abandonne) return;
        if (onProgress) onProgress(Math.max(0, Math.min(1, (video.currentTime - debut) / durEff)));
        if (finDePassage()) return;
        if (!video.ended) raf = requestAnimationFrame(draw);
      }
      function finDePassage() {
        if (!rec || !arretA || video.currentTime < arretA || rec.state === "inactive") return false;
        video.pause(); rec.stop(); return true;
      }
      video.ontimeupdate = function () { if (!finDePassage()) dessinerImage(); };
      video.onended = function() { try { if (rec.state !== "inactive") rec.stop(); } catch (e) {} };
      // ⚠️ iOS REFUSE `play()` D'UN ÉLÉMENT SONORE HORS D'UN TOUCHER
      // (NotAllowedError, mesuré le 2026-11-22 : 4 refus de suite sur une vidéo
      // de 41 Mo, trop lourde pour le repli brut). Le `change` du sélecteur de
      // fichier, suivi d'`await`, n'est plus un geste. Au lieu de rejeter, on
      // demande UN toucher (`ctl.demanderGeste`) et on relance DANS ce geste —
      // muter la vidéo aurait publié une vidéo sans son.
      // Abandon posé par `echec` : un `seeked` (ou son délai de 4 s) qui arrive
      // APRÈS l'annulation ne doit pas démarrer un encodage fantôme.
      var abandonne = false;
      function lancer() {
        if (abandonne) return Promise.resolve();
        try { if (actx && actx.state === "suspended") actx.resume(); } catch (_) {}
        var p = video.play();
        if (!p || !p.then) { attendreDebut(); return Promise.resolve(); }
        return p.then(attendreDebut);
      }
      var demarre = false;
      function attendreDebut() {
        if (abandonne || demarre) return;
        if (video.currentTime < debut) { raf = requestAnimationFrame(attendreDebut); return; }
        if (debut && video.currentTime > debut + 0.25) { echec(new Error("seek impossible")); return; }
        demarrer();
      }
      function demarrer() {
        if (demarre || abandonne) return; demarre = true;
        try {
          // La piste commence sur une image décodée, après la recherche du
          // passage et l'éventuel geste iOS. Leur attente ne doit pas devenir
          // une première image fixe en avance sur la piste sonore.
          // Si la source respecte déjà le profil mobile, conserver sa piste
          // d'images et son horloge native. Le montage et le débit cible
          // s'appliquent toujours dans MediaRecorder.
          if (w === video.videoWidth && h === video.videoHeight && video.captureStream) {
            try {
              var direct = video.captureStream();
              var piste = direct.getVideoTracks()[0];
              var cadence = piste && piste.getSettings().frameRate;
              if (piste && cadence > 0 && cadence <= 30) cstream = new MediaStream([piste]);
              direct.getTracks().forEach(function (t) { if (!cstream || t !== piste) t.stop(); });
            } catch (_) { /* capture native indisponible : passer par le canevas */ }
          }
          if (!cstream) {
            ctx.drawImage(video, 0, 0, w, h);
            cstream = canvas.captureStream(30);
            pisteCanvas = cstream.getVideoTracks()[0];
          }
          if (actx && srcNode) {
            // Ouvrir les deux pistes au même instant : la piste WebAudio
            // n'accumule ni le délai de play() ni l'amorce du montage.
            var dest = actx.createMediaStreamDestination();
            srcNode.connect(dest); // aucune sortie vers les haut-parleurs
            pisteAudio = dest.stream.getAudioTracks()[0];
          }
          if (pisteAudio) cstream.addTrack(pisteAudio);
          rec = new MediaRecorder(cstream, recOpts);
          rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
          rec.onstop = terminerEncodage;
          rec.onerror = function (ev) { echec(ev.error || new Error("video-encodage")); };
          rec.start();
        } catch (e) { if (cstream) cstream.getTracks().forEach(function (piste) { piste.stop(); }); echec(e); return; }
        if (ctl.surDemarrage) { try { ctl.surDemarrage(durEff); } catch (_) {} }
        draw();
      }
      function echec(e) { abandonne = true; try { video.pause(); } catch (_) {} try { if (rec.state !== "inactive") rec.stop(); } catch (_) {} cleanup(); reject(e); }
      // L'appelant qui renonce (annulation, expiration) LIBÈRE tout : sinon
      // l'AudioContext survit, et iOS en plafonne le nombre — la vidéo suivante
      // partirait sans son.
      if (ctl.abandon) ctl.abandon(function () { cancelAnimationFrame(raf); verification.abort(); echec(new Error("abandon")); });
      // Début du passage (montage) : on se place AVANT de lire. Un appareil qui
      // ne sait pas s'y placer (vidéo filmée sans index) refuse le montage —
      // jamais un passage encodé depuis 0 s présenté comme celui choisi.
      function seDeplacer() {
        if (amorce < 0.05) return Promise.resolve();
        return new Promise(function (res, rej) {
          var fini = false;
          var conclure = function () {
            if (fini) return; fini = true;
            video.removeEventListener("seeked", conclure);
            if (Math.abs(video.currentTime - amorce) > 0.75) rej(new Error("seek impossible")); else res();
          };
          video.addEventListener("seeked", conclure);
          setTimeout(conclure, 4000);
          try { video.currentTime = amorce; } catch (e) { conclure(); }
        });
      }
      seDeplacer().then(lancer).catch(function(e) {
        if (e && e.name === "NotAllowedError" && typeof ctl.demanderGeste === "function") {
          ctl.demanderGeste(function () { lancer().catch(echec); });
        } else echec(e);
      });
    };
  });
}

// ⚠️ UNE SEULE AUTORITÉ POUR PRÉPARER UNE VIDÉO À L'ENVOI — LES TROIS PORTES
// PASSENT PAR ICI : `meOnMedia` (éditeur média), `#videoInput` (Studio, app-06)
// et `handleAttachFile` (pièce jointe de messagerie, app-09).
// ⚠️ LA PREMIÈRE RÉDACTION DISAIT « LES DEUX PORTES », ET C'ÉTAIT FAUX : la
// troisième, la messagerie, n'avait AUCUNE borne de taille (son contrôle de
// 40 Mo est image-seulement). Relevé par `audit-passio` le jour même. Un lot qui
// se réclame de « corriger une surface, c'est corriger une surface » et qui en
// oublie une troisième est exactement ce que la règle décrit. Mesuré le 2026-09-19 : 9 vidéos pesaient 68 Mo, soit 85 % de
// TOUT le Storage, la plus grosse à 24 Mo — parce que `passioCompressVideo`
// n'avait QU'UN appelant (`meOnMedia`) et que la porte du Studio (`#videoInput`,
// app-06) lisait le fichier BRUT jusqu'à 30 Mo. Les images, elles, passent par
// `passioCompressImage` depuis toujours : la discipline existait, elle n'avait
// jamais atteint la vidéo. Famille « corriger une surface, c'est corriger une
// surface » — d'où UNE FONCTION, et non une copie des trois seuils dans la
// seconde porte : posés deux fois, ils divergent sur celui qu'on oublie.
// Rend une data URL, ou LÈVE une erreur portant `motifUtilisateur` — le message
// EXACT à afficher. L'appelant ne re-décide rien (même contrat que
// `nomCompteValide` / `motDePasseVerdict`).
var VIDEO_COMPRESSER_AU_DELA = 2 * 1024 * 1024;   // au-delà : profil mobile 720p
var VIDEO_BRUT_MAX = 25 * 1024 * 1024;            // repli brut si la compression échoue
var VIDEO_PLAFOND_DUR = 150 * 1024 * 1024;        // garde-fou mémoire absolu
var VIDEO_COMPRESSION_DELAI_MAX = 90000;          // au-delà : la compression n'a pas de verdict
var VIDEO_DUREE_MAX = 60;                         // secondes encodées ; au-delà la vidéo est COUPÉE

function _erreurVideo(motif) {
  var e = new Error("video-refusee");
  e.motifUtilisateur = motif;
  return e;
}

function tailleVideoPreparee(dataUrl) {
  var debut = dataUrl.indexOf(",") + 1;
  var remplissage = /==$/.test(dataUrl) ? 2 : (/=$/.test(dataUrl) ? 1 : 0);
  return Math.max(0, Math.floor((dataUrl.length - debut) * 3 / 4) - remplissage);
}

function retourVideoPreparee(file, dataUrl, issue) {
  // Une mesure par préparation, jamais une par frame ni URL/nom de fichier.
  // Ce sont les octets réellement produits ; le débit cible n'est pas un gain.
  try { if (window.tel && tel.action) tel.action("video_preparee", {
    entree_octets: file.size, sortie_octets: tailleVideoPreparee(dataUrl), issue: issue
  }); } catch (e) {}
  return dataUrl;
}

async function passioVideoPourEnvoi(file, montage) {
  var mo = Math.round((file.size || 0) / 1048576);
  // Un webm n'est pas lisible sur iPhone : si le navigateur sait encoder en mp4,
  // on CONVERTIT même un petit fichier (le ré-encodage sert alors de transcodage
  // universel, pas seulement de compression).
  var _isWebm = /webm/i.test(file.type || file.name || "");
  var _canMp4 = (typeof _passioBestVideoMime === "function") && _passioBestVideoMime().indexOf("video/mp4") === 0;
  var transcodageRequis = _isWebm && _canMp4;
  // MONTAGE (✂️ de l'éditeur, 2026-11-26) : `montage` = { debut, fin, sansSon,
  // dureeConnue }. Un passage choisi ou un son coupé IMPOSE l'encodage : ni le
  // raccourci « petit fichier », ni l'original « plus léger », ni le repli brut
  // ne peuvent rendre la vidéo entière à la place du passage choisi.
  var avecMontage = !!(montage && ((Number(montage.debut) > 0.05) || Number(montage.fin) > 0 || montage.sansSon));
  if (file.size <= VIDEO_COMPRESSER_AU_DELA && !transcodageRequis && !avecMontage) return retourVideoPreparee(file, await _meReadFile(file), "original");
  if (file.size > VIDEO_PLAFOND_DUR) {
    throw _erreurVideo("Vidéo trop lourde (" + mo + " Mo). Filme directement dans l'app, ou choisis une vidéo plus légère.");
  }
  try {
    if (typeof passioCompressVideo !== "function") throw new Error("unsupported");
    var _annuler;
    var _annulation = new Promise(function (_r, rej) { _annuler = function () { var e = _erreurVideo("Préparation annulée."); e.annulee = true; rej(e); }; });
    _meShowProgress(avecMontage ? "Montage de la vidéo…" : "Optimisation de la vidéo…", function () { _annuler(); });
    // ⚠️ `passioCompressVideo` PEUT NE JAMAIS SE RÉGLER, et l'overlay ne se
    // retire que sur une sortie. Sa boucle de dessin est un `requestAnimationFrame`
    // et elle ne conclut que sur `video.onended` : une page passée en arrière-plan
    // pendant l'encodage (geste banal sur une vidéo d'une minute) suspend la
    // lecture, `onended` ne part jamais, `rec.stop()` non plus — la promesse reste
    // EN VOL. C'est l'invariant maison « jamais de rendu cadencé sur rAF : une
    // page qui ne compose pas de frames ne le déclenche pas », vu par son autre
    // bout. Conséquence : `#meProgressOv` (position:fixed, inset:0, z-index 5200,
    // sans croix et sans Échap) reste posé — l'application est MORTE jusqu'au
    // rechargement. Le mode d'échec préexistait à l'éditeur média ; ce lot l'a
    // branché sur le Studio ET la messagerie, donc il a TRIPLÉ sa surface sans
    // appliquer le patron `Promise.race` que le même lot cite ailleurs
    // (`_referentielEnCours`, passions-flat.js). L'expiration retombe dans le
    // `catch` ci-dessous : repli brut sous 25 Mo, sinon refus NOMMÉ.
    var _minuteur, _expirer, _abandonner = null, _coupeA = 0;
    // Le minuteur ne compte que le TRAVAIL : il se suspend pendant qu'on attend
    // le toucher (iOS) et se ré-arme au démarrage réel, à la durée encodée
    // + marge — un délai fixe de 90 s coupait une vidéo de 60 s sur un
    // téléphone lent.
    function _armer(ms) { clearTimeout(_minuteur); _minuteur = setTimeout(_expirer, ms); }
    var dataUrl = await Promise.race([
      passioCompressVideo(file, { maxDim: 720, bitrate: 1200000 }, _meUpdateProgress, {
        dureeMax: VIDEO_DUREE_MAX,
        debut: avecMontage ? Number(montage.debut) || 0 : 0,
        fin: avecMontage ? Number(montage.fin) || 0 : 0,
        sansSon: !!(avecMontage && montage.sansSon),
        dureeConnue: montage ? Number(montage.dureeConnue) || 0 : 0,
        surCoupe: function (s) { _coupeA = s; },
        surDemarrage: function (d) { _armer(Math.max(VIDEO_COMPRESSION_DELAI_MAX, Math.round(d * 1000) + 45000)); },
        abandon: function (f) { _abandonner = f; },
        demanderGeste: function (relancer) {
          if (_meDemanderToucher(function () { _armer(VIDEO_COMPRESSION_DELAI_MAX); relancer(); })) clearTimeout(_minuteur);
          else _expirer();
        }
      }),
      new Promise(function (_r, rej) {
        _expirer = function () { rej(new Error("compression-sans-verdict")); };
        _armer(VIDEO_COMPRESSION_DELAI_MAX);
      }),
      _annulation
    ]);
    clearTimeout(_minuteur);
    if (!dataUrl || dataUrl.length < 1000) throw new Error("empty result");
    // Réencoder une source déjà efficace peut la grossir. Garder l'original,
    // sauf conversion WebM→MP4 nécessaire à la compatibilité iPhone.
    if (avecMontage) return retourVideoPreparee(file, dataUrl, "montage");
    if (_coupeA) { try { toast("Vidéo coupée aux " + _coupeA + " premières secondes"); } catch (_) {} }
    else if (!transcodageRequis && tailleVideoPreparee(dataUrl) >= file.size) {
      return retourVideoPreparee(file, await _meReadFile(file), "original_plus_petit");
    }
    return retourVideoPreparee(file, dataUrl, transcodageRequis ? "transcodage" : "compression");
  } catch (e) {
    // Compression indisponible (vieux navigateur, codec absent) mais taille
    // encore uploadable : on garde la vidéo brute plutôt que de refuser — le
    // délai d'upload est proportionnel à la taille.
    // ⚠️ ON TRACE AVANT DE REPLIER. Ce `catch` attrape aussi bien un codec
    // absent qu'une `ReferenceError` dans `passioCompressVideo` : sans trace, une
    // régression du compresseur ferait retomber TOUT le monde sur l'envoi brut —
    // c'est-à-dire sur le défaut même que ce lot ferme — et le seul symptôme
    // serait la courbe de Storage qui remonte des semaines plus tard. Ni la
    // Sentinelle ni le pilotage ne verraient rien. Famille du bug `diagLog`.
    // Annulée par la personne : ni repli brut, ni trace d'incident.
    if (e && e.annulee) throw e;
    try { if (typeof diagLog === "function") diagLog("video_compression_repli: " + ((e && e.message) || e)); } catch (_) {}
    try { if (window.tel && tel.error) tel.error(e, { action: "video_compression_repli", severity: "warn", meta: { mo: mo } }); } catch (_) {}
    // Un MONTAGE n'a pas de repli brut : la vidéo entière n'est pas le passage choisi.
    // Une préparation sans verdict, c'est le plus souvent l'app passée en
    // arrière-plan (la lecture s'y suspend) : on le dit, l'appareil sait encoder.
    if (e && e.message === "video-images-incompletes" && (avecMontage || file.size > VIDEO_BRUT_MAX)) {
      throw _erreurVideo("La préparation n’a pas conservé les images jusqu’au bout. Garde PASSIO au premier plan et réessaie.");
    }
    if (avecMontage) throw _erreurVideo((e && e.message === "compression-sans-verdict")
      ? "Montage interrompu — garde l'app ouverte pendant la préparation, puis réessaie."
      : "Montage impossible sur cet appareil — ta vidéo n'a pas été modifiée.");
    if (file.size <= VIDEO_BRUT_MAX) return retourVideoPreparee(file, await _meReadFile(file), "repli");
    // Une vidéo longue n'est plus un motif de refus (coupée à VIDEO_DUREE_MAX,
    // 2026-11-22) : ici, c'est l'appareil qui n'a pas su l'encoder.
    throw _erreurVideo("Vidéo impossible à optimiser sur cet appareil (" + mo + " Mo). Réessaie avec une vidéo de moins d'une minute, ou filme directement dans l'app.");
  } finally {
    clearTimeout(_minuteur);
    // Annulée ou expirée : le compresseur encore en vol libère son AudioContext
    // (sans effet s'il a déjà conclu : `echec` sur une promesse réglée).
    if (_abandonner && !dataUrl) { try { _abandonner(); } catch (_) {} }
    // ⚠️ UN SEUL POINT DE RETRAIT. Il était appelé sur les deux branches, ce qui
    // laissait une troisième sortie découverte : un `return`/`throw` ajouté plus
    // tard dans le `try`. Un overlay plein écran qui survit à sa cause n'est pas
    // un défaut d'affichage, c'est une application verrouillée.
    _meHideProgress();
  }
}

async function meOnMedia(ev) {
  var file = ev.target.files && ev.target.files[0]; ev.target.value = "";
  if (!file) return;
  var isVideo = (file.type || "").indexOf("video/") === 0;
  if (!isVideo && (file.type || "").indexOf("image/") !== 0) { toast("Photo ou vidéo uniquement"); return; }
  // Une bobine est une vidéo : on refuse les photos même via la galerie.
  if (meState.mode === "bobine" && !isVideo) { toast("Une bobine est une vidéo — choisis une vidéo"); return; }
  try {
    var dataUrl;
    // Seuils, transcodage webm→mp4 et repli brut : `passioVideoPourEnvoi`, la
    // seule autorité, partagée avec la porte du Studio (#videoInput, app-06).
    if (isVideo) {
      // ✂️ Une vidéo de galerie plus longue que la durée maximale : on CHOISIT
      // le passage avant d'encoder (il était coupé d'office à ses 60 premières
      // secondes). Durée illisible : chemin historique, coupe au début.
      var duree = await _meDureeFichier(file);
      // Appareil sans encodeur, ou fichier au-delà du garde-fou mémoire : le
      // montage n'aboutirait pas — chemin historique (coupe au début, repli brut).
      var peutMonter = !!(window.MediaRecorder && window.HTMLCanvasElement && HTMLCanvasElement.prototype.captureStream) && file.size <= VIDEO_PLAFOND_DUR;
      if (peutMonter && duree > VIDEO_DUREE_MAX + 0.5) {
        meOuvrirMontage({ importation: true, source: { blob: file, duree: duree, origine: "fichier" } });
        return;
      }
      dataUrl = await passioVideoPourEnvoi(file);
      meSetMedia(dataUrl, "video");
      meState.source = { blob: file, duree: duree, origine: "fichier" };
      meState.montage = null;
      return;
    } else {
      try { dataUrl = await window.passioCompressImage(file, 1280, 0.85); } catch (e) { dataUrl = await _meReadFile(file); }
    }
    meSetMedia(dataUrl, isVideo ? "video" : "photo");
  } catch (e) {
    _meHideProgress();
    toast((e && e.motifUtilisateur) || "Impossible de charger ce média");
  }
}
function meSetMedia(dataUrl, type) {
  meState.media = dataUrl; meState.mediaType = type;
  // ✂️ n'existe que pour une vidéo ; une photo n'a ni source vidéo ni montage.
  if (type !== "video") { meState.source = null; meState.montage = null; }
  try { var _edM = document.getElementById("mediaEditor"); if (_edM) { _edM.classList.remove("me-fond"); _edM.classList.toggle("me-video", type === "video"); } } catch (e) {}
  _meRemoveVideoControls(); // nettoie d'éventuels contrôles de la vidéo précédente
  _meRevokePreviewUrl();    // libère l'éventuel blob: de l'aperçu précédent
  var box = document.getElementById("meMedia");
  if (type === "video") {
    // ⚠️ Un <video src="data:video/…;base64,…"> ne se lit PAS de façon fiable
    // (Chrome n'autoplay/ne seek pas une grosse data URI → cadre noir figé).
    // On lit donc l'aperçu depuis un blob: URL, tout en gardant meState.media
    // en base64 pour la publication/l'upload.
    var blob = _meDataUrlToBlob(dataUrl);
    var src = blob ? (meState._previewUrl = URL.createObjectURL(blob)) : dataUrl;
    // ⚠️ Élément construit en DOM (PAS innerHTML) : l'attribut `muted` posé par le
    // parseur HTML n'est pas toujours répercuté sur la propriété → la vidéo est
    // traitée comme sonore → autoplay refusé → aperçu figé/noir (iOS surtout).
    box.innerHTML = "";
    var vid = document.createElement("video");
    vid.muted = true; vid.defaultMuted = true; vid.loop = true; vid.autoplay = true;
    vid.preload = "auto"; vid.playsInline = true;
    vid.setAttribute("muted", ""); vid.setAttribute("playsinline", ""); vid.setAttribute("webkit-playsinline", "");
    if(!passioMediaProteges.poserVideo(vid,src))vid.src=src;
    box.appendChild(vid);
    // iOS ne peint pas la 1ʳᵉ image tant que la lecture n'a pas démarré → on
    // force un micro-seek pour afficher une vraie image au lieu d'un cadre noir.
    vid.addEventListener("loadedmetadata", function() { try { if (vid.currentTime === 0) vid.currentTime = 0.01; } catch (_) {} }, { once: true });
    _meTryPlayPreview(vid);
    _meSetupVideoPreviewControls(vid);
  } else {
    box.innerHTML = '<img ' + passioMediaProteges.attributImage(dataUrl) + '="' + safeUrlAttr(dataUrl) + '" alt=""/>';
  }
  document.getElementById("mePlaceholder").classList.add("hidden");
  meEnterEditPhase();
}
// Convertit une data URL base64 en Blob (pour un aperçu vidéo via blob: URL).
function _meDataUrlToBlob(dataUrl) {
  try {
    // Repère « ;base64, » (PAS la première virgule : un mime avec codecs vidéo+audio
    // « …avc1,mp4a… » contient une virgule et cassait le découpage).
    var mi = dataUrl.indexOf(";base64,");
    if (mi === -1) return null;
    var b64 = dataUrl.slice(mi + 8);
    var mime = (dataUrl.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream";
    var bin = atob(b64), len = bin.length, arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  } catch (e) { return null; }
}
// Libère le blob: URL de l'aperçu courant (évite les fuites mémoire).
function _meRevokePreviewUrl() {
  if (meState._previewUrl) { try { URL.revokeObjectURL(meState._previewUrl); } catch (_) {} meState._previewUrl = null; }
}

// Lance la lecture de l'aperçu ; si l'autoplay est refusé malgré muted (politiques
// mobiles), affiche un grand ▶ tappable — le tap est un geste utilisateur, donc
// play() est alors autorisé. Sans ça : aperçu figé « impossible à prévisualiser ».
function _meTryPlayPreview(video) {
  if (!video) return;
  var p;
  try { p = video.play(); } catch (_) {}
  if (!p || !p.catch) return;
  p.catch(function() {
    video.muted = true;
    var p2; try { p2 = video.play(); } catch (_) {}
    if (p2 && p2.catch) p2.catch(function() {
      var canvas = document.getElementById("meCanvas"); if (!canvas || document.getElementById("mePlayOverlay")) return;
      var btn = document.createElement("button");
      btn.type = "button"; btn.id = "mePlayOverlay"; btn.className = "me-play-overlay";
      btn.setAttribute("aria-label", "Lire la vidéo"); btn.textContent = "▶";
      btn.onclick = function(e) { e.stopPropagation(); try { video.play(); } catch (_) {} btn.remove(); };
      canvas.appendChild(btn);
    });
  });
}

// Contrôles de prévisualisation pour la vidéo en phase édition : l'utilisateur
// peut RELIRE sa bobine (lecture/pause + son) avant de la valider/publier. Posés
// dans #meCanvas au-dessus de la couche d'overlays (qui sinon intercepterait les
// clics). Non capturés dans le média publié (publication = meState.media + overlays).
function _meRemoveVideoControls() {
  var c = document.getElementById("mePreviewCtrls"); if (c) c.remove();
  var o = document.getElementById("mePlayOverlay"); if (o) o.remove();
}
function _meSetupVideoPreviewControls(video) {
  if (!video) return;
  var canvas = document.getElementById("meCanvas"); if (!canvas) return;
  var bar = document.createElement("div");
  bar.id = "mePreviewCtrls"; bar.className = "me-preview-ctrls";
  var soundBtn = document.createElement("button");
  soundBtn.type = "button"; soundBtn.className = "me-prev-btn"; soundBtn.setAttribute("aria-label", "Activer le son");
  var playBtn = document.createElement("button");
  playBtn.type = "button"; playBtn.className = "me-prev-btn"; playBtn.setAttribute("aria-label", "Lecture / pause");
  function syncPlay() { playBtn.textContent = video.paused ? "▶" : "⏸"; }
  function syncSound() { soundBtn.textContent = video.muted ? "🔇" : "🔊"; }
  playBtn.onclick = function(e) { e.stopPropagation(); if (video.paused) { try { video.play(); } catch(_){} } else { video.pause(); } };
  soundBtn.onclick = function(e) { e.stopPropagation(); video.muted = !video.muted; if (!video.muted && video.paused) { try { video.play(); } catch(_){} } syncSound(); };
  video.addEventListener("play", syncPlay);
  video.addEventListener("pause", syncPlay);
  bar.appendChild(soundBtn); bar.appendChild(playBtn);
  canvas.appendChild(bar);
  syncPlay(); syncSound();
}
// ════════════════════════════════════════════════════════════════════════
// ✂️ MONTAGE VIDÉO DANS L'APP (2026-11-26) — story ET bobine.
// « La possibilité de télécharger des vidéos et de les modifier direct dans
// l'app » (Benjamin). Une vidéo importée de plus d'une minute était coupée
// d'office à ses 60 PREMIÈRES secondes, sans choix ; aucune vidéo ne pouvait
// être raccourcie ni rendue muette. Désormais :
//   · le bouton ✂️ (vidéo seulement) ouvre une piste : vignettes, poignées
//     début/fin, cadre glissable, aperçu qui boucle sur le passage, son on/off ;
//   · une vidéo de galerie trop longue ouvre CETTE piste avant tout encodage,
//     pour choisir LA minute qu'on garde.
// Le passage est ENCODÉ pour de vrai (`passioVideoPourEnvoi(source, montage)`,
// la seule autorité de préparation) : la vidéo publiée est le passage choisi,
// lisible par tous les clients, anciens compris — pas une consigne d'affichage.
// La SOURCE (fichier choisi ou enregistrement caméra) est gardée dans
// `meState.source` : on peut rouvrir ✂️, rallonger le passage ou rendre le son,
// sans ré-encoder une vidéo déjà encodée.
// ════════════════════════════════════════════════════════════════════════
var ME_MONTAGE_MIN = 1;          // secondes : passage le plus court
var ME_MONTAGE_VIGNETTES = 8;
var meMontage = null;            // { source, importation, duree, debut, fin, sansSon, video, url }
function _meFmtDuree(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
}
// Durée FIABLE d'un <video> : une vidéo filmée par MediaRecorder annonce souvent
// `Infinity` tant qu'on ne l'a pas parcourue. `connue` (durée d'enregistrement)
// sert alors ; sinon on force le calcul en visant très loin. Rend 0 si illisible.
function _meDureeVideo(v, connue) {
  return new Promise(function (res) {
    var fini = false;
    function ok(d) { if (fini) return; fini = true; res(Number(d) > 0 && isFinite(d) ? d : 0); }
    function lire() { var d = v.duration; if (isFinite(d) && d > 0) { ok(d); return true; } return false; }
    function surMeta() {
      if (lire()) return;
      if (Number(connue) > 0) { ok(connue); return; }
      var t = function () {
        if (!(isFinite(v.duration) && v.duration > 0)) return;
        v.removeEventListener("durationchange", t);
        var d = v.duration; try { v.currentTime = 0; } catch (e) {} ok(d);
      };
      v.addEventListener("durationchange", t);
      try { v.currentTime = 1e7; } catch (e) {}
    }
    if (v.readyState >= 1) surMeta(); else v.addEventListener("loadedmetadata", surMeta, { once: true });
    v.addEventListener("error", function () { ok(connue || 0); }, { once: true });
    setTimeout(function () { ok(connue || 0); }, 8000);
  });
}
function _meDureeFichier(blob) {
  return new Promise(function (res) {
    var url; try { url = URL.createObjectURL(blob); } catch (e) { res(0); return; }
    var v = document.createElement("video");
    v.muted = true; v.preload = "metadata"; v.playsInline = true;
    _meDureeVideo(v, 0).then(function (d) {
      try { v.removeAttribute("src"); v.load(); } catch (e) {}
      try { URL.revokeObjectURL(url); } catch (e) {}
      res(d);
    });
    v.src = url;
  });
}
function meOuvrirMontage(opts) {
  opts = opts || {};
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  if (!opts.importation && meState.mediaType !== "video") { toast("Le montage concerne une vidéo"); return; }
  var src = opts.source || meState.source;
  if (!src) {
    // Vidéo posée par un chemin qui n'a pas gardé sa source : on part du média.
    var b = meState.media ? _meDataUrlToBlob(meState.media) : null;
    if (!b) { toast("Aucune vidéo à couper"); return; }
    src = meState.source = { blob: b, duree: 0, origine: "media" };
  }
  _meMontageDemonter();   // jamais deux pistes (ni deux URL blob) à la fois
  if (ed.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  meFermerDessin();
  ["meEmojiBar", "meGifPanel", "meStickerPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  var prec = (!opts.importation && meState.montage) || {};
  meMontage = { source: src, importation: !!opts.importation, duree: 0, debut: prec.debut || 0, fin: prec.fin || 0, sansSon: !!prec.sansSon };
  var m = meMontage;
  _meRemoveVideoControls();
  try { var vPrec = document.querySelector("#meMedia video"); if (vPrec) vPrec.pause(); } catch (e) {}
  var box = document.getElementById("meMedia");
  box.innerHTML = "";
  m.url = URL.createObjectURL(src.blob);
  var v = document.createElement("video");
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = "auto";
  v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
  v.src = m.url;
  box.appendChild(v);
  m.video = v;
  if (opts.importation) {
    document.getElementById("mePlaceholder").classList.add("hidden");
    meEnterEditPhase();
  }
  ed.classList.add("me-montage");
  var panneau = document.getElementById("meMontage");
  if (panneau) panneau.setAttribute("aria-hidden", "false");
  _meMontageBrancher();
  _meMontagePeindre();
  v.addEventListener("timeupdate", function () {
    if (m !== meMontage || m.glisse) return;
    if (m.fin && (v.currentTime >= m.fin - 0.05 || v.currentTime < m.debut - 0.3)) { try { v.currentTime = m.debut; } catch (e) {} }
    _meMontageTete();
  });
  // Passage qui finit avec la vidéo : `ended` met en pause, on reboucle.
  v.addEventListener("ended", function () {
    if (m !== meMontage || m.glisse) return;
    try { v.currentTime = m.debut; } catch (e) {}
    _meTryPlayPreview(v);
  });
  _meDureeVideo(v, src.duree).then(function (d) {
    if (m !== meMontage) return;
    if (!d) { toast("Durée de la vidéo illisible — impossible de la couper ici"); meFermerMontage(false); return; }
    m.duree = d;
    if (!src.duree) src.duree = d;
    if (!(m.fin > m.debut) || m.fin > d) m.fin = Math.min(d, m.debut + VIDEO_DUREE_MAX);
    if (m.fin - m.debut > VIDEO_DUREE_MAX) m.fin = m.debut + VIDEO_DUREE_MAX;
    _meMontagePeindre();
    try { v.currentTime = m.debut; } catch (e) {}
    _meTryPlayPreview(v);
    _meMontageVignettes(m);
  });
  try { if (typeof track === "function") track("me_montage_ouvert", { mode: meState.mode, importation: !!opts.importation }); } catch (e) {}
}
function _meMontagePeindre() {
  var m = meMontage; if (!m) return;
  var d = m.duree || 0;
  var pc = function (t) { return d ? Math.max(0, Math.min(100, t / d * 100)) : 0; };
  var g = pc(m.debut), r = d ? pc(m.fin) : 100;
  var set = function (id, prop, val) { var el = document.getElementById(id); if (el) el.style[prop] = val; };
  set("meMtDebut", "left", g + "%");
  set("meMtFin", "left", r + "%");
  set("meMtCadre", "left", g + "%");
  set("meMtCadre", "width", Math.max(0, r - g) + "%");
  set("meMtOmbreG", "width", g + "%");
  set("meMtOmbreD", "width", Math.max(0, 100 - r) + "%");
  var info = document.getElementById("meMtInfos");
  if (info) info.textContent = d
    ? _meFmtDuree(m.debut) + " → " + _meFmtDuree(m.fin) + " · " + Math.max(1, Math.round(m.fin - m.debut)) + " s gardées sur " + _meFmtDuree(d)
    : "Lecture de la vidéo…";
  var son = document.getElementById("meMtSon");
  if (son) { son.textContent = m.sansSon ? "🔇" : "🔊"; son.setAttribute("aria-pressed", m.sansSon ? "true" : "false"); son.setAttribute("aria-label", m.sansSon ? "Son coupé — toucher pour le garder" : "Son gardé — toucher pour le couper"); }
  [["meMtDebut", m.debut], ["meMtFin", m.fin]].forEach(function (x) {
    var el = document.getElementById(x[0]); if (!el) return;
    el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", String(Math.round(d)));
    el.setAttribute("aria-valuenow", String(Math.round(x[1]))); el.setAttribute("aria-valuetext", _meFmtDuree(x[1]));
  });
  var ok = document.getElementById("meMtOk"); if (ok) ok.disabled = !d;
}
function _meMontageTete() {
  var m = meMontage, t = document.getElementById("meMtTete");
  if (!m || !t || !m.duree || !m.video) return;
  t.style.left = Math.max(0, Math.min(100, m.video.currentTime / m.duree * 100)) + "%";
}
// Bornes : passage d'au moins ME_MONTAGE_MIN, d'au plus VIDEO_DUREE_MAX. Tirer
// une poignée au-delà de la minute ENTRAÎNE l'autre (comme Instagram).
function _meMontagePoser(quoi, t) {
  var m = meMontage; if (!m || !m.duree) return;
  var d = m.duree, lg = m.fin - m.debut;
  if (quoi === "debut") {
    m.debut = Math.max(0, Math.min(t, m.fin - ME_MONTAGE_MIN));
    if (m.fin - m.debut > VIDEO_DUREE_MAX) m.fin = m.debut + VIDEO_DUREE_MAX;
  } else if (quoi === "fin") {
    m.fin = Math.min(d, Math.max(t, m.debut + ME_MONTAGE_MIN));
    if (m.fin - m.debut > VIDEO_DUREE_MAX) m.debut = m.fin - VIDEO_DUREE_MAX;
  } else {
    m.debut = Math.max(0, Math.min(t, d - lg)); m.fin = m.debut + lg;
  }
  _meMontagePeindre();
}
function _meMontageBrancher() {
  var piste = document.getElementById("meMtPiste");
  if (!piste || piste._branche) return;
  piste._branche = true;
  function temps(e) {
    var r = piste.getBoundingClientRect();
    return meMontage && meMontage.duree ? Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))) * meMontage.duree : 0;
  }
  function brancher(el, quoi) {
    if (!el) return;
    var depart = 0, debut0 = 0;
    el.addEventListener("pointerdown", function (e) {
      var m = meMontage; if (!m || !m.duree) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      m.glisse = quoi; depart = temps(e); debut0 = m.debut;
      try { m.video.pause(); } catch (_) {}
    });
    el.addEventListener("pointermove", function (e) {
      var m = meMontage; if (!m || m.glisse !== quoi) return;
      var t = temps(e);
      _meMontagePoser(quoi, quoi === "cadre" ? debut0 + (t - depart) : t);
      try { m.video.currentTime = (quoi === "fin") ? m.fin : m.debut; } catch (_) {}
      _meMontageTete();
    });
    function fin(e) {
      var m = meMontage; if (!m || m.glisse !== quoi) return;
      m.glisse = null;
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      try { m.video.currentTime = m.debut; } catch (_) {}
      _meTryPlayPreview(m.video);
    }
    el.addEventListener("pointerup", fin);
    el.addEventListener("pointercancel", fin);
    // Clavier : ← → déplacent d'une demi-seconde.
    el.addEventListener("keydown", function (e) {
      var m = meMontage; if (!m || !m.duree) return;
      var pas = e.key === "ArrowLeft" ? -0.5 : (e.key === "ArrowRight" ? 0.5 : 0);
      if (!pas) return;
      e.preventDefault();
      _meMontagePoser(quoi, (quoi === "fin" ? m.fin : m.debut) + pas);
      try { m.video.currentTime = m.debut; } catch (_) {}
    });
  }
  brancher(document.getElementById("meMtDebut"), "debut");
  brancher(document.getElementById("meMtFin"), "fin");
  brancher(document.getElementById("meMtCadre"), "cadre");
}
// Vignettes de la piste : au mieux. Une vidéo que l'appareil ne sait pas
// parcourir laisse une piste unie, le montage reste possible.
function _meMontageVignettes(m) {
  var piste = document.getElementById("meMtVignettes"); if (!piste) return;
  piste.innerHTML = "";
  var v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = m.url;
  var c = document.createElement("canvas"), i = 0;
  function finir() { try { v.removeAttribute("src"); v.load(); } catch (e) {} }
  function suivante() {
    if (m !== meMontage || i >= ME_MONTAGE_VIGNETTES) { finir(); return; }
    var fait = false;
    var dessiner = function () {
      if (fait) return; fait = true;
      v.removeEventListener("seeked", dessiner);
      if (m !== meMontage) { finir(); return; }
      try {
        var w = 72, h = Math.round(72 * (v.videoHeight || 16) / (v.videoWidth || 9));
        c.width = w; c.height = Math.max(8, Math.min(200, h));
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        var img = document.createElement("img");
        img.alt = ""; img.src = c.toDataURL("image/jpeg", 0.6);
        piste.appendChild(img);
      } catch (e) {}
      i++; suivante();
    };
    v.addEventListener("seeked", dessiner);
    setTimeout(dessiner, 2500);
    try { v.currentTime = Math.min(m.duree - 0.05, (i + 0.5) * m.duree / ME_MONTAGE_VIGNETTES); } catch (e) { dessiner(); }
  }
  v.addEventListener("loadeddata", suivante, { once: true });
  v.addEventListener("error", finir, { once: true });
}
function meMontageBasculerSon() {
  if (!meMontage) return;
  meMontage.sansSon = !meMontage.sansSon;
  _meMontagePeindre();
}
// Ferme la piste sans rien encoder. Annuler une IMPORTATION (vidéo longue pas
// encore préparée) ramène à la capture ; sinon l'aperçu du média courant revient.
function _meMontageDemonter() {
  var m = meMontage; meMontage = null;
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-montage");
  var panneau = document.getElementById("meMontage"); if (panneau) panneau.setAttribute("aria-hidden", "true");
  var vg = document.getElementById("meMtVignettes"); if (vg) vg.innerHTML = "";
  if (m) {
    try { m.video.pause(); m.video.removeAttribute("src"); m.video.load(); } catch (e) {}
    try { URL.revokeObjectURL(m.url); } catch (e) {}
  }
  return m;
}
function meFermerMontage(valider) {
  if (valider) { meAppliquerMontage(); return; }
  var m = _meMontageDemonter();
  if (!m) return;
  _meMontageRetablir();
}
// Rend l'éditeur tel qu'il était avant la piste : le média en place (photo ou
// vidéo, calques intacts) — même quand on annulait l'IMPORT d'une vidéo longue
// par-dessus un travail en cours. Sans média, retour à la capture.
function _meMontageRetablir() {
  if (!meState.media) { meBackToCapture(); return; }
  meSetMedia(meState.media, meState.mediaType || "video");
}
async function meAppliquerMontage() {
  var m = meMontage;
  if (!m || !m.duree) return;
  var src = m.source, prec = meState.montage || {};
  var plein = m.debut < 0.05 && m.fin >= m.duree - 0.05 && !m.sansSon;
  var proche = function (a, b) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.05; };
  var inchange = !m.importation && (plein ? !meState.montage
    : (!!meState.montage && proche(prec.debut, m.debut) && proche(prec.fin, m.fin) && !!prec.sansSon === m.sansSon));
  if (inchange) { meFermerMontage(false); return; }
  var reglage = plein ? null : { debut: m.debut, fin: m.fin, sansSon: m.sansSon };
  _meMontageDemonter();
  try {
    var dataUrl;
    if (plein && src.origine === "camera") dataUrl = await _meReadFile(src.blob);     // l'enregistrement tel quel, comme avant
    else if (plein) dataUrl = await passioVideoPourEnvoi(src.blob, { dureeConnue: src.duree });
    else dataUrl = await passioVideoPourEnvoi(src.blob, { debut: reglage.debut, fin: reglage.fin, sansSon: reglage.sansSon, dureeConnue: src.duree });
    meSetMedia(dataUrl, "video");
    meState.source = src;
    meState.montage = reglage;
    try { if (typeof track === "function") track("me_montage_applique", { mode: meState.mode, coupe: !!reglage && !(reglage.debut < 0.05 && reglage.fin >= m.duree - 0.05), sans_son: !!(reglage && reglage.sansSon), secondes: Math.round(m.fin - m.debut) }); } catch (e) {}
    if (reglage) toast(reglage.sansSon ? "Vidéo coupée, sans son" : "Vidéo coupée — " + Math.max(1, Math.round(m.fin - m.debut)) + " s", "success");
  } catch (e) {
    _meHideProgress();
    toast((e && e.motifUtilisateur) || "Montage impossible — ta vidéo n'a pas été modifiée");
    _meMontageRetablir();
  }
}

// Texte : éditeur EN PLACE façon Instagram (2026-11-26) — il remplace la
// feuille `demanderTexte` (LOT-6), qui cachait la story pendant qu'on écrivait.
function meAddText() { meOuvrirEditeurTexte(null); }

// Couleurs proposées (texte, ou fond du texte en style « fond »).
var ME_TEXTE_COULEURS = ["#ffffff", "#000000", "#7c3aed", "#ec4899", "#f97316", "#facc15", "#22c55e", "#0ea5e9", "#ef4444"];
var ME_TEXTE_ALIGNS = ["center", "left", "right"];
var ME_ALIGN_SVG = {
  center: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M6 10h8M3 15h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  left: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h8M3 15h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  right: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M9 10h8M3 15h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
};
// État de l'éditeur ; `couleur` survit d'un texte à l'autre (comme Instagram).
var meTe = { ov: null, couleur: "#ffffff", style: "", align: "center", police: "classique", taille: 30 };

// Styles d'un texte, partagés par l'éditeur ET le lecteur de story. Les valeurs
// viennent d'un autre compte côté lecteur : alignement en liste fermée,
// couleurs par `_cssColor`, contraste calculé ici (jamais lu dans la charge).
// Polices (2026-11-26) : liste FERMÉE — un identifiant reçu d'un autre compte
// ne choisit qu'une entrée, il n'est jamais recopié dans le style. Polices du
// système uniquement (rien à télécharger, la CSP reste fermée).
var ME_POLICES = [
  { id: "classique", nom: "Classique", famille: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", graisse: 800 },
  { id: "machine", nom: "Machine", famille: "'Courier New', Courier, ui-monospace, monospace", graisse: 700 },
  { id: "elegante", nom: "Élégante", famille: "Georgia, 'Times New Roman', serif", graisse: 700 },
  { id: "neon", nom: "Néon", famille: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", graisse: 800, neon: true },
  { id: "manuscrite", nom: "Manuscrite", famille: "'Segoe Script', 'Snell Roundhand', 'Brush Script MT', cursive", graisse: 400 }
];
function _storyPolice(id) {
  for (var i = 0; i < ME_POLICES.length; i++) if (ME_POLICES[i].id === id) return ME_POLICES[i];
  return ME_POLICES[0];
}
function _storyTexteStyles(o) {
  var couleur = _cssColor((o && o.color) || "#ffffff");
  var align = (o && (o.align === "left" || o.align === "right")) ? o.align : "center";
  var fond = !!(o && o.style === "fond");
  var clair = /^#(fff|ffffff|facc15)$/i.test(couleur);
  var pol = _storyPolice(o && o.font);
  var ombre = (pol.neon && !fond) ? ("0 0 4px #fff, 0 0 10px " + couleur + ", 0 0 22px " + couleur) : "";
  return {
    align: align, texte: fond ? (clair ? "#111111" : "#ffffff") : (pol.neon ? "#ffffff" : couleur), fond: fond ? couleur : "",
    famille: pol.famille, graisse: pol.graisse, ombre: ombre
  };
}
function _mePeindreTexte(el, ov) {
  if (!el) return;
  var content = el.firstChild; if (!content) return;
  var st = _storyTexteStyles(ov);
  content.textContent = ov.text;
  content.className = st.fond ? "story-txt-fond" : "";
  content.style.background = st.fond || "";
  el.style.color = st.texte;
  el.style.textAlign = st.align;
  el.style.fontFamily = st.famille;
  el.style.fontWeight = String(st.graisse);
  el.style.textShadow = st.ombre || (st.fond ? "none" : "");
  if (ov.size) el.style.fontSize = ov.size + "px";
}
function _meTeReinitialiser() {
  var ed = document.getElementById("meTexteEditeur");
  if (ed) { ed.classList.remove("open"); ed.setAttribute("aria-hidden", "true"); }
  if (meTe.ov) { var el = document.getElementById(meTe.ov.id); if (el) el.classList.remove("me-en-edition"); }
  meTe.ov = null;
}
function meOuvrirEditeurTexte(ov) {
  var box = document.getElementById("meTexteEditeur");
  var champ = document.getElementById("meTeChamp");
  var ed = document.getElementById("mediaEditor");
  if (!box || !champ || !ed) return;
  if (ed.classList.contains("me-texte-ouvert")) return;
  var b = document.getElementById("meEmojiBar"); if (b) b.remove();
  var g = document.getElementById("meGifPanel"); if (g) g.remove();
  meTe.ov = ov || null;
  if (ov) { meTe.couleur = ov.color || "#ffffff"; meTe.style = ov.style === "fond" ? "fond" : ""; meTe.align = ov.align || "center"; meTe.police = _storyPolice(ov.font).id; meTe.taille = Math.max(16, Math.min(64, Number(ov.size) || 30)); }
  else { meTe.style = ""; meTe.align = "center"; meTe.taille = 30; }
  var curseur = document.getElementById("meTeTaille"); if (curseur) curseur.value = String(meTe.taille);
  champ.value = ov ? (ov.text || "") : "";
  if (ov) { var el = document.getElementById(ov.id); if (el) el.classList.add("me-en-edition"); }
  var row = document.getElementById("meTeCouleurs");
  if (row && !row.childElementCount) {
    ME_TEXTE_COULEURS.forEach(function (c) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "me-te-couleur"; bt.style.background = c;
      bt.setAttribute("data-couleur", c); bt.setAttribute("aria-label", "Couleur " + c);
      // pointerdown + preventDefault : le champ garde le focus, le clavier reste ouvert.
      bt.addEventListener("pointerdown", function (e) { e.preventDefault(); });
      bt.addEventListener("click", function () { meTe.couleur = c; _meTeAppliquer(); try { champ.focus(); } catch (e) {} });
      row.appendChild(bt);
    });
  }
  var rangeePol = document.getElementById("meTePolices");
  if (rangeePol && !rangeePol.childElementCount) {
    ME_POLICES.forEach(function (pol) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "me-te-police"; bt.textContent = pol.nom;
      bt.style.fontFamily = pol.famille; bt.style.fontWeight = String(pol.graisse);
      bt.setAttribute("data-police", pol.id); bt.setAttribute("aria-label", "Police " + pol.nom);
      bt.addEventListener("pointerdown", function (e) { e.preventDefault(); });
      bt.addEventListener("click", function () { meTe.police = pol.id; _meTeAppliquer(); try { champ.focus(); } catch (e) {} });
      rangeePol.appendChild(bt);
    });
  }
  box.classList.toggle("avec-fond", ed.classList.contains("me-fond"));
  _meMajBoutonsFond();
  box.classList.add("open"); box.setAttribute("aria-hidden", "false");
  ed.classList.add("me-texte-ouvert");
  _meTeAppliquer();
  try { champ.focus(); var n = champ.value.length; champ.setSelectionRange(n, n); } catch (e) {}
}
function _meTeAppliquer() {
  var champ = document.getElementById("meTeChamp"); if (!champ) return;
  var st = _storyTexteStyles({ color: meTe.couleur, style: meTe.style, align: meTe.align, font: meTe.police });
  champ.style.color = st.texte;
  champ.style.caretColor = st.texte;
  champ.style.background = st.fond || "transparent";
  champ.style.textAlign = st.align;
  champ.style.textShadow = st.ombre || (st.fond ? "none" : "");
  champ.style.fontFamily = st.famille;
  champ.style.fontWeight = String(st.graisse);
  // `important` : le filet anti-zoom iOS pose 16 px !important sur tout textarea
  // tactile ; la réglette va de 16 à 64, jamais sous le seuil.
  champ.style.setProperty("font-size", meTe.taille + "px", "important");
  document.querySelectorAll("#meTePolices .me-te-police").forEach(function (bt) { bt.classList.toggle("actif", bt.getAttribute("data-police") === meTe.police); });
  var sb = document.getElementById("meTeStyle");
  if (sb) { sb.classList.toggle("actif", meTe.style === "fond"); sb.setAttribute("aria-pressed", meTe.style === "fond" ? "true" : "false"); }
  var ab = document.getElementById("meTeAlign"); if (ab) ab.innerHTML = ME_ALIGN_SVG[st.align];
  document.querySelectorAll("#meTeCouleurs .me-te-couleur").forEach(function (bt) { bt.classList.toggle("actif", bt.getAttribute("data-couleur") === meTe.couleur); });
  _meTeAjuster();
}
function _meTeAjuster() {
  var champ = document.getElementById("meTeChamp"); if (!champ) return;
  champ.style.height = "auto";
  champ.style.height = Math.min(champ.scrollHeight + 2, Math.round(window.innerHeight * 0.5)) + "px";
}
function meTeBasculerStyle() {
  meTe.style = meTe.style === "fond" ? "" : "fond";
  _meTeAppliquer();
  var champ = document.getElementById("meTeChamp"); if (champ) { try { champ.focus(); } catch (e) {} }
}
function meTeBasculerAlign() {
  meTe.align = ME_TEXTE_ALIGNS[(ME_TEXTE_ALIGNS.indexOf(meTe.align) + 1) % ME_TEXTE_ALIGNS.length];
  _meTeAppliquer();
  var champ = document.getElementById("meTeChamp"); if (champ) { try { champ.focus(); } catch (e) {} }
}
// valider = true : le texte est posé / mis à jour (vidé = retiré). false : abandon.
function meFermerEditeurTexte(valider) {
  var box = document.getElementById("meTexteEditeur");
  var champ = document.getElementById("meTeChamp");
  var ed = document.getElementById("mediaEditor");
  if (!box || !champ || !ed || !ed.classList.contains("me-texte-ouvert")) return;
  var t = String(champ.value || "").replace(/\r/g, "").replace(/^\s+|\s+$/g, "").slice(0, 200);
  var ov = meTe.ov;
  box.classList.remove("open"); box.setAttribute("aria-hidden", "true");
  ed.classList.remove("me-texte-ouvert");
  try { champ.blur(); } catch (e) {}
  meTe.ov = null;
  if (ov) {
    var el = document.getElementById(ov.id);
    if (el) el.classList.remove("me-en-edition");
    if (valider) {
      if (!t) meRemoveOverlay(ov.id);
      else { ov.text = t; ov.color = meTe.couleur; ov.style = meTe.style || undefined; ov.align = meTe.align; ov.font = meTe.police; ov.size = meTe.taille; _mePeindreTexte(el, ov); }
    }
  } else if (valider && t) {
    meAddOverlay({ type: "text", text: t, color: meTe.couleur, style: meTe.style || undefined, align: meTe.align, font: meTe.police, x: 50, y: 42, size: meTe.taille });
  }
  champ.value = "";
  _meMajVide();
}
(function _meTeBrancher() {
  function brancher() {
    var champ = document.getElementById("meTeChamp");
    var zone = document.getElementById("meTeZone");
    if (!champ || champ._meBranche) return;
    champ._meBranche = true;
    champ.addEventListener("input", _meTeAjuster);
    var curseur = document.getElementById("meTeTaille");
    if (curseur) {
      curseur.addEventListener("input", function () { meTe.taille = Math.max(16, Math.min(64, Number(curseur.value) || 30)); _meTeAppliquer(); });
      // Rendre le focus au champ après la réglette : le clavier reste ouvert.
      curseur.addEventListener("change", function () { try { champ.focus(); } catch (e) {} });
    }
    champ.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); meFermerEditeurTexte(true); } });
    // Toucher hors du champ = « OK » (comme Instagram).
    if (zone) zone.addEventListener("click", function (e) { if (e.target === zone) meFermerEditeurTexte(true); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", brancher); else brancher();
})();
// ── MUSIQUE (2026-11-26) ─────────────────────────────────────────────────────
// Gratuite et LÉGALE : morceaux sous licence libre trouvés par Openverse (moteur
// de la fondation WordPress, API gratuite sans clé). Seules les licences qui
// autorisent l'usage commercial ET l'adaptation (poser une musique sur une image
// est une adaptation) : CC BY, CC0, domaine public — jamais « ND » ni « SA ».
// Le crédit (titre, artiste, licence) s'ouvre d'un toucher sur le sticker.
// ⚠️ L'adresse du son vient d'un AUTRE compte côté lecteur : https et hébergeurs
// d'Openverse seulement (`musiqueSourceSure`), sinon une story piégée ferait
// charger un son depuis n'importe quel serveur (adresse IP du spectateur).
var OPENVERSE_AUDIO = "https://api.openverse.org/v1/audio/";
// BY-SA écartée (relecture du 2026-11-26) : synchronisée avec une image animée, la
// musique fait de la story une adaptation qui devrait alors être publiée en BY-SA.
var MUSIQUE_LICENCES = ["by", "cc0", "pdm"];
var MUSIQUE_HOTES = /^(?:[a-z0-9-]+\.)*(?:jamendo\.com|freesound\.org|wikimedia\.org|ccmixter\.org)$/i;
var MUSIQUE_SUGGESTIONS = ["chill", "acoustic", "piano", "lofi", "electronic", "jazz", "rock", "ambient"];
function musiqueSourceSure(url) {
  try {
    var u = new URL(String(url || ""));
    if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
    return MUSIQUE_HOTES.test(u.hostname) ? u.href : "";
  } catch (e) { return ""; }
}
function _musiqueLicenceUrlSure(url) {
  try { var u = new URL(String(url || "")); return (u.protocol === "https:" && /(^|\.)creativecommons\.org$/i.test(u.hostname)) ? u.href : ""; } catch (e) { return ""; }
}
function _musiqueLibelleLicence(l, v) {
  l = String(l || "").toLowerCase();
  if (l === "cc0") return "CC0";
  if (l === "pdm") return "Domaine public";
  if (MUSIQUE_LICENCES.indexOf(l) < 0) return "";
  return "CC " + l.toUpperCase() + (v ? " " + String(v).replace(/[^0-9.]/g, "").slice(0, 4) : "");
}
// Un résultat Openverse → morceau utilisable, ou null (lecture DÉFENSIVE).
function _musiqueDepuisOpenverse(r) {
  if (!r || typeof r !== "object") return null;
  var src = musiqueSourceSure(r.url);
  var licence = String(r.license || "").toLowerCase();
  if (!src || MUSIQUE_LICENCES.indexOf(licence) < 0) return null;
  // MP3 seulement : l'iPhone ne lit pas l'Ogg (fréquent chez Wikimedia et Freesound).
  var ft = String(r.filetype || "").toLowerCase();
  if (ft ? ft !== "mp3" : !/\.mp3(?:$|\?)/i.test(src)) return null;
  return {
    id: String(r.id || "").slice(0, 64), src: src,
    titre: String(r.title || "Sans titre").slice(0, 80), artiste: String(r.creator || "Artiste inconnu").slice(0, 60),
    licence: licence, version: String(r.license_version || "").slice(0, 8),
    licenceUrl: _musiqueLicenceUrlSure(r.license_url), page: musiqueSourceSure(r.foreign_landing_url),
    duree: Math.max(0, Math.round(Number(r.duration) || 0))
  };
}
// Une recherche à la fois (la précédente est ANNULÉE) ; cache mémoire par requête :
// l'API gratuite plafonne les appels anonymes.
var _musiqueCache = {}, _musiqueCtrl = null;
async function rechercherMusique(q) {
  q = String(q || "").trim().toLowerCase().slice(0, 60);
  if (_musiqueCache[q]) return _musiqueCache[q];
  var url = OPENVERSE_AUDIO + "?q=" + encodeURIComponent(q) + "&license=" + MUSIQUE_LICENCES.join(",") + "&category=music&extension=mp3&mature=false&page_size=20";
  try { if (_musiqueCtrl) _musiqueCtrl.abort(); } catch (e) {}
  var ctrl = _musiqueCtrl = (typeof AbortController === "function") ? new AbortController() : null;
  var t = ctrl ? setTimeout(function () { ctrl.abort(); }, 10000) : null;
  try {
    var r = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!r.ok) return { erreur: r.status === 429 ? "trop" : "reseau" };
    var d = await r.json();
    var res = { liste: (Array.isArray(d && d.results) ? d.results : []).map(_musiqueDepuisOpenverse).filter(Boolean) };
    _musiqueCache[q] = res;
    return res;
  } catch (e) { return { erreur: (e && e.name === "AbortError" && ctrl !== _musiqueCtrl) ? "annulee" : "reseau" }; }
  finally { if (t) clearTimeout(t); }
}
// UN SEUL élément audio par usage (éditeur, lecteur) : sur iPhone, un élément
// « débloqué » par un toucher le reste pour la suite des stories.
var _meMusiqueAudio = null, _storyMusiqueAudio = null;
function _meMusiqueArreter() { try { if (_meMusiqueAudio) { _meMusiqueAudio.pause(); _meMusiqueAudio.removeAttribute("src"); _meMusiqueAudio.load(); } } catch (e) {} }
function _meMusiqueJouer(src) {
  if (!src) return;
  if (!_meMusiqueAudio) { _meMusiqueAudio = new Audio(); _meMusiqueAudio.loop = true; _meMusiqueAudio.preload = "none"; _meMusiqueAudio.referrerPolicy = "no-referrer"; }
  if (_meMusiqueAudio.src !== src) _meMusiqueAudio.src = src;
  try { var pr = _meMusiqueAudio.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
}
function _meStickerMusique(panneau) {
  _meMusiqueArreter();
  var l = _meStickerListe(panneau, "🎵 Ajouter une musique");
  var champ = document.createElement("input");
  champ.type = "search"; champ.className = "me-sticker-recherche"; champ.placeholder = "Chercher une musique (chill, piano…)";
  champ.setAttribute("aria-label", "Chercher une musique");
  panneau.insertBefore(champ, l);
  var puces = document.createElement("div"); puces.className = "me-musique-puces";
  MUSIQUE_SUGGESTIONS.forEach(function (m) {
    var b = document.createElement("button"); b.type = "button"; b.className = "me-filtre"; b.textContent = m;
    b.addEventListener("click", function () { champ.value = m; chercher(); });
    puces.appendChild(b);
  });
  panneau.insertBefore(puces, l);
  var credit = document.createElement("div"); credit.className = "me-musique-source";
  credit.textContent = "Musiques libres de droits via Openverse — le crédit s'affiche sur ta story.";
  panneau.appendChild(credit);
  var jeton = 0;
  var chercher = async function () {
    clearTimeout(minuterie);
    var q = champ.value.trim() || "chill";
    var mien = ++jeton;
    l.innerHTML = ""; var att = document.createElement("div"); att.className = "me-sticker-vide"; att.textContent = "Recherche…"; l.appendChild(att);
    var r = await rechercherMusique(q);
    if (mien !== jeton || !document.body.contains(l) || r.erreur === "annulee") return;
    l.innerHTML = "";
    if (r.erreur || !r.liste.length) {
      var v = document.createElement("div"); v.className = "me-sticker-vide";
      v.textContent = r.erreur === "trop" ? "Trop de recherches — réessaie dans une minute." : r.erreur ? "Musique indisponible — vérifie ta connexion." : "Aucune musique pour « " + q + " ».";
      l.appendChild(v); return;
    }
    r.liste.forEach(function (m) {
      var ligne = document.createElement("div"); ligne.className = "me-musique-ligne";
      var ecoute = document.createElement("button"); ecoute.type = "button"; ecoute.className = "me-musique-ecoute"; ecoute.textContent = "▶"; ecoute.setAttribute("aria-label", "Écouter " + m.titre);
      ecoute.addEventListener("click", function () {
        var enCours = _meMusiqueAudio && !_meMusiqueAudio.paused && _meMusiqueAudio.src === m.src;
        l.querySelectorAll(".me-musique-ecoute").forEach(function (x) { x.textContent = "▶"; });
        if (enCours) { _meMusiqueArreter(); return; }
        _meMusiqueJouer(m.src); ecoute.textContent = "⏸";
      });
      var info = document.createElement("button"); info.type = "button"; info.className = "me-sticker-ligne me-musique-choix";
      var t = document.createElement("b"); t.textContent = m.titre;
      var a = document.createElement("span"); a.textContent = m.artiste + " · " + _musiqueLibelleLicence(m.licence, m.version);
      info.appendChild(t); info.appendChild(a); info.setAttribute("data-musique", m.id);
      info.addEventListener("click", function () {
        panneau.remove();
        // UNE musique par story : la nouvelle remplace l'ancienne.
        meState.overlays.filter(function (o) { return o.type === "musique"; }).forEach(function (o) { meRemoveOverlay(o.id); });
        meAddOverlay({ type: "musique", src: m.src, titre: m.titre, artiste: m.artiste, licence: m.licence, version: m.version, licenceUrl: m.licenceUrl, page: m.page, x: 50, y: 18 });
        _meMusiqueJouer(m.src);
      });
      ligne.appendChild(ecoute); ligne.appendChild(info);
      l.appendChild(ligne);
    });
  };
  var minuterie = null;
  champ.addEventListener("input", function () { clearTimeout(minuterie); minuterie = setTimeout(chercher, 450); });
  chercher();
}
// Lecteur de story : joue la musique de la story affichée, s'arrête avec elle.
// Jeton de la story qui JOUE : un rejet de lecture arrivé après qu'on est passé à
// la story suivante n'a plus rien à dire (il posait un 🔇 sur la mauvaise story).
var _storyMusiqueJeton = 0;
// `window._storyMusiqueCoupee` : le spectateur a coupé la musique (le temps de la session).
function _storyMusiqueAudioPret() {
  if (!_storyMusiqueAudio) {
    _storyMusiqueAudio = new Audio(); _storyMusiqueAudio.loop = true; _storyMusiqueAudio.preload = "auto";
    _storyMusiqueAudio.referrerPolicy = "no-referrer";
  }
  return _storyMusiqueAudio;
}
// iPhone : un élément audio n'est « débloqué » que par une lecture lancée PENDANT
// un geste. Appelée à l'ouverture du lecteur (un toucher), avec un silence.
function storyMusiqueDebloquer() {
  try {
    var a = _storyMusiqueAudioPret();
    if (a.dataset.debloque === "1" || a.src) return;
    a.dataset.debloque = "1";
    a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    var pr = a.play(); if (pr && pr.then) pr.then(function () { a.pause(); }, function () {});
  } catch (e) {}
}
function _storyMusiqueArreter() {
  _storyMusiqueJeton++;
  // Vider la source : sinon le navigateur continue de télécharger, et l'écran
  // verrouillé garde un lecteur capable de relancer le morceau app fermée.
  try { if (_storyMusiqueAudio) { _storyMusiqueAudio.pause(); _storyMusiqueAudio.removeAttribute("src"); _storyMusiqueAudio.load(); } } catch (e) {}
  var b = document.getElementById("storyMusiqueSon"); if (b) b.remove();
}
function _storyMusiqueBouton(card, coupe) {
  var b = document.getElementById("storyMusiqueSon");
  if (!b) {
    b = document.createElement("button"); b.type = "button"; b.id = "storyMusiqueSon"; b.className = "story-sound-btn";
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      var a = _storyMusiqueAudio; if (!a || !a.src) return;
      if (a.paused || a.muted) { window._storyMusiqueCoupee = false; a.muted = false; try { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (_) {} }
      else { window._storyMusiqueCoupee = true; a.muted = true; }
      _storyMusiqueBouton(card, a.muted || a.paused);
    });
    card.appendChild(b);
  }
  b.textContent = coupe ? "🔇" : "🔊";
  b.setAttribute("aria-label", coupe ? "Activer la musique" : "Couper la musique");
}
function _storyMusiqueJouer(s) {
  _storyMusiqueArreter();
  var o = (Array.isArray(s && s.overlays) ? s.overlays : []).find(function (x) { return x && x.type === "musique"; });
  var src = o && musiqueSourceSure(o.src);
  if (!src) return;
  var card = document.getElementById("storyCard"); if (!card) return;
  // Story VIDÉO avec musique : la musique remplace le son de la vidéo, et UN seul
  // bouton son (celui de la musique) — jamais deux boutons superposés.
  var vid = card.querySelector("#storyMedia video");
  if (vid) { vid.muted = true; vid.defaultMuted = true; var sb = document.getElementById("storySoundBtn"); if (sb) sb.remove(); }
  var a = _storyMusiqueAudioPret();
  var jeton = _storyMusiqueJeton;
  a.src = src;
  a.muted = !!window._storyMusiqueCoupee;
  _storyMusiqueBouton(card, a.muted);
  var pr = null;
  try { pr = a.play(); } catch (e) {}
  if (pr && pr.catch) pr.catch(function (e) {
    if (jeton !== _storyMusiqueJeton) return;           // on a changé de story entre-temps
    if (!e || e.name !== "NotAllowedError") return;      // interruption ordinaire, pas un refus
    _storyMusiqueBouton(card, true);                     // un toucher sur 🔇 lancera le son
  });
}
// Pause de la story (page masquée, maintien du doigt, saisie, feuille ouverte) =
// pause de la musique ; reprise = reprise. Appelée par la minuterie de la story.
function _storyMusiqueSuivrePause(enPause) {
  var a = _storyMusiqueAudio; if (!a || !a.src || a.src.indexOf("data:") === 0) return;
  if (enPause) { if (!a.paused) { a._pauseStory = true; a.pause(); } }
  else if (a._pauseStory) { a._pauseStory = false; try { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
}
// Quitter l'app (accueil, lien ouvert ailleurs) : le son ne continue pas en fond.
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) {
    var sv = document.getElementById("storyViewer");
    if (sv && sv.classList.contains("active")) _storyMusiqueSuivrePause(false);
    return;
  }
  _storyMusiqueSuivrePause(true);
  _meMusiqueArreter();
});
// Crédit d'un morceau (toucher sur le sticker) : rendu DOM, liens validés.
function ouvrirCreditMusique(bouton) {
  var g = storyGroups[storyGroupIdx], s = g && g.stories && g.stories[storyItemIdx];
  var o = (Array.isArray(s && s.overlays) ? s.overlays : []).find(function (x) { return x && x.type === "musique"; });
  if (!o) return;
  // Pas de pause à gérer ici : la minuterie de la story s'arrête d'elle-même tant
  // qu'une fenêtre est ouverte (#modalBackdrop.active), et la musique avec elle.
  openModal('<div class="modal-handle"></div><div class="modal-title">🎵 Musique</div><div id="mcCorps" class="mc-corps"></div>');
  var c = document.getElementById("mcCorps"); if (!c) return;
  var ligne = function (txt, cls) { var d = document.createElement("div"); d.className = cls || ""; d.textContent = txt; c.appendChild(d); return d; };
  ligne("« " + String(o.titre || "Sans titre").slice(0, 80) + " »", "mc-titre");
  ligne(String(o.artiste || "").slice(0, 60), "mc-artiste");
  var lib = _musiqueLibelleLicence(o.licence, o.version);
  if (lib) {
    var lu = _musiqueLicenceUrlSure(o.licenceUrl);
    if (lu) { var a = document.createElement("a"); a.href = lu; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Licence " + lib; a.className = "mc-lien"; c.appendChild(a); }
    else ligne("Licence " + lib, "mc-lien");
  }
  var page = musiqueSourceSure(o.page);
  if (page) { var p2 = document.createElement("a"); p2.href = page; p2.target = "_blank"; p2.rel = "noopener noreferrer"; p2.textContent = "Écouter sur la page d'origine"; p2.className = "mc-lien"; c.appendChild(p2); }
  ligne("Trouvée via Openverse (fondation WordPress).", "mc-source");
}

// ── FILTRES (2026-11-26) ─────────────────────────────────────────────────────
// Appliqués à l'AFFICHAGE, jamais dans le fichier : la story/bobine porte un
// overlay `{type:"filtre", f:<id>}` et chaque lecteur pose la classe
// `filtre-<id>` (liste FERMÉE, le CSS fait le reste) sur la couche média. Marche
// pour photo ET vidéo, caméra ET galerie, sans réencoder. Un identifiant inconnu
// = pas de filtre.
var ME_FILTRES = [
  { id: "normal", nom: "Normal" }, { id: "chaud", nom: "Chaud" }, { id: "froid", nom: "Froid" },
  { id: "vif", nom: "Vif" }, { id: "doux", nom: "Doux" }, { id: "vintage", nom: "Vintage" }, { id: "nb", nom: "N&B" }
];
function _storyFiltreId(f) {
  for (var i = 0; i < ME_FILTRES.length; i++) if (ME_FILTRES[i].id === f) return f;
  return "normal";
}
// Classe à poser sur la couche média d'un lecteur, d'après les overlays reçus.
function storyFiltreClasse(overlays) {
  var o = (Array.isArray(overlays) ? overlays : []).find(function (x) { return x && x.type === "filtre"; });
  var id = _storyFiltreId(o && o.f);
  return id === "normal" ? "" : "filtre-" + id;
}
function _mePoserFiltreClasse(el, id) {
  if (!el) return;
  ME_FILTRES.forEach(function (f) { el.classList.remove("filtre-" + f.id); });
  if (id && id !== "normal") el.classList.add("filtre-" + id);
}
function meChoisirFiltre(id) {
  meState.filtre = _storyFiltreId(id);
  _mePoserFiltreClasse(document.getElementById("meMedia"), meState.filtre);
  _mePoserFiltreClasse(document.getElementById("meCamVideo"), meState.filtre);
  document.querySelectorAll("#meFiltres .me-filtre").forEach(function (b) {
    var actif = b.getAttribute("data-filtre") === meState.filtre;
    b.classList.toggle("actif", actif); b.setAttribute("aria-pressed", actif ? "true" : "false");
  });
}
function _mePeindreFiltres() {
  var row = document.getElementById("meFiltres"); if (!row) return;
  if (!row.childElementCount) {
    ME_FILTRES.forEach(function (f) {
      var b = document.createElement("button"); b.type = "button"; b.className = "me-filtre";
      b.textContent = f.nom; b.setAttribute("data-filtre", f.id); b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function (e) { e.stopPropagation(); meChoisirFiltre(f.id); });
      row.appendChild(b);
    });
  }
  meChoisirFiltre(meState.filtre || "normal");
}
// En édition, la rangée se montre au bouton ✨ (la capture l'affiche toujours).
function meBasculerFiltres() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  if (!meState.media) { toast("Les filtres s'appliquent à une photo ou une vidéo"); return; }
  _mePeindreFiltres();
  ed.classList.toggle("me-filtres-ouverts");
}

// ── COMPTE À REBOURS (2026-11-26) ────────────────────────────────────────────
// `{type:"compte", titre, fin (ms), eid?}` : lié à une activité, un toucher ouvre
// sa fiche (même chemin que 📍). Le reste est calculé à l'affichage.
function storyCompteTexte(fin) {
  var ms = Number(fin) - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "C'est maintenant !";
  var min = Math.floor(ms / 60000), h = Math.floor(min / 60), j = Math.floor(h / 24);
  if (j >= 1) return "dans " + j + " j " + (h % 24) + " h";
  if (h >= 1) return "dans " + h + " h " + (min % 60) + " min";
  return "dans " + Math.max(1, min) + " min";
}
// Le lecteur de bobines rend toute la liste d'un coup : le reste d'un compte à
// rebours y serait figé. On le recalcule toutes les 30 s, et seulement s'il y en
// a un à l'écran (une requête, aucun rendu cadencé sur l'image).
setInterval(function () {
  var l = document.querySelectorAll(".st-compte[data-fin] span");
  for (var i = 0; i < l.length; i++) {
    var t = storyCompteTexte(Number(l[i].parentNode.getAttribute("data-fin")));
    if (t && l[i].textContent !== t) l[i].textContent = t;
  }
}, 30000);
function _meStickerCompte(panneau) {
  panneau.remove();
  var evs = (typeof allEvents === "function" ? allEvents() : []).filter(function (e) {
    return e && ME_ID_STICKER.test(String(e.id || "")) && Number(e.date) > Date.now();
  }).slice(0, 30);
  var options = '<option value="">— Aucune —</option>' + evs.map(function (e) {
    return '<option value="' + escapeHtml(e.id) + '">' + escapeHtml((e.emoji ? e.emoji + " " : "") + (e.title || "Activité")) + '</option>';
  }).join("");
  openModal('<div class="modal-handle"></div><div class="modal-title">⏳ Compte à rebours</div>'
    + '<label class="field" style="margin-top:8px;"><span>Lier à une activité</span><select class="input" id="meCrEvt">' + options + '</select></label>'
    + '<input class="input" id="meCrTitre" maxlength="60" placeholder="Titre (ex. Concert)" style="margin-top:8px;"/>'
    + '<input class="input" id="meCrDate" type="datetime-local" aria-label="Date et heure" style="margin-top:8px;"/>'
    + '<button type="button" class="btn primary block" id="meCrOk" style="margin-top:12px;">Ajouter le compte à rebours</button>');
  var sel = document.getElementById("meCrEvt"), titre = document.getElementById("meCrTitre"), date = document.getElementById("meCrDate");
  var versLocal = function (ts) { var d = new Date(ts); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  if (date) date.value = versLocal(Date.now() + 24 * 3600 * 1000);
  if (sel) sel.addEventListener("change", function () {
    var ev = evs.find(function (e) { return e.id === sel.value; });
    if (ev) { titre.value = String(ev.title || "Activité").slice(0, 60); date.value = versLocal(Number(ev.date)); }
  });
  var ok = document.getElementById("meCrOk");
  if (ok) ok.addEventListener("click", function () {
    var fin = date && date.value ? new Date(date.value).getTime() : NaN;
    var t = (titre.value || "").trim();
    if (!t) { toast("Donne un titre au compte à rebours"); return; }
    if (!Number.isFinite(fin) || fin <= Date.now()) { toast("Choisis une date à venir"); return; }
    var eid = sel && sel.value && ME_ID_STICKER.test(sel.value) ? sel.value : null;
    closeModal();
    var ov = { type: "compte", titre: t.slice(0, 60), fin: fin, x: 50, y: 60 };
    if (eid) ov.eid = eid;
    meAddOverlay(ov);
  });
}

// ── STICKERS (2026-11-26, lot B) ────────────────────────────────────────────
// 📍 Activité (renvoie à la fiche), @ Mention (le compte est prévenu par un
// message), ❓ Question (les réponses arrivent en message à l'auteur — story
// seulement). Les identifiants voyagent tels quels et sont VALIDÉS au rendu.
var ME_ID_STICKER = /^[A-Za-z0-9_-]{1,80}$/;
function _mePeindreSticker(content, ov) {
  content.className = "me-sticker me-sticker-" + ov.type;
  content.textContent = "";
  if (ov.type === "evenement") {
    var t = document.createElement("b"); t.textContent = "📍 " + (ov.titre || "Activité");
    content.appendChild(t);
    if (ov.quand) { var quandEl = document.createElement("span"); quandEl.textContent = ov.quand; content.appendChild(quandEl); }
  } else if (ov.type === "mention") {
    content.textContent = "@" + (ov.nom || "");
  } else if (ov.type === "musique") {
    var tm = document.createElement("b"); tm.textContent = "🎵 " + (ov.titre || "");
    var am = document.createElement("span"); am.textContent = ov.artiste || "";
    content.appendChild(tm); content.appendChild(am);
  } else if (ov.type === "compte") {
    var tc = document.createElement("b"); tc.textContent = "⏳ " + (ov.titre || "");
    var rc = document.createElement("span"); rc.textContent = storyCompteTexte(ov.fin);
    content.appendChild(tc); content.appendChild(rc);
  } else if (ov.type === "sondage") {
    var titre = document.createElement("b"); titre.textContent = ov.q || "Sondage";
    content.appendChild(titre);
    [ov.a, ov.b].forEach(function (lib) { var o = document.createElement("span"); o.className = "me-sticker-opt"; o.textContent = lib; content.appendChild(o); });
  } else if (ov.type === "question") {
    var qq = document.createElement("b"); qq.textContent = ov.q || "Pose-moi une question";
    var r = document.createElement("span"); r.className = "me-sticker-rep"; r.textContent = "Écris ta réponse…";
    content.appendChild(qq); content.appendChild(r);
  }
}
function _meQuandEvenement(ev) {
  try {
    var ts = Number(ev && ev.date); if (!Number.isFinite(ts) || !ts) return "";
    var d = new Date(ts);
    var f = (typeof fmtEventDate === "function") ? fmtEventDate(ts) : null;
    return d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "") + " " + (f ? f.day + " " + f.month + " · " + f.time : "");
  } catch (e) { return ""; }
}
function meOuvrirStickers() {
  var exist = document.getElementById("meStickerPanel"); if (exist) { exist.remove(); return; }
  ["meEmojiBar", "meGifPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  var panneau = document.createElement("div"); panneau.id = "meStickerPanel"; panneau.className = "me-panneau me-panneau-stickers";
  panneau.setAttribute("role", "dialog"); panneau.setAttribute("aria-label", "Ajouter un sticker");
  var titreTiroir = document.createElement("div"); titreTiroir.className = "me-tiroir-titre"; titreTiroir.textContent = "Stickers";
  panneau.appendChild(titreTiroir);
  // Emoji et GIF ouvrent le tiroir (2026-11-27, comme Instagram) : ils ont quitté la barre d'outils.
  var choix = [
    ["😀", "Emoji", function (pn) { pn.remove(); meAddEmoji(); }],
    ["GIF", "GIF", function (pn) { pn.remove(); meAddGif(); }],
    ["📍", "Activité", _meStickerActivite], ["@", "Mention", _meStickerMention], ["⏳", "Compte à rebours", _meStickerCompte]];
  // ❓ Question : story ET bobine (2026-11-26, « les mêmes fonctionnalités que la
  // story », Benjamin). Dans le lecteur de bobines, la réponse part à l'AUTEUR
  // DE LA BOBINE affichée, lu dans `reelsState.items` (la ligne serveur), jamais
  // dans l'overlay. 📊 Sondage : story (votes rangés par `story_id`) ; en BOBINE
  // il a sa propre table (`bobine_sondage_votes`, migration du 2026-11-27) et n'est
  // proposé qu'une fois celle-ci appliquée (`bobineSondageActif`).
  choix.push(["❓", "Question", _meStickerQuestion]);
  if (meState.mode === "story") { if (storySondageActif()) choix.push(["📊", "Sondage", _meStickerSondage]); choix.push(["🎵", "Musique", _meStickerMusique]); }
  else if (meState.mode === "bobine" && bobineSondageActif()) choix.push(["📊", "Sondage", _meStickerSondage]);
  choix.forEach(function (c) {
    var b = document.createElement("button"); b.type = "button"; b.className = "me-sticker-choix";
    var i = document.createElement("span"); i.className = "me-sticker-choix-ico"; i.textContent = c[0];
    var l = document.createElement("span"); l.textContent = c[1];
    b.appendChild(i); b.appendChild(l);
    b.setAttribute("data-sticker", c[1]);
    b.addEventListener("click", function () { c[2](panneau); });
    panneau.appendChild(b);
  });
  document.body.appendChild(panneau);
}
function _meStickerListe(panneau, titre) {
  panneau.innerHTML = "";
  panneau.classList.add("me-panneau-liste");
  var h = document.createElement("div"); h.className = "me-sticker-titre"; h.textContent = titre;
  panneau.appendChild(h);
  var l = document.createElement("div"); l.className = "me-sticker-liste";
  panneau.appendChild(l);
  return l;
}
function _meStickerActivite(panneau) {
  var maintenant = Date.now() - 3 * 3600 * 1000;
  var evs = (typeof allEvents === "function" ? allEvents() : []).filter(function (e) {
    return e && ME_ID_STICKER.test(String(e.id || "")) && Number(e.date) >= maintenant;
  }).slice(0, 30);
  var l = _meStickerListe(panneau, "📍 Épingler une activité");
  if (!evs.length) { var v = document.createElement("div"); v.className = "me-sticker-vide"; v.textContent = "Aucune activité à venir. Crée-en une dans Rencontrer."; l.appendChild(v); return; }
  evs.forEach(function (ev) {
    var b = document.createElement("button"); b.type = "button"; b.className = "me-sticker-ligne";
    var t = document.createElement("b"); t.textContent = (ev.emoji ? ev.emoji + " " : "") + (ev.title || "Activité");
    var quandEl = document.createElement("span"); quandEl.textContent = _meQuandEvenement(ev);
    b.appendChild(t); b.appendChild(quandEl);
    b.setAttribute("data-eid", ev.id);
    b.addEventListener("click", function () {
      panneau.remove();
      meAddOverlay({ type: "evenement", eid: String(ev.id), titre: String(ev.title || "Activité").slice(0, 80), quand: _meQuandEvenement(ev).slice(0, 40), x: 50, y: 66 });
    });
    l.appendChild(b);
  });
}
function _meStickerMention(panneau) {
  var dejaMentions = meState.overlays.filter(function (o) { return o.type === "mention"; }).length;
  if (dejaMentions >= ME_MENTIONS_MAX) { panneau.remove(); toast("10 mentions au plus par publication"); return; }
  var l = _meStickerListe(panneau, "@ Mentionner quelqu'un");
  var champ = document.createElement("input");
  champ.type = "search"; champ.className = "me-sticker-recherche"; champ.placeholder = "Chercher un nom"; champ.setAttribute("aria-label", "Chercher un compte");
  panneau.insertBefore(champ, l);
  var peindre = function () {
    l.innerHTML = "";
    var cherche = champ.value.trim().toLowerCase().replace(/^@/, "");
    var gens = (typeof _mentionCandidates === "function" ? _mentionCandidates(cherche) : []).filter(function (u) { return u && ME_ID_STICKER.test(String(u.id || "")); });
    if (!gens.length) { var v = document.createElement("div"); v.className = "me-sticker-vide"; v.textContent = "Personne à ce nom."; l.appendChild(v); return; }
    gens.forEach(function (u) {
      var b = document.createElement("button"); b.type = "button"; b.className = "me-sticker-ligne";
      var t = document.createElement("b"); t.textContent = "@" + u.name;
      b.appendChild(t);
      b.setAttribute("data-uid", u.id);
      b.addEventListener("click", function () {
        panneau.remove();
        meAddOverlay({ type: "mention", uid: String(u.id), nom: String(u.name).slice(0, 40), x: 50, y: 60 });
      });
      l.appendChild(b);
    });
  };
  champ.addEventListener("input", peindre);
  peindre();
  try { champ.focus(); } catch (e) {}
}
async function _meStickerQuestion(panneau) {
  panneau.remove();
  var saisie = await demanderTexte({ titre: "Ta question", valeur: "Pose-moi une question", libelle: "Ajouter", max: 120 });
  if (saisie == null) return; saisie = saisie.trim(); if (!saisie) return;
  meAddOverlay({ type: "question", q: saisie.slice(0, 120), x: 50, y: 60 });
}
// ⚠️ Le sticker Sondage n'est PROPOSÉ à la création qu'une fois la table des votes
// en base (migration `migration_story_sondage_2026-11-26.sql`, en attente de la
// contre-revue HUMAINE de Benjamin). Avant, on ne laisse personne poser un
// sondage auquel personne ne pourrait répondre. Le LECTEUR, lui, reste branché :
// un sondage déjà posé s'affiche, et dit « bientôt disponible » si la table manque.
// Activer : `STORY_SONDAGE_ACTIF = true` une fois la migration appliquée (ou
// `localStorage.passio_story_sondage = "1"` pour l'éprouver sur un appareil).
var STORY_SONDAGE_ACTIF = true;
function storySondageActif() {
  if (STORY_SONDAGE_ACTIF) return true;
  try { return localStorage.getItem("passio_story_sondage") === "1"; } catch (e) { return false; }
}
// 📊 Sondage : une question, deux réponses. Les votes vivent dans
// `story_sondage_votes` (story, migration du 2026-11-26) ou `bobine_sondage_votes`
// (bobine, migration du 2026-11-27) ; un vote par compte.
function _meStickerSondage(panneau) {
  panneau.remove();
  // UN sondage par story ou par bobine : la base n'enregistre qu'un vote par compte et par publication.
  if (meState.overlays.some(function (o) { return o.type === "sondage"; })) { toast("Un seul sondage par " + (meState.mode === "bobine" ? "bobine" : "story")); return; }
  openModal('<div class="modal-handle"></div><div class="modal-title">📊 Sondage</div>'
    + '<input class="input" id="meSdQ" maxlength="120" placeholder="Pose ta question" style="margin-top:8px;"/>'
    + '<input class="input" id="meSdA" maxlength="30" value="Oui" aria-label="Première réponse" style="margin-top:8px;"/>'
    + '<input class="input" id="meSdB" maxlength="30" value="Non" aria-label="Seconde réponse" style="margin-top:8px;"/>'
    + '<button type="button" class="btn primary block" id="meSdOk" style="margin-top:12px;">Ajouter le sondage</button>');
  var ok = document.getElementById("meSdOk");
  var champQ = document.getElementById("meSdQ");
  if (champQ) { try { champQ.focus(); } catch (e) {} }
  if (ok) ok.addEventListener("click", function () {
    var question = (document.getElementById("meSdQ").value || "").trim();
    var a = (document.getElementById("meSdA").value || "").trim() || "Oui";
    var b = (document.getElementById("meSdB").value || "").trim() || "Non";
    if (!question) { toast("Écris la question du sondage"); return; }
    closeModal();
    meAddOverlay({ type: "sondage", q: question.slice(0, 120), a: a.slice(0, 30), b: b.slice(0, 30), x: 50, y: 62 });
  });
}
// Lecteur de story : résultats d'un sondage (après mon vote, ou si c'est ma story).
function _storySondageAppliquer(carte, r) {
  if (!carte || !r || !r.a_vote) return;
  var a = Number(r.a) || 0, b = Number(r.b) || 0, total = a + b;
  carte.classList.add("st-sd-vote");
  carte.querySelectorAll(".st-sd-opt").forEach(function (bt) {
    var c = Number(bt.getAttribute("data-choix"));
    var n = c === 0 ? a : b;
    var pct = total ? Math.round(n * 100 / total) : 0;
    bt.style.setProperty("--pct", pct + "%");
    var el = bt.querySelector(".st-sd-pct"); if (el) el.textContent = pct + " %";
    bt.classList.toggle("st-sd-mien", r.mon_choix === c);
    bt.setAttribute("aria-pressed", r.mon_choix === c ? "true" : "false");
  });
  var tot = carte.querySelector(".st-sd-total");
  if (tot) tot.textContent = total + (total > 1 ? " votes" : " vote");
}
function _storySondageServeurPossible(s) {
  return !!(s && s.fromSupabase && window._supaReal && typeof supa !== "undefined" && supa
    && typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
}
function _storySondagePeindre(s) {
  var carte = document.querySelector("#storyOverlays .st-sondage");
  if (!carte || !s) return;
  var local = (state.user && state.user.sondagesLocaux) || {};
  if (!_storySondageServeurPossible(s)) {
    if (local[s.id] != null) _storySondageAppliquer(carte, { a_vote: true, mon_choix: local[s.id], a: local[s.id] === 0 ? 1 : 0, b: local[s.id] === 1 ? 1 : 0 });
    return;
  }
  var id = s.id;
  Promise.resolve(supa.rpc("story_sondage_resultats", { _story_id: String(id) })).then(function (res) {
    if (!res || res.error || !res.data) return;
    var g = storyGroups[storyGroupIdx], cur = g && g.stories && g.stories[storyItemIdx];
    if (!cur || cur.id !== id) return;
    _storySondageAppliquer(document.querySelector("#storyOverlays .st-sondage"), res.data);
  }).catch(function () {});
}
function storyVoterSondage(bouton) {
  var sv = document.getElementById("storyViewer");
  if (!sv || !sv.classList.contains("active") || !bouton.closest("#storyOverlays")) return;
  var g = storyGroups[storyGroupIdx], s = g && g.stories && g.stories[storyItemIdx];
  var carte = bouton.closest(".st-sondage");
  if (!s || !carte || carte.classList.contains("st-sd-vote") || carte._envoi) return;
  if (s.authorId === MY_UID || s.authorId === "me") { toast("Les votes de ton sondage s'affichent ici"); return; }
  var choix = Number(bouton.getAttribute("data-choix")) === 1 ? 1 : 0;
  if (!_storySondageServeurPossible(s)) {
    // Story d'exemple ou locale : le vote reste sur cet appareil, rien ne part.
    state.user.sondagesLocaux = state.user.sondagesLocaux || {};
    state.user.sondagesLocaux[s.id] = choix;
    // Borné : 50 derniers votes locaux (stories d'exemple), jamais une liste qui grossit.
    var cles = Object.keys(state.user.sondagesLocaux);
    if (cles.length > 50) cles.slice(0, cles.length - 50).forEach(function (k) { delete state.user.sondagesLocaux[k]; });
    try { saveState(); } catch (e) {}
    _storySondageAppliquer(carte, { a_vote: true, mon_choix: choix, a: choix === 0 ? 1 : 0, b: choix === 1 ? 1 : 0 });
    return;
  }
  carte._envoi = true;
  // L'INTENTION part (jamais une lecture préalable) ; le verdict de la base décide.
  Promise.resolve(supa.from("story_sondage_votes").insert({ story_id: String(s.id), choix: choix })).then(function (res) {
    carte._envoi = false;
    var err = res && res.error;
    if (err && err.code !== "23505") {
      var absente = err.code === "42P01" || err.code === "PGRST205";
      toast(absente ? "Les sondages arrivent bientôt" : "Vote non enregistré — réessaie", "warning");
      return;
    }
    _storySondagePeindre(s);
  }).catch(function () { carte._envoi = false; toast("Vote non enregistré — vérifie ta connexion", "warning"); });
}
// ── 📊 SONDAGE EN BOBINE (2026-11-27) ────────────────────────────────────────
// Le même sticker que la story, rangé par BOBINE : un vote s'écrit dans
// `bobine_sondage_votes (post_id, choix)`, les résultats se lisent par
// `bobine_sondage_resultats(_post_id)` (migration_bobine_sondage_2026-11-27.sql).
// ALLUMÉ le 2026-11-27, APRÈS l'application de la migration en production (journal
// n°96) et sa mesure en base (table, deux policies, trois fonctions, déclencheurs).
// Le drapeau ne sait qu'ENLEVER (règle des lots d'interface) : il ferme la CRÉATION
// du sticker, jamais le lecteur — un sondage déjà posé reste lisible et votable.
// Coupures : `BOBINE_SONDAGE_ACTIF = false` (constante, pour tous),
// `localStorage.passio_bobine_sondage = "0"` ou `window.PASSIO_BOBINE_SONDAGE = false`
// (un appareil).
var BOBINE_SONDAGE_ACTIF = true;
function bobineSondageActif() {
  if (!BOBINE_SONDAGE_ACTIF || window.PASSIO_BOBINE_SONDAGE === false) return false;
  try { return localStorage.getItem("passio_bobine_sondage") !== "0"; } catch (e) { return true; }
}
// La bobine AFFICHÉE qui porte cet élément : lue dans `reelsState.items` (la ligne
// du serveur) par l'identifiant de SA carte — jamais dans l'overlay, qu'un autre
// compte a écrit.
function _bobineDuSondage(el) {
  var carteBobine = el && el.closest ? el.closest(".reel-item[data-post-id]") : null;
  if (!carteBobine || typeof reelsState === "undefined" || !reelsState || !reelsState.open) return null;
  var pid = carteBobine.getAttribute("data-post-id");
  var post = (reelsState.items || []).find(function (p) { return p && String(p.id) === pid; });
  return post ? { post: post, carteBobine: carteBobine } : null;
}
function _bobineSondageServeurPossible(post) {
  return !!(post && post.fromSupabase && window._supaReal && typeof supa !== "undefined" && supa
    && typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
}
// La carte du sondage de CETTE bobine, telle qu'elle est à l'écran maintenant (la
// liste a pu être repeinte entre la demande et la réponse).
function _bobineSondageCarte(id) {
  var trouvee = null;
  document.querySelectorAll("#reelsList .reel-item[data-post-id]").forEach(function (it) {
    if (!trouvee && it.getAttribute("data-post-id") === id) trouvee = it.querySelector(".st-sondage");
  });
  return trouvee;
}
// Résultats du sondage d'une bobine (après mon vote, ou si c'est ma bobine).
// Appelée quand la bobine devient ACTIVE (`playReelAt`, app-05) et après un vote :
// une requête par bobine à sondage REGARDÉE, jamais une par bobine de la liste.
function bobineSondagePeindre(carteBobine) {
  var carte = carteBobine && carteBobine.querySelector ? carteBobine.querySelector(".st-sondage") : null;
  if (!carte) return;
  var b = _bobineDuSondage(carte); if (!b) return;
  var post = b.post, id = String(post.id);
  if (!_bobineSondageServeurPossible(post)) {
    // Bobine d'exemple ou locale : seul MON vote, gardé sur cet appareil.
    var local = (state.user && state.user.sondagesLocaux) || {};
    if (local[id] != null) _storySondageAppliquer(carte, { a_vote: true, mon_choix: local[id], a: local[id] === 0 ? 1 : 0, b: local[id] === 1 ? 1 : 0 });
    return;
  }
  Promise.resolve(supa.rpc("bobine_sondage_resultats", { _post_id: id })).then(function (res) {
    // `null` : pas une bobine à sondage que je vois ; `{a_vote:false}` : pas encore voté.
    if (!res || res.error || !res.data) return;
    _storySondageAppliquer(_bobineSondageCarte(id), res.data);
  }).catch(function () {});
}
function bobineVoterSondage(bouton) {
  var b = _bobineDuSondage(bouton);
  var carte = bouton.closest(".st-sondage");
  if (!b || !carte || carte.classList.contains("st-sd-vote") || carte._envoi) return;
  var post = b.post, auteur = post.authorId || post.userId, id = String(post.id);
  if (auteur === MY_UID || auteur === "me") { toast("Les votes de ton sondage s'affichent ici"); return; }
  var choix = Number(bouton.getAttribute("data-choix")) === 1 ? 1 : 0;
  if (!_bobineSondageServeurPossible(post)) {
    // Bobine d'exemple ou locale : le vote reste sur cet appareil, rien ne part.
    state.user.sondagesLocaux = state.user.sondagesLocaux || {};
    state.user.sondagesLocaux[id] = choix;
    var cles = Object.keys(state.user.sondagesLocaux);
    if (cles.length > 50) cles.slice(0, cles.length - 50).forEach(function (k) { delete state.user.sondagesLocaux[k]; });
    try { saveState(); } catch (e) {}
    _storySondageAppliquer(carte, { a_vote: true, mon_choix: choix, a: choix === 0 ? 1 : 0, b: choix === 1 ? 1 : 0 });
    return;
  }
  carte._envoi = true;
  // L'INTENTION part (jamais une lecture préalable) ; le verdict de la base décide.
  // Deux colonnes seulement : `user_id` et `created_at` sont posés par la base.
  Promise.resolve(supa.from("bobine_sondage_votes").insert({ post_id: id, choix: choix })).then(function (res) {
    carte._envoi = false;
    var err = res && res.error;
    // 23505 : j'ai déjà voté (autre appareil) — l'état voulu existe, on montre les résultats.
    if (err && err.code !== "23505") {
      var absente = err.code === "42P01" || err.code === "PGRST205";
      toast(absente ? "Les sondages arrivent bientôt" : "Vote non enregistré — réessaie", "warning");
      return;
    }
    var actuelle = _bobineSondageCarte(id);
    if (actuelle) bobineSondagePeindre(actuelle.closest(".reel-item"));
  }).catch(function () { carte._envoi = false; toast("Vote non enregistré — vérifie ta connexion", "warning"); });
}
// Une bobine peut atterrir au rejeu (file de renvoi) : la marque, persistée avec
// la publication, garantit un seul envoi des messages de mention.
// La marque est posée AVANT la lecture des destinataires : une lecture en échec
// ne prévient personne, et ne rouvre pas un second envoi au prochain rejeu.
function _prevenirMentionsBobine(post) {
  if (!post || post._mentionsEnvoyees) return;
  post._mentionsEnvoyees = true;
  try { saveState(); } catch (e) {}
  try {
    Promise.resolve(_lireDestinatairesMentions(post.authorId, post.overlays)).then(function (ids) {
      if (ids && ids.length && String(post.authorId) === String(MY_UID)) _prevenirMentionsStory(post.overlays, "bobine", ids);
    }).catch(function () {});
  } catch (e) {}
}
// Les comptes mentionnés qui pourront LIRE la publication (red team du
// 2026-11-26) : si mon compte est PRIVÉ (`profiles.is_private`, relu au
// SERVEUR), les policies de lecture des stories et des posts ne laissent passer
// que mes abonnés ACCEPTÉS — un autre compte mentionné apprendrait qu'un contenu
// existe sans pouvoir l'ouvrir. Compte public : tous les mentionnés (hors
// comptes que j'ai bloqués). `null` si
// une lecture échoue (jamais un échec pris pour « tout le monde »), ou si
// l'auteur n'est plus le compte courant.
async function _lireDestinatairesMentions(auteur, overlays) {
  if (!auteur || String(auteur) !== String(MY_UID)) return null;
  if (typeof supa === "undefined" || !supa || typeof supa.from !== "function") return null;
  var ids = [];
  (overlays || []).forEach(function (o) {
    if (!o || o.type !== "mention" || !ME_ID_STICKER.test(String(o.uid || ""))) return;
    var u = String(o.uid);
    if (u === String(MY_UID) || u.indexOf("u_") === 0 || ids.indexOf(u) >= 0) return;
    // Un compte que J'AI bloqué n'est jamais prévenu. Celui qui M'A bloqué ne
    // se voit pas d'ici (RLS `blocks_select_own`) : la messagerie le refuse.
    if (typeof isBlocked === "function" && isBlocked(u)) return;
    ids.push(u);
  });
  if (!ids.length) return ids;
  var moi = MY_UID;
  try {
    var prof = await supa.from("profiles").select("is_private").eq("id", moi).maybeSingle();
    if (moi !== MY_UID || !prof || prof.error || !prof.data) return null;
    if (prof.data.is_private !== true) return ids;
    var ab = await seulementAbonnementsAcceptes(supa.from("follows").select("follower_id").eq("following_id", moi)).in("follower_id", ids);
    if (moi !== MY_UID || !ab || ab.error) return null;
    var acceptes = new Set((ab.data || []).map(function (r) { return String(r.follower_id); }));
    return ids.filter(function (id) { return acceptes.has(id); });
  } catch (e) { return null; }
}
var ME_MENTIONS_MAX = 10;
// Après une publication RÉUSSIE : chaque compte mentionné (réel, pas soi, pas
// un compte d'exemple « u_… ») reçoit un message, comme sur Instagram.
// `seulement` : la liste des comptes AUTORISÉS (`_lireDestinatairesMentions`) —
// tout autre compte mentionné n'est pas prévenu. Un tableau vide = personne.
function _prevenirMentionsStory(overlays, quoi, seulement) {
  var deja = {}, n = 0;
  var permis = Array.isArray(seulement) ? new Set(seulement.map(String)) : null;
  (overlays || []).forEach(function (o) {
    if (!o || o.type !== "mention" || !ME_ID_STICKER.test(String(o.uid || ""))) return;
    if (permis && !permis.has(String(o.uid))) return;
    if (n >= ME_MENTIONS_MAX) return;
    if (deja[o.uid] || o.uid === MY_UID || String(o.uid).indexOf("u_") === 0) return;
    deja[o.uid] = 1; n++;
    try { _envoyerALAuteurStory({ authorId: o.uid, authorName: o.nom }, o.nom, "📣 Je t'ai mentionné·e dans ma " + (quoi === "bobine" ? "bobine" : "story")); } catch (e) {}
  });
}
// Lecteurs (story ET bobine) : un toucher sur un sticker.
function _storyQuitterLecteurs() {
  try { if (typeof reelsState !== "undefined" && reelsState && reelsState.open) closeReels(); } catch (e) {}
  var sv = document.getElementById("storyViewer");
  if (sv && sv.classList.contains("active")) closeStoryViewer({ versAutreEcran: true });
}
// Question posée sur une BOBINE (2026-11-26). Le destinataire est l'auteur de
// la bobine dont la carte contient le bouton, lu dans `reelsState.items` — la
// ligne serveur (`author_id`), jamais un champ de l'overlay ni `storyGroups`.
function bobineRepondreQuestion(bouton) {
  var carteBobine = bouton.closest(".reel-item[data-post-id]");
  if (!carteBobine || typeof reelsState === "undefined" || !reelsState || !reelsState.open) return;
  var pid = carteBobine.getAttribute("data-post-id");
  var post = (reelsState.items || []).find(function (p) { return p && String(p.id) === pid; });
  var auteur = post && (post.authorId || post.userId);
  if (!post || !auteur) { toast("Bobine indisponible"); return; }
  if (auteur === MY_UID || auteur === "me") { toast("Les réponses arrivent dans tes messages"); return; }
  var reelle = typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && ME_ID_STICKER.test(String(auteur)) && !/^u_/.test(String(auteur));
  if (!reelle) { toast("Bobine d'exemple — crée ton compte pour répondre aux vraies bobines"); return; }
  var carte = bouton.closest(".st-question");
  var question = carte ? (carte.getAttribute("data-q") || "") : "";
  var video = carteBobine.querySelector("video.reel-media");
  var jouait = !!(video && !video.paused);
  if (jouait) { try { video.pause(); } catch (e) {} }
  var nom = post.authorName || (typeof authorOfReel === "function" ? authorOfReel(post).name : "") || "l'auteur";
  demanderTexte({ titre: question || "Réponds", placeholder: "Ta réponse", libelle: "Envoyer", max: 300 }).then(function (t) {
    if (jouait && video && video.isConnected) { try { var p = video.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    if (t == null || !t.trim()) return;
    Promise.resolve(_envoyerALAuteurStory({ authorId: auteur, authorName: nom, authorEmoji: post.authorEmoji, authorColor: post.authorColor }, nom, "❓ « " + question + " » (ta bobine)\n" + t.trim())).then(function (ok) {
      if (ok === "envoye") toast("Réponse envoyée à " + nom, "success");
      else if (ok) toast("Réponse en attente — elle partira au retour du réseau");
    });
  });
}
function storyRepondreQuestion(bouton) {
  // Bouton dans une carte de BOBINE : son propre chemin, son propre destinataire.
  if (bouton.closest(".reel-item")) { bobineRepondreQuestion(bouton); return; }
  // La réponse part à l'auteur de la story OUVERTE (`storyGroups` garde la
  // DERNIÈRE story vue : une Question hors du lecteur actif partait chez
  // quelqu'un d'autre).
  var sv = document.getElementById("storyViewer");
  if (!sv || !sv.classList.contains("active") || !bouton.closest("#storyOverlays")) return;
  var g = storyGroups[storyGroupIdx], s = g && g.stories && g.stories[storyItemIdx];
  if (!s) return;
  if (s.authorId === MY_UID || s.authorId === "me") { toast("Les réponses arrivent dans tes messages"); return; }
  var reelle = typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && s.authorId && !/^u_/.test(String(s.authorId));
  if (!reelle) { toast("Story d'exemple — crée ton compte pour répondre aux vraies stories"); return; }
  var carte = bouton.closest(".st-question");
  var question = carte ? (carte.getAttribute("data-q") || "") : "";
  var pauseAvant = window._storyEnPause;
  window._storyEnPause = true;
  demanderTexte({ titre: question || "Réponds", placeholder: "Ta réponse", libelle: "Envoyer", max: 300 }).then(function (t) {
    window._storyEnPause = pauseAvant;
    if (t == null || !t.trim()) return;
    Promise.resolve(_envoyerALAuteurStory(s, s.authorName, "❓ « " + question + " »\n" + t.trim())).then(function (ok) {
      if (ok === "envoye") toast("Réponse envoyée à " + (s.authorName || "l'auteur"), "success");
      else if (ok) toast("Réponse en attente — elle partira au retour du réseau");
    });
  });
}
(function _storyStickersBrancher() {
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest(".story-sticker[data-evt], .story-sticker[data-uid], .st-q-rep, .st-sd-opt, .st-musique");
    if (!b || b.closest("#mediaEditor")) return;
    e.preventDefault(); e.stopPropagation();
    var evt = b.getAttribute("data-evt"), u = b.getAttribute("data-uid");
    if (evt) {
      var ev = (typeof allEvents === "function" ? allEvents() : []).find(function (x) { return x && x.id === evt; });
      if (!ev) { toast("Cette activité n'est plus disponible"); return; }
      _storyQuitterLecteurs();
      openEventDetails(evt);
    } else if (u) {
      _storyQuitterLecteurs();
      openUserProfile(u);
    } else if (b.classList.contains("st-sd-opt")) { if (b.closest(".reel-item")) bobineVoterSondage(b); else storyVoterSondage(b); }
    else if (b.classList.contains("st-musique")) { if (b.closest("#storyOverlays")) ouvrirCreditMusique(b); }
    else storyRepondreQuestion(b);
  }, true);
})();
// ── DESSIN À MAIN LEVÉE (2026-11-26) ──────────────────────────────────────
// Les traits sont des VECTEURS (coordonnées 0–1000 de la scène) : ils voyagent
// dans `overlays` ({type:"dessin", traits:[{c,w,p}]}) — jamais une image base64
// en base. Bornes : 60 traits, 6 000 nombres en tout.
var ME_DESSIN_EPAISSEURS = [5, 10, 20];
var ME_DESSIN_MAX_TRAITS = 60, ME_DESSIN_MAX_NOMBRES = 6000;
var meDessin = { couleur: "#ffffff", ep: 1, gomme: false, trait: null, el: null, doigt: null };
function _meDessinTotal() { return (meState.dessin || []).reduce(function (n, t) { return n + t.p.length; }, 0); }
function _meDessinPolyline(t, i) {
  var ns = "http://www.w3.org/2000/svg";
  var pl = document.createElementNS(ns, "polyline");
  var pts = []; for (var k = 0; k + 1 < t.p.length; k += 2) pts.push(t.p[k] + "," + t.p[k + 1]);
  pl.setAttribute("points", pts.join(" "));
  pl.setAttribute("fill", "none");
  pl.setAttribute("stroke", t.c);
  pl.setAttribute("stroke-width", String(t.w));
  pl.setAttribute("stroke-linecap", "round");
  pl.setAttribute("stroke-linejoin", "round");
  pl.setAttribute("vector-effect", "non-scaling-stroke");
  if (i != null) pl.setAttribute("data-i", String(i));
  return pl;
}
function _meDessinRendre() {
  var svg = document.getElementById("meDessinSvg"); if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  (meState.dessin || []).forEach(function (t, i) { svg.appendChild(_meDessinPolyline(t, i)); });
}
function meOuvrirDessin() {
  var ed = document.getElementById("mediaEditor"); var barre = document.getElementById("meDessinBarre");
  if (!ed || !barre || !ed.classList.contains("phase-edit")) return;
  if (ed.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  ["meEmojiBar", "meGifPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  document.querySelectorAll("#meOverlays .me-overlay").forEach(function (e) { e.classList.remove("selected"); });
  var row = document.getElementById("meDessinCouleurs");
  if (row && !row.childElementCount) {
    ME_TEXTE_COULEURS.forEach(function (c) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "me-te-couleur"; bt.style.background = c;
      bt.setAttribute("data-couleur", c); bt.setAttribute("aria-label", "Crayon " + c);
      bt.addEventListener("click", function () { meDessin.couleur = c; meDessin.gomme = false; _meDessinBarre(); });
      row.appendChild(bt);
    });
  }
  meDessin.gomme = false;
  ed.classList.add("me-dessin");
  barre.classList.add("open"); barre.setAttribute("aria-hidden", "false");
  _meDessinBarre();
}
function meFermerDessin() {
  var ed = document.getElementById("mediaEditor"); var barre = document.getElementById("meDessinBarre");
  if (ed) ed.classList.remove("me-dessin");
  if (barre) { barre.classList.remove("open"); barre.setAttribute("aria-hidden", "true"); }
  meDessin.trait = null; meDessin.el = null; meDessin.gomme = false; meDessin.doigt = null;
  _meMajVide();
}
function _meDessinBarre() {
  document.querySelectorAll("#meDessinCouleurs .me-te-couleur").forEach(function (bt) { bt.classList.toggle("actif", !meDessin.gomme && bt.getAttribute("data-couleur") === meDessin.couleur); });
  var g = document.getElementById("meDsGommeBtn");
  if (g) { g.classList.toggle("actif", meDessin.gomme); g.setAttribute("aria-pressed", meDessin.gomme ? "true" : "false"); }
  var pt = document.querySelector("#meDsEpaisseurBtn .me-dessin-point");
  if (pt) { var w = ME_DESSIN_EPAISSEURS[meDessin.ep]; pt.style.width = pt.style.height = Math.max(6, Math.round(w * 0.9)) + "px"; pt.style.background = meDessin.couleur; }
}
function meDessinEpaisseur() { meDessin.ep = (meDessin.ep + 1) % ME_DESSIN_EPAISSEURS.length; _meDessinBarre(); }
function meDessinGomme() { meDessin.gomme = !meDessin.gomme; _meDessinBarre(); }
function meDessinAnnuler() { if (meState.dessin && meState.dessin.length) { meState.dessin.pop(); _meDessinRendre(); } }
function meDessinToutEffacer() { meState.dessin = []; _meDessinRendre(); }
function _meDessinPoint(svg, e) {
  var r = svg.getBoundingClientRect();
  var x = Math.round((e.clientX - r.left) / (r.width || 1) * 1000);
  var y = Math.round((e.clientY - r.top) / (r.height || 1) * 1000);
  return [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(1000, y))];
}
function _meDessinGommer(e) {
  var cible = document.elementFromPoint(e.clientX, e.clientY);
  var i = cible && cible.getAttribute && cible.getAttribute("data-i");
  if (i == null || !cible.closest || !cible.closest("#meDessinSvg")) return;
  meState.dessin.splice(Number(i), 1);
  _meDessinRendre();
}
(function _meDessinBrancher() {
  function brancher() {
    var svg = document.getElementById("meDessinSvg");
    if (!svg || svg._meBranche) return;
    svg._meBranche = true;
    svg.addEventListener("pointerdown", function (e) {
      var ed = document.getElementById("mediaEditor");
      if (!ed || !ed.classList.contains("me-dessin")) return;
      e.preventDefault();
      // UN doigt à la fois : un second (paume, deux doigts) écrasait le trait en cours.
      if (meDessin.doigt != null) return;
      if (meDessin.gomme) {
        meDessin.doigt = e.pointerId; meDessin.trait = "gomme";
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
        _meDessinGommer(e); return;
      }
      if (meState.dessin.length >= ME_DESSIN_MAX_TRAITS || _meDessinTotal() >= ME_DESSIN_MAX_NOMBRES) { toast("Dessin complet — annule un trait pour continuer"); return; }
      try { svg.setPointerCapture(e.pointerId); } catch (_) {}
      meDessin.doigt = e.pointerId;
      var p = _meDessinPoint(svg, e);
      meDessin.trait = { c: meDessin.couleur, w: ME_DESSIN_EPAISSEURS[meDessin.ep], p: [p[0], p[1], p[0], p[1]] };
      meDessin.el = _meDessinPolyline(meDessin.trait, null);
      svg.appendChild(meDessin.el);
    });
    svg.addEventListener("pointermove", function (e) {
      if (e.pointerId !== meDessin.doigt) return;
      if (meDessin.trait === "gomme") { _meDessinGommer(e); return; }
      var t = meDessin.trait; if (!t || !meDessin.el) return;
      var p = _meDessinPoint(svg, e);
      var n = t.p.length;
      if (Math.hypot(p[0] - t.p[n - 2], p[1] - t.p[n - 1]) < 5) return;
      if (n >= 1200 || _meDessinTotal() + n >= ME_DESSIN_MAX_NOMBRES) return;
      if (n === 4 && t.p[0] === t.p[2] && t.p[1] === t.p[3]) t.p.length = 2;
      t.p.push(p[0], p[1]);
      var pts = []; for (var k = 0; k + 1 < t.p.length; k += 2) pts.push(t.p[k] + "," + t.p[k + 1]);
      meDessin.el.setAttribute("points", pts.join(" "));
    });
    function fin(e) {
      if (e.pointerId !== meDessin.doigt) return;
      var t = meDessin.trait;
      try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
      meDessin.trait = null; meDessin.el = null; meDessin.doigt = null;
      if (t && t !== "gomme") { meState.dessin.push(t); _meDessinRendre(); _meMajVide(); }
    }
    svg.addEventListener("pointerup", fin);
    svg.addEventListener("pointercancel", fin);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", brancher); else brancher();
})();
// Mode Créer : toucher le fond (hors d'un élément) ouvre l'écriture.
(function _meToucherPourEcrire() {
  document.addEventListener("click", function (e) {
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("open") || !ed.classList.contains("phase-edit") || !ed.classList.contains("me-fond")) return;
    if (ed.classList.contains("me-texte-ouvert") || ed.classList.contains("me-dessin")) return;
    var c = document.getElementById("meCanvas");
    if (!c || !c.contains(e.target)) return;
    if (e.target.closest && e.target.closest(".me-overlay, button")) return;
    meOuvrirEditeurTexte(null);
  });
})();
var ME_EMOJIS = ["🔥","😂","❤️","✨","😍","🎉","👏","🙌","💯","🎸","📸","🌍","☕","🍕","⚽","🎬","💜","😎","🥳","🤩"];
function meAddEmoji() {
  var existing = document.getElementById("meEmojiBar"); if (existing) { existing.remove(); return; }
  // LOT-15 (CRE-C11) : le panneau passe AU-DESSUS de la barre d'outils (il
  // couvrait le bouton qui le referme), pleine largeur, 44 px par emoji ; un
  // toucher dehors le referme (`_meFermerPanneauxDehors`).
  var bar = document.createElement("div"); bar.id = "meEmojiBar"; bar.className = "me-panneau";
  bar.setAttribute("role", "dialog"); bar.setAttribute("aria-label", "Choisir un emoji");
  ME_EMOJIS.forEach(function(em) {
    var b = document.createElement("button"); b.type = "button"; b.textContent = em; b.className = "me-panneau-emoji"; b.setAttribute("aria-label", "Ajouter " + em);
    b.onclick = function() { meAddOverlay({ type: "emoji", emoji: em, x: 50, y: 55, size: 52 }); bar.remove(); };
    bar.appendChild(b);
  });
  document.body.appendChild(bar);
}
(function _meFermerPanneauxDehors() {
  document.addEventListener("pointerdown", function (e) {
    ["meEmojiBar", "meGifPanel", "meStickerPanel", "meBrouillonsPanel"].forEach(function (id) {
      var p = document.getElementById(id);
      if (!p || p.contains(e.target)) return;
      // La feuille « Supprimer ce brouillon ? » est posée PAR le panneau : y répondre ne le ferme pas.
      if (e.target.closest && e.target.closest("#feuilleConfirmation")) return;
      // Panneau musique fermé sans choisir : l'aperçu s'arrête (sauf musique déjà posée).
      if (id === "meStickerPanel" && !meState.overlays.some(function (o) { return o.type === "musique"; })) _meMusiqueArreter();
      // Le bouton qui l'ouvre le referme lui-même (bascule) : ne pas fermer deux fois.
      if (e.target.closest && e.target.closest(".me-tool, #meBrouillonsBtn")) return;
      p.remove();
    });
  }, true);
})();
function meAddGif() {
  if (typeof passioGifPanel !== "function") { toast("GIF indisponible"); return; }
  passioGifPanel({ id: "meGifPanel", position: "left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 140px);", onPick: function(url) { meAddOverlay({ type: "gif", url: url, x: 50, y: 55 }); } });
}
function meAddOverlay(ov) {
  ov.id = "ov_" + (++meState._seq);
  meState.overlays.push(ov);
  _meRenderOverlay(ov);
  meSelectOverlay(ov);
  _meMajVide();
}
function meSelectOverlay(ov) {
  document.querySelectorAll("#meOverlays .me-overlay").forEach(function(e) { e.classList.remove("selected"); });
  var el = document.getElementById(ov.id); if (el) el.classList.add("selected");
}
function meRemoveOverlay(id) {
  var retire = meState.overlays.find(function (o) { return o.id === id; });
  meState.overlays = meState.overlays.filter(function(o) { return o.id !== id; });
  var el = document.getElementById(id); if (el) el.remove();
  if (retire && retire.type === "musique") _meMusiqueArreter();
  _meOutilsEffaces(false);
  _meMajVide();
}
// Applique position (left/top) + transform (scale/rotation) et garde les
// poignées à taille constante (contre-scale).
function _meApplyTransform(el, ov) {
  var s = ov.scale || 1, r = ov.rot || 0;
  el.style.left = ov.x + "%"; el.style.top = ov.y + "%";
  el.style.transform = "translate(-50%,-50%) scale(" + s + ") rotate(" + r + "deg)";
  el.querySelectorAll(".me-ov-ctrl").forEach(function(b) { b.style.transform = "scale(" + (1 / s) + ")"; });
}
function _meRenderOverlay(ov) {
  if (ov.scale == null) ov.scale = 1;
  if (ov.rot == null) ov.rot = 0;
  var layer = document.getElementById("meOverlays");
  var el = document.createElement("div");
  el.className = "me-overlay " + ov.type; el.id = ov.id;
  var content = document.createElement("span");
  if (ov.type === "text") { /* peint après l'insertion du contenu (_mePeindreTexte) */ }
  else if (ov.type === "emoji") { content.textContent = ov.emoji; }
  else if (ov.type === "gif") { content.innerHTML = '<img ' + passioMediaProteges.attributImage(ov.url) + '="' + safeUrlAttr(ov.url) + '" alt="GIF"/>'; }
  else if (ov.type === "evenement" || ov.type === "mention" || ov.type === "question" || ov.type === "sondage" || ov.type === "compte" || ov.type === "musique") { _mePeindreSticker(content, ov); }
  el.appendChild(content);
  if (ov.type === "text") _mePeindreTexte(el, ov);
  var del = document.createElement("button"); del.className = "me-ov-del me-ov-ctrl"; del.textContent = "✕"; del.type = "button"; del.setAttribute("aria-label", "Supprimer cet élément");
  // Sans cet arrêt, le pointerdown remontait à l'overlay : un toucher bref sur ✕
  // passait pour « toucher le texte » et ouvrait l'éditeur au lieu de supprimer.
  del.addEventListener("pointerdown", function(e) { e.stopPropagation(); });
  del.onclick = function(e) { e.stopPropagation(); meRemoveOverlay(ov.id); };
  el.appendChild(del);
  var rsz = document.createElement("button"); rsz.className = "me-ov-resize me-ov-ctrl"; rsz.textContent = "⤡"; rsz.setAttribute("aria-label", "Redimensionner");
  el.appendChild(rsz);
  if (ov.type === "text") {
    // Éditeur en place (2026-11-26) ; un simple toucher sur le texte l'ouvre
    // aussi (`_meMakeInteractive`), comme Instagram.
    var modifier = function(e) { if (e) e.stopPropagation(); meOuvrirEditeurTexte(ov); };
    // LOT-15 (CRE-C09) : modifier un texte ne demande plus un double-clic de souris —
    // un bouton ✎ le fait au doigt.
    var edit = document.createElement("button"); edit.type = "button"; edit.className = "me-ov-edit me-ov-ctrl"; edit.textContent = "✎"; edit.setAttribute("aria-label", "Modifier le texte");
    edit.addEventListener("pointerdown", function(e) { e.stopPropagation(); });
    edit.onclick = modifier;
    el.appendChild(edit);
  }
  _meApplyTransform(el, ov);
  _meMakeInteractive(el, ov, rsz);
  layer.appendChild(el);
}
// Déplacement (1 doigt) + pincer pour redimensionner/pivoter (2 doigts)
// + poignée d'angle pour agrandir/rétrécir à la souris ou à 1 doigt.
function _meMakeInteractive(el, ov, handle) {
  var canvas = document.getElementById("meCanvas");
  var pointers = {}; var rect = null;
  var drag = null;            // { px, py, ox, oy }
  var pinch = null;           // { dist, ang, scale, rot }
  var tape = null;            // { x, y, t } — un toucher bref sans bouger = modifier le texte

  el.addEventListener("pointerdown", function(e) {
    if (e.target && e.target.closest && e.target.closest(".me-ov-ctrl")) return; // ✕ ✎ ⤡ gèrent leur geste
    e.preventDefault(); e.stopPropagation();
    meSelectOverlay(ov);
    rect = canvas.getBoundingClientRect();
    try { el.setPointerCapture(e.pointerId); } catch(_) {}
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    _meOutilsEffaces(true);
    var ids = Object.keys(pointers);
    if (ids.length === 1) { drag = { px: e.clientX, py: e.clientY, ox: ov.x, oy: ov.y }; tape = { x: e.clientX, y: e.clientY, t: Date.now() }; }
    else if (ids.length === 2) { drag = null; tape = null; pinch = _mePinchStart(pointers, ids, ov); }
  });
  el.addEventListener("pointermove", function(e) {
    if (!pointers[e.pointerId]) return;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(pointers);
    if (ids.length >= 2 && pinch) {
      var p = pointers[ids[0]], q = pointers[ids[1]];
      var dist = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      var ang = Math.atan2(q.y - p.y, q.x - p.x);
      ov.scale = Math.max(0.3, Math.min(meEchelleMax(ov), pinch.scale * (dist / pinch.dist)));
      ov.rot = pinch.rot + (ang - pinch.ang) * 180 / Math.PI;
      _meApplyTransform(el, ov);
    } else if (drag && rect) {
      var dx = (e.clientX - drag.px) / rect.width * 100;
      var dy = (e.clientY - drag.py) / rect.height * 100;
      ov.x = Math.max(3, Math.min(97, drag.ox + dx));
      ov.y = Math.max(3, Math.min(97, drag.oy + dy));
      _meApplyTransform(el, ov);
    }
  });
  function up(e) {
    var etaitTape = tape && e.type === "pointerup" && Object.keys(pointers).length === 1
      && Math.hypot(e.clientX - tape.x, e.clientY - tape.y) < 8 && (Date.now() - tape.t) < 350;
    if (Object.keys(pointers).length <= 1) tape = null;
    if (etaitTape && ov.type === "text") {
      delete pointers[e.pointerId];
      try { el.releasePointerCapture(e.pointerId); } catch(_) {}
      drag = null; pinch = null; _meOutilsEffaces(false);
      // Le clic synthétique qui suit tomberait sur la zone de l'éditeur et le refermerait.
      _meSwallowNextClick();
      meOuvrirEditeurTexte(ov);
      return;
    }
    delete pointers[e.pointerId];
    try { el.releasePointerCapture(e.pointerId); } catch(_) {}
    var ids = Object.keys(pointers);
    if (ids.length === 1) { pinch = null; drag = { px: pointers[ids[0]].x, py: pointers[ids[0]].y, ox: ov.x, oy: ov.y }; }
    else if (ids.length === 0) { drag = null; pinch = null; _meOutilsEffaces(false); }
  }
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  // Relâché perdu (clic droit, nœud retiré pendant le geste) : la capture du
  // pointeur est rendue quand même — les outils reviennent.
  el.addEventListener("lostpointercapture", function (e) {
    delete pointers[e.pointerId];
    if (!Object.keys(pointers).length) { drag = null; pinch = null; _meOutilsEffaces(false); }
  });

  // Poignée d'angle : redimensionne selon la distance au centre de l'overlay.
  if (handle) {
    handle.addEventListener("pointerdown", function(e) {
      e.preventDefault(); e.stopPropagation();
      meSelectOverlay(ov);
      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var startD = Math.hypot(e.clientX - cx, e.clientY - cy) || 1;
      var sScale = ov.scale || 1;
      try { handle.setPointerCapture(e.pointerId); } catch(_) {}
      function mv(ev) {
        var d = Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1;
        ov.scale = Math.max(0.3, Math.min(meEchelleMax(ov), sScale * (d / startD)));
        _meApplyTransform(el, ov);
      }
      function end(ev) {
        try { handle.releasePointerCapture(ev.pointerId); } catch(_) {}
        handle.removeEventListener("pointermove", mv);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
      }
      handle.addEventListener("pointermove", mv);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
  }
}
// Les colonnes d'outils et la rangée « Publier » s'effacent le temps d'un
// déplacement : l'élément peut aller partout, rien ne le masque.
function _meOutilsEffaces(oui) {
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.toggle("me-glisse", !!oui);
}
function _mePinchStart(pointers, ids, ov) {
  var p = pointers[ids[0]], q = pointers[ids[1]];
  return {
    dist: Math.hypot(p.x - q.x, p.y - q.y) || 1,
    ang: Math.atan2(q.y - p.y, q.x - p.x),
    scale: ov.scale || 1,
    rot: ov.rot || 0
  };
}
function _meOverlaysData() {
  return meState.overlays.map(function(o) {
    var c = { type: o.type, x: Math.round(o.x), y: Math.round(o.y), scale: +(o.scale || 1).toFixed(3), rot: Math.round(o.rot || 0) };
    if (o.type === "text") { c.text = o.text; c.color = o.color; c.size = o.size; if (o.style === "fond") c.style = "fond"; if (o.align === "left" || o.align === "right") c.align = o.align; if (o.font && o.font !== "classique") c.font = _storyPolice(o.font).id; }
    if (o.type === "emoji") { c.emoji = o.emoji; c.size = o.size; }
    if (o.type === "gif") { c.url = o.url; }
    if (o.type === "evenement") { c.eid = o.eid; c.titre = String(o.titre || "").slice(0, 80); c.quand = String(o.quand || "").slice(0, 40); }
    if (o.type === "mention") { c.uid = o.uid; c.nom = String(o.nom || "").slice(0, 40); }
    if (o.type === "question") { c.q = String(o.q || "").slice(0, 120); }
    if (o.type === "musique") { c.src = musiqueSourceSure(o.src); c.titre = String(o.titre || "").slice(0, 80); c.artiste = String(o.artiste || "").slice(0, 60); c.licence = String(o.licence || "").slice(0, 8); c.version = String(o.version || "").slice(0, 8); c.licenceUrl = _musiqueLicenceUrlSure(o.licenceUrl); c.page = musiqueSourceSure(o.page); }
    if (o.type === "compte") { c.titre = String(o.titre || "").slice(0, 60); c.fin = Math.round(Number(o.fin) || 0); if (o.eid) c.eid = o.eid; }
    if (o.type === "sondage") { c.q = String(o.q || "").slice(0, 120); c.a = String(o.a || "Oui").slice(0, 30); c.b = String(o.b || "Non").slice(0, 30); }
    return c;
  });
}
async function mePublish() {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("bobine")) return;
  // Anti clic-fantôme : ignore une publication déclenchée dans la foulée d'une capture.
  if (meState._enteredEditAt && (Date.now() - meState._enteredEditAt) < 700) return;
  if (meState.mode === "bobine" && meState.mediaType !== "video") { toast("Une bobine est une vidéo — filme ou choisis une vidéo"); return; }
  var _edPub = document.getElementById("mediaEditor");
  if (_edPub && _edPub.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  // Une story « Créer » sans rien dessus est un aplat de couleur : Instagram ne
  // la publie pas, nous non plus — on rouvre l'écriture.
  if (meState.mode === "story" && !meState.media && !meState.overlays.length && !(meState.dessin && meState.dessin.length)) {
    toast("Écris quelque chose sur ta story");
    meOuvrirEditeurTexte(null);
    return;
  }
  var p = (typeof currentProfile === "function" && currentProfile()) || {};
  var authorId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var overlays = _meOverlaysData();
  // Le fond choisi n'était JAMAIS envoyé (aucune colonne `bg`) : les autres
  // voyaient le dégradé par défaut. Il voyage dans `overlays` sous forme
  // d'INDICE dans STORY_BGS — jamais une chaîne CSS d'un autre compte.
  if (meState.mode === "story" && !meState.media) overlays.push({ type: "bg", i: meState.bgIdx });
  if (meState.media && meState.filtre && meState.filtre !== "normal") overlays.push({ type: "filtre", f: _storyFiltreId(meState.filtre) });
  // Le dessin passe SOUS les textes et stickers : premier de la liste.
  if (meState.dessin && meState.dessin.length) overlays.unshift({ type: "dessin", traits: meState.dessin.map(function (t) { return { c: t.c, w: t.w, p: t.p.slice() }; }) });
  var firstText = (meState.overlays.find(function(o) { return o.type === "text"; }) || {}).text || "";
  var media = meState.media, mediaType = meState.mediaType, bg = meState.bg, mode = meState.mode;
  var audience = (mode === "story" && meState._audience === "proches" && typeof storyProchesActif === "function" && storyProchesActif()) ? "proches" : null;

  // ⚠️ LE REFUS DOIT PRÉCÉDER `meClose()`. Une première version plaçait ce garde
  // plus bas, dans la branche bobine — donc APRÈS la fermeture de l'éditeur. Or
  // `meClose()` révoque l'URL de prévisualisation (`_meRevokePreviewUrl`) et la
  // seule ré-entrée, `meOpen()`, réinitialise `meState` à vide : la vidéo, les
  // overlays, le texte et la couverture étaient DÉTRUITS par un refus censé les
  // protéger. Le remède était pire que le mal. On refuse avant de fermer :
  // l'éditeur reste intact et le geste reste rattrapable.
  //
  // ⚠️ Et on RÉSOUT avant de refuser. `d.passion || p.passion || défaut` ne
  // consultait le repli que si les DEUX étaient vides : un compte dont la
  // passion active est personnelle voyait sa bobine refusée alors qu'il possède
  // par ailleurs une passion publiable. `passionDeRepartage` applique la même
  // règle que les trois partages — la passion demandée si elle peut partir, la
  // mienne sinon.
  var _passionBobine = null;
  if (mode !== "story") {
    var _dBob = meState.details || {};
    var _pBob = (typeof currentProfile === "function" && currentProfile()) || {};
    _passionBobine = (typeof passionDeRepartage === "function")
      ? passionDeRepartage(_dBob.passion || _pBob.passion)
      : (_dBob.passion || _pBob.passion);
    if (typeof publicationRefuseeFautePassion === "function"
        && publicationRefuseeFautePassion(_passionBobine)) return;   // éditeur INTACT
  }

  // Brouillon repris : il n'est supprimé qu'une fois la publication ARRIVÉE (un envoi
  // refusé ou interrompu ne doit pas emporter le travail avec lui). Story : au
  // verdict de `_publierStoryAvecVerdict`. Bobine : l'identifiant voyage SUR la
  // publication (`_brouillonId`) et `_verdictPublication` le retire au succès —
  // celui du premier essai comme celui d'un renvoi (45 s plus tard, ou au prochain
  // lancement). Un rappel passé à `_publishReelWithFeedback` ne voyait que le premier.
  // `_brouillonId` est un identifiant aléatoire de CET appareil ; il suit la
  // publication dans l'état synchronisé, et c'est voulu : il doit survivre à
  // l'hydratation du démarrage pour qu'un renvoi au prochain lancement retire le brouillon.
  var brouillonPublie = meState.brouillonId || null;
  meState.brouillonId = null;
  meClose();
  if (mode === "story") {
    var story = {
      id: "story_" + uid(), authorId: authorId,
      authorName: p.name || state.user.name || "Moi", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
      text: firstText, content: firstText,
      bg: media ? null : bg, media: media || null, mediaType: mediaType || null,
      overlays: overlays, emoji: p.emoji || "✨", passion: p.passion || null, createdAt: Date.now(), fromSupabase: false,
    };
    if (audience) story.audience = audience;
    state.seed.stories = state.seed.stories || [];
    state.seed.stories.unshift(story);
    try { state.seed.users = (state.seed.users || []).filter(function(u) { return u.id !== authorId; }); state.seed.users.push({ id: authorId, name: story.authorName, profileEmoji: story.authorEmoji, avatar: story.authorColor }); } catch(e) {}
    saveState();
    try { renderStories(); } catch(e) {}
    Promise.resolve(_publierStoryAvecVerdict(story)).then(function (ok) {
      // Mentions SEULEMENT si la story est sur le SERVEUR : une story gardée sur
      // l'appareil (pas de compte, SDK absent) ne doit annoncer à personne une
      // story qu'il ne pourra pas ouvrir.
      var serveur = !!window._supaReal && typeof _uidEstUnCompte === "function" && _uidEstUnCompte();
      // ⚠️ MÊME RÈGLE POUR LE BROUILLON : « Story enregistrée sur cet appareil » rend
      // VRAI aussi, mais une story locale ne survit pas au rechargement (`_leanState`
      // n'écrit pas `seed`) — supprimer le brouillon là, c'était perdre le travail.
      if (ok === true && serveur && brouillonPublie) meSupprimerBrouillon(brouillonPublie);
      if (ok !== true || !serveur) return;
      // Compte privé : seuls les abonnés ACCEPTÉS mentionnés sont prévenus.
      // Story « Amis proches » : en plus, seuls les MEMBRES de la liste (relue
      // au serveur) — un compte hors de la liste apprendrait qu'une story existe
      // sans pouvoir l'ouvrir. Une lecture en échec ne prévient personne.
      var proches = story.audience === "proches";
      Promise.all([
        _lireDestinatairesMentions(story.authorId, story.overlays),
        proches ? _lireAmisProchesPourMentions(story.authorId) : null,
      ]).then(function (r) {
        var ids = r[0], liste = r[1];
        if (proches) {
          if (!ids || !liste) return;
          var membres = new Set(liste);
          ids = ids.filter(function (id) { return membres.has(id); });
        }
        if (ids && ids.length && String(story.authorId) === String(MY_UID)) _prevenirMentionsStory(story.overlays, "story", ids);
      }).catch(function () {});
    });
  } else {
    // ── Finition de bobine (lot UI-7 §8) ────────────────────────────────────
    // `meState.details` est renseigné par la feuille légère qui suit l'aperçu
    // (description · passion · couverture · activité). Elle n'existe pas dans
    // tous les chemins (galerie, kill switch du lot) : chaque champ retombe
    // donc sur la valeur historique, jamais sur du vide.
    //   • `image` sert de POSTER de la bobine — `media_url` reste la vidéo,
    //     donc aucune image ne part en base par ce chemin ;
    //   • `eventId` est écrit tel quel par `supaPublishPostWithRetry` (colonne
    //     `event_id`) et c'est lui que `PassioUIV3.eventRefOf` lit pour poser
    //     « Voir l'activité » sur la bobine (lot UI-5).
    var d = meState.details || {};
    var post = {
      id: "reel_" + uid(), authorId: authorId, profileId: state.user.currentProfileId,
      authorName: p.name || state.user.name || "Profil", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
      // Résolue et VALIDÉE plus haut, avant `meClose()`. Le repli était la
      // valeur FANTÔME « autre », absente des 19 identifiants du référentiel :
      // elle faisait rejeter l'insert par la clé étrangère, donc la bobine ne
      // quittait jamais l'appareil.
      passion: _passionBobine, mood: "creation",
      type: (mediaType === "video") ? "video" : "photo", isReel: true,
      image: (mediaType === "photo") ? media : (d.cover || null),
      video: (mediaType === "video") ? media : null,
      text: (d.text || firstText), overlays: overlays,
      createdAt: Date.now(), likes: 0, liked: false, comments: [],
    };
    if (d.eventId) post.eventId = d.eventId;
    if (brouillonPublie) post._brouillonId = brouillonPublie;
    state.userPosts = state.userPosts || [];
    state.userPosts.unshift(post);
    saveState();
    // Publication ASYNCHRONE avec retour honnête : l'ancien code affichait
    // « Bobine publiée ! » sans attendre — en cas d'échec d'upload la bobine
    // n'existait nulle part (base64 purgé au reload) et l'utilisateur n'en
    // savait rien. Ici : envoi en arrière-plan, toast selon le résultat réel,
    // et réessais automatiques tant que l'onglet est ouvert.
    _publishReelWithFeedback(post);
    try { renderFeed(); } catch(e) {}
    setTimeout(function() { try { if (typeof openReels === "function") openReels(); } catch(e) {} }, 80);
    toast("Bobine en cours de publication…");
  }
}

// Envoie une bobine sur Supabase et informe honnêtement l'utilisateur. En cas
// d'échec : la copie locale (base64) reste jouable dans CETTE session, et on
// réessaie automatiquement (retour du réseau + toutes les 45 s, 8 essais max —
// puis au prochain lancement si la vidéo est déjà sur Storage, cf. la file de
// renvoi `_rejouerPublicationsEnAttente`).
function _publishReelWithFeedback(post) {
  if (typeof supaPublishPostWithRetry !== "function") return;
  supaPublishPostWithRetry(post).then(function(ok) {
    if (ok) {
      post._pendingSync = false;
      try { saveState(); } catch (e) {}
      toast("Bobine publiée", "success");
      _prevenirMentionsBobine(post);
      return;
    }
    // Échec de CLASSEMENT : réessayer est inutile, et le dire franchement vaut
    // mieux que huit tentatives silencieuses espacées de 45 s.
    var _msgP = (typeof messageEchecPassion === "function") ? messageEchecPassion() : null;
    if (_msgP) { post._pendingSync = false; try { saveState(); } catch (e) {} toast(_msgP, "warning"); return; }
    post._pendingSync = true;
    toast("Vidéo pas encore envoyée — nouvel essai automatique. Garde l'app ouverte.", "warning");
    _planifierReprisePublications();
  }).catch(function() { post._pendingSync = true; _planifierReprisePublications(); });
}
// ⚠️ FILE DE RENVOI DURABLE DES PUBLICATIONS (CONT-02 / ROB-01, 2026-09-14).
//
// Le défaut : `syncStatus` était posé à "syncing" à la création et n'était
// JAMAIS mis à jour ; après le dernier essai de `supaPublishPostWithRetry`,
// l'échec restait dans la console. La publication vivait sur cet appareil
// seulement (« Post en local »), et rien ne la renvoyait : ni au retour du
// réseau, ni au prochain lancement. Seules les bobines avaient un minuteur, en
// mémoire, perdu au rechargement.
//
// Désormais le point d'écriture central pose le VERDICT sur la publication
// elle-même — persistée par saveState() dans state.userPosts, donc durable :
//   · "synced"  — écrite par le serveur ;
//   · "refusee" — refus DÉFINITIF (passion absente/inconnue, clé étrangère) :
//                 la renvoyer ne changerait rien ;
//   · "offline" — échec transitoire : elle est REJOUÉE au retour du réseau,
//                 toutes les 45 s (8 essais par session) et au prochain
//                 lancement (`_rejouerPublicationsEnAttente`) ;
//   · "perdue"  — média absent de cet appareil (le base64 n'est jamais
//                 persisté, cf. `_leanState`) : on ne peut plus l'envoyer, on
//                 le dit, on ne l'insère surtout pas sans média.
// Seules MES publications (`authorId === MY_UID`, compte réel) sont rejouées :
// un état hydraté d'un autre compte ne publie jamais sous ce compte.
function _verdictPublication(post, ok) {
  if (!post || typeof post !== "object") return;
  if (ok) {
    post.syncStatus = "synced"; post._pendingSync = false;
    // Publiée depuis un brouillon : il a rempli son office, à CE verdict seulement
    // (premier essai ou renvoi). Un refus ou une attente le laissent en place.
    if (post._brouillonId) {
      var _brouillon = post._brouillonId; delete post._brouillonId;
      try { if (typeof meSupprimerBrouillon === "function") meSupprimerBrouillon(_brouillon); } catch (e) {}
    }
  }
  // Refus DÉFINITIF : aucun autre verdict ne viendra. Le brouillon RESTE (le travail
  // n'est pas perdu), seul le lien — désormais sans objet — quitte la publication.
  else if (window._passioEchecPublication) { post.syncStatus = "refusee"; post._pendingSync = false; delete post._brouillonId; }
  else { post.syncStatus = "offline"; post._pendingSync = true; _planifierReprisePublications(); }
  try { saveState(); } catch (e) {}
}
function _publicationRejouable(p) {
  if(p._pmpOwner===MY_UID&&passioMediaProteges.parser(p._pmpReference))return true;
  if (p.type === "photo") return typeof p.image === "string" && p.image.length > 0;
  if (p.type === "video") return typeof p.video === "string" && p.video.length > 0;
  if (p.type === "audio") return typeof p.audio === "string" && p.audio.length > 0;
  return true;
}
// Son média n'existe-t-il encore qu'en mémoire ? `_leanState` retire ces champs quand
// ils portent du base64 : après un rechargement, il n'en reste rien.
function _publicationPorteUnMedia(p) {
  return !!p && [p.image, p.video, p.audio].some(function (v) { return typeof v === "string" && v.indexOf("data:") === 0; });
}
// Lu par pwa-detect.js : un renvoi est prévu pour un média qui disparaîtrait au
// rechargement. Le minuteur borne l'attente : plus aucun après le dernier essai.
window._mediaARenvoyer = function () {
  return !!window._reelRetryTimer && _publicationsEnAttente().some(_publicationPorteUnMedia);
};
function _publicationsEnAttente() {
  if (!window._supaReal || typeof supaPublishPostWithRetry !== "function") return [];
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return [];
  // ⚠️ SESSION EXPIRÉE (UXO-02) : sans jeton, chaque rejeu est un 401 CERTAIN —
  // et une alerte « Action en échec » de plus au pilotage (5 pour 1 clic, mesuré
  // le 2026-09-21). La publication RESTE en attente (« offline », rien n'est
  // perdu) ; elle repart au rechargement qui suit la reconnexion.
  if (typeof sessionExpiree === "function" && sessionExpiree()) return [];
  return (state.userPosts || []).filter(function (p) {
    return p && (p.syncStatus === "offline" || p._pendingSync === true) && p.authorId === MY_UID;
  });
}
async function _rejouerPublicationsEnAttente() {
  window._reelRetryTimer = null;
  var pending = _publicationsEnAttente();
  if (!pending.length) { window._reelRetryCount = 0; return 0; }
  window._reelRetryCount = (window._reelRetryCount || 0) + 1;
  var envoyees = 0;
  for (var i = 0; i < pending.length; i++) {
    var p = pending[i];
    if (!_publicationRejouable(p)) {
      p.syncStatus = "perdue"; p._pendingSync = false;
      delete p._brouillonId;   // le brouillon, lui, reste : c'est tout ce qu'il reste de ce travail
      try { saveState(); } catch (e) {}
      toast("⚠️ Une publication n'a pas pu être envoyée : son média n'est plus sur cet appareil — republie-la", "warning");
      try { if (typeof diagLog === "function") diagLog("publication perdue " + p.id); } catch (e) {}
      continue;
    }
    var ok = false;
    try { ok = await supaPublishPostWithRetry(p); } catch (e) { ok = false; }
    if (ok) {
      envoyees++;
      toast(p.isReel ? "Bobine publiée" : "Publication envoyée", "success");
      if (p.isReel) _prevenirMentionsBobine(p);
      try { renderFeed(); } catch (e) {}
    }
  }
  return envoyees;
}
function _planifierReprisePublications() {
  window._reelRetryCount = (window._reelRetryCount || 0);
  if (window._reelRetryTimer || window._reelRetryCount >= 8) return;
  // Même garde que `_publicationsEnAttente` : pas de minuteur pour un rejeu
  // qu'on sait refusé. La sonde 401 (app-02) pose le mode ; « online » ne le lève pas.
  if (typeof sessionExpiree === "function" && sessionExpiree()) return;
  window._reelRetryTimer = setTimeout(_rejouerPublicationsEnAttente, 45000);
  if (!window._reelRetryOnline) {
    window._reelRetryOnline = true;
    window.addEventListener("online", function() {
      clearTimeout(window._reelRetryTimer); window._reelRetryTimer = null;
      window._reelRetryCount = 0;
      _rejouerPublicationsEnAttente();
    });
  }
}
// Au lancement : ce qui n'est pas parti la dernière fois repart maintenant. Une
// publication encore "syncing" mais ANTÉRIEURE à ce chargement de page ne peut
// plus être en cours (l'application a été fermée pendant l'envoi) : elle passe
// en attente. Celles de cette session gardent leur envoi en cours — les rejouer
// doublerait l'upload.
function _requalifierEnvoisInterrompus() {
  var debutPage = (window.performance && performance.timeOrigin) || Date.now();
  var n = 0;
  (state.userPosts || []).forEach(function (p) {
    if (p && p.syncStatus === "syncing" && p.authorId === MY_UID && Number(p.createdAt) < debutPage) { p.syncStatus = "offline"; n++; }
  });
  if (n) { try { saveState(); } catch (e) {} }
  return n;
}
if (!window._reprisePublicationsArmee) {
  window._reprisePublicationsArmee = true;
  try { setTimeout(function () { try { _requalifierEnvoisInterrompus(); } catch (e) {} _rejouerPublicationsEnAttente(); }, 6000); } catch (e) {}
}

// Viewer groupé (Instagram) : un groupe = un auteur ; storyItemIdx = index de la
// story DANS le groupe courant.
let storyGroups = [];
let storyGroupIdx = 0;
let storyItemIdx = 0;
let storyTimer = null;
const STORY_DURATION = 4500;

// Ouvre le viewer sur toutes les stories d'un auteur, à la suite.
function openStoryGroup(authorId) {
  storyGroups = buildStoryGroups();
  const gi = storyGroups.findIndex(g => String(g.authorId) === String(authorId));
  // ⚠️ ÉCHOUER FERMÉ. Cette ligne faisait `if (gi < 0) gi = 0` : un auteur
  // introuvable — un compte qu'on vient de bloquer, une story expirée — ouvrait
  // le groupe n° 0, c'est-à-dire les stories de QUELQU'UN D'AUTRE. Filtrer le
  // rail sans corriger ça aurait remplacé une fuite par un mensonge. Même piège
  // que `openReels()`, qui montre la première bobine quand l'id est absent.
  if (gi < 0) return;
  // Instagram : on reprend à la PREMIÈRE story non vue du groupe (au début si tout est vu).
  const seen = (state.user && state.user.seenStories) || [];
  const g = storyGroups[gi];
  let ii = g ? g.stories.findIndex(s => !seen.includes(s.id)) : 0;
  if (ii < 0) ii = 0;
  openStoryViewerAt(gi, ii);
}

function openStoryViewerAt(groupIdx, itemIdx) {
  // Débloquer l'audio (iPhone) SEULEMENT s'il y a une musique à lire : sinon une
  // lecture de plus, inutile — et comptée comme telle en mode économe.
  try {
    var _avecMusique = (storyGroups || []).some(function (g) { return (g && g.stories || []).some(function (st) {
      return Array.isArray(st && st.overlays) && st.overlays.some(function (o) { return o && o.type === "musique"; }); }); });
    if (_avecMusique) storyMusiqueDebloquer();
  } catch (e) {}
  if (!storyGroups.length) storyGroups = buildStoryGroups();
  if (!storyGroups.length) return;
  // Ajouter à l'historique pour que le bouton back fonctionne
  pushOverlayHistory("story", "#story");
  storyGroupIdx = Math.max(0, Math.min(groupIdx, storyGroups.length - 1));
  storyItemIdx = itemIdx || 0;
  if (window.PassioFirstRun) window.PassioFirstRun.fermerBulle();
  $("#storyViewer").classList.add("active");
  playCurrentStory();
}

// Compat : ancien appel par index plat dans state.seed.stories → ouvre le groupe.
function openStoryViewer(idx) {
  const stories = state.seed.stories || [];
  const target = stories[idx];
  if (!target) return;
  openStoryGroup(target.authorId);
}

// HTML des overlays (texte/emoji/GIF positionnés) pour les viewers story & bobine.
// Fond d'une story : un indice de STORY_BGS porté par l'overlay `bg` (seule
// forme qui voyage), sinon le `bg` local (composeur de cet appareil).
function _storyFondCss(s) {
  if (!s) return "var(--grad-hero)";
  if (s.media) return "#000";
  var o = (Array.isArray(s.overlays) ? s.overlays : []).find(function (x) { return x && x.type === "bg"; });
  var i = o ? Number(o.i) : NaN;
  if (Number.isInteger(i) && i >= 0 && i < STORY_BGS.length) return STORY_BGS[i];
  return (typeof s.bg === "string" && s.bg) ? _cssColor(s.bg) : "var(--grad-hero)";
}
// Dessin d'une story d'un AUTRE compte : seuls des nombres bornés et une couleur
// passée par `_cssColor` entrent dans le SVG.
function _storyDessinHtml(o) {
  var nb = function (v, d) { var n = Number(v); return Number.isFinite(n) ? n : d; };
  var traits = Array.isArray(o && o.traits) ? o.traits.slice(0, 60) : [];
  // Plafond TOTAL, le même que l'éditeur : une ligne forgée ne peut pas peser
  // 72 000 nombres sur chaque bobine du fil.
  var reste = 6000;
  var corps = traits.map(function (t) {
    if (reste <= 0) return "";
    var p = (t && Array.isArray(t.p)) ? t.p.slice(0, Math.min(1200, reste)) : [];
    reste -= p.length;
    var pts = [];
    for (var k = 0; k + 1 < p.length; k += 2) {
      var x = Math.round(nb(p[k], NaN)), y = Math.round(nb(p[k + 1], NaN));
      if (!Number.isFinite(x) || !Number.isFinite(y)) return "";
      pts.push(Math.max(0, Math.min(1000, x)) + "," + Math.max(0, Math.min(1000, y)));
    }
    if (!pts.length) return "";
    if (pts.length === 1) pts.push(pts[0]);
    var w = Math.max(1, Math.min(40, nb(t.w, 8)));
    return '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + _cssColor(t.c || "#ffffff") + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  }).join("");
  return corps ? '<svg class="story-ov-dessin" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">' + corps + '</svg>' : "";
}
// Taille maximale d'un sticker, dans l'éditeur comme dans les lecteurs. ⚠️ Le SONDAGE est borné
// plus bas (red team du 2026-11-27) : agrandi à toute la scène, chacune de ses deux réponses couvrait
// la moitié de l'écran — un toucher pour mettre la vidéo en pause devenait un vote, que l'auteur lit
// nominativement. À 1,6, la carte occupe au plus une bande de l'écran.
var ME_ECHELLE_MAX = 5, ME_SONDAGE_ECHELLE_MAX = 1.6;
function meEchelleMax(o) { return o && o.type === "sondage" ? ME_SONDAGE_ECHELLE_MAX : ME_ECHELLE_MAX; }
// `opts.story` : appelé par le lecteur de STORY ; `opts.bobine` : par le lecteur
// de BOBINES (`renderReelHTML`, app-05). Le sticker Question n'est rendu que par
// ces deux lecteurs, qui savent à qui va la réponse (la story active, ou la
// bobine dont la carte porte `data-post-id`). Le Sondage de même (2026-11-27) :
// le vote va à la story active, ou à la bobine de la carte.
function _storyOverlaysHtml(overlays, opts) {
  var dansStory = !!(opts && opts.story);
  var dansBobine = !!(opts && opts.bobine);
  var sondageRendu = false; // un seul sondage rendu : un seul vote par story (ou par bobine) en base
  // ⚠️ `overlays` arrive TEL QUEL d'une story Supabase (app-08 : `overlays:
  // r.overlays`), donc d'un autre compte : position, échelle, rotation, taille et
  // couleur atterrissaient brutes dans un attribut style. Un `"` dans o.x fermait
  // l'attribut. On force le type numérique (jamais une chaîne) et on passe la
  // couleur par _cssColor.
  var _nb = function(v, parDefaut) { var n = Number(v); return Number.isFinite(n) ? n : parDefaut; };
  return (overlays || []).map(function(o) {
    // Échelle BORNÉE à ce que l'éditeur permet (`meEchelleMax`) : une valeur forgée ne fait pas
    // d'un sticker un voile sur toute la story ou la bobine.
    var s = Math.max(0.3, Math.min(meEchelleMax(o), _nb(o.scale, 1))), r = _nb(o.rot, 0);
    var tr = "transform:translate(-50%,-50%) scale(" + s + ") rotate(" + r + "deg);";
    var pos = "left:" + _nb(o.x, 50) + "%;top:" + _nb(o.y, 50) + "%;" + tr;
    if (o.type === "text") {
      var st = _storyTexteStyles(o);
      var interieur = escapeHtml(o.text || "");
      if (st.fond) interieur = '<span class="story-txt-fond" style="background:' + st.fond + ';">' + interieur + '</span>';
      var taille = Math.max(10, Math.min(96, _nb(o.size, 26)));
      return '<div class="story-ov" style="' + pos + 'color:' + st.texte + ';font-size:' + taille + 'px;font-weight:' + st.graisse + ';font-family:' + st.famille + ';' + (st.ombre ? 'text-shadow:' + st.ombre + ';' : '') + 'text-align:' + st.align + ';">' + interieur + '</div>';
    }
    if (o.type === "dessin") return _storyDessinHtml(o);
    if (o.type === "evenement" && ME_ID_STICKER.test(String(o.eid || ""))) {
      return '<button type="button" class="story-ov story-sticker st-evt" style="' + pos + '" data-evt="' + escapeHtml(o.eid) + '"><b>📍 ' + escapeHtml(String(o.titre || "Activité").slice(0, 80)) + '</b>' + (o.quand ? '<span>' + escapeHtml(String(o.quand).slice(0, 40)) + '</span>' : '') + '</button>';
    }
    if (o.type === "mention" && ME_ID_STICKER.test(String(o.uid || ""))) {
      // Le nom affiché est celui du COMPTE quand on le connaît : un « @Alice »
      // forgé ne peut pas ouvrir le profil de Bob sous le nom d'Alice.
      var connu = (typeof userById === "function") ? userById(o.uid) : null;
      var nomAff = (connu && connu.id === o.uid && connu.name) ? connu.name : String(o.nom || "");
      return '<button type="button" class="story-ov story-sticker st-mention" style="' + pos + '" data-uid="' + escapeHtml(o.uid) + '">@' + escapeHtml(nomAff.slice(0, 40)) + '</button>';
    }
    if (o.type === "musique" && dansStory) {
      if (!musiqueSourceSure(o.src)) return "";
      return '<button type="button" class="story-ov story-sticker st-musique" style="' + pos + '"><b>🎵 ' + escapeHtml(String(o.titre || "").slice(0, 80)) + '</b><span>' + escapeHtml(String(o.artiste || "").slice(0, 60)) + '</span></button>';
    }
    if (o.type === "compte") {
      var fin = Number(o.fin), lien = ME_ID_STICKER.test(String(o.eid || ""));
      if (!Number.isFinite(fin)) return "";
      var corpsC = '<b>⏳ ' + escapeHtml(String(o.titre || "").slice(0, 60)) + '</b><span>' + escapeHtml(storyCompteTexte(fin)) + '</span>';
      return lien
        ? '<button type="button" class="story-ov story-sticker st-compte" style="' + pos + '" data-evt="' + escapeHtml(o.eid) + '" data-fin="' + Math.round(fin) + '">' + corpsC + '</button>'
        : '<div class="story-ov story-sticker st-compte" style="' + pos + '" data-fin="' + Math.round(fin) + '">' + corpsC + '</div>';
    }
    if (o.type === "sondage" && (dansStory || dansBobine) && !sondageRendu) {
      sondageRendu = true;
      var sq = String(o.q || "").slice(0, 120);
      var opt = function (c, lib) { return '<button type="button" class="st-sd-opt" data-choix="' + c + '" aria-pressed="false"><span class="st-sd-lib">' + escapeHtml(String(lib || (c ? "Non" : "Oui")).slice(0, 30)) + '</span><span class="st-sd-pct"></span></button>'; };
      // Espace INSÉCABLE devant « ? » et « ! » (après l'échappement : seul un espace est remplacé) —
      // sans elle, le point d'interrogation d'une question partait seul à la ligne.
      var sqHtml = escapeHtml(sq).replace(/ ([?!])/g, "\u00a0$1");
      return '<div class="story-ov story-sticker st-sondage" style="' + pos + '"><b>' + sqHtml + '</b>' + opt(0, o.a) + opt(1, o.b) + '<span class="st-sd-total"></span></div>';
    }
    if (o.type === "question" && (dansStory || dansBobine)) {
      var qv = String(o.q || "").slice(0, 120);
      return '<div class="story-ov story-sticker st-question" style="' + pos + '" data-q="' + escapeHtml(qv) + '"><b>' + escapeHtml(qv) + '</b><button type="button" class="st-q-rep">Écris ta réponse…</button></div>';
    }
    if (o.type === "emoji") {
      return '<div class="story-ov emoji" style="' + pos + 'font-size:' + _nb(o.size, 52) + 'px;">' + escapeHtml(o.emoji || "") + '</div>';
    }
    if (o.type === "gif") {
      return '<div class="story-ov gif" style="' + pos + '"><img ' + passioMediaProteges.attributImage(o.url || "") + '="' + safeUrlAttr(o.url || "") + '" alt="GIF"/></div>';
    }
    return "";
  }).join("");
}

function playCurrentStory() {
  clearInterval(storyTimer);
  const group = storyGroups[storyGroupIdx];
  if (!group) return closeStoryViewer();
  const stories = group.stories;
  if (!stories[storyItemIdx]) return closeStoryViewer();
  const s = passioMediaProteges.contextualiser(stories[storyItemIdx],{type:"stories",id:stories[storyItemIdx].id});
  // Priorité aux infos embarquées dans la story (Supabase), sinon fallback userById
  const uLocal = userById(s.authorId);
  const u = {
    name: s.authorName || uLocal?.name || "Passionné",
    avatar: s.authorColor || uLocal?.avatar || "#8b5cf6",
    profileEmoji: s.authorEmoji || uLocal?.profileEmoji || "✨",
  };

  // LOT-14 (BOB-C17) : la photo de profil quand elle existe, l'emoji sinon.
  const _photoStory = (typeof _userPhoto === "function") ? _userPhoto(uLocal) : null;
  $("#storyAvatar").style.background = _photoStory ? avatarBg({ photoUrl: _photoStory, avatar: u.avatar }) : u.avatar;
  $("#storyAvatar").textContent = _photoStory ? "" : (u.profileEmoji || u.name[0] || "?");
  $("#storyAvatar").style.cursor = "pointer";
  $("#storyAvatar").onclick = function(e) { e.stopPropagation(); closeStoryViewer({ versAutreEcran: true }); openUserProfile(s.authorId); };
  $("#storyAuthor").textContent = u.name;
  $("#storyAuthor").style.cursor = "pointer";
  $("#storyAuthor").onclick = function(e) { e.stopPropagation(); closeStoryViewer({ versAutreEcran: true }); openUserProfile(s.authorId); };
  $("#storyTime").textContent = fmtTime(s.createdAt);
  // ⚠️ UNE STORY A ENFIN UNE PORTE DE SIGNALEMENT (chantier 5, 2026-09-14) :
  // MOD-02 avait ouvert celle des publications, les stories n'en avaient aucune.
  // Sur la story d'un compte réel autre que moi ; rendu DOM (jamais d'onclick
  // inline avec un identifiant d'autrui — règle MSG-02).
  try {
    var _hdr = document.querySelector("#storyViewer .story-viewer-header");
    ["storyReportBtn", "storyOptionsBtn"].forEach(function (_id) { var _old = document.getElementById(_id); if (_old) _old.remove(); });
    var _reel = typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && s.authorId && s.authorId !== MY_UID && !/^u_/.test(String(s.authorId));
    // LOT-14 (BOB-C21) : MA story a son « ⋯ » : la supprimer.
    var _mienne = s.authorId && (s.authorId === MY_UID || s.authorId === "me");
    if (_hdr && _mienne) {
      var _b2 = document.createElement("button");
      _b2.id = "storyOptionsBtn"; _b2.type = "button"; _b2.className = "story-more-btn"; _b2.setAttribute("aria-label", "Options de ma story");
      _b2.textContent = "⋯";
      _b2.addEventListener("click", function (e) {
        e.stopPropagation();
        window._storyEnPause = true;
        var _actsUne = (typeof _storyActionsUne === "function") ? _storyActionsUne(s) : [];
        ouvrirFeuilleConfirmation({ titre: "Ta story", actions: _actsUne.concat([{ id: "supprimer", libelle: "Supprimer cette story", danger: true, agir: function () { supprimerMaStory(s.id); } }]), surAnnuler: function () { window._storyEnPause = false; } });
      });
      _hdr.insertBefore(_b2, _hdr.querySelector(".story-viewer-close"));
    }
    if (_hdr && _reel) {
      var _btn = document.createElement("button");
      _btn.id = "storyReportBtn"; _btn.type = "button"; _btn.setAttribute("aria-label", "Signaler cette story");
      _btn.textContent = "⋯"; _btn.className = "story-more-btn";
      _btn.addEventListener("click", function (e) { e.stopPropagation(); openModal('<div class="modal-handle"></div><div class="modal-title">Cette story</div><button class="btn ghost block" id="storyReportGo">🚩 Signaler cette story</button>'); var go = document.getElementById("storyReportGo"); if (go) go.addEventListener("click", function () { closeModal(); reportStory(s.id); }); });
      _hdr.insertBefore(_btn, _hdr.querySelector(".story-viewer-close"));
    }
    _barreReponseStory(s, u.name, _reel);
  } catch (e) {}
  try { _storyPastilleProches(s); } catch (e) {}

  const card = $("#storyCard");
  card.style.background = _storyFondCss(s);

  // Couche média (photo/vidéo) si présente
  const mediaLayer = document.getElementById("storyMedia");
  if (mediaLayer) { mediaLayer.className = "story-media-layer"; var _fc = storyFiltreClasse(s.overlays); if (_fc) mediaLayer.classList.add(_fc); }
  const oldSoundBtn = document.getElementById("storySoundBtn"); if (oldSoundBtn) oldSoundBtn.remove();
  const oldPlayBtn = card.querySelector('[data-video-public-play]'); if (oldPlayBtn) oldPlayBtn.remove();
  let storyVideo = null;
  if (mediaLayer) {
    mediaLayer.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
    if (s.media && s.mediaType === "video") {
      // Vidéo construite en DOM (muted en PROPRIÉTÉ — l'attribut via innerHTML
      // n'est pas répercuté → autoplay refusé, cf. meSetMedia) + bouton 🔊 :
      // une story vidéo a du SON, il doit être activable (choix mémorisé session).
      mediaLayer.innerHTML = "";
      const sv = document.createElement("video");
      sv.loop = true; sv.playsInline = true; sv.preload = "none";
      sv.muted = !window._storySoundOn; sv.defaultMuted = sv.muted;
      sv.setAttribute("playsinline", ""); sv.setAttribute("webkit-playsinline", "");
      sv.setAttribute("data-video-public-src", passioMediaProteges.route(s.media,{type:"stories",id:s.id}));
      mediaLayer.appendChild(sv);
      storyVideo = sv;
      card.insertAdjacentHTML("beforeend", boutonVideoPubliqueHTML());
      const sb = document.createElement("button");
      sb.type = "button"; sb.id = "storySoundBtn"; sb.className = "story-sound-btn";
      sb.setAttribute("aria-label", "Activer ou couper le son");
      sb.textContent = window._storySoundOn ? "🔊" : "🔇";
      sb.onclick = function(e) {
        e.stopPropagation();
        window._storySoundOn = !window._storySoundOn;
        sv.muted = !window._storySoundOn; sv.defaultMuted = sv.muted;
        sb.textContent = window._storySoundOn ? "🔊" : "🔇";
        if (sv.paused) lancerVideoPublique(sv, true);
      };
      card.appendChild(sb);
      lancerVideoPublique(sv, false);
    } else if (s.media) {
      mediaLayer.innerHTML = `<img ${passioMediaProteges.attributImage(s.media)}="${safeUrlAttr(s.media)}" alt="" onerror="this.style.display='none'"/>`;
    } else { mediaLayer.innerHTML = ""; }
  }

  // Overlays (texte/emoji/GIF positionnés). Si présents, ils remplacent le texte centré.
  const ovLayer = document.getElementById("storyOverlays");
  const overlays = Array.isArray(s.overlays) ? s.overlays : [];
  if (ovLayer) ovLayer.innerHTML = _storyOverlaysHtml(overlays, { story: true });
  try { if (overlays.some(function (o) { return o && o.type === "sondage"; })) _storySondagePeindre(s); } catch (e) {}
  try { _storyMusiqueJouer(s); } catch (e) {}

  if (overlays.length) {
    $("#storyContent").innerHTML = "";
  } else {
    $("#storyContent").innerHTML = `<div style="font-size:22px;font-weight:800;line-height:1.25;white-space:pre-line;color:#ffffff;text-shadow:0 2px 10px rgba(0,0,0,0.25);">${escapeHtml(masquerInterdits(s.text || s.content || ""))}</div>`;
  }

  // Progress bars
  const row = $("#storyProgressRow");
  row.innerHTML = stories.map((_, i) => `
    <div class="story-progress ${i < storyItemIdx ? "done" : ""}">
      <div class="story-progress-bar" id="sp-${i}" style="width:${i < storyItemIdx ? "100%" : "0"};"></div>
    </div>
  `).join("");

  // Mark as seen — et MAJ immédiate des anneaux de la barre (gris dès la lecture,
  // pas seulement à la fermeture du viewer). Liste bornée (stories = 24 h de vie).
  // Poussé aussi dans story_views (Supabase) pour synchroniser les anneaux
  // vus/non-vus entre les appareils du compte.
  if (!state.user.seenStories.includes(s.id)) {
    state.user.seenStories.push(s.id);
    if (state.user.seenStories.length > 600) state.user.seenStories = state.user.seenStories.slice(-500);
    saveState();
    try { renderStories(); } catch (e) {}
    try { if (typeof supaMarkStoryView === "function") supaMarkStoryView(s.id); } catch (e) {}
  }

  _storyPrecharger();

  // Animate current bar
  const bar = document.getElementById("sp-" + storyItemIdx);
  if (bar) {
    let ecoule = 0, dernierTour = Date.now(), derniereT = 0, vueEntiere = false;
    storyTimer = setInterval(() => {
      const maintenant = Date.now(), pas = maintenant - dernierTour;
      dernierTour = maintenant;
      // En mode économe/manuel, on attend le geste : la story ne disparaît pas
      // avant d'avoir été regardée. Une page masquée ne consomme pas les stories.
      // Une feuille ouverte par-dessus (partage, signalement, porte de compte)
      // met la story en pause ; elle reprend à la fermeture.
      const _enPause = document.hidden || window._storyEnPause
          || !!document.querySelector("#modalBackdrop.active, #feuilleConfirmation");
      try { _storyMusiqueSuivrePause(_enPause); } catch (_e) {}
      if (_enPause || (storyVideo && storyVideo.paused)) return;
      // Une story VIDÉO dure le temps de sa vidéo (bornée à 60 s), et sa barre
      // suit la LECTURE réelle : ni l'attente des métadonnées ni un temps de mise
      // en mémoire ne comptent (réseau lent), et la fin se lit au retour en
      // arrière de la boucle, jamais à l'horloge.
      let p;
      if (storyVideo) {
        if (storyVideo.readyState < 3 || !isFinite(storyVideo.duration) || !(storyVideo.duration > 0)) return;
        const d = Math.min(60, storyVideo.duration);
        const t = storyVideo.currentTime;
        if (t + 0.5 < derniereT) vueEntiere = true;
        derniereT = t;
        p = vueEntiere || t >= d - 0.15 ? 100 : Math.min(100, (t / d) * 100);
      } else {
        ecoule += pas;
        p = Math.min(100, (ecoule / STORY_DURATION) * 100);
      }
      bar.style.width = p + "%";
      if (p >= 100) {
        clearInterval(storyTimer);
        storyNext();
      }
    }, 80);
  }
}

// LOT-14 (audit UX/UI du 2026-11-10, BOB-C07) : MAINTENIR met en pause, et le
// relâchement ne navigue pas ; un toucher bref avance ou recule. Clavier : Échap
// ferme, ← → naviguent, Espace met en pause.
const STORY_MAINTIEN_MS = 300;
// Un commentaire en cours de saisie ne se perd pas d'un toucher sur la story.
function _storyBrouillonEnCours() {
  var champSaisi = document.querySelector("#storyReplyBar .story-reply-input");
  return !!(champSaisi && champSaisi.value && champSaisi.value.trim());
}
function storyTap(sens) {
  if (window._storyClicIgnore) { window._storyClicIgnore = false; return; }
  if (_storyBrouillonEnCours()) return;
  if (sens === "prev") storyPrev(); else storyNext();
}
(function _brancherMaintienStory() {
  // Gestes (2026-11-14, façon Instagram) : maintenir = pause et l'interface
  // s'efface ; balayer vers le BAS ferme ; balayer à GAUCHE / à DROITE passe à
  // l'auteur suivant / précédent. Un geste ne compte jamais comme un toucher
  // bref (`_storyClicIgnore`).
  var debut = 0, x0 = 0, y0 = 0, glisse = false, minuteurMaintien = null;
  var SEUIL_GLISSE = 12, SEUIL_FERMER = 90, SEUIL_AUTEUR = 60;
  var carteDe = function () { return document.getElementById("storyCard"); };
  var viewer = function () { return document.getElementById("storyViewer"); };
  document.addEventListener("pointerdown", function (e) {
    var carte = carteDe();
    if (!carte || !carte.contains(e.target) || e.target.closest("button")) return;
    debut = Date.now(); x0 = e.clientX; y0 = e.clientY; glisse = false;
    window._storyEnPause = true;
    clearTimeout(minuteurMaintien);
    minuteurMaintien = setTimeout(function () { var v = viewer(); if (debut && !glisse && v) v.classList.add("story-maintenu"); }, 250);
  }, true);
  document.addEventListener("pointermove", function (e) {
    if (!debut) return;
    var dx = e.clientX - x0, dy = e.clientY - y0;
    if (!glisse && Math.abs(dx) < SEUIL_GLISSE && Math.abs(dy) < SEUIL_GLISSE) return;
    glisse = true;
    var carte = carteDe();
    if (!carte) return;
    if (dy > 0 && dy > Math.abs(dx)) {
      carte.style.transform = "translateY(" + dy + "px) scale(" + Math.max(0.85, 1 - dy / 1600) + ")";
      carte.style.opacity = String(Math.max(0.4, 1 - dy / 600));
    } else if (Math.abs(dx) > Math.abs(dy)) {
      carte.style.transform = "translateX(" + (dx * 0.5) + "px)";
    }
  }, true);
  var relacher = function (e) {
    if (!debut) return;
    clearTimeout(minuteurMaintien);
    var v = viewer(); if (v) v.classList.remove("story-maintenu");
    var carte = carteDe();
    if (carte) { carte.style.transform = ""; carte.style.opacity = ""; }
    var dx = e && typeof e.clientX === "number" ? e.clientX - x0 : 0;
    var dy = e && typeof e.clientY === "number" ? e.clientY - y0 : 0;
    var annule = e && e.type === "pointercancel";
    window._storyClicIgnore = glisse || (Date.now() - debut) >= STORY_MAINTIEN_MS;
    // Le clic qui suit un relâchement part dans la même rafale ; s'il ne vient
    // pas (un balayage tactile n'en produit pas), le drapeau ne doit pas avaler
    // le PROCHAIN toucher.
    if (window._storyClicIgnore) setTimeout(function () { window._storyClicIgnore = false; }, 400);
    debut = 0;
    var brouillon = _storyBrouillonEnCours();
    if (!brouillon) window._storyEnPause = false;
    if (brouillon) return;
    if (!glisse || annule || !v || !v.classList.contains("active")) return;
    if (dy > SEUIL_FERMER && dy > Math.abs(dx)) { closeStoryViewer(); return; }
    if (Math.abs(dx) > SEUIL_AUTEUR && Math.abs(dx) > Math.abs(dy)) storyGroupeVoisin(dx < 0 ? +1 : -1);
  };
  document.addEventListener("pointerup", relacher, true);
  document.addEventListener("pointercancel", relacher, true);
  document.addEventListener("keydown", function (e) {
    var sv = document.getElementById("storyViewer");
    if (!sv || !sv.classList.contains("active")) return;
    if (document.querySelector("#modalBackdrop.active, #feuilleConfirmation")) return;
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "Escape") { e.preventDefault(); closeStoryViewer(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); storyNext(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); storyPrev(); }
    else if (e.key === " ") { e.preventDefault(); window._storyEnPause = !window._storyEnPause; }
  });
})();

// LOT-14 (BOB-C21) : supprimer MA story — la base d'abord (`{ error }` lu, zéro
// ligne = refus), puis l'état local et le rail. Une story locale (sans compte)
// part seulement de l'appareil.
async function supprimerMaStory(id) {
  var s = (state.seed.stories || []).find(function (x) { return x && x.id === id; });
  if (!s) return false;
  if (s.fromSupabase && typeof supa !== "undefined" && supa && window._supaReal) {
    try {
      var r = await supa.from("stories").delete().eq("id", id).eq("author_id", MY_UID).select("id");
      if (r.error || !r.data || !r.data.length) { toast("Suppression impossible — réessaie.", "warning"); window._storyEnPause = false; return false; }
    } catch (e) { toast("Suppression impossible — réessaie.", "warning"); window._storyEnPause = false; return false; }
  }
  state.seed.stories = (state.seed.stories || []).filter(function (x) { return x && x.id !== id; });
  try { saveState(); } catch (e) {}
  window._storyEnPause = false;
  closeStoryViewer();
  toast("Story supprimée", "success");
  return true;
}

function _estMonGroupeStory(g) {
  return !!g && (String(g.authorId) === String(MY_UID) || g.authorId === "me");
}
// Le groupe voisin dans le sens donné ; mon propre groupe est sauté, sauf si
// c'est lui que je regarde.
function _groupeStoryVoisin(depuis, sens) {
  var monTour = _estMonGroupeStory(storyGroups[depuis]);
  for (var i = depuis + sens; i >= 0 && i < storyGroups.length; i += sens) {
    if (!monTour && _estMonGroupeStory(storyGroups[i])) continue;
    return i;
  }
  return -1;
}

function storyNext() {
  clearInterval(storyTimer);
  const group = storyGroups[storyGroupIdx];
  if (!group) { closeStoryViewer(); return; }
  // Story suivante du même auteur…
  if (storyItemIdx < group.stories.length - 1) {
    storyItemIdx++;
    playCurrentStory();
    return;
  }
  // …sinon on passe à l'auteur suivant — jamais à MOI quand je parcours les
  // stories des autres (LOT-14, BOB-C21)…
  var suivant = _groupeStoryVoisin(storyGroupIdx, +1);
  if (suivant > -1) {
    storyGroupIdx = suivant;
    storyItemIdx = 0;
    playCurrentStory();
    return;
  }
  // …sinon fin.
  closeStoryViewer();
}

function storyPrev() {
  clearInterval(storyTimer);
  // Story précédente du même auteur…
  if (storyItemIdx > 0) {
    storyItemIdx--;
    playCurrentStory();
    return;
  }
  // …sinon dernière story de l'auteur précédent…
  var precedent = _groupeStoryVoisin(storyGroupIdx, -1);
  if (precedent > -1) {
    storyGroupIdx = precedent;
    const g = storyGroups[storyGroupIdx];
    storyItemIdx = g ? Math.max(0, g.stories.length - 1) : 0;
    playCurrentStory();
    return;
  }
  // …sinon on ferme.
  closeStoryViewer();
}

// ═══ STORY FAÇON INSTAGRAM (2026-11-14) ═══════════════════════════════════
// Sous chaque story, une barre d'actions : « Envoyer un message… », ❤️ et
// partager — plus, champ en main, une rangée de réactions rapides. LOT-49
// (BOB-C09) avait posé la réponse, mais elle QUITTAIT la story et préremplissait
// la conversation ; comme sur Instagram, réponse, réaction et j'aime partent
// maintenant SANS quitter la visionneuse, dans le fil direct avec l'auteur
// (`_envoyerALAuteurStory`) — le seul canal entre deux comptes que la base
// connaît pour une story (aucune table de j'aime de story n'existe : `story_views`
// est en `select_own`). Rien ne part sans un geste : taper « Envoyer », toucher
// une réaction, toucher ❤️.
//   · story d'un COMPTE RÉEL autre que moi, non bloqué : message, réactions, ❤️
//     (le premier j'aime d'une story prévient l'auteur, une seule fois), partager ;
//   · story d'exemple : ❤️ local et partager — aucun message vers un compte
//     qui n'existe pas ;
//   · MA story : « Nouvelle story » et partager ;
//   · compte bloqué : aucune barre.
// Rendu DOM, aucun onclick inline (identifiants d'autrui — règle MSG-02).
var STORY_REACTIONS = ["😂", "😮", "😍", "😢", "👏", "🔥"];
var STORY_COEUR_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.4 2.4h1.8c.8-1.2 2.3-2.4 4.4-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>';
var STORY_BULLE_SVG = '<svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20.5 11.5a8.5 8.5 0 0 1-12.4 7.6L3 20.5l1.4-4.9A8.5 8.5 0 1 1 20.5 11.5z"/></svg>';
var STORY_PARTAGE_SVG = '<svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M22 3 9.2 13.6"/><path d="M22 3 15 21l-4.2-7.8L3 9z"/></svg>';

function _storyAimee(id) {
  var l = (state.user && state.user.likedStories) || [];
  return l.indexOf(id) > -1;
}
function _storyExtrait(s) {
  return String((s && (s.text || s.content)) || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

// Écrit `texte` dans la conversation DIRECTE avec l'auteur de la story, sans
// l'ouvrir. Mêmes garde-fous que la messagerie : visiteur → porte de compte,
// compte bloqué → refus, recherche du fil en panne → on ne devine pas (un fil
// existe peut-être, en créer un second le doublerait chez l'autre). Sans fil,
// un BROUILLON local que `_sendTextToSupa` matérialise au premier envoi
// (`_materialiserConv`, LOT-43).
// Rend "envoye" (parti au serveur), "file" (hors ligne : en file, partira au
// retour du réseau) ou false (rien n'est parti) — l'écran ne dit « envoyé »
// que dans le premier cas (relecture audit-passio du 2026-11-14).
async function _envoyerALAuteurStory(s, nom, texte) {
  try {
    if (!s || !s.authorId || !texte) return false;
    if (window.requireAuthentication && !requireAuthentication("message")) return false;
    // AUTH-06 : l'identité qui ÉCRIT est celle du geste, capturée AVANT tout
    // `await` réseau ; `_sendTextToSupa` refuse si le compte a changé entre-temps.
    var moi = (typeof MY_UID !== "undefined") ? MY_UID : null;
    var auteur = s.authorId;
    if (typeof isBlocked === "function" && isBlocked(auteur)) { toast("Compte bloqué — débloque-le pour lui écrire", "warning"); return false; }
    var trouver = function () {
      var l = getConversations().filter(function (x) { return x && !x.isGroup && x.userId === auteur; });
      return l.find(function (x) { return !x._brouillon; }) || l[0] || null;
    };
    var c = trouver();
    // Un BROUILLON local peut être périmé : l'autre a pu ouvrir le fil depuis.
    // Comme `startDirectMessage`, on demande à la base avant de le matérialiser
    // — sinon un second fil naissait chez l'autre (LOT-43).
    if (!c || c._brouillon) {
      var r = (typeof supa !== "undefined" && supa && window._supaReal) ? await _chercherConvDirecte(auteur) : { id: null, absenceProuvee: true };
      if (!r.id && !r.absenceProuvee) { toast("Pas envoyé — vérifie ta connexion et réessaie.", "warning"); return false; }
      var convs = getConversations();
      c = trouver();
      if (c && c._brouillon && r.id) {
        var deja = convs.find(function (x) { return x && x.id === r.id; });
        if (deja) c = deja; else { c.id = r.id; delete c._brouillon; }
      }
      if (!c) {
        var uLoc = (typeof userById === "function" && userById(auteur)) || {};
        c = { id: r.id || ("conv_" + uid()), userId: auteur, userName: nom || s.authorName || "Passionné", userEmoji: s.authorEmoji || uLoc.profileEmoji || "✨", userColor: s.authorColor || uLoc.avatar || "#8b5cf6", userPhoto: uLoc.photoUrl || null, passion: null, unread: 0, lastAt: Date.now(), messages: [], isGroup: false };
        if (!r.id) c._brouillon = true;
        convs.unshift(c);
        conversationsState = convs;
      }
    }
    if (texte.length > MSG_TEXTE_MAX) texte = texte.slice(0, MSG_TEXTE_MAX);
    var msgId = "msg_" + uid();
    if (!c.messages) c.messages = [];
    c.messages.push({ id: msgId, from: "me", text: texte, at: Date.now(), status: "sending", de: _fileProprietaire() });
    c.lastAt = Date.now();
    saveConversations();
    try { renderMessages(); } catch (_r) {}
    var enLigne = !(navigator && navigator.onLine === false) && !!window._supaReal;
    _sendTextToSupa(c.id, msgId, _withSenderMeta(texte), moi);
    return enLigne ? "envoye" : "file";
  } catch (e) {
    try { diagLog("story_envoi " + (e && e.message)); } catch (_) {}
    toast("Pas envoyé — réessaie.", "warning");
    return false;
  }
}

// Une grande icône qui éclot au centre de la story (j'aime, réaction).
function _storyEclosion(contenu) {
  try {
    var carte = document.getElementById("storyCard");
    if (!carte) return;
    var d = document.createElement("div");
    d.className = "story-eclosion";
    d.setAttribute("aria-hidden", "true");
    if (contenu === "coeur") d.innerHTML = STORY_COEUR_SVG; else d.textContent = contenu;
    carte.appendChild(d);
    setTimeout(function () { d.remove(); }, 900);
  } catch (e) {}
}

function storyBasculerJaime(s, nom, reel) {
  if (!s || !s.id || !state.user) return;
  // Sur un compte réel, le j'aime engage le compte : la porte AVANT de basculer
  // (sinon le cœur restait rouge et l'auteur n'était jamais prévenu).
  if (reel && !_storyAimee(s.id) && window.requireAuthentication && !requireAuthentication("message")) return;
  if (!Array.isArray(state.user.likedStories)) state.user.likedStories = [];
  var l = state.user.likedStories;
  var i = l.indexOf(s.id);
  var aime = i < 0;
  if (aime) { l.push(s.id); if (l.length > 600) state.user.likedStories = l.slice(-500); }
  else l.splice(i, 1);
  try { saveState(); } catch (e) {}
  var b = document.getElementById("storyLikeBtn");
  if (b) { b.classList.toggle("aimee", aime); b.setAttribute("aria-pressed", aime ? "true" : "false"); b.setAttribute("aria-label", aime ? "Je n'aime plus" : "J'aime"); }
  if (aime) {
    _storyEclosion("coeur");
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
    try { if (window.tel && tel.action) tel.action("story_like", { reel: !!reel }); } catch (_t) {}
  }
  if (!reel) return;
  // Table `story_likes` présente : le j'aime s'écrit EN BASE (l'auteur le voit
  // dans l'activité de sa story), aucun message. Refus = l'affichage revient.
  if (storyIxPossible(s)) {
    Promise.resolve(supaStoryAimer(s.id, aime)).then(function (r) {
      if (r && r.ok) return;
      if (r && r.absente) { if (aime) _storyPrevenirParMessage(s, nom); return; }
      _storyNoterJaimeLocal(s.id, !aime);
      var bb = document.getElementById("storyLikeBtn");
      if (bb) { bb.classList.toggle("aimee", !aime); bb.setAttribute("aria-pressed", !aime ? "true" : "false"); }
      toast("J'aime non enregistré — réessaie.", "warning");
    });
    return;
  }
  if (aime) _storyPrevenirParMessage(s, nom);
}

function _storyNoterJaimeLocal(id, oui) {
  if (!state.user) return;
  if (!Array.isArray(state.user.likedStories)) state.user.likedStories = [];
  var l = state.user.likedStories, i = l.indexOf(id);
  if (oui && i < 0) l.push(id);
  if (!oui && i > -1) l.splice(i, 1);
  try { saveState(); } catch (e) {}
}

// Repli sans table `story_likes` : l'auteur n'est prévenu qu'au PREMIER j'aime
// d'une story, par un message direct — défaire et refaire ne l'inonde pas.
function _storyPrevenirParMessage(s, nom) {
  if (!Array.isArray(state.user.storyLikesPrevenus)) state.user.storyLikesPrevenus = [];
  if (state.user.storyLikesPrevenus.indexOf(s.id) > -1 || window._storyLikeEnVol === s.id) return;
  window._storyLikeEnVol = s.id;
  var ex = _storyExtrait(s);
  // « Prévenu » n'est noté que si le message est parti (ou en file) : un envoi
  // refusé laisse le prochain j'aime retenter.
  Promise.resolve(_envoyerALAuteurStory(s, nom, "❤️ J'ai aimé ta story" + (ex ? " « " + ex + " »" : ""))).then(function (ok) {
    window._storyLikeEnVol = null;
    if (!ok) return;
    var lp = state.user.storyLikesPrevenus;
    if (lp.indexOf(s.id) < 0) lp.push(s.id);
    if (lp.length > 600) state.user.storyLikesPrevenus = lp.slice(-500);
    try { saveState(); } catch (e) {}
  });
}

function _storyAnnoncerEnvoi(verdict, phrase) {
  if (verdict === "envoye") toast(phrase, "success");
  else if (verdict === "file") toast("Hors ligne — ça partira au retour du réseau", "info");
}

function storyReagir(s, nom, emoji) {
  if (STORY_REACTIONS.indexOf(emoji) < 0) return;
  _storyEclosion(emoji);
  var ex = _storyExtrait(s);
  Promise.resolve(_envoyerALAuteurStory(s, nom, emoji + " Réaction à ta story" + (ex ? " « " + ex + " »" : ""))).then(function (ok) {
    if (ok) _storyAnnoncerEnvoi(ok, "Réaction envoyée à " + (nom || "l'auteur"));
  });
  try { if (window.tel && tel.action) tel.action("story_reaction", {}); } catch (_t) {}
}

function storyPartager(s, nom, mienne) {
  if (!s) return;
  // Pas de `_storyEnPause` : la feuille ouverte suffit à suspendre la lecture
  // (minuteur de playCurrentStory), et sa fermeture la relance d'elle-même.
  var rawUrl = (typeof lienPartageDe === "function") ? lienPartageDe("user", s.authorId) : location.origin + location.pathname + "#user-" + s.authorId;
  var url = rawUrl;
  try { if (window.tel && tel.shareLink) url = tel.shareLink(rawUrl, "profile", s.authorId, navigator.share ? "native" : "clipboard"); } catch (_t) {}
  var vignette = (s.media && s.mediaType !== "video") ? s.media : "";
  ouvrirFeuillePartage({
    quoi: "story", titre: mienne ? "Ma story" : ("Story de " + (nom || "ce profil")), auteur: nom || "", extrait: _storyExtrait(s), vignette: vignette, url: url,
    message: mienne ? "Regarde ma story sur PASSIO" : ("Regarde la story de " + (nom || "ce profil") + " sur PASSIO"),
    voit: "La personne qui reçoit le lien ouvre le profil dans PASSIO, avec ses stories du moment.",
    idEnvoyer: "_storyPartageEnvoyer",
  });
  try { if (window.tel && tel.action) tel.action("story_partage", {}); } catch (_t) {}
}

// ── Feuilles « Commentaires » et « Activité » (2026-11-14) ─────────────────
// Rendu DOM uniquement : nom, texte et photo d'autrui passent par textContent
// et avatarBg/safeUrl — jamais par innerHTML.
function _storyProfilAffiche(id, profs) {
  if (id && id === MY_UID) {
    var cp = (typeof currentProfile === "function" && currentProfile()) || {};
    // Ma photo de PROFIL vit dans `state.user.general.avatarPhoto` (miroir de
    // `profiles.avatar_url`) : `state.user.photoUrl` n'existe pas, et la feuille
    // « J'aime » montrait l'emoji de la passion active à la place de ma photo
    // (signalé par Benjamin le 2026-12-15). Repli sur la ligne serveur résolue.
    var g = (state.user && state.user.general) || {};
    var srv = (profs && profs[id]) || {};
    var maPhoto = g.avatarPhoto || srv.avatar_url || null;
    return { nom: cp.name || g.username || "Moi", emoji: cp.emoji || "✨", couleur: cp.color || "#7c3aed", photo: maPhoto };
  }
  var p = (profs && profs[id]) || {};
  var u = (typeof userById === "function" && userById(id)) || {};
  return { nom: p.username || u.name || "Passionné", emoji: p.emoji || u.profileEmoji || "✨", couleur: p.color || u.avatar || "#8b5cf6", photo: p.avatar_url || u.photoUrl || null };
}
function _storyAvatarEl(pr) {
  var a = document.createElement("div");
  a.className = "avatar sm story-feuille-avatar";
  try { a.style.background = pr.photo && typeof avatarBg === "function" ? avatarBg({ photoUrl: pr.photo, avatar: pr.couleur }) : pr.couleur; } catch (e) { a.style.background = pr.couleur; }
  if (!pr.photo) a.textContent = pr.emoji || "✨";
  return a;
}
function _storyLigneProfil(id, profs, droite) {
  var pr = _storyProfilAffiche(id, profs);
  var ligne = document.createElement("div");
  ligne.className = "story-feuille-ligne";
  ligne.appendChild(_storyAvatarEl(pr));
  var nomEl = document.createElement("button");
  nomEl.type = "button";
  nomEl.className = "story-feuille-nom";
  nomEl.textContent = pr.nom;
  nomEl.addEventListener("click", function () { try { closeModal(); closeStoryViewer({ versAutreEcran: true }); openUserProfile(id); } catch (e) {} });
  ligne.appendChild(nomEl);
  if (droite) ligne.appendChild(droite);
  return ligne;
}

function ouvrirCommentairesStory(s, nom) {
  if (!s) return;
  openModal('<div class="modal-handle"></div><div class="modal-title">Commentaires</div>'
    + '<div id="storyComList" class="story-com-list" aria-live="polite"><div class="story-com-vide">Chargement…</div></div>'
    + '<form id="storyComForm" class="story-com-form"><input id="storyComInput" class="story-com-input" type="text" maxlength="500" autocomplete="off" enterkeyhint="send" aria-label="Ajouter un commentaire" placeholder="Ajoute un commentaire…"><button type="submit" class="btn primary story-com-publier" id="storyComPublier">Publier</button></form>');
  var liste = document.getElementById("storyComList");
  var form = document.getElementById("storyComForm");
  var champ = document.getElementById("storyComInput");
  var bouton = document.getElementById("storyComPublier");
  if (!liste || !form || !champ) return;
  var storyAMoi = s.authorId === MY_UID;
  var commentaires = [];
  var profs = {};
  var peindre = function () {
    if (!document.body.contains(liste)) return;
    liste.innerHTML = "";
    if (!commentaires.length) {
      var vide = document.createElement("div");
      vide.className = "story-com-vide";
      vide.textContent = "Aucun commentaire pour l'instant. Sois le premier !";
      liste.appendChild(vide);
      return;
    }
    commentaires.forEach(function (c) {
      var bloc = document.createElement("div");
      bloc.className = "story-com-row";
      bloc.setAttribute("data-id", String(c.id));
      var pr = _storyProfilAffiche(c.authorId, profs);
      bloc.appendChild(_storyAvatarEl(pr));
      var corps = document.createElement("div");
      corps.className = "story-com-corps";
      var tete = document.createElement("div");
      tete.className = "story-com-tete";
      var n = document.createElement("b"); n.textContent = pr.nom;
      var h = document.createElement("span"); h.className = "story-com-heure"; h.textContent = fmtTime(c.at);
      tete.appendChild(n); tete.appendChild(h);
      var t = document.createElement("div"); t.className = "story-com-texte"; t.textContent = c.text;
      corps.appendChild(tete); corps.appendChild(t);
      bloc.appendChild(corps);
      if (c.authorId === MY_UID || storyAMoi) {
        var del = document.createElement("button");
        del.type = "button"; del.className = "story-com-suppr"; del.setAttribute("aria-label", "Supprimer ce commentaire"); del.textContent = "🗑";
        del.addEventListener("click", function () {
          del.disabled = true;
          Promise.resolve(supaStorySupprimerCommentaire(c.id)).then(function (ok) {
            if (!ok) { del.disabled = false; toast("Suppression impossible — réessaie.", "warning"); return; }
            commentaires = commentaires.filter(function (x) { return x.id !== c.id; });
            peindre();
          });
        });
        bloc.appendChild(del);
      }
      liste.appendChild(bloc);
    });
    liste.scrollTop = liste.scrollHeight;
  };
  Promise.resolve(supaStoryCommentaires(s.id)).then(function (r) {
    if (r && r.absente) {
      try { closeModal(); } catch (e) {}
      var champMsg = document.querySelector("#storyReplyBar .story-reply-input");
      if (champMsg) { toast("Commentaires publics bientôt disponibles — envoie un message à " + (nom || "l'auteur"), "info"); champMsg.focus(); }
      return;
    }
    if (!r || r.erreur) { liste.innerHTML = ""; var e = document.createElement("div"); e.className = "story-com-vide"; e.textContent = "Commentaires indisponibles — vérifie ta connexion."; liste.appendChild(e); return; }
    commentaires = r.liste;
    peindre();
    var ids = commentaires.map(function (c) { return c.authorId; }).filter(function (id) { return id !== MY_UID; });
    if (ids.length && typeof _resolveProfilesByIds === "function") {
      Promise.resolve(_resolveProfilesByIds(ids)).then(function (p) { profs = p || {}; peindre(); }).catch(function () {});
    }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var texte = champ.value.trim();
    if (!texte) { champ.focus(); return; }
    if (window.requireAuthentication && !requireAuthentication("message")) return;
    bouton.disabled = true;
    Promise.resolve(supaStoryCommenter(s.id, texte.slice(0, 500))).then(function (r) {
      bouton.disabled = false;
      if (!r || !r.ok) { toast(r && r.absente ? "Commentaires publics bientôt disponibles" : "Commentaire non publié — réessaie.", "warning"); return; }
      commentaires.push({ id: r.id, authorId: MY_UID, text: texte.slice(0, 500), at: r.at || Date.now() });
      champ.value = "";
      peindre();
      _storyMajPastilleCommentaires(commentaires.length);
      try { if (window.tel && tel.action) tel.action("story_commentaire", {}); } catch (_t) {}
    });
  });
  setTimeout(function () { try { champ.focus(); } catch (e) {} }, 250);
}
function _storyMajPastilleCommentaires(n) {
  var b = document.getElementById("storyCommentBtn");
  if (!b) return;
  var p = b.querySelector(".story-action-badge");
  if (!n) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement("span"); p.className = "story-action-badge"; b.appendChild(p); }
  p.textContent = n > 99 ? "99+" : String(n);
}

function ouvrirActiviteStory(s) {
  if (!s) return;
  openModal('<div class="modal-handle"></div><div class="modal-title">Activité de ta story</div>'
    + '<div id="storyActResume" class="story-act-resume">Chargement…</div>'
    + '<div id="storyActListe" class="story-com-list"></div>'
    + '<button type="button" class="btn secondary block" id="storyActCommentaires">💬 Voir les commentaires</button>');
  var resume = document.getElementById("storyActResume");
  var liste = document.getElementById("storyActListe");
  var voir = document.getElementById("storyActCommentaires");
  if (voir) voir.addEventListener("click", function () { ouvrirCommentairesStory(s, ""); });
  Promise.resolve(supaStoryActivite(s.id)).then(function (a) {
    if (!resume || !document.body.contains(resume)) return;
    if (!a || a.absente || a.erreur) { resume.textContent = a && a.absente ? "L'activité arrive bientôt." : "Activité indisponible — vérifie ta connexion."; return; }
    var aimeurs = new Set(a.jaime);
    resume.textContent = "👁 Vu par " + a.vues.length + "   ·   ❤️ " + a.jaime.length + " j'aime";
    var ids = a.vues.map(function (v) { return v.userId; });
    a.jaime.forEach(function (id) { if (ids.indexOf(id) < 0 && id !== MY_UID) ids.push(id); });
    var peindre = function (profs) {
      liste.innerHTML = "";
      if (!ids.length) { var v = document.createElement("div"); v.className = "story-com-vide"; v.textContent = "Personne ne l'a encore vue."; liste.appendChild(v); return; }
      // Ceux qui ont aimé d'abord (comme Instagram), puis l'ordre des vues.
      ids.slice().sort(function (x, y) { return (aimeurs.has(y) ? 1 : 0) - (aimeurs.has(x) ? 1 : 0); }).forEach(function (id) {
        var coeur = null;
        if (aimeurs.has(id)) { coeur = document.createElement("span"); coeur.className = "story-act-coeur"; coeur.textContent = "❤️"; coeur.setAttribute("aria-label", "a aimé"); }
        liste.appendChild(_storyLigneProfil(id, profs, coeur));
      });
    };
    peindre({});
    if (ids.length && typeof _resolveProfilesByIds === "function") {
      Promise.resolve(_resolveProfilesByIds(ids)).then(function (p) { if (document.body.contains(liste)) peindre(p || {}); }).catch(function () {});
    }
  });
}

function _barreReponseStory(s, nom, reel) {
  try {
    var sv = document.getElementById("storyViewer");
    if (!sv) return;
    ["storyActionsBar", "storyReplyBar", "storyReactions"].forEach(function (id) { var a = document.getElementById(id); if (a) a.remove(); });
    sv.classList.remove("story-ecrit");
    var bloque = typeof isBlocked === "function" && isBlocked(s.authorId);
    if (bloque) return;
    var mienne = !!s.authorId && (s.authorId === MY_UID || s.authorId === "me");
    var barre = document.createElement("div");
    barre.id = "storyActionsBar";
    barre.className = "story-actions-bar";
    ["pointerdown", "click", "touchstart"].forEach(function (t) { barre.addEventListener(t, function (e) { e.stopPropagation(); }); });

    if (reel && !mienne) {
      var form = document.createElement("form");
      form.id = "storyReplyBar";
      form.className = "story-reply-bar";
      var champ = document.createElement("input");
      champ.type = "text";
      champ.maxLength = 500;
      champ.className = "story-reply-input";
      champ.placeholder = "Envoyer un message à " + (nom || "cette personne") + "…";
      champ.setAttribute("aria-label", "Envoyer un message à " + (nom || "cette personne"));
      champ.setAttribute("enterkeyhint", "send");
      champ.setAttribute("autocomplete", "off");
      var envoyer = document.createElement("button");
      envoyer.type = "submit";
      envoyer.className = "story-reply-send";
      envoyer.textContent = "Envoyer";
      form.appendChild(champ);
      form.appendChild(envoyer);
      barre.appendChild(form);

      // Réactions rapides : visibles le champ en main (comme Instagram).
      var rangee = document.createElement("div");
      rangee.id = "storyReactions";
      rangee.className = "story-reactions";
      rangee.setAttribute("role", "group");
      rangee.setAttribute("aria-label", "Réactions rapides");
      STORY_REACTIONS.forEach(function (emo) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "story-reaction-btn";
        b.textContent = emo;
        b.setAttribute("aria-label", "Réagir " + emo);
        // `pointerdown` + preventDefault : le champ garde le focus, la rangée
        // ne disparaît pas avant que le toucher ne soit compté.
        b.addEventListener("pointerdown", function (e) { e.preventDefault(); });
        b.addEventListener("click", function (e) {
          e.preventDefault(); e.stopPropagation();
          storyReagir(s, nom, emo);
          try { champ.blur(); } catch (_) {}
        });
        rangee.appendChild(b);
      });
      ["pointerdown", "click", "touchstart"].forEach(function (t) { rangee.addEventListener(t, function (e) { e.stopPropagation(); }); });
      sv.appendChild(rangee);

      var ecrit = function (oui) { sv.classList.toggle("story-ecrit", !!oui); };
      champ.addEventListener("focus", function () { window._storyEnPause = true; ecrit(true); });
      champ.addEventListener("input", function () { window._storyEnPause = true; form.classList.toggle("a-du-texte", !!champ.value.trim()); });
      champ.addEventListener("blur", function () {
        setTimeout(function () { if (document.activeElement !== champ) { ecrit(false); if (!champ.value.trim()) window._storyEnPause = false; } }, 120);
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var texte = champ.value.trim();
        if (!texte) { champ.focus(); return; }
        var ex = _storyExtrait(s);
        var message = "↩️ Ta story" + (ex ? " « " + ex + " »" : "") + "\n" + texte;
        envoyer.disabled = true;
        Promise.resolve(_envoyerALAuteurStory(s, nom, message)).then(function (ok) {
          envoyer.disabled = false;
          if (!ok) return;
          champ.value = "";
          form.classList.remove("a-du-texte");
          try { champ.blur(); } catch (_) {}
          ecrit(false);
          window._storyEnPause = false;
          _storyAnnoncerEnvoi(ok, "Message envoyé à " + (nom || "l'auteur"));
        });
        try { if (window.tel && tel.action) tel.action("story_reponse", {}); } catch (_t) {}
      });
    } else if (mienne) {
      // « Activité » (comme Instagram) : qui a vu, qui a aimé — ma story RÉELLE seulement.
      if (storyIxPossible(s)) {
        var activite = document.createElement("button");
        activite.type = "button";
        activite.id = "storyActiviteBtn";
        activite.className = "story-activite-btn";
        activite.textContent = "👁 Activité";
        activite.addEventListener("click", function () { ouvrirActiviteStory(s); });
        barre.appendChild(activite);
        Promise.resolve(supaStoryActivite(s.id)).then(function (a) {
          if (!a || !a.vues || !document.body.contains(activite)) return;
          activite.textContent = "👁 " + a.vues.length + (a.jaime.length ? "  ❤️ " + a.jaime.length : "");
          activite.setAttribute("aria-label", "Activité : " + a.vues.length + " vue(s), " + a.jaime.length + " j'aime");
        });
      }
      var nouvelle = document.createElement("button");
      nouvelle.type = "button";
      nouvelle.id = "storyNouvelleBtn";
      nouvelle.className = "story-nouvelle-btn";
      nouvelle.textContent = storyIxPossible(s) ? "＋" : "＋ Nouvelle story";
      nouvelle.setAttribute("aria-label", "Nouvelle story");
      if (storyIxPossible(s)) nouvelle.classList.add("compacte");
      nouvelle.addEventListener("click", function () { closeStoryViewer({ versAutreEcran: true }); try { openStudioAsStory(); } catch (_) {} });
      barre.appendChild(nouvelle);
    } else {
      var espace = document.createElement("div");
      espace.className = "story-actions-espace";
      barre.appendChild(espace);
    }

    // 💬 Commenter : les commentaires PUBLICS de la story (feuille), visibles
    // de tous ceux qui voient la story — table `story_comments`. Tant que la
    // migration n'est pas appliquée, ou sur une story d'exemple : le champ
    // « Envoyer un message » (fil direct de l'auteur).
    if (storyIxPossible(s) || !mienne) {
      var bulle = document.createElement("button");
      bulle.type = "button";
      bulle.id = "storyCommentBtn";
      bulle.className = "story-action-btn story-comment-btn";
      bulle.setAttribute("aria-label", "Commentaires");
      bulle.innerHTML = STORY_BULLE_SVG;
      bulle.addEventListener("click", function () {
        if (storyIxPossible(s)) { ouvrirCommentairesStory(s, nom); return; }
        var champCom = document.querySelector("#storyReplyBar .story-reply-input");
        if (champCom) { champCom.focus(); return; }
        toast("Story d'exemple — commente la story d'un vrai membre", "info");
      });
      barre.appendChild(bulle);
      if (storyIxPossible(s)) {
        Promise.resolve(supaStoryNbCommentaires(s.id)).then(function (n) {
          if (!n || !document.body.contains(bulle)) return;
          var pastille = document.createElement("span");
          pastille.className = "story-action-badge";
          pastille.textContent = n > 99 ? "99+" : String(n);
          bulle.appendChild(pastille);
          bulle.setAttribute("aria-label", "Commentaires (" + n + ")");
        });
      }
    }
    if (!mienne) {
      var coeur = document.createElement("button");
      coeur.type = "button";
      coeur.id = "storyLikeBtn";
      coeur.className = "story-action-btn story-like-btn" + (_storyAimee(s.id) ? " aimee" : "");
      coeur.setAttribute("aria-pressed", _storyAimee(s.id) ? "true" : "false");
      coeur.setAttribute("aria-label", _storyAimee(s.id) ? "Je n'aime plus" : "J'aime");
      coeur.innerHTML = STORY_COEUR_SVG;
      coeur.addEventListener("click", function () { storyBasculerJaime(s, nom, reel && !mienne); });
      barre.appendChild(coeur);
      // Le cœur dit l'état EN BASE (un autre appareil a pu aimer ou défaire).
      if (storyIxPossible(s)) {
        Promise.resolve(supaStoryMesJaime([s.id])).then(function (ids) {
          if (!Array.isArray(ids) || !document.body.contains(coeur)) return;
          var oui = ids.indexOf(String(s.id)) > -1;
          _storyNoterJaimeLocal(s.id, oui);
          coeur.classList.toggle("aimee", oui);
          coeur.setAttribute("aria-pressed", oui ? "true" : "false");
          coeur.setAttribute("aria-label", oui ? "Je n'aime plus" : "J'aime");
        });
      }
    }
    var partage = document.createElement("button");
    partage.type = "button";
    partage.id = "storyShareBtn";
    partage.className = "story-action-btn story-share-btn";
    partage.setAttribute("aria-label", "Partager");
    partage.innerHTML = STORY_PARTAGE_SVG;
    partage.addEventListener("click", function () { storyPartager(s, nom, mienne); });
    barre.appendChild(partage);
    sv.appendChild(barre);
  } catch (e) { try { diagLog("story_barre " + (e && e.message)); } catch (_) {} }
}

// Préchargement de l'image de la story SUIVANTE : l'enchaînement ne montre
// plus un fond vide le temps du téléchargement. Une seule à la fois ; les
// vidéos ne sont pas préchargées (données mobiles).
function _storyPrecharger() {
  try {
    var g = storyGroups[storyGroupIdx];
    var suiv = g && g.stories[storyItemIdx + 1];
    if (!suiv) {
      var gi = _groupeStoryVoisin(storyGroupIdx, +1);
      suiv = gi > -1 && storyGroups[gi] ? storyGroups[gi].stories[0] : null;
    }
    if (!suiv || !suiv.media || suiv.mediaType === "video") return;
    var src = passioMediaProteges.route(String(suiv.media),{type:"stories",id:suiv.id});
    if (window._storyPrecharge === src || /^(javascript|data:text)/i.test(src)) return;
    window._storyPrecharge = src;
    if(passioMediaProteges.local(src))return; // Pas de prefetch prive detache du DOM/client vivant.
    var im = new Image();
    im.decoding = "async";
    im.src = src;
  } catch (e) {}
}

// Passer à l'auteur suivant / précédent d'un geste (balayage horizontal).
function storyGroupeVoisin(sens) {
  clearInterval(storyTimer);
  var gi = _groupeStoryVoisin(storyGroupIdx, sens);
  if (gi < 0) { closeStoryViewer(); return; }
  storyGroupIdx = gi;
  var g = storyGroups[gi];
  var seen = (state.user && state.user.seenStories) || [];
  var ii = sens > 0 && g ? g.stories.findIndex(function (x) { return seen.indexOf(x.id) < 0; }) : 0;
  storyItemIdx = ii < 0 ? 0 : ii;
  playCurrentStory();
}

function closeStoryViewer(options) {
  clearInterval(storyTimer);
  try { _storyMusiqueArreter(); } catch (e) {}
  const sv = $("#storyViewer");
  const etaitOuvert = !!(sv && sv.classList.contains("active"));
  if (sv) sv.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
  if (sv) sv.classList.remove("active", "story-ecrit", "story-maintenu");
  try { var _c = document.getElementById("storyCard"); if (_c) { _c.style.transform = ""; _c.style.opacity = ""; } } catch (e) {}
  window._storyEnPause = false;
  window._storyClicIgnore = false;
  renderStories();
  // Reprend l'entrée posée à l'ouverture (cf. releaseOverlayHistory, app-02) :
  // sans cela, chaque story consultée mangeait un appui sur « retour ».
  if (etaitOuvert) {
    releaseOverlayHistory();
    if (!(options && options.versAutreEcran) && window.PassioFirstRun) window.PassioFirstRun.apresLectureStory();
  }
  try { _storyUneApresFermeture(options); } catch (e) {}
}

// ════════════════════════════════════════════════════════════════════════
// STORIES « AMIS PROCHES » ET « À LA UNE » (lot E, 2026-11-26) — façon Instagram
// Serveur : migrations/migration_stories_proches_une_2026-11-26.sql (banc
// tests/sql/migration-stories-proches-une.test.sh). Fiche :
// docs/lots-ui/32-STORY-CREER-2026-11-26.md, lot E.
//
// DEUX DRAPEAUX, ALLUMÉS le 2026-11-26 après l'application de la migration en
// production (verdict 8/8, état mesuré en base). Les repasser à `false` retire
// les portes de création (bouton, « Mettre à la une », rangée du profil) sans
// toucher aux stories publiées. Une story « proches » refusée par un serveur
// sans la colonne n'est JAMAIS republiée pour tous.
// La confidentialité ne dépend PAS du client : la RLS ferme la lecture, le
// média, les j'aime, vues, commentaires et votes hors de la liste.
// ════════════════════════════════════════════════════════════════════════
var STORY_PROCHES_ACTIF = true;
var STORY_UNE_ACTIF = true;
function storyProchesActif() {
  if (STORY_PROCHES_ACTIF) return true;
  try { return localStorage.getItem("passio_story_proches") === "1"; } catch (e) { return false; }
}
function storyUneActif() {
  if (STORY_UNE_ACTIF) return true;
  try { return localStorage.getItem("passio_story_une") === "1"; } catch (e) { return false; }
}
// Table ou colonne absente (migration pas encore appliquée).
function _storyLotAbsent(err) {
  var c = String((err && err.code) || "");
  return c === "42P01" || c === "PGRST205" || c === "42703" || c === "PGRST204";
}
function _storyLotServeur() {
  return !!(window._supaReal && typeof supa !== "undefined" && supa
    && typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && typeof MY_UID !== "undefined" && MY_UID);
}
var RE_UID_STORY_LOT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Amis proches : la liste (lue et écrite par son propriétaire SEUL) ─────────
// Cache mémoire PAR COMPTE (jamais dans `state`, qui peut appartenir à un autre
// compte que la session).
var _amisProches = { uid: null, ids: null, charge: null };
function chargerAmisProches(forcer) {
  if (!_storyLotServeur()) return Promise.resolve([]);
  if (!forcer && _amisProches.uid === MY_UID && _amisProches.ids) return Promise.resolve(Array.from(_amisProches.ids));
  if (!forcer && _amisProches.uid === MY_UID && _amisProches.charge) return _amisProches.charge;
  var moi = MY_UID;
  _amisProches = { uid: moi, ids: null, charge: null };
  _amisProches.charge = Promise.resolve(supa.from("amis_proches").select("ami_id").limit(1000)).then(function (res) {
    if (_amisProches.uid !== moi) return [];
    if (!res || res.error) { _amisProches.charge = null; return []; }
    _amisProches.ids = new Set((res.data || []).map(function (r) { return String(r.ami_id); }));
    return Array.from(_amisProches.ids);
  }).catch(function () { _amisProches.charge = null; return []; });
  return _amisProches.charge;
}
// Mentions d'une story « proches » : la liste de l'auteur relue au SERVEUR
// (jamais le cache : un retrait fait dans un autre onglet), ou `null` si la
// lecture échoue ou si l'auteur n'est plus le compte courant — jamais un échec
// pris pour « tout le monde ». La règle du compte privé reste celle de
// `_lireDestinatairesMentions`, croisée avec cette liste dans `mePublish`.
async function _lireAmisProchesPourMentions(auteur) {
  if (!_storyLotServeur() || !auteur || String(auteur) !== String(MY_UID)) return null;
  var moi = MY_UID;
  try {
    var res = await supa.from("amis_proches").select("ami_id").eq("owner_id", moi).limit(1000);
    if (moi !== MY_UID || !res || res.error) return null;
    return (res.data || []).map(function (r) { return String(r.ami_id); });
  } catch (e) { return null; }
}
// Ajoute / retire : l'INTENTION part, `{ error }` est lu, l'écran suit le verdict.
async function basculerAmiProche(uid, ajouter) {
  if (!_storyLotServeur() || !RE_UID_STORY_LOT.test(String(uid || "")) || uid === MY_UID) return false;
  var moi = MY_UID;
  try {
    var res = ajouter
      ? await supa.from("amis_proches").insert({ ami_id: String(uid) })
      : await supa.from("amis_proches").delete().eq("owner_id", moi).eq("ami_id", String(uid)).select("ami_id");
    if (moi !== MY_UID) return false;
    var err = res && res.error;
    if (ajouter && err && String(err.code) === "23505") err = null;        // déjà dans la liste
    if (err) {
      toast(_storyLotAbsent(err) ? "Amis proches : bientôt disponible" : "Liste non modifiée — réessaie", "warning");
      return false;
    }
    if (_amisProches.uid === moi && _amisProches.ids) { if (ajouter) _amisProches.ids.add(String(uid)); else _amisProches.ids.delete(String(uid)); }
    return true;
  } catch (e) { toast("Liste non modifiée — réessaie", "warning"); return false; }
}
// Candidats : les comptes que je connais (abonnements, conversations, fil),
// hors exemples et hors comptes bloqués, plus ceux déjà dans la liste.
function _candidatsAmisProches(q) {
  var vus = {}, out = [];
  var ajouter = function (id, nom, emoji, couleur) {
    id = String(id || "");
    if (!RE_UID_STORY_LOT.test(id) || id === MY_UID || vus[id]) return;
    if (typeof isBlocked === "function" && isBlocked(id)) return;
    vus[id] = 1; out.push({ id: id, name: nom || "Passionné", emoji: emoji || "✨", color: couleur || "#8b5cf6" });
  };
  (state.seed.users || []).forEach(function (u) { if (u) ajouter(u.id, u.name, u.profileEmoji, u.avatar); });
  if (_amisProches.ids) _amisProches.ids.forEach(function (id) { ajouter(id, (typeof userById === "function" && userById(id) || {}).name, null, null); });
  q = String(q || "").trim().toLowerCase();
  if (q) out = out.filter(function (u) { return String(u.name).toLowerCase().indexOf(q) > -1; });
  out.sort(function (a, b) {
    var pa = _amisProches.ids && _amisProches.ids.has(a.id) ? 0 : 1, pb = _amisProches.ids && _amisProches.ids.has(b.id) ? 0 : 1;
    return pa !== pb ? pa - pb : String(a.name).localeCompare(String(b.name));
  });
  return out.slice(0, 60);
}
// Feuille « Amis proches » : rendu DOM, jamais d'onclick inline portant
// l'identifiant ou le nom d'un autre compte (règle MSG-02).
async function ouvrirAmisProches() {
  if (!storyProchesActif()) return;
  if (!_storyLotServeur()) { toast("Connecte-toi pour choisir tes amis proches"); return; }
  window._storyEnPause = true;
  openModal('<div class="modal-handle"></div><div class="modal-title">⭐ Amis proches</div>'
    + '<p class="amis-proches-aide">Seules les personnes de cette liste voient tes stories « Amis proches ». Personne d\'autre ne voit la liste.</p>'
    + '<input type="search" class="input" id="amisProchesRecherche" placeholder="Rechercher" autocomplete="off"/>'
    + '<div class="amis-proches-liste" id="amisProchesListe" role="list"><p class="amis-proches-vide">Chargement…</p></div>', "amis_proches");
  await chargerAmisProches(true);
  var champ = document.getElementById("amisProchesRecherche");
  var peindre = function () {
    var liste = document.getElementById("amisProchesListe");
    if (!liste) return;
    var gens = _candidatsAmisProches(champ ? champ.value : "");
    liste.innerHTML = "";
    if (!gens.length) { var v = document.createElement("p"); v.className = "amis-proches-vide"; v.textContent = "Personne à proposer pour l'instant : suis des passionnés ou échange avec eux."; liste.appendChild(v); return; }
    gens.forEach(function (u) {
      var ligne = document.createElement("div"); ligne.className = "amis-proches-ligne"; ligne.setAttribute("role", "listitem");
      var av = document.createElement("span"); av.className = "amis-proches-avatar"; av.style.background = _cssColor(u.color); av.textContent = u.emoji;
      var nom = document.createElement("span"); nom.className = "amis-proches-nom"; nom.textContent = u.name;
      var b = document.createElement("button"); b.type = "button"; b.className = "amis-proches-bascule";
      var dedans = !!(_amisProches.ids && _amisProches.ids.has(u.id));
      var poser = function (oui) { b.classList.toggle("on", oui); b.textContent = oui ? "★ Ajouté" : "Ajouter"; b.setAttribute("aria-pressed", oui ? "true" : "false"); b.setAttribute("aria-label", (oui ? "Retirer " : "Ajouter ") + u.name + (oui ? " des amis proches" : " aux amis proches")); };
      poser(dedans);
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        var veut = !b.classList.contains("on");
        b.disabled = true; poser(veut);                                   // optimiste
        var ok = await basculerAmiProche(u.id, veut);
        b.disabled = false;
        if (!ok) poser(!veut);                                            // échec réel : on annule
      });
      ligne.appendChild(av); ligne.appendChild(nom); ligne.appendChild(b);
      liste.appendChild(ligne);
    });
  };
  if (champ) champ.addEventListener("input", peindre);
  peindre();
}

// Rangée « Publier ma story | ⭐ Amis proches | ✎ » (story, compte réel). UNE
// rangée, pas trois lignes : `.me-bottom` ne doit pas grandir, sinon il passe
// sous la barre d'outils et « Publier » ne reçoit plus le toucher (vécu au banc).
function _mePeindreBoutonProches() {
  var pub = document.getElementById("mePublishBtn");
  if (!pub) return;
  var ligne = document.getElementById("mePublierLigne");
  var voulu = !!(meState && meState.mode === "story" && storyProchesActif() && _storyLotServeur());
  if (!voulu) {
    if (ligne) { ligne.parentNode.insertBefore(pub, ligne); ligne.remove(); }
    return;
  }
  if (!ligne) {
    ligne = document.createElement("div");
    ligne.id = "mePublierLigne"; ligne.className = "me-publier-ligne";
    pub.parentNode.insertBefore(ligne, pub);
    ligne.appendChild(pub);
    var proches = document.createElement("button");
    proches.type = "button"; proches.id = "mePublishProchesBtn"; proches.className = "btn me-publier-proches";
    proches.textContent = "⭐ Amis proches";
    proches.setAttribute("aria-label", "Publier pour mes amis proches seulement");
    proches.addEventListener("click", function () { mePublishProches(); });
    ligne.appendChild(proches);
    var liste = document.createElement("button");
    liste.type = "button"; liste.id = "meAmisProchesLien"; liste.className = "me-amis-proches-lien";
    liste.textContent = "✎";
    liste.setAttribute("aria-label", "Modifier ma liste d'amis proches");
    liste.addEventListener("click", function () { ouvrirAmisProches(); });
    ligne.appendChild(liste);
  }
  chargerAmisProches();
}
async function mePublishProches() {
  if (!storyProchesActif() || !_storyLotServeur()) return;
  var ids = await chargerAmisProches();
  if (!ids.length) { toast("Ajoute d'abord des amis proches"); ouvrirAmisProches(); return; }
  meState._audience = "proches";
  try { await mePublish(); } finally { if (meState) meState._audience = null; }
}

// ── Lecteur : anneau vert, pastille « Amis proches » ─────────────────────────
function _storyEstProches(s) { return !!(s && s.audience === "proches"); }
function _storyPastilleProches(s) {
  var hdr = document.querySelector("#storyViewer .story-viewer-header");
  var old = document.getElementById("storyProchesPastille"); if (old) old.remove();
  if (!hdr || !_storyEstProches(s)) return;
  var p = document.createElement("span");
  p.id = "storyProchesPastille"; p.className = "story-proches-pastille"; p.textContent = "⭐ Amis proches";
  hdr.insertBefore(p, hdr.querySelector(".story-more-btn, .story-viewer-close"));
}

// ── À la une ─────────────────────────────────────────────────────────────────
// Cache par compte affiché, 60 s : `renderMainProfile` est rappelée souvent.
var _storiesUneCache = {};
function _storyLigneVersStory(r, profs) {
  var p = (profs && profs[r.author_id]) || {};
  return { id: r.id, authorId: r.author_id, authorName: p.username || "Passionné", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
    passion: r.passion_id, content: r.content || "", text: r.content || "", emoji: r.emoji || "✨",
    media: r.media_url || null, mediaType: r.media_type || null, createdAt: supaTs(r.created_at),
    overlays: r.overlays || null, audience: r.audience === "proches" ? "proches" : "tous", fromSupabase: true };
}
async function chargerStoriesUne(uid, forcer) {
  uid = String(uid || "");
  if (!storyUneActif() || !RE_UID_STORY_LOT.test(uid) || !window._supaReal || typeof supa === "undefined" || !supa) return [];
  var c = _storiesUneCache[uid];
  if (!forcer && c && (Date.now() - c.t) < 60000) return c.groupes;
  try {
    var r1 = await supa.from("stories_une").select("story_id,groupe,created_at").eq("owner_id", uid).order("created_at", { ascending: true }).limit(500);
    if (r1.error) { if (!_storyLotAbsent(r1.error)) console.warn("stories à la une :", r1.error.message); return []; }
    var lignes = r1.data || [];
    var ids = Array.from(new Set(lignes.map(function (l) { return String(l.story_id); })));
    var stories = {};
    if (ids.length) {
      var r2 = await supa.from("stories").select("*").in("id", ids).eq("author_id", uid);
      if (r2.error) return [];
      var profs = (typeof _resolveProfilesByIds === "function") ? await _resolveProfilesByIds([uid]) : {};
      (r2.data || []).forEach(function (r) { stories[r.id] = _storyLigneVersStory(r, profs); });
    }
    var ordre = [], parGroupe = {};
    lignes.forEach(function (l) {
      var s = stories[l.story_id]; if (!s) return;                    // story non lisible par moi
      var g = String(l.groupe || "").slice(0, 24);
      if (!parGroupe[g]) { parGroupe[g] = []; ordre.push(g); }
      parGroupe[g].push(s);
    });
    var groupes = ordre.map(function (g) {
      var st = parGroupe[g].slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      return { titre: g, stories: st };
    });
    _storiesUneCache[uid] = { t: Date.now(), groupes: groupes };
    return groupes;
  } catch (e) { return []; }
}
// Rangée de bulles sous la bio : UNIQUEMENT les groupes qui existent, sur mon
// profil comme sur un profil visité. Sans groupe, la rangée n'existe pas.
// ⚠️ La bulle « + Nouveau » de mon profil est RETIRÉE (2026-11-27, Benjamin :
// « enlève l'onglet nouveau ») : seule sur sa rangée, elle prenait une bande
// entière du profil de tout compte sans story à la une. La porte de création
// reste le « ⋯ » de MA story → « Mettre à la une » (`_storyActionsUne`).
async function peindreStoriesUne(hote, uid) {
  if (!hote) return;
  if (!storyUneActif()) { hote.hidden = true; hote.innerHTML = ""; return; }
  var groupes = await chargerStoriesUne(uid);
  if (!hote.isConnected) return;
  hote.innerHTML = "";
  if (!groupes.length) { hote.hidden = true; return; }
  hote.hidden = false;
  groupes.forEach(function (g) {
    var b = document.createElement("button"); b.type = "button"; b.className = "une-bulle";
    var cercle = document.createElement("span"); cercle.className = "une-cercle";
    var couv = g.stories[g.stories.length - 1];
    cercle.style.background = _storyFondCss(couv);
    var img = couv && couv.media && couv.mediaType !== "video";
    if (img) cercle.innerHTML = '<img loading="lazy" decoding="async" ' + passioMediaProteges.attributImage(passioMediaProteges.route(couv.media, { type: "stories", id: couv.id })) + '="' + safeUrlAttr(passioMediaProteges.route(couv.media, { type: "stories", id: couv.id })) + '" alt="" onerror="this.style.display=\'none\'"/>';
    else cercle.textContent = (couv && couv.emoji) || "✨";
    var t = document.createElement("span"); t.className = "une-titre"; t.textContent = g.titre;
    b.appendChild(cercle); b.appendChild(t);
    b.setAttribute("aria-label", "Voir « " + g.titre + " »");
    b.addEventListener("click", function () { ouvrirStoriesUne(uid, g.titre); });
    hote.appendChild(b);
  });
}
// Ouvre un groupe « à la une » dans le lecteur. Depuis le profil d'un AUTRE
// compte (modale, au-dessus du lecteur), on ferme la modale et on y revient à
// la fermeture du lecteur.
async function ouvrirStoriesUne(uid, titre) {
  var groupes = await chargerStoriesUne(uid);
  var g = groupes.find(function (x) { return x.titre === titre; });
  if (!g || !g.stories.length) { toast("Cette story n'est plus disponible"); return; }
  var s0 = g.stories[0];
  var retour = null;
  var bd = document.getElementById("modalBackdrop");
  if (bd && bd.classList.contains("active")) { retour = String(uid); closeModal(); }
  storyGroups = [{ authorId: s0.authorId, name: s0.authorName, emoji: s0.authorEmoji, color: s0.authorColor, stories: g.stories.slice(), une: g.titre, retourProfil: retour }];
  openStoryViewerAt(0, 0);
}
// Fermeture du lecteur : revenir au profil visité d'où l'on avait ouvert la une.
function _storyUneApresFermeture(options) {
  var g = storyGroups && storyGroups[0];
  var retour = g && g.une && g.retourProfil;
  if (!retour) return;
  g.retourProfil = null;
  if (options && options.versAutreEcran) return;
  setTimeout(function () { try { openUserProfile(retour); } catch (e) {} }, 0);
}
// Feuille « Mettre à la une » : groupes existants + titre neuf.
async function choisirGroupeUne(storyId) {
  if (!storyUneActif() || !_storyLotServeur()) return;
  var s = (state.seed.stories || []).find(function (x) { return x && x.id === storyId; })
    || ((storyGroups[storyGroupIdx] || {}).stories || []).find(function (x) { return x && x.id === storyId; });
  if (!s || !s.fromSupabase || (s.authorId !== MY_UID)) { toast("Seule une story publiée peut aller à la une"); return; }
  window._storyEnPause = true;
  var groupes = await chargerStoriesUne(MY_UID, true);
  openModal('<div class="modal-handle"></div><div class="modal-title">Mettre à la une</div>'
    + '<div class="une-choix" id="uneChoixGroupes"></div>'
    + '<label class="une-nouveau-titre">Nouveau groupe<input type="text" class="input" id="uneNouveauTitre" maxlength="24" placeholder="Ex. Voyages" autocomplete="off"/></label>'
    + '<button type="button" class="btn primary block" id="uneCreerBtn">Ajouter</button>', "stories_une");
  var zone = document.getElementById("uneChoixGroupes");
  groupes.forEach(function (g) {
    var b = document.createElement("button"); b.type = "button"; b.className = "btn ghost une-groupe-btn";
    var deja = g.stories.some(function (x) { return x.id === storyId; });
    b.textContent = (deja ? "✓ " : "") + g.titre; b.disabled = deja;
    b.addEventListener("click", function () { epinglerStory(storyId, g.titre); });
    zone.appendChild(b);
  });
  var go = document.getElementById("uneCreerBtn");
  if (go) go.addEventListener("click", function () {
    var champ = document.getElementById("uneNouveauTitre");
    var titre = String(champ && champ.value || "").replace(/[\u0000-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").trim().slice(0, 24);
    if (!titre) { toast("Donne un titre au groupe"); return; }
    epinglerStory(storyId, titre);
  });
}
async function epinglerStory(storyId, titre) {
  if (!_storyLotServeur()) return false;
  var moi = MY_UID;
  try {
    var res = await supa.from("stories_une").insert({ story_id: String(storyId), groupe: String(titre) });
    if (moi !== MY_UID) return false;
    var err = res && res.error;
    if (err && String(err.code) !== "23505") {
      toast(_storyLotAbsent(err) ? "À la une : bientôt disponible" : (String(err.code) === "P0001" ? "Limite atteinte pour la une" : "Non ajoutée — réessaie"), "warning");
      return false;
    }
    delete _storiesUneCache[moi];
    closeModal();
    window._storyEnPause = false;
    toast("Ajoutée à « " + titre + " »", "success");
    try { _rafraichirUneProfil(); } catch (e) {}
    return true;
  } catch (e) { toast("Non ajoutée — réessaie", "warning"); return false; }
}
async function retirerDeLaUne(storyId, titre) {
  if (!_storyLotServeur()) return false;
  var moi = MY_UID;
  try {
    var res = await supa.from("stories_une").delete().eq("owner_id", moi).eq("story_id", String(storyId)).eq("groupe", String(titre)).select("story_id");
    if (res.error || !res.data || !res.data.length) { toast("Non retirée — réessaie", "warning"); window._storyEnPause = false; return false; }
    delete _storiesUneCache[moi];
    var g = storyGroups[storyGroupIdx];
    if (g && g.une === titre) {
      g.stories = g.stories.filter(function (x) { return x.id !== storyId; });
      if (storyItemIdx >= g.stories.length) storyItemIdx = Math.max(0, g.stories.length - 1);
    }
    window._storyEnPause = false;
    toast("Retirée de « " + titre + " »", "success");
    if (g && g.une === titre && g.stories.length) playCurrentStory(); else closeStoryViewer();
    try { _rafraichirUneProfil(); } catch (e) {}
    return true;
  } catch (e) { toast("Non retirée — réessaie", "warning"); window._storyEnPause = false; return false; }
}
function _rafraichirUneProfil() {
  var hote = document.getElementById("mainStoriesUne");
  if (hote && typeof MY_UID !== "undefined" && MY_UID) peindreStoriesUne(hote, MY_UID);
}
// Actions du « ⋯ » de MA story : la une (ajouter, ou retirer quand on lit un groupe).
function _storyActionsUne(s) {
  if (!storyUneActif() || !_storyLotServeur() || !s || !s.fromSupabase || s.authorId !== MY_UID) return [];
  var g = storyGroups[storyGroupIdx];
  var acts = [{ id: "une", libelle: "⭐ Mettre à la une", agir: function () { choisirGroupeUne(s.id); } }];
  if (g && g.une) acts.unshift({ id: "une_retirer", libelle: "Retirer de « " + g.une + " »", agir: function () { retirerDeLaUne(s.id, g.une); } });
  return acts;
}

// ======== NOTIFICATIONS ========
// Les messages d'une conversation ne font qu'UNE ligne dans la cloche
// (`_regrouperNotifs`) : ils ne comptent qu'une fois à sa pastille (2026-12-21).
function unreadCount() {
  var convs = {};
  return (state.notifications || []).filter(function (n) {
    if (!n || !n.unread) return false;
    if (n.kind !== "message" || !n.refId) return true;
    if (convs[n.refId]) return false;
    convs[n.refId] = 1;
    return true;
  }).length;
}

// LOT-24 (MSG-C15) : un message reçu comptait DEUX FOIS au titre et à l'icône
// de l'application — son non-lu de messagerie ET sa notification de cloche.
// Le total ne prend, côté cloche, que ce qui n'est pas un message.
function _notifsNonLuesHorsMessages() {
  return (state.notifications || []).filter(function (n) { return n && n.unread && n.kind !== "message"; }).length;
}

function renderBell() {
  const dot = $("#bellDot");
  if (dot) {
    const n = unreadCount();
    dot.textContent = n > 0 ? (n > 9 ? "9+" : String(n)) : "";
  }
  // Badge titre de l'onglet navigateur (notifs + messages non-lus)
  try {
    let _total = 0;
    try { _total += _notifsNonLuesHorsMessages(); } catch(e) {}
    try { _total += (typeof _convNonLus === "function") ? _convNonLus() : 0; } catch(e) {}
    document.title = _total > 0 ? `(${_total > 99 ? "99+" : _total}) PASSIO` : "PASSIO";
  } catch(e) {}
  updateAppBadge();
}

// 🔴 Pastille sur l'ICÔNE de l'app (écran d'accueil) — visible sans ouvrir l'app.
// Badging API (PWA installée : Android/desktop Chrome, iOS 16.4+ installée).
// Total = notifications non-lues + messages non-lus.
function updateAppBadge() {
  try {
    if (!("setAppBadge" in navigator)) return;
    let n = 0;
    try { n += _notifsNonLuesHorsMessages(); } catch (e) {}
    try { n += (typeof _convNonLus === "function") ? _convNonLus() : 0; } catch (e) {}
    if (n > 0) navigator.setAppBadge(n).catch(() => {});
    else navigator.clearAppBadge().catch(() => {});
  } catch (e) {}
}

// Efface le badge dès que l'utilisateur ouvre/revient sur l'app.
// Les nouvelles notifs qui arrivent ensuite remettront le badge via updateAppBadge().
document.addEventListener("visibilitychange", function() {
  if (document.visibilityState !== "visible") return;
  if ("clearAppBadge" in navigator) {
    navigator.clearAppBadge().catch(() => {});
  }
  // Rattrapage après l'arrière-plan : les pollings (fil 60 s, live CDV 5 s,
  // outbox 15 s) sont suspendus quand l'onglet est caché → au retour, un refresh
  // immédiat du fil si l'écran feed est actif (le realtime couvre le reste).
  try {
    // Déconnexion ou rechargement en cours (`annoncerRechargement`, app-02) : la
    // page part, une requête lancée maintenant serait coupée en vol (2026-09-18).
    if (window._rechargementImminent === true) return;
    const feedEl = document.getElementById("screen-feed");
    if (feedEl && feedEl.classList.contains("active") && window._supaReal && typeof supaLoadPosts === "function") {
      feedFiletReveiller(true);
    }
    // Même rattrapage pour « Rencontrer » : une sortie publiée pendant que
    // l'app était en arrière-plan doit y apparaître au retour.
    const irlEl = document.getElementById("screen-irl");
    if (irlEl && irlEl.classList.contains("active") && typeof rafraichirEvenements === "function") {
      rafraichirEvenements();
    }
  } catch (e) {}
});

// Badge des messages non-lus sur l'icône Messages du topbar (déplacée depuis la
// barre du bas). Somme des `unread` de toutes les conversations.
function renderMsgBadge() {
  // Non-lus RÉELS seulement : la démonstration ne fait pas clignoter l'onglet (UXO-03).
  let n = 0;
  try { n = (typeof _convNonLus === "function") ? _convNonLus() : 0; } catch(e) {}
  const libelle = n > 0 ? (n > 9 ? "9+" : String(n)) : "";

  // Pastille historique du bandeau supérieur. Depuis le lot UI-7 §4 elle est
  // MASQUÉE (l'icône Messages a quitté la tête de l'application) : on continue de
  // l'écrire — plusieurs chemins l'allument et le kill switch d'UI-7 la rend —
  // mais elle ne peut plus être la seule surface.
  const dot = document.getElementById("msgDot");
  if (dot) dot.textContent = libelle;

  // ⚠️ LE DÉFAUT QUE CECI RÉPARE : après UI-7, plus AUCUNE surface n'indiquait
  // un message non lu. La tête n'a plus d'icône Messages, et la barre du bas
  // (historique comme V2) n'a jamais porté de compteur — `renderMsgBadge`
  // calculait donc un nombre juste pour l'écrire dans un élément masqué.
  // La pastille est posée sur l'entrée « Messages » des DEUX barres : la V2
  // (`[data-v2-key="messages"]`) et l'historique (`[data-screen="messages"]`),
  // pour que couper UI-1 ne reprenne pas l'indicateur au passage.
  document.querySelectorAll('#appNavV2 [data-v2-key="messages"], #appNav [data-screen="messages"]')
    .forEach(function (item) {
      let b = item.querySelector(".nav-msg-badge");
      if (!libelle) { if (b) b.remove(); return; }
      if (!b) {
        b = document.createElement("span");
        b.className = "nav-msg-badge";
        b.setAttribute("aria-hidden", "true");   // le compte est déjà dans aria-label
        item.appendChild(b);
      }
      b.textContent = libelle;
      item.setAttribute("aria-label", n > 1 ? ("Messages, " + n + " non lus") : "Messages, 1 non lu");
    });
  if (!libelle) {
    document.querySelectorAll('#appNavV2 [data-v2-key="messages"], #appNav [data-screen="messages"]')
      .forEach(function (item) { item.setAttribute("aria-label", "Messages"); });
  }

  updateAppBadge();
}

// HTML de la liste de notifications (extrait pour pouvoir re-rendre le panneau
// en place lors d'un rafraîchissement Supabase / temps réel).
// Le texte d'une notification : ÉCHAPPÉ par défaut, HTML seulement si la
// notification vient d'un producteur de confiance.
//
// ⚠️ XSS STOCKÉE mesurée le 2026-08-29 : `_notifListHtml` insérait `n.text`
// brut. Or une notification venue de Supabase porte `notifications.content`,
// texte libre insérable par TOUT compte authentifié — même famille que
// `comment_interactions` et `event_reactions`. Une charge
// `<img src=x onerror=…>` s'exécutait dans le panneau de la victime ; vérifié
// par un test qui arme un marqueur global.
//
// ⚠️ Pourquoi PAS un `escapeHtml` global : les notifications LOCALES portent du
// HTML VOULU — `pushNotification` compose « Tu rejoins <b>…</b> » en ayant déjà
// échappé la partie variable, et le contenu de démonstration fait de même.
// Les échapper toutes afficherait « &lt;b&gt; » à l'écran.
//
// Le blob synchronisé et le cache local peuvent porter html:true ou kind:local.
// Ces indicateurs ne donnent aucun droit d'exécuter du HTML. Seul le gras sans
// attribut, utilisé par les notifications locales, est rétabli après neutralisation.
// Les entités restent intactes pour éviter le double échappement des pseudos.
// La promotion réserve une place. Seule la validation de l'organisateur
// confirme la participation. La cloche et le toast lisent aussi les anciennes notifications.
function _texteNotifListeAttente(n) {
  const texte = String(n.text || "");
  if (n.kind !== "event_update") return texte;
  const validation = "L’organisateur doit valider ta participation pour confirmer ton inscription.";
  const id = String(n.id || "");
  if (id.startsWith("n_pa_")) {
    return texte.replace(/ » : tu es inscrit·e !$/, " ». " + validation);
  }
  // Anciens clients, avant les notifications de promotion écrites par le serveur.
  if (!/^n_x[a-z0-9]+$/.test(id)) return texte;
  if (texte.endsWith(" t'a inscrit·e depuis la liste d'attente !") ||
      texte.endsWith(" une place s'est libérée, tu es inscrit·e !")) {
    return "Une place s’est libérée. " + validation;
  }
  const promotion = texte.match(/ a libéré une place : tu es inscrit·e à (« [\s\S]* ») !$/);
  return promotion ? "Une place s’est libérée pour " + promotion[1] + ". " + validation : texte;
}

function _notifTexteHtml(n) {
  if (!n) return "";
  var texte = _neutraliserBalisesNotif(_texteNotifListeAttente(n));
  // ⚠️ LE GRAS NU EST RÉTABLI POUR TOUTES (2026-11-27, sujet 144). La base compose
  // elle-même « t'invite à <b>titre</b> » et « a noté <b>titre</b> n/5 »
  // (`notifications_texte_serveur`) : la cloche affichait les balises en clair.
  // Sûr : tout chevron est neutralisé juste au-dessus, seul `<b>` / `</b>` SANS
  // attribut redevient une balise — `<b onclick=…>` et `<img …>` restent du texte.
  return texte.replace(/&lt;(\/?b)&gt;/g, "<$1>");
}

// 2026-11-13 (Benjamin) : les passions de l'émetteur ne s'affichent plus sous
// le texte d'une notification (« trop chargé »). _notifIdentiteHtml est retirée.

// LOT-26 (audit UX/UI du 2026-11-10, TRA-C14) : une publication qui plaît
// noyait le reste — une ligne par j'aime. Les j'aime (et les réactions) d'une
// même cible sont regroupés en UNE ligne, à la place de la plus récente :
// « Léa, Malik et 3 autres ont aimé ta publication ». Toucher la ligne ouvre la
// cible, comme avant ; elle est non lue si l'une des notifications l'est.
var _NOTIF_REGROUPABLES = { like: "ont aimé ta publication", reaction: "ont réagi à ta publication" };
// ⚠️ UN J'AIME D'ACTIVITÉ N'EST PAS UN J'AIME DE PUBLICATION (2026-11-27, sujet 133).
// La base n'a pas de genre dédié : le j'aime et la réaction d'une ACTIVITÉ
// arrivent en `like` / `reaction` avec ref = l'activité (« a aimé ton
// événement »). La cloche les jugeait comme des publications : « Publication
// introuvable ici », fiche jamais ouverte, regroupés en « ont aimé ta
// publication ». Vrai quand la cible n'est pas une publication connue mais une
// activité connue, ou que le texte serveur parle de « ton événement / activité ».
var _NOTIF_REGROUPABLES_ACTIVITE = { like: "ont aimé ton activité", reaction: "ont réagi à ton activité" };
function _notifViseActivite(n) {
  if (!n || !n.refId || ["like", "comment", "reaction"].indexOf(n.kind) < 0) return false;
  try {
    if (typeof findPostAnywhere === "function" && findPostAnywhere(n.refId)) return false;
    if (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(n.refId)) return true;
    return /ton (événement|activité)/.test(String(n.text || ""));
  } catch (e) { return false; }
}
// Les MESSAGES d'une même conversation tiennent sur UNE ligne (2026-12-21) :
// chaque message prévient désormais, et dix messages d'une discussion d'activité
// auraient fait dix lignes. Privé : « Léa t'a envoyé 3 messages » ; groupe ou
// activité : « 3 nouveaux messages dans <nom> ». Le genre de la conversation se
// lit dans la messagerie ; inconnue ici, dans le gabarit du serveur (« … a écrit
// dans un groupe »).
function _texteMessagesGroupes(x, noms) {
  // Des non lus : on ne compte QU'EUX (dix messages lus puis un neuf ne font pas
  // « 11 nouveaux messages »). Tous lus : le nombre gardé.
  var nonLus = x.membres.filter(function (m) { return m.unread; });
  var n = nonLus.length || x.membres.length, conv = null;
  if (n < 2) return _notifTexteAfficheHtml(nonLus[0] || x.tete);
  try { conv = (getConversations() || []).find(function (c) { return c && c.id === x.tete.refId; }) || null; } catch (e) {}
  var groupe = conv ? !!conv.isGroup : / dans /.test(String(x.tete.text || "").replace(/<[^>]*>/g, ""));
  if (!groupe) {
    // L'expéditeur pas encore en mémoire : le nom de la conversation, sinon le
    // texte du serveur (qui le nomme) suivi du nombre.
    var qui = (noms[0] && noms[0] !== "Quelqu'un") ? noms[0] : ((conv && conv.userName) || "");
    if (!qui) return _notifTexteAfficheHtml(x.tete) + " · " + n + " messages";
    return "<b>" + escapeHtml(qui) + "</b> t'a envoyé " + n + " messages";
  }
  return "<b>" + n + " nouveaux messages</b> dans "
    + (conv && conv.groupName ? "<b>" + escapeHtml(conv.groupName) + "</b>" : "un groupe");
}
function _regrouperNotifs(notifs) {
  var groupes = {}, sortie = [];
  (notifs || []).forEach(function (n) {
    if (!n || !(_NOTIF_REGROUPABLES[n.kind] || n.kind === "message") || !n.refId) { sortie.push(n); return; }
    var cle = n.kind + "|" + n.refId;
    if (!groupes[cle]) { groupes[cle] = { tete: n, membres: [n] }; sortie.push(groupes[cle]); }
    else groupes[cle].membres.push(n);
  });
  return sortie.map(function (x) {
    if (!x || !x.membres) return x;
    if (x.membres.length === 1) return x.tete;
    var vus = [], noms = [];
    x.membres.forEach(function (m) {
      var id = m.fromId || "";
      if (vus.indexOf(id) > -1) return;
      vus.push(id);
      var u = (typeof userById === "function" && id) ? userById(id) : null;
      noms.push((u && u.name) || "Quelqu'un");
    });
    var reste = noms.length - 2;
    var qui = noms.length === 1 ? "<b>" + escapeHtml(noms[0]) + "</b>"
      : noms.length === 2 ? "<b>" + escapeHtml(noms[0]) + "</b> et <b>" + escapeHtml(noms[1]) + "</b>"
      : "<b>" + escapeHtml(noms[0]) + "</b>, <b>" + escapeHtml(noms[1]) + "</b> et " + reste + " autre" + (reste > 1 ? "s" : "");
    var _libelles = _notifViseActivite(x.tete) ? _NOTIF_REGROUPABLES_ACTIVITE : _NOTIF_REGROUPABLES;
    var verbe = x.tete.kind === "message" ? ""
      : noms.length === 1 ? _libelles[x.tete.kind].replace(/^ont /, "a ") : _libelles[x.tete.kind];
    return Object.assign({}, x.tete, {
      unread: x.membres.some(function (m) { return m.unread; }),
      _texteGroupe: x.tete.kind === "message" ? _texteMessagesGroupes(x, noms) : qui + " " + verbe,
      _ids: x.membres.map(function (m) { return m.id; }),
    });
  });
}

function _notifListHtml(notifs) {
  notifs = _regrouperNotifs(notifs || []);
  if (!notifs.length) return `
    <div class="empty">
      <div class="empty-icon">🔕</div>
      <div class="empty-title">Tout est calme</div>
      <div class="empty-text">Tu es à jour, profite.</div>
    </div>`;
  return notifs.map(n => `
    <div class="notif-row ${n.unread ? "unread" : ""}" ${n.kind === "event_update" && n.refId ? 'data-sortie-modifiee="' + escapeHtml(n.refId) + '" data-compte="' + escapeHtml(MY_UID || "") + '"' : ""} onclick="clickNotif('${escapeJsArg(n.id)}', this.dataset)">
      ${_notifVisuelHtml(n)}
      <div class="notif-body">
        <div class="notif-text">${n._texteGroupe ? n._texteGroupe : _notifTexteAfficheHtml(n)}</div>
        ${_notifDemandeAbonnementHtml(n)}${_notifDemandeParticipationHtml(n)}
        <div class="notif-meta">${escapeHtml(fmtNotifHeure(n.createdAt))}</div>
      </div>
      ${n.unread ? '<div class="notif-dot"></div>' : ""}
    </div>`).join("");
}

// PHOTO DE L'ÉMETTEUR (2026-12-16, demande de Benjamin) : une notification qui
// vient d'une PERSONNE (j'aime, commentaire, abonnement, message, activité…)
// montre sa photo de profil, l'emoji du type passant en pastille dans le coin.
// Une notification sans personne (rappel, suggestion d'activités — `fromId`
// absent, « me », « system » ou mon propre compte) garde sa tuile emoji.
// Émetteur pas encore en mémoire : tuile emoji, puis `_notifResoudreNoms`
// résout le profil et repeint la liste.
function _notifEmetteurPersonne(n) {
  var id = n && n.fromId;
  if (!id || id === "me" || id === "system") return "";
  if (typeof MY_UID !== "undefined" && MY_UID && id === MY_UID) return "";
  return id;
}
// Notifications qui parlent d'une ACTIVITÉ elle-même (rappel, participation
// confirmée, modification, annulation, retour) : la photo de l'activité passe
// AVANT celle de la personne. Le résumé hebdomadaire (local, sans personne)
// porte `eventId`, l'activité qu'il met en avant.
var _NOTIF_KINDS_ACTIVITE = { event_reminder: 1, event_accepted: 1, event_update: 1, event_cancelled: 1, event_feedback: 1 };
function _notifPhotoActivite(evId) {
  try {
    if (!evId) return "";
    var ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(evId))
      || (typeof allEvents === "function" && (allEvents() || []).find(function (e) { return e && e.id === evId; })) || null;
    var photo = ev && typeof ev.coverUrl === "string" ? ev.coverUrl : "";
    if (!photo) return "";
    if (typeof urlMediaDirecte === "function") photo = urlMediaDirecte(photo);
    return passioThumb(photo, 192) || "";
  } catch (e) { return ""; }
}
// Un résumé hebdomadaire posé AVANT `eventId` (déc. 2026) : l'activité mise en
// avant se retrouve par son titre, le dernier <b>…</b> du texte (déjà échappé).
function _notifActiviteDuResume(n) {
  try {
    if (!n || typeof NOTIF_DIGEST_IRL_PREFIXE === "undefined" || String(n.id || "").indexOf(NOTIF_DIGEST_IRL_PREFIXE) !== 0) return "";
    var m = String(n.text || "").match(/<b>([^<]*)<\/b>\s*$/);
    if (!m || typeof allEvents !== "function") return "";
    var ev = (allEvents() || []).find(function (e) { return e && e.title && escapeHtml(e.title) === m[1]; });
    return ev ? ev.id : "";
  } catch (e) { return ""; }
}
function _notifVisuelHtml(n) {
  var ico = escapeHtml((n && n.emoji) || "✨");
  var pastille = '<span class="notif-avatar-badge" aria-hidden="true">' + ico + '</span>';
  var activite = n && (n.eventId || (_NOTIF_KINDS_ACTIVITE[n.kind] ? n.refId : "") || _notifActiviteDuResume(n));
  var photoAct = activite ? _cssUrl(_notifPhotoActivite(activite)) : null;
  if (photoAct) {
    return '<div class="notif-avatar notif-avatar-activite">'
      + '<div class="notif-activite-photo" style="background:url(\'' + _cssUrl(photoAct) + '\') center/cover, #ede9fe;"></div>'
      + pastille + '</div>';
  }
  var id = _notifEmetteurPersonne(n);
  var u = id && typeof userById === "function" ? userById(id) : null;
  if (!u) return '<div class="notif-icon">' + ico + '</div>';
  return '<div class="notif-avatar">'
    + '<div class="avatar" style="background:' + avatarBg(u) + ';">' + avatarInner(u) + '</div>'
    + pastille + '</div>';
}

// LOT-21 (audit UX/UI du 2026-11-10, TRA-C13) : au-delà d'une heure, l'heure
// seule (« 19:25 », « 00:30 ») ne disait pas de quel jour. Jours CALENDAIRES.
function fmtNotifHeure(ts) {
  if (!ts) return "";
  var t = typeof ts === "string" ? supaTs(ts) : Number(ts);
  if (!isFinite(t)) return "";
  if (Date.now() - t < 3600e3) return fmtTime(t);
  var d = new Date(t);
  var hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  var j = -joursCalendairesAvant(t);
  if (j <= 0) return "Aujourd'hui, " + hm;
  if (j === 1) return "Hier, " + hm;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + ", " + hm;
}

// Une demande d'abonnement (compte privé) se tranche DEPUIS la notification :
// deux boutons, puis le verdict en toutes lettres. `stopPropagation` : la ligne
// entière ouvre le profil de l'émetteur, le bouton ne doit pas aussi le faire.
// Le verdict mémorisé ne vaut que pour la demande qu'il a tranchée : l'identifiant
// de notification est DÉTERMINISTE par couple (`follows_notifier`), donc une
// NOUVELLE demande du même compte RAFRAÎCHIT la même ligne (`created_at = now()`).
// Un verdict plus ancien que la notification est périmé — sinon « Demande refusée »
// s'afficherait pour toujours, sans bouton (relecture audit-passio, 2026-09-11).
function _verdictDemandeAbonnement(n) {
  var traitees = (state.user && state.user.demandesAbonnementTraitees) || {};
  var memo = traitees[n.id];
  if (!memo) return null;
  if (typeof memo === "string") return memo;
  if (n.createdAt && memo.at && n.createdAt > memo.at) return null;
  return memo.verdict || null;
}
function _notifDemandeAbonnementHtml(n) {
  if (!n || n.kind !== "follow_request" || !n.fromId) return "";
  var verdict = _verdictDemandeAbonnement(n);
  if (verdict) return '<div class="notif-demande-verdict" style="font-size:12px;color:var(--muted);margin-top:4px;">Demande ' + escapeHtml(verdict) + '</div>';
  return '<div class="notif-demande-actions" style="display:flex;gap:8px;margin-top:8px;">'
    + '<button class="btn small primary" onclick="event.stopPropagation();accepterDemandeAbonnement(\'' + escapeJsArg(n.fromId) + '\',\'' + escapeJsArg(n.id) + '\')">Accepter</button>'
    + '<button class="btn small ghost" onclick="event.stopPropagation();refuserDemandeAbonnement(\'' + escapeJsArg(n.fromId) + '\',\'' + escapeJsArg(n.id) + '\')">Refuser</button>'
    + '</div>';
}

// DEMANDE DE PARTICIPATION (`event_join`, 2026-11-23, retour de Benjamin).
// Le serveur (`rencontres_prive.inscription_tracee`) écrit un texte SANS nom :
// « demande à participer à ton activité » — l'organisation ne savait pas QUI.
// Le nom (et le titre de l'activité) se recomposent ici, à partir de `fromId`
// et `refId` : jamais du `content`, que tout compte authentifié peut écrire.
function _notifEvenement(n) {
  try {
    if (!n || !n.refId) return null;
    return (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(n.refId))
      || (typeof allEvents === "function" && allEvents().find(function (e) { return e && e.id === n.refId; })) || null;
  } catch (e) { return null; }
}
function _notifNomEmetteur(n) {
  var u = (n && n.fromId && typeof userById === "function") ? userById(n.fromId) : null;
  return (u && u.name) || "";
}
function _notifTexteAfficheHtml(n) {
  if (n && n.kind === "event_join" && n.fromId) {
    var nom = _notifNomEmetteur(n) || "Quelqu'un";
    var ev = _notifEvenement(n);
    return "<b>" + escapeHtml(nom) + "</b> demande à participer à "
      + (ev && ev.title ? "<b>" + escapeHtml(ev.title) + "</b>" : "ton activité");
  }
  return _notifTexteHtml(n);
}
window._notifTexteAfficheHtml = _notifTexteAfficheHtml;

// Les émetteurs inconnus ici (profil jamais croisé) : un seul aller-retour
// `profiles`, puis la liste ouverte est repeinte avec les noms.
function _notifResoudreNoms(ns) {
  try {
    if (!window._supaReal || typeof _resolveProfilesByIds !== "function") return Promise.resolve();
    // Tout émetteur PERSONNE encore inconnu (photo de la notification), pas
    // seulement celui d'une demande de participation (son nom).
    var ids = (ns || []).filter(function (n) { return _notifEmetteurPersonne(n) && !_notifNomEmetteur(n); })
      .map(function (n) { return n.fromId; });
    if (!ids.length) return Promise.resolve();
    return _resolveProfilesByIds(ids).then(function () {
      var list = document.querySelector(".notif-list");
      if (list) list.innerHTML = _notifListHtml(state.notifications);
    }).catch(function (e) { try { diagLog("notifs : noms — " + (e && e.message)); } catch (_) {} });
  } catch (e) { return Promise.resolve(); }
}

// Valider / Refuser DEPUIS la notification, comme une demande d'abonnement.
// Seule l'organisation de l'activité voit les boutons (le serveur refuse de
// toute façon : `valider_participant` exige `organise_activite`).
function _notifDemandeParticipationHtml(n) {
  if (!n || n.kind !== "event_join" || !n.fromId || !n.refId || !n.fromSupabase) return "";
  var verdict = _verdictDemandeAbonnement(n);
  if (verdict) return '<div class="notif-demande-verdict" style="font-size:12px;color:var(--muted);margin-top:4px;">Participation ' + escapeHtml(verdict) + '</div>';
  var ev = _notifEvenement(n);
  if (ev && typeof _canManageEvent === "function" && !_canManageEvent(ev)) return "";
  return '<div class="notif-demande-actions" style="display:flex;gap:8px;margin-top:8px;">'
    + '<button class="btn small primary" onclick="event.stopPropagation();repondreDemandeParticipation(\'' + escapeJsArg(n.refId) + '\',\'' + escapeJsArg(n.fromId) + '\',\'' + escapeJsArg(n.id) + '\',true)">Valider</button>'
    + '<button class="btn small ghost" onclick="event.stopPropagation();repondreDemandeParticipation(\'' + escapeJsArg(n.refId) + '\',\'' + escapeJsArg(n.fromId) + '\',\'' + escapeJsArg(n.id) + '\',false)">Refuser</button>'
    + '</div>';
}
async function repondreDemandeParticipation(eventId, uid, notifId, accepter) {
  if (!window._supaReal || typeof supa === "undefined" || !supa) { toast("Connexion requise"); return false; }
  try {
    var r = await supa.rpc("valider_participant", { p_event_id: eventId, p_user_id: uid, p_accepter: !!accepter });
    if (r && r.error) {
      try { diagLog("notifs : valider_participant — " + (r.error.code || "") + " " + r.error.message); } catch (_) {}
      toast("Modification non confirmée — réessaie");
      return false;
    }
    // `false` : la demande n'existe plus (annulée entre-temps, activité close).
    if (!r || r.data !== true) {
      _demandeAbonnementTraitee(notifId, "déjà traitée");
      toast("Cette demande n'est plus en attente");
      return false;
    }
    _demandeAbonnementTraitee(notifId, accepter ? "validée" : "refusée");
    if (accepter) _pousserPushNotif(uid, "event_accepted", "", eventId);
    toast(accepter ? "Participation validée" : "Demande refusée");
    return true;
  } catch (e) {
    try { diagLog("notifs : valider_participant — " + (e && e.message)); } catch (_) {}
    toast("Modification non confirmée — réessaie");
    return false;
  }
}
window.repondreDemandeParticipation = repondreDemandeParticipation;

// Fusionne des notifications Supabase dans l'état local (priorité Supabase,
// dédup par id, tri par date), met à jour le badge cloche et rafraîchit le
// panneau s'il est ouvert. Utilisé au boot, à l'ouverture du panneau et en
// temps réel. Remplace la fusion qui dormait dans le code mort de supaInit.
// Le texte d'une notification DISTANTE est écrit par un autre compte : la ligne
// `notifications.content` est insérable par n'importe quel compte authentifié
// (cf. NOTIF-FORGE-009). Or `_notifListHtml` rend ce texte en HTML — c'est un
// choix délibéré pour les notifications LOCALES, qui posent un `<b>` autour d'un
// contenu déjà échappé à la construction. Une notification distante n'a, elle,
// aucune raison légitime de porter du balisage : `supaInsertNotif` compose
// `escapeHtml(nom) + " " + libellé`.
//
// ⚠️ On NEUTRALISE les chevrons plutôt que d'appliquer `escapeHtml` : le nom de
// l'émetteur est DÉJÀ échappé côté émetteur, donc un second échappement
// afficherait « Ben&#39;j » à l'écran au lieu de « Ben'j ». Ici les entités
// existantes ne sont pas touchées, et `<img onerror=…>` devient du texte inerte.
function _neutraliserBalisesNotif(t) {
  return String(t == null ? "" : t).replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// LOT-7 (audit UX/UI du 2026-11-10, MSG-C02) — LA SOURDINE D'UNE CONVERSATION.
// « Couper les notifications » posait `_muted` et rien ne le lisait : son, cloche,
// badge et titre continuaient. Une conversation en sourdine : ni son, ni entrée
// de cloche, ni unité aux badges ; sa ligne garde son point non lu.
function convEnSourdine(convId) {
  if (!convId) return false;
  try {
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    return !!(c && (c._muted || c.muted));
  } catch (e) { return false; }
}

function mergeSupaNotifs(ns) {
  if (!ns || !ns.length) return;
  // Point de passage UNIQUE des notifications distantes : la lecture REST
  // (supaLoadNotifications) et le temps réel arrivent tous deux ici. Sanitiser
  // au point d'entrée plutôt qu'au rendu couvre aussi les chemins futurs.
  ns.forEach(function (n) {
    if (n && n.fromSupabase) n.text = _neutraliserBalisesNotif(n.text);
  });
  // « a accepté ta demande d'abonnement » : la demande devient un abonnement,
  // sans attendre le prochain démarrage (où supaLoadFollowing le ferait aussi).
  try {
    var attente = (state.user && state.user.followingPending) || [];
    if (attente.length) {
      var promus = 0;
      ns.forEach(function (n) {
        if (!n || n.kind !== "follow" || !n.fromId || !/accept/i.test(String(n.text || ""))) return;
        if (attente.indexOf(n.fromId) < 0) return;
        state.user.followingPending = attente.filter(function (id) { return id !== n.fromId; });
        state.user.following = state.user.following || [];
        if (state.user.following.indexOf(n.fromId) < 0) state.user.following.push(n.fromId);
        attente = state.user.followingPending;
        promus++;
      });
      // Les boutons À L'ÉCRAN suivent (2026-11-27) : « Demande envoyée » restait
      // affiché sur une bobine ou une suggestion jusqu'au prochain rendu.
      if (promus && typeof repeindreBoutonsSuiviVisibles === "function") { try { repeindreBoutonsSuiviVisibles(); } catch (e) {} }
    }
    // Une demande d'abonnement RAFRAÎCHIE (même id, date plus récente que le
    // verdict mémorisé) est une nouvelle demande : le verdict d'avant est périmé.
    var traitees = (state.user && state.user.demandesAbonnementTraitees) || null;
    if (traitees) {
      ns.forEach(function (n) {
        if (!n || n.kind !== "follow_request" || !traitees[n.id]) return;
        var memo = traitees[n.id];
        if (memo && typeof memo === "object" && memo.at && n.createdAt && n.createdAt > memo.at) delete traitees[n.id];
      });
    }
  } catch (e) { try { diagLog("notifs : fusion des demandes acceptées — " + (e && e.message)); } catch (_) {} }
  // Ignorer les notifs émises par un utilisateur bloqué (modération)
  if (typeof isBlocked === "function") ns = ns.filter(n => !isBlocked(n.fromId));
  // LOT-7 (MSG-C02) : un message d'une conversation EN SOURDINE n'entre pas dans
  // la cloche — l'expéditeur l'écrit en base sans connaître ce réglage local.
  ns = ns.filter(n => !(n && n.kind === "message" && convEnSourdine(n.refId)));
  if (!ns.length) return;
  // Un message de la conversation OUVERTE à l'écran est lu en direct (2026-12-21) :
  // sa notification, que l'expéditeur écrit en base APRÈS le message, n'allume pas
  // la cloche et passe « lue » en base. Décidé ICI, sur l'écran de CET appareil —
  // jamais sur la charge d'un message diffusé, qu'un membre peut forger.
  try {
    const _ouverte = window._openedConvId || "";
    const _lusEnDirect = [];
    if (_ouverte) ns.forEach(n => {
      if (!n || n.kind !== "message" || !n.unread || n.refId !== _ouverte) return;
      n.unread = false;
      _rememberSeenNotif(n.id, n.createdAt);
      if (n.fromSupabase) _lusEnDirect.push(n.id);
    });
    if (_lusEnDirect.length && typeof supaMarkNotifsSeen === "function") supaMarkNotifsSeen(_lusEnDirect);
  } catch (e) { try { diagLog("notifs : message lu en direct — " + (e && e.message)); } catch (_) {} }
  // Mémoire locale des notifs déjà vues : même si le `seen` Supabase n'a pas
  // été persisté (ou pas encore propagé), une notif vue ici ne doit JAMAIS
  // revenir en non-lue → on force `unread=false`. (Bug « les mêmes notifs
  // réapparaissent à chaque ouverture ».)
  // ⚠️ SAUF UNE LIGNE RAFRAÎCHIE (2026-11-27, sujet 142) : la base réécrit le MÊME
  // identifiant pour une seconde annulation (`n_pi_…`, après réactivation) ou une
  // seconde promotion (`n_pa_…`), avec `seen = false` et une date neuve. La mémoire
  // la forçait « lue » : ni pastille, ni surlignage — on venait à une activité
  // réannulée. La date VUE est mémorisée avec l'identifiant (`seenNotifAt`) : une
  // ligne non lue PLUS RÉCENTE que ce qu'on a vu est une nouvelle. Un identifiant
  // de l'ancienne mémoire (sans date) reste lu, comme avant.
  const _seenSet = new Set((state.user && state.user.seenNotifIds) || []);
  const _seenAt = (state.user && state.user.seenNotifAt) || {};
  ns.forEach(n => {
    if (!n || !_seenSet.has(n.id)) return;
    const vuA = _seenAt[n.id];
    if (n.unread && typeof vuA === "number" && typeof n.createdAt === "number" && n.createdAt > vuA) { _oublierNotifVue(n.id); return; }
    n.unread = false;
  });
  const localOnly = (state.notifications || []).filter(n => !n.fromSupabase);
  const byId = new Map();
  [...ns, ...localOnly].forEach(n => { if (n && n.id && !byId.has(n.id)) byId.set(n.id, n); });
  state.notifications = _bornerNotifs([...byId.values()]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
  try { saveState(); } catch(e) {}
  try { renderBell(); } catch(e) {}
  const list = document.querySelector(".notif-list");
  if (list) list.innerHTML = _notifListHtml(state.notifications);
  _notifResoudreNoms(state.notifications);
}

// La cloche garde 50 LIGNES. Les messages d'une même conversation n'en font
// qu'une (`_regrouperNotifs`) et ne comptent donc qu'une fois : sans cela, une
// discussion d'activité bavarde chassait j'aime, abonnements et rappels de la
// liste (2026-12-21, chaque message prévient). Au plus NOTIF_MESSAGES_PAR_CONV
// messages gardés par conversation ; `triees` : du plus récent au plus ancien.
var NOTIF_LIGNES_MAX = 50;
var NOTIF_MESSAGES_PAR_CONV = 20;
function _bornerNotifs(triees) {
  var parConv = {}, lignes = 0;
  return (triees || []).filter(function (n) {
    if (!n) return false;
    if (n.kind === "message" && n.refId) {
      var deja = parConv[n.refId];
      if (deja === -1) return false;                       // sa ligne n'a pas tenu dans les 50
      if (deja) { parConv[n.refId] = deja + 1; return deja < NOTIF_MESSAGES_PAR_CONV; }
      if (lignes >= NOTIF_LIGNES_MAX) { parConv[n.refId] = -1; return false; }
      parConv[n.refId] = 1; lignes++;
      return true;
    }
    return ++lignes <= NOTIF_LIGNES_MAX;
  });
}

// Ouvrir une conversation, c'est avoir lu ses messages : leurs notifications
// passent « lues », ici et en base, en UN appel (2026-12-21). Rend leur nombre.
function marquerNotifsMessageLues(convId) {
  if (!convId || !state || !Array.isArray(state.notifications)) return 0;
  var supaIds = [], n = 0;
  state.notifications.forEach(function (x) {
    if (!x || x.kind !== "message" || x.refId !== convId || !x.unread) return;
    x.unread = false; n++;
    _rememberSeenNotif(x.id, x.createdAt);
    if (x.fromSupabase) supaIds.push(x.id);
  });
  if (!n) return 0;
  if (supaIds.length && typeof supaMarkNotifsSeen === "function") { try { supaMarkNotifsSeen(supaIds); } catch (e) {} }
  try { saveState(); } catch (e) {}
  try { renderBell(); } catch (e) {}
  return n;
}
window.marquerNotifsMessageLues = marquerNotifsMessageLues;

// LOT-21 (TRA-C28) : après un refus, aucun endroit ne disait si le téléphone
// autorise les notifications. Une ligne d'état, lue sur `Notification.permission`
// (aucune demande système n'est faite ici).
function _etatPermissionNotifHtml() {
  try {
    if (typeof Notification === "undefined" || !Notification.permission) return "";
    var p = Notification.permission;
    if (p === "granted") return '<div class="notif-permission" data-permission="granted">Notifications du téléphone : autorisées.</div>';
    if (p === "denied") return '<div class="notif-permission" data-permission="denied">Notifications du téléphone : bloquées. Pour les réactiver, ouvre les réglages de ton navigateur (ou de ton téléphone) pour PASSIO, puis « Notifications ».</div>';
    return '<div class="notif-permission" data-permission="default">Notifications du téléphone : pas encore activées. PASSIO te les proposera au bon moment (rappel d\'une activité, premier message).</div>';
  } catch (e) { return ""; }
}

function openNotifications() {
  const notifs = state.notifications || [];
  const html = `
    <div class="modal-handle"></div>
    <div class="modal-title">Notifications</div>
    <div class="modal-subtitle">Ce qui s'est passé pendant que tu vivais ta vraie vie.</div>
    <div class="notif-list">
      ${_notifListHtml(notifs)}
    </div>
    ${_etatPermissionNotifHtml()}
    <div style="display:flex;gap:8px;margin-top:14px;">
      <button class="btn primary block" onclick="closeModal()">Fermer</button>
    </div>
  `;
  // LOT-21 (TRA-C13) : « Tout marquer lu » n'avait plus rien à faire — ouvrir le
  // panneau marque déjà tout lu (`_resetNotifBadge`). Un seul bouton : « Fermer ».
  openModal(html);
  // Rafraîchir depuis Supabase à l'ouverture : garantit l'affichage des notifs
  // reçues même si le realtime ne les a pas livrées. La liste se met à jour en
  // place via mergeSupaNotifs (pas de réouverture de modal). Puis on remet le
  // badge à zéro (les lignes affichées gardent leur surlignage pour CETTE vue).
  if (typeof supa !== "undefined" && supa && typeof MY_UID !== "undefined" && MY_UID
      && typeof supaLoadNotifications === "function") {
    supaLoadNotifications()
      .then(ns => { if (ns && ns.length) mergeSupaNotifs(ns); _resetNotifBadge(); })
      .catch(() => { _resetNotifBadge(); });
  } else {
    _resetNotifBadge();
  }
}

// Remet le compteur (badge cloche) à zéro : marque toutes les notifs comme lues
// et synchronise le « seen » côté Supabase, sans re-rendre la liste affichée
// (le surlignage des nouvelles reste visible le temps de cette ouverture).
function _resetNotifBadge() {
  let changed = false;
  const supaIds = [];
  (state.notifications || []).forEach(n => {
    if (n.unread) {
      n.unread = false; changed = true;
      _rememberSeenNotif(n.id, n.createdAt);
      if (n.fromSupabase) supaIds.push(n.id);
    }
  });
  // Sync « seen » côté Supabase en UN seul appel (cross-appareil).
  if (supaIds.length && typeof supaMarkNotifsSeen === "function") { try { supaMarkNotifsSeen(supaIds); } catch (e) {} }
  if (changed) { try { saveState(); } catch (e) {} try { renderBell(); } catch (e) {} }
}

// Mémorise localement qu'une notif a été vue (anti-réapparition). Borné à 300
// ids pour ne pas gonfler indéfiniment le localStorage.
// `vueA` : la date de la notification VUE (sujet 142) — une réécriture plus récente
// du même identifiant redevient une nouvelle.
function _rememberSeenNotif(id, vueA) {
  if (!id || !state.user) return;
  if (!Array.isArray(state.user.seenNotifIds)) state.user.seenNotifIds = [];
  if (state.user.seenNotifIds.indexOf(id) === -1) {
    state.user.seenNotifIds.push(id);
    if (state.user.seenNotifIds.length > 300) state.user.seenNotifIds = state.user.seenNotifIds.slice(-300);
  }
  if (typeof vueA === "number") {
    if (!state.user.seenNotifAt || typeof state.user.seenNotifAt !== "object") state.user.seenNotifAt = {};
    if (!(state.user.seenNotifAt[id] >= vueA)) state.user.seenNotifAt[id] = vueA;
    // Bornée comme la liste : rien ne survit à son identifiant.
    var garder = new Set(state.user.seenNotifIds);
    Object.keys(state.user.seenNotifAt).forEach(function (k) { if (!garder.has(k)) delete state.user.seenNotifAt[k]; });
  }
}
// Une ligne rafraîchie par la base n'est plus « vue » : elle sort des deux mémoires.
function _oublierNotifVue(id) {
  if (!id || !state.user) return;
  if (Array.isArray(state.user.seenNotifIds)) state.user.seenNotifIds = state.user.seenNotifIds.filter(function (x) { return x !== id; });
  if (state.user.seenNotifAt && typeof state.user.seenNotifAt === "object") delete state.user.seenNotifAt[id];
}

function markNotifRead(id) {
  const n = state.notifications.find(x => x.id === id);
  if (n) {
    n.unread = false;
    _rememberSeenNotif(id, n.createdAt);
    saveState();
    renderBell();
    // Re-render en place (pas de réouverture → évite un re-fetch Supabase).
    const list = document.querySelector(".notif-list");
    if (list) list.innerHTML = _notifListHtml(state.notifications);
    // Sync Supabase si c'est une notif Supabase
    if (n.fromSupabase && typeof supaMarkNotifSeen === "function") {
      supaMarkNotifSeen(id);
    }
  }
}

// Clic sur une notif (panneau OU toast) : marque lu + emmène vers le contenu.
function clickNotif(id, ligne) {
  // Au démarrage, la synchronisation du compte peut renouveler la liste entre
  // son affichage et l'appui. La ligne garde la référence à relire en base.
  if (ligne && ligne.sortieModifiee && ligne.compte !== (MY_UID || "")) return;
  const n = (state.notifications || []).find(x => x.id === id)
    || (ligne && ligne.sortieModifiee && { kind: "event_update", refId: ligne.sortieModifiee });
  // La ligne d'une conversation porte TOUS ses messages (`_regrouperNotifs`).
  if (n && n.kind === "message" && n.refId) marquerNotifsMessageLues(n.refId);
  markNotifRead(id);
  openNotifTarget(n);
}

// Navigue vers l'action d'une notification selon son type.
//  like/comment/mention/reaction → le post concerné (ref_id)
//  follow                        → le profil de l'émetteur
//  event_join                    → la fiche événement
//  message                       → la conversation
function openNotifTarget(n) {
  if (!n) return;
  // Un j'aime / une réaction / un commentaire sur une ACTIVITÉ ouvre sa fiche (sujet 133).
  if (_notifViseActivite(n)) {
    if (!_ouvrirLienActivite(n.refId, null, { relire: !!window._supaReal, fermerModale: true })) {
      // Identifiant hors du format des liens (activité locale) : la fiche directement.
      try { closeModal(); } catch (e) {}
      if (typeof openEventDetails === "function") openEventDetails(n.refId);
    }
    return;
  }
  // Une MENTION vise un groupe ou une publication — parfois celle d'un compte
  // dont le fil n'a pas chargé la page : elle est cherchée en base avant d'être
  // ouverte (js/mentions-publications.js, 2026-12-12). En mémoire, supprimée ou
  // hors serveur : le chemin ci-dessous, inchangé.
  if (n.kind === "mention") {
    try { if (window.PassioMentions && PassioMentions.ouvrirNotification(n)) return; } catch (e) {}
  }
  // LOT-21 (audit UX/UI du 2026-11-10, TRA-C12) : toucher une notification
  // dont la cible a disparu fermait le panneau et laissait sur le fil, sans un
  // mot (`openPost` et consorts sortent en silence). On vérifie AVANT de fermer ;
  // une cible absente le dit, et le panneau reste ouvert.
  const manque = _cibleNotifAbsente(n);
  if (manque) { toast(manque); return; }
  // « Annulée » et « participation confirmée » disent, comme « modifiée », que
  // l'activité N'EST PLUS celle qu'on a en mémoire (2026-11-27) : la fiche
  // s'ouvrait sur l'ancienne copie — ni mention « annulée », ni adresse pourtant
  // accordée. Sous le serveur, les trois se relisent avant de s'ouvrir ; hors
  // serveur, « modifiée » garde son chemin et les deux autres le leur (plus bas).
  if (n.kind === "event_update" || ((n.kind === "event_cancelled" || n.kind === "event_accepted")
      && window._supaReal && n.refId && LIEN_COURT_ID_RE.test(n.refId))) {
    // La fiche remplace la cloche dans l'historique une fois sa lecture finie.
    // Fermer plus tôt déclencherait un retour qui annule cette lecture.
    _ouvrirLienActivite(n.refId, null, { relire: !!window._supaReal, fermerModale: true });
    return;
  }
  try { closeModal(); } catch (e) {}
  const ref = n.refId, from = n.fromId;
  switch (n.kind) {
    case "like":
    case "comment":
    case "mention":
    case "reaction":
      if (ref && typeof openPost === "function") openPost(ref);
      break;
    case "follow":
    case "follow_request":
      if ((from || ref) && typeof openUserProfile === "function") openUserProfile(from || ref);
      break;
    // Une demande de participation ouvre la fiche ET, pour l'organisation, la
    // liste de validation par-dessus (avant : la fiche seule, sans rien à faire).
    case "event_join":
      if (ref && typeof openEventDetails === "function") openEventDetails(ref);
      try {
        const evj = _notifEvenement(n);
        if (ref && evj && typeof _canManageEvent === "function" && _canManageEvent(evj)
            && typeof openEventParticipantValidation === "function") openEventParticipantValidation(ref, from);
      } catch (e) { try { diagLog("notifs : validation — " + (e && e.message)); } catch (_) {} }
      break;
    case "event_accepted":
      _ouvrirLienActivite(ref);
      break;
    case "event_comment":
    case "event_cancelled":
    case "event_reminder":
    // Invitation directe reçue d'un abonnement (mécanique Partiful) : on ouvre la
    // fiche, où le sélecteur de RSVP attend déjà.
    case "event_invite":
    // Note reçue sur MON événement → la fiche, qui porte la moyenne.
    case "event_feedback":
      if (ref && typeof openEventDetails === "function") openEventDetails(ref);
      break;
    case "message":
      if (ref && typeof openConversation === "function") openConversation(ref);
      break;
    case "live_video":
      if (ref && typeof joinVideoLive === "function") joinVideoLive(ref);
      break;
    // ⚠️ « Nouvelle étape d'un carnet en direct » n'ouvre plus rien : le viewer
    // a été retiré (§6). Les notifications déjà reçues restent affichées — les
    // effacer serait détruire l'historique de quelqu'un — mais les toucher
    // ramène simplement au fil, via la redirection de `goTo("cdv")`.
    case "cdv_live_step":
      if (typeof goTo === "function") goTo("feed");
      break;
    default:
      // Notif locale / type inconnu : pas de cible précise, on n'ouvre rien.
      break;
  }
}

// Rend le message à dire quand la cible d'une notification n'existe plus ici,
// sinon "". Seules les cibles qui se cherchent EN MÉMOIRE sont jugées (une
// cible inconnue de ce type n'est pas déclarée absente).
function _cibleNotifAbsente(n) {
  try {
    const ref = n && n.refId;
    switch (n && n.kind) {
      case "like": case "comment": case "mention": case "reaction":
        if (!ref) return "";
        // Une pierre tombale le PROUVE ; une publication simplement absente de
        // la mémoire peut exister en base (la mention sur la publication d'un
        // autre) : on le dit sans l'affirmer.
        if (typeof postSupprime === "function" && postSupprime(ref)) return "Cette publication n'existe plus";
        return (typeof findPostAnywhere === "function" && !findPostAnywhere(ref)) ? "Publication introuvable ici — elle a peut-être été supprimée" : "";
      case "event_update":
        if (window._supaReal && LIEN_COURT_ID_RE.test(ref || "")) return "";
        // Hors connexion serveur, seule une sortie locale peut être ouverte.
      case "event_cancelled": case "event_accepted":
        // Relues avant d'être ouvertes, comme « modifiée » (`openNotifTarget`) :
        // la mémoire seule ne dit pas qu'elles n'existent plus.
        if ((n.kind === "event_cancelled" || n.kind === "event_accepted") && window._supaReal && LIEN_COURT_ID_RE.test(ref || "")) return "";
      case "event_join": case "event_comment":
      case "event_reminder": case "event_invite": case "event_feedback": {
        if (!ref) return "";
        const ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(ref))
          || (typeof allEvents === "function" && allEvents().find(function (e) { return e && e.id === ref; }));
        return ev ? "" : "Cette activité n'existe plus";
      }
      // `message` n'est pas jugé : une conversation NEUVE arrive souvent avant
      // la relecture de la liste, et `openConversation` sait l'aller chercher.
      case "moderation":
        return "Décision de modération : la publication concernée a été retirée. Pour la contester, écris à l'équipe depuis « Aide et retour ».";
      default:
        return "";
    }
  } catch (e) { return ""; }
}

function markAllNotifsRead() {
  const supaIds = [];
  state.notifications.forEach(n => {
    n.unread = false;
    _rememberSeenNotif(n.id, n.createdAt);
    if (n.fromSupabase) supaIds.push(n.id);
  });
  // ⚠️ Bug historique : « Tout marquer lu » ne synchronisait PAS le `seen` côté
  // Supabase → au rechargement les notifs revenaient en non-lues. On persiste
  // désormais en base (et localement via seenNotifIds).
  if (supaIds.length && typeof supaMarkNotifsSeen === "function") { try { supaMarkNotifsSeen(supaIds); } catch (e) {} }
  saveState();
  renderBell();
  closeModal();
  toast("Notifications marquées comme lues", "info");
}

// ⚠️ `opts.id` REND LA NOTIFICATION LOCALE DÉDUPLICABLE (2026-09-09). Une
// notification de message existe désormais des DEUX côtés : locale ici (appli
// ouverte, réception temps réel) et en base côté expéditeur (`_notifierMessage`,
// pour l'appli FERMÉE). Les deux portent le MÊME identifiant déterministe, donc
// celle qui arrive en second est ignorée — sans lui la cloche affichait deux
// fois le même message. `opts.kind`/`opts.refId` donnent sa CIBLE à la
// notification locale (`openNotifTarget` sait ouvrir une conversation) ; sans
// eux le kind reste `local`, sans cible, comme avant.
function pushNotification(text, emoji = "✨", fromId = "me", opts) {
  state.notifications = state.notifications || [];
  var _id = (opts && opts.id) ? String(opts.id) : uid();
  if (state.notifications.some(function (n) { return n && n.id === _id; })) return;
  state.notifications.unshift({
    id: _id, kind: (opts && opts.kind) || "local", refId: (opts && opts.refId) || null,
    fromId, text, createdAt: Date.now(), unread: true, emoji,
    // Ce texte est composé ICI, ses parties variables déjà échappées par
    // l'appelant ; seul le gras sans attribut survit au rendu `_notifTexteHtml`.
    html: true,
  });
  saveState();
  renderBell();
}

// ======== QUESTS ========
// ADR-009 : les quêtes/défis ont été retirés du cœur produit avec le Wallet, les
// points et les Passia. Aucune récompense n'est plus attribuée. Les clés `quests`
// d'un ancien état local restent tolérées par loadState mais ne sont plus lues.

// ======== ACTIVATION CLAVIER GÉNÉRIQUE des [role="button"] non natifs ========
// Topbar, barre IRL, éléments générés… : tout div role="button" tabindex="0"
// s'active à Entrée/Espace via ce délégué unique (les .nav-item ont déjà leur
// listener dédié — ci-dessous pour `#appNav`, dans ui-v2-shell.js pour
// `#appNavV2` → exclus pour ne pas activer deux fois).
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
  const cible = e.target;
  // ⚠️ ASTRA-13 (2026-09-15) : UNE TOUCHE DANS UN CHAMP N'ACTIVE JAMAIS UN
  // ANCÊTRE. Le fond de modale (`#modalBackdrop`, `onclick`) était rendu
  // `role="button"` au démarrage — vide, donc « feuille » — puis rempli : Espace
  // dans son textarea remontait ici, `closest()` trouvait le fond, `click()`
  // FERMAIT la modale et la frappe était avalée. Un champ éditable garde ses
  // touches, et une activation ne vaut que pour l'élément FOCALISÉ lui-même.
  if (!cible || !cible.closest) return;
  const tagCible = cible.tagName;
  if (tagCible === "INPUT" || tagCible === "TEXTAREA" || tagCible === "SELECT" || cible.isContentEditable) return;
  const el = cible.closest('[role="button"],[data-clavier]');
  if (!el || el === document.body) return;
  // Un élément tabulable (DEV-02) ne s'active que s'il EST l'élément focalisé :
  // Entrée sur un bouton qu'il contient reste l'affaire de ce bouton.
  if (el !== cible) return;
  const tag = el.tagName;
  if (tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "TEXTAREA") return; // natifs : déjà gérés
  if (el.classList.contains("nav-item")) return; // listener dédié (plus bas, ou ui-v2-shell.js)
  e.preventDefault(); // Espace ne doit pas défiler la page
  el.click();
});

// ======== DEV-02 : TOUT CE QUI SE CLIQUE SE TABULE (2026-09-15) ========
// ⚠️ ~95 gabarits `<div onclick>` (cartes du fil, rencontres, conversations,
// stories, réglages) n'avaient ni `tabindex` ni `role` : inaccessibles au
// clavier et invisibles pour un lecteur d'écran, alors que le délégué
// ci-dessus sait déjà les activer dès qu'ils portent `role="button"`. Plutôt
// que 95 retouches de gabarit (dont chaque nouveau gabarit oublierait la
// sienne), UNE règle mécanique : tout élément non natif qui porte un
// `onclick` reçoit `role="button"` et `tabindex="0"` — au démarrage, puis à
// chaque nœud ajouté (les écrans sont peints par `innerHTML`).
// Ce qui est EXCLU, et pourquoi : les natifs (bouton, lien, champ — déjà
// tabulables) ; les `.nav-item` (écouteur dédié) ; un `onclick` qui ne fait
// QUE `event.stopPropagation()` (une enveloppe, pas une commande) ; un
// élément qui porte déjà un rôle ou un tabindex (choix explicite du gabarit).
// ⚠️ Pas de `requestAnimationFrame` (une page qui ne compose pas de frames ne
// le déclenche pas) : les mutations sont regroupées par microtâche.
(function () {
  var NON_NATIFS = { DIV: 1, SPAN: 1, LI: 1, IMG: 1, SECTION: 1, ARTICLE: 1, TD: 1, TR: 1, P: 1, LABEL: 0 };
  function rendreTabulable(el) {
    if (!el || !NON_NATIFS[el.tagName]) return;
    if (el.hasAttribute("role") || el.hasAttribute("tabindex") || el.classList.contains("nav-item")) return;
    var h = el.getAttribute("onclick") || "";
    if (/^\s*event\.stopPropagation\(\)\s*;?\s*$/.test(h)) return;
    // ⚠️ ASTRA-13 : le FOND d'une modale ou d'une feuille (`onclick` = fermer au
    // clic dehors) n'est pas une commande, c'est une enveloppe de dialogue —
    // vide au démarrage, remplie ensuite. Jamais tabulable, jamais un bouton.
    if (el.classList.contains("modal-backdrop") || el.querySelector('[role="dialog"],[aria-modal="true"]')) return;
    el.setAttribute("tabindex", "0");
    el.setAttribute("data-tabulable", "1"); // posé par cette règle, pas par le gabarit
    // ⚠️ UN CONTENEUR QUI PORTE DES COMMANDES N'EST PAS UN BOUTON (ARIA : un
    // bouton ne contient pas d'élément interactif). Une section repliable des
    // Paramètres, une carte du fil avec ses boutons « J'aime » et « Commenter »
    // deviennent TABULABLES (Entrée/Espace les activent, `data-clavier`) mais ne
    // prennent pas `role="button"` — sinon leur nom accessible avale tout leur
    // texte et un `getByRole("button", { name })` désigne deux éléments (mesuré :
    // « Support › Feedback & aide » contre « Conditions générales »).
    if (el.querySelector('button,a[href],input,select,textarea,[onclick],[role="button"]')) { el.setAttribute("data-clavier", "1"); return; }
    el.setAttribute("role", "button");
  }
  function balayer(racine) {
    try {
      if (racine.nodeType !== 1) return;
      if (racine.hasAttribute("onclick")) rendreTabulable(racine);
      var l = racine.querySelectorAll("[onclick]");
      for (var i = 0; i < l.length; i++) rendreTabulable(l[i]);
      // ⚠️ ASTRA-13 : UN BOUTON QUI SE REMPLIT DE COMMANDES REDEVIENT UN CONTENEUR.
      // Un élément promu `role="button"` quand il était vide (un panneau peint en
      // deux temps) reçoit ensuite des champs et des boutons : son rôle doit
      // suivre, sinon Entrée/Espace dans un de ses champs l'« activent ». Seuls
      // les rôles posés par CETTE règle sont repris (`data-tabulable`).
      var parent = racine.parentElement ? racine.parentElement.closest('[role="button"][data-tabulable]') : null;
      if (parent && parent.querySelector('button,a[href],input,select,textarea,[onclick],[role="button"]')) {
        parent.removeAttribute("role"); parent.setAttribute("data-clavier", "1");
      }
    } catch (e) {}
  }
  window._rendreCliquablesAccessibles = balayer;
  var enAttente = [], planifie = false;
  function traiter() { planifie = false; var l = enAttente; enAttente = []; for (var i = 0; i < l.length; i++) balayer(l[i]); }
  function demarrer() {
    balayer(document.body);
    if (typeof MutationObserver !== "function") return;
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) enAttente.push(ms[i].addedNodes[j]);
      if (!planifie && enAttente.length) { planifie = true; Promise.resolve().then(traiter); }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) demarrer(); else document.addEventListener("DOMContentLoaded", demarrer);
})();

// ======== NAV CLICKS + CLAVIER ========
// Les nav-item sont des role="button" tabindex="0" (accessibilité) : on active
// donc aussi au clavier (Entrée / Espace), pas seulement au clic souris/tactile.
// ⚠️ LA SEULE BARRE HISTORIQUE (`#appNav`), JAMAIS `.nav-item` SEUL (2026-11-12).
// Les boutons de la barre v2 (`#appNavV2`, js/ui-v2-shell.js) portent LEUR
// écouteur. En développement ce fichier tourne avant eux et ne les voyait pas ;
// en PRODUCTION, le bloc app sort en 9 scripts injectés qui tournent d'ordinaire
// APRÈS les modules de fin de page — la barre v2 est déjà construite ici, et
// `$$(".nav-item")` la branchait une seconde fois. Mesuré en production
// (b918d9a9 puis 0677abc2), Chromium et WebKit, à chaque ouverture : un toucher
// = deux `goTo`, deux entrées d'historique — le premier retour (bouton Android,
// glissement Safari) ne faisait rien, et le plafond d'historique de WebKit
// s'épuisait deux fois plus vite — et deux `screen_view` de télémétrie (22
// touchers publics sur 22 en trois jours) ; et le `preventDefault` du `keydown`
// ci-dessous tuait l'activation au clavier du bouton natif « Créer ».
// Verrou : tests/e2e/app-scripts-par-fichier.spec.js ⑪ ⑫ (artefact, deux moteurs).
$$("#appNav .nav-item").forEach(n => {
  const activate = () => {
    const s = n.getAttribute("data-screen");
    if (s === "bobines") { openReels(); return; }
    if (s) goTo(s);
  };
  n.addEventListener("click", activate);
  n.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault(); // Espace ne doit pas défiler la page
      activate();
    }
  });
});

// ======== PITCH (re-open from dev panel) ========
function showPitchLanding() {
  $("#devPanel").classList.remove("active");
  showLanding();
}

// ======== INIT ========
function renderEverything() {
  renderTopbar();
  renderFeed();
  renderBell();
  try { renderMsgBadge(); } catch(e) {}
  // Re-render les écrans déjà ouverts si nécessaire
  try { if (typeof renderMessages === "function") renderMessages(); } catch(e) {}
  try { if (typeof renderIRL === "function") renderIRL(); } catch(e) {}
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
      try { if (typeof supaLoadUserState === "function") await supaLoadUserState(); } catch(e) {}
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
        try { renderEverything(); } catch(e) {}
        document.body.classList.add("screen-feed-active");
        // La fin de session, sur CE chemin aussi (ETAT-02 / R19) : le gestionnaire plus bas
        // n'est enregistré que lorsqu'aucune session n'a été trouvée.
        try { _ecouterFinDeSession(); } catch (e) {}
        try { supaInit(); } catch(e) {}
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

// =====================================================
// SUPABASE — Toutes fonctionnalités temps réel
// =====================================================
// ⚠️ LE PROJET VISÉ N'EST PLUS ÉCRIT EN DUR — il l'est PAR DÉFAUT (SUP-04 /
// TCI-04, contre-revue Astra, 2026-09-14). Un seul projet servait au
// développement, aux aperçus de PR, aux tests à comptes réels et à la
// production ; le staging existait et ne pouvait pas être visé. Désormais un
// script posé AVANT app-08 (`window.PASSIO_SUPABASE_CIBLE = { url, anon }` —
// `scripts/build.js` l'écrit depuis PASSIO_SUPABASE_URL/PASSIO_SUPABASE_ANON,
// les suites `prod` de Playwright l'injectent par `tests/e2e/cible-supabase.js`)
// fait viser un autre projet à TOUT le client : SDK, REST direct, télémétrie
// (`window.PASSIO_SUPABASE`), jeton `sb-<ref>-auth-token` (dérivé de l'URL).
// Sans ce script, rien ne change : la production. ⚠️ Une cible ne se prend
// que si elle a la FORME attendue (URL https://<ref>.supabase.co ET une clé) —
// un objet partiel serait une production à moitié détournée.
function _cibleSupabase() {
  try {
    var c = window.PASSIO_SUPABASE_CIBLE;
    if (!c || typeof c !== "object") return null;
    if (!/^https:\/\/[a-z]{20}\.supabase\.co$/.test(String(c.url || "")) || !c.anon || typeof c.anon !== "string") return null;
    return { url: c.url, anon: c.anon };
  } catch (e) { return null; }
}
const SUPABASE_URL = (_cibleSupabase() || {}).url || "https://njkiyoklssvefstljemx.supabase.co";
const SUPABASE_KEY = (_cibleSupabase() || {}).anon || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qa2l5b2tsc3N2ZWZzdGxqZW14Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2OTc3MDQsImV4cCI6MjA5NDI3MzcwNH0.wbFAexVW75vlXZ7mRRxeZ28zKevOAYYe0lda0F22dTM";
// Exposé pour la télémétrie (js/telemetry.js, chargé AVANT ce fichier) : lui
// permet d'envoyer ses lots par un POST REST direct avec `keepalive` + backlog
// persistant, INDÉPENDAMMENT du client SDK. Sans ça, un testeur en coupure
// réseau perd ses événements (queue en mémoire vidée à la fermeture) → ses
// problèmes de connexion n'apparaissaient JAMAIS dans le centre de pilotage.
window.PASSIO_SUPABASE = { url: SUPABASE_URL, anon: SUPABASE_KEY };
// Base du CDN des médias, appliquée par `cdnUrl()` à chaque envoi. VIDE depuis le
// 2026-11-09 : les médias sont servis EN DIRECT par le CDN de Supabase (forfait
// Pro : cache d'un an, `x-smart-cdn`, 250 Go de sortie + 250 Go servis depuis son
// cache), et non plus par le relais Netlify `/media/*` — dont le cache, mesuré,
// ne servait rien, et dont les 100 Go/mois sont ceux de l'application elle-même.
// `cdnUrl()` reste le POINT UNIQUE de tout envoi : un futur CDN (Cloudflare R2,
// sortie gratuite) n'y sera qu'une valeur à poser. Les anciennes URL `/media/…`
// se lisent à la source (`urlMediaDirecte`, app-02) ou sont renvoyées par la
// fonction (301). Sans slash final. Voir docs/CDN_MEDIAS.md.
// Sitekey PUBLIQUE du widget Cloudflare Turnstile (anti-robots à l'inscription,
// SEC-06). VIDE = captcha inactif côté client : aucun script chargé, aucun jeton
// envoyé. ⚠️ À renseigner et DÉPLOYER AVANT d'allumer « Enable Captcha
// protection » dans Supabase (Authentication → Attack Protection), sinon 100 %
// des inscriptions échouent en `captcha_failed`. Le secret, lui, ne vit QUE dans
// Supabase. Moteur : captcha* dans app-02. Hôte à garder dans la CSP :
// challenges.cloudflare.com (script-src ET frame-src).
// Widget « PASSIO » créé chez Cloudflare le 2026-09-15 (mode Managed).
const PASSIO_TURNSTILE_SITEKEY = "0x4AAAAAAE1sSuozcaZqYV3T";
// ⚠️ UN WIDGET TURNSTILE EST LIÉ À DES HÔTES. Ailleurs (localhost, aperçu de
// PR `deploy-preview-N--…`), il ne peut QUE rendre une erreur — et le moteur
// attendrait 20 s un jeton qui ne viendra jamais, à chaque inscription et
// chaque connexion. `captchaActif()` (app-02) ne s'allume donc que sur un hôte
// déclaré ici, le même que chez Cloudflare (sous-domaines compris). Un banc
// qui pose `window.PASSIO_TURNSTILE_SITEKEY` reste maître, hôte ou pas.
const PASSIO_TURNSTILE_HOTES = ["passio-app.netlify.app"];
const PASSIO_CDN_BASE = "";
function cdnUrl(url) {
  if (!PASSIO_CDN_BASE || typeof url !== "string" || url.indexOf("data:") === 0) return url;
  const marker = "/storage/v1/object/public/";
  const i = url.indexOf(marker);
  if (i === -1) return url;
  const rel = url.slice(i + marker.length);
  // ⚠️ Le seau `attachments` est PRIVÉ (2026-09-11) : ses objets se lisent par
  // URL SIGNÉE (`urlPieceJointeSignee`, app-02), jamais via un cache public. On
  // garde l'URL canonique telle quelle — c'est elle que le résolveur reconnaît.
  if (rel.indexOf("attachments/") === 0) return url;
  return PASSIO_CDN_BASE + "/" + rel;
}
window.cdnUrl = cdnUrl;
// Lue par `passioThumb` (app-02, chargé AVANT ce fichier) : une propriété de
// `window`, jamais la const elle-même — `typeof` sur une const encore en zone
// morte lève, il ne rend pas "undefined".
window.PASSIO_CDN_BASE = PASSIO_CDN_BASE;

let supa;
// Le SDK Supabase est chargé en PARESSEUX (supabase-loader.js, post-gate). Tant
// qu'il n'est pas prêt, `supa` est un stub noop : tout appel retombe dessus sans
// casser (offline-safe). Le VRAI client est construit par _initRealSupa() en tête
// de boot(), une fois ensureSupabase() résolu.
function _buildNoopSupa() {
  // Le stub doit couvrir TOUTE la surface Supabase que l'app appelle : un seul
  // maillon manquant transforme la coupure réseau en TypeError non rattrapée,
  // exactement ce que ce stub existe pour éviter. Constaté le 2026-08-22 :
  // `.not()`, `.or()`, `.update()`, `supa.storage` et `supa.functions` étaient
  // absents — `getEventRatings` et l'annuaire des profils cassaient hors ligne
  // (« supa.from(...).select(...).not is not a function »), et un envoi de
  // pièce jointe levait sur `supa.storage` undefined au lieu de garder sa copie
  // locale. `scripts/audit-supa-stub.js` (CI) empêche la prochaine omission.
  // `error: null` = on garde la sémantique historique côté BASE : hors ligne
  // l'app continue en local, elle ne crie pas à l'échec sur chaque écriture.
  // ⚠️ `data: []` n'est PAS neutre pour autant : `_writeVerdict` (app-02) lit
  // `res.data.length`, donc un appel marqué `expectRows` bascule de « OK »
  // (ancien stub : pas de `.data` du tout → rows null → règle inerte) à
  // « ÉCHEC » (0 ligne). C'est le verdict HONNÊTE — hors ligne l'écriture n'a
  // effectivement pas eu lieu — et tous les appelants `expectRows` sont gardés
  // par `window._supaReal`, donc inatteignables ici. Ne pas « restaurer »
  // l'ancien comportement en croyant corriger une régression.
  const _res = (data) => ({ data: data === undefined ? [] : data, error: null, count: 0, status: 200, statusText: "OK" });
  // Erreur explicite pour tout ce qui SORT de l'appareil (upload, fonction
  // edge) : là, un faux succès serait pire qu'un échec — l'appelant garde sa
  // copie locale (la publication la garde en local, la messagerie la met en file,
  // jamais en base) au lieu de publier une URL distante qui n'existe pas.
  const _ko = () => Promise.resolve({ data: null, error: { message: "Supabase non disponible" } });
  function _noopQ() {
    const q = {
      // Terminateurs : le builder est lui-même « thenable », donc n'importe quel
      // maillon de chaîne peut être `await`é ou suivi d'un .then/.catch — comme
      // le vrai PostgREST, où select/insert/update/delete sont des promesses.
      then: (onOk, onKo) => Promise.resolve(_res()).then(onOk, onKo),
      catch: (onKo) => Promise.resolve(_res()).catch(onKo),
      finally: (fn) => Promise.resolve(_res()).finally(fn),
      single: () => Promise.resolve({ data: null, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      csv: () => Promise.resolve({ data: "", error: null }),
      geojson: () => Promise.resolve({ data: null, error: null }),
      explain: () => Promise.resolve({ data: null, error: null }),
    };
    // Verbes et filtres : tous rendent le MÊME builder, donc toute chaîne, quel
    // que soit son ordre, reste valide (le vrai SDK se chaîne librement aussi).
    [
      "select", "insert", "update", "upsert", "delete",
      "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in",
      "contains", "containedBy", "rangeGt", "rangeGte", "rangeLt", "rangeLte",
      "rangeAdjacent", "overlaps", "textSearch", "match", "not", "or", "filter",
      "order", "limit", "range", "abortSignal", "throwOnError", "returns",
      "setHeader", "rollback",
    ].forEach((m) => { q[m] = () => q; });
    return q;
  }
  return {
    from: () => _noopQ(),
    rpc: () => _noopQ(),
    channel: () => ({ on: function(){ return this; }, subscribe: () => null, send: () => Promise.resolve("ok"), httpSend: () => Promise.resolve({ success: false }), track: () => Promise.resolve("ok"), untrack: () => Promise.resolve("ok"), unsubscribe: () => Promise.resolve("ok"), presenceState: () => ({}) }),
    removeChannel: () => {},
    removeAllChannels: () => [],
    getChannels: () => [],
    // Socket au repos (2026-09-21) : fermer/rouvrir le transport sans SDK est un no-op.
    realtime: { disconnect: () => {}, connect: () => {}, isConnected: () => false },
    storage: {
      from: () => ({
        upload: _ko,
        update: _ko,
        remove: _ko,
        download: _ko,
        list: _ko,
        move: _ko,
        copy: _ko,
        createSignedUrl: _ko,
        createSignedUrls: _ko,
        // getPublicUrl est SYNCHRONE dans le SDK et déréférencé sans garde
        // (app-09 fait `.getPublicUrl(p).data.publicUrl`) : rendre la forme
        // exacte, sinon la coupure réseau lève au lieu de dégrader.
        // ⚠️ L'URL VIDE n'est sans danger que parce que `upload` échoue juste
        // au-dessus : tous les appelants testent `error` d'abord et gardent leur
        // copie locale. Rendre `upload` « réussi » ferait partir cette
        // chaîne vide comme `file_url` en base — une pièce jointe morte. Les
        // deux valeurs se tiennent : ne pas en changer une seule.
        getPublicUrl: () => ({ data: { publicUrl: "" } }),
      }),
    },
    functions: { invoke: _ko },
    auth: {
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
      refreshSession: () => Promise.resolve({ data: { session: null, user: null }, error: null }),
      signInWithPassword: _ko,
      signInWithOAuth: _ko,
      signInWithIdToken: _ko,
      linkIdentity: _ko,
      signInAnonymously: _ko,
      signUp: _ko,
      updateUser: _ko,
      // Preuve fraîche avant un changement de mot de passe (session > 24 h) : hors ligne, refus propre.
      reauthenticate: _ko,
      resetPasswordForEmail: _ko,
      resend: _ko,
      signOut: () => Promise.resolve({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
}
supa = _buildNoopSupa();
// Exposer le client sur window : `supa` est un `let` (binding lexical) qui ne
// crée PAS de propriété window → le monitoring d'erreurs (platform.js, chargé
// avant) testait `window.supa` toujours undefined et ne loggait JAMAIS rien
// dans client_errors. (Corrigé le 2026-06-19.) Réaffecté par _initRealSupa().
window.supa = supa;

// Un réseau qui ne répond pas laissait des promesses jamais réglées, donc des écrans figés sans message
// (audit du 2026-11-06, H-19). Un dépôt ou une purge de compte a le droit d'être long. `AbortSignal.any`
// manque avant iOS 17.4 : on garde alors le signal de l'appelant, sans délai plutôt que sans annulation.
function _delaiFetch(url, o) {
  // Un dépôt peut peser 25 Mo sur un réseau lent : `js/pwa-detect.js` lui accorde 13 minutes, et le couper
  // ici renverrait le fichier en base64 dans le message.
  if (o && o.body && typeof o.body !== "string") return 900000;
  return /\/(?:storage|functions)\/v1\//.test(String(url)) ? 120000 : 30000;
}
function _fetchBorne(url, o, delai) {
  o = o || {};
  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") return fetch(url, o);
  var t = AbortSignal.timeout(delai || _delaiFetch(url, o));
  var signal = !o.signal ? t : (typeof AbortSignal.any === "function" ? AbortSignal.any([o.signal, t]) : o.signal);
  return fetch(url, Object.assign({}, o, { signal: signal })).catch(function (e) {
    // Le SDK rejoue trois fois une TimeoutError, jamais une AbortError : un GET bloqué tenait 127 s, pas 30.
    if (e && e.name === "TimeoutError") { var a = new Error(e.message || "signal timed out"); a.name = "AbortError"; throw a; }
    throw e;
  });
}

// Construit le VRAI client une fois le SDK chargé. Idempotent. Appelé en tête de
// boot() après `await ensureSupabase()`. Retourne false si le SDK est absent
// (réseau coupé) → on reste sur le stub noop, l'app fonctionne en local.
function _initRealSupa() {
  if (window._supaReal) return true;
  if (typeof supabase === "undefined") return false;
  try {
    supa = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: _fetchBorne } });
    window.supa = supa;
    window._supaReal = true;
    // Référentiel des passions (ADR-010) : chargé UNE fois, en arrière-plan.
    // Volontairement NI attendu NI await : le démarrage ne doit pas dépendre de
    // cette requête, et tant qu'elle n'a pas répondu `estPassionCanonique`
    // utilise le repli local. Un échec laisse donc les 19 passions utilisables.
    try { if (typeof chargerReferentielPassions === "function") chargerReferentielPassions(); } catch (e) {}
    // Admission 18+ : pousser UNE fois l'année déjà saisie à l'onboarding, pour
    // que les comptes EXISTANTS soient admis sans qu'on leur redemande rien.
    // ⚠️ Sans ce rappel, allumer la règle couperait l'IRL à tous les comptes
    // créés avant elle : ils ont une année en local et AUCUNE ligne côté
    // serveur (2 lignes `user_safety` pour 6 comptes, mesuré le 2026-09-08).
    // ⚠️ Différé et jamais attendu : c'est une politesse d'arrière-plan, le
    // démarrage ne doit dépendre d'aucune requête, et une requête Supabase
    // lancée dans le fil d'un changement d'auth peut bloquer le SDK.
    try {
      setTimeout(function () {
        try { if (typeof admissionRappelServeur === "function") admissionRappelServeur(); } catch (e) {}
      }, 0);
    } catch (e) {}
    return true;
  } catch(e) { console.warn("Supabase init failed:", e); return false; }
}

function getMyUserId() {
  let id = localStorage.getItem("passio_uid");
  if (!id) { id = "u_" + Math.random().toString(36).slice(2,10); localStorage.setItem("passio_uid", id); }
  return id;
}
let MY_UID = getMyUserId();

// ---- PROFIL ----

// Un identifiant de passion n'est publiable dans `profiles.passion_id` que s'il
// existe RÉELLEMENT dans le référentiel `passions` — sinon la clé étrangère
// rejette l'upsert entier.
//
// ⚠️ Le discriminant est la LISTE BLANCHE, pas le drapeau `custom` ni le préfixe
// `custom_`. Le drapeau ne vit que dans `state.user.customPassions` et disparaît
// sur un appareil neuf (la reconstruction du boot rebâtit les profils depuis le
// jsonb `profiles.passions` sans jamais le restaurer) : s'y fier laisserait
// passer l'identifiant invalide précisément dans le cas qu'on cherche à réparer.
// Le préfixe, lui, est une liste NOIRE : il ne couvre ni « autre », ni « test »,
// ni la chaîne vide. La liste blanche rejette les quatre.
//
// ⚠️ LA DÉFINITION VIT DANS app-02, PAS ICI. Le hotfix #226 en portait une copie
// locale, bornée à `PASSIONS`. La fusion du 2026-08-31 en a fait DEUX
// déclarations top-level du même nom — et comme app-08 charge APRÈS app-02, la
// copie du hotfix gagnait par hoisting : elle aurait silencieusement dégradé la
// version d'ADR-010, qui interroge le référentiel SERVEUR en union avec le socle
// local. `npm run audit:globals` l'a attrapée. La copie est donc retirée ; le
// nom résout vers app-02, seule autorité.

// La passion principale publiée : la première VIVANTE et canonique, sinon celle
// de la passion active si elle l'est, sinon `null`. On ne substitue jamais une
// passion arbitraire — un compte n'est pas rangé dans une catégorie qu'il n'a
// pas choisie.
//
// ⚠️ CHOISIR n'est pas NORMALISER — régression mesurée au run 2342 de la CI.
// La fusion du 2026-08-31 avait remplacé cet appel par l'expression en ligne
// `optionalCanonicalPassion(première vivante)`, avec le commentaire « même effet,
// une seule règle ». C'était faux : normaliser la PREMIÈRE passion rend `null`
// dès qu'elle n'est pas canonique, alors que PARCOURIR la liste trouve la
// suivante qui l'est. Un compte portant « tricot perso » puis « yoga » publiait
// donc `passion_id: null` — il perdait son classement public alors qu'il
// possède une passion parfaitement valide. Les deux écritures sont légitimes,
// mais elles ne répondent pas à la même question : `optionalCanonicalPassion`
// répond « cette valeur-là est-elle écrivable ? », celle-ci « laquelle de mes
// passions représente ce compte ? ». La canonicité reste déléguée à app-02, donc
// le référentiel SERVEUR est bien pris en compte : une seule règle, appliquée au
// bon endroit.
//
// ⚠️ Elle préfère une passion VIVANTE, mais accepte une archivée en dernier
// recours : le champ sert la rétro-compatibilité (feed, embeds, anciens clients)
// et un compte dont toutes les passions sont rangées reste mieux classé par une
// catégorie qu'il a choisie que par `null`. L'affichage, lui, retire les
// archivées (`passionsPubliques`, app-02) : ranger reste visible côté lecture.
// ⚠️ `passion_id` NE SUIT PAS LA BASCULE, ET C'EST VOULU (ADR-010 ; relu pour
// PRO-04 le 2026-09-14). C'est la passion PRINCIPALE du compte — première
// vivante canonique — pour la rétro-compatibilité (feed, embeds, anciens
// clients) ; la passion d'ÉCRITURE est `currentProfileId`, et la vitrine
// complète est `passions`. Deux suites l'exigent (`avatar-public-stable`,
// `hotfix-profil-passion-custom`). Ce qui DOIT suivre le compte, c'est la
// liste `passions` : voir `_reconcilierVitrinePassions`.
function _passionIdPubliable(passions, prof) {
  try {
    var liste = Array.isArray(passions) ? passions : [];
    var i, repli = null;
    for (i = 0; i < liste.length; i++) {
      if (!liste[i] || !estPassionCanonique(liste[i].id)) continue;
      if (!liste[i].archived) return liste[i].id;
      if (repli === null) repli = liste[i].id;
    }
    if (prof && estPassionCanonique(prof.passion)) return prof.passion;
    return repli;
  } catch (e) {}
  return null;
}

// ══════════════════════════════════════════════════════════════════════════
// CONFLIT DE CLÉ : seule la clé PRIMAIRE de `profiles` vaut « la ligne existe »
// ══════════════════════════════════════════════════════════════════════════
// ⚠️ Traiter n'importe quel `23505` — ou pire, n'importe quel message contenant
// « duplicate » — comme un succès serait faux dès qu'une AUTRE contrainte
// d'unicité existera sur cette table. La dette D2 propose justement un index
// unique sur `username` : un conflit dessus signifierait « ce pseudo est pris »,
// PAS « ta ligne existe ». On renoncerait alors à créer une ligne dont dépendent
// cinq clés étrangères, et le compte serait incapable d'écrire quoi que ce soit.
//
// L'asymétrie décide du sens du doute : trop STRICT = on journalise une erreur
// alors que la ligne existait (sans conséquence — elle existe) ; trop LAXISTE =
// la ligne n'est jamais créée. On exige donc une PREUVE que le conflit porte
// sur `id`, et tout `23505` non prouvé est remonté comme une vraie erreur.
function _conflitClePrimaireProfiles(e) {
  if (!e || String(e.code) !== "23505") return false;
  var msg = String(e.message || "");
  var det = String(e.details || "");
  // PostgREST relaie le message PostgreSQL, qui NOMME la contrainte violée…
  if (/profiles_pkey/i.test(msg) || /profiles_pkey/i.test(det)) return true;
  // …et son `details` nomme la colonne en conflit : « Key (id)=(…) already exists. »
  if (/Key\s*\(\s*id\s*\)/i.test(det)) return true;
  return false;   // 23505 sur une autre contrainte : ce n'est PAS notre cas
}

// ══════════════════════════════════════════════════════════════════════════
// CONFIDENTIALITÉ D'UNE LIGNE CRÉÉE SANS ÉTAT LOCAL AUTORITAIRE
// ══════════════════════════════════════════════════════════════════════════
// Règle produit (Benjamin, 2026-08-31) : choix explicitement PROUVÉ → on le
// respecte ; choix absent, ambigu, ou simple valeur initiale → profil PRIVÉ.
// ⚠️ RÈGLE CHANGÉE LE 2026-11-12 (Benjamin, audit de stabilisation, STAB-04) :
// une ligne NEUVE sans choix exprimé naît PUBLIQUE. Mesuré en production le 10/11 :
// 9 profils sur 13 privés, dont 7 des 8 créés depuis septembre sans l'avoir choisi ;
// un visiteur ne lisait qu'UNE publication réelle, et ce qu'un nouvel inscrit
// publiait n'était vu de personne — l'inverse de « Découvrir → Partager ».
// CE QUI NE CHANGE PAS, et c'était le cœur du correctif P0 du 31/08 : cette valeur
// ne sert qu'à l'INSERT d'une ligne absente (`_insertProfilMinimalSiAbsent`) ; une
// ligne existante n'est jamais réécrite, donc un compte PRIVÉ ne redevient jamais
// public tout seul. Et un `isPrivate === true` local reste respecté.
//
// Depuis le 12/11, « je ne sais pas » vaut public À LA CRÉATION de la ligne, et
// seulement là. Seul un `isPrivate === true` local la fait naître privée : le
// marqueur `privacyChoisi` (posé par `saveMainProfile` quand la personne agit sur
// la case) n'est plus lu ici — un choix public n'a plus rien à prouver.
function _confidentialiteDeLaLigneMinimale(g) {
  if (g && typeof g === "object" && g.isPrivate === true) return true;  // privé : le choix se prouve lui-même
  return false;                                        // aucun choix privé exprimé → public (STAB-04)
}

// ══════════════════════════════════════════════════════════════════════════
// « INSERT IF ABSENT » ATOMIQUE  (P0 confidentialité, 2026-08-31)
// ══════════════════════════════════════════════════════════════════════════
// Garantit l'EXISTENCE de la ligne `profiles` sans toucher un seul champ si
// elle existe déjà. Utilisée quand l'état local n'est PAS autoritaire.
//
// ⚠️ PAS de `select` suivi d'un `insert`. Entre les deux, une autre session —
// ou le même appareil dans un autre onglet — peut créer la ligne, et on
// écraserait précisément ce qu'on cherche à préserver : ce serait remplacer une
// course par une autre. La seule opération sûre est celle que la BASE arbitre :
// un `insert` simple dont le conflit de clé primaire est traité comme « la
// ligne existe déjà ». C'est la sémantique `ON CONFLICT (id) DO NOTHING`,
// obtenue sans RPC ni policy nouvelle.
//
// ⚠️ On n'utilise PAS `upsert(…, { ignoreDuplicates: true })` : selon la version
// du SDK chargée, l'option peut être ignorée et l'en-tête
// `Prefer: resolution=merge-duplicates` partir à sa place — donc un ÉCRASEMENT,
// exactement ce qu'on interdit ici. `insert` a la même sémantique partout.
// Un choix concurrent et la première création avec Google partagent le même formulaire.
async function choisirIdentifiantProfil(message) {
  do {
    const saisie = await demanderTexte({ titre: "Choisir mon nom d’utilisateur", texte: message,
      placeholder: "@benjamin.rando", max: 31, libelle: "Enregistrer", annuler: "Recevoir un identifiant automatique" });
    if (saisie === null) return "";
    const handle = normaliserIdentifiant(saisie);
    message = refusIdentifiant(handle);
    if (!message) return handle;
  } while (true);
}

let _identifiantApresConsentementUid = null;

async function _insertProfilMinimalSiAbsent(uname, g) {
  if (window._recuperationMotDePasse) return false;
  var ligne = {
    id: MY_UID,
    username: uname || "Profil",
    emoji: "✨",
    color: "#8b5cf6",
    passion_id: null,          // aucune passion résoluble ; la clé étrangère accepte NULL
    passions: [],
    bio: "",
    is_private: _confidentialiteDeLaLigneMinimale(g),
    rs_links: [],
  };
  try {
    // La métadonnée suit le compte qui confirme son e-mail, même sur un autre appareil.
    // On ne l'utilise qu'à l'INSERT, jamais pour renommer un profil existant.
    if (typeof supa.auth?.getSession === "function") {
      const session = await supa.auth.getSession();
      if (session?.error || MY_UID !== ligne.id) return false;
      const user = session?.data?.session?.user;
      if (user && user.id !== ligne.id) return false;
      const choix = user?.user_metadata?.passio_signup_handle;
      if (typeof choix === "string" && !refusIdentifiant(choix)) {
        ligne.handle = choix;
      } else if (user?.app_metadata?.provider === "google" || user?.app_metadata?.provider === "apple") {
        if (!user.user_metadata?.cgu_accepted_at || consentementRequis()) {
          _identifiantApresConsentementUid = ligne.id;
          return false;
        }
        const propre = await supa.from("profiles").select("id").eq("id", ligne.id).maybeSingle();
        if (propre.error || MY_UID !== ligne.id) return false;
        if (propre.data) return true;
        const handle = await choisirIdentifiantProfil("Ton @identifiant permettra aux autres de te retrouver. Utilise 3 à 30 lettres, chiffres, points ou tirets bas.");
        if (MY_UID !== ligne.id) return false;
        if (handle) ligne.handle = handle;
      }
    }
    var r = await supa.from("profiles").insert(ligne);
    // Même filet que le chemin normal : une colonne absente (migration non
    // appliquée sur ce projet) est retirée, et l'insert retenté.
    for (var i = 0; i < 3; i++) {
      var col = ["passions", "is_private", "rs_links"][i];
      if (!r || !r.error || _conflitClePrimaireProfiles(r.error)) break;
      if (String(r.error.message || "").indexOf(col) === -1) continue;
      delete ligne[col];
      r = await supa.from("profiles").insert(ligne);
    }
    while (ligne.handle && String(r?.error?.code) === "23505" && /profiles_handle_unique|Key\s*\(handle\)/i.test((r.error.message || "") + " " + (r.error.details || ""))) {
      // Un profil créé dans un autre onglet fait foi, même si son ancien choix a été repris.
      if (MY_UID !== ligne.id) return false;
      const propre = await supa.from("profiles").select("id").eq("id", ligne.id).maybeSingle();
      if (propre.error || MY_UID !== ligne.id) return false;
      if (propre.data) return true;
      const handle = await choisirIdentifiantProfil("@" + ligne.handle + " vient d’être pris. Choisis un autre nom d’utilisateur.");
      if (MY_UID !== ligne.id) return false;
      if (handle) ligne.handle = handle;
      else delete ligne.handle;
      r = await supa.from("profiles").insert(ligne);
    }
    if (!r.error) return true;
    if (_conflitClePrimaireProfiles(r.error)) return true;   // la ligne existe : rien à faire, et surtout rien à écraser
    // Toute autre erreur est remontée explicitement — y compris un 23505 dont
    // on n'a PAS pu prouver qu'il portait sur la clé primaire.
    console.warn("profil (création minimale) :", r.error.message);
    return false;
  } catch (e) {
    console.warn("profil (création minimale) :", e && e.message);
    return false;
  }
}

// Construit la charge complète du profil public depuis l'état local.
// ⚠️ N'ÉCRIT RIEN : c'est `saveProfileExplicit` qui décide des champs qui
// partent réellement. Séparer la construction de l'écriture est ce qui permet
// à un appelant de ne publier QUE ce qu'il vient d'éditer.
function _chargeProfilComplete() {
  try {
    // ⚠️ `prof` est FACULTATIF (hotfix du 2026-08-30). Il y avait ici un
    // `if (!prof) return;` qui abandonnait TOUTE l'identité publique du compte
    // dès qu'aucune passion n'était résoluble. C'était du couplage pur : `prof`
    // n'est utilisé qu'à quatre endroits, tous en DERNIER repli, et chacun a
    // déjà un littéral de secours (« Profil », « ✨ », « #8b5cf6 », `null`).
    //
    // Ce que la garde provoquait : un compte NEUF dont la première passion est
    // personnalisée n'obtenait AUCUNE ligne `profiles` — et comme `posts`,
    // `stories`, `conv_members`, `conv_messages` et `post_comments` portent
    // toutes une clé étrangère vers `profiles(id)`, il ne pouvait plus rien
    // écrire du tout. (Un compte possédant DÉJÀ une ligne n'était pas bloqué :
    // un upsert qui échoue ne supprime pas l'existant, ses données publiques
    // restaient simplement périmées.)
    //
    // Invariant désormais tenu : tout compte authentifié pouvant utiliser
    // l'application peut obtenir une ligne `profiles`, même si aucune passion
    // canonique ni aucun ancien profil passion n'est résoluble. La seule colonne
    // vraiment obligatoire hors `id` est `username`, dont la chaîne de replis se
    // termine par un littéral : l'upsert est donc toujours constructible.
    const prof = currentProfile() || {};
    const g = state.user.general || {};

    // PSEUDO CENTRALISÉ : un seul nom public pour TOUTES les passions du compte.
    // (Avant : on publiait `prof.name` — le nom du profil-passion ACTIF — donc un
    // même compte apparaissait sous des noms différents selon la passion choisie.
    // Désormais l'identité publique = le pseudo général, et les profils-passion
    // ne sont que des catégories internes.) « Passionné »/« Profil » sont des
    // sentinelles auto-générées : on prend le 1ᵉʳ nom RÉEL disponible.
    const _isDefaultName = (n) => !n || n === "Passionné" || n === "Profil";
    const _uname = [g.username, state.user.name, prof.name].find(n => !_isDefaultName(n)) || "Profil";

    // ══════════════════════════════════════════════════════════════════════
    // ANCIENNE HEURISTIQUE — RETIRÉE (2026-08-31)
    // ══════════════════════════════════════════════════════════════════════
    // Retirer `if (!prof) return;` a débloqué la CRÉATION de la ligne — le
    // défaut que ce hotfix répare — mais a ouvert du même coup une ÉCRITURE
    // que `main` n'autorisait pas : un compte dont l'état local est VIDE
    // (connexion sur un appareil neuf, avant que la reconstruction serveur
    // n'ait peuplé `state.user.profiles`) envoyait ses REPLIS par-dessus une
    // ligne serveur existante.
    //
    // Mesuré par le run 2337 de la CI, sur deux tests indépendants :
    // `username` devenait « Profil », `is_private` devenait `false`. Ce n'est
    // PAS une course de test — c'est une perte de données publiques et une
    // régression de confidentialité : un compte privé redevenait public, en
    // silence, à la simple connexion. Neutraliser la fonction dans les tests
    // masquait le symptôme sans toucher la cause.
    //
    // L'état local n'est autoritaire que s'il porte réellement les données du
    // compte. `state.user.profiles` vide signifie « je ne sais rien », pas
    // « le compte n'a rien » — et on ne réécrit pas une identité sur une
    // ignorance. Dans ce cas l'identité SERVEUR fait foi : on garantit
    // l'EXISTENCE de la ligne, sans toucher aucun champ.
    //
    // ⚠️ Une première version aiguillait sur `state.user.profiles.length > 0`,
    // en supposant qu'un état local porteur de passions était forcément
    // autoritaire sur l'identité. C'est FAUX, et le contre-exemple est simple :
    // profil serveur PRIVÉ + passions locales non vides + `general` incomplet
    // → le compte passait pour autoritaire, `is_private: !!g.isPrivate` valait
    // `false`, et le compte redevenait public. Le défaut qu'on prétendait
    // fermer restait ouvert, sur le chemin même que l'heuristique déclarait sûr.
    //
    // L'autorité ne se DEVINE pas depuis l'état : elle vient de ce que
    // l'appelant est en train de faire. D'où trois opérations distinctes,
    // définies plus bas : `ensureProfileExists`, `saveProfileExplicit` et
    // `syncPassionsProfil`. `supaUpsertProfile` n'est plus qu'un ALIAS du mode
    // sûr — voir sa définition.

    // Liste de TOUTES les passions du compte → affichée telle quelle sur le
    // profil public. La passion principale (1ʳᵉ créée) reste dans `passion_id`
    // pour la rétro-compatibilité (feed, embeds, anciens clients).
    // Depuis le 2026-07-20 chaque passion embarque AUSSI ce qu'il faut pour
    // rendre sa carte à l'identique chez un visiteur (bio + couleur + photos).
    // Les photos ne partent que si ce sont des URLs Storage (jamais de base64,
    // le jsonb servirait alors des mégaoctets à chaque lecture de profil).
    const _httpOnly = (v) => (typeof v === "string" && /^https?:\/\//.test(v)) ? v : null;
    // ⚠️ Lot UI-8 : une passion ARCHIVÉE ne doit pas s'afficher chez les visiteurs
    // — ranger une passion et la voir rester chez les autres, c'est un archivage
    // qui n'archive rien. Mais elle est désormais PUBLIÉE quand même, marquée
    // `archived: true`, et c'est l'AFFICHAGE qui la retire (`passionsPubliques`,
    // app-02). Corrigé le 2026-08-30 : l'exclusion à la source rendait la passion
    // rangée IRRÉCUPÉRABLE. Cette colonne jsonb a en effet deux rôles — (a) la
    // liste montrée aux visiteurs et (b) la sauvegarde de MES passions, relue par
    // la reconstruction du boot (app-08 ~2140) quand un appareil neuf n'a ni état
    // local ni `user_state`. Ne publier que les vivantes vidait (b) pour servir
    // (a) : on se reconnectait sur un nouveau téléphone et la passion archivée
    // n'existait plus nulle part. « Archiver ne supprime rien » ne tenait pas.
    const _passions = (state.user.profiles || []).map(pr => {
      const pas = (typeof passionById === "function") ? passionById(pr.passion) : null;
      return {
        id: pr.passion,
        emoji: pr.emoji || (pas && pas.emoji) || "✨",
        label: pas ? pas.label : "",
        bio: pr.bio || "",
        color: pr.color || "#8b5cf6",
        photoUrl: _httpOnly(pr.photoUrl || pr.photo),
        coverUrl: _httpOnly(pr.coverUrl || pr.coverPhoto),
        // ⚠️ MARQUEUR DE REMPLISSAGE, POUR LA MÊME RAISON QUE `archived`
        // (2026-09-22). Cette colonne est la SAUVEGARDE de mes passions, relue
        // par la reconstruction du boot ; ne pas y reporter `_parDefaut`
        // BLANCHISSAIT le remplissage — il revenait en vraie passion sur un
        // appareil neuf, donnant QUATRE vivantes pour un plafond de trois et
        // ressuscitant la bulle morte que ce lot ferme. Tant que le marqueur ne
        // décidait de rien, le perdre ne coûtait rien ; il décide désormais de
        // la bulle, du plafond et de la passion d'écriture. `passionsPubliques()`
        // le retire à l'affichage, exactement comme `archived`.
        _parDefaut: !!pr._parDefaut,
        // Marqueur de rangement : lu par `passionsPubliques()` à l'affichage, et
        // par la reconstruction du boot pour restituer l'état exact du compte.
        archived: !!pr.archived,
      };
    }).filter(p => p.id);

    // ⚠️ IDENTITÉ PUBLIQUE STABLE (2026-08-30). L'emoji et la couleur publiés ici
    // sont ceux du COMPTE (`general`), jamais ceux de la passion ACTIVE. C'est la
    // même correction que le « PSEUDO CENTRALISÉ » ci-dessus, qui n'avait été
    // appliquée qu'au nom : `prof.emoji`/`prof.color` survivaient deux lignes plus
    // bas. Le défaut n'était pas cosmétique — `supaLoadPosts` reconstruit l'avatar
    // de CHAQUE publication depuis `profiles.emoji` (app-08 ~2993), pas depuis un
    // emoji figé à la publication. Basculer de passion réécrivait donc l'avatar de
    // TOUT l'historique, rétroactivement et chez tous les autres comptes : 40 posts
    // publiés en 🏍️ Moto s'affichaient en 🧘 après un passage sur Yoga. La passion
    // reste visible par publication via `posts.passion_id` ; elle ne signe plus
    // l'identité. Repli sur la passion active seulement si le compte n'a rien
    // (ancien état jamais passé par « Modifier le profil »).
    const profileData = {
      id: MY_UID,
      username: _uname,
      // ⚠️ AUCUNE PRIORITÉ NOUVELLE donnée à `general.emoji`/`general.color` —
      // exigence de Benjamin, tenue par le hotfix #226. La faire primer était une
      // fausse stabilisation, et modifiait l'identité publique de comptes existants.
      // ⚠️ En pratique ce champ n'est plus écrit après la création : seul
      // `supaSavePublicProfile` publie l'emoji, et `saveMainProfile` ne le lui
      // passe pas. `supaSavePassionState` ne prend que `passions`/`passion_id`.
      emoji: prof.emoji || "✨",
      color: prof.color || "#8b5cf6",
      // La passion « principale » (rétro-compat : feed, embeds, anciens clients)
      // doit être VIVANTE — `_passions` contient aussi les archivées.
      // Politique FACULTATIVE (ADR-010) : le profil public a une raison d'exister
      // indépendante de son classement. Aucune passion canonique résoluble →
      // `null`, plutôt que de faire rejeter TOUT l'upsert par la clé étrangère.
      passion_id: _passionIdPubliable(_passions, prof),
      passions: _passions,
      bio: g.bio || "",
      // Compte privé : les visiteurs non abonnés ne verront pas le contenu.
      is_private: !!g.isPrivate,
      // Réseaux sociaux : saisis en local depuis toujours, publiés depuis le
      // 2026-07-20 pour que le profil visité affiche les mêmes liens que le mien.
      rs_links: Array.isArray(g.rsLinks) ? g.rsLinks : [],
    };
    // Photo de profil / couverture : on ne pousse en DB que des URLs Storage
    // (jamais de base64 — quota + egress). Les colonnes sont nullables : si la
    // photo n'est pas encore uploadée, on laisse `null` (l'avatar emoji reste).
    if (typeof g.avatarPhoto === "string" && /^https?:\/\//.test(g.avatarPhoto)) profileData.avatar_url = g.avatarPhoto;
    if (typeof g.coverPhoto === "string" && /^https?:\/\//.test(g.coverPhoto)) profileData.cover_url = g.coverPhoto;

    return profileData;
  } catch (e) { console.warn("profil (construction) :", e && e.message); return null; }
}

// ══════════════════════════════════════════════════════════════════════════
// TROIS OPÉRATIONS, TROIS AUTORITÉS  (P0 confidentialité, 2026-08-31)
// ══════════════════════════════════════════════════════════════════════════
// L'autorité d'une écriture ne se DEVINE pas depuis l'état local : elle vient
// de ce que l'appelant est en train de faire. Les 21 appels de production se
// répartissent en trois familles, et douze d'entre eux — publication, message,
// commentaire, RSVP, abonnement… — ne veulent QUE garantir l'existence de la
// cible d'une clé étrangère. Ils republiaient jusqu'ici tout le profil public
// depuis l'état local : chaque message envoyé réécrivait l'identité du compte.
//
//   · ensureProfileExists()   — la ligne doit exister. N'écrit AUCUN champ.
//   · saveProfileExplicit(c)  — la personne vient d'éditer `c`. Écrit `c`, rien d'autre.
//   · syncPassionsProfil()    — la liste des passions a changé. Ne touche QUE
//                               `passions` et `passion_id` : jamais le pseudo,
//                               la bio, l'avatar ni la confidentialité.

// ── CACHE PAR UID + PROMESSE PARTAGÉE ────────────────────────────────────
// Douze appelants demandent `ensure` — publication, commentaire, message,
// RSVP, abonnement… Sans cache, chaque message enverrait un INSERT voué à
// échouer en 23505 : un aller-retour réseau et un conflit SQL par interaction.
//
// ⚠️ On ne marque JAMAIS un UID comme assuré avant le verdict Supabase. Une
// erreur réseau ne doit rien mettre en cache, sinon la ligne ne serait jamais
// créée de toute la session — et le compte, incapable d'écrire, sans reprise
// possible. Seuls un succès et un conflit de clé PRIMAIRE prouvent l'existence.
let _profilAssureUid = null;        // UID dont la ligne est CONFIRMÉE en base
let _profilAssureEnCours = null;    // { uid, p } — promesse partagée par les appels simultanés

// Appelée à la purge du compte et à tout changement d'utilisateur.
function _resetProfilAssure() { _profilAssureUid = null; _profilAssureEnCours = null; _identifiantApresConsentementUid = null; }
window._resetProfilAssure = _resetProfilAssure;

// ── LA PREUVE PEUT VENIR D'AILLEURS QUE D'UN INSERT (2026-09-09) ──────────
// Sentinelle : « HTTP 409 sur POST /rest/v1/profiles : conflit — la ligne
// existe déjà », 9 appels refusés, 3 comptes, en 24 h. Le conflit est bien
// traité (`_conflitClePrimaireProfiles` → « la ligne existe »), donc rien ne
// casse pour l'utilisateur — mais l'INSERT n'aurait jamais dû partir : `boot()`
// venait de LIRE cette même ligne, et jetait la preuve. Le premier geste de la
// session (publier, commenter, écrire, suivre…) repartait donc sur un insert
// voué au 409, une fois par session et par compte.
//
// ⚠️ Ce qui se marque ici est une PREUVE D'EXISTENCE, jamais une supposition :
// seul un `select` qui a RENDU la ligne du compte courant peut appeler cette
// fonction. Marquer sans preuve empêcherait la création pour toute la session,
// et le compte, dont cinq clés étrangères dépendent, ne pourrait plus rien
// écrire — l'asymétrie est celle de `_conflitClePrimaireProfiles` : trop strict
// = un aller-retour de trop, trop laxiste = une ligne qui n'existe jamais.
function _marquerProfilAssure(uid) {
  if (!uid) return false;
  if (typeof MY_UID === "undefined" || uid !== MY_UID) return false;  // la preuve d'un autre compte ne vaut rien ici
  _profilAssureUid = uid;
  return true;
}
window._marquerProfilAssure = _marquerProfilAssure;

// Garantit l'existence de la ligne, sans jamais modifier une ligne existante.
async function supaEnsureProfileExists() {
  // ⚠️ CETTE FONCTION N'EST PAS LA PORTE DU VISITEUR, et l'y avoir cru a coûté un
  // run rouge. Son contrat est « la ligne `profiles` de `MY_UID` existe », elle a
  // SEIZE appelants — presque tous déclenchés par un geste d'un compte réel — et
  // dix cas de `hotfix-profil-passion-custom` exigent précisément qu'elle crée la
  // ligne dans les états dégradés. Y poser la garde de compte refusait donc des
  // écritures légitimes pour fermer un défaut qui, lui, vient d'UN seul appelant :
  // le démarrage. La garde vit dans `supaInit`, à la porte que franchit un
  // visiteur sans que personne l'ait demandé.
  const uid = (typeof MY_UID !== "undefined") ? MY_UID : null;
  if (!uid) return false;
  // Changement d'utilisateur : le cache d'un autre UID ne vaut rien ici. Le
  // fait de CLÉER sur l'uid est la réinitialisation — pas besoin d'un signal.
  if (_profilAssureUid === uid) return true;
  if (_profilAssureEnCours && _profilAssureEnCours.uid === uid) return await _profilAssureEnCours.p;

  const p = (async () => {
    try {
      const g = (state && state.user && state.user.general) || {};
      const prof = (typeof currentProfile === "function" && currentProfile()) || {};
      const _def = (n) => !n || n === "Passionné" || n === "Profil";
      const uname = [g.username, state && state.user && state.user.name, prof.name].find(n => !_def(n)) || "Profil";
      return await _insertProfilMinimalSiAbsent(uname, g);
    } catch (e) { console.warn("supaEnsureProfileExists :", e && e.message); return false; }
  })();

  _profilAssureEnCours = { uid: uid, p: p };
  const ok = await p;
  if (_profilAssureEnCours && _profilAssureEnCours.p === p) _profilAssureEnCours = null;
  if (ok) _profilAssureUid = uid;   // APRÈS le verdict, jamais avant
  return ok;
}

// Champs qu'une action utilisateur peut publier. Liste BLANCHE : un champ
// inconnu est refusé et signalé, jamais écrit « au cas où ».
const _CHAMPS_PROFIL_PUBLIABLES = ["username", "handle", "bio", "emoji", "color", "avatar_url", "cover_url", "rs_links", "is_private"];

// ⚠️ L'AUTORITÉ EST AUSSI CHAMP PAR CHAMP. Qu'une action soit explicite ne rend
// pas tous ses champs autoritaires : `onbFinish` est une sauvegarde délibérée du
// pseudo, de la bio et des passions — mais l'onboarding ne propose AUCUN contrôle
// de confidentialité, donc il n'a rien à dire sur `is_private`. Écrire `false`
// « parce qu'on enregistre » rendrait public un compte que la ligne minimale
// avait justement créé privé.
function _choixConfidentialiteProuve() {
  try {
    const g = (state && state.user && state.user.general) || {};
    return g.privacyChoisi === true;
  } catch (e) { return false; }
}

// Écrit UNIQUEMENT les champs passés, et seulement ceux de la liste blanche.
// La ligne est garantie d'exister d'abord : un `update` sur une ligne absente
// toucherait 0 ligne, et le SDK ne lève pas.
async function supaSavePublicProfile(champs, refus) {
  try {
    if (!champs || typeof champs !== "object") return true;
    let charge = {};
    for (const k of Object.keys(champs)) {
      if (_CHAMPS_PROFIL_PUBLIABLES.indexOf(k) === -1) {
        console.warn("profil : champ non publiable ignoré — " + k);
        continue;
      }
      charge[k] = champs[k];
    }
    // La confidentialité n'est écrite qu'avec une PREUVE de choix.
    if ("is_private" in charge && !_choixConfidentialiteProuve()) {
      console.warn("profil : `is_private` non écrit — aucun choix de confidentialité prouvé");
      delete charge.is_private;
    }
    if (!Object.keys(charge).length) return true;
    await supaEnsureProfileExists();
    let res = await supa.from("profiles").update(charge).eq("id", MY_UID).select("id");
    // Même filet qu'avant : une colonne absente en base (migration non
    // appliquée) est retirée, et l'écriture retentée — plutôt que de perdre
    // TOUT l'enregistrement pour une seule colonne manquante.
    for (const col of ["passions", "is_private", "rs_links", "avatar_url", "cover_url"]) {
      if (!res || !res.error) break;
      if (String(res.error.message || "").indexOf(col) === -1) continue;
      delete charge[col];
      if (!Object.keys(charge).length) return true;
      res = await supa.from("profiles").update(charge).eq("id", MY_UID).select("id");
    }
    // ⚠️ CONFIDENTIALITÉ : `is_private` peut voyager ici. Un refus RLS ne lève
    // pas — sans verdict, un compte resterait PUBLIC en base pendant que
    // l'utilisateur voit le cadenas à l'écran.
    if (refus && res?.error) refus.code = res.error.code;
    return _writeVerdict(res, { expectRows: true, label: "profil (enregistrement)" }).ok;
  } catch (e) { console.warn("profil (enregistrement) :", e && e.message); return false; }
}

// La liste des passions a changé (création, archivage, restauration,
// suppression, changement de passion active). RIEN d'autre ne part : ni pseudo,
// ni bio, ni avatar, ni couverture, ni confidentialité.
// Empreinte de ce que la vitrine doit montrer : passions (id + rangement) et
// passion active. Comparée à la dernière publication RÉUSSIE pour ne pousser
// que ce qui a changé.
function _empreinteVitrine() {
  try {
    var prof = currentProfile() || {};
    var l = (state.user.profiles || []).map(function (p) { return (p.passion || "") + (p.archived ? "(A)" : ""); });
    return l.join(",") + "|" + (prof.passion || "");
  } catch (e) { return ""; }
}
// ⚠️ LA VITRINE SE RÉCONCILIE AU DÉMARRAGE (PRO-04, 2026-09-14). Elle n'était
// publiée qu'aux gestes (ajout, archivage, bascule) : un geste dont la
// publication a échoué — réseau, session — ou fait sur un appareil qui n'a
// pas publié laissait `profiles.passions` en retard sur `user_state` pour
// toujours (mesuré : 25 passions dans l'état, 16 dans la vitrine). Une fois
// l'état du compte chargé, si l'empreinte diffère de la dernière publiée, on
// republie. Compte réel seulement ; quelques essais, jamais en boucle.
function _reconcilierVitrinePassions(essai) {
  essai = essai || 0;
  try {
    if (!window._supaReal || !(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return;
    // Récupération sur un navigateur déjà occupé (audit 2026-11-06) : l'adoption est
    // différée, l'état local peut être celui d'un AUTRE compte. Même garde que `user_state`.
    if (!window._etatCompteCharge) { if (essai < 6) setTimeout(function () { _reconcilierVitrinePassions(essai + 1); }, 5000); return; }
    if (typeof _peutPousserEtat === "function" && !_peutPousserEtat()) return;
    var cle = "passio_vitrine_publiee_v1";
    var attendue = _empreinteVitrine();
    var publiee = null;
    try { publiee = localStorage.getItem(cle); } catch (e) {}
    if (!attendue || publiee === MY_UID + ":" + attendue) return;
    supaSavePassionState().then(function (ok) {
      // PRO-04 : `supaSavePassionState` a déjà mémorisé l'empreinte ENVOYÉE ; si
      // l'état a bougé pendant l'aller-retour, la prochaine réconciliation le voit.
      if (!ok) { try { if (typeof diagLog === "function") diagLog("vitrine passions non réconciliée"); } catch (e) {} }
      else if (_empreinteVitrine() !== attendue) { try { if (typeof diagLog === "function") diagLog("vitrine passions : état modifié pendant la publication, republication au prochain tour"); } catch (e) {} }
    }).catch(function () {});
  } catch (e) {}
}
if (!window._reconciliationVitrineArmee) {
  window._reconciliationVitrineArmee = true;
  try { setTimeout(function () { _reconcilierVitrinePassions(0); }, 7000); } catch (e) {}
}

// ⚠️ UNE SEULE ÉCRITURE DE LA VITRINE EN VOL (2026-11-01, audit du lancement
// gratuit). Chaque ajout de passion appelle `supaSavePassionState`, qui envoie
// la liste COMPLÈTE lue au moment de partir. En rafale — l'onboarding attache
// jusqu'à sept passions d'un coup depuis que le plafond de trois est levé — les
// écritures partaient en parallèle et la dernière ARRIVÉE gagnait : parfois la
// plus courte, jusqu'à la réconciliation du démarrage suivant.
// Désormais : une écriture à la fois ; les appels qui arrivent pendant qu'une
// écriture attend son tour s'y fondent, et elle lit l'état AU MOMENT DE PARTIR
// (donc le plus récent). Chaque appelant reçoit le verdict de l'écriture qui
// porte son état. Une écriture bloquée ne retient pas la file plus de 20 s.
// Verrou : `tests/e2e/lancement-gratuit.spec.js` ⑥.
var _vitrineEnVol = null;       // promesse de l'écriture en cours
var _vitrineEnAttente = null;   // { promesse } de l'écriture qui attend son tour
function supaSavePassionState() {
  if (_vitrineEnAttente) return _vitrineEnAttente.promesse;
  const precedente = _vitrineEnVol;
  const tour = {};
  _vitrineEnAttente = tour;
  tour.promesse = (async function () {
    // Laisse finir la rafale synchrone en cours : ses appels se fondent ici.
    await null;
    if (precedente) {
      await Promise.race([
        precedente.then(function () {}, function () {}),
        new Promise(function (r) { setTimeout(r, 20000); }),
      ]);
    }
    if (_vitrineEnAttente === tour) _vitrineEnAttente = null;
    _vitrineEnVol = tour.promesse;
    try { return await _supaSavePassionStateMaintenant(); }
    finally { if (_vitrineEnVol === tour.promesse) _vitrineEnVol = null; }
  })();
  return tour.promesse;
}

async function _supaSavePassionStateMaintenant() {
  try {
    if (typeof _peutPousserEtat === "function" && !_peutPousserEtat()) return false;
    const charge = _chargeProfilComplete();
    if (!charge) return false;
    // ⚠️ PRO-04 (contre-revue Astra, 2026-09-15) : l'empreinte mémorisée après
    // le succès doit être celle de l'état ENVOYÉ, pas de l'état au moment de la
    // réponse. Une passion ajoutée pendant l'aller-retour (A envoyé, état devenu
    // B) faisait mémoriser B comme publié : jamais republié, vitrine en retard
    // pour toujours — la course que la réconciliation au boot devait fermer.
    const empreinteEnvoyee = _empreinteVitrine();
    await supaEnsureProfileExists();
    // `passion_id` est déjà normalisé par `_passionIdPubliable` dans le
    // constructeur : une passion hors référentiel devient `null` plutôt que de
    // faire rejeter l'écriture en 23503.
    let corps = { passions: charge.passions, passion_id: charge.passion_id };
    let res = await supa.from("profiles").update(corps).eq("id", MY_UID).select("id");
    if (res && res.error && String(res.error.message || "").indexOf("passions") !== -1) {
      delete corps.passions;
      res = await supa.from("profiles").update(corps).eq("id", MY_UID).select("id");
    }
    const ok = _writeVerdict(res, { expectRows: true, label: "profil (passions)" }).ok;
    // Le miroir normalisé ne conditionne RIEN : il suit l'écriture qui fait
    // autorité, et son échec n'invalide jamais le verdict.
    if (ok) { try { await supaMiroirUserPassions(); } catch (e) {} }
    // Empreinte de la dernière publication réussie (réconciliation au boot).
    if (ok) { try { localStorage.setItem("passio_vitrine_publiee_v1", MY_UID + ":" + empreinteEnvoyee); } catch (e) {} }
    return ok;
  } catch (e) { console.warn("profil (passions) :", e && e.message); return false; }
}

// ══════════════════════════════════════════════════════════════════════════
// MIROIR NORMALISÉ `user_passions` (lot flat_passions_v1)
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ `profiles.passions` (jsonb) RESTE LA SOURCE DE VÉRITÉ, et c'est ce qui rend
// le retour arrière sûr : rien ne LIT `user_passions` aujourd'hui. On écrit à
// côté, pour que la table soit peuplée le jour où on basculera la lecture — une
// bascule sur une table vide perdrait les passions de tout le monde.
//
// ⚠️ LA MIGRATION N'EST PAS APPLIQUÉE EN PRODUCTION. Ce chemin doit donc être
// INERTE aujourd'hui, et surtout SILENCIEUX : sans le sondage ci-dessous, chaque
// enregistrement de passion produirait une erreur PostgREST, à chaque geste, sur
// tous les comptes. On sonde UNE fois par session et on se désarme.
//
// ⚠️ ON NE FAIT PAS CONFIANCE À UN IDENTIFIANT LOCAL. `user_passions.passion_id`
// porte une clé étrangère vers `public.passions` : un identifiant absent du
// référentiel SERVEUR ferait rejeter l'écriture en 23503. `estPassionCanonique`
// est la seule autorité, la même qu'au Studio.
// ══════════════════════════════════════════════════════════════════════════
let _userPassionsDispo = null;      // null = pas encore sondé · false = table absente

function _miroirTableAbsente(e) {
  if (!e) return false;
  const code = String(e.code || "");
  // PGRST205 : PostgREST ne connaît pas la table (schéma non rechargé ou absente).
  // 42P01 : PostgreSQL, « relation inexistante ». 42501 : la table existe mais
  // aucune policy ne laisse écrire — se réarmer à chaque geste n'y changerait rien.
  if (code === "PGRST205" || code === "42P01" || code === "42501") return true;
  const msg = String(e.message || "") + " " + String(e.details || "");
  return /user_passions/.test(msg) && /(does not exist|not find|schema cache)/i.test(msg);
}

async function supaMiroirUserPassions() {
  try {
    if (_userPassionsDispo === false) return false;
    if (typeof MY_UID === "undefined" || !MY_UID) return false;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return false;

    const profils = (state && state.user && state.user.profiles) || [];
    const vus = {};
    const lignes = [];
    for (let i = 0; i < profils.length; i++) {
      const pr = profils[i];
      const pid = pr && pr.passion;
      // Slug strict : ces valeurs partent dans un filtre PostgREST `in.(…)`
      // plus bas, où une virgule ou une parenthèse changerait la requête.
      if (!pid || vus[pid] || !/^[a-z0-9_-]+$/i.test(pid)) continue;
      if (typeof estPassionCanonique === "function" && !estPassionCanonique(pid)) continue;
      vus[pid] = 1;
      lignes.push({ user_id: MY_UID, passion_id: pid, position: lignes.length, archived: !!pr.archived });
    }

    if (lignes.length) {
      const { error } = await supa.from("user_passions")
        .upsert(lignes, { onConflict: "user_id,passion_id" });
      if (error) {
        if (_miroirTableAbsente(error)) {
          _userPassionsDispo = false;
          if (typeof diagLog === "function") diagLog("user_passions absente — miroir désarmé pour la session");
          return false;
        }
        // ⚠️ On LIT l'erreur et on la journalise. Un refus RLS ne LÈVE PAS côté
        // SDK : sans cette lecture, l'écriture paraîtrait réussie et la table
        // resterait vide sans que personne ne le sache.
        if (typeof diagLog === "function") diagLog("user_passions upsert " + (error.message || error.code));
        return false;
      }
      _userPassionsDispo = true;
    }

    // Retrait de ce qui n'est plus là. Sans cette passe, une passion supprimée
    // sur cet appareil survivrait indéfiniment dans le miroir.
    let req = supa.from("user_passions").delete().eq("user_id", MY_UID);
    if (lignes.length) req = req.not("passion_id", "in", "(" + lignes.map(function (l) { return l.passion_id; }).join(",") + ")");
    const res = await req;
    if (res && res.error) {
      if (_miroirTableAbsente(res.error)) { _userPassionsDispo = false; return false; }
      if (typeof diagLog === "function") diagLog("user_passions delete " + (res.error.message || res.error.code));
      return false;
    }
    if (_userPassionsDispo === null) _userPassionsDispo = true;
    return true;
  } catch (e) {
    if (typeof diagLog === "function") diagLog("user_passions " + (e && e.message));
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════════════
// HYDRATATION DE LA CONFIDENTIALITÉ DEPUIS LE SERVEUR  (2026-08-31)
// ══════════════════════════════════════════════════════════════════════════
// ⚠️ L'application ne relisait JAMAIS `is_private` : aucune de ses requêtes
// `profiles` ne sélectionnait cette colonne. L'état local en était donc la
// seule source — et il peut être faux.
//
// Le défaut que ça produit, depuis que `ensure` crée une ligne PRIVÉE : sur un
// appareil neuf, `general.isPrivate` vaut `undefined`, la case « Compte privé »
// s'affiche DÉCOCHÉE, et le compte paraît public alors qu'il est privé. Pire :
// pour le rendre réellement public il faudrait cocher, enregistrer, décocher,
// enregistrer — deux allers-retours pour un seul geste attendu.
//
// On lit donc la valeur serveur et on aligne l'état local dessus.
// ⚠️ L'hydratation ne pose PAS `privacyChoisi` : une valeur en base est un
// FAIT, pas la preuve d'un choix de la personne. Seule une interaction réelle
// avec le contrôle vaut preuve.
async function supaHydraterConfidentialite() {
  try {
    if (typeof MY_UID === "undefined" || !MY_UID) return null;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return null;
    const { data, error } = await supa.from("profiles").select("is_private").eq("id", MY_UID).maybeSingle();
    if (error || !data) return null;
    if (!state.user.general) state.user.general = {};
    state.user.general.isPrivate = !!data.is_private;
    try { saveState(); } catch (e) {}
    return !!data.is_private;
  } catch (e) { return null; }
}

// ⚠️ ALIAS DE COMPATIBILITÉ, volontairement aligné sur le mode le PLUS SÛR.
// `supaUpsertProfile` reste appelée par des tests et par du code que ce hotfix
// ne réécrit pas. En la faisant pointer sur `ensureProfileExists`, tout appel
// non classé échoue du bon côté : il garantit l'existence de la ligne et ne
// peut écraser aucune donnée publique. Un appelant qui veut vraiment écrire
// doit le DIRE, en appelant `saveProfileExplicit`.
async function supaUpsertProfile() { return await supaEnsureProfileExists(); }

// ---- DIAGNOSTIC ----
// ⚠️ Cette DÉFINITION doit exister tant que des appels diagLog() vivent dans le
// code (supaLoadPosts, publishPost…). Le retrait du panneau debug (commit du
// 2026-06-26) avait supprimé la fonction avec le panneau : chaque mapping de
// supaLoadPosts levait une ReferenceError avalée par son catch → le fil réseau
// était VIDE pour tous les comptes. Version minimale sans panneau : buffer
// window._diagLogs (lu par le panneau de diag d'emoji-misc) + console en debug.
// ⚠️ ELLE NE PRENAIT QU'UN ARGUMENT, ET HUIT APPELS EN PASSAIENT DEUX (2026-09-20).
// `diagLog("vlive_filet", e && e.message)` jetait le message d'erreur EN
// SILENCE : la trace ne portait que l'étiquette, donc un filet en panne était
// indiscernable d'un filet au calme — et la Sentinelle ne voit que ce qui est
// journalisé. Corriger les huit appelants aurait laissé le neuvième refaire la
// faute : **c'est l'autorité qui accepte le reste**, en le joignant.
function diagLog(msg) {
  try {
    if (!window._diagLogs) window._diagLogs = [];
    for (var i = 1; i < arguments.length; i++) {
      if (arguments[i] !== undefined && arguments[i] !== null && arguments[i] !== "") msg += " · " + arguments[i];
    }
    window._diagLogs.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    if (window._diagLogs.length > 100) window._diagLogs.shift();
    if (window.PASSIO_DEBUG) console.log("[DIAG]", msg);
  } catch(e) {}
}


// ---- POSTS ----
// ⚠️ Il y avait ici une ANCIENNE définition de supaUploadMedia (signature
// `(dataUrl, postId, type)`, buckets "media"/"storage" inexistants) écrasée par
// hoisting par la vraie plus bas (`(postId, folder, base64Data, mediaType)`,
// bucket "content"). Supprimée le 2026-07-15 — elle avait cassé l'upload des
// photos de profil-passion (appelant resté sur l'ancienne signature, corrigé
// dans app-06). Détecteur : npm run audit:globals.

// ===== PUBLICATION AVEC RETRY AUTOMATIQUE =====
// ===== SYSTÈME DE PUBLICATION FIABLE MULTI-APPAREILS =====
// TIMEOUT COURT: Supabase répond ou on considère que c'est un problème réseau

// ⚠️ UNE MISE À JOUR ATTEND CET ENVOI, s'il porte un média (pwa-detect.js). Un texte
// n'a rien à perdre : il est dans `userPosts` et repart seul au démarrage suivant.
async function supaPublishPostWithRetry(post, maxRetries = 2) {
  const fin = _publicationPorteUnMedia(post) ? _envoiCommence() : null;
  try { return await _publierAvecEssais(post, maxRetries); }
  finally { if (fin) fin(); }
}
async function _publierAvecEssais(post, maxRetries) {
  var _pmpCompte=passioMediaProteges.capture();
  // ⚠️ `isReel`, PAS `is_reel` SEUL (2026-11-27). `is_reel` est le nom de la
  // COLONNE : tout objet qui arrive ici porte la forme LOCALE `isReel` (éditeur,
  // Studio, file de renvoi — même une ligne relue du serveur est re-mappée). Le
  // test sur `post.is_reel` était donc toujours faux : chaque bobine se comptait
  // `publish_post`, et le contrat `publish_reel` ne jugeait rien. UN booléen, lu
  // aussi par l'INSERT plus bas : le libellé dit ce que la ligne écrit.
  var _estBobine = !!(post && (post.isReel || post.is_reel));
  // ⚠️ `pid`, PAS `passion` (2026-09-18) : la clé « passion » percute DENY_KEY
  // (/pass/) et était JETÉE en silence par scrubMeta — le pilotage ne pouvait
  // pas regrouper les publications par passion. Même valeur, nom neutre.
  try { window.tel && tel.action(_estBobine ? "publish_reel" : "publish_post", { pid: post && post.passion, postId: post && post.id }); } catch (e) {}
  // Traçage bout-en-bout : chaîne « handler → publication enregistrée ». On confirme
  // via un « saved » explicite au VRAI résultat (l'upload + insert peut échouer/retry).
  var _pubCid = null;
  try { if (window.tel && tel.flowStart) _pubCid = tel.flowStart(_estBobine ? "publish_reel" : "publish_post", { postId: post && post.id, pid: post && post.passion }); } catch (e) {}
  function _pubDone(ok) {
    if(!passioMediaProteges.courant(_pmpCompte))return false;
    try { if (_pubCid && window.tel) { tel.step(_pubCid, "saved", ok ? "ok" : "error"); tel.flowEnd(_pubCid, ok ? "ok" : "error"); _pubCid = null; } } catch (e) {}
    try { _verdictPublication(post, ok); } catch (e) {}
    // Les comptes mentionnés (« @Nom ») sont prévenus par le SERVEUR, une fois la
    // publication EN BASE — `notifier_mentions` exige qu'elle existe et les nomme
    // (js/mentions-publications.js, 2026-12-12). Les quatre producteurs passent ici.
    if (ok === true) { try { if (window.PassioMentions) PassioMentions.apresPublication(post); } catch (e) {} }
    // Pages pro (2026-12-17) : « publiée en tant que » une page — l'attribution
    // part une fois la publication EN BASE (js/pages-pro.js).
    if (ok === true) { try { if (window.PassioPages) PassioPages.apresPublication(post); } catch (e) {} }
    return ok;
  }
  // ── Politique `posts` : la passion est OBLIGATOIRE (ADR-010) ─────────────
  // Le garde est ICI, au point d'écriture central, parce que QUATRE producteurs
  // y aboutissent — Studio (`publishPost`), bobine (`mePublish`), partage
  // d'événement et repartages — et qu'un garde par producteur en aurait manqué
  // un. Il s'exécute AVANT toute requête : ni upload de média, ni insert.
  //
  // ⚠️ On BLOQUE, on ne substitue pas. Une valeur non canonique fait rejeter
  // l'insert par `posts_passion_fk` (23503) : l'utilisateur voyait alors
  // « connexion lente » pour une erreur de DONNÉES et réessayait indéfiniment
  // (docs/PASSION_PERSONNALISEE_FK_2026-08-30.md §3). La substitution
  // appartient aux producteurs, qui seuls savent quel geste vient d'être fait.
  window._passioEchecPublication = null;
  const _clsPassion = requiredCanonicalPassion(post && post.passion);
  if (!_clsPassion.ok) {
    window._passioEchecPublication = (_clsPassion.motif === "null") ? "passion_absente" : "passion_inconnue";
    console.warn("publication refusée — passion « " + (post && post.passion) + " » : " + _clsPassion.motif);
    return _pubDone(false);
  }

  // S'assurer que le profil existe en DB avant de publier
  // (le JOIN profiles!author_id retourne null sinon → pas de nom d'auteur)
  try { await supaEnsureProfileExists(); } catch(e) {}

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      if(!passioMediaProteges.courant(_pmpCompte)||!_pmpCompte.uid)return false;
      const mediaProtege=await passioMediaProteges.envoyer("posts",post);
      const mediaUrl=mediaProtege?mediaProtege.reference:null;
      if(!passioMediaProteges.courant(_pmpCompte))return false;

      // ⚠️ La construction du blob jsonb `vlog` a été retirée avec le Carnet de
      // voyage (§6) : plus aucun chemin ne produit une publication de ce type.
      // La COLONNE `vlog` reste en base et les carnets déjà publiés la gardent —
      // ce retrait ne touche pas une seule ligne existante.

      // STEP 2: Créer le post
      const postData = {
        id: post.id,
        author_id: _pmpCompte.uid,
        passion_id: _clsPassion.valeur,
        mood: post.mood || "all",
        content: (post.text && !post.text.startsWith("data:")) ? post.text : (post.text?.startsWith("data:") ? "" : ""),
        // ✅ NE JAMAIS stocker du base64 en DB — seulement des URLs Supabase Storage
        media_url: (mediaUrl && !mediaUrl.startsWith("data:")) ? mediaUrl : null,
        created_at: new Date(post.createdAt).toISOString(),
        is_reel: _estBobine, // bobine → Bobines (exclu du feed)
        ...(post.overlays && post.overlays.length ? { overlays: post.overlays } : {}),
        // 🔄 Ajouter les champs de repost si applicable
        ...(post.sharedReel && { shared_from_post_id: post.sharedReel }),
        // Une carte d'activité porte son snapshot sans republication de post
        // (donc sans sharedReel / shared_from_post_id). Le conserver aussi.
        ...(post.sharedReelData && (post.sharedReel || post.sharedReelData.kind === "event") ? {shared_data:JSON.stringify(post.sharedReelData)} : mediaProtege ?
          {shared_data:{passio_media:{protocol:1,type:post.type,poster:mediaProtege.poster}}} : {}),
        // Album d'événement : le post remonte sur la fiche de l'événement.
        ...(post.eventId ? { event_id: post.eventId } : {}),
      };

      // Timeout d'insert : l'ancien 3 s était trop court juste après un gros upload
      // (connexion encore saturée) → la ligne n'était jamais créée alors que la
      // vidéo, elle, était bien sur Storage (bobines orphelines constatées en prod).
      const { data, error, status } = await passioMediaProteges.avecSession(async function(c){
        return supa.from("posts").insert([postData]).select("id,author_id,media_url").abortSignal(c.signal);
      });
      if(!passioMediaProteges.courant(_pmpCompte))return false;
      // ⚠️ 401 = JETON ABSENT OU INVALIDE (PGRST301/302/303, ou rôle anon) : la
      // session est morte, pas le réseau. Réessayer est un 401 certain, et
      // chaque essai est une alerte « Action en échec » au pilotage (5 pour 1
      // clic, mesuré le 2026-09-21). Si aucune session vivante ne peut être
      // rétablie, on POSE le mode session expirée (app-02) : le gate refuse le
      // clic suivant en le disant, le rejeu s'arrête, la publication RESTE en
      // attente et repart après la reconnexion.
      if (error && (status === 401 || /^PGRST30[123]$/.test(String(error.code || ""))) && _uidEstUnCompte()) {
        let vivante = false;
        try { const r = await supa.auth.getSession(); vivante = !!(r && r.data && r.data.session); } catch (e2) {}
        if (!vivante) {
          try { if (typeof poserSessionExpiree === "function") poserSessionExpiree("401_publication"); } catch (e2) {}
          console.warn("publication refusée : session expirée (401)");
          return _pubDone(false);
        }
      }
      // Colonne `event_id` absente (migration IRL v2 non appliquée) → réessayer
      // sans le rattachement à l'événement plutôt que de perdre le post.
      if (error && postData.event_id && /event_id/.test(error.message || "")) {
        delete postData.event_id;
        const retry = await passioMediaProteges.avecSession(async function(c){return supa.from("posts").insert([postData]).select("id,author_id,media_url").abortSignal(c.signal);});
        if (!retry.error || String(retry.error.code) === "23505") {
          const confirme=await passioMediaProteges.verifierParent("posts",postData,retry);
          if(confirme)passioMediaProteges.appliquerEnvoi(post,mediaProtege);return _pubDone(confirme);
        }
        throw retry.error;
      }
      // Clé dupliquée = un insert précédent (timeout côté client) a en fait réussi
      // côté serveur → le post existe, c'est un succès.
      if (error && error.code === "23505") {
        const confirme=await passioMediaProteges.verifierParent("posts",postData,{error:error});
        if(confirme)passioMediaProteges.appliquerEnvoi(post,mediaProtege);return _pubDone(confirme);
      }
      if (error) throw error;
      const confirme=await passioMediaProteges.verifierParent("posts",postData,{data:data});
      if(confirme)passioMediaProteges.appliquerEnvoi(post,mediaProtege);return _pubDone(confirme);

    } catch (e) {
      // 23503 = clé étrangère. Erreur de DONNÉES, donc définitive : la réessayer
      // ne fait que retarder le même refus, et — pour une bobine — relance une
      // boucle de 8 essais espacés de 45 s qui ne pouvait pas aboutir.
      if (e && (String(e.code) === "23503" || /foreign key/i.test(e.message || ""))) {
        window._passioEchecPublication = "passion_inconnue";
        console.warn("publication refusée par la clé étrangère :", e.message || e);
        return _pubDone(false);
      }
      // PT409 = identifiant déjà porté par une autre publication, activité, commentaire ou
      // fil (déclencheur zz_identifiant_sans_homonyme, 2026-11-22). Définitif aussi : le
      // rejouer toutes les 45 s ne changerait rien. La publication est marquée « refusée ».
      if (e && String(e.code) === "PT409") {
        window._passioEchecPublication = "identifiant_pris";
        console.warn("publication refusée : identifiant déjà utilisé :", e.message || e);
        return _pubDone(false);
      }
      if (attempt === maxRetries) return _pubDone(false);

      // Attendre avant retry
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  return _pubDone(false);
}






// Redimensionne une image base64 AVANT upload : max 1600 px (grand côté),
// ré-encodée JPEG 0.85 (PNG conservé pour la transparence, GIF non touché pour
// l'animation). Une photo de galerie moderne fait 3-8 Mo → ÷5-10 en stockage
// Supabase + data mobile (envoi ET affichage du fil chez tous les lecteurs),
// rendu identique dans l'app. La compression vidéo 720p existe déjà (media editor).
const _UPLOAD_MAX_DIM = 2048;
function _downscaleImageForUpload(dataUrl) {
  return new Promise(function (resolve) {
    try {
      if (!/^data:image\/(jpeg|jpg|png|webp)/i.test(dataUrl)) { resolve(dataUrl); return; }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          var scale = _UPLOAD_MAX_DIM / Math.max(w, h);
          if (!w || !h || scale >= 1) { resolve(dataUrl); return; }
          var c = document.createElement("canvas");
          c.width = Math.round(w * scale); c.height = Math.round(h * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          // ⚠️ Le format de sortie doit préserver la TRANSPARENCE. Un WebP à fond
          // transparent ré-encodé en JPEG ressort avec un fond noir : le logo ou
          // le badge de la personne est abîmé sans que rien ne le signale. PNG et
          // WebP gardent donc leur format ; seul le reste passe en JPEG.
          var estPng  = dataUrl.indexOf("data:image/png") === 0;
          var estWebp = dataUrl.indexOf("data:image/webp") === 0;
          var format = estPng ? "image/png" : (estWebp ? "image/webp" : "image/jpeg");
          var out = c.toDataURL(format, 0.88);
          // Repli : si le navigateur ne sait pas encoder ce format, toDataURL rend
          // silencieusement du PNG. On garde alors l'original plutôt qu'un fichier
          // dont le type ne correspond plus à ce qu'on croit envoyer.
          if (out.indexOf("data:" + format) !== 0) { resolve(dataUrl); return; }
          // Garde-fou : si le ré-encodage grossit (rare), on garde l'original.
          resolve(out.length < dataUrl.length ? out : dataUrl);
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    } catch (e) { resolve(dataUrl); }
  });
}

// ── Version légère d'une photo de publication (2026-09-21) ─────────────────
// Même image, 720 px de large au plus (jamais agrandie), WebP quand le
// navigateur sait l'encoder (transparence conservée), sinon JPEG — ou PNG si la
// source est PNG (transparence). L'orientation EXIF est appliquée par le
// décodeur du navigateur (`image-orientation: from-image`, comme pour
// `_downscaleImageForUpload`), donc la légère est droite comme la grande.
// Rend null quand il n'y a rien à gagner (GIF animé, encodage impossible,
// résultat qui ne fait pas économiser au moins 15 % de l'original) : l'appelant
// garde alors la seule grande, sans marqueur — le chemin d'avant.
// ⚠️ Une image DÉJÀ ≤ 720 px n'est pas exclue : mesuré sur la production, une
// story 720×720 JPEG pèse 46 à 74 Ko là où son ré-encodage en pèse ~15 — la
// largeur n'est qu'une des deux raisons d'être lourd, le format est l'autre.
// 0,8 → 0,75 le 2026-11-09 : mesuré sur cinq photos de la production ré-encodées
// à 720 px (libwebp, le même encodeur que le canvas), −15 % d'octets ; au-delà
// (0,72 : −17 %, 0,70 : −19 %) le gain plafonne. L'image est la première
// dépense de sortie d'un réseau social.
const IMAGE_LEGERE_QUALITE_WEBP = 0.75;
const IMAGE_LEGERE_QUALITE_JPEG = 0.82;
const IMAGE_LEGERE_GAIN_MIN = 0.15;
// Un AVATAR (le compte, une passion) ne s'affiche jamais à plus de 176 px CSS :
// sa légère fait 352 px (2×), pas 720 — elle se charge à chaque publication et à
// chaque commentaire de son auteur. Le marqueur du nom reste `.v720` : il dit
// « version d'affichage », c'est lui que reconnaissent `estImageLegere`,
// `imageGrande` et `cheminsImageStorage`.
const IMAGE_LEGERE_LARGEUR_AVATAR = 352;
const DOSSIERS_AVATAR = ["avatars", "passion_photos"];
function _imageLegerePourFil(dataUrl, largeurMax) {
  return new Promise(function (resolve) {
    try {
      if (!/^data:image\/(jpeg|jpg|png|webp)/i.test(dataUrl)) { resolve(null); return; }
      var largeurCible = (typeof largeurMax === "number" && largeurMax > 0) ? largeurMax
        : ((typeof IMAGE_LEGERE_LARGEUR === "number") ? IMAGE_LEGERE_LARGEUR : 720);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) { resolve(null); return; }
          var scale = Math.min(1, largeurCible / w); // jamais agrandie
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var estPng = dataUrl.indexOf("data:image/png") === 0;
          // WebP d'abord : plus léger, et il garde la transparence d'un PNG.
          var out = c.toDataURL("image/webp", IMAGE_LEGERE_QUALITE_WEBP), format = "webp";
          if (out.indexOf("data:image/webp") !== 0) {
            format = estPng ? "png" : "jpeg";
            out = estPng ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", IMAGE_LEGERE_QUALITE_JPEG);
            if (out.indexOf("data:image/" + format) !== 0) { resolve(null); return; }
          }
          if (out.length > dataUrl.length * (1 - IMAGE_LEGERE_GAIN_MIN)) { resolve(null); return; } // rien à gagner
          resolve({ dataUrl: out, format: format, largeur: c.width, hauteur: c.height });
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    } catch (e) { resolve(null); }
  });
}
// Chemin Storage de la légère à côté de la grande : `<chemin complet>.v720.<ext>`.
// Le nom de la grande est gardé ENTIER (extension comprise) : c'est ce qui
// permet de la retrouver (`imageGrande`, `cheminsImageStorage`, app-02).
function _cheminImageLegere(filePath, format) {
  var marqueur = (typeof IMAGE_LEGERE_MARQUEUR === "string") ? IMAGE_LEGERE_MARQUEUR : ".v720";
  var ext = format === "webp" ? ".webp" : (format === "png" ? ".png" : ".jpg");
  return filePath + marqueur + ext;
}
function _octetsDataUrl(dataUrl) {
  var i = String(dataUrl || "").indexOf(";base64,");
  if (i === -1) return 0;
  var b64 = dataUrl.slice(i + 8), fin = (b64.match(/=+$/) || [""])[0].length;
  return Math.max(0, Math.floor(b64.length * 3 / 4) - fin);
}
function _blobDepuisDataUrl(dataUrl) {
  var i = dataUrl.indexOf(";base64,");
  if (i === -1) return null;
  var bstr = atob(dataUrl.slice(i + 8)), u8 = new Uint8Array(bstr.length);
  for (var k = 0; k < bstr.length; k++) u8[k] = bstr.charCodeAt(k);
  return new Blob([u8], { type: (dataUrl.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream" });
}

// Fonction d'upload média vers Supabase Storage (avec fallback)
// `opts.legere` : produire la version légère à côté de la grande, et rendre
// SON URL. Demandée par les photos de publication (2026-09-21) et, depuis le
// 2026-11-09, par les avatars, couvertures, photos et fonds de passion,
// couvertures d'activité et de bobine. ⚠️ CE N'EST PAS QU'UNE AFFAIRE D'OCTETS :
// sans légère, `passioThumb` demande une TRANSFORMATION d'image à Supabase, et le
// forfait Pro n'en compte que 100 images d'origine par mois (relevé 19/100 avec
// dix comptes le 20/09) — un mur vers 50 profils avec photo, spend cap actif.
// Une story (plein écran, object-fit: cover) ne la demande pas.
// `opts.cache` : durée de cache (s) quand le chemin est RÉÉCRIT à l'identique
// (`upsert` d'une photo de passion, d'une couverture d'activité modifiée) — le
// navigateur garderait sinon l'ancienne image un an. Supabase purge son CDN
// lui-même à la réécriture ; le navigateur, lui, ne le sait pas.
const DOSSIERS_IMAGE_LEGERE = ["photos", "avatars", "covers", "passion_photos", "passion_covers", "events"];
// PRIVATE MEDIA UPLOAD v1 : reservation avant flux, parent lie par son vrai INSERT.
passioMediaProteges.envoyer = (function(){
  var plans=new WeakMap(),MAX=27262976;
  var extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","video/mp4":"mp4","video/webm":"webm","audio/mp4":"m4a","audio/webm":"webm","audio/ogg":"ogg","audio/mpeg":"mp3"};
  function erreur(){return new Error("media_protege_envoi_refuse");}
  async function requete(chemin,init){
    return passioMediaProteges.avecSession(async function(c){
      var headers=Object.assign({apikey:SUPABASE_KEY},c.headers,init.headers||{});
      return fetch(new URL(chemin,SUPABASE_URL).href,Object.assign({},init,{headers:headers,signal:c.signal,cache:"no-store",credentials:"omit",redirect:"error"}));
    });
  }
  async function envoyer(genre,obj){
    if(!obj||!window._supaReal||!supa||!/^(posts|stories)$/.test(genre))throw erreur();
    var capture=passioMediaProteges.capture();
    if(!capture.uid||(obj.authorId&&obj.authorId!=="me"&&obj.authorId!==capture.uid))throw erreur();
    if(!obj.id)obj.id=(genre==="stories"?"story_":"post_")+uid();
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(obj.id))throw erreur();
    // Une republication n'enregistre aucun nouvel asset : son lien SQL prouve sa source.
    if(genre==="posts"&&obj.sharedReel)return null;
    var valeur=genre==="stories"?obj.media:obj.type==="video"?obj.video:obj.type==="audio"?obj.audio:obj.image;
    if(!valeur&&obj._pmpOwner===capture.uid)valeur=obj._pmpReference;
    if(!valeur&&((genre==="posts"&&/^(video|audio)$/.test(obj.type))||(genre==="stories"&&/^(photo|video)$/.test(obj.mediaType))))throw erreur();
    if(!valeur)return null;
    var existant=plans.get(obj);
    if(existant&&passioMediaProteges.courant(existant.capture)&&existant.promise)return existant.promise;
    var sauvegarde=obj._pmpReference&&obj._pmpOwner===capture.uid?obj._pmpReference:valeur;
    var connue=passioMediaProteges.parser(sauvegarde);
    if(connue){if(connue.type!==genre||connue.id!==obj.id)throw erreur();return {reference:sauvegarde,poster:obj._pmpPoster||null};}
    if(typeof valeur!=="string"||valeur.indexOf("data:")!==0)throw erreur(); // Aucun repli public ou copie distante implicite.
    var plan=existant&&passioMediaProteges.courant(existant.capture)?existant:{capture:capture,cle:crypto.randomUUID(),variantes:null,uploads:new Set(),id:obj.id,genre:genre};
    if(plan.id!==obj.id||plan.genre!==genre)throw erreur();plans.set(obj,plan);
    plan.promise=(async function(){
      await passioMediaProteges.capacites();
      if(!passioMediaProteges.courant(capture))throw erreur();
      var variantes=plan.variantes||[];
      function ajouter(nom,data){
        var blob=_blobDepuisDataUrl(data),mime=blob.type.toLowerCase();
        if(!extensions[mime]||!blob.size||blob.size>MAX||(nom!=="original"&&mime.indexOf("image/")!==0))throw erreur();
        variantes.push({variant:nom,mime_type:mime,byte_size:blob.size,blob:blob});
      }
      if(!plan.variantes){
        var image=valeur.indexOf("data:image/")===0&&valeur.indexOf("data:image/gif")!==0;
        if(image)valeur=await _downscaleImageForUpload(valeur);
        ajouter("original",valeur);
        if(image&&genre==="posts"){
          var legere=await _imageLegerePourFil(valeur);if(legere&&legere.dataUrl)ajouter("v720",legere.dataUrl);
        }
        if(genre==="posts"&&obj.type==="video"&&(obj.poster||obj.image)){
          var poster=obj.poster||obj.image;
          if(typeof poster!=="string"||poster.indexOf("data:image/")!==0)throw erreur();
          ajouter("poster",await _downscaleImageForUpload(poster));
        }
        plan.variantes=variantes;
      }
      if(!passioMediaProteges.courant(capture))throw erreur();
      var cle=plan.cle;
      var reservation=await requete('/rest/v1/rpc/media_reserver',{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_type:genre,p_source_id:obj.id,p_cle_idempotence:cle,
        p_variantes:variantes.map(function(v){return {variant:v.variant,mime_type:v.mime_type,byte_size:v.byte_size};})})});
      if(!reservation.ok)throw erreur();var r=await reservation.json();
      if(!r||r.asset_id!==cle||r.bucket_id!=="content-protected"||!Array.isArray(r.objects)||r.objects.length!==variantes.length)throw erreur();
      for(var i=0;i<variantes.length;i++){
        if(!passioMediaProteges.courant(capture))throw erreur();
        var v=variantes[i],objet=r.objects.find(function(o){return o&&o.variant===v.variant;});
        var chemin=capture.uid+"/"+cle+"/"+v.variant+"."+extensions[v.mime_type];
        var reference="https://media.passio.invalid/private-media/"+genre+"/"+obj.id+"/"+cle+"/"+v.variant;
        if(!objet||objet.object_key!==chemin||objet.reference!==reference||objet.mime_type!==v.mime_type||objet.byte_size!==v.byte_size)throw erreur();
        if(!plan.uploads.has(v.variant)){
          var upload=await requete('/storage/v1/object/content-protected/'+chemin.split('/').map(encodeURIComponent).join('/'),{method:"POST",headers:{"Content-Type":v.mime_type,"cache-control":"max-age=0","x-upsert":"false"},body:v.blob});
        // Un conflit sur NOTRE chemin immuable peut etre un retry d'un flux deja termine.
        // La liaison DB relit ensuite owner/MIME/taille reels : le conflit seul n'est jamais un succes de publication.
          await upload.body?.cancel();if(!upload.ok&&upload.status!==409)throw erreur();plan.uploads.add(v.variant);
        }
        v.reference=reference;
      }
      if(!passioMediaProteges.courant(capture))throw erreur();
      var original=variantes.find(function(v){return v.variant==="original";}),vignette=variantes.find(function(v){return v.variant==="v720";}),couverture=variantes.find(function(v){return v.variant==="poster";});
      var resultat={reference:(vignette||original).reference,poster:couverture?couverture.reference:null};
      obj._pmpOwner=capture.uid;obj._pmpReference=resultat.reference;obj._pmpPoster=resultat.poster;return resultat;
    })();
    try{return await plan.promise;}catch(error){plan.promise=null;throw error;}
  };
  envoyer.terminer=function(obj){plans.delete(obj);};
  passioMediaProteges.surInvalidation(function(){plans=new WeakMap();});
  return envoyer;
})();
passioMediaProteges.verifierParent=async function(genre,attendu,resultat){
  var capture=passioMediaProteges.capture();
  if(!/^(posts|stories)$/.test(genre)||!attendu||attendu.author_id!==capture.uid||!/^[A-Za-z0-9_-]{1,120}$/.test(attendu.id||""))return false;
  var donnees=resultat&&resultat.data;
  if(resultat&&resultat.error){
    if(resultat.error.code!=="23505")return false;
    var relu=await passioMediaProteges.avecSession(async function(c){return supa.from(genre).select("id,author_id,media_url").eq("id",attendu.id).maybeSingle().abortSignal(c.signal);});
    if(relu.error)return false;donnees=relu.data;
  }
  var row=Array.isArray(donnees)?donnees.length===1&&donnees[0]:donnees;
  return passioMediaProteges.courant(capture)&&!!row&&row.id===attendu.id&&row.author_id===capture.uid&&row.media_url===attendu.media_url;
};
passioMediaProteges.appliquerEnvoi=function(obj,resultat){
  if(resultat){
    if(Object.prototype.hasOwnProperty.call(obj,"media"))obj.media=resultat.reference;
    else if(obj.type==="video")obj.video=resultat.reference;else if(obj.type==="audio")obj.audio=resultat.reference;else obj.image=resultat.reference;
    if(resultat.poster){obj.poster=resultat.poster;obj.image=resultat.poster;}
  }
  passioMediaProteges.envoyer.terminer(obj);
};
// Presentation seulement : ces metadonnees ne prouvent aucun droit ni MIME.
passioMediaProteges.presentation=function(row){
  var ref=passioMediaProteges.parser(row&&row.media_url);if(!ref||ref.type!=="posts"||ref.id!==row.id)return null;
  var raw=row.shared_data;try{if(typeof raw==="string")raw=JSON.parse(raw);}catch(_){return null;}
  var info=raw&&raw.passio_media;
  if(!info||info.protocol!==1||["photo","video","audio"].indexOf(info.type)===-1)return null;
  var poster=passioMediaProteges.parser(info.poster),couverture=null;
  if(poster&&poster.type===ref.type&&poster.id===ref.id&&poster.asset===ref.asset&&poster.variant==="poster")couverture=info.poster;
  return {type:info.type,image:info.type==="photo"?row.media_url:couverture,video:info.type==="video"?row.media_url:null,audio:info.type==="audio"?row.media_url:null,poster:couverture};
};
// END PRIVATE MEDIA UPLOAD v1
async function supaUploadMedia(postId, folder, base64Data, mediaType, opts) {
  if(["photos","videos","audios"].indexOf(folder)!==-1)return null; // Publications/stories : reservation protegee obligatoire.
  console.log(`📤 [UPLOAD] Début upload ${folder}/${postId}`);

  if (!base64Data || !base64Data.startsWith("data:")) {
    console.warn("⚠️ [UPLOAD] Format base64 invalide - utiliser fallback");
    return base64Data;  // Retourner le base64 comme fallback
  }

  try {
    // ⚠️ Tester `supa.storage` ne prouve plus rien : le stub hors ligne l'expose
    // (il doit le faire, sinon toute pièce jointe lève). Sans `_supaReal`, on
    // paierait le downscale canvas + l'atob de la base64 entière (~25 Mo pour
    // une vidéo), trois fois de suite via supaPublishPostWithRetry, pour finir
    // sur l'échec d'upload de la ligne ~2800. Même verdict, gel d'UI en moins.
    if (!supa || !window._supaReal) return base64Data;

    // Images (hors GIF) : downscale avant conversion en Blob.
    var _estImage = mediaType !== "video" && mediaType !== "audio" && base64Data.indexOf("data:image/") === 0 && base64Data.indexOf("data:image/gif") !== 0;
    if (_estImage) {
      try { base64Data = await _downscaleImageForUpload(base64Data); } catch (e) {}
    }
    // Une version légère à côté de la grande, quand l'APPELANT la demande : le
    // dossier ne suffit pas à le dire (les stories photo vont aussi dans
    // `photos`, et gardent leur image plein écran). La liste des dossiers reste
    // une seconde garde : une légère ne naît jamais hors d'un dossier d'images.
    var _legere = null, _legereDemandee = !!(opts && opts.legere) && _estImage && DOSSIERS_IMAGE_LEGERE.indexOf(folder) !== -1;
    var _cache = (opts && /^\d{1,8}$/.test(String(opts.cache || ""))) ? String(opts.cache) : "31536000";
    if (_legereDemandee) {
      var _largeurLegere = DOSSIERS_AVATAR.indexOf(folder) !== -1 ? IMAGE_LEGERE_LARGEUR_AVATAR : undefined;
      try { _legere = await _imageLegerePourFil(base64Data, _largeurLegere); } catch (e) { _legere = null; }
    }

    // Convertir base64 en Blob — découpe sur « ;base64, » (PAS la première
    // virgule : un mime « …codecs=avc1,mp4a… » contient une virgule → l'ancien
    // split(",") produisait un base64 invalide, atob levait, et le catch final
    // renvoyait le base64 en douce → media_url NULL en DB).
    const b64i = base64Data.indexOf(";base64,");
    if (b64i === -1) return base64Data;
    const bstr = atob(base64Data.slice(b64i + 8));
    const u8arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
    const blob = new Blob([u8arr], { type: (base64Data.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream" });

    let ext = ".jpg";
    // Extension fidèle au conteneur réel : un webm renommé .mp4 trompe les
    // heuristiques de lecture (iOS surtout, qui se fie aussi à l'URL).
    if (mediaType === "video") ext = (base64Data.indexOf("data:video/webm") === 0) ? ".webm" : ".mp4";
    // ⚠️ Même exigence que pour la vidéo, juste au-dessus — elle n'avait pas été
    // appliquée ici. `.mp3` était écrit EN DUR alors que MediaRecorder n'en
    // produit JAMAIS : le Studio enregistre en `audio/webm` (Android) ou
    // `audio/mp4` (iPhone). Le fichier arrivait donc dans Storage avec une
    // extension qui mentait sur son contenu, et iOS — qui se fie aussi à l'URL —
    // refusait de le lire. On dérive l'extension du conteneur RÉEL.
    else if (mediaType === "audio") {
      ext = (base64Data.indexOf("data:audio/webm") === 0) ? ".webm"
          : (base64Data.indexOf("data:audio/ogg") === 0) ? ".ogg"
          : ".m4a";                                  // audio/mp4 → .m4a
    }
    else if (base64Data.indexOf("data:image/webp") === 0) ext = ".webp";
    else if (base64Data.indexOf("data:image/png") === 0) ext = ".png";
    else if (base64Data.indexOf("data:image/gif") === 0) ext = ".gif";
    // ⚠️ Tout autre type d'image tombait sur « .jpg » par défaut : un HEIC d'iPhone
    // se retrouvait servi en .jpg, que la plupart des navigateurs refusent de
    // décoder — média en ligne mais invisible, sans le moindre signal. On rend
    // l'extension fidèle au type réel plutôt que de mentir sur le contenu.
    else {
      var _mime = (base64Data.match(/^data:image\/([a-z0-9.+-]+)/i) || [])[1];
      if (_mime && !/^(jpeg|jpg)$/i.test(_mime)) ext = "." + _mime.toLowerCase();
    }
    const filePath = `${folder}/${MY_UID}/${postId}${ext}`;

    const { error } = await supa.storage.from("content").upload(filePath, blob, {
      cacheControl: _cache,
      upsert: true,
    });

    if (error) return base64Data;

    // ⚠️ ORPHELIN. À partir d'ici le fichier EST dans Storage. Si l'on repart avec
    // le base64, l'appelant considérera l'upload échoué et n'écrira jamais l'URL :
    // le fichier restera en ligne, référencé par personne, facturé pour toujours.
    // On le retire donc avant de rendre la main.
    var _obtenue = null;
    try {
      const { data: publicUrl } = supa.storage.from("content").getPublicUrl(filePath);
      if (publicUrl?.publicUrl) _obtenue = cdnUrl(publicUrl.publicUrl);
    } catch (e) {}
    // La légère APRÈS la grande : si elle échoue, la grande vit seule, sans
    // marqueur, et tout se passe comme avant. Jamais l'inverse (une légère sans
    // grande serait une photo sans original).
    if (_obtenue && _legere) {
      var _issue = "legere";
      try {
        var _cheminLeger = _cheminImageLegere(filePath, _legere.format);
        var _resLeger = await supa.storage.from("content").upload(_cheminLeger, _blobDepuisDataUrl(_legere.dataUrl), { cacheControl: _cache, upsert: true });
        if (!_resLeger.error) {
          const { data: _urlLegere } = supa.storage.from("content").getPublicUrl(_cheminLeger);
          if (_urlLegere?.publicUrl) _obtenue = cdnUrl(_urlLegere.publicUrl); else _issue = "url_legere_absente";
        } else _issue = "envoi_legere_refuse";
      } catch (e) { _issue = "envoi_legere_erreur"; }
      // Une mesure par photo : les octets réellement produits, jamais l'URL.
      try { if (window.tel && tel.action) tel.action("image_legere", {
        grande_octets: _octetsDataUrl(base64Data), legere_octets: _octetsDataUrl(_legere.dataUrl),
        largeur: _legere.largeur, format: _legere.format, issue: _issue
      }); } catch (e) {}
    } else if (_legereDemandee && _obtenue) {
      try { if (window.tel && tel.action) tel.action("image_legere", { grande_octets: _octetsDataUrl(base64Data), legere_octets: 0, largeur: 0, format: "aucune", issue: "sans_legere" }); } catch (e) {}
    }
    if (_obtenue) return _obtenue;
    try { await supa.storage.from("content").remove([filePath]); } catch (e) {}
    console.warn("upload : URL publique introuvable, fichier retiré de Storage —", filePath);
    return base64Data;

  } catch (e) {
    return base64Data;
  }
}

// Version legacy (fallback)
async function supaPublishPost(post) {
  try { await supaPublishPostWithRetry(post); } catch(e) {}
}

// `authorId` (2026-07-20) : restreint le chargement aux posts d'UN auteur —
// utilisé par la vue « profil visité », qui doit montrer TOUT son contenu (y
// compris des posts trop anciens pour la page courante du fil). Dans ce mode on
// ne touche PAS `_feedServerMayHaveMore` (c'est l'état de pagination DU FIL).
const FEED_SERVER_PAGE_SIZE = 20;
let _feedPagination = null;
// ⚠️ DEUX LECTURES DE LA TÊTE DU FIL PEUVENT SE CROISER, ET LA PLUS ANCIENNE
// GAGNAIT (D-06, audit du 2026-11-02). Cinq appelants relisent la PREMIÈRE page
// sans génération — tirer-pour-rafraîchir (app-02), retour en ligne (app-09),
// contenu public de la première visite, rechargement après publication,
// démarrage — et chacun fait `state.supabasePosts = posts` à la réponse. Deux
// gestes rapprochés sur un réseau instable : la réponse partie en premier
// arrive en dernier et REMPLACE le fil par une page PLUS VIEILLE. Mesuré au
// banc (faux serveur qui répond à la 1re requête après la 2e) : le fil gardait
// « ANCIENNE page », la « NOUVELLE » était perdue jusqu'au filet suivant.
// Le filet de 60 s (`generation`) se protège déjà ; ici c'est la règle pour
// TOUS les appelants, au seul point d'étranglement : chaque lecture de tête
// prend un numéro, et une lecture DÉPASSÉE par une plus récente rend `[]` —
// la valeur que tous les appelants traitent déjà comme « rien à remplacer ».
// Les pages suivantes (`offset`/`cursor`) et les profils (`authorId`) ne sont
// pas concernés : ils ne remplacent pas la tête.
let _feedTeteSeq = 0;
let _feedTeteDerniereServie = 0;
let _feedCartesBrutes = null;
let _feedCartesRpcAbsentJusqua = 0;
const _feedRevisionsAffichees = new WeakMap();

async function supaLoadPosts(offset = 0, authorId = null, options = {}) {
  // Hors du `try` : le `catch` final rend lui aussi le verdict réseau de la tête.
  let teteSeq = 0;
  try {
    const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
    const cacheGeneration = typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0;
    const paginationAvant = _feedPagination;
    teteSeq = (!authorId && !options.pagePassions && !options.pageIds && offset === 0 && !options.cursor) ? ++_feedTeteSeq : 0;
    const lectureValide = () => owner === (typeof MY_UID !== "undefined" ? MY_UID : null)
      && cacheGeneration === (typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0)
      && (options.generation === undefined || options.generation === _feedRefreshGeneration)
      && (!teteSeq || teteSeq > _feedTeteDerniereServie);
    // Une lecture de tête qui va rendre son verdict (données ou page vide) est
    // désormais la plus récente SERVIE : celles parties avant elle sont périmées.
    // Le serveur a répondu : le réseau n'est pas en panne (séparateur du fil, app-02).
    const servir = () => {
      if (teteSeq && teteSeq > _feedTeteDerniereServie) {
        _feedTeteDerniereServie = teteSeq;
        noterLectureTeteFil(false);
        if (options.teteServie) options.teteServie(teteSeq);
      }
    };
    const pageSize = authorId ? 60 : FEED_SERVER_PAGE_SIZE;
    const extraAvant = !authorId && !options.pagePassions && !options.pageIds && offset === 0 ? new Set((window._feedExtraPosts || []).map(p => p.id)) : null;
    // ⚠️ `event_id` fait partie du SELECT depuis le 2026-08-28. Il était ÉCRIT
    // par `supaPublishPostWithRetry` mais jamais RELU : une publication reliée
    // à une activité perdait son lien au premier rechargement, et le
    // « Voir l'activité » du fil (lot UI-3B) ne fonctionnait donc que sur le
    // contenu de démonstration. Défaut silencieux : rien n'échouait, la porte
    // vers l'IRL disparaissait simplement.
    // `edited_at` (CRE-C16 / FIL-C24, migration du 2026-11-13) : la mention
    // « modifié ». Même repli qu'`event_id` sur une base pas encore migrée.
    const compacte = typeof PassioCartesFil !== "undefined" && PassioCartesFil.lectureCompacteActive?.(SUPABASE_URL) === true;
    // Une PWA peut encore servir l'ancien module de cartes pendant la mise à jour.
    var COLONNES = "id, author_id, passion_id, mood, content, media_url, created_at, edited_at, is_reel, overlays, vlog, shared_from_post_id, shared_data, event_id, profiles!author_id(username,emoji,color,avatar_url,is_private)";
    if (compacte) COLONNES = PassioCartesFil.colonnesDirectes;
    async function _interroger(cols, idsCites) {
      let q = supa.from("posts").select(cols);
      if (compacte && typeof q.setHeader === "function") q = q.setHeader("Accept", PassioCartesFil.acceptDirect);
      if (idsCites) {
        const resultat = await q.in("id", idsCites).limit(idsCites.length);
        if (compacte && Array.isArray(resultat.data)) resultat.data = resultat.data.map(PassioCartesFil.normaliserLigneDirecte);
        return resultat;
      }
      if (authorId) q = q.eq("author_id", authorId);
      if (options.pagePassions) q = q.in("passion_id", options.pagePassions.ids);
      // Pages pro (2026-12-17) : les publications d'UNE page, par identifiants
      // (`publications_pages`, js/pages-pro.js). Ni curseur ni cache du fil.
      if (options.pageIds) q = q.in("id", options.pageIds);
      if (options.postId) q = q.eq("id", options.postId);
      // Le curseur porte la dernière ligne BRUTE, même si le filtre local la
      // cache. Une insertion/suppression récente ne décale plus la page suivante.
      if (!authorId && options.cursor) {
        const date = JSON.stringify(options.cursor.created_at);
        const id = JSON.stringify(options.cursor.id);
        q = q.or("created_at.lt." + date + ",and(created_at.eq." + date + ",id.lt." + id + ")");
      }
      const debut = options.cursor && !authorId ? 0 : offset;
      const resultat = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).range(debut, debut + pageSize - 1);
      if (compacte && Array.isArray(resultat.data)) resultat.data = resultat.data.map(PassioCartesFil.normaliserLigneDirecte);
      return resultat;
    }
    // La variante a réduit les octets, mais a dépassé le seuil de latence du banc.
    const versionner = teteSeq && owner && SUPABASE_URL === "https://fcksxofaelcdmmifnwjo.supabase.co"
      && window.PASSIO_SUPABASE_CIBLE?.testerCartesFil === true
      && Date.now() >= _feedCartesRpcAbsentJusqua && typeof PassioCartesFil !== "undefined";
    const precedentBrut = _feedCartesBrutes;
    function carteAdmissible(r) {
      return !r.profiles?.is_private && !(typeof postSupprime === "function" && postSupprime(r.id))
        && !projectionHeritageLecture().candidat(r.media_url);
    }
    let resultat = versionner ? await PassioCartesFil.lire(connues => supa.rpc("fil_cartes_page", { _versions: connues }),
      precedentBrut && precedentBrut.owner === owner && precedentBrut.generation === cacheGeneration
        ? precedentBrut.page : null, carteAdmissible) : await _interroger(COLONNES);
    if (versionner && ["PGRST202", "42883", "42501", "PAGE_FIL_INVALIDE"].includes(resultat.error?.code)) {
      if (["PGRST202", "42883"].includes(resultat.error.code)) _feedCartesRpcAbsentJusqua = Date.now() + 3600000;
      resultat = await _interroger(COLONNES);
    }
    let { data, error, status } = resultat;
    if (error && /edited_at/.test(error.message || "")) {
      COLONNES = COLONNES.replace(" edited_at,", "");
      ({ data, error, status } = await _interroger(COLONNES));
    }
    // Repli symétrique de celui de l'écriture : sur une base où la migration
    // IRL v2 n'est pas appliquée, un SELECT nommant `event_id` échoue en bloc
    // et VIDERAIT le fil. On réessaie sans la colonne plutôt que de tout perdre.
    if (error && /event_id/.test(error.message || "")) {
      COLONNES = COLONNES.replace(", event_id,", ",");
      ({ data, error, status } = await _interroger(COLONNES));
    }
    if (error) {
      diagLog("feed_lecture: " + error.message);
      // ⚠️ UNE PANNE N'EST PAS UNE PAGE VIDE (2026-11-09) : les deux rendent `[]`,
      // seul ce verdict dit au séparateur du fil laquelle des deux annoncer.
      // Un REFUS (401/403, 42501, PGRST*) prouve que le serveur a répondu : la
      // communauté s'affiche telle que la RLS la donne. Une passerelle en 5xx ou
      // un débit dépassé (429), non — rien n'a été lu (relecture du 09/11 : un
      // 503 après « Réessayer » réannonçait une communauté vide). `status` est
      // hors de l'objet `error` chez supabase-js. Ce verdict ne sert QU'À
      // l'affichage : `estEchecReseau` reste seul juge du rejeu.
      if (teteSeq && teteSeq > _feedTeteDerniereServie) {
        noterLectureTeteFil(estEchecReseau(error) || status >= 500 || status === 429);
      }
      if (options.propagerErreur) throw error;
      return [];
    }
    if (!lectureValide()) return [];
    data=await passioMediaProteges.projeterHeritageLignes(data||[]);
    if(!lectureValide())return [];
    const lignesBrutes = data || [];
    // Ne publier ni curseur ni cache avant le dernier await d'hydratation.
    function memoriserPage() {
      if (authorId || options.pageIds || !lectureValide()) return;
      if (teteSeq) {
        const page = resultat.cache;
        if (page) {
          const visibles = new Set(data.map(r => r.id));
          for (const id of page.lignes.keys()) if (!visibles.has(id)) page.lignes.delete(id);
        }
        _feedCartesBrutes = page && page.lignes.size ? { owner, generation: cacheGeneration, page } : null;
      }
      const derniere = lignesBrutes[lignesBrutes.length - 1];
      const cursor = derniere && derniere.created_at ? { created_at: derniere.created_at, id: derniere.id } : null;
      if (options.pagePassions) {
        // La recherche du visiteur a sa propre frontière, y compris si toutes
        // les lignes brutes ont été exclues à l’hydratation.
        options.pagePassions.suite = lignesBrutes.length === pageSize ? cursor : null;
        return;
      }
      const suite = {
        owner, offset: offset + lignesBrutes.length,
        cursor,
        more: lignesBrutes.length === pageSize,
        advanced: offset > 0 || !!options.cursor,
        head: offset === 0 ? lignesBrutes.map(p => p.id).join("|") : (paginationAvant && paginationAvant.head),
      };
      // Une page lancée sous l'ancienne tête peut encore fournir des posts,
      // mais ne doit pas franchir la frontière installée par un refresh récent.
      if (suite.advanced && _feedPagination !== paginationAvant) return;
      // Tête inchangée : conserver la position et la fin de liste connues.
      // Tête modifiée : repartir de sa frontière, sinon une rafale de nouveaux
      // posts pourrait laisser un trou entre elle et les pages plus anciennes.
      if (!_feedPagination || _feedPagination.owner !== owner || suite.advanced || !_feedPagination.advanced
          || suite.head !== _feedPagination.head) {
        _feedPagination = suite;
        window._feedServerMayHaveMore = suite.more;
      }
      if (extraAvant) {
        const ids = new Set(lignesBrutes.map(p => p.id));
        const frontiere = derniere && supaTs(derniere.created_at);
        window._feedExtraPosts = (window._feedExtraPosts || []).filter(function (p) {
          if (!extraAvant.has(p.id)) return true; // arrivé en direct pendant la lecture
          if (ids.has(p.id)) return false;        // relu, éventuellement masqué par les filtres
          if (lignesBrutes.length < pageSize) return false; // instantané serveur complet
          // Les anciennes pages restent disponibles ; une suppression dans
          // la tranche relue, elle, n'est jamais réinjectée par le cache.
          return !p.createdAt || !frontiere || p.createdAt < frontiere
            || (p.createdAt === frontiere && p.id < derniere.id);
        });
      }
    }
    // 🔒 Comptes privés : leurs posts ne sont montrés qu'à leurs abonnés (et à
    // eux-mêmes). Filtré côté client (le feed/bobines/profil visité passent tous
    // par ici) — filet visuel de beta, pas une barrière RLS.
    const _following = (state.user && state.user.following) || [];
    const auteurVisible = r =>
      !r.profiles?.is_private || r.author_id === MY_UID || _following.includes(r.author_id);
    data = (data || []).filter(auteurVisible);
    // 🪦 Publications supprimées : elles ne doivent JAMAIS revenir par une page
    // serveur. C'est le point d'étranglement de TOUTES les lectures de posts
    // (fil, rafraîchissement 60 s, pull-to-refresh, retour d'arrière-plan,
    // rechargement d'après publication, profil, bobines) — filtrer ici couvre
    // les consommateurs d'un coup, y compris ceux qui n'existent pas encore.
    // Le cas normal est une liste vide : coût nul.
    if (typeof postSupprime === "function") {
      data = data.filter(function (r) { return !postSupprime(r.id); });
    }
    if (!data || !data.length) { memoriserPage(); servir(); return []; }
    // Compteurs, mon like, aperçus et réactions : UNE lecture groupée pour la
    // page (`fil_compteurs`), et les quatre lectures d'avant en repli tant que
    // la fonction n'est pas en base.
    const postIds = data.map(r => r.id);
    const idsPage = new Set(postIds);
    const idsCites = [...new Set(data.map(r => r.shared_from_post_id).filter(id => id && !idsPage.has(id)))];
    // Une lecture groupée retrouve aussi la source d'une ancienne republication.
    // Ces lignes ne changent ni la page du fil, ni son curseur, ni ses compteurs.
    let sources = [];
    let sourcesLues = false;
    if (idsCites.length) {
      const refusAcces = (erreur, statut) => [401, 403].includes(Number(statut || erreur?.status))
        || erreur?.code === "42501";
      try {
        const reponse = await _interroger(COLONNES, idsCites);
        if (!reponse.error && Array.isArray(reponse.data)) {
          const lignes = reponse.data.filter(r => idsCites.includes(r.id) && auteurVisible(r)
            && !postSupprime(r.id) && !(state.user.blocked || []).includes(r.author_id));
          sources = await passioMediaProteges.projeterHeritageLignes(lignes);
          sourcesLues = true;
        } else if (refusAcces(reponse.error, reponse.status)) {
          sourcesLues = true;
        }
      } catch (e) {
        sourcesLues = refusAcces(e);
        diagLog("lecture des publications citées", e && e.message);
      }
      if (!lectureValide()) return [];
    }
    const likeReadTokens = new Map(postIds.map(id => [id, _postLikeReadToken(id)]));
    // RV-39 : les réactions d'autrui déjà sur MES copies avant la lecture — les
    // seules que sa réponse a le droit de retirer (`_recopierReactionsAutrui`, app-04).
    const reactionsAvant = (typeof _reactionsAutruiAvantLecture === "function") ? _reactionsAutruiAvantLecture(postIds) : null;
    const complements = await _chargerComplementsFil(postIds);
    if (!lectureValide()) return [];
    // Résout les auteurs des aperçus en une requête (sans embed) — le cache ne
    // redemande que les manquants.
    // ⚠️ ET LEURS RÉPONSES ET « J'AIME » (2026-11-13, retour de Benjamin, captures
    // à l'appui). `fil_compteurs` rend le TEXTE des deux aperçus, pas leurs
    // interactions : sur la carte du fil, un commentaire qui portait quatre
    // réponses et sept « j'aime » s'affichait nu, et la bulle disait « 1 » — il
    // fallait ouvrir la publication pour voir qu'on lui avait répondu. Une lecture
    // de plus par page, bornée aux DEUX aperçus que la carte montre (le repli
    // sans `fil_compteurs` en rend jusqu'à 200 : on ne lit pas les leurs).
    const idsApercus = [];
    complements.parPost.forEach(function (c) { (c.apercus || []).slice(0, FIL_APERCUS_PEINTS).forEach(function (a) { if (a && a.id) idsApercus.push(a.id); }); });
    const [commentProfs, interApercus] = await Promise.all([
      _resolveProfilesByIds(complements.auteursApercus, lectureValide),
      idsApercus.length ? supaLoadCommentInteractions(idsApercus) : Promise.resolve(null),
    ]);
    if (!lectureValide()) return [];
    memoriserPage();
    servir();
    const cartes = data.concat(sources).map((r, idx) => {
      // Compléments en échec (D14-01) : la copie précédente fait foi, rien n'est
      // remis à zéro ; une publication jamais vue retombe sur le vide.
      const cpl = complements.parPost.get(r.id)
        || (complements.source === "echec" ? _complementConserve(r.id) : null)
        || _complementFilVide();
      // Une discussion déjà ouverte tient plus que les deux aperçus : le filet
      // remplace l'objet à chaque tour, il ne doit pas la ramener à deux lignes
      // (ni perdre son curseur) sous un titre qui en annonce quarante.
      const precedent = _discussionChargee(r.id, cpl.apercus, commentProfs);
      // Les interactions d'un aperçu : celles que la lecture vient de rendre ;
      // sinon (lecture en échec, ou aucune ligne pour lui) celles que sa copie
      // précédente portait — même règle que `hydrateCommentInteractions`, qui ne
      // touche pas un commentaire sans ligne. Sans ce report, chaque tour du
      // filet (l'objet est refait à chaque lecture) effaçait une réponse ou un
      // « j'aime » encore en route.
      const avantPost = (!precedent && typeof findPostAnywhere === "function") ? findPostAnywhere(r.id) : null;
      const avantCommentaires = (avantPost && Array.isArray(avantPost.comments)) ? avantPost.comments : [];
      const postComments = precedent ? precedent.comments : cpl.commentairesAvant ? cpl.commentairesAvant : cpl.apercus.map(c => {
        const cp = commentProfs[c.author_id] || {};
        const inter = (interApercus && interApercus[c.id]) || avantCommentaires.find(function (x) { return x && x.id === c.id; }) || null;
        return {
        id: c.id, authorId: c.author_id,
        authorName: cp.username || "Profil",
        authorEmoji: cp.emoji || "✨",
        text: c.content || "", content: c.content || "",
        createdAt: supaTs(c.created_at),
        fromSupabase: true,
        ...(inter ? { likes: inter.likes || 0, likedBy: (inter.likedBy || []).slice(), replies: (inter.replies || []).slice() } : {}),
      };});

      // Diagnostic du premier post
      if (idx === 0 && !passioMediaProteges.parser(r.media_url)) {
        diagLog(`📌 Post #1 détails:`);
        diagLog(`  - author_id: "${r.author_id}"`);
        diagLog(`  - passion_id: "${r.passion_id}"`);
        diagLog(`  - created_at (raw): ${r.created_at}`);
        const ts = supaTs(r.created_at);
        diagLog(`  - createdAt (ms): ${ts}`);
        diagLog(`  - Heure locale: ${new Date(ts).toLocaleString('fr-FR')}`);
        diagLog(`  - profiles?.username: "${r.profiles?.username}"`);
        diagLog(`  - profiles?.emoji: "${r.profiles?.emoji}"`);
        diagLog(`  → Affichera: "${r.profiles?.username || "Passionné"}"`);
        diagLog(`🎯 Passion filtrée actuelle: ${_activeFeedPassions.size > 0 ? Array.from(_activeFeedPassions).join(",") : "AUCUNE"}`);

        // ✅ DIAGNOSTIC VIDÉO
        diagLog(`📹 DIAGNOSTIC MEDIA:`);
        diagLog(`  - media_url défini? ${r.media_url ? "✅" : "❌"}`);
        if (r.media_url) {
          diagLog(`  - media_url: ${r.media_url.substring(0, 80)}...`);
          diagLog(`  - Contient .mp4? ${r.media_url.includes(".mp4") ? "✅" : "❌"}`);
          diagLog(`  - Contient videos/? ${r.media_url.includes("videos/") ? "✅" : "❌"}`);
          diagLog(`  - Contient .jpg/.png? ${r.media_url.includes(".jpg") || r.media_url.includes(".png") ? "✅" : "❌"}`);
          diagLog(`  - Contient photos/? ${r.media_url.includes("photos/") ? "✅" : "❌"}`);
        }
      }

      // Cache le profil de l'auteur (photo comprise) → propagation partout.
      // La passion du POST n'est pas celle du PROFIL : cet embed ne la relit pas.
      try { if (r.profiles && r.author_id) cacheRemoteProfile({ id: r.author_id, username: r.profiles.username, emoji: r.profiles.emoji, color: r.profiles.color, avatar_url: r.profiles.avatar_url }); } catch(e) {}
      const _pmpRef=passioMediaProteges.parser(r.media_url),_pmpPresentation=_pmpRef?passioMediaProteges.presentation(r):null;
      const loadedPost = {
        id: r.id, authorId: r.author_id,
        authorName: r.profiles?.username || "Profil",  // ✅ Doit toujours avoir un username depuis Supabase!
        authorEmoji: r.profiles?.emoji || "✨",  // ✅ Utiliser l'emoji depuis profiles
        authorColor: r.profiles?.color || "#8b5cf6",  // ✅ Utiliser la couleur depuis profiles
        authorAvatar: r.profiles?.avatar_url || null,  // 📷 Photo de profil (URL Storage) si définie
        authorPrive: r.profiles?.is_private === true,  // FIL-C27 : cadenas « Réservé aux abonnés »
        // ⚠️ Jamais « autre » : cette valeur fantôme n'est dans aucun des 19
        // identifiants du référentiel. Elle ne changeait rien à l'affichage
        // (`passionById` retombe sur son défaut dans les deux cas) mais elle
        // repartait en ÉCRITURE dès qu'un post relu était repartagé.
        passion: r.passion_id || null, mood: r.mood || "all",
        // ✅ Détecter le type basé sur l'extension du fichier dans media_url
        type: (() => {
          // ⚠️ ON GARDE LE TYPAGE « vlog », alors même que la fonctionnalité est
          // retirée (§6) — et c'est une garantie de CONFIDENTIALITÉ, pas une
          // survivance. La visibilité d'un carnet (« public / abonnés / privé »)
          // vit dans ce blob jsonb, hors de portée de la RLS : la ligne `posts`
          // part à quiconque peut lire l'auteur. C'est ce type qui permet à
          // `allFeedPosts` de les écarter TOUS, sans exception. Retirer cette
          // ligne ferait retomber un carnet « Privé » sur son type de média et
          // l'afficherait, en clair, dans le fil de tout le monde.
          if (r.vlog) return "vlog";
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.type:"text";
          if (!r.media_url) return "text";
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp4") || url.includes("videos/")) return "video";
          if (url.includes(".mp3") || url.includes(".wav") || url.includes("audios/")) return "audio";
          if (url.includes(".jpg") || url.includes(".png") || url.includes("photos/")) return "photo";
          return r.post_type || "photo";  // Fallback
        })(),
        text: r.content || "",
        // ✅ Charger media_url dans la bonne variable selon le type détecté
        image: (() => {
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.image:null;
          if (!r.media_url) return null;
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp4") || url.includes("videos/")) return null;
          if (url.includes(".mp3") || url.includes(".wav") || url.includes("audios/")) return null;
          return r.media_url;
        })(),
        video: (() => {
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.video:null;
          if (!r.media_url) return null;
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp4") || url.includes("videos/")) return r.media_url;
          return null;
        })(),
        audio: (() => {
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.audio:null;
          if (!r.media_url) return null;
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp3") || url.includes(".wav") || url.includes("audios/")) return r.media_url;
          return null;
        })(),
        createdAt: supaTs(r.created_at),  // ✅ Ajouter Z pour indiquer que c'est UTC!
        editedAt: r.edited_at ? supaTs(r.edited_at) : null,  // « modifié » (CRE-C16 / FIL-C24)
        likes: cpl.likes,
        liked: cpl.aime,
        comments: postComments, fromSupabase: true,
        ...(precedent ? { _commentsSuite: precedent.suite, ...(precedent.pagine ? { _commentsPagine: true } : {}) }
          : (cpl.commentairesAvant && cpl.suite !== undefined) ? { _commentsSuite: cpl.suite, ...(cpl.pagine ? { _commentsPagine: true } : {}) } : {}),
        // Compte EXACT des commentaires de premier niveau (RLS du lecteur) ;
        // `comments` ne porte plus que les aperçus. `nbCommentairesPost` (app-02)
        // est la seule autorité d'affichage. Absent (repli), on compte la liste.
        ...(Number.isSafeInteger(cpl.commentaires) ? { commentsTotal: cpl.commentaires } : {}),
        // `ci` : l'identifiant de la ligne (R37). Le repli du fil le lit ;
        // `fil_compteurs` ne le rend pas, et la clé naturelle le retrouve si
        // cet appareil a déjà lu ou reçu la ligne (`_ciRetrouverId`, app-04).
        // Une réaction dont le retrait est arrivé PENDANT cette lecture ne revient
        // pas : sa pierre tombale par clé l'écarte (RV-39, `_ciReactionPostTombee`).
        reactions: cpl.reactionsAvant ? cpl.reactionsAvant : cpl.reactions.filter(x =>!(typeof _ciReactionPostTombee === "function" && _ciReactionPostTombee(r.id, x)))
          .map(x => ({ id: (x.kind === "emoji" ? "semoji_" : "sgif_") + x.created_at + "_" + x.user_id,
            ci: x.id || (typeof _ciRetrouverId === "function"
              ? _ciRetrouverId({ comment_id: r.id, user_id: x.user_id, kind: x.kind, payload: x.payload, created_at: x.created_at })
              : null),
            authorId: x.user_id, text: x.payload,
            type: x.kind === "emoji" ? "emoji_reaction" : "gif_reaction", createdAt: supaTs(x.created_at) })),
        isReel: !!r.is_reel, // bobine (exclu du feed, affiché dans Bobines)
        // 🤝 Activité rattachée : c'est CE champ que `refEvenement()` (UI-3B)
        // lit pour poser « Voir l'activité ». Absent, la publication est
        // traitée comme non reliée — sans erreur, et sans porte vers l'IRL.
        ...(r.event_id ? { eventId: r.event_id } : {}),
        overlays: r.overlays || null,
        // ⚠️ La réhydratation des champs de carnet a été retirée (§6) : aucun
        // viewer ne les lit plus. La colonne `vlog` reste demandée dans le
        // SELECT — c'est elle qui permet, plus bas, de reconnaître un carnet
        // ancien pour l'écarter de l'affichage.
        // 🔄 Repost support: parse shared_from_post_id and shared_data if applicable
        ...(r.shared_from_post_id && { sharedReel: r.shared_from_post_id }),
        ...(_pmpPresentation&&{poster:_pmpPresentation.poster}),
        ...(r.shared_data && { sharedReelData: (() => {
          try {
            const partage = typeof r.shared_data === 'string' ? JSON.parse(r.shared_data) : r.shared_data;
            // Les activités ne référencent pas un post source. À l'inverse,
            // passio_media seul n'est jamais un snapshot de republication.
            return partage && typeof partage === "object" && !Array.isArray(partage)
              && (r.shared_from_post_id || (partage.kind === "event" && typeof partage.id === "string" && partage.id))
              ? partage : null;
          } catch(e) {
            console.warn("Failed to parse shared_data:", e);
            return null;
          }
        })() }),
      };
      if (idx >= data.length) return loadedPost;
      // Mes publications vivent AUSSI dans `userPosts`, que `findPostAnywhere`
      // préfère : le total exact s'y écrit, sinon la discussion s'ouvre sur un
      // total recalé à la page (30) au lieu du compte serveur. Le compte de
      // « j'aime » s'y écrit plus bas, par `_postLikeReconcileLoaded` (app-03),
      // et seulement s'il est retenu (aucun geste en vol, réponse la plus fraîche).
      if (Number.isSafeInteger(loadedPost.commentsTotal) && state.userPosts) {
        state.userPosts.forEach(function (u) { if (u && u.id === r.id) u.commentsTotal = loadedPost.commentsTotal; });
      }
      if (loadedPost.eventId && r.author_id === MY_UID) {
        const copie = (state.userPosts || []).find(u => u.id === r.id && u.authorId === r.author_id);
        if (copie && (copie.eventId !== loadedPost.eventId || copie.sortieARelier)) {
          copie.eventId = loadedPost.eventId;
          delete copie.sortieARelier;
          saveState();
        }
      }
      // RV-39 : et les réactions d'AUTRUI, que la pastille y lit. Avant, elle
      // ne montrait sur l'appareil qui a publié que ce qui était arrivé en
      // direct. Seulement si cette lecture a vraiment LU les réactions : une
      // liste vide d'échec n'est pas une absence. Mes entrées restent les miennes.
      if (cpl.reactionsLues === true && typeof _recopierReactionsAutrui === "function") {
        _recopierReactionsAutrui(r.id, loadedPost.reactions, reactionsAvant);
      }
      const carte = _postLikeReconcileLoaded(loadedPost, likeReadTokens.get(r.id), cpl.likesLusLe);
      _feedRevisionsAffichees.set(carte, [r.xmin, r.profiles?.xmin, _pmpRef && _pmpPresentation ? r.media_url : ""].join(":"));
      return carte;
    });
    const parId = new Map(cartes.map(p => [p.id, p]));
    const page = cartes.slice(0, data.length);
    for (const p of page) {
      const source = p.sharedReel && parId.get(p.sharedReel);
      if (!p.sharedReel) continue;
      if (source && source !== p) {
        // Une référence circulaire ne doit jamais entrer dans l'état client.
        const { _originalCite, ...original } = source;
        p._originalCite = original;
      } else if (sourcesLues) {
        p._originalCite = null;
      }
    }
    return page;
  } catch(e) {
    if (options.propagerErreur) throw e;
    // Une exception qui n'est pas réseau ne dit rien du réseau : verdict inchangé.
    if (teteSeq && teteSeq > _feedTeteDerniereServie && estEchecReseau(e)) noterLectureTeteFil(true);
    return [];
  }
}

// ── Compléments d'une page de fil : compteurs, mon like, aperçus, réactions ──
// Avant le 2026-09-21, une page de 20 publications coûtait QUATRE lectures
// après celle des posts : TOUTES les lignes de `post_likes` (pour compter et
// savoir si j'ai aimé), jusqu'à 200 commentaires avec leur contenu (pour en
// montrer deux), les réactions, puis les profils — un volume qui grandit avec le
// succès des publications, pas avec ce que le lecteur regarde. La fonction SQL
// `fil_compteurs` (migrations/migration_fil_compteurs_2026-09-21.sql, SECURITY
// INVOKER : la RLS de chaque table s'applique telle quelle) rend en UNE lecture,
// par publication : le compte exact de likes, ma ligne, le compte exact de
// commentaires, les DEUX aperçus les plus récents et les réactions du post.
// ⚠️ Le compte de commentaires est celui des lignes que la RLS me montre — comme
// le GET d'avant, ni plus ni moins.
// Tant que la fonction n'est pas en base (PGRST202), on retombe sur les lectures
// d'avant et on le MÉMORISE pour la release : un seul 404 par session, jamais un
// par page.
// ⚠️ UNE ERREUR DE CHARGE N'EST PAS UNE ABSENCE (D14-01, revérification du
// 2026-11-20). Jusque-là, un délai, un 503 ou un refus retombait AUSSI sur les
// lectures d'avant pour la page — trois lectures sous RLS, contrôle par ligne,
// `post_likes` sans limite — et, après trois échecs, toute la session y passait.
// Quand la base sature, chaque onglet remplaçait donc un appel bon marché par le
// chemin coûteux d'avant la correction, à la même cadence ; et comme ce repli
// « réussissait », le filet du fil ne reculait pas. Désormais : on GARDE les
// compteurs déjà affichés (`source: "echec"`, la copie précédente fait foi), on
// ne relit RIEN d'autre, et la fonction n'est retentée qu'après un recul
// exponentiel avec gigue (`reculSurErreur`, app-02). Le filet du fil compte ce
// tour comme un échec (`_filComplementsDegradesSeq`) et recule lui aussi.
// Une erreur DURABLE (4xx, 42501, PGRST203…) n'est pas une charge : elle prend
// le chemin d'avant comme une absence (`_filCompteursErreurPassagere`).
const FIL_COMPTEURS_ABSENTE_CLE = "passio_fil_compteurs_absente";
// Nombre d'aperçus de commentaires que la carte du fil peint (`renderPostHTML`,
// app-02 : `slice(0, 2)`) — ceux dont `supaLoadPosts` lit les interactions.
const FIL_APERCUS_PEINTS = 2;
// Base du recul de la fonction après un échec (hors « absente ») : 30 s au
// premier échec (15 s × 2), puis ×2, plafond 10 min, gigue ±20 %.
const FIL_COMPTEURS_RECUL_BASE_MS = 15000;
let _filCompteursEchecs = 0;          // échecs consécutifs (hors « absente »)
let _filCompteursProchainEssai = 0;   // Date.now() avant lequel on ne retente pas
// Compte MONOTONE des appels `fil_compteurs` réellement partis et en échec
// (l'attente du recul n'en est pas un) : le filet du fil le relit avant et après son tour pour savoir s'il a
// été dégradé, sans qu'une exception fasse perdre les publications lues.
window._filComplementsDegradesSeq = 0;
window._filComplementsReculSeq = 0;
// `reactionsLues` (RV-39) : la liste `reactions` est-elle la réponse du serveur ?
// Faux ici : une publication absente de la réponse n'a rien prouvé.
function _complementFilVide() {
  return { likes: 0, aime: false, commentaires: undefined, apercus: [], reactions: [], reactionsLues: false };
}
// ⚠️ `window.PASSIO_RELEASE` est un OBJET en production ({ schema, buildId,
// commit… }) : `String()` en ferait « [object Object] », une clé identique
// d'une release à l'autre — et la fonction, appliquée entre-temps, ne serait
// plus jamais tentée tant que l'onglet vit. Même autorité que le cache du
// référentiel (`idbPassionsRelease`, js/idb-store.js) : identifiant de build.
function _filCompteursCleRelease() {
  try {
    var r = (typeof window.idbPassionsRelease === "function") ? window.idbPassionsRelease() : "";
    return r || "dev";
  } catch (e) { return "dev"; }
}
// La mémorisation porte la release ET l'heure : une migration appliquée après
// le déploiement du client est retentée à l'heure suivante, sans rechargement.
const FIL_COMPTEURS_ABSENTE_TTL_MS = 60 * 60 * 1000;
function _filCompteursMemoAbsence() {
  try {
    const brut = sessionStorage.getItem(FIL_COMPTEURS_ABSENTE_CLE);
    if (!brut) return false;
    const i = brut.lastIndexOf("@");
    const release = i === -1 ? brut : brut.slice(0, i), depuis = i === -1 ? 0 : Number(brut.slice(i + 1));
    if (release !== _filCompteursCleRelease()) return false;
    return Number.isFinite(depuis) && depuis > 0 && Date.now() - depuis < FIL_COMPTEURS_ABSENTE_TTL_MS;
  } catch (e) { return false; }
}
function _filCompteursNoterAbsence() {
  try { sessionStorage.setItem(FIL_COMPTEURS_ABSENTE_CLE, _filCompteursCleRelease() + "@" + Date.now()); } catch (e) {}
}
// PGRST202 = « fonction introuvable dans le cache de schéma » ; 42883 = la
// base elle-même ne la connaît pas (retirée avant le rechargement du cache).
// Dans les deux cas la migration n'est pas (plus) sur ce projet.
function _erreurFonctionAbsente(err) {
  if (!err) return false;
  if (err.code === "PGRST202" || err.code === "42883") return true;
  return /could not find the function/i.test(String(err.message || ""));
}
// ⚠️ UNE ERREUR DURABLE N'EST PAS UNE CHARGE (contre-revue du 2026-11-20). Seule
// une erreur PASSAGÈRE justifie de reculer en gardant les compteurs : réseau ou
// délai (aucun code), 5xx/401/408/429 sans code, 57014 (délai de requête), classes
// 53 (ressources), 08 (connexion), 40 (sérialisation), PGRST000-003 (pool,
// connexion), PGRST3xx (jeton expiré ou invalide : le rafraîchissement de session
// la règle, et le chemin d'avant échouerait de même). Tout autre code ou 4xx — 42501 après un droit retiré, PGRST203
// (surcharge ambiguë), 42703… — ne se règle pas en attendant : reculer « sans
// repli » figeait le fil à 0 pour toute publication neuve, indéfiniment, et
// faisait monter le filet du fil à 10 min. Une erreur durable se traite donc
// comme une absence : chemin d'avant, mémorisé pour l'heure (TTL ci-dessus).
function _filCompteursErreurPassagere(err, status) {
  if (!err) return true;
  var code = (typeof err.code === "string") ? err.code : "";
  var st = Number(status != null ? status : err.status);
  // Revue second modèle (2026-11-20) : un 5xx est TOUJOURS passager, même avec
  // un SQLSTATE (57P03 « serveur indisponible » rendait la fonction « absente »
  // et rouvrait le chemin coûteux pendant une heure, en pleine panne).
  if (Number.isFinite(st) && st >= 500) return true;
  if (code) return code === "57014" || code === "55P03" || /^57P0[1-3]$/.test(code) || /^(53|08|40)/.test(code) || /^PGRST00[0-3]$/.test(code) || /^PGRST3[0-9][0-9]$/.test(code);
  if (Number.isFinite(st) && st >= 400 && st < 500 && st !== 401 && st !== 408 && st !== 429) return false;
  return true;
}
// ── D14-01, SUITE (2026-11-22) : LES LECTURES GROUPÉES ───────────────────────
// Réactions (`interactions_cibles`) et stories (`story_activite`,
// `story_commentaires_lire`, `story_nb_commentaires`) : des fonctions qui
// appliquent la MÊME règle de lecture que la table, mais décident la visibilité
// une fois par cible au lieu d'une fois par ligne.
// Rend la réponse de la fonction, ou `null` quand il faut reprendre la lecture
// d'avant : fonction absente (base pas encore migrée) ou refusée DURABLEMENT,
// mémorisé pour la session. ⚠️ Une erreur PASSAGÈRE (charge, réseau) est rendue
// telle quelle : elle ne rouvre JAMAIS la lecture d'avant, plus coûteuse — c'est
// la leçon du repli du fil (contre-vérification du 2026-11-20).
var _lecturesGroupeesIndispo = {};
// La borne de cibles de `interactions_cibles` (migration du 2026-11-22).
const INTERACTIONS_CIBLES_MAX = 300;
async function _lectureGroupee(nom, params) {
  if (_lecturesGroupeesIndispo[nom]) return null;
  var r = null;
  try { r = await supa.rpc(nom, params); } catch (e) { return { data: null, error: { message: String((e && e.message) || e) } }; }
  if (!r) return { data: null, error: { message: "réponse vide" } };
  if (r.error && !_filCompteursErreurPassagere(r.error, r.status)) {
    _lecturesGroupeesIndispo[nom] = true;
    try { diagLog("lecture_groupee_indisponible " + nom + " " + String(r.error.code || r.status || "")); } catch (_e) {}
    return null;
  }
  return r;
}
// ⚠️ UN SEUL RECUL POUR LA FONCTION, QUEL QUE SOIT L'APPELANT (contre-revue du
// 2026-11-20). Le fil (`_chargerComplementsFil`) et les cartes (app-03,
// `_postLikeLireGroupe`) appellent la même fonction : chacun tapait la fonction
// saturée sur son propre calendrier, et un succès de l'un ne levait pas le
// recul de l'autre. Ils lisent et écrivent désormais le même état ; une rafale
// d'échecs concurrents (fil, profil et Bobines au démarrage) ne compte qu'UN
// échec par fenêtre de recul.
function _filCompteursEnRecul() {
  return _filCompteursEchecs > 0 && Date.now() < _filCompteursProchainEssai;
}
function _filCompteursNoterSucces() {
  _filCompteursEchecs = 0;
  _filCompteursProchainEssai = 0;
}
async function _chargerComplementsFil(postIds) {
  const parPost = new Map();
  const ids = [...new Set((postIds || []).filter(Boolean))];
  const out = { parPost, auteursApercus: [], source: "vide" };
  if (!ids.length) return out;
  // Le chemin d'avant ne sert plus que quand la fonction N'EXISTE PAS (ou sans
  // SDK réel) : jamais sur une erreur de charge.
  const legacy = !window._supaReal || _filCompteursMemoAbsence();
  if (!legacy) {
    // Recul en cours (partagé avec les cartes) : aucune lecture des compteurs,
    // ceux affichés restent. L'ATTENTE n'est pas un échec du filet : aucun appel
    // n'est parti (seul un appel réellement en échec le fait reculer).
    if (_filCompteursEnRecul()) return _complementsFilEnEchec(out, false);
    try {
      // POST, jamais GET : un identifiant de publication est un texte choisi par
      // son auteur ; la forme `{a,b}` d'un tableau en paramètre d'URL casserait
      // sur une virgule ou une accolade. Le corps JSON les transporte tels quels.
      const debutLecture = Date.now();
      const { data, error, status } = await supa.rpc("fil_compteurs", { _post_ids: ids });
      if (!error && Array.isArray(data)) {
        data.forEach(function (row) {
          if (!row || !row.post_id) return;
          const likesLus = Number.isSafeInteger(row.likes) && row.likes >= 0;
          parPost.set(row.post_id, {
            likes: likesLus ? row.likes : 0,
            likesLusLe: likesLus ? debutLecture : 0,
            aime: row.aime === true,
            commentaires: Number.isSafeInteger(row.commentaires) && row.commentaires >= 0 ? row.commentaires : undefined,
            apercus: Array.isArray(row.apercus) ? row.apercus.filter(function (c) { return c && c.id; }) : [],
            reactions: Array.isArray(row.reactions)
              ? row.reactions.filter(function (x) { return x && (x.kind === "emoji" || x.kind === "gif") && x.payload; })
              : [],
            // Toutes les réactions de la publication (la fonction n'en borne
            // pas le nombre) : une liste absente n'est pas une liste vide.
            reactionsLues: Array.isArray(row.reactions),
          });
        });
        _filCompteursNoterSucces();
        out.source = "rpc";
        out.auteursApercus = [].concat(...Array.from(parPost.values()).map(function (c) { return c.apercus.map(function (a) { return a.author_id; }); }));
        return out;
      }
      if (error && _erreurFonctionAbsente(error)) {
        _filCompteursNoterAbsence();
        diagLog("fil_compteurs: fonction absente sur ce projet, repli sur les lectures d'avant pour la session");
        return _chargerComplementsFilLegacy(ids, out);
      }
      if (error && !_filCompteursErreurPassagere(error, status)) {
        // Erreur durable (droit retiré, surcharge ambiguë…) : attendre ne la
        // règle pas. Chemin d'avant, mémorisé pour l'heure comme une absence.
        _filCompteursNoterAbsence();
        diagLog("fil_compteurs: erreur durable " + String(error.code || status || "") + ", repli sur les lectures d'avant pour l'heure");
        return _chargerComplementsFilLegacy(ids, out);
      }
      _filCompteursNoterEchec((error && error.message) || "réponse invalide");
    } catch (e) {
      _filCompteursNoterEchec(e && e.message);
    }
    return _complementsFilEnEchec(out, true);
  }
  return _chargerComplementsFilLegacy(ids, out);
}
function _filCompteursNoterEchec(motif) {
  // Un échec arrivé PENDANT une fenêtre de recul (appel concurrent parti avant
  // le premier échec) ne compte pas : une rafale vaut un échec, pas n.
  if (_filCompteursEnRecul()) return;
  _filCompteursEchecs++;
  const attente = (typeof reculSurErreur === "function")
    ? reculSurErreur(FIL_COMPTEURS_RECUL_BASE_MS, _filCompteursEchecs, Math.random())
    : FIL_COMPTEURS_RECUL_BASE_MS * 2;
  _filCompteursProchainEssai = Date.now() + attente;
  try { diagLog("fil_compteurs: " + (motif || "erreur") + " (échec " + _filCompteursEchecs + ", compteurs affichés conservés, nouvel essai dans " + Math.round(attente / 1000) + " s)"); } catch (_e) {}
}
// Une page servie SANS compléments frais : `supaLoadPosts` reprend, publication
// par publication, ce que la copie précédente portait (`_complementConserve`).
// `appelEchoue` : un appel est réellement parti et a échoué — seul cas compté
// pour le filet du fil (`_filComplementsDegradesSeq`).
function _complementsFilEnEchec(out, appelEchoue) {
  out.source = "echec";
  out.auteursApercus = [];
  if (appelEchoue) window._filComplementsDegradesSeq = (window._filComplementsDegradesSeq || 0) + 1;
  // Revue second modèle (2026-11-20) : l'ATTENTE du recul n'est pas un échec
  // compté (le recul partagé n'est pas prolongé), mais le filet du fil doit la
  // voir pour reculer lui aussi au lieu de relire `posts` à pleine cadence.
  else window._filComplementsReculSeq = (window._filComplementsReculSeq || 0) + 1;
  return out;
}
// Les compléments d'une publication quand la lecture a échoué : ceux de sa copie
// précédente (compteurs, mon like, aperçus, réactions, total), sinon le vide.
// `reactionsLues: false` : rien n'a été lu, `supaLoadPosts` ne recopie rien.
function _complementConserve(postId) {
  const avant = (typeof findPostAnywhere === "function") ? findPostAnywhere(postId) : null;
  if (!avant) return null;
  return {
    likes: Number.isSafeInteger(avant.likes) && avant.likes >= 0 ? avant.likes : 0,
    aime: avant.liked === true,
    commentaires: Number.isSafeInteger(avant.commentsTotal) ? avant.commentsTotal : undefined,
    commentairesAvant: Array.isArray(avant.comments) ? avant.comments.slice() : [],
    suite: Object.prototype.hasOwnProperty.call(avant, "_commentsSuite") ? avant._commentsSuite : undefined,
    pagine: avant._commentsPagine === true,
    reactionsAvant: Array.isArray(avant.reactions) ? avant.reactions.slice() : [],
    apercus: [], reactions: [], reactionsLues: false,
  };
}
// La copie précédente d'une publication porte-t-elle une discussion CHARGÉE
// (page de 30 ou plus, curseur posé par la modale/le détail) ? Si oui, on la
// garde et on y glisse les aperçus qu'elle n'a pas encore (un commentaire
// arrivé depuis). Sinon, null : les aperçus suffisent.
function _discussionChargee(postId, apercus, profils) {
  try {
    const avant = (typeof findPostAnywhere === "function") ? findPostAnywhere(postId) : null;
    if (!avant || !Array.isArray(avant.comments) || !Object.prototype.hasOwnProperty.call(avant, "_commentsSuite")) return null;
    // Chargée dans CETTE session seulement : une liste persistée (mes posts)
    // d'une session précédente est périmée, les aperçus frais priment.
    if (!window._cmtThreadLoadedAt || !window._cmtThreadLoadedAt[postId]) return null;
    const serveur = avant.comments.filter(function (c) { return c && c.fromSupabase; }).length;
    if (serveur <= (apercus || []).length) return null;
    const connus = new Set(avant.comments.map(function (c) { return c && c.id; }));
    const nouveaux = (apercus || []).filter(function (c) { return !connus.has(c.id); }).map(function (c) {
      const cp = (profils && profils[c.author_id]) || {};
      return { id: c.id, authorId: c.author_id, authorName: cp.username || "Profil", authorEmoji: cp.emoji || "✨", text: c.content || "", content: c.content || "", createdAt: supaTs(c.created_at), fromSupabase: true };
    });
    const comments = nouveaux.concat(avant.comments).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return { comments, suite: avant._commentsSuite || null, pagine: avant._commentsPagine === true };
  } catch (e) { return null; }
}
// Le chemin d'avant, tel quel : quatre lectures, listes entières, 200
// commentaires au plus pour toute la page (donc un compte FAUX au-delà — c'est
// précisément ce que `fil_compteurs` corrige). Sans `commentsTotal` : l'affichage
// compte la liste, comme avant.
// Limite EXPLICITE de la lecture des réactions du repli, deux fois sous `max-rows`
// (1 000) : une réponse qui l'atteint est peut-être tronquée, et une limite serveur
// plus basse que prévu ne doit pas la faire passer pour complète (même règle que
// la lecture des identifiants de R37).
const FIL_REPLI_LIGNES_MAX = 500;
async function _chargerComplementsFilLegacy(postIds, out) {
  let likesData = [], commentsData = [], reactsData = [], reactionsLues = false;
  try {
    const [likesRes, commentsRes, reactsRes] = await Promise.all([
      supa.from("post_likes").select("post_id, user_id").in("post_id", postIds),
      // ⚠️ PAS d'embed profiles(...) : post_comments n'a pas de FK vers profiles
      // en prod → 400 (commentsData restait vide → posts du feed à "0 commentaire").
      supa.from("post_comments").select("post_id, id, author_id, content, created_at").in("post_id", postIds).order("created_at", { ascending: false }).limit(200),
      // Réactions emoji/GIF portées par les POSTS (convention comment_id === post_id
      // dans comment_interactions) → pastille « 😍 N » visible cross-compte.
      // `id`, `post_id` : l'index des retraits en direct (R37, `_ciIndexer`).
      supa.from("comment_interactions").select("id, comment_id, post_id, user_id, kind, payload, created_at").in("comment_id", postIds).limit(FIL_REPLI_LIGNES_MAX),
    ]);
    likesData = likesRes.data || [];
    commentsData = commentsRes.data || [];
    reactsData = (typeof _ciSansTombees === "function") ? _ciSansTombees(reactsRes.data || []) : (reactsRes.data || []);
    if (typeof _ciIndexer === "function") reactsData.forEach(function (x) { if (x && (x.kind === "emoji" || x.kind === "gif")) _ciIndexer(x); });
    // RV-39 : une lecture en ÉCHEC rend `data: null` et ressemblait à « aucune
    // réaction » ; une réponse à la borne ne prouve aucune absence. Dans les
    // deux cas, `supaLoadPosts` ne recopie rien dans mes copies.
    reactionsLues = !!reactsRes && !reactsRes.error && Array.isArray(reactsRes.data) && reactsRes.data.length < FIL_REPLI_LIGNES_MAX;
  } catch(e) {}
  const moi = typeof MY_UID !== "undefined" ? MY_UID : null;
  postIds.forEach(function (id) {
    const postLikes = likesData.filter(l => l.post_id === id);
    out.parPost.set(id, {
      likes: postLikes.length,
      aime: postLikes.some(l => l.user_id === moi),
      commentaires: undefined,
      apercus: commentsData.filter(c => c.post_id === id),
      reactions: reactsData.filter(x => x.comment_id === id && (x.kind === "emoji" || x.kind === "gif") && x.payload),
      reactionsLues,
    });
  });
  out.source = "legacy";
  out.auteursApercus = commentsData.map(c => c.author_id);
  return out;
}

// ---- LIKES ----
// ⚠️ L'écriture d'un like vit dans app-03 (`supaSetPostLike`), PAS ici : elle doit
// suivre l'INTENTION de l'utilisateur, jamais la re-déduire d'une lecture préalable
// de post_likes (fiche « Like : l'écriture serveur suit l'INTENTION » de
// docs/PIEGES_CONNUS.md). Ne pas réintroduire de toggle par relecture dans ce fichier.
async function supaGetLikeCount(postId) {
  try {
    const { count } = await supa.from("post_likes").select("*", { count: "exact", head: true }).eq("post_id", postId);
    return count || 0;
  } catch(e) { return 0; }
}

// ---- COMMENTAIRES ----
// Renvoie true si l'insertion serveur a réussi, false sinon (offline / erreur /
// backend pas encore prêt) → permet à la file d'attente (#14) de réessayer.
async function supaAddComment(postId, content, commentId) {
  if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return false;
  // Flux « comment_post » : ouvert à l'écriture RÉELLE, fermé à son verdict
  // (2026-11-06, contrats-actions.js). Chaque essai de la file est un flux.
  let _cmtCid = null;
  try { if (window.tel && tel.flowStart) _cmtCid = tel.flowStart("comment_post", { postId: postId }); } catch (e) {}
  // La file des commentaires rejoue l'envoi : un réseau absent est une ATTENTE
  // (« hors_ligne », contrat comment_post), le limiteur un refus légitime.
  const _cmtRegle = (ok, err) => {
    try {
      let code = !ok && typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(err) : null;
      if (!ok && !code && err && String(err.code) === "42501") {
        const auteur = typeof findPostAnywhere === "function" ? (findPostAnywhere(postId) || {}).authorId : null;
        if (auteur && typeof isBlocked === "function" && isBlocked(auteur)) code = "bloque";
      }
      if (_cmtCid && window.tel && code === "reseau") { tel.step(_cmtCid, "queued", "ok", { rc: "hors_ligne" }); tel.flowEnd(_cmtCid, "pending"); }
      else if (_cmtCid && window.tel && tel.settle) tel.settle(_cmtCid, "saved", ok, code ? { code, message: code } : (err || null));
    } catch (e) {}
    _cmtCid = null;
  };
  try {
    await supaEnsureProfileExists();
    const { error } = await supa.from("post_comments").insert({
      // ⚠️ id ALIGNÉ avec le commentaire local (commentId) pour pouvoir rattacher
      // les interactions cross-compte (like/réponse/emoji) au même id partout.
      id: commentId || ("c_" + uid()), post_id: postId, author_id: MY_UID, content,
      created_at: new Date().toISOString(),
    });
    if (error) {
      // Réponse perdue puis renvoi : la ligne est déjà là, et c'est la mienne
      // (_conflitClePrimaire + _ligneDejaEnBase, app-02). Les mentions ne
      // partent qu'APRÈS une réponse positive : l'essai dont la réponse s'est
      // perdue ne les a donc pas envoyées — elles partent maintenant, une fois.
      const dejaLa = !!commentId && _conflitClePrimaire(error, "post_comments") && await _ligneDejaEnBase("post_comments", commentId, "author_id", MY_UID);
      if (!dejaLa) { console.warn("Comment error:", error.message); _cmtRegle(false, error); return false; }
      try { if (window.tel && _cmtCid) tel.step(_cmtCid, "deja_en_base", "ok"); } catch (e) {}
    }
    _cmtRegle(true);
    // ASTRA-24 : les mentions, maintenant que le commentaire existe en base.
    try { if (typeof _notifyCommentMentions === "function") _notifyCommentMentions(postId, content); } catch (e) {}
    return true;
  } catch(e) { console.warn("Comment error:", e); _cmtRegle(false, e); return false; }
}

// ───────── Interactions sur les commentaires (like / réponse / emoji) ─────────
// Stockées dans comment_interactions (RLS owner) → propagées à tous les comptes.
// L'écriture AVEC son verdict : { ok } ou { ok: false, code, message, indice,
// reseau }, ou { ok: false, horsLigne: true } quand rien n'est parti (pas de
// client réel). Le SDK ne LÈVE PAS sur un refus (RLS, contrainte, garde) : son
// `error` se LIT, sinon le geste reste « réussi » à l'écran et disparaît au
// rechargement — c'était RV-38 : chaque épingle refusée en 23514, en silence.
async function supaEcrireInteraction(commentId, postId, kind, payload) {
  if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return { ok: false, horsLigne: true };
  // Émission d'une interaction de commentaire (like/réponse/emoji) — sur un POST,
  // comment_id === post_id. Apparié à recv_cint (autre appareil) par le pilotage.
  try { window.tel && tel.action("cint", { commentId: commentId, postId: postId || null, ck: kind }); } catch (e) {}
  // ⚠️ LE FLUX SE FERME AU VERDICT (2026-11-06). Son identifiant était JETÉ :
  // chaque réaction ouvrait un flux sans fin, que le pilotage aurait lu
  // « sans verdict » pour toujours — mesuré en production le 2026-11-03, une
  // réaction enregistrée en base, son flux réduit à son début. Contrat :
  // supabase/functions/_shared/contrats-actions.js (cint) ; garde :
  // scripts/audit-contrats-actions.mjs (un `flowStart` dont le retour n'est pas
  // gardé fait échouer la CI).
  let _cintCid = null;
  try { if (window.tel && tel.flowStart) _cintCid = tel.flowStart("cint", { commentId: commentId, postId: postId || null, ck: kind }); } catch (e) {}
  // Un échec réseau ou un refus du limiteur porte son CODE FERMÉ (_codeEchecEcriture, app-02).
  const _cintRegle = (ok, err) => {
    try {
      const code = !ok && typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(err) : null;
      if (_cintCid && window.tel && tel.settle) tel.settle(_cintCid, "saved", ok, code ? { code, message: code } : (err || null));
    } catch (e) {}
    _cintCid = null;
  };
  try {
    const { error } = await supa.from("comment_interactions").insert({
      id: "ci_" + uid(), comment_id: commentId, post_id: postId || null,
      // payload ≤ 500 : contrainte serveur ci_payload_len_check (migration_anti_flood_interactions).
      // Sans troncature, une réponse longue serait rejetée en silence (erreur avalée → return false).
      // ⚠️ slice(0,500) UTF-16 peut couper une paire de substitution en plein milieu
      // d'un emoji (ex. 😍 = 2 unités) → demi-surrogate orphelin = « ￿ » à l'affichage.
      // _truncU16Safe retire ce demi-caractère en fin de chaîne (intégrité emoji).
      user_id: MY_UID, kind: kind, payload: payload ? _truncU16Safe(String(payload), 500) : null,
      created_at: new Date().toISOString(),
    });
    if (error) {
      _cintRegle(false, error);
      return { ok: false, code: typeof error.code === "string" ? error.code : null, message: String(error.message || ""),
        indice: String(error.hint || ""), reseau: typeof estEchecReseau === "function" && estEchecReseau(error) };
    }
    _cintRegle(true);
    return { ok: true };
  } catch (e) {
    _cintRegle(false, e);
    return { ok: false, code: null, message: String((e && e.message) || e || ""), indice: "",
      reseau: typeof estEchecReseau === "function" && estEchecReseau(e) };
  }
}
// La forme historique (un booléen), pour les appelants qui ne lisent pas le verdict.
async function supaCommentInteract(commentId, postId, kind, payload) {
  return (await supaEcrireInteraction(commentId, postId, kind, payload)).ok === true;
}
async function supaCommentRemoveLike(commentId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return;
    await supa.from("comment_interactions").delete().eq("comment_id", commentId).eq("user_id", MY_UID).eq("kind", "like");
  } catch(e) {}
}
// Retire MES réactions emoji/gif sur un post ou un commentaire (comment_id = id de
// la cible ; pour un post, comment_id === post_id). Permet d'appliquer « une seule
// réaction par personne » : on efface l'ancienne avant d'insérer la nouvelle, sinon
// le journal append-only de comment_interactions accumulerait plusieurs réactions
// du même compte (bug « plusieurs emojis sur un post »).
async function supaCommentRemoveReactions(commentId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return;
    await supa.from("comment_interactions").delete().eq("comment_id", commentId).eq("user_id", MY_UID).eq("kind", "emoji");
  } catch(e) {}
}
// Charge les interactions de plusieurs commentaires → { [cid]: {likes,likedBy,replies,emojis} }.
// ⚠️ `null` quand la lecture n'a pas eu lieu (pas de client réel) ou a ÉCHOUÉ :
// rien n'est connu, et l'appelant ne doit rien en conclure. `{}` veut dire « lue,
// et rien ». Une source illisible n'est pas une source calme : lue comme « aucune
// épingle », une panne retirait l'épingle de l'écran (RV-38).
async function supaLoadCommentInteractions(commentIds) {
  var out = {};
  var lu = false;
  try {
    var uniq = [...new Set((commentIds || []).filter(Boolean))];
    if (!uniq.length) return out;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return null;
    // `id` et `post_id` (R37, 2026-11-05) : un DELETE temps réel n'apporte que
    // l'identifiant de la ligne ; c'est cette lecture qui permet de savoir ce
    // qu'il retire (`_ciIndexer`, app-04). Sans eux, aucun retrait d'un autre
    // compte ne se voit avant la réouverture de la discussion.
    // D14-01 (2026-11-22) : la fonction groupée d'abord (visibilité une fois par
    // couple commentaire/fil), la lecture d'avant si elle est indisponible. ⚠️ La
    // fonction ne lit que 300 cibles : au-delà, celles qui manqueraient paraîtraient
    // sans interaction — la lecture d'avant prend alors toute la liste.
    var res = uniq.length <= INTERACTIONS_CIBLES_MAX
      ? await _lectureGroupee("interactions_cibles", { _comment_ids: uniq, _kinds: null, _limite: 1000 })
      : null;
    if (!res) res = await supa.from("comment_interactions").select("id,comment_id,post_id,user_id,kind,payload,created_at").in("comment_id", uniq).order("created_at", { ascending: true });
    if (!res || res.error) {
      try { diagLog("ci_lecture : " + String((res && res.error && (res.error.code || res.error.message)) || "réponse vide")); } catch (_e) {}
      return null;
    }
    lu = true;
    // Une ligne dont le DELETE est déjà arrivé (pendant cette lecture) est morte,
    // même si l'instantané de la réponse la porte encore (contre-revue R37).
    var lignesCi = (typeof _ciSansTombees === "function") ? _ciSansTombees(res.data || []) : (res.data || []);
    lignesCi.forEach(function(r){
      if (typeof _ciIndexer === "function") _ciIndexer(r);
      var o = out[r.comment_id] || (out[r.comment_id] = { likes: 0, likedBy: [], replies: [], emojis: [] });
      var ci = r.id || null;
      if (r.kind === "like") { o.likes++; o.likedBy.push(r.user_id); }
      else if (r.kind === "reply") o.replies.push({ id: "srep_" + r.created_at, ci: ci, authorId: r.user_id, text: r.payload || "", createdAt: supaTs(r.created_at) });
      else if (r.kind === "emoji" && r.payload) o.replies.push({ id: "semoji_" + r.created_at + "_" + r.user_id, ci: ci, authorId: r.user_id, text: r.payload, type: "emoji_reaction", createdAt: supaTs(r.created_at) });
      else if (r.kind === "gif" && r.payload) o.replies.push({ id: "sgif_" + r.created_at + "_" + r.user_id, ci: ci, authorId: r.user_id, text: r.payload, type: "gif_reaction", createdAt: supaTs(r.created_at) });
      // #11 épingle (RV-38) : les lignes « pin » ne se lisent pas ici, commentaire par
      // commentaire, mais par FIL (`supaLireEpingleFil`) — une page de 30 n'en porte
      // qu'une partie. Elles restent indexées ci-dessus (R37).
    });
    // Résoudre les profils des auteurs d'interactions inconnus localement, sinon
    // le renderer (userById) affiche « ? » comme pseudo sur les réponses/réactions
    // reçues d'autres comptes. cacheRemoteProfile (via _resolveProfilesByIds)
    // alimente state.seed.users → une seule requête, dédupliquée.
    var unknownIds = [...new Set((res.data || []).map(function(r){ return r.user_id; }))]
      .filter(function(id){ return id && id !== MY_UID && !(typeof userById === "function" && userById(id)); });
    if (unknownIds.length) await _resolveProfilesByIds(unknownIds);
  } catch(e) {
    try { diagLog("ci_lecture : " + (e && e.message)); } catch (_e) {}
    if (!lu) return null;
  }
  return out;
}
// #11 épingle (RV-38) : les lignes « pin » du PROPRIÉTAIRE du fil, DANS ce fil, de
// la plus récente à la plus ancienne — la règle (`_epingleDesLignes`, app-04) ne
// regarde que la tête. ⚠️ `null` quand la lecture n'a pas eu lieu ou a échoué :
// rien n'est connu, et rien ne change à l'écran. Une ligne d'un autre compte ou
// d'un autre fil n'est jamais demandée. Indexées (R37) : leur retrait (une purge)
// est reconnu sans relecture.
const EPINGLE_LIGNES_MAX = 50;
async function supaLireEpingleFil(fil, proprio) {
  if (!fil || !proprio || typeof supa === "undefined" || !supa || !window._supaReal) return null;
  try {
    var res = await supa.from("comment_interactions").select("id,comment_id,post_id,user_id,kind,payload,created_at")
      .eq("post_id", fil).eq("kind", "pin").eq("user_id", proprio)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(EPINGLE_LIGNES_MAX);
    if (!res || res.error) {
      try { diagLog("epingle_lecture : " + String((res && res.error && (res.error.code || res.error.message)) || "réponse vide")); } catch (_e) {}
      return null;
    }
    var lignes = (typeof _ciSansTombees === "function") ? _ciSansTombees(res.data || []) : (res.data || []);
    if (typeof _ciIndexer === "function") lignes.forEach(function (r) { _ciIndexer(r); });
    return lignes;
  } catch (e) {
    try { diagLog("epingle_lecture : " + (e && e.message)); } catch (_e) {}
    return null;
  }
}
// Un commentaire de publication par son identifiant : l'épinglé, quand il est
// plus ancien que la première page (RV-38). La forme de `supaLoadComments` ;
// null s'il est absent (supprimé) ou si la lecture échoue.
// Rend le commentaire, `false` quand la base dit qu'il N'EXISTE PAS (lecture
// réussie, aucune ligne), `null` quand on ne sait pas (pas de base, échec) : une
// lecture en échec n'est pas une preuve d'absence (RV-38, l'épinglé gardé).
async function supaLireCommentaire(postId, commentId) {
  if (!postId || !commentId || typeof supa === "undefined" || !supa || !window._supaReal) return null;
  try {
    const { data, error } = await supa.from("post_comments").select("id, post_id, author_id, content, created_at")
      .eq("id", commentId).eq("post_id", postId).limit(1);
    if (error) { try { diagLog("commentaire_lecture : " + (error.code || error.message)); } catch (_e) {} return null; }
    const r = (data || [])[0];
    if (!r) return false;
    const profs = await _resolveProfilesByIds([r.author_id]);
    const p = profs[r.author_id] || {};
    return { id: r.id, authorId: r.author_id, authorName: p.username || "Passionné", authorEmoji: p.emoji || "✨",
      content: r.content, text: r.content || "", createdAt: supaTs(r.created_at), fromSupabase: true };
  } catch (e) {
    try { diagLog("commentaire_lecture : " + (e && e.message)); } catch (_e) {}
    return null;
  }
}
// Applique les interactions chargées sur les objets commentaires d'un fil.
// `post` : une publication, ou `{ id: <identifiant du fil>, comments }` — l'`id`
// est le FIL. `opts.epingle === false` : ne pas relire l'épingle du fil (une page
// « précédents », l'épinglé chargé à part, le panneau d'une bobine, une activité
// rechargée par le temps réel : elle vient d'être lue, ou le direct la tient).
async function hydrateCommentInteractions(post, opts) {
  // #11 épingle (RV-38) : un état du FIL, lu au niveau du fil, EN PARALLÈLE des
  // interactions. Ni l'une ni l'autre n'attend (contre-revue du delta, P3-A : les
  // « j'aime » attendaient la chaîne de l'épingle) ; l'épingle ne s'APPLIQUE
  // qu'après les interactions (P2-A : repeinte avant elles, la discussion qu'une
  // page venait de reconstruire montrait « 🤍 0 »), et ne repeint que si elle change.
  var finInteractions = null;
  var lues = false;
  try {
    if (!post || !Array.isArray(post.comments) || !post.comments.length) return false;
    var ids = post.comments.map(function(c){ return c.id; });
    if (post.id && !(opts && opts.epingle === false) && typeof _lireEpingleFil === "function") {
      var apresInteractions = new Promise(function (r) { finInteractions = r; });
      _lireEpingleFil(post.id, apresInteractions);
    }
    var map = await supaLoadCommentInteractions(ids);
    // Rendu à l'appelant (2026-11-09) : `true` seulement si les interactions ont
    // été LUES — une relecture qui échoue garde ce qu'elle avait
    // (`_relireDiscussionPublication`, app-04). Les autres appelants l'ignorent.
    lues = !!map;
    if (map) {
      post.comments.forEach(function(c){
        var info = map[c.id]; if (!info) return;
        c.likes = info.likes || 0;
        c.likedBy = info.likedBy || [];
        // Réponses serveur (texte + emoji_reaction + gif_reaction) — source de vérité.
        c.replies = (info.replies || []).slice();
      });
    }
    // 2e passe : réactions emoji portées sur les RÉPONSES (comment_interactions dont
    // comment_id = id d'une réponse, ex. « srep_… » déterministe). Les réponses sont
    // reconstruites ci-dessus avec des ids stables → on peut leur rattacher leurs
    // propres réactions, agrégées ensuite dans la pastille « 😍 N » de la réponse.
    var replyIds = [];
    post.comments.forEach(function(c){ (c.replies || []).forEach(function(r){ if (r && r.id) replyIds.push(r.id); }); });
    if (replyIds.length) {
      var rmap = await supaLoadCommentInteractions(replyIds);
      if (rmap) post.comments.forEach(function(c){
        (c.replies || []).forEach(function(r){
          var ri = rmap[r.id]; if (!ri) return;
          r.likes = ri.likes || 0;
          r.likedBy = ri.likedBy || [];
          r.replies = (ri.replies || []).slice();
        });
      });
    }
  } catch(e) {
    // Une exception ici (une fonction absente comprise) était indiscernable de
    // « rien à appliquer » (règle du catch large).
    try { diagLog("ci_hydrate : " + (e && e.message)); } catch (_e) {}
  } finally {
    // Les interactions sont appliquées (ou ont échoué) : l'épingle peut l'être.
    if (finInteractions) finInteractions();
  }
  return lues;
}

// Résout des profils (username/emoji/color) par ids en UNE requête, SANS embed
// PostgREST. Les tables post_comments / stories / events n'ont pas de FK
// `author_id → profiles` en prod → l'embed `profiles(...)` y renvoie 400 et la
// requête échoue (constaté le 2026-06-17 : commentaires des autres invisibles,
// 400 au boot). Retourne { [id]: {id,username,emoji,color} }.
async function _resolveProfilesByIds(ids, lectureValide) {
  const out = {};
  if (lectureValide && !lectureValide()) return out;
  const uniq = [...new Set((ids || []).filter(Boolean))];
  if (!uniq.length) return out;
  const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
  const generation = typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0;
  const manque = uniq.filter(function (id) {
    const cache = typeof _profileCache !== "undefined" ? _profileCache.get(id) : null;
    if (!cache || cache.resolvedOwner !== owner || !cache.resolvedAt || Date.now() - cache.resolvedAt >= 2 * 60 * 1000) return true;
    out[id] = { id, username: cache.username, emoji: cache.emoji, color: cache.color, avatar_url: cache.photoUrl,
      passion_id: cache.passion_id, passions: cache.passions, bio: cache.bio };
    return false;
  });
  if (!manque.length) return out;
  try {
    // `passions` (jsonb) est demandé pour l'identité partagée (§2) : le pseudo
    // s'accompagne partout des passions du compte, et ce résolveur est le point
    // de passage commun des commentaires, stories et événements.
    const { data, error } = await supa.from("profiles").select("id,username,emoji,color,avatar_url,passion_id,passions,bio").in("id", manque);
    if ((lectureValide && !lectureValide()) || owner !== (typeof MY_UID !== "undefined" ? MY_UID : null)
        || generation !== (typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0)) return {};
    if (error) { diagLog("profils_resolution: " + error.message); return out; }
    (data || []).forEach(p => { out[p.id] = p; try { cacheRemoteProfile(p); } catch(e) {} });
  } catch(e) { try { diagLog("profils_resolution: " + (e && e.message)); } catch (_) {} }
  return out;
}

// Une PAGE de commentaires d'une publication, les plus récents d'abord (le fil
// de discussion s'affiche récent → ancien). Avant le 2026-09-21, l'ouverture
// d'une discussion téléchargeait TOUS ses commentaires, sans borne : le coût
// d'ouvrir une publication très commentée grandissait avec son succès. La page
// fait `COMMENTAIRES_PAGE` lignes ; `opts.avant` (curseur `{ created_at, id }`
// de la ligne la plus ancienne déjà chargée) rend la page précédente. Le tableau
// rendu porte `suite` : le curseur à passer pour continuer, ou `null` quand
// tout est chargé. Rend `null` sur une erreur (l'appelant garde alors sa liste
// locale ; une réponse vide légitime est `[]`).
// Le curseur est `(created_at, id)`, même ordre que la requête : deux
// commentaires à la même seconde ne font ni trou ni doublon.
const COMMENTAIRES_PAGE = 30;
async function supaLoadComments(postId, opts) {
  opts = opts || {};
  const limite = Number.isSafeInteger(opts.limite) && opts.limite > 0 ? opts.limite : COMMENTAIRES_PAGE;
  try {
    let q = supa.from("post_comments")
      .select("id, post_id, author_id, content, created_at")
      .eq("post_id", postId);
    if (opts.avant && opts.avant.created_at && opts.avant.id) {
      const date = JSON.stringify(opts.avant.created_at), id = JSON.stringify(opts.avant.id);
      q = q.or("created_at.lt." + date + ",and(created_at.eq." + date + ",id.lt." + id + ")");
    }
    // `limite + 1` lignes demandées, `limite` gardées : la (limite+1)ᵉ prouve
    // qu'il reste une page — sinon un total multiple de 30 affichait un bouton
    // « précédents » qui ne chargeait rien.
    const { data, error } = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limite + 1);
    if (error) { console.warn("supaLoadComments:", error.message); return null; }
    const encore = (data || []).length > limite;
    const rows = (data || []).slice(0, limite);
    const profs = await _resolveProfilesByIds(rows.map(r => r.author_id));
    const liste = rows.map(r => {
      const p = profs[r.author_id] || {};
      return {
        id: r.id, authorId: r.author_id,
        authorName: p.username || "Passionné",
        authorEmoji: p.emoji || "✨",
        content: r.content,
        createdAt: supaTs(r.created_at),
        fromSupabase: true,
      };
    });
    const derniere = rows[rows.length - 1];
    liste.suite = encore && derniere && derniere.created_at
      ? { created_at: derniere.created_at, id: derniere.id } : null;
    return liste;
  } catch(e) { return null; }
}

// ---- STORIES ----
// ⚠️ UNE MISE À JOUR ATTEND CET ENVOI (pwa-detect.js) : `seed` n'est jamais écrit
// (`_leanState`), une story en cours n'existe qu'en mémoire, même sans média.
async function supaPublishStory(story) {
  const fin = _envoiCommence();
  try { return await _envoyerStory(story); }
  finally { fin(); }
}
async function _envoyerStory(story) {
  var _pmpCompte=passioMediaProteges.capture();
  if(!story.id)story.id="story_"+uid();
  // Upload média + insert = plusieurs requêtes → confirmation explicite, comme
  // pour la publication (l'auto-tag réseau désignerait l'upload, pas le résultat).
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("publish_story", { postId: story && story.id }); } catch (e) {}
  try {
    await supaEnsureProfileExists();
    if(!passioMediaProteges.courant(_pmpCompte)||!_pmpCompte.uid)return false;
    const mediaProtege=await passioMediaProteges.envoyer("stories",story);
    var mediaUrl=mediaProtege?mediaProtege.reference:null,mediaType=story.mediaType||null;
    if(!passioMediaProteges.courant(_pmpCompte))return false;
    const payload={
      id: story.id, author_id: _pmpCompte.uid,
      // Politique FACULTATIVE (ADR-010) : une story éphémère vaut d'être
      // publiée même sans classement — le refuser pour ça la ferait disparaître.
      passion_id: optionalCanonicalPassion(story.passion),
      content: story.text || story.content || "",
      emoji: story.emoji || "✨",
      media_url: mediaUrl,
      media_type: mediaType,
      overlays: (story.overlays && story.overlays.length) ? story.overlays : null,
      created_at: new Date().toISOString(),
    };
    // « Amis proches » : la colonne n'est envoyée QUE pour cette audience (un
    // serveur sans la migration refuse alors la story — jamais publiée pour tous).
    if (story.audience === "proches") payload.audience = "proches";
    const res=await passioMediaProteges.avecSession(async function(c){return supa.from("stories").insert(payload).select("id,author_id,media_url").abortSignal(c.signal);});
    if(!passioMediaProteges.courant(_pmpCompte))return false;
    // Le SDK ne lève pas sur refus RLS : sans lire res.error, une story rejetée
    // restait « publiée » côté auteur et invisible pour tout le monde.
    if(res.error&&res.error.code!=="23505")_writeVerdict(res,{label:"publication de story"});
    const ok=await passioMediaProteges.verifierParent("stories",payload,res);
    if(ok){passioMediaProteges.appliquerEnvoi(story,mediaProtege);saveState();renderStories();}
    // Les objets prives non lies et leur provision attendent la collecte revue ; aucun DELETE public par URL.
    try { window.tel && tel.settle(_cid, "saved", ok, res && res.error); } catch (e) {}
    return ok;
  } catch(e) { console.warn("publication de story :", e && e.message); try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return false; }
}

let _lectureBandeauStories = 0;
async function rafraichirBandeauStories() {
  const lecture = ++_lectureBandeauStories;
  const lecteur = MY_UID;
  const generation = _profileCacheGeneration;
  const stories = await supaLoadStories({ propagerErreur: true });
  if (lecture !== _lectureBandeauStories || lecteur !== MY_UID || generation !== _profileCacheGeneration) return;
  const actuelles = state.seed.stories || [];
  // Le mode découverte garde ses exemples tant qu'aucune story distante n'est arrivée.
  if (!stories.length && !_compteAuthReel() && !actuelles.some(s => s.fromSupabase)) return;
  const ids = new Set(stories.map(s => s.id));
  // L'envoi optimiste peut encore être en cours lorsque la lecture revient.
  const locales = actuelles.filter(s => !s.fromSupabase && s.authorId === _myStoryAuthorId()
    && s.createdAt > Date.now() - 24 * 3600000 && !ids.has(s.id));
  state.seed.stories = locales.concat(stories);
  renderStories();
}

async function supaLoadStories(options = {}) {
  try {
    const since = new Date(Date.now() - 24*3600*1000).toISOString();
    const { data, error } = await supa.from("stories").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(30);
    if (error) throw error;
    const rows = data || [];
    const profs = await _resolveProfilesByIds(rows.map(r => r.author_id));
    return rows.map(r => { const p = profs[r.author_id] || {}; return { id: r.id, authorId: r.author_id, authorName: p.username || "Passionné", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6", passion: r.passion_id, content: r.content || "", text: r.content || "", emoji: r.emoji || "✨", media: r.media_url || null, mediaType: r.media_type || null, overlays: r.overlays || null, audience: r.audience === "proches" ? "proches" : "tous", createdAt: supaTs(r.created_at), fromSupabase: true }; });
  } catch(e) {
    if (options.propagerErreur) throw e;
    console.warn("supaLoadStories:", e && e.message);
    return [];
  }
}

// ---- EVENTS IRL ----
// Colonnes « récentes » de `events` (migration_events_lifecycle.sql). Retirées une
// à une si la base ne les a pas encore (même filet que supaUpsertProfile) — un
// insert qui échoue en entier laissait l'événement en local seulement.
const _EVENT_OPTIONAL_COLS = ["end_at", "status", "updated_at", "co_organizers", "series_id", "recurrence"];

// ⚠️ POINT UNIQUE de départ d'un événement vers la base — et `events` est en
// LECTURE PUBLIQUE INTÉGRALE (`[SELECT] Lecture publique · using: true`), donc
// `lat`/`lng`/`address` y sont lisibles par tous.
//
// Cette fonction ne doit JAMAIS recevoir la position de l'appareil
// (`irlUserLocation`, app-07) : les coordonnées d'un événement viennent d'une
// adresse tapée, du dictionnaire de villes ou d'un géocodage. L'invariant est
// tenu par `tests/e2e/irl-trust-safety.spec.js`, PAS par une réécriture ici —
// une première version de ce lot arrondissait toute coordonnée proche du fix
// GPS et déplaçait donc les lieux légitimement choisis à moins d'un kilomètre
// de chez soi. La proximité n'est pas la provenance (#134).
// ⚠️ UN ZÉRO EST UNE COORDONNÉE (2026-11-27). `event.lng || null` envoyait NULL pour
// une longitude 0 — or la base arrondit à deux décimales (`aa_events_coordonnees`) :
// toute activité à moins de 400 m du méridien de Greenwich (Villers-sur-Mer…) est
// stockée 0, et perdait donc son point à la première modification. Seul le couple
// (0, 0), qui n'est le lieu d'aucune activité, reste « pas de point ».
function _evPointValide(lat, lng) {
  return typeof lat === "number" && isFinite(lat) && typeof lng === "number" && isFinite(lng) && !(lat === 0 && lng === 0);
}
function _eventRow(event) {
  var _point = _evPointValide(event.lat, event.lng);
  var _row = {
    title: event.title, passion_id: event.passion || null,
    lat: _point ? event.lat : null, lng: _point ? event.lng : null,
    city: event.city || "", emoji: event.emoji || "📍",
    date_at: event.date ? new Date(event.date).toISOString() : new Date().toISOString(),
    end_at: new Date(_eventEndAt(event)).toISOString(),
    status: event.status || "active",
    description: event.desc || null,
    venue: event.venue || null,
    address: event.address || null,
    postal_code: event.postalCode || null,
    price: event.price || 0,
    max_attendees: event.maxAttendees || null,
    contact: event.contact || null,
    external_link: event.externalLink || null,
    event_type: event.eventType || "Autre",
    // https seulement (`events_cover_url_forme`, lot 4 du 2026-11-15) : une couverture encore
    // locale (data:) passe par Storage avant (app-07) ; sinon elle ne part pas.
    cover_url: (typeof event.coverUrl === "string" && /^https:\/\//i.test(event.coverUrl)) ? event.coverUrl : null,
    // CLI-01 : la base n'accepte plus qu'un tableau d'uuid en minuscules (au plus
    // 20) — un identifiant de démonstration ferait refuser TOUTE l'activité.
    co_organizers: (event.coOrganizers || []).filter(function (x) { return typeof x === "string" && RE_UID_COMPTE.test(x); })
      .map(function (x) { return x.toLowerCase(); }).slice(0, 20),
    series_id: event.seriesId || null,
    recurrence: event.recurrence || "none",
    // ⚠️ PLUS DE `conv_id` ICI (2026-11-27, sujet 145). Une copie locale sans
    // `convId` (repli de lecture publique, copie de création jamais relue)
    // écrivait NULL à chaque édition : la discussion de l'activité se fermait à
    // tous (`can_join_event_conversation` exige e.conv_id). Le lien n'est posé
    // que par l'UPDATE dédié de `supaCreateEventConversation` ; à l'insertion, la
    // colonne vaut NULL par défaut.
  };
  // ⚠️ Jamais dans `_EVENT_OPTIONAL_COLS` : retirer la colonne sur un refus
  // publierait PUBLIQUE une activité voulue privée. Absente du modèle local
  // (activité d'avant), elle n'est pas envoyée : la base garde la sienne.
  if (event.visibilite === "privee" || event.visibilite === "publique") _row.visibilite = event.visibilite;
  // Une adresse qu'on n'a pas pu lire n'est pas une adresse vide : l'envoyer l'effacerait en base.
  if (event._adresseInconnue && !event.address) delete _row.address;
  if (event._adresseInconnue && !event.contact) delete _row.contact;
  return _row;
}

// Retire de `row` la colonne citée dans le message d'erreur PostgREST (PGRST204 /
// « column X does not exist ») et dit s'il reste quelque chose à réessayer.
function _stripUnknownEventCol(row, error) {
  const msg = String((error && (error.message || error.details)) || "");
  const hit = _EVENT_OPTIONAL_COLS.find(c => msg.includes(c));
  if (!hit || !(hit in row)) return false;
  delete row[hit];
  return true;
}

// Renvoie true si la ligne est bien en base (l'appelant peut alors promettre à
// l'utilisateur que son événement est publié — cf. bobines fantômes 2026-07-19).
// ── Politique `events` : la passion est OBLIGATOIRE (ADR-010) ─────────────
// Cohérent avec l'interface, qui l'exige déjà (`submitEvent` : « Sélectionne une
// passion »). Ce garde ne fait que fermer le cas qu'elle ne voyait pas : une
// passion CHOISIE mais absente du référentiel. Sans lui, l'insert partait, était
// refusé par la clé étrangère, et l'événement restait local — donc invisible de
// tous les participants qu'il cherchait à réunir.
function _passionEvenementRefusee(event) {
  var c = requiredCanonicalPassion(event && event.passion);
  if (c.ok) return false;
  console.warn("événement refusé — passion « " + (event && event.passion) + " » : " + c.motif);
  return true;
}

// ── LE MOTIF DU DERNIER REFUS, À CÔTÉ DU BOOLÉEN (2026-11-27) ────────────────
// `supaPublishEvent` et `supaUpdateEvent` ne rendaient qu'un booléen : le code de
// l'erreur partait dans la console, et `submitEvent` n'avait qu'UN message pour
// tout (« réessaie quand tu auras du réseau »), même devant un refus de droit ou
// un plafond, réseau présent. Le contrat booléen est GARDÉ (des appelants et des
// bancs le lisent) ; le motif est posé à côté, par activité :
// `window._evDernierRefus = { id, motif }`, remis à null à chaque appel.
// Motifs : reseau · session · plafond · passion · coorganisation · droit ·
// identifiant · contenu · introuvable (édition, 0 ligne) · compte · inconnu.
// ⚠️ La barrière « compte en cours de suppression » lève le MÊME 42501 qu'un refus
// de policy (migration_barriere_suppression) : les deux se lisent « droit ».
function _motifRefusEvenement(error) {
  if (!error) return "inconnu";
  try { if (typeof estEchecReseau === "function" && estEchecReseau(error)) return "reseau"; } catch (e) {}
  var code = String(error.code || "");
  var msg = String(error.message || "") + " " + String(error.details || "");
  if (code === "PGRST301" || /JWT/.test(msg)) return "session";
  if (/coorganisation_suspendue/.test(msg)) return "coorganisation";
  if (code === "PT429" || /rate limit|trop de données écrites|table pleine/i.test(msg)) return "plafond";
  if (code === "23503" && /passion/i.test(msg)) return "passion";
  if (code === "42501") return "droit";
  if (code === "PT409") return "identifiant";
  if (/^(22|23)/.test(code)) return "contenu";
  return "inconnu";
}
function _evRefus(event, motif) {
  window._evDernierRefus = { id: event && event.id, motif: motif };
  return false;
}

async function supaPublishEvent(event, auteurAttendu) {
  window._evDernierRefus = null;
  if (_passionEvenementRefusee(event)) return _evRefus(event, "passion");
  try {
    await supaEnsureProfileExists();
    if (auteurAttendu && auteurAttendu !== MY_UID) return _evRefus(event, "compte");
    const row = Object.assign(_eventRow(event), {
      id: event.id || uid(), author_id: MY_UID, organizer_id: MY_UID,
    });
    for (let attempt = 0; attempt < 4; attempt++) {
      if (auteurAttendu && auteurAttendu !== MY_UID) return _evRefus(event, "compte");
      const { error } = await supa.from("events").insert(row);
      if (!error) return true;
      // Un insert qui a réussi malgré un timeout client repasse ici en doublon.
      if (String(error.code) === "23505") return true;
      if (!_stripUnknownEventCol(row, error)) {
        console.warn("Event Supabase error:", error);
        return _evRefus(event, _motifRefusEvenement(error));
      }
    }
    return _evRefus(event, "inconnu");
  } catch(e) { console.warn("Event error:", e); return _evRefus(event, _motifRefusEvenement(e) === "reseau" ? "reseau" : "inconnu"); }
}

// Invités d'une activité PRIVÉE (2026-11-26) : une ligne `event_invites` par
// invité, écrite par l'organisation (RLS `event_invites_ecriture`). C'est elle
// qui ouvre la LECTURE de l'activité à l'invité. Rejouable (clé primaire).
// Rend true si toutes les lignes sont en base.
async function supaInviterActivite(eventId, userIds) {
  const ids = (userIds || []).filter(function (x) { return typeof x === "string" && RE_UID_COMPTE.test(x) && x !== MY_UID; })
    .map(function (x) { return x.toLowerCase(); });
  if (!eventId || !ids.length) return !!eventId;
  if (!window._supaReal || !_compteAuthReel()) return false;
  try {
    const lignes = ids.slice(0, 100).map(function (id) { return { event_id: eventId, user_id: id, invited_by: MY_UID }; });
    const { error } = await supa.from("event_invites").upsert(lignes, { onConflict: "event_id,user_id", ignoreDuplicates: true });
    if (error) { console.warn("supaInviterActivite:", error.code || error.message); return false; }
    return true;
  } catch (e) { console.warn("supaInviterActivite:", e && e.message); return false; }
}

// ── Activités privées, suite (2026-11-26, migration_activites_privees_suite) ──
// Les invités d'une activité : l'organisation lit toute la liste (RLS
// `event_invites_lecture`). Rend null si illisible (jamais [] sur un échec).
async function supaLireInvitesActivite(eventId) {
  if (!eventId || !window._supaReal || !_compteAuthReel()) return null;
  try {
    const { data, error } = await supa.from("event_invites").select("user_id").eq("event_id", eventId).limit(500);
    if (error) { console.warn("supaLireInvitesActivite:", error.code || error.message); return null; }
    return (data || []).map(function (l) { return l.user_id; });
  } catch (e) { return null; }
}
// Retirer un invité : invitation, inscription et place dans la discussion,
// d'un geste côté base (`retirer_invite_activite`, réservée à l'organisation).
async function supaRetirerInviteActivite(eventId, userId) {
  if (!eventId || !userId || !window._supaReal || !_compteAuthReel()) return false;
  try {
    const { data, error } = await supa.rpc("retirer_invite_activite", { p_event_id: eventId, p_user_id: userId });
    if (error) { console.warn("supaRetirerInviteActivite:", error.code || error.message); return false; }
    return data === true;
  } catch (e) { return false; }
}
// Le code du lien d'invitation (organisation seule) ; `renouveler` invalide l'ancien lien.
async function supaCodeInvitationActivite(eventId, renouveler) {
  if (!eventId || !window._supaReal || !_compteAuthReel()) return null;
  try {
    const { data, error } = await supa.rpc("code_invitation_activite", { p_event_id: eventId, p_renouveler: !!renouveler });
    if (error) { console.warn("supaCodeInvitationActivite:", error.code || error.message); return null; }
    return (typeof data === "string" && /^[0-9a-f]{64}$/.test(data)) ? data : null;
  } catch (e) { return null; }
}
// Entrer par un lien d'invitation. `null` = la base n'a pas pu répondre (réseau),
// `false` = refusé (code faux, renouvelé, activité annulée…), `true` = invité.
async function supaRejoindreParCode(eventId, code) {
  if (!eventId || !code || !window._supaReal || !_compteAuthReel()) return null;
  try {
    const { data, error } = await supa.rpc("rejoindre_par_code", { p_event_id: eventId, p_code: code });
    if (error) { console.warn("supaRejoindreParCode:", error.code || error.message); return null; }
    return data === true;
  } catch (e) { return null; }
}

// Ce qu'un lien d'invitation privée montre SANS compte (2026-12-18). `undefined` =
// pas de réponse (réseau, migration pas encore passée), `null` = lien refusé.
async function supaApercuInvitation(eventId, code) {
  if (!eventId || !code || !window._supaReal) return undefined;
  try {
    const { data, error } = await supa.rpc("apercu_invitation_activite", { p_event_id: eventId, p_code: code });
    if (error) { console.warn("supaApercuInvitation:", error.code || error.message); return undefined; }
    return data && typeof data === "object" ? data : null;
  } catch (e) { return undefined; }
}

// Édition d'un événement par son organisateur OU un co-organisateur.
// ⚠️ PAS de `.eq("author_id", MY_UID)` : ce filtre écartait la ligne AVANT que la
// policy RLS ne statue, donc un co-organisateur touchait 0 ligne — `error` restait
// null, la fonction renvoyait `true`, et les notifications d'édition partaient pour
// un changement que la base n'avait pas enregistré. C'est la RLS qui autorise
// (auteur ou co-organisateur) ; ici on COMPTE les lignes réellement modifiées.
async function supaUpdateEvent(event) {
  window._evDernierRefus = null;
  if (_passionEvenementRefusee(event)) return _evRefus(event, "passion");
  try {
    const row = Object.assign(_eventRow(event), { updated_at: new Date().toISOString() });
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await supa.from("events").update(row).eq("id", event.id).select("id");
      // Zéro ligne : l'activité n'existe plus, ou la policy ne m'y autorise plus.
      if (!res.error) return _writeVerdict(res, { expectRows: true, label: "édition d'événement" }).ok || _evRefus(event, "introuvable");
      if (!_stripUnknownEventCol(row, res.error)) { console.warn("supaUpdateEvent:", res.error.message); return _evRefus(event, _motifRefusEvenement(res.error)); }
    }
    return _evRefus(event, "inconnu");
  } catch(e) { return _evRefus(event, _motifRefusEvenement(e) === "reseau" ? "reseau" : "inconnu"); }
}

// Annulation « douce » : l'événement reste visible (barré) pour les inscrits.
async function supaCancelEvent(eventId, cancelled) {
  try {
    const res = await supa.from("events")
      .update({ status: cancelled ? "cancelled" : "active", updated_at: new Date().toISOString() })
      .eq("id", eventId).select("id");
    return _writeVerdict(res, { expectRows: true, label: "annulation d'événement" }).ok;
  } catch(e) { return false; }
}

// ⚠️ ASTRA-36 (quatrième contre-revue, 15/09/2026) — ON NE DÉTRUIT PLUS RIEN
// AVANT DE SAVOIR SI LE PARENT PART.
//
// Ce chemin faisait TROIS DELETE sur les tables filles, puis le DELETE du
// parent. Un refus du parent (HTTP 500, réseau, ou simplement zéro ligne parce
// que `author_id` ne correspond pas) rendait `false` — mais les filles étaient
// DÉJÀ effacées. L'activité survivait sans elles, `_prevenirSuppressionActivite`
// ne partait jamais, et l'écran disait « réessaie » : un second essai n'efface
// rien de plus, la perte, elle, a déjà eu lieu. Irréversible et muette.
//
// ⚠️ PORTÉE EXACTE DE LA PERTE, mesurée et non supposée : les policies DELETE
// des trois tables filles sont toutes en « ma ligne seulement »
// (`user_id = auth.uid()`, `author_id = auth.uid()`). Le client ne pouvait donc
// détruire QUE SES PROPRES lignes — sa participation, ses commentaires, ses
// réactions sur son activité. Pas celles des autres. C'est réel, c'est
// irréversible, et c'est plus étroit que « les données d'autrui ».
//
// ⚠️ ET LE NETTOYAGE MANUEL ÉTAIT DEVENU INUTILE LE 14/09. Mesuré en production
// le 15/09 : les QUATRE tables filles portent
// `event_id → events(id) ON DELETE CASCADE` — `event_attendees`,
// `event_comments`, `event_reactions` et `event_checkin_secrets`, que ce code
// n'a JAMAIS nettoyée. La migration `migration_evenements_cascade_2026-09-14`
// disait que le client « continue de le faire pour ses propres lignes :
// inoffensif ». Ce n'était pas inoffensif : c'était précisément ce chemin.
//
// LE REMÈDE : UNE SEULE ÉCRITURE SERVEUR, celle du parent. Le CASCADE emporte
// les filles DANS LA MÊME TRANSACTION, sous n'importe quel compte (il ne passe
// pas par les policies des tables filles), et il couvre la quatrième. Si le
// parent est refusé, RIEN n'est détruit — c'est l'échec sûr. Et si un jour les
// clés étrangères manquaient (environnement d'avant la migration), le DELETE du
// parent échouerait sur la contrainte : là encore, rien de détruit.
async function supaDeleteEvent(eventId) {
  try {
    const res = await supa.from("events").delete().eq("id", eventId).eq("author_id", MY_UID).select("id");
    return _writeVerdict(res, { expectRows: true, label: "suppression d'événement" }).ok;
  } catch(e) { console.warn("suppression d'événement :", e && e.message); return false; }
}

// ── Colonnes de `events` demandées à la lecture ──────────────────────────────
// ⚠️ EXPLICITES, ET NON `select("*")`. `migration_irl_donnees_privees.sql`
// retire à `anon` le droit de lire `address` et `contact` — l'adresse exacte
// d'un rendez-vous et le téléphone de son organisateur (audit IRL-01/IRL-03).
// Or PostgREST refuse la requête ENTIÈRE (42501) dès qu'UNE colonne demandée
// manque au rôle : un `*` ferait donc disparaître TOUTES les rencontres pour
// tout visiteur sans compte, au lieu d'en masquer deux champs.
//
// ⚠️ Toute colonne ajoutée à `events` doit être ajoutée ICI **et** dans le GRANT
// de la migration, sinon elle ne remontera pas — un oubli se voit comme une
// donnée vide, jamais comme une erreur.
const _EVENT_COLS_PUBLIC = [
  "id", "author_id", "title", "passion_id", "lat", "lng", "city", "description",
  "emoji", "max_attendees", "date_at", "created_at", "venue", "postal_code",
  "price", "external_link", "event_type", "cover_url", "organizer_id", "end_at",
  "status", "updated_at", "co_organizers", "series_id", "recurrence", "visibilite",
].join(",");
// `visibilite` (activité privée, 2026-11-26) : accordée à anon et authenticated par
// `migration_activites_privees_2026-11-26.sql`, appliquée AVANT ce client.
// ⚠️ `conv_id` est PRIVÉ depuis le 2026-09-11 : combiné à `is_conv_member` (qui
// était exécutable sans compte) et à `profiles.id` (public), il permettait de
// reconstituer la liste NOMINATIVE des membres de la conversation d'une
// rencontre sans aucun compte — la porte fermée le 08/09 sur `event_attendees`,
// rouverte par une autre table. Un visiteur ne peut de toute façon pas
// rejoindre une conversation ; il n'a rien à en connaître.
// ⚠️ `address` et `contact` n'en font plus partie (audit du 06/11, G-07) : tout compte les lisait sans
// s'inscrire. Ils passent par `supaLireAdresses`, pour l'organisation et pour qui vient.
const _EVENT_COLS_PRIVE = _EVENT_COLS_PUBLIC + ",conv_id";
// Mémorisé pour la session : une fois qu'on sait que le rôle courant n'a pas
// droit aux colonnes privées, inutile de repayer un aller-retour refusé à
// chaque chargement du fil.
let _eventColsPubliquesSeulement = false;
// Un refus qui tient au DROIT, pas à la disponibilité : c'est lui seul qui
// justifie de ne plus redemander les colonnes privées (ASTRA-10).
// L'adresse et le contact des activités, par `adresses_activites`. La base rend ce à quoi ce compte a droit.
// `lu` à faux : on ne sait pas. L'écran montre alors moins, et une édition n'écrase rien (`_eventRow`).
// Repli sur les colonnes tant que la base n'a pas le lot 4 (PGRST202) : le client part en ligne d'abord.
let _adressesParColonnes = false;
async function supaLireAdresses(ids) {
  const adresses = {};
  if (!Array.isArray(ids) || !ids.length || !_compteAuthReel()) return { adresses, lu: false };
  const noter = (lignes, cle) => (lignes || []).forEach((l) => { adresses[l[cle]] = { address: l.address || "", contact: l.contact || "" }; });
  try {
    if (!_adressesParColonnes) {
      const r = await supa.rpc("adresses_activites", { p_event_ids: ids.slice(0, 200) });
      // `parRpc` : la RPC ne rend une ligne qu'à l'organisation et à qui VIENT
      // (validé) — la PRÉSENCE de la ligne est donc une information (2026-11-27).
      if (!r.error) { noter(r.data, "event_id"); return { adresses, lu: true, parRpc: true }; }
      if (String(r.error.code || "") !== "PGRST202") {
        console.warn("supaLireAdresses:", r.error.code || r.error.message);
        return { adresses, lu: false };
      }
      _adressesParColonnes = true;
    }
    const c = await supa.from("events").select("id,address,contact").in("id", ids.slice(0, 200));
    if (c.error) { _adressesParColonnes = false; console.warn("supaLireAdresses (repli):", c.error.code || c.error.message); return { adresses, lu: false }; }
    noter(c.data, "id");
    return { adresses, lu: true };
  } catch (e) {
    console.warn("supaLireAdresses:", e && e.message);
    return { adresses, lu: false };
  }
}
function _refusDeDroit(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const st = Number(error.status || error.statusCode || 0);
  return code === "42501" || code === "42703" || code === "PGRST301" || st === 401 || st === 403;
}

// ── SANS COMPTE, ON NE DEMANDE PAS LES COLONNES PRIVÉES ──────────────────────
// Défaut relevé par la sentinelle le 2026-09-12 sur la production :
//     HTTP 401 sur GET /rest/v1/events — 13 appels refusés, 0 compte identifié.
// C'est le JUMEAU du défaut `event_attendees` du même jour, une table plus loin.
// `migration_irl_donnees_privees.sql` (08/09) a retiré `address` et `contact` à
// `anon`, et `migration_ouverture_publique` y a ajouté `conv_id` : un visiteur
// n'a JAMAIS le droit de lire les trois. Le repli `_EVENT_COLS_PUBLIC` faisait
// pourtant partir la demande privée D'ABORD, à chaque session sans compte —
// une porte fermée exprès, à laquelle le client frappait pour se l'entendre
// dire. Aucune conséquence à l'écran (le repli rend la liste complète, et
// `address`/`contact` retombaient déjà à la chaîne vide) : du bruit pur dans le
// tableau de bord qui sert à voir les vrais défauts, même famille que
// « newestWorker is null ».
// ⚠️ **401 ET NON 403** : PostgREST rend 403 sur un 42501 quand un compte est
// authentifié, et 401 quand le rôle est le rôle ANONYME. Lire le CODE avant
// d'accuser une policy — ici la policy est juste, c'est le GRANT qui manque, et
// il manque exprès. La cause n'est donc pas une règle d'accès (hors périmètre),
// c'est un appel client qui ne devait plus partir.
// ⚠️ **`MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE** — `getMyUserId()` fabrique
// un `u_<aléatoire>` pour tout visiteur. Seul un uuid Supabase le prouve, et
// c'est très exactement ce que les « 0 compte identifié » de la sentinelle
// disent : `telemetry.js` ne transmet un `user_id` que pour un uuid d'auth.
// ⚠️ Un uuid SURVIT à sa session (déconnexion ailleurs, jeton révoqué) : ce
// compte-là prendra encore un refus. C'est la seconde couche, et elle est déjà
// tenue par `_eventColsPubliquesSeulement`, qui le mémorise pour la session —
// un refus, pas treize.
function _compteAuthReel() {
  try {
    const uid = (typeof MY_UID === "string" && MY_UID) ? MY_UID : "";
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid);
  } catch (e) { return false; }
}

// ── PARTICIPANTS : UNE LECTURE RÉSERVÉE AUX COMPTES CONNECTÉS ────────────────
// ⚠️ `migration_irl_donnees_privees.sql` (appliquée en production le 2026-09-08)
// ne retire pas seulement deux colonnes à `anon` : elle lui RÉVOQUE tout droit de
// lecture sur `event_attendees` — la liste NOMINATIVE des participants d'une
// rencontre physique était lisible sans compte (audit IRL-03). La contrepartie
// CLIENT de ce jour-là n'a traité que les COLONNES d'`events` (`_EVENT_COLS_*`) :
// la lecture des participants, elle, partait encore pour TOUT LE MONDE, y compris
// depuis le parcours visiteur (`js/first-run.js`, `chargerContenuPublic`). Une
// porte fermée côté serveur dont le client continue de frapper.
//
// Mesuré par la sentinelle le 2026-09-12 : 9 × `GET /rest/v1/event_attendees` en
// 24 h, **0 compte identifié** — et ce zéro est la preuve, pas un détail :
// `telemetry.js` ne transmet un `user_id` que si `MY_UID` est un uuid d'auth,
// donc les 9 refus viennent de clients SANS compte.
// ⚠️ **401 ET NON 403** : PostgREST rend 403 sur un 42501 quand un compte est
// authentifié, et 401 quand le rôle est le rôle ANONYME. Lire le CODE avant
// d'accuser une policy — ici la policy est juste, c'est le GRANT qui manque, et
// il manque exprès.
// ⚠️ ET LE REFUS ÉTAIT INVISIBLE : `const { data: atts } = await …` ne lisait
// jamais `{ error }`, et le SDK ne LÈVE PAS sur un refus, donc le `catch` voisin
// ne s'armait pas. Aucune conséquence à l'écran (un visiteur n'a pas à connaître
// la liste, et « 0 inscrit » est déjà ce qu'il voyait) : du bruit pur dans le
// tableau de bord qui sert à voir les vrais défauts — même famille que
// « newestWorker is null ».
let _attendeesRefusLecture = false;

// ⚠️ UN SEUL POINT DE DÉCISION pour les QUATRE lectures de cette table
// (`supaLoadEvents`, `supaLoadMyRsvps`, `supaLoadEventRatings`,
// `supaFirstWaitlisted`) : poser la garde à chaque appelant, c'est laisser le
// prochain appelant l'oublier.
// ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE — `getMyUserId()` fabrique un
// `u_<aléatoire>` pour tout visiteur. Seul un uuid Supabase le prouve.
function _attendeesLisibles() {
  if (_attendeesRefusLecture) return false;
  return _compteAuthReel();
}

// Rend `true` quand le refus est DÉFINITIF pour la session : privilège manquant
// (42501) ou jeton absent/expiré (PGRST301). Redemander ne pourrait que le
// reproduire. ⚠️ La garde ci-dessus ne suffit pas : un uuid SURVIT à sa session
// (déconnexion sur un autre appareil, jeton révoqué, stockage du SDK vidé), donc
// ce mémo est la seconde couche. Il est levé par `SIGNED_IN`/`TOKEN_REFRESHED` —
// un silence ne doit pas survivre à la cause qu'il protégeait.
function _attendeesRefusMemorise(err, ou) {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "");
  if (code !== "42501" && code !== "PGRST301"
      && !/permission denied|jwt|not authorized/i.test(msg)) return false;
  _attendeesRefusLecture = true;
  console.warn("participants (" + ou + ") : lecture refusée — " + (code || "?") + " " + msg);
  try { if (typeof diagLog === "function") diagLog("event_attendees refusé (" + ou + "): " + (code || msg)); } catch (e) {}
  return true;
}

// ── UN JETON FRAIS LÈVE LES SILENCES DE L'IRL (2026-09-12) ───────────────────
// ⚠️ `_eventColsPubliquesSeulement` ÉTAIT LE SEUL MÉMO DE REFUS DU FICHIER À
// SURVIVRE À SA CAUSE. Il se pose dès qu'un refus répond à la demande PRIVÉE —
// or un refus, ce n'est pas seulement « ce rôle n'a pas droit à ces colonnes »
// (42501, définitif) : c'est aussi « jeton absent ou expiré » (PGRST301), et
// celle-là s'efface d'elle-même au jeton suivant. Le mémo restait pourtant posé
// pour TOUTE la session : `address`, `contact` et `conv_id` revenaient VIDES
// jusqu'au prochain rechargement complet, donc l'adresse du rendez-vous et le
// téléphone de l'organisateur absents pour un compte qui y a pleinement droit,
// et « rejoindre la conversation » sans `conv_id` — pour un jeton qui avait
// expiré le temps d'un démarrage (une application reprise au bout de quelques
// heures : le cas NORMAL).
// ⚠️ Son voisin `_attendeesRefusLecture` avait déjà sa levée sur
// `SIGNED_IN`/`TOKEN_REFRESHED` — « un silence ne doit pas survivre à la cause
// qu'il protégeait ». Les deux la partagent désormais, en UN SEUL point : deux
// levées côte à côte finissent toujours par diverger, et c'est la seconde qu'on
// oublie (le prochain mémo de cette famille s'inscrit ICI).
// ⚠️ Coût d'une levée sur un refus qui, lui, était définitif (42501) : UN
// aller-retour refusé de plus par rafraîchissement de jeton, soit ~1 par heure,
// et le repli rend déjà la liste complète. C'est le même arbitrage que celui
// accepté pour les participants.
function _oublierRefusLecturesIRL() {
  _attendeesRefusLecture = false;
  _eventColsPubliquesSeulement = false;
  // Les deux mémos « RPC absente » de C-04 (voir `_memoRpcAbsenteActif`) : une
  // session rétablie est l'occasion de revoir si la migration est passée.
  _memoRpcAbsenteLever("_participantsCompteAbsent");
  _memoRpcAbsenteLever("_notesEvenementAbsente");
}

// ── LES MÉMOS « RPC ABSENTE » DE C-04 ONT UNE DURÉE DE VIE (revue 2026-11-03) ──
// `participants_compte` et `notes_evenement` rendent PGRST202 tant que
// `migration_participants_visibilite_2026-11-03.sql` n'est pas en base : on le
// mémorise pour ne pas payer un 404 par lecture. Mais posé À VIE, le mémo
// survivait à sa cause : une PWA ouverte AVANT la migration continuait de
// prendre la liste nominative — devenue PARTIELLE après la migration — pour le
// nombre d'inscrits, et la moyenne des notes restait indisponible, jusqu'au
// prochain rechargement complet (une application installée ne recharge presque
// jamais). Même contrat que `fil_compteurs` (`_filCompteursMemoAbsence`) : UNE
// HEURE de vie (`FIL_COMPTEURS_ABSENTE_TTL_MS`), puis la fonction est retentée ;
// et la levée par `_oublierRefusLecturesIRL` (SIGNED_IN / TOKEN_REFRESHED).
// ⚠️ Le drapeau reste un booléen (`window._participantsCompteAbsent`,
// `window._notesEvenementAbsente`, lus tels quels par les bancs) ; l'heure de
// pose vit À CÔTÉ (`…Le`). Sans heure lisible — ou une heure dans le futur,
// horloge reculée —, le mémo ne vaut rien : retenter coûte un aller-retour,
// se taire à tort coûte des compteurs faux.
function _memoRpcAbsenteActif(drapeau) {
  try {
    if (!window[drapeau]) return false;
    const depuis = Number(window[drapeau + "Le"]);
    const age = Date.now() - depuis;
    if (Number.isFinite(depuis) && depuis > 0 && age >= 0 && age < FIL_COMPTEURS_ABSENTE_TTL_MS) return true;
    _memoRpcAbsenteLever(drapeau);   // expiré : la prochaine lecture retente
    return false;
  } catch (e) { return false; }
}
function _memoRpcAbsentePoser(drapeau) {
  window[drapeau] = true;
  window[drapeau + "Le"] = Date.now();
}
function _memoRpcAbsenteLever(drapeau) {
  window[drapeau] = false;
  window[drapeau + "Le"] = 0;
}

// ── LES PARTICIPANTS D'ACTIVITÉS, TELS QUE LA BASE LES REND À CE COMPTE ─────
// Sorti de `supaLoadEvents` (R24, 2026-11-03) pour servir AUSSI la promotion
// sans nom : quand la base donne une place sans dire à qui
// (`_appliquerPromotionAnonyme`, app-07), le client relit UNE activité par ce
// même chemin au lieu de deviner. Une lecture, deux appelants : deux copies
// du rangement finiraient par diverger sur celle qu'on oublie.
// `attByEvent` = les VENANTS fermes (rsvp 'going') ; « peut-être » et liste
// d'attente sont rangés à part pour ne pas gonfler le compteur ni remplir les
// places réservées ; `declined` n'est rangé nulle part. `listesLues` /
// `comptesLus` disent ce qui a VRAIMENT été lu : chez qui relit, un échec ne
// doit pas passer pour « personne ». `origine` nomme l'appelant au diagnostic
// d'un refus.
async function supaLireParticipants(evIds, origine) {
  const lu = { attByEvent: {}, maybeByEvent: {}, waitByEvent: {}, checkedByEvent: {}, countsByEvent: {}, listesLues: false, comptesLus: false };
  const qui = origine || "supaLoadEvents";
  if (!evIds || !evIds.length || !_attendeesLisibles()) return lu;
  // ── LE NOMBRE D'INSCRITS VIENT DE LA BASE (C-04, 2026-11-03) ──────────────
  // Depuis `migration_participants_visibilite_2026-11-03.sql`, la liste
  // nominative lue ci-dessous est PARTIELLE pour un compte sans lien avec
  // l'activité (lui-même, l'organisation, les personnes qu'il suit). Le
  // compteur — venants, peut-être, liste d'attente, pointés — reste public
  // parmi les connectés : RPC `participants_compte` (SECURITY DEFINER, 200
  // activités par appel). RPC absente (PGRST202 : base pas encore migrée) →
  // mémo d'UNE HEURE (`_memoRpcAbsenteActif`, levé aussi par un jeton frais)
  // et la liste fait foi, comme avant. Un échec réseau ne mémorise rien : la
  // prochaine lecture retente.
  if (!_memoRpcAbsenteActif("_participantsCompteAbsent")) {
    try {
      const rc = await supa.rpc("participants_compte", { p_event_ids: evIds.slice(0, 200) });
      if (rc && rc.error) {
        if (String(rc.error.code || "") === "PGRST202") _memoRpcAbsentePoser("_participantsCompteAbsent");
        else console.warn("participants_compte :", rc.error.message);
      } else {
        (rc && Array.isArray(rc.data) ? rc.data : []).forEach(c => {
          if (!c || !c.event_id) return;
          lu.countsByEvent[c.event_id] = {
            going: Number(c.going) || 0, maybe: Number(c.maybe) || 0,
            waitlist: Number(c.waitlist) || 0, checked_in: Number(c.checked_in) || 0,
          };
          // `confirmes` (migration_participants_confirmes_2026-11-30) : les « going »
          // validés par l'organisation, l'organisation comprise. Absent d'une base
          // pas encore migrée : le client garde alors l'ancien calcul.
          if (c.confirmes !== undefined && c.confirmes !== null && isFinite(Number(c.confirmes)))
            lu.countsByEvent[c.event_id].confirmes = Number(c.confirmes);
        });
        lu.comptesLus = true;
      }
    } catch (e) { console.warn("participants_compte : lecture interrompue —", e && e.message); }
  }
  const ranger = (atts) => (atts || []).forEach(a => {
    const bucket = a.rsvp === "maybe" ? lu.maybeByEvent : a.rsvp === "waitlist" ? lu.waitByEvent
      : a.rsvp === "declined" ? null : lu.attByEvent;
    if (bucket) (bucket[a.event_id] = bucket[a.event_id] || []).push(a.user_id);
    if (a.checked_in_at) (lu.checkedByEvent[a.event_id] = lu.checkedByEvent[a.event_id] || []).push(a.user_id);
  });
  // ⚠️ Le `try` reste : un échec RÉSEAU (le SDK lève, lui) ne doit pas tomber
  // dans le `catch` de l'appelant — chez `supaLoadEvents`, il rendrait `[]`
  // alors que les activités sont déjà chargées.
  try {
    const r1 = await supa.from("event_attendees")
      .select("event_id,user_id,rsvp,checked_in_at").in("event_id", evIds);
    if (!r1.error) { ranger(r1.data); lu.listesLues = true; }
    // ⚠️ Le repli ne vise QUE la colonne `rsvp` absente (base pas encore
    // migrée). Un REFUS, lui, ne se retente pas : la même table au même rôle
    // rendrait le même refus — deux appels 401 au lieu d'un.
    else if (!_attendeesRefusMemorise(r1.error, qui)) {
      const r2 = await supa.from("event_attendees")
        .select("event_id,user_id").in("event_id", evIds);
      if (r2.error) _attendeesRefusMemorise(r2.error, qui + " (repli sans rsvp)");
      else { ranger(r2.data); lu.listesLues = true; }
    }
  } catch(e) { console.warn("participants : lecture interrompue —", e && e.message); }
  return lu;
}

// La liste publique des 60 dernières activités n'est pas l'agenda du membre.
async function supaProchaineSortie(compte) {
  const maintenant = new Date().toISOString();
  const taille = 32;
  let demandesEnAttente = false;
  for (let debut = 0; compte === MY_UID; debut += taille) {
    const { data, error } = await supa.from("events")
      .select("id,title,date_at,author_id,organizer_id,event_attendees!inner(user_id)")
      .eq("event_attendees.user_id", compte).eq("event_attendees.rsvp", "going")
      .eq("status", "active").gt("date_at", maintenant)
      .order("date_at").order("id").range(debut, debut + taille - 1);
    if (error) throw error;
    // Une inscription automatique à sa propre activité ne requiert pas
    // d'attendre une décision de l'organisation.
    if (data.some(s => (s.organizer_id || s.author_id) !== compte)) demandesEnAttente = true;
    // Éliminer en une lecture les demandes en attente. Cette RPC inclut aussi
    // l'organisation : le verdict nominatif ci-dessous reste nécessaire.
    let candidates = data;
    if (data.length > 1) {
      const acces = await supa.rpc("adresses_activites", { p_event_ids: data.map(s => s.id) }).select("event_id");
      if (acces.error) throw acces.error;
      const ids = new Set(acces.data.map(s => s.event_id));
      candidates = data.filter(s => ids.has(s.id));
    }
    for (const sortie of candidates) {
      if (compte !== MY_UID) return { sortie: null, demandesEnAttente: false };
      const accord = await supa.rpc("vient_a_activite", { p_event_id: sortie.id });
      if (accord.error) throw accord.error;
      if (accord.data === true && supaTs(sortie.date_at) > Date.now()) return { sortie, demandesEnAttente: false };
    }
    if (data.length < taille) break;
  }
  return { sortie: null, demandesEnAttente };
}

// `authorId` (facultatif) : les activités qu'UN compte organise, lues à
// l'ouverture de son profil. Sans lui, la liste ne venait que du chargement
// unique du démarrage — une activité publiée après n'apparaissait pas dans
// l'onglet « Activité » de son profil chez ses abonnés avant qu'ils relancent
// l'app (Jerem, 2026-10-23).
// `eventId` cible une invitation même si l’activité est hors des 60 plus récentes.
let _numeroLectureSorties = 0;
const TAILLE_PAGE_AGENDA = 60;
function requetePageAgenda(q, filtre, apres) {
  if (filtre.fin) q = q.gte("date_at", filtre.debut).lt("date_at", filtre.fin);
  else {
    // La page passion conserve aussi les activités commencées encore en cours.
    const sansFin = new Date(Date.parse(filtre.debut) - IRL_DEFAULT_DURATION_MS).toISOString();
    q = q.or("date_at.gte." + sansFin + ",end_at.gte." + filtre.debut);
  }
  // Une sélection exceptionnellement longue reste appliquée par le moteur.
  // Éviter qu'une liste de centaines d'identifiants dépasse la taille d'URL.
  if (filtre.passions.length && encodeURIComponent(filtre.passions.join(",")).length <= 3072) {
    q = q.in("passion_id", filtre.passions);
  }
  if (filtre.ville) {
    // Une ville correspond par préfixe de mot DANS LES DEUX SENS. Garder les
    // graphies accentuées pour le pliage exact du moteur (_normIrlCityName).
    const mot = _normIrlCityName(filtre.ville).split(" ")[0].slice(0, 24);
    if (mot) {
      // Une lettre accentuée peut être précomposée ou suivie d'un diacritique.
      // Le motif est construit exclusivement à partir des caractères [a-z0-9].
      const debutDuNom = Array.from(mot, c => "(" + c + "|[^ -~])").join("[^ -~]*");
      q = q.filter("city", "imatch", "^[^a-z0-9]*" + debutDuNom);
    }
  }
  if (filtre.bandeLat) {
    // Préfiltre englobant. Les coordonnées manquantes sont résolues par le
    // dictionnaire de villes du client ; le rayon exact y est ensuite appliqué.
    const [sud, nord] = filtre.bandeLat;
    q = q.or("lat.is.null,lng.is.null,and(lat.gte." + sud + ",lat.lte." + nord + ")");
  }
  if (apres) {
    // Conserver la précision SQL des dates et citer les valeurs du curseur.
    const citer = v => '"' + String(v).replace(/["\\]/g, "\\$&") + '"';
    const date = citer(apres.date);
    q = q.or("date_at.gt." + date + ",and(date_at.eq." + date + ",id.gt." + citer(apres.id) + ")");
  }
  return q.order("date_at", { ascending: true }).order("id", { ascending: true }).limit(TAILLE_PAGE_AGENDA + 1);
}
async function supaLoadEvents(authorId, eventId, signalerErreur = false, pageAgenda = null, priveesProfil = false) {
  const lecture = ++_numeroLectureSorties;
  const etat = state, compte = MY_UID;
  if (eventId != null && !LIEN_COURT_ID_RE.test(eventId)) return [];
  // L'identifiant entre dans un filtre `or(...)` de PostgREST : une virgule ou
  // une parenthèse y ajouterait une condition. On n'accepte qu'un id simple.
  if (authorId && !/^[A-Za-z0-9_-]+$/.test(String(authorId))) return [];
  try {
    // ⚠️ LE CATALOGUE, CE SONT LES PROCHAINES SORTIES, PAS LES 60 DERNIÈRES
    // CRÉÉES (2026-11-27). Coupé par date de CRÉATION, il perdait une sortie
    // publiée tôt dès que 60 autres étaient créées après elle — passées,
    // annulées, ou cinq séries de 12 : un appareil neuf ne la voyait jamais.
    // Lecture ① : ce qui n'est pas fini (un jour de marge : en cours, tout juste
    // fini), le plus proche d'abord. Lecture ② (`recentes`), à part et bornée :
    // les sorties terminées depuis 30 jours au plus — pointage, avis et notes
    // de la fiche s'en servent, et elles ne prennent plus la place des sorties à
    // venir. Les profils séparent à venir et passé à l'heure exacte et
    // conservent aussi leurs dernières activités de plus de trente jours.
    const lirePasse = eventId == null && !pageAgenda;
    const pourProfil = !!authorId || priveesProfil;
    const borneVenir = new Date(Date.now() - (pourProfil ? 0 : 86400000)).toISOString();
    const lire = (cols, recentes) => {
      let q = supa.from("events").select(cols);
      if (priveesProfil) q = q.eq("visibilite", "privee");
      if (pageAgenda) return requetePageAgenda(q, pageAgenda.filtre, pageAgenda.apres);
      if (eventId != null) return q.eq("id", eventId).limit(1);
      if (authorId) q = q.or("author_id.eq." + authorId + ",organizer_id.eq." + authorId);
      if (recentes) {
        q = q.lt("date_at", borneVenir);
        if (!pourProfil) q = q.gte("date_at", new Date(Date.now() - 30 * 86400000).toISOString());
        return q.order("date_at", { ascending: false }).order("id", { ascending: true }).limit(30);
      }
      return q.gte("date_at", borneVenir)
        .order("date_at", { ascending: true }).order("id", { ascending: true }).limit(60);
    };
    // ⚠️ Sans compte, la demande privée est refusée à COUP SÛR (401) : on ne la
    // fait plus partir du tout. Voir `_compteAuthReel` plus haut.
    const prive = !_eventColsPubliquesSeulement && _compteAuthReel();
    let colsLues = prive ? _EVENT_COLS_PRIVE : _EVENT_COLS_PUBLIC;
    let { data, error } = await lire(colsLues);
    // Refus portant sur les colonnes privées : le compte a un uuid mais plus de
    // session utilisable. On retombe sur la liste publique — la correspondance
    // plus bas rend déjà `address` et `contact` à la chaîne vide quand elles
    // sont absentes, donc rien d'autre ne change.
    // ⚠️ La condition porte sur `prive`, jamais sur le mémo seul : retenter la
    // MÊME liste publique après son refus, c'est deux appels morts au lieu d'un.
    if (error && prive) {
      // ⚠️ ON NE MÉMORISE QU'UN REFUS DE DROIT (ASTRA-10, 2026-09-14) : 401, 403,
      // 42501, ou une colonne inconnue du rôle (42703). Une panne (5xx, réseau,
      // délai) était mémorisée comme « pas le droit », et le compte perdait
      // adresse, contact et conv_id pour toute la session — la relance suivante
      // aurait suffi. Le repli public, lui, s'applique quoi qu'il arrive.
      if (_refusDeDroit(error)) _eventColsPubliquesSeulement = true;
      colsLues = _EVENT_COLS_PUBLIC;
      ({ data, error } = await lire(colsLues));
    }
    if (error) {
      if (eventId != null || signalerErreur) throw error;
      console.warn("supaLoadEvents:", error.message);
      return [];
    }
    const rows = pageAgenda ? (data || []).slice(0, TAILLE_PAGE_AGENDA) : (data || []);
    if (pageAgenda && data && data.length > rows.length) {
      const derniere = rows[rows.length - 1];
      pageAgenda.suite = { date: derniere.date_at, id: derniere.id };
    }
    if (lirePasse) {
      // Lecture ② : mêmes colonnes que celles que la ① a obtenues. Son échec
      // n'efface pas la ① — on perd seulement les sorties terminées.
      try {
        const r2 = await lire(colsLues, true);
        if (!r2.error && Array.isArray(r2.data)) {
          const vus = new Set(rows.map(r => r.id));
          r2.data.forEach(r => { if (!vus.has(r.id)) rows.push(r); });
        } else if (r2.error) console.warn("supaLoadEvents (récentes):", r2.error.message);
      } catch (e) { console.warn("supaLoadEvents (récentes):", e && e.message); }
    }
    const { adresses, lu: adressesLues, parRpc: adressesParRpc } = await supaLireAdresses(rows.map(r => r.id));
    const profs = await _resolveProfilesByIds(rows.map(r => r.organizer_id || r.author_id));
    // Charger les vrais participants (compteurs/avatars cross-compte). Sans ça,
    // supaLoadEvents renvoyait attendees:[] → tout événement affichait "0 inscrit"
    // même si plusieurs comptes l'avaient rejoint. (Corrigé le 2026-06-18.) Une
    // lecture en échec laisse les listes vides : les activités, déjà chargées,
    // survivent sans leurs participants.
    const { attByEvent, maybeByEvent, waitByEvent, checkedByEvent, countsByEvent, listesLues, comptesLus } = await supaLireParticipants(rows.map(r => r.id));
    if (state !== etat || MY_UID !== compte) return [];
    return rows.map(r => ({
      id: r.id,
      authorId: r.author_id,
      organizerId: r.organizer_id || r.author_id,
      organizerName: (profs[r.organizer_id || r.author_id] || {}).username || "Passionné",
      title: r.title || "Activité",
      passion: r.passion_id || null,   // jamais la valeur fantôme « autre »
      lat: r.lat, lng: r.lng,
      city: r.city || "",
      // LOT-19 (IRL-C08) : sans emoji propre, celui de la PASSION (comme les
      // marqueurs de la carte) — l'épingle « 📍 » ne disait plus de quoi il s'agit.
      emoji: r.emoji || (function () { try { var ps = r.passion_id && typeof passionById === "function" ? passionById(r.passion_id) : null; return (ps && ps.id === r.passion_id && ps.emoji) || "📍"; } catch (e) { return "📍"; } })(),
      // supaTs : date_at est stockée en UTC SANS fuseau → un parse local décalait
      // l'heure affichée de l'événement (ex. -2h en été) chez tous les comptes.
      date: r.date_at ? supaTs(r.date_at) : Date.now(),
      desc: r.description || "",
      venue: r.venue || "",
      address: (adresses[r.id] || {}).address || "",
      _adresseInconnue: !adressesLues,
      // 2026-11-27 : vrai = la base m'ouvre les accès privés de cette activité
      // (j'organise, ou ma participation est VALIDÉE) ; faux = elle ne me les
      // ouvre pas ; indéfini = on ne sait pas (lecture en échec, repli par colonnes).
      _accesPrive: adressesLues && adressesParRpc ? Object.prototype.hasOwnProperty.call(adresses, r.id) : undefined,
      postalCode: r.postal_code || "",
      price: r.price || 0,
      maxAttendees: r.max_attendees || null,
      contact: (adresses[r.id] || {}).contact || "",
      externalLink: r.external_link || "",
      eventType: r.event_type || "Autre",
      coverUrl: r.cover_url || null,
      endAt: r.end_at ? supaTs(r.end_at) : null,
      status: r.status || "active",
      updatedAt: r.updated_at ? supaTs(r.updated_at) : null,
      createdAt: r.created_at ? supaTs(r.created_at) : null,   // borne du rattrapage au fil (app-07)
      // ⚠️ SEULS DES IDENTIFIANTS DE COMPTE (2026-11-10, CLI-01). La base n'exige de
      // `co_organizers` que d'être un tableau (`events_co_organizers_tableau`) : ses
      // éléments sont écrits par l'auteur de l'activité, et la fiche ouvre le profil de
      // chacun. Un élément qui n'est pas un identifiant de compte n'a rien à y faire.
      coOrganizers: Array.isArray(r.co_organizers)
        ? r.co_organizers.filter(function (x) { return typeof x === "string" && RE_UID_COMPTE.test(x); })
        : [],
      seriesId: r.series_id || null,
      recurrence: r.recurrence || "none",
      visibilite: r.visibilite === "privee" ? "privee" : "publique",
      convId: r.conv_id || null,
      attendees: attByEvent[r.id] || [],
      maybes: maybeByEvent[r.id] || [],
      waitlist: waitByEvent[r.id] || [],
      checkedIn: checkedByEvent[r.id] || [],
      counts: countsByEvent[r.id] || null,   // compteurs serveur (C-04) ; null = base pas migrée ou lecture en échec
      _lectureSortie: lecture, _listesLues: listesLues, _comptesLus: comptesLus,
      fromSupabase: true,
    }));
  } catch(e) {
    if (eventId != null || signalerErreur) throw e;
    return [];
  }
}

// ── Activités du serveur → cache local : UNE seule fusion ─────────────────
// Le démarrage, le profil visité et l'écran « Rencontrer » passent tous par
// ici. Une version serveur REMPLACE la copie de même id (titre, date, statut,
// inscrits) ; une activité seulement locale (démo, brouillon) est conservée.
// Rend `true` si ce qui s'affiche a changé — l'appelant ne repeint qu'alors.
function _evenementsSig(evs) {
  return (evs || []).map(function (e) {
    return e ? [e.id, e.title, e.date, e.status, e.updatedAt, e._accesPrive,
      (e.attendees || []).length, (e.maybes || []).length, (e.waitlist || []).length,
      e.counts ? [e.counts.going, e.counts.maybe, e.counts.waitlist, e.counts.checked_in, e.counts.confirmes].join(",") : ""].join("|") : "";
  }).sort().join("~");
}
function fusionnerEvenementsServeur(evs) {
  if (!evs || !evs.length) return false;
  const arr = state.seed.events || (state.seed.events = []);
  const avant = _evenementsSig(arr);
  evs.forEach(function (ev) {
    const i = arr.findIndex(function (e) { return e && e.id === ev.id; });
    const precedente = arr[i];
    if (precedente && precedente._lectureSortie > ev._lectureSortie) return;
    if (ev._comptesLus === false && ev._listesLues === false && ev.organizerId === MY_UID && _compteAuthReel()) {
      // Une lecture partielle peut rafraîchir la sortie. Conserver seulement les
      // nombres connus de l'organisateur, jamais une ancienne liste de noms.
      const connue = precedente || (state.userEvents || []).find(e => e.id === ev.id);
      if (connue) {
        ev.counts = Object.fromEntries(["going", "maybe", "waitlist", "checked_in"].map(k => [k, _nbInscrits(connue, k)]));
      }
    }
    if (i >= 0) arr[i] = ev; else arr.unshift(ev);
    // La coorganisation est suspendue (16/11) et la base a vidé ses listes : la copie
    // de création gardée sur cet appareil (`state.userEvents`, que cette fusion ne
    // remplace jamais) portait encore l'ancien co-organisateur — montré sur la
    // fiche, et renvoyé à chaque modification, que la base refusait (2026-11-27).
    if (!(ev.coOrganizers || []).length) {
      const locale = (state.userEvents || []).find(function (e) { return e && e.id === ev.id; });
      if (locale && Array.isArray(locale.coOrganizers) && locale.coOrganizers.length) locale.coOrganizers = [];
    }
  });
  const change = _evenementsSig(arr) !== avant;
  // ⚠️ LA FICHE OUVERTE SE REPEINT EN ENTIER (2026-11-27, sujet 205). Le seul
  // rafraîchissement d'UI-4B ne touchait que la ligne des places : une activité
  // annulée pendant qu'on la regarde gardait « Je participe », « Discussion des
  // participants » et aucun bandeau. Le re-rendu garde désormais la position et
  // le brouillon de commentaire (`openEventDetails`, sujet 195).
  if (change && window._openEventDetailId && evs.some(ev => ev.id === window._openEventDetailId)) {
    if (typeof _refreshEventDetailIfOpen === "function") _refreshEventDetailIfOpen(window._openEventDetailId);
    else window.PassioUIV4B?.refresh();
  }
  return change;
}

// Rechargement des activités en cours de session (2026-10-24). Elles n'étaient
// lues qu'au DÉMARRAGE : une sortie publiée pendant qu'on avait l'app ouverte
// n'apparaissait dans « Rencontrer » qu'après une relance. Ce n'est PAS un
// polling : on relit à l'ENTRÉE sur l'écran et au RETOUR au premier plan, au
// plus une fois par minute (délestage distant compris).
const EVENEMENTS_RAFRAICHIR_MS = 60000;
let _evenementsLusA = 0;
let _evenementsLectureEnVol = false;
let _relireSortiesApresReconnexion = false;
let _lectureListeSorties = null;

function lectureListeSortiesConfirmee() {
  return navigator.onLine !== false && _lectureListeSorties !== null &&
    _lectureListeSorties.etat === state && _lectureListeSorties.compte === MY_UID;
}

// Avis « liste peut-être pas à jour » (2026-11-27) : posé en tête de la liste
// quand la dernière lecture a échoué, l'écran étant affiché et le réseau
// annoncé présent ; reposé par `renderIRL` tant que l'échec dure. Pas de toast :
// la relecture part aussi au retour au premier plan, il se répéterait.
let _lectureSortiesEnEchec = false;
function avisLectureSortiesEchec() {
  const liste = document.getElementById("eventList");
  if (!_lectureSortiesEnEchec || !liste || navigator.onLine === false || !_irlEcranVisible()) return;
  if (liste.querySelector("#irlAvisLecture")) return;
  liste.insertAdjacentHTML("afterbegin",
    '<div class="irl-avis-exemples" id="irlAvisLecture" role="status"><p>La liste n\'a pas pu être mise à jour.</p>'
    + '<button type="button" class="btn ghost" onclick="rafraichirEvenements(true)">Réessayer</button></div>');
}

function retirerAvisSortiesExemples() {
  _lectureListeSorties = null;
  document.getElementById("irlAvisExemples")?.remove();
}
window.addEventListener("offline", function () {
  _evenementsLusA = 0;
  retirerAvisSortiesExemples();
});
window.addEventListener("online", function () {
  if (!_irlEcranVisible()) return;
  if (_evenementsLectureEnVol) _relireSortiesApresReconnexion = true;
  else rafraichirEvenements(true);
});

// `apresLecture(evs)` (facultatif) reçoit la liste lue, même inchangée.
async function rafraichirEvenements(force, apresLecture) {
  if (!window._supaReal || typeof supa === "undefined" || !supa) return false;
  if (window._rechargementImminent === true) return false;
  if (_evenementsLectureEnVol) return false;
  const pas = (typeof delaiDeleste === "function") ? delaiDeleste(EVENEMENTS_RAFRAICHIR_MS) : EVENEMENTS_RAFRAICHIR_MS;
  if (!force && Date.now() - _evenementsLusA < pas) return false;
  _evenementsLectureEnVol = true;
  _evenementsLusA = Date.now();
  const lecture = { etat: state, compte: MY_UID };
  retirerAvisSortiesExemples();
  try {
    const evs = await supaLoadEvents(null, null, true);
    if (lecture.etat !== state || lecture.compte !== MY_UID) return false;
    let change = fusionnerEvenementsServeur(evs);
    try { if (await _rafraichirMesReponses(lecture)) change = true; }
    catch (e) { if (typeof diagLog === "function") diagLog("mes réponses : relecture — " + (e && e.message)); }
    if (lecture.etat !== state || lecture.compte !== MY_UID) return false;
    _lectureListeSorties = lecture;
    _lectureSortiesEnEchec = false;
    document.getElementById("irlAvisLecture")?.remove();
    if (evs && evs.length && typeof apresLecture === "function") apresLecture(evs);
    const irl = document.getElementById("screen-irl");
    if (irl && irl.classList.contains("active")) {
      if (change) renderIRL();
      else actualiserAvisSortiesExemples();
    }
    if (change) {
      // LOT-3 (audit UX/UI du 2026-11-10, PCS-C01 / FIL-C01) : une publication
      // reliée à une activité n'avait pas sa porte « Voir l'activité » tant que
      // l'activité n'était pas en mémoire, et rien ne la redécorait à son arrivée
      // (mesuré : absente à 5, 20 et 40 s, présente à 60 s). On redécore les
      // cartes DÉJÀ peintes — sans repeindre le fil, donc sans saut de défilement.
      try { if (window.PassioUIV3 && typeof PassioUIV3.decorateFeed === "function") PassioUIV3.decorateFeed(null); } catch (e) {}
    }
    return change;
  } catch (e) {
    if (typeof diagLog === "function") diagLog("rafraichir_evenements " + (e && e.message));
    // ⚠️ UN ÉCHEC NE SE TAIT PLUS (2026-11-27). La liste gardait son cache (ou
    // les seuls exemples, sans même leur avis) sans rien dire, et l'horodatage
    // posé AVANT la lecture interdisait toute relecture pendant 60 s. On relit
    // à la prochaine entrée, et l'écran le dit, avec de quoi réessayer.
    if (lecture.etat === state && lecture.compte === MY_UID) {
      _evenementsLusA = 0;
      _lectureSortiesEnEchec = true;
      avisLectureSortiesEchec();
    }
    return false;
  } finally {
    _evenementsLectureEnVol = false;
    if (_relireSortiesApresReconnexion) {
      _relireSortiesApresReconnexion = false;
      if (navigator.onLine && _irlEcranVisible() && !lectureListeSortiesConfirmee()) rafraichirEvenements(true);
    }
  }
}












// ── Likes & réactions emoji des événements IRL (table event_reactions) ──
// Un like = une réaction d'emoji '❤️' (toggle) ; tout autre emoji = réaction.
// `want` = l'INTENTION (cf. supaSetStepLike) — jamais une relecture de la base.
async function supaSetEventLike(eventId, want) {
  if (!eventId || typeof MY_UID === "undefined" || !MY_UID) return false;
  try {
    if (!want) {
      const del = await supa.from("event_reactions").delete()
        .eq("event_id", eventId).eq("user_id", MY_UID).eq("emoji", "❤️").select("emoji");
      return _writeVerdict(del, { label: "like d'événement (retrait)" }).ok;
    }
    const ins = await supa.from("event_reactions").insert({ event_id: eventId, user_id: MY_UID, emoji: "❤️" });
    return _writeVerdict(ins, { label: "like d'événement", dupOk: true }).ok;
  } catch(e) { console.warn("like d'événement :", e && e.message); return false; }
}
async function supaAddEventReaction(eventId, emoji) {
  if (!eventId || !emoji || typeof MY_UID === "undefined" || !MY_UID) return false;
  try {
    const res = await supa.from("event_reactions").insert({ event_id: eventId, user_id: MY_UID, emoji: emoji });
    return _writeVerdict(res, { label: "réaction d'événement", dupOk: true }).ok;
  } catch(e) { console.warn("réaction d'événement :", e && e.message); return false; }
}
// Retire une réaction (emoji ou GIF) précise de MOI sur un événement — « une seule
// réaction par personne » : on efface l'ancienne avant d'en poser une nouvelle. Le
// ❤️ (like) est géré à part par supaSetEventLike et n'est jamais passé ici.
async function supaRemoveEventReaction(eventId, emoji) {
  if (!eventId || !emoji || typeof MY_UID === "undefined" || !MY_UID || !window._supaReal) return false;
  try {
    const res = await supa.from("event_reactions").delete()
      .eq("event_id", eventId).eq("user_id", MY_UID).eq("emoji", emoji).select("emoji");
    return _writeVerdict(res, { label: "retrait de réaction d'événement" }).ok;
  } catch(e) { console.warn("retrait de réaction d'événement :", e && e.message); return false; }
}
// Charge likes + my-liked + décompte des emojis pour un lot d'événements (1 req)
// → { eventId: { likes, liked, emojiCounts:{emoji:n} } }.
async function supaLoadEventReactions(eventIds) {
  if (!eventIds || !eventIds.length) return {};
  try {
    const { data, error } = await supa.from("event_reactions")
      .select("event_id,user_id,emoji").in("event_id", eventIds);
    if (error) { console.warn("event reactions:", error.message); return {}; }
    var out = {};
    eventIds.forEach(function(id){ out[id] = { likes: 0, liked: false, emojiCounts: {}, gifs: [] }; });
    (data || []).forEach(function(r){
      var o = out[r.event_id] || (out[r.event_id] = { likes: 0, liked: false, emojiCounts: {}, gifs: [] });
      if (r.emoji === "❤️") { o.likes++; if (r.user_id === MY_UID) o.liked = true; }
      else if (/^https?:\/\//.test(r.emoji)) { o.gifs.push(r.emoji); } // réaction GIF (URL stockée dans emoji)
      else { o.emojiCounts[r.emoji] = (o.emojiCounts[r.emoji] || 0) + 1; }
    });
    return out;
  } catch(e) { console.warn("event reactions:", e); return {}; }
}
// Détail des réactions d'UN événement (pour la pastille cliquable) → [{userId, emoji}].
async function supaLoadEventReactionDetail(eventId) {
  if (!eventId) return [];
  try {
    const { data, error } = await supa.from("event_reactions")
      .select("user_id,emoji,created_at").eq("event_id", eventId).neq("emoji", "❤️")
      .order("created_at", { ascending: false });
    if (error) { return []; }
    return (data || []).map(function(r){ return { userId: r.user_id, emoji: r.emoji }; });
  } catch(e) { return []; }
}
// Commentaires d'un LOT d'événements (1 requête) pour l'aperçu inline sur les cartes
// → { eventId: [ {id,authorId,author,text,at}... ] } (triés récent→ancien).
async function supaLoadEventCommentsBatch(eventIds) {
  if (!eventIds || !eventIds.length) return {};
  try {
    const { data, error } = await supa.from("event_comments")
      .select("*").in("event_id", eventIds).order("created_at", { ascending: false });
    if (error) { console.warn("event comments batch:", error.message); return {}; }
    var out = {};
    eventIds.forEach(function(id){ out[id] = []; });
    (data || []).forEach(function(c){
      (out[c.event_id] || (out[c.event_id] = [])).push({
        id: c.id, authorId: c.author_id, author: c.author_name || "Anonyme",
        authorName: c.author_name || "Anonyme", text: c.text || "", at: supaTs(c.created_at), fromSupabase: true
      });
    });
    return out;
  } catch(e) { console.warn("event comments batch:", e); return {}; }
}


// ── Commentaires d'événements IRL (table event_comments, cross-compte) ──
async function supaAddEventComment(eventId, text) {
  if (!eventId || !text) return null;
  try {
    var id = "ec_" + uid();
    var name = (state.user && state.user.general && state.user.general.username) || (state.user && state.user.name) || "Moi";
    const { error } = await supa.from("event_comments").insert({
      id: id, event_id: eventId, author_id: MY_UID, author_name: name, text: text,
    });
    if (error) { console.warn("event comment:", error.message); return null; }
    return id;
  } catch(e) { console.warn("event comment:", e); return null; }
}
// ⚠️ `null` sur un ÉCHEC, `[]` pour une discussion VIDE (2026-11-09) : rendre
// `[]` sur une coupure faisait appliquer une liste vide — la discussion d'une
// activité disparaissait de l'écran et du cache, et la relecture de repli du
// sujet `fil:` (app-08), qui tourne justement quand le réseau va mal, l'aurait
// effacée toutes les 5 s. `_loadEventComments` garde la liste sur `null`.
async function supaLoadEventComments(eventId) {
  if (!eventId) return [];
  try {
    const { data, error } = await supa.from("event_comments").select("*").eq("event_id", eventId).order("created_at", { ascending: true });
    if (error) { console.warn("load event comments:", error.message); return null; }
    // `fromSupabase` comme le lot (2026-11-27, sujet 152) : sans lui, le j'aime et la
    // réponse donnés depuis la FICHE (qui relit par ici) ne notifiaient jamais
    // l'auteur du commentaire (gardes d'emoji-misc.js), selon la dernière lecture.
    return (data || []).map(c => ({ id: c.id, authorId: c.author_id, author: c.author_name || "Anonyme",
      authorName: c.author_name || "Anonyme", text: c.text || "", at: supaTs(c.created_at), fromSupabase: true }));
  } catch(e) { console.warn("load event comments:", e); return null; }
}
// ── Likes cross-compte sur les commentaires (table comment_likes) ──
// ⚠️ Le doublon de clé n'arrive PAS dans le catch : le SDK ne lève pas, il renvoie
// { error }. L'ancien `await` sans lecture du retour rendait donc invisible aussi
// bien le doublon que le refus RLS — le like restait affiché puis disparaissait.
async function supaLikeComment(commentId) {
  if (!commentId || typeof MY_UID === "undefined" || !MY_UID) return false;
  try {
    const res = await supa.from("comment_likes").insert({ comment_id: commentId, user_id: MY_UID });
    return _writeVerdict(res, { label: "like de commentaire", dupOk: true }).ok;
  } catch(e) { console.warn("like de commentaire :", e && e.message); return false; }
}
async function supaUnlikeComment(commentId) {
  if (!commentId || typeof MY_UID === "undefined" || !MY_UID) return false;
  try {
    const res = await supa.from("comment_likes").delete()
      .eq("comment_id", commentId).eq("user_id", MY_UID).select("comment_id");
    return _writeVerdict(res, { label: "retrait du like de commentaire" }).ok;
  } catch(e) { console.warn("retrait du like de commentaire :", e && e.message); return false; }
}
// Charge les likes d'un lot de commentaires (1 requête) → { id: {count, liked} }.
async function supaLoadCommentLikes(commentIds) {
  if (!commentIds || !commentIds.length) return {};
  try {
    const { data, error } = await supa.from("comment_likes").select("comment_id,user_id").in("comment_id", commentIds);
    if (error) { console.warn("comment likes:", error.message); return {}; }
    var out = {};
    commentIds.forEach(function(id){ out[id] = { count: 0, liked: false }; });
    (data || []).forEach(function(r){
      var o = out[r.comment_id] || (out[r.comment_id] = { count: 0, liked: false });
      o.count++;
      if (r.user_id === MY_UID) o.liked = true;
    });
    return out;
  } catch(e) { console.warn("comment likes:", e); return {}; }
}

// Compte des commentaires pour un lot d'événements (1 requête) → { eventId: n }.
async function supaLoadEventCommentCounts(eventIds) {
  if (!eventIds || !eventIds.length) return {};
  try {
    const { data, error } = await supa.from("event_comments").select("event_id").in("event_id", eventIds);
    if (error) { console.warn("event comment counts:", error.message); return {}; }
    var out = {};
    (data || []).forEach(function(r){ out[r.event_id] = (out[r.event_id] || 0) + 1; });
    eventIds.forEach(function(id){ if (out[id] == null) out[id] = 0; });
    return out;
  } catch(e) { console.warn("event comment counts:", e); return {}; }
}








// ---- MESSAGERIE TEMPS RÉEL ----

// Motif POSIX (pour `imatch`) qui trouve une saisie quelles que soient ses
// accentuations : « lea » → « l[eéèêë]a ». Rend "" si la saisie, une fois
// pliée et réduite au jeu sûr (lettres, chiffres, espace, ' et -), est vide.
// Aucun métacaractère de regex ni de syntaxe PostgREST ne peut y entrer.
var _VARIANTES_ACCENTS = { a: "aàâäáãå", e: "eéèêë", i: "iîïíì", o: "oôöóòõ", u: "uùûüú", c: "cç", y: "yÿ", n: "nñ" };
function _motifSansAccents(q) {
  var plie = (typeof plierRecherche === "function") ? plierRecherche(q) : String(q || "").toLowerCase();
  plie = plie.replace(/[^a-z0-9 '\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!plie) return "";
  return plie.split("").map(function (ch) {
    if (_VARIANTES_ACCENTS[ch]) return "[" + _VARIANTES_ACCENTS[ch] + "]";
    if (ch === "-") return "[-]";
    return ch;
  }).join("");
}

// PURE : la saisie, pliée et réduite aux lettres et chiffres, a-t-elle au moins
// RECHERCHE_PERSONNES_MIN caractères ? (verrou : tests/unit/abus-capacite.test.mjs)
var RECHERCHE_PERSONNES_MIN = 3;
function recherchePersonnesAssezLongue(q) {
  var plie = (typeof plierRecherche === "function") ? plierRecherche(q) : String(q || "").toLowerCase();
  return String(plie || "").replace(/[^a-z0-9]/g, "").length >= RECHERCHE_PERSONNES_MIN;
}

async function supaSearchUsers(query) {
  try {
    const cleanQuery = (query || "").trim();

    if (!cleanQuery || cleanQuery.length === 0) {
      return [];
    }

    // ⚠️ Neutraliser les métacaractères du filtre PostgREST `.or()` : une virgule
    // sépare les conditions, les parenthèses groupent, et `%`/`_` sont des
    // jokers `ilike`. Sans ça, chercher « a,b » ou « (x) » cassait la requête
    // (0 résultat) — voire injectait une condition. On retire , ( ) et on
    // échappe les jokers ; on borne aussi la longueur.
    const avecArobase = cleanQuery.startsWith("@");
    const prefixe = (avecArobase ? cleanQuery.slice(1) : cleanQuery).toLowerCase();
    const parHandle = /^[a-z0-9._]{1,30}$/.test(prefixe) && (avecArobase || prefixe.length >= 3);
    const safe = cleanQuery.slice(0, 60).replace(/[,()*]/g, " ").replace(/[%_]/g, "").trim();
    const parNom = !avecArobase && recherchePersonnesAssezLongue(safe);
    if (!parHandle && !parNom) return [];

    const colonnes = "id, username, handle, emoji, color, passion_id, passions, bio, avatar_url";
    const motif = _motifSansAccents(safe);
    const vide = { data: [] };
    // ASCII en collation C : le préfixe exact précède ses prolongements.
    // Les points et les tirets bas sont littéraux. L'index borne les résultats avant le transfert.
    const [identifiants, noms] = await Promise.all([
      parHandle ? supa.from("profiles").select(colonnes).gte("handle", prefixe)
        .lt("handle", prefixe + "{").order("handle").limit(30) : vide,
      parNom ? supa.from("profiles").select(colonnes).or(motif
        ? `username.imatch.${motif},bio.imatch.${motif}`
        : `username.ilike.%${safe}%,bio.ilike.%${safe}%`).limit(30) : vide
    ]);
    const error = identifiants.error || noms.error;
    const parId = new Map();
    for (const ligne of [...(identifiants.data || []), ...(noms.data || [])]) parId.set(ligne.id, ligne);
    const data = [...parId.values()];

    // LOT-28 (audit UX/UI du 2026-11-10, MSG-C23) : une panne n'est pas une
    // absence. Le tableau vide porte `echec` : l'appelant dit « Pas de connexion »
    // au lieu de « Aucun utilisateur trouvé ».
    if (error) return _rechercheEchouee();
    if (!data) return [];

    const results = data.map(profile => {
      // Passions : colonne jsonb d'abord, fallback sur passion_id si vide
      let passions = [];
      // `passionsPubliques` retire les passions ARCHIVÉES : elles sont publiées
      // (pour ne jamais être perdues) mais ne doivent pas s'afficher chez autrui.
      const _pubs = (typeof passionsPubliques === "function") ? passionsPubliques(profile.passions) : (profile.passions || []);
      if (_pubs.length > 0) {
        passions = _pubs; // [{id, emoji, label}]
      } else if (profile.passion_id) {
        passions = [{ id: profile.passion_id, emoji: profile.emoji || "✨", label: "" }];
      }
      try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: profile.id, username: profile.username, handle: profile.handle, emoji: profile.emoji, color: profile.color, avatar_url: profile.avatar_url, passion_id: profile.passion_id, bio: profile.bio }); } catch(e) {}
      return {
        id: profile.id,
        username: profile.username || "Passionné",
        handle: profile.handle || "",
        emoji: profile.emoji || "✨",
        color: profile.color || "#8b5cf6",
        photoUrl: profile.avatar_url || null,
        bio: profile.bio || "",
        passions
      };
    });
    // LOT-11 (REC-C16) : « tom » rendait Victor Aubry (bio « … automobile … »).
    // Le pseudo compte partout ; la bio, en DÉBUT DE MOT sous 4 lettres. Les
    // pseudos qui correspondent passent devant.
    const _q = (typeof plierRecherche === "function") ? plierRecherche(cleanQuery) : cleanQuery.toLowerCase();
    const _pli = (x) => (typeof plierRecherche === "function") ? plierRecherche(x || "") : String(x || "").toLowerCase();
    const _parPseudo = (r) => _pli(r.username).includes(_q);
    const _parBio = (r) => _q.length >= 4 ? _pli(r.bio).includes(_q) : _pli(r.bio).split(/[^a-z0-9]+/).some((mot) => mot.startsWith(_q));
    const rang = (r) => {
      if (parHandle && r.handle === prefixe) return 4;
      if (parHandle && r.handle.startsWith(prefixe)) return 3;
      if (parNom && _parPseudo(r)) return 2;
      if (parNom && _parBio(r)) return 1;
      return 0;
    };
    return results.filter((r) => rang(r) > 0)
      .sort((a, b) => rang(b) - rang(a))
      .slice(0, 8);
  } catch(e) {
    console.error("[SEARCH] Error:", e);
    return _rechercheEchouee();
  }
}

function _rechercheEchouee() {
  const vide = [];
  vide.echec = true;
  return vide;
}

// LOT-43 (audit UX/UI du 2026-11-10, MSG-C22) : `idImpose` (facultatif) crée la
// conversation sous l'identifiant d'un BROUILLON local — celui que le fil affiche
// déjà —, au premier message. Rejouable : un conflit de clé (23505, la ligne
// existe déjà d'un essai précédent dont la réponse s'est perdue) n'est pas un
// échec, ni pour la conversation ni pour un membre.
async function supaCreateConversation(withUserId, _passion, idImpose) {
  try {
    await supaEnsureProfileExists();
    const convId = idImpose || ("conv_" + uid());
    const _dejaLa = (r) => r && r.error && /23505|duplicate|already exists/i.test(String(r.error.code || "") + " " + String(r.error.message || ""));
    const rConv = await supa.from("conversations").insert({
      id: convId, is_group: false,
      passion_id: null, created_by: MY_UID,
    });
    if (rConv.error && !(idImpose && _dejaLa(rConv))) {
      if (idImpose) supaCreateConversation.dernierRefus = (Number(rConv.status) === 403 || String(rConv.error.code || "") === "42501") ? "42501" : null;
      console.warn("Conv error (conversations):", rConv.error.message); return null;
    }
    // Inserts séparés : un échec sur l'autre membre ne doit pas annuler le nôtre.
    // ⚠️ L'ajout de l'AUTRE membre exige la policy de migration_fix_conv_members_insert.sql
    // (sans elle, RLS v2 refuse → la conv serait invisible pour le destinataire).
    let rMe = await supa.from("conv_members").insert({ conv_id: convId, user_id: MY_UID });
    let rHim = await supa.from("conv_members").insert({ conv_id: convId, user_id: withUserId });
    if (idImpose) {
      if (_dejaLa(rMe)) rMe = { error: null };
      if (_dejaLa(rHim)) rHim = { error: null };
      // ⚠️ JAMAIS DE NETTOYAGE SOUS UN ID IMPOSÉ (relecture audit-passio, LOT-43) :
      // la conversation peut EXISTER déjà (créée par l'autre) — le DELETE ci-dessous
      // m'en retirait, et « Suppression admin » retirait les DEUX membres. On
      // rend le verdict : `supaCreateConversation.dernierRefus` porte le code
      // d'un refus de règle (42501 : pas créateur, blocage), sinon null.
      supaCreateConversation.dernierRefus = null;
      const _refus = (r) => r && r.error && (Number(r.status) === 403 || String(r.error.code || "") === "42501");
      if (rMe.error || rHim.error) {
        supaCreateConversation.dernierRefus = (_refus(rMe) || _refus(rHim)) ? "42501" : null;
        console.warn("Conv error (conv_members, id imposé):", (rMe.error || rHim.error).message);
        return null;
      }
      return convId;
    }
    if (rMe.error || rHim.error) {
      console.warn("Conv error (conv_members):", (rMe.error || rHim.error).message);
      // Conversation inutilisable côté serveur → nettoyer et laisser le fallback local
      try { await supa.from("conv_members").delete().eq("conv_id", convId); } catch(e) {}
      try { await supa.from("conversations").delete().eq("id", convId); } catch(e) {}
      return null;
    }
    return convId;
  } catch(e) { console.warn("Conv error:", e); return null; }
}

// `rapport` (facultatif, LOT-5 / MSG-C04) : reçoit `refuses`, les membres dont
// l'ajout a été refusé par la base — l'appelant le dit au lieu d'annoncer un
// groupe complet. La valeur rendue (l'identifiant ou null) ne change pas.
async function supaCreateGroup(groupName, memberIds, passionId, rapport) {
  if (rapport) rapport.refuses = [];
  // ⚠️ SDK NON CHARGÉ (revue du lot C-02, 06/11) : le client de repli rend
  // `{ error: null }` à tout, donc un groupe « créé » ici aurait reçu un `grp_…`
  // sans exister en base — et `removeGroupMember`, qui ne reconnaît une ébauche
  // locale qu'à son préfixe `conv_grp_`, n'aurait plus jamais pu en retirer un
  // membre. Sans SDK, rien n'est créé : l'appelant garde l'ébauche `conv_grp_…`.
  if (!window._supaReal) return null;
  try {
    await supaEnsureProfileExists();
    const convId = "grp_" + uid();
    const rConv = await supa.from("conversations").insert({
      id: convId, is_group: true,
      // Politique FACULTATIVE (ADR-010) : une conversation existe pour ses
      // membres, pas pour son classement.
      group_name: groupName, passion_id: optionalCanonicalPassion(passionId),
      created_by: MY_UID,
    });
    if (rConv.error) { console.warn("Group error (conversations):", rConv.error.message); return null; }
    const members = [...new Set([MY_UID, ...memberIds])].map(u => ({ conv_id: convId, user_id: u }));
    // Inserts séparés (cf. supaCreateConversation) : au moins les membres permis passent.
    let anyMemberError = null;
    for (const m of members) {
      const r = await supa.from("conv_members").insert(m);
      if (r.error && m.user_id !== MY_UID) { anyMemberError = r.error; if (rapport) rapport.refuses.push(m.user_id); }
    }
    if (anyMemberError) console.warn("Group error (conv_members):", anyMemberError.message);
    return convId;
  } catch(e) { return null; }
}

// ⚠️ `supaSendMessage` A ÉTÉ RETIRÉE ICI LE 2026-09-10, ET C'EST ELLE QUI A
// RENDU LE DÉFAUT INVISIBLE. C'était une écriture MORTE — aucun appelant dans
// tout le dépôt — mais elle portait le seul appel à `_notifierMessage`. Le
// correctif du 2026-09-09 a donc été écrit, testé par 12 cas et documenté dans
// CLAUDE.md… sur un chemin que personne n'emprunte. Les deux voies réelles sont
// `_sendTextToSupa` (app-04, texte) et `sendMessageToSupabase` (app-09, média),
// qui appellent désormais `_notifierMessage` dans leur branche de succès.
//
// Une fonction morte qui double une fonction vivante est pire qu'un trou : elle
// donne au correctif un endroit plausible où se poser, et aux tests un endroit
// plausible où être verts. Ne pas la réintroduire.

// ══════════════════════════════════════════════════════════════════════════
// NOTIFIER UN MESSAGE PRIVÉ  (2026-09-09)
// ══════════════════════════════════════════════════════════════════════════
// Un message envoyé ne créait AUCUNE ligne `notifications` : la cloche du
// destinataire ne s'allumait que si son application était OUVERTE à l'instant
// exact de l'envoi (`pushNotification` local, dans `_handleIncomingConvMessage`).
// Application fermée = message découvert par hasard en ouvrant Messages, sans
// cloche et sans push — c'est le défaut rapporté le 2026-09-09 (« elle a bien
// reçu le message mais pas la notification »). Mesuré en production : la table
// `notifications` ne portait AUCUNE ligne `kind = 'message'`, alors que
// `_notifEmoji` (✉️) et `openNotifTarget` (→ `openConversation`) la connaissent
// depuis toujours. Le tuyau existait, personne n'y versait rien.
//
// ⚠️ L'IDENTIFIANT EST DÉTERMINISTE — `n_<msgId>_<8 premiers car. du destinataire>` —
// et c'est LUI qui empêche la notification en DOUBLE : le destinataire en ligne
// fabrique exactement le même pour sa notification locale, et la dédup par id
// (`pushNotification`, `mergeSupaNotifs`) écarte celle qui arrive en second.
// Un identifiant par DESTINATAIRE, jamais un seul par message : la clé primaire
// refuserait la deuxième ligne d'un groupe, en silence.
//
// ⚠️ CHAQUE MESSAGE PRÉVIENT (2026-12-21, Benjamin : « les notifications pour tous
// les messages, même ceux des groupes et des événements »). Jusque-là, une seule
// notification partait par conversation et par fenêtre de 5 minutes : mesuré le
// 21/12 dans la discussion d'une activité, trois messages en une minute, UNE
// notification — les deux suivants sont restés muets. La fenêtre est retirée ici
// ET en base (`migration_notifier_chaque_message_2026-12-21.sql`). Ce qui retient
// encore une rafale : 20 diffusions par minute et par compte et le budget du jour
// (base) ; 30 invocations par minute et 600 par heure, 60 pushes par heure d'une
// même personne et 180 par destinataire (`notify-call`, seau et budget propres aux
// messages). Sur le téléphone les pushes de message partagent
// UNE étiquette (`passio-notif-message`, sw.js) : la suivante REMPLACE la
// précédente et sonne, elles ne s'empilent pas ; dans la cloche, les messages
// d'une même conversation tiennent sur UNE ligne (`_regrouperNotifs`).
// ⚠️ LES PLAFONDS DU SERVEUR, PAS UNE BOUCLE SANS FIN (2026-11-27, sujet 154). Une
// ligne par membre et une push par ligne, en moins d'une seconde : la base refuse
// au-delà de 60 lignes par minute et par émetteur (`notifications_limiter_debit`,
// P0001), `notify-call` au-delà de 20 invocations (et le refus vaut aussi pour les
// autres pushes de l'expéditeur dans la minute — j'aime, commentaire, appel). Dans
// un groupe de 100, 39 requêtes partaient pour rien, 40 pushes en 429. Correctif
// CLIENT minimal, en attendant la diffusion par la base (fonction
// `notifier_message_conversation` sur le modèle de `prevenir_inscrits_activite`,
// une seule invocation de push « conversation » côté service_role) :
//   · lecture ORDONNÉE des membres (`user_id`) — un ordre stable, pas celui du tas ;
//   · au plus MSG_NOTIF_LIGNES_MAX lignes (marge sous 60 pour les autres
//     notifications de la minute) et MSG_NOTIF_PUSH_MAX pushes ;
//   · arrêt au premier refus de DÉBIT : les suivantes seraient refusées aussi.
var MSG_NOTIF_LIGNES_MAX = 50;
var MSG_NOTIF_PUSH_MAX = 15;

async function _notifierMessage(convId, msgId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !convId || !msgId) return;

    // ⚠️ LA BASE DIFFUSE (2026-11-28, sujet 154) : `notifier_message_conversation`
    // écrit TOUTES les lignes (membre et auteur vérifiés, hors sourdine, blocage et
    // compte en suppression, origine serveur hors du plafond par ligne), puis UNE
    // invocation de `notify-call` pousse tous les destinataires. La boucle
    // ci-dessous n'est plus que le REPLI d'une base pas encore migrée (fonction
    // ABSENTE). Un refus (débit, base d'avant le 21/12 dont la fenêtre de 5 min
    // est encore ouverte) ou une panne n'y retombe PAS : elle tronquerait à 50 en
    // se croyant utile.
    var diffusion = await supaNotifierMessageConversation(convId, msgId);
    if (diffusion.ok) {
      if (diffusion.prevenus > 0) _pousserDiffusionMessage(convId, msgId);
      return;
    }
    if (!diffusion.absente) return;

    // Destinataires = les AUTRES membres. On les demande à la base plutôt qu'à
    // l'état local : une conversation reçue à l'instant peut n'avoir aucun
    // `userIds` en mémoire, et on notifierait alors personne.
    var { data: membres } = await supa.from("conv_members").select("user_id").eq("conv_id", convId).order("user_id", { ascending: true });
    var cibles = (membres || []).map(function (m) { return m.user_id; })
      .filter(function (u) { return u && u !== MY_UID; });
    if (!cibles.length) return;

    var conv = null;
    try { conv = (getConversations() || []).find(function (c) { return c && c.id === convId; }); } catch (e) {}
    var prof = (typeof currentProfile === "function") ? currentProfile() : null;
    var nom = (prof && prof.name) || "Quelqu'un";
    var safeNom = (typeof escapeHtml === "function") ? escapeHtml(nom) : nom;
    // Le CONTENU du message ne voyage jamais dans la notification : elle est
    // lisible par le seul destinataire, mais elle transite aussi par le push —
    // annoncer l'expéditeur suffit, et le message reste dans la conversation.
    var texte = (conv && conv.isGroup)
      ? safeNom + " a écrit dans " + ((typeof escapeHtml === "function") ? escapeHtml(conv.groupName || "un groupe") : (conv.groupName || "un groupe"))
      : safeNom + " t'a envoyé un message";

    var pushes = 0;
    // Deux membres dont l'identifiant partage ses 8 premiers caractères avaient le
    // MÊME identifiant de notification : le second tombait en 23505, jamais prévenu.
    // Comme la base : le deuxième prend `_2`, le troisième `_3` (2026-11-28).
    var vusPrefixe = {};
    for (var i = 0; i < cibles.length && i < MSG_NOTIF_LIGNES_MAX; i++) {
      var cible = cibles[i];
      var prefixe = String(cible).slice(0, 8);
      vusPrefixe[prefixe] = (vusPrefixe[prefixe] || 0) + 1;
      var res = await supa.from("notifications").insert({
        id: _idNotifMessage(msgId, cible) + (vusPrefixe[prefixe] > 1 ? "_" + vusPrefixe[prefixe] : ""), user_id: cible,
        kind: "message", from_id: MY_UID, ref_id: convId,
        content: texte, seen: false, created_at: new Date().toISOString(),
      });
      // Clé dupliquée : la notification existe déjà (renvoi d'un message en
      // file d'attente) — l'état voulu est atteint, on ne repousse pas.
      var dup = res && res.error && String(res.error.code) === "23505";
      if (res && res.error && !dup) {
        console.warn("notif message :", res.error.message);
        if (String(res.error.code) === "P0001" && /rate limit/i.test(String(res.error.message || ""))) break;
        continue;
      }
      if (dup) continue;
      if (pushes >= MSG_NOTIF_PUSH_MAX) continue;
      pushes++;
      try {
        supa.functions.invoke("notify-call", {
          body: { toUserId: cible, type: "notif", kind: "message", text: texte, emoji: "✉️" }
        }).catch(function () {});
      } catch (e) {}
    }
  } catch (e) { console.warn("notif message :", e && e.message); }
}

// Identifiant partagé par les DEUX faces de la notification de message (celle
// que l'expéditeur écrit en base, celle que le destinataire fabrique en local).
// Changer cette formule d'un seul côté ferait réapparaître le doublon.
function _idNotifMessage(msgId, destinataireId) {
  return "n_" + String(msgId) + "_" + String(destinataireId || "").slice(0, 8);
}
window._idNotifMessage = _idNotifMessage;

// ── LA BASE DIFFUSE LA NOTIFICATION D'UN MESSAGE (2026-11-28, sujet 154) ──────
// `notifier_message_conversation` (migration_rencontrer_diffusion_2026-11-28.sql).
// Rend `{ ok: true, prevenus }`, `{ ok: false, absente: true }` — fonction pas encore
// en base : PGRST202, ou 42883 qui la NOMME (un 42883 venu de l'intérieur du corps
// serait un refus) — ou `{ ok: false, motif }`. Un seul réessai, sur une panne de
// RÉSEAU prouvée (`estEchecReseau`) : la base dérive les identifiants du message, un
// rejeu ne double rien.
async function supaNotifierMessageConversation(convId, msgId) {
  if (typeof supa === "undefined" || !supa || typeof supa.rpc !== "function") return { ok: false, motif: "sans_backend" };
  var reseau = function (e) { return typeof estEchecReseau === "function" && estEchecReseau(e); };
  for (var essai = 0; essai < 2; essai++) {
    try {
      var res = await supa.rpc("notifier_message_conversation", { p_conv_id: convId, p_msg_id: msgId });
      if (res && res.error) {
        var code = String(res.error.code || "");
        if (code === "PGRST202" || (code === "42883" && /notifier_message_conversation/.test(String(res.error.message || "")))) {
          return { ok: false, absente: true };
        }
        if (essai === 0 && reseau(res.error)) continue;
        try { if (typeof diagLog === "function") diagLog("notifier_message refus " + code + " " + String(res.error.message || "").slice(0, 80)); } catch (e) {}
        return { ok: false, motif: "refus_" + code };
      }
      var d = res && res.data;
      if (d && d.ok === true) return { ok: true, prevenus: Number(d.prevenus) || 0 };
      return { ok: false, motif: String((d && d.motif) || "reponse_vide") };
    } catch (e) {
      if (essai === 0 && reseau(e)) continue;
      return { ok: false, motif: "exception" };
    }
  }
  return { ok: false, motif: "reseau" };
}

// UNE invocation de `notify-call` pour TOUTE une diffusion écrite par la base
// (sujets 140 et 154) : la fonction relit elle-même les lignes d'origine serveur de
// l'appelant pour cette référence, et une invocation ne compte qu'UNE fois dans son
// plafond (20 par minute) — la salve d'une push par destinataire le vidait, et les
// pushes suivantes de l'appelant (j'aime, commentaire) tombaient en 429. Rend
// « servie », « plafond » (429 : rien de plus ne passerait cette minute) ou
// « ancienne » : un déploiement d'AVANT lit ce corps comme un appel sans destinataire
// (400 « toUserId requis ») — l'appelant retombe alors sur une push par personne.
// `reste` : plus d'une page de lignes, la fonction est rappelée (5 pages au plus).
// `genre` : "message" (avec `msgId`), "event_update" ou "event_cancelled" (activité).
async function supaPousserDiffusion(genre, refId, msgId) {
  if (typeof supa === "undefined" || !supa || !supa.functions || typeof supa.functions.invoke !== "function") return "ancienne";
  for (var page = 0; page < 5; page++) {
    var r = null;
    try {
      r = await supa.functions.invoke("notify-call", {
        body: { type: "diffusion", genre: genre, refId: refId, msgId: msgId || undefined, emoji: (typeof _notifEmoji === "function") ? _notifEmoji(genre) : undefined },
      });
    } catch (e) { return page === 0 ? "ancienne" : "servie"; }
    var statut = r && r.error && r.error.context && r.error.context.status;
    if (statut === 429) return "plafond";
    var d = r && r.data;
    if (!d || d.diffusion !== true) return page === 0 ? "ancienne" : "servie";
    if (d.reste !== true) return "servie";
  }
  return "servie";
}

// La push d'un message diffusé par la base. Fonction d'avant (déploiement en retard) :
// une push par membre, bornée comme la boucle (MSG_NOTIF_PUSH_MAX) — chacune relit
// SA ligne en base (`autoriserPushNotif`), la sourdine et le blocage y sont tranchés.
async function _pousserDiffusionMessage(convId, msgId) {
  try {
    var v = await supaPousserDiffusion("message", convId, msgId);
    if (v !== "ancienne") return;
    var { data: membres } = await supa.from("conv_members").select("user_id").eq("conv_id", convId)
      .order("user_id", { ascending: true }).limit(MSG_NOTIF_PUSH_MAX + 1);
    (membres || []).map(function (m) { return m && m.user_id; })
      .filter(function (u) { return u && u !== MY_UID; })
      .slice(0, MSG_NOTIF_PUSH_MAX)
      .forEach(function (u) {
        try {
          supa.functions.invoke("notify-call", { body: { toUserId: u, type: "notif", kind: "message", text: "", emoji: "✉️" } }).catch(function () {});
        } catch (e) {}
      });
  } catch (e) { try { if (typeof diagLog === "function") diagLog("diffusion message : " + (e && e.message)); } catch (_) {} }
}

// Lecture d'une conversation : par pages de `MSG_PAGE_LECTURE` lignes, du plus
// récent au plus ancien, jusqu'à `MSG_LECTURE_MAX` lignes.
// ⚠️ PostgREST plafonne TOUTE réponse à `max-rows` (1 000) EN SILENCE : lue en
// ordre ascendant sans borne, une conversation de plus de 1 000 messages perdait
// ses messages LES PLUS RÉCENTS à l'écran (les 1 000 plus anciens étaient servis,
// sans erreur — audit 2026-11-02, F-03). On part donc de la FIN : au-delà de la
// borne, ce sont les plus anciens qui ne sont pas relus — et la fusion locale
// (`_fusionnerMessagesServeur`, app-04) GARDE ceux que l'appareil connaît déjà.
// Verrou : tests/e2e/audit-2026-11-messagerie-pagination.spec.js.
var MSG_PAGE_LECTURE = 1000;
var MSG_LECTURE_MAX = 3000;
// La base horodate un message à la MICROSECONDE (`now()`), `supaTs` rend la
// milliseconde : deux messages envoyés dans la même milliseconde seraient ex
// æquo et se rangeraient par identifiant (aléatoire), donc parfois à l'envers.
// La fraction au-delà de la milliseconde (0 ≤ f < 1) préserve l'ordre réel sans
// changer `supaTs` ni les autres horodatages de l'app.
function _fractionMicrosecondes(s) {
  var m = /\.\d{3}(\d{1,3})/.exec(String(s || ""));
  if (!m) return 0;
  var d = m[1];
  while (d.length < 3) d += "0";
  return Number(d) / 1000;
}
// ── UN MESSAGE DE CONTRÔLE N'AGIT QUE SUR CE QUI APPARTIENT À SON EXPÉDITEUR ──
// (revue du 2026-11-03). `{type:"del"}` et `{type:"react"}` sont des lignes de
// `conv_messages` comme les autres : TOUT membre de la conversation peut en
// insérer, avec la cible qu'il veut. Or « Supprimer pour tous » retirait la
// cible de la copie locale de chacun SANS regarder qui la demandait — n'importe
// quel membre d'un groupe effaçait chez tous les autres le message d'un autre
// membre (et la persistance locale rendait l'effacement durable). De même, une
// réaction n'était qu'un compteur : un « add » répété le gonflait sans fin, et
// un « remove » effaçait la réaction de quelqu'un d'autre.
// La règle, aux DEUX points d'application (rejeu de `supaLoadMessages` et temps
// réel de `_handleIncomingConvMessage`) :
//   · l'expéditeur est le `from_id` DE LA LIGNE — la RLS d'INSERT l'impose égal
//     à `auth.uid()` —, JAMAIS un champ du JSON (`from`, `user_id`… y sont
//     ignorés : la charge est écrite par l'expéditeur) ;
//   · une suppression ne s'applique que si l'auteur de la cible EST cet
//     expéditeur ; une cible pas (encore) connue localement est ignorée — rien
//     ne la mettait en attente, et rien ne la rejouerait à son arrivée ;
//   · une réaction est attribuée à cet expéditeur (`reactBy[emoji]` = liste des
//     identifiants) : une par personne et par emoji, retirée par elle seule.
// `_deleteMsgForAll` (app-04) n'est pas touché : il ne propose « Supprimer pour
// tous » que sur MES messages, et c'est mon `from_id` qui part avec le contrôle.
// Auteur comparable d'un message local : « me » (le mien) devient MY_UID.
function _ctrlAuteur(from) {
  if (from === "me") return (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : "me";
  return from == null ? "" : String(from);
}
// Vrai si `expediteur` (le `from_id` de la ligne de contrôle) a écrit `cible`.
// Un message sans auteur (message système) ne se supprime par aucun contrôle.
function _ctrlSuppressionAutorisee(cible, expediteur) {
  if (!cible) return false;
  var auteur = _ctrlAuteur(cible.from), qui = _ctrlAuteur(expediteur);
  return !!auteur && !!qui && auteur === qui;
}
// Enregistre la réaction de `expediteur` sur `tm` (clé déjà filtrée par
// `_reactionKeySure`). Rend vrai si l'état a changé — le total doit alors
// suivre ; faux pour un doublon, ou pour le retrait d'une réaction qui n'est pas
// la sienne.
// ⚠️ Transition : un message dont le total date d'avant ce correctif n'a pas de
// `reactBy` ; le retrait d'une réaction comptée alors est ignoré en temps réel,
// et la prochaine lecture de la conversation (rejeu complet) rétablit le total.
function _ctrlReactionAttribuee(tm, cle, op, expediteur) {
  if (!tm || !cle || cle === "__proto__") return false;
  var qui = _ctrlAuteur(expediteur);
  if (!qui) return false;
  if (!tm.reactBy || typeof tm.reactBy !== "object" || Array.isArray(tm.reactBy)) tm.reactBy = {};
  var par = tm.reactBy;
  var liste = (Object.prototype.hasOwnProperty.call(par, cle) && Array.isArray(par[cle])) ? par[cle] : [];
  var i = liste.indexOf(qui);
  if (op === "remove") {
    if (i < 0) return false;
    liste.splice(i, 1);
  } else {
    if (i >= 0) return false;
    liste.push(qui);
  }
  if (liste.length) par[cle] = liste; else delete par[cle];
  return true;
}

async function supaLoadMessages(convId) {
  // Charge les messages (GIFs, pièces jointes, localisations encodées en JSON dans content)
  try {
    _diag("supaLoadMessages: Chargement pour convId=" + convId);

    var data = [];
    var error = null;
    for (var depart = 0; depart < MSG_LECTURE_MAX; depart += MSG_PAGE_LECTURE) {
      var page = await supa
        .from("conv_messages")
        .select("id, conv_id, from_id, content, created_at, profiles(username,emoji,color)")
        .eq("conv_id", convId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(depart, depart + MSG_PAGE_LECTURE - 1);
      if (page.error) {
        // Première page en échec : même contrat qu'avant (rien, et on le dit).
        // Page suivante en échec : on garde ce qui est lu — les plus récents.
        if (!data.length) { error = page.error; break; }
        _diag("supaLoadMessages: page " + (depart / MSG_PAGE_LECTURE + 1) + " en échec - " + page.error.message + " (les " + data.length + " plus récents sont conservés)");
        break;
      }
      var lignes = page.data || [];
      data = data.concat(lignes);
      if (lignes.length < MSG_PAGE_LECTURE) break;
    }
    if (!error && data.length >= MSG_LECTURE_MAX) {
      _diag("supaLoadMessages: borne de " + MSG_LECTURE_MAX + " messages atteinte, les plus anciens ne sont pas relus");
    }
    // Remise dans l'ordre chronologique attendu par la suite du traitement.
    data.reverse();

    if (error) {
      _diag("supaLoadMessages: ERREUR Supabase - " + error.message);
      console.warn("supaLoadMessages error:", error.message);
      return [];
    }

    _diag("supaLoadMessages: " + (data ? data.length : 0) + " messages chargés");

    const messages = (data || []).map(function(r) {
      if (r.profiles && r.from_id && typeof _profileCache !== "undefined") {
        _profileCache.set(r.from_id, { username: r.profiles.username || "Passionné", emoji: r.profiles.emoji || "✨", color: r.profiles.color || "#8b5cf6" });
      }

      var contentData = _messageContentData(r.content);
      var contentText = contentData ? (typeof contentData.text === "string" ? contentData.text : (r.content || "")) : "[Message invalide]";

      var msg = {
        id: r.id,
        from: r.from_id === MY_UID ? "me" : r.from_id,
        fromName: (r.profiles && r.profiles.username) ? r.profiles.username : "Passionné",
        fromEmoji: (r.profiles && r.profiles.emoji) ? r.profiles.emoji : "✨",
        text: contentText,
        at: supaTs(r.created_at) + _fractionMicrosecondes(r.created_at),
      };

      // Messages de contrôle (réaction / suppression) : pas de bulle, on les marque.
      if (contentData && (contentData.type === "react" || contentData.type === "del")) {
        msg._ctrl = contentData;
      } else if (contentData) {
        // Traiter content JSON — décodage partagé avec renderConvFpThread (app-04)
        applyMsgContentData(msg, r.content);
        _diag("supaLoadMessages: contenu média appliqué - " + contentData.type);
      }

      return msg;
    });

    // S'assurer que les messages sont triés par timestamp
    messages.sort(function(a, b) { return (a.at || 0) - (b.at || 0); });

    // Rejoue les événements de contrôle (réactions / suppressions) dans l'ordre,
    // puis les exclut du fil (ils ne doivent pas s'afficher comme des bulles).
    var ctrls = messages.filter(function(m){ return m._ctrl; });
    var clean = messages.filter(function(m){ return !m._ctrl; });
    // ⚠️ UN RETRAIT « POUR TOUS » DOIT ATTEINDRE LA COPIE LOCALE (2026-11-03).
    // Rejouer le `del` sur la liste lue ici ne suffisait pas : la fusion à
    // l'ouverture (`_fusionnerMessagesServeur`, app-04) GARDE tout message
    // local que le serveur ne rend plus — et c'est le cas ordinaire, puisque
    // `_deleteMsgForAll` supprime aussi la LIGNE de la cible. Un retrait manqué
    // en temps réel (hors ligne, socket au repos, contrôle v2 laissé au rejeu)
    // ne quittait donc jamais l'appareil. On remet à la fusion chaque retrait
    // dont la cible n'est pas gardée ici, avec l'expéditeur DE LA LIGNE : elle
    // ne retire une copie locale que si son auteur est cet expéditeur
    // (`_ctrlSuppressionAutorisee`). Un retrait refusé sur une cible que le
    // serveur rend encore n'est pas remis : la version serveur fait foi.
    var retraitsPourTous = [];
    if (ctrls.length) {
      var byId = {}; clean.forEach(function(m){ byId[m.id] = m; });
      // ⚠️ `m.from` est l'EXPÉDITEUR DE LA LIGNE (`from_id`, que la RLS d'INSERT
      // impose égal à `auth.uid()`), jamais un champ du JSON : c'est lui seul
      // qui décide de ce que le contrôle a le droit de toucher (voir
      // `_ctrlSuppressionAutorisee`, `_ctrlReactionAttribuee`).
      ctrls.forEach(function(m){
        var ev = m._ctrl;
        if (ev.type === "del") {
          var i = clean.findIndex(function(x){ return x.id === ev.target; });
          // Une cible inconnue (jamais lue, ou au-delà de la borne de lecture)
          // n'est pas mise en attente : rien ne la rejouerait à son arrivée.
          if (i >= 0 && _ctrlSuppressionAutorisee(clean[i], m.from)) {
            delete byId[ev.target]; clean.splice(i,1);
            retraitsPourTous.push({ target: ev.target, from: m.from });
          } else if (i < 0 && ev.target) {
            // Cible absente de cette lecture (ligne supprimée, ou au-delà de la
            // borne) : la fusion jugera la copie locale, si l'appareil en a une.
            retraitsPourTous.push({ target: String(ev.target), from: m.from });
          }
        }
        else if (ev.type === "react" && ev.target) {
          // Second point d'écriture des réactions : le REJEU au chargement.
          // Il doit filtrer comme le temps réel, sinon la charge hostile entre
          // par cette porte-ci — et la persistance la garde.
          var _k = (typeof _reactionKeySure === "function") ? _reactionKeySure(ev.emoji) : ev.emoji;
          var tm = _k ? byId[ev.target] : null;
          // Le total est le nombre de PERSONNES qui ont cette réaction : un
          // « add » répété ne gonfle rien, un « remove » n'efface que la sienne.
          if (tm && _ctrlReactionAttribuee(tm, _k, ev.op, m.from)) {
            tm.reactions = tm.reactions || {};
            var _n = tm.reactBy[_k] ? tm.reactBy[_k].length : 0;
            if (_n > 0) tm.reactions[_k] = _n; else delete tm.reactions[_k];
          }
        }
      });
    }
    _diag("supaLoadMessages: ✅ " + clean.length + " messages traités");
    // Propriété NON énumérable : les autres lecteurs du tableau ne la voient pas.
    try { Object.defineProperty(clean, "_retraitsPourTous", { value: retraitsPourTous }); } catch (e) {}
    return clean;
  } catch(e) {
    _diag("supaLoadMessages: EXCEPTION - " + e.message);
    console.error("supaLoadMessages exception:", e);
    return [];
  }
}

// ───────── Accusés de lecture réels (table conv_reads) ─────────
// Marque la conversation comme lue par MOI (upsert de mon last_read_at).
//
// ⚠️ LE VERDICT DE L'UPSERT SE LIT, ET UN REFUS D'APPARTENANCE SE RÉPARE
// (revue indépendante 10b, risque résiduel R6 de l'audit du 2026-11-02).
// `migration_audit_2026-11-02_oracles_et_privileges.sql` ajoute
// `is_conv_member(conv_id, auth.uid())` aux policies INSERT et UPDATE de
// `conv_reads`. Or une conversation historique peut manquer de la ligne
// `conv_members` de l'un de ses participants (19 sur 20 le 2026-09-10) : son
// accusé ✓✓ serait refusé — et EN SILENCE, puisque le SDK ne lève pas sur un
// refus RLS et que l'ancien `await` ne lisait pas `{ error }` — jusqu'au
// premier message, dont l'envoi répare l'appartenance.
// Sur un refus (42501 ou HTTP 403, JAMAIS 401 : un jeton absent ou expiré ne
// se répare pas en ajoutant un membre), on passe par la MÊME réparation que
// l'envoi d'un message (`_reparerAppartenanceConv`, app-04 : une seule
// tentative par conversation et par session, mémo `_convReparationTentee`
// partagé avec l'envoi), puis on retente l'upsert UNE fois. Encore refusé :
// on le trace, et on s'arrête — ni boucle, ni rafale. Une panne réseau
// (`estEchecReseau`, seule autorité) n'a rien à réparer et ne consomme pas la
// tentative : l'accusé repartira à la prochaine ouverture.
//
// ⚠️ ON NE S'INSCRIT JAMAIS DANS UNE CONVERSATION OÙ L'ON N'EST PAS. La
// réparation n'est tentée que pour une conversation 1-à-1 de MA liste locale,
// avec un pair connu : ni un groupe (un groupe d'activité que j'ai QUITTÉ,
// `supaLeaveEventConversation`, garde sa trace locale — m'y réinscrire
// défairait le départ), ni un fil de démonstration, ni un identifiant que je
// ne connais pas.
function _accuseLectureReparable(convId, moi) {
  try {
    if (typeof _reparerAppartenanceConv !== "function" || typeof getConversations !== "function") return false;
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    if (!c || c.isGroup || String(c.id).indexOf("evgrp_") === 0) return false;
    if (!c.userId || c.userId === moi) return false;
    if (typeof SEED_CONVERSATIONS !== "undefined" && SEED_CONVERSATIONS.some(function (s) { return s && s.id === c.id; })) return false;
    return true;
  } catch (e) { return false; }
}

// conv_reads_budget_reprise_v1 : une dernière lecture par conversation, sans
// rejouer sous le compte suivant et sans dater la reprise comme une lecture neuve.
var CONV_READS_BUDGET_REPRISE = "conv_reads_budget_reprise_v1";
function _rtLectureBudgetTrace(message) {
  try { if (typeof diagLog === "function") diagLog(message); } catch (e) {}
}
function _rtLectureBudgetDelai(erreur) {
  if (!erreur || String(erreur.code || "") !== "P0001") return 0;
  try {
    var d = JSON.parse(erreur.details || "null");
    var ms = Number(d && d.reessai_ms);
    return d && d.budget === "realtime" && Number.isFinite(ms) && ms >= 1000 && ms <= 86400000
      ? Math.ceil(ms) : 0;
  } catch (e) { return 0; }
}
function _rtLectureBudgetFile() {
  if (!window._rtLecturesBudget) window._rtLecturesBudget = Object.create(null);
  var file = window._rtLecturesBudget;
  Object.keys(file).forEach(function (id) {
    if (file[id].compte !== MY_UID) {
      if (file[id].timer != null) clearTimeout(file[id].timer);
      delete file[id];
    }
  });
  return file;
}
function _rtLectureBudgetArmer(entree, delai) {
  if (entree.timer != null) clearTimeout(entree.timer);
  entree.timer = setTimeout(function () {
    var file = _rtLectureBudgetFile();
    if (file[entree.convId] !== entree || MY_UID !== entree.compte) return;
    entree.timer = null;
    if (!_compteAuthReel() || !window._supaReal || _identiteDivergeDeLaSession(entree.compte)) {
      delete file[entree.convId];
      return;
    }
    entree.essais++;
    supaMarkRead(entree.convId, entree);
  }, delai);
}
function _rtLectureBudgetReporter(convId, compte, instant, erreur) {
  var delai = _rtLectureBudgetDelai(erreur);
  if (!delai) return false;
  var file = _rtLectureBudgetFile();
  if (MY_UID !== compte) return true;
  var entree = file[convId];
  if (!entree) {
    if (Object.keys(file).length >= 64) { _rtLectureBudgetTrace("conv_reads budget : file pleine"); return true; }
    entree = file[convId] = { convId: convId, compte: compte, instant: instant, essais: 0, timer: null, prochain: 0 };
  }
  if (instant > entree.instant) entree.instant = instant;
  entree.prochain = Math.max(entree.prochain, Date.now() + delai);
  if (entree.essais >= 4) {
    entree.epuise = true;
    _rtLectureBudgetTrace("conv_reads budget : reprise epuisee");
    return true;
  }
  _rtLectureBudgetTrace("conv_reads budget : lecture differee");
  _rtLectureBudgetArmer(entree, Math.max(1000, entree.prochain - Date.now()));
  return true;
}
function _rtLectureBudgetFin(convId, compte, instant, succes) {
  var file = _rtLectureBudgetFile(), entree = file[convId];
  if (!entree || entree.compte !== compte) return;
  if (entree.instant > instant) {
    if (succes) { entree.essais = 0; entree.epuise = false; _rtLectureBudgetArmer(entree, 1000); }
    else if (entree.timer == null) {
      // Une panne de la requête en vol ne doit pas laisser une file sans
      // minuteur qui absorberait toutes les prochaines lectures.
      entree.epuise = true; entree.prochain = Date.now();
    }
    return;
  }
  if (entree.timer != null) clearTimeout(entree.timer);
  delete file[convId];
}
async function supaMarkRead(convId) {
  // Trace SANS donnée personnelle : ni identifiant de conversation, ni compte,
  // ni contenu — un code d'erreur et une étape.
  var tracer = function (m) { try { if (typeof diagLog === "function") diagLog(m); } catch (e) {} };
  try {
    // Même famille que `profiles` et `user_state` (#367) : `reads_insert_own`
    // exige `auth.uid()`, donc un accusé de lecture posé sous le placeholder
    // d'un visiteur est refusé (13 × 401, 0 compte). Un visiteur n'a de toute
    // façon aucune conversation à marquer comme lue.
    if (typeof supa === "undefined" || !supa || !_compteAuthReel() || !window._supaReal || !convId) return;
    // LOT-43 (MSG-C22) : un brouillon n'existe pas encore en base — rien à marquer.
    if (typeof _convBrouillon === "function" && _convBrouillon(convId)) return;
    // Identité prouvée divergente : la ligne serait refusée (`reads_upsert`
    // exige `user_id = auth.uid()`). On le TRACE au lieu de le taire — sans
    // trace, une divergence d'identité est indiscernable d'un calme plat.
    if (_identiteDivergeDeLaSession(MY_UID)) {
      tracer("conv_reads: identite locale != session");
      return;
    }
    // L'identité est CAPTURÉE : la reprise après réparation ne part que sous le
    // compte qui a ouvert la conversation (même règle qu'ASTRA-21 à l'envoi).
    var moi = MY_UID;
    var reprise = arguments[1], fileBudget = _rtLectureBudgetFile(), attenteBudget = fileBudget[convId];
    if (reprise && reprise !== attenteBudget) return;
    if (!reprise && attenteBudget) {
      attenteBudget.instant = new Date().toISOString();
      if (!attenteBudget.epuise || Date.now() < attenteBudget.prochain) return;
      attenteBudget.essais = 0; attenteBudget.epuise = false;
    }
    var instantLecture = attenteBudget ? attenteBudget.instant : new Date().toISOString();
    var poser = function () {
      return supa.from("conv_reads").upsert(
        { conv_id: convId, user_id: moi, last_read_at: instantLecture },
        { onConflict: "conv_id,user_id" }
      );
    };
    var r = await poser();
    if (!r || !r.error) { _rtLectureBudgetFin(convId, moi, instantLecture, true); return; }
    if (_rtLectureBudgetReporter(convId, moi, instantLecture, r.error)) return;
    _rtLectureBudgetFin(convId, moi, instantLecture, false);
    // Panne réseau : rien à réparer, rien à marquer.
    if (typeof estEchecReseau === "function" && estEchecReseau(r.error)) return;
    var code = String((r.error && r.error.code) || "");
    var st = Number(r.status || 0);
    if (st === 401 || !(st === 403 || code === "42501")) {
      tracer("conv_reads echec " + (code || st || "?"));
      return;
    }
    if (MY_UID !== moi) return; // compte changé pendant l'attente : rien sous l'ancien
    if (!_accuseLectureReparable(convId, moi)) {
      tracer("conv_reads refus " + (code || st) + " : conversation hors reparation");
      return;
    }
    if (window._convReparationTentee && window._convReparationTentee[convId]) {
      tracer("conv_reads refus " + (code || st) + " : reparation deja tentee");
      return;
    }
    var repare = await _reparerAppartenanceConv(convId);
    if (!repare) { tracer("conv_reads refus " + (code || st) + " : appartenance non reparee"); return; }
    if (MY_UID !== moi) return;
    var r2 = await poser();
    if (r2 && r2.error) {
      if (_rtLectureBudgetReporter(convId, moi, instantLecture, r2.error)) return;
      tracer("conv_reads refus apres reparation " + (String(r2.error.code || "") || r2.status || "?"));
    } else _rtLectureBudgetFin(convId, moi, instantLecture, true);
  } catch (e) {
    if (typeof moi !== "undefined" && typeof instantLecture !== "undefined") _rtLectureBudgetFin(convId, moi, instantLecture, false);
    // Une exception n'est pas un refus : soit le réseau (un fetch avorté peut
    // lever), soit un défaut de code — et celui-là se TRACE : un catch muet a
    // déjà caché une ReferenceError six jours (diagLog).
    if (!(typeof estEchecReseau === "function" && estEchecReseau(e))) tracer("conv_reads exception " + String((e && e.name) || "?"));
  }
}

// Charge l'instant de lecture des AUTRES membres → c._otherReadAt (le plus récent).
// Sert à afficher un ✓✓ fiable sur mes messages (lus si envoyés avant cet instant).
async function supaLoadOtherRead(convId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal || !convId) return;
    const { data } = await supa.from("conv_reads").select("user_id,last_read_at").eq("conv_id", convId).neq("user_id", MY_UID);
    if (!data || !data.length) return;
    var maxAt = 0;
    data.forEach(function(r){ var t = supaTs(r.last_read_at); if (t > maxAt) maxAt = t; });
    var c = getConversations().find(function(x){ return x.id === convId; });
    if (c && maxAt) {
      c._otherReadAt = maxAt; c._otherRead = true;
      if (window._openedConvId === convId) {
        try { var fp = document.getElementById("conv-fullpage"); _rerendreFilSansArracher(c, fp ? fp.getAttribute("data-display-name") : (c.userName||"")); } catch(e) {}
      }
    }
  } catch(e) {}
}

// La liste des conversations depuis le serveur, fusionnée avec le local :
// au démarrage (`supaInit`) et au réveil du socket (`_rtReveiller`) — un
// message reçu pendant le repos remonte ainsi avec sa pastille non-lu.
// `opts.fusion` (réveil du socket) : l'entrée serveur ne porte que le dernier
// message et aucun champ local ; on la FUSIONNE dans l'entrée locale existante
// (messages unis par identifiant, brouillon, réaction, statuts d'envoi,
// accusés, page affichée conservés) au lieu de la remplacer. Au démarrage
// (sans `fusion`), le remplacement d'avant est conservé à l'identique.
async function _rafraichirConversationsServeur(opts) {
  const fusion = !!(opts && opts.fusion);
  // Ce que j'ai supprimé ici ne revient pas du serveur (MSG-06).
  const supaConvsBrutes = (typeof _filtrerConvsServeur === "function") ? _filtrerConvsServeur(await supaLoadMyConversations()) : await supaLoadMyConversations();
  const supaConvs = fusion ? _fusionnerConvsServeurDansLocal(supaConvsBrutes) : supaConvsBrutes;
  if (supaConvs && supaConvs.length) {
    const localConvs = getConversations();
    const supaConvIds = new Set(supaConvs.map(c => c.id));
    const localOnly = localConvs.filter(c => !supaConvIds.has(c.id) && !SEED_CONVERSATIONS.find(s => s.id === c.id));
    // ⚠️ UNE PIÈCE JOINTE EN ATTENTE N'EXISTE QUE DANS LA COPIE LOCALE (2026-11-07,
    // revue audit-passio). Sans `fusion`, une conversation connue du serveur est
    // REMPLACÉE par la sienne, dont `messages` ne porte que le dernier message
    // (`supaLoadMyConversations`) : la bulle « envoi… » ou « réessayer » d'un média
    // pas encore déposé disparaissait au démarrage avec sa copie, et la file des
    // dépôts (`passio_pj_outbox_v1`, qui ne porte que des identifiants) ne trouvait
    // plus rien à envoyer. Mesuré : 0 dépôt, 0 insertion, aucune trace — et un dépôt
    // en vol à ce moment voyait son objet RETIRÉ. On reporte donc sur l'objet serveur
    // MES bulles de pièce jointe pas encore envoyées (même objet, rien n'est copié).
    supaConvs.forEach(function (sc) {
      const lc = localConvs.find(function (x) { return x && x.id === sc.id; });
      // Une conversation NOUVELLE pas encore ouverte garde sa pastille : le
      // serveur la compte 0 tant qu'elle n'a aucun message (signalerNouvelleConversation).
      // Lue depuis un AUTRE appareil (accusé `conv_reads` postérieur à la marque,
      // une minute de marge d'horloge) : la marque tombe, le compte serveur fait foi.
      if (lc && lc._nouvelle && sc._convLuA && sc._convLuA >= (lc._nouvelleAt || 0) - 60000) {
        delete lc._nouvelle; delete lc._nouvelleAt; delete sc._nouvelle; delete sc._nouvelleAt;
      } else if (lc && lc._nouvelle && window._openedConvId !== sc.id) {
        sc._nouvelle = true; sc._nouvelleAt = lc._nouvelleAt; sc.unread = Math.max(1, sc.unread || 0);
      }
      if (!lc || !Array.isArray(lc.messages)) return;
      // ⚠️ ET MES BULLES TEXTE AUSSI, ET LE BROUILLON (ETAT-07, 2026-11-10). Le filtre
      // portait `m.pj` : une bulle texte « envoi… » ou « réessayer » (refus, session
      // morte, onze essais) disparaissait au démarrage, comme le brouillon tapé dans la
      // conversation — alors que l'écran avait promis « le message reste, marqué échec ».
      if (lc.draft && !sc.draft) sc.draft = lc.draft;
      // LOT-4 (audit UX/UI du 2026-11-10, MSG-C01) : épingle, archive, sourdine,
      // fond, description et photo de groupe n'existent QUE dans la copie locale —
      // l'entrée serveur ne les porte pas. Ils s'effaçaient à chaque démarrage (la
      // conversation archivée revenait dans la liste). On les reporte comme le
      // brouillon. Coupure le temps d'une version : localStorage.passio_conv_prefs_boot="0".
      if (_reporterReglagesConvActif()) {
        CHAMPS_LOCAUX_CONV.forEach(function (k) {
          if (lc[k] !== undefined && lc[k] !== null && (sc[k] === undefined || sc[k] === null)) sc[k] = lc[k];
        });
      }
      const enAttente = lc.messages.filter(function (m) { return m && m.from === "me" && (m.status === "sending" || m.status === "failed"); });
      if (!enAttente.length) return;
      const connus = new Set((sc.messages || []).map(function (m) { return m && m.id; }));
      sc.messages = (sc.messages || []).concat(enAttente.filter(function (m) { return !connus.has(m.id); }))
        .sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    });
    conversationsState = deduplicateConversations([...supaConvs, ...localOnly]);
  } else {
    conversationsState = deduplicateConversations(getConversations());
  }
  _primeProfileCache(conversationsState); // pré-remplir cache → 0 requête lors de la réception
  saveConversations();
  window._convNetLoaded = true; // fin du squelette de la liste de conversations
  window._convChargementLent = false; // LOT-20 (MSG-C32) : la lecture est revenue
  try { renderMessages(); } catch(e) {}
}

// Champs d'une conversation tenus par CET appareil seul (aucune colonne serveur).
var CHAMPS_LOCAUX_CONV = ["pinned", "archived", "_muted", "muted", "bg", "groupDesc", "groupPhoto", "groupPassions", "createdBy"];
function _reporterReglagesConvActif() {
  try { return localStorage.getItem("passio_conv_prefs_boot") !== "0"; } catch (e) { return true; }
}

// Pour chaque conversation serveur déjà connue localement : l'objet LOCAL est
// gardé (même référence : l'écran et `_rattraperConversationOuverte` la
// tiennent), enrichi des champs serveur (identité, membres, `lastAt`,
// `unread`) et de ses messages inconnus localement. La conversation OUVERTE
// garde `unread = 0` : ce qu'on regarde n'est pas « non lu ».
function _fusionnerConvsServeurDansLocal(supaConvs) {
  if (!Array.isArray(supaConvs)) return supaConvs;
  const locales = getConversations();
  return supaConvs.map(function (sc) {
    const lc = locales.find(function (x) { return x && x.id === sc.id; });
    if (!lc) return sc;
    const connus = new Set((lc.messages || []).map(function (m) { return m && m.id; }).filter(Boolean));
    (sc.messages || []).forEach(function (m) { if (m && m.id && !connus.has(m.id)) { lc.messages = lc.messages || []; lc.messages.push(m); } });
    if (lc.messages) lc.messages.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    Object.keys(sc).forEach(function (k) {
      if (k === "messages" || k === "draft" || k === "_otherReadAt" || k === "_otherRead" || k === "_convPage" || k === "_nouvelle" || k === "_nouvelleAt") return;
      lc[k] = sc[k];
    });
    if (window._openedConvId === lc.id) lc.unread = 0;
    return lc;
  });
}

// ⚠️ LECTURES « DE MOI » RÉSERVÉES À UN COMPTE (2026-10-11) — conversations,
// notifications, blocages, stories vues, abonnements. Chacune filtre sur
// `MY_UID` ; pour un visiteur c'est le `u_<aléatoire>` de `getMyUserId()`, qui
// n'existe dans aucune table : la réponse est un 200 vide, à chaque démarrage.
// Mesuré sur les journaux de production (24 h) : 15 491 requêtes REST sur
// 21 294 venues des bancs (73 %) étaient ces lectures de visiteur, ~12 par
// visite. Même autorité que les écritures et le temps réel (`_compteAuthReel`,
// forme d'un uuid Supabase) ; chaque lecteur rend la valeur qu'il rendait déjà
// sur un résultat vide, donc aucun appelant ne voit la différence.
async function supaLoadMyConversations() {
  if (!_compteAuthReel()) return [];
  try {
    // ⚠️ B06-N1 (revérification du 2026-11-20) : UNE LIGNE INVALIDE NE VIDE PAS LA
    // LISTE. Ce `try` enveloppe toute la fonction : une seule ligne de forme
    // inattendue (nulle, sans `conv_id`, `content` non textuel, conversation sans
    // `id`) qui levait dans un `forEach` ou dans le `map` final rendait `[]` —
    // toutes les conversations disparaissaient d'un appareil neuf. Les lignes
    // sont donc filtrées à l'entrée (`_lignesConv`), et chaque conversation est
    // construite sous son propre `try` (dans le `map` ci-dessous) : une conversation
    // illisible est écartée et tracée, les autres restent.
    const { data: membershipsBrutes } = await supa.from("conv_members").select("conv_id").eq("user_id", MY_UID);
    const memberships = (Array.isArray(membershipsBrutes) ? membershipsBrutes : []).filter(_ligneConvValide);
    if (!memberships.length) return [];
    const convIds = [...new Set(memberships.map(m => m.conv_id))];
    const { data: convsBrutes } = await supa.from("conversations").select("*").in("id", convIds);
    if (!Array.isArray(convsBrutes)) return [];
    const convs = convsBrutes.filter(function (c) { return c && typeof c === "object" && c.id != null && c.id !== ""; });

    // 2 requêtes TOTAL (au lieu de 2 PAR conversation : 60 requêtes au boot pour
    // 30 convs). Les messages récents de toutes les convs partent en un seul
    // .in() puis sont regroupés par conv_id — l'ancien code indexait par POSITION
    // (lastMsgsAll[i] ↔ convs[i]) alors que PostgREST ne garantit pas l'ordre de
    // `.in()` → l'aperçu pouvait être rattaché à la MAUVAISE conversation.
    const [msgsRes, membersRes, readsRes] = await Promise.all([
      supa.from("conv_messages")
        .select("id,conv_id,from_id,content,created_at,profiles(username,emoji,color,avatar_url)")
        .in("conv_id", convIds).order("created_at", { ascending: false })
        .limit(Math.min(500, Math.max(150, convIds.length * 10))),
      supa.from("conv_members")
        .select("conv_id,user_id,profiles(username,emoji,color,avatar_url)").in("conv_id", convIds),
      // ⚠️ MES ACCUSÉS DE LECTURE (2026-09-09). Sans eux cette fonction rendait
      // `unread: 0` pour TOUTE conversation venue du serveur, et son résultat
      // REMPLACE l'entrée locale au boot (cf. supaInit) : un message reçu
      // application fermée n'avait donc ni cloche ni pastille au retour — il
      // fallait le trouver à l'œil dans la liste. Le compteur se recalcule ici
      // depuis `conv_reads`, la même source que le ✓✓ de `supaLoadOtherRead`.
      supa.from("conv_reads").select("conv_id,last_read_at").eq("user_id", MY_UID).in("conv_id", convIds),
    ]);
    // ⚠️ UNE SOUS-LECTURE EN ÉCHEC NE FABRIQUE PAS D'ENTRÉES (contre-revue du
    // 2026-11-20). Messages, membres ou accusés illisibles donnaient des
    // conversations sans aperçu, à 0 non-lu (ou tout non-lu), au partenaire mal
    // résolu — qui REMPLAÇAIENT la copie locale au démarrage et l'écrasaient au
    // réveil. La lecture serveur est alors abandonnée : `[]` = garder le local
    // (`_rafraichirConversationsServeur`), le prochain réveil retente.
    const sousLectureEnEchec = [msgsRes, membersRes, readsRes].some(function (res) {
      return !res || !!res.error;
    });
    if (sousLectureEnEchec) {
      try { if (typeof diagLog === "function") diagLog("conv_liste_sous_lecture_echec : liste locale conservee"); } catch (_e) {}
      return [];
    }
    const lignesMsgs = _lignesConv(msgsRes).filter(function (m) { return m.content == null || typeof m.content === "string"; });
    const lignesMembres = _lignesConv(membersRes);
    if (typeof _memoriserProfilsMembres === "function") _memoriserProfilsMembres(lignesMembres);
    const luJusquA = {};
    _lignesConv(readsRes).forEach(r => { luJusquA[r.conv_id] = supaTs(r.last_read_at) || 0; });
    // Messages d'AUTRES membres postérieurs à ma dernière lecture. Une
    // conversation jamais ouverte n'a aucune ligne `conv_reads` : tout ce qui
    // vient d'un autre y est non lu, ce qui est exactement le cas vécu.
    const nonLusParConv = {};
    lignesMsgs.forEach(m => {
      if (!m || m.from_id === MY_UID) return;
      if (typeof m.content === "string" && m.content.charAt(0) === "{") {
        // Les messages de CONTRÔLE (réaction, suppression) ne sont pas des
        // messages : les compter ferait clignoter une pastille sans bulle.
        try { var _t = JSON.parse(m.content).type; if (_t === "react" || _t === "del") return; } catch (e) {}
      }
      if (supaTs(m.created_at) > (luJusquA[m.conv_id] || 0)) {
        nonLusParConv[m.conv_id] = (nonLusParConv[m.conv_id] || 0) + 1;
      }
    });
    const msgsByConv = {};
    lignesMsgs.forEach(m => {
      const arr = msgsByConv[m.conv_id] || (msgsByConv[m.conv_id] = []);
      if (arr.length < 5) arr.push(m); // déjà trié récent→ancien par la requête
    });
    const membersByConv = {};
    lignesMembres.forEach(m => {
      (membersByConv[m.conv_id] || (membersByConv[m.conv_id] = [])).push(m);
    });

    const result = convs.map((c) => { try {
      // Premier message NON de contrôle (on saute les événements react/del qui ne
      // doivent pas servir d'aperçu de conversation).
      const _recent = msgsByConv[c.id] || [];
      const last = _recent.find(function(mm){
        if (!mm || typeof mm.content !== "string" || mm.content.charAt(0) !== "{") return true;
        try { var t = JSON.parse(mm.content).type; return t !== "react" && t !== "del"; } catch(e) { return true; }
      }) || _recent[0];
      const members = membersByConv[c.id] || [];
      // Identifier le partenaire de façon robuste. L'embed `profiles` peut être
      // null (pas de FK résolue) et la ligne conv_members de l'autre peut manquer
      // (insert refusé un temps par la RLS) → on retombe alors sur l'expéditeur du
      // dernier message puis sur le créateur de la conv. Sans ça, userId reste ""
      // → la conv n'est PAS dédupliquée (doublons « Passionné ») et la photo manque.
      let other = members.find(m => m.user_id !== MY_UID);
      let otherId = (other && other.user_id)
        || (last && last.from_id && last.from_id !== MY_UID ? last.from_id : null)
        || (c.created_by && c.created_by !== MY_UID ? c.created_by : null)
        || "";
      // Profil du partenaire : embed members, sinon embed du dernier message.
      const otherProf = (other && other.profiles)
        || (last && last.from_id === otherId ? last.profiles : null)
        || null;
      if (otherId && otherProf && typeof cacheRemoteProfile === "function") {
        try { cacheRemoteProfile({ id: otherId, username: otherProf.username, emoji: otherProf.emoji, color: otherProf.color, avatar_url: otherProf.avatar_url }); } catch(e) {}
      }
      let lastMsg = null;
      if (last) {
        lastMsg = { id: last.id, from: last.from_id === MY_UID ? "me" : last.from_id, fromName: last.profiles?.username || "Passionné", text: last.content, at: supaTs(last.created_at) };
        applyMsgContentData(lastMsg, last.content); // aperçu : "🎙 Message vocal" + sp (profil expéditeur)
      }
      // Le persona du dernier message reçu ne fournit qu'un DÉCOR (emoji, couleur,
      // déjà bornés par applyMsgContentData). Le NOM et la PHOTO sont ceux de la
      // ligne `profiles` de l'autre membre — jamais de la charge utile (PRO-02).
      const lastSp = (last && last.from_id !== MY_UID && lastMsg && lastMsg.senderProfile) ? lastMsg.senderProfile : null;
      return {
        id: c.id, isGroup: c.is_group, groupName: c.group_name,
        createdBy: c.created_by || null, // LOT-4 (MSG-C08) : le rôle se tire du créateur
        groupDesc: c.description || null, // la description vit en base (conversations.description)
        passion: null,
        userId: otherId,
        userEmoji: lastSp?.e || otherProf?.emoji || "✨",
        userColor: lastSp?.c || otherProf?.color || "#8b5cf6",
        userName: otherProf?.username || "Passionné",
        userPhoto: otherProf?.avatar_url || null,
        userIds: members.map(m => m.user_id),
        lastAt: last ? supaTs(last.created_at) : supaTs(c.created_at),
        unread: nonLusParConv[c.id] || 0,
        _convLuA: luJusquA[c.id] || 0, // ma dernière lecture (tous appareils) : éteint une marque « nouvelle »
        messages: lastMsg ? [lastMsg] : [],
        fromSupabase: true,
      };
    } catch (eConv) {
      // Une conversation illisible est écartée, jamais toute la liste (B06-N1).
      try { if (typeof diagLog === "function") diagLog("conv_ligne_ecartee " + String(eConv && eConv.name || "Error")); } catch (_e) {}
      return null;
    } }).filter(Boolean);

    // Dédupliquer par userId (garder la conv la plus récente par paire). Quand
    // userId a pu être résolu, deux conversations Supabase entre les deux mêmes
    // comptes fusionnent en une seule entrée → plus de doublon dans la liste.
    const seenUsers = {};
    const deduped = [];
    for (const c of result.sort((a,b) => b.lastAt - a.lastAt)) {
      if (c.isGroup) { deduped.push(c); continue; }
      const key = c.userId || c.id;
      if (!seenUsers[key]) { seenUsers[key] = true; deduped.push(c); }
    }
    return deduped;
  } catch(e) {
    try { if (typeof diagLog === "function") diagLog("conv_liste_echec " + String(e && e.name || "Error")); } catch (_e) {}
    return [];
  }
}

// Une ligne serveur rattachée à une conversation : un objet avec un `conv_id`
// non vide. Tout le reste est écarté AVANT les regroupements (B06-N1).
// Placées APRÈS `supaLoadMyConversations` : le banc tests/unit/messagerie-forme
// découpe la source de cette fonction jusqu'au commentaire suivant.
function _ligneConvValide(l) {
  return !!l && typeof l === "object" && !Array.isArray(l) && l.conv_id != null && l.conv_id !== "";
}
function _lignesConv(res) {
  var data = res && !res.error ? res.data : null;
  return Array.isArray(data) ? data.filter(_ligneConvValide) : [];
}

// supaSubscribeMessages() remplacée par _supaConvSpecificChannel() — voir plus haut

// ---- NOTIFICATIONS ----
// LOT-19 (IRL-C63) : rend le VERDICT (vrai = ligne écrite) — les appelants qui
// l'ignorent ne changent pas ; « Prévenir les inscrits » compte les réussites.
async function supaInsertNotif(toUserId, kind, refId, content) {
  try {
    if (toUserId === MY_UID) return false;
    const prof = currentProfile();
    const safeName = (typeof escapeHtml === "function") ? escapeHtml(prof?.name || "Quelqu'un") : (prof?.name || "Quelqu'un");
    const fullText = `${safeName} ${content}`;
    const { error } = await supa.from("notifications").insert({
      id: "n_" + uid(), user_id: toUserId,
      kind, from_id: MY_UID, ref_id: refId,
      content: fullText,
      seen: false, created_at: new Date().toISOString(),
    });
    // Push Web → réveille le destinataire même app fermée (fire-and-forget).
    if (!error) _pousserPushNotif(toUserId, kind, fullText);
    return !error;
  } catch(e) { return false; }
}
// ⚠️ SRV-02 (2026-11-13) : UNE NOTIFICATION EST L'ÉCHO D'UNE ÉCRITURE ACCEPTÉE.
// La base exige désormais l'événement métier derrière chaque `like`, `comment`,
// `event_*` et `live_video` (`trg_notifications_preuve`, migration du 13/11) :
// « X a aimé ton post » sans j'aime réel est refusé. Une notification qui partait
// EN PARALLÈLE de son écriture arrivait donc avant elle, et se faisait refuser —
// une notification légitime perdue. On attend le verdict : `ecriture` est la
// promesse de l'écriture (vrai, `{ ok: true }` ou un identifiant = acceptée) ;
// refusée ou en échec, rien ne part. Le motif ci-dessous est le PREREQUIS-CLIENT
// de la migration : elle ne s'applique pas tant que le client servi ne le porte pas.
var NOTIF_APRES_ECRITURE = "notifications:apres-ecriture";
function notifierApresEcriture(ecriture, toUserId, kind, refId, content) {
  return Promise.resolve(ecriture).then(function (r) {
    var acceptee = r === true || (!!r && typeof r === "object" && r.ok === true) || (typeof r === "string" && r.length > 0);
    if (!acceptee || typeof supaInsertNotif !== "function") return false;
    return Promise.resolve(supaInsertNotif(toUserId, kind, refId, content)).then(function () { return true; });
  }).catch(function () { return false; });
}
// ⚠️ ASTRA-24 (2026-09-15) : LES MENTIONS SONT ÉCRITES PAR LE SERVEUR. Le client
// porte des IDENTIFIANTS (jamais des noms) à `notifier_mentions`, qui vérifie
// l'événement et les destinataires, écrit la ligne (origine serveur, texte
// dérivé) et rend un COMPTE. Puis la push part par `notify-call`, qui n'accepte
// une 'mention' que si sa ligne est d'origine serveur.
// TRANSITION : fonction absente (migration non appliquée, PGRST202) → RIEN
// d'autre — surtout pas l'écriture client d'avant, qui est ce qu'on ferme.
// Tracé, pour que ça se voie.
async function _mentionnerServeur(genre, refId, ids) {
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal || !MY_UID || !ids || !ids.length) return false;
    var res = await supa.rpc("notifier_mentions", { p_genre: genre, p_ref_id: refId, p_mentionnes: ids.slice(0, 20) });
    if (res && res.error) {
      var code = String(res.error.code || "");
      try { if (typeof diagLog === "function") diagLog((code === "PGRST202" ? "mentions_serveur_absente " : "mentions_serveur_refus ") + code + " " + String(res.error.message || "").slice(0, 80)); } catch (e) {}
      return false;
    }
    // Un compte, jamais la liste des écartés : on pousse vers ceux qu'on a
    // demandés, `notify-call` tranche (ligne serveur ou rien).
    ids.slice(0, 20).forEach(function (id) { _pousserPushNotif(id, "mention", ""); });
    return true;
  } catch (e) { return false; }
}
// Le PUSH seul, sans ligne `notifications` : pour les événements dont la ligne est
// écrite par le SERVEUR (abonnements, `follows_notifier` depuis le 2026-09-11) —
// une ligne de plus côté client ferait un doublon, mais le push, lui, ne part
// que d'ici. `texte` est déjà complet (« Camille a commencé à te suivre »).
function _pousserPushNotif(toUserId, kind, texte, eventId) {
  try {
    if (!toUserId || toUserId === MY_UID) return;
    supa.functions.invoke("notify-call", {
      body: { toUserId: toUserId, type: "notif", kind: kind, text: texte, emoji: _notifEmoji(kind), eventId }
    }).catch(() => {});
  } catch (e) {}
}
// ⚠️ LES INSCRITS D'UNE ACTIVITÉ SONT PRÉVENUS PAR LA BASE (village à 100, 2026-11-22,
// contrôle A3). Le navigateur de l'organisatrice écrivait UNE ligne par personne, en
// parallèle et sans réessai : `trg_rate_limit` (60/min par émetteur) en refusait tout
// ce qui dépassait 60 — mesuré deux fois sur le staging, 60 prévenus sur 99, 39 refus
// 400, et l'écran disait « inscrits prévenus ». `prevenir_inscrits_activite`
// (migration_prevenir_inscrits_serveur_2026-11-22.sql) écrit toutes les lignes,
// d'origine serveur, et rend un COMPTE. `cle` est tirée UNE fois par geste et
// réutilisée au réessai : la base en dérive les identifiants, un rejeu ne double rien.
// Rend `{ ok, destinataires, prevenues }`, `{ ok:false, absente:true }` (fonction pas
// encore en base, PGRST202 : l'appelant retombe sur l'ancien chemin) ou
// `{ ok:false, motif }`. Un seul réessai, sur une panne de RÉSEAU prouvée.
async function supaPrevenirInscrits(eventId, genre, cle, message) {
  if (typeof supa === "undefined" || !supa || !eventId || !cle) return { ok: false, motif: "sans_backend" };
  const params = { p_event_id: eventId, p_genre: genre, p_cle: cle, p_message: message || null };
  const reseau = (e) => typeof estEchecReseau === "function" && estEchecReseau(e);
  for (let essai = 0; essai < 2; essai++) {
    try {
      const res = await supa.rpc("prevenir_inscrits_activite", params);
      if (res && res.error) {
        const code = String(res.error.code || "");
        // ABSENTE seulement : PGRST202 est le verdict de PostgREST sur une fonction qu'il ne
        // connaît pas. (42883 peut venir de l'intérieur du corps : ce serait un refus.)
        if (code === "PGRST202") return { ok: false, absente: true };
        if (essai === 0 && reseau(res.error)) continue;
        try { if (typeof diagLog === "function") diagLog("prevenir_inscrits refus " + code + " " + String(res.error.message || "").slice(0, 80)); } catch (e) {}
        return { ok: false, motif: "refus_" + code };
      }
      const d = res && res.data;
      if (d && d.ok === true) return { ok: true, destinataires: Number(d.destinataires) || 0, prevenues: Number(d.prevenues) || 0 };
      return { ok: false, motif: String((d && d.motif) || "reponse_vide"), destinataires: d && d.destinataires != null ? Number(d.destinataires) || 0 : null };
    } catch (e) {
      if (essai === 0 && reseau(e)) continue;
      return { ok: false, motif: "exception" };
    }
  }
  return { ok: false, motif: "reseau" };
}
function _texteNotifDeMoi(content) {
  const prof = currentProfile();
  const safeName = (typeof escapeHtml === "function") ? escapeHtml(prof?.name || "Quelqu'un") : (prof?.name || "Quelqu'un");
  return safeName + " " + content;
}

// ---- TEMPS RÉEL — abonnements globaux ----
// ════════════════════════════════════════════════════════════════════════
// REALTIME v2 (scaling P0.1) — canaux PRIVÉS par conversation.
// Flag OFF par défaut : la prod reste sur le canal global (v1) tant que la
// migration_realtime_authorization.sql N'EST PAS appliquée + Realtime
// Authorization activé au dashboard. Passer à true UNIQUEMENT après ça + test
// 2 comptes (voir docs/SCALE_RUNBOOK.md P0.1). En v1 ce code est inerte.
// Realtime v2 (canaux privés par conversation) — OPT-IN (défaut OFF).
// ⚠️ Repassé OFF par défaut le 2026-06-15 : le test 2 comptes automatisé a
// révélé une COURSE pour les conversations créées PENDANT la session — B
// s'abonne au canal privé via le handler conv_members APRÈS que A ait pu
// diffuser le 1er message (broadcasts non rejoués) → 1er message perdu. v1
// (canal global) n'a pas ce problème. v2 reste activable par device pour les
// tests : localStorage.passio_realtime_v2 = "1". Correctif robuste prévu =
// topic privé PAR UTILISATEUR (`user:<uid>`, abonné une fois au boot, le
// trigger diffuse à chaque membre) → plus de course. Voir docs/SCALE_RUNBOOK.
window.PASSIO_REALTIME_V2 = (function(){
  if (typeof window.PASSIO_REALTIME_V2 === "boolean") return window.PASSIO_REALTIME_V2;
  try {
    var v = localStorage.getItem("passio_realtime_v2");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch(e){}
  return false; // défaut : v1 (fiable) pour tout le monde
})();

// Realtime v3 (DESIGN DÉFINITIF, scalable + sans course) — ACTIVÉ PAR DÉFAUT
// depuis le 2026-06-15 : un seul canal privé PAR UTILISATEUR (`user:<MY_UID>`),
// abonné une fois au boot. Le trigger SQL (migration_realtime_user_topic.sql,
// appliquée en prod) diffuse chaque message au topic perso de CHAQUE membre.
// Pas de course (topic stable), chaque client ne reçoit que ses messages.
// Validé par test 2 comptes (PASSIO_E2E_RT=v3, vert). Quand v3 est ON, il a
// priorité sur v2/v1. Soupape par device : localStorage.passio_realtime_v3="0"
// revenait à v1 (le canal global `postgres_changes`) ; ce canal n'existe plus
// depuis le 2026-11-09 (« 📴 ») et v1 lit ses messages sur `user:<moi>` comme
// v3. v2 reste accessible via passio_realtime_v2="1".
window.PASSIO_REALTIME_V3 = (function(){
  if (typeof window.PASSIO_REALTIME_V3 === "boolean") return window.PASSIO_REALTIME_V3;
  try {
    var v = localStorage.getItem("passio_realtime_v3");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch(e){}
  return true; // défaut : v3 (scalable) pour tout le monde
})();

// Traitement d'un message entrant (factorisé : utilisé par le canal global v1
// ET par les canaux privés v2). `r` = ligne conv_messages (payload.new ou
// payload.record selon la source).
// `opts.diffusionMembre` : `r` n'est PAS une ligne acceptée par le serveur mais
// la charge d'un broadcast que N'IMPORTE QUEL membre peut émettre (canal v2
// `conv:<id>`, voir `_subscribePrivateConv`) — son `from_id` n'est prouvé par
// personne, et aucun message de contrôle n'y est appliqué.
async function _handleIncomingConvMessage(r, opts) {
  if (!r || !r.conv_id) return;
  var _diffusionMembre = !!(opts && opts.diffusionMembre);
  if (r.from_id === MY_UID) return; // nos propres messages sont déjà dans l'UI (optimistic)
  if (typeof isBlocked === "function" && isBlocked(r.from_id)) return; // expéditeur bloqué (modération)
  // Diffusion TRONQUÉE (D10-01, contrat du lot base du 2026-11-20) : le serveur
  // ne recopie plus un long message entier à chaque membre ; la charge porte
  // `tronque: true` et l'`id`. On relit la ligne complète par l'API — jamais le
  // contenu tronqué affiché comme s'il était entier. Ancien format (sans
  // drapeau) : inchangé, le client part AVANT la migration.
  // ⚠️ SEULEMENT SUR `user:<moi>` (contre-revue du 2026-11-20) : aucun client ne
  // peut y émettre. Sur `conv:<id>`, tout membre émet : relire l'identifiant
  // qu'il désigne rendait authentique un ANCIEN contrôle (react, del) d'un autre
  // membre, et chaque charge forgée coûtait une lecture par abonné. Le serveur
  // n'y émet jamais de drapeau : une telle charge est jetée.
  if (_diffusionTronquee(r) && _diffusionMembre) {
    try { diagLog("msg_tronque_jete : drapeau sur un canal ou tout membre emet"); } catch (e) {}
    return;
  }
  if (_diffusionTronquee(r) && !(opts && opts.relu)) return _relireMessageTronque(r, opts);
  // Preuve de livraison cross-device : ce message vient d'un AUTRE appareil.
  try { window.tel && tel.recv("message", { convId: r.conv_id }); } catch (e) {}

  // Messages de contrôle (pas de bulle) : suppression « pour tous » et réactions.
  try {
    if (r.content && typeof r.content === "string" && r.content.charAt(0) === "{") {
      var _dd = _messageContentData(r.content);
      // ⚠️ CANAL v2 : UN CONTRÔLE DIFFUSÉ N'EST JAMAIS APPLIQUÉ (revue du
      // 2026-11-03). La règle « l'expéditeur est le `from_id` DE LA LIGNE » ne
      // tient que si la ligne vient du serveur (RLS d'INSERT : `from_id =
      // auth.uid()`). Sur `conv:<id>`, la policy `passio_rt_emettre` laisse
      // tout membre diffuser une charge arbitraire : un `from_id` forgé à
      // l'identifiant de l'auteur de la cible satisfaisait
      // `_ctrlSuppressionAutorisee` et `_ctrlReactionAttribuee` — l'effacement
      // « pour tous » du message d'autrui revenait par cette porte. Le contrôle
      // n'est ni appliqué ni peint en bulle ; le prochain `supaLoadMessages`
      // (lignes du serveur, `from_id` réel) le rejoue s'il existe vraiment.
      // Les messages ordinaires, eux, continuent de passer.
      if (_diffusionMembre && _dd && (_dd.type === "del" || _dd.type === "react")) {
        try { if (typeof diagLog === "function") diagLog("msg_ctrl_differe " + _dd.type + " : charge diffusee non prouvee, laissee au rejeu serveur"); } catch (e) {}
        return;
      }
      if (_dd && (_dd.type === "del" || _dd.type === "react") && _dd.target) {
        // Même règle que les accusés de lecture : l'identifiant exact d'abord.
        var _cvs = getConversations();
        var _cv = _cvs.find(function(x){ return x.id === r.conv_id; }) || _cvs.find(function(x){ return !x.isGroup && x.userId === r.from_id; });
        if (_cv && _cv.messages) {
          // ⚠️ L'expéditeur est `r.from_id` (la ligne, telle que le serveur l'a
          // acceptée), jamais un champ de `_dd` : voir `_ctrlSuppressionAutorisee`.
          var _cible = _cv.messages.find(function(x){ return x.id === _dd.target; });
          if (_dd.type === "del") {
            if (_cible && _ctrlSuppressionAutorisee(_cible, r.from_id)) {
              _cv.messages = _cv.messages.filter(function(x){ return x.id !== _dd.target; });
            } else if (_cible) {
              // Un membre qui tente d'effacer le message d'un autre : refusé, et tracé
              // sans identifiant (ni message, ni conversation, ni compte).
              try { if (typeof diagLog === "function") diagLog("msg_ctrl_refuse del : la cible n'est pas de l'expediteur"); } catch (e) {}
            }
          } else if (typeof _applyReactionEvent === "function") {
            // Attribuée à l'expéditeur de la ligne : un doublon ne compte pas, un
            // retrait n'efface que SA réaction. Le total ne bouge que si l'état
            // de cette personne a changé ; l'événement transmis est reconstruit
            // (cible, emoji, op), aucun autre champ de la charge ne passe.
            var _kr = (typeof _reactionKeySure === "function") ? _reactionKeySure(_dd.emoji) : "";
            if (_cible && _kr && _ctrlReactionAttribuee(_cible, _kr, _dd.op, r.from_id)) {
              _applyReactionEvent(_cv, { target: _dd.target, emoji: _kr, op: _dd.op === "remove" ? "remove" : "add" }); // applique la réaction de l'autre
            }
          }
          conversationsState = getConversations();
          saveConversations();
          try { if (window._openedConvId === (_cv.id) || window._openedConvId === r.conv_id) { var fp = document.getElementById("conv-fullpage"); _rerendreFilSansArracher(_cv, fp ? fp.getAttribute("data-display-name") : (_cv.userName||"")); } } catch(e) {}
          try { renderMessages(); } catch(e) {}
        }
        return;
      }
    }
  } catch(e) {}

  var convs = getConversations();
  var conv = convs.find(c => c.id === r.conv_id);
  // Un NOUVEAU message dans une conversation supprimée ici la fait réapparaître,
  // avec ce seul message : la pierre "conv" est levée, la marque "clr" garde
  // l'historique effacé (MSG-06).
  try {
    if (!conv && typeof convTombLoad === "function" && convTombHas(convTombLoad(), "conv", r.conv_id)) convTombRemove("conv", r.conv_id);
  } catch (e) {}

  // La déduplication (1 conv par paire) peut avoir fusionné CETTE conv_id dans une
  // autre entrée ayant le même partenaire → l'entrée locale a un id différent de
  // r.conv_id. Sans ce repli, le message entrant déclencherait une « nouvelle conv »
  // en double, voire serait perdu côté affichage. On route donc par partenaire.
  // ⚠️ JAMAIS POUR UNE CHARGE DIFFUSÉE v2 (revue du 2026-11-03) : son `from_id`
  // n'est prouvé par personne. Un membre de N'IMPORTE QUEL groupe y écrivait
  // `conv_id` au hasard et `from_id` = Léa : ce repli rangeait le message dans
  // MON fil privé avec Léa, signé Léa, et la fusion le gardait. Une charge v2 ne
  // va que dans SA conversation (le canal la lie, voir `_subscribePrivateConv`),
  // et n'en crée aucune.
  if (!conv && r.from_id && !_diffusionMembre) {
    conv = convs.find(c => !c.isGroup && c.userId === r.from_id);
  }

  if (!conv) {
    if (_diffusionMembre) return;
    // Nouvelle conv inconnue → vérifier membership Supabase puis créer localement
    try {
      const { data: membership } = await supa.from("conv_members")
        .select("conv_id").eq("conv_id", r.conv_id).eq("user_id", MY_UID).maybeSingle();
      if (!membership) return; // pas membre → ignorer
      const { data: convData } = await supa.from("conversations").select("*").eq("id", r.conv_id).maybeSingle();
      const { data: members } = await supa.from("conv_members")
        .select("user_id, profiles(username,emoji,color,avatar_url)").eq("conv_id", r.conv_id);
      if (typeof _memoriserProfilsMembres === "function") _memoriserProfilsMembres(members);
      const other = (members || []).find(m => m.user_id !== MY_UID);
      if (other?.profiles) {
        _profileCache.set(other.user_id, { username: other.profiles.username, emoji: other.profiles.emoji || "✨", color: other.profiles.color || "#8b5cf6", photoUrl: other.profiles.avatar_url || null });
        try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: other.user_id, username: other.profiles.username, emoji: other.profiles.emoji, color: other.profiles.color, avatar_url: other.profiles.avatar_url }); } catch(e) {}
      }
      conv = {
        id: r.conv_id, isGroup: convData?.is_group || false, groupName: convData?.group_name || null,
        passion: null, userId: other?.user_id || r.from_id,
        userEmoji: other?.profiles?.emoji || "✨", userColor: other?.profiles?.color || "#8b5cf6",
        userName: other?.profiles?.username || "Passionné",
        userPhoto: other?.profiles?.avatar_url || null,
        userIds: (members || []).map(m => m.user_id),
        lastAt: supaTs(r.created_at), unread: 0, messages: [], fromSupabase: true,
      };
      convs.unshift(conv);
      if (window.PASSIO_REALTIME_V2 && window._subscribePrivateConv) window._subscribePrivateConv(r.conv_id);
    } catch(e) { return; }
  }

  // Profil depuis cache (0 requête si déjà connu)
  const prof = await _fetchProfile(r.from_id);
  const msgAt = supaTs(r.created_at);
  const newMsg = { id: r.id, from: r.from_id, fromName: prof.username, fromEmoji: prof.emoji, text: r.content, at: msgAt };
  applyMsgContentData(newMsg, r.content); // décode gif/media/audio/doc/location (+ sp = profil expéditeur)

  // DM : le persona de l'expéditeur ne touche que le DÉCOR de l'en-tête (emoji,
  // couleur — bornés par applyMsgContentData). Le NOM et la PHOTO restent ceux de
  // la ligne `profiles` de `from_id` : la charge utile d'un message ne peut pas
  // renommer ni re-photographier la conversation (PRO-02, 2026-09-14).
  if (!conv.isGroup && newMsg.senderProfile) {
    if (newMsg.senderProfile.e) conv.userEmoji = newMsg.senderProfile.e;
    if (newMsg.senderProfile.c) conv.userColor = newMsg.senderProfile.c;
  }

  if (!conv.messages) conv.messages = [];
  if (conv.messages.find(m => m.id === r.id)) return; // déjà présent (dedup)
  conv.messages.push(newMsg);
  conv.messages.sort((a, b) => (a.at || 0) - (b.at || 0));
  conv.lastAt = msgAt;

  // Conv ouverte : soit l'id serveur, soit l'entrée locale fusionnée (id ≠ r.conv_id).
  const isConvOpen = window._openedConvId === r.conv_id || window._openedConvId === conv.id;
  if (isConvOpen) {
    // Je lis le message en direct → marque MA lecture côté serveur (accusés réels).
    try { if (typeof supaMarkRead === "function") supaMarkRead(conv.id); } catch(e) {}
    conversationsState = convs;
    saveConversations();
    try {
      const fp = document.getElementById("conv-fullpage");
      const displayName = fp ? fp.getAttribute("data-display-name") : (conv.userName || "");
      // LOT-4 (MSG-C55) : on ne ramène plus en bas quelqu'un qui relit l'historique.
      if (typeof _convMessageEntrant === "function") _convMessageEntrant(conv, displayName); else renderConvFpThread(conv, displayName);
    } catch(e) {}
    try { renderMessages(); } catch(e) {}
  } else {
    if (typeof compterMessageNonLu === "function") compterMessageNonLu(conv); else conv.unread = (conv.unread || 0) + 1;
    conversationsState = convs;
    saveConversations();
    // LOT-7 (MSG-C02) : en sourdine, le message est rangé (point non lu sur la
    // ligne) mais rien ne sonne ni ne s'ajoute à la cloche.
    const _sourdine = !!(conv._muted || conv.muted);
    if (!_sourdine) _playMsgSound();
    // Notif dans l'onglet 🔔 Notifications (+ badge cloche + titre onglet)
    if (!_sourdine) try {
      // Signature : pushNotification(text, emoji, fromId) — l'ancien appel
      // (sender, body, "✉️") mettait le corps dans l'emoji et rendait le pseudo
      // BRUT (innerHTML) comme texte. escapeHtml : pseudo contrôlé par l'expéditeur.
      var _msgSender = (prof && prof.username) ? prof.username : (conv.userName || "Quelqu'un");
      var _msgText = conv.isGroup
        ? "Nouveau message de <b>" + escapeHtml(_msgSender) + "</b> dans <b>" + escapeHtml(conv.groupName || "le groupe") + "</b>"
        : "<b>" + escapeHtml(_msgSender) + "</b> t'a envoyé un message";
      // ⚠️ MÊME IDENTIFIANT que la notification écrite en base par l'expéditeur
      // (`_notifierMessage`) : la seconde arrivée est ignorée, sinon la cloche
      // afficherait DEUX fois le même message. `kind`/`refId` lui donnent sa
      // cible — toucher la notification ouvre la conversation.
      pushNotification(_msgText, "✉️", r.from_id, {
        id: (typeof _idNotifMessage === "function") ? _idNotifMessage(r.id, MY_UID) : null,
        kind: "message", refId: conv.id,
      });
    } catch(e) {}
    try { renderMessages(); } catch(e) {}
  }
  try { renderMsgBadge(); } catch(e) {}
}
window._handleIncomingConvMessage = _handleIncomingConvMessage;

// ── Diffusion tronquée d'un message (D10-01, client prêt AVANT la migration) ──
// Contrat proposé au lot base : la charge diffusée porte `tronque: true` et l'`id`
// du message (dans `record`, ou au niveau de la charge), sur `user:<membre>`
// SEULEMENT — sur `conv:<id>`, où tout membre émet, la charge est jetée
// (contre-revue du 2026-11-20). Le client relit `conv_messages`
// par identifiant, sous SA règle de lecture (membre de la conversation), puis
// traite la ligne SERVEUR comme un message reçu : son `from_id` est prouvé.
// Bornes :
//   · une relecture par identifiant à la fois, et jamais deux fois le même ;
//   · au plus MSG_RELECTURE_MAX_MIN relectures par minute, et
//     MSG_RELECTURE_MAX_MIN_CONV par conversation (au-delà : pas de bulle, mais
//     la pastille non lue ; le prochain chargement apporte le contenu) ;
//   · une ligne d'une AUTRE conversation que celle annoncée est jetée ;
//   · un échec est retenté UNE fois, après MSG_RELECTURE_RETRY_MS — puis
//     abandonné (jamais le contenu tronqué peint comme entier ; pastille seule).
var MSG_RELECTURE_MAX_MIN = 60;
// Budget PAR CONVERSATION (contre-revue du 2026-11-20) : un membre qui envoie
// beaucoup de longs messages dans un groupe ne consomme plus le budget des
// autres conversations.
var MSG_RELECTURE_MAX_MIN_CONV = 20;
var MSG_RELECTURE_RETRY_MS = 3000;
var _msgRelecturesEnCours = new Set();
var _msgRelecturesFaites = new Set();
var _msgRelecturesFenetre = [];
function _diffusionTronquee(r) {
  return !!r && r.tronque === true;
}
// Rend "ok", "deja" (en cours ou faite) ou "budget" (hors budget).
function _msgRelectureAutorisee(id, convId) {
  if (_msgRelecturesEnCours.has(id) || _msgRelecturesFaites.has(id)) return "deja";
  return _msgRelectureBudget(convId) ? "ok" : "budget";
}
// Le budget compte des REQUÊTES, pas des identifiants (revue second modèle du
// 2026-11-20) : le nouvel essai d'une relecture en échec le consomme aussi.
function _msgRelectureBudget(convId) {
  var maintenant = Date.now();
  _msgRelecturesFenetre = _msgRelecturesFenetre.filter(function (e) { return maintenant - e.t < 60000; });
  if (_msgRelecturesFenetre.length >= MSG_RELECTURE_MAX_MIN) return false;
  var cle = String(convId);
  if (_msgRelecturesFenetre.filter(function (e) { return e.c === cle; }).length >= MSG_RELECTURE_MAX_MIN_CONV) return false;
  _msgRelecturesFenetre.push({ t: maintenant, c: cle });
  return true;
}
// Message annoncé mais pas relu (hors budget, relecture en échec) : pas de
// bulle — jamais le contenu tronqué — mais la conversation remonte avec sa
// pastille non lue, et le contenu arrive au prochain chargement. Seulement pour
// une conversation CONNUE (aucune n'est créée ici), et une fois par message.
var _msgSignalesSansContenu = new Set();
function _signalerMessageNonRelu(r) {
  try {
    if (!r || typeof r.id !== "string" || _msgSignalesSansContenu.has(r.id)) return;
    var convs = getConversations();
    var conv = convs.find(function (c) { return c && c.id === r.conv_id; });
    if (!conv || (conv.messages || []).some(function (m) { return m && m.id === r.id; })) return;
    _msgSignalesSansContenu.add(r.id);
    if (_msgSignalesSansContenu.size > 500) _msgSignalesSansContenu.delete(_msgSignalesSansContenu.values().next().value);
    var at = supaTs(r.created_at) || Date.now();
    if (!(conv.lastAt >= at)) conv.lastAt = at;
    if (window._openedConvId !== conv.id) { if (typeof compterMessageNonLu === "function") compterMessageNonLu(conv); else conv.unread = (conv.unread || 0) + 1; }
    conversationsState = convs;
    saveConversations();
    try { renderMessages(); } catch (e) {}
    try { renderMsgBadge(); } catch (e) {}
  } catch (e) {}
}
async function _relireMessageTronque(r, opts) {
  var id = r && r.id;
  if (typeof id !== "string" || !id || id.length > 200 || typeof supa === "undefined" || !supa) return;
  var autorisation = _msgRelectureAutorisee(id, r.conv_id);
  if (autorisation !== "ok") {
    try { diagLog("msg_tronque_ignore : relecture deja faite, en cours ou hors budget"); } catch (e) {}
    if (autorisation === "budget") _signalerMessageNonRelu(r);
    return;
  }
  _msgRelecturesEnCours.add(id);
  try {
    for (var essai = 0; essai < 2; essai++) {
      if (essai) {
        await new Promise(function (ok) { setTimeout(ok, MSG_RELECTURE_RETRY_MS); });
        if (!_msgRelectureBudget(r.conv_id)) break;
      }
      var res = null;
      try {
        res = await supa.from("conv_messages")
          .select("id, conv_id, from_id, content, created_at")
          .eq("id", id).limit(1);
      } catch (e) { res = { error: e }; }
      if (res && !res.error && Array.isArray(res.data)) {
        var ligne = res.data[0];
        _msgRelecturesFaites.add(id);
        if (_msgRelecturesFaites.size > 500) _msgRelecturesFaites.delete(_msgRelecturesFaites.values().next().value);
        if (!ligne || typeof ligne !== "object") return; // supprimé, ou hors de ma lecture
        if (ligne.id !== id || String(ligne.conv_id) !== String(r.conv_id)) {
          try { diagLog("msg_tronque_refuse : ligne relue hors de la conversation annoncee"); } catch (e) {}
          return;
        }
        // La ligne vient du SERVEUR : plus une charge de membre (`diffusionMembre`).
        var suite = Object.assign({}, opts || {}, { relu: true });
        delete suite.diffusionMembre;
        return _handleIncomingConvMessage(ligne, suite);
      }
    }
    try { diagLog("msg_tronque_echec : relecture impossible, rattrapee au prochain chargement"); } catch (e) {}
    _signalerMessageNonRelu(r);
  } finally {
    _msgRelecturesEnCours.delete(id);
  }
}
window._relireMessageTronque = _relireMessageTronque;

// v2 : s'abonne au canal PRIVÉ d'une conversation (Broadcast-from-Database).
// Idempotent (dedup via _privateConvChans). No-op si supa absent.
window._privateConvChans = window._privateConvChans || {};
function _subscribePrivateConv(convId) {
  if (typeof supa === "undefined" || !supa || !convId) return;
  if (window._privateConvChans[convId]) return; // déjà abonné
  var ch = supa.channel("conv:" + convId, { config: { private: true } })
    .on("broadcast", { event: "INSERT" }, function(msg) {
      var p = msg && msg.payload;
      var r = p && (p.record || p.new || p); // selon le format broadcast_changes
      // Un drapeau `tronque` (dans `record` ou au niveau de la charge) n'est
      // jamais honoré ici : `_handleIncomingConvMessage` jette la charge.
      if (r && r !== p && p.tronque === true && r.tronque !== true) r = Object.assign({}, r, { tronque: true });
      // ⚠️ `passio_rt_emettre` laisse tout MEMBRE diffuser sur `conv:<id>` :
      // cette charge n'est pas forcément celle du trigger, et son `from_id`
      // n'est pas prouvé. D'où `diffusionMembre` : aucun contrôle (del, react)
      // n'est appliqué depuis ce canal. Le canal v3 (`user:<uid>`) n'a pas ce
      // défaut : aucune policy n'y autorise l'émission d'un client.
      // Et la charge est LIÉE au canal : un `conv_id` qui n'est pas celui de ce
      // canal est jeté (un membre de ce groupe ne parle pas dans un autre fil).
      if (r && r.conv_id && String(r.conv_id) === String(convId)) _handleIncomingConvMessage(r, { diffusionMembre: true });
    })
    .subscribe();
  window._privateConvChans[convId] = ch;
}
window._subscribePrivateConv = _subscribePrivateConv;

// ════════════════════════════════════════════════════════════════════════
// R25 (2026-11-03) — L'AJOUT À UNE CONVERSATION ET LA NOTIFICATION ARRIVENT
// PAR `user:<moi>`, POUSSÉS PAR LE SERVEUR, ET PLUS PAR `postgres_changes`.
// ────────────────────────────────────────────────────────────────────────
// `realtime.apply_rls` livre chaque DELETE d'une table publiée à tout abonné
// qui le DEMANDE (`DELETE` ou `*`, sans filtre — un choix du client au join ;
// les liaisons INSERT du produit ne les recevaient pas), sans évaluer la RLS,
// clé primaire en clair : `(evgrp_<activité>, compte)` à
// chaque départ d'une discussion d'activité, `n_pa_<activité>_<compte>` à
// chaque notification effacée — y compris à un visiteur muni de la seule clé
// anon (`realtime:db` lui est ouvert, et anon garde SELECT sur ces tables).
// Les deux tables sont sorties de `supabase_realtime` et deux triggers
// poussent chaque INSERT au SEUL destinataire, sur son topic privé
// (migrations/migration_realtime_diffusion_privee_2026-11-03.sql, reproduit
// au banc avec le `apply_rls` de production).
// ⚠️ Les événements s'appellent `conv_members:INSERT` et
// `notifications:INSERT`, JAMAIS `INSERT` : sous ce nom, la liaison des
// messages prendrait une ligne `conv_members` (elle porte un `conv_id`) pour
// un message — bulle fantôme, son, « Passionné t'a envoyé un message ».
// ⚠️ Aucune policy ne laisse un client ÉMETTRE sur `user:` : la charge vient
// du serveur. Les gardes `user_id === MY_UID` restent quand même — un canal
// est un transport, jamais une frontière.
// ⚠️ ORDRE DE MISE EN SERVICE : ce client EN LIGNE d'abord, la migration
// ensuite (voir son en-tête). Realtime crée les liaisons `postgres_changes`
// d'un canal en UNE transaction : un ancien client qui écoute encore une
// table sortie de la publication perd TOUT `realtime:db` à son join suivant.

// On m'ajoute à une conversation (l'autre personne m'inscrit comme membre,
// ou j'entre moi-même depuis un autre appareil). `r` = { conv_id, user_id }.
async function _rtAjoutConversationRecu(r) {
  if (!r || r.user_id !== MY_UID) return; // ce n'est pas moi qui suis ajouté
  const convId = r.conv_id;
  if (!convId) return;
  // Vérifier que je ne l'ai pas déjà
  const convs = getConversations();
  if (convs.find(c => c.id === convId)) return;
  // Charger la conv depuis Supabase
  try {
    const { data: convData } = await supa.from("conversations").select("*").eq("id", convId).maybeSingle();
    const { data: members } = await supa.from("conv_members")
      .select("user_id, profiles(username,emoji,color,avatar_url)").eq("conv_id", convId);
    if (typeof _memoriserProfilsMembres === "function") _memoriserProfilsMembres(members);
    // ⚠️ LA BASE TRANCHE, PAS LA POUSSÉE (relectures du 2026-11-03). Un créateur
    // peut m'ajouter puis me retirer aussitôt (« Suppression admin ») : la
    // poussée de l'ajout arrive quand même. Si la relecture ne me compte pas
    // parmi les membres — retiré, refusé par la RLS, ou lecture échouée — je ne
    // matérialise RIEN ; la conversation viendra par son premier message ou par
    // la prochaine relecture complète.
    if (!(members || []).some(m => m && m.user_id === MY_UID)) return;
    const other = (members || []).find(m => m.user_id !== MY_UID);
    // Repli sur le créateur de la conv si l'autre membre n'est pas (encore)
    // lisible → userId résolu → la dédup par paire opère et il n'y a pas de
    // doublon « Passionné » sans photo. (cf. supaLoadMyConversations)
    const otherId = (other && other.user_id)
      || (convData?.created_by && convData.created_by !== MY_UID ? convData.created_by : "")
      || "";
    // Un 1:1 sans correspondant lisible serait un fantôme « Passionné » : c'est
    // le cas du CRÉATEUR, à qui sa propre ligne est poussée avant celle du pair
    // (deux INSERT successifs). Son flux de création construit l'entrée lui-même.
    if (!otherId && !convData?.is_group) return;
    // Pendant les deux lectures, le flux de création local a pu poser l'entrée.
    if (getConversations().find(c => c.id === convId)) return;
    // ⚠️ N'IMPORTE QUI peut m'ajouter à une conversation : `conversations`
    // INSERT vaut `check: true` et le créateur insère n'importe quel
    // `user_id` dans `conv_members`. Bloquer ne l'empêche donc PAS côté
    // base (#134, constat 3). `renderMessages` masquait la conv au rendu —
    // mais elle était stockée, et ses messages avec. On refuse ici, à
    // l'ingestion : un compte que J'AI bloqué ne matérialise plus rien
    // localement. Le sens inverse (« on m'a bloqué ») reste indécidable
    // côté client, `blocks` étant en `blocks_select_own`.
    if (otherId && typeof isBlocked === "function" && isBlocked(otherId)) return;
    if (other?.profiles && typeof cacheRemoteProfile === "function") {
      try { cacheRemoteProfile({ id: other.user_id, username: other.profiles.username, emoji: other.profiles.emoji, color: other.profiles.color, avatar_url: other.profiles.avatar_url }); } catch(e) {}
    }
    const newConv = {
      id: convId,
      isGroup: convData?.is_group || false,
      groupName: convData?.group_name || null,
      passion: null,
      userId: otherId,
      userEmoji: other?.profiles?.emoji || "✨",
      userColor: other?.profiles?.color || "#8b5cf6",
      userName: other?.profiles?.username || "Passionné",
      userPhoto: other?.profiles?.avatar_url || null,
      userIds: (members || []).map(m => m.user_id),
      lastAt: convData && convData.created_at ? supaTs(convData.created_at) : Date.now(),
      unread: 0,
      messages: [],
      fromSupabase: true,
    };
    // Nouvelle discussion ouverte PAR QUELQU'UN D'AUTRE (DM, groupe, discussion
    // d'activité après acceptation) : pastille sur l'onglet Messages. Pas pour
    // une conversation que j'ai créée moi-même depuis un autre appareil.
    // Ni la discussion d'une activité que je GÈRE (un co-organisateur peut l'avoir créée).
    let _jeGere = false;
    try {
      if (String(convId).indexOf("evgrp_") === 0 && typeof _findCanonicalEvent === "function" && typeof _canManageEvent === "function") {
        const _ev = _findCanonicalEvent(String(convId).slice(6));
        _jeGere = !!(_ev && _canManageEvent(_ev));
      }
    } catch (e) {}
    if (!_jeGere && !(convData && convData.created_by === MY_UID) && typeof signalerNouvelleConversation === "function") {
      signalerNouvelleConversation(newConv);
    }
    conversationsState = deduplicateConversations([newConv, ...getConversations()]);
    saveConversations();
    if (window.PASSIO_REALTIME_V2 && window._subscribePrivateConv) window._subscribePrivateConv(convId);
    // Backfill (v2) : en s'abonnant au canal privé d'une conv créée PENDANT la
    // session, on peut manquer les messages déjà diffusés avant que l'abonnement
    // soit actif (broadcasts non rejoués). On recharge donc l'historique depuis
    // la base pour combler la course. (En v1, le canal global les attrapait.)
    if (window.PASSIO_REALTIME_V2 && typeof supaLoadMessages === "function") {
      try {
        const msgs = await supaLoadMessages(convId);
        if (msgs && msgs.length) {
          const cc = getConversations().find(x => x.id === convId);
          if (cc) {
            cc.messages = msgs;
            cc.lastAt = (msgs[msgs.length - 1] && msgs[msgs.length - 1].at) || cc.lastAt;
            if (window._openedConvId !== convId) cc.unread = Math.max(cc._nouvelle ? 1 : 0, msgs.filter(m => m.from !== "me").length);
            conversationsState = deduplicateConversations(getConversations());
            saveConversations();
          }
        }
      } catch(e) {}
    }
    try { renderMessages(); } catch(e) {}
    try { if (typeof renderMsgBadge === "function") renderMsgBadge(); } catch(e) {}
  } catch(e) {
    // Jamais muet : un `catch` vide masquait aussi une ReferenceError.
    try { diagLog("rt_ajout_conversation : " + (e && e.message)); } catch (_e) {}
  }
}
window._rtAjoutConversationRecu = _rtAjoutConversationRecu;

// Une notification entrante (like, commentaire, suivi…). `r` = la ligne
// `notifications`, colonne par colonne (`diffuser_notification`).
// 🔧 Historique : jusqu'au 2026-06-17 il n'existait AUCUN canal temps réel sur
// les notifications (elles n'arrivaient jamais en direct). `mergeSupaNotifs`
// gère badge, panneau ouvert et déduplication.
function _rtNotificationRecue(r) {
  if (!r || r.user_id !== MY_UID) return; // pas pour moi
  const notif = {
    id: r.id, kind: r.kind, fromId: r.from_id, refId: r.ref_id,
    text: r.content || "", emoji: _notifEmoji(r.kind),
    createdAt: supaTs(r.created_at),
    unread: !r.seen, fromSupabase: true,
  };
  if (notif.kind === "event_update" && String(notif.id).startsWith("n_pi_refus_")
      && window._openEventDetailId === notif.refId && typeof _relireRefusFiche === "function") {
    _relireRefusFiche(notif.refId);
  }
  // L'activité elle-même, avec MA réponse, sont relues (2026-11-27) : sans cela la
  // fiche ouverte et la liste gardaient l'état d'avant (app-07, `activiteNotifiee`).
  // ⚠️ AVANT les sorties ci-dessous : une promotion porte un identifiant FIXE
  // (`n_pa_<activité>_<compte>`) — la seconde promotion de la même personne est
  // une notification « déjà connue », et pourtant une vraie nouvelle.
  if ((notif.kind === "event_update" || notif.kind === "event_cancelled" || notif.kind === "event_accepted") &&
      notif.refId && typeof activiteNotifiee === "function") {
    // Une validation fait aussi ENTRER dans la discussion du groupe (sujet 134).
    activiteNotifiee(notif.refId, { entrerDiscussion: notif.kind === "event_accepted" });
  }
  // Une copie déjà là ne repasse pas — SAUF une ligne réécrite par la base (même
  // identifiant, non lue, plus récente : seconde annulation, seconde promotion,
  // sujet 142), qui est une nouvelle et remplace l'ancienne.
  const _copie = (state.notifications || []).find(n => n.id === notif.id);
  if (_copie && !(notif.unread && notif.createdAt > (_copie.createdAt || 0))) return;
  // ⚠️ `mergeSupaNotifs` attend la liste COMPLÈTE du serveur : elle REMPLACE les
  // notifications distantes par celles qu'on lui passe. Lui passer la seule
  // nouvelle vidait la cloche de toutes les autres jusqu'à la relecture
  // suivante (défaut préexistant, relevé par la relecture adversariale du
  // 2026-11-03). On lui rend donc la nouvelle PLUS celles qu'on tient déjà.
  const _dejaLa = (state.notifications || []).filter(n => n && n.fromSupabase && n.id !== notif.id);
  const _texteToast = _texteBrutNotif(_texteNotifListeAttente(notif));
  mergeSupaNotifs([notif].concat(_dejaLa));
  // Le toast ne montre que ce que la cloche a GARDÉ, et NON LU : `mergeSupaNotifs`
  // écarte un émetteur bloqué et repasse « lue » une notification déjà vue (mémoire
  // locale, cas d'une notif purgée du cache mais déjà consultée) — sauf rafraîchie.
  const _gardee = (state.notifications || []).find(n => n.id === notif.id);
  if (!_gardee || !_gardee.unread) return;
  if ((notif.kind === "event_update" || notif.kind === "event_cancelled" || notif.kind === "event_accepted") &&
      typeof signalerChangementSortie === "function") signalerChangementSortie();
  // Demande de participation : le texte serveur ne nomme personne — le toast
  // attend le nom (une lecture `profiles` au plus).
  if (notif.kind === "event_join") {
    _notifResoudreNoms([notif]).then(function () {
      const t = _texteBrutNotif(_notifTexteAfficheHtml(notif)) || "Nouvelle demande de participation";
      try { toast(t, "info", () => { markNotifRead(notif.id); openNotifTarget(notif); }); } catch(e) {}
    });
    return;
  }
  // Toast cliquable → emmène vers le contenu de la notif. `toast()` écrit en
  // `textContent` : on lui donne du texte brut, pas le texte neutralisé pour
  // le HTML de la cloche (il affichait « &lt;b&gt; » et « L&#39;équipe »).
  try { toast(_texteToast || "Nouvelle notification", "info", () => { markNotifRead(notif.id); openNotifTarget(notif); }); } catch(e) {}
}
window._rtNotificationRecue = _rtNotificationRecue;

// Le texte d'une notification pour un rendu `textContent` : balises retirées,
// entités décodées. ⚠️ JAMAIS par `innerHTML` d'un élément détaché : il charge
// les images et déclenche leurs `onerror` — le texte vient d'un autre compte.
function _texteBrutNotif(s) {
  return String(s == null ? "" : s)
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'").replace(/&amp;/g, "&")
    .trim();
}
window._texteBrutNotif = _texteBrutNotif;

// S'abonne UNE fois au topic privé de l'utilisateur (`user:<MY_UID>`).
// Idempotent. Les liaisons, la première selon le mode :
//   · `INSERT` — un MESSAGE, sauf en v2 (les messages y arrivent par
//     `conv:<id>`, les lire ici aussi les doublerait). Depuis le 2026-11-09, la
//     soupape v1 (`passio_realtime_v3="0"`) les lit ici aussi : le canal global
//     `postgres_changes` qui les lui apportait n'existe plus (« 📴 ») ;
//   · `conv_members:INSERT` — on m'ajoute à une conversation (tous modes) ;
//   · `notifications:INSERT` — une notification (tous modes) ;
//   · depuis le 2026-11-09 (contenu public hors de `postgres_changes`, voir
//     `_creerCanalFil`) : `conv_reads:UPSERT` — un autre membre a lu une de mes
//     conversations (le ✓✓) ; `post_comments:INSERT` et
//     `comment_interactions:INSERT|DELETE` — un commentaire ou une réaction sur
//     une de MES publications, que je la regarde ou non (la pastille et le
//     compte de la carte bougent comme avant). Le serveur ne les pousse qu'au
//     destinataire : le membre, l'auteur de la publication.
function _subscribeUserTopic() {
  if (typeof supa === "undefined" || !supa || !MY_UID || window._userTopicChan) return;
  if (window._rtRepos && window._rtRepos.endormi) return; // socket au repos : le réveil rejoint
  // Un visiteur n'a pas de topic à lui (la policy exige un compte) : même
  // autorité que `supaSubscribe`, jamais une copie de sa condition.
  if (typeof connexionTempsReelAutorisee === "function" && !connexionTempsReelAutorisee()) return;

  var ch = supa.channel("user:" + MY_UID, { config: { private: true } });
  if (window.PASSIO_REALTIME_V3 || !window.PASSIO_REALTIME_V2) {
    ch.on("broadcast", { event: "INSERT" }, function(msg) {
      var p = msg && msg.payload;
      // Le trigger des messages pose `table: "conv_messages"` : une autre table
      // sous ce nom n'est PAS un message (voir l'en-tête R25 ci-dessus).
      if (p && p.table && p.table !== "conv_messages") return;
      var r = p && (p.record || p.new || p);
      if (r && r !== p && p.tronque === true && r.tronque !== true) r = Object.assign({}, r, { tronque: true });
      if (r && r.conv_id) _handleIncomingConvMessage(r);
    });
  }
  ch.on("broadcast", { event: "conv_members:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    return _rtAjoutConversationRecu(p && p.record); // supabase-js ignore le retour ; un banc l'attend
  });
  ch.on("broadcast", { event: "notifications:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    _rtNotificationRecue(p && p.record);
  });
  // ⚠️ Des noms d'événement DISTINCTS de « INSERT », comme ceux de R25 : sous
  // ce nom, la liaison des messages prendrait la ligne pour un message.
  ch.on("broadcast", { event: "conv_reads:UPSERT" }, function(msg) {
    var p = msg && msg.payload;
    _rtLectureRecue(p && p.record);
  });
  ch.on("broadcast", { event: "post_comments:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    return _rtCommentaireRecu(p && p.record); // supabase-js ignore le retour ; un banc l'attend
  });
  ch.on("broadcast", { event: "comment_interactions:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    _rtInteractionAjoutee(p && p.record);
  });
  ch.on("broadcast", { event: "comment_interactions:DELETE" }, function(msg) {
    var p = msg && msg.payload;
    _rtInteractionRetiree(p && p.record);
  });
  window._userTopicChan = ch.subscribe();
}
window._subscribeUserTopic = _subscribeUserTopic;
// ════════════════════════════════════════════════════════════════════════

function supaSubscribe() {
  // ⚠️ UN VISITEUR N'OUVRE AUCUNE CONNEXION TEMPS RÉEL (capacité, 2026-09-20).
  // `Realtime Concurrent Peak Connections` (500 sur le forfait Pro) compte des
  // CLIENTS, pas des canaux : les canaux d'un client partagent un seul
  // WebSocket. Or 97,9 % des sessions de production n'ont pas de compte.
  // ⚠️ Ce qu'un visiteur PERD : le direct d'une discussion ouverte (un sujet
  // `fil:<id>` exige un compte). Rien d'autre depuis le 2026-11-09 —
  // publications, profils et lives ne sont plus poussés à personne (« 📴 »,
  // plus bas), et le couplage `seulChemin` du filet (60 s tant que le fil est
  // à l'écran) vaut pour tous.
  // Mesure et détail du marché : `connexionTempsReelAutorisee` (app-02),
  // seule autorité de la connexion, et `filetEstLeSeulChemin` pour le filet.
  //
  // ⚠️ LE DRAPEAU SE POSE APRÈS LA GARDE, JAMAIS AVANT : `supaInit` est rappelé
  // par `onAuthStateChange`, donc un visiteur qui se connecte doit encore
  // pouvoir s'abonner. Posé plus haut, il condamnerait le compte qu'il vient de
  // créer à rester sans temps réel pour toute la session.
  if (typeof connexionTempsReelAutorisee === "function" && !connexionTempsReelAutorisee()) {
    // ⚠️ `diagLog` ne prend QU'UN argument (app-08) : un second part en silence.
    try { diagLog("rt_visiteur : connexion temps réel non ouverte (pas de compte)"); } catch (e) {}
    return;
  }
  // ⚠️ SOCKET AU REPOS (2026-09-21) : tant que le repos tient, PERSONNE ne
  // rejoint — pas même `supaInit` rappelé par `onAuthStateChange` sur un
  // TOKEN_REFRESHED (auth-js rafraîchit le jeton toutes les ~58 min onglet
  // visible, et le relaie aux autres onglets du compte). Sans cette garde, le
  // socket fermé à la 15ᵉ minute était rouvert à l'heure suivante et tenu
  // ensuite indéfiniment, `_rtRepos.endormi` restant vrai (contre-revue).
  // `_rtReveiller` remet `endormi = false` AVANT d'appeler ici : le réveil passe.
  if (window._rtRepos && window._rtRepos.endormi) {
    try { diagLog("rt_repos : abonnement différé au réveil"); } catch (e) {}
    return;
  }
  // Garde anti double-abonnement : supaInit peut être appelé par boot() ET par
  // onAuthStateChange — un seul jeu de canaux realtime doit exister.
  if (window._supaSubscribed) return;
  window._supaSubscribed = true;
  // ── Sonnerie d'appels entrants (WebRTC, canal broadcast `ring:<MY_UID>`) ──
  try { if (typeof _subscribeCallRing === "function") _subscribeCallRing(); } catch(e) {}
  // ── Push : (ré)enregistre l'abonnement de cet appareil si déjà autorisé,
  //    pour recevoir les appels même app fermée. UNE fois par session : un
  //    réveil de socket ne réécrit pas `push_subscriptions`. ──
  if (!window._pushAbonnementTente) {
    window._pushAbonnementTente = true;
    try { if (typeof ensureCallPushSubscription === "function") ensureCallPushSubscription(); } catch(e) {}
  }
  // ── Topic privé `user:<moi>` : DANS TOUS LES MODES depuis R25 (2026-11-03) ──
  // Il porte les ajouts à une conversation et les notifications, poussés par
  // le serveur ; les MESSAGES y sont lus hors v2 (design définitif : un canal
  // par utilisateur, aucune course — `_subscribeUserTopic`).
  // ⚠️ GARDÉ : `_supaSubscribed` est déjà posé — une exception ici, non
  // rattrapée, priverait la session de TOUT son temps réel (l'armement du
  // repos et les sujets des discussions, plus bas, ne seraient jamais posés).
  try { _subscribeUserTopic(); }
  catch (e) { try { diagLog("rt_user_topic : " + (e && e.message)); } catch (_e) {} }
  if (!window.PASSIO_REALTIME_V3 && window.PASSIO_REALTIME_V2) {
    // v2 (expérimental) : un canal PRIVÉ par conversation (course sur conv créée
    // en session — voir SCALE_RUNBOOK). Nécessite migration_realtime_authorization.
    (getConversations() || []).forEach(function(c) { if (c && c.id) _subscribePrivateConv(c.id); });
  }

  // ── PLUS AUCUN canal `postgres_changes` (2026-11-09, « 📴 ») ──
  // Le canal `realtime:db` portait toutes les liaisons `postgres_changes` de la
  // session (consolidées le 2026-07-15). La migration
  // `migration_realtime_public_hors_cdc_2026-11-09.sql` a VIDÉ la publication
  // `supabase_realtime` : une liaison n'y recevrait plus rien, et le serveur
  // réessaierait sa création toutes les 5 à 10 s, canal ouvert. Au repos un
  // COMPTE n'a donc plus que 2 canaux : `user:<uid>` (messages, ajouts à une
  // conversation, notifications, accusés de lecture, commentaires et réactions
  // de MES publications) et `ring:<uid>` (appels) ; plus un sujet `fil:<id>`
  // par discussion À L'ÉCRAN. ⚠️ Un visiteur n'en ouvre aucun (garde en tête
  // de fonction). Ne JAMAIS rajouter de liaison `postgres_changes` : il
  // faudrait republier sa table, et rallumer pour tous le relevé du WAL
  // (`npm run audit:realtime` refuse la liaison tant que la table n'est pas
  // inscrite comme publiée).
  try { _rtReposArmer(); } catch (e) {}
  // Une discussion déjà à l'écran (ouverte avant le socket, ou au réveil)
  // rejoint son sujet `fil:<id>` maintenant.
  try { _filsRtReconcilier(); } catch (e) {}
}

// ═══ SOCKET AU REPOS (2026-09-21) — câblage de `socketTempsReelAuRepos` (app-02) ═══
// Tant que la politique dit « au repos », le client ne tient AUCUN canal et
// ferme son WebSocket : il ne compte plus dans « Realtime Concurrent Peak
// Connections ». Au réveil, `supaSubscribe` rejoint les mêmes canaux (sa garde
// `_supaSubscribed` est relâchée ici), la conversation ouverte reprend son
// canal de frappe, et TOUT ce qui a pu arriver pendant le repos est relu :
// conversations (pastilles), conversation ouverte, notifications, lives, fil.
// ⚠️ On ne dort jamais pendant un appel ou un live (`window._call`,
// `_vliveHost/_vliveView`) : leurs canaux vivent sur le même socket.
// ⚠️ Un visiteur n'est pas concerné : il n'a aucun socket (garde de
// `supaSubscribe`), donc rien à endormir — et `_rtReveiller` repasse par la
// même garde.
const REPOS_RT_TICK_MS = 30000;
window._rtRepos = { endormi: false, masqueeDepuis: 0, dernierGeste: 0, endormiDepuis: 0, raison: null, cycles: 0, reveils: 0, timer: null, arme: false };
function _rtReposEtat() {
  const now = Date.now(), r = window._rtRepos;
  // Délestage (2026-10-11, js/reglages-distants.js) : sous charge, le socket
  // s'endort 2 ou 4 fois plus tôt — c'est le mur des 500 connexions qu'on
  // éloigne. On ÉTIRE les durées écoulées plutôt que de toucher aux seuils de
  // `socketTempsReelAuRepos`, qui reste pure ; jamais pendant un appel ou un
  // live (la politique les exclut avant de regarder une durée).
  const f = typeof delestageFacteur === "function" ? delestageFacteur() : 1;
  return {
    visible: !document.hidden,
    masqueeDepuisMs: document.hidden && r.masqueeDepuis ? (now - r.masqueeDepuis) * f : 0,
    inactifDepuisMs: r.dernierGeste ? (now - r.dernierGeste) * f : 0,
    conversationOuverte: !!window._openedConvId,
    appelEnCours: !!(window._call || window._callIncoming),
    liveEnCours: !!(window._vliveHost || window._vliveView),
  };
}
function _rtReposArmer() {
  const r = window._rtRepos;
  if (r.arme) return;
  r.arme = true;
  r.dernierGeste = Date.now();
  r.masqueeDepuis = document.hidden ? Date.now() : 0;
  // ⚠️ LE GESTE VIENT DU DÉTECTEUR UNIQUE (`surGesteOnglet`, app-02, 2026-11-23),
  // le même qui tait les filets : deux listes d'événements finiraient par
  // diverger. Seul un geste PHYSIQUE réveille ici ; le retour au premier plan
  // garde son propre gestionnaire ci-dessous (raison « retour », qui ne relance
  // pas le fil et les lives — leurs gestionnaires `visibilitychange` le font).
  const geste = function (raison) {
    r.dernierGeste = Date.now();
    if (raison !== "geste") return;
    if (r.endormi && !document.hidden) _rtReveiller("geste");
  };
  if (typeof surGesteOnglet === "function") surGesteOnglet(geste);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { r.masqueeDepuis = Date.now(); return; }
    r.masqueeDepuis = 0; r.dernierGeste = Date.now();
    if (r.endormi) _rtReveiller("retour");
  });
  window.addEventListener("pageshow", function () { if (!document.hidden && r.endormi) _rtReveiller("pageshow"); });
  window.addEventListener("online", function () { if (!document.hidden && r.endormi) _rtReveiller("online"); });
  r.timer = setInterval(_rtReposTick, REPOS_RT_TICK_MS);
}
function _rtReposTick() {
  const r = window._rtRepos;
  r.cycles++;
  if (r.endormi || !window._supaSubscribed) return;
  if (typeof socketTempsReelAuRepos !== "function") return;
  const etat = _rtReposEtat();
  if (!socketTempsReelAuRepos(etat)) return;
  _rtEndormir(etat.masqueeDepuisMs >= (typeof REPOS_TEMPS_REEL_MASQUE_MS === "number" ? REPOS_TEMPS_REEL_MASQUE_MS : Infinity) ? "masque" : "inactif");
}
function _rtEndormir(raison) {
  const r = window._rtRepos;
  if (r.endormi || typeof supa === "undefined" || !supa) return;
  if (window._call || window._callIncoming || window._vliveHost || window._vliveView) return; // jamais pendant un appel (même sonnant) ou un live
  r.endormi = true; r.endormiDepuis = Date.now(); r.raison = raison;
  // Les canaux d'abord, le socket ensuite ; tous les porteurs sont relâchés
  // pour que le réveil les recrée (leurs gardes d'idempotence lisent ces
  // variables). `removeAllChannels` couvre aussi un canal qu'on ne nommerait pas.
  try { if (typeof _typingChannel !== "undefined") _typingChannel = null; } catch (e) {}
  window._privateConvChans = {};
  window._userTopicChan = null;
  window._callRingChan = null;
  window._supaSubscribed = false;
  // Les sujets des discussions AVANT `removeAllChannels` : leurs canaux se
  // ferment à sa suite, et une fermeture ne doit pas passer pour une panne.
  try { _filsRtOublier(); } catch (e) {}
  // ⚠️ LE SOCKET D'ABORD, LES CANAUX ENSUITE (2026-11-09, lu dans le SDK
  // 2.116) : un départ de canal ne se résout tout de suite que si le socket ne
  // peut plus pousser (`leave` → `canPush()` faux → « ok »). Dans l'ordre
  // inverse, chaque départ attendait sa réponse — perdue, le socket étant coupé
  // juste après — jusqu'au délai de 10 s ; pendant ce temps le canal restait
  // dans `getChannels()` (et `supa.channel(sujet)` rendait cette instance
  // mourante à un réveil), puis `removeAllChannels` finissait par un
  // `disconnect()` qui coupait le socket ROUVERT par un réveil survenu entre-temps.
  try { if (supa.realtime && typeof supa.realtime.disconnect === "function") supa.realtime.disconnect(); } catch (e) {}
  try { Promise.resolve(supa.removeAllChannels()).catch(function () {}); } catch (e) {}
  try { diagLog("rt_repos : socket fermé (" + raison + ")"); } catch (e) {}
}
function _rtReveiller(raison) {
  const r = window._rtRepos;
  if (!r.endormi) return;
  r.endormi = false; r.reveils++;
  const dureeMs = r.endormiDepuis ? Date.now() - r.endormiDepuis : 0;
  r.dernierGeste = Date.now();
  try { supaSubscribe(); } catch (e) { try { diagLog("rt_reveil : " + (e && e.message)); } catch (_e) {} }
  try { if (window._openedConvId && typeof _subscribeTyping === "function") _subscribeTyping(window._openedConvId); } catch (e) {}
  // Une mesure par repos : durée et raison, jamais d'identifiant.
  try { if (window.tel && tel.action) tel.action("rt_repos", { raison: r.raison || "?", reveil: raison, duree_ms: dureeMs }); } catch (e) {}
  try { diagLog("rt_reveil : socket rouvert (" + raison + ", repos " + Math.round(dureeMs / 1000) + " s)"); } catch (e) {}
  _rtRattraper(raison);
}
// Ce qui a pu arriver pendant le repos : on le RELIT, on ne le devine pas.
// `postgres_changes` ne rejoue rien. Le fil est déjà réveillé par le
// gestionnaire `visibilitychange` d'app-08 quand le repos venait du masquage ;
// on ne le réveille ici que pour les autres retours (geste, réseau).
function _rtRattraper(raison) {
  if (window._rechargementImminent === true) return;
  const retourVisible = raison === "retour" || raison === "pageshow";
  try { if (!retourVisible && typeof feedFiletReveiller === "function") feedFiletReveiller(true); } catch (e) {}
  // La liste PUIS la conversation ouverte, jamais en parallèle : la liste
  // relit trois requêtes, la conversation une seule — dans l'ordre inverse la
  // liste atterrissait après et remplaçait l'objet fusionné (contre-revue).
  // Et la liste FUSIONNE (`{ fusion: true }`) : elle ne remplace pas ce que
  // l'écran tient (messages, brouillon, statuts d'envoi, accusés).
  (async function () {
    try { if (typeof _rafraichirConversationsServeur === "function") await _rafraichirConversationsServeur({ fusion: true }); } catch (e) {}
    try { if (typeof _rattraperConversationOuverte === "function") await _rattraperConversationOuverte(); } catch (e) {}
  })();
  try { if (typeof supaLoadNotifications === "function") supaLoadNotifications().then(function (ns) { if (ns && ns.length && typeof mergeSupaNotifs === "function") mergeSupaNotifs(ns); }).catch(function () {}); } catch (e) {}
  // Les lives sont déjà relus par le `visibilitychange` d'app-05 au retour.
  try { if (!retourVisible && typeof supaRefreshVideoLives === "function") supaRefreshVideoLives(); } catch (e) {}
  // Les discussions À L'ÉCRAN — fiche d'activité, mais aussi la modale, la
  // feuille et le détail d'une publication (2026-11-09 : avant, seule la fiche
  // d'activité était rattrapée) — se relisent, épingle comprise : le canal
  // l'aurait fait. Le sujet `fil:` rejoint par `supaSubscribe` ne refait pas
  // cette lecture (elle finit après lui).
  try { _filsAffichesMaintenant().filter(_filEstReel).forEach(function (f) { Promise.resolve(_filRelire(f, { epingle: true })).catch(function () {}); }); } catch (e) {}
}
window._rtEndormir = _rtEndormir;
window._rtReveiller = _rtReveiller;
window._rtReposTick = _rtReposTick;
// ⚠️ `realtime:db`, le canal `postgres_changes` de la session (privé depuis le
// 2026-09-11), n'existe plus depuis le 2026-11-09 (« 📴 », plus bas). Sa policy
// (`realtime.topic() = 'realtime:db'`) reste en base : `scripts/controle-realtime.mjs`
// s'en sert de TÉMOIN — un canal privé, sans aucune liaison, qui doit s'ouvrir.
// ══════════════════════════════════════════════════════════════════════════
// ⑦ UN ÉVÉNEMENT REÇU NE DOIT PAS DÉCLENCHER UNE REQUÊTE (2026-09-20)
// ──────────────────────────────────────────────────────────────────────────
// Les gestionnaires `posts` et `post_comments` de ce canal faisaient un
// `supa.from("profiles").select(...)` À CHAQUE ÉVÉNEMENT REÇU. Or l'événement
// est poussé à tous ceux que la RLS laisse passer : une seule publication
// coûtait donc une requête PAR personne en ligne. C'est du
// O(écritures × connectés) — la forme quadratique, celle qui décide si 2 000
// connectés tiennent, et elle ne se voit pas parce que chaque requête prise
// isolément est minuscule.
//
// ⚠️ MAIS CE N'EST **PAS** L'ORIGINE DES 18 964 110 BALAYAGES DE `profiles`,
// et la première rédaction de ce commentaire l'affirmait — relevé par
// `audit-passio`, vérifié ensuite dans le schéma de production. Deux faits le
// démentent : ① sur une table de neuf lignes PostgreSQL balaie pour TOUTE
// requête, donc ce compteur totalise toutes les lectures de `profiles`, quelle
// qu'en soit l'origine ; ② la policy SELECT de `posts` porte
// `NOT EXISTS (SELECT 1 FROM profiles pr WHERE pr.id = posts.author_id AND
// pr.is_private = true)`, donc **un balayage par ligne évaluée** — et
// `startFeedRefreshLoop` rejoue `supaLoadPosts()` toutes les 60 s chez chaque
// client visible, soit ~86 400 balayages par jour et par onglet ouvert. Le
// producteur dominant est là, pas ici. **Attribuer un gros chiffre au défaut
// qu'on vient de corriger fait croire à la session suivante que le poste est
// réglé** — c'est la faute « une fiche qui décrit un défaut déjà refermé coûte
// autant qu'une fiche qui en tait un », en version inverse.
//
// Le correctif reste juste pour sa propre raison : le coût en O(connectés) est
// réel, il grandit avec le succès, et le cache était déjà là.
//
// ⚠️ LE CACHE EXISTE DEPUIS TOUJOURS ET PERSONNE NE LE CONSULTAIT ICI.
// `cacheRemoteProfile` écrit dans `state.seed.users`, `userById` le lit, et
// c'est déjà cette source que le fil, les commentaires et la messagerie
// peignent partout ailleurs. La requête réseau était l'exception, pas la règle
// — on ne « met pas en cache », on cesse de contourner le cache.
//
// ⚠️ ET ON NE CRÉE PAS UNE TROISIÈME AUTORITÉ DE CACHE. `_fetchProfile`
// (app-04) fait déjà « un profil sans réseau », avec son propre `Map`, et il
// LIT `{ error }` — il refuse de mettre en cache un repli anonyme obtenu sur
// une coupure, défaut qu'il a déjà payé. On délègue donc au lieu de recopier :
// deux caches de profil finiraient par diverger sur celui qu'on oublie, et la
// messagerie repaierait la requête pour la même personne. Repli sur la requête
// directe seulement si app-04 n'est pas chargé.
//
// ⚠️ LA FRAÎCHEUR D'UN PROFIL VIENT DES LECTURES DEPUIS LE 2026-11-09 : la
// liaison `profiles` UPDATE, qui poussait chaque changement de profil à TOUS
// les connectés, est retirée (`postgres_changes` hors du contenu public). Un
// renommage ou une nouvelle photo se voit à la prochaine résolution
// (`_resolveProfilesByIds` redemande un profil de plus de 2 min) ou au
// prochain démarrage — `state.seed` n'étant pas persisté (`_leanState`).
//
// ⚠️ ON NE PEUT PAS CONFONDRE AVEC UN COMPTE DE DÉMONSTRATION : les comptes
// fabriqués par `buildSeed` vivent dans le même tableau (piège déjà payé par
// `_estConvDemo` le 2026-09-15) mais sont tous en `u_<slug>`, alors que
// l'identifiant vient ici d'une ligne Supabase. Et la branche « moi » de
// `userById` est inatteignable : le gestionnaire sort sur
// `r.author_id === MY_UID` AVANT d'appeler (`_rtCommentaireRecu` ; celui des
// publications est parti le 2026-11-09).
//
// Rend une promesse dans les DEUX cas, pour que l'appelant ne change pas de
// forme selon qu'il a touché le réseau ou non.
function _profilAuteur(uid) {
  try {
    if (!uid) return Promise.resolve(null);
    const cache = (typeof userById === "function") ? userById(uid) : null;
    if (cache && cache.name) {
      return Promise.resolve({ username: cache.name, emoji: cache.profileEmoji, color: cache.avatar });
    }
  } catch (e) { try { diagLog("profil_auteur_cache", e && e.message); } catch (_e) {} }
  // Manque au cache : une seule autorité réseau, celle d'app-04, et on INSCRIT
  // le résultat dans `state.seed.users` — sinon la publication suivante du même
  // auteur repaierait la requête, chez tout le monde.
  if (typeof _fetchProfile === "function") {
    return _fetchProfile(uid).then(function (p) {
      if (!p) return null;
      try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: uid, username: p.username, emoji: p.emoji, color: p.color, avatar_url: p.photoUrl }); } catch (e) {}
      return p;
    }).catch(function (e) { try { diagLog("profil_auteur_fetch", e && e.message); } catch (_e) {} return null; });
  }
  return supa.from("profiles").select("id,username,emoji,color,avatar_url").eq("id", uid).maybeSingle()
    .then(function (r) {
      if (r && r.error) { try { diagLog("profil_auteur_rls", r.error.message); } catch (_e) {} return null; }
      const p = r && r.data;
      if (!p) return null;
      try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile(p); } catch (e) {}
      return p;
    })
    .catch(function (e) { try { diagLog("profil_auteur_reseau", e && e.message); } catch (_e) {} return null; });
}

// ════════════════════════════════════════════════════════════════════════
// 📴 LE CONTENU PUBLIC HORS DE `postgres_changes` (2026-11-09)
// ────────────────────────────────────────────────────────────────────────
// Mesuré en production le 2026-11-09 (canal ①, `pg_stat_statements`) : la
// boucle `realtime.list_changes` — le relevé du WAL que le serveur Realtime
// refait toutes les 100 ms dès qu'UN client tient une liaison
// `postgres_changes` — pesait 60 % du temps de calcul cumulé de la base
// (7,5 M d'appels, 7 ms chacun) alors qu'un seul compte avait été actif dans
// la semaine. Et chaque changement d'une table publiée coûtait en plus un tour
// de `realtime.apply_rls` PAR ABONNÉ : O(changements × connectés), la forme
// qui borne le nombre de connectés.
//
// Ce qui le remplace, et le coût suit alors ceux qui REGARDENT :
//   · une discussion À L'ÉCRAN (modale, feuille, détail d'une publication,
//     fiche d'une activité) écoute son sujet privé `fil:<id>` ; le serveur y
//     pousse par déclencheur chaque commentaire et chaque interaction (ajout
//     ET retrait, la ligne entière). La policy du sujet ne l'ouvre qu'à qui
//     peut lire la discussion (`fil_temps_reel_visible`) ;
//   · l'AUTEUR d'une publication reçoit les mêmes lignes sur `user:<lui>` :
//     la pastille et le compte de SES cartes bougent sans qu'il ouvre rien ;
//   · un accusé de lecture part aux AUTRES membres, sur `user:<membre>` ;
//   · publications, profils et lives ne sont plus poussés à personne : les
//     filets les relisent, bornés à ce qui est à l'écran.
//
// ⚠️ LA SÉQUENCE, POUR L'HISTOIRE : un premier client a tourné AVANT la
// migration (`migrations/migration_realtime_public_hors_cdc_2026-11-09.sql`)
// comme après — cinq liaisons de TRANSITION sur `realtime:db`, rendues au
// premier refus du serveur. La migration a vidé la publication ; ce client-ci
// n'a plus que les sujets privés. Une même ligne peut toujours arriver par
// deux sujets (`fil:` et `user:`) : les gestionnaires restent idempotents.
// Fiche : `docs/journal/capacite-perf-realtime.md`, « 📴 ».
// ════════════════════════════════════════════════════════════════════════

// Une même ligne peut arriver par deux chemins (le sujet de la discussion ET
// celui de l'auteur, qui la regarde) : elle n'est traitée qu'une fois. Borné
// en nombre et en âge, comme les pierres tombales de R37.
const RT_VUS_MAX = 500;
const RT_VUS_TTL_MS = 120000;
const _rtVus = new Map();
function _rtDejaTraite(cle) {
  if (!cle) return false;
  var maintenant = Date.now();
  var t = _rtVus.get(cle);
  if (t != null && maintenant - t < RT_VUS_TTL_MS) return true;
  _rtVus.delete(cle);
  _rtVus.set(cle, maintenant);
  for (var it = _rtVus.entries(), e = it.next(); !e.done; e = it.next()) {
    if (_rtVus.size <= RT_VUS_MAX && maintenant - e.value[1] < RT_VUS_TTL_MS) break;
    _rtVus.delete(e.value[0]);
  }
  return false;
}

// Un autre membre a lu une conversation : le ✓✓ de mes messages.
// `r` = la ligne `conv_reads` (conv_id, user_id, last_read_at).
function _rtLectureRecue(r) {
  try {
    // RV-31 : sans compte ni conversation, ce n'est pas un accusé de lecture
    // (la charge d'un DELETE est vide, et `undefined === undefined`…).
    if (!r || !r.conv_id || !r.user_id || r.user_id === MY_UID) return;
    if (_rtDejaTraite("lu:" + r.conv_id + ":" + r.user_id + ":" + r.last_read_at)) return;
    // L'identifiant EXACT d'abord ; « le DM de cette personne » seulement à
    // défaut (entrée locale dont l'id diffère du serveur). Un seul `find` aux
    // deux critères rendait le DM de B dans le panneau d'un GROUPE ouvert où B
    // venait de lire, si le DM précédait le groupe dans la liste (contre-revue
    // du 2026-10-19).
    var _cs = getConversations();
    var c = _cs.find(function(x){ return x.id === r.conv_id; }) || _cs.find(function(x){ return !x.isGroup && x.userId === r.user_id; });
    if (!c) return;
    var t = supaTs(r.last_read_at);
    if (t > (c._otherReadAt || 0)) {
      c._otherReadAt = t; c._otherRead = true;
      if (window._openedConvId === c.id || window._openedConvId === r.conv_id) {
        // Un accusé de lecture ne ramène pas en bas quelqu'un qui relit l'historique.
        try { var fp = document.getElementById("conv-fullpage"); _rerendreFilSansArracher(c, fp ? fp.getAttribute("data-display-name") : (c.userName||"")); } catch(e) {}
      }
    }
  } catch (e) { try { diagLog("rt_lecture : " + (e && e.message)); } catch (_e) {} }
}
window._rtLectureRecue = _rtLectureRecue;

// Une interaction (like, réponse, emoji, GIF, épingle) ajoutée.
function _rtInteractionAjoutee(r) {
  try {
    if (!r || !r.comment_id) return;
    if (r.id && _rtDejaTraite("ci+:" + r.id)) return;
    try { if (r.user_id !== MY_UID) tel && tel.recv("cint", { commentId: r.comment_id }); } catch(e) {}
    if (typeof _applyCommentInteractionEvent === "function") _applyCommentInteractionEvent(r, "add");
  } catch (e) { try { diagLog("rt_ci_ajout : " + (e && e.message)); } catch (_e) {} }
}
window._rtInteractionAjoutee = _rtInteractionAjoutee;

// Une interaction retirée : par un sujet privé, la ligne ENTIÈRE. Le chemin
// `{ id }` seul (l'ancienne charge `postgres_changes`, R37) reste lisible :
// `_commentInteractionRetiree` (app-04) retrouve alors la ligne dans l'index.
function _rtInteractionRetiree(old) {
  try {
    if (old && old.id && _rtDejaTraite("ci-:" + old.id)) return;
    if (typeof _commentInteractionRetiree === "function") _commentInteractionRetiree(old);
  } catch (e) { try { diagLog("rt_ci_delete : " + (e && e.message)); } catch (_e) {} }
}
window._rtInteractionRetiree = _rtInteractionRetiree;

// Un commentaire de publication. Rend une promesse (un banc l'attend).
async function _rtCommentaireRecu(r) {
  if (!r || !r.post_id) return;
  if (r.id && _rtDejaTraite("pc:" + r.id)) return;
  try { feedFiletReveiller(); } catch (e) {}
  if (r.author_id === MY_UID) return;
  try { tel && tel.recv("comment", { postId: r.post_id, commentId: r.id }); } catch(e) {}
  try {
    const post = findPostAnywhere(r.post_id);
    if (post) {
      const prof = await _profilAuteur(r.author_id);
      if (!post.comments) post.comments = [];
      const dejaLa = post.comments.find(c => c.id === r.id);
      // L'épinglé lu à part (RV-38) qu'on reçoit en direct est un commentaire
      // comme les autres : il ne quittera pas la liste avec l'épingle.
      if (dejaLa && dejaLa._epingleGarde) { delete dejaLa._epingleGarde; delete dejaLa._aVerifier; }
      if (!dejaLa) {
        post.comments.unshift({ id: r.id, authorId: r.author_id, authorName: prof?.username || "Passionne", authorEmoji: prof?.emoji || "✨", text: r.content || "", content: r.content || "", createdAt: supaTs(r.created_at), fromSupabase: true });
        // Le compte exact du fil (`commentsTotal`) est celui du dernier
        // chargement : ce commentaire est en base, il compte désormais.
        if (Number.isSafeInteger(post.commentsTotal)) post.commentsTotal++;
      }
      try { scheduleFeedRender(); } catch(e) {}
      // Si la modale commentaires de ce post est ouverte → l'actualiser en direct.
      try {
        if (window._openCommentsPostId === r.post_id && document.getElementById("commentsBox") && typeof _renderCommentsList === "function") {
          document.getElementById("commentsBox").innerHTML = _renderCommentsList(post.comments, r.post_id);
          var _t = document.querySelector(".modal-title"); if (_t) _t.textContent = "Discussion (" + (typeof nbCommentairesPost === "function" ? nbCommentairesPost(post) : post.comments.length) + ")";
        }
      } catch(e) {}
      // Page détail (#postDetailComments) + autres surfaces via le refresh unifié.
      try { if (typeof _refreshCommentThreadUI === "function") _refreshCommentThreadUI(r.post_id); } catch(e) {}
      try { if (typeof _patchPostCommentCount === "function") _patchPostCommentCount(r.post_id); } catch(e) {}
    }
  } catch(e) { try { diagLog("rt_commentaire : " + (e && e.message)); } catch (_e) {} }
}
window._rtCommentaireRecu = _rtCommentaireRecu;

// Un commentaire d'activité : si sa discussion est À L'ÉCRAN (la fiche ou la
// feuille ouverte depuis une carte), on la recharge. Léger : 1 lecture ciblée,
// chez ceux-là seulement.
function _rtCommentaireActiviteRecu(r) {
  try {
    if (!r || !r.event_id || r.author_id === MY_UID) return;
    if (r.id && _rtDejaTraite("ec:" + r.id)) return;
    if (typeof _loadEventComments !== "function") return;
    const affichee = typeof _discussionAffichee === "function"
      ? _discussionAffichee(r.event_id)
      : (window._openEventDetailId === r.event_id && !!document.getElementById("eventCommentsList"));
    if (!affichee) return;
    // Sans relire l'épingle quand elle est CONNUE : le direct la tient (RV-38)
    // — sinon chaque commentaire reçu coûtait une lecture à chaque spectateur.
    // Inconnue (la lecture d'ouverture a échoué), elle se relit.
    const connue = typeof _epingleConnue === "function" && _epingleConnue(r.event_id);
    _loadEventComments(r.event_id, connue ? { epingle: false } : undefined);
  } catch (e) { try { diagLog("rt_commentaire_activite : " + (e && e.message)); } catch (_e) {} }
}
window._rtCommentaireActiviteRecu = _rtCommentaireActiviteRecu;

// ── LES SUJETS DES DISCUSSIONS À L'ÉCRAN (`fil:<id>`) ─────────────────────
// Un sujet par discussion affichée, rejoint à l'ouverture, LÂCHÉ 20 s après la
// fermeture : c'est la fraîcheur du cache d'ouverture (`openComments`,
// `_cmtThreadLoadedAt`) — rouvrir dans les 20 s reste instantané ET juste,
// puisque le sujet a continué d'écouter.
// ⚠️ UN REFUS DE POLICY N'EST PAS UNE PANNE : le serveur ne refuse que ce que
// je ne peux pas lire (`fil_temps_reel_visible` : une publication que
// `post_is_visible` me cache, un fil qui n'existe pas) — rien à rattraper.
// (Avant la migration, il refusait tout `fil:` et les liaisons de transition
// de `realtime:db` livraient ; un retour arrière de la migration se fait donc
// AVEC celui du client, voir l'en-tête de la migration.)
// Une PANNE (délai dépassé, canal fermé sous nos pieds) fait relire la
// discussion à cadence adaptative (`discussionRelectureProchainPas`, app-02)
// jusqu'au retour du sujet : « en quelques secondes », même sans direct.
// ⚠️ Un visiteur n'en ouvre aucun (même autorité que `supaSubscribe`), ni un
// compte dont le socket dort (le réveil rejoint et rattrape).
const FIL_RT_GRACE_MS = 20000;
const FIL_RT_VEILLE_MS = 3000;
const FIL_RT_MAX = 4;
const FIL_RT_RATTRAPAGE_MS = 1500;
const FIL_RT_ADHESION_MAX_MS = 15000;
window._filsRt = new Map();   // fil → { chan, etat, depuis, lacherA, relecture }
var _filsRtVeilleMinuteur = null;
var _filsRtRelectures = {};   // fil → la relecture EN VOL (une seule à la fois)

function _creerCanalFil(fil, prive) {
  var ch = supa.channel("fil:" + fil, { config: { private: prive } });
  // ⚠️ LA CHARGE EST LIÉE AU SUJET : une ligne d'un AUTRE fil n'est pas
  // appliquée ici. Aucune policy ne laisse un client émettre sur `fil:` — ce
  // qui y arrive vient du serveur —, mais un canal est un transport, jamais
  // une frontière.
  var duFil = function (rec, cle) { return !!(rec && String(rec[cle]) === String(fil)); };
  ch.on("broadcast", { event: "post_comments:INSERT" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "post_id")) return _rtCommentaireRecu(rec);
  });
  ch.on("broadcast", { event: "comment_interactions:INSERT" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "post_id")) _rtInteractionAjoutee(rec);
  });
  ch.on("broadcast", { event: "comment_interactions:DELETE" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "post_id")) _rtInteractionRetiree(rec);
  });
  ch.on("broadcast", { event: "event_comments:INSERT" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "event_id")) _rtCommentaireActiviteRecu(rec);
  });
  return ch;
}
window._creerCanalFil = _creerCanalFil;

// Le socket est-il là pour écouter ? Même autorité que `supaSubscribe`.
function _filsRtPossible() {
  try {
    if (typeof supa === "undefined" || !supa || window._supaReal !== true) return false;
    if (!window._supaSubscribed || (window._rtRepos && window._rtRepos.endormi)) return false;
    return typeof connexionTempsReelAutorisee !== "function" || connexionTempsReelAutorisee();
  } catch (e) { return false; }
}
// Les discussions À L'ÉCRAN — `_discussionAffichee` (app-04) est l'autorité :
// ni `_openCommentsPostId` ni les conteneurs ne le disent seuls. Plus le
// panneau de commentaires des Bobines (app-05), que `_discussionAffichee`
// ignore à dessein (elle sert aussi à l'épingle, que ce panneau n'affiche pas).
function _filsAffichesMaintenant() {
  var out = [];
  try {
    if (typeof _discussionAffichee !== "function") return out;
    var candidats = [window._openCommentsPostId, window._openEventDetailId];
    ["cmtThreadList", "postDetailComments"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) candidats.push(el.getAttribute("data-thread"));
    });
    candidats.forEach(function (f) { if (f && out.indexOf(f) < 0 && _discussionAffichee(f)) out.push(f); });
    var bobine = window.currentReelCommentPostId;
    var panneau = document.getElementById("reelCommentsPanel");
    if (bobine && out.indexOf(bobine) < 0 && panneau && panneau.classList.contains("open")) out.push(bobine);
  } catch (e) { try { diagLog("fil_rt_affiches : " + (e && e.message)); } catch (_e) {} }
  return out;
}
// Un fil qui peut avoir des lignes en base : une publication qui n'est pas un
// exemple, une activité qui n'en est pas une. Les exemples n'ont rien à écouter.
// ⚠️ PAS `fromSupabase` POUR UNE ACTIVITÉ : celle que je viens de créer vit dans
// `state.userEvents` sans ce drapeau jusqu'à la relecture suivante (même piège
// que `_ciEstExemple` pour mes publications). Une activité d'EXEMPLE se reconnaît
// à sa forme, `e<n>` — celle d'`est_identifiant_exemple` côté serveur.
function _filEstReel(fil) {
  try {
    var p = typeof findPostAnywhere === "function" ? findPostAnywhere(fil) : null;
    if (p) return typeof _ciEstExemple === "function" ? !_ciEstExemple(p) : !!p.fromSupabase;
    var ev = typeof allEvents === "function" ? (allEvents() || []).find(function (e) { return e && e.id === fil; }) : null;
    return !!ev && !/^e[0-9]+$/.test(String(fil));
  } catch (e) { return false; }
}
// L'instant de la dernière lecture COMPLÈTE d'une discussion (publication ou activité).
function _filLuA(fil) {
  var a = (window._cmtThreadLoadedAt || {})[fil] || 0;
  var b = (window._eventCommentsLuA || {})[fil] || 0;
  return Math.max(a, b);
}
// La signature de ce que la discussion montre : ce qui changerait l'écran.
function _filSignature(fil) {
  try {
    var t = typeof _findCommentThread === "function" ? _findCommentThread(fil) : null;
    if (!t) return "";
    return (t.comments || []).map(function (c) {
      return c.id + ":" + (c.likes || 0) + ":" + ((c.replies || []).length);
    }).join("|");
  } catch (e) { return "err" + Date.now(); }
}
// Relit UNE discussion (une seule lecture en vol par fil). `opts.epingle` :
// relire aussi l'épingle (le réveil du socket ; la relecture de repli ne le
// fait pas, le direct ou la réouverture la tiennent).
function _filRelire(fil, opts) {
  if (_filsRtRelectures[fil]) return _filsRtRelectures[fil];
  // ⚠️ JAMAIS UN EXEMPLE : sa discussion n'a aucune ligne en base, et une page
  // serveur vide remplacerait ses commentaires de démonstration.
  if (!_filEstReel(fil)) return Promise.resolve();
  var avecEpingle = !!(opts && opts.epingle);
  var p = (async function () {
    try {
      var t = typeof _findCommentThread === "function" ? _findCommentThread(fil) : null;
      if (!t) return;
      if (t.kind === "event") {
        // `false` : la lecture a échoué, la liste affichée est gardée telle quelle
        // — et une panne n'est pas un calme : on la fait remonter à la cadence.
        if (typeof _loadEventComments === "function"
            && (await _loadEventComments(fil, avecEpingle ? undefined : { epingle: false })) === false) {
          throw new Error("commentaires d'activite illisibles");
        }
      } else if (typeof _relireDiscussionPublication === "function") {
        await _relireDiscussionPublication(fil, avecEpingle ? undefined : { epingle: false });
      }
    } finally { delete _filsRtRelectures[fil]; }
  })();
  _filsRtRelectures[fil] = p;
  return p;
}
window._filRelire = _filRelire;
function _filRelectureArreter(e) {
  if (e && e.relecture) { clearTimeout(e.relecture.minuteur); e.relecture = null; }
}
// Le repli d'un sujet EN PANNE : relire la discussion, vite tant qu'elle
// bouge, de moins en moins sinon. Jamais depuis une page masquée.
function _filRelectureArmer(fil) {
  var e = window._filsRt.get(fil);
  if (!e || e.relecture) return;
  // ⚠️ UNE CHAÎNE PAR ARMEMENT : chaque tour vérifie que SA relecture est encore
  // celle de l'entrée. Arrêtée puis réarmée pendant une lecture en vol, l'ancienne
  // chaîne se serait réarmée à côté de la nouvelle (deux minuteurs, deux lectures).
  var rel = e.relecture = { pas: discussionRelectureProchainPas(0, true), minuteur: null, sig: _filSignature(fil) };
  var vivante = function () { return window._filsRt.get(fil) === e && e.relecture === rel && e.etat !== "suivi"; };
  var tour = function () {
    if (!vivante()) return;
    var rearmer = function (vivant) {
      if (!vivante()) return;
      rel.pas = discussionRelectureProchainPas(rel.pas, vivant);
      rel.minuteur = setTimeout(tour, delaiDeleste(rel.pas));
    };
    // Masquée : rien à peindre — on attend au même pas (aucun recul).
    if (document.hidden) { rel.minuteur = setTimeout(tour, delaiDeleste(rel.pas)); return; }
    // Visible sans geste depuis 15 min (`filetsEnRepos`, app-02, 2026-11-23) :
    // ni lecture ni réarmement ; le premier geste relit tout de suite
    // (`_filsRelecturesReprendre`).
    if (typeof filetsEnRepos === "function" && filetsEnRepos()) { rel.minuteur = null; rel.suspendue = true; return; }
    window._filRtStats.relectures++;
    Promise.resolve(_filRelire(fil)).then(function () {
      var sig = _filSignature(fil);
      var vivant = sig !== rel.sig;
      rel.sig = sig;
      rearmer(vivant);
    }, function (err) {
      // Une panne n'est pas un calme : la cadence reste vive.
      try { diagLog("fil_rt_relecture : " + (err && err.message)); } catch (_e) {}
      rearmer(true);
    });
  };
  rel.tour = tour;
  rel.minuteur = setTimeout(tour, delaiDeleste(rel.pas));
}
// Reprise au premier geste : chaque relecture TUE par le repos repart tout de
// suite, à la cadence vive (elle a pu manquer des commentaires).
function _filsRelecturesReprendre() {
  try {
    window._filsRt.forEach(function (e) {
      var rel = e && e.relecture;
      if (!rel || !rel.suspendue || typeof rel.tour !== "function") return;
      rel.suspendue = false;
      rel.pas = discussionRelectureProchainPas(0, true);
      clearTimeout(rel.minuteur);
      rel.minuteur = setTimeout(rel.tour, 0);
    });
  } catch (err) { try { diagLog("fil_rt_reprise : " + (err && err.message)); } catch (_e) {} }
}
window.addEventListener("passio:activite-reprise", _filsRelecturesReprendre);
window._filRtStats ={ rejoints: 0, suivis: 0, refus: 0, pannes: 0, lacher: 0, relectures: 0, rattrapages: 0 };
function _filLacher(fil) {
  var e = window._filsRt.get(fil);
  if (!e) return;
  window._filsRt.delete(fil);
  _filRelectureArreter(e);
  window._filRtStats.lacher++;
  if (e.chan) { try { Promise.resolve(supa.removeChannel(e.chan)).catch(function () {}); } catch (err) {} }
}
function _filRejoindre(fil) {
  // ⚠️ LE SDK RÉUTILISE UN CANAL DU MÊME SUJET tant qu'il est dans
  // `getChannels()` — un départ encore en cours, par exemple : `subscribe` n'y
  // fait alors rien, et le sujet resterait « rejoint » sans jamais rien recevoir.
  // On attend son départ (la veille repasse toutes les 3 s).
  try {
    var enCours = (typeof supa.getChannels === "function" ? supa.getChannels() : [])
      .some(function (c) { return c && c.topic === "realtime:fil:" + fil; });
    if (enCours) { window._filsRt.set(fil, { chan: null, etat: "attente", depuis: 0, lacherA: 0, relecture: null, demande: Date.now() }); return; }
  } catch (err) {}
  var e = { chan: null, etat: "rejoint", depuis: 0, lacherA: 0, relecture: null, demande: Date.now() };
  window._filsRt.set(fil, e);
  window._filRtStats.rejoints++;
  try { e.chan = _creerCanalFil(fil, true); }
  catch (err) {
    e.etat = "panne"; window._filRtStats.pannes++;
    try { diagLog("fil_rt_creation : " + (err && err.message)); } catch (_e) {}
    _filRelectureArmer(fil);
    return;
  }
  e.chan.subscribe(function (st, err) {
    if (window._filsRt.get(fil) !== e) return;   // lâché entre-temps
    if (st === "SUBSCRIBED") {
      e.etat = "suivi"; e.depuis = Date.now();
      window._filRtStats.suivis++;
      _filRelectureArreter(e);
      // Ce qui a pu tomber entre la dernière lecture et l'abonnement : un
      // rattrapage, sauf si une lecture finit APRÈS l'abonnement (le cas de
      // l'ouverture : elle part avec la demande d'adhésion et arrive après).
      // ⚠️ C'EST UN COMPROMIS, PAS UNE PREUVE : l'instantané d'une lecture finie
      // après l'abonnement peut le précéder de quelques centaines de ms. Exiger
      // une lecture PARTIE après lui doublerait la lecture de CHAQUE ouverture ;
      // une ligne tombée dans cette fenêtre attend la relecture suivante (le
      // réveil, la réouverture).
      setTimeout(function () {
        if (window._filsRt.get(fil) !== e || e.etat !== "suivi") return;
        if (_filLuA(fil) >= e.depuis || !_discussionAffichee(fil)) return;
        window._filRtStats.rattrapages++;
        Promise.resolve(_filRelire(fil)).catch(function (er) { try { diagLog("fil_rt_rattrapage : " + (er && er.message)); } catch (_e) {} });
      }, FIL_RT_RATTRAPAGE_MS);
      return;
    }
    if (st === "CHANNEL_ERROR" && typeof _rtRefusDePolicy === "function" && _rtRefusDePolicy(err)) {
      // Refus de policy : on garde l'entrée (pas de nouvelle demande tant que
      // la discussion reste affichée) et on rend le canal, qui sinon
      // redemanderait l'adhésion en boucle.
      e.etat = "refuse"; window._filRtStats.refus++;
      var ch = e.chan; e.chan = null;
      _filRelectureArreter(e);
      try { Promise.resolve(supa.removeChannel(ch)).catch(function () {}); } catch (er) {}
      return;
    }
    // Le canal rendu après un refus se ferme : ce n'est pas une panne.
    if (e.etat === "refuse") return;
    if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") {
      if (e.etat !== "panne") { e.etat = "panne"; window._filRtStats.pannes++; }
      try { diagLog("fil_rt_panne : " + st + " " + String((err && err.message) || "")); } catch (_e) {}
      if (_discussionAffichee(fil)) _filRelectureArmer(fil);
    }
  });
}
// Ce qui est à l'écran est écouté, ce qui ne l'est plus est lâché après la
// grâce. Appelée à l'ouverture des quatre surfaces, au réveil du socket, et
// toutes les 3 s tant qu'un sujet est tenu (une fermeture ne prévient pas :
// `closeModal` ne remet pas `_openCommentsPostId` à zéro).
function _filsRtReconcilier() {
  try {
    var possible = _filsRtPossible();
    var voulus = possible ? _filsAffichesMaintenant().filter(_filEstReel) : [];
    var maintenant = Date.now();
    voulus.forEach(function (fil) {
      var e = window._filsRt.get(fil);
      if (!e || e.etat === "attente") { _filRejoindre(fil); return; }
      e.lacherA = 0;
      // Une adhésion sans réponse depuis 15 s : une panne, relue en attendant.
      if (e.etat === "rejoint" && e.demande && maintenant - e.demande > FIL_RT_ADHESION_MAX_MS) {
        e.etat = "panne"; window._filRtStats.pannes++;
        try { diagLog("fil_rt_panne : adhesion sans reponse"); } catch (_e) {}
      }
      if (e.etat === "panne" && !e.relecture) _filRelectureArmer(fil);
    });
    window._filsRt.forEach(function (e, fil) {
      if (voulus.indexOf(fil) >= 0) return;
      _filRelectureArreter(e);
      if (!possible) { _filLacher(fil); return; }
      if (!e.lacherA) e.lacherA = maintenant + FIL_RT_GRACE_MS;
      else if (maintenant >= e.lacherA) _filLacher(fil);
    });
    // Plafond : les plus anciens hors écran partent d'abord.
    if (window._filsRt.size > FIL_RT_MAX) {
      Array.from(window._filsRt.keys()).filter(function (f) { return voulus.indexOf(f) < 0; })
        .slice(0, window._filsRt.size - FIL_RT_MAX).forEach(_filLacher);
    }
  } catch (err) { try { diagLog("fil_rt_reconcilier : " + (err && err.message)); } catch (_e) {} }
  // La veille ne tourne que tant qu'un sujet est tenu : aucune requête, du DOM.
  clearTimeout(_filsRtVeilleMinuteur);
  _filsRtVeilleMinuteur = window._filsRt.size ? setTimeout(_filsRtReconcilier, FIL_RT_VEILLE_MS) : null;
}
window._filsRtReconcilier = _filsRtReconcilier;
// Le socket s'endort : tous les sujets partent avec lui (`removeAllChannels`
// les rend), et leurs relectures s'arrêtent. (Un changement de compte recharge
// la page : rien à oublier ici.)
function _filsRtOublier() {
  window._filsRt.forEach(function (e) { _filRelectureArreter(e); });
  window._filsRt.clear();
  clearTimeout(_filsRtVeilleMinuteur);
  _filsRtVeilleMinuteur = null;
}
window._filsRtOublier = _filsRtOublier;

// ⚠️ `_creerCanalDb` N'EXISTE PLUS (2026-11-09, « 📴 »). Elle créait `realtime:db`,
// le canal de toutes les liaisons `postgres_changes` de la session — en dernier
// lieu cinq liaisons de TRANSITION (accusés de lecture, interactions ajoutées et
// retirées, commentaires de publication et d'activité), plus les messages de la
// soupape v1. La migration `migration_realtime_public_hors_cdc_2026-11-09.sql` a
// vidé la publication : ces lignes arrivent par `fil:<id>` (`_creerCanalFil`) et
// `user:<moi>` (`_subscribeUserTopic`), aux MÊMES gestionnaires.
// ---- FOLLOW / UNFOLLOW ----
// Traçage : plusieurs requêtes en jeu (upsert profil, insert, notif) → l'étape
// réseau auto-taguée désignerait la mauvaise ; on confirme donc explicitement,
// et SUR LE VRAI RÉSULTAT. ⚠️ Le SDK Supabase ne LÈVE PAS sur un refus RLS : il
// renvoie { error }. Sans lire ce champ, un follow rejeté était avalé en silence
// (le catch ne voit que les pannes réseau) — précisément l'angle mort visé.
// ⚠️ `follows.status` n'existe qu'APRÈS la migration du 2026-09-11. Tant qu'elle
// n'est pas appliquée, demander cette colonne rend 42703 et — parce que PostgREST
// joue l'insert et son `select` dans la même transaction — l'abonnement n'est
// PAS écrit. On mémorise donc « pas de statut » pour la session au premier refus
// et l'on repart sur le chemin d'avant : le client fonctionne dans les deux états.
function _erreurColonneStatutAbsente(err) {
  if (!err) return false;
  const code = String(err.code || ""), msg = String(err.message || "");
  return code === "42703" || code === "PGRST204" || (/column/i.test(msg) && /status/i.test(msg));
}

async function supaFollowUser(targetId) {
  // LOT-5 (REC-C02) : garde AU POINT D'ÉCRITURE — `follows.following_id` n'a pas de
  // clé étrangère, un suivi vers un personnage d'exemple passait en base.
  if (typeof estPersonneExemple === "function" && estPersonneExemple(targetId)) return { ok: false, exemple: true };
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("follow_user", { target: targetId }); } catch (e) {}
  try {
    await supaEnsureProfileExists();
    // ⚠️ PAS de created_at côté client (il est posé par le serveur depuis le
    // 2026-09-11, et n'existait pas avant : l'envoyer rendait 400 PGRST204).
    const ligne = { follower_id: MY_UID, following_id: targetId };
    let res = null;
    if (window._followsSansStatut !== true) {
      res = await supa.from("follows").insert(ligne).select("status").single();
      if (res && res.error && _erreurColonneStatutAbsente(res.error)) { window._followsSansStatut = true; res = null; }
    }
    if (!res) res = await supa.from("follows").insert(ligne);
    // Clé dupliquée = on suivait déjà : l'état voulu est atteint, c'est un succès.
    const dup = res && res.error && String(res.error.code) === "23505";
    const ok = !!(!res || !res.error || dup);
    // Le SERVEUR tranche : 'pending' vers un compte privé (trg_follows_statut).
    // ⚠️ Sur un DOUBLON le serveur ne rend aucun statut : on garde celui que
    // l'état du compte connaît (une demande encore en attente reste « Demande
    // envoyée », elle ne devient pas « ✓ Suivi » par défaut).
    let status = res && res.data && res.data.status;
    if (!status && dup && window._followsSansStatut !== true) {
      // ⚠️ L'appelant (`toggleFollowUser`) a DÉJÀ inscrit l'identifiant dans
      // `following` OU dans `followingPending` (optimiste) avant d'appeler :
      // l'état local affirme donc quelque chose quoi qu'il en soit. Seule la
      // ligne serveur fait foi — `follows_lecture` l'ouvre au demandeur, même
      // en attente.
      try {
        const rl = await supa.from("follows").select("status").eq("follower_id", MY_UID).eq("following_id", targetId).maybeSingle();
        if (rl && rl.data && rl.data.status) status = rl.data.status;
      } catch (e) {}
    }
    // ⚠️ BORNÉ AUX BASES QUI ONT LA COLONNE `status`. Depuis le 2026-09-22
    // l'état local peut dire « attente » dès le premier tap (optimiste sur un
    // compte connu privé) : sans cette borne, un doublon sur une base SANS
    // colonne `status` — donc sans trigger, donc sans aucun mécanisme
    // d'acceptation — figerait « Demande envoyée » pour toujours.
    if (!status && dup && window._followsSansStatut !== true && typeof etatSuivi === "function" && etatSuivi(targetId) === "attente") status = "pending";
    if (!status) status = "accepted";
    try { window.tel && tel.settle(_cid, "saved", ok, res && res.error); } catch (e) {}
    // ⚠️ La notification ne part QUE si la relation existe vraiment, et seulement
    // si on vient de la créer. Hors de toute condition, elle annonçait un suivi
    // qu'un refus RLS avait empêché — et un doublon (état local périmé) renotifiait
    // à chaque nouvelle tentative.
    // Depuis la migration du 2026-09-11, la LIGNE `notifications` est écrite par le
    // serveur (`follows_notifier`, identifiant déterministe, infalsifiable) : le
    // client n'envoie que le PUSH. Tant que la base n'a pas la colonne `status`
    // (migration pas encore collée), il n'y a pas de trigger non plus : on écrit
    // la ligne comme avant — le client fonctionne dans les DEUX états.
    if (ok && !dup && targetId && targetId !== MY_UID) {
      const texte = status === "pending" ? "souhaite s'abonner à ton compte privé" : "a commencé à te suivre";
      const kind = status === "pending" ? "follow_request" : "follow";
      if (window._followsSansStatut === true) { if (typeof supaInsertNotif === "function") supaInsertNotif(targetId, kind, MY_UID, texte); }
      else _pousserPushNotif(targetId, kind, _texteNotifDeMoi(texte));
    }
    return { ok: ok, status: ok ? status : null, dup: !!dup };
  } catch(e) { try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return { ok: false, status: null }; }
}

// ── La CIBLE d'une demande accepte ou refuse (compte privé) ──────────────────
// Accepter = UPDATE de la ligne `follows` (policy `follows_accepter` : la cible
// seule, vers 'accepted' seulement). Le SDK ne LÈVE PAS sur un refus RLS : on lit
// `{ error }` ET le nombre de lignes — 0 ligne = la demande n'existe plus.
async function accepterDemandeAbonnement(fromId, notifId) {
  if (!fromId || !MY_UID) return false;
  try {
    const res = await supa.from("follows").update({ status: "accepted" })
      .eq("follower_id", fromId).eq("following_id", MY_UID).select("status");
    if (res && res.error) { toast("Impossible d'accepter pour le moment"); return false; }
    if (!res || !res.data || !res.data.length) { toast("Cette demande n'existe plus"); _demandeAbonnementTraitee(notifId, "expirée"); return false; }
    _demandeAbonnementTraitee(notifId, "acceptée");
    toast("Demande acceptée");
    // La ligne `notifications` est écrite par `follows_notifier` (UPDATE pending →
    // accepted) ; d'ici ne part que le push.
    _pousserPushNotif(fromId, "follow", _texteNotifDeMoi("a accepté ta demande d'abonnement"));
    return true;
  } catch (e) { toast("Impossible d'accepter pour le moment"); return false; }
}
async function refuserDemandeAbonnement(fromId, notifId) {
  if (!fromId || !MY_UID) return false;
  try {
    const res = await supa.from("follows").delete().eq("follower_id", fromId).eq("following_id", MY_UID);
    if (res && res.error) { toast("Impossible de refuser pour le moment"); return false; }
    _demandeAbonnementTraitee(notifId, "refusée");
    toast("Demande refusée");
    return true;
  } catch (e) { toast("Impossible de refuser pour le moment"); return false; }
}
// Le verdict vit dans l'ÉTAT DU COMPTE (synchronisé), pas sur l'objet notification :
// `mergeSupaNotifs` remplace celui-ci à chaque relecture serveur, et les deux
// boutons réapparaîtraient sur une demande déjà tranchée.
function _demandeAbonnementTraitee(notifId, verdict) {
  if (!notifId) return;
  state.user.demandesAbonnementTraitees = state.user.demandesAbonnementTraitees || {};
  state.user.demandesAbonnementTraitees[notifId] = { verdict: verdict || "traitée", at: Date.now() };
  const n = (state.notifications || []).find(x => x.id === notifId);
  if (n) n.unread = false;
  try { saveState(); } catch (e) {}
  try { renderBell(); } catch (e) {}
  const list = document.querySelector(".notif-list");
  if (list) list.innerHTML = _notifListHtml(state.notifications);
}

async function supaUnfollowUser(targetId) {
  // Un visiteur (pas un uuid) n'a aucune ligne `follows` : son retrait est local,
  // et réussi. Sans cette garde, l'échec forcé du DELETE faisait REVENIR le suivi
  // depuis que l'appelant lit le verdict (ETAT-08).
  if (typeof _compteAuthReel === "function" && !_compteAuthReel()) return { ok: true, local: true };
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("unfollow_user", { target: targetId }); } catch (e) {}
  try {
    const res = await supa.from("follows").delete().eq("follower_id", MY_UID).eq("following_id", targetId).select("following_id");
    let ok = !!(!res || !res.error);
    // ⚠️ 0 LIGNE N'EST UN SUCCÈS QUE SOUS LA SESSION DE CE COMPTE (ETAT-08 / ETAT-05) :
    // sous une session morte, la RLS filtre le DELETE sans erreur. Déjà plus suivi
    // (0 ligne sous MA session) reste un succès : l'état voulu est atteint.
    if (ok && res && Array.isArray(res.data) && res.data.length === 0 && supa.auth && supa.auth.getSession) {
      try {
        const ses = await supa.auth.getSession();
        const su = ses && ses.data && ses.data.session && ses.data.session.user;
        if (!su || su.id !== MY_UID) ok = false;
      } catch (e) { ok = false; }
    }
    try { window.tel && tel.settle(_cid, "saved", ok, res && res.error); } catch (e) {}
    // ⚠️ LE VERDICT REMONTE (2026-09-22). Cette fonction avalait `{ error }` et
    // ne rendait RIEN : un DELETE refusé (RLS, réseau) laissait l'écran annoncer
    // « Demande annulée » pendant que la demande vivait encore côté serveur —
    // l'image MIROIR exacte du défaut rapporté ce jour-là, sur la branche
    // destructrice. Le SDK ne LÈVE PAS sur un refus : on lit `{ error }`.
    return { ok: ok };
  } catch(e) { try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return { ok: false }; }
}

async function supaLoadFollowing() {
  if (!_compteAuthReel()) return [];   // lecture « de moi » : voir supaLoadMyConversations
  // Heure de DÉPART de la lecture : tout compte suivi / désabonné / demandé APRÈS
  // elle est plus frais en local que dans cette réponse (voir plus bas).
  const debut = Date.now();
  try {
    let res = null;
    if (window._followsSansStatut !== true) {
      res = await supa.from("follows").select("following_id,status").eq("follower_id", MY_UID);
      if (res && res.error && _erreurColonneStatutAbsente(res.error)) { window._followsSansStatut = true; res = null; }
    }
    if (!res) res = await supa.from("follows").select("following_id").eq("follower_id", MY_UID);
    // ⚠️ `null` SUR UN ÉCHEC, `[]` POUR « AUCUN SUIVI » (ETAT-08, audit du 2026-11-10) :
    // l'appelant ne pouvait pas distinguer une panne d'une liste vide, et ne faisait
    // donc qu'AJOUTER — un désabonnement revenait au démarrage suivant.
    if (!res || res.error) return null;
    const lignes = res.data || [];
    // Les demandes EN ATTENTE ne sont pas des abonnements : elles n'entrent ni
    // dans « Suivis » ni dans le verrou du profil visité, mais le bouton les dit.
    const enAttente = lignes.filter(r => r.status === "pending").map(r => r.following_id);
    const acceptes = lignes.filter(r => r.status !== "pending").map(r => r.following_id);
    // ⚠️ UNE LECTURE PARTIE AVANT UN GESTE NE L'EFFACE PAS (2026-11-27). Mesuré :
    // « Suivre » touché pendant que cette lecture était en vol (les premières secondes
    // après l'ouverture) — la réponse, antérieure à l'écriture, REMPLAÇAIT la liste des
    // demandes : « Demande envoyée » redevenait « Suivre » alors que la demande existait
    // en base, et un second toucher la renvoyait. Pour un compte dont l'écriture est en
    // vol, ou s'est terminée APRÈS le départ de cette lecture, l'état LOCAL fait foi (il
    // porte déjà le verdict du serveur) ; pour tous les autres, la base fait foi.
    // Les demandes sont fusionnées ICI (aucune attente entre la réponse et cette
    // écriture). La liste des suivis, elle, est rendue BRUTE avec l'heure de départ
    // de la lecture (`_luA`) : c'est `_fusionnerSuivisServeur` qui l'applique, plus
    // tard, et c'est À CE MOMENT-LÀ que « récent » doit être jugé.
    acceptes._luA = debut;
    if (!state || !state.user) return acceptes;
    const localAttente = state.user.followingPending || [];
    state.user.followingPending = [...new Set([
      ...enAttente.filter(id => !_suiviLocalFaitFoi(id, debut)),
      ...localAttente.filter(id => _suiviLocalFaitFoi(id, debut)),
    ])];
    return acceptes;
  } catch(e) { return null; }
}
// Face à une lecture partie à `debut`, l'état LOCAL d'un compte fait foi quand son
// écriture est en vol, ou s'est terminée après ce départ (la réponse ne peut pas la
// connaître). Sans heure de départ, seule l'écriture en vol compte.
function _suiviLocalFaitFoi(id, debut) {
  const enVol = (typeof _ecritureSuiviEnCours !== "undefined" && _ecritureSuiviEnCours) || {};
  const finA = (typeof _ecritureSuiviFinA !== "undefined" && _ecritureSuiviFinA) || {};
  return !!enVol[id] || (Number(debut) > 0 && Number(finA[id]) >= Number(debut));
}

// ---- MODÉRATION : BLOCAGE / SIGNALEMENT ----
// Modération : un blocage qui échoue en silence laisse l'utilisateur exposé à
// quelqu'un qu'il croit avoir bloqué — l'échec le plus coûteux à ne pas voir.
async function supaBlockUser(targetId) {
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("block_user", { target: targetId }); } catch (e) {}
  try {
    const res = await supa.from("blocks").insert({ blocker_id: MY_UID, blocked_id: targetId, created_at: new Date().toISOString() });
    const dup = res && res.error && String(res.error.code) === "23505";  // déjà bloqué = état voulu atteint
    const ecrit = !!(!res || !res.error || dup);
    try { window.tel && tel.settle(_cid, "saved", ecrit, res && res.error); } catch (e) {}
    // ⚠️ LE VERDICT REMONTE (MOD-04, 2026-09-14) : `blockUser` annonçait « bloqué »
    // sans le lire. Refus RLS, réseau, session expirée → false, et l'appelant
    // ANNULE son affichage optimiste. Le retrait d'abonné ci-dessous est un
    // complément : son échec ne défait pas un blocage réellement écrit.
    if (!ecrit) { console.warn("blocage refusé —", res && res.error && res.error.message); return false; }

    // ⚠️ RETIRER LA PERSONNE DE MES ABONNÉS — sans ça, bloquer ne retire aucun accès.
    //
    // `blockUser` supprimait bien MON abonnement vers elle, mais pas le SIEN vers
    // moi. Or la visibilité d'un compte privé est décidée côté serveur par
    // `post_is_visible`, qui accorde l'accès sur exactement cette ligne :
    //     exists (select 1 from follows f
    //             where f.follower_id = auth.uid() and f.following_id = p.author_id)
    // Un compte privé qui bloquait un abonné continuait donc de lui montrer tous
    // ses posts — c'est-à-dire précisément ce que bloquer est censé empêcher, et
    // dans le seul scénario où ça compte vraiment.
    //
    // La base l'autorisait déjà : `follows` porte une policy DELETE
    // `following_id = auth.uid()`, faite pour qu'on puisse retirer un abonné.
    // Le client ne s'en servait simplement pas.
    const rf = await supa.from("follows").delete().eq("following_id", MY_UID).eq("follower_id", targetId);
    // Le SDK ne LÈVE PAS sur un refus RLS : sans lire `{ error }`, l'échec serait
    // invisible et le blocage paraîtrait complet alors qu'il ne l'est pas.
    // ⚠️ MOD-04 (2026-09-15) : ce retrait n'est plus ce qui FERME l'accès — la base
    // le fait (`abonne_accepte_non_bloque`, migration du 15/09 : un abonné bloqué
    // ne lit plus le contenu privé, ligne `follows` ou pas). Son échec est tracé,
    // pour que la sentinelle le voie, et le blocage reste vrai.
    if (rf && rf.error) { console.warn("blocage : retrait d'abonné refusé —", rf.error.message); try { if (typeof diagLog === "function") diagLog("blocage retrait abonné KO " + String(rf.error.code || rf.error.message || "?")); } catch (e) {} }
    return true;
  } catch(e) { try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return false; }
}
// Renvoie true seulement si le déblocage a réellement eu lieu : `state.user.blocked`
// pilote le filtrage des contenus, commentaires, messages et notifications — un
// déblocage cru à tort réapparaissait bloqué à la prochaine réhydratation.
async function supaUnblockUser(targetId) {
  try {
    const res = await supa.from("blocks").delete()
      .eq("blocker_id", MY_UID).eq("blocked_id", targetId).select("blocked_id");
    return _writeVerdict(res, { label: "déblocage" }).ok;
  } catch(e) { console.warn("déblocage :", e && e.message); return false; }
}
async function supaLoadBlocks() {
  if (!_compteAuthReel()) return [];   // lecture « de moi » : voir supaLoadMyConversations
  try {
    const { data, error } = await supa.from("blocks").select("blocked_id").eq("blocker_id", MY_UID);
    if (error) return null;   // ETAT-08 : une panne n'est pas « aucun blocage »
    return (data || []).map(r => r.blocked_id);
  } catch(e) { return null; }
}
// Renvoie true seulement si le signalement est réellement en base. Sans ce verdict,
// une policy INSERT absente ou cassée faisait disparaître le signalement sans le
// moindre signal — l'utilisateur croyait avoir alerté, personne ne recevait rien.
// Flux « report_content » (2026-11-06, contrats-actions.js) : un signalement
// perdu est un défaut de SÉCURITÉ, pas d'ergonomie — il est désormais jugé au
// pilotage comme un message ou une publication. Ni le motif ni la cible ne
// partent dans la télémétrie : leur nature seule (`cible`), jamais le texte.
async function supaReport(targetType, targetId, reason) {
  let _repCid = null;
  try { if (window.tel && tel.flowStart) _repCid = tel.flowStart("report_content", { cible: String(targetType || "").slice(0, 20) }); } catch (e) {}
  const _repRegle = (ok, err) => { try { if (_repCid && window.tel && tel.settle) tel.settle(_repCid, "saved", ok, err || null); } catch (e) {} _repCid = null; };
  try {
    const res = await supa.from("reports").insert({
      id: "r_" + uid(), reporter_id: MY_UID || null,
      target_type: targetType, target_id: String(targetId || ""),
      reason: String(reason || "").slice(0, 500), created_at: new Date().toISOString(),
    });
    const v = _writeVerdict(res, { label: "signalement" });
    // Signaler deux fois la même passion : l'index unique par personne répond
    // 23505 — « le cas le plus fréquent » (app-04). C'est une règle, pas une panne.
    const code = v.ok ? null : String(v.error && v.error.code) === "23505" ? "doublon" : (typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(v.error) : null);
    _repRegle(v.ok, code ? { code, message: code } : v.error);
    // LOT-26 (TRA-C18) : le motif du dernier refus, lu par `messageSignalement`
    // (app-04) — « déjà signalé » n'est pas une panne.
    window._dernierSignalementMotif = code;
    return v.ok;
  } catch(e) {
    console.warn("signalement :", e && e.message);
    window._dernierSignalementMotif = null;
    const code = typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(e) : null;
    _repRegle(false, code ? { code, message: code } : e);
    return false;
  }
}

// ---- STORIES : VUES SYNCHRONISÉES (cross-appareil) ----
// ═══ J'AIME, « VU PAR », COMMENTAIRES D'UNE STORY (2026-11-14) ═════════════
// Tables `story_likes` / `story_comments` et la policy « Vu par » de
// `story_views` : migration_story_interactions_2026-11-14.sql. Tant qu'elle
// n'est pas appliquée, la base répond 42P01 / PGRST205 : `_storyIxDispo`
// passe à faux et la visionneuse garde son repli (j'aime et réactions en
// message direct). Seules les stories RÉELLES (`fromSupabase`) d'un COMPTE en
// ont : une story d'exemple n'a pas de ligne en base.
var _storyIxDispo = null; // null = inconnu, true = tables présentes, false = absentes
function _storyIxAbsente(err) {
  if (!err) return false;
  var code = String(err.code || "");
  var m = String(err.message || "");
  return code === "42P01" || code === "PGRST205" || /story_(likes|comments)/.test(m) && /does not exist|schema cache|introuvable/i.test(m);
}
function _storyIxNoter(res) {
  if (res && res.error && _storyIxAbsente(res.error)) { _storyIxDispo = false; return false; }
  if (res && !res.error) _storyIxDispo = true;
  return true;
}
function storyIxPossible(s) {
  return _storyIxDispo !== false && !!(s && s.fromSupabase && s.id)
    && !!window._supaReal && typeof supa !== "undefined" && !!supa
    && typeof _compteAuthReel === "function" && _compteAuthReel();
}
// J'aime : l'INTENTION locale part telle quelle (jamais re-déduite d'une
// lecture). Rend { ok, absente }.
async function supaStoryAimer(storyId, aime) {
  try {
    var r = aime
      ? await supa.from("story_likes").upsert({ story_id: String(storyId), user_id: MY_UID }, { onConflict: "story_id,user_id", ignoreDuplicates: true })
      : await supa.from("story_likes").delete().eq("story_id", String(storyId)).eq("user_id", MY_UID);
    if (!_storyIxNoter(r)) return { ok: false, absente: true };
    if (r.error) { try { diagLog("story_like_refus " + String(r.error.code || "")); } catch (_) {} return { ok: false }; }
    return { ok: true };
  } catch (e) { return { ok: false }; }
}
// Mes j'aime parmi une liste de stories (pour peindre le cœur).
async function supaStoryMesJaime(ids) {
  try {
    if (!ids || !ids.length) return [];
    var r = await supa.from("story_likes").select("story_id").eq("user_id", MY_UID).in("story_id", ids.map(String));
    if (!_storyIxNoter(r) || r.error) return null;
    return (r.data || []).map(function (x) { return x.story_id; });
  } catch (e) { return null; }
}
// Activité de MA story : qui l'a vue, qui l'a aimée.
async function supaStoryActivite(storyId) {
  try {
    var id = String(storyId);
    // D14-01 (2026-11-22) : un appel, la propriété de la story décidée une fois.
    var g = await _lectureGroupee("story_activite", { _story_id: id });
    if (g) {
      if (g.error || !g.data || typeof g.data !== "object") return { erreur: true };
      return {
        vues: (Array.isArray(g.data.vues) ? g.data.vues : []).filter(function (v) { return v && v.user_id !== MY_UID; }).map(function (v) { return { userId: v.user_id, at: supaTs(v.seen_at) }; }),
        jaime: (Array.isArray(g.data.jaime) ? g.data.jaime : []).filter(function (u) { return typeof u === "string"; }),
      };
    }
    var rv = await supa.from("story_views").select("user_id, seen_at").eq("story_id", id).order("seen_at", { ascending: false }).limit(500);
    var rl = await supa.from("story_likes").select("user_id").eq("story_id", id).limit(1000);
    if (!_storyIxNoter(rl)) return { absente: true };
    if (rv.error || rl.error) return { erreur: true };
    return {
      vues: (rv.data || []).filter(function (v) { return v.user_id !== MY_UID; }).map(function (v) { return { userId: v.user_id, at: supaTs(v.seen_at) }; }),
      jaime: (rl.data || []).map(function (l) { return l.user_id; }),
    };
  } catch (e) { return { erreur: true }; }
}
async function supaStoryCommentaires(storyId) {
  try {
    // D14-01 (2026-11-22) : propriété et visibilité de la story décidées une fois.
    var g = await _lectureGroupee("story_commentaires_lire", { _story_id: String(storyId), _limite: 300 });
    var r = g || await supa.from("story_comments").select("id, author_id, content, created_at").eq("story_id", String(storyId)).order("created_at", { ascending: true }).limit(300);
    if (!g && !_storyIxNoter(r)) return { absente: true };
    if (r.error) return { erreur: true };
    return { liste: (r.data || []).map(function (c) { return { id: c.id, authorId: c.author_id, text: c.content || "", at: supaTs(c.created_at) }; }) };
  } catch (e) { return { erreur: true }; }
}
async function supaStoryNbCommentaires(storyId) {
  try {
    // D14-01 (2026-11-22) : un compte en un appel, sans contrôle de visibilité par ligne comptée.
    var g = await _lectureGroupee("story_nb_commentaires", { _story_id: String(storyId) });
    if (g) return (!g.error && typeof g.data === "number") ? g.data : null;
    var r = await supa.from("story_comments").select("id", { count: "exact", head: true }).eq("story_id", String(storyId));
    if (!_storyIxNoter(r) || r.error) return null;
    return typeof r.count === "number" ? r.count : null;
  } catch (e) { return null; }
}
async function supaStoryCommenter(storyId, texte) {
  try {
    var r = await supa.from("story_comments").insert({ story_id: String(storyId), author_id: MY_UID, content: texte }).select("id, created_at");
    if (!_storyIxNoter(r)) return { absente: true };
    if (r.error || !r.data || !r.data.length) { try { diagLog("story_commentaire_refus " + String((r.error && r.error.code) || "0")); } catch (_) {} return { ok: false }; }
    return { ok: true, id: r.data[0].id, at: supaTs(r.data[0].created_at) };
  } catch (e) { return { ok: false }; }
}
async function supaStorySupprimerCommentaire(id) {
  try {
    var r = await supa.from("story_comments").delete().eq("id", String(id)).select("id");
    if (r.error || !r.data || !r.data.length) return false;
    return true;
  } catch (e) { return false; }
}

// Table story_views (story_id, user_id) : quelles stories J'AI vues, pour que
// les anneaux vus/non-vus (Instagram) survivent au changement d'appareil.
// Les ids des stories seed (« s1 »…) y passent aussi : mêmes ids partout →
// leur état vu se synchronise comme les vraies. RLS : chacun ne lit/écrit
// que ses propres lignes.
async function supaMarkStoryView(storyId) {
  // Même famille : la vue d'une story s'écrit sous `auth.uid()` (17 × 401,
  // 0 compte). Les anneaux vus/non-vus d'un visiteur vivent dans son état
  // local — rien n'est perdu à ne pas les pousser.
  if (!window._supaReal || !_compteAuthReel() || !storyId) return;
  try {
    await supa.from("story_views").upsert(
      { story_id: String(storyId), user_id: MY_UID },
      { onConflict: "story_id,user_id", ignoreDuplicates: true }
    );
  } catch (e) {}
}
async function supaLoadStoryViews() {
  // Lecture « de moi » : voir supaLoadMyConversations. L'écriture voisine
  // (`supaMarkStoryView`) était déjà gardée par `_compteAuthReel`, la lecture non.
  if (!window._supaReal || !_compteAuthReel()) return [];
  try {
    const { data } = await supa.from("story_views").select("story_id").eq("user_id", MY_UID);
    return (data || []).map(r => r.story_id);
  } catch (e) { return []; }
}

// ---- EVENT JOINING / RSVP / LISTE D'ATTENTE / CHECK-IN ----
// `rsvp` : 'going' | 'maybe' | 'declined' | 'waitlist'. La PK est (event_id,user_id)
// → on tente l'UPDATE d'abord, puis l'INSERT (l'inverse générerait une erreur de
// doublon à chaque changement d'avis).
// Motif du dernier refus d'inscription, posé par le SERVEUR (trigger
// `trg_event_attendees_capacite`, IRL-05) : `complete` / `annulee` / `passee` /
// `introuvable`, ou null. Lu par `setEventRsvp` pour dire la vraie raison plutôt
// que « non enregistrée ».
// ⚠️ TOUS LES MOTIFS QUE LA BASE SAIT DIRE (2026-11-27, relevé au catalogue de
// production : les dix déclencheurs de `event_attendees`). Trois refus n'étaient
// pas reconnus et tombaient sur « réessaie », qu'aucun nouvel essai ne lève :
//  · l'activité SUPPRIMÉE pendant qu'on la regarde — `activite_introuvable` pour
//    « je viens », mais la clé étrangère (23503, la SEULE de la table) pour
//    « peut-être » et la liste d'attente, que la garde de capacité ne juge pas ;
//  · `inscriptions_jour_limite` (`rencontres_prive.inscription_gardee` : 20
//    réponses par jour) → « limite », le code commun de `rate_limit_insert` ;
//  · `organisateur_bloque` (même garde, 42501) → « bloque ». Le MOT ne va jamais
//    à l'écran : la personne lit « plus disponible », comme pour une activité
//    retirée — on ne dit pas à quelqu'un qu'il est bloqué.
// Les codes rendus sont ceux de la liste fermée de `contrats-actions.js`.
function _motifRefusRsvp(error) {
  const m = String((error && error.message) || "");
  const x = /activite_(complete|annulee|passee|introuvable)/.exec(m);
  if (x) return x[1];
  if (/inscriptions_jour_limite/.test(m)) return "limite";
  // n° 212 (2026-11-28, `inscription_gardee`) : une seule redemande après un refus
  // de l'organisation, 24 h après ; aucune après deux. Motifs propres à l'écran —
  // le parcours les compte sous le code fermé « limite » (`_setEventRsvpUn`).
  const r = /redemande_(trop_tot|epuisee)/.exec(m);
  if (r) return "redemande_" + r[1];
  if (/organisateur_bloque/.test(m)) return "bloque";
  if (String((error && error.code) || "") === "23503") return "introuvable";
  return null;
}
async function supaSetEventRsvp(eventId, rsvp) {
  window._irlRefusMotif = null;
  // Le SQLSTATE du dernier refus SANS motif nommé (42501 : policy, activité
  // fermée pour ce compte). `setEventRsvp` s'en sert pour relire l'activité.
  window._irlRefusCode = null;
  try {
    await supaEnsureProfileExists();
    // ⚠️ `.select("event_id")`, jamais `.select()` : un RETURNING * demande AUSSI
    // `feedback`/`rating`/`rated_at`, colonnes que la migration de visibilité
    // (C-04, 2026-11-03) retire au rôle — PostgREST refuse alors l'UPDATE entier
    // (42501), et « je viens » ne s'enregistrerait plus.
    const upd = await supa.from("event_attendees")
      .update({ rsvp: rsvp }).eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    if (!upd.error && upd.data && upd.data.length) return true;
    if (upd.error && _motifRefusRsvp(upd.error)) { window._irlRefusMotif = _motifRefusRsvp(upd.error); return false; }
    const ins = await supa.from("event_attendees")
      .insert({ event_id: eventId, user_id: MY_UID, rsvp: rsvp, created_at: new Date().toISOString() });
    if (!ins.error) return true;
    if (_motifRefusRsvp(ins.error)) { window._irlRefusMotif = _motifRefusRsvp(ins.error); return false; }
    // ⚠️ Un 23505 ici ne prouve QUE l'existence de la ligne, pas que son `rsvp`
    // vaut ce qu'on demande. On arrive dans cette branche parce que l'UPDATE a
    // touché 0 ligne : la ligne existe donc mais la policy l'a filtrée. La
    // considérer comme un succès faisait passer l'utilisateur pour « inscrit »
    // alors qu'il restait en liste d'attente ou en « peut-être ».
    if (String(ins.error.code) === "23505") {
      console.warn("RSVP : la ligne existe mais l'UPDATE n'a touché aucune ligne (policy ?) — rsvp inchangé");
      return false;
    }
    // Colonne `rsvp` absente : repli sur l'ancien modèle (présence = je viens).
    // ⚠️ Sur une colonne INCONNUE seulement (42703 de PostgreSQL, PGRST204 du
    // cache de PostgREST). Le motif `/rsvp/` seul prenait aussi tout message qui
    // CITE la colonne — et le repli écrit une ligne SANS `rsvp`, que la base
    // range en « je viens » : un « peut-être » refusé serait devenu une place prise.
    const _codeIns = String(ins.error.code || "");
    if ((_codeIns === "42703" || _codeIns === "PGRST204") && /rsvp/.test(ins.error.message || "")) {
      const f = await supa.from("event_attendees")
        .insert({ event_id: eventId, user_id: MY_UID, created_at: new Date().toISOString() });
      return !f.error || String(f.error.code) === "23505";
    }
    window._irlRefusCode = _codeIns || null;
    return false;
  } catch(e) { return false; }
}

async function supaJoinEvent(eventId) { return supaSetEventRsvp(eventId, "going"); }

async function supaLeaveEvent(eventId) {
  try {
    // Le résultat n'était jamais lu : la fonction répondait `true` même quand la
    // policy filtrait la suppression — la place restait occupée côté serveur.
    const res = await supa.from("event_attendees").delete()
      .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    return _writeVerdict(res, { label: "désinscription d'événement" }).ok;
  } catch(e) { return false; }
}

// Pointage d'arrivée sur place (check-in).
async function supaCheckInEvent(eventId) {
  window._irlRefusMotif = null;
  try {
    // `expectRows` : pointer suppose une ligne d'inscription. Zéro ligne = la
    // personne s'est désinscrite ailleurs, ou la policy filtre — pas un succès.
    // ⚠️ On ne force plus `rsvp = going` (IRL-12) : le pointage n'inscrit pas,
    // et le trigger de capacité refuserait de toute façon au-delà des places.
    const res = await supa.from("event_attendees")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    // `pointage_non_valide` (2026-11-27, migration_rencontrer_serveur) : la base ne laisse
    // plus pointer en direct qu'une participation VALIDÉE (ou l'organisation) — une ligne
    // « je ne peux pas », en attente ou une demande passe par le code d'accueil.
    if (res && res.error) { const m = /pointage_(hors_fenetre|annulee|non_valide)/.exec(String(res.error.message || "")); if (m) window._irlRefusMotif = m[1]; }
    return _writeVerdict(res, { expectRows: true, label: "check-in" }).ok;
  } catch(e) { return false; }
}

// Code d'accueil SECRET d'une activité (IRL-12) : lisible par l'auteur et les
// co-organisateurs seulement (RLS de `event_checkin_secrets`). `null` = pas de
// ligne (activité locale, ou pas organisateur) → l'appelant retombe sur le code
// dérivé, pour les activités de démonstration.
async function supaEventCheckinSecret(eventId) {
  try {
    const res = await supa.from("event_checkin_secrets").select("secret").eq("event_id", eventId).maybeSingle();
    if (res && res.error) return null;
    return (res && res.data && res.data.secret) ? String(res.data.secret) : null;
  } catch (e) { return null; }
}

// Pointage par code, tranché par le SERVEUR (`pointer_par_code`) : verdict
// texte stable — ok · deja_pointe · code_incorrect · hors_fenetre · annulee ·
// non_inscrit · liste_attente · non_connecte · introuvable — ou "erreur".
async function supaPointerParCode(eventId, code) {
  try {
    const res = await supa.rpc("pointer_par_code", { p_event_id: eventId, p_code: String(code || "") });
    if (res && res.error) { console.warn("pointage par code :", res.error.message); return "erreur"; }
    return (res && typeof res.data === "string") ? res.data : "erreur";
  } catch (e) { return "erreur"; }
}

// Retour d'expérience : note 1-5 + mot libre sur MA ligne event_attendees
// (colonnes ajoutées par migration_event_feedback.sql, appliquée en prod). La
// policy UPDATE « owner » existante suffit — rien à assouplir.
// ⚠️ Si les colonnes manquaient (base pas encore migrée), on retire `feedback`
// puis on retente en note seule, comme le fait supaPublishEvent pour ses colonnes.
async function supaRateEvent(eventId, rating, feedback) {
  window._noteRefusMotif = null;
  try {
    const payload = { rating: rating, feedback: feedback || null, rated_at: new Date().toISOString() };
    let res = await supa.from("event_attendees").update(payload)
      .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    if (res.error && /column .* does not exist/i.test(res.error.message || "")) {
      res = await supa.from("event_attendees").update({ rating: rating })
        .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    }
    // ⚠️ LA BASE TRANCHE QUI PEUT NOTER (2026-11-27, migration_rencontrer_serveur) :
    // `note_avant_fin` (activité pas terminée, ou annulée) et `note_sans_participation`
    // (ni pointé·e, ni participation validée). Le motif est gardé pour le message :
    // « réessaie » laissait croire à une panne qu'un nouvel essai réparerait.
    if (res && res.error) { const m = /note_(avant_fin|sans_participation)/.exec(String(res.error.message || "")); if (m) window._noteRefusMotif = m[1]; }
    // Noter suppose une ligne de participation : zéro ligne = note non enregistrée,
    // elle disparaissait au rechargement après avoir été annoncée comme prise.
    return _writeVerdict(res, { expectRows: true, label: "note d'événement" }).ok;
  } catch (e) { return false; }
}

// Agrégat des notes d'un événement : { avg, count }. Null si indisponible.
// ⚠️ L'AGRÉGAT SE CALCULE EN BASE (C-04, 2026-11-03) : la RPC `notes_evenement`
// rend la moyenne et le nombre sans livrer QUI a mis quelle note — la colonne
// `rating` n'est plus lisible par le rôle depuis la migration de visibilité.
// ⚠️ `avg` PEUT VALOIR `null` sur ce chemin, et il le RESTE : sous 3 notes de
// participants (hors organisation), la base donne le nombre sans la moyenne,
// qui isolerait la note de quelqu'un. Le convertir en 0 faisait peindre cinq
// étoiles vides et « 0 · 2 avis » (`_eventRatingSummaryHtml`, app-07, lit
// `null` comme « pas encore de moyenne »).
// Transition : RPC absente (PGRST202, base pas encore migrée) → lecture
// d'avant sur la colonne, qui marche tant que la migration n'est pas passée
// (et calcule la moyenne comme avant, quel que soit le nombre de notes).
async function supaLoadEventRatings(eventId) {
  // Même porte que `supaLoadEvents` : son seul appelant n'exige que `_supaReal`,
  // vrai aussi chez un visiteur — ouvrir la fiche d'une rencontre sans compte
  // frappait donc la table fermée. `null` = « indisponible », déjà géré.
  if (!_attendeesLisibles()) return null;
  try {
    // Mémo « RPC absente » d'UNE HEURE, comme `participants_compte` (voir
    // `_memoRpcAbsenteActif`) : la migration passée, la moyenne revient sans
    // rechargement.
    if (!_memoRpcAbsenteActif("_notesEvenementAbsente")) {
      const r = await supa.rpc("notes_evenement", { p_event_id: eventId });
      if (r && !r.error) {
        const d = (r.data && typeof r.data === "object") ? r.data : {};
        const count = Number(d.count) || 0;
        const moyenne = (d.avg == null || d.avg === "") ? NaN : Number(d.avg);
        return { avg: (count && Number.isFinite(moyenne)) ? moyenne : null, count: count };
      }
      if (String((r && r.error && r.error.code) || "") !== "PGRST202") return null;
      _memoRpcAbsentePoser("_notesEvenementAbsente");
    }
    const { data, error } = await supa.from("event_attendees")
      .select("rating").eq("event_id", eventId).not("rating", "is", null);
    // ⚠️ Un 42501 ICI vise la COLONNE `rating` (retirée au rôle), pas la table :
    // il ne doit pas poser le mémo qui ferait taire toutes les lectures de
    // participants pour la session. Les autres refus (jeton) le posent comme avant.
    if (error) { if (String(error.code || "") !== "42501") _attendeesRefusMemorise(error, "supaLoadEventRatings"); return null; }
    const notes = (data || []).map(r => r.rating).filter(n => typeof n === "number");
    if (!notes.length) return { avg: 0, count: 0 };
    return { avg: notes.reduce((a, b) => a + b, 0) / notes.length, count: notes.length };
  } catch (e) { return null; }
}

// Les retours écrits (note + mot) d'une activité, pour SON organisation
// (2026-11-27, sujet 208) : `retours_evenement` ne rend des lignes qu'à qui
// `organise_activite`, et rien à tout autre compte. `null` = indisponible
// (refus, RPC absente, réseau) — jamais « aucun retour ».
async function supaLoadEventRetours(eventId) {
  if (!_compteAuthReel() || !eventId) return null;
  try {
    const { data, error } = await supa.rpc("retours_evenement", { p_event_id: eventId });
    if (error) {
      try { if (typeof diagLog === "function") diagLog("retours_evenement : " + (error.code || error.message)); } catch (e) {}
      return null;
    }
    return (Array.isArray(data) ? data : []).filter(r => r && r.user_id)
      .map(r => ({ user_id: r.user_id, rating: r.rating == null ? null : Number(r.rating), feedback: r.feedback || "", rated_at: r.rated_at || null }));
  } catch (e) { return null; }
}

// Promotion d'un membre de la liste d'attente (place libérée / geste de l'orga).
// ⚠️ LA PROMOTION EST FAITE PAR LA BASE (audit 2026-11-02, B-02 / E-01). L'UPDATE
// de la ligne d'AUTRUI que faisait ce client ne pouvait jamais aboutir : la
// seule policy UPDATE de `event_attendees` est « ma propre ligne » → 0 ligne,
// toujours — la liste d'attente était une impasse, automatique comme manuelle.
// La RPC `promouvoir_attente` (SECURITY DEFINER, migration du 2026-11-02)
// verrouille l'activité, choisit le premier arrivé (ou la personne désignée par
// l'organisation), tranche la capacité et écrit la notification d'origine serveur.
// Rend `false` (rien n'a changé) ou `{ ok:true, userId, notifieeParServeur }`.
//   · `opts.auto` : place libérée par un retrait → la base choisit (p_user_id nul) ;
//     `userId` ne sert alors qu'au chemin de transition.
//   · `{ ok:true, userId:null, anonyme:true }` : la place est DONNÉE, mais la
//     base ne dit pas à qui. Depuis `migration_promotion_discrete_vues_2026-11-03.sql`
//     (R24), elle ne nomme la personne promue qu'à l'organisation de l'activité
//     ou à cette personne : rendu à n'importe quel appelant, le nom livrait, un
//     appel à la fois, la liste de qui vient. C'est un SUCCÈS — le lire comme un
//     refus laissait les compteurs en retard d'un chargement.
// TRANSITION : fonction absente (PGRST202, migration pas encore appliquée) →
// chemin d'avant, pour ne rien casser dans l'intervalle (et il reste honnête :
// zéro ligne = non annoncé).
async function supaPromoteFromWaitlist(eventId, userId, opts) {
  opts = opts || {};
  try {
    if (!window._promotionRpcAbsente) {
      const r = await supa.rpc("promouvoir_attente", { p_event_id: eventId, p_user_id: opts.auto ? null : (userId || null) });
      if (r && !r.error) {
        const d = (r.data && typeof r.data === "object") ? r.data : {};
        if (d.ok === true && d.user_id) return { ok: true, userId: String(d.user_id), notifieeParServeur: true };
        if (d.ok === true) return { ok: true, userId: null, anonyme: true, notifieeParServeur: true };
        try { if (typeof diagLog === "function") diagLog("promotion refusée " + (d.motif || "?") + " " + eventId); } catch (e) {}
        return false;
      }
      const code = String((r && r.error && r.error.code) || "");
      if (code !== "PGRST202") {
        try { if (typeof diagLog === "function") diagLog("promotion KO " + code + " " + String((r.error && r.error.message) || "").slice(0, 80)); } catch (e) {}
        return false;
      }
      window._promotionRpcAbsente = true; // migration pas encore appliquée : chemin d'avant
    }
    if (!userId) return false;
    // La personne a pu quitter la liste d'attente entre la sélection et l'UPDATE :
    // zéro ligne = promotion non appliquée, il ne faut pas l'annoncer.
    const res = await supa.from("event_attendees")
      .update({ rsvp: "going" }).eq("event_id", eventId).eq("user_id", userId).select("event_id");
    return _writeVerdict(res, { expectRows: true, label: "promotion depuis la liste d'attente" }).ok
      ? { ok: true, userId: userId, notifieeParServeur: false } : false;
  } catch(e) { return false; }
}

// Le PREMIER inscrit sur liste d'attente (ordre d'arrivée), ou null.
async function supaFirstWaitlisted(eventId) {
  if (!_attendeesLisibles()) return null;
  try {
    const { data, error } = await supa.from("event_attendees")
      .select("user_id,created_at").eq("event_id", eventId).eq("rsvp", "waitlist")
      .order("created_at", { ascending: true }).limit(1);
    if (error) { _attendeesRefusMemorise(error, "supaFirstWaitlisted"); return null; }
    return (data && data[0]) ? data[0].user_id : null;
  } catch(e) { return null; }
}

// Mes participations AVEC leur état (pour rehydrater les RSVP au boot).
// ══════════════════════════════════════════════════════════════════════════
// LES RETRAITS CONVERGENT : APRÈS UNE LECTURE RÉUSSIE, LA BASE FAIT FOI (ETAT-08)
// ──────────────────────────────────────────────────────────────────────────
// Audit de stabilisation du 2026-11-10. Le démarrage ne faisait qu'AJOUTER ce que
// la base rendait (union) — et les lecteurs rendaient `[]`/`{}` aussi bien sur
// une panne que sur une liste vide, si bien qu'aucun remplacement n'était sûr.
// Un désabonnement, un déblocage, une désinscription faits sur un autre appareil
// (ou hors ligne) revenaient donc au démarrage suivant, et l'appareil qui les
// portait encore les repoussait aux autres par le blob d'état.
// Désormais : un lecteur rend `null` sur un échec (on ne touche à rien) ; sur un
// succès, la liste du serveur REMPLACE la liste locale, sauf :
//   · un identifiant dont l'écriture est EN VOL — l'état local décide, dans les
//     deux sens (suivre comme ne plus suivre) ;
//   · un profil d'EXEMPLE (pas un uuid) — il n'existe pas en base, il reste local.
// ⚠️ LE REMPLACEMENT N'EST SÛR QUE SOUS LA SESSION DE CE COMPTE (revue du 12/11) :
// sous une session morte, la lecture passe en rôle anonyme et rend 0 ligne SANS
// erreur (`blocks` n'est lisible que par son auteur) — remplacer effacerait tous
// les blocages. Sans session vérifiée, on retombe sur l'union d'avant.
async function _sessionEstMoi() {
  try {
    if (typeof supa === "undefined" || !supa || !supa.auth || !supa.auth.getSession) return false;
    var ses = await supa.auth.getSession();
    var su = ses && ses.data && ses.data.session && ses.data.session.user;
    return !!(su && su.id === MY_UID);
  } catch (e) { return false; }
}
function _fusionnerSuivisServeur(ids, remplacer) {
  if (!Array.isArray(ids) || !state || !state.user) return false;
  // « Récent » se juge ICI, au moment d'appliquer (2026-11-27) : entre la réponse du
  // serveur et cette fusion il y a une attente (`_sessionEstMoi`), pendant laquelle un
  // « Suivre » ou un « Ne plus suivre » peut aboutir. `ids._luA` est l'heure de DÉPART
  // de la lecture (posée par `supaLoadFollowing`) ; sans elle, seule l'écriture en vol compte.
  var debut = Number(ids._luA) || 0;
  var local = function (id) { return _suiviLocalFaitFoi(id, debut); };
  var duServeur = ids.filter(function (id) { return !local(id); });
  if (remplacer !== true) { state.user.following = [...new Set([...(state.user.following || []), ...duServeur])]; }
  else {
    state.user.following = [...new Set([
      ...duServeur,
      ...(state.user.following || []).filter(function (id) { return local(id) || !RE_UID_COMPTE.test(String(id)); }),
    ])];
  }
  // FIL-C30 : « Passionnés à découvrir » ne propose pas un compte déjà suivi.
  try { if (window.PassioUIV2 && typeof window.PassioUIV2.rafraichirPassionnes === "function") window.PassioUIV2.rafraichirPassionnes(); } catch (e) {}
  return true;
}
// ⚠️ Rend VRAI seulement si la liste a CHANGÉ (2026-11-12, LOT-13) : elle rendait
// vrai à chaque démarrage, et l'appelant repeignait le fil pour rien, juste après
// le boot — un rendu qui effaçait ce qui venait d'être peint (feed-irl-bridge).
function _signatureBlocages(liste) { return (liste || []).map(String).sort().join("\u0001"); }
function _fusionnerBlocagesServeur(bl, remplacer) {
  if (!Array.isArray(bl) || !state || !state.user) return false;
  var avant = _signatureBlocages(state.user.blocked);
  if (remplacer !== true) { state.user.blocked = [...new Set([...(state.user.blocked || []), ...bl])]; return _signatureBlocages(state.user.blocked) !== avant; }
  var enVol = Object.keys((typeof _ecritureBlocageEnCours !== "undefined" && _ecritureBlocageEnCours) || {});
  state.user.blocked = [...new Set([
    ...bl.filter(function (id) { return enVol.indexOf(id) < 0; }),
    ...(state.user.blocked || []).filter(function (id) { return enVol.indexOf(id) > -1 || !RE_UID_COMPTE.test(String(id)); }),
  ])];
  return _signatureBlocages(state.user.blocked) !== avant;
}
// Une inscription locale à une activité DU SERVEUR, sans ligne en base, est une
// désinscription faite ailleurs (ou une écriture perdue) : elle part. Les
// activités d'exemple, qui n'existent qu'ici, gardent leur réponse locale.
// ⚠️ SAUF LA RÉPONSE QUE LA LECTURE NE PEUT PAS CONNAÎTRE (2026-11-27) : une
// activité dont ma réponse est en vol, ou s'est réglée APRÈS le départ de cette
// lecture (`map._luA`, posée par `supaLoadMyRsvps`), garde son état LOCAL — dans
// les deux sens (ne pas l'effacer, ne pas la réécrire). Sans cela, « Je participe »
// touché dans les premières secondes repassait à « pas inscrit » alors que la base
// venait de l'écrire. Règle et mesure : `_rsvpLocalFaitFoi` (app-07).
function _fusionnerRsvpServeur(map, remplacer) {
  if (!map || typeof map !== "object" || !state || !state.user) return false;
  state.user.eventRsvp = state.user.eventRsvp || {};
  state.user.checkedInEvents = state.user.checkedInEvents || [];
  var debut = Number(map._luA) || 0;
  var local = function (evId) { try { return typeof _rsvpLocalFaitFoi === "function" && _rsvpLocalFaitFoi(evId, debut); } catch (e) { return false; } };
  if (remplacer === true) Object.keys(state.user.eventRsvp).forEach(function (evId) {
    if (map[evId] || local(evId)) return;
    var ev = (typeof _findCanonicalEvent === "function") ? _findCanonicalEvent(evId) : null;
    if (ev && ev.fromSupabase) delete state.user.eventRsvp[evId];
  });
  Object.keys(map).forEach(function (evId) {
    if (local(evId)) return;
    state.user.eventRsvp[evId] = map[evId].rsvp;
    if (map[evId].checkedIn && state.user.checkedInEvents.indexOf(evId) === -1) state.user.checkedInEvents.push(evId);
  });
  state.user.joinedEvents = Object.keys(state.user.eventRsvp)
    .filter(function (k) { return state.user.eventRsvp[k] === "going" || state.user.eventRsvp[k] === "maybe"; });
  return true;
}

// ── Mes réponses suivent la relecture des activités (2026-11-27) ────────────
// Elles n'étaient relues qu'AU DÉMARRAGE : promu de la liste d'attente, retiré
// par l'organisation, ou inscrit depuis un autre appareil, on gardait l'état
// d'avant jusqu'à la relance — et une application installée reste ouverte des
// jours. Elles sont relues avec la liste des activités (à l'entrée sur
// Rencontrer et au retour au premier plan, une fois par minute au plus), par la
// même lecture et la même fusion que le démarrage (`_fusionnerRsvpServeur`, qui
// respecte un geste en vol). Pas pendant le démarrage, qui les lit lui-même, ni
// dans les 30 s qui suivent une lecture. Rend vrai si l'écran doit être repeint.
let _mesReponsesLuesA = 0;
async function _rafraichirMesReponses(lecture) {
  if (window._supaInitTerminee !== true || !_compteAuthReel() || !_attendeesLisibles()) return false;
  if (Date.now() - _mesReponsesLuesA < 30000) return false;
  const signature = function () {
    const r = (state && state.user && state.user.eventRsvp) || {};
    return Object.keys(r).sort().map(function (k) { return k + "=" + r[k]; }).join("&");
  };
  const avant = signature();
  const map = await supaLoadMyRsvps();
  if (!map || lecture.etat !== state || lecture.compte !== MY_UID) return false;
  const sure = await _sessionEstMoi();   // remplacer n'est sûr que sous la session de ce compte (ETAT-08)
  if (lecture.etat !== state || lecture.compte !== MY_UID) return false;
  if (!_fusionnerRsvpServeur(map, sure) || signature() === avant) return false;
  saveState();
  return true;
}

async function supaLoadMyRsvps() {
  // ⚠️ CE CHEMIN COÛTAIT DEUX REFUS, PAS UN : `if (error) throw error` tombait
  // dans le repli ci-dessous, qui REFAISAIT la même requête refusée. Sans compte
  // réel, le filtre `user_id = MY_UID` ne pourrait de toute façon rendre aucune
  // ligne utile — et `{}` est déjà ce que la fonction rend quand elle échoue.
  // Un visiteur n'a aucune inscription (`{}`) ; un COMPTE dont la lecture est
  // refusée (mémo de refus) ne sait pas : `null` (ETAT-08, revue du 12/11).
  if (!_attendeesLisibles()) return _compteAuthReel() ? null : {};
  // Heure de DÉPART de la lecture, portée par la réponse sans en être une clé
  // (non énumérable : `Object.keys` ne la voit pas). Toute réponse posée APRÈS
  // elle est plus fraîche en local que dans ce que la base rend ici
  // (`_fusionnerRsvpServeur`).
  const debut = Date.now();
  const dater = function (o) { try { Object.defineProperty(o, "_luA", { value: debut, enumerable: false }); } catch (e) {} _mesReponsesLuesA = Date.now(); return o; };
  try {
    const { data, error } = await supa.from("event_attendees")
      .select("event_id,rsvp,checked_in_at").eq("user_id", MY_UID);
    // Un refus est définitif : on ne passe PAS au repli « sans la colonne rsvp ».
    // ETAT-08 : un refus ou une panne rend `null` — « je ne sais pas », jamais « aucune inscription ».
    if (error && _attendeesRefusMemorise(error, "supaLoadMyRsvps")) return null;
    if (error) throw error;
    const out = {};
    (data || []).forEach(r => { out[r.event_id] = { rsvp: r.rsvp || "going", checkedIn: !!r.checked_in_at }; });
    return dater(out);
  } catch(e) {
    // Repli sans la colonne rsvp.
    try {
      const { data, error } = await supa.from("event_attendees").select("event_id").eq("user_id", MY_UID);
      if (error) { _attendeesRefusMemorise(error, "supaLoadMyRsvps (repli sans rsvp)"); return null; }
      const out = {};
      (data || []).forEach(r => { out[r.event_id] = { rsvp: "going", checkedIn: false }; });
      return dater(out);
    } catch(e2) { return null; }
  }
}

async function supaLoadJoinedEvents() {
  const rsvps = (await supaLoadMyRsvps()) || {};
  // « Inscrit » = je viens ou peut-être (pas les refus ni la liste d'attente).
  return Object.keys(rsvps).filter(id => rsvps[id].rsvp === "going" || rsvps[id].rsvp === "maybe");
}

// ---- ALBUM D'ÉVÉNEMENT : posts rattachés à un événement ----
async function supaLoadEventPosts(eventId) {
  try {
    let { data, error } = await supa.from("posts")
      .select("id,author_id,content,media_url,shared_data,created_at,event_id").eq("event_id", eventId).order("created_at", { ascending: false }).limit(40);
    if (error) return [];
    data=await passioMediaProteges.projeterHeritageLignes(data||[]);
    const profs = await _resolveProfilesByIds((data || []).map(r => r.author_id));
    return (data || []).map(r => ({
      id: r.id, authorId: r.author_id,
      authorName: (profs[r.author_id] || {}).username || "Passionné",
      text: r.content || "", image: passioMediaProteges.parser(r.media_url)?(passioMediaProteges.presentation(r)||{}).image||null:r.media_url||null,
      createdAt: supaTs(r.created_at), eventId: r.event_id,
    }));
  } catch(e) { return []; }
}

// ---- DISCUSSION DE GROUPE DES PARTICIPANTS ----
// Créée à la demande, puis mémorisée dans events.conv_id : tous les inscrits
// rejoignent la même conversation (le levier n°1 de participation réelle).
async function supaCreateEventConversation(ev) {
  if (!ev || !ev.id || !MY_UID) return null;
  try {
    if (await supaEnsureProfileExists() !== true) return null;
    const convId = "evgrp_" + ev.id;
    const r = await supa.from("conversations").insert({
      id: convId, is_group: true,
      group_name: "📍 " + String(ev.title || "Activité").slice(0, 40),
      passion_id: optionalCanonicalPassion(ev.passion), created_by: MY_UID,
    });
    if (!r || (r.error && String(r.error.code) !== "23505")) return null;
    // Prouver aussi l'identité d'une conversation déjà présente (23505).
    const c = await supa.from("conversations").select("id,created_by,is_group")
      .eq("id", convId).single();
    if (!c || c.error || !c.data || c.data.id !== convId ||
        c.data.created_by !== MY_UID || c.data.is_group !== true) return null;
    // Le lien serveur doit exister AVANT le membre : la garde le relit.
    const lien = await supa.from("events").update({ conv_id: convId })
      .eq("id", ev.id).select("id,conv_id").single();
    if (!lien || lien.error || !lien.data || lien.data.id !== ev.id || lien.data.conv_id !== convId) return null;
    const m = await supa.from("conv_members").insert({ conv_id: convId, user_id: MY_UID });
    if (!m || (m.error && String(m.error.code) !== "23505")) return null;
    const preuve = await supa.from("conv_members").select("conv_id,user_id")
      .eq("conv_id", convId).eq("user_id", MY_UID).single();
    if (!preuve || preuve.error || !preuve.data || preuve.data.conv_id !== convId || preuve.data.user_id !== MY_UID) return null;
    return convId;
  } catch(e) { return null; }
}

async function supaJoinEventConversation(convId) {
  if (!convId) return false;
  try {
    const { error } = await supa.from("conv_members").insert({ conv_id: convId, user_id: MY_UID });
    return !error || String(error.code) === "23505";
  } catch(e) { return false; }
}

async function supaLeaveEventConversation(convId) {
  if (!convId) return false;
  try {
    await supa.from("conv_members").delete().eq("conv_id", convId).eq("user_id", MY_UID);
    return true;
  } catch(e) { return false; }
}

// ---- NOTIFICATIONS SUPABASE ----
// Emoji d'une notif dérivé de son `kind` (pas de jointure profiles : voir
// supaLoadNotifications).
function _notifEmoji(kind) {
  return ({ like: "❤️", comment: "💬", follow: "➕", follow_request: "🔒", message: "✉️", mention: "📣", reaction: "😊", event_join: "🤝", event_comment: "💬", event_update: "📝", event_cancelled: "🚫", event_reminder: "⏰", event_invite: "💌", event_feedback: "⭐", live_video: "🔴", cdv_live_step: "📍", moderation: "🛡️" })[kind] || "✨";
}

async function supaLoadNotifications() {
  if (!_compteAuthReel()) return [];   // lecture « de moi » : voir supaLoadMyConversations
  try {
    // ⚠️ NE PAS faire `.select("*, profiles!from_id(...)")` : `notifications.from_id`
    // est une simple colonne TEXT SANS FK vers profiles (cf. supabase_tables.sql)
    // → PostgREST renvoie 400 sur l'embed et la requête échoue toujours en prod.
    // (Bug constaté le 2026-06-17 par le test 2 comptes : 0 notif chargée.) On
    // dérive l'emoji du kind ; le nom de l'émetteur est déjà dans `content`.
    // ⚠️ DEUX LECTURES (2026-12-21) : chaque message prévient désormais, et une
    // discussion bavarde remplissait seule les 30 lignes lues — j'aime, abonnements
    // et rappels n'arrivaient plus jusqu'à la cloche. Les messages se lisent à part.
    const lire = (messages) => {
      let q = supa.from("notifications").select("*").eq("user_id", MY_UID);
      q = messages ? q.eq("kind", "message") : q.neq("kind", "message");
      return q.order("created_at", { ascending: false }).limit(messages ? 40 : 30);
    };
    const [autres, messages] = await Promise.all([lire(false), lire(true)]);
    // UNE des deux en échec = rien de lu : `mergeSupaNotifs` remplace les lignes du
    // serveur par ce qu'on lui rend — une moitié ferait disparaître l'autre de la cloche.
    const error = (autres && autres.error) || (messages && messages.error) || null;
    if (error) { console.warn("supaLoadNotifications:", error.message); return []; }
    const data = ((autres && autres.data) || []).concat((messages && messages.data) || []);
    return (data || []).map(r => ({
      id: r.id, kind: r.kind, fromId: r.from_id, refId: r.ref_id,
      text: r.content || "",
      emoji: _notifEmoji(r.kind),
      createdAt: supaTs(r.created_at),
      unread: !r.seen,
      fromSupabase: true,
    }));
  } catch(e) { return []; }
}

// ── Pagination du feed : rendre 20 de plus, et recharger une page serveur si besoin
window._feedRenderLimit = 20;
window._feedExtraPosts = [];

// Insère un post reçu en TEMPS RÉEL. Renvoie true s'il a été ajouté.
// ⚠️ PLUS AUCUN APPELANT TEMPS RÉEL DEPUIS LE 2026-11-09 (« 📴 ») : la liaison
// `posts` INSERT est retirée, les publications arrivent par le filet du fil.
// Gardée comme la porte d'insertion qui SURVIT au rafraîchissement du filet
// (les suites du fil s'en servent pour poser une publication), et pour un
// direct ciblé futur ; elle ne doit pas redevenir un abonnement à TOUS.
//
// Il ne suffit PAS de l'ajouter à `state.supabasePosts` : `startFeedRefreshLoop`
// fait `state.supabasePosts = posts.concat(extra)`, où `posts` est un instantané
// serveur pris AVANT l'arrivée du post et `extra` ne contient que
// `_feedExtraPosts`. Un post arrivé pendant qu'une requête était en vol était
// donc écrasé par la réponse de cette requête : il s'affichait, puis s'effaçait
// jusqu'au cycle suivant. Auto-réparant, donc jamais signalé comme une perte —
// mais visible, et exactement le scintillement qui fait douter de l'app.
//
// `_feedExtraPosts` est fait pour survivre à cet écrasement (il protégeait déjà
// les pages de pagination) et il est dédupliqué par id à chaque rafraîchissement,
// donc l'y ajouter ne peut pas créer de doublon.
//
// ⚠️ Cette fonction existe pour être TESTABLE : tant que la logique vivait dans
// le callback `postgres_changes`, un test ne pouvait que la recopier — et un test
// qui recopie le code qu'il vérifie ne garde rien.
function feedAddRealtimePost(newPost) {
  if (!newPost || !newPost.id) return false;
  // 🪦 Un post supprimé ici ne doit pas rentrer par le temps réel — et surtout
  // pas dans `_feedExtraPosts`, qui est précisément fait pour SURVIVRE aux
  // rafraîchissements : une entrée que le serveur ne renvoie plus y serait
  // réinjectée à chaque cycle, indéfiniment.
  if (typeof postSupprime === "function" && postSupprime(newPost.id)) return false;
  try {
    state.supabasePosts = state.supabasePosts || [];
    if (state.supabasePosts.find(function (p) { return p.id === newPost.id; })) return false;
    state.supabasePosts.unshift(newPost);
    window._feedExtraPosts = (window._feedExtraPosts || []).concat([newPost]);
    return true;
  } catch (e) { return false; }
}
window.feedAddRealtimePost = feedAddRealtimePost;
// Va chercher la page serveur SUIVANTE du fil et l'ajoute au stock. Extraite de
// `loadMoreFeedPosts` le 2026-11-01 pour être partagée avec
// `completerFilAvecLeReel` — le corps est inchangé. Rend le nombre de
// publications NOUVELLES ajoutées.
async function _chargerPageServeurSuivante(loadedCount) {
  const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
  const cacheGeneration = _profileCacheGeneration, generation = _feedRefreshGeneration;
  let ajoutees = 0;
  // Une tête modifiée peut faire repasser sur une page déjà en mémoire.
  // Traverser au plus trois pages sans nouveauté par geste : pas de clic
  // perdu sur un doublon, et pas de balayage sans borne des données.
  for (let tentative = 0; tentative < 3; tentative++) {
    const pagination = _feedPagination && _feedPagination.owner === owner ? _feedPagination : null;
    const stockAvant = (state.supabasePosts || []).slice();
    const more = await supaLoadPosts(pagination ? pagination.offset : loadedCount, null,
      { generation, ...(pagination && pagination.cursor ? { cursor: pagination.cursor } : {}) });
    if (owner !== (typeof MY_UID !== "undefined" ? MY_UID : null)
        || cacheGeneration !== _profileCacheGeneration || generation !== _feedRefreshGeneration) break;
    const known = new Set((state.supabasePosts || []).map(p => p.id));
    const fresh = more.filter(p => !known.has(p.id));
    // Protéger aussi la queue de l'ancienne première page : elle peut
    // sortir des 20 lignes de tête au prochain rafraîchissement.
    const extras = new Map((window._feedExtraPosts || []).map(p => [p.id, p]));
    stockAvant.concat(fresh).forEach(p => extras.set(p.id, p));
    window._feedExtraPosts = Array.from(extras.values());
    state.supabasePosts = (state.supabasePosts || []).concat(fresh);
    ajoutees += fresh.length;
    if (fresh.length || !window._feedServerMayHaveMore || _feedPagination === pagination) break;
  }
  return ajoutees;
}

async function loadMoreFeedPosts() {
  // ⚠️ UN GESTE EXPLICITE N'EST JAMAIS PERDU DERRIÈRE UN CHARGEMENT AUTOMATIQUE
  // (2026-11-01). `completerFilAvecLeReel` partage `_feedPageLoading` : sans
  // cette attente, un « Charger plus » (ou la sentinelle) tombant pendant sa
  // lecture sortait ici sans rien faire. On attend qu'elle finisse, puis le
  // geste suit son cours — deux lectures ne courent jamais en même temps.
  if (_filReelEnVol) { try { await _filReelEnVol; } catch (e) {} }
  if (window._feedPageLoading) return;
  window._feedPageLoading = true;
  const btn = document.getElementById("feedLoadMoreBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Chargement…"; }
  window._feedRenderLimit = (window._feedRenderLimit || 20) + 20;
  try {
    const loadedCount = (state.supabasePosts || []).length;
    // Si on approche de la fin du stock local et que le serveur peut avoir plus → page suivante
    if (window._feedServerMayHaveMore && window._feedRenderLimit >= loadedCount - 10) {
      await _chargerPageServeurSuivante(loadedCount);
    }
  } catch (e) { console.warn("loadMoreFeedPosts:", e); }
  finally { window._feedPageLoading = false; }
  renderFeed();
}

// ── LE RÉEL AVANT LES EXEMPLES : compléter la fenêtre (2026-11-01) ──────────
// `renderFeed` l'appelle quand des EXEMPLES sont peints alors que le serveur a
// peut-être encore des publications réelles plus anciennes. Sans ce geste,
// celles-ci n'arrivaient qu'au bas de la fenêtre (sentinelle du fenêtrage, ou
// bouton « Charger plus ») : après une vingtaine d'exemples, et insérées
// au-dessus de ce qu'on était en train de lire — le contraire exact de « les
// vrais utilisateurs toujours en haut ».
//
// ⚠️ BORNÉ, et c'est ce qui le rend acceptable : `FIL_REEL_PAGES_MAX` pages
// par compte et par session, une seule lecture en vol (`_feedPageLoading`,
// partagé avec « Charger plus »). Sans borne, un compte dont les passions ne
// croisent AUCUNE publication réelle balaierait toute la table, page après
// page, à chaque rendu. La fenêtre (`_feedRenderLimit`) n'est PAS élargie :
// on remplit le stock, on ne peint pas plus de cartes.
// ⚠️ Un échec se JOURNALISE (diagLog) et se tait : le fil reste peint tel quel,
// les exemples font ce pour quoi ils sont là.
const FIL_REEL_PAGES_MAX = 3;
let _filReelPages = { owner: null, n: 0 };
// La lecture automatique EN VOL, attendue par `loadMoreFeedPosts` (cf. son en-tête).
let _filReelEnVol = null;
async function completerFilAvecLeReel() {
  if (window._feedPageLoading || !window._feedServerMayHaveMore) return false;
  const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
  if (_filReelPages.owner !== owner) _filReelPages = { owner: owner, n: 0 };
  if (_filReelPages.n >= FIL_REEL_PAGES_MAX) return false;
  _filReelPages.n++;
  // ⚠️ Le verrou est posé dans la partie SYNCHRONE : entre ce retour et la
  // première lecture, aucun autre chargement ne peut s'intercaler.
  window._feedPageLoading = true;
  const tache = (async function () {
    try {
      return await _chargerPageServeurSuivante((state.supabasePosts || []).length);
    } catch (e) {
      try { diagLog("fil_reel_avant_exemples: " + (e && e.message ? e.message : e)); } catch (_) {}
      return 0;
    } finally { window._feedPageLoading = false; }
  })();
  _filReelEnVol = tache;
  let ajoutees = 0;
  try { ajoutees = await tache; }
  finally { if (_filReelEnVol === tache) _filReelEnVol = null; }
  // Repeindre seulement s'il y a du nouveau, et seulement si le fil est à
  // l'écran (`scheduleFeedRender` sait les deux).
  if (ajoutees > 0 && typeof scheduleFeedRender === "function") scheduleFeedRender();
  return ajoutees > 0;
}

// ===== SYSTÈME DE REFRESH AUTOMATIQUE DU FEED =====
let _feedRefreshInterval = null;
let _feedRefreshTour = null;
let _feedRefreshInFlight = false;
let _feedRefreshGeneration = 0;
let _feedRefreshRelance = false;

// Signature légère du contenu affichable du fil : id + compteurs visibles.
// Sert à savoir si un refresh de fond apporterait un changement VISIBLE —
// sinon on garde le DOM tel quel (zéro re-render, zéro flash d'images).
function _feedPostsSig(posts) {
  try {
    return (posts || []).map(function(p) {
      // Signature = ce qui change l'affichage : le compte affiché (le total
      // serveur, pas la longueur des deux aperçus) et l'aperçu de tête.
      return p.id + ":" + (_feedRevisionsAffichees.get(p) || "") + ":" + (p.likes || 0) + ":" + nbCommentairesPost(p) + ":" + (((p.comments || [])[0] || {}).id || "") + ":" + ((p.reactions || []).length || 0) + signaturePublicationCitee(p);
    }).join("|");
  } catch (e) { return "err" + Date.now(); }
}

// ══════════════════════════════════════════════════════════════════════════
// ⑩ LE FILET DU FIL RECULE QUAND IL NE TROUVE RIEN (2026-09-20)
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ CE MINUTEUR EST LE COÛT `O(connectés)` PERMANENT DU PRODUIT, et c'est le
// poste que le lot du 20/09 a nommé sans y toucher. Il rejoue `supaLoadPosts()`
// toutes les 60 s chez CHAQUE client visible — et un chargement de fil, ce n'est
// pas une requête mais QUATRE : `posts`, puis les lots `post_likes`,
// `post_comments` et `comment_interactions`. Mesuré en production (canal ①,
// 129 jours) : ~235 000 tours de minuteur, chacun ~10,7 ms de base.
//
// ⚠️ AUJOURD'HUI C'EST PEU — environ 3,4 % du CPU de la base — ET C'EST
// EXACTEMENT POURQUOI IL FAUT LE DIRE JUSTE. Ce coût ne dépend PAS de ce que
// les gens font : il ne dépend QUE du nombre d'onglets ouverts. À 2 000
// connectés, ces quatre requêtes par minute et par personne font **133
// requêtes par seconde d'activité NULLE** — à comparer aux ~400 req/s mesurés
// au banc de charge du 14/09. **Un tiers de la capacité mesurée serait
// consommé avant que quiconque ait fait quoi que ce soit.**
//
// ⚠️ C'EST DEVENU LE CHEMIN PRINCIPAL (2026-11-09) : l'abonnement `posts`
// INSERT est retiré (app-08 « 📴 ») — il poussait chaque publication à TOUS les
// connectés. Tant que le fil est à l'écran, ce minuteur reste donc à 60 s pour
// tout le monde (`filetEstLeSeulChemin`) ; ailleurs il recule, et le retour au
// fil le réveille (`goTo`).
//
// Le pas part de 60 s et s'allonge d'un facteur 1,5 à chaque tour où la
// signature du fil N'A PAS bougé, plafonné à 5 minutes. Il retombe à 60 s dès
// qu'il se passe quelque chose : un changement trouvé, le retour de l'onglet à
// l'écran, ou un événement temps réel.
//
// ⚠️ ON PASSE DE `setInterval` À UNE CHAÎNE DE `setTimeout`, parce qu'un
// intervalle ne peut pas changer de pas. Conséquence à ne pas manquer : la
// branche « onglet masqué » doit REARMER, là où le `return` d'avant laissait
// l'intervalle tourner tout seul. Sans ça le filet meurt au premier passage en
// arrière-plan — on aurait remplacé « trop de requêtes » par « plus aucune ».
// ⚠️ Et un onglet masqué n'ACCUMULE PAS de recul : il se rearme au pas
// courant, et le retour à l'écran remet à 60 s. Reculer pendant qu'on ne
// regarde pas, puis servir lentement au retour, serait le pire des deux.
// Les bornes et la règle de recul vivent dans `filetProchainPas` (app-02),
// autorité PARTAGÉE avec le filet des lives : deux copies d'une même politique
// finissent toujours par diverger sur celle qu'on oublie.
let _feedFiletPas = 60000;
let _feedFiletEchecs = 0;   // tours en échec d'affilée (lot 4 du 2026-11-15, `reculSurErreur`)
let _feedFiletSuspendu = false; // tu par `filetsEnRepos` (app-02), en attente du premier geste

// Reprise au premier geste après le repos : un tour IMMÉDIAT, à la cadence vive.
// Seulement si CE filet s'était tu — sinon il tourne déjà, rien à rattraper.
function _feedFiletReprendre() {
  if (!_feedFiletSuspendu) return;
  _feedFiletSuspendu = false;
  if (!_feedRefreshTour || _feedRefreshInterval === null) return; // boucle arrêtée entre-temps
  _feedFiletPas = filetProchainPas(0, true, false);
  clearTimeout(_feedRefreshInterval);
  _feedRefreshInterval = setTimeout(_feedRefreshTour, 0);
}
window.addEventListener("passio:activite-reprise", _feedFiletReprendre);

// Le seul point qui remet le filet à sa cadence vive. Appelé par le retour à
// l'écran et par les gestionnaires temps réel : il vient de se passer quelque
// chose, donc il peut s'en passer une autre.
function feedFiletReveiller(immediat = false) {
  _feedFiletPas = filetProchainPas(0, true, false);
  if (immediat && window._supaReal && !document.hidden && _feedRefreshTour
      && _feedRefreshInterval !== null && !_feedRefreshInFlight) {
    clearTimeout(_feedRefreshInterval);
    _feedRefreshInterval = setTimeout(_feedRefreshTour, 0);
  }
}
window.feedFiletReveiller = feedFiletReveiller;

function startFeedRefreshLoop() {
  if (_feedRefreshInterval) return;
  const generation = ++_feedRefreshGeneration;
  _feedFiletPas = filetProchainPas(0, true, false);
  const tour = async () => {
    if (generation !== _feedRefreshGeneration) return;
    // Un stop/start peut survenir pendant la requête du cycle précédent.
    // Son achèvement réveillera le NOUVEAU cycle, au lieu de perdre le seul
    // rendez-vous de celui-ci en sortant sur la garde « en vol ».
    if (_feedRefreshInFlight) { _feedRefreshRelance = true; return; }
    // ONGLET VISIBLE SANS GESTE DEPUIS 15 MIN (2026-11-23, `filetsEnRepos`,
    // app-02) : aucune lecture, et AUCUN réarmement — le minuteur échu reste dans
    // `_feedRefreshInterval` (non nul : la boucle est « en marche », un
    // `startFeedRefreshLoop` n'en crée pas une seconde). La reprise au premier
    // geste relance un tour immédiat (`_feedFiletReprendre`).
    if (!document.hidden && typeof filetsEnRepos === "function" && filetsEnRepos()) {
      _feedFiletSuspendu = true;
      return;
    }
    _feedRefreshInFlight = true;
    let vivant = false, echec = false;
    try {
      if (document.hidden) return;                    // onglet en arrière-plan : pas de requête (batterie/quota)
      if (window._rechargementImminent === true) return; // rechargement décidé : la requête serait coupée
      const feedEl = document.getElementById("screen-feed");
      if (!feedEl || !feedEl.classList.contains("active")) return;
      const degradesAvant = window._filComplementsDegradesSeq || 0;
      const reculAvant = window._filComplementsReculSeq || 0;
      let teteServie = 0;
      const posts = await supaLoadPosts(0, null, { generation, propagerErreur: true, teteServie: seq => { teteServie = seq; } });
      // D14-01 : des compteurs en échec (ou en recul) sont un ÉCHEC du tour, pas
      // un calme ni un succès — le tour suivant recule (`reculSurErreur`).
      if ((window._filComplementsDegradesSeq || 0) !== degradesAvant) echec = true;
      if ((window._filComplementsReculSeq || 0) !== reculAvant) echec = true;
      if (generation !== _feedRefreshGeneration) return;
      // Même si les posts sont identiques, une story peut être arrivée. En cas de
      // surcharge du fil, attendre le prochain tour avant cette lecture secondaire.
      if (!echec) rafraichirBandeauStories().catch(() => console.warn("Actualisation du bandeau des stories indisponible"));
      if (posts && (posts.length > 0 || (teteServie && teteServie === _feedTeteDerniereServie))) {
        const extra = (window._feedExtraPosts || []).filter(p => !posts.some(x => x.id === p.id));
        const avant = state.supabasePosts;
        state.supabasePosts = posts.concat(extra);
        // Re-render UNIQUEMENT si le contenu visible a changé : le rebuild
        // périodique du fil (innerHTML complet) faisait flasher images et
        // stories toutes les 60 s même sans aucune nouveauté.
        const sig = _feedPostsSig(state.supabasePosts);
        const changed = sig !== window._feedRefreshSig || sig !== _feedPostsSig(avant);
        window._feedRefreshSig = sig;
        vivant = changed;
        if (changed && feedEl && feedEl.classList.contains("active")) renderFeed();
      }
    } catch (e) {
      // ⚠️ Une panne n'est PAS un calme : le PAS ne recule pas (le retour de la
      // connexion relit vite, `online` réveille le filet). Mais le PROCHAIN TOUR,
      // lui, recule (lot 4 du 2026-11-15, `reculSurErreur`, app-02) : relancer
      // une base saturée au rythme le plus vif entretenait la surcharge.
      try { diagLog("feed_filet", e && e.message); } catch (_e) {}
      vivant = true;
      echec = true;
    } finally {
      _feedRefreshInFlight = false;
      if (_feedRefreshRelance && _feedRefreshTour && _feedRefreshInterval !== null) {
        _feedRefreshRelance = false;
        clearTimeout(_feedRefreshInterval);
        _feedRefreshInterval = setTimeout(_feedRefreshTour, 0);
      } else if (_feedRefreshInterval !== null && generation === _feedRefreshGeneration) {
        // ⚠️ SANS TEMPS RÉEL, CE FILET N'EST PLUS UN FILET : C'EST LE SEUL
        // CHEMIN. Le recul jusqu'à 5 min (2026-09-20) était justifié par « les
        // publications arrivent par le temps réel » — faux pour un visiteur
        // depuis le 2026-09-20, faux pour TOUT LE MONDE depuis le 2026-11-09
        // (plus de liaison `posts` INSERT). Le laisser reculer figerait le fil
        // cinq minutes. On réutilise le contrat existant — « un signe de vie
        // rend la cadence vive » — plutôt que d'inventer une seconde politique :
        // les bornes restent dans `filetProchainPas`, qui n'est pas touchée.
        // ⚠️ BORNÉ AU FIL À L'ÉCRAN : `filetEstLeSeulChemin` (app-02) — voir
        // son commentaire. Pinné partout, ce filet coûtait 4 req/min par onglet
        // visiteur, ×5 du régime d'avant.
        // ⚠️ LOT 4 DU 2026-11-15 (capacité) : épinglé à 60 s tant que le fil
        // était à l'écran, il refaisait chaque minute, pour chaque onglet
        // (visiteurs compris), la page et l'appel groupé des compteurs. Il
        // recule désormais comme les autres, BORNÉ à 3 min quand il est le seul
        // chemin (`filetBorneSeulChemin`, app-02) ; et un tour en échec espace
        // le suivant (`reculSurErreur`) au lieu de le relancer au plus vif.
        const seulChemin = typeof filetEstLeSeulChemin === "function" && filetEstLeSeulChemin();
        _feedFiletPas = filetProchainPas(_feedFiletPas, vivant, document.hidden);
        _feedFiletPas = filetBorneSeulChemin(_feedFiletPas, seulChemin);
        _feedFiletEchecs = echec ? _feedFiletEchecs + 1 : 0;
        _feedRefreshInterval = setTimeout(tour, delaiDeleste(_feedFiletEchecs
          ? reculSurErreur(_feedFiletPas, _feedFiletEchecs, Math.random())
          : _feedFiletPas));
      }
    }
  };
  _feedRefreshTour = tour;
  _feedRefreshInterval = setTimeout(tour, delaiDeleste(_feedFiletPas));
}

function stopFeedRefreshLoop() {
  if (_feedRefreshInterval) {
    clearTimeout(_feedRefreshInterval);
    _feedRefreshInterval = null;
  }
  _feedRefreshTour = null;
  _feedRefreshGeneration++;
  _feedRefreshRelance = false;
  _feedFiletSuspendu = false;
}

// Le retour de l'onglet à l'écran rend sa cadence vive au filet : quelqu'un
// regarde, et ce qui est arrivé pendant l'absence doit remonter tout de suite.
document.addEventListener("visibilitychange", function () {
  if (document.hidden) return;
  feedFiletReveiller(true);
});
// Le réseau revient : le recul sur erreur (lot 4 du 2026-11-15) ne doit pas faire
// attendre des minutes une connexion qui vient de se rétablir.
window.addEventListener("online", function () {
  _feedFiletEchecs = 0;
  if (document.hidden) return;
  if (_feedRefreshInFlight && _feedRefreshTour) _feedRefreshRelance = true;
  else feedFiletReveiller(true);
});

// ═══ ANALYTICS LÉGÈRES ═══
// Fire-and-forget : n'attend pas la réponse, n'affiche aucune erreur.
// Instrumentation des actions clés pour DAU, funnel et features populaires.
// Table analytics_events — appliquée en prod (migration_analytics.sql).
//
// ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE — même famille que la porte 18+
// (`admissionCompteReel`, app-07) et que la création de passion (`uidReel`,
// passions-flat.js). `getMyUserId()` fabrique un `u_<aléatoire>` pour TOUT
// visiteur, or la SEULE policy de la table est
//     analytics_insert_own — INSERT — WITH CHECK (user_id = auth.uid()::text)
// Mesuré en production le 2026-09-09 : depuis l'entrée directe sans compte
// (`first_run_experience_v1`, actif par défaut), chaque visiteur anonyme
// déclenchait donc un refus RLS 42501 à chaque `screen_view` — avalé par le
// `.then(…, function(){})`, donc INVISIBLE dans l'app, et remonté en boucle
// comme « problème » par le centre de pilotage. Le refus n'était pas un bug de
// droits : la ligne n'avait aucun droit d'exister.
//
// ⚠️ ON N'ÉCHAPPE PAS AU PROBLÈME EN ENVOYANT `auth.uid()` : sans session, il
// vaut NULL et la policy refuse tout autant. La bonne garde est en amont — un
// visiteur sans compte n'émet simplement rien.
//
// ⚠️ ET UN UUID NE PROUVE PAS QU'UNE SESSION EST VIVANTE — c'est le second
// étage du même défaut, mesuré en production le 2026-09-09 : 271 refus HTTP
// **401** sur `analytics_events`, 6 appareils, TOUS les écrans, 0 utilisateur
// touché. Un 401 (et non un 403) est la signature de PostgREST pour une
// requête dont le jeton est ABSENT ou INVALIDE :
//   ① `localStorage.passio_uid` porte l'uuid d'un compte, mais la session est
//      finie (déconnexion sur un autre appareil, jeton de rafraîchissement
//      révoqué, stockage du SDK vidé) → le SDK part avec la seule clé anon,
//      `auth.uid()` vaut NULL, la policy refuse ;
//   ② l'onglet dort depuis plus d'une heure : le jeton d'accès a expiré et le
//      SDK ne l'a pas encore rafraîchi.
// `window._supaReal` ne dit QUE « le vrai SDK est chargé », jamais « un compte
// est connecté ». On lit donc la session persistée par le SDK — même source et
// même technique que `telemetry.js`, qui a réglé le sien le 2026-08-15 — et on
// n'émet que si elle est UTILISABLE. Un jeton périmé déclenche un
// rafraîchissement et l'événement est ABANDONNÉ : ces analytics sont
// fire-and-forget, mieux vaut perdre un `screen_view` que rejouer une rafale.
var _analyticsDernierNudge = 0;
function _analyticsNudgeRefresh() {
  var now = Date.now();
  if (now - _analyticsDernierNudge < 15000) return;   // anti-rafale
  _analyticsDernierNudge = now;
  // getSession() est dédupliqué par le verrou interne du SDK → aucun double
  // refresh même si son minuteur d'auto-refresh tourne déjà.
  try {
    if (supa && supa.auth && typeof supa.auth.getSession === "function") {
      var p = supa.auth.getSession();
      if (p && typeof p.then === "function") p.then(function() {}, function() {});
    }
  } catch(e) {}
}

// Session d'auth réellement utilisable POUR CETTE IDENTITÉ : jeton présent,
// non expiré, et portant le même compte que la ligne qu'on s'apprête à écrire.
// ── LA SESSION PERSISTÉE PAR LE SDK — UNE SEULE LECTURE POUR TOUS LES VERDICTS ─
// Le jeton `sb-<ref>-auth-token` EST la session pour supabase-js. Trois surfaces
// ont besoin de le lire (analytics, accusés de lecture, abonnement push) et elles
// n'en tirent PAS le même verdict : l'une veut « le jeton est-il frais ? »,
// l'autre « est-ce bien MON compte ? ». Deux questions, une seule lecture — deux
// copies de ce parsing (v1 vs v2, marge d'horloge) finiraient par diverger, et
// c'est la seconde qu'on oublierait de corriger.
// Rend `null` dès que rien n'est lisible : l'appelant décide quoi en faire, et
// aucun appelant ne durcit sur un inconnu.
function _sessionSdkPersistee() {
  try {
    var cfg = window.PASSIO_SUPABASE;
    if (!cfg || !cfg.url) return null;
    var ref = (String(cfg.url).match(/https?:\/\/([^.]+)\./) || [])[1];
    var raw = ref && localStorage.getItem("sb-" + ref + "-auth-token");
    if (!raw) return null;
    var j = JSON.parse(raw);
    var s = (j && j.currentSession) ? j.currentSession : j;   // v1 vs v2
    return (s && s.access_token) ? s : null;
  } catch (e) { return null; }
}
window._sessionSdkPersistee = _sessionSdkPersistee;

// ⚠️ UN UUID DE LA BONNE FORME PEUT ÊTRE CELUI DU MAUVAIS COMPTE, et c'est le
// SECOND étage de la famille ouverte par #367. `_compteAuthReel()` ne regarde
// que la FORME de `MY_UID` ; les policies, elles, comparent à `auth.uid()`.
// Mesuré en production : `push_subscriptions` → 403 × 17 (dernier le 2026-09-13
// à 05:51) et `conv_reads` → 403 × 2 (05:29), **avec un compte identifié**. Un
// 403 et non un 401 est le discriminant : le jeton est joint et valide, donc ce
// n'est pas la session qui manque — c'est l'identité écrite qui n'est pas la
// sienne (appareil repris par un autre compte, `passio_uid` survivant).
// ⚠️ ON NE RÉPOND `true` QUE SUR UNE DIVERGENCE PROUVÉE : session illisible,
// absente ou sans `user.id` → `false`, l'écriture part comme avant. Durcir sur
// un inconnu casserait des écritures légitimes pour une cause supposée.
function _identiteDivergeDeLaSession(uid) {
  try {
    var s = _sessionSdkPersistee();
    var suid = s && s.user && s.user.id;
    return !!(suid && uid && String(suid) !== String(uid));
  } catch (e) { return false; }
}
window._identiteDivergeDeLaSession = _identiteDivergeDeLaSession;

function _analyticsSessionUtilisable(uid) {
  try {
    var s = _sessionSdkPersistee();
    if (!s) return false;                          // ① aucune session : on n'émet rien
    var expMs = (typeof s.expires_at === "number") ? s.expires_at * 1000 : 0;
    if (expMs && Date.now() >= expMs - 10000) {     // ② marge d'horloge 10 s
      _analyticsNudgeRefresh();
      return false;
    }
    var suid = (s.user && s.user.id) || null;
    // Identité divergente = ligne refusée à coup sûr (WITH CHECK user_id =
    // auth.uid()). Un id illisible ne bloque pas : on ne durcit pas au-delà
    // de ce qu'on sait.
    return !suid || suid === uid;
  } catch(e) { return false; }
}

// ⚠️ LE SDK NE LÈVE PAS SUR UN REFUS : `.then(onFulfilled)` reçoit
// `{ data, error }`. L'ancien `.then(function(){}, function(){})` ne regardait
// donc RIEN — le refus était deux fois invisible. On lit `{ error }` et on se
// TAIT dix minutes après un refus : sans ce coupe-circuit, une cause qui
// survit à la garde (règle serveur changée, horloge fausse) reproduit la même
// rafale de 271 lignes dans le centre de pilotage.
function supaTrack(event, properties) {
  try {
    if (!window._supaReal) return;
    // L'opposition à la mesure d'usage vaut aussi pour `analytics_events` (audit 2026-11-06).
    if (typeof _mesureUsageActive === "function" && !_mesureUsageActive()) return;
    if (window._analyticsMuetJusqua && Date.now() < window._analyticsMuetJusqua) return;
    var uid = (typeof MY_UID === "string" && MY_UID) ? MY_UID : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) return;
    if (!_analyticsSessionUtilisable(uid)) return;
    var payload = { user_id: uid, event: String(event), properties: properties || {} };
    supa.from("analytics_events").insert(payload).then(function(res) {
      if (res && res.error) {
        window._analyticsMuetJusqua = Date.now() + 600000;   // 10 min de silence
        try { if (typeof diagLog === "function") diagLog("analytics refus: " + (res.error.message || res.error.code || "?")); } catch(_) {}
      }
    }, function() {
      window._analyticsMuetJusqua = Date.now() + 600000;
    });
  } catch(e) {}
}

async function supaMarkNotifSeen(notifId) {
  // UPDATE ciblé (pas upsert) : l'upsert refaisait un INSERT/ON CONFLICT qui
  // pouvait échouer silencieusement → `seen` jamais persisté → notifs qui
  // réapparaissent. La policy RLS « Update propre » autorise l'UPDATE du
  // destinataire. (filtre user_id pour rester dans le périmètre RLS.)
  try { await supa.from("notifications").update({ seen: true }).eq("id", notifId).eq("user_id", MY_UID); } catch(e) {}
}

// Marque plusieurs notifs comme lues en UN seul appel réseau.
async function supaMarkNotifsSeen(ids) {
  if (!ids || !ids.length) return;
  try { await supa.from("notifications").update({ seen: true }).in("id", ids).eq("user_id", MY_UID); } catch(e) {}
}

document.addEventListener("click", function(e) {
  if (!e.target.closest(".msg-search-wrap")) {
    var r = document.getElementById("msgUserResults");
    if (r) r.style.display = "none";
  }
});

// ---- INIT COMPL\u00c8TE ----
async function supaInit() {
  try { if (window.PassioLancement) PassioLancement.attendre(); } catch (e) {}
  try {
    // \ud83d\udd27 FIX CRITIQUE: Le Promise.all() lancait 7 requ\u00eates Supabase en parall\u00e8le
    // \u2192 Le client Supabase se cassait apr\u00e8s la premi\u00e8re requ\u00eate
    // SOLUTION: Charger seulement les posts, puis attendre


    // 0. SYNC CROSS-APPAREIL : restaure l'\u00e9tat du compte si le serveur en a un
    // plus r\u00e9cent (couvre le chemin onAuthStateChange/SIGNED_IN apr\u00e8s le boot).
    try {
      if (typeof supaLoadUserState === "function") {
        const restored = await supaLoadUserState();
        if (restored) { try { renderEverything(); } catch(e) {} }
      }
      // Rejeu d'une sauvegarde restée en file (coupée au dernier passage en arrière-plan).
      try { if (typeof _flushPendingUserState === "function") _flushPendingUserState(); } catch(e) {}
    } catch(e) {}

    // Canari conversation → IRL : rend la déclaration prudente disponible au
    // verdict serveur, y compris lorsque ce compte est la cible de la future
    // proposition. Best-effort et uniquement quand le flag est actif.
    try {
      if (typeof irlProposalEnabled === "function" && irlProposalEnabled()
          && typeof irlProposalDeclareBirthYear === "function") irlProposalDeclareBirthYear();
    } catch(e) {}

    // 0bis. PROFIL STABLE PAR COMPTE/EMAIL : la ligne `profiles` (cl\u00e9 = uid du
    // compte mail) fait FOI. \u00c0 chaque connexion, l'appareil ADOPTE le nom/emoji/
    // couleur/photo du serveur au lieu de republier le nom local \u2014 sinon le nom
    // d\u00e9rivait d'un appareil \u00e0 l'autre (profil local diff\u00e9rent \u2192 \u00e9crasement).
    // Le nom ne change QUE via \u00ab Modifier le profil \u00bb (saveMainProfile, explicite).
    // S'il n'y a pas encore de profil serveur (compte neuf), on publie le local
    // (cr\u00e9ation de la ligne \u2192 d\u00e9couvrable dans la recherche + FK conversations).
    // ⚠️ SEULEMENT POUR UN COMPTE (2026-10-11). Un visiteur n'a pas de ligne
    // `profiles` : cette lecture rendait toujours un 200 vide — c'est la création
    // juste en dessous qu'un lot précédent avait gardée, pas la lecture. Or elle
    // est ATTENDUE avant `supaLoadPosts()` : chaque visiteur payait un aller-retour
    // de plus avant de voir le fil (3 890 lectures de visiteur en 24 h, journaux
    // de production). Sauter le bloc entier ne perd rien : sans compte, la
    // branche « créer » et le repli du `catch` ne partaient déjà pas.
    if (_compteAuthReel()) { try {
      const { data: srv } = await supa.from("profiles")
        .select("username,emoji,color,avatar_url,passion_id,bio").eq("id", MY_UID).maybeSingle();
      // ⚠️ `srv` non nul PROUVE que la ligne existe, et cette preuve ne dépend NI
      // du pseudo qu'elle porte NI de l'existence d'un profil local : la marque
      // se pose donc AVANT la branche d'adoption ci-dessous, qui exige les deux.
      // Sans elle, un compte dont le `username` est vide — ou dont le profil
      // local n'est pas encore construit — repassait par `supaEnsureProfileExists`,
      // donc par un INSERT refusé en 409, à CHAQUE session (défaut relevé par la
      // sentinelle le 2026-09-09).
      if (srv) { try { _marquerProfilAssure(MY_UID); } catch (e) {} }
      const cp = (typeof currentProfile === "function") ? currentProfile() : null;
      if (srv && srv.username && cp) {
        // Adopte le NOM/AVATAR du serveur (identit\u00e9 publique partag\u00e9e).
        // \u26a0\ufe0f Ne PAS \u00e9craser cp.passion (passion_id = 1\u02b3\u1d49 passion pour retrocompat)
        // car le profil actif a SA PROPRE passion choisie par l'utilisateur \u2014 la
        // remplacer par la passion principale causait un "reset" apparent des profils.
        cp.name = srv.username;
        if (!cp.emoji && srv.emoji) cp.emoji = srv.emoji;
        if (!cp.color && srv.color) cp.color = srv.color;
        // cp.passion intentionnellement NON modifi\u00e9 ici
        state.user.general = state.user.general || {};
        state.user.general.username = srv.username;
        if (srv.avatar_url) state.user.general.avatarPhoto = srv.avatar_url;
        if (!state.user.name) state.user.name = srv.username;
        try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: MY_UID, username: srv.username, emoji: srv.emoji, color: srv.color, avatar_url: srv.avatar_url, passion_id: srv.passion_id }); } catch(e) {}
        try { saveState(); } catch(e) {}
        try { if (typeof renderTopbar === "function") renderTopbar(); } catch(e) {}
        try { if (typeof renderMainProfile === "function") renderMainProfile(); } catch(e) {}
      } else if (_compteAuthReel()) {
        // Pas de profil serveur encore \u2192 publier le profil local (cr\u00e9ation).
        // ⚠️ ET SEULEMENT POUR UN COMPTE. Mesuré en production : 104 × POST
        // /rest/v1/profiles → 401 sur 101 sessions et **0 uuid d'auth**, dernier
        // refus le 2026-09-13 à 07:16 — à la même minute que les 401 de
        // `user_state` que #367 a fermés, et pour la même cause : `getMyUserId()`
        // fabrique un `u_<aléatoire>` pour tout visiteur. Le SELECT juste au-dessus
        // n'est PAS un défaut (une lecture sans compte rend 200 vide) ; c'est cette
        // création-ci qui frappait une porte fermée exprès, à chaque démarrage.
        await supaEnsureProfileExists();
      }
    } catch(e) { if (_compteAuthReel()) { try { await supaEnsureProfileExists(); } catch(_e) {} } } }

    // 1. CHARGER LES POSTS au d\u00e9marrage
    console.log("\ud83d\udce5 [INIT] Chargement des posts Supabase");
    // Les stories EN MÊME TEMPS (2026-12-20) : parties 2 s plus tard, elles remplaçaient
    // sous les yeux la rangée de démonstration. Un échec garde l'affichage courant.
    // Les publications partent en PREMIER (visiteur-sans-lectures-compte.spec.js).
    const postsAuDepart = supaLoadPosts();
    const storiesAuDepart = rafraichirBandeauStories().catch(() => console.warn("Actualisation du bandeau des stories indisponible"));
    const initPosts = await postsAuDepart;
    console.log(`\u2705 [INIT] ${initPosts.length} posts charg\u00e9s`);
    if (initPosts.length > 0 || window._feedServerMayHaveMore) {
      state.supabasePosts = initPosts;
      renderFeed();
    }
    // Le fil est le vrai : l'écran de lancement peut se lever (js/ecran-lancement.js).
    storiesAuDepart.then(() => { if (window.PassioLancement) PassioLancement.contenu(); });

    // 1bis. MES PUBLICATIONS, relues dans `posts` (2026-11-14) : le profil ne
    // dépend plus d'une copie locale que la synchronisation peut perdre, et une
    // passion où j'ai publié après l'avoir archivée revient (app-06).
    if (_compteAuthReel() && typeof rapatrierMesPublications === "function") {
      rapatrierMesPublications().catch(function () {});
    }

    // 2. D\u00c9MARRER LE REFRESH AUTOMATIQUE DU FEED
    // Cela garantit que les posts d'autres utilisateurs apparaissent en temps quasi-r\u00e9el
    startFeedRefreshLoop();
    startPostLikeRefresh();

    // 3. Les autres requ\u00eates peuvent attendre (moins critiques)
    setTimeout(() => {
      // Fusionner (au lieu de remplacer) : on garde les événements démo locaux
      // pour ne pas vider l'écran IRL en beta quand la prod a peu d'events ; et
      // repeindre « Rencontrer » s'il est déjà affiché. Tout est dans
      // `rafraichirEvenements`, qui sert aussi les relectures en cours de session.
      // Au DÉMARRAGE seulement : mes activités récentes sans carte dans le fil la
      // reçoivent (app-07) — les relectures suivantes n'ont pas à le refaire.
      if (typeof rafraichirEvenements === "function") rafraichirEvenements(true, function (e) {
        if (typeof rattraperActivitesAuFil === "function") rattraperActivitesAuFil(e).catch(function () {});
        // Les activités du serveur sont là : le rappel juge sur la liste complète.
        if (typeof _checkEventReminders === "function") _checkEventReminders();
      });
      // \ud83d\udd27 FIX 2026-06-17 : les notifications Supabase n'\u00e9taient charg\u00e9es que dans
      // le code mort apr\u00e8s le `return;` plus bas \u2192 la cloche n'affichait JAMAIS
      // les notifs re\u00e7ues d'autres comptes. On les charge ici (chemin vivant).
      if (typeof supaLoadNotifications === "function")
        supaLoadNotifications().then(ns => { if (ns && ns.length) mergeSupaNotifs(ns); }).catch(e => {});
      // CDV Lives : fusionner les voyages en direct des autres comptes, puis
      // honorer un éventuel lien partagé #cdv-live-<id> / #carnet-<id>.
      if (typeof supaRefreshCdvLives === "function") {
        const _p = supaRefreshCdvLives();
        if (_p && _p.then) _p.then(function () { if (typeof _openCdvDeepLink === "function") _openCdvDeepLink(); });
      }
      // Lives vidéo actifs → bulles 🔴 de la barre des stories.
      if (typeof supaRefreshVideoLives === "function") supaRefreshVideoLives();
      // Photos PARTAGÉES des passions posées en base (créateurs, éditeurs) — app-02.
      // 3 s PLUS TARD : rien ne les attend (le catalogue s'affiche sans elles), et
      // elles ne doivent pas disputer le réseau aux lectures du démarrage.
      if (typeof chargerPhotosPassions === "function") setTimeout(function () { chargerPhotosPassions().catch(function () {}); }, 3000);
      // Rappels in-app des événements rejoints : cadence J-7 / J-1 / H-2.
      if (typeof _checkEventReminders === "function") _checkEventReminders();
      // Badges déjà acquis marqués « vus » SANS notification au premier boot :
      // un compte existant ne doit pas recevoir 6 annonces d'un coup pour des
      // jalons franchis il y a des mois. Les suivants seront annoncés en direct.
      if (typeof _seedBadgesSeen === "function") _seedBadgesSeen();
      // RSVP (je viens / peut-être / liste d'attente) + check-ins : rechargés
      // depuis le serveur pour être cohérents d'un appareil à l'autre.
      if (typeof supaLoadMyRsvps === "function") {
        supaLoadMyRsvps().then(async function(map) {
          if (!_fusionnerRsvpServeur(map, await _sessionEstMoi())) return;   // ETAT-08 : la base fait foi, voir la fonction
          saveState();
          if (typeof actualiserProchaineSortie === "function") actualiserProchaineSortie();
          try {
            var s = document.getElementById("screen-irl");
            if (s && s.classList.contains("active") && typeof renderIRL === "function") renderIRL();
          } catch(_) {}
        }).catch(function(){});
      }
      // Digest hebdo « ça se passe près de toi » (dédup par semaine ISO). Laissé
      // en dernier : il a besoin des événements Supabase déjà fusionnés.
      if (typeof _irlWeeklyDigest === "function") setTimeout(_irlWeeklyDigest, 4000);
      // Liste de blocage (modération) : fusion avec le cache local.
      if (typeof supaLoadBlocks === "function")
        supaLoadBlocks().then(async bl => {
          if (_fusionnerBlocagesServeur(bl, await _sessionEstMoi())) {   // ETAT-08 : la base fait foi
            try { saveState(); } catch(e) {}
            try { if (typeof renderFeed === "function") renderFeed(); } catch(e) {}
          }
        }).catch(e => {});
      // Stories vues : fusion cross-appareil (anneaux Instagram synchronisés).
      if (typeof supaLoadStoryViews === "function")
        supaLoadStoryViews().then(ids => {
          if (ids && ids.length) {
            state.user.seenStories = [...new Set([...(state.user.seenStories || []), ...ids])];
            try { saveState(); } catch(e) {}
            try { if (typeof renderStories === "function") renderStories(); } catch(e) {}
          }
        }).catch(e => {});
      // Follows : restaure depuis Supabase (le code mort après return; ne s'exécutait jamais).
      if (typeof supaLoadFollowing === "function")
        supaLoadFollowing().then(async ids => {
          if (_fusionnerSuivisServeur(ids, await _sessionEstMoi())) { try { saveState(); } catch(e) {} }   // ETAT-08 : la base fait foi
          // LOT-6 (audit UX/UI du 2026-11-10, REC-C01) : un écran ouvert AVANT cette
          // lecture disait « Suivre » sur des personnes déjà suivies — et l'appui
          // désabonnait. Les boutons visibles sont repeints dès que l'état arrive
          // (abonnements ET demandes en attente, posées par supaLoadFollowing).
          try { if (typeof repeindreBoutonsSuiviVisibles === "function") repeindreBoutonsSuiviVisibles(); } catch (e) {}
        }).catch(e => {});
    }, 2000);

    // 4. CONVERSATIONS + REALTIME \u2014 \ud83d\udd27 FIX CRITIQUE 2026-06-12 : ces deux blocs
    // \u00e9taient dans le code mort apr\u00e8s le `return` ci-dessous depuis le "FIX Promise.all"
    // \u2192 l'app ne chargeait JAMAIS les conversations Supabase et ne s'abonnait JAMAIS
    // au realtime global : le destinataire ne recevait rien tant qu'il n'ouvrait pas
    // lui-m\u00eame la conversation (qu'il ne voyait pas non plus dans sa liste).
    try {
      await _rafraichirConversationsServeur();
    } catch(e) { window._convNetLoaded = true; console.warn("supaInit conversations:", e); }
    try { supaSubscribe(); } catch(e) { console.warn("supaSubscribe:", e); }
    // Renvoie les messages rest\u00e9s en file d'attente (\u00e9chec/hors-ligne) d'une session pr\u00e9c\u00e9dente.
    try { if (typeof _flushOutbox === "function") setTimeout(_flushOutbox, 1500); } catch(e) {}
    // Sauvegarder imm\u00e9diatement avant fermeture de page (flush le debounce)
    window.addEventListener("beforeunload", saveConversationsNow, { once: false });
    // Flush le state-sync au passage en arri\u00e8re-plan / fermeture \u2192 \u00e9vite de perdre les
    // follows et autres changements locaux non encore envoy\u00e9s \u00e0 Supabase (user_state).
    // \u26a0\ufe0f On utilise pagehide + visibilitychange(hidden) et un POST keepalive (beacon),
    // PAS un appel SDK sur beforeunload : sur mobile la page est gel\u00e9e/d\u00e9charg\u00e9e pendant
    // que la requ\u00eate SDK est en vol \u2192 socket tu\u00e9e \u2192 \u00ab Failed to fetch \u00bb / HTTP 0, l'\u00e9tat
    // \u00e9tait perdu en silence. Le beacon survit au d\u00e9chargement ; un \u00e9chec r\u00e9siduel est
    // rejou\u00e9 au boot par _flushPendingUserState.
    var _beaconUserState = function() {
      try { if (typeof supaSaveUserStateBeacon === "function") supaSaveUserStateBeacon(); } catch (e) {}
    };
    window.addEventListener("pagehide", _beaconUserState, { once: false });
    document.addEventListener("visibilitychange", function() {
      if (document.visibilityState === "hidden") _beaconUserState();
    }, { once: false });

    console.log("\u2705 [INIT] Initialisation Supabase compl\u00e8te");
    window._supaInitTerminee = true; // lu par les bancs : la chaîne de démarrage ne lit plus rien
    return;
    if (supaPosts.length) {
      // Sync les posts likés depuis Supabase
      const likedFromSupa = supaPosts.filter(p => p.liked).map(p => p.id);
      if (likedFromSupa.length) {
        state.user.likedPosts = [...new Set([...(state.user.likedPosts || []), ...likedFromSupa])];
      }
      // Dédupliquer : les posts Supabase remplacent les locaux avec le même id
      const supaIds = new Set(supaPosts.map(p => p.id));
      const localOnly = (state.seed.posts || []).filter(p => !supaIds.has(p.id));
      state.seed.posts = [...supaPosts, ...localOnly];
    }
    if (supaStories.length) {
      const supaStoryIds = new Set(supaStories.map(s => s.id));
      const localStories = (state.seed.stories || []).filter(s => !supaStoryIds.has(s.id));
      state.seed.stories = [...supaStories, ...localStories];
    }
    if (supaEvents.length) {
      const supaEvIds = new Set(supaEvents.map(e => e.id));
      const localEvents = (state.seed.events || []).filter(e => !supaEvIds.has(e.id));
      state.seed.events = [...supaEvents, ...localEvents];
    }
    // Fusionne les notifications (priorit\u00e9 Supabase si fromSupabase)
    if (supaNotifs.length) {
      const localOnly = (state.notifications || []).filter(n => !n.fromSupabase);
      state.notifications = [...supaNotifs, ...localOnly].slice(0, 50);
    }
    // Fusionne les follows
    if (supaFollowing.length) {
      state.user.following = [...new Set([...(state.user.following || []), ...supaFollowing])];
    }
    // Fusionne les events rejoints
    if (supaJoined.length) {
      state.user.joinedEvents = [...new Set([...(state.user.joinedEvents || []), ...supaJoined])];
    }
    // Fusionne + déduplique les conversations Supabase
    if (supaConvs && supaConvs.length) {
      const localConvs = getConversations();
      const supaConvIds = new Set(supaConvs.map(c => c.id));
      const localOnly = localConvs.filter(c => !supaConvIds.has(c.id) && !SEED_CONVERSATIONS.find(s => s.id === c.id));
      const merged = [...supaConvs, ...localOnly];
      conversationsState = deduplicateConversations(merged);
      _primeProfileCache(conversationsState); // pré-remplir cache → 0 requête lors de la réception
      saveConversations();
    } else {
      conversationsState = deduplicateConversations(getConversations());
      _primeProfileCache(conversationsState);
      saveConversations();
    }
    saveState();
    try { renderEverything(); } catch(e) { console.warn("supaInit render error:", e); }
    try { supaSubscribe(); } catch(e) {}
    // Sauvegarder immédiatement avant fermeture de page (flush le debounce)
    window.addEventListener("beforeunload", saveConversationsNow, { once: false });
  } catch(e) { console.warn("supaInit error:", e); }
}


// ===== NOUVELLES FONCTIONNALITÉS =====

// Recherche IRL. ⚠️ Avant, elle se contentait de masquer des cartes en CSS : la
// carte Leaflet, le compteur de résultats et l'état vide continuaient de compter
// les événements invisibles, et chercher un LIEU ou une DESCRIPTION ne marchait
// pas. Elle passe désormais par le pipeline de filtres commun (irlSearchQuery),
// débouncée pour ne pas re-rendre à chaque frappe.
function filterIrlByCity() {
  var q = ((document.getElementById("irlCitySearch") || {}).value || "").trim().toLowerCase();
  clearTimeout(window._irlSearchT);
  window._irlSearchT = setTimeout(function () {
    if (typeof irlSearchQuery === "undefined") return;
    if (irlSearchQuery === q) return;
    irlSearchQuery = q;
    var empty = document.getElementById("irlSearchEmpty");
    if (empty) empty.style.display = "none"; // l'état vide est géré par _irlEmptyStateHtml
    if (typeof renderIRL === "function") renderIRL();
  }, 220);
}

// Historique IA
function getAiHistory() {
  try { return JSON.parse(localStorage.getItem("passio_ai_history")||"[]"); } catch(e) { return []; }
}
function saveAiHistory(q) {
  var h = getAiHistory().filter(function(x){ return x !== q; });
  h.unshift(q); h = h.slice(0,5);
  localStorage.setItem("passio_ai_history", JSON.stringify(h));
}
function clearAiHistory() { localStorage.removeItem("passio_ai_history"); }
function renderAiHistory() {
  var box = document.getElementById("aiHistoryBox");
  if (!box) return;
  var h = getAiHistory();
  if (!h.length) { box.style.display = "none"; return; }
  box.style.display = "block";
  box.innerHTML = "";
  var title = document.createElement("div");
  title.style.cssText = "font-size:11px;font-weight:800;color:var(--muted);margin-bottom:8px;text-transform:uppercase;";
  title.textContent = "Recherches récentes";
  box.appendChild(title);
  var row = document.createElement("div");
  row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;";
  h.forEach(function(q) {
    var btn = document.createElement("button");
    btn.className = "pill";
    btn.style.cssText = "padding:6px 10px;font-size:12px;cursor:pointer;";
    btn.textContent = q;
    btn.onclick = function(){ sendAIQuery(q); };
    row.appendChild(btn);
  });
  var clearBtn = document.createElement("button");
  clearBtn.style.cssText = "font-size:10px;color:var(--muted);background:none;border:none;cursor:pointer;padding:6px;";
  clearBtn.textContent = "Effacer";
  clearBtn.onclick = function(){ clearAiHistory(); renderAiHistory(); };
  row.appendChild(clearBtn);
  box.appendChild(row);
}

// Photo dans conversations
function attachMsgPhoto(input) {
  var file = input.files && input.files[0];
  if (!file) return;
  var fullpage = document.getElementById("conv-fullpage");
  if (!fullpage) return;
  var cid = fullpage.getAttribute("data-conv-id");
  if (!cid) return;
  var convs = getConversations();
  var conv = convs.find(function(c){ return c.id === cid; });
  if (!conv) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    if (!conv.messages) conv.messages = [];
    var msgId = "msg_" + uid();
    conv.messages.push({ id: msgId, from:"me", text:"", img: e.target.result, at: Date.now() });
    conv.lastAt = Date.now();
    saveConversations();
    var displayName = fullpage.getAttribute("data-display-name") || conv.userName || "Conversation";
    renderConvFpThread(conv, displayName);
    renderMessages();
  };
  reader.readAsDataURL(file);
  input.value = "";
}

// Profil chips dans feed
// toggleProfileFilter et selectAllProfiles définis plus haut


function exitLandingAsAuth(mode) {
  document.getElementById("landing").classList.remove("active");
  state.landingSeen = true;
  saveState();
  document.getElementById("onboarding").classList.add("active");
  onbStepIdx = 0;
  showOnbStep(onbSteps[0]);
  // Pré-sélectionner l'onglet souhaité
  setTimeout(function() { switchAuthTab(mode); }, 50);
}
