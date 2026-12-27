// Les gestes des messages et du profil visité doivent fonctionner même si
// le navigateur interdit les gestionnaires écrits dans les attributs HTML.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const FIL = 'atelier "A" & B';
const MSG = "message d'Ana & Luc";
const PERS = "abcd1234-0000-4000-8000-000000000004";
const NOM = "Ana & Léo d'Azur";
const PHOTO = "https://exemple.invalid/image.webp";

test.beforeEach(async ({ page }) => {
  await page.route("https://exemple.invalid/**", route => route.fulfill({
    contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"),
  }));
  await bootOnboarded(page);
  await page.evaluate(({ fil, msg, pers, nom, photo }) => {
    const regle = document.createElement("meta");
    regle.httpEquiv = "Content-Security-Policy";
    regle.content = "script-src-attr 'none'";
    document.head.appendChild(regle);
    window._supaReal = false;
    supa = null;
    window.montrerHint = () => {};
    window.supaSearchUsers = async () => [];
    window.__gestes = [];
    // Les appels sortants (dont les appels audio et vidéo) sont tous simulés.
    window.__observer = (...noms) => {
      for (const nom of noms) {
        if (typeof window[nom] !== "function") throw Error(nom);
        window[nom] = (...args) => { window.__gestes.push([nom, ...args]); };
      }
    };
    state.seed.users = [{ id: pers, distant: true, name: nom, avatar: "#123456", profileEmoji: "🌊", photoUrl: photo, passion: "musique" }];
    const at = Date.now();
    conversationsState = [
      { id: fil, isGroup: true, groupName: "Atelier", userIds: [pers], lastAt: at,
        messages: [{ id: msg, from: pers, fromName: nom, text: "Bonjour", at }] },
      { id: "prive", userId: pers, userName: nom, userEmoji: "🌊", userColor: "#123456", userPhoto: photo,
        lastAt: at - 5, messages: [{ id: "reponse", from: "me", text: "Salut", at }] },
      { id: "archive", isGroup: true, groupName: "Archive", archived: true, lastAt: at - 10, messages: [] },
    ];
    goTo("messages");
    renderMessages();
  }, { fil: FIL, msg: MSG, pers: PERS, nom: NOM, photo: PHOTO });
});

async function verifier(page, attendus, cible) {
  expect(await page.evaluate(() => window.__gestes.splice(0))).toEqual(attendus);
  expect(await page.locator(cible).evaluateAll(els => els.flatMap(el =>
    [el, ...el.querySelectorAll("*")].flatMap(n => n.getAttributeNames().filter(k => /^on/i.test(k)))))).toEqual([]);
}

test("cartes, archives, pagination et menu de la liste gardent leur portée", async ({ page }) => {
  await page.evaluate(() => {
    __observer("openConversation", "openUserProfile", "_togglePinConv", "_markConvUnread", "_sourdineDepuisListe", "_toggleArchiveConv");
    window._convListLimit = 1;
    renderMessages();
  });
  const liste = page.locator("#messageList");
  await liste.locator("[data-msg-suite]").click();
  await expect(liste.locator(".msg-card")).toHaveCount(2);
  const archives = page.locator("#archivedToggleRow button");
  await archives.click();
  await expect(liste.locator(".msg-card")).toHaveAttribute("data-conv-id", "archive");
  await archives.click();
  const carte = liste.locator('[data-conv-id="prive"]');
  await carte.locator(".msg-avatar").click();
  await carte.press("Enter");
  await liste.locator('.msg-card[role="button"]').press("Space");
  await verifier(page, [["openUserProfile", PERS, "seed"], ["openConversation", "prive"], ["openConversation", FIL]], "#messageList, #archivedToggleRow");
  for (const [action, nom] of [["epingler", "_togglePinConv"], ["non-lu", "_markConvUnread"], ["sourdine", "_sourdineDepuisListe"], ["archiver", "_toggleArchiveConv"]]) {
    await page.evaluate(id => _actionsListeConv(id), FIL);
    await page.locator(`#modalContent [data-conv-liste="${action}"]`).press("Enter");
    await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    await verifier(page, [[nom, FIL]], "#modalContent");
  }
});

