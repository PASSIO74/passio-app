// Les passions sous lesquelles ce compte peut organiser : LES SIENNES, ET
// ELLES SEULES (demande de Benjamin, 2026-11-15 : « quand je crée une activité
// il faut afficher seulement les passions sélectionnées dans le profil »).
// Le catalogue publiable n'est plus qu'un REPLI, quand aucune passion du compte
// ne peut aboutir (compte sans passion, référentiel pas encore arrivé, hors
// ligne) : un `<select>` vide rendrait la création impossible. La liste rendue
// porte alors `repli = true`, et le repeint du référentiel la remplace dès que
// les passions du compte sont résolues.
//
// ⚠️ `passionById` NE REND JAMAIS `null` — sur un identifiant qu'il ne connaît
// pas encore il rend « Passion ». On garde alors l'identifiant, qui dit au moins
// de quoi il s'agit, plutôt qu'un libellé générique répété autant de fois.
// ⚠️ NE PROPOSER QUE CE QUI PEUT ABOUTIR (« sortie A », 2026-08-30). La
// première version de ce correctif poussait `state.user.profiles` TEL QUEL :
//   · les passions ARCHIVÉES remontaient en tête, avec le « ✦ » qui dit
//     « c'est la tienne » — alors que « Mes passions » doit dire la même chose
//     partout (`passionsVivantes`), ce que le même lot respecte dans app-05 ;
//   · une passion `custom_*` était proposée puis REFUSÉE par `submitEvent`
//     après que le formulaire entier a été rempli. C'est exactement ce que la
//     sortie A avait fermé : on cesse de proposer là où ça ne peut pas aboutir.
//
// ⚠️ MAIS `estPassionCanonique` SEULE RAMÈNERAIT LES 19. Elle lit
// `_referentielPassions`, que remplit `chargerReferentielPassions` (app-02) —
// un mécanisme DISJOINT de `PassioPassions.charger()`, qui ne remplit que le
// JSON d'affichage. Mesuré : référentiel plat chargé, `estPassionCanonique`
// rend encore `false`. On accepte donc AUSSI ce que le référentiel plat connaît
// (hors repli hors ligne, qui fabrique ses entrées depuis les profils locaux) :
// il est le miroir de la table `passions`, donc la passion existe et
// `chargerReferentielPassions` la validera.
function _irlPassionPlateConnue(id) {
  try {
    var m = window.PassioPassions;
    if (!m || !m.actif() || !m.pret() || m.horsLigne()) return null;
    var p = m.parId(id);
    return (p && p.id) ? p : null;
  } catch (e) {
    try { diagLog("irl passion plate " + (e && e.message ? e.message : e)); } catch (_) {}
    return null;
  }
}

function _irlPassionsOrganisables(myPassionIds) {
  var out = [];
  var vus = Object.create(null);
  function pousser(id, meta) {
    if (!id || vus[id]) return;
    vus[id] = 1;
    out.push({
      id: id,
      emoji: (meta && meta.emoji) || "\u2728",
      label: (meta && meta.label && meta.label !== "Passion") ? meta.label : id,
    });
  }
  (myPassionIds || []).forEach(function (id) {
    var plate = _irlPassionPlateConnue(id);
    var canonique = false;
    try { canonique = (typeof estPassionCanonique === "function") && estPassionCanonique(id); }
    catch (e) { try { diagLog("irl canonique " + (e && e.message ? e.message : e)); } catch (_) {} }
    if (!plate && !canonique) return;          // ne peut pas aboutir : on ne la propose pas
    var meta = plate;
    if (!meta) { try { meta = (typeof passionById === "function") ? passionById(id) : null; } catch (e) { meta = null; } }
    pousser(id, meta);
  });
  if (out.length) return out;                  // les miennes suffisent : rien d'autre
  try { passionsPubliables().forEach(function (p) { pousser(p.id, p); }); }
  catch (e) { try { diagLog("irl passionsPubliables " + (e && e.message ? e.message : e)); } catch (_) {} }
  out.repli = true;
  return out;
}

// ⚠️ DEUX MÉCANISMES DISJOINTS, ET LE COMMENTAIRE D'ORIGINE LES CONFONDAIT —
// une affirmation qui aurait décidé d'un geste plus tard.
//   · `PassioPassions.charger()` remplit le JSON d'AFFICHAGE (libellés, emoji) ;
//   · `chargerReferentielPassions()` (app-02) remplit `_referentielPassions`,
//     la liste blanche que `requiredCanonicalPassion` consulte à l'ENREGISTREMENT.
// Mesuré : référentiel plat chargé, `estPassionCanonique` rend encore `false`.
// On demande donc les DEUX à l'ouverture — sinon le `<select>` propose une
// passion que « Publier » refuse, là où avant elle n'était pas proposée du tout.
// Jamais au démarrage : l'invariant « 568 Ko hors du chemin critique » tient.
function _irlAssurerReferentielPassions(myPassionIds) {
  // La liste blanche de publication, indépendamment du référentiel d'affichage.
  try { if (typeof chargerReferentielPassions === "function") chargerReferentielPassions(); }
  catch (e) { try { diagLog("irl referentiel canonique " + (e && e.message ? e.message : e)); } catch (_) {} }
  try {
    var m = window.PassioPassions;
    if (!m || !m.actif() || m.pret()) return;
    m.charger().then(function () {
      var sel = document.getElementById("evPassion");
      if (!sel) return;
      var choix = sel.value;
      var liste = _irlPassionsOrganisables(myPassionIds);
      var present = liste.some(function (x) { return x.id === choix; });
      // Le formulaire s'était ouvert sur le catalogue de REPLI (les passions du
      // compte n'étaient pas encore résolues) : maintenant qu'elles le sont, la
      // liste se réduit à elles, même si l'option retenue par défaut n'en est pas.
      var sortDuRepli = sel.getAttribute("data-repli") === "1" && !liste.repli;
      if (choix && !present && !sortDuRepli) return;
      if (!present) choix = liste.length ? liste[0].id : "";
      sel.innerHTML = liste.map(function (p) {
        return '<option value="' + escapeHtml(p.id) + '"' + (p.id === choix ? " selected" : "") + ">"
          + escapeHtml(p.emoji) + " " + escapeHtml(p.label) + "</option>";
      }).join("");
      if (liste.repli) sel.setAttribute("data-repli", "1"); else sel.removeAttribute("data-repli");
      sel.value = choix;
    }).catch(function (e) { try { diagLog("irl referentiel " + (e && e.message ? e.message : e)); } catch (_) {} });
  } catch (e) { try { diagLog("irl referentiel " + e.message); } catch (_) {} }
}

