// ══════════════════════════════════════════════════════════════════════════
// La file, les lectures et la fusion appartiennent à la session de participation.
function setEventRsvp(id, rsvp) {
  return passioParticipation().executer(id, (marquer, actuelle) => _setEventRsvpUn(id, rsvp, marquer, actuelle));
}

// Cœur du système de participation. `rsvp` : "going" | "maybe" | "declined" |
// "waitlist" | null (= retrait complet). Appelé par `setEventRsvp`, seule porte.
async function _setEventRsvpUn(id, rsvp, marquer, actuelle) {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("rejoindre")) return;
  // Admission 18+ : APRÈS le gate d'authentification, jamais avant — on ne
  // demande pas son âge à quelqu'un qui n'a pas encore de compte. Le RETRAIT
  // (`rsvp` nul ou « declined ») n'est JAMAIS gardé : un compte que la règle
  // rattrape doit toujours pouvoir sortir. Voir docs/ADMISSION_18_PLUS.md.
  if (rsvp && rsvp !== "declined" && !(await requireAdmission("rejoindre", function () {
    if (actuelle()) return setEventRsvp(id, rsvp);
  }))) return;
  if (!actuelle()) return;
  // Muter l'objet canonique (state), pas une copie de allEvents() — sinon le
  // compteur d'inscrits et les avatars ne se mettaient jamais à jour localement.
  const sortie = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  const ev = _sortiePourParticipation(sortie);
  if (!ev) return;
  // Première visite : « une activité fictive ne doit jamais sembler être une
  // véritable rencontre disponible ». Le contenu de démonstration refuse la
  // participation AVANT toute écriture, avec sa propre explication — le gate
  // d'authentification ci-dessus ne suffirait pas, il laisserait croire qu'un
  // compte donnerait accès à cette rencontre-là.
  try {
    if (window.PassioFirstRun && !PassioFirstRun.participationPossible(ev)) return;
  } catch (e) {}
  if (_eventIsCancelled(sortie) && rsvp) { toast("Cette activité a été annulée", "warning"); return; }
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const prev = myRsvp(id);
  if (prev === rsvp) return;

  // Complet : on ne peut pas passer « je viens » de force, on entre en file.
  // LOT-48 (audit UX/UI du 2026-11-10, IRL-C64) : un seul message par geste —
  // « C'est complet… » était suivi de « Liste d'attente » pour le même tap.
  let _gesteDejaDit = false;
  if (rsvp === "going" && _eventIsFull(sortie) && prev !== "going") {
    rsvp = "waitlist";
    toast("C'est complet — tu es sur liste d'attente");
    _gesteDejaDit = true;
  }

  // LOT E (2026-09-18) : le flow s'ouvre ICI — seule porte commune à la carte,
  // à la fiche détail et à la feuille de choix — APRÈS les gardes invité, démo,
  // annulé et « inchangé » (un flow ouvert avant un `return` fabriquerait un
  // « clic mort »), et SEULEMENT si une écriture serveur va être tentée : en
  // mode local il n'y a rien à confirmer. Réglé par `settle` au verdict de
  // l'écriture (plus bas) ou dans `annuler` (refus).
  let _rsvpCid = null;
  let regle = false;
  const suiviRefus = window._supaReal ? _suspendreLectureRefus(id, meId) : null;
  try {
    if (window._supaReal && window.tel && tel.flowStart) _rsvpCid = tel.flowStart(rsvp ? "event_join" : "event_leave", { eventId: id, rsvp: rsvp || "none" });
  } catch (e) {}
  const _rsvpRegle = (ok, motif) => {
    regle = true;
    if (suiviRefus) suiviRefus();
    try {
      if (!_rsvpCid || !window.tel || !tel.settle) return;
      tel.settle(_rsvpCid, "saved", ok, ok ? null : { message: motif, code: motif }, motif === "session");
      _rsvpCid = null;
    } catch (e) {}
  };
  // ⚠️ INSTANTANÉ AVANT L'OPTIMISTE (ROB-02, 2026-09-14) : l'inscription était
  // annoncée (toast, notification, conversation rejointe) AVANT le verdict du
  // serveur, et un refus ne défaisait rien — la personne se croyait inscrite,
  // l'événement ne la comptait pas. Un échec ANNULE désormais l'affichage.
  const avant = { attendees: (ev.attendees || []).slice(), maybes: (ev.maybes || []).slice(), waitlist: (ev.waitlist || []).slice(),
    counts: ev.counts ? Object.assign({}, ev.counts) : null };
  const annuler = (message, motif) => {
    ev.attendees = avant.attendees; ev.maybes = avant.maybes; ev.waitlist = avant.waitlist;
    if (avant.counts) ev.counts = avant.counts;
    _setMyRsvpLocal(id, prev);
    saveState();
    _patchEventCardJoin(id);
    _refreshEventDetailIfOpen(id);
    toast(message, "warning");
    try { if (typeof diagLog === "function") diagLog("rsvp KO " + id + " " + String(rsvp)); } catch (e) {}
    // Le refus serveur, avec son motif fermé (complete/annulee/passee) ou
    // « refus » — jamais le message affiché.
    // Un refus sans motif fermé, pour un compte qui s'est DÉCLARÉ mineur, est la
    // règle IRL (`irl_adult_only`) : « majorite », jamais une panne du parcours.
    const _mineur = (() => { try { return typeof irlProposerEstMineur === "function" && irlProposerEstMineur() === true; } catch (e) { return false; } })();
    // Une redemande bornée par la base (n° 212) est un refus LÉGITIME du limiteur :
    // le code fermé commun « limite », jamais une panne du parcours.
    const _motifRc = motif && /^redemande_/.test(motif) ? "limite" : motif;
    _rsvpRegle(false, (rsvp && _motifRc) || (rsvp && _mineur ? "majorite" : "refus"));
  };
  const strip = (arr) => (arr || []).filter(x => x !== meId && x !== "me");
  ev.attendees = strip(ev.attendees);
  ev.maybes = strip(ev.maybes);
  ev.waitlist = strip(ev.waitlist);
  if (ev.counts) ev.counts = { ...ev.counts };
  if (rsvp === "going") ev.attendees.push(meId);
  else if (rsvp === "maybe") ev.maybes.push(meId);
  else if (rsvp === "waitlist") ev.waitlist.push(meId);
  // Le compteur serveur mémorisé suit le geste (C-04) : −1 sur l'état quitté, +1 sur l'état pris.
  // `confirmes` ne bouge qu'au départ d'une participation DÉJÀ confirmée (une
  // inscription neuve est une demande : elle ne confirme rien). `myRsvp` lit
  // encore l'état d'avant le geste ici.
  if (prev === "going" && rsvp !== "going" && _etatParticipationAffiche(ev) === "confirmee") _ajusterCompteInscrits(ev, "confirmes", -1);
  // L'organisation qui se dit « je viens » est confirmée d'office (la base la
  // compte dans `confirmes` sans accord) : +1 tout de suite, comme `going`.
  if (rsvp === "going" && prev !== "going" && ev.fromSupabase && typeof _canManageEvent === "function" && _canManageEvent(ev)) _ajusterCompteInscrits(ev, "confirmes", +1);
  if (prev === "going" || prev === "maybe" || prev === "waitlist") _ajusterCompteInscrits(ev, prev, -1);
  if (rsvp === "going" || rsvp === "maybe" || rsvp === "waitlist") _ajusterCompteInscrits(ev, rsvp, +1);

  _setMyRsvpLocal(id, rsvp);
  const etat = state, utilisateur = state.user, reponses = utilisateur?.eventRsvp;
  const optimiste = { attendees: ev.attendees, maybes: ev.maybes, waitlist: ev.waitlist, counts: ev.counts };
  marquer(() => {
    if (regle) return;
    _rsvpRegle(false, "session");
    if (state !== etat) return;
    // Une relecture ou le nouveau compte peuvent déjà avoir remplacé ces
    // données. Ne toucher qu'aux objets posés par le geste abandonné.
    for (const cle of Object.keys(optimiste)) {
      if (optimiste[cle] && ev[cle] === optimiste[cle]) ev[cle] = avant[cle];
    }
    if (utilisateur && state.user === utilisateur && utilisateur.eventRsvp === reponses && myRsvp(id) === rsvp) {
      // Même en cas de retrait, la réponse d'avant appartient à l'ancien compte.
      _setMyRsvpLocal(id, null);
    }
    // Sortir du callback d'authentification avant de relire la fiche.
    Promise.resolve().then(() => {
      if (state !== etat) return;
      _patchEventCardJoin(id);
      _refreshEventDetailIfOpen(id);
    });
  });
  // Ne pas programmer la réplication d'une réponse encore provisoire.
  if (!window._supaReal) saveState();
  _patchEventCardJoin(id);
  _refreshEventDetailIfOpen(id);

  if (!rsvp) {
    // Le serveur d'abord : « Désinscrit » ne se dit que si la place est rendue.
    if (window._supaReal) {
      const parti = await supaLeaveEvent(id);
      if (!actuelle()) return;
      if (!parti) { annuler("⚠️ Désinscription non enregistrée — réessaie"); return; }
      _rsvpRegle(true);
      saveState();
      _majAdresseActivite(ev);
      if (prev === "going") signalerChangementSortie();
      _signalerDepart(ev, prev);
    }
    toast("Désinscrit");
    // Une place se libère → on promeut le premier de la file (et on le prévient).
    // ⚠️ SOUS LE SERVEUR, ON LE DEMANDE À CHAQUE RETRAIT D'UNE ACTIVITÉ À PLACES
    // (2026-11-27). Mesuré sur le staging à dix comptes réels : Chloé, promue de
    // la file par la base, garde « liste d'attente » à l'écran (sa réponse locale
    // n'avait pas suivi) ; elle se retire — la base efface une ligne « je viens »,
    // mais `prev` valait « waitlist » ici, donc personne n'était promu : une
    // place libre, Tom toujours en file. La base seule sait si une place vient de
    // se libérer (`promouvoir_attente` compte les venants sous verrou, et ne
    // promeut que s'il en reste une) : la question lui est posée, la réponse est
    // « rien à faire » dans tous les autres cas. Hors serveur (activité locale),
    // la règle d'avant tient : seul un « je viens » rend une place.
    if (prev === "going" || (prev === "waitlist" && _promotionADemander(ev))) _promoteNextWaitlisted(ev);
    _leaveEventConversation(ev);
    return;
  }

  // Point d'AUTORITÉ de la participation : c'est le verdict de cette écriture
  // (supaSetEventRsvp lit déjà son `{ error }`) qui alimente le funnel, pas le
  // clic ni l'affichage optimiste déjà appliqué plus haut. `null` = aucune
  // écriture tentée (mode local) → compté en échec `offline`, jamais en succès.
  let rsvpOk = null;
  // Le motif appartient au geste, même si une autre activité répond entre-temps.
  const resultat = {};
  if (window._supaReal) rsvpOk = await supaSetEventRsvp(id, rsvp, resultat);
  if (!actuelle()) return;
  irlFunnelTrackJoin(id, rsvp, rsvpOk);
  // ⚠️ Un refus serveur ANNULE l'optimiste et s'arrête là : ni annonce, ni
  // notification à l'organisateur, ni conversation rejointe (ROB-02).
  if (window._supaReal && rsvpOk === false) {
    // Le serveur tient désormais la capacité, le statut et la date (IRL-05) :
    // quand il nomme sa raison, on la dit — et on nomme la sortie.
    const motif = resultat.motif === undefined ? window._irlRefusMotif || null : resultat.motif;
    const code = resultat.code === undefined ? window._irlRefusCode : resultat.code;
    // ⚠️ L'ACTIVITÉ SE LIT-ELLE ENCORE ? (2026-11-27) « Introuvable » : la base l'a
    // dit. « Bloque », ou un refus de DROIT sans motif (42501) chez un compte qui
    // ne s'est pas déclaré mineur : elle a pu se fermer pour ce compte (retiré
    // d'une activité privée, blocage) — on la relit AVANT de parler, pour ne dire
    // qu'une chose par geste. Un mineur déclaré, lui, lit la règle de majorité.
    const _mineurDeclare = (() => { try { return typeof irlProposerEstMineur === "function" && irlProposerEstMineur() === true; } catch (e) { return false; } })();
    let fermee = motif === "introuvable";
    if (!fermee && (motif === "bloque" || (!motif && code === "42501" && !_mineurDeclare))) {
      fermee = (await _activiteEncoreLisible(ev)) === false;
      if (!actuelle()) return;
      if (fermee && !motif) window._irlRefusMotif = "introuvable";
    }
    // n° 212 : la base a fermé la redemande — le pied le dit dès maintenant (la
    // relecture qui suit le verdict précisera « à partir de quand »).
    if ((motif === "redemande_trop_tot" || motif === "redemande_epuisee") && _vueRefusSortie && _vueRefusSortie.id === id) {
      _vueRefusSortie.redemande = { motif, possibleLe: (_vueRefusSortie.redemande && _vueRefusSortie.redemande.motif === motif && _vueRefusSortie.redemande.possibleLe) || null };
    }
    annuler(motif === "complete" ? "Activité complète : la dernière place vient d'être prise — tu peux rejoindre la liste d'attente"
      : motif === "redemande_trop_tot" ? "L'organisation a refusé ta demande il y a moins de 24 h : tu pourras redemander une fois, plus tard"
      : motif === "redemande_epuisee" ? "L'organisation a déjà refusé ta demande deux fois : tu ne peux plus demander à participer à cette activité"
      : motif === "annulee" ? "Cette activité a été annulée"
      : motif === "passee" ? "Cette activité est déjà passée"
      : fermee ? "Cette activité n'est plus disponible"
      : motif === "limite" ? "Tu as atteint la limite d'inscriptions pour aujourd'hui — réessaie demain"
      : motif === "bloque" ? "Tu ne peux pas t'inscrire à cette activité"
      : "⚠️ Inscription non enregistrée — réessaie", fermee && !motif ? "introuvable" : motif);
    // LOT-19 (IRL-C54) : sur « complète », l'écran gardait le compteur périmé
    // (« 1 place restante ») et le bouton « Je participe », qu'un nouvel appui
    // faisait refuser de nouveau. La base a tranché : l'activité est COMPLÈTE.
    // On relit les compteurs, et au pire on pose le plein — le pied repasse à
    // « Rejoindre la liste d'attente ».
    if (motif === "complete") await _rafraichirApresComplet(ev);
    // Les AUTRES refus laissaient le même défaut (mesuré sur le faux serveur
    // multi-comptes : annulée, supprimée ou déplacée dans le passé PENDANT qu'on
    // regarde la fiche) : le message juste, puis « Je participe » toujours là,
    // et le même refus à chaque nouvel appui. L'écran rejoint la base.
    else await _convergerApresRefus(ev, fermee ? "fermee" : motif);
    return;
  }
  if (rsvpOk === true) { _rsvpRegle(true); saveState(); _majAdresseActivite(ev); }
  if (rsvpOk === true && (prev === "going" || rsvp === "going")) signalerChangementSortie();
  if (rsvpOk === true && rsvp !== "going") _signalerDepart(ev, prev);
  // ⚠️ TOUTE SORTIE DE « je viens » LIBÈRE UNE PLACE, pas seulement le retrait
  // (revue du 2026-11-03). Seule la branche « retirer ma réponse » promouvait :
  // passer de « je viens » à « je ne viens pas » ou à « peut-être » rendait la
  // place EN BASE (un `going` de moins) sans que personne ne la reçoive — la
  // file attendait jusqu'au retrait suivant, qui pouvait ne jamais venir. Même
  // appel que le retrait, et seulement sur un verdict serveur POSITIF : tant que
  // la base n'a pas écrit le changement, la place n'est pas libre (et
  // `promouvoir_attente` le vérifierait de toute façon : elle compte les
  // venants sous verrou avant de promouvoir quiconque).
  if (rsvpOk === true && rsvp !== "going" && (prev === "going" || (prev === "waitlist" && _promotionADemander(ev)))) _promoteNextWaitlisted(ev);
  // Le rappel J-1 / H-2 part du serveur en push : encore faut-il que cet
  // appareil y soit abonné. On le propose ICI — inscription CONFIRMÉE — et
  // nulle part avant (rappels.js côté serveur, `proposerRappelsActivite` ci-dessous).
  if (rsvpOk === true && (rsvp === "going" || rsvp === "maybe")) {
    let _verdictRappels = null;
    try { _verdictRappels = proposerRappelsActivite(ev); } catch (e) { try { diagLog("rappels : proposition — " + (e && e.message)); } catch (_) {} }
    // Un seul bandeau à la fois : les rappels d'abord, l'invitation sinon.
    if (rsvp === "going" && prev !== "going" && _verdictRappels !== "proposer") {
      try { proposerInviterAmi(sortie || ev); } catch (e) { try { diagLog("inviter un ami : proposition — " + (e && e.message)); } catch (_) {} }
    }
  }

  if (rsvp === "going" && prev !== "going") {
    pushNotification(`Demande envoyée pour <b>${escapeHtml(ev.title)}</b> · accès privés après validation`, "🤝");
    // 2026-11-27 (ergonomie d) : la confirmation ne partait QUE dans la cloche —
    // rien à l'écran. Le retour se dit là où le geste a eu lieu, avec les mots
    // du pied (« Demande envoyée » / « Participation confirmée »).
    const _vu = _etatParticipationAffiche(sortie || ev);
    toast(_vu === "demande" ? "Demande envoyée — l'organisation va la valider" : "C'est noté : tu participes !", "success");
  } else if (!_gesteDejaDit) {
    toast(RSVP_LABELS[rsvp] ? RSVP_LABELS[rsvp].label : "Enregistré");
  }
  // La base écrit la demande de participation ; une insertion client ferait un
  // doublon. Le push seul réveille l'organisation après le verdict de l'écriture.
  // notify-call relit cette ligne serveur et ignore le texte fourni par le client.
  if (rsvpOk === true && rsvp === "going" && ev.fromSupabase && ev.organizerId && ev.organizerId !== meId && typeof _pousserPushNotif === "function") {
    _pousserPushNotif(ev.organizerId, "event_join", "");
  }
  // Les VENANTS rejoignent la discussion de groupe ; tout autre état la quitte.
  // ⚠️ « peut-être » n'y entre plus (C-04, troisième contre-revue du
  // 2026-11-03) : la liste des membres d'une discussion d'activité EST la liste
  // des venants, et un « peut-être » se pose même sur une activité complète. Le
  // serveur le refuse aussi (`can_join_event_conversation`, migration
  // participants_visibilite) ; le client ne le demande plus, et sort de la
  // discussion en quittant « je viens ».
  if (rsvp === "going") _joinEventConversation(ev, { signaler: true });
  else _leaveEventConversation(ev);
}

