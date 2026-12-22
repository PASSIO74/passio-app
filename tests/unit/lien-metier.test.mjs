// MSG-04 — le lien métier d'une push (supabase/functions/_shared/lien-metier.js).
//
// Le fichier testé est CELUI que Deno déploie dans `notify-call`. Le client
// Supabase est un FAUX scripté : chaque `from(table)` rend un constructeur qui
// mémorise ses filtres et résout depuis un jeu de lignes en mémoire — assez
// pour prouver la RÈGLE (quel lien ouvre la push, quel texte part), pas le SQL.
//   ① ② appel : 1:1 commune → ok ; groupe seul, aucune conversation, tiers → refus
//   ③ ④ notification : ligne récente de moi vers lui → ok, texte de LA LIGNE
//        (entités décodées) ; ligne ancienne, ligne d'un autre, ligne vers un
//        autre → refus
//   ⑤ identité : profil lu en base, bornée ; ligne absente → repli neutre
//   ⑥ une erreur de lecture est un REFUS (fail-closed), jamais une push
//   ⑦ decoderEntites : les cinq entités d'escapeHtml, et rien d'autre
import { test } from "node:test";
import assert from "node:assert/strict";
import { decoderEntites, identiteAppelant, lienAppel, lienNotification, lienEvenement, lignesDiffusion, MAX_LIGNES_DIFFUSION } from "../../supabase/functions/_shared/lien-metier.js";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const T0 = Date.parse("2026-09-14T10:00:00Z");

/** Faux client : `tables` = { nom: [lignes] } ; `pannes` = tables qui rendent une erreur. */
function fauxAdmin(tables, pannes = []) {
  return {
    from(table) {
      const filtres = [];
      let limite = null, ordre = null;
      const exec = () => {
        if (pannes.includes(table)) return { data: null, error: { message: "panne " + table } };
        let rows = (tables[table] || []).filter((r) => filtres.every((f) => f(r)));
        if (ordre) rows = rows.slice().sort((x, y) => (x[ordre.col] < y[ordre.col] ? 1 : -1) * (ordre.asc ? -1 : 1));
        if (limite != null) rows = rows.slice(0, limite);
        return { data: rows, error: null };
      };
      const b = {
        select() { return b; },
        eq(col, v) { filtres.push((r) => r[col] === v); return b; },
        in(col, vals) { filtres.push((r) => vals.includes(r[col])); return b; },
        gte(col, v) { filtres.push((r) => String(r[col]) >= String(v)); return b; },
        is(col, v) { filtres.push((r) => (r[col] == null ? null : r[col]) === v); return b; },
        order(col, o) { ordre = { col, asc: !!(o && o.ascending) }; return b; },
        limit(n) { limite = n; return b; },
        maybeSingle() { const r = exec(); return Promise.resolve({ data: r.error ? null : (r.data[0] || null), error: r.error }); },
        then(res, rej) { return Promise.resolve(exec()).then(res, rej); },
      };
      return b;
    },
  };
}

const BASE = {
  profiles: [{ id: A, username: "Ben'j <b>x</b>", emoji: "🎸" }],
  conversations: [{ id: "dm_ab", is_group: false }, { id: "grp_abc", is_group: true }],
  conv_members: [
    { conv_id: "dm_ab", user_id: A }, { conv_id: "dm_ab", user_id: B },
    { conv_id: "grp_abc", user_id: A }, { conv_id: "grp_abc", user_id: B }, { conv_id: "grp_abc", user_id: C },
  ],
  notifications: [
    { from_id: A, user_id: B, kind: "message", content: "Ben&#39;j t&#39;a envoyé un message", created_at: new Date(T0 - 30_000).toISOString() },
    { from_id: A, user_id: C, kind: "like", content: "vieille", created_at: new Date(T0 - 3_600_000).toISOString() },
    { from_id: B, user_id: C, kind: "follow", content: "B te suit", created_at: new Date(T0 - 10_000).toISOString() },
  ],
};

test("① appel : une conversation 1:1 commune ouvre la push", async () => {
  assert.equal((await lienAppel(fauxAdmin(BASE), A, B)).ok, true);
});

test("② appel : un groupe commun ne suffit pas, ni l'absence de conversation, ni un tiers", async () => {
  // A et C ne partagent que le groupe.
  assert.equal((await lienAppel(fauxAdmin(BASE), A, C)).ok, false);
  // Un compte sans aucune conversation.
  assert.equal((await lienAppel(fauxAdmin(BASE), "dddddddd-dddd-4ddd-8ddd-dddddddddddd", B)).ok, false);
  // Le pair n'est dans aucune de mes conversations.
  const sansB = { ...BASE, conv_members: BASE.conv_members.filter((m) => m.user_id !== B) };
  assert.equal((await lienAppel(fauxAdmin(sansB), A, B)).ok, false);
});

test("③ notification : une ligne récente de moi vers lui ouvre la push, avec SON texte décodé", async () => {
  const r = await lienNotification(fauxAdmin(BASE), A, B, T0);
  assert.equal(r.ok, true);
  assert.equal(r.texte, "Ben'j t'a envoyé un message");
  assert.equal(r.kind, "message");
});

test("④ notification : ligne trop ancienne, ligne d'un autre émetteur, ligne vers un autre → refus", async () => {
  assert.equal((await lienNotification(fauxAdmin(BASE), A, C, T0)).ok, false, "1 h : hors fenêtre");
  assert.equal((await lienNotification(fauxAdmin(BASE), A, C, T0 - 3_599_000)).ok, true, "…mais dans la fenêtre à l'époque");
  assert.equal((await lienNotification(fauxAdmin(BASE), C, B, T0)).ok, false, "C n'a rien écrit vers B");
  assert.equal((await lienNotification(fauxAdmin(BASE), B, A, T0)).ok, false, "B n'a rien écrit vers A (sa ligne va vers C)");
});

