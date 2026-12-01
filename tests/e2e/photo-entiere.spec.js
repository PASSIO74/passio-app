// Photo ENTIÈRE (retour testeuse du 2026-12-01) : « J'ai voulu publier une photo
// via une capture d'écran de mon tel mais je n'arrive pas à ce qu'elle soit
// cadrée en entière. » L'aperçu du Studio (280 px, `object-fit: cover`), la
// carte du fil et la page de la publication rognaient toute image haute.
// Verrou : `object-fit: contain` partout où une photo de publication s'affiche,
// et l'aperçu du Studio tient dans l'écran.
//
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.

const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("une capture d'écran haute s'affiche en entier (Studio, fil, publication)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 390; c.height = 844 * 2; // ≈ capture d'iPhone
    const g = c.getContext("2d");
    g.fillStyle = "#7c3aed"; g.fillRect(0, 0, c.width, c.height);
    const url = c.toDataURL("image/png");

    goTo("studio");
    photoDataUrl = url;
    studioType = "photo";
    renderPhotoPreview();
    const img = document.querySelector("#photoPreviewBox img");
    if (img && !img.complete) await new Promise((ok) => { img.onload = ok; img.onerror = ok; setTimeout(ok, 3000); });
    const s = getComputedStyle(img);
    const b = img.getBoundingClientRect();
    const studio = { fit: s.objectFit, boiteH: b.height, maxH: parseFloat(s.maxHeight), vh: innerHeight };
    clearPhoto();

    // Carte du fil et page de publication : mêmes règles `.post-media img`.
    const mesure = (hote) => {
      const d = document.createElement("div");
      d.className = "post-media";
      d.innerHTML = '<img alt="">';
      hote.appendChild(d);
      const fit = getComputedStyle(d.firstChild).objectFit;
      d.remove();
      return fit;
    };
    // Pas de repli sur <body> : il rendrait la mesure du fil creuse.
    const feedList = document.getElementById("feedList");
    const fil = feedList ? mesure(feedList) : "absent";
    const ailleurs = mesure(document.body);
    return { studio, fil, ailleurs };
  });
  expect(r.studio.fit, "aperçu du Studio").toBe("contain");
  expect(r.studio.boiteH, "l'aperçu tient dans l'écran").toBeLessThanOrEqual(r.studio.vh);
  expect(r.studio.maxH, "plafond plus haut que l'ancien 280 px").toBeGreaterThan(280);
  expect(r.studio.maxH, "plafond dans l'écran").toBeLessThanOrEqual(r.studio.vh);
  expect(r.fil, "carte du fil").toBe("contain");
  expect(r.ailleurs, "page de la publication").toBe("contain");
});
