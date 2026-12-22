// ═══════════════════════════════════════════════════════════════════════════
// R37 — LE RETRAIT D'UNE INTERACTION D'UN AUTRE COMPTE SE VOIT EN DIRECT
// (audit 2026-11-02, registre RV-30 ; lot du 2026-11-05)
//
// LE DÉFAUT : le gestionnaire DELETE de `comment_interactions` (`_creerCanalDb`,
// app-08) passait `payload.old` à `_applyCommentInteractionEvent`, qui sort sur
// `!r.comment_id`. Or `realtime.apply_rls` réduit l'ancienne ligne d'un DELETE à
// la clé primaire quand la RLS est active : `payload.old` vaut `{ id }`, avant R25
// comme après. Un like, un emoji, un GIF ou une réaction de publication retirés
// par un autre compte restaient donc affichés jusqu'à la réouverture de la
// discussion. Et seule la branche « like » savait retirer quoi que ce soit.
//
// CE QUE CETTE SUITE EXIGE DU VRAI CÂBLAGE (la liaison posée par `_creerCanalDb`,
// nourrie de la charge EXACTE du serveur — et, depuis que la publication est
// vide (2026-11-09, « 📴 »), celle de `user:<moi>`, qui reçoit la ligne entière ;
// la clé seule d'avant y reste lue par l'index, c'est ce que la suite garde) :
//   ① une discussion lue (`supaLoadCommentInteractions`, `id` compris) : le
//     retrait d'un like, d'un emoji, d'un GIF et d'une réponse se voit, ZÉRO
//     requête, et seulement la ligne visée (le like d'un tiers reste) ;
//   ② une réaction de publication rendue par `fil_compteurs` SANS identifiant :
//     un DELETE inconnu déclenche UNE lecture des identifiants, bornée aux
//     publications à l'écran, et la réaction retirée disparaît ; ensuite plus
//     aucune lecture, même après un nouveau tour du filet ;
//   ③ une réaction REÇUE en direct puis retirée : zéro requête, et la clé
//     naturelle traverse les deux formats d'horodatage (temps réel ↔ REST) ;
//   ④ un DELETE que rien à l'écran ne concerne ne coûte AUCUNE requête, même
//     avec des exemples du fil à l'écran ; ⑤ page masquée : rien ne part, le
//     rendez-vous attend le retour ;
//   ⑥ RV-31 : un DELETE de `conv_reads` n'est pas un accusé de lecture ;
//   ⑦ le contrat de lecture (`id`, `post_id`) et la borne de l'index ;
//   ⑧ une réaction PERSISTÉE par une session précédente (elle porte son
//     identifiant, l'index en mémoire ne l'a jamais vue) part quand même ;
//   ⑨ à ⑫, de la contre-revue du lot : un DELETE PENDANT une lecture (la réponse
//     périmée ne ressuscite rien) ; les bornes (publication trop réagie jamais
//     demandée, réponse tronquée = recul) ; jamais mes entrées ; un identifiant
//     de publication portant un guillemet.
// Éprouvée par RÉINJECTION (2026-11-05) : l'ancien gestionnaire rougit ①→⑤ ;
// sans la garde RV-31, ⑥ ; sans `id`/`post_id` à la lecture, ① et ⑦ ; sans
// l'exclusion des exemples, ④ ; sans le report d'une page masquée, ⑤ ; sans la
// clé naturelle au tour du filet, ② et ③ ; sans la recherche à l'écran, ⑧. Puis la
// contre-revue : sans les pierres tombales (lecture des identifiants, ou discussion), ⑨ ;
// sans la borne des lignes attendues, ou en prenant une réponse tronquée pour complète, ⑩ ;
// en retirant mes entrées, ou en les rendant candidates, ⑪ ; sans `CSS.escape`, ⑫ ; si le
// minuteur tombé page masquée lit quand même, ⑤.
// Aucune requête ne part : `supa.channel`, `supa.from` et `supa.rpc` sont simulés.
// Fiche : `docs/journal/capacite-perf-realtime.md`, « 🧹 R37 ».
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MOI = "812aee2b-214f-4949-931e-842599b6d68b";
const ALICE = "3a1f6c2e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";
const ZOE = "9c8b7a6f-5e4d-4c3b-8a2f-1e0d9c8b7a6f";
const P = "post_r37";
const C = "c_r37";
const GIF = "https://media.tenor.com/r37/essai.gif";