test("⑤ identité : lue en base et bornée ; ligne absente → repli neutre", async () => {
  const idn = await identiteAppelant(fauxAdmin(BASE), A);
  assert.equal(idn.name, "Ben'j <b>x</b>"); // brut : c'est l'OS qui affiche, pas du HTML
  assert.equal(idn.emoji, "🎸");
  const long = { profiles: [{ id: A, username: "x".repeat(200), emoji: "🎸🎸🎸🎸🎸🎸🎸🎸🎸🎸" }] };
  const b = await identiteAppelant(fauxAdmin(long), A);
  assert.equal(Array.from(b.name).length, 60);
  assert.equal(Array.from(b.emoji).length, 8);
  assert.deepEqual(await identiteAppelant(fauxAdmin({ profiles: [] }), A), { name: "Quelqu'un", emoji: "📞" });
});

test("⑥ une erreur de lecture est un refus, jamais une push", async () => {
  assert.equal((await lienAppel(fauxAdmin(BASE, ["conv_members"]), A, B)).ok, false);
  assert.equal((await lienAppel(fauxAdmin(BASE, ["conversations"]), A, B)).ok, false);
  assert.equal((await lienNotification(fauxAdmin(BASE, ["notifications"]), A, B, T0)).ok, false);
  // L'identité, elle, replie : un nom manquant ne doit pas empêcher un appel légitime.
  assert.deepEqual(await identiteAppelant(fauxAdmin(BASE, ["profiles"]), A), { name: "Quelqu'un", emoji: "📞" });
});

test("⑦ decoderEntites : les cinq entités d'escapeHtml, dans le bon ordre", () => {
  assert.equal(decoderEntites("a &amp;lt; b"), "a &lt; b"); // &amp; décodé en dernier : pas de double décodage
  assert.equal(decoderEntites("&lt;b&gt; &quot;x&quot; &#39;y&#x27;"), "<b> \"x\" 'y'");
  assert.equal(decoderEntites(null), "");
});

// ── MSG-04, second étage (contre-revue Astra, 2026-09-15) : la ligne
// `notifications` est écrite par l'appelant lui-même et ne prouve rien. Une
// push n'est envoyée que si l'ÉVÉNEMENT MÉTIER existe en base et lie les deux
// comptes. Le faux admin ci-dessus suffit : `select().eq().limit()`.
const t = (s) => new Date(T0 - s * 1000).toISOString();
const EVT = {
  ...BASE,
  posts: [{ id: "post_b", author_id: B }, { id: "post_c", author_id: C }],
  profiles: [...BASE.profiles, { id: B, username: "Léa", emoji: "🌿" }, { id: C, username: "Chris", emoji: "🎿" }],
  post_likes: [{ post_id: "post_b", user_id: A }],
  // ⚠️ Les commentaires portent leur TEXTE : c'est lui qui dit QUI est mentionné.
  post_comments: [
    { id: "cm1", post_id: "post_b", author_id: A, content: "beau spot @Léa tu viens ?", created_at: t(30) },
    { id: "cm_quelconque", post_id: "post_b", author_id: A, content: "joli !", created_at: t(25) },
    { id: "cm_vieux", post_id: "post_c", author_id: A, content: "@Léa", created_at: t(7200) },
  ],
  conv_messages: [{ id: "m1", conv_id: "dm_ab", from_id: A, created_at: t(20) }, { id: "m_vieux", conv_id: "grp_abc", from_id: A, created_at: t(7200) }],
  events: [{ id: "ev1", author_id: B, organizer_id: B, co_organizers: [] }, { id: "ev_a", author_id: A, organizer_id: A, co_organizers: [] }],
  event_attendees: [{ event_id: "ev1", user_id: A, created_at: t(40), rated_at: null }, { event_id: "ev_a", user_id: B, created_at: t(9000) }],
  event_comments: [{ id: "ec1", event_id: "ev1", author_id: A, created_at: t(10) }],
  video_lives: [{ id: "live1", author_id: A, started_at: t(60) }],
  follows: [{ follower_id: B, following_id: A, status: "accepted" }],
};

test("⑧ ASTRA (RÉINJECTION) : une notification fabriquée SANS événement métier ne pousse rien", async () => {
  // Sur le code du 14/09 : la ligne `notifications` suffisait.
  const sans = { ...EVT, post_likes: [], post_comments: [], conv_messages: [] };
  assert.equal((await lienEvenement(fauxAdmin(sans), "like", A, B, "post_b", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin(sans), "comment", A, B, "post_b", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin(sans), "message", A, B, "dm_ab", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "genre_inventé", A, B, "x", T0)).ok, false, "genre inconnu : refus");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "like", A, B, "", T0)).ok, false, "ref_id absent : refus");
});

test("⑨ message : un message récent de l'appelant dans une conversation du destinataire — et pas ailleurs", async () => {
  assert.equal((await lienEvenement(fauxAdmin(EVT), "message", A, B, "dm_ab", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "message", A, C, "dm_ab", T0)).ok, false, "C n'est pas membre de dm_ab");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "message", A, B, "grp_abc", T0)).ok, false, "le message du groupe est trop vieux");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "message", B, A, "dm_ab", T0)).ok, false, "B n'a rien écrit");
});

test("⑩ like / comment : sur une publication DU destinataire, par l'appelant, récemment", async () => {
  assert.equal((await lienEvenement(fauxAdmin(EVT), "like", A, B, "post_b", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "like", A, C, "post_b", T0)).ok, false, "C n'est pas l'auteur");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "comment", A, B, "post_b", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "comment", A, C, "post_c", T0)).ok, false, "commentaire trop vieux");
  // ⚠️ ASTRA-24 : « le commentaire récent suffit » était ce que mesurait cette
  // ligne, et c'était le défaut. Il faut désormais que le commentaire DÉSIGNE B.
  assert.equal((await lienEvenement(fauxAdmin(EVT), "mention", A, B, "post_b", T0)).ok, true, "mention : le commentaire nomme @Léa");
});

test("⑪ activités : participant → organisateur, organisateur → inscrit, invitation via une conversation 1:1", async () => {
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_join", A, B, "ev1", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_join", A, C, "ev1", T0)).ok, false, "C n'organise pas ev1");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_comment", A, B, "ev1", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_update", A, B, "ev_a", T0)).ok, true, "B est inscrit à ev_a");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_update", A, C, "ev_a", T0)).ok, false, "C n'est pas inscrit");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_update", B, A, "ev_a", T0)).ok, false, "B n'organise pas ev_a");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_invite", A, B, "ev_a", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "event_invite", A, C, "ev_a", T0)).ok, false, "C : ni inscrit, ni conversation 1:1 avec A");
});

