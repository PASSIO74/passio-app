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
  const closeBtn = `<button type="button" class="modal-close" aria-label="Fermer">×</button>`;
  const contenuModale = $("#modalContent");
  contenuModale.innerHTML = closeBtn + html;
  // La croix est reliée par écouteur fixe. On ne vise que le PREMIER enfant,
  // celui qu'on vient d'injecter, jamais un nœud du contenu libre `html`.
  const croix = contenuModale.firstElementChild;
  if (croix && croix.classList.contains("modal-close")) croix.addEventListener("click", function () { closeModal(); });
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
      <button type="button" class="btn ghost block" data-aide="limites">Ce que cette version pilote fait (et ne fait pas)</button>
      <button type="button" class="btn ghost block" data-aide="confidentialite">Tes données et la confidentialité</button>
    </div>
    <div class="modal-subtitle">Ton retour part par e-mail à l'équipe, et une copie reste sur ton téléphone.</div>
    <label class="field"><span>Ce que tu as aimé</span><textarea class="textarea" id="fbLike"></textarea></label>
    <label class="field"><span>Ce qui ne va pas / bugs</span><textarea class="textarea" id="fbBad"></textarea></label>
    <label class="field"><span>Une fonctionnalité à ajouter</span><textarea class="textarea" id="fbIdea"></textarea></label>
    <button class="btn primary block" data-aide="envoyer">Envoyer (s'ouvre dans ta messagerie)</button>
  `);
  // Action 09 : écouteurs fixes posés sur les nœuds de CETTE ouverture
  // (`_lierCommandeModale`, app-02e) — aucun gestionnaire dans le balisage.
  _lierCommandeModale('#modalContent > .aide-liens > [data-aide="limites"]', function () { openLimitesPilote(); });
  _lierCommandeModale('#modalContent > .aide-liens > [data-aide="confidentialite"]', function () { openPrivacyPolicy(); });
  _lierCommandeModale('#modalContent > [data-aide="envoyer"]', function () { saveFeedback(); });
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
      <li><strong>Tes données</strong> : la <span role="button" tabindex="0" data-limites="confidentialite" style="color:var(--accent);font-weight:700;cursor:pointer;text-decoration:underline;">politique de confidentialité</span> dit ce qui est collecté et pourquoi. Tu peux supprimer ton compte à tout moment.</li>
      <li><strong>Un problème, une question, un contenu à signaler</strong> : ${mail ? `<strong style="color:var(--accent);user-select:all;">${escapeHtml(mail)}</strong> (bouton « Aide et retour » pour écrire depuis l'app)` : "le bouton « Aide et retour »"}, ou le bouton « Signaler » sur chaque contenu.</li>
    </ul>
    <button class="btn primary block" data-limites="compris">Compris</button>
  `);
  // Le lien « politique de confidentialité » garde role="button" + tabindex :
  // Entrée/Espace passent par le clavier commun (app-08e), qui produit ce clic.
  _lierCommandeModale('#modalContent > ul > li > [data-limites="confidentialite"]', function () { openPrivacyPolicy(); });
  _lierCommandeModale('#modalContent > [data-limites="compris"]', function () { closeModal(); });
}
window.openLimitesPilote = openLimitesPilote;

// Action 09 : repli d'une image en échec SANS `onerror` dans le balisage
// (stories, montage vidéo, rail des proches). Une image déjà tombée en erreur
// AVANT la liaison (cache, source refusée) reçoit le repli tout de suite ; une
// source posée plus tard (média protégé) est couverte par l'écouteur. `agir`
// est une fonction du code, idempotente (masquer, retirer).
function _passioRepliImage(img, agir) {
  if (!img || img.tagName !== "IMG") return;
  img.addEventListener("error", function () { agir(img); });
  if (img.getAttribute("src") && img.complete && img.naturalWidth === 0) agir(img);
}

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

