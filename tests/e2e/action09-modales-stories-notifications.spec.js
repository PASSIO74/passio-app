// Modales d'aide, compositeur de story, replis d'image et notifications SANS
// script dans le balisage (CSP, action 09 de l'audit de sécurité).
//
// Les cinq modules `js/app-08a-modales.js`, `app-08b-stories.js`,
// `app-08c-montage-video.js`, `app-08d-stories-proches.js` et
// `app-08e-notifications.js` portaient 17 attributs `on*` : aide et retour,
// limites du pilote, compositeur de story (fonds, saisie, publication),
// replis d'image sur erreur, lignes de notification, demandes d'abonnement et
// de participation (avec arrêt de la remontée), « Fermer ».
//
// Données fictives uniquement : aucune écriture, aucun réseau — les fonctions
// d'action sont remplacées par des enregistreurs.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", (route) => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
});

const DE = `fx-de'1"&<i>`;
const NID = `fx-n'1"<b>&\\2`;
const EV = `fx-ev'3"&<u>`;

const scriptsSous = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s + ", " + s + " *")]
  .flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n)), sel);
const appels = (page) => page.evaluate(() => window.__appels.splice(0));

async function preparer(page) {
  await page.evaluate(() => {
    const csp = document.createElement("meta");
    csp.httpEquiv = "Content-Security-Policy";
    csp.content = "script-src-attr 'none'";
    document.head.append(csp);
    window.__appels = [];
  });
}

