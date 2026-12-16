// Lot UI-3B — publication DÉJÀ reliée à une activité : « Voir la sortie » puis
// RSVP explicite dans la fiche.
//
// Ce que cette suite prouve, et rien d'autre :
//   ① une publication reliée à une activité EXISTANTE porte UN SEUL lien,
//      « Voir la sortie », et rien d'autre (pas de « À vivre en vrai », pas de
//      Passio répétée, pas de trait, pas de bouton de participation) ;
//   ② une publication SANS activité liée garde « Autour de cette passion » (UI-3A) ;
//   ③ les deux références sont couvertes : `eventId` et `sharedReelData` ;
//   ④ une activité introuvable ne produit AUCUN CTA — la publication reste nue ;
//   ⑤ le tap ouvre exactement la fiche attendue, sans créer de participation ;
//   ⑥ la fiche n'offre qu'UNE action primaire « Je participe » — ni « Peut-être »,
//      ni « Je ne participe pas », ni bloc « Choisir ma participation » ;
//   ⑦ la participation n'existe qu'après le geste explicite, via le moteur
//      historique, et se retire sans être une action primaire concurrente ;
//   ⑧ le retour rend la même publication, à la même place, même identité active ;
//   ⑨ les kill switches rendent la fiche et la carte historiques ;
//   ⑩ mobile 320 / 390 / 430 px, cibles ≥ 44 px, contraste AA sur l'action ;
//   ⑪ cohabitation par défaut avec UI-4B : depuis sa mise en ligne du
//      2026-08-28, c'est UI-4B qui sert seul l'action de la fiche, tandis que
//      le lien « Voir la sortie » du Feed reste à UI-3B.
//
// ⚠️ Lecture des coupures posées ci-dessous. Tout ce qui observe la BARRE
// D'ACTION peinte par UI-3B démarre avec `localStorage.passio_ui_4b = "0"`
// (option `killV4b` de `boot`) : UI-4B, actif par défaut, reprend sinon cette
// barre via le garde `ficheReprisParV4b()` de js/ui-v3-passerelle.js. Aucune
// assertion n'a été retirée — la surface est simplement observée seule, comme
// la convention maison l'avait déjà fait pour UI-3A.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const SEUIL_PX = 4;
const DEFILEMENT_PX = 400;

// Activités semées. Dates FUTURES : une activité terminée relève de la fiche
// historique (« Partager mon expérience »), que ce lot ne recouvre jamais.
function evenement(id, titre, extra) {
  return Object.assign({
    id, title: titre, passion: "musique", emoji: "🎸", eventType: "Jam session",
    organizerId: "u_lea", date: Date.now() + 3 * 86400000, time: "18:30",
    city: "Lyon", venue: "Café des Arts", price: 0,
    attendees: [], maybes: [], waitlist: [], desc: "Description de " + titre,
  }, extra || {});
}

function post(id, name, extra) {
  return Object.assign({
    id, authorId: "auteur_" + id, authorName: name, authorEmoji: "🎧",
    authorColor: "#7c3aed", passion: "musique", mood: "creation", type: "text",
    text: "Publication de " + name, createdAt: 9000 - id.length,
    likes: 0, comments: [],
  }, extra || {});
}

function hautCarte(page, id) {
  return page.evaluate((postId) => {
    const el = document.querySelector(`#feedList article.post[data-postid="${postId}"]`);
    return el ? Math.round(el.getBoundingClientRect().top) : null;
  }, id);
}

async function boot(page, opts = {}) {
  if (opts.killLocal) await page.addInitScript(() => localStorage.setItem("passio_ui_3", "0"));
  // Convention maison (CLAUDE.md, §UI-3B) : une suite qui observe une surface
  // désormais RECOUVERTE par un lot plus récent pose le kill switch de ce lot
  // AU BOOT, et garde toutes ses assertions ; la cohabitation par défaut est
  // prouvée à part (test « cohabitation » en fin de fichier).
  // Ici le lot recouvrant est UI-4B, ACTIF PAR DÉFAUT depuis le 2026-08-28 :
  // `ficheReprisParV4b()` (js/ui-v3-passerelle.js) rend alors la barre d'action
  // de la fiche à UI-4B, et UI-3B ne la peint PLUS JAMAIS. C'est voulu — deux
  // modules ne peuvent pas écrire la même barre. Sans cette coupure, aucun des
  // contrôles portant sur `[data-v3-rsvp*]` n'a plus d'objet à observer.
  // ⚠️ Le lien « Voir la sortie » du Feed, lui, appartient toujours à UI-3B :
  // il reste vérifié SANS aucune coupure.
  if (opts.killV4b) await page.addInitScript(() => localStorage.setItem("passio_ui_4b", "0"));
  await bootOnboarded(page, opts.errors, 1, { query: opts.query || "" });
  await page.evaluate(() => {
    // Mêmes neutralisations que la suite UI-3A : une requête de démarrage encore
    // en vol remplace `state.supabasePosts` en bloc et vide le fil semé.
    window.supaLoadPosts = async () => [];
    window.supaLoadEventPosts = async () => [];
    window.supaLoadEventComments = async () => [];
    // Aucune écriture réseau : le moteur RSVP doit rester en mode local.
    window._supaReal = false;
    // La géolocalisation est neutralisée et COMPTÉE : le moteur historique
    // repeint l'écran IRL après un RSVP, ce lot ne doit rien demander de plus.
    window.__geoCalls = 0;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition = function () { window.__geoCalls++; };
    }
  });
}

