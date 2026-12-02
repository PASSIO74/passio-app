// Verrous du panneau « Coût IA » (2026-12-02). Mutations à éprouver : lire `amount`
// comme des dollars (rougit « centimes »), rendre 0 $ sans données (rougit « pas zéro »),
// écraser les chiffres sur une erreur (rougit « garde les derniers »), oublier la page
// suivante (rougit « pagination »).
import test from "node:test";
import assert from "node:assert/strict";

const m = await import("../server/cout-ia.js");
const NOW = Date.UTC(2026, 11, 2, 17, 42);

function faux(pages) {
  const appels = [];
  const f = async (url, init) => {
    appels.push({ url, init });
    const p = new URL(url).searchParams.get("page");
    const corps = typeof pages === "function" ? pages(url) : pages[p || "0"];
    if (corps instanceof Response) return corps;
    return new Response(JSON.stringify(corps), { status: 200 });
  };
  f.appels = appels;
  return f;
}
const ligne = (model, amount) => ({ cost: { amount, currency: "USD" }, group: { model }, starting_at: "x", ending_at: "y" });

test("sans clé admin : « non configuré », aucun appel, aucun 0 $ inventé", async () => {
  m._resetAiCostForTests();
  delete process.env.ANTHROPIC_ADMIN_KEY;
  const f = faux({});
  const s = await m.aiCostTick({ fetchImpl: f, now: NOW });
  assert.equal(s.configured, false);
  assert.equal(s.monthUsd, null);
  assert.equal(f.appels.length, 0);
});

test("centimes : « 41280.000000 » vaut 412,80 $, et les modèles sont ventilés et triés", async () => {
  m._resetAiCostForTests();
  process.env.ANTHROPIC_ADMIN_KEY = "sk-ant-admin-banc";
  const f = faux({ 0: { data: [ligne("claude-haiku-5-5", "150.500000"), ligne("claude-opus-5-5", "41280.000000"), ligne(null, "49.500000")], has_more: false, next_page: null, data_refreshed_at: "2026-12-02T13:00:00Z" } });
  const s = await m.aiCostTick({ fetchImpl: f, now: NOW });
  assert.equal(s.monthUsd, 414.8);
  assert.deepEqual(s.byModel.map((x) => x.model), ["claude-opus-5-5", "claude-haiku-5-5", "autre (outils, exécution de code…)"]);
  assert.equal(s.byModel[0].usd, 412.8);
  assert.equal(s.refreshedAt, "2026-12-02T13:00:00Z");
  const { url, init } = f.appels[0];
  assert.match(url, /\/v1\/organizations\/analytics\/cost\?/);
  assert.match(decodeURIComponent(url), /group_by\[\]=model/);
  assert.match(decodeURIComponent(url), /starting_at=2026-12-01T00:00:00\.000Z/);
  assert.match(decodeURIComponent(url), /ending_at=2026-12-02T17:00:00\.000Z/);
  assert.equal(init.headers["anthropic-beta"], "analytics-usage-cost-2026-08-24");
  assert.equal(init.headers["x-api-key"], "sk-ant-admin-banc");
});

test("pas encore de données (data vide, data_refreshed_at null) : ce n'est PAS zéro dépense", async () => {
  m._resetAiCostForTests();
  process.env.ANTHROPIC_ADMIN_KEY = "k";
  const s = await m.aiCostTick({ fetchImpl: faux({ 0: { data: [], has_more: false, next_page: null, data_refreshed_at: null } }), now: NOW });
  assert.equal(s.noData, true);
  assert.equal(s.monthUsd, null);
});

test("pagination : toutes les pages sont lues", async () => {
  m._resetAiCostForTests();
  process.env.ANTHROPIC_ADMIN_KEY = "k";
  const f = faux({ 0: { data: [ligne("a", "100.000000")], has_more: true, next_page: "p2", data_refreshed_at: "t" }, p2: { data: [ligne("a", "200.000000")], has_more: false, next_page: null, data_refreshed_at: "t" } });
  const s = await m.aiCostTick({ fetchImpl: f, now: NOW });
  assert.equal(s.monthUsd, 3);
});

test("erreur de l'API : on garde les derniers chiffres et on dit l'erreur, sans le corps du fournisseur", async () => {
  m._resetAiCostForTests();
  process.env.ANTHROPIC_ADMIN_KEY = "k";
  await m.aiCostTick({ fetchImpl: faux({ 0: { data: [ligne("a", "1000.000000")], has_more: false, next_page: null, data_refreshed_at: "t" } }), now: NOW });
  const s = await m.aiCostTick({ fetchImpl: faux(() => new Response("req_secret interne", { status: 403 })), now: NOW + 1 });
  assert.equal(s.monthUsd, 10, "les derniers chiffres connus restent");
  assert.match(s.error, /clé admin refusée \(403\)/);
  assert.doesNotMatch(s.error, /req_secret/);
});

test("un montant illisible n'est jamais lu comme 0", () => {
  assert.throws(() => m.centimesEnDollars(undefined));
  assert.throws(() => m.centimesEnDollars("abc"));
  assert.throws(() => m.centimesEnDollars(41280));
  assert.equal(m.centimesEnDollars("1.000000"), 0.01);
});