async function preparer(page, opts = {}) {
  await bootOnboarded(page);
  // Le démarrage d'abord : ses lectures différées ne doivent pas tomber dans le journal.
  await page.waitForFunction(() => window._supaInitTerminee === true || !window._supaReal, null, { timeout: 20000 }).catch(() => {});
  await page.evaluate((o) => {
    try { stopFeedRefreshLoop(); } catch (e) {}
    try { stopPostLikeRefresh(); } catch (e) {}
    try { _clearProfileCache(); } catch (e) {}
    window._cmtThreadLoadedAt = {};
    try { _feedPagination = null; } catch (e) {}
    window._feedExtraPosts = [];
    state.supabasePosts = [];
    state.user.blocked = [];
    MY_UID = o.moi; window.MY_UID = MY_UID;
    window._supaReal = true;
    window.requireAuthentication = () => true;
    window.supaInsertNotif = async () => null;
    window.supaTrack = async () => null;
    sessionStorage.removeItem("passio_fil_compteurs_absente");

    // ── Le « serveur » : une table, des lectures journalisées ──
    window.__lectures = [];
    window.__interactions = [
      { id: "ci_like_A", comment_id: o.C, post_id: o.P, user_id: o.alice, kind: "like", payload: null, created_at: "2026-11-05T09:00:00.100000+00:00" },
      { id: "ci_like_Z", comment_id: o.C, post_id: o.P, user_id: o.zoe, kind: "like", payload: null, created_at: "2026-11-05T09:00:01.100000+00:00" },
      { id: "ci_emoji_A", comment_id: o.C, post_id: o.P, user_id: o.alice, kind: "emoji", payload: "🔥", created_at: "2026-11-05T09:00:02.123456+00:00" },
      { id: "ci_gif_A", comment_id: o.C, post_id: o.P, user_id: o.alice, kind: "gif", payload: o.gif, created_at: "2026-11-05T09:00:03.000000+00:00" },
      { id: "ci_reply_A", comment_id: o.C, post_id: o.P, user_id: o.alice, kind: "reply", payload: "Réponse d'Alice", created_at: "2026-11-05T09:00:04.000000+00:00" },
    ].concat(o.reactionsPost === false ? [] : [
      { id: "ci_post_A", comment_id: o.P, post_id: o.P, user_id: o.alice, kind: "emoji", payload: "😍", created_at: "2026-11-05T09:00:05.654321+00:00" },
      { id: "ci_post_Z", comment_id: o.P, post_id: o.P, user_id: o.zoe, kind: "emoji", payload: "🎸", created_at: "2026-11-05T09:00:06.000000+00:00" },
    ]);
    window.__posts = [{
      id: o.P, author_id: o.alice, passion_id: "photo", mood: "all", content: "Publication R37", created_at: "2026-11-05T08:00:00", media_url: null,
      profiles: { username: "Alice", emoji: "📷", color: "#123456", avatar_url: null, is_private: false },
    }];
    window.__commentaires = [{ id: o.C, post_id: o.P, author_id: o.alice, content: "Commentaire d'Alice", created_at: "2026-11-05T08:30:00" }];
    window.__profils = [
      { id: o.alice, username: "Alice", emoji: "📷", color: "#123456", avatar_url: null, passion_id: "photo", passions: [], bio: "" },
      { id: o.zoe, username: "Zoé", emoji: "🎸", color: "#654321", avatar_url: null, passion_id: "musique", passions: [], bio: "" },
    ];
    // `fil_compteurs` rend les réactions SANS identifiant : c'est le fait de production.
    supa.rpc = (fn, args) => {
      // `interactions_cibles` (D14-01, 2026-11-22) : servie par le même modèle que la
      // lecture d’avant, avec les mêmes filtres — la doublure ne change pas de modèle.
      if (fn === "interactions_cibles") {
        let q = supa.from("comment_interactions").select("id,comment_id,post_id,user_id,kind,payload,created_at").in("comment_id", args._comment_ids || []);
        return args._kinds ? q.in("kind", args._kinds).limit(args._limite) : q.order("created_at", { ascending: true });
      }
      __lectures.push({ table: "rpc:" + fn });
      if (fn !== "fil_compteurs") return Promise.resolve({ data: null, error: null });
      return Promise.resolve({ data: (args._post_ids || []).map((id) => {
        const cs = __commentaires.filter((c) => c.post_id === id);
        return {
          post_id: id, likes: 0, aime: false, commentaires: cs.length,
          apercus: cs.slice(0, 2).map((c) => ({ id: c.id, author_id: c.author_id, content: c.content, created_at: c.created_at })),
          reactions: __interactions.filter((i) => i.comment_id === id && (i.kind === "emoji" || i.kind === "gif") && i.payload != null)
            .map((i) => ({ user_id: i.user_id, kind: i.kind, payload: i.payload, created_at: i.created_at })),
        };
      }), error: null });
    };
    supa.from = function (table) {
      const req = { table, ins: {}, orders: [] };
      const q = {
        select: (cols) => { req.cols = cols; return q; },
        eq: (col, v) => { req.eq = [col, v]; return q; },
        in: (col, vs) => { req.ins[col] = vs.slice(); return q; },
        order: (col) => { req.orders.push(col); return q; },
        limit: (n) => { req.limit = n; return q; },
        range: (a, b) => { req.range = [a, b]; return q; },
        or: (f) => { req.or = f; return q; },
        then: (ok, ko) => {
          __lectures.push(req);
          const rendre = (res) => Promise.resolve(res).then(ok, ko);
          if (table === "profiles") return rendre({ data: __profils.filter((p) => (req.ins.id || []).includes(p.id)), error: null });
          if (table === "posts") return rendre({ data: __posts.slice(req.range ? req.range[0] : 0, req.range ? req.range[1] + 1 : undefined), error: null });
          if (table === "post_comments") return rendre({ data: __commentaires.filter((c) => !req.eq || c.post_id === req.eq[1]), error: null });
          if (table === "comment_interactions") {
            let rows = __interactions.filter((i) => (req.ins.comment_id || []).includes(i.comment_id));
            if (req.ins.kind) rows = rows.filter((i) => req.ins.kind.includes(i.kind));
            // Réponse forcée (réponse tronquée) : N lignes d'autres comptes.
            if (window.__forcerLignesCi) {
              const cible = (req.ins.comment_id || [])[0];
              rows = Array.from({ length: window.__forcerLignesCi }, (_, k) => ({ id: "ci_masse_" + k, comment_id: cible, post_id: cible,
                user_id: "u_masse_" + k, kind: "emoji", payload: "👍", created_at: "2026-11-05T08:00:00+00:00" }));
            }
            // La forme d'une ligne REST : les seules colonnes demandées. L'instantané
            // est pris À LA REQUÊTE, comme une vraie lecture.
            const cols = String(req.cols || "").split(",").map((s) => s.trim()).filter(Boolean);
            rows = rows.map((i) => Object.fromEntries(cols.map((c) => [c, i[c]])));
            const reponse = { data: rows, error: null };
            // Un geste PENDANT la lecture (un DELETE qui arrive avant la réponse).
            if (typeof window.__pendantLectureCi === "function") { const f = window.__pendantLectureCi; window.__pendantLectureCi = null; setTimeout(f, 10); }
            if (window.__delaiCi) return new Promise((r) => setTimeout(r, window.__delaiCi)).then(() => reponse).then(ok, ko);
            return rendre(reponse);
          }
          return rendre({ data: [], error: null });
        },
      };
      return q;
    };

    // ── Le SDK temps réel simulé, qui RETIENT chaque liaison ──
    window.__canaux = [];
    Object.defineProperty(window.supa, "channel", { configurable: true, writable: true, value: function (topic) {
      const ch = { topic, liaisons: [], on(type, filtre, cb) { ch.liaisons.push({ type, filtre, cb }); return ch; },
        subscribe() { return ch; }, unsubscribe: async () => "ok" };
      window.__canaux.push(ch);
      return ch;
    } });
    // 📴 (2026-11-09) : plus de `realtime:db` ni de `postgres_changes`. Les MÊMES
    // gestionnaires reçoivent leurs lignes par `user:<moi>` (`_subscribeUserTopic`)
    // — c'est la vraie liaison que ce banc exerce désormais. Les scénarios gardent
    // leurs charges au format d'avant (`new` / `old`) : l'adaptateur en tire la
    // ligne poussée. Un retrait y vaut la ligne entière ; `{ id }` seul (la charge
    // de l'ancien CDC, R37) y reste accepté et retrouvé dans l'index.
    window._userTopicChan = null;
    _subscribeUserTopic();
    window.__canalUser = window.__canaux.find((c) => c.topic === "user:" + MY_UID);
    if (!window.__canalUser) throw new Error("user:<moi> n'a pas été rejoint");
    window.__liaison = (table, evenement) => {
      const nom = table === "conv_reads" ? "conv_reads:UPSERT" : table + ":" + evenement;
      const l = window.__canalUser.liaisons.find((x) => x.type === "broadcast" && x.filtre.event === nom);
      if (!l) throw new Error("aucune liaison " + nom + " sur user:<moi>");
      return (p) => {
        const operation = (p && p.eventType) || evenement;
        return l.cb({ payload: { table: table, operation, record: operation === "DELETE" ? (p && p.old) : (p && p.new) } });
      };
    };
    // La charge EXACTE d'un DELETE sous RLS : la clé primaire, rien d'autre.
    window.__supprimer = (id) => {
      window.__interactions = __interactions.filter((i) => i.id !== id);
      __liaison("comment_interactions", "DELETE")({ schema: "public", table: "comment_interactions", eventType: "DELETE",
        commit_timestamp: "2026-11-05T10:00:00Z", errors: null, new: {}, old: { id } });
    };
    window.__lecturesCi = () => __lectures.filter((q) => q.table === "comment_interactions");
    window.__pastille = (pid) => Array.from(document.querySelectorAll('[data-postchip="' + CSS.escape(pid) + '"]')).map((h) => h.textContent.trim());
    window.__poserCarte = (pid) => {
      document.querySelectorAll("[data-r37-carte]").forEach((n) => n.remove());
      const carte = document.createElement("div");
      carte.setAttribute("data-r37-carte", "1");
      carte.innerHTML = renderPostHTML(findPostAnywhere(pid));
      document.body.appendChild(carte);
    };
  }, { moi: MOI, alice: ALICE, zoe: ZOE, P, C, gif: GIF, reactionsPost: opts.reactionsPost });
}

