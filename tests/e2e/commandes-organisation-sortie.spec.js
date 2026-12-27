// Gestion d'une sortie, file d'attente et message aux inscrits : commandes
// reliées par écouteurs, sans script en attribut (2026-12-27, action 09).
//
// `openEventManage`, `_lignesFileOrganisation`, `openEventWaitlist` et
// `_messageEventAttendees` (js/app-07j-activites-organiser.js) ne portent plus
// d'`onclick` : chaque rendu ouvre un carnet `_orgLiaisons()`, marque ses
// boutons, et `lier(racine)` relie chaque marque trouvée EXACTEMENT une fois à
// une fermeture du code (arguments capturés), puis retire la marque.
//
// La page tourne sous `script-src-attr 'none'` : un attribut oublié serait un
// bouton mort. On mesure des GESTES : une action par geste, dans l'ordre
// d'avant (fermeture puis ouverture), avec le nœud cliqué en `this` là où
// l'ancien attribut le passait, à chaque réouverture et à chaque réaffichage de
// la file (après chargement, après erreur).
//
// Isolation : `bootOnboarded`, tout hôte non local refusé, WebSocket fermé.
// Les gestes d'écriture sont remplacés par des enregistreurs ; la lecture de la
// file est simulée. Identifiants et noms fictifs uniquement.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: "block" });

// Une apostrophe et un guillemet : l'argument doit voyager comme donnée inerte.
const ID = "evt_fictif_l'orga\"1";
const W1 = "fictif-attente-1";
const W2 = "fictif-demande-2";

const ENREGISTRES = ["republierActivite", "openEventParticipantValidation", "openCreateEvent", "openEventInvite",
  "_reprevenirAnnulation", "openEventCoOrganizers", "toggleCancelEvent", "cancelEventSeries", "deleteEventConfirm",
  "promoteWaitlisted", "_sendEventBroadcast"];

test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
  await bootOnboarded(page);
  await page.evaluate(({ id, w1, enregistres }) => {
    const meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "script-src-attr 'none'";
    document.head.append(meta);

    window.__appels = [];
    window.__toasts = [];
    const montrer = a => (a instanceof Element ? "<" + a.localName + ":" + a.textContent.trim() + ">" : a);
    const noter = nom => function () { window.__appels.push([nom, ...Array.from(arguments).map(montrer)]); };
    for (const nom of enregistres) window[nom] = noter(nom);
    const vraiToast = window.toast;
    window.toast = function (msg) { window.__toasts.push({ msg }); return vraiToast.apply(this, arguments); };
    window._resolveProfilesByIds = async function () {};
    const vraiFermer = window.closeModal;
    window.closeModal = function () { window.__appels.push(["closeModal"]); return vraiFermer.apply(this, arguments); };
    for (const nom of ["openEventWaitlist", "_messageEventAttendees"]) {
      const vrai = window[nom];
      window[nom] = function () { window.__appels.push([nom, ...arguments]); return vrai.apply(this, arguments); };
    }
    const demain = Date.now() + 2 * 86400000;
    const base = { title: "Sortie fictive", passion: "musique", city: "Ville fictive", emoji: "🎸", date: demain,
      organizerId: MY_UID, authorId: MY_UID, _mine: true, attendees: [MY_UID], maybes: [], checkedIn: [], coOrganizers: [] };
    state.userEvents = [
      { ...base, id, waitlist: [w1], seriesId: "serie_fictive", _nonPubliee: true },
      { ...base, id: id + "_suite", date: demain + 7 * 86400000, waitlist: [], seriesId: "serie_fictive" },
    ];
  }, { id: ID, w1: W1, enregistres: ENREGISTRES });
});

const relever = page => page.evaluate(() => { const a = window.__appels; window.__appels = []; return a; });

const etatFenetre = page => page.evaluate(() => {
  const racine = document.getElementById("modalContent");
  const attributs = [];
  for (const el of [racine, ...racine.querySelectorAll("*")]) {
    for (const a of el.getAttributeNames()) if (/^on/i.test(a)) attributs.push(el.tagName + "." + a);
  }
  return { attributs, marques: racine.querySelectorAll("[data-org-lien]").length };
});

