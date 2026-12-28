// ---- NOTIFICATIONS ----
// LOT-19 (IRL-C63) : rend le VERDICT (vrai = ligne écrite) — les appelants qui
// l'ignorent ne changent pas ; « Prévenir les inscrits » compte les réussites.
async function supaInsertNotif(toUserId, kind, refId, content) {
  try {
    if (toUserId === MY_UID || _notifReactionRetiree(kind)) return false;
    const prof = currentProfile();
    const safeName = (typeof escapeHtml === "function") ? escapeHtml(prof?.name || "Quelqu'un") : (prof?.name || "Quelqu'un");
    const fullText = `${safeName} ${content}`;
    const { error } = await supa.from("notifications").insert({
      id: "n_" + uid(), user_id: toUserId,
      kind, from_id: MY_UID, ref_id: refId,
      content: fullText,
      seen: false, created_at: new Date().toISOString(),
    });
    // Push Web → réveille le destinataire même app fermée (fire-and-forget).
    if (!error) _pousserPushNotif(toUserId, kind, fullText);
    return !error;
  } catch(e) { return false; }
}
// ⚠️ SRV-02 (2026-11-13) : UNE NOTIFICATION EST L'ÉCHO D'UNE ÉCRITURE ACCEPTÉE.
// La base exige désormais l'événement métier derrière chaque `like`, `comment`,
// `event_*` et `live_video` (`trg_notifications_preuve`, migration du 13/11) :
// « X a aimé ton post » sans j'aime réel est refusé. Une notification qui partait
// EN PARALLÈLE de son écriture arrivait donc avant elle, et se faisait refuser —
// une notification légitime perdue. On attend le verdict : `ecriture` est la
// promesse de l'écriture (vrai, `{ ok: true }` ou un identifiant = acceptée) ;
// refusée ou en échec, rien ne part. Le motif ci-dessous est le PREREQUIS-CLIENT
// de la migration : elle ne s'applique pas tant que le client servi ne le porte pas.
var NOTIF_APRES_ECRITURE = "notifications:apres-ecriture";
function notifierApresEcriture(ecriture, toUserId, kind, refId, content) {
  return Promise.resolve(ecriture).then(function (r) {
    var acceptee = r === true || (!!r && typeof r === "object" && r.ok === true) || (typeof r === "string" && r.length > 0);
    if (!acceptee || _notifReactionRetiree(kind) || typeof supaInsertNotif !== "function") return false;
    return Promise.resolve(supaInsertNotif(toUserId, kind, refId, content)).then(function () { return true; });
  }).catch(function () { return false; });
}
// ⚠️ ASTRA-24 (2026-09-15) : LES MENTIONS SONT ÉCRITES PAR LE SERVEUR. Le client
// porte des IDENTIFIANTS (jamais des noms) à `notifier_mentions`, qui vérifie
// l'événement et les destinataires, écrit la ligne (origine serveur, texte
// dérivé) et rend un COMPTE. Puis la push part par `notify-call`, qui n'accepte
// une 'mention' que si sa ligne est d'origine serveur.
// TRANSITION : fonction absente (migration non appliquée, PGRST202) → RIEN
// d'autre — surtout pas l'écriture client d'avant, qui est ce qu'on ferme.
// Tracé, pour que ça se voie.
async function _mentionnerServeur(genre, refId, ids) {
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal || !MY_UID || !ids || !ids.length) return false;
    var res = await supa.rpc("notifier_mentions", { p_genre: genre, p_ref_id: refId, p_mentionnes: ids.slice(0, 20) });
    if (res && res.error) {
      var code = String(res.error.code || "");
      try { if (typeof diagLog === "function") diagLog((code === "PGRST202" ? "mentions_serveur_absente " : "mentions_serveur_refus ") + code + " " + String(res.error.message || "").slice(0, 80)); } catch (e) {}
      return false;
    }
    // Un compte, jamais la liste des écartés : on pousse vers ceux qu'on a
    // demandés, `notify-call` tranche (ligne serveur ou rien).
    ids.slice(0, 20).forEach(function (id) { _pousserPushNotif(id, "mention", ""); });
    return true;
  } catch (e) { return false; }
}
// Le PUSH seul, sans ligne `notifications` : pour les événements dont la ligne est
// écrite par le SERVEUR (abonnements, `follows_notifier` depuis le 2026-09-11) —
// une ligne de plus côté client ferait un doublon, mais le push, lui, ne part
// que d'ici. `texte` est déjà complet (« Camille a commencé à te suivre »).
function _pousserPushNotif(toUserId, kind, texte, eventId) {
  try {
    if (!toUserId || toUserId === MY_UID || _notifReactionRetiree(kind)) return;
    supa.functions.invoke("notify-call", {
      body: { toUserId: toUserId, type: "notif", kind: kind, text: texte, emoji: _notifEmoji(kind), eventId }
    }).catch(() => {});
  } catch (e) {}
}
// ⚠️ « UNE NOTIFICATION POUR TOUT CE QUI SE PASSE DANS L'APP » (Benjamin, 2026-12-28).
// Republier, commenter une story, réagir à un message, ajouter à un groupe, se désinscrire,
// nommer quelqu'un dans une réponse, publier pour ses abonnés : rien ne prévenait personne.
// L'app ne dit au serveur QUE « il vient de se passer ceci, à cette référence » — ni texte,
// ni destinataire libre : `notify-call` relit le fait en base, en déduit qui prévenir, écrit la
// ligne de cloche et pousse (supabase/functions/_shared/evenements.js). Appelée APRÈS le verdict
// positif de l'écriture, jamais à côté. `cibles` (facultatif) RESTREINT : les membres qu'on vient
// d'ajouter, les personnes nommées. Rejouable : la même référence ne prévient qu'une fois.
// Un seul réessai, 5 s plus tard et sous le même compte : une coupure ne doit pas effacer une
// alerte, et le geste, lui, n'attend rien. Coupure : `window.PASSIO_EVENEMENTS_PUSH = false`.
var EVENEMENT_REESSAI_MS = 5000;
function _signalerEvenement(genre, refId, cibles) {
  try {
    if (!genre || !refId || window.PASSIO_EVENEMENTS_PUSH === false) return Promise.resolve(false);
    if (typeof supa === "undefined" || !supa || !supa.functions || !window._supaReal || !_compteAuthReel()) return Promise.resolve(false);
    const compte = MY_UID;
    const corps = { type: "evenement", genre: genre, refId: String(refId) };
    const ids = (cibles || []).filter(function (x) { return typeof x === "string" && RE_UID_COMPTE.test(x) && x !== compte; });
    if (ids.length) corps.cibles = ids.slice(0, 50);
    const envoyer = function () {
      return Promise.resolve(supa.functions.invoke("notify-call", { body: corps }))
        .then(function (r) { return !(r && r.error); }, function () { return false; });
    };
    return envoyer().then(function (ok) {
      if (ok) return true;
      return new Promise(function (fini) {
        setTimeout(function () { if (MY_UID !== compte) fini(false); else envoyer().then(fini); }, EVENEMENT_REESSAI_MS);
      });
    });
  } catch (e) { return Promise.resolve(false); }
}
// ⚠️ LES INSCRITS D'UNE ACTIVITÉ SONT PRÉVENUS PAR LA BASE (village à 100, 2026-11-22,
// contrôle A3). Le navigateur de l'organisatrice écrivait UNE ligne par personne, en
// parallèle et sans réessai : `trg_rate_limit` (60/min par émetteur) en refusait tout
// ce qui dépassait 60 — mesuré deux fois sur le staging, 60 prévenus sur 99, 39 refus
// 400, et l'écran disait « inscrits prévenus ». `prevenir_inscrits_activite`
// (migration_prevenir_inscrits_serveur_2026-11-22.sql) écrit toutes les lignes,
// d'origine serveur, et rend un COMPTE. `cle` est tirée UNE fois par geste et
// réutilisée au réessai : la base en dérive les identifiants, un rejeu ne double rien.
// Rend `{ ok, destinataires, prevenues }`, `{ ok:false, absente:true }` (fonction pas
// encore en base, PGRST202 : l'appelant retombe sur l'ancien chemin) ou
// `{ ok:false, motif }`. Un seul réessai, sur une panne de RÉSEAU prouvée.
async function supaPrevenirInscrits(eventId, genre, cle, message) {
  if (typeof supa === "undefined" || !supa || !eventId || !cle) return { ok: false, motif: "sans_backend" };
  const params = { p_event_id: eventId, p_genre: genre, p_cle: cle, p_message: message || null };
  const reseau = (e) => typeof estEchecReseau === "function" && estEchecReseau(e);
  for (let essai = 0; essai < 2; essai++) {
    try {
      const res = await supa.rpc("prevenir_inscrits_activite", params);
      if (res && res.error) {
        const code = String(res.error.code || "");
        // ABSENTE seulement : PGRST202 est le verdict de PostgREST sur une fonction qu'il ne
        // connaît pas. (42883 peut venir de l'intérieur du corps : ce serait un refus.)
        if (code === "PGRST202") return { ok: false, absente: true };
        if (essai === 0 && reseau(res.error)) continue;
        try { if (typeof diagLog === "function") diagLog("prevenir_inscrits refus " + code + " " + String(res.error.message || "").slice(0, 80)); } catch (e) {}
        return { ok: false, motif: "refus_" + code };
      }
      const d = res && res.data;
      if (d && d.ok === true) return { ok: true, destinataires: Number(d.destinataires) || 0, prevenues: Number(d.prevenues) || 0 };
      return { ok: false, motif: String((d && d.motif) || "reponse_vide"), destinataires: d && d.destinataires != null ? Number(d.destinataires) || 0 : null };
    } catch (e) {
      if (essai === 0 && reseau(e)) continue;
      return { ok: false, motif: "exception" };
    }
  }
  return { ok: false, motif: "reseau" };
}
function _texteNotifDeMoi(content) {
  const prof = currentProfile();
  const safeName = (typeof escapeHtml === "function") ? escapeHtml(prof?.name || "Quelqu'un") : (prof?.name || "Quelqu'un");
  return safeName + " " + content;
}

