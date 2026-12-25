/* ============================================================================
   BADGES D'ASSIDUITE (2026-07-21)
   ----------------------------------------------------------------------------
   Mecanique de retention de Timeleft/Meetup : ce qui ramene quelqu'un a un 2e
   puis un 3e evenement, ce n'est pas la notification, c'est la PROGRESSION
   visible. Le systeme d'etoiles (RANKS) mesure deja l'activite globale ; les
   badges, eux, racontent des jalons CONCRETS et nommes (« 5 sorties », « 3 pays »).

   Entierement DERIVE de l'etat existant (aucune table, aucune colonne) :
   check-ins, evenements rejoints/crees, carnets, pays du passeport. Un badge ne
   se « gagne » donc jamais deux fois et ne peut pas se desynchroniser.
   ========================================================================== */

// Les compteurs bruts sur lesquels reposent tous les badges.
function myEngagementStats() {
  var u = (state && state.user) || {};
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";

  var evs = (typeof allEvents === "function") ? allEvents() : [];
  var joined = u.joinedEvents || [];
  var checkedIn = u.checkedInEvents || [];

  // « Sorties » = evenements rejoints DEJA PASSES (s'inscrire n'est pas y aller).
  var attended = evs.filter(function (e) {
    return e && joined.indexOf(e.id) > -1 && _eventIsOver(e);
  }).length;

  var organized = evs.filter(function (e) {
    return e && (e.organizerId === me || e.authorId === me);
  }).length;

  // Villes distinctes des evenements auxquels j'ai participe.
  var cities = {};
  evs.forEach(function (e) {
    if (e && joined.indexOf(e.id) > -1 && _eventIsOver(e) && e.city) cities[String(e.city).toLowerCase()] = 1;
  });

  // ⚠️ Le passeport de voyage a été retiré avec le Carnet de voyage (§6). Les
  // trois jalons qu'il nourrissait (voyages, kilomètres, pays) valent donc zéro
  // — ils ne sont PAS supprimés de la structure : les badges correspondants
  // restent visibles comme non acquis plutôt que de disparaître d'un profil qui
  // les affichait hier. C'est un retrait de fonctionnalité, pas une remise à
  // zéro de l'historique de quelqu'un.
  var passport = { trips: [], km: 0, countries: [] };

  return {
    attended: attended,
    checkedIn: checkedIn.length,
    organized: organized,
    cities: Object.keys(cities).length,
    trips: passport.trips.length,
    km: passport.km,
    countries: passport.countries.length,
  };
}

// Chaque badge : un palier atteint ou non. `goal` sert a afficher la progression
// (« 3/5 ») sur les badges encore verrouilles — c'est ca qui donne envie.
var PASSIO_BADGES = [
  { id: "first_out",  emoji: "\u{1F44B}", label: "Première sortie", desc: "Participer à un événement",        stat: "attended",  goal: 1 },
  { id: "regular",    emoji: "\u{1F501}", label: "Habitué·e",       desc: "5 sorties à ton actif",            stat: "attended",  goal: 5 },
  { id: "veteran",    emoji: "\u{1F3C5}", label: "Vétéran",         desc: "15 sorties à ton actif",           stat: "attended",  goal: 15 },
  { id: "reliable",   emoji: "\u{2705}",  label: "Fiable",          desc: "Pointer son arrivée 3 fois",       stat: "checkedIn", goal: 3 },
  { id: "host",       emoji: "\u{1F3AA}", label: "Organisateur",    desc: "Créer un événement",               stat: "organized", goal: 1 },
  { id: "host_pro",   emoji: "\u{1F31F}", label: "Hôte confirmé·e", desc: "Créer 5 événements",               stat: "organized", goal: 5 },
  { id: "explorer",   emoji: "\u{1F5FA}", label: "Explorateur",     desc: "Sortir dans 3 villes différentes", stat: "cities",    goal: 3 },
  { id: "traveler",   emoji: "\u{1F9F3}", label: "Voyageur",        desc: "Publier un premier voyage",        stat: "trips",     goal: 1 },
  { id: "globetrot",  emoji: "\u{1F30D}", label: "Globe-trotteur",  desc: "Traverser 3 pays",                 stat: "countries", goal: 3 },
  { id: "long_haul",  emoji: "\u{1F6E3}", label: "Grand rouleur",   desc: "Parcourir 1 000 km cumulés",       stat: "km",        goal: 1000 },
];

// Renvoie les badges enrichis de leur progression. `earned` est vrai des que le
// compteur atteint l'objectif — rien n'est stocke, donc rien ne peut deriver.
function myBadges() {
  var s = myEngagementStats();
  return PASSIO_BADGES.map(function (b) {
    var have = s[b.stat] || 0;
    return {
      id: b.id, emoji: b.emoji, label: b.label, desc: b.desc,
      have: have, goal: b.goal, earned: have >= b.goal,
      pct: Math.max(0, Math.min(100, Math.round((have / b.goal) * 100))),
    };
  });
}

function myBadgeCount() {
  return myBadges().filter(function (b) { return b.earned; }).length;
}

// Detecte les badges NOUVELLEMENT obtenus et les annonce. Appele apres les actions
// qui peuvent en debloquer un (check-in, participation, publication de voyage).
// La memoire des badges deja annonces evite de re-feter au moindre re-render.
function _announceNewBadges() {
  try {
    if (!state || !state.user) return;
    var known = state.user.badgesSeen || [];
    var fresh = myBadges().filter(function (b) {
      return b.earned && known.indexOf(b.id) === -1;
    });
    if (!fresh.length) return;
    state.user.badgesSeen = known.concat(fresh.map(function (b) { return b.id; }));
    saveState();
    fresh.forEach(function (b, i) {
      setTimeout(function () {
        if (typeof pushNotification === "function") {
          pushNotification("Badge débloqué : <b>" + escapeHtml(b.label) + "</b> — " + escapeHtml(b.desc), b.emoji);
        }
        if (typeof toast === "function") toast(b.emoji + " Badge débloqué : " + b.label);
      }, i * 900);
    });
  } catch (e) {}
}

// Marque les badges deja obtenus comme « vus » SANS les annoncer : au tout premier
// passage d'un compte existant, on ne veut pas 6 toasts d'un coup pour des jalons
// franchis il y a des mois. Appele au boot.
function _seedBadgesSeen() {
  try {
    if (!state || !state.user || state.user.badgesSeen) return;
    state.user.badgesSeen = myBadges().filter(function (b) { return b.earned; })
      .map(function (b) { return b.id; });
    saveState();
  } catch (e) {}
}

// ⚠️ `openBadgesSheet()` a été RETIRÉE le 2026-08-31 : la pastille « 🏅 N » du
// profil, son unique appelant, est partie avec le système de points. Le moteur
// de badges (`myBadges`, `_announceNewBadges`) reste : il fête un jalon par un
// toast, il n'expose plus aucun compteur. Réintroduire une visionneuse
// demanderait d'abord une porte d'entrée — sans elle, c'est du code mort.

/* ============================================================================
   IRL — RETOUR D'EXPÉRIENCE APRÈS L'ÉVÉNEMENT (2026-07-21)
   ----------------------------------------------------------------------------
   La boucle d'Eventbrite/Meetup qui manquait : un événement se terminait dans le
   silence. Une note (1-5) + un mot libre donnent à l'organisateur une raison de
   recommencer, et aux futurs inscrits un signal de qualité.

   Stockage : colonnes `rating` / `feedback` / `rated_at` de `event_attendees`
   (migration_event_feedback.sql, appliquée en prod) — une ligne existe déjà par
   participant, et sa policy UPDATE « owner » autorise déjà chacun à écrire la
   sienne. Miroir local dans state.user.eventRatings pour l'affichage hors-ligne.
   ========================================================================== */

// Ma note sur un événement (locale d'abord, c'est elle qui pilote l'UI).
function myEventRating(eventId) {
  var m = (state.user && state.user.eventRatings) || {};
  return m[eventId] || null;
}

// Qui peut noter : un participant (going/check-in) d'un événement TERMINÉ et non
// annulé. L'organisateur ne note pas son propre événement.
function _canRateEvent(ev) {
  if (!ev || !_eventIsOver(ev) || _eventIsCancelled(ev)) return false;
  if (_isMyEvent(ev)) return false;
  return myRsvp(ev.id) === "going" || _hasCheckedIn(ev);
}