const etatCommentaire = (page) => page.evaluate((c) => {
  const p = findPostAnywhere("post_r37");
  const n = (p.comments || []).find((x) => x.id === c);
  const boite = document.getElementById("commentsBox");
  const dom = boite && boite.querySelector('.comment[data-commentid="' + c + '"]');
  return {
    likes: n.likes, likedBy: (n.likedBy || []).slice().sort(),
    emojis: (n.replies || []).filter((r) => r.type === "emoji_reaction").map((r) => r.text),
    gifs: (n.replies || []).filter((r) => r.type === "gif_reaction").length,
    reponses: (n.replies || []).filter((r) => !r.type).map((r) => r.text),
    boutonLike: dom ? dom.querySelector('[data-cmtlike="' + c + '"]').textContent.trim() : null,
    pastille: dom ? dom.querySelector('[data-cmtchip="' + c + '"]').textContent.trim() : null,
    gifAffiche: dom ? !!dom.querySelector('img[alt="GIF"]') : null,
    reponseAffichee: dom ? dom.textContent.indexOf("Réponse d'Alice") !== -1 : null,
  };
}, C);

test.describe("Profils utiles aux interactions", () => {
  test("200 mentions, aucune identité à afficher et tous les retraits possibles", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      const base = __interactions[0];
      window.__interactions = Array.from({ length: 200 }, (_, i) =>
        ({ ...base, id: "seul_" + i, user_id: "lecteur_" + i }));
      const lu = await supaLoadCommentInteractions([base.comment_id]);
      const c = lu[base.comment_id];
      return {
        mentions: c.likes, identites: new Set(c.likedBy).size, reponses: c.replies.length,
        indexees: __interactions.every(ligne => _ciIndex.has(ligne.id)),
        profils: __lectures.filter(q => q.table === "profiles").length,
      };
    });
    expect(r).toEqual({ mentions: 200, identites: 200, reponses: 0, indexees: true, profils: 0 });
  });

  test("seuls les auteurs de réponses, emoji et GIF encore présents sont résolus", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      const [like, autre, emoji, gif, texte] = __interactions;
      __profils.push({ ...__profils[0], id: "dessin", username: "Dessin" });
      window.__interactions = [
        like, autre, emoji, { ...gif, user_id: "dessin" }, texte,
        { ...like, id: "epingle", kind: "pin", user_id: "proprietaire" },
        { ...texte, id: "tombee", user_id: "retire" },
        { ...gif, id: "vide", user_id: "sans_gif", payload: null },
      ];
      _ciNoterTombe("tombee");
      const lu = await supaLoadCommentInteractions([like.comment_id]);
      const c = lu[like.comment_id];
      return {
        mentions: c.likes, auteurs: c.replies.map(x => userById(x.authorId)?.name),
        profils: __lectures.filter(q => q.table === "profiles").map(q => q.ins.id.sort()),
        epingle: _ciIndex.has("epingle"), retiree: _ciIndex.has("tombee"),
      };
    });
    expect(r).toEqual({ mentions: 2, auteurs: ["Alice", "Dessin", "Alice"],
      profils: [[ALICE, "dessin"].sort()], epingle: true, retiree: false });
  });

  test("un cœur en direct ne provoque ni lecture de profil ni second rendu", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      const ligne = __interactions[0];
      const c = { id: ligne.comment_id, likes: 0, likedBy: [], replies: [] };
      state.supabasePosts = [{ id: ligne.post_id, comments: [c] }];
      let rendus = 0;
      window._patchCmtLike = () => { rendus++; return true; };
      _applyCommentInteractionEvent(ligne, "add");
      await new Promise(resolve => setTimeout(resolve, 0));
      const apres = [c.likes, c.likedBy.slice(), rendus];
      __supprimer(ligne.id);
      return { apres, fin: [c.likes, c.likedBy.slice(), rendus],
        profils: __lectures.filter(q => q.table === "profiles").length };
    });
    expect(r).toEqual({ apres: [1, [ALICE], 1], fin: [0, [], 2], profils: 0 });
  });

  for (const cas of ["compte", "cache vidé", "repli", "profil en vol"]) {
    test("une réponse périmée ne poursuit pas la lecture — " + cas, async ({ page }) => {
      await preparer(page);
      const r = await page.evaluate(async scenario => {
        const ligne = __interactions[4];
        __lectures.length = 0;
        const changer = () => {
          if (scenario === "cache vidé" || scenario === "profil en vol") _clearProfileCache();
          else MY_UID = window.MY_UID = "nouveau_lecteur";
        };
        supa.rpc = async () => {
          if (scenario !== "profil en vol") changer();
          return scenario === "repli" ? { data: null, error: { code: "PGRST202" }, status: 404 }
            : { data: [ligne], error: null };
        };
        if (scenario === "profil en vol") {
          const from = supa.from;
          supa.from = table => {
            if (table === "profiles") changer();
            return from(table);
          };
        }
        const lu = await supaLoadCommentInteractions([ligne.comment_id]);
        return { abandon: lu === null, nom: !!userById(ligne.user_id),
          indexee: _ciIndex.has(ligne.id), repli: !!_lecturesGroupeesIndispo.interactions_cibles,
          lectures: __lectures.map(q => q.table) };
      }, cas);
      expect(r.abandon).toBe(true);
      expect(r.nom).toBe(false);
      expect(r.repli).toBe(false);
      expect(r.lectures).toEqual(cas === "profil en vol" ? ["profiles"] : []);
      expect(r.indexee).toBe(false);
    });
  }

  test("une réponse en direct affiche le nom, sauf si la session a changé", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      const ligne = __interactions[4];
      const c = { id: ligne.comment_id, likes: 0, likedBy: [], replies: [] };
      state.supabasePosts = [{ id: ligne.post_id, comments: [c] }];
      const rendus = [];
      window._refreshCommentThreadUI = () => rendus.push(userById(ligne.user_id)?.name || "?");
      _applyCommentInteractionEvent(ligne, "add");
      await new Promise(resolve => setTimeout(resolve, 0));
      const premier = rendus.splice(0);
      const autre = { ...ligne, id: "autre_rep", user_id: __profils[1].id, created_at: "2026-11-05T11:00:00Z" };
      _applyCommentInteractionEvent(autre, "add");
      _clearProfileCache();
      await new Promise(resolve => setTimeout(resolve, 0));
      return { premier, second: rendus.length, ancienProfil: !!userById(autre.user_id), index: _ciIndex.size };
    });
    expect(r).toEqual({ premier: ["?", "Alice"], second: 1, ancienProfil: false, index: 0 });
  });

  test("une lecture annulée ne relance pas les réactions des réponses sous un autre compte", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      const c = { id: "c_r37", likes: 9, replies: [{ id: "rep_connue" }] };
      let appels = 0;
      supa.rpc = async () => {
        appels++;
        MY_UID = window.MY_UID = "autre_lecteur";
        return { data: __interactions, error: null };
      };
      const lu = await hydrateCommentInteractions({ comments: [c] }, { epingle: false });
      return { lu, appels, likes: c.likes, reponses: c.replies.map(x => x.id) };
    });
    expect(r).toEqual({ lu: false, appels: 1, likes: 9, reponses: ["rep_connue"] });
  });

  test("l'épingle en attente des interactions n'est pas appliquée au lecteur suivant", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      const ligne = __interactions[0];
      const fil = ligne.post_id;
      state.supabasePosts = [{ id: fil, authorId: ligne.user_id, comments: [{ id: ligne.comment_id }] }];
      let lectures = 0, liberer;
      window.supaLireEpingleFil = async () => {
        lectures++;
        return [{ ...ligne, kind: "pin", payload: "1" }];
      };
      const attente = new Promise(resolve => { liberer = resolve; });
      const lecture = _lireEpingleFil(fil, attente);
      await Promise.resolve();
      MY_UID = window.MY_UID = "autre_lecteur";
      liberer();
      await lecture;
      return { lectures, appliquee: !!_epingleConnue(fil) };
    });
    expect(r).toEqual({ lectures: 1, appliquee: false });
  });
});

