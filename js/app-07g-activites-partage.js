// ════════════════════════════════════════════════════════════════════════
// DIGEST HEBDOMADAIRE « ça se passe près de toi »
// ════════════════════════════════════════════════════════════════════════
// Le principal moteur de retour dans l'app (Nextdoor, Strava). Calculé côté
// client au boot — pas de cron serveur nécessaire — et envoyé UNE fois par
// semaine ISO (dédup localStorage). Notification système en plus si la
// permission a déjà été accordée (jamais de prompt intempestif ici).
const IRL_DIGEST_KEY = "passio_irl_digest_week";
const IRL_DIGEST_RADIUS_KM = 60;

function _isoWeekKey(d) {
  const t = new Date(d || Date.now());
  t.setHours(0, 0, 0, 0);
  // Jeudi de la semaine courante → année ISO fiable.
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const week1 = new Date(t.getFullYear(), 0, 4);
  const week = 1 + Math.round(((t - week1) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return t.getFullYear() + "-W" + String(week).padStart(2, "0");
}

function _irlWeeklyDigest() {
  try {
    const wk = _isoWeekKey();
    if (localStorage.getItem(IRL_DIGEST_KEY) === wk) return;

    const now = Date.now();
    // ⚠️ « PRÈS DE TOI » SANS POSITION (2026-11-27, sujet 158) : `_irlReferenceLoc()`
    // rend Paris par défaut — un compte de Marseille sans ville choisie recevait
    // « près de toi » compté à 60 km de Paris, et une activité sans lieu calculable
    // comptait « proche » de n'importe quelle ville. Sans référence RÉELLE, le
    // résumé ne prétend à aucune proximité ; avec, seule une distance mesurée compte.
    const refReelle = _irlAReferenceReelle();
    const ref = refReelle ? _irlReferenceLoc() : null;
    const myPassions = new Set((state.user.profiles || []).map(p => p.passion).filter(Boolean));
    // ⚠️ LE RÉEL SEULEMENT (2026-11-09). `allEvents()` mêle les activités
    // d'exemple du seed : 12 comptes réels sur 13 avaient reçu « 11 événements
    // cette semaine » alors que la base n'en portait AUCUNE à venir — et ce
    // résumé part aussi en notification système. Discriminant : celui de
    // l'étiquette « exemple » des activités ; sans lui, on se tait plutôt que
    // de compter de la démo.
    const estExemple = window.PassioFirstRun && window.PassioFirstRun.evenementDemo;
    if (typeof estExemple !== "function") return;
    const soon = allEvents().filter(e => {
      if (estExemple(e)) return false;
      if (_eventIsCancelled(e) || _eventEndAt(e) <= now || e.date > now + 7 * 86400000) return false;
      if ((state.user.joinedEvents || []).includes(e.id)) return false; // déjà inscrit
      if (!refReelle) return true;
      const d = _eventDistanceKm(e, ref);
      return d != null && d <= IRL_DIGEST_RADIUS_KM;
    });
    if (!soon.length) return;

    // Les passions de l'utilisateur d'abord, puis les plus courus.
    soon.sort((a, b) => {
      const pa = myPassions.has(a.passion) ? 0 : 1, pb = myPassions.has(b.passion) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return _nbInscrits(b, "going") - _nbInscrits(a, "going");
    });

    localStorage.setItem(IRL_DIGEST_KEY, wk);
    const top = soon[0];
    const city = irlSelectedCity ? irlSelectedCity.name
      : (irlUserLocation ? getClosestCity(irlUserLocation.lat, irlUserLocation.lng) : "près de toi");
    const lieu = !refReelle ? "sur PASSIO" : (city === "près de toi" ? city : "à " + city);
    const text = `<b>${soon.length} activité${soon.length > 1 ? "s" : ""}</b> cette semaine ${escapeHtml(lieu)} — à commencer par <b>${escapeHtml(top.title || "")}</b>`;
    // Identifiant par semaine : il distingue ce résumé, compté sur le réel, de
    // ceux d'avant le 2026-11-09 que `stripLegacyEconomy` retire (app-02).
    if (typeof pushNotification === "function") {
      pushNotification(text, "📍", "me", { id: NOTIF_DIGEST_IRL_PREFIXE + wk });
      // La cloche montre la photo de l'activité mise en avant (`_notifVisuelHtml`).
      var _digestPose = (state.notifications || [])[0];
      if (_digestPose && _digestPose.id === NOTIF_DIGEST_IRL_PREFIXE + wk && top && top.id) { _digestPose.eventId = top.id; try { saveState(); } catch (e) { console.warn("digest IRL : saveState", e); } }
    }

    // Notification système : uniquement si l'utilisateur l'a DÉJÀ acceptée.
    if (typeof Notification !== "undefined" && Notification.permission === "granted"
        && navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification(refReelle ? "PASSIO — ça bouge près de toi" : "PASSIO — cette semaine", {
          body: `${soon.length} activité${soon.length > 1 ? "s" : ""} cette semaine · ${top.title || ""}`,
          icon: "./icons/icon-192.png", tag: "irl-digest", data: { url: "./#irl-event-" + top.id },
        });
      }).catch(() => {});
    }
  } catch (e) {}
}

// Export d'un événement au format iCalendar (.ics) → import dans Google/Apple/Outlook.
function downloadEventIcs(id) {
  const ev = allEvents().find(e => e.id === id);
  if (!ev) return;
  // ⚠️ (2026-11-27, sujet 157) Une activité annulée ne s'exporte plus (le fichier
  // n'a ni STATUS ni SEQUENCE : l'entrée importée sonnerait la veille quand même),
  // et la fin est CELLE DE L'ACTIVITÉ (`_eventEndAt`, 2 h par défaut seulement
  // sans fin connue) — une randonnée de 5 h s'inscrivait 9 h-11 h.
  if (_eventIsCancelled(ev)) { toast("Cette activité est annulée", "warning"); return; }
  const start = new Date(ev.date);
  const end = new Date(_eventEndAt(ev));
  const fmt = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const loc = [ev.venue, ev.address, ev.postalCode, ev.city].filter(Boolean).join(", ");
  // Un retour chariot NU (\r) coupait aussi la ligne : un titre ou un lieu
  // pouvait ajouter des propriétés au calendrier importé (2026-11-28).
  const esc = (s) => String(s || "").replace(/([,;\\])/g, "\\$1").replace(/\r\n|\r|\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PASSIO//IRL//FR", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:passio-" + ev.id + "@passio.app",
    "DTSTAMP:" + fmt(new Date()),
    "DTSTART:" + fmt(start),
    "DTEND:" + fmt(end),
    "SUMMARY:" + esc(ev.title),
    "DESCRIPTION:" + esc(ev.desc || ""),
    "LOCATION:" + esc(loc),
    "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY",
    "DESCRIPTION:" + esc("Rappel : " + (ev.title || "événement") + " demain"),
    "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  try {
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (ev.title || "evenement").replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40) + ".ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    // Un fichier a été téléchargé, rien n'est encore dans l'agenda : on le dit.
    toast("Fichier calendrier téléchargé — ouvre-le pour l'ajouter à ton agenda (rappel J-1 inclus)");
  } catch (e) { toast("Export calendrier impossible"); }
}

// ⚠️ Le lien « #irl-event-<id> » n'était lu par PERSONNE : partager un événement
// donnait un lien qui ouvrait bêtement l'accueil. On l'ouvre désormais au boot et
// à chaque changement de hash. (Corrigé le 2026-07-21.)
// ⚠️ CORRECTIF DU 2026-08-30 — le sondage arrivait AVANT l'application.
// `state` vaut **null** (pas `undefined`) jusqu'à `state = loadState()`, qui
// part APRÈS `await ensureSupabase()`. Sur un réseau mobile froid, le sondage
// d'amorçage à +1 200 ms tombait dans cette fenêtre : `allEvents()` fait
// `state.seed.events` et levait un TypeError. Venue d'un `setTimeout` ou d'un
// écouteur `hashchange`, cette exception n'était rattrapée par personne — donc
// la boucle de reprise n'était JAMAIS armée, aucun toast ne sortait, et le lien
// était mort sans un mot. Trois règles en découlent, les mêmes que pour
// `#reel=<id>` (app-06) :
//   ① attendre que l'application soit prête, SANS consommer d'essai de contenu
//      (sinon le budget de 12 essais est brûlé par le démarrage lui-même) ;
//   ② mémoriser l'id au premier passage — `goTo()` fait un `pushState("#irl")`,
//      donc toute navigation pendant l'attente effacerait le lien ;
//   ③ le corps entier sous `try` : une exception REPLANIFIE au lieu de conclure.
// Le hash n'est jamais nettoyé ici (comportement d'origine conservé) : un
// rechargement doit pouvoir retenter le lien.
function _irlLienAppPrete() {
  if (document.documentElement.classList.contains("passio-locked")) return false;
  if (typeof state === "undefined" || !state || !state.seed) return false;
  if (typeof allEvents !== "function" || typeof openEventDetails !== "function") return false;
  var l = document.getElementById("landing");
  if (l && l.classList.contains("active")) return false;
  var o = document.getElementById("onboarding");
  if (o && o.classList.contains("active")) return false;
  return true;
}