// L'organisation apprend qu'une personne ne vient plus (2026-12-28) : elle recevait la
// demande, jamais le désistement. Le serveur exige la demande d'origine et l'absence d'un
// « je viens » (`depart`, _shared/evenements.js) — il tranche aussi pour une personne promue
// de la file dont l'écran disait encore « liste d'attente ».
function _signalerDepart(ev, prev) {
  if (prev !== "going" && prev !== "waitlist") return;
  try {
    if (ev && ev.fromSupabase && !(typeof _canManageEvent === "function" && _canManageEvent(ev))) _signalerEvenement("depart", ev.id);
  } catch (e) {}
}

// Promotion automatique du premier de la liste d'attente quand une place se
// libère. Fait par le client qui QUITTE « je viens » — retrait, « je ne viens
// pas » ou « peut-être » (`setEventRsvp`) : c'est le seul moment où l'on sait,
// sans serveur, qu'une place vient de s'ouvrir.
// L'adresse et le contact suivent l'inscription : la base dit ce que ce compte peut voir maintenant.
async function _majAdresseActivite(ev) {
  if (!window._supaReal || !ev || !ev.fromSupabase || typeof supaLireAdresses !== "function") return;
  const session = passioParticipation(), id = ev.id, lecture = ++_numeroLectureSorties;
  const { adresses, lu, parRpc } = await supaLireAdresses([id]);
  // La liste peut avoir remplacé l'objet pendant la lecture. Ne jamais
  // ressusciter une activité retirée ni écrire dans la copie locale d'édition.
  const { cible } = session.cibleAcces(id, lecture);
  if (!cible) return;
  const a = (lu && adresses[id]) || {};
  const avant = cible._accesPrive;
  cible.address = a.address || "";
  cible.contact = a.contact || "";
  cible._adresseInconnue = !lu;
  // La validation de ma demande se lit ici aussi (voir `_etatParticipationAffiche`).
  cible._accesPrive = lu && parRpc ? Object.prototype.hasOwnProperty.call(adresses, id) : undefined;
  if (avant !== cible._accesPrive) {
    try { if (window.PassioUIV4A2 && typeof PassioUIV4A2.refresh === "function") PassioUIV4A2.refresh(); } catch (e) {}
  }
  _refreshEventDetailIfOpen(id);
}

