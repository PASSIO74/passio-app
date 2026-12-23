// ======== IRL ========
let irlFilters = new Set(); // Multi-select: vide par défaut pour afficher TOUS les événements
let irlPassionFilters = new Set(); // Multi-select des profils
let irlDistanceFilter = "";
let irlTimeFilter = ""; // Filtre d'heure (format: "HH:MM")
let irlUserLocation = null; // Position actuelle de l'utilisateur { lat, lng }
let irlUserLocationError = false; // Erreur d'obtention de position
let irlSelectedCity = null; // Ville sélectionnée pour chercher des événements (null = ta position)
let irlSort = "soon";                     // "soon" | "near" | "popular"
let irlSearchQuery = "";                  // recherche texte (titre/ville/lieu/desc)
let irlShowPast = false;                  // événements terminés (plus d'onglet : filtre interne)

// ⚠️ NE PLUS pré-cocher les passions de l'utilisateur au premier rendu.
// Avant (jusqu'au 2026-07-21) : un compte avec UN profil « musique » voyait
// irlPassionFilters = {musique} ET une barre de passions ne contenant QUE ses
// propres passions → 31 des 35 événements à venir étaient masqués, sans aucun
// moyen de le savoir ni de les afficher (aucune tuile à cocher pour les autres
// passions, et le compteur de filtres excluait volontairement les passions).
// Défaut = AUCUN filtre = tout est visible ; les passions de l'utilisateur sont
// simplement remontées en tête de la barre.
// (fonction supprimée : plus aucun appelant, le défaut est « aucun filtre »)

// ===== Cycle de vie d'un événement (début / fin / annulation) =====
// Durée par défaut d'un événement sans fin explicite. Sans cette notion, un
// événement disparaissait de l'écran à la SECONDE où il commençait : impossible
// de retrouver l'adresse du truc auquel on se rend. (Colonne end_at, 2026-07-21.)
const IRL_DEFAULT_DURATION_MS = 2 * 3600000;

function _eventEndAt(ev) {
  if (!ev) return 0;
  if (typeof ev.endAt === "number" && ev.endAt > ev.date) return ev.endAt;
  if (ev.durationH) return ev.date + Math.round(parseFloat(ev.durationH) * 3600000);
  return ev.date + IRL_DEFAULT_DURATION_MS;
}

// ===== RSVP en 3 états + liste d'attente + check-in =====
// Un booléen « inscrit / pas inscrit » ment : beaucoup de gens sont intéressés
// sans être sûrs. Trois états honnêtes (going / maybe / declined) + une file
// d'attente quand c'est complet (cf. Partiful, Luma, Eventbrite).
const RSVP_LABELS = {
  going:    { label: "Je participe",    short: "✓ Je participe" },  // LOT-3 (PCS-C06) : un seul mot pour le geste, partout
  maybe:    { label: "Peut-être",       short: "Peut-être" },
  declined: { label: "Je ne peux pas",  short: "Je ne peux pas" },
  waitlist: {
    label: "Liste d'attente", short: "En attente",
    detail: "Si une place se libère et que c’est ton tour, tu recevras une notification. L’organisateur devra ensuite confirmer ta participation.",
    detailOrganisation: "Si une place se libère, la première personne en attente reçoit une notification. Tu dois ensuite confirmer sa participation.",
  },
};

// Mon état pour un événement. `state.user.eventRsvp` est la mémoire locale ;
// `joinedEvents` reste maintenu pour toute la compatibilité existante.
var _prochaineSortieAccueil = null;

function signalerChangementSortie() {
  if (document.hidden || !document.querySelector("#screen-irl.active")) return;
  const lecture = _prochaineSortieAccueil;
  if (lecture?.enCours && lecture.compte === MY_UID && lecture.etat === state) {
    // La réponse en vol peut précéder l'annulation ; relire une fois à sa fin.
    lecture.changement = true;
    return;
  }
  actualiserProchaineSortie(true);
}