test("en-têtes et fil remis à jour, pas de double appui après un aller-retour", async ({ page }) => {
  await page.evaluate(async ({ fil, pers, photo, msg }) => {
    __observer("openUserProfile", "showGroupMembers", "startCall", "openConvSettings", "pickGroupPhoto",
      "openFullImg", "_playVoiceById", "_cycleVoiceSpeed", "_docDownload", "_jumpToMsg", "_openMsgActions", "_retryMsg");
    window.appelsDisponibles = () => true;
    const c = getConversations().find(x => x.id === fil);
    const at = Date.now();
    c.groupPhoto = photo;
    c.messages.push(
      { id: "vocal", from: pers, voiceData: "data:audio/webm;base64,AAAA", at },
      { id: "photo", from: pers, img: photo, at },
      { id: 'pdf "A"', from: pers, docData: "data:text/plain;base64,QQ==", fileName: "A", at },
      { id: "reponse", from: "me", text: "Réponse", replyTo: { id: msg, n: "Ana", t: "Bonjour" }, at }
    );
    await openConversation(fil);
    await openConversation("prive");
  }, { fil: FIL, pers: PERS, photo: PHOTO, msg: MSG });
  const tete = page.locator("#convFpHead");
  await tete.locator(".conv-fp-head-avatar").press("Enter");
  await tete.locator(".conv-fp-head-info").click();
  for (const titre of ["Appel audio", "Appel vidéo", "Paramètres"]) await tete.getByTitle(titre, { exact: true }).click();
  await verifier(page, [["openUserProfile", PERS, "seed"], ["openUserProfile", PERS, "seed"], ["startCall", "prive", "voice"],
    ["startCall", "prive", "video"], ["openConvSettings", "prive"]], "#convFpHead");
  await page.evaluate(id => openConversation(id), FIL);
  await tete.locator("[data-conv-photo]").press("Space");
  await tete.locator(".conv-fp-head-info").press("Enter");
  await tete.getByTitle("Membres").click();
  await expect(tete.locator("[data-conv-appel]")).toHaveCount(0);
  await verifier(page, [["pickGroupPhoto", FIL], ["showGroupMembers", FIL], ["showGroupMembers", FIL]], "#convFpHead");
  const fil = page.locator("#convFpThread");
  await fil.locator(".conv-sender-name").click();
  await fil.locator(".voice-play-btn").click();
  await fil.locator("div[data-msg-vocal]").press("Enter");
  await fil.locator(".voice-speed-btn").click();
  await fil.locator("[data-msg-photo]").press("Space");
  await fil.locator("[data-msg-document]").press("Enter");
  await fil.locator(".conv-reply-quote").click();
  await fil.locator(".conv-bubble").first().click({ button: "right" });
  await page.evaluate(id => _setMsgStatus(id, "reponse", "failed"), FIL);
  await fil.locator(".msg-st-echec").press("Enter");
  await fil.locator(".msg-st-echec").press("Space");
  await verifier(page, [["openUserProfile", PERS, "seed"], ["_playVoiceById", "aud_vocal"], ["_playVoiceById", "aud_vocal"],
    ["_cycleVoiceSpeed"], ["openFullImg", PHOTO], ["_docDownload", 'pdf "A"'], ["_jumpToMsg", MSG], ["_openMsgActions", FIL, MSG],
    ["_retryMsg", FIL, "reponse"], ["_retryMsg", FIL, "reponse"]], "#convFpThread");
  await tete.locator(".conv-fp-back").click();
  await expect(page.locator("#conv-fullpage")).not.toHaveClass(/active/);
});