// ---- TEMPS RÉEL — abonnements globaux ----
// ════════════════════════════════════════════════════════════════════════
// REALTIME v2 (scaling P0.1) — canaux PRIVÉS par conversation.
// Flag OFF par défaut : la prod reste sur le canal global (v1) tant que la
// migration_realtime_authorization.sql N'EST PAS appliquée + Realtime
// Authorization activé au dashboard. Passer à true UNIQUEMENT après ça + test
// 2 comptes (voir docs/SCALE_RUNBOOK.md P0.1). En v1 ce code est inerte.
// Realtime v2 (canaux privés par conversation) — OPT-IN (défaut OFF).
// ⚠️ Repassé OFF par défaut le 2026-06-15 : le test 2 comptes automatisé a
// révélé une COURSE pour les conversations créées PENDANT la session — B
// s'abonne au canal privé via le handler conv_members APRÈS que A ait pu
// diffuser le 1er message (broadcasts non rejoués) → 1er message perdu. v1
// (canal global) n'a pas ce problème. v2 reste activable par device pour les
// tests : localStorage.passio_realtime_v2 = "1". Correctif robuste prévu =
// topic privé PAR UTILISATEUR (`user:<uid>`, abonné une fois au boot, le
// trigger diffuse à chaque membre) → plus de course. Voir docs/SCALE_RUNBOOK.
window.PASSIO_REALTIME_V2 = (function(){
  if (typeof window.PASSIO_REALTIME_V2 === "boolean") return window.PASSIO_REALTIME_V2;
  try {
    var v = localStorage.getItem("passio_realtime_v2");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch(e){}
  return false; // défaut : v1 (fiable) pour tout le monde
})();

// Realtime v3 (DESIGN DÉFINITIF, scalable + sans course) — ACTIVÉ PAR DÉFAUT
// depuis le 2026-06-15 : un seul canal privé PAR UTILISATEUR (`user:<MY_UID>`),
// abonné une fois au boot. Le trigger SQL (migration_realtime_user_topic.sql,
// appliquée en prod) diffuse chaque message au topic perso de CHAQUE membre.
// Pas de course (topic stable), chaque client ne reçoit que ses messages.
// Validé par test 2 comptes (PASSIO_E2E_RT=v3, vert). Quand v3 est ON, il a
// priorité sur v2/v1. Soupape par device : localStorage.passio_realtime_v3="0"
// revenait à v1 (le canal global `postgres_changes`) ; ce canal n'existe plus
// depuis le 2026-11-09 (« 📴 ») et v1 lit ses messages sur `user:<moi>` comme
// v3. v2 reste accessible via passio_realtime_v2="1".
window.PASSIO_REALTIME_V3 = (function(){
  if (typeof window.PASSIO_REALTIME_V3 === "boolean") return window.PASSIO_REALTIME_V3;
  try {
    var v = localStorage.getItem("passio_realtime_v3");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch(e){}
  return true; // défaut : v3 (scalable) pour tout le monde
})();

// Traitement d'un message entrant (factorisé : utilisé par le canal global v1
// ET par les canaux privés v2). `r` = ligne conv_messages (payload.new ou
// payload.record selon la source).
// `opts.diffusionMembre` : `r` n'est PAS une ligne acceptée par le serveur mais
// la charge d'un broadcast que N'IMPORTE QUEL membre peut émettre (canal v2
// `conv:<id>`, voir `_subscribePrivateConv`) — son `from_id` n'est prouvé par
// personne, et aucun message de contrôle n'y est appliqué.
async function _handleIncomingConvMessage(r, opts) {
  if (!r || !r.conv_id) return;
  var _diffusionMembre = !!(opts && opts.diffusionMembre);
  if (r.from_id === MY_UID) return; // nos propres messages sont déjà dans l'UI (optimistic)
  if (typeof isBlocked === "function" && isBlocked(r.from_id)) return; // expéditeur bloqué (modération)
  // Diffusion TRONQUÉE (D10-01, contrat du lot base du 2026-11-20) : le serveur
  // ne recopie plus un long message entier à chaque membre ; la charge porte
  // `tronque: true` et l'`id`. On relit la ligne complète par l'API — jamais le
  // contenu tronqué affiché comme s'il était entier. Ancien format (sans
  // drapeau) : inchangé, le client part AVANT la migration.
  // ⚠️ SEULEMENT SUR `user:<moi>` (contre-revue du 2026-11-20) : aucun client ne
  // peut y émettre. Sur `conv:<id>`, tout membre émet : relire l'identifiant
  // qu'il désigne rendait authentique un ANCIEN contrôle (react, del) d'un autre
  // membre, et chaque charge forgée coûtait une lecture par abonné. Le serveur
  // n'y émet jamais de drapeau : une telle charge est jetée.
  if (_diffusionTronquee(r) && _diffusionMembre) {
    try { diagLog("msg_tronque_jete : drapeau sur un canal ou tout membre emet"); } catch (e) {}
    return;
  }
  if (_diffusionTronquee(r) && !(opts && opts.relu)) return _relireMessageTronque(r, opts);
  // Preuve de livraison cross-device : ce message vient d'un AUTRE appareil.
  try { window.tel && tel.recv("message", { convId: r.conv_id }); } catch (e) {}

  // Messages de contrôle (pas de bulle) : suppression « pour tous » et réactions.
  try {
    if (r.content && typeof r.content === "string" && r.content.charAt(0) === "{") {
      var _dd = _messageContentData(r.content);
      // ⚠️ CANAL v2 : UN CONTRÔLE DIFFUSÉ N'EST JAMAIS APPLIQUÉ (revue du
      // 2026-11-03). La règle « l'expéditeur est le `from_id` DE LA LIGNE » ne
      // tient que si la ligne vient du serveur (RLS d'INSERT : `from_id =
      // auth.uid()`). Sur `conv:<id>`, la policy `passio_rt_emettre` laisse
      // tout membre diffuser une charge arbitraire : un `from_id` forgé à
      // l'identifiant de l'auteur de la cible satisfaisait
      // `_ctrlSuppressionAutorisee` et `_ctrlReactionAttribuee` — l'effacement
      // « pour tous » du message d'autrui revenait par cette porte. Le contrôle
      // n'est ni appliqué ni peint en bulle ; le prochain `supaLoadMessages`
      // (lignes du serveur, `from_id` réel) le rejoue s'il existe vraiment.
      // Les messages ordinaires, eux, continuent de passer.
      if (_diffusionMembre && _dd && (_dd.type === "del" || _dd.type === "react")) {
        try { if (typeof diagLog === "function") diagLog("msg_ctrl_differe " + _dd.type + " : charge diffusee non prouvee, laissee au rejeu serveur"); } catch (e) {}
        return;
      }
      if (_dd && (_dd.type === "del" || _dd.type === "react") && _dd.target) {
        // Même règle que les accusés de lecture : l'identifiant exact d'abord.
        var _cvs = getConversations();
        var _cv = _cvs.find(function(x){ return x.id === r.conv_id; }) || _cvs.find(function(x){ return !x.isGroup && x.userId === r.from_id; });
        if (_cv && _cv.messages) {
          // ⚠️ L'expéditeur est `r.from_id` (la ligne, telle que le serveur l'a
          // acceptée), jamais un champ de `_dd` : voir `_ctrlSuppressionAutorisee`.
          var _cible = _cv.messages.find(function(x){ return x.id === _dd.target; });
          if (_dd.type === "del") {
            if (_cible && _ctrlSuppressionAutorisee(_cible, r.from_id)) {
              _cv.messages = _cv.messages.filter(function(x){ return x.id !== _dd.target; });
            } else if (_cible) {
              // Un membre qui tente d'effacer le message d'un autre : refusé, et tracé
              // sans identifiant (ni message, ni conversation, ni compte).
              try { if (typeof diagLog === "function") diagLog("msg_ctrl_refuse del : la cible n'est pas de l'expediteur"); } catch (e) {}
            }
          } else if (typeof _applyReactionEvent === "function") {
            // Attribuée à l'expéditeur de la ligne : un doublon ne compte pas, un
            // retrait n'efface que SA réaction. Le total ne bouge que si l'état
            // de cette personne a changé ; l'événement transmis est reconstruit
            // (cible, emoji, op), aucun autre champ de la charge ne passe.
            var _kr = (typeof _reactionKeySure === "function") ? _reactionKeySure(_dd.emoji) : "";
            if (_cible && _kr && _ctrlReactionAttribuee(_cible, _kr, _dd.op, r.from_id)) {
              _applyReactionEvent(_cv, { target: _dd.target, emoji: _kr, op: _dd.op === "remove" ? "remove" : "add" }); // applique la réaction de l'autre
            }
          }
          conversationsState = getConversations();
          saveConversations();
          try { if (window._openedConvId === (_cv.id) || window._openedConvId === r.conv_id) { var fp = document.getElementById("conv-fullpage"); _rerendreFilSansArracher(_cv, fp ? fp.getAttribute("data-display-name") : (_cv.userName||"")); } } catch(e) {}
          try { renderMessages(); } catch(e) {}
        }
        return;
      }
    }
  } catch(e) {}

  var convs = getConversations();
  var conv = convs.find(c => c.id === r.conv_id);
  // Un NOUVEAU message dans une conversation supprimée ici la fait réapparaître,
  // avec ce seul message : la pierre "conv" est levée, la marque "clr" garde
  // l'historique effacé (MSG-06).
  try {
    if (!conv && typeof convTombLoad === "function" && convTombHas(convTombLoad(), "conv", r.conv_id)) convTombRemove("conv", r.conv_id);
  } catch (e) {}

  // La déduplication (1 conv par paire) peut avoir fusionné CETTE conv_id dans une
  // autre entrée ayant le même partenaire → l'entrée locale a un id différent de
  // r.conv_id. Sans ce repli, le message entrant déclencherait une « nouvelle conv »
  // en double, voire serait perdu côté affichage. On route donc par partenaire.
  // ⚠️ JAMAIS POUR UNE CHARGE DIFFUSÉE v2 (revue du 2026-11-03) : son `from_id`
  // n'est prouvé par personne. Un membre de N'IMPORTE QUEL groupe y écrivait
  // `conv_id` au hasard et `from_id` = Léa : ce repli rangeait le message dans
  // MON fil privé avec Léa, signé Léa, et la fusion le gardait. Une charge v2 ne
  // va que dans SA conversation (le canal la lie, voir `_subscribePrivateConv`),
  // et n'en crée aucune.
  if (!conv && r.from_id && !_diffusionMembre) {
    conv = convs.find(c => !c.isGroup && c.userId === r.from_id);
  }

  if (!conv) {
    if (_diffusionMembre) return;
    // Nouvelle conv inconnue → vérifier membership Supabase puis créer localement
    try {
      const { data: membership } = await supa.from("conv_members")
        .select("conv_id").eq("conv_id", r.conv_id).eq("user_id", MY_UID).maybeSingle();
      if (!membership) return; // pas membre → ignorer
      const { data: convData } = await supa.from("conversations").select("*").eq("id", r.conv_id).maybeSingle();
      const { data: members } = await supa.from("conv_members")
        .select("user_id, profiles(username,emoji,color,avatar_url)").eq("conv_id", r.conv_id);
      if (typeof _memoriserProfilsMembres === "function") _memoriserProfilsMembres(members);
      const other = (members || []).find(m => m.user_id !== MY_UID);
      if (other?.profiles) {
        _profileCache.set(other.user_id, { username: other.profiles.username, emoji: other.profiles.emoji || "✨", color: other.profiles.color || "#8b5cf6", photoUrl: other.profiles.avatar_url || null });
        try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: other.user_id, username: other.profiles.username, emoji: other.profiles.emoji, color: other.profiles.color, avatar_url: other.profiles.avatar_url }); } catch(e) {}
      }
      conv = {
        id: r.conv_id, isGroup: convData?.is_group || false, groupName: convData?.group_name || null,
        passion: null, userId: other?.user_id || r.from_id,
        userEmoji: other?.profiles?.emoji || "✨", userColor: other?.profiles?.color || "#8b5cf6",
        userName: other?.profiles?.username || "Passionné",
        userPhoto: other?.profiles?.avatar_url || null,
        userIds: (members || []).map(m => m.user_id),
        lastAt: supaTs(r.created_at), unread: 0, messages: [], fromSupabase: true,
      };
      convs.unshift(conv);
      if (window.PASSIO_REALTIME_V2 && window._subscribePrivateConv) window._subscribePrivateConv(r.conv_id);
    } catch(e) { return; }
  }

  // Profil depuis cache (0 requête si déjà connu)
  const prof = await _fetchProfile(r.from_id);
  const msgAt = supaTs(r.created_at);
  const newMsg = { id: r.id, from: r.from_id, fromName: prof.username, fromEmoji: prof.emoji, text: r.content, at: msgAt };
  applyMsgContentData(newMsg, r.content); // décode gif/media/audio/doc/location (+ sp = profil expéditeur)

  // DM : le persona de l'expéditeur ne touche que le DÉCOR de l'en-tête (emoji,
  // couleur — bornés par applyMsgContentData). Le NOM et la PHOTO restent ceux de
  // la ligne `profiles` de `from_id` : la charge utile d'un message ne peut pas
  // renommer ni re-photographier la conversation (PRO-02, 2026-09-14).
  if (!conv.isGroup && newMsg.senderProfile) {
    if (newMsg.senderProfile.e) conv.userEmoji = newMsg.senderProfile.e;
    if (newMsg.senderProfile.c) conv.userColor = newMsg.senderProfile.c;
  }

  if (!conv.messages) conv.messages = [];
  if (conv.messages.find(m => m.id === r.id)) return; // déjà présent (dedup)
  conv.messages.push(newMsg);
  conv.messages.sort((a, b) => (a.at || 0) - (b.at || 0));
  conv.lastAt = msgAt;

  // Conv ouverte : soit l'id serveur, soit l'entrée locale fusionnée (id ≠ r.conv_id).
  const isConvOpen = window._openedConvId === r.conv_id || window._openedConvId === conv.id;
  if (isConvOpen) {
    // Je lis le message en direct → marque MA lecture côté serveur (accusés réels).
    try { if (typeof supaMarkRead === "function") supaMarkRead(conv.id); } catch(e) {}
    conversationsState = convs;
    saveConversations();
    try {
      const fp = document.getElementById("conv-fullpage");
      const displayName = fp ? fp.getAttribute("data-display-name") : (conv.userName || "");
      // LOT-4 (MSG-C55) : on ne ramène plus en bas quelqu'un qui relit l'historique.
      if (typeof _convMessageEntrant === "function") _convMessageEntrant(conv, displayName); else renderConvFpThread(conv, displayName);
    } catch(e) {}
    try { renderMessages(); } catch(e) {}
  } else {
    if (typeof compterMessageNonLu === "function") compterMessageNonLu(conv); else conv.unread = (conv.unread || 0) + 1;
    conversationsState = convs;
    saveConversations();
    // LOT-7 (MSG-C02) : en sourdine, le message est rangé (point non lu sur la
    // ligne) mais rien ne sonne ni ne s'ajoute à la cloche.
    const _sourdine = !!(conv._muted || conv.muted);
    if (!_sourdine) _playMsgSound();
    // Notif dans l'onglet 🔔 Notifications (+ badge cloche + titre onglet)
    if (!_sourdine) try {
      // Signature : pushNotification(text, emoji, fromId) — l'ancien appel
      // (sender, body, "✉️") mettait le corps dans l'emoji et rendait le pseudo
      // BRUT (innerHTML) comme texte. escapeHtml : pseudo contrôlé par l'expéditeur.
      var _msgSender = (prof && prof.username) ? prof.username : (conv.userName || "Quelqu'un");
      var _msgText = conv.isGroup
        ? "Nouveau message de <b>" + escapeHtml(_msgSender) + "</b> dans <b>" + escapeHtml(conv.groupName || "le groupe") + "</b>"
        : "<b>" + escapeHtml(_msgSender) + "</b> t'a envoyé un message";
      // ⚠️ MÊME IDENTIFIANT que la notification écrite en base par l'expéditeur
      // (`_notifierMessage`) : la seconde arrivée est ignorée, sinon la cloche
      // afficherait DEUX fois le même message. `kind`/`refId` lui donnent sa
      // cible — toucher la notification ouvre la conversation.
      pushNotification(_msgText, "✉️", r.from_id, {
        id: (typeof _idNotifMessage === "function") ? _idNotifMessage(r.id, MY_UID) : null,
        kind: "message", refId: conv.id,
      });
    } catch(e) {}
    try { renderMessages(); } catch(e) {}
  }
  try { renderMsgBadge(); } catch(e) {}
}
window._handleIncomingConvMessage = _handleIncomingConvMessage;