function openEventFeedback(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var mine = myEventRating(eventId) || { rating: 0, feedback: "" };
  window._ratingDraft = mine.rating || 0;

  openModal(''
    + '<div class="modal-title">Ton retour</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">'
    + escapeHtml(ev.title || "") + '</div>'
    + '<div id="evRatingStars" style="display:flex;gap:6px;justify-content:center;margin-bottom:14px;">'
    + _evRatingStarsHtml(window._ratingDraft) + '</div>'
    + '<textarea class="input" id="evFeedbackText" rows="3" maxlength="500" '
    + 'placeholder="Un mot sur ce moment ? (optionnel)" style="width:100%;resize:vertical;">'
    + escapeHtml(mine.feedback || "") + '</textarea>'
    + '<button class="btn primary block" style="margin-top:12px;" '
    + 'onclick="submitEventFeedback(\'' + escapeJsArg(eventId) + '\')">Envoyer mon retour</button>'
    + (mine.rating ? '<div style="font-size:11px;color:var(--muted);text-align:center;margin-top:8px;">Tu peux modifier ton retour à tout moment.</div>' : ''));
}

function _evRatingStarsHtml(n) {
  var out = "";
  for (var i = 1; i <= 5; i++) {
    out += '<span class="ev-rating-star' + (i <= n ? " on" : "") + '" role="button" tabindex="0"'
      + ' aria-label="' + i + ' étoile' + (i > 1 ? "s" : "") + '"'
      + ' onclick="setEventRatingDraft(' + i + ')"'
      + ' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();setEventRatingDraft(' + i + ');}">'
      + (i <= n ? "★" : "☆") + '</span>';
  }
  return out;
}

function setEventRatingDraft(n) {
  window._ratingDraft = n;
  var box = document.getElementById("evRatingStars");
  if (box) box.innerHTML = _evRatingStarsHtml(n);
}

// LOT-19 (audit UX/UI du 2026-11-10, IRL-C63) : « Merci pour ton retour »
// partait AVANT `supaRateEvent`, jamais attendu — une note refusée (zéro ligne,
// réseau) était annoncée prise puis disparaissait au rechargement. Le serveur
// d'abord ; un refus garde la fenêtre ouverte et le dit.
async function submitEventFeedback(eventId) {
  var n = window._ratingDraft || 0;
  if (!n) { toast("Choisis une note d'abord"); return; }
  var txt = ((document.getElementById("evFeedbackText") || {}).value || "").trim().slice(0, 500);

  var ecrite = false;
  if (window._supaReal && typeof supaRateEvent === "function") {
    var ok = false;
    window._noteRefusMotif = null;   // jamais le motif d'un essai précédent
    try { ok = await supaRateEvent(eventId, n, txt); } catch (e) { ok = false; }
    // Un refus de la BASE (2026-11-27) se dit tel quel : réessayer n'y changerait rien.
    if (!ok) {
      var motifNote = window._noteRefusMotif || null;
      toast(motifNote === "avant_fin" ? "Tu pourras noter cette activité une fois qu'elle sera terminée"
        : motifNote === "sans_participation" ? "Seules les personnes venues (participation validée ou arrivée pointée) peuvent noter"
        : "⚠️ Retour non enregistré — réessaie", "warning");
      return;
    }
    ecrite = true;
  }
  state.user.eventRatings = state.user.eventRatings || {};
  state.user.eventRatings[eventId] = { rating: n, feedback: txt, at: Date.now() };
  saveState();
  closeModal();
  toast("Merci pour ton retour");

  // Le retour notifie l'organisateur : c'est le signal qu'il attend — une fois
  // la note ÉCRITE (SRV-02 : la base exige la note réelle ; `ecrite` ne vaut vrai
  // que sur le verdict positif de `supaRateEvent` ci-dessus).
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  var orga = ev && (ev.organizerId || ev.authorId);
  if (ev && orga && orga !== MY_UID && typeof notifierApresEcriture === "function") {
    notifierApresEcriture(ecrite, orga, "event_feedback", eventId,
      "a noté <b>" + escapeHtml((ev.title || "ton événement").slice(0, 60)) + "</b> " + n + "/5");
  }
  _refreshEventDetailIfOpen(eventId);
}

// Invite à noter : bandeau sur la fiche d'un événement terminé auquel j'ai
// participé et que je n'ai pas encore noté.
function _eventFeedbackPromptHtml(ev) {
  if (!_canRateEvent(ev)) return "";
  var mine = myEventRating(ev.id);
  if (mine) {
    return '<div class="event-feedback-done">'
      + '<span>Ton retour : ' + "★".repeat(mine.rating) + "☆".repeat(5 - mine.rating) + '</span>'
      + '<button class="btn small ghost" onclick="openEventFeedback(\'' + escapeJsArg(ev.id) + '\')">Modifier</button>'
      + '</div>';
  }
  return '<div class="event-feedback-prompt">'
    + '<div style="flex:1;min-width:0;font-size:12px;font-weight:600;">C\'était comment ?</div>'
    + '<button class="btn small primary" onclick="openEventFeedback(\'' + escapeJsArg(ev.id) + '\')">Noter</button>'
    + '</div>';
}

// Agrégat public : note moyenne d'un événement terminé (cache window._eventRatings,
// rempli par _loadEventRatings). Rien tant qu'il n'y a aucune note — une moyenne
// sur 0 avis ne veut rien dire et ferait fuir.
// ⚠️ `avg: null` N'EST PAS 0 (C-04, 2026-11-03) : sous 3 notes de participants,
// `notes_evenement` rend le NOMBRE sans la moyenne (avec 1 note, la moyenne EST
// la note de quelqu'un ; avec 2, chacun déduit celle de l'autre). Lue comme 0,
// elle peignait cinq étoiles vides et « 0 · 2 avis » — une soirée réussie
// affichée comme un fiasco. Sans moyenne publiable : le nombre seul, ni étoile
// ni chiffre (« avis » est invariable : « 1 avis », « 2 avis »).
function _eventRatingSummaryHtml(ev) {
  var agg = (window._eventRatings && window._eventRatings[ev.id]) || null;
  var nb = agg ? Number(agg.count) || 0 : 0;
  if (!agg || nb <= 0) return "";
  var moyenne = (agg.avg == null || agg.avg === "") ? NaN : Number(agg.avg);
  if (!Number.isFinite(moyenne)) {
    return '<div class="event-rating-summary">'
      + '<span style="color:var(--muted);">' + nb + " avis" + '</span>'
      + '</div>';
  }
  var avg = Math.round(moyenne * 10) / 10;
  // Bornée à 0..5 : `repeat` lève sur un compte négatif, et la fiche entière tomberait.
  var full = Math.max(0, Math.min(5, Math.round(moyenne)));
  return '<div class="event-rating-summary">'
    + '<span class="ev-rating-stars-static">' + "★".repeat(full) + "☆".repeat(5 - full) + '</span>'
    + '<b>' + String(avg).replace(".", ",") + '</b>'
    + '<span style="color:var(--muted);">· ' + nb + " avis" + '</span>'
    + '</div>';
}

// Charge les notes d'un événement depuis Supabase et re-rend la fiche si besoin.
async function _loadEventRatings(eventId) {
  if (!window._supaReal || typeof supaLoadEventRatings !== "function") return;
  var agg = await supaLoadEventRatings(eventId);
  if (!agg) return;
  window._eventRatings = window._eventRatings || {};
  window._eventRatings[eventId] = agg;
  // Identifiant dans un sélecteur : `CSS.escape` (un guillemet levait une
  // SyntaxError dans cette fonction asynchrone, et le bloc restait vide).
  var holder = document.querySelector('[data-evrating="' + ((window.CSS && CSS.escape) ? CSS.escape(String(eventId)) : String(eventId)) + '"]');
  if (holder) holder.innerHTML = _eventRatingSummaryHtml({ id: eventId });
}

// ── LES RETOURS ÉCRITS ARRIVENT À L'ORGANISATION (2026-11-27, sujet 208) ─────
// « Un mot sur ce moment ? » était bien écrit en base, puis lu par PERSONNE : la
// colonne est fermée aux comptes, et la porte prévue pour l'organisation
// (`retours_evenement`, SECURITY DEFINER, filtrée par `organise_activite`) n'était
// appelée nulle part. La personne qui notait croyait son mot transmis. Le bloc
// n'est rendu QUE pour qui gère l'activité ; la base, elle, ne rend des lignes
// qu'à l'organisation — le client ne protège rien, il n'ouvre que sa porte.
// Cache : `window._eventRetours[id]` (tableau ; absent = pas encore lu).
function _eventRetoursHtml(eventId) {
  var liste = (window._eventRetours || {})[eventId];
  if (!Array.isArray(liste) || !liste.length) return "";
  return '<div class="event-detail-section-title">Retours des participants</div>'
    + liste.map(function (r) {
      var u = userById(r.user_id) || { name: "Participant", avatar: "#8b5cf6", profileEmoji: "✨" };
      var n = Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0)));
      var texte = String(r.feedback || "").trim();
      return '<div class="event-retour" style="display:flex;gap:8px;align-items:flex-start;margin:6px 0;">'
        + '<div class="avatar sm" style="background:' + avatarBg(u) + ';flex:none;">' + avatarInner(u) + '</div>'
        + '<div style="min-width:0;flex:1;">'
        + '<div style="font-size:12px;font-weight:700;">' + escapeHtml((u.name || "Participant").split(" ")[0])
        + (n ? ' <span class="ev-rating-stars-static" aria-label="' + n + ' sur 5">' + "★".repeat(n) + "☆".repeat(5 - n) + '</span>' : '')
        + '</div>'
        + (texte ? '<div class="event-retour-texte" style="font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;">' + escapeHtml(texte) + '</div>' : '')
        + '</div></div>';
    }).join("");
}

