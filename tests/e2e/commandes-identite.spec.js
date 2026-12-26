// Commandes d'accueil, de consentement et de récupération reliées par
// écouteurs fixes (2026-12-26).
//
// Quatorze attributs d'événements sont remplacés par des écouteurs posés sur
// le nœud rendu, après chaque rendu :
//   · js/first-run.js : les deux portes (visiteur, session expirée) et la
//     bulle du tour ;
//   · js/app-02e-inscription.js : « J'ai compris » d'Apple déjà pris, la
//     feuille de consentement requis (sortie Apple, CGU, confidentialité,
//     accepter, refuser) et l'œil de la récupération de mot de passe.
// Chaque test vérifie sur le VRAI rendu : aucun attribut de script, UNE action
// par geste (y compris après réouverture), les arguments exacts.
//
// Isolation : `bootOnboarded` (isolation des données distantes par défaut) ;
// le parcours visiteur pose `sansDonneesDistantes` avant sa navigation
// directe. Aucun compte réel, aucun envoi : les actions qui écriraient ou
// déconnecteraient sont remplacées par des enregistreurs.
const { test, expect } = require("@playwright/test");
const { bootOnboarded, sansDonneesDistantes, serviceWorkersHorsWebkit } = require("./app-helper");
const { bootVisiteur } = require("./first-run-helper");

test.use({ serviceWorkers: serviceWorkersHorsWebkit });

// Nombre d'éléments portant un attribut d'événement sous `racine`.
const compterAttributsScript = (sel) => {
  const racine = document.querySelector(sel);
  if (!racine) return -1;
  let n = 0;
  for (const el of [racine, ...racine.querySelectorAll("*")]) {
    for (const a of el.attributes) if (/^on/i.test(a.name)) n++;
  }
  return n;
};

test.describe("Portes de first-run sans script en attribut", () => {
  test("porte visiteur : contexte exact, une action par geste après réouverture", async ({ page }) => {
    await sansDonneesDistantes(page);
    await bootVisiteur(page);
    await page.evaluate(() => {
      window.__frAppels = [];
      for (const nom of ["allerInscription", "allerConnexion", "continuerExploration"]) {
        window.PassioFirstRun[nom] = function () {
          window.__frAppels.push([nom].concat(Array.prototype.slice.call(arguments)));
        };
      }
    });
    for (let tour = 0; tour < 2; tour++) {
      expect(await page.evaluate(() => PassioFirstRun.requireAuthentication("suivre"))).toBe(false);
      await expect(page.locator("#modalContent")).toContainText("Crée ton compte pour suivre cette personne");
      expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);
      const actions = page.locator("#modalContent .fr-gate-actions");
      await actions.getByRole("button", { name: "Créer mon compte" }).click();
      await actions.getByRole("button", { name: "J'ai déjà un compte" }).click();
      await actions.getByRole("button", { name: "Continuer à explorer" }).click();
      await page.evaluate(() => closeModal());
    }
    expect(await page.evaluate(() => window.__frAppels)).toEqual([
      ["allerInscription", "suivre"], ["allerConnexion", "suivre"], ["continuerExploration"],
      ["allerInscription", "suivre"], ["allerConnexion", "suivre"], ["continuerExploration"],
    ]);
  });

  test("porte de session expirée : reconnexion et lecture, un appel par geste", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate(() => {
      window.__reco = 0; window.__fermer = 0;
      window.reconnecterSession = function () { window.__reco++; };
      const vrai = window.closeModal;
      window.closeModal = function () { window.__fermer++; return vrai.apply(this, arguments); };
      window._sessionExpiree = true;
    });
    for (let tour = 0; tour < 2; tour++) {
      expect(await page.evaluate(() => PassioFirstRun.requireAuthentication("publier"))).toBe(false);
      await expect(page.locator("#modalContent")).toContainText("Ta session a expiré");
      expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);
      await page.locator("#modalContent").getByRole("button", { name: "Se reconnecter" }).click();
      await page.locator("#modalContent").getByRole("button", { name: "Continuer en lecture" }).click();
      await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    }
    expect(await page.evaluate(() => ({ reco: window.__reco, fermer: window.__fermer }))).toEqual({ reco: 2, fermer: 2 });
    await page.evaluate(() => { window._sessionExpiree = false; });
  });

  test("bulle du tour : « Compris » et « Ne plus afficher », sans argument, une fois chacun", async ({ page }) => {
    await sansDonneesDistantes(page);
    await bootVisiteur(page);
    await page.getByRole("button", { name: "Choisir mes passions" }).click();
    await page.getByRole("button", { name: "Revoir les repères" }).click();
    await expect(page.locator(".fr-tip")).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(compterAttributsScript, ".fr-tip")).toBe(0);
    await page.evaluate(() => {
      window.__bulle = [];
      for (const nom of ["fermerBulle", "abandonnerTour"]) {
        const vrai = window.PassioFirstRun[nom];
        window.PassioFirstRun[nom] = function () {
          window.__bulle.push([nom, arguments.length]);
          return vrai.apply(this, arguments);
        };
      }
    });
    await page.locator(".fr-tip .fr-tip-ok").click();
    await expect(page.locator(".fr-tip")).toHaveCount(0);

    await page.evaluate(() => PassioFirstRun.relancerTour());
    await expect(page.locator(".fr-tip")).toHaveCount(1, { timeout: 15000 });
    expect(await page.evaluate(compterAttributsScript, ".fr-tip")).toBe(0);
    await page.locator(".fr-tip .fr-tip-skip").click();
    await expect(page.locator(".fr-tip")).toHaveCount(0);
    expect(await page.evaluate(() => window.__bulle)).toEqual([["fermerBulle", 0], ["abandonnerTour", 0]]);
  });
});