// ── Diffusion tronquée d'un message (D10-01, client prêt AVANT la migration) ──
// Contrat proposé au lot base : la charge diffusée porte `tronque: true` et l'`id`
// du message (dans `record`, ou au niveau de la charge), sur `user:<membre>`
// SEULEMENT — sur `conv:<id>`, où tout membre émet, la charge est jetée
// (contre-revue du 2026-11-20). Le client relit `conv_messages`
// par identifiant, sous SA règle de lecture (membre de la conversation), puis
// traite la ligne SERVEUR comme un message reçu : son `from_id` est prouvé.
// Bornes :
//   · une relecture par identifiant à la fois, et jamais deux fois le même ;
//   · au plus MSG_RELECTURE_MAX_MIN relectures par minute, et
//     MSG_RELECTURE_MAX_MIN_CONV par conversation (au-delà : pas de bulle, mais
//     la pastille non lue ; le prochain chargement apporte le contenu) ;
//   · une ligne d'une AUTRE conversation que celle annoncée est jetée ;
//   · un échec est retenté UNE fois, après MSG_RELECTURE_RETRY_MS — puis
//     abandonné (jamais le contenu tronqué peint comme entier ; pastille seule).
var MSG_RELECTURE_MAX_MIN = 60;
// Budget PAR CONVERSATION (contre-revue du 2026-11-20) : un membre qui envoie
// beaucoup de longs messages dans un groupe ne consomme plus le budget des
// autres conversations.
var MSG_RELECTURE_MAX_MIN_CONV = 20;
var MSG_RELECTURE_RETRY_MS = 3000;
var _msgRelecturesEnCours = new Set();
var _msgRelecturesFaites = new Set();
var _msgRelecturesFenetre = [];
function _diffusionTronquee(r) {
  return !!r && r.tronque === true;
}
// Rend "ok", "deja" (en cours ou faite) ou "budget" (hors budget).
function _msgRelectureAutorisee(id, convId) {
  if (_msgRelecturesEnCours.has(id) || _msgRelecturesFaites.has(id)) return "deja";
  return _msgRelectureBudget(convId) ? "ok" : "budget";
}
// Le budget compte des REQUÊTES, pas des identifiants (revue second modèle du
// 2026-11-20) : le nouvel essai d'une relecture en échec le consomme aussi.
function _msgRelectureBudget(convId) {
  var maintenant = Date.now();
  _msgRelecturesFenetre = _msgRelecturesFenetre.filter(function (e) { return maintenant - e.t < 60000; });
  if (_msgRelecturesFenetre.length >= MSG_RELECTURE_MAX_MIN) return false;
  var cle = String(convId);
  if (_msgRelecturesFenetre.filter(function (e) { return e.c === cle; }).length >= MSG_RELECTURE_MAX_MIN_CONV) return false;
  _msgRelecturesFenetre.push({ t: maintenant, c: cle });
  return true;
}
// Message annoncé mais pas relu (hors budget, relecture en échec) : pas de
// bulle — jamais le contenu tronqué — mais la conversation remonte avec sa
// pastille non lue, et le contenu arrive au prochain chargement. Seulement pour
// une conversation CONNUE (aucune n'est créée ici), et une fois par message.
var _msgSignalesSansContenu = new Set();
function _signalerMessageNonRelu(r) {
  try {
    if (!r || typeof r.id !== "string" || _msgSignalesSansContenu.has(r.id)) return;
    var convs = getConversations();
    var conv = convs.find(function (c) { return c && c.id === r.conv_id; });
    if (!conv || (conv.messages || []).some(function (m) { return m && m.id === r.id; })) return;
    _msgSignalesSansContenu.add(r.id);
    if (_msgSignalesSansContenu.size > 500) _msgSignalesSansContenu.delete(_msgSignalesSansContenu.values().next().value);
    var at = supaTs(r.created_at) || Date.now();
    if (!(conv.lastAt >= at)) conv.lastAt = at;
    if (window._openedConvId !== conv.id) { if (typeof compterMessageNonLu === "function") compterMessageNonLu(conv); else conv.unread = (conv.unread || 0) + 1; }
    conversationsState = convs;
    saveConversations();
    try { renderMessages(); } catch (e) {}
    try { renderMsgBadge(); } catch (e) {}
  } catch (e) {}
}
async function _relireMessageTronque(r, opts) {
  var id = r && r.id;
  if (typeof id !== "string" || !id || id.length > 200 || typeof supa === "undefined" || !supa) return;
  var autorisation = _msgRelectureAutorisee(id, r.conv_id);
  if (autorisation !== "ok") {
    try { diagLog("msg_tronque_ignore : relecture deja faite, en cours ou hors budget"); } catch (e) {}
    if (autorisation === "budget") _signalerMessageNonRelu(r);
    return;
  }
  _msgRelecturesEnCours.add(id);
  try {
    for (var essai = 0; essai < 2; essai++) {
      if (essai) {
        await new Promise(function (ok) { setTimeout(ok, MSG_RELECTURE_RETRY_MS); });
        if (!_msgRelectureBudget(r.conv_id)) break;
      }
      var res = null;
      try {
        res = await supa.from("conv_messages")
          .select("id, conv_id, from_id, content, created_at")
          .eq("id", id).limit(1);
      } catch (e) { res = { error: e }; }
      if (res && !res.error && Array.isArray(res.data)) {
        var ligne = res.data[0];
        _msgRelecturesFaites.add(id);
        if (_msgRelecturesFaites.size > 500) _msgRelecturesFaites.delete(_msgRelecturesFaites.values().next().value);
        if (!ligne || typeof ligne !== "object") return; // supprimé, ou hors de ma lecture
        if (ligne.id !== id || String(ligne.conv_id) !== String(r.conv_id)) {
          try { diagLog("msg_tronque_refuse : ligne relue hors de la conversation annoncee"); } catch (e) {}
          return;
        }
        // La ligne vient du SERVEUR : plus une charge de membre (`diffusionMembre`).
        var suite = Object.assign({}, opts || {}, { relu: true });
        delete suite.diffusionMembre;
        return _handleIncomingConvMessage(ligne, suite);
      }
    }
    try { diagLog("msg_tronque_echec : relecture impossible, rattrapee au prochain chargement"); } catch (e) {}
    _signalerMessageNonRelu(r);
  } finally {
    _msgRelecturesEnCours.delete(id);
  }
}
window._relireMessageTronque = _relireMessageTronque;

// v2 : s'abonne au canal PRIVÉ d'une conversation (Broadcast-from-Database).
// Idempotent (dedup via _privateConvChans). No-op si supa absent.
window._privateConvChans = window._privateConvChans || {};
function _subscribePrivateConv(convId) {
  if (typeof supa === "undefined" || !supa || !convId) return;
  if (window._privateConvChans[convId]) return; // déjà abonné
  var ch = supa.channel("conv:" + convId, { config: { private: true } })
    .on("broadcast", { event: "INSERT" }, function(msg) {
      var p = msg && msg.payload;
      var r = p && (p.record || p.new || p); // selon le format broadcast_changes
      // Un drapeau `tronque` (dans `record` ou au niveau de la charge) n'est
      // jamais honoré ici : `_handleIncomingConvMessage` jette la charge.
      if (r && r !== p && p.tronque === true && r.tronque !== true) r = Object.assign({}, r, { tronque: true });
      // ⚠️ `passio_rt_emettre` laisse tout MEMBRE diffuser sur `conv:<id>` :
      // cette charge n'est pas forcément celle du trigger, et son `from_id`
      // n'est pas prouvé. D'où `diffusionMembre` : aucun contrôle (del, react)
      // n'est appliqué depuis ce canal. Le canal v3 (`user:<uid>`) n'a pas ce
      // défaut : aucune policy n'y autorise l'émission d'un client.
      // Et la charge est LIÉE au canal : un `conv_id` qui n'est pas celui de ce
      // canal est jeté (un membre de ce groupe ne parle pas dans un autre fil).
      if (r && r.conv_id && String(r.conv_id) === String(convId)) _handleIncomingConvMessage(r, { diffusionMembre: true });
    })
    .subscribe();
  window._privateConvChans[convId] = ch;
}
window._subscribePrivateConv = _subscribePrivateConv;

// ════════════════════════════════════════════════════════════════════════
// R25 (2026-11-03) — L'AJOUT À UNE CONVERSATION ET LA NOTIFICATION ARRIVENT
// PAR `user:<moi>`, POUSSÉS PAR LE SERVEUR, ET PLUS PAR `postgres_changes`.
// ────────────────────────────────────────────────────────────────────────
// `realtime.apply_rls` livre chaque DELETE d'une table publiée à tout abonné
// qui le DEMANDE (`DELETE` ou `*`, sans filtre — un choix du client au join ;
// les liaisons INSERT du produit ne les recevaient pas), sans évaluer la RLS,
// clé primaire en clair : `(evgrp_<activité>, compte)` à
// chaque départ d'une discussion d'activité, `n_pa_<activité>_<compte>` à
// chaque notification effacée — y compris à un visiteur muni de la seule clé
// anon (`realtime:db` lui est ouvert, et anon garde SELECT sur ces tables).
// Les deux tables sont sorties de `supabase_realtime` et deux triggers
// poussent chaque INSERT au SEUL destinataire, sur son topic privé
// (migrations/migration_realtime_diffusion_privee_2026-11-03.sql, reproduit
// au banc avec le `apply_rls` de production).
// ⚠️ Les événements s'appellent `conv_members:INSERT` et
// `notifications:INSERT`, JAMAIS `INSERT` : sous ce nom, la liaison des
// messages prendrait une ligne `conv_members` (elle porte un `conv_id`) pour
// un message — bulle fantôme, son, « Passionné t'a envoyé un message ».
// ⚠️ Aucune policy ne laisse un client ÉMETTRE sur `user:` : la charge vient
// du serveur. Les gardes `user_id === MY_UID` restent quand même — un canal
// est un transport, jamais une frontière.
// ⚠️ ORDRE DE MISE EN SERVICE : ce client EN LIGNE d'abord, la migration
// ensuite (voir son en-tête). Realtime crée les liaisons `postgres_changes`
// d'un canal en UNE transaction : un ancien client qui écoute encore une
// table sortie de la publication perd TOUT `realtime:db` à son join suivant.

