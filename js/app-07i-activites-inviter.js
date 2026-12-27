// ═══════════════════════════════════════════════════════════════════════════
// INVITER LA PERSONNE DE LA CONVERSATION (2026-11-23, demande de Benjamin :
// « quand je clique sur le bouton, pouvoir proposer une activité à la personne
// avec qui je discute — je crée une activité pour t'inviter »).
//
// ① Le bouton 📍 (ou « Proposer un moment IRL » du menu +) ouvre le formulaire
//    sous le titre « Inviter <nom> », avec un bandeau retirable : tant qu'il est
//    là, la publication INVITE cette personne. Retiré, c'est une création normale.
// ② Publiée (et seulement si elle existe pour les autres : `ok && backend`),
//    l'activité part dans la conversation comme un message TEXTE portant son
//    lien — une ancienne version de l'app y voit un lien, jamais un « message
//    invalide » — et la personne reçoit l'invitation (`event_invite`).
// ③ Dans le fil, tout lien d'activité PASSIO devient une CARTE (`carteActiviteMessage`) :
//    titre, date, lieu lus dans NOS activités (jamais dans le texte reçu),
//    réponse « Je viens / Peut-être » d'un geste, et l'état de la réponse de
//    l'autre personne côté organisateur.
// ⚠️ Ce qui ne change pas (§10 du lot UI-6C) : aucune position, aucune adresse
//    déduite, RIEN n'est envoyé tant que le formulaire n'est pas publié, et le
//    titre suggéré ne nomme personne (un titre est public).
// Coupures : `localStorage.passio_invite_conv_v1 = "0"` ou
// `window.PASSIO_INVITE_CONV = false` (formulaire et cartes d'avant).
// ═══════════════════════════════════════════════════════════════════════════
var INVITE_CONV_FRAICHEUR_MS = 30 * 60000;
function _inviteConvActive() {
  try {
    if (window.PASSIO_INVITE_CONV === false) return false;
    if (localStorage.getItem("passio_invite_conv_v1") === "0") return false;
  } catch (e) {}
  return true;
}

// 🔁 2026-11-23 (2) — PLUSIEURS INVITÉS (demande de Benjamin : « pouvoir
// rajouter d'autres membres ») :
//   · le bandeau porte, sous la personne de la conversation, une rangée de
//     pastilles et « + Ajouter » : conversations récentes et abonnements,
//     recherche par nom, plafond `INVITE_CONV_MAX` ;
//   · chaque invité ajouté passe le MÊME verdict serveur que la personne de la
//     conversation (`irlProposalServerVerdict` : âge déclaré, blocage) — refusé,
//     il ne reçoit rien ;
//   · à la publication, chacun reçoit l'invitation DANS SA conversation avec
//     moi quand elle existe, et toujours la notification `event_invite` ; aucune
//     conversation n'est créée d'office, et aucun invité ne voit la liste des
//     autres (une liste fermée ne se recopie pas chez ses membres, cf. C-04) ;
//   · depuis un GROUPE (hors discussion d'activité `evgrp_`) : la carte part une
//     fois dans le groupe, chaque membre retenu reçoit la notification.
var INVITE_CONV_MAX = 10;          // invités choisis à la main, par formulaire
var INVITE_CONV_MAX_GROUPE = 30;   // membres d'un groupe, pré-cochés

function _convInvitable(convId) {
  try {
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    if (!c) return null;
    if (typeof _estConvDemo === "function" && _estConvDemo(c)) return null;
    if (c.isGroup) {
      if (/^evgrp_/.test(String(c.id || ""))) return null;
      if (typeof membresAutresGroupe !== "function" || !membresAutresGroupe(c).length) return null;
      return c;
    }
    return c.userId ? c : null;
  } catch (e) { return null; }
}

function _nomInterlocuteur(c) {
  if (c && c.isGroup) return String(c.groupName || "le groupe").slice(0, 60);
  var u = (typeof userById === "function" && c && userById(c.userId)) || {};
  return String((c && c.userName) || u.name || "cette personne").slice(0, 60);
}

function _nomInvite(id, repli) {
  var u = (typeof userById === "function" && userById(id)) || {};
  return String(u.name || repli || "Passionné").slice(0, 60);
}

// La conversation 1:1 RÉELLE que j'ai avec ce compte, ou null.
function _conv1a1Avec(userId) {
  try {
    return (getConversations() || []).find(function (c) {
      return c && !c.isGroup && c.userId === userId && !(typeof _estConvDemo === "function" && _estConvDemo(c));
    }) || null;
  } catch (e) { return null; }
}

// Le verdict serveur d'une proposition IRL, une seule fois par personne et par
// formulaire. Une panne vaut un refus : on n'invite pas à l'aveugle.
function _verdictInvite(ctx, id) {
  ctx.verdicts = ctx.verdicts || {};
  if (!ctx.verdicts[id]) {
    ctx.verdicts[id] = (typeof irlProposalServerVerdict === "function"
      ? Promise.resolve().then(function () { return irlProposalServerVerdict(id); })
      : Promise.resolve({ ok: false, reason: "indisponible" }))
      .catch(function () { return { ok: false, reason: "erreur" }; });
  }
  return ctx.verdicts[id];
}

// Qui proposer : mes conversations 1:1 récentes d'abord, puis mes abonnements.
function _inviteCandidats(ctx) {
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var pris = {};
  pris[me] = 1; pris.me = 1;
  if (ctx.userId) pris[ctx.userId] = 1;
  (ctx.extras || []).forEach(function (p) { pris[p.id] = 1; });
  var out = [], vus = {};
  function pousser(id, nom) {
    if (!id || pris[id] || vus[id]) return;
    if (typeof isBlocked === "function" && isBlocked(id)) return;
    vus[id] = 1;
    out.push({ id: id, nom: _nomInvite(id, nom) });
  }
  try {
    (getConversations() || []).filter(function (c) {
      return c && !c.isGroup && c.userId && !c.archived && !(typeof _estConvDemo === "function" && _estConvDemo(c));
    }).sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); })
      .forEach(function (c) { pousser(c.userId, c.userName); });
  } catch (e) { try { diagLog("invite candidats conv " + (e && e.message)); } catch (_) {} }
  ((state.user && state.user.following) || []).forEach(function (id) { pousser(id); });
  return out;
}