async function actualiserProchaineSortie(force) {
  const carte = document.getElementById("prochaineSortie");
  if (!carte) return;
  const compte = typeof MY_UID === "string" ? MY_UID : "";
  const precedente = _prochaineSortieAccueil;
  const eligible = window._supaReal && typeof _compteAuthReel === "function" && _compteAuthReel();
  if (!eligible || precedente?.compte !== compte || precedente?.etat !== state) {
    carte.hidden = true;
    carte.onclick = null;
    clearTimeout(precedente?.expiration);
    _prochaineSortieAccueil = null;
  }
  if (!eligible || document.hidden || !document.querySelector("#screen-irl.active")) return;
  if (_prochaineSortieAccueil && (precedente.enCours || (!force && Date.now() < precedente.relireApres))) return;
  clearTimeout(precedente?.expiration);
  const historique = _prochaineSortieAccueil;
  const lecture = { compte, etat: state, enCours: true };
  _prochaineSortieAccueil = lecture;
  const actuelle = () => _prochaineSortieAccueil === lecture && MY_UID === compte && state === lecture.etat;
  try {
    const { sortie, demandesEnAttente } = await supaProchaineSortie(compte);
    if (!actuelle()) return;
    carte.hidden = !sortie;
    carte.onclick = null;
    if (!sortie) {
      delete carte.dataset.sortie;
      // La première validation n'émet pas de notification. Suivre uniquement
      // les demandes à venir, en réutilisant le délai de délestage du client.
      if (demandesEnAttente) {
        lecture.attenteDepuis = historique?.attenteDepuis ?? Date.now();
        const delai = Date.now() - lecture.attenteDepuis < 60000 ? 5000 : 30000;
        lecture.expiration = setTimeout(() => {
          if (actuelle()) actualiserProchaineSortie(true);
        }, delaiDeleste(delai));
      }
      return;
    }
    carte.dataset.sortie = sortie.id;
    const date = new Date(supaTs(sortie.date_at));
    carte.querySelector("strong").textContent = sortie.title;
    const heure = carte.querySelector("time");
    heure.dateTime = date.toISOString();
    heure.textContent = date.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    carte.disabled = false;
    carte.onclick = async function () {
      const memeCarte = () => MY_UID === compte && state === lecture.etat && !carte.hidden && carte.dataset.sortie === sortie.id;
      if (!memeCarte() || date.getTime() <= Date.now()) { actualiserProchaineSortie(true); return; }
      const hash = location.hash;
      carte.disabled = true;
      try {
        const [accord, sorties] = await Promise.all([
          supa.rpc("vient_a_activite", { p_event_id: sortie.id }),
          supaLoadEvents(null, sortie.id),
        ]);
        if (!memeCarte() || location.hash !== hash || !document.querySelector("#screen-irl.active")) return;
        if (accord.error || !sorties) throw new Error("lecture");
        if (accord.data !== true || !sorties.length || _eventIsCancelled(sorties[0]) || sorties[0].date <= Date.now()) {
          carte.hidden = true;
          actualiserProchaineSortie(true);
          toast("Cette sortie est indisponible.");
          return;
        }
        fusionnerEvenementsServeur(sorties);
        openEventDetails(sortie.id);
      } catch (e) {
        if (memeCarte()) toast("Impossible de charger la sortie. Réessaie dans un instant.");
      } finally {
        if (memeCarte()) carte.disabled = false;
      }
    };
    // Filet si la notification est perdue. Seule une carte présente est suivie.
    const delai = Math.min(delaiDeleste(45000), Math.max(0, date.getTime() - Date.now()));
    lecture.expiration = setTimeout(() => {
      if (!actuelle()) return;
      if (date.getTime() <= Date.now()) carte.hidden = true;
      actualiserProchaineSortie(true);
    }, delai);
  } catch (e) {
    if (actuelle()) {
      carte.hidden = true;
      carte.onclick = null;
      if (typeof diagLog === "function") diagLog("prochaine_sortie : lecture indisponible");
      lecture.attenteDepuis = historique?.attenteDepuis;
      lecture.delaiReprise = Math.min((historique?.delaiReprise || 15000) * 2, 240000);
      lecture.expiration = setTimeout(() => {
        if (actuelle()) actualiserProchaineSortie(true);
      }, delaiDeleste(lecture.delaiReprise));
    }
  } finally {
    lecture.enCours = false;
    lecture.relireApres = Date.now() + 60000;
    if (lecture.changement && actuelle()) actualiserProchaineSortie(true);
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) actualiserProchaineSortie(true);
});