// On m'ajoute à une conversation (l'autre personne m'inscrit comme membre,
// ou j'entre moi-même depuis un autre appareil). `r` = { conv_id, user_id }.
async function _rtAjoutConversationRecu(r) {
  if (!r || r.user_id !== MY_UID) return; // ce n'est pas moi qui suis ajouté
  const convId = r.conv_id;
  if (!convId) return;
  // Vérifier que je ne l'ai pas déjà
  const convs = getConversations();
  if (convs.find(c => c.id === convId)) return;
  // Charger la conv depuis Supabase
  try {
    const { data: convData } = await supa.from("conversations").select("*").eq("id", convId).maybeSingle();
    const { data: members } = await supa.from("conv_members")
      .select("user_id, profiles(username,emoji,color,avatar_url)").eq("conv_id", convId);
    if (typeof _memoriserProfilsMembres === "function") _memoriserProfilsMembres(members);
    // ⚠️ LA BASE TRANCHE, PAS LA POUSSÉE (relectures du 2026-11-03). Un créateur
    // peut m'ajouter puis me retirer aussitôt (« Suppression admin ») : la
    // poussée de l'ajout arrive quand même. Si la relecture ne me compte pas
    // parmi les membres — retiré, refusé par la RLS, ou lecture échouée — je ne
    // matérialise RIEN ; la conversation viendra par son premier message ou par
    // la prochaine relecture complète.
    if (!(members || []).some(m => m && m.user_id === MY_UID)) return;
    const other = (members || []).find(m => m.user_id !== MY_UID);
    // Repli sur le créateur de la conv si l'autre membre n'est pas (encore)
    // lisible → userId résolu → la dédup par paire opère et il n'y a pas de
    // doublon « Passionné » sans photo. (cf. supaLoadMyConversations)
    const otherId = (other && other.user_id)
      || (convData?.created_by && convData.created_by !== MY_UID ? convData.created_by : "")
      || "";
    // Un 1:1 sans correspondant lisible serait un fantôme « Passionné » : c'est
    // le cas du CRÉATEUR, à qui sa propre ligne est poussée avant celle du pair
    // (deux INSERT successifs). Son flux de création construit l'entrée lui-même.
    if (!otherId && !convData?.is_group) return;
    // Pendant les deux lectures, le flux de création local a pu poser l'entrée.
    if (getConversations().find(c => c.id === convId)) return;
    // ⚠️ N'IMPORTE QUI peut m'ajouter à une conversation : `conversations`
    // INSERT vaut `check: true` et le créateur insère n'importe quel
    // `user_id` dans `conv_members`. Bloquer ne l'empêche donc PAS côté
    // base (#134, constat 3). `renderMessages` masquait la conv au rendu —
    // mais elle était stockée, et ses messages avec. On refuse ici, à
    // l'ingestion : un compte que J'AI bloqué ne matérialise plus rien
    // localement. Le sens inverse (« on m'a bloqué ») reste indécidable
    // côté client, `blocks` étant en `blocks_select_own`.
    if (otherId && typeof isBlocked === "function" && isBlocked(otherId)) return;
    if (other?.profiles && typeof cacheRemoteProfile === "function") {
      try { cacheRemoteProfile({ id: other.user_id, username: other.profiles.username, emoji: other.profiles.emoji, color: other.profiles.color, avatar_url: other.profiles.avatar_url }); } catch(e) {}
    }
    const newConv = {
      id: convId,
      isGroup: convData?.is_group || false,
      groupName: convData?.group_name || null,
      passion: null,
      userId: otherId,
      userEmoji: other?.profiles?.emoji || "✨",
      userColor: other?.profiles?.color || "#8b5cf6",
      userName: other?.profiles?.username || "Passionné",
      userPhoto: other?.profiles?.avatar_url || null,
      userIds: (members || []).map(m => m.user_id),
      lastAt: convData && convData.created_at ? supaTs(convData.created_at) : Date.now(),
      unread: 0,
      messages: [],
      fromSupabase: true,
    };
    // Nouvelle discussion ouverte PAR QUELQU'UN D'AUTRE (DM, groupe, discussion
    // d'activité après acceptation) : pastille sur l'onglet Messages. Pas pour
    // une conversation que j'ai créée moi-même depuis un autre appareil.
    // Ni la discussion d'une activité que je GÈRE (un co-organisateur peut l'avoir créée).
    let _jeGere = false;
    try {
      if (String(convId).indexOf("evgrp_") === 0 && typeof _findCanonicalEvent === "function" && typeof _canManageEvent === "function") {
        const _ev = _findCanonicalEvent(String(convId).slice(6));
        _jeGere = !!(_ev && _canManageEvent(_ev));
      }
    } catch (e) {}
    if (!_jeGere && !(convData && convData.created_by === MY_UID) && typeof signalerNouvelleConversation === "function") {
      signalerNouvelleConversation(newConv);
    }
    conversationsState = deduplicateConversations([newConv, ...getConversations()]);
    saveConversations();
    if (window.PASSIO_REALTIME_V2 && window._subscribePrivateConv) window._subscribePrivateConv(convId);
    // Backfill (v2) : en s'abonnant au canal privé d'une conv créée PENDANT la
    // session, on peut manquer les messages déjà diffusés avant que l'abonnement
    // soit actif (broadcasts non rejoués). On recharge donc l'historique depuis
    // la base pour combler la course. (En v1, le canal global les attrapait.)
    if (window.PASSIO_REALTIME_V2 && typeof supaLoadMessages === "function") {
      try {
        const msgs = await supaLoadMessages(convId);
        if (msgs && msgs.length) {
          const cc = getConversations().find(x => x.id === convId);
          if (cc) {
            cc.messages = msgs;
            cc.lastAt = (msgs[msgs.length - 1] && msgs[msgs.length - 1].at) || cc.lastAt;
            if (window._openedConvId !== convId) cc.unread = Math.max(cc._nouvelle ? 1 : 0, msgs.filter(m => m.from !== "me").length);
            conversationsState = deduplicateConversations(getConversations());
            saveConversations();
          }
        }
      } catch(e) {}
    }
    try { renderMessages(); } catch(e) {}
    try { if (typeof renderMsgBadge === "function") renderMsgBadge(); } catch(e) {}
  } catch(e) {
    // Jamais muet : un `catch` vide masquait aussi une ReferenceError.
    try { diagLog("rt_ajout_conversation : " + (e && e.message)); } catch (_e) {}
  }
}
window._rtAjoutConversationRecu = _rtAjoutConversationRecu;

// Une notification entrante (commentaire, suivi…). `r` = la ligne
// `notifications`, colonne par colonne (`diffuser_notification`).
// 🔧 Historique : jusqu'au 2026-06-17 il n'existait AUCUN canal temps réel sur
// les notifications (elles n'arrivaient jamais en direct). `mergeSupaNotifs`
// gère badge, panneau ouvert et déduplication.
function _rtNotificationRecue(r) {
  if (!r || r.user_id !== MY_UID || _notifReactionRetiree(r.kind)) return;
  const notif = {
    id: r.id, kind: r.kind, fromId: r.from_id, refId: r.ref_id,
    text: r.content || "", emoji: _notifEmoji(r.kind),
    createdAt: supaTs(r.created_at),
    unread: !r.seen, fromSupabase: true,
  };
  if (notif.kind === "event_update" && String(notif.id).startsWith("n_pi_refus_")
      && window._openEventDetailId === notif.refId && typeof _relireRefusFiche === "function") {
    _relireRefusFiche(notif.refId);
  }
  // L'activité elle-même, avec MA réponse, sont relues (2026-11-27) : sans cela la
  // fiche ouverte et la liste gardaient l'état d'avant (app-07, `activiteNotifiee`).
  // ⚠️ AVANT les sorties ci-dessous : une promotion porte un identifiant FIXE
  // (`n_pa_<activité>_<compte>`) — la seconde promotion de la même personne est
  // une notification « déjà connue », et pourtant une vraie nouvelle.
  if ((notif.kind === "event_update" || notif.kind === "event_cancelled" || notif.kind === "event_accepted") &&
      notif.refId && typeof activiteNotifiee === "function") {
    // Une validation fait aussi ENTRER dans la discussion du groupe (sujet 134).
    activiteNotifiee(notif.refId, { entrerDiscussion: notif.kind === "event_accepted" });
  }
  // Une copie déjà là ne repasse pas — SAUF une ligne réécrite par la base (même
  // identifiant, non lue, plus récente : seconde annulation, seconde promotion,
  // sujet 142), qui est une nouvelle et remplace l'ancienne.
  const _copie = (state.notifications || []).find(n => n.id === notif.id);
  if (_copie && !(notif.unread && notif.createdAt > (_copie.createdAt || 0))) return;
  // ⚠️ `mergeSupaNotifs` attend la liste COMPLÈTE du serveur : elle REMPLACE les
  // notifications distantes par celles qu'on lui passe. Lui passer la seule
  // nouvelle vidait la cloche de toutes les autres jusqu'à la relecture
  // suivante (défaut préexistant, relevé par la relecture adversariale du
  // 2026-11-03). On lui rend donc la nouvelle PLUS celles qu'on tient déjà.
  const _dejaLa = (state.notifications || []).filter(n => n && n.fromSupabase && n.id !== notif.id);
  const _texteToast = _texteBrutNotif(_texteNotifListeAttente(notif));
  mergeSupaNotifs([notif].concat(_dejaLa));
  // Le toast ne montre que ce que la cloche a GARDÉ, et NON LU : `mergeSupaNotifs`
  // écarte un émetteur bloqué et repasse « lue » une notification déjà vue (mémoire
  // locale, cas d'une notif purgée du cache mais déjà consultée) — sauf rafraîchie.
  const _gardee = (state.notifications || []).find(n => n.id === notif.id);
  if (!_gardee || !_gardee.unread) return;
  if ((notif.kind === "event_update" || notif.kind === "event_cancelled" || notif.kind === "event_accepted") &&
      typeof signalerChangementSortie === "function") signalerChangementSortie();
  // Demande de participation : le texte serveur ne nomme personne — le toast
  // attend le nom (une lecture `profiles` au plus).
  if (notif.kind === "event_join") {
    _notifResoudreNoms([notif]).then(function () {
      const t = _texteBrutNotif(_notifTexteAfficheHtml(notif)) || "Nouvelle demande de participation";
      try { toast(t, "info", () => { markNotifRead(notif.id); openNotifTarget(notif); }); } catch(e) {}
    });
    return;
  }
  // Toast cliquable → emmène vers le contenu de la notif. `toast()` écrit en
  // `textContent` : on lui donne du texte brut, pas le texte neutralisé pour
  // le HTML de la cloche (il affichait « &lt;b&gt; » et « L&#39;équipe »).
  try { toast(_texteToast || "Nouvelle notification", "info", () => { markNotifRead(notif.id); openNotifTarget(notif); }); } catch(e) {}
}
window._rtNotificationRecue = _rtNotificationRecue;

// Le texte d'une notification pour un rendu `textContent` : balises retirées,
// entités décodées. ⚠️ JAMAIS par `innerHTML` d'un élément détaché : il charge
// les images et déclenche leurs `onerror` — le texte vient d'un autre compte.
function _texteBrutNotif(s) {
  return String(s == null ? "" : s)
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'").replace(/&amp;/g, "&")
    .trim();
}
window._texteBrutNotif = _texteBrutNotif;

// S'abonne UNE fois au topic privé de l'utilisateur (`user:<MY_UID>`).
// Idempotent. Les liaisons, la première selon le mode :
//   · `INSERT` — un MESSAGE, sauf en v2 (les messages y arrivent par
//     `conv:<id>`, les lire ici aussi les doublerait). Depuis le 2026-11-09, la
//     soupape v1 (`passio_realtime_v3="0"`) les lit ici aussi : le canal global
//     `postgres_changes` qui les lui apportait n'existe plus (« 📴 ») ;
//   · `conv_members:INSERT` — on m'ajoute à une conversation (tous modes) ;
//   · `notifications:INSERT` — une notification (tous modes) ;
//   · depuis le 2026-11-09 (contenu public hors de `postgres_changes`, voir
//     `_creerCanalFil`) : `conv_reads:UPSERT` — un autre membre a lu une de mes
//     conversations (le ✓✓) ; `post_comments:INSERT` et
//     `comment_interactions:INSERT|DELETE` — un commentaire ou une réaction sur
//     une de MES publications, que je la regarde ou non (la pastille et le
//     compte de la carte bougent comme avant). Le serveur ne les pousse qu'au
//     destinataire : le membre, l'auteur de la publication.
function _subscribeUserTopic() {
  if (typeof supa === "undefined" || !supa || !MY_UID || window._userTopicChan) return;
  if (window._rtRepos && window._rtRepos.endormi) return; // socket au repos : le réveil rejoint
  // Un visiteur n'a pas de topic à lui (la policy exige un compte) : même
  // autorité que `supaSubscribe`, jamais une copie de sa condition.
  if (typeof connexionTempsReelAutorisee === "function" && !connexionTempsReelAutorisee()) return;

  var ch = supa.channel("user:" + MY_UID, { config: { private: true } });
  if (window.PASSIO_REALTIME_V3 || !window.PASSIO_REALTIME_V2) {
    ch.on("broadcast", { event: "INSERT" }, function(msg) {
      var p = msg && msg.payload;
      // Le trigger des messages pose `table: "conv_messages"` : une autre table
      // sous ce nom n'est PAS un message (voir l'en-tête R25 ci-dessus).
      if (p && p.table && p.table !== "conv_messages") return;
      var r = p && (p.record || p.new || p);
      if (r && r !== p && p.tronque === true && r.tronque !== true) r = Object.assign({}, r, { tronque: true });
      if (r && r.conv_id) _handleIncomingConvMessage(r);
    });
  }
  ch.on("broadcast", { event: "conv_members:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    return _rtAjoutConversationRecu(p && p.record); // supabase-js ignore le retour ; un banc l'attend
  });
  ch.on("broadcast", { event: "notifications:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    _rtNotificationRecue(p && p.record);
  });
  // ⚠️ Des noms d'événement DISTINCTS de « INSERT », comme ceux de R25 : sous
  // ce nom, la liaison des messages prendrait la ligne pour un message.
  ch.on("broadcast", { event: "conv_reads:UPSERT" }, function(msg) {
    var p = msg && msg.payload;
    _rtLectureRecue(p && p.record);
  });
  ch.on("broadcast", { event: "post_comments:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    return _rtCommentaireRecu(p && p.record); // supabase-js ignore le retour ; un banc l'attend
  });
  ch.on("broadcast", { event: "comment_interactions:INSERT" }, function(msg) {
    var p = msg && msg.payload;
    _rtInteractionAjoutee(p && p.record);
  });
  ch.on("broadcast", { event: "comment_interactions:DELETE" }, function(msg) {
    var p = msg && msg.payload;
    _rtInteractionRetiree(p && p.record);
  });
  window._userTopicChan = ch.subscribe();
}
window._subscribeUserTopic = _subscribeUserTopic;
// ════════════════════════════════════════════════════════════════════════

