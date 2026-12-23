// ---- FOLLOW / UNFOLLOW ----
// Traçage : plusieurs requêtes en jeu (upsert profil, insert, notif) → l'étape
// réseau auto-taguée désignerait la mauvaise ; on confirme donc explicitement,
// et SUR LE VRAI RÉSULTAT. ⚠️ Le SDK Supabase ne LÈVE PAS sur un refus RLS : il
// renvoie { error }. Sans lire ce champ, un follow rejeté était avalé en silence
// (le catch ne voit que les pannes réseau) — précisément l'angle mort visé.
// ⚠️ `follows.status` n'existe qu'APRÈS la migration du 2026-09-11. Tant qu'elle
// n'est pas appliquée, demander cette colonne rend 42703 et — parce que PostgREST
// joue l'insert et son `select` dans la même transaction — l'abonnement n'est
// PAS écrit. On mémorise donc « pas de statut » pour la session au premier refus
// et l'on repart sur le chemin d'avant : le client fonctionne dans les deux états.
function _erreurColonneStatutAbsente(err) {
  if (!err) return false;
  const code = String(err.code || ""), msg = String(err.message || "");
  return code === "42703" || code === "PGRST204" || (/column/i.test(msg) && /status/i.test(msg));
}

async function supaFollowUser(targetId) {
  // LOT-5 (REC-C02) : garde AU POINT D'ÉCRITURE — `follows.following_id` n'a pas de
  // clé étrangère, un suivi vers un personnage d'exemple passait en base.
  if (typeof estPersonneExemple === "function" && estPersonneExemple(targetId)) return { ok: false, exemple: true };
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("follow_user", { target: targetId }); } catch (e) {}
  try {
    await supaEnsureProfileExists();
    // ⚠️ PAS de created_at côté client (il est posé par le serveur depuis le
    // 2026-09-11, et n'existait pas avant : l'envoyer rendait 400 PGRST204).
    const ligne = { follower_id: MY_UID, following_id: targetId };
    let res = null;
    if (window._followsSansStatut !== true) {
      res = await supa.from("follows").insert(ligne).select("status").single();
      if (res && res.error && _erreurColonneStatutAbsente(res.error)) { window._followsSansStatut = true; res = null; }
    }
    if (!res) res = await supa.from("follows").insert(ligne);
    // Clé dupliquée = on suivait déjà : l'état voulu est atteint, c'est un succès.
    const dup = res && res.error && String(res.error.code) === "23505";
    const ok = !!(!res || !res.error || dup);
    // Le SERVEUR tranche : 'pending' vers un compte privé (trg_follows_statut).
    // ⚠️ Sur un DOUBLON le serveur ne rend aucun statut : on garde celui que
    // l'état du compte connaît (une demande encore en attente reste « Demande
    // envoyée », elle ne devient pas « ✓ Suivi » par défaut).
    let status = res && res.data && res.data.status;
    if (!status && dup && window._followsSansStatut !== true) {
      // ⚠️ L'appelant (`toggleFollowUser`) a DÉJÀ inscrit l'identifiant dans
      // `following` OU dans `followingPending` (optimiste) avant d'appeler :
      // l'état local affirme donc quelque chose quoi qu'il en soit. Seule la
      // ligne serveur fait foi — `follows_lecture` l'ouvre au demandeur, même
      // en attente.
      try {
        const rl = await supa.from("follows").select("status").eq("follower_id", MY_UID).eq("following_id", targetId).maybeSingle();
        if (rl && rl.data && rl.data.status) status = rl.data.status;
      } catch (e) {}
    }
    // ⚠️ BORNÉ AUX BASES QUI ONT LA COLONNE `status`. Depuis le 2026-09-22
    // l'état local peut dire « attente » dès le premier tap (optimiste sur un
    // compte connu privé) : sans cette borne, un doublon sur une base SANS
    // colonne `status` — donc sans trigger, donc sans aucun mécanisme
    // d'acceptation — figerait « Demande envoyée » pour toujours.
    if (!status && dup && window._followsSansStatut !== true && typeof etatSuivi === "function" && etatSuivi(targetId) === "attente") status = "pending";
    if (!status) status = "accepted";
    try { window.tel && tel.settle(_cid, "saved", ok, res && res.error); } catch (e) {}
    // ⚠️ La notification ne part QUE si la relation existe vraiment, et seulement
    // si on vient de la créer. Hors de toute condition, elle annonçait un suivi
    // qu'un refus RLS avait empêché — et un doublon (état local périmé) renotifiait
    // à chaque nouvelle tentative.
    // Depuis la migration du 2026-09-11, la LIGNE `notifications` est écrite par le
    // serveur (`follows_notifier`, identifiant déterministe, infalsifiable) : le
    // client n'envoie que le PUSH. Tant que la base n'a pas la colonne `status`
    // (migration pas encore collée), il n'y a pas de trigger non plus : on écrit
    // la ligne comme avant — le client fonctionne dans les DEUX états.
    if (ok && !dup && targetId && targetId !== MY_UID) {
      const texte = status === "pending" ? "souhaite s'abonner à ton compte privé" : "a commencé à te suivre";
      const kind = status === "pending" ? "follow_request" : "follow";
      if (window._followsSansStatut === true) { if (typeof supaInsertNotif === "function") supaInsertNotif(targetId, kind, MY_UID, texte); }
      else _pousserPushNotif(targetId, kind, _texteNotifDeMoi(texte));
    }
    return { ok: ok, status: ok ? status : null, dup: !!dup };
  } catch(e) { try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return { ok: false, status: null }; }
}

