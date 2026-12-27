const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");
const { readFileSync } = require("fs");
const path = require("path");
// Playwright ne route pas les fetch interceptés par le service worker : le
// bloquer ici rend le comptage des vidéos locales complet et reproductible.
test.use({ serviceWorkers: "block" });

async function preparer(page, preferences) {
  // Même les profils/écritures hors du socle d'isolation restent locaux ici.
  await page.route(/https:\/\/[^/]+\.supabase\.co\//, route => route.fulfill({ contentType: "application/json", body: "[]" }));
  await bootOnboarded(page);
  await page.evaluate(prefs => {
    saveConfig({ content: prefs });
    state.seed.posts = [];
    state.supabasePosts = [];
    state.userPosts = Array.from({ length: 30 }, (_, i) => ({
      id: "media_capacite_" + i, authorId: "me", passion: "musique", type: "video", isReel: true,
      video: location.origin + "/__media_capacite__/" + i + ".webm", text: "Bobine locale",
      createdAt: Date.now() - i * 1000, likes: 0, comments: []
    }));
    window.__lecturesPubliques = [];
    window.__lectureNative = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__lecturesPubliques.push(this.getAttribute("src"));
      return Promise.resolve();
    };
  }, preferences);
}

for (const prefs of [{ autoplay: false, dataEco: false }, { autoplay: true, dataEco: true }]) {
  test("Bobines : aucun média avant geste avec " + JSON.stringify(prefs), async ({ page }) => {
    await preparer(page, prefs);
    await page.evaluate(() => openReels());
    expect(await page.locator("#reelsList video[src]").count()).toBe(0);
    expect(await page.evaluate(() => __lecturesPubliques)).toEqual([]);
    await page.locator('#reelsList .reel-item').first().locator('[data-video-public-play]').click();
    await expect.poll(() => page.locator("#reelsList video[src]").count()).toBe(1);
    expect(await page.evaluate(() => __lecturesPubliques.length)).toBe(1);
    // Passer à une autre bobine ne transforme pas le geste précédent en opt-in global.
    await page.evaluate(() => { reelsState.current = 1; playReelAt(1); });
    expect(await page.locator("#reelsList video[src]").count()).toBe(0);
    expect(await page.evaluate(() => __lecturesPubliques.length)).toBe(1);
  });
}

test("Bobines : seule la vidéo courante reçoit une source, fermeture libère le média", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => openReels());
  expect(await page.locator("#reelsList video").count()).toBe(30);
  expect(await page.locator("#reelsList video[src]").count()).toBe(1);
  await page.evaluate(() => { reelsState.current = 1; playReelAt(1); });
  const sources = await page.locator("#reelsList video[src]").evaluateAll(v => v.map(x => x.getAttribute("src")));
  expect(sources).toHaveLength(1);
  expect(sources[0]).toContain("/1.webm");
  await page.evaluate(() => closeReels());
  expect(await page.locator("#reelsList video[src]").count()).toBe(0);
});

async function preparerAffiches(page) {
  const demandes = new Set();
  await page.route("**/__affiche__/*.gif", route => {
    demandes.add(path.basename(new URL(route.request().url()).pathname));
    return route.fulfill({ contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") });
  });
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => {
    // Les vidéos du banc sont des adresses témoins sans fichier derrière.
    window._reelVideoError = () => {};
    state.userPosts.forEach((p, i) => { p.poster = location.origin + "/__affiche__/" + i + ".gif"; });
  });
  return demandes;
}

for (const geste of ["défilement animé", "balayage rapide"]) {
  test("Bobines sobres : seules les affiches courante et suivante sont demandées après " + geste, async ({ page }) => {
    const demandes = await preparerAffiches(page);
    await page.evaluate(() => openReels());
    await expect.poll(() => [...demandes].sort()).toEqual(["0.gif", "1.gif"]);
    await expect(page.locator("#reelsList video[poster]")).toHaveCount(2);
    await page.evaluate(async geste => {
      const cartes = document.querySelectorAll("#reelsList .reel-item");
      if (geste === "défilement animé") cartes[18].scrollIntoView({ behavior: "smooth" });
      else {
        // Une carte par image. Au milieu, la position se répète une fois,
        // comme lors d'une saccade, sans que le geste soit terminé.
        for (let i = 1; i <= 18; i++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          cartes[i].scrollIntoView({ behavior: "instant" });
          if (i === 9) await new Promise(resolve => requestAnimationFrame(resolve));
        }
      }
    }, geste);
    await expect(page.locator("#reelsList video[src]")).toHaveAttribute("src", /\/18\.webm$/);
    await expect.poll(() => [...demandes].sort()).toEqual(["0.gif", "1.gif", "18.gif", "19.gif"]);
    await expect(page.locator("#reelsList video[poster]")).toHaveCount(4);
    expect(await page.evaluate(() => __lecturesPubliques.map(src => src.split("/").pop()))).toEqual(["0.webm", "18.webm"]);
    await page.evaluate(() => closeReels());
    await expect(page.locator("#reelsList .reel-item")).toHaveCount(0);
  });
}

test("Bobines sobres : un accès direct lance la cible et prépare uniquement celle qui suit", async ({ page }) => {
  const demandes = await preparerAffiches(page);
  expect(await page.evaluate(() => openReelById("media_capacite_18"))).toBe(true);
  await expect(page.locator("#reelsList video[src]")).toHaveAttribute("src", /\/18\.webm$/);
  // buildReels épingle la cible en tête. L'ancienne première devient la suivante.
  await expect.poll(() => [...demandes].sort()).toEqual(["0.gif", "18.gif"]);
  await expect(page.locator("#reelsList video[poster]")).toHaveCount(2);
  expect(await page.evaluate(() => __lecturesPubliques.map(src => src.split("/").pop()))).toEqual(["18.webm"]);
});

test("Bobines sobres : la prochaine carte annonce le bon choix sonore avant sa lecture", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  const etats = await page.evaluate(() => {
    openReels();
    const suivante = document.querySelector('#reelsList [data-reel-idx="1"]');
    const bouton = suivante.querySelector(".reel-sound-btn");
    const lire = () => [bouton.textContent, bouton.getAttribute("aria-label"), suivante.querySelector("video").hasAttribute("src")];
    toggleReelsSound();
    const sansSon = lire();
    toggleReelsSound();
    return [sansSon, lire()];
  });
  expect(etats).toEqual([["🔇", "Activer le son", false], ["🔊", "Couper le son", false]]);
});

