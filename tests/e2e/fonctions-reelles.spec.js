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
//   ④ douze questions lancées ensemble : huit passent, la base compte juste.
//
// ⚠️ ELLE ÉCRIT : opt-in `PASSIO_E2E_MULTI`, et elle REFUSE toute autre cible que le staging.
// Fiche : docs/journal/serveur-securite-base.md, « 🧪 TROIS FONCTIONS SERVEUR ».
// ═══════════════════════════════════════════════════════════════════════════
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