test("⑫ live et abonnements : un live récent vers un abonné ; une ligne follows entre eux", async () => {
  assert.equal((await lienEvenement(fauxAdmin(EVT), "live_video", A, B, "live1", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "live_video", A, C, "live1", T0)).ok, false, "C ne suit pas A");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "follow", B, A, "", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(EVT), "follow_accept", A, B, "", T0)).ok, true, "dans l'autre sens aussi");
  assert.equal((await lienEvenement(fauxAdmin(EVT), "follow", A, C, "", T0)).ok, false);
});

test("⑬ une lecture en erreur est un refus, jamais une push", async () => {
  assert.equal((await lienEvenement(fauxAdmin(EVT, ["post_likes"]), "like", A, B, "post_b", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin(EVT, ["conv_members"]), "message", A, B, "dm_ab", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin(EVT, ["events"]), "event_join", A, B, "ev1", T0)).ok, false);
});

test("⑭ lienNotification rend aussi le ref_id de la ligne, pour l'événement", async () => {
  const admin = fauxAdmin({ notifications: [{ from_id: A, user_id: B, kind: "like", content: "x", ref_id: "post_b", created_at: t(5) }] });
  const r = await lienNotification(admin, A, B, T0);
  assert.equal(r.ok, true); assert.equal(r.refId, "post_b");
});

// ═══════════════════════════════════════════════════════════════════════════
// ASTRA-24 — UNE MENTION SANS DESTINATAIRE N'EST PAS UNE MENTION
//
// Le défaut : la branche « commentaire » n'exigeait que le commentaire de
// l'APPELANT sur `ref_id`, et ne regardait jamais `toUserId`. Combiné à la RLS
// de `notifications` (mesurée en production le 15/09 : tout compte peut écrire
// une ligne vers n'importe qui, avec le texte de son choix, du moment qu'il
// n'est pas bloqué), cela rendait le TEXTE LIBRE de push à un inconnu : la
// seule marche restante était ce lien métier.
// ═══════════════════════════════════════════════════════════════════════════
test("⑬ ASTRA-24 (RÉINJECTION) : commenter une publication ne permet pas de « mentionner » n'importe qui", async () => {
  // C n'est nommé dans aucun commentaire de A — sur le code d'avant, ce cas
  // passait, et A pouvait faire afficher son texte sur l'écran de C.
  assert.equal((await lienEvenement(fauxAdmin(EVT), "mention", A, C, "post_b", T0)).ok, false,
    "le destinataire n'est désigné par aucun commentaire");
  // Et la RAISON doit dire ce qui manque, pas laisser croire à un commentaire absent.
  const v = await lienEvenement(fauxAdmin(EVT), "mention", A, C, "post_b", T0);
  assert.match(v.raison, /DÉSIGNANT/, "un refus muet ou trompeur envoie enquêter à côté");
});

test("⑬ bis la mention légitime passe, y compris noyée dans d'autres commentaires", async () => {
  // Le commentaire qui mentionne n'est PAS le plus récent de A sur ce fil
  // (`cm_quelconque` l'est). Un `.limit(1)` sans `order` en aurait privé A au
  // hasard du plan : une garde intermittente se lit comme une panne.
  assert.equal((await lienEvenement(fauxAdmin(EVT), "mention", A, B, "post_b", T0)).ok, true);
  // Même règle que le client : insensible à la casse, sous-chaîne.
  const casse = { ...EVT, post_comments: [{ id: "x", post_id: "post_b", author_id: A, content: "salut @léa", created_at: t(10) }] };
  assert.equal((await lienEvenement(fauxAdmin(casse), "mention", A, B, "post_b", T0)).ok, true, "@léa vaut @Léa, comme côté client");
  // Le nom SANS l'arobase n'est pas une mention.
  const sansArobase = { ...EVT, post_comments: [{ id: "x", post_id: "post_b", author_id: A, content: "Léa était là", created_at: t(10) }] };
  assert.equal((await lienEvenement(fauxAdmin(sansArobase), "mention", A, B, "post_b", T0)).ok, false);
  // Un commentaire qui mentionne mais qui est TROP VIEUX ne rouvre rien.
  const vieux = { ...EVT, post_comments: [{ id: "x", post_id: "post_b", author_id: A, content: "@Léa", created_at: t(7200) }] };
  assert.equal((await lienEvenement(fauxAdmin(vieux), "mention", A, B, "post_b", T0)).ok, false);
});

test("⑬ ter fail-closed : un destinataire sans nom, ou une lecture en panne, ne pousse rien", async () => {
  // Sans `username`, aucune mention ne peut le désigner : on refuse plutôt que
  // de laisser passer « pas de nom, donc pas de contrainte ».
  const anonyme = { ...EVT, profiles: [...BASE.profiles, { id: B, username: "", emoji: "🌿" }] };
  assert.equal((await lienEvenement(fauxAdmin(anonyme), "mention", A, B, "post_b", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin(EVT, ["profiles"]), "mention", A, B, "post_b", T0)).ok, false, "lecture profiles en panne : refus");
  assert.equal((await lienEvenement(fauxAdmin(EVT, ["post_comments"]), "mention", A, B, "post_b", T0)).ok, false, "lecture commentaires en panne : refus");
});

test("⑭ la mention EN GROUPE reste gouvernée par l'appartenance, et c'est un choix écrit", async () => {
  // Elle n'exige pas que le message nomme la personne : dans un groupe, les
  // deux comptes peuvent déjà s'écrire, donc la push n'ouvre aucun canal neuf.
  // Le nom affiché d'un membre (`_groupMemberName`) n'est pas `profiles.username` :
  // exiger la concordance REFUSERAIT des mentions légitimes.
  const grp = { ...EVT, conv_messages: [{ id: "m", conv_id: "grp_abc", from_id: A, content: "coucou", created_at: t(20) }] };
  assert.equal((await lienEvenement(fauxAdmin(grp), "mention", A, B, "grp_abc", T0)).ok, true, "B est membre du groupe");
  const horsGroupe = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  assert.equal((await lienEvenement(fauxAdmin(grp), "mention", A, horsGroupe, "grp_abc", T0)).ok, false, "un non-membre reste dehors");
});

