// ═════════════════════════════════════════════════════════════════════════
// LES NOTIFICATIONS S'ACTIVENT TOUTES SEULES (2026-12-28, js/app-08o-alertes-auto.js)
//
// Demande de Benjamin : « que les notifications soient automatiquement activées à
// l'installation de l'app ». Aucune application n'en a le droit sans l'accord de la
// personne ; ce qui change, c'est QUI pose la question, et quand. Mesuré avant : 5 comptes
// actifs sur 13 avaient les alertes.
//   ① app installée (Android, ordinateur) : la fenêtre du système s'ouvre SEULE ;
//   ② écran d'accueil d'un iPhone : une carte, et la question part DANS le toucher ;
//   ③ un navigateur qui exige un toucher malgré tout : la carte prend le relais ;
//   ④ « Plus tard » 3, 7 puis 30 jours ; carte ignorée : le lendemain ;
//   ⑤ jamais à un visiteur, jamais après un refus, jamais si c'est déjà fait, ni coupée ;
//   ⑥ elle attend que l'app soit au repos, et s'efface devant ce qu'on ouvre ;
//   ⑦ la cloche porte le même geste.
// ═════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

/** Un compte connecté, un téléphone qui sait notifier, et ce qu'il répond. */
async function preparer(page, { permission = "default", reponse = "granted", delai = 900, installee = true, iphone = false, compte = true, abonne = true } = {}) {
  await bootOnboarded(page);
  await page.evaluate((o) => {
    localStorage.setItem("passio_alertes_auto_test", "1");
    localStorage.removeItem("passio_alertes_auto_etat");
    window.__demandes = []; window.__abonnements = 0; window.__toasts = []; window.__geste = false;
    window.__notif = { permission: o.permission, requestPermission: function () {
      window.__demandes.push({ geste: window.__geste });
      return new Promise((r) => setTimeout(() => { window.__notif.permission = o.reponse; r(o.reponse); }, o.delai));
    } };
    Object.defineProperty(window, "Notification", { value: window.__notif, configurable: true, writable: true });
    if (!("PushManager" in window)) window.PushManager = function () {};
    const vrai = window.matchMedia.bind(window);
    window.matchMedia = (q) => (/display-mode/.test(q) ? { matches: o.installee && /standalone/.test(q) } : vrai(q));
    window._isIOS = o.iphone;
    window._supaReal = true;
    window._uidEstUnCompte = () => o.compte;
    window.ensureCallPushSubscription = async () => { window.__abonnements++; return o.abonne; };
    const t = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); };
    document.addEventListener("click", () => { window.__geste = true; setTimeout(() => { window.__geste = false; }, 0); }, true);
    const b = document.getElementById("installerBandeau"); if (b) b.remove();
    if (document.activeElement) document.activeElement.blur();
  }, { permission, reponse, delai, installee, iphone, compte, abonne });
}
const demarrer = (page) => page.evaluate(() => PassioAlertes.demarrer());
const demandes = (page) => page.evaluate(() => window.__demandes);
const carte = (page) => page.locator("#bandeauAlertes");

test("① app installée sur Android : la question du système s'ouvre SEULE, une fois ; acceptée, le téléphone est abonné", async ({ page }) => {
  await preparer(page);
  expect(await page.evaluate(() => [PassioAlertes._mode(), PassioAlertes._verdict()])).toEqual(["installee", "demander"]);
  await demarrer(page);
  await page.waitForFunction(() => window.__abonnements === 1, null, { timeout: 8000 });
  expect(await demandes(page), "aucun toucher de la personne").toEqual([{ geste: false }]);
  await expect(carte(page)).toHaveCount(0);
  expect((await page.evaluate(() => window.__toasts)).join(" ")).toContain("Notifications activées");
  // Un second appel dans la même ouverture ne repose rien.
  await demarrer(page);
  await page.waitForTimeout(3200);
  expect(await demandes(page)).toHaveLength(1);
});

test("① bis — accordée mais pas enregistrée : on ne promet pas que le téléphone sonnera", async ({ page }) => {
  await preparer(page, { abonne: false });
  await demarrer(page);
  await page.waitForFunction(() => window.__abonnements === 1, null, { timeout: 8000 });
  await page.waitForFunction(() => window.__toasts.length > 0);
  const dit = (await page.evaluate(() => window.__toasts)).join(" ");
  expect(dit).toContain("à la prochaine ouverture");
  expect(dit).not.toContain("Notifications activées");
});

test("② iPhone, écran d'accueil : une carte d'abord — rien n'est demandé avant le toucher, et la question part DANS le toucher", async ({ page }) => {
  await preparer(page, { iphone: true });
  await demarrer(page);
  await expect(carte(page)).toBeVisible({ timeout: 8000 });
  await expect(carte(page)).toContainText("Active tes notifications");
  expect(await demandes(page)).toEqual([]);
  // Enfant de <body> (WebKit fait défiler un fixe avec #appMain), boutons au doigt.
  expect(await page.evaluate(() => document.getElementById("bandeauAlertes").parentElement === document.body)).toBe(true);
  for (const nom of ["Activer", "Plus tard"]) expect((await carte(page).getByRole("button", { name: nom }).boundingBox()).height).toBeGreaterThanOrEqual(44);
  await carte(page).getByRole("button", { name: "Activer" }).click();
  expect(await demandes(page)).toEqual([{ geste: true }]);
  await expect(carte(page)).toHaveCount(0);
  await page.waitForFunction(() => window.__abonnements === 1);
});

