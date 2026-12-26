// Fenêtres des paramètres, du compte et de la confidentialité : commandes
// reliées par écouteurs fixes, sans script en attribut (2026-12-26).
//
// Les 22 boutons des fenêtres de js/app-02d-parametres.js (notifications,
// confidentialité, vidéos et données, à propos, déconnexion, changement de
// compte, mot de passe, suppression, politique, CGU, mentions légales, crédits)
// ne portent plus d'`onclick` : chaque rendu tire un jeton, marque ses boutons,
// et `_lierCommandesParametres` relie chaque marque trouvée EXACTEMENT une fois
// à une fonction fixe du code, puis retire la marque.
//
// La page tourne sous `script-src-attr 'none'` : un attribut de script oublié
// serait un bouton mort, et on le verrait. On mesure des GESTES (clic, clavier),
// une action par geste, y compris après réouverture.
//
// Isolation : `bootOnboarded` (données distantes coupées), tout hôte non local
// refusé, WebSocket fermé. Les opérations de compte, de permission, de
// sauvegarde, d'export, de suppression et de déconnexion sont remplacées par
// des enregistreurs : aucune vraie opération, aucune donnée réelle.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  // Une éventuelle requête non couverte ne sort jamais du serveur local.
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
  // Crédits fictifs : la fenêtre se remplit sans lire le vrai fichier.
  await page.route("**/data/passions-photos-credits.json", route => route.fulfill({
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify({ photos: { passion_fictive: ["Fichier fictif.jpg", "Auteur fictif", "CC BY 4.0"] } }),
  }));
  await bootOnboarded(page);
  await page.evaluate(() => {
    const meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "script-src-attr 'none'";
    document.head.append(meta);

    window.__appels = [];
    const noter = nom => function () { window.__appels.push([nom, ...Array.from(arguments)]); };
    // Compte, permission, sauvegarde, export, suppression : enregistreurs seuls.
    for (const nom of ["_notifAutoriser", "requestCallNotifications", "savePrivacySettings", "saveContentSettings",
      "exporterMesDonnees", "doChangePassword", "doDeleteAccount"]) window[nom] = noter(nom);
    window._cpMasquerMotDePasseActuelSiAbsent = async function () {};
    window.doLogout = function (mode) {
      const ouverte = document.getElementById("modalBackdrop").classList.contains("active");
      window.__appels.push(["doLogout", mode, ouverte ? "fenêtre ouverte" : "fenêtre fermée"]);
    };
    if (window.PassioFirstRun) window.PassioFirstRun.estVisiteur = () => false;
    // Navigation entre fenêtres : vraie, mais comptée.
    const vraiFermer = window.closeModal;
    window.closeModal = function () { window.__appels.push(["closeModal"]); return vraiFermer.apply(this, arguments); };
    for (const nom of ["openLegalNotice", "openCreditsPhotosPassions"]) {
      const vrai = window[nom];
      window[nom] = function () { window.__appels.push([nom, arguments.length]); return vrai.apply(this, arguments); };
    }
  });
});

const relever = page => page.evaluate(() => { const a = window.__appels; window.__appels = []; return a; });

// Attributs de script et marques non consommées sous la fenêtre courante.
const etatFenetre = page => page.evaluate(() => {
  const racine = document.getElementById("modalContent");
  const attributs = [];
  for (const el of [racine, ...racine.querySelectorAll("*")]) {
    for (const a of el.getAttributeNames()) if (/^on/i.test(a)) attributs.push(el.tagName + "." + a);
  }
  return { attributs, marques: racine.querySelectorAll("[data-commande-parametres]").length };
});