async function _loadEventRetours(eventId) {
  if (!window._supaReal || typeof supaLoadEventRetours !== "function") return;
  var lecteur = MY_UID;
  var lignes = await supaLoadEventRetours(eventId);
  if (!lignes || MY_UID !== lecteur || window._openEventDetailId !== eventId) return;
  window._eventRetours = window._eventRetours || {};
  window._eventRetours[eventId] = lignes;
  // Les auteurs pas encore en cache : on résout leurs profils, puis on repeint.
  var inconnus = lignes.map(function (r) { return r.user_id; }).filter(function (u) { return u && !userById(u); });
  if (inconnus.length && typeof _resolveProfilesByIds === "function") {
    try { await _resolveProfilesByIds(inconnus); } catch (e) {}
    if (MY_UID !== lecteur || window._openEventDetailId !== eventId) return;
  }
  var holder = document.querySelector('[data-evretours="' + ((window.CSS && CSS.escape) ? CSS.escape(String(eventId)) : String(eventId)) + '"]');
  if (holder) holder.innerHTML = _eventRetoursHtml(eventId);
}

/* ============================================================================
   QR — GÉNÉRATEUR AUTONOME (2026-07-21)
   ----------------------------------------------------------------------------
   Le check-in par QR de Luma suppose de PRODUIRE un QR. Deux voies étaient
   fermées : un service d'images externe (la CSP prod n'autorise aucun host
   d'images tiers, et ce serait une fuite de données) et une lib CDN (même
   problème + poids). D'où cet encodeur minimal, ~150 lignes, sans dépendance.

   Portée volontairement réduite à ce dont l'app a besoin : mode OCTET, niveau de
   correction M, versions 1 à 6 (jusqu'à 106 octets) — un jeton de check-in fait
   ~40 caractères. Un contenu trop long lève une erreur explicite plutôt que de
   produire un QR silencieusement illisible.

   ⚠️ NE PAS étendre la table au-delà de la version 6 sans implémenter le bloc
   d'INFORMATION DE VERSION (18 bits près des motifs de repérage), obligatoire à
   partir de la version 7 : sans lui les modules réservés sont réutilisés pour les
   données, tout le placement se décale et le QR devient illisible (constaté en
   comparant module par module avec une implémentation de référence).

   Vérifié par ALLER-RETOUR réel : le QR produit est redécodé par BarcodeDetector
   dans le navigateur (cf. la session de vérification du 2026-07-21).
   ========================================================================== */

var _QR_EC_BLOCKS_M = {
  // version: [nb de blocs, nb de codewords de données par bloc] (niveau M).
  1: [1, 16], 2: [1, 28], 3: [1, 44], 4: [2, 32], 5: [2, 43], 6: [4, 27],
};
var _QR_EC_CODEWORDS_M = { 1: 10, 2: 16, 3: 26, 4: 18, 5: 24, 6: 16 };
var _QR_ALIGN_POS = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
};
var _QR_MAX_VERSION = 6;

