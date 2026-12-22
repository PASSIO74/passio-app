// Banc local du fil PASSIO. Mode d'emploi : docs/CHARGE_MOBILE.md
// Aucun serveur ni URL configurable. Toutes les réponses viennent des fixtures.
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: attendre } = require("node:timers/promises");
const { parseArgs } = require("node:util");
const assert = require("node:assert/strict");
const { bootOnboarded } = require("../tests/e2e/app-helper");

const RACINE = path.join(__dirname, "..");
const ORIGINE = "http://127.0.0.1:8127";
const APPAREILS = { chromium: "Pixel 7", webkit: "iPhone 13" };
const PHOTO = "docs/audit-ux-ui-2026-11-10/outils/medias/photo-portrait.jpg";
const WEBM = "tests/e2e/fixtures/montage-anime-4s.webm";

function options(args) {
  const { values } = parseArgs({ args, options: {
    moteur: { type: "string", default: "tous" }, tours: { type: "string", default: "3" },
    paliers: { type: "string", default: "1,3" }, delais: { type: "string", default: "0,150" },
  } });
  function liste(valeur, min, max) {
    const entiers = valeur.split(",").map(n => /^\d+$/.test(n) ? Number(n) : NaN);
    assert(entiers.every((n, i) => n >= min && n <= max && (!i || n > entiers[i - 1])),
      "Liste croissante d’entiers attendue entre " + min + " et " + max);
    return entiers;
  }
  const moteurs = values.moteur === "tous" ? Object.keys(APPAREILS) : [values.moteur];
  assert(moteurs.every(m => Object.hasOwn(APPAREILS, m)), "Moteur attendu : chromium, webkit ou tous");
  const tours = liste(values.tours, 1, 10);
  assert.equal(tours.length, 1);
  return { moteurs, tours: tours[0], paliers: liste(values.paliers, 1, 5), delais: liste(values.delais, 0, 1000) };
}

// WebKit peut demander seulement les deux premiers octets avant de lire la suite.
function reponseMedia(octets, contentType, range) {
  const headers = { "accept-ranges": "bytes", "cache-control": "no-store" };
  if (!range) return { status: 200, body: octets, contentType, headers };
  const m = /^bytes=(\d+)-(\d*)$/.exec(range);
  const fin = m && m[2] ? Math.min(+m[2], octets.length - 1) : octets.length - 1;
  if (!m || +m[1] > fin) return { status: 416, headers: { "content-range": "bytes */" + octets.length } };
  const debut = +m[1];
  headers["content-range"] = "bytes " + debut + "-" + fin + "/" + octets.length;
  return { status: 206, body: octets.subarray(debut, fin + 1), contentType, headers };
}

async function isoler(ctx, delai, trafic) {
  await ctx.routeWebSocket(/.*/, ws => ws.close());
  await ctx.route("**/*", async route => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== ORIGINE || req.method() !== "GET") return route.abort();
    const fichier = pathname === "/banc/photo.jpg" ? PHOTO :
      pathname === "/banc/video.webm" ? WEBM : null;
    if (fichier) {
      const type = fichier === PHOTO ? "image/jpeg" : "video/webm";
      const r = reponseMedia(fs.readFileSync(path.join(RACINE, fichier)), type, req.headers().range);
      trafic.requetes++;
      if (fichier === PHOTO) trafic.photos++;
      else trafic.videos++;
      await attendre(delai);
      trafic.octets += r.body?.length || 0;
      return route.fulfill(r);
    }
    if (pathname === "/index.html") {
      const body = fs.readFileSync(path.join(RACINE, "index.html"), "utf8")
        .replace(/<link[^>]+rel="(?:preconnect|dns-prefetch)"[^>]*>/gi, "");
      return route.fulfill({ contentType: "text/html", body });
    }
    if (!/^\/(?:(?:js|fonts|img|data)\/[\w./-]+|styles\.css|manifest\.json|icon-\d+\.png)$/.test(pathname))
      return route.abort();
    const local = path.join(RACINE, pathname);
    return fs.existsSync(local) && fs.statSync(local).isFile() ? route.fulfill({ path: local }) : route.abort();
  });
}

async function preparer(browser, appareil, delai) {
  const ctx = await browser.newContext({ ...appareil, baseURL: ORIGINE, serviceWorkers: "block",
    reducedMotion: "reduce", offline: true });
  const trafic = { requetes: 0, photos: 0, videos: 0, octets: 0 };
  await isoler(ctx, delai, trafic);
  const page = await ctx.newPage();
  page.setDefaultNavigationTimeout(60000); // le démarrage concurrent reste hors mesure
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.name));
  await bootOnboarded(page);
  page.setDefaultTimeout(10000);
  return { page, trafic, erreurs };
}

// WebKit sous Windows peut refuser le WebM avant même la requête HTTP.
// L'exception n'est admise que si le même fichier échoue hors PASSIO.
async function codecIndisponible(browser, moteur, appareil) {
  if (moteur !== "webkit" || process.platform !== "win32") return false;
  const page = await browser.newPage({ ...appareil, offline: true });
  try {
    return await page.evaluate(async data => {
      const v = document.createElement("video");
      v.muted = v.playsInline = true;
      document.body.append(v);
      v.src = "data:video/webm;base64," + data;
      const lecture = v.play().then(() => false, () => v.error?.code === 4);
      return Promise.race([lecture, new Promise(resolve => setTimeout(() => resolve(false), 5000))]);
    }, fs.readFileSync(path.join(RACINE, WEBM), "base64"));
  } finally { await page.close(); }
}

