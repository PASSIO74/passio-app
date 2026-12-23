// Le verdict des écritures est retenu par le banc. Les assertions portent sur
// la réponse au geste dans le même tour de JS puis sur la réponse du serveur.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");
const A = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";
const B = "88881111-2222-4333-8444-555566667777";

test.beforeEach(async ({ page }) => {
  await page.addInitScript((uid) => localStorage.setItem("passio_uid", uid), A);
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.__attente = () => {
      let finir;
      const promesse = new Promise((r) => { finir = r; });
      return { promesse, finir };
    };
    window.__notifs = [];
    window.supaInsertNotif = (id, type, ref) => { __notifs.push([id, type, ref]); };
    window._supaReal = true;
    window._sessionExpiree = false;
    window.supaTrack = () => {};
    state.userPosts = [{ id: "p_geste", authorId: "u_auteur", fromSupabase: true, comments: [], likes: 0 }];
  });
  expect(await page.evaluate(() => _fileProprietaire())).toBe(A);
});

test("commentaires successifs, le deuxième part dès le premier verdict, sans rejouer un refus", async ({ page }) => {
  const r = await page.evaluate(async () => {
    window._cmtThreadLoadedAt = { p_geste: Date.now() };
    await openComments("p_geste");
    const appels = [], premier = __attente();
    window.supaAddComment = (_postId, texte) => {
      appels.push(texte);
      return appels.length === 1 ? premier.promesse : Promise.resolve(true);
    };
    // On garde la promesse du premier passage pour en mesurer la fin exacte.
    window._supaReal = false;
    const champ = document.getElementById("newComment");
    champ.value = "Premier message";
    submitComment("p_geste");
    window._supaReal = true;
    const traitement = _cmtObFlush();
    champ.value = "Deuxième message";
    submitComment("p_geste");
    const avant = { appels: appels.slice(), texte: document.getElementById("commentsBox").textContent,
      envois: document.querySelectorAll("#commentsBox .cmt-status.pending").length };
    state = { ...state }; // Une réhydratation du même lecteur ne périme pas le verdict.
    premier.finir(false);
    await traitement;
    return { avant, appels, notifs: __notifs, file: _cmtObLoad().map((o) => [o.text, o.tries]),
      etats: findPostAnywhere("p_geste").comments.map((c) => [c.text, c._pending, c._failed]) };
  });
  expect(r.avant.appels).toEqual(["Premier message"]);
  expect(r.avant.texte).toContain("Deuxième message");
  expect(r.avant.envois).toBe(2);
  expect(r.appels).toEqual(["Premier message", "Deuxième message"]);
  expect(r.file).toEqual([["Premier message", 1]]);
  expect(r.etats).toEqual([["Deuxième message", false, false], ["Premier message", true, true]]);
  expect(r.notifs).toEqual([["u_auteur", "comment", "p_geste"]]);
});

test("un commentaire en vol ne bloque pas le compte suivant et ne lui notifie rien", async ({ page }) => {
  const r = await page.evaluate(async (uid) => {
    const retenu = __attente(), appels = [];
    window.supaAddComment = (_postId, texte) => {
      appels.push([texte, MY_UID]);
      return appels.length === 1 ? retenu.promesse : Promise.resolve(true);
    };
    const ajouter = (id) => _enqueueCommentSync({ type: "post_comment", threadId: "p_geste", nodeId: id,
      text: id, commentId: id, notif: { to: id, kind: "comment", text: "Témoin" } });
    window._supaReal = false;
    ajouter("a1"); ajouter("a2");
    window._supaReal = true;
    const enVol = _cmtObFlush();
    MY_UID = uid;
    window.MY_UID = uid;
    window._supaReal = false;
    ajouter("b1");
    window._supaReal = true;
    await _cmtObFlush();
    const avant = appels.slice();
    retenu.finir(true);
    await enVol;
    return { avant, appels, notifs: __notifs, reste: _cmtObLoad().length };
  }, B);
  expect(r.avant).toEqual([["a1", A], ["b1", B]]);
  expect(r.appels).toEqual(r.avant);
  expect(r.notifs).toEqual([["b1", "comment", "p_geste"]]);
  expect(r.reste).toBe(0);
});

test("suivre, chaque compte a son verrou et un refus tardif ne défait pas le nouveau geste", async ({ page }) => {
  const r = await page.evaluate(async (uid) => {
    const premier = __attente(), second = __attente(), appels = [];
    window.supaFollowUser = () => {
      appels.push(MY_UID);
      return appels.length === 1 ? premier.promesse : second.promesse;
    };
    document.body.insertAdjacentHTML("beforeend", '<button id="followBtn_u_cible">Suivre</button>');
    const suivre = () => toggleFollowUser("u_cible", "Luc");
    const lire = () => document.getElementById("followBtn_u_cible").textContent;
    suivre(); suivre();
    const sousA = lire();
    MY_UID = uid;
    window.MY_UID = uid;
    state.user.following = [];
    _peindreBoutonsSuivi("u_cible", "aucun");
    suivre();
    const sousB = lire();
    premier.finir({ ok: false });
    await new Promise(requestAnimationFrame);
    const tardif = lire();
    suivre(); // second appui encore protégé sous B
    second.finir({ ok: false });
    await new Promise(requestAnimationFrame);
    return { sousA, sousB, tardif, fin: lire(), appels };
  }, B);
  expect(r.sousA).toMatch(/Suivi/);
  expect(r.sousB).toBe(r.sousA);
  expect(r.tardif).toBe(r.sousB);
  expect(r.appels).toEqual([A, B]);
  expect(r.fin).toBe("Suivre");
});

