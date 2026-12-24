// ═══════════════════════════════════════════════════════════════════════════
// PAGES PUBLIQUES À ADRESSE FIXE (2026-12-19) — exigées par le Play Store et
// l'App Store : politique de confidentialité, conditions, mentions légales,
// suppression de compte, aide. Dans l'application, ces textes n'existent que
// dans des fenêtres : aucun n'avait d'adresse qu'on puisse donner à un store.
//
// ⚠️ UNE SEULE SOURCE : js/legal-textes.js. Ce script l'EXÉCUTE et recopie ce
// que ses fonctions rendent ; il ne réécrit aucun texte légal. Les pages
// d'aide (suppression, aide, protection des mineurs) ne disent rien que ces textes ne disent déjà, et
// renvoient à la politique pour les durées, jamais recopiées ici.
// Pages STATIQUES, sans script : lisibles par un robot de store comme par une
// personne. Écrites par le build (étape 11), donc présentes dans dist/ en local.
// Verrou : tests/unit/pages-publiques.test.mjs.
// ═══════════════════════════════════════════════════════════════════════════
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const NOMS = ["PASSIO_EDITEUR", "PASSIO_CGU_VERSION", "PASSIO_CONFIDENTIALITE_VERSION",
  "passioTexteMentionsLegales", "passioTexteCGU", "passioTextePolitique"];

function chargerTextes(racine) {
  const source = fs.readFileSync(path.join(racine, "js", "legal-textes.js"), "utf8");
  const bac = vm.createContext({});
  // Les `const` d'un script ne deviennent pas des propriétés du global : on les
  // sort par une dernière ligne du MÊME script.
  vm.runInContext(source + "\n;this.__textes = {" + NOMS.join(",") + "};", bac);
  return bac.__textes;
}

