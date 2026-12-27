// ═════════════════════════════════════════════════
// AUDIT DE SÉCURITÉ — ACTION 09 : LA DISCUSSION SANS GESTIONNAIRE DANS LE HTML
//
// `_renderCommentsList`, `_reponseLigneHtml`, `_apercuReponsesHtml` et
// `_commentairesSuiteHtml` (app-04) n'émettent plus d'attribut `on*` : une
// action d'une liste fermée (`data-cmt-geste`) et des données inertes, liées
// après le rendu par `_lierGestesCommentaires`. On vérifie l'absence
// d'attribut, les arguments transmis (identifiant hostile compris), l'arrêt de
// la propagation, le `return false`, l'absence de doublon et le clavier.
// Stub local (bootOnboarded), données fictives : aucune écriture en production.
// ═════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const AUTEUR = "u_fictif'\"<b>";

test("① discussion : tri, options, répondre, profil et réponses passent par des écouteurs liés une fois", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate((auteur) => {
    const appels = [];
    const vrais = {};
    const espion = (nom, rendu) => { vrais[nom] = window[nom]; window[nom] = function () { appels.push([nom].concat([].slice.call(arguments, 0, 4).map((a) => (a && a.type) ? "event" : a))); return rendu; }; };
    window._cmtSort = {};
    window._repliesExpanded = {};
    const comments = [
      { id: "c_1", authorId: auteur, authorName: "Fictif", text: "Un", createdAt: Date.now(),
        replies: [{ id: "r_1", authorId: auteur, text: "Réponse", createdAt: Date.now() }] },
      { id: "c_2", authorId: "u_autre", authorName: "Autre", text: "Deux", createdAt: Date.now() - 1000 },
    ];
    const hote = document.createElement("div");
    let parent = 0;
    hote.addEventListener("click", () => { parent++; });
    document.body.appendChild(hote);
    _setThreadHtml(hote, _renderCommentsList(comments, "p_fictif"));
    _lierGestesCommentaires(hote); // seconde liaison : sans effet
    const attributs = Array.from(hote.querySelectorAll("*")).filter((el) => Array.from(el.attributes).some((a) => /^on/i.test(a.name))).length;

    espion("_setCmtSort", false);
    espion("openCommentOptions", false);
    espion("replyToComment", false);
    espion("closeModal");
    espion("openUserProfile");
    const evTri = new MouseEvent("click", { bubbles: true, cancelable: true });
    hote.querySelector('.cmt-sort[data-cmt-mode="top"]').dispatchEvent(evTri);
    hote.querySelector('.comment[data-commentid="c_1"] .comment-menu-btn').click();
    hote.querySelector('.comment[data-commentid="c_1"] .comment-action').click();
    const parentAvantProfil = parent;
    hote.querySelector('.comment[data-commentid="c_1"] .comment-author').click();
    hote.querySelector('.comment[data-commentid="c_1"] .comment-reply-author').click();
    const parentApresProfil = parent;
    const lien = hote.querySelector('.comment[data-commentid="c_1"] .comment-reply-count');
    lien.click();
    const bloc = hote.querySelector("#replies-c_1");
    const ouvert = bloc.style.display;
    Object.keys(vrais).forEach((n) => { window[n] = vrais[n]; });
    return {
      attributs, appels, triAnnule: evTri.defaultPrevented,
      profilsSansPropagation: parentApresProfil === parentAvantProfil,
      ouvert, libelle: lien.textContent,
      tabulable: hote.querySelector(".comment-author").getAttribute("tabindex"),
      role: lien.getAttribute("role"),
    };
  }, AUTEUR);

  expect(r.attributs, "aucun attribut on* dans la discussion").toBe(0);
  expect(r.appels).toEqual([
    ["_setCmtSort", "p_fictif", "top"],
    ["openCommentOptions", "p_fictif", "c_1", 0, "event"],
    ["replyToComment", "p_fictif", "c_1", "Fictif", "event"],
    ["closeModal"],
    ["openUserProfile", AUTEUR, "seed"],
    ["closeModal"],
    ["openUserProfile", AUTEUR, "seed"],
  ]);
  expect(r.triAnnule, "le return false annule toujours l'action par défaut").toBe(true);
  expect(r.profilsSansPropagation, "le profil arrête la propagation").toBe(true);
  expect(r.ouvert).toBe("block");
  expect(r.libelle).toBe("▲ Masquer les réponses");
  expect(r.tabulable).toBe("0");
  expect(r.role).toBe("button");
});

test("② aperçu de carte et suite serveur : dépliage au clavier, chargement des précédents", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => {
    window._repliesExpanded = {};
    const c = { id: "c_ap", authorId: "u_fictif", authorName: "Fictif", text: "Un", createdAt: Date.now(),
      replies: [{ id: "r_ap", authorId: "u_fictif", text: "Réponse", createdAt: Date.now() }] };
    state.supabasePosts = [{ id: "p_suite", type: "text", authorId: "u_fictif", text: "x", createdAt: Date.now(),
      passion: "musique", comments: [c], _commentsSuite: "curseur", commentsTotal: 5 }];
    const parts = _apercuReponsesHtml("p_suite", c, ["me"]);
    const hote = document.createElement("div");
    hote.id = "hoteApercu";
    hote.innerHTML = '<div class="comment" data-commentid="c_ap"><div class="comment-actions">' + parts.lien + "</div>" + parts.bloc + "</div>"
      + _commentairesSuiteHtml("p_suite") + _commentairesSuiteHtml("p_suite", { ecouteur: true });
    document.body.appendChild(hote);
    _lierGestesCommentaires(hote);
    const attributs = Array.from(hote.querySelectorAll("*")).filter((el) => Array.from(el.attributes).some((a) => /^on/i.test(a.name))).length;
    const suites = [];
    const vrai = window._chargerCommentairesPrecedents;
    window._chargerCommentairesPrecedents = (id) => { suites.push(id); };
    hote.querySelectorAll("[data-cmtsuite]").forEach((b) => b.click());
    window._chargerCommentairesPrecedents = vrai;
    return { attributs, suites, boutons: hote.querySelectorAll("[data-cmtsuite]").length };
  });
  expect(r.attributs, "aucun attribut on* dans l'aperçu ni la suite").toBe(0);
  expect(r.boutons).toBe(2);
  expect(r.suites, "seul le bouton sans option ecouteur est lié ici").toEqual(["p_suite"]);

  // Le lien « Voir la réponse » déplie sur place.
  await page.locator('#hoteApercu [data-apercu-lien="c_ap"]').click();
  await expect(page.locator('#hoteApercu [data-apercu-reps="c_ap"]')).toBeVisible();
  await expect(page.locator('#hoteApercu [data-apercu-lien="c_ap"]')).toHaveAttribute("aria-expanded", "true");

  // Clavier : l'avatar d'une réponse reste tabulable et Entrée ouvre le profil.
  await page.evaluate(() => { window.__profil = null; window.__vraiProfil = window.openUserProfile; window.openUserProfile = (id, src) => { window.__profil = [id, src]; }; });
  await page.locator("#hoteApercu .comment-reply .avatar").focus();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => { window.openUserProfile = window.__vraiProfil; return window.__profil; })).toEqual(["u_fictif", "seed"]);
});
