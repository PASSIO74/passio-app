// Actions du fil sans score de popularité.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("① les deux actions ont un nom, une icône et une cible clavier", async ({ page }) => {
  await bootOnboarded(page);
  const ligne = page.locator("#feedList .post-echange").first();
  for (const label of ["Répondre", "Partager"]) {
    const bouton = ligne.getByRole("button", { name: label, exact: true });
    await expect(bouton.locator("svg")).toBeVisible();
    await expect(bouton).toHaveText(label);
    await expect(bouton).not.toHaveAttribute("aria-pressed");
  }
  await expect(ligne.locator("button")).toHaveCount(2);
});

test("② SOC-C02 : le panneau de conversation fermé n'est ni tabulable ni exposé ; ouvert, il l'est", async ({ page }) => {
  await bootOnboarded(page);
  const etat = () => page.evaluate(() => {
    const fp = document.getElementById("conv-fullpage");
    return { inert: fp.hasAttribute("inert"), cache: fp.getAttribute("aria-hidden"), actif: fp.classList.contains("active") };
  });
  expect(await etat()).toEqual({ inert: true, cache: "true", actif: false });
  // Tabulation depuis le haut de page : jamais dans le panneau fermé.
  const dedans = await page.evaluate(() => {
    const fp = document.getElementById("conv-fullpage");
    const tabulables = [...fp.querySelectorAll("button, textarea, input, [tabindex]")];
    tabulables.forEach((el) => el.focus());
    return fp.contains(document.activeElement);
  });
  expect(dedans, "aucune commande du panneau fermé ne prend le focus").toBe(false);
  await page.evaluate(() => {
    getConversations().push({ id: "c_l8", userId: "11111111-2222-4333-8444-555555555555", userName: "Camille", messages: [], lastAt: Date.now(), unread: 0 });
    openConversation("c_l8");
  });
  await expect.poll(etat).toEqual({ inert: false, cache: null, actif: true });
  await page.evaluate(() => closeConversation());
  await expect.poll(etat).toEqual({ inert: true, cache: "true", actif: false });
});

test("③ SOC-C01 : les commandes relevées font 44 px de haut", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootOnboarded(page);
  const hauteurs = await page.evaluate(() => {
    const h = (el) => (el ? Math.round(el.getBoundingClientRect().height) : null);
    const out = {};
    out.enteteProfil = h(document.querySelector(".app-topbar .topbar-left"));
    // Les filtres ne sont mesurés que là où ils sont affichés (masqués par l'interface V2).
    const filtres = [...document.querySelectorAll("#postMoodRow .pill")].map(h).filter((x) => x > 0);
    if (filtres.length) out.filtres = Math.min(...filtres);
    goTo("explore");
    out.recherche = h(document.getElementById("explorerSearch"));
    out.ok = h(document.querySelector('.explorer-hero button[onclick="filterExplore()"]'));
    return out;
  });
  for (const [k, v] of Object.entries(hauteurs)) expect(v, k).toBeGreaterThanOrEqual(44);
});
