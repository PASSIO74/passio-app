// Blocage d'un compte — les STORIES y échappaient.
//
// ⚠️ LE DÉFAUT, mesuré le 2026-08-30. `isBlocked()` (app-02) porte en commentaire :
// « Centralisé pour filtrer feed, commentaires, STORIES, conversations et
// notifications. » Le filtre est effectivement appliqué à dix-sept endroits du
// dépôt — commentaires, conversations, notifications, lives, événements,
// bobines, publications du fil. Mais `buildStoryGroups()` (app-08) lit
// `state.seed.stories` EN ENTIER et n'appelle jamais `isBlocked()`.
//
// Or `buildStoryGroups()` est la source UNIQUE du rail de stories ET du
// visionneur : bloquer quelqu'un laissait sa bulle en tête du fil, et son
// contenu s'ouvrait en plein écran. La garantie était écrite, pas tenue.
//
// ⚠️ Second défaut, dans le même geste. `openStoryGroup(authorId)` fait
// `if (gi < 0) gi = 0;` : un auteur introuvable ouvre le groupe n° 0, c'est-à-dire
// les stories de QUELQU'UN D'AUTRE. Filtrer sans corriger ça aurait remplacé une
// fuite par un mensonge — exactement le piège déjà payé sur `#reel=<id>`, où
// `openReels()` montrait la première bobine de la liste quand l'id était absent.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const BLOQUE = "u_lea";   // porte la story « s1 » du contenu de démonstration

async function bloquer(page, id) {
  await page.evaluate((uid) => {
    state.user.blocked = [uid];
    saveState();
    renderStories();
  }, id);
}

const groupes = (page) => page.evaluate(() =>
  buildStoryGroups().map((g) => String(g.authorId)));

const viewerOuvert = (page) => page.evaluate(() => {
  const v = document.getElementById("storyViewer");
  return !!(v && v.classList.contains("active"));
});