test("menu du message, réponse, transfert et changement de destinataire", async ({ page }) => {
  await page.evaluate(async id => {
    __observer("_forwardTo", "_reactAndClose", "reportMessage", "_copyMsg", "_demanderSuppressionMsg");
    await openConversation(id);
  }, FIL);
  const menu = page.locator("#modalContent");
  const ouvrir = () => page.evaluate(([c, m]) => _openMsgActions(c, m), [FIL, MSG]);
  await ouvrir();
  await menu.locator("[data-msg-reaction]").first().press("Space");
  for (const action of ["signaler", "copier", "supprimer"]) {
    await ouvrir();
    await menu.locator(`[data-msg-action="${action}"]`).click();
  }
  await verifier(page, [["_reactAndClose", FIL, MSG, "❤️"], ["reportMessage", FIL, MSG], ["_copyMsg", FIL, MSG],
    ["_demanderSuppressionMsg", FIL, MSG]], "#modalContent");
  await menu.locator('[data-msg-action="repondre"]').press("Enter");
  await expect(page.locator("#convReplyBar")).toContainText("Bonjour");
  await page.locator(".conv-reply-annuler").click();
  await expect(page.locator("#convReplyBar")).toHaveCount(0);
  await ouvrir();
  await menu.locator('[data-msg-action="transferer"]').click();
  const ligne = menu.locator("[data-msg-destinataire]");
  await expect(ligne).toHaveCount(1);
  await ligne.press("Enter");
  await menu.locator("[data-msg-changer]").click();
  await expect(ligne).toHaveAttribute("data-msg-destinataire", "prive");
  await ligne.click();
  await menu.locator("[data-msg-transferer]").click();
  await verifier(page, [["_forwardTo", "prive"]], "#modalContent");
});

test("recherche de destinataire, fermeture et réouverture sans anciens écouteurs", async ({ page }) => {
  await page.evaluate(() => {
    __observer("startDirectMessage");
    openNewMessage();
    openNewMessage();
  });
  const champ = page.locator("#_nmSearch");
  await expect(champ).toBeFocused();
  await expect(page.locator("#_nmResults ._nm-row")).toHaveCount(1);
  await champ.fill("Ana");
  await expect(page.locator("#_nmResults ._nm-row")).toHaveCount(1);
  await page.locator("#_nmResults ._nm-row").press("Enter");
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  await page.evaluate(() => searchUsers("Ana"));
  const resultat = page.locator("#msgUserResults .msg-user-result-row");
  await expect(resultat).toHaveCount(1);
  await resultat.evaluate(el => el.click());
  await page.evaluate(() => {
    // Une ligne identique, hors des résultats, ne porte pas la commande.
    for (const nom of ["._nm-row", ".msg-user-result-row", ".msg-card", ".msg-avatar"]) {
      const copie = document.querySelector(nom).cloneNode(true);
      document.body.appendChild(copie);
      copie.click();
      copie.remove();
    }
  });
  await verifier(page, [["startDirectMessage", PERS, NOM, "🌊", "#123456", PHOTO], ["startDirectMessage", PERS, NOM, "🌊", "#123456", PHOTO]],
    "#_nmSearch, #_nmResults, #msgUserResults");
});

test("profil visité, retour à la liste, photo, suivi, activités et bobines", async ({ page }) => {
  await page.evaluate(async ({ pers, photo }) => {
    __observer("openFollowersList", "openFollowingList", "toggleFollowUser", "openEventDetails", "ouvrirBobineDepuisProfil", "startDirectMessage");
    window.openFullImg = (url, el) => __gestes.push(["photo", url, el === document.activeElement]);
    window.openVisitedProfileMenu = (ev, id, nom) => __gestes.push(["menu", id, nom, ev.currentTarget.classList.contains("profile-dots-btn")]);
    state.seed.events = [{ id: "sortie d'Ana", organizerId: pers, title: "Sortie", coverUrl: photo, date: Date.now() + 86400000 }];
    await openUserProfile(pers, "liste-abonnes|origine");
    window._visited.posts = [{ id: "bobine d'Ana", isReel: true, image: photo, authorId: pers }];
  }, { pers: PERS, photo: PHOTO });
  const modal = page.locator("#modalContent");
  await modal.locator(".profil-retour-liste").press("Enter");
  await modal.locator(".profile-dots-btn").click();
  await modal.locator(".main-profile-avatar-wrap .profile-photo-open").press("Enter");
  await modal.locator('[data-visite-liste="abonnes"]').press("Space");
  await modal.locator('[data-visite-liste="abonnements"]').press("Enter");
  await modal.locator("#visitedProfileActions [data-follow-uid]").click();
  await modal.locator('[data-vtab="bobines"]').click();
  await modal.locator("[data-visite-bobine]").press("Enter");
  await modal.locator('[data-v9-vtab="activite"]').click();
  await expect(modal.locator("#visitedEvents")).toBeVisible();
  const img = modal.locator("[data-visite-couverture]");
  await img.dispatchEvent("error");
  await expect(img).toBeHidden();
  await modal.locator("[data-visite-activite]").press("Enter");
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  await verifier(page, [["openFollowersList", "origine"], ["menu", PERS, NOM, true], ["photo", PHOTO, true],
    ["openFollowersList", PERS], ["openFollowingList", PERS], ["toggleFollowUser", PERS, NOM], ["ouvrirBobineDepuisProfil", "bobine d'Ana"],
    ["openEventDetails", "sortie d'Ana"]], "#visitedTabs, #visitedEvents, #visitedSections, #visitedContent, #visitedProfileActions, .profile-photo-open, .profil-retour-liste");
  await page.evaluate(id => openUserProfile(id, "liste-abonnements|origine"), PERS);
  await modal.locator(".profil-retour-liste").click();
  await modal.locator("[data-visite-message]").click();
  expect(await page.evaluate(() => window._convOrigineProfilId)).toBe(PERS);
  await verifier(page, [["openFollowingList", "origine"], ["startDirectMessage", PERS, NOM, "🌊", "#123456", PHOTO]], "#visitedProfileActions");
});