// La base peut-elle répondre à « une place vient-elle de se libérer ? » — une
// activité du serveur, à places comptées, sous un compte réel. Voir le retrait
// dans `_setEventRsvpUn`.
function _promotionADemander(ev) {
  return !!(ev && ev.maxAttendees && ev.fromSupabase && window._supaReal && !window._promotionRpcAbsente
    && typeof _compteAuthReel === "function" && _compteAuthReel());
}

async function _promoteNextWaitlisted(ev) {
  if (!ev || !ev.maxAttendees) return;
  let next = (ev.waitlist || [])[0] || null;
  if (window._supaReal && ev.fromSupabase && typeof supaFirstWaitlisted === "function") {
    next = await supaFirstWaitlisted(ev.id) || next;
  }
  // ⚠️ SANS FILE LISIBLE, LA BASE CHOISIT QUAND MÊME (C-04, revue du
  // 2026-11-03). Depuis `migration_participants_visibilite_2026-11-03.sql`,
  // celui qui part ne voit plus la liste d'attente : `supaFirstWaitlisted` part
  // APRÈS son DELETE — il n'a plus de ligne, donc plus de lien — et rend `null`.
  // `if (!next) return` laissait alors la place vide alors que la RPC
  // `promouvoir_attente` choisit SEULE le premier arrivé quand `p_user_id` est
  // nul. Sur le chemin RPC on l'appelle donc toujours ; `next` n'y est qu'une
  // estimation, utile au seul chemin de transition (RPC absente, PGRST202), qui
  // garde sa garde : sans personne désignée, il n'a rien à écrire.
  const parRpc = !!(window._supaReal && ev.fromSupabase && !window._promotionRpcAbsente
    && typeof supaPromoteFromWaitlist === "function");
  if (!next && !parRpc) return;
  // ⚠️ LA PROMOTION N'EST ANNONCÉE QUE SI LE SERVEUR L'A ÉCRITE (IRL-04,
  // 2026-09-14). `supaPromoteFromWaitlist` rendait déjà son verdict (zéro ligne
  // = non appliquée), mais il n'était pas lu : la personne recevait « tu es
  // inscrit·e ! » alors que sa ligne était toujours en liste d'attente.
  let notifieeParServeur = false;
  if (window._supaReal && ev.fromSupabase && typeof supaPromoteFromWaitlist === "function") {
    // La base choisit (premier arrivé) et tranche la capacité : `next` n'est
    // qu'une estimation locale, c'est le compte RENDU qui est promu (B-02).
    const promu = await supaPromoteFromWaitlist(ev.id, next, { auto: true });
    if (!promu) {
      try { if (typeof diagLog === "function") diagLog("promotion KO " + ev.id); } catch (e) {}
      return; // l'état local n'a pas bougé : rien à annuler, rien à annoncer
    }
    // ⚠️ LA BASE NE NOMME PLUS LE PROMU À QUI N'ORGANISE PAS (R24,
    // `migration_promotion_discrete_vues_2026-11-03.sql`) : à celui qui libère
    // une place, elle dit que la place est donnée, pas à qui. `next` n'est
    // qu'une estimation (la file locale n'est pas dans l'ordre de la base, et
    // depuis C-04 elle est partielle) : la peindre comme promue serait annoncer
    // à l'écran une personne que la base n'a pas désignée. On relit l'activité
    // sous ses propres droits ; la notification est déjà écrite par la base.
    if (promu.anonyme) { await _appliquerPromotionAnonyme(ev); return; }
    if (promu.userId) next = promu.userId;   // la personne que la base a RÉELLEMENT promue
    notifieeParServeur = !!promu.notifieeParServeur;
    // Après deux allers-retours, l'objet canonique a pu être remplacé
    // (`fusionnerEvenementsServeur`) : on peint celui qui est à l'écran.
    ev = _sortiePourParticipation(_findCanonicalEvent(ev.id)) || ev;
  }
  if (!next) return;   // promotion écrite mais personne nommée : rien à peindre
  _appliquerPromotionLocale(ev, next);
  // La notification d'origine serveur est déjà écrite par la RPC : ne pas doubler.
  if (!notifieeParServeur && typeof supaInsertNotif === "function") {
    supaInsertNotif(next, "event_update", ev.id, "a libéré une place : tu es inscrit·e à « " + String(ev.title || "l'activité").slice(0, 60) + " » !"); /* TRA-C16 : la phrase a un sujet (le nom est préfixé) */
  }
}

