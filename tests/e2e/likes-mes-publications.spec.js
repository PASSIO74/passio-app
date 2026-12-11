// ═══════════════════════════════════════════════════════════════════════════
// LE « J'AIME » D'AUTRUI SUR MES PUBLICATIONS ARRIVE SUR LA PAGE DE LA
// PUBLICATION (2026-12-11, signalé par Benjamin, capture à l'appui)
//
// LE DÉFAUT : la notification « … a aimé ton post » ouvrait la page
// « Publication » sur 0 j'aime, alors que la ligne `post_likes` était en base.
// `openPost` (app-02) peint `findPostAnywhere(id).likes` ; pour une publication
// À MOI, c'est la copie `state.userPosts`, gardée à la publication — même
// mécanique que RV-39 pour les réactions (`reactions-mes-publications.spec.js`).
// `supaLoadPosts` (app-08) n'y recopiait que `commentsTotal` : le compte lu par
// `fil_compteurs` n'allait que sur la copie serveur. Et une publication à moi
// absente du fil n'avait aucune copie serveur visible des compteurs relus à
// l'écran : `_postLikeVisibleIds` (app-03) ne reconnaissait pas
// `window._mesPublicationsServeur` comme la preuve qu'elle existe en base.
// Mesuré en production le 2026-12-11 (canal ①) : `post_likes` portait la ligne,
// le blob `user_state` du compte portait `likes: 0` pour la même publication.
//
// CE QUE CETTE SUITE EXIGE (la vraie lecture, la vraie page, le vrai filet des
// compteurs ; seul le « serveur » est simulé, et rien n'est écrit) :
//   ① le j'aime d'un autre compte lu par la relecture de MES publications
//     (`rapatrierMesPublications`, celle du démarrage) arrive sur ma copie : la
//     page déjà ouverte est repeinte en place, la ligne « Aimé par » aussi, et
//     la page rouverte part du bon compte ;
//   ② un état déjà juste ne réécrit rien (ni sauvegarde, ni repeinte) : ce
//     chemin tourne à chaque tour du filet ; une lecture en échec ne touche à rien ;
//   ③ mon geste EN VOL n'est pas écrasé par une lecture partie avant lui ;
//   ④ une réponse plus VIEILLE arrivée après une plus fraîche ne défait rien ;
//   ⑤ la page d'une publication à moi absente du fil suit le compteur relu à
//     l'écran (`fil_likes_visibles`), sans rechargement ;
//   ⑥ le `liked` de cette relecture, qui n'a lieu qu'au démarrage, n'est jamais
//     réadopté : un j'aime retiré depuis un autre appareil ne se rallume pas
//     (contre-revue de la PR : `_mesPublicationsServeur` hors de `_postLikeCopies`).
// Éprouvée par RÉINJECTION (2026-12-11) — chaque mutation rougit le cas qui la
// vise : sans la recopie, ①, ②, ④ et ⑤ ; recopie sans comparer à l'état
// présent, ② ; recopie naïve dans `supaLoadPosts`, AVANT la réconciliation
// (hors de la branche retenue de `_postLikeReconcileLoaded`), ③ et ④ ; sans le
// repli sur `_mesPublicationsServeur` dans `_postLikeVisibleIds`, ⑤ ; avec
// `_mesPublicationsServeur` dans `_postLikeCopies` (la première version), ⑥.
// Fiche : `docs/journal/capacite-perf-realtime.md`, « ❤️ MES PUBLICATIONS ».
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded, lireAction } = require("./app-helper");

const MOI = "812aee2b-214f-4949-931e-842599b6d68b";
const P = "post_likes_mienne";

