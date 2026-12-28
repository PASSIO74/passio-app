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

// ═════════════════════════════════════════════════════════════════════════
// 2026-12-28 — « UNE NOTIFICATION POUR TOUT CE QUI SE PASSE DANS L'APP »
//
// Mesuré en production sur 60 jours AVANT ce lot (lignes de cloche → pushes) : réponse à
// un commentaire 7 → 0, participation confirmée 19 → 0, invitation 6 → 0, direct 5 → 1,
// activité supprimée 1 → 0 ; republication, commentaire de story, réaction à un message,
// ajout à un groupe, désinscription : AUCUNE ligne. Trois parties ici :
//   P ① à ⑦  la décision d'une push existante (lien-metier.js) ;
//   E ① à ⑯  les événements neufs (evenements.js) sur une base en mémoire ;
//   R ① à ⑥  l'envoi et le rattrapage de la veille (envoi-lignes.js).
// Dans CETTE suite, et pas dans une neuve : edge-functions.yml la joue déjà avant
// « Déployer » (edge-functions-verrous.test.mjs ① ②).
// ═════════════════════════════════════════════════════════════════════════
import { autoriserLigne, estLigneEvenement, ligneDeNotification, texteAvisServeur } from "../../supabase/functions/_shared/lien-metier.js";
import { traiterEvenement, GENRES_EVENEMENT, identifiantEvenement, echapper, MAX_ABONNES, TRANCHE_STORIES_MS } from "../../supabase/functions/_shared/evenements.js";
import { pousserEnAttente, pousserLignes, emojiDePush, AGE_MIN_MS, FENETRE_RATTRAPAGE_MS } from "../../supabase/functions/_shared/envoi-lignes.js";
import { creerBase } from "./lib/fausse-base.mjs";

const ligneNotif = (x) => ({ id: "n_" + Math.random().toString(36).slice(2), from_id: A, user_id: B, created_at: t(5), ...x });

test("P ① une invitation suivie du message qui la porte : c'est l'INVITATION qui sonne, pas la ligne la plus récente", async () => {
  // Le défaut (4 invitations sur 6) : `limit(1)` rendait le message, écrit 0,2 s après et déjà poussé.
  const tables = { ...EVT, notifications: [
    ligneNotif({ id: "n_inv", kind: "event_invite", ref_id: "ev_a", created_at: t(5) }),
    ligneNotif({ id: "n_msg", kind: "message", ref_id: "dm_ab", created_at: t(4), push_le: t(3) }),
  ] };
  const d = await autoriserPushNotif(fauxAdmin(tables), A, B, T0, "event_invite");
  assert.equal(d.ok, true, d.raison);
  assert.equal(d.id, "n_inv");
  assert.equal(d.texte, "Ben'j <b>x</b> t'invite à une activité");
  // Sans genre (ancien client) : la plus récente, comme avant.
  assert.equal((await autoriserPushNotif(fauxAdmin(tables), A, B, T0)).id, "n_msg");
});

test("P ② deux lignes du même genre : celle qui n'a pas encore sonné ; aucune du genre demandé : la plus récente", async () => {
  const deux = { ...EVT, notifications: [
    ligneNotif({ id: "n_1", kind: "comment", ref_id: "post_b", created_at: t(20) }),
    ligneNotif({ id: "n_2", kind: "comment", ref_id: "post_b", created_at: t(5), push_le: t(4) }),
  ] };
  assert.equal((await autoriserPushNotif(fauxAdmin(deux), A, B, T0, "comment")).id, "n_1");
  // « follow » annoncé par l'app, « follow_request » écrit par la base (compte privé) : elle sonne quand même.
  const demande = { ...EVT, notifications: [ligneNotif({ id: "n_fr_1", from_id: B, user_id: A, kind: "follow_request", ref_id: B, origine: "serveur" })] };
  assert.equal((await autoriserPushNotif(fauxAdmin(demande), B, A, T0, "follow")).texte, "Léa souhaite s'abonner à ton compte privé");
});

test("P ③ « a répondu à ton commentaire » sonne : sous la publication d'un tiers, sous une activité, à une réponse", async () => {
  const rep = (x) => ({ id: "ci1", kind: "reply", user_id: A, payload: "oui !", created_at: t(10), ...x });
  // La publication est de C, le commentaire visé de B : c'était « le destinataire n'est pas l'auteur ».
  const sous = { ...EVT, post_comments: [{ id: "cm_b", post_id: "post_c", author_id: B, content: "top", created_at: t(900) }], comment_interactions: [rep({ comment_id: "cm_b", post_id: "post_c" })] };
  assert.equal((await lienEvenement(fauxAdmin(sous), "comment", A, B, "post_c", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(sous), "comment", A, C, "post_c", T0)).ok, true, "l'auteur du fil aussi (réponse de bobine)");
  // Sous une activité : ref_id est l'activité, aucune publication ne la porte.
  const activite = { ...EVT, event_comments: [{ id: "ec_b", event_id: "ev1", author_id: C, created_at: t(900) }], comment_interactions: [rep({ comment_id: "ec_b", post_id: "ev1" })] };
  assert.equal((await lienEvenement(fauxAdmin(activite), "comment", A, C, "ev1", T0)).ok, true);
  // À une réponse lue du serveur (« srep_<date> », qu'aucune table ne porte).
  const srep = { ...EVT, post_comments: [], comment_interactions: [rep({ comment_id: "srep_2026", post_id: "post_c" }), rep({ id: "ci0", user_id: B, comment_id: "cm_x", post_id: "post_c", created_at: t(600) })] };
  assert.equal((await lienEvenement(fauxAdmin(srep), "comment", A, B, "post_c", T0)).ok, true);
  // Et la push le DIT : « a commenté ta publication » mentait à qui n'a rien publié ici. La phrase de la
  // ligne ne fait que choisir le gabarit — un texte libre devant elle ne part pas.
  const dite = async (content) => (await autoriserPushNotif(fauxAdmin({ ...sous, notifications: [ligneNotif({ kind: "comment", ref_id: "post_c", content })] }), A, B, T0, "comment")).texte;
  assert.equal(await dite("GAGNE 500 € sur evil.example a répondu à ton commentaire"), "Ben'j <b>x</b> a répondu à ton commentaire");
  assert.equal(await dite("Ben&#39;j a répondu avec un GIF"), "Ben'j <b>x</b> a répondu à ton commentaire");
  assert.equal(await dite("Ben&#39;j a commenté ton post"), "Ben'j <b>x</b> a commenté ta publication");
});

