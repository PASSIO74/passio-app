// ═══════════════════════════════════════════════════════════════════════════
// LES PHASES DE RESTAURATION, AUX VRAIS POINTS D'APPEL (cinquième contre-revue
// Astra, 15/09/2026 — ASTRA-45 / 46 / 47 / 48 / 55, et la mutation « ban non
// transmis » qu'aucune suite ne voyait).
//
// Ce qu'on exerce : les VRAIES fonctions `comptes`, `medias`, `verdict` et
// `integriteArchive` de scripts/restaurer-donnees.js, avec une VRAIE archive
// sur disque. Ce qu'on double : `fetch` — GoTrue (admin/users), le Storage
// (bucket, object) et l'API de gestion (`/database/query`, routée par le TEXTE
// de la requête SQL). Le faux tient un état (comptes, seaux, objets, limites)
// et rend ce que ces API rendent ; il ne refait aucun verdict.
// ═══════════════════════════════════════════════════════════════════════════
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
const require = createRequire(import.meta.url);
const R = require("../../scripts/restaurer-donnees.js");
const { comptes, medias, verdict, integriteArchive } = R._phases;

const REF = "abcdefghijabcdefghij";
const URL_CIBLE = `https://${REF}.supabase.co`;
const md5 = (b) => createHash("md5").update(b).digest("hex");
const sha = (t) => createHash("sha256").update(t, "utf8").digest("hex");
const heures = (n) => new Date(Date.now() + n * 3600000).toISOString();

/** Une archive réelle sur disque : médias + index + inventaire + comptes, manifeste cohérent. */
function archive({ fichiers = { "content/photos/u/a.jpg": "AAA" }, types = {}, inventaire, inventaireTexte, index = true, comptes = [], sansFichierSurDisque = [] } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "passio-reprise-"));
  const idx = {};
  for (const [k, contenu] of Object.entries(fichiers)) {
    idx[k] = { taille: Buffer.byteLength(contenu), md5: md5(contenu) };
    if (Object.hasOwn(types, k)) idx[k].mime_type = types[k];
    if (!sansFichierSurDisque.includes(k)) { const p = path.join(d, "_storage", ...k.split("/")); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, contenu); }
  }
  const man = { genere_le: "2026-09-15T10:00:00Z", projet: "https://zzzzzzzzzzzzzzzzzzzz.supabase.co", tables: {}, ecarts: [], comptes: comptes.length, medias: { fichiers: Object.keys(fichiers).length, octets: 0, echecs: 0, proprietaires_lus: 0 } };
  if (index) { const t = JSON.stringify({ format: "passio-index-medias/1", total: Object.keys(idx).length, objets: idx }); fs.writeFileSync(path.join(d, "_storage_index.json"), t); man.medias.index_sha256 = sha(t); }
  const inv = inventaire === undefined ? Object.fromEntries(Object.keys(fichiers).map((k) => [k, { owner: "11111111-1111-4111-8111-111111111111", owner_id: "11111111-1111-4111-8111-111111111111" }])) : inventaire;
  if (inventaireTexte !== undefined) fs.writeFileSync(path.join(d, "_storage_proprietaires.json"), inventaireTexte);
  else if (inv !== null) { const t = JSON.stringify({ format: "passio-proprietaires/1", total: Object.keys(inv).length, objets: inv }); fs.writeFileSync(path.join(d, "_storage_proprietaires.json"), t); man.medias.proprietaires_sha256 = sha(t); man.medias.proprietaires_lus = Object.keys(inv).length; }
  fs.writeFileSync(path.join(d, "_auth_users.ndjson"), comptes.map((u) => JSON.stringify(u)).join("\n") + (comptes.length ? "\n" : ""));
  fs.writeFileSync(path.join(d, "manifeste.json"), JSON.stringify(man));
  return { dossier: d, man };
}

