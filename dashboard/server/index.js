// ═══════════════════════════════════════════════════════════════════════════
// PASSIO — Centre de pilotage : serveur (Express).
// Sert le SPA, expose l'API REST + le flux SSE, et démarre l'ingestion Supabase.
// ═══════════════════════════════════════════════════════════════════════════
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, supabaseReady } from "./config.js";
import { barriereOrigine, entetesSecurite } from "./barriere.js";
import { store } from "./store.js";
import { startIngest, ingestState } from "./ingest.js";
import { addClient, clientCount } from "./sse.js";
import * as auth from "./auth.js";
import { audit, listAudit } from "./audit.js";
import * as git from "./git.js";
import * as tests from "./tests.js";
import * as claude from "./claude.js";
import * as sessions from "./sessions.js";
import * as checklist from "./checklist.js";
import * as dbwatch from "./dbwatch.js";
import { exploitation } from "./exploitation.js";
import { signups } from "./signups.js";
import { accounts } from "./accounts.js";
import { detectClaudeCli, claudeCliState, startClaudeCliWatch, claudeCliWatchTick } from "./claudecli.js";
import { startDiskWatch, diskState } from "./disque.js";
import { startAiCostWatch, aiCostState } from "./cout-ia.js";
import { storageHealth } from "./jsondb.js";
import { chaineAutonome, startChaineAutonome } from "./chaine-autonome.js";
import { attente } from "./attente.js";
import { comptesRendus } from "./comptes-rendus.js";
import { startObservationAlerts } from "./observation-alerts.js";
import { startIncidentSweep } from "./incident-packets.js";
import { promotionStatusView } from "./sentinel-promotion-view.js";

/** Ce que le superviseur sait de nous : relances depuis le logon, dernier code de
 *  sortie (transmis par supervise.mjs dans l'environnement à chaque relance). */
function superviseState() {
  const supervised = process.env.DASH_SUPERVISED === "1";
  return {
    supervised,
    restarts: Number(process.env.DASH_SUPERVISE_RESTARTS || 0) || 0,
    lastExit: process.env.DASH_SUPERVISE_LAST_EXIT || null,
    lastExitAt: process.env.DASH_SUPERVISE_LAST_EXIT_AT || null,
    startedAt: SERVER_STARTED_AT,
  };
}
const SERVER_STARTED_AT = new Date().toISOString();
import { productionState } from "./sentinel-production.js";
import * as testusers from "./testusers.js";
import * as alerts from "./alerts.js";
import { snapshot as interactionsSnapshot } from "./interactions.js";
import { snapshot as tracesSnapshot, trace as traceOne, coverage as tracesCoverage } from "./traces.js";
import { reconcile, buildReconcilePrompt } from "./reconcile.js";
import { suspectsFor, suspectsPromptBlock } from "./correlate.js";
import { kpi } from "./kpi.js";
import { retention } from "./retention.js";
import { computeReadiness } from "./readiness.js";
import { residusSnapshot } from "./residus.js";
import { qaReport } from "./qa.js";
import * as sentinel from "./sentinel.js";
import { mergeRepair } from "./repair.js";
import { observationSnapshot, acknowledgeSseHeartbeat } from "./observation.js";
import { releaseHealth, releaseHistory } from "./release-recorder.js";
import { listIncidentPackets, transitionIncident } from "./incident-packets.js";
import { controlCommand } from "./control-intelligence.js";
import { whatChanged, listControlSnapshots, startControlHistory } from "./control-history.js";
import { anomalySnapshot } from "./anomaly-engine.js";
import { releaseGuardianSnapshot } from "./release-guardian.js";
import * as orchestrator from "./orchestrator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", config.trustProxy);
app.use(entetesSecurite);
app.use(barriereOrigine(config));
// `inflate: false` : un navigateur n'envoie jamais de corps compressé, et c'est par là que
// passe l'avis de sécurité de body-parser sur les octets superflus.
app.use(express.json({ limit: "1mb", inflate: false }));