// ── La CIBLE d'une demande accepte ou refuse (compte privé) ──────────────────
// Accepter = UPDATE de la ligne `follows` (policy `follows_accepter` : la cible
// seule, vers 'accepted' seulement). Le SDK ne LÈVE PAS sur un refus RLS : on lit
// `{ error }` ET le nombre de lignes — 0 ligne = la demande n'existe plus.
async function accepterDemandeAbonnement(fromId, notifId) {
  if (!fromId || !MY_UID) return false;
  try {
    const res = await supa.from("follows").update({ status: "accepted" })
      .eq("follower_id", fromId).eq("following_id", MY_UID).select("status");
    if (res && res.error) { toast("Impossible d'accepter pour le moment"); return false; }
    if (!res || !res.data || !res.data.length) { toast("Cette demande n'existe plus"); _demandeAbonnementTraitee(notifId, "expirée"); return false; }
    _demandeAbonnementTraitee(notifId, "acceptée");
    toast("Demande acceptée");
    // La ligne `notifications` est écrite par `follows_notifier` (UPDATE pending →
    // accepted) ; d'ici ne part que le push.
    _pousserPushNotif(fromId, "follow", _texteNotifDeMoi("a accepté ta demande d'abonnement"));
    return true;
  } catch (e) { toast("Impossible d'accepter pour le moment"); return false; }
}
async function refuserDemandeAbonnement(fromId, notifId) {
  if (!fromId || !MY_UID) return false;
  try {
    const res = await supa.from("follows").delete().eq("follower_id", fromId).eq("following_id", MY_UID);
    if (res && res.error) { toast("Impossible de refuser pour le moment"); return false; }
    _demandeAbonnementTraitee(notifId, "refusée");
    toast("Demande refusée");
    return true;
  } catch (e) { toast("Impossible de refuser pour le moment"); return false; }
}
// Le verdict vit dans l'ÉTAT DU COMPTE (synchronisé), pas sur l'objet notification :
// `mergeSupaNotifs` remplace celui-ci à chaque relecture serveur, et les deux
// boutons réapparaîtraient sur une demande déjà tranchée.
function _demandeAbonnementTraitee(notifId, verdict) {
  if (!notifId) return;
  state.user.demandesAbonnementTraitees = state.user.demandesAbonnementTraitees || {};
  state.user.demandesAbonnementTraitees[notifId] = { verdict: verdict || "traitée", at: Date.now() };
  const n = (state.notifications || []).find(x => x.id === notifId);
  if (n) n.unread = false;
  try { saveState(); } catch (e) {}
  try { renderBell(); } catch (e) {}
  const list = document.querySelector(".notif-list");
  if (list) list.innerHTML = _notifListHtml(state.notifications);
}

async function supaUnfollowUser(targetId) {
  // Un visiteur (pas un uuid) n'a aucune ligne `follows` : son retrait est local,
  // et réussi. Sans cette garde, l'échec forcé du DELETE faisait REVENIR le suivi
  // depuis que l'appelant lit le verdict (ETAT-08).
  if (typeof _compteAuthReel === "function" && !_compteAuthReel()) return { ok: true, local: true };
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("unfollow_user", { target: targetId }); } catch (e) {}
  try {
    const res = await supa.from("follows").delete().eq("follower_id", MY_UID).eq("following_id", targetId).select("following_id");
    let ok = !!(!res || !res.error);
    // ⚠️ 0 LIGNE N'EST UN SUCCÈS QUE SOUS LA SESSION DE CE COMPTE (ETAT-08 / ETAT-05) :
    // sous une session morte, la RLS filtre le DELETE sans erreur. Déjà plus suivi
    // (0 ligne sous MA session) reste un succès : l'état voulu est atteint.
    if (ok && res && Array.isArray(res.data) && res.data.length === 0 && supa.auth && supa.auth.getSession) {
      try {
        const ses = await supa.auth.getSession();
        const su = ses && ses.data && ses.data.session && ses.data.session.user;
        if (!su || su.id !== MY_UID) ok = false;
      } catch (e) { ok = false; }
    }
    try { window.tel && tel.settle(_cid, "saved", ok, res && res.error); } catch (e) {}
    // ⚠️ LE VERDICT REMONTE (2026-09-22). Cette fonction avalait `{ error }` et
    // ne rendait RIEN : un DELETE refusé (RLS, réseau) laissait l'écran annoncer
    // « Demande annulée » pendant que la demande vivait encore côté serveur —
    // l'image MIROIR exacte du défaut rapporté ce jour-là, sur la branche
    // destructrice. Le SDK ne LÈVE PAS sur un refus : on lit `{ error }`.
    return { ok: ok };
  } catch(e) { try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return { ok: false }; }
}

async function supaLoadFollowing() {
  if (!_compteAuthReel()) return [];   // lecture « de moi » : voir supaLoadMyConversations
  // Heure de DÉPART de la lecture : tout compte suivi / désabonné / demandé APRÈS
  // elle est plus frais en local que dans cette réponse (voir plus bas).
  const debut = Date.now();
  try {
    let res = null;
    if (window._followsSansStatut !== true) {
      res = await supa.from("follows").select("following_id,status").eq("follower_id", MY_UID);
      if (res && res.error && _erreurColonneStatutAbsente(res.error)) { window._followsSansStatut = true; res = null; }
    }
    if (!res) res = await supa.from("follows").select("following_id").eq("follower_id", MY_UID);
    // ⚠️ `null` SUR UN ÉCHEC, `[]` POUR « AUCUN SUIVI » (ETAT-08, audit du 2026-11-10) :
    // l'appelant ne pouvait pas distinguer une panne d'une liste vide, et ne faisait
    // donc qu'AJOUTER — un désabonnement revenait au démarrage suivant.
    if (!res || res.error) return null;
    const lignes = res.data || [];
    // Les demandes EN ATTENTE ne sont pas des abonnements : elles n'entrent ni
    // dans « Suivis » ni dans le verrou du profil visité, mais le bouton les dit.
    const enAttente = lignes.filter(r => r.status === "pending").map(r => r.following_id);
    const acceptes = lignes.filter(r => r.status !== "pending").map(r => r.following_id);
    // ⚠️ UNE LECTURE PARTIE AVANT UN GESTE NE L'EFFACE PAS (2026-11-27). Mesuré :
    // « Suivre » touché pendant que cette lecture était en vol (les premières secondes
    // après l'ouverture) — la réponse, antérieure à l'écriture, REMPLAÇAIT la liste des
    // demandes : « Demande envoyée » redevenait « Suivre » alors que la demande existait
    // en base, et un second toucher la renvoyait. Pour un compte dont l'écriture est en
    // vol, ou s'est terminée APRÈS le départ de cette lecture, l'état LOCAL fait foi (il
    // porte déjà le verdict du serveur) ; pour tous les autres, la base fait foi.
    // Les demandes sont fusionnées ICI (aucune attente entre la réponse et cette
    // écriture). La liste des suivis, elle, est rendue BRUTE avec l'heure de départ
    // de la lecture (`_luA`) : c'est `_fusionnerSuivisServeur` qui l'applique, plus
    // tard, et c'est À CE MOMENT-LÀ que « récent » doit être jugé.
    acceptes._luA = debut;
    if (!state || !state.user) return acceptes;
    const localAttente = state.user.followingPending || [];
    state.user.followingPending = [...new Set([
      ...enAttente.filter(id => !_suiviLocalFaitFoi(id, debut)),
      ...localAttente.filter(id => _suiviLocalFaitFoi(id, debut)),
    ])];
    return acceptes;
  } catch(e) { return null; }
}
// Face à une lecture partie à `debut`, l'état LOCAL d'un compte fait foi quand son
// écriture est en vol, ou s'est terminée après ce départ (la réponse ne peut pas la
// connaître). Sans heure de départ, seule l'écriture en vol compte.
function _suiviLocalFaitFoi(id, debut) {
  const enVol = (typeof _ecritureSuiviEnCours !== "undefined" && _ecritureSuiviEnCours) || {};
  const finA = (typeof _ecritureSuiviFinA !== "undefined" && _ecritureSuiviFinA) || {};
  return !!enVol[id] || (Number(debut) > 0 && Number(finA[id]) >= Number(debut));
}

