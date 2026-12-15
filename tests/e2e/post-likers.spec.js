const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

// « Aimé par … » et la feuille « J'aime » (2026-12-03) : voir QUI a aimé une
// publication, comme Instagram. Aucune donnée distante : `supa.from` est remplacé
// pour `post_likes` et `profiles`, et la carte est peinte dans une scène dédiée.
const MOI = "aaaaaaaa-0000-4000-8000-000000000001";

async function preparer(page, { likers, liked = false, likes } = {}) {
  await bootOnboarded(page);
  await page.waitForFunction(() => window._supaInitTerminee === true || !window._supaReal, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(({ MOI, likers, liked, likes }) => {
    try { stopFeedRefreshLoop(); stopPostLikeRefresh(); } catch (e) {}
    MY_UID = MOI; window.MY_UID = MOI;
    state.user.blocked = ["bloque_1"];
    state.user.following = ["suivi_1"];
    state.user.likedPosts = liked ? ["vrai_1"] : [];
    state.supabasePosts = [{
      id: "vrai_1", authorId: "auteur_x", passion: "musique", mood: "all", text: "Publication réelle",
      likes: likes, liked: liked, comments: [], fromSupabase: true, createdAt: Date.now(), type: "text",
    }];
    window.__lectures = [];
    const profils = {
      suivi_1: { id: "suivi_1", username: "Julie suivie", emoji: "🎸", color: "#7c3aed" },
      autre_1: { id: "autre_1", username: "Autre <b>gras</b>", emoji: "🎨", color: "#0f766e" },
      bloque_1: { id: "bloque_1", username: "Bloqué", emoji: "🚫", color: "#000" },
    };
    for (let i = 0; i < 60; i++) profils["masse_" + String(i).padStart(2, "0")] = { id: "masse_" + String(i).padStart(2, "0"), username: "Masse " + i, emoji: "✨", color: "#8b5cf6" };
    supa.from = function (table) {
      const req = { table, filtres: {} };
      const q = {
        select: (c) => { req.cols = c; return q; },
        eq: (c, v) => { req.filtres[c] = v; return q; },
        in: (c, v) => { req.in = v; return q; },
        order: () => q,
        range: (a, b) => { req.range = [a, b]; return q; },
        limit: () => q,
        maybeSingle: () => q,
        then: (yes, no) => {
          let res = { data: [], error: null };
          if (table === "post_likes" && req.range) {
            window.__lectures.push(req.range);
            const tri = likers.slice().sort();
            res = { data: tri.slice(req.range[0], req.range[1] + 1).map(u => ({ user_id: u })), error: null };
          } else if (table === "profiles" && req.in) {
            res = { data: req.in.map(id => profils[id]).filter(Boolean), error: null };
          }
          return Promise.resolve(res).then(yes, no);
        },
      };
      return q;
    };
    const scene = document.createElement("div");
    scene.id = "likers-scene";
    scene.style.cssText = "position:fixed;inset:60px 10px auto;z-index:9000;background:white;";
    document.body.appendChild(scene);
    scene.innerHTML = state.supabasePosts.map(renderPostHTML).join("");
  }, { MOI, likers, liked, likes });
}

test("① la ligne « Aimé par N personnes » est peinte sous une publication réelle", async ({ page }) => {
  await preparer(page, { likers: ["suivi_1", "autre_1"], likes: 2 });
  const ligne = page.locator("#likers-scene .post-aime-par");
  await expect(ligne).toHaveText("Aimé par 2 personnes");
});

test("② une publication d'exemple n'a PAS de ligne (personne ne l'a aimée en base)", async ({ page }) => {
  await preparer(page, { likers: [], likes: 0 });
  const html = await page.evaluate(() => {
    const p = state.seed.posts.find(x => (x.likes || 0) > 0);
    return p ? renderPostHTML({ ...p, _source: "seed" }) : "";
  });
  expect(html).not.toBe("");
  expect(html).not.toContain("post-aime-par");
  expect(html).not.toContain("data-likers");
});

test("③ la ligne suit le j'aime : « Aimé par toi et 2 autres », puis zéro → masquée", async ({ page }) => {
  await preparer(page, { likers: ["suivi_1", "autre_1"], likes: 2 });
  await page.evaluate(() => _paintPostLike("vrai_1", true, 3, null, false));
  await expect(page.locator("#likers-scene .post-aime-par")).toHaveText("Aimé par toi et 2 autres");
  await page.evaluate(() => _paintPostLike("vrai_1", true, 1, null, false));
  await expect(page.locator("#likers-scene .post-aime-par")).toHaveText("Aimé par toi");
  await page.evaluate(() => _paintPostLike("vrai_1", false, 0, null, false));
  await expect(page.locator("#likers-scene .post-aime-par")).toHaveCount(0);
  // Le conteneur reste : c'est lui que le prochain j'aime remplit.
  await expect(page.locator('#likers-scene [data-likers="vrai_1"]')).toHaveCount(1);
});

test("④ toucher la ligne ouvre « J'aime » : moi d'abord, puis suivis, bloqués exclus, nom échappé", async ({ page }) => {
  await preparer(page, { likers: ["autre_1", "bloque_1", "suivi_1", MOI], liked: true, likes: 4 });
  await page.locator("#likers-scene .post-aime-par").click();
  const lignes = page.locator("#likersListe .likers-ligne .story-feuille-nom");
  await expect(lignes).toHaveCount(3);
  const noms = await lignes.allTextContents();
  expect(noms[1]).toBe("Julie suivie");
  expect(noms[2]).toBe("Autre <b>gras</b>"); // texte brut, jamais interprété
  await expect(page.locator("#likersListe b")).toHaveCount(0);
  expect(noms).not.toContain("Bloqué");
  // Pas de bouton Suivre sur ma propre ligne ; un sur chacune des deux autres.
  await expect(page.locator("#likersListe .likers-suivre")).toHaveCount(2);
  const premiere = page.locator("#likersListe .likers-ligne").first();
  await expect(premiere.locator(".likers-suivre")).toHaveCount(0);
});

test("⑤ le bouton Suivre de la feuille passe par toggleFollowUser, avec le bon compte", async ({ page }) => {
  await preparer(page, { likers: ["autre_1"], likes: 1 });
  await page.evaluate(() => { window.__suivis = []; window.toggleFollowUser = (uid, nom) => { window.__suivis.push([uid, nom]); }; });
  await page.locator("#likers-scene .post-aime-par").click();
  await expect(page.locator("#likersListe .likers-suivre")).toHaveCount(1);
  await expect(page.locator("#likersListe .story-feuille-nom")).toHaveText("Autre <b>gras</b>");
  await page.locator("#likersListe .likers-suivre").click();
  expect(await page.evaluate(() => window.__suivis)).toEqual([["autre_1", "Autre <b>gras</b>"]]);
});

test("⑥ la liste se lit par pages de 50 : « Voir plus » charge la suite", async ({ page }) => {
  const masse = Array.from({ length: 60 }, (_, i) => "masse_" + String(i).padStart(2, "0"));
  await preparer(page, { likers: masse, likes: 60 });
  await page.locator("#likers-scene .post-aime-par").click();
  await expect(page.locator("#likersListe .likers-ligne")).toHaveCount(50);
  await expect(page.locator("#likersPlus")).toBeVisible();
  await page.locator("#likersPlus").click();
  await expect(page.locator("#likersListe .likers-ligne")).toHaveCount(60);
  await expect(page.locator("#likersPlus")).toBeHidden();
  expect(await page.evaluate(() => window.__lectures)).toEqual([[0, 50], [50, 100]]);
});

test("⑦ une lecture en échec le DIT, jamais une liste vide muette", async ({ page }) => {
  await preparer(page, { likers: ["autre_1"], likes: 1 });
  await page.evaluate(() => {
    const avant = supa.from;
    supa.from = (t) => {
      if (t !== "post_likes") return avant(t);
      const q = { select: () => q, eq: () => q, order: () => q, range: () => q,
        then: (y, n) => Promise.resolve({ data: null, error: { message: "panne" } }).then(y, n) };
      return q;
    };
  });
  await page.locator("#likers-scene .post-aime-par").click();
  await expect(page.locator("#likersListe")).toContainText("Impossible de charger les j'aime");
});

test("⑧ un nom de la feuille ouvre le profil et ferme la feuille", async ({ page }) => {
  await preparer(page, { likers: ["autre_1"], likes: 1 });
  await page.evaluate(() => { window.__profils = []; window.openUserProfile = (id) => { window.__profils.push(id); }; });
  await page.locator("#likers-scene .post-aime-par").click();
  await page.locator("#likersListe .story-feuille-nom").click();
  expect(await page.evaluate(() => window.__profils)).toEqual(["autre_1"]);
  // `closeModal` masque le fond sans vider son contenu : on mesure la VISIBILITÉ.
  await expect(page.locator("#likersListe")).toBeHidden();
});

test("⑨ la ligne est DISCRÈTE (10 px) mais garde une cible tactile de 44 px", async ({ page }) => {
  await preparer(page, { likers: ["autre_1"], likes: 3 });
  // `.post` est en `content-visibility: auto` : son contenu n'est peint (donc
  // touchable) qu'à la frame suivante. Un vrai doigt arrive après ; le test aussi.
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const m = await page.evaluate(() => {
    const b = document.querySelector("#likers-scene .post-aime-par");
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    const x = r.left + 10;
    // La cible se mesure par elementFromPoint, jamais par le style du ::after.
    const touche = (y) => { const el = document.elementFromPoint(x, y); return !!el && (el === b || b.contains(el)); };
    // Au-dessus : la barre d'actions (cœur) doit garder ses touchers.
    const coeur = document.querySelector('#likers-scene [data-action="like"]').getBoundingClientRect();
    const auCoeur = document.elementFromPoint(coeur.left + coeur.width / 2, coeur.bottom - 2);
    return { taille: parseFloat(cs.fontSize), bas: touche(r.bottom + 12), hauteur: r.height,
      coeurLibre: !!auCoeur && !b.contains(auCoeur) && auCoeur !== b };
  });
  expect(m.taille).toBeLessThanOrEqual(10);
  expect(m.hauteur + 16).toBeGreaterThanOrEqual(40);
  expect(m.bas).toBe(true);
  expect(m.coeurLibre).toBe(true);
});

test("⑩ chaque ligne montre la PHOTO DE PROFIL de la personne, la mienne comprise (2026-12-15)", async ({ page }) => {
  await preparer(page, { likers: ["aaaaaaaa-0000-4000-8000-000000000001", "autre_1"], liked: true, likes: 2 });
  await page.evaluate(() => {
    state.user.general = state.user.general || {};
    state.user.general.avatarPhoto = "https://exemple.supabase.co/storage/v1/object/public/content/avatars/moi.jpg";
    const avant = supa.from;
    supa.from = function (table) {
      const q = avant(table);
      if (table !== "profiles") return q;
      const then = q.then;
      q.then = (yes, no) => then.call(q, (r) => yes({ data: (r.data || []).map(p => p.id === "autre_1" ? { ...p, avatar_url: "https://exemple.supabase.co/storage/v1/object/public/content/avatars/autre.jpg" } : p), error: null }), no);
      return q;
    };
  });
  await page.locator("#likers-scene .post-aime-par").click();
  const lignes = page.locator("#likersListe .likers-ligne");
  await expect(lignes).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll("#likersListe .likers-ligne .story-feuille-avatar")]
    .map(a => ({ photo: /url\(/.test(a.style.background), emoji: a.textContent })))).toEqual([
    { photo: true, emoji: "" },
    { photo: true, emoji: "" },
  ]);
});
