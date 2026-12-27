// ═══════════════════════════════════════════════════════════════════════════
// PILOTAGE — LE SECOND FACTEUR (2026-11-08, audit de sécurité du 06/11, A-01)
// La fonction `pilotage` sait exiger un second facteur (PILOTAGE_EXIGER_AAL2),
// mais rien ne permettait d'en inscrire un : la condition du GO était hors
// d'atteinte. On mesure : l'inscription depuis les Réglages (code QR, clé, code
// vérifié), et un refus « Second facteur requis » qui ne ferme jamais les
// Réglages où il s'inscrit. Auth et fonction SIMULÉES : rien ne part en production,
// et les codes sont des codes de test, jamais de vrais codes.
// Un facteur inscrit ne bloque pas la connexion. Seule la réponse explicite
// « Second facteur requis » de la fonction déclenche une demande de code.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { sansDonneesDistantes } = require("./app-helper");

const UID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "passioadmin@gmail.com";
const FACTEUR = { id: "f-totp-1", factor_type: "totp", friendly_name: "Pilotage", status: "verified",
  created_at: "2026-11-08T00:00:00Z", updated_at: "2026-11-08T00:00:00Z" };

function jwt(aal) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return b({ alg: "HS256", typ: "JWT" }) + "." + b({ sub: UID, email: EMAIL, role: "authenticated", aal, exp: 4102444800,
    amr: [{ method: aal === "aal2" ? "totp" : "oauth", timestamp: 1762560000 }] }) + ".sig";
}
const utilisateur = (factors) => ({ id: UID, email: EMAIL, aud: "authenticated", role: "authenticated", factors });

async function poserSession(page, factors, aal = "aal1") {
  await page.addInitScript(([cle, jeton, user]) => {
    localStorage.setItem(cle, JSON.stringify({ access_token: jeton, refresh_token: "r", token_type: "bearer",
      expires_in: 3600, expires_at: 4102444800, user }));
  }, ["sb-njkiyoklssvefstljemx-auth-token", jwt(aal), utilisateur(factors)]);
}

