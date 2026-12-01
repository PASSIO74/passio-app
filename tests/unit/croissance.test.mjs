// Croissance, coût et pré-tri (2026-11-01) — la logique pure de l'onglet
// Croissance (`_shared/croissance.js`) et ce que la capacité ajoute à « À faire »
// (`_shared/pilotage.js`). Les fichiers éprouvés sont CEUX que Deno déploie.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { croissance, retentionCohorte, parValeur, libelleSource, entonnoir, ETAPES_ENTONNOIR } from "../../supabase/functions/_shared/croissance.js";
import { jauges, coutMensuel, bandePassanteEstimee, OCTETS_PAR_VERSION, VERSIONS_PAR_MOIS, OCTETS_PAGE, JOURS_PAR_MOIS, aFaire, PLAFONDS } from "../../supabase/functions/_shared/pilotage.js";

const J = (s) => Date.parse(s + "T12:00:00Z");

test("① rétention : une fenêtre pas encore passée pour TOUS les comptes n'a pas de taux", () => {
  const c = { semaine: "2026-10-26", taille: 10, j1: 4, j7: 2, j30: 0, dernier: "2026-10-30" };
  // Le 31/10 à midi : le lendemain du plus jeune n'est pas fini.
  assert.deepEqual(retentionCohorte(c, J("2026-10-31")), { semaine: "2026-10-26", taille: 10, j1: null, j7: null, j30: null });
  // Le 01/11 : J1 mûr (fin du 31/10 passée), J7 non.
  const r = retentionCohorte(c, J("2026-11-01"));
  assert.equal(r.j1, 40); assert.equal(r.j7, null); assert.equal(r.j30, null);
  // J7 mûr après la fin de dernier + 13, J30 après dernier + 36.
  assert.equal(retentionCohorte(c, J("2026-11-12")).j7, null, "dernier + 13 (12/11) pas fini");
  assert.equal(retentionCohorte(c, J("2026-11-13")).j7, 20);
  assert.equal(retentionCohorte(c, J("2026-12-06")).j30, 0);
  assert.equal(retentionCohorte({ ...c, taille: 0 }, J("2027-01-01")).j1, null, "cohorte vide : pas de 0 %");
});

test("② sources : conversion par source, tri par inscriptions, libellés", () => {
  const cumul = [
    { mesure: "visite", valeur: "instagram", n: 200 }, { mesure: "visite", valeur: "direct", n: 50 },
    { mesure: "inscription", valeur: "instagram", n: 20 }, { mesure: "inscription", valeur: "lien", n: 5 },
    { mesure: "inscription_lien", valeur: "google", n: 3 }, { mesure: "inscription_lien", valeur: "email", n: 2 },
    { mesure: "lien_cree", valeur: "post", n: 30 }, { mesure: "lien_partage", valeur: "whatsapp", n: 12 },
    { mesure: "lien_ouvert", valeur: "external", n: 9 }, { mesure: "campagne", valeur: "lancement", n: 7 }, { mesure: "campagne", valeur: "?", n: 1 },
  ];
  const c = croissance({ jours: 30, cumul, actifs: [], cohortes: [] }, J("2026-11-01"));
  assert.equal(c.visites, 250); assert.equal(c.inscriptions, 25); assert.equal(c.conversion, 10);
  assert.deepEqual(c.sources.map((s) => s.source), ["instagram", "lien", "direct"]);
  assert.equal(c.sources[0].conversion, 10);
  assert.equal(c.sources[1].conversion, null, "aucune visite connue : pas de taux inventé");
  assert.equal(c.sources[0].libelle, "Instagram");
  assert.deepEqual(c.liens, { crees: 30, partages: 12, ouverts: 9, inscriptions: 5, canaux: [{ valeur: "whatsapp", n: 12 }] });
  assert.equal(c.viralite, 20, "5 inscriptions par lien sur 25");
  assert.deepEqual(c.campagnes, [{ valeur: "lancement", n: 7 }], "« ? » n'est pas une campagne");
  assert.equal(libelleSource("inconnue"), "inconnue");
});

test("③ actifs : hier et la moyenne des 7 jours pleins (aujourd'hui exclu)", () => {
  const actifs = [
    { jour: "2026-10-24", n: 100 }, { jour: "2026-10-25", n: 10 }, { jour: "2026-10-26", n: 10 }, { jour: "2026-10-27", n: 10 },
    { jour: "2026-10-28", n: 10 }, { jour: "2026-10-29", n: 10 }, { jour: "2026-10-30", n: 10 }, { jour: "2026-10-31", n: 17 }, { jour: "2026-11-01", n: 999 },
  ];
  const c = croissance({ cumul: [], actifs, cohortes: [] }, J("2026-11-01"));
  assert.equal(c.actifsHier, 17);
  assert.equal(c.moyenne7, 11, "25/10 → 31/10 : (6×10 + 17) / 7");
  assert.equal(croissance(null), null);
});

test("④ parValeur additionne une même valeur sur plusieurs jours", () => {
  assert.deepEqual(parValeur([{ mesure: "visite", valeur: "x", n: 2 }, { mesure: "visite", valeur: "x", n: 3 }, { mesure: "autre", valeur: "x", n: 9 }], "visite"), [{ valeur: "x", n: 5 }]);
});

