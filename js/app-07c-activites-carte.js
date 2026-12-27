// ===== Carte interactive Leaflet =====
const FRANCE_CITIES = {
  // ==== Métropoles France ====
  "paris":      [48.8566, 2.3522],
  "lyon":       [45.7640, 4.8357],
  "marseille":  [43.2965, 5.3698],
  "toulouse":   [43.6047, 1.4442],
  "nice":       [43.7102, 7.2620],
  "nantes":     [47.2184, -1.5536],
  "strasbourg": [48.5734, 7.7521],
  "montpellier":[43.6108, 3.8767],
  "bordeaux":   [44.8378, -0.5792],
  "lille":      [50.6292, 3.0573],
  "rennes":     [48.1173, -1.6778],
  "reims":      [49.2583, 4.0317],
  "le havre":   [49.4944, 0.1079],
  "saint-étienne":[45.4397, 4.3872],
  "toulon":     [43.1242, 5.9280],
  "grenoble":   [45.1885, 5.7245],
  "dijon":      [47.3220, 5.0415],
  "angers":     [47.4784, -0.5632],
  "nîmes":      [43.8367, 4.3601],
  "nimes":      [43.8367, 4.3601],
  "villeurbanne":[45.7665, 4.8795],
  "le mans":    [48.0061, 0.1996],
  "aix-en-provence":[43.5263, 5.4454],
  "brest":      [48.3905, -4.4860],
  "tours":      [47.3941, 0.6848],
  "saint-denis":[48.9354, 2.3569],
  "amiens":     [49.8941, 2.2957],
  "limoges":    [45.8336, 1.2611],
  "annecy":     [45.8992, 6.1294],
  "perpignan":  [42.6986, 2.8954],
  "metz":       [49.1193, 6.1757],
  "besançon":   [47.2378, 6.0241],
  "besancon":   [47.2378, 6.0241],
  "orleans":    [47.9029, 1.9093],
  "orléans":    [47.9029, 1.9093],
  "rouen":      [49.4431, 1.0993],
  "mulhouse":   [47.7508, 7.3359],
  "caen":       [49.1829, -0.3707],
  "avignon":    [43.9493, 4.8055],
  "nancy":      [48.6921, 6.1844],
  "poitiers":   [46.5802, 0.3404],
  "la rochelle":[46.1591, -1.1521],
  "biarritz":   [43.4832, -1.5586],
  "chamonix":   [45.9237, 6.8694],
  "uzès":       [44.0117, 4.4194],
  "uzes":       [44.0117, 4.4194],
  // ==== Villes proches de Paris ====
  "versailles": [48.8041, 2.1303],
  "fontainebleau":[48.4030, 2.6998],
  "rambouillet":[48.6397, 1.8326],
  "boulogne-billancourt":[48.8349, 2.2391],
  "boulogne": [48.8349, 2.2391],
  "neuilly-sur-seine":[48.8814, 2.2648],
  "neuilly": [48.8814, 2.2648],
  "montreuil": [48.8627, 2.4387],
  "la défense": [48.8920, 2.2407],
  "la defense": [48.8920, 2.2407],
  // ==== International (events PASSIO actuels) ====
  "lisbonne":   [38.7223, -9.1393],
  "lisbon":     [38.7223, -9.1393],
  "lisboa":     [38.7223, -9.1393],
  "alfama":     [38.7115, -9.1276],
  "baixa":      [38.7117, -9.1393],
  "bairro alto":[38.7128, -9.1452],
  "chiado":     [38.7100, -9.1419],
  "belém":      [38.6980, -9.2057],
  "belem":      [38.6980, -9.2057],
  "lx factory": [38.7036, -9.1768],
  "sintra":     [38.8027, -9.3814],
  "cascais":    [38.6977, -9.4218],
  "porto":      [41.1579, -8.6291],
  "faro":       [37.0194, -7.9322],
  "lagos":      [37.1028, -8.6739],
  "québec":     [46.8139, -71.2080],
  "quebec":     [46.8139, -71.2080],
  "bruxelles":  [50.8503, 4.3517],
  "genève":     [46.2044, 6.1432],
  "geneve":     [46.2044, 6.1432],
  "lausanne":   [46.5197, 6.6323],
  "barcelone":  [41.3851, 2.1734],
  "barcelona":  [41.3851, 2.1734],
  "amsterdam":  [52.3676, 4.9041],
  "rome":       [41.9028, 12.4964],
  "milan":      [45.4642, 9.1900],
  "londres":    [51.5074, -0.1278],
  "london":     [51.5074, -0.1278],
  // ==== Berlin & quartiers ====
  "berlin":         [52.5200, 13.4050],
  "mitte":          [52.5170, 13.4050],
  "kreuzberg":      [52.4990, 13.4032],
  "friedrichshain": [52.5151, 13.4541],
  "prenzlauer":     [52.5390, 13.4243],
  "prenzlauer berg":[52.5390, 13.4243],
  "brandenburg":    [52.5163, 13.3777],
  "brandenburger":  [52.5163, 13.3777],
  "east side":      [52.5050, 13.4396],
  "mauerpark":      [52.5424, 13.4022],
  // ==== Maroc ====
  "marrakech":      [31.6295, -7.9811],
  "médina":         [31.6258, -7.9874],
  "medina":         [31.6258, -7.9874],
  "jemaa el-fna":   [31.6260, -7.9890],
  "jemaa el fna":   [31.6260, -7.9890],
  "majorelle":      [31.6418, -8.0033],
  "jardin majorelle":[31.6418, -8.0033],
  "souks":          [31.6285, -7.9890],
  "atlas":          [31.0588, -7.9220],
  "ourika":         [31.3554, -7.7560],
  "vallée de l'ourika":[31.3554, -7.7560],
  "casablanca":     [33.5731, -7.5898],
  "fès":            [34.0331, -4.9998],
  "fes":            [34.0331, -4.9998],
  "essaouira":      [31.5085, -9.7595],
  "chefchaouen":    [35.1715, -5.2697],
  // ==== Japon ====
  "tokyo":          [35.6762, 139.6503],
  "shibuya":        [35.6580, 139.7016],
  "shinjuku":       [35.6938, 139.7036],
  "asakusa":        [35.7148, 139.7967],
  "akihabara":      [35.7022, 139.7740],
  "ginza":          [35.6717, 139.7649],
  "harajuku":       [35.6702, 139.7026],
  "ueno":           [35.7138, 139.7770],
  "kyoto":          [35.0116, 135.7681],
  "fushimi":        [34.9671, 135.7727],
  "fushimi inari":  [34.9671, 135.7727],
  "arashiyama":     [35.0094, 135.6666],
  "gion":           [35.0036, 135.7780],
  "kinkaku-ji":     [35.0394, 135.7292],
  "osaka":          [34.6937, 135.5023],
  "nara":           [34.6851, 135.8048],
  "hiroshima":      [34.3853, 132.4553],
  // ==== Bretagne et côte ouest France ====
  "saint-malo":     [48.6491, -2.0258],
  "saint malo":     [48.6491, -2.0258],
  "cap fréhel":     [48.6843, -2.3197],
  "cap frehel":     [48.6843, -2.3197],
  "ploumanac'h":    [48.8295, -3.4807],
  "ploumanach":     [48.8295, -3.4807],
  "granit rose":    [48.8295, -3.4807],
  "côte de granit rose":[48.8295, -3.4807],
  "cote de granit rose":[48.8295, -3.4807],
  "perros-guirec":  [48.8147, -3.4413],
  "quiberon":       [47.4836, -3.1207],
  "carnac":         [47.5857, -3.0782],
  "vannes":         [47.6582, -2.7608],
  "lorient":        [47.7482, -3.3702],
  "concarneau":     [47.8722, -3.9192],
  "douarnenez":     [48.0937, -4.3290],
  "pointe du raz":  [48.0383, -4.7375],
  "belle-île":      [47.3406, -3.1547],
  "belle ile":      [47.3406, -3.1547],
  "saint-brieuc":   [48.5141, -2.7656],
  "morlaix":        [48.5778, -3.8284],
  // ==== Europe / autres villes touristiques ====
  "athènes":        [37.9755, 23.7348],
  "athenes":        [37.9755, 23.7348],
  "santorin":       [36.3932, 25.4615],
  "mykonos":        [37.4467, 25.3289],
  "venise":         [45.4408, 12.3155],
  "florence":       [43.7696, 11.2558],
  "naples":         [40.8518, 14.2681],
  "vienne":         [48.2082, 16.3738],
  "prague":         [50.0755, 14.4378],
  "budapest":       [47.4979, 19.0402],
  "copenhague":     [55.6761, 12.5683],
  "stockholm":      [59.3293, 18.0686],
  "oslo":           [59.9139, 10.7522],
  "helsinki":       [60.1699, 24.9384],
  "reykjavik":      [64.1466, -21.9426],
  "dublin":         [53.3498, -6.2603],
  "edimbourg":      [55.9533, -3.1883],
  "edinburgh":      [55.9533, -3.1883],
  "madrid":         [40.4168, -3.7038],
  "séville":        [37.3886, -5.9823],
  "seville":        [37.3886, -5.9823],
  "valence":        [39.4699, -0.3763],
  "grenade":        [37.1773, -3.5986],
  "granada":        [37.1773, -3.5986],
  // ==== Amérique ====
  "new york":       [40.7128, -74.0060],
  "nyc":            [40.7128, -74.0060],
  "los angeles":    [34.0522, -118.2437],
  "san francisco":  [37.7749, -122.4194],
  "miami":          [25.7617, -80.1918],
  "chicago":        [41.8781, -87.6298],
  "boston":         [42.3601, -71.0589],
  "montréal":       [45.5017, -73.5673],
  "montreal":       [45.5017, -73.5673],
  "vancouver":      [49.2827, -123.1207],
  "mexico":         [19.4326, -99.1332],
  "rio":            [-22.9068, -43.1729],
  "rio de janeiro": [-22.9068, -43.1729],
  "buenos aires":   [-34.6037, -58.3816],
  "lima":           [-12.0464, -77.0428],
  "cusco":          [-13.5319, -71.9675],
  "machu picchu":   [-13.1631, -72.5450],
  // ==== Asie / Océanie ====
  "bangkok":        [13.7563, 100.5018],
  "chiang mai":     [18.7883, 98.9853],
  "phuket":         [7.8804, 98.3923],
  "bali":           [-8.4095, 115.1889],
  "ubud":           [-8.5069, 115.2625],
  "singapour":      [1.3521, 103.8198],
  "singapore":      [1.3521, 103.8198],
  "hanoi":          [21.0285, 105.8542],
  "ho chi minh":    [10.8231, 106.6297],
  "saigon":         [10.8231, 106.6297],
  "séoul":          [37.5665, 126.9780],
  "seoul":          [37.5665, 126.9780],
  "shanghai":       [31.2304, 121.4737],
  "pékin":          [39.9042, 116.4074],
  "pekin":          [39.9042, 116.4074],
  "beijing":        [39.9042, 116.4074],
  "hong kong":      [22.3193, 114.1694],
  "taipei":         [25.0330, 121.5654],
  "sydney":         [-33.8688, 151.2093],
  "melbourne":      [-37.8136, 144.9631],
  "auckland":       [-36.8485, 174.7633],
  // ==== Afrique ====
  "le caire":       [30.0444, 31.2357],
  "cairo":          [30.0444, 31.2357],
  "marrakesh":      [31.6295, -7.9811],
  "le cap":         [-33.9249, 18.4241],
  "cape town":      [-33.9249, 18.4241],
  "nairobi":        [-1.2921, 36.8219],
  "tunis":          [36.8065, 10.1815],
  "alger":          [36.7372, 3.0867],
  "dakar":          [14.7167, -17.4677],
  // ==== Moyen-Orient ====
  "istanbul":       [41.0082, 28.9784],
  "dubaï":          [25.2048, 55.2708],
  "dubai":          [25.2048, 55.2708],
  "tel aviv":       [32.0853, 34.7818],
  "jérusalem":      [31.7683, 35.2137],
  "jerusalem":      [31.7683, 35.2137],
  "petra":          [30.3285, 35.4444],
  "amman":          [31.9454, 35.9284],
};

