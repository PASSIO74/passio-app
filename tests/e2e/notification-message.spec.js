// Notification d'un message privé — la cloche doit sonner AUSSI quand
// l'application était fermée.
//
// LE DÉFAUT (rapporté le 2026-09-09, mesuré en production). Envoyer un message
// n'écrivait AUCUNE ligne `notifications` : la seule notification existante
// était fabriquée LOCALEMENT par le destinataire, dans `_handleIncomingConvMessage`,
// donc uniquement si son application était ouverte à l'instant exact de l'envoi.
// Application fermée = aucune cloche, aucun push, et au retour la liste des
// conversations rechargée du serveur remettait `unread: 0`. Le message était là,
// rien ne le disait. La table de production ne portait aucune ligne
// `kind = 'message'` alors que `_notifEmoji` (✉️) et `openNotifTarget`
// (→ `openConversation`) la connaissent depuis toujours.
//
// Ce que cette suite exige : une notification par message envoyé, UNE SEULE
// (l'identifiant déterministe empêche le doublon local + serveur), une cible qui
// ouvre la conversation, et une pastille de non-lus recalculée depuis
// `conv_reads` au rechargement.
//
// 2026-12-21 (Benjamin : « les notifications pour tous les messages, même ceux
// des groupes et des événements ») : la fenêtre de 5 minutes est RETIRÉE — chaque
// message prévient (②). En échange la cloche tient les messages d'une même
// conversation sur UNE ligne (⑨), les marque lus quand on l'ouvre (⑩), ne
// laisse pas une discussion bavarde chasser le reste (⑪) et lit les messages à
// part (⑫).
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

// Faux client Supabase : chaînable, mémorise les écritures. Aucune requête ne
// part — cette suite ne touche JAMAIS la base de production.
//
// ⚠️ ON MUTE LES MEMBRES DE `window.supa`, ON NE REMPLACE PAS `window.supa` :
// le `supa` lexical d'app-08 (`let supa`) et `window.supa` désignent le MÊME
// objet, mais une réassignation de `window.supa` ne changerait rien pour le code
// de l'app — piège déjà payé par `creation-passion.spec.js`.
//
// ⚠️ ET ON POSE CES MEMBRES PAR `defineProperty`, JAMAIS PAR UNE AFFECTATION.
// Divergence d'environnement mesurée le 2026-09-09 (verte en local, ROUGE en
// CI, trois essais de suite) : ici le SDK vient d'un CDN que le bac coupe, donc
// `supa` est le stub noop, un objet littéral où tout s'écrit ; en CI le runner a
// Internet, le VRAI client se charge, et `functions` y est un GETTER de
// prototype — une affectation y échoue EN SILENCE (code non strict), le vrai
// `invoke` partait, et `__push` restait vide. Une propriété PROPRE masque le
// getter dans les deux mondes. Même famille que « un test vert en local et
// rouge en CI est presque toujours une divergence d'environnement ».
const FAUX_SUPA = `
window.__inserts = [];
window.__push = [];
window.__reponses = {};
window._supaReal = true;
function _poser(nom, valeur) {
  Object.defineProperty(window.supa, nom, { value: valeur, configurable: true, writable: true });
}
_poser("from", function (table) {
  var q = {
    select: function () { return q; },
    eq: function () { return q; },
    neq: function () { return q; },
    in: function () { return q; },
    order: function () { return q; },
    limit: function () { return q; },
    maybeSingle: function () { return Promise.resolve({ data: null, error: null }); },
    insert: function (row) { window.__inserts.push({ table: table, row: row }); return Promise.resolve({ error: null }); },
    upsert: function () { return Promise.resolve({ error: null }); },
    then: function (r) { return Promise.resolve(window.__reponses[table] || { data: [], error: null }).then(r); },
  };
  return q;
});
_poser("functions", { invoke: function (n, o) { window.__push.push(o && o.body); return Promise.resolve({ data: null }); } });
// 2026-11-28 (sujet 154) : \`_notifierMessage\` demande d'abord à la BASE de diffuser
// (\`notifier_message_conversation\`) ; la boucle que mesurent les cas ci-dessous n'est
// plus que le repli d'une base pas encore migrée. Le faux client répond donc
// « fonction absente » (PGRST202) — le chemin de la diffusion par la base a sa suite,
// rencontrer-diffusion.spec.js.
_poser("rpc", function () { return Promise.resolve({ data: null, error: { code: "PGRST202", message: "Could not find the function public.notifier_message_conversation" } }); });
`;