// Peuple le fil ET le catalogue d'activités, puis attend que la décoration se
// soit posée (même garde que la suite UI-3A : « 0 lien » est parfaitement stable
// tant que le scan n'a pas tourné).
async function seedFeed(page, posts, events) {
  await page.evaluate(([liste, evts]) => {
    window.__v3Tel = [];
    window.tel = window.tel || {};
    window.tel.action = function (name, meta) { window.__v3Tel.push({ name, meta }); };
    state.hintsVus = state.hintsVus || {};
    state.hintsVus.feed_auteur = true;
    state.seed.posts = [];
    state.seed.events = evts;
    state.userPosts = [];
    state.userEvents = [];
    state.supabasePosts = liste;
    state.user.joinedEvents = [];
    state.user.eventRsvp = {};
    state.user.profiles = [{ id: "pp_0", name: "Audit QA", passion: "musique", emoji: "🎵", color: "#7c3aed" }];
    _activeFeedPassions = new Set(["musique"]);
    activeFeedIntent = "for_you";
    window._feedDomSig = null;
    renderFeed();
  }, [posts, events || []]);
  await page.evaluate(() => {
    try { if (typeof fermerHint === "function") fermerHint(); } catch (e) {}
    document.querySelectorAll(".passio-hint").forEach((h) => h.remove());
  });
  await page.waitForFunction(() => {
    const l = document.getElementById("feedList");
    if (!l) return false;
    const liens = l.querySelectorAll("[data-v3-bridge]").length;
    const actif = !!(window.PassioUIV3 && window.PassioUIV3.isEnabled());
    if (actif && liens === 0) { window.__v3bStable = 0; return false; }
    const sig = l.querySelectorAll("article.post").length + ":" + liens + ":" + l.scrollHeight;
    if (window.__v3bSig === sig) { window.__v3bStable = (window.__v3bStable || 0) + 1; }
    else { window.__v3bSig = sig; window.__v3bStable = 0; }
    return window.__v3bStable >= 4;
  }, null, { timeout: 15000, polling: 100 });
}

const EVENTS = [evenement("ev_jam", "Jam acoustique")];

// Preview de validation destinée à Benjamin : la carte et la fiche sont
// interactives, mais aucune donnée de démonstration ne reste dans state.
// ⚠️ RÉGRESSION MESURÉE (ADR-011 §4). Le Fil n'admet plus une publication que
// si un critère COCHÉ la fait entrer. La carte de démonstration n'est ni suivie
// ni portée par une envie : sa seule porte est sa passion — et `demoPassion()`
// retombe sur le catalogue quand aucune passion n'est cochée. L'aperçu
// s'ouvrait alors VIDE, sans erreur ni message, de façon intermittente selon
// que le rail de passions avait déjà été peint ou non.
test("aperçu UI-3B : la carte est là même quand AUCUNE passion n'est cochée", async ({ page }) => {
  await boot(page, { killV4b: true, query: "?passio_preview=passio-ui-3b-demo" });

  // On vide la sélection par le VRAI point d'écriture (il pose le marqueur de
  // migration, donc `restoreFeedPassions` ne la remplira pas de nouveau), puis
  // on repeint : la carte de démonstration quitte le DOM, et la mutation de
  // `#feedList` réveille l'observateur d'UI-3 — exactement le chemin de prod.
  await page.evaluate(() => {
    setFeedPassions([]);
    window._feedDomSig = null;
    renderFeed();
  });

  await expect(page.locator('article.post[data-postid="__passio_ui3b_demo_post"]'))
    .toBeVisible({ timeout: 15000 });

  // Et l'aperçu ne décide rien pour l'utilisateur : la passion cochée le temps
  // du rendu est RETIRÉE, comme la publication de démonstration elle-même.
  expect(await page.evaluate(() => _activeFeedPassions.size)).toBe(0);
  expect(await page.evaluate(() =>
    (state.seed.posts || []).some((p) => p && p.id === "__passio_ui3b_demo_post"))).toBe(false);
});

