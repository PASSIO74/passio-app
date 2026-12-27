// ============================================================================
// PAGES PRO (2026-12-17) — js/pages-pro.js
// ----------------------------------------------------------------------------
// Demande de Benjamin : « les vrais noms sont obligatoires… comment gérer les
// pages pro ? Des clubs ne parlent pas en nom propre. Mettre le nom des pros /
// clubs en principal et les nom et prénom dessous. Je ne veux pas pénaliser les pros. »
//
//  ① une publication attribuée à une page : la carte montre le NOM DE LA PAGE en
//     principal, « Club · via Marc D. » dessous, l'emoji de la page en avatar
//  ② toucher le nom ouvre la page : nom, type, @identifiant (pas le profil de Marc)
//  ③ une publication sans page reste celle de la personne, intacte
//  ④ le Studio : « Publier en tant que » n'apparaît que pour qui gère une page ;
//     choisir la page attache `pageId` au post, « Moi » n'attache rien
//  ⑤ une page qui n'est PAS la mienne ne peut pas être choisie (valeur forcée)
//  ⑥ la coupure `passio_pages_pro="0"` rend la carte de la personne
//  ⑦ « Prénom Nom » → « Prénom N. » ; un nom d'un mot reste entier
//  ⑧ une carte d'EXEMPLE ne déclenche aucune lecture de `publications_pages`
// ============================================================================
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MARC = "22222222-2222-4222-8222-222222222222";
const PAGE = { id: "pg_club1", handle: "fcannecyveterans", nom: "FC Annecy Vétérans", type: "club",
  categorie: "Football", bio: "Le foot entre copains.", emoji: "⚽", couleur: "#16a34a", verification: "non_verifiee" };
const AUTRE = { id: "pg_autre", handle: "boulangeriedupont", nom: "Boulangerie Dupont", type: "entreprise",
  categorie: null, bio: null, emoji: "🥖", couleur: "#b45309", verification: "verifiee" };

const POST = (id, extra) => Object.assign({
  id, authorId: MARC, authorName: "Marc Dupont", passion: "cuisine", type: "text", text: "Match samedi à 10 h !",
  mood: "all", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase", fromSupabase: true,
}, extra || {});

// Aucune lecture des tables des pages ne sort du banc.
// `lignesPages` : ce que la base rendrait pour `pages` (la fiche ouverte).
async function isolerPages(page, compteur, lignesPages) {
  await page.route(/\/rest\/v1\/(publications_pages|page_membres|pages)(\?|$)/, (route) => {
    if (compteur) compteur.n++;
    const table = new URL(route.request().url()).pathname.split("/").pop();
    const lignes = table === "pages" && lignesPages ? lignesPages : [];
    const unique = /vnd\.pgrst\.object/.test(route.request().headers()["accept"] || "");
    if (unique) {
      if (!lignes.length) return route.fulfill({ status: 406, contentType: "application/json", body: JSON.stringify({ code: "PGRST116", message: "0 rows" }) });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lignes[0]) });
    }
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lignes) });
  });
}

async function rendre(page, posts) {
  await page.evaluate((posts) => {
    let box = document.getElementById("__pp");
    if (box) box.remove();
    box = document.createElement("div");
    box.id = "__pp";
    box.innerHTML = posts.map((p) => renderPostHTML(p)).join("");
    _lierCartesFil(box);
    document.body.prepend(box);
  }, posts);
}

