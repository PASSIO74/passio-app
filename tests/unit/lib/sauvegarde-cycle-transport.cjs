// Préchargé dans le seul processus de sauvegarde du banc de reprise.
// Toutes les opérations inconnues échouent sans aucun repli sur le réseau.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const existe = fs.existsSync;
fs.existsSync = fichier => /[\\/]\.env$/.test(fichier) ? false : existe(fichier);

const ref = "z".repeat(20), origine = "https://" + ref + ".supabase.co";
const owner = "11111111-1111-4111-8111-111111111111";
const asset = "22222222-2222-4222-8222-222222222222";
const physique = "33333333-3333-4333-8333-333333333333";
const bucket = "content-protected", chemin = owner + "/" + asset + "/original.png";
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const tables = {
  posts: { id: "post_synthetique", author_id: owner },
  media_reservations: { id: asset, owner_id: owner },
  media_assets: { id: asset, owner_id: owner, post_id: "post_synthetique" },
  media_objects: { asset_id: asset, variant: "original", storage_object_id: physique,
    object_key: chemin, bucket_id: bucket, mime_type: "image/png", byte_size: image.length },
};
const json = Response.json.bind(Response);
globalThis.fetch = async (url, init = {}) => {
  if (url === "https://api.supabase.com/v1/projects/" + ref + "/database/query") {
    const body = JSON.parse(init.body);
    assert.equal(body.read_only, true);
    assert.match(body.query, /as rencontres/);
    return json([{ lecture_seule: true, rencontres: false, budget: false, tables: [] }]);
  }
  const u = new URL(url);
  assert.equal(u.origin, origine);
  const route = (init.method || "GET") + " " + u.pathname;
  if (route === "GET /rest/v1/") {
    const definitions = {};
    for (const t of Object.keys(tables)) {
      const pk = t === "media_objects" ? ["asset_id", "variant"] : ["id"];
      definitions[t] = { properties: Object.fromEntries(pk.map(k => [k, { description: "<pk/>" }])) };
    }
    return json({ definitions });
  }
  const table = /^\/rest\/v1\/(\w+)$/.exec(u.pathname)?.[1];
  if (Object.hasOwn(tables, table)) {
    if (init.method === "HEAD") return new Response(null, { headers: { "content-range": "0-0/1" } });
    assert.ok(route.startsWith("GET "));
    return json([tables[table]]);
  }
  if (route === "GET /auth/v1/admin/users") return json({ users: [{ id: owner, email: "fixture@example.invalid" }] });
  if (route === "GET /storage/v1/bucket") return json([{ name: bucket, public: false }]);
  if (route === "POST /storage/v1/object/list/" + bucket) {
    const { prefix } = JSON.parse(init.body);
    if (!prefix) return json([{ name: owner }]);
    if (prefix === owner) return json([{ name: asset }]);
    if (prefix === owner + "/" + asset) return json([{ id: physique, name: "original.png" }]);
  }
  if (route === "GET /storage/v1/object/" + bucket + "/" + chemin) return new Response(image);
  if (route === "POST /rest/v1/rpc/proprietaires_objets_stockage") {
    return json([{ bucket_id: bucket, name: chemin, owner, owner_id: owner }], { headers: { "content-range": "0-0/1" } });
  }
  throw new Error("Source synthétique hors contrat");
};
