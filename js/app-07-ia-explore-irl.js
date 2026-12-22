// ---- Affichage résultats IA ----
// Peint le bloc de réponse (en-tête + badge de source + corps + recherches liées).
// `bodyHtml` est déjà du HTML sûr (réponse IA échappée, ou HTML local maîtrisé).
function _aiRenderResult(query, bodyHtml, badge) {
  var resultContent = document.getElementById("aiResultContent");
  if (!resultContent) return;
  var related = aiGetRelated(query);
  var relatedHTML = related.length
    ? '<div class="ai-section-label" style="margin-top:18px;">Recherches liées</div>' +
      '<div class="ai-related">' +
        related.map(function(s) {
          return '<button class="ai-related-btn" onclick="sendAIQuery(\'' + s.replace(/'/g, "\\'") + '\')">' + escapeHtml(s) + '</button>';
        }).join("") +
      '</div>'
    : "";
  resultContent.innerHTML =
    '<div class="ai-result-header">' +
      '<div class="ai-result-query">"' + escapeHtml(query) + '"</div>' +
      '<button class="ai-result-back" onclick="aiShowHome()">‹ Retour</button>' +
    '</div>' +
    '<div style="display:inline-flex;align-items:center;gap:6px;background:rgba(124,58,237,0.08);border:1px solid rgba(124,58,237,0.2);border-radius:20px;padding:4px 10px;font-size:11px;color:var(--muted);margin-bottom:12px;">' +
      badge +
    '</div>' +
    bodyHtml +
    relatedHTML;
}

// Interroge l'Edge Function `ask-ai` (Claude) avec un timeout. Renvoie le texte
// de réponse, ou null si indisponible (fonction non déployée, hors-ligne, pas de
// session, erreur, timeout) → le client retombe alors sur le moteur local.
async function _aiAskRemote(query, timeoutMs) {
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal || !supa.functions) return null;
    var invoke = supa.functions.invoke("ask-ai", { body: { query: query } });
    var timeout = new Promise(function(resolve) { setTimeout(function(){ resolve({ _timeout: true }); }, timeoutMs || 8000); });
    var res = await Promise.race([invoke, timeout]);
    if (!res || res._timeout) return null;
    if (res.error) return null;
    var txt = res.data && res.data.text;
    return (typeof txt === "string" && txt.trim()) ? txt.trim() : null;
  } catch (e) { return null; }
}

// Transforme le texte brut de l'IA en HTML sûr : échappe tout, puis rend les
// sauts de ligne et les puces « - » simples. Pas d'HTML arbitraire de l'IA.
function _aiTextToHtml(text) {
  var lines = String(text).split(/\n+/).map(function(l){ return l.trim(); }).filter(Boolean);
  var html = "";
  var inList = false;
  lines.forEach(function(l) {
    var m = l.match(/^[-*•]\s+(.*)$/);
    if (m) {
      if (!inList) { html += '<ul style="margin:6px 0 6px 18px;padding:0;">'; inList = true; }
      html += '<li style="margin:2px 0;">' + escapeHtml(m[1]) + '</li>';
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += '<p style="margin:6px 0;line-height:1.5;">' + escapeHtml(l) + '</p>';
    }
  });
  if (inList) html += '</ul>';
  return '<div class="ai-answer" style="font-size:14px;color:var(--text);">' + html + '</div>';
}

function sendAIQuery(forceQuery) {
  var inp = document.getElementById("aiInput");
  var query = (forceQuery || (inp ? inp.value : "")).trim();
  if (query && query.trim()) saveAiHistory(query.trim());
  if (!query) return;
  if (inp) inp.value = "";

  var home = document.getElementById("aiHome");
  var resultContent = document.getElementById("aiResultContent");
  if (!resultContent) return;

  // Passer en mode résultats
  if (home) home.style.display = "none";
  resultContent.style.display = "block";

  // Afficher loading
  resultContent.innerHTML =
    '<div class="ai-result-header">' +
      '<div class="ai-result-query">"' + escapeHtml(query) + '"</div>' +
      '<button class="ai-result-back" onclick="aiShowHome()">‹ Retour</button>' +
    '</div>' +
    '<div class="ai-loading">' +
      '<div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div>' +
      '<span>Réflexion en cours…</span>' +
    '</div>';

  // 1) On tente l'IA Claude (Edge Function). 2) Repli automatique et transparent
  // sur le moteur local si elle n'est pas déployée / indisponible → l'assistant
  // marche toujours, l'IA « réelle » l'améliore quand le secret est posé.
  _aiAskRemote(query, 9000).then(function(remote) {
    // La requête a pu être remplacée entre-temps (l'utilisateur a reposé une
    // question) — ne peindre que si l'écran affiche toujours CETTE requête.
    var cur = document.querySelector("#aiResultContent .ai-result-query");
    if (cur && cur.textContent !== '"' + query + '"') return;
    if (remote) {
      _aiRenderResult(query, _aiTextToHtml(remote), "Assistant PASSIO");
    } else {
      // ⚠️ `aiGenerateResponse` est ASYNCHRONE depuis le 2026-09-12 : elle
      // consulte le référentiel des 5 001 passions, ce qui peut demander de le
      // charger. Sans ce `.then`, `_aiRenderResult` recevrait la PROMESSE et
      // peindrait « [object Promise] » — un défaut qui s'affiche en toutes
      // lettres et qu'aucune gate statique ne voit.
      // ⚠️ La garde « la question a-t-elle changé ? » est REJOUÉE ici, et ce
      // n'est pas une redite : celle du dessus a été évaluée AVANT cette
      // attente-là, qui est la plus longue des deux.
      aiGenerateResponse(query).then(function (local) {
        var cur2 = document.querySelector("#aiResultContent .ai-result-query");
        if (cur2 && cur2.textContent !== '"' + query + '"') return;
        _aiRenderResult(query, local, "Suggestions PASSIO");
      });
    }
  });
}

function aiShowHome() {
  var home = document.getElementById("aiHome");
  var resultContent = document.getElementById("aiResultContent");
  if (home) home.style.display = "block";
  if (resultContent) { resultContent.style.display = "none"; resultContent.innerHTML = ""; }
  var inp = document.getElementById("aiInput");
  if (inp) { inp.value = ""; inp.focus(); }
}

function aiGetRelated(query) {
  var ql = query.toLowerCase();
  if (ql.includes("photo")) return ["Ressources photographie", "Créateurs photo", "Events photo IRL"];
  if (ql.includes("musiqu") || ql.includes("guitare")) return ["Ressources musique", "Tendances musique 2026", "Events musique IRL"];
  if (ql.includes("cuisi")) return ["Débuter en cuisine", "Ressources cuisine", "Events cuisine IRL"];
  if (ql.includes("irl") || ql.includes("event")) return ["Créateurs à suivre", "Rencontrer des passionnés", "Sorties près de chez moi"];
  return ["Events IRL cette semaine", "Créateurs à suivre", "Rencontrer des passionnés"];
}

// ══════════════════════════════════════════════════════════════════════════
// LA RECHERCHE DE LA PAGE « RECHERCHER » — 2026-09-03
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ ELLE NE CHERCHAIT QUE DANS LE SOCLE EMBARQUÉ. `PASSIONS.filter(label
// contient la frappe)` : 19 libellés, une comparaison littérale, aucun alias,
// aucun pluriel, aucun accent replié. Taper « enduro », « astrophoto » ou
// « guitares » ne rendait RIEN — alors que « Moto enduro », « Astrophotographie »
// et « Guitare » sont publiables en production depuis le 2026-09-01.
//
// Elle passe désormais par `PassioPassions.chercherAsync` : le référentiel plat
// entier (5 001 passions), le même barème que le sélecteur des sept surfaces —
// exact, alias, préfixe, milieu de libellé, repli au singulier, mots dans le
// désordre — et le repli serveur pour ce que l'index local par préfixe ne
// rattrape pas. Le socle reste le repli quand le lot est coupé.
//
// ⚠️ DEUX DÉFAUTS DE FLUX RÉPARÉS AU PASSAGE, tous deux invisibles à trois
// comptes de beta et coûteux au-delà :
//   ① AUCUN ANTI-REBOND. Chaque frappe partait en requête `profiles` : taper
//      « guitare » lançait sept recherches réseau. 160 ms d'attente, comme le
//      sélecteur.
//   ② AUCUNE ANNULATION. Les réponses s'écrivaient dans l'ordre d'ARRIVÉE :
//      une requête lente partie sur « gui » écrasait le résultat de « guitare ».
//      Un jeton monotone jette toute réponse devenue obsolète.
// ══════════════════════════════════════════════════════════════════════════
var _exSearchJeton = 0;      // annulation des recherches dépassées
var _exSearchTimer = null;   // anti-rebond
var EX_SEARCH_DEBOUNCE = 160;

// LOT-11 (audit UX/UI du 2026-11-10, REC-C07) — LE PANNEAU DE RÉSULTATS SE FERME.
// Il ne se fermait qu'en vidant le champ lettre à lettre. Croix d'effacement de
// 44 px, Échap et toucher hors du panneau le ferment ; revenir dans un champ
// rempli rouvre les résultats.
function exFermerResultats() {
  var r = document.getElementById("exploreSearchResults");
  if (r) r.style.display = "none";
}
function exRouvrirResultats() {
  var inp = document.getElementById("explorerSearch");
  if (inp && inp.value.trim()) filterExplore();
}
function exEffacerRecherche() {
  var inp = document.getElementById("explorerSearch");
  if (inp) { inp.value = ""; try { inp.focus(); } catch (e) {} }
  filterExplore();
}
(function _brancherFermetureRecherche() {
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var r = document.getElementById("exploreSearchResults");
    if (r && r.style.display !== "none") exFermerResultats();
  });
  document.addEventListener("click", function (e) {
    var r = document.getElementById("exploreSearchResults");
    if (!r || r.style.display === "none") return;
    var zone = r.parentNode;
    if (zone && !zone.contains(e.target)) exFermerResultats();
  }, true);
})();
// LOT-11 (REC-C06) : le panneau descend jusqu'au bas de l'écran au lieu de 360 px.
function _exHauteurPanneau(r) {
  try {
    var haut = r.getBoundingClientRect().top;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    r.style.maxHeight = Math.max(240, Math.floor(vh - haut - 16)) + "px";
  } catch (e) {}
}

function filterExplore() {
  var inp = document.getElementById("explorerSearch");
  var results = document.getElementById("exploreSearchResults");
  if (!results) return;
  var query = inp ? inp.value : "";
  var croix = document.getElementById("explorerClear");
  if (croix) croix.hidden = !query;

  if (_exSearchTimer) { clearTimeout(_exSearchTimer); _exSearchTimer = null; }
  _exSearchJeton++;

  if (!query || query.trim().length < 1) {
    _exSearchJeton++;                       // toute réponse en vol devient caduque
    results.style.display = "none";
    results.innerHTML = "";
    return;
  }

  results.style.display = "block";
  _exHauteurPanneau(results);
  results.innerHTML = "<div style='padding:14px;text-align:center;color:var(--muted);font-size:13px;'>Recherche…</div>";
  _exSearchTimer = setTimeout(function () { _exSearchLancer(query.trim()); }, EX_SEARCH_DEBOUNCE);
}

// Passions correspondant à la frappe. Rend une PROMESSE : le référentiel plat
// n'est chargé qu'au premier usage réel de la recherche, et c'en est un.
// LOT-11 (REC-C08, REC-C12) — Passions qui ont des publications RÉELLES (le même
// compte que la tuile des tendances), et recherche dans le socle embarqué.
function _exPassionsActivesHTML(n) {
  var ps = (typeof passionsAvecPublications === "function") ? passionsAvecPublications().slice(0, n) : [];
  if (!ps.length) return "";
  return "<div class='ex-suggestions' style='padding:4px 14px 12px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;'>"
    + ps.map(function (p) {
      return "<button type='button' class='pill' onclick=\"openPassionExplorer('" + escapeJsArg(p.id) + "');exFermerResultats();\">" + escapeHtml(p.emoji || "✨") + " " + escapeHtml(p.label) + "</button>";
    }).join("") + "</div>";
}
function _exRechercheLocaleHTML(query) {
  var q = (typeof plierRecherche === "function") ? plierRecherche(query) : String(query || "").toLowerCase();
  var ps = PASSIONS.filter(function (p) { return p && p.label && ((typeof plierRecherche === "function") ? plierRecherche(p.label) : p.label.toLowerCase()).indexOf(q) >= 0; }).slice(0, 6);
  if (!ps.length) return "";
  return ps.map(function (p) {
    return "<div onclick=\"openPassionExplorer('" + escapeJsArg(p.id) + "');exFermerResultats();\" style='display:flex;align-items:center;gap:12px;padding:10px 14px;cursor:pointer;border-top:1px solid var(--border);'>"
      + "<div style='font-size:20px;'>" + escapeHtml(p.emoji || "✨") + "</div><div style='font-weight:700;font-size:13px;'>" + escapeHtml(p.label) + "</div></div>";
  }).join("");
}

function _exChercherPassions(q) {
  var repliSocle = function () {
    var ql = q.toLowerCase();
    return PASSIONS.concat(state.user.customPassions || []).filter(function (p) {
      return p && p.label && p.label.toLowerCase().indexOf(ql) >= 0;
    }).slice(0, 6);
  };
  try {
    if (window.PassioPassions && PassioPassions.actif()) {
      return PassioPassions.chercherAsync(q, { limite: 6, serveur: true })
        .then(function (r) {
          // ⚠️ Une passion PERSO n'est pas dans le référentiel : elle vit sur le
          // profil de cette personne. La jeter la rendrait introuvable depuis
          // l'écran même qui sert à retrouver ses passions.
          var ql = q.toLowerCase();
          var perso = (state.user.customPassions || []).filter(function (p) {
            return p && p.label && p.label.toLowerCase().indexOf(ql) >= 0;
          });
          return (r || []).concat(perso).slice(0, 6);
        })
        .catch(function (e) {
          // ⚠️ ON LOGUE AVANT DE REPLIER. Le repli, c'est le comportement
          // d'AVANT le lot : 19 libellés. Sans log, une `ReferenceError` dans le
          // `.then` ci-dessus est indiscernable d'un référentiel qui n'a rien à
          // proposer, et personne ne la voit jamais.
          try { diagLog("explorer chercher " + (e && e.message ? e.message : e)); } catch (_) {}
          return repliSocle();
        });
    }
  } catch (e) {}
  return Promise.resolve(repliSocle());
}

function _exSearchLancer(query) {
  var results = document.getElementById("exploreSearchResults");
  if (!results) return;
  var q = query.toLowerCase();
  var jeton = ++_exSearchJeton;

  var pPassions = query.startsWith("@") ? Promise.resolve([]) : _exChercherPassions(query);
  var pUsers = (typeof supa !== "undefined" && supa && typeof supaSearchUsers === "function")
    ? supaSearchUsers(query).catch(function () { return []; })
    : Promise.resolve([]);

  Promise.all([pPassions, pUsers]).then(function (paires) {
    // ⚠️ LA RÉPONSE D'UNE FRAPPE DÉPASSÉE NE PEINT RIEN. Sans ce garde, « gui »
    // arrivé en retard réécrivait l'écran de « guitare ».
    if (jeton !== _exSearchJeton) return;
    var cible = document.getElementById("exploreSearchResults");
    if (!cible) return;

    var fp = paires[0] || [];
    var supaUsers = paires[1] || [];

    var supaIds = new Set(supaUsers.map(function (u) { return u.id; }));
    var supaFormatted = supaUsers.map(function (u) {
      return {
        id: u.id,
        name: u.username || "Passionné",
        handle: u.handle,
        profileEmoji: u.emoji || "✨",
        avatar: u.color || "#8b5cf6",
        photoUrl: u.photoUrl || u.avatar_url || null,
        passions: (typeof passionsPubliques === "function") ? passionsPubliques(u.passions) : (u.passions || []),
        bio: u.bio || ""
      };
    });

    // Seed : on exclut les IDs déjà dans Supabase pour éviter les doublons
    var seedUsers = (state.seed.users || []).filter(function (u) {
      if (supaIds.has(u.id)) return false;
      var pw = passionById(u.passion);
      return (u.name || "").toLowerCase().includes(q)
        || (u.bio || "").toLowerCase().includes(q)
        || (pw && pw.label.toLowerCase().includes(q));
    }).slice(0, 5);

  // LOT-6 (audit UX/UI du 2026-11-10, REC-C03) : une personne qu'on a BLOQUÉE ne revient
  // pas comme suggestion ni comme résultat. Les garde-fous serveur restent inchangés.
    var fu = supaFormatted.concat(seedUsers).filter(function (u) { return !(typeof isBlocked === "function" && isBlocked(u.id)); }).slice(0, 8);

    if (fp.length === 0 && fu.length === 0) {
      // LOT-11 (REC-C08) : un « aucun résultat » qui aide à reformuler, et trois
      // passions qui ont des publications, à toucher.
      cible.innerHTML = "<div class='ex-aucun' style='padding:14px 16px;color:var(--muted);font-size:13px;text-align:center;'>Aucun résultat pour « " + escapeHtml(query) + " ».<br>Vérifie l'orthographe, ou essaie un mot plus court.</div>"
        + _exPassionsActivesHTML(3);
      return;
    }

    var html = "";

    // Passions
    if (fp.length) {
      html += "<div style='padding:8px 14px 4px;font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;'>Passions</div>";
      // LOT-11 (REC-C06) : trois passions, puis « Voir N autres passions » — qui
      // cherche un pseudo ne traverse plus six lignes avant les personnes.
      var _plus = fp.length > 3 ? fp.length - 3 : 0;
      fp.forEach(function(p, _i) {
        html += "<div" + (_i >= 3 ? " class='ex-passion-plus' hidden" : "") + " onclick=\"openPassionExplorer('" + escapeJsArg(p.id) + "','',\'" + escapeJsArg(p.label || p.id) + "\');document.getElementById('exploreSearchResults').style.display='none';\" style='display:flex;align-items:center;gap:12px;padding:10px 14px;cursor:pointer;border-bottom:1px solid var(--border);'>" +
          "<div style='width:38px;height:38px;border-radius:12px;background:#ede9fe;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;'>" + escapeHtml(p.emoji || "✨") + "</div>" +
          "<div style='flex:1;'><div style='font-weight:700;font-size:13px;color:var(--text);'>" + escapeHtml(p.label || p.id) + "</div></div>" +
          "<div style='font-size:11px;font-weight:700;color:var(--accent);'>Explorer →</div>" +
          "</div>";
      });
      if (_plus) {
        html += "<button type='button' class='ex-voir-plus' onclick=\"event.stopPropagation();this.parentNode.querySelectorAll('.ex-passion-plus').forEach(function(x){x.hidden=false});this.remove();\">Voir " + _plus + " autre" + (_plus > 1 ? "s passions" : " passion") + "</button>";
      }
    }

    // Utilisateurs
    if (fu.length) {
      html += "<div style='padding:8px 14px 4px;font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;'>Personnes</div>";
      fu.forEach(function(u) {
        // 2026-11-13 (Benjamin) : plus de passions sous le pseudo d'un
        // résultat de recherche — « trop chargé ». Nom (et bio) seulement.

        var _photo = _userPhoto(u);
        var _avContent = _photo
          ? "<img " + passioMediaProteges.attributImage(_photo) + "='" + safeUrlAttr(_photo) + "' style='width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;' onerror=\"this.style.display='none'\" />"
          : "<span style='font-size:18px;line-height:1;'>" + escapeHtml(u.profileEmoji || u.emoji || (u.name && u.name[0]) || "?") + "</span>";
        // Attribut style en quotes SIMPLES : une apostrophe dans la couleur d'un
        // autre compte en sortait. _cssColor refuse quotes, url( et expression(.
        var _avBgColor = _cssColor(u.avatar || u.color || "#8b5cf6");
        html += "<div onclick=\"openUserProfile('" + escapeJsArg(u.id) + "');document.getElementById('exploreSearchResults').style.display='none';\" style='display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;border-bottom:1px solid var(--border);'>" +
          "<div style='width:44px;height:44px;border-radius:50%;background:" + _avBgColor + ";display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;border:2px solid rgba(124,58,237,0.15);'>" + _avContent + "</div>" +
          "<div style='flex:1;min-width:0;overflow:hidden;'>" +
            "<div style='font-weight:700;font-size:13px;color:var(--text);margin-bottom:3px;'>" + escapeHtml(u.name||"") + "</div>" +
            identifiantHTML(u.handle) +
            (u.bio ? "<div style='font-size:11px;color:var(--muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'>" + escapeHtml(u.bio) + "</div>" : "") +
          "</div>" +
          "<div style='font-size:11px;font-weight:700;color:var(--accent);flex-shrink:0;margin-left:6px;'>Voir →</div>" +
          "</div>";
      });
    }

    cible.innerHTML = html;
  }).catch(function (e) {
    // ⚠️ LE PANNEAU EST MIS À « Recherche… » DE FAÇON SYNCHRONE et n'est réécrit
    // que dans le `.then` : un rejet non traité le laissait figé POUR TOUJOURS,
    // sans message ni log. Une recherche qui échoue doit le DIRE.
    try { diagLog("explorer recherche " + (e && e.message ? e.message : e)); } catch (_) {}
    if (jeton !== _exSearchJeton) return;
    var c = document.getElementById("exploreSearchResults");
    // LOT-11 (REC-C12) : hors ligne, on le DIT, et on cherche dans ce qu'on a.
    if (c) c.innerHTML = (typeof navigator !== "undefined" && navigator.onLine === false)
      ? "<div style='padding:14px 16px;color:var(--muted);font-size:13px;text-align:center;'>Tu es hors ligne : la recherche reprendra dès que le réseau revient.</div>" + _exRechercheLocaleHTML(query)
      : "<div style='padding:14px 16px;color:var(--muted);font-size:13px;text-align:center;'>La recherche n'a pas abouti. Réessaie.</div>";
  });
}

// `retourUserId` (2026-09-01) : d'où l'on vient, quand on vient d'un profil.
// ⚠️ `openModal` N'EMPILE PAS — ouvrir cette page depuis la modale d'un profil
// visité la REMPLACE. Sans chemin de retour, découvrir une passion faisait
// perdre la personne par qui on l'avait découverte : la fermeture rendait le
// fil, pas le profil. Le paramètre est facultatif, et les huit appels
// historiques (Explorer, tuiles de tendance, IA, passerelle UI-3) le laissent
// vide — ils viennent d'un écran, pas d'une modale, et n'ont rien à restituer.
function openPassionExplorer(pid, retourUserId, libelleConnu) {
  // ⚠️ `libelleConnu` (2026-09-03) — LA RECHERCHE SERVEUR PEUT RENDRE UNE PASSION
  // QUE LE RÉFÉRENTIEL EMBARQUÉ NE CONNAÎT PAS ENCORE. `fusionner`
  // (`passions-flat.js`) les garde volontairement : elles sont RÉELLES, la base
  // fait foi, elles sont seulement plus récentes que l'instantané JSON — c'est
  // même tout l'apport de la recherche serveur. Mais `passionById` ne les résout
  // ni par le socle ni par `parId`, et rendait donc son générique : la ligne de
  // résultat s'affichait « Astrophotographie » et la fiche s'ouvrait sur
  // « ✨ Passion ». L'appelant qui a le libellé sous la main le passe.
  //
  // ⚠️ C'EST DE L'AFFICHAGE, ET RIEN D'AUTRE. `estPassionCanonique` reste seule
  // juge de ce qui est publiable : aucune passion ne le devient parce qu'elle
  // sait s'afficher.
  var p = passionById(pid);
  if (libelleConnu && (!p || p.label === "Passion")) {
    p = { id: pid, emoji: (p && p.emoji) || "✨", label: String(libelleConnu), color: (p && p.color) || "#8b5cf6" };
  }
  // `passionById` rend TOUJOURS un objet (son générique en dernier recours) :
  // ce garde ne se déclenche que si quelqu'un la remplace un jour par une
  // fonction qui peut échouer. On le garde, il ne coûte rien.
  if (!p) { toast("Passion non trouvée"); return; }
  // ⚠️ `_parDefaut` EXCLU (même famille) : la fiche d'une passion annonçait
  // « tu as cette passion » sur le seul profil de remplissage.
  var hasProfile = (state.user.profiles || []).find(function(up) { return up.passion === pid && !up._parDefaut; });

  // ⚠️ LES CRÉATEURS NE SORTAIENT QUE DU SEED. Toute passion du référentiel plat
  // — c'est-à-dire tout ce que la recherche sait désormais trouver — affichait
  // donc « Pas encore de créateurs », y compris quand de vrais comptes la
  // portent. Le seed reste le repli de démonstration ; les comptes RÉELS sont
  // chargés juste après et se posent EN TÊTE.
  // LOT-6 (audit UX/UI du 2026-11-10, REC-C03) : une personne qu'on a BLOQUÉE ne revient
  // pas comme suggestion ni comme résultat. Les garde-fous serveur restent inchangés.
  var creators = (state.seed.users || []).filter(function(u) { return u.passion === pid && !(typeof isBlocked === "function" && isBlocked(u.id)); });

  // Un seul constructeur de ligne, et le moteur de suivi UNIQUE
  // (`toggleFollowUser`, app-04) : il garde `requireAuthentication`, sait
  // désuivre, et met le bouton à jour. Le `toast('Suivi·e')` d'avant ne suivait
  // personne — un bouton qui ment est pire qu'un bouton absent.
  function ligne(u) {
    var suivi = ((state.user.following || []).indexOf(u.id) >= 0);
    return '<div class="list-row" onclick="openUserProfile(\'' + escapeJsArg(u.id) + '\')">' +
      '<div class="avatar" style="background:' + avatarBg(u) + ';">' + avatarInner(u) + '</div>' +
      '<div class="list-row-body">' +
        '<div class="list-row-title">' + escapeHtml(u.name || "Passionné") + '</div>' +
        '<div class="list-row-meta">' + escapeHtml(u.bio || "") + '</div>' +
      '</div>' +
      // ⚠️ `data-follow-uid` ET PAS `id` : l'écran « Rechercher » émet déjà
      // `followBtn_<uid>` pour les mêmes comptes, et il PRÉCÈDE la modale dans le
      // document — `getElementById` retournait donc le bouton caché derrière.
      '<button class="btn small" data-follow-uid="' + escapeHtml(u.id) + '"' + attrsBoutonSuivi(u.id) +
        ' onclick="event.stopPropagation();toggleFollowUser(\'' + escapeJsArg(u.id) + '\',\'' + escapeJsArg(u.name || "") + '\')">' +
        libelleBoutonSuivi(u.id) + '</button>' +
    '</div>';
  }

  var vide = '<div class="empty"><div class="empty-text">Pas encore de créateurs</div></div>';
  var creatorsHTML = creators.length ? creators.map(ligne).join("") : vide;

  // Lot UI-8 : une passion ARCHIVÉE n'est pas « ta passion » — mais ce n'est pas
  // non plus une passion à créer (elle existe, rangée). On propose la
  // restauration, qui est le seul geste juste ici.
  var _v8Arch = false;
  try { _v8Arch = !!(hasProfile && hasProfile.archived && typeof passionsUnifieesActives === "function" && passionsUnifieesActives()); } catch (e) {}
  var profileBtn = _v8Arch
    ? '<button class="btn small ghost" onclick="restaurerPassion(\'' + escapeJsArg(hasProfile.id) + '\')">Restaurer cette passion</button>'
    : (hasProfile
      ? '<span class="pill active">Ta passion</span>'
      : '<button class="btn small primary pex-ajouter" onclick="quickCreateProfile(\'' + escapeJsArg(pid) + '\')">＋ Ajouter à mes passions</button>');

  // Le retour est un LIEN, pas une croix : la croix ferme déjà la modale, et
  // fermer ne ramène pas au profil. Le libellé nomme la destination.
  var retourHTML = retourUserId
    ? '<div class="passion-explorer-retour"><span class="link" role="button" tabindex="0"'
      + ' onclick="openUserProfile(\'' + escapeJsArg(String(retourUserId)) + '\')">← Retour au profil</span></div>'
    : '';

  // ⚠️ `p.emoji` ET `p.label` SONT ÉCHAPPÉS. Ils l'étaient partout ailleurs et
  // pas ici : une passion PERSO porte un libellé tapé par la personne, et il
  // arrivait tel quel dans le balisage de la modale.
  // `data-pex-page` (2026-12-12) : la page d'une passion est une MODALE, et
  // `openModal` n'empile pas — la porte de compte d'un visiteur la remplace.
  // Ce marqueur est ce qui la fait reconnaître (`cibleOuverte`, first-run) pour
  // la rouvrir une fois le compte créé.
  var html = ''
    + '<div class="modal-handle"></div>'
    + retourHTML
    + '<div class="pex-tete" data-pex-page="' + escapeHtml(String(pid)) + '" style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">'
    +   '<div style="font-size:42px;">' + escapeHtml(p.emoji || "✨") + '</div>'
    +   '<div>'
    +     '<div class="modal-title" style="margin:0;">' + escapeHtml(p.label || pid) + '</div>'
    +     '<div class="pex-compte" style="font-size:12px;color:var(--muted);">' + _pexCompteTexte(pid) + '</div>'
    +   '</div>'
    +   '<div style="margin-left:auto;">' + profileBtn + '</div>'
    + '</div>'
    + _pexActionsHTML(pid, p.label || pid)
    + _pexAgendaHoteHTML(pid)
    + _pexActivitesHTML(pid, p.label || pid)
    + '<div class="section-title" style="margin-top:6px;">Créateurs</div>'
    + '<div id="pexCreators">' + creatorsHTML + '</div>'
    + '<div id="pexLiees"></div>'
    + '<div class="section-title" style="margin-top:14px;">Publications</div>'
    // Un hôte NOMMÉ (2026-12-12) : les publications chargées APRÈS l'ouverture
    // (lien partagé sur un réseau lent, app-06 ⑩) y sont repeintes sans rouvrir
    // la page — `pexRafraichirPublications`.
    + '<div id="pexPublications" data-pex-pid="' + escapeHtml(String(pid)) + '">' + _pexPublicationsHTML(pid, p.label || pid) + '</div>'
    // ⚠️ EN BAS, ET DISCRET. Signaler n'est pas une action de découverte : la
    // placer en tête ferait d'une fiche de passion un formulaire de plainte.
    // `escapeJsArg` et non `escapeHtml` pour l'argument : le libellé passe dans
    // une chaîne JS simple-quotée d'un `onclick`, et le HTML décode `&#39;`
    // AVANT le parse JS — un nom avec apostrophe casserait le bouton.
    + '<div class="passion-explorer-signaler" style="margin-top:18px;text-align:center;">'
    +   '<span class="link" role="button" tabindex="0" data-tel="passion_signaler"'
    +   ' style="font-size:11.5px;color:var(--muted);"'
    +   ' onclick="reportPassion(\'' + escapeJsArg(String(pid)) + '\', \'' + escapeJsArg(String(p.label || pid)) + '\')">'
    +   'Signaler cette passion</span>'
    + '</div>';

  openModal(html);
  // LOT-11 (REC-C11) : la fiche s'ouvre EN HAUT — ouverte depuis un résultat, elle
  // héritait du défilement de la fiche précédente (scrollTop 1 226 mesuré).
  try { var _mc = document.getElementById("modalContent"); if (_mc) _mc.scrollTop = 0; } catch (e) {}

  _pexPeindreAgenda(pid, p.label || pid, retourUserId);
  _pexChargerCreateurs(pid, creators);
  _pexPeindreLiees(pid);
}

// LOT-11 (REC-C09) : UN compte, le même que la tuile des tendances — les
// publications RÉELLES (sans les exemples) ; la liste peut montrer des exemples.
function _pexCompteTexte(pid) {
  var n = (typeof nbPublicationsPassion === "function") ? nbPublicationsPassion(pid)
    : allFeedPosts().filter(function (x) { return x.passion === pid; }).length;
  return n + ' publication' + (n > 1 ? "s" : "");
}

// LOT-11 (REC-C09, REC-C17) : « 6 sur N » et un chemin vers le fil filtré ; une
// fiche vide propose d'être la personne qui commence.
function _pexPublicationsHTML(pid, label) {
  var posts = allFeedPosts().filter(function (x) { return x.passion === pid; });
  return posts.length
    ? posts.slice(0,6).map(renderPostHTML).join("")
      + (posts.length > 6 ? '<div class="pex-suite"><span>6 sur ' + posts.length + '</span> <button type="button" class="btn small ghost" onclick="closeModal();setFeedPassions([\'' + escapeJsArg(pid) + '\']);goTo(\'feed\')">Voir dans le fil</button></div>' : "")
    : '<div class="empty"><div class="empty-icon">✏️</div><div class="empty-text">Aucune publication pour l\'instant</div>'
      + '<button type="button" class="btn primary pex-publier" onclick="closeModal();publierSurPassion(\'' + escapeJsArg(pid) + '\')">Publier sur ' + escapeHtml(label || pid) + '</button></div>';
}

// Repeint les publications et leur compte de la page À L'ÉCRAN, si c'est bien
// celle de `pid` (`openModal` n'empile pas : une autre fenêtre a pu la
// remplacer). Rend vrai si la page a été repeinte. Appelée par le routeur de
// lien (app-06 ⑩) quand la lecture ciblée arrive après l'ouverture.
function pexRafraichirPublications(pid) {
  var mb = document.getElementById("modalBackdrop");
  var hote = document.getElementById("pexPublications");
  if (!mb || !mb.classList.contains("active") || !hote || hote.getAttribute("data-pex-pid") !== String(pid)) return false;
  var label = "";
  try { var t = document.querySelector("#modalContent [data-pex-page] .modal-title"); if (t) label = t.textContent || ""; } catch (e) {}
  hote.innerHTML = _pexPublicationsHTML(pid, label || pid);
  var compte = document.querySelector("#modalContent .pex-compte");
  if (compte) compte.textContent = _pexCompteTexte(pid);
  return true;
}

// ══════════════════════════════════════════════════════════════════════════
// LA PAGE D'UNE PASSION SE PARTAGE, ET ON Y PUBLIE (2026-12-12). Demande de
// Benjamin : « je voudrais envoyer le lien de la passion Métallerie dans un
// groupe WhatsApp pour qu'ils mettent du contenu, mais je ne peux pas ». La page
// n'avait aucun bouton de partage, et « Publier » n'y apparaissait que VIDE.
// Deux gestes en tête de page, pour TOUS — compte ou visiteur :
//   · « Publier » : le Studio sur cette passion, par le moteur existant de la
//     fiche vide (`publierSurPassion` : ajout au compte sous les mêmes
//     garde-fous que « Ajouter à mes passions »). Un VISITEUR passe d'abord par
//     la porte de compte (`requireAuthentication("publier")`), qui mémorise
//     CETTE page (`data-pex-page`) et la rouvre une fois le compte créé — rien
//     n'est rejoué : la personne retrouve la page et touche « Publier » ;
//   · « Partager » : la feuille de partage commune (`ouvrirFeuillePartage`),
//     avec le lien de `lienPartageDe("passion", …)` — `/passion/<id>` en
//     production (aperçu nommé chez WhatsApp), `#passion-<id>` ailleurs — que
//     le routeur d'app-06 ouvre pour un compte comme pour un visiteur.
// Coupure : `localStorage.passio_partage_passion_v1 = "0"` ou
// `window.PASSIO_PARTAGE_PASSION = false` retirent les deux boutons. Le lien,
// lui, reste lu : un lien déjà envoyé doit toujours ouvrir sa page.
// ══════════════════════════════════════════════════════════════════════════
function partagePassionActif() {
  try {
    if (window.PASSIO_PARTAGE_PASSION === false) return false;
    if (localStorage.getItem("passio_partage_passion_v1") === "0") return false;
  } catch (e) {}
  return true;
}

// ⚠️ `escapeJsArg` pour les deux arguments : ils passent dans une chaîne JS
// simple-quotée d'un `onclick`, et le libellé d'une passion CRÉÉE dans l'app a
// été tapé par quelqu'un (même règle que « Signaler cette passion »).
function _pexActionsHTML(pid, label) {
  if (!partagePassionActif()) return "";
  return '<div class="pex-actions" style="display:flex;gap:8px;margin:0 0 16px;">'
    + '<button type="button" class="btn primary pex-action-publier" data-tel="passion_publier"'
    +   ' style="flex:1;min-height:44px;" onclick="publierDepuisPassion(\'' + escapeJsArg(String(pid)) + '\')">Publier</button>'
    + '<button type="button" class="btn secondary pex-action-partager" data-tel="passion_partager"'
    +   ' style="flex:1;min-height:44px;display:inline-flex;align-items:center;justify-content:center;gap:6px;"'
    +   ' onclick="partagerPassion(\'' + escapeJsArg(String(pid)) + '\',\'' + escapeJsArg(String(label || "")) + '\')">'
    +   shareIconSvg(16) + ' Partager</button>'
    + '</div>';
}

function publierDepuisPassion(pid) {
  // Un visiteur (ou une session expirée) : la porte de compte, qui DIT pourquoi
  // et rouvre cette page ensuite. Rien n'est ajouté au compte avant.
  if (window.requireAuthentication && !requireAuthentication("publier")) return;
  try { closeModal(); } catch (e) {}
  publierSurPassion(pid);
}

function partagerPassion(pid, label) {
  var p = passionById(pid);
  // Le libellé AFFICHÉ fait foi : une passion lue en base pour un lien est
  // retenue par le référentiel, mais `openPassionExplorer` sait aussi peindre un
  // libellé que `passionById` ignore encore (son 3ᵉ argument).
  var nom = String(label || ((p && p.id === pid) ? p.label : "") || "").trim();
  var emoji = (p && p.id === pid && p.emoji) ? p.emoji + " " : "";
  var rawUrl = (typeof lienPartageDe === "function")
    ? lienPartageDe("passion", pid) : location.origin + location.pathname + "#passion-" + encodeURIComponent(pid);
  var url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "passion", pid, navigator.share ? "native" : "clipboard") : rawUrl;
  var n = (typeof nbPublicationsPassion === "function") ? nbPublicationsPassion(pid) : 0;
  var vignette = null;
  try {
    if (typeof photoPassionPartageeActive === "function" && photoPassionPartageeActive()
        && typeof passionPhotoPartagee === "function") vignette = passionPhotoPartagee(pid);
  } catch (e) { vignette = null; }
  ouvrirFeuillePartage({
    quoi: "passion",
    titre: emoji + (nom || "Passion"),
    extrait: n ? n + " publication" + (n > 1 ? "s" : "") : "",
    vignette: vignette,
    url: url,
    // Court : l'aperçu WhatsApp montre déjà le nom et la photo de la passion.
    message: nom ? "Viens partager ta passion " + nom + " sur PASSIO 👇" : "Viens partager ta passion sur PASSIO 👇",
    voit: "La personne qui reçoit le lien arrive sur la page " + (nom || "de cette passion")
      + ", même sans compte, et peut y publier en créant le sien.",
    idEnvoyer: "_sharePassionOutBtn",
  });
}

// Lot UI-4A6 (2026-12-04, demande de Benjamin) : l'AGENDA de la passion en tête
// de sa page — les 14 prochains jours d'un coup d'œil, puis toutes les activités
// prévues. L'hôte est posé ICI, AVANT le bouton « Voir les activités » ; le
// contenu est peint par `js/ui-v4a6-agenda.js` (drapeau `passio_ui_4a6`), qui
// masque alors ce bouton par CSS (borné au marqueur `data-v4a6-peint`). Coupé
// ou en échec, l'hôte reste VIDE et le bouton reste la porte vers Rencontrer.
function _pexAgendaHoteHTML(pid) {
  return '<div class="pex-agenda" id="pexAgenda" data-pid="' + escapeHtml(String(pid)) + '"></div>';
}

function _pexPeindreAgenda(pid, label, retourUserId) {
  try {
    if (window.PassioUIV4A6 && typeof PassioUIV4A6.peindrePassion === "function") PassioUIV4A6.peindrePassion(pid, label, retourUserId || "");
  } catch (e) { try { diagLog("pex agenda " + (e && e.message ? e.message : e)); } catch (_) {} }
}

// Les comptes RÉELS qui portent cette passion. Bornée, tolérante à l'échec, et
// elle ne peint que si la modale est TOUJOURS celle-ci — `openModal` n'empile
// pas, une réponse tardive écrirait sinon dans la modale suivante.
// LOT-3 (audit UX/UI du 2026-11-10, REC-C04) : la fiche d'une passion ne menait
// jamais à Rencontrer, même avec une activité de cette passion à venir — le
// parcours Découvrir → Rencontrer s'y arrêtait. Une porte corail (§5 : le corail
// signale le passage au réel) qui réutilise le moteur EXISTANT de la passerelle
// (`PassioUIV3.seeActivities` : Rencontrer filtré sur la passion, sans demande
// de position). Aucune fonction nouvelle ; sans le moteur, aucune porte.
function _pexActivitesHTML(pid, label) {
  try {
    if (!window.PassioUIV3 || typeof PassioUIV3.seeActivities !== "function") return "";
    var maintenant = Date.now();
    var n = (typeof allEvents === "function" ? allEvents() : []).filter(function (e) {
      return e && e.passion === pid && e.status !== "cancelled" && Number(e.date) > maintenant;
    }).length;
    var compte = n ? " · " + n + " à venir" : "";
    return '<button type="button" class="btn block pex-activites" data-tel="passion_activites"'
      + ' style="min-height:48px;margin:0 0 16px;background:var(--v4b-coral-texte,#c13d28);color:#fff;border-color:transparent;font-weight:800;"'
      + ' onclick="closeModal(); PassioUIV3.seeActivities(\'' + escapeJsArg(String(pid)) + '\')">'
      + 'Voir les activités ' + escapeHtml(String(label)) + compte
      + '</button>';
  } catch (e) { return ""; }
}

function _pexChargerCreateurs(pid, creatorsSeed) {
  var hote = document.getElementById("pexCreators");
  if (!hote || typeof supa === "undefined" || !supa) return;
  hote.setAttribute("data-pex-pid", pid);
  supa.from("profiles")
    .select("id, username, emoji, color, bio, avatar_url")
    // ⚠️ SUR `passion_id`, la colonne INDEXÉE (idx_profiles_passion), et pas sur
    // un `contains` de la colonne jsonb `passions` : celle-ci n'a AUCUN index en
    // production, la filtrer ferait un balayage complet à chaque ouverture de
    // fiche. On rate donc les comptes qui portent la passion en SECONDE — c'est
    // le compromis assumé tant qu'aucun index GIN n'existe.
    .eq("passion_id", pid)
    .not("username", "is", null)
    .limit(8)
    .then(function (r) {
      var cible = document.getElementById("pexCreators");
      // ⚠️ `openModal` N'EMPILE PAS : ouvrir une autre passion REMPLACE celle-ci,
      // et une réponse tardive écrirait alors les créateurs d'une passion dans
      // la fiche d'une autre. On vérifie que la fiche à l'écran est toujours la
      // nôtre — l'existence du nœud ne le prouve pas, il est recréé à l'identique.
      if (!cible || cible.getAttribute("data-pex-pid") !== pid) return;
      if ((r && r.error) || !r || !r.data || !r.data.length) return;
      var vus = Object.create(null);
      (creatorsSeed || []).forEach(function (u) { vus[u.id] = 1; });
      var reels = r.data.filter(function (u) {
        if (!u || !u.id || u.id === MY_UID || vus[u.id]) return false;
        // LOT-6 (REC-C03) : on ne bloque en pratique que de VRAIS comptes — ils
        // arrivent ici, chargés après le socle, et passent par le même filtre.
        if (typeof isBlocked === "function" && isBlocked(u.id)) return false;
        vus[u.id] = 1;
        return true;
      });
      if (!reels.length) return;
      var html = reels.map(function (u) {
        var suivi = ((state.user.following || []).indexOf(u.id) >= 0);
        var _av = { avatar: u.color || "#8b5cf6", profileEmoji: u.emoji || "✨", photoUrl: u.avatar_url || null };
        var nom = u.username || "Passionné";
        return '<div class="list-row" onclick="openUserProfile(\'' + escapeJsArg(u.id) + '\')">' +
          '<div class="avatar" style="background:' + avatarBg(_av) + ';">' + avatarInner(_av) + '</div>' +
          '<div class="list-row-body">' +
            '<div class="list-row-title">' + escapeHtml(nom) + '</div>' +
            '<div class="list-row-meta">' + escapeHtml(String(u.bio || "").slice(0, 60)) + '</div>' +
          '</div>' +
          '<button class="btn small" data-follow-uid="' + escapeHtml(u.id) + '"' + attrsBoutonSuivi(u.id) +
            ' onclick="event.stopPropagation();toggleFollowUser(\'' + escapeJsArg(u.id) + '\',\'' + escapeJsArg(nom) + '\')">' +
            libelleBoutonSuivi(u.id) + '</button>' +
        '</div>';
      }).join("");
      // Les vrais comptes d'abord ; le seed derrière, et seulement s'il en reste.
      var repli = (creatorsSeed && creatorsSeed.length) ? cible.innerHTML : "";
      if (repli.indexOf("class=\"empty\"") >= 0) repli = "";
      cible.innerHTML = html + repli;
    })
    .catch(function (e) {
      try { diagLog("explorer createurs " + (e && e.message ? e.message : e)); } catch (_) {}
    });
}

// « Passions proches » — SUGGÉRER, jamais filtrer, et rien ne nomme la relation
// (contrainte du référentiel plat : aucune arborescence à l'écran). C'est ce qui
// remplace utilement la hiérarchie qu'on a retirée : depuis « Moto enduro » on
// atteint « Motocross » sans jamais traverser une catégorie « Sports mécaniques ».
function _pexPeindreLiees(pid) {
  var hote = document.getElementById("pexLiees");
  if (!hote) return;
  hote.setAttribute("data-pex-pid", pid);
  function peindre() {
    var cible = document.getElementById("pexLiees");
    if (!cible || cible.getAttribute("data-pex-pid") !== pid) return;
    var l = [];
    try { l = PassioPassions.liees(pid, 6) || []; } catch (e) { l = []; }
    if (!l.length) { cible.innerHTML = ""; return; }
    cible.innerHTML = '<div class="section-title" style="margin-top:14px;">Passions proches</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + l.map(function (x) {
          return '<span class="pill" role="button" tabindex="0" style="cursor:pointer;"'
            + ' onclick="openPassionExplorer(\'' + escapeJsArg(x.id) + '\')">'
            + escapeHtml(x.emoji || "✨") + ' ' + escapeHtml(x.label || x.id) + '</span>';
        }).join("")
      + '</div>';
  }
  try {
    if (!window.PassioPassions || !PassioPassions.actif()) return;
    if (PassioPassions.pret()) { peindre(); return; }
    PassioPassions.charger().then(peindre).catch(function (e) {
      try { diagLog("explorer liees " + (e && e.message ? e.message : e)); } catch (_) {}
    });
  } catch (e) { try { diagLog("explorer liees_sync " + (e && e.message)); } catch (_) {} }
}

// ⚠️ CETTE FONCTION ÉTAIT UN SECOND MOTEUR D'AJOUT, ET SANS AUCUNE GARDE.
// Elle poussait directement dans `state.user.profiles` : ni plafond
// (`PASSIONS_OFFERTES`), ni quota de changements, ni journal, ni déduplication
// avec une entrée ARCHIVÉE de la même passion. Depuis la page d'une passion,
// « + Créer profil » ouvrait donc une quatrième, une cinquième, une dixième
// passion vivante — le plafond payant contourné par une porte que personne
// n'avait rattachée quand il a été posé (2026-09-01), et un doublon garanti si
// la passion existait déjà en archive.
//
// Elle DÉLÈGUE maintenant à `ajouterPassionAuCompte` (app-06), le moteur
// unique : c'est lui qui garde le plafond, restaure une archive au lieu de la
// dupliquer, et synchronise. Deux moteurs pour un même geste divergent toujours
// au premier correctif — la leçon de `sharePostInFeed` / `shareReelInFeed`.
// LOT-11 (REC-C17) : depuis la fiche VIDE d'une passion, « Publier sur … » ouvre
// le Studio avec cette passion choisie (ajoutée au compte si besoin, sous les
// mêmes garde-fous que « Ajouter à mes passions »).
function publierSurPassion(pid) {
  var vivante = function () { return (state.user.profiles || []).find(function (x) { return x.passion === pid && !x.archived && !x._parDefaut; }); };
  if (!vivante() && typeof ajouterPassionAuCompte === "function") ajouterPassionAuCompte(pid, "");
  var v = vivante();
  if (!v) return;   // refusé (plafond, passion non publiable) : la fenêtre l'a déjà dit
  state.user.currentProfileId = v.id;
  saveState();
  goTo("studio");
  try { renderStudio(); } catch (e) {}
}

function quickCreateProfile(pid) {
  if (typeof ajouterPassionAuCompte !== "function") return;
  const p = passionById(pid);
  const np = ajouterPassionAuCompte(pid, "");
  // `null` = refusé par le plafond (la fenêtre est déjà ouverte), OU restauré
  // depuis les archives (qui rend la main après avoir rendu l'écran). On ne
  // conclut donc pas sur la valeur rendue : on regarde si la passion est
  // VIVANTE, seule question qui décide de la suite.
  // ⚠️ `_parDefaut` EXCLU : sur un refus au plafond, cette recherche trouvait
  // le REMPLISSAGE et concluait « vivante » — on basculait `currentProfileId`
  // sur une passion que le compte ne possède pas, sans un mot (`np` est nul,
  // donc pas de toast). Même famille que `mesPassions` : la question posée est
  // « le compte possède-t-il cette passion MAINTENANT ? », et un remplissage
  // n'est pas une possession.
  const vivante = (state.user.profiles || []).find(function (x) { return x.passion === pid && !x.archived && !x._parDefaut; });
  if (!vivante) return;
  state.user.currentProfileId = vivante.id;
  saveState();
  renderTopbar();
  // LOT-11 (REC-C10) : on RESTE sur la fiche — elle montre désormais « Ta passion ».
  // Basculer vers Profil faisait quitter la découverte au milieu d'un geste.
  try { openPassionExplorer(pid); } catch (e) {}
  if (np) toast("✨ " + ((p && p.label) || "Passion") + " ajoutée à tes passions", "success");
}

// ======== IRL ========
let irlFilters = new Set(); // Multi-select: vide par défaut pour afficher TOUS les événements
let irlPassionFilters = new Set(); // Multi-select des profils
let irlDistanceFilter = "";
let irlTimeFilter = ""; // Filtre d'heure (format: "HH:MM")
let irlUserLocation = null; // Position actuelle de l'utilisateur { lat, lng }
let irlUserLocationError = false; // Erreur d'obtention de position
let irlSelectedCity = null; // Ville sélectionnée pour chercher des événements (null = ta position)
let irlSort = "soon";                     // "soon" | "near" | "popular"
let irlSearchQuery = "";                  // recherche texte (titre/ville/lieu/desc)
let irlShowPast = false;                  // événements terminés (plus d'onglet : filtre interne)

// ⚠️ NE PLUS pré-cocher les passions de l'utilisateur au premier rendu.
// Avant (jusqu'au 2026-07-21) : un compte avec UN profil « musique » voyait
// irlPassionFilters = {musique} ET une barre de passions ne contenant QUE ses
// propres passions → 31 des 35 événements à venir étaient masqués, sans aucun
// moyen de le savoir ni de les afficher (aucune tuile à cocher pour les autres
// passions, et le compteur de filtres excluait volontairement les passions).
// Défaut = AUCUN filtre = tout est visible ; les passions de l'utilisateur sont
// simplement remontées en tête de la barre.
// (fonction supprimée : plus aucun appelant, le défaut est « aucun filtre »)

// ===== Cycle de vie d'un événement (début / fin / annulation) =====
// Durée par défaut d'un événement sans fin explicite. Sans cette notion, un
// événement disparaissait de l'écran à la SECONDE où il commençait : impossible
// de retrouver l'adresse du truc auquel on se rend. (Colonne end_at, 2026-07-21.)
const IRL_DEFAULT_DURATION_MS = 2 * 3600000;

function _eventEndAt(ev) {
  if (!ev) return 0;
  if (typeof ev.endAt === "number" && ev.endAt > ev.date) return ev.endAt;
  if (ev.durationH) return ev.date + Math.round(parseFloat(ev.durationH) * 3600000);
  return ev.date + IRL_DEFAULT_DURATION_MS;
}

// ===== RSVP en 3 états + liste d'attente + check-in =====
// Un booléen « inscrit / pas inscrit » ment : beaucoup de gens sont intéressés
// sans être sûrs. Trois états honnêtes (going / maybe / declined) + une file
// d'attente quand c'est complet (cf. Partiful, Luma, Eventbrite).
const RSVP_LABELS = {
  going:    { label: "Je participe",    short: "✓ Je participe" },  // LOT-3 (PCS-C06) : un seul mot pour le geste, partout
  maybe:    { label: "Peut-être",       short: "Peut-être" },
  declined: { label: "Je ne peux pas",  short: "Je ne peux pas" },
  waitlist: {
    label: "Liste d'attente", short: "En attente",
    detail: "Si une place se libère et que c’est ton tour, tu recevras une notification. L’organisateur devra ensuite confirmer ta participation.",
    detailOrganisation: "Si une place se libère, la première personne en attente reçoit une notification. Tu dois ensuite confirmer sa participation.",
  },
};

// Mon état pour un événement. `state.user.eventRsvp` est la mémoire locale ;
// `joinedEvents` reste maintenu pour toute la compatibilité existante.
var _prochaineSortieAccueil = null;

function signalerChangementSortie() {
  if (document.hidden || !document.querySelector("#screen-irl.active")) return;
  const lecture = _prochaineSortieAccueil;
  if (lecture?.enCours && lecture.compte === MY_UID && lecture.etat === state) {
    // La réponse en vol peut précéder l'annulation ; relire une fois à sa fin.
    lecture.changement = true;
    return;
  }
  actualiserProchaineSortie(true);
}

async function actualiserProchaineSortie(force) {
  const carte = document.getElementById("prochaineSortie");
  if (!carte) return;
  const compte = typeof MY_UID === "string" ? MY_UID : "";
  const precedente = _prochaineSortieAccueil;
  const eligible = window._supaReal && typeof _compteAuthReel === "function" && _compteAuthReel();
  if (!eligible || precedente?.compte !== compte || precedente?.etat !== state) {
    carte.hidden = true;
    carte.onclick = null;
    clearTimeout(precedente?.expiration);
    _prochaineSortieAccueil = null;
  }
  if (!eligible || document.hidden || !document.querySelector("#screen-irl.active")) return;
  if (_prochaineSortieAccueil && (precedente.enCours || (!force && Date.now() < precedente.relireApres))) return;
  clearTimeout(precedente?.expiration);
  const historique = _prochaineSortieAccueil;
  const lecture = { compte, etat: state, enCours: true };
  _prochaineSortieAccueil = lecture;
  const actuelle = () => _prochaineSortieAccueil === lecture && MY_UID === compte && state === lecture.etat;
  try {
    const { sortie, demandesEnAttente } = await supaProchaineSortie(compte);
    if (!actuelle()) return;
    carte.hidden = !sortie;
    carte.onclick = null;
    if (!sortie) {
      delete carte.dataset.sortie;
      // La première validation n'émet pas de notification. Suivre uniquement
      // les demandes à venir, en réutilisant le délai de délestage du client.
      if (demandesEnAttente) {
        lecture.attenteDepuis = historique?.attenteDepuis ?? Date.now();
        const delai = Date.now() - lecture.attenteDepuis < 60000 ? 5000 : 30000;
        lecture.expiration = setTimeout(() => {
          if (actuelle()) actualiserProchaineSortie(true);
        }, delaiDeleste(delai));
      }
      return;
    }
    carte.dataset.sortie = sortie.id;
    const date = new Date(supaTs(sortie.date_at));
    carte.querySelector("strong").textContent = sortie.title;
    const heure = carte.querySelector("time");
    heure.dateTime = date.toISOString();
    heure.textContent = date.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    carte.disabled = false;
    carte.onclick = async function () {
      const memeCarte = () => MY_UID === compte && state === lecture.etat && !carte.hidden && carte.dataset.sortie === sortie.id;
      if (!memeCarte() || date.getTime() <= Date.now()) { actualiserProchaineSortie(true); return; }
      const hash = location.hash;
      carte.disabled = true;
      try {
        const [accord, sorties] = await Promise.all([
          supa.rpc("vient_a_activite", { p_event_id: sortie.id }),
          supaLoadEvents(null, sortie.id),
        ]);
        if (!memeCarte() || location.hash !== hash || !document.querySelector("#screen-irl.active")) return;
        if (accord.error || !sorties) throw new Error("lecture");
        if (accord.data !== true || !sorties.length || _eventIsCancelled(sorties[0]) || sorties[0].date <= Date.now()) {
          carte.hidden = true;
          actualiserProchaineSortie(true);
          toast("Cette sortie est indisponible.");
          return;
        }
        fusionnerEvenementsServeur(sorties);
        openEventDetails(sortie.id);
      } catch (e) {
        if (memeCarte()) toast("Impossible de charger la sortie. Réessaie dans un instant.");
      } finally {
        if (memeCarte()) carte.disabled = false;
      }
    };
    // Filet si la notification est perdue. Seule une carte présente est suivie.
    const delai = Math.min(delaiDeleste(45000), Math.max(0, date.getTime() - Date.now()));
    lecture.expiration = setTimeout(() => {
      if (!actuelle()) return;
      if (date.getTime() <= Date.now()) carte.hidden = true;
      actualiserProchaineSortie(true);
    }, delai);
  } catch (e) {
    if (actuelle()) {
      carte.hidden = true;
      carte.onclick = null;
      if (typeof diagLog === "function") diagLog("prochaine_sortie : lecture indisponible");
      lecture.attenteDepuis = historique?.attenteDepuis;
      lecture.delaiReprise = Math.min((historique?.delaiReprise || 15000) * 2, 240000);
      lecture.expiration = setTimeout(() => {
        if (actuelle()) actualiserProchaineSortie(true);
      }, delaiDeleste(lecture.delaiReprise));
    }
  } finally {
    lecture.enCours = false;
    lecture.relireApres = Date.now() + 60000;
    if (lecture.changement && actuelle()) actualiserProchaineSortie(true);
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) actualiserProchaineSortie(true);
});

// ⚠️ UNE VALEUR INCONNUE N'EST PAS UNE RÉPONSE (2026-11-27, sujet 211). Un état
// posé par une version plus récente (ou un état local abîmé) arrivait tel quel
// aux lecteurs de `RSVP_LABELS[état].short` : `renderIRL` levait, et Rencontrer
// s'affichait VIDE à chaque ouverture. Hors des quatre états connus, on retombe
// sur `joinedEvents`, comme si rien n'avait été répondu ici.
function myRsvp(eventId) {
  const m = (state.user.eventRsvp || {})[eventId];
  if (m && RSVP_LABELS[m]) return m;
  return (state.user.joinedEvents || []).includes(eventId) ? "going" : null;
}

// ── CE QUE MA RÉPONSE VAUT VRAIMENT (2026-11-27) ─────────────────────────────
// Un « je participe » est une DEMANDE tant que l'organisation ne l'a pas
// validée (`rencontres_prive.accords`, lu par `vient_a_activite`). La carte et
// le pied de la fiche disaient « Inscrit ✓ » / « ✓ Tu participes » dès le geste :
// la personne se croyait attendue alors que sa demande dormait. La validation se
// lit par `adresses_activites`, qui ne rend une ligne qu'à l'organisation et à
// qui VIENT (posée en `_accesPrive` par `supaLoadEvents` / `_majAdresseActivite`).
// Une activité locale (exemple, brouillon hors ligne) n'a pas d'organisation
// qui valide : « je participe » y vaut confirmation, comme avant.
// Rend "demande" | "confirmee" | "attente" | "maybe" | "declined" | null.
function _etatParticipationAffiche(ev) {
  if (!ev) return null;
  const r = myRsvp(ev.id);
  if (!r) return null;
  if (r === "waitlist") return "attente";
  if (r !== "going") return r;
  if (!ev.fromSupabase || _canManageEvent(ev)) return "confirmee";
  const src = _sortiePourParticipation(_findCanonicalEvent(ev.id) || ev) || ev;
  return (src._accesPrive === true || ev._accesPrive === true) ? "confirmee" : "demande";
}
// Les MÊMES mots sur la carte de la liste et au pied de la fiche.
const LIBELLES_PARTICIPATION = {
  demande: "Demande envoyée",
  confirmee: "Participation confirmée",
  attente: "En liste d'attente",
};

function _setMyRsvpLocal(eventId, rsvp) {
  state.user.eventRsvp = state.user.eventRsvp || {};
  if (!rsvp) delete state.user.eventRsvp[eventId];
  else state.user.eventRsvp[eventId] = rsvp;
  // « Inscrit » (filtre + rappels) = je viens OU peut-être.
  const joined = rsvp === "going" || rsvp === "maybe";
  state.user.joinedEvents = (state.user.joinedEvents || []).filter(x => x !== eventId);
  if (joined) state.user.joinedEvents.push(eventId);
}

// ── NOMBRE D'INSCRITS : LA LISTE N'EST PLUS LE COMPTEUR (C-04, 2026-11-03) ──
// Depuis `migration_participants_visibilite_2026-11-03.sql`, la base ne rend à
// un compte la LISTE nominative d'une activité que s'il y a un lien : lui-même,
// l'organisation, les autres inscrits quand il est inscrit, et les personnes
// qu'il suit. Pour tout autre compte connecté, `ev.attendees` est donc PARTIEL
// — mais le NOMBRE reste public parmi les connectés, servi par la RPC
// `participants_compte` (`ev.counts`, posé par supaLoadEvents). On prend le
// plus grand des deux : la liste locale peut porter une inscription optimiste
// que le serveur n'a pas encore comptée, et le compteur serveur porte ceux
// qu'on ne voit pas. Base pas encore migrée (RPC absente) : `counts` est nul
// et la liste fait foi, exactement comme avant.
function _nbInscrits(ev, kind) {
  if (!ev) return 0;
  ev = _sortiePourParticipation(ev);
  const k = kind || "going";
  const liste = k === "going" ? ev.attendees : k === "maybe" ? ev.maybes
    : k === "waitlist" ? ev.waitlist : k === "checked_in" ? ev.checkedIn : null;
  const n = (liste || []).length;
  const c = ev.counts ? Number(ev.counts[k]) : 0;
  return Math.max(n, c > 0 ? c : 0);
}
// ── UNE DEMANDE N'EST PAS UNE PARTICIPATION (2026-11-30) ─────────────────────
// La base range une demande en attente en `rsvp = 'going'` (elle RÉSERVE une
// place : `event_attendees_capacite_gardee` la compte), et `participants_compte`
// la compte donc parmi les « going ». Signalé par Benjamin : demande envoyée,
// pas encore acceptée, et la fiche le montrait déjà dans « Participants (2 / 10) ».
// Les PLACES restent calculées sur `_nbInscrits` (la place est bien tenue) ; ce
// qui s'affiche sous le mot « participants » retire ce qu'on SAIT être en
// attente — et la seule chose sue avec certitude est MA propre demande
// (`_etatParticipationAffiche`). L'organisation garde le total, avec la mention
// « dont N en attente » (`demandesAValider`) : ce nombre est un cache d'une
// minute, le soustraire pourrait retirer quelqu'un qui est déjà parti. Un tiers
// ne peut pas savoir qui est validé (lecture réservée à l'organisation) : rien
// n'est inventé.
function _nbDemandesConnues(ev) {
  if (!ev) return 0;
  try {
    if (_etatParticipationAffiche(ev) !== "demande") return 0;
    // On ne retire que MA ligne, et seulement si elle est bien dans la liste :
    // un état local périmé (demande supprimée côté organisation, pas encore
    // relue) retirerait sinon un AUTRE participant (contre-revue du 2026-11-30).
    const src = _sortiePourParticipation(ev) || ev;
    return (src.attendees || []).some(a => a === MY_UID || a === "me") ? 1 : 0;
  }
  catch (e) { try { diagLog("participants : demande — " + (e && e.message)); } catch (_) {} }
  return 0;
}
// Depuis `migration_participants_confirmes_2026-11-30.sql`, la base rend aussi
// `counts.confirmes` (validés + organisation) : c'est LUI qui fait foi pour le
// mot « participants ». Un geste optimiste ne le touche pas — une inscription
// est une DEMANDE, elle ne confirme rien — sauf celui d'une participation déjà
// confirmée qui se retire (`_ajusterCompteInscrits`). Base pas migrée ou
// compteur illisible : l'ancien calcul (tous les « going », moins MA demande).
function _confirmesServeur(ev) {
  const src = ev ? (_sortiePourParticipation(ev) || ev) : null;
  const c = src && src.counts ? src.counts.confirmes : undefined;
  return typeof c === "number" && isFinite(c) && c >= 0 ? c : null;
}
function _nbParticipantsConfirmes(ev) {
  const c = _confirmesServeur(ev);
  if (c !== null) return Math.min(c, _nbInscrits(ev, "going"));
  return Math.max(0, _nbInscrits(ev, "going") - _nbDemandesConnues(ev));
}

// Un geste optimiste (je viens / je quitte) déplace aussi le compteur serveur
// mémorisé, sinon « quitter » laissait le nombre d'avant jusqu'au prochain
// chargement (le max ci-dessus ne sait pas descendre tout seul).
function _ajusterCompteInscrits(ev, kind, delta) {
  if (!ev || !ev.counts || !kind) return;
  const c = Number(ev.counts[kind]);
  if (!(c >= 0)) return;
  ev.counts[kind] = Math.max(0, c + delta);
}

// ── « INCONNU » N'EST PAS « ZÉRO » (2026-11-27, sujet 197) ───────────────────
// Sans compte, la base ne rend ni la liste ni le compteur (`participants_compte`
// et `event_attendees` sont fermés à `anon`, exprès) ; un compte dont les deux
// lectures ont échoué est dans le même cas. `_nbInscrits` rendait alors 0 : un
// visiteur lisait « 0 participant · 3 places restantes » et « sois le premier ! »
// sur une activité COMPLÈTE avec liste d'attente. On ne dit pas un nombre qu'on
// ne connaît pas.
function _inscritsInconnus(ev) {
  if (!ev) return false;
  const src = _sortiePourParticipation(ev) || ev;
  return src.fromSupabase === true && src._comptesLus === false && src._listesLues === false
    && !src.counts && !(src.attendees || []).length;
}
// Ce qu'on peut dire à la place du nombre : la capacité, et comment en savoir plus.
function _texteInscritsInconnus(ev) {
  const compte = typeof _compteAuthReel === "function" && _compteAuthReel();
  const suite = compte ? "participants indisponibles pour l'instant" : "connecte-toi pour voir qui vient";
  return ev && ev.maxAttendees ? ev.maxAttendees + " place" + (ev.maxAttendees > 1 ? "s" : "") + " au total · " + suite
    : suite.charAt(0).toUpperCase() + suite.slice(1);
}

// Places restantes (null = illimité). Seuls les « je viens » occupent une place.
function _eventSpotsLeft(ev) {
  if (!ev || !ev.maxAttendees) return null;
  return Math.max(0, ev.maxAttendees - _nbInscrits(ev, "going"));
}
function _eventIsFull(ev) { const s = _eventSpotsLeft(ev); return s !== null && s <= 0; }

// LOT-19 (IRL-C54) : la base a refusé « je viens » parce que l'activité est
// complète. Les compteurs sont relus (`supaLireParticipants`, seule source) ;
// si la lecture ne rend rien, le refus du serveur suffit à poser le plein.
async function _rafraichirApresComplet(ev) {
  if (!ev) return;
  try {
    if (typeof supaLireParticipants === "function") {
      const lu = await supaLireParticipants([ev.id], "rsvp_complet");
      const c = lu && lu.comptesLus && lu.countsByEvent ? lu.countsByEvent[ev.id] : null;
      if (c) ev.counts = Object.assign({}, ev.counts || {}, c);
    }
  } catch (e) { try { diagLog("rsvp complet : relecture — " + (e && e.message)); } catch (_) {} }
  if (ev.maxAttendees && !_eventIsFull(ev)) {
    ev.counts = Object.assign({}, ev.counts || {}, { going: Math.max(Number(ev.maxAttendees) || 0, Number((ev.counts || {}).going) || 0) });
  }
  try { _patchEventCardJoin(ev.id); } catch (e) {}
  try { _refreshEventDetailIfOpen(ev.id); } catch (e) {}
}

// ══════════════════════════════════════════════════════════════════════════
// APRÈS UN REFUS, L'ÉCRAN REJOINT LA BASE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// Les activités ne sont relues qu'à l'entrée sur Rencontrer (une fois par
// minute au plus) et la fusion n'ENLÈVE rien : une activité annulée, supprimée
// ou déplacée pendant qu'on la regarde reste telle qu'on l'a lue. Le refus du
// serveur est alors la SEULE nouvelle qu'on reçoive — autant qu'elle serve.
//
// L'activité se lit-elle encore pour ce compte ? `true` (la copie fraîche est
// fusionnée), `false` (la base ne la rend plus : supprimée, ou fermée pour ce
// compte), `null` (on ne sait pas : panne, compte changé — on ne touche à rien).
async function _activiteEncoreLisible(ev) {
  if (!ev || !ev.id || !window._supaReal || typeof supaLoadEvents !== "function") return null;
  const etat = state, compte = MY_UID;
  try {
    const rendues = await supaLoadEvents(null, ev.id);
    if (state !== etat || MY_UID !== compte || !Array.isArray(rendues)) return null;
    // Seule CETTE activité compte : rien d'autre n'entre en mémoire par ici.
    const lues = rendues.filter(function (e) { return e && e.id === ev.id; });
    if (!lues.length) {
      // `supaLoadEvents` rend aussi [] pour un identifiant qu'il refuse de lire :
      // ce n'est pas une absence constatée.
      return (typeof LIEN_COURT_ID_RE !== "undefined" && LIEN_COURT_ID_RE.test(ev.id)) ? false : null;
    }
    if (typeof fusionnerEvenementsServeur === "function") fusionnerEvenementsServeur(lues);
    return true;
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("rsvp refus : relecture — " + (e && e.message)); } catch (_) {}
    return null;
  }
}

// La base ne rend plus cette activité à ce compte : elle quitte l'écran et la
// mémoire de la session, comme elle l'aurait fait au prochain démarrage.
// ⚠️ Seule une copie VENUE DU SERVEUR part (`fromSupabase`). Une activité
// d'exemple, ou une création restée locale (publication pas encore partie),
// n'a jamais été en base : son absence n'y prouve rien, on la garde.
function _retirerActiviteFermee(id) {
  const venueDuServeur = (state.seed.events || []).some(e => e && e.id === id && e.fromSupabase);
  if (!venueDuServeur) return false;
  state.seed.events = (state.seed.events || []).filter(e => !(e && e.id === id));
  state.userEvents = (state.userEvents || []).filter(e => !(e && e.id === id));
  _setMyRsvpLocal(id, null);
  saveState();
  if (window._openEventDetailId === id) { try { closeEventDetail(); } catch (e) {} }
  window._irlMapSig = null;   // la carte doit perdre son marqueur
  // Hors de l'écran Rencontrer (fiche ouverte depuis le fil, une conversation…),
  // rien à repeindre : `goTo("irl")` rend la liste à l'entrée.
  try { if (_irlEcranVisible()) renderIRL(); } catch (e) {}
  return true;
}

// `motif` : « fermee » (plus lisible), « annulee », « passee ». Tout autre refus
// (limite du jour, panne) ne dit rien de l'activité : rien à rejoindre.
async function _convergerApresRefus(ev, motif) {
  if (!ev || !ev.id) return;
  const id = ev.id;
  try {
    if (motif === "fermee") { _retirerActiviteFermee(id); return; }
    if (motif === "annulee") {
      // La base vient de le dire : pas besoin de la relire pour le savoir.
      [(state.seed.events || []).find(e => e && e.id === id), (state.userEvents || []).find(e => e && e.id === id)]
        .forEach(function (e) { if (e) e.status = "cancelled"; });
      saveState();
      window._irlMapSig = null;
      if (_irlEcranVisible()) renderIRL();
      _refreshEventDetailIfOpen(id);
      return;
    }
    if (motif === "passee") {
      // Sa date a changé : seule la base la connaît.
      const lisible = await _activiteEncoreLisible(ev);
      if (lisible === false) { _retirerActiviteFermee(id); return; }
      if (lisible === true) {
        window._irlMapSig = null;
        if (_irlEcranVisible()) renderIRL();
        _refreshEventDetailIfOpen(id);
      }
    }
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("rsvp refus : convergence — " + (e && e.message)); } catch (_) {}
  }
}

// ══════════════════════════════════════════════════════════════════════════
// UNE NOTIFICATION D'ACTIVITÉ FAIT RELIRE CETTE ACTIVITÉ ET MA RÉPONSE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// Mesuré sur le staging à dix comptes réels (village « Rencontrer ») : validée
// par l'organisation, Inès gardait « L'adresse s'affiche après validation » sur
// sa fiche ouverte ; promue de la liste d'attente, Chloé gardait « En attente » ;
// une activité annulée restait « ouverte » chez ses inscrits. Aucune table
// d'activité n'est diffusée en temps réel : la notification (sujet privé
// `user:<moi>`) est la SEULE nouvelle qui arrive — elle ne faisait que
// rafraîchir la carte « prochaine sortie ». Elle déclenche maintenant deux
// lectures ciblées : cette activité (statut, date, lieu, adresse si j'y ai
// droit) et mes réponses (`supaLoadMyRsvps`, que `_fusionnerRsvpServeur` applique
// en respectant un geste en vol). Une rafale de notifications = une lecture.
const _activitesNotifiees = new Map();
// `opts.entrerDiscussion` : la notification est une VALIDATION (`event_accepted`)
// — voir `_entrerDiscussionValidee`, appelée après la relecture.
const _discussionsAEntrer = new Set();
function activiteNotifiee(id, opts) {
  if (!id || !window._supaReal || typeof _compteAuthReel !== "function" || !_compteAuthReel()) return;
  if (typeof LIEN_COURT_ID_RE !== "undefined" && !LIEN_COURT_ID_RE.test(id)) return;
  if (opts && opts.entrerDiscussion) _discussionsAEntrer.add(id);
  if (_activitesNotifiees.has(id)) return;
  _activitesNotifiees.set(id, setTimeout(function () {
    _activitesNotifiees.delete(id);
    _relireActiviteNotifiee(id);
  }, 400));
}
async function _relireActiviteNotifiee(id) {
  const etat = state, compte = MY_UID;
  try {
    const [lisible, reponses] = await Promise.all([
      _activiteEncoreLisible({ id: id }),
      (typeof supaLoadMyRsvps === "function") ? supaLoadMyRsvps() : null,
    ]);
    if (state !== etat || MY_UID !== compte) return;
    // La base ne me la rend plus (retiré d'une activité privée, supprimée) : elle part.
    if (lisible === false) { _retirerActiviteFermee(id); return; }
    if (reponses && typeof _fusionnerRsvpServeur === "function") {
      // Remplacer n'est sûr que sous la session de CE compte (ETAT-08).
      const sure = (typeof _sessionEstMoi === "function") ? await _sessionEstMoi() : false;
      if (state !== etat || MY_UID !== compte) return;
      _fusionnerRsvpServeur(reponses, sure);
    }
    saveState();
    if (_irlEcranVisible()) { window._irlMapSig = null; renderIRL(); }
    _refreshEventDetailIfOpen(id);
    if (_discussionsAEntrer.delete(id)) await _entrerDiscussionValidee(id);
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("activité notifiée : relecture — " + (e && e.message)); } catch (_) {}
  }
}

// ⚠️ VALIDÉ = ENTRÉ DANS LA DISCUSSION (2026-11-27, sujet 134). La base n'admet
// dans `evgrp_<id>` qu'une personne dont la participation est VALIDÉE (accord),
// et `valider_participant` n'y inscrit personne : la seule tentative d'entrée
// (à l'inscription) précède la validation et est refusée. Le participant validé
// ne voyait ni la discussion ni ses messages tant qu'il ne touchait pas lui-même
// « Écrire aux participants ». À la validation (notification relue ci-dessus), on
// entre — une fois par session et par activité, jamais pour qui a QUITTÉ le
// groupe (pierre tombale : ADR-008), ni si le miroir existe déjà.
// La part serveur (insérer conv_members dans `valider_participant`) reste à faire.
const _discussionsTentees = new Set();
async function _entrerDiscussionValidee(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !ev.convId || _canManageEvent(ev) || _eventIsCancelled(ev)) return false;
  if (myRsvp(id) !== "going") return false;
  if (_discussionsTentees.has(ev.convId)) return false;
  try {
    if (typeof getConversations === "function" && getConversations().some(c => c && c.id === ev.convId)) return false;
    if (typeof convTombLoad === "function" && typeof convTombHas === "function" && convTombHas(convTombLoad(), "conv", ev.convId)) return false;
  } catch (e) { return false; }
  _discussionsTentees.add(ev.convId);
  const entre = await _joinEventConversation(ev, { signaler: true });
  if (entre) { try { if (typeof renderMessages === "function") renderMessages(); } catch (e) {} }
  return entre;
}

function _eventIsCancelled(ev) { return !!ev && ev.status === "cancelled"; }
function _eventIsLive(ev) { const n = Date.now(); return !!ev && ev.date <= n && _eventEndAt(ev) > n; }
function _eventIsOver(ev) { return !!ev && _eventEndAt(ev) <= Date.now(); }
function _isMyEvent(ev) {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  return !!ev && (ev._mine || ev.organizerId === meId || ev.authorId === meId || ev.organizerId === "me");
}
// Co-organisateur : mêmes droits d'édition que l'organisateur (un événement porté
// par une seule personne meurt avec elle — cf. Meetup).
function _canManageEvent(ev) {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  return _isMyEvent(ev) || ((ev && ev.coOrganizers) || []).indexOf(meId) > -1;
}

// ── UNE ACTIVITÉ TERMINÉE N'APPARTIENT PLUS QU'À CEUX QUI Y ÉTAIENT (2026-12-16)
// Benjamin : « quand un événement est terminé il faut qu'il soit seulement
// affiché dans les activités dans les profils et nulle part ailleurs », et
// « seulement visible par les personnes qui ont été présentes, dans leur
// profil ». Présent = l'organisation (co-organisateurs compris), qui a pointé
// sur place, ou qui avait répondu « je viens ». Une activité À VENIR n'est
// pas concernée : elle reste visible partout comme avant.
function _etaisPresentActivite(ev) {
  if (!ev) return false;
  if (_canManageEvent(ev)) return true;
  if (((state.user && state.user.checkedInEvents) || []).includes(ev.id)) return true;
  return myRsvp(ev.id) === "going";
}
function activiteTermineeMasqueePourMoi(ev) {
  return !!ev && _eventIsOver(ev) && !_etaisPresentActivite(ev);
}

// ===== Check-in sur place =====
// Fenêtre de pointage : 1 h avant le début et jusqu'à la fin. Au-delà, pointer
// n'a plus de sens (et récompenserait un simple clic depuis le canapé).
const CHECKIN_RADIUS_M = 500;
function _canCheckIn(ev) {
  // Pointer prouve qu'on est SUR PLACE : sans objet pour une visio.
  if (!ev || _eventIsCancelled(ev) || _evEnVisio(ev)) return false;
  const now = Date.now();
  return now >= ev.date - 3600000 && now <= _eventEndAt(ev);
}
function _hasCheckedIn(ev) {
  return !!(state.user.checkedInEvents || []).includes(ev && ev.id);
}

// Note: Les event listeners pour les filtres de passion et type sont gérés
// par la délegation d'événements dans les blocs addEventListener plus bas

// Délégation : clic sur une tuile passion (générée dynamiquement) - MULTI-SELECT
document.addEventListener("click", (e) => {
  const tile = e.target.closest("[data-irlpassion]");
  if (!tile) return;
  const passionId = tile.getAttribute("data-irlpassion");

  // Toggle multi-select
  if (irlPassionFilters.has(passionId)) {
    irlPassionFilters.delete(passionId);
  } else {
    irlPassionFilters.add(passionId);
  }

  tile.classList.toggle("active");
  renderIRL();
});

// Événements click pour "Mes events" et "Inscrit"
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-irlfilter]");
  if (!btn) return;
  const filterType = btn.getAttribute("data-irlfilter");

  // Toggle multi-select
  if (irlFilters.has(filterType)) {
    irlFilters.delete(filterType);
  } else {
    irlFilters.add(filterType);
  }

  btn.classList.toggle("active");
  renderIRL();
});

function allEvents() {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const seedEvIds = new Set((state.seed.events || []).map(e => e.id));
  const myEvFiltered = (state.userEvents || []).filter(e => !seedEvIds.has(e.id));
  return [
    ...myEvFiltered.map(e => ({ ...e, _mine: true })),
    // Un event Supabase qu'on a créé revient dans seed après reload (dédup contre userEvents) :
    // on garde le flag _mine via organizerId/authorId pour qu'il reste dans « Mes events ».
    ...(state.seed.events || []).map(e => ({ ...e, _mine: e.organizerId === meId || e.authorId === meId }))
  ].sort((a, b) => a.date - b.date);
}

// Retrouve l'objet événement CANONIQUE (dans le state, pas une copie de allEvents()).
// allEvents() renvoie des copies shallow via {...e} : muter `.attendees` sur ces copies
// ne se répercutait jamais sur la source → compteur d'inscrits figé. (Corrigé le 2026-06-24.)
function _findCanonicalEvent(id) {
  return (state.userEvents || []).find(e => e.id === id)
      || (state.seed.events || []).find(e => e.id === id)
      || null;
}

// La copie de création conserve les champs d'édition sur cet appareil. Pour les
// inscriptions, la carte, la fiche et les gestes RSVP partagent la sortie relue
// du serveur, comme allEvents(). Les listes nominatives restent en mémoire.
function _sortiePourParticipation(ev) {
  if (!ev || !(state.userEvents || []).includes(ev)) return ev;
  return (state.seed.events || []).find(e => e.id === ev.id && e.fromSupabase) || ev;
}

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
    <button type="button" class="irl-ville-pos${coche(!irlSelectedCity)}" onclick="useMyPositionForIrl()">
      ${pin}<span><b>Utiliser ma position</b><small>${irlSelectedCity ? "Autour de moi" : "Lieu actuel"}</small></span>
    </button>
  `;

  const recentes = irlVillesRecentes();
  if (recentes.length) {
    html += `<div id="irlCityRecents"><div class="irl-ville-titre">Récentes</div><div class="irl-ville-chips">`
      + recentes.map((v, i) => `<button type="button" class="pill irl-ville-chip${coche(_normIrlCityName(v.name) === courante)}" onclick="choisirIrlVilleRecente(${i})">${escapeHtml(v.name)}</button>`).join("")
      + `</div></div>`;
  }

  html += `<div class="irl-ville-titre" id="irlCityListTitle">Grandes villes</div>
    <div id="irlCitiesGrid" class="irl-ville-grille">`;
  citiesList.forEach(city => {
    const norm = _normIrlCityName(city.name);
    const pop = IRL_VILLES_POPULAIRES.indexOf(city.id) > -1;
    html += `<button type="button" class="pill irl-ville-btn${coche(norm === courante)}" data-localcity="1" data-norm="${escapeHtml(norm)}"${pop ? ' data-pop="1"' : ' style="display:none"'} onclick="selectIrlCity('${escapeJsArg(city.id)}', '${escapeJsArg(city.name)}')">${escapeHtml(city.name)}</button>`;
  });
  html += `
      <div id="irlCityRemote" style="display:contents;"></div>
    </div>
    <div id="irlCityEmpty" class="irl-ville-vide" style="display:none;"></div>
    <button class="btn secondary block" style="margin-top:12px;" onclick="closeModal()">Fermer</button>
  `;

  openModal(html);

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
            onclick="selectIrlGeoCity('${escapeJsArg(c.city)}', ${Number(c.lat)}, ${Number(c.lng)})">${escapeHtml(c.city)}</button>`).join("");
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
  setTimeout(() => searchInput.focus(), 100);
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

    // ⚠️ Les libellés viennent d'un service TIERS : ils doivent être échappés
    // pour le HTML (escapeHtml) ET pour l'argument JS de l'onclick (escapeJsArg).
    // Sans ça, un lieu contenant une apostrophe (« Saint-Michel-l'Observatoire »)
    // cassait le bouton, et une donnée hostile pouvait injecter du markup.
    suggestionsDiv.innerHTML = results.map(r => {
      const name = r.name || r.label || "";
      const sub = [r.postcode, r.city, r.context].filter(Boolean).join(" · ");
      return `
        <div onclick="selectIrlAddressSuggestion('${escapeJsArg(name)}', ${Number(r.lat)}, ${Number(r.lng)})" style="padding:8px 10px;border-bottom:1px solid #eee;cursor:pointer;font-size:12px;transition:background 0.2s;" onmouseover="this.style.background='#f5f5f5'" onmouseout="this.style.background='transparent';">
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
        <button onclick="resetToUserLocation()" style="width:100%;padding:4px 8px;border:none;background:transparent;color:#7c3aed;font-size:11px;text-decoration:underline;cursor:pointer;margin-bottom:12px;">
          ← Ma position actuelle
        </button>
        <div style="margin-bottom:10px;">
          <input type="text" id="irlAddressInput" placeholder="Chercher une adresse..." oninput="searchIrlAddressSuggestions(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();geocodeIrlAddress();}" style="width:100%;padding:8px;border-radius:6px;border:1px solid #ddd;font-size:16px;box-sizing:border-box;"/>
          <div id="irlAddressSuggestions" style="margin-top:6px;max-height:200px;overflow-y:auto;border:1px solid #eee;border-radius:6px;background:#fff;display:none;"></div>
        </div>
        <button onclick="geocodeIrlAddress()" style="width:100%;padding:8px;border-radius:6px;border:none;background:#7c3aed;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">
          Chercher
        </button>
      </div>
    `);
    // ⚠️ Écouteurs EN LIGNE ci-dessus, plus dans un setTimeout (2026-11-27) : la
    // bulle n'entre dans le document qu'à son ouverture, le champ était
    // introuvable 100 ms après la construction des marqueurs — ni suggestions ni
    // Entrée, seul le bouton « Chercher » répondait.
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
          return `<button type="button" class="irl-popup-ligne" onclick="openEventDetails('${escapeJsArg(ev.id)}')">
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
      <button class="irl-popup-btn" onclick="openEventDetails('${escapeJsArg(ev.id)}')">Voir l'activité</button>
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
    ? `<button class="msg-tile psel-tile-chercher" onclick="ouvrirRecherchePassionIRL()"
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

// ===== Panneau de filtres : 3 onglets carrés (Date / Distance / Horaire) =====
// Un seul volet visible à la fois (2026-07-22). Avant, les 3 réglages étaient
// empilés — un bouton, un <select> natif et un second bouton — ce qui donnait
// trois contrôles d'apparence différente pour trois filtres de même rang.

// Paliers du curseur de distance. L'index 0 = aucune limite ; les autres
// reprennent EXACTEMENT les valeurs de l'ancien <select> (le filtrage lit
// toujours `irlDistanceFilter` en km, rien d'autre ne change).
const IRL_DISTANCE_STEPS = ["", "5", "10", "25", "50", "100", "250", "500", "1000", "5000"];

function setIrlFilterTab(tab) {
  window._irlFilterTab = tab;
  _syncIrlFilterTabs();
  if (tab === "date") _renderIrlInlineCal();
  if (tab === "time") _syncIrlTimeUI();
}

function _syncIrlFilterTabs() {
  var tab = window._irlFilterTab || "date";
  var map = {
    date:     { btn: "irlFtabDate", pane: "irlPaneDate", on: !!(irlDateFilters && irlDateFilters.size) },
    distance: { btn: "irlFtabDist", pane: "irlPaneDist", on: !!irlDistanceFilter },
    time:     { btn: "irlFtabTime", pane: "irlPaneTime", on: !!irlTimeFilter },
  };
  Object.keys(map).forEach(function (k) {
    var cfg = map[k];
    var btn = document.getElementById(cfg.btn);
    var pane = document.getElementById(cfg.pane);
    if (btn) {
      btn.classList.toggle("sel", k === tab);
      btn.classList.toggle("has", cfg.on);
      btn.setAttribute("aria-selected", k === tab ? "true" : "false");
    }
    if (pane) pane.classList.toggle("on", k === tab);
  });
}

// --- Calendrier en ligne ------------------------------------------------
// Le volet Date affiche un VRAI calendrier (mois navigable) : 1 tap = un jour,
// un 2ᵉ tap plus loin = une période. Les jours qui portent au moins un
// événement sont pointés, sinon on choisit à l'aveugle.
function _irlCalMonthDate() {
  if (!window._irlCalMonth) {
    var base = (irlCustomDate && irlCustomDate.start) ? new Date(irlCustomDate.start) : new Date();
    window._irlCalMonth = new Date(base.getFullYear(), base.getMonth(), 1);
  }
  return window._irlCalMonth;
}

function irlCalNavMonth(delta) {
  var m = _irlCalMonthDate();
  var next = new Date(m.getFullYear(), m.getMonth() + delta, 1);
  // Plancher au mois courant : au-delà, le calendrier n'offrirait que des jours
  // morts (la liste ne contient que les événements à venir).
  if (!irlShowPast) {
    var now = new Date();
    var floor = new Date(now.getFullYear(), now.getMonth(), 1);
    if (next < floor) return;
  }
  window._irlCalMonth = next;
  _renderIrlInlineCal();
}

// Jours (timestamp minuit) portant au moins un événement à venir.
function _irlEventDaySet() {
  var set = {};
  // Les AUTRES filtres s'appliquent (2026-11-28, sujet 124) : une pastille
  // promet qu'un tap sur ce jour montre une activité. Le filtre de date est
  // suspendu le temps du calcul (sinon seuls les jours déjà choisis seraient
  // pointés), comme `renderIrlPassionTiles` suspend celui de passion.
  var savedDates = irlDateFilters;
  try {
    irlDateFilters = new Set();
    _filterIrlEvents(allEvents()).forEach(function (e) {
      var ts = e && e.date;              // même champ que le filtre de date
      if (!ts) return;
      // Seulement ce que la liste montrerait (2026-11-27) : un jour dont la
      // seule activité est annulée, ou déjà finie, portait une pastille. Et
      // seulement le RÉEL (2026-11-28, sujet 112) : 15 jours pointés pour
      // 15 jours d'exemples.
      if (_eventIsCancelled(e) || _irlEstExemple(e)) return;
      var d = new Date(ts);
      set[new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()] = 1;
    });
  } catch (err) { /* pas d'événements = pas de pastilles */ }
  finally { irlDateFilters = savedDates; }
  return set;
}

function _renderIrlInlineCal() {
  var grid = document.getElementById("irlCalGrid");
  var lbl = document.getElementById("irlCalMonthLbl");
  if (!grid) return;

  var m = _irlCalMonthDate();
  if (lbl) {
    var t = m.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    lbl.textContent = t.charAt(0).toUpperCase() + t.slice(1);
  }

  var today = new Date();
  var todayTs = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  var first = new Date(m.getFullYear(), m.getMonth(), 1);
  var lead = (first.getDay() + 6) % 7; // semaine qui commence le LUNDI
  var days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  var withEvents = _irlEventDaySet();
  var selStart = irlCustomDate ? _startOfDayTs(irlCustomDate.start) : null;
  var selEnd = irlCustomDate ? _startOfDayTs(irlCustomDate.end) : null;

  var html = "";
  for (var i = 0; i < lead; i++) html += '<span class="irl-cal-day empty"></span>';
  for (var d = 1; d <= days; d++) {
    var ts = new Date(m.getFullYear(), m.getMonth(), d).getTime();
    var cls = "irl-cal-day";
    if (ts === todayTs) cls += " today";
    if (selStart != null && ts >= selStart && ts <= selEnd) {
      cls += " sel";
      if (ts === selStart) cls += " sel-start";
      if (ts === selEnd) cls += " sel-end";
    }
    if (withEvents[ts]) cls += " has-ev";
    // Un jour passé ne peut RIEN donner tant qu'on regarde les événements à
    // venir : on le grise et on le rend inerte plutôt que de laisser choisir une
    // date qui ne renverra jamais rien.
    var dead = ts < todayTs && !irlShowPast;
    if (ts < todayTs) cls += " past";
    html += '<button type="button" class="' + escapeHtml(cls) + '"' + (dead ? " disabled" : "")
      + ' onclick="irlCalPick(' + ts + ')">' + d + "</button>";
  }
  grid.innerHTML = html;

  // Reculer avant le mois courant n'ouvre que des jours morts.
  var prev = document.getElementById("irlCalPrev");
  if (prev) {
    var atFloor = !irlShowPast
      && m.getFullYear() === today.getFullYear() && m.getMonth() === today.getMonth();
    prev.disabled = atFloor;
    prev.style.opacity = atFloor ? ".35" : "1";
  }
}

// 1ᵉʳ tap = un jour ; 2ᵉ tap postérieur = fin de période ; tap antérieur ou
// 3ᵉ tap = on repart d'un jour unique (règle des sélecteurs de séjour).
function irlCalPick(ts) {
  if (!irlDateFilters) irlDateFilters = new Set();
  var start = irlCustomDate ? _startOfDayTs(irlCustomDate.start) : null;
  var fin = irlCustomDate ? _startOfDayTs(irlCustomDate.end) : null;
  // Retoucher une borne de la période choisie la DÉSÉLECTIONNE (2026-11-28,
  // sujet 124) — et elle seule : les cases « Aujourd'hui », « Cette semaine »…
  // restent. Avant, retoucher le jour choisi le re-sélectionnait, et la seule
  // sortie était le ✕, qui efface TOUTES les dates.
  if (irlDateFilters.has("custom") && start != null && (ts === start || ts === fin)) {
    irlDateFilters.delete("custom");
    irlCustomDate = null;
    window._irlCalPending = false;
    renderIRL();
    _renderIrlInlineCal();
    return;
  }
  if (window._irlCalPending && start != null && ts > start) {
    irlCustomDate = { start: start, end: _endOfDayTs(ts) };
    window._irlCalPending = false;
  } else {
    irlCustomDate = { start: ts, end: _endOfDayTs(ts) };
    window._irlCalPending = true;
  }
  irlDateFilters.add("custom");
  renderIRL();
  _renderIrlInlineCal();
}

function _startOfDayTs(ts) {
  var d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function _endOfDayTs(ts) {
  var d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

// --- Curseur de distance ------------------------------------------------
function setIrlDistanceFromRange(idx) {
  irlDistanceFilter = IRL_DISTANCE_STEPS[parseInt(idx, 10) || 0] || "";
  _syncIrlDistanceUI();
  // Le glissement produit un événement par pixel : on ne re-rend qu'à l'arrêt.
  clearTimeout(window._irlDistT);
  window._irlDistT = setTimeout(function () { renderIRL(); }, 180);
}

function clearIrlDistanceFilter() {
  irlDistanceFilter = "";
  _syncIrlDistanceUI();
  renderIRL();
}

function _syncIrlDistanceUI() {
  var range = document.getElementById("irlDistanceRange");
  var lbl = document.getElementById("irlDistLabel");
  var sum = document.getElementById("irlDistSum");
  var clear = document.getElementById("irlDistClearBtn");
  var idx = IRL_DISTANCE_STEPS.indexOf(irlDistanceFilter || "");
  if (idx < 0) idx = 0;
  if (range && String(range.value) !== String(idx)) range.value = idx;
  if (lbl) lbl.textContent = irlDistanceFilter ? "entre 0 et " + irlDistanceFilter + " km" : "Toutes distances";
  if (sum) {
    sum.textContent = irlDistanceFilter
      ? "Autour de " + _irlReferenceLabel() + " · " + irlDistanceFilter + " km max"
      : "Aucune limite de distance";
  }
  if (clear) clear.style.display = irlDistanceFilter ? "block" : "none";
}

// ═════════════════════════════════════════════════════════════════════════
// PAGE « Filtre » DE « Rencontrer » (2026-09-04) — les commandes explicites.
// ────────────────────────────────────────────────────────────────────────
// La maquette validée du 2026-09-04 remplace les quatre « intentions »
// (Tous · Cette semaine · Ma ville · Mes passions) par quatre sections nommées :
// Quand ? · Où ? · Quelles passions ? · Horaire. Ces sections ont besoin de
// commandes qui BASCULENT (un second tap retire le filtre) et de lecteurs
// d'état pour savoir laquelle est cochée.
//
// ⚠️ AUCUN SECOND MOTEUR. Tout ce qui suit écrit dans les MÊMES variables que
// le panneau historique (`irlDateFilters`, `irlDistanceFilter`, `irlTimeFilter`,
// `irlPassionFilters`) et repasse par `renderIRL()`. Couper le lot UI-4A5 rend
// la feuille d'avant, qui lit exactement le même état.
// ═════════════════════════════════════════════════════════════════════════

// « Ce week-end » : samedi 00:00 → dimanche 23:59.
// ⚠️ UN DIMANCHE, LE WEEK-END EST CELUI QUI FINIT CE SOIR, pas celui d'après :
// pointer six jours plus loin ferait dire « ce week-end » à un filtre qui masque
// précisément les activités du jour même.
function _irlWeekendRange() {
  var now = new Date();
  var j = now.getDay();                       // 0 = dimanche, 6 = samedi
  var versSamedi = (j === 0) ? -1 : (6 - j);  // dimanche : la veille
  var sam = new Date(now.getFullYear(), now.getMonth(), now.getDate() + versSamedi, 0, 0, 0, 0);
  var dim = new Date(sam.getFullYear(), sam.getMonth(), sam.getDate() + 1, 23, 59, 59, 999);
  return { start: sam.getTime(), end: dim.getTime() };
}

// Une case « Quand ? » est-elle cochée ? (lecture seule, pour l'affichage)
function irlDateFilterActif(val) {
  return !!(irlDateFilters && irlDateFilters.has(val));
}

// ── Distance : les paliers de la maquette (5 / 10 / 25 / 50 km) ─────────
// Même variable que le curseur historique : `irlDistanceFilter`, en km, en
// chaîne. Un second tap sur le palier actif le retire — sans quoi une distance
// choisie par erreur ne pourrait plus être annulée depuis cette page.
function irlDistanceValue() { return irlDistanceFilter || ""; }

function setIrlDistanceKm(km) {
  var v = String(km == null ? "" : km);
  // ⚠️ PAS DE DISTANCE SANS CENTRE (2026-11-27). Sans ville choisie ni position
  // obtenue, « 10 km » filtrait en silence autour de PARIS (le repli de
  // `_irlReferenceLoc`) : une personne à Lyon lisait « Afficher 10 résultats »
  // — Boulogne, Neuilly, Montreuil — et croyait qu'il n'y avait rien près
  // d'elle. On demande d'abord le centre ; le palier n'est pas posé.
  if (v && irlDistanceFilter !== v && !_irlAReferenceReelle()) {
    try { toast("Choisis d'abord une ville ou ta position dans « Où ? ».", "warning"); } catch (e) {}
    if (typeof openIrlCitySelector === "function") openIrlCitySelector();
    _syncIrlDistanceUI();
    return;
  }
  irlDistanceFilter = (irlDistanceFilter === v) ? "" : v;
  _syncIrlDistanceUI();
  renderIRL();
}

// ── Horaire : Matin / Après-midi / Soir ───────────────────────
// La clé « 6-12 » est celle que `_syncIrlTimeUI` pose déjà sur les pastilles
// `[data-irltime]` du volet historique : une seule grammaire pour les deux.
function irlTimePresetKey() {
  if (!irlTimeFilter || irlTimeFilter.indexOf(" - ") < 0) return "";
  var p = irlTimeFilter.split(" - ");
  return (parseInt(p[0], 10) || 0) + "-" + (parseInt(p[1], 10) || 0);
}

function setIrlTimePreset(start, end) {
  if (irlTimePresetKey() === start + "-" + end) { clearIrlTimeFilter(); return; }
  // ⚠️ `irlSetQuick` ÉCRIT DANS DEUX <select> qu'il faut avoir peuplés : ils le
  // sont par `_syncIrlTimeUI`, appelée à chaque rendu — mais pas encore si le
  // tout premier geste de l'utilisateur est un tap sur « Matin ».
  _syncIrlTimeUI();
  irlSetQuick(start, end);
}

// ── Passions : « Toutes » / « Mes passions » ───────────────────
// « Toutes » n'est PAS un filtre de plus : c'est l'absence de filtre, donc le
// jeu vide. « Mes passions » pose exactement `_irlMyPassions()` — la même
// liste que le Fil (passions VIVANTES, archives exclues).
function irlPassionsMode() {
  var set = irlPassionFilterSet();
  if (!set.size) return "toutes";
  var miennes = _irlMyPassions();
  if (miennes.length && miennes.length === set.size
    && miennes.every(function (p) { return set.has(p); })) return "miennes";
  return "choix";
}

function setIrlPassionsToutes() {
  irlPassionFilterSet().clear();
  renderIRL();
}

function setIrlPassionsMiennes() {
  var set = irlPassionFilterSet();
  var miennes = _irlMyPassions();
  // Sans passion choisie, le tap vidait le filtre en cours et cochait
  // « Toutes », sans un mot (2026-11-27). On ne touche à rien et on le dit.
  if (!miennes.length) {
    try { toast("Tu n'as pas encore de passion. Choisis-en d'abord pour filtrer dessus.", "info"); } catch (e) {}
    return;
  }
  var deja = irlPassionsMode() === "miennes";
  set.clear();
  if (!deja) miennes.forEach(function (p) { set.add(p); });
  renderIRL();
}

// ── Où ? — le lieu de référence, en deux lignes ─────────────────
// Même règle que `_irlReferenceLoc` : ville choisie > GPS > rien. La seconde
// ligne dit D'OÙ vient le point, ce que « Annecy » tout seul ne dit pas.
// ⚠️ Aucun de ces libellés ne part en télémétrie : la position précise de
// l'utilisateur n'est jamais mesurée (cf. `js/telemetry.js`).
function irlLieuReference() {
  _irlVilleRestaurer();
  if (irlSelectedCity) return { nom: irlSelectedCity.name, sub: "Ville choisie" };
  // LOT-25 (IRL-C04) : après un REFUS, le point est le repli Paris — jamais
  // « Position actuelle », que l'écran affichait pour un point qu'il n'a pas.
  if (irlUserLocation && typeof irlUserLocationError !== "undefined" && irlUserLocationError) {
    return { nom: "Choisir une ville", sub: "Choisis ta ville pour voir les distances" };
  }
  if (irlUserLocation) {
    var el = document.getElementById("irlUserCityName");
    var n = (el && el.textContent && el.textContent !== "…") ? el.textContent : "Ma position";
    return { nom: n, sub: "Position actuelle" };
  }
  return { nom: "Choisir une ville", sub: "Choisis ta ville pour voir les distances" };
}

// Résumé lisible du filtre de date. UN SEUL constructeur : `_syncIrlDateBtn`
// (feuille historique) et la ligne « Choisir une date » de la page Filtre
// l'appellent tous les deux — deux copies auraient divergé au premier ajout.
function irlDateResumeTexte() {
  var active = !!(irlDateFilters && irlDateFilters.size);
  if (!active) return "";
  if (irlCustomDate && irlDateFilters.has("custom")) {
    var f = function (ts) { return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
    var memeJour = new Date(irlCustomDate.start).toDateString() === new Date(irlCustomDate.end).toDateString();
    return memeJour ? f(irlCustomDate.start) : f(irlCustomDate.start) + " → " + f(irlCustomDate.end);
  }
  var noms = { today: "Aujourd'hui", tomorrow: "Demain", week: "Cette semaine",
               weekend: "Ce week-end", month: "Ce mois" };
  return [...irlDateFilters].map(function (k) { return noms[k] || k; }).join(" · ");
}

// Pied de la feuille de filtres : le bouton principal annonce le résultat, et
// « Réinitialiser » s'éteint quand il n'y a rien à réinitialiser (un bouton
// toujours actif qui ne fait rien est un bouton qui ment).
function _syncIrlFiltersFooter(count) {
  var done = document.getElementById("irlFiltersDoneBtn");
  var reset = document.getElementById("irlFiltersResetBtn");
  // La LISTE filtrée (2026-11-28, sujet 112) : le nombre publié est celui des
  // activités RÉELLES, les exemples sont comptés à part. Un nombre seul reste
  // accepté (aucun exemple connu).
  var ex = 0, n = null;
  if (Array.isArray(count)) {
    count.forEach(function (e) { if (_irlEstExemple(e)) ex++; });
    n = count.length - ex;
  } else if (typeof count === "number") n = count;
  //⚠️ POINT UNIQUE DE COMPTAGE. Le pied « Afficher N résultats » de la page
  // Filtre (UI-4A5) LIT ce nombre au lieu de refiltrer de son côté : un second
  // comptage divergerait le jour où `_filterIrlEvents` changerait, et personne
  // ne le verrait — les deux nombres restant plausibles.
  window._irlResultCount = n;
  window._irlResultExemples = ex;
  var avecExemples = irlTexteCompteExemples("Voir");
  if (done && avecExemples) done.textContent = avecExemples;
  else if (done) {
    done.textContent = n === null ? "Voir les activités"
      : n === 0 ? "Aucun résultat"
      : n === 1 ? "Voir 1 activité"
      : "Voir les " + n + " activités";
  }
  if (reset) {
    var active = _irlActiveFilterCount() > 0 || !!irlSearchQuery;
    reset.disabled = !active;
    reset.style.opacity = active ? "1" : ".45";
    reset.style.pointerEvents = active ? "" : "none";
  }
}

// --- Plage horaire (en ligne dans le volet) -----------------------------
// Les deux <select> sont peuplés à la volée : 48 <option> figées dans le
// markup pour un volet rarement ouvert, ce serait 48 nœuds pour rien.
function _syncIrlTimeUI() {
  var s = document.getElementById("irlStartHour");
  var e = document.getElementById("irlEndHour");
  if (!s || !e) return;
  if (!s.options.length) {
    var opts = "";
    for (var i = 0; i <= 23; i++) opts += '<option value="' + i + '">' + String(i).padStart(2, "0") + ":00</option>";
    s.innerHTML = opts;
    e.innerHTML = opts;
  }
  var start = 0, end = 23;
  if (irlTimeFilter && irlTimeFilter.includes(" - ")) {
    var p = irlTimeFilter.split(" - ");
    start = parseInt(p[0].split(":")[0]) || 0;
    end = parseInt(p[1].split(":")[0]) || 23;
  }
  s.value = start;
  e.value = end;
  var ds = document.getElementById("irlDisplayStart");
  var de = document.getElementById("irlDisplayEnd");
  if (ds) ds.textContent = String(start).padStart(2, "0") + ":00";
  if (de) de.textContent = String(end).padStart(2, "0") + ":00";
  var sum = document.getElementById("irlTimeSum");
  if (sum) sum.textContent = irlTimeFilter ? "Activités entre " + irlTimeFilter : "Aucune contrainte d'horaire";
  var clear = document.getElementById("irlTimeClearBtn");
  if (clear) clear.style.display = irlTimeFilter ? "block" : "none";
  // La pastille qui correspond à la plage réglée est cochée : sans ça, revenir
  // sur l'onglet ne dit pas quel prédéfini est en cours.
  var key = irlTimeFilter ? start + "-" + end : "";
  document.querySelectorAll("#irlPaneTime [data-irltime]").forEach(function (b) {
    b.classList.toggle("active", b.getAttribute("data-irltime") === key);
  });
}

// Libellé du point de référence du filtre distance (même règle que
// _irlReferenceLoc : ville choisie > GPS > Paris).
function _irlReferenceLabel() {
  if (typeof irlSelectedCity !== "undefined" && irlSelectedCity) return irlSelectedCity.name;
  var el = document.getElementById("irlUserCityName");
  return (el && el.textContent && el.textContent !== "…") ? el.textContent : "ta position";
}

// `openIrlCalendar` / `applyIrlCalendar` retirées (2026-11-27) : l'ancienne
// modale de dates n'avait plus aucun appelant ; le filtre « custom » est posé
// par le calendrier en ligne (`_renderIrlInlineCal`).

// Retire complètement le filtre de date (le ✕ à côté du bouton calendrier).
function clearIrlDateFilter() {
  if (irlDateFilters) irlDateFilters.clear();
  irlCustomDate = null;
  window._irlCalPending = false;
  renderIRL();
  _renderIrlInlineCal();
}

// Le filtre de date n'a plus qu'UN bouton (icône calendrier) : son libellé
// affiche la période choisie, et le ✕ n'apparaît que s'il y a quelque chose à
// retirer. Remplace les 5 pastilles Aujourd'hui/Demain/… (2026-07-22).
function _syncIrlDateBtn() {
  var label = document.getElementById("irlDateBtnLabel");
  var btn = document.getElementById("irlDateBtn"); // n'existe plus (calendrier en ligne)
  var clear = document.getElementById("irlDateClearBtn");
  if (!label) return;
  var active = !!(irlDateFilters && irlDateFilters.size);
  var txt = irlDateResumeTexte() || "Toutes les dates";
  label.textContent = txt;
  if (btn) {
    btn.style.borderColor = active ? "var(--accent)" : "var(--border)";
    btn.style.color = active ? "var(--accent)" : "var(--text)";
  }
  if (clear) clear.style.display = active ? "block" : "none";
}

// Point de référence pour le filtre distance : ville sélectionnée > GPS > Paris.
function _irlReferenceLoc() {
  if (irlSelectedCity) return { lat: irlSelectedCity.coords[0], lng: irlSelectedCity.coords[1] };
  if (irlUserLocation) return irlUserLocation;
  return { lat: 48.8566, lng: 2.3522 }; // fallback Paris
}

// L'heure d'un événement, en minutes depuis minuit. ⚠️ POINT UNIQUE : un
// événement porte DEUX sources d'heure — le champ `time` (« 20:00 ») et l'heure
// de son timestamp `date`. Elles concordent pour un événement créé dans l'app
// (`date` est construit depuis `time`) et pour un événement Supabase (pas de
// `time` du tout), mais PAS pour les événements de démo, dont la date est
// générée (`Date.now() + n jours`) et le `time` écrit à la main. Le filtre
// horaire lisait le timestamp alors que la carte AFFICHE `time` : une carte
// marquée « 20:00 » disparaissait d'un filtre 18h→23h. On tranche pour l'heure
// AFFICHÉE — c'est celle sur laquelle l'utilisateur croit filtrer.
function _eventTimeMinutes(e) {
  var m = /^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec((e && e.time) || "");
  if (m) {
    var h = parseInt(m[1], 10);
    var mi = parseInt(m[2] || "0", 10);
    if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) return h * 60 + mi;
  }
  var d = new Date((e && e.date) || NaN);
  return isNaN(d.getTime()) ? 0 : d.getHours() * 60 + d.getMinutes();
}

// Libellé « HH:MM » dérivé de la MÊME source que le filtre, pour que ce qui est
// affiché et ce qui est filtré ne puissent pas diverger.
function _eventTimeLabel(e) {
  var mins = _eventTimeMinutes(e);
  return String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0");
}

// ── Prédicat ville — ajouté pour le lot UI-4A1 (intention « Ma ville ») ──────
// Constat de l'audit préalable : AUCUN filtre ville n'existait. `irlSelectedCity`
// ne servait que de point de RÉFÉRENCE (centrage de la carte, distances, tri
// « le plus proche ») ; la liste, elle, n'était pas restreinte. L'intention
// « Ma ville » a donc besoin de ce prédicat explicite — et de rien d'autre :
// aucun rayon inventé, aucun détournement de `irlSearchQuery`.
// Vide ("") = INACTIF = comportement historique strictement inchangé. Seule
// l'intention V4 le pose ; `clearAllIrlFilters()` le remet à vide.
var irlCityIntent = "";

function _normIrlCityName(s) {
  // La classe de la 2ᵉ ligne est la plage des diacritiques combinants
  // U+0300–U+036F : après `normalize("NFD")`, « Sète » devient « s e t e » et
  // non « s te ». Sans elle, le nettoyage suivant transformerait chaque accent
  // en espace et couperait le nom de ville en deux.
  return String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function setIrlCityIntent(name) { irlCityIntent = _normIrlCityName(name); }
function irlCityIntentName() { return irlCityIntent; }

// Ville sélectionnée courante, ou "". `irlSelectedCity` est déclaré en `let` :
// il n'existe donc PAS sur `window` et les modules V4 (chargés hors du bloc app)
// ne peuvent pas le lire directement.
function irlSelectedCityName() { return irlSelectedCity ? String(irlSelectedCity.name || "") : ""; }

// Idem pour `irlPassionFilters` (`let`, et REMPLACÉ le temps d'un calcul dans
// renderIrlPassionTiles) : on le lit à chaud, on ne le capture jamais.
function irlPassionFilterSet() {
  if (!irlPassionFilters) irlPassionFilters = new Set();
  return irlPassionFilters;
}

// « Lyon » doit retenir « Lyon 6e », mais on ne compare jamais en sous-chaîne
// libre (« Lyon » attraperait « Saint-Lyonnais ») : égalité, ou préfixe de MOT.
function _eventMatchesCityIntent(e) {
  var v = _normIrlCityName(e && e.city);
  if (!v || !irlCityIntent) return false;
  if (v === irlCityIntent) return true;
  return v.indexOf(irlCityIntent + " ") === 0 || irlCityIntent.indexOf(v + " ") === 0;
}

function _evEnVisio(ev) { return !!(window.PassioVisio && PassioVisio.est(ev)); }
// « à Annecy », « en visio » ou rien : la fin des phrases d'invitation.
function _evLieuPhrase(ev) {
  return window.PassioVisio ? PassioVisio.lieuPhrase(ev) : (ev && ev.city ? " à " + ev.city : "");
}

// Applique les 5 filtres IRL (passion / type / date / distance / heure) + retire le
// passé. Partagé entre la liste (renderIRL) et les marqueurs (updateIrlMapMarkers)
// pour qu'ils ne divergent jamais. (Factorisé le 2026-06-24.)
function _irlDansPeriode(e, now) {
  return irlShowPast ? _eventIsOver(e) : _eventEndAt(e) > now;
}

function _filterIrlEvents(events) {
  var now = Date.now();
  // On garde les événements EN COURS (commencés mais pas finis) : c'est
  // précisément le moment où l'utilisateur a besoin de l'adresse et du fil de
  // discussion. Les événements terminés ne sortent que via l'onglet « Passés ».
  var filtered = events.filter(function(e) {
    return _irlDansPeriode(e, now);
  });

  // 1. Passion (multi-select) — vide = toutes
  if (irlPassionFilters && irlPassionFilters.size > 0) {
    filtered = filtered.filter(function(e) { return irlPassionFilters.has(e.passion); });
  }
  // 1 bis. Sur place / en visio (js/visio-rencontre.js)
  if (window.PassioVisio) filtered = PassioVisio.filtrer(filtered);
  // 2. Type (Mes events / Inscrit)
  if (irlFilters && irlFilters.size > 0) {
    filtered = filtered.filter(function(e) {
      if (irlFilters.has("mine") && e._mine) return true;
      if (irlFilters.has("joined") && (state.user.joinedEvents || []).includes(e.id)) return true;
      return false;
    });
  }
  // 3. Date (multi-select)
  if (irlDateFilters && irlDateFilters.size > 0) {
    // Calculée UNE fois : la recalculer dans le prédicat la rejouerait pour
    // chaque événement de la liste, pour un résultat rigoureusement identique.
    var _we = irlDateFilters.has("weekend") ? _irlWeekendRange() : null;
    filtered = filtered.filter(function(e) {
      if (irlDateFilters.has("today")) {
        var ts = new Date(); ts.setHours(0,0,0,0);
        var te = new Date(); te.setHours(23,59,59,999);
        if (e.date >= ts.getTime() && e.date <= te.getTime()) return true;
      }
      if (irlDateFilters.has("tomorrow")) {
        var ms = new Date(); ms.setDate(ms.getDate()+1); ms.setHours(0,0,0,0);
        var me = new Date(); me.setDate(me.getDate()+1); me.setHours(23,59,59,999);
        if (e.date >= ms.getTime() && e.date <= me.getTime()) return true;
      }
      if (_we && e.date >= _we.start && e.date <= _we.end) return true;
      // Pas de borne basse « commence après maintenant » (2026-11-27) : une
      // activité EN COURS sortait de « Cette semaine » alors que « Aujourd'hui »
      // et la liste sans filtre la gardent. La période (`_irlDansPeriode`) a
      // déjà retiré ce qui est fini.
      if (irlDateFilters.has("week") && e.date <= now + 7 * 86400000) return true;
      if (irlDateFilters.has("month") && e.date <= now + 30 * 86400000) return true;
      if (irlDateFilters.has("custom") && irlCustomDate && e.date >= irlCustomDate.start && e.date <= irlCustomDate.end) return true;
      return false;
    });
  }
  // 3 bis. Ville — actif SEULEMENT quand l'intention « Ma ville » (UI-4A1) l'a
  // posé. Il s'ajoute par ET aux autres familles, comme elles toutes.
  if (irlCityIntent) {
    // Une visio n'est dans aucune ville : elle se rejoint depuis toutes.
    filtered = filtered.filter(function (e) { return _eventMatchesCityIntent(e) || _evEnVisio(e); });
  }
  // 4. Distance — seulement autour d'un point RÉEL (ville choisie ou position
  // obtenue). Sans lui, le repli Paris filtrait en silence (2026-11-27) : le
  // palier reste mémorisé, inerte, et reprend dès qu'un centre existe.
  if (irlDistanceFilter && irlDistanceFilter !== "" && _irlAReferenceReelle()) {
    var maxKm = parseInt(irlDistanceFilter);
    var ref = _irlReferenceLoc();
    filtered = filtered.filter(function(e) {
      var loc = eventLatLng(e);
      if (!loc) return true; // inclure si lieu non géolocalisable
      return calculateDistance(ref.lat, ref.lng, loc[0], loc[1]) <= maxKm;
    });
  }
  // 5. Heure (plage "HH:00 - HH:00") — via _eventTimeMinutes : l'heure LUE sur
  // la carte est celle qui filtre (cf. le commentaire de la fonction).
  if (irlTimeFilter && irlTimeFilter.includes(" - ")) {
    var parts = irlTimeFilter.split(" - ");
    // Fin EXCLUSIVE (2026-11-27) : « Matin » 6-12 et « Après-midi » 12-18 se
    // recouvraient d'une heure (12:30 dans les deux). Une fin à 23 h vaut fin
    // de journée, pour que « Soir » garde 23:00-23:59.
    var sMin = parseInt(parts[0].split(":")[0]) * 60;
    var hFin = parseInt(parts[1].split(":")[0]);
    var eMin = hFin >= 23 ? 24 * 60 : hFin * 60;
    if (eMin <= sMin) eMin = sMin + 60;   // « 18:00 - 18:00 » : l'heure entière, comme avant
    filtered = filtered.filter(function(e) {
      var m = _eventTimeMinutes(e);
      return m >= sMin && m < eMin;
    });
  }
  // 6. Recherche texte (titre / ville / lieu / description / passion) — avant, la
  // recherche masquait juste des cartes en CSS : le compteur, la carte et l'état
  // vide continuaient de compter les événements invisibles.
  // Accents pliés des DEUX côtés (2026-11-27) : « nimes » ne trouvait pas
  // « Nîmes », ni « peche » la « Pêche » — sur clavier mobile, la majorité des
  // saisies. Seuls les diacritiques sont retirés : la ponctuation reste
  // cherchable, contrairement à `_normIrlCityName`.
  if (irlSearchQuery) {
    var plier = function (s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); };
    var q = plier(irlSearchQuery);
    filtered = filtered.filter(function(e) {
      var p = passionById(e.passion) || {};
      return [e.title, e.city, e.venue, e.address, e.desc, e.eventType, p.label]
        .some(function(v) { return plier(v).indexOf(q) > -1; });
    });
  }
  return _reelsAvantExemples(_sortIrlEvents(filtered));
}

// LOT-25 (audit UX/UI du 2026-11-10, IRL-C14) : les vraies activités d'abord,
// les exemples ensuite — 9 des 12 premières cartes étaient des exemples
// ailleurs en France, alors que 7 vraies activités attendaient à Lyon. Tri
// STABLE : l'ordre choisi (imminent, proche, populaire) tient dans chaque groupe.
function _reelsAvantExemples(list) {
  var reels = [], exemples = [];
  (list || []).forEach(function (e) { (_irlEstExemple(e) ? exemples : reels).push(e); });
  return reels.concat(exemples);
}

// Le discriminant d'une activité d'EXEMPLE, en un seul point (2026-11-28,
// sujet 112) : `PassioFirstRun.evenementDemo` (identifiant court « e<N> » du
// seed), le même que celui du tri ci-dessus. Les COMPTEURS de l'écran (pied
// « Afficher N résultats », tuiles de passions, pastilles du calendrier) ne
// comptent que le RÉEL : 35 « résultats » annoncés pour 35 exemples faisaient
// croire à une ville animée qui n'existait pas.
function _irlEstExemple(e) {
  try { return !!(window.PassioFirstRun && typeof PassioFirstRun.evenementDemo === "function" && PassioFirstRun.evenementDemo(e)); }
  catch (x) { return false; }
}

// Le libellé du compteur quand des EXEMPLES sont affichés (null sinon : chaque
// pied garde alors son texte). Les exemples s'ajoutent À PART, jamais dans le
// nombre : « 3 activités · 2 exemples », ou, sans aucune activité réelle,
// « Aucune activité près de toi pour l'instant · 4 exemples ».
function irlTexteCompteExemples(verbe) {
  var n = window._irlResultCount, ex = window._irlResultExemples;
  if (typeof n !== "number" || !(ex > 0)) return null;
  var exTxt = ex + (ex === 1 ? " exemple" : " exemples");
  if (n === 0) return "Aucune activité près de toi pour l'instant · " + exTxt;
  return (verbe ? verbe + " " : "") + n + (n === 1 ? " activité" : " activités") + " · " + exTxt;
}

// Tri de la liste : imminent (défaut) / le plus proche / le plus populaire.
function _sortIrlEvents(list) {
  var ref = _irlReferenceLoc();
  if (irlSort === "near") {
    return list.slice().sort(function(a, b) {
      var da = _eventDistanceKm(a, ref), db = _eventDistanceKm(b, ref);
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db || a.date - b.date;
    });
  }
  if (irlSort === "popular") {
    return list.slice().sort(function(a, b) {
      return (_nbInscrits(b, "going") - _nbInscrits(a, "going")) || a.date - b.date;
    });
  }
  // "soon" : le prochain d'abord ; en mode « Passés », le plus récent d'abord.
  return list.slice().sort(function(a, b) { return irlShowPast ? b.date - a.date : a.date - b.date; });
}

// Distance en km entre un événement et le point de référence, ou null si le lieu
// n'est pas géolocalisable.
// LOT-45 (audit UX/UI du 2026-11-10, IRL-C02) : sans position obtenue ni ville
// choisie, la référence est le repli Paris — et l'écran affichait « Lyon ·
// environ 391 km », « Paris · environ 0 m » comme des distances réelles. Une
// distance n'est AFFICHÉE que s'il existe une référence réelle ; le tri et le
// filtre, qui passent leur référence explicitement, ne changent pas.
function _irlAReferenceReelle() {
  return !!(irlSelectedCity || (irlUserLocation && !(typeof irlUserLocationError !== "undefined" && irlUserLocationError)));
}
function _eventDistanceKm(ev, ref) {
  var loc = eventLatLng(ev);
  if (!loc) return null;
  if (!ref && !_irlAReferenceReelle()) return null;
  var r = ref || _irlReferenceLoc();
  return calculateDistance(r.lat, r.lng, loc[0], loc[1]);
}

// ⚠️ PAS DE MÈTRES POUR UNE ACTIVITÉ (2026-11-27). Le serveur arrondit lat/lng
// à 0,01° (`aa_events_coordonnees`, vie privée) : une maille d'environ 1 km.
// « 411 m » s'affichait à qui se tenait SUR le lieu réel. Sous le kilomètre on
// dit « moins d'1 km » ; seul un appelant qui mesure deux points exacts passe
// `exact` (le toast de pointage, qui compare au rayon d'accueil).
function _fmtDistance(km, exact) {
  if (km == null) return "";
  if (km < 1) return exact ? Math.round(km * 1000) + " m" : "moins d'1 km";
  if (km < 10) return km.toFixed(1).replace(".", ",") + " km";
  return Math.round(km) + " km";
}

// Nombre de filtres actifs (pour l'indicateur "X filtres · Réinitialiser").
// ⚠️ Les passions COMPTENT désormais : elles ne sont plus pré-cochées, donc une
// passion active est bien un choix de l'utilisateur — et c'est le filtre qui
// masque le plus d'événements, il doit être visible dans la pastille.
function _irlActiveFilterCount() {
  var n = 0;
  if (irlPassionFilters && irlPassionFilters.size) n += irlPassionFilters.size;
  if (irlFilters && irlFilters.size) n += irlFilters.size;
  if (irlDateFilters && irlDateFilters.size) n += irlDateFilters.size;
  if (irlCityIntent) n += 1;
  if (irlDistanceFilter && _irlAReferenceReelle()) n += 1; // inerte sans centre : ne compte pas
  if (irlTimeFilter) n += 1;
  if (window.PassioVisio && PassioVisio.format()) n += 1;
  return n;
}

// Réinitialise tous les filtres IRL et l'état UI associé.
function clearAllIrlFilters() {
  // Une frappe encore en attente (220 ms, `filterIrlByCity`) ne doit pas
  // reposer l'ancienne recherche APRÈS l'effacement (2026-11-27).
  clearTimeout(window._irlSearchT);
  if (irlPassionFilters) irlPassionFilters.clear();
  if (irlFilters) irlFilters.clear();
  if (irlDateFilters) irlDateFilters.clear();
  // « Tout afficher » est un geste explicite : il retire aussi le prédicat ville
  // posé par l'intention V4, sinon la pastille resterait à 1 sans aucun panneau
  // capable de l'éteindre.
  irlCityIntent = "";
  if (window.PassioVisio) PassioVisio.remettre();
  irlDistanceFilter = "";
  irlTimeFilter = "";
  irlCustomDate = null;
  irlSearchQuery = "";
  window._irlCalPending = false;
  var searchEl = document.getElementById("irlCitySearch");
  if (searchEl) searchEl.value = "";
  var timeBtn = document.getElementById("irlTimeFilterBtn");
  if (timeBtn) timeBtn.textContent = "Horaire";
  _syncIrlDistanceUI();
  _syncIrlTimeUI();
  renderIRL();
  _renderIrlInlineCal();
}

function openIrlFiltersPanel() {
  var panel = document.getElementById("irlFiltersPanel");
  // Entrée d'historique : ce panneau est plein écran. Sans elle, le geste de
  // retour le traversait et changeait d'écran derrière lui.
  if (panel && panel.style.display !== "block" && typeof pushOverlayHistory === "function") {
    pushOverlayHistory("filtres", "#filtres");
  }
  if (panel) panel.style.display = "block";
  // Le calendrier n'est peint qu'à l'ouverture (et à chaque changement) : inutile
  // de reconstruire 42 cellules à chaque renderIRL alors que le panneau est fermé.
  if (!window._irlFilterTab) window._irlFilterTab = "date";
  _syncIrlFilterTabs();
  _syncIrlDistanceUI();
  _syncIrlTimeUI();
  _renderIrlInlineCal();
  _syncIrlFiltersFooter(_filterIrlEvents(allEvents()));
}

function closeIrlFiltersPanel() {
  var panel = document.getElementById("irlFiltersPanel");
  var etaitOuvert = !!(panel && panel.style.display === "block");
  if (panel) panel.style.display = "none";
  renderIRL();
  if (etaitOuvert && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
}

function _updateIrlFiltersBtn() {
  var n = _irlActiveFilterCount();
  var clearBtn = document.getElementById("irlFiltersClearBtn");
  // #irlFiltersBadge et #irlFiltersBtn n'existent plus dans le balisage
  // (remplacés par #irlToolsBtn) : leurs lectures sont retirées (2026-11-27).
  // Pastille du déclencheur « Outils » (panneau contextuel). Même compteur que
  // l'ancien bouton Filtres : nb total de filtres actifs.
  var tBadge = document.getElementById("irlToolsBadge");
  if (tBadge) { tBadge.textContent = n > 0 ? n : ""; tBadge.style.display = n > 0 ? "block" : "none"; }
  // Si le panneau est ouvert sur IRL, rafraîchir les états actifs (mine/inscrit).
  if (window.ContextualTools) ContextualTools.refresh("irl");
}

// Contenu du panneau contextuel IRL (lu à CHAUD par js/contextual-nav.js).
// Regroupe les commandes secondaires sorties de l'écran : ville, filtres
// (date/distance/horaire) et « Mes événements / Inscrit ». Ce sont les MÊMES
// handlers et le MÊME état (irlFilters, délégation [data-irlfilter]).
function irlToolsSections() {
  var city = (typeof _irlReferenceLabel === "function") ? _irlReferenceLabel() : "ta position";
  var advCount = 0;
  try {
    if (typeof irlDateFilters !== "undefined" && irlDateFilters && irlDateFilters.size) advCount += irlDateFilters.size;
    if (typeof irlDistanceFilter !== "undefined" && irlDistanceFilter) advCount += 1;
    if (typeof irlTimeFilter !== "undefined" && irlTimeFilter) advCount += 1;
  } catch (_) {}
  var hasMine = !!(typeof irlFilters !== "undefined" && irlFilters && irlFilters.has("mine"));
  var hasJoined = !!(typeof irlFilters !== "undefined" && irlFilters && irlFilters.has("joined"));
  var funnel = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>';
  var pin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>';
  var pers = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
  var coche = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M8.4 12.3l2.6 2.6 4.6-5"/></svg>';
  // ⚠️ Chaque section porte un `id` STABLE. C'est un contrat, pas un ornement :
  // le lot UI-4A5 affiche ces mêmes sections en ligne sous les onglets de
  // « Rencontrer » et doit en RETIRER une (« affiner »), dont il rend les
  // contrôles — calendrier, curseur de distance, plage horaire — directement.
  // Filtrer sur le TITRE aurait rejoué le piège du lot UI-4A4 : renommer un
  // libellé y avait fait disparaître une section entière, en silence.
  // `contextual-nav.js` ignore les clés qu'il ne connaît pas.
  return {
    // « Filtre » au SINGULIER (2026-09-04) : un seul mot pour la troisième case
    // du commutateur, le titre de sa page et celui de ce dialogue de repli.
    title: "Filtre",
    sections: [
      { id: "ville", title: "Autour de moi", items: [
        { icon: pin, label: "Choisir une ville", sub: city, onClick: "closeCtxTools();openIrlCitySelector()" }
      ] },
      // ⚠️ Le panneau s'intitule désormais « Filtres » (§1 du lot UI-7) : une
      // section qui porterait le même mot ne dirait plus rien. Elle nomme donc
      // ce qu'elle contient réellement.
      { id: "affiner", title: "Affiner la recherche", items: [
        { icon: funnel, label: "Date, distance, horaire",
          sub: advCount ? (advCount + " filtre" + (advCount > 1 ? "s" : "") + " actif" + (advCount > 1 ? "s" : "")) : "Tout afficher",
          badge: advCount || "", onClick: "closeCtxTools();openIrlFiltersPanel()" }
      ] },
      { id: "miens", title: "Mes activités", items: [
        { icon: pers, label: "Mes activités", data: { irlfilter: "mine" }, active: hasMine },
        { icon: coche, label: "Je participe", data: { irlfilter: "joined" }, active: hasJoined }
      ] }
    ]
  };
}

// ⚠️ La barre d'outils au-dessus de la liste (onglets « À venir / Passés », vue
// calendrier, tri, et la ligne « N événements · X filtres · N masqués ») a été
// SUPPRIMÉE le 2026-07-22 : trop d'informations concurrentes pour un écran qui a
// déjà une barre de passions, une barre de recherche et un panneau de filtres
// avec sa pastille de compte. Le tri reste sur « imminents » (irlSort), et les
// événements passés restent joignables par code (setIrlPastMode) — juste plus
// d'onglet dédié. Ne PAS réintroduire un bandeau de comptage sans demande.

// Taille d'une page de la liste d'événements.
const IRL_PAGE_SIZE = 12;
function _showMoreIrlEvents() {
  window._irlRenderLimit = (window._irlRenderLimit || IRL_PAGE_SIZE) + IRL_PAGE_SIZE;
  renderIRL();
}
// Tout changement de filtre/tri/onglet doit repartir de la PREMIÈRE page, sinon
// on garde une limite gonflée par la consultation précédente. Plutôt que
// d'appeler un reset depuis les ~8 points d'entrée de filtrage (et d'en oublier
// un), on compare une signature des filtres à chaque rendu : un seul endroit.
function _resetIrlPagingIfFiltersChanged() {
  var sig = [
    [...(irlPassionFilters || [])].sort().join(","),
    [...(irlFilters || [])].sort().join(","),
    [...(irlDateFilters || [])].sort().join(","),
    irlCityIntent, window.PassioVisio ? PassioVisio.format() : "",
    irlDistanceFilter, irlTimeFilter, irlSearchQuery, irlSort, irlShowPast,
    irlCustomDate ? irlCustomDate.start + "-" + irlCustomDate.end : "",
  ].join("|");
  if (sig !== window._irlFilterSig) {
    window._irlFilterSig = sig;
    window._irlRenderLimit = IRL_PAGE_SIZE;
  }
}

function setIrlSort(v) { irlSort = v; renderIRL(); }
function setIrlPastMode(past) {
  if (irlShowPast === !!past) return;
  irlShowPast = !!past;
  renderIRL();
}

// État vide : le message dépend de la RAISON du vide (filtres vs. vraiment aucun
// événement), sinon on invite à « créer le premier » alors qu'il y en a 35.
function _irlEmptyStateHtml() {
  var filtered = _irlActiveFilterCount() > 0 || irlSearchQuery;
  if (irlShowPast) {
    return '<div class="empty"><div class="empty-icon">🕰</div><div class="empty-title">Aucune activité passée</div>'
      + '<div class="empty-text">Tes souvenirs IRL apparaîtront ici après ta première activité.</div>'
      + '<button class="btn primary" style="margin-top:10px;" onclick="setIrlPastMode(false)">Voir les activités à venir</button></div>';
  }
  // LOT-19 (IRL-C12) : une RECHERCHE sans résultat n'accuse pas des filtres
  // qu'on n'a pas posés.
  if (irlSearchQuery && _irlActiveFilterCount() === 0) {
    return '<div class="empty"><div class="empty-icon">🔍</div><div class="empty-title">Aucune activité pour « ' + escapeHtml(String(irlSearchQuery)) + ' »</div>'
      + '<div class="empty-text">Essaie un autre mot, ou une passion voisine.</div>'
      + '<button class="btn primary" style="margin-top:10px;" onclick="clearAllIrlFilters()">Effacer la recherche</button></div>';
  }
  if (filtered) {
    const pid = irlPassionFilters.size === 1 && [...irlPassionFilters][0];
    if (pid && (estPassionCanonique(pid) || _irlPassionPlateConnue(pid))) {
      const passion = passionById(pid);
      const nom = passion.id ? escapeHtml(passion.label) : "";
      return `<div class="empty"><div class="empty-icon">🗓</div>
        <div class="empty-title">Aucune sortie${nom ? " " + nom : ""} avec ces filtres</div>
        <div class="irl-empty-actions">
          <button type="button" class="btn primary" data-passion="${escapeHtml(pid)}" onclick="openCreateEvent(null,this.dataset.passion)">Proposer une sortie${nom ? " " + nom : ""}</button>
          <button type="button" class="btn ghost" onclick="clearAllIrlFilters()">Tout afficher</button>
        </div></div>`;
    }
    return '<div class="empty"><div class="empty-icon">🔍</div><div class="empty-title">Rien avec ces filtres</div>'
      + '<div class="empty-text">Élargis la zone, la date ou la passion pour voir plus d\'activités.</div>'
      + '<button class="btn primary" style="margin-top:10px;" onclick="clearAllIrlFilters()">✕ Tout afficher</button></div>';
  }
  return '<div class="empty"><div class="empty-icon">🗓</div><div class="empty-title">Aucune activité</div>'
    + '<div class="empty-text">Crée le premier et donne rendez-vous.</div>'
    + '<button class="btn primary" style="margin-top:10px;" onclick="openCreateEvent()">+ Créer</button></div>';
}

// Initialise/rafraîchit la carte HORS du chemin de rendu synchrone. Débouncé :
// plusieurs renderIRL() rapprochés (filtres, realtime) ne déclenchent qu'un seul
// travail carte.
function _scheduleIrlMapUpdate() {
  clearTimeout(window._irlMapT);
  window._irlMapT = setTimeout(function () {
    var run = function () {
      // ⚠️ La carte ne se construit que si l'écran « Rencontrer » est AFFICHÉ
      // (audit 2026-11-02, F-01). `#irlMap` existe dans le DOM dès le chargement
      // et `renderEverything()` rend cet écran au démarrage : MapLibre (803 Ko,
      // 205 Ko compressés) partait donc à TOUT démarrage, visiteur compris, écran
      // jamais ouvert. `goTo("irl")` rappelle `renderIRL()` → la carte arrive à
      // l'ouverture. Verrou : tests/e2e/audit-2026-11-perf-dist.spec.js (① bis).
      var ecranIrl = document.getElementById("screen-irl");
      if (ecranIrl && !ecranIrl.classList.contains("active")) return;
      // ⚠️ … et seulement si la carte est VUE (2026-11-27). Sous UI-4A3, la vue
      // Liste (par défaut) range la carte hors écran : MapLibre était quand même
      // téléchargé, compilé, construit et animé pour quelqu'un qui ne regardait
      // que la liste. Le passage en vue Carte (`recadrerCarte`, ui-v4a3-vue.js)
      // la demande ; le plein écran n'existe que depuis une carte déjà là.
      try {
        var v4a3 = window.PassioUIV4A3;
        var wrapCarte = document.getElementById("irlMapWrap");
        if (v4a3 && typeof v4a3.isActive === "function" && v4a3.isActive()
            && typeof v4a3.vue === "function" && v4a3.vue() !== "carte"
            && !(wrapCarte && wrapCarte.classList.contains("fullscreen"))) return;
      } catch (e) {}
      try { initIrlMap(); } catch (e) {}
      try { updateIrlMapMarkers(); } catch (e) {}
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 800 });
    else run();
  }, 60);
}

// LOT-25 (IRL-C03) puis 2026-11-14 : l'invitation « Choisis ta ville pour
// voir les distances » vivait en tête de la liste ; Benjamin la veut DANS le
// filtre, pas au-dessus des activités. Elle est désormais le sous-titre de la
// carte « Où ? » de la page Filtre (`irlLieuReference`), qui ouvre déjà le
// sélecteur de ville. Rien n'est plus inséré dans `#eventList`.

function _irlAvisExemples(resultats, catalogue) {
  const fr = window.PassioFirstRun;
  if (!fr || !resultats.length || !lectureListeSortiesConfirmee() ||
      !fr.masquerChiffresDemo(resultats[0]) || !resultats.every(fr.evenementDemo)) return "";

  const now = Date.now();
  const autres = catalogue.some(e => !fr.evenementDemo(e) && !_eventIsCancelled(e) && _irlDansPeriode(e, now));
  const bouton = autres
    ? '<button type="button" class="btn ghost" onclick="clearAllIrlFilters()">Voir les autres sorties</button>'
    : '<button type="button" class="btn ghost" onclick="openCreateEvent()">Proposer une sortie</button>';
  return '<div class="irl-avis-exemples" id="irlAvisExemples"><p>Les sorties affichées ici sont des exemples.</p>' + bouton + '</div>';
}

// Une lecture réussie peut confirmer des exemples déjà peints, même si elle
// n'ajoute aucune activité. Garder les cartes en place préserve le focus.
function actualiserAvisSortiesExemples() {
  const liste = document.getElementById("eventList");
  if (!liste || liste.querySelector("#irlAvisExemples") || !liste.querySelector(".event-card")) return;
  const catalogue = allEvents();
  const avis = _irlAvisExemples(_filterIrlEvents(catalogue), catalogue);
  if (avis) liste.insertAdjacentHTML("afterbegin", avis);
}

function renderIRL() {
  // Une seconde passe : les onglets peuvent être posés juste après ce rendu.
  if (window.PassioVisio) { PassioVisio.poserFiltre(); setTimeout(PassioVisio.poserFiltre, 80); }
  if (_prochaineSortieAccueil && (_prochaineSortieAccueil.compte !== MY_UID || _prochaineSortieAccueil.etat !== state)) {
    actualiserProchaineSortie();
  }
  // La ville de référence mémorisée du compte courant (sujet 123).
  _irlVilleRestaurer();
  // Mettre à jour le titre de la ville (sélectionnée ou détectée)
  updateIrlCityTitle();

  renderIrlPassionTiles();
  // ⚠️ La carte est initialisée EN DIFFÉRÉ, jamais dans le chemin synchrone du
  // rendu : l'init de MapLibre (parse de ~250 Ko + compilation des shaders WebGL)
  // bloque le thread principal ~1 à 3 s. En l'appelant ici directement, l'écran
  // IRL restait figé à l'arrivée alors que la LISTE, elle, est prête tout de
  // suite. On peint donc la liste d'abord, la carte se remplit juste après.
  _scheduleIrlMapUpdate();

  // Demander la position GPS EN ARRIÈRE-PLAN (ne pas bloquer le rendu initial)
  // Si elle est obtenue, elle appellera renderIRL() à nouveau avec la vraie position.
  //
  // ⚠️ SEULEMENT quand l'écran IRL est réellement à l'écran (spec §10 et test
  // d'acceptation ONB-11 : « Ne pas demander la permission GPS au premier
  // lancement. La localisation doit être demandée au moment où sa valeur est
  // évidente. »).
  //
  // `renderEverything()` peint TOUS les écrans, y compris IRL, alors que
  // l'utilisateur est sur le Fil — et il est appelé par onbFinish puis par
  // initApp. Mesuré le 2026-08-23 : à la seconde où un nouveau compte entrait
  // sur PASSIO, le navigateur affichait la demande de position, deux fois.
  // Le premier écran de l'app était une permission GPS sans rapport avec ce que
  // l'utilisateur venait de faire.
  //
  // goTo("irl") pose la classe `active` AVANT d'appeler renderIRL : la demande
  // part donc bien à l'ouverture réelle de l'écran IRL, là où elle se comprend.
  //
  // UI-3A (js/ui-v3-passerelle.js) pose un marqueur À USAGE UNIQUE avant de
  // naviguer : arriver ici par « Voir les activités » signifie « les sorties de
  // CETTE Passio », pas « autour de moi » — la valeur de la position n'est donc
  // pas évidente à cet instant précis. Le marqueur est CONSOMMÉ ici, quoi qu'il
  // arrive : il ne peut jamais désactiver durablement la géolocalisation, et le
  // premier geste fait ensuite SUR l'écran IRL (filtre, carte) la redemande
  // normalement.
  //
  // ⚠️ PLUS AUCUNE DEMANDE IMPLICITE, MÊME LOT COUPÉ (2026-11-27). La garantie
  // « la position n'est jamais demandée sans geste » ne tenait que par
  // l'enveloppe UI-4A0, qui arme ce marqueur avant chaque rendu : la couper
  // (réglage distant `passio_ui_4a0`) faisait surgir l'invite du navigateur à
  // l'ouverture de « Rencontrer », chez tout compte existant. Seuls les gestes
  // explicites demandent désormais (`useMyPositionForIrl`, « Ma position »).
  // Le marqueur est encore consommé, pour les modules qui l'arment.
  window._passioIrlSkipGeoOnce = false;

  const catalogue = allEvents();
  var filtered = _filterIrlEvents(catalogue);
  _resetIrlPagingIfFiltersChanged();

  // Bouton filtres : badge + bordure accentuée
  _updateIrlFiltersBtn();

  // Sync du panneau de filtres (résumé de la date, onglets, curseur de distance)
  _syncIrlDateBtn();
  _syncIrlFilterTabs();
  _syncIrlDistanceUI();
  _syncIrlTimeUI();
  _syncIrlFiltersFooter(filtered);

  // Sync filter buttons (Mes events / Inscrit) - multi-select
  document.querySelectorAll("[data-irlfilter]").forEach(function(btn) {
    btn.classList.toggle("active", irlFilters && irlFilters.has(btn.getAttribute("data-irlfilter")));
  });

  // Données de démo (commentaires + réactions) pour les événements seed, afin de
  // VOIR la fonctionnalité tant qu'il n'y a pas encore de vrais utilisateurs.
  // Doit tourner AVANT de construire le markup (les cartes lisent ces caches).
  _seedDemoEventInteractions(filtered);

  const list = $("#eventList");
  if (filtered.length === 0) {
    list.innerHTML = _irlEmptyStateHtml();
    if (typeof avisLectureSortiesEchec === "function") avisLectureSortiesEchec();
    return;
  }

  // ⚠️ Rendu INCRÉMENTAL. Depuis que l'écran n'est plus pré-filtré sur les
  // passions de l'utilisateur, la liste passe de ~4 à ~35 cartes, chacune avec
  // ses avatars, réactions et aperçu de commentaires : le rendu complet coûtait
  // ~1,1 s à l'arrivée sur l'écran. On n'en peint que IRL_PAGE_SIZE, le reste
  // via « Afficher plus » (même principe que le fil).
  const _ref = _irlReferenceLoc();
  const total = filtered.length;
  const shown = Math.min(total, window._irlRenderLimit || IRL_PAGE_SIZE);
  const rest = total - shown;
  const avisExemples = _irlAvisExemples(filtered, catalogue);
  filtered = filtered.slice(0, shown);
  list.innerHTML = avisExemples + filtered.map(e => {
    const passion = passionById(e.passion);
    const joined = (state.user.joinedEvents || []).includes(e.id);
    // Like ❤️ + réactions (cache window._eventLikes, hydraté par _loadEventReactions)
    const _evL = (window._eventLikes && window._eventLikes[e.id]) || { likes: 0, liked: false, emojiCounts: {} };
    const evLiked = (state.user.likedEvents || []).includes(e.id) || _evL.liked;
    const evLikeCount = _evL.likes || 0;
    const d = fmtEventDate(e.date);
    const cancelled = _eventIsCancelled(e);
    const over = _eventIsOver(e);
    const live = _eventIsLive(e);
    // Jours de CALENDRIER (`joursCalendairesAvant`, app-02), jamais une durée divisée :
    // ce soir, lu le matin, c'est « Aujourd'hui », pas « Demain ».
    const daysLeft = Math.max(0, joursCalendairesAvant(e.date));
    const urgency = cancelled ? "" : live ? "En cours" : over ? "" :
      daysLeft === 0 ? "Aujourd'hui" : daysLeft === 1 ? "Demain" : daysLeft <= 7 ? "Dans " + daysLeft + "j" : "";
    const atts = (e.attendees || []).slice(0, 4);
    const attAvatars = atts.map(aid => {
      const u = userById(aid) || { avatar: "#64748b", profileEmoji: "?" };
      return `<div class="avatar sm" style="background:${avatarBg(u)};cursor:pointer;" onclick="event.stopPropagation();openUserProfile('${escapeJsArg(aid)}')">${avatarInner(u)}</div>`;
    }).join("");
    const timeStr = _eventTimeLabel(e);
    // ⚠️ Le « · » de séparation est ajouté ICI et NULLE PART AILLEURS (le bug
    // historique « Lyon · · Café des Arts » venait d'un `· ` déjà collé au venue).
    const venueStr = e.venue ? " · " + escapeHtml(e.venue) : "";
    const distKm = _irlAReferenceReelle() ? _eventDistanceKm(e, _ref) : null; // LOT-45 (IRL-C02)
    const distStr = distKm != null && distKm < 20000 ? " · " + _fmtDistance(distKm) : "";
    const priceTag = e.price !== undefined && e.price !== null && e.price !== "" ? `<span class="pill" style="padding:2px 7px;font-size:10px;">${escapeHtml(fmtEventPrice(e.price))}</span>` : "";
    const typeTag = e.eventType ? `<span class="pill" style="padding:2px 7px;font-size:10px;">${escapeHtml(e.eventType)}</span>` : "";
    const attCount = _nbInscrits(e, "going");
    const maybeCount = _nbInscrits(e, "maybe");
    const waitCount = _nbInscrits(e, "waitlist");
    const isFull = _eventIsFull(e);
    const myState = myRsvp(e.id);
    const spotsTag = e.maxAttendees
      ? (isFull
          ? `<span class="pill" style="padding:2px 7px;font-size:10px;color:#ef4444;border-color:rgba(239,68,68,0.4);">Complet${waitCount ? " · " + waitCount + " en attente" : ""}</span>`
          : `<span style="font-size:10px;color:var(--muted);">${attCount}/${e.maxAttendees} places</span>`)
      : "";
    // Le CTA raconte l'état réel : annulé > terminé > mon RSVP > complet > rejoindre.
    const cta = cancelled
      ? `<span class="pill" style="color:#ef4444;border-color:rgba(239,68,68,.4);">Annulé</span>`
      : over
        ? `<button class="btn small ghost" onclick="event.stopPropagation();openEventDetails('${escapeJsArg(e.id)}')">Revoir</button>`
        : myState
          ? `<button class="btn small ghost" onclick="event.stopPropagation();openEventRsvpSheet('${escapeJsArg(e.id)}')">${RSVP_LABELS[myState].short}</button>`
          : `<button class="btn small primary" onclick="event.stopPropagation();openEventRsvpSheet('${escapeJsArg(e.id)}')">${isFull ? "Liste d'attente" : "+ Rejoindre"}</button>`;
    return `<div class="event-card${cancelled ? " is-cancelled" : ""}${over ? " is-past" : ""}" role="button" tabindex="0"
      data-evid="${escapeHtml(e.id)}"
      data-city="${escapeHtml((e.city||'').toLowerCase())}" data-title="${escapeHtml((e.title||'').toLowerCase())}"
      onclick="openEventDetails('${escapeJsArg(e.id)}')"
      onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openEventDetails('${escapeJsArg(e.id)}');}">
      ${cancelled ? '<div class="event-card-banner cancelled">Activité annulée par l\'organisateur</div>' : live ? '<div class="event-card-banner live">C\'est maintenant</div>' : ""}
      <div style="display:flex;gap:10px;">
        <div class="event-date-block">
          <div class="event-date-day">${d.day}</div>
          <div class="event-date-month">${d.month}</div>
          <div style="font-size:10px;font-weight:700;color:var(--accent);margin-top:2px;">${timeStr}</div>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="event-title">${escapeHtml(e.title)}</div>
          <div class="event-meta">${escapeHtml(passion.emoji)} ${escapeHtml(passion.label)} · ${escapeHtml(e.city || "")}${venueStr}${distStr}${urgency ? ' · <span style="font-weight:700;">' + urgency + '</span>' : ""}</div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;">${activiteEstPrivee(e) ? '<span class="pill ev-tag-privee" title="Seules les personnes invitées la voient">🔒 Privée</span>' : ""}${priceTag}${typeTag}${spotsTag}</div>
        </div>
        ${_isMyEvent(e) ? '<span class="pill active" style="height:fit-content;flex-shrink:0;">Organisé</span>' : ""}
      </div>
      <div style="font-size:12px;color:var(--text-dim);margin-top:8px;line-height:1.5;">${escapeHtml((e.desc || "").slice(0, 120))}${(e.desc||"").length > 120 ? "…" : ""}</div>
      ${_eventSocialProofHtml(e)}
      <div class="event-footer">
        <div class="attendees">${attAvatars}<span class="pill" style="margin-left:6px;padding:3px 8px;">${attCount} inscrit${attCount > 1 ? "s" : ""}${maybeCount ? " · " + maybeCount + " peut-être" : ""}</span></div>
        ${cta}
      </div>
      <div class="post-actions" onclick="event.stopPropagation()">
        <span class="post-action ${evLiked ? "liked" : ""}" data-evlike="${escapeHtml(e.id)}"${attrsLikePost(evLiked, evLikeCount)} onclick="event.stopPropagation();toggleEventLike('${escapeJsArg(e.id)}', this)">${contenuLikePost(evLiked, evLikeCount)}</span>
        <span class="post-action" data-evc="${escapeHtml(e.id)}"${attrsCommentairesPost(_eventCmtBadge(e.id))} onclick="event.stopPropagation();openCommentSheet('${escapeJsArg(e.id)}','${escapeJsArg(String(e.title||'').slice(0,40))}')">${contenuCommentairesPost(_eventCmtBadge(e.id))}</span>
        <span class="post-action" onclick="return showEmojiPickerForEvent('${escapeJsArg(e.id)}', event);" title="Réagir">😊</span>
        <span class="post-action" onclick="event.stopPropagation();shareEvent('${escapeJsArg(e.id)}')" title="Partager" aria-label="Partager">${shareIconSvg(18)}</span>
        <span class="event-react-chip-holder" data-evchipholder="${escapeHtml(e.id)}" style="margin-left:auto;">${_evReactChipHtml(e.id)}</span>
      </div>
      <div class="event-comments-inline" data-evcomments="${escapeHtml(e.id)}" onclick="event.stopPropagation()">${_evCommentsInlineHtml(e.id)}</div>
    </div>`;
  }).join("") + (rest > 0
    ? `<button class="btn ghost block" style="margin-top:10px;" onclick="_showMoreIrlEvents()">Afficher plus (${rest} restant${rest > 1 ? "s" : ""})</button>`
    : "");

  // Compteurs de commentaires + likes/réactions + aperçu commentaires (lots, patch
  // DOM). UNIQUEMENT pour les vrais événements Supabase — sinon les résultats vides
  // écraseraient les données de démo des événements seed.
  // Dernière lecture du catalogue en échec : l'avis reste en tête (app-08).
  if (typeof avisLectureSortiesEchec === "function") avisLectureSortiesEchec();

  var _supaEvIds = filtered.filter(function(e){ return e.fromSupabase; }).map(function(e){ return e.id; });
  _irlChargerInteractions(_supaEvIds);
}

// ⚠️ TROIS LECTURES PAR RENDU, C'ÉTAIT 3N REQUÊTES (2026-11-27). Chaque
// `renderIRL` (une case de filtre, « Afficher plus », un like, un rendu de fond
// depuis le Fil) relançait commentaires, réactions et aperçus des cartes
// visibles. Les caches (`_eventLikes`, compteurs) gardent ce qui a été lu, et
// les cartes repeintes s'en servent : on ne relit que si l'écran est VU, une
// fois les rendus rapprochés retombés, et si le jeu d'activités a changé ou si
// la dernière lecture a plus de 30 s.
let _irlLecturesSig = "";
let _irlLecturesA = 0;
function _irlChargerInteractions(ids) {
  clearTimeout(window._irlLecturesT);
  if (!ids || !ids.length || !_irlEcranVisible()) return;
  window._irlLecturesT = setTimeout(function () {
    if (!_irlEcranVisible()) return;
    var sig = ids.slice().sort().join(",");
    if (sig === _irlLecturesSig && Date.now() - _irlLecturesA < 30000) return;
    _irlLecturesSig = sig;
    _irlLecturesA = Date.now();
    _loadEventCommentCounts(ids);
    _loadEventReactions(ids);
    _loadEventCommentsPreviews(ids);
  }, 250);
}

// Charge en une requête les likes/réactions des événements visibles puis met à
// jour les pastilles ❤️ et la bande de réactions en place (cache _eventLikes).
async function _loadEventReactions(ids) {
  window._eventLikes = window._eventLikes || {};
  if (!ids || !ids.length) return;
  if (typeof supaLoadEventReactions !== "function" || !window._supaReal) return;
  try {
    var data = await supaLoadEventReactions(ids);
    if (!data) return;
    Object.keys(data).forEach(function(id){
      var d = data[id];
      // Préserve mon like optimiste local (au cas où il n'est pas encore en base)
      if ((state.user.likedEvents || []).indexOf(id) > -1) d.liked = true;
      // Conserve mes GIFs optimistes locaux (pas encore relus en base) si présents.
      var _prev = window._eventLikes[id];
      if (_prev && _prev.gifs && _prev.gifs.length && (!d.gifs || !d.gifs.length)) d.gifs = _prev.gifs;
      window._eventLikes[id] = d;
      var lk = document.querySelector('[data-evlike="' + id + '"]');
      // Tous les exemplaires (carte de la liste ET fiche), icônes de LOT-8.
      _peindreLikeEvenement(id, d, lk);
      if (typeof _patchEventReactChip === "function") _patchEventReactChip(id);
    });
  } catch (e) {}
}

// Like ❤️ d'un événement (toggle optimiste local + sync event_reactions).
function toggleEventLike(id, el) {
  // Mode invité : même porte que le « j'aime » d'une publication (PARC-01).
  if (window.requireAuthentication && !requireAuthentication("aimer")) return;
  if (_interactionExempleRefusee(id)) return;   // sujet 199 : rien en base pour un exemple
  state.user.likedEvents = state.user.likedEvents || [];
  window._eventLikes = window._eventLikes || {};
  var cur = window._eventLikes[id] || { likes: 0, liked: false, emojiCounts: {} };
  // ⚠️ LE SENS DU GESTE SUIT CE QUE LE CŒUR MONTRE (2026-11-27, sujet 149). La
  // carte peint « aimé » d'après la mémoire locale OU la base (`_eventLikes`) ;
  // le geste ne lisait que la mémoire locale : un j'aime posé depuis un autre
  // appareil, cœur plein à l'écran, était… ajouté une seconde fois (doublon avalé,
  // organisation renotifiée) au lieu d'être retiré.
  var liked = state.user.likedEvents.indexOf(id) > -1 || !!cur.liked;
  if (liked) {
    state.user.likedEvents = state.user.likedEvents.filter(function(x){ return x !== id; });
    cur.likes = Math.max(0, (cur.likes || 1) - 1); cur.liked = false;
  } else {
    state.user.likedEvents.push(id);
    cur.likes = (cur.likes || 0) + 1; cur.liked = true;
  }
  window._eventLikes[id] = cur;
  if (typeof saveState === "function") saveState();
  _peindreLikeEvenement(id, cur, el);
  if (typeof supa !== "undefined" && supa && typeof MY_UID !== "undefined" && MY_UID && window._supaReal && typeof supaSetEventLike === "function") {
    var voulu = cur.liked;
    // ⚠️ LE VERDICT DÉCIDE (PARC-01, audit du 2026-11-10). Le résultat de
    // `supaSetEventLike` était jeté et l'organisateur notifié tout de suite : un
    // « j'aime » refusé restait peint, et notifié. On envoie l'INTENTION, jamais une
    // relecture ; un refus pour un compte rétablit l'état d'avant et le dit.
    Promise.resolve(supaSetEventLike(id, voulu)).then(function (ok) {
      if (ok) {
        if (voulu) {
          var ev = _findCanonicalEvent(id) || (typeof allEvents === "function" ? allEvents().find(function(x){ return x.id === id; }) : null);
          if (ev && ev.organizerId && ev.organizerId !== MY_UID && ev.fromSupabase && typeof supaInsertNotif === "function") {
            supaInsertNotif(ev.organizerId, "like", id, "a aimé ton événement");
          }
        }
        return;
      }
      if (typeof _compteAuthReel !== "function" || !_compteAuthReel()) return;   // visiteur : rien en base, copie locale
      var c = window._eventLikes[id] || cur;
      if (c.liked !== voulu) return;   // un autre geste est passé depuis : il décide
      if (voulu) {
        state.user.likedEvents = (state.user.likedEvents || []).filter(function(x){ return x !== id; });
        c.likes = Math.max(0, (c.likes || 1) - 1); c.liked = false;
      } else {
        if ((state.user.likedEvents || []).indexOf(id) === -1) state.user.likedEvents.push(id);
        c.likes = (c.likes || 0) + 1; c.liked = true;
      }
      window._eventLikes[id] = c;
      if (typeof saveState === "function") saveState();
      _peindreLikeEvenement(id, c, el);
      toast("« J'aime » non enregistré — réessaie");
    });
  }
}

// Patch TOUS les exemplaires du bouton : le même événement est affiché à la fois
// dans la liste et dans sa fiche (et la fiche se superpose à la liste) — ne
// repeindre que `el` laissait l'autre copie sur l'ancien compteur.
function _peindreLikeEvenement(id, cur, el) {
  var _els = document.querySelectorAll('[data-evlike="' + CSS.escape(String(id)) + '"]');
  if (!_els.length && el) _els = [el];
  [].forEach.call(_els, function (n) {
    peindreLikePost(n, !!cur.liked, cur.likes || 0);
  });
}

// 😊 Réagir à un événement : ouvre le MÊME sélecteur emoji + GIF que les posts
// (grille complète, prévisualisation, bouton ✓ valider avant d'envoyer).
function reactEventPicker(id, event) {
  if (typeof showEmojiPickerForEvent === "function") return showEmojiPickerForEvent(id, event);
  return false;
}

// Injecte des commentaires + réactions de DÉMO (déterministes) sur les événements
// seed (non-Supabase), pour visualiser la fonctionnalité tant que personne n'utilise
// encore l'app. Ne touche jamais aux vrais événements ni aux caches déjà remplis.
var _DEMO_EV_USERS = ["u_lea", "u_karim", "u_nina", "u_sofia", "u_amira", "u_theo"];
var _DEMO_EV_COMMENTS = [
  "Trop hâte d'y être 🙌", "Quelqu'un vient depuis le centre ?", "On peut amener des amis ?",
  "Première fois pour moi, j'ai hâte !", "C'est validé, je serai là 😄", "Ça a l'air génial, merci pour l'orga !",
  "Je ramène de quoi grignoter 🍪", "Hâte de rencontrer la communauté !"
];
var _DEMO_EV_EMOJIS = ["🔥", "😍", "👏", "🎉", "💯", "😮"];
// Les 36 activités livrées par le seed portent un identifiant court (« e1 »…) ;
// tout le reste (uuid serveur, `evt_…` de création) est réel. Même règle que
// `PassioFirstRun.evenementDemo`, qui n'est pas toujours chargée.
function _estActiviteExemple(e) {
  return /^e\d+$/.test(String((e && e.id) || ""));
}
function _seedDemoEventInteractions(events) {
  window._eventCommentsCache = window._eventCommentsCache || {};
  window._eventLikes = window._eventLikes || {};
  window._eventCommentCounts = window._eventCommentCounts || {};
  window._eventReactDetail = window._eventReactDetail || {};
  (events || []).forEach(function(e){
    // ⚠️ SEULES LES ACTIVITÉS D'EXEMPLE (2026-11-27, sujet 201). Une activité tout
    // juste créée n'a pas encore `fromSupabase` (copie de création, relue plus
    // tard) : elle recevait de faux j'aime, de fausses réactions signées de
    // personnages de démonstration et de faux commentaires, sur une vraie activité.
    if (!e || e.fromSupabase || !_estActiviteExemple(e)) return; // vrais événements : on garde les données réelles
    var h = 0; for (var i = 0; i < e.id.length; i++) { h = (h * 31 + e.id.charCodeAt(i)) >>> 0; }
    // Commentaires démo
    if (window._eventCommentsCache[e.id] === undefined) {
      var nC = h % 4; // 0..3
      var arr = [];
      for (var c = 0; c < nC; c++) {
        var uId = _DEMO_EV_USERS[(h + c * 7) % _DEMO_EV_USERS.length];
        arr.push({ id: "ecdemo_" + e.id + "_" + c, authorId: uId,
          author: ((typeof userById === "function" && userById(uId)) || {}).name || "Passionné",
          text: _DEMO_EV_COMMENTS[(h + c * 5) % _DEMO_EV_COMMENTS.length],
          at: Date.now() - (c + 1) * 3600000, _demo: true });
      }
      window._eventCommentsCache[e.id] = arr;
      if (window._eventCommentCounts[e.id] == null) window._eventCommentCounts[e.id] = arr.length;
    }
    // Réactions démo (+ détail par utilisateur pour la pastille)
    if (window._eventLikes[e.id] === undefined) {
      var counts = {}, detail = [];
      var nE = (h % 3) + 1; // 1..3 types d'emoji
      for (var k = 0; k < nE; k++) {
        var em = _DEMO_EV_EMOJIS[(h + k * 3) % _DEMO_EV_EMOJIS.length];
        if (counts[em]) continue;
        var cnt = 1 + ((h + k) % 4);
        counts[em] = cnt;
        for (var n = 0; n < cnt; n++) detail.push({ userId: _DEMO_EV_USERS[(h + k * 3 + n) % _DEMO_EV_USERS.length], emoji: em });
      }
      // Ma propre interaction est REJOUÉE par-dessus l'agrégat de démo : elle vit
      // dans state.user (persistée), alors que ces compteurs sont régénérés à
      // chaque chargement depuis le hash de l'id. Sans ça, mon ❤️ et ma réaction
      // emoji sur un événement de démo disparaissaient au rechargement.
      var _iLiked = (state.user.likedEvents || []).includes(e.id);
      var _myReact = (state.user.eventReactions || {})[e.id];
      var _gifs = [];
      if (_myReact) {
        if (/^https?:\/\//.test(_myReact)) _gifs.push(_myReact);
        else { counts[_myReact] = (counts[_myReact] || 0) + 1; detail.push({ userId: MY_UID || "me", emoji: _myReact }); }
      }
      window._eventLikes[e.id] = { likes: (h % 9) + (_iLiked ? 1 : 0), liked: _iLiked, emojiCounts: counts, gifs: _gifs };
      window._eventReactDetail[e.id] = detail;
    }
  });
}

// ════════════════════════════════════════════════════════════════════════
// RÉACTIONS D'ÉVÉNEMENT — pastille unique cliquable (comme demandé) + détail
// ════════════════════════════════════════════════════════════════════════

// HTML de la pastille de réactions d'un événement : un SEUL bouton « 😍🔥❤️ N »
// (emojis distincts + total), cliquable pour voir le détail. Vide si 0 réaction.
function _evReactChipHtml(eventId) {
  var d = (window._eventLikes && window._eventLikes[eventId]) || {};
  var counts = d.emojiCounts || {};
  var keys = Object.keys(counts);
  // Le compteur ne compte QUE les emojis (les GIF sont des commentaires, pas des
  // réactions — même règle que les posts/commentaires).
  var total = keys.reduce(function(s, k){ return s + counts[k]; }, 0);
  if (!total) return "";
  // UN SEUL emoji (le plus fréquent) + le total — clic pour voir qui a réagi.
  var top = keys.slice().sort(function(a, b){ return counts[b] - counts[a]; })[0] || "😊";
  return '<button class="ev-react-chip" data-evchip="' + escapeHtml(eventId) + '" onclick="event.stopPropagation();return openEventReactions(\'' + escapeJsArg(eventId) + '\', event);">'
    + escapeHtml(top) + ' <b>' + total + '</b></button>';
}
// Repeint la pastille (dans son conteneur data-evchipholder) après une réaction.
function _patchEventReactChip(eventId) {
  // querySelectorAll : la pastille existe sur la carte ET sur la fiche.
  var _html = _evReactChipHtml(eventId);
  document.querySelectorAll('[data-evchipholder="' + eventId + '"]').forEach(function (h) { h.innerHTML = _html; });
}
// Applique une ou plusieurs réactions emoji (tableau) à un événement (optimiste +
// sync event_reactions), puis repeint la pastille.
function applyEventEmojiReaction(eventId, emojiArr) {
  if (!emojiArr || !emojiArr.length) return;
  // Le panneau envoie une réaction à la fois (dernier tap fait foi).
  var e = emojiArr[emojiArr.length - 1];
  if (!e) return;
  if (e === "❤️") { // le cœur = un like (cohérent avec le bouton ❤️)
    var lk = document.querySelector('[data-evlike="' + eventId + '"]');
    toggleEventLike(eventId, lk); // toggle strict (le like gère déjà 1/personne)
    return;
  }
  _setEventReaction(eventId, e); // une seule réaction (emoji/gif) par personne
}
// Un GIF sur un événement = un COMMENTAIRE (image inline), pas une réaction du
// compteur (comme partout ailleurs). Délègue au poste de commentaire générique.
function applyEventGifReaction(eventId, gifUrl) {
  if (!gifUrl) return;
  if (typeof _postGifComment === "function") return _postGifComment(eventId, gifUrl);
}
// Cœur commun « une seule réaction par personne » pour un événement : remplace ma
// réaction précédente (emoji OU gif) ; re-tap de la même = toggle off. L'aperçu
// agrégé window._eventLikes est ajusté en optimiste, l'état perso mémorisé dans
// state.user.eventReactions (survit au reload) et Supabase resynchronisé (delete
// de l'ancienne + insert de la nouvelle) pour rester cohérent cross-compte.
// ⚠️ LA PORTE ET LE VERDICT (2026-11-27, sujet 148). Le correctif PARC-01 du cœur
// (porte invité, état rétabli sur refus) n'avait pas été étendu aux emojis : un
// visiteur « réagissait » en local, et une réaction REFUSÉE par la base (activité
// privée fermée, blocage, débit, coupure) restait peinte et mémorisée, avec le
// toast « Réaction envoyée » émis d'office par le panneau. Le retrait de
// l'ancienne part AVANT la pose de la nouvelle (jamais en parallèle : l'ordre compte).
function _setEventReaction(eventId, val) {
  if (window.requireAuthentication && !requireAuthentication("aimer")) return;
  if (_interactionExempleRefusee(eventId)) return;
  window._eventLikes = window._eventLikes || {};
  var d = window._eventLikes[eventId] || { likes: 0, liked: false, emojiCounts: {}, gifs: [] };
  d.emojiCounts = d.emojiCounts || {}; d.gifs = d.gifs || [];
  state.user.eventReactions = state.user.eventReactions || {};
  var prev = state.user.eventReactions[eventId];
  var isGif = function (x) { return /^https?:\/\//.test(x); };
  var retirer = function (x) {
    if (isGif(x)) d.gifs = d.gifs.filter(function (g) { return g !== x; });
    else { d.emojiCounts[x] = Math.max(0, (d.emojiCounts[x] || 1) - 1); if (!d.emojiCounts[x]) delete d.emojiCounts[x]; }
  };
  var poser = function (x) { if (isGif(x)) d.gifs.push(x); else d.emojiCounts[x] = (d.emojiCounts[x] || 0) + 1; };
  var peindre = function () {
    window._eventLikes[eventId] = d;
    if (typeof saveState === "function") saveState();
    _patchEventReactChip(eventId);
  };
  var refusCompte = function () { return typeof _compteAuthReel === "function" && _compteAuthReel(); };
  // Retirer ma réaction précédente de l'agrégat + du serveur.
  var retrait = null;
  if (prev) {
    retirer(prev);
    if (typeof supaRemoveEventReaction === "function") retrait = supaRemoveEventReaction(eventId, prev);
  }
  if (prev === val) { // re-tap de la même réaction → toggle off
    delete state.user.eventReactions[eventId];
    peindre();
    Promise.resolve(retrait).then(function (ok) {
      if (ok || !window._supaReal || !refusCompte()) return;
      if (state.user.eventReactions[eventId]) return;   // un autre geste est passé depuis : il décide
      state.user.eventReactions[eventId] = prev; poser(prev); peindre();
      toast("Réaction non retirée — réessaie");
    });
    return;
  }
  // Poser la nouvelle réaction.
  poser(val);
  state.user.eventReactions[eventId] = val;
  peindre();
  var ecriture = Promise.resolve(retrait).then(function (retraitOk) {
    var pose = (typeof supaAddEventReaction === "function") ? supaAddEventReaction(eventId, val) : false;
    return Promise.resolve(pose).then(function (ok) {
      if (ok) { toast("Réaction envoyée " + val); return true; }
      if (!window._supaReal || !refusCompte()) { toast("Réaction envoyée " + val); return false; }   // local : la copie locale fait foi
      if (state.user.eventReactions[eventId] !== val) return false;   // un autre geste est passé depuis
      retirer(val);
      // L'ancienne n'a pas pu partir non plus : elle est toujours en base, on la remontre.
      if (prev && retrait && retraitOk === false) { state.user.eventReactions[eventId] = prev; poser(prev); }
      else delete state.user.eventReactions[eventId];
      peindre();
      toast("Réaction non enregistrée — réessaie");
      return false;
    });
  });
  _notifyEventOrganizerReaction(eventId, ecriture);
}
// ⚠️ UNE ACTIVITÉ D'EXEMPLE N'EXISTE PAS EN BASE (2026-11-27, sujet 199) : pour un
// compte connecté, le j'aime, la réaction et le commentaire partaient vers
// `event_reactions` / `event_comments` avec `event_id = 'e3'` — refusés par la clé
// étrangère, puis « non enregistré — réessaie » (réessayer échouait toujours) ou,
// pour la réaction, une pastille fantôme sans un mot. Même règle que la
// participation (`PassioFirstRun.participationPossible`) : on le dit, rien ne part.
// Hors compte réel (mode local, visiteur), la copie locale reste le comportement.
function _interactionExempleRefusee(eventId) {
  // `_supaReal` dit seulement que le SDK est chargé (visiteur compris) : il faut un
  // COMPTE réel (uuid), seul cas où l'écriture part vraiment et se fait refuser.
  if (!window._supaReal || typeof _compteAuthReel !== "function" || !_compteAuthReel()) return false;
  if (!_estActiviteExemple({ id: eventId })) return false;
  try { toast("Cette activité est un exemple : les j'aime, réactions et commentaires n'y sont pas enregistrés."); } catch (e) {}
  return true;
}
// Au verdict de l'insertion de la réaction (SRV-02 : la base exige la réaction réelle).
function _notifyEventOrganizerReaction(eventId, ecriture) {
  try {
    var ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(eventId))
      || (typeof allEvents === "function" ? allEvents().find(function(x){ return x.id === eventId; }) : null);
    if (ev && ev.organizerId && ev.organizerId !== MY_UID && ev.fromSupabase && typeof notifierApresEcriture === "function") {
      notifierApresEcriture(ecriture, ev.organizerId, "like", eventId, "a réagi à ton événement");
    }
  } catch(e) {}
}
// Panneau de détail des réactions (qui a réagi avec quoi). Chargé à la demande.
function openEventReactions(eventId, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  var old = document.getElementById("ev-react-detail");
  if (old) { old.remove(); return false; }
  var panel = document.createElement("div");
  panel.id = "ev-react-detail";
  panel.style.cssText = "position:fixed;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;padding:10px 12px;z-index:100002;box-shadow:0 8px 28px rgba(0,0,0,0.28);width:230px;max-height:280px;overflow-y:auto;";
  panel.innerHTML = '<div style="font-size:12px;font-weight:800;color:var(--text);margin-bottom:8px;">Réactions</div><div id="evReactDetailBody" style="font-size:12px;color:var(--text-dim);">Chargement…</div>';
  var btn = event && (event.currentTarget || event.target);
  if (btn && btn.getBoundingClientRect) {
    var r = btn.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 240)) + "px";
    panel.style.bottom = Math.max(8, window.innerHeight - r.top + 8) + "px";
  } else { panel.style.left = "50%"; panel.style.bottom = "30%"; panel.style.transform = "translateX(-50%)"; }
  document.body.appendChild(panel);
  setTimeout(function(){
    var cl = function(e){ if (!panel.contains(e.target) && e.target !== btn) { panel.remove(); document.removeEventListener("click", cl); } };
    document.addEventListener("click", cl);
  }, 50);
  _fillEventReactionDetail(eventId);
  return false;
}
async function _fillEventReactionDetail(eventId) {
  var body = document.getElementById("evReactDetailBody");
  if (!body) return;
  // Événement DÉMO : détail déjà en mémoire → affichage immédiat (pas d'attente
  // d'une requête Supabase qui ne renverrait rien pour un événement seed).
  var rows = (window._eventReactDetail && window._eventReactDetail[eventId]) || null;
  if (!rows && typeof supaLoadEventReactionDetail === "function" && window._supaReal) {
    try { rows = await supaLoadEventReactionDetail(eventId); } catch(e) {}
    body = document.getElementById("evReactDetailBody"); if (!body) return;
  }
  if (rows && rows.length) {
    body.innerHTML = rows.map(function(r){
      var u = (typeof userById === "function" && userById(r.userId)) || { name: "Quelqu'un", profileEmoji: "👤", avatar: "#64748b" };
      var _av = { avatar: u.avatar || "#64748b", profileEmoji: u.profileEmoji || "👤", name: u.name, photoUrl: u.photoUrl || null };
      // escapeHtml : l'emoji vient de event_reactions (payload libre) → anti-XSS.
      var face = /^https?:\/\//.test(r.emoji)
        ? '<img loading="lazy" ' + passioMediaProteges.attributImage(r.emoji) + '="' + safeUrlAttr(r.emoji) + '" style="width:30px;height:30px;border-radius:6px;object-fit:cover;"/>'
        : '<span style="font-size:18px;">' + escapeHtml(r.emoji || "") + '</span>';
      return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0;">'
        + '<div class="avatar sm" style="background:' + avatarBg(_av) + ';flex-shrink:0;">' + avatarInner(_av) + '</div>'
        + '<span style="flex:1;font-size:12px;color:var(--text);">' + escapeHtml(u.name) + '</span>' + face + '</div>';
    }).join("");
    return;
  }
  // Fallback (hors-ligne ou pas de détail) : décompte agrégé par emoji.
  var d = (window._eventLikes && window._eventLikes[eventId]) || {};
  var counts = d.emojiCounts || {};
  var keys = Object.keys(counts);
  if (!keys.length && !(d.gifs || []).length) { body.innerHTML = "Aucune réaction pour l'instant."; return; }
  body.innerHTML = keys.map(function(k){ return '<div style="padding:3px 0;font-size:14px;">' + escapeHtml(k) + ' × ' + counts[k] + '</div>'; }).join("")
    + (d.gifs || []).map(function(g){ return '<img loading="lazy" ' + passioMediaProteges.attributImage(g) + '="' + safeUrlAttr(g) + '" style="width:60px;height:60px;border-radius:6px;object-fit:cover;margin:4px 4px 0 0;"/>'; }).join("");
}

// ════════════════════════════════════════════════════════════════════════
// COMMENTAIRES INLINE sur les cartes d'événement (aperçu visible + masquer)
// ════════════════════════════════════════════════════════════════════════

// Aperçu inline des commentaires d'un événement (2 derniers par défaut, comme un
// post du fil), avec bascule Afficher/Masquer. Données dans _eventCommentsCache.
function _evCommentsInlineHtml(eventId) {
  var arr = (window._eventCommentsCache && window._eventCommentsCache[eventId]) || [];
  if (!arr.length) return "";
  window._evCommentsHidden = window._evCommentsHidden || {};
  if (window._evCommentsHidden[eventId]) {
    return '<span class="ev-cmt-toggle" onclick="event.stopPropagation();return toggleEventComments(\'' + escapeJsArg(eventId) + '\');">Afficher les ' + arr.length + ' commentaire' + (arr.length > 1 ? "s" : "") + '</span>';
  }
  var sorted = arr.slice().sort(function(a, b){ return (b.at || b.createdAt || 0) - (a.at || a.createdAt || 0); });
  window._evCommentsExpanded = window._evCommentsExpanded || {};
  var expanded = window._evCommentsExpanded[eventId];
  var show = expanded ? sorted.slice(0, 30) : sorted.slice(0, 2);
  var items = show.map(function(c){
    var u = (typeof userById === "function" && userById(c.authorId)) || {};
    var nm = c.author || c.authorName || u.name || "?";
    return '<div class="ev-cmt-preview"><b>' + escapeHtml(nm) + '</b> ' + _texteApercuCommentaire(c.text) + '</div>';
  }).join("");
  var links = "";
  if (arr.length > 2) {
    links += '<span class="ev-cmt-toggle" onclick="event.stopPropagation();return toggleEventCommentsExpand(\'' + escapeJsArg(eventId) + '\');">'
      + (expanded ? "▲ Réduire" : ("▼ Voir les " + arr.length + " commentaires")) + '</span>';
  }
  links += '<span class="ev-cmt-toggle" style="margin-left:10px;" onclick="event.stopPropagation();return toggleEventComments(\'' + escapeJsArg(eventId) + '\');">Masquer</span>';
  return items + '<div style="margin-top:2px;">' + links + '</div>';
}
function _patchEventCommentsInline(eventId) {
  var holder = document.querySelector('[data-evcomments="' + eventId + '"]');
  if (holder) holder.innerHTML = _evCommentsInlineHtml(eventId);
}
function toggleEventComments(eventId) {
  window._evCommentsHidden = window._evCommentsHidden || {};
  window._evCommentsHidden[eventId] = !window._evCommentsHidden[eventId];
  _patchEventCommentsInline(eventId);
  return false;
}
function toggleEventCommentsExpand(eventId) {
  window._evCommentsExpanded = window._evCommentsExpanded || {};
  window._evCommentsExpanded[eventId] = !window._evCommentsExpanded[eventId];
  _patchEventCommentsInline(eventId);
  return false;
}
// Charge en 1 requête les commentaires des événements visibles puis peint l'aperçu.
async function _loadEventCommentsPreviews(ids) {
  if (!ids || !ids.length) return;
  if (typeof supaLoadEventCommentsBatch !== "function" || !window._supaReal) return;
  try {
    var map = await supaLoadEventCommentsBatch(ids);
    if (!map) return;
    Object.keys(map).forEach(function(id){
      _setEventComments(id, map[id]);
      _patchEventCommentsInline(id);
    });
  } catch(e) {}
}

// Valeur de la pastille « 💬 N » d'une carte événement : si le fil de commentaires
// est déjà en cache (hydraté avec réponses), on compte commentaires + réponses via
// commentThreadCount ; sinon on retombe sur le décompte serveur des commentaires
// de premier niveau. Cohérent avec le fil et le CDV.
function _eventCmtBadge(eventId) {
  var arr = window._eventCommentsCache && window._eventCommentsCache[eventId];
  if (arr && arr.length) return commentThreadCount(arr);
  return (window._eventCommentCounts && window._eventCommentCounts[eventId]) || 0;
}

// Charge en une requête le nombre de commentaires des événements visibles puis
// met à jour les pastilles 💬 en place (cache window._eventCommentCounts).
async function _loadEventCommentCounts(ids) {
  window._eventCommentCounts = window._eventCommentCounts || {};
  if (!ids || !ids.length) return;
  if (typeof supaLoadEventCommentCounts !== "function" || !window._supaReal) return;
  try {
    var counts = await supaLoadEventCommentCounts(ids);
    if (!counts) return;
    Object.keys(counts).forEach(function(id){ window._eventCommentCounts[id] = counts[id]; });
    if (typeof _persistEventComments === "function") _persistEventComments();
    ids.forEach(function(id){
      var el = document.querySelector('[data-evc="' + CSS.escape(String(id)) + '"]');
      if (el) peindreCommentairesPost(el, _eventCmtBadge(id));
    });
  } catch (e) {}
}

// Bascule rapide depuis une carte : rien → je viens (ou liste d'attente si
// complet) ; déjà positionné → retrait. Le choix fin des 3 états se fait via
// setEventRsvp (fiche détail + feuille de choix).
function toggleJoinEvent(id) {
  const cur = myRsvp(id);
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  try { window.tel && tel.action(cur ? "event_leave" : "event_join", { eventId: id }); } catch (e) {}
  // LOT E : plus de `flowStart` ici — son cid était jeté (jamais de step ni de
  // end) et la fiche détail appelait setEventRsvp sans flow. Le flow s'ouvre
  // dans setEventRsvp, seule porte commune, après ses gardes.
  if (cur) { setEventRsvp(id, null); return; }
  setEventRsvp(id, _eventIsFull(ev) ? "waitlist" : "going");
}

// ══════════════════════════════════════════════════════════════════════════
// UNE FILE PAR ACTIVITÉ : DEUX RÉPONSES SUR LA MÊME ACTIVITÉ NE PARTENT JAMAIS
// EN PARALLÈLE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// Reproduit sur le faux serveur multi-comptes (latence de 120 ms par trajet) :
// « Je participe » puis « Retirer ma réponse » avant le verdict du premier
// geste. S'inscrire, c'est un UPDATE (0 ligne) PUIS un INSERT ; le DELETE du
// retrait arrivait ENTRE les deux — 0 ligne, donc « réussi » — et l'INSERT se
// posait après lui. L'écran disait « Désinscrit », la base gardait « je viens » :
// une place prise par quelqu'un qui croit l'avoir rendue (et, dans l'autre
// ordre, quelqu'un qui se croit inscrit sans l'être). Même famille que la
// réaction qui s'effaçait elle-même (`_syncReactionEmoji`, une file par cible).
// Portes concernées : la fiche (participer puis retirer), la feuille de choix
// (deux réponses de suite), la carte d'invitation d'une conversation.
// ⚠️ Rien en vol → le chemin d'avant, À L'IDENTIQUE : le geste s'exécute tout de
// suite (l'affichage optimiste n'attend rien). Un geste en vol → le suivant
// attend son VERDICT, puis relit l'état réglé (« inchangé » se juge alors sur
// ce que la base a répondu, pas sur un optimiste qui peut encore être annulé).
// ⚠️ La file ne se rompt jamais : un geste qui lève laisse passer le suivant.
const _fileRsvp = new Map();
const _rsvpRegleA = {};   // id d'activité → heure du dernier verdict (voir `_rsvpLocalFaitFoi`)
const _rsvpPosees = new Set();   // activités dont une réponse a passé les gardes pendant ce passage de la file
function setEventRsvp(id, rsvp) {
  const enVol = _fileRsvp.get(id);
  const lancer = function () { return _setEventRsvpUn(id, rsvp); };
  const geste = enVol ? enVol.then(lancer) : lancer();
  const regle = Promise.resolve(geste).catch(function () {}).then(function () {
    // Un geste arrêté par une garde (invité, exemple, « inchangé ») n'a rien écrit :
    // il ne date rien, la prochaine lecture du serveur garde la main sur cette activité.
    if (_rsvpPosees.delete(id)) _rsvpRegleA[id] = Date.now();
    if (_fileRsvp.get(id) === regle) _fileRsvp.delete(id);
  });
  _fileRsvp.set(id, regle);
  return geste;
}

// ⚠️ UNE LECTURE PARTIE AVANT MON GESTE NE L'EFFACE PAS (2026-11-27). Mesuré sur
// le faux serveur multi-comptes : « Je participe » touché pendant que la lecture
// de mes réponses du démarrage (`supaLoadMyRsvps`) était en vol — la réponse,
// antérieure à l'écriture, REMPLAÇAIT l'état local (`_fusionnerRsvpServeur`,
// app-08, « la base fait foi ») : l'écran repassait à « pas inscrit » alors que
// la base venait d'écrire « je viens » ; et, dans l'autre sens, une
// désinscription revenait « inscrite ». C'est le chemin d'un lien d'invitation :
// l'app s'ouvre sur la fiche, on répond dans les premières secondes.
// Face à une lecture partie à `debut`, l'état LOCAL d'une activité fait foi quand
// une réponse y est en vol, ou s'y est réglée après ce départ (la lecture ne peut
// pas la connaître). Sans heure de départ, seule la réponse en vol compte.
// Même règle que `_suiviLocalFaitFoi` (app-08), posée le même jour pour « Suivre ».
function _rsvpLocalFaitFoi(id, debut) {
  return _fileRsvp.has(id) || (Number(debut) > 0 && Number(_rsvpRegleA[id]) >= Number(debut));
}

// Cœur du système de participation. `rsvp` : "going" | "maybe" | "declined" |
// "waitlist" | null (= retrait complet). Appelé par `setEventRsvp`, seule porte.
async function _setEventRsvpUn(id, rsvp) {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("rejoindre")) return;
  // Admission 18+ : APRÈS le gate d'authentification, jamais avant — on ne
  // demande pas son âge à quelqu'un qui n'a pas encore de compte. Le RETRAIT
  // (`rsvp` nul ou « declined ») n'est JAMAIS gardé : un compte que la règle
  // rattrape doit toujours pouvoir sortir. Voir docs/ADMISSION_18_PLUS.md.
  if (rsvp && rsvp !== "declined" && !(await requireAdmission("rejoindre", function () { return setEventRsvp(id, rsvp); }))) return;
  // Muter l'objet canonique (state), pas une copie de allEvents() — sinon le
  // compteur d'inscrits et les avatars ne se mettaient jamais à jour localement.
  const sortie = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  const ev = _sortiePourParticipation(sortie);
  if (!ev) return;
  // Première visite : « une activité fictive ne doit jamais sembler être une
  // véritable rencontre disponible ». Le contenu de démonstration refuse la
  // participation AVANT toute écriture, avec sa propre explication — le gate
  // d'authentification ci-dessus ne suffirait pas, il laisserait croire qu'un
  // compte donnerait accès à cette rencontre-là.
  try {
    if (window.PassioFirstRun && !PassioFirstRun.participationPossible(ev)) return;
  } catch (e) {}
  if (_eventIsCancelled(sortie) && rsvp) { toast("Cette activité a été annulée", "warning"); return; }
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const prev = myRsvp(id);
  if (prev === rsvp) return;

  // Complet : on ne peut pas passer « je viens » de force, on entre en file.
  // LOT-48 (audit UX/UI du 2026-11-10, IRL-C64) : un seul message par geste —
  // « C'est complet… » était suivi de « Liste d'attente » pour le même tap.
  let _gesteDejaDit = false;
  if (rsvp === "going" && _eventIsFull(sortie) && prev !== "going") {
    rsvp = "waitlist";
    toast("C'est complet — tu es sur liste d'attente");
    _gesteDejaDit = true;
  }

  // LOT E (2026-09-18) : le flow s'ouvre ICI — seule porte commune à la carte,
  // à la fiche détail et à la feuille de choix — APRÈS les gardes invité, démo,
  // annulé et « inchangé » (un flow ouvert avant un `return` fabriquerait un
  // « clic mort »), et SEULEMENT si une écriture serveur va être tentée : en
  // mode local il n'y a rien à confirmer. Réglé par `settle` au verdict de
  // l'écriture (plus bas) ou dans `annuler` (refus).
  let _rsvpCid = null;
  const suiviRefus = window._supaReal ? _suspendreLectureRefus(id, meId) : null;
  try {
    if (window._supaReal && window.tel && tel.flowStart) _rsvpCid = tel.flowStart(rsvp ? "event_join" : "event_leave", { eventId: id, rsvp: rsvp || "none" });
  } catch (e) {}
  const _rsvpRegle = (ok, motif) => {
    if (suiviRefus) suiviRefus();
    try {
      if (!_rsvpCid || !window.tel || !tel.settle) return;
      tel.settle(_rsvpCid, "saved", ok, ok ? null : { message: motif, code: motif });
      _rsvpCid = null;
    } catch (e) {}
  };
  // ⚠️ INSTANTANÉ AVANT L'OPTIMISTE (ROB-02, 2026-09-14) : l'inscription était
  // annoncée (toast, notification, conversation rejointe) AVANT le verdict du
  // serveur, et un refus ne défaisait rien — la personne se croyait inscrite,
  // l'événement ne la comptait pas. Un échec ANNULE désormais l'affichage.
  const avant = { attendees: (ev.attendees || []).slice(), maybes: (ev.maybes || []).slice(), waitlist: (ev.waitlist || []).slice(),
    counts: ev.counts ? Object.assign({}, ev.counts) : null };
  const annuler = (message) => {
    ev.attendees = avant.attendees; ev.maybes = avant.maybes; ev.waitlist = avant.waitlist;
    if (avant.counts) ev.counts = avant.counts;
    _setMyRsvpLocal(id, prev);
    saveState();
    _patchEventCardJoin(id);
    _refreshEventDetailIfOpen(id);
    toast(message, "warning");
    try { if (typeof diagLog === "function") diagLog("rsvp KO " + id + " " + String(rsvp)); } catch (e) {}
    // Le refus serveur, avec son motif fermé (complete/annulee/passee) ou
    // « refus » — jamais le message affiché.
    // Un refus sans motif fermé, pour un compte qui s'est DÉCLARÉ mineur, est la
    // règle IRL (`irl_adult_only`) : « majorite », jamais une panne du parcours.
    const _mineur = (() => { try { return typeof irlProposerEstMineur === "function" && irlProposerEstMineur() === true; } catch (e) { return false; } })();
    // Une redemande bornée par la base (n° 212) est un refus LÉGITIME du limiteur :
    // le code fermé commun « limite », jamais une panne du parcours.
    const _motifRc = window._irlRefusMotif && /^redemande_/.test(window._irlRefusMotif) ? "limite" : window._irlRefusMotif;
    _rsvpRegle(false, (rsvp && _motifRc) || (rsvp && _mineur ? "majorite" : "refus"));
  };
  const strip = (arr) => (arr || []).filter(x => x !== meId && x !== "me");
  _rsvpPosees.add(id);   // à partir d'ici l'état local a changé : voir `_rsvpLocalFaitFoi`
  ev.attendees = strip(ev.attendees);
  ev.maybes = strip(ev.maybes);
  ev.waitlist = strip(ev.waitlist);
  if (rsvp === "going") ev.attendees.push(meId);
  else if (rsvp === "maybe") ev.maybes.push(meId);
  else if (rsvp === "waitlist") ev.waitlist.push(meId);
  // Le compteur serveur mémorisé suit le geste (C-04) : −1 sur l'état quitté, +1 sur l'état pris.
  // `confirmes` ne bouge qu'au départ d'une participation DÉJÀ confirmée (une
  // inscription neuve est une demande : elle ne confirme rien). `myRsvp` lit
  // encore l'état d'avant le geste ici.
  if (prev === "going" && rsvp !== "going" && _etatParticipationAffiche(ev) === "confirmee") _ajusterCompteInscrits(ev, "confirmes", -1);
  // L'organisation qui se dit « je viens » est confirmée d'office (la base la
  // compte dans `confirmes` sans accord) : +1 tout de suite, comme `going`.
  if (rsvp === "going" && prev !== "going" && ev.fromSupabase && typeof _canManageEvent === "function" && _canManageEvent(ev)) _ajusterCompteInscrits(ev, "confirmes", +1);
  if (prev === "going" || prev === "maybe" || prev === "waitlist") _ajusterCompteInscrits(ev, prev, -1);
  if (rsvp === "going" || rsvp === "maybe" || rsvp === "waitlist") _ajusterCompteInscrits(ev, rsvp, +1);

  _setMyRsvpLocal(id, rsvp);
  saveState();
  _patchEventCardJoin(id);
  _refreshEventDetailIfOpen(id);

  if (!rsvp) {
    // Le serveur d'abord : « Désinscrit » ne se dit que si la place est rendue.
    if (window._supaReal) {
      const parti = await supaLeaveEvent(id);
      if (!parti) { annuler("⚠️ Désinscription non enregistrée — réessaie"); return; }
      _rsvpRegle(true);
      _majAdresseActivite(ev);
      if (prev === "going") signalerChangementSortie();
    }
    toast("Désinscrit");
    // Une place se libère → on promeut le premier de la file (et on le prévient).
    // ⚠️ SOUS LE SERVEUR, ON LE DEMANDE À CHAQUE RETRAIT D'UNE ACTIVITÉ À PLACES
    // (2026-11-27). Mesuré sur le staging à dix comptes réels : Chloé, promue de
    // la file par la base, garde « liste d'attente » à l'écran (sa réponse locale
    // n'avait pas suivi) ; elle se retire — la base efface une ligne « je viens »,
    // mais `prev` valait « waitlist » ici, donc personne n'était promu : une
    // place libre, Tom toujours en file. La base seule sait si une place vient de
    // se libérer (`promouvoir_attente` compte les venants sous verrou, et ne
    // promeut que s'il en reste une) : la question lui est posée, la réponse est
    // « rien à faire » dans tous les autres cas. Hors serveur (activité locale),
    // la règle d'avant tient : seul un « je viens » rend une place.
    if (prev === "going" || (prev === "waitlist" && _promotionADemander(ev))) _promoteNextWaitlisted(ev);
    _leaveEventConversation(ev);
    return;
  }

  // Point d'AUTORITÉ de la participation : c'est le verdict de cette écriture
  // (supaSetEventRsvp lit déjà son `{ error }`) qui alimente le funnel, pas le
  // clic ni l'affichage optimiste déjà appliqué plus haut. `null` = aucune
  // écriture tentée (mode local) → compté en échec `offline`, jamais en succès.
  let rsvpOk = null;
  if (window._supaReal) rsvpOk = await supaSetEventRsvp(id, rsvp);
  irlFunnelTrackJoin(id, rsvp, rsvpOk);
  // ⚠️ Un refus serveur ANNULE l'optimiste et s'arrête là : ni annonce, ni
  // notification à l'organisateur, ni conversation rejointe (ROB-02).
  if (window._supaReal && rsvpOk === false) {
    // Le serveur tient désormais la capacité, le statut et la date (IRL-05) :
    // quand il nomme sa raison, on la dit — et on nomme la sortie.
    const motif = window._irlRefusMotif || null;
    // ⚠️ L'ACTIVITÉ SE LIT-ELLE ENCORE ? (2026-11-27) « Introuvable » : la base l'a
    // dit. « Bloque », ou un refus de DROIT sans motif (42501) chez un compte qui
    // ne s'est pas déclaré mineur : elle a pu se fermer pour ce compte (retiré
    // d'une activité privée, blocage) — on la relit AVANT de parler, pour ne dire
    // qu'une chose par geste. Un mineur déclaré, lui, lit la règle de majorité.
    const _mineurDeclare = (() => { try { return typeof irlProposerEstMineur === "function" && irlProposerEstMineur() === true; } catch (e) { return false; } })();
    let fermee = motif === "introuvable";
    if (!fermee && (motif === "bloque" || (!motif && window._irlRefusCode === "42501" && !_mineurDeclare))) {
      fermee = (await _activiteEncoreLisible(ev)) === false;
      if (fermee && !motif) window._irlRefusMotif = "introuvable";   // le code fermé du contrat `event_join`
    }
    // n° 212 : la base a fermé la redemande — le pied le dit dès maintenant (la
    // relecture qui suit le verdict précisera « à partir de quand »).
    if ((motif === "redemande_trop_tot" || motif === "redemande_epuisee") && _vueRefusSortie && _vueRefusSortie.id === id) {
      _vueRefusSortie.redemande = { motif, possibleLe: (_vueRefusSortie.redemande && _vueRefusSortie.redemande.motif === motif && _vueRefusSortie.redemande.possibleLe) || null };
    }
    annuler(motif === "complete" ? "Activité complète : la dernière place vient d'être prise — tu peux rejoindre la liste d'attente"
      : motif === "redemande_trop_tot" ? "L'organisation a refusé ta demande il y a moins de 24 h : tu pourras redemander une fois, plus tard"
      : motif === "redemande_epuisee" ? "L'organisation a déjà refusé ta demande deux fois : tu ne peux plus demander à participer à cette activité"
      : motif === "annulee" ? "Cette activité a été annulée"
      : motif === "passee" ? "Cette activité est déjà passée"
      : fermee ? "Cette activité n'est plus disponible"
      : motif === "limite" ? "Tu as atteint la limite d'inscriptions pour aujourd'hui — réessaie demain"
      : motif === "bloque" ? "Tu ne peux pas t'inscrire à cette activité"
      : "⚠️ Inscription non enregistrée — réessaie");
    // LOT-19 (IRL-C54) : sur « complète », l'écran gardait le compteur périmé
    // (« 1 place restante ») et le bouton « Je participe », qu'un nouvel appui
    // faisait refuser de nouveau. La base a tranché : l'activité est COMPLÈTE.
    // On relit les compteurs, et au pire on pose le plein — le pied repasse à
    // « Rejoindre la liste d'attente ».
    if (motif === "complete") await _rafraichirApresComplet(ev);
    // Les AUTRES refus laissaient le même défaut (mesuré sur le faux serveur
    // multi-comptes : annulée, supprimée ou déplacée dans le passé PENDANT qu'on
    // regarde la fiche) : le message juste, puis « Je participe » toujours là,
    // et le même refus à chaque nouvel appui. L'écran rejoint la base.
    else await _convergerApresRefus(ev, fermee ? "fermee" : motif);
    return;
  }
  if (rsvpOk === true) { _rsvpRegle(true); _majAdresseActivite(ev); }
  if (rsvpOk === true && (prev === "going" || rsvp === "going")) signalerChangementSortie();
  // ⚠️ TOUTE SORTIE DE « je viens » LIBÈRE UNE PLACE, pas seulement le retrait
  // (revue du 2026-11-03). Seule la branche « retirer ma réponse » promouvait :
  // passer de « je viens » à « je ne viens pas » ou à « peut-être » rendait la
  // place EN BASE (un `going` de moins) sans que personne ne la reçoive — la
  // file attendait jusqu'au retrait suivant, qui pouvait ne jamais venir. Même
  // appel que le retrait, et seulement sur un verdict serveur POSITIF : tant que
  // la base n'a pas écrit le changement, la place n'est pas libre (et
  // `promouvoir_attente` le vérifierait de toute façon : elle compte les
  // venants sous verrou avant de promouvoir quiconque).
  if (rsvpOk === true && rsvp !== "going" && (prev === "going" || (prev === "waitlist" && _promotionADemander(ev)))) _promoteNextWaitlisted(ev);
  // Le rappel J-1 / H-2 part du serveur en push : encore faut-il que cet
  // appareil y soit abonné. On le propose ICI — inscription CONFIRMÉE — et
  // nulle part avant (rappels.js côté serveur, `proposerRappelsActivite` ci-dessous).
  if (rsvpOk === true && (rsvp === "going" || rsvp === "maybe")) {
    let _verdictRappels = null;
    try { _verdictRappels = proposerRappelsActivite(ev); } catch (e) { try { diagLog("rappels : proposition — " + (e && e.message)); } catch (_) {} }
    // Un seul bandeau à la fois : les rappels d'abord, l'invitation sinon.
    if (rsvp === "going" && prev !== "going" && _verdictRappels !== "proposer") {
      try { proposerInviterAmi(sortie || ev); } catch (e) { try { diagLog("inviter un ami : proposition — " + (e && e.message)); } catch (_) {} }
    }
  }

  if (rsvp === "going" && prev !== "going") {
    pushNotification(`Demande envoyée pour <b>${escapeHtml(ev.title)}</b> · accès privés après validation`, "🤝");
    // 2026-11-27 (ergonomie d) : la confirmation ne partait QUE dans la cloche —
    // rien à l'écran. Le retour se dit là où le geste a eu lieu, avec les mots
    // du pied (« Demande envoyée » / « Participation confirmée »).
    const _vu = _etatParticipationAffiche(sortie || ev);
    toast(_vu === "demande" ? "Demande envoyée — l'organisation va la valider" : "C'est noté : tu participes !", "success");
  } else if (!_gesteDejaDit) {
    toast(RSVP_LABELS[rsvp] ? RSVP_LABELS[rsvp].label : "Enregistré");
  }
  // La base écrit la demande de participation ; une insertion client ferait un
  // doublon. Le push seul réveille l'organisation après le verdict de l'écriture.
  // notify-call relit cette ligne serveur et ignore le texte fourni par le client.
  if (rsvpOk === true && rsvp === "going" && ev.fromSupabase && ev.organizerId && ev.organizerId !== meId && typeof _pousserPushNotif === "function") {
    _pousserPushNotif(ev.organizerId, "event_join", "");
  }
  // Les VENANTS rejoignent la discussion de groupe ; tout autre état la quitte.
  // ⚠️ « peut-être » n'y entre plus (C-04, troisième contre-revue du
  // 2026-11-03) : la liste des membres d'une discussion d'activité EST la liste
  // des venants, et un « peut-être » se pose même sur une activité complète. Le
  // serveur le refuse aussi (`can_join_event_conversation`, migration
  // participants_visibilite) ; le client ne le demande plus, et sort de la
  // discussion en quittant « je viens ».
  if (rsvp === "going") _joinEventConversation(ev, { signaler: true });
  else _leaveEventConversation(ev);
}

// Promotion automatique du premier de la liste d'attente quand une place se
// libère. Fait par le client qui QUITTE « je viens » — retrait, « je ne viens
// pas » ou « peut-être » (`setEventRsvp`) : c'est le seul moment où l'on sait,
// sans serveur, qu'une place vient de s'ouvrir.
// L'adresse et le contact suivent l'inscription : la base dit ce que ce compte peut voir maintenant.
async function _majAdresseActivite(ev) {
  if (!window._supaReal || !ev || !ev.fromSupabase || typeof supaLireAdresses !== "function") return;
  const { adresses, lu, parRpc } = await supaLireAdresses([ev.id]);
  if (!lu) return;
  const a = adresses[ev.id] || {};
  const avant = ev._accesPrive;
  ev.address = a.address || "";
  ev.contact = a.contact || "";
  ev._adresseInconnue = false;
  // La validation de ma demande se lit ici aussi (voir `_etatParticipationAffiche`).
  ev._accesPrive = parRpc ? Object.prototype.hasOwnProperty.call(adresses, ev.id) : undefined;
  saveState();
  if (avant !== ev._accesPrive) {
    try { if (window.PassioUIV4A2 && typeof PassioUIV4A2.refresh === "function") PassioUIV4A2.refresh(); } catch (e) {}
  }
  _refreshEventDetailIfOpen(ev.id);
}

// La base peut-elle répondre à « une place vient-elle de se libérer ? » — une
// activité du serveur, à places comptées, sous un compte réel. Voir le retrait
// dans `_setEventRsvpUn`.
function _promotionADemander(ev) {
  return !!(ev && ev.maxAttendees && ev.fromSupabase && window._supaReal && !window._promotionRpcAbsente
    && typeof _compteAuthReel === "function" && _compteAuthReel());
}

async function _promoteNextWaitlisted(ev) {
  if (!ev || !ev.maxAttendees) return;
  let next = (ev.waitlist || [])[0] || null;
  if (window._supaReal && ev.fromSupabase && typeof supaFirstWaitlisted === "function") {
    next = await supaFirstWaitlisted(ev.id) || next;
  }
  // ⚠️ SANS FILE LISIBLE, LA BASE CHOISIT QUAND MÊME (C-04, revue du
  // 2026-11-03). Depuis `migration_participants_visibilite_2026-11-03.sql`,
  // celui qui part ne voit plus la liste d'attente : `supaFirstWaitlisted` part
  // APRÈS son DELETE — il n'a plus de ligne, donc plus de lien — et rend `null`.
  // `if (!next) return` laissait alors la place vide alors que la RPC
  // `promouvoir_attente` choisit SEULE le premier arrivé quand `p_user_id` est
  // nul. Sur le chemin RPC on l'appelle donc toujours ; `next` n'y est qu'une
  // estimation, utile au seul chemin de transition (RPC absente, PGRST202), qui
  // garde sa garde : sans personne désignée, il n'a rien à écrire.
  const parRpc = !!(window._supaReal && ev.fromSupabase && !window._promotionRpcAbsente
    && typeof supaPromoteFromWaitlist === "function");
  if (!next && !parRpc) return;
  // ⚠️ LA PROMOTION N'EST ANNONCÉE QUE SI LE SERVEUR L'A ÉCRITE (IRL-04,
  // 2026-09-14). `supaPromoteFromWaitlist` rendait déjà son verdict (zéro ligne
  // = non appliquée), mais il n'était pas lu : la personne recevait « tu es
  // inscrit·e ! » alors que sa ligne était toujours en liste d'attente.
  let notifieeParServeur = false;
  if (window._supaReal && ev.fromSupabase && typeof supaPromoteFromWaitlist === "function") {
    // La base choisit (premier arrivé) et tranche la capacité : `next` n'est
    // qu'une estimation locale, c'est le compte RENDU qui est promu (B-02).
    const promu = await supaPromoteFromWaitlist(ev.id, next, { auto: true });
    if (!promu) {
      try { if (typeof diagLog === "function") diagLog("promotion KO " + ev.id); } catch (e) {}
      return; // l'état local n'a pas bougé : rien à annuler, rien à annoncer
    }
    // ⚠️ LA BASE NE NOMME PLUS LE PROMU À QUI N'ORGANISE PAS (R24,
    // `migration_promotion_discrete_vues_2026-11-03.sql`) : à celui qui libère
    // une place, elle dit que la place est donnée, pas à qui. `next` n'est
    // qu'une estimation (la file locale n'est pas dans l'ordre de la base, et
    // depuis C-04 elle est partielle) : la peindre comme promue serait annoncer
    // à l'écran une personne que la base n'a pas désignée. On relit l'activité
    // sous ses propres droits ; la notification est déjà écrite par la base.
    if (promu.anonyme) { await _appliquerPromotionAnonyme(ev); return; }
    if (promu.userId) next = promu.userId;   // la personne que la base a RÉELLEMENT promue
    notifieeParServeur = !!promu.notifieeParServeur;
    // Après deux allers-retours, l'objet canonique a pu être remplacé
    // (`fusionnerEvenementsServeur`) : on peint celui qui est à l'écran.
    ev = _sortiePourParticipation(_findCanonicalEvent(ev.id)) || ev;
  }
  if (!next) return;   // promotion écrite mais personne nommée : rien à peindre
  _appliquerPromotionLocale(ev, next);
  // La notification d'origine serveur est déjà écrite par la RPC : ne pas doubler.
  if (!notifieeParServeur && typeof supaInsertNotif === "function") {
    supaInsertNotif(next, "event_update", ev.id, "a libéré une place : tu es inscrit·e à « " + String(ev.title || "l'activité").slice(0, 60) + " » !"); /* TRA-C16 : la phrase a un sujet (le nom est préfixé) */
  }
}

// Une promotion ÉCRITE (par la base, ou en local hors serveur) passe la
// personne de la file aux venants : les listes ET le compteur serveur mémorisé
// (C-04). Sans l'ajustement, `_nbInscrits` — le plus grand de la liste et du
// compteur — gardait « Liste d'attente (1) » et un « +1 autre » fantôme après
// la promotion du seul inscrit en attente, jusqu'au prochain chargement. Puis
// on repeint ce qui le montre : la carte, et la fiche si elle est ouverte.
function _appliquerPromotionLocale(ev, uid, organisation = false) {
  if (!ev || !uid) return;
  // La fiche utilise la copie serveur lorsqu'une sortie créée sur cet appareil
  // existe aussi dans userEvents. Les deux doivent refléter la même écriture.
  const copies = organisation ? _copiesSortieOrganisation(ev.id) : [ev];
  for (const sortie of copies) {
    const enFile = (sortie.waitlist || []).includes(uid);
    const inscrit = (sortie.attendees || []).includes(uid);
    sortie.waitlist = (sortie.waitlist || []).filter(x => x !== uid);
    if (!inscrit) sortie.attendees = (sortie.attendees || []).concat([uid]);
    if (sortie.counts) sortie.counts = { ...sortie.counts };
    if (!organisation || enFile) _ajusterCompteInscrits(sortie, "waitlist", -1);
    if (!organisation || !inscrit) _ajusterCompteInscrits(sortie, "going", +1);
  }
  saveState();
  _patchEventCardJoin(ev.id);
  _refreshEventDetailIfOpen(ev.id);
}

// Une promotion confirmée par la base SANS NOM (R24) : la place est donnée, on
// ne sait pas à qui — et on ne le devine pas. On RELIT l'activité par le chemin
// de `supaLoadEvents` (`supaLireParticipants`, app-08) : les listes que la base
// accepte de montrer à ce compte, et le compteur public. Avant C-04 la liste
// est entière et fait foi ; après, elle est partielle et `counts` porte le
// nombre — les deux mondes sont justes sans désigner personne. Rien n'est
// annoncé : la notification de la personne promue est écrite par la base.
// ⚠️ Trois pièges, relevés en revue (2026-11-03) :
//   · la relecture prend deux allers-retours, et l'objet canonique a pu être
//     REMPLACÉ entre-temps (`fusionnerEvenementsServeur`, au retour au premier
//     plan) : on écrit dans celui qui est à l'écran, relu après l'attente ;
//   · un geste fait PENDANT la relecture (« peut-être » juste après « je ne
//     viens plus ») est absent d'une liste lue avant lui : MA ligne suit l'état
//     local (`_reposerMonEtatRsvp`), comme l'optimiste de `setEventRsvp` ;
//   · relecture en panne : `_nbInscrits` prend le plus grand de la liste et du
//     compteur, donc baisser le compteur ne retire pas un visage périmé de la
//     file. Les compteurs relus (ou, à défaut, ajustés au verdict) disent le
//     nombre ; une file qu'ils disent VIDE n'a plus de visage à montrer ; et la
//     relecture des listes est confiée à la reprise des lectures (app-02).
async function _appliquerPromotionAnonyme(ev) {
  if (!ev) return;
  const id = ev.id;
  const lu = await _lireActivitePromue(id);
  const cible = _sortiePourParticipation(_findCanonicalEvent(id)) || ev;
  // ⚠️ PAS DE DELTA SUR UN OBJET REMPLACÉ PENDANT L'ATTENTE (contre-revue du
  // 2026-11-03). Un chargement arrivé entre-temps a peut-être DÉJÀ compté la
  // promotion : −1 en file / +1 venant la compterait deux fois, et un
  // « complet » fictif enverrait le prochain « je viens » de cet appareil en
  // liste d'attente (`setEventRsvp` le décide localement) — une écriture serveur
  // fausse. Dans le doute, le nombre reste celui du chargement, et la reprise
  // relit. Un nombre trop bas, lui, est sans danger : la base tranche la capacité.
  const remplace = cible !== ev;
  if (lu && lu.comptesLus) cible.counts = lu.countsByEvent[id] || null;
  else if (!remplace) {
    _ajusterCompteInscrits(cible, "waitlist", -1);
    _ajusterCompteInscrits(cible, "going", +1);
  }
  if (lu && lu.listesLues) _poserListesRelues(cible, lu);
  else if (cible.counts && Number(cible.counts.waitlist) === 0) cible.waitlist = [];
  _reposerMonEtatRsvp(cible);
  saveState();
  _patchEventCardJoin(id);
  _refreshEventDetailIfOpen(id);
  if (!(lu && lu.listesLues) || (remplace && !(lu && lu.comptesLus) && cible.counts)) _relirePromotionPlusTard(id);
}

// La relecture d'UNE activité après une promotion sans nom ; jamais ne lève.
// Un échec est TRACÉ : une relecture muette qui retombe sur le repli serait
// indiscernable d'une relecture réussie (profil du défaut `diagLog`).
async function _lireActivitePromue(id) {
  try {
    if (typeof supaLireParticipants !== "function") return null;
    const lu = await supaLireParticipants([id], "promotion sans nom");
    if (!lu || !lu.listesLues) {
      try { if (typeof diagLog === "function") diagLog("promotion sans nom : listes non relues " + id); } catch (e) {}
    }
    return lu || null;
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("promotion sans nom : relecture levée " + id + " — " + (e && e.message)); } catch (_e) {}
    return null;
  }
}

function _poserListesRelues(ev, lu) {
  ev.attendees = lu.attByEvent[ev.id] || [];
  ev.maybes = lu.maybeByEvent[ev.id] || [];
  ev.waitlist = lu.waitByEvent[ev.id] || [];
  ev.checkedIn = lu.checkedByEvent[ev.id] || [];
}

// Ma propre ligne : l'état LOCAL fait foi. Une liste relue a pu être lue AVANT
// mon dernier geste (son écriture en vol, ou passée après l'instantané) : on y
// repose ma réponse, et le compteur public la suit (−1 sur l'état lu, +1 sur
// l'état local), exactement comme l'optimiste de `setEventRsvp`. « Je ne viens
// pas » n'est rangé nulle part, comme dans la lecture. Résidu assumé : listes et
// compteur viennent de DEUX requêtes — un geste écrit entre les deux décale le
// compteur d'une unité jusqu'au prochain chargement (un seul instantané serveur
// demanderait une RPC qui rende les deux).
function _reposerMonEtatRsvp(ev) {
  if (!ev) return;
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const range = (r) => (r === "going" || r === "maybe" || r === "waitlist") ? r : null;
  const dans = (arr) => (arr || []).some(x => x === meId || x === "me");
  const lu = dans(ev.attendees) ? "going" : dans(ev.maybes) ? "maybe" : dans(ev.waitlist) ? "waitlist" : null;
  const local = range(myRsvp(ev.id));
  if (lu === local) return;
  const strip = (arr) => (arr || []).filter(x => x !== meId && x !== "me");
  ev.attendees = strip(ev.attendees);
  ev.maybes = strip(ev.maybes);
  ev.waitlist = strip(ev.waitlist);
  if (local === "going") ev.attendees.push(meId);
  else if (local === "maybe") ev.maybes.push(meId);
  else if (local === "waitlist") ev.waitlist.push(meId);
  if (lu) _ajusterCompteInscrits(ev, lu, -1);
  if (local) _ajusterCompteInscrits(ev, local, +1);
}

// Relecture en panne (réseau, 5xx) : confiée à la reprise des lectures
// (`noterLectureAReprendre`, app-02 — 2 s, 8 s, 30 s, puis abandon). La lecture
// est idempotente. Un REFUS mémorisé (`_attendeesLisibles()` faux) ne se
// rejoue pas : la même table au même rôle rendrait le même refus.
function _relirePromotionPlusTard(id) {
  try {
    if (typeof noterLectureAReprendre !== "function" || typeof acquitterLecture !== "function") return;
    if (typeof _attendeesLisibles === "function" && !_attendeesLisibles()) return;
    const nom = "promotion sans nom " + id;
    const rejouer = async function () {
      const lu = await _lireActivitePromue(id);
      if (!lu || !lu.listesLues) { noterLectureAReprendre(nom, rejouer); return; }
      const ev = _sortiePourParticipation(_findCanonicalEvent(id));
      if (ev) {
        if (lu.comptesLus) ev.counts = lu.countsByEvent[id] || null;
        _poserListesRelues(ev, lu);
        _reposerMonEtatRsvp(ev);
        saveState();
        _patchEventCardJoin(id);
        _refreshEventDetailIfOpen(id);
      }
      acquitterLecture(nom);
    };
    noterLectureAReprendre(nom, rejouer);
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("promotion sans nom : reprise non inscrite " + id + " — " + (e && e.message)); } catch (_e) {}
  }
}

// Ma participation est-elle validée ? true / false = réponse de la base ; null = non lue.
async function _accordActivite(id) {
  try {
    const r = await supa.rpc("vient_a_activite", { p_event_id: id });
    return r && !r.error && typeof r.data === "boolean" ? r.data : null;
  } catch (e) { return null; }
}

// ===== Discussion de groupe des participants =====
// S'inscrire fait entrer dans une conversation de groupe dédiée : c'est ce qui
// transforme une liste d'inscrits en vrai groupe (Meetup, Facebook Events).
// ⚠️ LE REFUS D'ENTRÉE EST LU ET RENDU (IRL-10, 2026-09-14). Le verdict de
// `supaJoinEventConversation` était ignoré : un refus (policy — notamment une
// discussion créée par un co-organisateur, que `can_join_event_conversation`
// n'admettait pas avant la migration du même jour) laissait le miroir local
// se créer quand même — une conversation à l'écran où rien ne peut s'écrire.
// Rend true si la personne est bien membre ; false sinon, sans miroir local.
// `opts.signaler` : la discussion s'OUVRE pour un participant (inscription
// admise, ou acceptation par l'organisation) → pastille sur l'onglet Messages.
async function _joinEventConversation(ev, opts) {
  if (!ev || !window._supaReal) return false;
  try {
    if (!ev.convId) {
      // Seul un gestionnaire crée la conversation (évite N créations parallèles).
      if (!_canManageEvent(ev)) return false;
      const convId = await supaCreateEventConversation(ev);
      if (!convId) return false;
      ev.convId = convId;
      saveState();
    } else {
      // ⚠️ PAS D'ENTRÉE AVANT L'ACCORD (2026-12-19, enquête 5004e39a). S'inscrire ne vaut pas
      // validation : demander l'entrée dès « Je participe » était refusé (403) à CHAQUE
      // inscription en attente — sept comptes en trois jours. On lit d'abord l'accord ; seul un
      // `false` explicite retient la demande (lecture en panne : le serveur tranche, comme avant).
      // Après la validation, `_entrerDiscussionValidee` fait entrer.
      if (!_canManageEvent(ev) && await _accordActivite(ev.id) === false) return false;
      const membre = await supaJoinEventConversation(ev.convId);
      if (!membre) {
        try { if (typeof diagLog === "function") diagLog("discussion refusée " + ev.convId); } catch (e) {}
        return false;
      }
    }
    _ensureLocalEventConv(ev, opts);
    return true;
  } catch (e) { return false; }
}

async function _leaveEventConversation(ev) {
  if (!ev || !ev.convId || !window._supaReal) return;
  if (_canManageEvent(ev)) return; // l'organisateur reste dans son groupe
  try { await supaLeaveEventConversation(ev.convId); } catch (e) {}
  // ⚠️ LE MIROIR LOCAL PART AUSSI (2026-11-27, sujet 135). Sans lui, la discussion
  // restait dans la messagerie après le désistement — y compris au redémarrage
  // (la fusion garde les conversations locales absentes du serveur) — bulles en
  // échec, et « Quitter » impossible. Pas de pierre tombale : une réinscription
  // doit pouvoir la recréer. La base retire l'appartenance de son côté.
  try {
    if (typeof getConversations === "function" && getConversations().some(c => c && c.id === ev.convId)) {
      conversationsState = getConversations().filter(c => !(c && c.id === ev.convId));
      if (typeof saveConversationsNow === "function") saveConversationsNow(); else saveConversations();
      if (window._openedConvId === ev.convId && typeof closeConversation === "function") { try { closeConversation(); } catch (e) {} }
      try { if (typeof renderMessages === "function") renderMessages(); } catch (e) {}
    }
  } catch (e) {}
}

// Miroir local de la conversation de groupe (la messagerie lit conversationsState).
function _ensureLocalEventConv(ev, opts) {
  if (!ev || !ev.convId || typeof getConversations !== "function") return;
  // ⚠️ REVENU = PIERRE LEVÉE (2026-11-27, sujet 136). On n'arrive ici qu'après un
  // verdict serveur positif (`_joinEventConversation`) ou en mode local : la
  // personne est REDEVENUE membre. La pierre « conv » posée par « Quitter le
  // groupe » écartait sinon la conversation à chaque démarrage, alors qu'elle en
  // était membre. La marque « clr » (historique effacé) reste.
  try { if (typeof convTombRemove === "function") convTombRemove("conv", ev.convId); } catch (e) {}
  try {
    const convs = getConversations();
    if (convs.some(c => c.id === ev.convId)) return;
    convs.unshift({
      id: ev.convId,
      isGroup: true,
      groupName: "📍 " + String(ev.title || "Événement").slice(0, 40),
      groupPassions: ev.passion ? [ev.passion] : [],
      userIds: (ev.attendees || []).slice(0, 30),
      userId: (ev.attendees || [])[0] || null,
      passion: ev.passion || null,
      eventId: ev.id,
      unread: 0,
      lastAt: Date.now(),
      messages: [],
    });
    // Acceptée dans l'activité : sa discussion vient de s'ouvrir → l'onglet
    // Messages le dit (jamais pour qui gère l'activité : c'est SA discussion).
    if (opts && opts.signaler && !_canManageEvent(ev) && typeof signalerNouvelleConversation === "function") {
      signalerNouvelleConversation(convs[0]);
    }
    conversationsState = convs;
    saveConversations();
  } catch (e) {}
}

// Ouvre la discussion de groupe de l'événement depuis sa fiche.
async function openEventChat(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  // Sujet 146 (2026-11-27) : une activité annulée ferme sa discussion en base,
  // organisation comprise — dire POURQUOI, pas « nécessite la validation ».
  if (_eventIsCancelled(ev)) { toast("Activité annulée — la discussion est fermée", "warning"); return; }
  if (myRsvp(id) !== "going" && !_canManageEvent(ev)) {
    toast(myRsvp(id) ? "La discussion est réservée à celles et ceux qui viennent : passe en « Je participe »" : "Rejoins l'activité pour accéder à la discussion");
    return;
  }
  if (!ev.convId) {
    toast("Ouverture de la discussion…");
    await _joinEventConversation(ev);
  }
  // LOT-10 (audit UX/UI du 2026-11-10, IRL-C51) : le message accusait le réseau
  // alors qu'on était en ligne. La discussion n'existe qu'une fois qu'un
  // gestionnaire l'a ouverte : tant que ce n'est pas fait, c'est CE QU'ON DIT.
  // (L'ouvrir dès la publication est une règle serveur — hors de ce lot.)
  if (!ev.convId) {
    var horsLigne = (typeof navigator !== "undefined" && navigator.onLine === false);
    toast(horsLigne
      ? "Discussion indisponible hors connexion"
      : (_canManageEvent(ev)
        ? "Impossible d'ouvrir la discussion pour l'instant — réessaie dans un moment"
        : "La discussion n'est pas encore ouverte par l'organisation de l'activité"));
    return;
  }
  // Le cache local ne prouve pas le droit actuel : on DEMANDE au serveur et
  // on ne montre la discussion que s'il l'accorde (IRL-10).
  if (window._supaReal) {
    const entre = await _joinEventConversation(ev);
    if (!entre) { toast("La discussion nécessite la validation de l’organisation.", "warning"); return; }
  } else {
    _ensureLocalEventConv(ev);
  }
  closeEventDetail();
  goTo("messages");
  setTimeout(() => { try { openConversation(ev.convId); } catch (e) {} }, 150);
}

// ===== Check-in sur place =====
// Pointer son arrivée récompense la présence RÉELLE (et non un clic depuis le
// canapé) : on vérifie la position à CHECKIN_RADIUS_M de l'adresse.
function checkInEvent(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  if (_hasCheckedIn(ev)) { toast("Tu as déjà pointé ton arrivée"); return; }
  // ⚠️ SANS COMPTE, UNE VRAIE ACTIVITÉ NE SE POINTE PAS (2026-11-27, sujet 203) :
  // le chemin local annonçait « Arrivée confirmée » sans rien écrire. Même garde
  // que le lien profond de pointage ; le local reste aux activités de démonstration.
  if (ev.fromSupabase && !_pointageServeur(ev)) { toast("Connecte-toi pour pointer"); return; }
  if (!_canCheckIn(ev)) { toast("Le pointage ouvre 1 h avant le début", "warning"); return; }
  const loc = eventLatLng(ev);
  // ⚠️ POINTER SUPPOSE UNE PREUVE (IRL-12, 2026-09-14) : la position vérifiée,
  // ou le code d'accueil. Sans GPS, le client pointait quand même (« on fait
  // confiance ») — un badge de fiabilité qui se gagne depuis le canapé ne vaut
  // rien. Sans position, on propose le code.
  const done = async () => {
    _marquerPointeLocal(ev);
    if (_pointageServeur(ev)) {
      const ok = await supaCheckInEvent(id);
      if (!ok) {
        _annulerPointeLocal(ev);
        const motif = window._irlRefusMotif || null;
        toast(motif === "hors_fenetre" ? "Le pointage n'est ouvert que de 1 h avant le début jusqu'à la fin"
          : motif === "annulee" ? "Cette activité a été annulée"
          : motif === "non_valide" ? "Le pointage est réservé aux participations validées par l'organisation — demande-lui le code d'accueil"
          : "⚠️ Pointage non enregistré — inscris-toi d'abord, ou réessaie", "warning");
        _refreshEventDetailIfOpen(id);
        return;
      }
    }
    toast("Arrivée confirmée — bon moment !", "success");
    _refreshEventDetailIfOpen(id);
    // Pointer son arrivée est l'action qui débloque le plus de badges (sorties,
    // fiabilité, villes) : c'est le bon moment pour les annoncer.
    if (typeof _announceNewBadges === "function") _announceNewBadges();
  };
  const sansPosition = () => {
    toast("Position indisponible — saisis le code d'accueil affiché sur place", "warning");
    openCheckinCodeEntry(id);
  };
  if (!loc || !navigator.geolocation) { sansPosition(); return; }
  toast("Vérification de ta position…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const dKm = calculateDistance(pos.coords.latitude, pos.coords.longitude, loc[0], loc[1]);
      if (dKm * 1000 > CHECKIN_RADIUS_M) {
        toast("Tu sembles à " + _fmtDistance(dKm, true) + " du lieu — rapproche-toi pour pointer");
        return;
      }
      done();
    },
    // GPS refusé/indisponible : pas de preuve de position → le code d'accueil.
    () => sansPosition(),
    { timeout: 8000, enableHighAccuracy: true }
  );
}

// Le pointage passe-t-il par le SERVEUR ? Compte réel + activité réelle. Une
// activité de démonstration (sans ligne en base) garde le chemin local et son
// code dérivé — elle ne donne aucun badge crédible de toute façon.
function _pointageServeur(ev) {
  return !!(window._supaReal && ev && ev.fromSupabase
    && (typeof _uidEstUnCompte === "function" && _uidEstUnCompte()));
}
function _marquerPointeLocal(ev) {
  state.user.checkedInEvents = state.user.checkedInEvents || [];
  if (state.user.checkedInEvents.indexOf(ev.id) === -1) state.user.checkedInEvents.push(ev.id);
  saveState();
}
function _annulerPointeLocal(ev) {
  state.user.checkedInEvents = (state.user.checkedInEvents || []).filter(function (x) { return x !== ev.id; });
  saveState();
}

// Re-rend la fiche détail si c'est bien cet événement qui est ouvert.
function _refreshEventDetailIfOpen(id) {
  const page = document.getElementById("eventDetailPage");
  if (page && page.style.display !== "none" && window._openEventDetailId === id) {
    openEventDetails(id);
  }
}

// Une sortie créée sur cet appareil peut être ouverte avant la relecture de
// Rencontrer, ou être sortie de ses 60 résultats. Relire uniquement cette fiche.
async function _relireSortieOrganisee(id) {
  const etat = state, compte = MY_UID;
  try {
    const sorties = await supaLoadEvents(null, id);
    if (state !== etat || MY_UID !== compte || window._openEventDetailId !== id) return;
    if (fusionnerEvenementsServeur(sorties)) {
      _patchEventCardJoin(id);
      // Toute la fiche (file d'attente, « peut-être », visages), pas seulement
      // le nombre : le re-rendu est un _isRerender, il ne relance pas de lecture.
      _refreshEventDetailIfOpen(id);
    }
  } catch (e) {
    if (typeof diagLog === "function") diagLog("compteur sortie : relecture indisponible — " + (e && e.message));
  }
}

// Feuille de choix du niveau de participation. Un « peut-être » assumé vaut mieux
// qu'un faux « je viens » : l'organisateur sait à quoi s'attendre.
function openEventRsvpSheet(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  if (_eventIsCancelled(ev)) { toast("Cette activité a été annulée", "warning"); return; }
  const cur = myRsvp(id);
  const full = _eventIsFull(ev);
  const spots = _eventSpotsLeft(ev);
  // LOT-47 (audit UX/UI du 2026-11-10, IRL-C59) : titre et description étaient
  // côte à côte (« Je participe » sur deux lignes) ; ils s'empilent, alignés à
  // gauche, sur une cible de 56 px. Les mots sont ceux de la fiche.
  // 2026-11-27 (revue ergonomie) : la réponse EN COURS était peinte comme le
  // bouton principal (plein violet) — elle se lisait comme une recommandation, et
  // seule la couleur la distinguait. Elle porte désormais un contour, la mention
  // « ✓ Ta réponse actuelle » et `aria-pressed`.
  const opt = (key, desc) => `
    <button class="btn ghost block rsvp-option${cur === key ? " rsvp-option-actuelle" : ""}" aria-pressed="${cur === key ? "true" : "false"}" style="margin-bottom:8px;text-align:left;"
      onclick="closeModal();setEventRsvp('${escapeJsArg(id)}', '${escapeJsArg(key)}')">
      <b>${RSVP_LABELS[key].label}</b>
      <span style="display:block;font-size:11px;opacity:.75;font-weight:500;">${desc}</span>
      ${cur === key ? '<span class="rsvp-actuelle">✓ Ta réponse actuelle</span>' : ""}
    </button>`;
  // « Je participe » ne promet pas la discussion : sur une activité publiée, c'est
  // une DEMANDE que l'organisation valide (`_etatParticipationAffiche`).
  const descVenir = ev.fromSupabase && !_canManageEvent(ev)
    ? "Tu demandes une place ; la discussion s'ouvre quand l'organisation a validé"
    : "Tu comptes dans les places et tu rejoins la discussion du groupe";
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">${escapeHtml(ev.title || "Activité")}</div>
    <div class="modal-subtitle">${spots === null ? "Places illimitées" : full ? "Complet — liste d'attente ouverte" : spots + " place" + (spots > 1 ? "s" : "") + " restante" + (spots > 1 ? "s" : "")}</div>
    <div style="margin-top:14px;">
      ${full && cur !== "going"
        ? opt("waitlist", RSVP_LABELS.waitlist.detail)
        : opt("going", descVenir)}
      ${opt("maybe", "Tu suis l'activité sans bloquer de place")}
      ${opt("declined", "Tu ne participes pas — l'organisateur est fixé")}
    </div>
    ${cur ? `<button class="btn secondary block" style="margin-top:6px;" onclick="closeModal();setEventRsvp('${escapeJsArg(id)}', null)">Retirer ma réponse</button>` : ""}
  `);
}

// Met à jour la ligne « inscrits » + le bouton d'une carte sans reconstruire la liste.
function _patchEventCardJoin(id) {
  // Si un filtre dépendant de ma participation est actif, la carte doit
  // APPARAÎTRE/DISPARAÎTRE : un patch en place ne suffit pas, on refait la liste.
  if (irlFilters && irlFilters.has("joined")) { renderIRL(); return; }
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  const card = document.querySelector('#eventList .event-card[data-evid="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  if (!ev || !card) { renderIRL(); return; }
  const atts = _sortiePourParticipation(ev).attendees || [];
  const nbVenants = _nbInscrits(ev, "going");
  const maybeCount = _nbInscrits(ev, "maybe");
  const myState = myRsvp(id);
  const full = _eventIsFull(ev);
  const footer = card.querySelector(".event-footer");
  if (!footer) { renderIRL(); return; }
  footer.innerHTML = `<div class="attendees">${atts.slice(0, 4).map(aid => {
      const u = userById(aid) || { avatar: "#64748b", profileEmoji: "?" };
      return `<div class="avatar sm" style="background:${avatarBg(u)};cursor:pointer;" onclick="event.stopPropagation();openUserProfile('${escapeJsArg(aid)}')">${avatarInner(u)}</div>`;
    }).join("")}<span class="pill" style="margin-left:6px;padding:3px 8px;">${nbVenants} inscrit${nbVenants > 1 ? "s" : ""}${maybeCount ? " · " + maybeCount + " peut-être" : ""}</span></div>
    <button class="btn small ${myState ? "ghost" : "primary"}" onclick="event.stopPropagation();openEventRsvpSheet('${escapeJsArg(id)}')">${myState ? RSVP_LABELS[myState].short : full ? "Liste d'attente" : "+ Rejoindre"}</button>`;
}

// Le <select> à 10 options a été remplacé par le curseur `#irlDistanceRange`
// (2026-07-22) ; la fonction reste le point d'entrée « relire l'UI et filtrer ».
function filterIrlByDistance() {
  const range = document.getElementById("irlDistanceRange");
  if (range) {
    irlDistanceFilter = IRL_DISTANCE_STEPS[parseInt(range.value, 10) || 0] || "";
  } else {
    const legacy = document.getElementById("irlDistanceFilter");
    irlDistanceFilter = (legacy && legacy.value) ? legacy.value : "";
  }
  _syncIrlDistanceUI();
  renderIRL();
}

// La plage horaire se règle DANS le volet « Horaire » (2026-07-22) : la modale
// qui s'ouvrait par-dessus la feuille de filtres imposait deux manipulations
// (ouvrir l'onglet, puis ouvrir la modale) là où le calendrier et le curseur de
// distance sont immédiats. Point d'entrée conservé : il sélectionne l'onglet.
function openIrlTimePicker() {
  setIrlFilterTab("time");
}

// ===== INTERFACE HORAIRE SIMPLIFIÉE AVEC SELECTS =====

function irlUpdateTime() {
  const startSelect = document.getElementById("irlStartHour");
  const endSelect = document.getElementById("irlEndHour");

  if (!startSelect || !endSelect) return;

  let start = parseInt(startSelect.value) || 0;
  let end = parseInt(endSelect.value) || 23;

  // Validation: fin doit être > début
  if (end <= start) {
    end = start + 1;
    if (end > 23) end = 23;
    endSelect.value = end;
  }

  // Mettre à jour l'affichage
  const displayStart = document.getElementById("irlDisplayStart");
  const displayEnd = document.getElementById("irlDisplayEnd");
  if (displayStart) displayStart.textContent = String(start).padStart(2, '0') + ":00";
  if (displayEnd) displayEnd.textContent = String(end).padStart(2, '0') + ":00";

  // Plus de bouton « Appliquer » : le filtre suit le réglage, comme le
  // calendrier et le curseur de distance.
  applyIrlTimeRange(true);
}

function irlSetQuick(start, end) {
  const startSelect = document.getElementById("irlStartHour");
  const endSelect = document.getElementById("irlEndHour");

  if (!startSelect || !endSelect) return;

  startSelect.value = start;
  endSelect.value = end;

  // Déclencher la mise à jour
  irlUpdateTime();
}

function updateIrlSliderDisplay(startVal, endVal) {
  const fill = document.getElementById("irlSliderFill");
  const display = document.getElementById("irlTimeRangeDisplay");

  if (!fill || !display) return;

  // Calculer les positions en pourcentage pour la barre colorée
  const startPercent = (startVal / 23) * 100;
  const endPercent = (endVal / 23) * 100;

  // Colorier la barre entre les deux curseurs
  fill.style.left = startPercent + "%";
  fill.style.width = (endPercent - startPercent) + "%";

  // Mettre à jour l'affichage
  display.innerHTML = `
    <span style="color:#3b82f6;">${String(startVal).padStart(2, '0')}:00</span>
    <span style="color:var(--text);margin:0 8px;">—</span>
    <span style="color:#3b82f6;">${String(endVal).padStart(2, '0')}:00</span>
  `;
}

function updateIrlDoubleRange() {
  // Fonction maintenant remplacée par updateIrlStart() et updateIrlEnd()
}

function applyIrlTimeRange(silent) {
  // Lire depuis les NOUVEAUX selects
  const startSelect = document.getElementById("irlStartHour");
  const endSelect = document.getElementById("irlEndHour");

  if (!startSelect || !endSelect) {
    if (!silent) toast("Erreur: sélects non trouvés", "error");
    return;
  }

  let startHour = parseInt(startSelect.value) || 0;
  let endHour = parseInt(endSelect.value) || 23;

  // Validation
  if (endHour <= startHour) {
    endHour = startHour + 1;
  }

  // Sauvegarder le filtre
  irlTimeFilter = String(startHour).padStart(2, '0') + ":00 - " + String(endHour).padStart(2, '0') + ":00";

  // Mettre à jour le bouton
  const btn = document.getElementById("irlTimeFilterBtn");
  if (btn) btn.textContent = irlTimeFilter;

  if (!silent) toast("✓ Filtre appliqué: " + irlTimeFilter);

  // Recharger les événements filtrés
  renderIRL();
  _syncIrlTimeUI();
}

// 🔧 FIX AUDIT 2026-06-10 : bouton "Effacer" du filtre horaire IRL
// (référencé par onclick mais jamais défini → ReferenceError, le modal
// ne se fermait même pas).
function clearIrlTimeFilter() {
  irlTimeFilter = "";
  const btn = document.getElementById("irlTimeFilterBtn");
  if (btn) btn.textContent = "Heure";
  renderIRL();
  _syncIrlTimeUI();
}

function setIrlQuickTime(hour) {
  // Fonction supprimée - plus utilisée
}

function updateIrlTimeDisplay() {
  // Fonction supprimée - remplacée par updateIrlTimeRange()
}

function filterIrlByTime() {
  // Cette fonction est maintenant remplacée par openIrlTimePicker()
}

// Calcule la distance en km entre deux points GPS
function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // Rayon de la Terre en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Rend le lien de contact d'une rencontre selon la FORME de ce qui est écrit.
// Jamais de `tel:` sur une adresse e-mail, jamais de schéma inventé sur autre
// chose. Le texte vient d'un autre compte : il est échappé dans tous les cas,
// et l'URL passe par `safeUrlAttr` (qui refuse `javascript:` et la sortie
// d'attribut).
function _lienContactEvenement(contact) {
  var brut = String(contact || "").trim();
  if (!brut) return "";
  var style = ' style="color:var(--accent);font-weight:700;"';
  // ⚠️ PAS `safeUrlAttr` ICI, ET C'EST DÉLIBÉRÉ. Ce helper n'accepte QUE
  // http(s), data:image|audio|video et blob : il rend « # » pour `mailto:` comme
  // pour `tel:`, donc l'utiliser ici CASSERAIT les deux liens — taper « Contact »
  // sauterait en haut de page, sur la seule façon de joindre un organisateur.
  // (Défaut introduit puis retiré le 2026-09-10, trouvé par l'audit de diff.)
  //
  // Ce qui rend `escapeHtml` suffisant ici : le schéma est le NÔTRE, jamais
  // celui de la personne — il n'est ajouté qu'APRÈS que la forme a été validée
  // par les deux expressions ci-dessous, qui excluent `:` et les blancs. Et
  // `escapeHtml` échappe les guillemets, donc on ne peut pas quitter l'attribut.
  // ⚠️ 2026-11-27 (sujet 214) : la forme e-mail acceptait `?`, `&` et `:` (la
  // phrase ci-dessus était fausse pour elle) — « a@x.fr?subject=…&body=… »
  // ouvrait un courriel PRÉ-REMPLI par l'organisation. Ni requête, ni fragment,
  // ni schéma, ni encodage : sinon, texte nu (branche du bas).
  if (/^[^\s@?&#:\/%]+@[^\s@?&#:\/%]+\.[^\s@?&#:\/%]{2,}$/.test(brut)) {
    return '<a href="' + escapeHtml("mailto:" + brut) + '"' + style + '>' + escapeHtml(brut) + '</a>';
  }
  // Un numéro : au moins 8 chiffres, et rien d'autre que chiffres, espaces,
  // points, tirets, parenthèses et un « + » de tête.
  if (/^\+?[\d\s.()-]{8,}$/.test(brut) && (brut.replace(/\D/g, "").length >= 8)) {
    return '<a href="' + escapeHtml("tel:" + brut.replace(/[^\d+]/g, "")) + '"' + style + '>' + escapeHtml(brut) + '</a>';
  }
  return escapeHtml(brut);
}

// LOT-6 (audit UX/UI du 2026-11-10, TRA-C17) — LA HAUTEUR DU PIED COLLANT, MESURÉE.
// Le pied de la fiche change de hauteur (état « inscrit », liste d'attente, suite
// proposée) : une marge fixe sous le corps le laissait recouvrir « Signaler cet
// événement ». `--fiche-pied` suit sa hauteur réelle (styles.css).
(function _brancherHauteurPiedFiche() {
  function brancher() {
    var page = document.getElementById("eventDetailPage");
    var pied = document.getElementById("eventDetailCta");
    if (!page || !pied || pied._hauteurBranchee) return;
    pied._hauteurBranchee = true;
    var poser = function () { page.style.setProperty("--fiche-pied", Math.ceil(pied.getBoundingClientRect().height) + "px"); };
    poser();
    try { new ResizeObserver(poser).observe(pied); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", brancher); else brancher();
})();

// Une lecture appartient à une ouverture et à un compte. Un nouvel RSVP
// invalide la lecture en vol, même si la personne ferme puis rouvre la fiche.
let _vueRefusSortie = null;
const _ecrituresRsvp = new Map();

// ⚠️ UNE DEMANDE REFUSÉE NE SE RENVOIE PLUS SANS FIN (2026-11-28, sujet 212). La
// base (`inscription_gardee`) admet UNE redemande, 24 h après le refus, et plus
// aucune après un second refus (`redemande_trop_tot`, `redemande_epuisee`).
// `etat_redemande_sortie` dit à l'APPELANT seul ce qui lui reste : { motif,
// possibleLe } quand redemander est fermé, `null` quand c'est permis,
// `undefined` quand on ne sait pas (base pas migrée, panne) — l'écran garde alors
// la porte, et la base tranche à l'appui.
let _etatRedemandeAbsente = false;
async function _lireEtatRedemande(id) {
  if (_etatRedemandeAbsente) return undefined;
  try {
    const { data, error } = await supa.rpc("etat_redemande_sortie", { p_event_id: id });
    if (error) {
      const code = String(error.code || "");
      if (code === "PGRST202" || code === "42883") _etatRedemandeAbsente = true;
      return undefined;
    }
    if (!data || typeof data !== "object") return null;
    const motif = data.motif === "redemande_trop_tot" || data.motif === "redemande_epuisee" ? data.motif : null;
    if (!motif) return null;
    return { motif, possibleLe: motif === "redemande_trop_tot" && data.possible_le ? supaTs(data.possible_le) : null };
  } catch (e) { return undefined; }
}

// La phrase qui dit ce qui reste possible — « » quand redemander est permis.
function _phraseRedemande(redemande, enSuite) {
  if (!redemande || !redemande.motif) return "";
  const debut = enSuite ? " " : "";
  if (redemande.motif === "redemande_epuisee") {
    return debut + "L'organisation a déjà refusé deux fois : tu ne peux plus demander à participer à cette activité.";
  }
  const quand = redemande.possibleLe
    ? new Date(redemande.possibleLe).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    : "";
  return debut + (quand ? "Tu pourras redemander une fois à partir du " + quand + "." : "Tu pourras redemander une fois, 24 h après le refus.");
}

function _suspendreLectureRefus(id, uid) {
  const cle = JSON.stringify([uid, id]);
  _ecrituresRsvp.set(cle, (_ecrituresRsvp.get(cle) || 0) + 1);
  if (_vueRefusSortie?.id === id && _vueRefusSortie.uid === uid) {
    _vueRefusSortie.lecture++;
    _vueRefusSortie.refuse = false;
    _vueRefusSortie.participantsRelus = false;
  }
  return () => {
    const reste = _ecrituresRsvp.get(cle) - 1;
    if (reste) { _ecrituresRsvp.set(cle, reste); return; }
    _ecrituresRsvp.delete(cle);
    if (_vueRefusSortie?.uid === uid) _relireRefusFiche(id);
  };
}

async function _relireRefusFiche(id) {
  const vue = _vueRefusSortie;
  if (!vue || vue.id !== id || !window._supaReal || !vue.uid || vue.uid !== MY_UID
      || !_compteAuthReel() || _identiteDivergeDeLaSession(vue.uid)
      || _ecrituresRsvp.has(JSON.stringify([vue.uid, id]))) return;
  const lecture = ++vue.lecture;
  const actuelle = () => vue === _vueRefusSortie && lecture === vue.lecture && vue.uid === MY_UID
    && _compteAuthReel() && !_identiteDivergeDeLaSession(vue.uid) && window._openEventDetailId === id;
  try {
    const {data, error} = await supa.rpc("mon_refus_demande_sortie", {p_event_id: id});
    if (error || typeof data !== "boolean" || !actuelle()) return;
    // n° 212 (2026-11-28) : la base borne la redemande (une seule, 24 h après le
    // refus ; aucune après deux). Ce qui reste possible se lit ICI, pour que le pied
    // le dise AVANT l'appui — `undefined` = inconnu (RPC absente, panne) : on garde.
    const redemandeAvant = JSON.stringify(vue.redemande || null);
    if (data || vue.redemande) {
      const r = await _lireEtatRedemande(id);
      if (!actuelle()) return;
      if (r !== undefined) vue.redemande = r;
    }
    const redemandeChange = JSON.stringify(vue.redemande || null) !== redemandeAvant;
    const perime = data && !!myRsvp(id);
    const changement = vue.refuse !== data || perime || redemandeChange;
    if (!changement && (!data || vue.participantsRelus)) return;
    if (changement) vue.participantsRelus = false;
    vue.refuse = data;
    if (perime) {
      _setMyRsvpLocal(id, null);
      saveState();
    }
    if (changement) _refreshEventDetailIfOpen(id);
    if (data) {
      const lu = await supaLireParticipants([id], "refus_demande");
      if (!actuelle()) return;
      for (const ev of [state.seed.events.find(e => e.id === id), (state.userEvents || []).find(e => e.id === id)]) {
        if (!ev) continue;
        if (lu.listesLues) _poserListesRelues(ev, lu);
        if (lu.comptesLus) ev.counts = lu.countsByEvent[id] || null;
      }
      vue.participantsRelus = lu.listesLues && lu.comptesLus;
      _patchEventCardJoin(id);
      _refreshEventDetailIfOpen(id);
    }
  } catch (e) { /* Hors ligne : conserver le dernier état connu. */ }
}

function openEventDetails(id, remplaceModale = false) {
  if (window._openEventDetailId !== id) document.getElementById("confirmerArriveeApresAccord")?.remove();
  const ev = allEvents().find(e => e.id === id);
  if (!ev) return;
  // Première visite : trace l'OUVERTURE d'un contenu par un visiteur — un
  // compteur, jamais un identifiant ni un libellé. Inerte hors mode invité.
  try { if (window.PassioFirstRun) PassioFirstRun.contenuOuvert("activite"); } catch (e) {}
  // Ajouter à l'historique pour que le bouton back fonctionne. ⚠️ PAS lors d'un
  // simple re-rendu de la fiche déjà ouverte (_refreshEventDetailIfOpen), sinon
  // chaque changement de RSVP empilait une entrée d'historique et il fallait
  // taper « retour » dix fois pour sortir.
  const _isRerender = window._openEventDetailId === id
    && (document.getElementById("eventDetailPage") || {}).style
    && document.getElementById("eventDetailPage").style.display !== "none";
  // Lu AVANT toute écriture dans la fiche (héros compris) : voir sujet 195 plus bas.
  const _memoRerendu = _isRerender ? _ficheMemoAvantRerendu(id) : null;
  // Terminée et je n'y étais pas : la fiche ne s'OUVRE plus d'aucune porte
  // (lien, notification, recherche) — elle n'existe plus que dans le profil de
  // ceux qui y étaient (2026-12-16). Une fiche déjà ouverte qui passe au passé
  // sous mes yeux se repeint normalement (sans « Je participe »).
  if (!_isRerender && activiteTermineeMasqueePourMoi(ev)) {
    toast("Cette activité est terminée.");
    return;
  }
  // ⚠️ La fiche (z-index 200) s'ouvre SOUS une conversation (#conv-fullpage,
  // 1200). Profil visité depuis un fil de messages → onglet « Activité » → tap :
  // la modale se fermait, la fiche s'ouvrait derrière, et l'on voyait… la
  // messagerie (défaut signalé le 2026-10-23). On quitte la conversation AVANT
  // de pousser l'entrée de la fiche, comme le ferait n'importe quelle
  // navigation : le retour ramène à la liste des messages.
  if (!_isRerender) {
    const _conv = document.getElementById("conv-fullpage");
    if (_conv && _conv.classList.contains("active") && allEvents().some(e => e.id === id)) {
      if (typeof closeConversation === "function") closeConversation();
      else _conv.classList.remove("active");
    }
    const carte = document.getElementById("irlMapWrap");
    if (carte && carte.classList.contains("fullscreen")) {
      // La carte (z 9000) masquait la fiche (z 200). La quitter et réutiliser
      // son entrée, comme un remplacement de modale : aucun retour mort.
      toggleIrlMapFullscreen();
      if (irlMap) irlMap.closePopup();
      pushOverlayHistory("event", "#event-" + id);
    } else if (remplaceModale) {
      pushOverlayHistory("event", "#event-" + id);
    } else {
      pushOverlayToHistory("event", id);
    }
  }

  window._openEventDetailId = id; // pour le refresh realtime des commentaires
  const uidFiche = typeof MY_UID !== "undefined" && MY_UID;
  if (!_isRerender || !_vueRefusSortie || _vueRefusSortie.uid !== uidFiche || _vueRefusSortie.id !== id) {
    _vueRefusSortie = {id, uid: uidFiche, lecture: 0, refuse: false};
    _relireRefusFiche(id);
  } else if (remplaceModale) {
    _relireRefusFiche(id);
  }
  const passion = passionById(ev.passion) || { emoji: "✨", label: "Passion" };
  // ⚠️ LE REPLI N'EST PAS MOI (2026-11-27, sujet 210) : profil de l'organisation
  // illisible (panne, compte sans profil) → la fiche affichait MON pseudo sous
  // « Organisateur·ice ». Le nom lu avec l'activité, ou « Organisateur » ; le mien
  // seulement si l'activité est vraiment la mienne.
  const _orgaEstMoi = !ev.organizerId || ev.organizerId === "me" || ev.organizerId === MY_UID;
  const organizer = userById(ev.organizerId) || { name: (_orgaEstMoi ? currentProfile()?.name : ev.organizerName) || "Organisateur", profileEmoji: "✨", avatar: "#8b5cf6" };
  const joined = (state.user.joinedEvents || []).includes(id);
  // ⚠️ JOURS DE CALENDRIER, PAS UNE DURÉE (2026-11-10). `Math.ceil(durée / 24 h)` rendait 1
  // pour une activité du soir même : la fiche affichait « Demain » au-dessus de la date du
  // jour, la carte de la liste « Aujourd'hui ». Verrou : `controle-general-2026-11-10.spec.js` ④.
  const daysLeft = Math.max(0, joursCalendairesAvant(ev.date));
  const urgencyClass = daysLeft === 0 ? "today" : daysLeft <= 3 ? "soon" : "normal";
  const urgencyText = daysLeft === 0 ? "Aujourd'hui !" : daysLeft === 1 ? "Demain" : `Dans ${daysLeft} jours`;

  // --- Hero ---
  const coverEl = document.getElementById("eventDetailCover");
  if (!coverEl) return;
  if (ev.coverUrl) {
    // ⚠️ `emoji` est un champ LIBRE d'un autre compte. Un `onerror` qui repose du HTML
    // cumule trois contextes (attribut, chaîne JS, innerHTML) : `escapeJsArg` protégeait
    // les deux premiers, et le décodage de l'attribut rendait la balise au troisième
    // (audit 2026-11-06). Le repli passe donc par le DOM, en texte.
    coverEl.innerHTML = `<img loading="eager" decoding="async" class="event-detail-cover" ${passioMediaProteges.attributImage(urlMediaDirecte(ev.coverUrl))}="${safeUrlAttr(urlMediaDirecte(ev.coverUrl))}" alt=""/>`;
    const coverImg = coverEl.querySelector("img");
    if (coverImg) {
      const coverFb = ev.emoji || passion.emoji || "✨";
      coverImg.addEventListener("error", function () {
        // Une ancienne image peut echouer apres une autre ouverture ou relecture.
        if (coverImg.parentNode !== coverEl) return;
        const repli = document.createElement("div");
        repli.className = "event-detail-cover-placeholder";
        repli.textContent = coverFb;
        coverEl.textContent = "";
        coverEl.appendChild(repli);
      }, { once: true });
    }
  } else {
    coverEl.innerHTML = `<div class="event-detail-cover-placeholder">${escapeHtml(ev.emoji || passion.emoji)}</div>`;
  }

  const heroTitle = document.getElementById("eventDetailHeroTitle");
  if (heroTitle) {
    // ⚠️ eventType vient de l'événement d'un AUTRE compte. Il était déjà
    // échappé sur la carte de la liste (~l. 2432) mais PAS ici : mesuré, une
    // charge <img src=x onerror=...> s'exécutait à l'ouverture de la fiche.
    // Le <select> de création ne propose que des valeurs fixes, mais rien
    // n'empêche une insertion REST directe.
    heroTitle.innerHTML = `
      <div class="event-detail-passion-badge">${escapeHtml(passion.emoji)} ${escapeHtml(passion.label)}${ev.eventType ? ` · ${escapeHtml(ev.eventType)}` : ""}</div>
      <div class="event-detail-title">${escapeHtml(ev.title || "Activité")}</div>
      ${activiteEstPrivee(ev) ? '<div class="ev-badge-privee" title="Seules les personnes invitées voient cette activité">🔒 Activité privée · sur invitation</div>' : ""}
    `;
  }

  // --- Info helpers ---
  const infoRow = (label, value, extra) => `
    <div class="event-detail-info-row">
      <div style="flex:1;min-width:0;">
        <div class="event-detail-info-label">${label}</div>
        <div class="event-detail-info-value">${value}</div>
        ${extra ? `<div style="margin-top:4px;">${extra}</div>` : ""}
      </div>
    </div>`;

  const dateObj = new Date(ev.date);
  const dateStr = dateObj.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const timeStr = _eventTimeLabel(ev);

  const atts = ev.attendees || [];
  const nbVenants = _nbInscrits(ev, "going");
  // Trois cas où la fiche ne doit PAS compter de places (2026-11-27) :
  //  · inscrits INCONNUS (visiteur, lecture en échec) — sujet 197 : « 0 / 3 max »
  //    et « sois le premier ! » sur une activité complète ;
  //  · activité d'EXEMPLE — sujet 200 : la carte dit « pas d'inscription », la
  //    fiche annonçait « 7 places disponibles » et des visages fictifs ;
  //  · activité ANNULÉE ou TERMINÉE — sujet 204 : « 4 places disponibles » sur une
  //    activité qui n'aura pas (ou plus) lieu.
  const _inconnus = _inscritsInconnus(ev);
  const _exemple = (() => { try { return !!(window.PassioFirstRun && PassioFirstRun.masquerChiffresDemo(ev)); } catch (e) { return false; } })();
  const _sansPlaces = _inconnus || _exemple || _eventIsCancelled(ev) || _eventIsOver(ev);
  const maxStr = ev.maxAttendees && !_sansPlaces ? ` / ${ev.maxAttendees} max` : "";
  const spotsLeft = ev.maxAttendees && !_sansPlaces ? ev.maxAttendees - nbVenants : null;
  const spotsHtml = spotsLeft !== null
    ? `<span style="font-size:11px;color:${spotsLeft <= 3 ? "#ef4444" : "var(--muted)"};">${spotsLeft <= 0 ? "Complet" : spotsLeft <= 3 ? `Plus que ${spotsLeft} place${spotsLeft > 1 ? "s" : ""}` : `${spotsLeft} places disponibles`}</span>`
    : "";

  // Trombinoscope réutilisable (venants / peut-être / liste d'attente). Une pastille
  // ✅ marque ceux qui ont pointé leur arrivée.
  const _pastilleReste = (n, titre) => `<div class="event-detail-participant"${titre ? ` title="${escapeHtml(titre)}"` : ""}><span style="font-size:12px;color:var(--muted);">+${n} autre${n > 1 ? "s" : ""}</span></div>`;
  // `sansReste` : l'appelant écrit lui-même la pastille « +N » (`_facesEtReste`).
  const _faces = (list, max, sansReste) => {
    const lim = max || 12;
    const n = (list || []).length;
    return (list || []).slice(0, lim).map(aid => {
      const u = userById(aid) || { name: aid === "me" ? (currentProfile()?.name || "Moi") : "Participant", avatar: "#8b5cf6", profileEmoji: "✨" };
      const firstName = (u.name || "?").split(" ")[0];
      const here = (ev.checkedIn || []).indexOf(aid) > -1;
      return `<div class="event-detail-participant" role="button" tabindex="0" aria-label="Profil de ${escapeHtml((u && u.name) || "participant")}" style="cursor:pointer;" onclick="openUserProfile('${escapeJsArg(aid)}')">
      <div class="avatar sm" data-presence-membre="${escapeHtml(aid)}" style="background:${avatarBg(u)};position:relative;">${avatarInner(u)}${here ? '<span class="ev-here-dot" title="Sur place">✅</span>' : ""}</div>
      <div class="event-detail-participant-name">${escapeHtml(firstName)}</div>
    </div>`;
    }).join("") + (!sansReste && n > lim ? _pastilleReste(n - lim) : "");
  };
  // Les visages sont ceux que la base me laisse voir (C-04) ; le nombre, lui, est
  // complet : l'écart s'écrit « +N autres » plutôt que de laisser croire que la
  // liste s'arrête là.
  // ⚠️ UNE SEULE PASTILLE (revue du 2026-11-03) : `_faces` écrivait déjà son
  // « +N autres » au-delà de `max`, et l'on y AJOUTAIT l'écart au nombre public —
  // 13 visages lisibles et 3 cachés donnaient « +1 autres » puis « +3 autres ».
  // Tout ce qui n'a pas de visage à l'écran (au-delà de `max`, ou illisible) est
  // compté ici, une fois : total − visages montrés.
  const _facesEtReste = (list, max, total) => {
    const lim = max || 12;
    const vus = (list || []).length;
    const html = _faces(list, lim, true);
    const caches = Math.max(0, Math.max(total || 0, vus) - Math.min(vus, lim));
    return caches ? html + _pastilleReste(caches, "Autres inscrits") : html;
  };
  // Ma demande en attente n'a ni visage ni place dans le nombre des participants.
  const _maDemande = _nbDemandesConnues(ev) === 1;
  const nbConfirmes = _nbParticipantsConfirmes(ev);
  const _nbDemandes = _maDemande ? 1 : (() => {
    try {
      if (!_canManageEvent(ev)) return 0;
      // Le compteur serveur le dit exactement (`confirmes`) ; sinon le cache
      // d'une minute de `participants_validation`.
      if (_confirmesServeur(ev) !== null) return Math.max(0, nbVenants - nbConfirmes);
      const n = typeof demandesAValider === "function" ? demandesAValider(ev.id) : null;
      return typeof n === "number" && n > 0 ? n : 0;
    }
    catch (e) { try { diagLog("participants : demandes à valider — " + (e && e.message)); } catch (_) {} return 0; }
  })();
  const _attsAffiches = _maDemande ? atts.filter(a => a !== MY_UID && a !== "me") : atts;
  const participantsHtml = (_inconnus || _exemple) ? "" : _facesEtReste(_attsAffiches, 12, nbConfirmes);
  const demandesHtml = (_inconnus || _exemple || !_nbDemandes || _eventIsCancelled(ev) || _eventIsOver(ev)) ? ""
    : `<div class="event-detail-demandes" style="font-size:12px;color:var(--muted);margin:-2px 0 8px;">${_maDemande
      ? "Ta demande est en attente de validation par l'organisation."
      : `dont ${_nbDemandes} demande${_nbDemandes > 1 ? "s" : ""} en attente de validation`}</div>`;
  const participantsVide = _inconnus
    ? (_compteAuthReel() ? "Participants indisponibles pour l'instant." : "Crée un compte pour voir qui vient.")
    : _exemple ? "Activité d'exemple · pas d'inscription."
    : "Aucun inscrit pour l'instant — sois le premier !";

  // LOT-19 (audit UX/UI du 2026-11-10, IRL-C58) : quand l'adresse est réservée
  // à qui participe, la zone publique (code postal, ville) n'est PAS une adresse.
  // Elle s'affichait « Adresse : 69001, Lyon » avec un lien de carte vers la
  // ville entière, puis « Adresse exacte : Communiquée une fois inscrit·e » —
  // deux lignes qui se contredisaient. Une seule ligne « Lieu » désormais, sans
  // lien tant que l'adresse n'est pas connue. Règle de confidentialité inchangée.
  // ⚠️ UNE ADRESSE VIDE N'EST PAS UNE ADRESSE RÉSERVÉE (2026-11-27, sujet 196).
  // L'adresse est facultative : l'organisation (et l'inscrit validé) lisaient
  // « L'adresse exacte s'affiche après validation » sur une activité qui n'en a
  // pas. `adresses_activites` ne rend une ligne qu'à qui y a droit : une ligne
  // reçue (`_accesPrive`, l'organisation comprise) et vide = aucune adresse
  // saisie, rien à dévoiler.
  const adresseReservee = !!(ev.fromSupabase && !ev.address && ev._accesPrive !== true);
  const addressFull = [ev.address, ev.postalCode, ev.city].filter(Boolean).join(", ");
  const mapsLink = (addressFull && !adresseReservee) ? `<a href="https://maps.google.com/?q=${encodeURIComponent(addressFull)}" target="_blank" rel="noopener noreferrer" class="event-detail-info-link">Voir sur Google Maps →</a>` : "";
  const priceStr = fmtEventPrice(ev.price);
  const zonePublique = [ev.postalCode, ev.city].filter(Boolean).join(" ");
  const lieuReserve = [ev.venue, zonePublique].filter(Boolean).join(" · ");

  // Build info rows (only show filled fields)
  const enVisio = _evEnVisio(ev);
  const infoRows = [
    infoRow("Date & heure", `${dateStr} à ${timeStr}`),
    enVisio
      ? infoRow("Lieu", "En visio, depuis chez toi", PassioVisio.lien(ev) ? ""
        : `<span class="event-detail-info-note">${adresseReservee ? "Le lien s'affiche ici après validation par l'organisation." : "Le lien n'est pas encore disponible."}</span>`)
      : adresseReservee
      ? (lieuReserve
        ? infoRow("Lieu", escapeHtml(lieuReserve), '<span class="event-detail-info-note">L\'adresse exacte s\'affiche après validation par l\'organisation.</span>')
        : infoRow("Lieu", "L'adresse exacte s'affiche après validation par l'organisation."))
      : (addressFull ? infoRow("Adresse", escapeHtml(addressFull), mapsLink) : (ev.city ? infoRow("Ville", escapeHtml(ev.city)) : "")),
    (ev.venue && !adresseReservee && !enVisio) ? infoRow("Lieu", escapeHtml(ev.venue)) : "",
    infoRow("Prix", priceStr),
    // ⚠️ LE LIEN `tel:` ÉTAIT POSÉ SUR N'IMPORTE QUEL CONTACT (2026-09-10), y
    // compris une adresse e-mail : toucher « Contact » lançait alors un appel
    // vers une chaîne qui n'est pas un numéro. Le schéma suit maintenant la
    // FORME de ce qui est écrit — `tel:` pour un numéro, `mailto:` pour une
    // adresse, et du texte nu pour le reste. Le contact vient de l'événement
    // d'un AUTRE compte : il reste échappé dans les deux cas.
    ev.contact ? infoRow("Contact", _lienContactEvenement(ev.contact)) : "",
    // ⚠️ `externalLink` vient de l'événement d'un AUTRE compte. escapeHtml ferme
    // l'attribut mais PAS le schéma : un `javascript:` restait cliquable ici.
    ev.externalLink ? infoRow("Plus d'infos", `<a href="${safeUrlAttr(ev.externalLink)}" target="_blank" rel="noopener noreferrer" class="event-detail-info-link">${escapeHtml(String(ev.externalLink).replace(/^https?:\/\//, "").slice(0, 45))}</a>`) : "",
  ].filter(Boolean).join("");

  const cancelled = _eventIsCancelled(ev);
  const over = _eventIsOver(ev);
  const live = _eventIsLive(ev);
  const mine = _isMyEvent(ev);
  // Le cœur de la fiche se peint comme celui de la carte : mémoire locale OU base (sujet 149).
  const _evAime = (state.user.likedEvents || []).indexOf(ev.id) > -1 || !!((window._eventLikes || {})[ev.id] || {}).liked;

  // ⚠️ UN RE-RENDU N'EST PAS UNE OUVERTURE (2026-11-27, sujet 195). Chaque
  // changement (« Je participe », relecture d'adresse, temps réel) repeint toute
  // la fiche : elle remontait EN HAUT, et le commentaire en cours d'écriture
  // disparaissait avec le champ (clavier refermé, texte perdu sans un mot). On
  // garde la position, le brouillon et le focus, et l'on ne relit pas ce que la
  // fiche tient déjà (commentaires, album).
  document.getElementById("eventDetailContent").innerHTML = `
    ${_vueRefusSortie.refuse ? '<div class="event-detail-urgency" role="status" data-refus-demande>Ta demande n’a pas été acceptée.' + escapeHtml(_phraseRedemande(_vueRefusSortie.redemande, true)) + '</div>' : ''}
    ${cancelled ? '<div class="event-detail-urgency cancelled" role="alert"><b>Activité annulée par l\'organisation.</b>'
        + (["going", "maybe", "waitlist"].indexOf(myRsvp(ev.id)) > -1 ? ' Ta participation est annulée, rien d\'autre à faire.' : '') + '</div>'
      : live ? '<div class="event-detail-urgency live">C\'est maintenant — bon moment !</div>'
      : over ? '<div class="event-detail-urgency past">Activité terminée</div>'
      : `<div class="event-detail-urgency ${urgencyClass}">${urgencyText}</div>`}

    <div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap;">
      ${over || cancelled ? "" : `<button class="btn ghost block" onclick="downloadEventIcs('${escapeJsArg(ev.id)}')" style="font-size:12px;">Ajouter au calendrier</button>`}
      <!-- LOT-12 (PAR-C12) : la porte « Partager » du milieu est retirée — deux suffisent
           (l'icône du haut, la barre d'actions du bas), et la feuille propose l'invitation. -->
      ${over || cancelled || (activiteEstPrivee(ev) && !_canManageEvent(ev)) ? "" : `<button class="btn ghost block" onclick="openEventInvite('${escapeJsArg(ev.id)}')" style="font-size:12px;">${activiteEstPrivee(ev) ? "Invités" : "Inviter"}</button>`}
      ${mine ? `<button class="btn ghost block" onclick="openEventManage('${escapeJsArg(ev.id)}')" style="font-size:12px;">Gérer</button>` : ""}
    </div>
    ${_eventSocialProofHtml(ev, true)}

    <!-- Discussion de groupe : le vrai moteur de participation (Meetup / FB Events). -->
    ${cancelled ? "" : `
      <button class="btn ghost block" style="font-size:12px;margin-bottom:8px;" onclick="openEventChat('${escapeJsArg(ev.id)}')">
        Discussion des participants${myRsvp(ev.id) === "going" || mine ? "" : " · réservée à celles et ceux qui viennent"}
      </button>`}

    <!-- Le bouton « Raconter ce moment en carnet de voyage » a été retiré avec
         la fonctionnalité (§6) : il ouvrait l'éditeur de carnet. -->

    <!-- Check-in : récompense la présence RÉELLE, pas un clic. Deux chemins —
         la position GPS, ou le QR/code affiché à l'accueil par l'organisateur. -->
    ${_canCheckIn(ev) && !_canManageEvent(ev) && (_hasCheckedIn(ev) || ["going", "maybe"].indexOf(myRsvp(ev.id)) > -1) ? `
      <button class="btn ${_hasCheckedIn(ev) ? "ghost" : "primary"} block" style="font-size:12px;margin-bottom:8px;"
        ${_hasCheckedIn(ev) ? "disabled" : ""} onclick="checkInEvent('${escapeJsArg(ev.id)}')">
        ${_hasCheckedIn(ev) ? "Arrivée confirmée" : "Je suis sur place"}
      </button>
      ${_hasCheckedIn(ev) ? "" : `<button class="btn ghost block" style="font-size:12px;margin-bottom:8px;" onclick="openCheckinCodeEntry('${escapeJsArg(ev.id)}')">J'ai un code d'accueil</button>`}` : ""}

    <!-- Côté organisateur : le QR à montrer à l'entrée. Disponible dès le jour J
         (et pas seulement pendant la fenêtre de pointage) pour préparer l'accueil. -->
    ${_canManageEvent(ev) && !over && !cancelled ? `
      <!-- En visio, personne à accueillir : le bouton reste comme ancre de la story et de l'affiche. -->
      <button class="btn ghost block${enVisio ? " visio-masque" : ""}" style="font-size:12px;margin-bottom:8px;" data-orga-qr="${escapeHtml(ev.id)}" onclick="openEventCheckinQr('${escapeJsArg(ev.id)}')">
        QR d'accueil des participants
      </button>` : ""}

    <!-- Retour d'expérience : invite à noter (ou rappel de ma note) une fois
         l'événement terminé, + la moyenne publique dès qu'il y a des avis. -->
    ${_eventFeedbackPromptHtml(ev)}
    <div data-evrating="${escapeHtml(ev.id)}">${_eventRatingSummaryHtml(ev)}</div>
    ${over && !cancelled && _canManageEvent(ev) ? `<div class="event-feedback-retours" data-evretours="${escapeHtml(ev.id)}">${_eventRetoursHtml(ev.id)}</div>` : ""}

    ${ev.recurrence && ev.recurrence !== "none" ? `<div class="event-detail-recurrence">Activité récurrente — ${escapeHtml(RECURRENCE_LABELS[ev.recurrence] || ev.recurrence)}</div>` : ""}

    ${over && !cancelled ? `
      <div class="event-recap-cta">
        <div class="event-recap-title">Tu y étais ?</div>
        <div class="event-recap-text">Partage tes photos et ton ressenti — ça fait vivre l'activité après coup.</div>
        <button class="btn primary block" style="margin-top:8px;font-size:12px;" onclick="shareEventExperience('${escapeJsArg(ev.id)}')">Partager mon expérience</button>
      </div>` : ""}

    <div class="event-detail-info-card">${infoRows}</div>

    ${ev.desc ? `
      <div class="event-detail-section-title">Description</div>
      <div class="event-detail-desc">${escapeHtml(ev.desc).replace(/\n/g, "<br>")}</div>
    ` : ""}

    <div class="event-detail-section-title">Organisateur·ice</div>
    <div class="event-detail-organizer" style="cursor:pointer;" onclick="openUserProfile('${escapeJsArg(ev.organizerId || "me")}')">
      <div class="avatar sm" style="background:${avatarBg(organizer)};">${avatarInner(organizer)}</div>
      <div style="font-size:14px;font-weight:700;">${escapeHtml(organizer.name || "?")}</div>
    </div>

    <div class="event-detail-section-title">Participants${_inconnus || _exemple ? "" : ` (${nbConfirmes}${maxStr})`}</div>
    ${spotsHtml ? `<div style="margin-bottom:8px;">${spotsHtml}</div>` : ""}
    ${demandesHtml}
    <div class="event-detail-participants">${participantsHtml || "<span style='font-size:13px;color:var(--muted);'>" + participantsVide + "</span>"}</div>

    ${!_exemple && _nbInscrits(ev, "maybe") ? `
      <div class="event-detail-section-title">Peut-être (${_nbInscrits(ev, "maybe")})</div>
      <div class="event-detail-participants">${_facesEtReste(ev.maybes, 8, _nbInscrits(ev, "maybe"))}</div>` : ""}

    ${!_exemple && !_eventIsCancelled(ev) && !_eventIsOver(ev) && _nbInscrits(ev, "waitlist") ? `
      <div class="event-detail-section-title">Liste d'attente (${_nbInscrits(ev, "waitlist")})</div>
      <div class="event-detail-participants">${_facesEtReste(ev.waitlist, 8, _nbInscrits(ev, "waitlist"))}</div>
      ${mine ? `<div style="font-size:11px;color:var(--muted);margin-top:4px;">${RSVP_LABELS.waitlist.detailOrganisation}</div>` : ""}` : ""}

    ${(ev.coOrganizers || []).length ? `
      <div class="event-detail-section-title">Co-organisateurs</div>
      <div class="event-detail-participants">${_faces(ev.coOrganizers, 8)}</div>` : ""}

    <!-- Album de l'activité : les publications faites après coup. -->
    <div class="event-detail-section-title">Album de l'activité</div>
    <div id="eventAlbum" class="event-album"><div class="event-album-empty">Chargement…</div></div>

    <!-- Barre d'engagement : la fiche n'avait NI like NI réaction emoji (alors que
         la carte de la liste, elle, les a) — on pouvait seulement commenter. Mêmes
         handlers que la carte, donc mêmes compteurs et même règle « 1 réaction par
         personne ». -->
    <div class="post-actions" style="margin-top:18px;">
      <span class="post-action ${_evAime ? "liked" : ""}" data-evlike="${escapeHtml(ev.id)}"${attrsLikePost(_evAime, ((window._eventLikes || {})[ev.id] || {}).likes || 0)} onclick="event.stopPropagation();toggleEventLike('${escapeJsArg(ev.id)}', this)">${contenuLikePost(_evAime, ((window._eventLikes || {})[ev.id] || {}).likes || 0)}</span>
      <span class="post-action" onclick="return showEmojiPickerForEvent('${escapeJsArg(ev.id)}', event);" title="Réagir">😊</span>
      <!-- LOT-12 (PAR-C12) : deux portes de partage sur la fiche — l'icône du haut et celle-ci.
           IRL-C67 proposait de n'en garder qu'une : la décision de LOT-12, déjà livrée, l'emporte. -->
      <span class="post-action" onclick="event.stopPropagation();shareEvent('${escapeJsArg(ev.id)}')" title="Partager" aria-label="Partager">${shareIconSvg(18)}</span>
      <span class="event-react-chip-holder" data-evchipholder="${escapeHtml(ev.id)}" style="margin-left:auto;">${_evReactChipHtml(ev.id)}</span>
    </div>

    <div class="event-detail-section-title">Commentaires</div>
    <div id="eventCommentsList" style="display:flex;flex-direction:column;gap:10px;margin-bottom:10px;">
      <div style="font-size:12px;color:var(--muted);">Chargement…</div>
    </div>
    <div style="display:flex;gap:6px;align-items:center;">
      <input type="text" class="input" id="eventCommentInput" placeholder="Écris un commentaire…" maxlength="500" style="flex:1;font-size:16px;padding:10px 12px;" onkeypress="if(event.key==='Enter')addEventComment('${escapeJsArg(ev.id)}')"/>
      ${_cmtComposerToolsHtml("eventCommentInput", "addEventComment", ev.id)}
      <button class="btn primary" onclick="addEventComment('${escapeJsArg(ev.id)}')" style="font-size:13px;padding:10px 14px;">Envoyer</button>
    </div>

    ${mine ? "" : `<button class="btn ghost block" style="margin-top:18px;font-size:12px;color:var(--muted);" onclick="reportEvent('${escapeJsArg(ev.id)}')">Signaler cette activité</button>`}
  `;

  if (_memoRerendu && _memoRerendu.commentairesLus) _renderEventComments(ev.id);
  else _loadEventComments(ev.id);
  // Sujet 150 (2026-11-27) : les j'aime et réactions n'étaient lus que par le
  // rendu de la LISTE — une fiche ouverte d'une notification, d'un lien ou d'un
  // profil affichait 0, et le premier j'aime « 1 » quel que soit le total. Une
  // activité du serveur seulement (les exemples gardent leurs chiffres de démo) ;
  // un re-rendu (après un geste) ne relit pas.
  if (ev.fromSupabase && !_isRerender) _loadEventReactions([ev.id]);
  const _album = document.getElementById("eventAlbum");
  if (_memoRerendu && _memoRerendu.album !== null && _album) _album.innerHTML = _memoRerendu.album;
  else _loadEventAlbum(ev.id);
  // Moyenne des notes : seulement pour un événement terminé (avant, il n'y a rien
  // à noter — autant s'épargner la requête sur le chemin chaud).
  if (over) _loadEventRatings(ev.id);
  if (over && !cancelled && _canManageEvent(ev) && !_memoRerendu) _loadEventRetours(ev.id);
  _refreshEventDetailCta(ev, joined);

  const shareBtn = document.getElementById("eventDetailShareBtn");
  if (shareBtn) {
    // LOT-12 (PAR-C12) : la MÊME icône que les autres portes (nœuds), pas un mot.
    shareBtn.innerHTML = shareIconSvg(20);
    shareBtn.onclick = function() { shareEvent(id); };
  }

  const page = document.getElementById("eventDetailPage");
  page.style.display = "flex";
  if (_memoRerendu) _ficheRestaurerApresRerendu(_memoRerendu);
  else page.scrollTop = 0;
  _ficheDialogue(page, ev, _isRerender);
  _suivrePresencesOuvertes(ev);
  if (!_isRerender && _canManageEvent(ev) && window._supaReal && _compteAuthReel()
      && (state.userEvents || []).some(e => e && e.id === id)) {
    _relireSortieOrganisee(id);
  }
  // Le sujet privé de la discussion de l'activité (`fil:<id>`, app-08).
  try { if (typeof _filsRtReconcilier === "function") _filsRtReconcilier(); } catch (e) {}

}

// Ce que la personne était en train de faire dans la fiche ouverte (sujet 195).
function _ficheMemoAvantRerendu(id) {
  const page = document.getElementById("eventDetailPage");
  const champ = document.getElementById("eventCommentInput");
  const album = document.getElementById("eventAlbum");
  // « Chargement… » : la lecture de l'ouverture n'a pas fini, on la relance.
  const albumCharge = !!album && !/Chargement/.test(album.textContent || "");
  return {
    id, scroll: page ? page.scrollTop : 0,
    brouillon: champ ? champ.value : "",
    focus: !!champ && document.activeElement === champ,
    debut: champ ? champ.selectionStart : null, fin: champ ? champ.selectionEnd : null,
    commentairesLus: Array.isArray((window._eventCommentsCache || {})[id]),
    album: album && albumCharge ? album.innerHTML : null,
  };
}
// Rejoué aussitôt PUIS après la réorganisation de UI-4B, qui déplace les nœuds
// au tour suivant (`setTimeout` : un déplacement fait perdre le focus, et la
// hauteur change). `setTimeout` et non rAF, pour la même raison qu'UI-4B.
function _ficheRestaurerApresRerendu(memo) {
  const poser = () => {
    const page = document.getElementById("eventDetailPage");
    if (!page || window._openEventDetailId !== memo.id || page.style.display === "none") return;
    const champ = document.getElementById("eventCommentInput");
    if (champ && memo.brouillon && !champ.value) champ.value = memo.brouillon;
    if (champ && memo.focus && document.activeElement !== champ) {
      try { champ.focus({ preventScroll: true }); if (memo.debut != null) champ.setSelectionRange(memo.debut, memo.fin); } catch (e) {}
    }
    page.scrollTop = memo.scroll;
  };
  poser();
  setTimeout(() => setTimeout(poser, 0), 0);
}

function _refreshEventDetailCta(ev, joined) {
  const cta = document.getElementById("eventDetailCta");
  if (!cta) return;
  if (_eventIsCancelled(ev)) {
    cta.innerHTML = `<button class="btn ghost block" disabled>Activité annulée</button>`;
    return;
  }
  if (_eventIsOver(ev)) {
    cta.innerHTML = `<button class="btn primary block" onclick="shareEventExperience('${escapeJsArg(ev.id)}')">Partager mon expérience</button>`;
    return;
  }
  const spotsLeft = ev.maxAttendees ? ev.maxAttendees - _nbInscrits(ev, "going") : null;
  const isFull = spotsLeft !== null && spotsLeft <= 0 && !joined;
  cta.innerHTML = `
    <button class="btn ${joined ? "ghost" : "primary"} block" ${isFull ? "disabled" : ""} onclick="toggleJoinEventDetail('${escapeJsArg(ev.id)}')">
      ${joined ? "✓ Inscrit — Se désinscrire" : isFull ? "Complet" : "+ Rejoindre"}
    </button>
  `;
}

// Récap d'après-événement : ouvre le Studio pré-rempli avec le contexte de
// l'événement. C'est le chaînon manquant entre « je participe » et « je partage
// mon contenu » — le cœur de la promesse PASSIO. Le post publié sera rattaché à
// l'événement (window._pendingEventPost, lu par publishPost) et remontera dans
// son album.
// LOT-12 (audit UX/UI du 2026-11-10, PAR-C16) — LE SOUVENIR SE VOIT. Le Studio
// s'ouvrait rattaché à l'album PUBLIC de l'activité sans le dire, et le marqueur
// survivait : quitter le Studio puis publier autre chose rattachait cette autre
// publication à l'album. Un bandeau le dit, une croix le retire, et quitter le
// Studio l'efface (goTo, app-02).
function _peindreSouvenirStudio() {
  var ancien = document.getElementById("studioSouvenir");
  var id = window._pendingEventPost;
  if (!id) { if (ancien) ancien.remove(); return; }
  var ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e.id === id; });
  if (!ev) { if (ancien) ancien.remove(); return; }
  var ta = document.getElementById("postText");
  if (!ta || !ta.parentNode) return;
  var b = ancien || document.createElement("div");
  b.id = "studioSouvenir";
  b.className = "studio-souvenir";
  b.setAttribute("role", "status");
  b.innerHTML = '<span class="studio-souvenir-texte"></span><button type="button" class="studio-souvenir-retirer" aria-label="Ne pas l\'ajouter à l\'album" onclick="retirerSouvenirStudio()">×</button>';
  b.querySelector(".studio-souvenir-texte").textContent = "Souvenir de « " + (ev.title || "l'activité") + " » — ira dans l'album de l'activité";
  if (!ancien) ta.parentNode.insertBefore(b, ta);
}
function retirerSouvenirStudio() {
  window._pendingEventPost = null;
  _peindreSouvenirStudio();
  toast("Ta publication n'ira pas dans l'album");
}

function shareEventExperience(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  closeEventDetail();
  window._pendingEventPost = id;
  // 2026-12-15 : plus de ligne « 📍 Titre · Ville (date) » pré-remplie — la carte
  // de la sortie (ui-v3-passerelle, `construireVoirActivite`) la montre déjà sous
  // la publication, et la ligne se lisait comme une localisation.
  // Lot UI-3 coupé (kill switch) : pas de carte, donc la ligne reste le seul repère.
  const carteSortieActive = !!(window.PassioUIV3 && typeof PassioUIV3.isEnabled === "function" && PassioUIV3.isEnabled());
  const d = fmtEventDate(ev.date);
  const prefill = carteSortieActive ? "" : `📍 ${ev.title}${ev.city ? " · " + ev.city : ""} (${d.day} ${d.month})\n\n`;
  goTo("studio");
  setTimeout(() => {
    try { _peindreSouvenirStudio(); } catch (e) {}
    const ta = document.getElementById("postText") || document.querySelector("#screen-studio textarea");
    if (ta) { ta.value = prefill; ta.focus(); ta.dispatchEvent(new Event("input", { bubbles: true })); }
    // ⚠️ AFFECTER `select.value` AVEC UNE VALEUR SANS <option> NE LÈVE PAS :
    // le select passe silencieusement à la chaîne vide. Le `try/catch` qui
    // entourait cette ligne n'attrapait donc rien — il ne pouvait rien attraper.
    //
    // `#postPassion` ne contient QUE les passions des profils de l'utilisateur
    // (`renderStudio`). Partager le souvenir d'une activité dont la passion n'est
    // pas l'une des siennes vidait donc le champ, et `publishPost` publiait le
    // post avec `passion: ""`. Conséquence mesurée : le fil est filtré par défaut
    // sur les passions de l'utilisateur (`migrerInteretsDepuisProfils`), si bien
    // que le souvenir était **invisible dans le fil de son propre auteur** — et
    // partait en base sans provenance. Aucun message, aucune erreur.
    //
    // On ne force donc la valeur que si l'option existe réellement ; sinon on
    // laisse celle que `renderStudio` a déjà posée (le profil actif).
    const sel = document.getElementById("postPassion");
    if (sel && ev.passion) {
      const avant = sel.value;
      sel.value = ev.passion;
      if (sel.value !== ev.passion) sel.value = avant;
    }
    toast("Ajoute tes photos et raconte !");
  }, 250);
}

// ===== Album de l'activité =====
// Les posts publiés via « Partager mon expérience » (colonne posts.event_id),
// fusionnés avec mes posts locaux pas encore synchronisés.
async function _loadEventAlbum(eventId) {
  const box = document.getElementById("eventAlbum");
  if (!box) return;
  const lecteur = MY_UID;
  const generation = _profileCacheGeneration;
  const requete = {};
  box._requeteAlbum = requete;
  const locaux = (state.userPosts || []).filter(p => p.eventId === eventId).map(p => ({
    id: p.id, image: projectionHeritageLecture().candidat(p.image) ? null : (p.image || null),
    text: p.text || "", authorName: p.authorName || "Moi",
  }));
  let distants = [];
  if (window._supaReal && typeof supaLoadEventPosts === "function") {
    try {
      distants = await supaLoadEventPosts(eventId) || [];
    } catch (e) {
      if (typeof diagLog === "function") diagLog("album", "lecture_distante_indisponible");
    }
  }
  if (MY_UID !== lecteur || _profileCacheGeneration !== generation || window._openEventDetailId !== eventId ||
      document.getElementById("eventAlbum") !== box || box._requeteAlbum !== requete) return;
  // Les lignes synchronisées portent le résultat de la projection privée, y compris un refus.
  const synchronises = new Set(distants.map(p => p.id));
  const items = locaux.filter(p => !synchronises.has(p.id)).concat(distants);
  if (!items.length) {
    box.innerHTML = '<div class="event-album-empty">Aucune photo pour l\'instant — sois le premier à partager ton expérience.</div>';
    return;
  }
  box.innerHTML = items.slice(0, 12).map(p => p.image
    ? `<div class="event-album-cell" onclick="openPost('${escapeJsArg(p.id)}')">
         <img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(passioThumb(passioMediaProteges.route(p.image,{type:"posts",id:p.id}), 400))}="${safeUrlAttr(passioThumb(passioMediaProteges.route(p.image,{type:"posts",id:p.id}), 400))}" alt=""/>
       </div>`
    : `<div class="event-album-cell is-text" onclick="openPost('${escapeJsArg(p.id)}')">
         <span>${escapeHtml((p.text || "").slice(0, 60))}</span>
       </div>`
  ).join("");
}

// ===== Événements récurrents =====
// Les occurrences sont de VRAIS événements partageant un `seriesId` : chacune a
// ses inscrits, ses commentaires et sa discussion, et tout le reste de l'app
// (filtres, carte, rappels) fonctionne sans cas particulier.
const RECURRENCE_LABELS = {
  none: "Une seule fois", weekly: "Chaque semaine",
  biweekly: "Une semaine sur deux", monthly: "Chaque mois",
};
const RECURRENCE_STEP_DAYS = { weekly: 7, biweekly: 14, monthly: 0 /* mois calendaire */ };
const RECURRENCE_MAX_OCCURRENCES = 12;

// ⚠️ LES DATES D'UNE SÉRIE SE COMPTENT AU CALENDRIER, PAS EN MILLISECONDES
// (2026-11-27). Deux défauts, mesurés :
//  · mensuel par `setMonth` : une série partie du 29, 30 ou 31 DÉBORDAIT sur le
//    mois suivant (31 janvier → 3 mars, 31 mars → 1er mai…) — un mois sauté,
//    et un jour qui dérive. Le jour est désormais RAMENÉ à la fin du mois
//    (31 janvier → 28 février → 31 mars) ;
//  · hebdomadaire / toutes les deux semaines par multiples de 24 h : au
//    changement d'heure (dernier dimanche de mars et d'octobre), toutes les
//    dates suivantes glissaient d'UNE HEURE — « tous les mardis à 19 h »
//    devenait 18 h ou 20 h. On avance de N JOURS de calendrier, l'heure
//    affichée reste celle choisie.
function _recurrenceDates(startTs, rule, count) {
  const out = [];
  if (!rule || rule === "none") return out;
  const depart = new Date(startTs);
  if (isNaN(depart.getTime())) return out;
  for (let i = 1; i < Math.min(count || RECURRENCE_MAX_OCCURRENCES, RECURRENCE_MAX_OCCURRENCES); i++) {
    let d;
    if (rule === "monthly") {
      const mois = depart.getMonth() + i;
      const dernierJour = new Date(depart.getFullYear(), mois + 1, 0).getDate();
      d = new Date(depart.getFullYear(), mois, Math.min(depart.getDate(), dernierJour),
        depart.getHours(), depart.getMinutes(), depart.getSeconds(), depart.getMilliseconds());
    } else {
      d = new Date(depart.getTime());
      d.setDate(d.getDate() + i * (RECURRENCE_STEP_DAYS[rule] || 7));
    }
    out.push(d.getTime());
  }
  return out;
}

function toggleJoinEventDetail(id) {
  toggleJoinEvent(id);
  const ev = allEvents().find(e => e.id === id);
  if (!ev) return;
  const joined = (state.user.joinedEvents || []).includes(id);
  _refreshEventDetailCta(ev, joined);
  // Refresh spots count
  const nbVenants = _nbParticipantsConfirmes(ev);
  const maxStr = ev.maxAttendees ? ` / ${ev.maxAttendees} max` : "";
  const titles = document.querySelectorAll(".event-detail-section-title");
  titles.forEach(t => { if (t.textContent.startsWith("Participants")) t.textContent = `Participants (${nbVenants}${maxStr})`; });
}

var _suiviPresences = null;
function _arreterSuiviPresences() {
  if (_suiviPresences) clearTimeout(_suiviPresences.timer);
  _suiviPresences = null;
}

function _suivrePresencesOuvertes(ev) {
  if (_suiviPresences && _suiviPresences.id === ev.id && _suiviPresences.uid === MY_UID && _suiviPresences.etat === state) return;
  _arreterSuiviPresences();
  if (!ev.fromSupabase || !_pointageServeur(ev) || !_canManageEvent(ev) || _eventIsCancelled(ev) || Date.now() > _eventEndAt(ev)) return;
  const suivi = { id: ev.id, uid: MY_UID, etat: state };
  _suiviPresences = suivi;
  const courant = () => {
    if (_suiviPresences !== suivi || state !== suivi.etat || MY_UID !== suivi.uid || window._openEventDetailId !== suivi.id) return null;
    const cible = _sortiePourParticipation(_findCanonicalEvent(suivi.id));
    return cible && _pointageServeur(cible) && _canManageEvent(cible) && !_eventIsCancelled(cible) && Date.now() <= _eventEndAt(cible) ? cible : null;
  };
  function programmer(cible) {
    const avantOuverture = cible.date - 3600000 - Date.now();
    const delai = avantOuverture > 0 ? Math.min(avantOuverture, 2147483647)
      : (typeof delaiDeleste === "function" ? delaiDeleste(12000) : 12000);
    suivi.timer = setTimeout(relire, delai);
  }
  async function relire() {
    try {
      if (!_canCheckIn(courant()) || document.hidden) return;
      const lu = await supaLireParticipants([suivi.id], "accueil participants");
      const cible = courant();
      if (!_canCheckIn(cible) || document.hidden) return;
      if (lu.listesLues) {
        cible.checkedIn = lu.checkedByEvent[suivi.id] || [];
        const presents = new Set(cible.checkedIn);
        document.querySelectorAll("#eventDetailPage [data-presence-membre]").forEach(avatar => {
          const marque = avatar.querySelector(".ev-here-dot");
          if (presents.has(avatar.dataset.presenceMembre)) {
            if (!marque) {
              const point = document.createElement("span");
              point.className = "ev-here-dot"; point.title = "Sur place"; point.textContent = "✅";
              avatar.appendChild(point);
            }
          } else if (marque) marque.remove();
        });
      }
      if (lu.comptesLus) cible.counts = lu.countsByEvent[suivi.id] || null;
      document.querySelectorAll("[data-presence-total]").forEach(el => {
        if (el.dataset.presenceTotal === suivi.id) el.textContent = _nbInscrits(cible, "checked_in") + " sur place";
      });
    } catch (e) {
      if (typeof diagLog === "function") diagLog("accueil participants : lecture interrompue");
    } finally {
      const cible = courant();
      if (cible) programmer(cible);
      else if (_suiviPresences === suivi) _arreterSuiviPresences();
    }
  }
  programmer(ev);
}

// ── LA FICHE EST UN DIALOGUE (2026-11-27, ergonomie h) ───────────────────────
// Plein écran, elle restait pour le clavier et le lecteur d'écran une simple
// <div> : le focus restait DERRIÈRE (sur la carte de la liste), Tab en sortait,
// et rien ne la nommait. Désormais : `role="dialog"`, `aria-modal`, le titre de
// l'activité pour nom, le focus posé DEDANS à l'ouverture, Tab qui boucle dans la
// fiche, Échap qui la ferme (UI-4B le fait déjà ; repli ici quand le lot est
// coupé), et le focus rendu au déclencheur à la fermeture.
// ⚠️ Aucun « focusin » global qui ramènerait le focus de force : d'autres
// surfaces (conversation, lecteurs, feuilles) s'ouvrent PAR-DESSUS la fiche hors
// de `#modalBackdrop`, et leur voler le focus les rendrait inutilisables.
var _ficheDeclencheur = null;
const FICHE_FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function _ficheFocusables(page) {
  return Array.prototype.filter.call(page.querySelectorAll(FICHE_FOCUSABLES), function (el) {
    return el.getClientRects().length > 0 && !el.closest("[hidden], [aria-hidden='true']");
  });
}
function _ficheDialogue(page, ev, rerendu) {
  if (!page) return;
  page.setAttribute("role", "dialog");
  page.setAttribute("aria-modal", "true");
  page.setAttribute("aria-label", (ev && ev.title) || "Activité");
  if (!page.hasAttribute("tabindex")) page.setAttribute("tabindex", "-1");
  if (!page._dialogueBranche) {
    page._dialogueBranche = true;
    page.addEventListener("keydown", function (e) {
      if (page.style.display === "none") return;
      if (e.key === "Tab") {
        const f = _ficheFocusables(page);
        if (!f.length) { e.preventDefault(); page.focus({ preventScroll: true }); return; }
        const premier = f[0], dernier = f[f.length - 1], actif = document.activeElement;
        if (e.shiftKey && (actif === premier || actif === page || !page.contains(actif))) { e.preventDefault(); dernier.focus(); }
        else if (!e.shiftKey && (actif === dernier || !page.contains(actif))) { e.preventDefault(); premier.focus(); }
        return;
      }
      if ((e.key === "Escape" || e.key === "Esc") && !e.defaultPrevented) {
        const modale = document.getElementById("modalBackdrop");
        if (modale && modale.classList.contains("active")) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) return;
        e.preventDefault();
        closeEventDetail();
      }
    });
  }
  if (rerendu) return;
  const actif = document.activeElement;
  if (actif && actif !== document.body && !page.contains(actif)) _ficheDeclencheur = actif;
  // Le focus entre dans la fiche, sans la faire défiler (elle s'ouvre en haut).
  setTimeout(function () {
    if (page.style.display === "none" || page.contains(document.activeElement)) return;
    const modale = document.getElementById("modalBackdrop");
    if (modale && modale.classList.contains("active")) return;
    try { page.focus({ preventScroll: true }); } catch (e) {}
  }, 0);
}

function closeEventDetail() {
  _vueRefusSortie = null;
  document.getElementById("confirmerArriveeApresAccord")?.remove();
  _arreterSuiviPresences();
  const page = document.getElementById("eventDetailPage");
  const etaitOuverte = !!(page && page.style.display && page.style.display !== "none");
  const focusDedans = !!(page && page.contains(document.activeElement));
  if (page) page.style.display = "none";
  window._openEventDetailId = null;
  // Le focus revient là d'où l'on est parti (ergonomie h) — seulement s'il était
  // encore dans la fiche : une fermeture provoquée par une autre surface ne le vole pas.
  const declencheur = _ficheDeclencheur;
  if (etaitOuverte) _ficheDeclencheur = null;
  if (etaitOuverte && (focusDedans || document.activeElement === document.body)
      && declencheur && declencheur.isConnected && declencheur.getClientRects().length) {
    try { declencheur.focus({ preventScroll: true }); } catch (e) {}
  }
  // `openEventDetails` posait bien une entrée — mais rien ne la reprenait à la
  // fermeture au doigt : chaque fiche consultée coûtait un appui « retour ».
  if (etaitOuverte && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
}

// Cadence de rappels des événements rejoints — J-7 / J-1 / H-2 (2026-07-21).
// Avant : UN seul rappel à J-1. Or les trois paliers ne servent pas la même chose,
// c'est la cadence standard d'Eventbrite/Luma : J-7 laisse le temps de s'organiser
// (ou de se désinscrire, ce qui libère une place), J-1 est le rappel classique, et
// H-2 est celui qui fait effectivement VENIR (« pars maintenant »).
// Chaque palier est notifié UNE fois : la dédup porte sur `<eventId>:<palier>` et
// non plus sur l'id seul, sinon le premier palier atteint bloquerait les suivants.
var EVENT_REMINDER_TIERS = [
  { key: "d7", ms: 7 * 86400000, label: "dans une semaine" },
  { key: "d1", ms: 24 * 3600000, label: "demain" },
  { key: "h2", ms: 2 * 3600000,  label: "dans 2 h" },
];

// LOT-7 (TRA-C15) : le jour d'une activité dit comme une personne le dirait.
function _quandRappel(ts, maintenant) {
  var j = joursCalendairesAvant(ts, maintenant);
  if (j <= 0) return "aujourd'hui";
  if (j === 1) return "demain";
  var d = new Date(ts);
  if (j < 7) return d.toLocaleDateString("fr-FR", { weekday: "long" });
  return "le " + d.getDate() + " " + d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "");
}

// Rang d'un palier : plus il est proche du départ, plus il est grand.
function _rangPalierRappel(cle) {
  for (var i = 0; i < EVENT_REMINDER_TIERS.length; i++) if (EVENT_REMINDER_TIERS[i].key === cle) return i;
  return -1;
}

// UN rappel par activité dans la cloche (2026-11-26, « je trouve qu'il y a trop
// de rappels ») : la même activité était rappelée SEPT fois en trois jours. Le
// plus récent reste ; les plus anciens de la même activité partent.
function _dedoublonnerRappelsCloche() {
  var l = state.notifications;
  if (!Array.isArray(l) || !l.length) return false;
  var vus = new Set(), gardees = [];
  // La cloche est triée du plus récent au plus ancien, mais on ne s'y fie pas.
  var tri = l.map(function (n, i) { return { n: n, i: i }; }).sort(function (a, b) {
    return ((b.n && b.n.createdAt) || 0) - ((a.n && a.n.createdAt) || 0) || a.i - b.i;
  });
  var retires = new Set();
  tri.forEach(function (x) {
    var n = x.n;
    if (!n || n.kind !== "event_reminder" || !n.refId) return;
    if (vus.has(n.refId)) retires.add(x.i); else vus.add(n.refId);
  });
  if (!retires.size) return false;
  l.forEach(function (n, i) { if (!retires.has(i)) gardees.push(n); });
  state.notifications = gardees;
  return true;
}

function _checkEventReminders() {
  try {
    var reminded = JSON.parse(localStorage.getItem("passio_event_reminded") || "[]");
    if (!Array.isArray(reminded)) reminded = [];
    var now = Date.now();
    var change = _dedoublonnerRappelsCloche();
    var joined = (state.user && state.user.joinedEvents) || [];
    var events = allEvents();

    if (joined.length) events.forEach(function (e) {
      if (joined.indexOf(e.id) === -1) return;
      if (_eventIsCancelled(e)) return;          // ne pas rappeler un événement annulé
      var diff = e.date - now;
      if (diff <= 0) return;

      // Le palier le PLUS PROCHE encore devant nous : à J-3 on veut « demain »
      // quand il arrivera, pas re-tirer le J-7 qu'on a manqué.
      var tier = null;
      for (var i = 0; i < EVENT_REMINDER_TIERS.length; i++) {
        if (diff <= EVENT_REMINDER_TIERS[i].ms) tier = EVENT_REMINDER_TIERS[i];
      }
      if (!tier) return;

      // ⚠️ LA MARQUE PORTE LA DATE (2026-11-28, sujet 137) : `<id>:<palier>` seule
      // était testée AVANT la garde « reportée » — une activité déplacée gardait
      // dans la cloche le rappel de l'ANCIENNE heure, et le palier ne se rejouait
      // pas. L'ancienne marque sans date reste valable tant qu'aucun rappel de la
      // cloche ne prouve un report (sinon chaque compte en recevrait un de plus).
      var ancienne = e.id + ":" + tier.key;
      var mark = ancienne + ":" + e.date;
      if (reminded.indexOf(mark) > -1) return;
      if (reminded.indexOf(ancienne) > -1) {
        var reportee = (state.notifications || []).some(function (n) {
          return n && n.kind === "event_reminder" && n.refId === e.id
            && n.dateActivite != null && n.dateActivite !== e.date;
        });
        if (!reportee) return;
      }
      // Seconde ceinture : la cloche elle-même. Un rappel de ce palier (ou d'un
      // palier plus proche) déjà présent pour cette activité vaut marque.
      var rang = _rangPalierRappel(tier.key);
      var dejaLa = (state.notifications || []).some(function (n) {
        return n && n.kind === "event_reminder" && n.refId === e.id
          && (n.palier
            // Une activité REPORTÉE n'est pas la même échéance : l'ancien rappel ne la tait pas.
            ? _rangPalierRappel(n.palier) >= rang && (n.dateActivite == null || n.dateActivite === e.date)
            : String(n.id) === "rappel_" + ancienne);
      });
      if (dejaLa) { reminded.push(mark); return; }

      // LOT-7 (audit UX/UI du 2026-11-10, TRA-C15) : le palier dit QUAND rappeler,
      // jamais ce qu'on affiche. Une activité à 26 h tombait dans le palier d7 et
      // recevait « dans une semaine » ; on compose la date RÉELLE, en jours de
      // calendrier : « aujourd'hui », « demain », « samedi », « le 20 nov. ».
      var when = _quandRappel(e.date, now);
      // Le rappel précédent de la même activité laisse la place au nouveau.
      if (Array.isArray(state.notifications)) {
        state.notifications = state.notifications.filter(function (n) {
          return !(n && n.kind === "event_reminder" && n.refId === e.id);
        });
      }
      // `event_reminder` + `refId` : toucher le rappel dans la cloche ouvre
      // l'activité (openNotifTarget), au lieu d'une ligne inerte. L'identifiant
      // est DÉTERMINISTE (`rappel_<activité>:<palier>`) : pushNotification ignore un doublon.
      if (typeof pushNotification === "function") {
        pushNotification("Rappel : <b>" + escapeHtml(e.title) + "</b> " + when
          + " à " + _eventTimeLabel(e)
          + (e.city ? " · " + escapeHtml(e.city) : ""), "⏰", "me", { kind: "event_reminder", refId: e.id, id: "rappel_" + ancienne });
        var posee = (state.notifications || [])[0];
        if (posee && posee.id === "rappel_" + ancienne) { posee.palier = tier.key; posee.dateActivite = e.date; }
      }
      change = true;
      reminded.push(mark);
    });

    // LE DÉFAUT du 2026-11-26 : la purge retirait la marque d'une activité
    // ABSENTE de `allEvents()` — or au démarrage, les activités du serveur ne
    // sont pas encore relues (`rafraichirEvenements` est asynchrone). Marque
    // effacée au démarrage suivant, rappel reposé au suivant : sept rappels de
    // la même activité. Une marque ne part que si son activité est CONNUE et
    // passée depuis plus de 7 jours ; la liste reste bornée.
    reminded = reminded.filter(function (mark) {
      var id = String(mark).split(":")[0];
      var ev = events.find(function (x) { return x.id === id; });
      return !ev || ev.date > now - 7 * 86400000;
    });
    if (reminded.length > 300) reminded = reminded.slice(-300);
    localStorage.setItem("passio_event_reminded", JSON.stringify(reminded));
    if (change) {
      try { saveState(); } catch (_) {}
      try { if (typeof renderBell === "function") renderBell(); } catch (_) {}
    }
  } catch (e) { try { diagLog("rappels : " + (e && e.message)); } catch (_) {} }
  // Le passage est daté : il ARME la relance ci-dessous (jamais avant le premier
  // passage de supaInit, qui juge sur `joinedEvents` hydraté).
  window._rappelsPasseA = Date.now();
}
// ⚠️ LE RAPPEL ÉTAIT CALCULÉ AU DÉMARRAGE SEULEMENT (2026-11-27, sujet 138) : une
// PWA laissée ouverte (ou mise en arrière-plan, jamais rechargée) ne voyait
// jamais s'ouvrir le palier J-7 — supaInit n'est pas rappelé pour un compte déjà
// connecté au lancement. Une relance bornée : au retour au premier plan et toutes
// les 15 min, pas plus d'une fois par 10 min. `_checkEventReminders` est
// idempotente (marques + identifiant déterministe `rappel_<id>:<palier>`).
var RAPPELS_RELANCE_MIN_MS = 10 * 60 * 1000;
function _rappelsRelancer() {
  try {
    if (!window._rappelsPasseA) return;                       // pas encore armé
    if (typeof document !== "undefined" && document.hidden) return;
    if (Date.now() - window._rappelsPasseA < RAPPELS_RELANCE_MIN_MS) return;
    _checkEventReminders();
  } catch (e) { try { diagLog("rappels : relance — " + (e && e.message)); } catch (_) {} }
}
try {
  document.addEventListener("visibilitychange", function () { if (!document.hidden) _rappelsRelancer(); });
  window.addEventListener("pageshow", _rappelsRelancer);
  setInterval(_rappelsRelancer, 15 * 60 * 1000);
} catch (e) {}
// ⚠️ Ce rappel-ci ne vit que DANS LA PAGE : appli fermée, il ne part pas. Les
// paliers J-1 et H-2 partent AUSSI du serveur, en push (veille de pilotage,
// supabase/functions/_shared/rappels.js, 2026-10-05) ; la cloche garde J-7.

// ════════════════════════════════════════════════════════════════════════
// DIGEST HEBDOMADAIRE « ça se passe près de toi »
// ════════════════════════════════════════════════════════════════════════
// Le principal moteur de retour dans l'app (Nextdoor, Strava). Calculé côté
// client au boot — pas de cron serveur nécessaire — et envoyé UNE fois par
// semaine ISO (dédup localStorage). Notification système en plus si la
// permission a déjà été accordée (jamais de prompt intempestif ici).
const IRL_DIGEST_KEY = "passio_irl_digest_week";
const IRL_DIGEST_RADIUS_KM = 60;

function _isoWeekKey(d) {
  const t = new Date(d || Date.now());
  t.setHours(0, 0, 0, 0);
  // Jeudi de la semaine courante → année ISO fiable.
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const week1 = new Date(t.getFullYear(), 0, 4);
  const week = 1 + Math.round(((t - week1) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return t.getFullYear() + "-W" + String(week).padStart(2, "0");
}

function _irlWeeklyDigest() {
  try {
    const wk = _isoWeekKey();
    if (localStorage.getItem(IRL_DIGEST_KEY) === wk) return;

    const now = Date.now();
    // ⚠️ « PRÈS DE TOI » SANS POSITION (2026-11-27, sujet 158) : `_irlReferenceLoc()`
    // rend Paris par défaut — un compte de Marseille sans ville choisie recevait
    // « près de toi » compté à 60 km de Paris, et une activité sans lieu calculable
    // comptait « proche » de n'importe quelle ville. Sans référence RÉELLE, le
    // résumé ne prétend à aucune proximité ; avec, seule une distance mesurée compte.
    const refReelle = _irlAReferenceReelle();
    const ref = refReelle ? _irlReferenceLoc() : null;
    const myPassions = new Set((state.user.profiles || []).map(p => p.passion).filter(Boolean));
    // ⚠️ LE RÉEL SEULEMENT (2026-11-09). `allEvents()` mêle les activités
    // d'exemple du seed : 12 comptes réels sur 13 avaient reçu « 11 événements
    // cette semaine » alors que la base n'en portait AUCUNE à venir — et ce
    // résumé part aussi en notification système. Discriminant : celui de
    // l'étiquette « exemple » des activités ; sans lui, on se tait plutôt que
    // de compter de la démo.
    const estExemple = window.PassioFirstRun && window.PassioFirstRun.evenementDemo;
    if (typeof estExemple !== "function") return;
    const soon = allEvents().filter(e => {
      if (estExemple(e)) return false;
      if (_eventIsCancelled(e) || _eventEndAt(e) <= now || e.date > now + 7 * 86400000) return false;
      if ((state.user.joinedEvents || []).includes(e.id)) return false; // déjà inscrit
      if (!refReelle) return true;
      const d = _eventDistanceKm(e, ref);
      return d != null && d <= IRL_DIGEST_RADIUS_KM;
    });
    if (!soon.length) return;

    // Les passions de l'utilisateur d'abord, puis les plus courus.
    soon.sort((a, b) => {
      const pa = myPassions.has(a.passion) ? 0 : 1, pb = myPassions.has(b.passion) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return _nbInscrits(b, "going") - _nbInscrits(a, "going");
    });

    localStorage.setItem(IRL_DIGEST_KEY, wk);
    const top = soon[0];
    const city = irlSelectedCity ? irlSelectedCity.name
      : (irlUserLocation ? getClosestCity(irlUserLocation.lat, irlUserLocation.lng) : "près de toi");
    const lieu = !refReelle ? "sur PASSIO" : (city === "près de toi" ? city : "à " + city);
    const text = `<b>${soon.length} activité${soon.length > 1 ? "s" : ""}</b> cette semaine ${escapeHtml(lieu)} — à commencer par <b>${escapeHtml(top.title || "")}</b>`;
    // Identifiant par semaine : il distingue ce résumé, compté sur le réel, de
    // ceux d'avant le 2026-11-09 que `stripLegacyEconomy` retire (app-02).
    if (typeof pushNotification === "function") {
      pushNotification(text, "📍", "me", { id: NOTIF_DIGEST_IRL_PREFIXE + wk });
      // La cloche montre la photo de l'activité mise en avant (`_notifVisuelHtml`).
      var _digestPose = (state.notifications || [])[0];
      if (_digestPose && _digestPose.id === NOTIF_DIGEST_IRL_PREFIXE + wk && top && top.id) { _digestPose.eventId = top.id; try { saveState(); } catch (e) { console.warn("digest IRL : saveState", e); } }
    }

    // Notification système : uniquement si l'utilisateur l'a DÉJÀ acceptée.
    if (typeof Notification !== "undefined" && Notification.permission === "granted"
        && navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification(refReelle ? "PASSIO — ça bouge près de toi" : "PASSIO — cette semaine", {
          body: `${soon.length} activité${soon.length > 1 ? "s" : ""} cette semaine · ${top.title || ""}`,
          icon: "./icons/icon-192.png", tag: "irl-digest", data: { url: "./#irl-event-" + top.id },
        });
      }).catch(() => {});
    }
  } catch (e) {}
}

// Export d'un événement au format iCalendar (.ics) → import dans Google/Apple/Outlook.
function downloadEventIcs(id) {
  const ev = allEvents().find(e => e.id === id);
  if (!ev) return;
  // ⚠️ (2026-11-27, sujet 157) Une activité annulée ne s'exporte plus (le fichier
  // n'a ni STATUS ni SEQUENCE : l'entrée importée sonnerait la veille quand même),
  // et la fin est CELLE DE L'ACTIVITÉ (`_eventEndAt`, 2 h par défaut seulement
  // sans fin connue) — une randonnée de 5 h s'inscrivait 9 h-11 h.
  if (_eventIsCancelled(ev)) { toast("Cette activité est annulée", "warning"); return; }
  const start = new Date(ev.date);
  const end = new Date(_eventEndAt(ev));
  const fmt = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const loc = [ev.venue, ev.address, ev.postalCode, ev.city].filter(Boolean).join(", ");
  // Un retour chariot NU (\r) coupait aussi la ligne : un titre ou un lieu
  // pouvait ajouter des propriétés au calendrier importé (2026-11-28).
  const esc = (s) => String(s || "").replace(/([,;\\])/g, "\\$1").replace(/\r\n|\r|\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PASSIO//IRL//FR", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:passio-" + ev.id + "@passio.app",
    "DTSTAMP:" + fmt(new Date()),
    "DTSTART:" + fmt(start),
    "DTEND:" + fmt(end),
    "SUMMARY:" + esc(ev.title),
    "DESCRIPTION:" + esc(ev.desc || ""),
    "LOCATION:" + esc(loc),
    "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY",
    "DESCRIPTION:" + esc("Rappel : " + (ev.title || "événement") + " demain"),
    "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  try {
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (ev.title || "evenement").replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40) + ".ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    // Un fichier a été téléchargé, rien n'est encore dans l'agenda : on le dit.
    toast("Fichier calendrier téléchargé — ouvre-le pour l'ajouter à ton agenda (rappel J-1 inclus)");
  } catch (e) { toast("Export calendrier impossible"); }
}

// ⚠️ Le lien « #irl-event-<id> » n'était lu par PERSONNE : partager un événement
// donnait un lien qui ouvrait bêtement l'accueil. On l'ouvre désormais au boot et
// à chaque changement de hash. (Corrigé le 2026-07-21.)
// ⚠️ CORRECTIF DU 2026-08-30 — le sondage arrivait AVANT l'application.
// `state` vaut **null** (pas `undefined`) jusqu'à `state = loadState()`, qui
// part APRÈS `await ensureSupabase()`. Sur un réseau mobile froid, le sondage
// d'amorçage à +1 200 ms tombait dans cette fenêtre : `allEvents()` fait
// `state.seed.events` et levait un TypeError. Venue d'un `setTimeout` ou d'un
// écouteur `hashchange`, cette exception n'était rattrapée par personne — donc
// la boucle de reprise n'était JAMAIS armée, aucun toast ne sortait, et le lien
// était mort sans un mot. Trois règles en découlent, les mêmes que pour
// `#reel=<id>` (app-06) :
//   ① attendre que l'application soit prête, SANS consommer d'essai de contenu
//      (sinon le budget de 12 essais est brûlé par le démarrage lui-même) ;
//   ② mémoriser l'id au premier passage — `goTo()` fait un `pushState("#irl")`,
//      donc toute navigation pendant l'attente effacerait le lien ;
//   ③ le corps entier sous `try` : une exception REPLANIFIE au lieu de conclure.
// Le hash n'est jamais nettoyé ici (comportement d'origine conservé) : un
// rechargement doit pouvoir retenter le lien.
function _irlLienAppPrete() {
  if (document.documentElement.classList.contains("passio-locked")) return false;
  if (typeof state === "undefined" || !state || !state.seed) return false;
  if (typeof allEvents !== "function" || typeof openEventDetails !== "function") return false;
  var l = document.getElementById("landing");
  if (l && l.classList.contains("active")) return false;
  var o = document.getElementById("onboarding");
  if (o && o.classList.contains("active")) return false;
  return true;
}

var IRL_EVENT_HASH_RE = /^#irl-event-([\w-]{1,100})$/;
var _irlEvLinkId = "";
var _irlEvLinkEssais = 0;    // « l'événement n'est pas encore chargé »
var _irlEvLinkAttentes = 0;  // « l'application n'est pas encore prête »
var _irlEvLinkTimer = null;
var _irlEvLinkLecture = null;
var _irlEvLinkReprise = null; // ouverture depuis l’écran courant, sans entrée d’historique intermédiaire

function _irlEvLinkTerminer() {
  clearTimeout(_irlEvLinkTimer);
  _irlEvLinkTimer = null;
  _irlEvLinkLecture = null;
  _irlEvLinkReprise = null;
  _irlEvLinkId = ""; _irlEvLinkEssais = 0; _irlEvLinkAttentes = 0;
}

async function _irlEvLinkCharger(id) {
  const lecture = { etat: state, uid: MY_UID, hash: location.hash };
  _irlEvLinkLecture = lecture;
  let activites;
  try { activites = await supaLoadEvents(null, id); }
  catch (e) {
    if (typeof diagLog === "function") diagLog("irl_lien : lecture de l’activité interrompue");
    activites = null;
  }
  // Une réponse tardive ne doit ni ouvrir une autre invitation ni alimenter le
  // cache d’un autre compte. goTo() peut changer le hash sans hashchange.
  if (_irlEvLinkLecture !== lecture || _irlEvLinkId !== id) return;
  if (location.hash !== lecture.hash || state !== lecture.etat || MY_UID !== lecture.uid) {
    _irlEvLinkTerminer();
    return;
  }
  _irlEvLinkLecture = null;
  if (!_irlLienAppPrete()) { _irlEvLinkReplanifier(); return; }
  if (activites && activites.length === 1 && activites[0].id === id) {
    fusionnerEvenementsServeur(activites);
    if (_irlEvLinkReprise) _irlEvLinkReprise.relire = false;
    _irlEvLinkAvancer();
    return;
  }
  _irlEvLinkTerminer();
  toast(activites ? "Activité introuvable ou supprimée" : "Impossible de charger l’activité. Réessaie dans un instant.");
}

function _irlEvLinkReplanifier() {
  if (_irlEvLinkTimer) return;
  _irlEvLinkTimer = setTimeout(function () {
    _irlEvLinkTimer = null;
    _irlEvLinkAvancer();
  }, 700);
}

function _openIrlEventFromHash() {
  const m = IRL_EVENT_HASH_RE.exec(location.hash || "");
  if (!m) return false;
  if (m[1] !== _irlEvLinkId || _irlEvLinkReprise) {
    _irlEvLinkTerminer();
    _irlEvLinkId = m[1];
  }
  return _irlEvLinkAvancer();
}

function _irlEvLinkAvancer() {
  const id = _irlEvLinkId;
  if (!id) return false;
  const reprise = _irlEvLinkReprise;
  if (reprise && (location.hash !== reprise.hash || state !== reprise.etat || MY_UID !== reprise.uid)) {
    _irlEvLinkTerminer();
    return false;
  }

  try {
    // Bornée : aucun minuteur ne doit tourner seul indéfiniment. 600 × 700 ms
    // ≈ 7 min, le temps d'une inscription depuis un lien partagé.
    if (!_irlLienAppPrete()) {
      if (++_irlEvLinkAttentes <= 600) _irlEvLinkReplanifier();
      return false;
    }
    if (!(reprise && reprise.relire) && allEvents().some(e => e.id === id)) {
      // ⚠️ L'id mémorisé est CONSOMMÉ ici. Sans ça, il survivrait à l'ouverture
      // et le moindre `hashchange` ultérieur (un retour arrière vers « #feed »,
      // par exemple) rouvrirait la fiche sans que personne ne l'ait demandé.
      _irlEvLinkTerminer();
      if (!reprise && typeof goTo === "function") goTo("irl");
      const remplaceModale = !!(reprise && reprise.fermerModale);
      if (remplaceModale) closeModal();
      openEventDetails(id, remplaceModale);
      if (reprise && typeof reprise.apresOuverture === "function" && window._openEventDetailId === id) {
        const fiche = document.getElementById("eventDetailPage");
        if (fiche && fiche.style.display !== "none") reprise.apresOuverture();
      }
      return true;
    }
    if (window._supaReal && typeof supaLoadEvents === "function") {
      if (!_irlEvLinkLecture) _irlEvLinkCharger(id);
      return false;
    }
    // Le client n'est pas encore connecté : laisser le démarrage remplir le cache.
    if (++_irlEvLinkEssais <= 12) { _irlEvLinkReplanifier(); return false; }
    _irlEvLinkTerminer();
    toast("Activité introuvable ou supprimée");
    return false;
  } catch (e) {
    // Ne JAMAIS conclure sur une exception : c'est exactement ce qui tuait la
    // reprise en silence. On replanifie dans le budget d'attente.
    if (++_irlEvLinkAttentes <= 600) _irlEvLinkReplanifier();
    return false;
  }
}
// Un lien collé pendant que l'application tourne. ⚠️ On sort si le hash n'est
// PAS un lien d'événement : brancher `_openIrlEventFromHash` directement ferait
// agir l'id encore mémorisé sur un `hashchange` sans rapport. Budget neuf
// seulement si la CIBLE change, sinon une page qui réécrit son hash ré-armerait
// le compteur sans fin.
window.addEventListener("hashchange", function () {
  if (!IRL_EVENT_HASH_RE.test(location.hash || "")) {
    if (_irlEvLinkLecture || _irlEvLinkReprise) _irlEvLinkTerminer();
    return;
  }
  _openIrlEventFromHash();
});
// ── Proposer les rappels par push, juste après « Je viens » (2026-10-05) ────
// Le serveur pousse la veille et 2 h avant (supabase/functions/_shared/rappels.js)
// — sur les seuls appareils ABONNÉS. Or la seule demande de permission de
// l'application partait à l'ouverture d'une conversation privée : quelqu'un
// qui rejoint une activité depuis un lien WhatsApp n'était jamais abonné, et le
// rappel le plus utile ne lui serait jamais parvenu. Le moment juste est
// l'inscription confirmée : la raison est évidente, le geste est frais.
// Règles : jamais sans compte réel ; jamais si le navigateur ne sait pas pousser
// (Safari hors application installée) ; permission déjà accordée → abonnement
// silencieux ; refusée → on n'insiste jamais ; « Plus tard » → pas avant 14 jours ;
// jamais pour une activité qui commence dans moins de 2 h (aucun rappel ne
// partirait) ; jamais par-dessus une fenêtre ouverte (`openModal` n'empile pas).
// Coupures : `localStorage.passio_rappels_push_v1="0"` ou `window.PASSIO_RAPPELS_PUSH=false`.
var RAPPELS_PROPOSES_KEY = "passio_rappels_proposes_v1";
var RAPPELS_REPOS_MS = 14 * 864e5;

function rappelsPushActifs() {
  if (window.PASSIO_RAPPELS_PUSH === false) return false;
  try { return localStorage.getItem("passio_rappels_push_v1") !== "0"; } catch (e) { return true; }
}

/** Le verdict, sans rien afficher : "proposer" | "abonner" | une raison de se taire. */
function _rappelsVerdict(ev, maintenant) {
  if (!rappelsPushActifs()) return "coupe";
  if (!ev || !(ev.date - maintenant > 2 * 3600e3 + 5 * 60e3)) return "trop_tard";
  if (typeof _uidEstUnCompte !== "function" || !_uidEstUnCompte()) return "sans_compte";
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return "non_supporte";
  if (Notification.permission === "granted") return "abonner";
  if (Notification.permission !== "default") return "refuse";
  try {
    var dernier = Number(localStorage.getItem(RAPPELS_PROPOSES_KEY) || 0);
    if (dernier && maintenant - dernier < RAPPELS_REPOS_MS) return "repos";
  } catch (e) {}
  var b = document.getElementById("modalBackdrop");
  if (b && b.classList.contains("active")) return "fenetre_ouverte";
  return "proposer";
}

var RAPPELS_BANDEAU_MS = 30000;
var _bandeauRappelsMinuteur = null;
// ═══════════════════════════════════════════════════════════════════════════
// « VIENS AVEC UN AMI » APRÈS S'ÊTRE INSCRIT (2026-11-30)
//
// Mesuré en production le jour même : 4 comptes actifs sur 7 jours, 3 activités
// créées en 30. L'organisateur se voit proposer d'inviter (`proposerInvitation-
// Activite`), le PARTICIPANT jamais — or c'est lui, à l'instant où il vient de
// dire « je viens », qui a le plus envie de ne pas y aller seul. Même bandeau
// non bloquant que les rappels (on ne recouvre pas la fiche), le même lien
// (`inviterActivite` → `lienPartageDe`, SEULE source), parti du CLIC.
// ⚠️ UN SEUL BANDEAU À LA FOIS : si les rappels sont proposés, on se tait.
// ⚠️ SEULEMENT une activité PUBLIQUE, connue du serveur, dont je ne suis pas
// l'organisateur : une activité privée ou locale mènerait l'ami à une porte
// fermée. Une DEMANDE en attente de validation, elle, compte : l'activité reste
// publique, l'ami pourra demander à son tour.
// ⚠️ UNE FOIS PAR ACTIVITÉ (mémoire bornée) : jamais une relance.
// Coupures : `localStorage.passio_invite_apres_inscription_v1 = "0"` ou
// `window.PASSIO_INVITE_APRES_INSCRIPTION = false`.
// ═══════════════════════════════════════════════════════════════════════════
var INVITER_AMI_KEY = "passio_inviter_ami_vus_v1";
function _inviterAmiActif() {
  try {
    if (window.PASSIO_INVITE_APRES_INSCRIPTION === false) return false;
    if (localStorage.getItem("passio_invite_apres_inscription_v1") === "0") return false;
  } catch (e) {}
  return true;
}
function _inviterAmiDejaVus() {
  try { var l = JSON.parse(localStorage.getItem(INVITER_AMI_KEY) || "[]"); return Array.isArray(l) ? l : []; }
  catch (e) { return []; }
}
function _fermerBandeauInviterAmi() {
  var b = document.getElementById("bandeauInviterAmi");
  if (b) { if (b._minuteur) clearTimeout(b._minuteur); b.remove(); }
}
function proposerInviterAmi(ev) {
  if (!ev || !ev.id || !_inviterAmiActif()) return false;
  if (!ev.fromSupabase || activiteEstPrivee(ev) || _eventIsCancelled(ev)) return false;
  var meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  if (ev.organizerId && ev.organizerId === meId) return false;
  if (document.getElementById("bandeauRappels")) return false;
  // Une fenêtre ouverte : on ne pose rien (même règle que `_rappelsVerdict`) —
  // et `inviterActivite` finit par `closeModal()`, qui la fermerait.
  var fond = document.getElementById("modalBackdrop");
  if (fond && fond.classList.contains("active")) return false;
  var vus = _inviterAmiDejaVus();
  if (vus.indexOf(String(ev.id)) >= 0) return false;

  _fermerBandeauInviterAmi();
  var d = fmtEventDate(ev.date);
  var quand = [d.day, d.month].filter(Boolean).join(" ") + (d.time ? ", " + d.time : "");
  var b = document.createElement("div");
  b.id = "bandeauInviterAmi";
  b.className = "bandeau-rappels";
  b.setAttribute("role", "region");
  b.setAttribute("aria-label", "Inviter un ami");
  b.innerHTML = '<div class="bandeau-rappels-texte"><div class="bandeau-rappels-titre">Tu y vas avec quelqu\'un ?</div>'
    + '<div class="bandeau-rappels-sous">Envoie <b>' + escapeHtml(ev.title || "l'activité")
    + '</b> à un ami : le lien l\'amène directement dessus.</div></div>'
    + '<div class="bandeau-rappels-actions"><button type="button" class="btn primary" id="_inviterAmiBtn">' + shareIconSvg(16) + ' Inviter un ami</button>'
    + '<button type="button" class="btn ghost" id="_inviterAmiTard">Plus tard</button></div>';
  var page = document.getElementById("eventDetailPage");
  var ficheOuverte = !!(page && page.style.display && page.style.display !== "none");
  if (ficheOuverte) { b.classList.add("bandeau-rappels-fiche"); page.appendChild(b); }
  else document.body.appendChild(b);
  // Écouteurs posés en code : le titre vient d'un tiers, jamais dans un onclick.
  b.querySelector("#_inviterAmiBtn").addEventListener("click", function () {
    _fermerBandeauInviterAmi();
    inviterActivite(ev, quand);
  });
  b.querySelector("#_inviterAmiTard").addEventListener("click", function () {
    _fermerBandeauInviterAmi();
    try { if (window.tel && tel.action) tel.action("inviter_ami_plus_tard", { v: 1 }); } catch (e) {}
  });
  b._minuteur = setTimeout(_fermerBandeauInviterAmi, RAPPELS_BANDEAU_MS);
  // Marqué « vu » une fois le bandeau RÉELLEMENT posé : une exception plus haut
  // ne doit pas l'éteindre pour toujours sur cette activité.
  vus.push(String(ev.id));
  try { localStorage.setItem(INVITER_AMI_KEY, JSON.stringify(vus.slice(-50))); } catch (e) {}
  try { if (window.tel && tel.action) tel.action("inviter_ami_propose", { v: 1 }); } catch (e) {}
  return true;
}

function _fermerBandeauRappels() {
  if (_bandeauRappelsMinuteur) { clearTimeout(_bandeauRappelsMinuteur); _bandeauRappelsMinuteur = null; }
  var b = document.getElementById("bandeauRappels");
  if (b) b.remove();
}
function _ouvrirBandeauRappels(ev) {
  _fermerBandeauRappels();
  var b = document.createElement("div");
  b.id = "bandeauRappels";
  b.className = "bandeau-rappels";
  b.setAttribute("role", "region");
  b.setAttribute("aria-label", "Rappels de l'activité");
  b.innerHTML = '<div class="bandeau-rappels-texte"><div class="bandeau-rappels-titre">Un rappel avant d\'y aller ?</div>'
    + '<div class="bandeau-rappels-sous">On te prévient la veille et 2 h avant <b>' + escapeHtml(ev.title || "ton activité")
    + '</b>, même si l\'appli est fermée.</div></div>'
    + '<div class="bandeau-rappels-actions"><button type="button" class="btn primary" id="_rappelsOuiBtn" onclick="activerRappelsActivite()">Activer les rappels</button>'
    + '<button type="button" class="btn ghost" onclick="reporterRappelsActivite()">Plus tard</button></div>';
  // Fiche ouverte : le bandeau vit DANS la fiche (le dialogue — Tab l'atteint), au-
  // dessus de son pied, dont il suit la hauteur MESURÉE (`--fiche-pied`) : le pied
  // grandit juste après l'inscription. Sinon : au-dessus de la barre du bas.
  var page = document.getElementById("eventDetailPage");
  var ficheOuverte = !!(page && page.style.display && page.style.display !== "none");
  if (ficheOuverte) { b.classList.add("bandeau-rappels-fiche"); page.appendChild(b); }
  else document.body.appendChild(b);
  _bandeauRappelsMinuteur = setTimeout(_fermerBandeauRappels, RAPPELS_BANDEAU_MS);
}

function proposerRappelsActivite(ev) {
  var v = _rappelsVerdict(ev, Date.now());
  if (v === "abonner") {
    // Rien n'est promis ici, mais un échec laisse une trace (sujet 139).
    if (typeof ensureCallPushSubscription === "function") {
      Promise.resolve(ensureCallPushSubscription()).then(function (ok) {
        if (ok === false) { try { diagLog("rappels : abonnement push non enregistré"); } catch (e) {} }
      }, function () {});
    }
    return v;
  }
  if (v !== "proposer") return v;
  try { localStorage.setItem(RAPPELS_PROPOSES_KEY, String(Date.now())); } catch (e) {}
  // 2026-11-27 (ergonomie d) : la proposition s'ouvrait en FEUILLE, par-dessus la
  // fiche, à l'instant même où l'on venait de s'inscrire — l'état du pied et la
  // confirmation passaient dessous. C'est désormais un bandeau qui ne bloque rien :
  // la fiche reste lisible et utilisable, le bandeau se ferme seul.
  _ouvrirBandeauRappels(ev);
  try { if (window.tel && tel.action) tel.action("rappels_proposes", { delai_h: Math.round((ev.date - Date.now()) / 3600e3) }); } catch (e) {}
  return v;
}

// Le clic EST le geste qu'exige `Notification.requestPermission`.
async function activerRappelsActivite() {
  _fermerBandeauRappels();
  var perm = "default";
  try { perm = await Notification.requestPermission(); } catch (e) {}
  try { if (window.tel && tel.action) tel.action("rappels_actives", { verdict: String(perm) }); } catch (e) {}
  if (perm !== "granted") { toast("Rappels non activés — tu peux les autoriser dans les réglages du téléphone"); return false; }
  // ⚠️ LA PROMESSE SUIT LE VERDICT DE L'ABONNEMENT (2026-11-27, sujet 139) : sans
  // ligne push_subscriptions, aucun rappel ne part — « C'est noté » mentait. On
  // le dit, et la proposition pourra revenir (la marque de repos est levée).
  var abonne = false;
  try { abonne = (typeof ensureCallPushSubscription === "function") && (await ensureCallPushSubscription()) === true; } catch (e) { abonne = false; }
  if (!abonne) {
    try { localStorage.removeItem(RAPPELS_PROPOSES_KEY); } catch (e) {}
    try { if (window.tel && tel.action) tel.action("rappels_actives", { verdict: "abonnement_ko" }); } catch (e) {}
    toast("Rappels pas encore activés sur ce téléphone — réessaie plus tard", "warning");
    return false;
  }
  toast("C'est noté : rappel la veille et 2 h avant ⏰");
  return true;
}

function reporterRappelsActivite() {
  _fermerBandeauRappels();
  try { if (window.tel && tel.action) tel.action("rappels_plus_tard", {}); } catch (e) {}
}

// Tap sur un rappel d'activité (ou le digest) pendant que l'application est
// OUVERTE : le service worker la met au premier plan et lui confie l'activité
// (sw.js, `OUVRIR_ACTIVITE`). On passe par le hash : c'est le routeur ci-dessus
// qui attend l'application et retente le chargement — jamais un second chemin.
function _ouvrirActiviteDepuisNotification(id) {
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) return false;
  var cible = "#irl-event-" + id;
  if (location.hash !== cible) location.hash = cible;
  else _openIrlEventFromHash();
  return true;
}

// Depuis l’app, la fiche pose déjà sa propre entrée d’historique. Une seconde
// entrée #irl-event-ID la rouvrirait au retour arrière après sa fermeture.
function _ouvrirLienActivite(id, apresOuverture, options = {}) {
  if (typeof id !== "string" || !LIEN_COURT_ID_RE.test(id)) return false;
  _irlEvLinkTerminer();
  _irlEvLinkId = id;
  _irlEvLinkReprise = { hash: location.hash, etat: state, uid: MY_UID, apresOuverture,
    relire: options.relire, fermerModale: options.fermerModale };
  _irlEvLinkAvancer();
  return true;
}
if (typeof navigator !== "undefined" && navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
  navigator.serviceWorker.addEventListener("message", function (e) {
    var d = e && e.data;
    if (d && d.type === "OUVRIR_ACTIVITE") _ouvrirActiviteDepuisNotification(d.id);
  });
}
(function _irlDeepLinkBoot() {
  // ⚠️ 2026-11-27 (sujet 213) : la fiche pose « #event-<id> » (entrée
  // d'historique d'overlay) que AUCUN routeur ne relit — un rechargement (ou une
  // adresse copiée) retombait sur le Fil, sans un mot. Au DÉMARRAGE seulement
  // (jamais sur hashchange : un retour arrière rouvrirait la fiche fermée), on
  // le traduit en lien profond, que le routeur ci-dessous sait ouvrir.
  try {
    const ancien = /^#event-([\w-]{1,100})$/.exec(location.hash || "");
    if (ancien) history.replaceState(null, "", "#irl-event-" + ancien[1]);
  } catch (e) {}
  if (!IRL_EVENT_HASH_RE.test(location.hash || "")) return;
  // Après le gate + le boot (les événements Supabase arrivent en différé).
  _irlEvLinkTimer = setTimeout(function () {
    _irlEvLinkTimer = null;
    _openIrlEventFromHash();
  }, 1200);
})();
// En prod le bloc app est injecté APRÈS le code d'accès : le sondage ci-dessus
// peut partir alors que `boot()` n'a pas encore tourné. On repart proprement au
// signal, en remettant les compteurs à zéro (piège consigné dans CLAUDE.md).
window.addEventListener("passio:app-ready", function () {
  if (!_irlEvLinkId && !IRL_EVENT_HASH_RE.test(location.hash || "")) return;
  _irlEvLinkAttentes = 0; _irlEvLinkEssais = 0;
  if (_irlEvLinkId) _irlEvLinkAvancer(); else _openIrlEventFromHash();
});

// Partage d'un événement : Web Share API si dispo, sinon copie du lien.
// Partage d'un événement : mêmes deux options que sharePost (app-03) —
// « dans mon feed » (crée un post-repost cliquable) ou « en dehors » (Web Share
// / copie du lien profond). Le partage in-feed est demandé au même niveau que
// les carnets CDV.
function shareEvent(id) {
  const ev = allEvents().find(e => e.id === id);
  if (!ev) { toast("Activité introuvable."); return; }
  // Lien COURT en production (aperçu de l'activité chez WhatsApp, iMessage…) : app-06.
  const rawUrl = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", id) : location.origin + location.pathname + "#irl-event-" + id;
  const url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "event", id, navigator.share ? "native" : "clipboard") : rawUrl;
  const d = fmtEventDate(ev.date);
  const quand = d.day + " " + d.month + " à " + _eventTimeLabel(ev);
  ouvrirFeuillePartage({
    quoi: "activité", titre: ev.title || "Activité", extrait: quand + (ev.city ? " · " + ev.city : ""),
    url: url,
    // Texte court et engageant (2026-11-14) : l'aperçu montre déjà titre et photo.
    message: _messagePartageActivite(ev, quand),
    voit: "La personne qui reçoit le lien voit l'activité et peut s'y inscrire, même sans compte.",
    idEnvoyer: "_shareEvOutBtn", idRepublier: "_shareEvInFeedBtn",
    republier: function () { shareEventInFeed(id); },
    inviter: function () { closeModal(); openEventInvite(id); },
    // 2026-12-16 (« le partager où on veut, en story ») : l'image 9:16 avec les places restantes.
    story: (window.PassioStoryRencontre && PassioStoryRencontre.actif())
      ? function () { try { closeModal(); } catch (e) {} PassioStoryRencontre.ouvrir(id); } : null,
  });
}
// Le message d'un partage d'activité DIT les places quand il en reste peu
// (« 🔥 Plus que 4 places ! ») — c'est ce qui fait venir du monde. Rien
// d'inventé : `PassioStoryRencontre.places` se tait quand le nombre est inconnu.
function _messagePartageActivite(ev, quand) {
  let tete = "Ça te dit ? ";
  try {
    const p = window.PassioStoryRencontre && PassioStoryRencontre.places(ev);
    if (p && p.n > 0 && p.n <= 10) tete = p.court + " ";
  } catch (e) { try { diagLog("partage activité : places — " + (e && e.message)); } catch (_) {} }
  return tete + (ev.title || "Une activité") + ", " + quand + _evLieuPhrase(ev) + " 👇";
}

// Crée un post « repost » de l'événement dans le feed (miroir de sharePostInFeed
// app-03). L'aperçu cliquable est porté par sharedReelData.kind==="event", qui se
// synchronise via la colonne shared_data (pas de FK, pas de changement de schéma)
// et se re-parse au chargement Supabase — donc visible cross-compte.
async function shareEventInFeed(id) {
  const btn = document.getElementById("_shareEvInFeedBtn");
  // Porte invité (2026-11-27, sujet 153) : un visiteur a un MY_UID « u_xxx »
  // fabriqué, la garde ci-dessous ne l'arrêtait jamais — publication purement locale.
  if (window.requireAuthentication && !requireAuthentication("publier")) return;
  if (btn) { btn.disabled = true; btn.textContent = "Partage en cours…"; }

  if (typeof MY_UID === "undefined" || !MY_UID) {
    toast("Connexion requise pour partager cette activité.");
    closeModal();
    return;
  }

  const ev = allEvents().find(e => e.id === id);
  if (!ev) { toast("Activité introuvable."); closeModal(); return; }

  try { window.tel && tel.action("share_event", { eventId: id }); } catch (e) {}

  // ⚠️ Refus AVANT la mutation locale — cf. `mePublish` (app-08).
  if (typeof publicationRefuseeFautePassion === "function"
      && publicationRefuseeFautePassion(passionDeRepartage(ev.passion))) {
    if (btn) { btn.disabled = false; btn.textContent = "Republier dans mon fil"; }
    closeModal();
    return;
  }
  const authorName = await _nomAuteurActivite();
  const newPost = _postActiviteAuFil(ev, authorName, "post_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9));

  if (!state.userPosts) state.userPosts = [];
  state.userPosts.push(newPost);
  saveState();

  closeModal();
  setTimeout(() => { goTo("feed"); setTimeout(() => renderFeed(), 100); }, 100);
  toast("Activité partagée dans ton fil.");

  if (typeof supa !== "undefined" && supa) {
    try {
      const syncPromise = supaPublishPostWithRetry(newPost);
      const timeout = new Promise(resolve => setTimeout(() => resolve(false), 5000));
      const ok = await Promise.race([syncPromise, timeout]);
      if (!ok) console.warn("⚠️ [SHARE-EVENT] Sync timeout — partagé localement uniquement");
    } catch (e) {
      console.warn("⚠️ [SHARE-EVENT] Erreur sync:", e.message);
    }
  }
}

async function _nomAuteurActivite() {
  const prof = currentProfile();
  const g = state.user.general || {};
  let authorName = g.username || (prof && prof.name) || "Moi";
  if (!g.username && typeof supa !== "undefined" && supa && MY_UID) {
    try {
      const { data } = await supa.from("profiles").select("username").eq("id", MY_UID).maybeSingle();
      if (data && data.username) { state.user.general.username = data.username; authorName = data.username; }
    } catch (e) {}
  }
  return authorName;
}

// La publication « carte d'activité » du fil — UNE seule fabrique, pour le
// partage manuel (`shareEventInFeed`) comme pour la publication automatique à
// la création (`publierActiviteAuFil`).
// Texte stocké EN CLAIR : renderPostHTML l'échappe une fois (pas de double
// échappement).
function _postActiviteAuFil(ev, authorName, postId) {
  const prof = currentProfile();
  const g = state.user.general || {};
  const passion = passionById(ev.passion) || { label: ev.passion || "", emoji: "📍" };
  const d = fmtEventDate(ev.date);
  const dateStr = d.day + " " + d.month + (d.time ? " · " + d.time : "");
  return {
    id: postId,
    type: "text",
    authorId: MY_UID,
    authorName: authorName,
    authorEmoji: (prof && prof.emoji) || g.emoji || "✨",
    authorColor: (prof && prof.color) || g.color || "#8b5cf6",
    text: `📍 A partagé une activité\n\n${ev.title}\n${passion.emoji} ${passion.label}${ev.city ? " · " + ev.city : ""} · ${dateStr}`,
    passion: passionDeRepartage(ev.passion),   // cf. `sharePostInFeed` (app-03)
    mood: "irl",
    createdAt: Date.now(),
    timestamp: Date.now(),
    likes: 0,
    comments: [],
    sharedReelData: {
      kind: "event",
      id: ev.id,
      title: ev.title || "Événement",
      city: ev.city || "",
      venue: ev.venue || "",
      date: ev.date || null,
      passion: ev.passion || null,
      // Description, pour la carte du fil tant que l'activité n'est pas chargée.
      desc: String(ev.desc || "").slice(0, 280),
      // Photo de l'activité, pour la carte du fil (jamais de base64 en base).
      coverUrl: /^https?:/.test(String(ev.coverUrl || "")) ? ev.coverUrl : "",
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// UNE ACTIVITÉ CRÉÉE APPARAÎT DANS LE FIL (2026-10-23)
//
// Signalé le jour même : Jerem crée « Via ferrata » (ligne `events` présente,
// statut actif), et rien n'arrive dans le fil — ni chez lui, ni chez ceux qui
// le suivent. Créer une activité n'écrivait QUE dans `events` ; la seule carte
// du fil était celle du bouton « Partager dans mon feed » de la fiche, que
// personne ne va chercher sur sa propre activité.
// Désormais la création publie la carte, sans geste de plus.
// ⚠️ IDENTIFIANT DÉTERMINISTE `post_ev_<idActivité>` : c'est lui qui empêche le
// doublon (la clé primaire refuse une seconde ligne), entre la création et le
// rattrapage, et entre deux appareils du même compte.
// ⚠️ UNE carte par création, même récurrente : les occurrences suivantes ne
// publient rien (six cartes d'un coup noieraient le fil).
// ⚠️ SILENCIEUSE : ni `closeModal`, ni `goTo` — la proposition d'invitation est
// à l'écran juste après la création, et `openModal` n'empile pas.
// Coupures : `localStorage.passio_activite_au_fil_v1 = "0"` ou
// `window.PASSIO_ACTIVITE_AU_FIL = false`.
// ═══════════════════════════════════════════════════════════════════════════
var ACTIVITE_AU_FIL_FENETRE_MS = 7 * 86400000;

function _activiteAuFilActive() {
  try {
    if (window.PASSIO_ACTIVITE_AU_FIL === false) return false;
    if (localStorage.getItem("passio_activite_au_fil_v1") === "0") return false;
  } catch (e) {}
  return true;
}

function _postIdActiviteAuFil(evId) { return "post_ev_" + evId; }

// Une carte de cette activité existe-t-elle déjà dans ce que l'appareil connaît ?
function _activiteDejaAuFil(evId) {
  const autoId = _postIdActiviteAuFil(evId);
  const listes = [state.userPosts, state.supabasePosts, window._feedExtraPosts];
  return listes.some(l => Array.isArray(l) && l.some(p => p && (p.id === autoId
    || (p.authorId === MY_UID && p.sharedReelData && p.sharedReelData.kind === "event" && p.sharedReelData.id === evId))));
}

// ── « Publier aussi dans le fil » : un CHOIX, plus un automatisme (2026-11-23) ──
// Demande de Benjamin : une invitation envoyée depuis une conversation partait
// aussi en carte dans le fil Découvrir. Le formulaire porte une case (`#evAuFil`),
// cochée pour une création ordinaire (comportement d'avant), DÉCOCHÉE quand on
// invite depuis une conversation. Une activité refusée au fil est mémorisée dans
// `state.user.activitesHorsFil` (synchronisé avec l'état du compte, donc vu par
// ses autres appareils) : ni la création ni le rattrapage ne la publient.
// Sans la case (ancien formulaire, coupure), le défaut reste « au fil ».
var ACTIVITES_HORS_FIL_MAX = 200;
function _lireChoixAuFil() {
  if (_lireVisibilite() === "privee") return false;
  const c = document.getElementById("evAuFil");
  return c ? !!c.checked : true;
}

// ── Activité PRIVÉE (2026-11-26) ────────────────────────────────────────────
// Demande de Benjamin : « une invitation ciblée et privée ». Le formulaire de
// création porte un choix Publique / Privée (`input[name=evVisibilite]`).
// Privée : `events.visibilite = 'privee'`, et la BASE (RLS,
// `migration_activites_privees_2026-11-26.sql`) ne la montre qu'à
// l'organisation, aux invités (`event_invites`, écrits par
// `supaInviterActivite` à chaque invitation) et aux inscrits. Jamais de carte
// au fil. Défaut : Publique ; Privée quand on invite depuis une conversation.
function _lireVisibilite() {
  const c = document.querySelector('input[name="evVisibilite"]:checked');
  return c && c.value === "privee" ? "privee" : "publique";
}
function majChoixVisibilite() {
  const fil = document.querySelector("#modalContent .ev-au-fil");
  if (fil) fil.hidden = _lireVisibilite() === "privee";
}
function poserChoixVisibilite(valeur) {
  const r = document.getElementById(valeur === "privee" ? "evVisPrivee" : "evVisPublique");
  if (r) r.checked = true;
  majChoixVisibilite();
}
function activiteEstPrivee(ev) { return !!(ev && ev.visibilite === "privee"); }

// Une activité rendue PRIVÉE après coup (2026-11-27) : sa carte du fil
// (`post_ev_<id>`, publiée par moi) passe par le même chemin qu'une suppression
// de publication (pierre tombale, quatre tableaux, file serveur) — jamais un
// simple filtre d'affichage, qui la laisserait revenir au prochain chargement.
function retirerCarteActiviteDuFil(evId) {
  if (!evId) return false;
  marquerActiviteHorsFil(evId);
  var postId = _postIdActiviteAuFil(evId);
  var post = (typeof findPostAnywhere === "function") ? findPostAnywhere(postId) : null;
  if (!post || typeof _estMonPost !== "function" || !_estMonPost(post)) return false;
  var chemins = (typeof _cheminsMediaPost === "function") ? _cheminsMediaPost(post) : [];
  marquerPostSupprime(postId);
  purgerPostsSupprimes();
  saveState();
  if (typeof _enqueuePostDelete === "function") _enqueuePostDelete(postId, chemins);
  try { if (typeof renderFeed === "function") renderFeed(); } catch (e) {}
  return true;
}

// Une activité RÉCURRENTE est une série de vraies activités (`seriesId`
// partagé, chacune sa ligne `events`). Inviter à l'une d'une série privée,
// c'est ouvrir TOUTES les dates que j'organise dans cette série : sans cela,
// l'invité ne voyait que la première (2026-11-26). Rend le verdict de la
// date INVITÉE seule : une autre date de la série restée locale (publication
// échouée, la clé étrangère refuse son invitation) ne doit pas faire tomber
// l'invitation elle-même — elle est notée au journal.
function _idsSerieActivite(ev) {
  var ids = [ev.id];
  if (!ev.seriesId) return ids;
  try {
    (state.userEvents || []).forEach(function (o) {
      if (o && o.id && o.seriesId === ev.seriesId && ids.indexOf(o.id) === -1
          && activiteEstPrivee(o) && (o.organizerId || o.authorId || MY_UID) === MY_UID) ids.push(o.id);
    });
  } catch (e) {}
  return ids.slice(0, 30);
}
function inviterSerieActivite(ev, userIds) {
  if (typeof supaInviterActivite !== "function") return Promise.resolve(false);
  var autres = _idsSerieActivite(ev).filter(function (id) { return id !== ev.id; });
  return supaInviterActivite(ev.id, userIds).then(function (ok) {
    if (ok) autres.forEach(function (id) {
      supaInviterActivite(id, userIds).then(function (o) {
        if (!o) { try { diagLog("invitation série privée refusée " + id); } catch (e) {} }
      });
    });
    return ok;
  });
}
function marquerActiviteHorsFil(evId) {
  if (!evId || !state.user) return;
  const l = Array.isArray(state.user.activitesHorsFil) ? state.user.activitesHorsFil : [];
  if (l.indexOf(evId) === -1) l.push(evId);
  state.user.activitesHorsFil = l.slice(-ACTIVITES_HORS_FIL_MAX);
  saveState();
}
function _activiteHorsFil(evId) {
  const l = state.user && state.user.activitesHorsFil;
  return Array.isArray(l) && l.indexOf(evId) > -1;
}

async function publierActiviteAuFil(ev) {
  if (!ev || !ev.id || !_activiteAuFilActive()) return false;
  if (activiteEstPrivee(ev)) return false;
  if (_activiteHorsFil(ev.id)) return false;
  if (!window._supaReal || typeof supaPublishPostWithRetry !== "function") return false;
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return false;
  const postId = _postIdActiviteAuFil(ev.id);
  // Supprimée par son auteur : elle ne revient jamais.
  if (typeof postSupprime === "function" && postSupprime(postId)) return false;
  if (_activiteDejaAuFil(ev.id)) return false;
  // Pas de toast ici : la passion de l'activité est déjà canonique (vérifiée
  // par `submitEvent`) ; un état qui ne l'est pas ne publie rien, en silence.
  if (!estPassionCanonique(passionDeRepartage(ev.passion))) return false;
  const newPost = _postActiviteAuFil(ev, await _nomAuteurActivite(), postId);
  if (_activiteDejaAuFil(ev.id)) return false;   // l'attente du nom a pu croiser un autre appel
  if (!state.userPosts) state.userPosts = [];
  state.userPosts.push(newPost);
  saveState();
  try {
    const feed = document.getElementById("screen-feed");
    if (feed && feed.classList.contains("active") && typeof renderFeed === "function") renderFeed();
  } catch (e) {}
  try { if (window.tel && tel.action) tel.action("activite_au_fil", { v: 1 }); } catch (e) {}
  try { return !!(await supaPublishPostWithRetry(newPost)); }
  catch (e) { console.warn("⚠️ [ACTIVITE-FIL] publication :", e && e.message); return false; }
}

// RATTRAPAGE : les activités créées avant ce correctif (ou dont la carte n'a
// pas pu partir) reçoivent leur carte à la prochaine ouverture de l'app par
// leur organisateur. Seulement les MIENNES, À VENIR, actives, créées depuis
// moins de 7 jours — jamais une vague de cartes sur un vieux compte.
// ⚠️ On demande au SERVEUR si une carte existe déjà (partage manuel compris :
// les deux portent `"id":"<activité>"` dans `shared_data`, colonne TEXTE) — le
// fil local ne porte que 60 publications.
// Une lecture en échec ne publie RIEN.
async function rattraperActivitesAuFil(events) {
  if (!_activiteAuFilActive() || !Array.isArray(events)) return 0;
  if (!window._supaReal || typeof supa === "undefined" || !supa) return 0;
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return 0;
  const maintenant = Date.now();
  // ⚠️ UNE SÉRIE SE JUGE EN ENTIER, AVANT TOUT AUTRE FILTRE (2026-11-27). La liste
  // arrive triée `created_at` décroissant : « la première rencontrée » d'une série
  // était donc sa DERNIÈRE date, alors que la carte de création est portée par la
  // PREMIÈRE (`post_ev_<première date>`). Ni la carte locale ni la question au
  // serveur — posées sur l'identifiant de cette dernière date — ne la trouvaient :
  // une SECONDE carte partait chez les abonnés à l'ouverture suivante, pour toute
  // série publique. On désigne donc d'abord la date qui porte la carte (la plus
  // tôt de la série, copies de création comprises), elle seule peut être
  // candidate, et une série dont une date quelconque a déjà sa carte ne reçoit rien.
  const porteuse = new Map();
  const serieAuFil = new Set();
  events.concat(state.userEvents || []).forEach(ev => {
    if (!ev || !ev.id || !ev.seriesId) return;
    if (_activiteDejaAuFil(ev.id)) serieAuFil.add(ev.seriesId);
    const p = porteuse.get(ev.seriesId);
    if (!p || Number(ev.date) < Number(p.date)) porteuse.set(ev.seriesId, ev);
  });
  const candidates = events.filter(ev => {
    if (!ev || !ev.id || ev.fromSupabase !== true) return false;
    if (ev.seriesId && (serieAuFil.has(ev.seriesId) || porteuse.get(ev.seriesId).id !== ev.id)) return false;
    if (_activiteHorsFil(ev.id)) return false;
    if ((ev.organizerId || ev.authorId) !== MY_UID || ev.authorId !== MY_UID) return false;
    if ((ev.status || "active") !== "active") return false;
    if (!(Number(ev.date) > maintenant)) return false;
    if (!(Number(ev.createdAt) > maintenant - ACTIVITE_AU_FIL_FENETRE_MS)) return false;
    return !_activiteDejaAuFil(ev.id);
  });
  let publiees = 0;
  for (const ev of candidates.slice(0, 3)) {
    try {
      const { data, error } = await supa.from("posts").select("id")
        .eq("author_id", MY_UID)
        .like("shared_data", '%"id":"' + ev.id + '"%')
        .limit(1);
      if (error || !Array.isArray(data) || data.length) continue;
      if (await publierActiviteAuFil(ev)) publiees++;
    } catch (e) { console.warn("⚠️ [ACTIVITE-FIL] rattrapage :", e && e.message); }
  }
  return publiees;
}

// ════════════════════════════════════════════════════════════════════════
// COMMENTAIRES D'ÉVÉNEMENTS IRL (cross-compte via table event_comments).
// Cache mémoire par événement pour un rendu optimiste sans flash de chargement.
// ════════════════════════════════════════════════════════════════════════
// ⚠️ UNE seule référence : le MÊME objet que window._eventCommentsCache (lu par
// _findCommentThread app-04, les previews de cartes et la démo). Avant, cette var
// était un objet DISTINCT de window.* : les previews bulk chargées dans window
// restaient invisibles pour _renderEventComments (qui lit la var), et
// addEventComment réassignait window = var en JETANT les previews des autres
// événements.
var _eventCommentsCache = (window._eventCommentsCache = window._eventCommentsCache || {});
var EVENT_COMMENTS_LS_KEY = "passio_event_comments_v1";

// Cache localStorage best-effort (échec quota toléré) : les commentaires
// d'événements ne vivaient qu'en RAM → cartes vides au reload jusqu'à la réponse
// serveur, rien hors-ligne (P1 du rapport 2026-07-02). Le serveur reste la source
// de vérité (_setEventComments écrase au chargement) ; les commentaires de démo
// (_demo) sont exclus pour que les événements seed restent re-seedés.
function _persistEventComments() {
  clearTimeout(window._evCmtPersistT);
  window._evCmtPersistT = setTimeout(function () {
    try {
      var out = {};
      Object.keys(_eventCommentsCache).forEach(function (id) {
        var arr = (_eventCommentsCache[id] || []).filter(function (c) { return c && !c._demo; }).slice(-30);
        if (arr.length) out[id] = arr;
      });
      localStorage.setItem(EVENT_COMMENTS_LS_KEY, JSON.stringify({ comments: out, counts: window._eventCommentCounts || {} }));
    } catch (e) {}
  }, 400);
}
(function _hydrateEventCommentsFromLS() {
  try {
    var data = JSON.parse(localStorage.getItem(EVENT_COMMENTS_LS_KEY) || "null");
    if (!data) return;
    Object.keys(data.comments || {}).forEach(function (id) {
      if (!(_eventCommentsCache[id] || []).length)
        _eventCommentsCache[id] = (data.comments[id] || []).map(_normalizeThreadComment);
    });
    window._eventCommentCounts = window._eventCommentCounts || {};
    Object.keys(data.counts || {}).forEach(function (id) {
      if (window._eventCommentCounts[id] == null) window._eventCommentCounts[id] = data.counts[id];
    });
  } catch (e) {}
})();

// Applique la liste serveur EN PLACE (les références déjà distribuées — le
// thread.comments de _findCommentThread — restent valides), en conservant les
// commentaires optimistes locaux (ec_local_) pas encore renvoyés, puis persiste.
function _setEventComments(eventId, serverList) {
  var arr = _eventCommentsCache[eventId] = _eventCommentsCache[eventId] || [];
  var localOnly = arr.filter(function (lc) {
    return String(lc.id).indexOf("ec_local_") === 0
      && !(serverList || []).some(function (s) { return s.text === lc.text && Math.abs((s.at || 0) - (lc.at || 0)) < 60000; });
  });
  var merged = (serverList || []).concat(localOnly).map(_normalizeThreadComment);
  arr.length = 0;
  Array.prototype.push.apply(arr, merged);
  _persistEventComments();
  return arr;
}

// `opts.epingle === false` : ne pas relire l'épingle (un rechargement déclenché
// par le temps réel : le direct la tient déjà — RV-38, contre-revue du delta P3-B).
// ⚠️ LA FEUILLE N'EST LA CIBLE QUE SI ELLE EST OUVERTE (2026-11-27, sujet 132).
// `closeModal` retire seulement la classe `active` : #cmtThreadList et
// #cmtThreadInput restent dans le DOM. Les choisir sur leur seul data-thread
// laissait la fiche de la même activité sur « Chargement… », et l'envoi lisait le
// champ PÉRIMÉ (vide) de la feuille fermée → retour muet, pour toute activité.
// Rend la feuille si elle est ouverte sur CETTE activité, sinon null.
function _feuilleCmtEvtOuverte(eventId) {
  var bd = document.getElementById("modalBackdrop");
  var sheet = document.getElementById("cmtThreadList");
  if (!bd || !bd.classList.contains("active") || !sheet) return null;
  return sheet.getAttribute("data-thread") === String(eventId) ? sheet : null;
}

async function _loadEventComments(eventId, opts) {
  // Cible : la page détail (#eventCommentsList) OU la feuille inline ouverte depuis
  // une carte (#cmtThreadList). Sans ce 2ᵉ cas, commenter un événement depuis sa
  // carte n'affichait jamais les commentaires distants (early-return → "Chargement…").
  var box = _feuilleCmtEvtOuverte(eventId) || document.getElementById("eventCommentsList");
  if (!box) return;
  // ⚠️ UNE ACTIVITÉ D'EXEMPLE N'A RIEN EN BASE (2026-11-27, sujet 200) : la lecture
  // rendait [] et `_setEventComments` effaçait en place ses commentaires de
  // démonstration — la fiche disait « Aucun commentaire », la carte « 2 ». Même
  // garde que la liste, qui ne relit que les activités réelles.
  var _evCmt = _findCanonicalEvent(eventId);
  if (_evCmt && !_evCmt.fromSupabase && _estActiviteExemple(_evCmt)) {
    _renderEventComments(eventId);
    return true;
  }
  var list = [];
  if (typeof supaLoadEventComments === "function" && window._supaReal) {
    try { list = await supaLoadEventComments(eventId); } catch (e) { list = null; }
    // ⚠️ UNE LECTURE EN ÉCHEC N'EST PAS UNE DISCUSSION VIDE (2026-11-09) : on
    // garde ce que l'écran montre, on ne date pas la lecture, et l'appelant le
    // sait (`false`) — la relecture de repli du sujet `fil:` garde alors sa
    // cadence vive au lieu de croire la discussion calme.
    if (list === null) {
      try { diagLog("commentaires_activite : lecture impossible, liste conservée"); } catch (_e) {}
      // Peindre ce qu'on tient (cache, optimistes) : jamais « Chargement… » pour toujours.
      _renderEventComments(eventId);
      return false;
    }
    // L'instant de la dernière lecture RÉUSSIE : le sujet `fil:<id>` (app-08)
    // n'en refait pas une si celle-ci finit après son abonnement.
    window._eventCommentsLuA = window._eventCommentsLuA || {};
    window._eventCommentsLuA[eventId] = Date.now();
  }
  // Vérité serveur appliquée EN PLACE + optimistes locaux conservés + persistance.
  _setEventComments(eventId, list);
  _renderEventComments(eventId);
  // Interactions cross-compte (likes + réponses + emojis) via comment_interactions :
  // hydrate puis re-render avec le renderer riche unifié.
  if (typeof hydrateCommentInteractions === "function") {
    // `id` : le FIL (l'activité) — sans lui, aucune épingle n'est décidée (RV-38).
    hydrateCommentInteractions({ id: eventId, comments: _eventCommentsCache[eventId] }, opts).then(function(){ _persistEventComments(); _renderEventComments(eventId); });
  }
  return true;
}

// Aligne un commentaire IRL/CDV (author/at) sur la forme « post » attendue par le
// renderer unifié _renderCommentsList (authorName/createdAt + champs d'interaction).
function _normalizeThreadComment(c) {
  if (!c) return c;
  if (!c.authorName && c.author) c.authorName = c.author;
  if (c.createdAt == null && c.at != null) c.createdAt = c.at;
  if (c.at == null && c.createdAt != null) c.at = c.createdAt;
  if (!Array.isArray(c.replies)) c.replies = [];
  if (c.likes == null) c.likes = 0;
  if (!Array.isArray(c.likedBy)) c.likedBy = [];
  return c;
}

function setEventCommentSort(mode) {
  window._eventCommentSort = mode;
  var id = window._openEventDetailId;
  if (id) _renderEventComments(id);
}

function _renderEventComments(eventId) {
  // La feuille inline (#cmtThreadList) est prioritaire quand elle est ouverte : la
  // page détail (#eventDetailPage) reste dans le DOM en display:none après
  // fermeture, donc #eventCommentsList existe encore mais est caché → écrire
  // dedans plutôt que dans la feuille au 1er plan serait invisible.
  var box = _feuilleCmtEvtOuverte(eventId) || document.getElementById("eventCommentsList");
  if (!box) return;
  var list = (_eventCommentsCache[eventId] || []).map(_normalizeThreadComment);
  if (!list.length) {
    box.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:4px 0;">Aucun commentaire — lance la conversation !</div>';
    return;
  }
  var sortMode = window._eventCommentSort || "recent";
  var sorted = sortComments(list, sortMode);
  // LOT-48 (IRL-C67) : la liste unifiée porte déjà son tri (« Pertinents /
  // Récents ») ; la barre « Récents / Aimés » faisait deux tris l'un sous l'autre.
  var bar = "";
  // Renderer unifié : like / répondre / emoji / GIF / menu ⋯, comme le fil.
  box.innerHTML = bar + _renderCommentsList(sorted, eventId);
}

async function addEventComment(eventId) {
  // ⚠️ PORTE INVITÉ (2026-11-27, sujet 153) : le composeur de la FICHE appelle
  // directement ici, sans passer par `submitCommentSheet` qui la portait. Un
  // visiteur voyait son commentaire « publié », persisté, jamais en base. Posée
  // AVANT de lire le champ : le texte y reste. Inerte (true) hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("commenter")) return;
  // Feuille inline prioritaire QUAND ELLE EST OUVERTE sur cette activité (sujet
  // 132) : fermée, son champ reste dans le DOM et serait lu à tort.
  var inp = _feuilleCmtEvtOuverte(eventId)
    ? document.getElementById("cmtThreadInput")
    : document.getElementById("eventCommentInput");
  if (!inp) return;
  var text = inp.value.trim();
  if (!text) return;
  if (contientInterdit(text)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }
  // Sujet 199 : un exemple n'a pas de discussion en base — le texte RESTE dans le champ.
  if (_interactionExempleRefusee(eventId)) return;
  inp.value = "";
  return _envoyerCommentaireActivite(eventId, text, inp);
}

// Le chemin commun d'un commentaire d'activité — texte (`addEventComment`) ou GIF
// (`_postGifComment`, emoji-misc.js). Le GIF avait sa copie à lui, qui ne lisait
// pas le verdict (fantôme sur refus, doublon à la relecture) et ne notifiait
// jamais l'organisation (2026-11-27, sujet 151). `opts.gif` : pas de texte à
// rendre au champ, messages propres au GIF. Rend true si le commentaire tient.
async function _envoyerCommentaireActivite(eventId, text, inp, opts) {
  opts = opts || {};
  var ev = allEvents().find(function (e) { return e.id === eventId; });
  var name = (state.user.general && state.user.general.username) || state.user.name || "Moi";
  var myId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var optimistic = _normalizeThreadComment({ id: "ec_local_" + Date.now(), authorId: myId, author: name, authorName: name, text: text, at: Date.now(), createdAt: Date.now() });
  (_eventCommentsCache[eventId] = _eventCommentsCache[eventId] || []).push(optimistic);
  _persistEventComments();
  _renderEventComments(eventId);
  // Met à jour le compteur 💬 de la carte (optimiste) sans attendre un re-render.
  try {
    window._eventCommentCounts = window._eventCommentCounts || {};
    window._eventCommentCounts[eventId] = (window._eventCommentCounts[eventId] || 0) + 1;
    var _badge = document.querySelector('[data-evc="' + CSS.escape(String(eventId)) + '"]');
    if (_badge) peindreCommentairesPost(_badge, _eventCmtBadge(eventId));
  } catch (e) {}
  // Rafraîchit l'aperçu inline des commentaires sur la carte de l'événement.
  if (typeof _patchEventCommentsInline === "function") { try { _patchEventCommentsInline(eventId); } catch(e) {} }
  if (typeof supaAddEventComment === "function" && window._supaReal) {
    try {
      var realId = await supaAddEventComment(eventId, text);
      if (realId) { optimistic.id = realId; _persistEventComments(); }
      // ⚠️ ÉCHEC = ON LE DIT ET ON REND LE TEXTE (ETAT-09, audit du 2026-11-10).
      // L'échec était muet : le commentaire restait affiché sous un identifiant
      // local, persisté, vu de son seul auteur, pour toujours. Pour un COMPTE, il
      // est retiré et le texte revient dans le champ ; un visiteur n'a rien en
      // base, sa copie locale reste comme avant.
      else if (typeof _compteAuthReel === "function" && _compteAuthReel()) {
        _retirerCommentaireEvtNonEnvoye(eventId, optimistic, opts.gif ? null : text, inp,
          opts.gif ? "GIF non envoyé — réessaie" : null);
        return false;
      }
      // Notifier l'organisateur (interaction cross-compte sur SON événement).
      // Sur un commentaire ÉCRIT seulement (SRV-02 : la base exige la ligne réelle).
      if (realId && ev && ev.organizerId && ev.organizerId !== myId && typeof supaInsertNotif === "function") {
        supaInsertNotif(ev.organizerId, "event_comment", eventId, "a commenté ton événement");
      }
    } catch (e) {}
  }
  if (opts.gif) toast("GIF ajouté en commentaire 🎬");
  return true;
}

// Un GIF en commentaire d'activité (appelé par `_postGifComment`, emoji-misc.js).
function _gifCommentaireActivite(eventId, gifUrl) {
  if (window.requireAuthentication && !requireAuthentication("commenter")) return false;
  if (!gifUrl) return false;
  if (_interactionExempleRefusee(eventId)) return false;   // sujet 199
  _envoyerCommentaireActivite(eventId, String(gifUrl), null, { gif: true });
  return false;
}

// Retire le commentaire optimiste qu'un refus serveur a laissé sans ligne, et rend
// le texte à la personne : rien n'a été publié, l'écran ne doit pas le prétendre.
// `text` nul (un GIF) : rien à rendre au champ ; `message` remplace le toast.
function _retirerCommentaireEvtNonEnvoye(eventId, optimistic, text, inp, message) {
  var liste = _eventCommentsCache[eventId] || [];
  var i = liste.indexOf(optimistic);
  if (i >= 0) liste.splice(i, 1);
  _persistEventComments();
  try {
    if (window._eventCommentCounts && window._eventCommentCounts[eventId] > 0) window._eventCommentCounts[eventId]--;
    var badge = document.querySelector('[data-evc="' + CSS.escape(String(eventId)) + '"]');
    if (badge) peindreCommentairesPost(badge, _eventCmtBadge(eventId));
  } catch (e) {}
  try { _renderEventComments(eventId); } catch (e) {}
  if (typeof _patchEventCommentsInline === "function") { try { _patchEventCommentsInline(eventId); } catch (e) {} }
  if (text == null) { toast(message || "Commentaire non envoyé — réessaie", "warning"); return; }
  // Le champ VISIBLE (sujet 132) : la feuille ouverte sur cette activité, sinon la fiche.
  var champ = (_feuilleCmtEvtOuverte(eventId) ? document.getElementById("cmtThreadInput") : document.getElementById("eventCommentInput")) || inp;
  if (champ && !champ.value) champ.value = text;
  toast(message || "Commentaire non envoyé — ton texte est resté dans le champ");
}

function previewEventCover(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    const img = document.getElementById("evCoverPreviewImg");
    const placeholder = document.getElementById("evCoverPreviewPlaceholder");
    const removeBtn = document.getElementById("evCoverRemoveBtn");
    const dataInput = document.getElementById("evCoverData");
    if (img) { img.src = dataUrl; img.style.display = "block"; }
    if (placeholder) placeholder.style.display = "none";
    if (removeBtn) removeBtn.style.display = "block";
    if (dataInput) dataInput.value = dataUrl;
  };
  reader.readAsDataURL(file);
}

function removeEventCover() {
  const img = document.getElementById("evCoverPreviewImg");
  const placeholder = document.getElementById("evCoverPreviewPlaceholder");
  const removeBtn = document.getElementById("evCoverRemoveBtn");
  const dataInput = document.getElementById("evCoverData");
  const fileInput = document.getElementById("evCoverFile");
  if (img) { img.src = ""; img.style.display = "none"; }
  if (placeholder) placeholder.style.display = "block";
  if (removeBtn) removeBtn.style.display = "none";
  if (dataInput) dataInput.value = "";
  if (fileInput) fileInput.value = "";
}

// ══════════════════════════════════════════════════════════════════════════
// PONT FIL → IRL (drapeau `feed_irl_bridge_v1`) — Lot 1A.1
// ──────────────────────────────────────────────────────────────────────────
// Un CTA discret sur une carte du fil ouvre le formulaire IRL EXISTANT
// (openCreateEvent) en pré-remplissant au maximum deux données techniques :
// la passion déjà normalisée du post, et l'identifiant du post source. Aucun
// backend, aucune migration, aucun événement créé automatiquement.
//
// Drapeau : OFF par défaut. Soupape par appareil relue à CHAQUE rendu (et pas
// figée au chargement comme PASSIO_REALTIME_V*) → couper le pont ne demande ni
// redéploiement ni rechargement :
//     localStorage.passio_feed_irl_bridge_v1 = "1"  → pont actif
//     localStorage.passio_feed_irl_bridge_v1 = "0"  → pont coupé (kill switch)
//     window.PASSIO_FEED_IRL_BRIDGE_V1 = false      → coupure immédiate en mémoire
// ⚠️ Aucun texte libre de l'utilisateur (titre, description, commentaire) ne
// transite par une URL, un attribut inline, un log ou la télémétrie : seuls un
// identifiant technique et des booléens de présence circulent.
// ══════════════════════════════════════════════════════════════════════════
var FEED_IRL_BRIDGE_VERSION = "v1a1";

function feedIrlBridgeEnabled() {
  if (typeof window.PASSIO_FEED_IRL_BRIDGE_V1 === "boolean") return window.PASSIO_FEED_IRL_BRIDGE_V1;
  try {
    var v = localStorage.getItem("passio_feed_irl_bridge_v1");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch (e) {}
  return false; // défaut : OFF — le parcours Feed/IRL est strictement inchangé
}

// Éligibilité d'un post du fil. Un post qui PARTAGE déjà un événement IRL
// (sharedReelData.kind === "event") n'a pas besoin du pont.
function feedIrlBridgeEligible(p) {
  if (!feedIrlBridgeEnabled()) return false;
  if (!p || !p.id) return false;
  if (p.sharedReelData && p.sharedReelData.kind === "event") return false;
  return true;
}

// Passion NORMALISÉE du post : on ne renvoie un id que s'il correspond à une
// passion réellement connue. Une valeur libre/inconnue vaut « absente ».
function feedIrlBridgePassion(p) {
  var id = p && p.passion;
  if (!id || typeof id !== "string") return "";
  if (typeof allPassions !== "function") return "";
  var found = allPassions().find(function (x) { return x && x.id === id; });
  return found ? found.id : "";
}

// Métadonnées AUTORISÉES : version, état effectif du drapeau, présence/absence
// de la passion et de la référence. Rien d'autre.
// ⚠️ `has_psn` et non `has_passion` : le filtre PII de js/telemetry.js rejette
// toute clé contenant « pass ». Nommer la clé « has_passion » la ferait
// disparaître en silence — l'événement serait émis, la donnée jamais reçue.
function feedIrlBridgeMeta(hasPassion, hasRef) {
  return {
    v: FEED_IRL_BRIDGE_VERSION,
    flag: feedIrlBridgeEnabled() ? "on" : "off",
    has_psn: !!hasPassion,
    has_ref: !!hasRef,
  };
}

// Échec de transition : visible du Centre de pilotage / de la Sentinelle via le
// diagnostic client existant (diagLog + tel.error), jamais via une erreur montrée
// à l'utilisateur.
function feedIrlBridgeFail(where, err, meta) {
  var msg = "feed_irl_bridge (" + where + ") : " + ((err && err.message) || err || "?");
  try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
  try {
    if (window.tel && tel.error) {
      tel.error(err instanceof Error ? err : new Error(msg), { action: "feed_irl_bridge", meta: meta });
    }
  } catch (e) {}
}

// Une vue par post et par session : un re-rendu du fil (pull-to-refresh,
// retour sur l'écran) ne doit pas gonfler le compteur.
function feedIrlBridgeTrackView(p, hasPassion) {
  if (!window._feedIrlBridgeViewed) window._feedIrlBridgeViewed = {};
  var k = String(p.id);
  if (window._feedIrlBridgeViewed[k]) return;
  window._feedIrlBridgeViewed[k] = 1;
  try {
    if (window.tel && tel.action) tel.action("feed_irl_cta_view", feedIrlBridgeMeta(hasPassion, true));
  } catch (e) { feedIrlBridgeFail("view", e, null); }
}

// CTA rendu dans la carte du fil. Renvoie "" quand le drapeau est OFF ou que le
// post n'est pas éligible → la carte est alors strictement celle d'avant.
function feedIrlBridgeCtaHtml(p) {
  if (!feedIrlBridgeEligible(p)) return "";
  feedIrlBridgeTrackView(p, feedIrlBridgePassion(p));
  return '<div class="feed-irl-bridge">'
    + '<button type="button" class="feed-irl-cta"'
    + ' onclick="event.stopPropagation();feedIrlBridgeOpen(\'' + escapeJsArg(p.id) + '\')"'
    + ' aria-label="Organiser une rencontre IRL autour de ce post">'
    + "\u{1F91D} Organiser un IRL</button></div>";
}

// Clic : ouvre le parcours IRL EXISTANT. Toute donnée absente ou invalide mène au
// formulaire standard, sans préremplissage et sans message d'erreur.
function feedIrlBridgeOpen(postId) {
  var p = null;
  try {
    if (typeof findPostAnywhere === "function") p = findPostAnywhere(postId);
  } catch (e) { feedIrlBridgeFail("lookup", e, null); }

  var passion = feedIrlBridgePassion(p);
  var ref = (p && p.id) ? String(p.id) : "";
  try {
    if (window.tel && tel.action) tel.action("feed_irl_cta_click", feedIrlBridgeMeta(passion, ref));
  } catch (e) { feedIrlBridgeFail("click", e, null); }
  if (typeof feedIntentTrackMeetToIrl === "function") feedIntentTrackMeetToIrl();

  if (typeof openCreateEvent !== "function") {
    feedIrlBridgeFail("open", "openCreateEvent indisponible", feedIrlBridgeMeta(passion, ref));
    if (typeof goTo === "function") goTo("irl");
    return;
  }
  try {
    openCreateEvent();
  } catch (e) {
    feedIrlBridgeFail("open", e, feedIrlBridgeMeta(passion, ref));
    if (typeof goTo === "function") goTo("irl");
    return;
  }
  // openCreateEvent injecte le formulaire de façon synchrone via openModal :
  // préremplir immédiatement garantit que le brouillon et sa télémétrie sont
  // cohérents dès que le formulaire devient observable. Un délai arbitraire
  // créait une fenêtre où le modal était visible mais encore non prérempli.
  feedIrlBridgePrefill(passion, ref);
}

// Préremplissage sûr : la passion normalisée (seulement si l'option existe dans
// CE formulaire) et la référence technique du post source. La référence est posée
// via setAttribute — jamais concaténée dans une chaîne HTML. Elle n'est lue par
// personne pour l'instant : la création et la participation relèvent du Lot 1B.
function feedIrlBridgePrefill(passion, ref) {
  var applied = false;
  try {
    var sel = document.getElementById("evPassion");
    if (sel && passion) {
      var has = Array.prototype.some.call(sel.options || [], function (o) { return o.value === passion; });
      if (has) { sel.value = passion; applied = true; }
    }
    var host = document.getElementById("modalContent");
    if (host) {
      if (ref) host.setAttribute("data-feed-irl-source", ref);
      else host.removeAttribute("data-feed-irl-source");
    }
    window._feedIrlBridgeSourcePostId = ref || null;
  } catch (e) {
    feedIrlBridgeFail("prefill", e, feedIrlBridgeMeta(applied, ref));
    return; // formulaire standard : rien de plus n'est tenté, aucune erreur montrée
  }
  try {
    if (window.tel && tel.action) tel.action("feed_irl_draft_prefilled", feedIrlBridgeMeta(applied, ref));
  } catch (e) { feedIrlBridgeFail("prefill_track", e, null); }
}

// Origine « pont Fil → IRL » d'un brouillon, LUE UNE FOIS PUIS EFFACÉE.
// Le marqueur (`data-feed-irl-source` + `_feedIrlBridgeSourcePostId`) n'était
// nettoyé nulle part : un brouillon ouvert depuis le fil puis abandonné aurait
// attribué au pont la création suivante, faite depuis l'écran IRL. Consommer
// évite d'attribuer au pont une conversion qui ne lui revient pas.
function feedIrlBridgeConsumeOrigin() {
  var from = false;
  try {
    var host = document.getElementById("modalContent");
    if (host) {
      if (host.getAttribute("data-feed-irl-source")) from = true;
      host.removeAttribute("data-feed-irl-source");
    }
    if (!from && window._feedIrlBridgeSourcePostId) from = true;
    window._feedIrlBridgeSourcePostId = null;
  } catch (e) { feedIrlBridgeFail("origin", e, null); }
  return from;
}

// ══════════════════════════════════════════════════════════════════════════
// FUNNEL FIL → IRL : RÉSULTATS RÉELS (Lot 1B)
// ──────────────────────────────────────────────────────────────────────────
// Le Lot 1A instrumentait l'INTENTION (vue du CTA, clic, brouillon prérempli).
// Ce bloc instrumente le RÉSULTAT : création et participation. Trois règles,
// toutes apprises à nos dépens sur ce dépôt :
//
//   ① Le succès n'est JAMAIS déduit d'un clic ni d'un affichage optimiste. Il
//      vient du verdict de l'écriture Supabase — `supaPublishEvent` et
//      `supaSetEventRsvp` lisent déjà leur `{ error }` et renvoient un booléen ;
//      c'est CE booléen qui décide, et rien d'autre (cf. bobines fantômes du
//      2026-07-19 : « publié ! » alors que rien n'était en base).
//   ② Aucune écriture tentée (mode local / hors ligne) ≠ succès : la cause
//      normalisée `offline` dit que le résultat n'a jamais atteint l'autorité.
//   ③ Métadonnées bornées : version du lot, état effectif du drapeau du pont,
//      origine Fil quand elle est RÉELLEMENT connue, cause d'échec normalisée.
//      Jamais de titre, de ville, de coordonnée, d'identifiant de compte ni
//      d'identifiant d'événement — le dédoublonnage garde les identifiants en
//      mémoire locale et n'en envoie aucun.
// ⚠️ Toute clé ajoutée ici doit être vérifiée contre `DENY_KEY` (js/telemetry.js) :
// une clé qui matche est jetée EN SILENCE (piège déjà payé sur `has_passion`).
// ══════════════════════════════════════════════════════════════════════════
var IRL_FUNNEL_VERSION = "v1b1";
// Fenêtre de dédoublonnage : absorbe une double émission (double soumission,
// ré-entrance d'un handler) sans masquer un vrai retrait/ré-inscription, qui
// demande plusieurs secondes à un humain.
var IRL_FUNNEL_DEDUP_MS = 4000;
// Seules ces intentions comptent comme une PARTICIPATION. « declined » et le
// retrait (`rsvp` nul) sont des sorties du funnel, pas des conversions.
// (liste, et non objet : un objet aurait rendu « toString » ou « constructor »
// éligibles via son prototype)
var IRL_FUNNEL_JOIN_INTENTS = ["going", "maybe", "waitlist"];

// true la première fois qu'on voit cette clé dans la fenêtre. Les clés
// expirées sont purgées à chaque appel : la table ne grossit pas.
function irlFunnelOnce(key) {
  var now = Date.now();
  var seen = window._irlFunnelSeen || (window._irlFunnelSeen = {});
  Object.keys(seen).forEach(function (k) {
    if (now - seen[k] > IRL_FUNNEL_DEDUP_MS) delete seen[k];
  });
  if (seen[key]) return false;
  seen[key] = now;
  return true;
}

function irlFunnelMeta(reason, fromFeed) {
  var m = { v: IRL_FUNNEL_VERSION, flag: feedIrlBridgeEnabled() ? "on" : "off" };
  if (typeof fromFeed === "boolean") m.from_feed = fromFeed;  // omis si inconnu
  if (reason) m.reason = String(reason);
  return m;
}

function irlFunnelTrack(name, dedupKey, meta) {
  try {
    if (!irlFunnelOnce(name + "|" + dedupKey)) return false;
    if (window.tel && tel.action) tel.action(name, meta);
    return true;
  } catch (e) { feedIrlBridgeFail("funnel", e, meta); return false; }
}

// Résultat d'une CRÉATION. `ok` : true/false = verdict de l'écriture Supabase,
// null = aucune écriture tentée. Les éditions n'entrent pas dans ce funnel.
function irlFunnelTrackCreate(eventId, ok, fromFeed) {
  if (ok === true) return irlFunnelTrack("irl_create_success", String(eventId), irlFunnelMeta(null, !!fromFeed));
  return irlFunnelTrack("irl_create_failed", String(eventId),
    irlFunnelMeta(ok === null ? "offline" : "write_failed", !!fromFeed));
}

// Résultat d'une PARTICIPATION. Même contrat que ci-dessus. L'origine Fil n'est
// pas transmise : à ce point du parcours elle n'est pas connue de façon sûre,
// et une valeur devinée vaut moins que pas de valeur.
function irlFunnelTrackJoin(eventId, rsvp, ok) {
  if (IRL_FUNNEL_JOIN_INTENTS.indexOf(rsvp) < 0) return false;
  var key = String(eventId) + "|" + rsvp;
  if (ok === true) return irlFunnelTrack("irl_join_success", key, irlFunnelMeta(null));
  return irlFunnelTrack("irl_join_failed", key, irlFunnelMeta(ok === null ? "offline" : "write_failed"));
}

// ══════════════════════════════════════════════════════════════════════════
// ADMISSION 18+ — LA PORTE CÔTÉ CLIENT (migrations/migration_admission_18_plus.sql)
// ──────────────────────────────────────────────────────────────────────────
// La BARRIÈRE est serveur : les policies RLS d'`events` et d'`event_attendees`
// refusent l'écriture d'un compte non admis. Ce bloc-ci n'est pas une barrière,
// c'est une PORTE : il explique avant le refus, et il demande l'année de
// naissance à qui ne l'a jamais déclarée.
//
// ⚠️ IL ÉCHOUE DONC OUVERT, ET C'EST VOULU — l'inverse exact de la garde
// `irlProposalVerdict` juste en dessous. Celle-là protège une frontière que
// PERSONNE d'autre ne tient, donc elle retient au moindre doute. Celle-ci
// double une frontière déjà tenue par la base : si le statut est illisible
// (migration pas encore appliquée, réseau coupé, SDK absent), retenir
// couperait l'IRL à TOUT LE MONDE pour une panne de courtoisie, alors que le
// serveur, lui, sait très bien décider. On laisse passer, et le serveur refuse.
//
// C'est ce qui rend ce lot déployable AVANT la migration : tant que
// `adult_access_status` n'existe pas, la porte est transparente.
// ══════════════════════════════════════════════════════════════════════════
var ADMISSION_VERSION = "v1";
// Statut du compte pour la session : "off" (règle éteinte) · "admitted" ·
// "undeclared" (aucune année déclarée) · "minor" · "inconnu" (illisible).
var _admissionStatut = null;
var _admissionAnneePoussee = false;

// Métadonnées AUTORISÉES : version, statut, contexte. Aucune année, aucun
// identifiant. ⚠️ Toute clé ajoutée ici doit survivre à `DENY_KEY`
// (js/telemetry.js) : une clé qui matche est jetée EN SILENCE.
function admissionMeta(statut, ctx) {
  return { v: ADMISSION_VERSION, statut: String(statut || "?"), ctx: String(ctx || "-") };
}

// Un `catch` muet sur un chemin de décision masque un ReferenceError. Tout échec
// est journalisé et remonté au Centre de pilotage, jamais montré à l'utilisateur.
// ⚠️ Une COUPURE RÉSEAU n'est pas un défaut de ce bloc : il est conçu pour
// échouer ouvert (voir l'en-tête), et le serveur tient la barrière. Elle part
// donc en `warn`, statut `reseau` — le fait reste tracé, il ne remplit plus le
// Centre de pilotage d'`error` à chaque mise en arrière-plan sur iOS (mesuré le
// 2026-09-16 : `rpc/declare_birth_year` coupé par `pagehide`, comme les trois
// lectures de démarrage à côté). Un refus du SERVEUR (code PostgREST, fonction
// absente) reste une `error` : `estEchecReseau` (app-02) refuse par défaut.
function admissionEchec(ou, err) {
  var msg = "admission (" + ou + ") : " + ((err && err.message) || err || "?");
  try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
  try {
    if (window.tel && tel.error) {
      var reseau = false;
      try { reseau = typeof estEchecReseau === "function" && estEchecReseau(err); } catch (e) {}
      tel.error(err instanceof Error ? err : new Error(msg),
                { action: "admission",
                  severity: reseau ? "warn" : "error",
                  meta: admissionMeta(reseau ? "reseau" : "erreur", ou) });
    }
  } catch (e) {}
}

// Un vrai compte connecté, avec un SDK utilisable. `MY_UID` ne prouve rien à lui
// seul (il survit à une déconnexion) : on exige aussi la session Supabase.
// ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE — invariant du projet, et ma
// première version l'a enfreint. `getMyUserId()` fabrique un `u_<aléatoire>`
// pour TOUT visiteur, y compris sans compte : la garde s'ouvrait donc au
// démarrage, et `admissionRappelServeur()` partait appeler le RPC en production
// sous une identité qui n'existe pas. Seul un uuid Supabase prouve un compte.
//
// Le défaut ne se voyait PAS en local — le SDK est chargé depuis un CDN, donc
// `_supaReal` reste faux ici — et cassait la CI, qui l'atteint : le rappel
// consommait son drapeau « une fois par session » AU BOOT, et les cas qui le
// mesurent trouvaient zéro appel au lieu d'un. Un test vert en local et rouge
// en CI est presque toujours une divergence d'environnement de cette famille.
function admissionCompteReel() {
  try {
    return typeof MY_UID === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(MY_UID);
  } catch (e) { return false; }
}

function admissionCanalPret() {
  try {
    return !!(window._supaReal && typeof supa !== "undefined" && supa
              && typeof supa.rpc === "function"
              && admissionCompteReel());
  } catch (e) { return false; }
}

// Déclare au serveur l'année déjà connue localement. Le RPC dérive lui-même la
// date de majorité (31 décembre de l'année des 18 ans) et refuse tout
// « vieillissement » ultérieur : le client ne choisit jamais sa date.
async function admissionDeclarerAnnee(annee) {
  if (!admissionCanalPret()) return false;
  var an = Number(annee);
  var courante = new Date().getFullYear();
  if (!Number.isInteger(an) || an < 1900 || an > courante) return false;
  try {
    var res = await supa.rpc("declare_birth_year", { _birth_year: an });
    if (!res || res.error) {
      // Fonction absente = migration #136 pas appliquée sur cet environnement.
      // Ce n'est pas une panne à signaler à l'utilisateur, mais on la trace.
      admissionEchec("declare", res && res.error);
      return false;
    }
    _admissionStatut = null; // le statut vient de changer : on le relira
    return true;
  } catch (e) {
    admissionEchec("declare", e);
    return false;
  }
}

// Statut de l'APPELANT, mis en cache pour la session. `force` le relit.
// ⚠️ Illisible → "inconnu", qui laisse passer (voir l'en-tête du bloc).
async function admissionLireStatut(force) {
  if (!force && _admissionStatut) return _admissionStatut;
  if (!admissionCanalPret()) return (_admissionStatut = "inconnu");
  try {
    var res = await supa.rpc("adult_access_status");
    if (!res || res.error || typeof res.data !== "string") {
      admissionEchec("statut", res && res.error);
      return (_admissionStatut = "inconnu");
    }
    return (_admissionStatut = res.data);
  } catch (e) {
    admissionEchec("statut", e);
    return (_admissionStatut = "inconnu");
  }
}

// L'ANNÉE DU COMPTE RÉELLEMENT CONNECTÉ, ET RIEN D'AUTRE (relecture du 2026-11-04).
// `declare_birth_year` part avec le jeton de la SESSION, alors que `state` et
// `MY_UID` peuvent être encore ceux d'un autre compte : le rappel part au
// démarrage, avant l'adoption, et un lien de confirmation ouvert dans ce navigateur
// apporte la session de B sur l'état de A. L'année de A partait alors sous le jeton
// de B, et c'est définitif : le serveur ne recule jamais une date de majorité (un
// adulte classé mineur, ou un compte sans âge déclaré admis).
// L'année locale n'est donc retenue que si l'état appartient à ce compte. Sinon seule
// compte `user_metadata.birth_year`, où l'inscription l'a déposée : `signUp` ne rend
// pas de session (« Confirm email ») et le lien de confirmation s'ouvre souvent sur
// un autre appareil. Rend `{ uid, an }`, ou `null` s'il n'y a rien à déclarer.
async function admissionAnneeDuCompte() {
  try {
    if (!supa || !supa.auth || typeof supa.auth.getSession !== "function") return null;
    var res = await supa.auth.getSession();
    var u = res && res.data && res.data.session && res.data.session.user;
    if (!u || !u.id) return null;
    var courante = new Date().getFullYear();
    var valide = function (x) {
      var n = Number(x);
      return Number.isInteger(n) && n >= 1900 && n <= courante ? n : null;
    };
    var locale = null;
    if (_uidProprietaireEtat === u.id && MY_UID === u.id && state && state.user) locale = valide(state.user.birthYear);
    var an = locale !== null ? locale : valide(u.user_metadata && u.user_metadata.birth_year);
    return an === null ? null : { uid: u.id, an: an };
  } catch (e) {
    admissionEchec("metadonnee", e);
    return null;
  }
}

// UNE déclaration par compte et par page : le rappel du démarrage, la connexion et
// chaque conversation ouverte la demandent, et la proposition IRL est active pour
// tout le monde. Un échec libère la place : la demande suivante réessaie.
var _admissionDeclaration = null;
function admissionDeclarerUneFois(compte) {
  if (_admissionDeclaration && _admissionDeclaration.uid === compte.uid) return _admissionDeclaration.promesse;
  var suivi = { uid: compte.uid, promesse: null };
  suivi.promesse = admissionDeclarerAnnee(compte.an).then(function (ok) {
    if (!ok && _admissionDeclaration === suivi) _admissionDeclaration = null;
    return ok;
  });
  _admissionDeclaration = suivi;
  return suivi.promesse;
}

// Au démarrage : pousser une fois l'année déjà connue, pour que les comptes
// EXISTANTS deviennent admis sans qu'on leur redemande rien.
// ⚠️ Sans ce rappel, allumer la règle couperait l'IRL à tous les comptes créés
// avant elle — ils ont une année en local et aucune ligne côté serveur.
// ⚠️ LE VERROU SE POSE APRÈS LA LECTURE : un démarrage sans session ne le consomme
// pas, sinon une session arrivée sans rechargement ne déclarerait plus rien, et la
// porte redemanderait une année déjà donnée à l'inscription.
async function admissionRappelServeur() {
  if (_admissionAnneePoussee || !admissionCanalPret()) return false;
  var compte = await admissionAnneeDuCompte();
  if (!compte || _admissionAnneePoussee) return false;
  _admissionAnneePoussee = true;
  return await admissionDeclarerUneFois(compte);
}

// LA PORTE. Rend `true` si l'action peut continuer, `false` si elle est refusée
// ici — et dans ce cas l'utilisateur a reçu une explication, jamais un silence.
// `reprise` (facultative) : l'action à REJOUER une fois l'année validée.
// ⚠️ Sans elle, la porte avalait l'action : `openModal` n'empile pas, la
// question d'âge REMPLAÇAIT le formulaire « Créer une activité », et « Valider »
// fermait tout sans rien publier — vécu le 2026-10-23 (compte neuf, Android :
// `admission_declaree` admis, puis aucun POST `events`, saisie perdue).
async function requireAdmission(ctx, reprise) {
  var statut = await admissionLireStatut(false);
  // Règle éteinte, statut illisible, ou compte admis : on ne s'interpose pas.
  if (statut === "off" || statut === "inconnu" || statut === "admitted") return true;

  if (statut === "undeclared") {
    // Une année existe peut-être en local (compte d'avant la règle) : on tente
    // de la pousser avant d'ouvrir une fenêtre qui ne servirait à rien.
    if (await admissionRappelServeur()) {
      if (await admissionLireStatut(true) === "admitted") return true;
    }
    admissionOuvrirPorte(ctx, reprise);
    return false;
  }

  try { if (window.tel && tel.action) tel.action("admission_refus", admissionMeta(statut, ctx)); } catch (e) {}
  try { openModal(admissionRefusHTML()); } catch (e) { admissionEchec("refus", e); }
  return false;
}

// Action interrompue par la porte : la fonction à rejouer et, si une modale
// était ouverte (le formulaire d'activité), ses NŒUDS mis de côté tels quels —
// valeurs saisies, photo choisie et rangement UI-6A0 compris.
var _admissionReprise = null;

function admissionMettreDeCote(reprise) {
  _admissionReprise = null;
  if (typeof reprise !== "function") return;
  var garde = { fn: reprise, noeuds: null, panel: null };
  try {
    var bd = document.getElementById("modalBackdrop");
    var mc = document.getElementById("modalContent");
    if (bd && mc && bd.classList.contains("active")) {
      var frag = document.createDocumentFragment();
      while (mc.firstChild) frag.appendChild(mc.firstChild);
      garde.noeuds = frag;
      garde.panel = (typeof _modalPanelCourant !== "undefined") ? _modalPanelCourant : null;
    }
  } catch (e) { admissionEchec("mise_de_cote", e); }
  _admissionReprise = garde;
}

// Remet la modale d'origine à sa place et rejoue l'action. Rend `true` si une
// reprise existait (la modale n'est alors PAS fermée : l'action s'en charge).
function admissionReprendre() {
  var garde = _admissionReprise;
  _admissionReprise = null;
  if (!garde) return false;
  try {
    var mc = document.getElementById("modalContent");
    if (garde.noeuds && mc) {
      mc.innerHTML = "";
      mc.appendChild(garde.noeuds);
      try { _modalPanelCourant = garde.panel; } catch (e) {}
    } else {
      closeModal();
    }
  } catch (e) { admissionEchec("restauration", e); try { closeModal(); } catch (e2) {} }
  try {
    var r = garde.fn();
    if (r && typeof r.catch === "function") r.catch(function (e) { admissionEchec("reprise", e); });
  } catch (e) { admissionEchec("reprise", e); }
  return true;
}

// Fenêtre « quel âge as-tu ? ». Un seul champ, et ce qu'on en fait est dit.
function admissionOuvrirPorte(ctx, reprise) {
  try { if (window.tel && tel.action) tel.action("admission_porte", admissionMeta("undeclared", ctx)); } catch (e) {}
  admissionMettreDeCote(reprise);
  var an = "";
  try { an = state && state.user && state.user.birthYear ? String(state.user.birthYear) : ""; } catch (e) {}
  try {
    openModal(''
      + '<div class="modal-handle"></div>'
      + '<div class="modal-title">Ton année de naissance</div>'
      + '<div class="modal-subtitle">Les rencontres en vrai sont réservées aux personnes majeures. '
      + 'Ton année n\'est jamais affichée sur ton profil.</div>'
      + '<label class="field"><span>Année</span>'
      + '<input type="number" class="input" id="admissionAnnee" inputmode="numeric" '
      + 'placeholder="1995" min="1900" max="' + new Date().getFullYear() + '" value="' + escapeHtml(an) + '" /></label>'
      + '<div class="onb-footer">'
      + '<button type="button" class="btn primary block" onclick="admissionValiderAnnee(\'' + escapeJsArg(String(ctx || "")) + '\')">Valider</button>'
      + '</div>');
    var champ = document.getElementById("admissionAnnee");
    if (champ) champ.focus();
  } catch (e) { admissionEchec("porte", e); }
}

// Refus explicite : on dit POURQUOI, et on ne redemande pas l'année — elle est
// déclarée, elle n'est simplement pas celle d'une personne majeure.
function admissionRefusHTML() {
  return ''
    + '<div class="modal-handle"></div>'
    + '<div class="modal-title">Réservé aux majeurs</div>'
    + '<div class="modal-subtitle">PASSIO est réservé aux personnes de 18 ans et plus. '
    + 'D\'après l\'année que tu as déclarée, tu n\'as pas encore l\'âge requis : ton compte ne peut pas être maintenu.</div>'
    + '<div class="onb-footer"><button type="button" class="btn ghost block" onclick="closeModal()">J\'ai compris</button></div>';
}

// Appelée par la fenêtre. Enregistre l'année localement ET côté serveur.
async function admissionValiderAnnee(ctx) {
  var champ = document.getElementById("admissionAnnee");
  var an = parseInt(champ ? champ.value : "", 10);
  var courante = new Date().getFullYear();
  if (!an || an < 1900 || an > courante) { toast("Année invalide", "info"); return false; }
  // ⚠️ NE PAS remonter ce seuil à 18 : entre 13 et 17 ans, la déclaration doit
  // PARTIR au serveur pour y être enregistrée — c'est elle qui rend le refus
  // durable. Refuser localement ne garde RIEN, donc la personne ressaisit une
  // autre année et passe. Ici on n'écarte qu'une saisie manifestement erronée.
  if (courante - an < 13) { toast("Vérifie ton année de naissance.", "info"); return false; }

  try {
    state.user.birthYear = an;
    state.user.isMinor = (courante - an) < 18;
    saveState();
  } catch (e) { admissionEchec("local", e); }

  var envoye = await admissionDeclarerAnnee(an);
  var statut = await admissionLireStatut(true);
  try { if (window.tel && tel.action) tel.action("admission_declaree", admissionMeta(statut, ctx)); } catch (e) {}

  if (statut === "admitted" || statut === "off" || (statut === "inconnu" && envoye)) {
    if (!admissionReprendre()) closeModal();
    toast("Merci — c'est enregistré");
    return true;
  }
  if (statut === "minor") { _admissionReprise = null; openModal(admissionRefusHTML()); return false; }
  // Envoi impossible (hors ligne, migration absente) : on n'enferme personne
  // dehors pour une panne de courtoisie — le serveur reste seul juge.
  if (!admissionReprendre()) closeModal();
  return true;
}

// ══════════════════════════════════════════════════════════════════════════
// GARDE TRUST & SAFETY — PROPOSITION IRL (drapeau `irl_proposal_v1`) — #134/#136
// ──────────────────────────────────────────────────────────────────────────
// #136 a fermé côté serveur les trois trous qui interdisaient le CTA : âge
// prudent des deux comptes, blocage bidirectionnel non observable et création
// de conversation non forçable. Le client ne reçoit qu'un booléen via
// `irl_interaction_allowed` : aucun âge, motif privé ou relation de blocage.
//
// Le drapeau reste un kill switch d'EXPOSITION, jamais une permission :
//     (rien)                                      → ACTIF (défaut depuis le 2026-11-01)
//     localStorage.passio_irl_proposal_v1 = "0"  → coupée
//     window.PASSIO_IRL_PROPOSAL_V1 = false      → coupure immédiate en mémoire
//     réglages distants (`coupures`)              → coupure chez tout le monde
// ⚠️ ALLUMÉ PAR DÉFAUT le 2026-11-01, sur ordre de Benjamin (« tout le monde »),
// APRÈS que l'inscription demande l'année de naissance : sans elle, les comptes
// nés par « Première visite » n'avaient aucune année, et le serveur (fail-closed)
// leur refusait le bouton. Comme `first_run_experience_v1`, le drapeau ne sait
// plus qu'ENLEVER : un "1" ou `?passio_preview=` ne décident plus rien.
// ══════════════════════════════════════════════════════════════════════════
var IRL_TS_VERSION = "v1";

// Un `catch` muet sur un chemin de décision masque un ReferenceError — le défaut
// qui a coûté six jours de fil vide (bug diagLog). Tout échec de la garde est
// donc journalisé et remonté au Centre de pilotage, sans jamais être montré à
// l'utilisateur ni faire échouer l'action appelante.
function irlTsFail(ou, err) {
  var msg = "irl_ts (" + ou + ") : " + ((err && err.message) || err || "?");
  try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
  try {
    if (window.tel && tel.error) {
      // Une coupure réseau n'est pas une panne : la proposition IRL est active pour
      // tout le monde, ces refus nourriraient la veille à chaque tunnel de métro.
      var reseau = false;
      try { reseau = typeof estEchecReseau === "function" && estEchecReseau(err); } catch (e) {}
      tel.error(err instanceof Error ? err : new Error(msg), { action: "irl_ts", severity: reseau ? "warn" : "error", meta: { v: IRL_TS_VERSION, reason: String(ou) } });
    }
  } catch (e) {}
}

// ⚠️ CE DRAPEAU N'EST PAS UNE FRONTIÈRE DE SÉCURITÉ. Il vit dans le
// `localStorage` de l'appareil : n'importe qui peut le poser à "1" depuis la
// console. Il ne vaut que comme interrupteur d'exposition UX/dev — et comme
// kill switch, sens dans lequel il est fiable (le client peut toujours se
// couper lui-même, jamais s'autoriser). L'autorisation FINALE d'une
// proposition IRL vient donc TOUJOURS du serveur (`irlProposalServerVerdict`).
// `irlProposalAllowed` reste une défense locale et une API de compatibilité ;
// aucun CTA produit ne doit s'y fier seul.
function irlProposalEnabled() {
  if (typeof window.PASSIO_IRL_PROPOSAL_V1 === "boolean") return window.PASSIO_IRL_PROPOSAL_V1;
  var stored = null;
  try {
    stored = localStorage.getItem("passio_irl_proposal_v1");
  } catch (e) {}
  if (stored === "0") return false;
  return true; // défaut : ACTIF — le serveur reste seul juge de chaque paire
}

// Suis-je mineur d'après MA propre déclaration d'onboarding ? Auto-déclaratif :
// c'est une retenue, pas une vérification (cf. ① en tête de bloc).
//
// ⚠️ ÉCHEC FERMÉ. Une lecture d'état qui lève renvoie `true` — donc « retenir »,
// pas « laisser passer ». Le réflexe inverse (`catch { return false }`) rendrait
// la garde MUETTE exactement quand l'état est cassé, c'est-à-dire quand on a le
// moins de raisons de lui faire confiance. Une garde T&S qui échoue en position
// permissive est pire que pas de garde : elle a l'air de protéger.
function irlProposerEstMineur() {
  try {
    return !!(state && state.user && state.user.isMinor === true);
  } catch (e) {
    irlTsFail("minorite", e);
    return true;
  }
}

// Verdict UNIQUE de la garde. Tout point d'entrée d'une proposition IRL doit
// passer par là. Renvoie toujours un objet — jamais null, jamais une exception.
function irlProposalVerdict(targetUserId) {
  if (!irlProposalEnabled()) return { ok: false, reason: "flag_off" };
  var id = targetUserId ? String(targetUserId) : "";
  if (!id) return { ok: false, reason: "no_target" };
  if (id === "me") return { ok: false, reason: "self" };
  // ⚠️ ÉCHEC FERMÉ sur TOUT le reste du verdict : une exception dans la
  // comparaison d'identité ou dans `isBlocked` rend `guard_error`, jamais `ok`.
  // Avaler l'erreur puis tomber sur `return { ok: true }` laisserait passer
  // précisément la proposition qu'on ne sait plus juger.
  try {
    if (typeof MY_UID !== "undefined" && MY_UID && id === MY_UID) return { ok: false, reason: "self" };
    if (irlProposerEstMineur()) return { ok: false, reason: "self_minor" };
    if (typeof isBlocked === "function" && isBlocked(id)) return { ok: false, reason: "blocked" };
  } catch (e) {
    irlTsFail("verdict", e);
    return { ok: false, reason: "guard_error" };
  }
  return { ok: true, reason: "ok" };
}

// Métadonnées AUTORISÉES : version, état du drapeau, motif du verdict. Aucun
// identifiant de compte, aucun texte, aucune coordonnée.
// ⚠️ Toute clé ajoutée ici doit être vérifiée contre `DENY_KEY` (js/telemetry.js) :
// une clé qui matche est jetée EN SILENCE — l'événement partirait, la donnée
// n'arriverait jamais (piège déjà payé sur `has_passion` → `has_psn`).
function irlProposalMeta(reason) {
  return { v: IRL_TS_VERSION, flag: irlProposalEnabled() ? "on" : "off", reason: String(reason || "?") };
}

// Décision locale + trace. Conservée pour la compatibilité et la défense en
// profondeur ; le CTA produit utilise le verdict asynchrone serveur ci-dessous.
function irlProposalAllowed(targetUserId) {
  var verdict = irlProposalVerdict(targetUserId);
  try {
    if (window.tel && tel.action) tel.action("irl_proposal_guard", irlProposalMeta(verdict.reason));
  } catch (e) {}
  return verdict.ok;
}

// Déclare au serveur l'année du compte connecté (`admissionAnneeDuCompte`, seule
// autorité). Le RPC refuse une année invalide et interdit de « se vieillir » après
// une première valeur. Aucune année ni identité n'entre dans les logs ou la
// télémétrie. Le verdict d'interaction ci-dessous reste la seule autorité.
async function irlProposalDeclareBirthYear() {
  try {
    if (!irlProposalEnabled() || !admissionCanalPret()) return false;
    var compte = await admissionAnneeDuCompte();
    return compte ? await admissionDeclarerUneFois(compte) : false;
  } catch (e) {
    irlTsFail("birth_year_server", e);
    return false;
  }
}

// Autorité finale. Toute absence de réseau/session, toute erreur RPC et toute
// réponse non strictement booléenne ferme le parcours.
async function irlProposalServerVerdict(targetUserId) {
  var local = irlProposalVerdict(targetUserId);
  if (!local.ok) return local;
  // Un visiteur et une session expirée n'ont rien à demander : `anon` n'a pas EXECUTE
  // sur ce RPC, et chaque refus nourrirait la Sentinelle à chaque fil de démonstration.
  if (!admissionCanalPret() || sessionExpiree()) {
    return { ok: false, reason: "server_unavailable" };
  }
  // Politesse, pas condition : l'année a pu être déclarée depuis un AUTRE
  // appareil (inscription, porte d'admission) que celui-ci ne connaît pas.
  // Refuser sur l'absence d'année LOCALE cachait le bouton à un compte admis
  // côté serveur. `irl_interaction_allowed` refuse de lui-même une paire dont
  // l'un des deux n'a rien déclaré.
  await irlProposalDeclareBirthYear();
  try {
    var res = await supa.rpc("irl_interaction_allowed", { _other: String(targetUserId) });
    if (!res || res.error) {
      irlTsFail("interaction_server", res && res.error);
      return { ok: false, reason: "server_error" };
    }
    if (res.data !== true && res.data !== false) return { ok: false, reason: "server_error" };
    return res.data === true
      ? { ok: true, reason: "ok" }
      : { ok: false, reason: "server_denied" };
  } catch (e) {
    irlTsFail("interaction_server", e);
    return { ok: false, reason: "server_error" };
  }
}

function irlProposalTrack(name, reason) {
  try { if (window.tel && tel.action) tel.action(name, irlProposalMeta(reason)); } catch (e) {}
}

// Ajoute le bouton uniquement APRÈS un oui strict du serveur et seulement dans
// la conversation directe qui est toujours ouverte à la fin de l'attente.
async function irlProposalMountConversationAction(convId, targetUserId) {
  var verdict = await irlProposalServerVerdict(targetUserId);
  irlProposalTrack("irl_proposal_guard", verdict.reason);
  if (!verdict.ok || !irlProposalEnabled() || window._openedConvId !== convId) return false;

  var fp = document.getElementById("conv-fullpage");
  var actions = document.querySelector("#convFpHead .conv-actions");
  if (!fp || !fp.classList.contains("active") || fp.getAttribute("data-conv-id") !== String(convId) || !actions) return false;
  if (actions.querySelector("[data-irl-proposal-action]")) return true;

  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "conv-action-btn irl-proposal-action";
  btn.setAttribute("data-irl-proposal-action", "v1");
  btn.setAttribute("aria-label", "Proposer un moment IRL");
  btn.title = "Proposer un moment IRL";
  btn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6-5.3 6-11a6 6 0 1 0-12 0c0 5.7 6 11 6 11z"/><circle cx="12" cy="10" r="2"/><path d="M18.5 3.5v4M16.5 5.5h4"/></svg>';
  btn.addEventListener("click", function() { irlProposalOpenFromConversation(convId, targetUserId, btn); });
  actions.insertBefore(btn, actions.lastElementChild || null);
  irlProposalTrack("irl_proposal_cta_shown", "ok");
  try { if (typeof montrerHint === "function") montrerHint("conversation_irl", btn); } catch (e) {}
  return true;
}

// Le clic revalide : un blocage ou changement d'âge intervenu pendant que la
// conversation restait ouverte coupe immédiatement le CTA.
async function irlProposalOpenFromConversation(convId, targetUserId, btn) {
  if (!btn || btn.disabled) return false;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  var verdict = await irlProposalServerVerdict(targetUserId);
  irlProposalTrack("irl_proposal_guard", verdict.reason);
  if (!verdict.ok || !irlProposalEnabled()) {
    try { if (btn.parentNode) btn.parentNode.removeChild(btn); } catch (e) {}
    try {
      var hint = document.querySelector('.passio-hint[data-hint="conversation_irl"]');
      if (hint && typeof fermerHint === "function") fermerHint();
    } catch (e) {}
    try { if (typeof toast === "function") toast("Cette proposition IRL n'est plus disponible"); } catch (e) {}
    return false;
  }
  if (window._openedConvId !== convId) return false;
  irlProposalTrack("irl_proposal_cta_clicked", "ok");
  try { if (typeof fermerHint === "function") fermerHint(); } catch (e) {}
  // LOT-46 (MSG-C69) : le même chemin que l'entrée du menu « + » — formulaire
  // prérempli par la passion. Le verdict vient d'être lu : on ne le relit pas.
  if (typeof window.PassioProposerIrl === "function") { window.PassioProposerIrl(true); return true; }
  try { if (typeof closeConversation === "function") closeConversation(); } catch (e) {}
  if (typeof openCreateEvent !== "function") return false;
  openCreateEvent();
  return true;
}

// ═══════════════════════════════════════════════════════════════════════════
// INVITER LA PERSONNE DE LA CONVERSATION (2026-11-23, demande de Benjamin :
// « quand je clique sur le bouton, pouvoir proposer une activité à la personne
// avec qui je discute — je crée une activité pour t'inviter »).
//
// ① Le bouton 📍 (ou « Proposer un moment IRL » du menu +) ouvre le formulaire
//    sous le titre « Inviter <nom> », avec un bandeau retirable : tant qu'il est
//    là, la publication INVITE cette personne. Retiré, c'est une création normale.
// ② Publiée (et seulement si elle existe pour les autres : `ok && backend`),
//    l'activité part dans la conversation comme un message TEXTE portant son
//    lien — une ancienne version de l'app y voit un lien, jamais un « message
//    invalide » — et la personne reçoit l'invitation (`event_invite`).
// ③ Dans le fil, tout lien d'activité PASSIO devient une CARTE (`carteActiviteMessage`) :
//    titre, date, lieu lus dans NOS activités (jamais dans le texte reçu),
//    réponse « Je viens / Peut-être » d'un geste, et l'état de la réponse de
//    l'autre personne côté organisateur.
// ⚠️ Ce qui ne change pas (§10 du lot UI-6C) : aucune position, aucune adresse
//    déduite, RIEN n'est envoyé tant que le formulaire n'est pas publié, et le
//    titre suggéré ne nomme personne (un titre est public).
// Coupures : `localStorage.passio_invite_conv_v1 = "0"` ou
// `window.PASSIO_INVITE_CONV = false` (formulaire et cartes d'avant).
// ═══════════════════════════════════════════════════════════════════════════
var INVITE_CONV_FRAICHEUR_MS = 30 * 60000;
function _inviteConvActive() {
  try {
    if (window.PASSIO_INVITE_CONV === false) return false;
    if (localStorage.getItem("passio_invite_conv_v1") === "0") return false;
  } catch (e) {}
  return true;
}

// 🔁 2026-11-23 (2) — PLUSIEURS INVITÉS (demande de Benjamin : « pouvoir
// rajouter d'autres membres ») :
//   · le bandeau porte, sous la personne de la conversation, une rangée de
//     pastilles et « + Ajouter » : conversations récentes et abonnements,
//     recherche par nom, plafond `INVITE_CONV_MAX` ;
//   · chaque invité ajouté passe le MÊME verdict serveur que la personne de la
//     conversation (`irlProposalServerVerdict` : âge déclaré, blocage) — refusé,
//     il ne reçoit rien ;
//   · à la publication, chacun reçoit l'invitation DANS SA conversation avec
//     moi quand elle existe, et toujours la notification `event_invite` ; aucune
//     conversation n'est créée d'office, et aucun invité ne voit la liste des
//     autres (une liste fermée ne se recopie pas chez ses membres, cf. C-04) ;
//   · depuis un GROUPE (hors discussion d'activité `evgrp_`) : la carte part une
//     fois dans le groupe, chaque membre retenu reçoit la notification.
var INVITE_CONV_MAX = 10;          // invités choisis à la main, par formulaire
var INVITE_CONV_MAX_GROUPE = 30;   // membres d'un groupe, pré-cochés

function _convInvitable(convId) {
  try {
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    if (!c) return null;
    if (typeof _estConvDemo === "function" && _estConvDemo(c)) return null;
    if (c.isGroup) {
      if (/^evgrp_/.test(String(c.id || ""))) return null;
      if (typeof membresAutresGroupe !== "function" || !membresAutresGroupe(c).length) return null;
      return c;
    }
    return c.userId ? c : null;
  } catch (e) { return null; }
}

function _nomInterlocuteur(c) {
  if (c && c.isGroup) return String(c.groupName || "le groupe").slice(0, 60);
  var u = (typeof userById === "function" && c && userById(c.userId)) || {};
  return String((c && c.userName) || u.name || "cette personne").slice(0, 60);
}

function _nomInvite(id, repli) {
  var u = (typeof userById === "function" && userById(id)) || {};
  return String(u.name || repli || "Passionné").slice(0, 60);
}

// La conversation 1:1 RÉELLE que j'ai avec ce compte, ou null.
function _conv1a1Avec(userId) {
  try {
    return (getConversations() || []).find(function (c) {
      return c && !c.isGroup && c.userId === userId && !(typeof _estConvDemo === "function" && _estConvDemo(c));
    }) || null;
  } catch (e) { return null; }
}

// Le verdict serveur d'une proposition IRL, une seule fois par personne et par
// formulaire. Une panne vaut un refus : on n'invite pas à l'aveugle.
function _verdictInvite(ctx, id) {
  ctx.verdicts = ctx.verdicts || {};
  if (!ctx.verdicts[id]) {
    ctx.verdicts[id] = (typeof irlProposalServerVerdict === "function"
      ? Promise.resolve().then(function () { return irlProposalServerVerdict(id); })
      : Promise.resolve({ ok: false, reason: "indisponible" }))
      .catch(function () { return { ok: false, reason: "erreur" }; });
  }
  return ctx.verdicts[id];
}

// Qui proposer : mes conversations 1:1 récentes d'abord, puis mes abonnements.
function _inviteCandidats(ctx) {
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var pris = {};
  pris[me] = 1; pris.me = 1;
  if (ctx.userId) pris[ctx.userId] = 1;
  (ctx.extras || []).forEach(function (p) { pris[p.id] = 1; });
  var out = [], vus = {};
  function pousser(id, nom) {
    if (!id || pris[id] || vus[id]) return;
    if (typeof isBlocked === "function" && isBlocked(id)) return;
    vus[id] = 1;
    out.push({ id: id, nom: _nomInvite(id, nom) });
  }
  try {
    (getConversations() || []).filter(function (c) {
      return c && !c.isGroup && c.userId && !c.archived && !(typeof _estConvDemo === "function" && _estConvDemo(c));
    }).sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); })
      .forEach(function (c) { pousser(c.userId, c.userName); });
  } catch (e) { try { diagLog("invite candidats conv " + (e && e.message)); } catch (_) {} }
  ((state.user && state.user.following) || []).forEach(function (id) { pousser(id); });
  return out;
}

function _inviteMax(ctx) {
  return ctx.groupe ? Math.max(INVITE_CONV_MAX, ctx.nbMembres || 0) : INVITE_CONV_MAX;
}

// Total des destinataires : la personne de la conversation + les pastilles.
function _inviteTotal(ctx) { return (ctx.groupe || ctx.direct ? 0 : 1) + (ctx.extras || []).length; }

function _inviteAvatar(u) {
  var a = document.createElement("div");
  a.className = "avatar sm";
  a.setAttribute("aria-hidden", "true");
  a.style.background = avatarBg(u || {});
  a.innerHTML = avatarInner(u || {});
  return a;
}

// Repeint textes, pastilles et bouton de publication. Tout nom d'un autre
// compte entre par textContent.
function _inviteRepeindre(ctx) {
  var b = document.getElementById("evInviteBandeau");
  if (!b || b.getAttribute("data-jeton") !== ctx.jeton) return;
  var n = (ctx.extras || []).length;
  var strong = b.querySelector(".ev-invite-bandeau-txt strong");
  var span = b.querySelector(".ev-invite-bandeau-txt span");
  if (ctx.direct) {
    var nc = (ctx.contactsChoisis || []).length;
    if (strong) strong.textContent = (n + nc) ? "Tu invites " + (n + nc) + " personne" + ((n + nc) > 1 ? "s" : "") : "Inviter des personnes";
    if (span) span.textContent = nc
      ? "Dès la publication, l'invitation est prête pour tes contacts : un appui sur SMS ou WhatsApp à côté de chaque nom, avec le lien et l'invitation à installer PASSIO."
      : n
      ? "Chacun la reçoit dès la publication, dans votre conversation s'il y en a une, sinon en notification. Personne ne voit la liste des invités."
      : ctx.contacts ? "Juste après la publication, choisis tes contacts : ils reçoivent le lien par SMS ou WhatsApp, avec l'invitation à installer PASSIO."
      : "Choisis parmi tes conversations et tes abonnements, ou tes contacts du téléphone (même sans PASSIO) : l'invitation part dès la publication.";
  } else if (ctx.groupe) {
    if (strong) strong.textContent = "Invitation pour " + ctx.nom;
    if (span) span.textContent = "Elle part dans la discussion du groupe"
      + (n ? ", et " + n + " personne" + (n > 1 ? "s" : "") + " reçoi" + (n > 1 ? "vent" : "t") + " une notification." : ".")
      + ((ctx.nbMembresTotal || 0) > INVITE_CONV_MAX_GROUPE
        ? " Au-delà de " + INVITE_CONV_MAX_GROUPE + " membres, les autres voient la carte sans notification." : "");
  } else if (!n) {
    if (strong) strong.textContent = "Invitation pour " + ctx.nom;
    if (span) span.textContent = ctx.nom + " la recevra dans votre conversation.";
  } else {
    if (strong) strong.textContent = "Invitation pour " + ctx.nom + " et " + n + " autre" + (n > 1 ? "s" : "");
    if (span) span.textContent = "Chacun la reçoit dans sa conversation avec toi, sinon en notification. Personne ne voit la liste des invités.";
  }
  var chips = b.querySelector(".ev-invite-chips");
  if (chips) {
    chips.textContent = "";
    (ctx.extras || []).forEach(function (p) {
      var chip = document.createElement("span");
      chip.className = "ev-invite-chip";
      chip.setAttribute("data-invite", p.id);
      chip.appendChild(_inviteAvatar((typeof userById === "function" && userById(p.id)) || {}));
      var nom = document.createElement("span");
      nom.className = "ev-invite-chip-nom";
      nom.textContent = p.nom;
      chip.appendChild(nom);
      var x = document.createElement("button");
      x.type = "button";
      x.className = "ev-invite-chip-x";
      x.setAttribute("aria-label", "Ne pas inviter " + p.nom);
      x.textContent = "×";
      x.addEventListener("click", function () {
        ctx.extras = (ctx.extras || []).filter(function (q) { return q.id !== p.id; });
        _inviteRepeindre(ctx);
        _inviteRendreListe(ctx);
      });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
    var plein = _inviteTotal(ctx) >= _inviteMax(ctx);
    var ajout = document.createElement("button");
    ajout.type = "button";
    ajout.className = "ev-invite-ajouter";
    ajout.textContent = plein ? "Maximum atteint" : "+ Ajouter des personnes";
    ajout.disabled = plein;
    ajout.addEventListener("click", function () {
      var p = b.querySelector(".ev-invite-picker");
      if (!p) return;
      p.hidden = !p.hidden;
      if (!p.hidden) {
        _inviteRendreListe(ctx);
        var champ = p.querySelector("input");
        if (champ) try { champ.focus({ preventScroll: true }); } catch (e) {}
        try { if (window.tel && tel.action) tel.action("invite_conv_ajout_ouvert", { v: 1 }); } catch (e) {}
      }
    });
    chips.appendChild(ajout);
    // Contacts du téléphone (2026-12-17) : l'activité n'existe pas encore, donc
    // pas de lien ; on note l'intention et la fenêtre d'après publication ouvre
    // le carnet de contacts (`proposerInvitationActivite(ev, null, true)`).
    // Contacts CHOISIS dans le répertoire AVANT la publication (2026-12-17,
    // Benjamin : « il faut pouvoir sélectionner directement les contacts dans le
    // répertoire avant la publication ») : une pastille par contact, nom en
    // textContent ; le numéro reste en mémoire, jamais stocké ni envoyé à PASSIO.
    (ctx.direct ? (ctx.contactsChoisis || []) : []).forEach(function (g) {
      var chip = document.createElement("span");
      chip.className = "ev-invite-chip ev-invite-chip-contact";
      chip.setAttribute("data-contact", g.tel);
      var ico = document.createElement("span");
      ico.className = "ev-invite-chip-ico";
      ico.setAttribute("aria-hidden", "true");
      ico.textContent = "📱";
      chip.appendChild(ico);
      var nom = document.createElement("span");
      nom.className = "ev-invite-chip-nom";
      nom.textContent = g.nom;
      chip.appendChild(nom);
      var x = document.createElement("button");
      x.type = "button";
      x.className = "ev-invite-chip-x";
      x.setAttribute("aria-label", "Ne pas inviter " + g.nom);
      x.textContent = "×";
      x.addEventListener("click", function () {
        ctx.contactsChoisis = (ctx.contactsChoisis || []).filter(function (q) { return q.tel !== g.tel; });
        ctx.contacts = ctx.contactsChoisis.length > 0;
        _inviteRepeindre(ctx);
      });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
    if (ctx.direct && _inviteContactsActif() && _selecteurContactsDispo()) {
      // Android : le répertoire s'ouvre TOUT DE SUITE, dans le geste.
      var rep = document.createElement("button");
      rep.type = "button";
      rep.className = "ev-invite-contacts-creation" + ((ctx.contactsChoisis || []).length ? " actif" : "");
      rep.textContent = (ctx.contactsChoisis || []).length ? "📱 Ajouter d'autres contacts" : "📱 Choisir dans mes contacts";
      rep.addEventListener("click", function () { _choisirContactsCreation(ctx); });
      chips.appendChild(rep);
    } else if (ctx.direct && _inviteContactsActif()) {
      var ctc = document.createElement("button");
      ctc.type = "button";
      ctc.className = "ev-invite-contacts-creation" + (ctx.contacts ? " actif" : "");
      ctc.setAttribute("aria-pressed", ctx.contacts ? "true" : "false");
      ctc.textContent = ctx.contacts ? "✓ 📱 Mes contacts — après la publication" : "📱 Mes contacts (SMS, WhatsApp)";
      ctc.addEventListener("click", function () {
        ctx.contacts = !ctx.contacts;
        try { if (window.tel && tel.action) tel.action("activite_invite_contacts_creation", { v: 1, actif: !!ctx.contacts }); } catch (e) {}
        _inviteRepeindre(ctx);
      });
      chips.appendChild(ctc);
    }
  }
  var publier = document.querySelector('#modalContent button[onclick^="submitEvent"]');
  if (publier && ctx.direct) {
    // Le libellé d'origine (« Publier l'activité », posé par UI-6A0) revient
    // quand la dernière pastille part.
    var tot = n + (ctx.contactsChoisis || []).length;
    if (tot || ctx.contacts) {
      if (!ctx.libelleAvant) ctx.libelleAvant = publier.textContent;
      publier.textContent = tot ? "Publier et inviter " + tot + " personne" + (tot > 1 ? "s" : "")
        : "Publier et inviter mes contacts";
    } else if (ctx.libelleAvant) { publier.textContent = ctx.libelleAvant; ctx.libelleAvant = null; }
  } else if (publier) {
    var total = _inviteTotal(ctx);
    publier.textContent = ctx.groupe ? "Créer et inviter le groupe"
      : total > 1 ? "Créer et inviter " + total + " personnes" : "Créer et inviter " + ctx.nom;
  }
}

function _inviteRendreListe(ctx) {
  var b = document.getElementById("evInviteBandeau");
  if (!b || b.getAttribute("data-jeton") !== ctx.jeton) return;
  var p = b.querySelector(".ev-invite-picker");
  if (!p || p.hidden) return;
  var liste = p.querySelector(".ev-invite-liste");
  var champ = p.querySelector("input");
  if (!liste) return;
  var q = (typeof plierRecherche === "function")
    ? plierRecherche(((champ && champ.value) || "").trim()) : ((champ && champ.value) || "").trim().toLowerCase();
  var plie = function (s) { return typeof plierRecherche === "function" ? plierRecherche(s) : String(s).toLowerCase(); };
  var cands = _inviteCandidats(ctx).filter(function (c) { return !q || plie(c.nom).indexOf(q) > -1; });
  var plein = _inviteTotal(ctx) >= _inviteMax(ctx);
  liste.textContent = "";
  if (!cands.length) {
    var vide = document.createElement("div");
    vide.className = "ev-invite-vide";
    vide.textContent = q ? "Personne de ce nom parmi tes conversations et abonnements."
      : "Personne d'autre à proposer : écris d'abord à quelqu'un, ou abonne-toi à des passionnés.";
    liste.appendChild(vide);
    return;
  }
  cands.slice(0, 30).forEach(function (c) {
    var ligne = document.createElement("div");
    ligne.className = "ev-invite-ligne";
    ligne.appendChild(_inviteAvatar((typeof userById === "function" && userById(c.id)) || {}));
    var nom = document.createElement("span");
    nom.className = "ev-invite-ligne-nom";
    nom.textContent = c.nom;
    ligne.appendChild(nom);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn small primary ev-invite-ligne-btn";
    btn.setAttribute("data-invite", c.id);
    btn.textContent = "Ajouter";
    btn.disabled = plein;
    btn.addEventListener("click", function () { _inviteAjouter(ctx, c.id, c.nom); });
    ligne.appendChild(btn);
    liste.appendChild(ligne);
  });
}

// Ajoute une pastille, puis demande le verdict serveur : refusé, la personne
// repart de la liste avec un toast — elle n'aurait rien reçu de toute façon.
function _inviteAjouter(ctx, id, nom, silencieux) {
  if (!id || _inviteTotal(ctx) >= _inviteMax(ctx)) return false;
  if (id === ctx.userId || (ctx.extras || []).some(function (p) { return p.id === id; })) return false;
  ctx.extras = (ctx.extras || []).concat([{ id: id, nom: _nomInvite(id, nom), manuel: !silencieux }]);
  _inviteRepeindre(ctx);
  _inviteRendreListe(ctx);
  // Membres d'un groupe pré-cochés : leur verdict attend la publication (une
  // rafale de 30 RPC à l'ouverture du formulaire, pour rien si on annule).
  if (silencieux) return true;
  _verdictInvite(ctx, id).then(function (v) {
    if (v && v.ok) return;
    var avant = (ctx.extras || []).length;
    ctx.extras = (ctx.extras || []).filter(function (p) { return p.id !== id; });
    if (ctx.extras.length === avant) return;
    _inviteRepeindre(ctx);
    _inviteRendreListe(ctx);
    if (!silencieux) { try { toast("Invitation indisponible avec " + _nomInvite(id, nom)); } catch (e) {} }
  });
  if (!silencieux) { try { if (window.tel && tel.action) tel.action("invite_conv_ajout", { v: 1 }); } catch (e) {} }
  return true;
}

// Appelée juste APRÈS l'ouverture du formulaire (ui-v6c). Rend true si le
// formulaire porte désormais l'invitation.
function poserInvitationFormulaire(convId) {
  if (!_inviteConvActive()) return false;
  var c = _convInvitable(convId);
  var racine = document.getElementById("modalContent");
  if (!c || !racine || !document.getElementById("evTitle")) return false;
  // La section « Inviter des personnes » du formulaire ordinaire cède la place
  // au bandeau de la conversation (qui sait, lui aussi, ajouter des personnes).
  var directe = document.getElementById("evInviteBandeau");
  if (directe && directe.parentNode) directe.parentNode.removeChild(directe);
  var groupe = !!c.isGroup;
  var nom = _nomInterlocuteur(c);
  var ctx = { jeton: uid(), convId: c.id, userId: groupe ? null : c.userId, nom: nom, at: Date.now(),
    groupe: groupe, extras: [], verdicts: {} };
  window._evInviteCtx = ctx;

  var titre = racine.querySelector(".modal-title");
  var sous = racine.querySelector(".modal-subtitle");
  var avant = { titre: titre ? titre.textContent : "", sous: sous ? sous.textContent : "" };
  if (titre) titre.textContent = "Inviter " + nom;
  if (sous) sous.textContent = groupe
    ? "Crée l'activité : l'invitation part dans le groupe dès qu'elle est publiée."
    : "Crée l'activité : l'invitation part dans votre conversation dès qu'elle est publiée.";

  var u = groupe ? {} : ((typeof userById === "function" && userById(c.userId)) || {});
  var hu = groupe
    ? { avatar: "#7c3aed", profileEmoji: "👥" }
    : { avatar: c.userColor || u.avatar, profileEmoji: c.userEmoji || u.profileEmoji, photoUrl: u.photoUrl || c.userPhoto || null };
  var bandeau = document.createElement("div");
  bandeau.id = "evInviteBandeau";
  bandeau.className = "ev-invite-bandeau";
  bandeau.setAttribute("data-jeton", ctx.jeton);
  // Le nom vient d'un autre compte : il n'entre que par textContent.
  bandeau.innerHTML = '<div class="avatar sm" aria-hidden="true" style="background:' + avatarBg(hu) + ';">' + avatarInner(hu) + '</div>'
    + '<div class="ev-invite-bandeau-txt"><strong></strong><span></span></div>'
    + '<button type="button" class="ev-invite-bandeau-x">Retirer</button>'
    + '<div class="ev-invite-chips"></div>'
    + '<div class="ev-invite-picker" hidden>'
    + '<input type="search" class="input ev-invite-recherche" aria-label="Chercher une personne à inviter" placeholder="Chercher parmi tes conversations et abonnements…" autocomplete="off"/>'
    + '<div class="ev-invite-liste"></div></div>';
  var ancre = sous || titre;
  if (ancre && ancre.parentNode === racine) racine.insertBefore(bandeau, ancre.nextSibling);
  else racine.insertBefore(bandeau, racine.firstChild);
  var recherche = bandeau.querySelector(".ev-invite-recherche");
  if (recherche) recherche.addEventListener("input", function () { _inviteRendreListe(ctx); });

  var publier = racine.querySelector('button[onclick^="submitEvent"]');
  var libelleAvant = publier ? publier.textContent : "";
  // Une invitation n'est PAS une annonce : la carte du fil est décochée par
  // défaut (2026-11-23) ; la personne peut la cocher.
  var caseFil = document.getElementById("evAuFil");
  if (caseFil) caseFil.checked = false;
  // …et elle est PRIVÉE par défaut (2026-11-26) : seuls les invités la voient.
  poserChoixVisibilite("privee");

  // Groupe : ses membres sont pré-cochés (chacun retirable), chacun sous verdict.
  if (groupe) {
    var tous = membresAutresGroupe(c).filter(function (id) {
      return !(typeof isBlocked === "function" && isBlocked(id));
    });
    ctx.nbMembresTotal = tous.length;
    var membres = tous.slice(0, INVITE_CONV_MAX_GROUPE);
    ctx.nbMembres = membres.length;
    membres.forEach(function (id) { _inviteAjouter(ctx, id, null, true); });
  }
  _inviteRepeindre(ctx);

  bandeau.querySelector(".ev-invite-bandeau-x").addEventListener("click", function () {
    window._evInviteCtx = null;
    if (bandeau.parentNode) bandeau.parentNode.removeChild(bandeau);
    if (titre && avant.titre) titre.textContent = avant.titre;
    if (sous && avant.sous) sous.textContent = avant.sous;
    if (publier && libelleAvant) publier.textContent = libelleAvant;
    if (caseFil) caseFil.checked = true;
    poserChoixVisibilite("publique");
    try { if (window.tel && tel.action) tel.action("invite_conv_retiree", { v: 1 }); } catch (e) {}
  });
  try { if (window.tel && tel.action) tel.action("invite_conv_posee", { v: 2, grp: groupe }); } catch (e) {}
  return true;
}

// Lue par `submitEvent` AVANT closeModal. Le bandeau fait foi ; à défaut (la
// porte d'admission a pu remplacer le formulaire puis relancer la publication),
// un contexte frais, que seul un formulaire ouvert depuis une conversation pose
// et que tout nouveau formulaire efface.
function lireInvitationFormulaire() {
  var ctx = window._evInviteCtx;
  window._evInviteCtx = null;
  if (!ctx || !_inviteConvActive()) return null;
  var b = document.getElementById("evInviteBandeau");
  // Invitation directe : seulement depuis SON formulaire, et avec au moins un
  // invité — un formulaire refermé ne prête jamais ses invités à une autre
  // publication (Studio…).
  if (ctx.direct) {
    if (!b || b.getAttribute("data-jeton") !== ctx.jeton) return null;
    return (ctx.extras || []).length ? ctx : null;
  }
  if (b) return b.getAttribute("data-jeton") === ctx.jeton ? ctx : null;
  return (Date.now() - (ctx.at || 0) < INVITE_CONV_FRAICHEUR_MS) ? ctx : null;
}

function _quandActivite(ev) {
  try {
    var dt = new Date(ev.date);
    var jour = dt.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
    return jour + " à " + _eventTimeLabel(ev);
  } catch (e) { return ""; }
}

function envoyerInvitationActivite(ev, ctx, enLigne) {
  if (!ev || !ctx) return false;
  if (!enLigne) {
    toast("Activité enregistrée, mais pas encore en ligne : l'invitation n'est pas partie", "warning");
    return false;
  }
  if (ctx.direct) return _envoyerInvitationDirecte(ev, ctx);
  if (!_convInvitable(ctx.convId)) return false;
  var lien = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  var quand = _quandActivite(ev);
  var texte = "📅 Je crée une activité pour " + (ctx.groupe ? "vous " : "t'") + "inviter !\n"
    + (ev.title || "Activité") + (quand ? " · " + quand : "") + (ev.city ? " · " + ev.city : "")
    + "\n" + lien;
  // Membres ACTUELS du groupe (recalculés à l'envoi : un membre parti depuis
  // l'ouverture du formulaire n'apprend rien) ; les personnes ajoutées à la main
  // restent. En 1:1, tous les ajouts sont « à la main ».
  var membres = {};
  if (ctx.groupe) {
    try { membresAutresGroupe(_convInvitable(ctx.convId)).forEach(function (id) { membres[id] = 1; }); } catch (e) {}
  }
  var autres = (ctx.extras || []).filter(function (p) { return p.manuel || membres[p.id]; });
  var notifier = function (id) {
    try { _notifierInviteEvent(ev, id); } catch (e) { try { diagLog("invite conv notif " + (e && e.message)); } catch (_) {} }
  };
  var retour = function (msg) {
    setTimeout(function () {
      try { if (typeof openConversation === "function") openConversation(ctx.convId); } catch (e) {}
      try { toast(msg, "success"); } catch (e) {}
    }, 350);
  };
  var envoyerCarte = function () {
    var ok = (typeof envoyerTexteConversation === "function") && envoyerTexteConversation(ctx.convId, texte);
    if (!ok) toast("Activité publiée, mais l'invitation n'a pas pu partir — partage-la depuis sa fiche", "warning");
    return ok;
  };
  // Un invité hors du groupe d'origine : la carte dans SON 1:1 avec moi, s'il existe.
  var carteDansSon1a1 = function (id) {
    if (membres[id]) return;
    var c1 = _conv1a1Avec(id);
    if (c1 && c1.id !== ctx.convId) {
      try { envoyerTexteConversation(c1.id, texte); } catch (e) { try { diagLog("invite conv extra " + (e && e.message)); } catch (_) {} }
    }
  };
  // Les verdicts, un après l'autre : jamais 30 RPC d'un coup. Rend les admis.
  var trier = function () {
    var admis = [];
    return autres.reduce(function (file, p) {
      return file.then(function () { return _verdictInvite(ctx, p.id); })
        .then(function (v) { if (v && v.ok) admis.push(p.id); });
    }, Promise.resolve()).then(function () { return admis; });
  };
  try { if (window.tel && tel.action) tel.action("invite_conv_envoyee", { v: 2, n: autres.length + (ctx.groupe ? 0 : 1), grp: !!ctx.groupe }); } catch (e) {}

  if (ctx.groupe) {
    // Groupe : la carte ne part que si AU MOINS UN membre passe le verdict
    // serveur (âge, blocage) — sinon un groupe à deux contournerait la garde du
    // 1:1 (contre-revue du 2026-11-23). Partie, c'est un message du groupe :
    // tous ses membres la voient ; la notification ne va qu'aux admis, et la
    // RLS `irl_adult_only` refuse de toute façon le « Je viens » d'un non-admis.
    trier().then(function (admis) {
      var membresAdmis = admis.filter(function (id) { return membres[id]; });
      if (!membresAdmis.length) {
        toast("Activité publiée, mais personne dans ce groupe ne peut recevoir l'invitation", "warning");
        return;
      }
      var poursuivre = function () {
        if (!envoyerCarte()) return;
        admis.forEach(function (id) { carteDansSon1a1(id); notifier(id); });
        retour("Invitation envoyée au groupe");
      };
      if (activiteEstPrivee(ev) && typeof supaInviterActivite === "function") {
        inviterSerieActivite(ev, admis).then(function (ok) {
          if (ok) poursuivre();
          else toast("Activité privée créée, mais l'invitation n'a pas pu partir — réessaie depuis sa fiche", "warning");
        });
        return;
      }
      poursuivre();
    });
    return true;
  }

  // 1:1 : la personne de la conversation a déjà passé le verdict à l'ouverture.
  // Privée : son droit de lecture part AVANT la carte (elle peut l'ouvrir aussitôt).
  if (activiteEstPrivee(ev) && ctx.userId && typeof supaInviterActivite === "function") {
    inviterSerieActivite(ev, [ctx.userId]).then(function (ok) {
      if (!ok) { toast("Activité privée créée, mais l'invitation n'a pas pu partir — réessaie depuis sa fiche", "warning"); return; }
      if (!envoyerCarte()) return;
      notifier(ctx.userId);
      trier().then(function (admis) { admis.forEach(function (id) { carteDansSon1a1(id); notifier(id); }); });
      retour(autres.length ? "Invitation privée envoyée à " + ctx.nom + " et " + autres.length + " autre" + (autres.length > 1 ? "s" : "")
        : "Invitation privée envoyée à " + ctx.nom);
    });
    return true;
  }
  if (!envoyerCarte()) return false;
  // La notification « t'invite à … » : l'activité est en base (`enLigne`), la
  // preuve qu'exige `trg_notifications_preuve`.
  if (ctx.userId) notifier(ctx.userId);
  trier().then(function (admis) { admis.forEach(function (id) { carteDansSon1a1(id); notifier(id); }); });
  retour(autres.length ? "Invitation envoyée à " + ctx.nom + " et " + autres.length + " autre" + (autres.length > 1 ? "s" : "")
    : "Invitation envoyée à " + ctx.nom);
  return true;
}

// ═══════════════════════════════════════════════════════════════════════════
// INVITER DIRECTEMENT DEPUIS « CRÉER UNE ACTIVITÉ » (2026-11-27, demande de
// Benjamin : « dans créer une activité rajoute la possibilité d'inviter
// directement des gens »).
// Le formulaire ordinaire porte une section « Inviter des personnes » : le MÊME
// sélecteur que l'invitation depuis une conversation (conversations récentes,
// abonnements, recherche, plafond `INVITE_CONV_MAX`), le MÊME verdict serveur
// par personne (`irlProposalServerVerdict`), et à la publication confirmée :
// droit de lecture d'abord si l'activité est privée (`event_invites`), puis la
// carte dans notre conversation 1:1 quand elle existe, et toujours la
// notification `event_invite`. Aucune conversation n'est créée d'office, aucun
// invité ne voit la liste des autres. Rien ne part avant « Publier ».
// Coupures : `localStorage.passio_invite_directe_v1 = "0"` ou
// `window.PASSIO_INVITE_DIRECTE = false` (et celles de l'invitation de conversation).
// ═══════════════════════════════════════════════════════════════════════════
function _inviteDirecteActive() {
  if (!_inviteConvActive()) return false;
  try {
    if (window.PASSIO_INVITE_DIRECTE === false) return false;
    if (localStorage.getItem("passio_invite_directe_v1") === "0") return false;
  } catch (e) {}
  return true;
}

// Appelée par `openCreateEvent` (création seulement), juste après l'ouverture.
function poserInvitationDirecte() {
  if (!_inviteDirecteActive()) return false;
  var racine = document.getElementById("modalContent");
  if (!racine || !document.getElementById("evTitle") || document.getElementById("evInviteBandeau")) return false;
  var ctx = { jeton: uid(), convId: null, userId: null, nom: "", at: Date.now(),
    groupe: false, direct: true, extras: [], verdicts: {} };
  window._evInviteCtx = ctx;
  var bandeau = document.createElement("div");
  bandeau.id = "evInviteBandeau";
  bandeau.className = "ev-invite-bandeau ev-invite-directe";
  bandeau.setAttribute("data-jeton", ctx.jeton);
  bandeau.innerHTML = '<div class="ev-invite-directe-ico" aria-hidden="true">✉️</div>'
    + '<div class="ev-invite-bandeau-txt"><strong></strong><span></span></div>'
    + '<div class="ev-invite-chips"></div>'
    + '<div class="ev-invite-picker" hidden>'
    + '<input type="search" class="input ev-invite-recherche" aria-label="Chercher une personne à inviter" placeholder="Chercher parmi tes conversations et abonnements…" autocomplete="off"/>'
    + '<div class="ev-invite-liste"></div></div>';
  // Juste après « Qui peut voir cette activité ? » : inviter et rendre privée
  // se décident ensemble.
  var vis = racine.querySelector(".ev-visibilite");
  var publier = racine.querySelector('button[onclick^="submitEvent"]');
  if (vis && vis.parentNode) vis.parentNode.insertBefore(bandeau, vis.nextSibling);
  else if (publier && publier.parentNode) publier.parentNode.insertBefore(bandeau, publier);
  else racine.appendChild(bandeau);
  var recherche = bandeau.querySelector(".ev-invite-recherche");
  if (recherche) recherche.addEventListener("input", function () { _inviteRendreListe(ctx); });
  _inviteRepeindre(ctx);
  return true;
}

// À la publication confirmée (`envoyerInvitationActivite`, `enLigne` vérifié).
function _envoyerInvitationDirecte(ev, ctx) {
  var ids = (ctx.extras || []).map(function (p) { return p.id; }).filter(Boolean);
  if (!ids.length) return false;
  var lien = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  var quand = _quandActivite(ev);
  var texte = "📅 Je t'invite à une activité !\n"
    + (ev.title || "Activité") + (quand ? " · " + quand : "") + (ev.city ? " · " + ev.city : "")
    + "\n" + lien;
  try { if (window.tel && tel.action) tel.action("invite_directe_envoyee", { v: 1, n: ids.length, privee: activiteEstPrivee(ev) }); } catch (e) {}
  // Les verdicts un après l'autre (jamais 10 RPC d'un coup) ; une panne vaut refus.
  var admis = [];
  ids.reduce(function (file, id) {
    return file.then(function () { return _verdictInvite(ctx, id); })
      .then(function (v) { if (v && v.ok) admis.push(id); });
  }, Promise.resolve()).then(function () {
    if (!admis.length) {
      toast("Activité publiée, mais personne n'a pu recevoir l'invitation", "warning");
      return;
    }
    var prevenir = function () {
      admis.forEach(function (id) {
        var c1 = _conv1a1Avec(id);
        if (c1 && typeof envoyerTexteConversation === "function") {
          try { envoyerTexteConversation(c1.id, texte); } catch (e) { try { diagLog("invite directe carte " + (e && e.message)); } catch (_) {} }
        }
        // Le seul site d'envoi d'`event_invite` (banc notifications-apres-ecriture) ;
        // en privée, son droit de lecture est un upsert idempotent, déjà posé.
        try { _notifierInviteEvent(ev, id, { droitDejaPose: activiteEstPrivee(ev) }); } catch (e) { try { diagLog("invite directe notif " + (e && e.message)); } catch (_) {} }
      });
      var refuses = ids.length - admis.length;
      toast("Invitation envoyée à " + admis.length + " personne" + (admis.length > 1 ? "s" : "")
        + (refuses ? " (" + refuses + (refuses > 1 ? " n'ont" : " n'a") + " pas pu la recevoir)" : ""), refuses ? "warning" : "success");
    };
    if (activiteEstPrivee(ev) && typeof supaInviterActivite === "function") {
      inviterSerieActivite(ev, admis).then(function (ok) {
        if (ok) prevenir();
        else toast("Activité privée créée, mais l'invitation n'a pas pu partir — réessaie depuis sa fiche", "warning");
      });
      return;
    }
    prevenir();
  });
  return true;
}

// ── La carte d'activité dans un message ─────────────────────────────────────
// Un lien d'activité PASSIO : notre origine (ou la production), `/e/<id>` ou
// `#irl-event-<id>`. Rend { id, url } ou null. L'identifiant est borné par la
// même règle que les liens courts : il ne contient ni quote ni chevron.
function lienActiviteDuTexte(texte) {
  var t = String(texte || "");
  var re = /https?:\/\/[^\s<]+/g, m;
  while ((m = re.exec(t))) {
    var url = m[0].replace(/[.,;!?)]+$/, "");
    var u;
    try { u = new URL(url); } catch (e) { continue; }
    var hote = u.host;
    var notre = hote === location.host || hote === "passio-app.netlify.app" || /--passio-app\.netlify\.app$/.test(hote);
    if (!notre) continue;
    var id = null, c = u.pathname.match(/^\/e\/([A-Za-z0-9_-]{1,100})\/?$/);
    if (c) id = c[1];
    else {
      var h = (u.hash || "").match(/^#irl-event-([A-Za-z0-9_-]{1,100})$/);
      if (h) id = h[1];
    }
    if (id) return { id: id, url: url };
  }
  return null;
}

// HTML de la carte, ou "" (le message reste un texte). `c` est la conversation,
// `isMe` dit qui a envoyé le message. Tout ce qui s'affiche vient de NOS
// activités ou passe par escapeHtml ; l'identifiant, validé ci-dessus, entre
// dans les onclick par escapeJsArg.
function carteActiviteMessage(texte, c, isMe) {
  if (!_inviteConvActive()) return "";
  var l = lienActiviteDuTexte(texte);
  if (!l) return "";
  var id = l.id;
  var ev = null;
  try { ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e && e.id === id; }); } catch (e) { ev = null; }
  var reste = String(texte || "").split(l.url).join("").trim();
  // Le texte d'en-tête : sa première ligne seulement (la seconde répète l'activité).
  var entete = reste.split("\n")[0].trim();

  var corps;
  if (ev) {
    var d = fmtEventDate(ev.date);
    var annulee = _eventIsCancelled(ev), finie = !annulee && _eventIsOver(ev);
    var quand = _quandActivite(ev);
    corps = '<div class="mca-date" aria-hidden="true"><span>' + escapeHtml(String(d.day)) + '</span><span>' + escapeHtml(d.month) + '</span></div>'
      + '<div class="mca-infos"><div class="mca-titre">' + escapeHtml(ev.title || "Activité") + '</div>'
      + '<div class="mca-quand">' + escapeHtml(quand + (ev.city ? " · " + ev.city : "")) + '</div>'
      + (activiteEstPrivee(ev) ? '<div class="mca-privee">🔒 Invitation privée</div>' : '')
      + (annulee ? '<div class="mca-etat mca-annulee">Annulée</div>' : finie ? '<div class="mca-etat">Terminée</div>' : '')
      + '</div>';
  } else {
    corps = '<div class="mca-date" aria-hidden="true"><span>📅</span></div>'
      + '<div class="mca-infos"><div class="mca-titre">Activité PASSIO</div><div class="mca-quand">Touche pour la voir</div></div>';
  }

  var statut = "", actions = "";
  var ouverte = ev && !_eventIsCancelled(ev) && !_eventIsOver(ev);
  // Plusieurs invités (ou un groupe) : le décompte des réponses, côté organisateur.
  var invites = (ev && isMe) ? _invitesDeLaCarte(ev, c) : [];
  if (ev && c && isMe && invites.length && (c.isGroup || invites.length > 1)) {
    statut = _decompteInvites(ev, invites);
  } else if (ev && c && !c.isGroup && isMe) {
    var autre = c.userId, nom = _nomInterlocuteur(c);
    var dans = function (l2) { return (l2 || []).indexOf(autre) > -1; };
    if (dans(ev.attendees)) statut = "✓ " + nom + " participe";
    else if (dans(ev.waitlist)) statut = nom + " est sur liste d'attente";
    else if (dans(ev.maybes)) statut = "🤔 " + nom + " hésite";
    else if (dans(ev.declined)) statut = nom + " ne pourra pas venir";
    else if (ouverte) statut = "En attente de réponse";
  }
  if (ev && c && isMe && ouverte && _isMyEvent(ev)) {
    actions += '<button type="button" class="mca-btn mca-inviter" onclick="event.stopPropagation();inviterAutresActivite(\'' + escapeJsArg(id) + '\')">Inviter d\'autres</button>';
  } else if (ev && !isMe) {
    var r = myRsvp(id);
    if (r === "going") statut = "✓ Tu participes";
    else if (r === "waitlist") statut = "Tu es sur liste d'attente";
    else if (r === "maybe") statut = "🤔 Tu hésites";
    if (ouverte && r !== "going" && r !== "waitlist") {
      actions += '<button type="button" class="mca-btn mca-oui" onclick="event.stopPropagation();repondreCarteActivite(\'' + escapeJsArg(id) + '\',\'going\')">Je viens</button>';
      if (r !== "maybe") actions += '<button type="button" class="mca-btn" onclick="event.stopPropagation();repondreCarteActivite(\'' + escapeJsArg(id) + '\',\'maybe\')">Peut-être</button>';
    }
  }
  actions += '<button type="button" class="mca-btn" onclick="event.stopPropagation();voirCarteActivite(\'' + escapeJsArg(id) + '\')">Voir</button>';

  return '<div class="msg-carte-activite ' + (isMe ? "me" : "them") + '" data-ev="' + escapeHtml(id) + '">'
    + (entete ? '<div class="mca-entete">' + escapeHtml(entete) + '</div>' : '')
    + '<div class="mca-carte" role="button" tabindex="0" aria-label="Voir l\'activité" onclick="event.stopPropagation();voirCarteActivite(\'' + escapeJsArg(id) + '\')">' + corps + '</div>'
    + (statut ? '<div class="mca-statut">' + escapeHtml(statut) + '</div>' : '')
    + '<div class="mca-actions">' + actions + '</div>'
    + '</div>';
}

// Qui a été invité, vu de l'organisateur : ma mémoire d'envoi (cet appareil),
// plus l'interlocuteur d'un 1:1. En groupe, la mémoire SEULE : un membre retiré,
// bloqué ou refusé par le verdict n'a rien reçu, il ne doit pas rester « en
// attente » pour toujours (audit du 2026-11-23).
function _invitesDeLaCarte(ev, c) {
  var vus = {}, out = [];
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  function p(id) { if (id && id !== me && id !== "me" && !vus[id]) { vus[id] = 1; out.push(id); } }
  try { _eventInvitesSent(ev.id).forEach(p); } catch (e) {}
  if (c && !c.isGroup && c.userId) p(c.userId);
  return out;
}

function _decompteInvites(ev, ids) {
  var n = ids.length;
  if (!n) return "";
  var dans = function (l, id) { return (l || []).indexOf(id) > -1; };
  var vient = 0, hesite = 0, non = 0, attente = 0;
  ids.forEach(function (id) {
    if (dans(ev.attendees, id) || dans(ev.waitlist, id)) vient++;
    else if (dans(ev.maybes, id)) hesite++;
    else if (dans(ev.declined, id)) non++;
    else attente++;
  });
  var parts = [n + " invité" + (n > 1 ? "s" : "")];
  if (vient) parts.push(vient + " vien" + (vient > 1 ? "nent" : "t"));
  if (hesite) parts.push(hesite + " hésite" + (hesite > 1 ? "nt" : ""));
  if (non) parts.push(non + " ne vien" + (non > 1 ? "nent" : "t") + " pas");
  if (attente) parts.push(attente + " en attente");
  return parts.join(" · ");
}

// « Inviter d'autres » depuis la carte : la fenêtre d'invitation de la fiche.
function inviterAutresActivite(id) {
  id = String(id || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return;
  try { if (window.tel && tel.action) tel.action("invite_conv_autres", { v: 1 }); } catch (e) {}
  openEventInvite(id);
}

function voirCarteActivite(id) {
  id = String(id || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return;
  var connue = false;
  try { connue = allEvents().some(function (e) { return e && e.id === id; }); } catch (e) {}
  if (connue) openEventDetails(id);
  else _ouvrirLienActivite(id);
}

// Réponse depuis la carte : le RSVP passe par `setEventRsvp` (seule porte,
// gardes d'authentification et d'admission comprises), puis une courte réponse
// part dans la conversation — la personne qui invite la voit tout de suite.
var _carteReponseEnCours = {};
async function repondreCarteActivite(id, rsvp) {
  id = String(id || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || (rsvp !== "going" && rsvp !== "maybe")) return;
  if (_carteReponseEnCours[id]) return;
  var convId = window._openedConvId;
  var ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e && e.id === id; });
  if (!ev) { voirCarteActivite(id); return; }
  if (rsvp === "going" && _eventIsFull(ev)) rsvp = "waitlist";
  var avant = myRsvp(id);
  if (avant === rsvp) return;
  _carteReponseEnCours[id] = true;
  try {
    await setEventRsvp(id, rsvp);
  } finally { delete _carteReponseEnCours[id]; }
  var apres = myRsvp(id);
  if (apres !== rsvp) return; // refus (compte, admission, réseau) : rien n'est dit à sa place
  var titre = "« " + String(ev.title || "l'activité").slice(0, 80) + " »";
  var msg = apres === "going" ? "✓ Je viens à " + titre + " !"
    : apres === "waitlist" ? "Je suis sur liste d'attente pour " + titre
    : "🤔 Peut-être pour " + titre;
  if (convId && typeof envoyerTexteConversation === "function") envoyerTexteConversation(convId, msg);
  try { if (window.tel && tel.action) tel.action("invite_conv_reponse", { v: 1, rsvp: apres }); } catch (e) {}
  _rafraichirFilOuvert();
}

function _rafraichirFilOuvert() {
  try {
    var convId = window._openedConvId;
    if (!convId || typeof renderConvFpThread !== "function") return;
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    if (c) renderConvFpThread(c, c.userName || c.groupName || "");
  } catch (e) { try { diagLog("carte activite rendu " + (e && e.message)); } catch (_) {} }
}

// ── Localisation : l'invariant est tenu par des TESTS, pas par une mutation ──
//
// Constat du 2026-08-23 : `events` est en LECTURE PUBLIQUE INTÉGRALE
// (`[SELECT] Lecture publique · using: true`), `lat`/`lng`/`address` comprises.
// Rien dans la table ne protège un point de rendez-vous.
//
// L'audit a établi que le fix GPS (`irlUserLocation`) ne sert qu'au filtre de
// distance et au recentrage de la carte : les coordonnées publiées viennent
// d'une adresse TAPÉE, du dictionnaire de villes ou d'un géocodage. L'invariant
// « la position de l'appareil ne part pas en base » tient donc déjà.
//
// ⚠️ UNE PREMIÈRE VERSION DE CE LOT LE « VERROUILLAIT » EN ARRONDISSANT DANS
// `_eventRow` TOUTE COORDONNÉE PROCHE DU FIX GPS (même cellule de 0,01°, soit
// ~1,1 km). C'était FAUX, et la contre-revue l'a arrêté avant la fusion :
// **la proximité n'est pas la provenance**. Un café choisi à l'autocomplétion
// à 300 m de chez soi tombe dans la même cellule que le fix GPS — ses
// coordonnées exactes, légitimes et explicitement choisies, étaient réécrites
// au centre de la cellule. On corrigeait un risque hypothétique en cassant le
// parcours IRL réel.
//
// Règle qui remplace la mutation : **ne jamais déduire la provenance d'une
// coordonnée de sa position**. Le jour où un parcours voudra publier la
// position de l'appareil, il devra porter une provenance EXPLICITE
// (`locationSource: "device"`) posée par ce parcours, plus un consentement
// utilisateur réel — et c'est ce chemin-là, et lui seul, qui sera zoné.
// D'ici là, `tests/e2e/irl-trust-safety.spec.js` tient l'invariant : le fix GPS
// n'entre jamais dans un payload d'événement, et un lieu choisi à quelques
// centaines de mètres reste EXACT.

// Les passions sous lesquelles ce compte peut organiser : LES SIENNES, ET
// ELLES SEULES (demande de Benjamin, 2026-11-15 : « quand je crée une activité
// il faut afficher seulement les passions sélectionnées dans le profil »).
// Le catalogue publiable n'est plus qu'un REPLI, quand aucune passion du compte
// ne peut aboutir (compte sans passion, référentiel pas encore arrivé, hors
// ligne) : un `<select>` vide rendrait la création impossible. La liste rendue
// porte alors `repli = true`, et le repeint du référentiel la remplace dès que
// les passions du compte sont résolues.
//
// ⚠️ `passionById` NE REND JAMAIS `null` — sur un identifiant qu'il ne connaît
// pas encore il rend « Passion ». On garde alors l'identifiant, qui dit au moins
// de quoi il s'agit, plutôt qu'un libellé générique répété autant de fois.
// ⚠️ NE PROPOSER QUE CE QUI PEUT ABOUTIR (« sortie A », 2026-08-30). La
// première version de ce correctif poussait `state.user.profiles` TEL QUEL :
//   · les passions ARCHIVÉES remontaient en tête, avec le « ✦ » qui dit
//     « c'est la tienne » — alors que « Mes passions » doit dire la même chose
//     partout (`passionsVivantes`), ce que le même lot respecte dans app-05 ;
//   · une passion `custom_*` était proposée puis REFUSÉE par `submitEvent`
//     après que le formulaire entier a été rempli. C'est exactement ce que la
//     sortie A avait fermé : on cesse de proposer là où ça ne peut pas aboutir.
//
// ⚠️ MAIS `estPassionCanonique` SEULE RAMÈNERAIT LES 19. Elle lit
// `_referentielPassions`, que remplit `chargerReferentielPassions` (app-02) —
// un mécanisme DISJOINT de `PassioPassions.charger()`, qui ne remplit que le
// JSON d'affichage. Mesuré : référentiel plat chargé, `estPassionCanonique`
// rend encore `false`. On accepte donc AUSSI ce que le référentiel plat connaît
// (hors repli hors ligne, qui fabrique ses entrées depuis les profils locaux) :
// il est le miroir de la table `passions`, donc la passion existe et
// `chargerReferentielPassions` la validera.
function _irlPassionPlateConnue(id) {
  try {
    var m = window.PassioPassions;
    if (!m || !m.actif() || !m.pret() || m.horsLigne()) return null;
    var p = m.parId(id);
    return (p && p.id) ? p : null;
  } catch (e) {
    try { diagLog("irl passion plate " + (e && e.message ? e.message : e)); } catch (_) {}
    return null;
  }
}

function _irlPassionsOrganisables(myPassionIds) {
  var out = [];
  var vus = Object.create(null);
  function pousser(id, meta) {
    if (!id || vus[id]) return;
    vus[id] = 1;
    out.push({
      id: id,
      emoji: (meta && meta.emoji) || "\u2728",
      label: (meta && meta.label && meta.label !== "Passion") ? meta.label : id,
    });
  }
  (myPassionIds || []).forEach(function (id) {
    var plate = _irlPassionPlateConnue(id);
    var canonique = false;
    try { canonique = (typeof estPassionCanonique === "function") && estPassionCanonique(id); }
    catch (e) { try { diagLog("irl canonique " + (e && e.message ? e.message : e)); } catch (_) {} }
    if (!plate && !canonique) return;          // ne peut pas aboutir : on ne la propose pas
    var meta = plate;
    if (!meta) { try { meta = (typeof passionById === "function") ? passionById(id) : null; } catch (e) { meta = null; } }
    pousser(id, meta);
  });
  if (out.length) return out;                  // les miennes suffisent : rien d'autre
  try { passionsPubliables().forEach(function (p) { pousser(p.id, p); }); }
  catch (e) { try { diagLog("irl passionsPubliables " + (e && e.message ? e.message : e)); } catch (_) {} }
  out.repli = true;
  return out;
}

// ⚠️ DEUX MÉCANISMES DISJOINTS, ET LE COMMENTAIRE D'ORIGINE LES CONFONDAIT —
// une affirmation qui aurait décidé d'un geste plus tard.
//   · `PassioPassions.charger()` remplit le JSON d'AFFICHAGE (libellés, emoji) ;
//   · `chargerReferentielPassions()` (app-02) remplit `_referentielPassions`,
//     la liste blanche que `requiredCanonicalPassion` consulte à l'ENREGISTREMENT.
// Mesuré : référentiel plat chargé, `estPassionCanonique` rend encore `false`.
// On demande donc les DEUX à l'ouverture — sinon le `<select>` propose une
// passion que « Publier » refuse, là où avant elle n'était pas proposée du tout.
// Jamais au démarrage : l'invariant « 568 Ko hors du chemin critique » tient.
function _irlAssurerReferentielPassions(myPassionIds) {
  // La liste blanche de publication, indépendamment du référentiel d'affichage.
  try { if (typeof chargerReferentielPassions === "function") chargerReferentielPassions(); }
  catch (e) { try { diagLog("irl referentiel canonique " + (e && e.message ? e.message : e)); } catch (_) {} }
  try {
    var m = window.PassioPassions;
    if (!m || !m.actif() || m.pret()) return;
    m.charger().then(function () {
      var sel = document.getElementById("evPassion");
      if (!sel) return;
      var choix = sel.value;
      var liste = _irlPassionsOrganisables(myPassionIds);
      var present = liste.some(function (x) { return x.id === choix; });
      // Le formulaire s'était ouvert sur le catalogue de REPLI (les passions du
      // compte n'étaient pas encore résolues) : maintenant qu'elles le sont, la
      // liste se réduit à elles, même si l'option retenue par défaut n'en est pas.
      var sortDuRepli = sel.getAttribute("data-repli") === "1" && !liste.repli;
      if (choix && !present && !sortDuRepli) return;
      if (!present) choix = liste.length ? liste[0].id : "";
      sel.innerHTML = liste.map(function (p) {
        return '<option value="' + escapeHtml(p.id) + '"' + (p.id === choix ? " selected" : "") + ">"
          + escapeHtml(p.emoji) + " " + escapeHtml(p.label) + "</option>";
      }).join("");
      if (liste.repli) sel.setAttribute("data-repli", "1"); else sel.removeAttribute("data-repli");
      sel.value = choix;
    }).catch(function (e) { try { diagLog("irl referentiel " + (e && e.message ? e.message : e)); } catch (_) {} });
  } catch (e) { try { diagLog("irl referentiel " + e.message); } catch (_) {} }
}

function openCreateEvent(editId, passionSouhaitee) {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("activite")) return;
  // Repartir d'une origine vierge : un marqueur laissé par un brouillon
  // abandonné ne doit pas être attribué à CETTE création. Le pont repose le
  // sien juste après (feedIrlBridgeOpen → openCreateEvent → prefill).
  feedIrlBridgeConsumeOrigin();
  // Une invitation de conversation n'appartient qu'au formulaire qui l'a posée :
  // un nouveau formulaire repart sans destinataire (`poserInvitationFormulaire`
  // la repose juste après, quand on vient d'une conversation).
  window._evInviteCtx = null;
  const ed = editId ? _findCanonicalEvent(editId) : null;
  if (editId && !ed) { toast("Activité introuvable"); return; }
  // Seule la feuille « Gérer » mène ici, et elle est gardée — mais la garde vit
  // désormais dans CHAQUE geste de gestion (2026-11-27) : appelé d'ailleurs, le
  // formulaire d'édition s'ouvrait sur l'activité d'autrui.
  if (editId && !_canManageEvent(ed)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // Le point appartient au LIEU qu'il désigne (`_evSignatureLieu`) : retaper la
  // ville, le code postal ou l'adresse le périme (voir `submitEvent`).
  // `_evPointValide` et non `ed.lat` : une coordonnée 0 est une coordonnée.
  const _pointEd = !!ed && _evPointValide(ed.lat, ed.lng);
  window._evPickedCoords = _pointEd ? { lat: ed.lat, lng: ed.lng, lieu: _evSignatureLieu(ed.city, ed.postalCode, ed.address) } : null;
  // Le nom de lieu que le formulaire a POSÉ lui-même (préremplissage, puis chaque
  // choix dans la recherche) : `_evPlacePick` ne vide que celui-là, jamais un nom tapé.
  window._evLieuNomPose = ed ? String(ed.venue || "") : "";

  // 🔁 REVIREMENT DU 2026-11-15 (demande de Benjamin) : SEULES les passions du
  // profil sont proposées. Organiser dans une autre passion = l'ajouter d'abord
  // dans « Gérer mes passions ». Le « ✦ » (« c'est la tienne ») a disparu avec
  // le catalogue : tout ce qui est listé est à soi.
  // ⚠️ LES PASSIONS ARCHIVÉES N'EN SONT PLUS : `passionsVivantes()` (app-06) est
  // la seule définition de « mes passions » — une passion rangée n'est pas proposée.
  const profilsOrganisateur = (typeof passionsVivantes === "function")
    ? passionsVivantes()
    : (state.user.profiles || []).filter(pr => !pr.archived);
  const myPassionIds = profilsOrganisateur.map(pr => pr && pr.passion).filter(Boolean);
  // ⚠️ SORTIE A : `events.passion_id` porte la même clé étrangère que `posts`.
  // ⚠️ NE PAS RECLASSER EN SILENCE. Si l'activité éditée porte une passion
  // absente du catalogue publiable, aucune `<option>` ne serait marquée
  // `selected` — le navigateur retiendrait alors l'option 0, et
  // `submitEvent` écrirait cette passion-là sans un mot. On réinjecte donc la
  // passion d'origine dans la liste : elle reste visible, elle reste
  // sélectionnée, et le garde de `submitEvent` peut faire son travail en
  // affichant un message au lieu de reclasser dans le dos de l'organisateur.
  const _passionEditee = editId ? (ed && ed.passion) : null;
  // ⚠️ ON NE POUVAIT ORGANISER QUE DANS 19 PASSIONS (2026-09-12). Sur le MÊME
  // écran, la barre de filtres cherche parmi les 5 001 du référentiel plat
  // (`ouvrirRecherchePassionIRL`) — mais ce `<select>` listait
  // `passionsPubliables()`, c'est-à-dire `allPassions()` filtré, donc le socle
  // embarqué. Un compte dont la seule passion est « Ski alpin » pouvait FILTRER
  // les rencontres de ski et n'avait aucun moyen d'en ORGANISER une.
  //
  // Que le mode ÉDITION réinjecte déjà la passion d'origine (juste en dessous)
  // prouve que le manque était connu : il n'avait été rustiné que côté édition.
  //
  // Les passions DU COMPTE passent donc en tête, résolues par `passionById`
  // (qui sait retomber sur `PassioPassions.parId`), puis le catalogue publiable.
  const _pubs = _irlPassionsOrganisables(myPassionIds);
  const _repli = !!_pubs.repli;
  if (!editId && passionSouhaitee && !profilsOrganisateur.some(p => p && !p.archived && !p._parDefaut && p.passion === passionSouhaitee)) {
    const nom = escapeHtml(passionById(passionSouhaitee).label);
    openModal(`<div class="modal-title">Proposer une sortie</div>
      <p class="modal-subtitle">Ajoute ${nom} à tes passions ou réactive-la sur ton profil pour organiser cette sortie.</p>
      <button type="button" class="btn primary block" onclick="ouvrirGestionPassions()">Gérer mes passions</button>`);
    return;
  }
  if (_passionEditee && !_pubs.some(function (x) { return x.id === _passionEditee; })) {
    const _pOrig = (typeof passionById === "function") ? passionById(_passionEditee) : null;
    // Une activité créée sous une passion retirée du profil depuis reste
    // publiable : seule une passion que « Enregistrer » refusera le dit.
    let _publiable = !!_irlPassionPlateConnue(_passionEditee);
    try { _publiable = _publiable || ((typeof estPassionCanonique === "function") && estPassionCanonique(_passionEditee)); }
    catch (e) { try { diagLog("irl canonique " + (e && e.message ? e.message : e)); } catch (_) {} }
    _pubs.push({ id: _passionEditee, emoji: (_pOrig && _pOrig.emoji) || "✨",
                 label: ((_pOrig && _pOrig.label && _pOrig.label !== "Passion") ? _pOrig.label : _passionEditee) + (_publiable ? "" : " (non publiable)") });
  }
  const sortedPassions = _pubs.slice().sort((a, b) =>
    (myPassionIds.includes(a.id) ? 0 : 1) - (myPassionIds.includes(b.id) ? 0 : 1));
  const selPassion = ed ? ed.passion : passionSouhaitee || "";
  const passionOptions = sortedPassions
    .map(p => `<option value="${escapeHtml(p.id)}"${p.id === selPassion ? " selected" : ""}>${escapeHtml(p.emoji)} ${escapeHtml(p.label)}</option>`).join("");

  const eventTypes = ["Atelier", "Jam session", "Concert", "Exposition", "Sport & activité", "Randonnée", "Dégustation", "Book club", "Cours", "Marché", "Soirée", "Rencontre", "Conférence", "Compétition", "Autre"];
  // ⚠️ NE PAS RECLASSER EN SILENCE, ICI NON PLUS (2026-11-27). Un type ou une durée
  // hors de ces listes (écrits par une autre porte, ou une liste qui a changé) ne
  // marquait aucune `<option>` : le navigateur retenait la première — « Atelier »,
  // « 1 h » — et corriger une faute dans le titre réécrivait le type et l'heure de
  // fin. Même remède que pour la passion : la valeur d'origine reste dans la liste.
  if (ed && ed.eventType && !eventTypes.includes(ed.eventType)) eventTypes.push(String(ed.eventType));
  const typeOptions = eventTypes.map(t => `<option value="${escapeHtml(t)}"${ed && ed.eventType === t ? " selected" : ""}>${escapeHtml(t)}</option>`).join("");
  const dureesH = [1, 2, 3, 4, 6, 8, 12, 24];
  const _dureeBrute = ed ? (_eventEndAt(ed) - ed.date) / 3600000 : null;
  const dureeEd = ed ? (Math.abs(_dureeBrute - Math.round(_dureeBrute)) < 0.001 ? Math.round(_dureeBrute) : _dureeBrute) : null;
  if (dureeEd !== null && dureeEd > 0 && !dureesH.includes(dureeEd)) { dureesH.push(dureeEd); dureesH.sort((a, b) => a - b); }
  const _dureeLibelle = (h) => h === 24 ? "Journée"
    : Number.isInteger(h) ? h + " h"
    : (Math.floor(h) ? Math.floor(h) + " h " : "") + String(Math.round((h - Math.floor(h)) * 60)).padStart(Math.floor(h) ? 2 : 1, "0") + (Math.floor(h) ? "" : " min");
  // ⚠️ `v()` ÉCHAPPE DÉJÀ. Ne jamais l'envelopper dans un second
  // `escapeHtml()` : dix champs l'étaient, et le formulaire d'édition
  // affichait « Café d&#39;Or » au lieu de « Café d'Or ». Pire, la valeur
  // corrompue était RÉENREGISTRÉE au premier « Enregistrer », donc la
  // corruption s'aggravait à chaque édition (`&#39;` puis `&amp;#39;`…).
  // Le textarea `evDesc` était le seul appel correct — il sert de témoin.
  const v = (x, d) => escapeHtml(String(ed && ed[x] != null && ed[x] !== "" ? ed[x] : (d == null ? "" : d)));
  // Une visio déjà publiée garde le choix même quand la création est coupée :
  // sans lui, l'enregistrer la ferait passer « sur place », sans ville.
  const _edVisio = _evEnVisio(ed);
  const _choixVisio = !!window.PassioVisio && (PassioVisio.actif() || _edVisio);
  // Date pré-remplie DANS le markup (et non via un setTimeout après ouverture) :
  // le champ était vide pendant les premières millisecondes et une soumission
  // rapide échouait sur « Choisis une date ».
  const _localDay = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const dateValue = ed ? _localDay(ed.date) : _localDay(Date.now() + 7 * 86400000);

  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">${editId ? "Modifier l'activité" : "Créer une activité"}</div>
    <div class="modal-subtitle">${editId ? "Les inscrits seront prévenus de tes changements." : "Rejoins ou crée des moments réels avec ta communauté."}</div>

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Photo de couverture</div>
    <div id="evCoverPreviewWrap" style="width:100%;height:140px;border-radius:14px;overflow:hidden;background:linear-gradient(135deg,#4c1d95,#7c3aed);display:flex;align-items:center;justify-content:center;margin-bottom:10px;position:relative;cursor:pointer;" onclick="document.getElementById('evCoverFile').click()">
      <img loading="lazy" decoding="async" id="evCoverPreviewImg" src="" alt="" style="display:none;width:100%;height:100%;object-fit:cover;position:absolute;inset:0;"/>
      <div id="evCoverPreviewPlaceholder" style="text-align:center;color:rgba(255,255,255,0.85);">
        <div style="font-size:12px;font-weight:700;">Appuie pour choisir une photo</div>
        <div style="font-size:10px;opacity:0.7;margin-top:2px;">JPG, PNG — recommandé 1200×400</div>
      </div>
      <input type="file" id="evCoverFile" accept="image/*" style="display:none;" onchange="previewEventCover(this)"/>
      <button id="evCoverRemoveBtn" onclick="event.stopPropagation();removeEventCover()" style="display:none;position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.5);border:none;color:#fff;border-radius:20px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;">✕ Supprimer</button>
    </div>
    <input type="hidden" id="evCoverData"/>

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Infos principales</div>
    <label class="field"><span>Titre *</span>
      <input type="text" class="input" id="evTitle" placeholder="Ex : Jam session guitare débutants" maxlength="80" value="${v("title")}"/>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <label class="field"><span>Passion *</span>
        <select class="input" id="evPassion"${_repli ? ' data-repli="1"' : ""}>${passionOptions}</select>
      </label>
      <label class="field"><span>Type</span>
        <select class="input" id="evType">${typeOptions}</select>
      </label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
      <label class="field"><span>Date *</span>
        <input type="date" class="input" id="evDate" value="${escapeHtml(dateValue)}" min="${escapeHtml(ed ? "" : _localDay(Date.now()))}"/>
      </label>
      <label class="field"><span>Heure *</span>
        <input type="time" class="input" id="evTime" required value="${ed ? _eventTimeLabel(ed) : ""}"/>
      </label>
      <label class="field"><span>Durée</span>
        <select class="input" id="evDuration">
          ${dureesH.map(h => `<option value="${escapeHtml(h)}"${(ed && dureeEd === h) || (!ed && h === 2) ? " selected" : ""}>${escapeHtml(_dureeLibelle(h))}</option>`).join("")}
        </select>
      </label>
    </div>
    <!-- Récurrence : les clubs (le cœur de cible) se retrouvent chaque semaine ;
         sans ça il fallait recréer l'événement à la main à chaque fois. -->
    ${editId ? "" : `
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px;">
        <label class="field"><span>Se répète</span>
          <select class="input" id="evRecurrence" onchange="_evSyncRecurrenceUi()">
            ${Object.keys(RECURRENCE_LABELS).map(k => `<option value="${escapeHtml(k)}">${RECURRENCE_LABELS[k]}</option>`).join("")}
          </select>
        </label>
        <label class="field" id="evOccWrap" style="display:none;"><span>Occurrences</span>
          <input type="number" class="input" id="evOccurrences" min="2" max="${RECURRENCE_MAX_OCCURRENCES}" value="6"/>
        </label>
      </div>`}

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Lieu</div>
    ${_choixVisio ? `<div class="ev-visibilite ev-format" role="radiogroup" aria-label="Où se passe cette activité ?">
      <label class="ev-visibilite-choix" for="evFormatIrl">
        <input type="radio" name="evFormat" id="evFormatIrl" value="irl"${_edVisio ? "" : " checked"} onchange="PassioVisio.majFormulaire()"/>
        <span><strong>Sur place</strong><small>On se retrouve quelque part.</small></span>
      </label>
      <label class="ev-visibilite-choix" for="evFormatVisio">
        <input type="radio" name="evFormat" id="evFormatVisio" value="visio"${_edVisio ? " checked" : ""} onchange="PassioVisio.majFormulaire()"/>
        <span><strong>En visio</strong><small>Chacun depuis chez soi.</small></span>
      </label>
    </div>
    <label class="field${_edVisio ? "" : " visio-masque"}"><span>Lien de ta visio *</span>
      <input type="url" class="input" id="evVisioLien" inputmode="url" autocomplete="off" autocapitalize="off" placeholder="Colle ton lien Zoom, Meet…" maxlength="500" value="${_edVisio ? v("address") : ""}"/>
      <small class="visio-aide">Seuls les participants que tu valides verront ce lien. En visio, l'activité est gratuite.</small>
    </label>` : ""}
    <!-- Autocomplétion : sans elle, la ville était saisie à la main puis
         géocodée « au mieux » — un lieu mal orthographié n'apparaissait jamais
         sur la carte, et l'événement devenait invisible en filtre distance. -->
    <label class="field"><span>Chercher le lieu ou l'adresse</span>
      <input type="text" class="input" id="evPlaceSearch" autocomplete="off" placeholder="Tape une adresse, un bar, une salle…" oninput="_evPlaceSuggest(this.value)"/>
    </label>
    <div id="evPlaceSuggestions" class="irl-suggest" style="display:none;"></div>
    <div id="evPlacePicked" style="display:${_pointEd ? "flex" : "none"};align-items:center;gap:6px;font-size:12px;color:#16a34a;font-weight:700;margin:-4px 0 10px;"><span>Position précise enregistrée</span></div>

    <label class="field"><span>Nom du lieu</span>
      <input type="text" class="input" id="evVenue" placeholder="Café du Coin, Parc, Studio…" maxlength="80" value="${v("venue")}"/>
    </label>
    <label class="field"><span>Adresse</span>
      <input type="text" class="input" id="evAddress" placeholder="12 rue de la Paix" maxlength="100" value="${_edVisio ? "" : v("address")}" oninput="_evLieuRetouche()"/>
    </label>
    <div style="display:grid;grid-template-columns:1fr 2fr;gap:10px;">
      <label class="field"><span>Code postal</span>
        <input type="text" class="input" id="evPostal" placeholder="75001" maxlength="10" value="${v("postalCode")}" oninput="_evLieuRetouche()"/>
      </label>
      <label class="field"><span>Ville *</span>
        <input type="text" class="input" id="evCity" placeholder="Paris" maxlength="60" value="${_edVisio ? "" : v("city")}" oninput="_evLieuRetouche()"/>
      </label>
    </div>

    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.12em;color:var(--accent);margin:14px 0 8px;">Détails</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <label class="field"><span>Prix indicatif en € (0 = gratuit)</span>
        <input type="number" class="input" id="evPrice" inputmode="decimal" step="0.01" placeholder="0" min="0" max="99999" value="${v("price", 0)}"/>
      </label>
      <label class="field"><span>Places max</span>
        <input type="number" class="input" id="evMax" placeholder="Illimité" min="1" max="9999" value="${v("maxAttendees")}"/>
      </label>
    </div>
    <label class="field"><span>Contact (tél ou email)</span>
      <input type="text" class="input" id="evContact" placeholder="06 12 34 56 78" maxlength="80" value="${v("contact")}"/>
    </label>
    <label class="field"><span>Lien (Eventbrite, site…)</span>
      <input type="url" class="input" id="evLink" placeholder="https://…" maxlength="200" value="${v("externalLink")}"/>
    </label>
    <label class="field"><span>Description</span>
      <textarea class="textarea" id="evDesc" placeholder="Programme, ambiance, quoi apporter…" maxlength="800" style="min-height:90px;">${v("desc")}</textarea>
    </label>

    <div class="ev-visibilite" role="radiogroup" aria-label="Qui peut voir cette activité ?">
      <label class="ev-visibilite-choix" for="evVisPublique">
        <input type="radio" name="evVisibilite" id="evVisPublique" value="publique"${ed && ed.visibilite === "privee" ? "" : " checked"} onchange="majChoixVisibilite()"/>
        <span><strong>🌍 Publique</strong><small>Visible par tous dans Rencontrer.</small></span>
      </label>
      <label class="ev-visibilite-choix" for="evVisPrivee">
        <input type="radio" name="evVisibilite" id="evVisPrivee" value="privee"${ed && ed.visibilite === "privee" ? " checked" : ""} onchange="majChoixVisibilite()"/>
        <span><strong>🔒 Privée</strong><small>${editId ? "Seuls les invités et les inscrits la voient." : "Seules les personnes invitées la voient."}</small></span>
      </label>
    </div>
    ${editId ? "" : `<label class="ev-au-fil" for="evAuFil">
      <input type="checkbox" id="evAuFil" checked/>
      <span><strong>Publier aussi dans le fil Découvrir</strong><small>Une carte de l'activité apparaît dans le fil de tes abonnés.</small></span>
    </label>`}
    <button class="btn primary block" style="margin-top:8px;" onclick="submitEvent(${editId ? "'" + escapeJsArg(editId) + "'" : ""})">${editId ? "Enregistrer les modifications" : "Publier"}</button>
  `);

  setTimeout(() => {
    // Couverture existante en édition
    if (ed && ed.coverUrl) {
      const img = document.getElementById("evCoverPreviewImg");
      const ph = document.getElementById("evCoverPreviewPlaceholder");
      const rm = document.getElementById("evCoverRemoveBtn");
      const dt = document.getElementById("evCoverData");
      if (img) { img.src = ed.coverUrl; img.style.display = "block"; }
      if (ph) ph.style.display = "none";
      if (rm) rm.style.display = "block";
      if (dt) dt.value = ed.coverUrl;
    }
  }, 20);

  if (_choixVisio) PassioVisio.majFormulaire();

  // Inviter directement des personnes (création seulement).
  if (!editId) { try { poserInvitationDirecte(); } catch (e) { try { diagLog("invite directe " + (e && e.message)); } catch (_) {} } }

  _irlAssurerReferentielPassions(myPassionIds);
}

// Le nombre d'occurrences n'a de sens que si une répétition est choisie.
function _evSyncRecurrenceUi() {
  const sel = document.getElementById("evRecurrence");
  const wrap = document.getElementById("evOccWrap");
  if (sel && wrap) wrap.style.display = (sel.value && sel.value !== "none") ? "" : "none";
}

// ===== Autocomplétion de lieu du formulaire (Nominatim) =====
// Remplit venue/adresse/CP/ville ET mémorise les coordonnées EXACTES : c'est ce
// qui garantit que le marqueur tombe au bon endroit et que le filtre distance
// fonctionne. Sans « , France » forcé → les événements à l'étranger marchent.
let _evPlaceT;
function _evPlaceSuggest(query) {
  const box = document.getElementById("evPlaceSuggestions");
  if (!box) return;
  clearTimeout(_evPlaceT);
  if (!query || query.trim().length < 3) { box.style.display = "none"; return; }
  _evPlaceT = setTimeout(async () => {
    const results = await passioGeoSuggest(query, 6);
    // La saisie a pu continuer pendant la requête : ne pas écraser un rendu plus récent.
    const cur = document.getElementById("evPlaceSearch");
    if (cur && cur.value.trim() !== query.trim()) return;
    if (!results.length) {
      box.innerHTML = '<div class="irl-suggest-empty">Aucun lieu trouvé</div>';
      box.style.display = "block";
      return;
    }
    window._evSuggestCache = results;
    box.innerHTML = results.map((res, i) =>
      `<button type="button" class="irl-suggest-item" onclick="_evPlacePick(${i})">
        <b>${escapeHtml(res.name || res.label)}</b><span>${escapeHtml([res.postcode, res.city, res.context].filter(Boolean).join(" · ").slice(0, 70))}</span>
      </button>`).join("");
    box.style.display = "block";
  }, 300);
}

// ══════════════════════════════════════════════════════════════════════════
// UN POINT APPARTIENT AU LIEU QU'IL DÉSIGNE (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// `_evPickedCoords` — le point d'une suggestion choisie, ou celui de l'activité
// qu'on modifie — passait AVANT tout à la soumission, quoi qu'on ait retapé
// ensuite : déplacer une activité de Paris à Lyon en changeant la ville à la
// main laissait le marqueur, les distances et le pointage à Paris, tout en
// prévenant les inscrits que « le lieu a changé ». Le point porte désormais la
// signature du lieu saisi au moment où il a été posé ; s'il ne correspond plus à
// ce que le formulaire envoie, il est abandonné et le lieu est recalculé.
// Le NOM du lieu n'en fait pas partie : on le corrige sans changer d'endroit.
function _evSignatureLieu(ville, codePostal, adresse) {
  return [ville, codePostal, adresse].map(function (x) { return String(x == null ? "" : x).trim().toLowerCase().replace(/\s+/g, " "); }).join("|");
}
function _evSignatureLieuSaisi() {
  var v = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
  return _evSignatureLieu(v("evCity"), v("evPostal"), v("evAddress"));
}
// La mention « Position précise enregistrée » ne reste que tant qu'elle est vraie.
function _evLieuRetouche() {
  var p = window._evPickedCoords, ok = document.getElementById("evPlacePicked");
  if (ok) ok.style.display = (p && _evPointValide(p.lat, p.lng) && (p.lieu == null || p.lieu === _evSignatureLieuSaisi())) ? "flex" : "none";
}

// ⚠️ UN CHOIX DANS LA LISTE REMPLACE LE LIEU, IL NE S'Y AJOUTE PAS (2026-11-27).
// Le petit `set` n'écrivait qu'une valeur NON VIDE : choisir « Place Bellecour »
// après « 12 rue de la Paix » gardait l'adresse parisienne sous un point lyonnais,
// un résultat sans code postal gardait celui du lieu d'avant — et à l'édition, où
// tout est prérempli, le premier choix donnait d'emblée une adresse composite,
// annoncée aux inscrits. Adresse et code postal suivent donc TOUJOURS le choix ;
// la ville aussi quand le résultat en porte une (elle est obligatoire) ; le nom du
// lieu n'est vidé que s'il venait du formulaire lui-même (`_evLieuNomPose`), pour
// ne pas effacer un nom tapé à la main avant de chercher l'adresse.
function _evPlacePick(i) {
  const res = (window._evSuggestCache || [])[i];
  if (!res) return;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ""; };
  const head = res.name || res.label || "";
  // Un POI (bar, salle) donne un nom ; une adresse pure commence par un numéro.
  const adressePure = /^\d/.test(head);
  const nom = document.getElementById("evVenue");
  if (!adressePure) { set("evVenue", head); window._evLieuNomPose = head; }
  else if (nom && nom.value.trim() === String(window._evLieuNomPose || "").trim()) { nom.value = ""; window._evLieuNomPose = ""; }
  set("evAddress", adressePure ? head : "");
  set("evPostal", res.postcode);
  if (res.city) set("evCity", res.city);
  window._evPickedCoords = { lat: res.lat, lng: res.lng, lieu: _evSignatureLieuSaisi() };
  const box = document.getElementById("evPlaceSuggestions");
  if (box) box.style.display = "none";
  const ok = document.getElementById("evPlacePicked");
  if (ok) ok.style.display = "flex";
  toast("Lieu enregistré : " + head);
}

// ===== Gestion d'un événement par son organisateur =====
function openEventManage(id) {
  const ev = _findCanonicalEvent(id) || allEvents().find(e => e.id === id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const cancelled = _eventIsCancelled(ev);
  // Les NOMBRES affichés passent par `_nbInscrits` (C-04) : la liste lisible
  // n'est pas le compteur, même si l'organisation, elle, lit toutes les lignes.
  const n = _nbInscrits(ev, "going");
  const seriesCount = ev.seriesId ? allEvents().filter(e => e.seriesId === ev.seriesId).length : 0;
  const checked = _nbInscrits(ev, "checked_in");
  const enAttente = _nbInscrits(ev, "waitlist");
  // 2026-11-27 (ergonomie c) : huit boutons identiques, « Supprimer » collé à
  // « Annuler l'activité ». Désormais : les demandes à valider en tête (quand il
  // y en a — nombre lu en base), puis Modifier · Inviter · Participants, les
  // gestes secondaires ensuite, et une zone « sensible » à part pour annuler et
  // supprimer. Aucun geste n'est retiré.
  const demandes = demandesAValider(id);
  const over = _eventIsOver(ev);
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Gérer l'activité</div>
    <div class="modal-subtitle">${escapeHtml(ev.title || "")} · ${n} inscrit${n > 1 ? "s" : ""} · <span data-presence-total="${escapeHtml(id)}">${checked} sur place</span></div>
    ${ev._nonPubliee ? `<div role="status" style="margin-top:12px;font-size:13px;color:var(--muted);">Cette activité n'existe encore que sur cet appareil : personne d'autre ne la voit.</div>
    <button class="btn primary block" style="margin-top:8px;" data-republier="1" onclick="republierActivite('${escapeJsArg(id)}')">Publier maintenant</button>` : ""}
    <button class="btn primary block ev-gerer-demandes" data-gerer-demandes="${escapeHtml(id)}" ${demandes > 0 ? "" : "hidden"} style="margin-top:12px;" onclick="closeModal();openEventParticipantValidation('${escapeJsArg(id)}')">${demandes > 0 ? texteDemandesAValider(demandes) : ""}</button>
    <div class="ev-gerer-groupe" role="group" aria-label="Actions principales">
      <button class="btn secondary block" onclick="closeModal();openCreateEvent('${escapeJsArg(id)}')">Modifier les informations</button>
      ${cancelled || over ? "" : `<button class="btn secondary block" onclick="closeModal();openEventInvite('${escapeJsArg(id)}')">${activiteEstPrivee(ev) ? "Invités" : "Inviter des personnes"}</button>`}
      <button class="btn secondary block" onclick="closeModal();openEventParticipantValidation('${escapeJsArg(id)}')">Participants</button>
    </div>
    <div class="ev-gerer-groupe ev-gerer-secondaire" role="group" aria-label="Autres actions">
      <button class="btn ghost block" onclick="closeModal();_messageEventAttendees('${escapeJsArg(id)}')">Prévenir les inscrits</button>
      ${enAttente ? `<button class="btn ghost block" onclick="closeModal();openEventWaitlist('${escapeJsArg(id)}')">Liste d'attente (${enAttente})</button>` : ""}
      ${cancelled && ev._annulationNonPrevenue ? `<button class="btn ghost block" onclick="closeModal();_reprevenirAnnulation('${escapeJsArg(id)}')">Prévenir les inscrits de l'annulation</button>` : ""}
      <button class="btn ghost block" onclick="closeModal();openEventCoOrganizers('${escapeJsArg(id)}')">Coorganisation</button>
    </div>
    <div class="ev-gerer-danger" role="group" aria-labelledby="evGererDangerTitre">
      <div class="ev-gerer-danger-titre" id="evGererDangerTitre">Zone sensible</div>
      <button class="btn ghost block" onclick="toggleCancelEvent('${escapeJsArg(id)}')">${cancelled ? "Réactiver l'activité" : "Annuler l'activité"}</button>
      ${seriesCount > 1 ? `<button class="btn ghost block" onclick="cancelEventSeries('${escapeJsArg(id)}')">Annuler toute la série (${seriesCount} dates)</button>` : ""}
      <button class="btn ghost block ev-gerer-supprimer" onclick="deleteEventConfirm('${escapeJsArg(id)}')">Supprimer définitivement</button>
    </div>
    <button class="btn ghost block" style="margin-top:12px;" onclick="closeModal()">Fermer</button>
  `);
  // Le nombre de demandes vient de la base : relu à chaque ouverture, le bouton
  // de tête suit sa réponse (`_signalerDemandesAValider`).
  rafraichirDemandesAValider(id, true);
}

// ===== Co-organisateurs =====
// Un événement porté par une seule personne meurt avec elle : on partage les
// droits d'édition (policy « Update organisateurs » côté RLS).
function openEventCoOrganizers(id) {
  toast("La coorganisation est suspendue en attendant les invitations avec consentement.");
}
async function toggleEventCoOrganizer(id, userId) {
  openEventCoOrganizers(id);
}

// ===== Liste d'attente (vue organisateur) =====
function _copiesSortieOrganisation(id) {
  return [...new Set([_findCanonicalEvent(id), (state.seed.events || []).find(e => e.id === id)].filter(Boolean))];
}

// La RPC classe la file par date d'arrivée. PostgREST peut plafonner chaque
// réponse : ne jamais prendre la longueur de la première page pour le total.
async function _lireFileOrganisation(id) {
  const lire = () => supa.rpc("participants_validation", { p_event_id: id }, { count: "exact" });
  const premiere = await lire();
  if (premiere.error || !Array.isArray(premiere.data) || !Number.isInteger(premiere.count)) throw new Error("lecture file");
  const lignes = premiere.data.slice();
  const taille = lignes.length;
  while (lignes.length < premiere.count) {
    if (!taille) throw new Error("page vide");
    const page = await lire().range(lignes.length, lignes.length + taille - 1);
    if (page.error || !page.data?.length || page.count !== premiere.count) throw new Error("file modifiée");
    lignes.push(...page.data);
  }
  if (lignes.length !== premiere.count || new Set(lignes.map(a => a.user_id)).size !== lignes.length) throw new Error("file incohérente");
  return lignes;
}

function _lignesFileOrganisation(id, wl, reservations) {
  return `
    ${reservations.length ? `<div role="status" style="margin-top:12px">
      <strong>En attente de validation</strong>
      ${reservations.map(uid => `<div data-reservation="${escapeHtml(uid)}">${escapeHtml((userById(uid) || {}).name || "Participant")}</div>`).join("")}
      <button class="btn ghost block" onclick="openEventParticipantValidation('${escapeJsArg(id)}', null, this)">Valider les participants</button>
    </div>` : ""}
    <div style="margin-top:12px;max-height:320px;overflow-y:auto;">
      ${wl.map((u, i) => {
        const p = userById(u) || { name: "Participant", avatar: "#8b5cf6", profileEmoji: "✨" };
        return `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
          <span style="font-size:12px;color:var(--muted);width:18px;">${i + 1}</span>
          <div class="avatar sm" style="background:${avatarBg(p)};">${avatarInner(p)}</div>
          <span style="flex:1;font-size:13px;">${escapeHtml(p.name || "Participant")}</span>
          <button class="btn small primary" onclick="promoteWaitlisted('${escapeJsArg(id)}','${escapeJsArg(u)}',this)">Réserver la place</button>
        </div>`;
      }).join("") || '<div style="font-size:13px;color:var(--muted);padding:12px 0;">Personne en liste d’attente.</div>'}
    </div>`;
}

async function openEventWaitlist(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev)) return;
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Liste d'attente</div>
    <div class="modal-subtitle">${RSVP_LABELS.waitlist.detailOrganisation}</div>
    <div data-file-sortie="${escapeHtml(id)}" aria-busy="${!!window._supaReal}">${_lignesFileOrganisation(id, ev.waitlist || [], [])}</div>
    <button class="btn secondary block" style="margin-top:12px;" onclick="closeModal()">Fermer</button>
  `);
  // Comme dans Participants, seuls les accords du serveur distinguent les
  // réservations encore à valider de celles qui sont déjà confirmées.
  if (!window._supaReal) return;
  const panneau = document.querySelector("#modalBackdrop.active [data-file-sortie]");
  const compte = MY_UID, etat = state;
  try {
    const participants = await _lireFileOrganisation(id);
    if (MY_UID !== compte || state !== etat || !panneau.isConnected) return;
    const lignes = participants.filter(a => a.user_id !== compte);
    const file = participants.filter(a => a.rsvp === "waitlist").map(a => a.user_id);
    const demandes = lignes.filter(a => a.rsvp === "going" && !a.valide).map(a => a.user_id);
    const inconnus = [...file, ...demandes].filter(uid => !(userById(uid) || {}).name);
    if (inconnus.length && typeof _resolveProfilesByIds === "function") {
      try { await _resolveProfilesByIds(inconnus); }
      catch (e) { if (typeof diagLog === "function") diagLog("file : noms indisponibles"); }
    }
    if (MY_UID !== compte || state !== etat || panneau !== document.querySelector("#modalBackdrop.active [data-file-sortie]")) return;
    if (panneau.querySelector("button:disabled")) return;
    const venants = participants.filter(a => a.rsvp === "going").map(a => a.user_id);
    // Une réponse vide peut aussi indiquer une perte du droit de gestion.
    // Dans ce cas le panneau est vide mais les compteurs publics sont conservés.
    for (const copie of participants.length ? _copiesSortieOrganisation(id) : []) {
      copie.attendees = venants.slice();
      copie.waitlist = file.slice();
      if (copie.counts) copie.counts = { ...copie.counts, going: venants.length, waitlist: file.length };
    }
    saveState();
    _patchEventCardJoin(id);
    _refreshEventDetailIfOpen(id);
    panneau.innerHTML = _lignesFileOrganisation(id, file, demandes);
  } catch (e) {
    if (MY_UID === compte && state === etat && panneau === document.querySelector("#modalBackdrop.active [data-file-sortie]")) {
      panneau.insertAdjacentHTML("beforeend", `<button class="btn ghost block" onclick="openEventWaitlist('${escapeJsArg(id)}')">Actualiser les statuts</button>`);
    }
  } finally { panneau.setAttribute("aria-busy", "false"); }
}

async function promoteWaitlisted(id, userId, bouton) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev)) return;
  const compte = MY_UID, etat = state;
  // ⚠️ IRL-04 (contre-revue Astra, 2026-09-15) : la promotion MANUELLE restait
  // optimiste — la personne passait dans `attendees`, était notifiée et
  // « Participant inscrit » s'affichait, même quand le serveur refusait (zéro
  // ligne : elle avait quitté la liste d'attente entre-temps, ou la capacité
  // était atteinte). Le verdict serveur d'abord, l'écran ensuite — comme la
  // promotion automatique, corrigée le 14/09.
  let notifieeParServeur = false;
  let promu = userId;
  if (window._supaReal && typeof supaPromoteFromWaitlist === "function") {
    // Promotion CHOISIE par l'organisation : la base vérifie ce droit (B-02).
    if (bouton && bouton.disabled) return false;
    if (bouton) bouton.disabled = true;
    let ok;
    try { ok = await supaPromoteFromWaitlist(id, userId); }
    finally { if (bouton) bouton.disabled = false; }
    if (MY_UID !== compte || state !== etat) return false;
    if (!ok) {
      try { if (typeof diagLog === "function") diagLog("promotion manuelle KO " + id); } catch (e) {}
      toast("⚠️ Inscription non enregistrée : la personne n'est peut-être plus en liste d'attente, ou l'activité est complète.");
      if (document.querySelector("#modalBackdrop.active [data-file-sortie]")?.dataset.fileSortie === id) await openEventWaitlist(id);
      return false;
    }
    notifieeParServeur = !!ok.notifieeParServeur;
    // La personne que la base a RÉELLEMENT promue. En promotion CHOISIE, la base
    // ne promeut que celle qu'on désigne (`p_user_id`), et elle la nomme à
    // l'organisation (R24) : sans nom, la désignée reste la bonne réponse.
    if (ok.userId) promu = ok.userId;
  }
  // Listes, compteur serveur mémorisé (C-04), carte et fiche ouverte : même
  // chemin que la promotion automatique.
  // La synchronisation peut remplacer la sortie pendant l'écriture. Repartir
  // de la version affichée, qui peut aussi avoir déjà reçu la promotion.
  const actuelle = _findCanonicalEvent(id);
  if (actuelle && _canManageEvent(actuelle)) _appliquerPromotionLocale(actuelle, promu, true);
  // La notification d'origine serveur est déjà écrite par la RPC : ne pas doubler.
  if (!notifieeParServeur && typeof supaInsertNotif === "function") supaInsertNotif(promu, "event_update", id, "t'a inscrit·e depuis la liste d'attente !");
  toast("Place réservée. Il te reste à confirmer la participation.");
  const panneau = document.querySelector("#modalBackdrop.active [data-file-sortie]");
  if (actuelle && _canManageEvent(actuelle) && panneau && panneau.dataset.fileSortie === id) {
    await openEventWaitlist(id);
  }
  return true;
}

// Annule TOUTES les dates à venir d'une série récurrente d'un coup.
async function cancelEventSeries(id) {
  const ref = _findCanonicalEvent(id);
  if (!ref || !ref.seriesId) return;
  if (!_canManageEvent(ref)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const all = allEvents().filter(e => e.seriesId === ref.seriesId && !_eventIsOver(e));
  if (!(await confirmerAction({ titre: "Annuler les " + all.length + " dates à venir ?", texte: "Toute la série est annulée. Les inscrits seront prévenus.", libelle: "Annuler la série", annuler: "Garder la série", danger: true }))) return;
  closeModal();
  // ⚠️ IRL-13 (contre-revue Astra, 2026-09-15) : « Série annulée » était
  // annoncé même quand TOUS les appels serveur échouaient — chaque refus
  // faisait `continue` en silence et le toast final ne comptait rien. On
  // compte, et l'écran dit ce qui s'est passé : tout, une partie, ou rien.
  let annulees = 0, refusees = 0, aPrevenir = 0, prevenues = 0, datesMuettes = 0;
  for (const e of all) {
    const canon = _findCanonicalEvent(e.id);
    if (!canon || _eventIsCancelled(canon)) continue;
    if (window._supaReal && typeof supaCancelEvent === "function") {
      const okOcc = await supaCancelEvent(canon.id, true);
      if (!okOcc) { refusees++; try { if (typeof diagLog === "function") diagLog("annulation série KO " + canon.id); } catch (e) {} continue; }
    }
    // Toutes les copies, relues APRÈS l'attente (voir `toggleCancelEvent`).
    const copies = _copiesSortieOrganisation(canon.id);
    (copies.length ? copies : [canon]).forEach(c => { c.status = "cancelled"; });
    annulees++;
    // Paiements (2026-12-21) : chaque date annulée rembourse ses places payées.
    try { if (window.PassioPaiements) PassioPaiements.apresAnnulation(canon.id); } catch (e) {}
    // Village à 100 (A3) : chaque date dit combien de ses inscrits ont VRAIMENT été prévenus.
    const v = await _prevenirInscrits(_findCanonicalEvent(canon.id) || canon, "event_cancelled");
    aPrevenir += v.total; prevenues += v.prevenues;
    // Un refus sans compte (débit de la base atteint par une longue série, réseau)
    // ne se voyait pas dans les sommes : la date est comptée à part (2026-11-27).
    if (v.motif && !v.personne) datesMuettes++;
  }
  saveState();
  window._irlMapSig = null;
  renderIRL();
  if (refusees === 0 && datesMuettes) toast("⚠️ Série annulée, mais les inscrits de " + datesMuettes + " date" + (datesMuettes > 1 ? "s" : "") + " sur " + annulees + " n'ont pas pu être prévenus", "warning");
  else if (refusees === 0 && prevenues < aPrevenir) toast("⚠️ Série annulée, mais " + (aPrevenir - prevenues) + " notification(s) d'inscrit·e n'ont pas pu partir", "warning");
  else if (refusees === 0) toast(aPrevenir ? "Série annulée — inscrits prévenus" : "Série annulée");
  else if (annulees === 0) toast("⚠️ Annulation non enregistrée : aucune des " + refusees + " dates n'a pu être annulée. Réessaie.");
  else toast("⚠️ Série annulée en partie : " + annulees + " date(s) annulée(s), " + refusees + " refusée(s) — réessaie pour le reste.");
}

// Annulation « douce » : l'événement reste visible et barré pour les inscrits,
// qui reçoivent une notification. Supprimer purement l'événement les laissait
// venir sur place sans jamais savoir que c'était annulé.
async function toggleCancelEvent(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const cancel = !_eventIsCancelled(ev);
  // LOT-19 (IRL-C60) : la confirmation dit COMBIEN de personnes seront prévenues.
  const _nbPrevenus = (typeof _destinatairesActivite === "function") ? _destinatairesActivite(ev).length : 0;
  if (cancel && !(await confirmerAction({ titre: "Annuler cette activité ?", texte: (_nbPrevenus ? _nbPrevenus + " personne" + (_nbPrevenus > 1 ? "s seront prévenues" : " sera prévenue") : "Personne n'est encore inscrit") + ". Tu pourras la réactiver.", libelle: "Annuler l'activité", annuler: "Garder l'activité", danger: true }))) return;
  // Le serveur d'abord : « annulé » n'est ni affiché ni notifié sur un refus
  // (même famille que ROB-02 / IRL-06 ; l'annulation optimiste restait barrée
  // à l'écran après « Changement non synchronisé »).
  if (window._supaReal && typeof supaCancelEvent === "function") {
    const ok = await supaCancelEvent(id, cancel);
    if (!ok) { toast("⚠️ Changement non enregistré — réessaie", "warning"); try { if (typeof diagLog === "function") diagLog("annulation KO " + id); } catch (e) {} return; }
  }
  // ⚠️ L'OBJET CAPTURÉ AVANT LES DEUX ATTENTES N'EST PLUS FORCÉMENT CELUI DE L'ÉTAT
  // (2026-11-27). Une relecture du serveur (retour au premier plan, `online`)
  // REMPLACE la copie de `state.seed.events` : le statut était posé sur un objet
  // orphelin, et l'organisateur — sur un autre appareil que celui de la création —
  // lisait « Activité annulée » devant une fiche non barrée qui reproposait
  // « Annuler ». Le statut va donc sur TOUTES les copies, relues après l'attente.
  const copies = _copiesSortieOrganisation(id);
  (copies.length ? copies : [ev]).forEach(c => { c.status = cancel ? "cancelled" : "active"; });
  const actuelle = _findCanonicalEvent(id) || ev;
  if (!cancel) delete actuelle._annulationNonPrevenue;
  saveState();
  closeModal();
  renderIRL();
  if (!cancel) { toast("Activité réactivée"); return; }
  // Paiements (2026-12-21) : une activité annulée rembourse chaque place payée.
  // Sans paiement en ligne sur cette activité, l'appel ne fait rien.
  try { if (window.PassioPaiements) PassioPaiements.apresAnnulation(id); } catch (e) {}
  // Village à 100 (A3) : l'écran dit combien de personnes ont VRAIMENT été prévenues
  // (il disait « inscrits prévenus » à 60 sur 99).
  _direAnnulationPrevenue(id, await _prevenirInscrits(actuelle, "event_cancelled"));
}
// ⚠️ LE MOTIF D'ABORD (2026-11-27). Un refus de la base sans compte de destinataires
// (réseau, débit, 500) rendait `total` = la liste LOCALE — vide sur l'appareil de
// création, dont la copie ne connaît que l'organisateur : « Activité annulée »,
// sans réserve, alors que personne n'avait été prévenu. Un refus se dit toujours,
// et l'annulation étant rejouable côté base (une ligne par personne et par
// activité), l'organisateur garde un geste pour prévenir : ce message, et « Gérer ».
function _direAnnulationPrevenue(id, v) {
  const ev = _findCanonicalEvent(id);
  const rate = !!(v && v.motif && !v.personne);
  if (ev) {
    if (rate && !_PREVENIR_SANS_REPRISE[v.motif]) ev._annulationNonPrevenue = true; else delete ev._annulationNonPrevenue;
    saveState();
  }
  if (rate && _PREVENIR_SANS_REPRISE[v.motif]) { toast("Activité annulée"); toast(_pourquoiPrevenir(v.motif), "warning"); }
  else if (rate) toast("⚠️ Activité annulée, mais les inscrits n'ont pas pu être prévenus — touche ce message pour réessayer", "warning", function () { _reprevenirAnnulation(id); });
  else if (!v.total) toast("Activité annulée");
  else if (v.prevenues === v.total) toast("Activité annulée — " + _nbPersonnes(v.total) + (v.total > 1 ? " prévenues" : " prévenue"));
  else if (v.prevenues === 0) toast("⚠️ Activité annulée, mais les inscrits n'ont pas pu être prévenus", "warning");
  else toast("⚠️ Activité annulée, mais seulement " + v.prevenues + " personne" + (v.prevenues > 1 ? "s" : "") + " sur " + v.total + " prévenue" + (v.prevenues > 1 ? "s" : ""), "warning");
}
async function _reprevenirAnnulation(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev) || !_eventIsCancelled(ev)) return;
  _direAnnulationPrevenue(id, await _prevenirInscrits(ev, "event_cancelled"));
}
function _nbPersonnes(n) { return n + " personne" + (n > 1 ? "s" : ""); }

async function deleteEventConfirm(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // LOT-19 (IRL-C60) : le nombre de personnes touchées, et l'annulation
  // recommandée quand il y a des inscrits (elle se réactive, la suppression non).
  const _nbTouches = (typeof _destinatairesActivite === "function") ? _destinatairesActivite(ev).length : 0;
  if (!(await confirmerAction({ titre: "Supprimer « " + (ev.title || "cette activité") + " » ?", texte: "Elle disparaît pour tout le monde" + (_nbTouches ? ", et " + _nbTouches + " personne" + (_nbTouches > 1 ? "s seront prévenues" : " sera prévenue") + ". Pour garder une trace, préfère « Annuler l'activité »" : "") + ". Cette action est définitive.", libelle: "Supprimer définitivement", danger: true }))) return;
  // ⚠️ LE VERDICT DU SERVEUR EST LU, ET LES INSCRITS SONT PRÉVENUS (IRL-06,
  // 2026-09-14). « Événement supprimé » était affiché quel que soit le retour de
  // `supaDeleteEvent` (qui rendait déjà false sur refus ou zéro ligne) : un
  // refus laissait l'activité en base, retirée de cet écran seulement, et les
  // personnes inscrites n'apprenaient rien — elles se déplaçaient pour rien.
  // Refus → rien ne bouge, dit. Succès → chaque inscrit·e, « peut-être » et
  // liste d'attente reçoit une notification AVANT que les listes disparaissent.
  // (Pas de garde `fromSupabase` : l'activité de l'organisateur vit dans
  // `state.userEvents` sans ce drapeau — c'est le compte réel qui décide.)
  const serveur = window._supaReal && typeof supaDeleteEvent === "function"
    && (typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
  if (serveur) {
    // Paiements (2026-12-21) : les places payées sont remboursées AVANT la suppression —
    // après, plus personne ne pourrait les rembourser depuis l'app. Un remboursement
    // qui n'aboutit pas retient la suppression (l'écran dit pourquoi).
    try {
      if (window.PassioPaiements) {
        const remb = await PassioPaiements.apresAnnulation(id);
        if (remb && remb.bloque) return;
      }
    } catch (e) {}
    const supprime = await supaDeleteEvent(id);
    if (!supprime) {
      toast("⚠️ Suppression non enregistrée — réessaie", "warning");
      try { if (typeof diagLog === "function") diagLog("suppression événement KO " + id); } catch (e) {}
      return;
    }
    _prevenirSuppressionActivite(ev);
    _retirerCouvertureActiviteSupprimee(ev);
  }
  state.userEvents = (state.userEvents || []).filter(e => e.id !== id);
  state.seed.events = (state.seed.events || []).filter(e => e.id !== id);
  state.user.joinedEvents = (state.user.joinedEvents || []).filter(x => x !== id);
  // ⚠️ CE QUI RESTAIT DERRIÈRE UNE ACTIVITÉ SUPPRIMÉE (2026-11-27) : ma réponse
  // (« je viens » à une activité qui n'existe plus) et sa carte du fil
  // `post_ev_<id>`, que rien ne relie à l'activité en base (pas de clé étrangère) —
  // elle restait dans le fil de mes abonnés, pointant sur rien. La carte part par
  // le chemin d'une suppression de publication (pierre tombale, file serveur),
  // celui qu'emprunte déjà le passage en privé.
  _setMyRsvpLocal(id, null);
  try { retirerCarteActiviteDuFil(id); }
  catch (e) { try { if (typeof diagLog === "function") diagLog("suppression activité : carte du fil " + (e && e.message)); } catch (_) {} }
  // …et sa DISCUSSION (2026-11-28, sujet 227). La base la purge avec l'activité ;
  // le miroir local restait dans ma messagerie — au redémarrage aussi, la fusion
  // gardant les conversations locales absentes du serveur — pour une activité qui
  // n'existe plus. Pierre tombale : l'identifiant ne servira plus jamais.
  _retirerDiscussionActiviteSupprimee(ev);
  saveState();
  closeModal();
  closeEventDetail();
  window._irlMapSig = null; // la carte doit perdre son marqueur
  renderIRL();
  toast(serveur ? "Activité supprimée" : "Activité supprimée sur cet appareil");
}

// Une activité supprimée : c'est la BASE qui prévient ses inscrits, AVANT l'effacement
// (`events_prevenir_suppression`, 12/11 ; tous, au-delà de 60, depuis le 22/11). Le
// client écrivait ensuite ses propres lignes — APRÈS l'effacement, donc sans lien
// métier : chacune était refusée (42501), pur bruit. Rend le nombre de personnes
// concernées, sans rien écrire.
function _prevenirSuppressionActivite(ev) {
  if (!ev) return 0;
  return _destinatairesActivite(ev).length;
}

// La couverture d'une activité SUPPRIMÉE quitte le stockage (2026-11-28) — APRÈS la
// suppression confirmée par la base, jamais avant (une activité encore en base
// garderait une image morte). Seulement mes propres fichiers (`passio_media_delete` :
// owner = moi) et seulement si aucune AUTRE activité connue ne porte la même image :
// les dates d'une série partagent leur couverture. Au pire, un fichier orphelin.
function _retirerCouvertureActiviteSupprimee(ev) {
  try {
    const url = ev && typeof ev.coverUrl === "string" ? ev.coverUrl : "";
    if (!url || typeof _cheminsMediaPost !== "function" || typeof supa === "undefined" || !supa || !supa.storage) return;
    const partagee = (typeof allEvents === "function" ? allEvents() : [])
      .some(function (x) { return x && x.id !== ev.id && x.coverUrl === url; });
    if (partagee) return;
    const chemins = _cheminsMediaPost({ cover: url });
    if (!chemins.length) return;
    Promise.resolve(supa.storage.from("content").remove(chemins)).catch(function (e) {
      try { if (typeof diagLog === "function") diagLog("suppression activité : couverture " + (e && e.message)); } catch (_) {}
    });
  } catch (e) { try { if (typeof diagLog === "function") diagLog("suppression activité : couverture " + (e && e.message)); } catch (_) {} }
}

// Le miroir local de la discussion d'une activité SUPPRIMÉE (voir `deleteEventConfirm`).
function _retirerDiscussionActiviteSupprimee(ev) {
  if (!ev || !ev.id || typeof getConversations !== "function") return;
  try {
    const ids = [ev.convId, "evgrp_" + ev.id].filter(Boolean);
    ids.forEach(function (c) { if (typeof convTombAdd === "function") convTombAdd("conv", c); });
    if (!getConversations().some(c => c && ids.includes(c.id))) return;
    conversationsState = getConversations().filter(c => !(c && ids.includes(c.id)));
    if (typeof saveConversationsNow === "function") saveConversationsNow(); else saveConversations();
    if (ids.includes(window._openedConvId) && typeof closeConversation === "function") { try { closeConversation(); } catch (e) {} }
    try { if (typeof renderMessages === "function") renderMessages(); } catch (e) {}
  } catch (e) { try { if (typeof diagLog === "function") diagLog("suppression activité : discussion " + (e && e.message)); } catch (_) {} }
}

// Message groupé aux inscrits (annonce de dernière minute, changement de lieu…).
function _messageEventAttendees(id) {
  const ev = _findCanonicalEvent(id);
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // Le nombre annoncé est celui des personnes RÉELLEMENT prévenues
  // (`_destinatairesActivite`, la seule liste d'envoi) — pas la longueur de
  // `attendees`, qui comptait l'organisation et oubliait « peut-être » et file.
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Prévenir les inscrits</div>
    <div class="modal-subtitle">${_destinatairesActivite(_sortiePourParticipation(ev) || ev).length} personne(s) recevront une notification.</div>
    <label class="field"><span>Message</span>
      <textarea class="textarea" id="evBroadcast" maxlength="200" placeholder="Ex : on se retrouve finalement devant l'entrée nord !"></textarea>
    </label>
    <button class="btn primary block" onclick="_sendEventBroadcast('${escapeJsArg(id)}')">Envoyer</button>
  `);
}

// LOT-19 (audit UX/UI du 2026-11-10, IRL-C63) : « Message envoyé aux inscrits »
// partait avant toute écriture, sans lire un seul verdict — un refus (réseau,
// droits) laissait croire que tout le monde était prévenu. On attend chaque
// écriture et on dit ce qui est vrai : combien sur combien.
// ⚠️ LA FENÊTRE NE SE FERME QU'AU VERDICT (2026-11-27). Elle se fermait AVANT
// l'envoi : sur un refus, « Message non envoyé — réessaie » invitait à retaper un
// texte que la fenêtre rouverte n'avait plus. Et chaque appui tirait une clé
// neuve — or la base dérive de la clé l'identifiant des lignes : renvoyer un
// message dont l'échec n'était qu'apparent (écrit, réponse perdue) le notifiait
// une SECONDE fois à tous. Le geste garde donc sa clé tant que l'activité et le
// texte sont les mêmes ; un rejeu est absorbé par la base.
async function _sendEventBroadcast(id) {
  const ev = _findCanonicalEvent(id);
  const champ = document.getElementById("evBroadcast");
  const txt = ((champ && champ.value) || "").trim();
  if (!ev || !txt) { toast("Écris un message"); return; }
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  const cibles = _destinatairesActivite(_sortiePourParticipation(ev) || ev);
  if (!window._supaReal) {
    closeModal();
    toast(cibles.length ? "Message enregistré sur cet appareil" : "Personne à prévenir pour l'instant");
    return;
  }
  const bouton = champ.parentNode && champ.parentNode.parentNode ? champ.parentNode.parentNode.querySelector("button.btn.primary") : null;
  if (bouton && bouton.disabled) return;
  const texte = txt.slice(0, 200);
  let geste = window._evDiffusionGeste;
  if (!geste || geste.id !== id || geste.texte !== texte || geste.compte !== MY_UID) {
    geste = window._evDiffusionGeste = { id: id, texte: texte, compte: MY_UID, cle: _cleGeste() };
  }
  if (bouton) { bouton.disabled = true; bouton.setAttribute("aria-busy", "true"); }
  // Village à 100 (A3) : la base écrit le message à chacun (au-delà de 60) et rend le
  // compte. Le texte part BRUT : la base l'échappe et le borne à 200. Elle est appelée
  // même si la liste locale est vide (appareil pas encore synchronisé).
  let v;
  try { v = await _prevenirInscrits(ev, "event_update", texte, geste.cle); }
  finally { if (bouton && bouton.isConnected) { bouton.disabled = false; bouton.removeAttribute("aria-busy"); } }
  const ok = v.prevenues, total = v.total;
  // Rien n'est parti (refus, ou zéro sur N) : la fenêtre reste, avec son texte.
  const rate = !!v.motif || (total > 0 && ok === 0);
  if (!rate) {
    if (window._evDiffusionGeste === geste) window._evDiffusionGeste = null;
    // La fenêtre de CE message seulement : la personne a pu passer à autre chose.
    if (champ.isConnected && document.getElementById("evBroadcast") === champ) closeModal();
  }
  if (v.motif) toast(_pourquoiPrevenir(v.motif, "⚠️ Message non envoyé — réessaie"), "warning");
  else if (!total) toast("Personne à prévenir pour l'instant");
  else if (ok === total) toast("Message envoyé à " + total + " personne" + (total > 1 ? "s" : ""));
  else if (ok === 0) toast("⚠️ Message non envoyé — réessaie", "warning");
  // Pas de « réessaie » ici : un second envoi repartirait vers TOUS, déjà prévenus compris.
  else toast("⚠️ Message envoyé à " + ok + " personne" + (ok > 1 ? "s" : "") + " sur " + total + " — les autres ne l'ont pas reçu", "warning");
}

// Signalement d'un événement (parité avec posts / profils).
// ⚠️ CETTE PORTE EST OUVERTE AUX VISITEURS : `openEventDetails` est un chemin
// invité assumé et le bouton « Signaler cette activité » s'affiche dès que la
// rencontre n'est pas la sienne. Sans compte, `MY_UID` est un `u_<aléatoire>`
// fabriqué, la RLS refuse l'insert — et la personne lisait « Signalement envoyé
// — merci ». D'où la porte d'authentification, l'`await` et la lecture du
// verdict (2026-09-10, même famille que les trois autres portes).
async function reportEvent(id) {
  if (!id) return;
  try {
    if (typeof requireAuthentication === "function" && !requireAuthentication("signaler")) return;
  } catch (e) {}
  // ⚠️ UN ÉCHEC ICI NE DOIT PAS ENCHAÎNER : `motif = ""` n'est pas `null`, donc
  // la garde ci-dessous laissait passer, et le signalement partait sans motif ni
  // fenêtre. On abandonne, et on le dit au journal.
  var motif = null;
  try {
    if (typeof _demanderMotifSignalement === "function") motif = await _demanderMotifSignalement("cette activité");
    else motif = "";
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("signalement_motif_indisponible " + ((e && e.message) || "?")); } catch (e2) {}
    motif = null;
  }
  if (motif === null) return;
  var ok = false;
  try { if (typeof supaReport === "function") ok = await supaReport("event", id, motif); } catch (e) { ok = false; }
  if (typeof messageSignalement === "function") messageSignalement(ok); else toast(ok ? "Signalement envoyé" : "Signalement non envoyé — réessaie", ok ? "success" : "warning");
  if (ok && typeof _accuserReceptionSignalement === "function") _accuserReceptionSignalement();
}

const sortiesStudioEnCreation = new Set();

// ══════════════════════════════════════════════════════════════════════════
// UN SEUL ENVOI DU FORMULAIRE À LA FOIS — DANS LE MOTEUR (2026-11-27)
// ──────────────────────────────────────────────────────────────────────────
// La garde contre le double appui ne vivait que dans l'habillage UI-6A0 : lot
// coupé depuis le pilotage, deux appuis pendant le géocodage publiaient DEUX
// activités. Et là où elle vivait, elle tenait jusqu'à la fin de TOUTE la
// publication (couverture, écriture, dates d'une série) alors que la fenêtre est
// fermée depuis longtemps : un second formulaire ouvert entre-temps voyait ses
// appuis avalés sans un mot. Le verrou couvre donc la phase FORMULAIRE seule —
// de l'appui à la fermeture de la fenêtre, attentes comprises (admission,
// référentiel des passions, géocodage) — et se relâche dès qu'elle est fermée :
// la publication qui suit porte ses propres identifiants et ne bloque personne.
// Un jeton par appel : la fin d'une publication ne relâche jamais le verrou d'un
// AUTRE formulaire.
let _evEnvoiFormulaire = null;
// ── ERREURS DU FORMULAIRE, SOUS LE CHAMP (2026-11-27, ergonomie b) ──────────
// L'erreur ne vivait que dans un toast de 3 s, en haut de l'écran, loin du champ
// (souvent hors de vue sur un téléphone, et jamais annoncée sur le champ). Elle
// s'écrit maintenant DANS le bloc du champ (`.champ-erreur`, LOT-6), le champ
// porte `aria-invalid` et `aria-describedby`, et le focus va au premier champ
// fautif dans l'ordre de la page. Le toast reste, pour le même message.
// Le message vit dans le `<label class="field">` du champ (le module UI-6A0
// déplace ces blocs : le message suit) ; `aria-hidden` le garde hors du NOM du
// champ, `aria-describedby` en fait sa DESCRIPTION.
function _evBlocChamp(champ) {
  return champ ? (champ.closest(".field") || champ.parentElement) : null;
}
function _evEffacerErreurs() {
  document.querySelectorAll("#modalBackdrop [data-ev-erreur]").forEach(function (m) {
    const champ = document.getElementById(m.getAttribute("data-ev-erreur"));
    if (champ) {
      champ.removeAttribute("aria-invalid");
      const d = (champ.getAttribute("aria-describedby") || "").split(/\s+/).filter(function (x) { return x && x !== m.id; }).join(" ");
      if (d) champ.setAttribute("aria-describedby", d); else champ.removeAttribute("aria-describedby");
    }
    m.remove();
  });
}
function _evMarquerErreurs(liste) {
  _evEffacerErreurs();
  const posees = [];
  liste.forEach(function (e) {
    const champ = document.getElementById(e.champ);
    const bloc = _evBlocChamp(champ);
    if (!champ || !bloc) return;
    const m = document.createElement("span");
    m.className = "champ-erreur ev-champ-erreur";
    m.id = e.champ + "Erreur";
    m.setAttribute("data-ev-erreur", e.champ);
    m.setAttribute("aria-hidden", "true");
    m.textContent = e.message;
    bloc.appendChild(m);
    champ.setAttribute("aria-invalid", "true");
    const d = (champ.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
    if (d.indexOf(m.id) < 0) d.push(m.id);
    champ.setAttribute("aria-describedby", d.join(" "));
    // Corriger le champ efface son message.
    const effacer = function () {
      champ.removeEventListener("input", effacer); champ.removeEventListener("change", effacer);
      champ.removeAttribute("aria-invalid");
      const r = (champ.getAttribute("aria-describedby") || "").split(/\s+/).filter(function (x) { return x && x !== m.id; }).join(" ");
      if (r) champ.setAttribute("aria-describedby", r); else champ.removeAttribute("aria-describedby");
      m.remove();
    };
    champ.addEventListener("input", effacer);
    champ.addEventListener("change", effacer);
    posees.push({ champ: champ, message: e.message });
  });
  if (!posees.length) { if (liste[0]) toast(liste[0].message, "error"); return; }
  // Le PREMIER dans l'ordre de la page, quel que soit l'ordre des contrôles.
  posees.sort(function (a, b) { return a.champ.compareDocumentPosition(b.champ) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
  const premier = posees[0];
  // Un champ replié dans « Plus d'options » s'ouvre avant de recevoir le focus.
  const plie = premier.champ.closest("details:not([open])");
  if (plie) plie.open = true;
  try { premier.champ.focus({ preventScroll: true }); } catch (e) {}
  try { premier.champ.scrollIntoView({ block: "center" }); } catch (e) {}
  toast(premier.message, "error");
}

async function submitEvent(editId) {
  if (_evEnvoiFormulaire) return;
  const jeton = _evEnvoiFormulaire = {};
  const relacher = function () { if (_evEnvoiFormulaire === jeton) _evEnvoiFormulaire = null; };
  try { return await _submitEventCorps(editId, relacher); }
  finally { relacher(); }
}

// La passion choisie est connue du référentiel d'affichage, mais la liste blanche
// de publication (`chargerReferentielPassions`, asynchrone, lancée sans attente à
// l'ouverture du formulaire) n'a pas encore répondu : on l'ATTEND, bornée, au lieu
// de refuser avec « n'existe que chez toi » une passion du catalogue (2026-11-27).
// `chargerReferentielPassions` rend la main aussitôt quand une lecture est déjà en
// vol : on relit donc l'état jusqu'à ce qu'elle soit posée.
async function _evAttendrePassionCanonique(passion) {
  if (estPassionCanonique(passion)) return true;
  if (!window._supaReal || typeof chargerReferentielPassions !== "function" || !_irlPassionPlateConnue(passion)) return false;
  const fin = Date.now() + 6000;
  const pause = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  while (Date.now() < fin) {
    try { await Promise.race([chargerReferentielPassions(), pause(400)]); } catch (e) {}
    if (estPassionCanonique(passion)) return true;
    let etat = null;
    try { etat = (typeof window._referentielEtat === "function") ? window._referentielEtat() : null; } catch (e) {}
    if (etat && etat.complet && !etat.enVol) return false;   // la liste est là, et la passion n'y est pas
    await pause(250);
  }
  return estPassionCanonique(passion);
}

// ── CE QUE L'ÉCRAN DIT D'UN REFUS (2026-11-27) ──────────────────────────────
// Un message par cause (`window._evDernierRefus`, posé par app-08). « Réessaie
// quand tu auras du réseau » ne reste que pour une panne de réseau.
// Un refus DÉFINITIF (la même activité serait refusée à l'identique) ne laisse rien
// derrière lui : l'activité créée est retirée de l'appareil, la modification est
// défaite. Les autres (réseau, session, plafond, panne) gardent l'activité ici,
// marquée `_nonPubliee`, avec un geste pour la renvoyer (`republierActivite`).
const _EV_REFUS_DEFINITIFS = { passion: 1, droit: 1, identifiant: 1, contenu: 1, coorganisation: 1, introuvable: 1, compte: 1 };
function _evMotifRefus(evId) {
  const r = window._evDernierRefus;
  return (r && r.id === evId && r.motif) || "inconnu";
}
function _evMessageRefus(motif, edition) {
  switch (motif) {
    case "reseau": return edition ? "Enregistré ici, mais pas encore envoyé — réessaie quand tu auras du réseau"
      : "Enregistré ici, mais pas encore envoyé — publie-la depuis « Gérer » quand tu auras du réseau";
    case "session": return edition ? "Session expirée : reconnecte-toi, puis enregistre de nouveau"
      : "Session expirée : l'activité est gardée ici. Reconnecte-toi, puis publie-la depuis « Gérer »";
    case "plafond": return edition ? "Trop d'envois d'un coup : modification non enregistrée — réessaie dans une minute"
      : "Trop d'envois d'un coup : l'activité est gardée ici. Publie-la depuis « Gérer » dans une minute";
    case "passion": return edition ? "Modification refusée : cette passion n'est pas au catalogue des activités"
      : "Activité non publiée : cette passion n'est pas au catalogue des activités. Choisis-en une autre";
    case "coorganisation": return "Modification refusée : la coorganisation est suspendue";
    case "droit": return edition ? "Modification refusée : tu n'as pas, ou plus, le droit de modifier cette activité"
      : "Activité non publiée : ton compte n'est pas autorisé à en créer pour l'instant";
    case "introuvable": return "Modification non enregistrée : cette activité n'existe plus, ou tu n'en es plus l'organisateur";
    case "identifiant": return "Activité non publiée (identifiant déjà utilisé) — crée-la de nouveau";
    case "contenu": return edition ? "Modification refusée : une des informations n'est pas acceptée (texte trop long ?)"
      : "Activité non publiée : une des informations n'est pas acceptée (texte trop long ?)";
    case "compte": return "Activité non publiée : tu as changé de compte entre-temps";
    default: return edition ? "Modification non enregistrée : le serveur n'a pas répondu comme prévu — réessaie"
      : "Activité non publiée pour l'instant : elle est gardée ici — publie-la depuis « Gérer »";
  }
}
function _evRetirerLocale(evId) {
  state.userEvents = (state.userEvents || []).filter(function (e) { return e.id !== evId; });
  _setMyRsvpLocal(evId, null);
}
const _evRepublications = new Set();
// Le geste de renvoi d'une activité restée sur l'appareil (« Gérer » → « Publier
// maintenant », ou le message d'échec lui-même). Sans lui, « réessaie » n'avait
// aucun geste qui aboutisse : `supaPublishEvent` n'était appelée qu'à la création,
// et rouvrir l'activité passait par un UPDATE, qui ne crée rien.
async function republierActivite(id) {
  const ev = (state.userEvents || []).find(function (e) { return e.id === id; });
  if (!ev || !ev._nonPubliee || _evRepublications.has(id)) return;
  if (!_canManageEvent(ev)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  if (!window._supaReal || typeof supaPublishEvent !== "function") { toast("Toujours pas de connexion au serveur — réessaie plus tard", "warning"); return; }
  const compte = MY_UID;
  _evRepublications.add(id);
  if (document.querySelector("#modalBackdrop.active [data-republier]")) closeModal();
  toast("Publication en cours…");
  let ok = false, photoPerdue = false;
  try {
    if (typeof ev.coverUrl === "string" && ev.coverUrl.indexOf("data:") === 0 && typeof supaUploadMedia === "function") {
      let up = null;
      try { up = await supaUploadMedia(ev.id, "events", ev.coverUrl, "photo", { legere: true, cache: "3600" }); } catch (e) {}
      if (up && up.indexOf("http") === 0) ev.coverUrl = up; else photoPerdue = true;
    }
    window._evDernierRefus = null;
    ok = await supaPublishEvent(ev, compte);
  } finally { _evRepublications.delete(id); }
  if (MY_UID !== compte) return;
  if (!ok) {
    const motif = _evMotifRefus(id);
    if (_EV_REFUS_DEFINITIFS[motif]) { _evRetirerLocale(id); saveState(); renderIRL(); }
    toast(_evMessageRefus(motif, false), "warning");
    return;
  }
  delete ev._nonPubliee;
  saveState();
  if (typeof supaJoinEvent === "function") supaJoinEvent(id);
  renderIRL();
  try { if (typeof _refreshEventDetailIfOpen === "function") _refreshEventDetailIfOpen(id); } catch (e) {}
  if (photoPerdue) toast("Activité publiée sans sa photo : l'envoi a échoué — ajoute-la depuis « Modifier »", "warning");
  else toast("Activité publiée !", "success");
  // UNE carte par série, même quand ses dates partent une à une par ce geste.
  const serieAuFil = !!ev.seriesId && (state.userEvents || []).some(function (o) { return o.seriesId === ev.seriesId && _activiteDejaAuFil(o.id); });
  if (!serieAuFil) publierActiviteAuFil(ev);
  if (typeof _joinEventConversation === "function") {
    _joinEventConversation(ev).then(null, function (e) { try { diagLog("discussion d'activité : " + (e && e.message)); } catch (_) {} });
  }
}

async function _submitEventCorps(editId, relacher) {
  const formulaire = document.getElementById("evTitle");
  const sourceStudio = !editId && formulaire?.dataset.publicationStudio;
  const auteurStudio = sourceStudio && formulaire.dataset.auteurStudio;
  const formulaireStudioActif = () => MY_UID === auteurStudio && formulaire === document.querySelector("#modalBackdrop.active #evTitle");
  if (sourceStudio && !formulaireStudioActif()) return;
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("activite")) return;
  // Admission 18+ : organiser une rencontre exige la majorité déclarée. On le
  // demande AVANT d'écrire, pour ne pas laisser le refus RLS se manifester par
  // une écriture à zéro ligne — l'échec silencieux que CLAUDE.md interdit.
  if (!(await requireAdmission("activite", function () { return submitEvent(editId); }))) return;
  if (sourceStudio && !formulaireStudioActif()) return;
  // Invitation DIRECTE tenue dès maintenant : les attentes qui suivent (passion,
  // géocodage) laissent le temps de fermer la fenêtre, et le bouton avait promis
  // « Publier et inviter N personnes » — les invités ne se perdent pas en route.
  const inviteDirecteTenue = editId ? null : (function () {
    const c = window._evInviteCtx, b = document.getElementById("evInviteBandeau");
    return c && c.direct && (c.extras || []).length && b && b.getAttribute("data-jeton") === c.jeton ? c : null;
  })();
  const contactsApres = editId ? false : (function () {
    const c = window._evInviteCtx, b = document.getElementById("evInviteBandeau");
    return !!(c && c.direct && c.contacts && b && b.getAttribute("data-jeton") === c.jeton);
  })();
  const contactsChoisis = contactsApres ? ((window._evInviteCtx.contactsChoisis || []).slice()) : [];
  const g = (id) => document.getElementById(id);
  const title = (g("evTitle")?.value || "").trim();
  const passion = g("evPassion")?.value || "";
  // En visio (js/visio-rencontre.js) : la ville dit le format, l'adresse porte le
  // lien — la seule colonne de lieu réservée aux participants validés.
  const enVisio = !!(window.PassioVisio && g("evFormatVisio") && PassioVisio.choixFormulaire() === "visio");
  const city = enVisio ? PassioVisio.VILLE : (g("evCity")?.value || "").trim();
  const date = g("evDate")?.value || "";
  const time = g("evTime")?.value;
  const desc = (g("evDesc")?.value || "").trim();
  const lienVisioBrut = enVisio ? (g("evVisioLien")?.value || "").trim() : "";
  const venue = enVisio ? "" : (g("evVenue")?.value || "").trim();
  const address = enVisio ? PassioVisio.lienSur(lienVisioBrut) : (g("evAddress")?.value || "").trim();
  const postalCode = enVisio ? "" : (g("evPostal")?.value || "").trim();
  // ⚠️ UNE SAISIE ILLISIBLE N'EST PAS « GRATUIT » (2026-11-27). Un champ `number`
  // rend `""` pour « 1e » ou « douze » : le prix partait à 0 sans un mot, et
  // `parseInt("1e3")` lisait UNE place là où le champ en annonçait mille.
  // `validity.badInput` dit qu'il y a une saisie que le navigateur n'a pas su lire.
  // 2026-11-27 (ergonomie b) : chaque erreur s'écrit SOUS son champ (et plus
  // seulement dans un toast de 3 s) ; toutes celles qu'on peut voir d'un coup
  // sont posées ensemble, et le focus va au premier champ fautif.
  _evEffacerErreurs();
  const erreurs = [];
  const erreur = (champ, message) => { if (!erreurs.some((e) => e.champ === champ)) erreurs.push({ champ, message }); };
  if (contientInterdit(title)) erreur("evTitle", MESSAGE_CONTENU_INTERDIT);
  if (contientInterdit(desc)) erreur("evDesc", MESSAGE_CONTENU_INTERDIT);
  if (!enVisio && g("evPrice")?.validity?.badInput) erreur("evPrice", "Prix illisible : écris un nombre (ou laisse vide pour gratuit)");
  if (g("evMax")?.validity?.badInput) erreur("evMax", "Nombre de places illisible : écris un nombre entier (ou laisse vide)");
  const prixBrut = enVisio ? "" : String(g("evPrice")?.value || "").trim().replace(",", ".");
  const price = prixBrut === "" ? 0 : Number(prixBrut);
  // ⚠️ IRL-11, second volet (contre-revue Astra, 2026-09-15) : `parseInt("0") || null`
  // faisait d'une capacité SAISIE à 0 une capacité ILLIMITÉE — l'inverse de ce
  // que la personne a écrit, et l'inverse de la borne annoncée (« au moins 1 »).
  // Vide = illimité ; 0 = refusé comme tout nombre sous 1.
  const maxBrut = String(g("evMax")?.value || "").trim();
  const maxAttendees = maxBrut === "" ? null : Number(maxBrut);
  // ⚠️ BORNES REVALIDÉES ICI, pas seulement dans le `min` du champ (IRL-11,
  // 2026-09-14) : un prix négatif s'affichait « Gratuit », une capacité
  // négative rendait l'activité « complète » dès sa création.
  if (!(price >= 0) || price > 99999) erreur("evPrice", "Le prix doit être un montant positif (ou 0)");
  if (maxAttendees !== null && !Number.isInteger(maxAttendees)) erreur("evMax", "Le nombre de places doit être un nombre entier");
  if (maxAttendees !== null && (!(maxAttendees >= 1) || maxAttendees > 9999)) erreur("evMax", "Le nombre de places doit être au moins 1");
  const contact = (g("evContact")?.value || "").trim();
  const externalLink = (g("evLink")?.value || "").trim();
  const eventType = g("evType")?.value || "Autre";
  const coverUrl = (g("evCoverData")?.value || "").trim() || null;

  const durationH = parseFloat(g("evDuration")?.value || "2") || 2;

  if (title.length < 3) erreur("evTitle", "Titre trop court (3 caractères min)");
  if (!city) erreur("evCity", "Indique une ville");
  if (!enVisio && window.PassioVisio && PassioVisio.est({ city: city })) erreur("evCity", "Pour une visio, choisis « En visio » plus haut");
  // Lien illisible au chargement (`_adresseInconnue`) : vide, il n'écrase rien en base.
  const _lienGarde = enVisio && !lienVisioBrut && editId && (function () { const ex = _findCanonicalEvent(editId); return !!(ex && ex._adresseInconnue && _evEnVisio(ex)); })();
  if (enVisio && !address && !_lienGarde) erreur("evVisioLien", lienVisioBrut ? "Ce lien n'est pas valable : il doit commencer par https://" : "Colle le lien de ta visio");
  if (!date) erreur("evDate", "Choisis une date");
  if (!time) erreur("evTime", "Choisis une heure de départ");
  if (!passion) erreur("evPassion", "Sélectionne une passion");
  if (erreurs.length) { _evMarquerErreurs(erreurs); return; }
  // Politique OBLIGATOIRE (ADR-010). Le `<select>` ne propose plus que des
  // passions publiables, donc ce garde ne se déclenche que sur un état bâti
  // autrement (brouillon ancien, édition d'un événement d'avant le correctif).
  if (!(await _evAttendrePassionCanonique(passion))) {
    _evMarquerErreurs([{ champ: "evPassion", message: _irlPassionPlateConnue(passion)
      ? "Cette passion n'a pas encore pu être vérifiée — réessaie dans un instant."
      : "Cette passion n'existe que chez toi : choisis-en une du catalogue pour créer une activité." }]);
    return;
  }
  if (sourceStudio && !formulaireStudioActif()) return;

  const ts = new Date(date + "T" + time).getTime();
  if (isNaN(ts)) { _evMarquerErreurs([{ champ: "evDate", message: "Date invalide" }]); return; }
  // Créer un événement DANS LE PASSÉ n'avait aucun garde-fou : il partait en base
  // puis était filtré à l'affichage → l'organisateur ne le retrouvait jamais.
  // À l'ÉDITION aussi (IRL-11) : on ne peut pas DÉPLACER une activité dans le
  // passé ; on peut encore retoucher une activité déjà passée sans changer sa
  // date (correction d'un titre après coup).
  if (ts < Date.now() - 3600000) {
    const _dejaCetteDate = !!editId && (function () { const ex = _findCanonicalEvent(editId); if (!ex) return false; const jour = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10); return jour(Number(ex.date)) === jour(ts); })();
    if (!_dejaCetteDate) { _evMarquerErreurs([{ champ: "evDate", message: "Cette date est déjà passée" }]); return; }
  }

  const recurrence = editId ? null : (g("evRecurrence")?.value || "none");
  const occurrences = parseInt(g("evOccurrences")?.value || "6") || 6;

  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const existing = editId ? _findCanonicalEvent(editId) : null;
  if (editId && !existing) { toast("Activité introuvable"); return; }
  // Avant toute mutation : la copie locale d'une activité d'autrui prenait le
  // nouveau titre AVANT que la base ne refuse (2026-11-27).
  if (existing && !_canManageEvent(existing)) { toast("Seul l'organisateur peut gérer cette activité"); return; }
  // L'activité telle qu'elle était : ce à quoi on revient si la base refuse
  // DÉFINITIVEMENT la modification, et la couverture à garder si la nouvelle ne part pas.
  const instantane = existing ? Object.assign({}, existing) : null;
  const couvertureAvant = (existing && typeof existing.coverUrl === "string" && /^https:\/\//i.test(existing.coverUrl)) ? existing.coverUrl : null;
  // Restée sur l'appareil (publication jamais aboutie) : « Enregistrer » la CRÉE en base.
  const jamaisPubliee = !!(existing && existing._nonPubliee);

  let avisModification = null;
  if (existing) {
    const changements = [];
    if (new Date(existing.date).toDateString() !== new Date(ts).toDateString()) changements.push("la date");
    if (_eventTimeLabel(existing) !== time) changements.push("l’horaire");
    if ([["venue", venue], ["address", address], ["postalCode", postalCode], ["city", city]]
        .some(([champ, valeur]) => String(existing[champ] || "").trim() !== valeur)) changements.push(enVisio && _evEnVisio(existing) ? "le lien de la visio" : "le lieu de rendez-vous");
    if (changements.length) avisModification = "a modifié " + changements.join(", ").replace(/, ([^,]+)$/, " et $1") + " de ta sortie.";
  }

  const p = passionById(passion) || { emoji: "✨" };
  const visibiliteAvant = (existing && existing.visibilite) || "publique";
  const ev = Object.assign(existing || {}, {
    id: editId || uid(), title, passion,
    emoji: p.emoji, date: ts, time, city,
    venue, address, postalCode, desc,
    price, maxAttendees, contact, externalLink, eventType,
    coverUrl,
    durationH,
    endAt: ts + Math.round(durationH * 3600000),
    status: (existing && existing.status) || "active",
    recurrence: editId ? (existing.recurrence || "none") : (recurrence || "none"),
    seriesId: editId ? (existing.seriesId || null) : (recurrence && recurrence !== "none" ? "s_" + uid() : null),
    // ⚠️ COORGANISATION SUSPENDUE (16/11) : la base refuse (42501
    // `coorganisation_suspendue`) toute liste non vide. Reconduire la copie locale
    // d'avant la suspension rendait l'activité NON MODIFIABLE, pour toujours, sous
    // un message de réseau (2026-11-27). À rétablir avec les invitations à coorganiser.
    coOrganizers: [],
    // Choisie à la création, modifiable à l'édition depuis le 2026-11-27 ; sans le choix à l'écran
    // (ancien formulaire), l'édition garde celle de l'activité.
    visibilite: (editId && !document.querySelector('input[name="evVisibilite"]'))
      ? ((existing && existing.visibilite) || "publique") : _lireVisibilite(),
    convId: (existing && existing.convId) || null,
    organizerId: (existing && existing.organizerId) || meId,
    attendees: (existing && existing.attendees) || [meId],
    maybes: (existing && existing.maybes) || [],
    waitlist: (existing && existing.waitlist) || [],
    checkedIn: (existing && existing.checkedIn) || [],
    lat: (existing && _evPointValide(existing.lat, existing.lng)) ? existing.lat : null,
    lng: (existing && _evPointValide(existing.lat, existing.lng)) ? existing.lng : null,
  });

  // Coordonnées : ① choisies via l'autocomplétion d'adresse (les plus précises),
  // ② dictionnaire de villes, ③ géocodage Nominatim de l'adresse complète.
  const picked = window._evPickedCoords;
  const pointDuLieu = !!(picked && _evPointValide(picked.lat, picked.lng) && (picked.lieu == null || picked.lieu === _evSignatureLieu(city, postalCode, address)));
  if (enVisio) { ev.lat = null; ev.lng = null; }
  else if (pointDuLieu) { ev.lat = picked.lat; ev.lng = picked.lng; }
  else {
    // Le lieu a été retapé : l'ancien point n'est plus le sien. Mieux vaut une
    // activité sans point (la carte retombe sur la ville) qu'un point ailleurs.
    if (picked && _evPointValide(picked.lat, picked.lng)) { ev.lat = null; ev.lng = null; }
    const known = cityToLatLng(city);
    if (known) { ev.lat = known[0]; ev.lng = known[1]; }
    else {
      // Ne PAS forcer « France » : un événement à Lisbonne ou Berlin n'était
      // jamais géolocalisé (donc absent de la carte) à cause de ce suffixe.
      const geo = await _geocodeAddress([venue, address, postalCode, city].filter(Boolean).join(", "));
      if (geo) { ev.lat = geo.lat; ev.lng = geo.lng; }
    }
  }
  // La première validation ferme la modale avant toute nouvelle attente.
  // Un double appui ou une fermeture pendant le géocodage s'arrête ici.
  if (sourceStudio && !formulaireStudioActif()) return;
  if (sourceStudio && !window._supaReal && messageDisponiblePourSortie(sourceStudio)?.sortieDifferee === "aProposer") {
    toast("Reconnecte-toi pour publier la sortie et la relier à ton message.", "warning");
    return;
  }
  window._evPickedCoords = null;

  // Origine « pont Fil → IRL » : lue AVANT closeModal (le marqueur vit sur le
  // modal) et consommée, pour qu'une création ultérieure n'en hérite pas.
  const fromFeed = feedIrlBridgeConsumeOrigin();
  // Invitation d'une conversation : lue elle aussi AVANT closeModal (le bandeau
  // vit dans le formulaire), et jamais à l'édition.
  const inviteConv = editId ? null : (lireInvitationFormulaire() || inviteDirecteTenue);
  // Le choix « Publier aussi dans le fil » (2026-11-23) : lu au même moment.
  const auFil = editId ? false : _lireChoixAuFil();
  const ecranStudio = sourceStudio && document.querySelector(".screen.active");

  closeModal();
  relacher();
  // Sans client Supabase (SDK non chargé), rien ne sera « publié » (2026-11-27).
  toast(editId || !window._supaReal ? "Enregistrement…" : "Publication en cours…");

  let photoNonEnvoyee = false;
  // Photo de couverture : upload sur Storage AVANT l'insert. Avant, le data URL
  // base64 partait tel quel dans events.cover_url → des centaines de Ko de base64
  // en base, rechargés à chaque supaLoadEvents pour TOUS les comptes.
  if (coverUrl && coverUrl.indexOf("data:") === 0 && typeof supaUploadMedia === "function" && window._supaReal) {
    try {
      // Légère et cache d'une heure (2026-11-09) : une activité modifiée RÉÉCRIT
      // sa couverture au même chemin (`upsert`, clé = identifiant de l'activité).
      const up = await supaUploadMedia(ev.id, "events", coverUrl, "photo", { legere: true, cache: "3600" });
      ev.coverUrl = (up && up.indexOf("http") === 0) ? up : null;
    } catch (e) { ev.coverUrl = null; }
    // ⚠️ UN ENVOI DE PHOTO RATÉ N'EFFACE PLUS L'ANCIENNE (2026-11-27). `ev` EST
    // l'activité existante, déjà réécrite plus haut : l'échec posait `null`, que
    // l'UPDATE envoyait — la couverture disparaissait en base et chez tout le
    // monde, sous « Activité mise à jour ». L'ancienne est gardée, et c'est dit.
    if (!ev.coverUrl) { photoNonEnvoyee = true; ev.coverUrl = couvertureAvant; }
  }

  // Occurrences suivantes d'un événement récurrent : de VRAIS événements qui
  // partagent le seriesId (chacun a ses inscrits et sa discussion).
  if (sourceStudio && MY_UID !== auteurStudio) return;
  if (sourceStudio && !messageDisponiblePourSortie(sourceStudio)) {
    toast("La proposition de sortie a changé. Rouvre le menu de ton message.");
    return;
  }
  const extraOccurrences = [];
  if (!editId && recurrence && recurrence !== "none") {
    _recurrenceDates(ts, recurrence, occurrences).forEach(t => {
      extraOccurrences.push(Object.assign({}, ev, {
        id: uid(), date: t, endAt: t + Math.round(durationH * 3600000),
        attendees: [meId], maybes: [], waitlist: [], checkedIn: [], convId: null,
      }));
    });
  }

  if (!editId) {
    state.userEvents = state.userEvents || [];
    state.userEvents.unshift(ev);
    extraOccurrences.forEach(o => state.userEvents.unshift(o));
    state.user.joinedEvents = state.user.joinedEvents || [];
    [ev].concat(extraOccurrences).forEach(o => {
      if (!auFil) marquerActiviteHorsFil(o.id);
      if (!state.user.joinedEvents.includes(o.id)) state.user.joinedEvents.push(o.id);
      _setMyRsvpLocal(o.id, "going");
    });
  }
  saveState();
  renderIRL();

  // Sync Supabase — on ne ment plus sur le résultat (même leçon que les bobines
  // fantômes du 2026-07-19 : « publié ! » alors que rien n'était en base).
  let ok = true;
  let motifRefus = null;
  let datesPubliees = 0, datesRefusees = 0, datesGardees = 0;
  let lienStudio = null;
  const backend = !!window._supaReal;
  if (backend) {
    const postStudio = sourceStudio && (state.userPosts || []).find(p => p.id === sourceStudio && p.authorId === meId);
    if (postStudio) {
      // Si l'app ferme entre les deux écritures, le menu du message peut reprendre le lien.
      postStudio.sortieARelier = ev.id;
      saveStateNow();
      sortiesStudioEnCreation.add(ev.id);
    }
    try {
      window._evDernierRefus = null;
      ok = (editId && !jamaisPubliee) ? await supaUpdateEvent(ev) : await supaPublishEvent(ev, auteurStudio);
    } finally {
      if (postStudio) sortiesStudioEnCreation.delete(ev.id);
    }
    // ⚠️ UN REFUS NE LAISSE PLUS UNE ACTIVITÉ FANTÔME (2026-11-27). L'activité était
    // posée dans `state.userEvents` AVANT l'écriture, et y restait quel que soit le
    // verdict : l'organisateur la voyait dans sa liste, personne d'autre, et aucun
    // geste ne la renvoyait. (Le Studio garde son propre chemin de reprise.)
    if (!ok) motifRefus = _evMotifRefus(ev.id);
    if (ok && jamaisPubliee) delete ev._nonPubliee;
    if (!ok && !sourceStudio) {
      const definitif = !!_EV_REFUS_DEFINITIFS[motifRefus];
      if (definitif && editId && !jamaisPubliee) {
        // La modification refusée est DÉFAITE : l'écran ne montre pas un titre ou
        // une heure que la base — donc tous les inscrits — n'a pas.
        Object.keys(ev).forEach(function (k) { if (!(k in instantane)) delete ev[k]; });
        Object.assign(ev, instantane);
      } else if (definitif) {
        [ev].concat(extraOccurrences).forEach(function (o) { _evRetirerLocale(o.id); });
      } else if (!editId) {
        [ev].concat(extraOccurrences).forEach(function (o) { o._nonPubliee = true; });
      }
      saveState();
    }
    if (sourceStudio) {
      if (meId !== MY_UID) return;
      // Un timeout peut suivre un INSERT réussi. Le menu vérifiera la même sortie.
      if (ok) {
        const message = state.userPosts.find(p => p.id === sourceStudio && p.authorId === meId);
        if (message?.sortieDifferee === "aProposer") {
          message.sortieDifferee = "publiee";
          saveStateNow();
        }
        lienStudio = await relierSortieStudio(sourceStudio, ev.id);
      }
      if (meId !== MY_UID) return;
    }
    // L'organisateur DOIT être une vraie ligne event_attendees, sinon son propre
    // événement affichait « 0 inscrit » chez tous les autres comptes.
    if (ok && (!editId || jamaisPubliee) && typeof supaJoinEvent === "function") supaJoinEvent(ev.id);
    // Village à 100 (A3) : la base prévient chaque inscrit ; une notification qui n'a
    // pas pu partir est dite APRÈS la confirmation (le compte rendu, pas un espoir).
    // Devenue PRIVÉE : sa carte du fil part (la base la masque déjà aux non-admis,
    // c'est ici l'auteur qui la retire), et le rattrapage ne la republiera pas.
    if (ok && editId && visibiliteAvant !== "privee" && activiteEstPrivee(ev)) {
      retirerCarteActiviteDuFil(ev.id);
      try { if (window.tel && tel.action) tel.action("activite_privee_creee", { v: 1, conv: false, serie: false, edition: true }); } catch (e) {}
    }
    // ⚠️ SEUL UN CHANGEMENT UTILE AUX INSCRITS LES PRÉVIENT (2026-11-27, sujet 147) :
    // date, horaire ou lieu (`avisModification`). Une coquille de titre partait en
    // « a modifié un événement » à chaque inscrit et consommait le plafond serveur
    // de 3 diffusions/heure (partagé avec « Prévenir les inscrits ») — le vrai
    // changement de lieu, ensuite, était refusé.
    if (ok && editId && !jamaisPubliee && avisModification) {
      _prevenirInscrits(ev, "event_update", avisModification).then(function (v) {
        // Un refus dit son motif (activité ancienne, terminée, débit…) : sans lui, l'écran se taisait.
        // …et un refus SANS libellé connu aussi (réseau, 500, `non_autorise`) : l'appareil de
        // création, dont la copie ne connaît aucun inscrit, restait muet (2026-11-27).
        if (v && v.motif && !v.personne) toast(_pourquoiPrevenir(v.motif, "⚠️ Activité mise à jour, mais les inscrits n'ont pas pu être prévenus du changement"), "warning");
        else if (v && v.total && v.prevenues < v.total) toast("⚠️ " + (v.total - v.prevenues) + " inscrit·e(s) sur " + v.total + " n'ont pas été prévenu·e(s) de la modification", "warning");
      });
    }
    // Les occurrences suivantes partent ensuite (en série, pour ne pas saturer).
    // Seulement si la première est partie : sinon elles ont suivi son sort ci-dessus.
    for (const o of (ok ? extraOccurrences : [])) {
      if (sourceStudio && MY_UID !== auteurStudio) return;
      const okOcc = await supaPublishEvent(o, auteurStudio);
      if (okOcc) { datesPubliees++; if (typeof supaJoinEvent === "function") supaJoinEvent(o.id); }
      else if (!sourceStudio) {
        // « N dates publiées ! » comptait aussi celles que la base avait refusées.
        datesRefusees++;
        if (_EV_REFUS_DEFINITIFS[_evMotifRefus(o.id)]) _evRetirerLocale(o.id);
        else { o._nonPubliee = true; datesGardees++; }
      }
    }
    if (datesRefusees) saveState();
  } else if (!editId && !sourceStudio) {
    // Sans client Supabase, rien n'est parti : l'activité attend son geste de renvoi.
    [ev].concat(extraOccurrences).forEach(function (o) { o._nonPubliee = true; });
    saveState();
  }
  // Funnel : une création = un résultat, celui de l'écriture réellement exécutée.
  // Une ÉDITION n'est pas une création et n'entre pas dans le funnel.
  if (!editId) irlFunnelTrackCreate(ev.id, backend ? ok : null, fromFeed);
  // Mesure d'usage de l'option privée (2026-11-26) : un compteur, aucune donnée.
  if (!editId && ok && backend && activiteEstPrivee(ev)) {
    try { if (window.tel && tel.action) tel.action("activite_privee_creee", { v: 1, conv: !!(inviteConv && !inviteConv.direct), directe: !!(inviteConv && inviteConv.direct), serie: extraOccurrences.length > 0 }); } catch (e) {}
  }
  renderIRL();
  if (sourceStudio && MY_UID !== auteurStudio) return;
  const studioQuitte = sourceStudio && (!ecranStudio?.classList.contains("active")
    || document.getElementById("modalBackdrop")?.classList.contains("active"));
  const confirmationStudio = sourceStudio && !studioQuitte && ok && backend && !inviteConv
    && proposerInvitationActivite(ev, { postId: sourceStudio, auteur: auteurStudio, lien: lienStudio });
  // ⚠️ LE TYPE EST CONDITIONNEL, ET C'EST LE POINT. Le message d'échec a perdu son
  // « ⚠️ » de tête : sans un type distinct, il serait peint exactement comme la
  // confirmation juste au-dessus, et « pas encore envoyé » se lirait comme
  // « publié ». Passer "warning" en dur teindrait au contraire le succès en alerte.
  if (!studioQuitte && !confirmationStudio) {
    if (sourceStudio && (!backend || !ok)) {
      toast(backend
        ? "Publication à confirmer. Tu peux réessayer le lien depuis le menu de ton message."
        : "Sortie enregistrée uniquement sur cet appareil.", "warning");
    } else if (sourceStudio && lienStudio !== "liee") {
      toast(lienStudio === "attente"
        ? "Sortie publiée. Pour réessayer le lien, ouvre le menu de ton message."
        : "Sortie publiée. Le lien avec ton message a été refusé.", "warning");
    } else if (!backend) {
      // ⚠️ SANS SERVEUR, RIEN N'EST « PUBLIÉ » (2026-11-27). `ok` restait vrai faute
      // d'écriture tentée : « Activité publiée ! », en vert, pour une activité que
      // personne d'autre ne verra.
      toast(editId ? "Modification enregistrée uniquement sur cet appareil."
        : "Activité enregistrée uniquement sur cet appareil : personne d'autre ne la voit. Publie-la depuis « Gérer » une fois la connexion revenue.", "warning");
    } else if (!ok) {
      // Un message par cause ; toucher celui d'une activité gardée ici la renvoie.
      const creation = !editId || jamaisPubliee;
      toast(_evMessageRefus(motifRefus, !creation), "warning",
        creation && !_EV_REFUS_DEFINITIFS[motifRefus] ? function () { republierActivite(ev.id); } : null);
    } else if (photoNonEnvoyee) {
      toast(editId
        ? (couvertureAvant ? "Activité mise à jour, mais la nouvelle photo n'a pas pu être envoyée — l'ancienne est gardée"
          : "Activité mise à jour, mais la photo n'a pas pu être envoyée — réessaie depuis « Modifier »")
        : "Activité publiée sans sa photo : l'envoi a échoué — réessaie depuis « Modifier »", "warning");
    } else if (datesRefusees) {
      toast((datesPubliees + 1) + " date" + (datesPubliees ? "s" : "") + " publiée" + (datesPubliees ? "s" : "") + " sur " + (extraOccurrences.length + 1)
        + " : les autres n'ont pas pu partir" + (datesGardees ? " — publie-les depuis « Gérer »" : ""), "warning");
    } else toast(editId ? "Activité mise à jour"
        : activiteEstPrivee(ev) && !inviteConv ? "Activité privée créée : invite les personnes qui pourront la voir"
        : extraOccurrences.length ? `${extraOccurrences.length + 1} dates publiées !` : "Activité publiée !",
      "success");
  }
  // L'invitation ne se propose que si l'activité EXISTE pour les autres :
  // publiée côté serveur (`backend && ok`), et jamais à l'édition.
  // Créée depuis une conversation : l'invitation part DANS la conversation
  // (carte d'activité) à la place de la fenêtre « Inviter mes amis ».
  if (inviteConv) {
    envoyerInvitationActivite(ev, inviteConv, ok && backend);
    if (contactsApres && ok && backend) {
      if (!(contactsChoisis.length && ouvrirContactsChoisis(ev, contactsChoisis))) proposerInvitationActivite(ev, null, true);
    }
  } else if (ok && backend && !editId && !sourceStudio) {
    if (!(contactsChoisis.length && ouvrirContactsChoisis(ev, contactsChoisis))) proposerInvitationActivite(ev, null, contactsApres);
  }
  // …et sa carte arrive dans le fil, sans geste de plus (cf. `publierActiviteAuFil`).
  // …seulement si la personne l'a choisi (« Publier aussi dans le fil »). Refusée,
  // l'activité est notée HORS FIL : le rattrapage ne la publiera jamais non plus.
  if (ok && backend && !editId && auFil) publierActiviteAuFil(ev);
  // LOT-22 (audit UX/UI du 2026-11-10, IRL-C51) : tant que l'organisation
  // n'avait pas ouvert la discussion elle-même, aucun participant ne pouvait y
  // entrer (« La discussion n'est pas encore ouverte… »). Elle est créée ICI,
  // dès la publication confirmée, par le chemin existant
  // (`_joinEventConversation` → `supaCreateEventConversation`, réservé à qui
  // gère l'activité) : aucune règle serveur nouvelle, aucune migration.
  if (ok && backend && !editId && typeof _joinEventConversation === "function") {
    _joinEventConversation(ev).then(function (entre) {
      if (!entre) { try { diagLog("discussion d'activité : création à la publication refusée " + ev.id); } catch (e) {} }
    }, function (e) { try { diagLog("discussion d'activité : " + (e && e.message)); } catch (_) {} });
  }
}

// Les deux écritures ont des verdicts distincts. Une nouvelle tentative porte
// sur les mêmes identifiants et ne crée jamais une deuxième sortie.
async function relierSortieStudio(postId, eventId) {
  const auteur = MY_UID;
  const retrouverMessage = () => (state.userPosts || []).find(p => p.id === postId && p.authorId === auteur);
  let post = retrouverMessage();
  if (post && eventId && post.eventId === eventId && !post.sortieARelier) return "liee";
  if (!post || !eventId || post.sortieARelier !== eventId) return "refusee";
  if (sortiesStudioEnCreation.has(eventId)) return "attente";
  let reponse;
  try {
    reponse = await supa.rpc("relier_publication_sortie", { p_post_id: postId, p_event_id: eventId });
  } catch (_) { return "attente"; }
  if (!reponse || reponse.error || typeof reponse.data !== "boolean") return "attente";
  post = retrouverMessage();
  if (MY_UID !== auteur || !post) return "refusee";
  if (post.sortieARelier !== eventId) return post.eventId === eventId ? "liee" : "refusee";
  delete post.sortieARelier;
  const liee = reponse.data === true;
  if (liee) {
    const copies = allPostCopies(postId).concat((window._feedExtraPosts || []).filter(p => p.id === postId));
    copies.forEach(p => { p.eventId = eventId; });
    window._feedDomSig = null;
  }
  saveStateNow();
  if (liee && document.getElementById("screen-feed")?.classList.contains("active")) renderFeed();
  if (liee) window.PassioUIV3?.decorateOpenPost?.();
  return liee ? "liee" : "refusee";
}

// ═══════════════════════════════════════════════════════════════════════════
// INVITER JUSTE APRÈS AVOIR ORGANISÉ (2026-10-04)
//
// Mesuré en production le jour même (canal ① d'ADR-012) : AUCUN lien partagé en
// sept jours — pas un seul événement `link` dans `telemetry_events` — pour six
// activités créées en trente. Partager existait (le bouton de la fiche), mais
// personne ne revient sur la fiche de sa propre activité pour l'envoyer. Le
// moment où l'on a le plus envie d'inviter est celui où l'on vient d'organiser :
// c'est là que la proposition se pose, une fois, avec un seul geste.
//
// ⚠️ LE PARTAGE PART DU CLIC, JAMAIS DE LA FIN DE LA PUBLICATION : la
// publication est asynchrone, et `navigator.share` exige un geste de
// l'utilisateur — appelé depuis un `await`, il est refusé. D'où une fenêtre et
// un bouton, pas une feuille de partage ouverte d'office.
// ⚠️ SEULEMENT SI L'ACTIVITÉ EXISTE POUR LES AUTRES (`ok && backend`) : en
// local, hors ligne ou sur un refus, le lien mènerait à « introuvable ».
// ⚠️ ON NE REMPLACE JAMAIS UNE FENÊTRE OUVERTE PENDANT LA PUBLICATION (envoi
// de la couverture, géocodage) : `openModal` n'empile pas, la proposition
// effacerait ce que la personne est en train de faire.
// ⚠️ Le lien est celui de `lienPartageDe` (app-06, SEULE source) : court en
// production, donc avec l'aperçu de l'activité dans la conversation.
// Coupures : `localStorage.passio_invite_apres_creation_v1 = "0"` ou
// `window.PASSIO_INVITE_APRES_CREATION = false`.
// ═══════════════════════════════════════════════════════════════════════════
function _inviteApresCreationActive() {
  try {
    if (window.PASSIO_INVITE_APRES_CREATION === false) return false;
    if (localStorage.getItem("passio_invite_apres_creation_v1") === "0") return false;
  } catch (e) {}
  return true;
}

function proposerInvitationActivite(ev, studio, contacts) {
  if (!ev || !ev.id || !_inviteApresCreationActive()) return false;
  const fond = document.getElementById("modalBackdrop");
  if (!fond || fond.classList.contains("active")) return false;
  const d = fmtEventDate(ev.date);
  const quand = [d.day, d.month].filter(Boolean).join(" ") + (d.time ? ", " + d.time : "");
  const titreLie = "Ta sortie est reliée à ton message";
  const refus = "Le lien avec ton message a été refusé.";
  const liee = studio?.lien === "liee";
  const attente = studio?.lien === "attente";
  const actionStudio = liee || attente;
  const titre = studio ? (liee ? titreLie : "Ta sortie est créée") : "Ton activité est en ligne 🎉";
  // Contacts du téléphone (2026-12-17) : hors Studio seulement ; `contacts` = la
  // personne l'avait demandé dans le formulaire, le bouton passe alors en premier.
  const avecContacts = !studio && typeof _inviteContactsActif === "function" && _inviteContactsActif();
  const precision = studio ? (attente ? "Il reste à la relier à ton message." : refus)
    : "Une activité se remplit d'abord avec les gens que tu connais. Envoie-la à ton groupe ou à tes amis : le lien les amène directement dessus.";
  openModal(`
    <div aria-live="polite" aria-atomic="true">
      <div class="modal-title" ${studio ? 'style="margin-inline-end:36px;"' : ""}>${titre}</div>
      <div class="modal-subtitle" ${liee ? "hidden" : ""}>${liee ? "" : precision}</div>
    </div>
    <div id="_inviteEvApercu" style="background:var(--bg-soft);border-radius:14px;padding:12px 14px;margin:14px 0 16px;font-size:13px;color:var(--text-dim);line-height:1.5;">
      <strong style="color:var(--text);">${escapeHtml(ev.title || "Activité")}</strong><br>${escapeHtml(quand)}${ev.city ? " · " + escapeHtml(ev.city) : ""}
    </div>
    ${actionStudio ? `<button type="button" class="btn primary block" id="actionLienStudio" style="margin-bottom:10px;">${liee ? "Voir mon message" : "Réessayer le lien"}</button>` : ""}
    ${avecContacts && contacts ? `<button type="button" class="btn primary block" id="_inviteEvContacts" style="margin-bottom:10px;">📱 Inviter mes contacts (SMS, WhatsApp)</button>` : ""}
    <button type="button" class="btn ${actionStudio || (avecContacts && contacts) ? "ghost" : "primary"} block" id="_inviteEvBtn" style="margin-bottom:10px;">${shareIconSvg(16)} Inviter mes amis</button>
    ${avecContacts && !contacts ? `<button type="button" class="btn ghost block" id="_inviteEvContacts" style="margin-bottom:10px;">📱 Inviter mes contacts (SMS, WhatsApp)</button>` : ""}
    ${studio ? "" : '<button type="button" class="btn ghost block" id="_inviteEvPlusTard">Plus tard</button>'}
  `);
  try { if (window.tel && tel.action) tel.action("activite_invite_proposee", { v: 1 }); } catch (e) {}
  // Écouteurs posés en code : aucun texte d'autrui dans un onclick inline.
  const inviter = document.getElementById("_inviteEvBtn");
  inviter.onclick = () => { if (!studio || MY_UID === studio.auteur) inviterActivite(ev, quand); };
  const parContacts = document.getElementById("_inviteEvContacts");
  // Dans le MÊME geste : la fenêtre « Inviter des personnes », puis le carnet
  // de contacts (le sélecteur exige l'activation utilisateur).
  if (parContacts) parContacts.onclick = () => { openEventInvite(ev.id); inviterContactsTelephone(ev.id); };
  const tard = document.getElementById("_inviteEvPlusTard");
  if (tard) tard.onclick = () => {
    try { if (window.tel && tel.action) tel.action("activite_invite_plus_tard", { v: 1 }); } catch (e) {}
    closeModal();
  };
  const action = document.getElementById("actionLienStudio");
  if (action) {
    const fenetreActive = () => MY_UID === studio.auteur && action.isConnected && fond.classList.contains("active");
    action.onclick = async () => {
      if (!fenetreActive() || action.disabled) return;
      if (studio.lien === "liee") {
        closeModal();
        await openPost(studio.postId);
        const page = document.getElementById("postDetailPage");
        if (MY_UID === studio.auteur && !fond.classList.contains("active") && page?.style.display === "flex"
            && page.querySelector("#postDetailComments")?.dataset.thread === studio.postId) {
          page.querySelector("button")?.focus({ preventScroll: true });
        }
        return;
      }
      action.disabled = true;
      action.textContent = "Vérification…";
      const verdict = await relierSortieStudio(studio.postId, ev.id);
      if (!fenetreActive()) return;
      studio.lien = verdict;
      const sousTitre = fond.querySelector(".modal-subtitle");
      sousTitre.hidden = verdict === "liee";
      action.disabled = false;
      if (verdict === "liee") {
        fond.querySelector(".modal-title").textContent = titreLie;
        action.textContent = "Voir mon message";
      } else if (verdict === "attente") {
        sousTitre.textContent = "Le lien reste en attente. Réessaie quand tu as du réseau.";
        action.textContent = "Réessayer le lien";
      } else {
        sousTitre.textContent = refus;
        action.remove();
        inviter.classList.replace("ghost", "primary");
        inviter.focus();
      }
    };
  }
  return true;
}

// Appelé DEPUIS le clic (geste utilisateur) : `partagerOuCopier` peut ouvrir la
// feuille de partage du système, ou copier le lien quand elle n'existe pas.
function inviterActivite(ev, quand) {
  const rawUrl = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  const canal = navigator.share ? "native" : "clipboard";
  const url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "event", ev.id, canal) : rawUrl;
  const texte = "Je t'invite ! " + (ev.title || "Une activité")
    + (quand ? ", " + quand : "") + _evLieuPhrase(ev) + ". Tu viens ? 👇";
  try { if (window.tel && tel.action) tel.action("activite_invite_partagee", { v: 1, canal: canal }); } catch (e) {}
  partagerOuCopier({ title: ev.title || "PASSIO", text: texte, url: url }, "Lien d'invitation copié — colle-le dans ta conversation");
  closeModal();
}

// Notifie tous les inscrits (hors moi) d'un changement sur l'événement.
// ⚠️ UNE ANNULATION PRÉVIENT LES TROIS LISTES (IRL-13, 2026-09-14) : inscrits,
// « peut-être » ET liste d'attente — celle-ci ne bouclait que sur `attendees`,
// donc quelqu'un en « peut-être » ou en attente apprenait l'annulation en
// arrivant sur place. `_destinatairesActivite` est la SEULE liste des
// personnes à prévenir (chacune une fois, jamais soi-même), partagée avec la
// suppression (IRL-06). `kind` par défaut `event_update`.
function _destinatairesActivite(ev) {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const vus = {}; const out = [];
  [].concat(ev.attendees || [], ev.maybes || [], ev.waitlist || []).forEach(function (uidTo) {
    if (!uidTo || uidTo === meId || uidTo === "me" || vus[uidTo]) return;
    vus[uidTo] = true; out.push(uidTo);
  });
  return out;
}
// ⚠️ PRÉVENIR LES INSCRITS, C'EST LA BASE QUI L'ÉCRIT (village à 100, 2026-11-22, A3).
// Le navigateur de l'organisatrice écrivait une notification par personne, en
// parallèle, sans réessai — et `trg_rate_limit` (60/min par émetteur) refusait tout
// au-delà de 60 : 60 prévenus sur 99, et l'écran disait « inscrits prévenus ».
// `supaPrevenirInscrits` (app-08) demande à la base d'écrire TOUTES les lignes
// (`prevenir_inscrits_activite`), au nom de l'appelant, texte dérivé, et rend un
// COMPTE. Rend toujours `{ total, prevenues }` : ce que l'écran doit dire.
// Repli : fonction absente (migration pas encore appliquée, PGRST202) → l'ancien
// chemin, une écriture par personne, COMPTÉE elle aussi. Un refus ou une panne n'y
// retombe PAS : il rendrait 60 sur 99 en se croyant utile — on dit « 0 sur N ».
// `genre` : "event_cancelled" (l'activité doit être annulée EN BASE) ou
// "event_update" (modification ; `message` = le message groupé de l'organisation).
function _cleGeste() {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const n = new Uint8Array(24);
  try { crypto.getRandomValues(n); } catch (e) { for (let i = 0; i < n.length; i++) n[i] = Math.floor(Math.random() * 256); }
  let s = "";
  for (let i = 0; i < n.length; i++) s += abc[n[i] % abc.length];
  return s;
}
// `motif` accompagne un refus de la base (`message_trop_long`, `debit_activite`,
// `activite_terminee`…) pour que l'écran dise POURQUOI personne n'a été prévenu —
// au message groupé COMME à la modification d'une activité.
// Sans libellé connu, un refus se dit quand même (2026-11-27) : réseau, exception,
// `refus_<code>`, `non_autorise`… ne figuraient pas ci-dessous, et l'écran se
// taisait — « Activité mise à jour », personne de prévenu.
function _pourquoiPrevenir(motif, defaut) {
  return _POURQUOI_PREVENIR[motif] || defaut || "⚠️ Les inscrits n'ont pas pu être prévenus — réessaie";
}
// Motifs que réessayer ne changera pas : aucun geste de reprise n'est proposé.
const _PREVENIR_SANS_REPRISE = { activite_terminee: 1, activite_trop_ancienne: 1, activite_sans_date: 1, message_trop_long: 1 };
const _POURQUOI_PREVENIR = {
  message_trop_long: "⚠️ Message trop long une fois mis en forme (guillemets, chevrons…) — raccourcis-le",
  debit_activite: "⚠️ Déjà 3 envois aux inscrits de cette activité dans l'heure — ils n'ont pas été prévenus, réessaie plus tard",
  activite_terminee: "⚠️ Activité terminée depuis plus de 2 jours : les inscrits ne sont plus prévenus",
  activite_trop_ancienne: "⚠️ Activité créée il y a plus de 18 mois : les inscrits ne sont plus prévenus",
  activite_sans_date: "⚠️ Donne une date à l'activité pour pouvoir prévenir les inscrits",
  debit: "⚠️ Trop d'envois aux inscrits pour l'instant — ils n'ont pas été prévenus, réessaie plus tard",
};
// `cle` : la clé du geste, quand l'appelant la garde d'une tentative à l'autre
// (message groupé) ; sinon une clé neuve par appel.
async function _prevenirInscrits(ev, genre, message, cle) {
  if (!ev) return { total: 0, prevenues: 0 };
  // ⚠️ LA COPIE PARTAGÉE, PAS LA COPIE DE CRÉATION (2026-11-27) : sur l'appareil où
  // l'activité a été créée, `state.userEvents` ne connaît que l'organisateur — la
  // liste était vide, et tout ce qui se décide sur elle (repli, compte d'un refus,
  // push) concluait « personne à prévenir ».
  const partagee = _sortiePourParticipation(ev) || ev;
  const cibles = _destinatairesActivite(partagee);
  if (window._supaReal && typeof supaPrevenirInscrits === "function") {
    // La base est appelée MÊME si la liste locale est vide : un appareil pas encore
    // synchronisé ne connaît pas les inscrits, la base si (relecture red team du 22/11).
    const v = await supaPrevenirInscrits(ev.id, genre, cle || _cleGeste(), message || null);
    if (v && v.ok) {
      // La push, pour les deux genres (`event_cancelled` a son gabarit depuis le
      // 22/11 : l'annulation réveille aussi les inscrits app fermée). `notify-call`
      // sert 20 pushes par minute à un compte — les venants d'abord ; il relit la
      // ligne écrite par la base et tranche (origine serveur, organisation,
      // annulée, inscrit) : une ligne client `event_cancelled` ne pousse jamais.
      // Sujet 140 (2026-11-27) : la base a prévenu TOUS les inscrits, mais la push
      // partait des 20 premiers de la liste LOCALE — rien du tout depuis un appareil
      // qui ne les connaît pas encore, et les dates suivantes d'une série tombaient
      // en 429. Liste locale vide → on relit les inscrits ; au-delà du plafond, la
      // file reprend à la minute suivante (`_pousserPushInscrits`).
      // 2026-11-28 : `notify-call` sert d'abord la DIFFUSION (une invocation, une unité
      // de plafond, destinataires relus par le serveur). La file client ne reste que
      // pour une fonction pas encore redéployée (« ancienne ») ou un plafond atteint.
      const servie = typeof supaPousserDiffusion === "function"
        ? await supaPousserDiffusion(genre, ev.id).catch(function () { return "ancienne"; }) : "ancienne";
      if (servie !== "servie") {
        let aPousser = cibles;
        if (!aPousser.length && v.destinataires > 0) aPousser = await _lireInscritsAPrevenir(ev.id);
        _pousserPushInscrits(aPousser, genre);
      }
      return { total: v.destinataires, prevenues: v.prevenues };
    }
    if (!v || !v.absente) {
      const compte = !!v && typeof v.destinataires === "number";
      const total = compte ? v.destinataires : cibles.length;
      // `personne` : la base n'a pas compté, mais sa dernière lecture ne montre
      // AUCUN autre inscrit — l'échec n'a alors privé personne d'un avis, et
      // l'écran n'a pas à s'en alarmer. Sans lecture du serveur, on ne sait pas : on le dit.
      const personne = !compte && !cibles.length && partagee.fromSupabase === true
        && _nbInscrits(partagee, "going") <= 1 && !_nbInscrits(partagee, "maybe") && !_nbInscrits(partagee, "waitlist");
      return { total: total, prevenues: 0, motif: (v && v.motif) || "inconnu", personne: personne };
    }
  }
  if (!cibles.length) return { total: 0, prevenues: 0 };
  if (typeof supaInsertNotif !== "function") return { total: cibles.length, prevenues: 0 };
  const texte = genre === "event_cancelled" ? "a annulé un événement auquel tu participais"
    : (message ? escapeHtml(String(message).slice(0, 200)) : "a modifié un événement auquel tu participes");
  const verdicts = await Promise.all(cibles.map(function (uidTo) {
    try { return Promise.resolve(supaInsertNotif(uidTo, genre, ev.id, texte)).catch(function () { return false; }); }
    catch (e) { return Promise.resolve(false); }
  }));
  return { total: cibles.length, prevenues: verdicts.filter(function (x) { return x === true; }).length };
}
// Les inscrits à réveiller, relus de la base quand l'appareil ne les connaît pas
// (l'organisation lit toutes les lignes de son activité). Venants d'abord : l'ordre
// alphabétique de `rsvp` est going < maybe < waitlist. Sans lecture : personne.
async function _lireInscritsAPrevenir(eventId) {
  try {
    if (typeof supa === "undefined" || !supa || !eventId) return [];
    const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
    const r = await supa.from("event_attendees").select("user_id,rsvp").eq("event_id", eventId)
      .in("rsvp", ["going", "maybe", "waitlist"]).order("rsvp", { ascending: true }).limit(500);
    if (!r || r.error) { try { diagLog("prévenir : relecture des inscrits — " + ((r && r.error && r.error.message) || "?")); } catch (e) {} return []; }
    const vus = {};
    return (r.data || []).map(function (x) { return x && x.user_id; })
      .filter(function (u) { if (!u || u === meId || vus[u]) return false; vus[u] = true; return true; });
  } catch (e) { try { diagLog("prévenir : relecture des inscrits — " + (e && e.message)); } catch (_) {} return []; }
}
// La push des inscrits, par lots sous le plafond de `notify-call` (20 invocations
// par minute ET par appelant, toutes pushes confondues) : PUSH_INSCRITS_PAR_MINUTE
// tout de suite, le reste à la minute suivante, tant que la page vit. La base a
// déjà écrit chaque ligne de cloche : la push ne fait que réveiller. Une même
// personne n'est pas réveillée deux fois pour le même genre dans la file.
// ⚠️ PALLIATIF : la bonne réponse est UNE invocation « diffusion d'activité » que
// la fonction sert elle-même depuis les lignes d'origine serveur (à préparer).
var PUSH_INSCRITS_PAR_MINUTE = 20;
var _filePushInscrits = [];
function _pousserPushInscrits(uids, genre) {
  (uids || []).forEach(function (u) {
    if (!u || _filePushInscrits.some(function (x) { return x.uid === u && x.genre === genre; })) return;
    _filePushInscrits.push({ uid: u, genre: genre });
  });
  _viderFilePushInscrits();
}
function _viderFilePushInscrits() {
  if (window._filePushInscritsT || !_filePushInscrits.length || typeof _pousserPushNotif !== "function") return;
  _filePushInscrits.splice(0, PUSH_INSCRITS_PAR_MINUTE).forEach(function (x) { _pousserPushNotif(x.uid, x.genre, ""); });
  window._filePushInscritsT = setTimeout(function () { window._filePushInscritsT = null; _viderFilePushInscrits(); }, 61000);
}
// Nom historique, gardé pour les appelants : le texte est désormais DÉRIVÉ par la base.
function _notifyEventAttendees(ev, text, kind) {
  return _prevenirInscrits(ev, kind || "event_update");
}

// Géocode une adresse libre → { lat, lng } ou null. Passe par la couche
// gratuite BAN/Photon (cache + throttle inclus).
async function _geocodeAddress(query) {
  const r = await passioGeocode(query);
  return r ? { lat: r.lat, lng: r.lng } : null;
}

// Coordonnées d'un événement : coords stockées (géocodage) sinon dictionnaire ville.
function eventLatLng(ev) {
  if (ev && typeof ev.lat === "number" && typeof ev.lng === "number") return [ev.lat, ev.lng];
  return cityToLatLng(ev && ev.city) || cityToLatLng(ev && ev.location);
}


// `testIrlDistance` retirée (2026-11-27) : une globale de PRODUCTION qui
// écrivait 5 fausses activités « à moi » dans l'état du compte, persistées et
// synchronisées. Aucune porte d'interface, aucun appelant.

// ======== WALLET — SUPPRIMÉ (ADR-009) ========
// `renderWallet`, le Score Passion, le prochain rang, le guide de gains, le
// journal de transactions et le leaderboard public ont été retirés du cœur
// produit. Les signaux de confiance restent CONTEXTUELS (profil complété,
// participations réelles, relations mutuelles) et ne doivent jamais redevenir
// un score public générique.

/* ============================================================================
   IRL — PREUVE SOCIALE & INVITATIONS DIRECTES (2026-07-21)
   ----------------------------------------------------------------------------
   Les deux mecaniques qui font le taux de reponse de Partiful et de Luma, et qui
   manquaient a PASSIO :

   1. PREUVE SOCIALE — « Marie et Tom y vont ». Le nombre brut d'inscrits ne dit
      rien ; savoir qu'on connait quelqu'un sur place est LE declencheur du RSVP
      (et le frein n°1 leve : « je ne connaitrai personne »). On n'invente rien :
      on croise `ev.attendees` avec `state.user.following`, deja charge.

   2. INVITATION DIRECTE — inviter nommement ses abonnements. Un evenement pousse
      passivement dans un fil n'atteint personne ; Partiful a bati son produit sur
      l'invitation nominative. Reutilise supaInsertNotif (kind "event_invite",
      route vers openEventDetails) — aucune table, aucune migration.
   ========================================================================== */

// ⚠️ LA PREUVE SOCIALE ÉTAIT ÉTEINTE (2026-11-28, sujet 198). Elle croisait
// `ev.attendees` avec mes abonnements ; or, depuis le 16/11, la base ne rend les
// lignes d'autrui qu'aux participants VALIDÉS et à l'organisation : un membre non
// inscrit — celui que le bandeau devait aider à décider — ne voyait jamais ses
// amis. La base répond désormais elle-même (`amis_qui_y_vont`, migration du
// 2026-11-28) : au plus trois personnes en SUIVI MUTUEL, à la participation
// validée, et leur nombre — jamais la liste fermée. Lecture PARESSEUSE (à
// l'affichage), en cache deux minutes, deux à la fois ; RPC absente (base pas
// migrée : PGRST202 / 42883) → le calcul local d'avant, et plus aucun appel de
// la session.
const _amisYVontCache = new Map();   // id d'activité → { uid, t, total, ids, noms, echec }
const _amisYVontEnVol = new Set();
let _amisYVontFile = [];
let _amisYVontActifs = 0;
let _amisYVontAbsente = false;
const AMIS_Y_VONT_TTL_MS = 120000;

function _amisYVontInterrogeable(ev) {
  try {
    if (!ev || !ev.id || _amisYVontAbsente) return false;
    if (!window._supaReal || typeof supa === "undefined" || !supa || typeof supa.rpc !== "function") return false;
    if (typeof _compteAuthReel !== "function" || !_compteAuthReel()) return false;
    // Une activité de la base (lue, ou la mienne) — jamais un exemple local.
    if (!(ev.fromSupabase === true || (state.userEvents || []).some(function (e) { return e && e.id === ev.id; }))) return false;
    if (typeof _eventIsCancelled === "function" && _eventIsCancelled(ev)) return false;
    // Un suivi MUTUEL commence par un suivi de ma part : sans abonnement, rien à demander.
    return ((state.user && state.user.following) || []).length > 0;
  } catch (e) { return false; }
}

function _amisYVontLu(ev) {
  var e = ev && ev.id ? _amisYVontCache.get(ev.id) : null;
  if (!e || e.uid !== MY_UID) return null;
  return e;
}

function _amisYVontDemander(ev, prioritaire) {
  if (!_amisYVontInterrogeable(ev)) return;
  var id = ev.id;
  var e = _amisYVontCache.get(id);
  if (e && e.uid === MY_UID && Date.now() - e.t < AMIS_Y_VONT_TTL_MS) return;
  if (_amisYVontEnVol.has(id)) return;
  var i = _amisYVontFile.indexOf(id);
  if (i > -1) {
    if (!prioritaire) return;
    _amisYVontFile.splice(i, 1);
  }
  if (prioritaire) _amisYVontFile.unshift(id); else _amisYVontFile.push(id);
  // Une longue liste ne lance pas des dizaines de lectures : le reste sera demandé
  // au prochain affichage.
  if (_amisYVontFile.length > 40) _amisYVontFile.length = 40;
  setTimeout(_amisYVontPomper, 0);
}

function _amisYVontPomper() {
  while (_amisYVontActifs < 2 && _amisYVontFile.length && !_amisYVontAbsente) {
    var id = _amisYVontFile.shift();
    _amisYVontActifs++;
    _amisYVontLire(id).then(function () {}, function () {}).then(function () {
      _amisYVontActifs--;
      _amisYVontPomper();
    });
  }
}

async function _amisYVontLire(id) {
  const uid = MY_UID;
  _amisYVontEnVol.add(id);
  try {
    const { data, error } = await supa.rpc("amis_qui_y_vont", { p_event_id: id });
    if (MY_UID !== uid) return;
    if (error) {
      const code = String(error.code || "");
      if (code === "PGRST202" || code === "42883") { _amisYVontAbsente = true; _amisYVontFile = []; return; }
      // Un autre refus : pas de martèlement — nouvel essai après la durée de vie,
      // et le calcul local d'ici là.
      _amisYVontCache.set(id, { uid, t: Date.now(), total: 0, ids: [], noms: [], echec: true });
      return;
    }
    const amis = (data && Array.isArray(data.amis)) ? data.amis.filter(function (a) { return a && typeof a.id === "string" && a.id; }) : [];
    amis.forEach(function (a) { try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile(a); } catch (e) {} });
    const ids = amis.map(function (a) { return a.id; });
    const total = Math.max(ids.length, Math.floor(Number(data && data.total) || 0));
    const avant = _amisYVontCache.get(id);
    _amisYVontCache.set(id, { uid, t: Date.now(), total, ids, noms: amis.map(function (a) { return String(a.username || ""); }), echec: false });
    if (!avant || avant.echec || avant.uid !== uid || avant.total !== total || avant.ids.join("|") !== ids.join("|")) _amisYVontPeindre(id);
  } catch (e) {
    /* Hors ligne : garder le dernier état connu. */
  } finally {
    _amisYVontEnVol.delete(id);
  }
}

// La réponse arrive APRÈS le rendu : on repeint le bandeau en place sur les cartes
// (avant le pied, là où le gabarit le pose), et la fiche ouverte.
function _amisYVontPeindre(id) {
  try {
    const ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(id)) || allEvents().find(function (e) { return e.id === id; });
    if (!ev) return;
    const html = _amisYVontHtml(ev);
    const sel = '.event-card[data-evid="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]';
    document.querySelectorAll(sel).forEach(function (card) {
      const enfants = Array.prototype.slice.call(card.children);
      const ancien = enfants.find(function (c) { return c.classList && c.classList.contains("event-social-proof"); });
      if (ancien) { if (html) ancien.outerHTML = html; else ancien.remove(); return; }
      if (!html) return;
      const pied = enfants.find(function (c) { return c.classList && c.classList.contains("event-footer"); });
      if (pied) pied.insertAdjacentHTML("beforebegin", html);
    });
    const page = document.getElementById("eventDetailPage");
    if (window._openEventDetailId === id && page && page.style.display !== "none") {
      const dans = document.querySelector("#eventDetailContent .event-social-proof");
      if (dans && html) dans.outerHTML = html;
      else if (dans || html) _refreshEventDetailIfOpen(id);
    }
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("amis qui y vont : peinture — " + (e && e.message)); } catch (_) {}
  }
}

// Les personnes que JE connais et qui participent (ou hesitent). Renvoie des uids.
// `maybes` est inclus a part : « 2 y vont, 1 hesite » est une info differente.
// La réponse de la base fait foi dès qu'elle existe ; tant qu'elle est attendue,
// rien (le calcul local nommerait des suivis à sens unique que la base écarte).
function _eventFriendsGoing(ev) {
  if (!ev) return { going: [], maybe: [], total: 0 };
  var srv = _amisYVontLu(ev);
  if (srv && !srv.echec) return { going: srv.ids.slice(), maybe: [], total: srv.total, serveur: srv };
  if (!srv && _amisYVontInterrogeable(ev)) return { going: [], maybe: [], total: 0 };
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var follows = (state.user && state.user.following) || [];
  if (!follows.length) return { going: [], maybe: [], total: 0 };
  var pick = function (list) {
    return (list || []).filter(function (id) {
      return id && id !== me && id !== "me" && follows.indexOf(id) > -1;
    });
  };
  var going = pick(ev.attendees);
  return { going: going, maybe: pick(ev.maybes), total: going.length };
}

// Bandeau « X et Y y vont » — avatars empiles + phrase. Rien si je ne connais
// personne (ne JAMAIS afficher une phrase vide ou « 0 de tes abonnements »).
// `prioritaire` : la fiche passe devant les cartes de la liste.
function _eventSocialProofHtml(ev, prioritaire) {
  _amisYVontDemander(ev, !!prioritaire);
  return _amisYVontHtml(ev);
}

function _amisYVontHtml(ev) {
  var f = _eventFriendsGoing(ev);
  var all = f.going.concat(f.maybe);
  if (!all.length) return "";

  var names = f.going.slice(0, 2).map(function (id, i) {
    var nomSrv = f.serveur && f.serveur.noms ? f.serveur.noms[i] : "";
    return nomSrv || ((typeof userById === "function" && userById(id)) || {}).name || "Quelqu'un";
  });
  var phrase;
  var n = Math.max(f.total || 0, f.going.length);
  if (f.serveur) {
    // « Léa y va » · « Léa et Tom y vont » · « Léa et 2 ami·es y vont »
    if (n === 1) phrase = names[0] + " y va";
    else if (n === 2 && names.length === 2) phrase = names[0] + " et " + names[1] + " y vont";
    else phrase = names[0] + " et " + (n - 1) + (n - 1 > 1 ? " ami·es" : " ami·e") + " y vont";
  } else if (f.going.length === 0) {
    phrase = f.maybe.length + " personne" + (f.maybe.length > 1 ? "s" : "") + " que tu suis hésite" + (f.maybe.length > 1 ? "nt" : "");
  } else if (f.going.length <= 2) {
    phrase = names.join(" et ") + (f.going.length > 1 ? " y vont" : " y va");
  } else {
    phrase = names.join(", ") + " et " + (f.going.length - 2) + " autre" + (f.going.length - 2 > 1 ? "s" : "") + " y vont";
  }
  if (f.going.length && f.maybe.length) phrase += " · " + f.maybe.length + " hésite" + (f.maybe.length > 1 ? "nt" : "");

  var avatars = all.slice(0, 3).map(function (id) {
    var u = (typeof userById === "function" && userById(id)) || { avatar: "#64748b", profileEmoji: "?" };
    return '<div class="avatar sm" style="background:' + avatarBg(u) + ';margin-left:-6px;border:2px solid var(--bg-card);">' + avatarInner(u) + '</div>';
  }).join("");

  return '<div class="event-social-proof">'
    + '<div style="display:flex;padding-left:6px;">' + avatars + '</div>'
    + '<span>' + escapeHtml(phrase) + '</span>'
    + '</div>';
}

// ⚠️ LE PONT « IRL ↔ CDV » A ÉTÉ RETIRÉ avec le Carnet de voyage (§6).
// Il posait un bandeau « Sorties près d'ici » DANS le viewer d'un carnet ou
// d'un live de voyage : sans viewer, il n'a plus de surface où s'afficher.
// Sont parties avec lui : `_tripNearbyEvents`, `_tripEventWhenLabel`,
// `_tripNearbyEventsBandHtml`, `closeAnyTripViewer` et `openNearbyEventFromTrip`.
//
// ⚠️ Le sens du pont, lui, n'est pas perdu : il existe DANS l'autre sens, et
// il est vivant — la passerelle du Fil vers l'IRL (`js/ui-v3-passerelle.js`)
// et l'écran « Rencontrer » restent les chemins vers une sortie réelle.

/* ---------------------------------------------------------------------------
   INVITATIONS DIRECTES
   ------------------------------------------------------------------------- */

// Qui puis-je inviter : mes abonnements, moins ceux qui ont deja repondu (quel
// que soit le RSVP — relancer quelqu'un qui a decline est un anti-pattern) et
// moins ceux que j'ai deja invites sur CET evenement.
function _eventInvitables(ev) {
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var already = []
    .concat(ev.attendees || [], ev.maybes || [], ev.declined || [], ev.waitlist || [])
    .concat(_eventInvitesSent(ev.id));
  return ((state.user && state.user.following) || []).filter(function (id) {
    return id && id !== me && already.indexOf(id) === -1 && !(typeof isBlocked === "function" && isBlocked(id));
  });
}

// Memoire LOCALE des invitations envoyees (pas de table : une invitation est une
// notification, et on veut seulement eviter le double envoi depuis cet appareil).
function _eventInvitesSent(eventId) {
  var m = (state.user && state.user.eventInvitesSent) || {};
  return m[eventId] || [];
}
function _rememberEventInvite(eventId, userId) {
  if (!state.user) return;
  state.user.eventInvitesSent = state.user.eventInvitesSent || {};
  var l = state.user.eventInvitesSent[eventId] || [];
  if (l.indexOf(userId) === -1) l.push(userId);
  state.user.eventInvitesSent[eventId] = l;
  saveState();
}

// LOT-12 (audit UX/UI du 2026-11-10, PAR-C13) — « INVITER MES ABONNEMENTS ».
// Deux « × » superposés (celui d'`openModal` + celui du gabarit), un bouton de
// 29 px, des noms coupés, et l'invitation partait au premier appui ; la personne
// disparaissait ensuite de la liste (« Tu as invité tout le monde »), sans trace.
// Désormais : un seul ×, des boutons de 44 px, les noms sur deux lignes, une
// section « Déjà invités », 5 s pour annuler, et toujours une sortie « Envoyer le
// lien à quelqu'un d'autre ».
var EVENT_INVITE_ANNULER_MS = 5000;
window._invitesEnAttente = window._invitesEnAttente || {};
function openEventInvite(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) { toast("Activité introuvable"); return; }
  // On n'invite personne à une activité qui n'aura pas lieu (sujet 204).
  if (_eventIsCancelled(ev)) { toast("Cette activité a été annulée", "warning"); return; }
  window._inviteEventId = eventId;
  openModal('<div class="modal-title">Inviter des personnes</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:12px;">'
    + escapeHtml(ev.title || "") + '</div>'
    + _blocInviterContacts(eventId)
    + '<div class="ev-invite-contacts-titre">Mes abonnements sur PASSIO</div>'
    + '<input type="search" class="input" id="eventInviteSearch" aria-label="Chercher parmi tes abonnements" placeholder="Chercher parmi tes abonnements…" '
    + 'oninput="_renderEventInviteList()" style="margin-bottom:10px;"/>'
    + '<div id="eventInviteList"></div>'
    + (_gererInvitesPrives(ev)
      ? '<div class="event-invite-section">Invités</div><div id="eventInvitesPrivee" class="ev-invites-privee">Chargement…</div>'
        + '<button type="button" class="btn secondary block event-invite-lien" onclick="_inviterParLienPrive(\'' + escapeJsArg(eventId) + '\', false)">🔒 Copier le lien d\'invitation privé</button>'
        + '<button type="button" class="btn ghost block ev-lien-renouveler" onclick="_inviterParLienPrive(\'' + escapeJsArg(eventId) + '\', true)">Renouveler le lien (l\'ancien ne marchera plus)</button>'
      : '<button type="button" class="btn secondary block event-invite-lien" onclick="_inviterParLien(\'' + escapeJsArg(eventId) + '\')">Envoyer le lien à quelqu\'un d\'autre</button>'));
  _renderEventInviteList();
  if (_gererInvitesPrives(ev)) _renderInvitesPrives(eventId);
}

// ── Activité privée : gérer ses invités (2026-11-26) ────────────────────────
// Réservé à l'organisation d'une activité PRIVÉE. La liste vient de la BASE
// (`event_invites`) ; « Retirer » passe par `retirer_invite_activite`, qui
// retire aussi l'inscription et la place dans la discussion. Le lien
// d'invitation privé porte un code secret (`code_invitation_activite`) :
// `#ic-<id>.<code>`, rejoint par `rejoindre_par_code` (voir plus bas).
function _gererInvitesPrives(ev) {
  return !!(ev && activiteEstPrivee(ev) && _canManageEvent(ev) && window._supaReal);
}
function _renderInvitesPrives(eventId) {
  var box = document.getElementById("eventInvitesPrivee");
  if (!box || typeof supaLireInvitesActivite !== "function") return;
  supaLireInvitesActivite(eventId).then(function (ids) {
    box = document.getElementById("eventInvitesPrivee");
    if (!box || window._inviteEventId !== eventId) return;
    if (ids === null) { box.textContent = "Liste des invités indisponible pour le moment."; return; }
    box.textContent = "";
    if (!ids.length) { box.textContent = "Personne n'est encore invité."; return; }
    ids.forEach(function (id) {
      var u = (typeof userById === "function" && userById(id)) || { avatar: "#64748b", profileEmoji: "?", name: "Passionné" };
      var ligne = document.createElement("div");
      ligne.className = "event-invite-row";
      ligne.setAttribute("data-invite-prive", id);
      var av = document.createElement("div");
      av.className = "avatar sm";
      av.style.background = avatarBg(u);
      av.innerHTML = avatarInner(u);
      var nom = document.createElement("div");
      nom.className = "event-invite-nom";
      nom.textContent = u.name || "Passionné";
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn small ghost event-invite-btn";
      var differe = !!(window._retraitsInvitesEnAttente[eventId] || {})[id];
      b.textContent = differe ? "Annuler" : "Retirer";
      b.setAttribute("aria-label", differe ? "Annuler le retrait de " + (u.name || "cette personne") : "Retirer " + (u.name || "cette personne") + " de l'activité");
      if (differe) b.setAttribute("data-retrait-annuler", id);
      b.addEventListener("click", function () {
        if ((window._retraitsInvitesEnAttente[eventId] || {})[id]) annulerRetraitInvite(eventId, id);
        else retirerInviteDiffere(eventId, id);
      });
      ligne.appendChild(av); ligne.appendChild(nom); ligne.appendChild(b);
      box.appendChild(ligne);
    });
  });
}
// 2026-11-27 (ergonomie c) : « Retirer » un invité agissait au premier appui (et
// lui retire l'accès à l'activité ET la place) : 5 s pour annuler, comme pour
// inviter (`inviteToEvent`). L'écriture part au bout du délai, et elle seule.
window._retraitsInvitesEnAttente = window._retraitsInvitesEnAttente || {};
function retirerInviteDiffere(eventId, userId) {
  var en = window._retraitsInvitesEnAttente[eventId] = window._retraitsInvitesEnAttente[eventId] || {};
  if (en[userId]) return;
  var compte = MY_UID;
  en[userId] = setTimeout(function () {
    delete en[userId];
    _peindreRetraitInvite(eventId, userId);   // « Annuler » n'a plus d'objet : le bouton redevient « Retirer »
    if (MY_UID !== compte) return;
    var l = document.querySelector('[data-invite-prive="' + (window.CSS && CSS.escape ? CSS.escape(userId) : userId) + '"]');
    retirerInviteActivite(eventId, userId, l ? l.querySelector("button") : null);
  }, EVENT_INVITE_ANNULER_MS);
  _peindreRetraitInvite(eventId, userId);
  toast("Retrait dans 5 s — touche « Annuler » pour le retenir");
}
function annulerRetraitInvite(eventId, userId) {
  var en = window._retraitsInvitesEnAttente[eventId] || {};
  if (en[userId]) { clearTimeout(en[userId]); delete en[userId]; }
  _peindreRetraitInvite(eventId, userId);
  toast("Retrait annulé");
}
function _peindreRetraitInvite(eventId, userId) {
  var l = document.querySelector('[data-invite-prive="' + (window.CSS && CSS.escape ? CSS.escape(userId) : userId) + '"]');
  var b = l && l.querySelector("button");
  if (!b) return;
  var differe = !!(window._retraitsInvitesEnAttente[eventId] || {})[userId];
  var nom = (l.querySelector(".event-invite-nom") || {}).textContent || "cette personne";
  b.textContent = differe ? "Annuler" : "Retirer";
  b.setAttribute("aria-label", differe ? "Annuler le retrait de " + nom : "Retirer " + nom + " de l'activité");
  if (differe) b.setAttribute("data-retrait-annuler", userId); else b.removeAttribute("data-retrait-annuler");
}
function retirerInviteActivite(eventId, userId, btn) {
  if (typeof supaRetirerInviteActivite !== "function") return;
  if (btn) btn.disabled = true;
  supaRetirerInviteActivite(eventId, userId).then(function (ok) {
    if (!ok) {
      if (btn) btn.disabled = false;
      toast("Impossible de retirer cette personne — réessaie", "warning");
      return;
    }
    var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
    if (ev) ["attendees", "maybes", "waitlist"].forEach(function (k) {
      if (Array.isArray(ev[k])) ev[k] = ev[k].filter(function (x) { return x !== userId; });
    });
    if (state.user && state.user.eventInvitesSent && Array.isArray(state.user.eventInvitesSent[eventId])) {
      state.user.eventInvitesSent[eventId] = state.user.eventInvitesSent[eventId].filter(function (x) { return x !== userId; });
      saveState();
    }
    var l = document.querySelector('[data-invite-prive="' + (window.CSS && CSS.escape ? CSS.escape(userId) : userId) + '"]');
    if (l && l.parentNode) l.parentNode.removeChild(l);
    toast("Retiré·e de l'activité : elle ne lui est plus visible", "success");
    try { if (window.tel && tel.action) tel.action("activite_privee_invite_retire", { v: 1 }); } catch (e) {}
    try { _renderEventInviteList(); } catch (e) {}
  });
}
function _inviterParLienPrive(eventId, renouveler) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev || typeof supaCodeInvitationActivite !== "function") return;
  supaCodeInvitationActivite(eventId, renouveler).then(function (code) {
    if (!code) { toast("Lien d'invitation indisponible — réessaie", "warning"); return; }
    var url = location.origin + location.pathname + "#ic-" + eventId + "." + code;
    var d = fmtEventDate(ev.date);
    var texte = "Je t'invite ! " + (ev.title || "Une activité") + ", " + d.day + " " + d.month + " à " + _eventTimeLabel(ev)
      + ". Invitation privée, rien que pour toi 👇";
    try { if (window.tel && tel.action) tel.action("activite_privee_lien", { v: 1, renouvele: !!renouveler }); } catch (e) {}
    partagerOuCopier({ title: ev.title || "PASSIO", text: texte, url: url },
      renouveler ? "Nouveau lien copié — l'ancien ne fonctionne plus" : "Lien d'invitation privé copié");
  });
}

// Ouvrir un lien d'invitation privée `#ic-<id>.<code>`. Sans compte, le lien
// est GARDÉ sur l'appareil et repris à la connexion (`reprendreInvitationActivite`,
// appelée au démarrage d'une session) ; il expire au bout de 7 jours.
var INVITATION_ACTIVITE_RE = /^#ic-([\w-]{1,100})\.([0-9a-f]{64})$/;
var INVITATION_ACTIVITE_CLE = "passio_invitation_activite_v1";
var INVITATION_ACTIVITE_TTL_MS = 7 * 864e5;
var _invitationActiviteEnCours = false;
var _invitationAttentesSession = 0;
function _lireInvitationActivite() {
  try {
    var o = JSON.parse(localStorage.getItem(INVITATION_ACTIVITE_CLE) || "null");
    if (!o || !/^[\w-]{1,100}$/.test(String(o.id || "")) || !/^[0-9a-f]{64}$/.test(String(o.code || ""))
        || !(o.at > 0) || Date.now() - o.at > INVITATION_ACTIVITE_TTL_MS) return null;
    return o;
  } catch (e) { return null; }
}
function _oublierInvitationActivite() { try { localStorage.removeItem(INVITATION_ACTIVITE_CLE); } catch (e) {} }
function _capterInvitationActivite() {
  var m = INVITATION_ACTIVITE_RE.exec(location.hash || "");
  if (!m) return false;
  try { localStorage.setItem(INVITATION_ACTIVITE_CLE, JSON.stringify({ id: m[1], code: m[2], at: Date.now() })); } catch (e) {}
  // Le code ne reste pas dans l'adresse (historique, capture d'écran).
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  reprendreInvitationActivite();
  return true;
}
function reprendreInvitationActivite() {
  var o = _lireInvitationActivite();
  var compte = typeof _compteAuthReel === "function" && _compteAuthReel();
  // Connecté : la page d'un visiteur s'en va, même si le lien n'a pas pu être gardé.
  if (compte) _fermerApercuInvitation();
  if (!o || _invitationActiviteEnCours) return false;
  // Compte présent, client pas encore prêt : on attend `passio:app-ready`, en silence.
  if (compte && (typeof supaRejoindreParCode !== "function" || !window._supaReal)) return false;
  if (!compte) {
    // Une session existe mais n'a pas encore parlé (démarrage) : on lui laisse
    // ~8 s avant de montrer la page d'un visiteur (session expirée).
    if (_aucuneSessionIci() || ++_invitationAttentesSession > 8) _ouvrirApercuInvitation(o);
    return false;
  }
  _invitationActiviteEnCours = true;
  supaRejoindreParCode(o.id, o.code).then(function (ok) {
    _invitationActiviteEnCours = false;
    if (ok === null) return;   // réseau : on garde le lien pour la prochaine fois
    _oublierInvitationActivite();
    try { if (window.tel && tel.action) tel.action("activite_privee_lien_ouvert", { v: 1, ok: ok }); } catch (e) {}
    if (!ok) { toast("Ce lien d'invitation n'est plus valable — demande-en un nouveau", "warning"); return; }
    _ouvrirActiviteDepuisNotification(o.id);
  });
  return true;
}
window.addEventListener("hashchange", function () { _capterInvitationActivite(); });
window.addEventListener("passio:app-ready", function () { if (!_capterInvitationActivite()) reprendreInvitationActivite(); });
// 2026-12-17 : le lien peut avoir quitté l'adresse avant ce script (access-gate.js
// l'a gardé), et `passio:app-ready` peut être déjà passé : on retente, borné,
// jusqu'à ce que la reprise parte ou qu'il n'y ait plus rien en attente.
(function _invitationActiviteBoot() {
  var essais = 0;
  function tenter() {
    if (!INVITATION_ACTIVITE_RE.test(location.hash || "") && !_lireInvitationActivite()) return;
    if (_capterInvitationActivite() || reprendreInvitationActivite()) return;
    if (++essais < 30) setTimeout(tenter, 1000);
  }
  // Visiteur certain (aucune session sur l'appareil) : sa page tout de suite,
  // sans passer par le Fil. Avec une session, on attend le compte.
  if (_aucuneSessionIci()) {
    var m = INVITATION_ACTIVITE_RE.exec(location.hash || "");
    var o = m ? { id: m[1], code: m[2] } : _lireInvitationActivite();
    if (o) _ouvrirApercuInvitation(o);
  }
  setTimeout(tenter, 1200);
})();

// ── La page d'une invitation privée, SANS compte (2026-12-18) ───────────────
// Benjamin : « il faut que ça ouvre direct la page de l'événement, même si la
// personne n'a pas l'app ». Les détails viennent de `apercu_invitation_activite`
// (le code du lien suffit ; ni adresse exacte, ni participants). Page enfant de
// <body>, z-index 950 : au-dessus du fil et du bandeau « Installer » (900), sous
// le formulaire de compte (10000). Contenu d'autrui : `textContent` seulement.
// ⚠️ iPhone : Apple n'ouvre jamais un lien dans l'app de l'écran d'accueil, et
// celle-ci ne partage pas sa session avec Safari. D'où « J'ai déjà l'app » : le
// lien est copié, et l'app le reprend par « Coller une invitation » (Rencontrer).
function _aucuneSessionIci() {
  if (typeof _compteAuthReel === "function" && _compteAuthReel()) return false;
  try {
    for (var i = 0; i < localStorage.length; i++) {
      if (/^sb-.+-auth-token$/.test(localStorage.key(i) || "")) return false;
    }
    return true;
  } catch (e) { return false; }
}
function _iphoneOuIpad() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || "")
    || (/Macintosh/.test(navigator.userAgent || "") && navigator.maxTouchPoints > 1);
}
function _appInstalleeOuverte() {
  try { return navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches; } catch (e) { return false; }
}
function _fermerApercuInvitation() {
  var p = document.getElementById("invitationApercu");
  if (p && p.parentNode) p.parentNode.removeChild(p);
}
function _hashInvitation(o) { return "#ic-" + o.id + "." + o.code; }
function _ouvrirApercuInvitation(o) {
  if (!document.body || o.ferme) return;
  var p = document.getElementById("invitationApercu");
  if (p && p.getAttribute("data-invitation") === o.id && p._code === o.code) return;
  _fermerApercuInvitation();
  var el = function (balise, classe, texte) {
    var n = document.createElement(balise);
    if (classe) n.className = classe;
    if (texte) n.textContent = texte;
    return n;
  };
  var bouton = function (classe, texte, action) {
    var b = el("button", classe, texte);
    b.type = "button";
    b.addEventListener("click", action);
    return b;
  };
  p = el("div", "inv-apercu");
  p.id = "invitationApercu";
  p.setAttribute("data-invitation", o.id);
  p._code = o.code;   // lien renouvelé : même activité, autre code
  p.setAttribute("role", "dialog");
  p.setAttribute("aria-label", "Invitation à une activité");
  var x = bouton("inv-apercu-x", "×", function () {
    // Fermée : plus de page au prochain chargement, mais l'invitation reste
    // gardée et reprise si la personne crée son compte.
    var garde = _lireInvitationActivite();
    if (garde && garde.id === o.id) {
      garde.ferme = true;
      try { localStorage.setItem(INVITATION_ACTIVITE_CLE, JSON.stringify(garde)); } catch (e) {}
    }
    _fermerApercuInvitation();
  });
  x.setAttribute("aria-label", "Fermer l'invitation");
  var photo = el("div", "inv-apercu-photo", "🎉");
  var corps = el("div", "inv-apercu-corps");
  var sur = el("div", "inv-apercu-sur", "🔒 Invitation privée");
  var titre = el("h1", "inv-apercu-titre", "Tu es invité·e à une activité");
  var infos = el("div", "inv-apercu-infos", "Chargement de l'invitation…");
  var texte = el("p", "inv-apercu-texte");
  var actions = el("div", "inv-apercu-actions");
  actions.appendChild(bouton("btn primary block", "Je participe", function () {
    if (window.PassioFirstRun && PassioFirstRun.allerInscription) PassioFirstRun.allerInscription("rejoindre");
  }));
  actions.appendChild(bouton("btn secondary block", "J'ai déjà un compte", function () {
    if (window.PassioFirstRun && PassioFirstRun.allerConnexion) PassioFirstRun.allerConnexion("rejoindre");
  }));
  if (!_appInstalleeOuverte()) {
    if (_iphoneOuIpad()) {
      var aide = el("p", "inv-apercu-aide");
      aide.setAttribute("role", "status");
      actions.appendChild(bouton("btn ghost block", "J'ai déjà l'app sur mon iPhone", function () {
        _copierInvitation(o).then(function (ok) {
          aide.textContent = ok
            ? "Lien copié ✅ Ouvre PASSIO depuis ton écran d'accueil, va dans Rencontrer, puis touche « Coller une invitation »."
            : "Copie le lien reçu dans ton message, ouvre PASSIO depuis ton écran d'accueil, va dans Rencontrer, puis touche « Coller une invitation ».";
        });
      }));
      actions.appendChild(aide);
    }
    // `PassioInstaller` se charge APRÈS ce script : on le lit au toucher.
    actions.appendChild(bouton("btn ghost block", "📲 Installer l'app", function () {
      // Le lien repasse dans l'adresse : « Ouvrir dans Safari » l'emporte avec lui.
      try { history.replaceState(null, "", location.pathname + location.search + _hashInvitation(o)); } catch (e) {}
      if (window.PassioInstaller) PassioInstaller.installer();
    }));
  }
  [sur, titre, infos, texte, actions].forEach(function (n) { corps.appendChild(n); });
  [x, photo, corps].forEach(function (n) { p.appendChild(n); });
  document.body.appendChild(p);
  try { if (window.tel && tel.action) tel.action("activite_privee_apercu", { v: 1 }); } catch (e) {}

  var essais = 0;
  (function lire() {
    if (!p.parentNode) return;
    var encore = function () {
      if (++essais < 60) { setTimeout(lire, 500); return; }
      infos.textContent = "Connecte-toi ou crée ton compte (gratuit) pour voir la date et le lieu.";
    };
    if (!window._supaReal || typeof supaApercuInvitation !== "function") { encore(); return; }
    supaApercuInvitation(o.id, o.code).then(function (a) {
      if (!p.parentNode) return;
      if (a === undefined) { essais = Math.max(essais, 50); encore(); return; }
      if (a === null) {
        titre.textContent = "Ce lien d'invitation n'est plus valable";
        infos.textContent = "Demande un nouveau lien à la personne qui t'a invité·e.";
        var garde = _lireInvitationActivite();
        if (garde && garde.id === o.id && garde.code === o.code) _oublierInvitationActivite();
        actions.textContent = "";
        actions.appendChild(bouton("btn primary block", "Découvrir PASSIO", _fermerApercuInvitation));
        return;
      }
      titre.textContent = a.titre || "Une activité";
      if (a.organisateur) sur.textContent = "🔒 " + a.organisateur + " t'invite";
      infos.textContent = "";
      var debut = a.debut ? supaTs(a.debut) : 0;
      if (debut) {
        infos.appendChild(el("div", "", "📅 " + new Date(debut).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
          + " à " + fmtEventDate(debut).time));
      }
      var lieu = [a.lieu, a.ville].filter(Boolean).join(", ");
      if (lieu) infos.appendChild(el("div", "", "📍 " + lieu));
      infos.appendChild(el("div", "", "🎟️ " + fmtEventPrice(a.prix)));
      texte.textContent = a.description || "";
      photo.textContent = a.emoji || "🎉";
      if (/^https:\/\//.test(a.photo || "")) {
        var img = el("img");
        img.alt = "";
        img.onload = function () { photo.textContent = ""; photo.appendChild(img); };
        img.src = typeof cdnUrl === "function" ? cdnUrl(a.photo) : a.photo;
      }
    });
  })();
}
function _copierInvitation(o) {
  try {
    return navigator.clipboard.writeText(location.origin + location.pathname + _hashInvitation(o))
      .then(function () { return true; }, function () { return false; });
  } catch (e) { return Promise.resolve(false); }
}
// Le lien reçu, collé DANS l'app installée : privé (`#ic-`) ou public.
function ouvrirInvitationCollee(texte) {
  var s = String(texte || "");
  var prive = /#ic-([\w-]{1,100})\.([0-9a-f]{64})(?![0-9a-f])/.exec(s);
  if (prive) {
    try { localStorage.setItem(INVITATION_ACTIVITE_CLE, JSON.stringify({ id: prive[1], code: prive[2], at: Date.now() })); } catch (e) {}
    reprendreInvitationActivite();
    return true;
  }
  var pub = /#irl-event-([\w-]{1,100})/.exec(s) || /:\/\/[^\s\/]+\/e\/([\w-]{1,100})/.exec(s);
  if (pub) return _ouvrirActiviteDepuisNotification(pub[1]);
  return false;
}
function collerInvitation() {
  var manuel = function () {
    openModal('<div class="modal-handle"></div><div class="modal-title">Coller une invitation</div>'
      + '<div class="modal-subtitle">Colle ici le message ou le lien que tu as reçu.</div>'
      + '<input type="text" class="input" id="invitationCollee" aria-label="Lien d\'invitation" placeholder="Lien d\'invitation" autocomplete="off"/>'
      + '<button type="button" class="btn primary block" style="margin-top:12px;" onclick="validerInvitationCollee()">Ouvrir l\'activité</button>');
  };
  // iOS n'autorise la lecture que DANS le geste, après son bouton « Coller ».
  var lu;
  try { lu = navigator.clipboard.readText(); } catch (e) { lu = null; }
  if (!lu) { manuel(); return; }
  lu.then(function (t) { if (!ouvrirInvitationCollee(t)) manuel(); }, manuel);
}
function validerInvitationCollee() {
  var champ = document.getElementById("invitationCollee");
  if (!champ) return;
  var v = champ.value;
  if (!/#ic-|#irl-event-|\/e\//.test(v)) { toast("Ce n'est pas un lien d'invitation PASSIO", "warning"); return; }
  closeModal();
  if (!ouvrirInvitationCollee(v)) toast("Ce lien est incomplet — recopie-le en entier", "warning");
}
// « Coller une invitation » n'a de sens que dans l'app installée d'un iPhone.
function _poserCollerInvitation() {
  var b = document.getElementById("irlCollerInvitation");
  if (b) b.hidden = !(_iphoneOuIpad() && _appInstalleeOuverte());
}
window.addEventListener("passio:app-ready", _poserCollerInvitation);
_poserCollerInvitation();
function _inviterParLien(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var d = fmtEventDate(ev.date);
  inviterActivite(ev, d.day + " " + d.month + " à " + _eventTimeLabel(ev));
}

// ── Inviter ses CONTACTS DU TÉLÉPHONE, qui n'ont pas encore PASSIO (2026-12-17) ──
// Demande de Benjamin : « inviter des gens à un événement qui n'ont pas l'app, et
// les pousser à la télécharger ». Le message part DU TÉLÉPHONE de la personne qui
// invite (SMS ou WhatsApp) : PASSIO ne lit pas le répertoire, ne stocke AUCUN
// numéro et n'envoie aucun SMS (RGPD : les contacts sont des tiers qui n'ont rien
// demandé ; et zéro coût). Le lien est celui du partage (`lienPartageDe`, signé
// `?inv=` : l'invité suit l'invitant à la création du compte) — ou le lien privé
// `#ic-` pour une activité privée. Le bandeau « Installer » fait le reste.
// - Android (Chrome) : sélecteur de contacts du système (`navigator.contacts`),
//   plusieurs à la fois, puis un bouton SMS et un bouton WhatsApp par contact.
// - iPhone / ordinateur : pas de sélecteur sur le Web → feuille de partage du
//   système (Messages, WhatsApp… y proposent les contacts).
// Coupure : `localStorage.passio_invite_contacts_v1 = "0"` ou
// `window.PASSIO_INVITE_CONTACTS = false`.
function _inviteContactsActif() {
  try {
    if (window.PASSIO_INVITE_CONTACTS === false) return false;
    if (localStorage.getItem("passio_invite_contacts_v1") === "0") return false;
  } catch (e) {}
  return true;
}
function _selecteurContactsDispo() {
  return !!(navigator.contacts && typeof navigator.contacts.select === "function");
}
function _blocInviterContacts(eventId) {
  if (!_inviteContactsActif()) return "";
  return '<div class="ev-invite-contacts">'
    + '<div class="ev-invite-contacts-titre">Pas encore sur PASSIO ?</div>'
    + '<div class="ev-invite-contacts-txt">Envoie-leur l\'invitation par SMS ou WhatsApp : le lien ouvre l\'activité et leur propose d\'installer l\'app.</div>'
    + '<button type="button" class="btn primary block ev-invite-contacts-btn" onclick="inviterContactsTelephone(\'' + escapeJsArg(eventId) + '\')">📱 Inviter mes contacts</button>'
    + '<div id="eventInviteContacts" class="ev-invite-contacts-liste"></div>'
    + '</div>';
}
// Numéro lisible par wa.me : chiffres seuls, indicatif international, sans « + ».
// Un 06/07… français à 10 chiffres prend +33. Vide si ce n'est pas un numéro.
function _numeroWhatsApp(tel) {
  var s = String(tel || "").replace(/[^\d+]/g, "");
  if (/^\+/.test(s)) s = s.slice(1);
  else if (/^00/.test(s)) s = s.slice(2);
  else if (/^0\d{9}$/.test(s)) s = "33" + s.slice(1);
  s = s.replace(/\D/g, "");
  return /^\d{8,15}$/.test(s) ? s : "";
}
function _numeroSms(tel) {
  var s = String(tel || "").replace(/[^\d+]/g, "");
  return /^\+?\d{6,15}$/.test(s) ? s : "";
}
// Le lien et le texte de l'invitation. Promesse de { url, texte } ou null.
function _messageInvitationContacts(ev) {
  var d = fmtEventDate(ev.date);
  var quand = d.day + " " + d.month + " à " + _eventTimeLabel(ev);
  var fabriquer = function (url) {
    return {
      url: url,
      texte: "Je t'invite ! " + (ev.title || "Une activité") + ", " + quand + _evLieuPhrase(ev)
        + ". Dis-moi si tu viens 👉 " + url
        + "\nInstalle PASSIO (gratuit) pour voir qui vient et discuter avec le groupe 😉",
    };
  };
  if (_gererInvitesPrives(ev)) {
    if (typeof supaCodeInvitationActivite !== "function") return Promise.resolve(null);
    return supaCodeInvitationActivite(ev.id, false).then(function (code) {
      return code ? fabriquer(location.origin + location.pathname + "#ic-" + ev.id + "." + code) : null;
    }, function () { return null; });
  }
  var brut = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  var url = (window.tel && tel.shareLink) ? tel.shareLink(brut, "event", ev.id, "contacts") : brut;
  if (typeof compacterLienPartage === "function") url = compacterLienPartage(url);
  return Promise.resolve(fabriquer(url));
}
function inviterContactsTelephone(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) { toast("Activité introuvable"); return; }
  if (!_selecteurContactsDispo()) {
    // iPhone, ordinateur : la feuille de partage du système (dans le geste).
    try { if (window.tel && tel.action) tel.action("activite_invite_contacts", { v: 1, voie: "partage" }); } catch (e) {}
    if (_gererInvitesPrives(ev)) { _inviterParLienPrive(eventId, false); return; }
    _inviterParLien(eventId);
    return;
  }
  // Le sélecteur s'ouvre DANS le geste (activation utilisateur exigée) ; le lien après.
  var choix;
  try { choix = navigator.contacts.select(["name", "tel"], { multiple: true }); }
  catch (e) { choix = Promise.reject(e); }
  Promise.resolve(choix).then(function (liste) {
    liste = Array.isArray(liste) ? liste : [];
    var gens = _contactsDepuisSelection(liste);
    if (!gens.length) {
      if (liste.length) toast("Aucun numéro de téléphone pour ces contacts", "warning");
      return;
    }
    try { if (window.tel && tel.action) tel.action("activite_invite_contacts", { v: 1, voie: "selecteur", n: gens.length }); } catch (e) {}
    return _messageInvitationContacts(ev).then(function (m) {
      if (!m) { toast("Lien d'invitation indisponible — réessaie", "warning"); return; }
      if (window._inviteEventId !== eventId) return;
      _peindreContactsChoisis(gens, m);
    });
  }).catch(function (e) {
    if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
    try { diagLog("inviter contacts — " + (e && e.message)); } catch (_) {}
    toast("Tes contacts ne s'ouvrent pas ici — envoie le lien", "warning");
    if (_gererInvitesPrives(ev)) _inviterParLienPrive(eventId, false); else _inviterParLien(eventId);
  });
}
// Contacts du répertoire -> [{ nom, tel }] (numéro SMS valide seulement).
function _contactsDepuisSelection(liste) {
  var gens = [];
  (Array.isArray(liste) ? liste : []).forEach(function (c) {
    var nom = String((c && c.name && c.name[0]) || "").trim().slice(0, 60);
    var numero = ((c && c.tel) || []).map(_numeroSms).filter(Boolean)[0] || "";
    if (numero) gens.push({ nom: nom || numero, tel: numero });
  });
  return gens;
}
var INVITE_CONTACTS_MAX = 50;
// Formulaire de création : le répertoire s'ouvre AVANT la publication. Les
// contacts choisis restent en mémoire dans le formulaire (jamais stockés).
function _choisirContactsCreation(ctx) {
  var choix;
  try { choix = navigator.contacts.select(["name", "tel"], { multiple: true }); }
  catch (e) { choix = Promise.reject(e); }
  Promise.resolve(choix).then(function (liste) {
    var gens = _contactsDepuisSelection(liste);
    if (!gens.length) {
      if (Array.isArray(liste) && liste.length) toast("Aucun numéro de téléphone pour ces contacts", "warning");
      return;
    }
    var deja = {};
    (ctx.contactsChoisis || []).forEach(function (g) { deja[g.tel] = 1; });
    ctx.contactsChoisis = (ctx.contactsChoisis || []).concat(gens.filter(function (g) {
      if (deja[g.tel]) return false; deja[g.tel] = 1; return true;
    })).slice(0, INVITE_CONTACTS_MAX);
    ctx.contacts = ctx.contactsChoisis.length > 0;
    try { if (window.tel && tel.action) tel.action("activite_invite_contacts_creation", { v: 2, n: ctx.contactsChoisis.length }); } catch (e) {}
    _inviteRepeindre(ctx);
  }).catch(function (e) {
    if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
    try { diagLog("contacts création — " + (e && e.message)); } catch (_) {}
    // Pas de répertoire ici : on garde l'invitation « après la publication ».
    ctx.contacts = true;
    toast("Tes contacts ne s'ouvrent pas ici — tu pourras envoyer le lien juste après la publication", "warning");
    _inviteRepeindre(ctx);
  });
}
// Après publication avec des contacts déjà choisis : la fenêtre « Inviter des
// personnes » s'ouvre avec, en tête, un SMS / WhatsApp prêt par contact.
function ouvrirContactsChoisis(ev, gens) {
  if (!ev || !ev.id || !gens || !gens.length) return false;
  var fond = document.getElementById("modalBackdrop");
  if (fond && fond.classList.contains("active")) return false;
  openEventInvite(ev.id);
  var titre = document.querySelector("#modalContent .ev-invite-contacts-titre");
  if (titre) titre.textContent = "Envoie l'invitation à tes contacts";
  var txt = document.querySelector("#modalContent .ev-invite-contacts-txt");
  if (txt) txt.textContent = "Un appui sur SMS ou WhatsApp par personne : le message est déjà écrit, avec le lien de l'activité et l'invitation à installer PASSIO.";
  var btn = document.querySelector("#modalContent .ev-invite-contacts-btn");
  if (btn) btn.textContent = "📱 Ajouter d'autres contacts";
  _messageInvitationContacts(ev).then(function (m) {
    if (!m) { toast("Lien d'invitation indisponible — réessaie", "warning"); return; }
    if (window._inviteEventId !== ev.id) return;
    _peindreContactsChoisis(gens, m);
  });
  return true;
}
// Rendu DOM (textContent) : un nom de contact n'est jamais du HTML.
function _peindreContactsChoisis(gens, m) {
  var box = document.getElementById("eventInviteContacts");
  if (!box) return;
  box.textContent = "";
  var corps = encodeURIComponent(m.texte);
  gens.forEach(function (g) {
    var ligne = document.createElement("div");
    ligne.className = "ev-invite-contact";
    var nom = document.createElement("div");
    nom.className = "ev-invite-contact-nom";
    nom.textContent = g.nom;
    ligne.appendChild(nom);
    var marquer = function (canal) {
      return function () {
        ligne.classList.add("envoye");
        nom.textContent = "✓ " + g.nom;
        try { if (window.tel && tel.action) tel.action("activite_invite_contact_envoye", { v: 1, canal: canal }); } catch (e) {}
      };
    };
    var sms = document.createElement("a");
    sms.className = "btn small primary ev-invite-contact-act";
    sms.href = "sms:" + g.tel + "?body=" + corps;
    sms.textContent = "SMS";
    sms.setAttribute("aria-label", "Inviter " + g.nom + " par SMS");
    sms.addEventListener("click", marquer("sms"));
    ligne.appendChild(sms);
    var wa = _numeroWhatsApp(g.tel);
    if (wa) {
      var w = document.createElement("a");
      w.className = "btn small ghost ev-invite-contact-act";
      w.href = "https://wa.me/" + wa + "?text=" + corps;
      w.target = "_blank";
      w.rel = "noopener";
      w.textContent = "WhatsApp";
      w.setAttribute("aria-label", "Inviter " + g.nom + " sur WhatsApp");
      w.addEventListener("click", marquer("whatsapp"));
      ligne.appendChild(w);
    }
    box.appendChild(ligne);
  });
}

function _ligneInvite(eventId, id, etat) {
  var u = (typeof userById === "function" && userById(id)) || { avatar: "#64748b", profileEmoji: "?", name: "Passionné" };
  var bouton = etat === "fait"
    ? '<span class="event-invite-fait" role="status">✓ Invité</span>'
    : etat === "attente"
      ? '<button type="button" class="btn small ghost event-invite-btn" data-invite="' + escapeHtml(id) + '" onclick="annulerInviteEvent(\'' + escapeJsArg(eventId) + '\',\'' + escapeJsArg(id) + '\')">Annuler</button>'
      : '<button type="button" class="btn small primary event-invite-btn" data-invite="' + escapeHtml(id) + '" aria-label="Inviter ' + escapeHtml(u.name || "Passionné") + '" onclick="inviteToEvent(\'' + escapeJsArg(eventId) + '\',\'' + escapeJsArg(id) + '\',this)">Inviter</button>';
  return '<div class="event-invite-row">'
    + '<div class="avatar sm" style="background:' + avatarBg(u) + ';">' + avatarInner(u) + '</div>'
    + '<div class="event-invite-nom">' + escapeHtml(u.name || "Passionné") + '</div>'
    + bouton + '</div>';
}

function _renderEventInviteList() {
  var box = document.getElementById("eventInviteList");
  if (!box) return;
  var eventId = window._inviteEventId;
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;

  var q = plierRecherche(((document.getElementById("eventInviteSearch") || {}).value || "").trim());
  var filtre = function (id) {
    if (!q) return true;
    var u = (typeof userById === "function" && userById(id)) || {};
    return plierRecherche(u.name || "").indexOf(q) > -1;
  };
  var enAttente = window._invitesEnAttente[eventId] || {};
  var ids = _eventInvitables(ev).filter(filtre);
  var faits = _eventInvitesSent(eventId).filter(function (id) { return !enAttente[id] && filtre(id); });

  var html = "";
  if (!ids.length && !faits.length) {
    html = '<div style="text-align:center;padding:16px;color:var(--muted);font-size:13px;">'
      + (q ? "Aucun résultat pour « " + escapeHtml(q) + " »" : "Abonne-toi à des passionnés pour pouvoir les inviter ici — ou envoie-leur le lien.")
      + '</div>';
  }
  html += ids.slice(0, 50).map(function (id) { return _ligneInvite(eventId, id, enAttente[id] ? "attente" : "a-faire"); }).join("");
  if (faits.length) {
    html += '<div class="event-invite-section">Déjà invités</div>'
      + faits.slice(0, 50).map(function (id) { return _ligneInvite(eventId, id, "fait"); }).join("");
  }
  box.innerHTML = html;
}

// L'invitation EST la notification (kind "event_invite" → openEventDetails),
// mémorisée localement contre le double envoi. Sans toast : l'appelant parle.
// ⚠️ supaInsertNotif échappe déjà le pseudo de l'émetteur (XSS notifications).
function _notifierInviteEvent(ev, userId, opts) {
  if (!ev || !ev.id || !userId) return;
  _rememberEventInvite(ev.id, userId);
  var notifier = function () {
    if (typeof supaInsertNotif === "function") {
      supaInsertNotif(userId, "event_invite", ev.id,
        "t'invite à <b>" + escapeHtml((ev.title || "un événement").slice(0, 60)) + "</b>");
    }
  };
  // Activité privée : l'invité doit pouvoir la LIRE avant d'être prévenu
  // (`event_invites`, sinon la notification ouvre une activité introuvable).
  // `droitDejaPose` : l'appelant vient de poser le droit de lecture de TOUS les
  // invités en un lot (`_envoyerInvitationDirecte`) — ne pas le reposer un par un.
  if (activiteEstPrivee(ev) && typeof supaInviterActivite === "function" && !(opts && opts.droitDejaPose)) {
    inviterSerieActivite(ev, [userId]).then(function (ok) {
      if (!ok) toast("L'invitation à ton activité privée n'a pas pu partir — réessaie", "warning");
      else notifier();
    });
    return;
  }
  notifier();
}

// `btn` présent = un geste à l'écran : 5 s pour annuler avant que la notification
// parte. Sans bouton (« inviter tout le monde »), l'envoi est immédiat, comme avant.
function inviteToEvent(eventId, userId, btn) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var envoyer = function () {
    if (window._invitesEnAttente[eventId]) delete window._invitesEnAttente[eventId][userId];
    _notifierInviteEvent(ev, userId);
    try { _renderEventInviteList(); } catch (e) {}
    if (_gererInvitesPrives(ev)) setTimeout(function () { _renderInvitesPrives(eventId); }, 900);
  };
  if (!btn) { envoyer(); toast("Invitation envoyée"); return; }
  window._invitesEnAttente[eventId] = window._invitesEnAttente[eventId] || {};
  window._invitesEnAttente[eventId][userId] = setTimeout(envoyer, EVENT_INVITE_ANNULER_MS);
  _renderEventInviteList();
  toast("Invitation envoyée dans 5 s — touche « Annuler » pour la retenir");
}
function annulerInviteEvent(eventId, userId) {
  var t = window._invitesEnAttente[eventId] && window._invitesEnAttente[eventId][userId];
  if (t) { clearTimeout(t); delete window._invitesEnAttente[eventId][userId]; }
  _renderEventInviteList();
  toast("Invitation annulée");
}

// Invite d'un coup tous ceux que je suis et qui ne se sont pas encore prononcés.
function inviteAllFollowingToEvent(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var ids = _eventInvitables(ev);
  if (!ids.length) { toast("Personne de nouveau à inviter"); return; }
  ids.slice(0, 30).forEach(function (id) { inviteToEvent(eventId, id, null); });
  toast(ids.length + " invitation" + (ids.length > 1 ? "s envoyées" : " envoyée"));
  _renderEventInviteList();
}

/* ============================================================================
   BADGES D'ASSIDUITE (2026-07-21)
   ----------------------------------------------------------------------------
   Mecanique de retention de Timeleft/Meetup : ce qui ramene quelqu'un a un 2e
   puis un 3e evenement, ce n'est pas la notification, c'est la PROGRESSION
   visible. Le systeme d'etoiles (RANKS) mesure deja l'activite globale ; les
   badges, eux, racontent des jalons CONCRETS et nommes (« 5 sorties », « 3 pays »).

   Entierement DERIVE de l'etat existant (aucune table, aucune colonne) :
   check-ins, evenements rejoints/crees, carnets, pays du passeport. Un badge ne
   se « gagne » donc jamais deux fois et ne peut pas se desynchroniser.
   ========================================================================== */

// Les compteurs bruts sur lesquels reposent tous les badges.
function myEngagementStats() {
  var u = (state && state.user) || {};
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";

  var evs = (typeof allEvents === "function") ? allEvents() : [];
  var joined = u.joinedEvents || [];
  var checkedIn = u.checkedInEvents || [];

  // « Sorties » = evenements rejoints DEJA PASSES (s'inscrire n'est pas y aller).
  var attended = evs.filter(function (e) {
    return e && joined.indexOf(e.id) > -1 && _eventIsOver(e);
  }).length;

  var organized = evs.filter(function (e) {
    return e && (e.organizerId === me || e.authorId === me);
  }).length;

  // Villes distinctes des evenements auxquels j'ai participe.
  var cities = {};
  evs.forEach(function (e) {
    if (e && joined.indexOf(e.id) > -1 && _eventIsOver(e) && e.city) cities[String(e.city).toLowerCase()] = 1;
  });

  // ⚠️ Le passeport de voyage a été retiré avec le Carnet de voyage (§6). Les
  // trois jalons qu'il nourrissait (voyages, kilomètres, pays) valent donc zéro
  // — ils ne sont PAS supprimés de la structure : les badges correspondants
  // restent visibles comme non acquis plutôt que de disparaître d'un profil qui
  // les affichait hier. C'est un retrait de fonctionnalité, pas une remise à
  // zéro de l'historique de quelqu'un.
  var passport = { trips: [], km: 0, countries: [] };

  return {
    attended: attended,
    checkedIn: checkedIn.length,
    organized: organized,
    cities: Object.keys(cities).length,
    trips: passport.trips.length,
    km: passport.km,
    countries: passport.countries.length,
  };
}

// Chaque badge : un palier atteint ou non. `goal` sert a afficher la progression
// (« 3/5 ») sur les badges encore verrouilles — c'est ca qui donne envie.
var PASSIO_BADGES = [
  { id: "first_out",  emoji: "\u{1F44B}", label: "Première sortie", desc: "Participer à un événement",        stat: "attended",  goal: 1 },
  { id: "regular",    emoji: "\u{1F501}", label: "Habitué·e",       desc: "5 sorties à ton actif",            stat: "attended",  goal: 5 },
  { id: "veteran",    emoji: "\u{1F3C5}", label: "Vétéran",         desc: "15 sorties à ton actif",           stat: "attended",  goal: 15 },
  { id: "reliable",   emoji: "\u{2705}",  label: "Fiable",          desc: "Pointer son arrivée 3 fois",       stat: "checkedIn", goal: 3 },
  { id: "host",       emoji: "\u{1F3AA}", label: "Organisateur",    desc: "Créer un événement",               stat: "organized", goal: 1 },
  { id: "host_pro",   emoji: "\u{1F31F}", label: "Hôte confirmé·e", desc: "Créer 5 événements",               stat: "organized", goal: 5 },
  { id: "explorer",   emoji: "\u{1F5FA}", label: "Explorateur",     desc: "Sortir dans 3 villes différentes", stat: "cities",    goal: 3 },
  { id: "traveler",   emoji: "\u{1F9F3}", label: "Voyageur",        desc: "Publier un premier voyage",        stat: "trips",     goal: 1 },
  { id: "globetrot",  emoji: "\u{1F30D}", label: "Globe-trotteur",  desc: "Traverser 3 pays",                 stat: "countries", goal: 3 },
  { id: "long_haul",  emoji: "\u{1F6E3}", label: "Grand rouleur",   desc: "Parcourir 1 000 km cumulés",       stat: "km",        goal: 1000 },
];

// Renvoie les badges enrichis de leur progression. `earned` est vrai des que le
// compteur atteint l'objectif — rien n'est stocke, donc rien ne peut deriver.
function myBadges() {
  var s = myEngagementStats();
  return PASSIO_BADGES.map(function (b) {
    var have = s[b.stat] || 0;
    return {
      id: b.id, emoji: b.emoji, label: b.label, desc: b.desc,
      have: have, goal: b.goal, earned: have >= b.goal,
      pct: Math.max(0, Math.min(100, Math.round((have / b.goal) * 100))),
    };
  });
}

function myBadgeCount() {
  return myBadges().filter(function (b) { return b.earned; }).length;
}

// Detecte les badges NOUVELLEMENT obtenus et les annonce. Appele apres les actions
// qui peuvent en debloquer un (check-in, participation, publication de voyage).
// La memoire des badges deja annonces evite de re-feter au moindre re-render.
function _announceNewBadges() {
  try {
    if (!state || !state.user) return;
    var known = state.user.badgesSeen || [];
    var fresh = myBadges().filter(function (b) {
      return b.earned && known.indexOf(b.id) === -1;
    });
    if (!fresh.length) return;
    state.user.badgesSeen = known.concat(fresh.map(function (b) { return b.id; }));
    saveState();
    fresh.forEach(function (b, i) {
      setTimeout(function () {
        if (typeof pushNotification === "function") {
          pushNotification("Badge débloqué : <b>" + escapeHtml(b.label) + "</b> — " + escapeHtml(b.desc), b.emoji);
        }
        if (typeof toast === "function") toast(b.emoji + " Badge débloqué : " + b.label);
      }, i * 900);
    });
  } catch (e) {}
}

// Marque les badges deja obtenus comme « vus » SANS les annoncer : au tout premier
// passage d'un compte existant, on ne veut pas 6 toasts d'un coup pour des jalons
// franchis il y a des mois. Appele au boot.
function _seedBadgesSeen() {
  try {
    if (!state || !state.user || state.user.badgesSeen) return;
    state.user.badgesSeen = myBadges().filter(function (b) { return b.earned; })
      .map(function (b) { return b.id; });
    saveState();
  } catch (e) {}
}

// ⚠️ `openBadgesSheet()` a été RETIRÉE le 2026-08-31 : la pastille « 🏅 N » du
// profil, son unique appelant, est partie avec le système de points. Le moteur
// de badges (`myBadges`, `_announceNewBadges`) reste : il fête un jalon par un
// toast, il n'expose plus aucun compteur. Réintroduire une visionneuse
// demanderait d'abord une porte d'entrée — sans elle, c'est du code mort.

/* ============================================================================
   IRL — RETOUR D'EXPÉRIENCE APRÈS L'ÉVÉNEMENT (2026-07-21)
   ----------------------------------------------------------------------------
   La boucle d'Eventbrite/Meetup qui manquait : un événement se terminait dans le
   silence. Une note (1-5) + un mot libre donnent à l'organisateur une raison de
   recommencer, et aux futurs inscrits un signal de qualité.

   Stockage : colonnes `rating` / `feedback` / `rated_at` de `event_attendees`
   (migration_event_feedback.sql, appliquée en prod) — une ligne existe déjà par
   participant, et sa policy UPDATE « owner » autorise déjà chacun à écrire la
   sienne. Miroir local dans state.user.eventRatings pour l'affichage hors-ligne.
   ========================================================================== */

// Ma note sur un événement (locale d'abord, c'est elle qui pilote l'UI).
function myEventRating(eventId) {
  var m = (state.user && state.user.eventRatings) || {};
  return m[eventId] || null;
}

// Qui peut noter : un participant (going/check-in) d'un événement TERMINÉ et non
// annulé. L'organisateur ne note pas son propre événement.
function _canRateEvent(ev) {
  if (!ev || !_eventIsOver(ev) || _eventIsCancelled(ev)) return false;
  if (_isMyEvent(ev)) return false;
  return myRsvp(ev.id) === "going" || _hasCheckedIn(ev);
}

function openEventFeedback(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var mine = myEventRating(eventId) || { rating: 0, feedback: "" };
  window._ratingDraft = mine.rating || 0;

  openModal(''
    + '<div class="modal-title">Ton retour</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">'
    + escapeHtml(ev.title || "") + '</div>'
    + '<div id="evRatingStars" style="display:flex;gap:6px;justify-content:center;margin-bottom:14px;">'
    + _evRatingStarsHtml(window._ratingDraft) + '</div>'
    + '<textarea class="input" id="evFeedbackText" rows="3" maxlength="500" '
    + 'placeholder="Un mot sur ce moment ? (optionnel)" style="width:100%;resize:vertical;">'
    + escapeHtml(mine.feedback || "") + '</textarea>'
    + '<button class="btn primary block" style="margin-top:12px;" '
    + 'onclick="submitEventFeedback(\'' + escapeJsArg(eventId) + '\')">Envoyer mon retour</button>'
    + (mine.rating ? '<div style="font-size:11px;color:var(--muted);text-align:center;margin-top:8px;">Tu peux modifier ton retour à tout moment.</div>' : ''));
}

function _evRatingStarsHtml(n) {
  var out = "";
  for (var i = 1; i <= 5; i++) {
    out += '<span class="ev-rating-star' + (i <= n ? " on" : "") + '" role="button" tabindex="0"'
      + ' aria-label="' + i + ' étoile' + (i > 1 ? "s" : "") + '"'
      + ' onclick="setEventRatingDraft(' + i + ')"'
      + ' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();setEventRatingDraft(' + i + ');}">'
      + (i <= n ? "★" : "☆") + '</span>';
  }
  return out;
}

function setEventRatingDraft(n) {
  window._ratingDraft = n;
  var box = document.getElementById("evRatingStars");
  if (box) box.innerHTML = _evRatingStarsHtml(n);
}

// LOT-19 (audit UX/UI du 2026-11-10, IRL-C63) : « Merci pour ton retour »
// partait AVANT `supaRateEvent`, jamais attendu — une note refusée (zéro ligne,
// réseau) était annoncée prise puis disparaissait au rechargement. Le serveur
// d'abord ; un refus garde la fenêtre ouverte et le dit.
async function submitEventFeedback(eventId) {
  var n = window._ratingDraft || 0;
  if (!n) { toast("Choisis une note d'abord"); return; }
  var txt = ((document.getElementById("evFeedbackText") || {}).value || "").trim().slice(0, 500);

  var ecrite = false;
  if (window._supaReal && typeof supaRateEvent === "function") {
    var ok = false;
    window._noteRefusMotif = null;   // jamais le motif d'un essai précédent
    try { ok = await supaRateEvent(eventId, n, txt); } catch (e) { ok = false; }
    // Un refus de la BASE (2026-11-27) se dit tel quel : réessayer n'y changerait rien.
    if (!ok) {
      var motifNote = window._noteRefusMotif || null;
      toast(motifNote === "avant_fin" ? "Tu pourras noter cette activité une fois qu'elle sera terminée"
        : motifNote === "sans_participation" ? "Seules les personnes venues (participation validée ou arrivée pointée) peuvent noter"
        : "⚠️ Retour non enregistré — réessaie", "warning");
      return;
    }
    ecrite = true;
  }
  state.user.eventRatings = state.user.eventRatings || {};
  state.user.eventRatings[eventId] = { rating: n, feedback: txt, at: Date.now() };
  saveState();
  closeModal();
  toast("Merci pour ton retour");

  // Le retour notifie l'organisateur : c'est le signal qu'il attend — une fois
  // la note ÉCRITE (SRV-02 : la base exige la note réelle ; `ecrite` ne vaut vrai
  // que sur le verdict positif de `supaRateEvent` ci-dessus).
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  var orga = ev && (ev.organizerId || ev.authorId);
  if (ev && orga && orga !== MY_UID && typeof notifierApresEcriture === "function") {
    notifierApresEcriture(ecrite, orga, "event_feedback", eventId,
      "a noté <b>" + escapeHtml((ev.title || "ton événement").slice(0, 60)) + "</b> " + n + "/5");
  }
  _refreshEventDetailIfOpen(eventId);
}

// Invite à noter : bandeau sur la fiche d'un événement terminé auquel j'ai
// participé et que je n'ai pas encore noté.
function _eventFeedbackPromptHtml(ev) {
  if (!_canRateEvent(ev)) return "";
  var mine = myEventRating(ev.id);
  if (mine) {
    return '<div class="event-feedback-done">'
      + '<span>Ton retour : ' + "★".repeat(mine.rating) + "☆".repeat(5 - mine.rating) + '</span>'
      + '<button class="btn small ghost" onclick="openEventFeedback(\'' + escapeJsArg(ev.id) + '\')">Modifier</button>'
      + '</div>';
  }
  return '<div class="event-feedback-prompt">'
    + '<div style="flex:1;min-width:0;font-size:12px;font-weight:600;">C\'était comment ?</div>'
    + '<button class="btn small primary" onclick="openEventFeedback(\'' + escapeJsArg(ev.id) + '\')">Noter</button>'
    + '</div>';
}

// Agrégat public : note moyenne d'un événement terminé (cache window._eventRatings,
// rempli par _loadEventRatings). Rien tant qu'il n'y a aucune note — une moyenne
// sur 0 avis ne veut rien dire et ferait fuir.
// ⚠️ `avg: null` N'EST PAS 0 (C-04, 2026-11-03) : sous 3 notes de participants,
// `notes_evenement` rend le NOMBRE sans la moyenne (avec 1 note, la moyenne EST
// la note de quelqu'un ; avec 2, chacun déduit celle de l'autre). Lue comme 0,
// elle peignait cinq étoiles vides et « 0 · 2 avis » — une soirée réussie
// affichée comme un fiasco. Sans moyenne publiable : le nombre seul, ni étoile
// ni chiffre (« avis » est invariable : « 1 avis », « 2 avis »).
function _eventRatingSummaryHtml(ev) {
  var agg = (window._eventRatings && window._eventRatings[ev.id]) || null;
  var nb = agg ? Number(agg.count) || 0 : 0;
  if (!agg || nb <= 0) return "";
  var moyenne = (agg.avg == null || agg.avg === "") ? NaN : Number(agg.avg);
  if (!Number.isFinite(moyenne)) {
    return '<div class="event-rating-summary">'
      + '<span style="color:var(--muted);">' + nb + " avis" + '</span>'
      + '</div>';
  }
  var avg = Math.round(moyenne * 10) / 10;
  // Bornée à 0..5 : `repeat` lève sur un compte négatif, et la fiche entière tomberait.
  var full = Math.max(0, Math.min(5, Math.round(moyenne)));
  return '<div class="event-rating-summary">'
    + '<span class="ev-rating-stars-static">' + "★".repeat(full) + "☆".repeat(5 - full) + '</span>'
    + '<b>' + String(avg).replace(".", ",") + '</b>'
    + '<span style="color:var(--muted);">· ' + nb + " avis" + '</span>'
    + '</div>';
}

// Charge les notes d'un événement depuis Supabase et re-rend la fiche si besoin.
async function _loadEventRatings(eventId) {
  if (!window._supaReal || typeof supaLoadEventRatings !== "function") return;
  var agg = await supaLoadEventRatings(eventId);
  if (!agg) return;
  window._eventRatings = window._eventRatings || {};
  window._eventRatings[eventId] = agg;
  // Identifiant dans un sélecteur : `CSS.escape` (un guillemet levait une
  // SyntaxError dans cette fonction asynchrone, et le bloc restait vide).
  var holder = document.querySelector('[data-evrating="' + ((window.CSS && CSS.escape) ? CSS.escape(String(eventId)) : String(eventId)) + '"]');
  if (holder) holder.innerHTML = _eventRatingSummaryHtml({ id: eventId });
}

// ── LES RETOURS ÉCRITS ARRIVENT À L'ORGANISATION (2026-11-27, sujet 208) ─────
// « Un mot sur ce moment ? » était bien écrit en base, puis lu par PERSONNE : la
// colonne est fermée aux comptes, et la porte prévue pour l'organisation
// (`retours_evenement`, SECURITY DEFINER, filtrée par `organise_activite`) n'était
// appelée nulle part. La personne qui notait croyait son mot transmis. Le bloc
// n'est rendu QUE pour qui gère l'activité ; la base, elle, ne rend des lignes
// qu'à l'organisation — le client ne protège rien, il n'ouvre que sa porte.
// Cache : `window._eventRetours[id]` (tableau ; absent = pas encore lu).
function _eventRetoursHtml(eventId) {
  var liste = (window._eventRetours || {})[eventId];
  if (!Array.isArray(liste) || !liste.length) return "";
  return '<div class="event-detail-section-title">Retours des participants</div>'
    + liste.map(function (r) {
      var u = userById(r.user_id) || { name: "Participant", avatar: "#8b5cf6", profileEmoji: "✨" };
      var n = Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0)));
      var texte = String(r.feedback || "").trim();
      return '<div class="event-retour" style="display:flex;gap:8px;align-items:flex-start;margin:6px 0;">'
        + '<div class="avatar sm" style="background:' + avatarBg(u) + ';flex:none;">' + avatarInner(u) + '</div>'
        + '<div style="min-width:0;flex:1;">'
        + '<div style="font-size:12px;font-weight:700;">' + escapeHtml((u.name || "Participant").split(" ")[0])
        + (n ? ' <span class="ev-rating-stars-static" aria-label="' + n + ' sur 5">' + "★".repeat(n) + "☆".repeat(5 - n) + '</span>' : '')
        + '</div>'
        + (texte ? '<div class="event-retour-texte" style="font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;">' + escapeHtml(texte) + '</div>' : '')
        + '</div></div>';
    }).join("");
}

async function _loadEventRetours(eventId) {
  if (!window._supaReal || typeof supaLoadEventRetours !== "function") return;
  var lecteur = MY_UID;
  var lignes = await supaLoadEventRetours(eventId);
  if (!lignes || MY_UID !== lecteur || window._openEventDetailId !== eventId) return;
  window._eventRetours = window._eventRetours || {};
  window._eventRetours[eventId] = lignes;
  // Les auteurs pas encore en cache : on résout leurs profils, puis on repeint.
  var inconnus = lignes.map(function (r) { return r.user_id; }).filter(function (u) { return u && !userById(u); });
  if (inconnus.length && typeof _resolveProfilesByIds === "function") {
    try { await _resolveProfilesByIds(inconnus); } catch (e) {}
    if (MY_UID !== lecteur || window._openEventDetailId !== eventId) return;
  }
  var holder = document.querySelector('[data-evretours="' + ((window.CSS && CSS.escape) ? CSS.escape(String(eventId)) : String(eventId)) + '"]');
  if (holder) holder.innerHTML = _eventRetoursHtml(eventId);
}

/* ============================================================================
   QR — GÉNÉRATEUR AUTONOME (2026-07-21)
   ----------------------------------------------------------------------------
   Le check-in par QR de Luma suppose de PRODUIRE un QR. Deux voies étaient
   fermées : un service d'images externe (la CSP prod n'autorise aucun host
   d'images tiers, et ce serait une fuite de données) et une lib CDN (même
   problème + poids). D'où cet encodeur minimal, ~150 lignes, sans dépendance.

   Portée volontairement réduite à ce dont l'app a besoin : mode OCTET, niveau de
   correction M, versions 1 à 6 (jusqu'à 106 octets) — un jeton de check-in fait
   ~40 caractères. Un contenu trop long lève une erreur explicite plutôt que de
   produire un QR silencieusement illisible.

   ⚠️ NE PAS étendre la table au-delà de la version 6 sans implémenter le bloc
   d'INFORMATION DE VERSION (18 bits près des motifs de repérage), obligatoire à
   partir de la version 7 : sans lui les modules réservés sont réutilisés pour les
   données, tout le placement se décale et le QR devient illisible (constaté en
   comparant module par module avec une implémentation de référence).

   Vérifié par ALLER-RETOUR réel : le QR produit est redécodé par BarcodeDetector
   dans le navigateur (cf. la session de vérification du 2026-07-21).
   ========================================================================== */

var _QR_EC_BLOCKS_M = {
  // version: [nb de blocs, nb de codewords de données par bloc] (niveau M).
  1: [1, 16], 2: [1, 28], 3: [1, 44], 4: [2, 32], 5: [2, 43], 6: [4, 27],
};
var _QR_EC_CODEWORDS_M = { 1: 10, 2: 16, 3: 26, 4: 18, 5: 24, 6: 16 };
var _QR_ALIGN_POS = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
};
var _QR_MAX_VERSION = 6;

// Arithmétique de Galois GF(256) — le cœur de Reed-Solomon.
var _qrExp = new Array(512), _qrLog = new Array(256);
(function () {
  var x = 1;
  for (var i = 0; i < 255; i++) { _qrExp[i] = x; _qrLog[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (var j = 255; j < 512; j++) _qrExp[j] = _qrExp[j - 255];
})();
function _qrMul(a, b) { return (a === 0 || b === 0) ? 0 : _qrExp[_qrLog[a] + _qrLog[b]]; }

// Codewords de correction d'erreur pour un bloc de données.
function _qrEcc(data, ecLen) {
  var gen = [1];
  for (var i = 0; i < ecLen; i++) {
    var next = gen.concat([0]);
    for (var j = 0; j < gen.length; j++) next[j + 1] ^= _qrMul(gen[j], _qrExp[i]);
    gen = next;
  }
  var rem = data.concat(new Array(ecLen).fill(0));
  for (var k = 0; k < data.length; k++) {
    var coef = rem[k];
    if (!coef) continue;
    for (var m = 0; m < gen.length; m++) rem[k + m] ^= _qrMul(gen[m], coef);
  }
  return rem.slice(data.length);
}

// Capacité en codewords de données (niveau M) pour une version.
function _qrDataCodewords(v) {
  var b = _QR_EC_BLOCKS_M[v], total = 0;
  for (var i = 0; i < b.length; i += 2) total += b[i] * b[i + 1];
  return total;
}

// Construit la matrice booléenne du QR. Renvoie { size, modules }.
function qrEncode(text) {
  // UTF-8 : un jeton de check-in est ASCII, mais on ne veut pas casser sur un
  // accent. TextEncoder donne le compte d'octets EXACT ; le repli manuel couvre
  // les très vieux moteurs (`unescape` est déprécié et ambigu selon l'hôte).
  var bytes = [];
  if (typeof TextEncoder !== "undefined") {
    bytes = Array.from(new TextEncoder().encode(String(text)));
  } else {
    var s = String(text);
    for (var ci = 0; ci < s.length; ci++) {
      var cp = s.charCodeAt(ci);
      if (cp < 0x80) bytes.push(cp);
      else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      else bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }

  // Plus petite version qui contient le message (4 bits de mode + longueur + data).
  var version = 0;
  for (var v = 1; v <= _QR_MAX_VERSION; v++) {
    // Le compteur de longueur tient sur 8 bits en mode octet jusqu'à la v9.
    if (4 + 8 + bytes.length * 8 <= _qrDataCodewords(v) * 8) { version = v; break; }
  }
  if (!version) throw new Error("QR : contenu trop long (" + bytes.length + " octets, max 106)");

  var size = 17 + version * 4;
  var lenBits = 8;

  // ---- flux binaire ----
  var bits = [];
  var push = function (val, n) { for (var b = n - 1; b >= 0; b--) bits.push((val >> b) & 1); };
  push(4, 4);                      // mode octet
  push(bytes.length, lenBits);
  bytes.forEach(function (b) { push(b, 8); });

  var capacity = _qrDataCodewords(version) * 8;
  push(0, Math.min(4, capacity - bits.length));      // terminateur
  while (bits.length % 8) bits.push(0);
  var pad = [0xec, 0x11], p = 0;
  while (bits.length < capacity) { push(pad[p++ % 2], 8); }

  var codewords = [];
  for (var c = 0; c < bits.length; c += 8) {
    var byte = 0;
    for (var d = 0; d < 8; d++) byte = (byte << 1) | bits[c + d];
    codewords.push(byte);
  }

  // ---- découpage en blocs + entrelacement ----
  var spec = _QR_EC_BLOCKS_M[version], ecLen = _QR_EC_CODEWORDS_M[version];
  var blocks = [], eccs = [], off = 0;
  for (var s = 0; s < spec.length; s += 2) {
    for (var n = 0; n < spec[s]; n++) {
      var blk = codewords.slice(off, off + spec[s + 1]);
      off += spec[s + 1];
      blocks.push(blk);
      eccs.push(_qrEcc(blk, ecLen));
    }
  }
  var interleaved = [];
  var maxLen = Math.max.apply(null, blocks.map(function (b) { return b.length; }));
  for (var q = 0; q < maxLen; q++) blocks.forEach(function (b) { if (q < b.length) interleaved.push(b[q]); });
  for (var r = 0; r < ecLen; r++) eccs.forEach(function (e) { interleaved.push(e[r]); });

  // ---- matrice ----
  var mod = [], reserved = [];
  for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(0)); reserved.push(new Array(size).fill(0)); }

  var setFinder = function (ox, oy) {
    for (var dy = -1; dy <= 7; dy++) for (var dx = -1; dx <= 7; dx++) {
      var x = ox + dx, y = oy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      var on = (dx >= 0 && dx <= 6 && (dy === 0 || dy === 6)) ||
               (dy >= 0 && dy <= 6 && (dx === 0 || dx === 6)) ||
               (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
      mod[y][x] = on ? 1 : 0; reserved[y][x] = 1;
    }
  };
  setFinder(0, 0); setFinder(size - 7, 0); setFinder(0, size - 7);

  // Motifs de synchronisation.
  for (var t = 8; t < size - 8; t++) {
    if (!reserved[6][t]) { mod[6][t] = (t % 2 === 0) ? 1 : 0; reserved[6][t] = 1; }
    if (!reserved[t][6]) { mod[t][6] = (t % 2 === 0) ? 1 : 0; reserved[t][6] = 1; }
  }

  // Motifs d'alignement.
  var pos = _QR_ALIGN_POS[version];
  pos.forEach(function (ay) {
    pos.forEach(function (ax) {
      if (reserved[ay] && reserved[ay][ax]) return;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var x = ax + dx, y = ay + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        mod[y][x] = (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) ? 1 : 0;
        reserved[y][x] = 1;
      }
    });
  });

  // Zones réservées au format (remplies après le masquage) + module noir fixe.
  for (var f = 0; f < 9; f++) {
    if (f !== 6) { reserved[8][f] = 1; reserved[f][8] = 1; }
  }
  reserved[8][6] = 1; reserved[6][8] = 1; reserved[8][8] = 1;
  for (var g = 0; g < 8; g++) { reserved[8][size - 1 - g] = 1; reserved[size - 1 - g][8] = 1; }
  mod[size - 8][8] = 1; reserved[size - 8][8] = 1;

  // ---- placement des données en zigzag, masque 0 appliqué à la volée ----
  var bitIdx = 0, dirUp = true;
  for (var col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;                        // la colonne de sync ne compte pas
    for (var row = 0; row < size; row++) {
      var yy = dirUp ? size - 1 - row : row;
      for (var cc = 0; cc < 2; cc++) {
        var xx = col - cc;
        if (reserved[yy][xx]) continue;
        var bit = 0;
        if (bitIdx < interleaved.length * 8) {
          bit = (interleaved[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
        }
        bitIdx++;
        if (((yy + xx) % 2) === 0) bit ^= 1;      // masque 0 : (row + col) % 2 == 0
        mod[yy][xx] = bit;
      }
    }
    dirUp = !dirUp;
  }

  // ---- information de format (niveau M = 00, masque 0) ----
  var fmt = 0x5412; // valeur pré-calculée pour EC=M, masque=0 (BCH + XOR 0x5412)
  var fbits = [];
  for (var fb = 14; fb >= 0; fb--) fbits.push((fmt >> fb) & 1);
  // Copie 1 (autour du finder haut-gauche)
  var seq1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  seq1.forEach(function (p2, i2) { mod[p2[0]][p2[1]] = fbits[i2]; });
  // Copie 2 : bits 0-6 en colonne 8 (lignes size-1 → size-7), bits 7-14 en ligne 8
  // (colonnes size-8 → size-1). ⚠️ La boucle verticale s'arrête à 7 modules, PAS 8 :
  // la 8ᵉ position (size-8, 8) est le « module noir » fixe, et l'écraser rendait le
  // QR illisible (écart constaté module par module contre une implémentation de
  // référence — c'était le seul défaut du générateur).
  for (var h = 0; h < 7; h++) mod[size - 1 - h][8] = fbits[h];
  for (var k2 = 7; k2 < 15; k2++) mod[8][size - 15 + k2] = fbits[k2];

  return { size: size, modules: mod, version: version };
}

// Rend un QR en SVG (net à toute taille, aucun canvas, insérable tel quel).
function qrSvg(text, px) {
  var q = qrEncode(text);
  var quiet = 4, total = q.size + quiet * 2;
  var rects = "";
  for (var y = 0; y < q.size; y++) {
    for (var x = 0; x < q.size; x++) {
      if (q.modules[y][x]) rects += '<rect x="' + escapeHtml((x + quiet)) + '" y="' + escapeHtml((y + quiet)) + '" width="1" height="1"/>';
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + (px || 220) + '" height="' + (px || 220) + '"'
    + ' viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR code">'
    + '<rect width="' + escapeHtml(total) + '" height="' + escapeHtml(total) + '" fill="#fff"/>'
    + '<g fill="#000">' + rects + '</g></svg>';
}

/* ============================================================================
   IRL — CHECK-IN PAR QR (2026-07-21)
   ----------------------------------------------------------------------------
   Le pointage d'arrivée de Luma. Le sens de lecture est INVERSÉ par rapport à la
   billetterie classique, et c'est délibéré :

     l'ORGANISATEUR affiche un QR à l'accueil, les PARTICIPANTS le scannent.

   Pourquoi pas l'inverse (l'orga scanne chaque participant) ? Parce que la policy
   RLS de `event_attendees` est « owner » : chacun ne peut écrire QUE sa propre
   ligne. Faire pointer les autres par l'organisateur imposerait d'ouvrir cette
   policy — un vrai risque pour un gain nul. Ici chaque participant écrit sa
   propre ligne : aucune RLS à toucher, et AUCUN scanner à embarquer (l'appareil
   photo natif du téléphone ouvre le lien tout seul).

   ⚠️ Le code n'est PAS un secret cryptographique : il est dérivé de l'id de
   l'événement, donc quelqu'un de déterminé pourrait le fabriquer. C'est assumé —
   le pointage est un confort, pas un contrôle d'accès (le chemin GPS existant
   fait déjà confiance à l'utilisateur quand la géolocalisation est refusée).
   ========================================================================== */

// Code d'accueil court et stable, dérivé de l'id de l'événement (6 caractères
// lisibles à voix haute : ni 0/O ni 1/I).
var _CHK_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function _eventCheckinCode(ev) {
  var id = String((ev && ev.id) || "");
  var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var i = 0; i < id.length; i++) {
    h1 = ((h1 ^ id.charCodeAt(i)) * 16777619) >>> 0;
    h2 = ((h2 + id.charCodeAt(i) * (i + 7)) * 2654435761) >>> 0;
  }
  var out = "";
  for (var k = 0; k < 6; k++) {
    var src = (k < 3 ? h1 : h2) >>> ((k % 3) * 5);
    out += _CHK_ALPHABET[src % _CHK_ALPHABET.length];
  }
  return out;
}

// L'URL que porte le QR : elle ouvre l'app directement sur le pointage.
function _eventCheckinUrl(ev, code) {
  var base = location.origin + location.pathname;
  return base + "#irl-checkin-" + ev.id + "-" + (code || _eventCheckinCode(ev));
}

// Vue ORGANISATEUR : le QR à afficher à l'accueil (écran de téléphone, projeté,
// ou imprimé). Le code en clair sert de repli quand un appareil photo peine.
function openEventCheckinQr(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  if (!_canManageEvent(ev)) { toast("Réservé à l'organisateur"); return; }
  // ⚠️ LE CODE VIENT DU SERVEUR (IRL-12) : un secret tiré au hasard, lisible
  // par les organisateurs seuls. Le code DÉRIVÉ de l'id public ne sert plus
  // qu'aux activités locales (aucune ligne en base).
  if (window._supaReal && typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && typeof supaEventCheckinSecret === "function") {
    _rendreCheckinQr(ev, null);
    supaEventCheckinSecret(ev.id).then(function (secret) { _rendreCheckinQr(ev, secret || _eventCheckinCode(ev)); });
    return;
  }
  _rendreCheckinQr(ev, _eventCheckinCode(ev));
}
function _rendreCheckinQr(ev, code) {
  var eventId = ev.id;
  window._checkinCodeAffiche = code || null;
  var svg;
  try {
    svg = code ? qrSvg(_eventCheckinUrl(ev, code), 240) : '<div style="font-size:12px;color:var(--muted);padding:20px;">Chargement du code…</div>';
  } catch (e) {
    // Un QR illisible serait pire que pas de QR : on assume le repli code seul.
    svg = '<div style="font-size:12px;color:var(--muted);padding:20px;">QR indisponible — utilise le code ci-dessous.</div>';
  }

  openModal(''
    + '<div class="modal-title">Accueil des participants</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">'
    + escapeHtml(ev.title || "") + '</div>'
    + '<div class="checkin-qr-frame">' + svg + '</div>'
    + '<div style="text-align:center" data-presence-total="' + escapeHtml(eventId) + '">' + _nbInscrits(ev, "checked_in") + ' sur place</div>'
    + '<div style="text-align:center;margin-top:12px;">'
    + '<div style="font-size:11px;color:var(--muted);margin-bottom:4px;">ou code à saisir</div>'
    + '<div class="checkin-code">' + escapeHtml(code || "······") + '</div>'
    + '</div>'
    + '<div style="font-size:12px;color:var(--text-dim);line-height:1.6;margin-top:14px;text-align:center;">'
    + 'Montre cet écran à l\'entrée : chacun le scanne avec son appareil photo et '
    + 'son arrivée est pointée automatiquement.</div>'
    + '<button class="btn ghost block" style="margin-top:12px;" '
    + 'onclick="_copyCheckinLink(\'' + escapeJsArg(eventId) + '\')">Copier le lien de pointage</button>');
}

function _copyCheckinLink(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var url = _eventCheckinUrl(ev, window._checkinCodeAffiche || null);
  if (window.tel && tel.shareLink) url = tel.shareLink(url, "checkin", ev.id, "clipboard");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function () { toast("Lien copié"); },
      function () { montrerLienACopier(url); });
  } else { toast("Lien : " + url); }
}

// Vue PARTICIPANT : saisie manuelle du code affiché à l'accueil (repli quand on
// n'a pas pu scanner).
function openCheckinCodeEntry(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  openModal(''
    + '<div class="modal-title">Pointer mon arrivée</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">'
    + 'Saisis le code affiché à l\'accueil de « ' + escapeHtml(ev.title || "") + ' ».</div>'
    + '<input type="text" class="input" id="checkinCodeInput" maxlength="6" autocomplete="off" '
    + 'placeholder="ABC123" style="text-transform:uppercase;letter-spacing:4px;text-align:center;font-size:20px;font-weight:800;" '
    + 'onkeypress="if(event.key===\'Enter\')submitCheckinCode(\'' + escapeJsArg(eventId) + '\')"/>'
    + '<button class="btn primary block" style="margin-top:12px;" '
    + 'onclick="submitCheckinCode(\'' + escapeJsArg(eventId) + '\')">Valider</button>');
  setTimeout(function () {
    var el = document.getElementById("checkinCodeInput");
    if (el) el.focus();
  }, 120);
}

function submitCheckinCode(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var val = ((document.getElementById("checkinCodeInput") || {}).value || "")
    .trim().toUpperCase().replace(/\s/g, "");
  if (_pointageServeur(ev)) { _pointerParCodeServeur(ev, val); return; }
  // Le code dérivé de l'identifiant n'ouvre qu'une activité de démonstration (sujet 203).
  if (ev.fromSupabase) { toast("Connecte-toi pour pointer"); return; }
  if (val !== _eventCheckinCode(ev)) { toast("Code incorrect — vérifie avec l'organisateur"); return; }
  closeModal();
  _checkInViaCode(ev);
}

// Le SERVEUR compare le code, tient la fenêtre et exige l'inscription (IRL-12).
// Le verdict est dit tel quel ; « ok » marque le pointage local.
async function _pointerParCodeServeur(ev, code) {
  if (_hasCheckedIn(ev)) { toast("Tu as déjà pointé ton arrivée"); return "deja_pointe"; }
  const etatAuScan = state, compteAuScan = MY_UID;
  var verdict = await supaPointerParCode(ev.id, code);
  if (state !== etatAuScan || MY_UID !== compteAuScan) return verdict;
  if (verdict === "ok" || verdict === "deja_pointe") {
    closeModal();
    _marquerPointeLocal(ev);
    toast(verdict === "ok" ? "Arrivée confirmée — bon moment !" : "Tu as déjà pointé ton arrivée", "success");
    _refreshEventDetailIfOpen(ev.id);
    if (verdict === "ok" && typeof _announceNewBadges === "function") _announceNewBadges();
    return verdict;
  }
  var messages = {
    code_incorrect: "Code incorrect — vérifie avec l'organisateur",
    trop_d_essais: "Trop d'essais : attends une minute avant de réessayer",
    hors_fenetre: "Le pointage n'est ouvert que de 1 h avant le début jusqu'à la fin",
    annulee: "Cette activité a été annulée",
    non_inscrit: "Inscris-toi à l'activité avant de pointer",
    liste_attente: "Tu es en liste d'attente : le pointage attend une place",
    non_connecte: "Connecte-toi pour pointer",
    introuvable: "Activité introuvable",
  };
  toast(messages[verdict] || "Impossible de confirmer ton arrivée. Scanne à nouveau le QR pour vérifier.", "warning");
  try { if (typeof diagLog === "function") diagLog("pointage " + verdict + " " + ev.id); } catch (e) {}
  return verdict;
}

// Pointage validé par code/QR : on court-circuite la vérification GPS (être
// devant le QR de l'accueil EST la preuve de présence, et c'en est une meilleure
// qu'une position à 500 m près).
function _checkInViaCode(ev) {
  if (_hasCheckedIn(ev)) { toast("Tu as déjà pointé ton arrivée"); return; }
  if (!_canCheckIn(ev)) { toast("Le pointage ouvre 1 h avant le début", "warning"); return; }
  // Chemin LOCAL (activité de démonstration) : rien ne part au serveur, et le
  // pointage n'inscrit pas (IRL-12).
  _marquerPointeLocal(ev);
  toast("Arrivée confirmée — bon moment !", "success");
  _refreshEventDetailIfOpen(ev.id);
  if (typeof _announceNewBadges === "function") _announceNewBadges();
}

// Lien profond #irl-checkin-<eventId>-<code> (celui que porte le QR).
// ⚠️ Même correctif que `#irl-event-` ci-dessus, et c'est ici qu'il compte le
// plus : ce lien est celui que porte le QR de pointage. On est physiquement
// devant l'organisateur, on scanne — et avant ce correctif, si l'application
// n'était pas prête au sondage de +1 200 ms, il ne se passait strictement rien.
var _irlCkLinkId = "";
var _irlCkLinkCode = "";
var _irlCkLinkEssais = 0;
var _irlCkLinkAttentes = 0;
var _irlCkLinkTimer = null;
var _irlCkLecture = null;
var IRL_CHECKIN_HASH_RE = /^#irl-checkin-([\w-]{1,100})-([A-Z0-9]{6})$/;
// Valable uniquement dans cet onglet pour le compte qui a scanné.
var _qrConsentement = null;
function oublierQrDeConsentement() { _qrConsentement = null; }

function suspendreQrPourConsentement() {
  const lien = IRL_CHECKIN_HASH_RE.exec(location.hash);
  if (!lien || !state || !_uidEstUnCompte()) return false;
  _qrConsentement = { id: lien[1], code: lien[2], uid: MY_UID, etat: state };
  // Un retour depuis la modale ne doit jamais rejouer automatiquement le scan.
  if (!replaceHistorySafe(history.state, "#irl")) location.replace("#irl");
  _terminerLienPointage();
  return true;
}

function reprendreQrApresConsentement(caseAccord) {
  const scan = _qrConsentement;
  oublierQrDeConsentement();
  if (!scan || scan.uid !== MY_UID || scan.etat !== state || consentementRequis() ||
      !caseAccord.isConnected || !caseAccord.closest("#modalBackdrop.active")) return false;
  openModal('<div class="modal-title" id="repriseQrAttente">Ouverture de la sortie…</div>');
  const attente = document.getElementById("repriseQrAttente");
  const toujoursIci = () => scan.uid === MY_UID && scan.etat === state && !consentementRequis()
    && attente.isConnected && !!attente.closest("#modalBackdrop.active");
  (async function () {
    let sorties;
    try { sorties = await supaLoadEvents(null, scan.id); }
    catch (e) { sorties = null; }
    if (!toujoursIci()) return;
    closeModal();
    if (!sorties || sorties.length !== 1 || sorties[0].id !== scan.id) {
      toast(sorties ? "Sortie indisponible." : "Impossible de charger la sortie. Scanne à nouveau le QR.");
      return;
    }
    fusionnerEvenementsServeur(sorties);
    openEventDetails(scan.id);
    const contenu = document.getElementById("eventDetailContent");
    const bouton = document.createElement("button");
    bouton.type = "button"; bouton.className = "btn primary block"; bouton.textContent = "Confirmer mon arrivée";
    contenu.before(bouton);
    bouton.id = "confirmerArriveeApresAccord";
    bouton.onclick = async function () {
      const ev = _findCanonicalEvent(scan.id);
      if (window._openEventDetailId !== scan.id || state !== scan.etat || MY_UID !== scan.uid ||
          consentementRequis() || !ev || !_pointageServeur(ev)) { bouton.remove(); return; }
      bouton.disabled = true;
      const verdict = await _pointerParCodeServeur(ev, scan.code);
      if (verdict === "erreur") bouton.disabled = false; else bouton.remove();
    };
    bouton.focus({ preventScroll: true });
  })();
  return true;
}

function _terminerLienPointage() {
  clearTimeout(_irlCkLinkTimer);
  _irlCkLinkTimer = null;
  _irlCkLecture = null;
  _irlCkLinkId = ""; _irlCkLinkCode = ""; _irlCkLinkEssais = 0; _irlCkLinkAttentes = 0;
}

async function _chargerSortieDuPointage(id) {
  const lecture = { hash: location.hash, etat: state, uid: MY_UID };
  _irlCkLecture = lecture;
  let sorties;
  try { sorties = await supaLoadEvents(null, id); }
  catch (e) { sorties = null; }
  if (_irlCkLecture !== lecture) return;
  if (location.hash !== lecture.hash || state !== lecture.etat || MY_UID !== lecture.uid) {
    _terminerLienPointage();
    return;
  }
  _irlCkLecture = null;
  if (!_irlLienAppPrete()) { _irlCkLinkReplanifier(); return; }
  if (sorties && sorties.length === 1 && sorties[0].id === id) {
    fusionnerEvenementsServeur(sorties);
    _openIrlCheckinFromHash();
    return;
  }
  _terminerLienPointage();
  toast(sorties ? "Activité introuvable ou supprimée" : "Impossible de charger l’activité. Scanne à nouveau le QR.");
}

function _irlCkLinkReplanifier() {
  if (_irlCkLinkTimer) return;
  _irlCkLinkTimer = setTimeout(function () {
    _irlCkLinkTimer = null;
    _openIrlCheckinFromHash();
  }, 700);
}

function _openIrlCheckinFromHash() {
  var m = IRL_CHECKIN_HASH_RE.exec(location.hash || "");
  if (!m) { _terminerLienPointage(); return false; }
  if (typeof consentementRequis === "function" && consentementRequis()) {
    if (!suspendreQrPourConsentement() && ++_irlCkLinkAttentes <= 600) _irlCkLinkReplanifier();
    planifierConsentementRequis();
    return false;
  }
  if (m[1] !== _irlCkLinkId || m[2] !== _irlCkLinkCode) {
    _terminerLienPointage();
    _irlCkLinkId = m[1]; _irlCkLinkCode = m[2];
  }
  var id = _irlCkLinkId, code = _irlCkLinkCode;
  if (!id || !code) return false;

  try {
    if (!_irlLienAppPrete()) {
      if (++_irlCkLinkAttentes <= 600) _irlCkLinkReplanifier();
      return false;
    }
    var ev = _findCanonicalEvent(id) || allEvents().find(function (e) { return e.id === id; });
    if (!ev) {
      if (window._supaReal && typeof supaLoadEvents === "function") {
        if (!_irlCkLecture) _chargerSortieDuPointage(id);
        return false;
      }
      if (++_irlCkLinkEssais <= 12) { _irlCkLinkReplanifier(); return false; }
      _terminerLienPointage();
      toast("Activité introuvable ou supprimée");
      return false;
    }
    // Même règle qu'au-dessus, et elle compte davantage ici : un id mémorisé qui
    // survivrait au pointage ferait re-pointer à chaque `hashchange` suivant.
    _terminerLienPointage();
    if (typeof goTo === "function") goTo("irl");
    openEventDetails(id);
    // Un code faux ouvre quand même la fiche — la personne est devant le bon
    // événement, elle peut pointer autrement — mais ne pointe PAS.
    if (_pointageServeur(ev)) { _pointerParCodeServeur(ev, code); return true; }
    if (ev.fromSupabase) { toast("Connecte-toi pour pointer"); return true; }
    if (code !== _eventCheckinCode(ev)) { toast("Lien de pointage invalide"); return true; }
    _checkInViaCode(ev);
    return true;
  } catch (e) {
    if (++_irlCkLinkAttentes <= 600) _irlCkLinkReplanifier();
    return false;
  }
}
window.addEventListener("hashchange", function () {
  if (!IRL_CHECKIN_HASH_RE.test(location.hash || "")) { _terminerLienPointage(); return; }
  _openIrlCheckinFromHash();
});
(function _irlCheckinDeepLinkBoot() {
  if (!/#irl-checkin-/.test(location.hash || "")) return;
  _irlCkLinkTimer = setTimeout(function () { _irlCkLinkTimer = null; _openIrlCheckinFromHash(); }, 1200);
})();
window.addEventListener("passio:app-ready", function () {
  if (!_irlCkLinkId && !/#irl-checkin-/.test(location.hash || "")) return;
  _irlCkLinkAttentes = 0; _irlCkLinkEssais = 0;
  _openIrlCheckinFromHash();
});

// rencontres:validation-organisation-v1
var RENCONTRES_VALIDATION_ORGANISATION = "rencontres:validation-organisation-v1";
// `focusUid` (optionnel) : la personne dont la demande a été touchée dans les
// notifications — elle passe en tête et ressort visuellement (2026-11-23).
async function openEventParticipantValidation(id, focusUid, origine) {
  const ev = _findCanonicalEvent(id);
  if (!ev || !_canManageEvent(ev) || !window._supaReal) return;
  const compte = MY_UID, etat = state;
  const toujoursVisible = () => MY_UID === compte && state === etat &&
    (!origine || (origine.isConnected && origine.closest("#modalBackdrop.active")));
  let r;
  try { r = await supa.rpc("participants_validation", { p_event_id: id }); }
  catch (e) { if (toujoursVisible()) toast("Liste indisponible — réessaie"); return; }
  if (!toujoursVisible()) return;
  if (r.error) { toast("Liste indisponible — réessaie"); return; }
  let lignes = (r.data || []).filter(a => a.user_id !== MY_UID && a.rsvp !== "declined");
  // Les noms : un participant jamais croisé ici s'affichait « Participant ».
  try {
    const inconnus = lignes.map(a => a.user_id).filter(u => !(userById(u) || {}).name);
    if (inconnus.length && typeof _resolveProfilesByIds === "function") await _resolveProfilesByIds(inconnus);
  } catch (e) { try { diagLog("validation : noms — " + (e && e.message)); } catch (_) {} }
  if (!toujoursVisible()) return;
  const rang = a => (a.user_id === focusUid ? 0 : (a.rsvp === "going" && !a.valide ? 1 : 2));
  lignes = lignes.slice().sort((x, y) => rang(x) - rang(y));
  const nbAttente = lignes.filter(a => a.rsvp === "going" && !a.valide).length;
  // Le compte lu ici EST celui de la base : la pastille de la carte et le bouton
  // de la fiche le reprennent (2026-11-27, ergonomie a).
  _poserDemandesAValider(id, nbAttente, compte);
  const ligneHtml = a => {
    const u = userById(a.user_id) || {};
    const enAttente = a.rsvp === "going" && !a.valide;
    const differe = _retraitParticipantEnAttente(id, a.user_id);
    const statut = differe ? "Retrait dans quelques secondes…" : a.valide ? "Validé·e" : (enAttente ? "Demande en attente" : (a.rsvp === "waitlist" ? "Liste d’attente" : "Intéressé·e"));
    return '<div class="ev-valid-row" data-uid="' + escapeHtml(a.user_id) + '" style="display:flex;align-items:center;gap:10px;padding:12px;border-radius:14px;margin-top:8px;'
      + (a.user_id === focusUid ? 'background:rgba(124,58,237,.08);border:1px solid rgba(124,58,237,.35);' : 'border:1px solid var(--border);') + '">'
      + '<div style="flex:1;min-width:0;cursor:pointer" onclick="closeModal();openUserProfile(' + "'" + escapeJsArg(a.user_id) + "'" + ')">'
      + '<div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHtml(u.name || "Participant") + '</div>'
      + '<div style="font-size:12px;color:' + (enAttente ? 'var(--accent,#7c3aed)' : 'var(--muted)') + '">' + statut + '</div></div>'
      + (differe
        ? '<button class="btn small ghost ev-valid-annuler" data-retrait-annuler="' + escapeHtml(a.user_id) + '" onclick="annulerRetraitParticipant(\'' + escapeJsArg(id) + '\',\'' + escapeJsArg(a.user_id) + '\')">Annuler</button>'
        : (enAttente ? '<button class="btn small primary" onclick="validerEventParticipant(\'' + escapeJsArg(id) + '\',\'' + escapeJsArg(a.user_id) + '\',true)">Valider</button>' : '')
          + '<button class="btn small ghost" data-retrait="' + escapeHtml(a.user_id) + '" onclick="retirerParticipantDiffere(\'' + escapeJsArg(id) + '\',\'' + escapeJsArg(a.user_id) + '\',' + (enAttente ? 'true' : 'false') + ')">' + (enAttente ? 'Refuser' : 'Retirer') + '</button>')
      + '</div>';
  };
  openModal('<div class="modal-handle"></div><div class="modal-title" data-validation-ev="' + escapeHtml(id) + '">Participants</div>'
    + '<div class="modal-subtitle">' + escapeHtml(ev.title || "") + (nbAttente ? ' · ' + nbAttente + ' demande' + (nbAttente > 1 ? 's' : '') + ' en attente' : '') + '</div>'
    + '<div style="font-size:13px;color:var(--muted);margin-top:4px">Valider ouvre l’adresse, le contact et la discussion. Retirer ferme ces accès.</div>'
    + lignes.map(ligneHtml).join("")
    + (lignes.length ? '' : '<p style="color:var(--muted);margin-top:12px">Aucune demande en cours.</p>')
    + '<button class="btn secondary block" style="margin-top:14px" onclick="closeModal()">Fermer</button>');
}
async function validerEventParticipant(id, uid, accepter, rouvrir) {
  try {
    const r = await supa.rpc("valider_participant", { p_event_id: id, p_user_id: uid, p_accepter: accepter });
    if (r.error || r.data !== true) {
      toast("Modification non confirmée — réessaie");
      if (rouvrir === false && _validationOuverte(id)) await openEventParticipantValidation(id, uid);
      return false;
    }
    if (accepter) _pousserPushNotif(uid, "event_accepted", "", id);
    toast(accepter ? "Participation validée" : "Participant retiré");
    // La notification correspondante ne repropose plus ses boutons.
    try {
      (state.notifications || []).forEach(function (n) {
        if (n && n.kind === "event_join" && n.refId === id && n.fromId === uid && typeof _demandeAbonnementTraitee === "function")
          _demandeAbonnementTraitee(n.id, accepter ? "validée" : "refusée");
      });
    } catch (e) {}
    // Un retrait DIFFÉRÉ (5 s) se règle peut-être fenêtre fermée : on ne la
    // rouvre pas par-dessus ce que la personne fait maintenant.
    if (rouvrir !== false || _validationOuverte(id)) await openEventParticipantValidation(id, uid);
    else rafraichirDemandesAValider(id, true);
    // Les compteurs (`confirmes`) viennent de changer en base : on les relit,
    // sinon la fiche gardait la personne validée « en attente » jusqu'au
    // prochain chargement (contre-revue du 2026-12-01, P2).
    if (typeof _relireComptesSortie === "function") _relireComptesSortie(id);
    return true;
  } catch (e) { toast("Modification non confirmée — réessaie"); return false; }
}
async function _relireComptesSortie(id) {
  if (!window._supaReal || typeof supaLireParticipants !== "function") return;
  const compte = MY_UID, etat = state;
  try {
    const lu = await supaLireParticipants([id], "validation participants");
    if (MY_UID !== compte || state !== etat || !lu || !lu.comptesLus) return;
    const c = lu.countsByEvent ? lu.countsByEvent[id] : null;
    if (!c) return;
    for (const copie of _copiesSortieOrganisation(id)) copie.counts = Object.assign({}, copie.counts || {}, c);
    saveState();
    _patchEventCardJoin(id);
    _refreshEventDetailIfOpen(id);
  } catch (e) { try { diagLog("validation : relecture des compteurs — " + (e && e.message)); } catch (_) {} }
}

// ── RETIRER / REFUSER : 5 S POUR ANNULER (2026-11-27, ergonomie c) ──────────
// « Retirer » agissait au premier appui : un doigt qui glisse sur la mauvaise
// ligne fermait l'adresse, le contact et la discussion à quelqu'un. Même
// mécanique que l'invitation (`inviteToEvent`, EVENT_INVITE_ANNULER_MS) : la
// ligne dit « Retrait dans quelques secondes… », son bouton devient « Annuler »,
// et l'écriture ne part qu'au bout du délai. La base reste seule juge du verdict.
window._retraitsParticipantsEnAttente = window._retraitsParticipantsEnAttente || {};
function _retraitParticipantEnAttente(id, uid) {
  return !!window._retraitsParticipantsEnAttente[id + "|" + uid];
}
function _validationOuverte(id) {
  const t = document.querySelector("#modalBackdrop.active [data-validation-ev]");
  return !!t && t.getAttribute("data-validation-ev") === id;
}
function retirerParticipantDiffere(id, uid, demande) {
  const cle = id + "|" + uid;
  if (window._retraitsParticipantsEnAttente[cle]) return;
  const compte = MY_UID;
  window._retraitsParticipantsEnAttente[cle] = setTimeout(function () {
    delete window._retraitsParticipantsEnAttente[cle];
    if (MY_UID !== compte) return;
    validerEventParticipant(id, uid, false, false);
  }, EVENT_INVITE_ANNULER_MS);
  _repeindreLigneValidation(id, uid);
  toast((demande ? "Demande refusée" : "Participant retiré") + " dans 5 s — touche « Annuler » pour la retenir");
}
function annulerRetraitParticipant(id, uid) {
  const cle = id + "|" + uid;
  const t = window._retraitsParticipantsEnAttente[cle];
  if (t) { clearTimeout(t); delete window._retraitsParticipantsEnAttente[cle]; }
  toast("Retrait annulé");
  if (_validationOuverte(id)) openEventParticipantValidation(id, uid);
}
// La ligne seule change (pas de relecture serveur pour un geste encore réversible).
function _repeindreLigneValidation(id, uid) {
  if (!_validationOuverte(id)) return;
  const sel = '#modalBackdrop.active .ev-valid-row[data-uid="' + (window.CSS && CSS.escape ? CSS.escape(uid) : uid) + '"]';
  const l = document.querySelector(sel);
  if (!l) return;
  const st = l.querySelector("div > div:nth-child(2)");
  if (st) st.textContent = "Retrait dans quelques secondes…";
  l.querySelectorAll(":scope > button").forEach(function (b) { b.remove(); });
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn small ghost ev-valid-annuler";
  b.setAttribute("data-retrait-annuler", uid);
  b.textContent = "Annuler";
  b.addEventListener("click", function () { annulerRetraitParticipant(id, uid); });
  l.appendChild(b);
  try { b.focus({ preventScroll: true }); } catch (e) {}
}

// ── DEMANDES À VALIDER, VUES PAR L'ORGANISATION (2026-11-27, ergonomie a) ───
// Une demande de participation n'apparaissait ni sur la carte, ni sur la fiche,
// ni dans « Gérer » : l'organisation l'apprenait par la cloche, ou jamais. Le
// NOMBRE vient de la base (`participants_validation`, la même lecture que la
// fenêtre « Participants », paginée par `_lireFileOrganisation`) — jamais
// déduit des listes locales, qui ne savent pas ce qui est validé. Une lecture par
// activité que JE gère, à venir, au plus une par minute ; inconnu = rien affiché.
const DEMANDES_A_VALIDER_TTL_MS = 60000;
const _demandesAValiderCache = {};
function _cleDemandes(id, compte) { return String(compte || "") + "|" + id; }
function demandesAValider(id) {
  const c = _demandesAValiderCache[_cleDemandes(id, MY_UID)];
  return c && typeof c.n === "number" ? c.n : null;
}
function _poserDemandesAValider(id, n, compte) {
  if (compte !== MY_UID || typeof n !== "number") return;
  const cle = _cleDemandes(id, compte);
  const c = _demandesAValiderCache[cle] || (_demandesAValiderCache[cle] = {});
  const avant = c.n;
  c.n = n; c.t = Date.now();
  if (avant !== n) _signalerDemandesAValider(id);
}
function _demandesLisibles(ev) {
  return !!(ev && window._supaReal && ev.fromSupabase && _canManageEvent(ev) && !_eventIsCancelled(ev) && !_eventIsOver(ev));
}
function rafraichirDemandesAValider(id, force) {
  const ev = _findCanonicalEvent(id);
  if (!_demandesLisibles(ev)) return Promise.resolve(null);
  const compte = MY_UID, etat = state;
  const cle = _cleDemandes(id, compte);
  const c = _demandesAValiderCache[cle] || (_demandesAValiderCache[cle] = {});
  if (c.enVol) return c.enVol;
  if (!force && c.t && Date.now() - c.t < DEMANDES_A_VALIDER_TTL_MS) return Promise.resolve(c.n);
  c.t = Date.now();   // même un échec attend la minute suivante : pas de rafale de relectures
  c.enVol = _lireFileOrganisation(id).then(function (lignes) {
    if (MY_UID !== compte || state !== etat) return null;
    const n = lignes.filter(function (a) { return a.user_id !== compte && a.rsvp === "going" && !a.valide; }).length;
    _poserDemandesAValider(id, n, compte);
    return n;
  }, function () {
    try { if (typeof diagLog === "function") diagLog("demandes à valider : lecture KO"); } catch (_) {}
    return null;
  }).then(function (n) { c.enVol = null; return n; });
  return c.enVol;
}
// Les surfaces qui montrent le nombre le relisent ici (aucune ne le recalcule).
function _signalerDemandesAValider(id) {
  try { if (window.PassioUIV4A2 && typeof PassioUIV4A2.refresh === "function") PassioUIV4A2.refresh(); } catch (e) {}
  try { if (window._openEventDetailId === id && window.PassioUIV4B && typeof PassioUIV4B.refresh === "function") PassioUIV4B.refresh(); } catch (e) {}
  const b = document.querySelector('#modalBackdrop.active [data-gerer-demandes="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  if (b) _peindreBoutonDemandes(b, demandesAValider(id));
}
function texteDemandesAValider(n) {
  return n + " demande" + (n > 1 ? "s" : "") + " à valider";
}
function _peindreBoutonDemandes(b, n) {
  b.hidden = !(n > 0);
  if (n > 0) b.textContent = texteDemandesAValider(n);
}
