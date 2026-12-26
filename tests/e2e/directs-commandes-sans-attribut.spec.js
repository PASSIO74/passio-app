// Directs vidéo — bulles du rail et commandes de l'overlay SANS script dans le
// balisage (CSP, sous-lot directs de #1540).
//
// Les bulles « 🔴 LIVE » portaient `onclick="joinVideoLive('…')"` et un
// `onerror` sur leur image ; l'overlay du direct portait dix `onclick`/`onkeydown`.
// Ils sont remplacés par des écouteurs posés au rendu. Ce que la suite garantit,
// sur directs SIMULÉS (aucun service, aucun média réel ; la relecture réseau de
// l'annuaire est neutralisée pour ne pas vider la fixture) : aucun attribut
// `on*` ; après DEUX rendus, un geste = un effet (clic, Entrée, chaque
// commande), avec les bons arguments ; les nœuds sont conservés quand rien ne
// change ; un identifiant qui change SEUL (ou un ordre) est bien suivi.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const SPECIAL = `vl'x"y&<b>\\u`;

async function preparerDirects(page, lives) {
  await page.evaluate((lives) => {
    window.__joins = [];
    window.joinVideoLive = (id) => { window.__joins.push(id); };
    window.__fixtureLives = lives;
    // Le filet et les retours au premier plan relisent l'annuaire : sans
    // réseau il reviendrait vide et effacerait les bulles de la fixture.
    window.supaLoadVideoLives = async () => window.__fixtureLives.slice();
    window.supaRefreshVideoLives = async () => false;
    window._videoLives = lives.slice();
    const row = document.getElementById("storiesRowFeed");
    if (row) row._lastHtml = null;
    renderStories();
  }, lives);
}

function changerDirects(page, lives) {
  return page.evaluate((lives) => {
    window.__fixtureLives = lives;
    window._videoLives = lives.slice();
    renderStories();
  }, lives);
}

const joins = (page) => page.evaluate(() => window.__joins.splice(0));
const live = (id, nom, extra) => Object.assign({ id, author_id: "auteur_" + nom, author_name: nom + " Test", author_emoji: "🎸", author_photo: "", title: "" }, extra || {});

