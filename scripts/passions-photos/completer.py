#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# PASSIO · PHOTOS DES PASSIONS — étape 2 : COMPLÉTER
#
# Les passions que chercher.py n'a pas illustrées (pas d'article Wikipédia FR
# portant leur libellé, ou pas d'image de référence) sont cherchées dans les
# FICHIERS de Wikimedia Commons : le libellé, puis « libellé + passion plus
# générale » (« Casques » seul est ambigu, « Casques Moto » ne l'est pas).
# Le choix est ajouté à choix.json avec `source: "commons"`.
#
# ⚠️ L'API limite le débit (429 + Retry-After) : une requête à la fois, une
# pause, le Retry-After respecté. Reprenable : ce qui est déjà dans choix.json
# (y compris un « aucun ») n'est pas recherché de nouveau.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, re, sys, time, urllib.parse, urllib.request, urllib.error, ssl

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.abspath(os.path.join(ICI, "..", ".."))
SORTIE = os.path.join(ICI, "choix.json")
UA = "PassioPassionPhotos/1.0 (https://passio-app.netlify.app/; illustration du referentiel des passions)"
CA = "/root/.ccr/ca-bundle.crt" if os.path.exists("/root/.ccr/ca-bundle.crt") else None
CTX = ssl.create_default_context(cafile=CA) if CA else ssl.create_default_context()
PAUSE = float(os.environ.get("PAUSE", "0.5"))
COM = "https://commons.wikimedia.org/w/api.php"

MAUVAIS = re.compile(
    r"(logo|flag|drapeau|blason|coat[_ ]of[_ ]arms|armoiries|map|carte|locator|pictogram|icon|ic[oô]ne|"
    r"signature|symbol|diagram|sch[eé]ma|chart|emblem|embl[eè]me|sceau|scheme|screenshot|stub|"
    r"_graph|graph_|infographic|title_page|frontispiece|poster|affiche|plan_|_plan|banner|button)", re.I)
RASTER = re.compile(r"\.(jpe?g|png|webp)$", re.I)

_dernier = [0.0]
def api(**params):
    params.update({"format": "json", "formatversion": "2"})
    url = COM + "?" + urllib.parse.urlencode(params)
    for essai in range(12):
        attente = _dernier[0] + PAUSE - time.time()
        if attente > 0: time.sleep(attente)
        _dernier[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40, context=CTX) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            ra = e.headers.get("Retry-After")
            time.sleep((int(ra) if ra and ra.isdigit() else 5) + 1 + essai)
        except Exception:
            time.sleep(3 + essai * 2)
    return {}

def bon_fichier(titre):
    n = re.sub(r"^File:", "", titre or "")
    return bool(RASTER.search(n)) and not MAUVAIS.search(n)

def chercher(q):
    d = api(action="query", list="search", srsearch=q + " filetype:bitmap", srnamespace="6", srlimit="5")
    return [re.sub(r"^File:", "", r["title"]) for r in d.get("query", {}).get("search", []) if bon_fichier(r["title"])]

def main():
    ref = json.load(open(os.path.join(RACINE, "data", "passions-v1.json"), encoding="utf-8"))
    passions = ref["passions"]
    libelles = {p[0]: p[1] for p in passions}
    choix = json.load(open(SORTIE, encoding="utf-8"))
    restants = [p for p in passions if p[0] not in choix]
    print(len(restants), "passion(s) à compléter", flush=True)
    for i, p in enumerate(restants, 1):
        pid, label, broader = p[0], p[1], p[5]
        parent = libelles.get(broader or "", "")
        requetes = []
        if parent and parent.lower() not in label.lower():
            requetes.append(label + " " + parent)
        requetes.append(label)
        trouve = None
        for q in requetes:
            noms = chercher(q)
            if noms:
                trouve = {"fichier": noms[0], "source": "commons", "requete": q, "autres": noms[1:4]}
                break
        choix[pid] = trouve or {"aucun": True}
        if i % 50 == 0 or i == len(restants):
            json.dump(choix, open(SORTIE, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True)
            print(i, "/", len(restants), flush=True)

if __name__ == "__main__":
    main()
