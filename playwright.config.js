// Config Playwright — tests smoke de PASSIO
// Lance un serveur statique local puis teste l'app comme un vrai navigateur.
const { defineConfig, devices } = require("@playwright/test");

// ───────────────────────────────────────────────────────────────────────────
// DEUX PROJETS, ET C'EST CE QUI DÉBLOQUE LA CHAÎNE (2026-09-02).
//
// CE QUI COÛTAIT CHER. Le job `test` de `.github/workflows/deploy.yml` portait
// `concurrency: passio-e2e-prod`, un verrou GLOBAL au dépôt : un run de PR et un
// run de `main` ne pouvaient plus se chevaucher, ils faisaient la queue. Le motif
// est réel — trois suites créent de VRAIS comptes sur la prod Supabase et
// `global-teardown` purge TOUS les comptes `%@passio-e2e.test`, donc deux suites
// simultanées s'effacent mutuellement leurs comptes (incident du 2026-09-01).
//
// Mais ce verrou était posé sur les 121 suites alors que 7 seulement touchent la
// base — et en CI, où `PASSIO_E2E_MULTI` n'est jamais défini, 3 seulement
// (`authz-critical`, `blocage-acces`, `user-state-horodatage`). Les 113 autres
// sont du navigateur pur sur un serveur statique local : elles n'ont aucune
// raison d'attendre. Mesuré sur le run 2400 : 28 min 07 s de Playwright sur
// 30 min 37 s de chaîne, le tout rejoué à l'identique sur la PR puis sur `main`.
//
// LA SÉPARATION. Le projet `prod` isole les suites qui écrivent en base : lui
// seul garde le verrou et la clé `service_role`. Le projet `local` prend tout le
// reste, sans verrou et shardable — c'est ce qui permet au workflow de le
// découper en SIX jobs parallèles.
//
// ⚠️ LES DEUX LISTES SONT DISJOINTES PAR CONSTRUCTION : `local` exclut exactement
// ce que `prod` inclut. Un fichier ne peut donc pas tourner deux fois, et aucun
// ne peut être oublié — `npx playwright test` sans `--project` reste rigoureusement
// équivalent à ce que la CI exécutait avant ce changement.
//
// ⚠️ AJOUTER UNE SUITE QUI CRÉE UN COMPTE OBLIGE À L'INSCRIRE ICI. Oubliée, elle
// partirait dans `local`, donc hors verrou, donc en concurrence avec le job prod :
// c'est exactement l'incident du 2026-09-01. Le critère est `creerCompteE2E`
// (`tests/e2e/compte-e2e.js`) ou `qa-helper.js`, directement ou non.
// Verrou : `tests/e2e/projets-playwright.spec.js`.
const SUITES_PROD = [
  "authz-critical.spec.js",      // crée des comptes — barrière RLS du déploiement
  "blocage-acces.spec.js",       // crée des comptes
  "irl-trust-safety-reel.spec.js", // crée des comptes — règle T&S IRL serveur (#69)
  "user-state-horodatage.spec.js", // crée des comptes
  "multi-comptes.spec.js",       // crée des comptes sous PASSIO_E2E_MULTI
  "confidentialite.spec.js",     // sous PASSIO_E2E_MULTI
  "qa-campaign.spec.js",         // sous PASSIO_QA_CAMPAIGN (via qa-helper.js)
  "suppression-compte.spec.js",  // sous PASSIO_E2E_MULTI
  "realtime-poussee-reelle.spec.js", // sous PASSIO_E2E_MULTI, staging seulement : la poussée user:<uid> (R25)
  "retrait-interactions-reel.spec.js", // sous PASSIO_E2E_MULTI, staging seulement : le retrait en direct (R37)
  "epingle-commentaire-reel.spec.js", // sous PASSIO_E2E_MULTI, staging seulement : l'épingle partagée (RV-38)
  "activite-privee-reel.spec.js", // sous PASSIO_E2E_MULTI, staging seulement : activité privée entre 3 comptes (2026-11-27)
  "fonctions-reelles.spec.js", // sous PASSIO_E2E_MULTI, staging seulement : export, notifications, assistant, vraies fonctions (2026-12-24)
  "paiements-reel.spec.js", // sous PASSIO_E2E_MULTI, staging seulement : une place payée, vraie fonction, banque simulée (2026-12-23)
  "village-10-comptes.spec.js",  // sous PASSIO_E2E_VILLAGE, staging seulement : 10 personnages (npm run village)
  "village-rencontrer.spec.js",  // sous PASSIO_E2E_VILLAGE_RENCONTRER, staging seulement : les mêmes 10 personnages, côté Rencontrer (npm run village:rencontrer)
  "village-100-hybride.spec.js", // sous PASSIO_E2E_VILLAGE100, staging seulement : 4 navigateurs + 96 figurants (npm run village:100)
];
const MOTIFS_PROD = SUITES_PROD.map((f) => "**/" + f);