// ═══════════════════════════════════════════════════════════════════════════
// ASTRA-24 (cinquième contre-revue, 15/09/2026) — la push n'était pas fermée :
// le texte poussé restait celui de l'émetteur, et « @Lea » désignait un nom,
// pas un compte. La décision entière vit dans `autoriserPushNotif`.
// ═══════════════════════════════════════════════════════════════════════════
import { autoriserPushNotif, textePush, GENRES_PUSH } from "../../supabase/functions/_shared/lien-metier.js";

test("ASTRA-24 ① REPRODUCTION : commentaire « Bonjour @Lea » + ligne 'mention' à texte libre → avant : ok, texte libre poussé ; après : refusé (origine client)", async () => {
  const tables = {
    ...BASE,
    profiles: [{ id: A, username: "Alex", emoji: "🎸" }, { id: B, username: "Lea", emoji: "🌿" }],
    posts: [{ id: "p1", author_id: C }],
    post_comments: [{ post_id: "p1", author_id: A, content: "Bonjour @Lea", created_at: new Date(T0 - 10_000).toISOString() }],
    notifications: [{ from_id: A, user_id: B, kind: "mention", ref_id: "p1", content: "texte libre sans rapport", created_at: new Date(T0 - 5_000).toISOString() }],
  };
  // AVANT : lienNotification.ok + lienEvenement.ok (la mention est dans le commentaire) → push du texte LIBRE.
  const lien = await lienNotification(fauxAdmin(tables), A, B, T0);
  const ev = await lienEvenement(fauxAdmin(tables), "mention", A, B, "p1", T0);
  assert.equal(lien.ok && ev.ok, true, "reproduction : les deux gardes d'avant disaient oui");
  assert.equal(lien.texte, "texte libre sans rapport", "reproduction : et le texte poussé était celui de l'émetteur");
  // APRÈS : la ligne est d'origine CLIENT → aucune push.
  const d = await autoriserPushNotif(fauxAdmin(tables), A, B, T0);
  assert.equal(d.ok, false);
  assert.match(d.raison, /origine client/);
});

test("ASTRA-24 ② une 'mention' écrite par le SERVEUR (origine serveur) pousse un texte DÉRIVÉ, jamais celui de la ligne", async () => {
  const tables = {
    ...BASE,
    profiles: [{ id: A, username: "Alex", emoji: "🎸" }],
    notifications: [{ from_id: A, user_id: B, kind: "mention", ref_id: "p1", origine: "serveur", content: "Alex t'a mentionné dans un commentaire", created_at: new Date(T0 - 5_000).toISOString() }],
  };
  const d = await autoriserPushNotif(fauxAdmin(tables), A, B, T0);
  assert.equal(d.ok, true, d.raison);
  assert.equal(d.texte, "Alex t'a mentionné");
  assert.equal(d.kind, "mention");
  // Même une ligne serveur au contenu bizarre ne pousse que le gabarit.
  tables.notifications[0].content = "<script>alert(1)</script> lis-moi";
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).texte, "Alex t'a mentionné");
});

test("ASTRA-24 ③ les genres encore écrits par le client : événement exigé, texte DÉRIVÉ (le `content` de la ligne n'est plus poussé)", async () => {
  const tables = {
    ...BASE,
    profiles: [{ id: A, username: "Alex", emoji: "🎸" }],
    notifications: [{ from_id: A, user_id: B, kind: "message", ref_id: "grp_abc", content: "N'IMPORTE QUOI écrit par le client", created_at: new Date(T0 - 5_000).toISOString() }],
    conv_messages: [{ conv_id: "grp_abc", from_id: A, created_at: new Date(T0 - 8_000).toISOString() }],
  };
  const d = await autoriserPushNotif(fauxAdmin(tables), A, B, T0);
  assert.equal(d.ok, true, d.raison);
  assert.equal(d.texte, "Alex a écrit dans un groupe", "groupe : le gabarit de groupe, sans nom interprété");
  // Conversation 1:1 : autre gabarit.
  tables.notifications[0].ref_id = "dm_ab"; tables.conv_messages[0].conv_id = "dm_ab";
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).texte, "Alex t'a envoyé un message");
  // Sans événement métier : refus, comme avant.
  tables.conv_messages = [];
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).ok, false);
  // Un genre sans gabarit ne pousse rien.
  tables.notifications[0].kind = "genre_inconnu";
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).ok, false);
});

test("MSG-C02 (audit UX/UI du 2026-11-10) : un membre en SOURDINE n'est pas réveillé ; colonne absente ou ligne absente → la push part, comme avant", async () => {
  const membres = (BASE.conv_members || []).filter((m) => !(m.conv_id === "dm_ab" && m.user_id === B));
  const tables = {
    ...BASE,
    profiles: [{ id: A, username: "Alex", emoji: "🎸" }],
    notifications: [{ from_id: A, user_id: B, kind: "message", ref_id: "dm_ab", content: "x", created_at: new Date(T0 - 5_000).toISOString() }],
    conv_messages: [{ conv_id: "dm_ab", from_id: A, created_at: new Date(T0 - 8_000).toISOString() }],
    conv_members: membres.concat([{ conv_id: "dm_ab", user_id: A }, { conv_id: "dm_ab", user_id: B, muted: true }]),
  };
  const coupee = await autoriserPushNotif(fauxAdmin(tables), A, B, T0);
  assert.equal(coupee.ok, false, "en sourdine : rien ne part");
  assert.match(coupee.raison, /sourdine/);
  // Sourdine levée : la push repart.
  tables.conv_members.find((m) => m.user_id === B && m.conv_id === "dm_ab").muted = false;
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).ok, true);
  // Base pas encore migrée (colonne absente) : comme avant, la push part.
  delete tables.conv_members.find((m) => m.user_id === B && m.conv_id === "dm_ab").muted;
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).ok, true);
});

test("ASTRA-24 ④ textePush : un gabarit par genre, le nom borné, l'inconnu nul", () => {
  assert.equal(textePush("like", "Camille"), "Camille a aimé ta publication");
  assert.equal(textePush("follow", ""), "Quelqu'un a commencé à te suivre");
  assert.equal(textePush("like", "x".repeat(80)).length <= 80 + 30, true);
  assert.equal(textePush("inconnu", "Camille"), null);
  assert.equal(textePush("mention", "Lea"), "Lea t'a mentionné");
});

