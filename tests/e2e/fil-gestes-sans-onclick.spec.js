// ══════════════════════════════════════════════════════════════════════════
// FIL — GESTES LIÉS EN JS, PLUS D'`onclick` (action 09 de l'audit de sécurité)
// ──────────────────────────────────────────────────────────────────────────
// `poserSeparateurExemples`, `renderFeedExplorationFallback` et `montrerHint`
// (app-02g) ne portent plus de gestionnaire intégré au HTML : chaque bouton porte
// une clé `data-fil-geste` d'une liste FERMÉE (`_GESTES_FIL`), liée à la
// création par `_lierGestesFil`. Cette suite prouve sur deux cas représentatifs :
//   ① le séparateur en panne : aucun attribut exécutable, « Réessayer » reçoit
//      bien SON bouton (l'ancien `this`), une seconde liaison ne double pas le
//      geste, une clé inconnue ne fait rien ;
//   ② l'aide « Compris » : aucun attribut exécutable, l'aide se ferme au CLAVIER
//      comme avant (`fermerHint(true)`, l'état « compris » conservé).
// Données fictives uniquement ; aucun réseau (isolation de `bootOnboarded`).
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("① séparateur en panne : « Réessayer » sans onclick reçoit son bouton, sans doublon", async ({ page }) => {
  await bootOnboarded(page);
  await page.waitForFunction(() => !!document.querySelector("#feedList > .post[data-postid]"), null, { timeout: 20000 });

  // Tout se joue dans UN évaluateur synchrone : aucun rendu du fil ne peut
  // repeindre le séparateur entre la pose et le clic.
  const vu = await page.evaluate(() => {
    const list = document.getElementById("feedList");
    const carte = list.querySelector(":scope > .post[data-postid]");
    const origPanne = window.filCommunauteInjoignable;
    const origReessayer = window.reessayerFilCommunaute;
    const appels = [];
    // La note de premier fil, si elle est là, suspend le genre « panne » : on
    // la retire le temps de la mesure, puis on la remet à sa place.
    const note = document.getElementById("feedRecherchePassions");
    const noteParent = note && note.parentNode, noteSuivant = note && note.nextSibling;
    if (note) note.remove();
    try {
      window.filCommunauteInjoignable = () => true;
      window.reessayerFilCommunaute = (b) => { appels.push(b); };
      const ancien = list.querySelector(":scope > .feed-exemples-sep");
      if (ancien) ancien.remove();
      poserSeparateurExemples(list, { id: carte.getAttribute("data-postid"), reels: 0 });
      const sep = list.querySelector(":scope > .feed-exemples-sep");
      const btn = sep && sep.querySelector('button[data-fil-geste="reessayer"]');
      const inline = sep ? sep.querySelectorAll("[onclick]").length : -1;
      _lierGestesFil(sep); // seconde liaison : ne doit pas doubler le geste
      if (btn) btn.click();
      // Une clé hors liste ne déclenche rien et ne lève pas.
      const faux = document.createElement("button");
      faux.setAttribute("data-fil-geste", "constructor");
      sep.appendChild(faux);
      _lierGestesFil(sep);
      let leve = false;
      try { faux.click(); } catch (e) { leve = true; }
      faux.remove();
      return {
        genre: sep && sep.getAttribute("data-genre"),
        texte: btn && btn.textContent,
        inline,
        appels: appels.length,
        recoitSonBouton: appels[0] === btn,
        leve,
      };
    } finally {
      window.filCommunauteInjoignable = origPanne;
      window.reessayerFilCommunaute = origReessayer;
      if (note && noteParent) noteParent.insertBefore(note, noteSuivant);
    }
  });

  expect(vu.genre).toBe("panne");
  expect(vu.texte).toBe("Réessayer");
  expect(vu.inline, "aucun attribut exécutable dans le séparateur").toBe(0);
  expect(vu.appels, "un clic = une relance, même lié deux fois").toBe(1);
  expect(vu.recoitSonBouton, "le geste reçoit le bouton cliqué (ex-`this`)").toBe(true);
  expect(vu.leve).toBe(false);
});

test("② aide « Compris » sans onclick : se ferme au clavier et reste comprise", async ({ page }) => {
  await bootOnboarded(page);
  await page.waitForFunction(() => !!document.querySelector("#feedList > .post[data-postid]"), null, { timeout: 20000 });

  const pose = await page.evaluate(() => {
    if (window.PassioFirstRun) window.PassioFirstRun.aidesHistoriquesEnPause = () => false;
    fermerHint();
    state.hintsVus = {};
    const orig = window.fermerHint;
    window.__fermetures = [];
    window.fermerHint = function (c) { window.__fermetures.push(c); return orig.apply(this, arguments); };
    const cible = document.querySelector("#feedList > .post[data-postid]");
    cible.scrollIntoView({ block: "center" });
    const ok = montrerHint("feed_auteur", cible);
    const bulle = document.querySelector('.passio-hint[data-hint="feed_auteur"]');
    return {
      ok,
      inline: bulle ? bulle.querySelectorAll("[onclick]").length : -1,
      geste: bulle && bulle.querySelector(".passio-hint-ok").getAttribute("data-fil-geste"),
    };
  });
  expect(pose.ok).toBe(true);
  expect(pose.inline, "aucun attribut exécutable dans l'aide").toBe(0);
  expect(pose.geste).toBe("compris");

  await page.focus('.passio-hint[data-hint="feed_auteur"] .passio-hint-ok');
  await page.keyboard.press("Enter");
  await expect(page.locator('.passio-hint[data-hint="feed_auteur"]')).toHaveCount(0);
  const apres = await page.evaluate(() => ({ fermetures: window.__fermetures, vu: !!state.hintsVus.feed_auteur }));
  expect(apres.fermetures, "fermée comme COMPRISE, une seule fois").toEqual([true]);
  expect(apres.vu).toBe(true);
});