// ⚠️ UNE VALEUR INCONNUE N'EST PAS UNE RÉPONSE (2026-11-27, sujet 211). Un état
// posé par une version plus récente (ou un état local abîmé) arrivait tel quel
// aux lecteurs de `RSVP_LABELS[état].short` : `renderIRL` levait, et Rencontrer
// s'affichait VIDE à chaque ouverture. Hors des quatre états connus, on retombe
// sur `joinedEvents`, comme si rien n'avait été répondu ici.
function myRsvp(eventId) {
  const m = (state.user.eventRsvp || {})[eventId];
  if (m && RSVP_LABELS[m]) return m;
  return (state.user.joinedEvents || []).includes(eventId) ? "going" : null;
}

// ── CE QUE MA RÉPONSE VAUT VRAIMENT (2026-11-27) ─────────────────────────────
// Un « je participe » est une DEMANDE tant que l'organisation ne l'a pas
// validée (`rencontres_prive.accords`, lu par `vient_a_activite`). La carte et
// le pied de la fiche disaient « Inscrit ✓ » / « ✓ Tu participes » dès le geste :
// la personne se croyait attendue alors que sa demande dormait. La validation se
// lit par `adresses_activites`, qui ne rend une ligne qu'à l'organisation et à
// qui VIENT (posée en `_accesPrive` par `supaLoadEvents` / `_majAdresseActivite`).
// Une activité locale (exemple, brouillon hors ligne) n'a pas d'organisation
// qui valide : « je participe » y vaut confirmation, comme avant.
// Rend "demande" | "confirmee" | "attente" | "maybe" | "declined" | null.
function _etatParticipationAffiche(ev) {
  if (!ev) return null;
  const r = myRsvp(ev.id);
  if (!r) return null;
  if (r === "waitlist") return "attente";
  if (r !== "going") return r;
  if (!ev.fromSupabase || _canManageEvent(ev)) return "confirmee";
  const src = _sortiePourParticipation(_findCanonicalEvent(ev.id) || ev) || ev;
  return src._accesPrive === true ? "confirmee" : "demande";
}
// Les MÊMES mots sur la carte de la liste et au pied de la fiche.
const LIBELLES_PARTICIPATION = {
  demande: "Demande envoyée",
  confirmee: "Participation confirmée",
  attente: "En liste d'attente",
};

function _setMyRsvpLocal(eventId, rsvp) {
  state.user.eventRsvp = state.user.eventRsvp || {};
  if (!rsvp) delete state.user.eventRsvp[eventId];
  else state.user.eventRsvp[eventId] = rsvp;
  // « Inscrit » (filtre + rappels) = je viens OU peut-être.
  const joined = rsvp === "going" || rsvp === "maybe";
  state.user.joinedEvents = (state.user.joinedEvents || []).filter(x => x !== eventId);
  if (joined) state.user.joinedEvents.push(eventId);
}