app.use((req, res, next) => {
  res.cookie = (name, val, opts = {}) => {
    const parts = [`${name}=${encodeURIComponent(val)}`, "Path=/"];
    if (opts.httpOnly) parts.push("HttpOnly");
    if (opts.sameSite) parts.push("SameSite=" + opts.sameSite);
    if (opts.secure) parts.push("Secure");
    if (opts.maxAge) parts.push("Max-Age=" + Math.round(opts.maxAge / 1000));
    res.append("Set-Cookie", parts.join("; "));
    return res;
  };
  res.clearCookie = (name) => { res.append("Set-Cookie", `${name}=; Path=/; Max-Age=0`); return res; };
  next();
});
app.use(auth.sessionMiddleware);

const api = express.Router();
// `e.code` porte selon les cas un statut HTTP, un code de sortie ou un code d'erreur Node.
// `res.status("ERR_…")` levait dans ce `.catch`, et le rejet non traité arrêtait le serveur (F-09).
const statutDe = (c) => (Number.isInteger(c) && c >= 400 && c <= 599 ? c : 500);
const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch((e) => {
  if (res.headersSent) return next(e);
  const s = statutDe(e.code);
  if (s === 500) console.error("[api]", req.method, req.path, e && e.message);
  res.status(s).json({ error: s === 500 ? "Erreur serveur" : e.message });
});

api.get("/health", (req, res) => res.json({ ok: true, env: config.dashEnv, supabase: supabaseReady }));
api.post("/login", asyncH(auth.login));
api.post("/logout", auth.logout);
api.get("/me", auth.me);

api.get("/stream", auth.requireAuth, (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive", "X-Accel-Buffering": "no",
  });
  res.write(`event: hello\ndata: ${JSON.stringify({ ...ingestState(), clients: clientCount() })}\n\n`);
  // Le rôle de la session voyage avec la connexion : `broadcast` ne lui écrit
  // que ce que ses routes lui rendraient (sse.js, CAPACITE_PAR_TYPE).
  addClient(res, req.session.role);
  // Un flux ouvert ne survit pas à sa session (F-11) : il se ferme à l'expiration du jeton.
  const fin = setTimeout(() => { try { res.end(); } catch {} }, Math.min(Math.max(0, req.session.exp - Date.now()), 2 ** 31 - 1));
  fin.unref?.();
  req.on("close", () => clearTimeout(fin));
});

// `supervise` : compteurs transmis par supervise.mjs (relances depuis le logon) —
// un serveur relancé 22 fois en dix jours ne doit plus le cacher (revue 2026-09-13).
api.get("/overview", auth.requireAuth, (req, res) => res.json({ ...store.overview(), ingest: ingestState(), disk: diskState(), aiCost: aiCostState(), supervise: superviseState(), storage: storageHealth() }));
api.get("/timeseries", auth.requireAuth, (req, res) => res.json(store.timeseries(Number(req.query.minutes) || 30)));
api.get("/events", auth.requireAuth, (req, res) => {
  const { type, severity, user, device, session, env, screen, status, q, limit } = req.query;
  res.json(store.recent({ type, severity, user, device, session, env, screen, status, q }, Number(limit) || 200));
});

// ─── Command Center / Sentinel 3 ────────────────────────────────────────────
api.get("/control/command", auth.requireAuth, asyncH(async (req, res) => res.json(await controlCommand())));
api.get("/control/changes", auth.requireAuth, asyncH(async (req, res) => res.json(await whatChanged())));
api.get("/control/history", auth.requireAuth, (req, res) => res.json(listControlSnapshots(Number(req.query.limit) || 30)));
api.get("/observation", auth.requireAuth, (req, res) => res.json(observationSnapshot()));
api.post("/observation/sse-ack", auth.requireAuth, (req, res) => res.json({ ok: acknowledgeSseHeartbeat(req.body?.id || null) }));
api.get("/releases", auth.requireAuth, (req, res) => res.json({ health: releaseHealth(), history: releaseHistory(Number(req.query.limit) || 30) }));
api.get("/release-guardian", auth.requireAuth, (req, res) => res.json(releaseGuardianSnapshot()));
api.get("/anomalies", auth.requireAuth, (req, res) => res.json(anomalySnapshot()));
api.get("/incidents", auth.requireAuth, (req, res) => res.json(listIncidentPackets(Number(req.query.limit) || 50)));
// ─── Le témoin de GitHub et ce qui attend un humain (2026-09-18) ────────────
// Lecture seule, données publiques du dépôt + comptages locaux : @auth suffit
// (comme /readiness). Jamais un corps d'issue, jamais un identifiant de personne.
api.get("/chaine-autonome", auth.requireAuth, asyncH(async (req, res) => res.json(await chaineAutonome())));
api.get("/attente", auth.requireAuth, asyncH(async (req, res) => res.json(await attente({ supervise: superviseState() }))));
// Comptes rendus : les corps des issues `[TABLEAU]` (veille, digest) — écrits par
// nos propres workflows, lus comme DONNÉE bornée, jamais interprétés ; sentinelle
// depuis la chaîne mémorisée. Lecture seule : @auth suffit.
api.get("/comptes-rendus", auth.requireAuth, asyncH(async (req, res) => res.json(await comptesRendus())));
api.post("/incidents/:id/transition", auth.requireCap("alerts"), (req, res) => {
  const incident = transitionIncident(req.params.id, req.body?.phase, {
    evidence: req.body?.evidence,
    note: req.body?.note,
    resolution: req.body?.resolution,
    actor: req.session.u,
  });
  incident ? res.json(incident) : res.status(404).json({ error: "Incident introuvable" });
});

