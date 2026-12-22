// ═══════════════════════════════════════════════════════════════════════════
// DES ÉCARTS → LE SQL QUI REMET LA COPIE DE TEST À NIVEAU (2026-12-22)
//
// PUR : prend les descriptions des deux projets (`SQL_DEFINITIONS`) et rend UNE
// transaction qui ne touche que ce qui diffère. Le canal, la cible et la
// sauvegarde sont l'affaire de `scripts/recaler-copie-test.mjs`.
//
// Pourquoi pas le DDL complet de `schema-executable.js` : il recrée ce qui
// MANQUE, mais laisse en place ce qui DIFFÈRE sous le même nom (une contrainte,
// un déclencheur, un index) et ce qui est EN TROP ; et il repose les droits de
// toutes les tables, verrous compris, pour trois fonctions en retard.
//
// ⚠️ JAMAIS DE `cascade` : un retrait dont dépend autre chose doit échouer, et
// la transaction entière avec lui.
// ⚠️ UN ÉCART QU'ON NE SAIT PAS RENDRE LÈVE (`nonPris`) : jamais ignoré.
// ⚠️ UN `revoke all on table` RETIRE AUSSI LES DROITS DE COLONNE du rôle : ils
// sont donc tous reposés dès que le droit de la table est touché, même ceux qui
// ne différaient pas (`events.address` n'est privée que par eux).
// ═══════════════════════════════════════════════════════════════════════════
import { GENRE_PRODUCTION_SEULE, cle, comparerStructures, indexer } from "./parite-schema.mjs";

const litt = (s) => (s === null || s === undefined ? "null" : `'${String(s).replace(/'/g, "''")}'`);
const nonPris = (quoi) => { throw new Error(`écart que l'outil ne sait pas rendre : ${quoi}`); };
/** Un bloc `do` dont le délimiteur ne peut pas être fermé par ce qu'il contient. */
function bloc(corps) {
  let i = 0;
  while (corps.includes(`$recalage${i}$`)) i += 1;
  return `do $recalage${i}$ begin ${corps} end $recalage${i}$`;
}

const ETATS = { O: "enable", A: "enable always", R: "enable replica", D: "disable" };
const DEFAUTS = { r: "tables", S: "sequences", f: "functions", T: "types" };
const listeRole = (r) => (r === "PUBLIC" ? "public" : `"${r}"`);

const colonne = (d) => `${d.c} ${d.typ}`
  + (d.gen === "s" ? ` generated always as (${d.def}) stored` : d.gen ? nonPris(`colonne générée ${d.t}.${d.c} (${d.gen})`)
    : d.id ? ` generated ${d.id === "a" ? "always" : "by default"} as identity` : d.def !== null ? ` default ${d.def}` : "")
  + (d.nn ? " not null" : "");
const identite = (d) => `alter table ${d.q} replica identity ${d.ri === "f" ? "full" : d.ri === "n" ? "nothing" : d.ri === "i" ? (d.idx ? `using index ${d.idx}` : "nothing") : "default"}`;
const rls = (d) => [`alter table ${d.q} ${d.rls ? "enable" : "disable"} row level security`, `alter table ${d.q} ${d.forcee ? "force" : "no force"} row level security`];