test("Bobines sobres : aucun travail de pause sur les vidéos inactives ni relance tardive", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  const bilan = await page.evaluate(() => {
    const pauses = [];
    const pause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () {
      if (this.closest("#reelsList")) pauses.push(this.getAttribute("src"));
      return pause.call(this);
    };
    openReels();
    const premiere = document.querySelector("#reelsList video");
    const auDepart = pauses.length;
    reelsState.current = 1; playReelAt(1);
    const apresGeste = pauses.length;
    reelVideoFallback(premiere, "/secours.webm");
    const seconde = document.querySelectorAll("#reelsList video")[1];
    closeReels();
    reelVideoFallback(seconde, "/secours.webm");
    return { auDepart, apresGeste, fermeture: pauses.length, lectures: __lecturesPubliques.length };
  });
  expect(bilan).toEqual({ auDepart: 0, apresGeste: 1, fermeture: 2, lectures: 2 });
});

test("Bobines sobres : photos à la demande en économie et en délestage, sans détour pour le privé", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: true });
  const etapes = await page.evaluate(() => {
    state.userPosts.forEach((p, i) => {
      p.type = "photo"; delete p.video;
      p.image = location.origin + "/__affiche__/" + i + ".gif";
    });
    const privee = "https://media.passio.invalid/private-media/posts/source/00000000-0000-4000-8000-000000000001/original";
    state.userPosts[28].image = privee;
    Object.assign(state.userPosts[29], { type: "video", poster: privee, video: privee, image: null });
    openReels();
    const images = () => [...document.querySelectorAll("#reelsList img.reel-media[src]")].map(img => img.getAttribute("src").split("/").pop());
    const ouverture = images();
    reelsState.current = 8; playReelAt(8);
    const economie = images();
    saveConfig({ content: { dataEco: false } });
    window.__delestageNiveau = () => 1;
    reelsState.current = 12; playReelAt(12);
    const surcharge = images();
    window.__delestageNiveau = () => 0;
    reelsState.current = 22; playReelAt(22);
    const normal = images();
    Object.defineProperty(navigator, "connection", { configurable: true, value: { effectiveType: "2g" } });
    reelsState.current = 24; playReelAt(24);
    const lent = images();
    Object.defineProperty(navigator, "connection", { value: { saveData: true } });
    reelsState.current = 26; playReelAt(26);
    const limite = images();
    const image = document.querySelector("#reelsList img[data-pmp-src]");
    const video = document.querySelector("#reelsList video[data-pmp-poster]");
    return { ouverture, economie, surcharge, normal, lent, limite, prive: !!image && !!video && !image.hasAttribute("src") && !video.hasAttribute("poster") };
  });
  expect(etapes.ouverture).toEqual(["0.gif"]);
  expect(etapes.economie).toEqual(["0.gif", "8.gif"]);
  expect(etapes.surcharge).toEqual(["0.gif", "8.gif", "12.gif"]);
  expect(etapes.normal).toEqual(["0.gif", "8.gif", "12.gif", "22.gif", "23.gif"]);
  expect(etapes.lent).toEqual([...etapes.normal, "24.gif"]);
  expect(etapes.limite).toEqual([...etapes.lent, "26.gif"]);
  expect(etapes.prive).toBe(true);
});