api.get("/interactions", auth.requireAuth, (req, res) => res.json(interactionsSnapshot(Number(req.query.limit) || 120)));
api.get("/traces", auth.requireAuth, (req, res) => res.json(tracesSnapshot(Number(req.query.limit) || 100)));
api.get("/traces/:cid", auth.requireAuth, asyncH(async (req, res) => {
  const t = traceOne(req.params.cid);
  if (!t) return res.status(404).json({ error: "Trace introuvable (expirée ?)" });
  let suspects = null;
  if (auth.can(req.session.role, "git_read")) {
    try { suspects = await suspectsFor(t.startedAt, t.feature); } catch (e) { suspects = null; }
  }
  res.json({ trace: t, suspects, prompt: claude.buildTracePrompt(t, suspects ? suspectsPromptBlock(suspects) : "") });
}));

api.get("/coverage", auth.requireAuth, (req, res) => res.json(tracesCoverage()));

api.get("/reconcile", auth.requireCap("db"), asyncH(async (req, res) => res.json(await reconcile({ force: req.query.force === "1" }))));
api.post("/reconcile/prompt", auth.requireCap("db"), (req, res) => {
  const c = req.body?.check;
  if (!c || !c.label) return res.status(400).json({ error: "check requis" });
  res.json({ prompt: buildReconcilePrompt(c) });
});

// ─── Diagnostic global ───────────────────────────────────────────────────────
api.get("/diagnose", auth.requireAuth, asyncH(async (req, res) => {
  const mayReadDb = auth.can(req.session.role, "db");
  let integrity = null;
  if (mayReadDb) {
    try { integrity = await reconcile(); } catch (e) { integrity = { error: e.message }; }
  } else {
    integrity = { error: "non évaluée : ce rôle n'a pas accès à la base (capacité `db`)" };
  }
  const bundle = {
    overview: store.overview(), traces: tracesSnapshot(200), interactions: interactionsSnapshot(200),
    coverage: tracesCoverage(), bugs: store.bugList().slice(0, 20), errors: store.recent({ type: "error" }, 40), integrity,
  };
  res.json({ prompt: claude.buildPlatformDiagnosis(bundle), summary: {
    successRate: bundle.traces.totals.successRate,
    deliveryRate: bundle.interactions.totals.deliveryRate,
    incidents: (bundle.traces.incidents || []).length,
    bugs: bundle.bugs.length,
    uninstrumented: bundle.coverage.totals.uninstrumented,
    integrityAnomalies: integrity?.totals?.anomalies ?? null,
    integrityEvaluated: mayReadDb,
  }, apiConfigured: Boolean(config.anthropicKey) });
}));

// ─── Liens partagés ──────────────────────────────────────────────────────────
api.get("/links", auth.requireAuth, (req, res) => res.json({ funnel: store.linkFunnel(), links: store.linkList(Number(req.query.limit) || 300) }));
api.get("/links/:id", auth.requireAuth, (req, res) => { const l = store.link(req.params.id); l ? res.json(l) : res.status(404).json({ error: "Lien introuvable" }); });