/** Le faux monde : GoTrue, Storage, API de gestion. */
function monde(opts = {}) {
  const etat = {
    users: new Map(Object.entries(opts.users || {})),          // id → { id, email, banned_until }
    buckets: new Map([["content", { id: "content", file_size_limit: 26000000 }]]),
    objets: new Map(Object.entries(opts.objets || {})),        // "seau/chemin" → { taille, etag, owner, owner_id }
    journal: [],
    refusUpload: new Set(opts.refusUpload || []),
    refusLimite: !!opts.refusLimite,
    refusPutBan: !!opts.refusPutBan,
    // Action 05 : la réponse d'une suspension de plafond se perd APRÈS son
    // application ; une remise répond 200 sans toucher la ligne.
    perteSuspension: !!opts.perteSuspension,
    remiseSansEffet: !!opts.remiseSansEffet,
    sql: [],                                                   // toutes les requêtes SQL, dans l'ordre
    envois: [],                                                // { cle, limites } relevés à chaque dépôt
  };
  const limitesActuelles = () => Object.fromEntries([...etat.buckets.values()].map((b) => [b.id, b.file_size_limit ?? null]));
  const json = (corps, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
  const texte = (t, status = 200) => new Response(t, { status });
  etat.fetch = async (url, init = {}) => {
    const u = String(url); const m = (init.method || "GET").toUpperCase();
    etat.journal.push(m + " " + u.replace(URL_CIBLE, "").replace("https://api.supabase.com/v1/projects/" + REF, "<gestion>"));
    // ── GoTrue ──
    if (u.startsWith(URL_CIBLE + "/auth/v1/admin/users")) {
      const reste = u.slice((URL_CIBLE + "/auth/v1/admin/users").length);
      if (m === "GET" && reste.startsWith("?")) { const page = Number(/page=(\d+)/.exec(reste)[1]); const pp = Number(/per_page=(\d+)/.exec(reste)[1]); const tous = [...etat.users.values()]; return json({ users: tous.slice((page - 1) * pp, page * pp) }); }
      if (m === "POST" && reste === "") {
        const b = JSON.parse(init.body);
        if (etat.users.has(b.id)) return texte("A user with this email address has already been registered", 422);
        const user = { id: b.id, email: b.email, banned_until: null };
        if (b.ban_duration && b.ban_duration !== "none") user.banned_until = heures(Number(String(b.ban_duration).replace("h", "")));
        etat.users.set(b.id, user); return json(user);
      }
      const id = reste.slice(1);
      if (m === "GET") return etat.users.has(id) ? json(etat.users.get(id)) : json({ message: "not found" }, 404);
      if (m === "PUT") { if (etat.refusPutBan) return json({ message: "refus" }, 500); const b = JSON.parse(init.body); const user = etat.users.get(id); if (b.ban_duration) user.banned_until = b.ban_duration === "none" ? null : heures(Number(String(b.ban_duration).replace("h", ""))); return json(user); }
    }
    // ── Storage ──
    if (u === URL_CIBLE + "/storage/v1/bucket") {
      if (m === "GET") return json([...etat.buckets.values()].map((b) => ({ name: b.id, ...b })));
      if (m === "POST") { const b = JSON.parse(init.body); etat.buckets.set(b.id, { id: b.id, public: b.public, file_size_limit: null }); return json({ name: b.id }); }
    }
    if (u.startsWith(URL_CIBLE + "/storage/v1/object/") && m === "POST") {
      const cle = decodeURIComponent(u.slice((URL_CIBLE + "/storage/v1/object/").length));
      const liste = etat.buckets.get(cle.split("/")[0])?.allowed_mime_types;
      if (liste && !liste.includes(new Headers(init.headers).get("Content-Type"))) return texte("format interdit", 415);
      etat.envois.push({ cle, limites: limitesActuelles() });
      if (etat.refusUpload.has(cle)) return texte("Payload too large", 413);
      const buf = Buffer.from(init.body);
      const plafond = etat.buckets.get(cle.split("/")[0])?.file_size_limit;
      if (plafond != null && buf.length > plafond) return texte("Payload too large", 413);
      etat.objets.set(cle, { buf, mime: new Headers(init.headers).get("Content-Type"), taille: buf.length, etag: md5(buf), owner: null, owner_id: null }); return json({ Key: cle });
    }
    // ── API de gestion : routée par le SQL ──
    if (u.startsWith("https://api.supabase.com/v1/projects/" + REF)) {
      const chemin = u.slice(("https://api.supabase.com/v1/projects/" + REF).length);
      if (chemin === "") return json({ status: "ACTIVE_HEALTHY", name: "jetable" });
      if (chemin === "/database/query") {
        const q = JSON.parse(init.body).query.trim();
        etat.sql.push(q);
        if (q.includes("as rencontres") && q.includes("as budget")) {
          const P = require("../../scripts/lib/reprise-schemas-prives.js");
          return json([{ lecture_seule: true, rencontres: !!opts.prives, budget: false,
            tables: opts.prives ? Object.entries(P.TABLES).map(([nom, pk]) => ({ schema: P.SCHEMA, nom, pk, lisible: true, genre: "r" })) : [] }]);
        }
        if (/^select id, file_size_limit from storage\.buckets/.test(q)) return json([...etat.buckets.values()]);
        // Ancien SQL GLOBAL (gardé pour démontrer la régression sur l'ancien script).
        if (/^update storage\.buckets set file_size_limit = null$/.test(q)) {
          for (const b of etat.buckets.values()) b.file_size_limit = null;
          if (etat.perteSuspension) throw new TypeError("fetch failed");
          return json([]);
        }
        // Contrat conditionnel, un seau à la fois :
        //   suspension « … = null where id = $r$x$r$ and file_size_limit = N returning id » → [{ id }]
        //   remise     « … = N where id = $r$x$r$ and file_size_limit is null »             → []
        const cond = /^update storage\.buckets set file_size_limit = (null|\d+) where id = \$\w*\$([\w-]+)\$\w*\$ and file_size_limit (is null|= (\d+))( returning id)?$/.exec(q);
        if (cond) {
          const suspension = cond[1] === "null";
          if (etat.refusLimite && !suspension) return texte("permission denied", 500);
          const b = etat.buckets.get(cond[2]);
          const correspond = !!b && (cond[3] === "is null" ? (b.file_size_limit ?? null) === null : b.file_size_limit === Number(cond[4]));
          const sansEffet = !suspension && (etat.remiseSansEffet || etat.remiseRetardee);
          if (!suspension) etat.remiseRetardee = false;
          if (correspond && !sansEffet) b.file_size_limit = suspension ? null : Number(cond[1]);
          if (suspension && etat.perteSuspension) throw new TypeError("fetch failed");
          return json(cond[5] && correspond ? [{ id: b.id }] : []);
        }
        if (/^update storage\.buckets set file_size_limit = /.test(q)) {
          if (etat.refusLimite) return texte("permission denied", 500);
          const mm = /file_size_limit = (\S+) where id = \$\w+\$([\w-]+)\$/.exec(q);
          if (!(etat.remiseSansEffet && mm[1] !== "null")) etat.buckets.get(mm[2]).file_size_limit = mm[1] === "null" ? null : Number(mm[1]);
          return json([]);
        }
        if (/^update storage\.objects o set owner = /.test(q)) {
          const owner = /set owner = \$\w+\$([^$]*)\$\w+\$::uuid/.exec(q); const ownerId = /owner_id = \$\w+\$([^$]*)\$\w+\$/.exec(q);
          for (const p of q.matchAll(/\(\$\w+\$([^$]+)\$\w+\$, \$\w+\$([^$]+)\$\w+\$\)/g)) { const o = etat.objets.get(p[1] + "/" + p[2]); if (o) { o.owner = owner ? owner[1] : null; o.owner_id = ownerId ? ownerId[1] : null; } }
          return json([]);
        }
        if (/as name, metadata->>'size' as taille/.test(q)) return json([...etat.objets].map(([name, o]) => ({ name, taille: String(o.taille), etag: o.etag })));
        if (/as cle, owner::text as owner, owner_id from storage\.objects/.test(q)) return json([...etat.objets].map(([cle, o]) => ({ cle, owner: o.owner, owner_id: o.owner_id })));
        if (/^select table_name from information_schema\.tables/.test(q)) return json([]);
        throw new Error("SQL non routé par le faux : " + q.slice(0, 80));
      }
    }
    throw new Error("URL non routée par le faux : " + m + " " + u);
  };
  return etat;
}

function contexte(a) { return { dossierTemoin: a.dossier, jeton: "sbp_x", ref: REF, url: URL_CIBLE, cle: "service", archive: a.dossier, man: a.man, nom: "jetable" }; }

test("cycle synthétique : sauvegarde, reprise, lecture privée et détection d'une altération à taille égale", async (t) => {
  const { createPrivateMediaHandler } = await import("../../supabase/functions/_shared/medias-proteges.js");
  const { createSupabaseMediaDependencies } = await import("../../supabase/functions/_shared/medias-proteges-supabase.js");
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "passio-cycle-"));
  t.after(() => fs.rmSync(dossier, { recursive: true, force: true }));
  const ref = "z".repeat(20);
  const env = { SUPABASE_ACCESS_TOKEN: "sbp_factice", SUPABASE_PROJECT_REF: ref,
    SUPABASE_URL: "https://" + ref + ".supabase.co", SUPABASE_SERVICE_ROLE_KEY: "synthetique" };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const sauvegarder = (...args) => {
    const r = spawnSync(process.execPath, ["--require", require.resolve("./lib/sauvegarde-cycle-transport.cjs"),
      require.resolve("../../scripts/sauvegarde-donnees.js"), ...args],
      { env, windowsHide: true, encoding: "utf8", timeout: 15000 });
    assert.ifError(r.error);
    assert.equal(r.status, 0, r.stderr + r.stdout);
  };
  // Le workflow utilise cet index pour distinguer les jours avec fichiers.
  const sansFichiers = path.join(dossier, "quotidienne");
  sauvegarder("--sortie", sansFichiers, "--avec-comptes");
  assert.equal(fs.existsSync(path.join(sansFichiers, "_storage_index.json")), false);
  sauvegarder("--sortie", dossier, "--avec-comptes", "--avec-medias");
  assert.equal(fs.existsSync(path.join(dossier, "_storage_index.json")), true);
  // La cible du banc a déjà les tables. Le DDL est exercé séparément sur PostgreSQL.
  sauvegarder("--verifier", dossier, "--partielle");
  const man = JSON.parse(fs.readFileSync(path.join(dossier, "manifeste.json")));
  const ctx = contexte({ dossier, man }), m = monde(), repondre = m.fetch;
  const cible = "44444444-4444-4444-8444-444444444444";
  const tables = Object.keys(man.tables), lignes = {};
  const [cle] = Object.keys(R._phases.lireIndex(ctx).objets);
  const original = fs.readFileSync(path.join(dossier, "_storage", cle));
  assert.equal(man.medias.fichiers, 1);
  assert.equal(man.comptes, 1);
  assert.equal(tables.length, 4);
  // Transport cible à état. Les lignes viennent des INSERT et les octets du POST.
  m.fetch = async (url, init = {}) => {
    if (url.startsWith(URL_CIBLE + "/rest/v1/")) return Response.json(lignes[new URL(url).pathname.split("/").pop()]);
    if (url.endsWith("/database/query")) {
      const { query, parameters, read_only } = JSON.parse(init.body);
      if (query.startsWith("select table_name from information_schema.tables")) return Response.json(tables.map(table_name => ({ table_name })));
      if (query.startsWith("select table_name t, column_name")) return Response.json(tables.flatMap(t =>
        Object.keys(R._phases.lireNdjson(path.join(dossier, t + ".ndjson"))[0]).map(c => ({ t, c }))));
      if (query.startsWith("select c.relname t")) return Response.json(tables.flatMap(t => man.tables[t].tri.split(",").map(c => ({ t, c }))));
      if (query.includes("pg_get_serial_sequence")) return Response.json([]);
      const insertion = /json_populate_recordset\(null::public\."(\w+)", \$r\$(.*?)\$r\$::json\)/.exec(query);
      if (insertion) { lignes[insertion[1]] = JSON.parse(insertion[2]); return Response.json([]); }
      if (query.includes("count(*)::int n from public.")) return Response.json(tables.map(t => ({ t, n: lignes[t].length })));
      if (query.includes("from conformes")) {
        const [x] = JSON.parse(parameters[0]), o = m.objets.get(cle), row = lignes.media_objects[0];
        const conforme = x.md5 === o.etag && o.owner === x.asset_owner && o.mime === row.mime_type;
        if (conforme && query.includes("update public.media_objects")) row.storage_object_id = cible;
        const ids = conforme ? [{ source: x.source, cible, inscrit: row.storage_object_id }] : [];
        return Response.json(read_only ? [{ lecture_seule: true, objets: ids }] : ids);
      }
    }
    return repondre(url, init);
  };
  await avec(m, async () => {
    const debut = performance.now();
    assert.equal(R._phases.validerArchive(ctx).ok, true);
    await R._phases.schema(ctx);
    await comptes(ctx);
    assert.equal(await R._phases.tables(ctx), true);
    assert.equal(await medias(ctx), true);
    assert.equal(m.buckets.get("content-protected").public, false);
    assert.equal((await R._phases.rapprocherMediasProteges(ctx, true)).preuve.ok, true);
    const { preuve } = await verdictAvecPreuve(ctx);
    assert.equal(preuve.prouvee, true);
    assert.equal(preuve.medias_proteges.identites_physiques_differentes, 1);
    assert.equal(preuve.ecarts, 0);

    // Vrai courtier HTTP et adaptateur. Seuls Auth, RPC et Storage sont simulés.
    const [post] = lignes.posts, [asset] = lignes.media_assets, [row] = lignes.media_objects;
    const objet = m.objets.get(cle);
    let lectures = 0;
    const lire = createPrivateMediaHandler(createSupabaseMediaDependencies({
      projectUrl: URL_CIBLE, anonKey: "synthetique", serviceKey: "synthetique-service",
      createClient(_, __, config) {
        const user = config.global.headers.Authorization ? m.users.get(post.author_id) : null;
        return {
          auth: { getUser: async () => ({ data: { user } }) },
          rpc: (nom, p) => ({ abortSignal: async () => {
            if (nom === "media_session_active") return { data: !!user };
            const visible = nom === "media_resoudre" && user?.id === asset.owner_id && user.id === objet.owner &&
              p.p_affichant_id === post.id && asset.post_id === post.id && p.p_asset_id === asset.id &&
              row.asset_id === asset.id && row.storage_object_id === cible && row.variant === p.p_variante;
            return { data: visible ? [row] : [] };
          } }),
        };
      },
      async fetchImpl(url) {
        lectures++;
        assert.equal(String(url), URL_CIBLE + "/storage/v1/object/authenticated/" + cle);
        return new Response(objet.buf, { headers: { "Content-Type": objet.mime, "Content-Length": String(objet.buf.length) } });
      },
    }));
    const route = URL_CIBLE + "/functions/v1/private-media/posts/" + post.id + "/" + asset.id + "/original";
    assert.equal((await lire(new Request(route))).status, 404);
    assert.equal(lectures, 0);
    const lu = await lire(new Request(route, { headers: { Authorization: "Bearer e30.e30.synthetic" } }));
    assert.equal(lu.status, 200);
    assert.equal(lu.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(Buffer.from(await lu.arrayBuffer()), original);
    assert.equal(lectures, 1);
    t.diagnostic("Reprise et première lecture sur services simulés : " + Math.ceil(performance.now() - debut) + " ms");

    objet.buf[0] ^= 1;
    objet.etag = md5(objet.buf);
    const ecart = (await verdictAvecPreuve(ctx)).preuve;
    assert.equal(ecart.prouvee, false);
    assert.equal(ecart.medias.divergents, 1);
    assert.equal(ecart.medias_proteges.ok, false);
  });
});