test("les cinq modules ne portent plus aucun attribut de script", () => {
  const dossier = path.join(__dirname, "..", "..", "js");
  for (const f of ["app-08a-modales.js", "app-08b-stories.js", "app-08c-montage-video.js", "app-08d-stories-proches.js", "app-08e-notifications.js"]) {
    const src = fs.readFileSync(path.join(dossier, f), "utf8");
    expect(src.match(/\son[a-z]+=\\?["']/g), f).toBeNull();
  }
});

test.describe("Modales, stories et notifications sans script dans le HTML", () => {
  test("aide et retour, limites du pilote : un clic = un appel, même après réouverture ; clavier conservé", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(() => {
      window.openPrivacyPolicy = () => window.__appels.push("confidentialite");
      window.saveFeedback = () => window.__appels.push("envoyer");
    });
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => feedbackModal());
      expect(await scriptsSous(page, "#modalContent")).toEqual([]);
      await page.getByRole("button", { name: "Tes données et la confidentialité" }).click();
      await page.getByRole("button", { name: "Envoyer (s'ouvre dans ta messagerie)" }).click();
      expect(await appels(page)).toEqual(["confidentialite", "envoyer"]);
    }

    // Ouvertures successives : l'aide ouvre les limites dans la même fenêtre.
    await page.evaluate(() => feedbackModal());
    await page.getByRole("button", { name: "Ce que cette version pilote fait (et ne fait pas)" }).click();
    await expect(page.locator("#modalContent .modal-title")).toHaveText("Limites de cette version pilote");
    expect(await scriptsSous(page, "#modalContent")).toEqual([]);

    const lien = page.locator('#modalContent [data-limites="confidentialite"]');
    await expect(lien).toHaveAttribute("role", "button");
    await expect(lien).toHaveAttribute("tabindex", "0");
    await lien.focus();
    await page.keyboard.press("Enter");
    expect(await appels(page)).toEqual(["confidentialite"]);
    await lien.click();
    expect(await appels(page)).toEqual(["confidentialite"]);

    await page.locator("#modalContent").getByRole("button", { name: "Compris", exact: true }).click();
    await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  });

  test("compositeur de story : fond, aperçu et publication reliés une fois par ouverture", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(() => { window.publishStoryFromComposer = () => window.__appels.push("publier"); });
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => openStoryComposer());
      expect(await scriptsSous(page, "#modalContent")).toEqual([]);
      await page.getByRole("button", { name: "Fond 3" }).click();
      await expect(page.locator("#modalContent .story-bg-swatch.active")).toHaveCount(1);
      await expect(page.getByRole("button", { name: "Fond 3" })).toHaveClass(/active/);
      const fond = await page.evaluate(() => [_storyBg, STORY_BGS[2]]);
      expect(fond[0]).toBe(fond[1]);
      await page.locator("#storyComposeText").fill("Sortie <b>fictive</b>");
      await expect(page.locator("#storyPreviewText")).toHaveText("Sortie <b>fictive</b>");
      await page.getByRole("button", { name: "Publier ma story" }).click();
      expect(await appels(page)).toEqual(["publier"]);
    }
  });

  test("repli d'image : appliqué si l'image a déjà échoué avant la liaison, et sur un échec ultérieur", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    const r = await page.evaluate(async () => {
      const casse = "data:image/png;base64,AAAA";
      const attendreErreur = (img) => new Promise((ok) => { if (img.complete) ok(); else img.addEventListener("error", ok, { once: true }); });
      const a = document.createElement("img"); a.src = casse; document.body.appendChild(a);
      await attendreErreur(a);
      _passioRepliImage(a, (el) => { el.style.display = "none"; });
      const b = document.createElement("img"); document.body.appendChild(b);
      _passioRepliImage(b, (el) => el.remove());
      const avant = b.isConnected;
      b.src = casse;
      await new Promise((ok) => setTimeout(ok, 300));
      return { a: a.style.display, avant, b: b.isConnected, attrA: a.hasAttribute("onerror") };
    });
    expect(r).toEqual({ a: "none", avant: true, b: false, attrA: false });
  });

  test("notifications : ligne, demandes et Fermer — sans remontée, sans doublon après actualisation", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(({ de, nid, ev }) => {
      window._canManageEvent = () => true;
      window._findCanonicalEvent = (id) => (id === ev ? { id: ev, title: "Sortie fictive" } : null);
      window.clickNotif = (id) => window.__appels.push(["ligne", id]);
      window.accepterDemandeAbonnement = (a, b) => window.__appels.push(["accepter", a, b]);
      window.refuserDemandeAbonnement = (a, b) => window.__appels.push(["refuser", a, b]);
      window.repondreDemandeParticipation = (e, a, b, ok) => window.__appels.push(["participation", e, a, b, ok]);
      window.__fenetre = 0;
      window.addEventListener("click", () => { window.__fenetre++; });
      state.notifications = [
        { id: nid, kind: "follow_request", fromId: de, text: "demande à te suivre", createdAt: Date.now(), unread: true },
        { id: "fx-n2", kind: "event_join", fromId: de, refId: ev, text: "demande", createdAt: Date.now(), unread: true, fromSupabase: true },
        { id: "fx-n3", kind: "comment", fromId: "system", text: "Simple", createdAt: Date.now(), unread: false },
      ];
      openNotifications();
      // Un fragment de même apparence hors de la liste reste sans effet.
      const copie = document.querySelector("#modalContent > .notif-list").cloneNode(true);
      document.body.appendChild(copie);
      copie.querySelector(".notif-text").click();
      copie.querySelector("button[data-notif-demande]").click();
      copie.remove();
    }, { de: DE, nid: NID, ev: EV });
    expect(await appels(page)).toEqual([]);
    expect(await scriptsSous(page, "#modalContent")).toEqual([]);

    for (let i = 0; i < 2; i++) {
      const lignes = page.locator("#modalContent .notif-row");
      await expect(lignes).toHaveCount(3);
      await expect(lignes.nth(0)).toHaveAttribute("data-clavier", "1");
      await expect(lignes.nth(2)).toHaveAttribute("role", "button");
      await expect(lignes.nth(2)).toHaveAttribute("tabindex", "0");

      await page.evaluate(() => { window.__fenetre = 0; });
      await lignes.nth(0).getByRole("button", { name: "Accepter" }).click();
      await lignes.nth(0).getByRole("button", { name: "Refuser" }).click();
      await lignes.nth(1).getByRole("button", { name: "Valider" }).click();
      await lignes.nth(1).getByRole("button", { name: "Refuser" }).click();
      expect(await appels(page)).toEqual([
        ["accepter", DE, NID], ["refuser", DE, NID],
        ["participation", EV, DE, "fx-n2", true], ["participation", EV, DE, "fx-n2", false],
      ]);
      expect(await page.evaluate(() => window.__fenetre)).toBe(0);

      await lignes.nth(0).locator(".notif-text").click();
      await lignes.nth(2).focus();
      await page.keyboard.press("Enter");
      expect(await appels(page)).toEqual([["ligne", NID], ["ligne", "fx-n3"]]);

      // Actualisation de la liste en place (même chemin que la résolution des noms).
      await page.evaluate(() => { document.querySelector("#modalContent .notif-list").innerHTML = _notifListHtml(state.notifications); });
    }

    // La croix commune porte aussi le nom « Fermer » : on vise le bouton du pied.
    await page.locator('#modalContent > .notif-pied > button[data-notif-fermer="1"]').click();
    await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    expect(await appels(page)).toEqual([]);
  });
});
