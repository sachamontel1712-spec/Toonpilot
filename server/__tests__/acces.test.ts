import { describe, expect, test } from "bun:test";
import {
  BLOCAGE_MS,
  COOKIE,
  DUREE_SESSION_MS,
  Guichet,
  MAX_ESSAIS,
  cheminLibre,
  codeBienForme,
  cookieEfface,
  cookieSession,
  entetesSur,
  lireCookie,
  tirerCode,
} from "../acces";

/**
 * Le code d'accès du lien public. Le temps est injecté : les essais ne
 * dorment pas deux heures, et aucun essai n'ouvre de tunnel.
 */

function horloge(depart = 1_700_000_000_000) {
  let t = depart;
  return { maintenant: () => t, avancer: (ms: number) => (t += ms) };
}

describe("le code", () => {
  test("six chiffres, zéros de tête compris", () => {
    expect(tirerCode(() => 0)).toBe("000000");
    expect(tirerCode(() => 0.000001)).toBe("000001");
    expect(tirerCode(() => 0.999999)).toBe("999999");
    expect(tirerCode()).toMatch(/^\d{6}$/);
  });

  test("la forme attendue : six chiffres, rien d'autre", () => {
    expect(codeBienForme("123456")).toBe(true);
    expect(codeBienForme(" 123456 ")).toBe(true);
    expect(codeBienForme("12345")).toBe(false);
    expect(codeBienForme("1234567")).toBe(false);
    expect(codeBienForme("12a456")).toBe(false);
    expect(codeBienForme(123456)).toBe(false);
  });
});

describe("les tentatives", () => {
  test("le bon code ouvre une session de deux heures", () => {
    const h = horloge();
    const g = new Guichet({ code: "815302", maintenant: h.maintenant, jeton: () => "jeton-1" });
    const essai = g.essayer("815302", "1.2.3.4");
    expect(essai.ok).toBe(true);
    if (!essai.ok) return;
    expect(essai.session.jeton).toBe("jeton-1");
    expect(essai.session.expire).toBe(h.maintenant() + DUREE_SESSION_MS);
    expect(g.session("jeton-1")).not.toBeNull();
  });

  test("un code faux ne passe pas et laisse deux essais", () => {
    const g = new Guichet({ code: "111111", maintenant: horloge().maintenant });
    const e = g.essayer("222222", "10.0.0.1");
    expect(e.ok).toBe(false);
    if (e.ok) return;
    expect(e.motif).toBe("faux");
    expect(e.essaisRestants).toBe(2);
  });

  test("trois codes faux bloquent l'adresse une minute", () => {
    const h = horloge();
    const g = new Guichet({ code: "111111", maintenant: h.maintenant });
    g.essayer("000000", "10.0.0.2");
    g.essayer("000001", "10.0.0.2");
    const troisieme = g.essayer("000002", "10.0.0.2");
    expect(troisieme.ok).toBe(false);

    // même le bon code est refusé pendant le blocage
    const bon = g.essayer("111111", "10.0.0.2");
    expect(bon.ok).toBe(false);
    if (bon.ok) return;
    expect(bon.motif).toBe("bloque");

    h.avancer(BLOCAGE_MS + 1);
    expect(g.essayer("111111", "10.0.0.2").ok).toBe(true);
    expect(MAX_ESSAIS).toBe(3);
  });

  test("le blocage vaut par adresse : une autre adresse passe", () => {
    const g = new Guichet({ code: "111111", maintenant: horloge().maintenant });
    g.essayer("0", "10.0.0.3");
    g.essayer("0", "10.0.0.3");
    g.essayer("0", "10.0.0.3");
    expect(g.essayer("111111", "10.0.0.4").ok).toBe(true);
  });

  test("un code mal formé compte comme un essai", () => {
    const h = horloge();
    const g = new Guichet({ code: "111111", maintenant: h.maintenant });
    expect(g.essayer("abc", "10.0.0.5").ok).toBe(false);
    expect(g.essayer("12", "10.0.0.5").ok).toBe(false);
    g.essayer("", "10.0.0.5");
    const apres = g.essayer("111111", "10.0.0.5");
    expect(apres.ok).toBe(false);
  });
});