function supaSubscribe() {
  // ⚠️ UN VISITEUR N'OUVRE AUCUNE CONNEXION TEMPS RÉEL (capacité, 2026-09-20).
  // `Realtime Concurrent Peak Connections` (500 sur le forfait Pro) compte des
  // CLIENTS, pas des canaux : les canaux d'un client partagent un seul
  // WebSocket. Or 97,9 % des sessions de production n'ont pas de compte.
  // ⚠️ Ce qu'un visiteur PERD : le direct d'une discussion ouverte (un sujet
  // `fil:<id>` exige un compte). Rien d'autre depuis le 2026-11-09 —
  // publications, profils et lives ne sont plus poussés à personne (« 📴 »,
  // plus bas), et le couplage `seulChemin` du filet (60 s tant que le fil est
  // à l'écran) vaut pour tous.
  // Mesure et détail du marché : `connexionTempsReelAutorisee` (app-02),
  // seule autorité de la connexion, et `filetEstLeSeulChemin` pour le filet.
  //
  // ⚠️ LE DRAPEAU SE POSE APRÈS LA GARDE, JAMAIS AVANT : `supaInit` est rappelé
  // par `onAuthStateChange`, donc un visiteur qui se connecte doit encore
  // pouvoir s'abonner. Posé plus haut, il condamnerait le compte qu'il vient de
  // créer à rester sans temps réel pour toute la session.
  if (typeof connexionTempsReelAutorisee === "function" && !connexionTempsReelAutorisee()) {
    // ⚠️ `diagLog` ne prend QU'UN argument (app-08) : un second part en silence.
    try { diagLog("rt_visiteur : connexion temps réel non ouverte (pas de compte)"); } catch (e) {}
    return;
  }
  // ⚠️ SOCKET AU REPOS (2026-09-21) : tant que le repos tient, PERSONNE ne
  // rejoint — pas même `supaInit` rappelé par `onAuthStateChange` sur un
  // TOKEN_REFRESHED (auth-js rafraîchit le jeton toutes les ~58 min onglet
  // visible, et le relaie aux autres onglets du compte). Sans cette garde, le
  // socket fermé à la 15ᵉ minute était rouvert à l'heure suivante et tenu
  // ensuite indéfiniment, `_rtRepos.endormi` restant vrai (contre-revue).
  // `_rtReveiller` remet `endormi = false` AVANT d'appeler ici : le réveil passe.
  if (window._rtRepos && window._rtRepos.endormi) {
    try { diagLog("rt_repos : abonnement différé au réveil"); } catch (e) {}
    return;
  }
  // Garde anti double-abonnement : supaInit peut être appelé par boot() ET par
  // onAuthStateChange — un seul jeu de canaux realtime doit exister.
  if (window._supaSubscribed) return;
  window._supaSubscribed = true;
  // ── Sonnerie d'appels entrants (WebRTC, canal broadcast `ring:<MY_UID>`) ──
  try { if (typeof _subscribeCallRing === "function") _subscribeCallRing(); } catch(e) {}
  // ── Push : (ré)enregistre l'abonnement de cet appareil si déjà autorisé,
  //    pour recevoir les appels même app fermée. UNE fois par session : un
  //    réveil de socket ne réécrit pas `push_subscriptions`. ──
  if (!window._pushAbonnementTente) {
    window._pushAbonnementTente = true;
    try { if (typeof ensureCallPushSubscription === "function") ensureCallPushSubscription(); } catch(e) {}
    // Pas encore autorisées ? La question se pose d'elle-même (js/app-08o-alertes-auto.js, 2026-12-28).
    try { if (window.PassioAlertes) PassioAlertes.demarrer(); } catch(e) {}
  }
  // ── Topic privé `user:<moi>` : DANS TOUS LES MODES depuis R25 (2026-11-03) ──
  // Il porte les ajouts à une conversation et les notifications, poussés par
  // le serveur ; les MESSAGES y sont lus hors v2 (design définitif : un canal
  // par utilisateur, aucune course — `_subscribeUserTopic`).
  // ⚠️ GARDÉ : `_supaSubscribed` est déjà posé — une exception ici, non
  // rattrapée, priverait la session de TOUT son temps réel (l'armement du
  // repos et les sujets des discussions, plus bas, ne seraient jamais posés).
  try { _subscribeUserTopic(); }
  catch (e) { try { diagLog("rt_user_topic : " + (e && e.message)); } catch (_e) {} }
  if (!window.PASSIO_REALTIME_V3 && window.PASSIO_REALTIME_V2) {
    // v2 (expérimental) : un canal PRIVÉ par conversation (course sur conv créée
    // en session — voir SCALE_RUNBOOK). Nécessite migration_realtime_authorization.
    (getConversations() || []).forEach(function(c) { if (c && c.id) _subscribePrivateConv(c.id); });
  }

  // ── PLUS AUCUN canal `postgres_changes` (2026-11-09, « 📴 ») ──
  // Le canal `realtime:db` portait toutes les liaisons `postgres_changes` de la
  // session (consolidées le 2026-07-15). La migration
  // `migration_realtime_public_hors_cdc_2026-11-09.sql` a VIDÉ la publication
  // `supabase_realtime` : une liaison n'y recevrait plus rien, et le serveur
  // réessaierait sa création toutes les 5 à 10 s, canal ouvert. Au repos un
  // COMPTE n'a donc plus que 2 canaux : `user:<uid>` (messages, ajouts à une
  // conversation, notifications, accusés de lecture, commentaires et réactions
  // de MES publications) et `ring:<uid>` (appels) ; plus un sujet `fil:<id>`
  // par discussion À L'ÉCRAN. ⚠️ Un visiteur n'en ouvre aucun (garde en tête
  // de fonction). Ne JAMAIS rajouter de liaison `postgres_changes` : il
  // faudrait republier sa table, et rallumer pour tous le relevé du WAL
  // (`npm run audit:realtime` refuse la liaison tant que la table n'est pas
  // inscrite comme publiée).
  try { _rtReposArmer(); } catch (e) {}
  // Une discussion déjà à l'écran (ouverte avant le socket, ou au réveil)
  // rejoint son sujet `fil:<id>` maintenant.
  try { _filsRtReconcilier(); } catch (e) {}
}

