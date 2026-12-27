// ===== INTERFACE HORAIRE SIMPLIFIÉE AVEC SELECTS =====

function irlUpdateTime() {
  const startSelect = document.getElementById("irlStartHour");
  const endSelect = document.getElementById("irlEndHour");

  if (!startSelect || !endSelect) return;

  let start = parseInt(startSelect.value) || 0;
  let end = parseInt(endSelect.value) || 23;

  // Validation: fin doit être > début
  if (end <= start) {
    end = start + 1;
    if (end > 23) end = 23;
    endSelect.value = end;
  }

  // Mettre à jour l'affichage
  const displayStart = document.getElementById("irlDisplayStart");
  const displayEnd = document.getElementById("irlDisplayEnd");
  if (displayStart) displayStart.textContent = String(start).padStart(2, '0') + ":00";
  if (displayEnd) displayEnd.textContent = String(end).padStart(2, '0') + ":00";

  // Plus de bouton « Appliquer » : le filtre suit le réglage, comme le
  // calendrier et le curseur de distance.
  applyIrlTimeRange(true);
}

function irlSetQuick(start, end) {
  const startSelect = document.getElementById("irlStartHour");
  const endSelect = document.getElementById("irlEndHour");

  if (!startSelect || !endSelect) return;

  startSelect.value = start;
  endSelect.value = end;

  // Déclencher la mise à jour
  irlUpdateTime();
}

function updateIrlSliderDisplay(startVal, endVal) {
  const fill = document.getElementById("irlSliderFill");
  const display = document.getElementById("irlTimeRangeDisplay");

  if (!fill || !display) return;

  // Calculer les positions en pourcentage pour la barre colorée
  const startPercent = (startVal / 23) * 100;
  const endPercent = (endVal / 23) * 100;

  // Colorier la barre entre les deux curseurs
  fill.style.left = startPercent + "%";
  fill.style.width = (endPercent - startPercent) + "%";

  // Mettre à jour l'affichage
  display.innerHTML = `
    <span style="color:#3b82f6;">${String(startVal).padStart(2, '0')}:00</span>
    <span style="color:var(--text);margin:0 8px;">—</span>
    <span style="color:#3b82f6;">${String(endVal).padStart(2, '0')}:00</span>
  `;
}

function updateIrlDoubleRange() {
  // Fonction maintenant remplacée par updateIrlStart() et updateIrlEnd()
}

function applyIrlTimeRange(silent) {
  // Lire depuis les NOUVEAUX selects
  const startSelect = document.getElementById("irlStartHour");
  const endSelect = document.getElementById("irlEndHour");

  if (!startSelect || !endSelect) {
    if (!silent) toast("Erreur: sélects non trouvés", "error");
    return;
  }

  let startHour = parseInt(startSelect.value) || 0;
  let endHour = parseInt(endSelect.value) || 23;

  // Validation
  if (endHour <= startHour) {
    endHour = startHour + 1;
  }

  // Sauvegarder le filtre
  irlTimeFilter = String(startHour).padStart(2, '0') + ":00 - " + String(endHour).padStart(2, '0') + ":00";

  // Mettre à jour le bouton
  const btn = document.getElementById("irlTimeFilterBtn");
  if (btn) btn.textContent = irlTimeFilter;

  if (!silent) toast("✓ Filtre appliqué: " + irlTimeFilter);

  // Recharger les événements filtrés
  renderIRL();
  _syncIrlTimeUI();
}

// 🔧 FIX AUDIT 2026-06-10 : bouton "Effacer" du filtre horaire IRL
// (référencé par onclick mais jamais défini → ReferenceError, le modal
// ne se fermait même pas).
function clearIrlTimeFilter() {
  irlTimeFilter = "";
  const btn = document.getElementById("irlTimeFilterBtn");
  if (btn) btn.textContent = "Heure";
  renderIRL();
  _syncIrlTimeUI();
}

function setIrlQuickTime(hour) {
  // Fonction supprimée - plus utilisée
}

function updateIrlTimeDisplay() {
  // Fonction supprimée - remplacée par updateIrlTimeRange()
}

function filterIrlByTime() {
  // Cette fonction est maintenant remplacée par openIrlTimePicker()
}

