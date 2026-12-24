// ═══════════════════════════════════════════════════════════════════════════
// ÉCRAN DE LANCEMENT (2026-12-20). Benjamin : « À chaque première ouverture de
// l'app il y a des petits bugs comme des flashs de l'écran ».
// Fiche : docs/lots-ui/43-ECRAN-LANCEMENT-2026-12-20.md
//   ① visiteur : l'écran se lève sur la nouvelle interface, fil rempli, carte de
//      bienvenue DÉJÀ posée (elle poussait le fil juste après) ;
//   ② compte connecté : se lève sur le fil, jamais sur le squelette ;
//   ③ démarrage bloqué (SDK qui ne répond jamais) : il se lève quand même ;
//   ④ coupure ; ⑤ thème Sombre : jamais de fond clair.
// Ce qui compte est l'état À L'INSTANT où l'écran se lève : un témoin le relève.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { readFileSync } = require("node:fs");
const { bootVisiteur, couperReseauSupabase } = require("./first-run-helper");
const { sansDonneesDistantes } = require("./app-helper");
const { FauxServeur, ouvrirCompte } = require("./audit-2026-11-parcours-faux-serveur");

test.use({ viewport: { width: 390, height: 844 } });

const A = "aaaaaaaa-0000-4000-8000-000000000042";