api.get("/qa-report", auth.requireAuth, (req, res) => res.json(qaReport()));
api.get("/kpi", auth.requireAuth, asyncH(async (req, res) => res.json(await kpi())));
api.get("/retention", auth.requireAuth, asyncH(async (req, res) => res.json(await retention())));
api.get("/names", auth.requireAuth, (req, res) => res.json(store.clientNames()));
api.get("/signups", auth.requireAuth, asyncH(async (req, res) => res.json(await signups())));
api.get("/accounts", auth.requireCap("db"), asyncH(async (req, res) => res.json(await accounts())));
api.get("/devices", auth.requireAuth, (req, res) => res.json(store.deviceList()));
api.get("/visitors", auth.requireAuth, (req, res) => res.json({ funnel: store.visitorFunnel(), visitors: store.visitorList() }));
api.get("/activity-sessions", auth.requireAuth, (req, res) => res.json(store.sessionList()));
api.get("/journey/:session", auth.requireAuth, (req, res) => res.json(store.userJourney(req.params.session)));

api.get("/bugs", auth.requireAuth, (req, res) => res.json(store.bugList()));
api.get("/bugs/:id", auth.requireAuth, (req, res) => {
  const b = store.bug(req.params.id); if (!b) return res.status(404).json({ error: "Bug introuvable" });
  if (b.codeRef?.file) b.snippet = git.readSnippet(b.codeRef.file, b.codeRef.line);
  res.json(b);
});
api.patch("/bugs/:id", auth.requireCap("sessions"), (req, res) => {
  const b = store.updateBug(req.params.id, req.body || {});
  if (!b) return res.status(404).json({ error: "Bug introuvable" });
  // Le corps peut peser 1 Mo et il est écrit par un rôle faible : le journal n'en garde que les clés.
  audit("bug_update", { id: String(req.params.id).slice(0, 80), champs: Object.keys(req.body || {}).slice(0, 8).map((k) => k.slice(0, 40)) }, req.session.u);
  res.json(b);
});

api.get("/performance", auth.requireAuth, (req, res) => res.json({ api: store.apiPerf(), health: store.health() }));
api.get("/services", auth.requireAuth, (req, res) => res.json(store.services()));
api.get("/database", auth.requireCap("db"), asyncH(async (req, res) => res.json(await dbwatch.overview())));
// PIL-10 : modération, sauvegardes, disponibilité, capacité, coûts — comptages et
// verdicts à seuils, jamais une ligne de contenu (exploitation.js).
api.get("/exploitation", auth.requireCap("db"), asyncH(async (req, res) => res.json(await exploitation())));

api.get("/test-sessions", auth.requireAuth, (req, res) => res.json(sessions.list()));
api.post("/test-sessions", auth.requireCap("sessions"), (req, res) => res.json(sessions.create(req.body || {}, req.session.u)));
api.get("/test-sessions/:id", auth.requireAuth, (req, res) => { const s = sessions.get(req.params.id); s ? res.json(s) : res.status(404).json({ error: "introuvable" }); });
api.post("/test-sessions/:id/:action", auth.requireCap("sessions"), (req, res) => {
  const { id, action } = req.params;
  if (["start", "pause", "resume", "end"].includes(action)) return res.json(sessions.control(id, action, req.session.u));
  if (action === "note") return res.json(sessions.addNote(id, req.body || {}, req.session.u));
  if (action === "bug") return res.json(sessions.addBug(id, req.body || {}, req.session.u));
  res.status(400).json({ error: "action inconnue" });
});
api.get("/test-sessions/:id/report", auth.requireAuth, (req, res) => { const r = sessions.report(req.params.id); r ? res.json(r) : res.status(404).json({ error: "introuvable" }); });

api.get("/checklist", auth.requireAuth, (req, res) => res.json(checklist.listChecklist()));
api.patch("/checklist/:id", auth.requireCap("sessions"), (req, res) => { const it = checklist.updateChecklistItem(req.params.id, req.body || {}, req.session.u); it ? res.json(it) : res.status(404).json({ error: "introuvable" }); });
api.get("/flags", auth.requireAuth, (req, res) => res.json(checklist.listFlags()));
api.post("/flags", auth.requireCap("flags"), (req, res) => res.json(checklist.createFlag(req.body || {}, req.session.u)));
api.patch("/flags/:id", auth.requireCap("flags"), (req, res) => { const f = checklist.updateFlag(req.params.id, req.body || {}, req.session.u); f ? res.json(f) : res.status(404).json({ error: "introuvable" }); });