function openCreateEvent(editId, passionSouhaitee) {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("activite")) return;
  // Repartir d'une origine vierge : un marqueur laissé par un brouillon
  // abandonné ne doit pas être attribué à CETTE création. Le pont repose le
  // sien juste après (feedIrlBridgeOpen → openCreateEvent → prefill).
  feedIrlBridgeConsumeOrigin();
  // Une invitation de conversation n'appartient qu'au formulaire qui l'a posée :
  // un nouveau formulaire repart sans destinataire (`poserInvitationFormulaire`
  // la repose juste après, quand on vient d'une conversation).
  window._evInviteCtx = null;
  const ed = editId ? _findCanonicalEvent(editId) : null;
  if (editId && !ed) { toast("Activité introuvable"); return; }
  // Seule la feuille « Gérer » mène ici, et elle est gardée — mais la garde vit
  // désormais dans CHAQUE geste de gestion (2026-11-27) : appelé d'ailleurs, le
  // formulaire d'édition s'ouvrait sur l'activité d'autrui.
  if (editId && !_canManageEvent(ed)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // Le point appartient au LIEU qu'il désigne (`_evSignatureLieu`) : retaper la
  // ville, le code postal ou l'adresse le périme (voir `submitEvent`).
  // `_evPointValide` et non `ed.lat` : une coordonnée 0 est une coordonnée.
  const _pointEd = !!ed && _evPointValide(ed.lat, ed.lng);
  window._evPickedCoords = _pointEd ? { lat: ed.lat, lng: ed.lng, lieu: _evSignatureLieu(ed.city, ed.postalCode, ed.address) } : null;
  // Le nom de lieu que le formulaire a POSÉ lui-même (préremplissage, puis chaque
  // choix dans la recherche) : `_evPlacePick` ne vide que celui-là, jamais un nom tapé.
  window._evLieuNomPose = ed ? String(ed.venue || "") : "";

  // 🔁 REVIREMENT DU 2026-11-15 (demande de Benjamin) : SEULES les passions du
  // profil sont proposées. Organiser dans une autre passion = l'ajouter d'abord
  // dans « Gérer mes passions ». Le « ✦ » (« c'est la tienne ») a disparu avec
  // le catalogue : tout ce qui est listé est à soi.
  // ⚠️ LES PASSIONS ARCHIVÉES N'EN SONT PLUS : `passionsVivantes()` (app-06) est
  // la seule définition de « mes passions » — une passion rangée n'est pas proposée.
  const profilsOrganisateur = (typeof passionsVivantes === "function")
    ? passionsVivantes()
    : (state.user.profiles || []).filter(pr => !pr.archived);
  const myPassionIds = profilsOrganisateur.map(pr => pr && pr.passion).filter(Boolean);
  // ⚠️ SORTIE A : `events.passion_id` porte la même clé étrangère que `posts`.
  // ⚠️ NE PAS RECLASSER EN SILENCE. Si l'activité éditée porte une passion
  // absente du catalogue publiable, aucune `<option>` ne serait marquée
  // `selected` — le navigateur retiendrait alors l'option 0, et
  // `submitEvent` écrirait cette passion-là sans un mot. On réinjecte donc la
  // passion d'origine dans la liste : elle reste visible, elle reste
  // sélectionnée, et le garde de `submitEvent` peut faire son travail en
  // affichant un message au lieu de reclasser dans le dos de l'organisateur.
  const _passionEditee = editId ? (ed && ed.passion) : null;
  // ⚠️ ON NE POUVAIT ORGANISER QUE DANS 19 PASSIONS (2026-09-12). Sur le MÊME
  // écran, la barre de filtres cherche parmi les 5 001 du référentiel plat
  // (`ouvrirRecherchePassionIRL`) — mais ce `<select>` listait
  // `passionsPubliables()`, c'est-à-dire `allPassions()` filtré, donc le socle
  // embarqué. Un compte dont la seule passion est « Ski alpin » pouvait FILTRER
  // les rencontres de ski et n'avait aucun moyen d'en ORGANISER une.
  //
  // Que le mode ÉDITION réinjecte déjà la passion d'origine (juste en dessous)
  // prouve que le manque était connu : il n'avait été rustiné que côté édition.
  //
  // Les passions DU COMPTE passent donc en tête, résolues par `passionById`
  // (qui sait retomber sur `PassioPassions.parId`), puis le catalogue publiable.
  const _pubs = _irlPassionsOrganisables(myPassionIds);
  const _repli = !!_pubs.repli;
  if (!editId && passionSouhaitee && !profilsOrganisateur.some(p => p && !p.archived && !p._parDefaut && p.passion === passionSouhaitee)) {
    const nom = escapeHtml(passionById(passionSouhaitee).label);
    openModal(`<div class="modal-title">Proposer une sortie</div>
      <p class="modal-subtitle">Ajoute ${nom} à tes passions ou réactive-la sur ton profil pour organiser cette sortie.</p>
      <button type="button" class="btn primary block" data-ev-gerer-passions="1">Gérer mes passions</button>`);
    // Action 09 : écouteur posé sur le bouton de CE rendu (aucun script dans le HTML).
    const _gerer = document.querySelector("#modalContent button[data-ev-gerer-passions]");
    if (_gerer) _gerer.addEventListener("click", function () { ouvrirGestionPassions(); });
    return;
  }
  if (_passionEditee && !_pubs.some(function (x) { return x.id === _passionEditee; })) {
    const _pOrig = (typeof passionById === "function") ? passionById(_passionEditee) : null;
    // Une activité créée sous une passion retirée du profil depuis reste
    // publiable : seule une passion que « Enregistrer » refusera le dit.
    let _publiable = !!_irlPassionPlateConnue(_passionEditee);
    try { _publiable = _publiable || ((typeof estPassionCanonique === "function") && estPassionCanonique(_passionEditee)); }
    catch (e) { try { diagLog("irl canonique " + (e && e.message ? e.message : e)); } catch (_) {} }
    _pubs.push({ id: _passionEditee, emoji: (_pOrig && _pOrig.emoji) || "✨",
                 label: ((_pOrig && _pOrig.label && _pOrig.label !== "Passion") ? _pOrig.label : _passionEditee) + (_publiable ? "" : " (non publiable)") });
  }
  const sortedPassions = _pubs.slice().sort((a, b) =>
    (myPassionIds.includes(a.id) ? 0 : 1) - (myPassionIds.includes(b.id) ? 0 : 1));
  const selPassion = ed ? ed.passion : passionSouhaitee || "";
  const passionOptions = sortedPassions
    .map(p => `<option value="${escapeHtml(p.id)}"${p.id === selPassion ? " selected" : ""}>${escapeHtml(p.emoji)} ${escapeHtml(p.label)}</option>`).join("");

  const eventTypes = ["Atelier", "Jam session", "Concert", "Exposition", "Sport & activité", "Randonnée", "Dégustation", "Book club", "Cours", "Marché", "Soirée", "Rencontre", "Conférence", "Compétition", "Autre"];
  // ⚠️ NE PAS RECLASSER EN SILENCE, ICI NON PLUS (2026-11-27). Un type ou une durée
  // hors de ces listes (écrits par une autre porte, ou une liste qui a changé) ne
  // marquait aucune `<option>` : le navigateur retenait la première — « Atelier »,
  // « 1 h » — et corriger une faute dans le titre réécrivait le type et l'heure de
  // fin. Même remède que pour la passion : la valeur d'origine reste dans la liste.
  if (ed && ed.eventType && !eventTypes.includes(ed.eventType)) eventTypes.push(String(ed.eventType));
  const typeOptions = eventTypes.map(t => `<option value="${escapeHtml(t)}"${ed && ed.eventType === t ? " selected" : ""}>${escapeHtml(t)}</option>`).join("");
  const dureesH = [1, 2, 3, 4, 6, 8, 12, 24];
  const _dureeBrute = ed ? (_eventEndAt(ed) - ed.date) / 3600000 : null;
  const dureeEd = ed ? (Math.abs(_dureeBrute - Math.round(_dureeBrute)) < 0.001 ? Math.round(_dureeBrute) : _dureeBrute) : null;
  if (dureeEd !== null && dureeEd > 0 && !dureesH.includes(dureeEd)) { dureesH.push(dureeEd); dureesH.sort((a, b) => a - b); }
  const _dureeLibelle = (h) => h === 24 ? "Journée"
    : Number.isInteger(h) ? h + " h"
    : (Math.floor(h) ? Math.floor(h) + " h " : "") + String(Math.round((h - Math.floor(h)) * 60)).padStart(Math.floor(h) ? 2 : 1, "0") + (Math.floor(h) ? "" : " min");
  // ⚠️ `v()` ÉCHAPPE DÉJÀ. Ne jamais l'envelopper dans un second
  // `escapeHtml()` : dix champs l'étaient, et le formulaire d'édition
  // affichait « Café d&#39;Or » au lieu de « Café d'Or ». Pire, la valeur
  // corrompue était RÉENREGISTRÉE au premier « Enregistrer », donc la
  // corruption s'aggravait à chaque édition (`&#39;` puis `&amp;#39;`…).
  // Le textarea `evDesc` était le seul appel correct — il sert de témoin.
  const v = (x, d) => escapeHtml(String(ed && ed[x] != null && ed[x] !== "" ? ed[x] : (d == null ? "" : d)));
  // Date pré-remplie DANS le markup (et non via un setTimeout après ouverture) :
  // le champ était vide pendant les premières millisecondes et une soumission
  // rapide échouait sur « Choisis une date ».
  const _localDay = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const dateValue = ed ? _localDay(ed.date) : _localDay(Date.now() + 7 * 86400000);

  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">${editId ? "Modifier l'activité" : "Créer une activité"}</div>
    <div class="modal-subtitle">${editId ? "Les inscrits seront prévenus de tes changements." : "Rejoins ou crée des moments réels avec ta communauté."}</div>

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Photo de couverture</div>
    <div id="evCoverPreviewWrap" aria-describedby="evCoverVisibiliteNote" style="width:100%;height:140px;border-radius:14px;overflow:hidden;background:linear-gradient(135deg,#4c1d95,#7c3aed);display:flex;align-items:center;justify-content:center;margin-bottom:10px;position:relative;cursor:pointer;">
      <img loading="lazy" decoding="async" id="evCoverPreviewImg" src="" alt="" style="display:none;width:100%;height:100%;object-fit:cover;position:absolute;inset:0;"/>
      <div id="evCoverPreviewPlaceholder" style="text-align:center;color:rgba(255,255,255,0.85);">
        <div style="font-size:12px;font-weight:700;">Appuie pour choisir une photo</div>
        <div style="font-size:10px;opacity:0.7;margin-top:2px;">JPG, PNG — recommandé 1200×400</div>
      </div>
      <input type="file" id="evCoverFile" accept="image/*" aria-describedby="evCoverVisibiliteNote" style="display:none;"/>
      <button id="evCoverRemoveBtn" style="display:none;position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.5);border:none;color:#fff;border-radius:20px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;">✕ Supprimer</button>
    </div>
    <!-- ADR-014 : la couverture ne suit PAS la visibilité de l'activité. Mention
         statique, HORS de la zone (aucun moteur de couverture ne la réécrit) et
         AVANT #evCoverData (UI-6A0 range les champs après cette ancre). -->
    <div id="evCoverVisibiliteNote" style="font-size:12px;line-height:1.4;color:var(--muted);margin:0 0 10px;">Même si l’activité est privée, toute personne ayant le lien direct de la photo de couverture peut la voir.</div>
    <input type="hidden" id="evCoverData"/>

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Infos principales</div>
    <label class="field"><span>Titre *</span>
      <input type="text" class="input" id="evTitle" placeholder="Ex : Jam session guitare débutants" maxlength="80" value="${v("title")}"/>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <label class="field"><span>Passion *</span>
        <select class="input" id="evPassion"${_repli ? ' data-repli="1"' : ""}>${passionOptions}</select>
      </label>
      <label class="field"><span>Type</span>
        <select class="input" id="evType">${typeOptions}</select>
      </label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
      <label class="field"><span>Date *</span>
        <input type="date" class="input" id="evDate" value="${escapeHtml(dateValue)}" min="${escapeHtml(ed ? "" : _localDay(Date.now()))}"/>
      </label>
      <label class="field"><span>Heure *</span>
        <input type="time" class="input" id="evTime" required value="${ed ? _eventTimeLabel(ed) : ""}"/>
      </label>
      <label class="field"><span>Durée</span>
        <select class="input" id="evDuration">
          ${dureesH.map(h => `<option value="${escapeHtml(h)}"${(ed && dureeEd === h) || (!ed && h === 2) ? " selected" : ""}>${escapeHtml(_dureeLibelle(h))}</option>`).join("")}
        </select>
      </label>
    </div>
    <!-- Récurrence : les clubs (le cœur de cible) se retrouvent chaque semaine ;
         sans ça il fallait recréer l'événement à la main à chaque fois. -->
    ${editId ? "" : `
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px;">
        <label class="field"><span>Se répète</span>
          <select class="input" id="evRecurrence">
            ${Object.keys(RECURRENCE_LABELS).map(k => `<option value="${escapeHtml(k)}">${RECURRENCE_LABELS[k]}</option>`).join("")}
          </select>
        </label>
        <label class="field" id="evOccWrap" style="display:none;"><span>Occurrences</span>
          <input type="number" class="input" id="evOccurrences" min="2" max="${RECURRENCE_MAX_OCCURRENCES}" value="6"/>
        </label>
      </div>`}

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Lieu</div>
    <!-- Autocomplétion : sans elle, la ville était saisie à la main puis
         géocodée « au mieux » — un lieu mal orthographié n'apparaissait jamais
         sur la carte, et l'événement devenait invisible en filtre distance. -->
    <label class="field"><span>Chercher le lieu ou l'adresse</span>
      <input type="text" class="input" id="evPlaceSearch" autocomplete="off" placeholder="Tape une adresse, un bar, une salle…"/>
    </label>
    <div id="evPlaceSuggestions" class="irl-suggest" style="display:none;"></div>
    <div id="evPlacePicked" style="display:${_pointEd ? "flex" : "none"};align-items:center;gap:6px;font-size:12px;color:#16a34a;font-weight:700;margin:-4px 0 10px;"><span>Position précise enregistrée</span></div>

    <label class="field"><span>Nom du lieu</span>
      <input type="text" class="input" id="evVenue" placeholder="Café du Coin, Parc, Studio…" maxlength="80" value="${v("venue")}"/>
    </label>
    <label class="field"><span>Adresse</span>
      <input type="text" class="input" id="evAddress" placeholder="12 rue de la Paix" maxlength="100" value="${v("address")}"/>
    </label>
    <div style="display:grid;grid-template-columns:1fr 2fr;gap:10px;">
      <label class="field"><span>Code postal</span>
        <input type="text" class="input" id="evPostal" placeholder="75001" maxlength="10" value="${v("postalCode")}"/>
      </label>
      <label class="field"><span>Ville *</span>
        <input type="text" class="input" id="evCity" placeholder="Paris" maxlength="60" value="${v("city")}"/>
      </label>
    </div>

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Détails</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <label class="field"><span>Prix indicatif en € (0 = gratuit)</span>
        <input type="number" class="input" id="evPrice" inputmode="decimal" step="0.01" placeholder="0" min="0" max="99999" value="${v("price", 0)}"/>
      </label>
      <label class="field"><span>Places max</span>
        <input type="number" class="input" id="evMax" placeholder="Illimité" min="1" max="9999" value="${v("maxAttendees")}"/>
      </label>
    </div>
    <label class="field"><span>Contact (tél ou email)</span>
      <input type="text" class="input" id="evContact" placeholder="06 12 34 56 78" maxlength="80" value="${v("contact")}"/>
    </label>
    <label class="field"><span>Lien (Eventbrite, site…)</span>
      <input type="url" class="input" id="evLink" placeholder="https://…" maxlength="200" value="${v("externalLink")}"/>
    </label>
    <label class="field"><span>Description</span>
      <textarea class="textarea" id="evDesc" placeholder="Programme, ambiance, quoi apporter…" maxlength="800" style="min-height:90px;">${v("desc")}</textarea>
    </label>

    <div class="ev-visibilite" role="radiogroup" aria-label="Qui peut voir cette activité ?">
      <label class="ev-visibilite-choix" for="evVisPublique">
        <input type="radio" name="evVisibilite" id="evVisPublique" value="publique"${ed && ed.visibilite === "privee" ? "" : " checked"}/>
        <span><strong>🌍 Publique</strong><small>Visible par tous dans Rencontrer.</small></span>
      </label>
      <label class="ev-visibilite-choix" for="evVisPrivee">
        <input type="radio" name="evVisibilite" id="evVisPrivee" value="privee"${ed && ed.visibilite === "privee" ? " checked" : ""}/>
        <span><strong>🔒 Privée</strong><small>${editId ? "Seuls les invités et les inscrits la voient." : "Seules les personnes invitées la voient."}</small></span>
      </label>
    </div>
    ${editId ? "" : `<label class="ev-au-fil" for="evAuFil">
      <input type="checkbox" id="evAuFil" checked/>
      <span><strong>Publier aussi dans le fil Découvrir</strong><small>Une carte de l'activité apparaît dans le fil de tes abonnés.</small></span>
    </label>`}
    <button class="btn primary block" style="margin-top:8px;" data-ev-submit="1">${editId ? "Enregistrer les modifications" : "Publier"}</button>
  `);

  // Action 09 (plan de sécurité) : plus aucun gestionnaire dans le balisage.
  // Les écouteurs sont posés sur les nœuds de CE rendu — `openModal` vient de
  // remplacer tout le contenu, donc jamais de doublon d'une ouverture à l'autre ;
  // ils suivent leur nœud quand UI-6A0 le déplace. Les noms globaux sont lus AU
  // MOMENT de l'événement, comme le faisait l'attribut : une enveloppe posée sur
  // `submitEvent` (UI-6A0) reste traversée. L'identifiant d'édition est capturé
  // ici en donnée (chaîne), jamais relu ni évalué depuis le HTML.
  {
    const _racine = document.getElementById("modalContent");
    const _q = (sel) => (_racine ? _racine.querySelector(sel) : null);
    const _editArg = editId ? String(editId) : null;
    const _zone = _q("#evCoverPreviewWrap");
    if (_zone) {
      _zone.addEventListener("click", function () { const f = document.getElementById("evCoverFile"); if (f) f.click(); });
      // Clavier : la règle DEV-02 (app-08e) rendait cette zone tabulable PARCE
      // QU'elle portait un `onclick`. Sans attribut, on pose ce qu'elle posait,
      // au même moment (microtâche, après UI-6A0) et à la même condition : rien
      // si le gabarit a déjà choisi un rôle ou un tabindex (UI-6A0 actif).
      Promise.resolve().then(function () {
        if (!_zone.isConnected || _zone.hasAttribute("role") || _zone.hasAttribute("tabindex")) return;
        _zone.setAttribute("tabindex", "0");
        _zone.setAttribute("data-tabulable", "1");
        _zone.setAttribute("data-clavier", "1"); // elle contient le champ fichier : tabulable, pas « bouton »
      });
    }
    const _fichier = _q("#evCoverFile");
    if (_fichier) _fichier.addEventListener("change", function () { previewEventCover(this); });
    // Retirer ne rouvre pas le sélecteur : le clic ne remonte pas à la zone.
    const _retirer = _q("#evCoverRemoveBtn");
    if (_retirer) _retirer.addEventListener("click", function (e) { e.stopPropagation(); removeEventCover(); });
    const _rec = _q("#evRecurrence");
    if (_rec) _rec.addEventListener("change", function () { _evSyncRecurrenceUi(); });
    const _recherche = _q("#evPlaceSearch");
    if (_recherche) _recherche.addEventListener("input", function () { _evPlaceSuggest(this.value); });
    ["#evAddress", "#evPostal", "#evCity"].forEach(function (sel) {
      const n = _q(sel); if (n) n.addEventListener("input", function () { _evLieuRetouche(); });
    });
    ["#evVisPublique", "#evVisPrivee"].forEach(function (sel) {
      const n = _q(sel); if (n) n.addEventListener("change", function () { majChoixVisibilite(); });
    });
    const _publier = _q("button[data-ev-submit]");
    if (_publier) _publier.addEventListener("click", function () { return _editArg !== null ? submitEvent(_editArg) : submitEvent(); });
  }

  setTimeout(() => {
    // Couverture existante en édition
    if (ed && ed.coverUrl) {
      const img = document.getElementById("evCoverPreviewImg");
      const ph = document.getElementById("evCoverPreviewPlaceholder");
      const rm = document.getElementById("evCoverRemoveBtn");
      const dt = document.getElementById("evCoverData");
      if (img) { img.src = ed.coverUrl; img.style.display = "block"; }
      if (ph) ph.style.display = "none";
      if (rm) rm.style.display = "block";
      if (dt) dt.value = ed.coverUrl;
    }
  }, 20);

  // Inviter directement des personnes (création seulement).
  if (!editId) { try { poserInvitationDirecte(); } catch (e) { try { diagLog("invite directe " + (e && e.message)); } catch (_) {} } }

  _irlAssurerReferentielPassions(myPassionIds);
}

// Le nombre d'occurrences n'a de sens que si une répétition est choisie.
function _evSyncRecurrenceUi() {
  const sel = document.getElementById("evRecurrence");
  const wrap = document.getElementById("evOccWrap");
  if (sel && wrap) wrap.style.display = (sel.value && sel.value !== "none") ? "" : "none";
}

// ===== Autocomplétion de lieu du formulaire (Nominatim) =====
// Remplit venue/adresse/CP/ville ET mémorise les coordonnées EXACTES : c'est ce
// qui garantit que le marqueur tombe au bon endroit et que le filtre distance
// fonctionne. Sans « , France » forcé → les événements à l'étranger marchent.
let _evPlaceT;
function _evPlaceSuggest(query) {
  const box = document.getElementById("evPlaceSuggestions");
  if (!box) return;
  clearTimeout(_evPlaceT);
  if (!query || query.trim().length < 3) { box.style.display = "none"; return; }
  _evPlaceT = setTimeout(async () => {
    const results = await passioGeoSuggest(query, 6);
    // La saisie a pu continuer pendant la requête : ne pas écraser un rendu plus récent.
    const cur = document.getElementById("evPlaceSearch");
    if (cur && cur.value.trim() !== query.trim()) return;
    if (!results.length) {
      box.innerHTML = '<div class="irl-suggest-empty">Aucun lieu trouvé</div>';
      box.style.display = "block";
      return;
    }
    window._evSuggestCache = results;
    box.innerHTML = results.map((res, i) =>
      `<button type="button" class="irl-suggest-item">
        <b>${escapeHtml(res.name || res.label)}</b><span>${escapeHtml([res.postcode, res.city, res.context].filter(Boolean).join(" · ").slice(0, 70))}</span>
      </button>`).join("");
    // Action 09 : un écouteur par suggestion de CE rendu (innerHTML a remplacé
    // les anciennes), indice capturé en nombre, jamais lu depuis le HTML.
    Array.prototype.forEach.call(box.querySelectorAll("button.irl-suggest-item"), function (b, i) {
      b.addEventListener("click", function () { _evPlacePick(i); });
    });
    box.style.display = "block";
  }, 300);
}

// ══════════════════════════════════════════════════════════════════════════
// UN POINT APPARTIENT AU LIEU QU'IL DÉSIGNE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// `_evPickedCoords` — le point d'une suggestion choisie, ou celui de l'activité
// qu'on modifie — passait AVANT tout à la soumission, quoi qu'on ait retapé
// ensuite : déplacer une activité de Paris à Lyon en changeant la ville à la
// main laissait le marqueur, les distances et le pointage à Paris, tout en
// prévenant les inscrits que « le lieu a changé ». Le point porte désormais la
// signature du lieu saisi au moment où il a été posé ; s'il ne correspond plus à
// ce que le formulaire envoie, il est abandonné et le lieu est recalculé.
// Le NOM du lieu n'en fait pas partie : on le corrige sans changer d'endroit.
function _evSignatureLieu(ville, codePostal, adresse) {
  return [ville, codePostal, adresse].map(function (x) { return String(x == null ? "" : x).trim().toLowerCase().replace(/\s+/g, " "); }).join("|");
}
function _evSignatureLieuSaisi() {
  var v = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
  return _evSignatureLieu(v("evCity"), v("evPostal"), v("evAddress"));
}
// La mention « Position précise enregistrée » ne reste que tant qu'elle est vraie.
function _evLieuRetouche() {
  var p = window._evPickedCoords, ok = document.getElementById("evPlacePicked");
  if (ok) ok.style.display = (p && _evPointValide(p.lat, p.lng) && (p.lieu == null || p.lieu === _evSignatureLieuSaisi())) ? "flex" : "none";
}

// ⚠️ UN CHOIX DANS LA LISTE REMPLACE LE LIEU, IL NE S'Y AJOUTE PAS (2026-11-27).
// Le petit `set` n'écrivait qu'une valeur NON VIDE : choisir « Place Bellecour »
// après « 12 rue de la Paix » gardait l'adresse parisienne sous un point lyonnais,
// un résultat sans code postal gardait celui du lieu d'avant — et à l'édition, où
// tout est prérempli, le premier choix donnait d'emblée une adresse composite,
// annoncée aux inscrits. Adresse et code postal suivent donc TOUJOURS le choix ;
// la ville aussi quand le résultat en porte une (elle est obligatoire) ; le nom du
// lieu n'est vidé que s'il venait du formulaire lui-même (`_evLieuNomPose`), pour
// ne pas effacer un nom tapé à la main avant de chercher l'adresse.
function _evPlacePick(i) {
  const res = (window._evSuggestCache || [])[i];
  if (!res) return;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ""; };
  const head = res.name || res.label || "";
  // Un POI (bar, salle) donne un nom ; une adresse pure commence par un numéro.
  const adressePure = /^\d/.test(head);
  const nom = document.getElementById("evVenue");
  if (!adressePure) { set("evVenue", head); window._evLieuNomPose = head; }
  else if (nom && nom.value.trim() === String(window._evLieuNomPose || "").trim()) { nom.value = ""; window._evLieuNomPose = ""; }
  set("evAddress", adressePure ? head : "");
  set("evPostal", res.postcode);
  if (res.city) set("evCity", res.city);
  window._evPickedCoords = { lat: res.lat, lng: res.lng, lieu: _evSignatureLieuSaisi() };
  const box = document.getElementById("evPlaceSuggestions");
  if (box) box.style.display = "none";
  const ok = document.getElementById("evPlacePicked");
  if (ok) ok.style.display = "flex";
  toast("Lieu enregistré : " + head);
}

// ══════════════════════════════════════════════════════════════════════════
// COMMANDES SANS SCRIPT EN ATTRIBUT (2026-12-27, action 09 du plan de sécurité)
// ──────────────────────────────────────────────────────────────────────────
// Gestion, file d'attente et message aux inscrits ne portent plus d'`onclick`.
// Chaque rendu ouvre UN carnet (`_orgLiaisons`) : le gabarit y inscrit une
// fermeture (arguments capturés, jamais une commande lue dans le balisage) et
// reçoit une marque temporaire `data-org-lien` propre à ce rendu (jeton
// aléatoire + rang). Une fois le fragment dans le DOM, `lier(racine)` relie
// chaque marque trouvée EXACTEMENT une fois sous cette racine, puis la retire :
// un fragment rerendu ne se relie jamais deux fois, et la marque d'un autre
// rendu (ou écrite dans un texte libre) n'est jamais prise pour la sienne.
// La fermeture reçoit le nœud cliqué en `this`, comme l'ancien attribut.
// ══════════════════════════════════════════════════════════════════════════
var _orgLiaisonsRendus = 0;
function _orgLiaisons() {
  var alea = "";
  try {
    var t = new Uint32Array(2);
    crypto.getRandomValues(t);
    alea = t[0].toString(36) + t[1].toString(36);
  } catch (e) { alea = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
  _orgLiaisonsRendus++;
  var jeton = "ol" + _orgLiaisonsRendus + "x" + alea;
  var entrees = [];
  return {
    clic: function (fn) {
      entrees.push(fn);
      return ' data-org-lien="' + jeton + '-' + (entrees.length - 1) + '"';
    },
    lier: function (racine) {
      if (!racine || !racine.querySelectorAll) return;
      entrees.forEach(function (fn, i) {
        var trouves = racine.querySelectorAll('[data-org-lien="' + jeton + '-' + i + '"]');
        trouves.forEach(function (n) { n.removeAttribute("data-org-lien"); });
        if (trouves.length !== 1 || typeof fn !== "function") return;
        var noeud = trouves[0];
        noeud.addEventListener("click", function (e) { fn.call(noeud, e); });
      });
      entrees = [];
    }
  };
}

// ===== Gestion d'un événement par son organisateur =====
function openEventManage(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const cancelled = _eventIsCancelled(ev);
  // Les NOMBRES affichés passent par `_nbInscrits` (C-04) : la liste lisible
  // n'est pas le compteur, même si l'organisation, elle, lit toutes les lignes.
  const n = _nbInscrits(ev, "going");
  const seriesCount = ev.seriesId ? allEvents().filter(e => e.seriesId === ev.seriesId).length : 0;
  const checked = _nbInscrits(ev, "checked_in");
  const enAttente = _nbInscrits(ev, "waitlist");
  // 2026-11-27 (ergonomie c) : huit boutons identiques, « Supprimer » collé à
  // « Annuler l'activité ». Désormais : les demandes à valider en tête (quand il
  // y en a — nombre lu en base), puis Modifier · Inviter · Participants, les
  // gestes secondaires ensuite, et une zone « sensible » à part pour annuler et
  // supprimer. Aucun geste n'est retiré.
  const demandes = demandesAValider(id);
  const over = _eventIsOver(ev);
  const liens = _orgLiaisons();
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Gérer l'activité</div>
    <div class="modal-subtitle">${escapeHtml(ev.title || "")} · ${n} inscrit${n > 1 ? "s" : ""} · <span data-presence-total="${escapeHtml(id)}">${checked} sur place</span></div>
    ${ev._nonPubliee ? `<div role="status" style="margin-top:12px;font-size:13px;color:var(--muted);">Cette activité n'existe encore que sur cet appareil : personne d'autre ne la voit.</div>
    <button class="btn primary block" style="margin-top:8px;" data-republier="1"${liens.clic(function () { republierActivite(id); })}>Publier maintenant</button>` : ""}
    <button class="btn primary block ev-gerer-demandes" data-gerer-demandes="${escapeHtml(id)}" ${demandes > 0 ? "" : "hidden"} style="margin-top:12px;"${liens.clic(function () { closeModal(); openEventParticipantValidation(id); })}>${demandes > 0 ? texteDemandesAValider(demandes) : ""}</button>
    <div class="ev-gerer-groupe" role="group" aria-label="Actions principales">
      <button class="btn secondary block"${liens.clic(function () { closeModal(); openCreateEvent(id); })}>Modifier les informations</button>
      ${cancelled || over ? "" : `<button class="btn secondary block"${liens.clic(function () { closeModal(); openEventInvite(id); })}>${activiteEstPrivee(ev) ? "Invités" : "Inviter des personnes"}</button>`}
      <button class="btn secondary block"${liens.clic(function () { closeModal(); openEventParticipantValidation(id); })}>Participants</button>
    </div>
    <div class="ev-gerer-groupe ev-gerer-secondaire" role="group" aria-label="Autres actions">
      <button class="btn ghost block"${liens.clic(function () { closeModal(); _messageEventAttendees(id); })}>Prévenir les inscrits</button>
      ${enAttente ? `<button class="btn ghost block"${liens.clic(function () { closeModal(); openEventWaitlist(id); })}>Liste d'attente (${enAttente})</button>` : ""}
      ${cancelled && ev._annulationNonPrevenue ? `<button class="btn ghost block"${liens.clic(function () { closeModal(); _reprevenirAnnulation(id); })}>Prévenir les inscrits de l'annulation</button>` : ""}
      <button class="btn ghost block"${liens.clic(function () { closeModal(); openEventCoOrganizers(id); })}>Coorganisation</button>
    </div>
    <div class="ev-gerer-danger" role="group" aria-labelledby="evGererDangerTitre">
      <div class="ev-gerer-danger-titre" id="evGererDangerTitre">Zone sensible</div>
      <button class="btn ghost block"${liens.clic(function () { toggleCancelEvent(id); })}>${cancelled ? "Réactiver l'activité" : "Annuler l'activité"}</button>
      ${seriesCount > 1 ? `<button class="btn ghost block"${liens.clic(function () { cancelEventSeries(id); })}>Annuler toute la série (${seriesCount} dates)</button>` : ""}
      <button class="btn ghost block ev-gerer-supprimer"${liens.clic(function () { deleteEventConfirm(id); })}>Supprimer définitivement</button>
    </div>
    <button class="btn ghost block" style="margin-top:12px;"${liens.clic(function () { closeModal(); })}>Fermer</button>
  `);
  liens.lier(document.getElementById("modalContent"));
  // Le nombre de demandes vient de la base : relu à chaque ouverture, le bouton
  // de tête suit sa réponse (`_signalerDemandesAValider`).
  rafraichirDemandesAValider(id, true);
}

// ===== Co-organisateurs =====
// Un événement porté par une seule personne meurt avec elle : on partage les
// droits d'édition (policy « Update organisateurs » côté RLS).
function openEventCoOrganizers(id) {
  toast("La coorganisation est suspendue en attendant les invitations avec consentement.");
}
async function toggleEventCoOrganizer(id, userId) {
  openEventCoOrganizers(id);
}

// ===== Liste d'attente (vue organisateur) =====
function _copiesSortieOrganisation(id) {
  return [...new Set([_findCanonicalEvent(id), (state.seed.events || []).find(e => e.id === id)].filter(Boolean))];
}

// La RPC classe la file par date d'arrivée. PostgREST peut plafonner chaque
// réponse : ne jamais prendre la longueur de la première page pour le total.
async function _lireFileOrganisation(id) {
  const lire = () => supa.rpc("participants_validation", { p_event_id: id }, { count: "exact" });
  const premiere = await lire();
  if (premiere.error || !Array.isArray(premiere.data) || !Number.isInteger(premiere.count)) throw new Error("lecture file");
  const lignes = premiere.data.slice();
  const taille = lignes.length;
  while (lignes.length < premiere.count) {
    if (!taille) throw new Error("page vide");
    const page = await lire().range(lignes.length, lignes.length + taille - 1);
    if (page.error || !page.data?.length || page.count !== premiere.count) throw new Error("file modifiée");
    lignes.push(...page.data);
  }
  if (lignes.length !== premiere.count || new Set(lignes.map(a => a.user_id)).size !== lignes.length) throw new Error("file incohérente");
  return lignes;
}

// `liens` : le carnet `_orgLiaisons()` du rendu. L'appelant relie le fragment
// (`liens.lier(panneau)`) dès qu'il est dans le DOM, à chaque réaffichage.
function _lignesFileOrganisation(id, wl, reservations, liens) {
  return `
    ${reservations.length ? `<div role="status" style="margin-top:12px">
      <strong>En attente de validation</strong>
      ${reservations.map(uid => `<div data-reservation="${escapeHtml(uid)}">${escapeHtml((userById(uid) || {}).name || "Participant")}</div>`).join("")}
      <button class="btn ghost block"${liens.clic(function () { openEventParticipantValidation(id, null, this); })}>Valider les participants</button>
    </div>` : ""}
    <div style="margin-top:12px;max-height:320px;overflow-y:auto;">
      ${wl.map((u, i) => {
        const p = userById(u) || { name: "Participant", avatar: "#8b5cf6", profileEmoji: "✨" };
        return `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
          <span style="font-size:12px;color:var(--muted);width:18px;">${i + 1}</span>
          <div class="avatar sm" style="background:${avatarBg(p)};">${avatarInner(p)}</div>
          <span style="flex:1;font-size:13px;">${escapeHtml(p.name || "Participant")}</span>
          <button class="btn small primary" data-file-promouvoir="${escapeHtml(u)}"${liens.clic(function () { promoteWaitlisted(id, u, this); })}>Réserver la place</button>
        </div>`;
      }).join("") || '<div style="font-size:13px;color:var(--muted);padding:12px 0;">Personne en liste d’attente.</div>'}
    </div>`;
}

async function openEventWaitlist(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev)) return;
  const liens = _orgLiaisons();
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Liste d'attente</div>
    <div class="modal-subtitle">${RSVP_LABELS.waitlist.detailOrganisation}</div>
    <div data-file-sortie="${escapeHtml(id)}" aria-busy="${!!window._supaReal}">${_lignesFileOrganisation(id, ev.waitlist || [], [], liens)}</div>
    <button class="btn secondary block" style="margin-top:12px;"${liens.clic(function () { closeModal(); })}>Fermer</button>
  `);
  liens.lier(document.getElementById("modalContent"));
  // Comme dans Participants, seuls les accords du serveur distinguent les
  // réservations encore à valider de celles qui sont déjà confirmées.
  if (!window._supaReal) return;
  const panneau = document.querySelector("#modalBackdrop.active [data-file-sortie]");
  const compte = MY_UID, etat = state;
  try {
    const participants = await _lireFileOrganisation(id);
    if (MY_UID !== compte || state !== etat || !panneau.isConnected) return;
    const lignes = participants.filter(a => a.user_id !== compte);
    const file = participants.filter(a => a.rsvp === "waitlist").map(a => a.user_id);
    const demandes = lignes.filter(a => a.rsvp === "going" && !a.valide).map(a => a.user_id);
    const inconnus = [...file, ...demandes].filter(uid => !(userById(uid) || {}).name);
    if (inconnus.length && typeof _resolveProfilesByIds === "function") {
      try { await _resolveProfilesByIds(inconnus); }
      catch (e) { if (typeof diagLog === "function") diagLog("file : noms indisponibles"); }
    }
    if (MY_UID !== compte || state !== etat || panneau !== document.querySelector("#modalBackdrop.active [data-file-sortie]")) return;
    if (panneau.querySelector("button:disabled")) return;
    const venants = participants.filter(a => a.rsvp === "going").map(a => a.user_id);
    // Une réponse vide peut aussi indiquer une perte du droit de gestion.
    // Dans ce cas le panneau est vide mais les compteurs publics sont conservés.
    for (const copie of participants.length ? _copiesSortieOrganisation(id) : []) {
      copie.attendees = venants.slice();
      copie.waitlist = file.slice();
      if (copie.counts) copie.counts = { ...copie.counts, going: venants.length, waitlist: file.length };
    }
    saveState();
    _patchEventCardJoin(id);
    _refreshEventDetailIfOpen(id);
    const liensFile = _orgLiaisons();
    panneau.innerHTML = _lignesFileOrganisation(id, file, demandes, liensFile);
    liensFile.lier(panneau);
  } catch (e) {
    if (MY_UID === compte && state === etat && panneau === document.querySelector("#modalBackdrop.active [data-file-sortie]")) {
      const liensErreur = _orgLiaisons();
      panneau.insertAdjacentHTML("beforeend", `<button class="btn ghost block"${liensErreur.clic(function () { openEventWaitlist(id); })}>Actualiser les statuts</button>`);
      liensErreur.lier(panneau);
    }
  } finally { panneau.setAttribute("aria-busy", "false"); }
}

