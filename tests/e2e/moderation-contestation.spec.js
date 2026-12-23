// Agent de modération (2026-12-23) — côté membre : lire une décision, contester un masquage.
//
// Avant : toucher une notification `moderation` affichait un toast, toujours le
// même (« la publication concernée a été retirée »), même pour un simple masquage,
// même pour le signalant. La décision se lit désormais dans sa fenêtre, et un
// MASQUAGE se conteste d'un toucher (`contester_masquage`, vérifié côté serveur).
//   ① un masquage posé par l'agent : le texte du serveur, le bouton « Contester » ;
//   ② contester : l'appel part avec la cible, le verdict est LU (true → confirmé) ;
//   ③ le serveur dit non (déjà contestée, déjà tranchée) : dit, sans faux succès ;
//   ④ une panne : rien n'est annoncé, le bouton est rendu ;
//   ⑤ ce qui ne se conteste pas (signalant, rétablissement, suspension) n'a pas de bouton ;
//   ⑥ un texte hostile dans la notification reste du texte ;
//   ⑦ l'ancien masquage après signalements (`n_m_<empreinte>`) se conteste aussi.
// Réinjections éprouvées : retirer le branchement `moderation` d'`openNotifTarget` → ① rougit ;
// lire `r.data` sans `=== true` → ③ rougit ; ne pas rendre le bouton après une panne → ④ rougit.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID_MOI = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";
const H = "0123456789abcdef0123";
const NOTIFS = [
  { id: "n_m_a_" + H, kind: "moderation", refId: "c_42", text: "Ton commentaire a été masqué automatiquement : insultes ou harcèlement. Il reste visible pour toi seulement. Si c'est une erreur, touche ce message pour contester : une personne relira. Tu as 30 jours." },
  { id: "n_m_" + H, kind: "moderation", refId: "p_7", text: "Ta publication a été masquée après plusieurs signalements, le temps d'une vérification. Elle reste visible pour toi." },
  { id: "n_m_s_" + H, kind: "moderation", refId: "r_9", text: "Ton signalement a été examiné : le contenu a été masqué. Merci de ta vigilance." },
  { id: "n_m_r_" + H, kind: "moderation", refId: "c_42", text: "Ton commentaire est de nouveau visible de tous : après relecture, rien ne justifiait de l'avoir masqué. Désolé pour la gêne." },
  { id: "n_susp_3f2a9c64_x", kind: "moderation", refId: null, text: "Ton compte est suspendu 3 jours." },
  { id: "n_m_a_ffffffffffffffffffff", kind: "moderation", refId: "c_h", text: "Masqué <img src=x onerror=\"window.__xss=1\"> <b onclick=\"window.__xss=2\">gras</b>" },
];

async function banc(page) {
  await page.route(/supabase\.co/, (route) => route.abort());
  await page.addInitScript((u) => { localStorage.setItem("passio_uid", u); }, UID_MOI);
  await bootOnboarded(page, null, 1, { sansIsolationDesDonnees: true });
  await page.evaluate((notifs) => {
    window._supaReal = true;
    window.__toasts = []; window.toast = (t) => window.__toasts.push(String(t));
    window.__rpc = []; window.__reponse = { data: true, error: null };
    // Le client de la base, doublé : seul `rpc` est attendu ici.
    supa = { rpc: async (nom, args) => { window.__rpc.push({ nom, args }); if (window.__reponse === "leve") throw new Error("réseau"); return window.__reponse; } };
    const t = Date.now();
    state.notifications = notifs.map((n, i) => ({ ...n, unread: true, fromSupabase: true, createdAt: t - i * 1000, emoji: "🛡️" }));
  }, NOTIFS);
}
const ouvrir = (page, id) => page.evaluate((i) => { clickNotif(i); }, id);
const fenetre = (page) => page.evaluate(() => ({
  ouverte: document.getElementById("modalBackdrop").classList.contains("active"),
  texte: (document.getElementById("moderationTexte") || {}).textContent || null,
  contester: !!document.getElementById("moderationContester"),
  fermer: !!document.getElementById("moderationFermer"),
}));