var IRL_EVENT_HASH_RE = /^#irl-event-([\w-]{1,100})$/;
var _irlEvLinkId = "";
var _irlEvLinkEssais = 0;    // « l'événement n'est pas encore chargé »
var _irlEvLinkAttentes = 0;  // « l'application n'est pas encore prête »
var _irlEvLinkTimer = null;
var _irlEvLinkLecture = null;
var _irlEvLinkReprise = null; // ouverture depuis l’écran courant, sans entrée d’historique intermédiaire

function _irlEvLinkTerminer() {
  clearTimeout(_irlEvLinkTimer);
  _irlEvLinkTimer = null;
  _irlEvLinkLecture = null;
  _irlEvLinkReprise = null;
  _irlEvLinkId = ""; _irlEvLinkEssais = 0; _irlEvLinkAttentes = 0;
}

async function _irlEvLinkCharger(id) {
  const lecture = { etat: state, uid: MY_UID, hash: location.hash };
  _irlEvLinkLecture = lecture;
  let activites;
  try { activites = await supaLoadEvents(null, id); }
  catch (e) {
    if (typeof diagLog === "function") diagLog("irl_lien : lecture de l’activité interrompue");
    activites = null;
  }
  // Une réponse tardive ne doit ni ouvrir une autre invitation ni alimenter le
  // cache d’un autre compte. goTo() peut changer le hash sans hashchange.
  if (_irlEvLinkLecture !== lecture || _irlEvLinkId !== id) return;
  if (location.hash !== lecture.hash || state !== lecture.etat || MY_UID !== lecture.uid) {
    _irlEvLinkTerminer();
    return;
  }
  _irlEvLinkLecture = null;
  if (!_irlLienAppPrete()) { _irlEvLinkReplanifier(); return; }
  if (activites && activites.length === 1 && activites[0].id === id) {
    fusionnerEvenementsServeur(activites);
    if (_irlEvLinkReprise) _irlEvLinkReprise.relire = false;
    _irlEvLinkAvancer();
    return;
  }
  _irlEvLinkTerminer();
  toast(activites ? "Activité introuvable ou supprimée" : "Impossible de charger l’activité. Réessaie dans un instant.");
}

function _irlEvLinkReplanifier() {
  if (_irlEvLinkTimer) return;
  _irlEvLinkTimer = setTimeout(function () {
    _irlEvLinkTimer = null;
    _irlEvLinkAvancer();
  }, 700);
}

function _openIrlEventFromHash() {
  const m = IRL_EVENT_HASH_RE.exec(location.hash || "");
  if (!m) return false;
  if (m[1] !== _irlEvLinkId || _irlEvLinkReprise) {
    _irlEvLinkTerminer();
    _irlEvLinkId = m[1];
  }
  return _irlEvLinkAvancer();
}

function _irlEvLinkAvancer() {
  const id = _irlEvLinkId;
  if (!id) return false;
  const reprise = _irlEvLinkReprise;
  if (reprise && (location.hash !== reprise.hash || state !== reprise.etat || MY_UID !== reprise.uid)) {
    _irlEvLinkTerminer();
    return false;
  }

  try {
    // Bornée : aucun minuteur ne doit tourner seul indéfiniment. 600 × 700 ms
    // ≈ 7 min, le temps d'une inscription depuis un lien partagé.
    if (!_irlLienAppPrete()) {
      if (++_irlEvLinkAttentes <= 600) _irlEvLinkReplanifier();
      return false;
    }
    if (!(reprise && reprise.relire) && allEvents().some(e => e.id === id)) {
      // ⚠️ L'id mémorisé est CONSOMMÉ ici. Sans ça, il survivrait à l'ouverture
      // et le moindre `hashchange` ultérieur (un retour arrière vers « #feed »,
      // par exemple) rouvrirait la fiche sans que personne ne l'ait demandé.
      _irlEvLinkTerminer();
      if (!reprise && typeof goTo === "function") goTo("irl");
      const remplaceModale = !!(reprise && reprise.fermerModale);
      if (remplaceModale) closeModal();
      openEventDetails(id, remplaceModale);
      if (reprise && typeof reprise.apresOuverture === "function" && window._openEventDetailId === id) {
        const fiche = document.getElementById("eventDetailPage");
        if (fiche && fiche.style.display !== "none") reprise.apresOuverture();
      }
      return true;
    }
    if (window._supaReal && typeof supaLoadEvents === "function") {
      if (!_irlEvLinkLecture) _irlEvLinkCharger(id);
      return false;
    }
    // Le client n'est pas encore connecté : laisser le démarrage remplir le cache.
    if (++_irlEvLinkEssais <= 12) { _irlEvLinkReplanifier(); return false; }
    _irlEvLinkTerminer();
    toast("Activité introuvable ou supprimée");
    return false;
  } catch (e) {
    // Ne JAMAIS conclure sur une exception : c'est exactement ce qui tuait la
    // reprise en silence. On replanifie dans le budget d'attente.
    if (++_irlEvLinkAttentes <= 600) _irlEvLinkReplanifier();
    return false;
  }
}
// Un lien collé pendant que l'application tourne. ⚠️ On sort si le hash n'est
// PAS un lien d'événement : brancher `_openIrlEventFromHash` directement ferait
// agir l'id encore mémorisé sur un `hashchange` sans rapport. Budget neuf
// seulement si la CIBLE change, sinon une page qui réécrit son hash ré-armerait
// le compteur sans fin.
window.addEventListener("hashchange", function () {
  if (!IRL_EVENT_HASH_RE.test(location.hash || "")) {
    if (_irlEvLinkLecture || _irlEvLinkReprise) _irlEvLinkTerminer();
    return;
  }
  _openIrlEventFromHash();
});
// ── Proposer les rappels par push, juste après « Je viens » (2026-10-05) ────
// Le serveur pousse la veille et 2 h avant (supabase/functions/_shared/rappels.js)
// — sur les seuls appareils ABONNÉS. Or la seule demande de permission de
// l'application partait à l'ouverture d'une conversation privée : quelqu'un
// qui rejoint une activité depuis un lien WhatsApp n'était jamais abonné, et le
// rappel le plus utile ne lui serait jamais parvenu. Le moment juste est
// l'inscription confirmée : la raison est évidente, le geste est frais.
// Règles : jamais sans compte réel ; jamais si le navigateur ne sait pas pousser
// (Safari hors application installée) ; permission déjà accordée → abonnement
// silencieux ; refusée → on n'insiste jamais ; « Plus tard » → pas avant 14 jours ;
// jamais pour une activité qui commence dans moins de 2 h (aucun rappel ne
// partirait) ; jamais par-dessus une fenêtre ouverte (`openModal` n'empile pas).
// Coupures : `localStorage.passio_rappels_push_v1="0"` ou `window.PASSIO_RAPPELS_PUSH=false`.
var RAPPELS_PROPOSES_KEY = "passio_rappels_proposes_v1";
var RAPPELS_REPOS_MS = 14 * 864e5;

function rappelsPushActifs() {
  if (window.PASSIO_RAPPELS_PUSH === false) return false;
  try { return localStorage.getItem("passio_rappels_push_v1") !== "0"; } catch (e) { return true; }
}

/** Le verdict, sans rien afficher : "proposer" | "abonner" | une raison de se taire. */
function _rappelsVerdict(ev, maintenant) {
  if (!rappelsPushActifs()) return "coupe";
  if (!ev || !(ev.date - maintenant > 2 * 3600e3 + 5 * 60e3)) return "trop_tard";
  if (typeof _uidEstUnCompte !== "function" || !_uidEstUnCompte()) return "sans_compte";
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return "non_supporte";
  if (Notification.permission === "granted") return "abonner";
  if (Notification.permission !== "default") return "refuse";
  try {
    var dernier = Number(localStorage.getItem(RAPPELS_PROPOSES_KEY) || 0);
    if (dernier && maintenant - dernier < RAPPELS_REPOS_MS) return "repos";
  } catch (e) {}
  var b = document.getElementById("modalBackdrop");
  if (b && b.classList.contains("active")) return "fenetre_ouverte";
  return "proposer";
}