// ───────────────────────────────────────────────────────────────────────────
// WEBKIT — LE MOTEUR DE SAFARI, CELUI DE TOUS LES NAVIGATEURS DE L'IPHONE (2026-10-06)
//
// Sur iPhone, Chrome, Firefox et les navigateurs intégrés d'Instagram ou de
// TikTok sont TOUS du WebKit (règle d'Apple) — et la quasi-totalité des
// testeurs de Passio est sur iPhone. Jusqu'ici, AUCUNE suite ne tournait sur ce
// moteur : 900 tests Chromium, zéro WebKit. Les défauts « ça marche sur
// Android » (zones sûres, `position: fixed` dans un conteneur défilant, 100dvh)
// ont tous été trouvés par des testeurs, jamais par la CI.
//
// Le projet `webkit-iphone` rejoue sur WebKit, au gabarit d'un iPhone 13
// (agent, tactile, densité 3), un SOCLE de suites choisies sur les parcours
// qui comptent : démarrage, cadrage et zones sûres, premier rendu du fil,
// première visite d'un visiteur, lien d'inscription, ouverture d'une
// conversation, pilotage téléphone. Aucune n'écrit en base.
//
// ⚠️ OPT-IN PAR `PASSIO_WEBKIT=1`. Sans la variable, les projets sont EXACTEMENT
// `prod` et `local`, comme avant : `npx playwright test` ne demande jamais un
// navigateur que le poste n'a pas installé. La CI (job « Suites WebKit
// (iPhone) ») pose la variable et installe WebKit elle-même.
// ⚠️ Une suite ajoutée ici doit exister, ne pas être dans SUITES_PROD, et
// passer sur WebKit — tests/unit/webkit-ci.test.mjs le vérifie (hors le
// passage, que seule la CI mesure).
// ⚠️ HORS DU SOCLE, À DIAGNOSTIQUER (2026-10-11) : `lien-inscription.spec.js`
// (② ④ rouges, ① instable — les lignes `telemetry_events` n'arrivent pas à la
// route sous WebKit). Mesuré sur le premier passage CI de la PR #595 ; elle reste
// verte sur Chromium. Le job étant BLOQUANT, la garder ici aurait arrêté tout
// déploiement de production. Une suite ne rentre qu'après un passage WebKit vert
// en CI. `pilotage-nuage.spec.js`, sortie le même jour (« un geste n'envoie rien »),
// est revenue le 2026-11-04 : c'était son service worker qui échappait à `page.route`.
const SUITES_WEBKIT = [
  "smoke.spec.js",               // démarrage de l'application
  "cadrage.spec.js",             // hauteur d'écran mesurée (jamais 100dvh)
  "ios-zones-sures.spec.js",     // encoche / Dynamic Island
  "feed-premier-rendu.spec.js",  // premier rendu du fil
  "first-run.spec.js",           // première visite d'un visiteur
  "conv-ouverture-fil.spec.js",  // ouvrir une conversation
  "pilotage-nuage.spec.js",      // le centre de pilotage, ses gestes d'un toucher
  "pwa-maj-pendant-appel.spec.js", // le vrai worker : une mise à jour ne coupe ni un appel, ni un Live, ni une saisie
  "historique-retour-en-vol.spec.js", // rouvrir une modale pendant le retour de fermeture ne sort pas de l'application
  "sw-page-revalidee.spec.js",   // le vrai worker : la page se revalide en 304 (Safari, PWA iPhone)
  "app-scripts-par-fichier.spec.js", // le bloc app en 9 scripts : ordre, reprise, et une version ne retélécharge que ce qui a changé
  "controle-general-2026-11-10.spec.js", // pied collant de la landing (flou + masque), cartes d'exemple (`:has()`), colonne des bobines — au moteur de l'iPhone
];
const PROJET_WEBKIT = {
  name: "webkit-iphone",
  testMatch: SUITES_WEBKIT.map((f) => "**/" + f),
  use: {
    ...devices["iPhone 13"],
    browserName: "webkit",
    // Même surface utile que le projet Chromium : seul le MOTEUR change.
    viewport: { width: 390, height: 844 },
    // `PASSIO_CHROMIUM` désigne un binaire Chromium : il ne s'applique jamais ici.
    launchOptions: {},
  },
};

