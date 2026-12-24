// Profil visité — les trois actions de modération vivent dans le menu ⋯
// (demande de Benjamin, 2026-09-02 : « déplace les 3 onglets partager /
// signaler / bloquer, ils sont trop visibles et prennent trop de place, mets
// plutôt trois petits points discrets en haut à droite du profil »).
//
// Ce que ces cas verrouillent, et pourquoi :
// ① la rangée de trois boutons a disparu de la surface du profil visité ;
// ② le ⋯ existe, il est SUR la couverture et ne recouvre pas la croix de
//    fermeture (deux boutons de 34 px dans le même coin, c'est le piège) ;
// ③ le menu s'ouvre AU-DESSUS de la modale — `.profile-dots-menu` était à
//    z-index 1200 pour 10001 côté `.modal-backdrop`, donc présent dans le DOM
//    et invisible. Un test d'existence seul serait resté vert sur ce défaut :
//    on mesure donc le point CENTRAL du menu avec elementFromPoint.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function ouvrirProfilVisite(page) {
  await page.evaluate(() => {
    window._supaReal = false;
    // `u_lea` est une utilisatrice du contenu de démonstration : le profil se
    // résout en local, sans requête serveur.
    openUserProfile("u_lea");
  });
  await expect(page.locator(".modal.modal-fullscreen")).toBeVisible();
}

test.describe("Profil visité — options dans le menu ⋯", () => {
  test("① aucune rangée Partager / Signaler / Bloquer sur la surface", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirProfilVisite(page);
    const modale = page.locator(".modal.modal-fullscreen");
    // Seules les publications ont un bouton Partager visible. Les trois
    // actions sur le profil restent dans le menu de la couverture.
    await expect(modale.locator('.post-actions button[aria-label="Partager"]:visible').first()).toBeVisible();
    await expect(modale.locator('button:visible:has-text("Partager"):not(.post-actions button[aria-label="Partager"])')).toHaveCount(0);
    for (const mot of ["Signaler", "Bloquer"]) {
      await expect(modale.locator(`button:visible:has-text("${mot}")`)).toHaveCount(0);
    }
  });

  test("② le ⋯ est sur la couverture et ne recouvre pas la croix", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirProfilVisite(page);
    const dots = page.locator(".modal.modal-fullscreen .profile-dots-btn.on-cover");
    await expect(dots).toBeVisible();
    // La modale entre par slideUp : lire les rectangles à des instants
    // différents mélangeait deux positions de la même animation. Attendre
    // sa fin, puis mesurer couverture, ⋯ et croix dans le même tour DOM.
    const mesures = await page.locator(".modal.modal-fullscreen").evaluate(async (modale) => {
      await Promise.all(modale.getAnimations().map((animation) => animation.finished));
      const rectangle = (el) => {
        if (!el || !el.getClientRects().length) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      return {
        b: rectangle(modale.querySelector(".profile-dots-btn.on-cover")),
        cover: rectangle(modale.querySelector(".main-profile-cover")),
        croix: Array.from(modale.querySelectorAll(".modal-close")).map(rectangle),
      };
    });
    const { b, cover, croix } = mesures;
    expect(b).not.toBeNull();
    expect(cover).not.toBeNull();
    // ⚠️ IL Y A DEUX × : `openModal` en injecte un, et le balisage de la modale
    // porte déjà le sien. On les mesure donc TOUS — viser le premier venu
    // laisserait passer un recouvrement avec l'autre.
    expect(croix.length).toBeGreaterThan(0);
    for (const r of croix) {
      if (!r) continue;
      // Aucun recouvrement horizontal : le ⋯ est franchement à gauche du ×.
      expect(b.x + b.width).toBeLessThanOrEqual(r.x);
    }
    // Il est bien posé DANS la couverture, pas au-dessus ni en dessous.
    expect(b.y).toBeGreaterThanOrEqual(cover.y - 1);
    expect(b.y + b.height).toBeLessThanOrEqual(cover.y + cover.height + 1);
  });

  test("③ le menu s'ouvre AU-DESSUS de la modale, avec les trois entrées", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirProfilVisite(page);
    await page.locator(".modal.modal-fullscreen .profile-dots-btn.on-cover").click();
    const menu = page.locator("#profileDotsMenu");
    await expect(menu).toBeVisible();
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(3);
    await expect(menu).toContainText("Partager le profil");
    await expect(menu).toContainText("Signaler");
    await expect(menu).toContainText("Bloquer");
    // Rien ne le recouvre : le point central du menu appartient bien au menu.
    const b = await menu.boundingBox();
    const dedans = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return !!(el && el.closest("#profileDotsMenu"));
    }, [b.x + b.width / 2, b.y + b.height / 2]);
    expect(dedans).toBe(true);
  });

  // ⚠️ RÉÉCRIT LE 2026-09-10, ET C'EST LE POINT DU CORRECTIF. Ce cas exigeait un
  // toast « Signalement envoyé » IMMÉDIAT après le clic — c'est-à-dire très
  // exactement le défaut : `reportUser` appelait `supaReport` sans `await` et
  // sans lire son verdict, puis remerciait de façon inconditionnelle. La policy
  // étant `WITH CHECK (reporter_id = auth.uid()::text)`, un refus RLS passait
  // inaperçu et la personne se croyait protégée. Le cas mesure donc désormais
  // les DEUX issues, et le motif enfin demandé (les 2 signalements de production
  // ont un `reason` vide).
  async function signalerDepuisLeMenu(page, verdict) {
    await page.evaluate((ok) => {
      window.__reportRecu = null;
      window.supaReport = async function (type, id, motif) {
        window.__reportRecu = { type: type, id: id, motif: motif };
        return ok;
      };
    }, verdict);
    await page.locator(".modal.modal-fullscreen .profile-dots-btn.on-cover").click();
    await page.locator('#profileDotsMenu [role="menuitem"]:has-text("Signaler")').click();
    // La fenêtre de motif s'interpose : sans elle, le modérateur reçoit un
    // identifiant nu, sans savoir de quoi on accuse qui.
    await expect(page.locator("#signalementMotif")).toBeVisible();
    await page.locator("#signalementMotif").fill("Propos menaçants en message privé");
    await page.getByRole("button", { name: "Envoyer le signalement" }).click();
  }

  test("④ « Signaler » demande un motif, l'envoie, et confirme le SUCCÈS", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirProfilVisite(page);
    await signalerDepuisLeMenu(page, true);

    await expect(page.locator("#toastStack .toast")).toContainText(/Signalement envoyé/i);
    // Le motif saisi est bien celui qui part, sur la bonne cible.
    const recu = await page.evaluate(() => window.__reportRecu);
    expect(recu.type).toBe("user");
    expect(recu.motif).toBe("Propos menaçants en message privé");
    // ⚠️ `closeModal` masque la fenêtre, il ne retire pas le nœud : on mesure
    // la VISIBILITÉ, pas la présence dans le DOM.
    await expect(page.locator(".modal.modal-fullscreen")).toBeHidden();
  });

  test("④ bis un signalement REFUSÉ ne se fait plus passer pour envoyé", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirProfilVisite(page);
    await signalerDepuisLeMenu(page, false);

    const toast = page.locator("#toastStack .toast");
    await expect(toast).toBeVisible();
    await expect(toast).not.toContainText(/Signalement envoyé/i);
    await expect(toast).toContainText(/non envoyé|déjà signalé/i);
  });
});