test("aperçu UI-3B : une publication liée est visible sans donnée persistée", async ({ page }) => {
  // La démonstration d'UI-3B va jusqu'à SON action de fiche : on isole donc
  // UI-3B (voir l'avertissement en tête de fichier).
  await boot(page, { killV4b: true, query: "?passio_preview=passio-ui-3b-demo" });

  const carte = page.locator('article.post[data-postid="__passio_ui3b_demo_post"]');
  await expect(carte).toBeVisible();
  await expect(carte.locator("[data-v3-activity]")).toHaveAccessibleName(/^Voir la sortie /);
  expect(await carte.innerText()).not.toContain("Autour de cette passion");

  const avant = await page.evaluate(() => ({
    post: [...(state.seed.posts || []), ...(state.userPosts || []), ...(state.supabasePosts || [])]
      .some((p) => p && p.id === "__passio_ui3b_demo_post"),
    event: [...(state.seed.events || []), ...(state.userEvents || [])]
      .some((e) => e && e.id === "__passio_ui3b_demo_event"),
  }));
  expect(avant).toEqual({ post: false, event: false });

  // La preview doit être immédiatement testable, sans bulle de première visite
  // au-dessus du lien.
  await page.evaluate(() => window.PassioUIV3.dismissHint());
  await expect(page.locator(".passio-hint")).toHaveCount(0);
  // Ce scénario vérifie le branchement et la non-persistance. Le tap physique
  // est couvert séparément ; ici on évite les overlays animés globaux entre tests.
  await carte.locator("[data-v3-activity]").evaluate((el) => el.click());
  await expect(page.locator("#eventDetailPage")).toBeVisible();
  await expect(page.locator("#eventDetailHeroTitle .event-detail-title")).toHaveText("Jam acoustique");
  await expect(page.locator("#eventDetailCta [data-v3-rsvp-go]")).toHaveText("Je participe");

  await page.locator("#eventDetailCta [data-v3-rsvp-go]").evaluate((el) => el.click());
  await expect(page.locator('#eventDetailCta [data-v3-rsvp-etat="going"]')).toBeVisible();

  const apres = await page.evaluate(() => ({
    post: [...(state.seed.posts || []), ...(state.userPosts || []), ...(state.supabasePosts || [])]
      .some((p) => p && p.id === "__passio_ui3b_demo_post"),
    event: [...(state.seed.events || []), ...(state.userEvents || [])]
      .some((e) => e && e.id === "__passio_ui3b_demo_event"),
    rsvp: (state.user.eventRsvp || {})["__passio_ui3b_demo_event"] || null,
    joined: (state.user.joinedEvents || []).includes("__passio_ui3b_demo_event"),
  }));
  expect(apres).toEqual({ post: false, event: false, rsvp: null, joined: false });
});

// Quatre cas d'éligibilité en un seul fil : référence directe, référence
// partagée, activité introuvable, et aucune activité (UI-3A).
const POSTS = [
  post("p_direct", "Alice", { eventId: "ev_jam" }),
  post("p_share", "Bruno", { sharedReelData: { kind: "event", id: "ev_jam", title: "Jam acoustique", date: Date.now() + 3 * 86400000, passion: "musique", city: "Lyon" } }),
  post("p_perdu", "Carla", { eventId: "ev_supprime" }),
  post("p_libre", "Diane"),
];

// ── ① + ② + ③ + ④ Éligibilité et contrat visuel de la carte ────────────────
test("publication reliée : un seul CTA « Voir la sortie », et rien d'autre", async ({ page }) => {
  const errors = { js: [], console: [], network: [] };
  await boot(page, { errors });
  await seedFeed(page, POSTS, EVENTS);

  // ③ Les deux références mènent à la même activité, par une porte unique.
  // 2026-11-15 (Benjamin) : le partage n'a plus de lien en bas — sa carte
  // (rectangle orange) EST la porte, et porte les attributs du lien.
  {
    const carte = page.locator('article.post[data-postid="p_share"]');
    await expect(carte.locator("[data-v3-activity]")).toHaveCount(1);
    await expect(carte.locator(".post-activite")).toHaveAttribute("data-v3-activity", "ev_jam");
    await expect(carte.locator(".post-activite")).toHaveAccessibleName("Voir la sortie Jam acoustique");
    await expect(carte.locator("[data-v3-bridge]")).toHaveCount(0);
    expect(await carte.innerText()).not.toContain("Voir la sortie");
    await expect(carte.locator("[data-v3-tempt]")).toHaveCount(0);
    await expect(carte.locator("[data-v3-rsvp-go]")).toHaveCount(0);
  }
  for (const id of ["p_direct"]) {
    const carte = page.locator(`article.post[data-postid="${id}"]`);
    await expect(carte.locator("[data-v3-activity]")).toHaveCount(1);
    // 2026-12-15 (Benjamin) : le lien devient une carte qui DIT quelle sortie.
    await expect(carte.locator("[data-v3-activity]")).toHaveAccessibleName("Voir la sortie Jam acoustique");
    await expect(carte.locator("[data-v3-activity]")).toHaveAttribute("data-v3-activity", "ev_jam");
    await expect(carte.locator("[data-v3-activity] .v3-sortie-titre")).toHaveText("Jam acoustique");
    await expect(carte.locator("[data-v3-activity] .v3-sortie-ou")).toHaveText("Lyon");
    await expect(carte.locator("[data-v3-activity] .v3-sortie-etat")).toHaveText("Sortie à venir");
    // Auteur ≠ organisateur, sortie à venir : bandeau « À propos d'une sortie ».
    await expect(carte.locator("[data-v3-contexte]")).toHaveText("À propos d'une sortie");

    // ① La ligne basse ne porte QUE ce bouton : un seul enfant.
    const ligne = carte.locator("[data-v3-bridge]");
    expect(await ligne.evaluate((el) => el.children.length)).toBe(1);
    await expect(ligne.locator(".v3-bridge-trace")).toHaveCount(0);
    await expect(ligne.locator(".v3-bridge-passion")).toHaveCount(0);
    // Ni « Autour de cette passion » (UI-3A), ni bouton de participation.
    await expect(carte.locator("[data-v3-tempt]")).toHaveCount(0);
    await expect(carte.locator("[data-v3-rsvp-go]")).toHaveCount(0);
  }

  // Le partage d'événement conserve son aperçu historique dans le DOM pour le
  // kill switch, mais il est invisible : une seule porte reste à l'écran.
  const partagee = page.locator('article.post[data-postid="p_share"]');
  const apercuHistorique = partagee.locator(".post-vlog-card");
  await expect(apercuHistorique).toHaveCount(1);
  // 2026-11-14 (Benjamin) : la sous-carte est devenue la MISE EN AVANT de
  // l'activité — visible, avec le bloc date corail, sans second bouton « Voir ».
  await expect(apercuHistorique).toBeVisible();
  await expect(apercuHistorique.locator(".post-activite-tuile")).toBeVisible();
  await expect(apercuHistorique.locator(".btn")).toHaveCount(0);
  await expect(partagee.locator("[data-v3-activity]")).toBeVisible();

  // ① Aucun des libellés écartés par Benjamin n'apparaît dans le fil.
  const fil = await page.locator("#feedList").innerText();
  expect(fil).not.toContain("À vivre en vrai");
  expect(fil).not.toContain("Je participe");
  expect(fil).not.toContain("Je viens");

  // ④ Activité introuvable : aucun CTA, la publication reste visible et nue.
  const perdu = page.locator('article.post[data-postid="p_perdu"]');
  await expect(perdu).toBeVisible();
  await expect(perdu.locator("[data-v3-bridge]")).toHaveCount(0);
  await expect(perdu).not.toHaveAttribute("data-v3-decore", "1");
  expect(await perdu.innerText()).not.toContain("Voir la sortie");

  // ② Une publication sans activité liée garde exactement l'acquis UI-3A.
  const libre = page.locator('article.post[data-postid="p_libre"]');
  await expect(libre.locator("[data-v3-tempt]")).toHaveText("Autour de cette passion");
  await expect(libre.locator("[data-v3-activity]")).toHaveCount(0);

  // Coupure immédiate : l'ancienne sous-carte revient et le lien UI-3B part,
  // sans rechargement ni reconstruction du Feed.
  await page.evaluate(() => { window.PASSIO_UI_3 = false; window.PassioUIV3.apply(); });
  await expect(apercuHistorique).toBeVisible();
  await expect(partagee.locator("[data-v3-activity]")).toHaveCount(0);
  await expect(apercuHistorique.locator(".post-activite-tuile")).toBeVisible();

  expect(errors.js, "exceptions JS").toEqual([]);
});