test.describe("R37 — un retrait d'interaction se voit en direct", () => {
  test("① discussion lue : like, emoji, GIF et réponse retirés par un autre compte disparaissent, sans relire la discussion", async ({ page }) => {
    await preparer(page);
    await page.evaluate(async () => {
      state.supabasePosts = await supaLoadPosts();
      window._cmtThreadLoadedAt = {};
      await openComments("post_r37");
    });
    await expect(page.locator('#commentsBox .comment[data-commentid="c_r37"]')).toHaveCount(1);
    const avant = await etatCommentaire(page);
    expect(avant).toEqual({
      likes: 2, likedBy: [ALICE, ZOE].sort(), emojis: ["🔥"], gifs: 1, reponses: ["Réponse d'Alice"],
      boutonLike: "🤍 2", pastille: "🔥 1", gifAffiche: true, reponseAffichee: true,
    });

    await page.evaluate(() => { __lectures.length = 0; });
    await page.evaluate(() => __supprimer("ci_like_A"));
    let r = await etatCommentaire(page);
    expect(r.likes, "le like d'Alice est retiré").toBe(1);
    expect(r.likedBy, "celui de Zoé reste").toEqual([ZOE]);
    expect(r.boutonLike, "le bouton, à l'écran : Zoé aime encore, pas moi → cœur blanc").toBe("🤍 1");

    await page.evaluate(() => __supprimer("ci_emoji_A"));
    r = await etatCommentaire(page);
    expect(r.emojis).toEqual([]);
    expect(r.pastille, "la pastille disparaît").toBe("");

    await page.evaluate(() => __supprimer("ci_gif_A"));
    await expect.poll(async () => (await etatCommentaire(page)).gifAffiche, { message: "le GIF quitte la liste des réponses" }).toBe(false);

    await page.evaluate(() => __supprimer("ci_reply_A"));
    await expect.poll(async () => (await etatCommentaire(page)).reponseAffichee, { message: "la réponse quitte la liste" }).toBe(false);

    r = await etatCommentaire(page);
    expect(r).toMatchObject({ likes: 1, likedBy: [ZOE], emojis: [], gifs: 0, reponses: [] });
    // ⚠️ Pas « aucune requête du tout » : l'application a sa propre activité de
    // fond (événements, notifications, abonnements…), sans rapport avec le cas.
    // Ce qui est prouvé, c'est que la DISCUSSION n'est pas relue.
    const bilan = await page.evaluate(() => ({
      interactions: __lecturesCi().length,
      commentaires: __lectures.filter((q) => q.table === "post_comments").length,
      stats: Object.assign({}, window._ciStats),
    }));
    expect(bilan.interactions, "AUCUNE relecture de comment_interactions : l'index suffit").toBe(0);
    expect(bilan.commentaires, "ni des commentaires").toBe(0);
    expect(bilan.stats.retraitsAppliques).toBe(4);
    expect(bilan.stats.inconnues).toBe(0);
  });

  test("② réaction de publication venue de fil_compteurs (sans id) : UNE lecture des identifiants, la réaction part, puis plus rien", async ({ page }) => {
    await preparer(page);
    await page.evaluate(async () => { state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37"); });
    let r = await page.evaluate(() => ({
      ci: findPostAnywhere("post_r37").reactions.map((x) => x.ci || null),
      pastille: __pastille("post_r37"),
    }));
    expect(r.ci, "fil_compteurs ne rend pas l'identifiant").toEqual([null, null]);
    expect(r.pastille[0]).toMatch(/2$/);

    await page.evaluate(() => { __lectures.length = 0; __supprimer("ci_post_A"); });
    await expect.poll(() => page.evaluate(() => __pastille("post_r37")[0]), { message: "la réaction d'Alice part de la pastille" }).toMatch(/^🎸 1$/);
    r = await page.evaluate(() => ({
      lectures: __lecturesCi().map((q) => ({ comment_id: q.ins.comment_id, kind: q.ins.kind, cols: q.cols, limit: q.limit })),
      reactions: findPostAnywhere("post_r37").reactions.map((x) => ({ auteur: x.authorId, texte: x.text, ci: x.ci })),
      stats: Object.assign({}, window._ciStats),
    }));
    expect(r.lectures, "une seule lecture, bornée à la publication à l'écran et aux réactions").toEqual([
      { comment_id: ["post_r37"], kind: ["emoji", "gif"], cols: "id,comment_id,post_id,user_id,kind,payload,created_at", limit: 500 },
    ]);
    expect(r.reactions).toEqual([{ auteur: ZOE, texte: "🎸", ci: "ci_post_Z" }]);
    expect(r.stats.verifications).toBe(1);

    // Un autre DELETE inconnu : la réaction restante a désormais son identifiant.
    await page.evaluate(() => __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_ailleurs_1" } }));
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => __lecturesCi().length), "plus aucune lecture : tout ce qui est à l'écran est connu").toBe(1);

    // Un nouveau tour du filet rend les réactions SANS id : la clé naturelle le retrouve.
    r = await page.evaluate(async () => {
      state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37");
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_ailleurs_2" } });
      await new Promise((ok) => setTimeout(ok, 800));
      // Seules les lectures des IDENTIFIANTS comptent ici (filtre `kind`) : depuis le
      // 2026-11-13, un tour du filet lit aussi les interactions des aperçus de
      // commentaires (`supaLoadPosts`), une autre lecture, sans filtre `kind`.
      return { ci: findPostAnywhere("post_r37").reactions.map((x) => x.ci), lectures: __lecturesCi().filter((q) => q.ins && q.ins.kind).length };
    });
    expect(r.ci).toEqual(["ci_post_Z"]);
    expect(r.lectures, "le filet ne fait pas renaître la lecture").toBe(1);
  });

  test("③ réaction reçue en direct puis retirée : zéro requête, à travers les deux formats d'horodatage", async ({ page }) => {
    await preparer(page, { reactionsPost: false });
    await page.evaluate(async () => { state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37"); });
    // L'INSERT tel que supabase-js le rend : un `timestamptz` passe TEL QUEL
    // (vendor 2.116.0, aucune conversion) — la forme du décodage, espace et décalage court.
    await page.evaluate(([alice]) => {
      const ligne = { id: "ci_direct_A", comment_id: "post_r37", post_id: "post_r37", user_id: alice, kind: "emoji", payload: "🎉" };
      __interactions.push(Object.assign({ created_at: "2026-11-05T10:00:00.123456+00:00" }, ligne));
      __liaison("comment_interactions", "INSERT")({ eventType: "INSERT", old: {}, new: Object.assign({ created_at: "2026-11-05 10:00:00.123456+00" }, ligne) });
    }, [ALICE]);
    expect(await page.evaluate(() => __pastille("post_r37")[0])).toBe("🎉 1");
    // Le filet relit la publication : REST écrit `+00:00`, et l'identifiant suit.
    const ci = await page.evaluate(async () => {
      state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37");
      return findPostAnywhere("post_r37").reactions.map((x) => x.ci);
    });
    expect(ci, "la clé naturelle traverse `… +00` et `…T…+00:00`").toEqual(["ci_direct_A"]);

    await page.evaluate(() => { __lectures.length = 0; __supprimer("ci_direct_A"); });
    expect(await page.evaluate(() => __pastille("post_r37")[0]), "retirée aussitôt").toBe("");
    await page.waitForTimeout(800);
    const bilan = await page.evaluate(() => ({ lectures: __lecturesCi().length, reactions: findPostAnywhere("post_r37").reactions.length }));
    expect(bilan).toEqual({ lectures: 0, reactions: 0 });
  });

  test("④ un DELETE qui ne concerne rien à l'écran ne coûte aucune requête, exemples du fil compris", async ({ page }) => {
    await preparer(page);
    await page.evaluate(() => {
      // Un exemple du fil à l'écran, avec une réaction d'un compte de démonstration :
      // il n'a pas de ligne en base, il ne doit JAMAIS faire lire quoi que ce soit.
      const ex = (state.seed.posts || [])[0];
      ex.reactions = [{ id: "semoji_demo", authorId: "u_demo", text: "😍", type: "emoji_reaction", createdAt: Date.now() }];
      const carte = document.createElement("div"); carte.innerHTML = renderPostHTML(ex); document.body.appendChild(carte);
      __lectures.length = 0;
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_ailleurs" } });
      // Une charge sans clé (identité changée un jour) : rien ne lève.
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: {} });
    });
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => ({ lectures: __lecturesCi().length, stats: Object.assign({}, window._ciStats) }));
    expect(r.lectures, "aucune lecture de comment_interactions").toBe(0);
    expect(r.stats.inconnues).toBe(2);
    expect(r.stats.verifications).toBe(0);
  });

  test("⑤ page masquée : la lecture des identifiants attend le retour à l'écran", async ({ page }) => {
    await preparer(page);
    await page.evaluate(async () => { state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37"); });
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      __lectures.length = 0;
      __supprimer("ci_post_A");
    });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => __lecturesCi().length), "rien ne part d'une page masquée").toBe(0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => page.evaluate(() => __pastille("post_r37")[0]), { message: "rattrapé au retour" }).toBe("🎸 1");
    expect(await page.evaluate(() => __lecturesCi().length)).toBe(1);

    // Le minuteur armé page VISIBLE, la page masquée avant son échéance : rien ne part non plus.
    await page.evaluate(async () => {
      await (async () => { state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37"); })();
      // Une réaction de Zoé neuve et sans identifiant : la publication redevient à vérifier.
      findPostAnywhere("post_r37").reactions.push({ id: "semoji_neuve", authorId: "u_neuve", text: "🌟", type: "emoji_reaction", createdAt: 5 });
      __lectures.length = 0;
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_armee_visible" } });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => __lecturesCi().length), "le minuteur tombé page masquée ne lit rien").toBe(0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => page.evaluate(() => __lecturesCi().length), { message: "et la lecture repart au retour" }).toBe(1);
  });

  test("⑥ RV-31 : un DELETE de conv_reads n'est pas un accusé de lecture", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(([alice]) => {
      // Une conversation 1:1 SANS correspondant : `undefined === undefined` la
      // rattachait à la charge vide d'un DELETE.
      const orpheline = { id: "conv_orpheline", isGroup: false, userName: "?", messages: [], unread: 0, lastAt: Date.now() };
      const dm = { id: "conv_dm", isGroup: false, userId: alice, userName: "Alice", messages: [], unread: 0, lastAt: Date.now() };
      conversationsState = [orpheline, dm];
      const cb = __liaison("conv_reads", "*");
      cb({ eventType: "DELETE", new: {}, old: {} });
      const apresDelete = { orpheline: !!orpheline._otherRead, dm: !!dm._otherRead };
      // Le témoin : un vrai accusé de lecture passe toujours.
      cb({ eventType: "UPDATE", old: {}, new: { conv_id: "conv_dm", user_id: alice, last_read_at: "2026-11-05T10:00:00.000000+00:00" } });
      return { apresDelete, dmLu: !!dm._otherRead, orphelineLue: !!orpheline._otherRead };
    }, [ALICE]);
    expect(r.apresDelete).toEqual({ orpheline: false, dm: false });
    expect(r.dmLu, "témoin : l'UPDATE est appliqué").toBe(true);
    expect(r.orphelineLue).toBe(false);
  });

  test("⑧ réaction persistée par une session précédente : elle porte son identifiant, l'index ne la connaît pas, elle part quand même, sans lecture", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async ([alice]) => {
      // Ma publication, dans `userPosts` (que `findPostAnywhere` préfère), avec la
      // réaction d'Alice reçue en direct lors d'une session PRÉCÉDENTE : l'entrée
      // persistée porte son identifiant, l'index (en mémoire) ne l'a jamais vu.
      state.userPosts = state.userPosts || [];
      state.userPosts.unshift({ id: "post_mien_r37", authorId: MY_UID, authorName: "Moi", authorEmoji: "✨", authorColor: "#8b5cf6",
        authorAvatar: null, passion: "photo", mood: "all", type: "text", text: "Ma publication", image: null, video: null, audio: null,
        createdAt: Date.now() - 3600000, likes: 0, liked: false, comments: [],
        reactions: [{ id: "semoji_x_" + alice, ci: "ci_persiste", authorId: alice, text: "🙌", type: "emoji_reaction", createdAt: Date.now() - 1000 }] });
      __poserCarte("post_mien_r37");
      const avant = __pastille("post_mien_r37")[0];
      const connue = _ciIndex.has("ci_persiste");
      __lectures.length = 0;
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_persiste" } });
      await new Promise((ok) => setTimeout(ok, 800));
      return { avant, connue, apres: __pastille("post_mien_r37")[0], reactions: findPostAnywhere("post_mien_r37").reactions.length, lectures: __lecturesCi().length };
    }, [ALICE]);
    expect(r.avant).toBe("🙌 1");
    expect(r.connue, "prémisse : l'index ne la connaît pas").toBe(false);
    expect(r).toMatchObject({ apres: "", reactions: 0, lectures: 0 });
  });

  test("⑨ un DELETE qui arrive PENDANT une lecture : la réponse périmée ne ressuscite rien (lecture des identifiants, puis discussion)", async ({ page }) => {
    await preparer(page);
    // Lecture des identifiants : un DELETE étranger la déclenche, et A retire son 😍 pendant qu'elle est en vol.
    await page.evaluate(async () => { state.supabasePosts = await supaLoadPosts(); __poserCarte("post_r37"); });
    await page.evaluate(() => {
      __lectures.length = 0;
      window.__delaiCi = 600;
      window.__pendantLectureCi = () => __supprimer("ci_post_A");
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_etranger" } });
    });
    await expect.poll(() => page.evaluate(() => __pastille("post_r37")[0]), { message: "la réaction d'Alice part malgré la réponse périmée" }).toBe("🎸 1");
    let r = await page.evaluate(() => ({ indexee: _ciIndex.has("ci_post_A"), ecartees: window._ciStats.tombesEcartees,
      reactions: findPostAnywhere("post_r37").reactions.map((x) => x.text) }));
    expect(r).toEqual({ indexee: false, ecartees: 1, reactions: ["🎸"] });

    // Discussion : A retire son like pendant que l'ouverture lit les interactions.
    r = await page.evaluate(async () => {
      window.__delaiCi = 600;
      window.__pendantLectureCi = () => __supprimer("ci_like_A");
      window._cmtThreadLoadedAt = {};
      await openComments("post_r37");
      const n = findPostAnywhere("post_r37").comments.find((c) => c.id === "c_r37");
      return { likes: n.likes, likedBy: n.likedBy.slice(), indexee: _ciIndex.has("ci_like_A") };
    });
    expect(r, "le like d'Alice n'est ni compté ni indexé").toEqual({ likes: 1, likedBy: [ZOE], indexee: false });
    await expect(page.locator('#commentsBox [data-cmtlike="c_r37"]')).toHaveText("🤍 1");
    // Aimé par Zoé seule : cœur BLANC (rouge = aimé par moi, 2026-12-17).
    await expect(page.locator('#commentsBox [data-cmtlike="c_r37"]')).not.toHaveClass(/\bliked\b/);
  });

  test("⑩ bornes : une publication trop réagie n'est jamais demandée, une réponse tronquée recule au lieu de relire à chaque DELETE", async ({ page }) => {
    await preparer(page);
    // 300 réactions d'autres comptes, sans identifiant : au-delà de la borne, jamais demandée.
    await page.evaluate(async () => {
      state.supabasePosts = await supaLoadPosts();
      const p = findPostAnywhere("post_r37");
      p.reactions = Array.from({ length: 300 }, (_, k) => ({ id: "semoji_m" + k, authorId: "u_m" + k, text: "👍", type: "emoji_reaction", createdAt: 1000 + k }));
      __poserCarte("post_r37");
      __lectures.length = 0;
      for (let k = 0; k < 5; k++) __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_loin_" + k } });
    });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => __lecturesCi().length), "au-delà de la borne : aucune lecture, jamais").toBe(0);

    // Sous la borne, mais le serveur rend une réponse tronquée : un échec, avec son recul.
    await page.evaluate(() => {
      const p = findPostAnywhere("post_r37");
      p.reactions = p.reactions.slice(0, 2);
      window.__forcerLignesCi = 500;
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_loin_a" } });
    });
    await expect.poll(() => page.evaluate(() => __lecturesCi().length)).toBe(1);
    await page.evaluate(() => { for (let k = 0; k < 5; k++) __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_loin_b" + k } }); });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => ({ lectures: __lecturesCi().length, retirees: findPostAnywhere("post_r37").reactions.length, echecs: _ciVerifEchecs }));
    expect(r.lectures, "pendant le recul, les DELETE suivants ne relisent pas").toBe(1);
    expect(r.retirees, "une réponse tronquée ne prouve aucune absence : rien n'est retiré").toBe(2);
    expect(r.echecs).toBe(1);
  });

  test("⑪ jamais mes entrées : ma réaction optimiste, absente du serveur, reste ; et elle ne fait rien relire", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      state.supabasePosts = await supaLoadPosts();
      const p = findPostAnywhere("post_r37");
      // Ma réaction, posée à l'instant : pas encore en base, pas d'identifiant.
      p.reactions.push({ id: "emoji_local", authorId: MY_UID, text: "🙂", type: "emoji_reaction", createdAt: Date.now() });
      __poserCarte("post_r37");
      __lectures.length = 0;
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_ailleurs_x" } });
      await new Promise((ok) => setTimeout(ok, 800));
      const apres1 = { lectures: __lecturesCi().length, miennes: p.reactions.filter((x) => x.authorId === MY_UID).length,
        autres: p.reactions.filter((x) => x.authorId !== MY_UID).map((x) => !!x.ci) };
      // Tout ce qui est d'autrui a maintenant son identifiant : la mienne seule ne fait rien relire.
      __liaison("comment_interactions", "DELETE")({ eventType: "DELETE", new: {}, old: { id: "ci_ailleurs_y" } });
      await new Promise((ok) => setTimeout(ok, 800));
      return { apres1, lectures2: __lecturesCi().length, miennes2: findPostAnywhere("post_r37").reactions.filter((x) => x.authorId === MY_UID).length };
    });
    expect(r.apres1, "une lecture (les réactions d'autrui sans identifiant) ; la mienne reste").toEqual({ lectures: 1, miennes: 1, autres: [true, true] });
    expect(r.lectures2, "ma réaction sans identifiant ne fait pas relire").toBe(1);
    expect(r.miennes2).toBe(1);
  });

  test("⑫ un identifiant de publication portant un guillemet ne casse ni la pastille ni le retrait (CSS.escape)", async ({ page }) => {
    await preparer(page, { reactionsPost: false });
    const r = await page.evaluate(async ([alice]) => {
      const PID = 'post_"r37';
      __posts[0].id = PID; __commentaires[0].post_id = PID;
      state.supabasePosts = await supaLoadPosts();
      __poserCarte(PID);
      const ligne = { id: "ci_guillemet", comment_id: PID, post_id: PID, user_id: alice, kind: "emoji", payload: "🎈", created_at: "2026-11-05 10:00:00.5+00" };
      __liaison("comment_interactions", "INSERT")({ eventType: "INSERT", old: {}, new: ligne });
      const apresAjout = __pastille(PID)[0];
      __supprimer("ci_guillemet");
      return { apresAjout, apresRetrait: __pastille(PID)[0], journal: (window._diagLines || []).filter((l) => /ci_/.test(String(l))).length };
    }, [ALICE]);
    expect(r).toMatchObject({ apresAjout: "🎈 1", apresRetrait: "" });
  });

  test("⑦ contrat : la lecture d'une discussion demande `id` et `post_id`, et l'index reste borné", async ({ page }) => {
    await preparer(page);
    const r = await page.evaluate(async () => {
      await supaLoadCommentInteractions(["c_r37"]);
      const cols = __lecturesCi().map((q) => q.cols);
      for (let i = 0; i < CI_INDEX_MAX + 25; i++) {
        _ciIndexer({ id: "ci_borne_" + i, comment_id: "c_x", post_id: "p_x", user_id: "u", kind: "like", payload: null, created_at: "2026-11-05T10:00:00+00:00" });
      }
      return { cols, taille: _ciIndex.size, max: CI_INDEX_MAX, premierGarde: _ciIndex.has("ci_borne_0"), dernierGarde: _ciIndex.has("ci_borne_" + (CI_INDEX_MAX + 24)) };
    });
    expect(r.cols[0].split(",")).toEqual(expect.arrayContaining(["id", "post_id", "comment_id", "user_id", "kind", "payload", "created_at"]));
    expect(r.taille).toBe(r.max);
    expect(r.premierGarde, "le plus ancien est évincé").toBe(false);
    expect(r.dernierGarde).toBe(true);
  });
});