function _inviteMax(ctx) {
  return ctx.groupe ? Math.max(INVITE_CONV_MAX, ctx.nbMembres || 0) : INVITE_CONV_MAX;
}

// Total des destinataires : la personne de la conversation + les pastilles.
function _inviteTotal(ctx) { return (ctx.groupe || ctx.direct ? 0 : 1) + (ctx.extras || []).length; }

function _inviteAvatar(u) {
  var a = document.createElement("div");
  a.className = "avatar sm";
  a.setAttribute("aria-hidden", "true");
  a.style.background = avatarBg(u || {});
  a.innerHTML = avatarInner(u || {});
  return a;
}

// Repeint textes, pastilles et bouton de publication. Tout nom d'un autre
// compte entre par textContent.
function _inviteRepeindre(ctx) {
  var b = document.getElementById("evInviteBandeau");
  if (!b || b.getAttribute("data-jeton") !== ctx.jeton) return;
  var n = (ctx.extras || []).length;
  var strong = b.querySelector(".ev-invite-bandeau-txt strong");
  var span = b.querySelector(".ev-invite-bandeau-txt span");
  if (ctx.direct) {
    var nc = (ctx.contactsChoisis || []).length;
    if (strong) strong.textContent = (n + nc) ? "Tu invites " + (n + nc) + " personne" + ((n + nc) > 1 ? "s" : "") : "Inviter des personnes";
    if (span) span.textContent = nc
      ? "Dès la publication, l'invitation est prête pour tes contacts : un appui sur SMS ou WhatsApp à côté de chaque nom, avec le lien et l'invitation à installer PASSIO."
      : n
      ? "Chacun la reçoit dès la publication, dans votre conversation s'il y en a une, sinon en notification. Personne ne voit la liste des invités."
      : ctx.contacts ? "Juste après la publication, choisis tes contacts : ils reçoivent le lien par SMS ou WhatsApp, avec l'invitation à installer PASSIO."
      : "Choisis parmi tes conversations et tes abonnements, ou tes contacts du téléphone (même sans PASSIO) : l'invitation part dès la publication.";
  } else if (ctx.groupe) {
    if (strong) strong.textContent = "Invitation pour " + ctx.nom;
    if (span) span.textContent = "Elle part dans la discussion du groupe"
      + (n ? ", et " + n + " personne" + (n > 1 ? "s" : "") + " reçoi" + (n > 1 ? "vent" : "t") + " une notification." : ".")
      + ((ctx.nbMembresTotal || 0) > INVITE_CONV_MAX_GROUPE
        ? " Au-delà de " + INVITE_CONV_MAX_GROUPE + " membres, les autres voient la carte sans notification." : "");
  } else if (!n) {
    if (strong) strong.textContent = "Invitation pour " + ctx.nom;
    if (span) span.textContent = ctx.nom + " la recevra dans votre conversation.";
  } else {
    if (strong) strong.textContent = "Invitation pour " + ctx.nom + " et " + n + " autre" + (n > 1 ? "s" : "");
    if (span) span.textContent = "Chacun la reçoit dans sa conversation avec toi, sinon en notification. Personne ne voit la liste des invités.";
  }
  var chips = b.querySelector(".ev-invite-chips");
  if (chips) {
    chips.textContent = "";
    (ctx.extras || []).forEach(function (p) {
      var chip = document.createElement("span");
      chip.className = "ev-invite-chip";
      chip.setAttribute("data-invite", p.id);
      chip.appendChild(_inviteAvatar((typeof userById === "function" && userById(p.id)) || {}));
      var nom = document.createElement("span");
      nom.className = "ev-invite-chip-nom";
      nom.textContent = p.nom;
      chip.appendChild(nom);
      var x = document.createElement("button");
      x.type = "button";
      x.className = "ev-invite-chip-x";
      x.setAttribute("aria-label", "Ne pas inviter " + p.nom);
      x.textContent = "×";
      x.addEventListener("click", function () {
        ctx.extras = (ctx.extras || []).filter(function (q) { return q.id !== p.id; });
        _inviteRepeindre(ctx);
        _inviteRendreListe(ctx);
      });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
    var plein = _inviteTotal(ctx) >= _inviteMax(ctx);
    var ajout = document.createElement("button");
    ajout.type = "button";
    ajout.className = "ev-invite-ajouter";
    ajout.textContent = plein ? "Maximum atteint" : "+ Ajouter des personnes";
    ajout.disabled = plein;
    ajout.addEventListener("click", function () {
      var p = b.querySelector(".ev-invite-picker");
      if (!p) return;
      p.hidden = !p.hidden;
      if (!p.hidden) {
        _inviteRendreListe(ctx);
        var champ = p.querySelector("input");
        if (champ) try { champ.focus({ preventScroll: true }); } catch (e) {}
        try { if (window.tel && tel.action) tel.action("invite_conv_ajout_ouvert", { v: 1 }); } catch (e) {}
      }
    });
    chips.appendChild(ajout);
    // Contacts du téléphone (2026-12-17) : l'activité n'existe pas encore, donc
    // pas de lien ; on note l'intention et la fenêtre d'après publication ouvre
    // le carnet de contacts (`proposerInvitationActivite(ev, null, true)`).
    // Contacts CHOISIS dans le répertoire AVANT la publication (2026-12-17,
    // Benjamin : « il faut pouvoir sélectionner directement les contacts dans le
    // répertoire avant la publication ») : une pastille par contact, nom en
    // textContent ; le numéro reste en mémoire, jamais stocké ni envoyé à PASSIO.
    (ctx.direct ? (ctx.contactsChoisis || []) : []).forEach(function (g) {
      var chip = document.createElement("span");
      chip.className = "ev-invite-chip ev-invite-chip-contact";
      chip.setAttribute("data-contact", g.tel);
      var ico = document.createElement("span");
      ico.className = "ev-invite-chip-ico";
      ico.setAttribute("aria-hidden", "true");
      ico.textContent = "📱";
      chip.appendChild(ico);
      var nom = document.createElement("span");
      nom.className = "ev-invite-chip-nom";
      nom.textContent = g.nom;
      chip.appendChild(nom);
      var x = document.createElement("button");
      x.type = "button";
      x.className = "ev-invite-chip-x";
      x.setAttribute("aria-label", "Ne pas inviter " + g.nom);
      x.textContent = "×";
      x.addEventListener("click", function () {
        ctx.contactsChoisis = (ctx.contactsChoisis || []).filter(function (q) { return q.tel !== g.tel; });
        ctx.contacts = ctx.contactsChoisis.length > 0;
        _inviteRepeindre(ctx);
      });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
    if (ctx.direct && _inviteContactsActif() && _selecteurContactsDispo()) {
      // Android : le répertoire s'ouvre TOUT DE SUITE, dans le geste.
      var rep = document.createElement("button");
      rep.type = "button";
      rep.className = "ev-invite-contacts-creation" + ((ctx.contactsChoisis || []).length ? " actif" : "");
      rep.textContent = (ctx.contactsChoisis || []).length ? "📱 Ajouter d'autres contacts" : "📱 Choisir dans mes contacts";
      rep.addEventListener("click", function () { _choisirContactsCreation(ctx); });
      chips.appendChild(rep);
    } else if (ctx.direct && _inviteContactsActif()) {
      var ctc = document.createElement("button");
      ctc.type = "button";
      ctc.className = "ev-invite-contacts-creation" + (ctx.contacts ? " actif" : "");
      ctc.setAttribute("aria-pressed", ctx.contacts ? "true" : "false");
      ctc.textContent = ctx.contacts ? "✓ 📱 Mes contacts — après la publication" : "📱 Mes contacts (SMS, WhatsApp)";
      ctc.addEventListener("click", function () {
        ctx.contacts = !ctx.contacts;
        try { if (window.tel && tel.action) tel.action("activite_invite_contacts_creation", { v: 1, actif: !!ctx.contacts }); } catch (e) {}
        _inviteRepeindre(ctx);
      });
      chips.appendChild(ctc);
    }
  }
  var publier = document.querySelector('#modalContent button[onclick^="submitEvent"]');
  if (publier && ctx.direct) {
    // Le libellé d'origine (« Publier l'activité », posé par UI-6A0) revient
    // quand la dernière pastille part.
    var tot = n + (ctx.contactsChoisis || []).length;
    if (tot || ctx.contacts) {
      if (!ctx.libelleAvant) ctx.libelleAvant = publier.textContent;
      publier.textContent = tot ? "Publier et inviter " + tot + " personne" + (tot > 1 ? "s" : "")
        : "Publier et inviter mes contacts";
    } else if (ctx.libelleAvant) { publier.textContent = ctx.libelleAvant; ctx.libelleAvant = null; }
  } else if (publier) {
    var total = _inviteTotal(ctx);
    publier.textContent = ctx.groupe ? "Créer et inviter le groupe"
      : total > 1 ? "Créer et inviter " + total + " personnes" : "Créer et inviter " + ctx.nom;
  }
}

function _inviteRendreListe(ctx) {
  var b = document.getElementById("evInviteBandeau");
  if (!b || b.getAttribute("data-jeton") !== ctx.jeton) return;
  var p = b.querySelector(".ev-invite-picker");
  if (!p || p.hidden) return;
  var liste = p.querySelector(".ev-invite-liste");
  var champ = p.querySelector("input");
  if (!liste) return;
  var q = (typeof plierRecherche === "function")
    ? plierRecherche(((champ && champ.value) || "").trim()) : ((champ && champ.value) || "").trim().toLowerCase();
  var plie = function (s) { return typeof plierRecherche === "function" ? plierRecherche(s) : String(s).toLowerCase(); };
  var cands = _inviteCandidats(ctx).filter(function (c) { return !q || plie(c.nom).indexOf(q) > -1; });
  var plein = _inviteTotal(ctx) >= _inviteMax(ctx);
  liste.textContent = "";
  if (!cands.length) {
    var vide = document.createElement("div");
    vide.className = "ev-invite-vide";
    vide.textContent = q ? "Personne de ce nom parmi tes conversations et abonnements."
      : "Personne d'autre à proposer : écris d'abord à quelqu'un, ou abonne-toi à des passionnés.";
    liste.appendChild(vide);
    return;
  }
  cands.slice(0, 30).forEach(function (c) {
    var ligne = document.createElement("div");
    ligne.className = "ev-invite-ligne";
    ligne.appendChild(_inviteAvatar((typeof userById === "function" && userById(c.id)) || {}));
    var nom = document.createElement("span");
    nom.className = "ev-invite-ligne-nom";
    nom.textContent = c.nom;
    ligne.appendChild(nom);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn small primary ev-invite-ligne-btn";
    btn.setAttribute("data-invite", c.id);
    btn.textContent = "Ajouter";
    btn.disabled = plein;
    btn.addEventListener("click", function () { _inviteAjouter(ctx, c.id, c.nom); });
    ligne.appendChild(btn);
    liste.appendChild(ligne);
  });
}

// Ajoute une pastille, puis demande le verdict serveur : refusé, la personne
// repart de la liste avec un toast — elle n'aurait rien reçu de toute façon.
function _inviteAjouter(ctx, id, nom, silencieux) {
  if (!id || _inviteTotal(ctx) >= _inviteMax(ctx)) return false;
  if (id === ctx.userId || (ctx.extras || []).some(function (p) { return p.id === id; })) return false;
  ctx.extras = (ctx.extras || []).concat([{ id: id, nom: _nomInvite(id, nom), manuel: !silencieux }]);
  _inviteRepeindre(ctx);
  _inviteRendreListe(ctx);
  // Membres d'un groupe pré-cochés : leur verdict attend la publication (une
  // rafale de 30 RPC à l'ouverture du formulaire, pour rien si on annule).
  if (silencieux) return true;
  _verdictInvite(ctx, id).then(function (v) {
    if (v && v.ok) return;
    var avant = (ctx.extras || []).length;
    ctx.extras = (ctx.extras || []).filter(function (p) { return p.id !== id; });
    if (ctx.extras.length === avant) return;
    _inviteRepeindre(ctx);
    _inviteRendreListe(ctx);
    if (!silencieux) { try { toast("Invitation indisponible avec " + _nomInvite(id, nom)); } catch (e) {} }
  });
  if (!silencieux) { try { if (window.tel && tel.action) tel.action("invite_conv_ajout", { v: 1 }); } catch (e) {} }
  return true;
}

// Appelée juste APRÈS l'ouverture du formulaire (ui-v6c). Rend true si le
// formulaire porte désormais l'invitation.
function poserInvitationFormulaire(convId) {
  if (!_inviteConvActive()) return false;
  var c = _convInvitable(convId);
  var racine = document.getElementById("modalContent");
  if (!c || !racine || !document.getElementById("evTitle")) return false;
  // La section « Inviter des personnes » du formulaire ordinaire cède la place
  // au bandeau de la conversation (qui sait, lui aussi, ajouter des personnes).
  var directe = document.getElementById("evInviteBandeau");
  if (directe && directe.parentNode) directe.parentNode.removeChild(directe);
  var groupe = !!c.isGroup;
  var nom = _nomInterlocuteur(c);
  var ctx = { jeton: uid(), convId: c.id, userId: groupe ? null : c.userId, nom: nom, at: Date.now(),
    groupe: groupe, extras: [], verdicts: {} };
  window._evInviteCtx = ctx;

  var titre = racine.querySelector(".modal-title");
  var sous = racine.querySelector(".modal-subtitle");
  var avant = { titre: titre ? titre.textContent : "", sous: sous ? sous.textContent : "" };
  if (titre) titre.textContent = "Inviter " + nom;
  if (sous) sous.textContent = groupe
    ? "Crée l'activité : l'invitation part dans le groupe dès qu'elle est publiée."
    : "Crée l'activité : l'invitation part dans votre conversation dès qu'elle est publiée.";

  var u = groupe ? {} : ((typeof userById === "function" && userById(c.userId)) || {});
  var hu = groupe
    ? { avatar: "#7c3aed", profileEmoji: "👥" }
    : { avatar: c.userColor || u.avatar, profileEmoji: c.userEmoji || u.profileEmoji, photoUrl: u.photoUrl || c.userPhoto || null };
  var bandeau = document.createElement("div");
  bandeau.id = "evInviteBandeau";
  bandeau.className = "ev-invite-bandeau";
  bandeau.setAttribute("data-jeton", ctx.jeton);
  // Le nom vient d'un autre compte : il n'entre que par textContent.
  bandeau.innerHTML = '<div class="avatar sm" aria-hidden="true" style="background:' + avatarBg(hu) + ';">' + avatarInner(hu) + '</div>'
    + '<div class="ev-invite-bandeau-txt"><strong></strong><span></span></div>'
    + '<button type="button" class="ev-invite-bandeau-x">Retirer</button>'
    + '<div class="ev-invite-chips"></div>'
    + '<div class="ev-invite-picker" hidden>'
    + '<input type="search" class="input ev-invite-recherche" aria-label="Chercher une personne à inviter" placeholder="Chercher parmi tes conversations et abonnements…" autocomplete="off"/>'
    + '<div class="ev-invite-liste"></div></div>';
  var ancre = sous || titre;
  if (ancre && ancre.parentNode === racine) racine.insertBefore(bandeau, ancre.nextSibling);
  else racine.insertBefore(bandeau, racine.firstChild);
  var recherche = bandeau.querySelector(".ev-invite-recherche");
  if (recherche) recherche.addEventListener("input", function () { _inviteRendreListe(ctx); });

  var publier = racine.querySelector('button[onclick^="submitEvent"]');
  var libelleAvant = publier ? publier.textContent : "";
  // Une invitation n'est PAS une annonce : la carte du fil est décochée par
  // défaut (2026-11-23) ; la personne peut la cocher.
  var caseFil = document.getElementById("evAuFil");
  if (caseFil) caseFil.checked = false;
  // …et elle est PRIVÉE par défaut (2026-11-26) : seuls les invités la voient.
  poserChoixVisibilite("privee");

  // Groupe : ses membres sont pré-cochés (chacun retirable), chacun sous verdict.
  if (groupe) {
    var tous = membresAutresGroupe(c).filter(function (id) {
      return !(typeof isBlocked === "function" && isBlocked(id));
    });
    ctx.nbMembresTotal = tous.length;
    var membres = tous.slice(0, INVITE_CONV_MAX_GROUPE);
    ctx.nbMembres = membres.length;
    membres.forEach(function (id) { _inviteAjouter(ctx, id, null, true); });
  }
  _inviteRepeindre(ctx);

  bandeau.querySelector(".ev-invite-bandeau-x").addEventListener("click", function () {
    window._evInviteCtx = null;
    if (bandeau.parentNode) bandeau.parentNode.removeChild(bandeau);
    if (titre && avant.titre) titre.textContent = avant.titre;
    if (sous && avant.sous) sous.textContent = avant.sous;
    if (publier && libelleAvant) publier.textContent = libelleAvant;
    if (caseFil) caseFil.checked = true;
    poserChoixVisibilite("publique");
    try { if (window.tel && tel.action) tel.action("invite_conv_retiree", { v: 1 }); } catch (e) {}
  });
  try { if (window.tel && tel.action) tel.action("invite_conv_posee", { v: 2, grp: groupe }); } catch (e) {}
  return true;
}

// Lue par `submitEvent` AVANT closeModal. Le bandeau fait foi ; à défaut (la
// porte d'admission a pu remplacer le formulaire puis relancer la publication),
// un contexte frais, que seul un formulaire ouvert depuis une conversation pose
// et que tout nouveau formulaire efface.
function lireInvitationFormulaire() {
  var ctx = window._evInviteCtx;
  window._evInviteCtx = null;
  if (!ctx || !_inviteConvActive()) return null;
  var b = document.getElementById("evInviteBandeau");
  // Invitation directe : seulement depuis SON formulaire, et avec au moins un
  // invité — un formulaire refermé ne prête jamais ses invités à une autre
  // publication (Studio…).
  if (ctx.direct) {
    if (!b || b.getAttribute("data-jeton") !== ctx.jeton) return null;
    return (ctx.extras || []).length ? ctx : null;
  }
  if (b) return b.getAttribute("data-jeton") === ctx.jeton ? ctx : null;
  return (Date.now() - (ctx.at || 0) < INVITE_CONV_FRAICHEUR_MS) ? ctx : null;
}

function _quandActivite(ev) {
  try {
    var dt = new Date(ev.date);
    var jour = dt.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
    return jour + " à " + _eventTimeLabel(ev);
  } catch (e) { return ""; }
}

function envoyerInvitationActivite(ev, ctx, enLigne) {
  if (!ev || !ctx) return false;
  if (!enLigne) {
    toast("Activité enregistrée, mais pas encore en ligne : l'invitation n'est pas partie", "warning");
    return false;
  }
  if (ctx.direct) return _envoyerInvitationDirecte(ev, ctx);
  if (!_convInvitable(ctx.convId)) return false;
  var lien = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  var quand = _quandActivite(ev);
  var texte = "📅 Je crée une activité pour " + (ctx.groupe ? "vous " : "t'") + "inviter !\n"
    + (ev.title || "Activité") + (quand ? " · " + quand : "") + (ev.city ? " · " + ev.city : "")
    + "\n" + lien;
  // Membres ACTUELS du groupe (recalculés à l'envoi : un membre parti depuis
  // l'ouverture du formulaire n'apprend rien) ; les personnes ajoutées à la main
  // restent. En 1:1, tous les ajouts sont « à la main ».
  var membres = {};
  if (ctx.groupe) {
    try { membresAutresGroupe(_convInvitable(ctx.convId)).forEach(function (id) { membres[id] = 1; }); } catch (e) {}
  }
  var autres = (ctx.extras || []).filter(function (p) { return p.manuel || membres[p.id]; });
  var notifier = function (id) {
    try { _notifierInviteEvent(ev, id); } catch (e) { try { diagLog("invite conv notif " + (e && e.message)); } catch (_) {} }
  };
  var retour = function (msg) {
    setTimeout(function () {
      try { if (typeof openConversation === "function") openConversation(ctx.convId); } catch (e) {}
      try { toast(msg, "success"); } catch (e) {}
    }, 350);
  };
  var envoyerCarte = function () {
    var ok = (typeof envoyerTexteConversation === "function") && envoyerTexteConversation(ctx.convId, texte);
    if (!ok) toast("Activité publiée, mais l'invitation n'a pas pu partir — partage-la depuis sa fiche", "warning");
    return ok;
  };
  // Un invité hors du groupe d'origine : la carte dans SON 1:1 avec moi, s'il existe.
  var carteDansSon1a1 = function (id) {
    if (membres[id]) return;
    var c1 = _conv1a1Avec(id);
    if (c1 && c1.id !== ctx.convId) {
      try { envoyerTexteConversation(c1.id, texte); } catch (e) { try { diagLog("invite conv extra " + (e && e.message)); } catch (_) {} }
    }
  };
  // Les verdicts, un après l'autre : jamais 30 RPC d'un coup. Rend les admis.
  var trier = function () {
    var admis = [];
    return autres.reduce(function (file, p) {
      return file.then(function () { return _verdictInvite(ctx, p.id); })
        .then(function (v) { if (v && v.ok) admis.push(p.id); });
    }, Promise.resolve()).then(function () { return admis; });
  };
  try { if (window.tel && tel.action) tel.action("invite_conv_envoyee", { v: 2, n: autres.length + (ctx.groupe ? 0 : 1), grp: !!ctx.groupe }); } catch (e) {}

  if (ctx.groupe) {
    // Groupe : la carte ne part que si AU MOINS UN membre passe le verdict
    // serveur (âge, blocage) — sinon un groupe à deux contournerait la garde du
    // 1:1 (contre-revue du 2026-11-23). Partie, c'est un message du groupe :
    // tous ses membres la voient ; la notification ne va qu'aux admis, et la
    // RLS `irl_adult_only` refuse de toute façon le « Je viens » d'un non-admis.
    trier().then(function (admis) {
      var membresAdmis = admis.filter(function (id) { return membres[id]; });
      if (!membresAdmis.length) {
        toast("Activité publiée, mais personne dans ce groupe ne peut recevoir l'invitation", "warning");
        return;
      }
      var poursuivre = function () {
        if (!envoyerCarte()) return;
        admis.forEach(function (id) { carteDansSon1a1(id); notifier(id); });
        retour("Invitation envoyée au groupe");
      };
      if (activiteEstPrivee(ev) && typeof supaInviterActivite === "function") {
        inviterSerieActivite(ev, admis).then(function (ok) {
          if (ok) poursuivre();
          else toast("Activité privée créée, mais l'invitation n'a pas pu partir — réessaie depuis sa fiche", "warning");
        });
        return;
      }
      poursuivre();
    });
    return true;
  }

  // 1:1 : la personne de la conversation a déjà passé le verdict à l'ouverture.
  // Privée : son droit de lecture part AVANT la carte (elle peut l'ouvrir aussitôt).
  if (activiteEstPrivee(ev) && ctx.userId && typeof supaInviterActivite === "function") {
    inviterSerieActivite(ev, [ctx.userId]).then(function (ok) {
      if (!ok) { toast("Activité privée créée, mais l'invitation n'a pas pu partir — réessaie depuis sa fiche", "warning"); return; }
      if (!envoyerCarte()) return;
      notifier(ctx.userId);
      trier().then(function (admis) { admis.forEach(function (id) { carteDansSon1a1(id); notifier(id); }); });
      retour(autres.length ? "Invitation privée envoyée à " + ctx.nom + " et " + autres.length + " autre" + (autres.length > 1 ? "s" : "")
        : "Invitation privée envoyée à " + ctx.nom);
    });
    return true;
  }
  if (!envoyerCarte()) return false;
  // La notification « t'invite à … » : l'activité est en base (`enLigne`), la
  // preuve qu'exige `trg_notifications_preuve`.
  if (ctx.userId) notifier(ctx.userId);
  trier().then(function (admis) { admis.forEach(function (id) { carteDansSon1a1(id); notifier(id); }); });
  retour(autres.length ? "Invitation envoyée à " + ctx.nom + " et " + autres.length + " autre" + (autres.length > 1 ? "s" : "")
    : "Invitation envoyée à " + ctx.nom);
  return true;
}

// ═══════════════════════════════════════════════════════════════════════════
// INVITER DIRECTEMENT DEPUIS « CRÉER UNE ACTIVITÉ » (2026-11-27, demande de
// Benjamin : « dans créer une activité rajoute la possibilité d'inviter
// directement des gens »).
// Le formulaire ordinaire porte une section « Inviter des personnes » : le MÊME
// sélecteur que l'invitation depuis une conversation (conversations récentes,
// abonnements, recherche, plafond `INVITE_CONV_MAX`), le MÊME verdict serveur
// par personne (`irlProposalServerVerdict`), et à la publication confirmée :
// droit de lecture d'abord si l'activité est privée (`event_invites`), puis la
// carte dans notre conversation 1:1 quand elle existe, et toujours la
// notification `event_invite`. Aucune conversation n'est créée d'office, aucun
// invité ne voit la liste des autres. Rien ne part avant « Publier ».
// Coupures : `localStorage.passio_invite_directe_v1 = "0"` ou
// `window.PASSIO_INVITE_DIRECTE = false` (et celles de l'invitation de conversation).
// ═══════════════════════════════════════════════════════════════════════════
function _inviteDirecteActive() {
  if (!_inviteConvActive()) return false;
  try {
    if (window.PASSIO_INVITE_DIRECTE === false) return false;
    if (localStorage.getItem("passio_invite_directe_v1") === "0") return false;
  } catch (e) {}
  return true;
}

// Appelée par `openCreateEvent` (création seulement), juste après l'ouverture.
function poserInvitationDirecte() {
  if (!_inviteDirecteActive()) return false;
  var racine = document.getElementById("modalContent");
  if (!racine || !document.getElementById("evTitle") || document.getElementById("evInviteBandeau")) return false;
  var ctx = { jeton: uid(), convId: null, userId: null, nom: "", at: Date.now(),
    groupe: false, direct: true, extras: [], verdicts: {} };
  window._evInviteCtx = ctx;
  var bandeau = document.createElement("div");
  bandeau.id = "evInviteBandeau";
  bandeau.className = "ev-invite-bandeau ev-invite-directe";
  bandeau.setAttribute("data-jeton", ctx.jeton);
  bandeau.innerHTML = '<div class="ev-invite-directe-ico" aria-hidden="true">✉️</div>'
    + '<div class="ev-invite-bandeau-txt"><strong></strong><span></span></div>'
    + '<div class="ev-invite-chips"></div>'
    + '<div class="ev-invite-picker" hidden>'
    + '<input type="search" class="input ev-invite-recherche" aria-label="Chercher une personne à inviter" placeholder="Chercher parmi tes conversations et abonnements…" autocomplete="off"/>'
    + '<div class="ev-invite-liste"></div></div>';
  // Juste après « Qui peut voir cette activité ? » : inviter et rendre privée
  // se décident ensemble.
  var vis = racine.querySelector(".ev-visibilite");
  var publier = racine.querySelector('button[onclick^="submitEvent"]');
  if (vis && vis.parentNode) vis.parentNode.insertBefore(bandeau, vis.nextSibling);
  else if (publier && publier.parentNode) publier.parentNode.insertBefore(bandeau, publier);
  else racine.appendChild(bandeau);
  var recherche = bandeau.querySelector(".ev-invite-recherche");
  if (recherche) recherche.addEventListener("input", function () { _inviteRendreListe(ctx); });
  _inviteRepeindre(ctx);
  return true;
}

// À la publication confirmée (`envoyerInvitationActivite`, `enLigne` vérifié).
function _envoyerInvitationDirecte(ev, ctx) {
  var ids = (ctx.extras || []).map(function (p) { return p.id; }).filter(Boolean);
  if (!ids.length) return false;
  var lien = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  var quand = _quandActivite(ev);
  var texte = "📅 Je t'invite à une activité !\n"
    + (ev.title || "Activité") + (quand ? " · " + quand : "") + (ev.city ? " · " + ev.city : "")
    + "\n" + lien;
  try { if (window.tel && tel.action) tel.action("invite_directe_envoyee", { v: 1, n: ids.length, privee: activiteEstPrivee(ev) }); } catch (e) {}
  // Les verdicts un après l'autre (jamais 10 RPC d'un coup) ; une panne vaut refus.
  var admis = [];
  ids.reduce(function (file, id) {
    return file.then(function () { return _verdictInvite(ctx, id); })
      .then(function (v) { if (v && v.ok) admis.push(id); });
  }, Promise.resolve()).then(function () {
    if (!admis.length) {
      toast("Activité publiée, mais personne n'a pu recevoir l'invitation", "warning");
      return;
    }
    var prevenir = function () {
      admis.forEach(function (id) {
        var c1 = _conv1a1Avec(id);
        if (c1 && typeof envoyerTexteConversation === "function") {
          try { envoyerTexteConversation(c1.id, texte); } catch (e) { try { diagLog("invite directe carte " + (e && e.message)); } catch (_) {} }
        }
        // Le seul site d'envoi d'`event_invite` (banc notifications-apres-ecriture) ;
        // en privée, son droit de lecture est un upsert idempotent, déjà posé.
        try { _notifierInviteEvent(ev, id, { droitDejaPose: activiteEstPrivee(ev) }); } catch (e) { try { diagLog("invite directe notif " + (e && e.message)); } catch (_) {} }
      });
      var refuses = ids.length - admis.length;
      toast("Invitation envoyée à " + admis.length + " personne" + (admis.length > 1 ? "s" : "")
        + (refuses ? " (" + refuses + (refuses > 1 ? " n'ont" : " n'a") + " pas pu la recevoir)" : ""), refuses ? "warning" : "success");
    };
    if (activiteEstPrivee(ev) && typeof supaInviterActivite === "function") {
      inviterSerieActivite(ev, admis).then(function (ok) {
        if (ok) prevenir();
        else toast("Activité privée créée, mais l'invitation n'a pas pu partir — réessaie depuis sa fiche", "warning");
      });
      return;
    }
    prevenir();
  });
  return true;
}

// ── La carte d'activité dans un message ─────────────────────────────────────
// Un lien d'activité PASSIO : notre origine (ou la production), `/e/<id>` ou
// `#irl-event-<id>`. Rend { id, url } ou null. L'identifiant est borné par la
// même règle que les liens courts : il ne contient ni quote ni chevron.
function lienActiviteDuTexte(texte) {
  var t = String(texte || "");
  var re = /https?:\/\/[^\s<]+/g, m;
  while ((m = re.exec(t))) {
    var url = m[0].replace(/[.,;!?)]+$/, "");
    var u;
    try { u = new URL(url); } catch (e) { continue; }
    var hote = u.host;
    var notre = hote === location.host || hote === "passio-app.netlify.app" || /--passio-app\.netlify\.app$/.test(hote);
    if (!notre) continue;
    var id = null, c = u.pathname.match(/^\/e\/([A-Za-z0-9_-]{1,100})\/?$/);
    if (c) id = c[1];
    else {
      var h = (u.hash || "").match(/^#irl-event-([A-Za-z0-9_-]{1,100})$/);
      if (h) id = h[1];
    }
    if (id) return { id: id, url: url };
  }
  return null;
}

// HTML de la carte, ou "" (le message reste un texte). `c` est la conversation,
// `isMe` dit qui a envoyé le message. Tout ce qui s'affiche vient de NOS
// activités ou passe par escapeHtml ; l'identifiant, validé ci-dessus, n'entre
// que dans `data-ev` (DONNÉE) : les gestes portent une action FIXE
// (`data-mca-geste`), relue par `_clicCarteActivite`, sans script dans le HTML.
function carteActiviteMessage(texte, c, isMe) {
  if (!_inviteConvActive()) return "";
  var l = lienActiviteDuTexte(texte);
  if (!l) return "";
  var id = l.id;
  var ev = null;
  try { ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e && e.id === id; }); } catch (e) { ev = null; }
  var reste = String(texte || "").split(l.url).join("").trim();
  // Le texte d'en-tête : sa première ligne seulement (la seconde répète l'activité).
  var entete = reste.split("\n")[0].trim();

  var corps;
  if (ev) {
    var d = fmtEventDate(ev.date);
    var annulee = _eventIsCancelled(ev), finie = !annulee && _eventIsOver(ev);
    var quand = _quandActivite(ev);
    corps = '<div class="mca-date" aria-hidden="true"><span>' + escapeHtml(String(d.day)) + '</span><span>' + escapeHtml(d.month) + '</span></div>'
      + '<div class="mca-infos"><div class="mca-titre">' + escapeHtml(ev.title || "Activité") + '</div>'
      + '<div class="mca-quand">' + escapeHtml(quand + (ev.city ? " · " + ev.city : "")) + '</div>'
      + (activiteEstPrivee(ev) ? '<div class="mca-privee">🔒 Invitation privée</div>' : '')
      + (annulee ? '<div class="mca-etat mca-annulee">Annulée</div>' : finie ? '<div class="mca-etat">Terminée</div>' : '')
      + '</div>';
  } else {
    corps = '<div class="mca-date" aria-hidden="true"><span>📅</span></div>'
      + '<div class="mca-infos"><div class="mca-titre">Activité PASSIO</div><div class="mca-quand">Touche pour la voir</div></div>';
  }

  var statut = "", actions = "";
  var ouverte = ev && !_eventIsCancelled(ev) && !_eventIsOver(ev);
  // Plusieurs invités (ou un groupe) : le décompte des réponses, côté organisateur.
  var invites = (ev && isMe) ? _invitesDeLaCarte(ev, c) : [];
  if (ev && c && isMe && invites.length && (c.isGroup || invites.length > 1)) {
    statut = _decompteInvites(ev, invites);
  } else if (ev && c && !c.isGroup && isMe) {
    var autre = c.userId, nom = _nomInterlocuteur(c);
    var dans = function (l2) { return (l2 || []).indexOf(autre) > -1; };
    if (dans(ev.attendees)) statut = "✓ " + nom + " participe";
    else if (dans(ev.waitlist)) statut = nom + " est sur liste d'attente";
    else if (dans(ev.maybes)) statut = "🤔 " + nom + " hésite";
    else if (dans(ev.declined)) statut = nom + " ne pourra pas venir";
    else if (ouverte) statut = "En attente de réponse";
  }
  if (ev && c && isMe && ouverte && _isMyEvent(ev)) {
    actions += '<button type="button" class="mca-btn mca-inviter" data-mca-geste="inviter">Inviter d\'autres</button>';
  } else if (ev && !isMe) {
    var r = myRsvp(id);
    if (r === "going") statut = "✓ Tu participes";
    else if (r === "waitlist") statut = "Tu es sur liste d'attente";
    else if (r === "maybe") statut = "🤔 Tu hésites";
    if (ouverte && r !== "going" && r !== "waitlist") {
      actions += '<button type="button" class="mca-btn mca-oui" data-mca-geste="going">Je viens</button>';
      if (r !== "maybe") actions += '<button type="button" class="mca-btn" data-mca-geste="maybe">Peut-être</button>';
    }
  }
  actions += '<button type="button" class="mca-btn" data-mca-geste="voir">Voir</button>';

  return '<div class="msg-carte-activite ' + (isMe ? "me" : "them") + '" data-ev="' + escapeHtml(id) + '">'
    + (entete ? '<div class="mca-entete">' + escapeHtml(entete) + '</div>' : '')
    + '<div class="mca-carte" role="button" tabindex="0" aria-label="Voir l\'activité" data-mca-geste="voir">' + corps + '</div>'
    + (statut ? '<div class="mca-statut">' + escapeHtml(statut) + '</div>' : '')
    + '<div class="mca-actions">' + actions + '</div>'
    + '</div>';
}

// Gestes des cartes SANS script dans le balisage (CSP). Un seul écouteur, en
// CAPTURE sur `document`, la même fonction nommée (addEventListener la
// déduplique : jamais deux appels par geste, quel que soit le nombre de
// rendus). La capture remplace l'ancien `event.stopPropagation()` de chaque
// onclick : le clic d'un geste ne descend ni ne remonte jusqu'à la bulle du
// message ou au fil (les écouteurs de `document` lui-même restent servis,
// comme avant). L'identifiant vient de la carte QUI CONTIENT le geste
// (`data-ev`, cloisonnement par carte) ; l'action, d'une liste FERMÉE. Entrée
// et Espace sur `.mca-carte` passent par le délégué clavier d'app-08, qui
// appelle `click()` : ils arrivent ici aussi.
function _clicCarteActivite(ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  // Le corps de la carte ouvre la fiche. Les autres gestes appartiennent
  // uniquement aux boutons de la rangée d'actions de cette carte.
  var el = t.closest(
    '#convFpThread .msg-carte-activite[data-ev] > div.mca-carte[data-mca-geste="voir"], ' +
    "#convFpThread .msg-carte-activite[data-ev] > .mca-actions > button.mca-btn[data-mca-geste]"
  );
  if (!el) return;
  var carte = el.closest(".msg-carte-activite");
  if (!carte) return;
  var geste = el.getAttribute("data-mca-geste");
  if (geste !== "inviter" && geste !== "going" && geste !== "maybe" && geste !== "voir") return;
  var id = carte.getAttribute("data-ev");
  if (!id) return;
  ev.stopPropagation();
  if (geste === "inviter") inviterAutresActivite(id);
  else if (geste === "voir") voirCarteActivite(id);
  else repondreCarteActivite(id, geste);
}
if (typeof document !== "undefined") document.addEventListener("click", _clicCarteActivite, true);

// Qui a été invité, vu de l'organisateur : ma mémoire d'envoi (cet appareil),
// plus l'interlocuteur d'un 1:1. En groupe, la mémoire SEULE : un membre retiré,
// bloqué ou refusé par le verdict n'a rien reçu, il ne doit pas rester « en
// attente » pour toujours (audit du 2026-11-23).
function _invitesDeLaCarte(ev, c) {
  var vus = {}, out = [];
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  function p(id) { if (id && id !== me && id !== "me" && !vus[id]) { vus[id] = 1; out.push(id); } }
  try { _eventInvitesSent(ev.id).forEach(p); } catch (e) {}
  if (c && !c.isGroup && c.userId) p(c.userId);
  return out;
}

function _decompteInvites(ev, ids) {
  var n = ids.length;
  if (!n) return "";
  var dans = function (l, id) { return (l || []).indexOf(id) > -1; };
  var vient = 0, hesite = 0, non = 0, attente = 0;
  ids.forEach(function (id) {
    if (dans(ev.attendees, id) || dans(ev.waitlist, id)) vient++;
    else if (dans(ev.maybes, id)) hesite++;
    else if (dans(ev.declined, id)) non++;
    else attente++;
  });
  var parts = [n + " invité" + (n > 1 ? "s" : "")];
  if (vient) parts.push(vient + " vien" + (vient > 1 ? "nent" : "t"));
  if (hesite) parts.push(hesite + " hésite" + (hesite > 1 ? "nt" : ""));
  if (non) parts.push(non + " ne vien" + (non > 1 ? "nent" : "t") + " pas");
  if (attente) parts.push(attente + " en attente");
  return parts.join(" · ");
}

// « Inviter d'autres » depuis la carte : la fenêtre d'invitation de la fiche.
function inviterAutresActivite(id) {
  id = String(id || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return;
  try { if (window.tel && tel.action) tel.action("invite_conv_autres", { v: 1 }); } catch (e) {}
  openEventInvite(id);
}

function voirCarteActivite(id) {
  id = String(id || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return;
  var connue = false;
  try { connue = allEvents().some(function (e) { return e && e.id === id; }); } catch (e) {}
  if (connue) openEventDetails(id);
  else _ouvrirLienActivite(id);
}

// Réponse depuis la carte : le RSVP passe par `setEventRsvp` (seule porte,
// gardes d'authentification et d'admission comprises), puis une courte réponse
// part dans la conversation — la personne qui invite la voit tout de suite.
var _carteReponseEnCours = {};
async function repondreCarteActivite(id, rsvp) {
  id = String(id || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || (rsvp !== "going" && rsvp !== "maybe")) return;
  if (_carteReponseEnCours[id]) return;
  var convId = window._openedConvId;
  var ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e && e.id === id; });
  if (!ev) { voirCarteActivite(id); return; }
  if (rsvp === "going" && _eventIsFull(ev)) rsvp = "waitlist";
  var avant = myRsvp(id);
  if (avant === rsvp) return;
  _carteReponseEnCours[id] = true;
  try {
    await setEventRsvp(id, rsvp);
  } finally { delete _carteReponseEnCours[id]; }
  var apres = myRsvp(id);
  if (apres !== rsvp) return; // refus (compte, admission, réseau) : rien n'est dit à sa place
  var titre = "« " + String(ev.title || "l'activité").slice(0, 80) + " »";
  var msg = apres === "going" ? "✓ Je viens à " + titre + " !"
    : apres === "waitlist" ? "Je suis sur liste d'attente pour " + titre
    : "🤔 Peut-être pour " + titre;
  if (convId && typeof envoyerTexteConversation === "function") envoyerTexteConversation(convId, msg);
  try { if (window.tel && tel.action) tel.action("invite_conv_reponse", { v: 1, rsvp: apres }); } catch (e) {}
  _rafraichirFilOuvert();
}

function _rafraichirFilOuvert() {
  try {
    var convId = window._openedConvId;
    if (!convId || typeof renderConvFpThread !== "function") return;
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    if (c) renderConvFpThread(c, c.userName || c.groupName || "");
  } catch (e) { try { diagLog("carte activite rendu " + (e && e.message)); } catch (_) {} }
}

// ── Localisation : l'invariant est tenu par des TESTS, pas par une mutation ──
//
// Constat du 2026-08-23 : `events` est en LECTURE PUBLIQUE INTÉGRALE
// (`[SELECT] Lecture publique · using: true`), `lat`/`lng`/`address` comprises.
// Rien dans la table ne protège un point de rendez-vous.
//
// L'audit a établi que le fix GPS (`irlUserLocation`) ne sert qu'au filtre de
// distance et au recentrage de la carte : les coordonnées publiées viennent
// d'une adresse TAPÉE, du dictionnaire de villes ou d'un géocodage. L'invariant
// « la position de l'appareil ne part pas en base » tient donc déjà.
//
// ⚠️ UNE PREMIÈRE VERSION DE CE LOT LE « VERROUILLAIT » EN ARRONDISSANT DANS
// `_eventRow` TOUTE COORDONNÉE PROCHE DU FIX GPS (même cellule de 0,01°, soit
// ~1,1 km). C'était FAUX, et la contre-revue l'a arrêté avant la fusion :
// **la proximité n'est pas la provenance**. Un café choisi à l'autocomplétion
// à 300 m de chez soi tombe dans la même cellule que le fix GPS — ses
// coordonnées exactes, légitimes et explicitement choisies, étaient réécrites
// au centre de la cellule. On corrigeait un risque hypothétique en cassant le
// parcours IRL réel.
//
// Règle qui remplace la mutation : **ne jamais déduire la provenance d'une
// coordonnée de sa position**. Le jour où un parcours voudra publier la
// position de l'appareil, il devra porter une provenance EXPLICITE
// (`locationSource: "device"`) posée par ce parcours, plus un consentement
// utilisateur réel — et c'est ce chemin-là, et lui seul, qui sera zoné.
// D'ici là, `tests/e2e/irl-trust-safety.spec.js` tient l'invariant : le fix GPS
// n'entre jamais dans un payload d'événement, et un lieu choisi à quelques
// centaines de mètres reste EXACT.