var RAPPELS_BANDEAU_MS = 30000;
var _bandeauRappelsMinuteur = null;
// ═══════════════════════════════════════════════════════════════════════════
// « VIENS AVEC UN AMI » APRÈS S'ÊTRE INSCRIT (2026-11-30)
//
// Mesuré en production le jour même : 4 comptes actifs sur 7 jours, 3 activités
// créées en 30. L'organisateur se voit proposer d'inviter (`proposerInvitation-
// Activite`), le PARTICIPANT jamais — or c'est lui, à l'instant où il vient de
// dire « je viens », qui a le plus envie de ne pas y aller seul. Même bandeau
// non bloquant que les rappels (on ne recouvre pas la fiche), le même lien
// (`inviterActivite` → `lienPartageDe`, SEULE source), parti du CLIC.
// ⚠️ UN SEUL BANDEAU À LA FOIS : si les rappels sont proposés, on se tait.
// ⚠️ SEULEMENT une activité PUBLIQUE, connue du serveur, dont je ne suis pas
// l'organisateur : une activité privée ou locale mènerait l'ami à une porte
// fermée. Une DEMANDE en attente de validation, elle, compte : l'activité reste
// publique, l'ami pourra demander à son tour.
// ⚠️ UNE FOIS PAR ACTIVITÉ (mémoire bornée) : jamais une relance.
// Coupures : `localStorage.passio_invite_apres_inscription_v1 = "0"` ou
// `window.PASSIO_INVITE_APRES_INSCRIPTION = false`.
// ═══════════════════════════════════════════════════════════════════════════
var INVITER_AMI_KEY = "passio_inviter_ami_vus_v1";
function _inviterAmiActif() {
  try {
    if (window.PASSIO_INVITE_APRES_INSCRIPTION === false) return false;
    if (localStorage.getItem("passio_invite_apres_inscription_v1") === "0") return false;
  } catch (e) {}
  return true;
}
function _inviterAmiDejaVus() {
  try { var l = JSON.parse(localStorage.getItem(INVITER_AMI_KEY) || "[]"); return Array.isArray(l) ? l : []; }
  catch (e) { return []; }
}
function _fermerBandeauInviterAmi() {
  var b = document.getElementById("bandeauInviterAmi");
  if (b) { if (b._minuteur) clearTimeout(b._minuteur); b.remove(); }
}
function proposerInviterAmi(ev) {
  if (!ev || !ev.id || !_inviterAmiActif()) return false;
  if (!ev.fromSupabase || activiteEstPrivee(ev) || _eventIsCancelled(ev)) return false;
  var meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  if (ev.organizerId && ev.organizerId === meId) return false;
  if (document.getElementById("bandeauRappels")) return false;
  // Une fenêtre ouverte : on ne pose rien (même règle que `_rappelsVerdict`) —
  // et `inviterActivite` finit par `closeModal()`, qui la fermerait.
  var fond = document.getElementById("modalBackdrop");
  if (fond && fond.classList.contains("active")) return false;
  var vus = _inviterAmiDejaVus();
  if (vus.indexOf(String(ev.id)) >= 0) return false;

  _fermerBandeauInviterAmi();
  var d = fmtEventDate(ev.date);
  var quand = [d.day, d.month].filter(Boolean).join(" ") + (d.time ? ", " + d.time : "");
  var b = document.createElement("div");
  b.id = "bandeauInviterAmi";
  b.className = "bandeau-rappels";
  b.setAttribute("role", "region");
  b.setAttribute("aria-label", "Inviter un ami");
  b.innerHTML = '<div class="bandeau-rappels-texte"><div class="bandeau-rappels-titre">Tu y vas avec quelqu\'un ?</div>'
    + '<div class="bandeau-rappels-sous">Envoie <b>' + escapeHtml(ev.title || "l'activité")
    + '</b> à un ami : le lien l\'amène directement dessus.</div></div>'
    + '<div class="bandeau-rappels-actions"><button type="button" class="btn primary" id="_inviterAmiBtn">' + shareIconSvg(16) + ' Inviter un ami</button>'
    + '<button type="button" class="btn ghost" id="_inviterAmiTard">Plus tard</button></div>';
  var page = document.getElementById("eventDetailPage");
  var ficheOuverte = !!(page && page.style.display && page.style.display !== "none");
  if (ficheOuverte) { b.classList.add("bandeau-rappels-fiche"); page.appendChild(b); }
  else document.body.appendChild(b);
  // Écouteurs posés en code : le titre vient d'un tiers, jamais dans un onclick.
  b.querySelector("#_inviterAmiBtn").addEventListener("click", function () {
    _fermerBandeauInviterAmi();
    inviterActivite(ev, quand);
  });
  b.querySelector("#_inviterAmiTard").addEventListener("click", function () {
    _fermerBandeauInviterAmi();
    try { if (window.tel && tel.action) tel.action("inviter_ami_plus_tard", { v: 1 }); } catch (e) {}
  });
  b._minuteur = setTimeout(_fermerBandeauInviterAmi, RAPPELS_BANDEAU_MS);
  // Marqué « vu » une fois le bandeau RÉELLEMENT posé : une exception plus haut
  // ne doit pas l'éteindre pour toujours sur cette activité.
  vus.push(String(ev.id));
  try { localStorage.setItem(INVITER_AMI_KEY, JSON.stringify(vus.slice(-50))); } catch (e) {}
  try { if (window.tel && tel.action) tel.action("inviter_ami_propose", { v: 1 }); } catch (e) {}
  return true;
}

function _fermerBandeauRappels() {
  if (_bandeauRappelsMinuteur) { clearTimeout(_bandeauRappelsMinuteur); _bandeauRappelsMinuteur = null; }
  var b = document.getElementById("bandeauRappels");
  if (b) b.remove();
}
function _ouvrirBandeauRappels(ev) {
  _fermerBandeauRappels();
  var b = document.createElement("div");
  b.id = "bandeauRappels";
  b.className = "bandeau-rappels";
  b.setAttribute("role", "region");
  b.setAttribute("aria-label", "Rappels de l'activité");
  b.innerHTML = '<div class="bandeau-rappels-texte"><div class="bandeau-rappels-titre">Un rappel avant d\'y aller ?</div>'
    + '<div class="bandeau-rappels-sous">On te prévient la veille et 2 h avant <b>' + escapeHtml(ev.title || "ton activité")
    + '</b>, même si l\'appli est fermée.</div></div>'
    + '<div class="bandeau-rappels-actions"><button type="button" class="btn primary" id="_rappelsOuiBtn">Activer les rappels</button>'
    + '<button type="button" class="btn ghost" data-rappels="plus-tard">Plus tard</button></div>';
  // Action 09 de l'audit de sécurité (2026-12-27) : boutons reliés par écouteur
  // sur le bandeau neuf (une fois, il est recréé à chaque ouverture). L'appel
  // reste DANS le geste, qu'exige `Notification.requestPermission`.
  var oui = b.querySelector("#_rappelsOuiBtn");
  if (oui) oui.addEventListener("click", function () { activerRappelsActivite(); });
  var tard = b.querySelector('[data-rappels="plus-tard"]');
  if (tard) tard.addEventListener("click", function () { reporterRappelsActivite(); });
  // Fiche ouverte : le bandeau vit DANS la fiche (le dialogue — Tab l'atteint), au-
  // dessus de son pied, dont il suit la hauteur MESURÉE (`--fiche-pied`) : le pied
  // grandit juste après l'inscription. Sinon : au-dessus de la barre du bas.
  var page = document.getElementById("eventDetailPage");
  var ficheOuverte = !!(page && page.style.display && page.style.display !== "none");
  if (ficheOuverte) { b.classList.add("bandeau-rappels-fiche"); page.appendChild(b); }
  else document.body.appendChild(b);
  _bandeauRappelsMinuteur = setTimeout(_fermerBandeauRappels, RAPPELS_BANDEAU_MS);
}