async function mesurer({ page, trafic, erreurs }, sansCodec) {
  // Même préparation que fil-chronologique.spec.js. Seul renderFeed fabrique les cartes.
  const depart = await page.evaluate(() => {
    const maintenant = Date.now();
    state.userPosts = [];
    state.supabasePosts = [];
    state.feedIntents = [];
    state.seed.posts = Array.from({ length: 20 }, (_, i) => ({
      id: "banc_" + i, authorId: "u_suivi", passion: "musique", mood: "creation",
      createdAt: maintenant - i * 1000, likes: 0, comments: [], text: "Média local " + i,
      type: i % 2 ? "video" : "photo",
      image: i % 2 ? "" : location.origin + "/banc/photo.jpg?i=" + i,
      video: i % 2 ? location.origin + "/banc/video.webm?i=" + i : "",
    }));
    state.user.following = ["u_suivi"];
    state.feedFollowingOn = true;
    window._feedDomSig = null;
    const depart = performance.now();
    renderFeed();
    return depart;
  });
  // Un nouveau rendu peut remplacer la carte pendant le transfert. Attendre la
  // photo courante, sans jamais redémarrer le chronomètre ni cacher une erreur de décodage.
  const photo = await page.waitForFunction(() => {
    const img = document.querySelector('#feedList [data-postid="banc_0"] .post-media img');
    return img?.complete && img.currentSrc.includes("/banc/photo.jpg") && img;
  });
  const photoMs = await photo.evaluate(async (img, debut) => {
    await img.decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (!img.isConnected) throw Error("Carte retirée après décodage");
    const r = img.getBoundingClientRect();
    if (!img.currentSrc.includes("/banc/photo.jpg") || !img.naturalWidth || r.top >= innerHeight || r.bottom <= 0 ||
        Math.abs(r.width - innerWidth) > 2 || Math.abs(r.height - r.width * img.naturalHeight / img.naturalWidth) > 2)
      throw Error("Photo absente, déformée ou hors écran");
    return Math.round(performance.now() - debut);
  }, depart);
  assert(trafic.photos > 0, "La photo doit avoir été demandée");
  assert.equal(trafic.videos, 0, "Téléchargement vidéo avant le geste");
  const carte = page.locator('#feedList [data-postid="banc_1"]');
  const bouton = carte.locator("[data-video-public-play]");
  await bouton.evaluate(el => el.addEventListener("click", () => { window.__tap = performance.now(); },
    { capture: true, once: true }));
  await bouton.tap();
  if (sansCodec) {
    // Mesure séparée du transfert de la source réellement posée au geste.
    const taille = await carte.locator("video").evaluate(async v => {
      if (!Number.isFinite(window.__tap) || !v.src.endsWith("/banc/video.webm?i=1"))
        throw Error("Source vidéo absente après le geste");
      const reponse = await fetch(v.src);
      return (await reponse.arrayBuffer()).byteLength;
    });
    assert.equal(taille, fs.statSync(path.join(RACINE, WEBM)).size);
    assert.deepEqual(erreurs, []);
    return { photoMs, videoMs: null, ...trafic };
  }
  const lecture = await page.waitForFunction(() => {
    const v = document.querySelector('#feedList [data-postid="banc_1"] video');
    if (v?.error) throw Error("Erreur vidéo " + v.error.code);
    if (!v || !v.videoWidth || !v.currentTime || v.readyState < 2 || v.paused) return false;
    const r = v.getBoundingClientRect();
    if (r.top >= innerHeight || r.bottom <= 0 || !r.width || !r.height) throw Error("Vidéo hors écran");
    return { videoMs: Math.round(performance.now() - window.__tap) };
  });
  const { videoMs } = await lecture.jsonValue();
  assert(Number.isFinite(videoMs) && trafic.videos > 0, "Aucune lecture consécutive au geste");
  assert.deepEqual(erreurs, [], "Erreur JavaScript pendant le parcours");
  return { photoMs, videoMs, ...trafic };
}

async function campagne(conf) {
  const pw = require("playwright");
  const resultats = [];
  for (const moteur of conf.moteurs) {
    const browser = await pw[moteur].launch();
    try {
      const appareil = pw.devices[APPAREILS[moteur]];
      const sansCodec = await codecIndisponible(browser, moteur, appareil);
      if (sansCodec) console.error("WebKit Windows : décodage WebM indisponible sur page témoin, lecture non mesurée.");
      for (const simultanes of conf.paliers) for (const delaiMs of conf.delais) {
        const essais = [];
        for (let tour = 0; tour < conf.tours; tour++) {
          const pages = await Promise.all(Array.from({ length: simultanes },
            () => preparer(browser, appareil, delaiMs)));
          essais.push(...await Promise.all(pages.map(p => mesurer(p, sansCodec))));
          await Promise.all(pages.map(({ page }) => page.context().close()));
        }
        const ligne = { moteur, version: browser.version(), appareil: APPAREILS[moteur], simultanes,
          delaiMs, sansCodec, ...resume(essais), essais };
        console.error(moteur, simultanes, delaiMs, ligne.photoMedianeMs, ligne.videoMedianeMs);
        resultats.push(ligne);
      }
    } finally { await browser.close(); }
  }
  return resultats;
}

function resume(essais) {
  const mediane = cle => {
    if (essais.some(e => !Number.isFinite(e[cle]))) return null;
    const valeurs = essais.map(e => e[cle]).sort((a, b) => a - b);
    const i = Math.floor(valeurs.length / 2);
    return (valeurs[i] + valeurs[Math.floor((valeurs.length - 1) / 2)]) / 2;
  };
  return { photoMedianeMs: mediane("photoMs"), videoMedianeMs: mediane("videoMs") };
}

module.exports = { options, reponseMedia, resume };
if (require.main === module) {
  campagne(options(process.argv.slice(2))).then(lignes => console.log(JSON.stringify(lignes, null, 2)))
    .catch(e => { console.error(e); process.exitCode = 1; });
}
