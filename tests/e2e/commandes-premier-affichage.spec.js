// Commandes du premier affichage reliées par écouteurs fixes (2026-12-26).
//
// Cinq attributs d'événements créés à l'exécution sont remplacés par des
// écouteurs posés sur le nœud rendu :
//   · la tuile « Suivis » du rail du Fil (clic + erreur de sa photo) ;
//   · le bouton « Chercher » de la rangée de passions de Rencontrer ;
//   · le bouton « Ajouter » du rail du Profil (cas vide compris) ;
//   · la croix injectée par `openModal`.
// Chaque test vérifie : aucun attribut de script sur le nœud, UN appel par
// geste, et pas de double liaison après un repeint (réutilisation ou
// reconstruction du nœud).
//
// Isolation : `bootOnboarded` seul (isolation des données distantes par
// défaut), aucune navigation directe, aucun compte réel.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.describe("Commandes du premier affichage sans script en attribut", () => {
  test.beforeEach(async ({ page }) => {
    await bootOnboarded(page);
  });

  test("tuile « Suivis » : clic réel, un appel par geste, réutilisation et reconstruction du rail", async ({ page }) => {
    const r = await page.evaluate(() => {
      window.__nSuivis = 0;
      window.toggleFeedFollowing = function () { window.__nSuivis++; };
      const box = document.getElementById("profileStrip");
      box._lastHtml = null;
      renderProfileStrip();
      const tuile = box.querySelector('[data-passion-tile="__suivis__"]');
      return {
        tuile: !!tuile,
        attributs: tuile ? tuile.querySelectorAll("[onclick],[onerror]").length + (tuile.hasAttribute("onclick") ? 1 : 0) : -1,
        role: tuile && tuile.getAttribute("role"),
        tabindex: tuile && tuile.getAttribute("tabindex"),
      };
    });
    expect(r.tuile).toBe(true);
    expect(r.attributs).toBe(0);
    expect(r.role).toBe("button");
    expect(r.tabindex).toBe("0");

    const tuile = page.locator('#profileStrip [data-passion-tile="__suivis__"]');
    await tuile.click();
    expect(await page.evaluate(() => window.__nSuivis)).toBe(1);

    // Rail réutilisé tel quel (`_lastHtml` inchangé) : même nœud, pas de seconde liaison.
    const reutilise = await page.evaluate(() => {
      const box = document.getElementById("profileStrip");
      const avant = box.querySelector('[data-passion-tile="__suivis__"]');
      renderProfileStrip();
      renderProfileStrip();
      const apres = box.querySelector('[data-passion-tile="__suivis__"]');
      apres.click();
      return { meme: avant === apres, n: window.__nSuivis };
    });
    expect(reutilise.meme).toBe(true);
    expect(reutilise.n).toBe(2);

    // Rail reconstruit : nœud neuf, une liaison neuve, toujours un appel par clic.
    const reconstruit = await page.evaluate(() => {
      const box = document.getElementById("profileStrip");
      const avant = box.querySelector('[data-passion-tile="__suivis__"]');
      box._lastHtml = null;
      renderProfileStrip();
      const apres = box.querySelector('[data-passion-tile="__suivis__"]');
      apres.click();
      return { neuf: avant !== apres, n: window.__nSuivis, attr: apres.hasAttribute("onclick") };
    });
    expect(reconstruit.neuf).toBe(true);
    expect(reconstruit.attr).toBe(false);
    expect(reconstruit.n).toBe(3);

    // Clavier : le délégué unique d'app-08 active la tuile UNE fois.
    await tuile.focus();
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => window.__nSuivis)).toBe(4);
  });

  test("tuile « Suivis » : le vrai geste bascule l'état sauvegardé", async ({ page }) => {
    const avant = await page.evaluate(() => state.feedFollowingOn !== false);
    await page.locator('#profileStrip [data-passion-tile="__suivis__"]').click();
    await expect.poll(() => page.evaluate(() => state.feedFollowingOn !== false)).toBe(!avant);
    await page.locator('#profileStrip [data-passion-tile="__suivis__"]').click();
    await expect.poll(() => page.evaluate(() => state.feedFollowingOn !== false)).toBe(avant);
  });

  test("tuile « Suivis » : une photo en erreur est masquée, sans attribut, à chaque reconstruction", async ({ page }) => {
    const r = await page.evaluate(() => {
      const box = document.getElementById("profileStrip");
      const out = [];
      for (let i = 0; i < 2; i++) {
        box._lastHtml = null;
        renderProfileStrip();
        const img = box.querySelector('[data-passion-tile="__suivis__"] img.profile-tile-photo');
        if (!img) { out.push(null); continue; }
        const avantErreur = img.style.visibility;
        img.dispatchEvent(new Event("error"));
        const apresErreur = img.style.visibility;
        // Une seconde erreur ne relance rien et ne lève pas.
        img.dispatchEvent(new Event("error"));
        out.push({ avantErreur, apresErreur, attr: img.hasAttribute("onerror"), display: img.style.display });
      }
      // Les autres tuiles sont elles aussi reliées, sans gestionnaire dans le HTML.
      const autres = [...box.querySelectorAll('[data-passion-tile]:not([data-passion-tile="__suivis__"])')];
      const autresImg = autres.map((t) => t.querySelector("img.profile-tile-photo")).filter(Boolean);
      return {
        out,
        autresAvecPhoto: autresImg.length,
        autresAvecAttr: autresImg.filter((i) => i.hasAttribute("onerror")).length,
        autresTuilesAvecClic: autres.filter((t) => t.hasAttribute("onclick")).length,
        autresTuiles: autres.length,
      };
    });
    for (const o of r.out) {
      expect(o).not.toBeNull();
      expect(o.avantErreur).not.toBe("hidden");
      expect(o.apresErreur).toBe("hidden");
      expect(o.attr).toBe(false);
      expect(o.display).not.toBe("none");
    }
    expect(r.autresTuiles).toBeGreaterThan(0);
    expect(r.autresAvecAttr).toBe(0);
    expect(r.autresTuilesAvecClic).toBe(0);
  });

  test("« Chercher » de Rencontrer : un appel par clic, rangée en place ou déplacée", async ({ page }) => {
    await page.evaluate(() => goTo("irl"));
    const r = await page.evaluate(() => {
      window.__nChercher = 0;
      window.ouvrirRecherchePassionIRL = function () { window.__nChercher++; };
      renderIrlPassionTiles();
      const row = document.getElementById("irlPassionRow");
      const b1 = row && row.querySelector(".psel-tile-chercher");
      if (!b1) return { present: false };
      const attr1 = b1.hasAttribute("onclick");
      b1.click();
      const n1 = window.__nChercher;
      // Repeint : bouton neuf, une seule liaison.
      renderIrlPassionTiles();
      const b2 = row.querySelector(".psel-tile-chercher");
      b2.click();
      const n2 = window.__nChercher;
      // Rangée DÉPLACÉE ailleurs dans le document (comme le fait UI-4A5), puis repeinte.
      const hote = document.createElement("div");
      document.body.appendChild(hote);
      const parent = row.parentNode, suivant = row.nextSibling;
      hote.appendChild(row);
      renderIrlPassionTiles();
      const b3 = row.querySelector(".psel-tile-chercher");
      b3.click();
      const n3 = window.__nChercher;
      const attr3 = b3.hasAttribute("onclick");
      if (parent) parent.insertBefore(row, suivant);
      hote.remove();
      return { present: true, attr1, attr3, n1, n2, n3, neuf: b1 !== b2 };
    });
    expect(r.present).toBe(true);
    expect(r.attr1).toBe(false);
    expect(r.attr3).toBe(false);
    expect(r.neuf).toBe(true);
    expect(r.n1).toBe(1);
    expect(r.n2).toBe(2);
    expect(r.n3).toBe(3);
  });

  test("« Ajouter » du Profil : un appel par clic, rail réutilisé, reconstruit et vide", async ({ page }) => {
    await page.evaluate(() => goTo("profiles"));
    const prep = await page.evaluate(() => {
      window.__nAjout = 0;
      window.openCreateProfile = function () { window.__nAjout++; };
      const rail = renderProfilePassionRail();
      const btn = rail && rail.querySelector(":scope > .profile-passion-add");
      return { rail: !!rail, btn: !!btn, attr: btn ? btn.hasAttribute("onclick") : null };
    });
    expect(prep.rail).toBe(true);
    expect(prep.btn).toBe(true);
    expect(prep.attr).toBe(false);

    await page.locator("#v9ProfilePassions > .profile-passion-add").click();
    expect(await page.evaluate(() => window.__nAjout)).toBe(1);

    const r = await page.evaluate(() => {
      const rail = document.getElementById("v9ProfilePassions");
      // Signature inchangée : rail rendu sans réécriture, même bouton.
      const b1 = rail.querySelector(":scope > .profile-passion-add");
      renderProfilePassionRail();
      renderProfilePassionRail();
      const b2 = rail.querySelector(":scope > .profile-passion-add");
      b2.click();
      const nReutilise = window.__nAjout;
      // Reconstruction forcée : bouton neuf.
      rail.removeAttribute("data-v9-sig");
      renderProfilePassionRail();
      const b3 = rail.querySelector(":scope > .profile-passion-add");
      b3.click();
      const nReconstruit = window.__nAjout;
      // Cas vide : aucune passion vivante.
      const vraies = window.passionsVivantes;
      window.passionsVivantes = function () { return []; };
      let vide;
      try {
        renderProfilePassionRail();
        renderProfilePassionRail();
        const b4 = rail.querySelector(":scope > .profile-passion-add");
        const enVide = rail.getAttribute("data-v9-sig") === "vide";
        b4.click();
        vide = { enVide, attr: b4.hasAttribute("onclick"), n: window.__nAjout };
      } finally {
        window.passionsVivantes = vraies;
      }
      return { meme: b1 === b2, nReutilise, neuf: b2 !== b3, attr3: b3.hasAttribute("onclick"), nReconstruit, vide };
    });
    expect(r.meme).toBe(true);
    expect(r.nReutilise).toBe(2);
    expect(r.neuf).toBe(true);
    expect(r.attr3).toBe(false);
    expect(r.nReconstruit).toBe(3);
    expect(r.vide.enVide).toBe(true);
    expect(r.vide.attr).toBe(false);
    expect(r.vide.n).toBe(4);
  });

  test("croix d'openModal : ferme en un appel, ne lie jamais un nœud du contenu libre", async ({ page }) => {
    await page.evaluate(() => {
      window.__nFermer = 0;
      // Compteur SANS l'effet : une vraie fermeture recule l'historique, et un
      // rappel par `popstate` fausserait le compte. L'effet réel est vérifié à la fin.
      window.__vraieFermeture = window.closeModal;
      window.closeModal = function () { window.__nFermer++; };
      openModal('<h2 class="modal-title">Essai</h2><div class="libre"><button type="button" class="modal-close" id="fauxCroix">x</button></div>');
    });
    const etat = await page.evaluate(() => {
      const c = document.getElementById("modalContent");
      const croix = c.firstElementChild;
      return {
        estCroix: croix.classList.contains("modal-close"),
        attr: croix.hasAttribute("onclick"),
        aria: croix.getAttribute("aria-label"),
      };
    });
    expect(etat.estCroix).toBe(true);
    expect(etat.attr).toBe(false);
    expect(etat.aria).toBe("Fermer");

    // Le faux bouton du contenu libre ne reçoit AUCUNE liaison.
    const faux = await page.evaluate(() => {
      document.getElementById("fauxCroix").click();
      return { n: window.__nFermer, ouverte: document.getElementById("modalBackdrop").classList.contains("active") };
    });
    expect(faux.n).toBe(0);
    expect(faux.ouverte).toBe(true);

    // Remplacement d'une modale par une autre : une croix neuve, une liaison.
    await page.evaluate(() => openModal('<h2 class="modal-title">Seconde</h2>'));
    await page.locator("#modalContent > .modal-close").click();
    expect(await page.evaluate(() => window.__nFermer)).toBe(1);

    // Effet réel : la vraie fonction rétablie, la même croix ferme la fenêtre.
    await page.evaluate(() => { window.closeModal = window.__vraieFermeture; });
    await page.locator("#modalContent > .modal-close").click();
    await expect(page.locator("#modalBackdrop")).not.toHaveClass(/\bactive\b/);
  });
});