test("deux messages directs ouvrent une sortie hors du catalogue après une seule lecture", async ({ page }) => {
  await boot(page);
  const lien = { eventId: "ev_ancienne", mood: "irl", fromSupabase: true };
  await seedFeed(page, [post("p_un", "Alice", lien), post("p_deux", "Bruno", lien), post("p_libre", "Diane")], []);
  const appels = await page.evaluate(() => {
    window._supaReal = true;
    const ids = [];
    window.supaLoadEvents = (auteur, id) => {
      ids.push([auteur, id]);
      return new Promise(resolve => { window.__rendreSortie = resolve; });
    };
    PassioUIV3.decorateFeed();
    PassioUIV3.decorateFeed();
    return ids;
  });
  expect(appels).toEqual([[null, "ev_ancienne"]]);
  await page.evaluate(ev => window.__rendreSortie([ev]), evenement("ev_ancienne", "Une balade ancienne"));
  await expect(page.locator('#feedList [data-v3-activity="ev_ancienne"]')).toHaveCount(2);
  await page.locator('article[data-postid="p_deux"] [data-v3-activity]').click();
  await expect(page.locator("#eventDetailHeroTitle")).toContainText("Une balade ancienne");
});

test("une lecture tardive ou refusée ne révèle aucune sortie au compte suivant", async ({ page }) => {
  await boot(page);
  const lien = { eventId: "ev_privee", mood: "irl", fromSupabase: true };
  await seedFeed(page, [post("p_prive", "Alice", lien), post("p_libre", "Diane")], []);
  const resultat = await page.evaluate(async ev => {
    window._supaReal = true;
    let terminer;
    const comptes = [];
    window.supaLoadEvents = (auteur, id) => {
      comptes.push([MY_UID, id]);
      return new Promise(resolve => { terminer = resolve; });
    };
    const premier = MY_UID;
    PassioUIV3.decorateFeed();
    MY_UID = "autre_compte";
    terminer([ev]);
    await Promise.resolve();
    PassioUIV3.decorateFeed();
    terminer([]);
    await Promise.resolve();
    PassioUIV3.decorateFeed();
    return { premier, comptes, enCache: !!_findCanonicalEvent(ev.id) };
  }, evenement("ev_privee", "Sortie privée"));
  expect(resultat.comptes).toEqual([[resultat.premier, "ev_privee"], ["autre_compte", "ev_privee"]]);
  expect(resultat.enCache).toBe(false);
  await expect(page.locator('article[data-postid="p_prive"] [data-v3-activity]')).toHaveCount(0);
});

