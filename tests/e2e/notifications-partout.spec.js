// ═════════════════════════════════════════════════════════════════════════
// « UNE NOTIFICATION POUR TOUT CE QUI SE PASSE DANS L'APP » (Benjamin, 2026-12-28)
//
// La moitié APPLICATION. Treize gestes ne prévenaient personne. L'app n'écrit toujours aucune
// de ces lignes (un compte ne peut pas prouver ce qu'il écrit) : au verdict POSITIF de la base,
// elle signale le geste au serveur, qui relit le fait et décide (tests/unit/lien-metier.test.mjs,
// E ① à ⑯). Ici :
//   ① chaque geste signale SON genre et SA référence, une fois l'écriture acceptée ;
//   ② une écriture refusée ne signale rien ; un visiteur non plus ; une coupure réessaie une fois ;
//   ③ répondre depuis une bobine prévient l'auteur du COMMENTAIRE, plus celui de la bobine ;
//   ④ toucher chaque notification ouvre ce dont elle parle — lu en base si le fil ne l'a pas ;
//   ⑤ réactiver une activité prévient les inscrits, comme l'annuler.
// ═════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MOI = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LEA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CHRIS = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

// Le faux client de notification-message.spec.js : membres posés par `defineProperty` (en CI,
// `functions` est un getter du vrai SDK), aucune requête ne part. `__refus[table]` refuse une écriture.
async function brancher(page) {
  await page.evaluate(([moi, lea, chris]) => {
    window.__ecrit = []; window.__signaux = []; window.__rpc = []; window.__refus = {}; window.__lignes = {}; window.__rpcRend = {}; window.__signalKo = 0;
    window._supaReal = true;
    MY_UID = moi;
    state.seed.users = (state.seed.users || []).filter((u) => u.id !== lea && u.id !== chris).concat([{ id: lea, name: "Léa" }, { id: chris, name: "Chris" }]);
    const poser = (nom, valeur) => Object.defineProperty(window.supa, nom, { value: valeur, configurable: true, writable: true });
    poser("from", function (table) {
      const q = {}, filtres = {};
      let ligne = null, unique = false;
      for (const m of ["select", "neq", "in", "order", "limit", "abortSignal", "is", "gte"]) q[m] = () => q;
      q.eq = (c, v) => { filtres[c] = v; return q; };
      q.single = q.maybeSingle = () => { unique = true; return q; };
      for (const m of ["insert", "upsert", "update"]) q[m] = (x) => { ligne = x; window.__ecrit.push({ table, geste: m, ligne: x }); return q; };
      q.delete = () => { window.__ecrit.push({ table, geste: "delete" }); ligne = {}; return q; };
      q.then = (ok, ko) => {
        const refus = ligne && window.__refus[table];
        let data = refus ? null : ligne ? [Object.assign({ id: "ligne_serveur", created_at: new Date().toISOString() }, Array.isArray(ligne) ? ligne[0] : ligne)] : (window.__lignes[table] || []).filter((l) => Object.keys(filtres).every((c) => !(c in l) || l[c] === filtres[c]));
        if (unique && data) data = data[0] || null;
        return Promise.resolve({ data, error: refus || null, status: refus ? 403 : 200 }).then(ok, ko);
      };
      return q;
    });
    poser("rpc", (nom, args) => { window.__rpc.push({ nom, args }); return Promise.resolve(window.__rpcRend[nom] || { data: null, error: { code: "PGRST202", message: "absente" } }); });
    poser("functions", { invoke: (n, o) => {
      const corps = (o && o.body) || {};
      if (corps.type === "evenement") { window.__signaux.push(Object.assign({ fonction: n }, corps)); if (window.__signalKo > 0) { window.__signalKo--; return Promise.resolve({ data: null, error: { message: "Failed to send a request" } }); } }
      return Promise.resolve({ data: { ok: true }, error: null });
    } });
    window.supaEnsureProfileExists = async () => true;
    // L'enveloppe des médias (session, réservation) a ses suites : ici, une publication sans média,
    // et la base seule dit si elle est acceptée.
    passioMediaProteges = Object.assign({}, passioMediaProteges, {
      capture: () => ({ uid: MY_UID, epoch: 1 }), courant: () => true, envoyer: async () => null, appliquerEnvoi: () => {},
      avecSession: (f) => f({ signal: undefined }), verifierParent: async (t, attendu, r) => !(r && r.error),
    });
  }, [MOI, LEA, CHRIS]);
}
const signaux = (page) => page.evaluate(() => window.__signaux);
const demarrer = async (page) => { await bootOnboarded(page); await brancher(page); };

