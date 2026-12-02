#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# PASSIO · UNE PHOTO REPRÉSENTATIVE PAR PASSION — étape 1 : CHOISIR
#
# Pour chaque passion du référentiel (data/passions-v1.json), trouve l'image de
# référence (propriété P18 de Wikidata, choisie par la communauté) du concept
# dont l'article Wikipédia FR porte exactement le libellé — ou une de ses
# variantes (singulier, premier terme d'un « X et Y », alias). Écrit le choix
# dans scripts/passions-photos/choix.json.
#
# ⚠️ POURQUOI WIKIDATA ET PAS L'API DE RECHERCHE. L'API de Wikipédia/Commons
# limite le débit des clients anonymes (429 + Retry-After 20 s, une requête sur
# deux refusée depuis une IP partagée) : passion par passion, 5 000 passions
# prenaient des heures. Une requête SPARQL résout 250 libellés d'un coup.
#
# Une passion SANS correspondance n'est pas laissée vide : telecharger.py lui
# donne la photo de sa passion plus générale (`broader`), de proche en proche.
#
# Rien ne part d'un visiteur : ce script tourne côté atelier ; les images sont
# ensuite servies par PASSIO (img/passions/), jamais par Wikimedia.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, re, time, urllib.parse, urllib.request, urllib.error, ssl

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.abspath(os.path.join(ICI, "..", ".."))
SORTIE = os.path.join(ICI, "choix.json")
UA = "PassioPassionPhotos/1.0 (https://passio-app.netlify.app/; illustration du referentiel des passions)"
CA = "/root/.ccr/ca-bundle.crt" if os.path.exists("/root/.ccr/ca-bundle.crt") else None
CTX = ssl.create_default_context(cafile=CA) if CA else ssl.create_default_context()

MAUVAIS = re.compile(
    r"(logo|flag|drapeau|blason|coat[_ ]of[_ ]arms|armoiries|map|carte|locator|pictogram|icon|ic[oô]ne|"
    r"signature|symbol|diagram|sch[eé]ma|chart|emblem|embl[eè]me|sceau|scheme|screenshot|"
    r"_graph|graph_|infographic|title_page|frontispiece)", re.I)
RASTER = re.compile(r"\.(jpe?g|png|webp|tiff?)$", re.I)

def http(url, data=None, accept="application/json"):
    for essai in range(10):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Accept": accept})
            with urllib.request.urlopen(req, timeout=90, context=CTX) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            ra = e.headers.get("Retry-After")
            time.sleep((int(ra) if ra and ra.isdigit() else 5) + 1 + essai * 2)
        except Exception:
            time.sleep(3 + essai * 2)
    raise RuntimeError("injoignable : " + url[:100])

def sparql_images(titres):
    """{ titre d'article FR : [noms de fichiers P18] }"""
    def lit(t): return '"' + t.replace("\\", "\\\\").replace('"', '\\"') + '"@fr'
    q = ("SELECT ?lab ?img WHERE { VALUES ?lab { " + " ".join(lit(t) for t in titres) + " } "
         "?art schema:name ?lab ; schema:isPartOf <https://fr.wikipedia.org/> ; schema:about ?item . "
         "?item wdt:P18 ?img . }")
    d = http("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q}).encode(),
             accept="application/sparql-results+json")
    res = {}
    for b in d.get("results", {}).get("bindings", []):
        nom = urllib.parse.unquote(b["img"]["value"].rsplit("/", 1)[-1])
        res.setdefault(b["lab"]["value"], []).append(nom)
    return res

def bon_fichier(nom):
    return bool(nom) and bool(RASTER.search(nom)) and not MAUVAIS.search(nom)

def maj(s):
    s = s.strip()
    return s[:1].upper() + s[1:] if s else s

def singulier(mot):
    if len(mot) > 3 and mot.endswith(("aux",)): return mot[:-3] + "al"
    if len(mot) > 3 and mot[-1] in "sx" and not mot.endswith(("ss", "us", "is")): return mot[:-1]
    return mot

def variantes(p):
    label, alias = p[1], p[4] or []
    v = [label]
    mots = label.split(" ")
    v.append(" ".join(singulier(m) if i == 0 or len(mots) <= 2 else m for i, m in enumerate(mots)))
    for sep in (" et ", ", ", " & ", " / ", " ("):
        if sep in label:
            tete = label.split(sep)[0]
            v += [tete, singulier(tete)]
    for a in alias[:4]:
        v += [maj(a), maj(singulier(a))]
    vus, out = set(), []
    for x in v:
        x = maj(x.strip())
        if len(x) >= 2 and x not in vus:
            vus.add(x); out.append(x)
    return out

def main():
    ref = json.load(open(os.path.join(RACINE, "data", "passions-v1.json"), encoding="utf-8"))
    passions = ref["passions"]
    var = {p[0]: variantes(p) for p in passions}
    tous = sorted({t for vs in var.values() for t in vs})
    print(len(passions), "passions,", len(tous), "titres candidats", flush=True)
    images = {}
    for i in range(0, len(tous), 250):
        images.update(sparql_images(tous[i:i + 250]))
        print("sparql", min(i + 250, len(tous)), "/", len(tous), "·", len(images), "titres illustrés", flush=True)
        time.sleep(1)
    choix = {}
    for p in passions:
        for rang, t in enumerate(var[p[0]]):
            noms = [n for n in images.get(t, []) if bon_fichier(n)]
            if noms:
                choix[p[0]] = {"fichier": sorted(noms)[0], "article": t, "rang": rang}
                break
    json.dump(choix, open(SORTIE, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True)
    print("passions illustrées directement :", len(choix), "/", len(passions))

if __name__ == "__main__":
    main()
