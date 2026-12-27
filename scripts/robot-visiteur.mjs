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
// publication, un profil, touche « Répondre » (la porte du compte doit s'ouvrir,
// puis le formulaire), va sur Rencontrer, ouvre une activité, fait le tour de
// la barre du bas. Chaque geste est fait DEUX fois : le bouton « Message » du
// 22/11 répondait au premier toucher et mourait au second.
//
// CE QU'IL NE FAIT PAS. Il ne crée aucun compte, ne remplit aucun formulaire,
// n'écrit rien : un visiteur n'a aucun droit d'écriture, et aucun geste du
// parcours n'en demande. Pas même la mesure : le code de télémétrie et de
// remontée d'erreurs de la page tourne comme chez tout visiteur, mais ses
// envois sont RETENUS dans la page (`retenirEcritures`). Mesuré sur le premier
// passage réel (23/12) : 109 lignes de télémétrie en onze secondes — vingt-
// quatre passages par jour auraient pesé autant que tout le public, et rendu
// sourd le signal `flux` de la veille.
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
// ⚠️ LE CONTENU D'UN MEMBRE NE DOIT PAS POUVOIR FAIRE ROUGIR LE ROBOT (relecture
// adverse du 23/12) : une photo sans légende a un texte de hauteur nulle, un
// texte qui commence par une mention ouvre un profil au lieu de la fiche. Le
// robot ne touche donc qu'un POINT VÉRIFIÉ (`reperer`) : un point où le toucher
// atteint la cible elle-même, ni un enfant qui a son propre geste, ni ce qui la
// recouvre. Une image absente (404 du stockage) n'est pas une panne du site.
// Et le robot n'écoute que ce que le CODE de l'application demande (`fetch`,
// `xhr`) : l'adresse d'une image vient d'un membre — un avatar qui pointe sur
// `/rest/v1/…` reçoit 401 sans que personne n'ait rien refusé à l'application.
// ⚠️ UNE LECTURE REFUSÉE EST UNE PANNE, PAS UN SILENCE : 401 ou 403 sur une
// lecture de `/rest/v1/` font échouer l'étape (une colonne retirée d'un GRANT
// fait refuser la requête ENTIÈRE, et les exemples remplissent l'écran).
// Mais 400 et 404 — « je ne connais pas ce que tu demandes » — ne sont qu'une
// NOTE : la maison met le client en ligne AVANT la migration, avec un repli
// (`fil_compteurs` : « un seul 404 par session »). Les accuser ferait sonner le
// pilotage à chaque lot livré dans cet ordre.
//
// Usage :
//   node scripts/robot-visiteur.mjs --url https://passio-app.netlify.app --sortie /tmp/robot.json --exiger-publications
//   node scripts/robot-visiteur.mjs --verdict /tmp/robot.json --etape fil
//   node scripts/robot-visiteur.mjs --resume /tmp/robot.json
// En local : `npm run serve`, puis `--url http://127.0.0.1:8080/index.html`
// (PASSIO_CHROMIUM=/chemin/vers/chrome si Playwright n'a pas son navigateur).
// ═══════════════════════════════════════════════════════════════════════════
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { ETAPES, MOTIFS, NOTES, assainir, libelleEtape, resumeMarkdown, verdictRobot } from "./lib/robot-visiteur-etapes.mjs";

// Les délais, en millisecondes. Larges : un site lent n'est pas un site cassé (la durée de chaque
// étape est notée).
// `passage` : le temps d'UNE tentative. Dépassé, l'étape suivante échoue (« lent ») au lieu de laisser
// le job courir jusqu'à son délai : un job qui dépasse finit « annulé », et un passage annulé n'est
// compté ni comme un succès ni comme un échec (veille, `echecsPlanifies`) — le site le plus lent
// aurait été le moins vu. Deux tentatives, la pause et l'installation tiennent largement sous le délai du job
// (30 min ; tests/unit/robot-visiteur.test.mjs refait le compte).
export const DELAIS = Object.freeze({ page: 30000, demarrage: 25000, element: 15000, reel: 12000, geste: 8000, repos: 300, passage: 240000 });
/** Secondes entre les deux tentatives d'un passage. */
export const PAUSE_ENTRE_TENTATIVES_S = 180;
const IDENTIFIANT = /^[A-Za-z0-9_-]{1,80}$/;
/** Les réponses par lesquelles la base REFUSE une lecture à ce rôle : droit, règle d'accès, jeton. */
const REFUS = new Set([401, 403]);
/**
 * Celles par lesquelles elle dit ne pas CONNAÎTRE ce qu'on lui demande : fonction, table ou colonne absente
 * (PGRST202, PGRST205, 42703). Une NOTE, jamais un échec — le client part en ligne avant la migration, et
 * retombe sur ses lectures d'avant. 406 n'est ni l'un ni l'autre : « une ligne demandée, zéro trouvée ».
 */
const INCONNU = new Set([400, 404]);
/**
 * Ce que le CODE de l'application demande, par opposition à ce que le NAVIGATEUR charge pour afficher un contenu.
 * L'adresse d'une image, d'une vidéo ou d'une police peut venir d'un membre (`avatar_url` : toute adresse https,
 * et la politique de sécurité du site laisse charger toute image https) : un avatar pointé sur `/rest/v1/user_state`
 * reçoit 401, un autre projet Supabase peut répondre 500 — rien de cela n'est une lecture de l'application.
 */
