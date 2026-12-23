// ═══════════════════════════════════════════════════════════════════════════
// LES SOURCES DE L'APP, PAR LOT (2026-12-23)
//
// La production sert NEUF scripts (`dist/app/app-01-….js` à `app-09-….js`). En source, un lot peut tenir en un
// fichier du même nom, ou en plusieurs morceaux consécutifs : `app-08a-modales.js`, `app-08b-stories.js`…
// L'ordre des morceaux est celui des balises d'index.html, entre les marqueurs BUILD:APP — la seule source de
// vérité : le navigateur du développement, `scripts/build.js` et cette lecture suivent la même liste.
//
// ⚠️ UN MORCEAU SE COLLE AU SUIVANT TEL QUEL. Recollés, ils sont le lot, octet pour octet : couper un fichier ne
// change donc RIEN à ce que la production sert. C'est ce qui rend le découpage sans risque pour les gens, et
// c'est `tests/unit/lots-app.test.mjs` qui le tient.
//
// Un test ou un outil qui lit le code de l'app nomme le LOT, jamais un morceau :
//   lireSource("js/app-08-ui-modals-tour.js")   // le lot entier, d'un seul tenant ou recollé
// Il n'a rien à changer le jour où l'on coupe, ni quand une fonction passe d'un morceau à l'autre.
// ═══════════════════════════════════════════════════════════════════════════
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const RACINE = path.resolve(__dirname, "..", "..");
/** Les neuf scripts servis, dans l'ordre d'exécution. Leur nom est dans l'adresse que gardent les navigateurs : il ne change pas. */
const LOTS = ["app-01-diag-seed.js", "app-02-state-utils.js", "app-03-posts-vlogs.js", "app-04-comments-shop.js", "app-05-config-profil.js",
  "app-06-reels-partage.js", "app-07-ia-explore-irl.js", "app-08-ui-modals-tour.js", "app-09-boot-pwa.js"];
const numero = (nom) => (/^app-0[1-9]/.exec(nom) || [])[0];

/**
 * Les lots et leurs fichiers, lus dans index.html : [{ nom, fichiers: ["js/…"] }], neuf, dans l'ordre.
 * Lève si le bloc n'est pas neuf lots consécutifs : un morceau glissé hors de sa place changerait l'ordre
 * d'exécution en développement, et la production ne serait plus ce qu'on a essayé. Lève aussi si un morceau de
 * `js/` n'y est pas lu, balise oubliée ou d'une autre forme (`defer`, `?v=`) : la production perdrait son code, et
 * tout le reste passerait.
 */
function lotsApp(racine = RACINE, html = fs.readFileSync(path.join(racine, "index.html"), "utf8")) {
  const debut = html.indexOf("<!-- BUILD:APP-START"), fin = html.indexOf("<!-- BUILD:APP-END -->");
  if (debut < 0 || fin < debut) throw new Error("Marqueurs BUILD:APP introuvables");
  const lots = [];
  for (const [, f] of html.slice(debut, fin).matchAll(/<script src="(js\/app-[^"]+)"><\/script>/g)) {
    const n = numero(path.posix.basename(f)), dernier = lots[lots.length - 1];
    if (dernier && dernier.n === n) dernier.fichiers.push(f);
    else lots.push({ n, fichiers: [f] });
  }
  const lus = lots.map((l) => l.n).join(" "), attendus = LOTS.map(numero).join(" ");
  if (lus !== attendus) throw new Error(`Bloc BUILD:APP : 9 lots attendus dans l'ordre (${attendus}), lu : ${lus || "rien"}`);
  const charges = lots.flatMap((l) => l.fichiers);
  const perdus = fs.readdirSync(path.join(racine, "js")).filter((f) => numero(f) && f.endsWith(".js") && !charges.includes("js/" + f));
  if (perdus.length) throw new Error("Bloc BUILD:APP : écrit dans js/, pas chargé : " + perdus.join(", "));
  return lots.map((l, i) => ({ nom: LOTS[i], fichiers: l.fichiers }));
}

/** Les fichiers d'un lot (`app-08-ui-modals-tour.js`), ou de tous : ["js/…"], dans l'ordre de chargement. */
function fichiersApp(nom, racine = RACINE) {
  const lots = lotsApp(racine);
  if (nom === undefined) return lots.flatMap((l) => l.fichiers);
  const lot = lots.find((l) => l.nom === nom);
  if (!lot) throw new Error("lot inconnu : " + nom);
  return lot.fichiers;
}

/** Le lot d'un fichier de `js/` : « app-08b-stories.js » → « app-08-ui-modals-tour.js ». Un fichier hors du bloc se rend lui-même. */
function lotDe(fichier) {
  const nom = path.posix.basename(fichier), n = numero(nom);
  return n ? LOTS.find((l) => numero(l) === n) : nom;
}

/**
 * Les morceaux d'un lot, collés tels quels. Lève si l'un d'eux ne finit pas par un retour à la ligne : son
 * dernier commentaire avalerait la première ligne du suivant, en production seulement.
 */
function coller(fichiers, lire) {
  return fichiers.map((f, i) => {
    const texte = lire(f);
    if (i < fichiers.length - 1 && !texte.endsWith("\n")) throw new Error(f + " : il manque le retour à la ligne final");
    return texte;
  }).join("");
}

/** Le texte d'un fichier du dépôt ; si le chemin nomme un lot de l'app, ses morceaux recollés. */
function lireSource(chemin, racine = RACINE) {
  const nom = path.posix.basename(chemin), lire = (f) => fs.readFileSync(path.join(racine, f), "utf8");
  return chemin === "js/" + nom && LOTS.includes(nom) ? coller(fichiersApp(nom, racine), lire) : lire(chemin);
}

module.exports = { LOTS, lotsApp, fichiersApp, coller, lotDe, lireSource };