test("Bobines sobres : la fin du lecteur coupe la vidéo et le retour reprend la carte", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => {
    window._reelVideoError = () => {};
    state.userPosts.length = 1;
    openReels();
  });
  const video = page.locator("#reelsList video");
  await expect(video).toHaveAttribute("src", /\/0\.webm$/);
  await page.evaluate(() => document.querySelector("#reelsList .reels-fin").scrollIntoView());
  await expect(page.locator("#reelsList video[src]")).toHaveCount(0);
  await page.evaluate(() => document.querySelector("#reelsList .reel-item").scrollIntoView());
  await expect(video).toHaveAttribute("src", /\/0\.webm$/);
  expect(await page.evaluate(() => reelsState.viewedSinceOpen)).toBe(0);
});

test("Fil et détail : lire reste un geste explicite, même avec autoplay activé", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => {
    const p = { ...state.userPosts[0], isReel: false };
    document.getElementById("feedList").innerHTML = renderPostHTML(p);
    _lierCartesFil(document.getElementById("feedList"));
  });
  expect(await page.locator("#feedList video[src]").count()).toBe(0);
  await page.locator('#feedList [data-video-public-play]').click();
  expect(await page.locator("#feedList video[src]").count()).toBe(1);
  await page.evaluate(() => openPost("media_capacite_0"));
  expect(await page.locator('#postDetailPage video[data-video-public-src]').count()).toBe(1);
  expect(await page.locator('#postDetailPage video[src]').count()).toBe(0);
  await page.locator('#postDetailPage [data-video-public-play]').click();
  expect(await page.locator('#postDetailPage video[src]').count()).toBe(1);
  await page.evaluate(() => closePost());
  expect(await page.locator('#postDetailPage video[src]').count()).toBe(0);
});

test("Story économe : attend le geste et ne passe pas à la suivante avant lecture", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: true });
  await page.evaluate(() => {
    storyGroups = [{ authorId: "me", stories: [
      { id: "capacite_story", authorId: "me", passion: "musique", media: location.origin + "/__media_capacite__/story.webm", mediaType: "video" },
      { id: "capacite_suite", authorId: "me", passion: "musique", text: "Suite" }
    ] }];
    openStoryViewerAt(0, 0);
  });
  expect(await page.locator("#storyMedia video[src]").count()).toBe(0);
  expect(await page.locator("#storyMedia video[data-video-public-src]").count()).toBe(1);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => storyItemIdx)).toBe(0);
  expect(await page.locator('#sp-0').evaluate(el => parseFloat(el.style.width))).toBe(0);
  await page.locator('#storyCard [data-video-public-play]').click();
  expect(await page.locator("#storyMedia video[src]").count()).toBe(1);
  expect(await page.evaluate(() => __lecturesPubliques.length)).toBe(1);
  await page.evaluate(() => closeStoryViewer());
  expect(await page.locator('#storyMedia video[src]').count()).toBe(0);
});

test("Quitter le fil coupe son média ; au retour le bouton permet une nouvelle lecture", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => {
    state.userPosts = [{ ...state.userPosts[0], isReel: false }];
    _feedDomSig = null;
    renderFeed();
  });
  await page.locator('#feedList [data-video-public-play]').click();
  expect(await page.locator('#feedList video[src]').count()).toBe(1);
  await page.evaluate(() => goTo("messages"));
  expect(await page.locator('#feedList video[src]').count()).toBe(0);
  await page.evaluate(() => goTo("feed"));
  await expect(page.locator('#feedList [data-video-public-play]')).toBeVisible();
  await page.locator('#feedList [data-video-public-play]').click();
  expect(await page.locator('#feedList video[src]').count()).toBe(1);
});

test("Arrière-plan libère une bobine ; son bouton Lire reste disponible au retour", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => {
    openReels();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await page.locator('#reelsList video[src]').count()).toBe(0);
  const bouton = page.locator('#reelsList .reel-item').first().locator('[data-video-public-play]');
  await expect(bouton).toBeVisible();
  await bouton.click();
  expect(await page.locator('#reelsList video[src]').count()).toBe(1);
});