// ── NOMBRE D'INSCRITS : LA LISTE N'EST PLUS LE COMPTEUR (C-04, 2026-11-03) ──
// Depuis `migration_participants_visibilite_2026-11-03.sql`, la base ne rend à
// un compte la LISTE nominative d'une activité que s'il y a un lien : lui-même,
// l'organisation, les autres inscrits quand il est inscrit, et les personnes
// qu'il suit. Pour tout autre compte connecté, `ev.attendees` est donc PARTIEL
// — mais le NOMBRE reste public parmi les connectés, servi par la RPC
// `participants_compte` (`ev.counts`, posé par supaLoadEvents). On prend le
// plus grand des deux : la liste locale peut porter une inscription optimiste
// que le serveur n'a pas encore comptée, et le compteur serveur porte ceux
// qu'on ne voit pas. Base pas encore migrée (RPC absente) : `counts` est nul
// et la liste fait foi, exactement comme avant.
function _nbInscrits(ev, kind) {
  if (!ev) return 0;
  ev = _sortiePourParticipation(ev);
  const k = kind || "going";
  const liste = k === "going" ? ev.attendees : k === "maybe" ? ev.maybes
    : k === "waitlist" ? ev.waitlist : k === "checked_in" ? ev.checkedIn : null;
  const n = (liste || []).length;
  const c = ev.counts ? Number(ev.counts[k]) : 0;
  return Math.max(n, c > 0 ? c : 0);
}
// ── UNE DEMANDE N'EST PAS UNE PARTICIPATION (2026-11-30) ─────────────────────
// La base range une demande en attente en `rsvp = 'going'` (elle RÉSERVE une
// place : `event_attendees_capacite_gardee` la compte), et `participants_compte`
// la compte donc parmi les « going ». Signalé par Benjamin : demande envoyée,
// pas encore acceptée, et la fiche le montrait déjà dans « Participants (2 / 10) ».
// Les PLACES restent calculées sur `_nbInscrits` (la place est bien tenue) ; ce
// qui s'affiche sous le mot « participants » retire ce qu'on SAIT être en
// attente — et la seule chose sue avec certitude est MA propre demande
// (`_etatParticipationAffiche`). L'organisation garde le total, avec la mention
// « dont N en attente » (`demandesAValider`) : ce nombre est un cache d'une
// minute, le soustraire pourrait retirer quelqu'un qui est déjà parti. Un tiers
// ne peut pas savoir qui est validé (lecture réservée à l'organisation) : rien
// n'est inventé.
function _nbDemandesConnues(ev) {
  if (!ev) return 0;
  try {
    if (_etatParticipationAffiche(ev) !== "demande") return 0;
    // On ne retire que MA ligne, et seulement si elle est bien dans la liste :
    // un état local périmé (demande supprimée côté organisation, pas encore
    // relue) retirerait sinon un AUTRE participant (contre-revue du 2026-11-30).
    const src = _sortiePourParticipation(ev) || ev;
    return (src.attendees || []).some(a => a === MY_UID || a === "me") ? 1 : 0;
  }
  catch (e) { try { diagLog("participants : demande — " + (e && e.message)); } catch (_) {} }
  return 0;
}
// Depuis `migration_participants_confirmes_2026-11-30.sql`, la base rend aussi
// `counts.confirmes` (validés + organisation) : c'est LUI qui fait foi pour le
// mot « participants ». Un geste optimiste ne le touche pas — une inscription
// est une DEMANDE, elle ne confirme rien — sauf celui d'une participation déjà
// confirmée qui se retire (`_ajusterCompteInscrits`). Base pas migrée ou
// compteur illisible : l'ancien calcul (tous les « going », moins MA demande).
function _confirmesServeur(ev) {
  const src = ev ? (_sortiePourParticipation(ev) || ev) : null;
  const c = src && src.counts ? src.counts.confirmes : undefined;
  return typeof c === "number" && isFinite(c) && c >= 0 ? c : null;
}
function _nbParticipantsConfirmes(ev) {
  const c = _confirmesServeur(ev);
  if (c !== null) return Math.min(c, _nbInscrits(ev, "going"));
  return Math.max(0, _nbInscrits(ev, "going") - _nbDemandesConnues(ev));
}

// Un geste optimiste (je viens / je quitte) déplace aussi le compteur serveur
// mémorisé, sinon « quitter » laissait le nombre d'avant jusqu'au prochain
// chargement (le max ci-dessus ne sait pas descendre tout seul).
function _ajusterCompteInscrits(ev, kind, delta) {
  if (!ev || !ev.counts || !kind) return;
  const c = Number(ev.counts[kind]);
  if (!(c >= 0)) return;
  ev.counts[kind] = Math.max(0, c + delta);
}