// ---- MODÉRATION : BLOCAGE / SIGNALEMENT ----
// Modération : un blocage qui échoue en silence laisse l'utilisateur exposé à
// quelqu'un qu'il croit avoir bloqué — l'échec le plus coûteux à ne pas voir.
async function supaBlockUser(targetId) {
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("block_user", { target: targetId }); } catch (e) {}
  try {
    const res = await supa.from("blocks").insert({ blocker_id: MY_UID, blocked_id: targetId, created_at: new Date().toISOString() });
    const dup = res && res.error && String(res.error.code) === "23505";  // déjà bloqué = état voulu atteint
    const ecrit = !!(!res || !res.error || dup);
    try { window.tel && tel.settle(_cid, "saved", ecrit, res && res.error); } catch (e) {}
    // ⚠️ LE VERDICT REMONTE (MOD-04, 2026-09-14) : `blockUser` annonçait « bloqué »
    // sans le lire. Refus RLS, réseau, session expirée → false, et l'appelant
    // ANNULE son affichage optimiste. Le retrait d'abonné ci-dessous est un
    // complément : son échec ne défait pas un blocage réellement écrit.
    if (!ecrit) { console.warn("blocage refusé —", res && res.error && res.error.message); return false; }

    // ⚠️ RETIRER LA PERSONNE DE MES ABONNÉS — sans ça, bloquer ne retire aucun accès.
    //
    // `blockUser` supprimait bien MON abonnement vers elle, mais pas le SIEN vers
    // moi. Or la visibilité d'un compte privé est décidée côté serveur par
    // `post_is_visible`, qui accorde l'accès sur exactement cette ligne :
    //     exists (select 1 from follows f
    //             where f.follower_id = auth.uid() and f.following_id = p.author_id)
    // Un compte privé qui bloquait un abonné continuait donc de lui montrer tous
    // ses posts — c'est-à-dire précisément ce que bloquer est censé empêcher, et
    // dans le seul scénario où ça compte vraiment.
    //
    // La base l'autorisait déjà : `follows` porte une policy DELETE
    // `following_id = auth.uid()`, faite pour qu'on puisse retirer un abonné.
    // Le client ne s'en servait simplement pas.
    const rf = await supa.from("follows").delete().eq("following_id", MY_UID).eq("follower_id", targetId);
    // Le SDK ne LÈVE PAS sur un refus RLS : sans lire `{ error }`, l'échec serait
    // invisible et le blocage paraîtrait complet alors qu'il ne l'est pas.
    // ⚠️ MOD-04 (2026-09-15) : ce retrait n'est plus ce qui FERME l'accès — la base
    // le fait (`abonne_accepte_non_bloque`, migration du 15/09 : un abonné bloqué
    // ne lit plus le contenu privé, ligne `follows` ou pas). Son échec est tracé,
    // pour que la sentinelle le voie, et le blocage reste vrai.
    if (rf && rf.error) { console.warn("blocage : retrait d'abonné refusé —", rf.error.message); try { if (typeof diagLog === "function") diagLog("blocage retrait abonné KO " + String(rf.error.code || rf.error.message || "?")); } catch (e) {} }
    return true;
  } catch(e) { try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return false; }
}
// Renvoie true seulement si le déblocage a réellement eu lieu : `state.user.blocked`
// pilote le filtrage des contenus, commentaires, messages et notifications — un
// déblocage cru à tort réapparaissait bloqué à la prochaine réhydratation.
async function supaUnblockUser(targetId) {
  try {
    const res = await supa.from("blocks").delete()
      .eq("blocker_id", MY_UID).eq("blocked_id", targetId).select("blocked_id");
    return _writeVerdict(res, { label: "déblocage" }).ok;
  } catch(e) { console.warn("déblocage :", e && e.message); return false; }
}
async function supaLoadBlocks() {
  if (!_compteAuthReel()) return [];   // lecture « de moi » : voir supaLoadMyConversations
  try {
    const { data, error } = await supa.from("blocks").select("blocked_id").eq("blocker_id", MY_UID);
    if (error) return null;   // ETAT-08 : une panne n'est pas « aucun blocage »
    return (data || []).map(r => r.blocked_id);
  } catch(e) { return null; }
}
// Renvoie true seulement si le signalement est réellement en base. Sans ce verdict,
// une policy INSERT absente ou cassée faisait disparaître le signalement sans le
// moindre signal — l'utilisateur croyait avoir alerté, personne ne recevait rien.
// Flux « report_content » (2026-11-06, contrats-actions.js) : un signalement
// perdu est un défaut de SÉCURITÉ, pas d'ergonomie — il est désormais jugé au
// pilotage comme un message ou une publication. Ni le motif ni la cible ne
// partent dans la télémétrie : leur nature seule (`cible`), jamais le texte.
async function supaReport(targetType, targetId, reason) {
  let _repCid = null;
  try { if (window.tel && tel.flowStart) _repCid = tel.flowStart("report_content", { cible: String(targetType || "").slice(0, 20) }); } catch (e) {}
  const _repRegle = (ok, err) => { try { if (_repCid && window.tel && tel.settle) tel.settle(_repCid, "saved", ok, err || null); } catch (e) {} _repCid = null; };
  try {
    const res = await supa.from("reports").insert({
      id: "r_" + uid(), reporter_id: MY_UID || null,
      target_type: targetType, target_id: String(targetId || ""),
      reason: String(reason || "").slice(0, 500), created_at: new Date().toISOString(),
    });
    const v = _writeVerdict(res, { label: "signalement" });
    // Signaler deux fois la même passion : l'index unique par personne répond
    // 23505 — « le cas le plus fréquent » (app-04). C'est une règle, pas une panne.
    const code = v.ok ? null : String(v.error && v.error.code) === "23505" ? "doublon" : (typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(v.error) : null);
    _repRegle(v.ok, code ? { code, message: code } : v.error);
    // LOT-26 (TRA-C18) : le motif du dernier refus, lu par `messageSignalement`
    // (app-04) — « déjà signalé » n'est pas une panne.
    window._dernierSignalementMotif = code;
    return v.ok;
  } catch(e) {
    console.warn("signalement :", e && e.message);
    window._dernierSignalementMotif = null;
    const code = typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(e) : null;
    _repRegle(false, code ? { code, message: code } : e);
    return false;
  }
}