function echapper(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const PAGES = [
  { dossier: "confidentialite", titre: "Politique de confidentialité" },
  { dossier: "conditions", titre: "Conditions générales d’utilisation" },
  { dossier: "mentions-legales", titre: "Mentions légales" },
  { dossier: "suppression-compte", titre: "Supprimer son compte PASSIO" },
  { dossier: "aide", titre: "Aide et contact" },
  { dossier: "protection-des-mineurs", titre: "Protection des mineurs" },
];

function gabarit(page, corps) {
  const liens = PAGES.filter((p) => p.dossier !== page.dossier)
    .map((p) => '<a href="/' + p.dossier + '/">' + echapper(p.titre) + "</a>").join(" · ");
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PASSIO — ${echapper(page.titre)}</title>
<link rel="icon" href="/icon-192.png">
<style>
  :root{--text:#1e0a3c;--muted:#5b556b}
  body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f7f5fc;color:var(--muted);margin:0;padding:24px 16px 48px;line-height:1.6;font-size:16px}
  main{max-width:720px;margin:0 auto;background:#fff;border:1px solid #e6e0f5;border-radius:18px;padding:24px}
  header{max-width:720px;margin:0 auto 16px;display:flex;align-items:center;gap:12px}
  header img{width:44px;height:44px;border-radius:12px}
  header a{color:var(--text);font-weight:800;font-size:20px;text-decoration:none}
  h1{font-size:24px;line-height:1.25;color:var(--text);margin:0 0 16px}
  h2{font-size:18px;color:var(--text);margin:24px 0 8px}
  a{color:#6d28d9}
  ol,ul{padding-left:22px}
  li{margin:0 0 8px}
  footer{max-width:720px;margin:20px auto 0;font-size:14px}
</style>
</head>
<body>
<header><img src="/icon-192.png" alt=""><a href="/">PASSIO</a></header>
<main>
<h1>${echapper(page.titre)}</h1>
${corps}
</main>
<footer>${liens}</footer>
</body>
</html>
`;
}

function corpsSuppression(t) {
  const mail = echapper(t.PASSIO_EDITEUR.email);
  return `<p>Tu peux supprimer ton compte PASSIO à tout moment, sans motif et sans frais.</p>
<h2>Depuis l’application</h2>
<ol>
<li>Ouvre PASSIO et connecte-toi.</li>
<li>Ouvre les Paramètres.</li>
<li>Tout en bas, touche « Supprimer mon compte », puis confirme.</li>
</ol>
<h2>Sans l’application</h2>
<p>Écris à <a href="mailto:${mail}?subject=Suppression%20de%20mon%20compte%20PASSIO">${mail}</a> depuis l’adresse e-mail de ton compte, en demandant sa suppression. Nous répondons sous un mois.</p>
<h2>Ce qui est effacé, ce qui est conservé</h2>
<ul>
<li><strong>Effacé :</strong> ton compte, ton adresse e-mail et tes contenus.</li>
<li><strong>Conservé un temps limité :</strong> les mesures techniques d’usage et les signalements, pour les durées indiquées au point 8 de la <a href="/confidentialite/">politique de confidentialité</a>.</li>
</ul>
<p>Avant de supprimer ton compte, tu peux récupérer tes données : Paramètres → Confidentialité → « Exporter mes données ».</p>`;
}

function corpsAide(t) {
  const mail = echapper(t.PASSIO_EDITEUR.email);
  return `<p>Une question, un problème, un contenu à signaler : écris à <a href="mailto:${mail}">${mail}</a>.</p>
<h2>Signaler un contenu ou une personne</h2>
<p>Chaque publication, commentaire, message et profil peut être signalé depuis l’application, par son menu « ⋯ » ou « Signaler ». Les signalements sont examinés dans les meilleurs délais.</p>
<h2>Bloquer une personne</h2>
<p>Ouvre son profil ou le menu « ⋯ » d’une de ses publications, puis touche « Bloquer ».</p>
<h2>Supprimer son compte</h2>
<p>La marche à suivre est sur la page <a href="/suppression-compte/">Supprimer son compte PASSIO</a>.</p>
<h2>Les règles du service</h2>
<p><a href="/conditions/">Conditions générales d’utilisation</a> · <a href="/confidentialite/">Politique de confidentialité</a> · <a href="/mentions-legales/">Mentions légales</a></p>`;
}

// Exigée par Google Play pour toute app « Social », même réservée aux adultes :
// une page publique qui interdit l'exploitation sexuelle des mineurs (CSAE), nomme
// l'app et l'éditeur, et donne un contact. N'y promettre que ce que l'éditeur fait :
// aucune détection automatique, aucun délai chiffré.
function corpsProtectionMineurs(t) {
  const mail = echapper(t.PASSIO_EDITEUR.email);
  return `<p>PASSIO est réservé aux personnes majeures. PASSIO, édité par Benjamin LADAME, ne tolère aucune forme d’abus ni d’exploitation sexuelle d’un mineur.</p>
<h2>Ce qui est interdit</h2>
<ul>
<li>Toute image, vidéo, tout texte ou son qui sexualise un mineur, y compris dessiné ou créé par une intelligence artificielle.</li>
<li>Approcher un mineur à des fins sexuelles, lui demander des images intimes ou le faire chanter.</li>
<li>Rechercher, échanger, vendre ou promouvoir ces contenus, ou orienter vers eux.</li>
</ul>
<h2>Comment signaler</h2>
<ul>
<li><strong>Dans l’application :</strong> menu « ⋯ » ou « Signaler » sur une publication, un commentaire, un message ou un profil.</li>
<li><strong>Par e-mail :</strong> <a href="mailto:${mail}?subject=Protection%20des%20mineurs">${mail}</a>. N’envoie jamais l’image elle-même : indique où elle se trouve.</li>
<li><strong>Aux autorités, en France :</strong> <a href="https://www.internet-signalement.gouv.fr/">internet-signalement.gouv.fr</a> (PHAROS). Enfant en danger : 119. Danger immédiat : 17 ou 112.</li>
</ul>
<h2>Ce que nous faisons</h2>
<p>Dès que nous avons connaissance d’un tel contenu, nous le retirons, nous fermons le compte en cause et nous le signalons aux autorités compétentes, conformément à la loi. Un compte dont nous apprenons qu’il appartient à un mineur est supprimé.</p>
<h2>Contact</h2>
<p>Benjamin LADAME, éditeur de PASSIO : <a href="mailto:${mail}">${mail}</a>.</p>
<h2 lang="en">Child safety standards (English summary)</h2>
<p lang="en">PASSIO, published by Benjamin LADAME, is for adults only (18+) and prohibits child sexual abuse and exploitation (CSAE) in any form, including grooming, sextortion and child sexual abuse material (CSAM). Users can report content, messages and profiles in the app. Once we have actual knowledge of CSAM, we remove it, close the account and report it to the competent authorities. Contact: <a href="mailto:${mail}">${mail}</a>.</p>`;
}

function construire(racine) {
  const t = chargerTextes(racine);
  const corps = {
    "confidentialite": t.passioTextePolitique(),
    "conditions": t.passioTexteCGU(),
    "mentions-legales": t.passioTexteMentionsLegales(),
    "suppression-compte": corpsSuppression(t),
    "aide": corpsAide(t),
    "protection-des-mineurs": corpsProtectionMineurs(t),
  };
  return PAGES.map((p) => ({ dossier: p.dossier, html: gabarit(p, corps[p.dossier]) }));
}

function ecrire(racine, sortie) {
  const pages = construire(racine);
  for (const p of pages) {
    fs.mkdirSync(path.join(sortie, p.dossier), { recursive: true });
    fs.writeFileSync(path.join(sortie, p.dossier, "index.html"), p.html);
  }
  return pages.length;
}

module.exports = { PAGES, chargerTextes, construire, ecrire };