// ── « INCONNU » N'EST PAS « ZÉRO » (2026-11-27, sujet 197) ───────────────────
// Sans compte, la base ne rend ni la liste ni le compteur (`participants_compte`
// et `event_attendees` sont fermés à `anon`, exprès) ; un compte dont les deux
// lectures ont échoué est dans le même cas. `_nbInscrits` rendait alors 0 : un
// visiteur lisait « 0 participant · 3 places restantes » et « sois le premier ! »
// sur une activité COMPLÈTE avec liste d'attente. On ne dit pas un nombre qu'on
// ne connaît pas.
function _inscritsInconnus(ev) {
  if (!ev) return false;
  const src = _sortiePourParticipation(ev) || ev;
  return src.fromSupabase === true && src._comptesLus === false && src._listesLues === false
    && !src.counts && !(src.attendees || []).length;
}
// Ce qu'on peut dire à la place du nombre : la capacité, et comment en savoir plus.
function _texteInscritsInconnus(ev) {
  const compte = typeof _compteAuthReel === "function" && _compteAuthReel();
  const suite = compte ? "participants indisponibles pour l'instant" : "connecte-toi pour voir qui vient";
  return ev && ev.maxAttendees ? ev.maxAttendees + " place" + (ev.maxAttendees > 1 ? "s" : "") + " au total · " + suite
    : suite.charAt(0).toUpperCase() + suite.slice(1);
}

// Places restantes (null = illimité). Seuls les « je viens » occupent une place.
function _eventSpotsLeft(ev) {
  if (!ev || !ev.maxAttendees) return null;
  return Math.max(0, ev.maxAttendees - _nbInscrits(ev, "going"));
}
function _eventIsFull(ev) { const s = _eventSpotsLeft(ev); return s !== null && s <= 0; }

// LOT-19 (IRL-C54) : la base a refusé « je viens » parce que l'activité est
// complète. Les compteurs sont relus (`supaLireParticipants`, seule source) ;
// si la lecture ne rend rien, le refus du serveur suffit à poser le plein.
async function _rafraichirApresComplet(ev) {
  if (!ev) return;
  try {
    if (typeof supaLireParticipants === "function") {
      const lu = await supaLireParticipants([ev.id], "rsvp_complet");
      const c = lu && lu.comptesLus && lu.countsByEvent ? lu.countsByEvent[ev.id] : null;
      if (c) ev.counts = Object.assign({}, ev.counts || {}, c);
    }
  } catch (e) { try { diagLog("rsvp complet : relecture — " + (e && e.message)); } catch (_) {} }
  if (ev.maxAttendees && !_eventIsFull(ev)) {
    ev.counts = Object.assign({}, ev.counts || {}, { going: Math.max(Number(ev.maxAttendees) || 0, Number((ev.counts || {}).going) || 0) });
  }
  try { _patchEventCardJoin(ev.id); } catch (e) {}
  try { _refreshEventDetailIfOpen(ev.id); } catch (e) {}
}

// ══════════════════════════════════════════════════════════════════════════
// APRÈS UN REFUS, L'ÉCRAN REJOINT LA BASE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// Les activités ne sont relues qu'à l'entrée sur Rencontrer (une fois par
// minute au plus) et la fusion n'ENLÈVE rien : une activité annulée, supprimée
// ou déplacée pendant qu'on la regarde reste telle qu'on l'a lue. Le refus du
// serveur est alors la SEULE nouvelle qu'on reçoive — autant qu'elle serve.
//
// L'activité se lit-elle encore pour ce compte ? `true` (la copie fraîche est
// fusionnée), `false` (la base ne la rend plus : supprimée, ou fermée pour ce
// compte), `null` (on ne sait pas : panne, compte changé — on ne touche à rien).
async function _activiteEncoreLisible(ev) {
  if (!ev || !ev.id || !window._supaReal || typeof supaLoadEvents !== "function") return null;
  const etat = state, compte = MY_UID;
  try {
    const rendues = await supaLoadEvents(null, ev.id);
    if (state !== etat || MY_UID !== compte || !Array.isArray(rendues)) return null;
    // Seule CETTE activité compte : rien d'autre n'entre en mémoire par ici.
    const lues = rendues.filter(function (e) { return e && e.id === ev.id; });
    if (!lues.length) {
      // `supaLoadEvents` rend aussi [] pour un identifiant qu'il refuse de lire :
      // ce n'est pas une absence constatée.
      return (typeof LIEN_COURT_ID_RE !== "undefined" && LIEN_COURT_ID_RE.test(ev.id)) ? false : null;
    }
    if (typeof fusionnerEvenementsServeur === "function") fusionnerEvenementsServeur(lues);
    return true;
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("rsvp refus : relecture — " + (e && e.message)); } catch (_) {}
    return null;
  }
}