test.describe("Directs vidéo — commandes sans attribut de script", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("https://exemple.invalid/**", (route) => route.abort());
  });

  test("bulles : aucun attribut on*, un effet par geste après deux rendus, nœuds conservés", async ({ page }) => {
    await bootOnboarded(page);
    await preparerDirects(page, [live(SPECIAL, "Nina"), live("vl_b", "Omar")]);
    await page.evaluate(() => renderStories()); // second rendu, identique

    const etat = await page.evaluate(() => {
      const bulles = [...document.querySelectorAll("#storiesRowFeed [data-vlive-chip]")];
      bulles[0].__marque = 1;
      const tous = bulles.flatMap((b) => [b, ...b.querySelectorAll("*")]);
      return {
        n: bulles.length,
        scripts: tous.flatMap((e) => e.getAttributeNames()).filter((a) => /^on/i.test(a)),
        injectes: document.querySelectorAll("#storiesRowFeed b").length,
      };
    });
    expect(etat).toEqual({ n: 2, scripts: [], injectes: 0 });

    await page.evaluate(() => renderStories()); // rail inchangé : mêmes nœuds
    expect(await page.evaluate(() => document.querySelector("#storiesRowFeed [data-vlive-chip]").__marque)).toBe(1);

    const nina = page.locator("#storiesRowFeed [data-vlive-chip]").filter({ hasText: "Nina" });
    await nina.click();
    expect(await joins(page)).toEqual([SPECIAL]);
    await nina.focus();
    await page.keyboard.press("Enter");
    expect(await joins(page)).toEqual([SPECIAL]);
    await page.locator("#storiesRowFeed [data-vlive-chip]").filter({ hasText: "Omar" }).click();
    expect(await joins(page)).toEqual(["vl_b"]);
  });

  test("bulles : identifiant changé seul, puis ordre inversé — le bon direct est rejoint", async ({ page }) => {
    await bootOnboarded(page);
    await preparerDirects(page, [live("vl_a", "Nina"), live("vl_b", "Omar")]);
    await page.evaluate(() => renderStories());

    await changerDirects(page, [live("vl_a2", "Nina"), live("vl_b", "Omar")]);
    const nina = page.locator("#storiesRowFeed [data-vlive-chip]").filter({ hasText: "Nina" });
    await nina.click();
    expect(await joins(page)).toEqual(["vl_a2"]);

    await changerDirects(page, [live("vl_b", "Omar"), live("vl_a2", "Nina")]);
    await nina.click();
    await page.locator("#storiesRowFeed [data-vlive-chip]").filter({ hasText: "Omar" }).click();
    expect(await joins(page)).toEqual(["vl_a2", "vl_b"]);
  });

  test("bulles : une photo en échec est masquée", async ({ page }) => {
    await bootOnboarded(page);
    await preparerDirects(page, [live("vl_img", "Lea", { author_photo: "https://exemple.invalid/absente.png" })]);
    const img = page.locator("#storiesRowFeed [data-vlive-chip] img");
    await expect(img).toHaveCount(1);
    await expect.poll(() => img.evaluate((e) => e.style.display)).toBe("none");
  });

  async function doublures(page) {
    await page.evaluate(() => {
      window.__cmd = [];
      const note = (nom) => function () { window.__cmd.push([nom, arguments.length, arguments[0] && arguments[0].id ? arguments[0].id : null]); };
      for (const nom of ["_vliveToggleFollow", "_vliveShare", "endVideoLive", "leaveVideoLive", "toggleVlivePause", "_vliveUnmute", "_vliveSendChat", "toggleVliveMic", "flipVliveCamera"]) window[nom] = note(nom);
      window.__overlayClics = 0;
      if (!window.__docEcoute) {
        window.__docEcoute = true;
        document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("#vliveOverlay")) window.__overlayClics++; });
      }
    });
  }
  const cmd = (page) => page.evaluate(() => window.__cmd.splice(0));
  const geste = (page, sel) => page.locator("#vliveOverlay " + sel).dispatchEvent("click");

  test("overlay hôte : un effet par commande après deux rendus, arguments et propagation préservés", async ({ page }) => {
    await bootOnboarded(page);
    await doublures(page);
    await page.evaluate(() => { _vliveRenderUI("host", { title: "Banc" }); _vliveRenderUI("host", { title: "Banc" }); });

    const scripts = await page.evaluate(() => [...document.querySelectorAll("#vliveOverlay, #vliveOverlay *")].flatMap((e) => e.getAttributeNames()).filter((a) => /^on/i.test(a)));
    expect(scripts).toEqual([]);
    await expect(page.locator("#vliveFollowBtn")).toHaveCount(0); // l'hôte ne se suit pas

    await geste(page, "#vlivePauseBtn");
    expect(await cmd(page)).toEqual([["toggleVlivePause", 1, "vlivePauseBtn"]]);
    await geste(page, ".vlive-resume-btn");
    expect(await cmd(page)).toEqual([["toggleVlivePause", 0, null]]);
    await geste(page, "#vliveMicBtn");
    expect(await cmd(page)).toEqual([["toggleVliveMic", 1, "vliveMicBtn"]]);
    await geste(page, '[aria-label="Changer de caméra"]');
    expect(await cmd(page)).toEqual([["flipVliveCamera", 0, null]]);
    await geste(page, '[aria-label="Partager le live"]');
    expect(await cmd(page)).toEqual([["_vliveShare", 0, null]]);
    await geste(page, "#vliveUnmuteBtn");
    expect(await cmd(page)).toEqual([["_vliveUnmute", 0, null]]);
    await geste(page, '[aria-label="Envoyer"]');
    expect(await cmd(page)).toEqual([["_vliveSendChat", 0, null]]);
    await page.locator("#vliveChatInput").press("Enter");
    expect(await cmd(page)).toEqual([["_vliveSendChat", 0, null]]);
    await page.locator("#vliveChatInput").press("a");
    expect(await cmd(page)).toEqual([]);
    await geste(page, ".vlive-close");
    expect(await cmd(page)).toEqual([["endVideoLive", 0, null]]);
    expect(await page.evaluate(() => window.__overlayClics)).toBe(8); // chaque clic (8 gestes) remonte, comme avant
  });

  test("overlay spectateur : suivre et quitter (pas terminer), un effet chacun", async ({ page }) => {
    await bootOnboarded(page);
    await doublures(page);
    await page.evaluate(() => {
      const row = { id: "vl_x", author_id: "auteur_spectacle", author_name: "Hôte Test", title: "Banc" };
      _vliveRenderUI("viewer", row); _vliveRenderUI("viewer", row);
    });
    await expect(page.locator("#vlivePauseBtn")).toHaveCount(0);
    await expect(page.locator(".vlive-resume-btn")).toHaveCount(0);
    await geste(page, "#vliveFollowBtn");
    expect(await cmd(page)).toEqual([["_vliveToggleFollow", 0, null]]);
    await geste(page, ".vlive-close");
    expect(await cmd(page)).toEqual([["leaveVideoLive", 0, null]]);
  });
});
