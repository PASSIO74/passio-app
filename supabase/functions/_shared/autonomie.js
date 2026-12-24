// ═══════════════════════════════════════════════════════════════════════════
// AUTONOMIE DE LA VEILLE — réveiller la Sentinelle, proposer de retirer un
// mauvais déploiement (2026-10-11, suite du plan docs/PASSIO_100K_AUTONOMIE.md ;
// revu le 2026-10-13 après contre-revue adversariale)
//
// La veille `pilotage` tourne toutes les 5 min (pg_cron, tenu à la minute) ;
// la Sentinelle, elle, attend un cron GitHub servi 3 à 4 fois par jour. Trois
// décisions passent donc de « quand GitHub voudra bien » à « dans les 5 min » :
//
// ① RÉVEILLER LA SENTINELLE (`doitReveillerSentinelle`) : des échecs chez au
//    moins DEUX comptes anciens en 30 min, une place libre parmi les enquêtes, pas de
//    pause, pas de run récent → `workflow_dispatch` de sentinelle-autonome.yml.
//    Le réveil ne décide rien d'autre : le détecteur garde ses propres filtres
//    (comptes identifiés, dédup, `enquetesMax` enquêtes à la fois, auto-fusion bornée).
//
// ② PROPOSER DE RETIRER UN MAUVAIS DÉPLOIEMENT (`decideRetour`) : dans les
//    90 min qui suivent une mise en ligne, une famille d'échec NOUVELLE — vue
//    chez moins de deux comptes anciens sur une autre version dans les 24 h —
//    chez au moins CINQ comptes anciens → une issue `humain` est ouverte et le
//    téléphone sonne ; le pilote VOIT la version qui sera remise, puis la remet
//    d'un toucher (POST /deploys/<id>/restore, mesuré à 2 s le 14/09). Il faut
//    le secret PILOTAGE_NETLIFY_TOKEN.
//    ⚠️ JAMAIS DE RETRAIT AUTOMATIQUE (deux revues de sécurité du 2026-10-12) :
//    le déclencheur est de la télémétrie écrite par des navigateurs. Un retrait
//    automatique laisserait quiconque contrôle quelques comptes anciens retirer
//    la version servie — y compris un CORRECTIF DE SÉCURITÉ, et rouvrir la
//    faille qu'il fermait. La machine détecte et prévient ; un humain confirme.
//
// ③ FAIRE PASSER LA SENTINELLE CHAQUE HEURE (`doitCadencerSentinelle`, 2026-11-21) :
//    son dernier passage est terminé depuis plus d'une heure (2 h s'il a cassé),
//    pas de pause → `workflow_dispatch` du même workflow. Le cron de GitHub reste un filet.
//
// ④ FAIRE PASSER LES VEILLEURS À L'HEURE (`doitCadencerVeilleur`, 2026-12-24) : la veille de
//    production toutes les 30 min, le robot visiteur toutes les heures — même règle que ③,
//    SANS la pause (ils lisent et préviennent, ils n'agissent pas).
//
// ⚠️ CE QUI DÉCIDE SE COMPTE EN BASE (contre-revue du 2026-10-13) : comptes
// DISTINCTS par `auth_uid` (identité posée par le trigger serveur), créés
// depuis 24 h (réveil) ou 7 jours avant la mise en ligne (proposition), e-mail
// confirmé, pas anonymes — `pilotage_audience` et `pilotage_familles_erreurs`
// (migrations/migration_reglages_distants_2026-10-11.sql). Le premier jet
// comptait dans une page de 1 000 lignes : un seul appareil en boucle la
// remplissait, et des comptes neufs décidaient de ce qui était examiné.
// ⚠️ AUCUN TEXTE CLIENT NE SORT VERS GITHUB : l'issue et la notification portent
// des nombres, une version et une empreinte — jamais le message d'erreur, qui
// est écrit par le navigateur et serait lu par un agent. Le pilote, lui, le
// voit (rendu en texte, jamais en HTML).
// Ce fichier ne fait AUCUN appel réseau ; tests/unit/autonomie.test.mjs.
// ═══════════════════════════════════════════════════════════════════════════