// Une promotion ÉCRITE (par la base, ou en local hors serveur) passe la
// personne de la file aux venants : les listes ET le compteur serveur mémorisé
// (C-04). Sans l'ajustement, `_nbInscrits` — le plus grand de la liste et du
// compteur — gardait « Liste d'attente (1) » et un « +1 autre » fantôme après
// la promotion du seul inscrit en attente, jusqu'au prochain chargement. Puis
// on repeint ce qui le montre : la carte, et la fiche si elle est ouverte.
function _appliquerPromotionLocale(ev, uid, organisation = false) {
  if (!ev || !uid) return;
  // La fiche utilise la copie serveur lorsqu'une sortie créée sur cet appareil
  // existe aussi dans userEvents. Les deux doivent refléter la même écriture.
  const copies = organisation ? _copiesSortieOrganisation(ev.id) : [ev];
  for (const sortie of copies) {
    const enFile = (sortie.waitlist || []).includes(uid);
    const inscrit = (sortie.attendees || []).includes(uid);
    sortie.waitlist = (sortie.waitlist || []).filter(x => x !== uid);
    if (!inscrit) sortie.attendees = (sortie.attendees || []).concat([uid]);
    if (sortie.counts) sortie.counts = { ...sortie.counts };
    if (!organisation || enFile) _ajusterCompteInscrits(sortie, "waitlist", -1);
    if (!organisation || !inscrit) _ajusterCompteInscrits(sortie, "going", +1);
  }
  saveState();
  _patchEventCardJoin(ev.id);
  _refreshEventDetailIfOpen(ev.id);
}

