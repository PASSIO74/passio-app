// ═══════════════════════════════════════════════════════════════════════════
// LE ROBOT VISITEUR — SON VOCABULAIRE, FERMÉ (2026-12-23)
//
// Le robot (scripts/robot-visiteur.mjs) rejoue le parcours d'un visiteur sans
// compte contre le site servi. Ce qu'il observe vient d'une page PUBLIQUE, qui
// affiche le contenu des membres : un texte de publication, un message d'erreur
// qui le cite. Rien de cela ne doit atteindre une issue (le dépôt est public,
// et « Régler » confie le corps d'une [VEILLE] à un agent).
//
// LA RÈGLE : ce qui sort du robot vers la veille est un IDENTIFIANT D'ÉTAPE de
// la liste ci-dessous, rien d'autre. Le workflow porte une étape GitHub par
// étape du parcours, nommée par son `libelle` ; la veille lit le nom des étapes
// en échec (API GitHub : les noms viennent du fichier de workflow de `main`) et
// ne garde que ceux de cette liste. Le détail — message d'erreur, chemin d'une
// requête — reste dans le journal du passage, assaini (voir `assainir`).
//
// ⚠️ UN LIBELLÉ EST UN NOM D'ÉTAPE YAML : ni deux-points, ni virgule, ni
// guillemet, ni dièse — le lecteur fermé de la gate (scripts/lib/yaml-workflow.js)
// et GitHub doivent le lire à l'identique. tests/unit/robot-visiteur.test.mjs
// confronte cette liste au workflow, dans les deux sens.
// ⚠️ PUR : aucune lecture réseau, aucun navigateur ici — la veille l'importe.
// ═══════════════════════════════════════════════════════════════════════════

/** Les étapes du parcours, dans l'ordre où le robot les joue. `robot` : le robot lui-même (navigateur, script). */
export const ETAPES = Object.freeze([
  Object.freeze({ id: "robot", libelle: "Le robot a joué le parcours" }),
  Object.freeze({ id: "demarrage", libelle: "Le site démarre" }),
  Object.freeze({ id: "fil", libelle: "Le fil affiche des publications" }),
  Object.freeze({ id: "publication", libelle: "Une publication ouvre sa fiche deux fois" }),
  Object.freeze({ id: "profil", libelle: "Un profil ouvre sa page deux fois" }),
  Object.freeze({ id: "inscription", libelle: "La porte du compte mène au formulaire" }),
  Object.freeze({ id: "rencontrer", libelle: "Rencontrer affiche ses activités" }),
  Object.freeze({ id: "navigation", libelle: "La barre du bas mène partout" }),
]);

/** Pourquoi une étape échoue — liste fermée, elle aussi. Le texte ne sert qu'au journal du passage. */
export const MOTIFS = Object.freeze({
  page_http: "la page d'accueil n'a pas répondu correctement",
  erreur_page: "une erreur de code s'est levée dans la page",
  reponse_5xx: "une lecture a reçu une erreur du serveur",
  refus: "la base a refusé une lecture au visiteur",
  absent: "ce qui devait s'afficher n'est pas apparu",
  inerte: "le geste n'a rien produit",
  lecture: "la base n'a pas répondu à la lecture",
  exemples_seuls: "le fil ne montre que des exemples alors que la base sert des publications",
  sans_publication: "la base ne sert plus aucune publication à un visiteur",
  lent: "le parcours a dépassé son délai : le site répond trop lentement",
  fige: "la page ne répond plus (figée)",
  interne: "le robot n'a pas pu jouer cette étape",
  non_jouee: "une étape précédente a arrêté le parcours",
});

/** Ce que le robot remarque sans que ce soit un échec — liste fermée : ces textes vont dans le résumé du passage. */
export const NOTES = Object.freeze({
  reprise: "la première tentative a échoué, la seconde a réussi",
  base_sans_publication: "la base ne sert aucune publication à un visiteur : le fil ne montre que des exemples",
  profil_indisponible: "un profil au moins s'est dit indisponible, un autre a été ouvert",
  sans_activite: "aucune activité à l'écran Rencontrer : la fiche d'une activité n'a pas été ouverte",
  non_robot: "ce navigateur ne s'annonce pas comme un robot : s'il émettait de la télémétrie, elle compterait dans l'audience",
  refus_csp: "la politique de sécurité du site a refusé au moins une ressource pendant le parcours",
  base_en_retard: "la base n'a pas reconnu au moins une lecture (fonction, table ou colonne absente) : un client en avance sur la base, ou une migration en attente",
  ecriture_partie: "un envoi de mesure est parti vers la base : le robot devait le retenir",
});

const PAR_ID = new Map(ETAPES.map((e) => [e.id, e]));
const PAR_LIBELLE = new Map(ETAPES.map((e) => [e.libelle, e]));

/** Le libellé d'une étape, ou null si l'identifiant n'est pas de la liste. */
export const libelleEtape = (id) => (PAR_ID.has(id) ? PAR_ID.get(id).libelle : null);

/**
 * Un texte venu de la page, pour le JOURNAL du passage seulement : une ligne, bornée, sans rien
 * qu'un exécuteur GitHub lirait comme une commande (`::error::…` en début de ligne), ni séquence
 * d'échappement de terminal. Ce texte ne va JAMAIS dans un résumé, une annotation ou une issue.
 */
