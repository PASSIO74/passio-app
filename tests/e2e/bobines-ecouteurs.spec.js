// Lecteur et discussion reconstruits sous une CSP interdisant les attributs de script.
// Les données et les destinations des profils restent dans cette page de test.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: "block" });

async function verifierLecteur(lecteur) {
  const attributs = await lecteur.evaluate(racine => {
    const trouves = [];
    for (const el of [racine, ...racine.querySelectorAll("*")]) {
      for (const nom of el.getAttributeNames()) {
        if (/^on[a-z]/i.test(nom)) trouves.push(el.tagName + "." + el.getAttribute("class") + " " + nom);
      }
    }
    return trouves;
  });
  expect(attributs, "aucun gestionnaire en attribut, même sur les vidéos et les commandes masquées").toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
  await bootOnboarded(page);
  await page.emulateMedia({ reducedMotion: "reduce" }); // Pas de lecture automatique.
  await page.evaluate(() => {
    const meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "script-src-attr 'none'";
    document.head.append(meta);
  });
});

test("Bobines sans attribut de script, de Répondre aux actions de la discussion réaffichée", async ({ page }) => {
  await page.evaluate(() => {
    const auteur = { id: "u_test_club_26", name: "Club d'avril & Cie", profileEmoji: "🎬", avatar: "#8b5cf6" };
    state.seed.users.push(auteur);
    const bobine = {
      id: "bobine_locale", userId: auteur.id, authorId: auteur.id, isReel: true, type: "video",
      passion: "cuisine", mood: "all", text: "Essai", createdAt: Date.now(),
      video: "https://example.invalid/essai.mp4", _commentsSuite: "suite", comments: [{
        id: "c_club", authorId: auteur.id, text: "Quelle recette ?", createdAt: Date.now() - 60000,
        replies: [{ id: "r_1", authorId: "u_test_lou_26", authorName: "Lou", text: "Une tarte" }],
      }],
    };
    state.userPosts = [];
    state.supabasePosts = [];
    state.seed.posts = [bobine, { ...bobine, id: "autre", fallback: "https://example.invalid/repli.mp4" }];
    // La première page est déjà disponible. Aucune lecture de profils ou de pages distantes.
    window._cmtThreadLoadedAt = { [bobine.id]: Date.now() };
    window.__profilsBobine = [];
    window.openUserProfile = id => window.__profilsBobine.push(id);
    window.__suitesBobine = [];
    window._chargerCommentairesPrecedents = id => window.__suitesBobine.push(id);
    openReels(bobine.id);
  });

  const lecteur = page.locator("#reelsViewer");
  const discussion = lecteur.locator("#reelCommentsPanel");
  const champ = discussion.locator("#reelCommentInput");
  const ouvrir = lecteur.locator('[data-post-id="bobine_locale"]').getByRole("button", { name: "Répondre", exact: true });
  await expect(lecteur.locator("#reelsList video")).toHaveCount(2);
  await expect(lecteur.locator(".reels-fin button")).toHaveCount(1);
  await verifierLecteur(lecteur);
  await ouvrir.click();
  await expect(discussion).toHaveClass(/\bopen\b/);
  await expect(champ).toBeFocused();
  await expect(discussion.locator(".reel-comment-item")).toHaveCount(1);
  await verifierLecteur(lecteur);
  await discussion.locator("[data-cmtsuite]").press("Enter");
  expect(await page.evaluate(() => window.__suitesBobine)).toEqual(["bobine_locale"]);

  // Un nouveau commentaire arrive en tête. L'ancien passe de l'indice 0 à 1.
  await page.evaluate(() => {
    const post = findPostAnywhere("bobine_locale");
    post.comments.unshift({ id: "c_2", authorId: "u_test_nina_26", authorName: "Nina", text: "Merci", createdAt: Date.now() });
    loadReelComments(post.id);
  });
  await expect(discussion.locator(".reel-comment-item")).toHaveCount(2);
  await verifierLecteur(lecteur);
  const bascule = discussion.locator(".reel-comment-reply-count");
  const reponses = discussion.locator(".reel-comment-replies");
  await expect(reponses).toContainText("Une tarte");
  await bascule.press("Space");
  await expect(bascule).toHaveAttribute("aria-expanded", "false");
  await expect(reponses).toBeHidden();
  await bascule.click();
  await expect(bascule).toHaveAttribute("aria-expanded", "true");
  await expect(reponses).toBeVisible();
  await reponses.locator(".reel-reply-author").click();
  await discussion.locator(".reel-comment-name").first().click();
  expect(await page.evaluate(() => window.__profilsBobine)).toEqual(["u_test_lou_26", "u_test_nina_26"]);

  await discussion.getByRole("button", { name: "Répondre à Club d'avril & Cie" }).press("Enter");
  await expect(champ).toBeFocused();
  await expect(champ).toHaveValue("@Club d'avril & Cie ");
  expect(await page.evaluate(() => [window.replyingToPostId, window.replyingToCommentIdx])).toEqual(["bobine_locale", 1]);
  await discussion.locator("#reelFermerCommentairesBtn").click();
  await expect(discussion).not.toHaveClass(/\bopen\b/);
  await ouvrir.press("Enter");
  await expect(discussion).toHaveClass(/\bopen\b/);
  await expect(champ).toBeFocused();
  await discussion.getByRole("button", { name: "Répondre à Nina" }).click();
  await expect(champ).toHaveValue("@Nina ");
  expect(await page.evaluate(() => window.replyingToCommentIdx)).toBe(0);
  await verifierLecteur(lecteur);
});

