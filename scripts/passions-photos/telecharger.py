#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# PASSIO · PHOTOS DES PASSIONS — étape 3 : VÉRIFIER, TÉLÉCHARGER, PRODUIRE
#
#   ① lit la licence, l'auteur et la miniature de chaque fichier choisi
#      (Commons, lots de 50) et ÉCARTE ce qui n'est pas sous licence libre ;
#   ② télécharge la miniature (330 px, taille standard de Wikimedia), la
#      recadre au CARRÉ centré et l'écrit en WebP 192 × 192 dans
#      img/passions/<id>.webp — servie par PASSIO, jamais par Wikimedia ;
#   ③ une passion sans photo propre reçoit celle de sa passion plus générale,
#      de proche en proche (`broader`) : le fichier est COPIÉ (git ne stocke
#      qu'une fois un contenu identique) ;
#   ④ écrit data/passions-photos-credits.json : auteur et licence de chaque
#      photo, lu par l'écran « Crédits photos » (CC BY / BY-SA l'exigent).
#
# Reprenable : les miniatures brutes sont gardées dans .cache/ (hors dépôt).
# Dépendance : Pillow (pip install pillow).
# ═══════════════════════════════════════════════════════════════════════════
import json, os, re, io, time, hashlib, urllib.parse, urllib.request, urllib.error, ssl
from PIL import Image, ImageOps

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.abspath(os.path.join(ICI, "..", ".."))
CHOIX = os.path.join(ICI, "choix.json")
CACHE = os.path.join(ICI, ".cache")
SORTIE_IMG = os.path.join(RACINE, "img", "passions")
CREDITS = os.path.join(RACINE, "data", "passions-photos-credits.json")
UA = "PassioPassionPhotos/1.0 (https://passio-app.netlify.app/; illustration du referentiel des passions)"
CA = "/root/.ccr/ca-bundle.crt" if os.path.exists("/root/.ccr/ca-bundle.crt") else None
CTX = ssl.create_default_context(cafile=CA) if CA else ssl.create_default_context()
COTE = 192
PAUSE = float(os.environ.get("PAUSE", "0.25"))
COM = "https://commons.wikimedia.org/w/api.php"

_dernier = [0.0]
def get(url, binaire=False):
    for essai in range(12):
        attente = _dernier[0] + PAUSE - time.time()
        if attente > 0: time.sleep(attente)
        _dernier[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60, context=CTX) as r:
                b = r.read()
                return b if binaire else json.loads(b.decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            ra = e.headers.get("Retry-After")
            time.sleep((int(ra) if ra and ra.isdigit() else 5) + 1 + essai)
        except Exception:
            time.sleep(3 + essai * 2)
    return None

def nettoyer(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", str(s or ""))).strip()

def infos(noms):
    res = {}
    noms = sorted(set(noms))
    for i in range(0, len(noms), 50):
        lot = ["File:" + n for n in noms[i:i + 50]]
        d = get(COM + "?" + urllib.parse.urlencode({
            "action": "query", "format": "json", "formatversion": "2", "titles": "|".join(lot),
            "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": "330",
            "iiextmetadatafilter": "LicenseShortName|Artist|NonFree"})) or {}
        q = d.get("query", {})
        norm = {n["to"]: n["from"] for n in q.get("normalized", [])}
        for p in q.get("pages", []):
            ii = (p.get("imageinfo") or [None])[0]
            if not ii: continue
            em = ii.get("extmetadata", {})
            v = lambda k: nettoyer((em.get(k) or {}).get("value", ""))
            inf = {"thumb": ii.get("thumburl"), "page": ii.get("descriptionurl"), "w": ii.get("width"),
                   "h": ii.get("height"), "mime": ii.get("mime"), "licence": v("LicenseShortName"),
                   "auteur": v("Artist")[:140], "nonlibre": v("NonFree")}
            for t in (p["title"], norm.get(p["title"], "")):
                if t: res[re.sub(r"^File:", "", t)] = inf
        if (i // 50) % 10 == 0: print("infos", min(i + 50, len(noms)), "/", len(noms), flush=True)
    return res

LIBRES = re.compile(r"^(cc[ -]?by|cc[ -]?by-sa|cc0|public domain|pd|domaine public|gfdl|attribution|"
                    r"free art|fal|copyrighted free use|no restrictions|cc-by|cc-zero)", re.I)
def acceptable(inf):
    if not inf or not inf.get("thumb"): return False
    if inf.get("mime") not in ("image/jpeg", "image/png", "image/webp", "image/tiff"): return False
    w, h = inf.get("w") or 0, inf.get("h") or 0
    if w < 250 or h < 250 or w / h > 2.8 or w / h < 0.36: return False
    if inf.get("nonlibre"): return False
    return bool(LIBRES.search(inf.get("licence") or ""))

def produire(octets, cible):
    im = Image.open(io.BytesIO(octets))
    im = ImageOps.exif_transpose(im).convert("RGB")
    im = ImageOps.fit(im, (COTE, COTE), Image.LANCZOS, centering=(0.5, 0.45))
    im.save(cible, "WEBP", quality=68, method=6)

def main():
    ref = json.load(open(os.path.join(RACINE, "data", "passions-v1.json"), encoding="utf-8"))
    passions = ref["passions"]
    parent = {p[0]: p[5] for p in passions}
    choix = json.load(open(CHOIX, encoding="utf-8"))
    os.makedirs(CACHE, exist_ok=True); os.makedirs(SORTIE_IMG, exist_ok=True)

    candidats = {}
    for pid, c in choix.items():
        if c.get("fichier"):
            candidats[pid] = [c["fichier"]] + [n for n in c.get("autres", []) if n]
    meta = infos([n for l in candidats.values() for n in l])

    propres, credits = {}, {}
    for n, (pid, liste) in enumerate(sorted(candidats.items()), 1):
        for nom in liste:
            inf = meta.get(nom)
            if not acceptable(inf): continue
            cle = hashlib.sha1(nom.encode()).hexdigest()
            brut = os.path.join(CACHE, cle)
            if not os.path.exists(brut):
                b = get(inf["thumb"], binaire=True)
                if not b: continue
                open(brut, "wb").write(b)
            try:
                produire(open(brut, "rb").read(), os.path.join(SORTIE_IMG, pid + ".webp"))
            except Exception as e:
                print("image illisible", pid, nom, e); continue
            propres[pid] = nom
            credits[pid] = [nom, inf.get("auteur") or "", inf.get("licence") or ""]
            break
        if n % 200 == 0: print("images", n, "/", len(candidats), "·", len(propres), "produites", flush=True)

    herite, sans = {}, []
    for p in passions:
        pid = p[0]
        if pid in propres: continue
        a, vus = parent.get(pid), 0
        while a and a not in propres and vus < 10:
            a, vus = parent.get(a), vus + 1
        if a and a in propres:
            src = os.path.join(SORTIE_IMG, a + ".webp")
            open(os.path.join(SORTIE_IMG, pid + ".webp"), "wb").write(open(src, "rb").read())
            herite[pid] = a
        else:
            sans.append(pid)
            try: os.remove(os.path.join(SORTIE_IMG, pid + ".webp"))
            except FileNotFoundError: pass

    json.dump({"v": 1, "source": "Wikimedia Commons", "photos": credits, "herite": herite},
              open(CREDITS, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print("photos propres :", len(propres), "· héritées :", len(herite), "· sans photo :", len(sans))
    if sans: print("sans photo :", ", ".join(sans[:60]))

if __name__ == "__main__":
    main()