const DEMANDES_DU_CODE = new Set(["fetch", "xhr"]);
/** Ce dont la page est faite : ses scripts et ses feuilles de style, nommés par index.html — sur le site seulement. */
const COQUE = new Set(["script", "stylesheet"]);
/** Les écritures qu'une page de visiteur envoie d'elle-même : la mesure, et la remontée de ses erreurs. */
const ECRITURES_DE_MESURE = /\/rest\/v1\/(?:telemetry_events|client_errors)(?:\?|$)/;

/** EXÉCUTÉE DANS LA PAGE : l'écran de lancement (plein écran, au-dessus de tout) s'est-il levé ? */
function lancementLeve() {
  const e = document.getElementById("ecranLancement");
  return !e || e.classList.contains("el-fin") || getComputedStyle(e).display === "none";
}

class EchecEtape extends Error {
  constructor(motif, detail) { super(detail); this.name = "EchecEtape"; this.motif = motif; this.detail = detail; }
}
const premiereLigne = (e) => assainir(String((e && e.message) || e).split("\n")[0], 200);
const estBase = (hote) => /(^|\.)supabase\.co$/.test(hote);

/** Une lecture dont l'écran du visiteur dépend : GET, HEAD, ou l'appel d'une fonction de la base. */
function estLecture(methode, url) {
  if (methode === "GET" || methode === "HEAD") return true;
  try { return new URL(url).pathname.startsWith("/rest/v1/rpc/"); } catch { return false; }
}
/**
 * « site » ou « base », et les trois premiers segments du chemin — jamais la requête, jamais un identifiant long.
 * Le nom d'une fonction (`/rest/v1/rpc/<nom>`) est gardé s'il a la forme d'un nom : c'est l'application qui
 * l'écrit, jamais un membre, et « rpc » seul ne dit pas quoi regarder.
 */
function cheminCourt(url, origine) {
  try {
    const u = new URL(url);
    const segments = u.pathname.split("/").filter(Boolean);
    const gardes = segments[2] === "rpc" && /^[a-z0-9_]{1,60}$/.test(segments[3] || "") ? 4 : 3;
    return (u.host === origine ? "site" : "base") + " /" + segments.slice(0, gardes).join("/");
  } catch { return "?"; }
}

/**
 * Ce que la page dit sans qu'on le lui demande : erreurs de code non rattrapées, lectures en 5xx,
 * lectures refusées par la base, lectures qu'elle n'a pas reconnues, requêtes perdues. Chaque fait
 * porte l'étape EN COURS au moment où il arrive (`o.etape`).
 */
export function observer(page, origine) {
  const o = { etape: "demarrage", erreurs: [], cinqCents: [], refus: [], inconnues: [], perdues: 0, ecrituresParties: 0 };
  const lire = (u) => { try { return new URL(u); } catch { return null; } };
  /** Une demande du code vers le site ou la base, ou la coque du site : le reste n'est pas écouté. */
  const ecoutee = (q) => {
    const x = lire(q.url());
    if (!x) return false;
    const type = q.resourceType();
    if (DEMANDES_DU_CODE.has(type)) return x.host === origine || estBase(x.host);
    return COQUE.has(type) && x.host === origine;
  };
  page.on("pageerror", (e) => o.erreurs.push({ etape: o.etape, texte: assainir((e && (e.stack || e.message)) || e, 400) }));
  page.on("response", (r) => {
    const q = r.request(), url = r.url(), statut = r.status();
    if (!ecoutee(q) || !estLecture(q.method(), url)) return;
    const fait = { etape: o.etape, texte: `${q.method()} ${cheminCourt(url, origine)} → ${statut}` };
    if (statut >= 500) { o.cinqCents.push(fait); return; }
    // Le stockage n'en est pas : un fichier qu'un membre a retiré répond 404 sans que le site soit en panne.
    if (!estBase(lire(url).host) || !lire(url).pathname.startsWith("/rest/v1/")) return;
    if (REFUS.has(statut)) o.refus.push(fait);
    else if (INCONNU.has(statut)) o.inconnues.push(fait);
  });
  page.on("request", (q) => { if (q.method() === "POST" && ECRITURES_DE_MESURE.test(q.url())) o.ecrituresParties++; });
  page.on("requestfailed", (q) => { if (ecoutee(q)) o.perdues++; });
  return o;
}

/**
 * Une page FIGÉE (une boucle sans fin dans son code) ne rend jamais la main à qui la lit : `evaluate`, `title`,
 * `isVisible` et `count` n'ont pas de délai. Sans borne, le robot attendrait avec elle jusqu'au délai du job —
 * un passage « annulé », que la veille ne compte pas : la pire des pannes aurait été la moins vue.
 * Rend la promesse, ou lève un échec « figée » après `ms`.
 */
export function bornerLecture(promesse, ms, quoi) {
  let minuteur;
  const lue = Promise.resolve(promesse);
  lue.catch(() => {});
  const delai = new Promise((_, rejeter) => { minuteur = setTimeout(() => rejeter(new EchecEtape("fige", `la page ne répond plus (${quoi})`)), ms); });
  return Promise.race([lue, delai]).finally(() => clearTimeout(minuteur));
}