// ---- STORIES : VUES SYNCHRONISÉES (cross-appareil) ----
// ═══ J'AIME, « VU PAR », COMMENTAIRES D'UNE STORY (2026-11-14) ═════════════
// Tables `story_likes` / `story_comments` et la policy « Vu par » de
// `story_views` : migration_story_interactions_2026-11-14.sql. Tant qu'elle
// n'est pas appliquée, la base répond 42P01 / PGRST205 : `_storyIxDispo`
// passe à faux et la visionneuse garde son repli (j'aime et réactions en
// message direct). Seules les stories RÉELLES (`fromSupabase`) d'un COMPTE en
// ont : une story d'exemple n'a pas de ligne en base.
var _storyIxDispo = null; // null = inconnu, true = tables présentes, false = absentes
function _storyIxAbsente(err) {
  if (!err) return false;
  var code = String(err.code || "");
  var m = String(err.message || "");
  return code === "42P01" || code === "PGRST205" || /story_(likes|comments)/.test(m) && /does not exist|schema cache|introuvable/i.test(m);
}
function _storyIxNoter(res) {
  if (res && res.error && _storyIxAbsente(res.error)) { _storyIxDispo = false; return false; }
  if (res && !res.error) _storyIxDispo = true;
  return true;
}
function storyIxPossible(s) {
  return _storyIxDispo !== false && !!(s && s.fromSupabase && s.id)
    && !!window._supaReal && typeof supa !== "undefined" && !!supa
    && typeof _compteAuthReel === "function" && _compteAuthReel();
}
// J'aime : l'INTENTION locale part telle quelle (jamais re-déduite d'une
// lecture). Rend { ok, absente }.
async function supaStoryAimer(storyId, aime) {
  try {
    var r = aime
      ? await supa.from("story_likes").upsert({ story_id: String(storyId), user_id: MY_UID }, { onConflict: "story_id,user_id", ignoreDuplicates: true })
      : await supa.from("story_likes").delete().eq("story_id", String(storyId)).eq("user_id", MY_UID);
    if (!_storyIxNoter(r)) return { ok: false, absente: true };
    if (r.error) { try { diagLog("story_like_refus " + String(r.error.code || "")); } catch (_) {} return { ok: false }; }
    return { ok: true };
  } catch (e) { return { ok: false }; }
}
// Mes j'aime parmi une liste de stories (pour peindre le cœur).
async function supaStoryMesJaime(ids) {
  try {
    if (!ids || !ids.length) return [];
    var r = await supa.from("story_likes").select("story_id").eq("user_id", MY_UID).in("story_id", ids.map(String));
    if (!_storyIxNoter(r) || r.error) return null;
    return (r.data || []).map(function (x) { return x.story_id; });
  } catch (e) { return null; }
}
// Activité de MA story : qui l'a vue, qui l'a aimée.
async function supaStoryActivite(storyId) {
  try {
    var id = String(storyId);
    // D14-01 (2026-11-22) : un appel, la propriété de la story décidée une fois.
    var g = await _lectureGroupee("story_activite", { _story_id: id });
    if (g) {
      if (g.error || !g.data || typeof g.data !== "object") return { erreur: true };
      return {
        vues: (Array.isArray(g.data.vues) ? g.data.vues : []).filter(function (v) { return v && v.user_id !== MY_UID; }).map(function (v) { return { userId: v.user_id, at: supaTs(v.seen_at) }; }),
        jaime: (Array.isArray(g.data.jaime) ? g.data.jaime : []).filter(function (u) { return typeof u === "string"; }),
      };
    }
    var rv = await supa.from("story_views").select("user_id, seen_at").eq("story_id", id).order("seen_at", { ascending: false }).limit(500);
    var rl = await supa.from("story_likes").select("user_id").eq("story_id", id).limit(1000);
    if (!_storyIxNoter(rl)) return { absente: true };
    if (rv.error || rl.error) return { erreur: true };
    return {
      vues: (rv.data || []).filter(function (v) { return v.user_id !== MY_UID; }).map(function (v) { return { userId: v.user_id, at: supaTs(v.seen_at) }; }),
      jaime: (rl.data || []).map(function (l) { return l.user_id; }),
    };
  } catch (e) { return { erreur: true }; }
}
async function supaStoryCommentaires(storyId) {
  try {
    // D14-01 (2026-11-22) : propriété et visibilité de la story décidées une fois.
    var g = await _lectureGroupee("story_commentaires_lire", { _story_id: String(storyId), _limite: 300 });
    var r = g || await supa.from("story_comments").select("id, author_id, content, created_at").eq("story_id", String(storyId)).order("created_at", { ascending: true }).limit(300);
    if (!g && !_storyIxNoter(r)) return { absente: true };
    if (r.error) return { erreur: true };
    return { liste: (r.data || []).map(function (c) { return { id: c.id, authorId: c.author_id, text: c.content || "", at: supaTs(c.created_at) }; }) };
  } catch (e) { return { erreur: true }; }
}
async function supaStoryNbCommentaires(storyId) {
  try {
    // D14-01 (2026-11-22) : un compte en un appel, sans contrôle de visibilité par ligne comptée.
    var g = await _lectureGroupee("story_nb_commentaires", { _story_id: String(storyId) });
    if (g) return (!g.error && typeof g.data === "number") ? g.data : null;
    var r = await supa.from("story_comments").select("id", { count: "exact", head: true }).eq("story_id", String(storyId));
    if (!_storyIxNoter(r) || r.error) return null;
    return typeof r.count === "number" ? r.count : null;
  } catch (e) { return null; }
}
async function supaStoryCommenter(storyId, texte) {
  try {
    var r = await supa.from("story_comments").insert({ story_id: String(storyId), author_id: MY_UID, content: texte }).select("id, created_at");
    if (!_storyIxNoter(r)) return { absente: true };
    if (r.error || !r.data || !r.data.length) { try { diagLog("story_commentaire_refus " + String((r.error && r.error.code) || "0")); } catch (_) {} return { ok: false }; }
    return { ok: true, id: r.data[0].id, at: supaTs(r.data[0].created_at) };
  } catch (e) { return { ok: false }; }
}
async function supaStorySupprimerCommentaire(id) {
  try {
    var r = await supa.from("story_comments").delete().eq("id", String(id)).select("id");
    if (r.error || !r.data || !r.data.length) return false;
    return true;
  } catch (e) { return false; }
}