// ── ⑤ + ⑥ Le tap ouvre la fiche, sans rien écrire ──────────────────────────
test("« Voir la sortie » ouvre la fiche attendue, sans aucun RSVP", async ({ page }) => {
  await boot(page, { killV4b: true });
  await seedFeed(page, POSTS, EVENTS);

  await page.locator('article.post[data-postid="p_direct"] [data-v3-activity]').click();

  const fiche = page.locator("#eventDetailPage");
  await expect(fiche).toBeVisible();
  // Exactement l'activité liée — aucun basculement silencieux.
  expect(await page.evaluate(() => window._openEventDetailId)).toBe("ev_jam");
  await expect(page.locator("#eventDetailHeroTitle .event-detail-title")).toHaveText("Jam acoustique");
  // Informations sûres, servies par le moteur existant.
  const corps = await page.locator("#eventDetailContent").innerText();
  expect(corps).toContain("Lyon");
  expect(corps).toContain("Description de Jam acoustique");

  // ⑥ Une seule action primaire, et pas l'ombre des deux autres états.
  const cta = page.locator("#eventDetailCta");
  await expect(cta.locator("[data-v3-rsvp-go]")).toHaveCount(1);
  await expect(cta.locator("[data-v3-rsvp-go]")).toHaveText("Je participe");
  const texteCta = await cta.innerText();
  expect(texteCta).not.toContain("Peut-être");
  expect(texteCta).not.toContain("Je ne participe pas");
  expect(texteCta).not.toContain("Je ne peux pas");
  expect(texteCta).not.toContain("Choisir ma participation");
  // Le CTA historique n'est plus là en doublon.
  expect(texteCta).not.toContain("Rejoindre");
  // Aucune feuille de choix à trois états n'a été ouverte.
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);

  // ⑤ Rien n'a été écrit par la simple ouverture.
  expect(await page.evaluate(() => ({
    joined: (state.user.joinedEvents || []).length,
    rsvp: Object.keys(state.user.eventRsvp || {}).length,
    inscrits: (_findCanonicalEvent("ev_jam").attendees || []).length,
  }))).toEqual({ joined: 0, rsvp: 0, inscrits: 0 });

  // ⑫ Télémétrie : métadonnées techniques seulement, aucun texte libre.
  const tel = await page.evaluate(() => window.__v3Tel);
  const ouverture = tel.find((e) => e.name === "ui_v3b_open_event");
  expect(ouverture).toBeTruthy();
  expect(Object.keys(ouverture.meta).sort()).toEqual(["src", "v"]);
  expect(ouverture.meta.src).toBe("direct");
});

// ── ⑦ La participation : un geste explicite, le moteur historique ──────────
test("« Je participe » n'écrit qu'au geste explicite, via le moteur historique", async ({ page }) => {
  await boot(page, { killV4b: true });
  await seedFeed(page, POSTS, EVENTS);

  await page.locator('article.post[data-postid="p_share"] [data-v3-activity]').click();
  await expect(page.locator("#eventDetailPage")).toBeVisible();
  expect(await page.evaluate(() => myRsvp("ev_jam"))).toBeNull();

  await page.locator("#eventDetailCta [data-v3-rsvp-go]").click();

  // Le moteur historique a fait son travail : mémoire locale, liste d'inscrits,
  // et compatibilité `joinedEvents` — rien n'a été redéveloppé ici.
  await expect(page.locator('#eventDetailCta [data-v3-rsvp-etat="going"]')).toBeVisible();
  await expect(page.locator("#eventDetailCta [data-v3-rsvp-etat]")).toHaveText("✓ Je participe");
  expect(await page.evaluate(() => myRsvp("ev_jam"))).toBe("going");
  expect(await page.evaluate(() => (state.user.joinedEvents || []).includes("ev_jam"))).toBe(true);
  expect(await page.evaluate(() => (_findCanonicalEvent("ev_jam").attendees || []).length)).toBe(1);

  // L'état confirmé n'est PAS une bascule : plus d'action primaire concurrente.
  await expect(page.locator("#eventDetailCta [data-v3-rsvp-go]")).toHaveCount(0);
  const cta = page.locator("#eventDetailCta");
  expect(await cta.innerText()).not.toContain("Peut-être");

  // Le retrait reste possible, en secondaire, et repasse par le moteur existant.
  // ⚠️ Les toasts de récompense sont retirés d'abord : ils sont posés en couche
  // au-dessus et intercepteraient le tap le temps de s'effacer.
  await page.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
  await page.locator("#eventDetailCta [data-v3-rsvp-remove]").click();
  await expect(page.locator("#eventDetailCta [data-v3-rsvp-go]")).toHaveCount(1);
  expect(await page.evaluate(() => myRsvp("ev_jam"))).toBeNull();
  expect(await page.evaluate(() => (_findCanonicalEvent("ev_jam").attendees || []).length)).toBe(0);

  // Télémétrie de l'action, sans identifiant ni texte libre.
  const tel = await page.evaluate(() => window.__v3Tel);
  const go = tel.find((e) => e.name === "ui_v3b_rsvp_go");
  expect(go).toBeTruthy();
  expect(Object.keys(go.meta).sort()).toEqual(["from", "v"]);
});

