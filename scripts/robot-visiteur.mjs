#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// LE ROBOT VISITEUR (2026-12-23) — le parcours d'un visiteur SANS COMPTE,
// rejoué dans un vrai navigateur contre le site servi.
//
// POURQUOI. Depuis le 22/12, une erreur de code chez UN compte fait sonner la
// veille (signal `code`). Un VISITEUR, lui, ne sonne nulle part : ses erreurs
// n'ont pas d'identité serveur, donc pas de preuve (n'importe qui écrit dans
// `client_errors` avec la clé publique). Et rien ne chargeait le site servi
// dans un navigateur : la sonde de disponibilité fait deux `curl`, les 897
// suites tournent sur un serveur local, base coupée. Une page blanche pour un
// visiteur, un bouton mort au second toucher, une lecture refusée à l'anonyme :
// personne ne le voyait — or c'est le premier écran de toute personne qui
// arrive par un lien.
//
// CE QU'IL FAIT. Un appareil vierge ouvre le site, parcourt le fil, ouvre une
// publication, un profil, touche « J'aime » (la porte du compte doit s'ouvrir,
// puis le formulaire), va sur Rencontrer, ouvre une activité, fait le tour de
// la barre du bas. Chaque geste est fait DEUX fois : le bouton « Message » du
// 22/11 répondait au premier toucher et mourait au second.
//
// CE QU'IL NE FAIT PAS. Il ne crée aucun compte, ne remplit aucun formulaire,
// n'écrit rien : un visiteur n'a aucun droit d'écriture, et aucun geste du
// parcours n'en demande. Pas même la télémétrie : le code de mesure de la page
// tourne comme chez tout visiteur, mais ses envois sont RETENUS dans la page
// (`retenirTelemetrie`). Mesuré sur le premier passage réel (23/12) : 109
// lignes en onze secondes — vingt-quatre passages par jour auraient pesé
// autant que tout le public, et rendu sourd le signal `flux` de la veille.
//
// CE QUI SORT D'ICI. Un compte rendu JSON (`--sortie`), lu ensuite étape par
// étape par le workflow (`--verdict … --etape …`) : UNE étape GitHub par étape
// du parcours, et c'est le NOM de l'étape en échec que la veille lit — un
// libellé de la liste fermée (scripts/lib/robot-visiteur-etapes.mjs), jamais un
// texte venu de la page. Le détail reste dans le journal du passage, assaini.
//
// ⚠️ DEUX TENTATIVES, À TROIS MINUTES D'ÉCART. Mesuré le 23/12 : la base cale
// par à-coups d'une à deux minutes (une dizaine de minutes par jour). Un robot
// qui crie sur un à-coup ne serait plus lu : le passage n'échoue que si le
// parcours casse DEUX fois.
// ⚠️ LE ROBOT NE CONNAÎT PAS LES DONNÉES. « Le fil montre de vraies
// publications » n'est exigé que si la base en sert au moins une à un visiteur
// (il le lui demande, par le client de l'application, donc sous sa RLS).
//
// Usage :
//   node scripts/robot-visiteur.mjs --url https://passio-app.netlify.app --sortie /tmp/robot.json
//   node scripts/robot-visiteur.mjs --verdict /tmp/robot.json --etape fil
//   node scripts/robot-visiteur.mjs --resume /tmp/robot.json
// En local : `npm run serve`, puis `--url http://127.0.0.1:8080/index.html`
// (PASSIO_CHROMIUM=/chemin/vers/chrome si Playwright n'a pas son navigateur).
// ═══════════════════════════════════════════════════════════════════════════
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { ETAPES, MOTIFS, NOTES, assainir, libelleEtape, resumeMarkdown, verdictRobot } from "./lib/robot-visiteur-etapes.mjs";

/** Les délais, en millisecondes. Larges : un site lent n'est pas un site cassé (la durée de chaque étape est notée). */
export const DELAIS = Object.freeze({ page: 30000, demarrage: 25000, element: 15000, reel: 12000, geste: 8000, repos: 300 });
/** Secondes entre les deux tentatives d'un passage. */
export const PAUSE_ENTRE_TENTATIVES_S = 180;
const IDENTIFIANT = /^[A-Za-z0-9_-]{1,80}$/;