test.describe("Stories et blocage", () => {
  test("le fil déjà ouvert reçoit la story d'une homonyme et ouvre le bon compte", async ({ page }) => {
    await bootOnboarded(page);
    const lectures = await page.evaluate(async () => {
      const premiere = { id: "story-a", authorId: "compte-a", authorName: "Léa", fromSupabase: true };
      const nouvelle = { id: "story-b", authorId: "compte-b", authorName: "Léa", fromSupabase: true };
      state.seed.stories = [premiere];
      renderStories();
      let lectures = 0;
      supaLoadStories = async () => { lectures++; return [nouvelle, premiere]; };
      supaLoadPosts = async () => [];
      startFeedRefreshLoop();
      await _feedRefreshTour();
      return lectures;
    });
    expect(lectures).toBe(1);
    const bulles = page.locator("#storiesRowFeed .story-label").filter({ hasText: /^Léa$/ });
    await expect(bulles).toHaveCount(2);
    await bulles.first().click();
    await expect(page.locator("#storyViewer")).toHaveClass(/active/);
    expect(await page.evaluate(() => storyGroups[storyGroupIdx].stories[0].id)).toBe("story-b");
  });

  test("une story arrivée après le premier rendu apparaît sans interaction", async ({ page }) => {
    await bootOnboarded(page);
    const rail = page.locator("#storiesRowFeed").getByText("Alice969", { exact: true });
    await expect(rail).toHaveCount(0);
    await page.evaluate(async () => {
      const lire = supaLoadStories;
      try {
        supaLoadStories = async () => [{
          id: "story-retardee", authorId: "auteur-retarde", authorName: "Alice969", createdAt: Date.now()
        }];
        await rafraichirBandeauStories();
      } finally { supaLoadStories = lire; }
    });
    await expect(rail).toHaveCount(1);
  });

  test("une réponse ancienne ne rétablit pas une story retirée et préserve mon envoi", async ({ page }) => {
    await bootOnboarded(page);
    const ids = await page.evaluate(async () => {
      const retiree = { id: "retiree", authorId: "autre", fromSupabase: true };
      state.seed.stories = [retiree];
      let terminer;
      supaLoadStories = () => new Promise(resolve => { terminer = resolve; });
      const ancienne = rafraichirBandeauStories();
      state.seed.stories.unshift({ id: "envoi", authorId: _myStoryAuthorId(), createdAt: Date.now() });
      supaLoadStories = async () => [];
      await rafraichirBandeauStories();
      terminer([retiree]);
      await ancienne;
      return state.seed.stories.map(s => s.id);
    });
    expect(ids).toEqual(["envoi"]);
  });

  test("un compte bloqué disparaît des groupes de stories", async ({ page }) => {
    await bootOnboarded(page);
    // Anti-creux : il doit y ÊTRE avant, sinon le test ne prouve rien.
    expect(await groupes(page)).toContain(BLOQUE);

    await bloquer(page, BLOQUE);
    expect(await groupes(page)).not.toContain(BLOQUE);
  });

  test("sa bulle quitte le rail du fil", async ({ page }) => {
    await bootOnboarded(page);
    const bulle = page.locator(`#storiesRowFeed .story-item[data-story-author="${BLOQUE}"]`);
    await expect(bulle).toHaveCount(1);

    await bloquer(page, BLOQUE);
    await expect(bulle).toHaveCount(0);
  });

  test("ouvrir ses stories n'ouvre RIEN — et surtout pas celles de quelqu'un d'autre", async ({ page }) => {
    await bootOnboarded(page);
    await bloquer(page, BLOQUE);

    await page.evaluate((uid) => { openStoryGroup(uid); }, BLOQUE);
    await page.waitForTimeout(800);

    // Le point qui compte : pas de repli sur le groupe n° 0.
    expect(await viewerOuvert(page), "le visionneur ne doit pas s'ouvrir").toBe(false);
  });

  // Garde anti-creux : la mécanique normale doit rester entière. Sans ce test,
  // un correctif qui casserait toutes les stories passerait pour une réussite.
  test("sans blocage, la bulle est là et le visionneur s'ouvre sur le bon auteur", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate((uid) => { openStoryGroup(uid); }, BLOQUE);
    await page.waitForTimeout(800);

    expect(await viewerOuvert(page)).toBe(true);
    expect(await page.evaluate(() => String(storyGroups[storyGroupIdx].authorId))).toBe(BLOQUE);
  });
});

// Toute story ordinaire quitte le rail et le lecteur à 24 h, même si le réseau
// tombe et que le maintien suspend l'avancement. La une a son propre parcours.
test("Story expirée hors ligne : fin de la pause et refus de la relecture", async ({ page, context }) => {
  await bootOnboarded(page);
  await context.setOffline(true);
  try {
    const debut = await page.evaluate(() => {
      const auteur = "u_horloge";
      const proche = { id: "limite", authorId: auteur, text: "Repère de pause", createdAt: Date.now() - 86400000 + 1500 };
      state.seed.stories = [proche, { id: "locale", authorId: "u_locale", text: "Sans horodatage" }];
      renderStories();
      openStoryGroup(auteur);
      window._storyEnPause = true;
      return document.getElementById("storyViewer").classList.contains("active")
        && document.getElementById("storyContent").textContent.includes(proche.text)
        && !!document.querySelector('[data-story-author="u_horloge"]');
    });
    expect(debut).toBe(true);
    await expect.poll(() => viewerOuvert(page), { timeout: 5000 }).toBe(false);
    expect(await page.locator('[data-story-author="u_horloge"]').count()).toBe(0);
    await expect(page.locator("#storyContent")).toBeEmpty();
    await page.evaluate(() => openStoryGroup("u_horloge"));
    expect(await viewerOuvert(page)).toBe(false);
    await page.evaluate(() => openStoryGroup("u_locale"));
    expect(await viewerOuvert(page)).toBe(true);
    await expect(page.locator("#storyContent")).toContainText("Sans horodatage");
  } finally { await context.setOffline(false); }
});

