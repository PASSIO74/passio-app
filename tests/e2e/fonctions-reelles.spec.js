// ═══════════════════════════════════════════════════════════════════════════
// VERROU — L'EXPORT, LES NOTIFICATIONS ET L'ASSISTANT, SUR LA VRAIE BASE DE LA COPIE (2026-12-24)
//
// Ces trois fonctions n'étaient éprouvées que contre une base imaginée (`tests/unit/*-chemins.test.mjs`) : un
// droit retiré, une colonne renommée, une fonction SQL absente ou un déclencheur changé les cassait sans un
// rouge. Même remède que `paiements-reel` : le vrai `index.ts` de CETTE branche, de vrais jetons, la vraie
// base. Seuls sont imités le service push et l'assistant : rien n'est envoyé à personne.
//   ① sans jeton, les trois refusent ;
//   ② mon export porte MES lignes, d'un seul instantané, et rien de l'autre compte ;
//   ③ s'abonner prévient, une seule fois, avec le texte du serveur ; sans lien ou bloqué, rien ne part ;
//   ④ douze questions lancées ensemble : huit passent, la base compte juste ;
//   ⑤ (2026-12-28) ce qui se passe dans l'app prévient, une fois, et un tiers ne fabrique rien.
//
// ⚠️ ELLE ÉCRIT : opt-in `PASSIO_E2E_MULTI`, et elle REFUSE toute autre cible que le staging.
// Fiche : docs/journal/serveur-securite-base.md, « 🧪 TROIS FONCTIONS SERVEUR ».
// ═══════════════════════════════════════════════════════════════════════════
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { test, expect } = require("@playwright/test");
const { cibleSupabase } = require("./cible-supabase");
const { configAdmin } = require("./compte-e2e");
const { signupUser } = require("./qa-helper");
const { STAGING, exigerCopie, chargerFonctionReelle, fermerReseau } = require("./fonction-reelle");