async function promoteWaitlisted(id, userId, bouton) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev)) return;
  const compte = MY_UID, etat = state;
  // ⚠️ IRL-04 (contre-revue Astra, 2026-09-15) : la promotion MANUELLE restait
  // optimiste — la personne passait dans `attendees`, était notifiée et
  // « Participant inscrit » s'affichait, même quand le serveur refusait (zéro
  // ligne : elle avait quitté la liste d'attente entre-temps, ou la capacité
  // était atteinte). Le verdict serveur d'abord, l'écran ensuite — comme la
  // promotion automatique, corrigée le 14/09.
  let notifieeParServeur = false;
  let promu = userId;
  if (window._supaReal && typeof supaPromoteFromWaitlist === "function") {
    // Promotion CHOISIE par l'organisation : la base vérifie ce droit (B-02).
    if (bouton && bouton.disabled) return false;
    if (bouton) bouton.disabled = true;
    let ok;
    try { ok = await supaPromoteFromWaitlist(id, userId); }
    finally { if (bouton) bouton.disabled = false; }
    if (MY_UID !== compte || state !== etat) return false;
    if (!ok) {
      try { if (typeof diagLog === "function") diagLog("promotion manuelle KO " + id); } catch (e) {}
      toast("⚠️ Inscription non enregistrée : la personne n'est peut-être plus en liste d'attente, ou l'activité est complète.");
      if (document.querySelector("#modalBackdrop.active [data-file-sortie]")?.dataset.fileSortie === id) await openEventWaitlist(id);
      return false;
    }
    notifieeParServeur = !!ok.notifieeParServeur;
    // La personne que la base a RÉELLEMENT promue. En promotion CHOISIE, la base
    // ne promeut que celle qu'on désigne (`p_user_id`), et elle la nomme à
    // l'organisation (R24) : sans nom, la désignée reste la bonne réponse.
    if (ok.userId) promu = ok.userId;
  }
  // Listes, compteur serveur mémorisé (C-04), carte et fiche ouverte : même
  // chemin que la promotion automatique.
  // La synchronisation peut remplacer la sortie pendant l'écriture. Repartir
  // de la version affichée, qui peut aussi avoir déjà reçu la promotion.
  const actuelle = _findCanonicalEvent(id);
  if (actuelle && _canManageEvent(actuelle)) _appliquerPromotionLocale(actuelle, promu, true);
  // La notification d'origine serveur est déjà écrite par la RPC : ne pas doubler.
  if (!notifieeParServeur && typeof supaInsertNotif === "function") supaInsertNotif(promu, "event_update", id, "t'a inscrit·e depuis la liste d'attente !");
  toast("Place réservée. Il te reste à confirmer la participation.");
  const panneau = document.querySelector("#modalBackdrop.active [data-file-sortie]");
  if (actuelle && _canManageEvent(actuelle) && panneau && panneau.dataset.fileSortie === id) {
    await openEventWaitlist(id);
  }
  return true;
}

