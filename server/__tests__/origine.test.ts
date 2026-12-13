import { describe, expect, test } from "bun:test";
import { estHttps, estLocal } from "../acces";
import { verdictEcriture, messageRefus, hoteDuTunnel, estEcriture } from "../origine";

/**
 * La règle d'origine des écritures : même hôte que Host, et hôte connu du
 * processus. Le tunnel ouvert par l'app fait partie des hôtes connus ; un autre
 * site, une origine absente ou « null » sont refusés.
 */

const PORT = 4399;
const TUNNEL = "https://essai-origine.trycloudflare.com";
const options = { port: PORT, adresseTunnel: TUNNEL };

function entetes(paires: Record<string, string>): Headers {
  const h = new Headers();
  for (const [cle, valeur] of Object.entries(paires)) h.set(cle, valeur);
  return h;
}

function requete(entete: Record<string, string>, ip = "127.0.0.1"): Request {
  return new Request(`http://127.0.0.1:${PORT}/api/settings`, { method: "POST", headers: entete });
  // l'ip est passée à part : estLocal la reçoit du serveur
}

describe("la garde d'origine des écritures", () => {
  test("depuis 127.0.0.1 : accepté", () => {
    const v = verdictEcriture(
      entetes({ host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}` }),
      options,
    );
    expect(v).toEqual({ ok: true });
  });

  test("depuis localhost : accepté", () => {
    const v = verdictEcriture(
      entetes({ host: `localhost:${PORT}`, origin: `http://localhost:${PORT}` }),
      options,
    );
    expect(v.ok).toBe(true);
  });

  test("depuis le tunnel, avec code : l'origine passe la garde", () => {
    const v = verdictEcriture(
      entetes({ host: "essai-origine.trycloudflare.com", origin: TUNNEL }),
      options,
    );
    expect(v.ok).toBe(true);
  });

  test("depuis le tunnel fermé : l'hôte n'est plus connu, refusé", () => {
    const v = verdictEcriture(
      entetes({ host: "essai-origine.trycloudflare.com", origin: TUNNEL }),
      { port: PORT, adresseTunnel: "" },
    );
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motif).toBe("hote-inconnu");
  });

  test("un autre site est refusé", () => {
    const v = verdictEcriture(
      entetes({ host: `127.0.0.1:${PORT}`, origin: "https://exemple.fr" }),
      options,
    );
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motif).toBe("hote-different");
  });

  test("une origine absente est refusée", () => {
    const v = verdictEcriture(entetes({ host: `127.0.0.1:${PORT}` }), options);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motif).toBe("origine-absente");
  });

  test("une origine « null » est refusée", () => {
    const v = verdictEcriture(
      entetes({ host: `127.0.0.1:${PORT}`, origin: "null" }),
      options,
    );
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motif).toBe("origine-nulle");
  });

  test("un hôte inconnu est refusé", () => {
    const v = verdictEcriture(
      entetes({ host: "montaj.exemple.fr", origin: "https://montaj.exemple.fr" }),
      options,
    );
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motif).toBe("hote-inconnu");
  });

  test("un Referer tient lieu d'Origin, avec le même contrôle", () => {
    const v = verdictEcriture(
      entetes({ host: `127.0.0.1:${PORT}`, referer: `http://127.0.0.1:${PORT}/reglages` }),
      options,
    );
    expect(v.ok).toBe(true);
  });

  test("un Referer d'un autre site est refusé", () => {
    const v = verdictEcriture(
      entetes({ host: `127.0.0.1:${PORT}`, referer: "https://exemple.fr/page" }),
      options,
    );
    expect(v.ok).toBe(false);
  });

  test("le message dit l'adresse attendue, jamais un secret", () => {
    const v = verdictEcriture(entetes({ host: `127.0.0.1:${PORT}` }), options);
    if (v.ok) throw new Error("attendu : refus");
    const m = messageRefus(v.motif, v.attendu);
    expect(m).toContain("Adresse non autorisée");
    expect(m).toContain(`http://127.0.0.1:${PORT}`);
    expect(m).toContain(TUNNEL);
    expect(m.toLowerCase()).not.toContain("origine refusée");
  });

  test("seules les méthodes qui modifient sont concernées", () => {
    expect(estEcriture("POST")).toBe(true);
    expect(estEcriture("PUT")).toBe(true);
    expect(estEcriture("PATCH")).toBe(true);
    expect(estEcriture("DELETE")).toBe(true);
    expect(estEcriture("GET")).toBe(false);
    expect(estEcriture("HEAD")).toBe(false);
  });

  test("l'hôte du tunnel se lit sans port", () => {
    expect(hoteDuTunnel(TUNNEL)).toBe("essai-origine.trycloudflare.com");
    expect(hoteDuTunnel("")).toBe("");
    expect(hoteDuTunnel("pas une adresse")).toBe("");
  });
});

describe("la connexion locale", () => {
  test("127.0.0.1 avec Host local et aucun en-tête de proxy : locale", () => {
    const req = requete({ host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}` });
    expect(estLocal(req, PORT, "127.0.0.1")).toBe(true);
    expect(estLocal(req, PORT, "::1")).toBe(true);
  });

  test("localhost est locale aussi", () => {
    const req = requete({ host: `localhost:${PORT}` });
    expect(estLocal(req, PORT, "127.0.0.1")).toBe(true);
  });

  test("une requête du tunnel n'est jamais locale, même avec un Host forgé", () => {
    const req = requete({
      host: `127.0.0.1:${PORT}`,
      "cf-connecting-ip": "198.51.100.9",
      "x-forwarded-proto": "https",
    });
    expect(estLocal(req, PORT, "127.0.0.1")).toBe(false);
  });

  test("une autre machine n'est pas locale", () => {
    const req = requete({ host: `127.0.0.1:${PORT}` });
    expect(estLocal(req, PORT, "192.168.1.20")).toBe(false);
  });

  test("un Host inconnu n'est pas local", () => {
    const req = requete({ host: "montaj.exemple.fr" });
    expect(estLocal(req, PORT, "127.0.0.1")).toBe(false);
  });

  test("un cookie https reste marqué secure", () => {
    expect(estHttps(requete({ "x-forwarded-proto": "https" }))).toBe(true);
    expect(estHttps(requete({}))).toBe(false);
  });
});