// La base ne rend plus cette activité à ce compte : elle quitte l'écran et la
// mémoire de la session, comme elle l'aurait fait au prochain démarrage.
// ⚠️ Seule une copie VENUE DU SERVEUR part (`fromSupabase`). Une activité
// d'exemple, ou une création restée locale (publication pas encore partie),
// n'a jamais été en base : son absence n'y prouve rien, on la garde.
function _retirerActiviteFermee(id) {
  const venueDuServeur = (state.seed.events || []).some(e => e && e.id === id && e.fromSupabase);
  if (!venueDuServeur) return false;
  state.seed.events = (state.seed.events || []).filter(e => !(e && e.id === id));
  state.userEvents = (state.userEvents || []).filter(e => !(e && e.id === id));
  _setMyRsvpLocal(id, null);
  saveState();
  if (window._openEventDetailId === id) { try { closeEventDetail(); } catch (e) {} }
  window._irlMapSig = null;   // la carte doit perdre son marqueur
  // Hors de l'écran Rencontrer (fiche ouverte depuis le fil, une conversation…),
  // rien à repeindre : `goTo("irl")` rend la liste à l'entrée.
  try { if (_irlEcranVisible()) renderIRL(); } catch (e) {}
  return true;
}

// `motif` : « fermee » (plus lisible), « annulee », « passee ». Tout autre refus
// (limite du jour, panne) ne dit rien de l'activité : rien à rejoindre.
async function _convergerApresRefus(ev, motif) {
  if (!ev || !ev.id) return;
  const id = ev.id;
  try {
    if (motif === "fermee" || motif === "annulee") {
      passioParticipation().invaliderSortie(id, _numeroLectureSorties);
    }
    if (motif === "fermee") { _retirerActiviteFermee(id); return; }
    if (motif === "annulee") {
      // La base vient de le dire : pas besoin de la relire pour le savoir.
      [(state.seed.events || []).find(e => e && e.id === id), (state.userEvents || []).find(e => e && e.id === id)]
        .forEach(function (e) { if (e) e.status = "cancelled"; });
      saveState();
      window._irlMapSig = null;
      if (_irlEcranVisible()) renderIRL();
      _refreshEventDetailIfOpen(id);
      return;
    }
    if (motif === "passee") {
      // Sa date a changé : seule la base la connaît.
      const lisible = await _activiteEncoreLisible(ev);
      if (lisible === false) { _retirerActiviteFermee(id); return; }
      if (lisible === true) {
        window._irlMapSig = null;
        if (_irlEcranVisible()) renderIRL();
        _refreshEventDetailIfOpen(id);
      }
    }
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("rsvp refus : convergence — " + (e && e.message)); } catch (_) {}
  }
}