/** Ce que l'observation retient contre une étape : une erreur de code d'abord, puis un 5xx, puis un refus. */
function constat(obs, id) {
  const de = (liste) => (Array.isArray(liste) ? liste : []).find((x) => x && x.etape === id);
  const err = de(obs && obs.erreurs), srv = de(obs && obs.cinqCents), ref = de(obs && obs.refus);
  if (err) return { motif: "erreur_page", detail: err.texte };
  if (srv) return { motif: "reponse_5xx", detail: srv.texte };
  if (ref) return { motif: "refus", detail: ref.texte };
  return null;
}

/**
 * Ce qui est arrivé APRÈS le verdict d'une étape (un minuteur, une lecture tardive) lui revient quand
 * même : une étape réussie qui porte un constat devient un échec. Rend les étapes ainsi retournées.
 */
export function rattacherTardifs(etapes, obs) {
  const retournees = [];
  for (const e of Array.isArray(etapes) ? etapes : []) {
    if (!e || e.ok !== true) continue;
    const c = constat(obs, e.id);
    if (!c) continue;
    Object.assign(e, { ok: false, motif: c.motif, detail: assainir(c.detail, 400) });
    retournees.push(e);
  }
  return retournees;
}

/**
 * EXÉCUTÉE DANS LA PAGE, avant tout script de l'application : un envoi de télémétrie ou de remontée
 * d'erreur (`POST /rest/v1/telemetry_events`, `…/client_errors`) reçoit sa réponse ici, « 201 », et ne
 * part pas. Le code de mesure de la page tourne donc entièrement — écouteurs, file, envois — sans
 * écrire une ligne en base, même quand le site casse (c'est là que `client_errors` écrit).
 * ⚠️ DANS LA PAGE, pas par une route Playwright : au départ d'un document (`pagehide`), les envois
 * `keepalive` échappent aux routes et aux écoutes (tests/e2e/app-helper.js, `gardeDepartDePage`).
 * Le robot compte ce qu'il retient (`__robotRetenu`) et ce qui PART malgré tout (`observer`).
 */
function retenirEcritures() {
  // Une ressource refusée par la politique de sécurité du site (CSP) : comptée, jamais lue. Une
  // NOTE, pas un échec : l'adresse d'une image vient d'un membre, il ne doit pas pouvoir faire rougir.
  try { document.addEventListener("securitypolicyviolation", () => { try { window.__robotRetenu("csp"); } catch (e) {} }); } catch (e) {}
  const vrai = window.fetch;
  if (typeof vrai !== "function") return;
  window.fetch = function (entree, init) {
    try {
      const url = typeof entree === "string" ? entree : String((entree && entree.url) || entree);
      const methode = String((init && init.method) || (entree && entree.method) || "GET").toUpperCase();
      const m = methode === "POST" ? /\/rest\/v1\/(telemetry_events|client_errors)(?:\?|$)/.exec(url) : null;
      if (m) {
        try { window.__robotRetenu(m[1] === "client_errors" ? "erreurs" : "telemetrie"); } catch (e) {}
        return Promise.resolve(new Response(null, { status: 201 }));
      }
    } catch (e) {}
    return vrai.apply(this, arguments);
  };
}

/**
 * EXÉCUTÉE DANS LA PAGE : où toucher ? Rend des cibles dont le point de toucher est VÉRIFIÉ.
 *  · `quoi: "fil"` → { publication: {id, x, y}|null, auteurs: [id…] (trois au plus, noms distincts), repondre: id|null,
 *    vues: nombre, obstacle: texte }, les vraies publications d'abord, les exemples ensuite ;
 *  · `quoi: "activites"` → { activite: {id, x, y}|null, cartes: nombre, obstacle: texte }.
 * Un identifiant sert de sélecteur : on n'en accepte que la forme simple (`motif`).
 * Exportée pour être éprouvée seule, sur un balisage fabriqué (tests/e2e/robot-visiteur.spec.js, ㉔).
 */
