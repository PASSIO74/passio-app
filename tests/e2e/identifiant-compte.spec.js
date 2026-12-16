const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("Modifier mon profil conserve la saisie après un doublon et affiche l’identifiant enregistré", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    MY_UID = "081aaed7-22a9-4bab-9546-9630e01939aa";
    supa = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { handle: "lea.piano" } }) }) }) }) };
    window.supaSaveUserState = async () => {};
    window.supaSavePublicProfile = async (champs, refus) => {
      if (champs.handle === "lea.ski") { refus.code = "23505"; return false; }
      window.__identifiantEnregistre = champs.handle;
      return true;
    };
    openEditMainProfile();
  });
  const champ = page.locator("#editHandle");
  await expect(champ).toHaveValue("lea.piano");
  // VRAIS NOMS (2026-12-16) : le nom n'est plus un champ libre (lecture seule).
  await champ.fill("@Lea.Ski");
  await page.getByRole("button", { name: "Sauvegarder", exact: true }).click();
  await expect(page.locator("#editHandleErreur")).toContainText("déjà pris");
  await expect(champ).toHaveValue("@Lea.Ski");
  await champ.fill("@Lea.Rando");
  await page.getByRole("button", { name: "Sauvegarder", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__identifiantEnregistre)).toBe("lea.rando");
  await expect(page.locator("#mainProfileHandle")).toHaveText("@lea.rando");
});

test("Explorer distingue les homonymes et ouvre le compte choisi", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.supaSearchUsers = async () => [
      { id: "00000000-0000-4000-8000-000000000001", username: "Léa", handle: "lea.rando" },
      { id: "00000000-0000-4000-8000-000000000002", username: "Léa", handle: "lea.rando74" },
    ];
    window.openUserProfile = id => { window.__profilChoisi = id; };
    goTo("explore");
  });
  await page.locator("#explorerSearch").fill("@LEA.RANDO");
  const lignes = page.locator("#exploreSearchResults .profil-identifiant");
  await expect(lignes).toHaveText(["@lea.rando", "@lea.rando74"]);
  await lignes.nth(1).click();
  expect(await page.evaluate(() => window.__profilChoisi)).toBe("00000000-0000-4000-8000-000000000002");
});

// Le choix issu du compte confirmé est relu sur une page sans état d’inscription local.
for (const fournisseur of ["email", "google"]) {
  test("premier profil " + fournisseur + " et concurrence sur le @identifiant", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate((provider) => {
      _resetProfilAssure();
      const session = { user: { id: MY_UID, app_metadata: { provider },
        user_metadata: provider === "email" ? { passio_signup_handle: "lea.rando" } : { cgu_accepted_at: new Date().toISOString() } } };
      supa.auth.getSession = async () => ({ data: { session } });
      window.__tentativesHandle = [];
      let existe = false;
      const origine = supa.from.bind(supa);
      supa.from = table => table !== "profiles" ? origine(table) : {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existe ? { id: MY_UID } : null }) }) }),
        insert: async ligne => {
          window.__tentativesHandle.push(ligne.handle);
          if (ligne.handle === "lea.rando") return { error: { code: "23505", message: 'duplicate key violates unique constraint "profiles_handle_unique"' } };
          existe = true;
          return { error: null };
        },
      };
      window.__profilCree = supaEnsureProfileExists();
    }, fournisseur);
    const dialog = page.getByRole("dialog", { name: "Choisir mon nom d’utilisateur" });
    if (fournisseur === "google") {
      await dialog.getByRole("textbox").fill("@Lea.Rando");
      await dialog.getByRole("button", { name: "Enregistrer" }).click();
    }
    await expect(dialog).toContainText("vient d’être pris");
    await dialog.getByRole("textbox").fill("@Lea.Rando74");
    await dialog.getByRole("button", { name: "Enregistrer" }).click();
    expect(await page.evaluate(() => window.__profilCree)).toBe(true);
    expect(await page.evaluate(() => window.__tentativesHandle)).toEqual(["lea.rando", "lea.rando74"]);
    if (fournisseur === "google") {
      expect(await page.evaluate(async () => { _resetProfilAssure(); return await supaEnsureProfileExists(); })).toBe(true);
      await expect(dialog).toHaveCount(0);
      expect(await page.evaluate(() => window.__tentativesHandle.length)).toBe(2);
    }
  });
}

test("le choix du @ attend la fin de la récupération et l’accord du compte Google", async ({ page }) => {
  await bootOnboarded(page);
  const obtenu = await page.evaluate(async () => {
    const user = { id: MY_UID, app_metadata: { provider: "google" }, user_metadata: {} };
    supa.auth.getSession = async () => ({ data: { session: { user } } });
    supa.from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) });
    _resetProfilAssure();
    window._recuperationMotDePasse = true;
    const enRecuperation = await supaEnsureProfileExists();
    window._recuperationMotDePasse = false;
    const sansAccord = await supaEnsureProfileExists();
    return { enRecuperation, sansAccord, reprise: _identifiantApresConsentementUid === MY_UID };
  });
  expect(obtenu).toEqual({ enRecuperation: false, sansAccord: false, reprise: true });
  await expect(page.getByRole("dialog", { name: "Choisir mon nom d’utilisateur" })).toHaveCount(0);
});