test("ASTRA-24 ⑤ transition : sans colonne `origine` (migration non appliquée), une ligne 'mention' vaut 'client' et ne pousse pas ; les autres genres poussent avec le gabarit", async () => {
  const sansColonne = {
    ...BASE,
    profiles: [{ id: A, username: "Alex" }],
    notifications: [
      { from_id: A, user_id: B, kind: "mention", ref_id: "p1", content: "x", created_at: new Date(T0 - 5_000).toISOString() },
    ],
    posts: [{ id: "p1", author_id: C }],
    post_comments: [{ post_id: "p1", author_id: A, content: "@Lea", created_at: new Date(T0 - 6_000).toISOString() }],
  };
  assert.equal((await autoriserPushNotif(fauxAdmin(sansColonne), A, B, T0)).ok, false);
  sansColonne.notifications = [{ from_id: A, user_id: C, kind: "like", ref_id: "p1", content: "x", created_at: new Date(T0 - 5_000).toISOString() }];
  sansColonne.post_likes = [{ post_id: "p1", user_id: A, created_at: new Date(T0 - 6_000).toISOString() }];
  const d = await autoriserPushNotif(fauxAdmin(sansColonne), A, C, T0);
  assert.equal(d.ok, true, d.raison); assert.equal(d.texte, "Alex a aimé ta publication");
});

// ── Audit 2026-11-06 : une push par notification ──────────────────────────
import { reserverPush } from "../../supabase/functions/_shared/lien-metier.js";

// `compteMessages` / `compteCoupleMessages` : ce que rend un compte filtré sur `kind = message` ;
// `compte` / `compteCouple` : un compte qui les EXCLUT (`kind <> message`). `filtres` garde chaque filtre de genre posé.
function adminPush({ compte = 0, compteCouple = 0, compteMessages = 0, compteCoupleMessages = 0, erreurCompte = null, lignes = [{ id: "n1" }], erreurMaj = null } = {}) {
  const maj = [], filtres = [];
  return {
    maj, filtres,
    from() {
      const q = {
        select(_c, o) { q.head = !!(o && o.head); return q; },
        eq(c, v) { if (c === "from_id") q.couple = v; if (c === "kind") { q.genre = "eq:" + v; filtres.push(q.genre); } return q; },
        neq(c, v) { if (c === "kind") { q.genre = "neq:" + v; filtres.push(q.genre); } return q; },
        gte() { return q; }, lte() { return q; }, is(c, v) { maj.push([c, v]); return q; },
        update(v) { maj.push(v); q.estMaj = true; return q; },
        then(ok) {
          if (q.head && q.genre === "eq:message") return Promise.resolve({ count: q.couple ? compteCoupleMessages : compteMessages, error: erreurCompte }).then(ok);
          if (q.head) return Promise.resolve({ count: q.couple ? compteCouple : compte, error: erreurCompte }).then(ok);
          return Promise.resolve({ data: lignes, error: erreurMaj }).then(ok);
        },
      };
      return q;
    },
  };
}

test("2026-12-21 : les messages ont leur budget de push — 180 par heure, 60 par couple, disjoint du reste", async () => {
  const M = { genre: "message" };
  // Le défaut : compté avec le reste, le 11e message d'une personne dans l'heure ne sonnait plus.
  assert.equal(await reserverPush(adminPush({ compteMessages: 10, compteCoupleMessages: 10 }), "n1", "u", 30, Date.now(), "lea", M), true);
  assert.equal(await reserverPush(adminPush({ compteMessages: 59, compteCoupleMessages: 59 }), "n1", "u", 30, Date.now(), "lea", M), true);
  assert.equal(await reserverPush(adminPush({ compteMessages: 60, compteCoupleMessages: 60 }), "n1", "u", 30, Date.now(), "lea", M), false);
  assert.equal(await reserverPush(adminPush({ compteMessages: 179 }), "n1", "u", 30, Date.now(), "lea", M), true);
  assert.equal(await reserverPush(adminPush({ compteMessages: 180 }), "n1", "u", 30, Date.now(), "lea", M), false);
  // Disjoints : 30 pushes d'un autre genre ne coupent pas un message…
  assert.equal(await reserverPush(adminPush({ compte: 30, compteCouple: 30 }), "n1", "u", 30, Date.now(), "lea", M), true);
  // …et 100 messages de l'organisatrice ne coupent pas la push de son annulation.
  assert.equal(await reserverPush(adminPush({ compteMessages: 100, compteCoupleMessages: 100 }), "n1", "u", 30, Date.now(), "lea", { genre: "event_cancelled" }), true);
  assert.equal(await reserverPush(adminPush({ compteMessages: 100, compteCoupleMessages: 100 }), "n1", "u", 30, Date.now(), "lea"), true);
  // Chaque compte porte son filtre de genre : deux lectures (cible, couple), jamais un compte tous genres.
  const a = adminPush(); await reserverPush(a, "n1", "u", 30, Date.now(), "lea", M);
  assert.deepEqual(a.filtres, ["eq:message", "eq:message"]);
  const b = adminPush(); await reserverPush(b, "n1", "u", 30, Date.now(), "lea", { genre: "like" });
  assert.deepEqual(b.filtres, ["neq:message", "neq:message"]);
});

test("audit 2026-11-06 : la première push d'une notification passe, en posant la marque sous condition", async () => {
  const a = adminPush();
  assert.equal(await reserverPush(a, "n1", "u"), true);
  assert.ok(a.maj.some((x) => Array.isArray(x) && x[0] === "push_le" && x[1] === null), "la réservation ne prend qu'une ligne sans marque");
});

test("audit 2026-11-06 : la même notification rejouée ne repousse pas", async () => {
  assert.equal(await reserverPush(adminPush({ lignes: [] }), "n1", "u"), false);
});