// Les fenêtres et anciennetés du réveil et de la proposition sont écrites dans
// la migration (SQL) ; ces constantes les DISENT, et le verrou ⑫ vérifie que
// les deux disent la même chose.
// `enquetesMax` : la Sentinelle mène jusqu'à 3 enquêtes de front (2026-11-01) —
// égal à `MAX_ENQUETES` de scripts/sentinelle-detecter.mjs (verrou dans
// tests/unit/sentinelle-detecter.test.mjs). Saturée, on ne la réveille pas.
// `runRecentMs` : 45 min jusqu'au 2026-11-21. Avec la cadence ③, le dernier passage a toujours
// moins de ~65 min : à 45, le réveil n'était plus permis que 20 min par heure et partait jusqu'à
// 49 min après le début d'un incident (contre-revue de #1007, simulation sur chaque minute du
// cycle). À 10 min, il part dans le quart d'heure ; ses plafonds (2 par heure, 12 par jour) bornent.
export const REVEIL = Object.freeze({ comptesMin: 2, fenetreMs: 30 * 60e3, runRecentMs: 10 * 60e3, ancienneteMinMs: 24 * 3600e3, parJour: 12, enquetesMax: 3 });
// `entreDeuxGestesMs` : un double appui retirerait DEUX versions (le second lit
// la version remise comme courante) — un geste réussi ferme le bouton 10 min.
// `exclusionMs` : une version retirée ne revient jamais par ce bouton dans les
// 24 h (un retour puis un redéploiement ne doit pas remettre la version cassée).
export const RETOUR = Object.freeze({
  comptesMin: 5, vuAilleursMin: 2, apresDeploiementMaxMs: 90 * 60e3, recuperationMs: 6 * 3600e3,
  ancienneteMinMs: 7 * 864e5, entreDeuxGestesMs: 10 * 60e3, exclusionMs: 864e5, parPage: 30, pagesMax: 10,
});

// Les marques écrites dans `analytics_events` (user_id "systeme:pilotage") :
// une SEULE orthographe, lue et écrite par les mêmes constantes (verrou ⑪).
export const EVT = Object.freeze({
  reveil: "sentinelle_reveil", cadence: "sentinelle_cadence", propose: "retour_propose", manuel: "retour_manuel",
  echec: "retour_echec", incertain: "retour_incertain",
  // La relance d'un VEILLEUR (④, 2026-12-24) : la veille de production ou le robot visiteur ; `properties.cle` dit lequel.
  cadenceVeilleur: "veilleur_cadence",
});

/**
 * Le mode du retour arrière : `inactif` sans jeton Netlify, `proposer` avec.
 * Il n'existe PAS de mode automatique (voir ② en tête).
 */
export function modeRetour(jetonNetlify) {
  return jetonNetlify ? "proposer" : "inactif";
}

/** Le réveil a-t-il déjà servi son quota du jour ? (`reveils24h` lu en base ; illisible = épuisé) */
export function reveilsEpuises(reveils24h) {
  return !Number.isFinite(reveils24h) || reveils24h >= REVEIL.parJour;
}

const t = (v) => (v == null ? NaN : Date.parse(String(v)));

/** Enquêtes Sentinelle EN COURS : issue (pas PR) `sentinelle`, pas rendue à l'humain. */
export function enquetesEnCours(issues) {
  return (Array.isArray(issues) ? issues : []).filter((i) => i && !i.pr && Array.isArray(i.labels)
    && i.labels.includes("sentinelle") && !i.labels.includes("humain")).length;
}

/**
 * Faut-il lancer la Sentinelle maintenant ? `dernierRun` = resumerRun() du
 * dernier sentinelle-autonome.yml sur main ({ etat, conclusion, le }) ;
 * `comptesErreurs` = `comptes_echecs_30min` de pilotage_audience (NULL = pas
 * de mesure = on ne réveille pas). Rend { reveiller, raison }.
 */
