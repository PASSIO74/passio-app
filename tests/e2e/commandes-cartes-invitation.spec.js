// Cartes d'invitation et fenêtre d'admission reliées sans script dans le HTML
// (action 09 de l'audit de sécurité, 2026-12-27).
//
//   · js/app-07i-activites-inviter.js : les cinq gestes d'une carte d'activité
//     dans une conversation (« Inviter d'autres », « Je viens », « Peut-être »,
//     « Voir », la carte elle-même) ;
//   · js/app-07h-activites-admission.js : le pont « Organiser un IRL » (couvert
//     par feed-irl-bridge.spec.js), « Valider » l'année et « J'ai compris ».
// Chaque test vérifie sur le VRAI rendu : aucun attribut de script, UNE action
// par geste (y compris après un nouveau rendu), les arguments exacts, et le clic
// d'une carte qui ne remonte pas à la bulle du message.
//
// Isolation : `bootOnboarded`. Données fictives ; les actions qui écriraient
// (RSVP, envoi, ouverture de fiche) sont remplacées par des enregistreurs.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const compterAttributsScript = (sel) => {
  const racines = document.querySelectorAll(sel);
  if (!racines.length) return -1;
  let n = 0;
  for (const racine of racines) {
    for (const el of [racine, ...racine.querySelectorAll("*")]) {
      for (const a of el.attributes) if (/^on/i.test(a.name)) n++;
    }
  }
  return n;
};