test("export, notifications, assistant : vraies fonctions, vraie base, deux vrais comptes", async ({ browser }, testInfo) => {
  test.skip(!process.env.PASSIO_E2E_MULTI, "écrit en base : opt-in PASSIO_E2E_MULTI, sur le staging seulement");
  test.setTimeout(180000);

  const cfg = configAdmin(), cible = cibleSupabase();
  exigerCopie(cfg, cible);
  const questions = [], pushes = [];
  const rouvrirReseau = fermerReseau((url, init) => {
    if (url.hostname !== "api.anthropic.com") return undefined;
    questions.push(JSON.parse(init.body).messages[0].content);
    return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: "Commence par la lumière." }] }), { status: 200, headers: { "content-type": "application/json" } });
  });
  const service = { apikey: cfg.cle, Authorization: "Bearer " + cfg.cle, "Content-Type": "application/json" };
  const base = async (methode, chemin, corps) => {
    const r = await fetch(cfg.url + "/rest/v1/" + chemin, { method: methode, headers: { ...service, Prefer: methode === "GET" ? "" : "return=minimal" }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
    expect(r.ok, `${methode} ${chemin.split("?")[0]} (${r.status})`).toBe(true);
    return methode === "GET" ? r.json() : null;
  };
  const contextes = [];
  let lea, ben;
  // Les comptes sont repris d'un passage à l'autre : ce que la suite pose entre eux part avant et après.
  const nettoyer = async () => {
    for (const [a, b] of [[lea, ben], [ben, lea]]) {
      await base("DELETE", `blocks?blocker_id=eq.${a.uid}&blocked_id=eq.${b.uid}`);
      await base("DELETE", `follows?follower_id=eq.${a.uid}&following_id=eq.${b.uid}`);
      await base("DELETE", `notifications?user_id=eq.${a.uid}&from_id=eq.${b.uid}`);
      await base("DELETE", `push_subscriptions?user_id=eq.${a.uid}`);
      await base("DELETE", `analytics_events?user_id=eq.${a.uid}&event=in.(edge_ask-ai,edge_notify-call,edge_export-account)`);
    }
  };
  try {
    const ouvrir = async (prenom) => {
      const contexte = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
      contextes.push(contexte);
      // L'app pousse elle-même vers la fonction DÉPLOYÉE sur la copie : elle réserverait la notification à notre place.
      await contexte.route(/\/functions\/v1\/notify-call(\?|$)/, (route) => route.abort());
      const page = await contexte.newPage();
      const uid = await signupUser(page, prenom);
      const vise = await page.evaluate(() => (typeof SUPABASE_URL === "string" ? SUPABASE_URL : null));
      if (!vise || !vise.includes(STAGING)) throw new Error("la page ne vise pas la copie de test : " + vise);
      const jeton = await page.evaluate(async () => (await supa.auth.getSession()).data.session.access_token);
      const courriel = await page.evaluate(async () => (await supa.auth.getSession()).data.session.user.email);
      return { page, uid, jeton, courriel };
    };
    lea = await ouvrir("Léa");
    ben = await ouvrir("Ben");
    await nettoyer();

    const envoi = { default: { setVapidDetails() {}, sendNotification: async (abonnement, charge) => { pushes.push({ a: abonnement.endpoint, ...JSON.parse(charge) }); return { statusCode: 201 }; } } };
    // ⚠️ Un seul `env` pour les trois : chaque chargement remplace `globalThis.Deno`, la dernière chargée décide.
    const env = { VAPID_PUBLIC_KEY: "cle-publique-imitee", VAPID_PRIVATE_KEY: "cle-privee-imitee", ASK_AI_ACTIF: "1", ANTHROPIC_API_KEY: "cle-imitee" };
    const exporter = await chargerFonctionReelle("export-account", { cfg, cible, env });
    const notifier = await chargerFonctionReelle("notify-call", { cfg, cible, env, modules: { "npm:web-push@3.6.7": envoi } });
    const assister = await chargerFonctionReelle("ask-ai", { cfg, cible, env });
    const appeler = async (fonction, qui, corps = {}) => {
      const r = await fonction(new Request("https://banc.local/", { method: "POST", headers: { "Content-Type": "application/json", ...(qui ? { Authorization: "Bearer " + qui.jeton } : {}) }, body: JSON.stringify(corps) }));
      return { statut: r.status, corps: await r.json(), entetes: r.headers };
    };

    // ① Sans jeton, personne n'entre.
    for (const [nom, f] of [["export-account", exporter], ["notify-call", notifier], ["ask-ai", assister]]) expect((await appeler(f, null)).statut, `${nom} sans jeton`).toBe(401);

    // ③ Pas encore de lien : Ben ne réveille pas Léa.
    await base("POST", "push_subscriptions", { endpoint: `https://fcm.googleapis.com/fcm/send/banc-${lea.uid}`, user_id: lea.uid, subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/banc-${lea.uid}`, keys: { p256dh: "x", auth: "x" } } });
    const reveiller = () => appeler(notifier, ben, { type: "notif", toUserId: lea.uid, kind: "follow", text: "TEXTE FORGÉ", fromName: "NOM FORGÉ" });
    expect((await reveiller()).corps.sent, "aucune notification en base : rien ne part").toBe(0);
    // Il s'abonne par l'app : le déclencheur écrit la notification, la push en est l'écho.
    const suivi = await ben.page.evaluate(async (id) => supaFollowUser(id), lea.uid);
    expect(suivi && suivi.ok, "l'abonnement est écrit").toBe(true);
    const [ligne] = await base("GET", `notifications?user_id=eq.${lea.uid}&from_id=eq.${ben.uid}&select=*`);
    expect(ligne && ligne.kind, "la base a écrit la notification").toBe("follow");
    const nom = (await base("GET", `profiles?id=eq.${ben.uid}&select=username`))[0].username;
    expect((await reveiller()).corps.sent).toBe(1);
    expect(pushes).toHaveLength(1);
    expect(pushes[0].text, "le texte vient du serveur").toBe(`${nom} a commencé à te suivre`);
    expect(JSON.stringify(pushes[0])).not.toContain("FORGÉ");
    expect((await reveiller()).corps.sent, "la même notification ne repart pas").toBe(0);
    // Bloqué : la réponse est celle d'un appareil absent.
    await base("PATCH", `notifications?id=eq.${encodeURIComponent(ligne.id)}`, { push_le: null });
    await base("POST", "blocks", { blocker_id: lea.uid, blocked_id: ben.uid });
    expect((await reveiller()).corps).toEqual({ ok: true, sent: 0, note: "aucun appareil abonné" });
    expect(pushes, "aucune push après le blocage").toHaveLength(1);

    // ② L'export de Ben : le sien, entier, d'un seul instantané.
    await base("DELETE", `blocks?blocker_id=eq.${lea.uid}&blocked_id=eq.${ben.uid}`);
    await base("DELETE", `follows?follower_id=eq.${ben.uid}&following_id=eq.${lea.uid}`);
    await base("POST", "follows", { follower_id: ben.uid, following_id: lea.uid });
    const dossier = await appeler(exporter, ben);
    expect(dossier.statut).toBe(200);
    expect(dossier.entetes.get("content-disposition")).toContain(ben.uid.slice(0, 8));
    const texte = JSON.stringify(dossier.corps);
    expect(texte, "son adresse y est").toContain(ben.courriel);
    expect(texte, "celle de l'autre compte, jamais").not.toContain(lea.courriel);
    expect(texte, "ses appareils à elle non plus").not.toContain("banc-" + lea.uid);
    const { tables, bilan } = dossier.corps;
    expect(tables.profiles.map((l) => l.id)).toEqual([ben.uid]);
    expect(tables.follows.map((l) => l.following_id)).toContain(lea.uid);
    expect(tables.follows.every((l) => l.follower_id === ben.uid), "ses abonnements à lui seulement").toBe(true);
    expect(bilan.erreurs, "toutes les tables annoncées se lisent").toEqual([]);
    expect(bilan.instantane && bilan.instantane.snapshot, "un seul instantané").toBeTruthy();

    // ④ L'assistant : le plafond tient sous une salve (8 par minute), compté par la base.
    const salve = await Promise.all(Array.from({ length: 12 }, (_, i) => appeler(assister, ben, { query: "question " + i })));
    expect(salve.filter((r) => r.statut === 200)).toHaveLength(8);
    expect(salve.filter((r) => r.statut === 429)).toHaveLength(4);
    expect(questions, "un refus ne coûte rien").toHaveLength(8);
    expect(salve.find((r) => r.statut === 200).corps.text).toBe("Commence par la lumière.");
    expect((await appeler(assister, lea, { query: "et moi ?" })).statut, "le plafond de Ben n'est pas celui de Léa").toBe(200);
  } finally {
    if (lea && ben) await nettoyer().catch((e) => console.log("nettoyage : " + e.message));
    rouvrirReseau();
    await Promise.all(contextes.map((c) => c.close().catch(() => {})));
  }
});

// ⑤ UNE NOTIFICATION POUR TOUT CE QUI SE PASSE (2026-12-28, _shared/evenements.js et envoi-lignes.js). Ce que la
// base imaginée des bancs ne peut pas dire : `upsert … ignoreDuplicates` rend-il la seule ligne neuve, les vrais
// déclencheurs (`trg_rate_limit`, `trg_notifications_preuve`) la laissent-ils passer, le plafond à part compte-t-il ?
test("événements et rattrapage : la ligne s'écrit une fois, la push part, un tiers ne fabrique rien", async ({ browser }, testInfo) => {
  test.skip(!process.env.PASSIO_E2E_MULTI, "écrit en base : opt-in PASSIO_E2E_MULTI, sur le staging seulement");
  test.setTimeout(180000);

  const cfg = configAdmin(), cible = cibleSupabase();
  exigerCopie(cfg, cible);
  const pushes = [], contextes = [], publications = [];
  const rouvrirReseau = fermerReseau(() => undefined);
  const service = { apikey: cfg.cle, Authorization: "Bearer " + cfg.cle, "Content-Type": "application/json" };
  const base = async (methode, chemin, corps) => {
    const r = await fetch(cfg.url + "/rest/v1/" + chemin, { method: methode, headers: { ...service, Prefer: methode === "GET" ? "" : "return=minimal" }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
    expect(r.ok, `${methode} ${chemin.split("?")[0]} (${r.status})`).toBe(true);
    return methode === "GET" ? r.json() : null;
  };
  let lea, ben, conv = null;
  const nettoyer = async () => {
    for (const [a, b] of [[lea, ben], [ben, lea]]) {
      await base("DELETE", `blocks?blocker_id=eq.${a.uid}&blocked_id=eq.${b.uid}`);
      await base("DELETE", `follows?follower_id=eq.${a.uid}&following_id=eq.${b.uid}`);
      await base("DELETE", `notifications?user_id=eq.${a.uid}&from_id=eq.${b.uid}`);
      await base("DELETE", `push_subscriptions?user_id=eq.${a.uid}`);
      await base("DELETE", `analytics_events?user_id=eq.${a.uid}&event=in.(edge_notify-call,edge_notify-call-evenements)`);
    }
    if (conv) for (const [table, colonne] of [["conv_messages", "conv_id"], ["conv_members", "conv_id"], ["conversations", "id"]]) await base("DELETE", `${table}?${colonne}=eq.${conv}`);
    if (publications.length) await base("DELETE", `posts?id=in.(${publications.join(",")})`);
  };
  try {
    const ouvrir = async (prenom) => {
      const contexte = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
      contextes.push(contexte);
      // L'app signale elle-même ses gestes à la fonction DÉPLOYÉE sur la copie : ici, c'est celle de la branche qui répond.
      await contexte.route(/\/functions\/v1\/notify-call(\?|$)/, (route) => route.abort());
      const page = await contexte.newPage();
      const uid = await signupUser(page, prenom);
      const vise = await page.evaluate(() => (typeof SUPABASE_URL === "string" ? SUPABASE_URL : null));
      if (!vise || !vise.includes(STAGING)) throw new Error("la page ne vise pas la copie de test : " + vise);
      return { page, uid, jeton: await page.evaluate(async () => (await supa.auth.getSession()).data.session.access_token) };
    };
    lea = await ouvrir("Léa");
    ben = await ouvrir("Ben");
    await nettoyer();

    const envoyer = async (abonnement, charge) => { pushes.push({ a: abonnement.endpoint, ...JSON.parse(charge) }); return { statusCode: 201 }; };
    const env = { VAPID_PUBLIC_KEY: "cle-publique-imitee", VAPID_PRIVATE_KEY: "cle-privee-imitee" };
    const notifier = await chargerFonctionReelle("notify-call", { cfg, cible, env, modules: { "npm:web-push@3.6.7": { default: { setVapidDetails() {}, sendNotification: envoyer } } } });
    const appeler = async (qui, corps) => {
      const r = await notifier(new Request("https://banc.local/", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + qui.jeton }, body: JSON.stringify(corps) }));
      return { statut: r.status, corps: await r.json() };
    };
    const dire = (qui, genre, refId) => appeler(qui, { type: "evenement", genre, refId });
    const lignes = (pour, de, kind) => base("GET", `notifications?user_id=eq.${pour.uid}&from_id=eq.${de.uid}&kind=eq.${kind}&select=*`);
    const erreurDe = (page, table, ligne) => page.evaluate(async ([t, l]) => {
      const { error } = await supa.from(t).insert({ ...l, [t === "conv_messages" || t === "notifications" ? "from_id" : "author_id"]: MY_UID });
      return error ? String(error.code) + " " + error.message : null;
    }, [table, ligne]);
    const publier = async () => {
      const id = "post_banc_" + Date.now().toString(36) + publications.length;
      publications.push(id);
      expect(await erreurDe(lea.page, "posts", { id, passion_id: "musique", mood: "all", content: "Publication du banc des notifications [test auto]", media_url: null, created_at: new Date().toISOString() }), "Léa publie").toBeNull();
      return id;
    };

    // Comptes publics (un compte neuf peut être privé), Ben suit Léa et a un appareil.
    for (const c of [lea, ben]) await base("PATCH", `profiles?id=eq.${c.uid}`, { is_private: false });
    await base("POST", "follows", { follower_id: ben.uid, following_id: lea.uid });
    await base("POST", "push_subscriptions", { endpoint: `https://fcm.googleapis.com/fcm/send/banc-${ben.uid}`, user_id: ben.uid, subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/banc-${ben.uid}`, keys: { p256dh: "x", auth: "x" } } });
    const nom = (await base("GET", `profiles?id=eq.${lea.uid}&select=username`))[0].username;

    // Léa publie : son abonné l'apprend, une fois ; rejouer n'écrit rien et ne sonne pas.
    const post = await publier();
    expect(await dire(lea, "publication", post)).toEqual({ statut: 200, corps: { ok: true } });
    const annonces = await lignes(ben, lea, "new_post");
    expect(annonces, "une ligne pour l'abonné").toHaveLength(1);
    expect(annonces[0].id).toMatch(/^n_pi_ev_[0-9a-f]{24}$/);
    expect(annonces[0].ref_id).toBe(post);
    expect(annonces[0].push_le, "la push est réservée en base").toBeTruthy();
    expect(pushes.map((p) => [p.kind, p.text])).toEqual([["new_post", `${nom} vient de publier`]]);
    await dire(lea, "publication", post);
    expect(await lignes(ben, lea, "new_post"), "rejouée : pas de seconde ligne").toHaveLength(1);
    expect(pushes, "ni de seconde push").toHaveLength(1);
    // Ben annonce la publication de Léa : elle n'est pas de lui, et la réponse ne le lui dit pas.
    expect(await dire(ben, "publication", post)).toEqual({ statut: 200, corps: { ok: true } });
    expect(await lignes(lea, ben, "new_post")).toEqual([]);

    // Ben commente ; Léa répond à SON commentaire : la cloche le disait, le téléphone jamais (0 sur 7 en production).
    const commentaire = "c_banc_" + Date.now().toString(36);
    expect(await erreurDe(ben.page, "post_comments", { id: commentaire, post_id: post, content: "Commentaire du banc", created_at: new Date().toISOString() }), "Ben commente").toBeNull();
    // Un vrai fait derrière elle, une ligne au nom du serveur reste refusée à un client.
    expect(await erreurDe(ben.page, "notifications", { id: "n_pi_ev_0123456789abcdef01234567", user_id: lea.uid, kind: "comment", ref_id: post, content: "forgée" }), "identifiant réservé").toMatch(/^42501/);
    expect(await lea.page.evaluate(async ([c, p, b]) => [await supaCommentInteract(c, p, "reply", "Merci !"), await supaInsertNotif(b, "comment", p, "a répondu à ton commentaire")], [commentaire, post, ben.uid]), "la réponse et sa ligne").toEqual([true, true]);
    const sonner = async () => (await appeler(lea, { type: "notif", toUserId: ben.uid, kind: "comment" })).corps.sent;
    expect(await sonner()).toBe(1);
    expect(pushes.at(-1).text).toBe(`${nom} a répondu à ton commentaire`);
    expect(await sonner(), "une fois").toBe(0);

    // LE RATTRAPAGE : la même ligne, comme si l'appel du téléphone s'était perdu il y a deux minutes.
    const [reponse] = await lignes(ben, lea, "comment");
    await base("PATCH", `notifications?id=eq.${encodeURIComponent(reponse.id)}`, { push_le: null, created_at: new Date(Date.now() - 120000).toISOString() });
    const { pousserEnAttente } = await import(pathToFileURL(path.resolve(__dirname, "../../supabase/functions/_shared/envoi-lignes.js")).href);
    const admin = require("@supabase/supabase-js").createClient(cfg.url, cfg.cle, { auth: { persistSession: false, autoRefreshToken: false } });
    const avant = pushes.length;
    const pourBen = () => pushes.slice(avant).filter((p) => p.a.endsWith(ben.uid)).map((p) => p.text);
    await pousserEnAttente(admin, envoyer, null);
    expect(pourBen()).toEqual([`${nom} a répondu à ton commentaire`]);
    await pousserEnAttente(admin, envoyer, null);
    expect(pourBen(), "un second tour ne renvoie rien").toHaveLength(1);

    // Une réaction à un message : à son auteur, et changer d'emoji ne resonne pas.
    conv = await lea.page.evaluate((b) => supaCreateConversation(b), ben.uid);
    expect(conv, "la conversation existe").toBeTruthy();
    const message = "m_banc_" + Date.now().toString(36);
    expect(await erreurDe(ben.page, "conv_messages", { id: message, conv_id: conv, content: "Salut Léa", created_at: new Date().toISOString() }), "Ben écrit").toBeNull();
    for (const [i, emoji] of ["❤️", "😂"].entries()) {
      const id = "rx_banc_" + i + "_" + Date.now().toString(36);
      expect(await erreurDe(lea.page, "conv_messages", { id, conv_id: conv, content: JSON.stringify({ type: "react", target: message, emoji, op: "add" }), created_at: new Date().toISOString() }), "Léa réagit").toBeNull();
      await dire(lea, "message_reaction", id);
    }
    expect((await lignes(ben, lea, "message_reaction")).map((l) => l.ref_id)).toEqual([conv]);
    expect(pushes.filter((p) => p.kind === "message_reaction").map((p) => p.text)).toEqual([`${nom} a réagi à ton message`]);

    // Ben bloque Léa : elle publie encore, il n'en apprend rien.
    await base("POST", "blocks", { blocker_id: ben.uid, blocked_id: lea.uid });
    expect(await dire(lea, "publication", await publier())).toEqual({ statut: 200, corps: { ok: true } });
    expect(await lignes(ben, lea, "new_post"), "aucune ligne après le blocage").toHaveLength(1);
  } finally {
    if (lea && ben) await nettoyer().catch((e) => console.log("nettoyage : " + e.message));
    rouvrirReseau();
    await Promise.all(contextes.map((c) => c.close().catch(() => {})));
  }
});
