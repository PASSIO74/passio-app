// ══════════════════════════════════════════════════════════════════════════
// PASSIO — LOT UI-4A6 : l'AGENDA des activités, à deux endroits.
// ──────────────────────────────────────────────────────────────────────────
// Demandé par Benjamin le 2026-12-04, après le retour d'un testeur : « un
// onglet genre rendez-vous où tu pourrais regrouper tous les événements en
// fonction de leur catégorie sur un planning — ce serait plus facile de se
// projeter ». Deux maquettes validées le même jour (« j'adore l'idée », puis
// « mets tout en ligne ») :
//
//   ① RENCONTRER — une QUATRIÈME VUE, « Agenda », entre Liste et Carte :
//      un planning de 7 jours, une ligne par passion (tes passions en haut,
//      puis celles autour de toi), une vue Mois, et dessous la liste, rangée
//      par passion ou par jour. Une case vide d'une de tes passions propose
//      d'y créer la première activité.
//   ② LA PAGE D'UNE PASSION (`openPassionExplorer`, app-07) — l'agenda de
//      CETTE passion en tête de page : les 14 prochains jours d'un coup d'œil,
//      puis toutes les activités prévues, rangées par semaine, « Près de
//      <ville> / Partout », et « Ouvrir l'agenda complet » qui mène à ①.
//
// ⚠️ AUCUN MOTEUR N'EST ÉCRIT ICI. Tout est SERVI par l'existant :
//   • ① lit `_filterIrlEvents(allEvents())` — la MÊME liste filtrée que Liste
//     et Carte (Quand ?, Où ?, Quelles passions ?, Horaire, recherche). Un
//     second filtrage divergerait le jour où le moteur changerait ;
//   • « Toutes » / « Mes passions » appellent `setIrlPassionsToutes` /
//     `setIrlPassionsMiennes`, et « Je participe » porte `data-irlfilter=
//     "joined"`, dont la délégation globale existe depuis toujours (app-07) —
//     exactement les commandes de la vue Filtre (UI-4A5) ;
//   • participer = `setEventRsvp(id, "going")`, répondre = `openEventRsvpSheet`,
//     la fiche = `openEventDetails` : les portes de la carte UI-4A2. Le moteur
//     garde seul la liste d'attente, le gate invité et le refus des exemples ;
//   • proposer = `openCreateEvent(null, passion)`, puis le jour choisi posé dans
//     `#evDate` : le formulaire reste l'autorité (passion organisable, date
//     future, `requireAuthentication`) ;
//   • « exemple » = `_irlEstExemple` (le discriminant UNIQUE d'app-07, sujet
//     112) : les comptes ne comptent que le RÉEL, les exemples à part, et une
//     activité d'exemple n'a ni chiffres ni bouton de participation (LOT-5).
//
// ⚠️ LE RÉFÉRENTIEL EST PLAT (flat_passions_v1) : une ligne = UNE passion, celle
// de l'activité. Il n'y a pas de « catégorie parente » à remonter.
//
// ⚠️ LE COMMUTATEUR EST PARTAGÉ PAR TROIS LOTS (UI-4A3 le construit, UI-4A4 y
// pose « Filtre », UI-4A5 en fait une vue). Celui-ci y AJOUTE une case et ne
// reconstruit rien : l'onglet est inséré juste avant « Carte », la barre porte
// `data-v4a6` tant qu'il y est, et la sélection suit la même règle qu'UI-4A5 —
// la vue Agenda prend la sélection, et un clic sur Liste, Carte ou Filtre la
// referme (écouteur en CAPTURE, comme UI-4A5). Le panneau de l'agenda se range
// entre la barre et `#eventList`, JAMAIS à `barre.nextSibling` (UI-4A5 s'y
// ancre — deux modules s'y renverraient la balle).
//
// ⚠️ OBSERVER, NE PAS ENVELOPPER : `renderIRL` réécrit `#eventList` à chaque
// rendu ; on observe la liste (et l'écran, où la barre peut être reconstruite),
// et l'agenda se repeint s'il est ouvert. L'anti-boucle est la comparaison au
// dernier HTML écrit : rien n'est réécrit quand rien n'a changé.
//
// Coupures, prioritaires sur tout :
//   window.PASSIO_UI_4A6 === false   ·   localStorage.passio_ui_4a6 === "0"
// Le drapeau ne sait qu'ENLEVER : aucune valeur positive n'active, rien n'est
// écrit dans `localStorage`. Coupé : l'onglet et le panneau partent, la vue
// Liste revient, la page passion retrouve son bouton « Voir les activités ».
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var STORAGE_KEY = "passio_ui_4a6";
  var ROOT_CLASS = "passio-ui-4a6";
  var VERSION = "ui4a6";
  var ATTR_VUE = "data-v4a6-vue";          // "agenda" quand la vue est ouverte
  var BARRE_ID = "v4a3Vue";
  var ONGLET_ID = "v4a6Onglet";
  var VUE_ID = "v4a6Agenda";
  var TETE_LISTE_ID = "v4a6ListeTete";
  var MARQUEUR_BARRE = "data-v4a6";
  var PEX_ID = "pexAgenda";                 // hôte posé par `openPassionExplorer`
  var MARQUEUR_PEX = "data-v4a6-peint";

  var JOUR_MS = 86400000;
  var SEMAINES_MAX = 8;                     // horizon de la vue Semaine
  var MOIS_MAX = 2;                         // mois suivants en vue Mois
  var AUTRES_MAX = 6;                       // lignes « Autour de toi » avant « Afficher »
  var PEX_JOURS = 14;                       // bande de jours de la page passion
  var PEX_AVANT_PLUS = 4;                   // activités montrées avant « Voir les autres »
  var PEX_RAYON_KM = 50;                    // « Près de <ville> »

  var JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  var JOURS_MAJ = ["DIM", "LUN", "MAR", "MER", "JEU", "VEN", "SAM"];
  var JOURS_LONG = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  var MOIS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  var ICONE_G = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  var ICONE_D = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';
  var ICONE_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  var ICONE_LIEU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>';

  // ── État — EN MÉMOIRE SEULE, jamais persisté. Comme Liste et Carte, la vue
  // survit à un détour par un autre écran dans la session ; un rechargement
  // repart de la Liste.
  var ouvert = false;
  var mode = "semaine";                     // "semaine" | "mois"
  var groupe = "passion";                   // "passion" | "jour"
  var semaine = 0;                          // fenêtre de 7 jours, 0 = à partir d'aujourd'hui
  var mois = 0;                             // décalage du mois affiché
  var jourMois = null;                      // clé du jour choisi en vue Mois
  var choix = null;                         // { pid, jour } : ligne, colonne ou case choisie
  var autresDeplies = false;
  var jourMoisManuel = false;
  var pex = null;                           // { pid, label, portee, jour, plus } : page passion
  var rendu = { libre: false, exemple: false };
  var lectures = { agenda: null, passion: null };

  var enPanne = false;
  var observateur = null;
  var observateurListe = null;
  var listeObservee = null;
  var enAttente = false;
  var essais = 0;
  var dernierHtml = "";

  // ══════════════════════════════════════════════════════════════════════════
  // DRAPEAU — il ne sait qu'enlever.
  // ══════════════════════════════════════════════════════════════════════════
  function lotActif() {
    try { if (window.PASSIO_UI_4A6 === false) return false; } catch (e) {}
    try { if (localStorage.getItem(STORAGE_KEY) === "0") return false; } catch (e) {}
    return true;
  }

  function actif() { return !enPanne && lotActif(); }

  // Un `catch` muet sur un chemin de rendu masque un ReferenceError : tout
  // échec est audible, et strictement TECHNIQUE (aucun contenu d'activité).
  function fail(etape, err) {
    var msg = "ui_v4a6 (" + etape + ") : " + ((err && err.message) || err || "?");
    try { if (window.console && console.error) console.error("[ui-v4a6] " + etape + " :", err); } catch (e) {}
    try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
    try {
      if (window.tel && typeof window.tel.error === "function") {
        window.tel.error(err instanceof Error ? err : new Error(msg),
          { action: "ui_v4a6_agenda", meta: { v: VERSION, step: String(etape) } });
      }
    } catch (e) {}
  }

  function track(nom, meta) {
    try {
      if (window.tel && typeof window.tel.action === "function") window.tel.action(nom, meta || { v: VERSION });
    } catch (e) {}
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PETITS OUTILS
  // ══════════════════════════════════════════════════════════════════════════
  function esc(s) {
    var t = String(s == null ? "" : s);
    try { if (typeof escapeHtml === "function") return escapeHtml(t); } catch (e) {}
    return t.replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function minuit(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function plusJours(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function cle(d) { return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function deCle(k) { var p = String(k).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function memeJour(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function dateDe(ev) { return new Date(Number(ev && ev.date)); }
  function parDate(a, b) { return Number(a.date) - Number(b.date); }
  function jourCourt(d) { return JOURS[d.getDay()] + " " + d.getDate() + " " + MOIS[d.getMonth()]; }
  function jourLong(d) { return cap(JOURS_LONG[d.getDay()] + " " + d.getDate() + " " + MOIS_LONG[d.getMonth()]); }
  function isoJour(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }
  // « près d'Annecy », « près de Lyon » : l'élision devant une voyelle ou un h.
  function deVille(v) { return (/^[aeiouyhâàäéèêëîïôöûüœ]/i.test(v) ? "d'" : "de ") + v; }

  // ══════════════════════════════════════════════════════════════════════════
  // ACCÈS AU MOTEUR (app-07). ⚠️ `state` vaut `null` avant `loadState()`, pas
  // `undefined` ; `irlFilters`, `irlSearchQuery`… sont des `let` de portée
  // script — lisibles par leur NOM, jamais par `window`.
  // ══════════════════════════════════════════════════════════════════════════
  function etatPret() {
    try { return typeof state !== "undefined" && state !== null && !!state.user; } catch (e) { return false; }
  }
  function moteurPret() { return typeof allEvents === "function" && typeof _filterIrlEvents === "function"; }

  function catalogue(lecture) {
    if (!moteurPret() || !etatPret()) return [];
    try {
      var evs = allEvents() || [];
      if (!lecture) return evs;
      // Une sortie supprimée ou devenue privée peut encore être dans le cache
      // général. La page lue pour le compte courant fait foi ici.
      return evs.filter(function (ev) {
        return !ev.fromSupabase || lecture.ids.has(ev.id)
          || (!lecture.confirmee && !estPrivee(ev));
      });
    } catch (e) { fail("catalogue", e); return []; }
  }
  function filtrees() {
    if (!moteurPret() || !etatPret()) return [];
    try { return _filterIrlEvents(catalogue(lectures.agenda)) || []; } catch (e) { fail("filtre", e); return []; }
  }

  function filtreLecture(surface) {
    var jour = minuit(new Date());
    if (surface === "passion") {
      return { debut: jour.toISOString(), fin: null, passions: [pex.pid], ville: "", bandeLat: null };
    }
    var f = fenetre();
    if (mode === "mois") {
      f.debut = new Date(jour.getFullYear(), jour.getMonth() + mois, 1);
      f.fin = new Date(jour.getFullYear(), jour.getMonth() + mois + 1, 1);
    }
    var bandeLat = null;
    if (irlDistanceFilter && _irlAReferenceReelle()) {
      var centre = _irlReferenceLoc();
      // Un degré de latitude vaut plus de 110 km avec le rayon du moteur.
      var delta = Number(irlDistanceFilter) / 110;
      if (Number.isFinite(delta) && delta > 0) bandeLat = [centre.lat - delta, centre.lat + delta];
    }
    return { debut: f.debut.toISOString(), fin: f.fin.toISOString(),
      passions: Array.from(irlPassionFilterSet()).sort(), ville: irlCityIntentName(), bandeLat: bandeLat };
  }

  function preparerLecture(surface) {
    if (!window._supaReal || typeof supaLoadEvents !== "function" || !etatPret() || document.hidden) return;
    var filtre = filtreLecture(surface), cle = JSON.stringify(filtre), l = lectures[surface];
    if (l && (l.compte !== MY_UID || l.etat !== state || l.cle !== cle)) lectures[surface] = l = null;
    if (l || navigator.onLine === false) return;
    l = { cle: cle, filtre: filtre, etat: state, compte: MY_UID,
      ids: new Set(), suite: null, occupe: false, erreur: false, confirmee: false };
    lectures[surface] = l;
    lirePage(surface);
  }

  async function lirePage(surface) {
    var l = lectures[surface];
    if (!l || l.occupe) return;
    l.occupe = true;
    l.erreur = false;
    var page = { filtre: l.filtre, apres: l.suite, suite: null };
    var courante = function () {
      return actif() && lectures[surface] === l && state === l.etat && MY_UID === l.compte
        && (surface === "agenda" ? ouvert && ecranIrl()?.classList.contains("active") : pex && hotePex(pex.pid));
    };
    try {
      var evs = await supaLoadEvents(null, null, true, page);
      if (!courante()) { if (lectures[surface] === l) lectures[surface] = null; return; }
      fusionnerEvenementsServeur(evs);
      evs.forEach(function (ev) { l.ids.add(ev.id); });
      l.suite = page.suite;
      l.confirmee = true;
    } catch (e) {
      if (!courante()) { if (lectures[surface] === l) lectures[surface] = null; return; }
      l.erreur = true;
      fail("lecture_page", new Error("Lecture des activités interrompue"));
    } finally { l.occupe = false; }
    if (surface === "agenda") rendreAgenda(); else repeindrePassion();
  }

  function reprendreLectures() {
    if (document.hidden || !actif()) return;
    if (ouvert && ecranIrl()?.classList.contains("active")) {
      lectures.agenda = null;
      rendreAgenda();
    }
    if (pex && hotePex(pex.pid)) {
      lectures.passion = null;
      repeindrePassion();
    }
  }
  document.addEventListener("visibilitychange", reprendreLectures);
  window.addEventListener("online", reprendreLectures);

  function partielle(l) { return l && (l.occupe || l.erreur || l.suite); }
  function suiteHTML(l) {
    if (!partielle(l)) return "";
    if (l.occupe) return '<p role="status">Chargement des activités…</p>';
    var lib = l.erreur ? "Réessayer le chargement des activités" : "Charger la suite des activités";
    return '<button type="button" class="v4a6-lien" data-v4a6-act="suite">' + lib + '</button>';
  }
  function passion(pid) {
    try {
      if (typeof passionById === "function") { var p = passionById(pid); if (p) return p; }
    } catch (e) { fail("passion", e); }
    return { id: pid, emoji: "✨", label: "Passion" };
  }
  function mesPassions() {
    try { if (typeof _irlMyPassions === "function") return (_irlMyPassions() || []).filter(Boolean); }
    catch (e) { fail("mes_passions", e); }
    return [];
  }
  function modePassions() {
    try { if (typeof irlPassionsMode === "function") return irlPassionsMode(); } catch (e) { fail("mode_passions", e); }
    return "toutes";
  }
  function passionFiltree(pid) {
    try { return typeof irlPassionFilterSet === "function" && irlPassionFilterSet().has(pid); } catch (e) { return false; }
  }
  function jeParticipeActif() {
    try {
      if (typeof irlFilters !== "undefined" && irlFilters && typeof irlFilters.has === "function") return irlFilters.has("joined");
    } catch (e) {}
    return false;
  }
  function rechercheActive() {
    try { return typeof irlSearchQuery !== "undefined" && !!irlSearchQuery; } catch (e) { return false; }
  }

  function estExemple(ev) {
    try { return typeof _irlEstExemple === "function" && !!_irlEstExemple(ev); } catch (e) { return false; }
  }
  // Ni chiffres ni participation : un EXEMPLE (le discriminant d'app-07), ou ce
  // que la première visite masque. `masquerChiffresDemo` seul ne suffit pas : il
  // vaut faux quand la première visite est coupée, et l'agenda hachure pourtant
  // la case — la ligne dessous ne peut pas dire « Je participe » au même exemple.
  function chiffresMasques(ev) {
    if (estExemple(ev)) return true;
    try { return !!(window.PassioFirstRun && PassioFirstRun.masquerChiffresDemo(ev)); } catch (e) { return false; }
  }
  function estAnnule(ev) {
    try { return typeof _eventIsCancelled === "function" ? !!_eventIsCancelled(ev) : !!(ev && ev.status === "cancelled"); }
    catch (e) { return false; }
  }
  function estTermine(ev) {
    try { return typeof _eventIsOver === "function" && !!_eventIsOver(ev); } catch (e) { return false; }
  }
  function estMien(ev) {
    try { return typeof _isMyEvent === "function" && !!_isMyEvent(ev); } catch (e) { return false; }
  }
  function estComplet(ev) {
    try { return typeof _eventIsFull === "function" && !!_eventIsFull(ev); } catch (e) { return false; }
  }
  function estPrivee(ev) {
    try { return typeof activiteEstPrivee === "function" ? !!activiteEstPrivee(ev) : !!(ev && ev.visibilite === "privee"); }
    catch (e) { return false; }
  }
  function reponse(ev) {
    try { return typeof myRsvp === "function" ? (myRsvp(ev.id) || "") : ""; } catch (e) { return ""; }
  }
  function jeParticipe(ev) { return reponse(ev) === "going"; }

  // L'heure LUE sur la carte est celle qui filtre (`_eventTimeLabel`, app-07).
  function heure(ev) {
    try { if (typeof _eventTimeLabel === "function") return _eventTimeLabel(ev); } catch (e) {}
    var d = dateDe(ev);
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  // « 19h30 » dans une case du planning ; les minutes sont un `<span>` que le
  // CSS retire sur les écrans les plus étroits (une case y fait ~24 px).
  function heureCase(ev) {
    var p = heure(ev).split(":");
    var m = p[1] && p[1] !== "00" ? p[1] : "";
    return {
      html: '<span class="v4a6-hc">' + parseInt(p[0], 10) + "h" + (m ? '<span class="v4a6-min">' + m + "</span>" : "") + "</span>",
      longue: !!m,
    };
  }

  // Les MÊMES mots que la carte UI-4A2 et le pied de la fiche.
  function libelleReponse(ev) {
    var r = reponse(ev), vu = "";
    try { if (typeof _etatParticipationAffiche === "function") vu = _etatParticipationAffiche(ev) || ""; } catch (e) {}
    try {
      if (vu && typeof LIBELLES_PARTICIPATION !== "undefined" && LIBELLES_PARTICIPATION[vu]) return LIBELLES_PARTICIPATION[vu];
    } catch (e) {}
    if (r === "going") return "Inscrit ✓";
    try { if (typeof RSVP_LABELS !== "undefined" && RSVP_LABELS && RSVP_LABELS[r]) return RSVP_LABELS[r].short; } catch (e) {}
    return "Ma réponse";
  }

  // « Inconnu » n'est pas « zéro » (sujet 197) : sans compte, on ne dit pas un
  // nombre qu'on ne connaît pas — et un exemple ne promet personne.
  function participants(ev) {
    if (chiffresMasques(ev)) return "Activité d'exemple";
    try { if (typeof _inscritsInconnus === "function" && _inscritsInconnus(ev)) return ""; } catch (e) {}
    var n = 0;
    try { n = typeof _nbInscrits === "function" ? (_nbInscrits(ev, "going") || 0) : (ev.attendees || []).length; } catch (e) { n = 0; }
    return pluriel(n, "participant");
  }

  function etiquettes(ev) {
    var t = "";
    if (estPrivee(ev)) t += '<span class="v4a6-tag">🔒 Privée</span>';
    var rec = ev && ev.recurrence;
    if (rec && rec !== "none") {
      var lib = "";
      try { if (typeof RECURRENCE_LABELS !== "undefined" && RECURRENCE_LABELS[rec]) lib = RECURRENCE_LABELS[rec]; } catch (e) {}
      if (lib) t += '<span class="v4a6-tag is-rec">↻ ' + esc(lib) + "</span>";
    }
    // `fmtEventPrice` est la SEULE fonction autorisée à écrire un prix (ADR-009).
    if (ev && ev.price !== undefined && ev.price !== null && ev.price !== "") {
      try { if (typeof fmtEventPrice === "function") t += '<span class="v4a6-tag">' + esc(fmtEventPrice(ev.price)) + "</span>"; } catch (e) {}
    }
    if (!chiffresMasques(ev) && !estAnnule(ev)) {
      try {
        var reste = typeof _eventSpotsLeft === "function" ? _eventSpotsLeft(ev) : null;
        var inconnus = typeof _inscritsInconnus === "function" && _inscritsInconnus(ev);
        if (!inconnus && reste !== null && reste > 0 && reste <= 2) {
          t += '<span class="v4a6-tag is-chaud">' + (reste === 1 ? "Plus qu'1 place" : "Plus que " + reste + " places") + "</span>";
        }
      } catch (e) {}
    }
    return t;
  }

  // Annulé > terminé > exemple > j'organise > ma réponse > participer.
  function actionHTML(ev) {
    var id = esc(ev.id);
    if (estAnnule(ev)) return '<span class="v4a6-etat is-annule" role="status">Annulé</span>';
    if (estTermine(ev)) return "";
    if (chiffresMasques(ev)) return '<span class="v4a6-etat is-exemple" role="status">Exemple</span>';
    if (estMien(ev)) return '<span class="v4a6-etat">Tu organises</span>';
    if (reponse(ev)) {
      return '<button type="button" class="v4a6-go is-rep" data-v4a6-act="reponse" data-v4a6-ev="' + id + '">'
        + esc(libelleReponse(ev)) + "</button>";
    }
    return '<button type="button" class="v4a6-go" data-v4a6-act="participer" data-v4a6-ev="' + id + '">'
      + (estComplet(ev) ? "Liste d'attente" : "Je participe") + "</button>";
  }

  // Une activité, en ligne. `tuile` : "date" (jour + heure) ou "passion" (emoji + heure).
  function ligneHTML(ev, tuile, avecPassion, distance) {
    var p = passion(ev.passion);
    var d = dateDe(ev);
    var t = tuile === "date"
      ? '<span class="v4a6-tuile" aria-hidden="true"><span class="v4a6-tuile-j">'
        + (memeJour(d, new Date()) ? "AUJ." : JOURS_MAJ[d.getDay()]) + '</span><span class="v4a6-tuile-n">'
        + d.getDate() + '</span><span class="v4a6-tuile-h">' + esc(heure(ev)) + "</span></span>"
      : '<span class="v4a6-tuile" aria-hidden="true"><span class="v4a6-tuile-e">' + esc(p.emoji || "✨")
        + '</span><span class="v4a6-tuile-h">' + esc(heure(ev)) + "</span></span>";
    var meta = [];
    if (avecPassion) meta.push(esc(p.label || "Passion"));
    // Ville PUBLIQUE seulement (§A24) : ni le lieu, ni l'adresse.
    if (ev.city) meta.push(esc(ev.city));
    if (distance) meta.push(esc(distance));
    var pt = participants(ev);
    if (pt) meta.push(esc(pt));
    var etiq = etiquettes(ev);
    var lbl = (ev.title || "Activité") + ", " + jourLong(d) + " à " + heure(ev);
    return '<article class="v4a6-ev' + (jeParticipe(ev) ? " is-moi" : "") + (estAnnule(ev) ? " is-annule" : "") + '">'
      + '<button type="button" class="v4a6-ev-main" data-v4a6-act="fiche" data-v4a6-ev="' + esc(ev.id) + '" aria-label="' + esc(lbl) + '">'
      + t + '<span class="v4a6-ev-corps"><span class="v4a6-ev-titre">' + esc(ev.title || "Activité") + "</span>"
      + '<span class="v4a6-ev-meta">' + meta.join(" · ") + "</span>"
      + (etiq ? '<span class="v4a6-ev-tags">' + etiq + "</span>" : "")
      + "</span></button>" + actionHTML(ev) + "</article>";
  }

  // Le RÉEL compte, les exemples s'ajoutent à part (sujet 112).
  function compteTexte(evs, suffixe) {
    var ex = evs.filter(estExemple).length, n = evs.length - ex;
    var t = n ? pluriel(n, "activité") + (suffixe || "") : "Aucune activité" + (suffixe || "");
    if (ex) t += " · " + pluriel(ex, "exemple");
    return t;
  }

  // Le RÉEL d'abord, les exemples ensuite, chacun dans l'ordre des dates (LOT-25,
  // IRL-C14 : la même règle que la liste de Rencontrer).
  function reelsDabord(liste) {
    var tri = liste.slice().sort(parDate);
    return tri.filter(function (ev) { return !estExemple(ev); }).concat(tri.filter(estExemple));
  }

  function trouver(id) {
    var c = catalogue();
    for (var i = 0; i < c.length; i++) if (c[i] && String(c[i].id) === String(id)) return c[i];
    return null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GESTES — tous délégués au moteur
  // ══════════════════════════════════════════════════════════════════════════
  function ouvrirFiche(id, depuisModale) {
    if (typeof openEventDetails !== "function") { fail("fiche", "openEventDetails indisponible"); return; }
    try {
      // La fiche (z 200) s'ouvrirait SOUS la modale de la page passion : on la
      // ferme d'abord, comme toutes les portes « Voir l'activité » de l'app.
      if (depuisModale && typeof closeModal === "function") closeModal();
      openEventDetails(id);
    } catch (e) { fail("fiche_ouvrir", e); }
  }

  function participer(id, apres) {
    var ev = trouver(id);
    if (!ev) return;
    if (typeof setEventRsvp !== "function") { fail("rsvp", "setEventRsvp indisponible"); return; }
    track("ui_v4a6_rsvp", { v: VERSION, full: estComplet(ev) });
    try {
      var r = setEventRsvp(ev.id, "going");
      if (r && typeof r.then === "function") {
        r.then(function () { if (apres) apres(); }, function (e) { fail("rsvp_go", e); if (apres) apres(); });
      }
    } catch (e) { fail("rsvp_go", e); }
    if (apres) setTimeout(apres, 0);
  }

  function repondre(id) {
    if (typeof openEventRsvpSheet !== "function") { fail("rsvp_sheet", "openEventRsvpSheet indisponible"); return; }
    try { openEventRsvpSheet(id); } catch (e) { fail("rsvp_sheet_open", e); }
  }

  // Ouvre le formulaire de création, passion et jour déjà choisis.
  function creer(pid, jourCle) {
    if (typeof openCreateEvent !== "function") { fail("proposer", "openCreateEvent indisponible"); return; }
    try { openCreateEvent(null, pid || undefined); } catch (e) { fail("proposer_ouvrir", e); return; }
    if (!jourCle) return;
    // Le formulaire est peint de façon synchrone par `openModal`. S'il ne s'est
    // pas ouvert (gate invité, passion à ajouter d'abord), il n'y a pas de champ
    // et rien n'est écrit.
    try {
      var champ = document.getElementById("evDate");
      var d = deCle(jourCle);
      if (champ && d >= minuit(new Date())) champ.value = isoJour(d);
    } catch (e) { fail("proposer_date", e); }
  }

  // Une case vide : on explique avant d'ouvrir le formulaire. `retour` rouvre la
  // page passion d'où l'on vient (`openModal` n'empile pas : elle a été remplacée).
  function proposerJour(pid, jourCle, src, retour) {
    track("ui_v4a6_proposer", { v: VERSION, src: String(src || ""), j: 1 });
    if (typeof openModal !== "function") { creer(pid, jourCle); return; }
    var p = passion(pid), d = deCle(jourCle);
    var html = '<div class="modal-title">Rien de prévu ce jour-là</div>'
      + '<div class="v4a6-libre">'
      + '<div class="v4a6-libre-tete"><span class="v4a6-libre-e" aria-hidden="true">' + esc(p.emoji || "✨") + "</span>"
      + '<div><div class="v4a6-libre-p">' + esc(p.label || "Passion") + '</div><div class="v4a6-libre-j">' + esc(jourLong(d)) + "</div></div></div>"
      + '<p class="v4a6-libre-txt">' + esc("Personne n'a encore prévu d'activité " + (p.label || "") + " ce jour-là. Propose la première : les passionnés autour de toi la verront dans leur agenda.") + "</p>"
      + '<div class="v4a6-libre-actions">'
      + '<button type="button" class="btn primary block" data-v4a6-libre="oui">Proposer une activité ce jour-là</button>'
      + '<button type="button" class="btn ghost block" data-v4a6-libre="non">Plus tard</button>'
      + "</div></div>";
    try { openModal(html); } catch (e) { fail("proposer_modale", e); creer(pid, jourCle); return; }
    var hote = document.getElementById("modalContent") || document;
    var oui = hote.querySelector('[data-v4a6-libre="oui"]');
    var non = hote.querySelector('[data-v4a6-libre="non"]');
    if (oui) oui.addEventListener("click", function () { track("ui_v4a6_geste", { v: VERSION, k: "libre_oui" }); creer(pid, jourCle); });
    if (non) non.addEventListener("click", function () {
      track("ui_v4a6_geste", { v: VERSION, k: "libre_non" });
      if (retour) { try { retour(); return; } catch (e) { fail("proposer_retour", e); } }
      try { if (typeof closeModal === "function") closeModal(); } catch (e) {}
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ① RENCONTRER — LA VUE AGENDA
  // ══════════════════════════════════════════════════════════════════════════
  function ecranIrl() { return document.getElementById("screen-irl"); }
  function barre() { return document.getElementById(BARRE_ID); }
  function liste() { return document.getElementById("eventList"); }
  function conteneur() { return document.getElementById(VUE_ID); }
  function onglet() { return document.getElementById(ONGLET_ID); }

  function construireOnglet() {
    var b = document.createElement("button");
    b.type = "button";
    b.id = ONGLET_ID;
    b.className = "v4a3-onglet v4a6-onglet";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", "false");
    b.setAttribute("aria-controls", VUE_ID);
    b.textContent = "Agenda";
    return b;
  }

  // Juste avant « Carte » (l'ordre de la maquette validée : Liste · Agenda ·
  // Carte · Filtre). Ré-alignement, jamais capture : on n'écrit que si la place
  // a changé.
  function poserOnglet() {
    var b = barre();
    if (!b) return false;
    var o = onglet();
    if (!o) o = construireOnglet();
    var carte = b.querySelector('[data-v4a3-onglet="carte"]');
    var cible = carte && carte.parentNode === b ? carte : null;
    if (o.parentNode !== b || (cible && o.nextElementSibling !== cible)) {
      if (cible) b.insertBefore(o, cible);
      else b.appendChild(o);
    }
    if (!b.hasAttribute(MARQUEUR_BARRE)) b.setAttribute(MARQUEUR_BARRE, "");
    return true;
  }

  // Rend la sélection à UI-4A3 (Liste ou Carte) — SEULEMENT si ce lot est actif :
  // sa surface `refresh` reconstruirait sinon la barre d'un lot coupé.
  function rafraichirVueListe() {
    try {
      if (window.PassioUIV4A3 && typeof PassioUIV4A3.refresh === "function"
        && (typeof PassioUIV4A3.isActive !== "function" || PassioUIV4A3.isActive())) PassioUIV4A3.refresh();
    } catch (e) { fail("vue_refresh", e); }
  }

  function retirerOnglet() {
    var o = onglet();
    if (o && o.parentNode) o.parentNode.removeChild(o);
    var b = barre();
    if (b) b.removeAttribute(MARQUEUR_BARRE);
    rafraichirVueListe();
  }

  // Entre la barre et `#eventList`, où qu'un autre lot ait rangé ses nœuds :
  // on ne déplace le panneau que s'il est SORTI de cet intervalle.
  function poserConteneur() {
    var l = liste();
    if (!l || !l.parentNode) return false;
    var c = conteneur();
    if (!c) {
      c = document.createElement("section");
      c.id = VUE_ID;
      c.className = "v4a6-agenda";
      c.setAttribute("role", "tabpanel");
      c.setAttribute("aria-labelledby", ONGLET_ID);
      c.addEventListener("click", surClicAgenda);
      l.parentNode.insertBefore(c, l);
      return true;
    }
    var b = barre();
    var avantListe = c.parentNode === l.parentNode && !!(c.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING);
    var apresBarre = !b || b.parentNode !== l.parentNode || !!(b.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!avantListe || !apresBarre) l.parentNode.insertBefore(c, l);
    return true;
  }

  function retirerConteneur() {
    var c = conteneur();
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }

  // La vue Agenda prend la sélection : un seul onglet sélectionné par tablist.
  function syncOnglets() {
    var o = onglet();
    if (o) {
      var on = ouvert ? "true" : "false";
      if (o.getAttribute("aria-selected") !== on) o.setAttribute("aria-selected", on);
      o.classList.toggle("is-on", ouvert);
    }
    if (!ouvert) return;
    var b = barre();
    if (!b) return;
    var autres = b.querySelectorAll('[role="tab"]');
    for (var i = 0; i < autres.length; i++) {
      if (autres[i] === o) continue;
      if (autres[i].getAttribute("aria-selected") !== "false") autres[i].setAttribute("aria-selected", "false");
      autres[i].classList.remove("is-on");
    }
  }

  function ouvrir(src) {
    if (!actif()) return;
    if (!poserOnglet() || !poserConteneur()) return;
    // Trois vues exclusives : la vue Filtre se referme, et la carte quitte
    // l'écran comme en vue Liste.
    try { if (window.PassioUIV4A5 && typeof PassioUIV4A5.isOpen === "function" && PassioUIV4A5.isOpen()) PassioUIV4A5.close("vue"); }
    catch (e) { fail("filtre_fermer", e); }
    try {
      if (window.PassioUIV4A3 && typeof PassioUIV4A3.vue === "function" && PassioUIV4A3.vue() === "carte"
        && typeof PassioUIV4A3.setVue === "function") PassioUIV4A3.setVue("liste");
    } catch (e) { fail("carte_quitter", e); }
    var deja = ouvert;
    ouvert = true;
    document.documentElement.setAttribute(ATTR_VUE, "agenda");
    syncOnglets();
    dernierHtml = "";
    rendreAgenda();
    if (!deja) track("ui_v4a6_ouvre", { v: VERSION, src: String(src || "onglet") });
    else track("ui_v4a6_geste", { v: VERSION, k: "onglet" });
  }

  function fermer(raison) {
    if (!ouvert) return;
    ouvert = false;
    lectures.agenda = null;
    choix = null;
    document.documentElement.removeAttribute(ATTR_VUE);
    syncOnglets();
    // APRÈS les autres écouteurs du même clic : si c'est « Filtre » qui a été
    // touché, UI-4A5 vient de prendre la sélection — on ne la lui reprend pas.
    setTimeout(function () {
      try {
        if (window.PassioUIV4A5 && typeof PassioUIV4A5.isOpen === "function" && PassioUIV4A5.isOpen()) return;
        rafraichirVueListe();
      } catch (e) { fail("fermer_sync", e); }
    }, 0);
    track("ui_v4a6_ferme", { v: VERSION, r: String(raison || "") });
  }

  // ⚠️ CAPTURE sur `document`, comme UI-4A5 : l'onglet Agenda s'ouvre, et un clic
  // sur Liste, Carte ou Filtre referme l'agenda AVANT que leur propre geste ne
  // s'applique — l'événement suit ensuite son cours normal.
  document.addEventListener("click", function (e) {
    if (!actif()) return;
    var t = e.target;
    if (!t || typeof t.closest !== "function") return;
    if (t.closest("#" + ONGLET_ID)) {
      e.preventDefault();
      ouvrir("onglet");
      return;
    }
    if (ouvert && (t.closest("[data-v4a3-onglet]") || t.closest("#irlToolsBtn"))) fermer("vue");
  }, true);

  function rendreAgenda() {
    if (!actif() || !ouvert) return;
    var c = conteneur();
    if (!c) return;
    var html;
    // Un rendu qui lève laisserait la vue VIDE (la liste est masquée dessous) et
    // relancerait l'erreur à chaque `renderIRL` : le disjoncteur coupe le lot pour
    // la session et rend l'écran d'avant, une seule fois.
    try {
      if (ecranIrl()?.classList.contains("active")) preparerLecture("agenda");
      html = agendaHTML() + suiteHTML(lectures.agenda);
    } catch (e) { enPanne = true; fail("rendu", e); appliquer(); return; }
    if (html === dernierHtml && c.firstChild) return;   // anti-boucle : rien n'a changé
    dernierHtml = html;
    c.innerHTML = html;
  }

  function agendaHTML() {
    var h = porteeHTML();
    h += '<div class="v4a6-tete"><h2 class="v4a6-h2">Planning</h2>'
      + segHTML("mode", [["semaine", "Semaine"], ["mois", "Mois"]], mode, "Période") + "</div>";
    h += '<div class="v4a6-carte">' + (mode === "semaine" ? semaineHTML() : moisHTML()) + "</div>";
    h += listeHTML();
    return h;
  }

  // Les mêmes commandes que la vue Filtre, branchées sur les mêmes variables.
  function porteeHTML() {
    var m = modePassions(), jp = jeParticipeActif();
    return '<div class="v4a6-portee" role="group" aria-label="Quelles activités ?">'
      + '<button type="button" class="v4a6-chip" data-v4a6-act="toutes" aria-pressed="' + (m === "toutes") + '">Toutes</button>'
      + '<button type="button" class="v4a6-chip" data-v4a6-act="miennes" aria-pressed="' + (m === "miennes") + '">Mes passions</button>'
      + '<button type="button" class="v4a6-chip' + (jp ? " active" : "") + '" data-irlfilter="joined" aria-pressed="' + jp + '">Je participe</button>'
      + "</div>";
  }

  function segHTML(act, items, valeur, libelle) {
    var h = '<div class="v4a6-seg" role="group" aria-label="' + esc(libelle) + '">';
    items.forEach(function (it) {
      h += '<button type="button" data-v4a6-act="' + act + '" data-v4a6-val="' + it[0] + '" aria-pressed="' + (valeur === it[0]) + '">' + it[1] + "</button>";
    });
    return h + "</div>";
  }

  function navHTML(sous, titre, premier, dernier, lPrec, lSuiv) {
    return '<div class="v4a6-nav">'
      + '<button type="button" class="v4a6-fleche" data-v4a6-act="prec" aria-label="' + lPrec + '"' + (premier ? " disabled" : "") + ">" + ICONE_G + "</button>"
      + '<div class="v4a6-nav-lib"><small>' + esc(sous) + "</small><strong>" + esc(titre) + "</strong></div>"
      + '<button type="button" class="v4a6-fleche" data-v4a6-act="suiv" aria-label="' + lSuiv + '"' + (dernier ? " disabled" : "") + ">" + ICONE_D + "</button>"
      + "</div>";
  }

  function fenetre() {
    var debut = plusJours(minuit(new Date()), 7 * semaine);
    return { debut: debut, fin: plusJours(debut, 7) };
  }
  function dansFenetre(ev, f) { var t = Number(ev && ev.date); return t >= f.debut.getTime() && t < f.fin.getTime(); }

  // Tes passions d'abord — même vides, pour pouvoir y proposer —, puis les
  // autres, celles qui ont le plus d'activités RÉELLES en premier.
  function lignes(evs) {
    var par = {}, reels = {}, premier = {};
    evs.forEach(function (ev) {
      var pid = ev && ev.passion;
      if (!pid) return;
      (par[pid] = par[pid] || []).push(ev);
      if (!estExemple(ev)) reels[pid] = (reels[pid] || 0) + 1;
      var t = Number(ev.date);
      if (!(pid in premier) || t < premier[pid]) premier[pid] = t;
    });
    var vides = !jeParticipeActif() && !rechercheActive();
    var m = modePassions();
    var miennes = mesPassions().filter(function (pid) {
      if (par[pid]) return true;
      if (!vides) return false;
      return m !== "choix" || passionFiltree(pid);
    });
    var autres = Object.keys(par).filter(function (pid) { return miennes.indexOf(pid) === -1; });
    autres.sort(function (a, b) {
      return ((reels[b] || 0) - (reels[a] || 0)) || (par[b].length - par[a].length) || (premier[a] - premier[b]);
    });
    return { miennes: miennes, autres: autres, par: par };
  }

  // Une case est LIBRE quand le catalogue BRUT n'a rien de cette passion ce
  // jour-là : un filtre actif masque des activités, il ne les fait pas disparaître.
  function libre(cat, pid, d) {
    if (jeParticipeActif() || rechercheActive()) return false;
    return !cat.some(function (ev) {
      return ev && ev.passion === pid && !estAnnule(ev) && !estTermine(ev) && memeJour(dateDe(ev), d);
    });
  }

  function semaineHTML() {
    var f = fenetre();
    var evs = filtrees().filter(function (ev) { return dansFenetre(ev, f); });
    var jours = [];
    for (var i = 0; i < 7; i++) jours.push(plusJours(f.debut, i));
    var fin = plusJours(f.debut, 6);
    var sous = semaine === 0 ? "Les 7 prochains jours" : "Dans " + pluriel(semaine, "semaine");
    var lib = f.debut.getMonth() === fin.getMonth()
      ? JOURS[f.debut.getDay()] + " " + f.debut.getDate() + " – " + JOURS[fin.getDay()] + " " + fin.getDate() + " " + MOIS[fin.getMonth()]
      : jourCourt(f.debut) + " – " + jourCourt(fin);
    var h = navHTML(sous, cap(lib), semaine <= 0, semaine >= SEMAINES_MAX, "7 jours plus tôt", "7 jours plus tard");
    var r = lignes(evs);
    if (!r.miennes.length && !r.autres.length) return h + videPlanningHTML(f);

    var cat = catalogue();
    rendu = { libre: false, exemple: false };
    h += '<div class="v4a6-grille" role="group" aria-label="Planning des 7 jours, une ligne par passion">';
    h += '<span aria-hidden="true"></span>';
    jours.forEach(function (d) { h += enteteJourHTML(d); });
    if (r.miennes.length) {
      h += '<div class="v4a6-grp">Tes passions</div>';
      r.miennes.forEach(function (pid) { h += ligneGrilleHTML(pid, jours, r.par[pid] || [], true, cat); });
    }
    if (r.autres.length) {
      h += '<div class="v4a6-grp">' + (jeParticipeActif() ? "Autres passions" : "Autour de toi") + "</div>";
      var montrees = autresDeplies ? r.autres : r.autres.slice(0, AUTRES_MAX);
      montrees.forEach(function (pid) { h += ligneGrilleHTML(pid, jours, r.par[pid] || [], false, cat); });
    }
    h += "</div>";
    if (!autresDeplies && r.autres.length > AUTRES_MAX) {
      var n = r.autres.length - AUTRES_MAX;
      h += '<button type="button" class="v4a6-lien" data-v4a6-act="autres">Afficher ' + (n === 1 ? "l'autre passion" : "les " + n + " autres passions") + "</button>";
    }
    h += '<div class="v4a6-legende"><span><i class="v4a6-pt"></i>Activité</span><span><i class="v4a6-pt is-moi"></i>Tu participes</span>'
      + (rendu.libre ? '<span><i class="v4a6-pt is-libre"></i>Libre : propose la tienne</span>' : "")
      + (rendu.exemple ? '<span><i class="v4a6-pt is-exemple"></i>Exemple</span>' : "")
      + "</div>";
    return h;
  }

  function enteteJourHTML(d) {
    var k = cle(d), auj = memeJour(d, new Date()), we = d.getDay() === 0 || d.getDay() === 6;
    var sel = !!(choix && !choix.pid && choix.jour === k);
    return '<button type="button" class="v4a6-jour' + (auj ? " is-auj" : "") + (we ? " is-we" : "") + (sel ? " is-sel" : "")
      + '" data-v4a6-act="jour" data-v4a6-jour="' + k + '" aria-pressed="' + sel + '" aria-label="' + esc(jourLong(d)) + '">'
      + '<span class="v4a6-jour-j">' + (auj ? "AUJ." : JOURS_MAJ[d.getDay()]) + '</span><span class="v4a6-jour-n">' + d.getDate() + "</span></button>";
  }

  function ligneGrilleHTML(pid, jours, evsPassion, mienne, cat) {
    var p = passion(pid), nom = p.label || "Passion";
    var selLigne = !!(choix && choix.pid === pid && !choix.jour);
    var h = '<button type="button" class="v4a6-ligne' + (selLigne ? " is-sel" : "") + '" data-v4a6-act="ligne" data-v4a6-pid="' + esc(pid)
      + '" aria-pressed="' + selLigne + '" aria-label="' + esc(nom + " : voir ses activités") + '">'
      + '<span class="v4a6-ligne-e" aria-hidden="true">' + esc(p.emoji || "✨") + '</span><span class="v4a6-ligne-t">' + esc(nom) + "</span></button>";
    jours.forEach(function (d) {
      var k = cle(d);
      var col = choix && !choix.pid && choix.jour === k ? " is-col" : "";
      var du = evsPassion.filter(function (ev) { return memeJour(dateDe(ev), d); }).sort(parDate);
      var selCase = !!(choix && choix.pid === pid && choix.jour === k);
      if (du.length) {
        var vivantes = du.filter(function (ev) { return !estAnnule(ev); });
        var tete = vivantes.filter(function (ev) { return !estExemple(ev); })[0] || vivantes[0] || du[0];
        var moi = du.some(jeParticipe);
        var exemple = du.every(estExemple);
        var annule = !vivantes.length;
        if (exemple) rendu.exemple = true;
        var hc = heureCase(tete);
        var lbl = nom + ", " + jourLong(d) + " : " + pluriel(du.length, "activité") + " à partir de " + heure(tete)
          + (moi ? ", tu participes" : "") + (exemple ? " (exemple)" : "") + (annule ? " (annulée)" : "");
        h += '<button type="button" class="v4a6-case is-pleine' + (moi ? " is-moi" : "") + (exemple ? " is-exemple" : "")
          + (annule ? " is-annule" : "") + (hc.longue ? " is-long" : "") + (selCase ? " is-sel" : "") + col
          + '" data-v4a6-act="case" data-v4a6-pid="' + esc(pid) + '" data-v4a6-jour="' + k + '" aria-pressed="' + selCase
          + '" aria-label="' + esc(lbl) + '">' + hc.html
          + (du.length > 1 ? '<span class="v4a6-plus" aria-hidden="true">+' + (du.length - 1) + "</span>" : "") + "</button>";
      } else if (mienne && !partielle(lectures.agenda) && libre(cat, pid, d)) {
        rendu.libre = true;
        h += '<button type="button" class="v4a6-case is-libre' + col + '" data-v4a6-act="libre" data-v4a6-pid="' + esc(pid)
          + '" data-v4a6-jour="' + k + '" aria-label="' + esc("Rien de prévu en " + nom + " le " + jourLong(d) + " : proposer une activité") + '"></button>';
      } else {
        h += '<span class="v4a6-case is-vide' + col + '" aria-hidden="true"></span>';
      }
    });
    return h;
  }

  // Jamais une impasse : la prochaine activité qui correspond, et la porte pour
  // proposer la première.
  function videPlanningHTML(f) {
    if (partielle(lectures.agenda)) return "";
    var apres = filtrees().filter(function (ev) { return Number(ev.date) >= f.fin.getTime(); }).sort(parDate)[0];
    var titre = jeParticipeActif() ? "Rien de prévu pour toi sur ces 7 jours"
      : rechercheActive() ? "Aucune activité ne correspond sur ces 7 jours"
      : "Aucune activité sur ces 7 jours";
    var h = '<div class="v4a6-vide"><b>' + esc(titre) + "</b>";
    if (apres) {
      h += '<button type="button" class="v4a6-lien" data-v4a6-act="aller" data-v4a6-jour="' + cle(dateDe(apres)) + '">'
        + esc("Aller à la prochaine : " + jourCourt(dateDe(apres))) + "</button>";
    }
    if (!jeParticipeActif() && !rechercheActive()) {
      h += '<button type="button" class="v4a6-lien" data-v4a6-act="proposer">Proposer une activité</button>';
    }
    return h + "</div>";
  }

  function moisHTML() {
    var auj = minuit(new Date());
    var base = new Date(auj.getFullYear(), auj.getMonth() + mois, 1);
    var y = base.getFullYear(), m = base.getMonth();
    var debut = new Date(y, m, 1), fin = new Date(y, m + 1, 1);
    var evs = filtrees().filter(function (ev) { var t = Number(ev.date); return t >= debut.getTime() && t < fin.getTime(); });
    if (!jourMoisManuel || !jourMois || deCle(jourMois).getMonth() !== m || deCle(jourMois).getFullYear() !== y) {
      jourMois = cle(premierJour(evs, auj, debut));
    }
    var sous = mois === 0 ? "Ce mois-ci" : mois === 1 ? "Le mois prochain" : "Dans " + mois + " mois";
    var h = navHTML(sous, cap(MOIS_LONG[m]) + " " + y, mois <= 0, mois >= MOIS_MAX, "Mois précédent", "Mois suivant");
    h += '<div class="v4a6-mois" role="group" aria-label="' + esc(cap(MOIS_LONG[m]) + " " + y) + '">';
    ["L", "M", "M", "J", "V", "S", "D"].forEach(function (x) { h += '<span class="v4a6-mois-j" aria-hidden="true">' + x + "</span>"; });
    var avant = (debut.getDay() + 6) % 7;
    for (var i = 0; i < avant; i++) h += '<span class="v4a6-mois-c is-hors" aria-hidden="true"></span>';
    var nb = new Date(y, m + 1, 0).getDate();
    var exemples = false;
    for (var jj = 1; jj <= nb; jj++) {
      var d = new Date(y, m, jj), k = cle(d);
      var du = evs.filter(function (ev) { return memeJour(dateDe(ev), d); });
      // Passions du jour : le réel d'abord.
      var pids = [];
      du.slice().sort(function (a, b) { return (estExemple(a) ? 1 : 0) - (estExemple(b) ? 1 : 0); }).forEach(function (ev) {
        if (ev.passion && pids.indexOf(ev.passion) === -1) pids.push(ev.passion);
      });
      var passe = d < auj;
      var moi = du.some(jeParticipe);
      var exemple = du.length > 0 && du.every(estExemple);
      if (exemple) exemples = true;
      var em = pids.slice(0, 3).map(function (pid) { return passion(pid).emoji || "✨"; }).join("");
      var lbl = jourLong(d) + (du.length ? " : " + pluriel(du.length, "activité") : "") + (moi ? ", tu participes" : "") + (exemple ? " (exemples)" : "");
      h += '<button type="button" class="v4a6-mois-c' + (du.length ? " is-pleine" : "") + (memeJour(d, auj) ? " is-auj" : "")
        + (jourMois === k ? " is-sel" : "") + (passe ? " is-passe" : "") + (exemple ? " is-exemple" : "")
        + '" data-v4a6-act="mois-jour" data-v4a6-jour="' + k + '" aria-pressed="' + (jourMois === k) + '" aria-label="' + esc(lbl) + '"'
        + (passe ? " disabled" : "") + '><span class="v4a6-mois-n">' + jj + "</span>"
        + (em ? '<span class="v4a6-mois-e" aria-hidden="true">' + esc(em) + "</span>" : "")
        + (pids.length > 3 ? '<span class="v4a6-mois-p" aria-hidden="true">+' + (pids.length - 3) + "</span>" : "")
        + (moi ? '<span class="v4a6-mois-moi" aria-hidden="true"></span>' : "") + "</button>";
    }
    h += "</div>";
    h += '<div class="v4a6-legende"><span>Les passions du jour en emoji</span><span><i class="v4a6-barre-moi"></i>Tu participes</span>'
      + (exemples ? '<span><i class="v4a6-pt is-exemple"></i>Exemples</span>' : "") + "</div>";
    return h;
  }

  function premierJour(evs, auj, debut) {
    if (auj >= debut && auj.getMonth() === debut.getMonth()) return auj;
    var p = evs.slice().sort(parDate)[0];
    return p ? minuit(dateDe(p)) : debut;
  }

  function libelleChoix() {
    if (choix.pid && choix.jour) return (passion(choix.pid).emoji || "") + " " + (passion(choix.pid).label || "") + " · " + jourCourt(deCle(choix.jour));
    if (choix.pid) return (passion(choix.pid).emoji || "") + " " + (passion(choix.pid).label || "");
    return jourLong(deCle(choix.jour));
  }

  function listeHTML() {
    var h = "", evs;
    if (mode === "semaine") {
      var f = fenetre();
      evs = filtrees().filter(function (ev) { return dansFenetre(ev, f); });
      if (choix) {
        evs = evs.filter(function (ev) {
          return (!choix.pid || ev.passion === choix.pid) && (!choix.jour || cle(dateDe(ev)) === choix.jour);
        });
      }
      evs.sort(parDate);
      h += '<div class="v4a6-tete" id="' + TETE_LISTE_ID + '"><h2 class="v4a6-h2">Activités<small>'
        + esc(compteTexte(evs, " sur ces 7 jours")) + "</small></h2>"
        + segHTML("groupe", [["passion", "Par passion"], ["jour", "Par jour"]], groupe, "Regrouper") + "</div>";
      if (choix) {
        h += '<div class="v4a6-pastille">' + esc(libelleChoix())
          + '<button type="button" data-v4a6-act="effacer" aria-label="Retirer ce choix">✕</button></div>';
      }
      if (!evs.length) return h + videListeHTML();
      if (groupe === "passion") {
        var r = lignes(evs);
        r.miennes.concat(r.autres).forEach(function (pid) {
          var du = r.par[pid];
          if (!du || !du.length) return;
          var p = passion(pid);
          h += '<h3 class="v4a6-sec"><span aria-hidden="true">' + esc(p.emoji || "✨") + "</span>" + esc(p.label || "Passion")
            + (mesPassions().indexOf(pid) !== -1 ? '<span class="v4a6-sec-tag">Ta passion</span>' : "")
            + '<span class="v4a6-sec-n">' + du.length + "</span></h3>";
          reelsDabord(du).forEach(function (ev) { h += ligneHTML(ev, "date", false, ""); });
        });
      } else {
        var cles = [];
        evs.forEach(function (ev) { var k = cle(dateDe(ev)); if (cles.indexOf(k) === -1) cles.push(k); });
        cles.forEach(function (k) {
          var d = deCle(k);
          var du = evs.filter(function (ev) { return cle(dateDe(ev)) === k; });
          var n = Math.round((d - minuit(new Date())) / JOUR_MS);
          var titre = n === 0 ? "Aujourd'hui · " + jourCourt(d) : n === 1 ? "Demain · " + jourCourt(d) : cap(jourCourt(d));
          h += '<h3 class="v4a6-sec">' + esc(titre) + '<span class="v4a6-sec-n">' + du.length + "</span></h3>";
          reelsDabord(du).forEach(function (ev) { h += ligneHTML(ev, "passion", true, ""); });
        });
      }
    } else {
      var j = deCle(jourMois || cle(minuit(new Date())));
      evs = reelsDabord(filtrees().filter(function (ev) { return memeJour(dateDe(ev), j); }));
      h += '<div class="v4a6-tete" id="' + TETE_LISTE_ID + '"><h2 class="v4a6-h2">' + esc(jourLong(j))
        + "<small>" + esc(compteTexte(evs, "")) + "</small></h2></div>";
      if (!evs.length) return h + videListeHTML();
      evs.forEach(function (ev) { h += ligneHTML(ev, "passion", true, ""); });
    }
    return h;
  }

  function videListeHTML() {
    if (partielle(lectures.agenda)) return "";
    if (rechercheActive()) return '<div class="v4a6-vide"><b>Aucun résultat ici</b>Change de période ou de mot-clé.</div>';
    if (jeParticipeActif()) {
      return '<div class="v4a6-vide"><b>Rien de prévu pour toi ici</b>Réponds « Je participe » à une activité : elle apparaîtra en couleur sur ton planning.</div>';
    }
    return '<div class="v4a6-vide"><b>Rien de prévu pour l\'instant</b>Lance la première activité : les passionnés autour de toi la verront dans leur agenda.'
      + '<button type="button" class="v4a6-lien" data-v4a6-act="proposer">Proposer une activité</button></div>';
  }

  // Ramène la liste à l'écran quand un choix la change et qu'elle est en bas.
  function versListe() {
    var tete = document.getElementById(TETE_LISTE_ID);
    var main = document.getElementById("appMain");
    if (!tete || !main) return;
    var r = tete.getBoundingClientRect(), rm = main.getBoundingClientRect();
    if (r.top <= rm.top + rm.height * 0.6) return;
    var cible = main.scrollTop + (r.top - rm.top) - 72;
    try { main.scrollTo({ top: cible, behavior: "smooth" }); } catch (e) { main.scrollTop = cible; }
  }

  function basculerChoix(nouveau) {
    var meme = choix && choix.pid === nouveau.pid && choix.jour === nouveau.jour;
    choix = meme ? null : nouveau;
    rendreAgenda();
    if (choix) versListe();
  }

  // ⚠️ CHAQUE GESTE LAISSE UNE TRACE. La Sentinelle tient pour MORT un bouton
  // dont les clics ne sont suivis d'aucun effet mesuré (action, nav, api, flow)
  // dans les 3 s — et ouvre une enquête. Ici, la plupart des gestes ne font
  // « que » repeindre l'agenda : sans trace, « 7 jours plus tard » retapé trois
  // fois passerait pour un bouton cassé. Les gestes qui émettent déjà leur
  // propre événement (participer, proposer) ne sont pas doublés.
  var GESTES_DEJA_MESURES = { participer: 1, libre: 1, proposer: 1, "pex-libre": 1, "pex-proposer": 1, "pex-complet": 1 };
  function tracerGeste(nom, act, val) {
    if (GESTES_DEJA_MESURES[act]) return;
    var meta = { v: VERSION, k: String(act || "") };
    if (act === "mode" || act === "groupe" || act === "pex-portee") meta.mode = String(val || "");
    track(nom, meta);
  }

  function surClicAgenda(e) {
    var brut = e.target && typeof e.target.closest === "function" ? e.target : null;
    // « Je participe » (le filtre) appartient au moteur : sa délégation globale
    // (`data-irlfilter`, app-07) l'applique ; on ne fait qu'en garder la trace.
    if (brut && actif() && brut.closest("[data-irlfilter]")) tracerGeste("ui_v4a6_geste", "joined", "");
    var t = brut ? brut.closest("[data-v4a6-act]") : null;
    if (!t || t.disabled || !actif()) return;
    var act = t.getAttribute("data-v4a6-act");
    var pid = t.getAttribute("data-v4a6-pid") || undefined;
    var jour = t.getAttribute("data-v4a6-jour") || undefined;
    var id = t.getAttribute("data-v4a6-ev");
    var val = t.getAttribute("data-v4a6-val");
    tracerGeste("ui_v4a6_geste", act, val);
    try {
      if (act === "suite") { lirePage("agenda"); rendreAgenda(); }
      else if (act === "toutes") { if (typeof setIrlPassionsToutes === "function") setIrlPassionsToutes(); }
      else if (act === "miennes") { if (typeof setIrlPassionsMiennes === "function") setIrlPassionsMiennes(); }
      else if (act === "mode") { if (val !== mode) { mode = val === "mois" ? "mois" : "semaine"; choix = null; rendreAgenda(); } }
      else if (act === "groupe") { groupe = val === "jour" ? "jour" : "passion"; rendreAgenda(); }
      else if (act === "prec" || act === "suiv") {
        var pas = act === "suiv" ? 1 : -1;
        if (mode === "semaine") semaine = Math.max(0, Math.min(SEMAINES_MAX, semaine + pas));
        else { mois = Math.max(0, Math.min(MOIS_MAX, mois + pas)); jourMois = null; jourMoisManuel = false; }
        choix = null;
        rendreAgenda();
      }
      else if (act === "jour") basculerChoix({ pid: undefined, jour: jour });
      else if (act === "ligne") basculerChoix({ pid: pid, jour: undefined });
      else if (act === "case") basculerChoix({ pid: pid, jour: jour });
      else if (act === "effacer") { choix = null; rendreAgenda(); }
      else if (act === "autres") { autresDeplies = true; rendreAgenda(); }
      else if (act === "aller") {
        var n = Math.floor(Math.round((deCle(jour) - minuit(new Date())) / JOUR_MS) / 7);
        semaine = Math.max(0, Math.min(SEMAINES_MAX, n));
        choix = null;
        rendreAgenda();
      }
      else if (act === "mois-jour") { jourMois = jour; jourMoisManuel = true; rendreAgenda(); versListe(); }
      else if (act === "libre") proposerJour(pid, jour, "rencontrer", null);
      else if (act === "proposer") { track("ui_v4a6_proposer", { v: VERSION, src: "rencontrer", j: 0 }); creer(choix && choix.pid, null); }
      else if (act === "fiche") ouvrirFiche(id, false);
      else if (act === "participer") participer(id, rendreAgenda);
      else if (act === "reponse") repondre(id);
    } catch (err) { fail("clic_" + act, err); }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ② LA PAGE D'UNE PASSION
  // L'hôte `#pexAgenda` est posé par `openPassionExplorer` (app-07), AVANT le
  // bouton « Voir les activités » : une fois l'agenda peint, le CSS masque ce
  // bouton (borné au marqueur `data-v4a6-peint`), et la porte vers Rencontrer
  // devient « Ouvrir l'agenda complet ». Coupé ou en échec, l'hôte reste vide
  // et le bouton historique reste la porte.
  // ══════════════════════════════════════════════════════════════════════════

  // Le point de référence de Rencontrer, jamais une demande de position : une
  // ville choisie, ou une position DÉJÀ obtenue.
  function reference() {
    try {
      if (typeof _irlVilleRestaurer === "function") _irlVilleRestaurer();
    } catch (e) {}
    try {
      if (typeof _irlAReferenceReelle !== "function" || !_irlAReferenceReelle()) return null;
      var loc = typeof _irlReferenceLoc === "function" ? _irlReferenceLoc() : null;
      if (!loc || !isFinite(loc.lat) || !isFinite(loc.lng)) return null;
      var nom = "";
      try { if (typeof irlSelectedCityName === "function") nom = irlSelectedCityName(); } catch (e) {}
      return { lat: loc.lat, lng: loc.lng, nom: nom };
    } catch (e) { fail("reference", e); return null; }
  }
  function distanceKm(ev, ref) {
    try { return typeof _eventDistanceKm === "function" ? _eventDistanceKm(ev, ref) : null; } catch (e) { return null; }
  }
  function texteDistance(km) {
    try { if (km != null && km < 20000 && typeof _fmtDistance === "function") return "à " + _fmtDistance(km); } catch (e) {}
    return "";
  }

  function groupePex(d) {
    var auj = minuit(new Date());
    var lundi0 = plusJours(auj, -((auj.getDay() + 6) % 7));
    if (d < plusJours(lundi0, 7)) return "Cette semaine";
    if (d < plusJours(lundi0, 14)) return "La semaine prochaine";
    if (d.getMonth() === auj.getMonth() && d.getFullYear() === auj.getFullYear()) return "Plus tard en " + MOIS_LONG[d.getMonth()];
    return "En " + MOIS_LONG[d.getMonth()] + (d.getFullYear() !== auj.getFullYear() ? " " + d.getFullYear() : "");
  }

  function pexHTML() {
    var pid = pex.pid, p = passion(pid);
    var nom = pex.label || p.label || "Passion";
    var toutes = catalogue(lectures.passion).filter(function (ev) {
      return ev && String(ev.passion) === pid && !estAnnule(ev) && !estTermine(ev);
    }).sort(parDate);
    var ref = reference();
    var kms = {};
    toutes.forEach(function (ev) { kms[ev.id] = ref ? distanceKm(ev, ref) : null; });
    var proches = ref ? toutes.filter(function (ev) { var km = kms[ev.id]; return km !== null && km <= PEX_RAYON_KM; }) : [];
    var portee = ref && (pex.portee || (proches.some(function (ev) { return !estExemple(ev); }) ? "pres" : "partout"));
    var evs = portee === "pres" ? proches : toutes;
    var reelles = function (l) { return l.filter(function (ev) { return !estExemple(ev); }).length; };
    var ex = evs.length - reelles(evs);

    var incomplet = partielle(lectures.passion);
    var compte = (reelles(evs) ? reelles(evs) + " à venir" : incomplet ? "" : "Rien à venir") + (ex ? " · " + pluriel(ex, "exemple") : "");
    var h = '<div class="section-title v4a6-pex-titre">Agenda<span class="v4a6-pex-compte">' + esc(compte) + "</span></div>";

    if (ref) {
      var lieu = ref.nom ? "Près " + deVille(ref.nom) : "Près de toi";
      h += '<div class="v4a6-portee" role="group" aria-label="Où ?">'
        + '<button type="button" class="v4a6-chip" data-v4a6-act="pex-portee" data-v4a6-val="pres" aria-pressed="' + (portee === "pres") + '">'
        + ICONE_LIEU + esc(lieu) + '<span class="v4a6-chip-n">· ' + reelles(proches) + "</span></button>"
        + '<button type="button" class="v4a6-chip" data-v4a6-act="pex-portee" data-v4a6-val="partout" aria-pressed="' + (portee === "partout") + '">'
        + 'Partout<span class="v4a6-chip-n">· ' + reelles(toutes) + "</span></button></div>";
    }

    // Les 14 prochains jours d'un coup d'œil.
    var auj = minuit(new Date());
    h += '<div class="v4a6-bande" role="group" aria-label="Les 14 prochains jours">';
    for (var i = 0; i < PEX_JOURS; i++) {
      var d = plusJours(auj, i), k = cle(d);
      var du = evs.filter(function (ev) { return memeJour(dateDe(ev), d); });
      var we = d.getDay() === 0 || d.getDay() === 6;
      var sel = pex.jour === k;
      var moi = du.some(jeParticipe);
      var points = du.slice(0, 3).map(function (ev) { return estExemple(ev) ? '<i class="is-exemple"></i>' : "<i></i>"; }).join("");
      var lbl = jourLong(d) + (du.length ? " : " + pluriel(du.length, "activité") + (moi ? ", tu participes" : "") : incomplet ? "" : " : rien de prévu, proposer une activité");
      h += '<button type="button" class="v4a6-bj' + (i === 0 ? " is-auj" : "") + (we ? " is-we" : "") + (du.length ? " is-pleine" : "") + (moi ? " is-moi" : "") + (sel ? " is-sel" : "")
        + '" data-v4a6-act="' + (du.length ? "pex-jour" : "pex-libre") + '" data-v4a6-jour="' + k + '"'
        + (du.length ? ' aria-pressed="' + sel + '"' : incomplet ? " disabled" : "") + ' aria-label="' + esc(lbl) + '">'
        + '<span class="v4a6-bj-j">' + (i === 0 ? "AUJ." : JOURS_MAJ[d.getDay()]) + '</span><span class="v4a6-bj-n">' + d.getDate()
        + '</span><span class="v4a6-bj-p" aria-hidden="true">' + points + "</span></button>";
    }
    h += "</div>";
    h += '<div class="v4a6-legende"><span><i class="v4a6-pt"></i>Activité</span><span><i class="v4a6-pt is-moi"></i>Tu participes</span><span>Un jour vide ? Touche-le pour proposer.</span></div>';

    // Toutes les activités prévues, rangées par semaine puis par mois.
    // Le réel d'abord, par semaine ; les exemples ensuite, sous leur propre titre.
    var liste = reelsDabord(pex.jour ? evs.filter(function (ev) { return cle(dateDe(ev)) === pex.jour; }) : evs);
    if (pex.jour) {
      h += '<div class="v4a6-pastille">' + esc(jourLong(deCle(pex.jour)))
        + '<button type="button" data-v4a6-act="pex-effacer" aria-label="Voir toutes les dates">✕</button></div>';
    }
    if (!liste.length && !incomplet) {
      h += '<div class="v4a6-vide"><b>' + esc("Aucune activité " + nom + " prévue" + (portee === "pres" && ref ? " près de toi" : "")) + "</b>"
        + esc("Lance la première : les passionnés de " + nom + " la verront ici et dans Rencontrer.") + "</div>";
    } else {
      var montrer = pex.jour || pex.plus ? liste : liste.slice(0, PEX_AVANT_PLUS);
      var courant = "";
      montrer.forEach(function (ev) {
        var g = estExemple(ev) ? "Exemples" : groupePex(minuit(dateDe(ev)));
        if (!pex.jour && g !== courant) { h += '<div class="v4a6-grp">' + esc(g) + "</div>"; courant = g; }
        var dist = portee !== "pres" && ref && !chiffresMasques(ev) ? texteDistance(kms[ev.id]) : "";
        h += ligneHTML(ev, "date", false, dist);
      });
      if (!pex.jour && !pex.plus && liste.length > PEX_AVANT_PLUS) {
        var reste = liste.length - PEX_AVANT_PLUS;
        h += '<button type="button" class="v4a6-lien" data-v4a6-act="pex-plus">'
          + (reste === 1 ? "Voir l'autre activité" : "Voir les " + reste + " autres activités") + "</button>";
      }
    }
    h += suiteHTML(lectures.passion) + '<div class="v4a6-pex-actions">'
      + '<button type="button" class="v4a6-pex-complet" data-v4a6-act="pex-complet">' + ICONE_CAL + "Ouvrir l'agenda complet</button>"
      + '<button type="button" class="v4a6-pex-proposer" data-v4a6-act="pex-proposer">' + esc("＋ Proposer une activité " + nom) + "</button>"
      + "</div>";
    return h;
  }

  function hotePex(pid) {
    var hote = document.getElementById(PEX_ID);
    if (!hote || (pid !== undefined && hote.getAttribute("data-pid") !== String(pid))) return null;
    return hote;
  }

  // Appelée par `openPassionExplorer` : chaque OUVERTURE repart d'un état neuf
  // (un jour choisi à la visite d'avant ne filtre pas celle-ci) et garde le
  // profil d'où l'on vient, pour rouvrir la page à l'identique.
  function peindrePassion(pid, label, retour) {
    if (!actif()) return false;                       // verrou de coupure
    if (!hotePex(pid)) return false;
    pex = { pid: String(pid), label: String(label || ""), retour: retour ? String(retour) : "", portee: null, jour: null, plus: false };
    lectures.passion = null;
    return peindre();
  }

  // Les gestes DANS la page (portée, jour, « Voir les autres ») gardent l'état.
  function peindre() {
    if (!actif() || !pex) return false;               // verrou de coupure
    var hote = hotePex(pex.pid);
    if (!hote) return false;
    try {
      preparerLecture("passion");
      hote.innerHTML = pexHTML();
      hote.setAttribute(MARQUEUR_PEX, "1");
      if (!hote.hasAttribute("data-v4a6-ecoute")) {
        hote.addEventListener("click", surClicPex);
        hote.setAttribute("data-v4a6-ecoute", "1");
      }
    } catch (e) {
      fail("pex_rendu", e);
      // En échec, la page garde sa porte historique : on rend l'hôte vide.
      hote.removeAttribute(MARQUEUR_PEX);
      hote.innerHTML = "";
      return false;
    }
    return true;
  }

  function repeindrePassion() {
    if (pex && hotePex(pex.pid)) peindre();
  }

  function retirerPex() {
    var hote = document.getElementById(PEX_ID);
    if (!hote) return;
    hote.removeAttribute(MARQUEUR_PEX);
    hote.innerHTML = "";
  }

  // « Ouvrir l'agenda complet » : Rencontrer filtré sur la passion (la
  // passerelle UI-3A, sans demande de position), puis la vue Agenda.
  function ouvrirAgendaComplet(pid) {
    try { if (typeof closeModal === "function") closeModal(); } catch (e) {}
    try {
      if (window.PassioUIV3 && typeof PassioUIV3.seeActivities === "function") PassioUIV3.seeActivities(pid);
      else {
        try { if (typeof irlPassionFilterSet === "function") { var s = irlPassionFilterSet(); s.clear(); s.add(pid); } } catch (e) {}
        if (typeof goTo === "function") goTo("irl");
      }
    } catch (e) { fail("pex_complet", e); return; }
    semaine = 0;
    mode = "semaine";
    choix = null;
    setTimeout(function () { ouvrir("passion"); }, 0);
  }

  function surClicPex(e) {
    var t = e.target && typeof e.target.closest === "function" ? e.target.closest("[data-v4a6-act]") : null;
    if (!t || t.disabled || !actif() || !pex) return;
    var act = t.getAttribute("data-v4a6-act");
    var jour = t.getAttribute("data-v4a6-jour");
    var id = t.getAttribute("data-v4a6-ev");
    var val = t.getAttribute("data-v4a6-val");
    var pid = pex.pid, label = pex.label;
    tracerGeste("ui_v4a6_pex", act, val);
    try {
      if (act === "suite") { lirePage("passion"); repeindrePassion(); }
      else if (act === "pex-portee") { pex.portee = val === "pres" ? "pres" : "partout"; pex.jour = null; pex.plus = false; repeindrePassion(); }
      else if (act === "pex-jour") { pex.jour = pex.jour === jour ? null : jour; repeindrePassion(); }
      else if (act === "pex-effacer") { pex.jour = null; repeindrePassion(); }
      else if (act === "pex-plus") { pex.plus = true; repeindrePassion(); }
      else if (act === "pex-libre") {
        var retour = pex.retour;
        proposerJour(pid, jour, "passion", function () {
          if (typeof openPassionExplorer === "function") openPassionExplorer(pid, retour, label);
        });
      }
      else if (act === "pex-proposer") { track("ui_v4a6_proposer", { v: VERSION, src: "passion", j: 0 }); creer(pid, null); }
      else if (act === "pex-complet") { track("ui_v4a6_complet", { v: VERSION }); ouvrirAgendaComplet(pid); }
      else if (act === "fiche") ouvrirFiche(id, true);
      else if (act === "participer") participer(id, repeindrePassion);
      else if (act === "reponse") repondre(id);
    } catch (err) { fail("pex_clic_" + act, err); }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OBSERVATION — `setTimeout`, JAMAIS `requestAnimationFrame` (une page qui ne
  // compose pas de frames ne le déclenche pas : piège payé aux lots UI-3A/3B/4B).
  // ══════════════════════════════════════════════════════════════════════════
  function decorer() {
    if (!actif()) return;                             // verrou de coupure
    observerListe();
    poserOnglet();
    poserConteneur();
    syncOnglets();
    if (ouvert) {
      if (!ecranIrl()?.classList.contains("active")) lectures.agenda = null;
      if (!document.documentElement.hasAttribute(ATTR_VUE)) document.documentElement.setAttribute(ATTR_VUE, "agenda");
      rendreAgenda();
    }
  }

  function planifier() {
    if (enAttente) return;
    enAttente = true;
    setTimeout(function () {
      enAttente = false;
      if (!actif()) return;
      try { decorer(); } catch (e) { enPanne = true; fail("decorer", e); appliquer(); }
    }, 0);
  }

  function observer() {
    if (observateur) return;
    var ecran = ecranIrl();
    if (!ecran) return;
    try {
      observateur = new MutationObserver(planifier);
      observateur.observe(ecran, { childList: true, attributes: true, attributeFilter: ["class"] });
    } catch (e) { fail("observateur", e); observateur = null; }
  }

  function observerListe() {
    var l = liste();
    if (!l || l === listeObservee) return;
    try {
      if (observateurListe) observateurListe.disconnect();
      observateurListe = new MutationObserver(planifier);
      // `subtree` : une réponse (« Je participe », la feuille à trois états, la
      // fiche) ne refait pas la liste — `_patchEventCardJoin` (app-07) réécrit le
      // pied de la SEULE carte concernée. Sans lui, l'agenda gardait « Je
      // participe » sur une activité où l'on venait de s'inscrire. Sans risque de
      // boucle : ce module n'écrit jamais dans `#eventList`, et `dernierHtml`
      // arrête un rendu qui n'a rien changé.
      observateurListe.observe(l, { childList: true, subtree: true });
      listeObservee = l;
    } catch (e) { fail("observateur_liste", e); observateurListe = null; listeObservee = null; }
  }

  function cesserObservation() {
    try { if (observateur) observateur.disconnect(); } catch (e) { fail("observateur_stop", e); }
    try { if (observateurListe) observateurListe.disconnect(); } catch (e) { fail("observateur_stop", e); }
    observateur = null;
    observateurListe = null;
    listeObservee = null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ACTIVATION / COUPURE
  // ══════════════════════════════════════════════════════════════════════════
  function appliquer() {
    var root = document.documentElement;
    if (!actif()) {
      var etaitOuvert = ouvert;
      ouvert = false;
      lectures.agenda = lectures.passion = null;
      choix = null;
      dernierHtml = "";
      root.classList.remove(ROOT_CLASS);
      root.removeAttribute(ATTR_VUE);
      cesserObservation();
      retirerConteneur();
      retirerOnglet();          // rend aussi la sélection à UI-4A3 (Liste)
      retirerPex();             // la page passion retrouve son bouton
      if (etaitOuvert) track("ui_v4a6_coupe", { v: VERSION });
      return false;
    }
    root.classList.add(ROOT_CLASS);
    if (ouvert) root.setAttribute(ATTR_VUE, "agenda");
    observer();
    decorer();
    return !!onglet();
  }

  // ⚠️ En PRODUCTION le bloc app est injecté plus tard : au premier passage,
  // la barre d'UI-4A3 peut ne pas exister. Reprise bornée, remise à zéro à
  // `passio:app-ready` (sinon un budget brûlé pendant le chargement ne revient
  // jamais).
  function boot() {
    try {
      var ok = appliquer();
      if (actif() && !ok && essais++ < 80) setTimeout(boot, 150);
    } catch (e) { fail("boot", e); }
  }

  // Coupure ou levée distante en cours de session : APRÈS les lots du
  // commutateur (UI-4A3 repasse deux tours plus tard), d'où le troisième tour.
  window.addEventListener("passio:coupures", function () {
    setTimeout(function () { setTimeout(function () { setTimeout(function () {
      try { appliquer(); } catch (e) { fail("coupures", e); }
    }, 0); }, 0); }, 0);
  });

  // Surface publique unique (aucun global top-level : `audit:globals` reste vert).
  window.PassioUIV4A6 = {
    isEnabled: lotActif,
    isActive: actif,
    apply: appliquer,
    open: function (src) { ouvrir(src || "api"); },
    close: function (raison) { fermer(raison || "api"); },
    isOpen: function () { return ouvert; },
    peindrePassion: peindrePassion,
  };

  window.addEventListener("passio:app-ready", function () {
    essais = 0;
    boot();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
