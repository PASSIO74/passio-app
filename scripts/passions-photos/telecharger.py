#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# PASSIO · PHOTOS DES PASSIONS — étape 3 : TÉLÉCHARGER, PRODUIRE
#
#   python3 telecharger.py telecharger [--budget SECONDES]
#       télécharge la miniature Commons (250 px, taille standard) de chaque
#       fichier choisi, dans .cache/ (hors dépôt), PAR PRIORITÉ : les passions
#       générales d'abord (leur image sert, par héritage, à toutes celles qui en
#       dépendent), puis par popularité. Reprenable, borné par un budget.
#   python3 telecharger.py licences
#       facultatif : auteur et licence de chaque fichier (API Commons, lots de
#       50) dans .cache/licences.json ; un fichier NON LIBRE y est marqué et
#       ne sera jamais produit.
#   python3 telecharger.py produire
#       recadre au CARRÉ, écrit img/passions/<id>.webp (192 px, WebP) ; une
#       passion sans image propre COPIE celle de sa passion plus générale
#       (`broader`, de proche en proche) ; écrit data/passions-photos-credits.json.
#
# ⚠️ WIKIMEDIA BRIDE L'IP PARTAGÉE de l'atelier (429 + Retry-After, ~1 image /
# 10 s mesuré le 2026-12-02, et l'API de métadonnées pire encore). D'où l'ordre
# de priorité et l'étape `licences` séparée : on peut produire et livrer avec ce
# qui est déjà téléchargé, puis compléter. Commons n'héberge QUE des fichiers
# sous licence libre ; les crédits renvoient à la page du fichier, qui porte
# l'auteur et la licence (et les nomment directement quand `licences` a tourné).
#
# Les images ne sont JAMAIS servies par Wikimedia : PASSIO les sert lui-même.
# Dépendance : Pillow.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, re, io, sys, time, hashlib, urllib.parse, urllib.request, urllib.error, ssl
from PIL import Image, ImageOps, PngImagePlugin
# Certains PNG de Commons portent d'énormes blocs de texte (métadonnées) : on
# relève le plafond de Pillow plutôt que de perdre l'image.
PngImagePlugin.MAX_TEXT_CHUNK = 64 * 1024 * 1024

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.abspath(os.path.join(ICI, "..", ".."))
CHOIX = os.path.join(ICI, "choix.json")
CACHE = os.path.join(ICI, ".cache")
LICENCES = os.path.join(CACHE, "licences.json")
SORTIE_IMG = os.path.join(RACINE, "img", "passions")
CREDITS = os.path.join(RACINE, "data", "passions-photos-credits.json")
UA = "PassioPassionPhotos/1.0 (https://passio-app.netlify.app/; illustration du referentiel des passions)"
CA = "/root/.ccr/ca-bundle.crt" if os.path.exists("/root/.ccr/ca-bundle.crt") else None
CTX = ssl.create_default_context(cafile=CA) if CA else ssl.create_default_context()
COTE = 192
COM = "https://commons.wikimedia.org/w/api.php"

def get(url, binaire=False, essais=8):
    for essai in range(essais):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60, context=CTX) as r:
                b = r.read()
                return b if binaire else json.loads(b.decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404, 410): return None
            ra = e.headers.get("Retry-After")
            time.sleep(min(30, (int(ra) if ra and ra.isdigit() else 5)) + 1)
        except Exception:
            time.sleep(3 + essai)
    return None

def cle(nom): return hashlib.sha1(nom.encode()).hexdigest()

def urls_miniature(nom):
    n = nom.replace(" ", "_")
    h = hashlib.md5(n.encode()).hexdigest()
    q = urllib.parse.quote(n)
    suffixe = ".jpg" if n.lower().endswith((".tif", ".tiff")) else ""
    base = "https://upload.wikimedia.org/wikipedia/commons/"
    # ⚠️ `thumb.php` D'ABORD (mesuré le 2026-12-02) : upload.wikimedia.org
    # rendait 429 à une requête sur deux (~20 s / image en respectant
    # Retry-After) ; le même rendu servi par commons.wikimedia.org/w/thumb.php
    # passait 15 fichiers sur 15 en 11 s.
    return ["https://commons.wikimedia.org/w/thumb.php?" + urllib.parse.urlencode({"f": n, "w": "250"}),
            base + "thumb/%s/%s/%s/250px-%s%s" % (h[0], h[:2], q, q, suffixe)]

def referentiel():
    ref = json.load(open(os.path.join(RACINE, "data", "passions-v1.json"), encoding="utf-8"))
    return ref["passions"]

def profondeur(pid, parent):
    d, a = 0, parent.get(pid)
    while a and d < 10: d, a = d + 1, parent.get(a)
    return d

def licences_lues():
    return json.load(open(LICENCES, encoding="utf-8")) if os.path.exists(LICENCES) else {}

def telecharger(budget):
    passions = referentiel()
    parent = {p[0]: p[5] for p in passions}
    pop = {p[0]: p[6] or 0 for p in passions}
    choix = json.load(open(CHOIX, encoding="utf-8"))
    lic = licences_lues()
    os.makedirs(CACHE, exist_ok=True)
    ordre = sorted((pid for pid, c in choix.items() if c.get("fichier")),
                   key=lambda pid: (profondeur(pid, parent), -pop.get(pid, 0), pid))
    t0, faits, deja, echecs = time.time(), 0, 0, 0
    for i, pid in enumerate(ordre, 1):
        if time.time() - t0 > budget: print("budget atteint", flush=True); break
        nom = choix[pid]["fichier"]
        if (lic.get(nom) or {}).get("nonlibre"): continue
        brut = os.path.join(CACHE, cle(nom))
        if os.path.exists(brut): deja += 1; continue
        b = None
        for u in urls_miniature(nom):
            b = get(u, binaire=True)
            if b: break
        if b:
            open(brut, "wb").write(b); faits += 1
        else:
            echecs += 1
        if i % 50 == 0:
            print("téléchargées", faits, "· déjà là", deja, "· échecs", echecs, "·", i, "/", len(ordre), flush=True)
        time.sleep(0.4)
    print("fin : téléchargées", faits, "· déjà là", deja, "· échecs", echecs, flush=True)

