// Sorties — avis, pointage et validation des participants SANS script dans le
// balisage (CSP, action 09 de l'audit de sécurité).
//
// `js/app-07l-activites-apres.js` portait 13 attributs `on*` : étoiles de
// notation (clic + clavier), « Envoyer mon retour », « Noter » / « Modifier »,
// « Copier le lien de pointage », saisie du code (Entrée + « Valider »), et la
// liste de validation des participants (nom, Valider, Refuser/Retirer, Annuler,
// Fermer). Les commandes sont reliées au rendu de leur panneau. Seuls
// les boutons « Noter » et « Modifier » dépendent des encarts de la fiche.
//
// Données fictives uniquement : aucune vraie invitation, validation ni écriture
// — les fonctions d'action sont remplacées par des enregistreurs, la lecture
// `participants_validation` par une réponse locale.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", (route) => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
});

const EV = `ev'fx"<b>&\\1`;
const A = `fx-a'1"&<i>`;
const B = "fx-b.2";
const NOM_A = "Zoé d'Arc « Mélo »";
const NOM_B = 'Jean "Jo" & <b>Fils</b>';

// Attributs de script restants sous un sélecteur.
const scriptsSous = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s + ", " + s + " *")]
  .flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n)), sel);

async function preparer(page) {
  await page.evaluate(({ ev }) => {
    const csp = document.createElement("meta");
    csp.httpEquiv = "Content-Security-Policy";
    csp.content = "script-src-attr 'none'";
    document.head.append(csp);
    window.__appels = [];
    window._findCanonicalEvent = (id) => (id === ev ? { id: ev, title: "Sortie fictive", attendees: [], checkedIn: [] } : null);
  }, { ev: EV });
}
const appels = (page) => page.evaluate(() => window.__appels.splice(0));

