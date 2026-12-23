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