def nettoyer(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", str(s or ""))).strip()

def licences():
    choix = json.load(open(CHOIX, encoding="utf-8"))
    lic = licences_lues()
    noms = sorted({c["fichier"] for c in choix.values() if c.get("fichier")} - set(lic))
    print(len(noms), "fichier(s) sans licence lue", flush=True)
    for i in range(0, len(noms), 50):
        lot = noms[i:i + 50]
        d = get(COM + "?" + urllib.parse.urlencode({
            "action": "query", "format": "json", "formatversion": "2",
            "titles": "|".join("File:" + n for n in lot), "prop": "imageinfo",
            "iiprop": "extmetadata", "iiextmetadatafilter": "LicenseShortName|Artist|NonFree"})) or {}
        q = d.get("query", {})
        norm = {n["to"]: n["from"] for n in q.get("normalized", [])}
        for p in q.get("pages", []):
            ii = (p.get("imageinfo") or [None])[0]
            if not ii: continue
            em = ii.get("extmetadata", {})
            v = lambda k: nettoyer((em.get(k) or {}).get("value", ""))
            inf = {"auteur": v("Artist")[:140], "licence": v("LicenseShortName"), "nonlibre": bool(v("NonFree"))}
            for t in (p["title"], norm.get(p["title"], "")):
                if t: lic[re.sub(r"^File:", "", t)] = inf
        os.makedirs(CACHE, exist_ok=True)
        json.dump(lic, open(LICENCES, "w", encoding="utf-8"), ensure_ascii=False)
        print("licences", min(i + 50, len(noms)), "/", len(noms), flush=True)

# Un SCHÉMA, un gribouillis, un dessin au trait n'est pas une photo
# représentative (mesuré sur la planche contact du 2026-12-02 : « Troubles dys »
# était un tracé noir sur blanc, « Gestion cynégétique » un diagramme) : presque
# tout blanc, sans couleur, très peu de teintes distinctes. La passion reçoit
# alors la photo de sa passion plus générale.
def est_graphique(im):
    petit = im.resize((96, 96))
    px = list(petit.getdata()) if not hasattr(petit, "get_flattened_data") else list(petit.get_flattened_data())
    if px and not isinstance(px[0], tuple):
        px = [tuple(px[i:i + 3]) for i in range(0, len(px), 3)]
    n = len(px) or 1
    blanc = sum(1 for r, g, b in px if r > 225 and g > 225 and b > 225) / n
    sat = sum(max(c) - min(c) for c in px) / n
    teintes = len({(r >> 4, g >> 4, b >> 4) for r, g, b in px})
    return blanc > 0.8 and sat < 12 and teintes < 60

def produire_image(octets, cible):
    im = Image.open(io.BytesIO(octets))
    im = ImageOps.exif_transpose(im).convert("RGB")
    im = ImageOps.fit(im, (COTE, COTE), Image.LANCZOS, centering=(0.5, 0.45))
    if est_graphique(im): return False
    im.save(cible, "WEBP", quality=68, method=6)
    return True

def produire():
    passions = referentiel()
    parent = {p[0]: p[5] for p in passions}
    choix = json.load(open(CHOIX, encoding="utf-8"))
    lic = licences_lues()
    os.makedirs(SORTIE_IMG, exist_ok=True)
    for f in os.listdir(SORTIE_IMG):
        if f.endswith(".webp"): os.remove(os.path.join(SORTIE_IMG, f))
    propres, credits, graphiques = {}, {}, []
    for pid, c in sorted(choix.items()):
        nom = c.get("fichier")
        if not nom or (lic.get(nom) or {}).get("nonlibre"): continue
        brut = os.path.join(CACHE, cle(nom))
        if not os.path.exists(brut): continue
        try:
            if not produire_image(open(brut, "rb").read(), os.path.join(SORTIE_IMG, pid + ".webp")):
                graphiques.append(pid); continue
        except Exception as e:
            print("image illisible", pid, nom, e); continue
        propres[pid] = nom
        l = lic.get(nom) or {}
        credits[pid] = [nom, l.get("auteur", ""), l.get("licence", "")]
    herite, sans = {}, []
    for p in passions:
        pid = p[0]
        if pid in propres: continue
        a, vus = parent.get(pid), 0
        while a and a not in propres and vus < 10:
            a, vus = parent.get(a), vus + 1
        if a and a in propres:
            open(os.path.join(SORTIE_IMG, pid + ".webp"), "wb").write(open(os.path.join(SORTIE_IMG, a + ".webp"), "rb").read())
            herite[pid] = a
        else:
            sans.append(pid)
    json.dump({"v": 1, "source": "Wikimedia Commons", "photos": credits, "herite": herite},
              open(CREDITS, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print("photos propres :", len(propres), "· héritées :", len(herite), "· sans photo :", len(sans),
          "· schémas écartés :", len(graphiques))
    if sans: print("sans photo (", len(sans), ") :", ", ".join(sans[:80]))

if __name__ == "__main__":
    a = sys.argv[1:]
    etape = a[0] if a else "produire"
    if etape == "telecharger":
        telecharger(int(a[a.index("--budget") + 1]) if "--budget" in a else 10 ** 9)
    elif etape == "licences":
        licences()
    else:
        produire()