const exact = texte => new RegExp("^\\s*" + texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$");
const commande = (page, texte) => page.locator("#modalContent button.btn").filter({ hasText: exact(texte) });

const FERMER = [["closeModal"]];
const DECONNEXION = [["closeModal"], ["doLogout", "signin", "fenêtre fermée"]];

// Ouverture, libellé, attendu, identifiant et type à préserver.
const COMMANDES = [
  ["openNotifSettings()", "Autoriser les notifications", [["_notifAutoriser"]], "notifAutoriser", "button"],
  ["openNotifSettings()", "Fermer", FERMER],
  ["openPrivacySettings()", "Sauvegarder", [["savePrivacySettings"]]],
  ["openPrivacySettings()", "Exporter mes données (JSON)", [["exporterMesDonnees"]], "privExporter", "button"],
  ["openContentSettings()", "Sauvegarder", [["saveContentSettings"]]],
  ["openAbout()", "Mentions légales", [["openLegalNotice", 0]]],
  ["openAbout()", "Fermer", FERMER],
  ["openLogoutConfirm()", "Annuler", FERMER],
  ["openLogoutConfirm()", "Se déconnecter", DECONNEXION],
  ["openAccountSwitch()", "Annuler", FERMER],
  ["openAccountSwitch()", "Continuer", DECONNEXION],
  ["openChangePassword()", "Annuler", FERMER],
  ["openChangePassword()", "Valider", [["doChangePassword"]], "cpBtn"],
  ["openDeleteAccountConfirm()", "Télécharger mes données", [["exporterMesDonnees"]], "privExporter", "button"],
  ["openDeleteAccountConfirm()", "Annuler", FERMER],
  ["openDeleteAccountConfirm()", "Supprimer", [["doDeleteAccount"]]],
  ["openPrivacyPolicy()", "J'ai compris", FERMER],
  ["openTermsOfService()", "Mentions légales", [["openLegalNotice", 0]]],
  ["openTermsOfService()", "J'ai compris", FERMER],
  ["openLegalNotice()", "Crédits photos", [["openCreditsPhotosPassions", 0]]],
  ["openLegalNotice()", "Fermer", FERMER],
  ["openCreditsPhotosPassions()", "Retour", [["openLegalNotice", 0]]],
];

test("la page refuse bien les attributs de script", async ({ page }) => {
  const fuite = await page.evaluate(() => {
    const b = document.createElement("button");
    b.setAttribute("onclick", "window.__fuite = 1");
    document.body.append(b);
    b.click();
    b.remove();
    return window.__fuite;
  });
  expect(fuite).toBeUndefined();
});

test("les 22 commandes : une action par geste, à chaque réouverture, identifiants conservés", async ({ page }) => {
  expect(COMMANDES).toHaveLength(22);
  await page.evaluate(() => { window._etatPermissionNotif = () => "default"; });
  for (const [ouvrir, libelle, attendu, id, type] of COMMANDES) {
    for (let tour = 1; tour <= 2; tour++) {
      await page.evaluate(() => { if (document.getElementById("modalBackdrop").classList.contains("active")) closeModal(); });
      await page.evaluate(ouvrir);
      await relever(page);
      expect(await etatFenetre(page), ouvrir + " · tour " + tour).toEqual({ attributs: [], marques: 0 });
      const bouton = commande(page, libelle);
      await expect(bouton, ouvrir + " › " + libelle).toHaveCount(1);
      expect(await bouton.evaluate(b => b.localName)).toBe("button");
      if (id) await expect(bouton).toHaveAttribute("id", id);
      if (type) await expect(bouton).toHaveAttribute("type", type);
      await bouton.click();
      expect(await relever(page), ouvrir + " › " + libelle + " · tour " + tour).toEqual(attendu);
    }
  }
});

test("notifications : chaque état de permission, le bouton d'autorisation seulement quand il sert", async ({ page }) => {
  for (const etat of ["granted", "denied", "absent", "default"]) {
    for (let tour = 1; tour <= 2; tour++) {
      await page.evaluate(e => { window._etatPermissionNotif = () => e; openNotifSettings(); }, etat);
      await relever(page);
      await expect(page.locator("#modalContent [data-notif-perm]")).toHaveAttribute("data-notif-perm", etat);
      expect(await etatFenetre(page)).toEqual({ attributs: [], marques: 0 });
      await expect(page.locator("#modalContent #notifAutoriser")).toHaveCount(etat === "default" ? 1 : 0);
      if (etat === "default") {
        await page.locator("#modalContent #notifAutoriser").click();
        expect(await relever(page)).toEqual([["_notifAutoriser"]]);
      }
      await commande(page, "Fermer").click();
      expect(await relever(page)).toEqual(FERMER);
      await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    }
  }
});

test("clavier et focus : Entrée et Espace déclenchent une seule fois, le focus entre dans la fenêtre", async ({ page }) => {
  await page.evaluate(() => openLogoutConfirm());
  expect(await page.evaluate(() => document.getElementById("modalContent").contains(document.activeElement))).toBe(true);
  await relever(page);
  await commande(page, "Se déconnecter").focus();
  await page.keyboard.press("Enter");
  expect(await relever(page)).toEqual(DECONNEXION);

  await page.evaluate(() => openPrivacySettings());
  await relever(page);
  await page.locator("#modalContent #privExporter").focus();
  await page.keyboard.press(" ");
  expect(await relever(page)).toEqual([["exporterMesDonnees"]]);
  await commande(page, "Sauvegarder").focus();
  await page.keyboard.press("Enter");
  expect(await relever(page)).toEqual([["savePrivacySettings"]]);
});

test("aller et retour : à propos, mentions légales, crédits, retour ; CGU vers mentions", async ({ page }) => {
  const titre = page.locator("#modalContent .modal-title").first();
  await page.evaluate(() => openAbout());
  await relever(page);
  await commande(page, "Mentions légales").click();
  await expect(titre).toHaveText("Mentions légales");
  await commande(page, "Crédits photos").click();
  await expect(titre).toHaveText("Crédits photos");
  await expect(page.locator("#creditsPhotosPassions")).toContainText("Auteur fictif");
  await commande(page, "Retour").click();
  await expect(titre).toHaveText("Mentions légales");
  expect(await etatFenetre(page)).toEqual({ attributs: [], marques: 0 });
  await commande(page, "Fermer").click();
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  expect(await relever(page)).toEqual([
    ["openLegalNotice", 0], ["openCreditsPhotosPassions", 0], ["openLegalNotice", 0], ["closeModal"],
  ]);

  await page.evaluate(() => openTermsOfService());
  await relever(page);
  await commande(page, "Mentions légales").click();
  await expect(titre).toHaveText("Mentions légales");
  expect(await relever(page)).toEqual([["openLegalNotice", 0]]);
});

test("une commande ajoutée au contenu libre n'est jamais reliée", async ({ page }) => {
  // ① Un texte qui imite les marques (jeton deviné) et un attribut de script.
  await page.evaluate(() => {
    const vrai = window.passioTexteMentionsLegales;
    window.passioTexteMentionsLegales = function () {
      return vrai.apply(this, arguments) +
        '<p><button type="button" class="btn" data-commande-parametres="cp1x0-fermer" onclick="closeModal()">Intrus A</button>' +
        '<button type="button" class="btn" data-commande-parametres="cp2x0-credits">Intrus B</button></p>';
    };
    openLegalNotice();
  });
  await relever(page);
  await commande(page, "Intrus A").click();
  await commande(page, "Intrus B").click();
  expect(await relever(page)).toEqual([]);
  await expect(page.locator("#modalBackdrop")).toHaveClass(/active/);
  await commande(page, "Fermer").click();
  expect(await relever(page)).toEqual(FERMER);

  // ② Même jeton que la fenêtre : la marque en double n'est reliée NULLE PART.
  await page.evaluate(() => {
    window._jetonCommandesParametres = () => "fixe";
    window.passioTexteMentionsLegales = function () {
      return '<p><button type="button" class="btn" data-commande-parametres="fixe-credits">Intrus C</button></p>';
    };
    openLegalNotice();
  });
  await relever(page);
  await commande(page, "Intrus C").click();
  await commande(page, "Crédits photos").click();
  expect(await relever(page)).toEqual([]);
  // La commande sans double, elle, reste reliée.
  await commande(page, "Fermer").click();
  expect(await relever(page)).toEqual(FERMER);

  // ③ Après le rendu, plus aucune marque à recopier : un bouton ajouté ensuite
  //    dans une zone de texte reste inerte, le vrai « Retour » agit une fois.
  await page.evaluate(() => openCreditsPhotosPassions());
  await expect(page.locator("#creditsPhotosPassions")).toContainText("Auteur fictif");
  await relever(page);
  expect(await etatFenetre(page)).toEqual({ attributs: [], marques: 0 });
  await page.evaluate(() => {
    const zone = document.getElementById("creditsPhotosPassions");
    zone.insertAdjacentHTML("beforeend",
      '<button type="button" class="btn" data-commande-parametres="fixe-retour">Intrus D</button>');
  });
  await commande(page, "Intrus D").click();
  expect(await relever(page)).toEqual([]);
  await commande(page, "Retour").click();
  expect(await relever(page)).toEqual([["openLegalNotice", 0]]);
});