const exact = texte => new RegExp("^\\s*" + texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$");
const commande = (page, texte) => page.locator("#modalContent button.btn").filter({ hasText: exact(texte) });
const fermerSiOuverte = page => page.evaluate(() => {
  if (document.getElementById("modalBackdrop").classList.contains("active")) closeModal();
});

test("la page refuse bien les attributs de script", async ({ page }) => {
  const fuite = await page.evaluate(() => {
    const b = document.createElement("button");
    b.setAttribute("onclick", "window.__fuite = 1");
    document.body.append(b);
    b.click();
    b.remove();
    return window.__fuite;
  });
  expect(fuite).toBeUndefined();
});

test("gérer l'activité : chaque commande, une action par geste, dans l'ordre, à chaque réouverture", async ({ page }) => {
  const series = await page.evaluate(id => allEvents().filter(e => e.seriesId === _findCanonicalEvent(id).seriesId).length, ID);
  const COMMANDES = [
    ["Publier maintenant", [["republierActivite", ID]]],
    ["Modifier les informations", [["closeModal"], ["openCreateEvent", ID]]],
    ["Inviter des personnes", [["closeModal"], ["openEventInvite", ID]]],
    ["Participants", [["closeModal"], ["openEventParticipantValidation", ID]]],
    ["Coorganisation", [["closeModal"], ["openEventCoOrganizers", ID]]],
    ["Annuler l'activité", [["toggleCancelEvent", ID]]],
    ["Supprimer définitivement", [["deleteEventConfirm", ID]]],
    ["Fermer", [["closeModal"]]],
  ];
  if (series > 1) COMMANDES.push(["Annuler toute la série (" + series + " dates)", [["cancelEventSeries", ID]]]);
  for (const [libelle, attendu] of COMMANDES) {
    for (let tour = 1; tour <= 2; tour++) {
      await fermerSiOuverte(page);
      await page.evaluate(id => openEventManage(id), ID);
      await expect(page.locator("#modalContent .modal-title").first()).toHaveText("Gérer l'activité");
      await relever(page);
      expect(await etatFenetre(page), libelle + " · tour " + tour).toEqual({ attributs: [], marques: 0 });
      const bouton = commande(page, libelle);
      await expect(bouton, libelle).toHaveCount(1);
      expect(await bouton.evaluate(b => b.localName)).toBe("button");
      await bouton.click();
      expect(await relever(page), libelle + " · tour " + tour).toEqual(attendu);
    }
  }
  // `data-republier` reste le repère de la publication (fermeture après succès).
  await page.evaluate(id => openEventManage(id), ID);
  await expect(page.locator("#modalContent [data-republier]")).toHaveText("Publier maintenant");
  // Le bouton de tête des demandes est caché sans nombre lu, mais relié.
  await expect(page.locator("#modalContent [data-gerer-demandes]")).toBeHidden();
  await relever(page);
  await page.evaluate(() => document.querySelector("#modalContent [data-gerer-demandes]").click());
  expect(await relever(page)).toEqual([["closeModal"], ["openEventParticipantValidation", ID]]);
});

test("gérer l'activité : les ouvertures vers la file et le message gardent l'ordre et ouvrent la bonne fenêtre", async ({ page }) => {
  await page.evaluate(id => openEventManage(id), ID);
  await relever(page);
  await commande(page, "Liste d'attente (1)").click();
  await expect(page.locator("#modalContent .modal-title").first()).toHaveText("Liste d'attente");
  expect(await relever(page)).toEqual([["closeModal"], ["openEventWaitlist", ID]]);

  await page.evaluate(id => openEventManage(id), ID);
  await relever(page);
  await commande(page, "Prévenir les inscrits").click();
  await expect(page.locator("#modalContent .modal-title").first()).toHaveText("Prévenir les inscrits");
  expect(await relever(page)).toEqual([["closeModal"], ["_messageEventAttendees", ID]]);
});

test("activité annulée non prévenue : la relance est reliée, l'invitation absente", async ({ page }) => {
  await page.evaluate(id => {
    const ev = _findCanonicalEvent(id);
    ev.status = "cancelled";
    ev._annulationNonPrevenue = true;
    openEventManage(id);
  }, ID);
  expect(await etatFenetre(page)).toEqual({ attributs: [], marques: 0 });
  await expect(commande(page, "Inviter des personnes")).toHaveCount(0);
  await expect(commande(page, "Réactiver l'activité")).toHaveCount(1);
  await relever(page);
  await commande(page, "Prévenir les inscrits de l'annulation").click();
  expect(await relever(page)).toEqual([["closeModal"], ["_reprevenirAnnulation", ID]]);
});

test("clavier : Entrée et Espace déclenchent une seule fois", async ({ page }) => {
  await page.evaluate(id => openEventManage(id), ID);
  await relever(page);
  await commande(page, "Supprimer définitivement").focus();
  await page.keyboard.press("Enter");
  expect(await relever(page)).toEqual([["deleteEventConfirm", ID]]);
  await commande(page, "Annuler l'activité").focus();
  await page.keyboard.press(" ");
  expect(await relever(page)).toEqual([["toggleCancelEvent", ID]]);

  await page.evaluate(id => openEventWaitlist(id), ID);
  await relever(page);
  await commande(page, "Réserver la place").focus();
  await page.keyboard.press("Enter");
  expect(await relever(page)).toEqual([["promoteWaitlisted", ID, W1, "<button:Réserver la place>"]]);
});

test("file d'attente locale : réserver passe le bouton cliqué, fermer ferme", async ({ page }) => {
  for (let tour = 1; tour <= 2; tour++) {
    await page.evaluate(id => openEventWaitlist(id), ID);
    await relever(page);
    expect(await etatFenetre(page), "tour " + tour).toEqual({ attributs: [], marques: 0 });
    const reserver = page.locator('#modalContent [data-file-sortie] button[data-file-promouvoir="' + W1 + '"]');
    await expect(reserver).toHaveText("Réserver la place");
    await reserver.click();
    expect(await relever(page)).toEqual([["promoteWaitlisted", ID, W1, "<button:Réserver la place>"]]);
    await commande(page, "Fermer").click();
    expect(await relever(page)).toEqual([["closeModal"]]);
    await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  }
});

test("file d'attente relue : réaffichage après chargement puis après erreur, chaque bouton relié une fois", async ({ page }) => {
  // ① Chargement réussi : la file et une demande à valider sont repeintes.
  await page.evaluate(({ w1, w2 }) => {
    window._supaReal = true;
    // Hors périmètre : la carte et la fiche ne sont pas affichées ici.
    window._patchEventCardJoin = function () {};
    window._refreshEventDetailIfOpen = function () {};
    window._lireFileOrganisation = async () => [
      { user_id: MY_UID, rsvp: "going", valide: true },
      { user_id: w1, rsvp: "waitlist", valide: false },
      { user_id: w2, rsvp: "going", valide: false },
    ];
  }, { w1: W1, w2: W2 });
  await page.evaluate(id => openEventWaitlist(id), ID);
  const panneau = page.locator("#modalContent [data-file-sortie]");
  await expect(panneau).toHaveAttribute("aria-busy", "false");
  await expect(panneau.locator('[data-reservation="' + W2 + '"]')).toHaveCount(1);
  expect(await etatFenetre(page)).toEqual({ attributs: [], marques: 0 });
  await relever(page);
  await commande(page, "Valider les participants").click();
  expect(await relever(page)).toEqual([["openEventParticipantValidation", ID, null, "<button:Valider les participants>"]]);
  await panneau.locator('button[data-file-promouvoir="' + W1 + '"]').click();
  expect(await relever(page)).toEqual([["promoteWaitlisted", ID, W1, "<button:Réserver la place>"]]);
  await expect(panneau.locator('button[data-file-promouvoir="' + W2 + '"]')).toHaveCount(0);

  // ② Lecture en erreur : « Actualiser les statuts » rouvre la file, une fois par geste.
  await page.evaluate(() => { window._lireFileOrganisation = async () => { throw new Error("lecture fictive"); }; });
  for (let tour = 1; tour <= 2; tour++) {
    await page.evaluate(id => openEventWaitlist(id), ID);
    await expect(panneau).toHaveAttribute("aria-busy", "false");
    const actualiser = commande(page, "Actualiser les statuts");
    await expect(actualiser).toHaveCount(1);
    expect(await etatFenetre(page), "erreur · tour " + tour).toEqual({ attributs: [], marques: 0 });
    await relever(page);
    await actualiser.click();
    await expect(panneau).toHaveAttribute("aria-busy", "false");
    await expect(commande(page, "Actualiser les statuts")).toHaveCount(1);
    expect((await relever(page)).filter(a => a[0] === "openEventWaitlist"), "erreur · tour " + tour).toEqual([["openEventWaitlist", ID]]);
  }
  await page.evaluate(() => { window._supaReal = false; });
});

test("prévenir les inscrits : Envoyer part une fois par geste, à chaque réouverture", async ({ page }) => {
  for (let tour = 1; tour <= 2; tour++) {
    await page.evaluate(id => _messageEventAttendees(id), ID);
    expect(await etatFenetre(page), "tour " + tour).toEqual({ attributs: [], marques: 0 });
    await page.locator("#modalContent #evBroadcast").fill("Message fictif");
    await relever(page);
    await commande(page, "Envoyer").click();
    expect(await relever(page)).toEqual([["_sendEventBroadcast", ID]]);
  }
});

test("contrôle d'accès conservé : une activité d'autrui n'ouvre aucune fenêtre", async ({ page }) => {
  await page.evaluate(id => {
    for (const ev of state.userEvents) { ev.organizerId = "fictif-autre"; ev.authorId = "fictif-autre"; ev._mine = false; }
    window.__toasts = [];
    openEventManage(id);
    _messageEventAttendees(id);
    openEventWaitlist(id);
  }, ID);
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  const toasts = await page.evaluate(() => (window.__toasts || []).map(t => t.msg));
  expect(toasts.filter(m => m === "Seul l'organisateur peut gérer cette activité")).toHaveLength(2);
});

test("une marque devinée ou en double n'est jamais reliée", async ({ page }) => {
  const appels = await page.evaluate(() => {
    const appels = [];
    const liens = _orgLiaisons();
    const marque = liens.clic(() => appels.push("double"));
    const seule = liens.clic(() => appels.push("seule"));
    const zone = document.createElement("div");
    zone.innerHTML = "<button" + marque + ">A</button><button" + marque + ">B</button><button" + seule + ">C</button>" +
      '<button data-org-lien="ol1x0-0">D</button>';
    document.body.append(zone);
    liens.lier(zone);
    liens.lier(zone);
    const restantes = zone.querySelectorAll("[data-org-lien]").length;
    zone.querySelectorAll("button").forEach(b => b.click());
    zone.remove();
    return { appels, restantes };
  });
  // Seule la marque inventée « D » reste (jamais reliée) ; C agit une fois.
  expect(appels).toEqual({ appels: ["seule"], restantes: 1 });
});