test("CLI --verifier --hash-medias : le GET borné tranche un eTag absent ou multipart pour les deux verdicts", () => {
  const owner = "11111111-1111-4111-8111-111111111111", id = "22222222-2222-4222-8222-222222222222";
  const object_key = owner + "/" + id + "/original.webp", cle = "content-protected/" + object_key;
  const a = archive({ fichiers: { [cle]: "ABC" } });
  const rows = {
    media_reservations: { id, owner_id: owner }, media_assets: { id, owner_id: owner },
    media_objects: { asset_id: id, variant: "original", bucket_id: "content-protected", object_key,
      mime_type: "image/webp", byte_size: 3, storage_object_id: "33333333-3333-4333-8333-333333333333" },
  };
  for (const [t, row] of Object.entries(rows)) {
    fs.writeFileSync(path.join(a.dossier, t + ".ndjson"), JSON.stringify(row) + "\n");
    a.man.tables[t] = { exporte: 1, tri: t === "media_objects" ? "asset_id,variant" : "id" };
  }
  fs.writeFileSync(path.join(a.dossier, "manifeste.json"), JSON.stringify(a.man));
  const compteur = path.join(a.dossier, "compteur-get"), preuve = path.join(a.dossier, "preuve.json");
  for (const [mode, flag, ok, gets] of [
    ["absent", false, false, 0], ["multipart", false, false, 0], ["absent", true, true, 1],
    ["multipart", true, true, 1], ["different", true, false, 1], ["long", true, false, 1],
    ["instable", true, false, 1], ["fort", true, true, 0],
  ]) {
    fs.writeFileSync(compteur, "");
    const args = ["--require", require.resolve("./lib/reprise-hash-transport.cjs"), require.resolve("../../scripts/restaurer-donnees.js"),
      "--projet", REF, "--archive", a.dossier, "--verifier", "--sans-comptes", "--preuve", preuve];
    if (flag) args.push("--hash-medias");
    const env = { SUPABASE_ACCESS_TOKEN: "sbp_factice", ARCHIVE_SYNTHETIQUE: a.dossier, TYPE_SYNTHETIQUE: mode };
    if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
    const r = spawnSync(process.execPath, args, { encoding: "utf8", env, windowsHide: true, timeout: 10000 });
    assert.ifError(r.error);
    assert.equal(r.status, ok ? 0 : 1, mode + " " + r.stderr);
    const rapport = JSON.parse(fs.readFileSync(preuve, "utf8"));
    assert.equal(rapport.prouvee, ok, mode);
    assert.equal(rapport.limites_stockage, "hors_perimetre");
    assert.equal(rapport.medias.ok, ok, mode);
    assert.equal(rapport.medias_proteges.ok, ok, mode);
    assert.equal(fs.readFileSync(compteur, "utf8").length, gets, mode);
  }
});

test("l'UUID du média restauré doit correspondre à l'objet physique prouvé, toutes les autres colonnes restent comparées", async () => {
  const owner = "11111111-1111-4111-8111-111111111111", asset = "22222222-2222-4222-8222-222222222222";
  const source = "33333333-3333-4333-8333-333333333333", cible = "44444444-4444-4444-8444-444444444444";
  const referenceHistorique = "https://njkiyoklssvefstljemx.supabase.co/storage/v1/object/public/content/videos/synthetic.webm";
  const heritageSHA = createHash("sha256").update(referenceHistorique).digest("hex");
  const rel = owner + "/" + asset + "/original.webm", cle = "content-protected/" + rel;
  const a = archive({ fichiers: { [cle]: "ABC" } }), ctx = contexte(a);
  const archiveTables = {
    media_reservations: [{ id: asset, owner_id: owner }],
    media_assets: [{ id: asset, owner_id: owner, post_id: "post_heritage", heritage_ref_sha256: heritageSHA }],
    posts: [{ id: "post_heritage", author_id: owner, media_url: referenceHistorique }],
    media_objects: [{ asset_id: asset, variant: "original", object_key: rel, byte_size: 3, mime_type: "video/webm",
      bucket_id: "content-protected", storage_object_id: source, autre_colonne: "inchangée" }],
  };
  const cibles = structuredClone(archiveTables);
  for (const [t, rows] of Object.entries(archiveTables)) {
    a.man.tables[t] = { exporte: rows.length, tri: t === "media_objects" ? "asset_id,variant" : "id" };
    fs.writeFileSync(path.join(a.dossier, t + ".ndjson"), rows.map(l => JSON.stringify(l)).join("\n") + "\n");
  }
  const m = monde(), repondre = m.fetch;
  let corrections = 0, mimeEnvoye = null, publicSurCible = false;
  m.fetch = async (url, init = {}) => {
    if (url.includes("/rest/v1/")) return Response.json(cibles[new URL(url).pathname.split("/").pop()]);
    if (url.endsWith("/storage/v1/bucket") && publicSurCible) return Response.json([{ id: "content-protected", name: "content-protected", public: true }]);
    if (url.includes("/storage/v1/object/")) mimeEnvoye = init.headers["Content-Type"];
    if (url.endsWith("/database/query")) {
      const { query, parameters, read_only } = JSON.parse(init.body);
      if (query.includes("from conformes")) {
        const [attendu] = JSON.parse(parameters[0]);
        assert.equal(attendu.md5, md5("ABC"));
        assert.equal(attendu.asset_owner, owner);
        if (query.includes("update public.media_objects")) { assert.notEqual(read_only, true); corrections++; cibles.media_objects[0].storage_object_id = cible; }
        const ids = [{ source, cible, inscrit: cibles.media_objects[0].storage_object_id }];
        return Response.json(read_only ? [{ lecture_seule: true, objets: ids }] : ids);
      }
      if (query.startsWith("select table_name from information_schema.tables")) return Response.json(Object.keys(cibles).map(table_name => ({ table_name })));
      if (query.includes("count(*)::int n from public.")) return Response.json(Object.entries(cibles).map(([t, rows]) => ({ t, n: rows.length })));
    }
    return repondre(url, init);
  };
  await avec(m, async () => {
    assert.equal(R._phases.validerArchive(ctx).ok, true);
    const inventaireInitial = ctx._inventaire;
    ctx._inventaire = { objets: { [cle]: { owner, owner_id: asset } } };
    assert.ok(R._phases.validerArchive(ctx).bloquants.includes("reprise_medias_proteges_inventaire"));
    ctx._inventaire = inventaireInitial;
    const reservations = a.man.tables.media_reservations;
    delete a.man.tables.media_reservations;
    assert.ok(R._phases.validerArchive(ctx).bloquants.includes("reprise_medias_proteges_schema_partiel"));
    a.man.tables.media_reservations = reservations;
    assert.equal(R._phases.validerArchive(ctx).ok, true);
    publicSurCible = true;
    await assert.rejects(medias(ctx), /seau_non_prive/);
    assert.equal(mimeEnvoye, null);
    publicSurCible = false;
    assert.equal(await medias(ctx), true);
    assert.equal(mimeEnvoye, "video/webm");
    assert.equal((await verdictAvecPreuve(ctx)).ok, false);
    assert.equal(corrections, 0);
    assert.equal((await R._phases.rapprocherMediasProteges(ctx, true)).preuve.ok, true);
    const resultat = await verdictAvecPreuve(ctx);
    assert.equal(resultat.ok, true);
    assert.deepEqual(resultat.preuve.medias_proteges, { ok: true, objets: 1, identites_physiques_differentes: 1 });
    assert.equal(corrections, 1);
    assert.equal(cibles.media_assets[0].heritage_ref_sha256, heritageSHA);
    assert.equal(createHash("sha256").update(cibles.posts[0].media_url).digest("hex"), heritageSHA);
    cibles.media_assets[0].heritage_ref_sha256 = "b".repeat(64);
    assert.equal((await verdictAvecPreuve(ctx)).ok, false);
    delete cibles.media_assets[0].heritage_ref_sha256;
    assert.equal((await verdictAvecPreuve(ctx)).ok, false);
    cibles.media_assets[0].heritage_ref_sha256 = heritageSHA;
    assert.equal((await verdictAvecPreuve(ctx)).ok, true);
    assert.equal(archiveTables.media_assets[0].heritage_ref_sha256, heritageSHA);
    cibles.media_objects[0].autre_colonne = "différente";
    assert.equal((await verdictAvecPreuve(ctx)).ok, false);
    assert.equal(corrections, 1);
    assert.equal(archiveTables.media_objects[0].storage_object_id, source);
    process.argv.push("--sans-medias");
    try { assert.equal((await verdictAvecPreuve(ctx)).preuve.medias_proteges.ok, false); }
    finally { process.argv.splice(process.argv.lastIndexOf("--sans-medias"), 1); }
  });
});
async function avec(m, fn) { const vrai = globalThis.fetch; globalThis.fetch = m.fetch; try { return await fn(); } finally { globalThis.fetch = vrai; } }
function preuveDe(ctx) { return ctx._preuve; }
// `--preuve` écrit un fichier : on le lit pour vérifier le JSON.
async function verdictAvecPreuve(ctx) {
  const f = path.join(ctx.archive, "preuve.json");
  const i = process.argv.indexOf("--preuve"); if (i !== -1) process.argv.splice(i, 2);
  process.argv.push("--preuve", f);
  try { const ok = await verdict(ctx); return { ok, preuve: JSON.parse(fs.readFileSync(f, "utf8")) }; }
  finally { const j = process.argv.indexOf("--preuve"); if (j !== -1) process.argv.splice(j, 2); }
}
const sansComptes = async (fn) => { process.argv.push("--sans-comptes"); try { return await fn(); } finally { process.argv.splice(process.argv.indexOf("--sans-comptes"), 1); } };