test.describe("agent de modération — lire une décision, contester un masquage", () => {
  test("① un masquage posé par l'agent s'ouvre dans sa fenêtre, avec « Contester »", async ({ page }) => {
    await banc(page);
    await ouvrir(page, NOTIFS[0].id);
    const f = await fenetre(page);
    expect(f).toEqual({ ouverte: true, texte: NOTIFS[0].text, contester: true, fermer: true });
    expect(await page.evaluate(() => window.__toasts)).toEqual([]);
    expect(await page.evaluate((id) => state.notifications.find((n) => n.id === id).unread, NOTIFS[0].id)).toBe(false);
    await page.click("#moderationFermer");
    expect((await fenetre(page)).ouverte).toBe(false);
    expect(await page.evaluate(() => window.__rpc)).toEqual([]);
  });

  test("② contester : la cible part au serveur, le verdict lu confirme", async ({ page }) => {
    await banc(page);
    await ouvrir(page, NOTIFS[0].id);
    await page.click("#moderationContester");
    await expect.poll(() => page.evaluate(() => window.__toasts)).toEqual(["Contestation envoyée : une personne va relire"]);
    expect(await page.evaluate(() => window.__rpc)).toEqual([{ nom: "contester_masquage", args: { p_id: "c_42" } }]);
    expect((await fenetre(page)).ouverte).toBe(false);
  });

  test("③ le serveur dit non : c'est dit, sans faux succès", async ({ page }) => {
    await banc(page);
    for (const reponse of [{ data: false, error: null }, { data: null, error: null }, { data: "true", error: null }]) {
      await page.evaluate((r) => { window.__reponse = r; window.__toasts = []; }, reponse);
      await ouvrir(page, NOTIFS[0].id);
      await page.click("#moderationContester");
      await expect.poll(() => page.evaluate(() => window.__toasts)).toEqual(["Cette décision ne se conteste plus ici : écris à l'équipe depuis « Aide et retour »"]);
    }
  });

  test("④ une panne ou un refus de la base : rien n'est annoncé, le bouton est rendu", async ({ page }) => {
    await banc(page);
    for (const reponse of [{ data: null, error: { code: "42501", message: "permission denied" } }, "leve"]) {
      await page.evaluate((r) => { window.__reponse = r; window.__toasts = []; }, reponse);
      await ouvrir(page, NOTIFS[0].id);
      await page.click("#moderationContester");
      await expect.poll(() => page.evaluate(() => window.__toasts)).toEqual(["Contestation non envoyée — réessaie"]);
      expect(await page.evaluate(() => document.getElementById("moderationContester").disabled)).toBe(false);
      expect((await fenetre(page)).ouverte).toBe(true);
      await page.click("#moderationFermer");
    }
    // La fonction n'existe pas encore côté serveur (le client est servi AVANT la migration) : « réessaie »
    // serait un mensonge. C'est dit, et la fenêtre se ferme.
    for (const code of ["PGRST202", "42883"]) {
      await page.evaluate((c) => { window.__reponse = { data: null, error: { code: c, message: "Could not find the function public.contester_masquage" } }; window.__toasts = []; }, code);
      await ouvrir(page, NOTIFS[0].id);
      await page.click("#moderationContester");
      await expect.poll(() => page.evaluate(() => window.__toasts)).toEqual(["La contestation n'est pas encore ouverte ici : écris à l'équipe depuis « Aide et retour »"]);
      await expect.poll(async () => (await fenetre(page)).ouverte).toBe(false);
    }
    // Sans connexion au serveur : rien ne part.
    await page.evaluate(() => { window._supaReal = false; window.__rpc = []; window.__toasts = []; });
    await ouvrir(page, NOTIFS[0].id);
    await page.click("#moderationContester");
    expect(await page.evaluate(() => [window.__rpc.length, window.__toasts])).toEqual([0, ["Connexion requise"]]);
  });

  test("⑤ signalant, rétablissement, suspension : la décision se lit, sans bouton de contestation", async ({ page }) => {
    await banc(page);
    for (const n of [NOTIFS[2], NOTIFS[3], NOTIFS[4]]) {
      await ouvrir(page, n.id);
      expect(await fenetre(page), n.id).toEqual({ ouverte: true, texte: n.text, contester: false, fermer: true });
      await page.click("#moderationFermer");
    }
    expect(await page.evaluate(() => [window.__rpc.length, window.__toasts.length])).toEqual([0, 0]);
  });

  test("⑥ un texte hostile dans la notification reste du texte", async ({ page }) => {
    await banc(page);
    // Le point d'entrée des notifications distantes neutralise les balises (mergeSupaNotifs) ; la fenêtre le refait.
    await ouvrir(page, NOTIFS[5].id);
    const r = await page.evaluate(() => ({
      xss: window.__xss || null,
      images: document.querySelectorAll("#moderationTexte img").length,
      gestionnaires: document.querySelectorAll("#moderationTexte [onclick]").length,
      texte: document.getElementById("moderationTexte").textContent,
    }));
    expect(r.xss).toBe(null);
    expect([r.images, r.gestionnaires]).toEqual([0, 0]);
    expect(r.texte).toContain("<img src=x");
  });

  test("⑦ l'ancien masquage après signalements se conteste par la même porte", async ({ page }) => {
    await banc(page);
    await ouvrir(page, NOTIFS[1].id);
    expect((await fenetre(page)).contester).toBe(true);
    await page.click("#moderationContester");
    await expect.poll(() => page.evaluate(() => window.__rpc)).toEqual([{ nom: "contester_masquage", args: { p_id: "p_7" } }]);
  });
});
