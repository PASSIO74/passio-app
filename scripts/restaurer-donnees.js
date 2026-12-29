#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// RESTAURER UNE ARCHIVE DE SAUVEGARDE DANS UN PROJET SUPABASE — l'EXERCICE
// que `docs/RECUPERATION.md` décrivait sans l'avoir jamais fait (EXP-01,
// contre-revue Astra : « personne n'a jamais reconstruit la base de bout en
// bout »). Ce script est le chemin inverse de `sauvegarde-donnees.js`.
//
//   node scripts/restaurer-donnees.js --archive <dossier> --projet <ref>
//        [--schema <fichier.sql>] [--sans-comptes] [--sans-medias]
//        [--verifier] [--purger] [--preuve <fichier.json>]
//
// CE QU'IL FAIT, dans l'ordre — et chaque étape rend un nombre qu'on compare :
//   ① le SCHÉMA : les tables du manifeste doivent exister sur la cible ; sinon,
//      `--schema` applique un fichier DDL (une transaction `begin; … commit;`)
//      par l'API de gestion, puis on re-mesure ;
//   ② les COMPTES (`_auth_users.ndjson`) par l'API d'administration, AVEC LEUR
//      IDENTIFIANT d'origine — toutes les autres tables s'y réfèrent en texte ;
//   ③ les TABLES, parents d'abord, par lots SQL `json_populate_recordset` sous
//      le rôle `postgres` de l'API de gestion, TRIGGERS UTILISATEUR COUPÉS le
//      temps du chargement (voir plus bas pourquoi c'est obligatoire) ;
//   ④ les MÉDIAS (`_storage/<seau>/<chemin>`) par l'API Storage, chemins
//      PRÉSERVÉS — les URL en base les référencent ;
//   ⑤ le VERDICT : chaque table recomptée sur la cible et confrontée au
//      manifeste, comptes recomptés, objets Storage recomptés en SQL.
//
// ⚠️ ON NE RESTAURE JAMAIS PAR-DESSUS LA SOURCE. Le projet cible ne peut être
// ni la production (`njkiyoklssvefstljemx`, en dur), ni le projet écrit dans
// le manifeste de l'archive. Une restauration est un geste vers une base
// VIDE ou jetable ; sur la production elle s'appelle un incident.
//
// ⚠️ POURQUOI PAS PostgREST POUR CHARGER LES LIGNES — mesuré sur le schéma
// réel : `trg_rate_limit` refuse la 11ᵉ publication de la minute, et
// `rate_limit_insert` RÉÉCRIT `created_at = now()` (anti-antidatage, fiche
// « ouverture publique »). Une restauration qui passe par la porte des
// clients se fait refuser à la onzième ligne et perd toutes les dates. Le
// chargement passe donc par le SQL, avec `ALTER TABLE … DISABLE TRIGGER USER`
// (droit du propriétaire, pas du superutilisateur) le temps du lot, puis
// `ENABLE`. Les contraintes (clés étrangères, CHECK) restent ACTIVES : elles
// sont ce qu'on vérifie, pas ce qu'on contourne.
//
// ⚠️ CE QU'UNE RESTAURATION NE REND PAS, et qui est écrit plutôt que tu :
//   · les MOTS DE PASSE (l'export ne porte pas `encrypted_password`) — chaque
//     compte restauré reçoit un mot de passe aléatoire et repasse par « mot de
//     passe oublié » ;
//   · les identités OAuth (Google) : l'export ne les porte pas ;
//   · `created_at` des comptes auth (l'API d'administration l'impose) ;
//   · les secrets du projet, les réglages d'authentification, les policies
//     Storage — ils vivent dans la configuration, pas dans l'archive.
//
// `--verifier` ne charge rien : il mesure la cible contre le manifeste.
// `--purger` VIDE la cible (tables publiques, comptes, seaux) — refusé sur la
// production par la même garde ; c'est ce qui rend l'exercice rejouable.
// ═══════════════════════════════════════════════════════════════════════════
const fs = require("fs");
const path = require("path");
const RV = require("./lib/reprise-verdicts.js");
const JE = require("./lib/json-exact.js");
const PR = require("./lib/reprise-schemas-prives.js");
const DECLENCHEURS = require("./lib/reprise-declencheurs.js");
const os = require("os");
const crypto = require("crypto");
const MP = require("./lib/reprise-medias-proteges.js");

const PROD_REF = "njkiyoklssvefstljemx";
const API = "https://api.supabase.com/v1/projects";
// Un lot SQL reste sous ~700 Ko : l'API de gestion accepte des corps de
// quelques Mo, et un lot plus petit localise mieux une ligne refusée.
const LOT_OCTETS = 700 * 1024;

// Parents d'abord. Ce qui n'est pas nommé ici passe APRÈS, par ordre
// alphabétique, puis un second tour rejoue ce que les clés étrangères ont
// refusé au premier — l'ordre exact du schéma n'a pas à être connu du script.
const PARENTS = ["passions", "passion_relations", "profiles", "access_policies", "user_safety",
  "passion_quotas", "user_passions", "posts", "events", "conversations", "video_lives", "cdv_lives",
  "conv_members", "conv_messages", "cdv_live_steps"];

function echec(msg) { console.error("❌ " + msg); process.exit(2); }
function arg(nom) { const i = process.argv.indexOf(nom); return i === -1 ? null : process.argv[i + 1]; }
const drapeau = (nom) => process.argv.includes(nom);
// `--tables a,b,c` : ne reverser que ces tables (référentiels, réglages) —
// ni comptes ni médias. Sert à SEMER un staging vide sans données personnelles
// (`passions`, `passion_relations`, `access_policies`), SUP-04.
const TABLES_VOULUES = (() => { const v = arg("--tables"); return v ? new Set(v.split(",").map((t) => t.trim()).filter(Boolean)) : null; })();
const tablesRetenues = (noms) => TABLES_VOULUES ? noms.filter((t) => TABLES_VOULUES.has(t)) : noms;
const sansComptes = () => drapeau("--sans-comptes") || !!TABLES_VOULUES;
const sansMedias = () => drapeau("--sans-medias") || !!TABLES_VOULUES;
const portePrive = (man) => !!(man?.schemas_prives?.schemas?.rencontres_prive?.present || man?.schemas_prives?.schemas?.passio_realtime_budget?.present);
function exigerPortee(ctx) {
  if (TABLES_VOULUES && portePrive(ctx.man)) throw new Error("Mode --tables refusé pour une archive portant des schémas privés : aucune autorisation privée ni compteur ne sera importé ; préparer une archive de référentiels dédiée");
}
function verifierDdlPrive(ctx, fichier) {
  if (!portePrive(ctx.man)) return;
  const attendu = ctx.man.schema_sha256;
  if (!/^[0-9a-f]{64}$/.test(attendu || "")) throw new Error("Empreinte DDL requise pour une archive portant des schémas privés");
  const ddl = fs.readFileSync(fichier, "utf8").replace(/\r\n/g, "\n");
  if (crypto.createHash("sha256").update(ddl).digest("hex") !== attendu) throw new Error("Empreinte DDL différente du manifeste privé : restauration refusée avant mutation");
}

function lireJeton() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  const p = path.join(os.homedir(), ".supabase", "access-token");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").trim() : null;
}