// Calcule la distance en km entre deux points GPS
function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // Rayon de la Terre en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Rend le lien de contact d'une rencontre selon la FORME de ce qui est écrit.
// Jamais de `tel:` sur une adresse e-mail, jamais de schéma inventé sur autre
// chose. Le texte vient d'un autre compte : il est échappé dans tous les cas,
// et l'URL passe par `safeUrlAttr` (qui refuse `javascript:` et la sortie
// d'attribut).
function _lienContactEvenement(contact) {
  var brut = String(contact || "").trim();
  if (!brut) return "";
  var style = ' style="color:var(--accent);font-weight:700;"';
  // ⚠️ PAS `safeUrlAttr` ICI, ET C'EST DÉLIBÉRÉ. Ce helper n'accepte QUE
  // http(s), data:image|audio|video et blob : il rend « # » pour `mailto:` comme
  // pour `tel:`, donc l'utiliser ici CASSERAIT les deux liens — taper « Contact »
  // sauterait en haut de page, sur la seule façon de joindre un organisateur.
  // (Défaut introduit puis retiré le 2026-09-10, trouvé par l'audit de diff.)
  //
  // Ce qui rend `escapeHtml` suffisant ici : le schéma est le NÔTRE, jamais
  // celui de la personne — il n'est ajouté qu'APRÈS que la forme a été validée
  // par les deux expressions ci-dessous, qui excluent `:` et les blancs. Et
  // `escapeHtml` échappe les guillemets, donc on ne peut pas quitter l'attribut.
  // ⚠️ 2026-11-27 (sujet 214) : la forme e-mail acceptait `?`, `&` et `:` (la
  // phrase ci-dessus était fausse pour elle) — « a@x.fr?subject=…&body=… »
  // ouvrait un courriel PRÉ-REMPLI par l'organisation. Ni requête, ni fragment,
  // ni schéma, ni encodage : sinon, texte nu (branche du bas).
  if (/^[^\s@?&#:\/%]+@[^\s@?&#:\/%]+\.[^\s@?&#:\/%]{2,}$/.test(brut)) {
    return '<a href="' + escapeHtml("mailto:" + brut) + '"' + style + '>' + escapeHtml(brut) + '</a>';
  }
  // Un numéro : au moins 8 chiffres, et rien d'autre que chiffres, espaces,
  // points, tirets, parenthèses et un « + » de tête.
  if (/^\+?[\d\s.()-]{8,}$/.test(brut) && (brut.replace(/\D/g, "").length >= 8)) {
    return '<a href="' + escapeHtml("tel:" + brut.replace(/[^\d+]/g, "")) + '"' + style + '>' + escapeHtml(brut) + '</a>';
  }
  return escapeHtml(brut);
}

// LOT-6 (audit UX/UI du 2026-11-10, TRA-C17) — LA HAUTEUR DU PIED COLLANT, MESURÉE.
// Le pied de la fiche change de hauteur (état « inscrit », liste d'attente, suite
// proposée) : une marge fixe sous le corps le laissait recouvrir « Signaler cet
// événement ». `--fiche-pied` suit sa hauteur réelle (styles.css).
(function _brancherHauteurPiedFiche() {
  function brancher() {
    var page = document.getElementById("eventDetailPage");
    var pied = document.getElementById("eventDetailCta");
    if (!page || !pied || pied._hauteurBranchee) return;
    pied._hauteurBranchee = true;
    var poser = function () { page.style.setProperty("--fiche-pied", Math.ceil(pied.getBoundingClientRect().height) + "px"); };
    poser();
    try { new ResizeObserver(poser).observe(pied); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", brancher); else brancher();
})();

// Une lecture appartient à une ouverture et à un compte. Un nouvel RSVP
// invalide la lecture en vol, même si la personne ferme puis rouvre la fiche.
let _vueRefusSortie = null;
const _ecrituresRsvp = new Map();

// ⚠️ UNE DEMANDE REFUSÉE NE SE RENVOIE PLUS SANS FIN (2026-11-28, sujet 212). La
// base (`inscription_gardee`) admet UNE redemande, 24 h après le refus, et plus
// aucune après un second refus (`redemande_trop_tot`, `redemande_epuisee`).
// `etat_redemande_sortie` dit à l'APPELANT seul ce qui lui reste : { motif,
// possibleLe } quand redemander est fermé, `null` quand c'est permis,
// `undefined` quand on ne sait pas (base pas migrée, panne) — l'écran garde alors
// la porte, et la base tranche à l'appui.
let _etatRedemandeAbsente = false;
async function _lireEtatRedemande(id) {
  if (_etatRedemandeAbsente) return undefined;
  try {
    const { data, error } = await supa.rpc("etat_redemande_sortie", { p_event_id: id });
    if (error) {
      const code = String(error.code || "");
      if (code === "PGRST202" || code === "42883") _etatRedemandeAbsente = true;
      return undefined;
    }
    if (!data || typeof data !== "object") return null;
    const motif = data.motif === "redemande_trop_tot" || data.motif === "redemande_epuisee" ? data.motif : null;
    if (!motif) return null;
    return { motif, possibleLe: motif === "redemande_trop_tot" && data.possible_le ? supaTs(data.possible_le) : null };
  } catch (e) { return undefined; }
}

// La phrase qui dit ce qui reste possible — « » quand redemander est permis.
function _phraseRedemande(redemande, enSuite) {
  if (!redemande || !redemande.motif) return "";
  const debut = enSuite ? " " : "";
  if (redemande.motif === "redemande_epuisee") {
    return debut + "L'organisation a déjà refusé deux fois : tu ne peux plus demander à participer à cette activité.";
  }
  const quand = redemande.possibleLe
    ? new Date(redemande.possibleLe).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    : "";
  return debut + (quand ? "Tu pourras redemander une fois à partir du " + quand + "." : "Tu pourras redemander une fois, 24 h après le refus.");
}

function _suspendreLectureRefus(id, uid) {
  const cle = JSON.stringify([uid, id]);
  _ecrituresRsvp.set(cle, (_ecrituresRsvp.get(cle) || 0) + 1);
  if (_vueRefusSortie?.id === id && _vueRefusSortie.uid === uid) {
    _vueRefusSortie.lecture++;
    _vueRefusSortie.refuse = false;
    _vueRefusSortie.participantsRelus = false;
  }
  return () => {
    const reste = _ecrituresRsvp.get(cle) - 1;
    if (reste) { _ecrituresRsvp.set(cle, reste); return; }
    _ecrituresRsvp.delete(cle);
    if (_vueRefusSortie?.uid === uid) _relireRefusFiche(id);
  };
}

async function _relireRefusFiche(id) {
  const vue = _vueRefusSortie;
  if (!vue || vue.id !== id || !window._supaReal || !vue.uid || vue.uid !== MY_UID
      || !_compteAuthReel() || _identiteDivergeDeLaSession(vue.uid)
      || _ecrituresRsvp.has(JSON.stringify([vue.uid, id]))) return;
  const lecture = ++vue.lecture;
  const session = passioParticipation(), lectureAcces = ++_numeroLectureSorties;
  const actuelle = () => session.actuelle() && vue === _vueRefusSortie && lecture === vue.lecture && vue.uid === MY_UID
    && _compteAuthReel() && !_identiteDivergeDeLaSession(vue.uid) && window._openEventDetailId === id;
  try {
    const {data, error} = await supa.rpc("mon_refus_demande_sortie", {p_event_id: id});
    if (error || typeof data !== "boolean" || !actuelle()) return;
    // n° 212 (2026-11-28) : la base borne la redemande (une seule, 24 h après le
    // refus ; aucune après deux). Ce qui reste possible se lit ICI, pour que le pied
    // le dise AVANT l'appui — `undefined` = inconnu (RPC absente, panne) : on garde.
    const redemande = data || vue.redemande ? await _lireEtatRedemande(id) : undefined;
    if (!actuelle()) return;
    // Un refus explicite retire aussi le lieu de l'ancienne participation.
    // L'absence de refus, elle, n'accorde aucun accès.
    let lieuRetire = false;
    if (data) {
      const { cible, accordPlusRecent } = session.cibleAcces(id, lectureAcces);
      if (accordPlusRecent) return;
      if (cible) {
        lieuRetire = !!(cible.address || cible.contact || cible._accesPrive);
        cible.address = cible.contact = "";
        cible._accesPrive = false;
        cible._adresseInconnue = true;
      }
    }
    const redemandeChange = redemande !== undefined && JSON.stringify(vue.redemande || null) !== JSON.stringify(redemande || null);
    if (redemande !== undefined) vue.redemande = redemande;
    const perime = data && !!myRsvp(id);
    const changement = vue.refuse !== data || perime || redemandeChange || lieuRetire;
    if (!changement && (!data || vue.participantsRelus)) return;
    if (changement) vue.participantsRelus = false;
    vue.refuse = data;
    if (perime) {
      _setMyRsvpLocal(id, null);
      saveState();
    }
    if (changement) _refreshEventDetailIfOpen(id);
    if (data) {
      const lu = await supaLireParticipants([id], "refus_demande");
      if (!actuelle()) return;
      for (const ev of [state.seed.events.find(e => e.id === id), (state.userEvents || []).find(e => e.id === id)]) {
        if (!ev) continue;
        if (lu.listesLues) _poserListesRelues(ev, lu);
        if (lu.comptesLus) ev.counts = lu.countsByEvent[id] || null;
      }
      vue.participantsRelus = lu.listesLues && lu.comptesLus;
      _patchEventCardJoin(id);
      _refreshEventDetailIfOpen(id);
    }
  } catch (e) { /* Hors ligne : conserver le dernier état connu. */ }
}

function openEventDetails(id, remplaceModale = false) {
  if (window._openEventDetailId !== id) document.getElementById("confirmerArriveeApresAccord")?.remove();
  const ev = allEvents().find(e => e.id === id);
  if (!ev) return;
  // Première visite : trace l'OUVERTURE d'un contenu par un visiteur — un
  // compteur, jamais un identifiant ni un libellé. Inerte hors mode invité.
  try { if (window.PassioFirstRun) PassioFirstRun.contenuOuvert("activite"); } catch (e) {}
  // Ajouter à l'historique pour que le bouton back fonctionne. ⚠️ PAS lors d'un
  // simple re-rendu de la fiche déjà ouverte (_refreshEventDetailIfOpen), sinon
  // chaque changement de RSVP empilait une entrée d'historique et il fallait
  // taper « retour » dix fois pour sortir.
  const _isRerender = window._openEventDetailId === id
    && (document.getElementById("eventDetailPage") || {}).style
    && document.getElementById("eventDetailPage").style.display !== "none";
  // Lu AVANT toute écriture dans la fiche (héros compris) : voir sujet 195 plus bas.
  const _memoRerendu = _isRerender ? _ficheMemoAvantRerendu(id) : null;
  // Terminée et je n'y étais pas : la fiche ne s'OUVRE plus d'aucune porte
  // (lien, notification, recherche) — elle n'existe plus que dans le profil de
  // ceux qui y étaient (2026-12-16). Une fiche déjà ouverte qui passe au passé
  // sous mes yeux se repeint normalement (sans « Je participe »).
  if (!_isRerender && activiteTermineeMasqueePourMoi(ev)) {
    toast("Cette activité est terminée.");
    return;
  }
  // ⚠️ La fiche (z-index 200) s'ouvre SOUS une conversation (#conv-fullpage,
  // 1200). Profil visité depuis un fil de messages → onglet « Activité » → tap :
  // la modale se fermait, la fiche s'ouvrait derrière, et l'on voyait… la
  // messagerie (défaut signalé le 2026-10-23). On quitte la conversation AVANT
  // de pousser l'entrée de la fiche, comme le ferait n'importe quelle
  // navigation : le retour ramène à la liste des messages.
  if (!_isRerender) {
    const _conv = document.getElementById("conv-fullpage");
    if (_conv && _conv.classList.contains("active") && allEvents().some(e => e.id === id)) {
      if (typeof closeConversation === "function") closeConversation();
      else _conv.classList.remove("active");
    }
    const carte = document.getElementById("irlMapWrap");
    if (carte && carte.classList.contains("fullscreen")) {
      // La carte (z 9000) masquait la fiche (z 200). La quitter et réutiliser
      // son entrée, comme un remplacement de modale : aucun retour mort.
      toggleIrlMapFullscreen();
      if (irlMap) irlMap.closePopup();
      pushOverlayHistory("event", "#event-" + id);
    } else if (remplaceModale) {
      pushOverlayHistory("event", "#event-" + id);
    } else {
      pushOverlayToHistory("event", id);
    }
  }

  window._openEventDetailId = id; // pour le refresh realtime des commentaires
  const uidFiche = typeof MY_UID !== "undefined" && MY_UID;
  if (!_isRerender || !_vueRefusSortie || _vueRefusSortie.uid !== uidFiche || _vueRefusSortie.id !== id) {
    _vueRefusSortie = {id, uid: uidFiche, lecture: 0, refuse: false};
    _relireRefusFiche(id);
  } else if (remplaceModale) {
    _relireRefusFiche(id);
  }
  const passion = passionById(ev.passion) || { emoji: "✨", label: "Passion" };
  // ⚠️ LE REPLI N'EST PAS MOI (2026-11-27, sujet 210) : profil de l'organisation
  // illisible (panne, compte sans profil) → la fiche affichait MON pseudo sous
  // « Organisateur·ice ». Le nom lu avec l'activité, ou « Organisateur » ; le mien
  // seulement si l'activité est vraiment la mienne.
  const _orgaEstMoi = !ev.organizerId || ev.organizerId === "me" || ev.organizerId === MY_UID;
  const organizer = userById(ev.organizerId) || { name: (_orgaEstMoi ? currentProfile()?.name : ev.organizerName) || "Organisateur", profileEmoji: "✨", avatar: "#8b5cf6" };
  const joined = (state.user.joinedEvents || []).includes(id);
  // ⚠️ JOURS DE CALENDRIER, PAS UNE DURÉE (2026-11-10). `Math.ceil(durée / 24 h)` rendait 1
  // pour une activité du soir même : la fiche affichait « Demain » au-dessus de la date du
  // jour, la carte de la liste « Aujourd'hui ». Verrou : `controle-general-2026-11-10.spec.js` ④.
  const daysLeft = Math.max(0, joursCalendairesAvant(ev.date));
  const urgencyClass = daysLeft === 0 ? "today" : daysLeft <= 3 ? "soon" : "normal";
  const urgencyText = daysLeft === 0 ? "Aujourd'hui !" : daysLeft === 1 ? "Demain" : `Dans ${daysLeft} jours`;

  // --- Hero ---
  const coverEl = document.getElementById("eventDetailCover");
  if (!coverEl) return;
  if (ev.coverUrl) {
    // ⚠️ `emoji` est un champ LIBRE d'un autre compte. Un `onerror` qui repose du HTML
    // cumule trois contextes (attribut, chaîne JS, innerHTML) : `escapeJsArg` protégeait
    // les deux premiers, et le décodage de l'attribut rendait la balise au troisième
    // (audit 2026-11-06). Le repli passe donc par le DOM, en texte.
    coverEl.innerHTML = `<img loading="eager" decoding="async" class="event-detail-cover" ${passioMediaProteges.attributImage(urlMediaDirecte(ev.coverUrl))}="${safeUrlAttr(urlMediaDirecte(ev.coverUrl))}" alt=""/>`;
    const coverImg = coverEl.querySelector("img");
    if (coverImg) {
      const coverFb = ev.emoji || passion.emoji || "✨";
      coverImg.addEventListener("error", function () {
        // Une ancienne image peut echouer apres une autre ouverture ou relecture.
        if (coverImg.parentNode !== coverEl) return;
        const repli = document.createElement("div");
        repli.className = "event-detail-cover-placeholder";
        repli.textContent = coverFb;
        coverEl.textContent = "";
        coverEl.appendChild(repli);
      }, { once: true });
    }
  } else {
    coverEl.innerHTML = `<div class="event-detail-cover-placeholder">${escapeHtml(ev.emoji || passion.emoji)}</div>`;
  }

  const heroTitle = document.getElementById("eventDetailHeroTitle");
  if (heroTitle) {
    // ⚠️ eventType vient de l'événement d'un AUTRE compte. Il était déjà
    // échappé sur la carte de la liste (~l. 2432) mais PAS ici : mesuré, une
    // charge <img src=x onerror=...> s'exécutait à l'ouverture de la fiche.
    // Le <select> de création ne propose que des valeurs fixes, mais rien
    // n'empêche une insertion REST directe.
    heroTitle.innerHTML = `
      <div class="event-detail-passion-badge">${escapeHtml(passion.emoji)} ${escapeHtml(passion.label)}${ev.eventType ? ` · ${escapeHtml(ev.eventType)}` : ""}</div>
      <div class="event-detail-title">${escapeHtml(ev.title || "Activité")}</div>
      ${activiteEstPrivee(ev) ? '<div class="ev-badge-privee" title="Seules les personnes invitées voient cette activité">🔒 Activité privée · sur invitation</div>' : ""}
    `;
  }

  // --- Info helpers ---
  const infoRow = (label, value, extra) => `
    <div class="event-detail-info-row">
      <div style="flex:1;min-width:0;">
        <div class="event-detail-info-label">${label}</div>
        <div class="event-detail-info-value">${value}</div>
        ${extra ? `<div style="margin-top:4px;">${extra}</div>` : ""}
      </div>
    </div>`;

  const dateObj = new Date(ev.date);
  const dateStr = dateObj.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const timeStr = _eventTimeLabel(ev);

  const atts = ev.attendees || [];
  const nbVenants = _nbInscrits(ev, "going");
  // Trois cas où la fiche ne doit PAS compter de places (2026-11-27) :
  //  · inscrits INCONNUS (visiteur, lecture en échec) — sujet 197 : « 0 / 3 max »
  //    et « sois le premier ! » sur une activité complète ;
  //  · activité d'EXEMPLE — sujet 200 : la carte dit « pas d'inscription », la
  //    fiche annonçait « 7 places disponibles » et des visages fictifs ;
  //  · activité ANNULÉE ou TERMINÉE — sujet 204 : « 4 places disponibles » sur une
  //    activité qui n'aura pas (ou plus) lieu.
  const _inconnus = _inscritsInconnus(ev);
  const _exemple = (() => { try { return !!(window.PassioFirstRun && PassioFirstRun.masquerChiffresDemo(ev)); } catch (e) { return false; } })();
  const _sansPlaces = _inconnus || _exemple || _eventIsCancelled(ev) || _eventIsOver(ev);
  const maxStr = ev.maxAttendees && !_sansPlaces ? ` / ${ev.maxAttendees} max` : "";
  const spotsLeft = ev.maxAttendees && !_sansPlaces ? ev.maxAttendees - nbVenants : null;
  const spotsHtml = spotsLeft !== null
    ? `<span style="font-size:11px;color:${spotsLeft <= 3 ? "#ef4444" : "var(--muted)"};">${spotsLeft <= 0 ? "Complet" : spotsLeft <= 3 ? `Plus que ${spotsLeft} place${spotsLeft > 1 ? "s" : ""}` : `${spotsLeft} places disponibles`}</span>`
    : "";

  // Trombinoscope réutilisable (venants / peut-être / liste d'attente). Une pastille
  // ✅ marque ceux qui ont pointé leur arrivée.
  const _pastilleReste = (n, titre) => `<div class="event-detail-participant"${titre ? ` title="${escapeHtml(titre)}"` : ""}><span style="font-size:12px;color:var(--muted);">+${n} autre${n > 1 ? "s" : ""}</span></div>`;
  // `sansReste` : l'appelant écrit lui-même la pastille « +N » (`_facesEtReste`).
  const _faces = (list, max, sansReste) => {
    const lim = max || 12;
    const n = (list || []).length;
    return (list || []).slice(0, lim).map(aid => {
      const u = userById(aid) || { name: aid === "me" ? (currentProfile()?.name || "Moi") : "Participant", avatar: "#8b5cf6", profileEmoji: "✨" };
      const firstName = (u.name || "?").split(" ")[0];
      const here = (ev.checkedIn || []).indexOf(aid) > -1;
      return `<div class="event-detail-participant" role="button" tabindex="0" aria-label="Profil de ${escapeHtml((u && u.name) || "participant")}" style="cursor:pointer;" data-fiche-cmd="profil" data-fiche-profil="${escapeHtml(aid)}">
      <div class="avatar sm" data-presence-membre="${escapeHtml(aid)}" style="background:${avatarBg(u)};position:relative;">${avatarInner(u)}${here ? '<span class="ev-here-dot" title="Sur place">✅</span>' : ""}</div>
      <div class="event-detail-participant-name">${escapeHtml(firstName)}</div>
    </div>`;
    }).join("") + (!sansReste && n > lim ? _pastilleReste(n - lim) : "");
  };
  // Les visages sont ceux que la base me laisse voir (C-04) ; le nombre, lui, est
  // complet : l'écart s'écrit « +N autres » plutôt que de laisser croire que la
  // liste s'arrête là.
  // ⚠️ UNE SEULE PASTILLE (revue du 2026-11-03) : `_faces` écrivait déjà son
  // « +N autres » au-delà de `max`, et l'on y AJOUTAIT l'écart au nombre public —
  // 13 visages lisibles et 3 cachés donnaient « +1 autres » puis « +3 autres ».
  // Tout ce qui n'a pas de visage à l'écran (au-delà de `max`, ou illisible) est
  // compté ici, une fois : total − visages montrés.
  const _facesEtReste = (list, max, total) => {
    const lim = max || 12;
    const vus = (list || []).length;
    const html = _faces(list, lim, true);
    const caches = Math.max(0, Math.max(total || 0, vus) - Math.min(vus, lim));
    return caches ? html + _pastilleReste(caches, "Autres inscrits") : html;
  };
  // Ma demande en attente n'a ni visage ni place dans le nombre des participants.
  const _maDemande = _nbDemandesConnues(ev) === 1;
  const nbConfirmes = _nbParticipantsConfirmes(ev);
  const _nbDemandes = _maDemande ? 1 : (() => {
    try {
      if (!_canManageEvent(ev)) return 0;
      // Le compteur serveur le dit exactement (`confirmes`) ; sinon le cache
      // d'une minute de `participants_validation`.
      if (_confirmesServeur(ev) !== null) return Math.max(0, nbVenants - nbConfirmes);
      const n = typeof demandesAValider === "function" ? demandesAValider(ev.id) : null;
      return typeof n === "number" && n > 0 ? n : 0;
    }
    catch (e) { try { diagLog("participants : demandes à valider — " + (e && e.message)); } catch (_) {} return 0; }
  })();
  const _attsAffiches = _maDemande ? atts.filter(a => a !== MY_UID && a !== "me") : atts;
  const participantsHtml = (_inconnus || _exemple) ? "" : _facesEtReste(_attsAffiches, 12, nbConfirmes);
  const demandesHtml = (_inconnus || _exemple || !_nbDemandes || _eventIsCancelled(ev) || _eventIsOver(ev)) ? ""
    : `<div class="event-detail-demandes" style="font-size:12px;color:var(--muted);margin:-2px 0 8px;">${_maDemande
      ? "Ta demande est en attente de validation par l'organisation."
      : `dont ${_nbDemandes} demande${_nbDemandes > 1 ? "s" : ""} en attente de validation`}</div>`;
  const participantsVide = _inconnus
    ? (_compteAuthReel() ? "Participants indisponibles pour l'instant." : "Crée un compte pour voir qui vient.")
    : _exemple ? "Activité d'exemple · pas d'inscription."
    : "Aucun inscrit pour l'instant — sois le premier !";

  // LOT-19 (audit UX/UI du 2026-11-10, IRL-C58) : quand l'adresse est réservée
  // à qui participe, la zone publique (code postal, ville) n'est PAS une adresse.
  // Elle s'affichait « Adresse : 69001, Lyon » avec un lien de carte vers la
  // ville entière, puis « Adresse exacte : Communiquée une fois inscrit·e » —
  // deux lignes qui se contredisaient. Une seule ligne « Lieu » désormais, sans
  // lien tant que l'adresse n'est pas connue. Règle de confidentialité inchangée.
  // ⚠️ UNE ADRESSE VIDE N'EST PAS UNE ADRESSE RÉSERVÉE (2026-11-27, sujet 196).
  // L'adresse est facultative : l'organisation (et l'inscrit validé) lisaient
  // « L'adresse exacte s'affiche après validation » sur une activité qui n'en a
  // pas. `adresses_activites` ne rend une ligne qu'à qui y a droit : une ligne
  // reçue (`_accesPrive`, l'organisation comprise) et vide = aucune adresse
  // saisie, rien à dévoiler.
  const adresseReservee = !!(ev.fromSupabase && !ev.address && ev._accesPrive !== true);
  const addressFull = [ev.address, ev.postalCode, ev.city].filter(Boolean).join(", ");
  const mapsLink = (addressFull && !adresseReservee) ? `<a href="https://maps.google.com/?q=${encodeURIComponent(addressFull)}" target="_blank" rel="noopener noreferrer" class="event-detail-info-link">Voir sur Google Maps →</a>` : "";
  const priceStr = fmtEventPrice(ev.price);
  const zonePublique = [ev.postalCode, ev.city].filter(Boolean).join(" ");
  const lieuReserve = [ev.venue, zonePublique].filter(Boolean).join(" · ");

  // Build info rows (only show filled fields)
  const infoRows = [
    infoRow("Date & heure", `${dateStr} à ${timeStr}`),
    adresseReservee
      ? (lieuReserve
        ? infoRow("Lieu", escapeHtml(lieuReserve), '<span class="event-detail-info-note">L\'adresse exacte s\'affiche après validation par l\'organisation.</span>')
        : infoRow("Lieu", "L'adresse exacte s'affiche après validation par l'organisation."))
      : (addressFull ? infoRow("Adresse", escapeHtml(addressFull), mapsLink) : (ev.city ? infoRow("Ville", escapeHtml(ev.city)) : "")),
    (ev.venue && !adresseReservee) ? infoRow("Lieu", escapeHtml(ev.venue)) : "",
    infoRow("Prix", priceStr),
    // ⚠️ LE LIEN `tel:` ÉTAIT POSÉ SUR N'IMPORTE QUEL CONTACT (2026-09-10), y
    // compris une adresse e-mail : toucher « Contact » lançait alors un appel
    // vers une chaîne qui n'est pas un numéro. Le schéma suit maintenant la
    // FORME de ce qui est écrit — `tel:` pour un numéro, `mailto:` pour une
    // adresse, et du texte nu pour le reste. Le contact vient de l'événement
    // d'un AUTRE compte : il reste échappé dans les deux cas.
    ev.contact ? infoRow("Contact", _lienContactEvenement(ev.contact)) : "",
    // ⚠️ `externalLink` vient de l'événement d'un AUTRE compte. escapeHtml ferme
    // l'attribut mais PAS le schéma : un `javascript:` restait cliquable ici.
    ev.externalLink ? infoRow("Plus d'infos", `<a href="${safeUrlAttr(ev.externalLink)}" target="_blank" rel="noopener noreferrer" class="event-detail-info-link">${escapeHtml(String(ev.externalLink).replace(/^https?:\/\//, "").slice(0, 45))}</a>`) : "",
  ].filter(Boolean).join("");

  const cancelled = _eventIsCancelled(ev);
  const over = _eventIsOver(ev);
  const live = _eventIsLive(ev);
  const mine = _isMyEvent(ev);

  // ⚠️ UN RE-RENDU N'EST PAS UNE OUVERTURE (2026-11-27, sujet 195). Chaque
  // changement (« Je participe », relecture d'adresse, temps réel) repeint toute
  // la fiche : elle remontait EN HAUT, et le commentaire en cours d'écriture
  // disparaissait avec le champ (clavier refermé, texte perdu sans un mot). On
  // garde la position, le brouillon et le focus, et l'on ne relit pas ce que la
  // fiche tient déjà (commentaires, album).
  document.getElementById("eventDetailContent").innerHTML = `
    ${_vueRefusSortie.refuse ? '<div class="event-detail-urgency" role="status" data-refus-demande>Ta demande n’a pas été acceptée.' + escapeHtml(_phraseRedemande(_vueRefusSortie.redemande, true)) + '</div>' : ''}
    ${cancelled ? '<div class="event-detail-urgency cancelled" role="alert"><b>Activité annulée par l\'organisation.</b>'
        + (["going", "maybe", "waitlist"].indexOf(myRsvp(ev.id)) > -1 ? ' Ta participation est annulée, rien d\'autre à faire.' : '') + '</div>'
      : live ? '<div class="event-detail-urgency live">C\'est maintenant — bon moment !</div>'
      : over ? '<div class="event-detail-urgency past">Activité terminée</div>'
      : `<div class="event-detail-urgency ${urgencyClass}">${urgencyText}</div>`}

    <div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap;">
      ${over || cancelled ? "" : `<button class="btn ghost block" data-fiche-cmd="calendrier" style="font-size:12px;">Ajouter au calendrier</button>`}
      <!-- LOT-12 (PAR-C12) : la porte « Partager » du milieu est retirée — deux suffisent
           (l'icône du haut, la barre d'actions du bas), et la feuille propose l'invitation. -->
      ${over || cancelled || (activiteEstPrivee(ev) && !_canManageEvent(ev)) ? "" : `<button class="btn ghost block" data-fiche-cmd="inviter" style="font-size:12px;">${activiteEstPrivee(ev) ? "Invités" : "Inviter"}</button>`}
      ${mine ? `<button class="btn ghost block" data-fiche-cmd="gerer" style="font-size:12px;">Gérer</button>` : ""}
    </div>
    ${_eventSocialProofHtml(ev, true)}

    <!-- Discussion de groupe : le vrai moteur de participation (Meetup / FB Events). -->
    ${cancelled ? "" : `
      <button class="btn ghost block" style="font-size:12px;margin-bottom:8px;" data-fiche-cmd="discussion">
        Discussion des participants${myRsvp(ev.id) === "going" || mine ? "" : " · réservée à celles et ceux qui viennent"}
      </button>`}

    <!-- Le bouton « Raconter ce moment en carnet de voyage » a été retiré avec
         la fonctionnalité (§6) : il ouvrait l'éditeur de carnet. -->

    <!-- Check-in : récompense la présence RÉELLE, pas un clic. Deux chemins —
         la position GPS, ou le QR/code affiché à l'accueil par l'organisateur. -->
    ${_canCheckIn(ev) && !_canManageEvent(ev) && (_hasCheckedIn(ev) || ["going", "maybe"].indexOf(myRsvp(ev.id)) > -1) ? `
      <button class="btn ${_hasCheckedIn(ev) ? "ghost" : "primary"} block" style="font-size:12px;margin-bottom:8px;"
        ${_hasCheckedIn(ev) ? "disabled" : ""} data-fiche-cmd="pointer">
        ${_hasCheckedIn(ev) ? "Arrivée confirmée" : "Je suis sur place"}
      </button>
      ${_hasCheckedIn(ev) ? "" : `<button class="btn ghost block" style="font-size:12px;margin-bottom:8px;" data-fiche-cmd="code-accueil">J'ai un code d'accueil</button>`}` : ""}

    <!-- Côté organisateur : le QR à montrer à l'entrée. Disponible dès le jour J
         (et pas seulement pendant la fenêtre de pointage) pour préparer l'accueil. -->
    ${_canManageEvent(ev) && !over && !cancelled ? `
      <button class="btn ghost block" style="font-size:12px;margin-bottom:8px;" data-orga-qr="${escapeHtml(ev.id)}" data-fiche-cmd="qr-accueil">
        QR d'accueil des participants
      </button>` : ""}

    <!-- Retour d'expérience : invite à noter (ou rappel de ma note) une fois
         l'événement terminé, + la moyenne publique dès qu'il y a des avis. -->
    ${_eventFeedbackPromptHtml(ev)}
    <div data-evrating="${escapeHtml(ev.id)}">${_eventRatingSummaryHtml(ev)}</div>
    ${over && !cancelled && _canManageEvent(ev) ? `<div class="event-feedback-retours" data-evretours="${escapeHtml(ev.id)}">${_eventRetoursHtml(ev.id)}</div>` : ""}

    ${ev.recurrence && ev.recurrence !== "none" ? `<div class="event-detail-recurrence">Activité récurrente — ${escapeHtml(RECURRENCE_LABELS[ev.recurrence] || ev.recurrence)}</div>` : ""}

    ${over && !cancelled ? `
      <div class="event-recap-cta">
        <div class="event-recap-title">Tu y étais ?</div>
        <div class="event-recap-text">Partage tes photos et ton ressenti — ça fait vivre l'activité après coup.</div>
        <button class="btn primary block" style="margin-top:8px;font-size:12px;" data-fiche-cmd="souvenir">Partager mon expérience</button>
      </div>` : ""}

    <div class="event-detail-info-card">${infoRows}</div>

    ${ev.desc ? `
      <div class="event-detail-section-title">Description</div>
      <div class="event-detail-desc">${escapeHtml(ev.desc).replace(/\n/g, "<br>")}</div>
    ` : ""}

    <div class="event-detail-section-title">Organisateur·ice</div>
    <div class="event-detail-organizer" role="button" tabindex="0" style="cursor:pointer;" data-fiche-cmd="profil" data-fiche-profil="${escapeHtml(ev.organizerId || "me")}">
      <div class="avatar sm" style="background:${avatarBg(organizer)};">${avatarInner(organizer)}</div>
      <div style="font-size:14px;font-weight:700;">${escapeHtml(organizer.name || "?")}</div>
    </div>

    <div class="event-detail-section-title">Participants${_inconnus || _exemple ? "" : ` (${nbConfirmes}${maxStr})`}</div>
    ${spotsHtml ? `<div style="margin-bottom:8px;">${spotsHtml}</div>` : ""}
    ${demandesHtml}
    <div class="event-detail-participants">${participantsHtml || "<span style='font-size:13px;color:var(--muted);'>" + participantsVide + "</span>"}</div>

    ${!_exemple && _nbInscrits(ev, "maybe") ? `
      <div class="event-detail-section-title">Peut-être (${_nbInscrits(ev, "maybe")})</div>
      <div class="event-detail-participants">${_facesEtReste(ev.maybes, 8, _nbInscrits(ev, "maybe"))}</div>` : ""}

    ${!_exemple && !_eventIsCancelled(ev) && !_eventIsOver(ev) && _nbInscrits(ev, "waitlist") ? `
      <div class="event-detail-section-title">Liste d'attente (${_nbInscrits(ev, "waitlist")})</div>
      <div class="event-detail-participants">${_facesEtReste(ev.waitlist, 8, _nbInscrits(ev, "waitlist"))}</div>
      ${mine ? `<div style="font-size:11px;color:var(--muted);margin-top:4px;">${RSVP_LABELS.waitlist.detailOrganisation}</div>` : ""}` : ""}

    ${(ev.coOrganizers || []).length ? `
      <div class="event-detail-section-title">Co-organisateurs</div>
      <div class="event-detail-participants">${_faces(ev.coOrganizers, 8)}</div>` : ""}

    <!-- Album de l'activité : les publications faites après coup. -->
    <div class="event-detail-section-title">Album de l'activité</div>
    <div id="eventAlbum" class="event-album"><div class="event-album-empty">Chargement…</div></div>

    <div class="post-actions" style="margin-top:18px;">
      <!-- LOT-12 (PAR-C12) : deux portes de partage sur la fiche — l'icône du haut et celle-ci.
           IRL-C67 proposait de n'en garder qu'une : la décision de LOT-12, déjà livrée, l'emporte. -->
      <span class="post-action" role="button" tabindex="0" data-fiche-cmd="partager" title="Partager" aria-label="Partager">${shareIconSvg(18)}</span>
    </div>

    <div class="event-detail-section-title">Commentaires</div>
    <div id="eventCommentsList" style="display:flex;flex-direction:column;gap:10px;margin-bottom:10px;">
      <div style="font-size:12px;color:var(--muted);">Chargement…</div>
    </div>
    <div style="display:flex;gap:6px;align-items:center;">
      <input type="text" class="input" id="eventCommentInput" placeholder="Écris un commentaire…" maxlength="500" style="flex:1;font-size:16px;padding:10px 12px;"/>
      ${_cmtComposerToolsHtml("eventCommentInput", "addEventComment", ev.id)}
      <button class="btn primary" data-fiche-cmd="commenter" style="font-size:13px;padding:10px 14px;">Envoyer</button>
    </div>

    ${mine ? "" : `<button class="btn ghost block" style="margin-top:18px;font-size:12px;color:var(--muted);" data-fiche-cmd="signaler">Signaler cette activité</button>`}
  `;

  if (_memoRerendu && _memoRerendu.commentairesLus) _renderEventComments(ev.id);
  else _loadEventComments(ev.id);
  const _album = document.getElementById("eventAlbum");
  if (_memoRerendu && _memoRerendu.album !== null && _album) _album.innerHTML = _memoRerendu.album;
  else _loadEventAlbum(ev.id);
  // Après la reprise de l'album : ses cellules recopiées n'ont pas d'écouteur.
  _lierCommandesFiche(document.getElementById("eventDetailContent"), ev.id);
  const _champCommentaire = document.getElementById("eventCommentInput");
  if (_champCommentaire) _champCommentaire.addEventListener("keypress", function (event) { if (event.key === "Enter") addEventComment(ev.id); });
  // Moyenne des notes : seulement pour un événement terminé (avant, il n'y a rien
  // à noter — autant s'épargner la requête sur le chemin chaud).
  if (over) _loadEventRatings(ev.id);
  if (over && !cancelled && _canManageEvent(ev) && !_memoRerendu) _loadEventRetours(ev.id);
  _refreshEventDetailCta(ev, joined);

  const shareBtn = document.getElementById("eventDetailShareBtn");
  if (shareBtn) {
    // LOT-12 (PAR-C12) : la MÊME icône que les autres portes (nœuds), pas un mot.
    shareBtn.innerHTML = shareIconSvg(20);
    shareBtn.onclick = function() { shareEvent(id); };
  }

  const page = document.getElementById("eventDetailPage");
  // Une aide déjà ancrée sur le fil flotterait par-dessus la fiche et ses
  // rappels. La retirer sans déclencher l'aide suivante du fil.
  if (!_isRerender && _estAideDuFil(document.querySelector(".passio-hint")?.getAttribute("data-hint"))) fermerHint(false);
  page.style.display = "flex";
  if (_memoRerendu) _ficheRestaurerApresRerendu(_memoRerendu);
  else page.scrollTop = 0;
  _ficheDialogue(page, ev, _isRerender);
  _suivrePresencesOuvertes(ev);
  if (!_isRerender && _canManageEvent(ev) && window._supaReal && _compteAuthReel()
      && (state.userEvents || []).some(e => e && e.id === id)) {
    _relireSortieOrganisee(id);
  }
  // Le sujet privé de la discussion de l'activité (`fil:<id>`, app-08).
  try { if (typeof _filsRtReconcilier === "function") _filsRtReconcilier(); } catch (e) {}

}

// Ce que la personne était en train de faire dans la fiche ouverte (sujet 195).
function _ficheMemoAvantRerendu(id) {
  const page = document.getElementById("eventDetailPage");
  const champ = document.getElementById("eventCommentInput");
  const album = document.getElementById("eventAlbum");
  // « Chargement… » : la lecture de l'ouverture n'a pas fini, on la relance.
  const albumCharge = !!album && !/Chargement/.test(album.textContent || "");
  return {
    id, scroll: page ? page.scrollTop : 0,
    brouillon: champ ? champ.value : "",
    focus: !!champ && document.activeElement === champ,
    debut: champ ? champ.selectionStart : null, fin: champ ? champ.selectionEnd : null,
    commentairesLus: Array.isArray((window._eventCommentsCache || {})[id]),
    album: album && albumCharge ? album.innerHTML : null,
  };
}
// Rejoué aussitôt PUIS après la réorganisation de UI-4B, qui déplace les nœuds
// au tour suivant (`setTimeout` : un déplacement fait perdre le focus, et la
// hauteur change). `setTimeout` et non rAF, pour la même raison qu'UI-4B.
function _ficheRestaurerApresRerendu(memo) {
  const poser = () => {
    const page = document.getElementById("eventDetailPage");
    if (!page || window._openEventDetailId !== memo.id || page.style.display === "none") return;
    const champ = document.getElementById("eventCommentInput");
    if (champ && memo.brouillon && !champ.value) champ.value = memo.brouillon;
    if (champ && memo.focus && document.activeElement !== champ) {
      try { champ.focus({ preventScroll: true }); if (memo.debut != null) champ.setSelectionRange(memo.debut, memo.fin); } catch (e) {}
    }
    page.scrollTop = memo.scroll;
  };
  poser();
  setTimeout(() => setTimeout(poser, 0), 0);
}

function _refreshEventDetailCta(ev, joined) {
  const cta = document.getElementById("eventDetailCta");
  if (!cta) return;
  if (_eventIsCancelled(ev)) {
    cta.innerHTML = `<button class="btn ghost block" disabled>Activité annulée</button>`;
    return;
  }
  if (_eventIsOver(ev)) {
    cta.innerHTML = `<button class="btn primary block" data-fiche-cmd="souvenir">Partager mon expérience</button>`;
    _lierCommandesFiche(cta, ev.id);
    return;
  }
  const spotsLeft = ev.maxAttendees ? ev.maxAttendees - _nbInscrits(ev, "going") : null;
  const isFull = spotsLeft !== null && spotsLeft <= 0 && !joined;
  cta.innerHTML = `
    <button class="btn ${joined ? "ghost" : "primary"} block" ${isFull ? "disabled" : ""} data-fiche-cmd="rejoindre">
      ${joined ? "✓ Inscrit — Se désinscrire" : isFull ? "Complet" : "+ Rejoindre"}
    </button>
  `;
  _lierCommandesFiche(cta, ev.id);
}

// Action 09 (audit de sécurité) : aucune commande de la fiche n'est écrite dans
// le HTML. `data-fiche-cmd` ne nomme qu'une entrée de la table FERMÉE ci-dessous,
// jamais une fonction ; l'activité vient de la fermeture du rendu, un profil ou
// une publication d'un attribut de donnée lu en texte. Chaque rendu repeint ses
// nœuds par `innerHTML` : on relie à chaque fois, une seule fois par nœud. Les
// commandes non natives portent role="button" et tabindex="0" : le délégué
// clavier commun (app-08e) les active, sans second keydown ici.
function _lierCommandesFiche(racine, evId) {
  if (!racine || !racine.querySelectorAll) return;
  racine.querySelectorAll("[data-fiche-cmd]").forEach(function (el) {
    if (el._ficheCmdLiee) return;
    el._ficheCmdLiee = true;
    el.addEventListener("click", function (event) { _clicCommandeFiche(event, el, evId); });
  });
}

function _clicCommandeFiche(event, el, evId) {
  switch (el.getAttribute("data-fiche-cmd")) {
    case "calendrier": downloadEventIcs(evId); return;
    case "inviter": openEventInvite(evId); return;
    case "gerer": openEventManage(evId); return;
    case "discussion": openEventChat(evId); return;
    case "pointer": checkInEvent(evId); return;
    case "code-accueil": openCheckinCodeEntry(evId); return;
    case "qr-accueil": openEventCheckinQr(evId); return;
    case "souvenir": shareEventExperience(evId); return;
    case "partager": event.stopPropagation(); shareEvent(evId); return;
    case "commenter": addEventComment(evId); return;
    case "signaler": reportEvent(evId); return;
    case "rejoindre": toggleJoinEventDetail(evId); return;
    case "retirer-souvenir": retirerSouvenirStudio(); return;
    case "profil": openUserProfile(el.getAttribute("data-fiche-profil") || "me"); return;
    case "post": { const pid = el.getAttribute("data-fiche-post"); if (pid) openPost(pid); return; }
  }
}

// Récap d'après-événement : ouvre le Studio pré-rempli avec le contexte de
// l'événement. C'est le chaînon manquant entre « je participe » et « je partage
// mon contenu » — le cœur de la promesse PASSIO. Le post publié sera rattaché à
// l'événement (window._pendingEventPost, lu par publishPost) et remontera dans
// son album.
// LOT-12 (audit UX/UI du 2026-11-10, PAR-C16) — LE SOUVENIR SE VOIT. Le Studio
// s'ouvrait rattaché à l'album PUBLIC de l'activité sans le dire, et le marqueur
// survivait : quitter le Studio puis publier autre chose rattachait cette autre
// publication à l'album. Un bandeau le dit, une croix le retire, et quitter le
// Studio l'efface (goTo, app-02).
function _peindreSouvenirStudio() {
  var ancien = document.getElementById("studioSouvenir");
  var id = window._pendingEventPost;
  if (!id) { if (ancien) ancien.remove(); return; }
  var ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e.id === id; });
  if (!ev) { if (ancien) ancien.remove(); return; }
  var ta = document.getElementById("postText");
  if (!ta || !ta.parentNode) return;
  var b = ancien || document.createElement("div");
  b.id = "studioSouvenir";
  b.className = "studio-souvenir";
  b.setAttribute("role", "status");
  b.innerHTML = '<span class="studio-souvenir-texte"></span><button type="button" class="studio-souvenir-retirer" aria-label="Ne pas l\'ajouter à l\'album" data-fiche-cmd="retirer-souvenir">×</button>';
  _lierCommandesFiche(b, id);
  b.querySelector(".studio-souvenir-texte").textContent = "Souvenir de « " + (ev.title || "l'activité") + " » — ira dans l'album de l'activité";
  if (!ancien) ta.parentNode.insertBefore(b, ta);
}
function retirerSouvenirStudio() {
  window._pendingEventPost = null;
  _peindreSouvenirStudio();
  toast("Ta publication n'ira pas dans l'album");
}

function shareEventExperience(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  closeEventDetail();
  window._pendingEventPost = id;
  // 2026-12-15 : plus de ligne « 📍 Titre · Ville (date) » pré-remplie — la carte
  // de la sortie (ui-v3-passerelle, `construireVoirActivite`) la montre déjà sous
  // la publication, et la ligne se lisait comme une localisation.
  // Lot UI-3 coupé (kill switch) : pas de carte, donc la ligne reste le seul repère.
  const carteSortieActive = !!(window.PassioUIV3 && typeof PassioUIV3.isEnabled === "function" && PassioUIV3.isEnabled());
  const d = fmtEventDate(ev.date);
  const prefill = carteSortieActive ? "" : `📍 ${ev.title}${ev.city ? " · " + ev.city : ""} (${d.day} ${d.month})\n\n`;
  definirPassionStudioHorsProfil(null);   // celle d'une publication abandonnée ne classe pas ce souvenir
  goTo("studio");
  setTimeout(() => {
    try { _peindreSouvenirStudio(); } catch (e) {}
    const ta = document.getElementById("postText") || document.querySelector("#screen-studio textarea");
    const accroche = document.getElementById("postAccroche");
    if (accroche) accroche.value = ""; // celle d'une autre publication ne part pas avec ce souvenir
    if (ta) { ta.value = prefill; ta.focus(); ta.dispatchEvent(new Event("input", { bubbles: true })); }
    // ⚠️ AFFECTER `select.value` AVEC UNE VALEUR SANS <option> NE LÈVE PAS :
    // le select passe silencieusement à la chaîne vide. Le `try/catch` qui
    // entourait cette ligne n'attrapait donc rien — il ne pouvait rien attraper.
    //
    // `#postPassion` ne contient QUE les passions des profils de l'utilisateur
    // (`renderStudio`). Partager le souvenir d'une activité dont la passion n'est
    // pas l'une des siennes vidait donc le champ, et `publishPost` publiait le
    // post avec `passion: ""`. Conséquence mesurée : le fil est filtré par défaut
    // sur les passions de l'utilisateur (`migrerInteretsDepuisProfils`), si bien
    // que le souvenir était **invisible dans le fil de son propre auteur** — et
    // partait en base sans provenance. Aucun message, aucune erreur.
    //
    // On ne force donc la valeur que si l'option existe réellement ; sinon on
    // laisse celle que `renderStudio` a déjà posée (le profil actif).
    const sel = document.getElementById("postPassion");
    if (sel && ev.passion) {
      const avant = sel.value;
      sel.value = ev.passion;
      if (sel.value !== ev.passion) sel.value = avant;
    }
    toast("Ajoute tes photos et raconte !");
  }, 250);
}

// ===== Album de l'activité =====
// Les posts publiés via « Partager mon expérience » (colonne posts.event_id),
// fusionnés avec mes posts locaux pas encore synchronisés.
async function _loadEventAlbum(eventId) {
  const box = document.getElementById("eventAlbum");
  if (!box) return;
  const lecteur = MY_UID;
  const generation = _profileCacheGeneration;
  const requete = {};
  box._requeteAlbum = requete;
  const locaux = (state.userPosts || []).filter(p => p.eventId === eventId).map(p => ({
    id: p.id, image: projectionHeritageLecture().candidat(p.image) ? null : (p.image || null),
    text: p.text || "", authorName: p.authorName || "Moi",
  }));
  let distants = [];
  if (window._supaReal && typeof supaLoadEventPosts === "function") {
    try {
      distants = await supaLoadEventPosts(eventId) || [];
    } catch (e) {
      if (typeof diagLog === "function") diagLog("album", "lecture_distante_indisponible");
    }
  }
  if (MY_UID !== lecteur || _profileCacheGeneration !== generation || window._openEventDetailId !== eventId ||
      document.getElementById("eventAlbum") !== box || box._requeteAlbum !== requete) return;
  // Les lignes synchronisées portent le résultat de la projection privée, y compris un refus.
  const synchronises = new Set(distants.map(p => p.id));
  const items = locaux.filter(p => !synchronises.has(p.id)).concat(distants);
  if (!items.length) {
    box.innerHTML = '<div class="event-album-empty">Aucune photo pour l\'instant — sois le premier à partager ton expérience.</div>';
    return;
  }
  box.innerHTML = items.slice(0, 12).map(p => p.image
    ? `<div class="event-album-cell" role="button" tabindex="0" data-fiche-cmd="post" data-fiche-post="${escapeHtml(p.id)}">
         <img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(passioThumb(passioMediaProteges.route(p.image,{type:"posts",id:p.id}), 400))}="${safeUrlAttr(passioThumb(passioMediaProteges.route(p.image,{type:"posts",id:p.id}), 400))}" alt=""/>
       </div>`
    : `<div class="event-album-cell is-text" role="button" tabindex="0" data-fiche-cmd="post" data-fiche-post="${escapeHtml(p.id)}">
         <span>${escapeHtml((p.text || "").slice(0, 60))}</span>
       </div>`
  ).join("");
  _lierCommandesFiche(box, eventId);
}

// ===== Événements récurrents =====
// Les occurrences sont de VRAIS événements partageant un `seriesId` : chacune a
// ses inscrits, ses commentaires et sa discussion, et tout le reste de l'app
// (filtres, carte, rappels) fonctionne sans cas particulier.
const RECURRENCE_LABELS = {
  none: "Une seule fois", weekly: "Chaque semaine",
  biweekly: "Une semaine sur deux", monthly: "Chaque mois",
};
const RECURRENCE_STEP_DAYS = { weekly: 7, biweekly: 14, monthly: 0 /* mois calendaire */ };
const RECURRENCE_MAX_OCCURRENCES = 12;

// ⚠️ LES DATES D'UNE SÉRIE SE COMPTENT AU CALENDRIER, PAS EN MILLISECONDES
// (2026-11-27). Deux défauts, mesurés :
//  · mensuel par `setMonth` : une série partie du 29, 30 ou 31 DÉBORDAIT sur le
//    mois suivant (31 janvier → 3 mars, 31 mars → 1er mai…) — un mois sauté,
//    et un jour qui dérive. Le jour est désormais RAMENÉ à la fin du mois
//    (31 janvier → 28 février → 31 mars) ;
//  · hebdomadaire / toutes les deux semaines par multiples de 24 h : au
//    changement d'heure (dernier dimanche de mars et d'octobre), toutes les
//    dates suivantes glissaient d'UNE HEURE — « tous les mardis à 19 h »
//    devenait 18 h ou 20 h. On avance de N JOURS de calendrier, l'heure
//    affichée reste celle choisie.
function _recurrenceDates(startTs, rule, count) {
  const out = [];
  if (!rule || rule === "none") return out;
  const depart = new Date(startTs);
  if (isNaN(depart.getTime())) return out;
  for (let i = 1; i < Math.min(count || RECURRENCE_MAX_OCCURRENCES, RECURRENCE_MAX_OCCURRENCES); i++) {
    let d;
    if (rule === "monthly") {
      const mois = depart.getMonth() + i;
      const dernierJour = new Date(depart.getFullYear(), mois + 1, 0).getDate();
      d = new Date(depart.getFullYear(), mois, Math.min(depart.getDate(), dernierJour),
        depart.getHours(), depart.getMinutes(), depart.getSeconds(), depart.getMilliseconds());
    } else {
      d = new Date(depart.getTime());
      d.setDate(d.getDate() + i * (RECURRENCE_STEP_DAYS[rule] || 7));
    }
    out.push(d.getTime());
  }
  return out;
}

function toggleJoinEventDetail(id) {
  toggleJoinEvent(id);
  const ev = allEvents().find(e => e.id === id);
  if (!ev) return;
  const joined = (state.user.joinedEvents || []).includes(id);
  _refreshEventDetailCta(ev, joined);
  // Refresh spots count
  const nbVenants = _nbParticipantsConfirmes(ev);
  const maxStr = ev.maxAttendees ? ` / ${ev.maxAttendees} max` : "";
  const titles = document.querySelectorAll(".event-detail-section-title");
  titles.forEach(t => { if (t.textContent.startsWith("Participants")) t.textContent = `Participants (${nbVenants}${maxStr})`; });
}

var _suiviPresences = null;
function _arreterSuiviPresences() {
  if (_suiviPresences) clearTimeout(_suiviPresences.timer);
  _suiviPresences = null;
}

function _suivrePresencesOuvertes(ev) {
  if (_suiviPresences && _suiviPresences.id === ev.id && _suiviPresences.uid === MY_UID && _suiviPresences.etat === state) return;
  _arreterSuiviPresences();
  if (!ev.fromSupabase || !_pointageServeur(ev) || !_canManageEvent(ev) || _eventIsCancelled(ev) || Date.now() > _eventEndAt(ev)) return;
  const suivi = { id: ev.id, uid: MY_UID, etat: state };
  _suiviPresences = suivi;
  const courant = () => {
    if (_suiviPresences !== suivi || state !== suivi.etat || MY_UID !== suivi.uid || window._openEventDetailId !== suivi.id) return null;
    const cible = _sortiePourParticipation(_findCanonicalEvent(suivi.id));
    return cible && _pointageServeur(cible) && _canManageEvent(cible) && !_eventIsCancelled(cible) && Date.now() <= _eventEndAt(cible) ? cible : null;
  };
  function programmer(cible) {
    const avantOuverture = cible.date - 3600000 - Date.now();
    const delai = avantOuverture > 0 ? Math.min(avantOuverture, 2147483647)
      : (typeof delaiDeleste === "function" ? delaiDeleste(12000) : 12000);
    suivi.timer = setTimeout(relire, delai);
  }
  async function relire() {
    try {
      if (!_canCheckIn(courant()) || document.hidden) return;
      const lu = await supaLireParticipants([suivi.id], "accueil participants");
      const cible = courant();
      if (!_canCheckIn(cible) || document.hidden) return;
      if (lu.listesLues) {
        cible.checkedIn = lu.checkedByEvent[suivi.id] || [];
        const presents = new Set(cible.checkedIn);
        document.querySelectorAll("#eventDetailPage [data-presence-membre]").forEach(avatar => {
          const marque = avatar.querySelector(".ev-here-dot");
          if (presents.has(avatar.dataset.presenceMembre)) {
            if (!marque) {
              const point = document.createElement("span");
              point.className = "ev-here-dot"; point.title = "Sur place"; point.textContent = "✅";
              avatar.appendChild(point);
            }
          } else if (marque) marque.remove();
        });
      }
      if (lu.comptesLus) cible.counts = lu.countsByEvent[suivi.id] || null;
      document.querySelectorAll("[data-presence-total]").forEach(el => {
        if (el.dataset.presenceTotal === suivi.id) el.textContent = _nbInscrits(cible, "checked_in") + " sur place";
      });
    } catch (e) {
      if (typeof diagLog === "function") diagLog("accueil participants : lecture interrompue");
    } finally {
      const cible = courant();
      if (cible) programmer(cible);
      else if (_suiviPresences === suivi) _arreterSuiviPresences();
    }
  }
  programmer(ev);
}

// ── LA FICHE EST UN DIALOGUE (2026-11-27, ergonomie h) ───────────────────────
// Plein écran, elle restait pour le clavier et le lecteur d'écran une simple
// <div> : le focus restait DERRIÈRE (sur la carte de la liste), Tab en sortait,
// et rien ne la nommait. Désormais : `role="dialog"`, `aria-modal`, le titre de
// l'activité pour nom, le focus posé DEDANS à l'ouverture, Tab qui boucle dans la
// fiche, Échap qui la ferme (UI-4B le fait déjà ; repli ici quand le lot est
// coupé), et le focus rendu au déclencheur à la fermeture.
// ⚠️ Aucun « focusin » global qui ramènerait le focus de force : d'autres
// surfaces (conversation, lecteurs, feuilles) s'ouvrent PAR-DESSUS la fiche hors
// de `#modalBackdrop`, et leur voler le focus les rendrait inutilisables.
var _ficheDeclencheur = null;
const FICHE_FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function _ficheFocusables(page) {
  return Array.prototype.filter.call(page.querySelectorAll(FICHE_FOCUSABLES), function (el) {
    return el.getClientRects().length > 0 && !el.closest("[hidden], [aria-hidden='true']");
  });
}
function _ficheDialogue(page, ev, rerendu) {
  if (!page) return;
  page.setAttribute("role", "dialog");
  page.setAttribute("aria-modal", "true");
  page.setAttribute("aria-label", (ev && ev.title) || "Activité");
  if (!page.hasAttribute("tabindex")) page.setAttribute("tabindex", "-1");
  if (!page._dialogueBranche) {
    page._dialogueBranche = true;
    page.addEventListener("keydown", function (e) {
      if (page.style.display === "none") return;
      if (e.key === "Tab") {
        const f = _ficheFocusables(page);
        if (!f.length) { e.preventDefault(); page.focus({ preventScroll: true }); return; }
        const premier = f[0], dernier = f[f.length - 1], actif = document.activeElement;
        if (e.shiftKey && (actif === premier || actif === page || !page.contains(actif))) { e.preventDefault(); dernier.focus(); }
        else if (!e.shiftKey && (actif === dernier || !page.contains(actif))) { e.preventDefault(); premier.focus(); }
        return;
      }
      if ((e.key === "Escape" || e.key === "Esc") && !e.defaultPrevented) {
        const modale = document.getElementById("modalBackdrop");
        if (modale && modale.classList.contains("active")) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) return;
        e.preventDefault();
        closeEventDetail();
      }
    });
  }
  if (rerendu) return;
  const actif = document.activeElement;
  if (actif && actif !== document.body && !page.contains(actif)) _ficheDeclencheur = actif;
  // Le focus entre dans la fiche, sans la faire défiler (elle s'ouvre en haut).
  setTimeout(function () {
    if (page.style.display === "none" || page.contains(document.activeElement)) return;
    const modale = document.getElementById("modalBackdrop");
    if (modale && modale.classList.contains("active")) return;
    try { page.focus({ preventScroll: true }); } catch (e) {}
  }, 0);
}