// Une promotion confirmée par la base SANS NOM (R24) : la place est donnée, on
// ne sait pas à qui — et on ne le devine pas. On RELIT l'activité par le chemin
// de `supaLoadEvents` (`supaLireParticipants`, app-08) : les listes que la base
// accepte de montrer à ce compte, et le compteur public. Avant C-04 la liste
// est entière et fait foi ; après, elle est partielle et `counts` porte le
// nombre — les deux mondes sont justes sans désigner personne. Rien n'est
// annoncé : la notification de la personne promue est écrite par la base.
// ⚠️ Trois pièges, relevés en revue (2026-11-03) :
//   · la relecture prend deux allers-retours, et l'objet canonique a pu être
//     REMPLACÉ entre-temps (`fusionnerEvenementsServeur`, au retour au premier
//     plan) : on écrit dans celui qui est à l'écran, relu après l'attente ;
//   · un geste fait PENDANT la relecture (« peut-être » juste après « je ne
//     viens plus ») est absent d'une liste lue avant lui : MA ligne suit l'état
//     local (`_reposerMonEtatRsvp`), comme l'optimiste de `setEventRsvp` ;
//   · relecture en panne : `_nbInscrits` prend le plus grand de la liste et du
//     compteur, donc baisser le compteur ne retire pas un visage périmé de la
//     file. Les compteurs relus (ou, à défaut, ajustés au verdict) disent le
//     nombre ; une file qu'ils disent VIDE n'a plus de visage à montrer ; et la
//     relecture des listes est confiée à la reprise des lectures (app-02).
async function _appliquerPromotionAnonyme(ev) {
  if (!ev) return;
  const id = ev.id;
  const lu = await _lireActivitePromue(id);
  const cible = _sortiePourParticipation(_findCanonicalEvent(id)) || ev;
  // ⚠️ PAS DE DELTA SUR UN OBJET REMPLACÉ PENDANT L'ATTENTE (contre-revue du
  // 2026-11-03). Un chargement arrivé entre-temps a peut-être DÉJÀ compté la
  // promotion : −1 en file / +1 venant la compterait deux fois, et un
  // « complet » fictif enverrait le prochain « je viens » de cet appareil en
  // liste d'attente (`setEventRsvp` le décide localement) — une écriture serveur
  // fausse. Dans le doute, le nombre reste celui du chargement, et la reprise
  // relit. Un nombre trop bas, lui, est sans danger : la base tranche la capacité.
  const remplace = cible !== ev;
  if (lu && lu.comptesLus) cible.counts = lu.countsByEvent[id] || null;
  else if (!remplace) {
    _ajusterCompteInscrits(cible, "waitlist", -1);
    _ajusterCompteInscrits(cible, "going", +1);
  }
  if (lu && lu.listesLues) _poserListesRelues(cible, lu);
  else if (cible.counts && Number(cible.counts.waitlist) === 0) cible.waitlist = [];
  _reposerMonEtatRsvp(cible);
  saveState();
  _patchEventCardJoin(id);
  _refreshEventDetailIfOpen(id);
  if (!(lu && lu.listesLues) || (remplace && !(lu && lu.comptesLus) && cible.counts)) _relirePromotionPlusTard(id);
}

// La relecture d'UNE activité après une promotion sans nom ; jamais ne lève.
// Un échec est TRACÉ : une relecture muette qui retombe sur le repli serait
// indiscernable d'une relecture réussie (profil du défaut `diagLog`).
async function _lireActivitePromue(id) {
  try {
    if (typeof supaLireParticipants !== "function") return null;
    const lu = await supaLireParticipants([id], "promotion sans nom");
    if (!lu || !lu.listesLues) {
      try { if (typeof diagLog === "function") diagLog("promotion sans nom : listes non relues " + id); } catch (e) {}
    }
    return lu || null;
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("promotion sans nom : relecture levée " + id + " — " + (e && e.message)); } catch (_e) {}
    return null;
  }
}

function _poserListesRelues(ev, lu) {
  ev.attendees = lu.attByEvent[ev.id] || [];
  ev.maybes = lu.maybeByEvent[ev.id] || [];
  ev.waitlist = lu.waitByEvent[ev.id] || [];
  ev.checkedIn = lu.checkedByEvent[ev.id] || [];
}

// Ma propre ligne : l'état LOCAL fait foi. Une liste relue a pu être lue AVANT
// mon dernier geste (son écriture en vol, ou passée après l'instantané) : on y
// repose ma réponse, et le compteur public la suit (−1 sur l'état lu, +1 sur
// l'état local), exactement comme l'optimiste de `setEventRsvp`. « Je ne viens
// pas » n'est rangé nulle part, comme dans la lecture. Résidu assumé : listes et
// compteur viennent de DEUX requêtes — un geste écrit entre les deux décale le
// compteur d'une unité jusqu'au prochain chargement (un seul instantané serveur
// demanderait une RPC qui rende les deux).
function _reposerMonEtatRsvp(ev) {
  if (!ev) return;
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const range = (r) => (r === "going" || r === "maybe" || r === "waitlist") ? r : null;
  const dans = (arr) => (arr || []).some(x => x === meId || x === "me");
  const lu = dans(ev.attendees) ? "going" : dans(ev.maybes) ? "maybe" : dans(ev.waitlist) ? "waitlist" : null;
  const local = range(myRsvp(ev.id));
  if (lu === local) return;
  const strip = (arr) => (arr || []).filter(x => x !== meId && x !== "me");
  ev.attendees = strip(ev.attendees);
  ev.maybes = strip(ev.maybes);
  ev.waitlist = strip(ev.waitlist);
  if (local === "going") ev.attendees.push(meId);
  else if (local === "maybe") ev.maybes.push(meId);
  else if (local === "waitlist") ev.waitlist.push(meId);
  if (lu) _ajusterCompteInscrits(ev, lu, -1);
  if (local) _ajusterCompteInscrits(ev, local, +1);
}