async function temoin(cible) {
  await cible.addInitScript(() => {
    window.__lancement = { vu: false, fond: null, leve: null };
    new MutationObserver(() => {
      const e = document.getElementById("ecranLancement");
      if (!e) return;
      const t = window.__lancement;
      if (!t.vu) t.vu = true;
      t.fond = getComputedStyle(e).backgroundColor;
      if (t.leve || !e.classList.contains("el-fin")) return;
      const logo = document.getElementById("logoTopbar");
      t.leve = {
        a: performance.now(),
        v2: document.documentElement.classList.contains("passio-ui-v2"),
        squelette: !!document.getElementById("feedSkeleton"),
        posts: document.querySelectorAll("#feedList .post").length,
        logo: !!(logo && logo.getAttribute("src")),
        reelles: document.querySelectorAll('#feedList .post[data-postid^="reelle_"]').length,
        stories: document.querySelectorAll("#storiesRowFeed > *").length,
        bienvenue: !!document.querySelector(".fr-welcome-cta"),
      };
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
}
const releve = (page) => page.evaluate(() => window.__lancement);

// Horloge maîtrisée pour distinguer la sortie dès le prochain rendu de la
// pose de 340 ms, y compris si le serveur répond avant la fin du démarrage.
async function filInvite(page) {
  await page.clock.install({ time: new Date("2026-01-01T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T10:01:00Z"));
  await page.setContent(`<html class="passio-ui-v2"><body>
    <div id="ecranLancement"></div><img id="logoTopbar">
    <div id="screen-feed" class="active"><section id="frWelcome"></section>
    <div id="feedList"><article class="post" data-postid="reelle_1">
    <div class="post-media"><img id="photo"></div></article></div></div></body></html>`);
  await page.evaluate(async () => {
    window.PassioFirstRun = { estVisiteur: () => true };
    const canevas = document.createElement("canvas");
    canevas.width = 32; canevas.height = 24;
    const url = URL.createObjectURL(await new Promise(resolve => canevas.toBlob(resolve)));
    await Promise.all(Array.from(document.images, img => { img.src = url; return img.decode(); }));
  });
  await page.addScriptTag({ content: readFileSync(require.resolve("../../js/ecran-lancement.js"), "utf8") });
}

for (const ordre of ["lecture puis boot", "boot puis lecture"]) {
  test("visiteur, photo prête, " + ordre + " : le fondu démarre sans attendre 340 ms", async ({ page }) => {
    await filInvite(page);
    await page.evaluate(ordre => {
      const e = window.PassioLancement;
      e.attendre();
      if (ordre === "lecture puis boot") e.contenu(new Set(["reelle_1"]));
      e.pret();
      if (ordre === "boot puis lecture") e.contenu(new Set(["reelle_1"]));
    }, ordre);
    await page.clock.runFor(64);
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
  });
}

async function filCompte(page, debutBoot) {
  // Origine locale pour disposer du stockage de session dans la page synthétique.
  await page.route("**/test-compte", route => route.fulfill({ contentType: "text/html", body: "<html></html>" }));
  await page.goto("/test-compte");
  await filInvite(page);
  // filInvite arrête l'horloge une minute après son installation. Recaler
  // l'origine avant pret() pour tester la borne depuis la navigation.
  if (debutBoot != null) await page.evaluate(ms => {
    const origine = performance.now.bind(performance);
    const debut = origine();
    performance.now = () => ms + origine() - debut;
  }, debutBoot);
  await page.evaluate((uid) => {
    window.MY_UID = window._uidProprietaireEtat = uid;
    localStorage.setItem("passio_uid", uid);
    window._supaReal = window._etatCompteCharge = true;
    window._accountPurged = false;
    window._peutPousserEtat = window._compteAuthReel = () => true;
    window.PassioFirstRun.estVisiteur = () => false;
    document.getElementById("frWelcome").remove();
    window.state = { supabasePosts: [{ id: "reelle_1" }] };
    window._feedTeteDerniereServie = 1;
    window._feedPagination = { owner: uid, head: "reelle_1" };
    PassioLancement.attendre();
    PassioLancement.pret();
  }, A);
}

for (const cas of ["texte", "changement de compte", "photo ajoutée"]) {
  test("réouverture sur du texte sans délai artificiel, " + cas, async ({ page }) => {
    await filCompte(page);
    await page.evaluate(cas => {
      const carte = document.querySelector(".post");
      carte.innerHTML = '<div class="post-body">Bonjour</div>';
      state.supabasePosts = [{ id: "reelle_1", type: "text" }];
      window._feedTeteDerniereServie++;
      PassioLancement.contenu();
      if (cas === "changement de compte") localStorage.setItem("passio_uid", "autre");
      if (cas === "photo ajoutée") carte.insertAdjacentHTML("beforeend", '<div class="post-media"><img></div>');
    }, cas);
    await page.clock.runFor(64);
    expect(await page.locator("#ecranLancement.el-fin.el-direct").count()).toBe(cas === "texte" ? 1 : 0);
  });
}

test("texte prêt avant la fin de la page et du logo, lever dès le dernier signal", async ({ page }) => {
  await filCompte(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "readyState", { configurable: true, value: "loading" });
    Object.defineProperty(document.getElementById("logoTopbar"), "complete", { configurable: true, value: false });
    document.querySelector(".post").innerHTML = '<div class="post-body">Bonjour</div>';
    state.supabasePosts = [{ id: "reelle_1", type: "text" }];
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate(() => {
    delete document.readyState;
    document.dispatchEvent(new Event("DOMContentLoaded"));
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate(() => {
    const logo = document.getElementById("logoTopbar");
    delete logo.complete;
    logo.dispatchEvent(new Event("load"));
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin.el-direct").count()).toBe(1);
});

test("retour sur un onglet dont la première photo est prête depuis le passage en arrière-plan", async ({ page }) => {
  await filCompte(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    state.supabasePosts = [{ id: "reelle_1" }];
    window._feedTeteDerniereServie++;
    document.getElementById("photo").decode = () => Promise.resolve();
    PassioLancement.contenu();
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin.el-direct").count()).toBe(1);
  expect(await page.evaluate(() => PassioLancement.mesure())).toBeNull();
});

test("compte de retour, photo prête et stories reçues, le logo se lève au rendu", async ({ page }) => {
  await filCompte(page);
  await page.clock.runFor(100);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate(() => {
    state.supabasePosts = [{ id: "reelle_1" }];
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

for (const logoTardif of [false, true]) {
  test("photo protégée, vide puis neutre puis décodée, logo tardif " + logoTardif, async ({ page }) => {
    await filCompte(page);
    await page.evaluate(async (logoTardif) => {
      const photo = document.getElementById("photo");
      window.sourcePhoto = photo.src;
      photo.removeAttribute("src");
      if (logoTardif) document.getElementById("logoTopbar").removeAttribute("src");
      state.supabasePosts = [{ id: "reelle_1" }];
      window._feedTeteDerniereServie++;
      PassioLancement.contenu();
      const neutre = document.createElement("canvas");
      neutre.width = neutre.height = 1;
      photo.src = neutre.toDataURL();
      await photo.decode();
    }, logoTardif);
    await page.clock.runFor(64);
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
    await page.evaluate(async () => {
      const photo = document.getElementById("photo");
      photo.src = window.sourcePhoto;
      await photo.decode();
    });
    await page.clock.runFor(64);
    if (logoTardif) {
      expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
      await page.evaluate(async () => {
        const logo = document.getElementById("logoTopbar");
        logo.src = window.sourcePhoto;
        await logo.decode();
      });
      await page.clock.runFor(64);
    }
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
    expect(await page.locator("#ecranLancement.el-direct").count()).toBe(1);
  });
}

async function filSurPixelNeutre(page, debutBoot) {
  await filCompte(page, debutBoot);
  await page.clock.runFor(200); // délai entre pret() et la réponse du fil
  await page.evaluate(async () => {
    document.body.classList.add("screen-feed-active");
    const photo = document.getElementById("photo");
    photo.dataset.pmpSrc = location.origin + "/private-media/posts/reelle_1/" + MY_UID + "/original";
    photo.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    await photo.decode();
    state.supabasePosts = [{ id: "reelle_1" }];
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
  });
  await page.clock.runFor(700);
  expect(await page.locator("#photo").evaluate(img => img.naturalWidth)).toBe(1);
  expect(await page.locator("#ecranLancement:not(.el-fin)").count()).toBe(1);
}

test("photo protégée lente : attendre le portrait au lieu de dévoiler le pixel carré", async ({ page }) => {
  await filSurPixelNeutre(page, 1000);
  await page.evaluate(async () => {
    const photo = document.getElementById("photo");
    const portrait = document.createElement("canvas");
    portrait.width = 300; portrait.height = 400;
    photo.src = URL.createObjectURL(await new Promise(resolve => portrait.toBlob(resolve)));
    await photo.decode();
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin.el-direct").count()).toBe(1);
});

test("photo protégée lente : la pagination remonte la même photo pendant la lecture", async ({ page }) => {
  await filSurPixelNeutre(page, 1000);
  await page.evaluate(async () => {
    const carte = document.querySelector(".post");
    const copie = carte.cloneNode(true);
    state.supabasePosts = state.supabasePosts.concat({ id: "page_2" });
    window._feedPagination = { ...window._feedPagination, advanced: true };
    carte.replaceWith(copie);
    await copie.querySelector("img").decode();
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement:not(.el-fin)").count()).toBe(1);
  await page.evaluate(async () => {
    const photo = document.getElementById("photo");
    photo.src = document.getElementById("logoTopbar").src;
    await photo.decode();
  });
  await page.clock.runFor(64);
  // La pagination a changé. La sortie normale reste possible, mais pas
  // la sortie directe réservée à la tête du fil confirmée par le serveur.
  await expect(page.locator("#ecranLancement")).toHaveClass("el-fin");
});

for (const cas of ["carte retirée", "média indisponible"]) {
  test("photo protégée lente : lever le logo dès la fin de l'attente, " + cas, async ({ page }) => {
    await filSurPixelNeutre(page, 1000);
    await page.evaluate(cas => {
      const photo = document.getElementById("photo");
      if (cas === "carte retirée") photo.closest(".post").remove();
      else photo.setAttribute("aria-label", "Média indisponible");
    }, cas);
    await page.clock.runFor(64);
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
  });
}

for (const debutBoot of [1000, 4800]) {
  test("photo protégée lente : sortie bornée même sans réponse, boot à " + debutBoot + " ms", async ({ page }) => {
    await filSurPixelNeutre(page, debutBoot);
    const borne = Math.min(2500, 6000 - debutBoot);
    await page.clock.runFor(borne - 200 - 700);
    expect(await page.locator("#ecranLancement:not(.el-fin)").count()).toBe(0);
    await page.clock.runFor(240);
    expect(await page.locator("#ecranLancement").count()).toBe(0);
  });
}

test("le décodage de l'ancienne source ne suffit pas après remplacement sur la même photo", async ({ page }) => {
  await filCompte(page);
  await page.evaluate(() => {
    const photo = document.getElementById("photo");
    photo.decode = () => Promise.resolve();
    state.supabasePosts = [{ id: "reelle_1" }];
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
    Object.defineProperty(photo, "currentSrc", { value: "blob:remplacement" });
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate(() => document.getElementById("photo").dispatchEvent(new Event("load")));
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

for (const interruption of [false, true]) {
  test("réouverture sur photo prête, style de production sans fondu, interruption " + interruption, async ({ page }) => {
    await filCompte(page);
    const source = readFileSync(require.resolve("../../index.html"), "utf8");
    const style = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].find(m => m[1].includes("#ecranLancement.el-fin"));
    expect(style).toBeTruthy();
    await page.addStyleTag({ content: style[1] });
    await page.evaluate(interruption => {
      document.body.classList.add("screen-feed-active");
      if (interruption) {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      }
      state.supabasePosts = [{ id: "reelle_1" }];
      window._feedTeteDerniereServie++;
      PassioLancement.contenu();
    }, interruption);
    await page.clock.runFor(64);
    const resultat = await page.evaluate(() => {
      const style = getComputedStyle(document.getElementById("ecranLancement"));
      return { opacity: style.opacity, duree: style.transitionDuration, mesure: PassioLancement.mesure() };
    });
    expect(resultat).toMatchObject({ opacity: "0", duree: "0s" });
    if (interruption) expect(resultat.mesure).toBeNull();
    else expect(resultat.mesure).toMatchObject({ fin_src: "immediat", compte: true, fil_pret: true });
  });
}

test("mesure de réouverture au seul terme de l'opacité de l'écran", async ({ page }) => {
  await filCompte(page);
  await page.evaluate(() => {
    state.supabasePosts = [{ id: "reelle_1" }];
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
  });
  await page.clock.runFor(64);
  expect(await page.evaluate(() => {
    const ecran = document.getElementById("ecranLancement");
    const enfant = ecran.appendChild(document.createElement("span"));
    enfant.dispatchEvent(new TransitionEvent("transitionend", { bubbles: true, propertyName: "opacity" }));
    ecran.dispatchEvent(new TransitionEvent("transitionend", { propertyName: "transform" }));
    return PassioLancement.mesure();
  })).toBeNull();
  const { fin, mesure } = await page.evaluate(() => {
    document.getElementById("ecranLancement").dispatchEvent(new TransitionEvent("transitionend", { propertyName: "opacity" }));
    return { fin: Math.round(performance.now()), mesure: PassioLancement.mesure() };
  });
  expect(mesure).toEqual({ debut_ms: expect.any(Number), fin_ms: fin, fin_src: "transition", compte: true, fil_pret: true });
  expect(mesure.debut_ms).toBeLessThan(fin);
  await page.clock.runFor(240);
  expect(await page.locator("#ecranLancement").count()).toBe(0);
  expect(await page.evaluate(() => PassioLancement.mesure())).toEqual(mesure);
});

test("sans animation, fin au rendu du fil même pour une carte de texte", async ({ page }) => {
  await filInvite(page);
  await page.addStyleTag({ content: "#ecranLancement.el-fin { opacity: 0; transition: none }" });
  await page.evaluate(() => {
    document.getElementById("photo").remove();
    PassioLancement.attendre();
    PassioLancement.contenu(new Set(["reelle_1"]));
    PassioLancement.pret();
  });
  await page.clock.runFor(390);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
  expect(await page.evaluate(() => PassioLancement.mesure())).toMatchObject({
    fin_src: "immediat", compte: false, fil_pret: true,
  });
});

test("sans événement de fin, le retrait borne la mesure et une carte remplacée ne compte pas", async ({ page }) => {
  await filInvite(page);
  await page.evaluate(() => {
    PassioLancement.attendre();
    PassioLancement.contenu(new Set(["reelle_1"]));
    PassioLancement.pret();
  });
  await page.clock.runFor(64);
  await page.evaluate(() => {
    const carte = document.querySelector(".post");
    carte.replaceWith(document.createElement("article"));
  });
  await page.clock.runFor(240);
  const m = await page.evaluate(() => PassioLancement.mesure());
  expect(m).toMatchObject({ fin_src: "retrait", compte: false, fil_pret: false });
  expect(m.fin_ms - m.debut_ms).toBe(220);
});

test("un passage en arrière-plan pendant le fondu invalide la mesure", async ({ page }) => {
  await filInvite(page);
  await page.evaluate(() => PassioLancement.pret());
  await page.clock.runFor(360);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(250);
  expect(await page.locator("#ecranLancement").count()).toBe(0);
  expect(await page.evaluate(() => PassioLancement.mesure())).toBeNull();
});

test("seconde réponse du compte, vérifier la nouvelle photo avant le fondu", async ({ page }) => {
  await filCompte(page);
  await page.evaluate(() => {
    const carte = document.querySelector(".post");
    const photo = document.getElementById("photo");
    const vide = document.createElement("img");
    photo.replaceWith(vide);
    state.supabasePosts = [{ id: "reelle_1" }];
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
    carte.dataset.postid = "reelle_2";
    vide.replaceWith(photo);
    state.supabasePosts = [{ id: "reelle_2" }];
    window._feedPagination = { owner: MY_UID, head: "reelle_2" };
    window._feedTeteDerniereServie++;
    PassioLancement.contenu();
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

for (const cas of ["ancien fil", "copie locale", "autre tête", "autre propriétaire", "compte changé", "restauration en attente", "exemple", "purge"]) {
  test("réouverture prudente du compte, " + cas, async ({ page }) => {
    await filCompte(page);
    await page.evaluate((cas) => {
      if (cas === "restauration en attente") window._peutPousserEtat = () => false;
      if (cas !== "copie locale") window._feedTeteDerniereServie++;
      if (cas === "autre tête") window._feedPagination.head = "reelle_2";
      if (cas === "autre propriétaire") window._feedPagination.owner = "autre";
      if (cas !== "ancien fil") state.supabasePosts = [{ id: "reelle_1", _source: cas === "exemple" ? "seed" : "supabase" }];
      PassioLancement.contenu();
      if (cas === "compte changé") localStorage.setItem("passio_uid", "autre");
      if (cas === "purge") window._accountPurged = true;
    }, cas);
    await page.clock.runFor(320);
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
    await page.clock.runFor(30);
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
    expect(await page.locator("#ecranLancement.el-direct").count()).toBe(0);
  });
}

for (const tardif of [false, true]) test("page encore en lecture, attendre les commandes, réponse tardive " + tardif, async ({ page }) => {
  await filInvite(page);
  await page.evaluate((tardif) => {
    // L'horloge de filInvite est en pause une minute après son installation.
    // Ici on reproduit les premières secondes de la navigation.
    const origine = performance.now.bind(performance);
    const debut = origine();
    performance.now = () => origine() - debut;
    Object.defineProperty(document, "readyState", { configurable: true, value: "loading" });
    document.documentElement.classList.remove("passio-ui-v2");
    if (tardif) PassioLancement.attendre();
    PassioLancement.pret();
  }, tardif);
  await page.clock.runFor(tardif ? 2600 : 500);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate((tardif) => {
    if (tardif) PassioLancement.contenu();
    delete document.readyState;
    document.addEventListener("DOMContentLoaded", () => document.documentElement.classList.add("passio-ui-v2"), { once: true });
    document.dispatchEvent(new Event("DOMContentLoaded"));
  }, tardif);
  await page.clock.runFor(64);
  if (tardif) {
    expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
    await page.clock.runFor(280);
  }
  expect(await page.locator(".passio-ui-v2 #ecranLancement.el-fin").count()).toBe(1);
});

test("visiteur, la carte change avant le rendu : conserver le délai de secours", async ({ page }) => {
  await filInvite(page);
  await page.evaluate(() => {
    const e = window.PassioLancement;
    e.attendre(); e.pret(); e.contenu(new Set(["reelle_1"]));
    document.querySelector(".post").dataset.postid = "exemple";
  });
  await page.clock.runFor(320);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.clock.runFor(30);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

test("visiteur, photo en attente : attendre son chargement puis vérifier le rendu", async ({ page }) => {
  await filInvite(page);
  await page.evaluate(() => {
    const img = document.getElementById("photo");
    // Une image en chargement ne doit jamais lever le rideau.
    Object.defineProperty(img, "complete", { configurable: true, value: false });
    const e = window.PassioLancement;
    e.attendre(); e.pret(); e.contenu(new Set(["reelle_1"]));
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.evaluate(() => {
    const img = document.getElementById("photo");
    delete img.complete;
    img.dispatchEvent(new Event("load"));
  });
  await page.clock.runFor(64);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

test("visiteur, bienvenue en retard : ne pas dévoiler un fil qui va se décaler", async ({ page }) => {
  await filInvite(page);
  await page.evaluate(() => {
    document.getElementById("frWelcome").remove();
    const e = window.PassioLancement;
    e.attendre(); e.pret(); e.contenu(new Set(["reelle_1"]));
  });
  await page.clock.runFor(320);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.clock.runFor(30);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

test("visiteur, décodage impossible : conserver la borne de sortie", async ({ page }) => {
  await filInvite(page);
  await page.evaluate(() => {
    document.getElementById("photo").decode = () => Promise.reject(new Error("photo illisible"));
    const e = window.PassioLancement;
    e.attendre(); e.pret(); e.contenu(new Set(["reelle_1"]));
  });
  await page.clock.runFor(320);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(0);
  await page.clock.runFor(30);
  expect(await page.locator("#ecranLancement.el-fin").count()).toBe(1);
});

test("① visiteur : se lève sur le fil en place, carte de bienvenue comprise", async ({ page }) => {
  await temoin(page);
  await bootVisiteur(page);
  await expect(page.locator("#ecranLancement")).toHaveCount(0);
  const t = await releve(page);
  expect(t.vu).toBe(true);
  expect(t.leve).toMatchObject({ v2: true, squelette: false, logo: true, bienvenue: true });
  expect(t.leve.posts).toBeGreaterThan(0);
});

test("② compte connecté : se lève sur le fil, jamais sur le squelette", async ({ browser }) => {
  const srv = new FauxServeur();
  srv.compte(A, "alice_lancement");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await temoin(ctx);
    const a = await ouvrirCompte(ctx, srv, A, { nom: "alice_lancement" });
    expect(a.identite.uid, "la session est bien celle du compte").toBe(A);
    await expect(a.page.locator("#ecranLancement")).toHaveCount(0);
    const t = await releve(a.page);
    expect(t.leve).toMatchObject({ v2: true, squelette: false, logo: true });
  } finally { await ctx.close(); }
});

// Le défaut rapporté le 2026-12-20 à 14 h : l'écran se levait sur les exemples, puis les
// vraies publications les poussaient et la rangée de stories de démonstration se vidait.
async function compteAvecServeurLent(browser, retardPosts) {
  const srv = new FauxServeur();
  srv.compte(A, "alice_lancement");
  srv.t.posts.push({ id: "reelle_1", user_id: A, content: "Une vraie publication", passion_id: "musique", type: "text", created_at: new Date().toISOString().replace("Z", "") });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await temoin(ctx);
  const brancher = srv.brancher.bind(srv);
  srv.brancher = async (page) => {
    await brancher(page);
    await page.route(/supabase\.co\/rest\/v1\/posts/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (retardPosts === Infinity) return;            // ne répond jamais
      await new Promise((r) => setTimeout(r, retardPosts));
      return route.fallback();
    });
  };
  const a = await ouvrirCompte(ctx, srv, A, { nom: "alice_lancement" });
  await a.page.waitForFunction(() => window.__lancement.leve, null, { timeout: 15000 });
  return { ctx, page: a.page };
}

test("② bis compte connecté, serveur lent : se lève sur les VRAIES publications, stories à jour", async ({ browser }) => {
  const { ctx, page } = await compteAvecServeurLent(browser, 900);
  try {
    const t = await releve(page);
    expect(t.leve.reelles, "la vraie publication est déjà là").toBeGreaterThan(0);
    const apres = await page.locator("#storiesRowFeed > *").count();
    expect(t.leve.stories, "la rangée de stories ne change plus après la levée").toBe(apres);
  } finally { await ctx.close(); }
});

test("② ter publications qui ne répondent jamais : l'écran se lève quand même", async ({ browser }) => {
  const { ctx, page } = await compteAvecServeurLent(browser, Infinity);
  try {
    const t = await releve(page);
    expect(t.leve.reelles).toBe(0);
    expect(t.leve.a, "borne de 2,5 s après boot(), jamais plus de 6 s").toBeLessThan(6500);
  } finally { await ctx.close(); }
});

test("③ démarrage bloqué : l'écran se lève quand même", async ({ page }) => {
  await temoin(page);
  await couperReseauSupabase(page);
  await sansDonneesDistantes(page);
  // `boot()` attend le code d'accès, qui ne viendra jamais.
  await page.addInitScript(() => {
    Object.defineProperty(window, "__gateReady", { get: () => new Promise(() => {}), set: () => {}, configurable: true });
  });
  await page.goto("/index.html", { waitUntil: "commit" });
  await expect(page.locator("#ecranLancement")).toBeVisible();
  await page.waitForFunction(() => window.__lancement.leve, null, { timeout: 12000 });
  await expect(page.locator("#ecranLancement")).toHaveCount(0);
  const t = await releve(page);
  expect(t.leve.squelette, "prémisse : boot() n'a pas rempli le fil").toBe(true);
});

test("③ bis quitter l'appli pendant le logo puis revenir : l'écran se lève", async ({ page }) => {
  await temoin(page);
  await couperReseauSupabase(page);
  await sansDonneesDistantes(page);
  // Démarrage retenu : l'écran est encore là quand le `pageshow` du chargement est passé.
  await page.addInitScript(() => {
    Object.defineProperty(window, "__gateReady", { get: () => new Promise(() => {}), set: () => {}, configurable: true });
    window.addEventListener("pageshow", () => { window.__montree = true; });
  });
  await page.goto("/index.html");
  await page.waitForFunction(() => window.__montree && document.getElementById("ecranLancement"));
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(7000);   // au-delà de la borne de 6 s
  expect((await releve(page)).leve, "prémisse : retenu tant que la page est quittée").toBeNull();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#ecranLancement")).toHaveCount(0);
  expect(await page.evaluate(() => PassioLancement.mesure())).toBeNull();
});

test("④ coupure : aucun écran de lancement", async ({ page }) => {
  await temoin(page);
  await page.addInitScript(() => localStorage.setItem("passio_ecran_lancement", "0"));
  await bootVisiteur(page);
  await expect(page.locator("#ecranLancement")).toHaveCount(0);
  expect((await releve(page)).leve).toBeNull();
  expect(await page.evaluate(() => PassioLancement.mesure())).toBeNull();
});

test("⑤ thème Sombre : fond sombre dès l'ouverture", async ({ page }) => {
  await temoin(page);
  await page.addInitScript(() => localStorage.setItem("passio_config", JSON.stringify({ accent: "noir" })));
  await bootVisiteur(page);
  expect((await releve(page)).fond).toBe("rgb(30, 27, 54)");
});
