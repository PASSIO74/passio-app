// ══════════════════════════════════════════════════════════════════════════
// COMMENTAIRES — SAISIES ET ENVOIS SANS SCRIPT EN ATTRIBUT (action 09, #1563)
// ──────────────────────────────────────────────────────────────────────────
// `openComments`, `openCommentOptions`, `openCommentSheet` (app-04) et
// `replyToComment` (emoji-misc) ne portent plus d'`onclick`/`oninput`/
// `onkeydown`/`onkeypress` : des écouteurs fixes posés sur les nœuds neufs,
// l'identifiant voyageant par fermeture. On mesure des GESTES (clic, frappe,
// clavier) : une commande par geste, la bonne donnée, aucun doublon après
// réouverture. Le bouton 😊 partagé (`_cmtComposerToolsHtml`) est hors
// périmètre et reste tel quel. Données fictives, aucun réseau, aucun compte.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");
const { bootVisiteur } = require("./first-run-helper");

test.use({ serviceWorkers: "block" });

// Identifiant hostile : apostrophe, guillemet, chevrons. Il ne doit jamais
// atteindre le HTML comme script, et revenir intact à la commande.
const POST = "p_banc'\"<b>x</b>";
const CMT = "c_banc_saisie_1";

// Attributs `on…` restants sous un sélecteur, hors bouton 😊 partagé.
const restes = (sel) => {
  const vus = [];
  document.querySelectorAll(sel + ", " + sel + " *").forEach((n) => {
    if (n.classList && n.classList.contains("cmt-tool-btn") && n.closest(".comment-reply-input") === null) return;
    Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name)) vus.push(n.tagName + "." + a.name); });
  });
  return vus;
};

async function poserPost(page, avecCommentaire) {
  await page.evaluate(({ id, cid, avec }) => {
    const modele = state.seed.posts.find((p) => !p.isReel);
    const post = Object.assign({}, modele, { id: id, mood: "all", comments: [] });
    if (avec) post.comments.push({ id: cid, authorId: "u_fictif_banc", authorName: "Camille Fictive", authorEmoji: "✨", text: "Commentaire fictif", content: "Commentaire fictif", createdAt: Date.now() });
    state.seed.posts.unshift(post);
    window._cmtThreadLoadedAt = { [id]: Date.now() };
  }, { id: POST, cid: CMT, avec: !!avecCommentaire });
}

async function espionner(page, noms) {
  await page.evaluate((liste) => {
    window.__appels = [];
    liste.forEach((nom) => { window[nom] = function () { window.__appels.push([nom].concat(Array.from(arguments))); }; });
  }, noms);
}
const appels = (page) => page.evaluate(() => window.__appels);

test("① discussion : saisie, compteur, Ctrl/Cmd+Entrée et Publier, une commande par geste", async ({ page }) => {
  await bootOnboarded(page);
  await poserPost(page, false);
  await page.evaluate((id) => { openComments(id); openComments(id); }, POST);
  expect(await page.evaluate(restes, "#modalContent")).toEqual([]);
  const champ = page.locator("#newComment");
  const publier = page.locator("#modalContent .cmt-publier");
  await expect(publier).toBeDisabled();
  await champ.fill("x".repeat(360));
  // input relié : état d'envoi, compteur et redimensionnement suivent la frappe.
  await expect(publier).toBeEnabled();
  await expect(page.locator("#newCommentCompteur")).toHaveText("360 / 400");
  expect(await champ.evaluate((t) => t.style.height)).not.toBe("");
  await espionner(page, ["submitComment"]);
  await champ.press("Enter");
  expect(await appels(page)).toEqual([]);
  await champ.press("Control+Enter");
  expect(await appels(page)).toEqual([["submitComment", POST]]);
  await champ.press("Meta+Enter");
  await publier.click();
  expect(await appels(page)).toEqual([["submitComment", POST], ["submitComment", POST], ["submitComment", POST]]);
});