test("audit 2026-11-06 : au-delà de 30 pushes par heure, la personne n'en reçoit plus", async () => {
  assert.equal(await reserverPush(adminPush({ compte: 30 }), "n1", "u"), false);
  assert.equal(await reserverPush(adminPush({ compte: 29 }), "n1", "u"), true);
  // Un émetteur seul n'épuise pas le budget de la cible.
  assert.equal(await reserverPush(adminPush({ compte: 12, compteCouple: 10 }), "n1", "u", 30, Date.now(), "attaquant"), false);
  assert.equal(await reserverPush(adminPush({ compte: 12, compteCouple: 9 }), "n1", "u", 30, Date.now(), "autre"), true);
});

test("audit 2026-11-06 : une panne n'envoie rien ; seule l'absence de la colonne laisse passer", async () => {
  assert.equal(await reserverPush(adminPush({ erreurCompte: { code: "57014" } }), "n1", "u"), false);
  assert.equal(await reserverPush(adminPush({ erreurMaj: { code: "57014" } }), "n1", "u"), false);
  assert.equal(await reserverPush(adminPush(), null, "u"), false, "sans ligne, rien à réserver");
  assert.equal(await reserverPush(adminPush({ erreurCompte: { code: "42703" } }), "n1", "u"), true);
  assert.equal(await reserverPush(adminPush({ erreurMaj: { code: "PGRST204" } }), "n1", "u"), true);
  for (const erreur of [{ erreurCompte: { code: "42703" } }, { erreurMaj: { code: "PGRST204" } }]) {
    assert.equal(await reserverPush(adminPush(erreur), "n1", "u", 30, Date.now(), "organisateur", { exigerReservation: true }), false);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// Village à 100 (A3, 2026-11-22) — `event_cancelled` a désormais un gabarit :
// l'annulation d'une activité réveille aussi les inscrits app fermée. Le lien
// métier : l'appelant ORGANISE `ref_id`, l'activité est ANNULÉE en base, et le
// destinataire y est inscrit (`going`, `maybe`, `waitlist` — ceux que
// `prevenir_inscrits_activite` prévient). Sans gabarit, `notify-call` refusait
// toute push d'annulation (« genre sans gabarit »).
// ═══════════════════════════════════════════════════════════════════════════
const D = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ANNUL = {
  ...BASE,
  profiles: [{ id: A, username: "Alex", emoji: "🎸" }, { id: B, username: "Léa" }, { id: C, username: "Chris" }],
  events: [
    { id: "ev_annulee", author_id: A, organizer_id: A, co_organizers: [], status: "cancelled" },
    { id: "ev_vivante", author_id: A, organizer_id: A, co_organizers: [], status: "upcoming" },
    { id: "ev_co", author_id: C, organizer_id: C, co_organizers: [A], status: "cancelled" },
  ],
  event_attendees: [
    { event_id: "ev_annulee", user_id: B, rsvp: "going", created_at: t(9000) },
    { event_id: "ev_annulee", user_id: C, rsvp: "no", created_at: t(9000) },
    { event_id: "ev_annulee", user_id: D, rsvp: "going", created_at: t(9000) },
    { event_id: "ev_vivante", user_id: B, rsvp: "going", created_at: t(9000) },
    { event_id: "ev_co", user_id: B, rsvp: "waitlist", created_at: t(9000) },
  ],
};

test("A3 ① textePush : event_cancelled a son gabarit, et la liste fermée le porte", () => {
  assert.equal(textePush("event_cancelled", "Alex"), "Alex a annulé une activité où tu es inscrit·e");
  assert.equal(textePush("event_cancelled", ""), "Quelqu'un a annulé une activité où tu es inscrit·e");
  assert.ok(GENRES_PUSH.includes("event_cancelled"), "la note d'envoi mesurée garde son genre (genreNoteNotif)");
});

test("A3 ② lien : organisateur → inscrit d'une activité ANNULÉE en base, et rien d'autre", async () => {
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, B, "ev_annulee", T0)).ok, true, "B est inscrit (going)");
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, B, "ev_co", T0)).ok, true, "co-organisateur ; liste d'attente prévenue");
  const vivante = await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, B, "ev_vivante", T0);
  assert.equal(vivante.ok, false, "une activité vivante ne se dit pas annulée");
  assert.match(vivante.raison, /pas annulée/);
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", B, A, "ev_annulee", T0)).ok, false, "B n'organise pas");
  // L'organisation SEULE refuse : D est inscrit (going) à une activité annulée, B n'en est
  // qu'un inscrit — sans ce cas, retirer `estOrganisateur` laissait le banc vert (red team du 23/11).
  const bVersD = await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", B, D, "ev_annulee", T0);
  assert.equal(bVersD.ok, false, "B n'organise pas, D est bien inscrit");
  assert.match(bVersD.raison, /n'organise pas/);
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, D, "ev_annulee", T0)).ok, true, "témoin : l'organisatrice vers D passe");
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, C, "ev_annulee", T0)).ok, false, "C a décliné (rsvp no) : la base ne le prévient pas");
  assert.equal((await lienEvenement(fauxAdmin({ ...ANNUL, event_attendees: [] }), "event_cancelled", A, B, "ev_annulee", T0)).ok, false, "pas inscrit");
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, B, "", T0)).ok, false, "ref_id absent");
  assert.equal((await lienEvenement(fauxAdmin(ANNUL), "event_cancelled", A, B, "ev_supprimee", T0)).ok, false, "activité supprimée : plus rien à lier");
  assert.equal((await lienEvenement(fauxAdmin(ANNUL, ["events"]), "event_cancelled", A, B, "ev_annulee", T0)).ok, false, "lecture events en panne : refus");
  assert.equal((await lienEvenement(fauxAdmin(ANNUL, ["event_attendees"]), "event_cancelled", A, B, "ev_annulee", T0)).ok, false, "lecture event_attendees en panne : refus");
  // Colonne `rsvp` absente : la ligne d'inscription suffit, comme pour event_update.
  const sansRsvp = { ...ANNUL, event_attendees: [{ event_id: "ev_annulee", user_id: B }] };
  assert.equal((await lienEvenement(fauxAdmin(sansRsvp), "event_cancelled", A, B, "ev_annulee", T0)).ok, true);
});