test("⑤ jauges : chaque jauge porte son geste et son prix ; la bande passante est estimée", () => {
  const js = jauges({ connexions: 400, emails: 10, base: null, stockage: 0, telemetrie: 0 });
  const co = js.find((j) => j.cle === "connexions");
  assert.equal(co.couleur, "orange"); assert.match(co.geste, /spend cap/); assert.equal(co.prix, PLAFONDS.connexions.prix);
  assert.equal(js.find((j) => j.cle === "base").geste, PLAFONDS.base.geste, "même non mesurée, le geste est connu");
  assert.equal(js.some((j) => j.cle === "bandePassante"), false, "sans appareils lus, pas de jauge inventée");
  // Versions ET une page par jour (2026-11-09) : la page n'était pas comptée.
  assert.equal(bandePassanteEstimee(1000), Math.round(1000 * (VERSIONS_PAR_MOIS * OCTETS_PAR_VERSION + JOURS_PAR_MOIS * OCTETS_PAGE)));
  assert.ok(bandePassanteEstimee(1000) > Math.round(1000 * VERSIONS_PAR_MOIS * OCTETS_PAR_VERSION), "la page compte");
  assert.equal(OCTETS_PAGE, 106 * 1024);
  assert.equal(bandePassanteEstimee(null), null); assert.equal(bandePassanteEstimee(-1), null);
  // 2 500 appareils/jour × (40 × 0,75 Mo + 30 × 106 Ko) ≈ 81 Go : orange sur 100 Go.
  const bp = jauges({ bandePassante: bandePassanteEstimee(2500) }).find((j) => j.cle === "bandePassante");
  assert.equal(bp.couleur, "orange"); assert.equal(bp.estimation, true);
});

test("⑥ coût : forfaits payés + gestes des jauges orange ou rouges seulement", () => {
  const c = coutMensuel([
    { libelle: "A", couleur: "orange", prix: 10, geste: "g" }, { libelle: "B", couleur: "rouge", prix: 15 },
    { libelle: "C", couleur: "vert", prix: 99 }, { libelle: "D", couleur: "orange", prix: 0 },
  ]);
  assert.equal(c.actuel, 25); assert.equal(c.aPrevoir, 25);
  assert.deepEqual(c.lignes.filter((l) => l.aPrevoir).map((l) => l.libelle), ["A", "B"]);
  assert.equal(coutMensuel(null).aPrevoir, 0);
});