// Relecture en panne (réseau, 5xx) : confiée à la reprise des lectures
// (`noterLectureAReprendre`, app-02 — 2 s, 8 s, 30 s, puis abandon). La lecture
// est idempotente. Un REFUS mémorisé (`_attendeesLisibles()` faux) ne se
// rejoue pas : la même table au même rôle rendrait le même refus.
function _relirePromotionPlusTard(id) {
  try {
    if (typeof noterLectureAReprendre !== "function" || typeof acquitterLecture !== "function") return;
    if (typeof _attendeesLisibles === "function" && !_attendeesLisibles()) return;
    const nom = "promotion sans nom " + id;
    const rejouer = async function () {
      const lu = await _lireActivitePromue(id);
      if (!lu || !lu.listesLues) { noterLectureAReprendre(nom, rejouer); return; }
      const ev = _sortiePourParticipation(_findCanonicalEvent(id));
      if (ev) {
        if (lu.comptesLus) ev.counts = lu.countsByEvent[id] || null;
        _poserListesRelues(ev, lu);
        _reposerMonEtatRsvp(ev);
        saveState();
        _patchEventCardJoin(id);
        _refreshEventDetailIfOpen(id);
      }
      acquitterLecture(nom);
    };
    noterLectureAReprendre(nom, rejouer);
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("promotion sans nom : reprise non inscrite " + id + " — " + (e && e.message)); } catch (_e) {}
  }
}

// Ma participation est-elle validée ? true / false = réponse de la base ; null = non lue.
async function _accordActivite(id) {
  try {
    const r = await supa.rpc("vient_a_activite", { p_event_id: id });
    return r && !r.error && typeof r.data === "boolean" ? r.data : null;
  } catch (e) { return null; }
}

// ===== Discussion de groupe des participants =====
// S'inscrire fait entrer dans une conversation de groupe dédiée : c'est ce qui
// transforme une liste d'inscrits en vrai groupe (Meetup, Facebook Events).
// ⚠️ LE REFUS D'ENTRÉE EST LU ET RENDU (IRL-10, 2026-09-14). Le verdict de
// `supaJoinEventConversation` était ignoré : un refus (policy — notamment une
// discussion créée par un co-organisateur, que `can_join_event_conversation`
// n'admettait pas avant la migration du même jour) laissait le miroir local
// se créer quand même — une conversation à l'écran où rien ne peut s'écrire.
// Rend true si la personne est bien membre ; false sinon, sans miroir local.
// `opts.signaler` : la discussion s'OUVRE pour un participant (inscription
// admise, ou acceptation par l'organisation) → pastille sur l'onglet Messages.
async function _joinEventConversation(ev, opts) {
  if (!ev || !window._supaReal) return false;
  try {
    if (!ev.convId) {
      // Seul un gestionnaire crée la conversation (évite N créations parallèles).
      if (!_canManageEvent(ev)) return false;
      const convId = await supaCreateEventConversation(ev);
      if (!convId) return false;
      ev.convId = convId;
      saveState();
    } else {
      // ⚠️ PAS D'ENTRÉE AVANT L'ACCORD (2026-12-19, enquête 5004e39a). S'inscrire ne vaut pas
      // validation : demander l'entrée dès « Je participe » était refusé (403) à CHAQUE
      // inscription en attente — sept comptes en trois jours. On lit d'abord l'accord ; seul un
      // `false` explicite retient la demande (lecture en panne : le serveur tranche, comme avant).
      // Après la validation, `_entrerDiscussionValidee` fait entrer.
      if (!_canManageEvent(ev) && await _accordActivite(ev.id) === false) return false;
      const membre = await supaJoinEventConversation(ev.convId);
      if (!membre) {
        try { if (typeof diagLog === "function") diagLog("discussion refusée " + ev.convId); } catch (e) {}
        return false;
      }
    }
    _ensureLocalEventConv(ev, opts);
    return true;
  } catch (e) { return false; }
}

async function _leaveEventConversation(ev) {
  if (!ev || !ev.convId || !window._supaReal) return;
  if (_canManageEvent(ev)) return; // l'organisateur reste dans son groupe
  try { await supaLeaveEventConversation(ev.convId); } catch (e) {}
  // ⚠️ LE MIROIR LOCAL PART AUSSI (2026-11-27, sujet 135). Sans lui, la discussion
  // restait dans la messagerie après le désistement — y compris au redémarrage
  // (la fusion garde les conversations locales absentes du serveur) — bulles en
  // échec, et « Quitter » impossible. Pas de pierre tombale : une réinscription
  // doit pouvoir la recréer. La base retire l'appartenance de son côté.
  try {
    if (typeof getConversations === "function" && getConversations().some(c => c && c.id === ev.convId)) {
      conversationsState = getConversations().filter(c => !(c && c.id === ev.convId));
      if (typeof saveConversationsNow === "function") saveConversationsNow(); else saveConversations();
      if (window._openedConvId === ev.convId && typeof closeConversation === "function") { try { closeConversation(); } catch (e) {} }
      try { if (typeof renderMessages === "function") renderMessages(); } catch (e) {}
    }
  } catch (e) {}
}

// Miroir local de la conversation de groupe (la messagerie lit conversationsState).
function _ensureLocalEventConv(ev, opts) {
  if (!ev || !ev.convId || typeof getConversations !== "function") return;
  // ⚠️ REVENU = PIERRE LEVÉE (2026-11-27, sujet 136). On n'arrive ici qu'après un
  // verdict serveur positif (`_joinEventConversation`) ou en mode local : la
  // personne est REDEVENUE membre. La pierre « conv » posée par « Quitter le
  // groupe » écartait sinon la conversation à chaque démarrage, alors qu'elle en
  // était membre. La marque « clr » (historique effacé) reste.
  try { if (typeof convTombRemove === "function") convTombRemove("conv", ev.convId); } catch (e) {}
  try {
    const convs = getConversations();
    if (convs.some(c => c.id === ev.convId)) return;
    convs.unshift({
      id: ev.convId,
      isGroup: true,
      groupName: "📍 " + String(ev.title || "Événement").slice(0, 40),
      groupPassions: ev.passion ? [ev.passion] : [],
      userIds: (ev.attendees || []).slice(0, 30),
      userId: (ev.attendees || [])[0] || null,
      passion: ev.passion || null,
      eventId: ev.id,
      unread: 0,
      lastAt: Date.now(),
      messages: [],
    });
    // Acceptée dans l'activité : sa discussion vient de s'ouvrir → l'onglet
    // Messages le dit (jamais pour qui gère l'activité : c'est SA discussion).
    if (opts && opts.signaler && !_canManageEvent(ev) && typeof signalerNouvelleConversation === "function") {
      signalerNouvelleConversation(convs[0]);
    }
    conversationsState = convs;
    saveConversations();
  } catch (e) {}
}