test("Compression : profil mobile et garde anti-grossissement, conversion iPhone préservée", async ({ page }) => {
  await preparer(page, { autoplay: false, dataEco: true });
  const r = await page.evaluate(async () => {
    const demandes = [], mesures = [];
    window.tel = { action: (nom, meta) => mesures.push({ nom, meta }) };
    window._meReadFile = async () => "data:video/mp4;base64," + "A".repeat(4096);
    window._passioBestVideoMime = () => "video/mp4";
    window.passioCompressVideo = async (f, opts) => {
      demandes.push(opts);
      return "data:video/mp4;base64," + "A".repeat(4 * 1024 * 1024);
    };
    const original = new File([new Uint8Array(3 * 1024 * 1024)], "petit.mp4", { type: "video/mp4" });
    const pareil = await passioVideoPourEnvoi(original);
    const webm = new File([new Uint8Array(1024)], "court.webm", { type: "video/webm" });
    const converti = await passioVideoPourEnvoi(webm);
    window.passioCompressVideo = async () => "data:video/mp4;base64," + "A".repeat(2048);
    const reduit = await passioVideoPourEnvoi(original);
    return { demandes, pareil: pareil.length, converti: converti.length, reduit: reduit.length, mesures };
  });
  expect(r.demandes[0]).toEqual({ maxDim: 720, bitrate: 1200000 });
  expect(r.pareil).toBeLessThan(r.converti);
  expect(r.reduit).toBeLessThan(r.pareil);
  expect(r.mesures.map(x => x.meta.issue)).toEqual(["original_plus_petit", "transcodage", "compression"]);
  expect(r.mesures[2].meta.sortie_octets).toBe(1536);
});

test("Enregistrement préférences arrête les vidéos publiques, sans toucher aux appels privés", async ({ page }) => {
  await preparer(page, { autoplay: true, dataEco: false });
  await page.evaluate(() => {
    openReels();
    const prive = document.createElement("video");
    prive.id = "appelPriveTemoin"; prive.src = "blob:temoin-prive";
    document.body.appendChild(prive);
    openContentSettings();
    document.getElementById("contentDataEco").checked = true;
    saveContentSettings();
  });
  expect(await page.locator("#reelsList video[src]").count()).toBe(0);
  expect(await page.locator("#appelPriveTemoin").getAttribute("src")).toBe("blob:temoin-prive");
  expect(await page.evaluate(() => getCurrentConfig().content.dataEco)).toBe(true);
});

test("Mesure réseau isolée : 30 bobines, seuls les médias vus sont demandés", async ({ page }, testInfo) => {
  await preparer(page, { autoplay: true, dataEco: false });
  const fixture = await page.evaluate(async () => {
    const canvas = document.createElement("canvas"); canvas.width = 160; canvas.height = 90;
    canvas.getContext("2d").fillRect(0, 0, 160, 90);
    const stream = canvas.captureStream(10), chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    rec.ondataavailable = ev => chunks.push(ev.data);
    const fini = new Promise(resolve => { rec.onstop = resolve; });
    rec.start(); await new Promise(r => setTimeout(r, 250)); rec.stop(); await fini;
    stream.getTracks().forEach(t => t.stop());
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  });
  const demandes = { avant: new Set(), apres: new Set() };
  await page.route("**/__media_capacite__/**", route => {
    const chemin = new URL(route.request().url()).pathname;
    demandes[chemin.includes("/avant/") ? "avant" : "apres"].add(chemin);
    return route.fulfill({ contentType: "video/webm", body: Buffer.from(fixture, "base64") });
  });
  // Renderer historique véritable, au commit de départ de ce lot. Sa lecture
  // est locale ; ce cas n'interroge ni GitHub ni une vidéo de production.
  const rendererAvant = readFileSync(path.join(__dirname, "../fixtures/reel-renderer-605b6e2.txt"), "utf8");
  await page.evaluate(source => {
    HTMLMediaElement.prototype.play = window.__lectureNative;
    const renduAvant = (0, eval)("(" + source + ")");
    const ancien = document.createElement("div"); ancien.id = "mediasAvant";
    ancien.innerHTML = state.userPosts.map(p => renduAvant({ ...p, video: p.video.replace("/__media_capacite__/", "/__media_capacite__/avant/") })).join("");
    document.body.appendChild(ancien);
  }, rendererAvant);
  await expect.poll(() => demandes.avant.size).toBe(30);
  await page.evaluate(() => {
    document.getElementById("mediasAvant").remove();
    openReels();
  });
  await expect.poll(() => demandes.apres.size).toBe(1);
  await page.waitForTimeout(500);
  expect(demandes.apres.size).toBe(1);
  await page.evaluate(() => closeReels());
  const mesure = { fixture_octets: Buffer.from(fixture, "base64").length, videos_disponibles: 30,
    sources_demandees_avant: demandes.avant.size, sources_demandees_apres: demandes.apres.size,
    portee: "Chromium local, 30 copies d'une vidéo synthétique, ouverture Bobines uniquement ; aucune projection d'octets économisés en production" };
  await testInfo.attach("mesure-media-local", { body: JSON.stringify(mesure, null, 2), contentType: "application/json" });
  console.log("MESURE_MEDIA_LOCAL " + JSON.stringify(mesure));
});