async function preparer(page, opts = {}) {
  await bootOnboarded(page);
  // Le démarrage d'abord : ses lectures différées ne doivent pas tomber dans le journal.
  await page.waitForFunction(() => window._supaInitTerminee === true || !window._supaReal, null, { timeout: 20000 }).catch(() => {});
  await page.evaluate((o) => {
    try { stopFeedRefreshLoop(); } catch (e) {}
    try { stopPostLikeRefresh(); } catch (e) {}
    try { _clearProfileCache(); } catch (e) {}
    _postLikeRefreshEntries.clear();
    window._cmtThreadLoadedAt = {};
    window._feedExtraPosts = [];
    window._mesPublicationsServeur = [];
    state.supabasePosts = [];
    state.user.blocked = [];
    state.user.likedPosts = [];
    MY_UID = o.moi; window.MY_UID = MY_UID;
    window._supaReal = true;
    window._rechargementImminent = false;
    window.requireAuthentication = () => true;
    window.supaInsertNotif = async () => null;
    window.supaTrack = async () => null;
    window.supaLoadComments = async () => [];
    sessionStorage.removeItem("passio_fil_compteurs_absente");

    // ── Ma publication : la copie LOCALE gardée à la publication, que
    // `findPostAnywhere` préfère à la copie serveur ──
    state.userPosts = [{
      id: o.P, authorId: o.moi, authorName: "Moi", authorEmoji: "✨", authorColor: "#8b5cf6", authorAvatar: null,
      passion: "photo", mood: "all", type: "text", text: "Ma publication", image: null, video: null, audio: null,
      createdAt: Date.parse("2026-12-11T15:20:00Z"), likes: o.likesLocaux, liked: false, comments: [],
    }].concat((state.userPosts || []).filter((p) => p && p.id !== o.P));

    // ── Le « serveur » : le compte de `post_likes`, des lectures journalisées ──
    window.__likes = { [o.P]: o.likesServeur };
    window.__aime = {};                      // mon j'aime, tel que la base le connaît
    window.__lectures = [];
    window.__rpcMode = "ok";
    window.__rpcDelais = [];
    window.__posts = [{
      id: o.P, author_id: o.moi, passion_id: "photo", mood: "all", content: "Ma publication", created_at: "2026-12-11T15:20:00", media_url: null,
      profiles: { username: "Moi", emoji: "✨", color: "#8b5cf6", avatar_url: null, is_private: false },
    }];
    const rpcOrigine = supa.rpc.bind(supa);
    // L'instantané est pris À LA REQUÊTE, comme une vraie lecture ; la réponse
    // peut attendre (une file de délais, un par appel de `fil_compteurs`).
    supa.rpc = (fn, args) => {
      if (fn !== "fil_compteurs" && fn !== "fil_likes_visibles") return rpcOrigine(fn, args);
      __lectures.push({ fn, ids: (args._post_ids || []).slice() });
      if (__rpcMode === "erreur") return Promise.resolve({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" }, status: 500 });
      const reponse = { data: (args._post_ids || []).map((id) => fn === "fil_likes_visibles"
        ? { post_id: id, likes: __likes[id] || 0 }
        : { post_id: id, likes: __likes[id] || 0, aime: !!__aime[id], commentaires: 0, apercus: [], reactions: [] }), error: null, status: 200 };
      const delai = fn === "fil_compteurs" && __rpcDelais.length ? __rpcDelais.shift() : 0;
      const promesse = delai ? new Promise((ok) => setTimeout(() => ok(reponse), delai)) : Promise.resolve(reponse);
      // `fil_likes_visibles` passe par `.abortSignal(…)` (`_postLikeLireGroupe`).
      promesse.abortSignal = () => promesse;
      return promesse;
    };
    supa.from = function (table) {
      const req = { table, ins: {} };
      const q = {
        select: () => q, eq: () => q, neq: () => q, order: () => q, limit: () => q, or: () => q, gt: () => q, lt: () => q,
        range: (a, b) => { req.range = [a, b]; return q; },
        in: (col, vs) => { req.ins[col] = vs.slice(); return q; },
        abortSignal: () => q,
        maybeSingle: () => q,
        then: (ok, ko) => {
          __lectures.push({ table });
          const rendre = (res) => Promise.resolve(res).then(ok, ko);
          if (table === "posts") return rendre({ data: __posts.filter((r) => !req.ins.id || req.ins.id.includes(r.id)), error: null });
          return rendre({ data: [], error: null });
        },
      };
      return q;
    };
    window.__maCopie = () => state.userPosts.find((p) => p && p.id === o.P);
    window.__lecturesDe = (fn) => __lectures.filter((x) => x.fn === fn);
    // Les sauvegardes et les repeintes du compteur, comptées.
    window.__sauvegardes = 0;
    const sauver = window.saveState;
    window.saveState = function () { __sauvegardes++; return sauver.apply(this, arguments); };
    window.__repeintes = [];
    const repeindre = window._paintPostLike;
    window._paintPostLike = function (id, liked, n) { __repeintes.push([id, n]); return repeindre.apply(this, arguments); };
  }, { moi: MOI, P, likesLocaux: opts.likesLocaux == null ? 0 : opts.likesLocaux, likesServeur: opts.likesServeur == null ? 1 : opts.likesServeur });
}

// Le bouton « j'aime » de la page de la publication, tel que l'écran le peint.
const pageLike = (page) => lireAction(page.locator("#postDetailContent .post-actions .post-action").first());
const pageAimePar = (page) => page.locator("#postDetailContent .post-aime-par").first().textContent().catch(() => null);

test.describe("Le j'aime d'autrui sur mes publications arrive sur la page de la publication", () => {
  test("① le j'aime d'un autre compte, lu par la relecture de mes publications, arrive sur la page : repeinte en place, puis rouverte au bon compte", async ({ page }) => {
    await preparer(page);
    const avant = await page.evaluate(async (p) => {
      await openPost(p);
      return { copieLocale: findPostAnywhere(p) === __maCopie(), likes: __maCopie().likes };
    }, P);
    expect(avant.copieLocale, "prémisse : la page lit MA copie (userPosts), pas la copie serveur").toBe(true);
    expect(avant.likes).toBe(0);
    await expect.poll(() => pageLike(page)).toBe("🤍 0");

    // La relecture du démarrage (`rapatrierMesPublications`), et rien d'autre :
    // la page n'est PAS reconstruite par le test.
    const r = await page.evaluate(async (p) => {
      const lus = await rapatrierMesPublications();
      return { lus, likes: __maCopie().likes, copieLocale: findPostAnywhere(p) === __maCopie(), lectures: __lecturesDe("fil_compteurs").length };
    }, P);
    expect(r.lus).toBe(1);
    expect(r.lectures).toBe(1);
    expect(r.likes, "le compte lu en base est sur ma copie").toBe(1);
    expect(r.copieLocale).toBe(true);
    await expect.poll(() => pageLike(page), { message: "la page déjà ouverte est repeinte en place" }).toBe("🤍 1");
    await expect.poll(() => pageAimePar(page)).toBe("Aimé par 1 personne");

    // Rouverte (la notification touchée une seconde fois) : elle part du bon compte.
    await page.evaluate(async (p) => { closePost(); await openPost(p); }, P);
    await expect.poll(() => pageLike(page)).toBe("🤍 1");
    await expect.poll(() => pageAimePar(page)).toBe("Aimé par 1 personne");
  });

  test("② un état déjà juste ne réécrit rien, et une lecture en échec ne touche pas à ma copie", async ({ page }) => {
    await preparer(page, { likesLocaux: 0, likesServeur: 2 });
    const premier = await page.evaluate(async () => {
      await rapatrierMesPublications();
      return { likes: __maCopie().likes, sauvegardes: __sauvegardes, repeintes: __repeintes.length };
    });
    expect(premier.likes).toBe(2);
    expect(premier.sauvegardes, "le changement est sauvegardé (userPosts voyage dans user_state)").toBeGreaterThan(0);
    expect(premier.repeintes).toBeGreaterThan(0);

    // Deuxième tour, rien n'a changé en base : aucune sauvegarde, aucune repeinte.
    const second = await page.evaluate(async () => {
      __sauvegardes = 0; __repeintes = [];
      await rapatrierMesPublications();
      return { likes: __maCopie().likes, sauvegardes: __sauvegardes, repeintes: __repeintes.length, lectures: __lecturesDe("fil_compteurs").length };
    });
    expect(second.lectures).toBe(2);
    expect(second.likes).toBe(2);
    expect(second.sauvegardes, "un état déjà juste ne sauvegarde rien").toBe(0);
    expect(second.repeintes, "un état déjà juste ne repeint rien").toBe(0);

    // La base change, mais la lecture échoue : la copie garde ce qu'elle savait.
    const echec = await page.evaluate(async () => {
      __likes.post_likes_mienne = 5;
      __rpcMode = "erreur";
      __repeintes = [];
      await rapatrierMesPublications();
      return { likes: __maCopie().likes, repeintes: __repeintes.length };
    });
    expect(echec.likes, "une lecture en échec n'est pas un compte").toBe(2);
    expect(echec.repeintes).toBe(0);
  });

  test("③ mon j'aime en vol n'est pas écrasé par une lecture partie avant lui", async ({ page }) => {
    await preparer(page, { likesLocaux: 1, likesServeur: 1 });
    const r = await page.evaluate(async (p) => {
      // Mon écriture ne revient pas tant que le test ne la rend pas.
      window.__ecritures = [];
      window.supaSetPostLike = (id, want) => new Promise((ok) => __ecritures.push({ id, want, ok }));
      // La lecture part AVANT le geste : son instantané ne connaît pas mon j'aime.
      __rpcDelais = [200];
      const lecture = rapatrierMesPublications();
      await new Promise((ok) => setTimeout(ok, 20));
      likePost(p, true);
      const optimiste = __maCopie().likes;
      await lecture;
      const apresLecture = __maCopie().likes;
      __likes[p] = 2;                         // ma ligne arrive en base
      __ecritures.forEach((e) => e.ok({ ok: true, error: null }));
      await new Promise((ok) => setTimeout(ok, 50));
      await rapatrierMesPublications();
      return { optimiste, apresLecture, ensuite: __maCopie().likes, ecritures: __ecritures.length };
    }, P);
    expect(r.ecritures).toBe(1);
    expect(r.optimiste).toBe(2);
    expect(r.apresLecture, "la lecture partie avant le geste ne défait pas mon j'aime").toBe(2);
    expect(r.ensuite).toBe(2);
  });

  test("④ une réponse plus vieille, arrivée après une plus fraîche, ne défait rien", async ({ page }) => {
    await preparer(page, { likesLocaux: 0, likesServeur: 1 });
    const r = await page.evaluate(async () => {
      // La première lecture (le profil) traîne ; la seconde (relance) part
      // après un nouveau j'aime et revient la première.
      __rpcDelais = [300, 0];
      const vieille = supaLoadPosts(0, MY_UID);
      await new Promise((ok) => setTimeout(ok, 20));
      __likes.post_likes_mienne = 2;
      await supaLoadPosts(0, MY_UID);
      const apresFraiche = __maCopie().likes;
      await vieille;
      return { apresFraiche, final: __maCopie().likes, lectures: __lecturesDe("fil_compteurs").length };
    });
    expect(r.lectures).toBe(2);
    expect(r.apresFraiche).toBe(2);
    expect(r.final, "l'instantané le plus ancien, arrivé le dernier, ne ramène pas 1").toBe(2);
  });

  test("⑤ la page d'une publication à moi absente du fil suit le compteur relu à l'écran", async ({ page }) => {
    await preparer(page, { likesLocaux: 0, likesServeur: 1 });
    await page.evaluate(async (p) => {
      await rapatrierMesPublications();                 // ma publication n'est PAS dans le fil
      await openPost(p);
    }, P);
    expect(await page.evaluate((p) => (state.supabasePosts || []).some((x) => x.id === p), P)).toBe(false);
    await expect.poll(() => pageLike(page)).toBe("🤍 1");

    // Un autre compte aime pendant que la page est ouverte. Quinze secondes ont passé depuis
    // la relecture du profil (sa fraîcheur ne dispense plus de relire).
    await page.evaluate((p) => {
      __likes[p] = 2;
      const entree = _postLikeRefreshEntries.get(p);
      if (entree) entree.filLuLe -= 20000;
      Math.random = () => 0;                            // phase initiale : 200 ms
      _postLikeRefreshPhaseIdentity = null;
      _postLikeRefreshNextAt = 0;
      startPostLikeRefresh();
    }, P);
    await expect.poll(() => pageLike(page), { message: "le compteur relu à l'écran repeint la page", timeout: 8000 }).toBe("🤍 2");
    const fin = await page.evaluate(() => ({ likes: __maCopie().likes, lues: __lecturesDe("fil_likes_visibles").map((x) => x.ids) }));
    expect(fin.lues.some((ids) => ids.includes(P))).toBe(true);
    expect(fin.likes, "et ma copie le garde pour la prochaine ouverture").toBe(2);
    await page.evaluate(() => stopPostLikeRefresh());
  });

  test("⑥ le j'aime de la relecture du démarrage n'est jamais réadopté : retiré depuis un autre appareil, il ne se rallume pas", async ({ page }) => {
    await preparer(page, { likesLocaux: 1, likesServeur: 1 });
    const r = await page.evaluate(async (p) => {
      // Au démarrage, j'avais aimé ma propre publication : la relecture le dit.
      __aime[p] = true;
      await rapatrierMesPublications();
      const relue = (window._mesPublicationsServeur || []).find((x) => x.id === p);
      // Puis je le retire depuis un autre appareil : la synchronisation de
      // l'état vide ma liste, la relecture du démarrage n'est pas refaite.
      state.user.likedPosts = [];
      __aime[p] = false;
      const aime = postAimeParMoi(__maCopie());
      return { relueAime: !!(relue && relue.liked), aime, liste: state.user.likedPosts.slice() };
    }, P);
    expect(r.relueAime, "prémisse : la relecture du démarrage porte encore liked").toBe(true);
    expect(r.aime, "le cœur ne se rallume pas sur une relecture périmée").toBe(false);
    expect(r.liste, "et la liste locale n'est pas remplie à nouveau (elle voyage dans user_state)").toEqual([]);
  });
});