class EchecEtape extends Error {
  constructor(motif, detail) { super(detail); this.name = "EchecEtape"; this.motif = motif; this.detail = detail; }
}
const premiereLigne = (e) => assainir(String((e && e.message) || e).split("\n")[0], 200);

/** Une lecture dont l'écran du visiteur dépend : GET, HEAD, ou l'appel d'une fonction de la base. */
function estLecture(methode, url) {
  if (methode === "GET" || methode === "HEAD") return true;
  try { return new URL(url).pathname.startsWith("/rest/v1/rpc/"); } catch { return false; }
}
/** « site » ou « base », et les trois premiers segments du chemin — jamais la requête, jamais un identifiant long. */
function cheminCourt(url, origine) {
  try {
    const u = new URL(url);
    return (u.host === origine ? "site" : "base") + " /" + u.pathname.split("/").filter(Boolean).slice(0, 3).join("/");
  } catch { return "?"; }
}

/**
 * Ce que la page dit sans qu'on le lui demande : erreurs de code non rattrapées, lectures en 5xx,
 * requêtes perdues. Chaque fait porte l'étape EN COURS au moment où il arrive (`o.etape`).
 */
export function observer(page, origine) {
  const o = { etape: "demarrage", erreurs: [], cinqCents: [], perdues: 0, telemetrie: 0 };
  const hote = (u) => { try { return new URL(u).host; } catch { return ""; } };
  const premierParti = (u) => { const h = hote(u); return h === origine || /(^|\.)supabase\.co$/.test(h); };
  page.on("pageerror", (e) => o.erreurs.push({ etape: o.etape, texte: assainir((e && (e.stack || e.message)) || e, 400) }));
  page.on("response", (r) => {
    const q = r.request();
    if (r.status() >= 500 && premierParti(r.url()) && estLecture(q.method(), r.url())) {
      o.cinqCents.push({ etape: o.etape, texte: `${q.method()} ${cheminCourt(r.url(), origine)} → ${r.status()}` });
    }
  });
  page.on("request", (q) => { if (q.method() === "POST" && /\/rest\/v1\/telemetry_events/.test(q.url())) o.telemetrie++; });
  page.on("requestfailed", (q) => { if (premierParti(q.url())) o.perdues++; });
  return o;
}

/**
 * EXÉCUTÉE DANS LA PAGE, avant tout script de l'application : un envoi de télémétrie (`POST
 * /rest/v1/telemetry_events`) reçoit sa réponse ici, « 201 », et ne part pas. Le code de mesure de la
 * page tourne donc entièrement — écouteurs, file, envois — sans écrire une ligne en base.
 * ⚠️ DANS LA PAGE, pas par une route Playwright : au départ d'un document (`pagehide`), les envois
 * `keepalive` échappent aux routes et aux écoutes (tests/e2e/app-helper.js, `gardeDepartDePage`).
 * Le robot compte les lots retenus (`__robotLotRetenu`) et les lots PARTIS malgré tout (`observer`).
 */
function retenirTelemetrie() {
  // Une ressource refusée par la politique de sécurité du site (CSP) : comptée, jamais lue — c'est
  // la seule panne que seul le site SERVI peut montrer (ses en-têtes n'existent pas en local).
  try { document.addEventListener("securitypolicyviolation", () => { try { window.__robotRefusCsp(); } catch (e) {} }); } catch (e) {}
  const vrai = window.fetch;
  if (typeof vrai !== "function") return;
  window.fetch = function (entree, init) {
    try {
      const url = typeof entree === "string" ? entree : String((entree && entree.url) || entree);
      const methode = String((init && init.method) || (entree && entree.method) || "GET").toUpperCase();
      if (methode === "POST" && /\/rest\/v1\/telemetry_events(\?|$)/.test(url)) {
        try { if (typeof window.__robotLotRetenu === "function") window.__robotLotRetenu(); } catch (e) {}
        return Promise.resolve(new Response(null, { status: 201 }));
      }
    } catch (e) {}
    return vrai.apply(this, arguments);
  };
}