// L'Auth simulée : l'état des facteurs évolue comme sur le vrai serveur.
async function routerAuth(page, etat) {
  await page.route("**/auth/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.endsWith("/user") && req.method() === "GET") return json(200, utilisateur(etat.facteurs));
    if (/\/factors$/.test(url.pathname) && req.method() === "POST") {
      etat.inscriptions++;
      etat.facteurs = etat.facteurs.concat([{ ...FACTEUR, id: "f-neuf", status: "unverified" }]);
      // Le vrai serveur rend le SVG brut : supabase-js le préfixe en `data:image/svg+xml`.
      return json(200, { id: "f-neuf", type: "totp", friendly_name: "Pilotage",
        totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
          secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/Passio:" + EMAIL + "?secret=JBSWY3DPEHPK3PXP" } });
    }
    const m = /\/factors\/([^/]+)\/(challenge|verify)$/.exec(url.pathname);
    if (m && m[2] === "challenge") return json(200, { id: "defi-" + m[1], type: "totp", expires_at: 4102444800 });
    if (m && m[2] === "verify") {
      const corps = JSON.parse(req.postData() || "{}");
      etat.verifications.push({ facteur: m[1], code: corps.code, defi: corps.challenge_id });
      if (corps.code !== etat.bonCode) return json(422, { code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
      etat.facteurs = etat.facteurs.map((f) => (f.id === m[1] ? { ...f, status: "verified" } : f));
      return json(200, { access_token: jwt("aal2"), refresh_token: "r2", token_type: "bearer", expires_in: 3600,
        expires_at: 4102444800, user: utilisateur(etat.facteurs) });
    }
    const d = /\/factors\/([^/]+)$/.exec(url.pathname);
    if (d && req.method() === "DELETE") { etat.facteurs = etat.facteurs.filter((f) => f.id !== d[1]); return json(200, { id: d[1] }); }
    return json(404, { msg: "non simulé : " + url.pathname });
  });
}
// La fonction : on garde le niveau du jeton de chaque appel.
async function routerFonction(page, appels, reponse) {
  await page.route("**/functions/v1/pilotage", async (route) => {
    const jeton = (route.request().headers()["authorization"] || "").replace(/^Bearer /, "");
    let aal = null;
    try { aal = JSON.parse(Buffer.from(jeton.split(".")[1], "base64url").toString()).aal; } catch (_e) { /* jeton illisible */ }
    appels.push(aal);
    const r = reponse(aal);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
}

test.beforeEach(async ({ page }) => { await sansDonneesDistantes(page); });

test("inscription depuis les Réglages : code QR, clé, code vérifié, facteur enregistré", async ({ page }) => {
  const etat = { facteurs: [], inscriptions: 0, verifications: [], bonCode: "123456" };
  const appels = [];
  await poserSession(page, []);
  await routerAuth(page, etat);
  await routerFonction(page, appels, () => ({ status: 503, body: { error: "indisponible" } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#app")).toBeVisible();
  await page.click('[data-tab="reglages"]');
  const zone = page.locator("#secondFacteur");
  await expect(zone).toContainText("Aucun second facteur");
  await page.click("#sfAjouter");
  await expect(zone.locator("img.qr-code")).toHaveAttribute("src", /^data:image\/svg\+xml;/);
  await expect(zone.locator(".cle-totp")).toHaveText("JBSWY3DPEHPK3PXP");
  // Sur le même téléphone : le bouton ouvre l'application d'authentification, compte prérempli.
  await expect(page.locator("#sfOuvrirAppli")).toHaveAttribute("href", /^otpauth:\/\/totp\//);
  expect(etat.inscriptions).toBe(1);
  // Un code mal formé ne part pas.
  await page.fill("#sfInscriptionCode", "12");
  await page.click("#sfActiver");
  await expect(zone.locator(".erreur")).toHaveText("Le code fait 6 chiffres.");
  expect(etat.verifications).toHaveLength(0);
  // Un mauvais code est refusé, et dit.
  await page.fill("#sfInscriptionCode", "000000");
  await page.click("#sfActiver");
  await expect(zone.locator(".erreur")).toContainText("Code refusé");
  // Le bon code enregistre le facteur et élève la session.
  await page.fill("#sfInscriptionCode", "123 456");
  await page.click("#sfActiver");
  await expect(zone).toContainText("Enregistrée");
  await expect(zone).toContainText("Cette session est vérifiée.");
  expect(etat.verifications.at(-1)).toEqual({ facteur: "f-neuf", code: "123456", defi: "defi-f-neuf" });
});

test("session aal1 avec un facteur vérifié : ouverture sans code si le serveur accepte la session", async ({ page }) => {
  const etat = { facteurs: [FACTEUR], inscriptions: 0, verifications: [] };
  const appels = [];
  await poserSession(page, [FACTEUR]);
  await routerAuth(page, etat);
  await routerFonction(page, appels, () => ({ status: 200, body: { aFaire: [], verdict: { couleur: "vert", titre: "Tout va bien" } } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictTitre")).toHaveText("Tout va bien");
  await expect(page.locator("#ecranSecondFacteur")).toBeHidden();
  await expect(page.locator("#bandeauErreur")).toBeHidden();
  await page.click('[data-tab="reglages"]');
  await expect(page.locator("#secondFacteur")).toContainText("Enregistrée");
  expect(appels[0]).toBe("aal1");
  expect(etat.verifications).toHaveLength(0);
  expect(etat.facteurs).toEqual([FACTEUR]);
});

test("session aal1 avec un facteur vérifié : un compte non autorisé reste refusé sans demande de code", async ({ page }) => {
  const appels = [];
  await poserSession(page, [FACTEUR]);
  await routerAuth(page, { facteurs: [FACTEUR] });
  await routerFonction(page, appels, () => ({ status: 403, body: { error: "Réservé au compte de l'éditeur." } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#ecranRefus")).toBeVisible();
  await expect(page.locator("#app")).toBeHidden();
  await expect(page.locator("#ecranSecondFacteur")).toBeHidden();
});

test("session aal1 avec un facteur vérifié : le serveur peut toujours exiger un code", async ({ page }) => {
  const etat = { facteurs: [FACTEUR], inscriptions: 0, verifications: [], bonCode: "654321" };
  const appels = [];
  await poserSession(page, [FACTEUR]);
  await routerAuth(page, etat);
  await routerFonction(page, appels, (aal) => (aal === "aal2" ? { status: 503, body: { error: "indisponible" } } : { status: 403, body: { error: "Second facteur requis." } }));
  await page.goto("/pilotage/");
  // La fonction refuse la lecture tant que la session reste en aal1.
  await expect(page.locator("#ecranSecondFacteur")).toBeVisible();
  await expect(page.locator("#app")).toBeHidden();
  const avantCode = appels.length;
  expect(appels[0]).toBe("aal1");
  // Un code mal formé ne part pas.
  await page.fill("#sfCode", "12");
  await page.click("#sfValider");
  await expect(page.locator("#sfErreur")).toHaveText("Le code fait 6 chiffres.");
  expect(etat.verifications).toHaveLength(0);
  // Un code erroné est refusé sans nouvelle lecture.
  await page.fill("#sfCode", "111111");
  await page.click("#sfValider");
  await expect(page.locator("#sfErreur")).toContainText("Code refusé");
  await expect(page.locator("#app")).toBeHidden();
  expect(appels).toHaveLength(avantCode);
  // Le bon code de test élève la session : l'application s'ouvre, chaque appel part en aal2.
  await page.fill("#sfCode", "654 321");
  await page.press("#sfCode", "Enter");
  await expect(page.locator("#app")).toBeVisible();
  await expect(page.locator("#ecranSecondFacteur")).toBeHidden();
  expect(etat.verifications.at(-1)).toEqual({ facteur: FACTEUR.id, code: "654321", defi: "defi-" + FACTEUR.id });
  await expect.poll(() => appels.length).toBeGreaterThan(avantCode);
  expect(appels.slice(avantCode).every((a) => a === "aal2")).toBe(true);
  await page.click('[data-tab="reglages"]');
  await expect(page.locator("#secondFacteur")).toContainText("Enregistrée");
  await expect(page.locator("#secondFacteur")).toContainText("Cette session est vérifiée.");
});

test("lien direct vers la direction commerciale : relecture si le serveur impose un code", async ({ page }) => {
  const etat = { facteurs: [FACTEUR], verifications: [], bonCode: "654321" };
  await poserSession(page, [FACTEUR]);
  await routerAuth(page, etat);
  const refus = { status: 403, body: { error: "Second facteur requis." } };
  await routerFonction(page, [], (aal) => aal === "aal2" ? { status: 200, body: { aFaire: [] } } : refus);
  await page.route("**/functions/v1/commercial", (route) => {
    const verifie = route.request().headers().authorization === "Bearer " + jwt("aal2");
    return route.fulfill(verifie ? { json: {} } : { status: refus.status, json: refus.body });
  });
  await page.goto("/pilotage/#commercial");
  await expect(page.locator("#comEtat")).toContainText("Second facteur requis");
  await page.fill("#sfCode", etat.bonCode);
  await page.click("#sfValider");
  await expect(page.locator("#commercial")).toBeVisible();
  await expect(page.locator("#comEtat")).toContainText("Mis à jour");
});

test("session déjà aal2 : le code n'est pas redemandé, l'application s'ouvre", async ({ page }) => {
  const etat = { facteurs: [FACTEUR], inscriptions: 0, verifications: [], bonCode: "654321" };
  const appels = [];
  await poserSession(page, [FACTEUR], "aal2");
  await routerAuth(page, etat);
  await routerFonction(page, appels, () => ({ status: 503, body: { error: "indisponible" } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#app")).toBeVisible();
  await expect(page.locator("#ecranSecondFacteur")).toBeHidden();
  await expect.poll(() => appels.length).toBeGreaterThan(0);
  expect(appels.every((a) => a === "aal2")).toBe(true);
  expect(etat.verifications, "aucun code redemandé").toHaveLength(0);
});

test("secours : la fonction exige le second facteur que la session ne connaissait pas, le code est demandé, jamais l'écran de refus", async ({ page }) => {
  // Le facteur a été vérifié après l'émission de la session (autre appareil) : la session locale
  // n'en porte aucun, l'ouverture ne demande rien, c'est le refus de la fonction qui le fait.
  const etat = { facteurs: [FACTEUR], inscriptions: 0, verifications: [], bonCode: "654321" };
  const appels = [];
  await poserSession(page, []);
  await routerAuth(page, etat);
  await routerFonction(page, appels, (aal) => (aal === "aal2" ? { status: 503, body: { error: "indisponible" } } : { status: 403, body: { error: "Second facteur requis." } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#ecranSecondFacteur")).toBeVisible();
  await expect(page.locator("#sfErreur")).toContainText("Le pilotage demande ton second facteur.");
  await expect(page.locator("#ecranRefus")).toBeHidden();
  const avantCode = appels.length;
  await page.fill("#sfCode", "111111");
  await page.click("#sfValider");
  await expect(page.locator("#sfErreur")).toContainText("Code refusé");
  await expect(page.locator("#app")).toBeHidden();
  await page.fill("#sfCode", "654321");
  await page.press("#sfCode", "Enter");
  await expect(page.locator("#app")).toBeVisible();
  await expect(page.locator("#ecranSecondFacteur")).toBeHidden();
  await expect.poll(() => appels.length).toBeGreaterThan(avantCode);
  expect(appels.slice(avantCode).every((a) => a === "aal2"), "après le code, chaque appel part avec la session élevée").toBe(true);
});

test("« Second facteur requis » sans facteur inscrit : les Réglages restent ouverts, avec la marche à suivre", async ({ page }) => {
  const etat = { facteurs: [], inscriptions: 0, verifications: [], bonCode: "123456" };
  const appels = [];
  await poserSession(page, []);
  await routerAuth(page, etat);
  await routerFonction(page, appels, () => ({ status: 403, body: { error: "Second facteur requis." } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#bandeauErreur")).toContainText("ajoute-le dans Réglages");
  await expect(page.locator("#ecranRefus")).toBeHidden();
  await expect(page.locator("#app")).toBeVisible();
  await page.click('[data-tab="reglages"]');
  await expect(page.locator("#secondFacteur")).toContainText("Aucun second facteur");
});

test("connexion revenue pendant la première lecture : la saisie du code est conservée, la validation relit pilotage et commercial", async ({ page }) => {
  const etat = { facteurs: [FACTEUR], verifications: [], bonCode: "654321" };
  const appels = [], commerciaux = [];
  await poserSession(page, [FACTEUR]);
  await routerAuth(page, etat);
  const refus = { status: 403, body: { error: "Second facteur requis." } };
  // La première lecture reste en attente jusqu'à ce que le test la libère.
  let signalerPremier, liberer;
  const premierRecu = new Promise((r) => { signalerPremier = r; });
  const retenue = new Promise((r) => { liberer = r; });
  await page.route("**/functions/v1/pilotage", async (route) => {
    const jeton = (route.request().headers()["authorization"] || "").replace(/^Bearer /, "");
    let aal = null;
    try { aal = JSON.parse(Buffer.from(jeton.split(".")[1], "base64url").toString()).aal; } catch (_e) { /* jeton illisible */ }
    appels.push(aal);
    if (appels.length === 1) { signalerPremier(); await retenue; }
    const r = aal === "aal2" ? { status: 200, body: { aFaire: [] } } : refus;
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await page.route("**/functions/v1/commercial", (route) => {
    const verifie = route.request().headers().authorization === "Bearer " + jwt("aal2");
    commerciaux.push(verifie ? "aal2" : "aal1");
    return route.fulfill(verifie ? { json: {} } : { status: refus.status, json: refus.body });
  });
  await page.goto("/pilotage/#commercial");
  await premierRecu;
  // La connexion revient pendant que la première lecture attend : une relecture est demandée.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  liberer();
  await expect(page.locator("#ecranSecondFacteur")).toBeVisible();
  await page.fill("#sfCode", etat.bonCode);
  // Le formulaire attend : aucune relecture, la saisie reste, les données restent masquées.
  await expect(page.locator("#sfCode")).toHaveValue(etat.bonCode);
  await expect(page.locator("#app")).toBeHidden();
  expect(appels).toEqual(["aal1"]);
  await page.click("#sfValider");
  await expect(page.locator("#app")).toBeVisible();
  await expect(page.locator("#ecranSecondFacteur")).toBeHidden();
  await expect(page.locator("#commercial")).toBeVisible();
  await expect(page.locator("#comEtat")).toContainText("Mis à jour");
  expect(etat.verifications.at(-1)).toEqual({ facteur: FACTEUR.id, code: "654321", defi: "defi-" + FACTEUR.id });
  await expect.poll(() => appels.length).toBeGreaterThan(1);
  expect(appels.filter((a) => a === "aal1"), "aucune relecture avant la validation du code").toHaveLength(1);
  expect(appels.slice(1).every((a) => a === "aal2")).toBe(true);
  expect(commerciaux).toContain("aal2");
});