test.describe("Commandes d'identité sans script en attribut", () => {
  test.beforeEach(async ({ page }) => {
    await bootOnboarded(page);
  });

  test("Apple déjà pris : « J'ai compris » ferme une fois par geste, à chaque ouverture", async ({ page }) => {
    await page.evaluate(() => {
      window.__fermer = 0;
      const vrai = window.closeModal;
      window.closeModal = function () { window.__fermer++; return vrai.apply(this, arguments); };
    });
    for (let tour = 0; tour < 2; tour++) {
      await page.evaluate(() => _expliquerAppleDejaPris());
      await expect(page.locator("#modalContent")).toContainText("Ton Apple ouvre déjà un autre compte");
      expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);
      await page.locator("#modalContent").getByRole("button", { name: "J’ai compris" }).click();
      await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    }
    expect(await page.evaluate(() => window.__fermer)).toBe(2);
  });

  test("consentement : liens du label sans bascule de la case, une action par bouton", async ({ page }) => {
    await page.evaluate(() => {
      window.__c = [];
      for (const nom of ["abandonnerCompteAppleNeuf", "accepterConsentementRequis", "refuserConsentementRequis", "openTermsOfService", "openPrivacyPolicy"]) {
        window[nom] = function () { window.__c.push([nom, arguments.length]); };
      }
      localStorage.setItem("passio_consentement_requis_v1", "1");
      window._consentementMotif = "apple_neuf";
      ouvrirConsentementRequis();
    });
    const feuille = page.locator("#modalContent");
    await expect(feuille).toContainText("Avant de continuer");
    expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);
    const hashAvant = await page.evaluate(() => location.hash);

    // Case décochée : le lien n'ouvre que son texte, la case reste décochée.
    await feuille.getByRole("link", { name: "conditions générales" }).click();
    await expect(page.locator("#consentRequisCase")).not.toBeChecked();
    // Case cochée : les deux liens la laissent cochée.
    await page.locator("#consentRequisCase").check();
    await feuille.getByRole("link", { name: "conditions générales" }).click();
    await feuille.getByRole("link", { name: "politique de confidentialité" }).click();
    await expect(page.locator("#consentRequisCase")).toBeChecked();
    expect(await page.evaluate(() => location.hash)).toBe(hashAvant);

    await feuille.getByRole("button", { name: "J’ai déjà un compte" }).click();
    await feuille.getByRole("button", { name: "J’accepte et je continue" }).click();
    await feuille.getByRole("button", { name: "Refuser et me déconnecter" }).click();
    expect(await page.evaluate(() => window.__c)).toEqual([
      ["openTermsOfService", 0], ["openTermsOfService", 0], ["openPrivacyPolicy", 0],
      ["abandonnerCompteAppleNeuf", 0], ["accepterConsentementRequis", 0], ["refuserConsentementRequis", 0],
    ]);
    await page.evaluate(() => { localStorage.removeItem("passio_consentement_requis_v1"); closeModal(); });
  });

  test("consentement : réouverture après les CGU, toujours une action par geste", async ({ page }) => {
    await page.evaluate(() => {
      window.__c = [];
      for (const nom of ["accepterConsentementRequis", "refuserConsentementRequis"]) {
        window[nom] = function () { window.__c.push(nom); };
      }
      const vraiCgu = window.openTermsOfService;
      window.openTermsOfService = function () { window.__c.push("openTermsOfService"); return vraiCgu.apply(this, arguments); };
      window._consentementMotif = "sans_trace";
      localStorage.setItem("passio_consentement_requis_v1", "1");
      planifierConsentementRequis();
    });
    const caseAccord = page.locator("#modalContent #consentRequisCase");
    await expect(caseAccord).toBeVisible({ timeout: 10000 });

    // Le lien ouvre les VRAIES CGU, qui remplacent la feuille.
    await page.locator("#modalContent").getByRole("link", { name: "conditions générales" }).click();
    await expect(page.locator("#modalContent")).toContainText("Conditions générales d'utilisation");
    await expect(caseAccord).toHaveCount(0);
    // Fermées autrement que par une réponse : la feuille revient, neuve.
    await page.evaluate(() => closeModal());
    await expect(caseAccord).toBeVisible({ timeout: 10000 });
    expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);

    await caseAccord.check();
    await page.locator("#modalContent").getByRole("button", { name: "J’accepte et je continue" }).click();
    await page.locator("#modalContent").getByRole("button", { name: "Refuser et me déconnecter" }).click();
    await expect(caseAccord).toBeChecked();
    expect(await page.evaluate(() => window.__c)).toEqual(["openTermsOfService", "accepterConsentementRequis", "refuserConsentementRequis"]);
    await page.evaluate(() => { localStorage.removeItem("passio_consentement_requis_v1"); closeModal(); });
  });

  test("récupération : l'œil bascule le champ, reçoit le bon identifiant et le bouton lui-même", async ({ page }) => {
    await page.evaluate(() => {
      window.__oeil = [];
      const vrai = window.togglePwd;
      window.togglePwd = function (id, btn) {
        window.__oeil.push([id, !!btn && btn.classList.contains("pwd-recovery-oeil"), arguments.length]);
        return vrai.apply(this, arguments);
      };
      _showPasswordRecoveryUI();
    });
    const ov = page.locator("#pwdRecoveryOverlay");
    await expect(ov).toBeVisible();
    expect(await page.evaluate(compterAttributsScript, "#pwdRecoveryOverlay")).toBe(0);
    const oeil = ov.getByRole("button", { name: "Afficher ou masquer le mot de passe" });
    await oeil.click();
    await expect(page.locator("#pwdRecoveryInput")).toHaveAttribute("type", "text");
    await oeil.click();
    await expect(page.locator("#pwdRecoveryInput")).toHaveAttribute("type", "password");
    expect(await page.evaluate(() => window.__oeil)).toEqual([
      ["pwdRecoveryInput", true, 2], ["pwdRecoveryInput", true, 2],
    ]);
    await page.evaluate(() => { document.getElementById("pwdRecoveryOverlay").remove(); window._recuperationMotDePasse = false; });
  });
});
