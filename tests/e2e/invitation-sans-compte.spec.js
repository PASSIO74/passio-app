// Invitation privée ouverte SANS compte (2026-12-18). Benjamin : « il faut que ça
// ouvre direct la page de l'événement, même si la personne n'a pas l'app ».
//   ① la page de l'activité s'ouvre, sans compte, avec ses détails ; contenu
//      d'autrui peint en texte ; « Je participe » ouvre le formulaire DESSUS ;
//   ② lien refusé → dit, oublié ; base muette → la page reste utilisable ;
//   ③ × : le lien reste gardé, la page ne revient pas au rechargement ;
//   ④ iPhone : « J'ai déjà l'app » copie le lien ; l'app sait le relire ;
//   ⑤ une session présente ne voit pas la page d'un visiteur au démarrage.
const { test, expect } = require("@playwright/test");
const { sansDonneesDistantes } = require("./app-helper");

const CODE = "ab".repeat(32);
const LIEN = "/index.html#ic-ev_noel." + CODE;
const CLE = "passio_invitation_activite_v1";
const APERCU = {
  titre: "Réveillon <img src=x onerror=window.__xss=1>", emoji: "🎄", debut: "2030-12-24T17:00:00",
  ville: "Barraux", lieu: "City beach", description: "Viens comme tu es", prix: 0, organisateur: "Marc",
};

async function ouvrir(page, reponse, opts = {}) {
  await sansDonneesDistantes(page);
  await page.route("**/rest/v1/rpc/apercu_invitation_activite*", (r) => (reponse === "muet"
    ? r.fulfill({ status: 404, contentType: "application/json", body: '{"code":"PGRST202","message":"absente"}' })
    : r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reponse) })));
  if (opts.avant) await page.addInitScript(opts.avant);
  await page.goto(LIEN);
}

test.describe("Invitation privée sans compte", () => {
  test("① la page de l'activité s'ouvre, et « Je participe » ouvre le compte dessus", async ({ page }) => {
    await ouvrir(page, APERCU);
    const p = page.locator("#invitationApercu");
    await expect(p).toBeVisible();
    await expect(p.locator("h1")).toHaveText(APERCU.titre, { timeout: 20000 });
    await expect(p).toContainText("Marc t'invite");
    await expect(p).toContainText("24 décembre");
    await expect(p).toContainText("City beach, Barraux");
    await expect(p.getByRole("button", { name: /Installer l'app/ })).toBeVisible();
    expect(await page.evaluate(() => window.__xss), "contenu d'autrui : jamais du HTML").toBeUndefined();
    await expect.poll(() => page.evaluate(() => location.hash), { message: "le code quitte l'adresse" }).toBe("");
    await p.getByRole("button", { name: "Je participe" }).click();
    await expect(page.locator("#onboarding")).toHaveClass(/active/);
    const dessus = await page.evaluate(() => {
      const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      return !!(e && e.closest("#onboarding"));
    });
    expect(dessus, "le formulaire est au-dessus de l'invitation").toBe(true);
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).id, CLE), "reprise à la connexion").toBe("ev_noel");
  });

  test("①bis connecté : la page s'en va même si le lien n'a pas pu être gardé", async ({ page }) => {
    await ouvrir(page, APERCU);
    await expect(page.locator("#invitationApercu h1")).toHaveText(APERCU.titre, { timeout: 20000 });
    await page.evaluate((k) => {
      localStorage.removeItem(k);
      window._compteAuthReel = () => true;
      reprendreInvitationActivite();
    }, CLE);
    await expect(page.locator("#invitationApercu")).toHaveCount(0);
  });

  test("② lien refusé : dit et oublié", async ({ page }) => {
    await ouvrir(page, null);
    await expect(page.locator("#invitationApercu h1")).toContainText("n'est plus valable", { timeout: 20000 });
    expect(await page.evaluate((k) => localStorage.getItem(k), CLE)).toBeNull();
  });

  test("②bis base muette : la page reste là, avec ses boutons", async ({ page }) => {
    await ouvrir(page, "muet");
    const p = page.locator("#invitationApercu");
    await expect(p).toContainText("Connecte-toi ou crée ton compte", { timeout: 25000 });
    await expect(p.getByRole("button", { name: "Je participe" })).toBeVisible();
  });

  test("③ × : lien gardé, page qui ne revient pas", async ({ page }) => {
    await ouvrir(page, APERCU);
    await page.getByRole("button", { name: "Fermer l'invitation" }).click();
    await expect(page.locator("#invitationApercu")).toHaveCount(0);
    await page.goto("/index.html?retour=1");
    await page.waitForFunction(() => typeof reprendreInvitationActivite === "function");
    await page.waitForTimeout(2500);
    await expect(page.locator("#invitationApercu")).toHaveCount(0);
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).id, CLE)).toBe("ev_noel");
  });

  test("④ iPhone : le lien se copie, et l'app le relit", async ({ page }) => {
    await ouvrir(page, APERCU, { avant: () => {
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" });
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copie = t; }, readText: async () => window.__copie } });
    } });
    await page.getByRole("button", { name: "J'ai déjà l'app sur mon iPhone" }).click();
    await expect(page.locator(".inv-apercu-aide")).toContainText("Lien copié");
    expect(await page.evaluate(() => window.__copie)).toContain("#ic-ev_noel." + CODE);
    // Dans l'app installée : le bouton est là, le lien collé rejoint et ouvre.
    const r = await page.evaluate(async () => {
      localStorage.removeItem("passio_invitation_activite_v1");
      window.__ouvertes = []; window.__rejoints = [];
      window._supaReal = true; window._compteAuthReel = () => true;
      window.supaRejoindreParCode = async (id, c) => { window.__rejoints.push([id, c]); return true; };
      window._ouvrirActiviteDepuisNotification = (id) => { window.__ouvertes.push(id); return true; };
      window._appInstalleeOuverte = () => true;
      _poserCollerInvitation();
      const visible = !document.getElementById("irlCollerInvitation").hidden;
      collerInvitation();
      await new Promise((f) => setTimeout(f, 300));
      const prive = window.__ouvertes.slice();
      return { visible, prive, rejoints: window.__rejoints.length,
        public: ouvrirInvitationCollee("Viens ! https://passio-app.netlify.app/e/ev_pub?inv=x"),
        rien: ouvrirInvitationCollee("bonjour"), ouvertes: window.__ouvertes, page: !!document.getElementById("invitationApercu") };
    });
    expect(r).toEqual({ visible: true, prive: ["ev_noel"], rejoints: 1, public: true, rien: false, ouvertes: ["ev_noel", "ev_pub"], page: false });
  });

  test("⑤ une session présente ne voit pas la page d'un visiteur au démarrage", async ({ page }) => {
    await ouvrir(page, APERCU, { avant: () => { localStorage.setItem("sb-banc-auth-token", "{}"); } });
    await page.waitForFunction(() => typeof reprendreInvitationActivite === "function");
    await page.waitForTimeout(2500);
    await expect(page.locator("#invitationApercu")).toHaveCount(0);
  });
});