function closeEventDetail() {
  _vueRefusSortie = null;
  document.getElementById("confirmerArriveeApresAccord")?.remove();
  _arreterSuiviPresences();
  const page = document.getElementById("eventDetailPage");
  const etaitOuverte = !!(page && page.style.display && page.style.display !== "none");
  const focusDedans = !!(page && page.contains(document.activeElement));
  if (page) page.style.display = "none";
  window._openEventDetailId = null;
  // Le focus revient là d'où l'on est parti (ergonomie h) — seulement s'il était
  // encore dans la fiche : une fermeture provoquée par une autre surface ne le vole pas.
  const declencheur = _ficheDeclencheur;
  if (etaitOuverte) _ficheDeclencheur = null;
  if (etaitOuverte && (focusDedans || document.activeElement === document.body)
      && declencheur && declencheur.isConnected && declencheur.getClientRects().length) {
    try { declencheur.focus({ preventScroll: true }); } catch (e) {}
  }
  // `openEventDetails` posait bien une entrée — mais rien ne la reprenait à la
  // fermeture au doigt : chaque fiche consultée coûtait un appui « retour ».
  if (etaitOuverte && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
}

// Cadence de rappels des événements rejoints — J-7 / J-1 / H-2 (2026-07-21).
// Avant : UN seul rappel à J-1. Or les trois paliers ne servent pas la même chose,
// c'est la cadence standard d'Eventbrite/Luma : J-7 laisse le temps de s'organiser
// (ou de se désinscrire, ce qui libère une place), J-1 est le rappel classique, et
// H-2 est celui qui fait effectivement VENIR (« pars maintenant »).
// Chaque palier est notifié UNE fois : la dédup porte sur `<eventId>:<palier>` et
// non plus sur l'id seul, sinon le premier palier atteint bloquerait les suivants.
var EVENT_REMINDER_TIERS = [
  { key: "d7", ms: 7 * 86400000, label: "dans une semaine" },
  { key: "d1", ms: 24 * 3600000, label: "demain" },
  { key: "h2", ms: 2 * 3600000,  label: "dans 2 h" },
];

// LOT-7 (TRA-C15) : le jour d'une activité dit comme une personne le dirait.
function _quandRappel(ts, maintenant) {
  var j = joursCalendairesAvant(ts, maintenant);
  if (j <= 0) return "aujourd'hui";
  if (j === 1) return "demain";
  var d = new Date(ts);
  if (j < 7) return d.toLocaleDateString("fr-FR", { weekday: "long" });
  return "le " + d.getDate() + " " + d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "");
}