export function assainir(texte, max = 300) {
  const t = String(texte == null ? "" : texte)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .replace(/::+/g, ":")
    .replace(/##\[/g, "# [")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? t.slice(0, max) + "…" : t;
}

/**
 * Le compte rendu d'un passage (le JSON qu'écrit le robot) → ce qu'il vaut. PUR.
 * Un compte rendu absent, illisible ou incomplet n'est JAMAIS un succès : l'étape `robot` porte
 * l'échec. Une étape que le compte rendu ne nomme pas est « non jouée ».
 *  · `causes` : les étapes qui ont échoué POUR UNE RAISON — ce sont elles, et elles seules, que le
 *    workflow fait rougir, donc que la veille nomme. Une étape « non jouée » n'en est pas une : c'est
 *    la conséquence d'une cause placée avant elle.
 *  · Une étape « non jouée » SANS cause avant elle est un compte rendu incohérent (tronqué, réécrit) :
 *    l'étape `robot` devient la cause — jamais un vert par omission.
 * @returns {{ok:boolean, etapes:Array<{id:string, ok:boolean, motif:string|null}>, echecs:string[], causes:string[]}}
 */
export function verdictRobot(compteRendu) {
  const c = compteRendu && typeof compteRendu === "object" ? compteRendu : null;
  const lues = new Map();
  for (const e of (c && Array.isArray(c.etapes) ? c.etapes : [])) {
    if (!e || !PAR_ID.has(e.id) || lues.has(e.id)) continue;
    const motif = typeof e.motif === "string" && Object.prototype.hasOwnProperty.call(MOTIFS, e.motif) ? e.motif : null;
    // Une étape n'est réussie que si elle le DIT (`ok: true`) et ne porte aucun motif.
    const ok = e.ok === true && !e.motif;
    lues.set(e.id, { id: e.id, ok, motif: ok ? null : (motif || "interne") });
  }
  const valide = !!c && c.version === 1 && lues.size > 0;
  const etapes = ETAPES.map((e) => {
    if (e.id === "robot") {
      if (!valide) return { id: "robot", ok: false, motif: "interne" };
      return lues.get("robot") || { id: "robot", ok: true, motif: null };
    }
    // Compte rendu invalide : rien de ce qu'il dit des étapes n'est retenu, `robot` seul est la cause.
    return (valide && lues.get(e.id)) || { id: e.id, ok: false, motif: "non_jouee" };
  });
  const premiereNonJouee = etapes.findIndex((e) => !e.ok && e.motif === "non_jouee");
  if (premiereNonJouee >= 0 && !etapes.slice(0, premiereNonJouee).some((e) => !e.ok && e.motif !== "non_jouee")) {
    etapes[0] = { id: "robot", ok: false, motif: "interne" };
  }
  const echecs = etapes.filter((e) => !e.ok).map((e) => e.id);
  const causes = etapes.filter((e) => !e.ok && e.motif !== "non_jouee").map((e) => e.id);
  return { ok: echecs.length === 0, etapes, echecs, causes };
}

/**
 * Le résumé d'un passage, en Markdown, pour la page du run. PUR, et fait du SEUL vocabulaire fermé :
 * libellés, motifs, notes, durées, et le commit servi s'il a bien la forme d'un commit. Aucun texte
 * venu de la page n'y entre — la page du run est rendue, un lien ou une image s'y afficheraient.
 */
export function resumeMarkdown(compteRendu) {
  const c = compteRendu && typeof compteRendu === "object" ? compteRendu : {};
  const v = verdictRobot(compteRendu);
  const durees = new Map((Array.isArray(c.etapes) ? c.etapes : []).filter((e) => e && PAR_ID.has(e.id) && Number.isFinite(e.ms)).map((e) => [e.id, Math.round(e.ms)]));
  const commit = typeof c.commit === "string" && /^[0-9a-f]{7,40}$/.test(c.commit) ? c.commit.slice(0, 8) : "?";
  const lignes = [
    `## Robot visiteur : ${v.ok ? "parcours réussi" : "parcours CASSÉ"}`,
    "",
    `Commit servi : \`${commit}\` · tentative ${Number.isInteger(c.tentative) && c.tentative > 0 && c.tentative < 10 ? c.tentative : "?"}`,
    "",
    "| Étape | Résultat | Durée |",
    "|---|---|---|",
    ...v.etapes.map((e) => `| ${libelleEtape(e.id)} | ${e.ok ? "ok" : "ÉCHEC — " + MOTIFS[e.motif]} | ${durees.has(e.id) ? durees.get(e.id) + " ms" : "—"} |`),
  ];
  const notes = (Array.isArray(c.notes) ? c.notes : []).filter((n) => typeof n === "string" && Object.prototype.hasOwnProperty.call(NOTES, n));
  if (notes.length) lignes.push("", ...[...new Set(notes)].map((n) => `- ${NOTES[n]}`));
  return lignes.join("\n") + "\n";
}

/**
 * Les étapes d'un job GitHub (`GET …/actions/runs/{id}/jobs` → `jobs[].steps[]`) → les identifiants
 * des étapes du PARCOURS en échec, dans l'ordre du parcours. Un nom qui n'est pas un libellé de la
 * liste est ignoré : c'est la garde qui empêche un texte quelconque d'entrer dans une [VEILLE].
 */
export function etapesEnEchec(steps) {
  const vues = new Set();
  for (const s of Array.isArray(steps) ? steps : []) {
    if (!s || s.conclusion !== "failure" || typeof s.name !== "string") continue;
    const e = PAR_LIBELLE.get(s.name);
    if (e) vues.add(e.id);
  }
  return ETAPES.filter((e) => vues.has(e.id)).map((e) => e.id);
}