// ═══ SOCKET AU REPOS (2026-09-21) — câblage de `socketTempsReelAuRepos` (app-02) ═══
// Tant que la politique dit « au repos », le client ne tient AUCUN canal et
// ferme son WebSocket : il ne compte plus dans « Realtime Concurrent Peak
// Connections ». Au réveil, `supaSubscribe` rejoint les mêmes canaux (sa garde
// `_supaSubscribed` est relâchée ici), la conversation ouverte reprend son
// canal de frappe, et TOUT ce qui a pu arriver pendant le repos est relu :
// conversations (pastilles), conversation ouverte, notifications, lives, fil.
// ⚠️ On ne dort jamais pendant un appel ou un live (`window._call`,
// `_vliveHost/_vliveView`) : leurs canaux vivent sur le même socket.
// ⚠️ Un visiteur n'est pas concerné : il n'a aucun socket (garde de
// `supaSubscribe`), donc rien à endormir — et `_rtReveiller` repasse par la
// même garde.
const REPOS_RT_TICK_MS = 30000;
window._rtRepos = { endormi: false, masqueeDepuis: 0, dernierGeste: 0, endormiDepuis: 0, raison: null, cycles: 0, reveils: 0, timer: null, arme: false };
function _rtReposEtat() {
  const now = Date.now(), r = window._rtRepos;
  // Délestage (2026-10-11, js/reglages-distants.js) : sous charge, le socket
  // s'endort 2 ou 4 fois plus tôt — c'est le mur des 500 connexions qu'on
  // éloigne. On ÉTIRE les durées écoulées plutôt que de toucher aux seuils de
  // `socketTempsReelAuRepos`, qui reste pure ; jamais pendant un appel ou un
  // live (la politique les exclut avant de regarder une durée).
  const f = typeof delestageFacteur === "function" ? delestageFacteur() : 1;
  return {
    visible: !document.hidden,
    masqueeDepuisMs: document.hidden && r.masqueeDepuis ? (now - r.masqueeDepuis) * f : 0,
    inactifDepuisMs: r.dernierGeste ? (now - r.dernierGeste) * f : 0,
    conversationOuverte: !!window._openedConvId,
    appelEnCours: !!(window._call || window._callIncoming),
    liveEnCours: !!(window._vliveHost || window._vliveView),
  };
}
function _rtReposArmer() {
  const r = window._rtRepos;
  if (r.arme) return;
  r.arme = true;
  r.dernierGeste = Date.now();
  r.masqueeDepuis = document.hidden ? Date.now() : 0;
  // ⚠️ LE GESTE VIENT DU DÉTECTEUR UNIQUE (`surGesteOnglet`, app-02, 2026-11-23),
  // le même qui tait les filets : deux listes d'événements finiraient par
  // diverger. Seul un geste PHYSIQUE réveille ici ; le retour au premier plan
  // garde son propre gestionnaire ci-dessous (raison « retour », qui ne relance
  // pas le fil et les lives — leurs gestionnaires `visibilitychange` le font).
  const geste = function (raison) {
    r.dernierGeste = Date.now();
    if (raison !== "geste") return;
    if (r.endormi && !document.hidden) _rtReveiller("geste");
  };
  if (typeof surGesteOnglet === "function") surGesteOnglet(geste);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { r.masqueeDepuis = Date.now(); return; }
    r.masqueeDepuis = 0; r.dernierGeste = Date.now();
    if (r.endormi) _rtReveiller("retour");
  });
  window.addEventListener("pageshow", function () { if (!document.hidden && r.endormi) _rtReveiller("pageshow"); });
  window.addEventListener("online", function () { if (!document.hidden && r.endormi) _rtReveiller("online"); });
  r.timer = setInterval(_rtReposTick, REPOS_RT_TICK_MS);
}
function _rtReposTick() {
  const r = window._rtRepos;
  r.cycles++;
  if (r.endormi || !window._supaSubscribed) return;
  if (typeof socketTempsReelAuRepos !== "function") return;
  const etat = _rtReposEtat();
  if (!socketTempsReelAuRepos(etat)) return;
  _rtEndormir(etat.masqueeDepuisMs >= (typeof REPOS_TEMPS_REEL_MASQUE_MS === "number" ? REPOS_TEMPS_REEL_MASQUE_MS : Infinity) ? "masque" : "inactif");
}
function _rtEndormir(raison) {
  const r = window._rtRepos;
  if (r.endormi || typeof supa === "undefined" || !supa) return;
  if (window._call || window._callIncoming || window._vliveHost || window._vliveView) return; // jamais pendant un appel (même sonnant) ou un live
  r.endormi = true; r.endormiDepuis = Date.now(); r.raison = raison;
  // Les canaux d'abord, le socket ensuite ; tous les porteurs sont relâchés
  // pour que le réveil les recrée (leurs gardes d'idempotence lisent ces
  // variables). `removeAllChannels` couvre aussi un canal qu'on ne nommerait pas.
  try { if (typeof _typingChannel !== "undefined") _typingChannel = null; } catch (e) {}
  window._privateConvChans = {};
  window._userTopicChan = null;
  window._callRingChan = null;
  window._supaSubscribed = false;
  // Les sujets des discussions AVANT `removeAllChannels` : leurs canaux se
  // ferment à sa suite, et une fermeture ne doit pas passer pour une panne.
  try { _filsRtOublier(); } catch (e) {}
  // ⚠️ LE SOCKET D'ABORD, LES CANAUX ENSUITE (2026-11-09, lu dans le SDK
  // 2.116) : un départ de canal ne se résout tout de suite que si le socket ne
  // peut plus pousser (`leave` → `canPush()` faux → « ok »). Dans l'ordre
  // inverse, chaque départ attendait sa réponse — perdue, le socket étant coupé
  // juste après — jusqu'au délai de 10 s ; pendant ce temps le canal restait
  // dans `getChannels()` (et `supa.channel(sujet)` rendait cette instance
  // mourante à un réveil), puis `removeAllChannels` finissait par un
  // `disconnect()` qui coupait le socket ROUVERT par un réveil survenu entre-temps.
  try { if (supa.realtime && typeof supa.realtime.disconnect === "function") supa.realtime.disconnect(); } catch (e) {}
  try { Promise.resolve(supa.removeAllChannels()).catch(function () {}); } catch (e) {}
  try { diagLog("rt_repos : socket fermé (" + raison + ")"); } catch (e) {}
}
function _rtReveiller(raison) {
  const r = window._rtRepos;
  if (!r.endormi) return;
  r.endormi = false; r.reveils++;
  const dureeMs = r.endormiDepuis ? Date.now() - r.endormiDepuis : 0;
  r.dernierGeste = Date.now();
  try { supaSubscribe(); } catch (e) { try { diagLog("rt_reveil : " + (e && e.message)); } catch (_e) {} }
  try { if (window._openedConvId && typeof _subscribeTyping === "function") _subscribeTyping(window._openedConvId); } catch (e) {}
  // Une mesure par repos : durée et raison, jamais d'identifiant.
  try { if (window.tel && tel.action) tel.action("rt_repos", { raison: r.raison || "?", reveil: raison, duree_ms: dureeMs }); } catch (e) {}
  try { diagLog("rt_reveil : socket rouvert (" + raison + ", repos " + Math.round(dureeMs / 1000) + " s)"); } catch (e) {}
  _rtRattraper(raison);
}
// Ce qui a pu arriver pendant le repos : on le RELIT, on ne le devine pas.
// `postgres_changes` ne rejoue rien. Le fil est déjà réveillé par le
// gestionnaire `visibilitychange` d'app-08 quand le repos venait du masquage ;
// on ne le réveille ici que pour les autres retours (geste, réseau).
function _rtRattraper(raison) {
  if (window._rechargementImminent === true) return;
  const retourVisible = raison === "retour" || raison === "pageshow";
  try { if (!retourVisible && typeof feedFiletReveiller === "function") feedFiletReveiller(true); } catch (e) {}
  // La liste PUIS la conversation ouverte, jamais en parallèle : la liste
  // relit trois requêtes, la conversation une seule — dans l'ordre inverse la
  // liste atterrissait après et remplaçait l'objet fusionné (contre-revue).
  // Et la liste FUSIONNE (`{ fusion: true }`) : elle ne remplace pas ce que
  // l'écran tient (messages, brouillon, statuts d'envoi, accusés).
  (async function () {
    try { if (typeof _rafraichirConversationsServeur === "function") await _rafraichirConversationsServeur({ fusion: true }); } catch (e) {}
    try { if (typeof _rattraperConversationOuverte === "function") await _rattraperConversationOuverte(); } catch (e) {}
  })();
  try { if (typeof supaLoadNotifications === "function") supaLoadNotifications().then(function (ns) { if (ns && ns.length && typeof mergeSupaNotifs === "function") mergeSupaNotifs(ns); }).catch(function () {}); } catch (e) {}
  // Les lives sont déjà relus par le `visibilitychange` d'app-05 au retour.
  try { if (!retourVisible && typeof supaRefreshVideoLives === "function") supaRefreshVideoLives(); } catch (e) {}
  // Les discussions À L'ÉCRAN — fiche d'activité, mais aussi la modale, la
  // feuille et le détail d'une publication (2026-11-09 : avant, seule la fiche
  // d'activité était rattrapée) — se relisent, épingle comprise : le canal
  // l'aurait fait. Le sujet `fil:` rejoint par `supaSubscribe` ne refait pas
  // cette lecture (elle finit après lui).
  try { _filsAffichesMaintenant().filter(_filEstReel).forEach(function (f) { Promise.resolve(_filRelire(f, { epingle: true })).catch(function () {}); }); } catch (e) {}
}
window._rtEndormir = _rtEndormir;
window._rtReveiller = _rtReveiller;
window._rtReposTick = _rtReposTick;
// ⚠️ `realtime:db`, le canal `postgres_changes` de la session (privé depuis le
// 2026-09-11), n'existe plus depuis le 2026-11-09 (« 📴 », plus bas). Sa policy
// (`realtime.topic() = 'realtime:db'`) reste en base : `scripts/controle-realtime.mjs`
// s'en sert de TÉMOIN — un canal privé, sans aucune liaison, qui doit s'ouvrir.
// ══════════════════════════════════════════════════════════════════════════
// ⑦ UN ÉVÉNEMENT REÇU NE DOIT PAS DÉCLENCHER UNE REQUÊTE (2026-09-20)
// ──────────────────────────────────────────────────────────────────────────
// Les gestionnaires `posts` et `post_comments` de ce canal faisaient un
// `supa.from("profiles").select(...)` À CHAQUE ÉVÉNEMENT REÇU. Or l'événement
// est poussé à tous ceux que la RLS laisse passer : une seule publication
// coûtait donc une requête PAR personne en ligne. C'est du
// O(écritures × connectés) — la forme quadratique, celle qui décide si 2 000
// connectés tiennent, et elle ne se voit pas parce que chaque requête prise
// isolément est minuscule.
//
// ⚠️ MAIS CE N'EST **PAS** L'ORIGINE DES 18 964 110 BALAYAGES DE `profiles`,
// et la première rédaction de ce commentaire l'affirmait — relevé par
// `audit-passio`, vérifié ensuite dans le schéma de production. Deux faits le
// démentent : ① sur une table de neuf lignes PostgreSQL balaie pour TOUTE
// requête, donc ce compteur totalise toutes les lectures de `profiles`, quelle
// qu'en soit l'origine ; ② la policy SELECT de `posts` porte
// `NOT EXISTS (SELECT 1 FROM profiles pr WHERE pr.id = posts.author_id AND
// pr.is_private = true)`, donc **un balayage par ligne évaluée** — et
// `startFeedRefreshLoop` rejoue `supaLoadPosts()` toutes les 60 s chez chaque
// client visible, soit ~86 400 balayages par jour et par onglet ouvert. Le
// producteur dominant est là, pas ici. **Attribuer un gros chiffre au défaut
// qu'on vient de corriger fait croire à la session suivante que le poste est
// réglé** — c'est la faute « une fiche qui décrit un défaut déjà refermé coûte
// autant qu'une fiche qui en tait un », en version inverse.
//
// Le correctif reste juste pour sa propre raison : le coût en O(connectés) est
// réel, il grandit avec le succès, et le cache était déjà là.
//
// ⚠️ LE CACHE EXISTE DEPUIS TOUJOURS ET PERSONNE NE LE CONSULTAIT ICI.
// `cacheRemoteProfile` écrit dans `state.seed.users`, `userById` le lit, et
// c'est déjà cette source que le fil, les commentaires et la messagerie
// peignent partout ailleurs. La requête réseau était l'exception, pas la règle
// — on ne « met pas en cache », on cesse de contourner le cache.
//
// ⚠️ ET ON NE CRÉE PAS UNE TROISIÈME AUTORITÉ DE CACHE. `_fetchProfile`
// (app-04) fait déjà « un profil sans réseau », avec son propre `Map`, et il
// LIT `{ error }` — il refuse de mettre en cache un repli anonyme obtenu sur
// une coupure, défaut qu'il a déjà payé. On délègue donc au lieu de recopier :
// deux caches de profil finiraient par diverger sur celui qu'on oublie, et la
// messagerie repaierait la requête pour la même personne. Repli sur la requête
// directe seulement si app-04 n'est pas chargé.
//
// ⚠️ LA FRAÎCHEUR D'UN PROFIL VIENT DES LECTURES DEPUIS LE 2026-11-09 : la
// liaison `profiles` UPDATE, qui poussait chaque changement de profil à TOUS
// les connectés, est retirée (`postgres_changes` hors du contenu public). Un
// renommage ou une nouvelle photo se voit à la prochaine résolution
// (`_resolveProfilesByIds` redemande un profil de plus de 2 min) ou au
// prochain démarrage — `state.seed` n'étant pas persisté (`_leanState`).
//
// ⚠️ ON NE PEUT PAS CONFONDRE AVEC UN COMPTE DE DÉMONSTRATION : les comptes
// fabriqués par `buildSeed` vivent dans le même tableau (piège déjà payé par
// `_estConvDemo` le 2026-09-15) mais sont tous en `u_<slug>`, alors que
// l'identifiant vient ici d'une ligne Supabase. Et la branche « moi » de
// `userById` est inatteignable : le gestionnaire sort sur
// `r.author_id === MY_UID` AVANT d'appeler (`_rtCommentaireRecu` ; celui des
// publications est parti le 2026-11-09).
//
// Rend une promesse dans les DEUX cas, pour que l'appelant ne change pas de
// forme selon qu'il a touché le réseau ou non.
function _profilAuteur(uid) {
  try {
    if (!uid) return Promise.resolve(null);
    const cache = (typeof userById === "function") ? userById(uid) : null;
    if (cache && cache.name) {
      return Promise.resolve({ username: cache.name, emoji: cache.profileEmoji, color: cache.avatar });
    }
  } catch (e) { try { diagLog("profil_auteur_cache", e && e.message); } catch (_e) {} }
  // Manque au cache : une seule autorité réseau, celle d'app-04, et on INSCRIT
  // le résultat dans `state.seed.users` — sinon la publication suivante du même
  // auteur repaierait la requête, chez tout le monde.
  if (typeof _fetchProfile === "function") {
    return _fetchProfile(uid).then(function (p) {
      if (!p) return null;
      try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: uid, username: p.username, emoji: p.emoji, color: p.color, avatar_url: p.photoUrl }); } catch (e) {}
      return p;
    }).catch(function (e) { try { diagLog("profil_auteur_fetch", e && e.message); } catch (_e) {} return null; });
  }
  return supa.from("profiles").select("id,username,emoji,color,avatar_url").eq("id", uid).maybeSingle()
    .then(function (r) {
      if (r && r.error) { try { diagLog("profil_auteur_rls", r.error.message); } catch (_e) {} return null; }
      const p = r && r.data;
      if (!p) return null;
      try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile(p); } catch (e) {}
      return p;
    })
    .catch(function (e) { try { diagLog("profil_auteur_reseau", e && e.message); } catch (_e) {} return null; });
}

// ════════════════════════════════════════════════════════════════════════
// 📴 LE CONTENU PUBLIC HORS DE `postgres_changes` (2026-11-09)
// ────────────────────────────────────────────────────────────────────────
// Mesuré en production le 2026-11-09 (canal ①, `pg_stat_statements`) : la
// boucle `realtime.list_changes` — le relevé du WAL que le serveur Realtime
// refait toutes les 100 ms dès qu'UN client tient une liaison
// `postgres_changes` — pesait 60 % du temps de calcul cumulé de la base
// (7,5 M d'appels, 7 ms chacun) alors qu'un seul compte avait été actif dans
// la semaine. Et chaque changement d'une table publiée coûtait en plus un tour
// de `realtime.apply_rls` PAR ABONNÉ : O(changements × connectés), la forme
// qui borne le nombre de connectés.
//
// Ce qui le remplace, et le coût suit alors ceux qui REGARDENT :
//   · une discussion À L'ÉCRAN (modale, feuille, détail d'une publication,
//     fiche d'une activité) écoute son sujet privé `fil:<id>` ; le serveur y
//     pousse par déclencheur chaque commentaire et chaque interaction (ajout
//     ET retrait, la ligne entière). La policy du sujet ne l'ouvre qu'à qui
//     peut lire la discussion (`fil_temps_reel_visible`) ;
//   · l'AUTEUR d'une publication reçoit les mêmes lignes sur `user:<lui>` :
//     la pastille et le compte de SES cartes bougent sans qu'il ouvre rien ;
//   · un accusé de lecture part aux AUTRES membres, sur `user:<membre>` ;
//   · publications, profils et lives ne sont plus poussés à personne : les
//     filets les relisent, bornés à ce qui est à l'écran.
//
// ⚠️ LA SÉQUENCE, POUR L'HISTOIRE : un premier client a tourné AVANT la
// migration (`migrations/migration_realtime_public_hors_cdc_2026-11-09.sql`)
// comme après — cinq liaisons de TRANSITION sur `realtime:db`, rendues au
// premier refus du serveur. La migration a vidé la publication ; ce client-ci
// n'a plus que les sujets privés. Une même ligne peut toujours arriver par
// deux sujets (`fil:` et `user:`) : les gestionnaires restent idempotents.
// Fiche : `docs/journal/capacite-perf-realtime.md`, « 📴 ».
// ════════════════════════════════════════════════════════════════════════

// Une même ligne peut arriver par deux chemins (le sujet de la discussion ET
// celui de l'auteur, qui la regarde) : elle n'est traitée qu'une fois. Borné
// en nombre et en âge, comme les pierres tombales de R37.
const RT_VUS_MAX = 500;
const RT_VUS_TTL_MS = 120000;
const _rtVus = new Map();
function _rtDejaTraite(cle) {
  if (!cle) return false;
  var maintenant = Date.now();
  var t = _rtVus.get(cle);
  if (t != null && maintenant - t < RT_VUS_TTL_MS) return true;
  _rtVus.delete(cle);
  _rtVus.set(cle, maintenant);
  for (var it = _rtVus.entries(), e = it.next(); !e.done; e = it.next()) {
    if (_rtVus.size <= RT_VUS_MAX && maintenant - e.value[1] < RT_VUS_TTL_MS) break;
    _rtVus.delete(e.value[0]);
  }
  return false;
}