api.get("/tests", auth.requireAuth, (req, res) => res.json({ suites: tests.listSuites(), current: tests.currentRun() }));
api.post("/tests/run", auth.requireCap("tests"), asyncH(async (req, res) => res.json(tests.runSuite(req.body?.id, req.session.u))));
api.post("/tests/stop", auth.requireCap("tests"), (req, res) => res.json(tests.stopRun(req.session.u)));

api.get("/git/status", auth.requireCap("git_read"), asyncH(async (req, res) => res.json(await git.status())));
api.get("/git/branches", auth.requireCap("git_read"), asyncH(async (req, res) => res.json(await git.branches())));
api.get("/git/log", auth.requireCap("git_read"), asyncH(async (req, res) => res.json(await git.log(Number(req.query.n) || 20))));
api.get("/git/diff", auth.requireCap("git_read"), asyncH(async (req, res) => res.json({ diff: await git.diff(req.query.file) })));
api.post("/git/branch", auth.requireCap("git_mutate"), asyncH(async (req, res) => {
  if (!req.body?.confirm) return res.status(400).json({ error: "Confirmation explicite requise (confirm:true)." });
  res.json(await git.createBranch(req.body.name, req.session.u));
}));
api.post("/git/apply", auth.requireCap("git_mutate"), asyncH(async (req, res) => {
  if (!req.body?.confirm) return res.status(400).json({ error: "Confirmation explicite requise (confirm:true)." });
  res.json(await git.applyPatch({ branch: req.body.branch, patch: req.body.patch }, req.session.u));
}));

api.post("/claude/context", auth.requireCap("claude"), asyncH(async (req, res) => {
  const ctx = await claude.buildContext(req.body?.bugId);
  if (!ctx) return res.status(404).json({ error: "Bug introuvable" });
  res.json({ prompt: claude.buildPrompt(ctx), context: ctx, apiConfigured: Boolean(config.anthropicKey) });
}));
api.post("/claude/analyze", auth.requireCap("claude"), asyncH(async (req, res) => res.json(await claude.analyze(req.body?.bugId, { note: req.body?.note }, req.session.u))));
api.post("/claude/quickfix", auth.requireCap("claude"), asyncH(async (req, res) => res.json(await claude.quickFix({ bugId: req.body?.bugId, event: req.body?.event, note: req.body?.note, deep: req.body?.deep === true }, req.session.u))));
api.get("/claude/status", auth.requireAuth, (req, res) => res.json({ cli: claudeCliState(), apiKey: Boolean(config.anthropicKey) }));
// « Revérifier » passe par le TOUR de surveillance, pas par la seule détection
// (revue du 2026-09-13) : il prend l'instantané `avant`, re-sonde et SIGNALE la
// bascule — un clic qui constatait la reconnexion la laissait muette dans le flux.
api.post("/claude/recheck", auth.requireCap("claude"), asyncH(async (req, res) => { await claudeCliWatchTick(); res.json({ cli: claudeCliState(), apiKey: Boolean(config.anthropicKey) }); }));

api.get("/test-users", auth.requireCap("test_users"), asyncH(async (req, res) => res.json(await testusers.list())));
api.delete("/test-users/:id", auth.requireCap("test_users"), asyncH(async (req, res) => res.json(await testusers.remove(req.params.id, req.session.u))));
api.get("/alerts", auth.requireAuth, (req, res) => res.json(alerts.listAlerts()));
api.post("/alerts/:id/ack", auth.requireCap("alerts"), (req, res) => res.json({ ok: alerts.acknowledge(req.params.id) }));
api.post("/alerts/manual", auth.requireCap("alerts"), (req, res) => res.json(alerts.raiseManual(req.body || {})));

// ─── Sentinelle ──────────────────────────────────────────────────────────────
api.get("/sentinel", auth.requireCap("claude"), (req, res) =>
  res.json({ state: sentinel.sentinelState(), diagnoses: sentinel.listDiagnoses(Number(req.query.limit) || 50) }));