// Annuler ou supprimer rembourse les places payées : dit avant, pas après (js/paiements.js).
function _evAvertirPaiements(id, suppression) {
  try { return window.PassioPaiements ? PassioPaiements.avertissement(id, suppression) : ""; } catch (e) { return ""; }
}

// Annule TOUTES les dates à venir d'une série récurrente d'un coup.
async function cancelEventSeries(id) {
  const ref = _findCanonicalEvent(id);
  if (!ref || !ref.seriesId) return;
  if (!_canManageEvent(ref)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const all = allEvents().filter(e => e.seriesId === ref.seriesId && !_eventIsOver(e));
  if (!(await confirmerAction({ titre: "Annuler les " + all.length + " dates à venir ?", texte: "Toute la série est annulée. Les inscrits seront prévenus." + _evAvertirPaiements(id), libelle: "Annuler la série", annuler: "Garder la série", danger: true }))) return;
  closeModal();
  // ⚠️ IRL-13 (contre-revue Astra, 2026-09-15) : « Série annulée » était
  // annoncé même quand TOUS les appels serveur échouaient — chaque refus
  // faisait `continue` en silence et le toast final ne comptait rien. On
  // compte, et l'écran dit ce qui s'est passé : tout, une partie, ou rien.
  let annulees = 0, refusees = 0, aPrevenir = 0, prevenues = 0, datesMuettes = 0;
  for (const e of all) {
    const canon = _findCanonicalEvent(e.id);
    if (!canon || _eventIsCancelled(canon)) continue;
    if (window._supaReal && typeof supaCancelEvent === "function") {
      const okOcc = await supaCancelEvent(canon.id, true);
      if (!okOcc) { refusees++; try { if (typeof diagLog === "function") diagLog("annulation série KO " + canon.id); } catch (e) {} continue; }
    }
    // Toutes les copies, relues APRÈS l'attente (voir `toggleCancelEvent`).
    const copies = _copiesSortieOrganisation(canon.id);
    (copies.length ? copies : [canon]).forEach(c => { c.status = "cancelled"; });
    annulees++;
    // Paiements (2026-12-21) : chaque date annulée rembourse ses places payées.
    try { if (window.PassioPaiements) PassioPaiements.apresAnnulation(canon.id); } catch (e) {}
    // Village à 100 (A3) : chaque date dit combien de ses inscrits ont VRAIMENT été prévenus.
    const v = await _prevenirInscrits(_findCanonicalEvent(canon.id) || canon, "event_cancelled");
    aPrevenir += v.total; prevenues += v.prevenues;
    // Un refus sans compte (débit de la base atteint par une longue série, réseau)
    // ne se voyait pas dans les sommes : la date est comptée à part (2026-11-27).
    if (v.motif && !v.personne) datesMuettes++;
  }
  saveState();
  window._irlMapSig = null;
  renderIRL();
  if (refusees === 0 && datesMuettes) toast("⚠️ Série annulée, mais les inscrits de " + datesMuettes + " date" + (datesMuettes > 1 ? "s" : "") + " sur " + annulees + " n'ont pas pu être prévenus", "warning");
  else if (refusees === 0 && prevenues < aPrevenir) toast("⚠️ Série annulée, mais " + (aPrevenir - prevenues) + " notification(s) d'inscrit·e n'ont pas pu partir", "warning");
  else if (refusees === 0) toast(aPrevenir ? "Série annulée — inscrits prévenus" : "Série annulée");
  else if (annulees === 0) toast("⚠️ Annulation non enregistrée : aucune des " + refusees + " dates n'a pu être annulée. Réessaie.");
  else toast("⚠️ Série annulée en partie : " + annulees + " date(s) annulée(s), " + refusees + " refusée(s) — réessaie pour le reste.");
}

// Annulation « douce » : l'événement reste visible et barré pour les inscrits,
// qui reçoivent une notification. Supprimer purement l'événement les laissait
// venir sur place sans jamais savoir que c'était annulé.
async function toggleCancelEvent(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const cancel = !_eventIsCancelled(ev);
  // LOT-19 (IRL-C60) : la confirmation dit COMBIEN de personnes seront prévenues.
  const _nbPrevenus = (typeof _destinatairesActivite === "function") ? _destinatairesActivite(ev).length : 0;
  if (cancel && !(await confirmerAction({ titre: "Annuler cette activité ?", texte: (_nbPrevenus ? _nbPrevenus + " personne" + (_nbPrevenus > 1 ? "s seront prévenues" : " sera prévenue") : "Personne n'est encore inscrit") + ". Tu pourras la réactiver." + _evAvertirPaiements(id), libelle: "Annuler l'activité", annuler: "Garder l'activité", danger: true }))) return;
  // Le serveur d'abord : « annulé » n'est ni affiché ni notifié sur un refus
  // (même famille que ROB-02 / IRL-06 ; l'annulation optimiste restait barrée
  // à l'écran après « Changement non synchronisé »).
  if (window._supaReal && typeof supaCancelEvent === "function") {
    const ok = await supaCancelEvent(id, cancel);
    if (!ok) { toast("⚠️ Changement non enregistré — réessaie", "warning"); try { if (typeof diagLog === "function") diagLog("annulation KO " + id); } catch (e) {} return; }
  }
  // ⚠️ L'OBJET CAPTURÉ AVANT LES DEUX ATTENTES N'EST PLUS FORCÉMENT CELUI DE L'ÉTAT
  // (2026-11-27). Une relecture du serveur (retour au premier plan, `online`)
  // REMPLACE la copie de `state.seed.events` : le statut était posé sur un objet
  // orphelin, et l'organisateur — sur un autre appareil que celui de la création —
  // lisait « Activité annulée » devant une fiche non barrée qui reproposait
  // « Annuler ». Le statut va donc sur TOUTES les copies, relues après l'attente.
  const copies = _copiesSortieOrganisation(id);
  (copies.length ? copies : [ev]).forEach(c => { c.status = cancel ? "cancelled" : "active"; });
  const actuelle = _findCanonicalEvent(id) || ev;
  if (!cancel) delete actuelle._annulationNonPrevenue;
  saveState();
  closeModal();
  renderIRL();
  // ⚠️ RÉACTIVÉE : LES INSCRITS L'APPRENNENT AUSSI (2026-12-28). Ils avaient reçu
  // « annulée » ; personne ne leur disait que l'activité avait de nouveau lieu.
  if (!cancel) {
    toast("Activité réactivée");
    // Une phrase SANS sujet : la base la fait précéder du nom de l'organisation.
    const v = await _prevenirInscrits(actuelle, "event_update", "a réactivé « " + String(actuelle.title || "une activité").slice(0, 60) + " » : l'activité a de nouveau lieu");
    if (v && v.motif && !v.personne) toast(_pourquoiPrevenir(v.motif, "⚠️ Activité réactivée, mais les inscrits n'ont pas pu être prévenus"), "warning");
    return;
  }
  // Paiements (2026-12-21) : une activité annulée rembourse chaque place payée.
  // Sans paiement en ligne sur cette activité, l'appel ne fait rien.
  try { if (window.PassioPaiements) PassioPaiements.apresAnnulation(id); } catch (e) {}
  // Village à 100 (A3) : l'écran dit combien de personnes ont VRAIMENT été prévenues
  // (il disait « inscrits prévenus » à 60 sur 99).
  _direAnnulationPrevenue(id, await _prevenirInscrits(actuelle, "event_cancelled"));
}
// ⚠️ LE MOTIF D'ABORD (2026-11-27). Un refus de la base sans compte de destinataires
// (réseau, débit, 500) rendait `total` = la liste LOCALE — vide sur l'appareil de
// création, dont la copie ne connaît que l'organisateur : « Activité annulée »,
// sans réserve, alors que personne n'avait été prévenu. Un refus se dit toujours,
// et l'annulation étant rejouable côté base (une ligne par personne et par
// activité), l'organisateur garde un geste pour prévenir : ce message, et « Gérer ».
function _direAnnulationPrevenue(id, v) {
  const ev = _findCanonicalEvent(id);
  const rate = !!(v && v.motif && !v.personne);
  if (ev) {
    if (rate && !_PREVENIR_SANS_REPRISE[v.motif]) ev._annulationNonPrevenue = true; else delete ev._annulationNonPrevenue;
    saveState();
  }
  if (rate && _PREVENIR_SANS_REPRISE[v.motif]) { toast("Activité annulée"); toast(_pourquoiPrevenir(v.motif), "warning"); }
  else if (rate) toast("⚠️ Activité annulée, mais les inscrits n'ont pas pu être prévenus — touche ce message pour réessayer", "warning", function () { _reprevenirAnnulation(id); });
  else if (!v.total) toast("Activité annulée");
  else if (v.prevenues === v.total) toast("Activité annulée — " + _nbPersonnes(v.total) + (v.total > 1 ? " prévenues" : " prévenue"));
  else if (v.prevenues === 0) toast("⚠️ Activité annulée, mais les inscrits n'ont pas pu être prévenus", "warning");
  else toast("⚠️ Activité annulée, mais seulement " + v.prevenues + " personne" + (v.prevenues > 1 ? "s" : "") + " sur " + v.total + " prévenue" + (v.prevenues > 1 ? "s" : ""), "warning");
}
async function _reprevenirAnnulation(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev) || !_eventIsCancelled(ev)) return;
  _direAnnulationPrevenue(id, await _prevenirInscrits(ev, "event_cancelled"));
}
function _nbPersonnes(n) { return n + " personne" + (n > 1 ? "s" : ""); }

