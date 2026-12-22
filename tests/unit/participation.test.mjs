import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../../js/participation.js", import.meta.url), "utf8");

function ouvrir() {
  const contexte = vm.createContext({ MY_UID: "a", state: { user: { eventRsvp: { locale: "maybe" } } } });
  const session = vm.runInContext(code + "\npassioParticipation", contexte);
  return { contexte, session };
}
function differer() {
  let resoudre;
  const attente = new Promise(resolve => { resoudre = resolve; });
  return { attente, resoudre };
}
function lecteur(...resultats) {
  const champs = [];
  return {
    champs,
    from(table) {
      assert.equal(table, "event_attendees");
      return { select(colonnes) {
        champs.push(colonnes);
        return { eq: () => resultats.shift() };
      } };
    },
  };
}
const serveur = id => ({ fromSupabase: id !== "locale" });
const reponse = rsvp => ({ data: [{ event_id: "atelier", rsvp }] });

test("deux lectures en ordre inverse ne rétablissent pas une réponse périmée", async () => {
  const { contexte, session } = ouvrir();
  const s = session(), lent = differer();
  const premiere = s.lire(lecteur(lent.attente));
  const suivante = await s.lire(lecteur(reponse("waitlist")));
  assert.equal(s.fusionner(suivante, true, serveur), true);
  lent.resoudre(reponse("going"));
  assert.equal(s.fusionner(await premiere, true, serveur), false);
  assert.equal(contexte.state.user.eventRsvp.atelier, "waitlist");
  assert.deepEqual([...contexte.state.user.joinedEvents], ["locale"]);
});

test("une écriture protège son activité seule et la lecture suivante reprend la main", async () => {
  const { contexte, session } = ouvrir();
  const s = session(), user = contexte.state.user;
  const avant = await s.lire(lecteur({ data: [{ event_id: "autre", rsvp: "going" }] }));
  await s.executer("atelier", async poser => { poser(); user.eventRsvp.atelier = "maybe"; });
  assert.equal(s.fusionner(avant, true, serveur), true);
  assert.equal(user.eventRsvp.atelier, "maybe");
  assert.equal(user.eventRsvp.autre, "going");
  const apres = await s.lire(lecteur({ data: [] }));
  s.fusionner(apres, true, serveur);
  assert.deepEqual(user.eventRsvp, { locale: "maybe" });
});

test("les files sont indépendantes, une erreur ne bloque pas la suite et les gardes ne datent rien", async () => {
  const { contexte, session } = ouvrir();
  const s = session(), lent = differer(), ordre = [];
  const avant = await s.lire(lecteur(reponse("going")));
  const premier = s.executer("atelier", async () => { await lent.attente; throw Error("arrêt"); });
  const second = s.executer("atelier", async () => { ordre.push(2); });
  await s.executer("autre", async () => { ordre.push(1); });
  assert.deepEqual(ordre, [1]);
  lent.resoudre();
  await assert.rejects(premier, /arrêt/);
  await second;
  assert.deepEqual(ordre, [1, 2]);
  s.fusionner(avant, true, serveur);
  assert.equal(contexte.state.user.eventRsvp.atelier, "going");
});

test("une lecture, un geste en attente et la temporisation ne suivent pas un changement de compte", async () => {
  const { contexte, session } = ouvrir();
  const s = session(), lent = differer(), appels = [];
  const donnees = await s.lire(lecteur(reponse("going")));
  const premier = s.executer("atelier", () => lent.attente);
  const second = s.executer("atelier", () => appels.push("ancien"));
  contexte.MY_UID = "b";
  contexte.state = { user: {} };
  const nouveau = session();
  assert.equal(nouveau.lectureRecente(), false);
  assert.equal(nouveau.fusionner(donnees, true, serveur), false);
  assert.deepEqual(contexte.state.user, {});
  await nouveau.executer("atelier", () => appels.push("nouveau"));
  lent.resoudre();
  await Promise.all([premier, second]);
  assert.deepEqual(appels, ["nouveau"]);
});

test("réseau, refus et données absentes ne sont pas des réponses positives", async () => {
  const { session } = ouvrir();
  for (const erreur of [{ code: "503" }, { code: "42501" }, { code: "PGRST204", message: "autre colonne" }]) {
    const source = lecteur({ error: erreur }, reponse("going"));
    assert.equal(await session().lire(source, e => e.code === "42501"), null);
    assert.equal(source.champs.length, 1);
  }
  assert.equal(await session().lire(lecteur({ data: null })), null);
  const ancien = lecteur({ error: { code: "42703", message: "column event_attendees.rsvp does not exist" } }, reponse(undefined));
  const donnees = await session().lire(ancien, () => false);
  assert.equal(donnees.atelier.rsvp, "going");
  assert.equal(ancien.champs[1], "event_id");
  const sansPointage = lecteur({ error: { code: "42703", message: "checked_in_at" } }, reponse("waitlist"));
  const conservees = await session().lire(sansPointage, () => false);
  assert.equal(conservees.atelier.rsvp, "waitlist");
  assert.equal(sansPointage.champs[1], "event_id,rsvp");
});

test("un ancien schéma ne transforme pas un refus, une hésitation ou une attente en place prise", async () => {
  const { session } = ouvrir();
  for (const choix of ["declined", "maybe", "waitlist", "going"]) {
    const tentatives = [];
    const absence = { error: { code: "PGRST204", message: "Colonne rsvp absente" } };
    const client = {
      from: () => client, update: () => client, eq: () => client, select: async () => absence,
      insert: async ligne => {
        tentatives.push(ligne.rsvp);
        return ligne.rsvp ? absence : { error: { code: "23505" } };
      },
    };
    const resultat = await session().enregistrer(client, "atelier", choix, async () => {});
    assert.equal(resultat.ok, false);
    assert.deepEqual(tentatives, choix === "going" ? ["going", undefined] : [choix]);
  }
});

test("aucune insertion sous un autre compte si la session change pendant la mise à jour", async () => {
  const { contexte, session } = ouvrir();
  let inserts = 0;
  const client = {
    from: () => client, update: () => client, eq: () => client,
    select: async () => { contexte.MY_UID = "b"; return { data: [] }; },
    insert: () => { inserts++; return {}; },
  };
  const resultat = await session().enregistrer(client, "atelier", "going", async () => {});
  assert.equal(resultat.ok, false);
  assert.equal(inserts, 0);
});

test("le retrait est réservé au compte initial et ignore un verdict tardif après une bascule", async () => {
  for (const bascule of [false, true]) {
    const { contexte, session } = ouvrir();
    const filtre = [], lent = differer();
    const client = {
      from: () => client, delete: () => client,
      eq: (colonne, valeur) => { filtre.push([colonne, valeur]); return client; },
      select: () => lent.attente,
    };
    let validations = 0;
    const retrait = session().retirer(client, "atelier", res => { validations++; return { ok: !res.error }; });
    if (bascule) contexte.MY_UID = "b";
    lent.resoudre({ data: [{ event_id: "atelier" }] });
    assert.equal(await retrait, !bascule);
    assert.deepEqual(filtre, [["event_id", "atelier"], ["user_id", "a"]]);
    assert.equal(validations, bascule ? 0 : 1);
  }
});