test("① une réponse signale son identifiant et les personnes NOMMÉES ; une épingle, un j'aime et un retrait d'épingle non", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async () => {
    await supaEcrireInteraction("c1", "p1", "reply", "tu viens @Léa ?");
    await supaEcrireInteraction("c1", "p1", "pin", "1");
    await supaEcrireInteraction("c1", "p1", "pin", "0");
    await supaEcrireInteraction("c1", "p1", "emoji", "❤️");
    return { ecrit: window.__ecrit.map((e) => e.ligne), signaux: window.__signaux };
  });
  expect(r.signaux).toEqual([
    { fonction: "notify-call", type: "evenement", genre: "reponse", refId: r.ecrit[0].id, cibles: [LEA] },
    { fonction: "notify-call", type: "evenement", genre: "epingle", refId: r.ecrit[1].id },
  ]);
  expect(r.ecrit[0].id).toMatch(/^ci_/);
  // Ni le texte de la réponse, ni un destinataire libre ne partent d'ici.
  expect(JSON.stringify(r.signaux)).not.toContain("tu viens");
});

test("① bis — story commentée, groupe, réaction à un message, activité publiée : chacun son genre et sa référence", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async ([lea, chris]) => {
    const pris = async (f) => { window.__signaux = []; const rendu = await f(); await new Promise((x) => setTimeout(x, 0)); return { rendu, s: window.__signaux.map(({ genre, refId, cibles }) => [genre, refId, cibles || null]) }; };
    const out = {};
    out.story = await pris(() => supaStoryCommenter("st1", "bravo"));
    out.groupe = await pris(() => supaCreateGroup("Rando", [lea, chris], null, {}));
    window.__ecrit = [];
    out.reaction = await pris(() => _sendReaction("conv_1", "msg_9", "🔥", "add"));
    out.rx = window.__ecrit[0].ligne.id;
    out.reactionRetiree = await pris(() => _sendReaction("conv_1", "msg_9", "🔥", "remove"));
    const passion = currentProfile().passion;
    const ev = (id, x) => Object.assign({ id, title: "Atelier", passion, date: Date.now() + 864e5, city: "Annecy" }, x);
    out.activite = await pris(() => supaPublishEvent(ev("ev_a")));
    out.privee = await pris(() => supaPublishEvent(ev("ev_p", { visibilite: "privee" })));
    out.serie = await pris(async () => { await supaPublishEvent(ev("ev_1", { seriesId: "s" })); await supaPublishEvent(ev("ev_2", { seriesId: "s" })); });
    return out;
  }, [LEA, CHRIS]);
  expect(r.story.s).toEqual([["story_commentaire", "ligne_serveur", null]]);
  expect(r.groupe.s).toEqual([["groupe", r.groupe.rendu, [LEA, CHRIS]]]);
  expect(r.reaction.s).toEqual([["message_reaction", r.rx, null]]);
  expect(r.reactionRetiree.s).toEqual([]);
  expect(r.activite.rendu, "l'activité est publiée").toBe(true);
  expect(r.activite.s).toEqual([["activite", "ev_a", null]]);
  expect(r.privee.s, "une activité privée ne s'annonce pas").toEqual([]);
  expect(r.serie.s, "une série : une annonce").toEqual([["activite", "ev_1", null]]);
});

test("① ter — un refus de participation, une place donnée depuis la file : l'avis écrit par la base sonne tout de suite", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async (lea) => {
    window.__rpcRend = { valider_participant: { data: true, error: null }, promouvoir_attente: { data: { ok: true, anonyme: true }, error: null } };
    await repondreDemandeParticipation("ev_1", lea, "n_1", false);
    await supaPromoteFromWaitlist("ev_2", null, { auto: true });
    return window.__signaux.map((s) => [s.genre, s.refId]);
  }, LEA);
  expect(r).toEqual([["avis", "ev_1"], ["avis", "ev_2"]]);
});

