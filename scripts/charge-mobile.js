// Banc local du fil PASSIO. Mode d'emploi : docs/CHARGE_MOBILE.md
// Aucun serveur ni URL configurable. Toutes les réponses viennent des fixtures.
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: attendre } = require("node:timers/promises");
const { parseArgs } = require("node:util");
const assert = require("node:assert/strict");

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
  assert.equal(tours.length, 1, "Nombre de tours unique attendu");
  return { moteurs, tours: tours[0], paliers: liste(values.paliers, 1, 5), delais: liste(values.delais, 0, 1000) };
}

// WebKit peut demander seulement les deux premiers octets avant de lire la suite.
function reponseMedia(octets, contentType, range) {
  const headers = { "accept-ranges": "bytes", "cache-control": "no-store" };
  if (!range) return { status: 200, body: octets, contentType, headers };
  const suffixe = /^bytes=-(\d+)$/.exec(range);
  if (suffixe) range = "bytes=" + Math.max(0, octets.length - Number(suffixe[1])) + "-";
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
      // Compter les demandes et les octets préparés au même instant, avant le délai.
      trafic.octets += r.body?.length || 0;
      await attendre(delai);
      return route.fulfill(r);
    }
    if (pathname === "/" || pathname === "/index.html") {
      const body = fs.readFileSync(path.join(RACINE, "index.html"), "utf8")
        .replace(/<link[^>]+rel="(?:preconnect|dns-prefetch)"[^>]*>/gi, "");
      return route.fulfill({ contentType: "text/html", body });
    }
    const refuser = () => {
      if (["document", "script", "stylesheet"].includes(req.resourceType()))
        console.error("Ressource locale non servie", pathname);
      return route.abort();
    };
    if (!/^\/(?:(?:js|fonts|img|data)\/[\w./-]+|styles\.css|manifest\.json|icon-\d+\.png)$/.test(pathname))
      return refuser();
    const local = path.join(RACINE, pathname);
    return fs.existsSync(local) && fs.statSync(local).isFile() ? route.fulfill({ path: local }) : refuser();
  });
}

async function preparer(browser, appareil, delai) {
  const { bootOnboarded } = require("../tests/e2e/app-helper");
  const ctx = await browser.newContext({ ...appareil, baseURL: ORIGINE, serviceWorkers: "block",
    reducedMotion: "reduce", offline: true });
  const trafic = { requetes: 0, photos: 0, videos: 0, octets: 0 };
  await isoler(ctx, delai, trafic);
  const page = await ctx.newPage();
  page.setDefaultNavigationTimeout(60000); // le démarrage concurrent reste hors mesure
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.name + " " + e.message.slice(0, 180)));
  await bootOnboarded(page);
  const timeoutMs = 10000 + 10 * delai;
  page.setDefaultTimeout(timeoutMs);
  return { page, trafic, erreurs, timeoutMs };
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

async function mesurer({ page, trafic, erreurs, timeoutMs }, sansCodec) {
  // Même préparation que fil-chronologique.spec.js. Seul renderFeed fabrique les cartes.
  const photoMs = await page.evaluate(async timeout => {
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
    // Le début et la fin sont horodatés dans la page. Un remplacement de
    // carte pendant le décodage ne remet jamais le compteur à zéro.
    const courante = () => document.querySelector('#feedList [data-postid="banc_0"] .post-media img');
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    while (performance.now() - depart < timeout) {
      await frame();
      const img = courante();
      if (!img?.complete || !img.currentSrc.includes("/banc/photo.jpg")) continue;
      try { await img.decode(); } catch (e) {
        if (courante() !== img || !img.complete) continue;
        throw e;
      }
      await frame();
      await frame();
      if (courante() !== img || !img.complete) continue;
      const r = img.getBoundingClientRect();
      if (!img.currentSrc.includes("/banc/photo.jpg") || !img.naturalWidth || r.top >= innerHeight || r.bottom <= 0 ||
          Math.abs(r.width - innerWidth) > 2 || Math.abs(r.height - r.width * img.naturalHeight / img.naturalWidth) > 2)
        throw Error("Photo absente, déformée ou hors écran");
      return Math.round(performance.now() - depart);
    }
    throw Error("Délai photo dépassé");
  }, timeoutMs);
  assert(trafic.photos > 0, "La photo doit avoir été demandée");
  assert.equal(trafic.videos, 0, "Téléchargement vidéo avant le geste");
  const carte = page.locator('#feedList [data-postid="banc_1"]');
  const bouton = carte.locator("[data-video-public-play]");
  await bouton.evaluate(el => {
    const debut = () => { window.__tap ??= performance.now(); };
    for (const nom of ["pointerdown", "touchstart", "click"])
      el.addEventListener(nom, debut, { capture: true, once: true });
  });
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

async function campagne(conf, resultats, pw = require("playwright")) {
  for (const moteur of conf.moteurs) {
    const browser = await pw[moteur].launch();
    try {
      const appareil = pw.devices[APPAREILS[moteur]];
      const sansCodec = await codecIndisponible(browser, moteur, appareil);
      if (sansCodec) console.error("WebKit Windows : décodage WebM indisponible sur page témoin, lecture non mesurée.");
      for (const simultanes of conf.paliers) for (const delaiMs of conf.delais) {
        const ligne = { moteur, version: browser.version(), appareil: APPAREILS[moteur], simultanes,
          delaiMs, sansCodec, complet: false, essais: [] };
        resultats.push(ligne);
        for (let tour = 0; tour < conf.tours; tour++) {
          const pages = await Promise.all(Array.from({ length: simultanes },
            () => preparer(browser, appareil, delaiMs)));
          const parcours = await Promise.allSettled(pages.map(p => mesurer(p, sansCodec)));
          for (const p of parcours) if (p.status === "fulfilled") ligne.essais.push(p.value);
          const echec = parcours.find(p => p.status === "rejected");
          if (echec) throw echec.reason;
          await Promise.all(pages.map(({ page }) => page.context().close()));
        }
        Object.assign(ligne, resume(ligne.essais), { complet: true });
        console.error(moteur, simultanes, delaiMs, ligne.photoMedianeMs, ligne.videoMedianeMs);
      }
    } finally { await browser.close(); }
  }
}

function resume(essais) {
  const mediane = cle => {
    if (!essais.length || essais.some(e => !Number.isFinite(e[cle]))) return null;
    const valeurs = essais.map(e => e[cle]).sort((a, b) => a - b);
    const i = Math.floor(valeurs.length / 2);
    return (valeurs[i] + valeurs[Math.floor((valeurs.length - 1) / 2)]) / 2;
  };
  return { photoMedianeMs: mediane("photoMs"), videoMedianeMs: mediane("videoMs") };
}

async function lancer(args, ecrire, pw) {
  const lignes = [];
  try {
    await campagne(options(args), lignes, pw);
  } finally {
    ecrire(JSON.stringify(lignes, null, 2));
  }
}

module.exports = { options, reponseMedia, resume, isoler, lancer };
if (require.main === module) {
  lancer(process.argv.slice(2), console.log).catch(e => { console.error(e); process.exitCode = 1; });
}