test("blocage, indisponibilité et signalement, seuls les boutons de la fenêtre active répondent", async ({ page }) => {
  await page.evaluate(async id => {
    __observer("unblockUser");
    state.user.blocked = [id];
    openBlockedList();
    renderBlockedList();
  }, PERS);
  const modal = page.locator("#modalContent");
  const debloquer = modal.locator(".bloque-debloquer");
  await debloquer.click();
  await modal.locator("[data-bloques-fermer]").click();
  await debloquer.evaluate(el => el.click());
  await verifier(page, [["unblockUser", PERS, NOM]], "#modalContent");
  await page.evaluate(id => openUserProfile(id), PERS);
  await modal.locator("[data-visite-debloquer]").click();
  await verifier(page, [["unblockUser", PERS, NOM]], "#visitedProfileActions");
  await page.evaluate(id => {
    window._profilIndisponiblePourMoi = async () => true;
    return openUserProfile(id);
  }, PERS);
  await modal.locator("[data-profil-indisponible]").click();
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  await page.evaluate(() => {
    window.__motif1 = _demanderMotifSignalement("un message");
    window.__ancien = document.querySelector("[data-signalement-valider]");
    window.__motif2 = _demanderMotifSignalement("un autre message");
    __ancien.click();
  });
  expect(await page.evaluate(() => __motif1)).toBeNull();
  const champ = modal.locator("#signalementMotif");
  await champ.fill("ab");
  await modal.locator("[data-signalement-valider]").click();
  await expect(champ).toBeFocused();
  await champ.fill("  Motif fictif  ");
  await modal.locator("[data-signalement-valider]").click();
  expect(await page.evaluate(() => __motif2)).toBe("Motif fictif");
  await page.evaluate(() => { window.__motif3 = _demanderMotifSignalement("un message"); });
  await modal.locator("[data-signalement-annuler]").press("Enter");
  expect(await page.evaluate(() => __motif3)).toBeNull();
  await verifier(page, [], "#modalContent");
});

test("lien d’activité et groupe, un seul geste par cible imbriquée", async ({ page }) => {
  const id = "musique_123";
  await page.evaluate(async ({ id, photo }) => {
    __observer("openEventDetails", "showGroupMembers");
    state.seed.events = [{ id, title: "Sortie", coverUrl: photo, date: Date.now() + 86400000 }];
    getConversations().push({ id: "evgrp_" + id, isGroup: true, groupName: "Sortie", userIds: [], messages: [] });
    await openConversation("evgrp_" + id);
  }, { id, photo: PHOTO });
  const tete = page.locator("#convFpHead");
  await tete.locator(".conv-fp-head-avatar-activite").press("Enter");
  await tete.locator(".conv-fp-lien-activite").press("Space");
  await tete.locator(".conv-fp-head-info").press("Enter");
  await verifier(page, [["openEventDetails", id], ["openEventDetails", id], ["showGroupMembers", "evgrp_" + id]], "#convFpHead");
});