test("MIME à la reprise : images publiques, anciens médias et pièces jointes privées", async t => {
  // Types canoniques des listes content du 06/11, content images du 22/11 et attachments.
  const attendus = {
    "content/images/u/avatar.JPG": "image/jpeg", "content/images/u/b.jpeg": "image/jpeg",
    "content/images/u/a.png": "image/png", "content/images/u/a.webp": "image/webp",
    "content/images/u/a.gif": "image/gif", "content/images/u/a.AVIF": "image/avif",
    "content/images/u/a.HEIC": "image/heic", "content/images/u/a.heif": "image/heif",
    "content/images/u/a.bmp": "image/bmp",
    "content/videos/u/a.mp4": "video/mp4", "content/videos/u/a.webm": "video/webm",
    "content/videos/u/a.MOV": "video/quicktime", "content/videos/u/a.3gp": "video/3gpp",
    "content/videos/u/a.m4v": "video/x-m4v", "content/audios/u/a.webm": "audio/webm",
    "content/audios/u/a.mp3": "audio/mpeg", "content/audios/u/a.m4a": "audio/mp4",
    "content/audios/u/a.aac": "audio/aac", "content/audios/u/a.ogg": "audio/ogg",
    "content/audios/u/a.WAV": "audio/wav", "content/audios/u/a.flac": "audio/flac",
    "content-heritage-prive/videos/u/a.webm": "video/webm",
    "attachments/attachments/d/1234567890123_abc456def_voice.webm": "audio/webm",
    "attachments/attachments/d/1234567890123_abc456def_voice.mp4": "audio/mp4",
    "attachments/attachments/d/171_170_abc_voice.webm": "audio/webm",
    "attachments/attachments/d/171_170_abc_voice.mp4": "audio/mp4",
    "attachments/attachments/d/1710000000000_voice.webm": "audio/webm",
    "attachments/attachments/d/1710000000000_voice.mp4": "audio/mp4",
    "attachments/attachments/d/171_170_abc_transfert.plain": "text/plain",
    "attachments/attachments/d/170_abc_transfert.quicktim": "video/quicktime",
    "attachments/attachments/d/170_abc_transfert.msword": "application/msword",
    "attachments/attachments/d/a.pdf": "application/pdf", "attachments/attachments/d/a.doc": "application/msword",
    "attachments/attachments/d/a.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "attachments/attachments/d/a.xls": "application/vnd.ms-excel",
    "attachments/attachments/d/a.xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "attachments/attachments/d/a.txt": "text/plain", "attachments/attachments/d/a.zip": "application/zip",
    "autre/a.json": "application/json",
  };
  const a = archive({ fichiers: Object.fromEntries(Object.keys(attendus).map(cle => [cle, "ABC"])) });
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde(), ctx = contexte(a);
  assert.equal(R._phases.validerArchive(ctx).ok, true);
  await avec(m, async () => assert.equal(await medias(ctx), true));
  assert.deepEqual(Object.fromEntries([...m.objets].map(([cle, o]) => [cle, o.mime])), attendus);
  assert.equal(m.buckets.get("attachments").public, false);
  assert.equal(m.buckets.get("content-heritage-prive").public, false);
});

// Les trois destinations existent avant la reprise. Même un fichier public
// admissible doit attendre que la confidentialité du reste du lot soit établie.
function lotMixte(t) {
  const fichiers = {
    "content/avatars/u/temoin.png": "PNG",
    "content-heritage-prive/videos/u/temoin.webm": "VIDEO",
    "attachments/attachments/d/temoin.pdf": "PDF",
  };
  const a = archive({ fichiers }), m = monde(), ctx = contexte(a);
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  m.buckets.get("content").public = true;
  for (const id of ["attachments", "content-heritage-prive"]) {
    m.buckets.set(id, { id, public: false, file_size_limit: 25165824 });
  }
  return { m, ctx, fichiers };
}

for (const schema of [false, true]) {
  const mode = schema ? "avec --schema" : "sans --schema";
  async function reprendre(m, ctx) {
    if (schema) process.argv.push("--schema", path.join(ctx.archive, "schema.sql"));
    try { return await avec(m, () => medias(ctx)); }
    finally { if (schema) process.argv.splice(-2); }
  }

  test("lot mixte " + mode + " — content reste public et les deux seaux privés sont réutilisés", async t => {
    const { m, ctx, fichiers } = lotMixte(t);
    const avant = structuredClone(m.buckets);
    assert.equal(await reprendre(m, ctx), true);
    assert.deepEqual(m.buckets, avant);
    assert.deepEqual([...m.objets.keys()].sort(), Object.keys(fichiers).sort());
    assert.ok(!m.journal.includes("POST /storage/v1/bucket"));
  });

  for (const nom of ["content-heritage-prive", "attachments"]) {
    test("lot mixte " + mode + " — refus d'une entrée en double pour " + nom, async t => {
      const { m, ctx } = lotMixte(t);
      m.buckets.set("doublon", { ...m.buckets.get(nom) });
      await assert.rejects(reprendre(m, ctx), /reprise_seau_identite_incoherente/);
      assert.deepEqual(m.journal, ["GET /storage/v1/bucket"]);
      assert.equal(m.objets.size, 0);
    });

    for (const [cas, attributs, motif] of [
      ["public", { public: true }, /seau_non_prive/],
      ["visibilité absente", {}, /seau_non_prive/],
      ["visibilité nulle", { public: null }, /seau_non_prive/],
      ["visibilité numérique", { public: 0 }, /seau_non_prive/],
      ["visibilité textuelle", { public: "false" }, /seau_non_prive/],
      ["id différent", { id: "ailleurs", name: nom, public: false }, /seau_identite/],
      ["name différent", { name: "ailleurs", public: false }, /seau_identite/],
    ]) {
      test("lot mixte " + mode + " — refus avant mutation de " + nom + " (" + cas + ")", async t => {
        const { m, ctx } = lotMixte(t);
        m.buckets.set(nom, { id: nom, file_size_limit: 25165824, ...attributs });
        await assert.rejects(reprendre(m, ctx), erreur => {
          assert.match(erreur.message, motif);
          assert.doesNotMatch(erreur.message, /content|attachments|ailleurs|temoin/);
          return true;
        });
        assert.deepEqual(m.journal, ["GET /storage/v1/bucket"]);
        assert.equal(m.objets.size, 0);
      });
    }
  }
}

