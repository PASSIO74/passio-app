/**
 * Le niveau d'authentification porté par un jeton DÉJÀ VALIDÉ par `auth.getUser()`
 * (cette fonction ne vérifie aucune signature). Illisible = aucun niveau.
 */
export function aalDuJeton(enTeteAuthorization) {
  try {
    const charge = String(enTeteAuthorization || "").split(".")[1] || "";
    const texte = atob(charge.replace(/-/g, "+").replace(/_/g, "/"));
    const aal = JSON.parse(texte).aal;
    return typeof aal === "string" ? aal : null;
  } catch (_e) { return null; }
}
