// ═══════════════════════════════════════════════════════════════════════════
// Direction commerciale — les décisions (_shared/commercial.js), 2026-12-13.
// Sans réseau ni base : `rpc` et `fetch` sont doublés. Ce banc prouve ce que
// la mission exige : rien ne part sans tout le contenu obligatoire, jamais de
// pièce jointe supposée, jamais d'« envoyé » sans identifiant du fournisseur,
// opposition signée, quota étalé, disjoncteur, montée en charge.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chargerTextes } from "../../scripts/generer-pages-publiques.js";
import * as C from "../../supabase/functions/_shared/commercial.js";
import * as P from "../../supabase/functions/_shared/pilotage.js";

const LUNDI_10H = new Date("2026-12-14T09:00:00Z");   // lundi 10 h à Paris
const DIMANCHE = new Date("2026-12-13T10:00:00Z");
const REGLAGES = {
  envois_actifs: true, arret_urgence: false, quota_max_jour: 100, montee_debut: null, heure_debut: 9, heure_fin: 18, jours_envoi: [1, 2, 3, 4, 5, 6],
  expediteur_nom: "Benjamin LADAME — PASSIO", expediteur_email: "benjamin@envoi.passio.example", reponse_a: "benjamin@passio.example",
  lien_app: "https://passio-app.netlify.app/", lien_linkedin: "https://www.linkedin.com/company/passio-exemple/",
  lien_video: "https://passio-app.netlify.app/presentation/", piece_jointe_url: "https://passio-app.netlify.app/presentation/passio-presentation.mp4",
  piece_jointe_nom: "PASSIO-presentation.mp4", piece_jointe_max_octets: 2500000, taux_erreur_max: 0.15, lien_dossier_investisseur: null,
};
const PROSPECT = {
  id: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa", nom: "Club d'astronomie du lac", categorie: "club", piste: "acquisition", passion: "astronomie",
  email: "contact@astro-lac.example", source_url: "https://astro-lac.example/contact", accroche: "Vos soirées d'observation au Semnoz réunissent déjà des curieux chaque mois.",
  statut: "qualifie", nb_contacts: 0,
};
const env = (vals) => (n) => vals[n];
const ENV_OK = env({ COMMERCIAL_BREVO_API_KEY: "cle-brevo" });

test("montée en charge : 15 la 1ʳᵉ semaine, puis 30, 50, 75, 100 — jamais au-delà du plafond", () => {
  assert.equal(C.quotaDuJour({ ...REGLAGES, montee_debut: null }, LUNDI_10H), 15);
  assert.equal(C.quotaDuJour({ ...REGLAGES, montee_debut: "2026-12-14" }, LUNDI_10H), 15);
  assert.equal(C.quotaDuJour({ ...REGLAGES, montee_debut: "2026-12-07" }, LUNDI_10H), 30);
  assert.equal(C.quotaDuJour({ ...REGLAGES, montee_debut: "2026-10-01" }, LUNDI_10H), 100);
  assert.equal(C.quotaDuJour({ ...REGLAGES, montee_debut: "2026-10-01", quota_max_jour: 40 }, LUNDI_10H), 40);
});

test("fenêtre : heures de bureau, jours choisis ; le reste du jour est étalé sur les passages", () => {
  assert.equal(C.dansFenetre(REGLAGES, LUNDI_10H), true);
  assert.equal(C.dansFenetre(REGLAGES, DIMANCHE), false);
  assert.equal(C.dansFenetre(REGLAGES, new Date("2026-12-14T19:00:00Z")), false);  // 20 h
  assert.equal(C.partDuPassage(REGLAGES, DIMANCHE, 15, 0), 0);
  assert.equal(C.partDuPassage(REGLAGES, LUNDI_10H, 15, 15), 0);
  const p = C.partDuPassage(REGLAGES, LUNDI_10H, 100, 0);          // 32 passages restants → 4
  assert.ok(p >= 1 && p <= 10, String(p));
  assert.equal(C.partDuPassage(REGLAGES, new Date("2026-12-14T16:50:00Z"), 100, 0), 10);   // dernier passage : borné à 10
});