/**
 * Le parcours, sur une page Playwright déjà créée (le robot en crée une ; la suite
 * tests/e2e/robot-visiteur.spec.js lui passe la sienne, routes posées).
 * @returns {Promise<{etapes:Array<{id:string, ok:boolean, motif:string|null, ms:number, detail:string}>, notes:string[], mesures:object}>}
 */
export async function parcourir(page, { url, delais = DELAIS, journal = () => {} } = {}) {
  const origine = new URL(url).host;
  const obs = observer(page, origine);
  const etapes = [];
  const notes = new Set();
  const mesures = {};
  let lotsRetenus = 0, refusCsp = 0;
  await page.exposeFunction("__robotLotRetenu", () => { lotsRetenus++; });
  await page.exposeFunction("__robotRefusCsp", () => { refusCsp++; });
  await page.addInitScript(retenirTelemetrie);

  const attendre = (fn, ms, quoi, arg) => page.waitForFunction(fn, arg, { timeout: ms })
    .catch((e) => { throw new EchecEtape("absent", `${quoi || "attente"} (${premiereLigne(e)})`); });
  /** Un toucher, puis ce qu'il devait produire. Sans effet, ou cible hors d'atteinte : le geste est « inerte ». */
  const geste = async (cible, effet, quoi, options = {}) => {
    try { await cible.click({ timeout: delais.geste, ...options }); }
    catch (e) { throw new EchecEtape("inerte", `${quoi} : le toucher n'atteint pas sa cible (${premiereLigne(e)})`); }
    try { await effet(); }
    catch (e) { throw new EchecEtape("inerte", `${quoi} : rien ne s'est passé après le toucher`); }
  };
  const ecranActif = (nom) => attendre((n) => !!document.querySelector("#screen-" + n + ".active"), delais.geste, "écran " + nom, nom);
  const modaleFermee = () => attendre(() => !document.querySelector("#modalBackdrop.active"), delais.geste, "fermeture de la fenêtre");
  const fermerModale = (quoi) => geste(page.locator("#modalContent .modal-close").first(), modaleFermee, quoi || "fermeture de la fenêtre");
  const affichee = (id) => attendre((i) => { const p = document.getElementById(i); return !!p && getComputedStyle(p).display !== "none" && p.getBoundingClientRect().height > 0; }, delais.geste, "ouverture de " + id, id);
  const retiree = (id) => attendre((i) => { const p = document.getElementById(i); return !p || getComputedStyle(p).display === "none"; }, delais.geste, "fermeture de " + id, id);
  const publication = (id) => page.locator(`#feedList .post[data-postid="${id}"]`).first();
  const onglet = (nom) => page.locator(`#appNavV2 .nav-v2-item[data-screen="${nom}"]`).first();

  /** Joue une étape. Une erreur de code levée pendant l'étape l'emporte : c'est elle la cause. */
  const jouer = async (id, fn) => {
    obs.etape = id;
    const debut = Date.now();
    let motif = null, detail = "";
    try { await fn(); await page.waitForTimeout(delais.repos); }
    catch (e) {
      if (e instanceof EchecEtape) { motif = e.motif; detail = e.detail; }
      else { motif = "interne"; detail = premiereLigne(e); }
    }
    const err = obs.erreurs.find((x) => x.etape === id);
    const srv = obs.cinqCents.find((x) => x.etape === id);
    if (err) { motif = "erreur_page"; detail = err.texte; }
    else if (!motif && srv) { motif = "reponse_5xx"; detail = srv.texte; }
    const e = { id, ok: !motif, motif, ms: Date.now() - debut, detail: assainir(detail, 400) };
    etapes.push(e);
    journal(e);
    return e.ok;
  };
  const nonJouee = (id, pourquoi) => { const e = { id, ok: false, motif: "non_jouee", ms: 0, detail: pourquoi }; etapes.push(e); journal(e); };
  /** Après une étape en échec, la page est dans un état inconnu : on repart d'un chargement neuf. */
  const repartir = async () => {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: delais.page });
      await page.waitForFunction(() => !!document.querySelector("#screen-feed.active") && document.querySelectorAll("#feedList .post").length > 0, null, { timeout: delais.demarrage });
      const b = page.locator(".fr-welcome-parcourir");
      if (await b.isVisible().catch(() => false)) await b.click({ timeout: delais.geste }).catch(() => {});
      await page.waitForTimeout(delais.repos);
      return true;
    } catch { return false; }
  };

  // ── ① Le site démarre ──────────────────────────────────────────────────────
  // `debout` : l'écran est là. Une lecture en 5xx ou une erreur de code pendant le démarrage font
  // échouer l'étape SANS arrêter le parcours — le visiteur, lui, a bien un écran devant lui.
  let debout = false;
  await jouer("demarrage", async () => {
    let rep;
    try { rep = await page.goto(url, { waitUntil: "domcontentloaded", timeout: delais.page }); }
    catch (e) { throw new EchecEtape("page_http", `la page ne s'est pas chargée (${premiereLigne(e)})`); }
    if (!rep || !rep.ok()) throw new EchecEtape("page_http", `réponse ${rep ? rep.status() : "absente"}`);
    await attendre(() => !!document.querySelector("#screen-feed.active"), delais.demarrage, "le fil n'est pas devenu l'écran actif");
    await attendre(() => { const e = document.getElementById("ecranLancement"); return !e || e.classList.contains("el-fin") || getComputedStyle(e).display === "none"; }, delais.element, "l'écran de lancement ne s'est pas levé");
    if (!/PASSIO/i.test(await page.title())) throw new EchecEtape("absent", "le titre de la page n'est pas celui de l'application");
    if (!(await page.evaluate(() => navigator.webdriver === true))) notes.add("non_robot");
    debout = true;
  });
  mesures.demarrageMs = etapes[0].ms;
  if (!debout) {
    for (const e of ETAPES) if (e.id !== "robot" && e.id !== "demarrage") nonJouee(e.id, "le site n'a pas démarré");
    return { etapes, notes: [...notes], mesures };
  }

  // ── ② Le fil affiche des publications ──────────────────────────────────────
  let propre = await jouer("fil", async () => {
    await attendre(() => document.querySelectorAll("#feedList .post").length > 0, delais.element, "aucune publication dans le fil");
    const bienvenue = page.locator(".fr-welcome-parcourir");
    if (await bienvenue.isVisible().catch(() => false)) {
      await geste(bienvenue, () => attendre(() => { const b = document.querySelector(".fr-welcome-parcourir"); return !b || !(b.getBoundingClientRect().height > 0); }, delais.geste, "la carte de bienvenue ne s'est pas fermée"), "« Parcourir le fil »");
    }
    const compter = () => page.evaluate(() => {
      const posts = [...document.querySelectorAll("#feedList .post")];
      return { tous: posts.length, reels: posts.filter((p) => !p.querySelector(".fr-demo-tag")).length };
    });
    let n = await compter();
    if (n.reels === 0) {
      // Le fil ne montre que des exemples : est-ce la vérité de la base, ou une lecture perdue ?
      // On le demande à la base par le client de l'application — celui du visiteur, sous sa RLS.
      const base = await page.evaluate(async () => {
        try {
          if (window._supaReal !== true || !window.supa || typeof window.supa.from !== "function") return { ok: false, raison: "le client de la base n'a pas démarré" };
          const r = await window.supa.from("posts").select("id").limit(1);
          if (r.error) return { ok: false, raison: "refus ou panne, code " + String(r.error.code || r.status || "inconnu").slice(0, 20) };
          return { ok: true, n: Array.isArray(r.data) ? r.data.length : 0 };
        } catch (e) { return { ok: false, raison: "exception pendant la lecture" }; }
      });
      if (!base.ok) throw new EchecEtape("lecture", `un visiteur ne peut pas lire les publications : ${base.raison}`);
      if (base.n > 0) {
        try { await page.waitForFunction(() => [...document.querySelectorAll("#feedList .post")].some((p) => !p.querySelector(".fr-demo-tag")), null, { timeout: delais.reel }); }
        catch { throw new EchecEtape("exemples_seuls", "la base sert au moins une publication à un visiteur, le fil n'en montre aucune"); }
        n = await compter();
      } else notes.add("base_sans_publication");
    }
    mesures.publications = n.tous;
    mesures.publicationsReelles = n.reels;
  });

  // La publication du parcours : une vraie si le fil en montre, sinon un exemple. Son identifiant
  // sert de sélecteur : on n'en accepte que la forme simple (lettres, chiffres, tiret, souligné).
  const choisir = () => page.evaluate((motif) => {
    const re = new RegExp(motif);
    const ok = (p) => re.test(p.getAttribute("data-postid") || "") && p.querySelector(".post-body") && p.querySelector(".avatar") && p.querySelector("[data-action='like']");
    const posts = [...document.querySelectorAll("#feedList .post[data-postid]")].filter(ok);
    const vues = new Set(); const auteurs = [];
    for (const p of [...posts.filter((x) => !x.querySelector(".fr-demo-tag")), ...posts.filter((x) => x.querySelector(".fr-demo-tag"))]) {
      const nom = ((p.querySelector(".post-author-name") || {}).textContent || "").trim();
      if (!nom || vues.has(nom)) continue;
      vues.add(nom); auteurs.push(p.getAttribute("data-postid"));
      if (auteurs.length >= 3) break;
    }
    return auteurs;
  }, IDENTIFIANT.source).catch(() => []);
  // Relue avant CHAQUE étape : le fil se repeint (rafraîchissement, retour d'un écran), et une
  // publication choisie plus tôt peut ne plus être à l'écran.
  let cibles = [];
  const preparer = async () => {
    if (!propre) propre = await repartir();
    cibles = propre ? await choisir() : [];
    return propre;
  };

  // ── ③ Une publication ouvre sa fiche, deux fois ────────────────────────────
  if (!(await preparer())) nonJouee("publication", "le site n'a pas redémarré après l'échec précédent");
  else if (!cibles.length) nonJouee("publication", "aucune publication à ouvrir dans le fil");
  else propre = await jouer("publication", async () => {
    const corps = publication(cibles[0]).locator(".post-body").first();
    for (const fois of ["premier", "second"]) {
      // En haut à gauche du texte : jamais sur « Lire la suite », qui déplie au lieu d'ouvrir.
      await geste(corps, () => affichee("postDetailPage"), `${fois} toucher sur une publication`, { position: { x: 24, y: 14 } });
      await geste(page.locator('#postDetailPage button[aria-label="Fermer la publication"]').first(), () => retiree("postDetailPage"), `fermeture de la fiche (${fois} passage)`);
    }
  });

  // ── ④ Un profil ouvre sa page, deux fois ───────────────────────────────────
  if (!(await preparer())) nonJouee("profil", "le site n'a pas redémarré après l'échec précédent");
  else if (!cibles.length) nonJouee("profil", "aucun auteur à ouvrir dans le fil");
  else propre = await jouer("profil", async () => {
    /** "ouvert" : la page du profil est là ; "indisponible" : l'application dit que ce profil ne se montre pas. */
    const ouvrir = async (avatar, fois) => {
      await geste(avatar, () => attendre(() => !!document.querySelector("#modalBackdrop.active"), delais.reel, "ouverture du profil"), `${fois} toucher sur un auteur`);
      try { await page.waitForFunction(() => !!document.getElementById("visitedContent"), null, { timeout: delais.geste }); return "ouvert"; }
      catch {
        if (await page.locator("#modalContent .modal-title").count()) return "indisponible";
        throw new EchecEtape("absent", "la fenêtre s'est ouverte sans la page du profil");
      }
    };
    let ouvert = false;
    for (const id of cibles) {
      const avatar = publication(id).locator(".avatar").first();
      if ((await ouvrir(avatar, "premier")) === "indisponible") { notes.add("profil_indisponible"); await fermerModale("fermeture du profil indisponible"); continue; }
      await fermerModale("fermeture du profil");
      if ((await ouvrir(avatar, "second")) !== "ouvert") throw new EchecEtape("inerte", "le second toucher n'a pas rouvert le profil");
      await fermerModale("fermeture du profil (second passage)");
      ouvert = true;
      break;
    }
    if (!ouvert) throw new EchecEtape("absent", `aucun profil ne s'est ouvert parmi ${cibles.length} auteur(s)`);
  });

  // ── ⑤ La porte du compte mène au formulaire ────────────────────────────────
  if (!(await preparer())) nonJouee("inscription", "le site n'a pas redémarré après l'échec précédent");
  else if (!cibles.length) nonJouee("inscription", "aucune publication à aimer dans le fil");
  else propre = await jouer("inscription", async () => {
    const aime = publication(cibles[0]).locator('[data-action="like"]').first();
    const porte = () => attendre(() => { const s = document.querySelector("#modalContent .fr-gate-stay"); return !!document.querySelector("#modalBackdrop.active") && !!s && s.getBoundingClientRect().height > 0; }, delais.geste, "la porte du compte");
    await geste(aime, porte, "« J'aime » sans compte");
    await geste(page.locator("#modalContent .fr-gate-stay").first(), modaleFermee, "« Continuer à explorer »");
    await geste(aime, porte, "second « J'aime » sans compte");
    const formulaire = () => attendre(() => {
      const vu = (e) => !!e && e.getBoundingClientRect().height > 0;
      return !!document.querySelector("#onboarding.active") && vu(document.getElementById("authSubmitBtn")) && vu(document.getElementById("authPrenom"));
    }, delais.geste, "le formulaire d'inscription");
    await geste(page.locator("#modalContent button.btn.primary").first(), formulaire, "« Créer mon compte »");
    // On ne saisit RIEN : le formulaire doit s'afficher, c'est tout. Puis on revient explorer.
    await geste(page.locator("#frBackToExplore").first(), () => attendre(() => !document.querySelector("#onboarding.active") && !!document.querySelector("#screen-feed.active"), delais.geste, "retour au fil"), "« Continuer à explorer » depuis le formulaire");
  });

  // ── ⑥ Rencontrer affiche ses activités ─────────────────────────────────────
  if (!(await preparer())) nonJouee("rencontrer", "le site n'a pas redémarré après l'échec précédent");
  else propre = await jouer("rencontrer", async () => {
    await geste(onglet("irl"), () => ecranActif("irl"), "« Rencontrer »");
    const cartes = page.locator("#screen-irl .event-card[data-evid]");
    await page.waitForFunction(() => document.querySelectorAll("#screen-irl .event-card[data-evid]").length > 0, null, { timeout: delais.geste }).catch(() => {});
    mesures.activites = await cartes.count();
    if (mesures.activites > 0) {
      for (const fois of ["premier", "second"]) {
        // Dans le titre de la carte : ses avatars et ses boutons ont leur propre geste.
        await geste(cartes.first(), () => affichee("eventDetailPage"), `${fois} toucher sur une activité`, { position: { x: 150, y: 20 } });
        await geste(page.locator('#eventDetailPage button.event-detail-back[aria-label="Retour"]').first(), () => retiree("eventDetailPage"), `retour de la fiche d'activité (${fois} passage)`);
      }
    } else {
      const lettres = await page.evaluate(() => ((document.querySelector("#screen-irl") || {}).innerText || "").trim().length);
      if (lettres < 20) throw new EchecEtape("absent", "l'écran Rencontrer est vide");
      notes.add("sans_activite");
    }
    await geste(onglet("feed"), () => ecranActif("feed"), "retour à « Découvrir »");
    await geste(onglet("irl"), () => ecranActif("irl"), "second « Rencontrer »");
    await geste(onglet("feed"), () => ecranActif("feed"), "second retour à « Découvrir »");
  });

  // ── ⑦ La barre du bas mène partout ─────────────────────────────────────────
  if (!(await preparer())) nonJouee("navigation", "le site n'a pas redémarré après l'échec précédent");
  else propre = await jouer("navigation", async () => {
    for (const nom of ["messages", "profiles"]) {
      // Un écran, ou la porte du compte : l'un ou l'autre est une réponse ; le silence n'en est pas une.
      await geste(onglet(nom), () => attendre((n) => !!document.querySelector("#screen-" + n + ".active") || !!document.querySelector("#modalBackdrop.active"), delais.geste, "onglet " + nom, nom), `onglet « ${nom} »`);
      if (await page.locator("#modalBackdrop.active").count()) await fermerModale("fermeture de la porte du compte");
    }
    await geste(onglet("feed"), () => ecranActif("feed"), "retour au fil");
    await attendre(() => document.querySelectorAll("#feedList .post").length > 0, delais.element, "le fil est vide au retour");
  });

  // Ce qui est arrivé APRÈS la fin d'une étape (un minuteur, une lecture tardive) lui revient quand même.
  await page.waitForTimeout(delais.repos * 2).catch(() => {});
  for (const e of etapes) {
    if (!e.ok) continue;
    const err = obs.erreurs.find((x) => x.etape === e.id);
    const srv = obs.cinqCents.find((x) => x.etape === e.id);
    if (err) Object.assign(e, { ok: false, motif: "erreur_page", detail: assainir(err.texte, 400) });
    else if (srv) Object.assign(e, { ok: false, motif: "reponse_5xx", detail: assainir(srv.texte, 400) });
    if (!e.ok) journal(e);
  }
  mesures.erreursPage = obs.erreurs.length;
  mesures.lectures5xx = obs.cinqCents.length;
  mesures.requetesPerdues = obs.perdues;
  mesures.refusCsp = refusCsp;
  mesures.lotsTelemetrieRetenus = lotsRetenus;
  mesures.lotsTelemetriePartis = obs.telemetrie;
  if (obs.telemetrie > 0) notes.add("telemetrie_partie");
  return { etapes, notes: [...notes], mesures };
}