test("③ un navigateur qui exige un toucher rend « default » sans rien afficher : la carte prend le relais ; une fenêtre ÉCARTÉE, elle, ne revient pas tout de suite", async ({ page }) => {
  await preparer(page, { reponse: "default", delai: 5 });
  await demarrer(page);
  await expect(carte(page)).toBeVisible({ timeout: 8000 });
  await preparer(page, { reponse: "default", delai: 1500 });
  await page.evaluate(() => PassioAlertes.demarrer());
  await page.waitForFunction(() => window.__demandes.length === 1, null, { timeout: 8000 });
  await page.waitForTimeout(1800);
  await expect(carte(page)).toHaveCount(0);
  // Une fenêtre écartée vaut un « Plus tard » : trois jours, pas un.
  expect(await page.evaluate(() => [PassioAlertes._verdict(), JSON.parse(localStorage.getItem("passio_alertes_auto_etat")).n])).toEqual(["repos", 1]);
});

test("④ « Plus tard » : 3, 7 puis 30 jours ; une carte ignorée revient le lendemain", async ({ page }) => {
  await preparer(page, { installee: false });
  expect(await page.evaluate(() => PassioAlertes._mode())).toBe("onglet");
  await demarrer(page);
  await carte(page).getByRole("button", { name: "Plus tard" }).click({ timeout: 8000 });
  await expect(carte(page)).toHaveCount(0);
  expect(await demandes(page)).toEqual([]);
  const v = await page.evaluate(() => {
    const etat = (n, jours) => { localStorage.setItem("passio_alertes_auto_etat", JSON.stringify({ n, le: Date.now() - jours * 864e5 })); return PassioAlertes._verdict(); };
    const vrai = JSON.parse(localStorage.getItem("passio_alertes_auto_etat"));
    return { n: vrai.n, un: [etat(1, 2.9), etat(1, 3.1)], deux: [etat(2, 6.9), etat(2, 7.1)], suite: [etat(3, 29.9), etat(9, 30.1)], ignoree: [etat(0, 0.9), etat(0, 1.1)] };
  });
  expect(v).toEqual({ n: 1, un: ["repos", "proposer"], deux: ["repos", "proposer"], suite: ["repos", "proposer"], ignoree: ["repos", "proposer"] });
});

test("⑤ elle se tait : visiteur, refus, déjà accordée, téléphone qui ne sait pas notifier, coupures, automate", async ({ page }) => {
  await preparer(page);
  const v = await page.evaluate(() => {
    const out = {}, dire = () => PassioAlertes._verdict();
    out.oui = dire();
    window._uidEstUnCompte = () => false; out.visiteur = dire(); window._uidEstUnCompte = () => true;
    window._supaReal = false; out.horsServeur = dire(); window._supaReal = true;
    window.__notif.permission = "denied"; out.refuse = dire();
    window.__notif.permission = "granted"; out.deja = dire();
    window.__notif.permission = "default";
    localStorage.setItem("passio_alertes_auto_v1", "0"); out.coupee = dire(); localStorage.removeItem("passio_alertes_auto_v1");
    window.PASSIO_ALERTES_AUTO = false; out.coupeePage = dire(); delete window.PASSIO_ALERTES_AUTO;
    localStorage.removeItem("passio_alertes_auto_test"); out.automate = dire(); localStorage.setItem("passio_alertes_auto_test", "1");
    Object.defineProperty(window, "Notification", { value: undefined, configurable: true, writable: true }); out.absente = dire();
    return out;
  });
  expect(v).toEqual({ oui: "demander", visiteur: "sans_compte", horsServeur: "sans_compte", refuse: "refuse", deja: "deja", coupee: "coupe", coupeePage: "coupe", automate: "automate", absente: "non_supporte" });
});

test("⑥ elle attend le repos : une fenêtre ouverte la retient ; ouverte ensuite, la carte s'efface puis revient", async ({ page }) => {
  await preparer(page, { iphone: true });
  await page.evaluate(() => openModal("<div>en train de faire autre chose</div>"));
  await demarrer(page);
  await page.waitForTimeout(3500);
  await expect(carte(page)).toHaveCount(0);
  await page.evaluate(() => closeModal());
  await expect(carte(page)).toBeVisible({ timeout: 6000 });
  await page.evaluate(() => openModal("<div>une autre</div>"));
  await expect(carte(page)).toBeHidden({ timeout: 4000 });
  await page.evaluate(() => closeModal());
  await expect(carte(page)).toBeVisible({ timeout: 4000 });
  // Elle ne couvre pas la barre du bas.
  const b = await page.evaluate(() => { const c = document.getElementById("bandeauAlertes").getBoundingClientRect(); const n = [...document.querySelectorAll("#appNavV2, #appNav")].find((x) => x.getClientRects().length).getBoundingClientRect(); return { bas: c.bottom, barre: n.top }; });
  expect(b.bas).toBeLessThanOrEqual(b.barre + 1);
});

test("⑦ la cloche porte le geste : « Activer » pose la question, et la ligne dit le verdict", async ({ page }) => {
  await preparer(page, { delai: 50 });
  await page.evaluate(() => openNotifications());
  const ligne = page.locator("#modalContent > .notif-permission");
  await expect(ligne).toContainText("pas encore activées");
  await ligne.getByRole("button", { name: "Activer" }).click();
  await expect(ligne).toHaveAttribute("data-permission", "granted");
  await expect(ligne).toContainText("autorisées");
  expect(await demandes(page)).toEqual([{ geste: true }]);
});