// ⚠️ UN QUARTIER N'EST PAS UNE VILLE (2026-11-27). Le dictionnaire sert aussi à
// placer une activité dont la ville est « Alfama » ou « Mitte » (`cityToLatLng`,
// où ces clés restent utiles) ; mais le SÉLECTEUR de ville les proposait comme
// des villes de référence (« Côte De Granit Rose », « Souks »), et
// `getClosestCity` nommait « Alfama » la position d'une personne à Lisbonne.
// Ces clés-ci (quartiers, sites, monuments, régions) sont exclues des deux.
const IRL_LIEUX_NON_COMMUNES = new Set([
  "la défense", "la defense",
  "alfama", "baixa", "bairro alto", "chiado", "belém", "belem", "lx factory",
  "mitte", "kreuzberg", "friedrichshain", "prenzlauer", "prenzlauer berg",
  "brandenburg", "brandenburger", "east side", "mauerpark",
  "médina", "medina", "jemaa el-fna", "jemaa el fna", "majorelle", "jardin majorelle",
  "souks", "atlas", "ourika", "vallée de l'ourika",
  "shibuya", "shinjuku", "asakusa", "akihabara", "ginza", "harajuku", "ueno",
  "fushimi", "fushimi inari", "arashiyama", "gion", "kinkaku-ji",
  "cap fréhel", "cap frehel", "ploumanac'h", "ploumanach", "granit rose",
  "côte de granit rose", "cote de granit rose", "pointe du raz",
  "belle-île", "belle ile", "machu picchu",
]);

// ════════════════════════════════════════════════════════════════════════
// GÉOCODAGE — 100 % GRATUIT, SANS CLÉ D'API (2026-07-21)
// ════════════════════════════════════════════════════════════════════════
// ⚠️ Nominatim (l'ancien fournisseur unique) interdit l'usage commercial
// intensif et limite à 1 requête/seconde : intenable dès qu'il y a du monde.
// Remplacé par deux services libres, sans inscription ni clé :
//
//   1. BAN — api-adresse.data.gouv.fr (Base Adresse Nationale, data.gouv.fr).
//      Open data sous licence ODbL, usage commercial EXPLICITEMENT autorisé,
//      pas de quota par clé. Excellent sur la France : renvoie directement
//      ville, code postal et coordonnées structurés.
//   2. Photon — photon.komoot.io (OpenStreetMap). Gratuit, sans clé, mondial.
//      Utilisé en repli quand la BAN ne trouve rien (adresse à l'étranger).
//
// Trois garde-fous maison réduisent le trafic d'un ordre de grandeur :
// cache mémoire + localStorage (7 j), file d'attente qui espace les appels,
// et le dictionnaire FRANCE_CITIES qui répond instantanément et hors-ligne.
const GEO_CACHE_KEY = "passio_geo_cache_v1";
const GEO_CACHE_TTL = 7 * 86400000;
const GEO_MIN_INTERVAL_MS = 350; // fair-use : jamais deux appels rapprochés
const GEO_CACHE_MAX = 250;

let _geoCache = null;
let _geoLastCall = 0;
let _geoChain = Promise.resolve();

function _geoCacheLoad() {
  if (_geoCache) return _geoCache;
  try {
    const raw = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || "{}");
    const now = Date.now();
    _geoCache = {};
    Object.keys(raw).forEach(k => { if (raw[k] && now - raw[k].at < GEO_CACHE_TTL) _geoCache[k] = raw[k]; });
  } catch (e) { _geoCache = {}; }
  return _geoCache;
}

function _geoCacheGet(key) {
  const c = _geoCacheLoad()[key];
  return c ? c.v : undefined;
}

function _geoCacheSet(key, value) {
  const c = _geoCacheLoad();
  c[key] = { at: Date.now(), v: value };
  // Borne la taille : on jette les entrées les plus anciennes.
  const keys = Object.keys(c);
  if (keys.length > GEO_CACHE_MAX) {
    keys.sort((a, b) => c[a].at - c[b].at).slice(0, keys.length - GEO_CACHE_MAX).forEach(k => delete c[k]);
  }
  try { localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(c)); } catch (e) {}
}

// Sérialise les appels réseau et les espace d'au moins GEO_MIN_INTERVAL_MS.
function _geoThrottle(fn) {
  _geoChain = _geoChain.then(async () => {
    const wait = GEO_MIN_INTERVAL_MS - (Date.now() - _geoLastCall);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    _geoLastCall = Date.now();
    return fn();
  }).catch(() => null);
  return _geoChain;
}