// ── La commande ──────────────────────────────────────────────────────────────
function lireArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z]+)$/.exec(argv[i]);
    if (!m) continue;
    a[m[1]] = argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return a;
}
const ligneEtape = (e) => `[${e.ok ? "ok" : e.motif === "non_jouee" ? "non jouée" : "ÉCHEC"}] ${libelleEtape(e.id)}${Number.isFinite(e.ms) && e.ms > 0 ? ` (${Math.round(e.ms)} ms)` : ""}`;
function imprimerEtape(e) {
  console.log(ligneEtape(e));
  if (e.ok) return;
  // Chaque ligne de détail commence par « | » : rien de ce que dit la page ne peut ouvrir une ligne.
  console.log(`  | motif : ${MOTIFS[e.motif] || MOTIFS.interne}`);
  if (e.detail) console.log(`  | détail : ${assainir(e.detail, 400)}`);
}
function lireCompteRendu(fichier) {
  try { return JSON.parse(readFileSync(fichier, "utf8")); } catch { return null; }
}
async function lireCommit(url) {
  try {
    const r = await fetch(new URL("/release.json", url), { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const c = String((await r.json()).commit || "");
    return /^[0-9a-f]{40}$/.test(c) ? c : null;
  } catch { return null; }
}

async function cmdParcours(args) {
  const brut = typeof args.url === "string" ? args.url : process.env.PASSIO_PROD_URL || "";
  let url;
  try { url = new URL(brut); } catch { url = null; }
  if (!url || !/^https?:$/.test(url.protocol)) { console.error("ECHEC — --url attend une adresse http(s) (ou PASSIO_PROD_URL)."); return 2; }
  if (typeof args.sortie !== "string") { console.error("ECHEC — --sortie <fichier.json> est requis."); return 2; }
  const tentatives = Math.min(3, Math.max(1, Number.parseInt(args.tentatives, 10) || 2));
  const pause = Math.min(600, Math.max(0, Number.isFinite(Number.parseInt(args.pause, 10)) ? Number.parseInt(args.pause, 10) : PAUSE_ENTRE_TENTATIVES_S));
  const commit = await lireCommit(url);
  console.log(`Robot visiteur — ${url.origin} — commit servi ${commit ? commit.slice(0, 8) : "?"}`);

  let compteRendu = null;
  for (let tentative = 1; tentative <= tentatives; tentative++) {
    console.log(`\n── Tentative ${tentative} sur ${tentatives} ──`);
    const debut = new Date().toISOString();
    let etapes, notes = [], mesures = {};
    let navigateur = null;
    try {
      const { chromium } = createRequire(import.meta.url)("@playwright/test");
      navigateur = await chromium.launch({ headless: true, ...(process.env.PASSIO_CHROMIUM ? { executablePath: process.env.PASSIO_CHROMIUM } : {}) });
      // Un agent qui se NOMME : les journaux de la base savent dire « c'est le robot ».
      const agent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/${navigateur.version()} Safari/537.36 PassioRobotVisiteur/1`;
      const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", userAgent: agent });
      const page = await contexte.newPage();
      const r = await parcourir(page, { url: url.href, journal: imprimerEtape });
      etapes = [{ id: "robot", ok: true, motif: null, ms: 0, detail: "" }, ...r.etapes];
      notes = r.notes; mesures = r.mesures;
    } catch (e) {
      etapes = [{ id: "robot", ok: false, motif: "interne", ms: 0, detail: premiereLigne(e) }];
      imprimerEtape(etapes[0]);
    } finally {
      if (navigateur) await navigateur.close().catch(() => {});
    }
    const repris = !!compteRendu;
    compteRendu = { version: 1, origine: url.origin, commit, tentative, debut, fin: new Date().toISOString(), etapes, notes, mesures };
    const v = verdictRobot(compteRendu);
    if (v.ok) { if (repris) compteRendu.notes = [...new Set([...notes, "reprise"])]; break; }
    console.log(`→ parcours cassé : ${v.causes.map(libelleEtape).join(" · ")}`);
    if (tentative < tentatives) {
      console.log(`Pause de ${pause} s avant de rejouer : un à-coup passager ne doit pas faire sonner.`);
      await new Promise((ok) => setTimeout(ok, pause * 1000));
    }
  }
  const v = verdictRobot(compteRendu);
  console.log(`\n${v.ok ? "PARCOURS RÉUSSI" : "PARCOURS CASSÉ"} — tentative ${compteRendu.tentative}`);
  for (const n of compteRendu.notes) if (Object.prototype.hasOwnProperty.call(NOTES, n)) console.log(`  note : ${NOTES[n]}`);
  console.log(`  mesures : ${Object.entries(compteRendu.mesures).filter(([, x]) => Number.isFinite(x)).map(([k, x]) => `${k}=${x}`).join(" ")}`);
  try { writeFileSync(args.sortie, JSON.stringify(compteRendu, null, 1) + "\n"); }
  catch (e) { console.error(`ECHEC — compte rendu non écrit (${premiereLigne(e)}).`); return 2; }
  return v.ok ? 0 : 1;
}

/** `--verdict fichier --etape id` : l'étape GitHub de CETTE étape du parcours. Rouge si elle est une CAUSE. */
function cmdVerdict(args) {
  const id = typeof args.etape === "string" ? args.etape : "";
  if (!libelleEtape(id)) { console.error(`ECHEC — --etape attend l'une de : ${ETAPES.map((e) => e.id).join(", ")}.`); return 2; }
  const c = lireCompteRendu(args.verdict);
  const v = verdictRobot(c);
  const e = v.etapes.find((x) => x.id === id);
  const brute = (c && Array.isArray(c.etapes) ? c.etapes : []).find((x) => x && x.id === id) || {};
  imprimerEtape({ ...e, ms: brute.ms, detail: !c ? "compte rendu absent ou illisible" : brute.detail });
  if (!e.ok && !v.causes.includes(id)) console.log("  | cette étape n'est pas la cause : une étape précédente porte l'échec.");
  return v.causes.includes(id) ? 1 : 0;
}

function cmdResume(args) {
  process.stdout.write(resumeMarkdown(lireCompteRendu(args.resume)));
  return 0;
}

async function main(argv) {
  const args = lireArgs(argv);
  if (typeof args.verdict === "string") return cmdVerdict(args);
  if (typeof args.resume === "string") return cmdResume(args);
  return cmdParcours(args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`ECHEC — ${premiereLigne(e)}`); process.exitCode = 2; });
}