// Ouvre la discussion de groupe de l'événement depuis sa fiche.
async function openEventChat(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  // Sujet 146 (2026-11-27) : une activité annulée ferme sa discussion en base,
  // organisation comprise — dire POURQUOI, pas « nécessite la validation ».
  if (_eventIsCancelled(ev)) { toast("Activité annulée — la discussion est fermée", "warning"); return; }
  if (myRsvp(id) !== "going" && !_canManageEvent(ev)) {
    toast(myRsvp(id) ? "La discussion est réservée à celles et ceux qui viennent : passe en « Je participe »" : "Rejoins l'activité pour accéder à la discussion");
    return;
  }
  if (!ev.convId) {
    toast("Ouverture de la discussion…");
    await _joinEventConversation(ev);
  }
  // LOT-10 (audit UX/UI du 2026-11-10, IRL-C51) : le message accusait le réseau
  // alors qu'on était en ligne. La discussion n'existe qu'une fois qu'un
  // gestionnaire l'a ouverte : tant que ce n'est pas fait, c'est CE QU'ON DIT.
  // (L'ouvrir dès la publication est une règle serveur — hors de ce lot.)
  if (!ev.convId) {
    var horsLigne = (typeof navigator !== "undefined" && navigator.onLine === false);
    toast(horsLigne
      ? "Discussion indisponible hors connexion"
      : (_canManageEvent(ev)
        ? "Impossible d'ouvrir la discussion pour l'instant — réessaie dans un moment"
        : "La discussion n'est pas encore ouverte par l'organisation de l'activité"));
    return;
  }
  // Le cache local ne prouve pas le droit actuel : on DEMANDE au serveur et
  // on ne montre la discussion que s'il l'accorde (IRL-10).
  if (window._supaReal) {
    const entre = await _joinEventConversation(ev);
    if (!entre) { toast("La discussion nécessite la validation de l’organisation.", "warning"); return; }
  } else {
    _ensureLocalEventConv(ev);
  }
  closeEventDetail();
  goTo("messages");
  setTimeout(() => { try { openConversation(ev.convId); } catch (e) {} }, 150);
}

// ===== Check-in sur place =====
// Pointer son arrivée récompense la présence RÉELLE (et non un clic depuis le
// canapé) : on vérifie la position à CHECKIN_RADIUS_M de l'adresse.
function checkInEvent(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  if (_hasCheckedIn(ev)) { toast("Tu as déjà pointé ton arrivée"); return; }
  // ⚠️ SANS COMPTE, UNE VRAIE ACTIVITÉ NE SE POINTE PAS (2026-11-27, sujet 203) :
  // le chemin local annonçait « Arrivée confirmée » sans rien écrire. Même garde
  // que le lien profond de pointage ; le local reste aux activités de démonstration.
  if (ev.fromSupabase && !_pointageServeur(ev)) { toast("Connecte-toi pour pointer"); return; }
  if (!_canCheckIn(ev)) { toast("Le pointage ouvre 1 h avant le début", "warning"); return; }
  const loc = eventLatLng(ev);
  // ⚠️ POINTER SUPPOSE UNE PREUVE (IRL-12, 2026-09-14) : la position vérifiée,
  // ou le code d'accueil. Sans GPS, le client pointait quand même (« on fait
  // confiance ») — un badge de fiabilité qui se gagne depuis le canapé ne vaut
  // rien. Sans position, on propose le code.
  const done = async () => {
    _marquerPointeLocal(ev);
    if (_pointageServeur(ev)) {
      const ok = await supaCheckInEvent(id);
      if (!ok) {
        _annulerPointeLocal(ev);
        const motif = window._irlRefusMotif || null;
        toast(motif === "hors_fenetre" ? "Le pointage n'est ouvert que de 1 h avant le début jusqu'à la fin"
          : motif === "annulee" ? "Cette activité a été annulée"
          : motif === "non_valide" ? "Le pointage est réservé aux participations validées par l'organisation — demande-lui le code d'accueil"
          : "⚠️ Pointage non enregistré — inscris-toi d'abord, ou réessaie", "warning");
        _refreshEventDetailIfOpen(id);
        return;
      }
    }
    toast("Arrivée confirmée — bon moment !", "success");
    _refreshEventDetailIfOpen(id);
  };
  const sansPosition = () => {
    toast("Position indisponible — saisis le code d'accueil affiché sur place", "warning");
    openCheckinCodeEntry(id);
  };
  if (!loc || !navigator.geolocation) { sansPosition(); return; }
  toast("Vérification de ta position…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const dKm = calculateDistance(pos.coords.latitude, pos.coords.longitude, loc[0], loc[1]);
      if (dKm * 1000 > CHECKIN_RADIUS_M) {
        toast("Tu sembles à " + _fmtDistance(dKm, true) + " du lieu — rapproche-toi pour pointer");
        return;
      }
      done();
    },
    // GPS refusé/indisponible : pas de preuve de position → le code d'accueil.
    () => sansPosition(),
    { timeout: 8000, enableHighAccuracy: true }
  );
}

// Le pointage passe-t-il par le SERVEUR ? Compte réel + activité réelle. Une
// activité de démonstration (sans ligne en base) garde le chemin local et son
// code dérivé — elle ne donne aucun badge crédible de toute façon.
function _pointageServeur(ev) {
  return !!(window._supaReal && ev && ev.fromSupabase
    && (typeof _uidEstUnCompte === "function" && _uidEstUnCompte()));
}
function _marquerPointeLocal(ev) {
  state.user.checkedInEvents = state.user.checkedInEvents || [];
  if (state.user.checkedInEvents.indexOf(ev.id) === -1) state.user.checkedInEvents.push(ev.id);
  saveState();
}
function _annulerPointeLocal(ev) {
  state.user.checkedInEvents = (state.user.checkedInEvents || []).filter(function (x) { return x !== ev.id; });
  saveState();
}

// Re-rend la fiche détail si c'est bien cet événement qui est ouvert.
function _refreshEventDetailIfOpen(id) {
  const page = document.getElementById("eventDetailPage");
  if (page && page.style.display !== "none" && window._openEventDetailId === id) {
    openEventDetails(id);
  }
}

// Une sortie créée sur cet appareil peut être ouverte avant la relecture de
// Rencontrer, ou être sortie de ses 60 résultats. Relire uniquement cette fiche.
async function _relireSortieOrganisee(id) {
  const etat = state, compte = MY_UID;
  try {
    const sorties = await supaLoadEvents(null, id);
    if (state !== etat || MY_UID !== compte || window._openEventDetailId !== id) return;
    if (fusionnerEvenementsServeur(sorties)) {
      _patchEventCardJoin(id);
      // Toute la fiche (file d'attente, « peut-être », visages), pas seulement
      // le nombre : le re-rendu est un _isRerender, il ne relance pas de lecture.
      _refreshEventDetailIfOpen(id);
    }
  } catch (e) {
    if (typeof diagLog === "function") diagLog("compteur sortie : relecture indisponible — " + (e && e.message));
  }
}