test.describe("Notification d'un message privé", () => {
  test("① envoyer un message écrit une notification `message` au destinataire, avec la conversation pour cible", async ({ page }) => {
    await bootOnboarded(page);
    const res = await page.evaluate(async (fake) => {
      eval(fake);
      window.__reponses["conv_members"] = { data: [{ user_id: MY_UID }, { user_id: "u_leane" }], error: null };
      await _notifierMessage("conv_1", "msg_abc");
      return window.__inserts.filter((i) => i.table === "notifications").map((i) => i.row);
    }, FAUX_SUPA);
    expect(res).toHaveLength(1);
    expect(res[0].user_id).toBe("u_leane");
    expect(res[0].kind).toBe("message");
    // La CIBLE : sans `ref_id`, toucher la notification n'ouvre rien.
    expect(res[0].ref_id).toBe("conv_1");
    expect(res[0].seen).toBe(false);
    // Le contenu du message ne voyage pas dans la notification (elle transite
    // aussi par le push).
    expect(res[0].content).not.toContain("msg_abc");
  });

  test("① bis — le push part avec la notification (l'appli fermée n'a que lui)", async ({ page }) => {
    await bootOnboarded(page);
    const push = await page.evaluate(async (fake) => {
      eval(fake);
      window.__reponses["conv_members"] = { data: [{ user_id: MY_UID }, { user_id: "u_leane" }], error: null };
      await _notifierMessage("conv_1", "msg_abc");
      return window.__push;
    }, FAUX_SUPA);
    expect(push).toHaveLength(1);
    expect(push[0]).toMatchObject({ toUserId: "u_leane", type: "notif", kind: "message" });
  });

  // ⚠️ RÉINJECTION DE LA DIVERGENCE D'ENVIRONNEMENT (2026-09-09). Ici le SDK
  // vient d'un CDN que le bac coupe : `supa` est le stub noop, un objet littéral
  // où `functions` s'écrit sans résistance. En CI le runner a Internet, le VRAI
  // client se charge, et `functions` y est un GETTER de prototype — une simple
  // affectation y échoue EN SILENCE. Ce cas reproduit cette forme-là AVANT de
  // poser le faux client : sans `defineProperty`, il repasse au rouge.
  test("① ter — le faux client s'impose même quand `functions` est un getter de prototype", async ({ page }) => {
    await bootOnboarded(page);
    const push = await page.evaluate(async (fake) => {
      var vraiInvoke = { invoke: function () { return Promise.resolve({ data: null }); } };
      var proto = Object.create(Object.getPrototypeOf(window.supa) || Object.prototype);
      Object.defineProperty(proto, "functions", { get: function () { return vraiInvoke; }, configurable: true });
      delete window.supa.functions;
      Object.setPrototypeOf(window.supa, proto);
      eval(fake);
      window.__reponses["conv_members"] = { data: [{ user_id: MY_UID }, { user_id: "u_leane" }], error: null };
      await _notifierMessage("conv_1", "msg_abc");
      return window.__push;
    }, FAUX_SUPA);
    expect(push).toHaveLength(1);
  });

  test("② CHAQUE message prévient : cinq messages de suite, cinq notifications et cinq pushes", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(async (fake) => {
      eval(fake);
      window.__reponses["conv_members"] = { data: [{ user_id: MY_UID }, { user_id: "u_leane" }], error: null };
      for (var i = 0; i < 5; i++) await _notifierMessage("conv_1", "msg_" + i);
      var lignes = window.__inserts.filter((x) => x.table === "notifications").map((x) => x.row.id);
      return { lignes: lignes, push: window.__push.length, fenetre: typeof window._msgNotifDerniere + "|" + typeof MSG_NOTIF_FENETRE_MS };
    }, FAUX_SUPA);
    // Le défaut du 21/12 : une seule sur cinq (fenêtre de 5 minutes par conversation).
    expect(r.lignes).toHaveLength(5);
    expect(new Set(r.lignes).size).toBe(5);
    expect(r.push).toBe(5);
    // La fenêtre est partie avec tout ce qui la visait.
    expect(r.fenetre).toBe("undefined|undefined");
  });

  test("② bis — même chose dans un groupe ou la discussion d'une activité : chaque message, chaque membre", async ({ page }) => {
    await bootOnboarded(page);
    const n = await page.evaluate(async (fake) => {
      eval(fake);
      window.__reponses["conv_members"] = { data: [{ user_id: MY_UID }, { user_id: "u_a" }, { user_id: "u_b" }], error: null };
      for (var i = 0; i < 3; i++) await _notifierMessage("evgrp_1", "msg_g" + i);
      return window.__inserts.filter((x) => x.table === "notifications").length;
    }, FAUX_SUPA);
    expect(n).toBe(6);
  });

  test("③ un groupe reçoit une notification PAR membre, avec des identifiants distincts", async ({ page }) => {
    await bootOnboarded(page);
    const rows = await page.evaluate(async (fake) => {
      eval(fake);
      window.__reponses["conv_members"] = { data: [{ user_id: MY_UID }, { user_id: "u_a" }, { user_id: "u_b" }], error: null };
      await _notifierMessage("grp_1", "msg_z");
      return window.__inserts.filter((x) => x.table === "notifications").map((x) => x.row);
    }, FAUX_SUPA);
    expect(rows).toHaveLength(2);
    // Un identifiant unique par message aurait fait refuser la deuxième ligne
    // par la clé primaire — en silence.
    expect(rows[0].id).not.toBe(rows[1].id);
  });

  test("④ la cloche n'affiche pas DEUX fois le même message (identifiant déterministe)", async ({ page }) => {
    await bootOnboarded(page);
    const n = await page.evaluate(() => {
      state.notifications = [];
      var id = _idNotifMessage("msg_abc", MY_UID);
      // La face locale (réception temps réel) et la face serveur (temps réel de
      // `notifications`) portent le même identifiant.
      pushNotification("<b>Léane</b> t'a envoyé un message", "✉️", "u_leane", { id: id, kind: "message", refId: "conv_1" });
      pushNotification("<b>Léane</b> t'a envoyé un message", "✉️", "u_leane", { id: id, kind: "message", refId: "conv_1" });
      return state.notifications.filter((x) => x.kind === "message").length;
    });
    expect(n).toBe(1);
  });

  test("④ bis — RÉINJECTION : sans identifiant partagé, le doublon revient", async ({ page }) => {
    await bootOnboarded(page);
    const n = await page.evaluate(() => {
      state.notifications = [];
      pushNotification("m", "✉️", "u_leane");
      pushNotification("m", "✉️", "u_leane");
      return state.notifications.length;
    });
    expect(n).toBe(2); // le défaut d'origine, tel quel
  });

  test("⑤ l'identifiant dépend du destinataire, et des deux côtés il est le même", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => ({
      a: _idNotifMessage("msg_1", "u_leane"),
      b: _idNotifMessage("msg_1", "u_leane"),
      c: _idNotifMessage("msg_1", "u_autre_compte"),
    }));
    expect(r.a).toBe(r.b);
    expect(r.a).not.toBe(r.c);
  });

  test("⑥ toucher la notification ouvre la conversation", async ({ page }) => {
    await bootOnboarded(page);
    const ouvert = await page.evaluate(() => {
      var vu = null;
      window.openConversation = function (id) { vu = id; };
      openNotifTarget({ kind: "message", refId: "conv_42", fromId: "u_leane" });
      return vu;
    });
    expect(ouvert).toBe("conv_42");
  });

  test("⑨ la cloche tient les messages d'une conversation sur UNE ligne, qui dit leur nombre", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      var t = Date.now();
      var n = function (id, conv, de, il, lu) {
        return { id: id, kind: "message", refId: conv, fromId: de, text: "x", createdAt: t - il, unread: !lu, fromSupabase: true, emoji: "✉️" };
      };
      conversationsState = [
        { id: "conv_p", isGroup: false, userId: "u_leane", userName: "Léane", messages: [] },
        { id: "evgrp_a", isGroup: true, groupName: "Rando <b>du</b> lac", userIds: [], messages: [] },
      ];
      var liste = [
        n("n1", "conv_p", "u_leane", 1000), n("n2", "conv_p", "u_leane", 2000), n("n3", "conv_p", "u_leane", 3000, true),
        n("n4", "evgrp_a", "u_a", 4000), n("n5", "evgrp_a", "u_b", 5000),
        n("n6", "conv_seule", "u_c", 6000),
        { id: "l1", kind: "comment", refId: "p1", fromId: "u_a", text: "a commenté", createdAt: t - 7000, unread: false },
        // Conversation INCONNUE de la messagerie : le genre se lit dans le gabarit du serveur.
        Object.assign(n("n7", "grp_inconnu", "u_a", 8000), { text: "Alex a écrit dans un groupe" }),
        Object.assign(n("n8", "grp_inconnu", "u_b", 9000), { text: "Zoé a écrit dans un groupe" }),
      ];
      var g = _regrouperNotifs(liste);
      var box = document.createElement("div");
      box.innerHTML = _notifListHtml(liste);
      var lignes = [].slice.call(box.querySelectorAll(".notif-row"));
      return {
        nb: g.length,
        textes: lignes.map(function (l) { return l.querySelector(".notif-text").textContent.trim(); }),
        nonLues: lignes.map(function (l) { return l.classList.contains("unread"); }),
        balise: box.querySelectorAll(".notif-text b b").length,
      };
    });
    expect(r.nb).toBe(5);
    // Deux non lus et un lu : on ne compte que les non lus (pas « 3 messages »).
    expect(r.textes[0]).toBe("Léane t'a envoyé 2 messages");
    expect(r.textes[1]).toBe("2 nouveaux messages dans Rando <b>du</b> lac"); // le nom du groupe reste du TEXTE
    expect(r.balise).toBe(0);
    expect(r.textes[4]).toBe("2 nouveaux messages dans un groupe");
    // Non lue si l'UN de ses messages l'est ; un message seul garde sa ligne.
    expect(r.nonLues.slice(0, 3)).toEqual([true, true, true]);
    expect(r.textes[2]).toBe("x");
    // Expéditeur ET conversation inconnus : le texte du serveur (qui nomme), puis le nombre.
    const repli = await page.evaluate(() => {
      var t = Date.now();
      var box = document.createElement("div");
      box.innerHTML = _notifListHtml([1, 2].map(function (i) {
        return { id: "r" + i, kind: "message", refId: "conv_nulle_part", fromId: "u_inconnu", text: "Zoé Martin t'a envoyé un message", createdAt: t - i, unread: true, fromSupabase: true };
      }));
      return box.querySelector(".notif-text").textContent.trim();
    });
    expect(repli).toBe("Zoé Martin t'a envoyé un message · 2 messages");
    // Dix messages lus puis UN neuf : la ligne dit le neuf, pas « 11 nouveaux messages » ;
    // tous lus : le nombre gardé. La pastille compte une conversation UNE fois.
    const suite = await page.evaluate(() => {
      var t = Date.now(), liste = [];
      conversationsState = [{ id: "evgrp_k", isGroup: true, groupName: "Rando", userIds: [], messages: [] }];
      for (var i = 0; i < 11; i++) liste.push({ id: "k" + i, kind: "message", refId: "evgrp_k", fromId: "u_a", text: "Alex a écrit dans un groupe", createdAt: t - i, unread: i === 0, fromSupabase: true });
      var lire = function (l) { var b = document.createElement("div"); b.innerHTML = _notifListHtml(l); return b.querySelector(".notif-text").textContent.trim(); };
      var unNeuf = lire(liste);
      state.notifications = liste.concat([{ id: "j1", kind: "comment", refId: "p1", fromId: "u_b", text: "a commenté", createdAt: t - 50, unread: true }]);
      liste[1].unread = true; liste[2].unread = true;
      var pastille = unreadCount();
      liste.forEach(function (x) { x.unread = false; });
      return { unNeuf: unNeuf, pastille: pastille, tousLus: lire(liste) };
    });
    expect(suite.unNeuf).toBe("Alex a écrit dans un groupe");
    expect(suite.pastille).toBe(2);   // trois messages non lus d'UNE conversation + un commentaire
    expect(suite.tousLus).toBe("11 nouveaux messages dans Rando");
  });

  test("⑩ ouvrir la conversation (ou toucher sa ligne) marque TOUS ses messages lus, en base aussi", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      var marques = [];
      window.supaMarkNotifsSeen = function (ids) { marques.push(ids.slice().sort()); };
      window.supaMarkNotifSeen = function () {};
      var pose = function () {
        state.notifications = ["a", "b", "c"].map(function (x, i) {
          return { id: "n_" + x, kind: "message", refId: i < 2 ? "conv_1" : "conv_2", fromId: "u_leane", text: "m", createdAt: Date.now() - i, unread: true, fromSupabase: true };
        });
      };
      pose();
      var n1 = marquerNotifsMessageLues("conv_1");
      var apres1 = state.notifications.map(function (x) { return x.unread; });
      var n1bis = marquerNotifsMessageLues("conv_1");
      // Toucher la ligne regroupée : la tête ET les autres messages de la conversation.
      pose();
      window.openConversation = function () {};
      clickNotif("n_a");
      return { n1: n1, apres1: apres1, n1bis: n1bis, marques: marques, apresClic: state.notifications.map(function (x) { return x.unread; }),
               vues: ["n_a", "n_b", "n_c"].map(function (i) { return state.user.seenNotifIds.indexOf(i) > -1; }) };
    });
    expect(r.n1).toBe(2);
    expect(r.apres1).toEqual([false, false, true]);   // l'autre conversation reste non lue
    expect(r.n1bis).toBe(0);                          // rien à refaire : aucun appel de plus
    expect(r.marques).toEqual([["n_a", "n_b"], ["n_a", "n_b"]]);
    expect(r.apresClic).toEqual([false, false, true]);
    expect(r.vues).toEqual([true, true, false]);
  });

  test("⑩ bis — openConversation marque les notifications de SA conversation", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(async () => {
      conversationsState = [{ id: "conv_o", isGroup: false, userId: "u_leane", userName: "Léane", messages: [{ id: "m1", from: "u_leane", text: "coucou", at: Date.now() }] }];
      state.notifications = [
        { id: "n_o1", kind: "message", refId: "conv_o", fromId: "u_leane", text: "m", createdAt: Date.now(), unread: true },
        { id: "n_x1", kind: "message", refId: "conv_x", fromId: "u_b", text: "m", createdAt: Date.now(), unread: true },
      ];
      try { openConversation("conv_o"); } catch (e) { return { erreur: String(e && e.message) }; }
      await new Promise(function (ok) { setTimeout(ok, 500); });
      return { lus: state.notifications.map(function (x) { return x.id + ":" + x.unread; }) };
    });
    expect(r.erreur).toBeUndefined();
    expect(r.lus).toEqual(["n_o1:false", "n_x1:true"]);
    // Conversation INTROUVABLE : rien ne s'ouvre, donc rien n'est « ouvert » — sinon ses
    // prochaines notifications arriveraient lues (`mergeSupaNotifs`) sans jamais avoir été vues.
    const fantome = await page.evaluate(() => {
      window._openedConvId = null;
      try { openConversation("conv_pas_encore_chargee"); } catch (e) {}
      return window._openedConvId;
    });
    expect(fantome).toBeNull();
  });

  test("⑩ ter — conversation OUVERTE : la notification de son message arrive lue, celle d'une autre non", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      var marques = [];
      window.supaMarkNotifsSeen = function (ids) { marques.push(ids.slice()); };
      state.notifications = [];
      var n = function (id, conv) { return { id: id, kind: "message", refId: conv, fromId: "u_leane", text: "Léane t'a envoyé un message", createdAt: Date.now(), unread: true, fromSupabase: true, emoji: "✉️" }; };
      window._openedConvId = "conv_ouverte";
      mergeSupaNotifs([n("n_ouv", "conv_ouverte"), n("n_autre", "conv_fermee")]);
      var pendant = state.notifications.map(function (x) { return x.id + ":" + x.unread; }).sort();
      // Conversation refermée : la suivante sonne de nouveau.
      window._openedConvId = null;
      mergeSupaNotifs([n("n_ouv2", "conv_ouverte")]);
      return { pendant: pendant, marques: marques, apres: state.notifications.find(function (x) { return x.id === "n_ouv2"; }).unread };
    });
    expect(r.pendant).toEqual(["n_autre:true", "n_ouv:false"]);
    expect(r.marques).toEqual([["n_ouv"]]);
    expect(r.apres).toBe(true);
  });

  test("⑪ une discussion bavarde ne chasse pas le reste de la cloche (50 LIGNES, pas 50 messages)", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      var t = Date.now(), liste = [];
      for (var i = 0; i < 60; i++) liste.push({ id: "m" + i, kind: "message", refId: "evgrp_b", fromId: "u_a", text: "m", createdAt: t - i, unread: true });
      for (var j = 0; j < 55; j++) liste.push({ id: "k" + j, kind: "comment", refId: "p" + j, fromId: "u_b", text: "a commenté", createdAt: t - 1000 - j, unread: false });
      for (var k = 0; k < 3; k++) liste.push({ id: "v" + k, kind: "message", refId: "conv_vieille", fromId: "u_c", text: "m", createdAt: t - 5000 - k, unread: true });
      var g = _bornerNotifs(liste);
      return {
        messages: g.filter(function (x) { return x.refId === "evgrp_b"; }).length,
        commentaires: g.filter(function (x) { return x.kind === "comment"; }).length,
        vieille: g.filter(function (x) { return x.refId === "conv_vieille"; }).length,
        lignes: _regrouperNotifs(g).length,
        max: NOTIF_MESSAGES_PAR_CONV,
      };
    });
    expect(r.messages).toBe(r.max);  // 20 gardés sur 60, pour UNE ligne
    expect(r.commentaires).toBe(49);        // l'ancien `slice(0, 50)` n'en gardait AUCUN
    expect(r.vieille).toBe(0);       // au-delà des 50 lignes : rien, pas même une suite sans tête
    expect(r.lignes).toBe(50);
  });

  test("⑫ la cloche lit les messages À PART : trente messages ne cachent plus un abonnement", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(async (fake) => {
      eval(fake);
      MY_UID = "7c6b5a49-3827-4165-9473-2b1a0f9e8d7c"; window.MY_UID = MY_UID;
      var t = Date.now(), lectures = [];
      var base = [];
      for (var i = 0; i < 35; i++) base.push({ id: "n_m" + i, user_id: MY_UID, kind: "message", from_id: "u_a", ref_id: "evgrp_z", content: "A a écrit dans un groupe", seen: false, created_at: new Date(t - i * 1000).toISOString() });
      for (var k = 0; k < 35; k++) base.push({ id: "n_old" + k, user_id: MY_UID, kind: k % 2 ? "like" : "reaction", created_at: new Date(t).toISOString() });
      base.push({ id: "n_f1", user_id: MY_UID, kind: "follow", from_id: "u_b", ref_id: null, content: "B s'est abonné", seen: false, created_at: new Date(t - 3600000).toISOString() });
      _poser("from", function (table) {
        var f = { eq: [], neq: [], limite: 0 };
        var q = {
          select: function () { return q; },
          eq: function (c, v) { f.eq.push(c + "=" + v); return q; },
          neq: function (c, v) { f.neq.push(c + "=" + v); return q; },
          order: function () { return q; },
          limit: function (n) { f.limite = n; return q; },
          then: function (ok) {
            lectures.push(table + " eq[" + f.eq.filter(function (x) { return x.indexOf("kind") === 0; }).join() + "] neq[" + f.neq.join() + "]");
            var lignes = base.filter(function (l) {
              return f.eq.every(function (x) { var p = x.split("="); return String(l[p[0]]) === p[1]; })
                && f.neq.every(function (x) { var p = x.split("="); return String(l[p[0]]) !== p[1]; });
            }).slice(0, f.limite || 1000);
            return Promise.resolve({ data: lignes, error: null }).then(ok);
          },
        };
        return q;
      });
      var ns = await supaLoadNotifications();
      // L'ancienne lecture : les 30 plus récentes, tous genres confondus.
      var ancienne = base.slice().sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; }).slice(0, 30);
      return { lectures: lectures.sort(), abonnement: ns.some(function (n) { return n.id === "n_f1"; }), messages: ns.filter(function (n) { return n.kind === "message"; }).length,
               avant: ancienne.some(function (l) { return l.id === "n_f1"; }) };
    }, FAUX_SUPA);
    expect(r.lectures).toEqual(["notifications eq[] neq[kind=message,kind=like,kind=reaction]", "notifications eq[kind=message] neq[]"]);
    expect(r.avant).toBe(false);      // le défaut qu'aurait créé « chaque message prévient »
    expect(r.abonnement).toBe(true);
    expect(r.messages).toBe(35);
    // UNE des deux lectures en échec : RIEN n'est rendu (une moitié ferait disparaître l'autre
    // de la cloche, `mergeSupaNotifs` remplaçant les lignes du serveur par ce qu'il reçoit).
    const panne = await page.evaluate(async () => {
      supa.from = function () {
        var genre = "";
        var q = { select: function () { return q; }, eq: function (c, v) { if (c === "kind") genre = v; return q; }, neq: function () { return q; },
          order: function () { return q; }, limit: function () { return q; },
          then: function (ok) { return Promise.resolve(genre === "message" ? { data: null, error: { message: "timeout" } } : { data: [{ id: "n_f1", user_id: MY_UID, kind: "follow", seen: false, created_at: new Date().toISOString() }], error: null }).then(ok); } };
        return q;
      };
      return (await supaLoadNotifications()).length;
    });
    expect(panne).toBe(0);
  });

  test("⑦ au rechargement, les messages reçus hors ligne restent NON LUS", async ({ page }) => {
    await bootOnboarded(page);
    const convs = await page.evaluate(async (fake) => {
      eval(fake);
      // Un COMPTE : depuis le 2026-10-11, un visiteur ne lit plus ses
      // conversations (`visiteur-sans-lectures-compte.spec.js`).
      MY_UID = "7c6b5a49-3827-4165-9473-2b1a0f9e8d7c"; window.MY_UID = MY_UID;
      var t = new Date().toISOString();
      window.__reponses["conv_members"] = { data: [{ conv_id: "c1", user_id: MY_UID }, { conv_id: "c1", user_id: "u_leane" }], error: null };
      window.__reponses["conversations"] = { data: [{ id: "c1", is_group: false, created_by: "u_leane" }], error: null };
      window.__reponses["conv_messages"] = { data: [
        { id: "m2", conv_id: "c1", from_id: "u_leane", content: "coucou", created_at: t },
        { id: "m1", conv_id: "c1", from_id: "u_leane", content: "salut", created_at: t },
        { id: "m0", conv_id: "c1", from_id: MY_UID, content: "à moi", created_at: t },
      ], error: null };
      // Aucune ligne conv_reads : conversation jamais ouverte.
      window.__reponses["conv_reads"] = { data: [], error: null };
      return await supaLoadMyConversations();
    }, FAUX_SUPA);
    expect(convs).toHaveLength(1);
    // Deux messages de l'autre, aucun des miens : `unread: 0` en dur était le défaut.
    expect(convs[0].unread).toBe(2);
  });

  test("⑦ bis — ce qui est déjà lu ne compte pas, et un message de CONTRÔLE non plus", async ({ page }) => {
    await bootOnboarded(page);
    const convs = await page.evaluate(async (fake) => {
      eval(fake);
      // Un COMPTE : depuis le 2026-10-11, un visiteur ne lit plus ses
      // conversations (`visiteur-sans-lectures-compte.spec.js`).
      MY_UID = "7c6b5a49-3827-4165-9473-2b1a0f9e8d7c"; window.MY_UID = MY_UID;
      var vieux = new Date(Date.now() - 3600e3).toISOString();
      var neuf = new Date().toISOString();
      window.__reponses["conv_members"] = { data: [{ conv_id: "c1", user_id: MY_UID }, { conv_id: "c1", user_id: "u_leane" }], error: null };
      window.__reponses["conversations"] = { data: [{ id: "c1", is_group: false, created_by: "u_leane" }], error: null };
      window.__reponses["conv_messages"] = { data: [
        { id: "m2", conv_id: "c1", from_id: "u_leane", content: '{"type":"react","target":"m1"}', created_at: neuf },
        { id: "m1", conv_id: "c1", from_id: "u_leane", content: "lu depuis longtemps", created_at: vieux },
      ], error: null };
      window.__reponses["conv_reads"] = { data: [{ conv_id: "c1", last_read_at: new Date(Date.now() - 60e3).toISOString() }], error: null };
      return await supaLoadMyConversations();
    }, FAUX_SUPA);
    expect(convs[0].unread).toBe(0);
  });

  // ═════════════════════════════════════════════════════════════════════════
  // ⑧ LE CÂBLAGE — le cas qui manquait, et sans lequel les sept autres ne
  // prouvaient RIEN (2026-09-10).
  //
  // Les cas ci-dessus appellent tous `_notifierMessage(...)` À LA MAIN. Ils
  // mesurent donc la fonction, jamais son branchement. Or le branchement était
  // FAUX : le seul appel vivait dans `supaSendMessage`, une écriture MORTE sans
  // aucun appelant dans le dépôt. Le correctif du 2026-09-09 était écrit, vert
  // et documenté, sur un chemin que personne n'emprunte — et la production le
  // disait : ZÉRO ligne `notifications` de type `message`, y compris pour le
  // message envoyé après son déploiement.
  //
  // ⚠️ On mesure donc À LA SOURCE, comme le fait `nom-utilisateur-inscription`
  // ⑦ : les deux vraies voies d'envoi doivent PORTER l'appel, et la fonction
  // morte ne doit pas revenir l'absorber. C'est le seul contrôle qu'un
  // remaniement de la messagerie ne peut pas rendre vert par accident.
  test("⑧ — les deux vraies voies d'envoi notifient, et la fonction morte n'est pas revenue", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => ({
      texte: String(window._sendTextToSupa || ""),
      media: String(window.sendMessageToSupabase || ""),
      morte: typeof window.supaSendMessage,
      notif: typeof window._notifierMessage,
    }));

    // Les deux voies existent bien (sinon le contrôle serait vert sur du vide).
    expect(r.texte.length).toBeGreaterThan(200);
    expect(r.media.length).toBeGreaterThan(200);
    expect(r.notif).toBe("function");

    // Et chacune appelle la notification.
    expect(r.texte).toContain("_notifierMessage");
    expect(r.media).toContain("_notifierMessage");

    // ⚠️ La fonction morte ne doit pas réapparaître : c'est elle qui a donné au
    // correctif un endroit plausible où se poser, et aux tests un endroit
    // plausible où être verts.
    expect(r.morte).toBe("undefined");
  });

});