// Table story_views (story_id, user_id) : quelles stories J'AI vues, pour que
// les anneaux vus/non-vus (Instagram) survivent au changement d'appareil.
// Les ids des stories seed (« s1 »…) y passent aussi : mêmes ids partout →
// leur état vu se synchronise comme les vraies. RLS : chacun ne lit/écrit
// que ses propres lignes.
async function supaMarkStoryView(storyId) {
  // Même famille : la vue d'une story s'écrit sous `auth.uid()` (17 × 401,
  // 0 compte). Les anneaux vus/non-vus d'un visiteur vivent dans son état
  // local — rien n'est perdu à ne pas les pousser.
  if (!window._supaReal || !_compteAuthReel() || !storyId) return;
  try {
    await supa.from("story_views").upsert(
      { story_id: String(storyId), user_id: MY_UID },
      { onConflict: "story_id,user_id", ignoreDuplicates: true }
    );
  } catch (e) {}
}
async function supaLoadStoryViews() {
  // Lecture « de moi » : voir supaLoadMyConversations. L'écriture voisine
  // (`supaMarkStoryView`) était déjà gardée par `_compteAuthReel`, la lecture non.
  if (!window._supaReal || !_compteAuthReel()) return [];
  try {
    const { data } = await supa.from("story_views").select("story_id").eq("user_id", MY_UID);
    return (data || []).map(r => r.story_id);
  } catch (e) { return []; }
}

// ---- EVENT JOINING / RSVP / LISTE D'ATTENTE / CHECK-IN ----
// API booléenne conservée pour les écrans. Les motifs de refus restent aussi
// disponibles pour le diagnostic historique, sans dépendance entre deux gestes.
async function supaSetEventRsvp(eventId, rsvp, resultat) {
  window._irlRefusMotif = null;
  window._irlRefusCode = null;
  const session = passioParticipation();
  const verdict = await session.enregistrer(supa, eventId, rsvp, supaEnsureProfileExists);
  if (!session.actuelle()) return false;
  window._irlRefusMotif = verdict.motif || null;
  window._irlRefusCode = verdict.code || null;
  if (resultat) {
    resultat.motif = verdict.motif || null;
    resultat.code = verdict.code || null;
  }
  return verdict.ok;
}

// La participation automatique à la création partage la file de la fiche.
async function supaJoinEvent(eventId) {
  const session = passioParticipation();
  const ok = await session.executer(eventId, async marquer => {
    const inscrit = await supaSetEventRsvp(eventId, "going");
    if (inscrit) marquer();
    return inscrit;
  });
  return session.actuelle() && ok === true;
}

async function supaLeaveEvent(eventId) {
  return passioParticipation().retirer(supa, eventId, _writeVerdict);
}

// Pointage d'arrivée sur place (check-in).
async function supaCheckInEvent(eventId) {
  window._irlRefusMotif = null;
  try {
    // `expectRows` : pointer suppose une ligne d'inscription. Zéro ligne = la
    // personne s'est désinscrite ailleurs, ou la policy filtre — pas un succès.
    // ⚠️ On ne force plus `rsvp = going` (IRL-12) : le pointage n'inscrit pas,
    // et le trigger de capacité refuserait de toute façon au-delà des places.
    const res = await supa.from("event_attendees")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    // `pointage_non_valide` (2026-11-27, migration_rencontrer_serveur) : la base ne laisse
    // plus pointer en direct qu'une participation VALIDÉE (ou l'organisation) — une ligne
    // « je ne peux pas », en attente ou une demande passe par le code d'accueil.
    if (res && res.error) { const m = /pointage_(hors_fenetre|annulee|non_valide)/.exec(String(res.error.message || "")); if (m) window._irlRefusMotif = m[1]; }
    return _writeVerdict(res, { expectRows: true, label: "check-in" }).ok;
  } catch(e) { return false; }
}

// Code d'accueil SECRET d'une activité (IRL-12) : lisible par l'auteur et les
// co-organisateurs seulement (RLS de `event_checkin_secrets`). `null` = pas de
// ligne (activité locale, ou pas organisateur) → l'appelant retombe sur le code
// dérivé, pour les activités de démonstration.
async function supaEventCheckinSecret(eventId) {
  try {
    const res = await supa.from("event_checkin_secrets").select("secret").eq("event_id", eventId).maybeSingle();
    if (res && res.error) return null;
    return (res && res.data && res.data.secret) ? String(res.data.secret) : null;
  } catch (e) { return null; }
}

// Pointage par code, tranché par le SERVEUR (`pointer_par_code`) : verdict
// texte stable — ok · deja_pointe · code_incorrect · hors_fenetre · annulee ·
// non_inscrit · liste_attente · non_connecte · introuvable — ou "erreur".
async function supaPointerParCode(eventId, code) {
  try {
    const res = await supa.rpc("pointer_par_code", { p_event_id: eventId, p_code: String(code || "") });
    if (res && res.error) { console.warn("pointage par code :", res.error.message); return "erreur"; }
    return (res && typeof res.data === "string") ? res.data : "erreur";
  } catch (e) { return "erreur"; }
}

