// Partage de la PAGE D'UNE PASSION (2026-12-12).
//
// Demande de Benjamin : « il faut pouvoir partager une page de passion complète
// à l'extérieur de l'app — là par exemple je voudrais envoyer le lien de la
// passion Métallerie dans un groupe WhatsApp pour qu'ils mettent du contenu,
// mais je ne peux pas ». Mesuré avant : la page d'une passion (`openPassionExplorer`)
// n'avait AUCUN bouton de partage, aucune adresse (aucun routeur ne lisait un
// lien de passion), et « Publier » n'y apparaissait que lorsqu'elle était vide.
//
// Ce que cette suite prouve, et rien d'autre :
//   ① la page porte « Publier » et « Partager », pour un compte comme pour un
//      visiteur ; la coupure les retire ;
//   ② « Partager » ouvre la feuille commune et diffuse le lien de
//      `lienPartageDe("passion", …)` avec un message qui nomme la passion ; en
//      production le lien est `/passion/<id>` (compacté en `?s=`), ailleurs
//      `#passion-<id>` ;
//   ③ ce lien, ouvert au démarrage par un COMPTE, ouvre CETTE page et le hash
//      est consommé ;
//   ④ ouvert par un VISITEUR, il ouvre la page ; « Publier » passe par la porte
//      de compte, qui mémorise la page, et « Continuer à explorer » la rend ;
//   ⑤ un identifiant inconnu le DIT et n'ouvre rien ;
//   ⑥ une passion CRÉÉE dans l'application (absente du référentiel embarqué,
//      le cas « Metallerie ») est lue UNE fois en base, retenue, puis ouverte
//      avec son nom ; une passion retirée par la modération ne s'ouvre pas ;
//   ⑦ un compte qui touche « Publier » arrive au Studio sur cette passion ;
//   ⑧ l'ouverture PROGRAMMÉE (retour après création du compte) ouvre la page
//      sans toucher à l'adresse, puis rappelle l'appelant.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");
const { bootVisiteur } = require("./first-run-helper");

function pagePassionOuverte(page, pid, timeout = 20000) {
  return page.waitForFunction((id) => {
    const b = document.getElementById("modalBackdrop");
    if (!b || !b.classList.contains("active")) return false;
    const t = b.querySelector("[data-pex-page]");
    return !!t && t.getAttribute("data-pex-page") === id;
  }, pid, { timeout });
}

function pageAffichee(page) {
  return page.evaluate(() => {
    const b = document.getElementById("modalBackdrop");
    const t = b && b.classList.contains("active") ? b.querySelector("[data-pex-page]") : null;
    return t ? t.getAttribute("data-pex-page") : null;
  });
}

