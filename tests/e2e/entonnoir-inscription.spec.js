// ═══════════════════════════════════════════════════════════════════════════
// ENTONNOIR D'INSCRIPTION — les deux marches qui manquaient (2026-12-01)
//
// Mesuré au canal ① le 01/12 : 13 comptes en 90 jours, 12 confirmés en moins
// d'une minute — la confirmation n'est pas le maillon faible ; mais entre
// l'arrivée et le compte, rien ne survivait à la purge de 3 jours. La migration
// `migration_croissance_entonnoir_2026-12-01.sql` agrège désormais chaque
// étape par appareil et par jour. Deux étapes n'avaient AUCUN signal :
//
//   ① la carte de bienvenue posée (`welcome_shown`, known 0/1) ;
//   ② le départ vers Google (`auth_google_started`, kind signup/signin) — il
//      quitte la page et n'émet pas `auth_submitted` : un tiers des comptes
//      naissaient hors de toute mesure.
//
// Aucune requête ne part : `bootVisiteur` coupe le SDK et l'API Supabase ;
// la redirection vers Google bute donc sur le réseau coupé, la page reste.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootVisiteur } = require("./first-run-helper");

// Enregistre chaque `tel.action(nom, meta)` dès que telemetry.js pose `window.tel`.
async function espionnerTelemetrie(page) {
  await page.addInitScript(() => {
    window.__telActions = [];
    let reel;
    Object.defineProperty(window, "tel", {
      configurable: true,
      get() { return reel; },
      set(v) {
        reel = v;
        if (v && typeof v.action === "function" && !v.__espionne) {
          const orig = v.action.bind(v);
          v.action = (nom, meta) => { window.__telActions.push({ nom, meta: meta || {} }); return orig(nom, meta); };
          v.__espionne = true;
        }
      },
    });
  });
}
const actions = (page, nom) => page.evaluate((n) => window.__telActions.filter((a) => a.nom === n), nom);

test("① la carte de bienvenue posée émet welcome_shown (known = 0 pour un nouveau venu)", async ({ page }) => {
  await espionnerTelemetrie(page);
  await bootVisiteur(page);
  await expect(page.locator("#frWelcome")).toBeVisible({ timeout: 15000 });
  await expect.poll(() => actions(page, "welcome_shown").then((l) => l.length)).toBeGreaterThan(0);
  const l = await actions(page, "welcome_shown");
  expect(l[0].meta).toEqual({ known: 0 });
});

test("① témoin : la carte fermée pour la session n'émet rien", async ({ page }) => {
  await espionnerTelemetrie(page);
  await bootVisiteur(page, { sansBienvenue: true });
  // Le démarrage est passé quand first_run_started est parti.
  await expect.poll(() => actions(page, "first_run_started").then((l) => l.length), { timeout: 15000 }).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  await expect(page.locator("#frWelcome")).toHaveCount(0);
  expect(await actions(page, "welcome_shown")).toEqual([]);
});

test("② le départ vers Google émet auth_google_started, et seulement après l'accord", async ({ page }) => {
  await espionnerTelemetrie(page);
  await bootVisiteur(page);
  await expect(page.locator("#frWelcome")).toBeVisible({ timeout: 15000 });
  await page.locator("#frWelcome .fr-welcome-signup").click();
  await expect(page.locator("#authConsent")).toBeAttached();
  // La redirection vers Google passe par l'API Supabase, coupée par bootVisiteur :
  // la page reste, et seul le signal émis AVANT le départ est lu.
  // Sans l'accord : refusé avant tout départ, rien n'est compté.
  await page.evaluate(() => { document.getElementById("authConsent").checked = false; return onbGoogleAuth(); });
  expect(await actions(page, "auth_google_started")).toEqual([]);
  // Avec l'accord : le départ est compté comme une création.
  await page.evaluate(() => { document.getElementById("authConsent").checked = true; return onbGoogleAuth().catch(() => {}); });
  await expect.poll(() => actions(page, "auth_google_started").then((l) => l.map((a) => a.meta.kind))).toEqual(["signup"]);
});
