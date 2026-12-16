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
      { id: "n1", kind: "like", fromId: "u_photo", text: "Léa Test a aimé ton post", emoji: "❤️", createdAt: Date.now(), unread: true },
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
    return { n: rows.length, like: lire(rows[0]), rappel: lire(rows[1]), hostile: lire(rows[2]),
      attrs: hostile ? hostile.getAttributeNames() : [], xss: window.__XSS_AV };
  });
  expect(r.n).toBe(3);
  expect(r.like.avatar).toBe(true);
  expect(r.like.fond).toContain("exemple.test/a.jpg");
  expect(r.like.pastille).toBe("❤️");
  expect(r.rappel.avatar).toBe(false);
  expect(r.rappel.tuile).toBe("⏰");
  expect(r.hostile.avatar).toBe(true);
  expect(r.attrs.sort()).toEqual(["class", "style"]);
  expect(r.xss).toBe(false);
});
