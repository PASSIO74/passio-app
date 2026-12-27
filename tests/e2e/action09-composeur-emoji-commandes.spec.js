// ═══════════════════════════════════════════════════════════════════════════
// ACTION 09 (plan de sécurité) — bouton 😊 partagé des composeurs de
// commentaires (`_cmtComposerToolsHtml`, app-04) sans script dans le HTML.
//   Le balisage ne porte plus que des données inertes (identifiant du champ,
//   argument d'envoi) ; la fonction d'envoi vient d'une table FIXE interne.
//   Un écouteur délégué, borné au bouton relié à son champ, ouvre le panneau.
// On prouve : ① les trois composeurs (newComment, cmtThreadInput,
// eventCommentInput) → bonne commande, bons arguments, une fois par geste
// (souris, Entrée, Espace), après un nouveau rendu, sans propagation ;
// ② aucune commande libre : couple hors table = pas de bouton, bouton forgé
// ou détaché de son champ = rien.
// Données entièrement fictives, compte local (`bootOnboarded`) ; aucun service.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const ARG = "p_fictif'\"<b>&\\x";

// Gabarits calqués sur les trois consommateurs réels (app-04 ×2, app-07f).
const ZONES = [
  { champ: "newComment", envoi: "submitComment", modale: true },
  { champ: "cmtThreadInput", envoi: "submitCommentSheet", modale: false },
  { champ: "eventCommentInput", envoi: "addEventComment", modale: false },
];

async function poserZone(page, z, arg) {
  return page.evaluate(([z, arg]) => {
    let hote = document.getElementById("a09cmt");
    if (!hote) { hote = document.createElement("div"); hote.id = "a09cmt"; hote.style.cssText = "position:fixed;left:20px;bottom:90px;width:300px;z-index:100001;background:#fff;"; document.body.appendChild(hote); }
    const outil = _cmtComposerToolsHtml(z.champ, z.envoi, arg);
    hote.innerHTML = z.modale
      ? '<textarea id="' + z.champ + '"></textarea><div class="rangee">' + outil + "<button>Publier</button></div>"
      : '<div class="rangee"><input id="' + z.champ + '"/>' + outil + "<button>Envoyer</button></div>";
    return outil;
  }, [z, arg]);
}

async function espionner(page) {
  await page.evaluate(() => {
    window.__j = [];
    window.__bulle = 0;
    window.cmtComposerEmoji = (champ, ev, envoi, arg) => {
      window.__j.push([champ, envoi, arg, !!(ev && ev.currentTarget && ev.currentTarget.matches("button.cmt-tool-btn"))]);
      return false;
    };
    document.getElementById("a09cmt").addEventListener("click", () => { window.__bulle++; });
  });
}

function sansOn(html) {
  return /\son[a-z]+\s*=/i.test(html);
}

test("① trois composeurs : commande de la table, argument intact, un geste = un appel, après nouveau rendu", async ({ page }) => {
  await bootOnboarded(page);
  for (const z of ZONES) {
    const html = await poserZone(page, z, ARG);
    expect(sansOn(html), z.champ).toBe(false);
    expect(html, z.champ).not.toContain(z.envoi);
    await espionner(page);
    const btn = page.locator("#a09cmt button.cmt-tool-btn");
    await expect(btn).toHaveCount(1);
    await expect(btn).toHaveAttribute("aria-label", "Ajouter un emoji ou un GIF");
    await expect(btn).toHaveText("😊");
    await btn.click();
    await btn.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    const appel = [z.champ, z.envoi, ARG, true];
    expect(await page.evaluate(() => window.__j.slice()), z.champ).toEqual([appel, appel, appel]);
    expect(await page.evaluate(() => window.__bulle), "le clic ne remonte pas").toBe(0);

    // Nouveau rendu : toujours un seul appel par clic (écouteur unique).
    await poserZone(page, z, null);
    await page.evaluate(() => { window.__j.length = 0; });
    await page.locator("#a09cmt button.cmt-tool-btn").click();
    expect(await page.evaluate(() => window.__j.slice())).toEqual([[z.champ, z.envoi, null, true]]);
  }
  await page.evaluate(() => document.getElementById("a09cmt").remove());
});

test("② aucune commande libre : hors table pas de bouton, bouton forgé ou séparé de son champ inerte ; le vrai panneau s'ouvre", async ({ page }) => {
  await bootOnboarded(page);
  const refus = await page.evaluate(() => [
    _cmtComposerToolsHtml("newComment", "alert", "x"),
    _cmtComposerToolsHtml("autreChamp", "submitComment", "x"),
    _cmtComposerToolsHtml("toString", "submitComment", "x"),
    _cmtComposerToolsHtml("eventCommentInput", "submitComment", "x"),
  ]);
  expect(refus).toEqual(["", "", "", ""]);

  // Chemin réel, avant tout espion : le panneau s'ouvre, puis se referme au 2ᵉ clic.
  await poserZone(page, ZONES[0], ARG);
  await page.locator("#a09cmt button.cmt-tool-btn").click();
  await expect(page.locator("#cmt-emoji-composer")).toHaveCount(1);
  await page.locator("#a09cmt button.cmt-tool-btn").click();
  await expect(page.locator("#cmt-emoji-composer")).toHaveCount(0);

  await espionner(page);
  const n = await page.evaluate(() => {
    const forges = [
      '<button type="button" class="cmt-tool-btn" data-cmt-champ="autreChamp">a</button>',
      '<button type="button" class="cmt-tool-btn" data-cmt-champ="__proto__">b</button>',
      '<button type="button" class="cmt-tool-btn" data-cmt-champ="newComment">c</button>', // loin du champ
    ];
    const loin = document.createElement("div");
    loin.innerHTML = "<div><div>" + forges.join("") + "</div></div>";
    document.body.appendChild(loin);
    loin.querySelectorAll("button").forEach((b) => b.click());
    // La page entière contient le champ, mais la copie hors de sa rangée reste inerte.
    const copie = document.querySelector("#a09cmt button.cmt-tool-btn").cloneNode(true);
    document.body.appendChild(copie);
    copie.click();
    copie.remove();
    loin.remove();
    return window.__j.length;
  });
  expect(n).toBe(0);
  await page.evaluate(() => document.getElementById("a09cmt").remove());
});