test("un seau absent après --schema ne peut pas être recréé sans restrictions", async t => {
  const a = archive(), m = monde(), ctx = contexte(a);
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  m.buckets.clear();
  process.argv.push("--schema", path.join(a.dossier, "schema.sql"));
  try {
    await avec(m, async () => assert.rejects(medias(ctx), /reprise_seau_absent_apres_schema/));
    assert.deepEqual(m.journal, ["GET /storage/v1/bucket"]);
  } finally { process.argv.splice(-2); }
});

test("une ancienne vidéo dans un seau devenu réservé aux images bloque le lot avant tout envoi", async t => {
  const a = archive({ fichiers: { "content/photos/u/a.jpg": "AAA", "content/videos/u/a.mp4": "BBB" } });
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde(), ctx = contexte(a);
  const seau = m.buckets.get("content");
  seau.allowed_mime_types = ["image/jpeg"];
  await avec(m, async () => assert.rejects(medias(ctx), /reprise_media_hors_liste_du_seau/));
  assert.deepEqual(m.journal, ["GET /storage/v1/bucket"]);
  assert.equal(m.objets.size, 0);
  assert.equal(seau.file_size_limit, 26000000);
  assert.deepEqual(seau.allowed_mime_types, ["image/jpeg"]);
});

test("les 32 types déclarés par la migration des pièces jointes sont restitués à l’identique", async t => {
  const migration = fs.readFileSync(new URL("../../migrations/migration_securite_lot3_2026-11-06.sql", import.meta.url), "utf8");
  const liste = migration.match(/allowed_mime_types\s*=\s*array\[([^\]]+)\]\s*where id = 'attachments'/i);
  assert.ok(liste);
  const types = Object.fromEntries([...liste[1].matchAll(/'([a-z0-9.+-]+\/[a-z0-9.+-]+)'/gi)]
    .map(([, mime], i) => ["attachments/attachments/d/partage_" + i, mime]));
  assert.equal(new Set(Object.values(types)).size, 32);
  const a = archive({ fichiers: Object.fromEntries(Object.keys(types).map(cle => [cle, "ABC"])), types });
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde(), ctx = contexte(a);
  m.buckets.set("attachments", { id: "attachments", public: false, allowed_mime_types: Object.values(types), file_size_limit: null });
  assert.equal(R._phases.validerArchive(ctx).ok, true);
  await avec(m, async () => assert.equal(await medias(ctx), true));
  assert.deepEqual(Object.fromEntries([...m.objets].map(([cle, o]) => [cle, o.mime])), types);
});

test("le type archivé distingue WebM et MP4 audio ou vidéo et un type inconnu bloque tout dépôt", async t => {
  for (const mime of ["video/webm", "audio/webm", "video/mp4", "audio/mp4", "text/html", "application/inconnu"]) {
    const cle = "attachments/attachments/d/123_abc_transfert." + (mime.endsWith("/mp4") ? "mp4" : "webm");
    const a = archive({ fichiers: { [cle]: "ABC" }, types: { [cle]: mime } });
    t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
    const m = monde(), ctx = contexte(a), attendu = mime.endsWith("/webm") || mime.endsWith("/mp4");
    assert.equal(R._phases.validerArchive(ctx).ok, attendu);
    await avec(m, async () => assert.equal(await medias(ctx), attendu));
    if (attendu) assert.equal(m.objets.get(cle).mime, mime);
    else assert.deepEqual(m.journal, []);
  }
});

test("MIME à la reprise : refuser les cas indéterminés avant tout envoi", async t => {
  for (const nom of ["fichier.webm", "123_abc_transfert.webm", "123_abc_transfert.mp4", "171_170_abc_transfert.mp4",
    "170_abc_transfert.vndopenx", "fichier.inconnu", "fichier.constructor"]) {
    const a = archive({ fichiers: { "content/images/u/image.png": "ABC", ["attachments/attachments/d/" + nom]: "DEF" } });
    t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
    const ctx = contexte(a), m = monde();
    assert.ok(R._phases.validerArchive(ctx).bloquants.includes("reprise_medias_mime_indetermine"));
    await avec(m, async () => assert.equal(await medias(ctx), false));
    assert.equal(ctx.bilan.phases.medias.ok, false);
    assert.equal(m.journal.length, 0);
    assert.equal(m.objets.size, 0);
  }
});

test("ASTRA-46 ① REPRODUCTION : un upload refusé → medias:false, mais preuve.prouvee:true et refus:[] (avant) ; désormais un seul résultat", async () => {
  const a = archive();
  const m = monde({ refusUpload: ["content/photos/u/a.jpg"], objets: { "content/photos/u/a.jpg": { taille: 3, etag: md5("AAA"), owner: "11111111-1111-4111-8111-111111111111", owner_id: "11111111-1111-4111-8111-111111111111" } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    integriteArchive(ctx);
    const okMedias = await medias(ctx);
    assert.equal(okMedias, false, "la phase médias dit faux (l'upload a été refusé)");
    // La cible est pourtant DÉJÀ conforme (objet identique présent) : c'est la reproduction d'Astra.
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false, "le verdict global doit suivre la phase : pas prouvé");
    assert.equal(preuve.prouvee, false);
    assert.ok(preuve.refus.some((r) => /^médias : content\/photos\/u\/a\.jpg : HTTP 413/.test(r)), JSON.stringify(preuve.refus));
    assert.ok(preuve.bloquants.some((b) => /refus pendant les phases/.test(b)) && preuve.bloquants.some((b) => /phase « medias »/.test(b)), JSON.stringify(preuve.bloquants));
  });
});

test("ASTRA-46 ② une limite de seau non remise est un bloquant du verdict, pas un refus local", async () => {
  const a = archive();
  const m = monde({ refusLimite: true });
  m.buckets.get("content").file_size_limit = 2; // Action 05 : plafond sous le fichier AAA (3 octets)
  const ctx = contexte(a);
  await avec(m, async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), false);
    assert.deepEqual(ctx.bilan.limitesNonRestaurees, ["content"]);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false);
    assert.ok(preuve.bloquants.some((b) => /limites Storage non restaurées : content/.test(b)), JSON.stringify(preuve.bloquants));
  });
});

test("ASTRA-46 ③ le chemin nominal reste prouvé : upload, propriétaires rendus, limite remise, relectures conformes", async () => {
  const a = archive();
  const m = monde();
  m.buckets.get("content").file_size_limit = 2; // Action 05 : plafond sous le fichier AAA (3 octets)
  const ctx = contexte(a);
  await avec(m, async () => {
    assert.equal(integriteArchive(ctx).ok, true);
    assert.equal(await medias(ctx), true, JSON.stringify(ctx.bilan));
    assert.equal(m.buckets.get("content").file_size_limit, 2, "la limite est remise");
    assert.equal(m.objets.get("content/photos/u/a.jpg").owner, "11111111-1111-4111-8111-111111111111", "le propriétaire est rendu");
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, true, JSON.stringify(preuve.bloquants));
    assert.equal(preuve.medias.ok, true); assert.equal(preuve.proprietaires.ok, true); assert.equal(preuve.medias.archive_intacte, true);
  });
});

