// ═══════════════════════════════════════════════════════════════════════════
// SAUVEGARDE DES DONNÉES — export complet du contenu métier, sans Docker.
//
// Pourquoi ce script existe : `supabase db dump` a besoin de Docker (il lance
// pg_dump dans un conteneur). Sur une machine sans Docker, il échoue — code de
// sortie 1, et un fichier de 0 octet laissé à destination. La seule voie de
// sauvegarde réellement exécutable ici passe donc par l'API REST.
//
// Ce que ce script sauvegarde, et ce qu'il NE sauvegarde PAS :
//   ✔ les DONNÉES de toutes les tables exposées (le contenu irremplaçable)
//   ✘ le schéma, les policies RLS, les triggers, les fonctions → ils vivent
//     dans `migrations/` et dans le dépôt, versionnés. Restaurer, c'est rejouer
//     les migrations PUIS recharger ces données.
//   ✘ les fichiers du Storage (médias) — hors périmètre, à traiter à part.
//
// Deux garde-fous, parce qu'une sauvegarde qui ment est pire que pas de
// sauvegarde : ① la liste des tables est DÉCOUVERTE auprès de PostgREST, jamais
// codée en dur (une table ajoutée demain serait sinon oubliée en silence) ;
// ② chaque table est recomptée côté serveur après export et l'écart fait
// échouer le script.
//
// ⚠ LES COMPTES NE SONT PAS DANS `public`. `auth.users` porte les e-mails, les
// fournisseurs d'identité et les identifiants auxquels TOUTES les autres tables
// se réfèrent. Sans eux, une archive du schéma public est un jeu de lignes
// orphelines : les posts existent, plus personne ne les a écrits. D'où
// `--avec-comptes`, qui les exporte via l'API d'administration. Cette option
// écrit des DONNÉES PERSONNELLES sur le disque — `.passio/sauvegardes/` est
// exclu de git pour cette raison précise.
//
//   node scripts/sauvegarde-donnees.js [--sortie <dossier>] [--avec-telemetrie] [--avec-comptes]
//   node scripts/sauvegarde-donnees.js --verifier <dossier>
// ═══════════════════════════════════════════════════════════════════════════
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const RV = require("./lib/reprise-verdicts.js");
const JE = require("./lib/json-exact.js");
const PR = require("./lib/reprise-schemas-prives.js");
const crypto = require("node:crypto");

// Tables d'observabilité : volumineuses et REGÉNÉRABLES. Les inclure d'office
// ferait passer la sauvegarde de ~2 Mo à ~20 Mo pour zéro valeur de reprise.
const OBSERVABILITE = new Set(["telemetry_events", "analytics_events", "client_errors"]);

const PAGE = 1000;   // PostgREST plafonne les réponses ; on pagine explicitement.

function env() {
  // Chargement depuis dashboard/.env sans dépendance externe. Le secret ne
  // transite que dans ce processus : jamais journalisé, jamais dans la sortie.
  const f = path.join(__dirname, "..", "dashboard", ".env");
  const vals = { ...process.env };
  if (fs.existsSync(f)) {
    for (const ligne of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(ligne);
      if (m && !vals[m[1]]) vals[m[1]] = m[2].trim();
    }
  }
  const url = vals.SUPABASE_URL, cle = vals.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) {
    console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY absents (dashboard/.env).");
    process.exit(2);
  }
  return { url: url.replace(/\/+$/, ""), cle, ref: vals.SUPABASE_PROJECT_REF,
    jeton: vals.SUPABASE_ACCESS_TOKEN };
}

const entetes = (cle, extra = {}) => ({ apikey: cle, Authorization: `Bearer ${cle}`, ...extra });

/**
 * Tables exposées + leur clé de tri, lues dans le descripteur OpenAPI.
 * Le tri n'est pas cosmétique : sans ORDER BY, `offset` sur plusieurs pages
 * peut renvoyer deux fois la même ligne et en sauter une autre. On trie sur la
 * clé primaire (que PostgREST annonce dans la description de chaque colonne) ;
 * à défaut, sur la première colonne, ce qui reste déterministe.
 * @returns {Promise<Array<{nom:string, tri:string}>>}
 */
async function tables({ url, cle }) {
  const r = await fetch(`${url}/rest/v1/`, { headers: entetes(cle, { Accept: "application/openapi+json" }) });
  if (!r.ok) throw new Error(`découverte des tables : HTTP ${r.status}`);
  const doc = await r.json();
  const defs = doc.definitions || doc.components?.schemas || {};
  return Object.keys(defs).sort().map((nom) => {
    const props = defs[nom].properties || {};
    const cles = Object.keys(props);
    const pk = cles.filter((c) => /<pk\/>/.test(props[c].description || ""));
    // PostgREST expose aussi les VUES. Les sauvegarder n'a aucun sens : elles
    // sont dérivées, et les recharger échouerait. Discriminant vérifié contre
    // pg_class le 2026-08-16 : les 35 tables de base ont toutes une clé
    // primaire, les 3 vues n'en ont aucune. Une future table sans clé primaire
    // serait donc écartée à tort — d'où l'avertissement à l'exécution.
    return { nom, tri: (pk.length ? pk : cles).join(","), vue: pk.length === 0 };
  });
}