test("un J’aime est immédiat, son anti-rebond reste propre à chaque compte", async ({ page }) => {
  const r = await page.evaluate(async (uid) => {
    const appels = [], premier = __attente(), second = __attente();
    window.supaSetPostLike = (_id, etat) => {
      appels.push([MY_UID, etat]);
      return appels.length === 1 ? premier.promesse : second.promesse;
    };
    document.body.insertAdjacentHTML("beforeend", '<button data-postlike="p_geste" aria-pressed="false"></button>');
    const aimer = () => likePost("p_geste");
    const lire = () => document.querySelector('[data-postlike="p_geste"]').getAttribute("aria-pressed");
    aimer(); aimer();
    const sousA = lire();
    await new Promise(requestAnimationFrame);
    MY_UID = uid;
    window.MY_UID = uid;
    state.user.likedPosts = [];
    const post = findPostAnywhere("p_geste");
    post.likes = 0; post.liked = false;
    _paintPostLike("p_geste", false, 0);
    aimer(); aimer();
    const sousB = lire();
    premier.finir({ ok: false });
    await new Promise(requestAnimationFrame);
    const tardif = lire();
    second.finir({ ok: false });
    await new Promise(requestAnimationFrame);
    return { sousA, sousB, tardif, fin: lire(), appels };
  }, B);
  expect(r).toEqual({ sousA: "true", sousB: "true", tardif: "true", fin: "false",
    appels: [[A, true], [B, true]] });
});

test("la vraie purge écarte les verdicts de la session précédente, même à UID égal", async ({ page }) => {
  const r = await page.evaluate(async () => {
    const compte = MY_UID;
    const commentaire = __attente(), suivi = __attente();
    window.supaAddComment = () => commentaire.promesse;
    window.supaFollowUser = () => suivi.promesse;
    document.body.insertAdjacentHTML("beforeend", '<button id="followBtn_u_cible">Suivre</button>');
    toggleFollowUser("u_cible", "Luc");
    window._supaReal = false;
    _enqueueCommentSync({ type: "post_comment", threadId: "p_geste", nodeId: "a1", commentId: "a1",
      text: "Témoin", notif: { to: "u_auteur", kind: "comment", text: "Témoin" } });
    window._supaReal = true;
    const enVol = _cmtObFlush();
    const avant = [_suiviLocalFaitFoi("u_cible"), _cmtObLoad().length];
    await purgeAccountScopedData();
    const purge = [MY_UID, _suiviLocalFaitFoi("u_cible"), _cmtObLoad().length];
    MY_UID = compte;
    window.MY_UID = compte;
    state.user.following = []; state.user.followingPending = [];
    suivi.finir({ ok: true, status: "pending" });
    commentaire.finir(true);
    await enVol;
    return { avant, purge, fin: [etatSuivi("u_cible"), _cmtObLoad().length, __notifs] };
  });
  expect(r.avant).toEqual([true, 1]);
  expect(r.purge).toEqual([null, false, 0]);
  expect(r.fin).toEqual(["aucun", 0, []]);
});

test("un suivi rejeté est annulé et déverrouillé, la lecture antérieure ne le ressuscite pas", async ({ page }) => {
  const r = await page.evaluate(async (cible) => {
    const debut = Date.now();
    const bouton = document.createElement("button");
    bouton.id = "followBtn_" + cible;
    document.body.appendChild(bouton);
    let appels = 0;
    window.supaFollowUser = () => ++appels === 1 ? Promise.reject(new Error("réseau"))
      : Promise.resolve({ ok: true, status: "accepted" });
    toggleFollowUser(cible, "Luc");
    state = { ...state };
    await new Promise(requestAnimationFrame);
    const lecture = [cible];
    lecture._luA = debut;
    _fusionnerSuivisServeur(lecture, true);
    const refus = [bouton.textContent, etatSuivi(cible), _suiviLocalFaitFoi(cible)];
    toggleFollowUser(cible, "Luc");
    await new Promise(requestAnimationFrame);
    return { refus, appels, fin: etatSuivi(cible) };
  }, B);
  expect(r.refus).toEqual(["Suivre", "aucun", false]);
  expect(r.appels).toBe(2);
  expect(r.fin).toBe("suivi");
});