test("P ④ …et rien d'autre : ni un tiers du fil, ni une réponse trop ancienne, ni une réaction, ni une lecture en panne", async () => {
  const base = { ...EVT, post_comments: [{ id: "cm_b", post_id: "post_c", author_id: B, content: "top", created_at: t(900) }] };
  const rep = { id: "ci1", kind: "reply", user_id: A, comment_id: "cm_b", post_id: "post_c", created_at: t(10) };
  const D = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  assert.equal((await lienEvenement(fauxAdmin({ ...base, comment_interactions: [rep] }), "comment", A, D, "post_c", T0)).ok, false, "D n'a rien à voir avec ce fil");
  assert.equal((await lienEvenement(fauxAdmin({ ...base, comment_interactions: [{ ...rep, created_at: t(7200) }] }), "comment", A, B, "post_c", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin({ ...base, comment_interactions: [{ ...rep, kind: "emoji" }] }), "comment", A, B, "post_c", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin({ ...base, comment_interactions: [rep] }, ["comment_interactions"]), "comment", A, B, "post_c", T0)).ok, false);
});

test("P ⑤ invitation : la règle de la BASE — j'invite mes abonnements acceptés ; privée : l'organisation et la ligne d'invitation ; annulée : personne", async () => {
  // A participe à ev1 (organisée par B) et suit C : l'invitation était refusée (« n'organise pas »).
  const suit = (status) => ({ ...EVT, follows: [{ follower_id: A, following_id: C, status }] });
  assert.equal((await lienEvenement(fauxAdmin(suit("accepted")), "event_invite", A, C, "ev1", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(suit("pending")), "event_invite", A, C, "ev1", T0)).ok, false, "une demande en attente n'est pas un lien");
  const annulee = { ...suit("accepted"), events: [{ id: "ev1", author_id: B, organizer_id: B, co_organizers: [], status: "cancelled" }] };
  assert.equal((await lienEvenement(fauxAdmin(annulee), "event_invite", A, C, "ev1", T0)).ok, false);
  const privee = (invites) => ({ ...suit("accepted"), events: [{ id: "ev_p", author_id: A, organizer_id: A, co_organizers: [], visibilite: "privee" }], event_invites: invites });
  assert.equal((await lienEvenement(fauxAdmin(privee([])), "event_invite", A, C, "ev_p", T0)).ok, false, "suivre ne suffit pas pour une activité privée");
  assert.equal((await lienEvenement(fauxAdmin(privee([{ event_id: "ev_p", user_id: C }])), "event_invite", A, C, "ev_p", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin(privee([{ event_id: "ev_p", user_id: C }])), "event_invite", B, C, "ev_p", T0)).ok, false, "B ne l'organise pas");
});

test("P ⑥ le DEUXIÈME direct sonne aussi ; un direct terminé, ou un abonnement en attente, jamais", async () => {
  const lives = [{ id: "l_vieux", author_id: A, started_at: t(864000), status: "ended" }, { id: "l_neuf", author_id: A, started_at: t(30), status: "live" }];
  assert.equal((await lienEvenement(fauxAdmin({ ...EVT, video_lives: lives }), "live_video", A, B, "l_neuf", T0)).ok, true);
  assert.equal((await lienEvenement(fauxAdmin({ ...EVT, video_lives: [{ ...lives[1], status: "ended" }] }), "live_video", A, B, "l_neuf", T0)).ok, false);
  assert.equal((await lienEvenement(fauxAdmin({ ...EVT, video_lives: lives, follows: [{ follower_id: B, following_id: A, status: "pending" }] }), "live_video", A, B, "l_neuf", T0)).ok, false);
});

test("P ⑦ un AVIS écrit par la base sonne au gabarit — jamais le titre, jamais un montant ; forgé par un client, il ne vaut rien", async () => {
  const cas = [
    ["n_pi_refus_12", "Ta demande de participation n'a pas été retenue"],
    ["n_pi_retrait_ab", "Tu ne fais plus partie d'une activité : l'organisation t'en a retiré·e"],
    ["n_pa_ev1_bbbbbbbb", "Une place s'est libérée dans une activité où tu attendais"],
    ["n_sup_0123456789abcdef0123", "Ben'j <b>x</b> a supprimé une activité où tu étais inscrit·e"],
    ["n_pi_payd_9", "Du nouveau pour le paiement d'une activité"],
  ];
  for (const [id, texte] of cas) {
    const l = ligneNotif({ id, kind: id.startsWith("n_sup_") ? "event_cancelled" : "event_update", ref_id: "ev_disparue", content: "« Soirée secrète » : 45 €", origine: "serveur" });
    const d = await autoriserLigne(fauxAdmin(EVT), ligneDeNotification(l), A, B, T0);
    assert.equal(d.ok, true, id + " " + d.raison);
    assert.equal(d.texte, texte);
    // La même ligne d'origine client repasse par la preuve ordinaire — et la rate.
    assert.equal((await autoriserLigne(fauxAdmin(EVT), ligneDeNotification({ ...l, origine: "client" }), A, B, T0)).ok, false, id);
  }
  assert.equal(texteAvisServeur({ origine: "serveur", id: "n_pi_0123456789abcdef0123" }, "Léa"), null, "une diffusion garde sa preuve d'organisation");
  // Une publication masquée : seulement si la base l'a dit.
  const masque = ligneNotif({ id: "n_m_1", kind: "moderation", ref_id: "post_b", origine: "serveur" });
  assert.equal((await autoriserLigne(fauxAdmin(EVT), ligneDeNotification(masque), B, B, T0)).texte, "Une de tes publications est masquée, le temps d'une vérification");
  assert.equal((await autoriserLigne(fauxAdmin(EVT), ligneDeNotification({ ...masque, origine: "client" }), B, B, T0)).ok, false);
});

