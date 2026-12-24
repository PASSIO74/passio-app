// ═══════════════════════════════════════════════════════════════════════════
// L'AGENT DE MODÉRATION ET SA MIGRATION DISENT LA MÊME CHOSE (2026-12-23).
//
// Les listes fermées vivent à deux endroits : le module que la fonction emporte
// (`_shared/moderation-agent.js`) et la migration (`contraintes CHECK`, plafonds
// durs, libellés montrés à l'auteur). Une catégorie ajoutée d'un seul côté ferait
// refuser l'écriture en base — donc perdre un verdict — sans qu'aucun banc ne le
// voie. Ce banc relit le SQL contre les constantes.
//   ① les catégories, les types, les origines : contraintes, liste masquable, libellés ;
//   ② les plafonds durs de la base couvrent ceux que le module demande, et
//     personne ne monopolise l'agent ;
//   ③ toute raison écrite, par le module ou par la base, passe la contrainte —
//     et toute remontée au pilote a un libellé ;
//   ④ ce que la migration promet de ne PAS donner à l'agent ;
//   ⑤ ce que la base revérifie elle-même au moment de masquer ;
//   ⑥ aucune migration à venir ne réécrit une lecture du fil sans la garde du masque ;
//   ⑦ les noms des arguments que le module ENVOIE sont ceux que la base ATTEND.
// Mutation éprouvée : retirer 'illicite' de la liste masquable de `moderation_conclure` → ① rougit.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATEGORIES, CATEGORIES_MASQUABLES, GRAVITES, ORIGINES, PLAFONDS, SONNERIES, TYPES, decider, libelleRaison } from "../../supabase/functions/_shared/moderation-agent.js";