test.describe("Commandes des cartes d'invitation et de l'admission sans script en attribut", () => {
  test("carte d'activité : un appel par geste, identifiant de SA carte, clavier, sans remontée", async ({ page }) => {
    await bootOnboarded(page, null, 1, {});
    await page.evaluate(() => {
      window.supaLoadPosts = async () => [];
      window.supaSaveUserState = async () => {};
      window._sendTextToSupa = () => {};
      window._convNetLoaded = true;
      if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: "u_fictif_a", username: "Compte Fictif" });
      const base = location.origin + location.pathname + "#irl-event-";
      const ev = (id, titre) => ({ id, title: titre, passion: "musique", city: "Lyon",
        date: Date.now() + 3 * 86400000, time: "18:00", attendees: ["u_fictif_a"], maybes: [], waitlist: [],
        checkedIn: [], organizerId: "u_fictif_a", authorId: "u_fictif_a", status: "active" });
      state.seed.events = [];
      state.userEvents = [ev("ev_fictif_1", "Atelier fictif"), ev("ev_fictif_2", "Balade fictive")];
      conversationsState = [{
        id: "cv_fictive", userId: "u_fictif_a", userName: "Compte Fictif",
        lastAt: Date.now(), unread: 0, archived: false, pinned: false,
        messages: [
          { id: "m_a", from: "u_fictif_a", at: Date.now() - 2000, text: base + "ev_fictif_1" },
          { id: "m_b", from: "u_fictif_a", at: Date.now() - 1000, text: base + "ev_fictif_2" },
        ],
      }];
      window.__gestes = [];
      for (const nom of ["inviterAutresActivite", "voirCarteActivite", "repondreCarteActivite"]) {
        window[nom] = function () { window.__gestes.push([nom].concat(Array.prototype.slice.call(arguments))); };
      }
      goTo("messages");
      openConversation("cv_fictive");
    });
    await page.waitForFunction(() => window._openedConvId === "cv_fictive", null, { timeout: 5000 });
    const carte = page.locator('#convFpThread .msg-carte-activite[data-ev="ev_fictif_2"]');
    await expect(carte).toHaveCount(1);
    expect(await page.evaluate(compterAttributsScript, "#convFpThread .msg-carte-activite")).toBe(0);

    // La bulle, le fil et la page ne reçoivent pas le clic d'un geste (ancien
    // stopPropagation) : écouteur sur `body`, qui survit aux nouveaux rendus.
    await page.evaluate(() => {
      window.__remontees = 0;
      document.body.addEventListener("click", () => { window.__remontees++; });
    });

    for (let tour = 0; tour < 2; tour++) {
      const c = page.locator('#convFpThread .msg-carte-activite[data-ev="ev_fictif_2"]');
      await c.getByRole("button", { name: "Je viens" }).click();
      await c.getByRole("button", { name: "Peut-être" }).click();
      await c.getByRole("button", { name: "Voir", exact: true }).click();
      await c.locator(".mca-carte").click();
      await c.locator(".mca-carte").focus();
      await page.keyboard.press("Enter");
      // Nouveau rendu du fil : les gestes restent à UN appel.
      await page.evaluate(() => { openConversation("cv_fictive"); });
      await page.waitForTimeout(250);
    }
    const attendu = [
      ["repondreCarteActivite", "ev_fictif_2", "going"],
      ["repondreCarteActivite", "ev_fictif_2", "maybe"],
      ["voirCarteActivite", "ev_fictif_2"],
      ["voirCarteActivite", "ev_fictif_2"],
      ["voirCarteActivite", "ev_fictif_2"],
    ];
    expect(await page.evaluate(() => window.__gestes)).toEqual(attendu.concat(attendu));
    expect(await page.evaluate(() => window.__remontees)).toBe(0);

    // Cloisonnement : l'autre carte donne SON identifiant.
    await page.locator('#convFpThread .msg-carte-activite[data-ev="ev_fictif_1"] .mca-carte').click();
    expect((await page.evaluate(() => window.__gestes)).pop()).toEqual(["voirCarteActivite", "ev_fictif_1"]);

    // Organisateur : « Inviter d'autres » reçoit l'identifiant de la carte.
    await page.evaluate(() => {
      state.userEvents.push({ id: "ev_fictif_3", title: "Sortie fictive", passion: "musique", city: "Lyon",
        date: Date.now() + 3 * 86400000, time: "18:00", attendees: [MY_UID], maybes: [], waitlist: [],
        checkedIn: [], organizerId: MY_UID, authorId: MY_UID, status: "active" });
      getConversations().find((x) => x.id === "cv_fictive").messages.push({ id: "m_c", from: "me", at: Date.now(),
        text: location.origin + location.pathname + "#irl-event-ev_fictif_3" });
      window.__gestes = [];
      openConversation("cv_fictive");
    });
    const mienne = page.locator('#convFpThread .msg-carte-activite[data-ev="ev_fictif_3"]');
    await expect(mienne.locator(".mca-inviter")).toHaveText("Inviter d'autres");
    expect(await page.evaluate(compterAttributsScript, "#convFpThread .msg-carte-activite")).toBe(0);
    await mienne.locator(".mca-inviter").click();
    expect(await page.evaluate(() => window.__gestes)).toEqual([["inviterAutresActivite", "ev_fictif_3"]]);
    expect(await page.evaluate(() => window.__remontees)).toBe(0);
  });

  test("les marques isolées ou hors de leur emplacement ne déclenchent aucune commande", async ({ page }) => {
    await bootOnboarded(page);
    const bilan = await page.evaluate(() => {
      const appels = [];
      const pose = (parent, html) => {
        parent.insertAdjacentHTML("beforeend", html);
        return parent.lastElementChild;
      };
      // Un geste ignoré doit aussi laisser la cible recevoir son clic.
      let essais = 0, recus = 0;
      const essayer = (el) => {
        essais++;
        el.addEventListener("click", () => { recus++; }, { once: true });
        el.click();
      };
      for (const nom of ["feedIrlBridgeOpen", "admissionValiderAnnee", "closeModal",
        "inviterAutresActivite", "voirCarteActivite", "repondreCarteActivite"]) {
        window[nom] = (...args) => appels.push([nom, ...args]);
      }
      const zone = pose(document.body, "<div></div>");
      essayer(pose(zone, '<button class="feed-irl-cta" data-feed-irl-pont="post_fictif"></button>'));
      const pont = pose(zone, '<div class="feed-irl-bridge"></div>');
      essayer(pose(pont, '<span class="feed-irl-cta" data-feed-irl-pont="post_fictif"></span>'));
      essayer(pose(pont, '<button data-feed-irl-pont="post_fictif"></button>'));
      const pied = '<div class="onb-footer"><button data-admission-geste="compris"></button></div>';
      essayer(pose(zone, pied).firstElementChild);
      const fil = document.getElementById("convFpThread");
      const base = '<div class="msg-carte-activite" data-ev="ev_fictif"><div class="mca-actions"></div></div>';
      const bouton = '<button class="mca-btn" data-mca-geste="going"></button>';
      essayer(pose(pose(zone, base).firstElementChild, bouton));
      const carte = pose(fil, base);
      const actions = carte.firstElementChild;
      essayer(pose(carte, bouton));
      essayer(pose(carte, '<div class="mca-carte" data-mca-geste="inviter"></div>'));
      essayer(pose(actions, '<span class="mca-btn" data-mca-geste="maybe"></span>'));
      essayer(pose(actions, '<button data-mca-geste="voir"></button>'));
      essayer(pose(actions, '<button class="mca-btn" data-mca-geste="autre"></button>'));
      carte.removeAttribute("data-ev");
      essayer(pose(actions, bouton));
      carte.remove();
      zone.remove();
      const contenu = document.getElementById("modalContent");
      essayer(pose(contenu, pied).firstElementChild);
      openModal(pied);
      essayer(pose(contenu, '<button data-admission-geste="valider"></button>'));
      essayer(pose(contenu.querySelector(".onb-footer"), '<span data-admission-geste="compris"></span>'));
      return { appels, essais, recus };
    });
    expect(bilan.appels).toEqual([]);
    expect(bilan.recus).toBe(bilan.essais);
  });

  test("admission : « Valider » reçoit le contexte exact, « J'ai compris » ferme, un appel par geste", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate(() => {
      window.__valider = [];
      window.admissionValiderAnnee = function () { window.__valider.push(Array.prototype.slice.call(arguments)); };
    });
    for (let tour = 0; tour < 2; tour++) {
      await page.evaluate(() => admissionOuvrirPorte("ctx'fictif\"<b>"));
      await expect(page.locator("#modalContent")).toContainText("Ton année de naissance");
      expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);
      await page.locator("#modalContent").getByRole("button", { name: "Valider" }).click();
      await page.evaluate(() => closeModal());
    }
    expect(await page.evaluate(() => window.__valider)).toEqual([["ctx'fictif\"<b>"], ["ctx'fictif\"<b>"]]);

    await page.evaluate(() => {
      window.__fermer = 0;
      const vrai = window.closeModal;
      window.closeModal = function () { window.__fermer++; return vrai.apply(this, arguments); };
    });
    for (let tour = 0; tour < 2; tour++) {
      await page.evaluate(() => openModal(admissionRefusHTML()));
      await expect(page.locator("#modalContent")).toContainText("Réservé aux majeurs");
      expect(await page.evaluate(compterAttributsScript, "#modalContent")).toBe(0);
      await page.locator("#modalContent").getByRole("button", { name: "J'ai compris" }).click();
      await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    }
    expect(await page.evaluate(() => window.__fermer)).toBe(2);
  });
});