// Arithmétique de Galois GF(256) — le cœur de Reed-Solomon.
var _qrExp = new Array(512), _qrLog = new Array(256);
(function () {
  var x = 1;
  for (var i = 0; i < 255; i++) { _qrExp[i] = x; _qrLog[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (var j = 255; j < 512; j++) _qrExp[j] = _qrExp[j - 255];
})();
function _qrMul(a, b) { return (a === 0 || b === 0) ? 0 : _qrExp[_qrLog[a] + _qrLog[b]]; }

// Codewords de correction d'erreur pour un bloc de données.
function _qrEcc(data, ecLen) {
  var gen = [1];
  for (var i = 0; i < ecLen; i++) {
    var next = gen.concat([0]);
    for (var j = 0; j < gen.length; j++) next[j + 1] ^= _qrMul(gen[j], _qrExp[i]);
    gen = next;
  }
  var rem = data.concat(new Array(ecLen).fill(0));
  for (var k = 0; k < data.length; k++) {
    var coef = rem[k];
    if (!coef) continue;
    for (var m = 0; m < gen.length; m++) rem[k + m] ^= _qrMul(gen[m], coef);
  }
  return rem.slice(data.length);
}

// Capacité en codewords de données (niveau M) pour une version.
function _qrDataCodewords(v) {
  var b = _QR_EC_BLOCKS_M[v], total = 0;
  for (var i = 0; i < b.length; i += 2) total += b[i] * b[i + 1];
  return total;
}

// Construit la matrice booléenne du QR. Renvoie { size, modules }.
function qrEncode(text) {
  // UTF-8 : un jeton de check-in est ASCII, mais on ne veut pas casser sur un
  // accent. TextEncoder donne le compte d'octets EXACT ; le repli manuel couvre
  // les très vieux moteurs (`unescape` est déprécié et ambigu selon l'hôte).
  var bytes = [];
  if (typeof TextEncoder !== "undefined") {
    bytes = Array.from(new TextEncoder().encode(String(text)));
  } else {
    var s = String(text);
    for (var ci = 0; ci < s.length; ci++) {
      var cp = s.charCodeAt(ci);
      if (cp < 0x80) bytes.push(cp);
      else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      else bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }

  // Plus petite version qui contient le message (4 bits de mode + longueur + data).
  var version = 0;
  for (var v = 1; v <= _QR_MAX_VERSION; v++) {
    // Le compteur de longueur tient sur 8 bits en mode octet jusqu'à la v9.
    if (4 + 8 + bytes.length * 8 <= _qrDataCodewords(v) * 8) { version = v; break; }
  }
  if (!version) throw new Error("QR : contenu trop long (" + bytes.length + " octets, max 106)");

  var size = 17 + version * 4;
  var lenBits = 8;

  // ---- flux binaire ----
  var bits = [];
  var push = function (val, n) { for (var b = n - 1; b >= 0; b--) bits.push((val >> b) & 1); };
  push(4, 4);                      // mode octet
  push(bytes.length, lenBits);
  bytes.forEach(function (b) { push(b, 8); });

  var capacity = _qrDataCodewords(version) * 8;
  push(0, Math.min(4, capacity - bits.length));      // terminateur
  while (bits.length % 8) bits.push(0);
  var pad = [0xec, 0x11], p = 0;
  while (bits.length < capacity) { push(pad[p++ % 2], 8); }

  var codewords = [];
  for (var c = 0; c < bits.length; c += 8) {
    var byte = 0;
    for (var d = 0; d < 8; d++) byte = (byte << 1) | bits[c + d];
    codewords.push(byte);
  }

  // ---- découpage en blocs + entrelacement ----
  var spec = _QR_EC_BLOCKS_M[version], ecLen = _QR_EC_CODEWORDS_M[version];
  var blocks = [], eccs = [], off = 0;
  for (var s = 0; s < spec.length; s += 2) {
    for (var n = 0; n < spec[s]; n++) {
      var blk = codewords.slice(off, off + spec[s + 1]);
      off += spec[s + 1];
      blocks.push(blk);
      eccs.push(_qrEcc(blk, ecLen));
    }
  }
  var interleaved = [];
  var maxLen = Math.max.apply(null, blocks.map(function (b) { return b.length; }));
  for (var q = 0; q < maxLen; q++) blocks.forEach(function (b) { if (q < b.length) interleaved.push(b[q]); });
  for (var r = 0; r < ecLen; r++) eccs.forEach(function (e) { interleaved.push(e[r]); });

  // ---- matrice ----
  var mod = [], reserved = [];
  for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(0)); reserved.push(new Array(size).fill(0)); }

  var setFinder = function (ox, oy) {
    for (var dy = -1; dy <= 7; dy++) for (var dx = -1; dx <= 7; dx++) {
      var x = ox + dx, y = oy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      var on = (dx >= 0 && dx <= 6 && (dy === 0 || dy === 6)) ||
               (dy >= 0 && dy <= 6 && (dx === 0 || dx === 6)) ||
               (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
      mod[y][x] = on ? 1 : 0; reserved[y][x] = 1;
    }
  };
  setFinder(0, 0); setFinder(size - 7, 0); setFinder(0, size - 7);

  // Motifs de synchronisation.
  for (var t = 8; t < size - 8; t++) {
    if (!reserved[6][t]) { mod[6][t] = (t % 2 === 0) ? 1 : 0; reserved[6][t] = 1; }
    if (!reserved[t][6]) { mod[t][6] = (t % 2 === 0) ? 1 : 0; reserved[t][6] = 1; }
  }

  // Motifs d'alignement.
  var pos = _QR_ALIGN_POS[version];
  pos.forEach(function (ay) {
    pos.forEach(function (ax) {
      if (reserved[ay] && reserved[ay][ax]) return;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var x = ax + dx, y = ay + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        mod[y][x] = (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) ? 1 : 0;
        reserved[y][x] = 1;
      }
    });
  });

  // Zones réservées au format (remplies après le masquage) + module noir fixe.
  for (var f = 0; f < 9; f++) {
    if (f !== 6) { reserved[8][f] = 1; reserved[f][8] = 1; }
  }
  reserved[8][6] = 1; reserved[6][8] = 1; reserved[8][8] = 1;
  for (var g = 0; g < 8; g++) { reserved[8][size - 1 - g] = 1; reserved[size - 1 - g][8] = 1; }
  mod[size - 8][8] = 1; reserved[size - 8][8] = 1;

  // ---- placement des données en zigzag, masque 0 appliqué à la volée ----
  var bitIdx = 0, dirUp = true;
  for (var col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;                        // la colonne de sync ne compte pas
    for (var row = 0; row < size; row++) {
      var yy = dirUp ? size - 1 - row : row;
      for (var cc = 0; cc < 2; cc++) {
        var xx = col - cc;
        if (reserved[yy][xx]) continue;
        var bit = 0;
        if (bitIdx < interleaved.length * 8) {
          bit = (interleaved[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
        }
        bitIdx++;
        if (((yy + xx) % 2) === 0) bit ^= 1;      // masque 0 : (row + col) % 2 == 0
        mod[yy][xx] = bit;
      }
    }
    dirUp = !dirUp;
  }

  // ---- information de format (niveau M = 00, masque 0) ----
  var fmt = 0x5412; // valeur pré-calculée pour EC=M, masque=0 (BCH + XOR 0x5412)
  var fbits = [];
  for (var fb = 14; fb >= 0; fb--) fbits.push((fmt >> fb) & 1);
  // Copie 1 (autour du finder haut-gauche)
  var seq1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  seq1.forEach(function (p2, i2) { mod[p2[0]][p2[1]] = fbits[i2]; });
  // Copie 2 : bits 0-6 en colonne 8 (lignes size-1 → size-7), bits 7-14 en ligne 8
  // (colonnes size-8 → size-1). ⚠️ La boucle verticale s'arrête à 7 modules, PAS 8 :
  // la 8ᵉ position (size-8, 8) est le « module noir » fixe, et l'écraser rendait le
  // QR illisible (écart constaté module par module contre une implémentation de
  // référence — c'était le seul défaut du générateur).
  for (var h = 0; h < 7; h++) mod[size - 1 - h][8] = fbits[h];
  for (var k2 = 7; k2 < 15; k2++) mod[8][size - 15 + k2] = fbits[k2];

  return { size: size, modules: mod, version: version };
}

// Rend un QR en SVG (net à toute taille, aucun canvas, insérable tel quel).
function qrSvg(text, px) {
  var q = qrEncode(text);
  var quiet = 4, total = q.size + quiet * 2;
  var rects = "";
  for (var y = 0; y < q.size; y++) {
    for (var x = 0; x < q.size; x++) {
      if (q.modules[y][x]) rects += '<rect x="' + escapeHtml((x + quiet)) + '" y="' + escapeHtml((y + quiet)) + '" width="1" height="1"/>';
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + (px || 220) + '" height="' + (px || 220) + '"'
    + ' viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR code">'
    + '<rect width="' + escapeHtml(total) + '" height="' + escapeHtml(total) + '" fill="#fff"/>'
    + '<g fill="#000">' + rects + '</g></svg>';
}

/* ============================================================================
   IRL — CHECK-IN PAR QR (2026-07-21)
   ----------------------------------------------------------------------------
   Le pointage d'arrivée de Luma. Le sens de lecture est INVERSÉ par rapport à la
   billetterie classique, et c'est délibéré :

     l'ORGANISATEUR affiche un QR à l'accueil, les PARTICIPANTS le scannent.

   Pourquoi pas l'inverse (l'orga scanne chaque participant) ? Parce que la policy
   RLS de `event_attendees` est « owner » : chacun ne peut écrire QUE sa propre
   ligne. Faire pointer les autres par l'organisateur imposerait d'ouvrir cette
   policy — un vrai risque pour un gain nul. Ici chaque participant écrit sa
   propre ligne : aucune RLS à toucher, et AUCUN scanner à embarquer (l'appareil
   photo natif du téléphone ouvre le lien tout seul).

   ⚠️ Le code n'est PAS un secret cryptographique : il est dérivé de l'id de
   l'événement, donc quelqu'un de déterminé pourrait le fabriquer. C'est assumé —
   le pointage est un confort, pas un contrôle d'accès (le chemin GPS existant
   fait déjà confiance à l'utilisateur quand la géolocalisation est refusée).
   ========================================================================== */

// Code d'accueil court et stable, dérivé de l'id de l'événement (6 caractères
// lisibles à voix haute : ni 0/O ni 1/I).
var _CHK_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function _eventCheckinCode(ev) {
  var id = String((ev && ev.id) || "");
  var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var i = 0; i < id.length; i++) {
    h1 = ((h1 ^ id.charCodeAt(i)) * 16777619) >>> 0;
    h2 = ((h2 + id.charCodeAt(i) * (i + 7)) * 2654435761) >>> 0;
  }
  var out = "";
  for (var k = 0; k < 6; k++) {
    var src = (k < 3 ? h1 : h2) >>> ((k % 3) * 5);
    out += _CHK_ALPHABET[src % _CHK_ALPHABET.length];
  }
  return out;
}

// L'URL que porte le QR : elle ouvre l'app directement sur le pointage.
function _eventCheckinUrl(ev, code) {
  var base = location.origin + location.pathname;
  return base + "#irl-checkin-" + ev.id + "-" + (code || _eventCheckinCode(ev));
}

// Vue ORGANISATEUR : le QR à afficher à l'accueil (écran de téléphone, projeté,
// ou imprimé). Le code en clair sert de repli quand un appareil photo peine.
function openEventCheckinQr(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Réservé à l'organisateur"); return; }
  // ⚠️ LE CODE VIENT DU SERVEUR (IRL-12) : un secret tiré au hasard, lisible
  // par les organisateurs seuls. Le code DÉRIVÉ de l'id public ne sert plus
  // qu'aux activités locales (aucune ligne en base).
  if (window._supaReal && typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && typeof supaEventCheckinSecret === "function") {
    _rendreCheckinQr(ev, null);
    supaEventCheckinSecret(ev.id).then(function (secret) { _rendreCheckinQr(ev, secret || _eventCheckinCode(ev)); });
    return;
  }
  _rendreCheckinQr(ev, _eventCheckinCode(ev));
}
function _rendreCheckinQr(ev, code) {
  var eventId = ev.id;
  window._checkinCodeAffiche = code || null;
  var svg;
  try {
    svg = code ? qrSvg(_eventCheckinUrl(ev, code), 240) : '<div style="font-size:12px;color:var(--muted);padding:20px;">Chargement du code…</div>';
  } catch (e) {
    // Un QR illisible serait pire que pas de QR : on assume le repli code seul.
    svg = '<div style="font-size:12px;color:var(--muted);padding:20px;">QR indisponible — utilise le code ci-dessous.</div>';
  }

  openModal(''
    + '<div class="modal-title">Accueil des participants</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">'
    + escapeHtml(ev.title || "") + '</div>'
    + '<div class="accueil-direct" id="accueilDirect" data-accueil="' + escapeHtml(eventId) + '" role="status" aria-live="polite" hidden></div>'
    + '<div class="checkin-qr-frame">' + svg + '</div>'
    + '<div style="text-align:center" data-presence-total="' + escapeHtml(eventId) + '">' + _nbInscrits(ev, "checked_in") + ' sur place</div>'
    + '<div style="text-align:center;margin-top:12px;">'
    + '<div style="font-size:11px;color:var(--muted);margin-bottom:4px;">ou code à saisir</div>'
    + '<div class="checkin-code">' + escapeHtml(code || "······") + '</div>'
    + '</div>'
    + '<div style="font-size:12px;color:var(--text-dim);line-height:1.6;margin-top:14px;text-align:center;">'
    + 'Montre cet écran à l\'entrée : chacun le scanne avec son appareil photo et '
    + 'son arrivée est pointée automatiquement.</div>'
    + '<div class="accueil-passages" id="accueilPassages" hidden></div>'
    + '<button class="btn ghost block" style="margin-top:12px;" '
    + 'onclick="_copyCheckinLink(\'' + escapeJsArg(eventId) + '\')">Copier le lien de pointage</button>');
  if (code) _suivreAccueilDirect(ev);
}

// ── CHAQUE SCAN, EN DIRECT, SUR LE TÉLÉPHONE QUI MONTRE LE QR (2026-12-25) ──
// Vert : la personne est validée. Rouge : pas inscrite, en liste d'attente,
// plus de place, hors horaires. Orange : entrée par le code alors que sa demande
// attend encore l'organisation. La base juge et nomme (`accueil_direct`) ; cet
// écran ne déduit rien. Le bandeau est AU-DESSUS du QR, jamais dessus : la
// personne suivante doit pouvoir scanner pendant que le verdict s'affiche.
var ACCUEIL_DIRECT_MS = 2000;
var ACCUEIL_LECTURE_MAX_MS = 5000;   // une lecture qui pend compte comme ratée
var ACCUEIL_COUPE_MS = 8000;         // sans lecture réussie depuis : l'écran le dit
var _accueilDirect = null;
function _texteAccueil(p) {
  if (p.etat === "ok") return p.motif === "deja_pointe" ? "Déjà arrivé·e" : "Validé·e, bienvenue !";
  if (p.etat === "a_valider") return "Demande pas encore validée";
  var t = {
    non_inscrit: "Pas inscrit·e", liste_attente: "En liste d'attente", ne_vient_pas: "Avait répondu « je ne viens pas »",
    hors_fenetre: "Hors des horaires d'accueil", annulee: "Activité annulée",
  }[p.motif] || "Refusé·e";
  return p.complet && (p.motif === "non_inscrit" || p.motif === "liste_attente") ? t + " · plus de place" : t;
}
function _lignePassage(p, grande) {
  var etat = p.etat === "ok" || p.etat === "a_valider" ? p.etat : "refuse";
  var l = document.createElement("div");
  l.className = (grande ? "accueil-verdict" : "accueil-passage") + " " + etat;
  var icone = document.createElement("span");
  icone.className = "accueil-icone"; icone.setAttribute("aria-hidden", "true");
  icone.textContent = etat === "ok" ? "✓" : etat === "a_valider" ? "!" : "✕";
  var textes = document.createElement("div");
  textes.className = "accueil-textes";
  var nom = document.createElement("strong"); nom.textContent = p.nom || "Un membre";
  var dit = document.createElement("span"); dit.textContent = _texteAccueil(p);
  textes.append(nom, dit); l.append(icone, textes);
  if (!grande) {
    var h = document.createElement("time"), d = new Date(p.le);
    if (!isNaN(d)) h.textContent = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    l.append(h);
  }
  return l;
}
function _arreterAccueilDirect() {
  var s = _accueilDirect; _accueilDirect = null;
  if (!s) return;
  clearTimeout(s.timer);
  if (s.ecran) { try { s.ecran.release().catch(function () {}); } catch (e) {} }
}
function _suivreAccueilDirect(ev) {
  _arreterAccueilDirect();
  var zone = document.getElementById("accueilDirect");
  if (!zone || !_pointageServeur(ev) || typeof supaAccueilDirect !== "function") return;
  var suivi = { id: ev.id, uid: MY_UID, etat: state, vus: null, seuil: 0, ouvert: performance.now(), lu: performance.now(), coupe: false, timer: null, ecran: null };
  _accueilDirect = suivi;
  var actif = function () {
    return _accueilDirect === suivi && MY_UID === suivi.uid && state === suivi.etat
      && zone.isConnected && !!zone.closest("#modalBackdrop.active");
  };
  // Un écran qui s'éteint à l'entrée ne montre plus ni le QR ni les verdicts.
  // Le système retire ce maintien quand la page est masquée : redemandé au retour.
  function garderAllume() {
    if (!navigator.wakeLock || (suivi.ecran && !suivi.ecran.released) || suivi.demande) return;
    suivi.demande = true;
    navigator.wakeLock.request("screen").then(function (v) {
      suivi.demande = false;
      if (actif()) suivi.ecran = v; else v.release().catch(function () {});
    }, function () { suivi.demande = false; });
  }
  function dire(classe, texte) {
    var m = document.createElement("div");
    m.className = "accueil-attente " + classe; m.textContent = texte;
    zone.replaceChildren(m); zone.hidden = false;
  }
  function peindre(lu) {
    var passages = Array.isArray(lu.passages) ? lu.passages : [];
    var cle = function (p) { return p.user_id + "|" + p.le; };
    // Annoncé = jamais vu ET récent, à l'heure du SERVEUR (celle du téléphone peut
    // être fausse) : depuis l'ouverture à la première lecture, puis depuis la
    // précédente, à 10 s près. Un vieux passage qui remonte dans les 30 ne sonne pas.
    var maintenant = Date.parse(lu.maintenant), premiere = !suivi.vus;
    if (premiere) { suivi.vus = new Set(); suivi.seuil = maintenant - (performance.now() - suivi.ouvert); }
    var neufs = passages.filter(function (p) { return !suivi.vus.has(cle(p)) && Date.parse(p.le) > suivi.seuil; });
    var change = premiere || passages.length !== suivi.vus.size || passages.some(function (p) { return !suivi.vus.has(cle(p)); });
    suivi.vus = new Set(passages.map(cle));
    suivi.seuil = Math.max(suivi.seuil, maintenant - 10000);
    if (neufs.length) {
      // Plusieurs scans entre deux lectures : tous montrés, trois au plus en grand.
      zone.replaceChildren.apply(zone, neufs.slice(0, 3).map(function (p) { return _lignePassage(p, true); }));
      zone.hidden = false;
      try { if (navigator.vibrate) navigator.vibrate(neufs.some(function (p) { return p.etat !== "ok"; }) ? [120, 80, 120] : 60); } catch (e) {}
    } else if (premiere || suivi.coupe) dire("", "En direct · en attente du prochain scan");
    if (change) {
      var liste = document.getElementById("accueilPassages");
      if (liste) {
        liste.replaceChildren.apply(liste, passages.map(function (p) { return _lignePassage(p, false); }));
        liste.hidden = !passages.length;
      }
    }
    document.querySelectorAll("[data-presence-total]").forEach(function (el) {
      if (el.dataset.presenceTotal === suivi.id && Number.isFinite(lu.sur_place)) el.textContent = lu.sur_place + " sur place";
    });
  }
  async function relire() {
    if (!actif()) { if (_accueilDirect === suivi) _arreterAccueilDirect(); return; }
    if (!document.hidden) {
      garderAllume();
      var lu = await Promise.race([supaAccueilDirect(suivi.id), new Promise(function (ok) { setTimeout(ok, ACCUEIL_LECTURE_MAX_MS, null); })]);
      if (!actif()) { if (_accueilDirect === suivi) _arreterAccueilDirect(); return; }
      // Base pas encore migrée, ou compte qui n'organise plus : l'écran d'avant.
      if (lu === "indisponible") { zone.hidden = true; _arreterAccueilDirect(); return; }
      if (lu) { peindre(lu); suivi.lu = performance.now(); suivi.coupe = false; }
      // Un écran figé ne doit pas passer pour « personne n'a scanné ».
      else if (!suivi.coupe && performance.now() - suivi.lu > ACCUEIL_COUPE_MS) {
        suivi.coupe = true;
        dire("coupe", "Connexion perdue · les scans ne s'affichent plus, reprise en cours…");
      }
    } else suivi.lu = performance.now();
    suivi.timer = setTimeout(relire, delaiDeleste(ACCUEIL_DIRECT_MS));
  }
  relire();
}

function _copyCheckinLink(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var url = _eventCheckinUrl(ev, window._checkinCodeAffiche || null);
  if (window.tel && tel.shareLink) url = tel.shareLink(url, "checkin", ev.id, "clipboard");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function () { toast("Lien copié"); },
      function () { montrerLienACopier(url); });
  } else { toast("Lien : " + url); }
}

// Vue PARTICIPANT : saisie manuelle du code affiché à l'accueil (repli quand on
// n'a pas pu scanner).
function openCheckinCodeEntry(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  openModal(''
    + '<div class="modal-title">Pointer mon arrivée</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">'
    + 'Saisis le code affiché à l\'accueil de « ' + escapeHtml(ev.title || "") + ' ».</div>'
    + '<input type="text" class="input" id="checkinCodeInput" maxlength="6" autocomplete="off" '
    + 'placeholder="ABC123" style="text-transform:uppercase;letter-spacing:4px;text-align:center;font-size:20px;font-weight:800;" '
    + 'onkeypress="if(event.key===\'Enter\')submitCheckinCode(\'' + escapeJsArg(eventId) + '\')"/>'
    + '<button class="btn primary block" style="margin-top:12px;" '
    + 'onclick="submitCheckinCode(\'' + escapeJsArg(eventId) + '\')">Valider</button>');
  setTimeout(function () {
    var el = document.getElementById("checkinCodeInput");
    if (el) el.focus();
  }, 120);
}

function submitCheckinCode(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var val = ((document.getElementById("checkinCodeInput") || {}).value || "")
    .trim().toUpperCase().replace(/\s/g, "");
  if (_pointageServeur(ev)) { _pointerParCodeServeur(ev, val); return; }
  // Le code dérivé de l'identifiant n'ouvre qu'une activité de démonstration (sujet 203).
  if (ev.fromSupabase) { toast("Connecte-toi pour pointer"); return; }
  if (val !== _eventCheckinCode(ev)) { toast("Code incorrect — vérifie avec l'organisateur"); return; }
  closeModal();
  _checkInViaCode(ev);
}

// Le SERVEUR compare le code, tient la fenêtre et exige l'inscription (IRL-12).
// Le verdict est dit tel quel ; « ok » marque le pointage local.
async function _pointerParCodeServeur(ev, code) {
  const etatAuScan = state, compteAuScan = MY_UID;
  var verdict = await supaPointerParCode(ev.id, code);
  if (state !== etatAuScan || MY_UID !== compteAuScan) return verdict;
  // Déjà pointé sur cet appareil : le serveur est interrogé quand même (l'accueil
  // montre ce nouveau scan, et une participation retirée depuis est refusée).
  if (_hasCheckedIn(ev)) {
    if (verdict === "non_inscrit" || verdict === "liste_attente") _annulerPointeLocal(ev);
    else if (verdict !== "ok") verdict = "deja_pointe";
  }
  if (verdict === "ok" || verdict === "deja_pointe") {
    closeModal();
    _marquerPointeLocal(ev);
    toast(verdict === "ok" ? "Arrivée confirmée — bon moment !" : "Tu as déjà pointé ton arrivée", "success");
    _refreshEventDetailIfOpen(ev.id);
    if (verdict === "ok" && typeof _announceNewBadges === "function") _announceNewBadges();
    return verdict;
  }
  _direRefusPointage(verdict, ev.id);
  return verdict;
}
function _direRefusPointage(verdict, id) {
  var messages = {
    code_incorrect: "Code incorrect — vérifie avec l'organisateur",
    trop_d_essais: "Trop d'essais : attends une minute avant de réessayer",
    hors_fenetre: "Le pointage n'est ouvert que de 1 h avant le début jusqu'à la fin",
    annulee: "Cette activité a été annulée",
    non_inscrit: "Inscris-toi à l'activité avant de pointer",
    liste_attente: "Tu es en liste d'attente : le pointage attend une place",
    non_connecte: "Connecte-toi pour pointer",
    introuvable: "Activité introuvable",
  };
  toast(messages[verdict] || "Impossible de confirmer ton arrivée. Scanne à nouveau le QR pour vérifier.", "warning");
  try { if (typeof diagLog === "function") diagLog("pointage " + verdict + " " + id); } catch (e) {}
}

// Pointage validé par code/QR : on court-circuite la vérification GPS (être
// devant le QR de l'accueil EST la preuve de présence, et c'en est une meilleure
// qu'une position à 500 m près).
function _checkInViaCode(ev) {
  if (_hasCheckedIn(ev)) { toast("Tu as déjà pointé ton arrivée"); return; }
  if (!_canCheckIn(ev)) { toast("Le pointage ouvre 1 h avant le début", "warning"); return; }
  // Chemin LOCAL (activité de démonstration) : rien ne part au serveur, et le
  // pointage n'inscrit pas (IRL-12).
  _marquerPointeLocal(ev);
  toast("Arrivée confirmée — bon moment !", "success");
  _refreshEventDetailIfOpen(ev.id);
  if (typeof _announceNewBadges === "function") _announceNewBadges();
}

// Lien profond #irl-checkin-<eventId>-<code> (celui que porte le QR).
// ⚠️ Même correctif que `#irl-event-` ci-dessus, et c'est ici qu'il compte le
// plus : ce lien est celui que porte le QR de pointage. On est physiquement
// devant l'organisateur, on scanne — et avant ce correctif, si l'application
// n'était pas prête au sondage de +1 200 ms, il ne se passait strictement rien.
var _irlCkLinkId = "";
var _irlCkLinkCode = "";
var _irlCkLinkEssais = 0;
var _irlCkLinkAttentes = 0;
var _irlCkLinkTimer = null;
var _irlCkLecture = null;
var IRL_CHECKIN_HASH_RE = /^#irl-checkin-([\w-]{1,100})-([A-Z0-9]{6})$/;
// Valable uniquement dans cet onglet pour le compte qui a scanné.
var _qrConsentement = null;
function oublierQrDeConsentement() { _qrConsentement = null; }

function suspendreQrPourConsentement() {
  const lien = IRL_CHECKIN_HASH_RE.exec(location.hash);
  if (!lien || !state || !_uidEstUnCompte()) return false;
  _qrConsentement = { id: lien[1], code: lien[2], uid: MY_UID, etat: state };
  // Un retour depuis la modale ne doit jamais rejouer automatiquement le scan.
  if (!replaceHistorySafe(history.state, "#irl")) location.replace("#irl");
  _terminerLienPointage();
  return true;
}

function reprendreQrApresConsentement(caseAccord) {
  const scan = _qrConsentement;
  oublierQrDeConsentement();
  if (!scan || scan.uid !== MY_UID || scan.etat !== state || consentementRequis() ||
      !caseAccord.isConnected || !caseAccord.closest("#modalBackdrop.active")) return false;
  openModal('<div class="modal-title" id="repriseQrAttente">Ouverture de la sortie…</div>');
  const attente = document.getElementById("repriseQrAttente");
  const toujoursIci = () => scan.uid === MY_UID && scan.etat === state && !consentementRequis()
    && attente.isConnected && !!attente.closest("#modalBackdrop.active");
  (async function () {
    let sorties;
    try { sorties = await supaLoadEvents(null, scan.id); }
    catch (e) { sorties = null; }
    if (!toujoursIci()) return;
    closeModal();
    // Activité privée, personne non invitée : le scan part sur un geste explicite.
    if (sorties && !sorties.length) {
      openModal('<div class="modal-title">Confirmer mon arrivée</div>'
        + '<button type="button" class="btn primary block" id="confirmerScanSansFiche">Confirmer mon arrivée</button>');
      document.getElementById("confirmerScanSansFiche").onclick = function () {
        closeModal();
        if (state === scan.etat && MY_UID === scan.uid && !consentementRequis()) _scannerSansFiche(scan.id, scan.code);
      };
      return;
    }
    if (!sorties || sorties.length !== 1 || sorties[0].id !== scan.id) {
      toast(sorties ? "Sortie indisponible." : "Impossible de charger la sortie. Scanne à nouveau le QR.");
      return;
    }
    fusionnerEvenementsServeur(sorties);
    openEventDetails(scan.id);
    const contenu = document.getElementById("eventDetailContent");
    const bouton = document.createElement("button");
    bouton.type = "button"; bouton.className = "btn primary block"; bouton.textContent = "Confirmer mon arrivée";
    contenu.before(bouton);
    bouton.id = "confirmerArriveeApresAccord";
    bouton.onclick = async function () {
      const ev = _findCanonicalEvent(scan.id);
      if (window._openEventDetailId !== scan.id || state !== scan.etat || MY_UID !== scan.uid ||
          consentementRequis() || !ev || !_pointageServeur(ev)) { bouton.remove(); return; }
      bouton.disabled = true;
      const verdict = await _pointerParCodeServeur(ev, scan.code);
      if (verdict === "erreur") bouton.disabled = false; else bouton.remove();
    };
    bouton.focus({ preventScroll: true });
  })();
  return true;
}

function _terminerLienPointage() {
  clearTimeout(_irlCkLinkTimer);
  _irlCkLinkTimer = null;
  _irlCkLecture = null;
  _irlCkLinkId = ""; _irlCkLinkCode = ""; _irlCkLinkEssais = 0; _irlCkLinkAttentes = 0;
}

// L'activité n'est pas lisible par ce compte : seul le verdict du serveur compte.
async function _scannerSansFiche(id, code) {
  const etat = state, uid = MY_UID;
  const verdict = await supaPointerParCode(id, code);
  if (state !== etat || MY_UID !== uid) return;
  if (verdict === "non_inscrit") toast("Tu n'es pas inscrit·e à cette activité", "warning");
  else if (verdict === "ok" || verdict === "deja_pointe") toast("Arrivée confirmée — bon moment !", "success");
  else if (verdict === "introuvable") toast("Activité introuvable ou supprimée");
  else _direRefusPointage(verdict, id);
}

async function _chargerSortieDuPointage(id) {
  const lecture = { hash: location.hash, etat: state, uid: MY_UID }, code = _irlCkLinkCode;
  _irlCkLecture = lecture;
  let sorties;
  try { sorties = await supaLoadEvents(null, id); }
  catch (e) { sorties = null; }
  if (_irlCkLecture !== lecture) return;
  if (location.hash !== lecture.hash || state !== lecture.etat || MY_UID !== lecture.uid) {
    _terminerLienPointage();
    return;
  }
  _irlCkLecture = null;
  if (!_irlLienAppPrete()) { _irlCkLinkReplanifier(); return; }
  if (sorties && sorties.length === 1 && sorties[0].id === id) {
    fusionnerEvenementsServeur(sorties);
    _openIrlCheckinFromHash();
    return;
  }
  _terminerLienPointage();
  // Une activité PRIVÉE est invisible à qui n'y est pas invité : le scan part
  // quand même, sinon l'accueil ne verrait jamais arriver cette personne.
  if (sorties && !sorties.length && typeof _uidEstUnCompte === "function" && _uidEstUnCompte()) {
    // Retiré de l'adresse d'abord : un rechargement ne rejoue pas le scan.
    replaceHistorySafe(history.state, "#irl");
    await _scannerSansFiche(id, code);
    return;
  }
  toast(sorties ? "Activité introuvable ou supprimée" : "Impossible de charger l’activité. Scanne à nouveau le QR.");
}

function _irlCkLinkReplanifier() {
  if (_irlCkLinkTimer) return;
  _irlCkLinkTimer = setTimeout(function () {
    _irlCkLinkTimer = null;
    _openIrlCheckinFromHash();
  }, 700);
}

function _openIrlCheckinFromHash() {
  var m = IRL_CHECKIN_HASH_RE.exec(location.hash || "");
  if (!m) { _terminerLienPointage(); return false; }
  if (typeof consentementRequis === "function" && consentementRequis()) {
    if (!suspendreQrPourConsentement() && ++_irlCkLinkAttentes <= 600) _irlCkLinkReplanifier();
    planifierConsentementRequis();
    return false;
  }
  if (m[1] !== _irlCkLinkId || m[2] !== _irlCkLinkCode) {
    _terminerLienPointage();
    _irlCkLinkId = m[1]; _irlCkLinkCode = m[2];
  }
  var id = _irlCkLinkId, code = _irlCkLinkCode;
  if (!id || !code) return false;

  try {
    if (!_irlLienAppPrete()) {
      if (++_irlCkLinkAttentes <= 600) _irlCkLinkReplanifier();
      return false;
    }
    var ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e.id === id; });
    if (!ev) {
      if (window._supaReal && typeof supaLoadEvents === "function") {
        if (!_irlCkLecture) _chargerSortieDuPointage(id);
        return false;
      }
      if (++_irlCkLinkEssais <= 12) { _irlCkLinkReplanifier(); return false; }
      _terminerLienPointage();
      toast("Activité introuvable ou supprimée");
      return false;
    }
    // Même règle qu'au-dessus, et elle compte davantage ici : un id mémorisé qui
    // survivrait au pointage ferait re-pointer à chaque `hashchange` suivant.
    _terminerLienPointage();
    if (typeof goTo === "function") goTo("irl");
    openEventDetails(id);
    // Un code faux ouvre quand même la fiche — la personne est devant le bon
    // événement, elle peut pointer autrement — mais ne pointe PAS.
    if (_pointageServeur(ev)) { _pointerParCodeServeur(ev, code); return true; }
    if (ev.fromSupabase) { toast("Connecte-toi pour pointer"); return true; }
    if (code !== _eventCheckinCode(ev)) { toast("Lien de pointage invalide"); return true; }
    _checkInViaCode(ev);
    return true;
  } catch (e) {
    if (++_irlCkLinkAttentes <= 600) _irlCkLinkReplanifier();
    return false;
  }
}
window.addEventListener("hashchange", function () {
  if (!IRL_CHECKIN_HASH_RE.test(location.hash || "")) { _terminerLienPointage(); return; }
  _openIrlCheckinFromHash();
});
(function _irlCheckinDeepLinkBoot() {
  if (!/#irl-checkin-/.test(location.hash || "")) return;
  _irlCkLinkTimer = setTimeout(function () { _irlCkLinkTimer = null; _openIrlCheckinFromHash(); }, 1200);
})();
window.addEventListener("passio:app-ready", function () {
  if (!_irlCkLinkId && !/#irl-checkin-/.test(location.hash || "")) return;
  _irlCkLinkAttentes = 0; _irlCkLinkEssais = 0;
  _openIrlCheckinFromHash();
});

// rencontres:validation-organisation-v1
var RENCONTRES_VALIDATION_ORGANISATION = "rencontres:validation-organisation-v1";
// `focusUid` (optionnel) : la personne dont la demande a été touchée dans les
// notifications — elle passe en tête et ressort visuellement (2026-11-23).
async function openEventParticipantValidation(id, focusUid, origine) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev) || !window._supaReal) return;
  const compte = MY_UID, etat = state;
  const toujoursVisible = () => MY_UID === compte && state === etat &&
    (!origine || (origine.isConnected && origine.closest("#modalBackdrop.active")));
  let r;
  try { r = await supa.rpc("participants_validation", { p_event_id: id }); }
  catch (e) { if (toujoursVisible()) toast("Liste indisponible — réessaie"); return; }
  if (!toujoursVisible()) return;
  if (r.error) { toast("Liste indisponible — réessaie"); return; }
  let lignes = (r.data || []).filter(a => a.user_id !== MY_UID && a.rsvp !== "declined");
  // Les noms : un participant jamais croisé ici s'affichait « Participant ».
  try {
    const inconnus = lignes.map(a => a.user_id).filter(u => !(userById(u) || {}).name);
    if (inconnus.length && typeof _resolveProfilesByIds === "function") await _resolveProfilesByIds(inconnus);
  } catch (e) { try { diagLog("validation : noms — " + (e && e.message)); } catch (_) {} }
  if (!toujoursVisible()) return;
  const rang = a => (a.user_id === focusUid ? 0 : (a.rsvp === "going" && !a.valide ? 1 : 2));
  lignes = lignes.slice().sort((x, y) => rang(x) - rang(y));
  const nbAttente = lignes.filter(a => a.rsvp === "going" && !a.valide).length;
  // Le compte lu ici EST celui de la base : la pastille de la carte et le bouton
  // de la fiche le reprennent (2026-11-27, ergonomie a).
  _poserDemandesAValider(id, nbAttente, compte);
  const ligneHtml = a => {
    const u = userById(a.user_id) || {};
    const enAttente = a.rsvp === "going" && !a.valide;
    const differe = _retraitParticipantEnAttente(id, a.user_id);
    const statut = differe ? "Retrait dans quelques secondes…" : a.valide ? "Validé·e" : (enAttente ? "Demande en attente" : (a.rsvp === "waitlist" ? "Liste d’attente" : "Intéressé·e"));
    return '<div class="ev-valid-row" data-uid="' + escapeHtml(a.user_id) + '" style="display:flex;align-items:center;gap:10px;padding:12px;border-radius:14px;margin-top:8px;'
      + (a.user_id === focusUid ? 'background:rgba(124,58,237,.08);border:1px solid rgba(124,58,237,.35);' : 'border:1px solid var(--border);') + '">'
      + '<div style="flex:1;min-width:0;cursor:pointer" onclick="closeModal();openUserProfile(' + "'" + escapeJsArg(a.user_id) + "'" + ')">'
      + '<div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHtml(u.name || "Participant") + '</div>'
      + '<div style="font-size:12px;color:' + (enAttente ? 'var(--accent,#7c3aed)' : 'var(--muted)') + '">' + statut + '</div></div>'
      + (differe
        ? '<button class="btn small ghost ev-valid-annuler" data-retrait-annuler="' + escapeHtml(a.user_id) + '" onclick="annulerRetraitParticipant(\'' + escapeJsArg(id) + '\',\'' + escapeJsArg(a.user_id) + '\')">Annuler</button>'
        : (enAttente ? '<button class="btn small primary" onclick="validerEventParticipant(\'' + escapeJsArg(id) + '\',\'' + escapeJsArg(a.user_id) + '\',true)">Valider</button>' : '')
          + '<button class="btn small ghost" data-retrait="' + escapeHtml(a.user_id) + '" onclick="retirerParticipantDiffere(\'' + escapeJsArg(id) + '\',\'' + escapeJsArg(a.user_id) + '\',' + (enAttente ? 'true' : 'false') + ')">' + (enAttente ? 'Refuser' : 'Retirer') + '</button>')
      + '</div>';
  };
  openModal('<div class="modal-handle"></div><div class="modal-title" data-validation-ev="' + escapeHtml(id) + '">Participants</div>'
    + '<div class="modal-subtitle">' + escapeHtml(ev.title || "") + (nbAttente ? ' · ' + nbAttente + ' demande' + (nbAttente > 1 ? 's' : '') + ' en attente' : '') + '</div>'
    + '<div style="font-size:13px;color:var(--muted);margin-top:4px">Valider ouvre l’adresse, le contact et la discussion. Retirer ferme ces accès.</div>'
    + lignes.map(ligneHtml).join("")
    + (lignes.length ? '' : '<p style="color:var(--muted);margin-top:12px">Aucune demande en cours.</p>')
    + '<button class="btn secondary block" style="margin-top:14px" onclick="closeModal()">Fermer</button>');
}
async function validerEventParticipant(id, uid, accepter, rouvrir) {
  try {
    const r = await supa.rpc("valider_participant", { p_event_id: id, p_user_id: uid, p_accepter: accepter });
    if (r.error || r.data !== true) {
      toast("Modification non confirmée — réessaie");
      if (rouvrir === false && _validationOuverte(id)) await openEventParticipantValidation(id, uid);
      return false;
    }
    if (accepter) _pousserPushNotif(uid, "event_accepted", "", id);
    toast(accepter ? "Participation validée" : "Participant retiré");
    // La notification correspondante ne repropose plus ses boutons.
    try {
      (state.notifications || []).forEach(function (n) {
        if (n && n.kind === "event_join" && n.refId === id && n.fromId === uid && typeof _demandeAbonnementTraitee === "function")
          _demandeAbonnementTraitee(n.id, accepter ? "validée" : "refusée");
      });
    } catch (e) {}
    // Un retrait DIFFÉRÉ (5 s) se règle peut-être fenêtre fermée : on ne la
    // rouvre pas par-dessus ce que la personne fait maintenant.
    if (rouvrir !== false || _validationOuverte(id)) await openEventParticipantValidation(id, uid);
    else rafraichirDemandesAValider(id, true);
    // Les compteurs (`confirmes`) viennent de changer en base : on les relit,
    // sinon la fiche gardait la personne validée « en attente » jusqu'au
    // prochain chargement (contre-revue du 2026-12-01, P2).
    if (typeof _relireComptesSortie === "function") _relireComptesSortie(id);
    return true;
  } catch (e) { toast("Modification non confirmée — réessaie"); return false; }
}
async function _relireComptesSortie(id) {
  if (!window._supaReal || typeof supaLireParticipants !== "function") return;
  const compte = MY_UID, etat = state;
  try {
    const lu = await supaLireParticipants([id], "validation participants");
    if (MY_UID !== compte || state !== etat || !lu || !lu.comptesLus) return;
    const c = lu.countsByEvent ? lu.countsByEvent[id] : null;
    if (!c) return;
    for (const copie of _copiesSortieOrganisation(id)) copie.counts = Object.assign({}, copie.counts || {}, c);
    saveState();
    _patchEventCardJoin(id);
    _refreshEventDetailIfOpen(id);
  } catch (e) { try { diagLog("validation : relecture des compteurs — " + (e && e.message)); } catch (_) {} }
}

