// ══════════════════════════════════════════════════════════════════════════
// PREMIÈRE VISITE — « l'application est elle-même le pitch »
// Drapeau `first_run_experience_v1`. Couvre les 16 points de vérification du lot.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { armerPlafondPassions, serviceWorkersHorsWebkit } = require("./app-helper");

// WebKit : le service worker soustrait la page aux routes (voir app-helper.js) —
// et, à la seconde visite, ressert le SDK depuis son cache : la coupure de
// `couperReseauSupabase` ne jouait plus, un VRAI client lisait la production.
test.use({ serviceWorkers: serviceWorkersHorsWebkit });
// LANCEMENT GRATUIT (2026-11-01) : le plafond de passions est LEVÉ par défaut
// (`PLAFOND_PASSIONS_EN_VIGUEUR`, app-06). Cette suite éprouve le plafond : elle
// l'ARME donc elle-même, à chaque test. Le défaut levé a son propre verrou :
// `lancement-gratuit.spec.js`.
test.beforeEach(async ({ page }) => { await armerPlafondPassions(page); });
const { sansDonneesDistantes } = require("./app-helper");
const { bootVisiteur, couperReseauSupabase, etatOnboarde, GATE_TOKEN, GATE_KEY } = require("./first-run-helper");

const feedActif = () => {
  const el = document.getElementById("screen-feed");
  return !!el && el.classList.contains("active");
};