module.exports = defineConfig({
  testDir: "./tests/e2e",
  timeout: 45000,
  // Les specs gate/dist sont sensibles au timing : sous forte parallélisation
  // (tous les cœurs) le serveur statique partagé sature et provoque de faux
  // rouges. On borne les workers (moins de contention) et on remonte les retries
  // à 2 (un flake ponctuel repasse en « flaky », jamais en « failed »).
  // ⚠️ 2 essais EN CI SEULEMENT (2026-09-02). `retries: 2` était inconditionnel :
  // en local, tout test rouge était donc rejoué trois fois — précisément au moment
  // où l'on itère et où l'attente coûte le plus. Mesuré : 15 exécutions pour 5 tests
  // en échec. En CI les essais gardent tout leur sens (un flake ponctuel repasse en
  // « flaky », jamais en « failed »). `PASSIO_RETRIES=2` les rétablit localement pour
  // diagnostiquer un test instable.
  retries: process.env.CI ? 2 : Number(process.env.PASSIO_RETRIES || 0),
  // ⚠️ EN CI, UN ROUGE DOIT SE LIRE DEPUIS L'API, PAS SEULEMENT DANS LE JOURNAL
  // (2026-09-18). Le journal d'un job vit sur un stockage tiers (blob Azure)
  // qu'un poste sous politique d'egress ne peut pas atteindre : un shard rouge
  // ne disait alors QUE « Process completed with exit code 1 » — le nom du cas
  // en échec était inaccessible sans le navigateur. Le rapporteur `github`
  // écrit chaque échec en ANNOTATION du check-run (fichier, ligne, message),
  // lisible par `GET /check-runs/{id}/annotations`. `dot` reste le rapporteur
  // du journal, comme avant ; en local rien ne change.
  reporter: process.env.CI ? [["dot"], ["github"]] : "list",
  workers: process.env.CI ? 2 : "50%",
  // Après une suite multi-comptes (PASSIO_E2E_MULTI=1) : purge des comptes
  // jetables %@passio-e2e.test en prod (best-effort, no-op sinon).
  globalTeardown: "./tests/e2e/global-teardown.js",
  // Port paramétrable : deux sessions Claude Code peuvent travailler en parallèle
  // sur ce dépôt (vécu le 2026-08-16). Sans ça, la seconde échoue sur « port déjà
  // utilisé » et, pire, `reuseExistingServer` la ferait tester le serveur de
  // l'autre — donc pas forcément le programme qu'elle croit mesurer.
  // ⚠️ NAVIGATEUR DÉJÀ INSTALLÉ AILLEURS (2026-09-19). Certains environnements
  // — conteneurs d'exécution distants, images CI préchargées — fournissent un
  // Chromium au chemin fixe et INTERDISENT son téléchargement. Quand la version
  // épinglée par @playwright/test n'est pas celle qui est présente, la suite
  // entière échoue sur « Executable doesn't exist », ce qui n'a rien à voir avec
  // le produit. `PASSIO_CHROMIUM` laisse pointer le binaire local.
  // ⚠️ Variable ABSENTE = comportement d'avant À L'OCTET PRÈS : aucune
  // `launchOptions` n'est posée, Playwright choisit comme il l'a toujours fait.
  // ⚠️ ET NE JAMAIS MODIFIER CE FICHIER PENDANT QU'UNE SUITE TOURNE : chaque
  // worker relit la config À SON DÉMARRAGE, donc un patch retiré en cours de
  // route casse tous les workers nés après — vécu le 2026-09-19, 255 rouges à
  // 3 ms qui ne mesuraient rien. C'est très exactement pourquoi ce réglage est
  // une VARIABLE et non une retouche locale du fichier.
  use: {
    ...(process.env.PASSIO_CHROMIUM
      ? { launchOptions: { executablePath: process.env.PASSIO_CHROMIUM } }
      : {}),
    baseURL: "http://127.0.0.1:" + (process.env.PASSIO_PORT || 8080),
    viewport: { width: 390, height: 844 },
    locale: "fr-FR",
    actionTimeout: 15000, // un clic qui ne trouve pas son élément doit échouer vite et dire lequel, pas geler le test
  },
  // `prod` et `local` : voir le commentaire SUITES_PROD en tête de fichier.
  // Sans `--project`, Playwright exécute les deux — donc toutes les suites.
  projects: [
    { name: "prod", testMatch: MOTIFS_PROD },
    { name: "local", testIgnore: MOTIFS_PROD },
    ...(process.env.PASSIO_WEBKIT === "1" ? [PROJET_WEBKIT] : []),
  ],
  // Mesure de couverture fonctionnelle (PASSIO_COUVERTURE=1) : le serveur
  // statique est remplacé par un serveur qui sert les MÊMES octets plus un
  // enregistreur d'appels. Aucun test n'est modifié, aucune assertion déplacée.
  // `reuseExistingServer` passe à false : réutiliser un http-server déjà lancé
  // rendrait la mesure vide en silence — le pire des résultats, un zéro qu'on
  // prendrait pour une absence de couverture au lieu d'une absence de mesure.
  // PASSIO_CIBLE=dist : la suite tourne sur l'ARTEFACT DE PRODUCTION (monolithe
  // assemblé par scripts/build.js) au lieu des 19 fichiers de développement.
  // Aucun test n'est modifié — c'est la racine servie qui change, `/index.html`
  // devenant le fichier construit. Avant le 2026-08-16, 3 tests sur 175 seulement
  // touchaient cet artefact, et uniquement sur le gate et le démarrage.
  // `reuseExistingServer: false` : réutiliser un http-server déjà lancé servirait
  // le dev en croyant tester la prod — un vert qui ne prouverait rien.
  webServer: process.env.PASSIO_CIBLE === "dist"
    ? {
        command: "node scripts/servir-dist.js",
        url: "http://127.0.0.1:" + (process.env.PASSIO_PORT || 8080) + "/index.html",
        reuseExistingServer: false,
        timeout: 180000,   // le build tourne avant l'écoute
      }
    : process.env.PASSIO_COUVERTURE === "1"
    ? {
        command: "node scripts/serve-couverture.js",
        url: "http://127.0.0.1:" + (process.env.PASSIO_PORT || 8080) + "/index.html",
        reuseExistingServer: false,
        timeout: 30000,
      }
    : {
        command: "http-server -p " + (process.env.PASSIO_PORT || 8080) + " -a 127.0.0.1 -c-1 .",
        url: "http://127.0.0.1:" + (process.env.PASSIO_PORT || 8080) + "/index.html",
        reuseExistingServer: true,
        timeout: 30000,
      },
});