test("① quater — une publication ne se signale qu'une fois EN BASE ; quitter une activité prévient l'organisation", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async (lea) => {
    const out = {};
    // Le point de sortie commun des publications : `ok` seulement quand la base a confirmé.
    out.rendu = await _publierAvecEssais({ id: "post_1", text: "coucou", passion: currentProfile().passion, createdAt: Date.now() }, 1);
    out.publication = window.__signaux.map((s) => [s.genre, s.refId]);
    window.__signaux = [];
    out.story = await _envoyerStory({ id: "story_1", text: "x", overlays: null });
    out.storySignal = window.__signaux.map((s) => [s.genre, s.refId]);
    window.__signaux = [];
    const ev = { id: "ev_9", title: "Rando", date: Date.now() + 864e5, status: "active", fromSupabase: true, organizerId: lea, authorId: lea, attendees: [MY_UID], maybes: [], waitlist: [] };
    state.seed.events = [ev].concat(state.seed.events || []);
    state.user.eventRsvp = { ev_9: "going" }; state.user.joinedEvents = ["ev_9"];
    window.supaLeaveEvent = async () => true;
    window._promoteNextWaitlisted = async () => {};
    await setEventRsvp("ev_9", null);
    out.depart = window.__signaux.map((s) => [s.genre, s.refId]);
    return out;
  }, LEA);
  expect([r.rendu, r.story]).toEqual([true, true]);
  expect(r.publication).toEqual([["publication", "post_1"]]);
  expect(r.storySignal).toEqual([["story", "story_1"]]);
  expect(r.depart).toEqual([["depart", "ev_9"]]);
});

test("① quinquies — membre ajouté, votes, « peut-être », invité et participant retirés, activité supprimée : chacun son signal", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async (lea) => {
    const pris = async (f) => { window.__signaux = []; await f(); await new Promise((x) => setTimeout(x, 20)); return window.__signaux.map(({ genre, refId, cibles }) => [genre, refId, cibles || null]); };
    const out = {};
    const convs = getConversations();
    convs.unshift({ id: "conv_g", isGroup: true, groupName: "Rando", createdBy: MY_UID, userIds: [MY_UID], messages: [], lastAt: Date.now() });
    saveConversationsNow();
    out.membre = await pris(() => addGroupMember("conv_g", lea));

    // Un vote : la visionneuse pour une story, le lecteur pour une bobine.
    const bouton = '<div class="st-sondage"><button data-choix="1">B</button></div>';
    const overlays = document.getElementById("storyOverlays");
    document.getElementById("storyViewer").classList.add("active");
    overlays.innerHTML = bouton;
    storyGroups = [{ authorId: lea, stories: [{ id: "st_v", authorId: lea, fromSupabase: true }] }]; storyGroupIdx = 0; storyItemIdx = 0;
    out.voteStory = await pris(() => storyVoterSondage(overlays.querySelector("button")));
    document.getElementById("storyViewer").classList.remove("active"); overlays.innerHTML = "";
    const liste = document.getElementById("reelsList"), items = reelsState.items;
    liste.innerHTML = '<div class="reel-item" data-post-id="bob_v">' + bouton + "</div>";
    reelsState.open = true; reelsState.items = [{ id: "bob_v", authorId: lea, fromSupabase: true, isReel: true }];
    out.voteBobine = await pris(() => bobineVoterSondage(liste.querySelector("button")));
    window.__refus = { bobine_sondage_votes: { code: "23505" } };
    liste.innerHTML = '<div class="reel-item" data-post-id="bob_v">' + bouton + "</div>";
    out.dejaVote = await pris(() => bobineVoterSondage(liste.querySelector("button")));
    window.__refus = {}; reelsState.open = false; reelsState.items = items; liste.innerHTML = "";

    // Passer de « je viens » à « peut-être » est un départ ; quitter un « peut-être » n'en est pas un.
    const ev = (id, x) => Object.assign({ id, title: "Rando", date: Date.now() + 864e5, status: "active", fromSupabase: true, organizerId: lea, authorId: lea, attendees: [], maybes: [], waitlist: [] }, x);
    state.seed.events = [ev("ev_v", { attendees: [MY_UID] }), ev("ev_m", { maybes: [MY_UID] }), ev("ev_d", { organizerId: MY_UID, authorId: MY_UID, attendees: [lea] })].concat(state.seed.events || []);
    state.user.eventRsvp = { ev_v: "going", ev_m: "maybe" }; state.user.joinedEvents = ["ev_v"];
    window.supaSetEventRsvp = async () => true; window.supaLeaveEvent = async () => true; window._promoteNextWaitlisted = async () => {};
    out.peutEtre = await pris(() => setEventRsvp("ev_v", "maybe"));
    out.quitteUnPeutEtre = await pris(() => setEventRsvp("ev_m", null));

    // Les avis que la BASE écrit : invitation retirée, participant retiré, activité supprimée.
    window.__rpcRend = { retirer_invite_activite: { data: true, error: null }, valider_participant: { data: true, error: null } };
    out.invite = await pris(() => supaRetirerInviteActivite("ev_i", lea));
    out.retire = await pris(() => validerEventParticipant("ev_p", lea, false, false));
    window.confirmerAction = async () => true; window.supaDeleteEvent = async () => true; window.PassioPaiements = null;
    out.supprimee = await pris(() => deleteEventConfirm("ev_d"));
    return out;
  }, LEA);
  expect(r).toEqual({
    membre: [["groupe", "conv_g", [LEA]]],
    voteStory: [["vote", "st_v", null]], voteBobine: [["vote", "bob_v", null]], dejaVote: [],
    peutEtre: [["depart", "ev_v", null]], quitteUnPeutEtre: [],
    invite: [["avis", "ev_i", null]], retire: [["avis", "ev_p", null]], supprimee: [["avis", "ev_d", null]],
  });
});