const SQL = fs.readFileSync("migrations/migration_moderation_agent_2026-12-23.sql", "utf8").split("\r\n").join("\n");
const AGENT = fs.readFileSync("supabase/functions/_shared/moderation-agent.js", "utf8");
const liste = (texte) => [...texte.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
const corps = (nom) => {
  const d = SQL.indexOf("create or replace function public." + nom + "(");
  assert.ok(d > 0, nom + " est dans la migration");
  // La fin la plus proche : `end $$;` (plpgsql) ou `$$;` seul sur sa ligne (sql).
  const fins = [SQL.indexOf("\nend $$;", d), SQL.indexOf("\n$$;", d)].filter((i) => i > 0);
  return SQL.slice(d, Math.min(...fins));
};

test("① les catégories, les types, les origines : mêmes listes des deux côtés", () => {
  const toutes = Object.keys(CATEGORIES);
  const sansAucune = toutes.filter((c) => c !== "aucune");
  assert.deepEqual(sansAucune, [...CATEGORIES_MASQUABLES]);
  assert.deepEqual(liste(/contenus_masques_motif_check\s+check \(motif is null or motif in \(([^)]+)\)/.exec(SQL)[1]), sansAucune);
  assert.deepEqual(liste(/contenus_masques_cible_check\s+check \(target_type in \(([^)]+)\)/.exec(SQL)[1]), TYPES);
  assert.deepEqual(liste(/categorie text check \(categorie in \(([^)]+)\)/.exec(SQL)[1]), toutes);
  assert.deepEqual(liste(/gravite text check \(gravite in \(([^)]+)\)/.exec(SQL)[1]), GRAVITES);
  for (const t of ["moderation_file", "moderation_examens"]) {
    const table = SQL.slice(SQL.indexOf("create table if not exists public." + t));
    assert.deepEqual(liste(/target_type text not null check \(target_type in \(([^)]+)\)/.exec(table)[1]), TYPES, t);
    assert.deepEqual(liste(/origine text not null (?:default 'publication' )?check \(origine in \(([^)]+)\)/.exec(table)[1]), ORIGINES, t);
  }
  for (const f of ["moderation_conclure", "moderation_trancher"]) assert.deepEqual(liste(/p_type not in \(([^)]+)\)/.exec(corps(f))[1]), TYPES, f);
  // Ce que la base accepte de masquer pour l'agent, et pour l'avis du pilote : la liste du module.
  assert.deepEqual(liste(/p_categorie not in \(([^)]+)\)/.exec(corps("moderation_conclure"))[1]), CATEGORIES_MASQUABLES);
  assert.deepEqual(liste(/e\.categorie in \(([^)]+)\)/.exec(corps("moderation_avis"))[1]), CATEGORIES_MASQUABLES);
  // Les libellés montrés à l'auteur sont ceux du module.
  const libelles = Object.fromEntries([...corps("moderation_libelle").matchAll(/when '([a-z_]+)' then '((?:[^']|'')+)'/g)].map((m) => [m[1], m[2].replaceAll("''", "'")]));
  assert.deepEqual(libelles, Object.fromEntries(sansAucune.map((c) => [c, CATEGORIES[c]])));
  // Les genres de sonnerie.
  assert.deepEqual(liste(/p_genre not in \(([^)]+)\)/.exec(corps("moderation_sonner"))[1]).sort(), Object.keys(SONNERIES).sort());
  // Ce que la base lit d'une cible ne dépasse pas ce que le module envoie au modèle.
  const cible = corps("moderation_cible");
  assert.deepEqual([...cible.matchAll(/left\(coalesce\(texte, ''\), (\d+)\)/g)].map((m) => Number(m[1])), [PLAFONDS.texteMax]);
  // Les textes joints : le début ET la fin (ce qu'on veut cacher se met au bout), et pas un signe de plus que ce que le module envoie.
  const bouts = /left\(v_brut, (\d+)\) \|\| E'\\n\[…\]\\n' \|\| right\(v_brut, (\d+)\)/.exec(cible);
  assert.ok(bouts, "début et fin gardés");
  assert.equal(Number(bouts[1]) + "\n[…]\n".length + Number(bouts[2]), PLAFONDS.annexesMax);
  assert.ok([...cible.matchAll(/left\([pc]\.content, (\d+)\)/g)].every((m) => Number(m[1]) === PLAFONDS.contexteMax));
  assert.match(cible, /char_length\(coalesce\(texte, ''\)\) > 20000 then tronque := true/, "ce qui dépasse est DIT");
  assert.match(cible, new RegExp("char_length\\(v_brut\\) > " + PLAFONDS.annexesMax + " then\\s+tronque := true"));
  // ON NE TRIE PAS CE QUI « N'EST PAS UN TEXTE » : aucune forme n'est « rien à lire » — ni l'adresse d'un GIF (l'ancienne
  // exemption), ni ce qui « n'a pas deux lettres » (lettres encadrées, une lettre par incrustation, un numéro), ni une
  // réponse « hors du fil ». Chacun de ces tris a laissé afficher quelque chose que personne n'avait lu.
  const code0 = SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
  assert.ok(!code0.includes("moderation_est_gif"), "plus d'exemption pour l'adresse d'un GIF");
  // (Les chaînes d'un JSON sortent de `moderation_chaines_json` ; `moderation_textes_json` n'en est que l'agrégat, sans filtre à elle.)
  assert.ok(!corps("moderation_chaines_json").includes("[[:alpha:]]") && !corps("moderation_chaines_json").includes("[[:alnum:]]"), "plus de filtre « deux lettres » : la classe « lettre » dépend du fournisseur de locale");
  assert.match(corps("moderation_chaines_json"), /and btrim\(n\.v #>> '\{\}'\) <> ''/);
  assert.match(corps("moderation_textes_json"), /select string_agg\(regexp_replace\(c\.v, [^\n]+ order by c\.o\)\s+from public\.moderation_chaines_json\(p\) c;/);
  assert.ok(!/\bwhere\b/.test(corps("moderation_textes_json")), "l'agrégat ne trie rien");
  assert.match(cible, /from public\.comment_interactions i\s+where i\.id = p_id and i\.kind = 'reply';/, "TOUTE réponse est lue");
  assert.ok(!cible.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n").includes("event_comments"), "aucune réponse n'est écartée d'après son parent");
  // Ce qui est enfoui plus profond que ce qui est lu se DIT.
  assert.equal([...cible.matchAll(/jsonb_path_exists\([^,]+, '\$\.\*\*\{13 to last\}'\)/g)].length, 3, "incrustations, vlog, contenu partagé");
  assert.match(corps("moderation_chaines_json"), /where n\.d < 12/);
  // L'empreinte du texte : blancs, ponctuation et casse mis à part — c'est elle que `moderation_conclure` compare.
  assert.match(cible, /empreinte := md5\(regexp_replace\(lower\(texte \|\| E'\\x1f' \|\| coalesce\(annexes, ''\)\),\s+'\(\(\?!\[([^\]]+)\]\)\[\[:space:\]\[:punct:\]([^\]]+)\]\)\+', '', 'g'\)\);/);
  // … et les signes SANS LARGEUR que le module retire avant de juger (en glisser un pendant l'examen ne fait pas un autre
  // texte) — mais PAS les marques de sens d'écriture : elles changent ce qui s'affiche.
  const [, gardees, horsEmpreinte] = /'\(\(\?!\[([^\]]+)\]\)\[\[:space:\]\[:punct:\]([^\]]+)\]\)\+', '', 'g'\)\);/.exec(cible);
  // … écartées EN TOUTES LETTRES de ce qu'on retire : « ponctuation » dépend du fournisseur de locale (sous la libc, U+202E en est une).
  assert.equal(gardees, "\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069");
  for (const signe of ["\\u00AD", "\\u034F", "\\u200B-\\u200D", "\\u2060-\\u2064", "\\uFEFF", "\\U000E0000-\\U000E007F"]) assert.ok(horsEmpreinte.includes(signe), signe);
  for (const marque of ["202A", "202B", "202C", "202D", "202E", "2066", "2067", "2068", "2069", "200E", "200F", "061C"]) assert.ok(!horsEmpreinte.toUpperCase().includes(marque), "U+" + marque + " compte dans l'empreinte");
  // MORCELÉ : quatre morceaux, et la cible le DIT. Un morceau va jusqu'à TROIS signes sur l'image (une syllabe), deux
  // ailleurs (un partage porte des prénoms et des villes de trois lettres). On compte les LETTRES et les CHIFFRES (encadrés
  // compris), pas ce qui reste après avoir retiré une liste de signes invisibles : il en reste toujours un hors de la liste
  // (le blanc braille, des voyelles khmères, des sélecteurs mongols — la version d'avant se contournait ainsi).
  assert.match(cible, /v_morceaux := coalesce\(public\.moderation_morceaux\(v_incr, 3\), 0\) \+ coalesce\(public\.moderation_morceaux\(v_vlog, 2\), 0\);/);
  assert.match(cible, /v_morceaux := v_morceaux \+ coalesce\(public\.moderation_morceaux\(public\.moderation_json\(v_partage\), 2\), 0\);/);
  assert.match(cible, /if auteur is not null and v_morceaux >= 4 then tronque := true; end if;/);
  const morceaux = corps("moderation_morceaux");
  assert.ok(morceaux.includes(String.raw`regexp_replace(regexp_replace(l.t, '[\u115F\u1160\u3164\uFFA0]+', '', 'g'),`), "les remplisseurs coréens (des LETTRES pour Unicode, qui ne s'affichent pas) sont retirés d'abord");
  assert.ok(morceaux.includes(String.raw`'[^[:alnum:]\u2460-\u24FF\u3200-\u32FF\U0001F100-\U0001F2FF]+', '', 'g') as net`), "ne restent que les lettres, les chiffres et les encadrés");
  assert.ok(!/\[\[:space:\]/.test(morceaux), "plus de liste de blancs à tenir à jour");
  assert.match(morceaux, /char_length\(s\.net\) between 1 and least\(greatest\(coalesce\(p_max, 2\), 1\), 6\)\s+and s\.net !~ '\^\[\\U0001F1E6-\\U0001F1FF\]\{2\}\$';/);
  assert.match(morceaux, /coalesce\(lower\(c\.k\), ''\) <> all \(array\['a', 'b', 'licence', 'version'\]\)/, "« Oui », « Non », « 4.0 » : posés par l'app, ils ne comptent pas");
  // Les incrustations sont lues dans l'ordre où elles S'AFFICHENT (de haut en bas, puis de gauche à droite) ; une place
  // donnée autrement que par un nombre ne se range pas — la cible le DIT.
  const incr = corps("moderation_incrustations");
  assert.match(incr, /jsonb_agg\(e\.v order by\s+floor\(\(case when jsonb_typeof\(e\.v\) = 'object' and jsonb_typeof\(e\.v -> 'y'\) = 'number' then \(e\.v -> 'y'\)::numeric else 50 end\) \/ 8\),\s+\(case when jsonb_typeof\(e\.v\) = 'object' and jsonb_typeof\(e\.v -> 'x'\) = 'number' then \(e\.v -> 'x'\)::numeric else 50 end\),\s+e\.i\)/);
  assert.ok(!/->>\s*'[xy]'\)::/.test(incr), "aucune conversion d'un TEXTE en nombre : elle lèverait, et une cible qui lève n'est pas mise en file");
  // `jsonb_array_elements` LÈVE sur ce qui n'est pas un tableau : chaque appel est derrière un CASE — jamais un « et », dont
  // l'ordre d'évaluation n'est pas garanti.
  assert.equal([...incr.matchAll(/jsonb_array_elements\(p\)/g)].length, 2);
  assert.match(incr, /select case when jsonb_typeof\(p\) = 'array'\s+then \(select coalesce\(jsonb_agg\(/);
  assert.match(incr, /case when jsonb_typeof\(p\) = 'array' then exists \(\s+select 1 from jsonb_array_elements\(p\) as e\(v\)/);
  assert.ok(!/jsonb_typeof\(p\) = 'array' and exists/.test(incr));
  assert.match(cible, /left join lateral public\.moderation_incrustations\(p\.overlays\) i on true/);
  assert.match(cible, /if auteur is not null and \(v_profond or v_flou\) then tronque := true; end if;/);
  // Le genre « gif » reste l'adresse d'un fournisseur de GIF ; un « emoji » ne porte ni deux lettres ni trois signes « à lettre ».
  const hotes = /\(\(\[a-z0-9-\]\+\\\.\)\*\(giphy\|tenor\)\\\.com\|static\[0-9\]\*\\\.klipy\\\.com\)/;
  assert.match(/constraint ci_gif_est_une_adresse\s+check \(([^;]+);/.exec(SQL)[1], hotes);
  const emoji = /constraint ci_emoji_sans_texte\s+check \(([^;]+);/.exec(SQL)[1];
  assert.ok(emoji.includes("payload !~ '[[:alnum:]].*[[:alnum:]]'") && emoji.includes("payload !~ '([\\u2460-\\u24FF\\u3200-\\u32FF\\U0001F100-\\U0001F2FF].*){3}'"), "lettres encadrées, encerclées, indicateurs régionaux : la classe « lettre » d'ICU ne les connaît pas");
  assert.ok(!/\{\d+,\d{3,}\}/.test(SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n")), "aucun compteur {n,m} au-delà de 255 dans une expression régulière : PostgreSQL refuse l'expression entière");
});

test("② les plafonds durs de la base couvrent ce que le module demande, et personne ne monopolise l'agent", () => {
  const c = corps("moderation_conclure");
  const durHeure = Number(/coalesce\(p_par_heure, 0\), 0\), (\d+)\)/.exec(c)[1]), durJour = Number(/coalesce\(p_par_jour, 0\), 0\), (\d+)\)/.exec(c)[1]);
  assert.deepEqual([durHeure, durJour], [20, 100]);
  assert.ok(PLAFONDS.masquagesParHeure <= durHeure && PLAFONDS.masquagesParJour <= durJour);
  assert.match(c, /pg_advisory_xact_lock\(hashtextextended\('moderation\|plafond', 0\)\)/, "les plafonds sont comptés sous verrou");
  assert.match(c, /where m\.source = 'agent'/, "seuls les masques de l'agent comptent");
  const p = corps("moderation_prendre");
  assert.ok(PLAFONDS.examensParPassage <= Number(/coalesce\(p_max, 0\), 0\), (\d+)\)/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParJour <= Number(/coalesce\(p_plafond_jour, 0\), 0\), (\d+)\)/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParAuteurJour <= Number(/coalesce\(p_par_auteur, 1\), 1\), (\d+)\)/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParAuteurJour * 5 <= PLAFONDS.examensParJour, "cinq comptes en rafale n'épuisent pas le plafond du jour");
  assert.match(p, /pg_advisory_xact_lock\(hashtextextended\('moderation\|prendre', 0\)\)/, "un passage à la fois prend son lot");
  assert.match(p, /partition by coalesce\(b\.auteur, b\.target_id\)/, "le lot est borné PAR AUTEUR");
  assert.match(p, /d\.rang_auteur <= greatest\(v_max \/ 4, 1\)/, "au plus un quart du lot pour un même auteur");
  assert.match(p, /left join public\.moderation_debit d on d\.auteur = f\.auteur and d\.jour = v_jour/);
  // UNE VOIE PAR TEXTE, choisie à la prise : celle de sa publication tant que son auteur y a du quota (signalé ou non —
  // se signaler soi-même n'ôte rien) ; sinon, s'il est signalé, celle des signalés, comptée à part et bornée elle aussi.
  assert.match(p, /case when f\.origine <> 'signalement' and \(f\.auteur is null or coalesce\(d\.examens, 0\) < v_quota\) then 'examens'/, "un auteur au quota attend demain");
  assert.match(p, /when \(f\.signale or f\.origine = 'signalement'\) and coalesce\(d\.signales, 0\) < v_quota\s+and v_fait_sig < \(v_plafond \* 4\) \/ 10 then 'signales'/, "la voie des signalés : comptée à part, bornée, 40 % du plafond du jour au plus");
  assert.match(p, /from base b where b\.voie is not null/, "sans voie, un texte attend");
  assert.match(p, /set pris_le = now\(\), essais = essais \+ 1, voie = r\.voie/, "la voie est notée à la prise");
  assert.equal([...(corps("moderation_conclure") + corps("moderation_relacher")).matchAll(/perform public\.moderation_compter\(f\.auteur, f\.voie\);/g)].length, 4, "… et c'est elle qui est payée, à chaque sortie");
  // LE MOINS LU D'ABORD : un tour de rôle recalculé à chaque passage laissait les arriérés, plus anciens, toujours devant.
  assert.match(p, /order by d\.deja \+ d\.rang_auteur, \(d\.signale or d\.origine = 'signalement'\) desc, d\.entre_le, d\.target_id/);
  assert.match(p, /coalesce\(d\.examens, 0\) \+ coalesce\(d\.signales, 0\) as deja/);
  // Le plafond du jour borne des APPELS : les verdicts jetés (aucun examen consigné) y comptent.
  assert.match(p, /select greatest\(\(select count\(\*\) from public\.moderation_examens e where e\.examine_le > now\(\) - interval '24 hours'\),\s+\(select coalesce\(sum\(d\.examens \+ d\.signales\), 0\) from public\.moderation_debit d where d\.jour = v_jour\)\)\s+into v_fait;/);
  assert.match(p, /v_reserve := v_plafond \+ v_plafond \/ 4;/);
  assert.match(p, /v_fait < v_plafond or coalesce\(d\.examens, 0\) \+ coalesce\(d\.signales, 0\) < 20/, "plafond du jour atteint : la réserve ne sert que les auteurs peu lus");
  assert.match(p, /f\.pas_avant is null or f\.pas_avant <= now\(\)/, "une reprise différée n'est pas reprise avant son heure");
  // Un signalement sur un contenu déjà en file ne fait que lever un drapeau : ni sa date d'entrée (elle jetterait le
  // verdict d'un examen en cours), ni sa réservation, ni son origine ne bougent.
  const sig = corps("moderation_signalement_en_file");
  assert.match(sig, /update public\.moderation_file set signale = true, pas_avant = null where target_type = r\.t and target_id = r\.id;\s+continue when found;/);
  assert.ok(!/entre_le|pris_le|essais/.test(sig.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n")), "il ne touche ni la date d'entrée, ni la réservation, ni les essais");
  assert.ok(PLAFONDS.essaisMax <= 10, "la base borne les essais à 10");
  assert.match(SQL, /cron\.schedule\('moderation_passage', '\*\/2 \* \* \* \*'/);
});

test("③ toute raison écrite passe la contrainte de la base, et toute remontée au pilote a un libellé", () => {
  const re = new RegExp(/raison ~ '([^']+)'/.exec(SQL)[1]);
  const duModule = new Set([...AGENT.matchAll(/raison: "([a-z_]+)"/g)].map((m) => m[1]));
  const remontees = new Set(["refus_modele"]);
  const B = [false, true];
  for (const c of Object.keys(CATEGORIES)) for (const g of GRAVITES) for (const n of [0, 60, 85, 100]) for (const detresse of B) for (const manipulation of B) {
    for (const ctx of [{ autorise: true, mode: "applique", etalonne: true }, { autorise: true, mode: "applique", etalonne: true, origine: "amorce" }, { autorise: false }, { autorise: true, mode: "observation" },
      { autorise: true, mode: "applique", etalonne: false }, { autorise: true, mode: "applique", etalonne: true, dejaTranche: true }, { autorise: true, mode: "applique", etalonne: true, tronque: true }, { origine: "signalement" },
      { autorise: true, mode: "applique", etalonne: true, inverse: true }, { autorise: true, mode: "applique", etalonne: true, seulContexte: true },
      { autorise: true, mode: "applique", etalonne: true, relectureManquee: true }]) {
      const d = decider({ categorie: c, gravite: g, confiance: n, detresse, manipulation }, ctx);
      duModule.add(d.raison);
      if (d.suite === "a_voir") remontees.add(d.raison);
    }
  }
  remontees.add(decider(null, {}).raison);
  // Ce que la BASE écrit elle-même.
  const deLaBase = new Set([...(corps("moderation_conclure") + corps("moderation_relacher")).matchAll(/v_raison := '([a-z_]+)'|'a_voir', '(?!raison')([a-z_]+)'|'raison', '([a-z_]+)'/g)].map((m) => m[1] || m[2] || m[3]));
  assert.deepEqual([...deLaBase].sort(), ["amorce", "arret", "deja_tranche", "detresse", "disparu", "etalonnage", "instable", "modifie", "non_juge", "non_masquable", "observation", "plafond"]);
  for (const r of ["amorce", "arret", "detresse", "etalonnage", "instable", "modifie", "non_juge", "non_masquable", "observation", "plafond"]) remontees.add(r);
  for (const r of ["inverse", "contexte", "relecture"]) assert.ok(remontees.has(r), "« " + r + " » est une remontée du module");
  assert.ok(duModule.size >= 15, [...duModule].join(","));
  for (const r of new Set([...duModule, ...deLaBase])) assert.match(r, re, r);
  for (const r of remontees) assert.ok(libelleRaison(r), "une remontée « " + r + " » sans libellé laisserait le pilote sans explication");
});

test("④ ce que la migration ne donne PAS à l'agent", () => {
  const code = SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
  assert.ok(!/delete from public\.(posts|post_comments|comment_interactions|profiles)\b/.test(code), "aucune suppression de contenu");
  assert.ok(!/(update|delete from|insert into) auth\.users|banned_until|ban_duration/.test(code), "aucune suspension de compte");
  assert.ok(!corps("moderation_conclure").includes("'dismissed'") && !corps("moderation_poser_masque").includes("'dismissed'") && !corps("moderation_relacher").includes("'dismissed'"), "l'agent ne classe jamais un signalement sans suite");
  assert.ok(corps("moderation_trancher").includes("'dismissed'"), "seul le pilote le fait (moderation_trancher)");
  for (const f of ["moderation_poser_masque(text,text,text,text)", "moderation_cible(text,text)", "moderation_apercu(text,text)", "moderation_signalements_de(text,text,boolean)"]) {
    assert.ok(code.includes("revoke all on function public." + f + " from service_role"), f + " : pas même service_role");
  }
  // LIRE EN ENTIER n'est pas une porte sur toute la base : seulement une cible qui a un DOSSIER (une remontée ou un masquage
  // de l'agent, un masque, un signalement), en lecture seule (STABLE : la fonction ne peut rien écrire), et jamais pour un
  // client. ⚠️ « L'agent l'a lu » ne fait PAS un dossier : il lit tout — un examen conclu « rien » n'ouvre rien.
  const lire = corps("moderation_lire");
  assert.match(lire, /returns jsonb\s+language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.match(lire, /if not exists \(select 1 from public\.moderation_examens e where e\.target_type = p_type and e\.target_id = p_id and e\.suite <> 'rien'\)\s+and not exists \(select 1 from public\.contenus_masques m where m\.target_type = p_type and m\.target_id = p_id\)\s+and not exists \(select 1 from public\.moderation_signalements_de\(p_type, p_id, false\)\) then\s+return jsonb_build_object\('ok', false, 'raison', 'sans_dossier'\);/);
  assert.ok(lire.indexOf("'sans_dossier'") < lire.indexOf("public.moderation_cible(p_type, p_id)"), "le dossier est vérifié AVANT de lire la cible");
  assert.ok(!/\b(insert|update|delete)\b/i.test(lire), "elle n'écrit rien");
  // Ce à quoi il répond est rendu EN ENTIER (la cible n'en garde que 600 signes, pour le modèle) ; au-delà de sa borne, elle le DIT.
  assert.match(lire, /'contexte', left\(coalesce\(v_contexte, ''\), 20000\), 'contexte_coupe', char_length\(coalesce\(v_contexte, ''\)\) > 20000,/);
  // L'aperçu porte la MARQUE du contenu, au signe près : l'écran sait par elle qu'une lecture entière est périmée.
  assert.ok(corps("moderation_apercu").includes(String.raw`'marque', md5(c.texte || E'\x1f' || coalesce(c.annexes, '') || E'\x1f' || coalesce(c.contexte, '')))`));
  assert.match(corps("moderation_etat"), /'type', a\.t, 'id', a\.id, 'marque', public\.moderation_apercu\(a\.t, a\.id\) ->> 'marque'\)/, "l'avis d'un signalement porte la marque de sa cible");
  assert.match(code, /'moderation_apercu\(text,text\)', 'moderation_lire\(text,text\)',/, "toutes deux dans la liste des droits retirés aux clients");
  // Les déclencheurs de file n'échouent jamais vers l'appelant.
  for (const f of ["moderation_mettre_en_file", "moderation_signalement_en_file"]) assert.match(corps(f), /exception when others then\s+raise warning/, f);
  // Les tables de l'agent ne gardent ni le texte jugé, ni l'auteur à côté d'un verdict.
  const examens = SQL.slice(SQL.indexOf("create table if not exists public.moderation_examens"), SQL.indexOf("create index if not exists moderation_examens_cible"));
  assert.ok(!/\b(texte|content|contenu|extrait|auteur|author_id|user_id)\b/.test(examens.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n")));
  const debit = SQL.slice(SQL.indexOf("create table if not exists public.moderation_debit"), SQL.indexOf("do $droits$"));
  assert.ok(!/\b(categorie|gravite|suite|raison|detresse)\b/.test(debit), "le débit d'un auteur est un nombre, jamais un verdict");
  // Ce que personne n'a lu n'est jamais classé « rien ».
  assert.ok(!/'rien'/.test(corps("moderation_relacher")), "un contenu non jugé remonte, il n'est pas blanchi");
  // Un signalement n'entre en file que si sa cible existe, et une fois.
  const s = corps("moderation_signalement_en_file");
  assert.match(s, /continue when c\.auteur is null;/);
  assert.match(s, /e\.origine = 'signalement'\);/);
  // Le pré-tri ne prévient l'auteur que s'il masque LUI-MÊME.
  assert.match(corps("trg_reports_pretri"), /m\.decision is null and m\.source = 'signalements'\) then/);
});

test("⑤ au moment de masquer, la base ne croit pas son appelant", () => {
  const c = corps("moderation_conclure");
  const avant = (a, b) => c.indexOf(a) > 0 && c.indexOf(a) < c.indexOf(b);
  const POSE = "public.moderation_poser_masque(p_type, p_id, 'agent', p_categorie)";
  assert.ok(c.includes(POSE));
  // EST-CE ENCORE LE TEXTE JUGÉ ? La ligne de file est verrouillée, la cible RELUE, et son empreinte comparée à celle du
  // texte jugé — AVANT tout. Changé : rien n'est masqué (sauf la troisième fois en une heure), un « grave » remonte.
  assert.match(c, /from public\.moderation_file where target_type = p_type and target_id = p_id for update;\s+if not found then/);
  assert.match(c, /v_touche := f\.entre_le is distinct from p_entre_le;/);
  assert.match(c, /v_change := case when p_empreinte is null then v_touche else c\.empreinte is distinct from p_empreinte end;/);
  assert.match(c, /v_retouche := v_touche and not v_change;/);
  // « La troisième fois » : seuls comptent les verdicts qui VOULAIENT masquer (les seuls consignés sous « modifie »), et pas
  // ceux auxquels le pilote a déjà répondu « rien ».
  assert.match(c, /v_voulu := p_suite = 'masque' and v_grave;/);
  assert.match(c, /if v_change and not \(v_voulu\s+and \(select count\(\*\) from public\.moderation_examens e\s+where e\.target_type = p_type and e\.target_id = p_id and e\.raison = 'modifie' and e\.avis is distinct from 'rien'\s+and e\.examine_le > now\(\) - interval '1 hour'\) >= 2\) then/);
  assert.match(c, /if v_voulu or v_detresse then\s+insert into public\.moderation_examens/);
  assert.match(c, /case when v_voulu then 'modifie' else 'detresse' end, left\(p_revision, 60\)\);/);
  // Réécrit sans cesse : lu quatre fois dans l'heure, et jugé sain une fois de plus — il remonte.
  assert.match(c, /if v_suite = 'rien' and v_raison is distinct from 'deja_tranche' and v_raison is distinct from 'disparu'\s+and \(select count\(\*\) from public\.moderation_examens e\s+where e\.target_type = p_type and e\.target_id = p_id and e\.examine_le > now\(\) - interval '1 hour'\) >= 4 then\s+v_suite := 'a_voir'; v_raison := 'instable';/);
  // … et les lectures JETÉES d'affilée se comptent : à la troisième, il remonte aussi (sans ce compte, réécrire son texte
  // pendant chaque lecture suffisait à n'être jamais lu). Une réécriture ne remet PAS ce compte à zéro.
  assert.match(c, /update public\.moderation_file set jetes = jetes \+ 1 where target_type = p_type and target_id = p_id returning jetes into v_jetes;\s+if coalesce\(v_jetes, 0\) >= 3 then\s+update public\.moderation_file set jetes = 0 where target_type = p_type and target_id = p_id;\s+insert into public\.moderation_examens \(target_type, target_id, origine, detresse, suite, raison, revision\)\s+values \(p_type, p_id, v_origine, false, 'a_voir', 'instable', left\(p_revision, 60\)\);/);
  assert.ok(!/jetes/.test(corps("moderation_mettre_en_file")), "le déclencheur de mise en file ne touche pas au compte des lectures jetées");
  // Ce que l'agent voulait masquer reste à l'écran tant que le pilote n'a pas répondu, même relu « rien » depuis.
  const etat = corps("moderation_etat");
  assert.match(etat, /voulus as \(\s+select distinct on \(e\.target_type, e\.target_id\) e\.\*\s+from public\.moderation_examens e\s+where e\.raison = 'modifie' and e\.suite = 'a_voir' and e\.avis is null and not e\.detresse\s+order by e\.target_type, e\.target_id, e\.examine_le desc, e\.id desc/);
  // Un texte réécrit sans cesse aussi — mais il CÈDE à toute remontée plus récente du même contenu : montré à sa place, il
  // cachait un verdict « grave, peu sûr » derrière une carte sans gravité, rangée en dernière classe.
  assert.match(etat, /instables as \(\s+select distinct on \(e\.target_type, e\.target_id\) e\.\*\s+from public\.moderation_examens e\s+where e\.raison = 'instable' and e\.suite = 'a_voir' and e\.avis is null and not e\.detresse\s+and not exists \(select 1 from dernier d where d\.target_type = e\.target_type and d\.target_id = e\.target_id\s+and d\.suite = 'a_voir' and d\.avis is null\)/);
  assert.match(etat, /select t\.\* from instables t\s+where not exists \(select 1 from public\.contenus_masques m where m\.target_type = t\.target_type and m\.target_id = t\.target_id\)\s+and not exists \(select 1 from detresses x where x\.suite = 'a_voir' and x\.target_type = t\.target_type and x\.target_id = t\.target_id\)\s+and not exists \(select 1 from voulus v where v\.target_type = t\.target_type and v\.target_id = t\.target_id\)/);
  // Sur la carte d'un signalement : ce que l'agent VOULAIT, puis « réécrit sans cesse » s'il n'a pas cédé, sinon la dernière lecture.
  assert.match(etat, /juges as \(\s+select v\.target_type, v\.target_id, v\.gravite, v\.categorie, v\.confiance, v\.raison, v\.examine_le from voulus v\s+union all\s+(?:--[^\n]*\n\s+)?select t\.target_type, t\.target_id, t\.gravite, t\.categorie, t\.confiance, t\.raison, t\.examine_le from instables t\s+where not exists \(select 1 from voulus v where v\.target_type = t\.target_type and v\.target_id = t\.target_id\)\s+union all\s+(?:--[^\n]*\n\s+)?select d\.target_type, d\.target_id, d\.gravite, d\.categorie, d\.confiance, d\.raison, d\.examine_le from dernier d\s+where not exists \(select 1 from voulus v where v\.target_type = d\.target_type and v\.target_id = d\.target_id\)\s+and not exists \(select 1 from instables t where t\.target_type = d\.target_type and t\.target_id = d\.target_id\)/);
  // Chaque classe a SES places (trente détresses, dix pour chacune des trois autres) : aucune ne prend celles d'une autre.
  assert.match(etat, /row_number\(\) over \(partition by v\.classe order by v\.rang, v\.examine_le, v\.id\) as place from vues v\) w\s+where \(w\.classe = 0 and w\.place <= 30\) or \(w\.classe <> 0 and w\.place <= 10\)\) x\)/);
  // Un verdict JETÉ libère la réservation (un texte VIDÉ pendant l'examen ne revient pas en file de lui-même : la ligne restait
  // « prise, pas conclue », ce que le module lit comme une base en panne) ; une lecture ABOUTIE clôt le compte des jetées.
  assert.match(c, /perform public\.moderation_compter\(f\.auteur, f\.voie\);\s+(?:--[^\n]*\n\s+)+update public\.moderation_file set pris_le = null where target_type = p_type and target_id = p_id;/);
  assert.match(c, /elsif \(v_touche or v_change\) and not v_pose then\s+(?:--[^\n]*\n\s+)+update public\.moderation_file set jetes = 0 where target_type = p_type and target_id = p_id;\s+else/);
  assert.ok(avant("v_change := case", POSE) && avant("select * into c from public.moderation_cible(p_type, p_id);", "v_change := case"));
  // Retouché ou changé sans aboutir à un masque : le texte neuf n'a pas été lu — il RESTE en file.
  assert.match(c, /elsif \(v_touche or v_change\) and not v_pose then/);
  // La machine ne reprend pas derrière le pilote : sa réponse — à la remontée comme au signalement — annule la REPRISE.
  assert.match(c, /pas_avant = now\(\) \+ interval '20 minutes', reprise = true/);
  assert.match(corps("moderation_avis"), /delete from public\.moderation_file where target_type = e\.target_type and target_id = e\.target_id and reprise;/);
  assert.match(corps("moderation_signalement_traite"), /delete from public\.moderation_file f\s+where f\.reprise/);
  assert.match(corps("moderation_mettre_en_file"), /set origine = 'publication', auteur = excluded\.auteur, entre_le = now\(\), pris_le = null, essais = 0,\s+pas_avant = null, reprise = false;/, "un texte modifié est un texte neuf");
  // L'amorçage, l'interrupteur, le mode, l'étalonnage de CE juge : relus en base, dans cet ordre, avant le masque.
  for (const garde of ["v_origine = 'amorce'", "rg.actif is distinct from true", "rg.mode is distinct from 'applique'", "(rg.etalonnage ->> 'ok') is distinct from 'true'", "(rg.etalonnage ->> 'revision') is distinct from p_revision",
    "pg_advisory_xact_lock", "exists (select 1 from public.contenus_masques m where m.target_type = p_type and m.target_id = p_id)"]) {
    assert.ok(avant(garde, POSE), garde);
  }
  // Une détresse n'est jamais effacée par un « rien » de la base.
  assert.match(c, /if v_detresse and v_suite = 'rien' then v_suite := 'a_voir'; v_raison := 'detresse'; end if;/);
  // Masqué, un commentaire ou une réponse sort du journal de diffusion en direct (un abonné du fil se le ferait rejouer).
  assert.match(corps("moderation_poser_masque"), /delete from realtime\.messages m where m\.payload ->> ''table'' = \$1 and m\.payload -> ''record'' ->> ''id'' = \$2/);
  // Le pilote qui masque pose un masque EN ATTENTE : rétablissable d'un toucher, contestable.
  assert.ok(!/'garde'/.test(corps("moderation_avis")) && !/decision/.test(corps("moderation_poser_masque").split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n").replace("on conflict (target_type, target_id) do nothing", "")));
});

test("⑥ aucune migration à venir ne réécrit une lecture du fil sans la garde du masque", () => {
  // `fil_compteurs` et `interactions_cibles` (SECURITY DEFINER, ouvertes aux visiteurs) sont complétées EN PLACE par la
  // migration de l'agent. Une migration ULTÉRIEURE qui les redéfinirait sans la ligne « moderation_agent : masque »
  // rendrait à tout le monde les commentaires et les réponses masqués — en silence. (Le rejeu de leur fichier
  // d'origine, lui, ne peut pas être empêché d'ici : `moderation_etat` le DIT au pilotage, `lectures_gardees`.)
  const MARQUE = "moderation_agent : masque";
  assert.equal([...SQL.matchAll(/moderation_agent : masque/g)].length >= 3, true);
  assert.match(corps("moderation_etat"), /'lectures_gardees',/);
  const apres = fs.readdirSync("migrations").filter((f) => f.endsWith(".sql")).filter((f) => {
    const d = /(\d{4}-\d{2}-\d{2})\.sql$/.exec(f);
    return d && d[1] >= "2026-12-23" && f !== "migration_moderation_agent_2026-12-23.sql";
  });
  for (const f of apres) {
    const t = fs.readFileSync("migrations/" + f, "utf8");
    if (/create (or replace )?function public\.(fil_compteurs|interactions_cibles)\s*\(/i.test(t)) assert.ok(t.includes(MARQUE), f + " redéfinit une lecture du fil sans la garde du masque");
  }
  // Le pilotage sait le dire.
  assert.match(AGENT, /e\.lectures_gardees === false\) return \{ etat: "lectures"/);
});

test("⑦ ce que le module ENVOIE est ce que la base ATTEND : les noms des arguments de chaque fonction appelée", () => {
  // Le `rpc` des suites du module est un double : un argument renommé d'un seul côté (ou un quatorzième oublié) ne s'y
  // verrait pas, et en production PostgREST répondrait « fonction introuvable » à chaque conclusion.
  const INDEX = fs.readFileSync("supabase/functions/pilotage/index.ts", "utf8");
  const signature = (nom) => {
    const m = new RegExp("create or replace function public\\." + nom + "\\(([^)]*)\\)").exec(SQL);
    assert.ok(m, nom + " est dans la migration");
    return m[1].split(",").map((a) => a.trim().split(/\s+/)[0]).filter(Boolean).sort();
  };
  const envoyes = (source, nom) => {
    const d = source.indexOf('rpc("' + nom + '", {');
    assert.ok(d > 0, nom + " est appelée");
    // L'objet des arguments : de son accolade ouvrante à sa fermante (les expressions y sont sans accolade propre, sauf le battement).
    let i = source.indexOf("{", d), prof = 0, f = i;
    for (; f < source.length; f++) { if (source[f] === "{") prof++; else if (source[f] === "}" && --prof === 0) break; }
    return [...new Set([...source.slice(i, f).matchAll(/\b(p_[a-z_]+)\s*:/g)].map((m) => m[1]))].sort();
  };
  for (const nom of ["moderation_conclure", "moderation_prendre", "moderation_relacher", "moderation_noter_etalonnage", "moderation_battre"]) {
    assert.deepEqual(envoyes(AGENT, nom), signature(nom), nom);
  }
  assert.equal(signature("moderation_conclure").length, 14);
  assert.deepEqual(signature("moderation_agent_etat"), []);
  for (const nom of ["moderation_sonner", "moderation_regler", "moderation_avis", "moderation_trancher", "moderation_lire"]) {
    assert.deepEqual(envoyes(INDEX, nom), signature(nom), nom + " (fonction pilotage)");
  }
});