export function reperer({ quoi, motif }) {
  const re = new RegExp(motif);
  const visible = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // La rangée d'actions intercepte aussi les clics ENTRE ses boutons
  // (ui-v4a2-cartes.js). Sur les cartes courtes, elle recouvre le centre.
  const GESTE = "[onclick], [data-clavier], [data-carte-clic], [data-irl-action], a[href], button, [role='button'], input, textarea, select, label, .v4a2-actions";
  // Ce qui recouvrait la première cible écartée : balise, identifiant, première classe — le balisage
  // de l'application, jamais un texte. Pour le journal du passage seulement.
  let obstacle = "";
  const signer = (e) => (String(e.tagName || "").toLowerCase() + (e.id ? "#" + e.id : "") + (e.classList && e.classList[0] ? "." + e.classList[0] : "")).replace(/[^A-Za-z0-9_#.-]/g, "").slice(0, 60);
  // Un point de `el` où le toucher atteint `el` LUI-MÊME, et où le geste le plus proche est le SIEN : ni
  // celui d'un enfant (une mention, « Lire la suite », un bouton), ni celui d'un parent (le texte d'une
  // publication CITÉE n'a pas de geste : c'est sa carte qui ouvre — la bobine d'origine, pas la fiche),
  // ni ce qui le recouvre (une barre, une bulle, un écran).
  const pointLibre = (el) => {
    if (!el) return null;
    try { el.scrollIntoView({ block: "center", inline: "nearest" }); } catch (e) {}
    const r = el.getBoundingClientRect();
    if (!(r.width >= 40 && r.height >= 10)) return null;
    for (const [fx, fy] of [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.25], [0.5, 0.75], [0.1, 0.25], [0.9, 0.75], [0.25, 0.5], [0.75, 0.5]]) {
      const x = Math.max(2, Math.min(r.width - 2, Math.round(r.width * fx))), y = Math.max(2, Math.min(r.height - 2, Math.round(r.height * fy)));
      const touche = document.elementFromPoint(r.left + x, r.top + y);
      if (!touche || !el.contains(touche)) { if (touche && !obstacle) obstacle = signer(touche); continue; }
      if (touche.closest(GESTE) === el) return { x, y };
    }
    return null;
  };
  if (quoi === "activites") {
    const cartes = [...document.querySelectorAll("#screen-irl .event-card[data-evid]")].filter((c) => re.test(c.getAttribute("data-evid") || "") && visible(c));
    for (const c of cartes.slice(0, 6)) { const p = pointLibre(c); if (p) return { activite: { id: c.getAttribute("data-evid"), ...p }, cartes: cartes.length, obstacle: "" }; }
    return { activite: null, cartes: cartes.length, obstacle };
  }
  const posts = [...document.querySelectorAll("#feedList .post[data-postid]")].filter((p) => re.test(p.getAttribute("data-postid") || ""));
  const exemple = (p) => !!p.querySelector(".fr-demo-tag");
  let publication = null, repondre = null;
  const auteurs = [], noms = new Set();
  // Le texte de la publication ELLE-MÊME : un repartage n'en a pas (il ne porte que la carte de son original).
  const corpsDe = (p) => [...p.querySelectorAll(".post-body")].find((c) => !c.closest(".post-citee")) || null;
  for (const p of [...posts.filter((x) => !exemple(x)), ...posts.filter(exemple)]) {
    const id = p.getAttribute("data-postid");
    if (!repondre && visible(p.querySelector("[data-cmtcount]"))) repondre = id;
    const nom = ((p.querySelector(".post-header .post-author-name") || {}).textContent || "").trim();
    // La publication d'une Page (`data-page`, js/pages-pro.js) ouvre la Page, pas un profil : ce n'est pas un auteur à ouvrir.
    if (auteurs.length < 3 && nom && !noms.has(nom) && !p.hasAttribute("data-page") && visible(p.querySelector(".post-header .avatar"))) { noms.add(nom); auteurs.push(id); }
    if (!publication) { const pt = pointLibre(corpsDe(p)); if (pt) publication = { id, ...pt }; }
    if (publication && repondre && auteurs.length >= 3) break;
  }
  return { publication, auteurs, repondre, vues: posts.length, obstacle: publication ? "" : obstacle };
}

/**
 * Le parcours, sur une page Playwright déjà créée (le robot en crée une ; la suite
 * tests/e2e/robot-visiteur.spec.js lui passe la sienne, routes posées).
 * `exigerPublications` : contre la production, qui a des publications publiques — un fil sans une
 * seule vraie publication est alors un ÉCHEC (une règle d'accès retirée rend « 200, zéro ligne »,
 * pas une erreur). Sans elle (en local, base vide), ce n'est qu'une note.
 * @returns {Promise<{etapes:Array<{id:string, ok:boolean, motif:string|null, ms:number, detail:string}>, notes:string[], mesures:object, inconnues?:string[]}>}
 */
export async function parcourir(page, { url, delais = DELAIS, journal = () => {}, exigerPublications = false } = {}) {
  const origine = new URL(url).host;
  const obs = observer(page, origine);
  const etapes = [];
  const notes = new Set();
  const mesures = {};
  const retenu = { telemetrie: 0, erreurs: 0, csp: 0 };
  await page.exposeFunction("__robotRetenu", (quoi) => { if (Object.prototype.hasOwnProperty.call(retenu, quoi)) retenu[quoi]++; });
  await page.addInitScript(retenirEcritures);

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
  // Toute lecture de la page passe par ici (`bornerLecture`). Figée une fois, la page n'est plus relue.
  let figee = false;
  const lirePage = (promesse, quoi) => bornerLecture(promesse, delais.element, quoi)
    .catch((e) => { if (e instanceof EchecEtape && e.motif === "fige") figee = true; throw e; });

  // Le délai du passage court à partir du premier chargement ; le démarrage, lui, est toujours joué.
  let echeance = Infinity, aTemps = true;
  /** Joue une étape. Une erreur de code levée pendant l'étape l'emporte : c'est elle la cause. */
  const jouer = async (id, fn) => {
    obs.etape = id;
    const debut = Date.now();
    // Délai du passage dépassé : cette étape porte l'échec, les suivantes ne sont pas jouées.
    if (debut > echeance) {
      const e = aTemps ? { id, ok: false, motif: "lent", ms: 0, detail: "le délai du passage est dépassé avant cette étape" } : { id, ok: false, motif: "non_jouee", ms: 0, detail: "le délai du passage est dépassé" };
      aTemps = false;
      etapes.push(e);
      journal(e);
      return false;
    }
    let motif = null, detail = "";
    try { await fn(); await page.waitForTimeout(delais.repos); }
    catch (e) {
      if (e instanceof EchecEtape) { motif = e.motif; detail = e.detail; }
      else { motif = "interne"; detail = premiereLigne(e); }
    }
    const c = constat(obs, id);
    if (c && (c.motif === "erreur_page" || !motif)) { motif = c.motif; detail = c.detail; }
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
      // Tant que l'écran de lancement couvre la page, aucun point n'est libre : `reperer` ne trouverait rien.
      await page.waitForFunction(lancementLeve, null, { timeout: delais.element });
      const b = page.locator(".fr-welcome-parcourir");
      if (await lirePage(b.isVisible(), "carte de bienvenue").catch(() => false)) await b.click({ timeout: delais.geste }).catch(() => {});
      await page.waitForTimeout(delais.repos);
      return true;
    } catch { return false; }
  };

  // ── ① Le site démarre ──────────────────────────────────────────────────────
  // `debout` : l'écran est là. Une lecture en panne ou une erreur de code pendant le démarrage font
  // échouer l'étape SANS arrêter le parcours — le visiteur, lui, a bien un écran devant lui.
  let debout = false;
  await jouer("demarrage", async () => {
    echeance = Date.now() + (Number.isFinite(delais.passage) ? delais.passage : DELAIS.passage);
    let rep;
    try { rep = await page.goto(url, { waitUntil: "domcontentloaded", timeout: delais.page }); }
    catch (e) { throw new EchecEtape("page_http", `la page ne s'est pas chargée (${premiereLigne(e)})`); }
    if (!rep || !rep.ok()) throw new EchecEtape("page_http", `réponse ${rep ? rep.status() : "absente"}`);
    await attendre(() => !!document.querySelector("#screen-feed.active"), delais.demarrage, "le fil n'est pas devenu l'écran actif");
    await attendre(lancementLeve, delais.element, "l'écran de lancement ne s'est pas levé");
    if (!/PASSIO/i.test(await lirePage(page.title(), "titre"))) throw new EchecEtape("absent", "le titre de la page n'est pas celui de l'application");
    if (!(await lirePage(page.evaluate(() => navigator.webdriver === true), "nature du navigateur"))) notes.add("non_robot");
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
    if (await lirePage(bienvenue.isVisible(), "carte de bienvenue")) {
      await geste(bienvenue, () => attendre(() => { const b = document.querySelector(".fr-welcome-parcourir"); return !b || !(b.getBoundingClientRect().height > 0); }, delais.geste, "la carte de bienvenue ne s'est pas fermée"), "« Parcourir le fil »");
    }
    const compter = () => lirePage(page.evaluate(() => {
      const posts = [...document.querySelectorAll("#feedList .post")];
      return { tous: posts.length, reels: posts.filter((p) => !p.querySelector(".fr-demo-tag")).length };
    }), "compte des publications");
    let n = await compter();
    if (n.reels === 0) {
      // Le fil ne montre que des exemples : est-ce la vérité de la base, ou une lecture perdue ?
      // On le demande à la base par le client de l'application — celui du visiteur, sous sa RLS.
      const base = await bornerLecture(page.evaluate(async () => {
        try {
          if (window._supaReal !== true || !window.supa || typeof window.supa.from !== "function") return { ok: false, raison: "le client de la base n'a pas démarré" };
          const r = await window.supa.from("posts").select("id").limit(1);
          if (r.error) return { ok: false, raison: "refus ou panne, code " + String(r.error.code || r.status || "inconnu").slice(0, 20) };
          return { ok: true, n: Array.isArray(r.data) ? r.data.length : 0 };
        } catch (e) { return { ok: false, raison: "exception pendant la lecture" }; }
        // Celle-ci attend la BASE, pas la page : passé le délai, c'est une lecture sans réponse — pas une page figée.
      }), delais.page, "lecture des publications").catch(() => ({ ok: false, raison: "aucune réponse de la base dans le délai" }));
      if (!base.ok) throw new EchecEtape("lecture", `un visiteur ne peut pas lire les publications : ${base.raison}`);
      if (base.n > 0) {
        try { await page.waitForFunction(() => [...document.querySelectorAll("#feedList .post")].some((p) => !p.querySelector(".fr-demo-tag")), null, { timeout: delais.reel }); }
        catch { throw new EchecEtape("exemples_seuls", "la base sert au moins une publication à un visiteur, le fil n'en montre aucune"); }
        n = await compter();
      } else if (exigerPublications) {
        throw new EchecEtape("sans_publication", "la base répond, et ne sert plus AUCUNE publication à un visiteur");
      } else notes.add("base_sans_publication");
    }
    mesures.publications = n.tous;
    mesures.publicationsReelles = n.reels;
  });

  // Où toucher : relu avant CHAQUE étape — le fil se repeint (rafraîchissement, retour d'un écran),
  // et une publication choisie plus tôt peut ne plus être à l'écran.
  const RIEN = { publication: null, auteurs: [], repondre: null, vues: 0, obstacle: "" };
  let cibles = RIEN;
  const preparer = async () => {
    if (!propre) propre = await repartir();
    cibles = RIEN;
    // Trois lectures au plus : ce qui recouvre le fil un instant (une bulle, un écran qui se lève) n'est pas une absence.
    for (let lecture = 0; propre && !figee && lecture < 3; lecture++) {
      if (lecture) await page.waitForTimeout(delais.repos * 2);
      cibles = (await lirePage(page.evaluate(reperer, { quoi: "fil", motif: IDENTIFIANT.source }), "choix des cibles").catch(() => null)) || RIEN;
      if (cibles.publication) break;
    }
    return propre;
  };
  /** Une étape d'après le fil : page remise d'aplomb si la précédente a cassé ; `besoin` dit ce qu'elle doit trouver dans le fil. */
  const etape = async (id, besoin, fn) => {
    // Une page figée ne se recharge pas : on ne l'attend pas une seconde fois.
    if (figee) return nonJouee(id, "la page ne répondait plus");
    // Délai du passage dépassé : `jouer` rend ce verdict lui-même, sans recharger la page pour rien.
    if (Date.now() <= echeance) {
      const prete = await preparer();
      if (figee) { const e = { id, ok: false, motif: "fige", ms: 0, detail: "la page ne répond plus (au moment de choisir où toucher)" }; etapes.push(e); journal(e); return; }
      if (!prete) return nonJouee(id, "le site n'a pas redémarré après l'échec précédent");
      const trouve = besoin === "publication" ? cibles.publication : besoin === "auteurs" ? cibles.auteurs.length : besoin === "repondre" ? cibles.repondre : true;
      if (!trouve) return nonJouee(id, `le fil ne montre rien où faire ce geste (${cibles.vues || 0} publication(s) lue(s)${cibles.obstacle ? `, recouvert par ${cibles.obstacle}` : ""})`);
    }
    propre = await jouer(id, fn);
  };

  // ── ③ Une publication ouvre sa fiche, deux fois ────────────────────────────
  await etape("publication", "publication", async () => {
    const { id, x, y } = cibles.publication;
    const corps = publication(id).locator(".post-body").first();
    for (const fois of ["premier", "second"]) {
      await geste(corps, () => affichee("postDetailPage"), `${fois} toucher sur une publication`, { position: { x, y } });
      await geste(page.locator('#postDetailPage button[aria-label="Fermer la publication"]').first(), () => retiree("postDetailPage"), `fermeture de la fiche (${fois} passage)`);
    }
  });

  // ── ④ Un profil ouvre sa page, deux fois ───────────────────────────────────
  await etape("profil", "auteurs", async () => {
    /** "ouvert" : la page du profil est là ; "indisponible" : l'application dit que ce profil ne se montre pas. */
    const ouvrir = async (avatar, fois) => {
      await geste(avatar, () => attendre(() => !!document.querySelector("#modalBackdrop.active"), delais.reel, "ouverture du profil"), `${fois} toucher sur un auteur`);
      try { await page.waitForFunction(() => !!document.getElementById("visitedContent"), null, { timeout: delais.geste }); return "ouvert"; }
      catch {
        if (await lirePage(page.locator("#modalContent .modal-title").count(), "fenêtre du profil")) return "indisponible";
        throw new EchecEtape("absent", "la fenêtre s'est ouverte sans la page du profil");
      }
    };
    let ouvert = false;
    for (const id of cibles.auteurs) {
      const avatar = publication(id).locator(".avatar").first();
      if ((await ouvrir(avatar, "premier")) === "indisponible") { notes.add("profil_indisponible"); await fermerModale("fermeture du profil indisponible"); continue; }
      await fermerModale("fermeture du profil");
      if ((await ouvrir(avatar, "second")) !== "ouvert") throw new EchecEtape("inerte", "le second toucher n'a pas rouvert le profil");
      await fermerModale("fermeture du profil (second passage)");
      ouvert = true;
      break;
    }
    if (!ouvert) throw new EchecEtape("absent", `aucun profil ne s'est ouvert parmi ${cibles.auteurs.length} auteur(s)`);
  });

  // ── ⑤ La porte du compte mène au formulaire ────────────────────────────────
  await etape("inscription", "repondre", async () => {
    const repondre = publication(cibles.repondre).locator("[data-cmtcount]").first();
    // Même bouton avant et après le passage aux écouteurs. À chaque ouverture,
    // vérifier le fil et le libellé visible sans dépendre du code de la page.
    const invitation = '#modalBackdrop.active #modalContent > button.btn.primary.block[type="button"]';
    const libelle = "Créer un compte pour répondre";
    const porte = () => attendre(({ selecteur, nom, id }) => {
      const boutons = [...document.querySelectorAll(selecteur)].filter((b) => b.innerText.trim() === nom);
      const fil = document.querySelector("#modalBackdrop.active #modalContent > #commentsBox[data-thread]");
      return !!fil && fil.getAttribute("data-thread") === id
        && boutons.length === 1 && !boutons[0].disabled && boutons[0].getBoundingClientRect().height > 0;
    }, delais.geste, "la discussion et la proposition de créer un compte", { selecteur: invitation, nom: libelle, id: cibles.repondre });
    await geste(repondre, porte, "« Répondre » sans compte");
    await fermerModale("fermer la discussion");
    await geste(repondre, porte, "second « Répondre » sans compte");
    const formulaire = () => attendre(() => {
      const vu = (e) => !!e && e.getBoundingClientRect().height > 0;
      return !!document.querySelector("#onboarding.active") && vu(document.getElementById("authSubmitBtn")) && vu(document.getElementById("authPrenom"));
    }, delais.geste, "le formulaire d'inscription");
    await geste(page.locator(invitation).and(page.getByRole("button", { name: libelle, exact: true })), formulaire, "« " + libelle + " »");
    // On ne saisit RIEN : le formulaire doit s'afficher, c'est tout. Puis on revient explorer.
    // Le fil reste actif sous la discussion que le retour d’inscription rouvre.
    // Vérifier qu’on retrouve le bon fil de réponses, puis le fermer au doigt.
    await geste(page.locator("#frBackToExplore").first(), () => attendre((id) => {
      const boite = document.querySelector("#modalBackdrop.active #commentsBox[data-thread]");
      return !document.querySelector("#onboarding.active") && !!document.querySelector("#screen-feed.active")
        && !!boite && boite.getAttribute("data-thread") === id;
    }, delais.geste, "retour à la discussion", cibles.repondre), "« Continuer à explorer » depuis le formulaire");
    await fermerModale("fermer la discussion retrouvée après le formulaire");
  });

  // ── ⑥ Rencontrer affiche ses activités ─────────────────────────────────────
  await etape("rencontrer", null, async () => {
    await geste(onglet("irl"), () => ecranActif("irl"), "« Rencontrer »");
    await page.waitForFunction(() => document.querySelectorAll("#screen-irl .event-card[data-evid]").length > 0, null, { timeout: delais.geste }).catch(() => {});
    const vu = (await lirePage(page.evaluate(reperer, { quoi: "activites", motif: IDENTIFIANT.source }), "choix d'une activité")) || { activite: null, cartes: 0 };
    mesures.activites = vu.cartes;
    if (vu.activite) {
      const carte = page.locator(`#screen-irl .event-card[data-evid="${vu.activite.id}"]`).first();
      for (const fois of ["premier", "second"]) {
        await geste(carte, () => affichee("eventDetailPage"), `${fois} toucher sur une activité`, { position: { x: vu.activite.x, y: vu.activite.y } });
        await geste(page.locator('#eventDetailPage button.event-detail-back[aria-label="Retour"]').first(), () => retiree("eventDetailPage"), `retour de la fiche d'activité (${fois} passage)`);
      }
    } else {
      const lettres = await lirePage(page.evaluate(() => ((document.querySelector("#screen-irl") || {}).innerText || "").trim().length), "écran Rencontrer");
      if (lettres < 20) throw new EchecEtape("absent", "l'écran Rencontrer est vide");
      notes.add("sans_activite");
    }
    await geste(onglet("feed"), () => ecranActif("feed"), "retour à « Découvrir »");
    await geste(onglet("irl"), () => ecranActif("irl"), "second « Rencontrer »");
    await geste(onglet("feed"), () => ecranActif("feed"), "second retour à « Découvrir »");
  });

  // ── ⑦ La barre du bas mène partout ─────────────────────────────────────────
  await etape("navigation", null, async () => {
    for (const nom of ["messages", "profiles"]) {
      // Un écran, ou la porte du compte : l'un ou l'autre est une réponse ; le silence n'en est pas une.
      await geste(onglet(nom), () => attendre((n) => !!document.querySelector("#screen-" + n + ".active") || !!document.querySelector("#modalBackdrop.active"), delais.geste, "onglet " + nom, nom), `onglet « ${nom} »`);
      if (await lirePage(page.locator("#modalBackdrop.active").count(), "porte du compte")) await fermerModale("fermeture de la porte du compte");
    }
    await geste(onglet("feed"), () => ecranActif("feed"), "retour au fil");
    await attendre(() => document.querySelectorAll("#feedList .post").length > 0, delais.element, "le fil est vide au retour");
  });

  await page.waitForTimeout(delais.repos * 2).catch(() => {});
  for (const e of rattacherTardifs(etapes, obs)) journal(e);
  mesures.erreursPage = obs.erreurs.length;
  mesures.lectures5xx = obs.cinqCents.length;
  mesures.lecturesRefusees = obs.refus.length;
  mesures.lecturesInconnues = obs.inconnues.length;
  mesures.requetesPerdues = obs.perdues;
  mesures.refusCsp = retenu.csp;
  mesures.lotsTelemetrieRetenus = retenu.telemetrie;
  mesures.erreursRetenues = retenu.erreurs;
  mesures.ecrituresParties = obs.ecrituresParties;
  if (retenu.csp > 0) notes.add("refus_csp");
  if (obs.ecrituresParties > 0) notes.add("ecriture_partie");
  if (obs.inconnues.length > 0) notes.add("base_en_retard");
  // `inconnues` : pour le journal du passage seulement (quelle fonction, quelle table) — cinq au plus.
  return { etapes, notes: [...notes], mesures, inconnues: [...new Set(obs.inconnues.map((x) => x.texte))].slice(0, 5) };
}