// ─── Mise en ligne automatique : son ÉTAT doit être lisible ─────────────────
// `sentinelState()` ne le porte pas, et le lui ajouter obligerait à toucher
// `dashboard/server/sentinel.js`, que la garde « Gouvernance critique » du
// dépôt classe en périmètre critique — donc une contre-revue humaine de plus
// pour une ligne d'affichage. Route dédiée : même information, aucun fichier
// critique modifié.
//
// ⚠️ LE CHEMIN EST DÉLIBÉRÉMENT HORS DE `/sentinel/…`. Écrite
// `/sentinel/production`, elle entrait en collision avec `/sentinel/:id` :
// posée après, Express l'avalait par le paramètre et la route rendait
// « Diagnostic introuvable » ; posée avant, c'est l'ouverture d'un diagnostic
// qui devenait ambiguë. Les deux défauts sont réels et silencieux — un panneau
// vide, pas une erreur. Un segment frère d'un `:param` est un piège d'ordre
// permanent : on le supprime au lieu de le documenter.
// Trouvé par le banc `front-api` (« route qu'aucune page n'appelle »).
//
// ⚠️ `productionState()` n'expose JAMAIS la valeur du jeton, seulement s'il est
// renseigné : cette réponse traverse le réseau et finit dans un navigateur.
api.get("/production", auth.requireCap("claude"), (req, res) =>
  res.json(productionState()));
// Journal de promotion de l'autopilote (lecture seule) : jusqu'ici la route
// n'était montée que par un test — la boîte noire n'avait aucun écran. Hors
// de /sentinel/… pour la même raison que /production (frère d'un :param).
api.get("/promotions", auth.requireCap("claude"), (req, res) => res.json(promotionStatusView(Number(req.query.limit) || 20)));
api.get("/sentinel/:id", auth.requireCap("claude"), (req, res) => {
  const d = sentinel.getDiagnosis(req.params.id);
  d ? res.json(d) : res.status(404).json({ error: "Diagnostic introuvable" });
});
api.post("/sentinel/toggle", auth.requireCap("settings"), (req, res) =>
  res.json({ enabled: sentinel.setEnabled(req.body?.enabled !== false, req.session.u), state: sentinel.sentinelState() }));
api.post("/sentinel/:id/merge", auth.requireCap("git_mutate"), asyncH(async (req, res) => {
  if (!req.body?.confirm) return res.status(400).json({ error: "Confirmation explicite requise (confirm:true)." });
  const d = sentinel.getDiagnosis(req.params.id);
  if (!d || !d.repair?.ok) return res.status(404).json({ error: "Aucun correctif vérifié pour ce diagnostic." });
  res.json(await mergeRepair(d.repair.branch, req.session.u));
}));

// ─── AI Orchestrator V2 ─────────────────────────────────────────────────────
// La lecture expose des branches/tâches et suit donc la capacité git_read.
// Le routage seul ne modifie rien. La soumission crée uniquement ai/request/*,
// jamais main, et réutilise la capacité git_mutate déjà protégée/auditée.
api.get("/orchestrator", auth.requireCap("git_read"), asyncH(async (req, res) => res.json(await orchestrator.snapshot())));
api.post("/orchestrator/route", auth.requireAuth, (req, res) => res.json(orchestrator.routeTask(req.body || {})));
api.post("/orchestrator/tasks", auth.requireCap("git_mutate"), asyncH(async (req, res) =>
  res.json(await orchestrator.submitTask(req.body || {}, req.session.u))));

// ─── Audit ───────────────────────────────────────────────────────────────
api.get("/audit", auth.requireCap("audit"), (req, res) => res.json(listAudit(Number(req.query.limit) || 300, { action: req.query.action, actor: req.query.actor })));

// ─── Readiness score ────────────────────────────────────────────────────────
api.get("/readiness", auth.requireAuth, (req, res) => {
  res.json(computeReadiness({
    overview: store.overview(), checklist: checklist.listChecklist(), bugs: store.bugList(), authz: tests.authzSnapshot(),
    observation: observationSnapshot(), release: releaseHealth(), residus: residusSnapshot(),
  }));
});

// ─── Registre des résidus (cinquième contre-revue Astra, §9) ───────────────
// Lecture seule du registre du dépôt, évalué comme en CI. Rien n'est écrit.
api.get("/residus", auth.requireAuth, (req, res) => res.json(residusSnapshot()));

app.use("/api", api);

