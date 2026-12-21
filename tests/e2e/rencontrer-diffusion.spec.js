// Rencontrer — LA NOTIFICATION D'UN MESSAGE DE GROUPE EST DIFFUSÉE PAR LA BASE
// (2026-11-28). Faux serveur PostgREST multi-comptes (vrai SDK, vrais handlers),
// avec le miroir de `notifier_message_conversation`
// (migrations/migration_rencontrer_diffusion_2026-11-28.sql, banc SQL :
// tests/sql/migration-rencontrer-diffusion.test.sh) et le compte des invocations
// de `notify-call`. AUCUNE écriture réelle.
//
// Défaut fermé (dossier DIS, sujet 154) : `_notifierMessage` écrivait UNE ligne
// `notifications` par membre depuis le navigateur de l'expéditeur, et invoquait
// UNE fois `notify-call` par ligne. La base refuse au-delà de 60 lignes par minute
// et par émetteur, `notify-call` au-delà de 20 invocations : dans une discussion
// de 100, des membres sans cloche, la plupart sans push. Désormais :
//   ① la base est appelée (une RPC), puis UNE invocation « diffusion » — aucune
//      ligne écrite par le client, aucune push par membre ;
//   ② fonction ABSENTE (base pas encore migrée, PGRST202) : la boucle bornée
//      d'avant, et deux membres au même préfixe de 8 ont chacun leur ligne ;
//   ③ un refus de la base (fenêtre de 5 min d'une base d'AVANT le 2026-12-21,
//      42501, 42883 d'une autre fonction) ne retombe PAS sur la boucle ;
//   ① bis (2026-12-21) CHAQUE message prévient : trois messages de suite, trois
//      RPC et trois diffusions — la fenêtre de 5 minutes est retirée des deux côtés ;
//   ④ `notify-call` d'avant (400 « toUserId requis ») : une push par membre,
//      bornée, et toujours aucune ligne écrite par le client ;
//   ⑤ la vraie voie d'envoi (`_sendTextToSupa`) passe par la RPC avec
//      l'identifiant du message écrit en base.
//
// Contre-épreuve : ①, ②, ③, ④ et ⑤ sont rouges sur le code d'avant (servi à part).
const { test, expect } = require("@playwright/test");
const { FauxServeur, ouvrirCompte } = require("./audit-2026-11-parcours-faux-serveur");

const B = "bbbbbbbb-0000-4000-8000-000000000081";
const X1 = "abcdef01-0000-4000-8000-000000000001";
const X2 = "abcdef01-0000-4000-8000-000000000002";
const membre = (n) => String(n).padStart(8, "0") + "-0000-4000-8000-" + String(n).padStart(12, "0");
const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" } });