/** Nombre de lignes vu par le serveur — la référence de vérification. */
async function compter({ url, cle }, table) {
  const r = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, {
    method: "HEAD", headers: entetes(cle, { Prefer: "count=exact" }),
  });
  const cr = r.headers.get("content-range") || "";
  const m = /\/(\d+)$/.exec(cr);
  return m ? Number(m[1]) : null;
}

async function exporter(cfg, table, tri, flux) {
  let debut = 0, total = 0;
  for (;;) {
    const r = await fetch(`${cfg.url}/rest/v1/${table}?select=*&order=${encodeURIComponent(tri)}&limit=${PAGE}&offset=${debut}`, {
      headers: entetes(cfg.cle),
    });
    if (!r.ok) throw new Error(`${table} : HTTP ${r.status} ${await r.text()}`);
    // ⚠️ R25 (2026-11-04) : JAMAIS `r.json()` puis `JSON.stringify` ici. Un
    // entier au-delà de 2^53 en sortait arrondi : l'archive portait une valeur
    // que la base n'a jamais eue, deux valeurs distinctes s'y confondaient, et la
    // restauration jetait l'une des deux lignes sur la clé unique. Les lignes sont
    // DÉCOUPÉES dans le texte de la page et écrites telles que la base les a
    // rendues (`decouperLignes`, linéaire : aucune profondeur ne l'arrête — un
    // reviver récursif cassait vers 2 836 niveaux, qu'un compte écrit dans son
    // propre user_state). `JSON.parse` seul ne fait que vérifier chaque objet.
    const page = `${debut}–${debut + PAGE - 1}`;
    let lignes;
    try { lignes = JE.decouperLignes(await r.text()); }
    catch (e) { throw new Error(`${table} : page ${page} illisible — ${e.message}`); }
    for (const l of lignes) {
      let o;
      try { o = JSON.parse(l); } catch (e) { throw new Error(`${table} : ligne JSON invalide (page ${page}) — ${e.message}`); }
      if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error(`${table} : une ligne de la page ${page} n'est pas un objet JSON`);
      flux.write(l + "\n");
    }
    total += lignes.length;
    if (lignes.length < PAGE) break;
    debut += PAGE;
  }
  return total;
}

/**
 * Comptes d'authentification, via l'API d'administration (service_role).
 * Ils ne passent pas par PostgREST : le schéma `auth` n'est pas exposé.
 */