/** Ce qui crée un élément absent. Les tables naissent vides : leurs colonnes, contraintes et droits sont des éléments à part. */
const CREER = {
  schema: (d) => [`create schema ${d.q}`],
  extension: (d) => [`create extension if not exists ${d.q} with schema ${d.sch}`],
  type: (d) => (d.k === "e" ? [`create type ${d.q} as enum (${d.valeurs || ""})`] : nonPris(`type ${d.q} de nature « ${d.k} »`)),
  table: (d) => (d.k === "r" ? [`create table ${d.q} ()`] : nonPris(`table ${d.q} de nature « ${d.k} »`)),
  sequence: (d) => (d.lien === "i" ? [] : d.lien ? nonPris(`séquence serial de ${d.tq}.${d.col}`)
    : [`create sequence ${d.q} as ${d.typ} start ${d.debut} increment ${d.pas} minvalue ${d.mini} maxvalue ${d.maxi} cache ${d.cache}${d.boucle ? " cycle" : ""}`]),
  colonne: (d) => [`alter table ${d.t} add column ${colonne(d)}`],
  contrainte: (d) => [`alter table ${d.t} add constraint ${d.n} ${d.def}`],
  index: (d) => [d.def],
  vue: (d) => [`create ${d.k === "m" ? "materialized " : ""}view ${d.q}${d.opts ? ` with (${d.opts})` : ""} as ${d.def.trim().replace(/;\s*$/, "")}`],
  fonction: (d) => [d.def.trim().replace(/;\s*$/, "")],
  declencheur: (d) => [d.def, `alter table ${d.t} ${ETATS[d.etat] || nonPris(`déclencheur ${d.n} (${d.etat})`)} trigger ${d.n}`],
  regle: (d) => [`create policy ${d.n} on ${d.t} as ${d.permissive === "PERMISSIVE" ? "permissive" : "restrictive"} for ${d.cmd.toLowerCase()} to ${d.roles}`
    + (d.using !== null ? ` using (${d.using})` : "") + (d.check !== null ? ` with check (${d.check})` : "")],
  diffusion: (d) => [`alter publication supabase_realtime add table ${d.t}${d.cols ? ` (${d.cols})` : ""}${d.filtre ? nonPris(`filtre de diffusion de ${d.t}`) : ""}`],
  seau: (d) => [`insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (${litt(d.id)}, ${litt(d.id)}, ${d.public}, ${d.taille === null ? "null" : d.taille}, ${d.types ? `string_to_array(${litt(d.types)}, ',')` : "null"})`
    + " on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types"],
  tache: (d) => [bloc(`perform cron.schedule(${litt(d.n)}, ${litt(d.quand)}, ${litt(d.commande)});` + (d.active ? "" : ` update cron.job set active = false where jobname = ${litt(d.n)};`))],
  reglage: (d) => [`insert into public.access_policies (key, enabled) values (${litt(d.cle)}, ${d.allume}) on conflict (key) do update set enabled = excluded.enabled`],
};

const RETIRER = {
  declencheur: (d) => [`drop trigger ${d.n} on ${d.t}`],
  regle: (d) => [`drop policy ${d.n} on ${d.t}`],
  contrainte: (d) => [`alter table ${d.t} drop constraint ${d.n}`],
  index: (d) => [`drop index ${d.q}`],
  vue: (d) => [`drop ${d.k === "m" ? "materialized " : ""}view ${d.q}`],
  fonction: (d) => [`drop ${d.k === "p" ? "procedure" : "function"} ${d.q}`],
  colonne: (d) => [`alter table ${d.t} drop column ${d.c}`],
  sequence: (d) => (d.lien ? [] : [`drop sequence ${d.q}`]),
  table: (d) => [`drop table ${d.q}`],
  type: (d) => [`drop type ${d.q}`],
  schema: (d) => [`drop schema ${d.q}`],
  diffusion: (d) => [`alter publication supabase_realtime drop table ${d.t}`],
  tache: (d) => [bloc(`perform cron.unschedule(${litt(d.n)});`)],
  reglage: (d) => [`delete from public.access_policies where key = ${litt(d.cle)}`],
};

function modifierColonne(p, c) {
  if (p.id !== c.id || p.gen !== c.gen || (p.gen && p.def !== c.def)) nonPris(`colonne ${p.t}.${p.c} (identité ou calcul)`);
  const s = [], sur = `alter table ${p.t} alter column ${p.c}`;
  if (p.typ !== c.typ) {
    if (c.def !== null) s.push(`${sur} drop default`);
    s.push(`${sur} type ${p.typ} using ${p.c}::${p.typ}`);
    if (p.def !== null) s.push(`${sur} set default ${p.def}`);
  } else if (p.def !== c.def) s.push(p.def === null ? `${sur} drop default` : `${sur} set default ${p.def}`);
  if (p.nn !== c.nn) s.push(`${sur} ${p.nn ? "set" : "drop"} not null`);
  return s;
}

/** L'élément dont parle une ligne de droit : « fonction public.f() → anon » → fonction public.f(). */
function porteur(l) {
  const nom = l.nom.slice(l.d.sur.length + 1, l.nom.lastIndexOf(" → "));
  if (l.d.sur === "défaut") return [cle({ genre: "schema", nom: nom.split(" ").slice(2).join(" ") })];
  return { "schéma": ["schema"], table: ["table", "vue"], fonction: ["fonction"], "séquence": ["sequence"], colonne: ["colonne"] }[l.d.sur]?.map((genre) => cle({ genre, nom })) || [];
}
const tableDuDroit = (l) => `${l.d.q}\u0000${l.d.role}`;