export function doitReveillerSentinelle({ pause, enquetes, dernierRun, comptesErreurs, maintenant = Date.now() } = {}) {
  if (pause) return { reveiller: false, raison: "pause" };
  if (!Number.isFinite(comptesErreurs) || comptesErreurs < REVEIL.comptesMin) return { reveiller: false, raison: "calme" };
  if (!Number.isFinite(enquetes) || enquetes >= REVEIL.enquetesMax) return { reveiller: false, raison: "enquetes_saturees" };
  if (dernierRun && dernierRun.etat && dernierRun.etat !== "completed") return { reveiller: false, raison: "run_en_cours" };
  const le = t(dernierRun && dernierRun.le);
  if (Number.isFinite(le) && maintenant - le < REVEIL.runRecentMs) return { reveiller: false, raison: "run_recent" };
  // Un passage CASSÉ espace aussi le réveil (seconde contre-revue de #1007) : un détecteur en panne
  // ne voit rien de plus en repartant, et chaque passage rouge envoie un e-mail. Même règle que la cadence.
  if (Number.isFinite(le) && CONCLUSIONS_CASSEES.includes(dernierRun.conclusion) && maintenant - le < CADENCE.apresEchecMs) return { reveiller: false, raison: "echec_recent" };
  return { reveiller: true, raison: `${comptesErreurs} comptes en échec en 30 min, ${enquetes}/${REVEIL.enquetesMax} enquête(s) en cours` };
}

// ─── ③ LA CADENCE : LA SENTINELLE PASSE CHAQUE HEURE, QUE GITHUB SERVE SON CRON OU NON (2026-11-21) ──
// « Pourquoi la Sentinelle s'arrête de tourner ? Elle est censée être activée constamment »
// (Benjamin, 21/11, devant « n'a pas tourné depuis plus de 8 h »). Elle ne s'arrêtait pas :
// son cron horaire (`23 * * * *`) n'était pas servi. Mesuré le 21/11 sur les 100 derniers passages
// planifiés (25/10 → 21/11) : 3,7 par jour sur 24 demandés, écart médian 6,5 h, P95 9,9 h, pire
// 10,8 h. Et le veilleur des enquêtes (relance à 20 min, `humain`
// à 6 h) ne tourne qu'avec elle. Le réveil ① ne la lançait que sur des échecs ; une Sentinelle
// qui ne passe que quand ça casse déjà ne voit rien venir.
// La veille (pg_cron, 5 min, 288 tours sur 288 en 24 h) relance donc le MÊME passage que le
// cron dès que le dernier est terminé depuis `intervalleMs`. Aucun autre filtre : le passage
// lit, classe et n'ouvre une enquête que sous ses propres règles (places, dédup, zones).
// ⚠️ APRÈS UN PASSAGE EN ÉCHEC, LA CADENCE S'ESPACE (`apresEchecMs`, contre-revue de #1007) : chaque
// passage rouge commente l'issue [SENTINELLE MUETTE], donc un e-mail — relancé chaque heure, un
// jeton expiré en envoyait ~22 par jour. À 2 h : ~11, et toujours SOUS le seuil « muette » (3 h,
// SENTINELLE_MUETTE_MS) — l'échec garde sa ligne (« La Sentinelle s'est arrêtée »), sans une seconde.
export const CADENCE = Object.freeze({ intervalleMs: 60 * 60e3, apresEchecMs: 2 * 3600e3, parHeure: 1 });
/** Les conclusions d'un passage qui a CASSÉ (= CONCLUSIONS_ECHEC de pilotage.js, verrou ㉒). Annulé ou sauté n'en est pas. */
export const CONCLUSIONS_CASSEES = Object.freeze(["failure", "timed_out", "startup_failure"]);

/**
 * Faut-il relancer la Sentinelle parce qu'elle n'est pas passée depuis une heure ?
 * `dernierRun` = resumerRuns() du dernier sentinelle-autonome.yml (planifié ou lancé) sur main.
 * Illisible = on ne lance rien à l'aveugle ; un passage en cours ou en file = on attend.
 * Rend { relancer, raison }.
 */