test("② une écriture REFUSÉE ne signale rien ; un visiteur non plus ; la coupure se tait", async ({ page }) => {
  await demarrer(page);
  const n = await page.evaluate(async () => {
    const compte = async (f) => { window.__signaux = []; await f(); await new Promise((x) => setTimeout(x, 0)); return window.__signaux.length; };
    const out = {};
    window.__refus = { comment_interactions: { code: "42501" }, story_comments: { code: "42501" }, conv_messages: { code: "42501" }, events: { code: "42501" }, posts: { code: "42501", message: "rls" } };
    out.reponse = await compte(() => supaEcrireInteraction("c", "p", "reply", "x"));
    out.story = await compte(() => supaStoryCommenter("s", "x"));
    out.reaction = await compte(() => _sendReaction("c", "m", "🔥", "add"));
    out.activite = await compte(() => supaPublishEvent({ id: "e", title: "x", passion: currentProfile().passion, date: Date.now() + 864e5 }));
    out.publication = await compte(() => _publierAvecEssais({ id: "p", text: "x", passion: currentProfile().passion, createdAt: Date.now() }, 1));
    window.__refus.stories = { code: "42501" };
    out.maStory = await compte(() => _envoyerStory({ id: "st", text: "x" }));
    window.__refus = {};
    window.PASSIO_EVENEMENTS_PUSH = false;
    out.coupee = await compte(() => supaEcrireInteraction("c", "p", "reply", "x"));
    delete window.PASSIO_EVENEMENTS_PUSH;
    MY_UID = "u_visiteur";
    out.visiteur = await compte(() => _signalerEvenement("publication", "p"));
    return out;
  });
  expect(n).toEqual({ reponse: 0, story: 0, reaction: 0, activite: 0, publication: 0, maStory: 0, coupee: 0, visiteur: 0 });
});

test("② bis — réseau coupé : un seul réessai, sous le même compte", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async (chris) => {
    EVENEMENT_REESSAI_MS = 60;
    const out = {};
    window.__signalKo = 1;
    out.reussi = await _signalerEvenement("story", "s1"); out.essais = window.__signaux.length;
    window.__signaux = []; window.__signalKo = 5;
    out.abandon = await _signalerEvenement("story", "s2"); out.essaisAbandon = window.__signaux.length;
    window.__signaux = []; window.__signalKo = 1;
    const p = _signalerEvenement("story", "s3"); MY_UID = chris;
    out.autreCompte = await p; out.essaisAutreCompte = window.__signaux.length;
    return out;
  }, CHRIS);
  expect(r).toEqual({ reussi: true, essais: 2, abandon: false, essaisAbandon: 2, autreCompte: false, essaisAutreCompte: 1 });
});

test("③ depuis une bobine : une réponse prévient l'auteur du COMMENTAIRE, un commentaire celui de la bobine", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async ([lea, chris]) => {
    window._enqueueCommentSync = (op) => { window.__file = (window.__file || []).concat([op.notif]); };
    state.supabasePosts = [{ id: "bob", authorId: chris, fromSupabase: true, isReel: true, comments: [{ id: "c_lea", authorId: lea, text: "wow" }, { id: "c_moi", authorId: MY_UID, text: "moi" }, { id: "c_demo", authorId: "u_demo", text: "démo" }] }];
    _envoyerCommentaireBobine("bob", { type: "post_comment", commentId: "n1", nodeId: "n1", text: "a" });
    for (const parentId of ["c_lea", "c_moi", "c_demo"]) _envoyerCommentaireBobine("bob", { type: "reply", parentId, nodeId: "r", text: "b" });
    return window.__file;
  }, [LEA, CHRIS]);
  expect(r).toEqual([{ to: CHRIS, kind: "comment", text: "a commenté ta bobine" }, { to: LEA, kind: "comment", text: "a répondu à ton commentaire" }, null, null]);
});

