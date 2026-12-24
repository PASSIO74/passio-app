// Réouverture d'un compte existant, avec les vrais scripts et un serveur local fictif.
// Le rappel différé d'emoji-misc ne doit pas recharger une seconde fois les données.
const { test, expect } = require("@playwright/test");
const { FauxServeur, ouvrirCompte } = require("./audit-2026-11-parcours-faux-serveur");
const A = "aaaaaaaa-0000-4000-8000-000000000042";

for (const [ancre, lent] of [["", false], ["#messages", false], ["", true], ["#messages", true]]) {
  test("réouverture du compte sans double initialisation " + (lent ? "restauration lente " : "") + (ancre || "du fil"), async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const serveur = new FauxServeur();
      serveur.compte(A, "alice_ouverture");
      serveur.t.posts.push({ id: "ouverture_1", author_id: A, content: "Bonjour", passion_id: "musique",
        created_at: new Date().toISOString(), is_reel: false });
      let stories = 0, lecturesEtat = 0, lecturesProfil = 0;
      let retard = false;
      if (lent) {
        const brancher = serveur.brancher.bind(serveur);
        serveur.brancher = async page => {
          await brancher(page);
          await page.route(/supabase\.co\/rest\/v1\/user_state/, async route => {
            if (!retard && route.request().method() === "GET") {
              retard = true;
              // Répondre seulement une fois le rappel secondaire arrivé
              // pendant la restauration, même sur une machine occupée.
              await page.waitForFunction(() => performance.getEntriesByName("passio:restauration-en-cours").length > 0,
                null, { timeout: 5000 }).catch(() => {});
            }
            return route.fallback();
          });
        };
      }
      const notifications = new Set();
      ctx.on("request", r => {
        if (r.method() !== "GET") return;
        const url = new URL(r.url());
        if (url.pathname === "/rest/v1/user_state") lecturesEtat++;
        if (url.pathname === "/rest/v1/profiles" && url.searchParams.get("id") === "eq." + A &&
          url.searchParams.get("select") === "username,emoji,color,avatar_url,passion_id,bio") lecturesProfil++;
        if (url.pathname === "/rest/v1/stories") stories++;
        if (url.pathname === "/rest/v1/notifications") notifications.add(url.searchParams.get("kind"));
      });
      const { page } = await ouvrirCompte(ctx, serveur, A, { nom: "alice_ouverture", query: ancre });
      expect(retard).toBe(lent);
      if (lent) expect(await page.evaluate(() => performance.getEntriesByName("passio:restauration-en-cours").length)).toBe(1);
      await page.waitForFunction(() => performance.getEntriesByName("passio:compte-repris").length === 1);
      // La reprise unique doit aussi mener au bout les travaux de fond.
      await page.waitForFunction(() => window._supaInitTerminee, null, { timeout: 30000 });
      expect(await page.evaluate(() => ({
        abonne: !!window._supaSubscribed, repos: !!window._rtRepos?.arme,
        fil: !!_feedRefreshInterval, likes: typeof startPostLikeRefresh,
      }))).toEqual({ abonne: true, repos: true, fil: true, likes: "undefined" });
      // Les deux lectures sont planifiées après le premier affichage du fil.
      await expect.poll(() => [...notifications], { timeout: 15000 }).toEqual(expect.arrayContaining(["eq.message", "neq.message"]));
      await expect(page.locator(ancre ? "#screen-messages.active" : "#screen-feed.active")).toHaveCount(1);
      await expect.poll(() => stories).toBeGreaterThan(0);
      expect(stories, "une seule initialisation lit les stories du compte").toBe(1);
      expect(lecturesEtat, "l'état déjà lu avec succès ne repart pas dans supaInit").toBe(1);
      expect(lecturesProfil, "le profil public de l'ouverture est adopté une seule fois").toBe(1);
      if (!ancre) await expect(page.locator('#feedList [data-postid="ouverture_1"]').first()).toBeVisible();
      const gardes = await page.evaluate(() => {
        const verifie = compteDejaOuvertAuDemarrage;
        const avant = verifie();
        window._finDeSessionEcoutee = false;
        const sansSession = verifie();
        window._finDeSessionEcoutee = true;
        state.tourSeen = false;
        const premiereVisite = verifie();
        state.tourSeen = true;
        localStorage.setItem("passio_uid", "autre");
        const autre = verifie();
        return [avant, sansSession, premiereVisite, autre];
      });
      if (!ancre) expect(gardes).toEqual([true, false, false, false]);
    } finally { await ctx.close(); }
  });
}