// Retour d'expérience : note 1-5 + mot libre sur MA ligne event_attendees
// (colonnes ajoutées par migration_event_feedback.sql, appliquée en prod). La
// policy UPDATE « owner » existante suffit — rien à assouplir.
// ⚠️ Si les colonnes manquaient (base pas encore migrée), on retire `feedback`
// puis on retente en note seule, comme le fait supaPublishEvent pour ses colonnes.
async function supaRateEvent(eventId, rating, feedback) {
  window._noteRefusMotif = null;
  try {
    const payload = { rating: rating, feedback: feedback || null, rated_at: new Date().toISOString() };
    let res = await supa.from("event_attendees").update(payload)
      .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    if (res.error && /column .* does not exist/i.test(res.error.message || "")) {
      res = await supa.from("event_attendees").update({ rating: rating })
        .eq("event_id", eventId).eq("user_id", MY_UID).select("event_id");
    }
    // ⚠️ LA BASE TRANCHE QUI PEUT NOTER (2026-11-27, migration_rencontrer_serveur) :
    // `note_avant_fin` (activité pas terminée, ou annulée) et `note_sans_participation`
    // (ni pointé·e, ni participation validée). Le motif est gardé pour le message :
    // « réessaie » laissait croire à une panne qu'un nouvel essai réparerait.
    if (res && res.error) { const m = /note_(avant_fin|sans_participation)/.exec(String(res.error.message || "")); if (m) window._noteRefusMotif = m[1]; }
    // Noter suppose une ligne de participation : zéro ligne = note non enregistrée,
    // elle disparaissait au rechargement après avoir été annoncée comme prise.
    return _writeVerdict(res, { expectRows: true, label: "note d'événement" }).ok;
  } catch (e) { return false; }
}

// Agrégat des notes d'un événement : { avg, count }. Null si indisponible.
// ⚠️ L'AGRÉGAT SE CALCULE EN BASE (C-04, 2026-11-03) : la RPC `notes_evenement`
// rend la moyenne et le nombre sans livrer QUI a mis quelle note — la colonne
// `rating` n'est plus lisible par le rôle depuis la migration de visibilité.
// ⚠️ `avg` PEUT VALOIR `null` sur ce chemin, et il le RESTE : sous 3 notes de
// participants (hors organisation), la base donne le nombre sans la moyenne,
// qui isolerait la note de quelqu'un. Le convertir en 0 faisait peindre cinq
// étoiles vides et « 0 · 2 avis » (`_eventRatingSummaryHtml`, app-07, lit
// `null` comme « pas encore de moyenne »).
// Transition : RPC absente (PGRST202, base pas encore migrée) → lecture
// d'avant sur la colonne, qui marche tant que la migration n'est pas passée
// (et calcule la moyenne comme avant, quel que soit le nombre de notes).
async function supaLoadEventRatings(eventId) {
  // Même porte que `supaLoadEvents` : son seul appelant n'exige que `_supaReal`,
  // vrai aussi chez un visiteur — ouvrir la fiche d'une rencontre sans compte
  // frappait donc la table fermée. `null` = « indisponible », déjà géré.
  if (!_attendeesLisibles()) return null;
  try {
    // Mémo « RPC absente » d'UNE HEURE, comme `participants_compte` (voir
    // `_memoRpcAbsenteActif`) : la migration passée, la moyenne revient sans
    // rechargement.
    if (!_memoRpcAbsenteActif("_notesEvenementAbsente")) {
      const r = await supa.rpc("notes_evenement", { p_event_id: eventId });
      if (r && !r.error) {
        const d = (r.data && typeof r.data === "object") ? r.data : {};
        const count = Number(d.count) || 0;
        const moyenne = (d.avg == null || d.avg === "") ? NaN : Number(d.avg);
        return { avg: (count && Number.isFinite(moyenne)) ? moyenne : null, count: count };
      }
      if (String((r && r.error && r.error.code) || "") !== "PGRST202") return null;
      _memoRpcAbsentePoser("_notesEvenementAbsente");
    }
    const { data, error } = await supa.from("event_attendees")
      .select("rating").eq("event_id", eventId).not("rating", "is", null);
    // ⚠️ Un 42501 ICI vise la COLONNE `rating` (retirée au rôle), pas la table :
    // il ne doit pas poser le mémo qui ferait taire toutes les lectures de
    // participants pour la session. Les autres refus (jeton) le posent comme avant.
    if (error) { if (String(error.code || "") !== "42501") _attendeesRefusMemorise(error, "supaLoadEventRatings"); return null; }
    const notes = (data || []).map(r => r.rating).filter(n => typeof n === "number");
    if (!notes.length) return { avg: 0, count: 0 };
    return { avg: notes.reduce((a, b) => a + b, 0) / notes.length, count: notes.length };
  } catch (e) { return null; }
}

// Les retours écrits (note + mot) d'une activité, pour SON organisation
// (2026-11-27, sujet 208) : `retours_evenement` ne rend des lignes qu'à qui
// `organise_activite`, et rien à tout autre compte. `null` = indisponible
// (refus, RPC absente, réseau) — jamais « aucun retour ».
async function supaLoadEventRetours(eventId) {
  if (!_compteAuthReel() || !eventId) return null;
  try {
    const { data, error } = await supa.rpc("retours_evenement", { p_event_id: eventId });
    if (error) {
      try { if (typeof diagLog === "function") diagLog("retours_evenement : " + (error.code || error.message)); } catch (e) {}
      return null;
    }
    return (Array.isArray(data) ? data : []).filter(r => r && r.user_id)
      .map(r => ({ user_id: r.user_id, rating: r.rating == null ? null : Number(r.rating), feedback: r.feedback || "", rated_at: r.rated_at || null }));
  } catch (e) { return null; }
}