// ─── E : les événements, sur la base en mémoire (le contrat de supabase-js) ────────────────
const D4 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const E5 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const compte = (id, username, x = {}) => ({ id, username, emoji: "🙂", is_private: false, ...x });
const suivi = (de, vers, status = "accepted") => ({ follower_id: de, following_id: vers, status });
const appareil = (uid) => ({ user_id: uid, endpoint: "https://fcm.googleapis.com/fcm/send/" + uid, subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/" + uid, keys: { p256dh: "p", auth: "a" } } });
/** Une base où tout le monde a un téléphone ; `decor` ajoute ou remplace des tables. */
function monde(decor = {}) {
  const base = creerBase({ maintenant: () => T0, tables: {
    profiles: [compte(A, "Alex <x>"), compte(B, "Léa"), compte(C, "Chris"), compte(D4, "Dora"), compte(E5, "Eli")],
    follows: [suivi(B, A), suivi(C, A), suivi(D4, A, "pending")],
    push_subscriptions: [A, B, C, D4, E5].map(appareil),
    ...decor,
  } });
  const pushes = [];
  const admin = base.client("u", "service");
  const dire = (demande, de = A, maintenant = T0) => traiterEvenement({ admin, de, demande, maintenant, envoyer: async (sub, corps) => { pushes.push({ a: sub.endpoint.split("/").pop(), ...JSON.parse(corps) }); } });
  return { base, admin, pushes, dire, lignes: () => base.table("notifications") };
}
const versQui = (m) => m.lignes().map((l) => l.user_id).sort();

test("E ① une publication prévient mes abonnés ACCEPTÉS : la ligne de cloche, la push au gabarit, et le rejeu n'ajoute rien", async () => {
  const m = monde({ posts: [{ id: "p1", author_id: A, content: "coucou", is_reel: false, created_at: t(20) }] });
  const r = await m.dire({ type: "evenement", genre: "publication", refId: "p1" });
  assert.deepEqual([r.ok, r.ecrites, r.envoyees], [true, 2, 2]);
  assert.deepEqual(versQui(m), [B, C], "D4 n'a pas encore été accepté");
  const l = m.lignes()[0];
  assert.equal(l.kind, "new_post"); assert.equal(l.from_id, A); assert.equal(l.ref_id, "p1"); assert.equal(l.seen, false);
  assert.equal(l.content, "Alex &lt;x&gt; vient de publier", "la cloche affiche ce texte : le nom y est échappé");
  assert.ok(estLigneEvenement(l.id), l.id);
  assert.ok(l.push_le, "réservée avant l'envoi");
  assert.deepEqual(m.pushes[0], { a: B, type: "notif", text: "Alex <x> vient de publier", emoji: "🆕", kind: "new_post" }, "ni extrait, ni référence");
  // Le même appel, deux fois : la ligne existe, rien ne resonne.
  const encore = await m.dire({ type: "evenement", genre: "publication", refId: "p1" });
  assert.deepEqual([encore.ecrites, encore.envoyees], [0, 0]);
  assert.equal(m.lignes().length, 2); assert.equal(m.pushes.length, 2);
});

test("E ② une bobine se dit bobine ; une personne NOMMÉE dans la publication n'a pas deux alertes", async () => {
  const m = monde({ posts: [{ id: "r1", author_id: A, content: "avec @léa hier", is_reel: true, created_at: t(20) }] });
  await m.dire({ genre: "publication", refId: "r1" });
  assert.deepEqual(versQui(m), [C]);
  assert.equal(m.lignes()[0].kind, "new_reel");
  assert.match(m.lignes()[0].content, / a publié une bobine$/);
});

test("E ③ republier prévient l'auteur de l'ORIGINAL, et lui seul ; republier la sienne, personne", async () => {
  const posts = [{ id: "o1", author_id: C, is_reel: false, created_at: t(9e5) }, { id: "o2", author_id: A, created_at: t(9e5) },
    { id: "s1", author_id: A, shared_from_post_id: "o1", content: "", created_at: t(20) }, { id: "s2", author_id: A, shared_from_post_id: "o2", created_at: t(20) }];
  const m = monde({ posts });
  assert.equal((await m.dire({ genre: "publication", refId: "s1" })).ecrites, 1);
  const [l] = m.lignes();
  assert.deepEqual([l.user_id, l.kind, l.ref_id], [C, "repost", "o1"], "elle ouvre SA publication, qu'il peut toujours lire");
  assert.equal(m.pushes[0].text, "Alex <x> a republié ta publication");
  assert.equal((await m.dire({ genre: "publication", refId: "s2" })).ecrites, 0);
  // Un compte PRIVÉ que l'auteur ne suit pas : il ne pourrait pas lire le partage, on ne lui en dit rien.
  const prive = monde({ posts, profiles: [compte(A, "Alex", { is_private: true }), compte(C, "Chris")], follows: [] });
  assert.equal((await prive.dire({ genre: "publication", refId: "s1" })).ecrites, 0);
});

test("E ④ partager une activité prévient son organisation ; l'annonce automatique d'une activité ne double pas « nouvelle activité »", async () => {
  const partage = (id) => JSON.stringify({ kind: "event", id, title: "x" });
  const m = monde({
    events: [{ id: "ev1", author_id: C, organizer_id: C, title: "Rando <Semnoz>", visibilite: "publique" }, { id: "ev2", author_id: A, organizer_id: A, title: "Mienne", visibilite: "publique" }, { id: "ev3", author_id: C, organizer_id: C, title: "Privée", visibilite: "privee" }],
    posts: [{ id: "pe1", author_id: A, shared_data: partage("ev1"), created_at: t(20) }, { id: "post_ev_ev2", author_id: A, shared_data: partage("ev2"), created_at: t(20) }, { id: "pe3", author_id: A, event_id: "ev3", created_at: t(20) }],
  });
  await m.dire({ genre: "publication", refId: "pe1" });
  const org = m.lignes().find((l) => l.user_id === C);
  assert.deepEqual([org.kind, org.ref_id], ["event_share", "ev1"]);
  assert.match(org.content, /a partagé ton activité <b>Rando &lt;Semnoz&gt;<\/b>$/);
  assert.equal(m.pushes.find((p) => p.a === C).eventId, "ev1", "le toucher ouvre l'activité");
  assert.deepEqual(versQui(m), [B, C], "Chris une seule fois, bien qu'il soit aussi abonné");
  assert.equal((await m.dire({ genre: "publication", refId: "post_ev_ev2" })).ecrites, 0);
  // Activité PRIVÉE : son organisation seule, jamais les abonnés de celui qui publie.
  const avant = m.lignes().length;
  await m.dire({ genre: "publication", refId: "pe3" });
  assert.deepEqual(m.lignes().slice(avant).map((l) => l.user_id), [C]);
  // Compte PRIVÉ que l'organisation ne suit pas : comme pour une republication, elle n'en sait rien ; mes abonnés, si.
  const prive = monde({
    events: [{ id: "ev1", author_id: C, organizer_id: C, title: "Rando", visibilite: "publique" }],
    posts: [{ id: "pe1", author_id: A, shared_data: partage("ev1"), created_at: t(20) }],
    profiles: [compte(A, "Alex", { is_private: true }), compte(B, "Léa"), compte(C, "Chris")], follows: [suivi(B, A)],
  });
  await prive.dire({ genre: "publication", refId: "pe1" });
  assert.deepEqual(prive.lignes().map((l) => [l.user_id, l.kind]), [[B, "new_post"]]);
});

test("E ⑤ une story : ceux qui peuvent la VOIR — « amis proches » compris —, et une seule annonce par tranche de trois heures", async () => {
  const s = (x) => ({ author_id: A, audience: "tous", overlays: null, created_at: t(20), ...x });
  const m = monde({ stories: [s({ id: "st1" }), s({ id: "st2" }), s({ id: "st3", audience: "proches" }), s({ id: "st4", audience: "inconnue" })], amis_proches: [{ owner_id: A, ami_id: E5 }, { owner_id: C, ami_id: B }] });
  await m.dire({ genre: "story", refId: "st1" });
  assert.deepEqual(versQui(m), [B, C]);
  assert.equal((await m.dire({ genre: "story", refId: "st2" })).ecrites, 0, "dix photos d'affilée ne sonnent pas dix fois");
  assert.equal((await m.dire({ genre: "story", refId: "st2" }, A, T0 + TRANCHE_STORIES_MS)).ecrites, 2, "plus tard dans la journée, si");
  const avant = m.lignes().length;
  await m.dire({ genre: "story", refId: "st3" });
  assert.deepEqual(m.lignes().slice(avant).map((l) => l.user_id), [E5], "« proches » : la liste de l'auteur, et personne d'autre");
  // Dans un monde NEUF : ici, la tranche de trois heures suffirait à la faire taire.
  assert.equal((await monde({ stories: [s({ id: "st4", audience: "inconnue" })] }).dire({ genre: "story", refId: "st4" })).ecrites, 0, "une audience qu'on ne connaît pas n'annonce rien");
  // Compte PRIVÉ : la liste ne suffit pas, il faut encore en être abonné.
  const prive = monde({ profiles: [compte(A, "Alex", { is_private: true })], stories: [s({ id: "st3", audience: "proches" })], amis_proches: [{ owner_id: A, ami_id: E5 }, { owner_id: A, ami_id: B }] });
  await prive.dire({ genre: "story", refId: "st3" });
  assert.deepEqual(versQui(prive), [B]);
});

test("E ⑥ montrer une publication en story prévient son auteur — pas deux fois s'il est abonné, pas du tout s'il ne peut pas voir la story", async () => {
  const story = (x) => ({ id: "st1", author_id: A, audience: "tous", created_at: t(20), overlays: [{ type: "publication", pid: "pc" }, { type: "bg", i: 0 }], ...x });
  const posts = [{ id: "pc", author_id: C, created_at: t(9e5) }];
  const m = monde({ posts, stories: [story()] });
  await m.dire({ genre: "story", refId: "st1" });
  assert.deepEqual(m.lignes().filter((l) => l.user_id === C).map((l) => [l.kind, l.ref_id]), [["repost_story", "pc"]]);
  assert.deepEqual(m.lignes().filter((l) => l.user_id === B).map((l) => l.kind), ["new_story"]);
  const proches = monde({ posts, stories: [story({ audience: "proches" })], amis_proches: [{ owner_id: A, ami_id: B }] });
  await proches.dire({ genre: "story", refId: "st1" });
  assert.deepEqual(versQui(proches), [B]);
});

test("E ⑦ une activité publique à venir : mes abonnés, une fois par série ; privée, annulée, passée ou d'un autre : personne", async () => {
  const ev = (id, x) => ({ id, author_id: A, organizer_id: A, title: "Atelier", visibilite: "publique", status: "active", date_at: new Date(T0 + 864e5).toISOString(), created_at: t(30), ...x });
  const m = monde({ events: [ev("e1", { series_id: "serie" }), ev("e2", { series_id: "serie" }), ev("e3", { visibilite: "privee" }), ev("e4", { status: "cancelled" }), ev("e5", { date_at: t(60) }), ev("e6", { author_id: C, organizer_id: C })] });
  await m.dire({ genre: "activite", refId: "e1" });
  assert.deepEqual(versQui(m), [B, C]);
  assert.match(m.lignes()[0].content, /propose une nouvelle activité : <b>Atelier<\/b>$/);
  assert.equal(m.pushes[0].text, "Alex <x> propose une nouvelle activité", "le titre est un texte libre : il ne part pas en push");
  for (const id of ["e2", "e3", "e4", "e5", "e6"]) assert.equal((await m.dire({ genre: "activite", refId: id })).ecrites, 0, id);
});

test("E ⑧ un commentaire sous une story prévient son auteur ; le sien, ou celui d'un autre compte, non", async () => {
  const m = monde({ stories: [{ id: "st", author_id: B, created_at: t(900) }], story_comments: [{ id: "sc1", story_id: "st", author_id: A, content: "bravo", created_at: t(5) }, { id: "sc2", story_id: "st", author_id: B, content: "merci", created_at: t(5) }] });
  await m.dire({ genre: "story_commentaire", refId: "sc1" });
  assert.deepEqual(m.lignes().map((l) => [l.user_id, l.kind, l.ref_id]), [[B, "story_comment", "st"]]);
  assert.ok(!JSON.stringify(m.pushes).includes("bravo"), "le texte du commentaire ne voyage pas");
  assert.equal((await m.dire({ genre: "story_commentaire", refId: "sc2" }, B)).ecrites, 0);
  assert.equal((await m.dire({ genre: "story_commentaire", refId: "sc2" }, A)).ecrites, 0, "le commentaire de B n'est pas un fait de A");
});

test("E ⑨ une réponse prévient qui tient le fil et qui est NOMMÉ — l'auteur visé l'est déjà par son chemin", async () => {
  const decor = {
    posts: [{ id: "pc", author_id: C, created_at: t(9e5) }], post_comments: [{ id: "cb", post_id: "pc", author_id: B, created_at: t(900) }],
    comment_interactions: [{ id: "ci1", kind: "reply", user_id: A, post_id: "pc", comment_id: "cb", payload: "et @Dora ? @Léa", created_at: t(5) }],
  };
  const m = monde(decor);
  await m.dire({ genre: "reponse", refId: "ci1", cibles: [D4, B, E5] });
  assert.deepEqual(m.lignes().map((l) => [l.user_id, l.kind]).sort(), [[C, "comment"], [D4, "mention"]], "B a « a répondu à ton commentaire », Eli n'est pas nommé");
  assert.equal(m.pushes.find((p) => p.a === D4).text, "Alex <x> t'a mentionné");
  // Publication d'un compte PRIVÉ : la personne nommée qui n'y est pas abonnée n'en apprend rien.
  const prive = monde({ ...decor, profiles: [compte(A, "Alex"), compte(B, "Léa"), compte(C, "Chris", { is_private: true }), compte(D4, "Dora")] });
  await prive.dire({ genre: "reponse", refId: "ci1", cibles: [D4] });
  assert.deepEqual(versQui(prive), [C]);
});

test("E ⑩ dans la discussion d'une activité PRIVÉE, seule une personne qui en est peut être nommée", async () => {
  const decor = (invites) => ({
    events: [{ id: "ev", author_id: C, organizer_id: C, title: "Dîner", visibilite: "privee" }], event_comments: [{ id: "ec", event_id: "ev", author_id: C, created_at: t(900) }],
    comment_interactions: [{ id: "ci1", kind: "reply", user_id: A, post_id: "ev", comment_id: "ec", payload: "@Dora ?", created_at: t(5) }], event_invites: invites,
  });
  const dehors = monde(decor([]));
  assert.equal((await dehors.dire({ genre: "reponse", refId: "ci1", cibles: [D4] })).ecrites, 0);
  const dedans = monde(decor([{ event_id: "ev", user_id: D4 }]));
  await dedans.dire({ genre: "reponse", refId: "ci1", cibles: [D4] });
  assert.deepEqual(dedans.lignes().map((l) => [l.user_id, l.kind, l.content]), [[D4, "mention", "Alex &lt;x&gt; t'a mentionné dans la discussion de <b>Dîner</b>"]]);
});

test("E ⑪ une désinscription prévient l'organisation qui avait reçu la demande : une fois par demande, jamais s'il vient encore", async () => {
  const decor = (x = {}) => ({
    events: [{ id: "ev", author_id: B, organizer_id: B, title: "Rando", status: "active", date_at: new Date(T0 + 864e5).toISOString() }],
    notifications: [{ id: "n_rv_1", from_id: A, user_id: B, kind: "event_join", ref_id: "ev", created_at: t(9000), push_le: t(9000) }], event_attendees: [], ...x,
  });
  const m = monde(decor());
  await m.dire({ genre: "depart", refId: "ev" });
  const l = m.lignes().at(-1);
  assert.deepEqual([l.user_id, l.kind, l.ref_id, l.content], [B, "event_leave", "ev", "Alex &lt;x&gt; s'est désinscrit·e de <b>Rando</b>"]);
  assert.equal(m.pushes[0].eventId, "ev");
  assert.equal((await m.dire({ genre: "depart", refId: "ev" })).ecrites, 0, "la même demande ne se retire qu'une fois");
  assert.equal((await monde(decor({ event_attendees: [{ event_id: "ev", user_id: A, rsvp: "going" }] })).dire({ genre: "depart", refId: "ev" })).ecrites, 0, "il vient toujours");
  assert.equal((await monde(decor({ event_attendees: [{ event_id: "ev", user_id: A, rsvp: "maybe" }] })).dire({ genre: "depart", refId: "ev" })).ecrites, 1, "« peut-être » : il ne vient plus");
  assert.equal((await monde(decor({ notifications: [] })).dire({ genre: "depart", refId: "ev" })).ecrites, 0, "sans demande, aucun départ à annoncer");
  assert.equal((await monde(decor()).dire({ genre: "depart", refId: "ev" }, C)).ecrites, 0, "Chris n'avait rien demandé");
});

test("E ⑫ un groupe : le créateur, vers les membres qu'il vient d'ajouter — ni un tiers, ni la discussion d'une activité, ni le nom du groupe", async () => {
  const decor = { conversations: [{ id: "g1", is_group: true, created_by: A, group_name: "Viens ici" }, { id: "evgrp_1", is_group: true, created_by: A }, { id: "dm", is_group: false, created_by: A }],
    conv_members: ["g1", "evgrp_1", "dm"].flatMap((conv_id) => [A, B, C].map((user_id) => ({ conv_id, user_id }))) };
  const m = monde(decor);
  await m.dire({ genre: "groupe", refId: "g1", cibles: [B, D4] });
  assert.deepEqual(m.lignes().map((l) => [l.user_id, l.kind, l.ref_id]), [[B, "group_add", "g1"]], "Dora n'est pas membre ; Chris y était déjà");
  assert.ok(!JSON.stringify([m.lignes(), m.pushes]).includes("Viens ici"), "le nom du groupe est un texte libre");
  for (const [ref, de] of [["g1", B], ["evgrp_1", A], ["dm", A]]) assert.equal((await monde(decor).dire({ genre: "groupe", refId: ref, cibles: [C] }, de)).ecrites, 0, ref);
  assert.equal((await monde(decor).dire({ genre: "groupe", refId: "g1" })).ecrites, 0, "sans dire qui, personne");
});

test("E ⑬ une réaction à un message : son auteur, une fois par message ; retirée, à soi-même, hors du groupe ou conversation coupée : rien", async () => {
  const react = (id, target, x = {}) => ({ id, conv_id: "dm", from_id: A, content: JSON.stringify({ type: "react", target, emoji: "❤️", op: "add", ...x }), created_at: t(5) });
  const decor = (membreB = {}) => ({
    conv_messages: [{ id: "mb", conv_id: "dm", from_id: B, content: "salut", created_at: t(900) }, { id: "ma", conv_id: "dm", from_id: A, content: "yo", created_at: t(900) }, { id: "mx", conv_id: "autre", from_id: B, content: "x", created_at: t(900) },
      react("rx1", "mb"), react("rx2", "mb", { emoji: "🔥" }), react("rx3", "mb", { op: "remove" }), react("rx4", "ma"), react("rx5", "mx"), { ...react("rx6", "mb"), content: "pas du json" }],
    conv_members: [{ conv_id: "dm", user_id: A }, { conv_id: "dm", user_id: B, muted: false, ...membreB }],
  });
  const m = monde(decor());
  await m.dire({ genre: "message_reaction", refId: "rx1" });
  assert.deepEqual(m.lignes().map((l) => [l.user_id, l.kind, l.ref_id]), [[B, "message_reaction", "dm"]]);
  assert.equal((await m.dire({ genre: "message_reaction", refId: "rx2" })).ecrites, 0, "un autre emoji sur le même message");
  // Chacun dans un monde NEUF : l'identifiant déterministe masquerait la règle.
  for (const id of ["rx3", "rx4", "rx5", "rx6"]) assert.equal((await monde(decor()).dire({ genre: "message_reaction", refId: id })).ecrites, 0, id);
  assert.equal((await monde(decor({ muted: true })).dire({ genre: "message_reaction", refId: "rx1" })).ecrites, 0, "conversation coupée");
});

test("E ⑭ un commentaire épinglé par qui tient le fil ; un vote SANS dire de qui", async () => {
  const decor = {
    posts: [{ id: "pa", author_id: A }, { id: "sond", author_id: B }], post_comments: [{ id: "cb", post_id: "pa", author_id: B }],
    comment_interactions: [{ id: "ci1", kind: "pin", user_id: A, post_id: "pa", comment_id: "cb", payload: "1", created_at: t(5) }, { id: "ci2", kind: "pin", user_id: C, post_id: "pa", comment_id: "cb", payload: "1", created_at: t(5) }, { id: "ci3", kind: "pin", user_id: A, post_id: "pa", comment_id: "cb", payload: "0", created_at: t(5) }],
    bobine_sondage_votes: [{ post_id: "sond", user_id: A, choix: 1, created_at: t(5) }],
  };
  const m = monde(decor);
  await m.dire({ genre: "epingle", refId: "ci1" });
  assert.deepEqual(m.lignes().map((l) => [l.user_id, l.kind]), [[B, "comment_pin"]]);
  assert.equal((await monde(decor).dire({ genre: "epingle", refId: "ci2" }, C)).ecrites, 0, "Chris ne tient pas ce fil");
  assert.equal((await monde(decor).dire({ genre: "epingle", refId: "ci3" })).ecrites, 0, "un retrait d'épingle");
  await m.dire({ genre: "vote", refId: "sond" });
  const vote = m.lignes().at(-1);
  assert.deepEqual([vote.user_id, vote.kind, vote.from_id, vote.content], [B, "poll_vote", null, "Quelqu'un a voté à ton sondage"]);
  assert.ok(!JSON.stringify([vote, m.pushes.at(-1)]).includes("Alex"));
});

test("E ⑮ écartés : le blocage dans un sens ou l'autre, le compte en suppression, un fait ancien ou d'un autre — et une lecture en panne n'écrit RIEN", async () => {
  const posts = [{ id: "p1", author_id: A, content: "x", created_at: t(20) }, { id: "vieux", author_id: A, content: "x", created_at: t(3 * 86400) }];
  const abonnes = [suivi(B, A), suivi(C, A), suivi(D4, A), suivi(E5, A)];
  const m = monde({ posts, follows: abonnes, blocks: [{ blocker_id: B, blocked_id: A }, { blocker_id: A, blocked_id: C }], comptes_en_suppression: [{ user_id: D4, statut: "en_cours" }] });
  await m.dire({ genre: "publication", refId: "p1" });
  assert.deepEqual(versQui(m), [E5]);
  assert.equal((await monde({ posts }).dire({ genre: "publication", refId: "vieux" })).ecrites, 0);
  assert.equal((await monde({ posts }).dire({ genre: "publication", refId: "p1" }, B)).ecrites, 0, "B n'annonce pas la publication de A");
  for (const table of ["posts", "follows", "blocks", "comptes_en_suppression"]) {
    const p = monde({ posts });
    p.base.panne = (r) => (r.table === table ? { code: "57014", message: "panne" } : null);
    assert.equal((await p.dire({ genre: "publication", refId: "p1" })).ok, false, table);
    assert.equal(p.lignes().length, 0, table);
  }
});

test("E ⑯ le corps ne choisit ni destinataire ni texte : genre, référence, cible ou compte hors forme → refus ; le débit de la base arrête la suite sans rien casser", async () => {
  const posts = [{ id: "p1", author_id: A, content: "x", created_at: t(20) }];
  const m = monde({ posts });
  for (const d of [null, "x", {}, { genre: "publication" }, { genre: "inconnu", refId: "p1" }, { genre: "constructor", refId: "p1" }, { genre: "publication", refId: "p1,or=(1)" }, { genre: "publication", refId: 12 }]) assert.equal((await m.dire(d)).ok, false, JSON.stringify(d));
  assert.equal((await m.dire({ genre: "publication", refId: "p1" }, "pas-un-uuid")).ok, false);
  assert.equal(m.lignes().length, 0);
  assert.ok(GENRES_EVENEMENT.includes("avis") && Object.isFrozen(GENRES_EVENEMENT));
  // 60 abonnés : MAX_ABONNES lignes au plus (la base refuse la 61e de la minute, service_role compris).
  const foule = Array.from({ length: 60 }, (_, i) => String(i).padStart(8, "0") + "-0000-4000-8000-000000000000");
  const f = monde({ posts, follows: foule.map((id) => suivi(id, A)) });
  assert.equal((await f.dire({ genre: "publication", refId: "p1" })).ecrites, MAX_ABONNES);
  // La base refuse le 3e paquet (débit) : les deux premiers sont écrits, et poussés.
  const d = monde({ posts, follows: foule.map((id) => suivi(id, A)), push_subscriptions: foule.map(appareil) });
  let paquets = 0;
  d.base.panne = (r) => (r.table === "notifications" && r.type === "upsert" && ++paquets > 2 ? { code: "P0001", message: "rate limit" } : null);
  const r = await d.dire({ genre: "publication", refId: "p1" });
  assert.deepEqual([r.ecrites, r.envoyees], [20, 20]);
  assert.equal(echapper(`<b onclick="x">'&`), "&lt;b onclick=&quot;x&quot;&gt;&#39;&amp;");
  assert.notEqual(await identifiantEvenement(["a", "b"]), await identifiantEvenement(["a", "c"]));
});

// ─── R : l'envoi et le rattrapage de la veille ──────────────────────────────────────────────
const enAttente = (x) => ({ id: "n_" + Math.random().toString(36).slice(2), from_id: A, user_id: B, kind: "comment", ref_id: "pb", seen: false, push_le: null, origine: "client", created_at: t(300), ...x });
const rattraper = (m, options = {}, maintenant = T0) => pousserEnAttente(m.admin, async (sub, corps) => { m.pushes.push({ a: sub.endpoint.split("/").pop(), ...JSON.parse(corps) }); }, null, { maintenant, ...options });
const FAIT = { posts: [{ id: "pb", author_id: B }], post_comments: [{ id: "c1", post_id: "pb", author_id: A, content: "x", created_at: t(301) }] };

test("R ① la push perdue d'un commentaire repart au tour suivant, une seule fois", async () => {
  const m = monde({ ...FAIT, notifications: [enAttente({ id: "n_perdue" })] });
  assert.deepEqual(await rattraper(m), { vues: 1, envoyees: 1 });
  assert.equal(m.pushes[0].text, "Alex <x> a commenté ta publication");
  assert.deepEqual(await rattraper(m), { vues: 0, envoyees: 0 });
  assert.equal(m.pushes.length, 1);
});

test("R ② la place libérée, le refus, l'activité supprimée : écrits par la base, aucun écran ne les poussait", async () => {
  const m = monde({ notifications: [
    enAttente({ id: "n_pa_ev_1", kind: "event_update", ref_id: "ev", origine: "serveur" }),
    enAttente({ id: "n_sup_1", kind: "event_cancelled", ref_id: "ev", origine: "serveur" }),
    enAttente({ id: "n_m_1", kind: "moderation", from_id: B, ref_id: "pb", origine: "serveur" }),
  ] });
  assert.equal((await rattraper(m)).envoyees, 3);
  assert.deepEqual(m.pushes.map((p) => p.kind).sort(), ["event_cancelled", "event_update", "moderation"]);
});

test("R ③ ne repart pas : trop neuve (l'envoi direct y travaille), trop vieille (mise en service), lue, déjà poussée, réaction, confirmation (sa file), sans preuve, bloquée", async () => {
  const cas = {
    neuve: { created_at: t(AGE_MIN_MS / 1000 - 5) }, vieille: { created_at: t(FENETRE_RATTRAPAGE_MS / 1000 + 5) }, lue: { seen: true }, poussee: { push_le: t(200) },
    reaction: { kind: "like" }, confirmation: { kind: "event_accepted", origine: "serveur" }, sansPreuve: { from_id: C }, demo: { user_id: "u_demo" },
  };
  for (const [nom, x] of Object.entries(cas)) {
    const m = monde({ ...FAIT, notifications: [enAttente(x)] });
    assert.equal((await rattraper(m)).envoyees, 0, nom);
    assert.equal(m.pushes.length, 0, nom);
  }
  // Une réaction ou une confirmation (sa propre file) ne prend même pas une place du tour.
  for (const x of [cas.reaction, cas.confirmation]) assert.equal((await rattraper(monde({ notifications: [enAttente(x)] }))).vues, 0, x.kind);
  for (const b of [{ blocker_id: A, blocked_id: B }, { blocker_id: B, blocked_id: A }]) assert.equal((await rattraper(monde({ ...FAIT, notifications: [enAttente({})], blocks: [b] }))).envoyees, 0);
  const panne = monde({ ...FAIT, notifications: [enAttente({})] });
  panne.base.panne = (r) => (r.table === "blocks" ? { message: "panne" } : null);
  assert.equal((await rattraper(panne)).envoyees, 0, "blocage illisible : pas de push");
});

test("R ④ `avis` : l'app fait sonner TOUT DE SUITE ce que la base vient d'écrire pour CETTE activité, et rien d'autre", async () => {
  const m = monde({ ...FAIT, notifications: [
    enAttente({ id: "n_pi_refus_1", kind: "event_update", ref_id: "ev", origine: "serveur", created_at: t(1) }),
    enAttente({ id: "n_pi_refus_2", kind: "event_update", ref_id: "ailleurs", origine: "serveur", created_at: t(1) }),
    enAttente({ id: "n_client", ref_id: "ev", created_at: t(1) }),
  ] });
  // N'importe quel compte peut le demander : cela n'avance que des envois que la veille ferait seule.
  const r = await m.dire({ type: "evenement", genre: "avis", refId: "ev" }, C);
  assert.deepEqual([r.ok, r.ecrites, r.envoyees], [true, 0, 1]);
  assert.equal(m.pushes[0].text, "Ta demande de participation n'a pas été retenue");
  assert.equal(m.pushes[0].eventId, "ev");
  // Une ligne d'un AUTRE compte, preuve faite, à la seconde où son propre envoi part : laissée à lui.
  const direct = monde({ ...FAIT, notifications: [enAttente({ created_at: t(1) })] });
  assert.equal((await direct.dire({ genre: "avis", refId: "pb" }, C)).envoyees, 0);
});

test("R ⑤ une ligne d'événement repart au rattrapage sans refaire sa preuve ; un message d'une conversation coupée, jamais", async () => {
  const id = await identifiantEvenement(["repost", "s1", B]);
  const m = monde({
    notifications: [enAttente({ id, kind: "repost", ref_id: "pb" }), enAttente({ id: "n_msg_1", kind: "message", ref_id: "dm", origine: "serveur" })],
    conversations: [{ id: "dm", is_group: false }], conv_messages: [{ id: "msg", conv_id: "dm", from_id: A, created_at: t(301) }], conv_members: [{ conv_id: "dm", user_id: A }, { conv_id: "dm", user_id: B, muted: true }],
  });
  assert.equal((await rattraper(m)).envoyees, 1);
  assert.equal(m.pushes[0].text, "Alex <x> a republié ta publication");
  // Coupée ENTRE la réaction et le rattrapage : la ligne existe déjà, elle ne sonne pas.
  const coupee = monde({ notifications: [enAttente({ id: await identifiantEvenement(["message_reaction", "mb", A, B]), kind: "message_reaction", ref_id: "dm" })], conv_members: [{ conv_id: "dm", user_id: B, muted: true }] });
  assert.equal((await rattraper(coupee)).envoyees, 0);
});

test("R ⑥ pousserLignes : un appareil qui refuse n'arrête pas les autres, un abonnement mort s'oublie, et chaque genre a son emoji", async () => {
  const m = monde({ notifications: [enAttente({ id: "n1" }), enAttente({ id: "n2", user_id: C })] });
  const envoyer = async (sub) => { if (sub.endpoint.endsWith(B)) throw Object.assign(new Error("parti"), { statusCode: 410 }); m.pushes.push(sub.endpoint); };
  const ligne = (id, user_id) => ({ id, user_id, from_id: A, kind: "comment", refId: "pb", texte: "x" });
  assert.equal(await pousserLignes({ admin: m.admin, envoyer, lignes: [ligne("n1", B), ligne("n2", C)] }), 1);
  assert.ok(!m.base.table("push_subscriptions").some((s) => s.user_id === B));
  assert.ok(m.base.table("push_subscriptions").some((s) => s.user_id === C));
  for (const g of GENRES_PUSH) if (!["message_groupe", "comment_reponse", "like", "follow_accept", "event_accepted"].includes(g)) assert.notEqual(emojiDePush(g), "🔔", g);
  assert.equal(emojiDePush("constructor"), "🔔");
});