test("Espace sur la vidéo ou son auteur n'avance pas aussi le lecteur", async ({ page }) => {
  await page.evaluate(() => {
    const video = { type: "video", isReel: true, authorId: "u_club", passion: "cuisine", video: "https://example.invalid/a.mp4" };
    window.buildReels = () => [
      { ...video, id: "avec", overlays: [{ type: "sondage", q: "Sortie ?", a: "Oui", b: "Non", x: 0.5, y: 0.4, scale: 1 }] },
      { ...video, id: "sans" },
    ];
    window.__gestes = [];
    window.basculerLectureBobine = zone => window.__gestes.push(zone.closest(".reel-item").dataset.postId);
    window.nextReel = () => window.__gestes.push("suivante");
    window._openReelAuthor = id => window.__gestes.push(id);
    openReels();
  });
  const item = page.locator('#reelsList [data-post-id="avec"]');
  const zone = item.locator(".reel-media-container");
  await expect(zone.locator(".st-sd-opt")).toHaveCount(2);
  await zone.press("Space");
  await item.locator(".reel-author").press("Space");
  await zone.press("Enter");
  expect(await page.evaluate(() => window.__gestes)).toEqual(["avec", "u_club", "avec"]);
  await expect(zone).not.toHaveAttribute("role", "button");
  await expect(page.locator('#reelsList [data-post-id="sans"] .reel-media-container')).toHaveAttribute("role", "button");
  await verifierLecteur(page.locator("#reelsViewer"));
});

test("les erreurs non propagées déclenchent un seul repli et respectent la fermeture", async ({ page }) => {
  const resultat = await page.evaluate(() => {
    const uuid = "11111111-2222-4333-8444-555555555555";
    const repli = "https://media.passio.invalid/private-media/posts/origine/" + uuid + "/v720";
    const video = { type: "video", isReel: true, authorId: "u_club", passion: "cuisine", video: "https://example.invalid/a.mp4" };
    const lot = [
      { ...video, id: "essai", fallback: repli },
      { ...video, id: "absent" },
      { ...video, id: "retard", fallback: "https://example.invalid/b.mp4" },
      { ...video, id: "image", type: "photo", image: "https://example.invalid/c.jpg" },
    ];
    const lectures = [];
    window.buildReels = () => lot;
    window.lancerVideoPublique = (el, volontaire) => {
      if (el.dataset.fallbackUsed) lectures.push([el.dataset.videoPublicSrc, volontaire]);
      return Promise.resolve(false);
    };
    openReels();
    const [premier, absent, tardif, photo] = document.querySelectorAll("#reelsList .reel-item");
    const v = premier.querySelector("video");
    const erreur = el => el.dispatchEvent(new Event("error"));
    v.setAttribute("src", video.video);
    v.dataset.videoPublicVolontaire = "1";
    erreur(v);
    v.setAttribute("src", video.video);
    erreur(v);
    erreur(absent.querySelector("video"));
    const img = photo.querySelector("img.reel-media");
    erreur(img);
    const retard = tardif.querySelector("video");
    retard.setAttribute("src", video.video);
    const commandes = absent.querySelectorAll("[data-video-public-play], .reel-sound-btn").length;
    const message = absent.textContent.includes("Vidéo non lisible");
    closeReels();
    erreur(retard);
    return { lectures, cible: location.origin + "/private-media/posts/essai/" + uuid + "/v720",
      commandes, message, image: img.style.visibility, tardive: !!retard.dataset.fallbackUsed };
  });
  expect(resultat.lectures).toEqual([[resultat.cible, true]]);
  expect(resultat.commandes).toBe(0);
  expect(resultat.message).toBe(true);
  expect(resultat.image).toBe("hidden");
  expect(resultat.tardive).toBe(false);
});