// ── La commande ──────────────────────────────────────────────────────────────
function lireArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)$/.exec(argv[i]);
    if (!m) continue;
    a[m[1]] = argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return a;
}
const ligneEtape = (e) => `[${e.ok ? "ok" : e.motif === "non_jouee" ? "non jouée" : "ÉCHEC"}] ${libelleEtape(e.id)}${Number.isFinite(e.ms) && e.ms > 0 ? ` (${Math.round(e.ms)} ms)` : ""}`;
function imprimerEtape(e, dire = console.log) {
  dire(ligneEtape(e));
  if (e.ok) return;
  // Chaque ligne de détail commence par « | » : rien de ce que dit la page ne peut ouvrir une ligne.
  dire(`  | motif : ${MOTIFS[e.motif] || MOTIFS.interne}`);
  if (e.detail) dire(`  | détail : ${assainir(e.detail, 400)}`);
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

/**
 * Les réglages d'un passage, lus des arguments. PUR. Rend `{ erreur }` plutôt que de deviner :
 * une adresse qui n'est pas http(s), ou `--sortie` oubliée, est refusée AVANT tout navigateur.
 */
export function lireReglages(args, env = {}) {
  const a = args || {};
  const brut = typeof a.url === "string" ? a.url : env.PASSIO_PROD_URL || "";
  let url;
  try { url = new URL(brut); } catch { url = null; }
  if (!url || !/^https?:$/.test(url.protocol)) return { erreur: "--url attend une adresse http(s) (ou PASSIO_PROD_URL)." };
  if (typeof a.sortie !== "string") return { erreur: "--sortie <fichier.json> est requis." };
  const entier = (v, defaut, min, max) => { const n = Number.parseInt(v, 10); return Math.min(max, Math.max(min, Number.isFinite(n) ? n : defaut)); };
  return {
    url, sortie: a.sortie,
    tentatives: entier(a.tentatives, 2, 1, 3),
    pauseS: entier(a.pause, PAUSE_ENTRE_TENTATIVES_S, 0, 600),
    exigerPublications: a["exiger-publications"] === true,
  };
}

/**
 * Un passage : jusqu'à `tentatives` parcours, une pause entre deux, et le compte rendu du DERNIER.
 * `jouerUneFois()` rend `{ etapes, notes, mesures }` ou lève (le robot lui-même est alors en cause).
 * Réussi à la seconde tentative : réussi, avec la note « reprise ».
 */
export async function executerPassage({ origine, commit = null, tentatives = 2, pauseS = PAUSE_ENTRE_TENTATIVES_S, jouerUneFois, dormir = (ms) => new Promise((ok) => setTimeout(ok, ms)), dire = console.log }) {
  let compteRendu = null;
  for (let tentative = 1; tentative <= tentatives; tentative++) {
    dire(`\n── Tentative ${tentative} sur ${tentatives} ──`);
    const debut = new Date().toISOString();
    let etapes, notes = [], mesures = {};
    try {
      const r = await jouerUneFois();
      etapes = [{ id: "robot", ok: true, motif: null, ms: 0, detail: "" }, ...r.etapes];
      notes = r.notes; mesures = r.mesures;
    } catch (e) {
      etapes = [{ id: "robot", ok: false, motif: "interne", ms: 0, detail: premiereLigne(e) }];
      imprimerEtape(etapes[0], dire);
    }
    const repris = !!compteRendu;
    compteRendu = { version: 1, origine, commit, tentative, debut, fin: new Date().toISOString(), etapes, notes, mesures };
    const v = verdictRobot(compteRendu);
    if (v.ok) { if (repris) compteRendu.notes = [...new Set([...notes, "reprise"])]; break; }
    dire(`→ parcours cassé : ${v.causes.map(libelleEtape).join(" · ")}`);
    if (tentative < tentatives) {
      dire(`Pause de ${pauseS} s avant de rejouer : un à-coup passager ne doit pas faire sonner.`);
      await dormir(pauseS * 1000);
    }
  }
  return compteRendu;
}

/** Un parcours dans un Chromium neuf : un appareil vierge, à la taille d'un téléphone, qui se NOMME. */
async function jouerDansChromium(url, exigerPublications) {
  const { chromium } = createRequire(import.meta.url)("@playwright/test");
  const navigateur = await chromium.launch({ headless: true, ...(process.env.PASSIO_CHROMIUM ? { executablePath: process.env.PASSIO_CHROMIUM } : {}) });
  try {
    // Un agent qui se nomme : les journaux de la base savent dire « c'est le robot ».
    const agent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/${navigateur.version()} Safari/537.36 PassioRobotVisiteur/1`;
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", userAgent: agent });
    const r = await parcourir(await contexte.newPage(), { url, journal: (e) => imprimerEtape(e), exigerPublications });
    for (const lecture of r.inconnues || []) console.log(`  | lecture que la base n'a pas reconnue : ${assainir(lecture, 120)}`);
    return r;
  } finally { await navigateur.close().catch(() => {}); }
}

async function cmdParcours(args) {
  const r = lireReglages(args, { PASSIO_PROD_URL: process.env.PASSIO_PROD_URL });
  if (r.erreur) { console.error(`ECHEC — ${r.erreur}`); return 2; }
  const commit = await lireCommit(r.url);
  console.log(`Robot visiteur — ${r.url.origin} — commit servi ${commit ? commit.slice(0, 8) : "?"}`);
  const compteRendu = await executerPassage({ origine: r.url.origin, commit, tentatives: r.tentatives, pauseS: r.pauseS, jouerUneFois: () => jouerDansChromium(r.url.href, r.exigerPublications) });
  const v = verdictRobot(compteRendu);
  console.log(`\n${v.ok ? "PARCOURS RÉUSSI" : "PARCOURS CASSÉ"} — tentative ${compteRendu.tentative}`);
  for (const n of compteRendu.notes) if (Object.prototype.hasOwnProperty.call(NOTES, n)) console.log(`  note : ${NOTES[n]}`);
  console.log(`  mesures : ${Object.entries(compteRendu.mesures).filter(([, x]) => Number.isFinite(x)).map(([k, x]) => `${k}=${x}`).join(" ")}`);
  try { writeFileSync(r.sortie, JSON.stringify(compteRendu, null, 1) + "\n"); }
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