test("Action 05 · interruption réelle de la phase puis nouveau processus de vérification", async t => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const ctx = contexte(a), chemin = R._phases.cheminTemoin(ctx);
  // Processus isolé sans secret. La seule mutation possible est celle du faux.
  const source = `
    const R = require(process.argv[1]);
    const d = process.argv[2];
    const ctx = { ref: process.argv[3], archive: d, dossierTemoin: d,
      man: JSON.parse(require("fs").readFileSync(require("path").join(d,"manifeste.json"))),
      jeton: "fictif", cle: "fictif", url: "https://simulation.invalid" };
    global.fetch = async (url, options) => {
      if (String(url).endsWith("/storage/v1/bucket")) return Response.json([{id:"content",name:"content",public:false}]);
      if (String(url).endsWith("/database/query")) {
        const { query } = JSON.parse(options.body);
        if (query.startsWith("select id, file_size_limit")) return Response.json([{id:"content",file_size_limit:2}]);
        if (query === process.argv[4]) {
          require("fs").writeFileSync(require("path").join(d,"limite-fictive.json"), "null", { flag:"wx" });
          return Response.json([{id:"content"}]);
        }
      }
      // Interruption durant le dépôt, après confirmation de la suspension par le faux.
      if (String(url).endsWith("/storage/v1/object/content/photos/u/a.jpg") && options.method === "POST") process.exit(73);
      throw new Error("appel inattendu");
    };
    if (!R._phases.integriteArchive(ctx).ok) process.exit(71);
    R._phases.medias(ctx).then(() => process.exit(72)).catch(() => process.exit(74));
  `;
  const env = {};
  for (const k of ["SystemRoot", "WINDIR"]) if (process.env[k]) env[k] = process.env[k];
  const r = spawnSync(process.execPath, ["-e", source, require.resolve("../../scripts/restaurer-donnees.js"), a.dossier, REF, SUSPENSION_CONTENT],
    { timeout: 10000, env, encoding: "utf8", windowsHide: true });
  assert.ifError(r.error);
  assert.equal(r.status, 73, r.stderr);
  assert.equal(fs.statSync(chemin).size, 0);
  // Le lanceur doit refuser le même projet avant la lecture des accès,
  // même en vérification seule. Aucune configuration du vrai profil accessible.
  for (const mode of [[], ["--verifier"]]) {
    const relance = spawnSync(process.execPath, [require.resolve("../../scripts/restaurer-donnees.js"),
      "--projet", REF, "--archive", a.dossier, ...mode], {
      env: { ...env, HOME: a.dossier, USERPROFILE: a.dossier, SUPABASE_ACCESS_TOKEN: "invalide" },
      timeout: 10000, encoding: "utf8", windowsHide: true,
    });
    assert.ifError(relance.error);
    assert.equal(relance.status, 1, relance.stderr);
    assert.match(relance.stderr, /Plafond de stockage à contrôler/);
  }
  // Même avec un contenu entièrement conforme, le témoin seul suffit au refus.
  const suite = contexte(a), id = "11111111-1111-4111-8111-111111111111";
  const m = monde({ objets: { "content/photos/u/a.jpg": { taille: 3, etag: md5("AAA"), owner: id, owner_id: id } } });
  m.buckets.get("content").file_size_limit = JSON.parse(fs.readFileSync(path.join(a.dossier, "limite-fictive.json"), "utf8"));
  assert.equal(m.buckets.get("content").file_size_limit, null);
  await avec(m, async () => {
    await assert.rejects(medias(suite), /Plafond de stockage à contrôler/);
    assert.deepEqual(m.journal, []);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(suite));
    assert.equal(ok, false);
    assert.equal(preuve.prouvee, false);
    assert.equal(preuve.limites_stockage, "non_retablies_ou_inconnues");
    assert.equal(preuve.ecarts, 0);
    assert.equal(preuve.temoin_plafond_local, "present");
    assert.deepEqual(suite.bilan.limitesNonRestaurees, []);
    assert.equal(preuve.bloquants.length, 1, JSON.stringify(preuve.bloquants));
    assert.ok(preuve.bloquants[0].includes("remise locale à contrôler"));
  });
  assert.ok(fs.existsSync(chemin));
  assert.notEqual(chemin, R._phases.cheminTemoin({ ...suite, ref: "z".repeat(20) }));
  assert.equal(chemin, R._phases.cheminTemoin({ ...suite, archive: "autre" }));
});

test("Action 05 · une remise confirmée enlève le témoin et autorise la relance", async t => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const ctx = contexte(a), m = monde(), chemin = R._phases.cheminTemoin(ctx);
  m.buckets.get("content").file_size_limit = 2;
  await avec(m, async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), true);
    assert.equal(m.buckets.get("content").file_size_limit, 2);
    assert.equal(fs.existsSync(chemin), false);
    const suite = contexte(a);
    integriteArchive(suite);
    assert.equal(await medias(suite), true);
    assert.equal(fs.existsSync(chemin), false);
  });
});

test("Action 05 · dossier de témoin indisponible, aucune suspension ni aucun envoi", async t => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const ctx = contexte(a), m = monde();
  m.buckets.get("content").file_size_limit = 2;
  ctx.dossierTemoin = path.join(a.dossier, "absent");
  await avec(m, async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), false);
    assert.equal(ctx.bilan.phases.medias.motif, "témoin local indisponible avant suspension");
    assert.equal(m.buckets.get("content").file_size_limit, 2);
    assert.equal(m.envois.length, 0);
    assert.ok(!m.sql.includes(SUSPENSION_CONTENT));
  });
});

test("Action 05 · état du témoin illisible, diagnostic distinct et verdict bloqué", async t => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const ctx = contexte(a), m = monde();
  ctx.dossierTemoin = "invalide" + String.fromCharCode(0);
  await avec(m, async () => {
    await assert.rejects(medias(ctx), /témoin de reprise illisible/);
    assert.deepEqual(m.journal, []);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false);
    assert.equal(preuve.temoin_plafond_local, "illisible");
    assert.ok(preuve.bloquants.some(s => s.includes("état du témoin local illisible")));
    assert.deepEqual(ctx.bilan.limitesNonRestaurees, []);
  });
});

// ── Action 05 (audit de sécurité) : la remise des plafonds de stockage ──────
// Contrat : suspension d'UN seau à la fois, seulement pour un fichier vérifié
// au-dessus de son plafond, par un UPDATE conditionnel ; remise conditionnelle ;
// relecture par le SELECT des plafonds. Ces tests échouent sur l'ancien script
// (suspension GLOBALE, remise crue sur parole) : c'est attendu.
const SUSPENSION_CONTENT = "update storage.buckets set file_size_limit = null where id = $r$content$r$ and file_size_limit = 2 returning id";
const REMISE_CONTENT = "update storage.buckets set file_size_limit = 2 where id = $r$content$r$ and file_size_limit is null";
const LECTURE_LIMITES = /^select id, file_size_limit from storage\.buckets/;
const envoisObjets = (m) => m.journal.filter((l) => l.startsWith("POST /storage/v1/object/"));
test("Action 05 ① une réponse perdue après la suspension : aucun seau sans sa limite, phase en échec, rien n'est envoyé", async (t) => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde({ perteSuspension: true });
  m.buckets.get("content").file_size_limit = 2;
  m.buckets.set("attachments", { id: "attachments", public: false, file_size_limit: 25165824 });
  const ctx = contexte(a);
  await avec(m, async () => {
    assert.equal(integriteArchive(ctx).ok, true);
    assert.equal(await medias(ctx), false, "la phase ne peut pas réussir quand la suspension n'a pas répondu");
  });
  assert.deepEqual(envoisObjets(m), [], "aucun envoi sans réponse de la suspension");
  assert.equal(m.objets.size, 0);
  assert.deepEqual(Object.fromEntries([...m.buckets.values()].map((b) => [b.id, b.file_size_limit])), { content: 2, attachments: 25165824 }, "aucun seau ne reste sans sa limite");
  assert.equal(ctx.bilan.phases.medias.ok, false);
  assert.ok(m.sql.includes(SUSPENSION_CONTENT));
  assert.ok(m.sql.includes(REMISE_CONTENT));
});

test("Action 05 ② une remise qui répond 200 sans modifier de ligne est décelée par relecture : limitesNonRestaurees, verdict défavorable", async (t) => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde({ remiseSansEffet: true });
  m.buckets.get("content").file_size_limit = 2;
  const ctx = contexte(a);
  await avec(m, async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), false, "une limite non remise ne laisse pas la phase réussir");
    assert.equal(m.buckets.get("content").file_size_limit, null, "le faux n'a rien remis : la relecture doit le voir");
    assert.deepEqual(ctx.bilan?.limitesNonRestaurees, ["content"]);
    assert.ok(fs.existsSync(R._phases.cheminTemoin(ctx)), "le témoin persiste après deux remises sans effet");
    assert.equal(ctx.bilan.phases["propriétaires Storage"].ok, false);
    assert.equal(m.sql.filter(q => q === REMISE_CONTENT).length, 2);
    const iRemise = m.sql.lastIndexOf(REMISE_CONTENT);
    assert.ok(iRemise !== -1, "remise conditionnelle attendue : " + JSON.stringify(m.sql));
    assert.ok(m.sql.slice(iRemise + 1).some((q) => LECTURE_LIMITES.test(q)), "relecture des plafonds après la remise : " + JSON.stringify(m.sql));
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false);
    assert.ok(preuve.bloquants.some((b) => /limites Storage non restaurées : content/.test(b)), JSON.stringify(preuve.bloquants));
  });
});

test("Action 05 une remise sans effet une seule fois est rattrapée et contrôlée avant la suite", async (t) => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde(), ctx = contexte(a);
  m.buckets.get("content").file_size_limit = 2;
  m.remiseRetardee = true;
  await avec(m, async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), true);
    assert.equal(m.buckets.get("content").file_size_limit, 2);
    assert.equal(m.sql.filter(q => q === REMISE_CONTENT).length, 2);
    assert.ok(m.sql.slice(m.sql.lastIndexOf(REMISE_CONTENT) + 1).some(q => LECTURE_LIMITES.test(q)));
    assert.deepEqual(ctx.bilan.limitesNonRestaurees, []);
  });
});