async function gestion(jeton, ref, chemin, options = {}) {
  const r = await fetch(`${API}/${ref}${chemin}`, {
    ...options, headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const texte = await r.text();
  if (!r.ok) throw new Error(`API de gestion ${chemin} : HTTP ${r.status} ${texte.slice(0, 400)}`);
  try { return JSON.parse(texte); } catch { return texte; }
}

/** SQL sous le rôle `postgres`, même endpoint que le bouton « Run » du tableau de bord. */
async function sql(ctx, query, parameters) {
  // L'API de gestion plafonne les appels (429 « ThrottlerException », mesuré
  // à la première restauration) : on attend la fenêtre suivante, une fois.
  for (let essai = 0; ; essai++) {
    try { return await gestion(ctx.jeton, ctx.ref, "/database/query", { method: "POST", body: JSON.stringify({ query, ...(parameters === undefined ? {} : { parameters }) }) }); }
    catch (e) {
      if (essai < 2 && /HTTP 429/.test(e.message)) { process.stdout.write("   (429 : pause 61 s)\n"); await new Promise((r) => setTimeout(r, 61000)); continue; }
      throw e;
    }
  }
}

/** Chaîne SQL par dollar-quoting, avec une étiquette que le contenu ne porte pas. */
function litteral(texte) {
  let tag = "$r$";
  while (texte.includes(tag)) tag = `$r${crypto.randomBytes(3).toString("hex")}$`;
  return `${tag}${texte}${tag}`;
}

const entetes = (cle, extra = {}) => ({ apikey: cle, Authorization: `Bearer ${cle}`, ...extra });

// ───────────────────────────── contexte ─────────────────────────────
async function contexte() {
  if (process.env.GITHUB_ACTIONS) echec("jamais depuis la CI — une restauration est un geste de poste (ADR-012, canal ③).");
  const archive = arg("--archive"), ref = arg("--projet");
  if (!ref || !/^[a-z]{20}$/.test(ref)) echec("usage : --archive <dossier> --projet <ref de 20 lettres>");
  if (ref === PROD_REF) echec("le projet cible est la PRODUCTION. On ne restaure jamais par-dessus la source.");
  // Refuser une reprise interrompue avant le premier appel distant, y compris --verifier.
  // Une purge dédiée garde ses propres vérifications et n'efface jamais le témoin.
  if (!drapeau("--purger")) exigerRemise({ ref });
  const jeton = lireJeton();
  if (!jeton) echec("aucun jeton : `supabase login` sur ce poste, ou SUPABASE_ACCESS_TOKEN.");
  if (!/^sbp_/.test(jeton)) echec("le jeton ne ressemble pas à un jeton personnel (`sbp_…`).");

  let man = null;
  if (archive) {
    const f = path.join(archive, "manifeste.json");
    if (!fs.existsSync(f)) echec("manifeste.json absent de " + archive);
    man = JSON.parse(fs.readFileSync(f, "utf8"));
    const src = /https?:\/\/([a-z]{20})\./.exec(man.projet || "");
    if (src && src[1] === ref) echec(`le projet cible ${ref} est celui de l'archive : on ne restaure pas par-dessus la source.`);
  } else if (!drapeau("--purger")) echec("--archive <dossier> est obligatoire (sauf --purger).");

  const projet = await gestion(jeton, ref, "");
  if (projet.status !== "ACTIVE_HEALTHY") echec(`projet ${ref} en état ${projet.status} — attendre ACTIVE_HEALTHY.`);
  const cles = await gestion(jeton, ref, "/api-keys?reveal=true");
  const sr = (cles || []).find((k) => k.name === "service_role");
  if (!sr || !sr.api_key) echec("clé service_role introuvable sur la cible (API de gestion /api-keys).");
  return { jeton, ref, url: `https://${ref}.supabase.co`, cle: sr.api_key, archive, man, nom: projet.name };
}

// ───────────────────────────── bilan partagé ─────────────────────────────
// ⚠️ ASTRA-46 (cinquième contre-revue, 15/09/2026) — TOUTES LES PHASES ÉCRIVENT
// ICI, ET LE VERDICT NE LIT QUE ÇA. `medias()` gardait ses refus dans un
// tableau local : un upload refusé, une limite de seau non remise donnaient
// `medias:false` au terminal, `preuve.prouvee:true` dans le JSON, et le main
// calculait ENSUITE une sortie 1 — trois résultats pour une restauration.
function bilan(ctx) { return ctx.bilan || (ctx.bilan = { refus: [], notes: [], phases: {}, limitesNonRestaurees: [] }); }

// ⚠️ ASTRA-55 / ASTRA-48 : l'index des médias et l'inventaire des propriétaires
// sont lus STRICTEMENT (forme, total, empreinte du manifeste) — jamais `{}`.
function lireIndex(ctx) {
  if (ctx._index !== undefined) return ctx._index;
  const fi = path.join(ctx.archive, "_storage_index.json");
  const texte = fs.existsSync(fi) ? fs.readFileSync(fi, "utf8") : null;
  const att = (ctx.man.medias && ctx.man.medias.index_sha256) || null;
  ctx._index = RV.lireIndexMedias(texte, att, texte === null ? null : crypto.createHash("sha256").update(texte, "utf8").digest("hex"));
  return ctx._index;
}
function lireInventaire(ctx) {
  if (ctx._inventaire !== undefined) return ctx._inventaire;
  const fp = path.join(ctx.archive, "_storage_proprietaires.json");
  const texte = fs.existsSync(fp) ? fs.readFileSync(fp, "utf8") : null;
  const att = (ctx.man.medias && ctx.man.medias.proprietaires_sha256) || null;
  ctx._inventaire = RV.lireInventaireProprietaires(texte, att, texte === null ? null : crypto.createHash("sha256").update(texte, "utf8").digest("hex"));
  return ctx._inventaire;
}
function planMediasProteges(ctx) {
  const tables = ctx.man.tables || {};
  const avecRegistres = MP.TABLES.some(t => Object.hasOwn(tables, t));
  if (!avecRegistres && (sansMedias() || !ctx.man.medias)) return null;
  const index = ctx.man.medias ? lireIndex(ctx) : null;
  if (!avecRegistres && !Object.keys(index?.objets || {}).some(cle => cle.startsWith(MP.BUCKET + "/"))) return null;
  return MP.preparer({
    tables, manifesteMedias: ctx.man.medias, sansMedias: sansMedias(), index,
    inventaire: ctx.man.medias ? lireInventaire(ctx) : null,
    lire: t => lireNdjson(path.join(ctx.archive, t + ".ndjson")),
  });
}
function fichiersMediasDisque(ctx) {
  const base = path.join(ctx.archive, "_storage");
  const out = [];
  if (!fs.existsSync(base)) return out;
  for (const seau of fs.readdirSync(base)) for (const rel of fichiersSous(path.join(base, seau))) {
    const buf = fs.readFileSync(path.join(base, seau, rel));
    out.push({ name: seau + "/" + rel, taille: buf.length, md5: crypto.createHash("md5").update(buf).digest("hex") });
  }
  return out;
}
// L'INTÉGRITÉ DE L'ARCHIVE, AU MOMENT DE LA RESTAURATION (ASTRA-55) : une
// vérification passée d'une archive depuis endommagée ne suffit pas. Rend
// { ok, indetermine, motif } et l'écrit au bilan ; on n'arrête pas la reprise
// des lignes pour un média manquant, mais la phase médias est en échec et le
// verdict ne peut plus être prouvé.
function integriteArchive(ctx) {
  if (!ctx.man.medias || sansMedias()) return { ok: true };
  const idx = lireIndex(ctx);
  const b = bilan(ctx);
  if (idx.erreur) {
    b.phases["intégrité de l'archive (médias)"] = { ok: false, indetermine: true, motif: idx.erreur };
    console.log("   ⚠ intégrité des médias NON vérifiable : " + idx.erreur);
    return { ok: false, indetermine: true, motif: idx.erreur };
  }
  const integ = RV.integriteArchiveMedias(idx.objets, fichiersMediasDisque(ctx));
  if (!integ.ok) {
    const motif = `archive ENDOMMAGÉE : ${integ.manquants.length} fichier(s) de l'index absent(s), ${integ.divergents.length} modifié(s), ${integ.enTrop.length} hors index` + (integ.manquants[0] ? ` (ex. ${integ.manquants[0]})` : "");
    b.phases["intégrité de l'archive (médias)"] = { ok: false, motif };
    console.log("   ✗ " + motif);
    return { ok: false, motif };
  }
  b.phases["intégrité de l'archive (médias)"] = { ok: true };
  return { ok: true };
}

// ⚠️ ASTRA-59 (sixième contre-revue, 16/09) — L'ARCHIVE SE VALIDE AVANT TOUTE
// MUTATION, ET UNE ARCHIVE INVALIDE ARRÊTE TOUT. Le précontrôle d'intégrité
// (ASTRA-55) DÉTECTAIT un fichier modifié sur disque… puis la phase médias
// l'envoyait quand même, avec `x-upsert` : index AAA, disque BAD, cible AAA →
// la cible devenait BAD avant le verdict rouge. Ici, dans l'ordre, sans avoir
// encore touché la cible :
//   ① le manifeste et, pour chaque table, le nombre de lignes NDJSON = celui
//      annoncé (un fichier tronqué ne charge pas une table à moitié) ;
//   ② l'index des médias : lisible, et chaque fichier du disque conforme
//      (taille, md5) — un fichier modifié, absent ou en trop = archive
//      ENDOMMAGÉE ; index absent (archive d'avant) = NON VÉRIFIABLE ;
//   ③ l'inventaire des propriétaires : lisible (forme, total, empreinte,
//      chaque entrée — ASTRA-58) quand le manifeste annonce qu'il existe.
// Rend { ok, bloquants, indetermine }. Le main REFUSE (code 2) sur `ok:false` ;
// « non vérifiable » ne passe qu'avec `--accepter-archive-non-verifiable`,
// jamais une corruption DÉTECTÉE. Et `medias()` garde son propre filet : elle
// ne dépose JAMAIS un fichier qui diffère de l'index (défense en profondeur,
// pour les appels de phase hors main).
function validerArchive(ctx) {
  const bloquants = [], nonVerifiables = [];
  const b = bilan(ctx);
  if (!ctx.man || typeof ctx.man !== "object") return { ok: false, bloquants: ["manifeste absent ou illisible"], indetermine: false };
  try { exigerPortee(ctx); verifierDdlPrive(ctx, path.join(ctx.archive, "schema.sql")); }
  catch (e) { bloquants.push(e.message); }
  const prive = PR.valider(ctx.archive, ctx.man.schemas_prives);
  try { planMediasProteges(ctx); }
  catch (e) { bloquants.push(motifMediaProtege(e)); }
  bloquants.push(...prive.erreurs);
  b.notes.push(...prive.notes);
  if (ctx.man.schemas_prives && ctx.man.projet !== `https://${ctx.man.schemas_prives.projet}.supabase.co`) bloquants.push("Projets public et privé du manifeste différents");
  // ① tables
  for (const [t, info] of Object.entries(ctx.man.tables || {})) {
    const f = path.join(ctx.archive, t + ".ndjson");
    if (!fs.existsSync(f)) { bloquants.push(`table ${t} : fichier absent (manifeste : ${info.exporte} ligne(s))`); continue; }
    // ⚠️ Contre-revue finale (2026-11-04) : la validation ne fait que COMPTER et
    // vérifier la syntaxe — `JSON.parse` seul, itératif, sans la lecture EXACTE
    // (`lireNdjson`), dont le reviver casse vers 2 846 niveaux quand une ligne
    // porte un nombre à risque. Une seule ligne ainsi écrite par un compte chez
    // lui faisait refuser l'archive ENTIÈRE, « INVALIDE », sans recours ; main la
    // validait. La comparaison au chiffre près reste au verdict.
    let n;
    try { n = compterLignesNdjson(f); } catch (e) {
      bloquants.push(`table ${t} : NDJSON illisible (${String(e.message).slice(0, 200)}) — fichier tronqué ou corrompu`);
      continue;
    }
    if (n !== info.exporte) bloquants.push(`table ${t} : ${n} ligne(s) sur disque, ${info.exporte} au manifeste — fichier tronqué ou étranger`);
  }
  // ② médias
  if (ctx.man.medias && !sansMedias()) {
    const integ = integriteArchive(ctx);
    if (!integ.ok) (integ.indetermine ? nonVerifiables : bloquants).push("médias : " + integ.motif);
    if (mimeIndetermine(lireIndex(ctx))) bloquants.push("reprise_medias_mime_indetermine");
    // ③ propriétaires
    if (ctx.man.medias.proprietaires_lus !== null && ctx.man.medias.proprietaires_lus !== undefined) {
      const inv = lireInventaire(ctx);
      if (inv.erreur) bloquants.push("inventaire des propriétaires : " + inv.erreur);
    }
  }
  const ok = bloquants.length === 0 && nonVerifiables.length === 0;
  b.phases["validation de l'archive"] = ok ? { ok: true } : { ok: false, indetermine: bloquants.length === 0, motif: [...bloquants, ...nonVerifiables].join(" ; ") };
  return { ok, bloquants, nonVerifiables, indetermine: bloquants.length === 0 && nonVerifiables.length > 0 };
}

// ───────────────────────────── ① schéma ─────────────────────────────
async function tablesCible(ctx) {
  const l = await sql(ctx, "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1");
  return new Set(l.map((x) => x.table_name));
}

async function schema(ctx) {
  exigerPortee(ctx);
  const attendues = Object.keys(ctx.man.tables);
  let presentes = await tablesCible(ctx);
  let manquantes = attendues.filter((t) => !presentes.has(t));
  const prive = await PR.inventaire(PR.lecteur({ url: ctx.url, ref: ctx.ref, jeton: ctx.jeton }));
  if (!ctx.man.schemas_prives && (prive.rencontres || prive.budget)) throw new Error("Archive historique : la cible porte un état privé non couvert ; restauration refusée avant mutation");
  const schemas = ctx.man.schemas_prives?.schemas;
  if (schemas && ((!schemas.rencontres_prive.present && prive.rencontres)
    || (!schemas.passio_realtime_budget.present && prive.budget))) throw new Error("La cible porte un état privé absent de l'archive ; restauration refusée avant mutation");
  const priveesManquantes = () => [
    ...(schemas?.rencontres_prive.present && !prive.rencontres ? ["rencontres_prive"] : []),
    ...(schemas?.passio_realtime_budget.present && !prive.budget ? ["passio_realtime_budget"] : []),
  ];
  manquantes.push(...priveesManquantes());
  const fichier = arg("--schema");
  if (manquantes.length && fichier) {
    verifierDdlPrive(ctx, fichier);
    const ddl = fs.readFileSync(fichier, "utf8");
    const corps = ddl.replace(/--[^\n]*/g, "").trim().toLowerCase();
    if (!corps.startsWith("begin;") || !corps.endsWith("commit;")) echec("--schema doit être UNE transaction (`begin; … commit;`).");
    console.log(`① schéma : ${manquantes.length} table(s) manquante(s) → application de ${fichier} (${ddl.length} caractères)…`);
    await sql(ctx, ddl);
    presentes = await tablesCible(ctx);
    manquantes = attendues.filter((t) => !presentes.has(t));
    const relu = await PR.inventaire(PR.lecteur({ url: ctx.url, ref: ctx.ref, jeton: ctx.jeton }));
    if (schemas?.rencontres_prive.present && !relu.rencontres) manquantes.push("rencontres_prive");
    if (schemas?.passio_realtime_budget.present && !relu.budget) manquantes.push("passio_realtime_budget");
  }
  if (manquantes.length) echec(`① schéma : ${manquantes.length} table(s) du manifeste absentes de la cible : ${manquantes.join(", ")}\n   → passer --schema <fichier.sql> (DDL exécutable, une transaction).`);
  console.log(`① schéma : ${attendues.length} tables du manifeste présentes sur ${ctx.ref} (${presentes.size} tables publiques).`);
}

// ───────────────────────────── ② comptes ─────────────────────────────
// Lecture EXACTE (R25, 2026-11-04) : un entier au-delà de 2^53 garde son texte
// (scripts/lib/json-exact.js). Arrondi, il ferait passer pour conformes deux
// valeurs que la base distingue.
/** Nombre de lignes d'un NDJSON, chacune validée par `JSON.parse` seul (itératif : aucune profondeur ne l'arrête). */
function compterLignesNdjson(f) {
  if (!fs.existsSync(f)) return 0;
  const lignes = fs.readFileSync(f, "utf8").split("\n").filter(Boolean);
  for (const l of lignes) JSON.parse(l);
  return lignes.length;
}
function lireNdjson(f) {
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JE.lireJsonExact(l));
}

// ⚠️ ASTRA-31 — LIRE AUTH, OU DIRE QU'ON N'A PAS SU LIRE. `.json()` puis
// `users || []` faisait passer un HTTP 503 (corps JSON d'erreur) pour « zéro
// compte » : la purge annonçait « 0/0/0 » et sortait 0 sans qu'un seul DELETE
// soit parti. Ce lecteur VALIDE le statut ET la forme, et LÈVE sinon — il n'y a
// pas de repli « liste vide ». La pagination est tranchée par `paginationTerminee`,
// pas devinée sur place. Verrous : tests/unit/reprise-verdicts.test.mjs.
async function pageComptesAuth(ctx, page, perPage) {
  const r = await fetch(`${ctx.url}/auth/v1/admin/users?page=${page}&per_page=${perPage}`, { headers: entetes(ctx.cle) });
  let corps = null;
  try { corps = JSON.parse(await r.text()); } catch (e) { corps = undefined; }
  return RV.pageComptes({ ok: r.ok, status: r.status, corps }, page).users;
}
async function tousLesComptesAuth(ctx, perPage) {
  const pp = perPage || 200, tout = [];
  for (let page = 1; ; page++) {
    const lot = await pageComptesAuth(ctx, page, pp);
    tout.push(...lot);
    if (RV.paginationTerminee(lot, pp)) return tout;
    if (page > 200) throw new Error("pagination Auth : plus de 200 pages — arrêt de sécurité, état INDÉTERMINÉ.");
  }
}

async function comptes(ctx) {
  const f = path.join(ctx.archive, "_auth_users.ndjson");
  if (sansComptes() || !fs.existsSync(f)) { console.log("② comptes : ignorés."); return; }
  const users = lireNdjson(f);
  let crees = 0, presents = 0, refus = [];
  for (const u of users) {
    const corps = {
      id: u.id, email: u.email, email_confirm: !!u.email_confirmed_at,
      // Mot de passe ALÉATOIRE, jamais journalisé : l'archive ne porte pas
      // le hachage d'origine, la personne repassera par « mot de passe oublié ».
      password: crypto.randomBytes(24).toString("base64url"),
      user_metadata: u.user_metadata || {}, app_metadata: u.app_metadata || {},
    };
    if (u.phone) { corps.phone = u.phone; corps.phone_confirm = !!u.phone_confirmed_at; }
    // ⚠️ ASTRA-30 — LA SUSPENSION VOYAGE, SINON LA REPRISE LIBÈRE. Un compte
    // archivé avec `banned_until` dans le futur était recréé SANS sa suspension :
    // la personne exclue par la modération revenait connectable, et le verdict ne
    // comparait que des UUID, donc personne ne le voyait. On restitue la durée
    // RÉSIDUELLE (jamais la durée d'origine : restaurer « 30 jours » un mois plus
    // tard prolongerait la peine), arrondie AU-DESSUS.
    const banDuree = RV.dureeBanResiduelle(u, new Date());
    if (banDuree) corps.ban_duration = banDuree;
    const r = await fetch(`${ctx.url}/auth/v1/admin/users`, {
      method: "POST", headers: entetes(ctx.cle, { "Content-Type": "application/json" }), body: JSON.stringify(corps),
    });
    if (r.ok) {
      crees++;
      // ⚠️ ON RELIT : `ban_duration` accepté à la création n'est pas une preuve
      // qu'il a été écrit (le journal de modération seul ne rétablit pas un ban
      // GoTrue). Si la relecture dit « pas suspendu », c'est un REFUS, pas un
      // détail — et il compte dans le verdict global.
      if (banDuree) {
        const rel = await fetch(`${ctx.url}/auth/v1/admin/users/${u.id}`, { headers: entetes(ctx.cle) });
        let relu = null; try { relu = JSON.parse(await rel.text()); } catch (e) { relu = null; }
        if (!rel.ok || !relu) refus.push(`${u.id} : suspension NON RELUE (HTTP ${rel.status}) — état indéterminé`);
        else { const v = RV.suspensionRestauree(u, relu, new Date()); if (!v.ok) refus.push(`${u.id} : ${v.motif}`); }
      }
      continue;
    }
    const t = await r.text();
    if (r.status === 422 && /already|exist|registered/i.test(t)) {
      presents++;
      // ⚠️ ASTRA-47 (cinquième contre-revue) : « déjà présent » n'est pas « conforme ».
      // Un compte déjà sur la cible (rejeu, conflit) peut y être SANS sa suspension,
      // ou avec une borne expirée. On le RELIT ; si l'archive porte une suspension
      // en cours que la cible n'a pas, on la POSE (durée résiduelle) puis on relit
      // encore ; ce qui ne correspond pas à la borne attendue (tolérance GoTrue :
      // l'heure d'arrondi) est un REFUS.
      const relire = async () => { const rel = await fetch(`${ctx.url}/auth/v1/admin/users/${u.id}`, { headers: entetes(ctx.cle) }); let relu = null; try { relu = JSON.parse(await rel.text()); } catch (e) { relu = null; } return rel.ok && relu ? relu : null; };
      let relu = await relire();
      if (!relu) { refus.push(`${u.id} : déjà présent mais NON RELU — état indéterminé`); continue; }
      let v = RV.suspensionRestauree(u, relu, new Date());
      if (!v.ok && banDuree) {
        const p = await fetch(`${ctx.url}/auth/v1/admin/users/${u.id}`, { method: "PUT", headers: entetes(ctx.cle, { "Content-Type": "application/json" }), body: JSON.stringify({ ban_duration: banDuree }) });
        if (!p.ok) refus.push(`${u.id} : déjà présent, suspension NON POSÉE (HTTP ${p.status})`);
        relu = await relire();
        v = relu ? RV.suspensionRestauree(u, relu, new Date()) : { ok: false, motif: "suspension non relue après pose" };
      }
      if (!v.ok) refus.push(`${u.id} : déjà présent, ${v.motif}`);
      continue;
    }
    refus.push(`${u.id} : HTTP ${r.status} ${t.slice(0, 160)}`);
  }
  console.log(`② comptes : ${crees} créé(s), ${presents} déjà présent(s), ${refus.length} refus, sur ${users.length}.`);
  for (const x of refus) console.log("   ✗ " + x);
  const b = bilan(ctx);
  for (const x of refus) b.refus.push("comptes : " + x);
  b.phases.comptes = { ok: refus.length === 0, motif: refus.length ? refus.length + " refus (création ou suspension non relue)" : null };
}

// ───────────────────────────── ③ tables ─────────────────────────────
function lots(f) {
  // Des lots de lignes ENTIÈRES sous LOT_OCTETS : on ne coupe jamais un JSON.
  const contenu = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
  const lignes = contenu.split("\n").filter(Boolean);
  const out = []; let cur = [], taille = 0;
  for (const l of lignes) {
    if (taille + l.length > LOT_OCTETS && cur.length) { out.push(cur); cur = []; taille = 0; }
    cur.push(l); taille += l.length + 1;
  }
  if (cur.length) out.push(cur);
  return { lignes: lignes.length, lots: out };
}

/** Colonnes RÉELLES de chaque table sur la cible — UNE requête pour toutes (l'API plafonne). */
async function colonnes(ctx) {
  if (ctx._cols) return ctx._cols;
  const l = await sql(ctx, "select table_name t, column_name c from information_schema.columns where table_schema='public' order by table_name, ordinal_position");
  ctx._cols = new Map();
  for (const x of l) { if (!ctx._cols.has(x.t)) ctx._cols.set(x.t, []); ctx._cols.get(x.t).push(x.c); }
  return ctx._cols;
}

/** Clé primaire de chaque table sur la CIBLE, colonnes dans l'ordre de l'index — UNE requête pour toutes. */
async function clesPrimaires(ctx) {
  if (ctx._pk) return ctx._pk;
  const l = await sql(ctx, `select c.relname t, a.attname c
  from pg_index i
  join pg_class c on c.oid = i.indrelid and c.relnamespace = 'public'::regnamespace
  join lateral unnest(i.indkey::int2[]) with ordinality k(attnum, rang) on true
  join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
 where i.indisprimary
 order by c.relname, k.rang`);
  ctx._pk = new Map();
  for (const x of l) { if (!ctx._pk.has(x.t)) ctx._pk.set(x.t, []); ctx._pk.get(x.t).push(x.c); }
  return ctx._pk;
}

/**
 * La clause de conflit d'un chargement. ⚠️ AVEC SA CIBLE (vérification finale
 * de R25, 2026-11-04) : sans cible, `on conflict do nothing` écartait sans un
 * mot une ligne en conflit sur N'IMPORTE QUELLE contrainte unique — deux `rid`
 * égaux (`<table>_rid_key`), un pseudonyme déjà pris — et seul l'écart de
 * compte du verdict le disait, sans dire pourquoi. La clé primaire pour cible
 * garde le rejeu (une ligne déjà là, même clé, est laissée telle quelle) ; tout
 * AUTRE conflit lève (23505) : le lot est rejoué ligne à ligne et le refus est
 * NOMMÉ au bilan. Sans clé primaire connue, l'ancienne clause, et une note.
 */
function clauseConflit(cle) {
  return cle && cle.length ? `on conflict (${cle.map((x) => `"${x}"`).join(", ")}) do nothing` : "on conflict do nothing";
}

function ordreInsert(t, cols, json, cle = []) {
  // ⚠️ LA LISTE DE COLONNES EST EXPLICITE, et c'est une leçon de l'exercice
  // (2026-09-14) : `insert … select * from json_populate_recordset` pose NULL
  // sur toute colonne ABSENTE du JSON — donc une colonne ajoutée APRÈS
  // l'archive (`follows.created_at`, `reports.status`, toutes deux du 11/09)
  // n'obtient jamais son DEFAULT et l'insertion tombe sur NOT NULL. On ne
  // nomme que les colonnes que l'archive porte ET que la cible connaît : les
  // autres prennent leur défaut, comme à l'écriture d'origine.
  // `on conflict (<clé primaire>) do nothing` : rejouable (toute table du
  // manifeste a une clé primaire — c'est le discriminant qui l'a fait entrer
  // dans l'archive). Pourquoi la cible : `clauseConflit` ci-dessus.
  // ⚠️ `overriding system value` (exercice du 2026-09-15) : une colonne
  // d'identité `generated always` (`migrations_appliquees.id`) REFUSE toute
  // valeur explicite — les quatre lignes du journal tombaient, nommées dans le
  // bilan mais absentes de la cible. Sans identité, la clause est inerte.
  const c = cols.map((x) => `"${x}"`).join(", ");
  return `begin;
${DECLENCHEURS.suspendre(t)}
insert into public."${t}" (${c}) overriding system value select ${c} from json_populate_recordset(null::public."${t}", ${litteral(json)}::json) ${clauseConflit(cle)};
${DECLENCHEURS.retablir(t)}
commit;`;
}

function ordreLigneALigne(t, cols, json, cle = []) {
  const c = cols.map((x) => `"${x}"`).join(", ");
  return `begin;
${DECLENCHEURS.suspendre(t)}
create temp table _refus (motif text) on commit drop;
do $$ declare e json; begin
  for e in select * from json_array_elements(${litteral(json)}::json) loop
    begin
      insert into public."${t}" (${c}) overriding system value select ${c} from json_populate_record(null::public."${t}", e) ${clauseConflit(cle)};
    exception when others then insert into _refus values (left(sqlerrm, 160)); end;
  end loop;
end $$;
${DECLENCHEURS.retablir(t)}
select motif, count(*)::int n from _refus group by 1 order by 2 desc;
commit;`;
}

/** Une ligne trop grosse pour l'API de gestion (413) passe par PostgREST, clé primaire en garde. */
async function insererParRest(ctx, t, ligne) {
  const r = await fetch(`${ctx.url}/rest/v1/${t}`, {
    method: "POST", headers: entetes(ctx.cle, { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" }), body: ligne,
  });
  if (!r.ok) throw new Error(`PostgREST ${t} : HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
}

async function chargerTable(ctx, t, bilan) {
  const { lignes, lots: paquets } = lots(path.join(ctx.archive, `${t}.ndjson`));
  if (!lignes) return { lignes: 0 };
  const presentes = new Set((await colonnes(ctx)).get(t) || []);
  const cles = new Set();
  for (const paquet of paquets) for (const l of paquet) for (const k of Object.keys(JSON.parse(l))) cles.add(k);
  const cols = [...cles].filter((k) => presentes.has(k));
  const ignorees = [...cles].filter((k) => !presentes.has(k));
  if (ignorees.length) bilan.notes.push(`${t} : colonne(s) de l'archive inconnue(s) de la cible, ignorée(s) : ${ignorees.join(", ")}`);
  const pk = (await clesPrimaires(ctx)).get(t) || [];
  if (!pk.length) bilan.notes.push(`${t} : aucune clé primaire sur la cible — un conflit d'unicité y écarte une ligne sans la nommer`);
  for (const paquet of paquets) {
    // Un lot d'UNE ligne plus grosse que le plafond de l'API de gestion
    // (mesuré : 4,8 Mo pour un seul `user_state`) part par PostgREST —
    // déclencheurs ACTIFS sur ce chemin-là, et le bilan le dit AVEC SON EFFET :
    // une colonne qu'un déclencheur pose (`rid` re-tiré par `trg_rid_opaque`
    // depuis R25, `created_at` d'une notification par `rate_limit_insert`) n'a
    // plus la valeur de l'archive, et la vérification dira la ligne divergente.
    if (paquet.length === 1 && paquet[0].length > LOT_OCTETS) {
      const aRid = Object.prototype.hasOwnProperty.call(JSON.parse(paquet[0]), "rid");
      try {
        await insererParRest(ctx, t, paquet[0]);
        bilan.notes.push(`${t} : 1 ligne de ${Math.round(paquet[0].length / 1024)} Ko passée par PostgREST (trop grosse pour l'API de gestion) — déclencheurs ACTIFS sur ce chemin : une colonne posée par un déclencheur${aRid ? " (`rid`, re-tiré par trg_rid_opaque)" : ""} diffère de l'archive, et la vérification dira la ligne divergente`);
      }
      catch (e) { bilan.refus.push(`${t} : ${e.message}`); }
      continue;
    }
    try { await sql(ctx, ordreInsert(t, cols, "[" + paquet.join(",") + "]", pk)); }
    catch (e) {
      // Le lot est atomique : UNE ligne refusée (clé étrangère vers une ligne
      // absente, contrainte ajoutée après l'archive) faisait tomber tout le
      // lot. On le rejoue ligne à ligne DANS LA BASE (un seul aller-retour :
      // l'API de gestion plafonne les appels) pour poser ce qui se pose et
      // NOMMER ce qui ne se pose pas — c'est le refus qui est l'information.
      const motifs = await sql(ctx, ordreLigneALigne(t, cols, "[" + paquet.join(",") + "]", pk));
      for (const m of motifs) bilan.refus.push(`${t} : ${m.n} ligne(s) refusée(s) — ${m.motif}`);
    }
  }
  return { lignes };
}

async function tables(ctx) {
  const noms = tablesRetenues(Object.keys(ctx.man.tables));
  const ordre = [...PARENTS.filter((p) => noms.includes(p)), ...noms.filter((n) => !PARENTS.includes(n)).sort()];
  // ⚠️ ASTRA-29 : le bilan est PARTAGÉ par toutes les phases (il en portait une
  // seule). Le verdict final le lit : un refus de la phase « comptes » ne peut
  // plus être invisible dans un JSON `prouvee: true`.
  const bl = bilan(ctx);
  for (const t of ordre) {
    const avant = bl.refus.length;
    const r = await chargerTable(ctx, t, bl);
    console.log(`   ${t} : ${r.lignes} ligne(s)${bl.refus.length > avant ? " — des refus, voir le bilan" : ""}`);
  }
  // Second tour sur les tables qui ont eu des refus : une clé étrangère vers
  // un parent chargé plus tard se résout ici. Ce qui reste refusé est un vrai
  // défaut de l'archive face au schéma, et il est nommé.
  const aRejouer = [...new Set(bl.refus.filter((x) => !x.startsWith("comptes : ")).map((x) => x.split(" : ")[0]))];
  if (aRejouer.length) {
    // Seuls les refus de TABLES sont rejoués ; ceux des comptes restent.
    bl.refus = bl.refus.filter((x) => x.startsWith("comptes : "));
    for (const t of aRejouer) await chargerTable(ctx, t, bl);
  }
  // Séquences : une colonne `serial`/identity chargée avec ses valeurs laisse
  // sa séquence à zéro — la prochaine insertion percuterait une clé existante.
  await sql(ctx, `do $$ declare r record; m bigint; begin
  for r in select c.table_name t, c.column_name col, pg_get_serial_sequence(quote_ident(c.table_schema)||'.'||quote_ident(c.table_name), c.column_name) seq
           from information_schema.columns c where c.table_schema='public' and (c.column_default like 'nextval%' or c.is_identity='YES') loop
    if r.seq is not null then
      execute format('select coalesce(max(%I),0) from public.%I', r.col, r.t) into m;
      if m > 0 then perform setval(r.seq, m); end if;
    end if;
  end loop; end $$;`);
  const refusTables = bl.refus.filter((x) => !x.startsWith("comptes : "));
  console.log(`③ tables : ${ordre.length} chargées${refusTables.length ? ", " + refusTables.length + " REFUS à lire" : ", aucun refus"}.`);
  for (const x of bl.notes) console.log("   ℹ " + x);
  for (const x of refusTables) console.log("   ✗ " + x);
  // Le bilan sort avec le verdict : la preuve JSON portait le compte par table
  // mais pas le MOTIF des refus (exercice du 2026-09-15 : `migrations_appliquees`
  // 4 | 0, détail vide — l'information était au terminal, pas dans la preuve).
  bl.phases.tables = { ok: refusTables.length === 0, motif: refusTables.length ? refusTables.length + " refus de chargement" : null };
  return refusTables.length === 0;
}

// ───────────────────────────── ④ médias ─────────────────────────────
// L'index historique conserve la taille et l'empreinte, sans le type par objet.
// Les listes du seau cible restent applicables, y compris si elles ont été resserrées.
const MIME = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", heic: "image/heic", heif: "image/heif", bmp: "image/bmp",
  mp4: "video/mp4", mov: "video/quicktime", "3gp": "video/3gpp", "3gpp": "video/3gpp", m4v: "video/x-m4v",
  mp3: "audio/mpeg", mpeg: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
  ogg: "audio/ogg", oga: "audio/ogg", flac: "audio/flac",
  pdf: "application/pdf", txt: "text/plain", json: "application/json", zip: "application/zip",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const TYPES_REPRISE = new Set([...Object.values(MIME), "image/jpg", "video/webm", "audio/webm", "audio/x-m4a", "audio/x-wav", "audio/mp3", "application/x-zip-compressed"]);
// _televerserPieceJointeVers réduit le sous-type à huit caractères. Certains
// suffixes correspondent à plusieurs types. Une copie préfixe une date de plus.
const TYPES_TRANSFERES = new Map();
for (const mime of TYPES_REPRISE) {
  const suffixe = mime.split("/")[1].replace(/[^a-z0-9]/g, "").slice(0, 8);
  TYPES_TRANSFERES.set(suffixe, TYPES_TRANSFERES.has(suffixe) ? null : mime);
}
function mimeHorsRegistre(cle, entree) {
  // Ne jamais recopier directement une chaîne libre de l'archive dans un en-tête.
  if (entree && Object.hasOwn(entree, "mime_type")) {
    return TYPES_REPRISE.has(entree.mime_type) ? entree.mime_type : null;
  }
  const ext = path.posix.extname(cle).slice(1).toLowerCase();
  if (/^attachments\/attachments\/[^/]+\/(?:\d+_)+[a-z0-9]+_transfert\.[a-z0-9]+$/i.test(cle)) {
    return TYPES_TRANSFERES.get(ext) || null;
  }
  // Les anciennes publications distinguent audios/ et videos/. Les vocaux
  // utilisent le nom produit par _pjCheminNeuf.
  if (ext === "webm" || ext === "mp4") {
    if (/^(?:content|content-heritage-prive)\/audios\//.test(cle) ||
        /^attachments\/attachments\/[^/]+\/(?:\d+_)+(?:[a-z0-9]+_)?voice\.(webm|mp4)$/i.test(cle)) return "audio/" + ext;
    if (ext === "webm") return /^(?:content|content-heritage-prive)\/videos\//.test(cle) ? "video/webm" : null;
  }
  return Object.hasOwn(MIME, ext) ? MIME[ext] : null;
}
function mimeIndetermine(index) {
  return Object.entries(index.objets || {}).some(([cle, entree]) => !cle.startsWith(MP.BUCKET + "/") && !mimeHorsRegistre(cle, entree));
}
// Visibilité des seaux : elle n'est pas dans l'archive (c'est de la
// configuration). `attachments` est PRIVÉ depuis le 2026-09-11 ; tout seau
// inconnu est créé privé — on n'ouvre rien par défaut.
const SEAUX_PUBLICS = new Set(["content"]);

function fichiersSous(d, base = d) {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory()
    ? fichiersSous(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name)).split(path.sep).join("/")]);
}

// Une ancienne vidéo peut dépasser le plafond actuel du seau. Seul cet
// envoi vérifié peut utiliser le plafond du projet. Les autres seaux, les
// formats autorisés et la visibilité restent inchangés.
const lireLimites = ctx => sql(ctx, "select id, file_size_limit from storage.buckets");
function limiteDuSeau(lignes, id) {
  const correspondances = lignes.filter(b => b.id === id);
  if (correspondances.length !== 1) throw new Error("reprise_limite_seau_indeterminee");
  const valeur = correspondances[0].file_size_limit;
  if (valeur === null) return null;
  if (!(typeof valeur === "number" || (typeof valeur === "string" && /^\d+$/.test(valeur)))
      || !Number.isSafeInteger(Number(valeur)) || Number(valeur) < 0) {
    throw new Error("reprise_limite_seau_invalide");
  }
  return Number(valeur);
}

// Un arrêt brutal ne passe pas par finally. Le témoin est propre au projet
// et au profil local, hors de l'archive, sans clé ni information de membre.
// Le répertoire utilisé par les tests n'est jamais fourni par le manifeste.
function cheminTemoin(ctx) {
  const cible = crypto.createHash("sha256").update(ctx.ref).digest("hex");
  return path.join(ctx.dossierTemoin ?? os.homedir(), ".passio-plafond-" + cible + ".attente");
}
function etatTemoin(ctx) {
  try {
    return fs.lstatSync(cheminTemoin(ctx), { throwIfNoEntry: false }) ? "present" : "absent";
  } catch { return "illisible"; }
}
function exigerRemise(ctx) {
  const fichier = cheminTemoin(ctx);
  // lstat signale aussi les liens cassés. Seule l'absence est acceptable.
  const etat = etatTemoin(ctx);
  if (etat === "illisible") throw new Error("État du témoin de reprise illisible. Contrôler le profil local et " + fichier);
  if (etat === "present") {
    throw new Error("Plafond de stockage à contrôler avant reprise. Voir docs/RECUPERATION.md et le témoin " + fichier);
  }
}
function marquerSuspension(ctx) {
  const fichier = cheminTemoin(ctx);
  const fd = fs.openSync(fichier, "wx", 0o600);
  let initial;
  try {
    fs.fsyncSync(fd);
    initial = fs.fstatSync(fd, { bigint: true });
  } finally { fs.closeSync(fd); }
  // Sur POSIX, persister aussi l'entrée du répertoire avant la suspension.
  // Une panne de courant reste hors garantie, notamment sous Windows.
  if (process.platform !== "win32") {
    const dossier = fs.openSync(path.dirname(fichier), "r");
    try { fs.fsyncSync(dossier); } finally { fs.closeSync(dossier); }
  }
  return () => {
    const actuel = fs.lstatSync(fichier, { bigint: true });
    if (!actuel.isFile() || actuel.dev !== initial.dev || actuel.ino !== initial.ino || actuel.size !== 0n) {
      throw new Error("Témoin de suspension modifié");
    }
    fs.unlinkSync(fichier);
  };
}

async function envoyerAvecLimite(ctx, id, taille, limite, envoyer) {
  if (limite === null || taille <= limite) return envoyer();
  const cible = " where id = " + litteral(id);
  // Même si la réponse se perd après validation en base, le finally doit
  // tenter la remise. Ne jamais écraser une autre valeur non nulle.
  let retirerTemoin;
  try { retirerTemoin = marquerSuspension(ctx); }
  catch { throw new Error("reprise_temoin_creation"); }
  let remiseNecessaire = true;
  try {
    const touches = await sql(ctx, "update storage.buckets set file_size_limit = null" + cible
      + " and file_size_limit = " + limite + " returning id");
    if (Array.isArray(touches) && touches.length === 0) remiseNecessaire = false;
    if (touches.length !== 1 || touches[0].id !== id) throw new Error("reprise_limite_seau_modifiee");
    return await envoyer();
  } finally {
    let confirme = false;
    try {
      // Une remise sans effet peut être ponctuelle. Un seul nouvel essai
      // si la relecture retrouve encore NULL. Ne pas écraser un changement.
      for (let essai = 0; essai < 2; essai++) {
        if (remiseNecessaire) await sql(ctx, "update storage.buckets set file_size_limit = " + limite + cible + " and file_size_limit is null");
        const valeur = limiteDuSeau(await lireLimites(ctx), id);
        confirme = valeur === limite;
        if (valeur !== null || !remiseNecessaire) break;
      }
    } catch { /* réponse perdue ou relecture impossible : aucun succès présumé */ }
    if (!confirme) {
      bilan(ctx).limitesNonRestaurees.push(id);
      throw new Error("reprise_limite_seau_non_retablie");
    }
    try { retirerTemoin(); }
    catch { throw new Error("reprise_temoin_retrait"); }
  }
}

async function medias(ctx) {
  exigerRemise(ctx);
  const proteges = planMediasProteges(ctx);
  const base = path.join(ctx.archive, "_storage");
  if (sansMedias() || !fs.existsSync(base)) { console.log("④ médias : ignorés."); return true; }
  const idxMedias = lireIndex(ctx);
  if (mimeIndetermine(idxMedias)) {
    const motif = "reprise_medias_mime_indetermine";
    bilan(ctx).refus.push("médias : " + motif);
    bilan(ctx).phases.medias = { ok: false, motif };
    return false;
  }
  const repSeaux = await fetch(`${ctx.url}/storage/v1/bucket`, { headers: entetes(ctx.cle) });
  if (!repSeaux.ok) throw new Error("Inventaire des seaux indisponible");
  const seaux = await repSeaux.json();
  // Vérifier toutes les destinations avant de modifier les plafonds ou d'envoyer
  // le premier objet. La création privée par défaut ne protège pas un seau
  // déjà présent sur la cible (pièces jointes, historique ou autre espace privé).
  const dossiers = fs.readdirSync(base);
  const destinations = new Set(dossiers);
  if (proteges?.size) destinations.add(MP.BUCKET);
  const existants = new Set();
  for (const b of seaux) {
    if (!destinations.has(b.id) && !destinations.has(b.name)) continue;
    // L'API d'envoi utilise l'identifiant, l'inventaire les noms. Une seule
    // et même entrée doit désigner le seau par les deux champs.
    if (b.id !== b.name || existants.has(b.id)) throw new Error("reprise_seau_identite_incoherente");
    if (!SEAUX_PUBLICS.has(b.id) && b.public !== false) {
      throw new Error(b.id === MP.BUCKET ? "reprise_medias_proteges_seau_non_prive" : "reprise_seau_non_prive");
    }
    existants.add(b.id);
  }
  // Le DDL est parfois sauté quand la cible a déjà toutes ses tables. Si un
  // schéma était demandé, ne pas recréer un seau sans ses restrictions.
  if (arg("--schema") && dossiers.some(nom => !existants.has(nom))) {
    throw new Error("reprise_seau_absent_apres_schema");
  }
  // Contrôler tout le lot avant le premier envoi. Un objet historique devenu
  // incompatible exige une décision de reprise. Garder les restrictions actives.
  const listes = new Map(seaux.map(b => [b.name, b.allowed_mime_types]));
  const typeObjet = (cle, entree) => cle.startsWith(MP.BUCKET + "/")
    ? proteges?.get(cle)?.mime_type : mimeHorsRegistre(cle, entree);
  for (const [cle, entree] of Object.entries(idxMedias.objets || {})) {
    const liste = listes.get(cle.split("/", 1)[0]);
    if (liste == null) continue;
    const mime = typeObjet(cle, entree);
    if (!Array.isArray(liste) || !mime || !liste.some(t => t === mime || t === mime.split("/")[0] + "/*")) {
      throw new Error("reprise_media_hors_liste_du_seau");
    }
  }
  let envoyes = 0, refus = [];
  const limites = await lireLimites(ctx);
  exigerRemise(ctx);
  // ⚠️ ASTRA-59 : LE FILET DE LA PHASE. L'index (ASTRA-55) dit ce que l'archive
  // DOIT contenir ; un fichier du disque qui n'y est pas, ou qui n'a pas la
  // taille et l'empreinte annoncées, N'EST PAS DÉPOSÉ — avec `x-upsert`, il
  // remplacerait un objet sain de la cible par un octet altéré. Sans index
  // lisible, aucun dépôt (indéterminé) : la phase est en refus, pas en silence.
  if (idxMedias.erreur) {
    refus.push(`index des médias : ${idxMedias.erreur} — aucun fichier n'est déposé (on ne remplace pas la cible par un contenu non vérifiable)`);
  }
  for (const seau of dossiers) {
    if (idxMedias.erreur) break;
    if (!existants.has(seau)) {
      const r = await fetch(`${ctx.url}/storage/v1/bucket`, { method: "POST", headers: entetes(ctx.cle, { "Content-Type": "application/json" }),
        body: JSON.stringify({ id: seau, name: seau, public: SEAUX_PUBLICS.has(seau) }) });
      if (!r.ok) { refus.push(`seau ${seau} : HTTP ${r.status} ${(await r.text()).slice(0, 120)}`); continue; }
      console.log(`   seau ${seau} créé (${SEAUX_PUBLICS.has(seau) ? "public" : "privé"})`);
    }
    for (const rel of fichiersSous(path.join(base, seau))) {
      const buf = fs.readFileSync(path.join(base, seau, rel));
      const attendu = idxMedias.objets[seau + "/" + rel];
      if (!attendu) { refus.push(`${seau}/${rel} : hors index — NON déposé`); continue; }
      const md5 = crypto.createHash("md5").update(buf).digest("hex");
      if (Number(attendu.taille) !== buf.length || String(attendu.md5).toLowerCase() !== md5) {
        refus.push(`${seau}/${rel} : diffère de l'index (taille ${buf.length} vs ${attendu.taille}, md5 ${md5.slice(0, 8)}… vs ${String(attendu.md5).slice(0, 8)}…) — NON déposé, la cible n'est pas écrasée`);
        continue;
      }
      const mime = typeObjet(seau + "/" + rel, attendu);
      if (!mime) { refus.push("reprise_medias_proteges_mime_inconnu"); continue; }
      try {
        const limite = existants.has(seau) ? limiteDuSeau(limites, seau) : null;
        const r = await envoyerAvecLimite(ctx, seau, buf.length, limite, () =>
          fetch(`${ctx.url}/storage/v1/object/${seau}/${rel.split("/").map(encodeURIComponent).join("/")}`, {
            method: "POST", headers: entetes(ctx.cle, { "Content-Type": mime, "x-upsert": "true" }), body: buf,
          }));
        if (r.ok) envoyes++; else refus.push(`${seau}/${rel} : HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
      } catch (e) {
        const motif = e?.message === "reprise_temoin_creation" ? "témoin local indisponible avant suspension"
          : e?.message === "reprise_temoin_retrait" ? "plafond relu, retrait du témoin local impossible"
          : "envoi interrompu ou plafond non confirmé";
        refus.push(`${seau} : ${motif}`);
        const b = bilan(ctx);
        for (const x of refus) b.refus.push("médias : " + x);
        b.phases.medias = { ok: false, motif };
        b.phases["propriétaires Storage"] = { ok: false, motif: "phase interrompue avant remise des propriétaires" };
        return false;
      }
    }
  }
  // ⚠️ ASTRA-26 — RENDRE LE PROPRIÉTAIRE, SINON LA REPRISE REND DES ORPHELINS.
  // Les objets viennent d'être envoyés sous `service_role` : leur `owner` est
  // donc celui du service, pas celui de la personne. Conséquences mesurées dans
  // la migration du 15/09 : `objets_stockage_du_compte(uid)` — l'autorité de
  // purge de `delete-account` — ne retrouve plus les PIÈCES JOINTES (rangées par
  // conversation, qu'aucun chemin ne rattache à un compte), et les policies
  // d'écriture de `storage.objects`, qui comparent `owner` à `auth.uid()`,
  // rendent l'objet ingérable par celui qui l'a déposé.
  // On écrit la colonne DOCUMENTÉE de la propriété, par le même canal privilégié
  // que le reste de la reprise — jamais en déduisant le propriétaire d'une URL
  // ou d'un texte de message (faute d'ASTRA-12).
  const inv = lireInventaire(ctx);
  if (inv.erreur) {
    // ⚠️ « Pas de fichier », fichier tronqué, empreinte étrangère : ce n'est
    // JAMAIS « pas de propriétaire à rendre » (ASTRA-48 : `catch → {}` faisait
    // d'un fichier tronqué un inventaire vide et conforme). État INDÉTERMINÉ.
    bilan(ctx).phases["propriétaires Storage"] = { ok: false, indetermine: true, motif: "inventaire des propriétaires : " + inv.erreur + " — les objets restent la propriété de service_role" };
    console.log("   ✗ propriétaires Storage : " + inv.erreur + " — les objets restaurés n'auront pas de propriétaire (purge par compte et édition cassées).");
  } else {
    let rendus = 0, inconnus = 0, echouesProp = 0;
    const table = inv.objets;
    // ⚠️ ASTRA-45 : chaque objet ARCHIVÉ doit être relevé par l'inventaire. Un
    // objet non relevé est un refus nommé, pas un silence.
    const idx = lireIndex(ctx);
    if (!idx.erreur) {
      const c = RV.couvertureProprietaires(Object.keys(idx.objets), table);
      if (!c.ok) refus.push(`propriétaires : ${c.nonReleves.length} objet(s) archivé(s) NON RELEVÉ(S) par l'inventaire (ex. ${c.nonReleves[0]})`);
    }
    const parProprietaire = new Map();
    for (const [cle, p] of Object.entries(table)) {
      // ⚠️ ASTRA-58 : UN NUL EXPLICITE SE RESTAURE AUSSI. L'objet a été déposé
      // par service_role, ou avant le suivi : la base portait NULL, et l'archive
      // le dit (`owner:null, owner_id:null`, les deux champs présents). Ne pas
      // l'écrire laissait la cible à qui l'avait (B, ou le service qui vient de
      // déposer) — et le verdict passait. On n'INVENTE toujours rien : on écrit
      // ce que l'archive porte, NULL compris. (`{}`/`null` ne passent pas
      // `lireInventaire` : indéterminé.)
      const nul = !p.owner && !p.owner_id;
      if (nul) inconnus++;
      const k = (p.owner || "") + "|" + (p.owner_id || "");
      if (!parProprietaire.has(k)) parProprietaire.set(k, { owner: p.owner || null, owner_id: p.owner_id || null, cles: [] });
      parProprietaire.get(k).cles.push(cle);
    }
    // Un UPDATE par propriétaire, par lots : la reprise fait déjà ses écritures
    // par l'API de gestion, on n'ouvre pas un canal de plus.
    for (const { owner, owner_id, cles } of parProprietaire.values()) {
      for (let i = 0; i < cles.length; i += 200) {
        const lot = cles.slice(i, i + 200);
        const paires = lot.map((c) => { const j = c.indexOf("/"); return { b: c.slice(0, j), n: c.slice(j + 1) }; })
          .map((x) => `(${litteral(x.b)}, ${litteral(x.n)})`).join(", ");
        try {
          await sql(ctx, `update storage.objects o set owner = ${owner ? litteral(owner) + "::uuid" : "null"}, owner_id = ${owner_id ? litteral(owner_id) : "null"}
                          where (o.bucket_id, o.name) in (${paires});`);
          rendus += lot.length;
        } catch (e) { echouesProp += lot.length; refus.push(`propriétaires (${lot.length} objet(s)) : ${String(e.message).slice(0, 140)}`); }
      }
    }
    console.log(`   propriétaires Storage : ${rendus} rendu(s)${inconnus ? `, ${inconnus} sans propriétaire dans l'archive (NULL rendu explicitement)` : ""}${echouesProp ? `, ${echouesProp} EN ÉCHEC` : ""}.`);
    bilan(ctx).phases["propriétaires Storage"] = echouesProp
      ? { ok: false, motif: echouesProp + " objet(s) sans propriétaire rendu" }
      : { ok: true };
    if (inconnus) bilan(ctx).notes.push(`${inconnus} objet(s) sans propriétaire dans l'archive : déposés par service_role ou avant le suivi — NULL rendu, aucun n'est inventé`);
  }
  console.log(`④ médias : ${envoyes} fichier(s) déposé(s), ${refus.length} refus.`);
  for (const x of refus.slice(0, 20)) console.log("   ✗ " + x);
  // ⚠️ ASTRA-46 : les refus de CETTE phase entrent dans le bilan partagé, que le
  // verdict lit — JSON, affichage et code de sortie suivent le même résultat.
  const b = bilan(ctx);
  for (const x of refus) b.refus.push("médias : " + x);
  b.phases.medias = { ok: refus.length === 0, motif: refus.length ? refus.length + " refus (upload, seau, limite ou propriétaires)" : null };
  return refus.length === 0;
}

// ───────────────────────────── ⑤ verdict ─────────────────────────────
// ⚠️ ASTRA-16 (contre-revue Astra, 2026-09-15) : « mêmes quantités » n'est
// pas « mêmes données ». Le verdict comptait les lignes, les comptes et les
// objets : huit AUTRES comptes, un contenu différent, un objet vide de même
// nom passaient pour une restauration prouvée — et `on conflict do nothing`
// laisse en place une ligne divergente sans rien dire. On compare désormais :
//   · les LIGNES : clé par clé (le tri du manifeste = la clé primaire), et le
//     CONTENU de chaque ligne, relu par PostgREST — la même sérialisation que
//     l'export — et canonisé (clés triées) ;
//   · les COMPTES : les identifiants de l'archive, pas leur nombre ;
//   · les MÉDIAS : nom, taille et empreinte (le `eTag` du Storage est le md5
//     d'un dépôt en une passe) contre le fichier de l'archive.
// Les deux fonctions de comparaison sont PURES et éprouvées dans
// tests/unit/restaurer-donnees.test.mjs.
function canoniser(v) {
  if (JE.estBrut(v)) return v; // nombre gardé exact par lireJsonExact : JSON.stringify le réécrit tel quel
  if (Array.isArray(v)) return v.map(canoniser);
  // Chaque clé est CRÉÉE (defineProperty), jamais affectée (contre-revue finale,
  // préexistant depuis ASTRA-16) : sur un `{}`, `o["__proto__"] = …` change le
  // prototype au lieu de créer la clé, que JSON.stringify ignore — deux lignes qui
  // ne différaient que là étaient dites identiques.
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v).sort()) Object.defineProperty(o, k, { value: canoniser(v[k]), enumerable: true, writable: true, configurable: true });
    return o;
  }
  return v;
}
function cleDe(ligne, tri) { return tri.split(",").map((c) => JE.texteValeur(ligne[c.trim()])).join("\u0001"); }
/** Compare deux jeux de lignes par clé et par contenu. Rend { manquantes, divergentes, enTrop }. */
function comparerLignes(archive, cible, tri) {
  const a = new Map(), c = new Map();
  for (const l of archive || []) a.set(cleDe(l, tri), JSON.stringify(canoniser(l)));
  // Une colonne ajoutée à la cible APRÈS l'archive (migration, colonne
  // calculée) n'est pas une divergence : on compare la cible sur les colonnes
  // que l'archive porte. Une colonne de l'archive absente de la cible, si.
  const colonnes = new Set(); for (const l of archive || []) for (const k of Object.keys(l)) colonnes.add(k);
  for (const l of cible || []) { const r = {}; for (const k of colonnes) if (k in l) r[k] = l[k]; c.set(cleDe(l, tri), JSON.stringify(canoniser(r))); }
  const manquantes = [], divergentes = [], enTrop = [];
  for (const [k, v] of a) { if (!c.has(k)) manquantes.push(k); else if (c.get(k) !== v) divergentes.push(k); }
  for (const k of c.keys()) if (!a.has(k)) enTrop.push(k);
  return { manquantes, divergentes, enTrop };
}
/** Compare les médias de l'archive aux objets de la cible ({ name, taille, etag }).
 *
 * ⚠️ ASTRA-29 — « JE N'AI RIEN PU COMPARER » N'EST PAS « C'EST CONFORME ».
 * L'ancienne version rendait `etagOk = true` dès que l'eTag était absent, que
 * l'empreinte manquait dans l'archive, ou que l'eTag venait d'un envoi MULTIPART
 * (« <hex>-<n> », objets > 5 Mo : ce n'est pas le MD5). Combinée à une taille
 * elle aussi absente, elle acceptait un objet SANS avoir comparé quoi que ce
 * soit — et `divergents` restait vide. Deux fichiers de même taille et de
 * contenu différent passaient donc pour identiques.
 * La décision vit désormais dans `scripts/lib/reprise-verdicts.js` : un
 * troisième état, `nonVerifies`, qui BLOQUE le verdict au lieu de le verdir.
 * `--hash-medias` relit et hache les objets concernés : l'empreinte de secours
 * tranche, y compris sur un multipart.
 */
function comparerMedias(fichiers, objets, options) { return RV.comparerMedias(fichiers, objets, options); }

async function lignesCible(ctx, t, tri) {
  const out = [];
  for (let debut = 0; ; debut += 1000) {
    const r = await fetch(`${ctx.url}/rest/v1/${t}?select=*&order=${encodeURIComponent(tri)}&limit=1000&offset=${debut}`, { headers: entetes(ctx.cle) });
    if (!r.ok) throw new Error(`${t} : relecture HTTP ${r.status}`);
    // Même lecture exacte que l'archive : sinon les deux côtés arrondissent
    // pareil, et une valeur fausse se compare « conforme ».
    const l = JE.lireJsonExact(await r.text()); out.push(...l);
    if (l.length < 1000) return out;
  }
}
function motifMediaProtege(e) {
  return /^reprise_medias_proteges_[a-z_]+$/.test(e?.message || "") ? e.message : "reprise_medias_proteges_preuve_indisponible";
}

async function catalogueMedias(ctx, selection) {
  const hacher = drapeau("--hash-medias") && /^[0-9a-f]{64}$/.test(ctx.man.medias?.index_sha256 || "");
  const colonnes = hacher ? `, s.id::text as identite, ${MP.VERSION_SQL} as version,
    (to_jsonb(s)->>'archived_at' is null and coalesce(to_jsonb(s)->>'is_delete_marker','false')='false') as vivant` : "";
  const filtre = selection ? " and bucket_id='content-protected'" : "";
  const lire = () => sql(ctx, `select bucket_id || '/' || name as name, metadata->>'size' as taille, metadata->>'eTag' as etag${colonnes}
    from storage.objects s where metadata is not null${filtre}`);
  if (!hacher) return { objets: await lire(), physiques: new Map() };
  return MP.empreintesPhysiques(ctx, lireIndex(ctx).objets || {}, lire, PROD_REF, selection);
}

async function rapprocherMediasProteges(ctx, ecrire, preuves) {
  try {
    const plan = planMediasProteges(ctx);
    if (!plan) return null;
    if (!preuves && ecrire && plan.size && drapeau("--hash-medias")) {
      preuves = (await catalogueMedias(ctx, plan)).physiques;
    }
    const requeter = ecrire ? (q, p) => sql(ctx, q, p) : async (q, p) => {
      const lire = PR.lecteur(ctx);
      const ligne = await lire(`select current_setting('transaction_read_only')::boolean as lecture_seule,
        coalesce(jsonb_agg(r),'[]'::jsonb) as objets from (${q}) r`, p);
      return ligne.objets;
    };
    const ids = await MP.rapprocher(plan, requeter, ecrire, preuves);
    const remappes = [...ids].filter(([ancien, courant]) => ancien !== courant).length;
    return { ids, preuve: { ok: true, objets: ids.size, identites_physiques_differentes: remappes } };
  } catch (e) {
    return { ids: new Map(), preuve: { ok: false, motif: motifMediaProtege(e) } };
  }
}
async function verdict(ctx) {
  // --preuve <fichier> : le verdict détaillé, écrit en JSON — la preuve DURABLE
  // que la contre-revue réclamait (commande, cible, résultats par table).
  const preuve = { genere_le: new Date().toISOString(), cible: ctx.ref, nom: ctx.nom, archive: ctx.archive, manifeste_genere_le: ctx.man.genere_le, commande: process.argv.slice(2).join(" "), tables: [], comptes: null, medias: null, refus: (ctx.bilan && ctx.bilan.refus) || [], notes: (ctx.bilan && ctx.bilan.notes) || [] };
  const noms = tablesRetenues(Object.keys(ctx.man.tables));
  const presentes = await tablesCible(ctx);
  const q = noms.filter((t) => presentes.has(t)).map((t) => `select '${t}' t, count(*)::int n from public."${t}"`).join(" union all ");
  const comptes = new Map((q ? await sql(ctx, q) : []).map((r) => [r.t, r.n]));
  let ecarts = 0, nonVerifies = 0;
  const catalogue = ctx.man.medias && !sansMedias() ? await catalogueMedias(ctx) : null;
  const proteges = await rapprocherMediasProteges(ctx, false, catalogue?.physiques);
  if (proteges) {
    preuve.medias_proteges = proteges.preuve;
    if (!proteges.preuve.ok) ecarts++;
    console.log("   " + (proteges.preuve.ok ? "OK" : "ECART") + " rapprochement des médias protégés");
  }
  preuve.schemas_prives = await PR.verifier({ dossier: ctx.archive, man: ctx.man.schemas_prives,
    lire: PR.lecteur({ url: ctx.url, ref: ctx.ref, jeton: ctx.jeton }), comparer: comparerLignes });
  if (!preuve.schemas_prives.ok) ecarts++;
  for (const note of preuve.schemas_prives.notes || []) console.log("   ℹ " + note);
  for (const erreur of preuve.schemas_prives.erreurs || []) console.log("   ECART " + erreur);
  console.log("\n⑤ VERDICT — table | manifeste | cible");
  for (const t of noms) {
    const att = ctx.man.tables[t].exporte, obt = comptes.has(t) ? comptes.get(t) : "ABSENTE";
    let ok = obt === att, detail = "";
    if (ok && obt > 0) {
      // Même nombre : on compare les DONNÉES (ASTRA-16).
      const tri = ctx.man.tables[t].tri || "id";
      let archive = lireNdjson(path.join(ctx.archive, t + ".ndjson"));
      if (t === "media_objects" && proteges?.preuve.ok) {
        archive = archive.map(l => ({ ...l, storage_object_id: proteges.ids.get(l.storage_object_id) }));
      }
      const d = comparerLignes(archive, await lignesCible(ctx, t, tri), tri);
      if (d.manquantes.length || d.divergentes.length || d.enTrop.length) {
        ok = false;
        detail = ` — ${d.manquantes.length} manquante(s), ${d.divergentes.length} divergente(s), ${d.enTrop.length} en trop` + (d.divergentes.length ? ` (ex. ${d.divergentes[0]})` : "");
      } else detail = " — contenu identique";
    }
    if (!ok) ecarts++;
    preuve.tables.push({ table: t, attendu: att, obtenu: obt, ok, detail: detail.replace(/^ — /, "") });
    console.log(`   ${ok ? "OK   " : "ECART"} ${t} | ${att} | ${obt}${detail}`);
  }
  if (ctx.man.comptes != null && !sansComptes()) {
    // Les IDENTIFIANTS des comptes, pas leur nombre (ASTRA-16).
    const surLaCible = await tousLesComptesAuth(ctx, 200);
    const ids = new Set(surLaCible.map((u) => u.id));
    const parId = new Map(surLaCible.map((u) => [u.id, u]));
    const archives = lireNdjson(path.join(ctx.archive, "_auth_users.ndjson"));
    const manquants = archives.map((u) => u.id).filter((id) => !ids.has(id));
    // ⚠️ ASTRA-30 — ON COMPARE AUSSI LES ATTRIBUTS DE SÉCURITÉ, pas seulement
    // l'existence de l'UUID. Un compte présent mais DÉSUSPENDU est un écart.
    const maintenant = new Date();
    const suspensionsPerdues = [];
    for (const a of archives) {
      const o = parId.get(a.id); if (!o) continue;
      const v = RV.suspensionRestauree(a, o, maintenant);
      if (!v.ok) suspensionsPerdues.push(a.id + " : " + v.motif);
    }
    const ok = ids.size === ctx.man.comptes && manquants.length === 0 && suspensionsPerdues.length === 0; if (!ok) ecarts++;
    preuve.comptes = { attendu: ctx.man.comptes, obtenu: ids.size, identifiants_absents: manquants.length, suspensions_perdues: suspensionsPerdues.length, noms: { suspensions_perdues: suspensionsPerdues.slice(0, 50) }, ok };
    console.log(`   ${ok ? "OK   " : "ECART"} _auth_users | ${ctx.man.comptes} | ${ids.size}${manquants.length ? ` — ${manquants.length} identifiant(s) de l'archive absent(s)` : " — mêmes identifiants"}${suspensionsPerdues.length ? ` — ${suspensionsPerdues.length} SUSPENSION(S) PERDUE(S)` : ""}`);
  }
  if (ctx.man.medias && !sansMedias()) {
    // Nom, taille et empreinte de chaque média (ASTRA-16).
    // ⚠️ ASTRA-55 : l'ensemble ATTENDU est l'INDEX de l'archive, jamais les
    // fichiers encore présents sur disque ; l'intégrité du disque est
    // confrontée à l'index ; et `en_trop` entre dans `ok`.
    const objets = catalogue.objets.map(o => MP.ETAG_MD5.test(o.etag || "") || /-\d+"?$/.test(o.etag || "") ? o : { ...o, etag: null });
    const idx = lireIndex(ctx);
    const hashes = Object.fromEntries([...catalogue.physiques].map(([cle, p]) => [cle, p.md5]));
    const v = RV.verdictMedias({ index: idx.erreur ? null : idx.objets, fichiersDisque: fichiersMediasDisque(ctx), objets, hashes, attenduManifeste: ctx.man.medias.fichiers });
    if (v.indetermine) {
      ecarts++;
      preuve.medias = { ok: false, indetermine: true, motif: (idx.erreur ? "index : " + idx.erreur + " — " : "") + v.motif, obtenu: objets.length };
      console.log(`   ECART _storage | attendu NON VÉRIFIABLE (${idx.erreur || v.motif}) | ${objets.length} — état INDÉTERMINÉ`);
    } else {
      const ok = v.ok; if (!ok) ecarts++;
      nonVerifies += v.nonVerifies.length;
      // Les NOMS des objets manquants, divergents ou en trop (bornés) : un compte
      // seul ne dit pas quoi regarder (exercice du 2026-09-15 : « 2 divergents »).
      preuve.medias = { attendu: v.attendus, attendu_manifeste: ctx.man.medias.fichiers, obtenu: objets.length, manquants: v.manquants.length, divergents: v.divergents.length, non_verifies: v.nonVerifies.length, en_trop: v.enTrop.length,
        archive_intacte: v.integrite.ok, archive: { manquants: v.integrite.manquants.length, modifies: v.integrite.divergents.length, hors_index: v.integrite.enTrop.length }, ok,
        noms: { manquants: v.manquants.slice(0, 50), divergents: v.divergents.slice(0, 50), non_verifies: v.nonVerifies.slice(0, 50), en_trop: v.enTrop.slice(0, 50), archive_manquants: v.integrite.manquants.slice(0, 50) } };
      console.log(`   ${ok ? "OK   " : "ECART"} _storage | ${v.attendus} | ${objets.length} — ${v.manquants.length} manquant(s), ${v.divergents.length} divergent(s), ${v.nonVerifies.length} NON VÉRIFIÉ(S), ${v.enTrop.length} en trop${v.integrite.ok ? "" : ` — ARCHIVE ENDOMMAGÉE (${v.integrite.manquants.length} absent(s), ${v.integrite.divergents.length} modifié(s))`}`);
      for (const nv of v.nonVerifies.slice(0, 10)) console.log(`      ? ${nv.name} — ${nv.raison}`);
    }
  }
  // ⚠️ ASTRA-26 — ON RELIT LES PROPRIÉTAIRES. Les avoir ÉCRITS n'est pas les
  // avoir RENDUS : c'est la règle déjà posée pour la suspension (ASTRA-30) et
  // pour le journal des migrations. Un objet dont le propriétaire n'est pas
  // celui de l'archive est un ÉCART — la purge par compte et l'édition en
  // dépendent.
  const inv2 = !sansMedias() && ctx.man.medias ? lireInventaire(ctx) : { erreur: "sans médias" };
  if (!sansMedias() && ctx.man.medias && inv2.erreur) {
    // ⚠️ ASTRA-48 : illisible, tronqué, étranger ou absent → INDÉTERMINÉ, jamais « vide et conforme ».
    ecarts++;
    preuve.proprietaires = { ok: false, indetermine: true, motif: "inventaire des propriétaires : " + inv2.erreur };
    console.log("   ECART _storage.owner | inventaire : " + inv2.erreur + " — état INDÉTERMINÉ");
  } else if (!sansMedias() && ctx.man.medias) {
    const attendus = inv2.objets;
    // ⚠️ ASTRA-45 : la couverture, objet par objet — un objet archivé que
    // l'inventaire ne relève pas est un écart nommé.
    const idx2 = lireIndex(ctx);
    const couv = idx2.erreur ? null : RV.couvertureProprietaires(Object.keys(idx2.objets), attendus);
    const relus = new Map();
    let illisible = false;
    try {
      for (const l of await sql(ctx, "select bucket_id || '/' || name as cle, owner::text as owner, owner_id from storage.objects where metadata is not null")) {
        relus.set(l.cle, { owner: l.owner || null, owner_id: l.owner_id || null });
      }
    } catch (e) { illisible = true; }
    if (illisible) {
      ecarts++;
      preuve.proprietaires = { ok: false, motif: "relecture impossible — état INDÉTERMINÉ" };
      console.log("   ECART _storage.owner | relecture impossible : état INDÉTERMINÉ");
    } else {
      // ⚠️ ASTRA-58 : la comparaison est celle de la bibliothèque (verrouillée
      // par tests/unit/reprise-verdicts.test.mjs) — champ par champ, NULL
      // explicite COMPRIS : un objet archivé sans propriétaire dont la cible
      // appartient à B est un ÉCART, pas un « fait compté à part ».
      const cmp = RV.comparerProprietaires(attendus, relus);
      const { divergents, absents, conformes, sansProprietaire } = cmp;
      const nonReleves = couv ? couv.nonReleves : [];
      const okProp = divergents.length === 0 && absents.length === 0 && nonReleves.length === 0 && couv !== null; if (!okProp) ecarts++;
      preuve.proprietaires = { attendus: Object.keys(attendus).length, conformes, sans_proprietaire_dans_l_archive: sansProprietaire,
        divergents: divergents.length, absents: absents.length, non_releves: couv ? nonReleves.length : null, couverture_verifiable: couv !== null, ok: okProp,
        noms: { divergents: divergents.slice(0, 50), absents: absents.slice(0, 50), non_releves: nonReleves.slice(0, 50) } };
      console.log(`   ${okProp ? "OK   " : "ECART"} _storage.owner | ${conformes} conforme(s), ${sansProprietaire} sans propriétaire dans l'archive, ${divergents.length} divergent(s), ${absents.length} absent(s), ${couv ? nonReleves.length + " non relevé(s)" : "couverture NON VÉRIFIABLE (sans index)"}`);
    }
  }

  // ⚠️ ASTRA-29 (second volet) — UN SEUL VERDICT, ET IL COUVRE TOUT.
  // `prouvee = ecarts === 0` ne regardait ni les refus des phases précédentes,
  // ni les éléments non vérifiés, ni les limites Storage non restaurées. Un
  // JSON `prouvee: true` pouvait donc être écrit par un processus qui sortait
  // en code 1 — personne ne doit plus recevoir ça.
  // Inclure le témoin d'une autre exécution, même avec un bilan neuf.
  const temoin = etatTemoin(ctx);
  preuve.temoin_plafond_local = temoin;
  if (temoin !== "absent") {
    bilan(ctx).phases.temoin_plafond_local = { ok: false,
      motif: temoin === "present" ? "remise locale à contrôler" : "état du témoin local illisible" };
  }
  const g = RV.verdictGlobalReprise({
    ecarts, nonVerifies,
    refus: (ctx.bilan && ctx.bilan.refus) || [],
    phases: (ctx.bilan && ctx.bilan.phases) || {},
    limitesNonRestaurees: (ctx.bilan && ctx.bilan.limitesNonRestaurees) || [],
  });
  preuve.ecarts = ecarts; preuve.non_verifies = nonVerifies; preuve.bloquants = g.bloquants; preuve.prouvee = g.prouvee;
  // Un contrôle séparé ne dispose pas des valeurs d'avant la reprise.
  preuve.limites_stockage = (temoin !== "absent" || ctx.bilan?.limitesNonRestaurees?.length)
    ? "non_retablies_ou_inconnues"
    : ctx.bilan?.phases?.medias?.ok ? "aucun_ecart_pendant_la_phase" : "hors_perimetre";
  const fichierPreuve = arg("--preuve");
  if (fichierPreuve) { fs.writeFileSync(fichierPreuve, JSON.stringify(preuve, null, 2) + "\n"); console.log(`   preuve écrite : ${fichierPreuve}`); }
  if (g.prouvee && preuve.limites_stockage === "hors_perimetre") {
    console.log("✅ Contenu contrôlé conforme. Les plafonds de stockage antérieurs ne sont pas vérifiés.");
  } else if (g.prouvee) console.log(`\n✅ restauration prouvée sur ${ctx.ref} (${ctx.nom}) : ` +
    (proteges ? `lignes, comptes et médias vérifiés ; ${proteges.preuve.identites_physiques_differentes} identifiant(s) physique(s) Storage rapproché(s).`
      : "lignes, comptes et médias de l'archive retrouvés à l'identique sur la cible."));
  else { console.log(`\n❌ la restauration n'est PAS prouvée :`); for (const b of g.bloquants) console.log("   · " + b); }
  return g.prouvee;
}

// ───────────────────────────── purge ─────────────────────────────
// ⚠️ ASTRA-17 (contre-revue Astra, 2026-09-15) : une suppression refusée
// (HTTP 500 sur un compte ou un objet) laissait la purge « terminer
// normalement ». Chaque refus est compté, puis on RELIT — tables, comptes,
// objets — et tout reste est un échec (code 1). Une copie de données
// personnelles qui reste sur le staging n'est pas une purge.
async function purger(ctx) {
  const prive = await PR.inventaire(PR.lecteur({ url: ctx.url, ref: ctx.ref, jeton: ctx.jeton }));
  if (prive.rencontres || prive.budget) throw new Error("Purge automatique refusée : schémas privés présents ; un plan de purge dédié doit couvrir cet état avant toute mutation");
  const refus = [];
  const presentes = [...await tablesCible(ctx)];
  if (presentes.length) await sql(ctx, `truncate ${presentes.map((t) => `public."${t}"`).join(", ")} cascade;`);
  let supprimes = 0;
  for (;;) {
    // ⚠️ ASTRA-31 : un refus d'Auth LÈVE, il ne rend plus « zéro compte ».
    const lot = await pageComptesAuth(ctx, 1, 200); if (!lot.length) break;
    for (const u of lot) { const r = await fetch(`${ctx.url}/auth/v1/admin/users/${u.id}`, { method: "DELETE", headers: entetes(ctx.cle) }); if (r.ok) supprimes++; else refus.push(`compte ${u.id} : HTTP ${r.status}`); }
    // Une page entière refusée : on ne boucle pas sur le même refus.
    if (lot.length < 200 || lot.every((u) => refus.some((x) => x.startsWith("compte " + u.id)))) break;
  }
  // Le Storage refuse un DELETE SQL direct (`storage.protect_delete`, mesuré) :
  // on lit la liste en SQL et on retire par l'API, seau par seau.
  const objets = await sql(ctx, "select bucket_id b, name from storage.objects where metadata is not null");
  const parSeau = new Map();
  for (const o of objets) { if (!parSeau.has(o.b)) parSeau.set(o.b, []); parSeau.get(o.b).push(o.name); }
  let retires = 0;
  for (const [seau, noms] of parSeau) for (let i = 0; i < noms.length; i += 100) {
    const r = await fetch(`${ctx.url}/storage/v1/object/${seau}`, { method: "DELETE", headers: entetes(ctx.cle, { "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: noms.slice(i, i + 100) }) });
    if (r.ok) retires += (await r.json()).length; else { const m = `${seau} : HTTP ${r.status} ${(await r.text()).slice(0, 120)}`; console.log("   ✗ " + m); refus.push(m); }
  }
  console.log(`purge de ${ctx.ref} : ${presentes.length} table(s) vidée(s), ${supprimes} compte(s) supprimé(s), ${retires} objet(s) Storage retiré(s)${refus.length ? `, ${refus.length} REFUS` : ""}.`);
  // Relecture indépendante : ce qui reste est nommé, et c'est un échec.
  const restes = [];
  if (presentes.length) for (const r of await sql(ctx, presentes.map((t) => `select '${t}' t, count(*)::int n from public."${t}"`).join(" union all "))) if (r.n) restes.push(`${r.t}=${r.n}`);
  // La relecture aussi : « je n'ai pas pu lire » n'est pas « il ne reste rien ».
  if ((await pageComptesAuth(ctx, 1, 1)).length) restes.push("comptes>0");
  const [{ n }] = await sql(ctx, "select count(*)::int n from storage.objects where metadata is not null");
  if (n) restes.push(`objets=${n}`);
  if (refus.length || restes.length) { console.log(`❌ purge INCOMPLÈTE — refus : ${refus.length}, restes : ${restes.join(" ") || "aucun"}`); process.exitCode = 1; }
  else console.log("✅ purge relue : 0 ligne, 0 compte, 0 objet.");
}

// ───────────────────────────── main ─────────────────────────────
// `_phases` : les VRAIES fonctions de phase, pour les tests d'intégration
// (tests/unit/restaurer-phases.test.mjs) qui les exercent avec un faux `fetch`
// — seules les interfaces EXTERNES (GoTrue, Storage, API de gestion) sont doublées.
module.exports = { lots, litteral, ordreInsert, ordreLigneALigne, clauseConflit, canoniser, comparerLignes, comparerMedias, PROD_REF, LOT_OCTETS,
  _phases: { cheminTemoin, comptes, tables, medias, verdict, rapprocherMediasProteges, integriteArchive, validerArchive, bilan, lireIndex, lireInventaire, lireNdjson, lignesCible, chargerTable, clesPrimaires, schema, purger } };
if (require.main === module) (async () => {
  // La vérification relit archive et cible AU CHIFFRE PRÈS (scripts/lib/json-exact.js),
  // ce qui exige JSON.rawJSON. Sans lui, refuser AVANT toute lecture, en le disant :
  // une archive saine ne doit pas passer pour « corrompue » parce que le poste est
  // en Node 20 (contre-revue finale, 2026-11-04).
  if (typeof JSON.rawJSON !== "function") echec(`Node ${process.versions.node} : la reprise exige Node 21 ou plus récent (JSON.rawJSON, lecture exacte des nombres). Rien n'a été lu ni écrit.`);
  const ctx = await contexte();
  exigerPortee(ctx);
  console.log(`cible : ${ctx.ref} (« ${ctx.nom} »)${ctx.archive ? ` ← archive ${ctx.archive}` : ""}`);
  if (drapeau("--purger")) { await purger(ctx); return; }
  // ⚠️ ASTRA-59 : L'ARCHIVE SE VALIDE AVANT TOUTE MUTATION (tables, index et
  // fichiers, inventaire). Invalide → code 2, la cible n'a pas été touchée.
  // --verifier ne mute rien : on laisse le verdict dire l'écart.
  const val = validerArchive(ctx);
  if (!val.ok) {
    console.log(`⓪ validation de l'archive : ${val.indetermine ? "NON VÉRIFIABLE" : "INVALIDE"}`);
    for (const x of [...val.bloquants, ...val.nonVerifiables]) console.log("   ✗ " + x);
  } else console.log("⓪ validation de l'archive : conforme au manifeste (tables, médias, propriétaires).");
  if (drapeau("--verifier")) { process.exit((await verdict(ctx)) ? 0 : 1); }
  if (!val.ok && !(val.indetermine && drapeau("--accepter-archive-non-verifiable"))) {
    echec(val.indetermine
      ? "archive NON VÉRIFIABLE : rien n'a été écrit sur la cible. Refaire la sauvegarde (index des médias), ou passer --accepter-archive-non-verifiable en connaissance de cause."
      : "archive INVALIDE : rien n'a été écrit sur la cible. Cette archive ne doit pas servir à une restauration.");
  }
  await schema(ctx);
  await comptes(ctx);
  const t = await tables(ctx);
  const prive = await PR.restaurer({ dossier: ctx.archive, man: ctx.man.schemas_prives,
    lire: PR.lecteur({ url: ctx.url, ref: ctx.ref, jeton: ctx.jeton }),
    ecrire: async (q, p) => { try { return await sql(ctx, q, p); } catch { throw new Error("Restauration privée : écriture refusée (détail serveur non journalisé)"); } } });
  bilan(ctx).phases.schemas_prives = { ok: prive.ok };
  const m = await medias(ctx);
  if (t && m && prive.ok && val.ok && Object.values(bilan(ctx).phases).every(p => p.ok)) {
    const proteges = await rapprocherMediasProteges(ctx, true);
    if (proteges) bilan(ctx).phases.medias_proteges = proteges.preuve;
  }
  const v = await verdict(ctx);
  // ⚠️ ASTRA-46 : UN SEUL RÉSULTAT. Le verdict lit le bilan de toutes les phases ;
  // si une phase disait faux alors que le verdict dit prouvé, c'est une
  // incohérence interne — on la NOMME et on sort en échec plutôt que de choisir.
  if (v && !(t && m)) { console.log("❌ incohérence interne : une phase a échoué (tables " + t + ", médias " + m + ") mais le verdict était prouvé — sortie en échec."); process.exit(1); }
  process.exit(v ? 0 : 1);
})().catch((e) => { console.error("ÉCHEC :", e.message); process.exit(1); });