// ══════════════════════════════════════════════════════════════════════════
// UNE NOTIFICATION D'ACTIVITÉ FAIT RELIRE CETTE ACTIVITÉ ET MA RÉPONSE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// Mesuré sur le staging à dix comptes réels (village « Rencontrer ») : validée
// par l'organisation, Inès gardait « L'adresse s'affiche après validation » sur
// sa fiche ouverte ; promue de la liste d'attente, Chloé gardait « En attente » ;
// une activité annulée restait « ouverte » chez ses inscrits. Aucune table
// d'activité n'est diffusée en temps réel : la notification (sujet privé
// `user:<moi>`) est la SEULE nouvelle qui arrive — elle ne faisait que
// rafraîchir la carte « prochaine sortie ». Elle déclenche maintenant deux
// lectures ciblées : cette activité (statut, date, lieu, adresse si j'y ai
// droit) et mes réponses (`supaLoadMyRsvps`, que `_fusionnerRsvpServeur` applique
// en respectant un geste en vol). Une rafale de notifications = une lecture.
const _activitesNotifiees = new Map();
// `opts.entrerDiscussion` : la notification est une VALIDATION (`event_accepted`)
// — voir `_entrerDiscussionValidee`, appelée après la relecture.
const _discussionsAEntrer = new Set();
function activiteNotifiee(id, opts) {
  if (!id || !window._supaReal || typeof _compteAuthReel !== "function" || !_compteAuthReel()) return;
  if (typeof LIEN_COURT_ID_RE !== "undefined" && !LIEN_COURT_ID_RE.test(id)) return;
  if (opts && opts.entrerDiscussion) _discussionsAEntrer.add(id);
  if (_activitesNotifiees.has(id)) return;
  _activitesNotifiees.set(id, setTimeout(function () {
    _activitesNotifiees.delete(id);
    _relireActiviteNotifiee(id);
  }, 400));
}
async function _relireActiviteNotifiee(id) {
  const etat = state, compte = MY_UID;
  try {
    const [lisible, reponses] = await Promise.all([
      _activiteEncoreLisible({ id: id }),
      (typeof supaLoadMyRsvps === "function") ? supaLoadMyRsvps() : null,
    ]);
    if (state !== etat || MY_UID !== compte) return;
    // La base ne me la rend plus (retiré d'une activité privée, supprimée) : elle part.
    if (lisible === false) { _retirerActiviteFermee(id); return; }
    if (reponses && typeof _fusionnerRsvpServeur === "function") {
      // Remplacer n'est sûr que sous la session de CE compte (ETAT-08).
      const sure = (typeof _sessionEstMoi === "function") ? await _sessionEstMoi() : false;
      if (state !== etat || MY_UID !== compte) return;
      _fusionnerRsvpServeur(reponses, sure);
    }
    saveState();
    if (_irlEcranVisible()) { window._irlMapSig = null; renderIRL(); }
    _refreshEventDetailIfOpen(id);
    if (_discussionsAEntrer.delete(id)) await _entrerDiscussionValidee(id);
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("activité notifiée : relecture — " + (e && e.message)); } catch (_) {}
  }
}

// ⚠️ VALIDÉ = ENTRÉ DANS LA DISCUSSION (2026-11-27, sujet 134). La base n'admet
// dans `evgrp_<id>` qu'une personne dont la participation est VALIDÉE (accord),
// et `valider_participant` n'y inscrit personne : la seule tentative d'entrée
// (à l'inscription) précède la validation et est refusée. Le participant validé
// ne voyait ni la discussion ni ses messages tant qu'il ne touchait pas lui-même
// « Écrire aux participants ». À la validation (notification relue ci-dessus), on
// entre — une fois par session et par activité, jamais pour qui a QUITTÉ le
// groupe (pierre tombale : ADR-008), ni si le miroir existe déjà.
// La part serveur (insérer conv_members dans `valider_participant`) reste à faire.
const _discussionsTentees = new Set();
async function _entrerDiscussionValidee(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !ev.convId || _canManageEvent(ev) || _eventIsCancelled(ev)) return false;
  if (myRsvp(id) !== "going") return false;
  if (_discussionsTentees.has(ev.convId)) return false;
  try {
    if (typeof getConversations === "function" && getConversations().some(c => c && c.id === ev.convId)) return false;
    if (typeof convTombLoad === "function" && typeof convTombHas === "function" && convTombHas(convTombLoad(), "conv", ev.convId)) return false;
  } catch (e) { return false; }
  _discussionsTentees.add(ev.convId);
  const entre = await _joinEventConversation(ev, { signaler: true });
  if (entre) { try { if (typeof renderMessages === "function") renderMessages(); } catch (e) {} }
  return entre;
}

function _eventIsCancelled(ev) { return !!ev && ev.status === "cancelled"; }
function _eventIsLive(ev) { const n = Date.now(); return !!ev && ev.date <= n && _eventEndAt(ev) > n; }
function _eventIsOver(ev) { return !!ev && _eventEndAt(ev) <= Date.now(); }
function _isMyEvent(ev) {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  return !!ev && (ev._mine || ev.organizerId === meId || ev.authorId === meId || ev.organizerId === "me");
}
// Co-organisateur : mêmes droits d'édition que l'organisateur (un événement porté
// par une seule personne meurt avec elle — cf. Meetup).
function _canManageEvent(ev) {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  return _isMyEvent(ev) || ((ev && ev.coOrganizers) || []).indexOf(meId) > -1;
}