async function _geoFetchJson(url) {
  try {
    const r = await Promise.race([
      fetch(url, { headers: { Accept: "application/json" } }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000)),
    ]);
    if (!r || !r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}

// Forme unifiée renvoyée par les deux fournisseurs :
// { label, name, lat, lng, city, postcode, context, country }
// ⚠️ `country` a été ajouté le 2026-07-21 pour le « passeport » du CDV (compteur
// de pays visités, à la Polarsteps). Les entrées déjà en cache localStorage n'ont
// pas le champ : tout consommateur doit tolérer un country absent (le cache expire
// de lui-même au bout de 7 jours).
function _geoFromBan(f) {
  const p = (f && f.properties) || {};
  const c = (f && f.geometry && f.geometry.coordinates) || [];
  return {
    label: p.label || "", name: p.name || p.label || "",
    lat: c[1], lng: c[0],
    city: p.city || p.municipality || "", postcode: p.postcode || "",
    context: p.context || "",
    country: "France", // la Base Adresse Nationale ne couvre que la France
  };
}

function _geoFromPhoton(f) {
  const p = (f && f.properties) || {};
  const c = (f && f.geometry && f.geometry.coordinates) || [];
  const name = p.name || [p.housenumber, p.street].filter(Boolean).join(" ") || p.city || "";
  return {
    label: [name, p.city, p.country].filter(Boolean).join(", "),
    name: name,
    lat: c[1], lng: c[0],
    city: p.city || p.town || p.village || p.county || "",
    postcode: p.postcode || "",
    context: [p.state, p.country].filter(Boolean).join(", "),
    country: p.country || "",
  };
}

// Suggestions d'adresse/lieu. BAN d'abord (France, structuré, autorisé en
// commercial), Photon en repli mondial.
// `opts.communes` (2026-11-27) : le sélecteur de ville ne veut que des
// COMMUNES. Sans `type=municipality`, la BAN renvoyait d'abord une rue dont le
// nom contenait la saisie, et la « commune » proposée prenait les coordonnées
// de cette rue. Clé de cache distincte : la même saisie, cherchée comme
// adresse, garde ses réponses.
async function passioGeoSuggest(query, limit, opts) {
  const q = String(query || "").trim();
  if (q.length < 3) return [];
  const communes = !!(opts && opts.communes);
  const key = "s:" + q.toLowerCase() + ":" + (limit || 6) + (communes ? ":c" : "");
  const hit = _geoCacheGet(key);
  if (hit !== undefined) return hit;

  let out = [];
  // ⚠️ UNE PANNE N'EST PAS UNE RÉPONSE VIDE (2026-11-27). `_geoFetchJson` rend
  // `null` sur toute panne (hors ligne, délai, statut d'erreur) : la liste vide
  // était pourtant mise en cache 7 jours, et la même saisie, réseau revenu,
  // répondait « Aucune ville trouvée » sans plus jamais interroger le
  // géocodeur. Seule une vraie réponse (même vide) des fournisseurs se cache.
  let echec = false;
  const ban = await _geoThrottle(() => _geoFetchJson(
    "https://api-adresse.data.gouv.fr/search/?limit=" + (limit || 6) + (communes ? "&type=municipality" : "") + "&q=" + encodeURIComponent(q)));
  if (ban === null) echec = true;
  if (ban && ban.features && ban.features.length) out = ban.features.map(_geoFromBan);

  if (!out.length) {
    const ph = await _geoThrottle(() => _geoFetchJson(
      "https://photon.komoot.io/api/?lang=fr&limit=" + (limit || 6) + "&q=" + encodeURIComponent(q)));
    if (ph === null) echec = true;
    if (ph && ph.features) out = ph.features.map(_geoFromPhoton);
  }

  out = out.filter(r => typeof r.lat === "number" && typeof r.lng === "number");
  if (out.length || !echec) _geoCacheSet(key, out);
  return out;
}

// Géocodage simple : le meilleur résultat, ou null.
async function passioGeocode(query) {
  const q = String(query || "").trim();
  if (!q) return null;
  const key = "g:" + q.toLowerCase();
  const hit = _geoCacheGet(key);
  if (hit !== undefined) return hit;
  const res = await passioGeoSuggest(q, 1);
  const best = res && res[0] ? res[0] : null;
  // « Introuvable » ne se cache que si la suggestion l'a établi (elle ne cache
  // pas une panne) : sinon on redemandera (2026-11-27).
  if (best || _geoCacheGet("s:" + q.toLowerCase() + ":1") !== undefined) _geoCacheSet(key, best);
  return best;
}

// Géocodage inverse : le vrai nom de la commune à ces coordonnées. Bien plus
// juste que « la plus proche des 200 villes du dictionnaire », qui annonçait
// Lyon à quelqu'un habitant à 60 km de Lyon.
async function passioReverseGeocode(lat, lng) {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  const key = "r:" + lat.toFixed(3) + "," + lng.toFixed(3);
  const hit = _geoCacheGet(key);
  if (hit !== undefined) return hit;

  let out = null;
  let echec = false;   // même règle que `passioGeoSuggest` : une panne ne se cache pas
  const ban = await _geoThrottle(() => _geoFetchJson(
    "https://api-adresse.data.gouv.fr/reverse/?lat=" + lat + "&lon=" + lng));
  if (ban === null) echec = true;
  if (ban && ban.features && ban.features[0]) out = _geoFromBan(ban.features[0]);

  if (!out || !out.city) {
    const ph = await _geoThrottle(() => _geoFetchJson(
      "https://photon.komoot.io/reverse?lang=fr&lat=" + lat + "&lon=" + lng));
    if (ph === null) echec = true;
    if (ph && ph.features && ph.features[0]) out = _geoFromPhoton(ph.features[0]);
  }
  if ((out && out.city) || !echec) _geoCacheSet(key, out);
  return out;
}

// Demande la position actuelle de l'utilisateur
// L'écran IRL est-il réellement affiché ? Sert à n'engager la géolocalisation
// que lorsque l'utilisateur y est (spec §10), et jamais pendant un rendu de fond.
function _irlEcranVisible() {
  try {
    var el = document.getElementById("screen-irl");
    return !!(el && el.classList.contains("active"));
  } catch (e) { return false; }
}

// ⚠️ UNE SECONDE CHANCE APRÈS UN REFUS OU UN DÉLAI (2026-11-27). Le repli
// d'échec pose Paris dans `irlUserLocation` : la garde « déjà obtenue » le
// prenait pour une vraie position, et plus aucun « Utiliser ma position » ne
// redemandait rien de la session — la personne autorisait la position dans son
// navigateur, retapait le bouton, et il ne se passait strictement rien. Une
// position EN ÉCHEC se redemande ; une demande déjà en vol ne se double pas.
let _irlGeoEnCours = false;
function requestUserLocation() {
  // SI DÉJÀ obtenue (une vraie position, pas le repli d'échec), ne pas redemander
  if (irlUserLocation && !irlUserLocationError) {
    _diag("[GEO] Position déjà obtenue: " + irlUserLocation.lat.toFixed(4) + ", " + irlUserLocation.lng.toFixed(4));
    return;
  }
  if (_irlGeoEnCours) return;

  if (!navigator.geolocation) {
    // Repli SIGNALÉ comme tel (2026-11-27) : sans `irlUserLocationError`, Paris
    // passait pour « Position actuelle » — distances et filtre comptés depuis
    // Paris pour une personne qui n'y est pas.
    _diag("[GEO] ❌ Géolocalisation non supportée → aucun point");
    irlUserLocation = { lat: 48.8566, lng: 2.3522 };
    irlUserLocationError = true;
    if (!window._geoRefusDit) {
      window._geoRefusDit = true;
      try { toast("Position indisponible sur cet appareil. Choisis ta ville dans « Où ? ».", "warning"); } catch (e) {}
    }
    updateIrlCityTitle();
    renderIRL();
    return;
  }

  _diag("[GEO] 📍 Demande position utilisateur...");
  _irlGeoEnCours = true;

  navigator.geolocation.getCurrentPosition(
    function(position) {
      _irlGeoEnCours = false;
      irlUserLocationError = false;
      irlUserLocation = {
        lat: position.coords.latitude,
        lng: position.coords.longitude
      };
      _diag("[GEO] ✅ Position obtenue: " + irlUserLocation.lat.toFixed(4) + ", " + irlUserLocation.lng.toFixed(4));
      _diag("[GEO] 📍 Précision: " + Math.round(position.coords.accuracy) + "m");

      // Affichage immédiat depuis le dictionnaire, puis nom exact de la commune
      // dès que le géocodage inverse (gratuit, mis en cache) répond.
      const cityName = getClosestCity(irlUserLocation.lat, irlUserLocation.lng);
      updateIrlCityTitle();
      _resolveUserCityName();
      _diag("[GEO] 🏙️ Ville détectée: " + cityName);

      renderIRL(); // Re-render avec la nouvelle position
    },
    function(error) {
      _irlGeoEnCours = false;
      _diag("[GEO] ❌ Erreur: " + (error && error.message));
      irlUserLocationError = true;
      // Point de repli INTERNE seulement : `irlUserLocationError` le marque, et
      // ni les distances, ni le filtre, ni l'épingle ne s'en servent
      // (`_irlAReferenceReelle`, 2026-11-27).
      irlUserLocation = { lat: 48.8566, lng: 2.3522 };
      // ⚠️ LE REPLI SE DIT (ROB-05, 2026-09-14) : l'écran titrait « Paris »
      // comme si c'était la position de la personne — résultats trompeurs pour
      // quiconque n'est pas en Île-de-France. Une fois par session pour une
      // demande implicite ; un geste explicite remet le drapeau (2026-11-27), et
      // le message dit la VRAIE cause : un refus ne se règle pas en réessayant.
      if (!window._geoRefusDit) {
        window._geoRefusDit = true;
        var refus = !!(error && error.code === 1);
        try {
          toast(refus
            ? "Position refusée. Autorise-la dans ton navigateur ou choisis ta ville dans « Où ? »."
            : "Position indisponible pour l'instant. Réessaie, ou choisis ta ville dans « Où ? ».", "warning"); /* IRL-C19 : le mot qui est à l'écran */
        } catch (e) {}
      }

      updateIrlCityTitle();

      renderIRL();
    },
    // 5 s ne suffisaient pas à un GPS froid : le délai tombait en échec muet
    // (2026-11-27). Une position d'il y a une minute vaut pour trouver une sortie.
    { timeout: 10000, maximumAge: 60000, enableHighAccuracy: false }
  );
}

// ⚠️ UNE VILLE DU DICTIONNAIRE, OU RIEN — JAMAIS UNE SOUS-CHAÎNE (2026-11-27).
// La « recherche partielle » prenait la première clé CONTENUE dans le nom tapé,
// ou qui le contenait : « Riom » et « Brioude » partaient à Rio de Janeiro
// (`rio`), « Limay » à Lima, « Venice » à Nice, « Mittelwihr » à Berlin
// (`mitte`), « Parisot » et « Lyons-la-Forêt » à Paris et Lyon — et comme ce
// dictionnaire passe AVANT le géocodage (`submitEvent`), le point faux partait
// en base : activité à 9 000 km sur la carte, hors de tout filtre de distance,
// pointage sur place impossible. Un point absent vaut mieux qu'un point faux :
// sans correspondance, `submitEvent` géocode l'adresse (BAN / Photon).
// Sont la même ville : la casse, les accents, tirets et apostrophes
// (« saint etienne », « St Malo »), et une PRÉCISION après le nom — un
// arrondissement, un code postal, « centre », ou ce qui suit une virgule
// (« Paris 11e », « Lyon 3ème », « Bordeaux centre », « Nice, France »).
// Pas un nom composé : « Tours-sur-Marne » n'est pas Tours.
function _cleVille(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[-'’_.]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^ste? /, function (m) { return m === "st " ? "saint " : "sainte "; });
}
let _villesParCle = null;
function cityToLatLng(city) {
  if (!city) return null;
  const brut = String(city).toLowerCase().trim();
  if (FRANCE_CITIES[brut]) return FRANCE_CITIES[brut];
  if (!_villesParCle) {
    _villesParCle = new Map();
    for (const k in FRANCE_CITIES) { const c = _cleVille(k); if (c && !_villesParCle.has(c)) _villesParCle.set(c, FRANCE_CITIES[k]); }
  }
  // Ce qui suit une virgule précise la ville, sans la changer.
  let cle = _cleVille(brut.split(",")[0]);
  if (_villesParCle.has(cle)) return _villesParCle.get(cle);
  // Arrondissement, code postal ou « centre » en fin de nom.
  cle = cle.replace(/( (\d{1,2}(er|e|eme)?( arrondissement)?|\d{5}|centre( ville)?|cedex( \d+)?))+$/, "");
  return (cle && _villesParCle.has(cle)) ? _villesParCle.get(cle) : null;
}

// « le havre » → « Le Havre » (l'ancienne capitalisation ne traitait que la
// première lettre : « Le havre », « Saint-étienne », « New york »…).
function _prettyCityName(key) {
  return String(key || "").split(/([ \-'])/).map(part =>
    /^[ \-']$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)
  ).join("");
}

// Liste de villes SANS doublons d'alias : le dictionnaire contient « nîmes » et
// « nimes », « québec » et « quebec », « boulogne » et « boulogne-billancourt »…
// → le sélecteur affichait deux fois la même ville. On dédoublonne par
// coordonnées en gardant le libellé le plus complet (accentué de préférence).
function _irlCityList() {
  if (window._irlCityListCache) return window._irlCityListCache;
  const byCoord = {};
  Object.keys(FRANCE_CITIES).forEach(key => {
    if (IRL_LIEUX_NON_COMMUNES.has(key)) return;
    const c = FRANCE_CITIES[key];
    const k = c[0].toFixed(3) + "," + c[1].toFixed(3);
    const prev = byCoord[k];
    const score = (/[àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ]/.test(key) ? 100 : 0) + key.length;
    if (!prev || score > prev.score) byCoord[k] = { id: key, score, coords: c };
  });
  window._irlCityListCache = Object.keys(byCoord).map(k => ({
    id: byCoord[k].id, name: _prettyCityName(byCoord[k].id), coords: byCoord[k].coords,
  })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return window._irlCityListCache;
}

// Nom RÉEL de la commune où se trouve l'utilisateur, résolu une fois puis mis en
// cache. `getClosestCity` (dictionnaire) reste le repli instantané et hors-ligne,
// mais il annonçait « Lyon » à quelqu'un vivant à 60 km de Lyon : ici on affiche
// sa vraie commune dès que la réponse arrive.
async function _resolveUserCityName() {
  if (!irlUserLocation) return;
  const r = await passioReverseGeocode(irlUserLocation.lat, irlUserLocation.lng);
  if (!r || !r.city) return;
  window._irlResolvedCity = r.city;
  updateIrlCityTitle();
}

// Trouver la ville la plus proche des coordonnées GPS
function getClosestCity(lat, lng) {
  if (!lat || !lng) return "France";

  let closestCity = "France";
  let closestDistance = Infinity;

  for (const cityName in FRANCE_CITIES) {
    if (IRL_LIEUX_NON_COMMUNES.has(cityName)) continue;
    const coords = FRANCE_CITIES[cityName];
    const dist = calculateDistance(lat, lng, coords[0], coords[1]);
    if (dist < closestDistance) {
      closestDistance = dist;
      closestCity = _prettyCityName(cityName);
    }
  }

  return closestCity;
}

// Mettre à jour le titre avec la ville (sélectionnée ou détectée)
function updateIrlCityTitle() {
  const titleEl = document.getElementById("irlUserCityName");
  if (!titleEl) return;

  let displayName = "ta position";
  if (irlSelectedCity) {
    displayName = irlSelectedCity.name;
  } else if (irlUserLocationError) {
    // Repli assumé, et dit comme tel : jamais « Paris » tout court (ROB-05).
    displayName = "Paris (par défaut)";
  } else if (irlUserLocation) {
    // Commune réelle (géocodage inverse) si déjà résolue, sinon repli dictionnaire.
    displayName = window._irlResolvedCity || getClosestCity(irlUserLocation.lat, irlUserLocation.lng);
  } else if (irlUserLocationError) {
    displayName = "Paris (approx)";
  }

  titleEl.textContent = displayName;
}

// ── Changer de lieu SIMPLEMENT (2026-10-23) ─────────────────────────────────
// Demande de Benjamin : « dans le filtre des rencontres, améliore le changement
// de ville et de lieu, il faut qu'on puisse changer simplement ». Constat : le
// sélecteur déroulait 200 villes par ordre alphabétique, la recherche butait
// sur les accents (« sete » ne trouvait pas Sète), rien ne disait quelle ville
// était choisie, et revenir à une ville déjà visitée obligeait à la retaper.
// Désormais : la position en tête, les villes RÉCENTES en un tap, une poignée
// de grandes villes tant qu'on n'a rien tapé, une recherche sans accents qui
// classe les débuts de nom d'abord, et Entrée choisit le premier résultat.
// Aucun moteur nouveau : tout finit dans `selectIrlCity` / `selectIrlGeoCity`.
//
// Les villes récentes sont une donnée de LIEU : la clé est dans
// `ACCOUNT_SCOPED_KEYS` (app-02), purgée avec le compte.
var IRL_VILLES_RECENTES_KEY = "passio_irl_villes_recentes_v1";
var IRL_VILLES_RECENTES_MAX = 5;
var IRL_VILLES_POPULAIRES = ["paris", "marseille", "lyon", "toulouse", "nice", "nantes",
  "montpellier", "strasbourg", "bordeaux", "lille", "rennes", "grenoble"];

function irlVillesRecentes() {
  try {
    var l = JSON.parse(localStorage.getItem(IRL_VILLES_RECENTES_KEY) || "[]");
    if (!Array.isArray(l)) return [];
    return l.filter(function (v) {
      return v && typeof v.name === "string" && v.name && isFinite(v.lat) && isFinite(v.lng);
    }).slice(0, IRL_VILLES_RECENTES_MAX);
  } catch (e) { return []; }
}

function _memoriserIrlVille(name, lat, lng) {
  if (!name || !isFinite(lat) || !isFinite(lng)) return;
  try {
    var n = _normIrlCityName(name);
    var l = irlVillesRecentes().filter(function (v) { return _normIrlCityName(v.name) !== n; });
    l.unshift({ name: String(name).slice(0, 80), lat: Number(lat), lng: Number(lng) });
    localStorage.setItem(IRL_VILLES_RECENTES_KEY, JSON.stringify(l.slice(0, IRL_VILLES_RECENTES_MAX)));
  } catch (e) { _diag("[IRL] villes récentes non mémorisées: " + (e && e.message)); }
}

// La VILLE DE RÉFÉRENCE choisie à la main survit à la session (2026-11-28,
// sujet 123) : après un rechargement, « Où ? » revenait à « Choisir une
// ville » et les distances disparaissaient. La position GPS, elle, n'est
// JAMAIS écrite : elle se redemande. La clé est dans `ACCOUNT_SCOPED_KEYS`
// (app-02, purgée à la déconnexion), et l'entrée porte son PROPRIÉTAIRE : un
// changement de compte sans purge (retour OAuth, `onAuthStateChange`) ne fait
// pas réapparaître la ville de l'autre compte.
var IRL_VILLE_REF_KEY = "passio_irl_ville_reference_v1";

function _irlVilleProprietaire() {
  try { return (typeof _uidEstUnCompte === "function" && _uidEstUnCompte()) ? String(MY_UID) : "visiteur"; }
  catch (e) { return "visiteur"; }
}

function _irlVilleEcrire(ville) {
  try {
    if (!ville) { localStorage.removeItem(IRL_VILLE_REF_KEY); return; }
    var c = ville.coords;
    if (!ville.name || !c || !isFinite(c[0]) || !isFinite(c[1])) return;
    localStorage.setItem(IRL_VILLE_REF_KEY, JSON.stringify({
      owner: _irlVilleProprietaire(), id: String(ville.id || "geo").slice(0, 40),
      name: String(ville.name).slice(0, 80), lat: Number(c[0]), lng: Number(c[1]),
    }));
  } catch (e) { _diag("[IRL] ville de référence non mémorisée: " + (e && e.message)); }
}

// Rétablit la ville du compte COURANT, une fois par compte. Appelée en tête de
// `renderIRL` et de `irlLieuReference` : le compte n'est pas encore connu au
// chargement du script, il l'est au premier rendu (ou au suivant).
function _irlVilleRestaurer() {
  var moi = _irlVilleProprietaire();
  if (window._irlVilleVuePour === moi) return;
  var premier = window._irlVilleVuePour === undefined;
  window._irlVilleVuePour = moi;
  // Le compte a CHANGÉ dans la session : la ville de l'autre compte part.
  if (!premier) irlSelectedCity = null;
  if (irlSelectedCity) return;
  try {
    var v = JSON.parse(localStorage.getItem(IRL_VILLE_REF_KEY) || "null");
    if (!v || v.owner !== moi || typeof v.name !== "string" || !v.name
        || !isFinite(v.lat) || !isFinite(v.lng)) return;
    irlSelectedCity = { id: String(v.id || "geo"), name: v.name, coords: [Number(v.lat), Number(v.lng)] };
  } catch (e) { /* entrée illisible : on repart sans ville */ }
}

// Un tap sur une ville récente (sélecteur ou carte « Où ? » de la page Filtre).
function choisirIrlVilleRecente(i) {
  var v = irlVillesRecentes()[i];
  if (v) selectIrlGeoCity(v.name, v.lat, v.lng);
}

// Commandes du sélecteur de ville, SANS gestionnaire dans le HTML (action 09 de
// l'audit de sécurité, 2026-12-27). Les boutons ne portent que des DONNÉES
// inertes (`data-irl-ville-cmd` + identifiant, nom, coordonnées), lues ici par
// `getAttribute` : un nom ponctué (« L'Haÿ-les-Roses ») ne traverse plus aucun
// parse JS. La commande est une valeur d'une liste FERMÉE, jamais du code.
function _irlCommandeVille(e) {
  const racine = e.currentTarget;
  const b = e.target && e.target.closest ? e.target.closest("[data-irl-ville-cmd]") : null;
  if (!b || !racine || !racine.contains(b)) return;
  const nom = b.getAttribute("data-irl-nom") || "";
  switch (b.getAttribute("data-irl-ville-cmd")) {
    case "position": useMyPositionForIrl(); break;
    case "recente": choisirIrlVilleRecente(parseInt(b.getAttribute("data-irl-recente"), 10)); break;
    case "ville": selectIrlCity(b.getAttribute("data-irl-ville-id") || "", nom); break;
    case "commune": selectIrlGeoCity(nom, Number(b.getAttribute("data-irl-lat")), Number(b.getAttribute("data-irl-lng"))); break;
    case "fermer": closeModal(); break;
  }
}
// `openModal` remplace tout le contenu de `#modalContent` : les racines reliées
// ici sont NEUVES à chaque ouverture, un écouteur par racine, jamais de doublon.
// La grille porte UN écouteur délégué, qui sert aussi les communes géocodées
// injectées plus tard dans `#irlCityRemote` (et le `.click()` d'Entrée).
function _irlRelierSelecteurVille() {
  const contenu = document.getElementById("modalContent");
  if (!contenu) return;
  contenu.querySelectorAll('.irl-ville-pos, #irlCityRecents, #irlCitiesGrid, [data-irl-ville-cmd="fermer"]').forEach(r => {
    if (r._irlVilleRelie) return;
    r._irlVilleRelie = true;
    r.addEventListener("click", _irlCommandeVille);
  });
}

// Sélecteur de ville pour IRL
function openIrlCitySelector() {
  const citiesList = _irlCityList();
  const courante = irlSelectedCity ? _normIrlCityName(irlSelectedCity.name) : "";
  const pin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>';
  const coche = (on) => on ? ' on" aria-pressed="true' : '" aria-pressed="false';

  let html = `
    <div class="modal-handle"></div>
    <div class="modal-title">Changer de lieu</div>
    <input type="search" class="input irl-ville-recherche" id="irlCitySearchInput" placeholder="Rechercher une ville ou une commune" autocomplete="off" enterkeyhint="search" aria-label="Rechercher une ville" />
    <button type="button" class="irl-ville-pos${coche(!irlSelectedCity)}" data-irl-ville-cmd="position">
      ${pin}<span><b>Utiliser ma position</b><small>${irlSelectedCity ? "Autour de moi" : "Lieu actuel"}</small></span>
    </button>
  `;

  const recentes = irlVillesRecentes();
  if (recentes.length) {
    html += `<div id="irlCityRecents"><div class="irl-ville-titre">Récentes</div><div class="irl-ville-chips">`
      + recentes.map((v, i) => `<button type="button" class="pill irl-ville-chip${coche(_normIrlCityName(v.name) === courante)}" data-irl-ville-cmd="recente" data-irl-recente="${i}">${escapeHtml(v.name)}</button>`).join("")
      + `</div></div>`;
  }

  html += `<div class="irl-ville-titre" id="irlCityListTitle">Grandes villes</div>
    <div id="irlCitiesGrid" class="irl-ville-grille">`;
  citiesList.forEach(city => {
    const norm = _normIrlCityName(city.name);
    const pop = IRL_VILLES_POPULAIRES.indexOf(city.id) > -1;
    html += `<button type="button" class="pill irl-ville-btn${coche(norm === courante)}" data-localcity="1" data-norm="${escapeHtml(norm)}"${pop ? ' data-pop="1"' : ' style="display:none"'} data-irl-ville-cmd="ville" data-irl-ville-id="${escapeHtml(city.id)}" data-irl-nom="${escapeHtml(city.name)}">${escapeHtml(city.name)}</button>`;
  });
  html += `
      <div id="irlCityRemote" style="display:contents;"></div>
    </div>
    <div id="irlCityEmpty" class="irl-ville-vide" style="display:none;"></div>
    <button class="btn secondary block" style="margin-top:12px;" data-irl-ville-cmd="fermer">Fermer</button>
  `;

  openModal(html);
  _irlRelierSelecteurVille();

  // Filtre en temps réel sur le dictionnaire local (instantané), COMPLÉTÉ par une
  // recherche géocodée : le dictionnaire ne contient que ~200 villes, une commune
  // absente était donc introuvable alors qu'elle est parfaitement géocodable.
  const searchInput = document.getElementById("irlCitySearchInput");
  const citiesGrid = document.getElementById("irlCitiesGrid");
  if (!searchInput || !citiesGrid) return;
  const titre = document.getElementById("irlCityListTitle");
  const recentsBox = document.getElementById("irlCityRecents");
  const vide = document.getElementById("irlCityEmpty");
  const MAX_LOCAUX = 30;
  let remoteT;

  const montrerVide = (txt) => {
    if (!vide) return;
    vide.textContent = txt || "";
    vide.style.display = txt ? "block" : "none";
  };

  searchInput.addEventListener("input", () => {
    const query = _normIrlCityName(searchInput.value);
    let localHits = 0;
    citiesGrid.querySelectorAll("button[data-localcity]").forEach(btn => {
      const norm = btn.getAttribute("data-norm") || "";
      let show;
      if (!query) {
        show = btn.hasAttribute("data-pop");
        btn.style.order = "";
      } else {
        const debut = norm.indexOf(query) === 0 || norm.indexOf(" " + query) > -1;
        show = norm.indexOf(query) > -1 && localHits < MAX_LOCAUX;
        // Les débuts de nom d'abord : « nan » → Nancy, Nanterre, Nantes avant
        // « Saint-Nazaire ». `order` réordonne la grille sans toucher au DOM.
        btn.style.order = debut ? "0" : "1";
      }
      btn.style.display = show ? "" : "none";
      if (show) localHits++;
    });
    if (titre) titre.textContent = query ? "Résultats" : "Grandes villes";
    if (recentsBox) recentsBox.style.display = query ? "none" : "";
    const remoteBox = document.getElementById("irlCityRemote");
    if (remoteBox) remoteBox.innerHTML = "";
    clearTimeout(remoteT);
    if (!query) { montrerVide(""); return; }
    if (searchInput.value.trim().length < 3) {
      montrerVide(localHits ? "" : "Continue à taper pour chercher une commune…");
      return;
    }
    montrerVide(localHits ? "" : "Recherche des communes…");
    const brut = searchInput.value.trim();
    remoteT = setTimeout(async () => {
      let res = [];
      try { res = await passioGeoSuggest(brut, 6, { communes: true }); } catch (e) { res = []; }
      const box = document.getElementById("irlCityRemote");
      if (!box || searchInput.value.trim() !== brut) return;
      // On ne propose que des communes, et pas celles déjà listées localement.
      const seen = new Set();
      const toutes = (res || []).filter(r => {
        const c = (r.city || "").toLowerCase();
        if (!c || seen.has(c) || FRANCE_CITIES[c]) return false;
        seen.add(c);
        return true;
      });
      // LOT-36 (audit UX/UI du 2026-11-10, IRL-C18) : « Grenoble » ramenait aussi
      // Le Boupère, Arcisses, Aulnay-sous-Bois — des communes dont une RUE ou un
      // lieu-dit porte le nom. Seules restent celles dont le NOM contient la
      // saisie. Si aucune ne la contient et que rien n'est trouvé localement, on
      // garde la réponse du géocodeur : c'est sans doute une faute de frappe.
      const contenant = toutes.filter(r => _normIrlCityName(r.city).indexOf(query) > -1);
      const cities = (contenant.length || localHits) ? contenant : toutes;
      if (!cities.length) {
        montrerVide(localHits ? "" : "Aucune ville trouvée pour « " + brut + " ».");
        return;
      }
      montrerVide("");
      box.innerHTML = '<div class="irl-ville-titre" style="grid-column:1/-1;order:2;">Autres communes</div>'
        + cities.map(c => `<button type="button" class="pill irl-ville-btn" style="order:2;"
            data-irl-ville-cmd="commune" data-irl-nom="${escapeHtml(c.city)}" data-irl-lat="${Number(c.lat)}" data-irl-lng="${Number(c.lng)}">${escapeHtml(c.city)}</button>`).join("");
    }, 320);
  });

  // Entrée = le premier résultat affiché (dans l'ordre VISUEL, `order` compris).
  searchInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    // Champ vide : Entrée ne choisit RIEN (2026-11-27). Elle prenait la première
    // des « grandes villes » affichées par défaut — Bordeaux, par ordre
    // alphabétique — et fermait la feuille.
    if (!_normIrlCityName(searchInput.value)) return;
    const visibles = [...citiesGrid.querySelectorAll("button")]
      .filter(b => b.style.display !== "none" && b.offsetParent !== null)
      .sort((a, b) => (parseInt(a.style.order || "0", 10) - parseInt(b.style.order || "0", 10)));
    if (visibles[0]) visibles[0].click();
  });
  // Espace active un bouton au relâchement. Garder la cible choisie pendant
  // l’ouverture, même si les 100 ms expirent alors que la touche est enfoncée.
  const focusOuverture = document.activeElement;
  setTimeout(() => {
    if (document.activeElement !== focusOuverture) return;
    if (document.querySelector("#modalBackdrop.active #modalContent #irlCitySearchInput") !== searchInput) return;
    searchInput.focus();
  }, 100);
}

// Sélection d'une commune trouvée par géocodage (hors dictionnaire local).
function selectIrlGeoCity(name, lat, lng) {
  irlSelectedCity = { id: "geo", name: name, coords: [lat, lng] };
  _memoriserIrlVille(name, lat, lng);
  _irlVilleEcrire(irlSelectedCity);
  _diag("[IRL] 🏙️ Ville géocodée: " + name);
  updateIrlCityTitle();
  closeModal();
  renderIRL();
  toast("Autour de " + name);
}

// Sélectionner une ville spécifique
function selectIrlCity(cityId, cityName) {
  irlSelectedCity = {
    id: cityId,
    name: cityName,
    coords: FRANCE_CITIES[cityId]
  };
  if (irlSelectedCity.coords) _memoriserIrlVille(cityName, irlSelectedCity.coords[0], irlSelectedCity.coords[1]);
  _irlVilleEcrire(irlSelectedCity);
  _diag("[IRL] 🏙️ Ville sélectionnée: " + cityName);
  updateIrlCityTitle();
  closeModal();
  renderIRL();
  toast("Autour de " + cityName);
}

// Geste EXPLICITE « Utiliser ma position » du sélecteur de ville (§2 du lot
// UI-7). C'est le seul endroit de « Rencontrer » qui déclenche la
// géolocalisation, et il ne se déclenche que sur un tap : l'écran, lui, ne
// demande JAMAIS la position tout seul (UI-4A0 arme `_passioIrlSkipGeoOnce`
// avant chaque rendu). On ne duplique aucun moteur : on retire la ville
// choisie, puis on appelle `requestUserLocation()`, qui rafraîchit lui-même le
// titre et relance `renderIRL()` quand la position arrive.
function useMyPositionForIrl() {
  clearIrlCitySelection();
  // Un geste explicite redit l'échec (2026-11-27) : sans quoi le second tap,
  // après un premier refus, restait parfaitement muet.
  window._geoRefusDit = false;
  try {
    if (typeof requestUserLocation === "function") requestUserLocation();
  } catch (e) { _diag("[GEO] ❌ demande explicite: " + (e && e.message)); }
}

// Revenir à ta position
function clearIrlCitySelection() {
  irlSelectedCity = null;
  _irlVilleEcrire(null);   // effacer la ville l'efface aussi du stockage (sujet 123)
  _diag("[IRL] 🗺️ Retour à ta position");
  updateIrlCityTitle();
  closeModal();
  renderIRL();
}

// Commandes des bulles de la carte, SANS gestionnaire dans le HTML (action 09
// de l'audit de sécurité, 2026-12-27). MapLibre pose chaque bulle dans le
// conteneur de la carte (`#irlMap`), la retire à la fermeture, la réinsère à
// l'ouverture, et `updateIrlMapMarkers` reconstruit marqueurs et bulles quand
// la signature change : un écouteur posé sur un nœud de bulle serait perdu ou
// doublé. Les écouteurs sont donc DÉLÉGUÉS, posés UNE fois sur le conteneur,
// qui survit à toutes ces recréations. Les éléments ne portent que des données
// inertes (`data-irl-carte-cmd` d'une liste fermée, identifiant, nom, coordonnées).
function _irlCommandeCarte(e) {
  const racine = e.currentTarget;
  const b = e.target && e.target.closest ? e.target.closest("[data-irl-carte-cmd]") : null;
  if (!b || !racine || !racine.contains(b)) return;
  switch (b.getAttribute("data-irl-carte-cmd")) {
    case "ma-position": resetToUserLocation(); break;
    case "chercher": geocodeIrlAddress(); break;
    case "adresse":
      selectIrlAddressSuggestion(b.getAttribute("data-irl-nom") || "",
        Number(b.getAttribute("data-irl-lat")), Number(b.getAttribute("data-irl-lng")));
      break;
    // Marqueur SEUL (« Voir l'activité ») ou ligne d'un marqueur GROUPÉ : même
    // fiche, `data-irl-marqueur` ne sert qu'à les distinguer.
    case "activite": openEventDetails(b.getAttribute("data-irl-event") || ""); break;
  }
}
function _irlRelierCarte(conteneur) {
  if (!conteneur || conteneur._irlCarteRelie) return;
  conteneur._irlCarteRelie = true;
  conteneur.addEventListener("click", _irlCommandeCarte);
  const champAdresse = (e) => (e.target && e.target.id === "irlAddressInput" && conteneur.contains(e.target)) ? e.target : null;
  conteneur.addEventListener("input", (e) => {
    const champ = champAdresse(e);
    if (champ) searchIrlAddressSuggestions(champ.value);
  });
  conteneur.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !champAdresse(e)) return;
    e.preventDefault();
    geocodeIrlAddress();
  });
  // Survol d'une suggestion : même effet que les anciens onmouseover/onmouseout.
  const suggestion = (e) => {
    const s = e.target && e.target.closest ? e.target.closest('[data-irl-carte-cmd="adresse"]') : null;
    return s && conteneur.contains(s) ? s : null;
  };
  conteneur.addEventListener("mouseover", (e) => { const s = suggestion(e); if (s) s.style.background = "#f5f5f5"; });
  conteneur.addEventListener("mouseout", (e) => { const s = suggestion(e); if (s) s.style.background = "transparent"; });
}

let irlMap = null;
let irlMarkersLayer = null;
let irlMapInitialized = false;
let irlMarkersAddedOnce = false;

function initIrlMap() {
  // Appliquer l'état peek mémorisé AVANT tout (défaut replié = content-first).
  _syncIrlMapPeek();
  if (irlMap) {
    // Déjà initialisée, on force juste un redraw au cas où la taille du conteneur ait changé
    setTimeout(() => irlMap.invalidateSize(), 60);
    return;
  }
  const el = document.getElementById("irlMap");
  if (!el) return;
  if (typeof L === "undefined") {
    ensureLeaflet()
      .then(function(){ initIrlMap(); if (typeof updateIrlMapMarkers === "function") updateIrlMapMarkers(); })
      // Repli lisible : sans WebGL (vieil appareil, accélération désactivée) la
      // carte ne peut pas s'afficher — la LISTE reste parfaitement utilisable,
      // il faut juste le dire au lieu de laisser un cadre vide.
      .catch(function(){
        // Deux causes, deux messages (2026-11-27) : sans WebGL c'est l'appareil ;
        // sinon c'est le chargement (réseau), et un second essai suffit —
        // `ensureLeaflet` n'est plus figée sur son premier échec.
        var appareil = typeof passioMapSupported === "function" && !passioMapSupported();
        if (appareil) {
          el.innerHTML = '<div class="irl-map-fallback">La carte n\'est pas disponible sur cet appareil.<br/>'
            + 'La liste des activités ci-dessous fonctionne normalement.</div>';
          return;
        }
        el.innerHTML = '<div class="irl-map-fallback irl-map-echec" role="status">La carte n\'a pas pu se charger (connexion ?).<br/>'
          + 'La liste des activités ci-dessous fonctionne normalement.<br/>'
          + '<button type="button" class="btn small ghost irl-map-reessayer">Réessayer</button></div>';
        var b = el.querySelector(".irl-map-reessayer");
        if (b) b.addEventListener("click", function (ev) {
          ev.stopPropagation();
          el.innerHTML = "";
          window._irlMapSig = null;
          initIrlMap();
        });
      });
    return;
  }
  // Un message d'échec de chargement laissé par un essai précédent part.
  try { var _echecAvant = el.querySelector(".irl-map-echec"); if (_echecAvant) _echecAvant.remove(); } catch (e) {}
  // Vue initiale : centre de la France, zoom 5.5 → on voit tout le pays
  irlMap = L.map(el, { zoomControl: true, attributionControl: true })
    .setView([46.6, 2.5], 5.7);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19,
  }).addTo(irlMap);
  irlMarkersLayer = L.layerGroup().addTo(irlMap);
  _irlRelierCarte(el);
  // LOT-36 (audit UX/UI du 2026-11-10, IRL-C15) : tuiles refusées (réseau
  // faible, service du fond de carte indisponible) → un fond gris uni, sans un
  // mot. La carte le dit, et renvoie à la liste ; le message part dès qu'une
  // tuile arrive.
  if (typeof irlMap.surEchecFond === "function") {
    irlMap.surEchecFond(function (echec) {
      var msg = el.querySelector(".irl-map-tuiles");
      if (!echec) { if (msg) msg.remove(); return; }
      if (msg) return;
      msg = document.createElement("div");
      msg.className = "irl-map-fallback irl-map-tuiles";
      msg.setAttribute("role", "status");
      msg.textContent = "Le fond de carte ne charge pas (connexion ?). Les activités restent dans la liste ci-dessous.";
      el.appendChild(msg);
    });
  }
  // Minimal delay pour laisser le DOM se stabiliser
  setTimeout(() => irlMap.invalidateSize(), 10);
  // Flag pour tracer la première initialisation
  irlMapInitialized = true;
}