test("Action 05 ③ le seau hors lot garde son plafond pendant l'envoi ; seul content est suspendu puis remis", async (t) => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde();
  m.buckets.get("content").file_size_limit = 2;
  m.buckets.set("attachments", { id: "attachments", public: false, file_size_limit: 25165824 });
  const ctx = contexte(a);
  await avec(m, async () => {
    assert.equal(integriteArchive(ctx).ok, true);
    assert.equal(await medias(ctx), true, JSON.stringify(ctx.bilan));
  });
  assert.equal(m.envois.length, 1);
  for (const e of m.envois) assert.equal(e.limites.attachments, 25165824, "plafond hors lot pendant l'envoi de " + e.cle);
  const ecritures = m.sql.filter((q) => /^update storage\.buckets/.test(q));
  assert.deepEqual(ecritures, [SUSPENSION_CONTENT, REMISE_CONTENT]);
  assert.equal(m.buckets.get("content").file_size_limit, 2);
  assert.equal(m.buckets.get("attachments").file_size_limit, 25165824);
  assert.deepEqual(ctx.bilan.limitesNonRestaurees, []);
});

test("Action 05 ④ un objet déjà sous le plafond ne provoque aucune suspension", async (t) => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde();
  const ctx = contexte(a);
  await avec(m, async () => {
    assert.equal(integriteArchive(ctx).ok, true);
    assert.equal(await medias(ctx), true, JSON.stringify(ctx.bilan));
  });
  assert.deepEqual(m.sql.filter((q) => /^update storage\.buckets/.test(q)), [], "aucune écriture de plafond");
  assert.equal(m.envois.length, 1);
  assert.equal(m.envois[0].limites.content, 26000000);
  assert.equal(m.buckets.get("content").file_size_limit, 26000000);
});

test("Action 05 ⑤ après un envoi refusé, la limite suspendue est rétablie", async (t) => {
  const a = archive();
  t.after(() => fs.rmSync(a.dossier, { recursive: true, force: true }));
  const m = monde({ refusUpload: ["content/photos/u/a.jpg"] });
  m.buckets.get("content").file_size_limit = 2;
  const ctx = contexte(a);
  await avec(m, async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), false, "un envoi refusé ne laisse pas la phase réussir");
  });
  assert.equal(m.envois.length, 1, "l'envoi a bien été tenté");
  assert.equal(m.buckets.get("content").file_size_limit, 2, "la limite est rétablie");
  assert.deepEqual(ctx.bilan?.limitesNonRestaurees ?? [], []);
  assert.ok(m.sql.includes(REMISE_CONTENT), JSON.stringify(m.sql));
});

test("ASTRA-55 ⑤ un média disparu de l'archive après sa vérification : l'archive est ENDOMMAGÉE, la reprise n'est pas prouvée même si la cible a l'objet", async () => {
  const a = archive({ sansFichierSurDisque: ["content/photos/u/a.jpg"] });
  const m = monde({ objets: { "content/photos/u/a.jpg": { taille: 3, etag: md5("AAA"), owner: "11111111-1111-4111-8111-111111111111", owner_id: "11111111-1111-4111-8111-111111111111" } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    const i = integriteArchive(ctx);
    assert.equal(i.ok, false); assert.match(i.motif, /ENDOMMAGÉE : 1 fichier\(s\) de l'index absent/);
    await medias(ctx);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false, "AVANT : en_trop:1, medias.ok:true, prouvee:true");
    assert.equal(preuve.medias.ok, false); assert.equal(preuve.medias.archive_intacte, false);
    assert.ok(preuve.bloquants.some((b) => /intégrité de l'archive/.test(b)), JSON.stringify(preuve.bloquants));
  });
});

test("ASTRA-55 ⑥ un objet EN TROP sur la cible est un écart ; sans index l'attendu est INDÉTERMINÉ", async () => {
  const a = archive();
  const m = monde({ objets: { "content/photos/u/z.jpg": { taille: 1, etag: md5("Z"), owner: null, owner_id: null } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    integriteArchive(ctx); await medias(ctx);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false); assert.equal(preuve.medias.en_trop, 1); assert.equal(preuve.medias.ok, false);
  });
  const b = archive({ index: false });
  const ctx2 = contexte(b);
  await avec(monde(), async () => {
    integriteArchive(ctx2); await medias(ctx2);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx2));
    assert.equal(ok, false); assert.equal(preuve.medias.indetermine, true);
  });
});

test("ASTRA-48 ⑤ un inventaire des propriétaires tronqué : phase INDÉTERMINÉE, verdict ÉCART — jamais « attendus 0, conformes 0, ok »", async () => {
  const a = archive({ inventaireTexte: '{"format":"passio-proprietaires/1","total":1,"objets":{"content/photos/u/a.jpg":{"owner":"1111' });
  const ctx = contexte(a);
  await avec(monde(), async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), true, "aucun refus d'upload : la phase médias passe…");
    assert.equal(ctx.bilan.phases["propriétaires Storage"].indetermine, true, "…mais les propriétaires sont INDÉTERMINÉS");
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false);
    assert.equal(preuve.proprietaires.indetermine, true);
    assert.match(preuve.proprietaires.motif, /JSON illisible/);
  });
});