// ── RETIRER / REFUSER : 5 S POUR ANNULER (2026-11-27, ergonomie c) ──────────
// « Retirer » agissait au premier appui : un doigt qui glisse sur la mauvaise
// ligne fermait l'adresse, le contact et la discussion à quelqu'un. Même
// mécanique que l'invitation (`inviteToEvent`, EVENT_INVITE_ANNULER_MS) : la
// ligne dit « Retrait dans quelques secondes… », son bouton devient « Annuler »,
// et l'écriture ne part qu'au bout du délai. La base reste seule juge du verdict.
window._retraitsParticipantsEnAttente = window._retraitsParticipantsEnAttente || {};
function _retraitParticipantEnAttente(id, uid) {
  return !!window._retraitsParticipantsEnAttente[id + "|" + uid];
}
function _validationOuverte(id) {
  const t = document.querySelector("#modalBackdrop.active [data-validation-ev]");
  return !!t && t.getAttribute("data-validation-ev") === id;
}
function retirerParticipantDiffere(id, uid, demande) {
  const cle = id + "|" + uid;
  if (window._retraitsParticipantsEnAttente[cle]) return;
  const compte = MY_UID;
  window._retraitsParticipantsEnAttente[cle] = setTimeout(function () {
    delete window._retraitsParticipantsEnAttente[cle];
    if (MY_UID !== compte) return;
    validerEventParticipant(id, uid, false, false);
  }, EVENT_INVITE_ANNULER_MS);
  _repeindreLigneValidation(id, uid);
  toast((demande ? "Demande refusée" : "Participant retiré") + " dans 5 s — touche « Annuler » pour la retenir");
}
function annulerRetraitParticipant(id, uid) {
  const cle = id + "|" + uid;
  const t = window._retraitsParticipantsEnAttente[cle];
  if (t) { clearTimeout(t); delete window._retraitsParticipantsEnAttente[cle]; }
  toast("Retrait annulé");
  if (_validationOuverte(id)) openEventParticipantValidation(id, uid);
}
// La ligne seule change (pas de relecture serveur pour un geste encore réversible).
function _repeindreLigneValidation(id, uid) {
  if (!_validationOuverte(id)) return;
  const sel = '#modalBackdrop.active .ev-valid-row[data-uid="' + (window.CSS && CSS.escape ? CSS.escape(uid) : uid) + '"]';
  const l = document.querySelector(sel);
  if (!l) return;
  const st = l.querySelector("div > div:nth-child(2)");
  if (st) st.textContent = "Retrait dans quelques secondes…";
  l.querySelectorAll(":scope > button").forEach(function (b) { b.remove(); });
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn small ghost ev-valid-annuler";
  b.setAttribute("data-retrait-annuler", uid);
  b.textContent = "Annuler";
  b.addEventListener("click", function () { annulerRetraitParticipant(id, uid); });
  l.appendChild(b);
  try { b.focus({ preventScroll: true }); } catch (e) {}
}

