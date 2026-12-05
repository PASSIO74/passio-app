const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

// On interrompt le téléchargement du document. La reprise avec le véritable
// cache du worker est exercée dans app-scripts-par-fichier.spec.js.
test.use({ serviceWorkers: "block" });
const moduleAgenda = /\/(?:js\/ui-v4a6-agenda|vues\/agenda-[0-9a-f]{10})\.js$/;

test("le fil et la liste se chargent sans exécuter l’agenda, puis un échec se reprend", async ({ page }) => {
  let demandes = 0;
  await page.route(moduleAgenda, (route) => ++demandes === 1 ? route.abort("failed") : route.continue());
  await bootOnboarded(page);
  await page.evaluate(() => goTo("irl"));
  const agenda = page.getByRole("tab", { name: "Agenda" });
  await expect(agenda).toBeVisible();
  expect(demandes).toBe(0);
  await agenda.click();
  await expect(page.getByText("Agenda indisponible. Réessaie dans un instant.")).toBeVisible();
  await expect(page.locator("#eventList")).toBeVisible();
  await agenda.click();
  await expect(agenda).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Liste" }).click();
  await agenda.click();
  await expect(page.locator("#v4a6Agenda")).toBeVisible();
  expect(demandes).toBe(2);
});

test("un choix plus récent l’emporte sur le téléchargement du premier agenda", async ({ page }) => {
  let retenir, relacher;
  const demandee = new Promise((resolve) => { retenir = resolve; });
  const attente = new Promise((resolve) => { relacher = resolve; });
  await page.route(moduleAgenda, async (route) => {
    retenir();
    await attente;
    await route.continue();
  });
  await bootOnboarded(page);
  await page.evaluate(() => goTo("irl"));
  const agenda = page.getByRole("tab", { name: "Agenda" });
  await agenda.click();
  await demandee;
  await page.getByRole("tab", { name: "Liste" }).click();
  relacher();
  // Le module construit son panneau lors de son exécution. Le clic annulé ne
  // doit jamais le substituer à la liste après cette exécution.
  await expect(page.locator("#v4a6Agenda")).toHaveCount(1);
  await expect(agenda).toHaveAttribute("aria-selected", "false");
  await expect(page.locator("#eventList")).toBeVisible();
  await agenda.click();
  await expect(agenda).toHaveAttribute("aria-selected", "true");
});