test("② visiteur : l'invitation part une fois vers l'inscription, avec l'identifiant d'origine", async ({ page }) => {
  await bootVisiteur(page, { sansBienvenue: true });
  await poserPost(page, false);
  await page.evaluate((id) => {
    window.__appels = [];
    PassioFirstRun.allerInscription = function () { window.__appels.push(Array.from(arguments)); };
    openComments(id);
  }, POST);
  expect(await page.evaluate(restes, "#modalContent")).toEqual([]);
  await page.getByRole("button", { name: "Créer un compte pour répondre", exact: true }).click();
  expect(await appels(page)).toEqual([["commenter", POST]]);
});

test("③ options d'un commentaire : rangées et Annuler reliés, action de la liste fermée", async ({ page }) => {
  await bootOnboarded(page);
  await poserPost(page, true);
  await page.evaluate(({ id, cid }) => { openComments(id); openCommentOptions(id, cid, 0, null); }, { id: POST, cid: CMT });
  expect(await page.evaluate(restes, "#cmtSheet")).toEqual([]);
  await espionner(page, ["_cmtAct"]);
  await page.locator("#cmtSheet .cmt-sheet-row", { hasText: "Copier le texte" }).click();
  await page.locator("#cmtSheet .cmt-sheet-row", { hasText: "Signaler" }).click();
  expect(await appels(page)).toEqual([["_cmtAct", "copy"], ["_cmtAct", "report"]]);
  await page.locator("#cmtSheet .cmt-sheet-row.cancel").click();
  await expect(page.locator("#cmtSheet")).toHaveCount(0);
  expect(await appels(page)).toHaveLength(2);
});

test("④ feuille de commentaires : Entrée du champ simple et Envoyer, une commande par geste", async ({ page }) => {
  await bootOnboarded(page);
  await poserPost(page, false);
  await page.evaluate((id) => { openCommentSheet(id, "Titre fictif"); openCommentSheet(id, "Titre fictif"); }, POST);
  expect(await page.evaluate(restes, "#modalContent")).toEqual([]);
  await espionner(page, ["submitCommentSheet"]);
  const champ = page.locator("#cmtThreadInput");
  await champ.fill("Bonjour fictif");
  await champ.press("Enter");
  await page.locator("#modalContent button", { hasText: "Envoyer" }).click();
  expect(await appels(page)).toEqual([["submitCommentSheet", POST], ["submitCommentSheet", POST]]);
});

test("⑤ réponse : ancrée au commentaire cliqué, Entrée et ✓ envoient une fois, outils emoji/GIF ouverts", async ({ page }) => {
  await bootOnboarded(page);
  await poserPost(page, true);
  await page.evaluate((id) => openComments(id), POST);
  const commentaire = page.locator('#commentsBox .comment[data-commentid="' + CMT + '"]');
  await expect(commentaire).toHaveCount(1);
  await page.evaluate(({ id, cid }) => {
    const cible = document.querySelector('#commentsBox .comment[data-commentid="' + cid + '"] .comment-body') || document.querySelector('#commentsBox .comment[data-commentid="' + cid + '"]');
    replyToComment(id, cid, "Camille Fictive", { target: cible, stopPropagation() {}, preventDefault() {} });
  }, { id: POST, cid: CMT });
  const zone = commentaire.locator(".comment-reply-input");
  await expect(zone).toHaveCount(1);
  expect(await page.evaluate(restes, "#commentsBox .comment-reply-input")).toEqual([]);
  await espionner(page, ["_submitReply"]);
  const champ = zone.locator(".reply-field");
  await champ.fill("Réponse fictive");
  await champ.press("Enter");
  await zone.getByRole("button", { name: "Envoyer la réponse" }).click();
  expect(await appels(page)).toEqual([["_submitReply", POST + "|" + CMT], ["_submitReply", POST + "|" + CMT]]);
  await zone.getByRole("button", { name: "Ajouter un emoji ou un GIF" }).click();
  await expect(page.locator("#cmt-emoji-composer")).toHaveCount(1);
});