function poserDroit(d, { retirerSeulement = false } = {}) {
  const role = listeRole(d.role);
  const donner = (forme) => (retirerSeulement ? [] : [d.privs && forme(d.privs, ""), d.avec && forme(d.avec, " with grant option")].filter(Boolean));
  if (d.sur === "colonne") {
    const sur = (privs) => privs.split(", ").map((p) => `${p} (${d.col})`).join(", ");
    return [`revoke all (${d.col}) on table ${d.q} from ${role}`, ...donner((p, fin) => `grant ${sur(p)} on table ${d.q} to ${role}${fin}`)];
  }
  if (d.sur === "défaut") {
    const pour = `alter default privileges for role postgres in schema ${d.tq}`, quoi = DEFAUTS[d.q] || nonPris(`droits par défaut « ${d.q} »`);
    return [`${pour} revoke all on ${quoi} from ${role}`, ...donner((p, fin) => `${pour} grant ${p} on ${quoi} to ${role}${fin}`)];
  }
  if (d.sur === "séquence" && !d.q) {
    // Désignée par sa colonne : son nom peut différer d'un projet à l'autre.
    const lignes = [`execute 'revoke all on sequence ' || s || ' from ${role}';`, ...donner((p, fin) => `execute 'grant ${p} on sequence ' || s || ' to ${role}${fin}';`)];
    return [`do $sequence$ declare s text := pg_get_serial_sequence(${litt(d.tq)}, ${litt(d.col)}); begin ${lignes.join(" ")} end $sequence$`];
  }
  const objet = { "schéma": "schema", table: "table", "séquence": "sequence", fonction: "routine" }[d.sur] || nonPris(`droit sur « ${d.sur} »`);
  return [`revoke all on ${objet} ${d.q} from ${role}`, ...donner((p, fin) => `grant ${p} on ${objet} ${d.q} to ${role}${fin}`)];
}

const ORDRE_CONTRAINTES = { p: 0, u: 1, x: 2, c: 3, f: 4 };

/**
 * @param {Array<{genre:string,nom:string,rang:number,d:object,h:string}>} production
 * @param {Array<{genre:string,nom:string,rang:number,d:object,h:string}>} copie
 * @returns {{ecarts:object, instructions:string[], retires:Array<object>}} `retires` : ce qui disparaît de la copie ou y est remplacé, avec sa description d'avant
 */