// Revenir à la position GPS actuelle de l'utilisateur
function resetToUserLocation() {
  irlSelectedCity = null;
  _irlVilleEcrire(null);
  _diag("[IRL] 🗺️ Retour à ta position actuelle");
  updateIrlCityTitle();
  if (irlMap) irlMap.closePopup();
  renderIRL();
  // Geste explicite : c'est lui qui demande la position, plus le rendu
  // (2026-11-27, plus aucune demande implicite dans `renderIRL`).
  if (!irlUserLocation || irlUserLocationError) {
    window._geoRefusDit = false;
    requestUserLocation();
    return;
  }
  toast("Position actuelle");
}

// Rechercher les suggestions d'adresses en temps réel
let irlAddressSearchTimeout;
async function searchIrlAddressSuggestions(query) {
  const suggestionsDiv = document.getElementById("irlAddressSuggestions");
  if (!suggestionsDiv) return;

  // Effacer le timeout précédent
  clearTimeout(irlAddressSearchTimeout);

  // Si le texte est trop court, ne rien faire
  if (!query || query.trim().length < 3) {
    suggestionsDiv.style.display = "none";
    return;
  }

  // Attendre 300ms avant de faire la requête (pour éviter trop d'appels)
  irlAddressSearchTimeout = setTimeout(async () => {
    const results = await passioGeoSuggest(query, 8);
    if (!results.length) { suggestionsDiv.style.display = "none"; return; }

    // ⚠️ Les libellés viennent d'un service TIERS : ils sont échappés pour le
    // HTML (escapeHtml), y compris dans les attributs de DONNÉES que lit
    // l'écouteur délégué de la carte (`_irlCommandeCarte`) — plus d'onclick
    // (action 09, 2026-12-27). Un lieu ponctué (« Saint-Michel-l'Observatoire »)
    // revient intact par `getAttribute`, et une donnée hostile reste du texte.
    // `role` + `tabindex` : la suggestion reste tabulable, et le délégué clavier
    // d'app-08 l'active à Entrée/Espace (DEV-02), comme quand elle portait onclick.
    suggestionsDiv.innerHTML = results.map(r => {
      const name = r.name || r.label || "";
      const sub = [r.postcode, r.city, r.context].filter(Boolean).join(" · ");
      return `
        <div role="button" tabindex="0" data-irl-carte-cmd="adresse" data-irl-nom="${escapeHtml(name)}" data-irl-lat="${Number(r.lat)}" data-irl-lng="${Number(r.lng)}" style="padding:8px 10px;border-bottom:1px solid #eee;cursor:pointer;font-size:12px;transition:background 0.2s;">
          <div style="font-weight:500;color:#333;">${escapeHtml(name)}</div>
          <div style="font-size:11px;color:#888;">${escapeHtml(sub.slice(0, 60))}</div>
        </div>`;
    }).join("");
    suggestionsDiv.style.display = "block";
  }, 300);
}