test("Retour de veille · retirer la story avant le prochain tour du minuteur", async ({ page }) => {
  await bootOnboarded(page);
  const constat = await page.evaluate(() => {
    const origine = Date.now, maintenant = origine();
    const s = { id: "reveil", authorId: "u_reveil", text: "Avant la veille", createdAt: maintenant - 86400000 + 10000 };
    const t = { ...s, id: "bulle", authorId: "u_bulle" };
    state.seed.stories = [s, t];
    renderStories();
    openStoryGroup(s.authorId);
    window._storyEnPause = true;
    const actif = () => document.getElementById("storyViewer").classList.contains("active");
    const bulle = () => !!document.querySelector('[data-story-author="u_bulle"]');
    const avant = actif() && bulle();
    const oublis = [], oublier = passioMediaProteges.oublierImagesStory;
    passioMediaProteges.oublierImagesStory = (id, rail) => { if (rail) oublis.push(id); oublier(id, rail); };
    try {
      // Même tâche JS, aucun intervalle ne peut masquer un défaut au réveil.
      Date.now = () => maintenant + 20000;
      document.dispatchEvent(new Event("visibilitychange"));
      return { avant, actif: actif(), bulle: bulle(), retiree: oublis.includes(t.id) };
    } finally { Date.now = origine; passioMediaProteges.oublierImagesStory = oublier; }
  });
  expect(constat).toEqual({avant:true, actif:false, bulle:false, retiree:true});
});

test("Story ancienne : le lecteur refuse un groupe périmé, la une reste lisible", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    const s = { id: "avant-hier", authorId: "u_horloge", text: "Conservée à la une", createdAt: Date.now() - 2 * 86400000 };
    state.seed.stories = [s];
    // Groupe calculé avant une mise en veille, rouvert après l'échéance.
    storyGroups = [{ authorId: s.authorId, stories: [s] }];
    openStoryViewerAt(0, 0);
  });
  expect(await viewerOuvert(page)).toBe(false);
  await page.evaluate(async () => {
    window.chargerStoriesUne = async () => [{ titre: "Souvenirs", stories: state.seed.stories.slice() }];
    await ouvrirStoriesUne("u_horloge", "Souvenirs");
    window._storyEnPause = true;
  });
  // Laisser passer plusieurs tours du minuteur du lecteur.
  await page.waitForTimeout(300);
  expect(await viewerOuvert(page)).toBe(true);
  await expect(page.locator("#storyContent")).toContainText("Conservée à la une");
});

test("Appareil partagé hors ligne · une session terminée retire la story, le plein écran et la réponse tardive", async ({ page, context }) => {
  await bootOnboarded(page);
  await context.setOffline(true);
  try {
    const resultat = await page.evaluate(async () => {
      const a = "00000000-0000-4000-8000-000000000001";
      MY_UID = a;
      const s = { id: "partage", authorId: "u_lecteur", text: "Contenu du premier compte", createdAt: Date.now() };
      state.seed.stories = [s];
      renderStories();
      openStoryGroup(s.authorId);
      window._storyEnPause = true;
      const actif = () => document.querySelector("#storyViewer").classList.contains("active");
      const texte = () => document.getElementById("storyContent").textContent;
      const avant = actif() && texte().includes(s.text);
      openFullImg("data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==");
      const pleinEcran = !!document.getElementById("fullImgViewer");
      let finir;
      window.chargerStoriesUne = () => new Promise(resolve => { finir = resolve; });
      const lecture = ouvrirStoriesUne(a, "Archives");
      passioMediaProteges.authChanged(null, "SIGNED_OUT");
      const retire = !actif() && !texte() && !document.getElementById("fullImgViewer");
      MY_UID = "00000000-0000-4000-8000-000000000002";
      finir([{ titre: "Archives", stories: [s] }]);
      await lecture;
      return { avant, pleinEcran, retire, ouvert: actif(), reste: texte(), groupes: storyGroups.length, rail: buildStoryGroups().length };
    });
    expect(resultat).toEqual({ avant: true, pleinEcran: true, retire: true, ouvert: false, reste: "", groupes: 0, rail: 0 });
  } finally { await context.setOffline(false); }
});
