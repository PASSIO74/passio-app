// ══════════════════════════════════════════════════════════════════════════
// LA BULLE DU FIL PORTE LA PHOTO DE LA PASSION (2026-12-01, revu 2026-12-02)
// ──────────────────────────────────────────────────────────────────────────
// 2026-12-01 — Benjamin : « Affiche la photo que j'ai mis dans test 3 sur la
// bulle de passion, elle apparaît dans le profil mais pas dans le fil. » Le
// rail du Fil ne lisait que le catalogue ; règle d'alors : la photo posée par
// l'utilisateur gagne, au Fil comme au Profil.
//
// 2026-12-02 — Benjamin : « associer une photo à une bulle et que tout le monde
// voie la même ». La photo d'une bulle est désormais PARTAGÉE
// (`passionPhotoPartagee`, app-02) : la photo personnelle n'est plus lue, et le
// Fil comme le Profil montrent la même image. La règle du 12-01 survit SOUS LA
// COUPURE (`passio_photo_passion_partagee_v1 = "0"`), verrouillée ici aussi.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const PHOTO = "https://example.supabase.co/storage/v1/object/public/media/passion_photos/pp_2.jpg";

function etat() {
  return {
    onboarded: true, landingSeen: true, tourSeen: true,
    user: {
      name: "Benjamin", birthYear: 1990, isMinor: false,
      currentProfileId: "pp_1",
      profiles: [
        { id: "pp_1", name: "Benjamin", passion: "musique", emoji: "🎵", createdAt: 2 },
        { id: "pp_2", name: "Benjamin", passion: "cuisine", emoji: "🍳", createdAt: 3, photoUrl: PHOTO },
      ],
      drafts: [], likedPosts: [], joinedEvents: [], seenStories: [], customPassions: [],
      following: [], general: { username: "Benjamin" },
    },
    userPosts: [], userEvents: [], notifications: [],
    currentMood: "all",
    selectedFeedPassions: ["musique", "cuisine"],
    feedInterestsMigrated: true, feedFollowingOn: true,
  };
}

async function lireBulles(page, coupure) {
  return page.evaluate((coupure) => {
    if (coupure) localStorage.setItem("passio_photo_passion_partagee_v1", "0");
    window.supaLoadPosts = async () => [];
    window.supaSaveUserState = async () => {};
    window.supaSavePassionState = async () => {};
    const rail = document.getElementById("profileStrip");
    if (rail) rail._lastHtml = null;
    goTo("feed");
    renderProfileStrip();
    const lire = (k) => {
      const img = document.querySelector('#profileStrip [data-passion-tile="' + k + '"] img.profile-tile-photo');
      // `src` pour une URL Storage publique ; `data-pmp-src` pour un média privé
      // (`passioMediaProteges.attributImage`, app-02).
      return img ? (img.getAttribute("src") || img.getAttribute("data-pmp-src") || "") : null;
    };
    return { cuisine: lire("cuisine"), musique: lire("musique") };
  }, coupure);
}

test("la bulle du Fil porte la photo PARTAGÉE de la passion, pas la photo personnelle", async ({ page }) => {
  await bootOnboarded(page, null, 3, { state: etat() });
  const res = await lireBulles(page, false);
  expect(res.cuisine, "la bulle « cuisine » du Fil porte une image").not.toBeNull();
  expect(res.cuisine).toMatch(/\/img\/passions\/cuisine\.webp$/);
  expect(res.cuisine).not.toContain("passion_photos/pp_2");
  expect(res.musique).toMatch(/\/img\/passions\/musique\.webp$/);
});

test("sous la coupure : la photo posée sur une passion s'affiche sur sa bulle du Fil", async ({ page }) => {
  await bootOnboarded(page, null, 3, { state: etat() });
  const res = await lireBulles(page, true);
  expect(res.cuisine, "la bulle « cuisine » du Fil porte une image").not.toBeNull();
  expect(res.cuisine).toContain("passion_photos/pp_2");
  // Sans photo perso, l'illustration du catalogue reste (ordre des replis).
  expect(res.musique, "la bulle « musique » garde l'illustration du catalogue").not.toBeNull();
  expect(res.musique).not.toContain("passion_photos/");
});