// Promotion d'un membre de la liste d'attente (place libérée / geste de l'orga).
// ⚠️ LA PROMOTION EST FAITE PAR LA BASE (audit 2026-11-02, B-02 / E-01). L'UPDATE
// de la ligne d'AUTRUI que faisait ce client ne pouvait jamais aboutir : la
// seule policy UPDATE de `event_attendees` est « ma propre ligne » → 0 ligne,
// toujours — la liste d'attente était une impasse, automatique comme manuelle.
// La RPC `promouvoir_attente` (SECURITY DEFINER, migration du 2026-11-02)
// verrouille l'activité, choisit le premier arrivé (ou la personne désignée par
// l'organisation), tranche la capacité et écrit la notification d'origine serveur.
// Rend `false` (rien n'a changé) ou `{ ok:true, userId, notifieeParServeur }`.
//   · `opts.auto` : place libérée par un retrait → la base choisit (p_user_id nul) ;
//     `userId` ne sert alors qu'au chemin de transition.
//   · `{ ok:true, userId:null, anonyme:true }` : la place est DONNÉE, mais la
//     base ne dit pas à qui. Depuis `migration_promotion_discrete_vues_2026-11-03.sql`
//     (R24), elle ne nomme la personne promue qu'à l'organisation de l'activité
//     ou à cette personne : rendu à n'importe quel appelant, le nom livrait, un
//     appel à la fois, la liste de qui vient. C'est un SUCCÈS — le lire comme un
//     refus laissait les compteurs en retard d'un chargement.
// TRANSITION : fonction absente (PGRST202, migration pas encore appliquée) →
// chemin d'avant, pour ne rien casser dans l'intervalle (et il reste honnête :
// zéro ligne = non annoncé).
async function supaPromoteFromWaitlist(eventId, userId, opts) {
  opts = opts || {};
  try {
    if (!window._promotionRpcAbsente) {
      const r = await supa.rpc("promouvoir_attente", { p_event_id: eventId, p_user_id: opts.auto ? null : (userId || null) });
      if (r && !r.error) {
        const d = (r.data && typeof r.data === "object") ? r.data : {};
        if (d.ok === true && d.user_id) return { ok: true, userId: String(d.user_id), notifieeParServeur: true };
        if (d.ok === true) return { ok: true, userId: null, anonyme: true, notifieeParServeur: true };
        try { if (typeof diagLog === "function") diagLog("promotion refusée " + (d.motif || "?") + " " + eventId); } catch (e) {}
        return false;
      }
      const code = String((r && r.error && r.error.code) || "");
      if (code !== "PGRST202") {
        try { if (typeof diagLog === "function") diagLog("promotion KO " + code + " " + String((r.error && r.error.message) || "").slice(0, 80)); } catch (e) {}
        return false;
      }
      window._promotionRpcAbsente = true; // migration pas encore appliquée : chemin d'avant
    }
    if (!userId) return false;
    // La personne a pu quitter la liste d'attente entre la sélection et l'UPDATE :
    // zéro ligne = promotion non appliquée, il ne faut pas l'annoncer.
    const res = await supa.from("event_attendees")
      .update({ rsvp: "going" }).eq("event_id", eventId).eq("user_id", userId).select("event_id");
    return _writeVerdict(res, { expectRows: true, label: "promotion depuis la liste d'attente" }).ok
      ? { ok: true, userId: userId, notifieeParServeur: false } : false;
  } catch(e) { return false; }
}

// Le PREMIER inscrit sur liste d'attente (ordre d'arrivée), ou null.
async function supaFirstWaitlisted(eventId) {
  if (!_attendeesLisibles()) return null;
  try {
    const { data, error } = await supa.from("event_attendees")
      .select("user_id,created_at").eq("event_id", eventId).eq("rsvp", "waitlist")
      .order("created_at", { ascending: true }).limit(1);
    if (error) { _attendeesRefusMemorise(error, "supaFirstWaitlisted"); return null; }
    return (data && data[0]) ? data[0].user_id : null;
  } catch(e) { return null; }
}

// Mes participations AVEC leur état (pour rehydrater les RSVP au boot).
// ══════════════════════════════════════════════════════════════════════════
// LES RETRAITS CONVERGENT : APRÈS UNE LECTURE RÉUSSIE, LA BASE FAIT FOI (ETAT-08)
// ──────────────────────────────────────────────────────────────────────────
// Audit de stabilisation du 2026-11-10. Le démarrage ne faisait qu'AJOUTER ce que
// la base rendait (union) — et les lecteurs rendaient `[]`/`{}` aussi bien sur
// une panne que sur une liste vide, si bien qu'aucun remplacement n'était sûr.
// Un désabonnement, un déblocage, une désinscription faits sur un autre appareil
// (ou hors ligne) revenaient donc au démarrage suivant, et l'appareil qui les
// portait encore les repoussait aux autres par le blob d'état.
// Désormais : un lecteur rend `null` sur un échec (on ne touche à rien) ; sur un
// succès, la liste du serveur REMPLACE la liste locale, sauf :
//   · un identifiant dont l'écriture est EN VOL — l'état local décide, dans les
//     deux sens (suivre comme ne plus suivre) ;
//   · un profil d'EXEMPLE (pas un uuid) — il n'existe pas en base, il reste local.
// ⚠️ LE REMPLACEMENT N'EST SÛR QUE SOUS LA SESSION DE CE COMPTE (revue du 12/11) :
// sous une session morte, la lecture passe en rôle anonyme et rend 0 ligne SANS
// erreur (`blocks` n'est lisible que par son auteur) — remplacer effacerait tous
// les blocages. Sans session vérifiée, on retombe sur l'union d'avant.
async function _sessionEstMoi() {
  try {
    if (typeof supa === "undefined" || !supa || !supa.auth || !supa.auth.getSession) return false;
    var ses = await supa.auth.getSession();
    var su = ses && ses.data && ses.data.session && ses.data.session.user;
    return !!(su && su.id === MY_UID);
  } catch (e) { return false; }
}
function _fusionnerSuivisServeur(ids, remplacer) {
  if (!Array.isArray(ids) || !state || !state.user) return false;
  // « Récent » se juge ICI, au moment d'appliquer (2026-11-27) : entre la réponse du
  // serveur et cette fusion il y a une attente (`_sessionEstMoi`), pendant laquelle un
  // « Suivre » ou un « Ne plus suivre » peut aboutir. `ids._luA` est l'heure de DÉPART
  // de la lecture (posée par `supaLoadFollowing`) ; sans elle, seule l'écriture en vol compte.
  var debut = Number(ids._luA) || 0;
  var local = function (id) { return _suiviLocalFaitFoi(id, debut); };
  var duServeur = ids.filter(function (id) { return !local(id); });
  if (remplacer !== true) { state.user.following = [...new Set([...(state.user.following || []), ...duServeur])]; }
  else {
    state.user.following = [...new Set([
      ...duServeur,
      ...(state.user.following || []).filter(function (id) { return local(id) || !RE_UID_COMPTE.test(String(id)); }),
    ])];
  }
  // FIL-C30 : « Passionnés à découvrir » ne propose pas un compte déjà suivi.
  try { if (window.PassioUIV2 && typeof window.PassioUIV2.rafraichirPassionnes === "function") window.PassioUIV2.rafraichirPassionnes(); } catch (e) {}
  return true;
}
// ⚠️ Rend VRAI seulement si la liste a CHANGÉ (2026-11-12, LOT-13) : elle rendait
// vrai à chaque démarrage, et l'appelant repeignait le fil pour rien, juste après
// le boot — un rendu qui effaçait ce qui venait d'être peint (feed-irl-bridge).
function _signatureBlocages(liste) { return (liste || []).map(String).sort().join("\u0001"); }
function _fusionnerBlocagesServeur(bl, remplacer) {
  if (!Array.isArray(bl) || !state || !state.user) return false;
  var avant = _signatureBlocages(state.user.blocked);
  if (remplacer !== true) { state.user.blocked = [...new Set([...(state.user.blocked || []), ...bl])]; return _signatureBlocages(state.user.blocked) !== avant; }
  var enVol = Object.keys((typeof _ecritureBlocageEnCours !== "undefined" && _ecritureBlocageEnCours) || {});
  state.user.blocked = [...new Set([
    ...bl.filter(function (id) { return enVol.indexOf(id) < 0; }),
    ...(state.user.blocked || []).filter(function (id) { return enVol.indexOf(id) > -1 || !RE_UID_COMPTE.test(String(id)); }),
  ])];
  return _signatureBlocages(state.user.blocked) !== avant;
}
// Une inscription locale à une activité DU SERVEUR, sans ligne en base, est une
// désinscription faite ailleurs (ou une écriture perdue) : elle part. Les
// activités d'exemple, qui n'existent qu'ici, gardent leur réponse locale.
function _fusionnerRsvpServeur(map, remplacer) {
  return passioParticipation().fusionner(map, remplacer, _findCanonicalEvent);
}

