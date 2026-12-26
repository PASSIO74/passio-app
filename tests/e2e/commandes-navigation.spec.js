// Commandes de navigation, de profil et de panneaux du HTML initial, liées
// sans attribut d'événement. Doublures locales : aucune action réelle.
const { test, expect } = require("@playwright/test");
const { bootOnboarded, sansDonneesDistantes } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  // Une éventuelle requête non couverte ne sort jamais du serveur local.
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
});

// Identifiant, type d'événement, élément natif, fonction et arguments attendus.
// $bouton désigne l'élément sur lequel l'événement est émis ; $valeur sa valeur.
// Une fonction null signale le bandeau hors ligne, masqué sans fonction.
const COMMANDES = [
  ["lienEvitementNavigation", "click", "button", "allerA", "navigation"],
  ["lienEvitementContenu", "click", "button", "allerA", "contenu"],
  ["landingLangueBtn", "click", "button", "ouvrirChoixLangue"],
  ["landingCreerCompteBtn", "click", "button", "exitLandingAsAuth", "signup"],
  ["landingConnexionBtn", "click", "button", "exitLandingAsAuth", "signin"],
  ["storyViewerFermerBtn", "click", "button", "closeStoryViewer"],
  ["fermerPassionManager", "click", "button", "closePassionManager"],
  ["aidePassionManager", "click", "button", "openPassionsAide"],
  ["profileTabPosts", "click", "button", "switchProfileTab", "posts", "$bouton"],
  ["profileTabPhotos", "click", "button", "switchProfileTab", "photos", "$bouton"],
  ["profileTabVideos", "click", "button", "switchProfileTab", "videos", "$bouton"],
  ["profileTabBobines", "click", "button", "switchProfileTab", "bobines", "$bouton"],
  ["profileTabAudio", "click", "button", "switchProfileTab", "audio", "$bouton"],
  ["postPassion", "change", "select", "onStudioPassionChange"],
  ["studioPassionBtn", "click", "button", "ouvrirRecherchePassionStudio"],
  ["convGlobalSearch", "input", "input", "_globalMsgSearch", "$valeur"],
  ["convGlobalSearchClear", "click", "button", "_effacerRechercheMessages"],
  ["offlineBannerFermerBtn", "click", "button", null],
  ["postDetailFermerBtn", "click", "button", "closePost"],
  ["eventDetailRetourBtn", "click", "button", "closeEventDetail"],
  ["tourQuitterBtn", "click", "button", "endTour"],
  ["tourNextBtn", "click", "button", "tourNext"],
  ["convSettingsRetourBtn", "click", "button", "closeConvSettings"],
  ["convFilesRetourBtn", "click", "button", "closeConvFiles"],
  ["btnAttach", "click", "button", "toggleAttachMenu"],
  ["btnEmoji", "click", "button", "toggleEmojiPanel"],
];

test("les 26 commandes de navigation sans attribut appellent une seule fois la bonne action", async ({ page }) => {
  await bootOnboarded(page);
  expect(COMMANDES).toHaveLength(26);
  expect(new Set(COMMANDES.map(([id]) => id)).size).toBe(26);
  const erreurs = await page.evaluate(commandes => {
    const erreurs = [];
    let appels, bouton;
    const noms = new Set(commandes.map(c => c[3]).filter(Boolean));
    for (const nom of noms) {
      if (typeof window[nom] !== "function") throw new Error("Action absente " + nom);
      window[nom] = (...args) => {
        appels.push([nom, ...args.map(a => a === bouton ? "$bouton" :
          bouton.value !== undefined && bouton.localName === "input" && a === bouton.value ? "$valeur" :
          a && typeof a === "object" ? "objet inattendu" : a)]);
      };
    }
    const bandeau = document.getElementById("offlineBanner");
    for (const [id, type, balise, nom, ...args] of commandes) {
      const liste = document.querySelectorAll("#" + id);
      if (liste.length !== 1) { erreurs.push([id, "nombre de cibles", liste.length]); continue; }
      bouton = liste[0];
      if (bouton.getAttributeNames().some(a => /^on/i.test(a))) erreurs.push([id, "attribut restant"]);
      if (bouton.localName !== balise) erreurs.push([id, "élément natif perdu", bouton.localName]);
      // Le nœud lié au chargement est toujours celui du document.
      if (bouton.dataset.commandeFixe !== "1") erreurs.push([id, "liaison absente ou nœud reconstruit"]);
      if (id === "convGlobalSearch") bouton.value = "skate";
      const attendu = nom ? [[nom, ...args]] : [];
      for (let tour = 1; tour <= 2; tour++) {
        appels = [];
        if (!nom) bandeau.style.display = "flex";
        bouton.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
        if (JSON.stringify(appels) !== JSON.stringify(attendu)) erreurs.push({ id, tour, attendu, appels });
        if (!nom && bandeau.style.display !== "none") erreurs.push({ id, tour, bandeau: bandeau.style.display });
      }
    }
    return erreurs;
  }, COMMANDES);
  expect(erreurs).toEqual([]);
});

test("la langue est disponible au clavier dans une page sans les lots applicatifs", async ({ page }) => {
  const fs = require("node:fs");
  const path = require("node:path");
  const fichier = nom => fs.readFileSync(path.resolve(__dirname, "../..", nom), "utf8");
  const bouton = fichier("index.html").match(/<button[^>]+id="landingLangueBtn"[^>]*>.*?<\/button>/);
  expect(bouton).toBeTruthy();
  await page.route("**/accueil-langue", route => route.fulfill({
    contentType: "text/html; charset=utf-8",
    headers: { "Content-Security-Policy": "script-src-attr 'none'" },
    body: '<!doctype html><html lang="fr"><head><script src="/js/i18n.js"></script></head><body>' + bouton[0] + '</body></html>'
  }));
  await page.route("**/js/i18n.js", route => route.fulfill({
    contentType: "text/javascript; charset=utf-8", body: fichier("js/i18n.js")
  }));
  await sansDonneesDistantes(page);
  await page.goto("/accueil-langue");
  await page.locator("#landingLangueBtn").press("Enter");
  await expect(page.locator(".langue-feuille-fond")).toHaveCount(1);
  await expect(page.locator(".langue-feuille")).toBeVisible();
});