test.describe("Sorties : avis, pointage, validation sans script dans le HTML", () => {
  test("notation : aucune trace de script, l'étoile s'active une fois par Entrée/Espace, l'avis part avec l'identifiant intact", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(({ ev }) => {
      const vraie = setEventRatingDraft;
      window.setEventRatingDraft = (n) => { window.__appels.push(["note", n]); vraie(n); };
      window.submitEventFeedback = (id) => { window.__appels.push(["envoyer", id]); };
      openEventFeedback(ev);
    }, { ev: EV });

    expect(await scriptsSous(page, "#modalContent")).toEqual([]);
    const etoiles = page.locator("#evRatingStars .ev-rating-star");
    await expect(etoiles).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      await expect(etoiles.nth(i)).toHaveAttribute("tabindex", "0");
      await expect(etoiles.nth(i)).toHaveAttribute("role", "button");
    }

    await etoiles.nth(2).focus();
    await page.keyboard.press("Enter");
    expect(await appels(page)).toEqual([["note", 3]]);
    await expect(page.locator("#evRatingStars .ev-rating-star.on")).toHaveCount(3);

    await page.locator("#evRatingStars .ev-rating-star").nth(3).focus();
    await page.keyboard.press(" ");
    expect(await appels(page)).toEqual([["note", 4]]);

    await page.locator("#evRatingStars .ev-rating-star").nth(1).focus();
    await page.keyboard.press("a");
    expect(await appels(page)).toEqual([]);

    // Après plusieurs nouveaux rendus des étoiles, un clic = un seul appel.
    await page.locator("#evRatingStars .ev-rating-star").nth(1).click();
    expect(await appels(page)).toEqual([["note", 2]]);
    expect(await page.evaluate(() => window._ratingDraft)).toBe(2);

    await page.getByRole("button", { name: "Envoyer mon retour" }).click();
    expect(await appels(page)).toEqual([["envoyer", EV]]);
  });

  test("« Noter » puis « Modifier » rouvrent l'avis de la bonne sortie, une fois", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    const peindre = (note) => page.evaluate(({ ev, note }) => {
      window._canRateEvent = () => true;
      window.myEventRating = () => (note ? { rating: note } : null);
      window.openEventFeedback = (id) => { window.__appels.push(["avis", id]); };
      let zone = document.getElementById("fxAvis");
      if (!zone) { zone = document.createElement("div"); zone.id = "fxAvis"; document.body.appendChild(zone); }
      zone.innerHTML = _eventFeedbackPromptHtml({ id: ev });
    }, { ev: EV, note });

    await peindre(0);
    expect(await scriptsSous(page, "#fxAvis")).toEqual([]);
    await expect(page.locator("#fxAvis .event-feedback-prompt")).toHaveCount(1);
    await page.locator("#fxAvis").getByRole("button", { name: "Noter" }).click();
    expect(await appels(page)).toEqual([["avis", EV]]);

    await peindre(3);
    await expect(page.locator("#fxAvis .event-feedback-done")).toHaveCount(1);
    await page.locator("#fxAvis").getByRole("button", { name: "Modifier" }).click();
    expect(await appels(page)).toEqual([["avis", EV]]);
  });

  test("pointage : copie du lien, « Valider » et Entrée dans le champ portent l'identifiant intact", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(({ ev }) => {
      window._copyCheckinLink = (id) => { window.__appels.push(["copier", id]); };
      _rendreCheckinQr({ id: ev, title: "Sortie fictive", attendees: [], checkedIn: [] }, null);
    }, { ev: EV });
    expect(await scriptsSous(page, "#modalContent")).toEqual([]);
    await page.getByRole("button", { name: "Copier le lien de pointage" }).click();
    expect(await appels(page)).toEqual([["copier", EV]]);

    await page.evaluate(({ ev }) => {
      window.submitCheckinCode = (id) => { window.__appels.push(["code", id]); };
      openCheckinCodeEntry(ev);
    }, { ev: EV });
    expect(await scriptsSous(page, "#modalContent")).toEqual([]);
    await page.locator("#modalContent").getByRole("button", { name: "Valider" }).click();
    expect(await appels(page)).toEqual([["code", EV]]);

    const champ = page.locator("#checkinCodeInput");
    await champ.focus();
    await page.keyboard.type("AB");
    expect(await appels(page)).toEqual([]);
    await page.keyboard.press("Enter");
    expect(await appels(page)).toEqual([["code", EV]]);
  });

  test("des marques hors panneau, sous le mauvais encart ou recopiées ne commandent rien", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(({ ev, uid }) => {
      for (const nom of ["submitEventFeedback", "openEventFeedback", "_copyCheckinLink", "submitCheckinCode",
        "openUserProfile", "validerEventParticipant", "retirerParticipantDiffere", "annulerRetraitParticipant",
        "setEventRatingDraft", "closeModal"]) {
        window[nom] = () => window.__appels.push([nom]);
      }
      openCheckinCodeEntry(ev);
      const modal = document.getElementById("modalContent");
      const hors = document.createElement("div");
      document.body.append(hors);
      const encart = document.createElement("div");
      encart.className = "event-feedback-prompt";
      hors.append(encart);
      for (const action of ["etoile", "envoyer-avis", "noter", "copier-lien", "valider-code", "profil",
        "annuler-retrait", "valider-participant", "retirer", "fermer"]) {
        for (const cible of [hors, modal, encart]) {
          if (cible === encart && action === "noter") continue;
          const bouton = document.createElement("button");
          Object.assign(bouton.dataset, { evApres: action, evId: ev, evUid: uid, evNote: "4" });
          cible.append(bouton);
          bouton.click();
          bouton.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          bouton.remove();
        }
      }
      const champ = modal.querySelector("#checkinCodeInput");
      const copie = champ.cloneNode(true);
      hors.append(copie);
      copie.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      champ.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
      hors.remove();
    }, { ev: EV, uid: A });
    expect(await appels(page)).toEqual([]);
  });

  test("validation des participants : noms ponctués, action au bon participant après un nouveau rendu, fermeture", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    await page.evaluate(({ ev, a, b, nomA, nomB }) => {
      const noms = { [a]: nomA, [b]: nomB };
      window.userById = (id) => (noms[id] ? { id, name: noms[id] } : null);
      window._resolveProfilesByIds = async () => {};
      window._canManageEvent = () => true;
      window._supaReal = true;
      supa = { rpc: async () => ({ data: [
        { user_id: a, rsvp: "going", valide: false },
        { user_id: b, rsvp: "going", valide: true },
      ], error: null }) };
      window.validerEventParticipant = (id, uid, ok) => { window.__appels.push(["valider", id, uid, ok]); };
      window.retirerParticipantDiffere = (id, uid, demande) => { window.__appels.push(["retirer", id, uid, demande]); };
      window.annulerRetraitParticipant = (id, uid) => { window.__appels.push(["annuler", id, uid]); };
      window.openUserProfile = (uid) => { window.__appels.push(["profil", uid]); };
      const vraieFermeture = closeModal;
      window.closeModal = () => { window.__appels.push(["fermer"]); vraieFermeture(); };
    }, { ev: EV, a: A, b: B, nomA: NOM_A, nomB: NOM_B });

    const ouvrir = (focus) => page.evaluate(({ ev, focus }) => openEventParticipantValidation(ev, focus), { ev: EV, focus });
    const ligne = (nom) => page.locator("#modalContent .ev-valid-row", { hasText: nom });

    await ouvrir(undefined);
    expect(await scriptsSous(page, "#modalContent")).toEqual([]);
    await expect(ligne(NOM_A)).toHaveCount(1);
    await expect(ligne(NOM_B)).toHaveCount(1);
    expect(await page.locator("#modalContent b, #modalContent i").count()).toBe(0);

    await ligne(NOM_A).getByRole("button", { name: "Valider" }).click();
    expect(await appels(page)).toEqual([["valider", EV, A, true]]);
    await ligne(NOM_A).getByRole("button", { name: "Refuser" }).click();
    expect(await appels(page)).toEqual([["retirer", EV, A, true]]);
    await ligne(NOM_B).getByRole("button", { name: "Retirer" }).click();
    expect(await appels(page)).toEqual([["retirer", EV, B, false]]);

    // Nouveau rendu, ordre inversé (B en tête) : chaque bouton vise toujours SA ligne, une fois.
    await ouvrir(B);
    expect(await page.locator("#modalContent .ev-valid-row").first().getAttribute("data-uid")).toBe(B);
    await ligne(NOM_B).getByRole("button", { name: "Retirer" }).click();
    expect(await appels(page)).toEqual([["retirer", EV, B, false]]);
    await ligne(NOM_A).getByRole("button", { name: "Valider" }).click();
    expect(await appels(page)).toEqual([["valider", EV, A, true]]);

    // Retrait différé en cours : « Annuler » vise la bonne personne (marqueur fictif, aucun minuteur).
    await page.evaluate(({ ev, a }) => { window._retraitsParticipantsEnAttente[ev + "|" + a] = 1; }, { ev: EV, a: A });
    await ouvrir(undefined);
    await ligne(NOM_A).getByRole("button", { name: "Annuler" }).click();
    expect(await appels(page)).toEqual([["annuler", EV, A]]);
    await page.evaluate(({ ev, a }) => { delete window._retraitsParticipantsEnAttente[ev + "|" + a]; }, { ev: EV, a: A });

    // Le clavier commun et la ligne doivent produire une seule ouverture.
    for (const [touche, nom, uid] of [["Enter", NOM_A, A], ["Space", NOM_B, B]]) {
      await ouvrir(B);
      const profil = ligne(nom).getByRole("button", { name: nom });
      await expect(profil).toHaveAttribute("tabindex", "0");
      await profil.press("a");
      expect(await appels(page)).toEqual([]);
      await profil.press(touche);
      expect(await appels(page)).toEqual([["fermer"], ["profil", uid]]);
      await expect(page.locator("#modalBackdrop.active")).toHaveCount(0);
    }

    // Le nom ouvre le profil de la bonne personne après avoir fermé la fenêtre.
    await ouvrir(undefined);
    await ligne(NOM_B).getByText(NOM_B, { exact: true }).click();
    expect(await appels(page)).toEqual([["fermer"], ["profil", B]]);

    await ouvrir(undefined);
    // Le bouton du bas, pas la croix injectée par openModal (aria-label « Fermer » elle aussi).
    await page.locator("#modalContent button.btn", { hasText: "Fermer" }).click();
    expect(await appels(page)).toEqual([["fermer"]]);
    await expect(page.locator("#modalBackdrop.active")).toHaveCount(0);
  });
});
