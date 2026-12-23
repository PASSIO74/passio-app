// « OÙ TOUCHER ? » — `reperer`, LA FONCTION DU ROBOT VISITEUR QUI CHOISIT SES CIBLES (2026-12-23).
//
// Le robot (scripts/robot-visiteur.mjs) regarde une page qui affiche le contenu
// des membres. Une photo sans légende rend un texte de hauteur nulle ; un texte
// qui commence par une mention ouvre un profil au lieu de la fiche ; un écran de
// lancement couvre le fil après un rechargement. Toucher au mauvais endroit,
// c'est faire rougir le pilotage pour un contenu, pas pour une panne.
// `reperer` ne rend donc qu'un POINT VÉRIFIÉ : un point où `elementFromPoint`
// atteint la cible elle-même — ni un enfant qui a son propre geste, ni ce qui la
// recouvre.
//
// ⚠️ UN BALISAGE FABRIQUÉ, ET C'EST VOULU. Ce qui est éprouvé ici est une fonction
// du ROBOT, pas l'application : elle s'exécute dans une page et décide d'après
// la géométrie RÉELLE du rendu (`elementFromPoint`, `getBoundingClientRect`),
// qu'aucun banc Node ne sait produire. Chaque branche a son balisage, écrit pour
// elle : c'est le seul moyen de les éprouver une à une, de façon déterministe.
// L'application réelle, elle, est éprouvée par tests/e2e/robot-visiteur.spec.js
// (24 cas, dont ⑱ : les contenus pièges d'un membre, dans le vrai fil). D'où
// l'inscription de cette suite dans `scripts/audit-tests-creux.js`, avec cette raison.
const { test, expect } = require("@playwright/test");

const robot = () => import("../../scripts/robot-visiteur.mjs");