// ── Mes réponses suivent la relecture des activités (2026-11-27) ────────────
// Elles n'étaient relues qu'AU DÉMARRAGE : promu de la liste d'attente, retiré
// par l'organisation, ou inscrit depuis un autre appareil, on gardait l'état
// d'avant jusqu'à la relance — et une application installée reste ouverte des
// jours. Elles sont relues avec la liste des activités (à l'entrée sur
// Rencontrer et au retour au premier plan, une fois par minute au plus), par la
// même lecture et la même fusion que le démarrage (`_fusionnerRsvpServeur`, qui
// respecte un geste en vol). Pas pendant le démarrage, qui les lit lui-même, ni
// dans les 30 s qui suivent une lecture. Rend vrai si l'écran doit être repeint.
async function _rafraichirMesReponses(lecture) {
  if (window._supaInitTerminee !== true || !_compteAuthReel() || !_attendeesLisibles()) return false;
  if (passioParticipation().lectureRecente()) return false;
  const signature = function () {
    const r = (state && state.user && state.user.eventRsvp) || {};
    return Object.keys(r).sort().map(function (k) { return k + "=" + r[k]; }).join("&");
  };
  const avant = signature();
  const map = await supaLoadMyRsvps();
  if (!map || !lecture.session.actuelle()) return false;
  const sure = await _sessionEstMoi();   // remplacer n'est sûr que sous la session de ce compte (ETAT-08)
  if (!lecture.session.actuelle()) return false;
  if (!_fusionnerRsvpServeur(map, sure) || signature() === avant) return false;
  saveState();
  return true;
}

async function supaLoadMyRsvps() {
  // Un visiteur n'a aucune réponse. Une lecture refusée reste inconnue.
  if (!_attendeesLisibles()) return _compteAuthReel() ? null : {};
  return passioParticipation().lire(supa, _attendeesRefusMemorise);
}

async function supaLoadJoinedEvents() {
  const rsvps = (await supaLoadMyRsvps()) || {};
  // « Inscrit » = je viens ou peut-être (pas les refus ni la liste d'attente).
  return Object.keys(rsvps).filter(id => rsvps[id].rsvp === "going" || rsvps[id].rsvp === "maybe");
}

// ---- ALBUM D'ÉVÉNEMENT : posts rattachés à un événement ----
async function supaLoadEventPosts(eventId) {
  try {
    let { data, error } = await supa.from("posts")
      .select("id,author_id,content,media_url,shared_data,created_at,event_id").eq("event_id", eventId).order("created_at", { ascending: false }).limit(40);
    if (error) return [];
    data=await passioMediaProteges.projeterHeritageLignes(data||[]);
    const profs = await _resolveProfilesByIds((data || []).map(r => r.author_id));
    return (data || []).map(r => ({
      id: r.id, authorId: r.author_id,
      authorName: (profs[r.author_id] || {}).username || "Passionné",
      text: r.content || "", image: passioMediaProteges.parser(r.media_url)?(passioMediaProteges.presentation(r)||{}).image||null:r.media_url||null,
      createdAt: supaTs(r.created_at), eventId: r.event_id,
    }));
  } catch(e) { return []; }
}

// ---- DISCUSSION DE GROUPE DES PARTICIPANTS ----
// Créée à la demande, puis mémorisée dans events.conv_id : tous les inscrits
// rejoignent la même conversation (le levier n°1 de participation réelle).
async function supaCreateEventConversation(ev) {
  if (!ev || !ev.id || !MY_UID) return null;
  try {
    if (await supaEnsureProfileExists() !== true) return null;
    const convId = "evgrp_" + ev.id;
    const r = await supa.from("conversations").insert({
      id: convId, is_group: true,
      group_name: "📍 " + String(ev.title || "Activité").slice(0, 40),
      passion_id: optionalCanonicalPassion(ev.passion), created_by: MY_UID,
    });
    if (!r || (r.error && String(r.error.code) !== "23505")) return null;
    // Prouver aussi l'identité d'une conversation déjà présente (23505).
    const c = await supa.from("conversations").select("id,created_by,is_group")
      .eq("id", convId).single();
    if (!c || c.error || !c.data || c.data.id !== convId ||
        c.data.created_by !== MY_UID || c.data.is_group !== true) return null;
    // Le lien serveur doit exister AVANT le membre : la garde le relit.
    const lien = await supa.from("events").update({ conv_id: convId })
      .eq("id", ev.id).select("id,conv_id").single();
    if (!lien || lien.error || !lien.data || lien.data.id !== ev.id || lien.data.conv_id !== convId) return null;
    const m = await supa.from("conv_members").insert({ conv_id: convId, user_id: MY_UID });
    if (!m || (m.error && String(m.error.code) !== "23505")) return null;
    const preuve = await supa.from("conv_members").select("conv_id,user_id")
      .eq("conv_id", convId).eq("user_id", MY_UID).single();
    if (!preuve || preuve.error || !preuve.data || preuve.data.conv_id !== convId || preuve.data.user_id !== MY_UID) return null;
    return convId;
  } catch(e) { return null; }
}

async function supaJoinEventConversation(convId) {
  if (!convId) return false;
  try {
    const { error } = await supa.from("conv_members").insert({ conv_id: convId, user_id: MY_UID });
    return !error || String(error.code) === "23505";
  } catch(e) { return false; }
}

async function supaLeaveEventConversation(convId) {
  if (!convId) return false;
  try {
    await supa.from("conv_members").delete().eq("conv_id", convId).eq("user_id", MY_UID);
    return true;
  } catch(e) { return false; }
}