// ── ⑧ Retour au Feed ───────────────────────────────────────────────────────
test("retour : même publication, même position, même identité active", async ({ page }) => {
  await boot(page);
  const beaucoup = [];
  for (let i = 0; i < 9; i++) beaucoup.push(post("p_f" + "x".repeat(i), "Auteur " + i, { eventId: "ev_jam" }));
  await seedFeed(page, beaucoup, EVENTS);

  const identiteAvant = await page.evaluate(() => state.user.currentProfileId);
  await page.evaluate((y) => { document.getElementById("appMain").scrollTop = y; }, DEFILEMENT_PX);
  await page.waitForTimeout(400);

  const cible = await page.evaluate(() => {
    const centre = window.innerHeight / 2;
    let best = null, dist = Infinity;
    document.querySelectorAll("#feedList [data-v3-activity]").forEach((b) => {
      const r = b.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight - 80) return;
      const d = Math.abs((r.top + r.bottom) / 2 - centre);
      if (d < dist) { dist = d; best = b.getAttribute("data-v3-post"); }
    });
    return best;
  });
  expect(cible, "un lien doit être visible à cette position").toBeTruthy();

  const avant = await hautCarte(page, cible);
  expect(await page.evaluate(() => document.getElementById("appMain").scrollTop),
    "le fil doit réellement avoir défilé").toBeGreaterThan(100);

  await page.locator(`[data-v3-post="${cible}"]`).click();
  await expect(page.locator("#eventDetailPage")).toBeVisible();

  await page.locator("#eventDetailPage .event-detail-back").first().click();
  await expect(page.locator("#eventDetailPage")).toBeHidden();

  const apres = await hautCarte(page, cible);
  expect(Math.abs(apres - avant), "la carte tapée revient au même endroit").toBeLessThanOrEqual(SEUIL_PX);
  await expect(page.locator("#screen-feed")).toHaveClass(/active/);
  expect(await page.evaluate(() => state.user.currentProfileId)).toBe(identiteAvant);
  // Le retour n'a rien écrit non plus.
  expect(await page.evaluate(() => (state.user.joinedEvents || []).length)).toBe(0);
});

// ── ⑨ Kill switches ────────────────────────────────────────────────────────
test("kill switch local : ni lien sur la carte, ni action V2 dans la fiche", async ({ page }) => {
  // Ce que ce contrôle prouve : couper UI-3B rend la fiche HISTORIQUE. Depuis
  // le 2026-08-28, UI-4B — actif par défaut — recouvre lui aussi cette barre ;
  // il est donc coupé ici, faute de quoi on mesurerait la fiche d'UI-4B et non
  // la restitution de l'historique par UI-3B. Le contrat V4B par défaut est
  // vérifié à part, dans le test de cohabitation.
  await boot(page, { killLocal: true, killV4b: true });
  await seedFeed(page, POSTS, EVENTS);

  await expect(page.locator("#feedList [data-v3-activity]")).toHaveCount(0);
  await expect(page.locator("#feedList [data-v3-bridge]")).toHaveCount(0);
  expect(await page.evaluate(() => window.PassioUIV3.isEnabled())).toBe(false);

  // La fiche historique reste EXACTEMENT celle d'avant.
  await page.evaluate(() => openEventDetails("ev_jam"));
  await expect(page.locator("#eventDetailPage")).toBeVisible();
  await expect(page.locator("#eventDetailCta [data-v3-rsvp]")).toHaveCount(0);
  expect(await page.locator("#eventDetailCta").innerText()).toContain("Rejoindre");
});

test("coupure en cours de session : la fiche redevient historique", async ({ page }) => {
  // Même isolation : la restitution observée doit être celle d'UI-3B, pas la
  // reprise de la barre par UI-4B (actif par défaut depuis le 2026-08-28).
  await boot(page, { killV4b: true });
  await seedFeed(page, POSTS, EVENTS);

  await page.locator('article.post[data-postid="p_direct"] [data-v3-activity]').click();
  await expect(page.locator("#eventDetailCta [data-v3-rsvp-go]")).toHaveCount(1);

  await page.evaluate(() => { window.PASSIO_UI_3 = false; window.PassioUIV3.apply(); });

  // La barre d'action rendue par le moteur historique, sans rechargement…
  await expect(page.locator("#eventDetailCta [data-v3-rsvp]")).toHaveCount(0);
  expect(await page.locator("#eventDetailCta").innerText()).toContain("Rejoindre");
  // …et le fil a perdu le lien du lot.
  await expect(page.locator("#feedList [data-v3-activity]")).toHaveCount(0);
  // Aucune participation n'a été créée par la coupure.
  expect(await page.evaluate(() => (state.user.joinedEvents || []).length)).toBe(0);
});