// Feuille de choix du niveau de participation. Un « peut-être » assumé vaut mieux
// qu'un faux « je viens » : l'organisateur sait à quoi s'attendre.
function openEventRsvpSheet(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  if (_eventIsCancelled(ev)) { toast("Cette activité a été annulée", "warning"); return; }
  const cur = myRsvp(id);
  const full = _eventIsFull(ev);
  const spots = _eventSpotsLeft(ev);
  // LOT-47 (audit UX/UI du 2026-11-10, IRL-C59) : titre et description étaient
  // côte à côte (« Je participe » sur deux lignes) ; ils s'empilent, alignés à
  // gauche, sur une cible de 56 px. Les mots sont ceux de la fiche.
  // 2026-11-27 (revue ergonomie) : la réponse EN COURS était peinte comme le
  // bouton principal (plein violet) — elle se lisait comme une recommandation, et
  // seule la couleur la distinguait. Elle porte désormais un contour, la mention
  // « ✓ Ta réponse actuelle » et `aria-pressed`.
  const opt = (key, desc) => `
    <button class="btn ghost block rsvp-option${cur === key ? " rsvp-option-actuelle" : ""}" aria-pressed="${cur === key ? "true" : "false"}" style="margin-bottom:8px;text-align:left;"
      data-rsvp-choix="${escapeHtml(key)}">
      <b>${RSVP_LABELS[key].label}</b>
      <span style="display:block;font-size:11px;opacity:.75;font-weight:500;">${desc}</span>
      ${cur === key ? '<span class="rsvp-actuelle">✓ Ta réponse actuelle</span>' : ""}
    </button>`;
  // « Je participe » ne promet pas la discussion : sur une activité publiée, c'est
  // une DEMANDE que l'organisation valide (`_etatParticipationAffiche`).
  const descVenir = ev.fromSupabase && !_canManageEvent(ev)
    ? "Tu demandes une place ; la discussion s'ouvre quand l'organisation a validé"
    : "Tu comptes dans les places et tu rejoins la discussion du groupe";
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">${escapeHtml(ev.title || "Activité")}</div>
    <div class="modal-subtitle">${spots === null ? "Places illimitées" : full ? "Complet — liste d'attente ouverte" : spots + " place" + (spots > 1 ? "s" : "") + " restante" + (spots > 1 ? "s" : "")}</div>
    <div style="margin-top:14px;">
      ${full && cur !== "going"
        ? opt("waitlist", RSVP_LABELS.waitlist.detail)
        : opt("going", descVenir)}
      ${opt("maybe", "Tu suis l'activité sans bloquer de place")}
      ${opt("declined", "Tu ne participes pas — l'organisateur est fixé")}
    </div>
    ${cur ? `<button class="btn secondary block" style="margin-top:6px;" data-rsvp-choix="retirer">Retirer ma réponse</button>` : ""}
  `);
  // Action 09 de l'audit de sécurité (2026-12-27) : plus de script dans le
  // balisage. Le choix est une DONNÉE d'une liste fermée, l'activité vient de la
  // fermeture ; même ordre qu'avant : fermer la feuille, PUIS répondre.
  const contenu = document.getElementById("modalContent");
  if (!contenu) return;
  contenu.querySelectorAll("[data-rsvp-choix]").forEach((b) => {
    const choix = b.getAttribute("data-rsvp-choix");
    const valeur = choix === "retirer" ? null : (["going", "waitlist", "maybe", "declined"].indexOf(choix) > -1 ? choix : undefined);
    if (valeur === undefined) return;
    b.addEventListener("click", () => { closeModal(); setEventRsvp(id, valeur); });
  });
}

// Met à jour la ligne « inscrits » + le bouton d'une carte sans reconstruire la liste.
function _patchEventCardJoin(id) {
  // Si un filtre dépendant de ma participation est actif, la carte doit
  // APPARAÎTRE/DISPARAÎTRE : un patch en place ne suffit pas, on refait la liste.
  if (irlFilters && irlFilters.has("joined")) { renderIRL(); return; }
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  const card = document.querySelector('#eventList .event-card[data-evid="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  if (!ev || !card) { renderIRL(); return; }
  const atts = _sortiePourParticipation(ev).attendees || [];
  const nbVenants = _nbInscrits(ev, "going");
  const maybeCount = _nbInscrits(ev, "maybe");
  const myState = myRsvp(id);
  const full = _eventIsFull(ev);
  const footer = card.querySelector(".event-footer");
  if (!footer) { renderIRL(); return; }
  footer.innerHTML = `<div class="attendees">${atts.slice(0, 4).map(aid => {
      const u = userById(aid) || { avatar: "#64748b", profileEmoji: "?" };
      return `<div class="avatar sm" style="background:${avatarBg(u)};cursor:pointer;" role="button" tabindex="0" data-irl-action="profil" data-irl-profil="${escapeHtml(aid)}">${avatarInner(u)}</div>`;
    }).join("")}<span class="pill" style="margin-left:6px;padding:3px 8px;">${nbVenants} inscrit${nbVenants > 1 ? "s" : ""}${maybeCount ? " · " + maybeCount + " peut-être" : ""}</span></div>
    <button class="btn small ${myState ? "ghost" : "primary"}" data-irl-action="participer">${myState ? RSVP_LABELS[myState].short : full ? "Liste d'attente" : "+ Rejoindre"}</button>`;
  _lierActionsListeIrl(footer);
}

// Le <select> à 10 options a été remplacé par le curseur `#irlDistanceRange`
// (2026-07-22) ; la fonction reste le point d'entrée « relire l'UI et filtrer ».
function filterIrlByDistance() {
  const range = document.getElementById("irlDistanceRange");
  if (range) {
    irlDistanceFilter = IRL_DISTANCE_STEPS[parseInt(range.value, 10) || 0] || "";
  } else {
    const legacy = document.getElementById("irlDistanceFilter");
    irlDistanceFilter = (legacy && legacy.value) ? legacy.value : "";
  }
  _syncIrlDistanceUI();
  renderIRL();
}

// La plage horaire se règle DANS le volet « Horaire » (2026-07-22) : la modale
// qui s'ouvrait par-dessus la feuille de filtres imposait deux manipulations
// (ouvrir l'onglet, puis ouvrir la modale) là où le calendrier et le curseur de
// distance sont immédiats. Point d'entrée conservé : il sélectionne l'onglet.
function openIrlTimePicker() {
  setIrlFilterTab("time");
}

