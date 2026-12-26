// ============================================================================
// PLUS AUCUN BADGE DANS L'APP (pastille : 2026-08-31 ; moteur : 2026-12-26)
// ----------------------------------------------------------------------------
// La médaille du profil était partie avec le système de points, mais le moteur
// de badges tournait encore : il écrivait « Badge débloqué : Organisateur » dans
// la cloche, pour un système que plus aucun écran ne montrait. Benjamin :
// « Pourquoi il y a des badges ? Le système n'existe plus. »
// Ce fichier défend le retrait ENTIER : affichage, moteur, annonces stockées.
// ============================================================================
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const BADGE = { id: "x_badge", kind: "local", fromId: "me", html: true, unread: true, createdAt: Date.now(),
  emoji: "🎪", text: "Badge débloqué : <b>Organisateur</b> — Créer un événement" };
const RAPPEL = { id: "x_rappel", kind: "local", fromId: "me", html: true, unread: true, createdAt: Date.now(),
  emoji: "⏰", text: "Rappel : <b>Badge débloqué : la soirée</b> demain à 10:00" };
const AUTRUI = { id: "x_autrui", kind: "comment", fromId: "u_autre", unread: true, createdAt: Date.now(),
  emoji: "💬", text: "Badge débloqué : <b>bravo</b>" };

test.describe("plus aucun badge", () => {
  test("le profil n'a ni médaille ni rangée, et se rend sans exception", async ({ page }) => {
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await bootOnboarded(page);
    await page.evaluate(() => { goTo("profiles"); renderMainProfile(); renderMainProfile(); });
    await expect(page.locator("#mainProfileCard")).toBeVisible();
    await expect(page.locator("#mainProfileBadges, #profileBadgeCount, .profile-chips-row")).toHaveCount(0);
    expect(await page.locator("#mainProfileCard").innerText()).not.toContain("🏅");
    expect(erreurs).toEqual([]);
  });

  test("le moteur est parti, et pointer son arrivée n'annonce aucun badge", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      const moi = MY_UID || "me";
      // De quoi gagner « Organisateur » avec l'ancien moteur.
      const ev = { id: "ev_badge", title: "Atelier test", passion: "cuisine", date: Date.now() - 600000,
        time: "18:00", city: "Lyon", attendees: [moi], organizerId: moi, desc: "" };
      state.userEvents = [ev];
      state.user.joinedEvents = ["ev_badge"];
      _checkInViaCode(ev);
      return {
        pointe: _hasCheckedIn(ev),
        restes: ["PASSIO_BADGES", "myEngagementStats", "myBadges", "myBadgeCount", "_announceNewBadges",
          "_seedBadgesSeen", "openBadgesSheet"].filter((n) => typeof window[n] !== "undefined"),
      };
    });
    expect(r.pointe, "prémisse : le pointage a bien eu lieu").toBe(true);
    expect(r.restes).toEqual([]);
    await page.waitForTimeout(1200); // l'ancien moteur annonçait par minuteur
    expect(await page.evaluate(() => state.notifications.filter((n) => /Badge débloqué/.test(n.text)).length)).toBe(0);
  });

  test("les annonces déjà stockées partent au chargement ; rappels et contenu d'autrui restent", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(([b, ra, au]) => {
      const brut = JSON.parse(localStorage.getItem(STATE_KEY));
      brut.notifications = [b, ra, au];
      brut.user.badgesSeen = ["host"];
      localStorage.setItem(STATE_KEY, JSON.stringify(brut));
      const lu = loadState();
      const envoi = stripLegacyEconomy({ notifications: [b, ra, au], user: { badgesSeen: ["host"] } });
      return { lu: lu.notifications.map((n) => n.id), vus: "badgesSeen" in lu.user,
        envoi: envoi.notifications.map((n) => n.id), envoiVus: "badgesSeen" in envoi.user };
    }, [BADGE, RAPPEL, AUTRUI]);
    expect(r).toEqual({ lu: ["x_rappel", "x_autrui"], vus: false, envoi: ["x_rappel", "x_autrui"], envoiVus: false });
  });
});