// ── ⑩ Accessibilité et mobile ──────────────────────────────────────────────
test("l'action « Je participe » respecte le contraste AA (4,5:1)", async ({ page }) => {
  await boot(page, { killV4b: true });
  await seedFeed(page, POSTS, EVENTS);
  await page.locator('article.post[data-postid="p_direct"] [data-v3-activity]').click();
  await expect(page.locator("#eventDetailCta [data-v3-rsvp-go]")).toBeVisible();

  const mesure = await page.evaluate(() => {
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const parse = (s) => (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const el = document.querySelector("#eventDetailCta [data-v3-rsvp-go]");
    const st = getComputedStyle(el);
    const c = lum(parse(st.color)), f = lum(parse(st.backgroundColor));
    const hi = Math.max(c, f), lo = Math.min(c, f);
    return { ratio: (hi + 0.05) / (lo + 0.05), couleur: st.color, fond: st.backgroundColor };
  });
  expect(mesure.ratio, `contraste réel ${mesure.couleur} sur ${mesure.fond}`).toBeGreaterThanOrEqual(4.5);
});

test("clavier : le lien et l'action sont atteignables et actionnables", async ({ page }) => {
  await boot(page, { killV4b: true });
  await seedFeed(page, [post("p_direct", "Alice", { eventId: "ev_jam" })], EVENTS);

  // Le lien est un vrai bouton : focus puis Entrée suffisent.
  await page.locator('[data-v3-activity="ev_jam"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#eventDetailPage")).toBeVisible();

  await page.locator("#eventDetailCta [data-v3-rsvp-go]").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('#eventDetailCta [data-v3-rsvp-etat="going"]')).toBeVisible();
});

for (const largeur of [320, 390, 430]) {
  test(`aucun débordement et cibles ≥ 44 px en ${largeur} px`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: 844 });
    await boot(page, { killV4b: true });
    await seedFeed(page, POSTS, EVENTS);

    const lien = page.locator('article.post[data-postid="p_direct"] [data-v3-activity]');
    await expect(lien).toBeVisible();
    expect((await lien.boundingBox()).height).toBeGreaterThanOrEqual(44);

    const debord = await page.evaluate(() => {
      const doc = document.documentElement;
      const row = document.querySelector('article.post[data-postid="p_direct"] [data-v3-bridge]');
      const carte = row.closest("article.post");
      return {
        page: doc.scrollWidth - doc.clientWidth,
        ligne: Math.round(row.getBoundingClientRect().right - carte.getBoundingClientRect().right),
      };
    });
    expect(debord.page).toBeLessThanOrEqual(0);
    expect(debord.ligne).toBeLessThanOrEqual(0);

    await lien.click();
    const go = page.locator("#eventDetailCta [data-v3-rsvp-go]");
    await expect(go).toBeVisible();
    const b = await go.boundingBox();
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(Math.round(b.x + b.width)).toBeLessThanOrEqual(largeur);

    // État confirmé : le retrait reste dans l'écran et reste tapable.
    await go.click();
    const rm = page.locator("#eventDetailCta [data-v3-rsvp-remove]");
    await expect(rm).toBeVisible();
    const br = await rm.boundingBox();
    expect(br.height).toBeGreaterThanOrEqual(44);
    expect(Math.round(br.x + br.width)).toBeLessThanOrEqual(largeur);
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

// ── ⑪ Cohabitation par défaut avec UI-4B ───────────────────────────────────
// Ce contrôle est le PENDANT des coupures posées plus haut : il n'isole rien et
// mesure l'application telle que la reçoit un utilisateur depuis le 2026-08-28,
// une fois UI-4B basculé en actif par défaut. Le partage des rôles est explicite
// et voulu — deux modules ne peuvent pas écrire la même barre d'action :
//   · le lien « Voir la sortie » de la carte du Feed reste à UI-3B ;
//   · l'action primaire de la fiche est servie par UI-4B, seul écrivain, via le
//     garde `ficheReprisParV4b()` de js/ui-v3-passerelle.js.
test("cohabitation : le lien reste à UI-3B, l'action de la fiche revient à UI-4B", async ({ page }) => {
  const errors = { js: [], console: [], network: [] };
  await boot(page, { errors });          // AUCUNE coupure : configuration réelle
  await seedFeed(page, POSTS, EVENTS);

  // Les deux lots sont bien actifs en même temps.
  expect(await page.evaluate(() => ({
    v3: !!(window.PassioUIV3 && window.PassioUIV3.isEnabled()),
    v4b: !!(window.PassioUIV4B && window.PassioUIV4B.isEnabled()),
  }))).toEqual({ v3: true, v4b: true });

  // ① La carte du Feed est inchangée : le lien appartient toujours à UI-3B.
  const carte = page.locator('article.post[data-postid="p_direct"]');
  await expect(carte.locator("[data-v3-activity]")).toHaveCount(1);
  await expect(carte.locator("[data-v3-activity]")).toHaveAccessibleName("Voir la sortie Jam acoustique");
  await expect(carte.locator("[data-v3-tempt]")).toHaveCount(0);

  await carte.locator("[data-v3-activity]").click();

  // ② La fiche ouverte est bien celle de l'activité liée — la passerelle a fait
  //    son travail, elle a seulement laissé la barre à l'autre lot.
  await expect(page.locator("#eventDetailPage")).toBeVisible();
  expect(await page.evaluate(() => window._openEventDetailId)).toBe("ev_jam");
  await expect(page.locator("#eventDetailHeroTitle .event-detail-title")).toHaveText("Jam acoustique");

  // ③ L'action primaire est celle d'UI-4B, et UI-3B n'a rien peint dans la barre.
  const cta = page.locator("#eventDetailCta");
  await expect(cta.locator("[data-v4b-rsvp-go]")).toHaveCount(1);
  await expect(cta.locator("[data-v4b-rsvp-go]")).toHaveText("Je participe");
  await expect(cta.locator("[data-v3-rsvp]")).toHaveCount(0);
  await expect(cta.locator("[data-v3-rsvp-go]")).toHaveCount(0);
  // Le contrat d'action unique tient quel que soit le module qui sert la barre.
  const texteCta = await cta.innerText();
  expect(texteCta).not.toContain("Peut-être");
  expect(texteCta).not.toContain("Je ne participe pas");
  expect(texteCta).not.toContain("Rejoindre");

  // ④ Rien n'a été écrit par la seule ouverture, quel que soit l'écrivain.
  expect(await page.evaluate(() => ({
    joined: (state.user.joinedEvents || []).length,
    rsvp: Object.keys(state.user.eventRsvp || {}).length,
  }))).toEqual({ joined: 0, rsvp: 0 });

  // ⑤ Et la participation passe par le même moteur historique.
  await cta.locator("[data-v4b-rsvp-go]").click();
  await expect(cta.locator('[data-v4b-rsvp-etat="going"]')).toBeVisible();
  expect(await page.evaluate(() => myRsvp("ev_jam"))).toBe("going");
  expect(await page.evaluate(() => (_findCanonicalEvent("ev_jam").attendees || []).length)).toBe(1);

  expect(errors.js, "exceptions JS").toEqual([]);
});


// 2026-12-15 (Benjamin, sur le post de Marc) : l'organisateur qui publie le
// souvenir de SA sortie est annoncé, et l'ancienne ligne « 📍 Titre · Ville
// (date) » pré-remplie n'est plus lue comme un lieu — masquée, jamais effacée.
test("souvenir de l'organisateur : pastille Organisateur, carte de sortie, ligne 📍 masquée", async ({ page }) => {
  await boot(page);
  await seedFeed(page, [
    post("p_orga", "Marc R", {
      authorId: "u_lea", eventId: "ev_rhum",
      text: "📍 Tous les chemins mènent au Rhum ! · Charantonnay (9 déc)\n\nTOP",
    }),
  ], [evenement("ev_rhum", "Tous les chemins mènent au Rhum !", { city: "Charantonnay", date: Date.now() + 6 * 86400000 })]);

  const carte = page.locator('article.post[data-postid="p_orga"]');
  // 2026-12-15 (Benjamin) : plus de bandeau en tête — une pastille
  // « Organisateur » à côté du nom de l'auteur, et aucun bandeau.
  await expect(carte.locator("[data-v3-contexte]")).toHaveCount(1);
  await expect(carte.locator(".post-header .post-author-name .v3-badge-orga")).toHaveText("Organisateur");
  await expect(carte.locator(".v3-contexte-sortie")).toHaveCount(0);
  // 2026-12-16 : une sortie PASSÉE ne laisse plus rien au fil (test plus bas) ;
  // la carte n'est donc plus montrée que pour une sortie à venir.
  await expect(carte.locator(".v3-sortie-etat")).toHaveText("Sortie à venir");
  await expect(carte.locator(".v3-sortie-titre")).toHaveText("Tous les chemins mènent au Rhum !");
  const corps = carte.locator(".post-body");
  await expect(corps).toContainText("TOP");
  await expect(corps.locator(".v3-prefill-sortie")).toHaveCount(1);
  await expect(corps.locator(".v3-prefill-sortie")).toBeHidden();
  expect(await corps.innerText()).not.toContain("📍");

  // Kill switch en mémoire : la carte d'avant revient, ligne comprise.
  await page.evaluate(() => { window.PASSIO_UI_3 = false; window.PassioUIV3.apply(); });
  await expect(carte.locator("[data-v3-contexte]")).toHaveCount(0);
  await expect(corps).toContainText("📍 Tous les chemins");
});

// Contre-revue PR #1266 : « Lire la suite » repeint `.post-body` sur place — la
// ligne 📍 d'un souvenir long ne doit pas réapparaître.
test("souvenir long : « Lire la suite » ne fait pas réapparaître la ligne 📍", async ({ page }) => {
  await boot(page);
  const long = "Une soirée mémorable. ".repeat(20);
  await seedFeed(page, [
    post("p_long", "Marc R", {
      authorId: "u_lea", eventId: "ev_rhum2",
      text: "📍 Rhum en Isère · Charantonnay (9 déc)\n\n" + long,
    }),
  ], [evenement("ev_rhum2", "Rhum en Isère", { city: "Charantonnay", date: Date.now() + 6 * 86400000 })]);
  const carte = page.locator('article.post[data-postid="p_long"]');
  const corps = carte.locator(".post-body");
  await expect(corps.locator(".v3-prefill-sortie")).toHaveCount(1);
  const suite = corps.locator(".post-lire-suite");
  if (await suite.count()) {
    await suite.evaluate((el) => el.click());
    await expect(corps.locator(".post-lire-suite")).toHaveCount(0);
  }
  await expect(corps.locator(".v3-prefill-sortie")).toHaveCount(1);
  expect(await corps.innerText()).not.toContain("📍");
});

// 2026-12-16 (Benjamin, sur la même capture) : « quand un événement est terminé
// il faut qu'il soit seulement affiché dans les activités dans les profils et
// nulle part ailleurs », et un souvenir partagé ne vit que dans l'album.
test("sortie terminée et souvenirs : rien au fil, le reste du fil intact", async ({ page }) => {
  await boot(page);
  const debutVenir = Date.now() + 6 * 86400000;
  await seedFeed(page, [
    post("p_passe", "Marc R", { authorId: "u_lea", eventId: "ev_passe", text: "Annonce de la sortie passée" }),
    post("p_souvenir", "Léa", { authorId: "u_lea", eventId: "ev_venir", text: "Photo du souvenir", createdAt: debutVenir + 3600000 }),
    post("p_annonce", "Léa", { authorId: "u_lea", eventId: "ev_venir", text: "Annonce à venir" }),
    post("p_libre", "Théo", { text: "Publication sans sortie" }),
  ], [
    evenement("ev_passe", "Rhum passé", { date: Date.now() - 6 * 86400000 }),
    evenement("ev_venir", "Jam à venir", { date: debutVenir }),
  ]);
  await expect(page.locator('#feedList article.post[data-postid="p_libre"]')).toHaveCount(1);
  await expect(page.locator('#feedList article.post[data-postid="p_annonce"]')).toHaveCount(1);
  await expect(page.locator('#feedList article.post[data-postid="p_passe"]')).toHaveCount(0);
  await expect(page.locator('#feedList article.post[data-postid="p_souvenir"]')).toHaveCount(0);
});
