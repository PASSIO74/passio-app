// ══════════════════════════════════════════════════════════════════════════
// PROFIL VISITÉ : LA PHOTO DE PASSION D'UN AUTRE COMPTE PASSE PAR `^https://`
// ──────────────────────────────────────────────────────────────────────────
// PR #1176 (décembre 2026) : les bulles de `#visitedPassions` (openUserProfile,
// app-04) portent désormais la photo que l'AUTRE compte a publiée dans
// `profiles.passions[i].photoUrl` — mais seulement une chaîne qui commence par
// `https://`. Sinon, repli sur l'illustration du catalogue (`passionPhotoUrl`),
// puis l'emoji. `passionTileHTML` (app-02) passe ensuite l'URL par `safeUrlAttr`.
//
// Pourquoi le filtre ne doublonne pas `safeUrlAttr` : celui-ci accepte aussi
// `http:` et `data:image/*` (légitimes pour MES médias). Ici la valeur est un
// jsonb que tout compte authentifié écrit librement sur SA ligne : un
// `data:image/svg+xml` ou une URL `http://` de pistage s'afficheraient chez
// chaque visiteur. La relecture indépendante a relevé que rien ne le gardait.
//
// Mutation vérifiée : sans le test `^https://` dans app-04, ② est ROUGE
// (`http://` et `data:image/svg+xml` atteignent le HTML).
//
// ⚠️ PHOTO PARTAGÉE (2026-12-02) : par défaut, une bulle ne lit plus la photo
// PERSONNELLE de l'autre compte (`passionPhotoPartagee`, app-02) — le jsonb n'y
// atteint plus le HTML du tout (③). Le filtre `^https://` ne vit plus que sous la
// coupure `passio_photo_passion_partagee_v1 = "0"` : ① et ② l'éprouvent là.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UUID = "4d1c7a2e-9b3f-4e61-8a05-2f6b8c9d0e13";
const PHOTO = "https://example.supabase.co/storage/v1/object/public/media/passion_photos/x.jpg";
const HOSTILES = {
  perso_js: "javascript:alert(1)",
  perso_svg: "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20onload%3D%22alert(1)%22%2F%3E",
  perso_http: "http://pistage.example/pixel.jpg",
};
const ENTETES = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "content-range",
  "content-range": "0-0/1",
};

// Le serveur tel qu'il répondrait : un compte dont le jsonb `passions` porte une
// photo Storage légitime et trois valeurs hostiles. Des identifiants hors
// catalogue (`perso_*`) : aucun repli catalogue ne masquerait une fuite.
async function fauxProfil(page) {
  const ligne = {
    id: UUID, username: "Voisine", emoji: "✨", color: "#8b5cf6", passion_id: null,
    passions: [
      { id: "perso_photo", label: "Photo légitime", emoji: "📷", photoUrl: PHOTO },
      ...Object.keys(HOSTILES).map((id) => ({ id, label: id, emoji: "🧪", photoUrl: HOSTILES[id] })),
    ],
    bio: "", avatar_url: null, cover_url: null, is_private: false, rs_links: [],
  };
  await page.route("**/rest/v1/profiles*", async (route) => {
    const req = route.request();
    if (req.method() !== "GET") return route.fallback();
    const q = new URL(req.url()).searchParams;
    const corps = String(q.get("id") || "").indexOf(UUID) !== -1 ? [ligne] : [];
    // supabase-js 2.116 : `.maybeSingle()` reçoit un TABLEAU et prend `data[0]`
    // côté client. La branche objet ne sert qu'à `.single()` / un SDK plus ancien.
    const unSeul = /vnd\.pgrst\.object/.test(String(req.headers()["accept"] || ""));
    await route.fulfill({
      status: 200, contentType: "application/json; charset=utf-8", headers: ENTETES,
      body: JSON.stringify(unSeul ? (corps[0] || null) : corps),
    });
  });
}

test.describe("profil visité : photo de passion d'un autre compte", () => {
  test.beforeEach(async ({ page }) => {
    await bootOnboarded(page);
    await fauxProfil(page);
    await page.evaluate((id) => { localStorage.setItem("passio_photo_passion_partagee_v1", "0"); openUserProfile(id); }, UUID);
    await expect(page.locator('#visitedPassions [data-passion-tile="perso_photo"]')).toHaveCount(1);
  });

  test("① une URL https:// publiée par l'auteur s'affiche sur sa bulle", async ({ page }) => {
    const src = await page.evaluate(() => {
      const img = document.querySelector('#visitedPassions [data-passion-tile="perso_photo"] img.profile-tile-photo');
      // `src` pour une URL Storage publique ; `data-pmp-src` pour un média privé.
      return img ? (img.getAttribute("src") || img.getAttribute("data-pmp-src") || "") : null;
    });
    expect(src, "la bulle porte une image").not.toBeNull();
    expect(src).toContain("passion_photos/x");
  });

  test("② javascript:, data:image/svg+xml et http:// n'atteignent jamais le HTML", async ({ page }) => {
    const res = await page.evaluate((ids) => {
      const rail = document.getElementById("visitedPassions");
      return {
        html: rail ? rail.innerHTML : "",
        tuiles: ids.map((id) => !!rail.querySelector('[data-passion-tile="' + id + '"]')),
        photos: ids.map((id) => !!rail.querySelector('[data-passion-tile="' + id + '"] img.profile-tile-photo')),
      };
    }, Object.keys(HOSTILES));
    expect(res.tuiles, "les trois passions sont rendues (le test mesure bien leur bulle)").toEqual([true, true, true]);
    expect(res.photos, "aucune bulle hostile ne porte d'image (repli emoji, hors catalogue)").toEqual([false, false, false]);
    for (const v of Object.values(HOSTILES)) {
      expect(res.html, "valeur hostile absente : " + v.slice(0, 24)).not.toContain(v);
    }
    expect(res.html).not.toContain("javascript:");
    expect(res.html).not.toContain("data:image/svg");
    expect(res.html).not.toContain("pistage.example");
  });
});

test("③ photo partagée : la photo personnelle de l'autre compte n'atteint jamais le HTML", async ({ page }) => {
  await bootOnboarded(page);
  const ligne = {
    id: UUID, username: "Voisine", emoji: "✨", color: "#8b5cf6", passion_id: null,
    passions: [{ id: "musique", label: "Musique", emoji: "🎸", photoUrl: PHOTO }],
    bio: "", avatar_url: null, cover_url: null, is_private: false, rs_links: [],
  };
  await page.route("**/rest/v1/profiles*", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const unSeul = /vnd\.pgrst\.object/.test(String(route.request().headers()["accept"] || ""));
    await route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", headers: ENTETES, body: JSON.stringify(unSeul ? ligne : [ligne]) });
  });
  await page.evaluate((id) => openUserProfile(id), UUID);
  await expect(page.locator('#visitedPassions [data-passion-tile="musique"]')).toHaveCount(1);
  const r = await page.evaluate(() => {
    const rail = document.getElementById("visitedPassions");
    const img = rail.querySelector('[data-passion-tile="musique"] img.profile-tile-photo');
    return { html: rail.innerHTML, src: img ? img.getAttribute("src") : null };
  });
  expect(r.src).toMatch(/\/img\/passions\/musique\.webp$/);
  expect(r.html).not.toContain("passion_photos/x");
});