export function doitCadencerSentinelle({ pause, dernierRun, maintenant = Date.now() } = {}) {
  if (pause) return { relancer: false, raison: "pause" };
  return cadenceDue(dernierRun, CADENCE.intervalleMs, CADENCE.apresEchecMs, maintenant);
}

/** La règle commune de ③ et ④ : le dernier passage, lu et terminé, a-t-il l'âge de l'intervalle ? */
function cadenceDue(dernierRun, intervalleMs, apresEchecMs, maintenant) {
  if (!dernierRun || typeof dernierRun !== "object") return { relancer: false, raison: "run_illisible" };
  if (dernierRun.etat !== "completed") return { relancer: false, raison: "run_en_cours" };
  const le = t(dernierRun.le);
  if (!Number.isFinite(le)) return { relancer: false, raison: "run_illisible" };
  const age = maintenant - le;
  const casse = CONCLUSIONS_CASSEES.includes(dernierRun.conclusion);
  if (age < (casse ? apresEchecMs : intervalleMs)) return { relancer: false, raison: casse ? "echec_recent" : "run_recent" };
  return { relancer: true, raison: `dernier passage${casse ? " (en échec)" : ""} il y a ${Math.round(age / 60e3)} min` };
}

// ─── ④ LES VEILLEURS PASSENT À L'HEURE, EUX AUSSI (2026-12-24) ────────────────────────────────
// La veille de production (GitHub) est le chien de garde EXTÉRIEUR de cette veille-ci, et le robot
// visiteur rejoue le parcours d'un visiteur sur le site servi. Tous deux n'avaient que le cron de
// GitHub. Mesuré le 23/12 sur les 100 derniers passages planifiés de la veille (17/11 → 23/12) :
// 2,8 par jour sur 48 demandés, écart médian 7,9 h, P95 17,5 h, pire 26,6 h. Le robot, fusionné le
// 23/12 à 15:49 UTC, n'avait eu que DEUX passages planifiés 17 heures plus tard. Une base qui cale ou
// un parcours cassé attendait donc des heures avant d'être seulement LU.
// Même remède que ③ : la veille (pg_cron) relance le MÊME passage que le cron dès que le dernier est
// terminé depuis `intervalleMs` ; le cron de GitHub reste un filet.
// ⚠️ SANS LA PAUSE, ET C'EST VOULU : la pause du pilote suspend ce qui AGIT (enquêtes, correctifs).
// Un veilleur ne fait que lire et prévenir — c'est pendant une pause qu'on a le plus besoin de lui.
// ⚠️ Après un passage cassé, même espacement que ③ (`apresEchecMs`) : chaque passage rouge est un
// e-mail de GitHub, et un jeton expiré en enverrait un par relance.
// ⚠️ Un passage ILLISIBLE ne relance rien (`run_illisible`) : on ne lance pas à l'aveugle, et le
// battement le dit. Le robot n'entre pas dans `NOMS_RUNS` : sa lecture manquée ne dégrade ni le
// voyant ni la lecture « GitHub » du battement — il a son propre signal dans la veille de production.
export const CADENCES_VEILLEURS = Object.freeze({
  veille: Object.freeze({ fichier: "veille-production.yml", intervalleMs: 30 * 60e3, apresEchecMs: 2 * 3600e3, parHeure: 2 }),
  visiteur: Object.freeze({ fichier: "robot-visiteur.yml", intervalleMs: 60 * 60e3, apresEchecMs: 2 * 3600e3, parHeure: 1 }),
});

/**
 * Faut-il relancer ce veilleur parce qu'il n'est pas passé depuis son intervalle ?
 * `cle` = une clé de CADENCES_VEILLEURS ; `dernierRun` = resumerRuns() de son workflow sur main.
 * Clé inconnue = rien (liste fermée). Rend { relancer, raison }.
 */
export function doitCadencerVeilleur({ cle, dernierRun, maintenant = Date.now() } = {}) {
  const regle = typeof cle === "string" && Object.hasOwn(CADENCES_VEILLEURS, cle) ? CADENCES_VEILLEURS[cle] : null;
  if (!regle) return { relancer: false, raison: "hors_liste" };
  return cadenceDue(dernierRun, regle.intervalleMs, regle.apresEchecMs, maintenant);
}