for (const cas of ["succès", "refus", "suspension"]) {
  test("réouverture, lecture anticipée du fil avant restauration, " + cas, async ({ context }) => {
    const serveur = new FauxServeur();
    serveur.compte(A, "alice_ouverture");
    const brancher = serveur.brancher.bind(serveur);
    let lectures = 0, avantRestauration;
    serveur.brancher = async page => {
      await brancher(page);
      const estTete = r => {
        const url = new URL(r.url());
        return r.method() === "GET" && url.pathname === "/rest/v1/posts" && !url.searchParams.has("author_id");
      };
      const premiere = page.waitForResponse(r => estTete(r.request()), { timeout: 5000 }).catch(() => null);
      await page.route(/supabase\.co\/rest\/v1\/posts\?/, async route => {
        if (!estTete(route.request())) return route.fallback();
        lectures++;
        if (lectures === 1 && cas === "refus") return route.fulfill({ status: 403, json: { message: "Refus" } });
        return route.fulfill({ json: [{ id: "page_" + lectures, author_id: A, content: "Bonjour",
          passion_id: "musique", created_at: new Date().toISOString(), is_reel: false }] });
      });
      await page.route(/supabase\.co\/rest\/v1\/user_state/, async route => {
        if (route.request().method() !== "GET" || avantRestauration) return route.fallback();
        const reponse = await premiere;
        if (reponse) await reponse.finished();
        avantRestauration = await page.evaluate(async cas => {
          // Laisser le SDK lire la réponse avant de simuler la reprise de l'app.
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          if (cas === "suspension") {
            const horloge = Date.now;
            Date.now = () => horloge() + 10000;
          }
          return { sequence: _feedTeteSeq, affichee: !!document.querySelector('[data-postid="page_1"]') };
        }, cas);
        avantRestauration.reponse = !!reponse;
        return route.fallback();
      });
    };
    const { page } = await ouvrirCompte(context, serveur, A, { nom: "alice_ouverture" });
    expect(avantRestauration).toEqual({ sequence: 0, affichee: false, reponse: true });
    const attendue = cas === "succès" ? 1 : 2;
    await expect(page.locator('#feedList .post[data-postid="page_' + attendue + '"]').first()).toBeVisible();
    expect(lectures).toBe(attendue);
  });
}

test("réouverture du compte, le profil est à jour dès sa première ouverture", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const serveur = new FauxServeur();
    serveur.compte(A, "alice_serveur");
    const { page } = await ouvrirCompte(ctx, serveur, A, { nom: "alice_local" });
    await expect(page.locator("#ecranLancement")).toHaveCount(0);
    await page.evaluate(() => goTo("profiles"));
    await expect(page.locator("#screen-profiles.active #mainProfileUsername")).toHaveText("alice_serveur");
    await page.evaluate(() => goTo("irl"));
    await expect(page.locator("#screen-irl.active")).toBeVisible();
  } finally { await ctx.close(); }
});

test("réouverture du compte après un échec de lecture, nouvel essai avant le fil", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const serveur = new FauxServeur();
    serveur.compte(A, "alice_ouverture");
    const brancher = serveur.brancher.bind(serveur);
    let lectures = 0, auFil = null;
    serveur.brancher = async page => {
      await brancher(page);
      await page.route(/supabase\.co\/rest\/v1\/user_state/, route => {
        if (route.request().method() === "GET" && ++lectures === 1)
          return route.fulfill({ status: 400, json: { message: "Lecture indisponible" } });
        return route.fallback();
      });
    };
    ctx.on("request", r => {
      if (auFil === null && new URL(r.url()).pathname === "/rest/v1/stories") auFil = lectures;
    });
    const { page } = await ouvrirCompte(ctx, serveur, A, { nom: "alice_ouverture" });
    await expect.poll(() => auFil).toBe(2);
    await expect(page.locator("#screen-feed.active")).toHaveCount(1);
  } finally { await ctx.close(); }
});

test("réouverture du compte, une restauration exigée entre les deux lectures ne fige pas le fil", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const serveur = new FauxServeur();
    serveur.compte(A, "alice_ouverture");
    const { page } = await ouvrirCompte(ctx, serveur, A, { nom: "alice_ouverture" });
    await page.waitForFunction(() => window._supaInitTerminee, null, { timeout: 30000 });
    const lectures = [];
    page.on("request", r => {
      const nom = new URL(r.url()).pathname.split("/").pop();
      if (r.method() === "GET" && ["user_state", "stories"].includes(nom)) lectures.push(nom);
    });
    const reprise = await page.evaluate(async () => {
      const ouverture = preparerReouverture();
      if (!ouverture) throw Error("Réouverture indisponible");
      ouverture.etatLu = true;
      _exigerRestaurationAvantEcriture(MY_UID);
      if (ouverture.reutilisable()) throw Error("Le verrou doit invalider le raccourci");
      window._supaInitTerminee = false;
      await supaInit(ouverture);
      return window._supaInitTerminee && _peutPousserEtat();
    });
    expect(reprise).toBe(true);
    expect(lectures).toEqual(["user_state", "stories"]);
  } finally { await ctx.close(); }
});

test("réouverture du compte, le profil arrivé après une bascule ne s'applique pas", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const serveur = new FauxServeur();
    serveur.compte(A, "alice_ouverture");
    const { page } = await ouvrirCompte(ctx, serveur, A, { nom: "alice_ouverture" });
    await page.waitForFunction(() => window._supaInitTerminee, null, { timeout: 30000 });
    const nom = await page.evaluate(async () => {
      const ouverture = preparerReouverture();
      if (!ouverture) throw Error("Réouverture indisponible");
      ouverture.etatLu = true;
      ouverture.profil = Promise.resolve().then(() => {
        localStorage.setItem("passio_uid", "bbbbbbbb-0000-4000-8000-000000000043");
        return { data: { username: "nom_perime" } };
      });
      await supaInit(ouverture);
      return state.user.general.username;
    });
    expect(nom).toBe("alice_ouverture");
  } finally { await ctx.close(); }
});