test.describe("Pages pro", () => {
  test("① ② ③ la carte d'une publication de page : la page en principal, la personne dessous", async ({ page }) => {
    await isolerPages(page, null, [PAGE]);
    await bootOnboarded(page);
    await page.evaluate(([pg]) => { PassioPages._retenir(pg, ["p_page1"]); }, [PAGE]);
    await page.evaluate(([a, b]) => { state.supabasePosts = (state.supabasePosts || []).concat([a, b]); }, [POST("p_page1"), POST("p_perso1")]);
    await rendre(page, [POST("p_page1"), POST("p_perso1")]);

    const carte = page.locator('#__pp .post[data-postid="p_page1"]');
    await expect(carte).toHaveAttribute("data-page", PAGE.id);
    await expect(carte.locator(".post-author-name")).toHaveText("FC Annecy Vétérans");
    await expect(carte.locator(".post-page-via")).toHaveText("Club · via Marc D.");
    await expect(carte.locator(".post-header .avatar")).toHaveText("⚽");

    // ③ la publication personnelle ne bouge pas
    const perso = page.locator('#__pp .post[data-postid="p_perso1"]');
    await expect(perso.locator(".post-author-name")).toHaveText("Marc Dupont");
    await expect(perso.locator(".post-page-via")).toHaveCount(0);
    await expect(perso).not.toHaveAttribute("data-page", /.+/);

    // ② toucher le nom ouvre la PAGE, pas le profil de Marc
    await carte.locator(".post-author").click();
    const fiche = page.locator("#modalBackdrop.active .page-pro");
    await expect(fiche.locator(".page-pro-nom")).toHaveText("FC Annecy Vétérans");
    await expect(fiche.locator(".page-pro-type")).toHaveText("Club · @fcannecyveterans · Football");
    await expect(fiche.locator(".page-pro-bio")).toHaveText("Le foot entre copains.");
  });

  test("④ ⑤ Studio : « Publier en tant que » pour qui gère une page, et seulement ses pages", async ({ page }) => {
    await isolerPages(page);
    await bootOnboarded(page);
    await page.evaluate(() => goTo("studio"));
    await expect(page.locator("#postText")).toBeVisible();
    // Sans page : le champ reste caché.
    await page.evaluate(() => PassioPages.peindreStudio());
    await expect(page.locator("#fieldPublierEnTantQue")).toBeHidden();

    await page.evaluate(([pg]) => { PassioPages._retenir(pg, [], "proprietaire"); PassioPages.peindreStudio(); }, [PAGE]);
    const champ = page.locator("#fieldPublierEnTantQue");
    await expect(champ).toBeVisible();
    await expect(page.locator("#postPublierEnTantQue option")).toHaveCount(2);
    await expect(page.locator("#postPublierEnTantQue option").nth(1)).toHaveText("⚽ FC Annecy Vétérans");

    // « Moi » : rien n'est attaché.
    const sansPage = await page.evaluate(() => { const p = { id: "x_moi" }; PassioPages.preparerPublication(p); return p.pageId || null; });
    expect(sansPage).toBeNull();
    // La page choisie : attachée.
    await page.locator("#postPublierEnTantQue").selectOption(PAGE.id);
    const avecPage = await page.evaluate(() => { const p = { id: "x_page" }; PassioPages.preparerPublication(p); return p.pageId || null; });
    expect(avecPage).toBe(PAGE.id);
    // ⑤ une page qui n'est pas la mienne, forcée dans le select : refusée.
    const forcee = await page.evaluate(([autre]) => {
      PassioPages._retenir(autre, []);
      const sel = document.getElementById("postPublierEnTantQue");
      const o = document.createElement("option"); o.value = autre.id; sel.appendChild(o); sel.value = autre.id;
      const p = { id: "x_force" }; PassioPages.preparerPublication(p); return p.pageId || null;
    }, [AUTRE]);
    expect(forcee).toBeNull();
    // Une bobine ne part jamais « en tant que » page.
    const bobine = await page.evaluate(([pg]) => {
      document.getElementById("postPublierEnTantQue").value = pg.id;
      const p = { id: "x_bob", isReel: true }; PassioPages.preparerPublication(p); return p.pageId || null;
    }, [PAGE]);
    expect(bobine).toBeNull();
  });

  test("⑥ coupure : la carte reste celle de la personne", async ({ page }) => {
    await isolerPages(page);
    await page.addInitScript(() => { try { localStorage.setItem("passio_pages_pro", "0"); } catch (e) {} });
    await bootOnboarded(page);
    await page.evaluate(([pg]) => PassioPages._retenir(pg, ["p_page2"]), [PAGE]);
    await rendre(page, [POST("p_page2")]);
    const carte = page.locator('#__pp .post[data-postid="p_page2"]');
    await page.waitForTimeout(150);
    await expect(carte.locator(".post-author-name")).toHaveText("Marc Dupont");
    await expect(carte.locator(".post-page-via")).toHaveCount(0);
  });

  test("⑦ ⑧ nom court, et aucune lecture pour une carte d'exemple", async ({ page }) => {
    const compteur = { n: 0 };
    await isolerPages(page, compteur);
    await bootOnboarded(page);
    const noms = await page.evaluate(() => [
      PassioPages.nomCourt("Benjamin Ladame"), PassioPages.nomCourt("Jean-Pierre de La Tour"),
      PassioPages.nomCourt("Cher"), PassioPages.nomCourt("Membre en vérification"),
    ]);
    expect(noms).toEqual(["Benjamin L.", "Jean-Pierre T.", "Cher", "Membre en vérification"]);
    await rendre(page, [POST("p_exemple_inconnu", { _source: "seed", fromSupabase: false })]);
    await page.waitForTimeout(300);
    expect(compteur.n).toBe(0);
  });
});