// Un autre membre a lu une conversation : le ✓✓ de mes messages.
// `r` = la ligne `conv_reads` (conv_id, user_id, last_read_at).
function _rtLectureRecue(r) {
  try {
    // RV-31 : sans compte ni conversation, ce n'est pas un accusé de lecture
    // (la charge d'un DELETE est vide, et `undefined === undefined`…).
    if (!r || !r.conv_id || !r.user_id || r.user_id === MY_UID) return;
    if (_rtDejaTraite("lu:" + r.conv_id + ":" + r.user_id + ":" + r.last_read_at)) return;
    // L'identifiant EXACT d'abord ; « le DM de cette personne » seulement à
    // défaut (entrée locale dont l'id diffère du serveur). Un seul `find` aux
    // deux critères rendait le DM de B dans le panneau d'un GROUPE ouvert où B
    // venait de lire, si le DM précédait le groupe dans la liste (contre-revue
    // du 2026-10-19).
    var _cs = getConversations();
    var c = _cs.find(function(x){ return x.id === r.conv_id; }) || _cs.find(function(x){ return !x.isGroup && x.userId === r.user_id; });
    if (!c) return;
    var t = supaTs(r.last_read_at);
    if (t > (c._otherReadAt || 0)) {
      c._otherReadAt = t; c._otherRead = true;
      if (window._openedConvId === c.id || window._openedConvId === r.conv_id) {
        // Un accusé de lecture ne ramène pas en bas quelqu'un qui relit l'historique.
        try { var fp = document.getElementById("conv-fullpage"); _rerendreFilSansArracher(c, fp ? fp.getAttribute("data-display-name") : (c.userName||"")); } catch(e) {}
      }
    }
  } catch (e) { try { diagLog("rt_lecture : " + (e && e.message)); } catch (_e) {} }
}
window._rtLectureRecue = _rtLectureRecue;

// Une interaction (like, réponse, emoji, GIF, épingle) ajoutée.
function _rtInteractionAjoutee(r) {
  try {
    if (!r || !r.comment_id) return;
    if (r.id && _rtDejaTraite("ci+:" + r.id)) return;
    try { if (r.user_id !== MY_UID) tel && tel.recv("cint", { commentId: r.comment_id }); } catch(e) {}
    if (typeof _applyCommentInteractionEvent === "function") _applyCommentInteractionEvent(r, "add");
  } catch (e) { try { diagLog("rt_ci_ajout : " + (e && e.message)); } catch (_e) {} }
}
window._rtInteractionAjoutee = _rtInteractionAjoutee;

// Une interaction retirée : par un sujet privé, la ligne ENTIÈRE. Le chemin
// `{ id }` seul (l'ancienne charge `postgres_changes`, R37) reste lisible :
// `_commentInteractionRetiree` (app-04) retrouve alors la ligne dans l'index.
function _rtInteractionRetiree(old) {
  try {
    if (old && old.id && _rtDejaTraite("ci-:" + old.id)) return;
    if (typeof _commentInteractionRetiree === "function") _commentInteractionRetiree(old);
  } catch (e) { try { diagLog("rt_ci_delete : " + (e && e.message)); } catch (_e) {} }
}
window._rtInteractionRetiree = _rtInteractionRetiree;

// Un commentaire de publication. Rend une promesse (un banc l'attend).
async function _rtCommentaireRecu(r) {
  if (!r || !r.post_id) return;
  if (r.id && _rtDejaTraite("pc:" + r.id)) return;
  try { feedFiletReveiller(); } catch (e) {}
  if (r.author_id === MY_UID) return;
  try { tel && tel.recv("comment", { postId: r.post_id, commentId: r.id }); } catch(e) {}
  try {
    const post = findPostAnywhere(r.post_id);
    if (post) {
      const prof = await _profilAuteur(r.author_id);
      if (!post.comments) post.comments = [];
      const dejaLa = post.comments.find(c => c.id === r.id);
      // L'épinglé lu à part (RV-38) qu'on reçoit en direct est un commentaire
      // comme les autres : il ne quittera pas la liste avec l'épingle.
      if (dejaLa && dejaLa._epingleGarde) { delete dejaLa._epingleGarde; delete dejaLa._aVerifier; }
      if (!dejaLa) {
        post.comments.unshift({ id: r.id, authorId: r.author_id, authorName: prof?.username || "Passionne", authorEmoji: prof?.emoji || "✨", text: r.content || "", content: r.content || "", createdAt: supaTs(r.created_at), fromSupabase: true });
        // Le compte exact du fil (`commentsTotal`) est celui du dernier
        // chargement : ce commentaire est en base, il compte désormais.
        if (Number.isSafeInteger(post.commentsTotal)) post.commentsTotal++;
      }
      try { scheduleFeedRender(); } catch(e) {}
      // Si la modale commentaires de ce post est ouverte → l'actualiser en direct.
      try {
        if (window._openCommentsPostId === r.post_id && document.getElementById("commentsBox") && typeof _renderCommentsList === "function") {
          document.getElementById("commentsBox").innerHTML = _renderCommentsList(post.comments, r.post_id);
          if (typeof _lierGestesCommentaires === "function") _lierGestesCommentaires(document.getElementById("commentsBox"));
        }
      } catch(e) {}
      // Page détail (#postDetailComments) + autres surfaces via le refresh unifié.
      try { if (typeof _refreshCommentThreadUI === "function") _refreshCommentThreadUI(r.post_id); } catch(e) {}
      try { if (typeof _patchPostCommentCount === "function") _patchPostCommentCount(r.post_id); } catch(e) {}
    }
  } catch(e) { try { diagLog("rt_commentaire : " + (e && e.message)); } catch (_e) {} }
}
window._rtCommentaireRecu = _rtCommentaireRecu;

// Un commentaire d'activité : si sa discussion est À L'ÉCRAN (la fiche ou la
// feuille ouverte depuis une carte), on la recharge. Léger : 1 lecture ciblée,
// chez ceux-là seulement.
function _rtCommentaireActiviteRecu(r) {
  try {
    if (!r || !r.event_id || r.author_id === MY_UID) return;
    if (r.id && _rtDejaTraite("ec:" + r.id)) return;
    if (typeof _loadEventComments !== "function") return;
    const affichee = typeof _discussionAffichee === "function"
      ? _discussionAffichee(r.event_id)
      : (window._openEventDetailId === r.event_id && !!document.getElementById("eventCommentsList"));
    if (!affichee) return;
    // Sans relire l'épingle quand elle est CONNUE : le direct la tient (RV-38)
    // — sinon chaque commentaire reçu coûtait une lecture à chaque spectateur.
    // Inconnue (la lecture d'ouverture a échoué), elle se relit.
    const connue = typeof _epingleConnue === "function" && _epingleConnue(r.event_id);
    _loadEventComments(r.event_id, connue ? { epingle: false } : undefined);
  } catch (e) { try { diagLog("rt_commentaire_activite : " + (e && e.message)); } catch (_e) {} }
}
window._rtCommentaireActiviteRecu = _rtCommentaireActiviteRecu;

// ── LES SUJETS DES DISCUSSIONS À L'ÉCRAN (`fil:<id>`) ─────────────────────
// Un sujet par discussion affichée, rejoint à l'ouverture, LÂCHÉ 20 s après la
// fermeture : c'est la fraîcheur du cache d'ouverture (`openComments`,
// `_cmtThreadLoadedAt`) — rouvrir dans les 20 s reste instantané ET juste,
// puisque le sujet a continué d'écouter.
// ⚠️ UN REFUS DE POLICY N'EST PAS UNE PANNE : le serveur ne refuse que ce que
// je ne peux pas lire (`fil_temps_reel_visible` : une publication que
// `post_is_visible` me cache, un fil qui n'existe pas) — rien à rattraper.
// (Avant la migration, il refusait tout `fil:` et les liaisons de transition
// de `realtime:db` livraient ; un retour arrière de la migration se fait donc
// AVEC celui du client, voir l'en-tête de la migration.)
// Une PANNE (délai dépassé, canal fermé sous nos pieds) fait relire la
// discussion à cadence adaptative (`discussionRelectureProchainPas`, app-02)
// jusqu'au retour du sujet : « en quelques secondes », même sans direct.
// ⚠️ Un visiteur n'en ouvre aucun (même autorité que `supaSubscribe`), ni un
// compte dont le socket dort (le réveil rejoint et rattrape).
const FIL_RT_GRACE_MS = 20000;
const FIL_RT_VEILLE_MS = 3000;
const FIL_RT_MAX = 4;
const FIL_RT_RATTRAPAGE_MS = 1500;
const FIL_RT_ADHESION_MAX_MS = 15000;
window._filsRt = new Map();   // fil → { chan, etat, depuis, lacherA, relecture }
var _filsRtVeilleMinuteur = null;
var _filsRtRelectures = {};   // fil → la relecture EN VOL (une seule à la fois)

function _creerCanalFil(fil, prive) {
  var ch = supa.channel("fil:" + fil, { config: { private: prive } });
  // ⚠️ LA CHARGE EST LIÉE AU SUJET : une ligne d'un AUTRE fil n'est pas
  // appliquée ici. Aucune policy ne laisse un client émettre sur `fil:` — ce
  // qui y arrive vient du serveur —, mais un canal est un transport, jamais
  // une frontière.
  var duFil = function (rec, cle) { return !!(rec && String(rec[cle]) === String(fil)); };
  ch.on("broadcast", { event: "post_comments:INSERT" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "post_id")) return _rtCommentaireRecu(rec);
  });
  ch.on("broadcast", { event: "comment_interactions:INSERT" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "post_id")) _rtInteractionAjoutee(rec);
  });
  ch.on("broadcast", { event: "comment_interactions:DELETE" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "post_id")) _rtInteractionRetiree(rec);
  });
  ch.on("broadcast", { event: "event_comments:INSERT" }, function (msg) {
    var rec = msg && msg.payload && msg.payload.record;
    if (duFil(rec, "event_id")) _rtCommentaireActiviteRecu(rec);
  });
  return ch;
}
window._creerCanalFil = _creerCanalFil;