test("⑦ « À faire » : une jauge orange dit le geste et le prix ; une publication masquée attend une décision", () => {
  const d = {
    capacite: { jauges: jauges({ connexions: 360 }) },
    signalements: { liste: [], masques: [{ id: "p_1", signaleurs: 3, le: "2026-11-01T10:00:00Z", extrait: "texte de l'auteur" }] },
  };
  const l = aFaire(d, J("2026-11-01"));
  const cap = l.find((x) => x.id === "capacite:connexions");
  assert.equal(cap.etiquette, "72 %"); assert.match(cap.reference, /Supabase/); assert.match(cap.reference, /€\/mois/);
  const m = l.find((x) => x.id === "masque:p_1");
  assert.equal(m.prio, 1);
  assert.deepEqual(m.gestes.map((g) => g.corps), [{ action: "masquage", id: "p_1", decision: "garder" }, { action: "masquage", id: "p_1", decision: "retablir" }], "« Régler » la laisse masquée ; la rétablir reste un choix");
  assert.match(m.quoi, /Rien n'est supprimé/);
  assert.match(m.detail, /texte de l'auteur/);
});

test("⑧ la fonction déployée lit la croissance et décide du masquage", () => {
  const src = fs.readFileSync("supabase/functions/pilotage/index.ts", "utf8");
  assert.match(src, /croissance: lireCroissance\(admin\)/);
  assert.match(src, /case "masquage": return deciderMasquage/);
  assert.match(src, /\.is\("decision", null\)/, "une décision ne s'écrase jamais");
  assert.match(src, /estObjetAbsent\(error\)\) return \{ absente: true/, "migration pas appliquée : « Pas encore allumée », jamais une panne");
});

test("⑨ les migrations : pré-tri borné (3 anciens, restrictive, jamais de suppression), paliers après agrégation", () => {
  const mig = fs.readFileSync("migrations/migration_moderation_pretri_2026-11-01.sql", "utf8");
  assert.match(mig, /interval '7 days'/, "ancienneté des signaleurs");
  assert.match(mig, /n >= 3/);
  assert.match(mig, /as restrictive for select/);
  assert.match(mig, /where public\.contenus_masques\.decision is null/, "une décision du pilote n'est jamais écrasée");
  assert.doesNotMatch(mig, /delete from public\.posts/i, "le pré-tri ne supprime jamais");
  const cr = fs.readFileSync("migrations/migration_croissance_2026-11-01.sql", "utf8");
  const corps = cr.slice(cr.indexOf("function public.purge_telemetrie_paliers"));
  assert.ok(corps.indexOf("perform public.agreger_croissance") < corps.indexOf("delete from public.telemetry_events"), "agréger AVANT de purger");
  assert.match(cr, /references auth\.users \(id\) on delete cascade/, "l'activité part avec le compte");
  for (const f of ["pilotage_croissance(integer)", "purge_telemetrie_paliers()", "agreger_croissance(date)"]) {
    assert.ok(cr.includes("revoke execute on function public." + f + " from public, anon, authenticated"), f + " fermée aux clients");
  }
});

test("⑩ entonnoir d'inscription : étapes obligatoires, Google compté avec l'e-mail, maillon faible jamais au-delà de 100 %", () => {
  assert.deepEqual(ETAPES_ENTONNOIR.map((e) => e.mesure),
    ["premiere_visite", "bienvenue_vue", "formulaire_inscription", "inscription_envoyee"]);
  const cumul = [
    { mesure: "premiere_visite", valeur: "0", n: 30 }, { mesure: "premiere_visite", valeur: "1", n: 10 },
    { mesure: "bienvenue_vue", valeur: "0", n: 36 },
    { mesure: "passions_choisies", valeur: "bienvenue", n: 9 },
    { mesure: "formulaire_inscription", valeur: "bienvenue", n: 6 },
    { mesure: "inscription_envoyee", valeur: "email", n: 3 },
    { mesure: "inscription_attente", valeur: "?", n: 3 },
    { mesure: "depart_google", valeur: "signup", n: 2 }, { mesure: "depart_google", valeur: "signin", n: 5 },
    { mesure: "inscription_refusee", valeur: "deja_utilise", n: 1 },
    { mesure: "visite", valeur: "direct", n: 99 },
  ];
  const e = entonnoir(cumul);
  // 3 e-mails + 2 départs Google de CRÉATION (les connexions Google ne comptent pas).
  assert.deepEqual(e.etapes.map((x) => [x.n, x.passage]), [[40, null], [36, 90], [6, 17], [5, 83]]);
  assert.equal(e.faible, "formulaire_inscription");
  assert.equal(e.google, 2);
  assert.equal(e.passions, 9, "facultatif : une information, jamais une marche");
  assert.equal(e.attente, 3);
  assert.deepEqual(e.refus, [{ valeur: "deja_utilise", n: 1 }]);
  assert.equal(e.vide, false);
  // Un passage > 100 % (connexion puis bascule sur la création) n'est jamais le maillon faible.
  const e3 = entonnoir([{ mesure: "premiere_visite", valeur: "0", n: 10 }, { mesure: "bienvenue_vue", valeur: "0", n: 8 },
    { mesure: "formulaire_inscription", valeur: "x", n: 2 }, { mesure: "inscription_envoyee", valeur: "email", n: 3 }]);
  assert.equal(e3.etapes[3].passage, 150);
  assert.equal(e3.faible, "formulaire_inscription");
  // Une étape à zéro devant : le passage suivant est null (pas de base), jamais un faux taux.
  const e2 = entonnoir([{ mesure: "bienvenue_vue", valeur: "0", n: 4 }]);
  assert.equal(e2.etapes[1].passage, null);
  assert.equal(e2.faible, "formulaire_inscription", "4 cartes vues, 0 formulaire : 0 %, un vrai décrochage");
  assert.equal(entonnoir([]).vide, true);
  assert.equal(croissance({ cumul }).entonnoir.etapes[0].n, 40);
});

test("⑪ migration de l'entonnoir : une clé par appareil, valeurs réduites, fonction toujours fermée", () => {
  const mig = fs.readFileSync("migrations/migration_croissance_entonnoir_2026-12-01.sql", "utf8");
  for (const e of ETAPES_ENTONNOIR) assert.ok(mig.includes("'" + e.mesure + "'"), e.mesure + " agrégée");
  for (const a of ["first_run_started", "welcome_shown", "guest_passions_saved", "guest_signup_started", "auth_submitted", "auth_google_started", "signup_refused", "signup_pending_confirmation"]) {
    assert.ok(mig.includes("'" + a + "'"), a + " lue");
  }
  assert.match(mig, /regexp_replace\(lower\(coalesce\(m\.valeur, ''\)\), '\[\^a-z0-9_\.-\]'/, "valeurs réduites");
  assert.match(mig, /\(t\.meta ->> 'trafic'\) is null/, "public seulement");
  assert.match(mig, /security definer/i);
  assert.match(mig, /^begin;$/m); assert.match(mig, /^commit;$/m);
  // Contre-revue P0 : sans la classe protégée, purge_telemetrie_breve vide l'agrégat en ~50 h.
  const prot = mig.slice(mig.indexOf("function public.telemetrie_protegee"), mig.indexOf("function public.agreger_croissance"));
  for (const a of ["acq_signup", "sentinel_observation_canary", "first_run_started", "welcome_shown", "guest_passions_saved", "guest_signup_started", "auth_submitted", "auth_google_started", "signup_refused", "signup_pending_confirmation"]) {
    assert.ok(prot.includes("'" + a + "'"), a + " protégée de la purge courte");
  }
  assert.match(prot, /immutable/i);
});
