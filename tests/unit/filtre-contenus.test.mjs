// Filtre des contenus (2026-12-20) — règle 1.2 de l'App Store : un réseau social FILTRE, il ne
// se contente pas de laisser signaler. Le bloc est lu dans js/app-02-state-utils.js tel qu'il
// est servi, puis exécuté seul.
//   ① une injure de la liste est refusée, avec ou sans accent, majuscule ou pluriel ;
//   ② un mot qui la CONTIENT ne l'est pas (mots entiers seulement) ;
//   ③ le masquage conserve la longueur (les mentions d'une publication se repèrent par position)
//      et ne touche que le mot visé ;
//   ④ les huit points d'écriture (publier, commenter, répondre, modifier) appellent le filtre, et les deux afficheurs masquent.
// Mutations éprouvées : retirer la borne de mot (② rougit), remplacer la puce par « *** » (③),
// retirer un appel (④).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { lireSource } from "../../scripts/lib/sources-app.cjs";

const app02 = lireSource("js/app-02-state-utils.js");
const debut = app02.indexOf("var FILTRE_CONTENUS_MOTS");
const fin = app02.indexOf("var MESSAGE_CONTENU_INTERDIT");
assert.ok(debut > 0 && fin > debut, "le bloc du filtre est introuvable dans app-02");
const bac = {};
vm.createContext(bac);
vm.runInContext(app02.slice(debut, fin), bac);
const { contientInterdit, masquerInterdits } = bac;

test("① une injure de la liste est refusée, quelle que soit sa graphie", () => {
  for (const t of ["espèce de salope", "SALOPE", "Sale connasse !", "des salopes", "pédé", "Enculé", "nique ta mère", "sale  arabe", "you slut"]) {
    assert.equal(contientInterdit(t), true, t);
  }
});

test("② un texte ordinaire, ou un mot qui en contient un autre, passe", () => {
  for (const t of ["", "Belle sortie course à pied ce matin", "une dispute, il députe, Scunthorpe", "réputé", "la tigresse",
    "merde, putain de côte", "computer", "salopette", "pédestre", "arabe littéraire", "le noir et blanc en photo"]) {
    assert.equal(contientInterdit(t), false, t);
  }
});

test("③ le masquage conserve la longueur et ne touche que le mot visé", () => {
  const t = "Bravo @Léa, quelle salope ! Vraiment.";
  const m = masquerInterdits(t);
  assert.equal(m.length, t.length);
  assert.equal(m, "Bravo @Léa, quelle •••••• ! Vraiment.");
  assert.equal(masquerInterdits("nique ta mère"), "••••• •• ••••");
  assert.equal(masquerInterdits("Belle sortie"), "Belle sortie");
  assert.equal(masquerInterdits(null), "");
});

test("④ les points de publication refusent, les afficheurs masquent", () => {
  const app04 = fs.readFileSync("js/app-04-comments-shop.js", "utf8");
  const app06 = fs.readFileSync("js/app-06-reels-partage.js", "utf8");
  const corps = (src, nom) => { const i = src.indexOf("function " + nom + "("); assert.ok(i >= 0, nom); return src.slice(i, i + 2600); };
  assert.match(corps(app06, "publishPost"), /contientInterdit\(text\)/);
  assert.match(corps(app04, "submitComment"), /contientInterdit\(text\)/);
  assert.match(corps(app04, "submitCommentSheet"), /contientInterdit\(inp\.value\)/);
  assert.match(corps(app04, "enregistrerTextePublication"), /contientInterdit\(texte\)/);
  assert.match(corps(app04, "editCommentEntry"), /contientInterdit\(v\)/);
  assert.match(corps(fs.readFileSync("js/emoji-misc.js", "utf8"), "_submitReply"), /contientInterdit\(text\)/);
  assert.match(corps(lireSource("js/app-07-ia-explore-irl.js"), "addEventComment"), /contientInterdit\(text\)/);
  assert.match(fs.readFileSync("js/app-05-config-profil.js", "utf8"), /reelCommentInput[\s\S]{0,400}contientInterdit\(text\)/);
  const app07 = lireSource("js/app-07-ia-explore-irl.js"), app08 = lireSource("js/app-08-ui-modals-tour.js");
  assert.match(app07, /contientInterdit\(title\)\) erreur\("evTitle"/);
  assert.match(app07, /contientInterdit\(desc\)\) erreur\("evDesc"/);
  assert.match(app06, /editBio[\s\S]{0,120}contientInterdit\(bio\)/);
  assert.match(corps(app06, "savePassionProfile"), /contientInterdit\(/);
  assert.match(corps(app08, "publishStoryFromComposer"), /contientInterdit\(text\)/);
  assert.match(app08, /storyContent[\s\S]{0,400}masquerInterdits\(s\.text/);
  assert.match(corps(app02, "bioEnParagraphesHtml"), /masquerInterdits\(/);
  assert.match(corps(app02, "corpsPublicationHTML"), /masquerInterdits\(/);
  assert.match(corps(app04, "_commentBodyHtml"), /masquerInterdits\(/);
});