test("④ chaque notification a son emoji et ouvre ce dont elle parle", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(([lea]) => {
    const ouvert = [];
    window.openPost = (id) => ouvert.push("publication " + id);
    window.openConversation = (id) => ouvert.push("conversation " + id);
    window._ouvrirLienActivite = (id) => { ouvert.push("activité " + id); return true; };
    window.openStoryGroup = (id) => ouvert.push("stories " + id);
    state.supabasePosts = [{ id: "p1", authorId: lea, fromSupabase: true, comments: [] }];
    state.seed.stories = [{ id: "st1", authorId: lea, createdAt: Date.now() }];
    state.seed.events = [{ id: "ev1", title: "Rando", date: Date.now() + 864e5 }];
    const cas = { repost: "p1", repost_story: "p1", new_post: "p1", new_reel: "p1", comment_pin: "p1", poll_vote: "p1", message_reaction: "conv_1", group_add: "grp_1", event_new: "ev1", event_share: "ev1", event_leave: "ev1", new_story: "st1", story_comment: "st1" };
    return Promise.all(Object.keys(cas).map(async (kind) => {
      openNotifTarget({ id: "n_" + kind, kind, refId: cas[kind], fromId: lea, text: "x" });
      await new Promise((x) => setTimeout(x, 0));
    })).then(() => ({ ouvert, sansEmoji: Object.keys(cas).filter((k) => k !== "new_story" && _notifEmoji(k) === "✨") }));
  }, [LEA]);
  expect(r.sansEmoji).toEqual([]);
  expect(r.ouvert.sort()).toEqual([
    "activité ev1", "activité ev1", "activité ev1", "conversation conv_1", "conversation grp_1",
    "publication p1", "publication p1", "publication p1", "publication p1", "publication p1", "publication p1", "stories " + LEA, "stories " + LEA,
  ].sort());
});

test("④ bis — la cible n'est pas dans le fil : elle est cherchée en base ; une réponse sous une activité ouvre l'activité ; disparue, on le dit et la cloche reste", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async ([lea]) => {
    const ouvert = [], dit = [];
    window.openPost = (id) => ouvert.push("publication " + id);
    window._ouvrirLienActivite = (id) => { ouvert.push("activité " + id); return true; };
    window.toast = (m) => dit.push(String(m));
    window.rafraichirBandeauStories = async () => {};
    window._lienPartageChercherPost = async (id) => { if (id === "loin") state.supabasePosts = [{ id: "loin", authorId: lea, fromSupabase: true }]; };
    state.supabasePosts = []; state.seed.stories = [];
    window.__lignes = { events: [{ id: "ev_loin" }] };
    openNotifications();
    const toucher = async (kind, refId, text) => { openNotifTarget({ id: "n", kind, refId, fromId: lea, text: text || "Léa a répondu à ton commentaire" }); await new Promise((x) => setTimeout(x, 30)); };
    const cloche = () => document.getElementById("modalBackdrop").classList.contains("active");
    await toucher("comment", "disparue");
    const clocheApresAbsente = cloche();
    await toucher("new_story", "expiree");
    await toucher("comment", "ev_loin");
    await toucher("mention", "ev_loin", "Léa t'a mentionné dans la discussion de <b>Rando</b>");
    await toucher("comment", "loin");
    return { ouvert, dit, clocheApresAbsente, clocheALaFin: cloche() };
  }, [LEA]);
  expect(r.ouvert).toEqual(["activité ev_loin", "activité ev_loin", "publication loin"]);
  expect(r.dit[0]).toContain("Publication introuvable");
  expect(r.dit[1]).toContain("24 h");
  expect(r.dit).toHaveLength(2);
  expect(r.clocheApresAbsente).toBe(true);
  expect(r.clocheALaFin).toBe(false);
});

test("⑤ réactiver une activité annulée prévient les inscrits, avec une phrase qui suit le nom de l'organisation", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async ([lea]) => {
    window.supaCancelEvent = async () => true;
    window.__rpcRend = { prevenir_inscrits_activite: { data: { ok: true, destinataires: 1, prevenues: 1 }, error: null } };
    state.userEvents = [{ id: "ev_x", title: "Rando", date: Date.now() + 864e5, status: "cancelled", organizerId: MY_UID, authorId: MY_UID, attendees: [MY_UID, lea], fromSupabase: true }];
    await toggleCancelEvent("ev_x");
    return window.__rpc.filter((x) => x.nom === "prevenir_inscrits_activite").map((x) => [x.args.p_event_id, x.args.p_genre, x.args.p_message]);
  }, [LEA]);
  expect(r).toEqual([["ev_x", "event_update", "a réactivé « Rando » : l'activité a de nouveau lieu"]]);
});
