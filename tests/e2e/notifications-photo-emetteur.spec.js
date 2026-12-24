// ═══════════════════════════════════════════════════════════════════════════
// Notifications : la photo de profil de la personne concernée (2026-12-16,
// demande de Benjamin). Une notification venue d'une PERSONNE montre sa photo
// (l'emoji du type passe en pastille) ; un rappel ou une suggestion, sans
// personne, garde sa tuile emoji. Une photo hostile reste confinée à l'url().
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("une notification d'une personne montre sa photo ; un rappel garde son emoji", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    window.__XSS_AV = false;
    state.seed.users.push({ id: "u_photo", name: "Léa Test", avatar: "#f97316", profileEmoji: "🌸",
      photoUrl: "https://exemple.test/a.jpg" });
    state.seed.users.push({ id: "u_hostile", name: "Hostile", avatar: "#000",
      photoUrl: "https://x.test/a.jpg') ;background:url(x);\" onmouseover=\"window.__XSS_AV=true" });
    state.notifications = [
      { id: "n1", kind: "comment", fromId: "u_photo", text: "Léa Test a commenté ton post", emoji: "💬", createdAt: Date.now(), unread: true },
      { id: "n2", kind: "local", fromId: "me", text: "Rappel : activité", emoji: "⏰", createdAt: Date.now() - 1000, unread: false },
      { id: "n3", kind: "comment", fromId: "u_hostile", text: "Hostile a commenté", emoji: "💬", createdAt: Date.now() - 2000, unread: false },
    ];
    saveState();
    openNotifications();
    await new Promise((res) => setTimeout(res, 400));
    const rows = [...document.querySelectorAll(".notif-list .notif-row")];
    const lire = (row) => {
      const av = row.querySelector(".notif-avatar .avatar");
      return {
        avatar: !!av,
        fond: av ? av.style.background : "",
        pastille: (row.querySelector(".notif-avatar-badge") || {}).textContent || null,
        tuile: (row.querySelector(".notif-icon") || {}).textContent || null,
      };
    };
    const hostile = rows[2] && rows[2].querySelector(".notif-avatar .avatar");
    if (hostile) hostile.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    return { n: rows.length, commentaire: lire(rows[0]), rappel: lire(rows[1]), hostile: lire(rows[2]),
      attrs: hostile ? hostile.getAttributeNames() : [], xss: window.__XSS_AV };
  });
  expect(r.n).toBe(3);
  expect(r.commentaire.avatar).toBe(true);
  expect(r.commentaire.fond).toContain("exemple.test/a.jpg");
  expect(r.commentaire.pastille).toBe("💬");
  expect(r.rappel.avatar).toBe(false);
  expect(r.rappel.tuile).toBe("⏰");
  expect(r.hostile.avatar).toBe(true);
  expect(r.attrs.sort()).toEqual(["class", "style"]);
  expect(r.xss).toBe(false);
});

test("une notification d'ACTIVITÉ montre la photo de l'activité ; sans photo, la personne ou l'emoji", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    state.seed.events = state.seed.events || [];
    state.seed.events.push({ id: "ev_photo", title: "Atelier céramique", date: "2099-01-01", coverUrl: "https://exemple.test/ceramique.jpg" });
    state.seed.events.push({ id: "ev_nue", title: "Sans photo", date: "2099-01-01" });
    state.seed.users.push({ id: "u_orga", name: "Orga", avatar: "#7c3aed", photoUrl: "https://exemple.test/orga.jpg" });
    const t = Date.now();
    state.notifications = [
      { id: "a1", kind: "event_accepted", fromId: "u_orga", refId: "ev_photo", text: "Ta participation est confirmée.", emoji: "✨", createdAt: t, unread: false },
      { id: "a2", kind: "event_reminder", fromId: "me", refId: "ev_photo", text: "Rappel : <b>Atelier céramique</b>", html: true, emoji: "⏰", createdAt: t - 1, unread: false },
      { id: "irl_digest_2099-W01", kind: "local", fromId: "me", text: "<b>1 activité</b> cette semaine — à commencer par <b>Atelier céramique</b>", html: true, emoji: "📍", createdAt: t - 2, unread: false },
      { id: "a4", kind: "event_accepted", fromId: "u_orga", refId: "ev_nue", text: "Ta participation est confirmée.", emoji: "✨", createdAt: t - 3, unread: false },
      { id: "a5", kind: "event_reminder", fromId: "me", refId: "ev_nue", text: "Rappel", emoji: "⏰", createdAt: t - 4, unread: false },
    ];
    saveState();
    openNotifications();
    await new Promise((res) => setTimeout(res, 400));
    return [...document.querySelectorAll(".notif-list .notif-row")].map((row) => {
      const act = row.querySelector(".notif-activite-photo");
      const av = row.querySelector(".notif-avatar .avatar");
      return act ? "activite:" + (act.style.background.includes("ceramique.jpg") ? "ok" : act.style.background)
        : av ? "personne:" + (av.style.background.includes("orga.jpg") ? "ok" : av.style.background)
        : "emoji:" + ((row.querySelector(".notif-icon") || {}).textContent || "");
    });
  });
  expect(r).toEqual(["activite:ok", "activite:ok", "activite:ok", "personne:ok", "emoji:⏰"]);
});