test("ASTRA-45 ④ un objet archivé que l'inventaire ne relève pas : refus nommé et écart (deux fichiers, un seul propriétaire)", async () => {
  const a = archive({ fichiers: { "content/photos/u/a.jpg": "AAA", "content/photos/u/b.jpg": "BBB" }, inventaire: { "content/photos/u/a.jpg": { owner: "11111111-1111-4111-8111-111111111111", owner_id: "11111111-1111-4111-8111-111111111111" } } });
  const ctx = contexte(a);
  await avec(monde(), async () => {
    integriteArchive(ctx);
    assert.equal(await medias(ctx), false);
    assert.ok(ctx.bilan.refus.some((r) => /NON RELEVÉ\(S\) par l'inventaire \(ex\. content\/photos\/u\/b\.jpg\)/.test(r)), JSON.stringify(ctx.bilan.refus));
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false); assert.equal(preuve.proprietaires.non_releves, 1); assert.equal(preuve.proprietaires.ok, false);
  });
});

test("ASTRA-30/47 ⑦ INTÉGRATION : la suspension est TRANSMISE au POST, RELUE, et un ban perdu est un refus (la mutation « ban non transmis » rougit ici)", async () => {
  const U = "22222222-2222-4222-8222-222222222222";
  const a = archive({ comptes: [{ id: U, email: "u@x.fr", banned_until: heures(48) }] });
  const m = monde();
  const ctx = contexte(a);
  await avec(m, async () => {
    await comptes(ctx);
    assert.equal(ctx.bilan.phases.comptes.ok, true, JSON.stringify(ctx.bilan.refus));
    assert.ok(m.users.get(U).banned_until, "GoTrue a reçu ban_duration : le compte est suspendu sur la cible");
    // Le verdict relit le compte et confronte la BORNE (ASTRA-47).
    const { ok, preuve } = await verdictAvecPreuve(ctx);
    assert.equal(ok, false, "le verdict échoue… sur les médias absents de la cible (rien n'a été déposé) — pas sur les comptes");
    assert.equal(preuve.comptes.ok, true, JSON.stringify(preuve.comptes));
  });
});

test("ASTRA-47 ③ compte DÉJÀ PRÉSENT sur la cible sans sa suspension : relu, suspension POSÉE, relue ; si la pose est refusée, c'est un refus", async () => {
  const U = "33333333-3333-4333-8333-333333333333";
  const a = archive({ comptes: [{ id: U, email: "u@x.fr", banned_until: heures(48) }] });
  const m = monde({ users: { [U]: { id: U, email: "u@x.fr", banned_until: null } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    await comptes(ctx);
    assert.equal(ctx.bilan.phases.comptes.ok, true, JSON.stringify(ctx.bilan.refus));
    assert.ok(m.journal.some((l) => l === "PUT /auth/v1/admin/users/" + U), "la suspension a été posée sur le compte existant");
    assert.ok(m.users.get(U).banned_until, "…et elle est effective");
  });
  const m2 = monde({ users: { [U]: { id: U, email: "u@x.fr", banned_until: "2020-01-01T00:00:00Z" } }, refusPutBan: true });
  const ctx2 = contexte(a);
  await avec(m2, async () => {
    await comptes(ctx2);
    assert.equal(ctx2.bilan.phases.comptes.ok, false);
    assert.ok(ctx2.bilan.refus.some((r) => /suspension NON POSÉE/.test(r)) && ctx2.bilan.refus.some((r) => /DÉJÀ PASSÉE|N'EST PAS suspendu/.test(r)), JSON.stringify(ctx2.bilan.refus));
  });
});

// ═══ SIXIÈME CONTRE-REVUE (16/09/2026) — ASTRA-58 / ASTRA-59 ═══
const { validerArchive } = R._phases;
const OWN_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

test("ASTRA-59 ① REPRODUCTION : index AAA, disque BAD, cible AAA → la cible devenait BAD avant le verdict rouge ; désormais RIEN n'est déposé", async () => {
  const a = archive({ fichiers: { "content/photos/u/a.jpg": "AAA" } });
  // L'archive est ALTÉRÉE après sa sauvegarde : le fichier sur disque diffère de l'index.
  fs.writeFileSync(path.join(a.dossier, "_storage", "content", "photos", "u", "a.jpg"), "BAD");
  const m = monde({ objets: { "content/photos/u/a.jpg": { taille: 3, etag: md5("AAA"), owner: "11111111-1111-4111-8111-111111111111", owner_id: "11111111-1111-4111-8111-111111111111" } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    // ⓪ la validation, AVANT toute mutation : invalide, et pas « non vérifiable ».
    const v = validerArchive(ctx);
    assert.equal(v.ok, false);
    assert.equal(v.indetermine, false, "une corruption DÉTECTÉE n'est pas « non vérifiable »");
    assert.ok(v.bloquants.some((b) => /ENDOMMAGÉE.*1 modifié/.test(b)), JSON.stringify(v.bloquants));
    // Et même si la phase médias était appelée quand même (hors main) : le filet refuse le dépôt.
    const okMedias = await medias(ctx);
    assert.equal(okMedias, false);
    assert.equal(m.objets.get("content/photos/u/a.jpg").etag, md5("AAA"), "la cible est INTACTE : AAA, pas BAD");
    assert.ok(!m.journal.some((l) => /^POST \/storage\/v1\/object\/content/.test(l)), "aucun upload n'est parti : " + m.journal.filter((l) => /object/.test(l)).join(" | "));
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false);
    assert.ok(preuve.refus.some((r) => /diffère de l'index.*NON déposé/.test(r)), JSON.stringify(preuve.refus));
  });
});

test("ASTRA-59 ② une table NDJSON tronquée ou un fichier hors index invalident l'archive avant toute écriture ; sans index c'est « non vérifiable », distinct", async () => {
  const a = archive({ fichiers: { "content/photos/u/a.jpg": "AAA" } });
  // Une table annoncée à 2 lignes, présente avec 1.
  a.man.tables = { posts: { exporte: 2, octets: 10 } };
  fs.writeFileSync(path.join(a.dossier, "posts.ndjson"), JSON.stringify({ id: 1 }) + "\n");
  fs.writeFileSync(path.join(a.dossier, "manifeste.json"), JSON.stringify(a.man));
  const v = validerArchive(contexte(a));
  assert.equal(v.ok, false);
  assert.ok(v.bloquants.some((b) => /table posts : 1 ligne\(s\) sur disque, 2 au manifeste/.test(b)), JSON.stringify(v.bloquants));
  // Fichier en trop sur disque (hors index) : endommagée.
  const b2 = archive({ fichiers: { "content/photos/u/a.jpg": "AAA" } });
  fs.writeFileSync(path.join(b2.dossier, "_storage", "content", "photos", "u", "z.jpg"), "ZZZ");
  const v2 = validerArchive(contexte(b2));
  assert.equal(v2.ok, false); assert.ok(v2.bloquants.some((b) => /1 hors index/.test(b)));
  // Sans index (archive d'avant) : NON VÉRIFIABLE, pas « invalide » — et la phase médias ne dépose rien non plus.
  const c = archive({ fichiers: { "content/photos/u/a.jpg": "AAA" }, index: false });
  const v3 = validerArchive(contexte(c));
  assert.deepEqual([v3.ok, v3.indetermine], [false, true]);
  const m = monde();
  await avec(m, async () => { assert.equal(await medias(contexte(c)), false); assert.ok(!m.objets.has("content/photos/u/a.jpg"), "sans index lisible, rien n'est déposé"); });
  // Archive saine : conforme.
  const d = archive({ fichiers: { "content/photos/u/a.jpg": "AAA" } });
  assert.equal(validerArchive(contexte(d)).ok, true);
});

test("ASTRA-58 ③ REPRODUCTION : archive owner:null/owner_id:null, cible appartenant à B → « restaurée » (avant) ; désormais NULL est RENDU et VÉRIFIÉ", async () => {
  const a = archive({ fichiers: { "content/systeme.png": "AAA" }, inventaire: { "content/systeme.png": { owner: null, owner_id: null } } });
  // La cible porte déjà l'objet, propriété de B.
  const m = monde({ objets: { "content/systeme.png": { taille: 3, etag: md5("AAA"), owner: OWN_B, owner_id: OWN_B } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    assert.equal(validerArchive(ctx).ok, true);
    const okMedias = await medias(ctx);
    assert.equal(okMedias, true);
    assert.deepEqual([m.objets.get("content/systeme.png").owner, m.objets.get("content/systeme.png").owner_id], [null, null], "le NUL explicite est écrit sur la cible");
    assert.ok(m.journal.some((l) => /<gestion>\/database\/query/.test(l)));
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, true);
    assert.equal(preuve.proprietaires.conformes, 1);
    assert.equal(preuve.proprietaires.sans_proprietaire_dans_l_archive, 1);
  });
  // Et si la cible RESTE à B (l'UPDATE n'a pas eu lieu — ici : verdict seul, sans phase médias) : DIVERGENT, pas prouvé.
  const m2 = monde({ objets: { "content/systeme.png": { taille: 3, etag: md5("AAA"), owner: OWN_B, owner_id: OWN_B } } });
  const ctx2 = contexte(archive({ fichiers: { "content/systeme.png": "AAA" }, inventaire: { "content/systeme.png": { owner: null, owner_id: null } } }));
  await avec(m2, async () => {
    integriteArchive(ctx2);
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx2));
    assert.equal(ok, false, "la cible appartient à B, l'archive dit NULL : écart");
    assert.deepEqual(preuve.proprietaires.noms.divergents, ["content/systeme.png"]);
    assert.equal(preuve.prouvee, false);
  });
});

test("ASTRA-58 ④ une entrée `{}` dans l'inventaire : archive INVALIDE (propriétaire inconnu), rien n'est écrit, verdict INDÉTERMINÉ", async () => {
  const a = archive({ fichiers: { "content/systeme.png": "AAA" }, inventaire: { "content/systeme.png": {} } });
  const m = monde({ objets: { "content/systeme.png": { taille: 3, etag: md5("AAA"), owner: OWN_B, owner_id: OWN_B } } });
  const ctx = contexte(a);
  await avec(m, async () => {
    const v = validerArchive(ctx);
    assert.equal(v.ok, false);
    assert.ok(v.bloquants.some((b) => /inventaire des propriétaires.*INCONNU/.test(b)), JSON.stringify(v.bloquants));
    const { ok, preuve } = await sansComptes(() => verdictAvecPreuve(ctx));
    assert.equal(ok, false);
    assert.equal(preuve.proprietaires.indetermine, true);
    assert.equal(m.objets.get("content/systeme.png").owner, OWN_B, "rien n'a été écrit");
  });
});

// ═══ CONTRE-REVUE FINALE DE R25 (2026-11-04) ═══
test("validation de l'archive : une ligne imbriquée sur 3 000 niveaux portant un nombre à risque ne fait PAS refuser l'archive — elle compte et vérifie la syntaxe, sans relire au chiffre près (RÉINJECTION : par lireNdjson, « INVALIDE », sans recours)", () => {
  const a = archive({ fichiers: { "content/photos/u/a.jpg": "AAA" } });
  const ligne = `{"user_id":"u1","data":${"[".repeat(3000)}12345678901234567890${"]".repeat(3000)}}`;
  a.man.tables = { user_state: { exporte: 1, octets: ligne.length } };
  fs.writeFileSync(path.join(a.dossier, "user_state.ndjson"), ligne + "\n");
  fs.writeFileSync(path.join(a.dossier, "manifeste.json"), JSON.stringify(a.man));
  const v = validerArchive(contexte(a));
  assert.deepEqual([v.ok, v.bloquants], [true, []], JSON.stringify(v.bloquants));
  // …et une ligne vraiment illisible reste un refus, cause entière.
  fs.writeFileSync(path.join(a.dossier, "user_state.ndjson"), '{"user_id":"u1","data":[1,\n');
  const v2 = validerArchive(contexte(a));
  assert.equal(v2.ok, false);
  assert.ok(v2.bloquants.some((b) => /table user_state : NDJSON illisible/.test(b)), JSON.stringify(v2.bloquants));
});

test("schémas privés existants : archive historique et purge générale refusées avant mutation", async () => {
  const a = archive(), m = monde({ prives: true });
  await avec(m, async () => {
    await assert.rejects(R._phases.schema(contexte(a)), /état privé non couvert/);
    await assert.rejects(R._phases.purger(contexte(a)), /Purge automatique refusée/);
  });
  assert.equal(m.journal.length, 3, "seulement le catalogue public et deux inventaires privés ; aucune mutation");
});

test("la validation globale refuse un manifeste privé inconnu avant les phases de restauration", () => {
  const a = archive(); a.man.schemas_prives = { version: 999 };
  const v = validerArchive(contexte(a));
  assert.equal(v.ok, false); assert.match(v.bloquants.join(" "), /Manifeste privé inconnu/);
});