export function planifierRecalage(production, copie) {
  const P = indexer(production, "production"), C = indexer(copie, "copie de test");
  const ecarts = comparerStructures(production, copie);
  const de = (m, liste, genre) => liste.filter((l) => l.genre === genre).map((l) => m.get(cle(l)));
  const manque = (g) => de(P, ecarts.manquants, g), change = (g) => de(P, ecarts.differents, g), trop = (g) => de(C, ecarts.enTrop, g);
  const avant = (l) => C.get(cle(l)).d;
  const s = [];
  const pousser = (...x) => s.push(...x.flat(2));
  const refaits = new Set(); // retirés puis recréés : leurs droits sont partis avec eux

  for (const g of ["extension", "seau"]) if (trop(g).length) nonPris(`${g} en trop : ${trop(g).map((l) => l.nom).join(", ")}`);
  for (const g of ["extension", "sequence", "type"]) if (change(g).length) nonPris(`${g} qui change : ${change(g).map((l) => l.nom).join(", ")}`);
  // Refusé, pas retiré : c'est aussi à cela qu'on reconnaît la production.
  if (trop(GENRE_PRODUCTION_SEULE).length) nonPris(`${trop(GENRE_PRODUCTION_SEULE).map((l) => l.nom).join(", ")} : une tâche qui appelle un projet ne vit que sur la production. La retirer d'abord de la copie (« select cron.unschedule('…') »)`);

  // ① Retirer ce qui est en trop, et ce qui change sans pouvoir être modifié sur place.
  pousser([...trop("tache"), ...change("tache")].map((l) => RETIRER.tache(avant(l))));
  pousser([...trop("diffusion"), ...change("diffusion")].map((l) => RETIRER.diffusion(avant(l))));
  for (const g of ["declencheur", "regle"]) pousser([...trop(g), ...change(g)].map((l) => RETIRER[g](avant(l))));
  for (const l of [...trop("vue"), ...change("vue")]) { refaits.add(cle(l)); pousser(RETIRER.vue(avant(l))); }
  pousser([...trop("contrainte"), ...change("contrainte")].sort((a, b) => ORDRE_CONTRAINTES[avant(b).type] - ORDRE_CONTRAINTES[avant(a).type]).map((l) => RETIRER.contrainte(avant(l))));
  pousser([...trop("index"), ...change("index")].map((l) => RETIRER.index(avant(l))));
  // Un défaut de colonne peut appeler une fonction qui s'en va : il part d'abord.
  pousser(trop("colonne").filter((l) => l.d.def !== null && !l.d.gen && !l.d.id).map((l) => `alter table ${l.d.t} alter column ${l.d.c} drop default`));
  const rendAutreChose = change("fonction").filter((l) => l.d.rend !== avant(l).rend || l.d.k !== avant(l).k);
  for (const l of [...trop("fonction"), ...rendAutreChose]) { refaits.add(cle(l)); pousser(RETIRER.fonction(avant(l))); }
  const tablesRetirees = new Set(trop("table").map((l) => l.nom));
  pousser(trop("colonne").filter((l) => !tablesRetirees.has(l.nom.slice(0, l.nom.lastIndexOf(".")))).map((l) => RETIRER.colonne(l.d)));
  pousser(trop("table").map((l) => RETIRER.table(l.d)));
  pousser(trop("sequence").map((l) => RETIRER.sequence(l.d)));
  pousser(trop("type").map((l) => RETIRER.type(l.d)));
  pousser(trop("schema").map((l) => RETIRER.schema(l.d)));
  pousser(trop("reglage").map((l) => RETIRER.reglage(l.d)));

  // ② Créer. Une fonction peut nommer le type d'une table, une colonne peut appeler une fonction :
  //    les tables d'abord, vides, puis les fonctions, puis les colonnes.
  const parRang = (a, b) => a.d.t.localeCompare(b.d.t) || a.rang - b.rang;
  pousser(manque("schema").map((l) => CREER.schema(l.d)));
  pousser(manque("extension").map((l) => CREER.extension(l.d)));
  pousser(manque("type").map((l) => CREER.type(l.d)));
  pousser(manque("table").map((l) => CREER.table(l.d)));
  pousser(manque("sequence").map((l) => CREER.sequence(l.d)));
  pousser([...manque("fonction"), ...change("fonction")].map((l) => CREER.fonction(l.d)));
  pousser(manque("colonne").sort(parRang).map((l) => CREER.colonne(l.d)));
  pousser(change("colonne").sort(parRang).map((l) => modifierColonne(l.d, avant(l))));
  pousser([...manque("contrainte"), ...change("contrainte")].sort((a, b) => ORDRE_CONTRAINTES[a.d.type] - ORDRE_CONTRAINTES[b.d.type] || a.nom.localeCompare(b.nom)).map((l) => CREER.contrainte(l.d)));
  pousser([...manque("index"), ...change("index")].map((l) => CREER.index(l.d)));
  pousser([...manque("table"), ...change("table")].map((l) => [...rls(l.d), identite(l.d)]));
  // `replica identity using index` suit l'INDEX : recréé, la table n'a plus d'identité et refuse toute modification
  // tant qu'elle est diffusée. On la repose donc aussi sur les tables qui, elles, n'ont pas changé.
  const poses = new Set([...manque("table"), ...change("table")].map(cle));
  const refaitsIci = new Set([...manque("contrainte"), ...change("contrainte"), ...manque("index"), ...change("index")].map((l) => `${l.d.t}\u0000${l.d.n}`));
  pousser([...P.values()].filter((l) => l.genre === "table" && l.d.ri === "i" && !poses.has(cle(l)) && refaitsIci.has(`${l.d.q}\u0000${l.d.idx}`)).map((l) => identite(l.d)));
  for (const g of ["vue", "declencheur", "regle", "diffusion", "seau", "tache", "reglage"]) pousser([...manque(g), ...change(g)].map((l) => CREER[g](l.d)));

  // ③ Les droits, en dernier : créer un objet lui donne les droits par défaut du projet.
  const disparus = new Set(ecarts.enTrop.map(cle));
  pousser(trop("droit").filter((l) => !porteur(l).some((k) => disparus.has(k))).map((l) => poserDroit(l.d, { retirerSeulement: true })));
  const aPoser = new Map([...manque("droit"), ...change("droit")].map((l) => [cle(l), l]));
  for (const l of P.values()) if (l.genre === "droit" && porteur(l).some((k) => refaits.has(k))) aPoser.set(cle(l), l);
  const tablesReposees = new Set([...aPoser.values()].filter((l) => l.d.sur === "table").map(tableDuDroit));
  for (const l of P.values()) if (l.genre === "droit" && l.d.sur === "colonne" && tablesReposees.has(tableDuDroit(l))) aPoser.set(cle(l), l);
  const rangDroit = (l) => ({ "schéma": 0, "défaut": 1, table: 2, "séquence": 3, fonction: 4, colonne: 5 }[l.d.sur]);
  pousser([...aPoser.values()].sort((a, b) => rangDroit(a) - rangDroit(b) || a.nom.localeCompare(b.nom)).map((l) => poserDroit(l.d)));

  const retires = [...ecarts.enTrop, ...ecarts.differents].map((l) => C.get(cle(l)));
  return { ecarts, instructions: s, retires };
}