async function deleteEventConfirm(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // LOT-19 (IRL-C60) : le nombre de personnes touchées, et l'annulation
  // recommandée quand il y a des inscrits (elle se réactive, la suppression non).
  const _nbTouches = (typeof _destinatairesActivite === "function") ? _destinatairesActivite(ev).length : 0;
  if (!(await confirmerAction({ titre: "Supprimer « " + (ev.title || "cette activité") + " » ?", texte: "Elle disparaît pour tout le monde" + (_nbTouches ? ", et " + _nbTouches + " personne" + (_nbTouches > 1 ? "s seront prévenues" : " sera prévenue") + ". Pour garder une trace, préfère « Annuler l'activité »" : "") + ". Cette action est définitive." + _evAvertirPaiements(id, true), libelle: "Supprimer définitivement", danger: true }))) return;
  // ⚠️ LE VERDICT DU SERVEUR EST LU, ET LES INSCRITS SONT PRÉVENUS (IRL-06,
  // 2026-09-14). « Événement supprimé » était affiché quel que soit le retour de
  // `supaDeleteEvent` (qui rendait déjà false sur refus ou zéro ligne) : un
  // refus laissait l'activité en base, retirée de cet écran seulement, et les
  // personnes inscrites n'apprenaient rien — elles se déplaçaient pour rien.
  // Refus → rien ne bouge, dit. Succès → chaque inscrit·e, « peut-être » et
  // liste d'attente reçoit une notification AVANT que les listes disparaissent.
  // (Pas de garde `fromSupabase` : l'activité de l'organisateur vit dans
  // `state.userEvents` sans ce drapeau — c'est le compte réel qui décide.)
  const serveur = window._supaReal && typeof supaDeleteEvent === "function"
    && (typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
  if (serveur) {
    // Paiements (2026-12-21) : les places payées sont remboursées AVANT la suppression —
    // après, plus personne ne pourrait les rembourser depuis l'app. Un remboursement
    // qui n'aboutit pas retient la suppression (l'écran dit pourquoi).
    try {
      if (window.PassioPaiements) {
        const remb = await PassioPaiements.apresAnnulation(id);
        if (remb && remb.bloque) return;
      }
    } catch (e) {}
    const supprime = await supaDeleteEvent(id);
    if (!supprime) {
      toast("⚠️ Suppression non enregistrée — réessaie", "warning");
      try { if (typeof diagLog === "function") diagLog("suppression événement KO " + id); } catch (e) {}
      return;
    }
    _prevenirSuppressionActivite(ev);
    try { _signalerEvenement("avis", id); } catch (e) {}   // les avis de suppression, écrits par la base, sonnent (2026-12-28)
    _retirerCouvertureActiviteSupprimee(ev);
  }
  state.userEvents = (state.userEvents || []).filter(e => e.id !== id);
  state.seed.events = (state.seed.events || []).filter(e => e.id !== id);
  state.user.joinedEvents = (state.user.joinedEvents || []).filter(x => x !== id);
  // ⚠️ CE QUI RESTAIT DERRIÈRE UNE ACTIVITÉ SUPPRIMÉE (2026-11-27) : ma réponse
  // (« je viens » à une activité qui n'existe plus) et sa carte du fil
  // `post_ev_<id>`, que rien ne relie à l'activité en base (pas de clé étrangère) —
  // elle restait dans le fil de mes abonnés, pointant sur rien. La carte part par
  // le chemin d'une suppression de publication (pierre tombale, file serveur),
  // celui qu'emprunte déjà le passage en privé.
  _setMyRsvpLocal(id, null);
  try { retirerCarteActiviteDuFil(id); }
  catch (e) { try { if (typeof diagLog === "function") diagLog("suppression activité : carte du fil " + (e && e.message)); } catch (_) {} }
  // …et sa DISCUSSION (2026-11-28, sujet 227). La base la purge avec l'activité ;
  // le miroir local restait dans ma messagerie — au redémarrage aussi, la fusion
  // gardant les conversations locales absentes du serveur — pour une activité qui
  // n'existe plus. Pierre tombale : l'identifiant ne servira plus jamais.
  _retirerDiscussionActiviteSupprimee(ev);
  saveState();
  closeModal();
  closeEventDetail();
  window._irlMapSig = null; // la carte doit perdre son marqueur
  renderIRL();
  toast(serveur ? "Activité supprimée" : "Activité supprimée sur cet appareil");
}

// Une activité supprimée : c'est la BASE qui prévient ses inscrits, AVANT l'effacement
// (`events_prevenir_suppression`, 12/11 ; tous, au-delà de 60, depuis le 22/11). Le
// client écrivait ensuite ses propres lignes — APRÈS l'effacement, donc sans lien
// métier : chacune était refusée (42501), pur bruit. Rend le nombre de personnes
// concernées, sans rien écrire.
function _prevenirSuppressionActivite(ev) {
  if (!ev) return 0;
  return _destinatairesActivite(ev).length;
}

// La couverture d'une activité SUPPRIMÉE quitte le stockage (2026-11-28) — APRÈS la
// suppression confirmée par la base, jamais avant (une activité encore en base
// garderait une image morte). Seulement mes propres fichiers (`passio_media_delete` :
// owner = moi) et seulement si aucune AUTRE activité connue ne porte la même image :
// les dates d'une série partagent leur couverture. Au pire, un fichier orphelin.
function _retirerCouvertureActiviteSupprimee(ev) {
  try {
    const url = ev && typeof ev.coverUrl === "string" ? ev.coverUrl : "";
    if (!url || typeof _cheminsMediaPost !== "function" || typeof supa === "undefined" || !supa || !supa.storage) return;
    const partagee = (typeof allEvents === "function" ? allEvents() : [])
      .some(function (x) { return x && x.id !== ev.id && x.coverUrl === url; });
    if (partagee) return;
    const chemins = _cheminsMediaPost({ cover: url });
    if (!chemins.length) return;
    Promise.resolve(supa.storage.from("content").remove(chemins)).catch(function (e) {
      try { if (typeof diagLog === "function") diagLog("suppression activité : couverture " + (e && e.message)); } catch (_) {}
    });
  } catch (e) { try { if (typeof diagLog === "function") diagLog("suppression activité : couverture " + (e && e.message)); } catch (_) {} }
}

// Le miroir local de la discussion d'une activité SUPPRIMÉE (voir `deleteEventConfirm`).
function _retirerDiscussionActiviteSupprimee(ev) {
  if (!ev || !ev.id || typeof getConversations !== "function") return;
  try {
    const ids = [ev.convId, "evgrp_" + ev.id].filter(Boolean);
    ids.forEach(function (c) { if (typeof convTombAdd === "function") convTombAdd("conv", c); });
    if (!getConversations().some(c => c && ids.includes(c.id))) return;
    conversationsState = getConversations().filter(c => !(c && ids.includes(c.id)));
    if (typeof saveConversationsNow === "function") saveConversationsNow(); else saveConversations();
    if (ids.includes(window._openedConvId) && typeof closeConversation === "function") { try { closeConversation(); } catch (e) {} }
    try { if (typeof renderMessages === "function") renderMessages(); } catch (e) {}
  } catch (e) { try { if (typeof diagLog === "function") diagLog("suppression activité : discussion " + (e && e.message)); } catch (_) {} }
}

// Message groupé aux inscrits (annonce de dernière minute, changement de lieu…).
function _messageEventAttendees(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // Le nombre annoncé est celui des personnes RÉELLEMENT prévenues
  // (`_destinatairesActivite`, la seule liste d'envoi) — pas la longueur de
  // `attendees`, qui comptait l'organisation et oubliait « peut-être » et file.
  const liens = _orgLiaisons();
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Prévenir les inscrits</div>
    <div class="modal-subtitle">${_destinatairesActivite(_sortiePourParticipation(ev) || ev).length} personne(s) recevront une notification.</div>
    <label class="field"><span>Message</span>
      <textarea class="textarea" id="evBroadcast" maxlength="200" placeholder="Ex : on se retrouve finalement devant l'entrée nord !"></textarea>
    </label>
    <button class="btn primary block"${liens.clic(function () { _sendEventBroadcast(id); })}>Envoyer</button>
  `);
  liens.lier(document.getElementById("modalContent"));
}

// LOT-19 (audit UX/UI du 2026-11-10, IRL-C63) : « Message envoyé aux inscrits »
// partait avant toute écriture, sans lire un seul verdict — un refus (réseau,
// droits) laissait croire que tout le monde était prévenu. On attend chaque
// écriture et on dit ce qui est vrai : combien sur combien.
// ⚠️ LA FENÊTRE NE SE FERME QU'AU VERDICT (2026-11-27). Elle se fermait AVANT
// l'envoi : sur un refus, « Message non envoyé — réessaie » invitait à retaper un
// texte que la fenêtre rouverte n'avait plus. Et chaque appui tirait une clé
// neuve — or la base dérive de la clé l'identifiant des lignes : renvoyer un
// message dont l'échec n'était qu'apparent (écrit, réponse perdue) le notifiait
// une SECONDE fois à tous. Le geste garde donc sa clé tant que l'activité et le
// texte sont les mêmes ; un rejeu est absorbé par la base.
async function _sendEventBroadcast(id) {
  const ev = _findCanonicalEvent(id);
  const champ = document.getElementById("evBroadcast");
  const txt = ((champ && champ.value) || "").trim();
  if (!ev || !txt) { toast("Écris un message"); return; }
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const cibles = _destinatairesActivite(_sortiePourParticipation(ev) || ev);
  if (!window._supaReal) {
    closeModal();
    toast(cibles.length ? "Message enregistré sur cet appareil" : "Personne à prévenir pour l'instant");
    return;
  }
  const bouton = champ.parentNode && champ.parentNode.parentNode ? champ.parentNode.parentNode.querySelector("button.btn.primary") : null;
  if (bouton && bouton.disabled) return;
  const texte = txt.slice(0, 200);
  let geste = window._evDiffusionGeste;
  if (!geste || geste.id !== id || geste.texte !== texte || geste.compte !== MY_UID) {
    geste = window._evDiffusionGeste = { id: id, texte: texte, compte: MY_UID, cle: _cleGeste() };
  }
  if (bouton) { bouton.disabled = true; bouton.setAttribute("aria-busy", "true"); }
  // Village à 100 (A3) : la base écrit le message à chacun (au-delà de 60) et rend le
  // compte. Le texte part BRUT : la base l'échappe et le borne à 200. Elle est appelée
  // même si la liste locale est vide (appareil pas encore synchronisé).
  let v;
  try { v = await _prevenirInscrits(ev, "event_update", texte, geste.cle); }
  finally { if (bouton && bouton.isConnected) { bouton.disabled = false; bouton.removeAttribute("aria-busy"); } }
  const ok = v.prevenues, total = v.total;
  // Rien n'est parti (refus, ou zéro sur N) : la fenêtre reste, avec son texte.
  const rate = !!v.motif || (total > 0 && ok === 0);
  if (!rate) {
    if (window._evDiffusionGeste === geste) window._evDiffusionGeste = null;
    // La fenêtre de CE message seulement : la personne a pu passer à autre chose.
    if (champ.isConnected && document.getElementById("evBroadcast") === champ) closeModal();
  }
  if (v.motif) toast(_pourquoiPrevenir(v.motif, "⚠️ Message non envoyé — réessaie"), "warning");
  else if (!total) toast("Personne à prévenir pour l'instant");
  else if (ok === total) toast("Message envoyé à " + total + " personne" + (total > 1 ? "s" : ""));
  else if (ok === 0) toast("⚠️ Message non envoyé — réessaie", "warning");
  // Pas de « réessaie » ici : un second envoi repartirait vers TOUS, déjà prévenus compris.
  else toast("⚠️ Message envoyé à " + ok + " personne" + (ok > 1 ? "s" : "") + " sur " + total + " — les autres ne l'ont pas reçu", "warning");
}

// Signalement d'un événement (parité avec posts / profils).
// ⚠️ CETTE PORTE EST OUVERTE AUX VISITEURS : `openEventDetails` est un chemin
// invité assumé et le bouton « Signaler cette activité » s'affiche dès que la
// rencontre n'est pas la sienne. Sans compte, `MY_UID` est un `u_<aléatoire>`
// fabriqué, la RLS refuse l'insert — et la personne lisait « Signalement envoyé
// — merci ». D'où la porte d'authentification, l'`await` et la lecture du
// verdict (2026-09-10, même famille que les trois autres portes).
async function reportEvent(id) {
  if (!id) return;
  try {
    if (typeof requireAuthentication === "function" && !requireAuthentication("signaler")) return;
  } catch (e) {}
  // ⚠️ UN ÉCHEC ICI NE DOIT PAS ENCHAÎNER : `motif = ""` n'est pas `null`, donc
  // la garde ci-dessous laissait passer, et le signalement partait sans motif ni
  // fenêtre. On abandonne, et on le dit au journal.
  var motif = null;
  try {
    if (typeof _demanderMotifSignalement === "function") motif = await _demanderMotifSignalement("cette activité");
    else motif = "";
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("signalement_motif_indisponible " + ((e && e.message) || "?")); } catch (e2) {}
    motif = null;
  }
  if (motif === null) return;
  var ok = false;
  try { if (typeof supaReport === "function") ok = await supaReport("event", id, motif); } catch (e) { ok = false; }
  if (typeof messageSignalement === "function") messageSignalement(ok); else toast(ok ? "Signalement envoyé" : "Signalement non envoyé — réessaie", ok ? "success" : "warning");
  if (ok && typeof _accuserReceptionSignalement === "function") _accuserReceptionSignalement();
}

const sortiesStudioEnCreation = new Set();

// ══════════════════════════════════════════════════════════════════════════
// UN SEUL ENVOI DU FORMULAIRE À LA FOIS — DANS LE MOTEUR (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// La garde contre le double appui ne vivait que dans l'habillage UI-6A0 : lot
// coupé depuis le pilotage, deux appuis pendant le géocodage publiaient DEUX
// activités. Et là où elle vivait, elle tenait jusqu'à la fin de TOUTE la
// publication (couverture, écriture, dates d'une série) alors que la fenêtre est
// fermée depuis longtemps : un second formulaire ouvert entre-temps voyait ses
// appuis avalés sans un mot. Le verrou couvre donc la phase FORMULAIRE seule —
// de l'appui à la fermeture de la fenêtre, attentes comprises (admission,
// référentiel des passions, géocodage) — et se relâche dès qu'elle est fermée :
// la publication qui suit porte ses propres identifiants et ne bloque personne.
// Un jeton par appel : la fin d'une publication ne relâche jamais le verrou d'un
// AUTRE formulaire.
let _evEnvoiFormulaire = null;
// ── ERREURS DU FORMULAIRE, SOUS LE CHAMP (2026-11-27, ergonomie b) ──────────
// L'erreur ne vivait que dans un toast de 3 s, en haut de l'écran, loin du champ
// (souvent hors de vue sur un téléphone, et jamais annoncée sur le champ). Elle
// s'écrit maintenant DANS le bloc du champ (`.champ-erreur`, LOT-6), le champ
// porte `aria-invalid` et `aria-describedby`, et le focus va au premier champ
// fautif dans l'ordre de la page. Le toast reste, pour le même message.
// Le message vit dans le `<label class="field">` du champ (le module UI-6A0
// déplace ces blocs : le message suit) ; `aria-hidden` le garde hors du NOM du
// champ, `aria-describedby` en fait sa DESCRIPTION.
function _evBlocChamp(champ) {
  return champ ? (champ.closest(".field") || champ.parentElement) : null;
}
function _evEffacerErreurs() {
  document.querySelectorAll("#modalBackdrop [data-ev-erreur]").forEach(function (m) {
    const champ = document.getElementById(m.getAttribute("data-ev-erreur"));
    if (champ) {
      champ.removeAttribute("aria-invalid");
      const d = (champ.getAttribute("aria-describedby") || "").split(/\s+/).filter(function (x) { return x && x !== m.id; }).join(" ");
      if (d) champ.setAttribute("aria-describedby", d); else champ.removeAttribute("aria-describedby");
    }
    m.remove();
  });
}
function _evMarquerErreurs(liste) {
  _evEffacerErreurs();
  const posees = [];
  liste.forEach(function (e) {
    const champ = document.getElementById(e.champ);
    const bloc = _evBlocChamp(champ);
    if (!champ || !bloc) return;
    const m = document.createElement("span");
    m.className = "champ-erreur ev-champ-erreur";
    m.id = e.champ + "Erreur";
    m.setAttribute("data-ev-erreur", e.champ);
    m.setAttribute("aria-hidden", "true");
    m.textContent = e.message;
    bloc.appendChild(m);
    champ.setAttribute("aria-invalid", "true");
    const d = (champ.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
    if (d.indexOf(m.id) < 0) d.push(m.id);
    champ.setAttribute("aria-describedby", d.join(" "));
    // Corriger le champ efface son message.
    const effacer = function () {
      champ.removeEventListener("input", effacer); champ.removeEventListener("change", effacer);
      champ.removeAttribute("aria-invalid");
      const r = (champ.getAttribute("aria-describedby") || "").split(/\s+/).filter(function (x) { return x && x !== m.id; }).join(" ");
      if (r) champ.setAttribute("aria-describedby", r); else champ.removeAttribute("aria-describedby");
      m.remove();
    };
    champ.addEventListener("input", effacer);
    champ.addEventListener("change", effacer);
    posees.push({ champ: champ, message: e.message });
  });
  if (!posees.length) { if (liste[0]) toast(liste[0].message, "error"); return; }
  // Le PREMIER dans l'ordre de la page, quel que soit l'ordre des contrôles.
  posees.sort(function (a, b) { return a.champ.compareDocumentPosition(b.champ) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
  const premier = posees[0];
  // Un champ replié dans « Plus d'options » s'ouvre avant de recevoir le focus.
  const plie = premier.champ.closest("details:not([open])");
  if (plie) plie.open = true;
  try { premier.champ.focus({ preventScroll: true }); } catch (e) {}
  try { premier.champ.scrollIntoView({ block: "center" }); } catch (e) {}
  toast(premier.message, "error");
}

async function submitEvent(editId) {
  if (_evEnvoiFormulaire) return;
  const jeton = _evEnvoiFormulaire = {};
  const relacher = function () { if (_evEnvoiFormulaire === jeton) _evEnvoiFormulaire = null; };
  try { return await _submitEventCorps(editId, relacher); }
  finally { relacher(); }
}

// La passion choisie est connue du référentiel d'affichage, mais la liste blanche
// de publication (`chargerReferentielPassions`, asynchrone, lancée sans attente à
// l'ouverture du formulaire) n'a pas encore répondu : on l'ATTEND, bornée, au lieu
// de refuser avec « n'existe que chez toi » une passion du catalogue (2026-11-27).
// `chargerReferentielPassions` rend la main aussitôt quand une lecture est déjà en
// vol : on relit donc l'état jusqu'à ce qu'elle soit posée.
async function _evAttendrePassionCanonique(passion) {
  if (estPassionCanonique(passion)) return true;
  if (!window._supaReal || typeof chargerReferentielPassions !== "function" || !_irlPassionPlateConnue(passion)) return false;
  const fin = Date.now() + 6000;
  const pause = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  while (Date.now() < fin) {
    try { await Promise.race([chargerReferentielPassions(), pause(400)]); } catch (e) {}
    if (estPassionCanonique(passion)) return true;
    let etat = null;
    try { etat = (typeof window._referentielEtat === "function") ? window._referentielEtat() : null; } catch (e) {}
    if (etat && etat.complet && !etat.enVol) return false;   // la liste est là, et la passion n'y est pas
    await pause(250);
  }
  return estPassionCanonique(passion);
}

// ── CE QUE L'ÉCRAN DIT D'UN REFUS (2026-11-27) ──────────────────────────────
// Un message par cause (`window._evDernierRefus`, posé par app-08). « Réessaie
// quand tu auras du réseau » ne reste que pour une panne de réseau.
// Un refus DÉFINITIF (la même activité serait refusée à l'identique) ne laisse rien
// derrière lui : l'activité créée est retirée de l'appareil, la modification est
// défaite. Les autres (réseau, session, plafond, panne) gardent l'activité ici,
// marquée `_nonPubliee`, avec un geste pour la renvoyer (`republierActivite`).
const _EV_REFUS_DEFINITIFS = { passion: 1, droit: 1, identifiant: 1, contenu: 1, coorganisation: 1, payee: 1, introuvable: 1, compte: 1 };
function _evMotifRefus(evId) {
  const r = window._evDernierRefus;
  return (r && r.id === evId && r.motif) || "inconnu";
}
function _evMessageRefus(motif, edition) {
  switch (motif) {
    case "reseau": return edition ? "Enregistré ici, mais pas encore envoyé — réessaie quand tu auras du réseau"
      : "Enregistré ici, mais pas encore envoyé — publie-la depuis « Gérer » quand tu auras du réseau";
    case "session": return edition ? "Session expirée : reconnecte-toi, puis enregistre de nouveau"
      : "Session expirée : l'activité est gardée ici. Reconnecte-toi, puis publie-la depuis « Gérer »";
    case "plafond": return edition ? "Trop d'envois d'un coup : modification non enregistrée — réessaie dans une minute"
      : "Trop d'envois d'un coup : l'activité est gardée ici. Publie-la depuis « Gérer » dans une minute";
    case "passion": return edition ? "Modification refusée : cette passion n'est pas au catalogue des activités"
      : "Activité non publiée : cette passion n'est pas au catalogue des activités. Choisis-en une autre";
    case "coorganisation": return "Modification refusée : la coorganisation est suspendue";
    case "payee": return "Des places ont été payées pour cette sortie : crée une nouvelle activité pour la refaire";
    case "droit": return edition ? "Modification refusée : tu n'as pas, ou plus, le droit de modifier cette activité"
      : "Activité non publiée : ton compte n'est pas autorisé à en créer pour l'instant";
    case "introuvable": return "Modification non enregistrée : cette activité n'existe plus, ou tu n'en es plus l'organisateur";
    case "identifiant": return "Activité non publiée (identifiant déjà utilisé) — crée-la de nouveau";
    case "contenu": return edition ? "Modification refusée : une des informations n'est pas acceptée (texte trop long ?)"
      : "Activité non publiée : une des informations n'est pas acceptée (texte trop long ?)";
    case "compte": return "Activité non publiée : tu as changé de compte entre-temps";
    default: return edition ? "Modification non enregistrée : le serveur n'a pas répondu comme prévu — réessaie"
      : "Activité non publiée pour l'instant : elle est gardée ici — publie-la depuis « Gérer »";
  }
}
function _evRetirerLocale(evId) {
  state.userEvents = (state.userEvents || []).filter(function (e) { return e.id !== evId; });
  _setMyRsvpLocal(evId, null);
}
const _evRepublications = new Set();
// Le geste de renvoi d'une activité restée sur l'appareil (« Gérer » → « Publier
// maintenant », ou le message d'échec lui-même). Sans lui, « réessaie » n'avait
// aucun geste qui aboutisse : `supaPublishEvent` n'était appelée qu'à la création,
// et rouvrir l'activité passait par un UPDATE, qui ne crée rien.
async function republierActivite(id) {
  const ev = (state.userEvents || []).find(function (e) { return e.id === id; });
  if (!ev || !ev._nonPubliee || _evRepublications.has(id)) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  if (!window._supaReal || typeof supaPublishEvent !== "function") { toast("Toujours pas de connexion au serveur — réessaie plus tard", "warning"); return; }
  const compte = MY_UID;
  _evRepublications.add(id);
  if (document.querySelector("#modalBackdrop.active [data-republier]")) closeModal();
  toast("Publication en cours…");
  let ok = false, photoPerdue = false;
  try {
    if (typeof ev.coverUrl === "string" && ev.coverUrl.indexOf("data:") === 0 && typeof supaUploadMedia === "function") {
      let up = null;
      try { up = await supaUploadMedia(ev.id, "events", ev.coverUrl, "photo", { legere: true, cache: "3600" }); } catch (e) {}
      if (up && up.indexOf("http") === 0) ev.coverUrl = up; else photoPerdue = true;
    }
    window._evDernierRefus = null;
    ok = await supaPublishEvent(ev, compte);
  } finally { _evRepublications.delete(id); }
  if (MY_UID !== compte) return;
  if (!ok) {
    const motif = _evMotifRefus(id);
    if (_EV_REFUS_DEFINITIFS[motif]) { _evRetirerLocale(id); saveState(); renderIRL(); }
    toast(_evMessageRefus(motif, false), "warning");
    return;
  }
  delete ev._nonPubliee;
  saveState();
  if (typeof supaJoinEvent === "function") supaJoinEvent(id);
  renderIRL();
  try { if (typeof _refreshEventDetailIfOpen === "function") _refreshEventDetailIfOpen(id); } catch (e) {}
  if (photoPerdue) toast("Activité publiée sans sa photo : l'envoi a échoué — ajoute-la depuis « Modifier »", "warning");
  else toast("Activité publiée !", "success");
  // UNE carte par série, même quand ses dates partent une à une par ce geste.
  const serieAuFil = !!ev.seriesId && (state.userEvents || []).some(function (o) { return o.seriesId === ev.seriesId && _activiteDejaAuFil(o.id); });
  if (!serieAuFil) publierActiviteAuFil(ev);
  if (typeof _joinEventConversation === "function") {
    _joinEventConversation(ev).then(null, function (e) { try { diagLog("discussion d'activité : " + (e && e.message)); } catch (_) {} });
  }
}

async function _submitEventCorps(editId, relacher) {
  const formulaire = document.getElementById("evTitle");
  const discussion = !editId && formulaire?.dataset.discussionSource
    ? { id: formulaire.dataset.discussionSource, auteur: formulaire.dataset.discussionAuteur } : null;
  // Le passage en privé annule le rattachement public proposé dans la discussion.
  const sourceStudio = !editId && formulaire?.dataset.publicationStudio && !(discussion && _lireVisibilite() === "privee")
    ? formulaire.dataset.publicationStudio : null;
  const auteurStudio = discussion?.auteur || (sourceStudio && formulaire.dataset.auteurStudio);
  const formulaireStudioActif = () => MY_UID === auteurStudio && formulaire === document.querySelector("#modalBackdrop.active #evTitle");
  if ((sourceStudio || discussion) && !formulaireStudioActif()) return;
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("activite")) return;
  // Admission 18+ : organiser une rencontre exige la majorité déclarée. On le
  // demande AVANT d'écrire, pour ne pas laisser le refus RLS se manifester par
  // une écriture à zéro ligne — l'échec silencieux que CLAUDE.md interdit.
  if (!(await requireAdmission("activite", function () { return submitEvent(editId); }))) return;
  if ((sourceStudio || discussion) && !formulaireStudioActif()) return;
  // Invitation DIRECTE tenue dès maintenant : les attentes qui suivent (passion,
  // géocodage) laissent le temps de fermer la fenêtre, et le bouton avait promis
  // « Publier et inviter N personnes » — les invités ne se perdent pas en route.
  const inviteDirecteTenue = editId ? null : (function () {
    const c = window._evInviteCtx, b = document.getElementById("evInviteBandeau");
    return c && c.direct && (c.extras || []).length && b && b.getAttribute("data-jeton") === c.jeton ? c : null;
  })();
  const contactsApres = editId ? false : (function () {
    const c = window._evInviteCtx, b = document.getElementById("evInviteBandeau");
    return !!(c && c.direct && c.contacts && b && b.getAttribute("data-jeton") === c.jeton);
  })();
  const contactsChoisis = contactsApres ? ((window._evInviteCtx.contactsChoisis || []).slice()) : [];
  const g = (id) => document.getElementById(id);
  const title = (g("evTitle")?.value || "").trim();
  const passion = g("evPassion")?.value || "";
  const city = (g("evCity")?.value || "").trim();
  const date = g("evDate")?.value || "";
  const time = g("evTime")?.value;
  const desc = (g("evDesc")?.value || "").trim();
  const venue = (g("evVenue")?.value || "").trim();
  const address = (g("evAddress")?.value || "").trim();
  const postalCode = (g("evPostal")?.value || "").trim();
  // ⚠️ UNE SAISIE ILLISIBLE N'EST PAS « GRATUIT » (2026-11-27). Un champ `number`
  // rend `""` pour « 1e » ou « douze » : le prix partait à 0 sans un mot, et
  // `parseInt("1e3")` lisait UNE place là où le champ en annonçait mille.
  // `validity.badInput` dit qu'il y a une saisie que le navigateur n'a pas su lire.
  // 2026-11-27 (ergonomie b) : chaque erreur s'écrit SOUS son champ (et plus
  // seulement dans un toast de 3 s) ; toutes celles qu'on peut voir d'un coup
  // sont posées ensemble, et le focus va au premier champ fautif.
  _evEffacerErreurs();
  const erreurs = [];
  const erreur = (champ, message) => { if (!erreurs.some((e) => e.champ === champ)) erreurs.push({ champ, message }); };
  if (contientInterdit(title)) erreur("evTitle", MESSAGE_CONTENU_INTERDIT);
  if (contientInterdit(desc)) erreur("evDesc", MESSAGE_CONTENU_INTERDIT);
  if (g("evPrice")?.validity?.badInput) erreur("evPrice", "Prix illisible : écris un nombre (ou laisse vide pour gratuit)");
  if (g("evMax")?.validity?.badInput) erreur("evMax", "Nombre de places illisible : écris un nombre entier (ou laisse vide)");
  const prixBrut = String(g("evPrice")?.value || "").trim().replace(",", ".");
  const price = prixBrut === "" ? 0 : Number(prixBrut);
  // ⚠️ IRL-11, second volet (contre-revue Astra, 2026-09-15) : `parseInt("0") || null`
  // faisait d'une capacité SAISIE à 0 une capacité ILLIMITÉE — l'inverse de ce
  // que la personne a écrit, et l'inverse de la borne annoncée (« au moins 1 »).
  // Vide = illimité ; 0 = refusé comme tout nombre sous 1.
  const maxBrut = String(g("evMax")?.value || "").trim();
  const maxAttendees = maxBrut === "" ? null : Number(maxBrut);
  // ⚠️ BORNES REVALIDÉES ICI, pas seulement dans le `min` du champ (IRL-11,
  // 2026-09-14) : un prix négatif s'affichait « Gratuit », une capacité
  // négative rendait l'activité « complète » dès sa création.
  if (!(price >= 0) || price > 99999) erreur("evPrice", "Le prix doit être un montant positif (ou 0)");
  if (maxAttendees !== null && !Number.isInteger(maxAttendees)) erreur("evMax", "Le nombre de places doit être un nombre entier");
  if (maxAttendees !== null && (!(maxAttendees >= 1) || maxAttendees > 9999)) erreur("evMax", "Le nombre de places doit être au moins 1");
  const contact = (g("evContact")?.value || "").trim();
  const externalLink = (g("evLink")?.value || "").trim();
  const eventType = g("evType")?.value || "Autre";
  const coverUrl = (g("evCoverData")?.value || "").trim() || null;

  const durationH = parseFloat(g("evDuration")?.value || "2") || 2;

  if (title.length < 3) erreur("evTitle", "Titre trop court (3 caractères min)");
  if (!city) erreur("evCity", "Indique une ville");
  if (!date) erreur("evDate", "Choisis une date");
  if (!time) erreur("evTime", "Choisis une heure de départ");
  if (!passion) erreur("evPassion", "Sélectionne une passion");
  if (erreurs.length) { _evMarquerErreurs(erreurs); return; }
  // Politique OBLIGATOIRE (ADR-010). Le `<select>` ne propose plus que des
  // passions publiables, donc ce garde ne se déclenche que sur un état bâti
  // autrement (brouillon ancien, édition d'un événement d'avant le correctif).
  if (!(await _evAttendrePassionCanonique(passion))) {
    _evMarquerErreurs([{ champ: "evPassion", message: _irlPassionPlateConnue(passion)
      ? "Cette passion n'a pas encore pu être vérifiée — réessaie dans un instant."
      : "Cette passion n'existe que chez toi : choisis-en une du catalogue pour créer une activité." }]);
    return;
  }
  if (sourceStudio && !formulaireStudioActif()) return;

  const ts = new Date(date + "T" + time).getTime();
  if (isNaN(ts)) { _evMarquerErreurs([{ champ: "evDate", message: "Date invalide" }]); return; }
  // Créer un événement DANS LE PASSÉ n'avait aucun garde-fou : il partait en base
  // puis était filtré à l'affichage → l'organisateur ne le retrouvait jamais.
  // À l'ÉDITION aussi (IRL-11) : on ne peut pas DÉPLACER une activité dans le
  // passé ; on peut encore retoucher une activité déjà passée sans changer sa
  // date (correction d'un titre après coup).
  if (ts < Date.now() - 3600000) {
    const _dejaCetteDate = !!editId && (function () { const ex = _findCanonicalEvent(editId); if (!ex) return false; const jour = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10); return jour(Number(ex.date)) === jour(ts); })();
    if (!_dejaCetteDate) { _evMarquerErreurs([{ champ: "evDate", message: "Cette date est déjà passée" }]); return; }
  }

  const recurrence = editId ? null : (g("evRecurrence")?.value || "none");
  const occurrences = parseInt(g("evOccurrences")?.value || "6") || 6;

  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const existing = editId ? _findCanonicalEvent(editId) : null;
  if (editId && !existing) { toast("Activité introuvable"); return; }
  // Avant toute mutation : la copie locale d'une activité d'autrui prenait le
  // nouveau titre AVANT que la base ne refuse (2026-11-27).
  if (existing && !_canManageEvent(existing)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // L'activité telle qu'elle était : ce à quoi on revient si la base refuse
  // DÉFINITIVEMENT la modification, et la couverture à garder si la nouvelle ne part pas.
  const instantane = existing ? Object.assign({}, existing) : null;
  const couvertureAvant = (existing && typeof existing.coverUrl === "string" && /^https:\/\//i.test(existing.coverUrl)) ? existing.coverUrl : null;
  // Restée sur l'appareil (publication jamais aboutie) : « Enregistrer » la CRÉE en base.
  const jamaisPubliee = !!(existing && existing._nonPubliee);

  let avisModification = null;
  if (existing) {
    const changements = [];
    if (new Date(existing.date).toDateString() !== new Date(ts).toDateString()) changements.push("la date");
    if (_eventTimeLabel(existing) !== time) changements.push("l’horaire");
    if ([["venue", venue], ["address", address], ["postalCode", postalCode], ["city", city]]
        .some(([champ, valeur]) => String(existing[champ] || "").trim() !== valeur)) changements.push("le lieu de rendez-vous");
    if (changements.length) avisModification = "a modifié " + changements.join(", ").replace(/, ([^,]+)$/, " et $1") + " de ta sortie.";
  }

  const p = passionById(passion) || { emoji: "✨" };
  const visibiliteAvant = (existing && existing.visibilite) || "publique";
  const ev = Object.assign(existing || {}, {
    id: editId || uid(), title, passion,
    emoji: p.emoji, date: ts, time, city,
    venue, address, postalCode, desc,
    price, maxAttendees, contact, externalLink, eventType,
    coverUrl,
    durationH,
    endAt: ts + Math.round(durationH * 3600000),
    status: (existing && existing.status) || "active",
    recurrence: editId ? (existing.recurrence || "none") : (recurrence || "none"),
    seriesId: editId ? (existing.seriesId || null) : (recurrence && recurrence !== "none" ? "s_" + uid() : null),
    // ⚠️ COORGANISATION SUSPENDUE (16/11) : la base refuse (42501
    // `coorganisation_suspendue`) toute liste non vide. Reconduire la copie locale
    // d'avant la suspension rendait l'activité NON MODIFIABLE, pour toujours, sous
    // un message de réseau (2026-11-27). À rétablir avec les invitations à coorganiser.
    coOrganizers: [],
    // Choisie à la création, modifiable à l'édition depuis le 2026-11-27 ; sans le choix à l'écran
    // (ancien formulaire), l'édition garde celle de l'activité.
    visibilite: (editId && !document.querySelector('input[name="evVisibilite"]'))
      ? ((existing && existing.visibilite) || "publique") : _lireVisibilite(),
    convId: (existing && existing.convId) || null,
    organizerId: (existing && existing.organizerId) || meId,
    attendees: (existing && existing.attendees) || [meId],
    maybes: (existing && existing.maybes) || [],
    waitlist: (existing && existing.waitlist) || [],
    checkedIn: (existing && existing.checkedIn) || [],
    lat: (existing && _evPointValide(existing.lat, existing.lng)) ? existing.lat : null,
    lng: (existing && _evPointValide(existing.lat, existing.lng)) ? existing.lng : null,
  });

  // Coordonnées : ① choisies via l'autocomplétion d'adresse (les plus précises),
  // ② dictionnaire de villes, ③ géocodage Nominatim de l'adresse complète.
  const picked = window._evPickedCoords;
  const pointDuLieu = !!(picked && _evPointValide(picked.lat, picked.lng) && (picked.lieu == null || picked.lieu === _evSignatureLieu(city, postalCode, address)));
  if (pointDuLieu) { ev.lat = picked.lat; ev.lng = picked.lng; }
  else {
    // Le lieu a été retapé : l'ancien point n'est plus le sien. Mieux vaut une
    // activité sans point (la carte retombe sur la ville) qu'un point ailleurs.
    if (picked && _evPointValide(picked.lat, picked.lng)) { ev.lat = null; ev.lng = null; }
    const known = cityToLatLng(city);
    if (known) { ev.lat = known[0]; ev.lng = known[1]; }
    else {
      // Ne PAS forcer « France » : un événement à Lisbonne ou Berlin n'était
      // jamais géolocalisé (donc absent de la carte) à cause de ce suffixe.
      const geo = await _geocodeAddress([venue, address, postalCode, city].filter(Boolean).join(", "));
      if (geo) { ev.lat = geo.lat; ev.lng = geo.lng; }
    }
  }
  // La première validation ferme la modale avant toute nouvelle attente.
  // Un double appui ou une fermeture pendant le géocodage s'arrête ici.
  if ((sourceStudio || discussion) && !formulaireStudioActif()) return;
  if (sourceStudio && discussion && activiteEstPrivee(ev)) {
    toast("La visibilité a changé. Vérifie ton choix avant de publier.", "warning");
    return;
  }
  if (sourceStudio && !window._supaReal && messageDisponiblePourSortie(sourceStudio)?.sortieDifferee === "aProposer") {
    toast("Reconnecte-toi pour publier la sortie et la relier à ton message.", "warning");
    return;
  }
  window._evPickedCoords = null;

  // Origine « pont Fil → IRL » : lue AVANT closeModal (le marqueur vit sur le
  // modal) et consommée, pour qu'une création ultérieure n'en hérite pas.
  const fromFeed = feedIrlBridgeConsumeOrigin();
  // Invitation d'une conversation : lue elle aussi AVANT closeModal (le bandeau
  // vit dans le formulaire), et jamais à l'édition.
  const inviteConv = editId ? null : (lireInvitationFormulaire() || inviteDirecteTenue);
  // Le choix « Publier aussi dans le fil » (2026-11-23) : lu au même moment.
  const auFil = editId ? false : _lireChoixAuFil();
  const ecranStudio = sourceStudio && document.querySelector(".screen.active");

  closeModal();
  relacher();
  // Sans client Supabase (SDK non chargé), rien ne sera « publié » (2026-11-27).
  toast(editId || !window._supaReal ? "Enregistrement…" : "Publication en cours…");

  let photoNonEnvoyee = false;
  // Photo de couverture : upload sur Storage AVANT l'insert. Avant, le data URL
  // base64 partait tel quel dans events.cover_url → des centaines de Ko de base64
  // en base, rechargés à chaque supaLoadEvents pour TOUS les comptes.
  if (coverUrl && coverUrl.indexOf("data:") === 0 && typeof supaUploadMedia === "function" && window._supaReal) {
    try {
      // Légère et cache d'une heure (2026-11-09) : une activité modifiée RÉÉCRIT
      // sa couverture au même chemin (`upsert`, clé = identifiant de l'activité).
      const up = await supaUploadMedia(ev.id, "events", coverUrl, "photo", { legere: true, cache: "3600" });
      ev.coverUrl = (up && up.indexOf("http") === 0) ? up : null;
    } catch (e) { ev.coverUrl = null; }
    // ⚠️ UN ENVOI DE PHOTO RATÉ N'EFFACE PLUS L'ANCIENNE (2026-11-27). `ev` EST
    // l'activité existante, déjà réécrite plus haut : l'échec posait `null`, que
    // l'UPDATE envoyait — la couverture disparaissait en base et chez tout le
    // monde, sous « Activité mise à jour ». L'ancienne est gardée, et c'est dit.
    if (!ev.coverUrl) { photoNonEnvoyee = true; ev.coverUrl = couvertureAvant; }
  }

  // Occurrences suivantes d'un événement récurrent : de VRAIS événements qui
  // partagent le seriesId (chacun a ses inscrits et sa discussion).
  if ((sourceStudio || discussion) && MY_UID !== auteurStudio) return;
  if (sourceStudio && !messageDisponiblePourSortie(sourceStudio)) {
    toast("La proposition de sortie a changé. Rouvre le menu de ton message.");
    return;
  }
  const extraOccurrences = [];
  if (!editId && recurrence && recurrence !== "none") {
    _recurrenceDates(ts, recurrence, occurrences).forEach(t => {
      extraOccurrences.push(Object.assign({}, ev, {
        id: uid(), date: t, endAt: t + Math.round(durationH * 3600000),
        attendees: [meId], maybes: [], waitlist: [], checkedIn: [], convId: null,
      }));
    });
  }

  if (!editId) {
    state.userEvents = state.userEvents || [];
    state.userEvents.unshift(ev);
    extraOccurrences.forEach(o => state.userEvents.unshift(o));
    state.user.joinedEvents = state.user.joinedEvents || [];
    [ev].concat(extraOccurrences).forEach(o => {
      if (!auFil) marquerActiviteHorsFil(o.id);
      if (!state.user.joinedEvents.includes(o.id)) state.user.joinedEvents.push(o.id);
      _setMyRsvpLocal(o.id, "going");
    });
  }
  saveState();
  renderIRL();

  // Sync Supabase — on ne ment plus sur le résultat (même leçon que les bobines
  // fantômes du 2026-07-19 : « publié ! » alors que rien n'était en base).
  let ok = true;
  let motifRefus = null;
  let datesPubliees = 0, datesRefusees = 0, datesGardees = 0;
  let lienStudio = null;
  const backend = !!window._supaReal;
  if (backend) {
    const postStudio = sourceStudio && (state.userPosts || []).find(p => p.id === sourceStudio && p.authorId === meId);
    if (postStudio) {
      // Si l'app ferme entre les deux écritures, le menu du message peut reprendre le lien.
      postStudio.sortieARelier = ev.id;
      saveStateNow();
      sortiesStudioEnCreation.add(ev.id);
    }
    try {
      window._evDernierRefus = null;
      ok = (editId && !jamaisPubliee) ? await supaUpdateEvent(ev) : await supaPublishEvent(ev, auteurStudio);
    } finally {
      if (postStudio) sortiesStudioEnCreation.delete(ev.id);
    }
    if (discussion && MY_UID !== auteurStudio) return;
    // ⚠️ UN REFUS NE LAISSE PLUS UNE ACTIVITÉ FANTÔME (2026-11-27). L'activité était
    // posée dans `state.userEvents` AVANT l'écriture, et y restait quel que soit le
    // verdict : l'organisateur la voyait dans sa liste, personne d'autre, et aucun
    // geste ne la renvoyait. (Le Studio garde son propre chemin de reprise.)
    if (!ok) motifRefus = _evMotifRefus(ev.id);
    if (ok && jamaisPubliee) delete ev._nonPubliee;
    if (!ok && !sourceStudio) {
      const definitif = !!_EV_REFUS_DEFINITIFS[motifRefus];
      if (definitif && editId && !jamaisPubliee) {
        // La modification refusée est DÉFAITE : l'écran ne montre pas un titre ou
        // une heure que la base — donc tous les inscrits — n'a pas.
        Object.keys(ev).forEach(function (k) { if (!(k in instantane)) delete ev[k]; });
        Object.assign(ev, instantane);
      } else if (definitif) {
        [ev].concat(extraOccurrences).forEach(function (o) { _evRetirerLocale(o.id); });
      } else if (!editId) {
        [ev].concat(extraOccurrences).forEach(function (o) { o._nonPubliee = true; });
      }
      saveState();
    }
    if (sourceStudio) {
      if (meId !== MY_UID) return;
      // Un timeout peut suivre un INSERT réussi. Le menu vérifiera la même sortie.
      if (ok) {
        const message = state.userPosts.find(p => p.id === sourceStudio && p.authorId === meId);
        if (message?.sortieDifferee === "aProposer") {
          message.sortieDifferee = "publiee";
          saveStateNow();
        }
        lienStudio = await relierSortieStudio(sourceStudio, ev.id);
      }
      if (meId !== MY_UID) return;
    }
    // L'organisateur DOIT être une vraie ligne event_attendees, sinon son propre
    // événement affichait « 0 inscrit » chez tous les autres comptes.
    if (ok && (!editId || jamaisPubliee) && typeof supaJoinEvent === "function") supaJoinEvent(ev.id);
    // Village à 100 (A3) : la base prévient chaque inscrit ; une notification qui n'a
    // pas pu partir est dite APRÈS la confirmation (le compte rendu, pas un espoir).
    // Devenue PRIVÉE : sa carte du fil part (la base la masque déjà aux non-admis,
    // c'est ici l'auteur qui la retire), et le rattrapage ne la republiera pas.
    if (ok && editId && visibiliteAvant !== "privee" && activiteEstPrivee(ev)) {
      retirerCarteActiviteDuFil(ev.id);
      try { if (window.tel && tel.action) tel.action("activite_privee_creee", { v: 1, conv: false, serie: false, edition: true }); } catch (e) {}
    }
    // ⚠️ SEUL UN CHANGEMENT UTILE AUX INSCRITS LES PRÉVIENT (2026-11-27, sujet 147) :
    // date, horaire ou lieu (`avisModification`). Une coquille de titre partait en
    // « a modifié un événement » à chaque inscrit et consommait le plafond serveur
    // de 3 diffusions/heure (partagé avec « Prévenir les inscrits ») — le vrai
    // changement de lieu, ensuite, était refusé.
    if (ok && editId && !jamaisPubliee && avisModification) {
      _prevenirInscrits(ev, "event_update", avisModification).then(function (v) {
        // Un refus dit son motif (activité ancienne, terminée, débit…) : sans lui, l'écran se taisait.
        // …et un refus SANS libellé connu aussi (réseau, 500, `non_autorise`) : l'appareil de
        // création, dont la copie ne connaît aucun inscrit, restait muet (2026-11-27).
        if (v && v.motif && !v.personne) toast(_pourquoiPrevenir(v.motif, "⚠️ Activité mise à jour, mais les inscrits n'ont pas pu être prévenus du changement"), "warning");
        else if (v && v.total && v.prevenues < v.total) toast("⚠️ " + (v.total - v.prevenues) + " inscrit·e(s) sur " + v.total + " n'ont pas été prévenu·e(s) de la modification", "warning");
      });
    }
    // Les occurrences suivantes partent ensuite (en série, pour ne pas saturer).
    // Seulement si la première est partie : sinon elles ont suivi son sort ci-dessus.
    for (const o of (ok ? extraOccurrences : [])) {
      if ((sourceStudio || discussion) && MY_UID !== auteurStudio) return;
      const okOcc = await supaPublishEvent(o, auteurStudio);
      if ((sourceStudio || discussion) && MY_UID !== auteurStudio) return;
      if (okOcc) { datesPubliees++; if (typeof supaJoinEvent === "function") supaJoinEvent(o.id); }
      else if (!sourceStudio) {
        // « N dates publiées ! » comptait aussi celles que la base avait refusées.
        datesRefusees++;
        if (_EV_REFUS_DEFINITIFS[_evMotifRefus(o.id)]) _evRetirerLocale(o.id);
        else { o._nonPubliee = true; datesGardees++; }
      }
    }
    if (datesRefusees) saveState();
  } else if (!editId && !sourceStudio) {
    // Sans client Supabase, rien n'est parti : l'activité attend son geste de renvoi.
    [ev].concat(extraOccurrences).forEach(function (o) { o._nonPubliee = true; });
    saveState();
  }
  // Funnel : une création = un résultat, celui de l'écriture réellement exécutée.
  // Une ÉDITION n'est pas une création et n'entre pas dans le funnel.
  if (!editId) irlFunnelTrackCreate(ev.id, backend ? ok : null, fromFeed);
  // Mesure d'usage de l'option privée (2026-11-26) : un compteur, aucune donnée.
  if (!editId && ok && backend && activiteEstPrivee(ev)) {
    try { if (window.tel && tel.action) tel.action("activite_privee_creee", { v: 1, conv: !!(inviteConv && !inviteConv.direct), directe: !!(inviteConv && inviteConv.direct), serie: extraOccurrences.length > 0 }); } catch (e) {}
  }
  renderIRL();
  if ((sourceStudio || discussion) && MY_UID !== auteurStudio) return;
  const studioQuitte = sourceStudio && (!ecranStudio?.classList.contains("active")
    || document.getElementById("modalBackdrop")?.classList.contains("active"));
  const confirmationStudio = sourceStudio && !studioQuitte && ok && backend && !inviteConv
    && proposerInvitationActivite(ev, { postId: sourceStudio, auteur: auteurStudio, lien: lienStudio }, false, discussion);
  // ⚠️ LE TYPE EST CONDITIONNEL, ET C'EST LE POINT. Le message d'échec a perdu son
  // « ⚠️ » de tête : sans un type distinct, il serait peint exactement comme la
  // confirmation juste au-dessus, et « pas encore envoyé » se lirait comme
  // « publié ». Passer "warning" en dur teindrait au contraire le succès en alerte.
  if (!studioQuitte && !confirmationStudio) {
    if (sourceStudio && (!backend || !ok)) {
      toast(backend
        ? "Publication à confirmer. Tu peux réessayer le lien depuis le menu de ton message."
        : "Sortie enregistrée uniquement sur cet appareil.", "warning");
    } else if (sourceStudio && lienStudio !== "liee") {
      toast(lienStudio === "attente"
        ? "Sortie publiée. Pour réessayer le lien, ouvre le menu de ton message."
        : "Sortie publiée. Le lien avec ton message a été refusé.", "warning");
    } else if (!backend) {
      // ⚠️ SANS SERVEUR, RIEN N'EST « PUBLIÉ » (2026-11-27). `ok` restait vrai faute
      // d'écriture tentée : « Activité publiée ! », en vert, pour une activité que
      // personne d'autre ne verra.
      toast(editId ? "Modification enregistrée uniquement sur cet appareil."
        : "Activité enregistrée uniquement sur cet appareil : personne d'autre ne la voit. Publie-la depuis « Gérer » une fois la connexion revenue.", "warning");
    } else if (!ok) {
      // Un message par cause ; toucher celui d'une activité gardée ici la renvoie.
      const creation = !editId || jamaisPubliee;
      toast(_evMessageRefus(motifRefus, !creation), "warning",
        creation && !_EV_REFUS_DEFINITIFS[motifRefus] ? function () { republierActivite(ev.id); } : null);
    } else if (photoNonEnvoyee) {
      toast(editId
        ? (couvertureAvant ? "Activité mise à jour, mais la nouvelle photo n'a pas pu être envoyée — l'ancienne est gardée"
          : "Activité mise à jour, mais la photo n'a pas pu être envoyée — réessaie depuis « Modifier »")
        : "Activité publiée sans sa photo : l'envoi a échoué — réessaie depuis « Modifier »", "warning");
    } else if (datesRefusees) {
      toast((datesPubliees + 1) + " date" + (datesPubliees ? "s" : "") + " publiée" + (datesPubliees ? "s" : "") + " sur " + (extraOccurrences.length + 1)
        + " : les autres n'ont pas pu partir" + (datesGardees ? " — publie-les depuis « Gérer »" : ""), "warning");
    } else toast(editId ? "Activité mise à jour"
        : activiteEstPrivee(ev) && !inviteConv ? "Activité privée créée : invite les personnes qui pourront la voir"
        : extraOccurrences.length ? `${extraOccurrences.length + 1} dates publiées !` : "Activité publiée !",
      "success");
  }
  // L'invitation ne se propose que si l'activité EXISTE pour les autres :
  // publiée côté serveur (`backend && ok`), et jamais à l'édition.
  // Créée depuis une conversation : l'invitation part DANS la conversation
  // (carte d'activité) à la place de la fenêtre « Inviter mes amis ».
  if (inviteConv) {
    envoyerInvitationActivite(ev, inviteConv, ok && backend);
    if (contactsApres && ok && backend) {
      if (!(contactsChoisis.length && ouvrirContactsChoisis(ev, contactsChoisis))) proposerInvitationActivite(ev, null, true);
    }
  } else if (ok && backend && !editId && !sourceStudio) {
    if (!(contactsChoisis.length && ouvrirContactsChoisis(ev, contactsChoisis))) proposerInvitationActivite(ev, null, contactsApres, discussion);
  }
  // …et sa carte arrive dans le fil, sans geste de plus (cf. `publierActiviteAuFil`).
  // …seulement si la personne l'a choisi (« Publier aussi dans le fil »). Refusée,
  // l'activité est notée HORS FIL : le rattrapage ne la publiera jamais non plus.
  if (ok && backend && !editId && auFil) publierActiviteAuFil(ev);
  // LOT-22 (audit UX/UI du 2026-11-10, IRL-C51) : tant que l'organisation
  // n'avait pas ouvert la discussion elle-même, aucun participant ne pouvait y
  // entrer (« La discussion n'est pas encore ouverte… »). Elle est créée ICI,
  // dès la publication confirmée, par le chemin existant
  // (`_joinEventConversation` → `supaCreateEventConversation`, réservé à qui
  // gère l'activité) : aucune règle serveur nouvelle, aucune migration.
  if (ok && backend && !editId && typeof _joinEventConversation === "function") {
    _joinEventConversation(ev).then(function (entre) {
      if (!entre) { try { diagLog("discussion d'activité : création à la publication refusée " + ev.id); } catch (e) {} }
    }, function (e) { try { diagLog("discussion d'activité : " + (e && e.message)); } catch (_) {} });
  }
}

// Les deux écritures ont des verdicts distincts. Une nouvelle tentative porte
// sur les mêmes identifiants et ne crée jamais une deuxième sortie.
async function relierSortieStudio(postId, eventId) {
  const auteur = MY_UID;
  const retrouverMessage = () => (state.userPosts || []).find(p => p.id === postId && p.authorId === auteur);
  let post = retrouverMessage();
  if (post && eventId && post.eventId === eventId && !post.sortieARelier) return "liee";
  if (!post || !eventId || post.sortieARelier !== eventId) return "refusee";
  if (sortiesStudioEnCreation.has(eventId)) return "attente";
  let reponse;
  try {
    reponse = await supa.rpc("relier_publication_sortie", { p_post_id: postId, p_event_id: eventId });
  } catch (_) { return "attente"; }
  if (!reponse || reponse.error || typeof reponse.data !== "boolean") return "attente";
  post = retrouverMessage();
  if (MY_UID !== auteur || !post) return "refusee";
  if (post.sortieARelier !== eventId) return post.eventId === eventId ? "liee" : "refusee";
  delete post.sortieARelier;
  const liee = reponse.data === true;
  if (liee) {
    const copies = allPostCopies(postId).concat((window._feedExtraPosts || []).filter(p => p.id === postId));
    copies.forEach(p => { p.eventId = eventId; });
    window._feedDomSig = null;
  }
  saveStateNow();
  if (liee && document.getElementById("screen-feed")?.classList.contains("active")) renderFeed();
  if (liee) window.PassioUIV3?.decorateOpenPost?.();
  return liee ? "liee" : "refusee";
}

