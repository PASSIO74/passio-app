// ═══════════════════════════════════════════════════════════════════════════
// COÛT IA — combien coûte l'IA de PASSIO (2026-12-02).
//
// L'assistant de l'app (`ask-ai`, Haiku 5.5) et le pilotage (Opus 5.5) appellent
// l'API Anthropic ; rien ne disait ce que cela coûte. Ce module lit l'API Usage
// and Cost Analytics d'Anthropic (`GET /v1/organizations/analytics/cost`, beta
// `analytics-usage-cost-2026-08-24`) : le mois en cours et les 7 derniers jours,
// ventilés par modèle.
//
// Il exige une clé ADMIN (`sk-ant-admin…`, Console > Settings > Admin keys), JAMAIS
// la clé de l'app : une clé ordinaire est refusée par ces routes, et une clé admin ne
// sert pas aux messages. Variable : ANTHROPIC_ADMIN_KEY. Sans elle, le panneau dit
// « non configuré » — il ne fabrique pas un « 0 $ ».
//
// Pièges de l'API, lus dans sa documentation :
//   · `cost.amount` est une CHAÎNE en CENTIMES, six décimales (« 41280.000000 » = 412,80 $) ;
//   · `data` vide avec `data_refreshed_at: null` = pas encore de données, PAS zéro dépense ;
//   · les données arrivent en ~4 h (jusqu'à 24 h) : `data_refreshed_at` dit où elles s'arrêtent ;
//   · une requête couvre au plus 31 jours ; la dimension groupée vit dans `row.group.model`.
// Sondé toutes les heures (les données ne bougent pas plus vite). Minuteur unref().
// ═══════════════════════════════════════════════════════════════════════════

const URL_COUT = "https://api.anthropic.com/v1/organizations/analytics/cost";
const WATCH_MS = Math.max(15 * 60_000, Number(process.env.DASH_AI_COST_WATCH_MIN || 60) * 60_000);

let _state = { configured: false, checked: false, lastCheckAt: null, error: null, refreshedAt: null, monthUsd: null, weekUsd: null, byModel: [], noData: false };
let _timer = null;

const cleAdmin = () => process.env.ANTHROPIC_ADMIN_KEY || "";

/** « 41280.000000 » (centimes) → 412.8 (dollars). Une valeur illisible lève : on ne devine pas. */
export function centimesEnDollars(s) {
  const n = Number(s);
  if (typeof s !== "string" || !Number.isFinite(n)) throw new Error(`montant illisible : ${String(s).slice(0, 40)}`);
  return n / 100;
}

/** Lit toutes les pages d'une requête de coût groupée par modèle. */
async function lireCout({ debut, fin, fetchImpl, cle }) {
  const lignes = [];
  let page = null, refreshedAt = null;
  for (let tour = 0; tour < 20; tour++) {
    const q = new URLSearchParams({ starting_at: debut.toISOString(), ending_at: fin.toISOString(), limit: "1000" });
    q.append("group_by[]", "model");
    if (page) q.set("page", page);
    const r = await fetchImpl(`${URL_COUT}?${q}`, {
      headers: { "x-api-key": cle, "anthropic-version": "2026-10-21", "anthropic-beta": "analytics-usage-cost-2026-08-24" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) {
      // Le corps peut porter des identifiants internes : seul le statut sort du serveur.
      const corps = await r.text().catch(() => "");
      console.error(`[cout-ia] Anthropic ${r.status} — ${corps.slice(0, 200)}`);
      throw new Error(r.status === 401 || r.status === 403 ? `clé admin refusée (${r.status})` : `API Anthropic ${r.status}`);
    }
    const j = await r.json();
    refreshedAt = j.data_refreshed_at ?? refreshedAt;
    for (const row of j.data || []) lignes.push(row);
    if (!j.has_more || !j.next_page) break;
    page = j.next_page;
  }
  return { lignes, refreshedAt };
}

function totaliser(lignes) {
  const parModele = new Map();
  let total = 0;
  for (const row of lignes) {
    const usd = centimesEnDollars(row?.cost?.amount);
    const modele = row?.group?.model || "autre (outils, exécution de code…)";
    parModele.set(modele, (parModele.get(modele) || 0) + usd);
    total += usd;
  }
  return { total, parModele };
}

/** Un tour. `fetchImpl` et `now` injectables (tests). */
export async function aiCostTick({ fetchImpl = fetch, now = Date.now() } = {}) {
  const cle = cleAdmin();
  if (!cle) { _state = { ..._state, configured: false, checked: true, lastCheckAt: now, error: null }; return _state; }
  const fin = new Date(now);
  fin.setUTCMinutes(0, 0, 0); // l'API arrondit à l'heure : on l'écrit pour lire deux fois la même chose
  const debutMois = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), 1));
  const debutSemaine = new Date(fin.getTime() - 7 * 86_400_000);
  try {
    if (fin.getTime() <= debutMois.getTime()) fin.setTime(debutMois.getTime() + 3_600_000);
    const [mois, semaine] = await Promise.all([
      lireCout({ debut: debutMois, fin, fetchImpl, cle }),
      lireCout({ debut: debutSemaine, fin, fetchImpl, cle }),
    ]);
    const m = totaliser(mois.lignes);
    const s = totaliser(semaine.lignes);
    const noData = mois.refreshedAt == null && mois.lignes.length === 0;
    _state = {
      configured: true, checked: true, lastCheckAt: now, error: null, noData,
      refreshedAt: mois.refreshedAt,
      monthUsd: noData ? null : Math.round(m.total * 100) / 100,
      weekUsd: noData && semaine.refreshedAt == null ? null : Math.round(s.total * 100) / 100,
      byModel: [...m.parModele.entries()].sort((a, b) => b[1] - a[1]).map(([model, usd]) => ({ model, usd: Math.round(usd * 100) / 100 })),
    };
  } catch (e) {
    // Une lecture ratée n'est pas « 0 $ » : on garde les derniers chiffres et on dit l'erreur.
    _state = { ..._state, configured: true, checked: true, lastCheckAt: now, error: e.message || String(e) };
  }
  return _state;
}

export function aiCostState() { return { ..._state, byModel: [..._state.byModel] }; }

export function startAiCostWatch(everyMs = WATCH_MS, { immediate = true } = {}) {
  if (_timer) return _timer;
  if (immediate) aiCostTick().catch(() => {});
  _timer = setInterval(() => { aiCostTick().catch(() => {}); }, everyMs);
  if (typeof _timer.unref === "function") _timer.unref();
  return _timer;
}

export function stopAiCostWatch() { if (_timer) { clearInterval(_timer); _timer = null; } }

/** RÉSERVÉ AUX TESTS. */
export function _resetAiCostForTests() { _state = { configured: false, checked: false, lastCheckAt: null, error: null, refreshedAt: null, monthUsd: null, weekUsd: null, byModel: [], noData: false }; }