test("A3 ③ autoriserPushNotif : la ligne écrite par la base (`n_pi_`, origine serveur) pousse le GABARIT, jamais son contenu", async () => {
  const tables = {
    ...ANNUL,
    notifications: [{ id: "n_pi_x", from_id: A, user_id: B, kind: "event_cancelled", ref_id: "ev_annulee", origine: "serveur",
      content: "Alex a annulé un événement auquel tu participais <b>", created_at: new Date(T0 - 5_000).toISOString() }],
  };
  const d = await autoriserPushNotif(fauxAdmin(tables), A, B, T0);
  assert.equal(d.ok, true, d.raison);
  assert.equal(d.texte, "Alex a annulé une activité où tu es inscrit·e");
  assert.equal(d.kind, "event_cancelled");
  assert.equal(d.id, "n_pi_x");
  // RÉINJECTION : la même ligne vers une activité réactivée (plus annulée) ne pousse rien.
  tables.events = tables.events.map((e) => (e.id === "ev_annulee" ? { ...e, status: "upcoming" } : e));
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).ok, false);
});

test("A3 ④ autoriserPushNotif : une ligne `event_cancelled` écrite par le CLIENT ne pousse jamais (liste de diffusion fermée)", async () => {
  const ligne = { id: "n_cli", from_id: A, user_id: B, kind: "event_cancelled", ref_id: "ev_annulee",
    content: "Alex a annulé un événement auquel tu participais", created_at: new Date(T0 - 5_000).toISOString() };
  // Tout le lien métier tient (organisatrice, activité annulée, B inscrit) : seule l'origine refuse.
  const client = await autoriserPushNotif(fauxAdmin({ ...ANNUL, notifications: [{ ...ligne, origine: "client" }] }), A, B, T0);
  assert.equal(client.ok, false);
  assert.match(client.raison, /origine client/);
  // Colonne `origine` absente (migration non appliquée) : la ligne vaut « client », refusée.
  assert.equal((await autoriserPushNotif(fauxAdmin({ ...ANNUL, notifications: [ligne] }), A, B, T0)).ok, false);
  // Témoin : la même ligne d'origine serveur passe.
  assert.equal((await autoriserPushNotif(fauxAdmin({ ...ANNUL, notifications: [{ ...ligne, origine: "serveur" }] }), A, B, T0)).ok, true);
});

// Sujet 155 (2026-11-27) : la preuve d'un commentaire (ou d'un message) était lue
// SANS ordre — la ligne rendue était la plus ANCIENNE (ordre du tas), jugée trop
// vieille : dès le deuxième commentaire de la même personne, plus aucune push.
// Le faux client rend l'ordre du tableau quand aucun `order` n'est demandé : on
// place l'ancienne AVANT la récente, comme le tas.
test("155 ① event_comment / comment / message : la preuve est la ligne la PLUS RÉCENTE, pas la première du tas", async () => {
  const deux = {
    ...EVT,
    event_comments: [
      { id: "ec_vieux", event_id: "ev1", author_id: A, created_at: t(3 * 3600) },
      { id: "ec_neuf", event_id: "ev1", author_id: A, created_at: t(30) },
    ],
    post_comments: [
      { id: "pc_vieux", post_id: "post_b", author_id: A, content: "joli", created_at: t(3 * 3600) },
      { id: "pc_neuf", post_id: "post_b", author_id: A, content: "encore", created_at: t(30) },
    ],
    conv_messages: [
      { id: "m_vieux_dm", conv_id: "dm_ab", from_id: A, created_at: t(3 * 3600) },
      { id: "m_neuf_dm", conv_id: "dm_ab", from_id: A, created_at: t(30) },
    ],
  };
  assert.equal((await lienEvenement(fauxAdmin(deux), "event_comment", A, B, "ev1", T0)).ok, true, "deuxième commentaire d'activité");
  assert.equal((await lienEvenement(fauxAdmin(deux), "comment", A, B, "post_b", T0)).ok, true, "deuxième commentaire de publication");
  assert.equal((await lienEvenement(fauxAdmin(deux), "message", A, B, "dm_ab", T0)).ok, true, "deuxième message");
});

test("155 ② deux commentaires anciens seulement : toujours un refus", async () => {
  const vieux = { ...EVT, event_comments: [
    { id: "ec_v1", event_id: "ev1", author_id: A, created_at: t(5 * 3600) },
    { id: "ec_v2", event_id: "ev1", author_id: A, created_at: t(3 * 3600) },
  ] };
  assert.equal((await lienEvenement(fauxAdmin(vieux), "event_comment", A, B, "ev1", T0)).ok, false);
});

// ── DIFFUSION (2026-11-28, sujets 140 et 154) ───────────────────────────────
// `lignesDiffusion` : les lignes qu'UNE invocation de `notify-call` pousse. Seulement
// celles que la base vient d'écrire pour CETTE diffusion — origine serveur, de
// l'appelant, de ce genre, pour cette référence, récentes, sans push — et jamais
// celles d'un blocage ou d'une sourdine.
const D2 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const E2 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const F2 = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const ligneDiff = (id, user_id, extra = {}) => ({ id, user_id, from_id: A, kind: "message", ref_id: "grp_abc", origine: "serveur", push_le: null, created_at: t(20), ...extra });
const DIFF = {
  ...EVT,
  conv_members: [...BASE.conv_members, { conv_id: "grp_abc", user_id: D2 }, { conv_id: "grp_abc", user_id: E2, muted: true }, { conv_id: "grp_abc", user_id: F2 }],
  conv_messages: [...EVT.conv_messages, { id: "msg_g1", conv_id: "grp_abc", from_id: A, created_at: t(15) }, { id: "msg_vieux", conv_id: "grp_abc", from_id: A, created_at: t(3600) }],
  blocks: [{ blocker_id: F2, blocked_id: A }],
  events: [...EVT.events, { id: "ev_ann", author_id: A, organizer_id: A, co_organizers: [], status: "cancelled" }, { id: "ev_vive", author_id: A, organizer_id: A, co_organizers: [], status: "active" }],
  notifications: [
    ligneDiff("n_msg_g1_bbbbbbbb", B), ligneDiff("n_msg_g1_cccccccc", C), ligneDiff("n_msg_g1_dddddddd", D2),
    ligneDiff("n_msg_g1_eeeeeeee", E2), ligneDiff("n_msg_g1_ffffffff", F2),
    ligneDiff("n_msg_g1_client", C, { origine: "client" }),            // un client ne l'ouvre pas
    ligneDiff("n_msg_autre_bbbbbbbb", B),                                // un AUTRE message
    ligneDiff("n_msg_g1_deja", D2, { push_le: t(5) }),                    // déjà poussée
    ligneDiff("n_msg_g1_vieille", C, { created_at: t(600) }),            // hors fenêtre
    ligneDiff("n_msg_g1_tiers", C, { from_id: B }),                      // d'un autre émetteur
    ligneDiff("n_pi_0123456789abcdef0123", B, { kind: "event_cancelled", ref_id: "ev_ann" }),
    ligneDiff("n_pi_retrait_0b7c6a1e", C, { kind: "event_cancelled", ref_id: "ev_ann" }),
    ligneDiff("n_pi_fedcba9876543210fedc", C, { kind: "event_update", ref_id: "ev_vive" }),
  ],
};

