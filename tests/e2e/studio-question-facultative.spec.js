// Studio — « Quel échange aimerais-tu lancer ? » et sa question facultative (2026-12-24).
//
// Ce que la suite verrouille :
//   ① aucune question n'est ajoutée sans geste : le message reste vide tant
//      qu'on n'a pas touché la suggestion ;
//   ② la question s'ajoute à la FIN du texte existant, une seule fois, et reste
//      modifiable (elle vit dans le texte, donc dans le brouillon) ;
//   ③ « Partage libre » ne propose rien et publie simplement, sans question ;
//   ④ la suggestion s'adapte à la passion choisie quand c'est naturel ;
//   ⑤ la coupure locale retire la suggestion sans rien casser.
//   ⑥ un brouillon en attente reste intact jusqu'au choix de son auteur ;
//   ⑦ la limite de 1 200 caractères inclut le retour à la ligne.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function ouvrirStudio(page) {
  await page.evaluate(() => goTo("studio"));
  await expect(page.locator("#screen-studio")).toHaveClass(/active/);
  await expect(page.locator("#postMoodRow .pill").first()).toBeVisible();
}

test.describe("Studio — question facultative", () => {
  test("① ② rien sans geste, puis ajout en fin de texte, sans doublon, modifiable", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await ouvrirStudio(page);

    const message = page.getByRole("textbox", { name: "Ton message" });
    const suggestion = page.locator("#studioQuestionBtn");
    await expect(page.locator("#studioMoodQuestion")).toHaveText("Quel échange aimerais-tu lancer ?");
    await expect(suggestion).toBeVisible();
    await expect(suggestion).toContainText("Et toi, tu as déjà vécu quelque chose de pareil ?");
    await expect(message).toHaveValue("");

    await message.fill("Premier essai réussi.");
    await page.getByRole("group", { name: "Quel échange aimerais-tu lancer ?" })
      .getByRole("button", { name: "Demander conseil", exact: true }).click();
    await expect(message).toHaveValue("Premier essai réussi.");
    await expect(suggestion).toContainText("conseil à me donner ?");
    const box = await suggestion.boundingBox();
    expect(box.height, "cible tactile").toBeGreaterThanOrEqual(44);

    await suggestion.click();
    const attendu = await page.evaluate(() => "Premier essai réussi.\n" + suggestionQuestionStudio("learn"));
    await expect(message).toHaveValue(attendu);
    await expect(message).toBeFocused();
    await expect(suggestion).toBeHidden();
    expect(await page.evaluate(() => lireBrouillonStudio().text)).toBe(attendu);

    // Un second appel n'ajoute rien.
    await page.evaluate(() => ajouterQuestionStudio());
    await expect(message).toHaveValue(attendu);

    // La question reste modifiable comme le reste du message.
    await page.keyboard.type(" Merci !");
    await expect(message).toHaveValue(attendu + " Merci !");
  });

  test("③ « Partage libre » ne propose rien et publie sans question", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await ouvrirStudio(page);

    await page.locator('#postMoodRow .pill[data-postmood="all"]').click();
    await expect(page.locator("#studioQuestionBtn")).toBeHidden();
    await page.fill("#postText", "Juste une photo de mon atelier");
    await page.evaluate(async () => {
      window.supaPublishPostWithRetry = async () => true;
      window.supaLoadPosts = async () => [];
      await publishPost();
    });
    const publie = await page.evaluate(() => {
      const p = state.userPosts[0];
      return { mood: p.mood, brut: JSON.stringify(p) };
    });
    expect(publie.mood).toBe("all");
    expect(publie.brut).toContain("Juste une photo de mon atelier");
    expect(publie.brut).not.toContain("Et toi");
    expect(publie.brut).not.toContain("conseil à me donner");
  });

  test("④ la suggestion nomme la passion choisie", async ({ page }) => {
    await bootOnboarded(page, null, 2);
    await ouvrirStudio(page);
    await page.locator("#postPassion").selectOption("sport", { force: true });
    await page.locator('#postMoodRow .pill[data-postmood="irl"]').click();
    const libelle = await page.evaluate(() => passionById("sport").label);
    await expect(page.locator("#studioQuestionBtn"))
      .toContainText("Côté " + libelle + ", qui serait partant pour se retrouver bientôt ?");
  });

  test("⑤ la coupure locale retire la suggestion", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await ouvrirStudio(page);
    await page.evaluate(() => { localStorage.setItem("passio_studio_question", "0"); rafraichirQuestionStudio(); });
    await expect(page.locator("#studioQuestionBtn")).toBeHidden();
    expect(await page.evaluate(() => ajouterQuestionStudio())).toBe(false);
    await expect(page.locator("#postText")).toHaveValue("");
    await page.evaluate(() => { localStorage.removeItem("passio_studio_question"); rafraichirQuestionStudio(); });
    await expect(page.locator("#studioQuestionBtn")).toBeVisible();
  });

  test("⑥ la question attend la reprise ou l'effacement du brouillon", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await ouvrirStudio(page);
    const message = page.locator("#postText");
    const suggestion = page.locator("#studioQuestionBtn");
    const bandeau = page.locator("#studioBrouillon");
    const texte = "Mon premier essai au tour de potier";
    await message.fill(texte);
    await expect.poll(() => page.evaluate(() => lireBrouillonStudio()?.text)).toBe(texte);

    // Recharger l'application avec le même stockage et les accès distants neutralisés.
    await bootOnboarded(page, null, 1);
    await ouvrirStudio(page);
    await expect(bandeau).toContainText(texte);
    await expect(suggestion).toBeHidden();
    expect(await page.evaluate(() => ajouterQuestionStudio())).toBe(false);
    await expect(message).toHaveValue("");
    expect(await page.evaluate(() => lireBrouillonStudio().text)).toBe(texte);

    await bandeau.getByRole("button", { name: "Reprendre" }).click();
    await expect(message).toHaveValue(texte);
    await suggestion.click();
    const complete = texte + "\nEt toi, tu as déjà vécu quelque chose de pareil ?";
    await expect(message).toHaveValue(complete);
    expect(await page.evaluate(() => lireBrouillonStudio().text)).toBe(complete);

    await page.evaluate(() => { document.getElementById("postText").value = ""; proposerBrouillonStudio(); });
    await bandeau.getByRole("button", { name: "Effacer" }).click();
    await expect(suggestion).toBeVisible();
    expect(await page.evaluate(() => lireBrouillonStudio())).toBeNull();
  });

  test("⑦ accepte exactement 1 200 caractères et refuse de tronquer le message", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await ouvrirStudio(page);
    const message = page.locator("#postText");
    const suggestion = page.locator("#studioQuestionBtn");
    const question = "Et toi, tu as déjà vécu quelque chose de pareil ?";
    const tropLong = "x".repeat(1200 - question.length);
    await message.fill(tropLong);
    await expect.poll(() => page.evaluate(() => lireBrouillonStudio()?.text)).toBe(tropLong);
    await suggestion.click();
    await expect(message).toHaveValue(tropLong);
    expect(await page.evaluate(() => lireBrouillonStudio().text)).toBe(tropLong);

    const juste = tropLong.slice(1);
    await message.fill(juste);
    await suggestion.click();
    await expect(message).toHaveValue(juste + "\n" + question);
    expect(await page.evaluate(() => lireBrouillonStudio().text)).toBe(juste + "\n" + question);
  });
});