test.describe("Partage de la page d'une passion", () => {
  test("① la page porte « Publier » et « Partager » ; la coupure les retire", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    await bootOnboarded(page, errors, 1);
    await page.evaluate(() => openPassionExplorer("cuisine"));
    await pagePassionOuverte(page, "cuisine");
    await expect(page.locator("#modalContent .pex-action-publier")).toHaveText("Publier");
    await expect(page.locator("#modalContent .pex-action-partager")).toContainText("Partager");
    // Cible de 44 px au moins (doigt) — mesurée, pas déduite.
    const h = await page.locator("#modalContent .pex-action-partager").evaluate((b) => b.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(44);
    await page.evaluate(() => { closeModal(); localStorage.setItem("passio_partage_passion_v1", "0"); openPassionExplorer("cuisine"); });
    await pagePassionOuverte(page, "cuisine");
    await expect(page.locator("#modalContent .pex-actions")).toHaveCount(0);
    expect(errors.js).toEqual([]);
  });

  test("② « Partager » diffuse le lien de la passion, avec un message qui la nomme", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    const r = await page.evaluate(async () => {
      const appels = [];
      let diffuse = null;
      const vraie = window.lienPartageDe;
      window.lienPartageDe = function (type, id) { appels.push([type, id]); return vraie.apply(this, arguments); };
      window.partagerOuCopier = (data) => { diffuse = data; };
      openPassionExplorer("cuisine");
      await new Promise((res) => setTimeout(res, 60));
      document.querySelector("#modalContent .pex-action-partager").click();
      await new Promise((res) => setTimeout(res, 60));
      const titre = (document.querySelector("#modalContent .modal-title") || {}).textContent || "";
      document.getElementById("_sharePassionOutBtn").click();
      return { appels, diffuse, titre };
    });
    expect(r.titre).toContain("Partager cette passion");
    expect(r.appels).toEqual([["passion", "cuisine"]]);
    // En local : le lien profond en hash (la fonction de production n'y tourne pas).
    expect(String(r.diffuse.url)).toMatch(/#passion-cuisine$/);
    expect(r.diffuse.text).toBe("Viens partager ta passion Cuisine sur PASSIO 👇");
    // En production : le chemin court, lisible, et compacté comme les autres.
    const prod = await page.evaluate(() => ({
      origine: location.origin,
      court: lienPartageDe("passion", "metallerie", "passio-app.netlify.app"),
      horsForme: lienPartageDe("passion", "a b", "passio-app.netlify.app"),
      compact: compacterLienPartage("https://passio-app.netlify.app/passion/metallerie?inv=812aee2b-214f-4949-931e-842599b6d68b&plk=lk_ab12cd34ef"),
    }));
    expect(prod.court).toBe(prod.origine + "/passion/metallerie");
    expect(prod.horsForme).toMatch(/#passion-a%20b$/);
    expect(prod.compact).toBe("https://passio-app.netlify.app/passion/metallerie?s=gSruKyFPSUmTHoQlmbbWiwab12cd34ef");
  });

  test("③ au démarrage, #passion-<id> ouvre la page pour un compte, et le hash est consommé", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    await bootOnboarded(page, errors, 1, { query: "#passion-cuisine" });
    await pagePassionOuverte(page, "cuisine");
    await expect(page.locator("#modalContent .modal-title").first()).toHaveText("Cuisine");
    expect(await page.evaluate(() => location.hash)).not.toContain("passion-");
    expect(errors.js, "aucune erreur JS pendant le routage").toEqual([]);
  });

  test("④ un visiteur arrive sur la page ; « Publier » ouvre la porte de compte, « Continuer à explorer » rend la page", async ({ page }) => {
    await bootVisiteur(page, { hash: "#passion-musique", sansBienvenue: true });
    await pagePassionOuverte(page, "musique");
    expect(await page.evaluate(() => PassioFirstRun.estVisiteur())).toBe(true);
    await page.locator("#modalContent .pex-action-publier").click();
    await expect(page.locator("#modalContent .fr-gate-title")).toHaveText("Crée ton compte pour publier ta création");
    // La porte a REMPLACÉ la page (openModal n'empile pas) : c'est la page qui est mémorisée.
    const retour = await page.evaluate(() => JSON.parse(localStorage.getItem("passio_first_run_v1") || "{}").retour || null);
    expect(retour && retour.cible).toEqual({ genre: "passion", id: "musique" });
    await page.getByRole("button", { name: "Continuer à explorer" }).click();
    await pagePassionOuverte(page, "musique");
  });

  test("⑤ un identifiant inconnu le dit et n'ouvre rien", async ({ page }) => {
    await bootOnboarded(page, null, 1, { query: "#passion-passion_qui_n_existe_pas" });
    await page.waitForFunction(() => /Passion introuvable/.test(document.body.textContent || ""), null, { timeout: 30000 });
    expect(await pageAffichee(page)).toBe(null);
  });

  test("⑥ une passion créée dans l'app est lue une fois en base, puis ouverte avec son nom ; retirée, elle ne s'ouvre pas", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await page.evaluate(() => {
      window.__lecturesPassions = [];
      window._supaReal = true;
      // ⑩ ne doit rien attendre ici : la lecture ciblée des publications rend vide.
      window.supaLoadPosts = async () => [];
      const vraiFrom = supa.from.bind(supa);
      const LIGNES = {
        // Absente de TOUT ce que l'appareil connaît (socle, référentiel, exemples —
        // « metallerie » est un exemple du fil, d'où un autre identifiant ici).
        forge_du_lien: { id: "forge_du_lien", label: "Forge du lien", emoji: "✨", color: "#8b5cf6", status: "active" },
        retiree_moderation: { id: "retiree_moderation", label: "Retirée", emoji: "✨", color: "#8b5cf6", status: "archived" },
      };
      supa.from = function (table) {
        if (table !== "passions") return vraiFrom(table);
        let id = null;
        const q = {
          select() { return q; },
          eq(col, val) { if (col === "id") id = val; return q; },
          maybeSingle() { window.__lecturesPassions.push(id); return Promise.resolve({ data: LIGNES[id] || null, error: null }); },
          in() { return q; },
          then(ok) { return Promise.resolve({ data: [], error: null }).then(ok); },
        };
        return q;
      };
      location.hash = "#passion-forge_du_lien";
    });
    await pagePassionOuverte(page, "forge_du_lien");
    await expect(page.locator("#modalContent .modal-title").first()).toHaveText("Forge du lien");
    const apres = await page.evaluate(() => ({
      lectures: window.__lecturesPassions.slice(),
      nom: passionById("forge_du_lien").label,
      hash: location.hash,
    }));
    expect(apres.lectures).toEqual(["forge_du_lien"]);
    // Retenue pour la session : le reste de l'application la nomme désormais.
    expect(apres.nom).toBe("Forge du lien");
    expect(apres.hash).not.toContain("passion-");

    await page.evaluate(() => { closeModal(); location.hash = "#passion-retiree_moderation"; });
    await page.waitForFunction(() => /plus disponible/.test(document.body.textContent || ""), null, { timeout: 20000 });
    expect(await pageAffichee(page)).toBe(null);
  });

  test("⑦ un compte qui touche « Publier » arrive au Studio sur cette passion", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await page.evaluate(() => openPassionExplorer("cuisine"));
    await pagePassionOuverte(page, "cuisine");
    await page.locator("#modalContent .pex-action-publier").click();
    await page.waitForFunction(() => {
      const s = document.getElementById("screen-studio");
      return !!s && s.classList.contains("active");
    }, null, { timeout: 10000 });
    const r = await page.evaluate(() => {
      const cur = (state.user.profiles || []).find((p) => p.id === state.user.currentProfileId);
      return { passion: cur && cur.passion, modale: document.getElementById("modalBackdrop").classList.contains("active") };
    });
    expect(r.passion).toBe("cuisine");
    expect(r.modale).toBe(false);
  });

  test("⑧ l'ouverture programmée ouvre la page sans toucher à l'adresse, puis rappelle l'appelant", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    const avant = await page.evaluate(() => { goTo("explore"); return location.hash; });
    await page.evaluate(() => {
      window.__rappel = 0;
      ouvrirLienPassion("musique", () => { window.__rappel++; });
    });
    await pagePassionOuverte(page, "musique");
    await page.waitForFunction(() => window.__rappel === 1, null, { timeout: 5000 });
    // La cible lue par la porte de compte est bien CETTE page.
    expect(await page.evaluate(() => PassioFirstRun.cibleOuverte())).toEqual({ genre: "passion", id: "musique" });
    // L'adresse de l'écran courant n'a pas été vidée (seul un hash de LIEN l'est) :
    // fermer la page ramène à l'entrée « #explore », intacte sous la modale.
    expect(avant).toBe("#explore");
    await page.evaluate(() => closeModal());
    await page.waitForFunction(() => location.hash === "#explore", null, { timeout: 5000 });
    expect(await page.evaluate(() => document.getElementById("screen-explore").classList.contains("active"))).toBe(true);
    // Une forme hors règle est refusée d'entrée.
    expect(await page.evaluate(() => ouvrirLienPassion("a b"))).toBe(false);
  });
});
