// ASTRA-09 / EXP-09 — l'identité du responsable du traitement est donnée À LA
// COLLECTE (art. 13 RGPD), et CONT-11 / SUP-01 — la politique dit ce qu'un
// compte privé protège.
//
// L'anonymat de l'éditeur non professionnel (LCEN art. 1-1, II) vaut pour les
// mentions légales du site ; il ne dispense pas d'informer les personnes de
// l'identité du responsable du traitement au moment où leurs données sont
// recueillies. La politique promettait cette identité « à toute personne qui
// exerce ses droits » — donc APRÈS la collecte. Décision de Benjamin le
// 2026-09-14 : voie (a), se nommer dans la politique et à l'inscription ;
// et « 2 » : un compte privé protège les publications et stories dans
// l'application, pas l'hébergement des fichiers — on l'écrit.
//
// Ce que cette suite exige :
//   ① la politique nomme le responsable dans son §1 — un nom VIDE s'affiche
//      « [à compléter] » EN CLAIR, jamais une promesse différée (RÉINJECTION) ;
//   ② l'écran d'inscription porte la ligne du responsable, en mode inscription
//      seulement, avec le même texte que legal-textes.js ;
//   ③ la politique (§2 ter) et le réglage « Compte privé » disent la même
//      chose : couverture visible, médias protégés selon les droits,
//      fichiers publics par lien direct, anciens liens selon le statut du fichier ;
//   ④ la version de la politique SUIT le texte.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.describe("ASTRA-09 — responsable du traitement à la collecte", () => {
  test("① la politique nomme le responsable dans son §1 — ou dit [à compléter] en clair", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      const div = document.createElement("div"); div.innerHTML = passioTextePolitique();
      const p1 = Array.from(div.querySelectorAll("p")).find((p) => /1\. Qui traite tes données/.test(p.textContent));
      return { p1: p1 ? p1.textContent : "", nom: passioNomResponsable(), ligne: passioLigneResponsable(),
               contact: PASSIO_EDITEUR.responsable && PASSIO_EDITEUR.responsable.contact };
    });
    // RÉINJECTION : sur le code d'avant, §1 dit « communique son identité complète à toute personne qui exerce ses droits ».
    expect(r.p1).toMatch(/Le responsable du traitement est /);
    expect(r.p1).not.toMatch(/exerce ses droits/);
    expect(r.p1).toContain(r.nom);
    expect(r.p1).toContain(r.contact);
    expect(r.p1).toMatch(/dès l.inscription/);
    // Le nom vide ne se cache pas : il s'affiche.
    if (!r.nom || r.nom === "[à compléter]") expect(r.p1).toContain("[à compléter]");
    expect(r.ligne).toContain(r.nom);
  });

  test("② l'écran d'inscription porte la ligne du responsable, en inscription seulement", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      switchAuthTab("signin");
      const el = document.getElementById("authResponsable");
      const enConnexion = el ? el.style.display : "absent";
      switchAuthTab("signup");
      return { enConnexion, enInscription: el ? el.style.display : "absent", texte: el ? el.textContent : "", attendu: passioLigneResponsable() };
    });
    expect(r.enConnexion).toBe("none");
    expect(r.enInscription).toBe("");
    expect(r.texte).toBe(r.attendu);
    expect(r.texte).toMatch(/^Responsable du traitement de tes données : /);
  });

  test("③ politique et réglage « Compte privé » disent la même chose", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      const div = document.createElement("div"); div.innerHTML = passioTextePolitique();
      const p = Array.from(div.querySelectorAll("p")).find((x) => /2 ter\./.test(x.textContent));
      return { politique: p ? p.textContent : "" };
    });
    expect(r.politique).toMatch(/photo de couverture/);
    expect(r.politique).toMatch(/lien direct/);
    expect(r.politique).toMatch(/publications et stories/);
    // 2026-12-25 : médias protégés (accès selon les droits) ≠ fichiers publics ouvrables par lien direct.
    expect(r.politique).toMatch(/prénom et ton nom, ton identifiant, ton avatar/);
    expect(r.politique).toMatch(/abonnés que tu as acceptés/);
    expect(r.politique).toMatch(/espace protégé : leur ouverture dépend des droits/);
    expect(r.politique).toMatch(/fichiers publics, comme l.avatar et la photo de couverture, restent ouvrables par lien direct/);
    expect(r.politique).toContain("Un ancien lien peut encore fonctionner si le fichier reste public.");
    expect(r.politique).toMatch(/copie déjà obtenue par quelqu.un peut subsister/);
    expect(r.politique).toMatch(/Choisir un compte privé ne supprime pas ces copies/);
    expect(r.politique).toMatch(/« Amis proches » pour une story, seuls les membres de cette liste qui ont accès à tes stories peuvent la voir/);
    // Aucune ancienne affirmation « tout est public » ne doit survivre.
    expect(r.politique).not.toMatch(/sont hébergés sur un espace public/);
    // Le réglage, dans le formulaire de profil (texte statique du gabarit).
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "..", "js", "app-06-reels-partage.js"), "utf8");
    expect(src).toMatch(/ta photo de couverture et tes passions restent visibles/);
    expect(src).toMatch(/Ton prénom et ton nom, ton identifiant, ton avatar/);
    expect(src).toMatch(/médias de tes publications et stories sont protégés : leur accès dépend des droits/);
    expect(src).toMatch(/Les fichiers publics \(avatar, couverture\) restent ouvrables par lien direct/);
    expect(src).toContain("Un ancien lien peut encore fonctionner si le fichier reste public.");
    expect(src).toMatch(/Une copie déjà obtenue peut subsister/);
    expect(src).not.toMatch(/pas l'hébergement du fichier/);
  });

  test("④ la version de la politique suit le texte", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => ({ version: PASSIO_CONFIDENTIALITE_VERSION, texte: passioTextePolitique() }));
    // 2026-11-09 : §6 nomme le relais Cloudflare à la place d'Open Relay.
    // 2026-11-26 : §6 nomme la musique des stories (Openverse).
    // 2026-12-01 : §3 nomme la ville approximative de la connexion (Netlify, /geo).
    // 2026-12-16 : §2 et §2 ter, vrai prénom et vrai nom (fin de l'anonymat).
    // 2026-12-24 : §1, éditeur à titre professionnel (entrepreneur individuel).
    // 2026-12-25 : §2 ter, médias protégés des publications et stories, limites des liens directs.
    // 2026-12-30 : §3 bis, les affichages enregistrés pour les statistiques des auteurs — des nombres, jamais des noms.
    expect(r.version).toBe("2026-12-30");
    expect(r.texte).toMatch(/3 bis\. Les affichages, pour les statistiques des auteurs\./);
    expect(r.texte).toMatch(/PASSIO ne donne à personne la liste des comptes qui ont vu une publication ou un profil/);
    expect(r.texte).toMatch(/Le détail des affichages du point 3 bis : <strong[^>]*>13 mois<\/strong>/);
    expect(r.texte).toContain(r.version);
  });
});