// Sélectionner une adresse suggérée
function selectIrlAddressSuggestion(name, lat, lng) {
  const input = document.getElementById("irlAddressInput");
  if (input) {
    input.value = name;
  }

  const suggestionsDiv = document.getElementById("irlAddressSuggestions");
  if (suggestionsDiv) {
    suggestionsDiv.style.display = "none";
  }

  // Mettre à jour la position
  irlSelectedCity = {
    id: "custom",
    name: name,
    coords: [lat, lng]
  };

  _diag("[GEO] ✅ Adresse sélectionnée: " + name);

  // Fermer le popup
  if (irlMap) irlMap.closePopup();

  // Re-render
  renderIRL();

  toast("Autour de " + name);
}

// Géocoder une adresse et mettre à jour la position
async function geocodeIrlAddress() {
  const input = document.getElementById("irlAddressInput");
  if (!input || !input.value.trim()) {
    toast("Entrez une adresse");
    return;
  }

  const address = input.value.trim();
  _diag("[GEO] 🔍 Géocodage de: " + address);

  const result = await passioGeocode(address);
  if (!result) {
    toast("Adresse non trouvée");
    _diag("[GEO] ❌ Adresse non trouvée: " + address);
    return;
  }

  irlSelectedCity = {
    id: "custom",
    name: result.city || result.name || address,
    coords: [result.lat, result.lng],
  };
  _diag("[GEO] ✅ Position trouvée: " + irlSelectedCity.name);

  if (irlMap) irlMap.closePopup();
  renderIRL();
  toast("Autour de " + irlSelectedCity.name);
}

