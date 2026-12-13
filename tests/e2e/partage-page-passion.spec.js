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
//   ⑤ un lien resté SANS RÉPONSE (hors ligne) le dit, garde son adresse pour
//      un rechargement, et un retour arrière qui y retombe ne le relance pas ;
//   ⑥ une passion CRÉÉE dans l'application (absente du référentiel embarqué,
//      le cas « Metallerie ») est lue UNE fois en base, retenue, puis ouverte
//      avec son nom ; une passion retirée par la modération ne s'ouvre pas —
//      même nommée par l'appareil (la base fait foi) ; une passion que personne
//      ne connaît le DIT ;
//   ⑦ un compte qui touche « Publier » arrive au Studio sur cette passion ;
//   ⑧ l'ouverture PROGRAMMÉE (retour après création du compte) ouvre la page
//      sans toucher à l'adresse, puis rappelle l'appelant ; un hash de lien
//      resté dans l'adresse ne la remplace pas, et elle attend qu'une fenêtre
//      ouverte entre-temps soit fermée plutôt que de passer par-dessus ;
//   ⑨ « Créer mon compte » GARDE la page comme cible (la porte l'avait
//      remplacée) : « ← Continuer à explorer » la rend, la fin d'inscription la
//      rouvre avec son rappel (défaut trouvé par la contre-revue du 2026-12-12) ;
//   ⑩ des publications arrivées APRÈS l'ouverture (réseau lent) sont repeintes
//      dans la page, compte compris.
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
    // Arrondie au centième : le déploiement du 2026-12-13 (run 49104640121) a
    // lu 43.99998474121094 px pour un bouton à `min-height:44px` — bruit de
    // flottant (transformation en fin d'animation), pas une cible trop petite.
    // Un vrai défaut (43.9 px ou moins) échoue toujours.
    const h = await page.locator("#modalContent .pex-action-partager").evaluate((b) => b.getBoundingClientRect().height);
    expect(Math.round(h * 100) / 100).toBeGreaterThanOrEqual(44);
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

  test("⑤ un lien sans réponse (hors ligne) le dit, garde son adresse, et un retour arrière ne le relance pas", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await page.evaluate(() => {
      window.__toasts = [];
      const _t = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return _t.apply(this, arguments); };
      window._supaReal = false;   // aucune base : l'appareil seul, qui ne connaît pas cette passion
      location.hash = "#passion-inconnue_hors_ligne";
    });
    const sansReponse = () => page.evaluate(() => window.__toasts.filter((t) => /Impossible d'ouvrir cette passion/.test(t)).length);
    await page.waitForFunction(() => window.__toasts.some((t) => /Impossible d'ouvrir cette passion/.test(t)), null, { timeout: 30000 });
    expect(await pageAffichee(page)).toBe(null);
    // L'adresse est GARDÉE : un rechargement retentera (règle ④).
    expect(await page.evaluate(() => location.hash)).toBe("#passion-inconnue_hors_ligne");
    // On s'en va, puis on y retombe par un retour arrière : pas de second cycle.
    await page.evaluate(() => { location.hash = "#explore"; });
    await page.waitForFunction(() => location.hash === "#explore");
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => location.hash === "#passion-inconnue_hors_ligne");
    await page.waitForTimeout(800);
    // Le routeur ne s'est pas réarmé : aucune cible en attente, aucun nouveau toast.
    expect(await page.evaluate(() => window._lienPartage)).toBe(null);
    expect(await sansReponse()).toBe(1);
    expect(await pageAffichee(page)).toBe(null);
  });

  test("⑥ une passion créée dans l'app est lue une fois en base, puis ouverte avec son nom ; retirée, elle ne s'ouvre pas", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await page.evaluate(() => {
      window.__lecturesPassions = [];
      window.__toasts = [];
      const _t = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return _t.apply(this, arguments); };
      window._supaReal = true;
      // ⑩ ne doit rien attendre ici : la lecture ciblée des publications rend vide.
      window.supaLoadPosts = async () => [];
      const vraiFrom = supa.from.bind(supa);
      const LIGNES = {
        // Absente de TOUT ce que l'appareil connaît (socle, référentiel, exemples —
        // « metallerie » est un exemple du fil, d'où un autre identifiant ici).
        forge_du_lien: { id: "forge_du_lien", label: "Forge du lien", emoji: "✨", color: "#8b5cf6", status: "active" },
        retiree_moderation: { id: "retiree_moderation", label: "Retirée", emoji: "✨", color: "#8b5cf6", status: "archived" },
        // ⑨ : l'appareil NOMME « Cuisine » (socle) — c'est la base qui dit qu'elle est retirée.
        cuisine: { id: "cuisine", label: "Cuisine", emoji: "🍳", color: "#7c3aed", status: "archived" },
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

    const refus = (re) => page.evaluate((src) => window.__toasts.filter((t) => new RegExp(src).test(t)).length, re);
    await page.evaluate(() => { closeModal(); location.hash = "#passion-retiree_moderation"; });
    await page.waitForFunction(() => window.__toasts.some((t) => /plus disponible/.test(t)), null, { timeout: 20000 });
    expect(await pageAffichee(page)).toBe(null);
    // ⑨ pour TOUTES les passions : nommée par l'appareil, retirée en base → refusée.
    await page.evaluate(() => { location.hash = "#passion-cuisine"; });
    await page.waitForFunction(() => window.__toasts.filter((t) => /plus disponible/.test(t)).length >= 2, null, { timeout: 20000 });
    expect(await pageAffichee(page)).toBe(null);
    // Absente en base et inconnue de l'appareil : « Passion introuvable ».
    await page.evaluate(() => { location.hash = "#passion-inconnue_du_lien"; });
    await page.waitForFunction(() => window.__toasts.some((t) => /Passion introuvable/.test(t)), null, { timeout: 30000 });
    expect(await pageAffichee(page)).toBe(null);
    // Réponse DÉFINITIVE : l'adresse est vidée (sinon chaque fenêtre fermée
    // depuis le Fil retomberait sur cette entrée, toast compris).
    expect(await page.evaluate(() => location.hash)).not.toContain("passion-");
    expect(await refus("plus disponible")).toBe(2);
    expect(await page.evaluate(() => window.__lecturesPassions.slice())).toEqual(["forge_du_lien", "retiree_moderation", "cuisine", "inconnue_du_lien"]);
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

    // Un hash de lien RESTÉ dans l'adresse (un lien d'avant, gardé par la règle ④)
    // ne remplace pas une ouverture programmée.
    await page.evaluate(() => {
      history.replaceState(null, "", location.pathname + location.search + "#post-inexistant_zz9");
      ouvrirLienPassion("cuisine");
    });
    await pagePassionOuverte(page, "cuisine");
    await page.evaluate(() => { closeModal(); history.replaceState(null, "", location.pathname + location.search + "#explore"); });

    // Elle ne passe jamais par-dessus ce que la personne a ouvert : elle attend.
    await page.evaluate(() => {
      openModal('<div class="modal-title">Autre fenêtre</div>');
      ouvrirLienPassion("musique");
    });
    await page.waitForTimeout(1500);
    expect(await pageAffichee(page)).toBe(null);
    await expect(page.locator("#modalContent .modal-title")).toHaveText("Autre fenêtre");
    await page.evaluate(() => closeModal());
    await pagePassionOuverte(page, "musique");

    // Un CHANGEMENT D'ÉCRAN pendant l'attente l'annule : elle ne s'ouvre pas sur le Studio.
    await page.evaluate(() => {
      closeModal();
      openModal('<div class="modal-title">Autre fenêtre</div>');
      ouvrirLienPassion("cuisine");
      closeModal();
      goTo("profiles");
    });
    await page.waitForTimeout(2000);
    expect(await pageAffichee(page)).toBe(null);
  });
  test("⑨ « Créer mon compte » garde la page : « ← Continuer à explorer » la rend, la fin d'inscription la rouvre", async ({ page }) => {
    await bootVisiteur(page, { hash: "#passion-musique", sansBienvenue: true });
    await pagePassionOuverte(page, "musique");
    await page.locator("#modalContent .pex-action-publier").click();
    await expect(page.locator("#modalContent .fr-gate-title")).toHaveText("Crée ton compte pour publier ta création");
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    await page.waitForFunction(() => document.getElementById("onboarding").classList.contains("active"), null, { timeout: 10000 });
    // La porte avait REMPLACÉ la page : la cible survit à sa fermeture.
    expect(await page.evaluate(() => (PassioFirstRun.prefs().retour || {}).cible || null)).toEqual({ genre: "passion", id: "musique" });
    await page.click("#frBackToExplore");
    await pagePassionOuverte(page, "musique");
    // Fin d'inscription (le geste d'`onbFinish`) : la page est rouverte, avec son rappel.
    await page.evaluate(() => {
      window.__toasts = [];
      const _t = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return _t.apply(this, arguments); };
      closeModal();
      PassioFirstRun.apresAuthentification();
    });
    await pagePassionOuverte(page, "musique");
    await page.waitForFunction(() => window.__toasts.some((t) => /publier ta création/.test(t)), null, { timeout: 5000 });
  });

  test("⑩ des publications arrivées après l'ouverture (réseau lent) sont repeintes dans la page", async ({ page }) => {
    await bootOnboarded(page, null, 1);
    await page.evaluate(() => {
      window._supaReal = true;
      // Une passion SANS exemple : la page ne montre que les six premières
      // publications, et « Cuisine » en a des dizaines d'exemples devant.
      const modele = (state.seed.posts || []).find((p) => p && p.text && !p.vlog) || state.seed.posts[0];
      const tardive = Object.assign({}, modele, { id: "post_tardif_lien", passion: "atelier_lent", text: "Arrivée après l'ouverture" });
      delete tardive._source;
      // Au-delà de la borne de 2,5 s : la page s'ouvre AVANT.
      window.supaLoadPosts = () => new Promise((r) => setTimeout(() => r([tardive]), 3500));
      const vraiFrom = supa.from.bind(supa);
      supa.from = function (table) {
        if (table !== "passions") return vraiFrom(table);
        const q = {
          select() { return q; }, eq() { return q; },
          maybeSingle() { return Promise.resolve({ data: { id: "atelier_lent", label: "Atelier lent", emoji: "🔧", color: "#7c3aed", status: "active" }, error: null }); },
        };
        return q;
      };
      location.hash = "#passion-atelier_lent";
    });
    await pagePassionOuverte(page, "atelier_lent");
    const carte = page.locator('#pexPublications [data-postid="post_tardif_lien"]');
    expect(await carte.count(), "la page s'est ouverte sans attendre le réseau").toBe(0);
    await expect(page.locator("#modalContent .pex-compte")).toHaveText("0 publication");
    await expect(page.locator("#pexPublications .pex-publier")).toHaveCount(1);
    await expect(carte).toHaveCount(1, { timeout: 8000 });
    await expect(page.locator("#modalContent .pex-compte")).toHaveText("1 publication");
    await expect(page.locator("#pexPublications .pex-publier")).toHaveCount(0);
  });
});