// ── DEMANDES À VALIDER, VUES PAR L'ORGANISATION (2026-11-27, ergonomie a) ───
// Une demande de participation n'apparaissait ni sur la carte, ni sur la fiche,
// ni dans « Gérer » : l'organisation l'apprenait par la cloche, ou jamais. Le
// NOMBRE vient de la base (`participants_validation`, la même lecture que la
// fenêtre « Participants », paginée par `_lireFileOrganisation`) — jamais
// déduit des listes locales, qui ne savent pas ce qui est validé. Une lecture par
// activité que JE gère, à venir, au plus une par minute ; inconnu = rien affiché.
const DEMANDES_A_VALIDER_TTL_MS = 60000;
const _demandesAValiderCache = {};
function _cleDemandes(id, compte) { return String(compte || "") + "|" + id; }
function demandesAValider(id) {
  const c = _demandesAValiderCache[_cleDemandes(id, MY_UID)];
  return c && typeof c.n === "number" ? c.n : null;
}
function _poserDemandesAValider(id, n, compte) {
  if (compte !== MY_UID || typeof n !== "number") return;
  const cle = _cleDemandes(id, compte);
  const c = _demandesAValiderCache[cle] || (_demandesAValiderCache[cle] = {});
  const avant = c.n;
  c.n = n; c.t = Date.now();
  if (avant !== n) _signalerDemandesAValider(id);
}
function _demandesLisibles(ev) {
  return !!(ev && window._supaReal && ev.fromSupabase && _canManageEvent(ev) && !_eventIsCancelled(ev) && !_eventIsOver(ev));
}
function rafraichirDemandesAValider(id, force) {
  const ev = _findCanonicalEvent(id);
  if (!_demandesLisibles(ev)) return Promise.resolve(null);
  const compte = MY_UID, etat = state;
  const cle = _cleDemandes(id, compte);
  const c = _demandesAValiderCache[cle] || (_demandesAValiderCache[cle] = {});
  if (c.enVol) return c.enVol;
  if (!force && c.t && Date.now() - c.t < DEMANDES_A_VALIDER_TTL_MS) return Promise.resolve(c.n);
  c.t = Date.now();   // même un échec attend la minute suivante : pas de rafale de relectures
  c.enVol = _lireFileOrganisation(id).then(function (lignes) {
    if (MY_UID !== compte || state !== etat) return null;
    const n = lignes.filter(function (a) { return a.user_id !== compte && a.rsvp === "going" && !a.valide; }).length;
    _poserDemandesAValider(id, n, compte);
    return n;
  }, function () {
    try { if (typeof diagLog === "function") diagLog("demandes à valider : lecture KO"); } catch (_) {}
    return null;
  }).then(function (n) { c.enVol = null; return n; });
  return c.enVol;
}
// Les surfaces qui montrent le nombre le relisent ici (aucune ne le recalcule).
function _signalerDemandesAValider(id) {
  try { if (window.PassioUIV4A2 && typeof PassioUIV4A2.refresh === "function") PassioUIV4A2.refresh(); } catch (e) {}
  try { if (window._openEventDetailId === id && window.PassioUIV4B && typeof PassioUIV4B.refresh === "function") PassioUIV4B.refresh(); } catch (e) {}
  const b = document.querySelector('#modalBackdrop.active [data-gerer-demandes="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  if (b) _peindreBoutonDemandes(b, demandesAValider(id));
}
function texteDemandesAValider(n) {
  return n + " demande" + (n > 1 ? "s" : "") + " à valider";
}
function _peindreBoutonDemandes(b, n) {
  b.hidden = !(n > 0);
  if (n > 0) b.textContent = texteDemandesAValider(n);
}
