// Projection pour le pilotage. La colonne passions sert aussi de sauvegarde :
// comme passionsPubliques() dans l'app, ignorer archives et entrées par défaut.
export function profilVisite(profil, compte) {
  if (!compte) return null;
  const creation = typeof compte.created_at === "string" ? Date.parse(compte.created_at) : NaN;
  const inscritLe = Number.isFinite(creation) ? new Date(creation).toISOString() : null;
  const visibilite = profil?.is_private === true ? "prive" : profil?.is_private === false ? "public" : null;
  const passions = [];
  if (visibilite === "public" && Array.isArray(profil.passions)) {
    for (const p of profil.passions) {
      if (!p?.id || p.archived || p._parDefaut || typeof p.label !== "string") continue;
      const label = p.label.replace(/[<>\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
      if (label && !passions.includes(label)) passions.push(label);
      if (passions.length === 3) break;
    }
  }
  return { inscritLe, visibilite, passions };
}
