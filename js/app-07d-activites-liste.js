// ===== Panneau de filtres : 3 onglets carrés (Date / Distance / Horaire) =====
// Un seul volet visible à la fois (2026-07-22). Avant, les 3 réglages étaient
// empilés — un bouton, un <select> natif et un second bouton — ce qui donnait
// trois contrôles d'apparence différente pour trois filtres de même rang.

// Paliers du curseur de distance. L'index 0 = aucune limite ; les autres
// reprennent EXACTEMENT les valeurs de l'ancien <select> (le filtrage lit
// toujours `irlDistanceFilter` en km, rien d'autre ne change).
const IRL_DISTANCE_STEPS = ["", "5", "10", "25", "50", "100", "250", "500", "1000", "5000"];

function setIrlFilterTab(tab) {
  window._irlFilterTab = tab;
  _syncIrlFilterTabs();
  if (tab === "date") _renderIrlInlineCal();
  if (tab === "time") _syncIrlTimeUI();
}

function _syncIrlFilterTabs() {
  var tab = window._irlFilterTab || "date";
  var map = {
    date:     { btn: "irlFtabDate", pane: "irlPaneDate", on: !!(irlDateFilters && irlDateFilters.size) },
    distance: { btn: "irlFtabDist", pane: "irlPaneDist", on: !!irlDistanceFilter },
    time:     { btn: "irlFtabTime", pane: "irlPaneTime", on: !!irlTimeFilter },
  };
  Object.keys(map).forEach(function (k) {
    var cfg = map[k];
    var btn = document.getElementById(cfg.btn);
    var pane = document.getElementById(cfg.pane);
    if (btn) {
      btn.classList.toggle("sel", k === tab);
      btn.classList.toggle("has", cfg.on);
      btn.setAttribute("aria-selected", k === tab ? "true" : "false");
    }
    if (pane) pane.classList.toggle("on", k === tab);
  });
}

// --- Calendrier en ligne ------------------------------------------------
// Le volet Date affiche un VRAI calendrier (mois navigable) : 1 tap = un jour,
// un 2ᵉ tap plus loin = une période. Les jours qui portent au moins un
// événement sont pointés, sinon on choisit à l'aveugle.
function _irlCalMonthDate() {
  if (!window._irlCalMonth) {
    var base = (irlCustomDate && irlCustomDate.start) ? new Date(irlCustomDate.start) : new Date();
    window._irlCalMonth = new Date(base.getFullYear(), base.getMonth(), 1);
  }
  return window._irlCalMonth;
}

function irlCalNavMonth(delta) {
  var m = _irlCalMonthDate();
  var next = new Date(m.getFullYear(), m.getMonth() + delta, 1);
  // Plancher au mois courant : au-delà, le calendrier n'offrirait que des jours
  // morts (la liste ne contient que les événements à venir).
  if (!irlShowPast) {
    var now = new Date();
    var floor = new Date(now.getFullYear(), now.getMonth(), 1);
    if (next < floor) return;
  }
  window._irlCalMonth = next;
  _renderIrlInlineCal();
}

// Jours (timestamp minuit) portant au moins un événement à venir.
function _irlEventDaySet() {
  var set = {};
  // Les AUTRES filtres s'appliquent (2026-11-28, sujet 124) : une pastille
  // promet qu'un tap sur ce jour montre une activité. Le filtre de date est
  // suspendu le temps du calcul (sinon seuls les jours déjà choisis seraient
  // pointés), comme `renderIrlPassionTiles` suspend celui de passion.
  var savedDates = irlDateFilters;
  try {
    irlDateFilters = new Set();
    _filterIrlEvents(allEvents()).forEach(function (e) {
      var ts = e && e.date;              // même champ que le filtre de date
      if (!ts) return;
      // Seulement ce que la liste montrerait (2026-11-27) : un jour dont la
      // seule activité est annulée, ou déjà finie, portait une pastille. Et
      // seulement le RÉEL (2026-11-28, sujet 112) : 15 jours pointés pour
      // 15 jours d'exemples.
      if (_eventIsCancelled(e) || _irlEstExemple(e)) return;
      var d = new Date(ts);
      set[new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()] = 1;
    });
  } catch (err) { /* pas d'événements = pas de pastilles */ }
  finally { irlDateFilters = savedDates; }
  return set;
}

function _renderIrlInlineCal() {
  var grid = document.getElementById("irlCalGrid");
  var lbl = document.getElementById("irlCalMonthLbl");
  if (!grid) return;

  var m = _irlCalMonthDate();
  if (lbl) {
    var t = m.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    lbl.textContent = t.charAt(0).toUpperCase() + t.slice(1);
  }

  var today = new Date();
  var todayTs = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  var first = new Date(m.getFullYear(), m.getMonth(), 1);
  var lead = (first.getDay() + 6) % 7; // semaine qui commence le LUNDI
  var days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  var withEvents = _irlEventDaySet();
  var selStart = irlCustomDate ? _startOfDayTs(irlCustomDate.start) : null;
  var selEnd = irlCustomDate ? _startOfDayTs(irlCustomDate.end) : null;

  var html = "";
  for (var i = 0; i < lead; i++) html += '<span class="irl-cal-day empty"></span>';
  for (var d = 1; d <= days; d++) {
    var ts = new Date(m.getFullYear(), m.getMonth(), d).getTime();
    var cls = "irl-cal-day";
    if (ts === todayTs) cls += " today";
    if (selStart != null && ts >= selStart && ts <= selEnd) {
      cls += " sel";
      if (ts === selStart) cls += " sel-start";
      if (ts === selEnd) cls += " sel-end";
    }
    if (withEvents[ts]) cls += " has-ev";
    // Un jour passé ne peut RIEN donner tant qu'on regarde les événements à
    // venir : on le grise et on le rend inerte plutôt que de laisser choisir une
    // date qui ne renverra jamais rien.
    var dead = ts < todayTs && !irlShowPast;
    if (ts < todayTs) cls += " past";
    html += '<button type="button" class="' + escapeHtml(cls) + '"' + (dead ? " disabled" : "")
      + ' data-irl-cal-ts="' + ts + '">' + d + "</button>";
  }
  grid.innerHTML = html;
  // Sans script dans le balisage (CSP) : chaque rendu remplace les boutons, on
  // relie donc les NOUVEAUX — un écouteur par bouton, jamais de doublon. La date
  // est une donnée numérique relue à l'appui ; un jour `disabled` ne clique pas.
  grid.querySelectorAll("button[data-irl-cal-ts]").forEach(function (b) {
    b.addEventListener("click", function () {
      var jour = Number(b.getAttribute("data-irl-cal-ts"));
      if (Number.isFinite(jour)) irlCalPick(jour);
    });
  });

  // Reculer avant le mois courant n'ouvre que des jours morts.
  var prev = document.getElementById("irlCalPrev");
  if (prev) {
    var atFloor = !irlShowPast
      && m.getFullYear() === today.getFullYear() && m.getMonth() === today.getMonth();
    prev.disabled = atFloor;
    prev.style.opacity = atFloor ? ".35" : "1";
  }
}

// 1ᵉʳ tap = un jour ; 2ᵉ tap postérieur = fin de période ; tap antérieur ou
// 3ᵉ tap = on repart d'un jour unique (règle des sélecteurs de séjour).
function irlCalPick(ts) {
  if (!irlDateFilters) irlDateFilters = new Set();
  var start = irlCustomDate ? _startOfDayTs(irlCustomDate.start) : null;
  var fin = irlCustomDate ? _startOfDayTs(irlCustomDate.end) : null;
  // Retoucher une borne de la période choisie la DÉSÉLECTIONNE (2026-11-28,
  // sujet 124) — et elle seule : les cases « Aujourd'hui », « Cette semaine »…
  // restent. Avant, retoucher le jour choisi le re-sélectionnait, et la seule
  // sortie était le ✕, qui efface TOUTES les dates.
  if (irlDateFilters.has("custom") && start != null && (ts === start || ts === fin)) {
    irlDateFilters.delete("custom");
    irlCustomDate = null;
    window._irlCalPending = false;
    renderIRL();
    _renderIrlInlineCal();
    return;
  }
  if (window._irlCalPending && start != null && ts > start) {
    irlCustomDate = { start: start, end: _endOfDayTs(ts) };
    window._irlCalPending = false;
  } else {
    irlCustomDate = { start: ts, end: _endOfDayTs(ts) };
    window._irlCalPending = true;
  }
  irlDateFilters.add("custom");
  renderIRL();
  _renderIrlInlineCal();
}