/** Empreinte courte et stable d'un texte (FNV-1a 32 bits) : ce qui sort à la place du texte. */
export function empreinte(message) {
  let h = 0x811c9dc5;
  const s = String(message || "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

const entier = (x) => (typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : NaN);

/**
 * Faut-il proposer de retirer la version servie ? `familles` = lignes de
 * pilotage_familles_erreurs : { famille, comptes, n, comptes_ailleurs } — des
 * comptes ANCIENS distincts, comptés en base. Une famille est NOUVELLE si moins
 * de RETOUR.vuAilleursMin comptes anciens l'ont eue sur une autre version dans
 * les 24 h (une ligne anonyme ou un compte neuf ne la rend jamais « déjà vue »).
 * Une valeur illisible n'est jamais une nouveauté. `dernier` : dernière
 * proposition { version, le } ou null. Toutes les familles sont examinées :
 * une régression partielle ne se cache pas derrière le bruit de fond.
 */
export function decideRetour({ actif, version, deployeA, familles, dernier, maintenant = Date.now() } = {}) {
  const non = (raison) => ({ retour: false, raison });
  if (!actif) return non("inactif");
  if (typeof version !== "string" || !/^[0-9a-f]{7,40}$/.test(version)) return non("version_inconnue");
  const dep = t(deployeA);
  if (!Number.isFinite(dep) || maintenant - dep < 0) return non("deploiement_inconnu");
  if (maintenant - dep > RETOUR.apresDeploiementMaxMs) return non("hors_fenetre");
  if (dernier && dernier.version === version) return non("deja_proposee");
  const der = t(dernier && dernier.le);
  if (Number.isFinite(der) && maintenant - der < RETOUR.recuperationMs) return non("recuperation");
  for (const f of Array.isArray(familles) ? familles : []) {
    if (!f || typeof f.famille !== "string" || !f.famille) continue;
    const comptes = entier(f.comptes), ailleurs = entier(f.comptes_ailleurs);
    if (!(comptes >= RETOUR.comptesMin)) continue;
    if (!(ailleurs < RETOUR.vuAilleursMin)) continue;   // déjà vue, ou illisible : pas une régression de CETTE version
    return { retour: true, raison: "erreur_nouvelle", cle: f.famille,
      famille: { empreinte: empreinte(f.famille), comptes, n: entier(f.n) || 0 } };
  }
  return non("aucune_erreur_nouvelle");
}

/** Les déploiements de production PRÊTS (même filtre que scripts/rollback-selection.mjs). */
export function deploiementsProduction(liste) {
  return (Array.isArray(liste) ? liste : []).filter((d) => d && d.context === "production" && d.state === "ready");
}

/**
 * Le déploiement de production à remettre : le premier qui SUIT le courant
 * (du plus récent au plus ancien) et n'a pas été retiré dans les 24 h
 * (`exclus` : identifiants de déploiements). Même contrat que
 * scripts/rollback-selection.mjs quand rien n'est exclu (ASTRA-19 : jamais
 * « le premier de la liste » si le courant n'y est pas).
 */
export function choisirPrecedent(liste, courant, exclus = new Set()) {
  const prods = deploiementsProduction(liste);
  if (!courant) return { erreur: "courant_inconnu" };
  const i = prods.findIndex((d) => d.id === courant);
  if (i === -1) return { erreur: "courant_absent" };
  const ex = exclus instanceof Set ? exclus : new Set();
  const prev = prods.slice(i + 1).find((d) => !ex.has(d.id));
  if (!prev) return { erreur: "aucun_precedent" };
  return { cible: prev.id };
}

/**
 * Faut-il lire une page de plus ? Oui tant que la page était pleine et que la
 * cible n'est pas trouvable : courant pas encore vu, ou aucun déploiement non
 * exclu derrière lui. Sans exclusion, c'est continuerPagination de
 * scripts/rollback-selection.mjs (verrou ⑥).
 */
export function continuerPagination(page, taillePage, cumul, courant, exclus = new Set()) {
  if (!page || page.length < taillePage) return false;
  if (!courant) return true;
  const i = cumul.findIndex((d) => d && d.id === courant);
  if (i === -1) return true;
  const ex = exclus instanceof Set ? exclus : new Set();
  return !cumul.slice(i + 1).some((d) => d && !ex.has(d.id));
}

/**
 * Identifiant d'un geste : un uuid (v8, RFC 9562) tiré d'un HMAC-SHA-256 de
 * `cle` sous un SECRET SERVEUR. Deux passages concurrents du même geste
 * écrivent la même clé primaire dans `analytics_events` ; la base refuse le
 * second (23505) — la seule exclusion mutuelle qui tienne entre deux isolats.
 * ⚠️ Sans secret, la clé se calcule depuis le dépôt (public) : un compte
 * quelconque, qui peut insérer dans `analytics_events` une ligne dont il
 * choisit l'`id`, pré-occupait la clé et neutralisait le bouton du pilote et
 * toute proposition (contre-revue du 2026-10-13). Pas de secret = pas de geste.
 */
export async function idGeste(cle, secret) {
  if (typeof secret !== "string" || secret.length < 16) throw new Error("idGeste : secret serveur absent");
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const o = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(String(cle))));
  o[6] = (o[6] & 0x0f) | 0x80;
  o[8] = (o[8] & 0x3f) | 0x80;
  const h = [...o.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * Prend un CRÉNEAU pour `fonction`, ATOMIQUEMENT — pour une tâche qui ne doit
 * jamais tourner deux fois en même temps (la veille du pilotage).
 *
 * `verifierPlafondEnBase` lit, PUIS écrit : deux appels dans la même
 * milliseconde lisent tous deux « 0 » et passent tous deux. Mesuré en
 * production : depuis le 2026-10-21, deux ordonnanceurs pg_net appellent la
 * veille à la même seconde, et une fois sur deux les DEUX veilles tournaient —
 * un rappel J-1 envoyé deux fois au même compte (30/10, deux marques à 30 ms),
 * des changements du voyant notés deux fois, parfois contradictoires.
 *
 * Ici, le passage écrit DEUX lignes en UNE instruction — sa minute et la
 * suivante —, chacune sous `idGeste` de (fonction, uid, minute) : la clé
 * primaire refuse le second preneur de l'une ou de l'autre, quel que soit
 * l'ordre d'arrivée, et l'instruction refusée n'écrit rien. Deux passages
 * acceptés sont donc toujours à plus de 60 s l'un de l'autre, même de part et
 * d'autre d'une minute ronde. Le secret serveur rend les créneaux futurs
 * incalculables pour un client (sinon : les pré-occuper, et la veille se tait).
 * Toute autre erreur, secret absent compris, REFUSE (fail-closed) et rend son
 * code, pour la trace. Un créneau déjà pris se LIT d'abord : l'appel refusé
 * (un appel anonyme en rafale) n'écrit rien — l'insertion avortée coûtait une
 * transaction, du journal et les deux déclencheurs. C'est l'insertion, et elle
 * seule, qui tranche entre deux appels simultanés.
 *
 * @param {{ from: (t: string) => any }} admin  client service_role
 * @param {string} uid       identifiant système (« systeme:… »)
 * @param {string} fonction  ex. "pilotage-veille" → événement "edge_pilotage-veille"
 * @param {string} secret    secret serveur (clé service_role de la fonction)
 * @param {number} [maintenant]
 * @param {number} [periodeMs]  durée d'un créneau (une minute par défaut : la veille)
 * @returns {Promise<{ ok: true, ids: string[] } | { ok: false, raison: "pris" } | { ok: false, raison: "erreur", code: string }>}
 */
// `periodeMs` (2026-11-12) : le même verrou sert aux GESTES du pilote. « Réparer »
// lisait GitHub (« aucune réparation en cours »), PUIS ouvrait l'issue : deux
// touchers au même instant lisaient tous deux « rien », et ouvraient deux issues
// — deux agents sur le même problème (pilotage-chemins ㉒). La clé d'une minute
// reste EXACTEMENT celle d'avant (deux révisions de la fonction qui se
// chevauchent pendant un déploiement prennent le même créneau) ; une autre
// période entre dans la clé. `ids` : ce que `rendreCreneau` efface si le geste
// n'est finalement pas parti.
export async function prendreCreneau(admin, uid, fonction, secret, maintenant = Date.now(), periodeMs = 60_000) {
  const periode = Number.isFinite(periodeMs) && periodeMs >= 1000 ? Math.floor(periodeMs) : 60_000;
  const m = Math.floor(maintenant / periode);
  const cle = (n) => (periode === 60_000 ? `creneau:${fonction}:${uid}:${n}` : `creneau:${fonction}:${uid}:${periode}:${n}`);
  let lignes;
  try {
    lignes = await Promise.all([m, m + 1].map(async (minute) => ({
      id: await idGeste(cle(minute), secret),
      user_id: uid, event: "edge_" + fonction, properties: periode === 60_000 ? { minute } : { tranche: minute, periodeMs: periode },
    })));
  } catch (_e) { return { ok: false, raison: "erreur", code: "secret" }; }
  const { data: pris, error: el } = await admin.from("analytics_events").select("id").in("id", lignes.map((l) => l.id)).limit(1);
  if (el) return { ok: false, raison: "erreur", code: String(el.code || "lecture") };
  if (pris && pris.length) return { ok: false, raison: "pris" };
  const { error } = await admin.from("analytics_events").insert(lignes);
  if (!error) return { ok: true, ids: lignes.map((l) => l.id) };
  if (String(error.code || "") === "23505") return { ok: false, raison: "pris" };
  return { ok: false, raison: "erreur", code: String(error.code || "ecriture") };
}

/**
 * Rend un créneau pris pour un geste qui n'est PAS parti (GitHub a refusé) : le
 * pilote peut retoucher tout de suite, au lieu d'attendre la fin du créneau.
 * Jamais pour la veille. Une erreur ici ne casse rien : le créneau expire seul.
 */
export async function rendreCreneau(admin, creneau) {
  const ids = creneau && Array.isArray(creneau.ids) ? creneau.ids.filter((x) => typeof x === "string" && x) : [];
  if (!ids.length) return false;
  try {
    const { error } = await admin.from("analytics_events").delete().in("id", ids);
    return !error;
  } catch (_e) { return false; }
}

/** Un commit court et sûr à afficher ou à recopier (8 hex), sinon « ? ». */
export function commitCourt(v) {
  return typeof v === "string" && /^[0-9a-f]{7,40}$/.test(v) ? v.slice(0, 8) : "?";
}

export const TITRE_PROPOSITION = "[RETOUR ARRIÈRE PROPOSÉ]";

/** Corps de l'issue : des nombres et des identifiants vérifiés, aucun texte client. */
export function corpsProposition({ version, famille, deployeA }) {
  return [
    `La version **${commitCourt(version)}**, mise en ligne le ${String(deployeA || "?").slice(0, 16).replace("T", " ").replace(/[^0-9: ?-]/g, "")} UTC, provoque un échec **nouveau**`,
    `(empreinte \`${String(famille && famille.empreinte || "?").replace(/[^0-9a-f]/g, "")}\`, vu chez moins de deux comptes sur une autre version dans les 24 h) chez **${Number(famille && famille.comptes) || 0} comptes** existant depuis plus de 7 jours.`,
    "",
    "## Ce que tu fais",
    "- Pilotage › Capacité : lis l'échec, puis « Remettre la version précédente » — le pilotage te montre la version qui sera remise avant que tu confirmes.",
    "- Ou laisse faire : la Sentinelle verra le même échec et ouvrira son enquête ; le correctif suivra.",
    "- ⚠️ Le prochain déploiement de `main` remettra le code retiré tant que le correctif n'y est pas.",
    "",
    "_Ouvert par la veille du pilotage (retour arrière proposé, jamais automatique)._",
  ].join("\n");
}