// Rang d'un palier : plus il est proche du départ, plus il est grand.
function _rangPalierRappel(cle) {
  for (var i = 0; i < EVENT_REMINDER_TIERS.length; i++) if (EVENT_REMINDER_TIERS[i].key === cle) return i;
  return -1;
}

// UN rappel par activité dans la cloche (2026-11-26, « je trouve qu'il y a trop
// de rappels ») : la même activité était rappelée SEPT fois en trois jours. Le
// plus récent reste ; les plus anciens de la même activité partent.
function _dedoublonnerRappelsCloche() {
  var l = state.notifications;
  if (!Array.isArray(l) || !l.length) return false;
  var vus = new Set(), gardees = [];
  // La cloche est triée du plus récent au plus ancien, mais on ne s'y fie pas.
  var tri = l.map(function (n, i) { return { n: n, i: i }; }).sort(function (a, b) {
    return ((b.n && b.n.createdAt) || 0) - ((a.n && a.n.createdAt) || 0) || a.i - b.i;
  });
  var retires = new Set();
  tri.forEach(function (x) {
    var n = x.n;
    if (!n || n.kind !== "event_reminder" || !n.refId) return;
    if (vus.has(n.refId)) retires.add(x.i); else vus.add(n.refId);
  });
  if (!retires.size) return false;
  l.forEach(function (n, i) { if (!retires.has(i)) gardees.push(n); });
  state.notifications = gardees;
  return true;
}