// ─────────────────────────────────────────────────────────────────────────
// 1. ENTRÉE DIRECTE
// ─────────────────────────────────────────────────────────────────────────
test.describe("Entrée", () => {
  test("un nouveau visiteur arrive directement dans Découvrir", async ({ page }) => {
    await bootVisiteur(page);

    expect(await page.evaluate(feedActif)).toBe(true);
    // Rien de ce que le lot interdit avant le fil.
    expect(await page.locator("#landing.active").count()).toBe(0);
    expect(await page.locator("#onboarding.active").count()).toBe(0);
    expect(await page.locator("#tourOverlay.active").count()).toBe(0);
    // Le formulaire d'inscription n'est pas à l'écran (il vit dans #onboarding).
    await expect(page.locator("#authSubmitBtn")).toBeHidden();
    // Et du contenu est VISIBLE tout de suite : c'est la promesse du lot.
    expect(await page.locator("#feedList .post").count()).toBeGreaterThan(0);
  });

  test("aucune demande de géolocalisation ni de notification n'est déclenchée", async ({ page }) => {
    // Sondes posées AVANT tout script de l'application.
    await page.addInitScript(() => {
      window.__geo = 0;
      window.__notif = 0;
      try {
        const g = navigator.geolocation;
        if (g) {
          const vrai = g.getCurrentPosition.bind(g);
          g.getCurrentPosition = function () { window.__geo++; return vrai.apply(g, arguments); };
          const vraiW = g.watchPosition && g.watchPosition.bind(g);
          if (vraiW) g.watchPosition = function () { window.__geo++; return vraiW.apply(g, arguments); };
        }
      } catch (e) {}
      try {
        if (window.Notification && Notification.requestPermission) {
          Notification.requestPermission = function () { window.__notif++; return Promise.resolve("default"); };
        }
      } catch (e) {}
    });
    await bootVisiteur(page);
    expect(await page.evaluate(() => window.__geo)).toBe(0);
    expect(await page.evaluate(() => window.__notif)).toBe(0);

    // Et même en allant sur Rencontrer, l'écran qui a le plus de raisons d'en
    // vouloir une : « sans activer automatiquement ta position ».
    await page.evaluate(() => goTo("irl"));
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => window.__geo)).toBe(0);
    expect(await page.evaluate(() => window.__notif)).toBe(0);
  });

  test("aucune écriture Supabase en mode invité — et pas de compte anonyme", async ({ page }) => {
    const journal = await bootVisiteur(page);
    // Le réseau Supabase est coupé : rien n'a pu partir. On vérifie en plus que
    // le code n'a même pas TENTÉ de créer une identité anonyme ni d'upserter un
    // profil — la garde ne doit pas être le réseau, mais le programme.
    await page.evaluate(() => {
      window.__ecritures = [];
      ["supaEnsureProfileExists", "supaSaveUserState", "supaUpsertProfile", "supaPublishPostWithRetry", "supaInit"].forEach((n) => {
        if (typeof window[n] === "function") {
          window[n] = function () { window.__ecritures.push(n); return Promise.resolve(null); };
        }
      });
    });
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => window.__ecritures)).toEqual([]);
    // ⚠️ `passio_uid` N'EST PAS VIDE, et ce n'est pas un défaut : `getMyUserId()`
    // (app-08) fabrique un identifiant LOCAL `u_xxxxxxxx` au chargement, pour
    // tout le monde, depuis toujours. Ce qui doit être vrai, c'est qu'aucune
    // IDENTITÉ SUPABASE n'a été créée — donc que cet identifiant n'est pas un
    // uuid. Exiger `null` ici aurait fait échouer le test sur un comportement
    // historique sans rapport avec ce lot.
    const uid = await page.evaluate(() => localStorage.getItem("passio_uid"));
    expect(uid).toMatch(/^u_/);
    expect(uid).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i);
    expect(await page.evaluate(() => PassioFirstRun.estVisiteur())).toBe(true);
    // Aucune requête d'ÉCRITURE n'a même été tentée vers Supabase.
    expect(journal.filter((l) => /^(POST|PATCH|PUT|DELETE) /.test(l))).toEqual([]);
  });

  test("un utilisateur existant n'est jamais renvoyé dans le nouveau parcours", async ({ page }) => {
    await couperReseauSupabase(page);
    await page.addInitScript(
      ([k, t, st]) => {
        sessionStorage.setItem(k, t);
        sessionStorage.setItem("passio_pwa_dismissed", "1");
        localStorage.setItem("passio_first_run_experience_v1", "1"); // drapeau ACTIF
        localStorage.setItem("passio_mvp_state_v1", JSON.stringify(st));
      },
      [GATE_KEY, GATE_TOKEN, etatOnboarde()]
    );
    // ⚠️ ISOLATION DES DONNÉES DISTANTES — POSÉE ICI PARCE QUE CETTE SUITE
    // NAVIGUE ELLE-MÊME. `bootOnboarded` la pose par défaut, mais sa portée est
    // L'APPEL, pas le fichier : un `page.goto` maison garde son chemin exposé, et
    // le verdict du test dépend alors du CONTENU DE LA PRODUCTION. C'est ce qui a
    // rendu `main` rouge six fois en quatre jours et fait sauter autant de
    // déploiements. Verrou mécanique : `scripts/audit-tests-isolation.js`.
    await sansDonneesDistantes(page);
    await page.goto("/index.html");
    await page.waitForTimeout(3200);

    // Le parcours de première visite ne s'est PAS déclenché, malgré le drapeau.
    expect(await page.evaluate(() => PassioFirstRun.estVisiteur())).toBe(false);
    expect(await page.evaluate(() => document.documentElement.classList.contains("passio-first-run"))).toBe(false);
    expect(await page.locator("#frWelcome").count()).toBe(0);
    expect(await page.locator(".fr-tip").count()).toBe(0);

    // ⚠️ RENVERSÉ LE 2026-09-10, ET C'EST LE POINT DU CORRECTIF. Ce cas exigeait
    // `count() === 0` : le contenu de démonstration cessait d'être étiqueté dès
    // qu'un compte existait. Le fil porte 550 publications fabriquées par 29 faux
    // comptes contre 33 réelles en production — l'étiquette disparaissait donc
    // pour exactement les personnes à qui l'application est envoyée. Ne PAS être
    // renvoyé dans le parcours de première visite (l'objet de ce test) n'a jamais
    // voulu dire « lire un décor sans savoir que c'en est un ».
    expect(await page.locator("#feedList .fr-demo-tag").count()).toBeGreaterThan(0);
  });

  test("un lien profond garde sa destination, le tour est différé", async ({ page }) => {
    // e2 (demain) et pas e1 (aujourd'hui 18 h 30) : passé l'heure de fin, e1 sort
    // d'`allEvents()` et le test échouait chaque soir (main rouge le 2026-12-17).
    await bootVisiteur(page, { hash: "#irl-event-e2" });

    // La DESTINATION est ouverte. ⚠️ On ne mesure pas le hash : `openEventDetails`
    // repose `#event-e2` par-dessus `#irl-event-e2`, donc un test ancré sur la
    // forme d'ENTRÉE conclurait à tort que le lien est perdu.
    expect(await page.evaluate(() => {
      const e = document.getElementById("eventDetailPage");
      return !!e && e.style.display !== "none" && e.style.display !== "";
    })).toBe(true);
    expect(await page.evaluate(() => (document.querySelector(".screen.active") || {}).id)).toBe("screen-irl");

    // Et RIEN du parcours n'est posé par-dessus : ni la carte de bienvenue, ni
    // une indication. Le tour est différé, pas annulé.
    expect(await page.locator("#frWelcome").count()).toBe(0);
    expect(await page.locator(".fr-tip").count()).toBe(0);
    await page.waitForTimeout(2500);   // laisse toute la chaîne de reprise passer
    expect(await page.locator(".fr-tip").count()).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 2. CARTE DE BIENVENUE
// ─────────────────────────────────────────────────────────────────────────
test.describe("Carte de bienvenue", () => {
  test("elle s'affiche, ne masque pas l'écran, et se ferme sans revenir", async ({ page }) => {
    await bootVisiteur(page);
    const carte = page.locator("#frWelcome");
    await expect(carte).toBeVisible({ timeout: 15000 });
    await expect(carte).toContainText("Bienvenue sur PASSIO");
    await expect(carte).toContainText("Découvre ce que les autres partagent et trouve des sorties autour de tes passions.");

    // Non bloquante : elle occupe une fraction de l'écran, et le fil reste là.
    const boite = await carte.boundingBox();
    const h = page.viewportSize().height;
    expect(boite.height).toBeLessThan(h * 0.5);
    const suivis = page.locator('#profileStrip [data-passion-tile="__suivis__"]');
    await expect(suivis).toBeVisible();
    expect(boite.y + boite.height, "la carte accueille avant les filtres").toBeLessThanOrEqual((await suivis.boundingBox()).y);
    expect(await page.locator("#feedList .post").count()).toBeGreaterThan(0);

    // Un repeint des publications préserve la carte.
    expect(await page.evaluate(() => !!document.querySelector("#feedList #frWelcome"))).toBe(false);
    await page.evaluate(() => renderFeed());
    await expect(carte).toBeVisible();

    await carte.getByRole("button", { name: "Parcourir le fil" }).click();
    await expect(carte).toHaveCount(0);
    // Fermée, elle n'insiste pas DANS CETTE SESSION : un simple repeint du fil
    // ne la ramène pas.
    await page.evaluate(() => renderFeed());
    await page.waitForTimeout(600);
    expect(await page.locator("#frWelcome").count()).toBe(0);
  });

  test("tant qu'aucun compte n'existe, elle REVIENT à la visite suivante", async ({ page }) => {
    // Ce cas enchaîne TROIS démarrages de l'application (visite, retour, second
    // retour) et chacun coûte un boot complet : le budget par défaut de 45 s ne
    // suffit pas. Ce n'est pas de la lenteur suspecte — c'est le prix d'un test
    // qui mesure des VISITES et non un état, et c'est précisément ce qui lui
    // donne sa valeur ici.
    test.setTimeout(120000);
    // ⚠️ CE TEST INVERSE CE QUE LA PREMIÈRE VERSION AFFIRMAIT, et c'est délibéré.
    // La carte écrivait sa fermeture dans `localStorage` : elle ne revenait donc
    // JAMAIS. Benjamin l'a fermée pour réessayer et s'est retrouvé sans aucun
    // moyen de rouvrir le panneau de passions — la seule autre porte étant une
    // entrée du menu Paramètres, que personne ne va chercher. Résultat mesuré à
    // l'usage : le panneau n'a tout simplement jamais été vu.
    //
    // Tant qu'aucun compte n'existe, rien n'est acquis : la fermeture ne vaut
    // que pour la session en cours.
    await bootVisiteur(page);
    await expect(page.locator("#frWelcome")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "Parcourir le fil" }).click();
    await expect(page.locator("#frWelcome")).toHaveCount(0);

    // Nouvelle visite = `sessionStorage` reparti de zéro, comme quand on rouvre
    // l'application. ⚠️ On ne vide PAS tout `sessionStorage` : le jeton du code
    // d'accès y vit aussi, et l'effacer ferait mesurer le gate au lieu de la
    // carte. On retire donc la seule clé en jeu, puis on recharge — ce qui est
    // exactement l'état d'un nouvel onglet du point de vue du module.
    await page.evaluate(() => sessionStorage.removeItem("passio_first_run_bienvenue_fermee"));
    await page.reload();
    await page.waitForTimeout(3400);
    await expect(page.locator("#frWelcome")).toBeVisible({ timeout: 15000 });

    // Et la preuve que ce n'est pas le rechargement qui la ramène : refermée,
    // elle reste absente tant que la clé de session est là.
    await page.getByRole("button", { name: "Parcourir le fil" }).click();
    await page.reload();
    await page.waitForTimeout(3400);
    expect(await page.locator("#frWelcome").count()).toBe(0);
  });

  test("quand des passions sont déjà choisies, la carte le DIT au lieu de répéter « Bienvenue »", async ({ page }) => {
    await bootVisiteur(page, { prefs: { v: 1, passions: ["moto"], specialites: [], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 } });
    const carte = page.locator("#frWelcome");
    await expect(carte).toBeVisible({ timeout: 15000 });
    // Le message suit l'état réel : ce que la personne ignore à ce stade n'est
    // plus ce qu'est PASSIO, c'est que ses choix ne vivent que sur cet appareil.
    await expect(carte).toContainText("Tes passions sont sur cet appareil");
    await expect(carte).toContainText("Crée ton compte pour les garder");
    await expect(carte.getByRole("button", { name: "Fermer la carte de bienvenue" })).toBeVisible();
    await expect(carte.getByRole("button", { name: "Parcourir le fil" })).toHaveCount(0);
    await expect(carte).not.toContainText("Bienvenue sur PASSIO");
    // Le seul bouton est celui que le message annonce : créer le compte
    // (son ouverture est mesurée dans creer-compte-accueil.spec.js).
    await expect(carte.locator(".btn")).toHaveCount(1);
    await expect(carte.locator(".fr-welcome-cta")).toHaveText("Créer mon compte");
    await expect(carte.locator(".fr-welcome-signup")).toHaveCount(0); // le bouton suffit : pas de doublon en lien
    await expect(carte.locator(".fr-welcome-signin")).toHaveText("Me connecter");
    // Et la porte du panneau reste là, en lien, sous un libellé qui dit ce
    // qu'elle fait : la carte est la seule porte VISIBLE vers le panneau.
    await expect(carte.locator(".fr-welcome-passions")).toHaveText("Modifier mes passions");
    await carte.locator(".fr-welcome-passions").click();
    await expect(page.locator("#modalContent")).toContainText("Qu'est-ce qui te passionne ?");
  });

  // La croix ne ferme QUE la carte : elle ne passe pas en lecture libre, les
  // repères restent permis (contrairement à « Parcourir le fil »).
  test("passions choisies : la croix ferme la carte sans couper les repères", async ({ page }) => {
    await bootVisiteur(page, { prefs: { v: 1, passions: ["moto"], specialites: [], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 } });
    const carte = page.locator("#frWelcome");
    await expect(carte).toBeVisible({ timeout: 15000 });
    await carte.getByRole("button", { name: "Fermer la carte de bienvenue" }).click();
    await expect(carte).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem("passio_first_run_bienvenue_fermee"))).toBe("1");
  });

  // ⚠️ UN SEUL BOUTON (2026-11-03). La carte en alignait quatre à poids presque
  // égal, dont deux en double : « Explorer d'abord » faisait ce que fait le ×,
  // « Créer mon compte » ce que faisait la pastille de la barre du haut, retirée
  // depuis (2026-11-04). On compte les BOUTONS (`.btn`), pas les libellés : un bouton de plus, réintroduit
  // sous un autre nom, rougit ici.
  test("une seule action principale — choisir ses passions —, le reste en lien", async ({ page }) => {
    await bootVisiteur(page);
    const carte = page.locator("#frWelcome");
    await expect(carte).toBeVisible({ timeout: 15000 });
    await expect(carte.locator(".btn")).toHaveCount(1);
    await expect(carte.locator(".fr-welcome-cta")).toHaveText("Choisir mes passions");
    await expect(carte.locator(".fr-welcome-lien")).toHaveCount(3);
    await expect(carte.locator(".fr-welcome-close")).toHaveCount(0);
    await expect(carte.locator(".fr-welcome-signup")).toHaveText("Créer un compte");
    await expect(carte.locator(".fr-welcome-signin")).toHaveText("J'ai déjà un compte");
  });

  test("Parcourir le fil au clavier laisse lire une fiche et revenir, jusqu'au rejeu demandé", async ({ page }) => {
    await bootVisiteur(page);
    const fil = page.getByRole("region", { name: "Publications", exact: true });
    const carte = page.locator("#frWelcome");
    await carte.getByRole("button", { name: "Choisir mes passions" }).focus();
    await page.keyboard.press("Tab");
    await expect(carte.getByRole("button", { name: "Parcourir le fil" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(fil).toBeFocused();
    await expect(carte).toHaveCount(0);
    expect(await page.evaluate(feedActif)).toBe(true);

    await fil.locator(".post .post-body").first().click();
    const fiche = page.locator("#postDetailPage");
    await expect(fiche).toBeVisible();
    await fiche.getByRole("button", { name: "Fermer la publication" }).click();
    await expect(fiche).toBeHidden();
    await page.clock.install();
    await page.clock.runFor(1800);
    await expect(page.locator(".fr-tip, .passio-hint")).toHaveCount(0);
    expect(await page.evaluate(() => PassioFirstRun.prefs().passions)).toEqual([]);
    expect(await page.evaluate(() => PassioFirstRun.prefs().tour)).toEqual({});

    await page.reload();
    await expect(fil.locator(".post").first()).toBeVisible();
    await page.clock.runFor(3500);
    await expect(page.locator("#frWelcome, .fr-tip, .passio-hint")).toHaveCount(0);
    expect(await page.evaluate(() => PassioFirstRun.prefs().tour)).toEqual({});

    await page.locator("#topbarParametres").click();
    await page.locator("#devPanel").getByText("Personnalisation", { exact: true }).click();
    await page.getByRole("button", { name: "Revoir les repères" }).click();
    await page.clock.runFor(1000);
    await expect(page.locator('.fr-tip[data-fr-tip="decouvrir"]')).toBeVisible();
  });

  // ⚠️ COMPATIBILITÉ CSP (2026-12-25). Sous une politique qui interdit les
  // gestionnaires intégrés au HTML, les clics de la carte étaient bloqués au
  // démarrage. Les actions passent désormais par `addEventListener`, posé UNE
  // fois sur la carte créée, avant son insertion. On mesure : aucun attribut
  // `on*` sur la carte montée, chaque VRAI clic appelle la bonne fonction de
  // `PassioFirstRun` avec ses arguments exacts, une seule fois — après un
  // changement de vue comme après un remontage.
  const attributsActifs = () => {
    const carte = document.getElementById("frWelcome");
    if (!carte) return ["(carte absente)"];
    const trouves = [];
    for (const el of [carte, ...carte.querySelectorAll("*")]) {
      for (const a of el.attributes) if (/^on/i.test(a.name)) trouves.push(a.name);
    }
    return trouves;
  };
  // Remplace les quatre actions par des enregistreurs (sans effet de bord) :
  // l'écouteur lit `window.PassioFirstRun` au moment du clic, comme l'attribut.
  const espionner = () => {
    window.__frAppels = [];
    for (const nom of ["fermerBienvenue", "allerInscription", "ouvrirPersonnalisation", "allerConnexion"]) {
      window.PassioFirstRun[nom] = function () {
        window.__frAppels.push([nom].concat(Array.prototype.slice.call(arguments)));
      };
    }
  };
  const appels = () => window.__frAppels;

  test("CSP : carte sans passions — aucun onclick, quatre vrais clics, sans double action après vue et remontage", async ({ page }) => {
    test.setTimeout(90000);
    await bootVisiteur(page);
    const carte = page.locator("#frWelcome");
    await expect(carte).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(attributsActifs)).toEqual([]);

    await page.evaluate(espionner);
    await carte.locator(".fr-welcome-cta").click();
    await carte.locator(".fr-welcome-signup").click();
    await carte.locator(".fr-welcome-signin").click();
    await carte.locator(".fr-welcome-parcourir").click();
    expect(await page.evaluate(appels)).toEqual([
      ["ouvrirPersonnalisation", "bienvenue"],
      ["allerInscription", "bienvenue"],
      ["allerConnexion", "deja_compte"],
      ["fermerBienvenue", "lecture"],
    ]);

    // Changement de vue, puis retour : la même carte, une seule action par clic.
    await page.evaluate(() => { window.__frAppels = []; goTo("explore"); });
    await page.evaluate(() => goTo("feed"));
    await expect(carte).toBeVisible();
    await carte.locator(".fr-welcome-cta").click();
    expect(await page.evaluate(appels)).toEqual([["ouvrirPersonnalisation", "bienvenue"]]);

    // Remontage (nouvelle session) : une carte neuve, branchée une seule fois.
    await page.evaluate(() => sessionStorage.removeItem("passio_first_run_bienvenue_fermee"));
    await page.reload();
    await expect(carte).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(attributsActifs)).toEqual([]);
    expect(await page.locator("#frWelcome").count()).toBe(1);
    await page.evaluate(espionner);
    await carte.locator(".fr-welcome-cta").click();
    await carte.locator(".fr-welcome-parcourir").click();
    expect(await page.evaluate(appels)).toEqual([
      ["ouvrirPersonnalisation", "bienvenue"],
      ["fermerBienvenue", "lecture"],
    ]);
  });

  test("CSP : carte avec passions — aucun onclick, quatre vrais clics aux arguments exacts", async ({ page }) => {
    await bootVisiteur(page, { prefs: { v: 1, passions: ["moto"], specialites: [], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 } });
    const carte = page.locator("#frWelcome");
    await expect(carte).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(attributsActifs)).toEqual([]);

    await page.evaluate(espionner);
    await carte.locator(".fr-welcome-cta").click();
    await carte.locator(".fr-welcome-passions").click();
    await carte.locator(".fr-welcome-signin").click();
    // La croix appelle `fermerBienvenue()` SANS argument (jamais l'événement) :
    // un argument la ferait passer pour « lecture » ou autre chose.
    await carte.getByRole("button", { name: "Fermer la carte de bienvenue" }).click();
    expect(await page.evaluate(appels)).toEqual([
      ["allerInscription", "bienvenue"],
      ["ouvrirPersonnalisation", "bienvenue"],
      ["allerConnexion", "deja_compte"],
      ["fermerBienvenue"],
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 3. PERSONNALISATION DES PASSIONS
// ─────────────────────────────────────────────────────────────────────────
test.describe("Personnalisation", () => {
  test("le panneau propose les populaires, la recherche, tout le catalogue et les spécialités", async ({ page }) => {
    await bootVisiteur(page);
    await page.locator("#frWelcome .fr-welcome-cta").click();

    await expect(page.locator("#modalContent")).toContainText("Qu'est-ce qui te passionne ?");
    await expect(page.locator("#modalContent")).toContainText("Une passion suffit pour découvrir ton fil.");

    // 10 à 12 passions populaires (+ la tuile « Voir toutes »).
    const populaires = await page.locator("#frGrid .fr-tile:not(.fr-tile-more)").count();
    expect(populaires).toBeGreaterThanOrEqual(10);
    expect(populaires).toBeLessThanOrEqual(12);

    // « Voir toutes les passions » déplie le catalogue entier.
    await page.locator("#frGrid .fr-tile-more").click();
    const toutes = await page.locator("#frGrid .fr-tile").count();
    expect(toutes).toBeGreaterThan(populaires);

    // Recherche COMMUNE : un synonyme trouve sa passion…
    await page.fill("#frSearch", "gaming");
    await expect(page.locator('#frGrid [data-fr-passion="jeuxvideo"]')).toHaveCount(1);
    // …et une spécialité trouve sa passion parente.
    await page.fill("#frSearch", "pâtisserie");
    await expect(page.locator('#frGrid [data-fr-passion="cuisine"]')).toHaveCount(1);
  });

  test("choisir une spécialité sélectionne automatiquement sa passion principale", async ({ page }) => {
    await bootVisiteur(page);
    await page.evaluate(() => PassioFirstRun.ouvrirPersonnalisation("test"));
    await page.locator('#frGrid [data-fr-passion="musique"]').click();
    // La première passion suffit, les spécialités restent au choix.
    await expect(page.locator("#frValider")).toBeEnabled();
    await expect(page.locator("#frValider")).toHaveText("Voir mon fil (1)");
    const preciser = page.getByText("Préciser mes goûts", { exact: true });
    const guitare = page.locator('#frSpecs [data-fr-spec="musique-guitare"]');
    await expect(guitare).toBeHidden();
    await preciser.focus();
    await page.keyboard.press("Enter");
    await expect(guitare).toBeVisible();

    // On coche une spécialité d'une AUTRE passion, non encore choisie.
    await page.evaluate(() => PassioFirstRun.basculerSpecialite("photo-portrait"));
    expect(await page.evaluate(() => {
      const t = document.querySelector('#frGrid [data-fr-passion="photo"]');
      return !!t && t.classList.contains("is-on");
    })).toBe(true);
  });

  test("après validation, le Fil se personnalise IMMÉDIATEMENT, sans rechargement", async ({ page }) => {
    await bootVisiteur(page);
    let rechargements = 0;
    page.on("load", () => rechargements++);

    await page.evaluate(() => PassioFirstRun.ouvrirPersonnalisation("test"));
    await page.locator('#frGrid [data-fr-passion="moto"]').click();
    await page.locator("#frValider").click();
    await page.waitForTimeout(900);

    // Le moteur EXISTANT porte la sélection — aucun second moteur de fil.
    expect(await page.evaluate(() => Array.from(_activeFeedPassions))).toContain("moto");
    expect(await page.evaluate(() => state.selectedFeedPassions)).toContain("moto");
    // Persistée dans le format versionné.
    const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem("passio_first_run_v1")));
    expect(prefs.v).toBe(1);
    expect(prefs.passions).toContain("moto");
    // Aucun rechargement, aucun second onboarding.
    expect(rechargements).toBe(0);
    expect(await page.locator("#onboarding.active").count()).toBe(0);
    expect(await page.evaluate(feedActif)).toBe(true);

    // Et le fil montre bien des publications de cette passion.
    await page.waitForTimeout(600);
    expect(await page.locator("#feedList .post").count()).toBeGreaterThan(0);
  });

  // ⚠️ LE DÉFAUT DU 2026-09-02, ET SA MESURE. « Je sélectionne Sport, en dessous
  // tu proposes d'autres sports, exemple Vélo ; j'ai sélectionné Vélo et validé,
  // mais sur le fil tu affiches que Sport. » La spécialité était enregistrée
  // dans `passio_first_run_v1` et n'entrait JAMAIS dans `_activeFeedPassions` :
  // son identifiant était fabriqué (« sport:velo ») et ne désignait aucune
  // passion que le fil sache lire. Le choix précis existait dans les données et
  // nulle part à l'écran.
  //
  // Ce test mesure les TROIS étages, parce qu'un seul vert ne prouve rien :
  // l'identifiant est bien canonique, il arrive dans le moteur du fil, et une
  // bulle le NOMME dans le rail — c'est ce dernier point que Benjamin regardait.
  test("une spécialité choisie arrive dans le fil, et sa bulle la NOMME", async ({ page }) => {
    await bootVisiteur(page);
    await page.evaluate(() => PassioFirstRun.ouvrirPersonnalisation("test"));
    await page.locator('#frGrid [data-fr-passion="sport"]').click();

    // La puce proposée sous « Sport » porte l'identifiant RÉEL de la passion,
    // pas un identifiant inventé pour l'occasion.
    const preciser = page.getByText("Préciser mes goûts", { exact: true });
    await preciser.click();
    const puce = page.locator('#frSpecs [data-fr-spec="cyclisme"]');
    await puce.focus();
    await page.keyboard.press("Space");
    await expect(puce).toBeFocused();
    await expect(puce).toHaveAttribute("aria-pressed", "true");
    await preciser.click();
    await expect(puce).toBeHidden();
    await expect(page.locator("#frValider")).toHaveText("Voir mon fil (2)");
    await page.locator("#frValider").click();
    await page.waitForTimeout(1200);

    // ① Le moteur du fil connaît le choix PRÉCIS…
    const actives = await page.evaluate(() => Array.from(_activeFeedPassions));
    expect(actives).toContain("cyclisme");
    // ② …sans avoir perdu la passion parente : les critères sont additifs.
    expect(actives).toContain("sport");
    expect(await page.evaluate(() => state.selectedFeedPassions)).toContain("cyclisme");
    // ③ Et le rail du Fil l'affiche sous son vrai nom — pas « ✨ Passion »,
    // le repli de `passionById` quand le référentiel plat n'est pas chargé.
    const bulle = page.locator('#profileStrip [data-passion-tile="cyclisme"]');
    await expect(bulle).toHaveCount(1, { timeout: 15000 });
    await expect(bulle).toContainText("Vélo", { timeout: 15000 });

    // La modification reprend les goûts enregistrés, visibles et cochés.
    await page.evaluate(() => PassioFirstRun.ouvrirPersonnalisation("menu"));
    await expect(puce).toBeVisible();
    await expect(puce).toHaveAttribute("aria-pressed", "true");
    await puce.click();
    await expect(page.locator("#frValider")).toHaveText("Voir mon fil (1)");
  });

  // ⚠️ LE CORRECTIF NE DOIT PAS COÛTER LE DÉMARRAGE. Nommer une spécialité
  // demande le référentiel plat (568 Ko), que PERSONNE ne charge au boot — c'est
  // une décision d'architecture, tenue par `passions-plates.spec.js` ⑤.
  // `appliquerPrefs` tourne à CHAQUE entrée directe : le demander sans condition
  // l'aurait retournée pour tout visiteur qui repasse, et le test ⑤ ne l'aurait
  // pas vu (il démarre sur un compte, donc hors de ce parcours). Les deux cas
  // sont donc mesurés ici, et il faut LES DEUX : sans le premier, la dépense est
  // libre ; sans le second, on peut « économiser » jusqu'à ne plus rien nommer.
  test("le référentiel plat n'est demandé au démarrage QUE si une spécialité l'exige", async ({ page }) => {
    const prefsBase = { v: 1, passions: ["moto"], specialites: [], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 };

    // Rien que des passions du socle embarqué : elles se nomment sans lui.
    await bootVisiteur(page, { sansBienvenue: true, prefs: prefsBase });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.PassioPassions._etat().pret),
      "le référentiel a été chargé au démarrage alors qu'aucune spécialité ne l'exigeait").toBe(false);
    // La preuve que la mesure porte : la bulle de « moto » est bien là, nommée.
    await expect(page.locator('#profileStrip [data-passion-tile="moto"]')).toHaveCount(1);
  });

  test("… et il l'est quand une spécialité déjà choisie doit être nommée", async ({ page }) => {
    await bootVisiteur(page, {
      sansBienvenue: true,
      prefs: { v: 1, passions: ["moto"], specialites: ["moto-balade"], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 },
    });
    expect(await page.evaluate(() => Array.from(_activeFeedPassions))).toContain("moto-balade");
    const bulle = page.locator('#profileStrip [data-passion-tile="moto-balade"]');
    await expect(bulle).toHaveCount(1, { timeout: 15000 });
    await expect(bulle).toContainText("Balade", { timeout: 15000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 4. TOUR CONTEXTUEL
// ─────────────────────────────────────────────────────────────────────────
test.describe("Tour contextuel", () => {
  test("trois indications au maximum, non bloquantes, mémorisées, relançables", async ({ page }) => {
    await bootVisiteur(page);
    await page.getByRole("button", { name: "Choisir mes passions" }).click();
    await page.getByRole("button", { name: "Revoir les repères" }).click();

    const bulle = page.locator(".fr-tip");
    await expect(bulle).toBeVisible({ timeout: 15000 });
    await expect(bulle.locator(".fr-tip-title")).toHaveText("Ce qui t'inspire");
    await expect(bulle.locator(".fr-tip-text")).toContainText(/publication/i);
    await expect(bulle.locator(".fr-tip-text")).toContainText("Rencontrer");
    await expect(bulle).toHaveAccessibleDescription(await bulle.locator(".fr-tip-text").innerText());
    await expect(page.locator(".fr-tip-cible")).toHaveAttribute("data-v2-key", "meet");
    // Une seule bulle à la fois — jamais d'accumulation de fenêtres.
    expect(await bulle.count()).toBe(1);
    // Non bloquante : elle ne couvre pas l'écran et le fil reste défilable.
    const b = await bulle.boundingBox();
    expect(b.height).toBeLessThan(page.viewportSize().height * 0.4);

    // Fermée par « Compris », elle ne revient pas.
    await page.locator(".fr-tip-ok").click();
    await expect(bulle).toHaveCount(0);
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => {
      const t = document.querySelector(".fr-tip");
      return t ? t.getAttribute("data-fr-tip") : null;
    })).not.toBe("decouvrir");

    // Mémorisée dans les préférences versionnées.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("passio_first_run_v1")).tour.decouvrir)).toBe(true);

    // Relançable : les trois repères repartent de zéro.
    await page.evaluate(() => PassioFirstRun.relancerTour());
    await page.waitForTimeout(1400);
    await expect(page.locator('.fr-tip[data-fr-tip="decouvrir"]')).toHaveCount(1);
  });

  test("l'étape « Rencontrer » apparaît à la première ouverture de l'écran IRL", async ({ page }) => {
    await bootVisiteur(page, { sansBienvenue: true, prefs: { v: 1, passions: ["moto"], specialites: [], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 } });
    await page.locator('.app-nav-v2 [data-v2-key="meet"]').click();
    const bulle = page.locator('.fr-tip[data-fr-tip="rencontrer"]');
    await expect(bulle).toHaveCount(1);
    await expect(bulle.locator(".fr-tip-title")).toHaveText("Ce que tu veux vivre");
    await expect(bulle.locator(".fr-tip-text")).toHaveText("Cherche une activité ou une ville. Tu peux explorer sans partager ta position.");
    await expect(page.locator(".fr-tip-cible")).toHaveAttribute("id", "v4a0Search");
  });

  test("la feuille Créer écarte le repère visible et garde le focus quand un repère attend", async ({ page }) => {
    await bootVisiteur(page, { sansBienvenue: true, prefs: { v: 1, tour: { decouvrir: true } } });
    const creer = page.locator('#appNavV2 [data-v2-key="create"]');
    const feuille = page.locator("#v2CreateSheet");
    await expect(page.locator('.fr-tip[data-fr-tip="creer"]')).toBeVisible();
    await creer.click();
    await expect(feuille).toBeVisible();
    await expect(page.locator(".fr-tip, .fr-tip-cible")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(feuille).toBeHidden();

    // Rejouer et ouvrir la feuille dans le même tour garantit que l'ouverture
    // précède l'échéance du repère, même lorsque le navigateur est lent.
    await creer.evaluate((bouton) => { PassioFirstRun.relancerTour(); bouton.click(); });
    await expect(feuille).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.locator(".fr-tip, .fr-tip-cible")).toHaveCount(0);
    await expect(feuille.locator(".v2-sheet-item").first()).toBeFocused();
    expect(await page.evaluate(() => !!PassioFirstRun.prefs().tour.decouvrir)).toBe(false);
  });

  test("navigation clavier : Entrée active une seule fois, Échap ferme", async ({ page }) => {
    await bootVisiteur(page);
    await page.getByRole("button", { name: "Choisir mes passions" }).click();
    await page.getByRole("button", { name: "Revoir les repères" }).click();
    await expect(page.locator(".fr-tip")).toBeVisible({ timeout: 15000 });

    // Le bouton « Compris » reçoit le focus : la bulle est utilisable au clavier.
    expect(await page.evaluate(() => !!document.activeElement && document.activeElement.classList.contains("fr-tip-ok"))).toBe(true);

    // ⚠️ DOUBLE ACTIVATION. app-08 porte un délégué clavier générique pour tout
    // `[role="button"]` NON natif. Nos boutons sont des `<button>` natifs, que ce
    // délégué exclut : une frappe = une activation. On le PROUVE en comptant les
    // clics reçus, pas en le supposant.
    await page.evaluate(() => {
      window.__clics = 0;
      document.querySelector(".fr-tip-ok").addEventListener("click", () => { window.__clics++; });
    });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__clics)).toBe(1);
    await expect(page.locator(".fr-tip")).toHaveCount(0);

    // Échap ferme aussi, sans toucher au reste.
    await page.evaluate(() => PassioFirstRun.relancerTour());
    await page.waitForTimeout(1400);
    await expect(page.locator(".fr-tip")).toHaveCount(1);
    await page.locator(".fr-tip-ok").focus();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await expect(page.locator(".fr-tip")).toHaveCount(0);
  });

  test("le premier tour garde trois repères et laisse Profil, Messages et Studio libres", async ({ page }) => {
    await bootVisiteur(page, { sansBienvenue: true, prefs: { v: 1, passions: ["moto"], specialites: [], intents: [], tour: {}, bienvenue: "vue", retour: null, migre: false, debut: 1 } });

    // Les trois surfaces du premier tour portent leur formulation courte.
    // ⚠️ CHAQUE ÉTAPE EST ANCRÉE À UN ÉLÉMENT DE SON ÉCRAN : `montrerHint` et
    // `montrerEtape` refusent une cible sans `offsetParent`, donc demander
    // « Rencontrer » depuis le Fil ne pose rien — et le test échouerait pour une
    // raison qui n'a rien à voir avec ce qu'il mesure. On navigue d'abord.
    const attendus = [
      ["decouvrir", "feed", "Ce qui t'inspire"],
      ["rencontrer", "irl", "Ce que tu veux vivre"],
      ["creer", "feed", "Ce que tu veux partager"],
    ];
    for (const [etape, ecran, formule] of attendus) {
      await page.evaluate(([e, ec]) => {
        PassioFirstRun.fermerBulle();
        PassioFirstRun.prefs().tour = {};
        goTo(ec);
      }, [etape, ecran]);
      await page.waitForTimeout(900);
      await page.evaluate((e) => { PassioFirstRun.fermerBulle(); PassioFirstRun.prefs().tour = {}; PassioFirstRun.montrerEtape(e); }, etape);
      await page.waitForTimeout(300);
      const bulle = page.locator(`.fr-tip[data-fr-tip="${etape}"]`);
      await expect(bulle.locator(".fr-tip-title")).toHaveText(formule);
      await expect(bulle.locator(".fr-tip-eyebrow")).toHaveCount(0);
      if (etape === "creer") {
        await expect(bulle.locator(".fr-tip-text")).toContainText(/publication/i);
        await expect(bulle.locator(".fr-tip-text")).toContainText(/sortie/i);
      }
    }
    await page.evaluate(() => { PassioFirstRun.fermerBulle(); goTo("feed"); });
    await page.waitForTimeout(600);

    // ⚠️ LOT-13 (audit UX/UI du 2026-11-10, ENT-C05) : Profil / Messages / Studio
    // ne posent PLUS de repère à leur ouverture — neuf repères interrompaient
    // chaque premier passage. Les trois marches du tour restent les seules.
    for (const ecran of ["profiles", "messages", "studio"]) {
      await page.evaluate((ec) => { PassioFirstRun.fermerBulle(); PassioFirstRun.prefs().tour = {}; goTo(ec); }, ecran);
      await page.waitForTimeout(1200);
      await expect(page.locator(".fr-tip"), `aucun repère posé à l'ouverture de ${ecran}`).toHaveCount(0);
    }
    // Et une marche du tour ne recouvre plus sa cible : carte + contour.
    await page.evaluate(() => { goTo("feed"); PassioFirstRun.prefs().tour = {}; });
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      PassioFirstRun.fermerBulle();
      PassioFirstRun.prefs().tour = {};
      if (!PassioFirstRun.montrerEtape("decouvrir")) return null;
      const b = document.querySelector(".fr-tip").getBoundingClientRect();
      const c = document.querySelector(".fr-tip-cible");
      const t = c && c.getBoundingClientRect();
      return { contour: !!c, chevauche: !!t && !(b.bottom <= t.top || b.top >= t.bottom) };
    });
    expect(r, "la marche « Découvrir » s'affiche").not.toBeNull();
    expect(r.contour, "la cible porte un contour").toBe(true);
    expect(r.chevauche, "la bulle ne recouvre pas sa cible").toBe(false);
    await page.evaluate(() => PassioFirstRun.fermerBulle());
    expect(await page.locator(".fr-tip-cible").count(), "le contour part avec la bulle").toBe(0);
  });
});

test.describe("Aides au geste", () => {
  // Les trois repères de navigation ont déjà été lus. Seul le geste testé peut
  // déclencher une aide ; les passions choisies viennent des préférences invité.
  async function demarrerAides(page, passions = []) {
    await bootVisiteur(page, {
      sansBienvenue: true,
      prefs: { v: 1, passions, specialites: [], intents: [], tour: { decouvrir: true, rencontrer: true, creer: true } },
    });
  }

  const zones = [
    ['#profileStrip [data-passion-tile="__suivis__"]', "suivis", "Les personnes que tu suis"],
    ['#profileStrip [data-passion-tile]:not([data-passion-tile="__suivis__"])', "passions", "Tes passions dans le fil"],
    ['#feedIntentSelector [data-intent="learn"]', "envies", "Filtrer les publications"],
  ];

  for (const [selecteur, etape, titre] of zones) {
    test(`toucher ${etape} explique ${etape}, une seule fois`, async ({ page }) => {
      // Une passion désactivée peut quitter le rail visiteur. Une autre reste
      // disponible pour vérifier que l'aide déjà lue ne revient pas.
      await demarrerAides(page, etape === "passions" ? ["moto", "musique"] : []);
      const cible = page.locator(selecteur).first();
      const bulle = page.locator(`.fr-tip[data-fr-tip="${etape}"]`);
      await expect(page.locator(".fr-tip")).toHaveCount(0);
      await cible.click();
      await expect(bulle.locator(".fr-tip-title")).toHaveText(titre);
      if (etape === "envies") await expect(cible).toHaveAttribute("aria-pressed", "true");

      await bulle.locator(".fr-tip-ok").click();
      await cible.click();
      await page.waitForTimeout(750); // le rappel au geste est différé
      await expect(page.locator(".fr-tip")).toHaveCount(0);
    });
  }

  test("la story se lit sans bulle et son aide apparaît une seule fois au retour au fil", async ({ page }) => {
    await demarrerAides(page);
    // La première vignette ouvre « Ta story ». Une vignette d'auteur ouvre bien le lecteur.
    const story = page.locator("#storiesRowFeed .story-item:not(:first-child)").first();
    const lecteur = page.locator("#storyViewer");
    const bulle = page.locator('.fr-tip[data-fr-tip="stories"]');
    await expect(page.locator(".fr-tip")).toHaveCount(0);
    await story.click();
    await expect(lecteur).toBeVisible();
    await page.waitForTimeout(750); // couvre l'ancien déclenchement pendant la lecture à 450 ms
    await expect(lecteur).toBeVisible();
    await expect(page.locator(".fr-tip")).toHaveCount(0);
    expect(await page.evaluate(() => !!PassioFirstRun.prefs().tour.stories)).toBe(false);

    const auteur = lecteur.locator("#storyAuthor");
    const nom = await auteur.innerText();
    await auteur.click();
    const profil = page.locator("#modalContent");
    await expect(lecteur).toBeHidden();
    await expect(profil).toBeVisible();
    await expect(profil).toContainText(nom);
    await page.waitForTimeout(750);
    await expect(bulle).toHaveCount(0);
    expect(await page.evaluate(() => !!PassioFirstRun.prefs().tour.stories)).toBe(false);
    await profil.locator(".modal-close").click();
    await expect(profil).toBeHidden();

    await story.click();
    await expect(lecteur).toBeVisible();
    await lecteur.getByRole("button", { name: "Fermer", exact: true }).click();
    await expect(lecteur).toBeHidden();
    await expect(bulle.locator(".fr-tip-title")).toHaveText("Les stories durent 24 h");
    await bulle.locator(".fr-tip-ok").click();
    await story.click();
    await expect(lecteur).toBeVisible();
    await lecteur.getByRole("button", { name: "Fermer", exact: true }).click();
    await expect(lecteur).toBeHidden();
    await page.waitForTimeout(750);
    await expect(page.locator(".fr-tip")).toHaveCount(0);
  });

  test("le geste n'est jamais empêché : la commande touchée agit quand même", async ({ page }) => {
    // ⚠️ L'aide s'affiche APRÈS le geste, elle ne le remplace pas. Sans cette
    // garantie, la première tape sur une passion serait avalée par l'explication
    // — l'utilisateur toucherait deux fois pour un effet.
    await bootVisiteur(page, { sansBienvenue: true });
    // ⚠️ AVANT TOUT CHOIX, LE RAIL NE CONTIENT QUE « Suivis ». `renderProfileStrip`
    // rend les passions DU COMPTE (`state.user.profiles`), et un visiteur n'en a
    // aucune : les tuiles n'apparaissent qu'une fois ses passions choisies.
    // Chercher ici une tuile de passion, c'est chercher ce qui n'existe pas
    // encore — mesuré, pas déduit. On mesure donc ce que le test veut vraiment
    // dire : le geste n'est pas AVALÉ par l'aide, quel que soit le bouton.
    const tuile = page.locator("#profileStrip .profile-tile").first();
    await expect(tuile).toBeVisible({ timeout: 15000 });
    const avant = await page.evaluate(() => ({
      passions: Array.from(_activeFeedPassions).join(","),
      suivis: state.feedFollowingOn !== false,
    }));
    await tuile.click();
    await page.waitForTimeout(1200);
    const apres = await page.evaluate(() => ({
      passions: Array.from(_activeFeedPassions).join(","),
      suivis: state.feedFollowingOn !== false,
    }));
    expect(apres.passions !== avant.passions || apres.suivis !== avant.suivis).toBe(true);
  });

  test("toute aide déclarée a une ancre RÉELLEMENT atteignable", async ({ page }) => {
    // ⚠️ CE TEST EST LE VERROU DE LA FAMILLE, pas d'un cas. Une aide « bobines »
    // a été livrée le 2026-09-01 avec une ancre qui n'existait pas :
    // `.app-nav-v2 [data-v2-key="reels"]` ne matche rien (`DESTINATIONS` n'a
    // pas cette clé) et son repli `.app-nav .nav-bobines` vit dans la nav
    // historique que UI-1 met en `display: none`. Résultat mesuré : 0×0,
    // `offsetParent` nul, `montrerEtape("bobines")` toujours `false`. L'aide
    // était morte — et rien ne le disait, parce qu'aucun test ne l'exerçait.
    // C'est la famille « une règle qui survit à la disparition de sa cible »,
    // déjà payée trois fois dans ce projet. On mesure donc l'ancre de CHAQUE
    // aide au geste, pas seulement celles qu'on a pensé à tester.
    await demarrerAides(page, ["moto"]);
    const bilan = await page.evaluate(() => {
      const out = [];
      for (const [selecteur, id] of PassioFirstRun.zonesGeste()) {
        const zone = document.querySelector(selecteur);
        const cible = PassioFirstRun.cibleEtape(id);
        const r = cible ? cible.getBoundingClientRect() : null;
        out.push({
          id,
          selecteur,
          zonePresente: !!zone,
          cibleTrouvee: !!cible,
          cibleVisible: !!(cible && cible.offsetParent && r && (r.width || r.height)),
        });
      }
      return out;
    });
    // Au moins une aide, sinon le test ne prouve rien.
    expect(bilan.length).toBeGreaterThan(0);
    for (const z of bilan) {
      // La ZONE peut légitimement être un repli absent (`#moodSelector` est
      // masqué sous UI-7) — ce qui ne doit JAMAIS arriver, c'est qu'AUCUNE des
      // zones d'une aide ne soit présente, ou que sa cible soit invisible.
      expect(z.cibleTrouvee, `aide « ${z.id} » : cible introuvable`).toBe(true);
      expect(z.cibleVisible, `aide « ${z.id} » : cible présente mais INVISIBLE (0×0 ou offsetParent nul)`).toBe(true);
    }
    const idsAvecZone = new Set(bilan.filter((z) => z.zonePresente).map((z) => z.id));
    for (const z of bilan) {
      expect(idsAvecZone.has(z.id), `aide « ${z.id} » : aucune de ses zones n'existe dans le DOM`).toBe(true);
    }
  });

  test("jamais deux bulles à l'écran en même temps", async ({ page }) => {
    await bootVisiteur(page, { sansBienvenue: true });
    await page.locator("#profileStrip .profile-tile").first().click();
    await page.waitForTimeout(900);
    await page.locator("#feedIntentSelector .feed-intent-btn").first().click();
    await page.waitForTimeout(1400);
    expect(await page.locator(".fr-tip").count()).toBeLessThanOrEqual(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 5. GATES D'AUTHENTIFICATION
// ─────────────────────────────────────────────────────────────────────────
test.describe("Gate d'authentification", () => {
  test("le gate EXPLIQUE l'action demandée, et propose trois issues", async ({ page }) => {
    await bootVisiteur(page);
    const cas = [
      ["suivre", "Crée ton compte pour suivre cette personne"],
      ["rejoindre", "Crée ton compte pour participer à cette activité"],
      ["publier", "Crée ton compte pour publier ta création"],
      ["preferences", "Crée ton compte pour conserver tes passions"],
    ];
    for (const [ctx, attendu] of cas) {
      const autorise = await page.evaluate((c) => requireAuthentication(c), ctx);
      expect(autorise).toBe(false); // l'action est ARRÊTÉE
      await expect(page.locator("#modalContent")).toContainText(attendu);
      await expect(page.locator("#modalContent")).toContainText("Tes passions et tes préférences seront conservées.");
      // Le pitch principal n'a pas d'écran à lui : il apparaît là où il sert,
      // au moment où quelqu'un décide s'il crée un compte.
      await expect(page.locator("#modalContent .fr-gate-pitch")).toContainText("Toutes tes passions. Une seule identité.");
      await expect(page.locator("#modalContent")).toContainText("Créer mon compte");
      await expect(page.locator("#modalContent")).toContainText("J'ai déjà un compte");
      await expect(page.locator("#modalContent")).toContainText("Continuer à explorer");
      await page.evaluate(() => closeModal());
    }
  });

  test("un visiteur lit la discussion, sans écrire ni pouvoir aimer", async ({ page }) => {
    await bootVisiteur(page);
    await page.evaluate(() => openComments(allFeedPosts()[0].id));
    await expect(page.locator("#modalContent")).toContainText("Créer un compte pour répondre");
    await expect(page.locator("#newComment, [data-action=like]")).toHaveCount(0);
  });

  test("une activité de DÉMONSTRATION refuse la participation, sans promettre un compte", async ({ page }) => {
    await bootVisiteur(page);
    // On neutralise le gate d'auth pour isoler la garde « exemple » : c'est elle
    // qu'on mesure, et elle doit s'appliquer AVANT toute écriture.
    await page.evaluate(async () => {
      window.__toasts = [];
      const vrai = window.toast;
      window.toast = function (t) { window.__toasts.push(String(t)); return vrai.apply(null, arguments); };
      window.requireAuthentication = () => true;
      const ev = allEvents().find((e) => /^e\d+$/.test(e.id));
      window.__evid = ev && ev.id;
      if (ev) await setEventRsvp(ev.id, "going");
    });
    await page.waitForTimeout(400);
    const toasts = await page.evaluate(() => window.__toasts);
    expect(toasts.join(" ")).toContain("exemple");
    // Aucune participation n'a été enregistrée.
    expect(await page.evaluate(() => myRsvp(window.__evid))).toBeFalsy();
  });

  test("TOUTES les portes d'écriture sont gardées, y compris celles des bobines", async ({ page }) => {
    await bootVisiteur(page);
    // ⚠️ Le lecteur de bobines et la feuille de commentaires ont leurs PROPRES
    // chemins d’écriture en plus de submitComment.
    // des portes ouvertes. Ce test énumère la surface entière : il rougira le
    // jour où un nouveau point d'écriture oubliera son gate.
    const portes = [
      "submitComment", "submitCommentSheet", "toggleFollowUser",
      "sendMessage", "sendMessageFp", "publishPost", "mePublish",
      "openCreateEvent", "submitEvent", "setEventRsvp",
      "submitReelComment",
      // ⚠️ `meOpen` a été ajoutée le 2026-09-01, après mesure. `mePublish`
      // était gardée, pas elle — or c'est `meOpen` qui OUVRE l'éditeur média en
      // `phase-capture`, donc qui demande l'accès CAMÉRA. Un visiteur touchant
      // « Ta story » dans la rangée du Fil y tombait à une seule tape de
      // l'entrée directe. Garder la seule fonction qui écrit ne suffit pas :
      // il faut garder celle qui ouvre la porte.
      "meOpen",
    ];
    const resultat = await page.evaluate((noms) => {
      const sansGate = [];
      const absentes = [];
      for (const n of noms) {
        if (typeof window[n] !== "function") { absentes.push(n); continue; }
        // Le gate ouvre la modale : on la referme et on regarde si elle s'est
        // ouverte. Une porte gardée l'ouvre, une porte ouverte ne l'ouvre pas.
        closeModal();
        try { window[n]("x", "y"); } catch (e) { /* l'important est le gate, pas la suite */ }
        const ouverte = !!document.querySelector("#modalBackdrop.active")
          && /Crée ton compte/.test(document.getElementById("modalContent").textContent || "");
        if (!ouverte) sansGate.push(n);
      }
      closeModal();
      return { sansGate, absentes };
    }, portes);

    expect(resultat.absentes).toEqual([]);   // aucun nom n'a été renommé sans suite
    expect(resultat.sansGate).toEqual([]);   // aucune porte n'est restée ouverte
  });

  test("« Ta story » n'ouvre PAS la caméra à un visiteur", async ({ page }) => {
    // Le contrôle par nom de fonction ci-dessus prouve le gate ; celui-ci
    // prouve l'EFFET, sur le geste réel, parce que c'est l'effet qui comptait :
    // l'éditeur média ne doit jamais recevoir sa classe `open`, seul moment où
    // la capture démarre et où le navigateur réclame la caméra. ⚠️ Aucun
    // contrôle d'ÉCRAN ne verrait ce défaut — `#mediaEditor` se pose par-dessus
    // le Fil, qui reste l'écran actif.
    await bootVisiteur(page, { sansBienvenue: true });
    const rail = page.locator("#storiesRowFeed .story-item").first();
    await expect(rail).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => PassioFirstRun.fermerBulle());
    await rail.click();
    await page.waitForTimeout(1000);
    const r = await page.evaluate(() => ({
      editeurOuvert: !!(document.getElementById("mediaEditor") || {}).classList
        && document.getElementById("mediaEditor").classList.contains("open"),
      gate: !!document.querySelector("#modalBackdrop.active")
        && /Crée ton compte/.test((document.getElementById("modalContent") || {}).textContent || ""),
    }));
    expect(r.editeurOuvert).toBe(false);
    expect(r.gate).toBe(true);
  });

  test("le contenu de démonstration est étiqueté « Exemple PASSIO »", async ({ page }) => {
    await bootVisiteur(page);
    expect(await page.locator("#feedList .fr-demo-tag").count()).toBeGreaterThan(0);
    await expect(page.locator("#feedList .fr-demo-tag").first()).toHaveText("Exemple PASSIO");
  });

  // ⚠️ LE CAS QUI MANQUAIT, ET QUI EST TOUT LE SUJET (2026-09-10). Les trois
  // garanties de démonstration — étiquette, chiffres muets, participation
  // refusée — étaient conditionnées à `estVisiteur()`. Elles s'éteignaient donc
  // à la création du compte, c'est-à-dire pour les personnes à qui l'application
  // est envoyée en test. Mesuré : 550 publications de démonstration et 29 faux
  // comptes contre 33 publications réelles en production.
  async function bootCompteInscrit(page) {
    await couperReseauSupabase(page);
    await page.addInitScript(
      ([k, t, st]) => {
        sessionStorage.setItem(k, t);
        sessionStorage.setItem("passio_pwa_dismissed", "1");
        localStorage.setItem("passio_first_run_experience_v1", "1"); // drapeau ACTIF
        localStorage.setItem("passio_mvp_state_v1", JSON.stringify(st));
      },
      [GATE_KEY, GATE_TOKEN, etatOnboarde()]
    );
    await sansDonneesDistantes(page);
    await page.goto("/index.html");
    await page.waitForTimeout(3200);
  }

  test("un compte inscrit voit lui aussi l'étiquette « Exemple PASSIO »", async ({ page }) => {
    await bootCompteInscrit(page);

    // La prémisse : ce n'est PAS un visiteur — sans quoi le cas serait vert
    // sans rien distinguer de celui d'au-dessus.
    expect(await page.evaluate(() => PassioFirstRun.estVisiteur())).toBe(false);

    expect(await page.locator("#feedList .fr-demo-tag").count()).toBeGreaterThan(0);
    await expect(page.locator("#feedList .fr-demo-tag").first()).toHaveText("Exemple PASSIO");
  });

  test("un compte inscrit ne peut pas s'inscrire à une activité de démonstration", async ({ page }) => {
    await bootCompteInscrit(page);
    expect(await page.evaluate(() => PassioFirstRun.estVisiteur())).toBe(false);

    const r = await page.evaluate(() => {
      const demo = { id: "e1", organizerId: "u_lea", attendees: [] };
      const vraie = { id: "3f1c9a12-0000-4000-8000-000000000001", organizerId: "abc", attendees: [] };
      return {
        demoRefusee: PassioFirstRun.participationPossible(demo),
        vraieAcceptee: PassioFirstRun.participationPossible(vraie),
        chiffresMuets: PassioFirstRun.masquerChiffresDemo(demo),
        chiffresVraie: PassioFirstRun.masquerChiffresDemo(vraie),
      };
    });
    expect(r.demoRefusee).toBe(false);   // refusée
    expect(r.vraieAcceptee).toBe(true);  // une vraie rencontre reste ouverte
    expect(r.chiffresMuets).toBe(true);
    expect(r.chiffresVraie).toBe(false);

    // ⚠️ ET LE CÂBLAGE À LA SOURCE : `setEventRsvp` est le SEUL appelant, et il
    // vit derrière `requireAuthentication`/`requireAdmission`, un chemin que ce
    // banc ne parcourt pas. Sans ce contrôle, la garde pourrait être supprimée
    // de l'appelant sans qu'un seul cas ne rougisse.
    // (2026-11-27) `setEventRsvp` est devenue la FILE par activité : la garde vit
    // dans le moteur qu'elle appelle, `_setEventRsvpUn`. Les deux maillons sont lus.
    const cable = await page.evaluate(() => ({ porte: String(window.setEventRsvp || ""), moteur: String(window._setEventRsvpUn || "") }));
    expect(cable.porte, "la porte passe par le moteur").toContain("_setEventRsvpUn");
    expect(cable.moteur, "le moteur garde les activités de démonstration").toContain("participationPossible");
  });


  // ⚠️ LE PREMIER ÉCRAN APRÈS UNE INSCRIPTION ÉTAIT VIDE (2026-09-10).
  // Depuis « Confirm email », `signUp` ne rend pas de session : l'onboarding
  // (âge → prénom → passions) n'est jamais atteint, `boot()` fabrique un profil
  // de remplissage `_parDefaut` que `restoreFeedPassions` écarte, et le compte
  // arrive sans aucune passion active. Comme `feedFollowingOn` vaut `true` et
  // qu'il ne suit personne, il lisait « Tu ne suis encore personne » — pour
  // premier contact avec le produit. Le fil de découverte, qui existait, était
  // refusé au seul motif qu'un compte existe.
  test("un compte neuf sans passion ni abonnement reçoit le fil de découverte, pas un fil vide", async ({ page }) => {
    await bootCompteInscrit(page);

    const r = await page.evaluate(() => {
      // Un compte qui n'a traversé NI l'onboarding NI le panneau de passions :
      // seul le profil de remplissage de boot() est là, et il ne suit personne.
      state.user.profiles = [{ id: "pp_defaut", name: "Passionné", passion: "musique", _parDefaut: true }];
      state.user.following = [];
      _activeFeedPassions = new Set();
      const decouverte = PassioFirstRun.filDecouverte();

      // …et la contre-épreuve : dès qu'il a choisi UNE passion, la découverte
      // s'efface. Sans cette moitié, le cas serait vert sur un fil de découverte
      // devenu permanent, ce qui serait un autre défaut.
      state.user.profiles = [{ id: "pp_0", name: "Moi", passion: "musique" }];
      const apresChoix = PassioFirstRun.filDecouverte();

      // Et un compte qui SUIT quelqu'un a bien du contenu à lui montrer.
      state.user.profiles = [{ id: "pp_defaut", name: "Passionné", passion: "musique", _parDefaut: true }];
      state.user.following = ["u_lea"];
      const apresAbonnement = PassioFirstRun.filDecouverte();

      return { decouverte, apresChoix, apresAbonnement, visiteur: PassioFirstRun.estVisiteur() };
    });

    expect(r.visiteur).toBe(false);        // la prémisse : c'est bien un COMPTE
    expect(r.decouverte).toBe(true);
    expect(r.apresChoix).toBe(false);
    expect(r.apresAbonnement).toBe(false);
  });

  test("une activité de démonstration n'invente ni proximité ni participants", async ({ page }) => {
    await bootVisiteur(page);
    await page.evaluate(() => goTo("irl"));
    await page.waitForTimeout(1600);

    const texte = await page.locator("#eventList").innerText();
    // Elle DIT ce qu'elle est… (LOT-5, IRL-C01 : « Activité d'exemple · pas
    // d'inscription », et une pastille « Exemple » à la place de « Je participe »)
    expect(texte).toContain("Activité d'exemple");
    // …et ne promet ni distance, ni participants. ⚠️ La distance venait d'un
    // point de RÉFÉRENCE, jamais de la position du visiteur (qu'on ne demande
    // pas) : posée sur un exemple, elle laissait croire à une rencontre à côté
    // de chez soi. Mesuré en capture avant correction : « environ 8,6 km ».
    expect(texte).not.toContain("environ ");
    expect(texte).not.toMatch(/\d+ participants?/);

    // Et le kill switch rend les chiffres historiques.
    await page.evaluate(() => { window.PASSIO_FIRST_RUN_V1 = false; renderIRL(); });
    await page.waitForTimeout(900);
    const apres = await page.locator("#eventList").innerText();
    expect(apres).not.toContain("Activité d'exemple");
    expect(apres).toMatch(/\d+ participants?/);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 6. MIGRATION DES PRÉFÉRENCES
// ─────────────────────────────────────────────────────────────────────────
test.describe("Transfert du mode invité", () => {
  const prefsInvite = {
    v: 1, passions: ["moto", "photo", "moto", "passion_qui_n_existe_pas"],
    // ⚠️ TROIS intérêts valides au total (moto, moto-balade, photo) : depuis le
    // 2026-09-18 ils deviennent les PASSIONS du compte neuf, bornées par
    // `PASSIONS_OFFERTES` — un quatrième serait écarté par le plafond, ce qui
    // n'est pas le sujet de ces cas (voir fil-passions-du-compte.spec.js ⑤).
    specialites: ["moto-balade", "cuisine-barbecue"],
    intents: [], tour: { decouvrir: true }, bienvenue: "vue", retour: null, migre: false, debut: 1,
  };

  // ⚠️ LE VERROU DU DÉFAUT DU 2026-09-02 : « j'étais dans l'app sans compte pour
  // découvrir, j'ai mis plein de passions pour voir, ensuite je me suis connecté
  // à mon vrai compte et tu as mélangé les infos de la page de découverte avec
  // mon compte ». La version précédente FUSIONNAIT en se croyant prudente parce
  // qu'elle n'écrasait rien — mais « ne rien écraser » n'est pas « ne rien
  // ajouter ».
  test("un compte qui a DÉJÀ ses passions n'en reçoit AUCUNE de l'exploration", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const r = await page.evaluate(() => {
      // Le compte, tel que le serveur le rend : ses passions à lui, et rien du
      // visiteur. C'est `window._comptePassionsServeur` que pose
      // `supaLoadUserState` (app-02) d'après le blob `user_state` reçu.
      window._comptePassionsServeur = true;
      state.selectedFeedPassions = ["musique"];
      state.user.profiles = [{ id: "pp_0", name: "Moi", passion: "musique", emoji: "🎸", createdAt: 1 }];
      state.onboarded = true;
      const migre = PassioFirstRun.migrerPreferences();
      return { migre, passions: state.selectedFeedPassions.slice(),
               specs: state.user.passionSpecialites || [],
               prefsApres: PassioFirstRun.prefs() };
    });

    expect(r.migre).toBe(false);
    // Le compte est INTACT : ni ajout en queue, ni réordonnancement.
    expect(r.passions).toEqual(["musique"]);
    expect(r.passions).not.toContain("moto");
    expect(r.passions).not.toContain("photo");
    expect(r.specs).not.toContain("moto:balade");
    // Et les préférences d'exploration sont abandonnées pour de bon : aucun
    // chemin futur (rechargement, second boot) ne peut les reproposer.
    expect(r.prefsApres.migre).toBe(true);
    expect(r.prefsApres.passions).toEqual([]);
    expect(r.prefsApres.specialites).toEqual([]);
  });

  // Même prémisse, mais SANS verdict serveur (hors ligne, SDK coupé) : le repli
  // local ne retient que ce qui ne peut PAS venir de l'exploration.
  test("hors ligne, le repli protège quand même le compte qui a ses passions", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const r = await page.evaluate(() => {
      delete window._comptePassionsServeur;         // aucun verdict rendu
      state.selectedFeedPassions = ["musique"];      // « musique » n'est pas du visiteur
      state.user.profiles = [];
      state.onboarded = true;
      return { possede: PassioFirstRun.comptePossedeSesPassions(),
               migre: PassioFirstRun.migrerPreferences(),
               passions: state.selectedFeedPassions.slice() };
    });
    expect(r.possede).toBe(true);
    expect(r.migre).toBe(false);
    expect(r.passions).toEqual(["musique"]);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // LE PROFIL « MUSIQUE » FABRIQUÉ PAR boot() N'EST PAS UN CHOIX (2026-09-02)
  //
  // ⚠️ TROIS DÉFAUTS EN DÉCOULAIENT, tous trouvés par la revue adversariale.
  // Quand le serveur ne rend aucun profil, `boot()` (app-08) en fabrique un avec
  // `allPassions()[0]` — « Musique ». Le compter comme une passion du compte
  // faisait JETER les passions que le visiteur venait de choisir, et le
  // concaténer en tête en faisait sa passion PRIMAIRE.
  // ══════════════════════════════════════════════════════════════════════════
  test("le profil de remplissage de boot() ne fait pas passer un compte neuf pour un compte garni", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const r = await page.evaluate(() => {
      delete window._comptePassionsServeur;      // pas de verdict : on éprouve le repli local
      state.selectedFeedPassions = [];
      // Exactement ce que fabrique `boot()` quand le serveur ne rend rien.
      state.user.profiles = [{ id: "pp_0", name: "Moi", passion: "musique", emoji: "🎸", createdAt: 1, _parDefaut: true }];
      state.onboarded = true;
      const possede = PassioFirstRun.comptePossedeSesPassions();
      const migre = PassioFirstRun.migrerPreferences();
      return { possede, migre, passions: state.selectedFeedPassions.slice() };
    });
    expect(r.possede).toBe(false);          // ⚠️ valait `true` avant le correctif
    expect(r.migre).toBe(true);
    expect(r.passions).toContain("moto");
    expect(r.passions).toContain("photo");
  });

  test("les choix du visiteur passent en TÊTE : le remplissage ne devient pas la passion primaire", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const r = await page.evaluate(() => {
      window._comptePassionsServeur = false;   // compte neuf, verdict serveur net
      // `restoreFeedPassions` a amorcé la sélection depuis le profil fabriqué.
      state.selectedFeedPassions = ["musique"];
      state.user.profiles = [{ id: "pp_0", name: "Moi", passion: "musique", emoji: "🎸", createdAt: 1, _parDefaut: true }];
      state.onboarded = true;
      PassioFirstRun.migrerPreferences();
      return state.selectedFeedPassions.slice();
    });
    // La passion PRIMAIRE est celle que la personne a réellement choisie.
    expect(r[0]).toBe("moto");
    expect(r).not.toEqual(["musique", "moto", "photo"]);
    expect(r).toContain("photo");
  });

  test("un compte NEUF adopte les choix du visiteur : dédoublonnés, nettoyés, une seule fois", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const resultat = await page.evaluate(() => {
      // Le compte qu'on vient de créer au bout de l'exploration : le serveur
      // n'a aucune passion pour lui, il n'a rien à défendre.
      window._comptePassionsServeur = false;
      state.user.profiles = [];
      state.onboarded = true;                       // le compte existe désormais
      const premier = PassioFirstRun.migrerPreferences();
      const apres1 = state.selectedFeedPassions.slice();
      const second = PassioFirstRun.migrerPreferences();  // relance : idempotente
      return { premier, second, apres1, apres2: state.selectedFeedPassions.slice(),
               specs: state.user.passionSpecialites, tour: state.firstRunTour,
               vivantes: (state.user.profiles || []).filter((p) => !p.archived).map((p) => p.passion) };
    });

    expect(resultat.premier).toBe(true);
    expect(resultat.second).toBe(false);              // ne tourne qu'une fois
    expect(resultat.apres1).toContain("moto");
    expect(resultat.apres1).toContain("photo");
    expect(resultat.apres1).not.toContain("passion_qui_n_existe_pas"); // identifiant inconnu nettoyé
    expect(resultat.apres1.filter((x) => x === "moto").length).toBe(1); // dédoublonné
    expect(resultat.apres2).toEqual(resultat.apres1);  // relance sans doublon
    // Une spécialité dont la passion parente n'a pas été retenue ne passe pas.
    expect(resultat.specs).toContain("moto-balade");
    expect(resultat.specs).not.toContain("cuisine-barbecue");
    // ⚠️ ET ELLES ARRIVENT DANS LE FIL. C'est le SECOND point d'écriture du
    // correctif du 2026-09-02 : `appliquerPrefs` sert le visiteur, celui-ci sert
    // le compte qu'il vient de créer. L'oublier ici referait perdre le choix
    // précis au moment exact où il devient durable — et le test de l'autre point
    // serait resté vert.
    expect(resultat.apres1).toContain("moto-balade");
    expect(resultat.apres1).not.toContain("cuisine-barbecue"); // parente non retenue
    // ⚠️ ET ELLES SONT LES PASSIONS DU COMPTE (2026-09-18) : le Fil et le Profil
    // disent la même chose — c'est le défaut de la capture de Benjamin.
    expect(resultat.vivantes).toEqual(resultat.apres1);
    // L'état du tour est reporté : on ne le relance pas depuis le début.
    expect(resultat.tour.decouvrir).toBe(true);
  });

  test("une interruption laisse la migration à refaire, et la refaire aboutit", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const r = await page.evaluate(() => {
      window._comptePassionsServeur = false;   // compte neuf : rien à défendre
      state.user.profiles = [];
      state.onboarded = true;
      // Panne au moment d'écrire : `setFeedPassions` lève.
      const vrai = window.setFeedPassions;
      window.setFeedPassions = function () { throw new Error("réseau"); };
      const echec = PassioFirstRun.migrerPreferences();
      const marqueApresEchec = PassioFirstRun.prefs().migre;
      window.setFeedPassions = vrai;
      const reussite = PassioFirstRun.migrerPreferences();
      return { echec, marqueApresEchec, reussite, passions: state.selectedFeedPassions };
    });
    expect(r.echec).toBe(false);
    expect(r.marqueApresEchec).toBe(false);  // le drapeau n'est posé qu'APRÈS le travail
    expect(r.reussite).toBe(true);
    expect(r.passions).toContain("moto");
  });

  test("après authentification : retour à la destination, et AUCUNE action rejouée", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const r = await page.evaluate(async () => {
      const journal = [];
      ["publishPost", "mePublish", "submitEvent", "sendMessage", "sendMessageFp", "setEventRsvp", "submitComment", "toggleFollowUser"]
        .forEach((n) => { if (typeof window[n] === "function") { window[n] = function () { journal.push(n); }; } });
      // Le visiteur voulait rejoindre une activité, depuis l'écran IRL.
      requireAuthentication("rejoindre");
      closeModal();
      // …puis le compte est créé (chemin réel : la fin d'`onbFinish`).
      window._comptePassionsServeur = false;   // compte neuf : rien à défendre
      state.user.profiles = [];
      state.onboarded = true;
      PassioFirstRun.apresAuthentification();
      await new Promise((r2) => setTimeout(r2, 900));
      return { journal, ecran: (document.querySelector(".screen.active") || {}).id,
               migre: PassioFirstRun.prefs().migre, passions: state.selectedFeedPassions };
    });
    // ⚠️ LE POINT CENTRAL DU LOT : rien n'est publié, envoyé ni rejoint tout seul.
    expect(r.journal).toEqual([]);
    expect(r.migre).toBe(true);
    expect(r.passions).toContain("moto");
    // La destination existait (« feed ») : on y revient proprement.
    expect(r.ecran).toBe("screen-feed");
  });

  test("une destination disparue ramène proprement dans Découvrir", async ({ page }) => {
    await bootVisiteur(page, { prefs: prefsInvite });
    const ecran = await page.evaluate(async () => {
      const p = PassioFirstRun.prefs();
      p.retour = { screen: "ecran-qui-nexiste-plus", hash: "", action: "suivre", scroll: 0 };
      state.onboarded = true;
      goTo("irl");
      PassioFirstRun.apresAuthentification();
      await new Promise((r) => setTimeout(r, 900));
      return (document.querySelector(".screen.active") || {}).id;
    });
    expect(ecran).toBe("screen-feed");
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 7. KILL SWITCH
// ─────────────────────────────────────────────────────────────────────────
test.describe("Kill switch", () => {
  test("drapeau COUPÉ : l'ancien parcours est restitué, sans aucune trace du lot", async ({ page }) => {
    await bootVisiteur(page, { flag: "off" });

    // La landing historique reprend la main — c'est le comportement d'avant.
    await expect(page.locator("#landing")).toHaveClass(/active/);
    expect(await page.evaluate(() => PassioFirstRun.actif())).toBe(false);
    expect(await page.evaluate(() => PassioFirstRun.estVisiteur())).toBe(false);
    expect(await page.evaluate(() => document.documentElement.classList.contains("passio-first-run"))).toBe(false);
    expect(await page.locator("#frWelcome").count()).toBe(0);
    expect(await page.locator(".fr-tip").count()).toBe(0);
    expect(await page.locator(".fr-demo-tag").count()).toBe(0);
    // Rien n'est écrit dans localStorage par le lot.
    expect(await page.evaluate(() => localStorage.getItem("passio_first_run_v1"))).toBeNull();
    // Et le gate laisse TOUT passer : aucune action n'est bloquée.
    expect(await page.evaluate(() => requireAuthentication("publier"))).toBe(true);
    expect(await page.evaluate(() => requireAuthentication("rejoindre"))).toBe(true);
    // Les entrées d'options du lot restent invisibles.
    await expect(page.locator(".fr-only").first()).toBeHidden();

    // ⚠️ ET LA MISE EN PAGE HISTORIQUE EST INTACTE. Une première version du bloc
    // CSS posait `#onboarding { position: relative }` pour ancrer le bouton
    // « ← Continuer à explorer » — or `.onboarding-shell` est déjà
    // `position: absolute; inset: 0`, et un sélecteur d'ID bat sa classe : la
    // règle transformait l'onboarding en bloc relatif POUR TOUT LE MONDE, drapeau
    // coupé compris. Aucun test ne l'aurait vu ; celui-ci le voit.
    expect(await page.evaluate(() => getComputedStyle(document.getElementById("onboarding")).position)).toBe("absolute");
    expect(await page.evaluate(() => document.querySelectorAll("#frBackToExplore").length)).toBe(0);
  });

  test("l'URL NORMALE suffit désormais, et le lot n'écrit toujours rien pour activer", async ({ page }) => {
    // ⚠️ CE CAS A ÉTÉ RETOURNÉ, pas supprimé. Il exigeait auparavant que
    // `?passio_preview=first-run-v1` active le parcours ET persiste un "1" —
    // la persistance servait à survivre au lien NEUF de la confirmation
    // d'e-mail. Depuis le basculement du 2026-09-01 le défaut est « actif » :
    // ce lien neuf tombe sur le parcours de toute façon, la persistance n'a plus
    // d'objet, et écrire une valeur positive masquerait une régression du
    // défaut. On mesure donc exactement l'inverse — actif SANS rien écrire.
    await bootVisiteur(page); // aucun paramètre, aucun drapeau posé
    expect(await page.evaluate(() => PassioFirstRun.actif())).toBe(true);
    expect(await page.evaluate(feedActif)).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("passio_first_run_experience_v1"))).toBeNull();

    // Et il survit à un rechargement sans qu'on ait rien persisté.
    await sansDonneesDistantes(page);
    await page.goto("/index.html");
    await page.waitForTimeout(3200);
    expect(await page.evaluate(() => PassioFirstRun.actif())).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("passio_first_run_experience_v1"))).toBeNull();
  });

  test("un ancien appareil d'aperçu (« 1 » persisté) reste coupable par le kill switch", async ({ page }) => {
    // ⚠️ On cesse d'ÉCRIRE le "1", on ne le renie pas : des appareils qui ont
    // testé l'aperçu en portent un. La coupure "0" est lue AVANT lui, donc un
    // kill switch posé sur un tel appareil gagne quand même. Sans cet ordre,
    // ces appareils-là seraient les seuls à ne plus pouvoir couper le lot.
    await bootVisiteur(page, { flag: "off" });
    await page.evaluate(() => localStorage.setItem("passio_first_run_experience_v1", "0"));
    expect(await page.evaluate(() => {
      const avant = localStorage.getItem("passio_first_run_experience_v1");
      localStorage.setItem("passio_first_run_experience_v1", "1");
      const avecUn = PassioFirstRun.actif();
      localStorage.setItem("passio_first_run_experience_v1", "0");
      const avecZero = PassioFirstRun.actif();
      localStorage.setItem("passio_first_run_experience_v1", avant);
      return { avecUn, avecZero };
    })).toEqual({ avecUn: true, avecZero: false });
  });
});

// ─────────────────────────────────────────────────────────────────────────
// 8. MOBILE
// ─────────────────────────────────────────────────────────────────────────
test.describe("Cadrage mobile", () => {
  for (const largeur of [320, 390, 430]) {
    test(`à ${largeur} px : aucun débordement horizontal, cibles ≥ 44 px`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 780 });
      await bootVisiteur(page);
      await expect(page.locator("#frWelcome")).toBeVisible({ timeout: 15000 });

      // Aucune barre horizontale sur le document.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

      // Les actions de la carte tiennent dans l'écran et sont assez grandes.
      for (const sel of ["#frWelcome .fr-welcome-cta", "#frWelcome .fr-welcome-parcourir", "#frWelcome .fr-welcome-signup", "#frWelcome .fr-welcome-signin"]) {
        const b = await page.locator(sel).boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(43.5);
        expect(b.x).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.width).toBeLessThanOrEqual(largeur + 0.5);
      }

      // Le panneau : la grille de passions PASSE À LA LIGNE, elle ne se fait pas
      // défiler horizontalement (« aucune barre horizontale nécessitant un
      // glissement pour atteindre une action essentielle »).
      await page.locator("#frWelcome .fr-welcome-cta").click();
      await expect(page.locator("#frGrid")).toBeVisible();
      expect(await page.evaluate(() => {
        const g = document.getElementById("frGrid");
        return g.scrollWidth <= g.clientWidth + 1;
      })).toBe(true);
      const valider = await page.locator("#frValider").boundingBox();
      expect(valider.height).toBeGreaterThanOrEqual(43.5);
      expect(valider.x + valider.width).toBeLessThanOrEqual(largeur + 0.5);
      // Le champ de recherche est à 16 px : en dessous, iOS zoome au focus.
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById("frSearch")).fontSize))).toBeGreaterThanOrEqual(16);
    });
  }
});