/**
 * Les migrations dont la remise à niveau apporte la STRUCTURE d'un coup. Leur statut n'est pas `applique` :
 * leurs données (un rattrapage, un lot de passions) n'ont pas été rejouées, et le journal ne doit pas le dire. PUR.
 * La première remise à niveau (22/12) avait écrit `applique` : requalifié au passage.
 */
export function sqlJournalRecale(retard, { cible, outil = "recaler-copie-test.mjs" }) {
  const requalifier = `update public.migrations_appliquees set statut = 'structure' where outil = ${litt(outil)} and statut = 'applique'`;
  if (!retard.length) return [requalifier];
  for (const l of retard) if (!/^[0-9a-f]{64}$/.test(l.empreinte || "")) throw new Error(`empreinte illisible au journal de la production : ${l.fichier}`);
  return [requalifier, "insert into public.migrations_appliquees (fichier, empreinte, outil, cible, statut, verdict)\nselect v.fichier, v.empreinte, "
    + `${litt(outil)}, ${litt(cible)}, 'structure', jsonb_build_object('recalage', true, 'production_le', v.le)\n  from (values\n    `
    + retard.map((l) => `(${litt(l.fichier)}, ${litt(l.empreinte)}, ${litt(l.le)})`).join(",\n    ")
    + ") v(fichier, empreinte, le)\n where not exists (select 1 from public.migrations_appliquees j where j.fichier = v.fichier and j.empreinte = v.empreinte and j.statut in ('applique', 'structure'))"];
}

/** Les essais que la remise à niveau retire : le journal de la copie cesse de dire qu'elle les porte. PUR. */
export function sqlEssaisRetires(avance) {
  if (!avance.length) return [];
  for (const l of avance) if (!/^[0-9a-f]{64}$/.test(l.empreinte || "")) throw new Error(`empreinte illisible au journal de la copie : ${l.fichier}`);
  return ["update public.migrations_appliquees set statut = 'retire', verdict = coalesce(verdict, '{}'::jsonb) || jsonb_build_object('retire_par', 'recaler-copie-test.mjs')\n where statut in ('applique', 'structure') and (fichier, empreinte) in ("
    + avance.map((l) => `(${litt(l.fichier)}, ${litt(l.empreinte)})`).join(", ") + ")"];
}

/**
 * La transaction envoyée. Sa première instruction REFUSE une base qui porte la
 * veille du pilotage : seule la production l'a. C'est la seconde garde, dans la
 * base elle-même — la première est la cible, écrite en dur dans l'outil.
 */
export function transaction(instructions) {
  return ["begin", "set local lock_timeout = '20s'", "set local statement_timeout = '180s'", "set local check_function_bodies = off",
    "do $garde$ begin if exists (select 1 from cron.job where jobname = 'pilotage_veille') then raise exception 'cette base porte la veille du pilotage : c''est la production, rien n''est appliqué'; end if; end $garde$",
    ...instructions, "notify pgrst, 'reload schema'", "commit"].map((x) => x + ";").join("\n\n") + "\n";
}

/**
 * De quoi rendre à la copie ce que la remise à niveau lui retire : sa structure, pas ses lignes. Gardé sur le
 * poste, jamais rejoué seul — ce que l'outil ne sait pas réécrire y est dit, au lieu d'empêcher le reste. PUR.
 */
export function archiveAvant(retires) {
  const rendre = (l) => { try { return CREER[l.genre](l.d).join(";\n") + ";"; } catch (e) { return `-- ${e.message}`; } };
  return retires.filter((l) => l.d && CREER[l.genre]).map((l) => `-- ${l.genre} ${l.nom}\n${rendre(l)}`).join("\n\n") + "\n";
}
