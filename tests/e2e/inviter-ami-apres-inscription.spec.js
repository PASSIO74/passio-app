// « Viens avec un ami » après s'être inscrit (2026-11-30) + navigation avant boot.
//
// ① une activité publique du serveur : le bandeau se pose, le titre est échappé ;
// ② une fois par activité, jamais une relance ;
// ③ jamais sur une activité privée, locale, annulée, la sienne, sous coupure,
//    ni quand le bandeau des rappels est déjà là ;
// ④ « Inviter un ami » part du CLIC, par `inviterActivite`, et ferme le bandeau ;
// ⑤ un toucher de navigation avant la fin de `boot()` (state nul) ne lève plus —
//    « Cannot read properties of null (reading 'currentMood') », prod 2026-11-30.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

function activite(page, extra) {
  return page.evaluate((x) => {
    localStorage.removeItem("passio_inviter_ami_vus_v1");
    return Object.assign({
      id: "ev_ami_" + Math.random().toString(36).slice(2, 8),
      title: "Sortie <img src=x onerror=window._xss=1> photo",
      date: Date.now() + 3 * 86400e3,
      city: "Lyon",
      fromSupabase: true,
      organizerId: "quelqu_un_dautre",
      status: "active",
    }, x || {});
  }, extra);
}

test.describe("Inviter un ami après s'être inscrit", () => {
  test("① activité publique du serveur : le bandeau se pose, le titre est échappé", async ({ page }) => {
    await bootOnboarded(page);
    const ev = await activite(page);
    const r = await page.evaluate((e) => {
      const ok = proposerInviterAmi(e);
      const b = document.getElementById("bandeauInviterAmi");
      return { ok, texte: b && b.textContent, img: !!(b && b.querySelector("img")), xss: !!window._xss };
    }, ev);
    expect(r.ok).toBe(true);
    expect(r.texte).toContain("Tu y vas avec quelqu'un ?");
    expect(r.texte).toContain("<img src=x");
    expect(r.img).toBe(false);
    expect(r.xss).toBe(false);
  });

  test("② une fois par activité", async ({ page }) => {
    await bootOnboarded(page);
    const ev = await activite(page);
    const r = await page.evaluate((e) => {
      const a = proposerInviterAmi(e);
      document.getElementById("bandeauInviterAmi").remove();
      const b = proposerInviterAmi(e);
      return { a, b, present: !!document.getElementById("bandeauInviterAmi") };
    }, ev);
    expect(r).toEqual({ a: true, b: false, present: false });
  });

  test("③ jamais : privée, locale, annulée, la mienne, coupure, rappels déjà proposés", async ({ page }) => {
    await bootOnboarded(page);
    const base = await activite(page);
    const r = await page.evaluate((e) => {
      const essai = (x, avant) => {
        localStorage.removeItem("passio_inviter_ami_vus_v1");
        if (avant) avant();
        const ok = proposerInviterAmi(Object.assign({}, e, x, { id: e.id + Math.random() }));
        const b = document.getElementById("bandeauInviterAmi"); if (b) b.remove();
        return ok;
      };
      const out = {
        privee: essai({ visibilite: "privee" }),
        locale: essai({ fromSupabase: false }),
        annulee: essai({ status: "cancelled" }),
        mienne: essai({ organizerId: MY_UID }),
      };
      out.coupure = essai({}, () => localStorage.setItem("passio_invite_apres_inscription_v1", "0"));
      localStorage.removeItem("passio_invite_apres_inscription_v1");
      out.rappels = essai({}, () => {
        const d = document.createElement("div"); d.id = "bandeauRappels"; document.body.appendChild(d);
      });
      document.getElementById("bandeauRappels").remove();
      out.temoin = essai({});
      return out;
    }, base);
    expect(r).toEqual({ privee: false, locale: false, annulee: false, mienne: false, coupure: false, rappels: false, temoin: true });
  });

  test("④ « Inviter un ami » passe par inviterActivite et ferme le bandeau", async ({ page }) => {
    await bootOnboarded(page);
    const ev = await activite(page);
    await page.evaluate((e) => {
      window._invite = null;
      window.inviterActivite = (x, quand) => { window._invite = { id: x.id, quand }; };
      proposerInviterAmi(e);
    }, ev);
    await page.locator("#_inviterAmiBtn").click();
    const r = await page.evaluate(() => ({ invite: window._invite, present: !!document.getElementById("bandeauInviterAmi") }));
    expect(r.invite && r.invite.id).toBe(ev.id);
    expect(r.present).toBe(false);
  });

  test("⑤ goTo avant la fin du démarrage (state nul) ne lève pas", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      const sauve = state;
      state = null;
      const erreurs = [];
      for (const ecran of ["feed", "profiles", "explore", "irl", "messages"]) {
        try { goTo(ecran); } catch (e) { erreurs.push(ecran + " : " + e.message); }
      }
      state = sauve;
      goTo("feed");
      return erreurs;
    });
    expect(r).toEqual([]);
  });
});