function _startOfDayTs(ts) {
  var d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function _endOfDayTs(ts) {
  var d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

// --- Curseur de distance ------------------------------------------------
function setIrlDistanceFromRange(idx) {
  irlDistanceFilter = IRL_DISTANCE_STEPS[parseInt(idx, 10) || 0] || "";
  _syncIrlDistanceUI();
  // Le glissement produit un événement par pixel : on ne re-rend qu'à l'arrêt.
  clearTimeout(window._irlDistT);
  window._irlDistT = setTimeout(function () { renderIRL(); }, 180);
}

function clearIrlDistanceFilter() {
  irlDistanceFilter = "";
  _syncIrlDistanceUI();
  renderIRL();
}

function _syncIrlDistanceUI() {
  var range = document.getElementById("irlDistanceRange");
  var lbl = document.getElementById("irlDistLabel");
  var sum = document.getElementById("irlDistSum");
  var clear = document.getElementById("irlDistClearBtn");
  var idx = IRL_DISTANCE_STEPS.indexOf(irlDistanceFilter || "");
  if (idx < 0) idx = 0;
  if (range && String(range.value) !== String(idx)) range.value = idx;
  if (lbl) lbl.textContent = irlDistanceFilter ? "entre 0 et " + irlDistanceFilter + " km" : "Toutes distances";
  if (sum) {
    sum.textContent = irlDistanceFilter
      ? "Autour de " + _irlReferenceLabel() + " · " + irlDistanceFilter + " km max"
      : "Aucune limite de distance";
  }
  if (clear) clear.style.display = irlDistanceFilter ? "block" : "none";
}

// ═════════════════════════════════════════════════════════════════════════
// PAGE « Filtre » DE « Rencontrer » (2026-09-04) — les commandes explicites.
// ────────────────────────────────────────────────────────────────────────
// La maquette validée du 2026-09-04 remplace les quatre « intentions »
// (Tous · Cette semaine · Ma ville · Mes passions) par quatre sections nommées :
// Quand ? · Où ? · Quelles passions ? · Horaire. Ces sections ont besoin de
// commandes qui BASCULENT (un second tap retire le filtre) et de lecteurs
// d'état pour savoir laquelle est cochée.
//
// ⚠️ AUCUN SECOND MOTEUR. Tout ce qui suit écrit dans les MÊMES variables que
// le panneau historique (`irlDateFilters`, `irlDistanceFilter`, `irlTimeFilter`,
// `irlPassionFilters`) et repasse par `renderIRL()`. Couper le lot UI-4A5 rend
// la feuille d'avant, qui lit exactement le même état.
// ═════════════════════════════════════════════════════════════════════════

// « Ce week-end » : samedi 00:00 → dimanche 23:59.
// ⚠️ UN DIMANCHE, LE WEEK-END EST CELUI QUI FINIT CE SOIR, pas celui d'après :
// pointer six jours plus loin ferait dire « ce week-end » à un filtre qui masque
// précisément les activités du jour même.
function _irlWeekendRange() {
  var now = new Date();
  var j = now.getDay();                       // 0 = dimanche, 6 = samedi
  var versSamedi = (j === 0) ? -1 : (6 - j);  // dimanche : la veille
  var sam = new Date(now.getFullYear(), now.getMonth(), now.getDate() + versSamedi, 0, 0, 0, 0);
  var dim = new Date(sam.getFullYear(), sam.getMonth(), sam.getDate() + 1, 23, 59, 59, 999);
  return { start: sam.getTime(), end: dim.getTime() };
}

// Une case « Quand ? » est-elle cochée ? (lecture seule, pour l'affichage)
function irlDateFilterActif(val) {
  return !!(irlDateFilters && irlDateFilters.has(val));
}

// ── Distance : les paliers de la maquette (5 / 10 / 25 / 50 km) ─────────
// Même variable que le curseur historique : `irlDistanceFilter`, en km, en
// chaîne. Un second tap sur le palier actif le retire — sans quoi une distance
// choisie par erreur ne pourrait plus être annulée depuis cette page.
function irlDistanceValue() { return irlDistanceFilter || ""; }

function setIrlDistanceKm(km) {
  var v = String(km == null ? "" : km);
  // ⚠️ PAS DE DISTANCE SANS CENTRE (2026-11-27). Sans ville choisie ni position
  // obtenue, « 10 km » filtrait en silence autour de PARIS (le repli de
  // `_irlReferenceLoc`) : une personne à Lyon lisait « Afficher 10 résultats »
  // — Boulogne, Neuilly, Montreuil — et croyait qu'il n'y avait rien près
  // d'elle. On demande d'abord le centre ; le palier n'est pas posé.
  if (v && irlDistanceFilter !== v && !_irlAReferenceReelle()) {
    try { toast("Choisis d'abord une ville ou ta position dans « Où ? ».", "warning"); } catch (e) {}
    if (typeof openIrlCitySelector === "function") openIrlCitySelector();
    _syncIrlDistanceUI();
    return;
  }
  irlDistanceFilter = (irlDistanceFilter === v) ? "" : v;
  _syncIrlDistanceUI();
  renderIRL();
}

// ── Horaire : Matin / Après-midi / Soir ───────────────────────
// La clé « 6-12 » est celle que `_syncIrlTimeUI` pose déjà sur les pastilles
// `[data-irltime]` du volet historique : une seule grammaire pour les deux.
function irlTimePresetKey() {
  if (!irlTimeFilter || irlTimeFilter.indexOf(" - ") < 0) return "";
  var p = irlTimeFilter.split(" - ");
  return (parseInt(p[0], 10) || 0) + "-" + (parseInt(p[1], 10) || 0);
}

function setIrlTimePreset(start, end) {
  if (irlTimePresetKey() === start + "-" + end) { clearIrlTimeFilter(); return; }
  // ⚠️ `irlSetQuick` ÉCRIT DANS DEUX <select> qu'il faut avoir peuplés : ils le
  // sont par `_syncIrlTimeUI`, appelée à chaque rendu — mais pas encore si le
  // tout premier geste de l'utilisateur est un tap sur « Matin ».
  _syncIrlTimeUI();
  irlSetQuick(start, end);
}

// ── Passions : « Toutes » / « Mes passions » ───────────────────
// « Toutes » n'est PAS un filtre de plus : c'est l'absence de filtre, donc le
// jeu vide. « Mes passions » pose exactement `_irlMyPassions()` — la même
// liste que le Fil (passions VIVANTES, archives exclues).
function irlPassionsMode() {
  var set = irlPassionFilterSet();
  if (!set.size) return "toutes";
  var miennes = _irlMyPassions();
  if (miennes.length && miennes.length === set.size
    && miennes.every(function (p) { return set.has(p); })) return "miennes";
  return "choix";
}

function setIrlPassionsToutes() {
  irlPassionFilterSet().clear();
  renderIRL();
}

function setIrlPassionsMiennes() {
  var set = irlPassionFilterSet();
  var miennes = _irlMyPassions();
  // Sans passion choisie, le tap vidait le filtre en cours et cochait
  // « Toutes », sans un mot (2026-11-27). On ne touche à rien et on le dit.
  if (!miennes.length) {
    try { toast("Tu n'as pas encore de passion. Choisis-en d'abord pour filtrer dessus.", "info"); } catch (e) {}
    return;
  }
  var deja = irlPassionsMode() === "miennes";
  set.clear();
  if (!deja) miennes.forEach(function (p) { set.add(p); });
  renderIRL();
}

// ── Où ? — le lieu de référence, en deux lignes ─────────────────
// Même règle que `_irlReferenceLoc` : ville choisie > GPS > rien. La seconde
// ligne dit D'OÙ vient le point, ce que « Annecy » tout seul ne dit pas.
// ⚠️ Aucun de ces libellés ne part en télémétrie : la position précise de
// l'utilisateur n'est jamais mesurée (cf. `js/telemetry.js`).
function irlLieuReference() {
  _irlVilleRestaurer();
  if (irlSelectedCity) return { nom: irlSelectedCity.name, sub: "Ville choisie" };
  // LOT-25 (IRL-C04) : après un REFUS, le point est le repli Paris — jamais
  // « Position actuelle », que l'écran affichait pour un point qu'il n'a pas.
  if (irlUserLocation && typeof irlUserLocationError !== "undefined" && irlUserLocationError) {
    return { nom: "Choisir une ville", sub: "Choisis ta ville pour voir les distances" };
  }
  if (irlUserLocation) {
    var el = document.getElementById("irlUserCityName");
    var n = (el && el.textContent && el.textContent !== "…") ? el.textContent : "Ma position";
    return { nom: n, sub: "Position actuelle" };
  }
  return { nom: "Choisir une ville", sub: "Choisis ta ville pour voir les distances" };
}

// Résumé lisible du filtre de date. UN SEUL constructeur : `_syncIrlDateBtn`
// (feuille historique) et la ligne « Choisir une date » de la page Filtre
// l'appellent tous les deux — deux copies auraient divergé au premier ajout.
function irlDateResumeTexte() {
  var active = !!(irlDateFilters && irlDateFilters.size);
  if (!active) return "";
  if (irlCustomDate && irlDateFilters.has("custom")) {
    var f = function (ts) { return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
    var memeJour = new Date(irlCustomDate.start).toDateString() === new Date(irlCustomDate.end).toDateString();
    return memeJour ? f(irlCustomDate.start) : f(irlCustomDate.start) + " → " + f(irlCustomDate.end);
  }
  var noms = { today: "Aujourd'hui", tomorrow: "Demain", week: "Cette semaine",
               weekend: "Ce week-end", month: "Ce mois" };
  return [...irlDateFilters].map(function (k) { return noms[k] || k; }).join(" · ");
}

// Pied de la feuille de filtres : le bouton principal annonce le résultat, et
// « Réinitialiser » s'éteint quand il n'y a rien à réinitialiser (un bouton
// toujours actif qui ne fait rien est un bouton qui ment).
function _syncIrlFiltersFooter(count) {
  var done = document.getElementById("irlFiltersDoneBtn");
  var reset = document.getElementById("irlFiltersResetBtn");
  // La LISTE filtrée (2026-11-28, sujet 112) : le nombre publié est celui des
  // activités RÉELLES, les exemples sont comptés à part. Un nombre seul reste
  // accepté (aucun exemple connu).
  var ex = 0, n = null;
  if (Array.isArray(count)) {
    count.forEach(function (e) { if (_irlEstExemple(e)) ex++; });
    n = count.length - ex;
  } else if (typeof count === "number") n = count;
  //⚠️ POINT UNIQUE DE COMPTAGE. Le pied « Afficher N résultats » de la page
  // Filtre (UI-4A5) LIT ce nombre au lieu de refiltrer de son côté : un second
  // comptage divergerait le jour où `_filterIrlEvents` changerait, et personne
  // ne le verrait — les deux nombres restant plausibles.
  window._irlResultCount = n;
  window._irlResultExemples = ex;
  var avecExemples = irlTexteCompteExemples("Voir");
  if (done && avecExemples) done.textContent = avecExemples;
  else if (done) {
    done.textContent = n === null ? "Voir les activités"
      : n === 0 ? "Aucun résultat"
      : n === 1 ? "Voir 1 activité"
      : "Voir les " + n + " activités";
  }
  if (reset) {
    var active = _irlActiveFilterCount() > 0 || !!irlSearchQuery;
    reset.disabled = !active;
    reset.style.opacity = active ? "1" : ".45";
    reset.style.pointerEvents = active ? "" : "none";
  }
}

// --- Plage horaire (en ligne dans le volet) -----------------------------
// Les deux <select> sont peuplés à la volée : 48 <option> figées dans le
// markup pour un volet rarement ouvert, ce serait 48 nœuds pour rien.
function _syncIrlTimeUI() {
  var s = document.getElementById("irlStartHour");
  var e = document.getElementById("irlEndHour");
  if (!s || !e) return;
  if (!s.options.length) {
    var opts = "";
    for (var i = 0; i <= 23; i++) opts += '<option value="' + i + '">' + String(i).padStart(2, "0") + ":00</option>";
    s.innerHTML = opts;
    e.innerHTML = opts;
  }
  var start = 0, end = 23;
  if (irlTimeFilter && irlTimeFilter.includes(" - ")) {
    var p = irlTimeFilter.split(" - ");
    start = parseInt(p[0].split(":")[0]) || 0;
    end = parseInt(p[1].split(":")[0]) || 23;
  }
  s.value = start;
  e.value = end;
  var ds = document.getElementById("irlDisplayStart");
  var de = document.getElementById("irlDisplayEnd");
  if (ds) ds.textContent = String(start).padStart(2, "0") + ":00";
  if (de) de.textContent = String(end).padStart(2, "0") + ":00";
  var sum = document.getElementById("irlTimeSum");
  if (sum) sum.textContent = irlTimeFilter ? "Activités entre " + irlTimeFilter : "Aucune contrainte d'horaire";
  var clear = document.getElementById("irlTimeClearBtn");
  if (clear) clear.style.display = irlTimeFilter ? "block" : "none";
  // La pastille qui correspond à la plage réglée est cochée : sans ça, revenir
  // sur l'onglet ne dit pas quel prédéfini est en cours.
  var key = irlTimeFilter ? start + "-" + end : "";
  document.querySelectorAll("#irlPaneTime [data-irltime]").forEach(function (b) {
    b.classList.toggle("active", b.getAttribute("data-irltime") === key);
  });
}

// Libellé du point de référence du filtre distance (même règle que
// _irlReferenceLoc : ville choisie > GPS > Paris).
function _irlReferenceLabel() {
  if (typeof irlSelectedCity !== "undefined" && irlSelectedCity) return irlSelectedCity.name;
  var el = document.getElementById("irlUserCityName");
  return (el && el.textContent && el.textContent !== "…") ? el.textContent : "ta position";
}

// `openIrlCalendar` / `applyIrlCalendar` retirées (2026-11-27) : l'ancienne
// modale de dates n'avait plus aucun appelant ; le filtre « custom » est posé
// par le calendrier en ligne (`_renderIrlInlineCal`).

// Retire complètement le filtre de date (le ✕ à côté du bouton calendrier).
function clearIrlDateFilter() {
  if (irlDateFilters) irlDateFilters.clear();
  irlCustomDate = null;
  window._irlCalPending = false;
  renderIRL();
  _renderIrlInlineCal();
}

// Le filtre de date n'a plus qu'UN bouton (icône calendrier) : son libellé
// affiche la période choisie, et le ✕ n'apparaît que s'il y a quelque chose à
// retirer. Remplace les 5 pastilles Aujourd'hui/Demain/… (2026-07-22).
function _syncIrlDateBtn() {
  var label = document.getElementById("irlDateBtnLabel");
  var btn = document.getElementById("irlDateBtn"); // n'existe plus (calendrier en ligne)
  var clear = document.getElementById("irlDateClearBtn");
  if (!label) return;
  var active = !!(irlDateFilters && irlDateFilters.size);
  var txt = irlDateResumeTexte() || "Toutes les dates";
  label.textContent = txt;
  if (btn) {
    btn.style.borderColor = active ? "var(--accent)" : "var(--border)";
    btn.style.color = active ? "var(--accent)" : "var(--text)";
  }
  if (clear) clear.style.display = active ? "block" : "none";
}

// Point de référence pour le filtre distance : ville sélectionnée > GPS > Paris.
function _irlReferenceLoc() {
  if (irlSelectedCity) return { lat: irlSelectedCity.coords[0], lng: irlSelectedCity.coords[1] };
  if (irlUserLocation) return irlUserLocation;
  return { lat: 48.8566, lng: 2.3522 }; // fallback Paris
}

// L'heure d'un événement, en minutes depuis minuit. ⚠️ POINT UNIQUE : un
// événement porte DEUX sources d'heure — le champ `time` (« 20:00 ») et l'heure
// de son timestamp `date`. Elles concordent pour un événement créé dans l'app
// (`date` est construit depuis `time`) et pour un événement Supabase (pas de
// `time` du tout), mais PAS pour les événements de démo, dont la date est
// générée (`Date.now() + n jours`) et le `time` écrit à la main. Le filtre
// horaire lisait le timestamp alors que la carte AFFICHE `time` : une carte
// marquée « 20:00 » disparaissait d'un filtre 18h→23h. On tranche pour l'heure
// AFFICHÉE — c'est celle sur laquelle l'utilisateur croit filtrer.
function _eventTimeMinutes(e) {
  var m = /^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec((e && e.time) || "");
  if (m) {
    var h = parseInt(m[1], 10);
    var mi = parseInt(m[2] || "0", 10);
    if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) return h * 60 + mi;
  }
  var d = new Date((e && e.date) || NaN);
  return isNaN(d.getTime()) ? 0 : d.getHours() * 60 + d.getMinutes();
}

// Libellé « HH:MM » dérivé de la MÊME source que le filtre, pour que ce qui est
// affiché et ce qui est filtré ne puissent pas diverger.
function _eventTimeLabel(e) {
  var mins = _eventTimeMinutes(e);
  return String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0");
}

// ── Prédicat ville — ajouté pour le lot UI-4A1 (intention « Ma ville ») ──────
// Constat de l'audit préalable : AUCUN filtre ville n'existait. `irlSelectedCity`
// ne servait que de point de RÉFÉRENCE (centrage de la carte, distances, tri
// « le plus proche ») ; la liste, elle, n'était pas restreinte. L'intention
// « Ma ville » a donc besoin de ce prédicat explicite — et de rien d'autre :
// aucun rayon inventé, aucun détournement de `irlSearchQuery`.
// Vide ("") = INACTIF = comportement historique strictement inchangé. Seule
// l'intention V4 le pose ; `clearAllIrlFilters()` le remet à vide.
var irlCityIntent = "";

function _normIrlCityName(s) {
  // La classe de la 2ᵉ ligne est la plage des diacritiques combinants
  // U+0300–U+036F : après `normalize("NFD")`, « Sète » devient « s e t e » et
  // non « s te ». Sans elle, le nettoyage suivant transformerait chaque accent
  // en espace et couperait le nom de ville en deux.
  return String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function setIrlCityIntent(name) { irlCityIntent = _normIrlCityName(name); }
function irlCityIntentName() { return irlCityIntent; }

// Ville sélectionnée courante, ou "". `irlSelectedCity` est déclaré en `let` :
// il n'existe donc PAS sur `window` et les modules V4 (chargés hors du bloc app)
// ne peuvent pas le lire directement.
function irlSelectedCityName() { return irlSelectedCity ? String(irlSelectedCity.name || "") : ""; }

// Idem pour `irlPassionFilters` (`let`, et REMPLACÉ le temps d'un calcul dans
// renderIrlPassionTiles) : on le lit à chaud, on ne le capture jamais.
function irlPassionFilterSet() {
  if (!irlPassionFilters) irlPassionFilters = new Set();
  return irlPassionFilters;
}

// « Lyon » doit retenir « Lyon 6e », mais on ne compare jamais en sous-chaîne
// libre (« Lyon » attraperait « Saint-Lyonnais ») : égalité, ou préfixe de MOT.
function _eventMatchesCityIntent(e) {
  var v = _normIrlCityName(e && e.city);
  if (!v || !irlCityIntent) return false;
  if (v === irlCityIntent) return true;
  return v.indexOf(irlCityIntent + " ") === 0 || irlCityIntent.indexOf(v + " ") === 0;
}

// Applique les 5 filtres IRL (passion / type / date / distance / heure) + retire le
// passé. Partagé entre la liste (renderIRL) et les marqueurs (updateIrlMapMarkers)
// pour qu'ils ne divergent jamais. (Factorisé le 2026-06-24.)
function _irlDansPeriode(e, now) {
  return irlShowPast ? _eventIsOver(e) : _eventEndAt(e) > now;
}

function _filterIrlEvents(events) {
  var now = Date.now();
  // On garde les événements EN COURS (commencés mais pas finis) : c'est
  // précisément le moment où l'utilisateur a besoin de l'adresse et du fil de
  // discussion. Les événements terminés ne sortent que via l'onglet « Passés ».
  var filtered = events.filter(function(e) {
    return _irlDansPeriode(e, now);
  });

  // 1. Passion (multi-select) — vide = toutes
  if (irlPassionFilters && irlPassionFilters.size > 0) {
    filtered = filtered.filter(function(e) { return irlPassionFilters.has(e.passion); });
  }
  // 2. Type (Mes events / Inscrit)
  if (irlFilters && irlFilters.size > 0) {
    filtered = filtered.filter(function(e) {
      if (irlFilters.has("mine") && e._mine) return true;
      if (irlFilters.has("joined") && (state.user.joinedEvents || []).includes(e.id)) return true;
      return false;
    });
  }
  // 3. Date (multi-select)
  if (irlDateFilters && irlDateFilters.size > 0) {
    // Calculée UNE fois : la recalculer dans le prédicat la rejouerait pour
    // chaque événement de la liste, pour un résultat rigoureusement identique.
    var _we = irlDateFilters.has("weekend") ? _irlWeekendRange() : null;
    filtered = filtered.filter(function(e) {
      if (irlDateFilters.has("today")) {
        var ts = new Date(); ts.setHours(0,0,0,0);
        var te = new Date(); te.setHours(23,59,59,999);
        if (e.date >= ts.getTime() && e.date <= te.getTime()) return true;
      }
      if (irlDateFilters.has("tomorrow")) {
        var ms = new Date(); ms.setDate(ms.getDate()+1); ms.setHours(0,0,0,0);
        var me = new Date(); me.setDate(me.getDate()+1); me.setHours(23,59,59,999);
        if (e.date >= ms.getTime() && e.date <= me.getTime()) return true;
      }
      if (_we && e.date >= _we.start && e.date <= _we.end) return true;
      // Pas de borne basse « commence après maintenant » (2026-11-27) : une
      // activité EN COURS sortait de « Cette semaine » alors que « Aujourd'hui »
      // et la liste sans filtre la gardent. La période (`_irlDansPeriode`) a
      // déjà retiré ce qui est fini.
      if (irlDateFilters.has("week") && e.date <= now + 7 * 86400000) return true;
      if (irlDateFilters.has("month") && e.date <= now + 30 * 86400000) return true;
      if (irlDateFilters.has("custom") && irlCustomDate && e.date >= irlCustomDate.start && e.date <= irlCustomDate.end) return true;
      return false;
    });
  }
  // 3 bis. Ville — actif SEULEMENT quand l'intention « Ma ville » (UI-4A1) l'a
  // posé. Il s'ajoute par ET aux autres familles, comme elles toutes.
  if (irlCityIntent) {
    filtered = filtered.filter(_eventMatchesCityIntent);
  }
  // 4. Distance — seulement autour d'un point RÉEL (ville choisie ou position
  // obtenue). Sans lui, le repli Paris filtrait en silence (2026-11-27) : le
  // palier reste mémorisé, inerte, et reprend dès qu'un centre existe.
  if (irlDistanceFilter && irlDistanceFilter !== "" && _irlAReferenceReelle()) {
    var maxKm = parseInt(irlDistanceFilter);
    var ref = _irlReferenceLoc();
    filtered = filtered.filter(function(e) {
      var loc = eventLatLng(e);
      if (!loc) return true; // inclure si lieu non géolocalisable
      return calculateDistance(ref.lat, ref.lng, loc[0], loc[1]) <= maxKm;
    });
  }
  // 5. Heure (plage "HH:00 - HH:00") — via _eventTimeMinutes : l'heure LUE sur
  // la carte est celle qui filtre (cf. le commentaire de la fonction).
  if (irlTimeFilter && irlTimeFilter.includes(" - ")) {
    var parts = irlTimeFilter.split(" - ");
    // Fin EXCLUSIVE (2026-11-27) : « Matin » 6-12 et « Après-midi » 12-18 se
    // recouvraient d'une heure (12:30 dans les deux). Une fin à 23 h vaut fin
    // de journée, pour que « Soir » garde 23:00-23:59.
    var sMin = parseInt(parts[0].split(":")[0]) * 60;
    var hFin = parseInt(parts[1].split(":")[0]);
    var eMin = hFin >= 23 ? 24 * 60 : hFin * 60;
    if (eMin <= sMin) eMin = sMin + 60;   // « 18:00 - 18:00 » : l'heure entière, comme avant
    filtered = filtered.filter(function(e) {
      var m = _eventTimeMinutes(e);
      return m >= sMin && m < eMin;
    });
  }
  // 6. Recherche texte (titre / ville / lieu / description / passion) — avant, la
  // recherche masquait juste des cartes en CSS : le compteur, la carte et l'état
  // vide continuaient de compter les événements invisibles.
  // Accents pliés des DEUX côtés (2026-11-27) : « nimes » ne trouvait pas
  // « Nîmes », ni « peche » la « Pêche » — sur clavier mobile, la majorité des
  // saisies. Seuls les diacritiques sont retirés : la ponctuation reste
  // cherchable, contrairement à `_normIrlCityName`.
  if (irlSearchQuery) {
    var plier = function (s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); };
    var q = plier(irlSearchQuery);
    filtered = filtered.filter(function(e) {
      var p = passionById(e.passion) || {};
      return [e.title, e.city, e.venue, e.address, e.desc, e.eventType, p.label]
        .some(function(v) { return plier(v).indexOf(q) > -1; });
    });
  }
  return _reelsAvantExemples(_sortIrlEvents(filtered));
}

// LOT-25 (audit UX/UI du 2026-11-10, IRL-C14) : les vraies activités d'abord,
// les exemples ensuite — 9 des 12 premières cartes étaient des exemples
// ailleurs en France, alors que 7 vraies activités attendaient à Lyon. Tri
// STABLE : l'ordre choisi (imminent, proche, populaire) tient dans chaque groupe.
function _reelsAvantExemples(list) {
  var reels = [], exemples = [];
  (list || []).forEach(function (e) { (_irlEstExemple(e) ? exemples : reels).push(e); });
  return reels.concat(exemples);
}

// Le discriminant d'une activité d'EXEMPLE, en un seul point (2026-11-28,
// sujet 112) : `PassioFirstRun.evenementDemo` (identifiant court « e<N> » du
// seed), le même que celui du tri ci-dessus. Les COMPTEURS de l'écran (pied
// « Afficher N résultats », tuiles de passions, pastilles du calendrier) ne
// comptent que le RÉEL : 35 « résultats » annoncés pour 35 exemples faisaient
// croire à une ville animée qui n'existait pas.
function _irlEstExemple(e) {
  try { return !!(window.PassioFirstRun && typeof PassioFirstRun.evenementDemo === "function" && PassioFirstRun.evenementDemo(e)); }
  catch (x) { return false; }
}

// Le libellé du compteur quand des EXEMPLES sont affichés (null sinon : chaque
// pied garde alors son texte). Les exemples s'ajoutent À PART, jamais dans le
// nombre : « 3 activités · 2 exemples », ou, sans aucune activité réelle,
// « Aucune activité près de toi pour l'instant · 4 exemples ».
function irlTexteCompteExemples(verbe) {
  var n = window._irlResultCount, ex = window._irlResultExemples;
  if (typeof n !== "number" || !(ex > 0)) return null;
  var exTxt = ex + (ex === 1 ? " exemple" : " exemples");
  if (n === 0) return "Aucune activité près de toi pour l'instant · " + exTxt;
  return (verbe ? verbe + " " : "") + n + (n === 1 ? " activité" : " activités") + " · " + exTxt;
}

// Tri de la liste : imminent (défaut) / le plus proche / le plus populaire.
function _sortIrlEvents(list) {
  var ref = _irlReferenceLoc();
  if (irlSort === "near") {
    return list.slice().sort(function(a, b) {
      var da = _eventDistanceKm(a, ref), db = _eventDistanceKm(b, ref);
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db || a.date - b.date;
    });
  }
  if (irlSort === "popular") {
    return list.slice().sort(function(a, b) {
      return (_nbInscrits(b, "going") - _nbInscrits(a, "going")) || a.date - b.date;
    });
  }
  // "soon" : le prochain d'abord ; en mode « Passés », le plus récent d'abord.
  return list.slice().sort(function(a, b) { return irlShowPast ? b.date - a.date : a.date - b.date; });
}

// Distance en km entre un événement et le point de référence, ou null si le lieu
// n'est pas géolocalisable.
// LOT-45 (audit UX/UI du 2026-11-10, IRL-C02) : sans position obtenue ni ville
// choisie, la référence est le repli Paris — et l'écran affichait « Lyon ·
// environ 391 km », « Paris · environ 0 m » comme des distances réelles. Une
// distance n'est AFFICHÉE que s'il existe une référence réelle ; le tri et le
// filtre, qui passent leur référence explicitement, ne changent pas.
function _irlAReferenceReelle() {
  return !!(irlSelectedCity || (irlUserLocation && !(typeof irlUserLocationError !== "undefined" && irlUserLocationError)));
}
function _eventDistanceKm(ev, ref) {
  var loc = eventLatLng(ev);
  if (!loc) return null;
  if (!ref && !_irlAReferenceReelle()) return null;
  var r = ref || _irlReferenceLoc();
  return calculateDistance(r.lat, r.lng, loc[0], loc[1]);
}

// ⚠️ PAS DE MÈTRES POUR UNE ACTIVITÉ (2026-11-27). Le serveur arrondit lat/lng
// à 0,01° (`aa_events_coordonnees`, vie privée) : une maille d'environ 1 km.
// « 411 m » s'affichait à qui se tenait SUR le lieu réel. Sous le kilomètre on
// dit « moins d'1 km » ; seul un appelant qui mesure deux points exacts passe
// `exact` (le toast de pointage, qui compare au rayon d'accueil).
function _fmtDistance(km, exact) {
  if (km == null) return "";
  if (km < 1) return exact ? Math.round(km * 1000) + " m" : "moins d'1 km";
  if (km < 10) return km.toFixed(1).replace(".", ",") + " km";
  return Math.round(km) + " km";
}

// Nombre de filtres actifs (pour l'indicateur "X filtres · Réinitialiser").
// ⚠️ Les passions COMPTENT désormais : elles ne sont plus pré-cochées, donc une
// passion active est bien un choix de l'utilisateur — et c'est le filtre qui
// masque le plus d'événements, il doit être visible dans la pastille.
function _irlActiveFilterCount() {
  var n = 0;
  if (irlPassionFilters && irlPassionFilters.size) n += irlPassionFilters.size;
  if (irlFilters && irlFilters.size) n += irlFilters.size;
  if (irlDateFilters && irlDateFilters.size) n += irlDateFilters.size;
  if (irlCityIntent) n += 1;
  if (irlDistanceFilter && _irlAReferenceReelle()) n += 1; // inerte sans centre : ne compte pas
  if (irlTimeFilter) n += 1;
  return n;
}

// Réinitialise tous les filtres IRL et l'état UI associé.
function clearAllIrlFilters() {
  // Une frappe encore en attente (220 ms, `filterIrlByCity`) ne doit pas
  // reposer l'ancienne recherche APRÈS l'effacement (2026-11-27).
  clearTimeout(window._irlSearchT);
  if (irlPassionFilters) irlPassionFilters.clear();
  if (irlFilters) irlFilters.clear();
  if (irlDateFilters) irlDateFilters.clear();
  // « Tout afficher » est un geste explicite : il retire aussi le prédicat ville
  // posé par l'intention V4, sinon la pastille resterait à 1 sans aucun panneau
  // capable de l'éteindre.
  irlCityIntent = "";
  irlDistanceFilter = "";
  irlTimeFilter = "";
  irlCustomDate = null;
  irlSearchQuery = "";
  window._irlCalPending = false;
  var searchEl = document.getElementById("irlCitySearch");
  if (searchEl) searchEl.value = "";
  var timeBtn = document.getElementById("irlTimeFilterBtn");
  if (timeBtn) timeBtn.textContent = "Horaire";
  _syncIrlDistanceUI();
  _syncIrlTimeUI();
  renderIRL();
  _renderIrlInlineCal();
}

function openIrlFiltersPanel() {
  var panel = document.getElementById("irlFiltersPanel");
  // Entrée d'historique : ce panneau est plein écran. Sans elle, le geste de
  // retour le traversait et changeait d'écran derrière lui.
  if (panel && panel.style.display !== "block" && typeof pushOverlayHistory === "function") {
    pushOverlayHistory("filtres", "#filtres");
  }
  if (panel) panel.style.display = "block";
  // Le calendrier n'est peint qu'à l'ouverture (et à chaque changement) : inutile
  // de reconstruire 42 cellules à chaque renderIRL alors que le panneau est fermé.
  if (!window._irlFilterTab) window._irlFilterTab = "date";
  _syncIrlFilterTabs();
  _syncIrlDistanceUI();
  _syncIrlTimeUI();
  _renderIrlInlineCal();
  _syncIrlFiltersFooter(_filterIrlEvents(allEvents()));
}

function closeIrlFiltersPanel() {
  var panel = document.getElementById("irlFiltersPanel");
  var etaitOuvert = !!(panel && panel.style.display === "block");
  if (panel) panel.style.display = "none";
  renderIRL();
  if (etaitOuvert && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
}

function _updateIrlFiltersBtn() {
  var n = _irlActiveFilterCount();
  var clearBtn = document.getElementById("irlFiltersClearBtn");
  // #irlFiltersBadge et #irlFiltersBtn n'existent plus dans le balisage
  // (remplacés par #irlToolsBtn) : leurs lectures sont retirées (2026-11-27).
  // Pastille du déclencheur « Outils » (panneau contextuel). Même compteur que
  // l'ancien bouton Filtres : nb total de filtres actifs.
  var tBadge = document.getElementById("irlToolsBadge");
  if (tBadge) { tBadge.textContent = n > 0 ? n : ""; tBadge.style.display = n > 0 ? "block" : "none"; }
  // Si le panneau est ouvert sur IRL, rafraîchir les états actifs (mine/inscrit).
  if (window.ContextualTools) ContextualTools.refresh("irl");
}

// Contenu du panneau contextuel IRL (lu à CHAUD par js/contextual-nav.js).
// Regroupe les commandes secondaires sorties de l'écran : ville, filtres
// (date/distance/horaire) et « Mes événements / Inscrit ». Ce sont les MÊMES
// handlers et le MÊME état (irlFilters, délégation [data-irlfilter]).
function irlToolsSections() {
  var city = (typeof _irlReferenceLabel === "function") ? _irlReferenceLabel() : "ta position";
  var advCount = 0;
  try {
    if (typeof irlDateFilters !== "undefined" && irlDateFilters && irlDateFilters.size) advCount += irlDateFilters.size;
    if (typeof irlDistanceFilter !== "undefined" && irlDistanceFilter) advCount += 1;
    if (typeof irlTimeFilter !== "undefined" && irlTimeFilter) advCount += 1;
  } catch (_) {}
  var hasMine = !!(typeof irlFilters !== "undefined" && irlFilters && irlFilters.has("mine"));
  var hasJoined = !!(typeof irlFilters !== "undefined" && irlFilters && irlFilters.has("joined"));
  var funnel = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>';
  var pin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>';
  var pers = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
  var coche = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M8.4 12.3l2.6 2.6 4.6-5"/></svg>';
  // ⚠️ Chaque section porte un `id` STABLE. C'est un contrat, pas un ornement :
  // le lot UI-4A5 affiche ces mêmes sections en ligne sous les onglets de
  // « Rencontrer » et doit en RETIRER une (« affiner »), dont il rend les
  // contrôles — calendrier, curseur de distance, plage horaire — directement.
  // Filtrer sur le TITRE aurait rejoué le piège du lot UI-4A4 : renommer un
  // libellé y avait fait disparaître une section entière, en silence.
  // `contextual-nav.js` ignore les clés qu'il ne connaît pas.
  return {
    // « Filtre » au SINGULIER (2026-09-04) : un seul mot pour la troisième case
    // du commutateur, le titre de sa page et celui de ce dialogue de repli.
    title: "Filtre",
    sections: [
      { id: "ville", title: "Autour de moi", items: [
        { icon: pin, label: "Choisir une ville", sub: city, onClick: "closeCtxTools();openIrlCitySelector()" }
      ] },
      // ⚠️ Le panneau s'intitule désormais « Filtres » (§1 du lot UI-7) : une
      // section qui porterait le même mot ne dirait plus rien. Elle nomme donc
      // ce qu'elle contient réellement.
      { id: "affiner", title: "Affiner la recherche", items: [
        { icon: funnel, label: "Date, distance, horaire",
          sub: advCount ? (advCount + " filtre" + (advCount > 1 ? "s" : "") + " actif" + (advCount > 1 ? "s" : "")) : "Tout afficher",
          badge: advCount || "", onClick: "closeCtxTools();openIrlFiltersPanel()" }
      ] },
      { id: "miens", title: "Mes activités", items: [
        { icon: pers, label: "Mes activités", data: { irlfilter: "mine" }, active: hasMine },
        { icon: coche, label: "Je participe", data: { irlfilter: "joined" }, active: hasJoined }
      ] }
    ]
  };
}

// ⚠️ La barre d'outils au-dessus de la liste (onglets « À venir / Passés », vue
// calendrier, tri, et la ligne « N événements · X filtres · N masqués ») a été
// SUPPRIMÉE le 2026-07-22 : trop d'informations concurrentes pour un écran qui a
// déjà une barre de passions, une barre de recherche et un panneau de filtres
// avec sa pastille de compte. Le tri reste sur « imminents » (irlSort), et les
// événements passés restent joignables par code (setIrlPastMode) — juste plus
// d'onglet dédié. Ne PAS réintroduire un bandeau de comptage sans demande.

// Taille d'une page de la liste d'événements.
const IRL_PAGE_SIZE = 12;
function _showMoreIrlEvents() {
  window._irlRenderLimit = (window._irlRenderLimit || IRL_PAGE_SIZE) + IRL_PAGE_SIZE;
  renderIRL();
}
// Tout changement de filtre/tri/onglet doit repartir de la PREMIÈRE page, sinon
// on garde une limite gonflée par la consultation précédente. Plutôt que
// d'appeler un reset depuis les ~8 points d'entrée de filtrage (et d'en oublier
// un), on compare une signature des filtres à chaque rendu : un seul endroit.
function _resetIrlPagingIfFiltersChanged() {
  var sig = [
    [...(irlPassionFilters || [])].sort().join(","),
    [...(irlFilters || [])].sort().join(","),
    [...(irlDateFilters || [])].sort().join(","),
    irlCityIntent,
    irlDistanceFilter, irlTimeFilter, irlSearchQuery, irlSort, irlShowPast,
    irlCustomDate ? irlCustomDate.start + "-" + irlCustomDate.end : "",
  ].join("|");
  if (sig !== window._irlFilterSig) {
    window._irlFilterSig = sig;
    window._irlRenderLimit = IRL_PAGE_SIZE;
  }
}

function setIrlSort(v) { irlSort = v; renderIRL(); }
function setIrlPastMode(past) {
  if (irlShowPast === !!past) return;
  irlShowPast = !!past;
  renderIRL();
}

// Chaque écouteur reste sur son nœud. Un clic sur la barre sociale, le pied
// ou un aperçu s'arrête au même endroit qu'avant, même après un rendu partiel.
// Le délégué clavier commun (app-08e) active les commandes non natives portant
// role="button" et tabindex="0". Un second keydown ouvrirait la fiche deux fois.
function _lierActionsListeIrl(racine) {
  racine.querySelectorAll("[data-irl-action]").forEach(function (el) {
    el.addEventListener("click", _clicActionListeIrl);
  });
}

function _clicActionListeIrl(event) {
  const el = event.currentTarget;
  const action = el.dataset.irlAction;
  switch (action) {
    case "avenir": setIrlPastMode(false); return;
    case "effacer": clearAllIrlFilters(); return;
    case "creer": openCreateEvent(); return;
    case "creer-passion": openCreateEvent(null, el.dataset.passion); return;
    case "suite": _showMoreIrlEvents(); return;
  }
  const carte = el.closest(".event-card[data-evid]");
  if (!carte) return;
  const id = carte.dataset.evid;
  if (action !== "fiche") event.stopPropagation();
  switch (action) {
    case "fiche":
    case "revoir": openEventDetails(id); break;
    case "profil": openUserProfile(el.dataset.irlProfil); break;
    case "participer": openEventRsvpSheet(id); break;
    case "commenter": openCommentSheet(id, el.dataset.irlTitre); break;
    case "partager": shareEvent(id); break;
    case "apercu": event.preventDefault(); toggleEventComments(id); break;
    case "developper": event.preventDefault(); toggleEventCommentsExpand(id); break;
    case "zone": break; // Un clic entre les commandes ne doit pas ouvrir la fiche.
  }
}

// État vide : le message dépend de la RAISON du vide (filtres vs. vraiment aucun
// événement), sinon on invite à « créer le premier » alors qu'il y en a 35.
function _irlEmptyStateHtml() {
  var filtered = _irlActiveFilterCount() > 0 || irlSearchQuery;
  if (irlShowPast) {
    return '<div class="empty"><div class="empty-icon">🕰</div><div class="empty-title">Aucune activité passée</div>'
      + '<div class="empty-text">Tes souvenirs IRL apparaîtront ici après ta première activité.</div>'
      + '<button class="btn primary" style="margin-top:10px;" data-irl-action="avenir">Voir les activités à venir</button></div>';
  }
  // LOT-19 (IRL-C12) : une RECHERCHE sans résultat n'accuse pas des filtres
  // qu'on n'a pas posés.
  if (irlSearchQuery && _irlActiveFilterCount() === 0) {
    return '<div class="empty"><div class="empty-icon">🔍</div><div class="empty-title">Aucune activité pour « ' + escapeHtml(String(irlSearchQuery)) + ' »</div>'
      + '<div class="empty-text">Essaie un autre mot, ou une passion voisine.</div>'
      + '<button class="btn primary" style="margin-top:10px;" data-irl-action="effacer">Effacer la recherche</button></div>';
  }
  if (filtered) {
    const pid = irlPassionFilters.size === 1 && [...irlPassionFilters][0];
    if (pid && (estPassionCanonique(pid) || _irlPassionPlateConnue(pid))) {
      const passion = passionById(pid);
      const nom = passion.id ? escapeHtml(passion.label) : "";
      return `<div class="empty"><div class="empty-icon">🗓</div>
        <div class="empty-title">Aucune sortie${nom ? " " + nom : ""} avec ces filtres</div>
        <div class="irl-empty-actions">
          <button type="button" class="btn primary" data-passion="${escapeHtml(pid)}" data-irl-action="creer-passion">Proposer une sortie${nom ? " " + nom : ""}</button>
          <button type="button" class="btn ghost" data-irl-action="effacer">Tout afficher</button>
        </div></div>`;
    }
    return '<div class="empty"><div class="empty-icon">🔍</div><div class="empty-title">Rien avec ces filtres</div>'
      + '<div class="empty-text">Élargis la zone, la date ou la passion pour voir plus d\'activités.</div>'
      + '<button class="btn primary" style="margin-top:10px;" data-irl-action="effacer">✕ Tout afficher</button></div>';
  }
  return '<div class="empty"><div class="empty-icon">🗓</div><div class="empty-title">Aucune activité</div>'
    + '<div class="empty-text">Crée le premier et donne rendez-vous.</div>'
    + '<button class="btn primary" style="margin-top:10px;" data-irl-action="creer">+ Créer</button></div>';
}

// Initialise/rafraîchit la carte HORS du chemin de rendu synchrone. Débouncé :
// plusieurs renderIRL() rapprochés (filtres, realtime) ne déclenchent qu'un seul
// travail carte.
function _scheduleIrlMapUpdate() {
  clearTimeout(window._irlMapT);
  window._irlMapT = setTimeout(function () {
    var run = function () {
      // ⚠️ La carte ne se construit que si l'écran « Rencontrer » est AFFICHÉ
      // (audit 2026-11-02, F-01). `#irlMap` existe dans le DOM dès le chargement
      // et `renderEverything()` rend cet écran au démarrage : MapLibre (803 Ko,
      // 205 Ko compressés) partait donc à TOUT démarrage, visiteur compris, écran
      // jamais ouvert. `goTo("irl")` rappelle `renderIRL()` → la carte arrive à
      // l'ouverture. Verrou : tests/e2e/audit-2026-11-perf-dist.spec.js (① bis).
      var ecranIrl = document.getElementById("screen-irl");
      if (ecranIrl && !ecranIrl.classList.contains("active")) return;
      // ⚠️ … et seulement si la carte est VUE (2026-11-27). Sous UI-4A3, la vue
      // Liste (par défaut) range la carte hors écran : MapLibre était quand même
      // téléchargé, compilé, construit et animé pour quelqu'un qui ne regardait
      // que la liste. Le passage en vue Carte (`recadrerCarte`, ui-v4a3-vue.js)
      // la demande ; le plein écran n'existe que depuis une carte déjà là.
      try {
        var v4a3 = window.PassioUIV4A3;
        var wrapCarte = document.getElementById("irlMapWrap");
        if (v4a3 && typeof v4a3.isActive === "function" && v4a3.isActive()
            && typeof v4a3.vue === "function" && v4a3.vue() !== "carte"
            && !(wrapCarte && wrapCarte.classList.contains("fullscreen"))) return;
      } catch (e) {}
      try { initIrlMap(); } catch (e) {}
      try { updateIrlMapMarkers(); } catch (e) {}
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 800 });
    else run();
  }, 60);
}

// LOT-25 (IRL-C03) puis 2026-11-14 : l'invitation « Choisis ta ville pour
// voir les distances » vivait en tête de la liste ; Benjamin la veut DANS le
// filtre, pas au-dessus des activités. Elle est désormais le sous-titre de la
// carte « Où ? » de la page Filtre (`irlLieuReference`), qui ouvre déjà le
// sélecteur de ville. Rien n'est plus inséré dans `#eventList`.

function _irlAvisExemples(resultats, catalogue) {
  const fr = window.PassioFirstRun;
  if (!fr || !resultats.length || !lectureListeSortiesConfirmee() ||
      !fr.masquerChiffresDemo(resultats[0]) || !resultats.every(fr.evenementDemo)) return "";

  const now = Date.now();
  const autres = catalogue.some(e => !fr.evenementDemo(e) && !_eventIsCancelled(e) && _irlDansPeriode(e, now));
  const bouton = autres
    ? '<button type="button" class="btn ghost" data-irl-action="effacer">Voir les autres sorties</button>'
    : '<button type="button" class="btn ghost" data-irl-action="creer">Proposer une sortie</button>';
  return '<div class="irl-avis-exemples" id="irlAvisExemples"><p>Les sorties affichées ici sont des exemples.</p>' + bouton + '</div>';
}

// Une lecture réussie peut confirmer des exemples déjà peints, même si elle
// n'ajoute aucune activité. Garder les cartes en place préserve le focus.
function actualiserAvisSortiesExemples() {
  const liste = document.getElementById("eventList");
  if (!liste || liste.querySelector("#irlAvisExemples") || !liste.querySelector(".event-card")) return;
  const catalogue = allEvents();
  const avis = _irlAvisExemples(_filterIrlEvents(catalogue), catalogue);
  if (avis) {
    liste.insertAdjacentHTML("afterbegin", avis);
    _lierActionsListeIrl(liste.querySelector("#irlAvisExemples"));
  }
}

function renderIRL() {
  if (_prochaineSortieAccueil && (_prochaineSortieAccueil.compte !== MY_UID || _prochaineSortieAccueil.etat !== state)) {
    actualiserProchaineSortie();
  }
  // La ville de référence mémorisée du compte courant (sujet 123).
  _irlVilleRestaurer();
  // Mettre à jour le titre de la ville (sélectionnée ou détectée)
  updateIrlCityTitle();

  renderIrlPassionTiles();
  // ⚠️ La carte est initialisée EN DIFFÉRÉ, jamais dans le chemin synchrone du
  // rendu : l'init de MapLibre (parse de ~250 Ko + compilation des shaders WebGL)
  // bloque le thread principal ~1 à 3 s. En l'appelant ici directement, l'écran
  // IRL restait figé à l'arrivée alors que la LISTE, elle, est prête tout de
  // suite. On peint donc la liste d'abord, la carte se remplit juste après.
  _scheduleIrlMapUpdate();

  // Demander la position GPS EN ARRIÈRE-PLAN (ne pas bloquer le rendu initial)
  // Si elle est obtenue, elle appellera renderIRL() à nouveau avec la vraie position.
  //
  // ⚠️ SEULEMENT quand l'écran IRL est réellement à l'écran (spec §10 et test
  // d'acceptation ONB-11 : « Ne pas demander la permission GPS au premier
  // lancement. La localisation doit être demandée au moment où sa valeur est
  // évidente. »).
  //
  // `renderEverything()` peint TOUS les écrans, y compris IRL, alors que
  // l'utilisateur est sur le Fil — et il est appelé par onbFinish puis par
  // initApp. Mesuré le 2026-08-23 : à la seconde où un nouveau compte entrait
  // sur PASSIO, le navigateur affichait la demande de position, deux fois.
  // Le premier écran de l'app était une permission GPS sans rapport avec ce que
  // l'utilisateur venait de faire.
  //
  // goTo("irl") pose la classe `active` AVANT d'appeler renderIRL : la demande
  // part donc bien à l'ouverture réelle de l'écran IRL, là où elle se comprend.
  //
  // UI-3A (js/ui-v3-passerelle.js) pose un marqueur À USAGE UNIQUE avant de
  // naviguer : arriver ici par « Voir les activités » signifie « les sorties de
  // CETTE Passio », pas « autour de moi » — la valeur de la position n'est donc
  // pas évidente à cet instant précis. Le marqueur est CONSOMMÉ ici, quoi qu'il
  // arrive : il ne peut jamais désactiver durablement la géolocalisation, et le
  // premier geste fait ensuite SUR l'écran IRL (filtre, carte) la redemande
  // normalement.
  //
  // ⚠️ PLUS AUCUNE DEMANDE IMPLICITE, MÊME LOT COUPÉ (2026-11-27). La garantie
  // « la position n'est jamais demandée sans geste » ne tenait que par
  // l'enveloppe UI-4A0, qui arme ce marqueur avant chaque rendu : la couper
  // (réglage distant `passio_ui_4a0`) faisait surgir l'invite du navigateur à
  // l'ouverture de « Rencontrer », chez tout compte existant. Seuls les gestes
  // explicites demandent désormais (`useMyPositionForIrl`, « Ma position »).
  // Le marqueur est encore consommé, pour les modules qui l'arment.
  window._passioIrlSkipGeoOnce = false;

  const catalogue = allEvents();
  var filtered = _filterIrlEvents(catalogue);
  _resetIrlPagingIfFiltersChanged();

  // Bouton filtres : badge + bordure accentuée
  _updateIrlFiltersBtn();

  // Sync du panneau de filtres (résumé de la date, onglets, curseur de distance)
  _syncIrlDateBtn();
  _syncIrlFilterTabs();
  _syncIrlDistanceUI();
  _syncIrlTimeUI();
  _syncIrlFiltersFooter(filtered);

  // Sync filter buttons (Mes events / Inscrit) - multi-select
  document.querySelectorAll("[data-irlfilter]").forEach(function(btn) {
    btn.classList.toggle("active", irlFilters && irlFilters.has(btn.getAttribute("data-irlfilter")));
  });

  // Données de démo (commentaires + réactions) pour les événements seed, afin de
  // VOIR la fonctionnalité tant qu'il n'y a pas encore de vrais utilisateurs.
  // Doit tourner AVANT de construire le markup (les cartes lisent ces caches).
  _seedDemoEventInteractions(filtered);

  const list = $("#eventList");
  if (filtered.length === 0) {
    list.innerHTML = _irlEmptyStateHtml();
    _lierActionsListeIrl(list);
    if (typeof avisLectureSortiesEchec === "function") avisLectureSortiesEchec();
    return;
  }

  // ⚠️ Rendu INCRÉMENTAL. Depuis que l'écran n'est plus pré-filtré sur les
  // passions de l'utilisateur, la liste passe de ~4 à ~35 cartes, chacune avec
  // ses avatars, réactions et aperçu de commentaires : le rendu complet coûtait
  // ~1,1 s à l'arrivée sur l'écran. On n'en peint que IRL_PAGE_SIZE, le reste
  // via « Afficher plus » (même principe que le fil).
  const _ref = _irlReferenceLoc();
  const total = filtered.length;
  const shown = Math.min(total, window._irlRenderLimit || IRL_PAGE_SIZE);
  const rest = total - shown;
  const avisExemples = _irlAvisExemples(filtered, catalogue);
  filtered = filtered.slice(0, shown);
  list.innerHTML = avisExemples + filtered.map(e => {
    const passion = passionById(e.passion);
    const joined = (state.user.joinedEvents || []).includes(e.id);
    const d = fmtEventDate(e.date);
    const cancelled = _eventIsCancelled(e);
    const over = _eventIsOver(e);
    const live = _eventIsLive(e);
    // Jours de CALENDRIER (`joursCalendairesAvant`, app-02), jamais une durée divisée :
    // ce soir, lu le matin, c'est « Aujourd'hui », pas « Demain ».
    const daysLeft = Math.max(0, joursCalendairesAvant(e.date));
    const urgency = cancelled ? "" : live ? "En cours" : over ? "" :
      daysLeft === 0 ? "Aujourd'hui" : daysLeft === 1 ? "Demain" : daysLeft <= 7 ? "Dans " + daysLeft + "j" : "";
    const atts = (e.attendees || []).slice(0, 4);
    const attAvatars = atts.map(aid => {
      const u = userById(aid) || { avatar: "#64748b", profileEmoji: "?" };
      return `<div class="avatar sm" style="background:${avatarBg(u)};cursor:pointer;" role="button" tabindex="0" data-irl-action="profil" data-irl-profil="${escapeHtml(aid)}">${avatarInner(u)}</div>`;
    }).join("");
    const timeStr = _eventTimeLabel(e);
    // ⚠️ Le « · » de séparation est ajouté ICI et NULLE PART AILLEURS (le bug
    // historique « Lyon · · Café des Arts » venait d'un `· ` déjà collé au venue).
    const venueStr = e.venue ? " · " + escapeHtml(e.venue) : "";
    const distKm = _irlAReferenceReelle() ? _eventDistanceKm(e, _ref) : null; // LOT-45 (IRL-C02)
    const distStr = distKm != null && distKm < 20000 ? " · " + _fmtDistance(distKm) : "";
    const priceTag = e.price !== undefined && e.price !== null && e.price !== "" ? `<span class="pill" style="padding:2px 7px;font-size:10px;">${escapeHtml(fmtEventPrice(e.price))}</span>` : "";
    const typeTag = e.eventType ? `<span class="pill" style="padding:2px 7px;font-size:10px;">${escapeHtml(e.eventType)}</span>` : "";
    const attCount = _nbInscrits(e, "going");
    const maybeCount = _nbInscrits(e, "maybe");
    const waitCount = _nbInscrits(e, "waitlist");
    const isFull = _eventIsFull(e);
    const myState = myRsvp(e.id);
    const spotsTag = e.maxAttendees
      ? (isFull
          ? `<span class="pill" style="padding:2px 7px;font-size:10px;color:#ef4444;border-color:rgba(239,68,68,0.4);">Complet${waitCount ? " · " + waitCount + " en attente" : ""}</span>`
          : `<span style="font-size:10px;color:var(--muted);">${attCount}/${e.maxAttendees} places</span>`)
      : "";
    // Le CTA raconte l'état réel : annulé > terminé > mon RSVP > complet > rejoindre.
    const cta = cancelled
      ? `<span class="pill" style="color:#ef4444;border-color:rgba(239,68,68,.4);">Annulé</span>`
      : over
        ? `<button class="btn small ghost" data-irl-action="revoir">Revoir</button>`
        : myState
          ? `<button class="btn small ghost" data-irl-action="participer">${RSVP_LABELS[myState].short}</button>`
          : `<button class="btn small primary" data-irl-action="participer">${isFull ? "Liste d'attente" : "+ Rejoindre"}</button>`;
    return `<div class="event-card${cancelled ? " is-cancelled" : ""}${over ? " is-past" : ""}" role="button" tabindex="0"
      data-evid="${escapeHtml(e.id)}"
      data-city="${escapeHtml((e.city||'').toLowerCase())}" data-title="${escapeHtml((e.title||'').toLowerCase())}" data-irl-action="fiche">
      ${cancelled ? '<div class="event-card-banner cancelled">Activité annulée par l\'organisateur</div>' : live ? '<div class="event-card-banner live">C\'est maintenant</div>' : ""}
      <div style="display:flex;gap:10px;">
        <div class="event-date-block">
          <div class="event-date-day">${d.day}</div>
          <div class="event-date-month">${d.month}</div>
          <div style="font-size:10px;font-weight:700;color:var(--accent);margin-top:2px;">${timeStr}</div>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="event-title">${escapeHtml(e.title)}</div>
          <div class="event-meta">${escapeHtml(passion.emoji)} ${escapeHtml(passion.label)} · ${escapeHtml(e.city || "")}${venueStr}${distStr}${urgency ? ' · <span style="font-weight:700;">' + urgency + '</span>' : ""}</div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;">${activiteEstPrivee(e) ? '<span class="pill ev-tag-privee" title="Seules les personnes invitées la voient">🔒 Privée</span>' : ""}${priceTag}${typeTag}${spotsTag}</div>
        </div>
        ${_isMyEvent(e) ? '<span class="pill active" style="height:fit-content;flex-shrink:0;">Organisé</span>' : ""}
      </div>
      <div style="font-size:12px;color:var(--text-dim);margin-top:8px;line-height:1.5;">${escapeHtml((e.desc || "").slice(0, 120))}${(e.desc||"").length > 120 ? "…" : ""}</div>
      ${_eventSocialProofHtml(e)}
      <div class="event-footer">
        <div class="attendees">${attAvatars}<span class="pill" style="margin-left:6px;padding:3px 8px;">${attCount} inscrit${attCount > 1 ? "s" : ""}${maybeCount ? " · " + maybeCount + " peut-être" : ""}</span></div>
        ${cta}
      </div>
      <div class="post-actions" data-irl-action="zone">
        <span class="post-action" data-evc="${escapeHtml(e.id)}"${attrsCommentairesPost(_eventCmtBadge(e.id))} role="button" tabindex="0" data-irl-action="commenter" data-irl-titre="${escapeHtml(String(e.title||'').slice(0,40))}">${contenuCommentairesPost(_eventCmtBadge(e.id))}</span>
        <span class="post-action" role="button" tabindex="0" data-irl-action="partager" title="Partager" aria-label="Partager">${shareIconSvg(18)}</span>
      </div>
      <div class="event-comments-inline" data-evcomments="${escapeHtml(e.id)}" data-irl-action="zone">${_evCommentsInlineHtml(e.id)}</div>
    </div>`;
  }).join("") + (rest > 0
    ? `<button class="btn ghost block" style="margin-top:10px;" data-irl-action="suite">Afficher plus (${rest} restant${rest > 1 ? "s" : ""})</button>`
    : "");
  _lierActionsListeIrl(list);

  // Compteurs de commentaires + likes/réactions + aperçu commentaires (lots, patch
  // DOM). UNIQUEMENT pour les vrais événements Supabase — sinon les résultats vides
  // écraseraient les données de démo des événements seed.
  // Dernière lecture du catalogue en échec : l'avis reste en tête (app-08).
  if (typeof avisLectureSortiesEchec === "function") avisLectureSortiesEchec();

  var _supaEvIds = filtered.filter(function(e){ return e.fromSupabase; }).map(function(e){ return e.id; });
  _irlChargerInteractions(_supaEvIds);
}

// ⚠️ TROIS LECTURES PAR RENDU, C'ÉTAIT 3N REQUÊTES (2026-11-27). Chaque
// `renderIRL` (une case de filtre, « Afficher plus », un like, un rendu de fond
// depuis le Fil) relançait commentaires, réactions et aperçus des cartes
// visibles. Les caches (`_eventLikes`, compteurs) gardent ce qui a été lu, et
// les cartes repeintes s'en servent : on ne relit que si l'écran est VU, une
// fois les rendus rapprochés retombés, et si le jeu d'activités a changé ou si
// la dernière lecture a plus de 30 s.
let _irlLecturesSig = "";
let _irlLecturesA = 0;
function _irlChargerInteractions(ids) {
  clearTimeout(window._irlLecturesT);
  if (!ids || !ids.length || !_irlEcranVisible()) return;
  window._irlLecturesT = setTimeout(function () {
    if (!_irlEcranVisible()) return;
    var sig = ids.slice().sort().join(",");
    if (sig === _irlLecturesSig && Date.now() - _irlLecturesA < 30000) return;
    _irlLecturesSig = sig;
    _irlLecturesA = Date.now();
    _loadEventCommentCounts(ids);
    _loadEventCommentsPreviews(ids);
  }, 250);
}

// Commentaires de démonstration réservés aux événements exemples.
var _DEMO_EV_USERS = ["u_lea", "u_karim", "u_nina", "u_sofia", "u_amira", "u_theo"];
var _DEMO_EV_COMMENTS = [
  "Trop hâte d'y être 🙌", "Quelqu'un vient depuis le centre ?", "On peut amener des amis ?",
  "Première fois pour moi, j'ai hâte !", "C'est validé, je serai là 😄", "Ça a l'air génial, merci pour l'orga !",
  "Je ramène de quoi grignoter 🍪", "Hâte de rencontrer la communauté !"
];
// Les 36 activités livrées par le seed portent un identifiant court (« e1 »…) ;
// tout le reste (uuid serveur, `evt_…` de création) est réel. Même règle que
// `PassioFirstRun.evenementDemo`, qui n'est pas toujours chargée.
function _estActiviteExemple(e) {
  return /^e\d+$/.test(String((e && e.id) || ""));
}
function _seedDemoEventInteractions(events) {
  window._eventCommentsCache = window._eventCommentsCache || {};
  window._eventCommentCounts = window._eventCommentCounts || {};
  (events || []).forEach(function(e){
    // ⚠️ SEULES LES ACTIVITÉS D'EXEMPLE (2026-11-27, sujet 201). Une activité tout
    // juste créée n'a pas encore `fromSupabase` (copie de création, relue plus
    // tard) : elle recevait de faux j'aime, de fausses réactions signées de
    // personnages de démonstration et de faux commentaires, sur une vraie activité.
    if (!e || e.fromSupabase || !_estActiviteExemple(e)) return; // vrais événements : on garde les données réelles
    var h = 0; for (var i = 0; i < e.id.length; i++) { h = (h * 31 + e.id.charCodeAt(i)) >>> 0; }
    // Commentaires démo
    if (window._eventCommentsCache[e.id] === undefined) {
      var nC = h % 4; // 0..3
      var arr = [];
      for (var c = 0; c < nC; c++) {
        var uId = _DEMO_EV_USERS[(h + c * 7) % _DEMO_EV_USERS.length];
        arr.push({ id: "ecdemo_" + e.id + "_" + c, authorId: uId,
          author: ((typeof userById === "function" && userById(uId)) || {}).name || "Passionné",
          text: _DEMO_EV_COMMENTS[(h + c * 5) % _DEMO_EV_COMMENTS.length],
          at: Date.now() - (c + 1) * 3600000, _demo: true });
      }
      window._eventCommentsCache[e.id] = arr;
      if (window._eventCommentCounts[e.id] == null) window._eventCommentCounts[e.id] = arr.length;
    }
  });
}

// Envoyer un GIF comme commentaire reste possible depuis le composeur.
function applyEventGifReaction(eventId, gifUrl) {
  if (!gifUrl) return;
  if (typeof _postGifComment === "function") return _postGifComment(eventId, gifUrl);
}
// Une activité de démonstration ne possède aucune ligne en base.
function _interactionExempleRefusee(eventId) {
  // `_supaReal` dit seulement que le SDK est chargé (visiteur compris) : il faut un
  // COMPTE réel (uuid), seul cas où l'écriture part vraiment et se fait refuser.
  if (!window._supaReal || typeof _compteAuthReel !== "function" || !_compteAuthReel()) return false;
  if (!_estActiviteExemple({ id: eventId })) return false;
  try { toast("Cette activité est un exemple : les commentaires n'y sont pas enregistrés."); } catch (e) {}
  return true;
}
// ════════════════════════════════════════════════════════════════════════
// COMMENTAIRES INLINE sur les cartes d'événement (aperçu visible + masquer)
// ════════════════════════════════════════════════════════════════════════

// Aperçu inline des commentaires d'un événement (2 derniers par défaut, comme un
// post du fil), avec bascule Afficher/Masquer. Données dans _eventCommentsCache.
function _evCommentsInlineHtml(eventId) {
  var arr = (window._eventCommentsCache && window._eventCommentsCache[eventId]) || [];
  if (!arr.length) return "";
  window._evCommentsHidden = window._evCommentsHidden || {};
  if (window._evCommentsHidden[eventId]) {
    return '<span class="ev-cmt-toggle" role="button" tabindex="0" data-irl-action="apercu">Afficher les ' + arr.length + ' commentaire' + (arr.length > 1 ? "s" : "") + '</span>';
  }
  var sorted = arr.slice().sort(function(a, b){ return (b.at || b.createdAt || 0) - (a.at || a.createdAt || 0); });
  window._evCommentsExpanded = window._evCommentsExpanded || {};
  var expanded = window._evCommentsExpanded[eventId];
  var show = expanded ? sorted.slice(0, 30) : sorted.slice(0, 2);
  var items = show.map(function(c){
    var u = (typeof userById === "function" && userById(c.authorId)) || {};
    var nm = c.author || c.authorName || u.name || "?";
    return '<div class="ev-cmt-preview"><b>' + escapeHtml(nm) + '</b> ' + _texteApercuCommentaire(c.text) + '</div>';
  }).join("");
  var links = "";
  if (arr.length > 2) {
    links += '<span class="ev-cmt-toggle" role="button" tabindex="0" data-irl-action="developper">'
      + (expanded ? "▲ Réduire" : ("▼ Voir les " + arr.length + " commentaires")) + '</span>';
  }
  links += '<span class="ev-cmt-toggle" style="margin-left:10px;" role="button" tabindex="0" data-irl-action="apercu">Masquer</span>';
  return items + '<div style="margin-top:2px;">' + links + '</div>';
}
function _patchEventCommentsInline(eventId) {
  var holder = document.querySelector('[data-evcomments="' + CSS.escape(String(eventId)) + '"]');
  if (holder) {
    holder.innerHTML = _evCommentsInlineHtml(eventId);
    _lierActionsListeIrl(holder);
  }
}
function toggleEventComments(eventId) {
  window._evCommentsHidden = window._evCommentsHidden || {};
  window._evCommentsHidden[eventId] = !window._evCommentsHidden[eventId];
  _patchEventCommentsInline(eventId);
  return false;
}
function toggleEventCommentsExpand(eventId) {
  window._evCommentsExpanded = window._evCommentsExpanded || {};
  window._evCommentsExpanded[eventId] = !window._evCommentsExpanded[eventId];
  _patchEventCommentsInline(eventId);
  return false;
}
// Charge en 1 requête les commentaires des événements visibles puis peint l'aperçu.
async function _loadEventCommentsPreviews(ids) {
  if (!ids || !ids.length) return;
  if (typeof supaLoadEventCommentsBatch !== "function" || !window._supaReal) return;
  try {
    var map = await supaLoadEventCommentsBatch(ids);
    if (!map) return;
    Object.keys(map).forEach(function(id){
      _setEventComments(id, map[id]);
      _patchEventCommentsInline(id);
    });
  } catch(e) {}
}

// Valeur de la pastille « 💬 N » d'une carte événement : si le fil de commentaires
// est déjà en cache (hydraté avec réponses), on compte commentaires + réponses via
// commentThreadCount ; sinon on retombe sur le décompte serveur des commentaires
// de premier niveau. Cohérent avec le fil et le CDV.
function _eventCmtBadge(eventId) {
  var arr = window._eventCommentsCache && window._eventCommentsCache[eventId];
  if (arr && arr.length) return commentThreadCount(arr);
  return (window._eventCommentCounts && window._eventCommentCounts[eventId]) || 0;
}

// Charge en une requête le nombre de commentaires des événements visibles puis
// met à jour les pastilles 💬 en place (cache window._eventCommentCounts).
async function _loadEventCommentCounts(ids) {
  window._eventCommentCounts = window._eventCommentCounts || {};
  if (!ids || !ids.length) return;
  if (typeof supaLoadEventCommentCounts !== "function" || !window._supaReal) return;
  try {
    var counts = await supaLoadEventCommentCounts(ids);
    if (!counts) return;
    Object.keys(counts).forEach(function(id){ window._eventCommentCounts[id] = counts[id]; });
    if (typeof _persistEventComments === "function") _persistEventComments();
    ids.forEach(function(id){
      var el = document.querySelector('[data-evc="' + CSS.escape(String(id)) + '"]');
      if (el) peindreCommentairesPost(el, _eventCmtBadge(id));
    });
  } catch (e) {}
}

// Bascule rapide depuis une carte : rien → je viens (ou liste d'attente si
// complet) ; déjà positionné → retrait. Le choix fin des 3 états se fait via
// setEventRsvp (fiche détail + feuille de choix).
function toggleJoinEvent(id) {
  const cur = myRsvp(id);
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  try { window.tel && tel.action(cur ? "event_leave" : "event_join", { eventId: id }); } catch (e) {}
  // LOT E : plus de `flowStart` ici — son cid était jeté (jamais de step ni de
  // end) et la fiche détail appelait setEventRsvp sans flow. Le flow s'ouvre
  // dans setEventRsvp, seule porte commune, après ses gardes.
  if (cur) { setEventRsvp(id, null); return; }
  setEventRsvp(id, _eventIsFull(ev) ? "waitlist" : "going");
}

