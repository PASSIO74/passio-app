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

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", (route) => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
});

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

test("③ mentions, mots-dièses et nouvel envoi restent actifs au clavier et après un nouveau rendu", async ({ page }) => {
  await bootOnboarded(page);
  const fil = "fil'\"<&";
  const commentaire = "commentaire'\"<&";
  const reponse = "réponse'\"<&";
  const nom = "Nora d'Arc & \"Jo\"";
  await page.evaluate(({ fil, commentaire, reponse, nom, auteur }) => {
    const meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "script-src-attr 'none'";
    document.head.append(meta);
    state.seed.users = [{ id: auteur, name: nom, profileEmoji: "✨", avatar: "#555555" }];
    window.__cmtNamesCache = null;
    window._repliesExpanded = { [commentaire]: true };
    const hote = document.createElement("div");
    hote.id = "discussionFictive";
    document.body.appendChild(hote);
    const appels = window.__gestes = [];
    hote.addEventListener("click", () => appels.push(["parent"]));
    window.closeModal = () => appels.push(["fermer"]);
    window.openUserProfile = (id, source) => appels.push(["profil", id, source]);
    window._openHashtag = (tag, e) => { e.stopPropagation(); appels.push(["mot", tag]); return false; };
    window._retryComment = (id, cible) => { appels.push(["réessayer", id, cible]); return false; };
    window.__rendreDiscussion = () => {
      _setThreadHtml(hote, _renderCommentsList([{
        id: commentaire, authorId: auteur, authorName: nom, text: "Bonjour @" + nom + " #Été_2",
        createdAt: Date.now(), _failed: true,
        replies: [{ id: reponse, authorId: auteur, text: "@" + nom + " #Vélo", createdAt: Date.now(), _failed: true }],
      }], fil));
      _lierGestesCommentaires(hote);
    };
    window.__rendreDiscussion();
  }, { fil, commentaire, reponse, nom, auteur: AUTEUR });

  const hote = page.locator("#discussionFictive");
  const appels = () => page.evaluate(() => window.__gestes.splice(0));
  const profil = [["fermer"], ["profil", AUTEUR, "seed"]];
  const gestes = [
    [".comment-text .cmt-mention", profil],
    [".comment-text .cmt-hashtag", [["mot", "Été_2"]]],
    [".comment-meta .cmt-status.failed", [["réessayer", fil, commentaire]]],
    [".comment-reply .cmt-mention", profil],
    [".comment-reply .cmt-hashtag", [["mot", "Vélo"]]],
    [".comment-reply .cmt-status.failed", [["réessayer", fil, reponse]]],
  ];
  for (const [selecteur, attendu] of gestes) {
    const cible = hote.locator(selecteur);
    await expect(cible).toHaveAttribute("role", "button");
    await expect(cible).toHaveAttribute("tabindex", "0");
    const annule = await cible.evaluate((el) => !el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(annule).toBe(true);
    expect(await appels()).toEqual(attendu);
  }
  await page.evaluate(() => window.__rendreDiscussion());
  expect(await hote.evaluate((r) => [...r.querySelectorAll("*")].flatMap((el) => el.getAttributeNames().filter((a) => /^on/i.test(a))))).toEqual([]);
  for (const [i, [selecteur, attendu]] of gestes.entries()) {
    await hote.locator(selecteur).press(i % 2 ? "Enter" : "Space");
    expect(await appels()).toEqual(attendu);
  }
});
