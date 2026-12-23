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
// Motifs : reseau · session · plafond · passion · coorganisation · payee · droit ·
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
  if (/activite_payee_passee/.test(msg)) return "payee";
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
  const session = passioParticipation();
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
    if (!session.actuelle()) return [];
    const lectureAcces = ++_numeroLectureSorties;
    const { adresses, lu: adressesLues, parRpc: adressesParRpc } = await supaLireAdresses(rows.map(r => r.id));
    if (!session.actuelle()) return [];
    const profs = await _resolveProfilesByIds(rows.map(r => r.organizer_id || r.author_id));
    // Charger les vrais participants (compteurs/avatars cross-compte). Sans ça,
    // supaLoadEvents renvoyait attendees:[] → tout événement affichait "0 inscrit"
    // même si plusieurs comptes l'avaient rejoint. (Corrigé le 2026-06-18.) Une
    // lecture en échec laisse les listes vides : les activités, déjà chargées,
    // survivent sans leurs participants.
    const { attByEvent, maybeByEvent, waitByEvent, checkedByEvent, countsByEvent, listesLues, comptesLus } = await supaLireParticipants(rows.map(r => r.id));
    if (!session.actuelle()) return [];
    const sorties = rows.map(r => ({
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
    return session.noterListe(sorties, lectureAcces);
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
    return e ? [e.id, e.title, e.date, e.status, e.updatedAt, e._accesPrive, e._adresseInconnue,
      (e.attendees || []).length, (e.maybes || []).length, (e.waitlist || []).length,
      e.counts ? [e.counts.going, e.counts.maybe, e.counts.waitlist, e.counts.checked_in, e.counts.confirmes].join(",") : ""].join("|") : "";
  }).sort().join("~");
}
function fusionnerEvenementsServeur(evs) {
  if (!evs || !evs.length) return false;
  const sessionRsvp = passioParticipation();
  const arr = state.seed.events || (state.seed.events = []);
  const avant = _evenementsSig(arr);
  // La décision d'accès peut rester la même alors que le lieu a changé.
  // Comparer les valeurs de la fiche ouverte avant toute mutation en place,
  // sans faire entrer l'adresse ni le contact dans la signature de la liste.
  const idFiche = window._openEventDetailId;
  const fiche = () => idFiche && arr.find(ev => ev && ev.id === idFiche);
  const { address, contact } = fiche() || {};
  evs.forEach(function (ev) {
    const i = arr.findIndex(function (e) { return e && e.id === ev.id; });
    const precedente = arr[i];
    if (sessionRsvp.sortieDepassee(ev)) return;
    if (precedente && precedente._lectureSortie > ev._lectureSortie) {
      // Une requête de liste lente peut avoir lu les droits en dernier.
      sessionRsvp.fusionnerAcces(precedente, ev);
      return;
    }
    if (!sessionRsvp.fusionnerAcces(ev, precedente)) return;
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
  const apres = fiche();
  const change = _evenementsSig(arr) !== avant || !!(apres && (apres.address !== address || apres.contact !== contact));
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
    _lectureListeSorties.session.actuelle();
}

// Avis « liste peut-être pas à jour » (2026-11-27) : posé en tête de la liste
// quand la dernière lecture a échoué, l'écran étant affiché et le réseau
// annoncé présent ; reposé par `renderIRL` tant que l'échec dure. Pas de toast :
// la relecture part aussi au retour au premier plan, il se répéterait.
let _lectureSortiesEnEchec = null;
function retirerAvisLectureSorties() {
  _lectureSortiesEnEchec = null;
  document.getElementById("irlAvisLecture")?.remove();
}
function reessayerLectureSorties() {
  if (!_lectureSortiesEnEchec?.session.actuelle() || navigator.onLine === false || !_irlEcranVisible()) return;
  // Le démarrage différé peut déjà relire sous l'avis. Seul un appui sur
  // « Réessayer » réserve une relance, même si on appuie plusieurs fois.
  if (_evenementsLectureEnVol) _lectureSortiesEnEchec.reessayer = true;
  else rafraichirEvenements(true);
}
function avisLectureSortiesEchec() {
  const liste = document.getElementById("eventList");
  if (!_lectureSortiesEnEchec?.session.actuelle() || !liste || navigator.onLine === false || !_irlEcranVisible()) return;
  if (liste.querySelector("#irlAvisLecture")) return;
  liste.insertAdjacentHTML("afterbegin",
    '<div class="irl-avis-exemples" id="irlAvisLecture" role="status"><p>La liste n\'a pas pu être mise à jour.</p>'
    + '<button type="button" class="btn ghost" onclick="reessayerLectureSorties()">Réessayer</button></div>');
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
  // La session distingue aussi un aller-retour A → B → A avec le même état.
  const lecture = { etat: state, compte: MY_UID, session: passioParticipation() };
  let reessayer = false;
  _evenementsLectureEnVol = true;
  _evenementsLusA = Date.now();
  retirerAvisSortiesExemples();
  try {
    const evs = await supaLoadEvents(null, null, true);
    if (!lecture.session.actuelle()) return false;
    let change = fusionnerEvenementsServeur(evs);
    try { if (await _rafraichirMesReponses(lecture)) change = true; }
    catch (e) { if (typeof diagLog === "function") diagLog("mes réponses : relecture — " + (e && e.message)); }
    if (!lecture.session.actuelle()) return false;
    _lectureListeSorties = lecture;
    retirerAvisLectureSorties();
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
    if (lecture.session.actuelle()) {
      _evenementsLusA = 0;
      reessayer = _lectureSortiesEnEchec?.session === lecture.session && _lectureSortiesEnEchec.reessayer;
      _lectureSortiesEnEchec = lecture;
      avisLectureSortiesEchec();
    }
    return false;
  } finally {
    _evenementsLectureEnVol = false;
    if (_lectureSortiesEnEchec && !_lectureSortiesEnEchec.session.actuelle()) retirerAvisLectureSorties();
    if (_relireSortiesApresReconnexion) {
      _relireSortiesApresReconnexion = false;
      if (navigator.onLine && _irlEcranVisible() && !lectureListeSortiesConfirmee()) rafraichirEvenements(true);
    } else if (reessayer && navigator.onLine !== false && _irlEcranVisible()) {
      rafraichirEvenements(true);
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