const publicDir = path.join(__dirname, "..", "public");
app.use(express.static(publicDir));
app.get("*", (req, res) => res.sendFile(path.join(publicDir, "index.html")));

// Sans ce gestionnaire, Express répond par sa page d'erreur avec la pile et les chemins du poste
// tant que NODE_ENV n'est pas `production`, et aucun lanceur ne le pose (F-14).
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error("[http]", err && err.message);
  const s = Number.isInteger(err && err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(s).json({ error: s === 500 ? "Erreur serveur" : "Requête invalide" });
});
process.on("unhandledRejection", (e) => console.error("[rejet non traité]", e && e.message ? e.message : e));

app.listen(config.port, config.host, () => {
  console.log(`\n  PASSIO — Centre de pilotage`);
  console.log(`  ▸ http://localhost:${config.port} (écoute : ${config.host})`);
  // Le pilote mobile du PC est retiré (2026-10-23) : le téléphone ouvre le
  // pilotage EN LIGNE, joignable partout, PC éteint compris.
  console.log(`  ▸ Pilotage (téléphone, partout) : https://passio-app.netlify.app/pilotage/`);
  console.log(`  ▸ Environnement dashboard : ${config.dashEnv}${config.isProd ? " (mutations code DÉSACTIVÉES)" : ""}`);
  console.log(`  ▸ Supabase : ${supabaseReady ? "connecté (service_role)" : "NON configuré → mode local (voir .env)"}`);
  console.log(`  ▸ Mutations git : ${config.allowMutations ? "autorisées (hors prod)" : "désactivées"}\n`);
  // Promesse rattrapée (revue du 2026-09-13) : un rejet non traité tue le
  // processus depuis Node 15 — un `loadTestUids` qui échoue au démarrage
  // faisait redémarrer le serveur en boucle au lieu de tourner en mode dégradé.
  startIngest().catch((e) => console.error("[ingest] démarrage échoué (mode dégradé, polling et realtime absents) :", e && e.message ? e.message : e));
  startControlHistory();
  // Le pilotage se surveille (observation → alertes à la bascule), témoigne de
  // la chaîne GitHub, balaie ses incidents et acquitte le bruit muet. Chaque
  // minuteur est coupé par sa variable d'environnement (=0) et unref().
  try { startObservationAlerts(); } catch (e) { console.error("[observation-alerts] non démarré :", e && e.message); }
  try { startChaineAutonome(undefined, { immediate: true }); } catch (e) { console.error("[chaine-autonome] non démarré :", e && e.message); }
  try { startIncidentSweep(); } catch (e) { console.error("[incidents] balayage non démarré :", e && e.message); }
  try { alerts.startAutoAck(); } catch (e) { console.error("[alerts] auto-acquittement non démarré :", e && e.message); }
  // Le sol sous le pilotage : un disque plein a déjà tué le serveur 22 fois
  // (ENOSPC, sept. 2026) et fait perdre sa session au CLI. Voir disque.js.
  startDiskWatch();
  // Combien coûte l'IA (Usage and Cost Analytics d'Anthropic) — voir cout-ia.js.
  startAiCostWatch();
  // Rattrapée (2026-09-18) : une détection qui rejette ne doit ni tuer le
  // processus (rejet non traité, Node ≥ 15) ni empêcher la sentinelle de
  // démarrer — elle démarre alors en veille (« aucune source d'analyse »).
  detectClaudeCli().catch((e) => { console.error("[claudecli] détection échouée :", e && e.message ? e.message : e); return null; }).then(() => {
    const s = claudeCliState();
    console.log(`  ▸ Claude Code local : ${s.loggedIn ? "connecté (analyse gratuite dispo)" : s.installed ? "installé mais NON connecté (lancer: claude auth login)" : "absent"}${config.anthropicKey ? " · clé API aussi configurée" : ""}`);
    // La session OAuth du CLI expire ; sans re-détection la sentinelle reste
    // sourde jusqu'au prochain redémarrage (cf. claudecli.js).
    startClaudeCliWatch();
    sentinel.startSentinel();
  });
  if (process.env.DASH_OPEN_BROWSER === "1") {
    const url = `http://localhost:${config.port}`;
    const cmd = process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`;
    import("node:child_process").then(({ exec }) => exec(cmd, () => {})).catch(() => {});
  }
});