function proposerRappelsActivite(ev) {
  var v = _rappelsVerdict(ev, Date.now());
  if (v === "abonner") {
    // Rien n'est promis ici, mais un échec laisse une trace (sujet 139).
    if (typeof ensureCallPushSubscription === "function") {
      Promise.resolve(ensureCallPushSubscription()).then(function (ok) {
        if (ok === false) { try { diagLog("rappels : abonnement push non enregistré"); } catch (e) {} }
      }, function () {});
    }
    return v;
  }
  if (v !== "proposer") return v;
  try { localStorage.setItem(RAPPELS_PROPOSES_KEY, String(Date.now())); } catch (e) {}
  // 2026-11-27 (ergonomie d) : la proposition s'ouvrait en FEUILLE, par-dessus la
  // fiche, à l'instant même où l'on venait de s'inscrire — l'état du pied et la
  // confirmation passaient dessous. C'est désormais un bandeau qui ne bloque rien :
  // la fiche reste lisible et utilisable, le bandeau se ferme seul.
  _ouvrirBandeauRappels(ev);
  try { if (window.tel && tel.action) tel.action("rappels_proposes", { delai_h: Math.round((ev.date - Date.now()) / 3600e3) }); } catch (e) {}
  return v;
}

// Le clic EST le geste qu'exige `Notification.requestPermission`.
async function activerRappelsActivite() {
  _fermerBandeauRappels();
  var perm = "default";
  try { perm = await Notification.requestPermission(); } catch (e) {}
  try { if (window.tel && tel.action) tel.action("rappels_actives", { verdict: String(perm) }); } catch (e) {}
  if (perm !== "granted") { toast("Rappels non activés — tu peux les autoriser dans les réglages du téléphone"); return false; }
  // ⚠️ LA PROMESSE SUIT LE VERDICT DE L'ABONNEMENT (2026-11-27, sujet 139) : sans
  // ligne push_subscriptions, aucun rappel ne part — « C'est noté » mentait. On
  // le dit, et la proposition pourra revenir (la marque de repos est levée).
  var abonne = false;
  try { abonne = (typeof ensureCallPushSubscription === "function") && (await ensureCallPushSubscription()) === true; } catch (e) { abonne = false; }
  if (!abonne) {
    try { localStorage.removeItem(RAPPELS_PROPOSES_KEY); } catch (e) {}
    try { if (window.tel && tel.action) tel.action("rappels_actives", { verdict: "abonnement_ko" }); } catch (e) {}
    toast("Rappels pas encore activés sur ce téléphone — réessaie plus tard", "warning");
    return false;
  }
  toast("C'est noté : rappel la veille et 2 h avant ⏰");
  return true;
}

function reporterRappelsActivite() {
  _fermerBandeauRappels();
  try { if (window.tel && tel.action) tel.action("rappels_plus_tard", {}); } catch (e) {}
}

// Tap sur un rappel d'activité (ou le digest) pendant que l'application est
// OUVERTE : le service worker la met au premier plan et lui confie l'activité
// (sw.js, `OUVRIR_ACTIVITE`). On passe par le hash : c'est le routeur ci-dessus
// qui attend l'application et retente le chargement — jamais un second chemin.
function _ouvrirActiviteDepuisNotification(id) {
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) return false;
  var cible = "#irl-event-" + id;
  if (location.hash !== cible) location.hash = cible;
  else _openIrlEventFromHash();
  return true;
}

// Depuis l’app, la fiche pose déjà sa propre entrée d’historique. Une seconde
// entrée #irl-event-ID la rouvrirait au retour arrière après sa fermeture.
function _ouvrirLienActivite(id, apresOuverture, options = {}) {
  if (typeof id !== "string" || !LIEN_COURT_ID_RE.test(id)) return false;
  _irlEvLinkTerminer();
  _irlEvLinkId = id;
  _irlEvLinkReprise = { hash: location.hash, etat: state, uid: MY_UID, apresOuverture,
    relire: options.relire, fermerModale: options.fermerModale };
  _irlEvLinkAvancer();
  return true;
}
if (typeof navigator !== "undefined" && navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
  navigator.serviceWorker.addEventListener("message", function (e) {
    var d = e && e.data;
    if (d && d.type === "OUVRIR_ACTIVITE") _ouvrirActiviteDepuisNotification(d.id);
  });
}
(function _irlDeepLinkBoot() {
  // ⚠️ 2026-11-27 (sujet 213) : la fiche pose « #event-<id> » (entrée
  // d'historique d'overlay) que AUCUN routeur ne relit — un rechargement (ou une
  // adresse copiée) retombait sur le Fil, sans un mot. Au DÉMARRAGE seulement
  // (jamais sur hashchange : un retour arrière rouvrirait la fiche fermée), on
  // le traduit en lien profond, que le routeur ci-dessous sait ouvrir.
  try {
    const ancien = /^#event-([\w-]{1,100})$/.exec(location.hash || "");
    if (ancien) history.replaceState(null, "", "#irl-event-" + ancien[1]);
  } catch (e) {}
  if (!IRL_EVENT_HASH_RE.test(location.hash || "")) return;
  // Après le gate + le boot (les événements Supabase arrivent en différé).
  _irlEvLinkTimer = setTimeout(function () {
    _irlEvLinkTimer = null;
    _openIrlEventFromHash();
  }, 1200);
})();
// En prod le bloc app est injecté APRÈS le code d'accès : le sondage ci-dessus
// peut partir alors que `boot()` n'a pas encore tourné. On repart proprement au
// signal, en remettant les compteurs à zéro (piège consigné dans CLAUDE.md).
window.addEventListener("passio:app-ready", function () {
  if (!_irlEvLinkId && !IRL_EVENT_HASH_RE.test(location.hash || "")) return;
  _irlEvLinkAttentes = 0; _irlEvLinkEssais = 0;
  if (_irlEvLinkId) _irlEvLinkAvancer(); else _openIrlEventFromHash();
});

// Partage d'un événement : Web Share API si dispo, sinon copie du lien.
// Partage d'un événement : mêmes deux options que sharePost (app-03) —
// « dans mon feed » (crée un post-repost cliquable) ou « en dehors » (Web Share
// / copie du lien profond). Le partage in-feed est demandé au même niveau que
// les carnets CDV.
function shareEvent(id) {
  const ev = allEvents().find(e => e.id === id);
  if (!ev) { toast("Activité introuvable."); return; }
  // Lien COURT en production (aperçu de l'activité chez WhatsApp, iMessage…) : app-06.
  const rawUrl = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", id) : location.origin + location.pathname + "#irl-event-" + id;
  const url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "event", id, navigator.share ? "native" : "clipboard") : rawUrl;
  const d = fmtEventDate(ev.date);
  const quand = d.day + " " + d.month + " à " + _eventTimeLabel(ev);
  ouvrirFeuillePartage({
    quoi: "activité", titre: ev.title || "Activité", extrait: quand + (ev.city ? " · " + ev.city : ""),
    url: url,
    // Texte court et engageant (2026-11-14) : l'aperçu montre déjà titre et photo.
    message: _messagePartageActivite(ev, quand),
    voit: "La personne qui reçoit le lien voit l'activité et peut s'y inscrire, même sans compte.",
    idEnvoyer: "_shareEvOutBtn", idRepublier: "_shareEvInFeedBtn",
    republier: function () { shareEventInFeed(id); },
    inviter: function () { closeModal(); openEventInvite(id); },
    // 2026-12-16 (« le partager où on veut, en story ») : l'image 9:16 avec les places restantes.
    story: (window.PassioStoryRencontre && PassioStoryRencontre.actif())
      ? function () { try { closeModal(); } catch (e) {} PassioStoryRencontre.ouvrir(id); } : null,
  });
}
// Le message d'un partage d'activité DIT les places quand il en reste peu
// (« 🔥 Plus que 4 places ! ») — c'est ce qui fait venir du monde. Rien
// d'inventé : `PassioStoryRencontre.places` se tait quand le nombre est inconnu.
function _messagePartageActivite(ev, quand) {
  let tete = "Ça te dit ? ";
  try {
    const p = window.PassioStoryRencontre && PassioStoryRencontre.places(ev);
    if (p && p.n > 0 && p.n <= 10) tete = p.court + " ";
  } catch (e) { try { diagLog("partage activité : places — " + (e && e.message)); } catch (_) {} }
  return tete + (ev.title || "Une activité") + ", " + quand + (ev.city ? " à " + ev.city : "") + " 👇";
}