test("« où toucher ? » : un point n'est bon que si le toucher atteint la cible elle-même — ni un enfant qui a son geste, ni ce qui recouvre, ni une cible sans hauteur ; un identifiant douteux n'est jamais un sélecteur", async ({ page }) => {
  const { reperer } = await robot();
  const MOTIF = "^[A-Za-z0-9_-]{1,80}$";
  const style = "<style>body{margin:0;font:16px/1.4 sans-serif}.post{display:block;margin:0 0 12px}.post-body{display:block;width:360px}.avatar{display:inline-block;width:40px;height:40px}[data-action=like]{display:inline-block;width:40px;height:24px}.event-card{display:block;width:360px;height:120px;margin-bottom:12px}</style>";
  const post = (id, corps, { exemple = false, nom = "Auteur " + id } = {}) => `<article class="post" data-postid="${id}"><span class="avatar"></span><span class="post-author-name">${nom}</span>${exemple ? '<span class="fr-demo-tag">Exemple</span>' : ""}${corps}<span data-action="like"></span></article>`;
  const fil = (posts) => page.setContent(`${style}<div id="feedList">${posts.join("")}</div>`);
  const lire = (quoi = "fil") => page.evaluate(reperer, { quoi, motif: MOTIF });

  // ① Un texte simple, avec son geste : le milieu est bon. Les vraies publications passent avant les exemples.
  await fil([post("exemple-1", '<div class="post-body" onclick="0" style="height:60px">exemple</div>', { exemple: true }), post("vraie-1", '<div class="post-body" onclick="0" style="height:60px">texte</div>')]);
  let c = await lire();
  expect(c.publication).toEqual({ id: "vraie-1", x: 180, y: 30 });
  expect(c.aimer).toBe("vraie-1");
  expect(c.auteurs).toEqual(["vraie-1", "exemple-1"]);
  expect([c.vues, c.obstacle]).toEqual([2, ""]);

  // ② Sans hauteur (une photo sans légende), ou trop étroit : rien à toucher — on passe à la suivante.
  await fil([post("photo", '<div class="post-body" onclick="0"></div>'), post("etroit", '<div class="post-body" onclick="0" style="width:20px;height:60px"></div>'), post("suivante", '<div class="post-body" onclick="0" style="height:60px">texte</div>')]);
  expect((await lire()).publication.id).toBe("suivante");

  // ③ Un enfant qui a SON geste (une mention, un bouton, un lien) couvre le milieu : le point retenu est à côté.
  await fil([post("mention", '<div class="post-body" onclick="0" style="height:60px;position:relative"><span role="button" onclick="0" style="position:absolute;left:0;top:0;width:300px;height:60px">@Quelqu\'un</span></div>')]);
  c = await lire();
  expect(c.publication.id).toBe("mention");
  expect(c.publication.x).toBeGreaterThan(300);
  // … et s'il couvre TOUT, la publication n'a aucun point libre.
  await fil([post("mur", '<div class="post-body" onclick="0" style="height:60px;position:relative"><a href="#x" style="position:absolute;inset:0">@Mur</a></div>')]);
  expect((await lire()).publication).toBe(null);

  // ④ Un geste porté par un PARENT (ou par aucun élément : un écouteur délégué) n'est pas celui d'un enfant.
  await fil([`<div onclick="0">${post("parent", '<div class="post-body" style="height:60px">texte</div>')}</div>`]);
  expect((await lire()).publication.id).toBe("parent");
  await fil([post("delegue", '<div class="post-body" style="height:60px">texte</div>')]);
  expect((await lire()).publication.id).toBe("delegue");

  // ⑤ Recouverte : aucun point libre, et ce qui recouvre est NOMMÉ — balise, identifiant, première classe, rien d'autre.
  await fil([post("dessous", '<div class="post-body" onclick="0" style="height:60px">texte</div>'), '<div id="voile:«x»" class="c1 c2" style="position:fixed;inset:0;z-index:9"></div>']);
  c = await lire();
  expect(c.publication).toBe(null);
  expect(c.vues).toBe(1);
  expect(c.obstacle).toBe("div#voilex.c1");
  // Les auteurs et « J'aime » se jugent à leur taille : c'est le toucher, plus tard, qui attend que le voile parte.
  expect([c.auteurs, c.aimer]).toEqual([["dessous"], "dessous"]);

  // ⑥ Un identifiant qui n'a pas la forme simple n'entre dans aucun sélecteur ; trois auteurs au plus, de noms distincts.
  const simple = (id, nom) => post(id, '<div class="post-body" onclick="0" style="height:40px">t</div>', { nom });
  await fil([simple('a&quot;] , body , [x=&quot;', "Hostile"), simple("p1", "Ana"), simple("p2", "Ana"), simple("p3", "Bo"), simple("p4", "Cy"), simple("p5", "Di"), simple("x".repeat(81), "Long")]);
  c = await lire();
  expect(c.vues).toBe(5);
  expect(c.publication.id).toBe("p1");
  expect(c.auteurs).toEqual(["p1", "p3", "p4"]);

  // ⑦ Les activités : la carte elle-même, pas le bouton qu'elle porte ; sans carte, rien — et le nombre de cartes vues.
  await page.setContent(`${style}<div id="screen-irl"><div class="event-card" data-evid="ev 1" onclick="0"></div><div class="event-card" role="button" data-evid="ev-2" onclick="0" style="position:relative"><button style="position:absolute;left:120px;top:40px;width:120px;height:40px">Rejoindre</button></div></div>`);
  c = await lire("activites");
  expect(c.cartes).toBe(1);
  expect(c.activite.id).toBe("ev-2");
  expect(c.activite.x < 120 || c.activite.x > 240 || c.activite.y < 40 || c.activite.y > 80).toBe(true);
  await page.setContent(`${style}<div id="screen-irl"><p>Aucune activité.</p></div>`);
  expect(await lire("activites")).toEqual({ activite: null, cartes: 0, obstacle: "" });
});