async function exporterComptes(cfg, dossier) {
  const tout = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`${cfg.url}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: entetes(cfg.cle) });
    if (!r.ok) throw new Error(`comptes : HTTP ${r.status} ${await r.text()}`);
    const d = await r.json();
    const lot = d.users || [];
    tout.push(...lot);
    if (lot.length < 200) break;
  }
  const f = path.join(dossier, "_auth_users.ndjson");
  fs.writeFileSync(f, tout.map((u) => JSON.stringify(u)).join("\n") + (tout.length ? "\n" : ""));
  return { comptes: tout.length, octets: fs.statSync(f).size };
}

/**
 * Fichiers du Storage. En volume, c'est l'essentiel du contenu réel : les
 * lignes de base pèsent quelques mégaoctets, les photos et vocaux plusieurs
 * centaines. Une archive qui les laisse derrière n'est pas une sauvegarde.
 * La liste n'est pas récursive côté API : on descend les dossiers à la main.
 */
/** Taille de page de l'inventaire des propriétaires (sous tout plafond `max-rows` plausible). */
const PAGE_PROPRIETAIRES = 500;
/** Borne de sécurité : au-delà, la pagination s'arrête en ERREUR (jamais en silence). */
const MAX_PAGES_PROPRIETAIRES = 20000;

// ⚠️ ASTRA-57 (sixième contre-revue, 16/09) — LA PAGINATION « POST + Range,
// arrêt sur ≠ 206 » NE PAGINAIT PAS. PostgREST ne rend 206 que s'il CONNAÎT le
// total (`Prefer: count=…`) et que la plage rendue est plus courte que lui ;
// sans compte, il rend 200 sur CHAQUE page, plafonnée à `max-rows` — la
// boucle s'arrêtait donc après le premier appel (1 001 objets → 1 000
// propriétaires, un seul appel, aucune erreur). Et une plage sans ORDRE TOTAL
// n'est pas une page : deux appels peuvent se chevaucher ou se trouer.
// Ici, le protocole que PostgREST supporte réellement :
//   · `limit`/`offset` en paramètres de requête (documentés pour les RPC) et
//     `order=bucket_id.asc,name.asc` — (bucket_id, name) est UNIQUE dans
//     `storage.objects` : l'ordre est total, l'offset est stable ;
//   · `Prefer: count=exact` → `Content-Range: a-b/total` : le TOTAL termine
//     (on s'arrête quand tout est lu, et on VÉRIFIE que le nombre lu = total) ;
//     s'il est inconnu (`*`), c'est la PAGE VIDE qui termine (un appel de plus,
//     jamais un arrêt prématuré) ;
//   · on avance du nombre de lignes REÇUES (pas de la page demandée : `max-rows`
//     peut être plus petit) ;
//   · NON-PROGRESSION : une page dont la première clé a déjà été vue, une clé
//     en double, ou un nombre de pages absurde → ERREUR nommée, jamais une
//     boucle ni un inventaire silencieusement partiel.
// Rend { lignes, total (ou null), appels }. Testé au-delà du plafond réel
// (`tests/unit/sauvegarde-medias.test.mjs`, PostgREST simulé selon ses règles
// de statut : 200 sans compte, 206 avec compte et plage incomplète).
async function paginerProprietaires(cfg, fetchFn) {
  const lignes = [];
  const vues = new Set();
  let total = null, appels = 0;
  for (let debut = 0; ; ) {
    if (++appels > MAX_PAGES_PROPRIETAIRES) throw new Error(`pagination des propriétaires : plus de ${MAX_PAGES_PROPRIETAIRES} pages — arrêt de sécurité`);
    const r = await fetchFn(`${cfg.url}/rest/v1/rpc/proprietaires_objets_stockage?order=bucket_id.asc,name.asc&limit=${PAGE_PROPRIETAIRES}&offset=${debut}`, {
      method: "POST", headers: entetes(cfg.cle, { "Content-Type": "application/json", Prefer: "count=exact" }), body: "{}",
    });
    if (!r.ok && r.status !== 206) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 160));
    const page = JSON.parse(await r.text());
    if (!Array.isArray(page)) throw new Error("réponse inattendue");
    // `Content-Range: 0-499/1234` ou `*/1234` (page vide) ou `0-499/*` (total inconnu).
    const cr = /\/(\d+|\*)\s*$/.exec(r.headers.get("content-range") || "");
    if (cr && cr[1] !== "*") {
      const t = Number(cr[1]);
      if (total !== null && t !== total) throw new Error(`pagination des propriétaires : le total a changé pendant la lecture (${total} → ${t}) — relancer`);
      total = t;
    }
    if (page.length === 0) break;
    for (const l of page) {
      if (!l || typeof l.bucket_id !== "string" || typeof l.name !== "string") throw new Error("pagination des propriétaires : ligne sans bucket_id/name");
      const k = l.bucket_id + "/" + l.name;
      if (vues.has(k)) throw new Error(`pagination des propriétaires : non-progression (clé déjà vue : ${k} à l'offset ${debut}) — ordre non total ?`);
      vues.add(k);
    }
    lignes.push(...page);
    debut += page.length;
    if (total !== null && debut >= total) break;
  }
  return { lignes, total, appels };
}

async function exporterMedias(cfg, dossier, journal) {
  const base = path.join(dossier, "_storage");
  const seaux = await (await fetch(`${cfg.url}/storage/v1/bucket`, { headers: entetes(cfg.cle) })).json();
  let fichiers = 0, octets = 0, echecs = 0;
  // ⚠️ ASTRA-55 — L'INDEX : nom, taille et empreinte de CHAQUE objet archivé, écrit
  // par la sauvegarde. C'est lui, pas le disque, qui dit ce que l'archive DOIT
  // contenir : le vérificateur et la restauration y confrontent les fichiers
  // (une archive endommagée après coup se voit) ET la cible.
  const index = {};

  for (const seau of seaux) {
    const aVisiter = [""];
    while (aVisiter.length) {
      const prefixe = aVisiter.shift();
      let debut = 0;
      for (;;) {
        const r = await fetch(`${cfg.url}/storage/v1/object/list/${seau.name}`, {
          method: "POST", headers: entetes(cfg.cle, { "Content-Type": "application/json" }),
          body: JSON.stringify({ prefix: prefixe, limit: 100, offset: debut, sortBy: { column: "name", order: "asc" } }),
        });
        if (!r.ok) throw new Error(`storage ${seau.name} : HTTP ${r.status}`);
        const lot = await r.json();
        for (const o of lot) {
          const chemin = prefixe ? `${prefixe}/${o.name}` : o.name;
          // Un « dossier » se reconnaît à l'absence de métadonnées d'objet.
          if (!o.id) { aVisiter.push(chemin); continue; }
          const g = await fetch(`${cfg.url}/storage/v1/object/${seau.name}/${encodeURI(chemin)}`, { headers: entetes(cfg.cle) });
          if (!g.ok) { echecs++; journal.push({ seau: seau.name, chemin, http: g.status }); continue; }
          const buf = Buffer.from(await g.arrayBuffer());
          const dest = path.join(base, seau.name, chemin);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, buf);
          fichiers++; octets += buf.length;
          const entree = { taille: buf.length, md5: crypto.createHash("md5").update(buf).digest("hex") };
          // Une pièce jointe WebM ou MP4 ne distingue pas toujours le son de la vidéo.
          // N'archiver que le type, sans paramètres ni autres métadonnées Storage.
          const type = o.metadata?.mimetype;
          if (typeof type === "string" && type.length <= 255) {
            const mime = type.split(";", 1)[0].trim().toLowerCase();
            if (/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime) && mime !== "application/octet-stream") entree.mime_type = mime;
          }
          index[seau.name + "/" + chemin] = entree;
        }
        if (lot.length < 100) break;
        debut += 100;
      }
    }
  }
  // ⚠️ ASTRA-26 — LE PROPRIÉTAIRE VOYAGE AVEC LE FICHIER, ou la reprise rend des
  // objets ORPHELINS. `storage.objects.owner` est posé par la plateforme à
  // l'upload, depuis le JWT de l'appelant : ni le chemin ni les octets ne le
  // portent, et l'API de liste ne le rend pas. Sans lui :
  //   · `objets_stockage_du_compte(uid)` — l'autorité de purge de
  //     `delete-account` depuis ASTRA-11 — ne retrouve plus les PIÈCES JOINTES,
  //     rangées par CONVERSATION (`attachments/<conv>/…`), qu'aucun chemin ne
  //     rattache à un compte. Le filet `content/<dossier>/<uid>/` ne les couvre
  //     pas : il est indexé par uid, elles ne le sont pas ;
  //   · les policies d'écriture de `storage.objects` comparent `owner` à
  //     `auth.uid()` : l'objet n'est plus modifiable ni supprimable par la
  //     personne qui l'a déposé.
  // ⚠️ ON NE DÉDUIT JAMAIS LE PROPRIÉTAIRE D'UNE URL NI D'UN TEXTE DE MESSAGE
  // (c'est très exactement la faute d'ASTRA-12) : on le lit à sa SOURCE, par une
  // fonction `service_role` (`proprietaires_objets_stockage`, migration du 15/09).
  // ⚠️ Fonction absente (migration non appliquée) : l'archive le DIT et se
  // déclare PARTIELLE sur ce point — elle ne se tait pas, et elle n'échoue pas
  // non plus : une sauvegarde sans les propriétaires vaut mieux que pas de
  // sauvegarde, à condition que la reprise sache qu'elle ne pourra pas les rendre.
  // ⚠️ ASTRA-45 (cinquième contre-revue, 15/09) — UN SEUL APPEL N'EST PAS UN
  // INVENTAIRE. PostgREST plafonne toute réponse à `max-rows` (1 000 par défaut
  // sur Supabase, valeur de production NON MESURÉE ici) : au-delà, la RPC rendait
  // une liste tronquée SANS erreur, et le 1 001ᵉ objet restait sans propriétaire
  // — la reprise se disait « prouvée » avec un orphelin. On PAGINE (`Range`,
  // jusqu'à une page courte, quel que soit le plafond), puis on RAPPROCHE chaque
  // objet archivé de l'inventaire : trois états distincts — propriétaire
  // explicite, propriétaire NUL en base, objet NON RELEVÉ — et un quatrième,
  // inventaire INDISPONIBLE. Le manifeste porte cette distinction.
  const proprietaires = {};
  let proprietairesLus = null;
  try {
    const pages = await paginerProprietaires(cfg, fetch);
    for (const l of pages.lignes) proprietaires[l.bucket_id + "/" + l.name] = { owner: l.owner || null, owner_id: l.owner_id || null };
    proprietairesLus = pages.lignes.length;
    if (pages.total !== null && pages.total !== proprietairesLus) throw new Error(`pagination des propriétaires : ${proprietairesLus} ligne(s) lue(s), ${pages.total} annoncée(s) par Content-Range`);
    const sans = Object.values(proprietaires).filter((p) => !p.owner && !p.owner_id).length;
    console.log(`  propriétaires Storage : ${proprietairesLus} objet(s) lu(s)${sans ? `, dont ${sans} SANS propriétaire (déposés par service_role ou avant le suivi)` : ""}.`);
  } catch (e) {
    proprietairesLus = null;
    journal.push({ etape: "proprietaires", motif: String(e.message || e).slice(0, 200) });
    console.log(`  ⚠ propriétaires Storage NON archivés (${String(e.message || e).slice(0, 120)}) — appliquer migration_proprietaires_objets_stockage_2026-09-15.sql. L'archive sera PARTIELLE sur ce point.`);
  }
  const couverture = RV.couvertureProprietaires(Object.keys(index), proprietairesLus === null ? null : proprietaires);
  if (!couverture.indisponible && couverture.nonReleves.length) {
    console.log(`  ⚠ propriétaires Storage : ${couverture.nonReleves.length} objet(s) archivé(s) NON RELEVÉ(S) par l'inventaire (ex. ${couverture.nonReleves[0]}) — l'archive est PARTIELLE sur ce point.`);
  }
  return { fichiers, octets, echecs, proprietaires, proprietairesLus, index, couverture };
}

async function sauvegarder(dossier, avecTelemetrie, avecComptes, avecMedias) {
  const cfg = env();
  const lirePrive = PR.lecteur(cfg);
  // Avant le premier export de données : la cible et la lecture sans filtre
  // RLS doivent être prouvées, même lorsque les schémas sont encore absents.
  await PR.inventaire(lirePrive);
  fs.mkdirSync(dossier, { recursive: true });
  const toutes = await tables(cfg);
  const vues = toutes.filter((t) => t.vue).map((t) => t.nom);
  const retenues = toutes.filter((t) => !t.vue && (avecTelemetrie || !OBSERVABILITE.has(t.nom)));

  console.log(`Relations exposées : ${toutes.length} — tables sauvegardées : ${retenues.length}`);
  if (vues.length) console.log(`  vues écartées (dérivées) : ${vues.join(", ")}`);
  if (!avecTelemetrie) console.log(`  observabilité écartée (regénérable) : ${toutes.filter((t) => !t.vue && OBSERVABILITE.has(t.nom)).map((t) => t.nom).join(", ") || "aucune"}`);

  const manifeste = {
    genere_le: new Date().toISOString(), projet: cfg.url,
    vues_ecartees: vues, observabilite_incluse: !!avecTelemetrie,
    tables: {}, ecarts: [],
  };
  for (const { nom: t, tri } of retenues) {
    const attendu = await compter(cfg, t);
    const fichier = path.join(dossier, `${t}.ndjson`);
    const flux = fs.createWriteStream(fichier);
    const ecrit = await exporter(cfg, t, tri, flux);
    await new Promise((res) => flux.end(res));

    manifeste.tables[t] = { attendu, exporte: ecrit, tri, octets: fs.statSync(fichier).size };
    // Un export incomplet DOIT se voir. Sans ce contrôle, une pagination ratée
    // produirait une archive plausible et amputée — le pire cas.
    if (attendu !== null && attendu !== ecrit) manifeste.ecarts.push({ table: t, attendu, exporte: ecrit });
    console.log(`  ${t.padEnd(26)} ${String(ecrit).padStart(6)} lignes` +
      (attendu !== null && attendu !== ecrit ? `  ⚠ serveur en annonce ${attendu}` : ""));
  }

  manifeste.schemas_prives = await PR.exporter({ ...cfg, dossier, lire: lirePrive });

  if (avecMedias) {
    const journal = [];
    const m = await exporterMedias(cfg, dossier, journal);
    // ASTRA-55 : l'index des médias, et son empreinte dans le manifeste.
    const texteIndex = JSON.stringify({ format: RV.FORMAT_INDEX, genere_le: manifeste.genere_le, total: Object.keys(m.index).length, objets: m.index }, null, 1);
    fs.writeFileSync(path.join(dossier, "_storage_index.json"), texteIndex);
    manifeste.medias = { fichiers: m.fichiers, octets: m.octets, echecs: m.echecs, detail_echecs: journal,
      index_sha256: crypto.createHash("sha256").update(texteIndex, "utf8").digest("hex"),
      // ASTRA-26 : `null` veut dire « non archivés », `0` veut dire « aucun
      // objet ». Les confondre ferait passer une archive muette pour complète.
      proprietaires_lus: m.proprietairesLus,
      // ASTRA-45 : la couverture, objet par objet — `inventaire` vaut
      // `indisponible` (RPC absente ou en panne), `incomplet` (des objets
      // archivés que l'inventaire ne relève pas) ou `complet`.
      proprietaires_inventaire: m.couverture.indisponible ? "indisponible" : (m.couverture.nonReleves.length ? "incomplet" : "complet"),
      proprietaires_explicites: m.couverture.explicites, proprietaires_nuls: m.couverture.nuls,
      proprietaires_non_releves: m.couverture.nonReleves.length, proprietaires_non_releves_noms: m.couverture.nonReleves.slice(0, 50) };
    if (m.proprietairesLus !== null) {
      // ASTRA-48 : un fichier VERSIONNÉ, avec son total, et son empreinte dans le
      // manifeste — pour qu'un fichier tronqué ou étranger soit refusé, jamais lu
      // comme « vide ».
      const texteProp = JSON.stringify({ format: RV.FORMAT_PROPRIETAIRES, genere_le: manifeste.genere_le, total: Object.keys(m.proprietaires).length, objets: m.proprietaires }, null, 1);
      fs.writeFileSync(path.join(dossier, "_storage_proprietaires.json"), texteProp);
      manifeste.medias.proprietaires_sha256 = crypto.createHash("sha256").update(texteProp, "utf8").digest("hex");
    }
    if (manifeste.medias.proprietaires_inventaire !== "complet") manifeste.ecarts.push({ table: "_storage_proprietaires", motif: "inventaire des propriétaires " + manifeste.medias.proprietaires_inventaire });
    console.log(`  ${"_storage".padEnd(26)} ${String(m.fichiers).padStart(6)} fichiers, ${(m.octets / 1048576).toFixed(1)} Mo` +
      (m.echecs ? `  ⚠ ${m.echecs} échec(s)` : ""));
    if (m.echecs) manifeste.ecarts.push({ table: "_storage", attendu: m.fichiers + m.echecs, exporte: m.fichiers });
  } else {
    manifeste.medias = null;
    console.log("\n⚠ Médias NON sauvegardés (Storage). En volume, c'est l'essentiel");
    console.log("  du contenu utilisateur. Ajouter --avec-medias.");
  }

  if (avecComptes) {
    const c = await exporterComptes(cfg, dossier);
    manifeste.comptes = c.comptes;
    console.log(`  ${"_auth_users".padEnd(26)} ${String(c.comptes).padStart(6)} comptes  (DONNÉES PERSONNELLES)`);
  } else {
    manifeste.comptes = null;
    console.log("\n⚠ Comptes NON sauvegardés (auth.users). Sans eux, les lignes exportées");
    console.log("  n'ont plus d'auteur identifiable. Ajouter --avec-comptes.");
  }

  // ⚠️ ASTRA-32 : l'empreinte du DDL entre au manifeste quand `schema.sql` est
  // déjà là (le workflow l'écrit avant l'appel). Sans elle, on ne peut pas dire
  // si le DDL trouvé est celui de CETTE archive.
  try {
    const sch = path.join(dossier, "schema.sql");
    if (fs.existsSync(sch)) manifeste.schema_sha256 = crypto.createHash("sha256").update(fs.readFileSync(sch, "utf8").replace(/\r\n/g, "\n"), "utf8").digest("hex");
  } catch (e) { manifeste.ecarts.push({ table: "_schema", motif: "empreinte du DDL non calculée : " + e.message }); }
  fs.writeFileSync(path.join(dossier, "manifeste.json"), JSON.stringify(manifeste, null, 1));
  const lignes = Object.values(manifeste.tables).reduce((s, x) => s + x.exporte, 0);
  const octets = Object.values(manifeste.tables).reduce((s, x) => s + x.octets, 0);
  console.log(`\nArchive : ${dossier}\n${lignes} lignes, ${(octets / 1048576).toFixed(2)} Mo`);
  if (manifeste.ecarts.length) {
    console.error(`\nÉCHEC : ${manifeste.ecarts.length} table(s) incomplète(s). Archive NON fiable.`);
    process.exit(1);
  }
  console.log("Toutes les tables concordent avec le décompte serveur.");
}

/** Relit une archive et confronte son contenu à son manifeste. */
function verifier(dossier) {
  const man = JSON.parse(fs.readFileSync(path.join(dossier, "manifeste.json"), "utf8"));
  const prives = PR.valider(dossier, man.schemas_prives);
  let pb = prives.erreurs.length;
  for (const erreur of prives.erreurs) console.error("  ✗ " + erreur);
  for (const note of prives.notes) console.log("  ℹ " + note);
  if (man.schemas_prives && man.projet !== `https://${man.schemas_prives.projet}.supabase.co`) {
    console.error("  ✗ Les projets public et privé du manifeste divergent"); pb++;
  }
  if ((man.schemas_prives?.schemas?.rencontres_prive?.present || man.schemas_prives?.schemas?.passio_realtime_budget?.present)
    && !/^[0-9a-f]{64}$/.test(man.schema_sha256 || "")) {
    console.error("  ✗ Empreinte DDL requise pour les schémas privés"); pb++;
  }
  // ASTRA-45 : « complète » exige un inventaire des propriétaires qui couvre chaque objet.
  let proprietairesComplets = true;
  for (const [t, info] of Object.entries(man.tables)) {
    const f = path.join(dossier, `${t}.ndjson`);
    if (!fs.existsSync(f)) { console.error(`  ${t} : fichier absent`); pb++; continue; }
    const contenu = fs.readFileSync(f, "utf8");
    const lignes = contenu ? contenu.trimEnd().split("\n") : [];
    // ⚠️ UN FICHIER VIDE SE COMPTE (ASTRA-07, 2026-09-14). `if (contenu && …)`
    // sautait la comparaison quand le fichier était VIDE — précisément le cas
    // où le manifeste annonce des lignes qui ne sont pas là. Zéro ligne se
    // compare comme n'importe quel nombre.
    if (lignes.length !== info.exporte) { console.error(`  ${t} : ${lignes.length} lignes, manifeste ${info.exporte}`); pb++; continue; }
    for (const l of lignes) { try { JSON.parse(l); } catch { console.error(`  ${t} : ligne JSON illisible`); pb++; break; } }
  }
  if (man.medias == null) console.log("  ⚠ archive SANS les médias (Storage).");
  else {
    // Recompter les fichiers sur le disque : le manifeste dit ce que le script
    // croit avoir écrit, l'arborescence dit ce qui est réellement là.
    const base = path.join(dossier, "_storage");
    const compter = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true })
      .reduce((s, e) => s + (e.isDirectory() ? compter(path.join(d, e.name)) : 1), 0) : 0;
    const n = compter(base);
    if (n !== man.medias.fichiers) { console.error(`  _storage : ${n} fichiers sur disque, manifeste ${man.medias.fichiers}`); pb++; }
    // ⚠️ ASTRA-55 : chaque fichier est confronté à l'INDEX (taille, md5) — une
    // archive endommagée après sa vérification se voit à la relecture suivante.
    const fIndex = path.join(dossier, "_storage_index.json");
    const texteIndex = fs.existsSync(fIndex) ? fs.readFileSync(fIndex, "utf8") : null;
    const idx = RV.lireIndexMedias(texteIndex, man.medias.index_sha256 || null, texteIndex === null ? null : crypto.createHash("sha256").update(texteIndex, "utf8").digest("hex"));
    if (idx.erreur) {
      if (texteIndex === null && !man.medias.index_sha256) console.log("  ℹ _storage_index.json absent (archive d'avant l'index) : l'intégrité des médias n'est PAS vérifiable — la reprise ne pourra pas se dire prouvée sur les médias.");
      else { console.error("  ✗ _storage_index.json : " + idx.erreur); pb++; }
    } else {
      const disque = [];
      const lister = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); const r = rel ? rel + "/" + e.name : e.name; if (e.isDirectory()) lister(p, r); else { const b = fs.readFileSync(p); disque.push({ name: r, taille: b.length, md5: crypto.createHash("md5").update(b).digest("hex") }); } } };
      if (fs.existsSync(base)) lister(base, "");
      const integ = RV.integriteArchiveMedias(idx.objets, disque);
      if (!integ.ok) { console.error(`  ✗ _storage : archive ENDOMMAGÉE — ${integ.manquants.length} fichier(s) de l'index absent(s), ${integ.divergents.length} modifié(s), ${integ.enTrop.length} hors index` + (integ.manquants[0] ? ` (ex. ${integ.manquants[0]})` : "")); pb++; }
      else console.log(`  _storage : ${disque.length} fichier(s), tous conformes à l'index (taille et empreinte).`);
    }
    // ⚠️ ASTRA-45 / ASTRA-48 : l'inventaire des propriétaires est lu STRICTEMENT et
    // rapproché de chaque objet ; `proprietaires_lus: null` sans fichier n'est
    // pas « rien à rendre », c'est une archive PARTIELLE — jamais « COMPLÈTE ».
    const fProp = path.join(dossier, "_storage_proprietaires.json");
    const texteProp = fs.existsSync(fProp) ? fs.readFileSync(fProp, "utf8") : null;
    if (texteProp === null) {
      if (man.medias.proprietaires_lus == null) console.log("  ⚠ propriétaires Storage NON archivés (inventaire indisponible à la sauvegarde) : archive PARTIELLE sur ce point.");
      else { console.error("  ✗ _storage_proprietaires.json absent alors que le manifeste annonce " + man.medias.proprietaires_lus + " propriétaire(s) lu(s)"); pb++; }
      proprietairesComplets = false;
    } else {
      const inv = RV.lireInventaireProprietaires(texteProp, man.medias.proprietaires_sha256 || null, crypto.createHash("sha256").update(texteProp, "utf8").digest("hex"));
      if (inv.erreur) { console.error("  ✗ _storage_proprietaires.json : " + inv.erreur + " — état INDÉTERMINÉ"); pb++; proprietairesComplets = false; }
      else {
        const cles = idx.erreur ? null : Object.keys(idx.objets);
        if (cles) {
          const c = RV.couvertureProprietaires(cles, inv.objets);
          if (!c.ok) { console.error(`  ✗ propriétaires Storage : ${c.nonReleves.length} objet(s) archivé(s) NON RELEVÉ(S) (ex. ${c.nonReleves[0]}) — inventaire incomplet`); pb++; proprietairesComplets = false; }
          else console.log(`  propriétaires Storage : ${c.explicites} explicite(s), ${c.nuls} nul(s) en base, 0 non relevé${inv.version === 0 ? " (inventaire v0, sans empreinte)" : ""}.`);
        } else { console.log("  ℹ propriétaires Storage : inventaire lisible, couverture non vérifiable sans index"); proprietairesComplets = false; }
      }
    }
  }
  // ⚠️ LE SCHÉMA VOYAGE AVEC LES DONNÉES (NET-07 / TCI-15, 2026-09-15). Une
  // archive de lignes sans le DDL qui les accueille n'est pas une capacité de
  // reprise : `restaurer-donnees.js --schema` en a besoin, et le DDL de la
  // production change (quatre migrations le 15/09). `schema.sql` est écrit
  // par le workflow (`schema-executable.js`, API de gestion) ; ici on exige
  // qu'il soit là ET qu'il soit un DDL (des `create table`, des policies),
  // pas un fichier vide ou une page d'erreur.
  // ⚠️ ASTRA-32 (contre-revue du 15/09) — « COMPLÈTE » ET « PARTIELLE » SONT DEUX
  // ÉTATS, ET L'ANCIEN VÉRIFICATEUR NE CONNAISSAIT QUE « CONFORME ». Une archive
  // sans `schema.sql` ne produisait qu'un ⚠ sans incrémenter `pb` : elle sortait
  // « Archive relue … conforme au manifeste », code 0 — alors qu'elle ne permet
  // PAS de repartir d'une base vide, ce que le registre annonçait pourtant.
  // Désormais : l'absence de DDL est une ANOMALIE, sauf `--partielle` (accepter
  // sciemment). Et le DDL est comparé à l'EMPREINTE que la sauvegarde a écrite
  // dans le manifeste : un DDL présent mais qui n'est pas celui de CETTE archive
  // (tronqué, remplacé, copié d'ailleurs) est pire qu'un DDL absent.
  const schema = path.join(dossier, "schema.sql");
  const schemaPresent = fs.existsSync(schema);
  const ddl = schemaPresent ? fs.readFileSync(schema, "utf8") : null;
  const n = RV.natureArchive({
    schemaPresent, schemaDdl: ddl,
    schemaEmpreinte: schemaPresent ? crypto.createHash("sha256").update(ddl.replace(/\r\n/g, "\n"), "utf8").digest("hex") : null,
    empreinteAttendue: man.schema_sha256 || null,
    comptesExportes: man.comptes != null,
    mediasExportes: man.medias != null,
    proprietairesComplets: man.medias == null ? true : proprietairesComplets,
  });
  const partielleAcceptee = process.argv.includes("--partielle");
  for (const note of n.notes) console.log("  ℹ " + note);
  for (const a of n.anomalies) {
    if (partielleAcceptee && /SANS schema\.sql/.test(a)) { console.log("  ⚠ " + a.replace(/ Passer --partielle.*$/, "") + " — ACCEPTÉE par --partielle."); continue; }
    console.error("  ✗ " + a); pb++;
  }
  if (n.ddlValide) console.log(`  schema.sql : DDL de PASSIO${man.schema_sha256 ? ", empreinte conforme au manifeste" : " (manifeste sans empreinte : archive d'avant ce contrôle)"}.`);
  if (man.comptes != null) {
    const f = path.join(dossier, "_auth_users.ndjson");
    const lignes = fs.existsSync(f) ? fs.readFileSync(f, "utf8").trimEnd().split("\n").filter(Boolean) : null;
    if (!lignes || lignes.length !== man.comptes) { console.error(`  _auth_users : ${lignes ? lignes.length : -1} lignes, manifeste ${man.comptes}`); pb++; }
    else {
      // ⚠️ ASTRA-30 : une archive doit porter de quoi RESTITUER une suspension.
      // On ne l'exige pas (les archives d'avant n'ont pas le champ) — on le DIT,
      // parce qu'une reprise silencieuse qui libère un compte exclu est le pire
      // des deux mondes.
      const suspendus = lignes.map((l) => { try { return JSON.parse(l); } catch (e) { return {}; } })
        .filter((u) => RV.etatSuspension(u).suspendu);
      if (suspendus.length) console.log(`  _auth_users : ${suspendus.length} compte(s) SUSPENDU(S) — la reprise doit les restituer suspendus (ASTRA-30).`);
    }
  }
  console.log(`\nNature : archive ${n.nature.toUpperCase()}${n.complete ? "" : " — elle ne suffit pas à repartir d'une base vide"}${prives.historique ? " — périmètre historique, privé non attesté" : ""}.`);
  console.log(pb ? `\n${pb} anomalie(s).` : `\nArchive relue : ${Object.keys(man.tables).length} tables${man.comptes != null ? ` + ${man.comptes} comptes` : ""}, toutes lisibles et conformes au manifeste.`);
  process.exit(pb ? 1 : 0);
}

// Les internes, pour les tests d'intégration (tests/unit/sauvegarde-medias.test.mjs,
// et `exporter` pour tests/unit/restaurer-donnees.test.mjs) :
// seul `fetch` y est doublé.
module.exports = { _internes: { exporter, exporterMedias, paginerProprietaires, PAGE_PROPRIETAIRES, MAX_PAGES_PROPRIETAIRES } };

const args = process.argv.slice(2);
const iv = args.indexOf("--verifier");
if (require.main !== module) { /* chargé par un test : ne rien lancer */ }
else if (iv !== -1) verifier(args[iv + 1]);
else {
  const is = args.indexOf("--sortie");
  const dossier = is !== -1 ? args[is + 1]
    : path.join(__dirname, "..", ".passio", "sauvegardes", new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-"));
  const tout = args.includes("--complete");
  sauvegarder(dossier, args.includes("--avec-telemetrie"),
    tout || args.includes("--avec-comptes"), tout || args.includes("--avec-medias"))
    .catch((e) => { console.error("ÉCHEC :", e.message); process.exit(1); });
}