// Crée un post « repost » de l'événement dans le feed (miroir de sharePostInFeed
// app-03). L'aperçu cliquable est porté par sharedReelData.kind==="event", qui se
// synchronise via la colonne shared_data (pas de FK, pas de changement de schéma)
// et se re-parse au chargement Supabase — donc visible cross-compte.
async function shareEventInFeed(id) {
  const btn = document.getElementById("_shareEvInFeedBtn");
  // Porte invité (2026-11-27, sujet 153) : un visiteur a un MY_UID « u_xxx »
  // fabriqué, la garde ci-dessous ne l'arrêtait jamais — publication purement locale.
  if (window.requireAuthentication && !requireAuthentication("publier")) return;
  if (btn) { btn.disabled = true; btn.textContent = "Partage en cours…"; }

  if (typeof MY_UID === "undefined" || !MY_UID) {
    toast("Connexion requise pour partager cette activité.");
    closeModal();
    return;
  }

  const ev = allEvents().find(e => e.id === id);
  if (!ev) { toast("Activité introuvable."); closeModal(); return; }

  try { window.tel && tel.action("share_event", { eventId: id }); } catch (e) {}

  // ⚠️ Refus AVANT la mutation locale — cf. `mePublish` (app-08).
  if (typeof publicationRefuseeFautePassion === "function"
      && publicationRefuseeFautePassion(passionDeRepartage(ev.passion))) {
    if (btn) { btn.disabled = false; btn.textContent = "Republier dans mon fil"; }
    closeModal();
    return;
  }
  const authorName = await _nomAuteurActivite();
  const newPost = _postActiviteAuFil(ev, authorName, "post_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9));

  if (!state.userPosts) state.userPosts = [];
  state.userPosts.push(newPost);
  saveState();

  closeModal();
  setTimeout(() => { goTo("feed"); setTimeout(() => renderFeed(), 100); }, 100);
  toast("Activité partagée dans ton fil.");

  if (typeof supa !== "undefined" && supa) {
    try {
      const syncPromise = supaPublishPostWithRetry(newPost);
      const timeout = new Promise(resolve => setTimeout(() => resolve(false), 5000));
      const ok = await Promise.race([syncPromise, timeout]);
      if (!ok) console.warn("⚠️ [SHARE-EVENT] Sync timeout — partagé localement uniquement");
    } catch (e) {
      console.warn("⚠️ [SHARE-EVENT] Erreur sync:", e.message);
    }
  }
}

async function _nomAuteurActivite() {
  const prof = currentProfile();
  const g = state.user.general || {};
  let authorName = g.username || (prof && prof.name) || "Moi";
  if (!g.username && typeof supa !== "undefined" && supa && MY_UID) {
    try {
      const { data } = await supa.from("profiles").select("username").eq("id", MY_UID).maybeSingle();
      if (data && data.username) { state.user.general.username = data.username; authorName = data.username; }
    } catch (e) {}
  }
  return authorName;
}

// La publication « carte d'activité » du fil — UNE seule fabrique, pour le
// partage manuel (`shareEventInFeed`) comme pour la publication automatique à
// la création (`publierActiviteAuFil`).
// Texte stocké EN CLAIR : renderPostHTML l'échappe une fois (pas de double
// échappement).
function _postActiviteAuFil(ev, authorName, postId) {
  const prof = currentProfile();
  const g = state.user.general || {};
  const passion = passionById(ev.passion) || { label: ev.passion || "", emoji: "📍" };
  const d = fmtEventDate(ev.date);
  const dateStr = d.day + " " + d.month + (d.time ? " · " + d.time : "");
  return {
    id: postId,
    type: "text",
    authorId: MY_UID,
    authorName: authorName,
    authorEmoji: (prof && prof.emoji) || g.emoji || "✨",
    authorColor: (prof && prof.color) || g.color || "#8b5cf6",
    text: `📍 A partagé une activité\n\n${ev.title}\n${passion.emoji} ${passion.label}${ev.city ? " · " + ev.city : ""} · ${dateStr}`,
    passion: passionDeRepartage(ev.passion),   // cf. `sharePostInFeed` (app-03)
    mood: "irl",
    createdAt: Date.now(),
    timestamp: Date.now(),
    likes: 0,
    comments: [],
    sharedReelData: {
      kind: "event",
      id: ev.id,
      title: ev.title || "Événement",
      city: ev.city || "",
      venue: ev.venue || "",
      date: ev.date || null,
      passion: ev.passion || null,
      // Description, pour la carte du fil tant que l'activité n'est pas chargée.
      desc: String(ev.desc || "").slice(0, 280),
      // Photo de l'activité, pour la carte du fil (jamais de base64 en base).
      coverUrl: /^https?:/.test(String(ev.coverUrl || "")) ? ev.coverUrl : "",
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// UNE ACTIVITÉ CRÉÉE APPARAÎT DANS LE FIL (2026-10-23)
//
// Signalé le jour même : Jerem crée « Via ferrata » (ligne `events` présente,
// statut actif), et rien n'arrive dans le fil — ni chez lui, ni chez ceux qui
// le suivent. Créer une activité n'écrivait QUE dans `events` ; la seule carte
// du fil était celle du bouton « Partager dans mon feed » de la fiche, que
// personne ne va chercher sur sa propre activité.
// Désormais la création publie la carte, sans geste de plus.
// ⚠️ IDENTIFIANT DÉTERMINISTE `post_ev_<idActivité>` : c'est lui qui empêche le
// doublon (la clé primaire refuse une seconde ligne), entre la création et le
// rattrapage, et entre deux appareils du même compte.
// ⚠️ UNE carte par création, même récurrente : les occurrences suivantes ne
// publient rien (six cartes d'un coup noieraient le fil).
// ⚠️ SILENCIEUSE : ni `closeModal`, ni `goTo` — la proposition d'invitation est
// à l'écran juste après la création, et `openModal` n'empile pas.
// Coupures : `localStorage.passio_activite_au_fil_v1 = "0"` ou
// `window.PASSIO_ACTIVITE_AU_FIL = false`.
// ═══════════════════════════════════════════════════════════════════════════
var ACTIVITE_AU_FIL_FENETRE_MS = 7 * 86400000;

function _activiteAuFilActive() {
  try {
    if (window.PASSIO_ACTIVITE_AU_FIL === false) return false;
    if (localStorage.getItem("passio_activite_au_fil_v1") === "0") return false;
  } catch (e) {}
  return true;
}

function _postIdActiviteAuFil(evId) { return "post_ev_" + evId; }

// Une carte de cette activité existe-t-elle déjà dans ce que l'appareil connaît ?
function _activiteDejaAuFil(evId) {
  const autoId = _postIdActiviteAuFil(evId);
  const listes = [state.userPosts, state.supabasePosts, window._feedExtraPosts];
  return listes.some(l => Array.isArray(l) && l.some(p => p && (p.id === autoId
    || (p.authorId === MY_UID && p.sharedReelData && p.sharedReelData.kind === "event" && p.sharedReelData.id === evId))));
}

// ── « Publier aussi dans le fil » : un CHOIX, plus un automatisme (2026-11-23) ──
// Demande de Benjamin : une invitation envoyée depuis une conversation partait
// aussi en carte dans le fil Découvrir. Le formulaire porte une case (`#evAuFil`),
// cochée pour une création ordinaire (comportement d'avant), DÉCOCHÉE quand on
// invite depuis une conversation. Une activité refusée au fil est mémorisée dans
// `state.user.activitesHorsFil` (synchronisé avec l'état du compte, donc vu par
// ses autres appareils) : ni la création ni le rattrapage ne la publient.
// Sans la case (ancien formulaire, coupure), le défaut reste « au fil ».
var ACTIVITES_HORS_FIL_MAX = 200;
function _lireChoixAuFil() {
  if (_lireVisibilite() === "privee") return false;
  const c = document.getElementById("evAuFil");
  return c ? !!c.checked : true;
}

// ── Activité PRIVÉE (2026-11-26) ────────────────────────────────────────────
// Demande de Benjamin : « une invitation ciblée et privée ». Le formulaire de
// création porte un choix Publique / Privée (`input[name=evVisibilite]`).
// Privée : `events.visibilite = 'privee'`, et la BASE (RLS,
// `migration_activites_privees_2026-11-26.sql`) ne la montre qu'à
// l'organisation, aux invités (`event_invites`, écrits par
// `supaInviterActivite` à chaque invitation) et aux inscrits. Jamais de carte
// au fil. Défaut : Publique ; Privée quand on invite depuis une conversation.
function _lireVisibilite() {
  const c = document.querySelector('input[name="evVisibilite"]:checked');
  return c && c.value === "privee" ? "privee" : "publique";
}
function majChoixVisibilite() {
  const fil = document.querySelector("#modalContent .ev-au-fil");
  if (fil) fil.hidden = _lireVisibilite() === "privee";
}
function poserChoixVisibilite(valeur) {
  const r = document.getElementById(valeur === "privee" ? "evVisPrivee" : "evVisPublique");
  if (r) r.checked = true;
  majChoixVisibilite();
}
function activiteEstPrivee(ev) { return !!(ev && ev.visibilite === "privee"); }

// Une activité rendue PRIVÉE après coup (2026-11-27) : sa carte du fil
// (`post_ev_<id>`, publiée par moi) passe par le même chemin qu'une suppression
// de publication (pierre tombale, quatre tableaux, file serveur) — jamais un
// simple filtre d'affichage, qui la laisserait revenir au prochain chargement.
function retirerCarteActiviteDuFil(evId) {
  if (!evId) return false;
  marquerActiviteHorsFil(evId);
  var postId = _postIdActiviteAuFil(evId);
  var post = (typeof findPostAnywhere === "function") ? findPostAnywhere(postId) : null;
  if (!post || typeof _estMonPost !== "function" || !_estMonPost(post)) return false;
  var chemins = (typeof _cheminsMediaPost === "function") ? _cheminsMediaPost(post) : [];
  marquerPostSupprime(postId);
  purgerPostsSupprimes();
  saveState();
  if (typeof _enqueuePostDelete === "function") _enqueuePostDelete(postId, chemins);
  try { if (typeof renderFeed === "function") renderFeed(); } catch (e) {}
  return true;
}

// Une activité RÉCURRENTE est une série de vraies activités (`seriesId`
// partagé, chacune sa ligne `events`). Inviter à l'une d'une série privée,
// c'est ouvrir TOUTES les dates que j'organise dans cette série : sans cela,
// l'invité ne voyait que la première (2026-11-26). Rend le verdict de la
// date INVITÉE seule : une autre date de la série restée locale (publication
// échouée, la clé étrangère refuse son invitation) ne doit pas faire tomber
// l'invitation elle-même — elle est notée au journal.
function _idsSerieActivite(ev) {
  var ids = [ev.id];
  if (!ev.seriesId) return ids;
  try {
    (state.userEvents || []).forEach(function (o) {
      if (o && o.id && o.seriesId === ev.seriesId && ids.indexOf(o.id) === -1
          && activiteEstPrivee(o) && (o.organizerId || o.authorId || MY_UID) === MY_UID) ids.push(o.id);
    });
  } catch (e) {}
  return ids.slice(0, 30);
}
function inviterSerieActivite(ev, userIds) {
  if (typeof supaInviterActivite !== "function") return Promise.resolve(false);
  var autres = _idsSerieActivite(ev).filter(function (id) { return id !== ev.id; });
  return supaInviterActivite(ev.id, userIds).then(function (ok) {
    if (ok) autres.forEach(function (id) {
      supaInviterActivite(id, userIds).then(function (o) {
        if (!o) { try { diagLog("invitation série privée refusée " + id); } catch (e) {} }
      });
    });
    return ok;
  });
}
function marquerActiviteHorsFil(evId) {
  if (!evId || !state.user) return;
  const l = Array.isArray(state.user.activitesHorsFil) ? state.user.activitesHorsFil : [];
  if (l.indexOf(evId) === -1) l.push(evId);
  state.user.activitesHorsFil = l.slice(-ACTIVITES_HORS_FIL_MAX);
  saveState();
}
function _activiteHorsFil(evId) {
  const l = state.user && state.user.activitesHorsFil;
  return Array.isArray(l) && l.indexOf(evId) > -1;
}

async function publierActiviteAuFil(ev) {
  if (!ev || !ev.id || !_activiteAuFilActive()) return false;
  if (activiteEstPrivee(ev)) return false;
  if (_activiteHorsFil(ev.id)) return false;
  if (!window._supaReal || typeof supaPublishPostWithRetry !== "function") return false;
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return false;
  const postId = _postIdActiviteAuFil(ev.id);
  // Supprimée par son auteur : elle ne revient jamais.
  if (typeof postSupprime === "function" && postSupprime(postId)) return false;
  if (_activiteDejaAuFil(ev.id)) return false;
  // Pas de toast ici : la passion de l'activité est déjà canonique (vérifiée
  // par `submitEvent`) ; un état qui ne l'est pas ne publie rien, en silence.
  if (!estPassionCanonique(passionDeRepartage(ev.passion))) return false;
  const newPost = _postActiviteAuFil(ev, await _nomAuteurActivite(), postId);
  if (_activiteDejaAuFil(ev.id)) return false;   // l'attente du nom a pu croiser un autre appel
  if (!state.userPosts) state.userPosts = [];
  state.userPosts.push(newPost);
  saveState();
  try {
    const feed = document.getElementById("screen-feed");
    if (feed && feed.classList.contains("active") && typeof renderFeed === "function") renderFeed();
  } catch (e) {}
  try { if (window.tel && tel.action) tel.action("activite_au_fil", { v: 1 }); } catch (e) {}
  try { return !!(await supaPublishPostWithRetry(newPost)); }
  catch (e) { console.warn("⚠️ [ACTIVITE-FIL] publication :", e && e.message); return false; }
}

// RATTRAPAGE : les activités créées avant ce correctif (ou dont la carte n'a
// pas pu partir) reçoivent leur carte à la prochaine ouverture de l'app par
// leur organisateur. Seulement les MIENNES, À VENIR, actives, créées depuis
// moins de 7 jours — jamais une vague de cartes sur un vieux compte.
// ⚠️ On demande au SERVEUR si une carte existe déjà (partage manuel compris :
// les deux portent `"id":"<activité>"` dans `shared_data`, colonne TEXTE) — le
// fil local ne porte que 60 publications.
// Une lecture en échec ne publie RIEN.
async function rattraperActivitesAuFil(events) {
  if (!_activiteAuFilActive() || !Array.isArray(events)) return 0;
  if (!window._supaReal || typeof supa === "undefined" || !supa) return 0;
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return 0;
  const maintenant = Date.now();
  // ⚠️ UNE SÉRIE SE JUGE EN ENTIER, AVANT TOUT AUTRE FILTRE (2026-11-27). La liste
  // arrive triée `created_at` décroissant : « la première rencontrée » d'une série
  // était donc sa DERNIÈRE date, alors que la carte de création est portée par la
  // PREMIÈRE (`post_ev_<première date>`). Ni la carte locale ni la question au
  // serveur — posées sur l'identifiant de cette dernière date — ne la trouvaient :
  // une SECONDE carte partait chez les abonnés à l'ouverture suivante, pour toute
  // série publique. On désigne donc d'abord la date qui porte la carte (la plus
  // tôt de la série, copies de création comprises), elle seule peut être
  // candidate, et une série dont une date quelconque a déjà sa carte ne reçoit rien.
  const porteuse = new Map();
  const serieAuFil = new Set();
  events.concat(state.userEvents || []).forEach(ev => {
    if (!ev || !ev.id || !ev.seriesId) return;
    if (_activiteDejaAuFil(ev.id)) serieAuFil.add(ev.seriesId);
    const p = porteuse.get(ev.seriesId);
    if (!p || Number(ev.date) < Number(p.date)) porteuse.set(ev.seriesId, ev);
  });
  const candidates = events.filter(ev => {
    if (!ev || !ev.id || ev.fromSupabase !== true) return false;
    if (ev.seriesId && (serieAuFil.has(ev.seriesId) || porteuse.get(ev.seriesId).id !== ev.id)) return false;
    if (_activiteHorsFil(ev.id)) return false;
    if ((ev.organizerId || ev.authorId) !== MY_UID || ev.authorId !== MY_UID) return false;
    if ((ev.status || "active") !== "active") return false;
    if (!(Number(ev.date) > maintenant)) return false;
    if (!(Number(ev.createdAt) > maintenant - ACTIVITE_AU_FIL_FENETRE_MS)) return false;
    return !_activiteDejaAuFil(ev.id);
  });
  let publiees = 0;
  for (const ev of candidates.slice(0, 3)) {
    try {
      const { data, error } = await supa.from("posts").select("id")
        .eq("author_id", MY_UID)
        .like("shared_data", '%"id":"' + ev.id + '"%')
        .limit(1);
      if (error || !Array.isArray(data) || data.length) continue;
      if (await publierActiviteAuFil(ev)) publiees++;
    } catch (e) { console.warn("⚠️ [ACTIVITE-FIL] rattrapage :", e && e.message); }
  }
  return publiees;
}

// ════════════════════════════════════════════════════════════════════════
// COMMENTAIRES D'ÉVÉNEMENTS IRL (cross-compte via table event_comments).
// Cache mémoire par événement pour un rendu optimiste sans flash de chargement.
// ════════════════════════════════════════════════════════════════════════
// ⚠️ UNE seule référence : le MÊME objet que window._eventCommentsCache (lu par
// _findCommentThread app-04, les previews de cartes et la démo). Avant, cette var
// était un objet DISTINCT de window.* : les previews bulk chargées dans window
// restaient invisibles pour _renderEventComments (qui lit la var), et
// addEventComment réassignait window = var en JETANT les previews des autres
// événements.
var _eventCommentsCache = (window._eventCommentsCache = window._eventCommentsCache || {});
var EVENT_COMMENTS_LS_KEY = "passio_event_comments_v1";

// Cache localStorage best-effort (échec quota toléré) : les commentaires
// d'événements ne vivaient qu'en RAM → cartes vides au reload jusqu'à la réponse
// serveur, rien hors-ligne (P1 du rapport 2026-07-02). Le serveur reste la source
// de vérité (_setEventComments écrase au chargement) ; les commentaires de démo
// (_demo) sont exclus pour que les événements seed restent re-seedés.
function _persistEventComments() {
  clearTimeout(window._evCmtPersistT);
  window._evCmtPersistT = setTimeout(function () {
    try {
      var out = {};
      Object.keys(_eventCommentsCache).forEach(function (id) {
        var arr = (_eventCommentsCache[id] || []).filter(function (c) { return c && !c._demo; }).slice(-30);
        if (arr.length) out[id] = arr;
      });
      localStorage.setItem(EVENT_COMMENTS_LS_KEY, JSON.stringify({ comments: out, counts: window._eventCommentCounts || {} }));
    } catch (e) {}
  }, 400);
}
(function _hydrateEventCommentsFromLS() {
  try {
    var data = JSON.parse(localStorage.getItem(EVENT_COMMENTS_LS_KEY) || "null");
    if (!data) return;
    Object.keys(data.comments || {}).forEach(function (id) {
      if (!(_eventCommentsCache[id] || []).length)
        _eventCommentsCache[id] = (data.comments[id] || []).map(_normalizeThreadComment);
    });
    window._eventCommentCounts = window._eventCommentCounts || {};
    Object.keys(data.counts || {}).forEach(function (id) {
      if (window._eventCommentCounts[id] == null) window._eventCommentCounts[id] = data.counts[id];
    });
  } catch (e) {}
})();

// Applique la liste serveur EN PLACE (les références déjà distribuées — le
// thread.comments de _findCommentThread — restent valides), en conservant les
// commentaires optimistes locaux (ec_local_) pas encore renvoyés, puis persiste.
function _setEventComments(eventId, serverList) {
  var arr = _eventCommentsCache[eventId] = _eventCommentsCache[eventId] || [];
  var localOnly = arr.filter(function (lc) {
    return String(lc.id).indexOf("ec_local_") === 0
      && !(serverList || []).some(function (s) { return s.text === lc.text && Math.abs((s.at || 0) - (lc.at || 0)) < 60000; });
  });
  var merged = (serverList || []).concat(localOnly).map(_normalizeThreadComment);
  arr.length = 0;
  Array.prototype.push.apply(arr, merged);
  _persistEventComments();
  return arr;
}

// `opts.epingle === false` : ne pas relire l'épingle (un rechargement déclenché
// par le temps réel : le direct la tient déjà — RV-38, contre-revue du delta P3-B).
// ⚠️ LA FEUILLE N'EST LA CIBLE QUE SI ELLE EST OUVERTE (2026-11-27, sujet 132).
// `closeModal` retire seulement la classe `active` : #cmtThreadList et
// #cmtThreadInput restent dans le DOM. Les choisir sur leur seul data-thread
// laissait la fiche de la même activité sur « Chargement… », et l'envoi lisait le
// champ PÉRIMÉ (vide) de la feuille fermée → retour muet, pour toute activité.
// Rend la feuille si elle est ouverte sur CETTE activité, sinon null.
function _feuilleCmtEvtOuverte(eventId) {
  var bd = document.getElementById("modalBackdrop");
  var sheet = document.getElementById("cmtThreadList");
  if (!bd || !bd.classList.contains("active") || !sheet) return null;
  return sheet.getAttribute("data-thread") === String(eventId) ? sheet : null;
}

async function _loadEventComments(eventId, opts) {
  // Cible : la page détail (#eventCommentsList) OU la feuille inline ouverte depuis
  // une carte (#cmtThreadList). Sans ce 2ᵉ cas, commenter un événement depuis sa
  // carte n'affichait jamais les commentaires distants (early-return → "Chargement…").
  var box = _feuilleCmtEvtOuverte(eventId) || document.getElementById("eventCommentsList");
  if (!box) return;
  // ⚠️ UNE ACTIVITÉ D'EXEMPLE N'A RIEN EN BASE (2026-11-27, sujet 200) : la lecture
  // rendait [] et `_setEventComments` effaçait en place ses commentaires de
  // démonstration — la fiche disait « Aucun commentaire », la carte « 2 ». Même
  // garde que la liste, qui ne relit que les activités réelles.
  var _evCmt = _findCanonicalEvent(eventId);
  if (_evCmt && !_evCmt.fromSupabase && _estActiviteExemple(_evCmt)) {
    _renderEventComments(eventId);
    return true;
  }
  var list = [];
  if (typeof supaLoadEventComments === "function" && window._supaReal) {
    try { list = await supaLoadEventComments(eventId); } catch (e) { list = null; }
    // ⚠️ UNE LECTURE EN ÉCHEC N'EST PAS UNE DISCUSSION VIDE (2026-11-09) : on
    // garde ce que l'écran montre, on ne date pas la lecture, et l'appelant le
    // sait (`false`) — la relecture de repli du sujet `fil:` garde alors sa
    // cadence vive au lieu de croire la discussion calme.
    if (list === null) {
      try { diagLog("commentaires_activite : lecture impossible, liste conservée"); } catch (_e) {}
      // Peindre ce qu'on tient (cache, optimistes) : jamais « Chargement… » pour toujours.
      _renderEventComments(eventId);
      return false;
    }
    // L'instant de la dernière lecture RÉUSSIE : le sujet `fil:<id>` (app-08)
    // n'en refait pas une si celle-ci finit après son abonnement.
    window._eventCommentsLuA = window._eventCommentsLuA || {};
    window._eventCommentsLuA[eventId] = Date.now();
  }
  // Vérité serveur appliquée EN PLACE + optimistes locaux conservés + persistance.
  _setEventComments(eventId, list);
  _renderEventComments(eventId);
  // Interactions cross-compte (likes + réponses + emojis) via comment_interactions :
  // hydrate puis re-render avec le renderer riche unifié.
  if (typeof hydrateCommentInteractions === "function") {
    // `id` : le FIL (l'activité) — sans lui, aucune épingle n'est décidée (RV-38).
    hydrateCommentInteractions({ id: eventId, comments: _eventCommentsCache[eventId] }, opts).then(function(){ _persistEventComments(); _renderEventComments(eventId); });
  }
  return true;
}

// Aligne un commentaire IRL/CDV (author/at) sur la forme « post » attendue par le
// renderer unifié _renderCommentsList (authorName/createdAt + champs d'interaction).
function _normalizeThreadComment(c) {
  if (!c) return c;
  if (!c.authorName && c.author) c.authorName = c.author;
  if (c.createdAt == null && c.at != null) c.createdAt = c.at;
  if (c.at == null && c.createdAt != null) c.at = c.createdAt;
  if (!Array.isArray(c.replies)) c.replies = [];
  if (c.likes == null) c.likes = 0;
  if (!Array.isArray(c.likedBy)) c.likedBy = [];
  return c;
}

function setEventCommentSort(mode) {
  window._eventCommentSort = mode;
  var id = window._openEventDetailId;
  if (id) _renderEventComments(id);
}

function _renderEventComments(eventId) {
  // La feuille inline (#cmtThreadList) est prioritaire quand elle est ouverte : la
  // page détail (#eventDetailPage) reste dans le DOM en display:none après
  // fermeture, donc #eventCommentsList existe encore mais est caché → écrire
  // dedans plutôt que dans la feuille au 1er plan serait invisible.
  var box = _feuilleCmtEvtOuverte(eventId) || document.getElementById("eventCommentsList");
  if (!box) return;
  var list = (_eventCommentsCache[eventId] || []).map(_normalizeThreadComment);
  if (!list.length) {
    box.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:4px 0;">Aucun commentaire — lance la conversation !</div>';
    return;
  }
  var sortMode = window._eventCommentSort || "recent";
  var sorted = sortComments(list, sortMode);
  // LOT-48 (IRL-C67) : la liste unifiée porte déjà son tri (« Pertinents /
  // Récents ») ; la barre « Récents / Aimés » faisait deux tris l'un sous l'autre.
  var bar = "";
  // Renderer unifié : like / répondre / emoji / GIF / menu ⋯, comme le fil.
  box.innerHTML = bar + _renderCommentsList(sorted, eventId);
  if (typeof _lierGestesCommentaires === "function") _lierGestesCommentaires(box);
}

async function addEventComment(eventId) {
  // ⚠️ PORTE INVITÉ (2026-11-27, sujet 153) : le composeur de la FICHE appelle
  // directement ici, sans passer par `submitCommentSheet` qui la portait. Un
  // visiteur voyait son commentaire « publié », persisté, jamais en base. Posée
  // AVANT de lire le champ : le texte y reste. Inerte (true) hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("commenter")) return;
  // Feuille inline prioritaire QUAND ELLE EST OUVERTE sur cette activité (sujet
  // 132) : fermée, son champ reste dans le DOM et serait lu à tort.
  var inp = _feuilleCmtEvtOuverte(eventId)
    ? document.getElementById("cmtThreadInput")
    : document.getElementById("eventCommentInput");
  if (!inp) return;
  var text = inp.value.trim();
  if (!text) return;
  if (contientInterdit(text)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }
  // Sujet 199 : un exemple n'a pas de discussion en base — le texte RESTE dans le champ.
  if (_interactionExempleRefusee(eventId)) return;
  inp.value = "";
  return _envoyerCommentaireActivite(eventId, text, inp);
}

// Le chemin commun d'un commentaire d'activité — texte (`addEventComment`) ou GIF
// (`_postGifComment`, emoji-misc.js). Le GIF avait sa copie à lui, qui ne lisait
// pas le verdict (fantôme sur refus, doublon à la relecture) et ne notifiait
// jamais l'organisation (2026-11-27, sujet 151). `opts.gif` : pas de texte à
// rendre au champ, messages propres au GIF. Rend true si le commentaire tient.
async function _envoyerCommentaireActivite(eventId, text, inp, opts) {
  opts = opts || {};
  var ev = allEvents().find(function (e) { return e.id === eventId; });
  var name = (state.user.general && state.user.general.username) || state.user.name || "Moi";
  var myId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var optimistic = _normalizeThreadComment({ id: "ec_local_" + Date.now(), authorId: myId, author: name, authorName: name, text: text, at: Date.now(), createdAt: Date.now() });
  (_eventCommentsCache[eventId] = _eventCommentsCache[eventId] || []).push(optimistic);
  _persistEventComments();
  _renderEventComments(eventId);
  // Met à jour le compteur 💬 de la carte (optimiste) sans attendre un re-render.
  try {
    window._eventCommentCounts = window._eventCommentCounts || {};
    window._eventCommentCounts[eventId] = (window._eventCommentCounts[eventId] || 0) + 1;
    var _badge = document.querySelector('[data-evc="' + CSS.escape(String(eventId)) + '"]');
    if (_badge) peindreCommentairesPost(_badge, _eventCmtBadge(eventId));
  } catch (e) {}
  // Rafraîchit l'aperçu inline des commentaires sur la carte de l'événement.
  if (typeof _patchEventCommentsInline === "function") { try { _patchEventCommentsInline(eventId); } catch(e) {} }
  if (typeof supaAddEventComment === "function" && window._supaReal) {
    try {
      var realId = await supaAddEventComment(eventId, text);
      if (realId) { optimistic.id = realId; _persistEventComments(); }
      // ⚠️ ÉCHEC = ON LE DIT ET ON REND LE TEXTE (ETAT-09, audit du 2026-11-10).
      // L'échec était muet : le commentaire restait affiché sous un identifiant
      // local, persisté, vu de son seul auteur, pour toujours. Pour un COMPTE, il
      // est retiré et le texte revient dans le champ ; un visiteur n'a rien en
      // base, sa copie locale reste comme avant.
      else if (typeof _compteAuthReel === "function" && _compteAuthReel()) {
        _retirerCommentaireEvtNonEnvoye(eventId, optimistic, opts.gif ? null : text, inp,
          opts.gif ? "GIF non envoyé — réessaie" : null);
        return false;
      }
      // Notifier l'organisateur (interaction cross-compte sur SON événement).
      // Sur un commentaire ÉCRIT seulement (SRV-02 : la base exige la ligne réelle).
      if (realId && ev && ev.organizerId && ev.organizerId !== myId && typeof supaInsertNotif === "function") {
        supaInsertNotif(ev.organizerId, "event_comment", eventId, "a commenté ton événement");
      }
    } catch (e) {}
  }
  if (opts.gif) toast("GIF ajouté en commentaire 🎬");
  return true;
}

// Un GIF en commentaire d'activité (appelé par `_postGifComment`, emoji-misc.js).
function _gifCommentaireActivite(eventId, gifUrl) {
  if (window.requireAuthentication && !requireAuthentication("commenter")) return false;
  if (!gifUrl) return false;
  if (_interactionExempleRefusee(eventId)) return false;   // sujet 199
  _envoyerCommentaireActivite(eventId, String(gifUrl), null, { gif: true });
  return false;
}

// Retire le commentaire optimiste qu'un refus serveur a laissé sans ligne, et rend
// le texte à la personne : rien n'a été publié, l'écran ne doit pas le prétendre.
// `text` nul (un GIF) : rien à rendre au champ ; `message` remplace le toast.
function _retirerCommentaireEvtNonEnvoye(eventId, optimistic, text, inp, message) {
  var liste = _eventCommentsCache[eventId] || [];
  var i = liste.indexOf(optimistic);
  if (i >= 0) liste.splice(i, 1);
  _persistEventComments();
  try {
    if (window._eventCommentCounts && window._eventCommentCounts[eventId] > 0) window._eventCommentCounts[eventId]--;
    var badge = document.querySelector('[data-evc="' + CSS.escape(String(eventId)) + '"]');
    if (badge) peindreCommentairesPost(badge, _eventCmtBadge(eventId));
  } catch (e) {}
  try { _renderEventComments(eventId); } catch (e) {}
  if (typeof _patchEventCommentsInline === "function") { try { _patchEventCommentsInline(eventId); } catch (e) {} }
  if (text == null) { toast(message || "Commentaire non envoyé — réessaie", "warning"); return; }
  // Le champ VISIBLE (sujet 132) : la feuille ouverte sur cette activité, sinon la fiche.
  var champ = (_feuilleCmtEvtOuverte(eventId) ? document.getElementById("cmtThreadInput") : document.getElementById("eventCommentInput")) || inp;
  if (champ && !champ.value) champ.value = text;
  toast(message || "Commentaire non envoyé — ton texte est resté dans le champ");
}

function previewEventCover(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    const img = document.getElementById("evCoverPreviewImg");
    const placeholder = document.getElementById("evCoverPreviewPlaceholder");
    const removeBtn = document.getElementById("evCoverRemoveBtn");
    const dataInput = document.getElementById("evCoverData");
    if (img) { img.src = dataUrl; img.style.display = "block"; }
    if (placeholder) placeholder.style.display = "none";
    if (removeBtn) removeBtn.style.display = "block";
    if (dataInput) dataInput.value = dataUrl;
  };
  reader.readAsDataURL(file);
}

function removeEventCover() {
  const img = document.getElementById("evCoverPreviewImg");
  const placeholder = document.getElementById("evCoverPreviewPlaceholder");
  const removeBtn = document.getElementById("evCoverRemoveBtn");
  const dataInput = document.getElementById("evCoverData");
  const fileInput = document.getElementById("evCoverFile");
  if (img) { img.src = ""; img.style.display = "none"; }
  if (placeholder) placeholder.style.display = "block";
  if (removeBtn) removeBtn.style.display = "none";
  if (dataInput) dataInput.value = "";
  if (fileInput) fileInput.value = "";
}