function _checkEventReminders() {
  try {
    var reminded = JSON.parse(localStorage.getItem("passio_event_reminded") || "[]");
    if (!Array.isArray(reminded)) reminded = [];
    var now = Date.now();
    var change = _dedoublonnerRappelsCloche();
    var joined = (state.user && state.user.joinedEvents) || [];
    var events = allEvents();

    if (joined.length) events.forEach(function (e) {
      if (joined.indexOf(e.id) === -1) return;
      if (_eventIsCancelled(e)) return;          // ne pas rappeler un événement annulé
      var diff = e.date - now;
      if (diff <= 0) return;

      // Le palier le PLUS PROCHE encore devant nous : à J-3 on veut « demain »
      // quand il arrivera, pas re-tirer le J-7 qu'on a manqué.
      var tier = null;
      for (var i = 0; i < EVENT_REMINDER_TIERS.length; i++) {
        if (diff <= EVENT_REMINDER_TIERS[i].ms) tier = EVENT_REMINDER_TIERS[i];
      }
      if (!tier) return;

      // ⚠️ LA MARQUE PORTE LA DATE (2026-11-28, sujet 137) : `<id>:<palier>` seule
      // était testée AVANT la garde « reportée » — une activité déplacée gardait
      // dans la cloche le rappel de l'ANCIENNE heure, et le palier ne se rejouait
      // pas. L'ancienne marque sans date reste valable tant qu'aucun rappel de la
      // cloche ne prouve un report (sinon chaque compte en recevrait un de plus).
      var ancienne = e.id + ":" + tier.key;
      var mark = ancienne + ":" + e.date;
      if (reminded.indexOf(mark) > -1) return;
      if (reminded.indexOf(ancienne) > -1) {
        var reportee = (state.notifications || []).some(function (n) {
          return n && n.kind === "event_reminder" && n.refId === e.id
            && n.dateActivite != null && n.dateActivite !== e.date;
        });
        if (!reportee) return;
      }
      // Seconde ceinture : la cloche elle-même. Un rappel de ce palier (ou d'un
      // palier plus proche) déjà présent pour cette activité vaut marque.
      var rang = _rangPalierRappel(tier.key);
      var dejaLa = (state.notifications || []).some(function (n) {
        return n && n.kind === "event_reminder" && n.refId === e.id
          && (n.palier
            // Une activité REPORTÉE n'est pas la même échéance : l'ancien rappel ne la tait pas.
            ? _rangPalierRappel(n.palier) >= rang && (n.dateActivite == null || n.dateActivite === e.date)
            : String(n.id) === "rappel_" + ancienne);
      });
      if (dejaLa) { reminded.push(mark); return; }

      // LOT-7 (audit UX/UI du 2026-11-10, TRA-C15) : le palier dit QUAND rappeler,
      // jamais ce qu'on affiche. Une activité à 26 h tombait dans le palier d7 et
      // recevait « dans une semaine » ; on compose la date RÉELLE, en jours de
      // calendrier : « aujourd'hui », « demain », « samedi », « le 20 nov. ».
      var when = _quandRappel(e.date, now);
      // Le rappel précédent de la même activité laisse la place au nouveau.
      if (Array.isArray(state.notifications)) {
        state.notifications = state.notifications.filter(function (n) {
          return !(n && n.kind === "event_reminder" && n.refId === e.id);
        });
      }
      // `event_reminder` + `refId` : toucher le rappel dans la cloche ouvre
      // l'activité (openNotifTarget), au lieu d'une ligne inerte. L'identifiant
      // est DÉTERMINISTE (`rappel_<activité>:<palier>`) : pushNotification ignore un doublon.
      if (typeof pushNotification === "function") {
        pushNotification("Rappel : <b>" + escapeHtml(e.title) + "</b> " + when
          + " à " + _eventTimeLabel(e)
          + (e.city ? " · " + escapeHtml(e.city) : ""), "⏰", "me", { kind: "event_reminder", refId: e.id, id: "rappel_" + ancienne });
        var posee = (state.notifications || [])[0];
        if (posee && posee.id === "rappel_" + ancienne) { posee.palier = tier.key; posee.dateActivite = e.date; }
      }
      change = true;
      reminded.push(mark);
    });

    // LE DÉFAUT du 2026-11-26 : la purge retirait la marque d'une activité
    // ABSENTE de `allEvents()` — or au démarrage, les activités du serveur ne
    // sont pas encore relues (`rafraichirEvenements` est asynchrone). Marque
    // effacée au démarrage suivant, rappel reposé au suivant : sept rappels de
    // la même activité. Une marque ne part que si son activité est CONNUE et
    // passée depuis plus de 7 jours ; la liste reste bornée.
    reminded = reminded.filter(function (mark) {
      var id = String(mark).split(":")[0];
      var ev = events.find(function (x) { return x.id === id; });
      return !ev || ev.date > now - 7 * 86400000;
    });
    if (reminded.length > 300) reminded = reminded.slice(-300);
    localStorage.setItem("passio_event_reminded", JSON.stringify(reminded));
    if (change) {
      try { saveState(); } catch (_) {}
      try { if (typeof renderBell === "function") renderBell(); } catch (_) {}
    }
  } catch (e) { try { diagLog("rappels : " + (e && e.message)); } catch (_) {} }
  // Le passage est daté : il ARME la relance ci-dessous (jamais avant le premier
  // passage de supaInit, qui juge sur `joinedEvents` hydraté).
  window._rappelsPasseA = Date.now();
}
// ⚠️ LE RAPPEL ÉTAIT CALCULÉ AU DÉMARRAGE SEULEMENT (2026-11-27, sujet 138) : une
// PWA laissée ouverte (ou mise en arrière-plan, jamais rechargée) ne voyait
// jamais s'ouvrir le palier J-7 — supaInit n'est pas rappelé pour un compte déjà
// connecté au lancement. Une relance bornée : au retour au premier plan et toutes
// les 15 min, pas plus d'une fois par 10 min. `_checkEventReminders` est
// idempotente (marques + identifiant déterministe `rappel_<id>:<palier>`).
var RAPPELS_RELANCE_MIN_MS = 10 * 60 * 1000;
function _rappelsRelancer() {
  try {
    if (!window._rappelsPasseA) return;                       // pas encore armé
    if (typeof document !== "undefined" && document.hidden) return;
    if (Date.now() - window._rappelsPasseA < RAPPELS_RELANCE_MIN_MS) return;
    _checkEventReminders();
  } catch (e) { try { diagLog("rappels : relance — " + (e && e.message)); } catch (_) {} }
}
try {
  document.addEventListener("visibilitychange", function () { if (!document.hidden) _rappelsRelancer(); });
  window.addEventListener("pageshow", _rappelsRelancer);
  setInterval(_rappelsRelancer, 15 * 60 * 1000);
} catch (e) {}
// ⚠️ Ce rappel-ci ne vit que DANS LA PAGE : appli fermée, il ne part pas. Les
// paliers J-1 et H-2 partent AUSSI du serveur, en push (veille de pilotage,
// supabase/functions/_shared/rappels.js, 2026-10-05) ; la cloche garde J-7.