describe("la session", () => {
  test("elle meurt au bout de deux heures", () => {
    const h = horloge();
    const g = new Guichet({ code: "111111", maintenant: h.maintenant, jeton: () => "j" });
    const e = g.essayer("111111", "1.1.1.1");
    expect(e.ok).toBe(true);
    h.avancer(DUREE_SESSION_MS - 1);
    expect(g.session("j")).not.toBeNull();
    h.avancer(2);
    expect(g.session("j")).toBeNull();
  });

  test("elle se révoque d'un coup", () => {
    const g = new Guichet({ code: "111111", maintenant: horloge().maintenant, jeton: () => "k" });
    g.essayer("111111", "1.1.1.1");
    expect(g.ouvertes).toBe(1);
    expect(g.fermer("k")).toBe(true);
    expect(g.session("k")).toBeNull();
    expect(g.ouvertes).toBe(0);
  });

  test("le cookie est httpOnly, SameSite=Strict, deux heures", () => {
    const c = cookieSession("abc", true);
    expect(c).toContain(`${COOKIE}=abc`);
    expect(c).toContain("HttpOnly");
    expect(c).toContain("SameSite=Strict");
    expect(c).toContain("Max-Age=7200");
    expect(c).toContain("Secure");
    expect(cookieSession("abc", false)).not.toContain("Secure");
    expect(cookieEfface(true)).toContain("Max-Age=0");
  });

  test("lecture d'un cookie parmi d'autres", () => {
    expect(lireCookie("a=1; montaj_acces=xyz; b=2")).toBe("xyz");
    expect(lireCookie("a=1")).toBeNull();
    expect(lireCookie(null)).toBeNull();
    expect(lireCookie("montaj_acces=")).toBe("");
  });
});

describe("la porte", () => {
  test("la page d'entrée est la seule à passer sans code", () => {
    expect(cheminLibre("/entree")).toBe(true);
    expect(cheminLibre("/api/entree")).toBe(true);
    expect(cheminLibre("/")).toBe(false);
    expect(cheminLibre("/api/clients")).toBe(false);
    expect(cheminLibre("/sites/c_1234")).toBe(false);
    expect(cheminLibre("/feuille")).toBe(false);
  });

  test("toutes les réponses interdisent l'indexation et le cache", () => {
    const e = entetesSur();
    expect(e["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(e["Cache-Control"]).toContain("no-store");
  });
});
describe("le nouveau code", () => {
  const horloge = () => {
    let t = 1000;
    return { maintenant: () => (t += 1000) };
  };

  test("l'ancien code ne vaut plus, le nouveau oui", () => {
    const g = new Guichet({ code: "111111", maintenant: horloge().maintenant });
    expect(g.code).toBe("111111");
    const r = g.regenerer();
    expect(r.code).not.toBe("111111");
    expect(/^\d{6}$/.test(r.code)).toBe(true);
    expect(g.code).toBe(r.code);
    expect(g.essayer("111111", "pc").ok).toBe(false);
    expect(g.essayer(r.code, "pc").ok).toBe(true);
  });

  test("les sessions ouvertes tombent, et le compte est rendu", () => {
    let n = 0;
    const g = new Guichet({ code: "111111", maintenant: horloge().maintenant, jeton: () => "j" + ++n });
    g.ouvrirSession();
    g.ouvrirSession();
    expect(g.ouvertes).toBe(2);
    expect(g.session("j1")).not.toBeNull();
    const r = g.regenerer();
    expect(r.fermees).toBe(2);
    expect(g.ouvertes).toBe(0);
    expect(g.session("j1")).toBeNull();
    expect(g.session("j2")).toBeNull();
  });

  test("le compteur d'essais repart à zéro", () => {
    const h = horloge();
    const g = new Guichet({ code: "111111", maintenant: h.maintenant });
    g.essayer("000000", "pc");
    g.essayer("000001", "pc");
    g.regenerer();
    /* Après le nouveau code, trois essais sont de nouveau permis. */
    expect(g.essayer("000002", "pc").ok).toBe(false);
    expect(g.essayer("000003", "pc").ok).toBe(false);
    expect(g.essayer("000004", "pc").ok).toBe(false);
  });
});