// Le socket est-il là pour écouter ? Même autorité que `supaSubscribe`.
function _filsRtPossible() {
  try {
    if (typeof supa === "undefined" || !supa || window._supaReal !== true) return false;
    if (!window._supaSubscribed || (window._rtRepos && window._rtRepos.endormi)) return false;
    return typeof connexionTempsReelAutorisee !== "function" || connexionTempsReelAutorisee();
  } catch (e) { return false; }
}
// Les discussions À L'ÉCRAN — `_discussionAffichee` (app-04) est l'autorité :
// ni `_openCommentsPostId` ni les conteneurs ne le disent seuls. Plus le
// panneau de commentaires des Bobines (app-05), que `_discussionAffichee`
// ignore à dessein (elle sert aussi à l'épingle, que ce panneau n'affiche pas).
function _filsAffichesMaintenant() {
  var out = [];
  try {
    if (typeof _discussionAffichee !== "function") return out;
    var candidats = [window._openCommentsPostId, window._openEventDetailId];
    ["cmtThreadList", "postDetailComments"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) candidats.push(el.getAttribute("data-thread"));
    });
    candidats.forEach(function (f) { if (f && out.indexOf(f) < 0 && _discussionAffichee(f)) out.push(f); });
    var bobine = window.currentReelCommentPostId;
    var panneau = document.getElementById("reelCommentsPanel");
    if (bobine && out.indexOf(bobine) < 0 && panneau && panneau.classList.contains("open")) out.push(bobine);
  } catch (e) { try { diagLog("fil_rt_affiches : " + (e && e.message)); } catch (_e) {} }
  return out;
}
// Un fil qui peut avoir des lignes en base : une publication qui n'est pas un
// exemple, une activité qui n'en est pas une. Les exemples n'ont rien à écouter.
// ⚠️ PAS `fromSupabase` POUR UNE ACTIVITÉ : celle que je viens de créer vit dans
// `state.userEvents` sans ce drapeau jusqu'à la relecture suivante (même piège
// que `_ciEstExemple` pour mes publications). Une activité d'EXEMPLE se reconnaît
// à sa forme, `e<n>` — celle d'`est_identifiant_exemple` côté serveur.
function _filEstReel(fil) {
  try {
    var p = typeof findPostAnywhere === "function" ? findPostAnywhere(fil) : null;
    if (p) return typeof _ciEstExemple === "function" ? !_ciEstExemple(p) : !!p.fromSupabase;
    var ev = typeof allEvents === "function" ? (allEvents() || []).find(function (e) { return e && e.id === fil; }) : null;
    return !!ev && !/^e[0-9]+$/.test(String(fil));
  } catch (e) { return false; }
}
// L'instant de la dernière lecture COMPLÈTE d'une discussion (publication ou activité).
function _filLuA(fil) {
  var a = (window._cmtThreadLoadedAt || {})[fil] || 0;
  var b = (window._eventCommentsLuA || {})[fil] || 0;
  return Math.max(a, b);
}
// La signature de ce que la discussion montre : ce qui changerait l'écran.
function _filSignature(fil) {
  try {
    var t = typeof _findCommentThread === "function" ? _findCommentThread(fil) : null;
    if (!t) return "";
    return (t.comments || []).map(function (c) {
      return c.id + ":" + (c.likes || 0) + ":" + ((c.replies || []).length);
    }).join("|");
  } catch (e) { return "err" + Date.now(); }
}
// Relit UNE discussion (une seule lecture en vol par fil). `opts.epingle` :
// relire aussi l'épingle (le réveil du socket ; la relecture de repli ne le
// fait pas, le direct ou la réouverture la tiennent).
function _filRelire(fil, opts) {
  if (_filsRtRelectures[fil]) return _filsRtRelectures[fil];
  // ⚠️ JAMAIS UN EXEMPLE : sa discussion n'a aucune ligne en base, et une page
  // serveur vide remplacerait ses commentaires de démonstration.
  if (!_filEstReel(fil)) return Promise.resolve();
  var avecEpingle = !!(opts && opts.epingle);
  var p = (async function () {
    try {
      var t = typeof _findCommentThread === "function" ? _findCommentThread(fil) : null;
      if (!t) return;
      if (t.kind === "event") {
        // `false` : la lecture a échoué, la liste affichée est gardée telle quelle
        // — et une panne n'est pas un calme : on la fait remonter à la cadence.
        if (typeof _loadEventComments === "function"
            && (await _loadEventComments(fil, avecEpingle ? undefined : { epingle: false })) === false) {
          throw new Error("commentaires d'activite illisibles");
        }
      } else if (typeof _relireDiscussionPublication === "function") {
        await _relireDiscussionPublication(fil, avecEpingle ? undefined : { epingle: false });
      }
    } finally { delete _filsRtRelectures[fil]; }
  })();
  _filsRtRelectures[fil] = p;
  return p;
}
window._filRelire = _filRelire;
function _filRelectureArreter(e) {
  if (e && e.relecture) { clearTimeout(e.relecture.minuteur); e.relecture = null; }
}
// Le repli d'un sujet EN PANNE : relire la discussion, vite tant qu'elle
// bouge, de moins en moins sinon. Jamais depuis une page masquée.
function _filRelectureArmer(fil) {
  var e = window._filsRt.get(fil);
  if (!e || e.relecture) return;
  // ⚠️ UNE CHAÎNE PAR ARMEMENT : chaque tour vérifie que SA relecture est encore
  // celle de l'entrée. Arrêtée puis réarmée pendant une lecture en vol, l'ancienne
  // chaîne se serait réarmée à côté de la nouvelle (deux minuteurs, deux lectures).
  var rel = e.relecture = { pas: discussionRelectureProchainPas(0, true), minuteur: null, sig: _filSignature(fil) };
  var vivante = function () { return window._filsRt.get(fil) === e && e.relecture === rel && e.etat !== "suivi"; };
  var tour = function () {
    if (!vivante()) return;
    var rearmer = function (vivant) {
      if (!vivante()) return;
      rel.pas = discussionRelectureProchainPas(rel.pas, vivant);
      rel.minuteur = setTimeout(tour, delaiDeleste(rel.pas));
    };
    // Masquée : rien à peindre — on attend au même pas (aucun recul).
    if (document.hidden) { rel.minuteur = setTimeout(tour, delaiDeleste(rel.pas)); return; }
    // Visible sans geste depuis 15 min (`filetsEnRepos`, app-02, 2026-11-23) :
    // ni lecture ni réarmement ; le premier geste relit tout de suite
    // (`_filsRelecturesReprendre`).
    if (typeof filetsEnRepos === "function" && filetsEnRepos()) { rel.minuteur = null; rel.suspendue = true; return; }
    window._filRtStats.relectures++;
    Promise.resolve(_filRelire(fil)).then(function () {
      var sig = _filSignature(fil);
      var vivant = sig !== rel.sig;
      rel.sig = sig;
      rearmer(vivant);
    }, function (err) {
      // Une panne n'est pas un calme : la cadence reste vive.
      try { diagLog("fil_rt_relecture : " + (err && err.message)); } catch (_e) {}
      rearmer(true);
    });
  };
  rel.tour = tour;
  rel.minuteur = setTimeout(tour, delaiDeleste(rel.pas));
}
// Reprise au premier geste : chaque relecture TUE par le repos repart tout de
// suite, à la cadence vive (elle a pu manquer des commentaires).
function _filsRelecturesReprendre() {
  try {
    window._filsRt.forEach(function (e) {
      var rel = e && e.relecture;
      if (!rel || !rel.suspendue || typeof rel.tour !== "function") return;
      rel.suspendue = false;
      rel.pas = discussionRelectureProchainPas(0, true);
      clearTimeout(rel.minuteur);
      rel.minuteur = setTimeout(rel.tour, 0);
    });
  } catch (err) { try { diagLog("fil_rt_reprise : " + (err && err.message)); } catch (_e) {} }
}
window.addEventListener("passio:activite-reprise", _filsRelecturesReprendre);
window._filRtStats ={ rejoints: 0, suivis: 0, refus: 0, pannes: 0, lacher: 0, relectures: 0, rattrapages: 0 };
function _filLacher(fil) {
  var e = window._filsRt.get(fil);
  if (!e) return;
  window._filsRt.delete(fil);
  _filRelectureArreter(e);
  window._filRtStats.lacher++;
  if (e.chan) { try { Promise.resolve(supa.removeChannel(e.chan)).catch(function () {}); } catch (err) {} }
}
function _filRejoindre(fil) {
  // ⚠️ LE SDK RÉUTILISE UN CANAL DU MÊME SUJET tant qu'il est dans
  // `getChannels()` — un départ encore en cours, par exemple : `subscribe` n'y
  // fait alors rien, et le sujet resterait « rejoint » sans jamais rien recevoir.
  // On attend son départ (la veille repasse toutes les 3 s).
  try {
    var enCours = (typeof supa.getChannels === "function" ? supa.getChannels() : [])
      .some(function (c) { return c && c.topic === "realtime:fil:" + fil; });
    if (enCours) { window._filsRt.set(fil, { chan: null, etat: "attente", depuis: 0, lacherA: 0, relecture: null, demande: Date.now() }); return; }
  } catch (err) {}
  var e = { chan: null, etat: "rejoint", depuis: 0, lacherA: 0, relecture: null, demande: Date.now() };
  window._filsRt.set(fil, e);
  window._filRtStats.rejoints++;
  try { e.chan = _creerCanalFil(fil, true); }
  catch (err) {
    e.etat = "panne"; window._filRtStats.pannes++;
    try { diagLog("fil_rt_creation : " + (err && err.message)); } catch (_e) {}
    _filRelectureArmer(fil);
    return;
  }
  e.chan.subscribe(function (st, err) {
    if (window._filsRt.get(fil) !== e) return;   // lâché entre-temps
    if (st === "SUBSCRIBED") {
      e.etat = "suivi"; e.depuis = Date.now();
      window._filRtStats.suivis++;
      _filRelectureArreter(e);
      // Ce qui a pu tomber entre la dernière lecture et l'abonnement : un
      // rattrapage, sauf si une lecture finit APRÈS l'abonnement (le cas de
      // l'ouverture : elle part avec la demande d'adhésion et arrive après).
      // ⚠️ C'EST UN COMPROMIS, PAS UNE PREUVE : l'instantané d'une lecture finie
      // après l'abonnement peut le précéder de quelques centaines de ms. Exiger
      // une lecture PARTIE après lui doublerait la lecture de CHAQUE ouverture ;
      // une ligne tombée dans cette fenêtre attend la relecture suivante (le
      // réveil, la réouverture).
      setTimeout(function () {
        if (window._filsRt.get(fil) !== e || e.etat !== "suivi") return;
        if (_filLuA(fil) >= e.depuis || !_discussionAffichee(fil)) return;
        window._filRtStats.rattrapages++;
        Promise.resolve(_filRelire(fil)).catch(function (er) { try { diagLog("fil_rt_rattrapage : " + (er && er.message)); } catch (_e) {} });
      }, FIL_RT_RATTRAPAGE_MS);
      return;
    }
    if (st === "CHANNEL_ERROR" && typeof _rtRefusDePolicy === "function" && _rtRefusDePolicy(err)) {
      // Refus de policy : on garde l'entrée (pas de nouvelle demande tant que
      // la discussion reste affichée) et on rend le canal, qui sinon
      // redemanderait l'adhésion en boucle.
      e.etat = "refuse"; window._filRtStats.refus++;
      var ch = e.chan; e.chan = null;
      _filRelectureArreter(e);
      try { Promise.resolve(supa.removeChannel(ch)).catch(function () {}); } catch (er) {}
      return;
    }
    // Le canal rendu après un refus se ferme : ce n'est pas une panne.
    if (e.etat === "refuse") return;
    if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") {
      if (e.etat !== "panne") { e.etat = "panne"; window._filRtStats.pannes++; }
      try { diagLog("fil_rt_panne : " + st + " " + String((err && err.message) || "")); } catch (_e) {}
      if (_discussionAffichee(fil)) _filRelectureArmer(fil);
    }
  });
}
// Ce qui est à l'écran est écouté, ce qui ne l'est plus est lâché après la
// grâce. Appelée à l'ouverture des quatre surfaces, au réveil du socket, et
// toutes les 3 s tant qu'un sujet est tenu (une fermeture ne prévient pas :
// `closeModal` ne remet pas `_openCommentsPostId` à zéro).
function _filsRtReconcilier() {
  try {
    var possible = _filsRtPossible();
    var voulus = possible ? _filsAffichesMaintenant().filter(_filEstReel) : [];
    var maintenant = Date.now();
    voulus.forEach(function (fil) {
      var e = window._filsRt.get(fil);
      if (!e || e.etat === "attente") { _filRejoindre(fil); return; }
      e.lacherA = 0;
      // Une adhésion sans réponse depuis 15 s : une panne, relue en attendant.
      if (e.etat === "rejoint" && e.demande && maintenant - e.demande > FIL_RT_ADHESION_MAX_MS) {
        e.etat = "panne"; window._filRtStats.pannes++;
        try { diagLog("fil_rt_panne : adhesion sans reponse"); } catch (_e) {}
      }
      if (e.etat === "panne" && !e.relecture) _filRelectureArmer(fil);
    });
    window._filsRt.forEach(function (e, fil) {
      if (voulus.indexOf(fil) >= 0) return;
      _filRelectureArreter(e);
      if (!possible) { _filLacher(fil); return; }
      if (!e.lacherA) e.lacherA = maintenant + FIL_RT_GRACE_MS;
      else if (maintenant >= e.lacherA) _filLacher(fil);
    });
    // Plafond : les plus anciens hors écran partent d'abord.
    if (window._filsRt.size > FIL_RT_MAX) {
      Array.from(window._filsRt.keys()).filter(function (f) { return voulus.indexOf(f) < 0; })
        .slice(0, window._filsRt.size - FIL_RT_MAX).forEach(_filLacher);
    }
  } catch (err) { try { diagLog("fil_rt_reconcilier : " + (err && err.message)); } catch (_e) {} }
  // La veille ne tourne que tant qu'un sujet est tenu : aucune requête, du DOM.
  clearTimeout(_filsRtVeilleMinuteur);
  _filsRtVeilleMinuteur = window._filsRt.size ? setTimeout(_filsRtReconcilier, FIL_RT_VEILLE_MS) : null;
}
window._filsRtReconcilier = _filsRtReconcilier;
// Le socket s'endort : tous les sujets partent avec lui (`removeAllChannels`
// les rend), et leurs relectures s'arrêtent. (Un changement de compte recharge
// la page : rien à oublier ici.)
function _filsRtOublier() {
  window._filsRt.forEach(function (e) { _filRelectureArreter(e); });
  window._filsRt.clear();
  clearTimeout(_filsRtVeilleMinuteur);
  _filsRtVeilleMinuteur = null;
}
window._filsRtOublier = _filsRtOublier;

// ⚠️ `_creerCanalDb` N'EXISTE PLUS (2026-11-09, « 📴 »). Elle créait `realtime:db`,
// le canal de toutes les liaisons `postgres_changes` de la session — en dernier
// lieu cinq liaisons de TRANSITION (accusés de lecture, interactions ajoutées et
// retirées, commentaires de publication et d'activité), plus les messages de la
// soupape v1. La migration `migration_realtime_public_hors_cdc_2026-11-09.sql` a
// vidé la publication : ces lignes arrivent par `fil:<id>` (`_creerCanalFil`) et
// `user:<moi>` (`_subscribeUserTopic`), aux MÊMES gestionnaires.