// ── UNE ACTIVITÉ TERMINÉE N'APPARTIENT PLUS QU'À CEUX QUI Y ÉTAIENT (2026-12-16)
// Benjamin : « quand un événement est terminé il faut qu'il soit seulement
// affiché dans les activités dans les profils et nulle part ailleurs », et
// « seulement visible par les personnes qui ont été présentes, dans leur
// profil ». Présent = l'organisation (co-organisateurs compris), qui a pointé
// sur place, ou qui avait répondu « je viens ». Une activité À VENIR n'est
// pas concernée : elle reste visible partout comme avant.
function _etaisPresentActivite(ev) {
  if (!ev) return false;
  if (_canManageEvent(ev)) return true;
  if (((state.user && state.user.checkedInEvents) || []).includes(ev.id)) return true;
  return myRsvp(ev.id) === "going";
}
function activiteTermineeMasqueePourMoi(ev) {
  return !!ev && _eventIsOver(ev) && !_etaisPresentActivite(ev);
}

// ===== Check-in sur place =====
// Fenêtre de pointage : 1 h avant le début et jusqu'à la fin. Au-delà, pointer
// n'a plus de sens (et récompenserait un simple clic depuis le canapé).
const CHECKIN_RADIUS_M = 500;
function _canCheckIn(ev) {
  if (!ev || _eventIsCancelled(ev)) return false;
  const now = Date.now();
  return now >= ev.date - 3600000 && now <= _eventEndAt(ev);
}
function _hasCheckedIn(ev) {
  return !!(state.user.checkedInEvents || []).includes(ev && ev.id);
}

// Note: Les event listeners pour les filtres de passion et type sont gérés
// par la délegation d'événements dans les blocs addEventListener plus bas

// Délégation : clic sur une tuile passion (générée dynamiquement) - MULTI-SELECT
document.addEventListener("click", (e) => {
  const tile = e.target.closest("[data-irlpassion]");
  if (!tile) return;
  const passionId = tile.getAttribute("data-irlpassion");

  // Toggle multi-select
  if (irlPassionFilters.has(passionId)) {
    irlPassionFilters.delete(passionId);
  } else {
    irlPassionFilters.add(passionId);
  }

  tile.classList.toggle("active");
  renderIRL();
});

// Événements click pour "Mes events" et "Inscrit"
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-irlfilter]");
  if (!btn) return;
  const filterType = btn.getAttribute("data-irlfilter");

  // Toggle multi-select
  if (irlFilters.has(filterType)) {
    irlFilters.delete(filterType);
  } else {
    irlFilters.add(filterType);
  }

  btn.classList.toggle("active");
  renderIRL();
});

function allEvents() {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const seedEvIds = new Set((state.seed.events || []).map(e => e.id));
  const myEvFiltered = (state.userEvents || []).filter(e => !seedEvIds.has(e.id));
  return [
    ...myEvFiltered.map(e => ({ ...e, _mine: true })),
    // Un event Supabase qu'on a créé revient dans seed après reload (dédup contre userEvents) :
    // on garde le flag _mine via organizerId/authorId pour qu'il reste dans « Mes events ».
    ...(state.seed.events || []).map(e => ({ ...e, _mine: e.organizerId === meId || e.authorId === meId }))
  ].sort((a, b) => a.date - b.date);
}

// Retrouve l'objet événement CANONIQUE (dans le state, pas une copie de allEvents()).
// allEvents() renvoie des copies shallow via {...e} : muter `.attendees` sur ces copies
// ne se répercutait jamais sur la source → compteur d'inscrits figé. (Corrigé le 2026-06-24.)
function _findCanonicalEvent(id) {
  return (state.userEvents || []).find(e => e.id === id)
      || (state.seed.events || []).find(e => e.id === id)
      || null;
}

// La copie de création conserve les champs d'édition sur cet appareil. Pour les
// inscriptions, la carte, la fiche et les gestes RSVP partagent la sortie relue
// du serveur, comme allEvents(). Les listes nominatives restent en mémoire.
function _sortiePourParticipation(ev) {
  if (!ev || !(state.userEvents || []).includes(ev)) return ev;
  return (state.seed.events || []).find(e => e.id === ev.id && e.fromSupabase) || ev;
}