test("D1 message de groupe : les lignes serveur de CE message, sans blocage ni sourdine, au gabarit « groupe »", async () => {
  const r = await lignesDiffusion(fauxAdmin(DIFF), A, { genre: "message", refId: "grp_abc", msgId: "msg_g1" }, T0);
  assert.equal(r.ok, true, r.raison);
  assert.deepEqual(r.lignes.map((l) => l.id).sort(), ["n_msg_g1_bbbbbbbb", "n_msg_g1_cccccccc", "n_msg_g1_dddddddd"]);
  assert.equal(r.reste, false);
  assert.equal(r.kind, "message");
  assert.equal(r.texte, "Ben'j <b>x</b> a écrit dans un groupe", "le nom vient de profiles, jamais du corps ; le groupe se dit par le gabarit");
});

test("D2 message : ni auteur d'un message récent, ni membre, ni identifiant valide → refus", async () => {
  const ko = async (demande, from = A, base = DIFF) => (await lignesDiffusion(fauxAdmin(base), from, demande, T0)).ok;
  assert.equal(await ko({ genre: "message", refId: "grp_abc", msgId: "msg_vieux" }), false, "message trop ancien");
  assert.equal(await ko({ genre: "message", refId: "grp_abc", msgId: "msg_g1" }, B), false, "B n'est pas l'auteur");
  assert.equal(await ko({ genre: "message", refId: "dm_ab", msgId: "msg_g1" }), false, "le message n'est pas de cette conversation");
  const sansA = { ...DIFF, conv_members: DIFF.conv_members.filter((m) => m.user_id !== A) };
  assert.equal(await ko({ genre: "message", refId: "grp_abc", msgId: "msg_g1" }, A, sansA), false, "A n'est plus membre");
  assert.equal(await ko({ genre: "message", refId: "grp_abc", msgId: "msg g1,or(" }), false, "identifiant hors forme");
  assert.equal(await ko({ genre: "message", refId: "grp,abc", msgId: "msg_g1" }), false, "référence hors forme");
  assert.equal(await ko({ genre: "like", refId: "grp_abc", msgId: "msg_g1" }), false, "genre hors liste");
});

test("D3 activité annulée : l'organisation, l'annulation EN BASE, et les seules lignes de diffusion `n_pi_`", async () => {
  const r = await lignesDiffusion(fauxAdmin(DIFF), A, { genre: "event_cancelled", refId: "ev_ann" }, T0);
  assert.equal(r.ok, true, r.raison);
  assert.deepEqual(r.lignes.map((l) => l.id), ["n_pi_0123456789abcdef0123"], "un avis de retrait ne part pas comme une annulation");
  assert.equal(r.texte, "Ben'j <b>x</b> a annulé une activité où tu es inscrit·e");
  assert.equal((await lignesDiffusion(fauxAdmin(DIFF), A, { genre: "event_cancelled", refId: "ev_vive" }, T0)).ok, false, "pas annulée en base");
  assert.equal((await lignesDiffusion(fauxAdmin(DIFF), B, { genre: "event_cancelled", refId: "ev_ann" }, T0)).ok, false, "B n'organise pas");
  const maj = await lignesDiffusion(fauxAdmin(DIFF), A, { genre: "event_update", refId: "ev_vive" }, T0);
  assert.deepEqual(maj.lignes.map((l) => l.id), ["n_pi_fedcba9876543210fedc"]);
});

test("D4 une lecture en panne (notifications, blocks, activité, message) est un REFUS", async () => {
  for (const table of ["notifications", "blocks", "conv_messages", "conv_members"]) {
    assert.equal((await lignesDiffusion(fauxAdmin(DIFF, [table]), A, { genre: "message", refId: "grp_abc", msgId: "msg_g1" }, T0)).ok, false, table);
  }
  assert.equal((await lignesDiffusion(fauxAdmin(DIFF, ["events"]), A, { genre: "event_cancelled", refId: "ev_ann" }, T0)).ok, false, "events");
});

test("D5 au-delà de MAX_LIGNES_DIFFUSION : une page, et `reste` dit qu'il en attend d'autres", async () => {
  const beaucoup = { ...DIFF, notifications: Array.from({ length: MAX_LIGNES_DIFFUSION + 7 }, (_, i) =>
    ligneDiff("n_msg_g1_" + String(i).padStart(8, "0"), "cccccccc-0000-4000-8000-" + String(i).padStart(12, "0"))) };
  const r = await lignesDiffusion(fauxAdmin(beaucoup), A, { genre: "message", refId: "grp_abc", msgId: "msg_g1" }, T0);
  assert.equal(r.lignes.length, MAX_LIGNES_DIFFUSION);
  assert.equal(r.reste, true);
});

test("activiteDePush : seulement un genre d'activité et un identifiant de la forme des liens (2026-11-28)", async () => {
  const { activiteDePush } = await import("../../supabase/functions/_shared/lien-metier.js");
  assert.equal(activiteDePush("event_cancelled", "ev_1"), "ev_1");
  assert.equal(activiteDePush("event_update", "a1b2-c3"), "a1b2-c3");
  assert.equal(activiteDePush("message", "ev_1"), null);
  assert.equal(activiteDePush("event_update", "x/../y"), null);
  assert.equal(activiteDePush("event_update", null), null);
  assert.equal(activiteDePush("event_update", "a".repeat(101)), null);
});