function updateIrlMapMarkers() {
  if (!irlMap || !irlMarkersLayer) return;

  // ⚠️ Rien ne doit bouger sur la carte quand l'utilisateur like, commente ou
  // rejoint un événement : renderIRL() est rappelée à chaque interaction et
  // reconstruisait TOUS les marqueurs + refaisait un fitBounds → la vue sautait
  // et le zoom manuel était perdu à chaque clic. On ne reconstruit que si
  // l'ensemble filtré a réellement changé. (Corrigé le 2026-07-21.)
  var _filteredNow = _filterIrlEvents(allEvents());
  // ⚠️ CE QUE LE MARQUEUR MONTRE entre dans la signature (2026-11-27) : titre,
  // date, heure, point, ville, passion, emoji. Avec les seuls ids, une activité
  // modifiée (nouveau titre, nouveau lieu) gardait sur la carte son ancien
  // marqueur et son ancienne bulle tant que le jeu d'ids ne bougeait pas. Les
  // likes, commentaires et inscrits n'y entrent PAS : c'est l'objectif du
  // 2026-07-21 ci-dessus (ne rien recadrer à chaque interaction).
  var _sig = _filteredNow.map(function(e) {
    var ll = eventLatLng(e);
    return [e.id, e.title, e.date, e.time, ll ? ll.join(";") : "", e.city, e.passion, e.emoji].join("~");
  }).join(",")
    + "|" + (irlSelectedCity ? irlSelectedCity.name : "")
    + "|" + (irlUserLocation ? irlUserLocation.lat.toFixed(3) + "," + irlUserLocation.lng.toFixed(3) : "")
    + "|" + (_irlAReferenceReelle() ? "ref" : "");
  if (_sig === window._irlMapSig) return;
  var _isFirstDraw = !window._irlMapSig;
  // ⚠️ La signature n'est posée qu'une fois la construction FINIE (2026-11-27) :
  // posée avant, une exception en cours de boucle laissait une carte partielle
  // que plus aucun rendu ne reconstruisait.
  window._irlMapSig = null;

  irlMarkersLayer.clearLayers();

  // Ajouter un marqueur pour la position actuelle — seulement s'il en existe une
  // RÉELLE (2026-11-27) : après un refus, l'épingle se posait sur le repli Paris,
  // titrée « Paris », avec « ← Ma position actuelle ».
  var refLoc = null;
  var locLabel = "";
  if (irlSelectedCity) {
    refLoc = { lat: irlSelectedCity.coords[0], lng: irlSelectedCity.coords[1] };
    locLabel = irlSelectedCity.name;
  } else if (irlUserLocation && _irlAReferenceReelle()) {
    refLoc = irlUserLocation;
    locLabel = getClosestCity(irlUserLocation.lat, irlUserLocation.lng);
  }

  if (refLoc) {
    const userIcon = L.divIcon({
      className: "",
      html: `<div style="font-size:32px;line-height:1;cursor:pointer;text-shadow:0 1px 3px rgba(0,0,0,0.3);">📍</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 32],
      popupAnchor: [0, -32],
    });
    const userMarker = L.marker([refLoc.lat, refLoc.lng], { icon: userIcon }).addTo(irlMarkersLayer);
    userMarker.bindPopup(`
      <div style="min-width:240px;padding:10px;">
        <div style="font-weight:600;text-align:center;margin-bottom:8px;font-size:13px;line-height:1.4;">${escapeHtml(locLabel)}</div>
        <button data-irl-carte-cmd="ma-position" style="width:100%;padding:4px 8px;border:none;background:transparent;color:#7c3aed;font-size:11px;text-decoration:underline;cursor:pointer;margin-bottom:12px;">
          ← Ma position actuelle
        </button>
        <div style="margin-bottom:10px;">
          <input type="text" id="irlAddressInput" placeholder="Chercher une adresse..." style="width:100%;padding:8px;border-radius:6px;border:1px solid #ddd;font-size:16px;box-sizing:border-box;"/>
          <div id="irlAddressSuggestions" style="margin-top:6px;max-height:200px;overflow-y:auto;border:1px solid #eee;border-radius:6px;background:#fff;display:none;"></div>
        </div>
        <button data-irl-carte-cmd="chercher" style="width:100%;padding:8px;border-radius:6px;border:none;background:#7c3aed;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">
          Chercher
        </button>
      </div>
    `);
    // ⚠️ Écouteurs DÉLÉGUÉS sur le conteneur de la carte (`_irlRelierCarte`),
    // plus dans un setTimeout (2026-11-27) ni dans le HTML (action 09,
    // 2026-12-27) : la bulle n'entre dans le document qu'à son ouverture, et
    // MapLibre la retire/réinsère à chaque fois — le champ était introuvable
    // 100 ms après la construction des marqueurs, ni suggestions ni Entrée.
  }

  // Même filtrage que la liste (helper partagé) → carte et liste cohérentes.
  var filtered = _filteredNow;

  const points = [];
  // LOT-36 (audit UX/UI du 2026-11-10, IRL-C15) : six activités au même lieu
  // (une ville géocodée à sa mairie, un même local) donnaient six marqueurs
  // empilés, impossibles à toucher séparément — le micro-décalage ne les
  // écartait que de quelques mètres. Les activités d'un même point sont
  // regroupées en UNE pastille qui dit leur nombre ; sa bulle les liste toutes.
  // Zoomer n'aurait rien séparé : elles partagent le même point.
  // ⚠️ « DANS CE SECTEUR », PAS « À CET ENDROIT » (2026-11-27) : la base arrondit
  // les coordonnées à 0,01° (~1 km), deux lieux distants de 800 m y deviennent
  // le même point — la pastille ne sait pas qu'ils sont au même endroit.
  const lieux = new Map();
  filtered.forEach(ev => {
    const ll = eventLatLng(ev);
    if (!ll) return;
    const cle = Number(ll[0]).toFixed(3) + "," + Number(ll[1]).toFixed(3);
    if (!lieux.has(cle)) lieux.set(cle, { ll, evs: [] });
    lieux.get(cle).evs.push(ev);
  });
  lieux.forEach(({ ll, evs }) => {
    if (evs.length > 1) {
      const icone = L.divIcon({
        className: "passio-marker-wrap",
        html: `<div class="passio-marker passio-marker-groupe" aria-label="${evs.length} activités dans ce secteur">${evs.length}</div>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
        popupAnchor: [0, -18],
      });
      const mg = L.marker([ll[0], ll[1]], { icon: icone }).addTo(irlMarkersLayer);
      // La bulle GROUPÉE dit aussi qu'une activité est un exemple (2026-11-27),
      // comme la bulle d'un marqueur seul (LOT-5) : elle listait « Session
      // escalade nocturne » comme une vraie sortie.
      const _exG = evs.map(ev => { try { return !!(window.PassioFirstRun && PassioFirstRun.masquerChiffresDemo(ev)); } catch (e) { return false; } });
      const _tousEx = _exG.every(Boolean);
      mg.bindPopup(`
        <div class="irl-popup-title">${evs.length} ${_tousEx ? "exemples" : "activités"} dans ce secteur</div>
        <div class="irl-popup-liste">${evs.map((ev, i) => {
          const dd = fmtEventDate(ev.date);
          const pp = passionById(ev.passion) || { emoji: "📍", label: "" };
          return `<button type="button" class="irl-popup-ligne" data-irl-carte-cmd="activite" data-irl-marqueur="groupe" data-irl-event="${escapeHtml(ev.id)}">
            <span class="irl-popup-ligne-titre">${escapeHtml(ev.title || "Activité")}</span>
            <span class="irl-popup-ligne-meta">${_exG[i] ? "Exemple · " : ""}${escapeHtml(pp.label || "")} · ${dd.day} ${dd.month} à ${_eventTimeLabel(ev)}</span>
          </button>`;
        }).join("")}</div>
      `);
      points.push([ll[0], ll[1]]);
      return;
    }
    const ev = evs[0];
    // Micro-jitter DÉTERMINISTE basé sur l'id (±0,001°, ~100 m) : bien en deçà de
    // l'arrondi serveur à 0,01°, il ne fait qu'écarter deux marqueurs voisins.
    const h = String(ev.id || "").split("").reduce((s, c) => s + c.charCodeAt(0), 0);
    const lat = ll[0] + (((h * 13) % 100) / 50000 - 0.001);
    const lng = ll[1] + (((h * 23) % 100) / 50000 - 0.001);
    const passion = passionById(ev.passion) || { emoji: "📍", label: "" };
    // ⚠️ `events.emoji` est une colonne TEXTE écrite par l'auteur de l'activité
    // (aucune contrainte serveur) et lue par tout le monde : c'est du contenu
    // d'AUTRUI, et le shim pose `icon.html` dans `innerHTML`. C'était le seul
    // site de l'app où un emoji d'activité n'était pas échappé — un
    // `<img onerror>` fourni comme emoji s'exécutait chez quiconque ouvrait la
    // carte (audit 2026-11-02, B-01). Même règle que `_emojiSur` : borner, puis
    // échapper. Verrou : tests/e2e/audit-2026-11-xss-marqueur.spec.js.
    const emojiMarqueur = ev.emoji ? _emojiBorne(ev.emoji) : (passion.emoji || "📍");
    const icon = L.divIcon({
      className: "passio-marker-wrap",
      html: `<div class="passio-marker">${escapeHtml(emojiMarqueur)}</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -16],
    });
    const m = L.marker([lat, lng], { icon }).addTo(irlMarkersLayer);
    const d = fmtEventDate(ev.date);
    const dk = _eventDistanceKm(ev);
    // LOT-5 (IRL-C01) : la bulle d'une activité d'exemple le dit aussi.
    let _exPop = false;
    try { _exPop = !!(window.PassioFirstRun && PassioFirstRun.masquerChiffresDemo(ev)); } catch (e) {}
    m.bindPopup(`
      ${_exPop ? '<div class="irl-popup-exemple">Activité d\'exemple · pas d\'inscription</div>' : ""}
      <div class="irl-popup-title">${escapeHtml(ev.title || "Activité")}</div>
      <div class="irl-popup-meta">${escapeHtml(passion.emoji || "")} ${escapeHtml(passion.label || "")} · ${escapeHtml(ev.city || "")} · ${d.day} ${d.month} à ${_eventTimeLabel(ev)}${dk != null && dk < 20000 ? " · " + _fmtDistance(dk) : ""}</div>
      <button class="irl-popup-btn" data-irl-carte-cmd="activite" data-irl-marqueur="seul" data-irl-event="${escapeHtml(ev.id)}">Voir l'activité</button>
    `);
    points.push([lat, lng]);
  });

  // Auto-zoom. ⚠️ NE PAS cadrer sur TOUS les marqueurs : depuis que l'écran
  // n'est plus pré-filtré sur les passions de l'utilisateur, la liste contient
  // aussi des événements à Tokyo ou Rio → fitBounds ouvrait la carte au niveau
  // MONDIAL (zoom 1,5), inutilisable pour trouver ce qui se passe à côté. On
  // cadre donc sur les marqueurs PROCHES du point de référence, et on ne
  // s'élargit que s'il n'y en a aucun.
  const IRL_MAP_LOCAL_KM = 150;
  // Construction finie : la signature peut être posée (voir plus haut).
  window._irlMapSig = _sig;
  setTimeout(() => {
    // Sans référence RÉELLE, pas de cadrage « autour de Paris » (2026-11-27) :
    // la vue générale de la France, que la personne recentre en choisissant sa
    // ville.
    if (!_irlAReferenceReelle()) {
      irlMap.setView([46.6, 2.5], 5.7);
      if (irlMap) irlMap.invalidateSize();
      return;
    }
    const ref = _irlReferenceLoc();
    const near = points.filter(p => calculateDistance(ref.lat, ref.lng, p[0], p[1]) <= IRL_MAP_LOCAL_KM);
    if (near.length > 1) {
      irlMap.fitBounds(L.latLngBounds(near), { padding: [40, 40], maxZoom: 11 });
    } else if (near.length === 1) {
      irlMap.setView(near[0], 11);
    } else if (points.length > 0) {
      // Rien à proximité : on reste centré sur la zone de référence à une
      // échelle régionale, plutôt que de sauter à l'autre bout du monde.
      irlMap.setView([ref.lat, ref.lng], 8);
    } else if (irlSelectedCity) {
      // Pas de marqueurs mais une ville sélectionnée : centrer sur cette ville
      irlMap.setView([irlSelectedCity.coords[0], irlSelectedCity.coords[1]], 9);
    } else if (irlUserLocation) {
      // Pas de marqueurs mais position GPS : centrer sur la position
      irlMap.setView([irlUserLocation.lat, irlUserLocation.lng], 9);
    } else {
      // Aucune position : vue générale de la France
      irlMap.setView([46.6, 2.5], 5.7);
    }
    // Forcer le redraw de la carte
    if (irlMap) irlMap.invalidateSize();
  }, 100);
}

function toggleIrlMapFullscreen() {
  const wrap = document.getElementById("irlMapWrap");
  if (!wrap) return;
  const passeEnPleinEcran = !wrap.classList.contains("fullscreen");
  wrap.classList.toggle("fullscreen");
  // En plein écran la carte est `position: fixed; inset: 0; z-index: 9000` :
  // elle recouvre TOUT. Sans entrée d'historique, le geste de retour de l'iPhone
  // ne la refermait pas — il quittait l'application, carte encore à l'écran.
  if (passeEnPleinEcran) {
    if (typeof pushOverlayHistory === "function") pushOverlayHistory("map", "#carte");
  } else if (typeof releaseOverlayHistory === "function") {
    releaseOverlayHistory();
  }
  majBoutonPleinEcranCarte();
  // Laisse Leaflet s'adapter à la nouvelle taille
  setTimeout(() => { if (irlMap) irlMap.invalidateSize(); }, 320);
}

// LOT-19 (audit UX/UI du 2026-11-10, IRL-C10) : en plein écran, la seule sortie
// était l'icône d'entrée, sans libellé. Le bouton dit maintenant « Fermer la
// carte » (texte visible, nom accessible) ; appelé par les chemins qui entrent
// ou sortent du plein écran (bouton, retour, Échap — ces deux derniers passent
// par `toggleIrlMapFullscreen`). Un changement d'écran par une porte extérieure
// (notification, lien) sort du plein écran dans `goTo` (2026-11-27).
function majBoutonPleinEcranCarte() {
  try {
    var wrap = document.getElementById("irlMapWrap");
    var btn = document.getElementById("irlMapExpandBtn");
    if (!wrap || !btn) return;
    var plein = wrap.classList.contains("fullscreen");
    btn.setAttribute("aria-label", plein ? "Fermer la carte" : "Carte en plein écran");
    btn.setAttribute("title", plein ? "Fermer la carte" : "Carte en plein écran");
  } catch (e) {}
}

// Déplier / replier la carte (« peek » content-first). État mémorisé.
function toggleIrlMapPeek() {
  const wrap = document.getElementById("irlMapWrap");
  if (!wrap) return;
  const nowPeek = wrap.classList.toggle("peek");
  const btn = document.getElementById("irlMapCollapseBtn");
  if (btn) {
    btn.setAttribute("aria-expanded", nowPeek ? "false" : "true");
    btn.setAttribute("aria-label", nowPeek ? "Déplier la carte" : "Replier la carte");
  }
  try { localStorage.setItem("passio_irl_map_peek", nowPeek ? "1" : "0"); } catch (_) {}
  // invalidateSize APRÈS la transition height (280ms) pour que Leaflet recadre.
  setTimeout(() => { if (irlMap) irlMap.invalidateSize(); }, 300);
}

// Applique l'état peek mémorisé (défaut : replié = content-first). Appelé à
// chaque init/refresh de la carte.
function _syncIrlMapPeek() {
  const wrap = document.getElementById("irlMapWrap");
  if (!wrap || wrap.classList.contains("fullscreen")) return;
  let pref = null;
  try { pref = localStorage.getItem("passio_irl_map_peek"); } catch (_) {}
  const peek = pref !== "0";           // null (jamais choisi) → peek par défaut
  wrap.classList.toggle("peek", peek);
  const btn = document.getElementById("irlMapCollapseBtn");
  if (btn) {
    btn.setAttribute("aria-expanded", peek ? "false" : "true");
    btn.setAttribute("aria-label", peek ? "Déplier la carte" : "Replier la carte");
  }
}

// Échap pour sortir du plein écran de la carte — par `toggleIrlMapFullscreen`,
// qui reprend l'entrée d'historique « #carte » (2026-11-27) : retirer la classe
// à la main la laissait au sommet de la pile, et le retour suivant était mort.
// Une modale ouverte par-dessus se ferme d'abord : un Échap, une couche.
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const wrap = document.getElementById("irlMapWrap");
    if (wrap && wrap.classList.contains("fullscreen")) {
      const modale = document.getElementById("modalBackdrop");
      if (modale && modale.classList.contains("active")) return;
      toggleIrlMapFullscreen();
    }
  }
});

// Barre de passions (refondue le 2026-07-22) : en PRINCIPAL, les passions de mes
// profils — c'est mon écran, il doit ressembler à mes centres d'intérêt. Les
// autres passions restent atteignables par « Chercher »
// (`ouvrirRecherchePassionIRL`) : une passion choisie là devient un filtre, et
// une passion filtrée a toujours sa tuile dans la barre.
// ⚠️ La tuile « Autres » et son panneau à cocher sont RETIRÉS (2026-11-14,
// demande de Benjamin : « il y a déjà Chercher ») — deux portes pour le même
// besoin. `state.user.irlExtraPassions` n'est plus lu : une passion cochée
// autrefois ne garde pas de tuile, faute de porte pour la retirer.
// ⚠️ « Mes passions » doit dire la MÊME chose sur Rencontrer et sur le Fil.
// Mesuré avant correctif, juste après avoir archivé « Cuisine » :
//   renderProfileStrip (Fil)  → ["musique"]
//   _irlMyPassions (Rencontrer) → ["musique", "cuisine"]
// La passion rangée gardait donc sa tuile marquée « ✦ une de tes passions »,
// et l'intention « Passio » d'UI-4A1, qui se sert de cette liste, filtrait
// dessus. La règle est reprise telle quelle de `renderProfileStrip` (app-06) :
// sous le kill switch d'UI-8 l'archivage n'existe pas comme notion, donc on
// rend toutes les passions, exactement comme avant le lot.
// ⚠️ Une passion archivée qui serait ENCORE dans `irlPassionFilters` reste
// affichée : `renderIrlPassionTiles` ajoute `[...irlPassionFilters]` aux tuiles
// montrées, précisément pour qu'un filtre actif ne devienne jamais indécochable.
function _irlMyPassions() {
  if (window.PassioFirstRun && PassioFirstRun.estVisiteur()) {
    return PassioFirstRun.passionsChoisies();
  }
  const source = (typeof passionsUnifieesActives === "function" && passionsUnifieesActives()
                  && typeof passionsVivantes === "function")
    ? passionsVivantes()
    : (state.user.profiles || []);
  return [...new Set(source.map(p => p.passion).filter(Boolean))];
}
// ⚠️ FONCTION GLOBALE : `audit:handlers` exige qu'un `onclick` inline désigne
// une fonction globale EXISTANTE. Elle ne fait que déléguer.
function ouvrirRecherchePassionIRL() {
  try { if (typeof PassioFlatUI !== "undefined") PassioFlatUI.ouvrirFiltreIRL(); }
  catch (e) { if (typeof diagLog === "function") diagLog("irl_recherche_passion " + (e && e.message)); }
}

function renderIrlPassionTiles() {
  const row = $("#irlPassionRow");
  if (!row) return;
  // Base de comptage = les événements après TOUS les filtres SAUF la passion,
  // pour que le badge annonce ce qu'un clic va réellement afficher.
  const saved = irlPassionFilters;
  irlPassionFilters = new Set();
  const pool = _filterIrlEvents(allEvents());
  irlPassionFilters = saved;

  const counts = {};
  // Le RÉEL seulement (2026-11-28, sujet 112) : une tuile ne promet pas des
  // activités qui ne sont que des exemples.
  pool.forEach(e => { if (e.passion && !_irlEstExemple(e)) counts[e.passion] = (counts[e.passion] || 0) + 1; });

  const mine = _irlMyPassions();
  const mineSet = new Set(mine);
  // Une passion filtrée reste toujours affichée, même si elle n'est pas mienne
  // (sinon la tuile active disparaît et le filtre devient indécochable).
  const shown = [...new Set(mine.concat([...irlPassionFilters]))];

  const tileHtml = (pid) => {
    const p = passionById(pid) || { label: pid, emoji: "✨" };
    const cnt = counts[pid] || 0;
    const isActive = irlPassionFilters.has(pid);
    const isMine = mineSet.has(pid);
    return `<button class="msg-tile ${isActive ? "active" : ""}" data-irlpassion="${escapeHtml(pid)}"
        aria-pressed="${escapeHtml(isActive)}" title="${escapeHtml(p.label)}${isMine ? " — une de tes passions" : ""}">
      <span class="msg-tile-icon">${escapeHtml(p.emoji)}${isMine ? '<span class="irl-tile-mine" aria-hidden="true">✦</span>' : ""}</span>
      <span class="msg-tile-label">${escapeHtml(p.label)}</span>
      ${cnt > 0 ? `<span class="msg-tile-badge">${cnt}</span>` : ""}
    </button>`;
  };

  // ── Lot flat_passions_v1 : chercher une passion précise ──────────────────
  // ⚠️ Posée DANS le rendu : `renderIrlPassionTiles` réécrit `#irlPassionRow`
  // en entier à chaque `renderIRL`, et UI-4A5 DÉPLACE ce nœud dans sa vue
  // « Filtres ». Une injection après coup serait effacée au rendu suivant ; un
  // observateur se battrait avec le déplacement.
  //
  // Sans elle, l'écran ne propose que les passions du compte et celles qui ont
  // déjà une activité : chercher « yoga aérien » serait impossible.
  const chercheTile = (typeof PassioFlatUI !== "undefined" && PassioFlatUI.actif())
    ? `<button class="msg-tile psel-tile-chercher"
         title="Chercher une passion" aria-label="Chercher une passion">
         <span class="msg-tile-icon">🔍</span>
         <span class="msg-tile-label">Chercher</span>
       </button>`
    : "";

  row.className = "irl-passion-zone";
  row.innerHTML = `
    <div class="msg-filter-tiles">${chercheTile}
      ${shown.map(tileHtml).join("")}
    </div>`;
  // « Chercher » est relié par écouteur fixe sur le bouton tout juste écrit :
  // la rangée étant réécrite à chaque rendu, chaque bouton est neuf et reçoit
  // une seule liaison. L'écouteur suit le nœud, que UI-4A5 déplace ou non la
  // rangée dans sa vue « Filtres ».
  const chercheBtn = row.querySelector(".psel-tile-chercher");
  if (chercheBtn) chercheBtn.addEventListener("click", function () { ouvrirRecherchePassionIRL(); });
}

var irlDateFilters = new Set(); // Vide par défaut = afficher TOUS les événements futurs
var irlCustomDate = null;

function setIrlDateFilter(val, btn) {
  if (!irlDateFilters) irlDateFilters = new Set();

  // Toggle multi-select
  if (irlDateFilters.has(val)) {
    irlDateFilters.delete(val);
  } else {
    irlDateFilters.add(val);
  }

  if (btn) btn.classList.toggle("active");
  renderIRL();
}