// Faux serveur + miroir de `notifier_message_conversation` + `notify-call`.
//   srv.rpcNotifier : "presente" (défaut), "absente" (PGRST202), ou une réponse { status, body }
//   srv.fonctionAncienne : true = le déploiement d'avant (400 sur un corps sans destinataire)
function serveur() {
  const srv = new FauxServeur();
  srv.compte(B, "bob_df");
  srv.invocations = [];
  srv.rpcNotifier = "presente";
  srv.fonctionAncienne = false;
  const orig = srv.traiter.bind(srv);
  srv.traiter = async function (req) {
    const url = new URL(req.url()); const m = req.method();
    let body = null; try { body = JSON.parse(req.postData() || "null"); } catch (e) {}
    if (m === "POST" && /\/functions\/v1\/notify-call$/.test(url.pathname)) {
      srv.invocations.push(body || {});
      if (body && body.type === "diffusion") {
        if (srv.fonctionAncienne) return json(400, { error: "toUserId requis" });
        const lignes = srv.t.notifications.filter((n) => n.origine === "serveur" && n.kind === body.genre && n.ref_id === body.refId
          && String(n.id).startsWith("n_" + body.msgId + "_"));
        return json(200, { ok: true, diffusion: true, sent: lignes.length, reste: false });
      }
      return json(200, { ok: true, sent: 0 });
    }
    if (m === "POST" && /\/rest\/v1\/rpc\/notifier_message_conversation$/.test(url.pathname)) {
      srv.journal.push({ t: Date.now(), m, table: "notifier_message_conversation", rpc: true, body });
      if (srv.rpcNotifier === "absente") return json(404, { code: "PGRST202", message: "Could not find the function public.notifier_message_conversation(p_conv_id, p_msg_id) in the schema cache" });
      if (srv.rpcNotifier !== "presente") return json(srv.rpcNotifier.status, srv.rpcNotifier.body);
      // Miroir : membre ET auteur. Plus de fenêtre depuis le 2026-12-21 (chaque message prévient).
      const auth = (req.headers()["authorization"] || "").replace(/^Bearer\s+/i, "");
      let moi = null; try { moi = JSON.parse(Buffer.from(auth.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")).sub; } catch (e) {}
      const conv = body && body.p_conv_id, msg = body && body.p_msg_id;
      if (!srv.isConvMember(conv, moi)) return json(200, { ok: false, motif: "non_membre" });
      if (!srv.t.conv_messages.some((x) => x.id === msg && x.conv_id === conv && x.from_id === moi)) return json(200, { ok: false, motif: "message_inconnu" });
      const autres = srv.t.conv_members.filter((x) => x.conv_id === conv && x.user_id !== moi);
      const vus = {};
      autres.filter((x) => !x.muted && !srv.isBlockedWith(moi, x.user_id)).sort((a, b) => (a.user_id < b.user_id ? -1 : 1)).forEach((x) => {
        const p = String(x.user_id).slice(0, 8); vus[p] = (vus[p] || 0) + 1;
        const id = "n_" + msg + "_" + p + (vus[p] > 1 ? "_" + vus[p] : "");
        if (srv.t.notifications.some((n) => n.id === id)) return;
        srv.t.notifications.push({ id, user_id: x.user_id, kind: "message", from_id: moi, ref_id: conv, content: "bob_df a écrit dans un groupe", seen: false, origine: "serveur", created_at: new Date().toISOString() });
      });
      return json(200, { ok: true, prevenus: autres.length });
    }
    return orig(req);
  };
  return srv;
}

// Une discussion de groupe de 100 : Bob + 97 membres + deux identifiants au même préfixe.
function groupe(srv, conv) {
  srv.t.conversations.push({ id: conv, is_group: true, group_name: "Les cent", created_by: B, created_at: new Date().toISOString() });
  srv.t.conv_members.push({ conv_id: conv, user_id: B });
  for (let i = 1; i <= 97; i++) srv.t.conv_members.push({ conv_id: conv, user_id: membre(i) });
  srv.t.conv_members.push({ conv_id: conv, user_id: X1 }, { conv_id: conv, user_id: X2 });
}
function messageEnBase(srv, conv, id) {
  srv.t.conv_messages.push({ id, conv_id: conv, from_id: B, content: "Rendez-vous déplacé à 18 h", created_at: new Date().toISOString() });
}

async function compte(browser, srv) {
  const ctx = await browser.newContext();
  const o = await ouvrirCompte(ctx, srv, B, { nom: "bob_df" });
  await o.page.waitForFunction(() => window._supaInitTerminee === true, null, { timeout: 30000 });
  return { ctx, page: o.page };
}
const lignesClient = (srv, j0) => srv.journal.slice(j0).filter((r) => r.table === "notifications" && r.m === "POST").length;
const appelsRpc = (srv, j0) => srv.journal.slice(j0).filter((r) => r.table === "notifier_message_conversation");
// La push part sans être attendue par `_notifierMessage` : on attend qu'elle arrive.
async function attendreInvocations(page, srv, n) {
  await expect.poll(() => srv.invocations.length, { timeout: 10000 }).toBeGreaterThanOrEqual(n);
  await page.waitForTimeout(300);
}

test.describe("Rencontrer — la notification d'un message de groupe est diffusée par la base", () => {
  test.setTimeout(120000);

  test("① discussion de 100 : UNE RPC, UNE invocation « diffusion », aucune ligne ni push par membre", async ({ browser }) => {
    const srv = serveur();
    const conv = "grp_df_1";
    groupe(srv, conv);
    messageEnBase(srv, conv, "msg_df_1");
    const { ctx, page } = await compte(browser, srv);
    try {
      const j0 = srv.journal.length;
      await page.evaluate((c) => _notifierMessage(c, "msg_df_1"), conv);
      await attendreInvocations(page, srv, 1);
      const rpc = appelsRpc(srv, j0);
      expect(rpc.length, "la base est appelée une fois").toBe(1);
      expect(rpc[0].body).toEqual({ p_conv_id: conv, p_msg_id: "msg_df_1" });
      expect(lignesClient(srv, j0), "aucune ligne écrite par le navigateur").toBe(0);
      expect(srv.invocations.length, "une seule invocation de notify-call").toBe(1);
      expect(srv.invocations[0]).toMatchObject({ type: "diffusion", genre: "message", refId: conv, msgId: "msg_df_1" });
      expect(srv.invocations[0]).not.toHaveProperty("toUserId");
      // Ce que la base a écrit : les 99 autres, chacun sa ligne (les deux préfixes en collision compris).
      const ecrites = srv.t.notifications.filter((n) => String(n.id).startsWith("n_msg_df_1_"));
      expect(ecrites.length).toBe(99);
      expect(new Set(ecrites.map((n) => n.id)).size).toBe(99);
    } finally { await ctx.close(); }
  });

  test("① bis — CHAQUE message prévient : trois messages de suite, trois RPC, trois diffusions", async ({ browser }) => {
    const srv = serveur();
    const conv = "evgrp_df_1b";
    groupe(srv, conv);
    ["msg_df_b1", "msg_df_b2", "msg_df_b3"].forEach((m) => messageEnBase(srv, conv, m));
    const { ctx, page } = await compte(browser, srv);
    try {
      const j0 = srv.journal.length;
      await page.evaluate(async (c) => { for (const m of ["msg_df_b1", "msg_df_b2", "msg_df_b3"]) await _notifierMessage(c, m); }, conv);
      await attendreInvocations(page, srv, 3);
      // Le défaut du 21/12 : la fenêtre de 5 minutes (client ET base) n'en laissait partir qu'UNE.
      expect(appelsRpc(srv, j0).map((r) => r.body.p_msg_id)).toEqual(["msg_df_b1", "msg_df_b2", "msg_df_b3"]);
      expect(srv.invocations.map((i) => i.msgId)).toEqual(["msg_df_b1", "msg_df_b2", "msg_df_b3"]);
      expect(srv.invocations.every((i) => i.type === "diffusion" && i.genre === "message" && i.refId === conv)).toBe(true);
      expect(lignesClient(srv, j0), "aucune ligne écrite par le navigateur").toBe(0);
      for (const m of ["msg_df_b1", "msg_df_b2", "msg_df_b3"]) {
        expect(srv.t.notifications.filter((n) => String(n.id).startsWith("n_" + m + "_")).length, m).toBe(99);
      }
    } finally { await ctx.close(); }
  });

  test("② fonction ABSENTE (PGRST202) : la boucle bornée d'avant, et deux membres au même préfixe ont chacun leur ligne", async ({ browser }) => {
    const srv = serveur();
    srv.rpcNotifier = "absente";
    const conv = "grp_df_2";
    srv.t.conversations.push({ id: conv, is_group: true, group_name: "Trio", created_by: B, created_at: new Date().toISOString() });
    srv.t.conv_members.push({ conv_id: conv, user_id: B }, { conv_id: conv, user_id: X1 }, { conv_id: conv, user_id: X2 }, { conv_id: conv, user_id: membre(7) });
    const { ctx, page } = await compte(browser, srv);
    try {
      const j0 = srv.journal.length;
      await page.evaluate((c) => _notifierMessage(c, "msg_df_2"), conv);
      await attendreInvocations(page, srv, 3);
      expect(appelsRpc(srv, j0).length, "la base a d'abord été essayée").toBe(1);
      const ids = srv.t.notifications.filter((n) => String(n.id).startsWith("n_msg_df_2_")).map((n) => n.user_id + "=" + n.id).sort();
      expect(ids).toEqual([
        membre(7) + "=n_msg_df_2_" + membre(7).slice(0, 8),
        X1 + "=n_msg_df_2_abcdef01",
        X2 + "=n_msg_df_2_abcdef01_2",
      ]);
      expect(srv.invocations.filter((b) => b.type === "notif" && b.kind === "message").length, "une push par ligne acceptée").toBe(3);
    } finally { await ctx.close(); }
  });

  test("③ un refus de la base ne retombe pas sur la boucle (fenêtre, 42501, 42883 d'une autre fonction)", async ({ browser }) => {
    const srv = serveur();
    const conv = "grp_df_3";
    groupe(srv, conv);
    const { ctx, page } = await compte(browser, srv);
    try {
      const refus = [
        { status: 200, body: { ok: false, motif: "fenetre" } },
        { status: 403, body: { code: "42501", message: "permission denied for function notifier_message_conversation" } },
        { status: 404, body: { code: "42883", message: "function public.compte_recent(text) does not exist" } },
      ];
      for (const r of refus) {
        srv.rpcNotifier = r;
        const j0 = srv.journal.length;
        const n0 = srv.invocations.length;
        await page.evaluate((c) => _notifierMessage(c, "msg_df_3"), conv);
        await page.waitForTimeout(400);
        expect(appelsRpc(srv, j0).length, JSON.stringify(r.body)).toBe(1);
        expect(lignesClient(srv, j0), "aucune ligne par membre : " + JSON.stringify(r.body)).toBe(0);
        expect(srv.invocations.length - n0, "aucune push : " + JSON.stringify(r.body)).toBe(0);
      }
    } finally { await ctx.close(); }
  });

  test("④ notify-call d'avant (400 « toUserId requis ») : une push par membre, bornée, toujours aucune ligne client", async ({ browser }) => {
    const srv = serveur();
    srv.fonctionAncienne = true;
    const conv = "grp_df_4";
    groupe(srv, conv);
    messageEnBase(srv, conv, "msg_df_4");
    const { ctx, page } = await compte(browser, srv);
    try {
      const j0 = srv.journal.length;
      await page.evaluate((c) => _notifierMessage(c, "msg_df_4"), conv);
      await attendreInvocations(page, srv, 16);
      expect(lignesClient(srv, j0)).toBe(0);
      expect(srv.invocations[0]).toMatchObject({ type: "diffusion" });
      const unitaires = srv.invocations.filter((b) => b.type === "notif" && b.kind === "message");
      expect(unitaires.length, "sous les 20 invocations par minute").toBe(15);
      expect(unitaires.every((b) => b.toUserId && b.toUserId !== B && !b.text)).toBe(true);
    } finally { await ctx.close(); }
  });

  test("⑤ la vraie voie d'envoi : le message écrit en base, puis la RPC avec SON identifiant", async ({ browser }) => {
    const srv = serveur();
    const conv = "grp_df_5";
    groupe(srv, conv);
    const { ctx, page } = await compte(browser, srv);
    try {
      const j0 = srv.journal.length;
      await page.evaluate((c) => _sendTextToSupa(c, "msg_df_5", "Rendez-vous déplacé à 18 h", MY_UID, _outboxGenerationActuelle()), conv);
      await attendreInvocations(page, srv, 1);
      expect(srv.t.conv_messages.some((x) => x.id === "msg_df_5" && x.from_id === B)).toBe(true);
      const rpc = appelsRpc(srv, j0);
      expect(rpc.length).toBe(1);
      expect(rpc[0].body).toEqual({ p_conv_id: conv, p_msg_id: "msg_df_5" });
      expect(lignesClient(srv, j0)).toBe(0);
      expect(srv.invocations).toHaveLength(1);
      // Le contenu du message ne voyage jamais dans la notification.
      expect(JSON.stringify(srv.invocations[0])).not.toContain("Rendez-vous");
    } finally { await ctx.close(); }
  });
});
