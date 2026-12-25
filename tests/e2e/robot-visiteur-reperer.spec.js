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
// (26 cas, dont ⑱ : les contenus pièges d'un membre, dans le vrai fil). D'où
// l'inscription de cette suite dans `scripts/audit-tests-creux.js`, avec cette raison.
const { test, expect } = require("@playwright/test");

const robot = () => import("../../scripts/robot-visiteur.mjs");

test("« où toucher ? » : un point n'est bon que si le toucher atteint la cible elle-même ET que le geste le plus proche est le sien — ni celui d'un enfant, ni celui d'un parent (une carte citée), ni ce qui recouvre, ni une cible sans hauteur ; un identifiant douteux n'est jamais un sélecteur", async ({ page }) => {
  const { reperer } = await robot();
  const MOTIF = "^[A-Za-z0-9_-]{1,80}$";
  const style = "<style>body{margin:0;font:16px/1.4 sans-serif}.post{display:block;margin:0 0 12px}.post-body{display:block;width:360px}.avatar{display:inline-block;width:40px;height:40px}[data-cmtcount]{display:inline-block;width:40px;height:24px}.event-card{display:block;width:360px;height:120px;margin-bottom:12px}</style>";
  const post = (id, corps, { exemple = false, nom = "Auteur " + id, page: pageId = "" } = {}) => `<article class="post" data-postid="${id}"${pageId ? ` data-page="${pageId}"` : ""}><div class="post-header"><span class="avatar"></span><span class="post-author-name">${nom}</span>${exemple ? '<span class="fr-demo-tag">Exemple</span>' : ""}</div>${corps}<span data-cmtcount></span></article>`;
  const fil = (posts) => page.setContent(`${style}<div id="feedList">${posts.join("")}</div>`);
  const lire = (quoi = "fil") => page.evaluate(reperer, { quoi, motif: MOTIF });

  // ① Un texte simple, avec son geste : le milieu est bon. Les vraies publications passent avant les exemples.
  await fil([post("exemple-1", '<div class="post-body" onclick="0" style="height:60px">exemple</div>', { exemple: true }), post("vraie-1", '<div class="post-body" onclick="0" style="height:60px">texte</div>')]);
  let c = await lire();
  expect(c.publication).toEqual({ id: "vraie-1", x: 180, y: 30 });
  expect(c.repondre).toBe("vraie-1");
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

  // ④ Le geste doit être celui de la cible ELLE-MÊME. Un texte sans geste, dans un parent qui en a un, ouvre ce
  // que le PARENT ouvre — pas la fiche : il n'est pas retenu. Sans aucun geste non plus (rien ne dit ce qui s'ouvre).
  await fil([`<div onclick="0">${post("parent", '<div class="post-body" style="height:60px">texte</div>')}</div>`, post("suivante", '<div class="post-body" onclick="0" style="height:60px">texte</div>')]);
  expect((await lire()).publication.id).toBe("suivante");
  await fil([post("sans-geste", '<div class="post-body" style="height:60px">texte</div>')]);
  expect((await lire()).publication).toBe(null);
  await fil([post("avec-ecouteur", '<div class="post-body" data-carte-clic="publication" data-clavier="1" style="height:60px">texte</div>')]);
  expect((await lire()).publication.id).toBe("avec-ecouteur");

  // ④bis Un REPARTAGE : la carte n'a pas de texte à elle, seulement la carte de l'original (`.post-citee`), dont
  // le toucher ouvre l'original — une bobine s'ouvre dans son lecteur, jamais dans la fiche. Le texte CITÉ n'est
  // pas une cible, même s'il portait un jour son propre geste ; l'avatar et le nom sont ceux de l'en-tête.
  const citee = (corps) => `<div class="post-citee" data-citee="orig" data-bobine="1" onclick="0"><button type="button" class="post-citee-entete"><span class="avatar"></span><strong class="post-citee-auteur">Autre</strong></button>${corps}</div>`;
  await fil([post("repartage", citee('<div class="post-body" style="height:60px">légende de la bobine</div>'), { nom: "Reparteur a partagé" }), post("apres", '<div class="post-body" onclick="0" style="height:60px">texte</div>')]);
  c = await lire();
  expect(c.publication.id).toBe("apres");
  expect(c.auteurs).toEqual(["repartage", "apres"]);
  await fil([post("repartage2", citee('<div class="post-body" onclick="0" style="height:60px">légende</div>'))]);
  expect((await lire()).publication).toBe(null);
  // Une publication qui a son texte ET cite : c'est SON texte qui est retenu, où qu'il soit dans la carte.
  await fil([post("mixte", citee('<div class="post-body" onclick="0" style="height:200px">cité</div>') + '<div class="post-body" onclick="0" style="height:40px">le sien</div>')]);
  c = await lire();
  expect(c.publication).toEqual({ id: "mixte", x: 180, y: 20 });

  // ⑤ Recouverte : aucun point libre, et ce qui recouvre est NOMMÉ — balise, identifiant, première classe, rien d'autre.
  await fil([post("dessous", '<div class="post-body" onclick="0" style="height:60px">texte</div>'), '<div id="voile:«x»" class="c1 c2" style="position:fixed;inset:0;z-index:9"></div>']);
  c = await lire();
  expect(c.publication).toBe(null);
  expect(c.vues).toBe(1);
  expect(c.obstacle).toBe("div#voilex.c1");
  // Les auteurs et « Répondre » se jugent à leur taille : c'est le toucher, plus tard, qui attend que le voile parte.
  expect([c.auteurs, c.repondre]).toEqual([["dessous"], "dessous"]);

  // ⑥ Un identifiant qui n'a pas la forme simple n'entre dans aucun sélecteur ; trois auteurs au plus, de noms distincts.
  const simple = (id, nom, plus = {}) => post(id, '<div class="post-body" onclick="0" style="height:40px">t</div>', { nom, ...plus });
  await fil([simple('a&quot;] , body , [x=&quot;', "Hostile"), simple("p1", "Ana"), simple("p2", "Ana"), simple("p3", "Bo"), simple("p4", "Cy"), simple("p5", "Di"), simple("x".repeat(81), "Long")]);
  c = await lire();
  expect(c.vues).toBe(5);
  expect(c.publication.id).toBe("p1");
  expect(c.auteurs).toEqual(["p1", "p3", "p4"]);

  // ⑥bis La publication d'une PAGE (`data-page`) : son avatar ouvre la Page, pas un profil — ce n'est pas un auteur
  // à ouvrir. Elle reste une publication qu'on touche et qu'on aime.
  await fil([simple("page-1", "Atelier", { page: "pg1" }), simple("page-2", "Club", { page: "pg2" }), simple("perso", "Ana")]);
  c = await lire();
  expect(c.auteurs).toEqual(["perso"]);
  expect([c.publication.id, c.repondre]).toEqual(["page-1", "page-1"]);

  // ⑦ Les activités : la carte elle-même, pas le bouton qu'elle porte ; sans carte, rien — et le nombre de cartes vues.
  await page.setContent(`${style}<div id="screen-irl"><div class="event-card" data-evid="ev 1" onclick="0"></div><div class="event-card" role="button" data-evid="ev-2" onclick="0" style="position:relative"><button style="position:absolute;left:120px;top:40px;width:120px;height:40px">Rejoindre</button></div></div>`);
  c = await lire("activites");
  expect(c.cartes).toBe(1);
  expect(c.activite.id).toBe("ev-2");
  expect(c.activite.x < 120 || c.activite.x > 240 || c.activite.y < 40 || c.activite.y > 80).toBe(true);
  // Sur une carte courte, le centre tombe entre les boutons. Comme dans
  // ui-v4a2-cartes.js, toute leur rangée intercepte le clic par écouteur.
  await page.setContent(`${style}<div id="screen-irl"><div class="event-card" role="button" data-evid="courte" style="position:relative">
    <div class="v4a2-actions" style="position:absolute;inset:35% 0"><button>Détails</button></div>
  </div></div>`);
  await page.evaluate(() => {
    document.querySelector(".v4a2-actions").addEventListener("click", e => e.stopPropagation());
    document.querySelector(".event-card").addEventListener("click", () => document.body.dataset.fiche = "ouverte");
  });
  c = await lire("activites");
  expect(c.activite.id).toBe("courte");
  await page.locator(".event-card").click({ position: { x: c.activite.x, y: c.activite.y } });
  expect(await page.locator("body").getAttribute("data-fiche")).toBe("ouverte");
  await page.setContent(`${style}<div id="screen-irl"><p>Aucune activité.</p></div>`);
  expect(await lire("activites")).toEqual({ activite: null, cartes: 0, obstacle: "" });
});