test("blocages : chaque manque est dit, et rien n'est prêt sans clé, expéditeur, LinkedIn et vidéo", () => {
  assert.deepEqual(C.blocages(REGLAGES, ENV_OK), []);
  assert.match(C.blocages(REGLAGES, env({})).join(), /aucun compte d'envoi/);
  assert.match(C.blocages({ ...REGLAGES, envois_actifs: false }, ENV_OK).join(), /envois coupés/);
  assert.match(C.blocages({ ...REGLAGES, arret_urgence: true }, ENV_OK).join(), /arrêt d'urgence/);
  assert.match(C.blocages({ ...REGLAGES, lien_linkedin: null }, ENV_OK).join(), /LinkedIn/);
  assert.match(C.blocages({ ...REGLAGES, lien_linkedin: "https://exemple.com/passio" }, ENV_OK).join(), /LinkedIn/, "un lien qui n'est pas LinkedIn n'est pas accepté");
  assert.match(C.blocages({ ...REGLAGES, expediteur_email: "" }, ENV_OK).join(), /expéditeur/);
  assert.match(C.blocages({ ...REGLAGES, lien_video: null, piece_jointe_url: null }, ENV_OK).join(), /vidéo/);
  assert.equal(C.fournisseurDe(env({ COMMERCIAL_RESEND_API_KEY: "r" })).nom, "resend");
});

test("le message porte tout : présentation, intérêt, vidéo, lien suivi, LinkedIn, invitation, désinscription, signature", async () => {
  const des = await C.lienDesinscription("https://x.supabase.co", "secret", PROSPECT.id);
  const video = { jointe: true, lien: REGLAGES.lien_video };
  const m = C.composer(PROSPECT, REGLAGES, { desinscription: des, video });
  assert.equal(m.objet, "Une nouvelle application pour réunir les passionnés d'astronomie");
  assert.match(m.texte, /Benjamin LADAME, fondateur de PASSIO/);
  assert.match(m.texte, /présentiez à vos membres/);
  assert.match(m.texte, /pièce jointe une courte vidéo/);
  assert.ok(m.texte.includes("https://passio-app.netlify.app/?utm_source=prospection&utm_campaign=astronomie"));
  assert.ok(m.texte.includes(REGLAGES.lien_linkedin));
  assert.ok(m.texte.includes(PROSPECT.accroche));
  assert.ok(m.texte.includes(des));
  assert.match(m.texte, /Benjamin LADAME EI\n\nFondateur de PASSIO/);
  assert.deepEqual(C.contenuComplet(m, REGLAGES, PROSPECT, des, video), []);
  assert.ok(m.html.includes(`<a href="${C.echapper(des)}">`));
  // Aucune donnée de la fiche n'entre en HTML sans échappement.
  const piege = C.composer({ ...PROSPECT, accroche: "<script>alert(1)</script>" }, REGLAGES, { desinscription: des, video });
  assert.ok(!piege.html.includes("<script>alert"));
  // Sans pièce jointe : le lien vidéo vérifié la remplace ; sans aucun des deux, le contrôle refuse.
  const sansPj = C.composer(PROSPECT, REGLAGES, { desinscription: des, video: { jointe: false, lien: REGLAGES.lien_video } });
  assert.match(sansPj.texte, /vidéo de présentation est à voir ici : https:\/\/passio-app\.netlify\.app\/presentation\//);
  const rien = C.composer(PROSPECT, REGLAGES, { desinscription: des, video: { jointe: false, lien: null } });
  assert.deepEqual(C.contenuComplet(rien, REGLAGES, PROSPECT, des, { jointe: false, lien: null }), ["vidéo"]);
});

test("les deux formats livrés à Brevo et Resend identifient PASSIO, y compris en relance", () => {
  const desinscription = "https://passio.example/stop";
  const video = { jointe: false, lien: REGLAGES.lien_video };
  for (const piste of ["acquisition", "investisseur"]) {
    const prospect = { ...PROSPECT, piste };
    for (const relance of [false, true]) {
      const m = C.composer(prospect, REGLAGES, { desinscription, video, relance });
      assert.deepEqual(C.contenuComplet(m, REGLAGES, prospect, desinscription, video), []);
      for (const fournisseur of ["brevo", "resend"]) {
        const { corps } = C.charge(fournisseur, REGLAGES, prospect, { ...m, desinscription }, video);
        const formats = fournisseur === "brevo" ? [corps.textContent, corps.htmlContent] : [corps.text, corps.html];
        for (const contenu of formats) {
          assert.match(contenu, /Benjamin LADAME EI/);
          assert.match(contenu, /SIRET 791 951 718 00026/);
          assert.match(contenu, /791 951 718 RCS Annecy/);
          assert.ok(contenu.includes(desinscription));
        }
      }
    }
  }
});

test("un numéro manquant dans un seul format bloque le message, même si le texte le cite ailleurs", () => {
  const des = "https://passio.example/stop";
  const video = { jointe: true };
  const m = C.composer(PROSPECT, REGLAGES, { desinscription: des, video });
  for (const format of ["texte", "html"]) {
    for (const numero of ["791 951 718 00026", "791 951 718 RCS Annecy"]) {
      const incomplet = { ...m, [format]: numero + " " + m[format].replace(numero, "") };
      assert.deepEqual(C.contenuComplet(incomplet, REGLAGES, PROSPECT, des, video), ["signature"]);
    }
  }
  assert.deepEqual(C.contenuComplet({ ...m, html: "" }, REGLAGES, PROSPECT, des, video), ["signature"]);
});

test("la signature commerciale reprend les identifiants des mentions publiques de l'entrepreneur", (t) => {
  const { PASSIO_EDITEUR } = chargerTextes(resolve(import.meta.dirname, "../.."));
  if (!PASSIO_EDITEUR.entrepreneur) return t.skip("Mentions de l'entrepreneur absentes avant la PR #1430");
  assert.equal(PASSIO_EDITEUR.regime, "entrepreneur");
  const { siret, rcs } = PASSIO_EDITEUR.entrepreneur;
  assert.ok(C.SIGNATURE.includes(`SIRET ${siret} — ${rcs}`));
});

test("créateur, investisseur, relance : l'angle change, jamais une promesse inventée", async () => {
  const des = "https://x/d";
  const video = { jointe: false, lien: REGLAGES.lien_video };
  assert.match(C.composer({ ...PROSPECT, categorie: "createur" }, REGLAGES, { desinscription: des, video }).texte, /collaboration adaptée à votre activité/);
  const inv = C.composer({ ...PROSPECT, piste: "investisseur", categorie: "investisseur" }, { ...REGLAGES, lien_dossier_investisseur: "https://passio.example/dossier.pdf" }, { desinscription: des, video });
  assert.equal(inv.objet, "PASSIO — présentation du projet");
  assert.match(inv.texte, /Dossier investisseur : https:\/\/passio\.example\/dossier\.pdf/);
  const rel = C.composer(PROSPECT, REGLAGES, { desinscription: des, video, relance: true });
  assert.match(rel.objet, /petit rappel/);
  assert.match(rel.texte, /revenir vers vous/);
  for (const m of [inv, rel]) assert.doesNotMatch(m.texte, /\d+ ?(utilisateurs|membres|%)/, "aucun chiffre inventé");
});

test("élision : de pêche, d'astronomie, d'horlogerie", () => {
  assert.equal(C.de("pêche"), "de pêche"); assert.equal(C.de("astronomie"), "d'astronomie"); assert.equal(C.de("horlogerie"), "d'horlogerie");
});

test("campagne suivie : passion → [a-z0-9_-]{1,32}, accents retirés, repli « general »", () => {
  assert.equal(C.campagneDe({ passion: "Détection de métaux" }), "detection-de-metaux");
  assert.equal(C.campagneDe({ passion: "" }), "general");
  assert.equal(C.campagneDe({ campagne: "annecy_s1", passion: "x" }), "annecy_s1");
});

test("désinscription signée : la bonne signature passe, une autre ou un autre id non", async () => {
  const s = await C.signer("secret", PROSPECT.id);
  assert.equal(await C.verifierSignature("secret", PROSPECT.id, s), true);
  assert.equal(await C.verifierSignature("secret", "autre-id", s), false);
  assert.equal(await C.verifierSignature("autre-secret", PROSPECT.id, s), false);
  assert.equal(await C.verifierSignature("", PROSPECT.id, s), false);
  assert.equal(await C.verifierSignature("secret", PROSPECT.id, s.slice(1)), false);
});

function fauxFetch(regles) {
  const appels = [];
  const f = async (url, init = {}) => {
    appels.push({ url, init });
    for (const [motif, rep] of regles) if (url.includes(motif)) return typeof rep === "function" ? rep(url, init) : rep;
    throw new Error("hôte inattendu : " + url);
  };
  f.appels = appels;
  return f;
}
const tete = (status, type = "text/html", octets = 0) => new Response(null, { status, headers: { "content-type": type, "content-length": String(octets) } });

test("ressources vérifiées : MP4 trop lourd ou absent → pas de pièce jointe, le lien vidéo la remplace", async () => {
  const ok = await C.verifierRessources(fauxFetch([[".mp4", tete(200, "video/mp4", 2277264)], ["/presentation/", tete(200)], ["netlify.app/", tete(200)]]), REGLAGES);
  assert.deepEqual(ok.video, { jointe: true, octets: 2277264, lien: REGLAGES.lien_video });
  const lourd = await C.verifierRessources(fauxFetch([[".mp4", tete(200, "video/mp4", 9_000_000)], ["/presentation/", tete(200)], ["netlify.app/", tete(200)]]), REGLAGES);
  assert.equal(lourd.video.jointe, false);
  assert.match(lourd.problemes.join(), /refusée/);
  const absent = await C.verifierRessources(fauxFetch([[".mp4", tete(404)], ["/presentation/", tete(200)], ["netlify.app/", tete(200)]]), REGLAGES);
  assert.equal(absent.video.jointe, false);
  assert.equal(absent.video.lien, REGLAGES.lien_video);
});

test("fournisseur : « envoyé » seulement avec un identifiant de message ; pièce jointe et désinscription un clic dans la charge", async () => {
  const msg = { objet: "o", texte: "t", html: "h", desinscription: "https://x/d" };
  const ch = C.charge("brevo", REGLAGES, PROSPECT, msg, { jointe: true });
  assert.equal(ch.corps.attachment[0].url, REGLAGES.piece_jointe_url);
  assert.equal(ch.corps.headers["List-Unsubscribe"], "<https://x/d>");
  assert.equal(ch.corps.replyTo.email, REGLAGES.reponse_a);
  assert.equal(C.charge("brevo", REGLAGES, PROSPECT, msg, { jointe: false }).corps.attachment, undefined);
  assert.equal(C.charge("resend", REGLAGES, PROSPECT, msg, { jointe: true }).corps.attachments[0].path, REGLAGES.piece_jointe_url);
  const four = { nom: "brevo", cle: "k" };
  assert.deepEqual(await C.envoyer(fauxFetch([["brevo", new Response(JSON.stringify({ messageId: "<m1@brevo>" }), { status: 201 })]]), four, "k", ch), { ok: true, messageId: "<m1@brevo>" });
  const sansId = await C.envoyer(fauxFetch([["brevo", new Response("{}", { status: 201 })]]), four, "k", ch);
  assert.equal(sansId.ok, false, "201 sans identifiant n'est pas une preuve d'envoi");
  const refus = await C.envoyer(fauxFetch([["brevo", new Response(JSON.stringify({ code: "unauthorized", message: "Key not found" }), { status: 401 })]]), four, "k", ch);
  assert.equal(refus.ok, false); assert.equal(refus.status, 401);
  const reseau = await C.envoyer(async () => { throw new Error("coupure"); }, four, "k", ch);
  assert.match(reseau.erreur, /réseau/);
});

test("événements Brevo et Resend → statuts ; l'inconnu est ignoré", () => {
  assert.deepEqual(C.lireEvenements({ event: "delivered", "message-id": "<a>" }), [{ messageId: "<a>", type: "delivre" }]);
  assert.deepEqual(C.lireEvenements([{ event: "spam", "message-id": "<b>" }, { event: "inconnu", "message-id": "<c>" }]), [{ messageId: "<b>", type: "plainte" }]);
  assert.deepEqual(C.lireEvenements({ type: "email.bounced", data: { email_id: "r1" } }), [{ messageId: "r1", type: "rebond" }]);
  assert.deepEqual(C.lireEvenements("n'importe quoi"), []);
});

// ─── Le passage, de bout en bout ───────────────────────────────────────────
function fausseBase({ reglages = REGLAGES, lot = [PROSPECT], compteurs = { envoyes: 0, erreurs: 0, plaintes: 0 }, agents = [{ id: "envoi", actif: true }] } = {}) {
  const appels = [];
  const rpc = async (nom, args) => {
    appels.push({ nom, args });
    if (nom === "commercial_etat") return { data: { reglages, agents }, error: null };
    if (nom === "commercial_compteurs_jour") return { data: compteurs, error: null };
    if (nom === "commercial_reserver") return { data: lot, error: null };
    return { data: null, error: null };
  };
  rpc.appels = appels;
  rpc.noms = () => appels.map((a) => a.nom);
  rpc.envois = () => appels.filter((a) => a.nom === "commercial_noter_envoi").map((a) => a.args.p);
  return rpc;
}
const RESEAU_OK = () => fauxFetch([
  ["api.brevo.com", () => new Response(JSON.stringify({ messageId: "<id-" + Math.random() + ">" }), { status: 201 })],
  [".mp4", tete(200, "video/mp4", 2277264)], ["/presentation/", tete(200)], ["netlify.app/", tete(200)],
]);
// ⚠️ LA DOUBLURE REND CE QUE REND supabase-js (2026-12-21). `admin.rpc(…)` n'est PAS une promesse : c'est un
// constructeur de requête qui s'attend (`then`) et n'a pas de `.catch`. Doublé par une fonction `async`, le
// banc laissait passer `deps.rpc(…).catch(…)` — qui levait en production à chaque note. `commeSupabase`
// retire donc tout ce qu'une vraie promesse a de plus : le passage entier tourne sur cette forme.
const commeSupabase = (rpc) => Object.assign((nom, args) => { const p = rpc(nom, args); return { then: (ok, ko) => p.then(ok, ko) }; }, rpc);
const deps = (rpc, fetch, extra = {}) => ({ rpc: commeSupabase(rpc), fetch, env: ENV_OK, maintenant: LUNDI_10H, base: "https://x.supabase.co", secret: "s", ...extra });

test("passage prêt : vérifie, envoie avec la vidéo, note l'identifiant du fournisseur", async () => {
  const rpc = fausseBase(); const f = RESEAU_OK();
  const b = await C.passage(deps(rpc, f));
  assert.equal(b.envoyes, 1);
  const [e] = rpc.envois();
  assert.equal(e.statut, "envoye"); assert.equal(e.piece_jointe, true); assert.match(e.message_id, /^<id-/);
  const envoi = f.appels.find((a) => a.url.includes("brevo"));
  const corps = JSON.parse(envoi.init.body);
  assert.equal(corps.to[0].email, PROSPECT.email);
  assert.ok(corps.textContent.includes("/functions/v1/commercial?desinscription=" + PROSPECT.id));
});

test("passage bloqué : envois coupés, sans clé, dimanche, quota atteint → aucune réservation, aucun envoi", async () => {
  for (const [nom, d] of [
    ["coupé", deps(fausseBase({ reglages: { ...REGLAGES, envois_actifs: false } }), RESEAU_OK())],
    ["sans clé", deps(fausseBase(), RESEAU_OK(), { env: env({}) })],
    ["dimanche", deps(fausseBase(), RESEAU_OK(), { maintenant: DIMANCHE })],
    ["quota", deps(fausseBase({ compteurs: { envoyes: 15, erreurs: 0, plaintes: 0 } }), RESEAU_OK())],
    ["agent suspendu", deps(fausseBase({ agents: [{ id: "envoi", actif: false }] }), RESEAU_OK())],
  ]) {
    await C.passage(d);
    assert.ok(!d.rpc.noms().includes("commercial_reserver"), nom);
    assert.equal(d.fetch.appels.filter((a) => a.url.includes("brevo")).length, 0, nom);
  }
});

test("disjoncteur : une plainte ou trop d'erreurs coupe les envois et le note en incident", async () => {
  const rpc = fausseBase({ compteurs: { envoyes: 8, erreurs: 4, plaintes: 0 } });
  const b = await C.passage(deps(rpc, RESEAU_OK()));
  assert.ok(b.blocages.includes("disjoncteur"));
  assert.deepEqual(rpc.appels.find((a) => a.nom === "commercial_regler").args, { p: { envois_actifs: false } });
  assert.ok(rpc.appels.some((a) => a.nom === "commercial_noter" && a.args.p_niveau === "incident"));
  const rpc2 = fausseBase({ compteurs: { envoyes: 3, erreurs: 0, plaintes: 1 } });
  await C.passage(deps(rpc2, RESEAU_OK()));
  assert.ok(rpc2.noms().includes("commercial_regler"));
});

test("app injoignable ou aucune vidéo : rien ne part, incident noté", async () => {
  const rpc = fausseBase();
  const f = fauxFetch([["netlify.app", tete(503)]]);
  await C.passage(deps(rpc, f));
  assert.ok(!rpc.noms().includes("commercial_reserver"));
  assert.ok(rpc.appels.some((a) => a.nom === "commercial_noter" && /retenus/.test(a.args.p_message)));
});

test("refus de la clé (401) : erreur notée, le passage s'arrête au premier refus", async () => {
  const rpc = fausseBase({ lot: [PROSPECT, { ...PROSPECT, id: "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb" }] });
  const f = fauxFetch([["api.brevo.com", new Response(JSON.stringify({ code: "unauthorized" }), { status: 401 })], [".mp4", tete(200, "video/mp4", 100)], ["/presentation/", tete(200)], ["netlify.app/", tete(200)]]);
  const b = await C.passage(deps(rpc, f));
  assert.equal(b.envoyes, 0); assert.equal(b.erreurs, 1);
  assert.equal(rpc.envois().length, 1);
  assert.equal(rpc.envois()[0].statut, "erreur");
});

test("relance : un prospect déjà contacté une fois reçoit le message de relance", async () => {
  const rpc = fausseBase({ lot: [{ ...PROSPECT, statut: "contacte", nb_contacts: 1 }] });
  const f = RESEAU_OK();
  await C.passage(deps(rpc, f));
  assert.equal(rpc.envois()[0].type, "relance");
  assert.match(JSON.parse(f.appels.find((a) => a.url.includes("brevo")).init.body).subject, /petit rappel/);
});

test("une base en panne n'abat pas le passage : incident noté, aucun envoi", async () => {
  const rpc = async (nom) => (nom === "commercial_noter" ? { data: null, error: null } : { data: null, error: { message: "base indisponible" } });
  const b = await C.passage(deps(rpc, RESEAU_OK()));
  assert.match(b.problemes.join(), /base indisponible/);
  assert.equal(b.envoyes, 0);
});

test("10 h : un agent de recherche muet depuis 30 h est NOTÉ en incident, et le passage continue", async () => {
  // Le défaut de production : cette note levait (`.catch` absent du constructeur de requête), le `catch` du
  // passage notait à son tour, levait aussi, et la fonction rendait 500 — chaque jour à 10 h.
  const rpc = fausseBase({ agents: [{ id: "envoi", actif: true }, { id: "communautes", actif: true, dernier_battement: null }, { id: "passions", actif: true, dernier_battement: new Date(LUNDI_10H - 3600 * 1000).toISOString() }, { id: "createurs", actif: false, dernier_battement: null }] });
  const b = await C.passage(deps(rpc, RESEAU_OK()));
  const notes = rpc.appels.filter((a) => a.nom === "commercial_noter").map((a) => a.args);
  assert.deepEqual(notes.map((n) => [n.p_agent, n.p_niveau]), [["communautes", "incident"]], "le muet seulement : ni l'agent vivant, ni l'agent suspendu");
  assert.match(notes[0].p_message, /sans activité depuis plus de 30 h/);
  assert.deepEqual(b.problemes, [], "la note n'a rien cassé");
  assert.equal(b.envoyes, 1, "le passage a continué jusqu'à l'envoi");
});

test("une note refusée ou en panne ne casse pas le passage", async () => {
  for (const reponse of [async () => ({ data: null, error: { message: "refus" } }), async () => { throw new Error("réseau"); }]) {
    const base = fausseBase({ agents: [{ id: "envoi", actif: true }, { id: "communautes", actif: true, dernier_battement: null }] });
    const rpc = Object.assign(async (nom, args) => (nom === "commercial_noter" ? (base.appels.push({ nom, args }), reponse()) : base(nom, args)), base);
    const erreurs = []; const vraie = console.error; console.error = (...m) => erreurs.push(m.join(" "));
    let b; try { b = await C.passage(deps(rpc, RESEAU_OK())); } finally { console.error = vraie; }
    assert.equal(b.envoyes, 1);
    assert.equal(erreurs.length, 1, "l'échec de la note se lit dans le log de la fonction");
    assert.match(erreurs[0], /commercial_noter/);
  }
});

test("accès : la règle recopiée dit exactement ce que dit celle du pilotage", () => {
  assert.equal(C.COMPTE_PILOTE, P.COMPTE_PILOTE);
  const cas = [null, {}, { email: P.COMPTE_PILOTE }, { email: P.COMPTE_PILOTE, email_confirmed_at: "x" }, { email: " PassioAdmin@gmail.com ", confirmed_at: "x" },
    { email: "autre@exemple.fr", email_confirmed_at: "x" }];
  for (const u of cas) for (const extra of ["", "autre@exemple.fr", " , "]) assert.equal(C.autorise(u, extra), P.autorise(u, extra), JSON.stringify([u, extra]));
  for (const [a, b] of [["a", "a"], ["a", "b"], ["", ""], ["abc", "ab"], ["s", ""]]) assert.equal(C.egaliteConstante(a, b), P.egaliteConstante(a, b));
});

test("24 h/24, 7 j/7 : la nuit et le dimanche envoient aussi, le quota reste étalé sur le reste de la journée", () => {
  const continu = { ...REGLAGES, heure_debut: 0, heure_fin: 24, jours_envoi: [1, 2, 3, 4, 5, 6, 7] };
  assert.equal(C.dansFenetre(continu, DIMANCHE), true);
  assert.equal(C.dansFenetre(continu, new Date("2026-12-14T02:10:00Z")), true);           // 3 h 10 à Paris
  assert.equal(C.partDuPassage(continu, new Date("2026-12-13T23:00:00Z"), 15, 0), 1);     // minuit : 15 sur 96 passages
  assert.equal(C.partDuPassage(continu, new Date("2026-12-14T22:50:00Z"), 15, 5), 10);    // 23 h 50 : le reste, borné à 10
});
