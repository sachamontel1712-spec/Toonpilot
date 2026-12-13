import { describe, expect, test } from "bun:test";
import {
  adressesUtiles,
  choisirAdresse,
  commandePareFeu,
  messageEcoute,
  ligneTelephone,
  urlTelephone,
  PORT_DEFAUT,
} from "../telephone";

/**
 * Ouvrir Montaj sur le téléphone. Les essais travaillent sur des interfaces
 * inventées : aucun Wi-Fi, aucun port ouvert, aucun changement de pare-feu.
 */

const wifi = {
  "Wi-Fi": [
    { family: "IPv4", address: "192.168.1.24", internal: false },
    { family: "IPv6", address: "fe80::1", internal: false },
  ],
  "Loopback Pseudo-Interface 1": [{ family: "IPv4", address: "127.0.0.1", internal: true }],
};

describe("adresses du poste", () => {
  test("garde l'IPv4 du Wi-Fi, pas le bouclage ni l'IPv6", () => {
    const a = adressesUtiles(wifi as any);
    expect(a.length).toBe(1);
    expect(a[0]).toEqual({ nom: "Wi-Fi", adresse: "192.168.1.24" });
  });

  test("préfère le Wi-Fi à une carte Ethernet", () => {
    const reseaux = {
      "Ethernet 2": [{ family: "IPv4", address: "10.0.0.5", internal: false }],
      "Wi-Fi": [{ family: "IPv4", address: "192.168.1.24", internal: false }],
    };
    expect(choisirAdresse(reseaux as any)).toBe("192.168.1.24");
  });

  test("sans Wi-Fi, prend la première carte et sinon rien", () => {
    expect(choisirAdresse({ Ethernet: [{ family: 4, address: "10.0.0.5", internal: false }] } as any)).toBe("10.0.0.5");
    expect(choisirAdresse({} as any)).toBe("");
    expect(choisirAdresse(null)).toBe("");
  });

  test("ignore l'adresse automatique 169.254, qui ne mène nulle part", () => {
    const reseaux = { "Wi-Fi": [{ family: "IPv4", address: "169.254.10.2", internal: false }] };
    expect(choisirAdresse(reseaux as any)).toBe("");
  });
});

describe("adresse et pare-feu", () => {
  test("construit l'adresse à taper sur le téléphone", () => {
    expect(urlTelephone("192.168.1.24")).toBe("http://192.168.1.24:4399");
    expect(urlTelephone("192.168.1.24", 5000)).toBe("http://192.168.1.24:5000");
    expect(urlTelephone("")).toBe("");
  });

  test("la commande de pare-feu ne vise que les réseaux privés", () => {
    const c = commandePareFeu();
    expect(c).toContain(`localport=${PORT_DEFAUT}`);
    expect(c).toContain("profile=private");
    expect(c).toContain('name="Montaj 4399"');
    expect(c).not.toContain("profile=public");
  });
});

describe("la ligne téléphone de l'accueil", () => {
  test("réseau actif : donne l'adresse, le même Wi-Fi et l'avertissement", () => {
    const l = ligneTelephone({ lan: { enabled: true, url: "http://192.168.1.28:4399" }, hote: "127.0.0.1" });
    expect(l.etat).toBe("reseau");
    expect(l.adresse).toBe("http://192.168.1.28:4399");
    expect(l.rappel).toContain("Même Wi-Fi");
    expect(l.rappel).toContain("autre réseau");
  });

  test("local seulement : pas d'adresse, une marche à suivre", () => {
    const l = ligneTelephone({ lan: { enabled: false, url: "http://127.0.0.1:4399" }, hote: "127.0.0.1" });
    expect(l.etat).toBe("local");
    expect(l.adresse).toBe("");
    expect(l.texte).toContain("lancer-telephone.cmd");
  });

  test("ouvert sur le téléphone : la ligne ne sert plus, elle le dit", () => {
    const l = ligneTelephone({ lan: { enabled: true, url: "http://192.168.1.28:4399" }, hote: "192.168.1.28" });
    expect(l.etat).toBe("telephone");
    expect(l.adresse).toBe("");
    expect(l.texte).toContain("téléphone");
    expect(l.texte).not.toContain("http://");
  });

  test("adresse de bouclage : traitée comme du local", () => {
    expect(ligneTelephone({ lan: { enabled: true, url: "http://127.0.0.1:4399" }, hote: "" }).etat).toBe("local");
    expect(ligneTelephone({ lan: { enabled: true, url: "http://localhost:4399" }, hote: "localhost" }).etat).toBe("local");
  });

  test("le serveur relit la même fonction que la page", async () => {
    const web = await import("../../web/js/telephone.js");
    expect(web.ligneTelephone).toBe(ligneTelephone);
    const cas = { lan: { enabled: true, url: "http://192.168.1.28:4399" }, hote: "127.0.0.1" };
    expect(web.ligneTelephone(cas)).toEqual(ligneTelephone(cas));
  });
});

describe("ce qu'on affiche", () => {
  test("serveur absent : on le dit, et on ne donne pas d'adresse utilisable", () => {
    const m = messageEcoute({ local: false, ouvert: false, adresse: "192.168.1.24", reseau: false });
    expect(m.bloque).toBe(true);
    expect(m.lignes.join(" ")).toContain("ne répond pas");
    expect(m.lignes.join(" ")).not.toContain("Safari");
  });

  test("serveur lancé sans le réseau : on explique quoi rouvrir", () => {
    const m = messageEcoute({ local: true, ouvert: false, adresse: "192.168.1.24", reseau: false });
    expect(m.bloque).toBe(true);
    expect(m.lignes.join(" ")).toContain("lancer-telephone.cmd");
  });

  test("pas de Wi-Fi : on demande la connexion avant tout", () => {
    const m = messageEcoute({ local: true, ouvert: true, adresse: "", reseau: false });
    expect(m.bloque).toBe(true);
    expect(m.lignes.join(" ")).toContain("Wi-Fi");
  });

  test("port bloqué : donne la commande exacte, une fois", () => {
    const m = messageEcoute({ local: true, ouvert: true, adresse: "192.168.1.24", reseau: false });
    const texte = m.lignes.join("\n");
    expect(m.bloque).toBe(true);
    expect(texte).toContain(commandePareFeu());
    expect(texte.split("netsh").length - 1).toBe(1);
  });

  test("tout va bien : l'adresse, le même Wi-Fi, et pas de commande inutile", () => {
    const m = messageEcoute({ local: true, ouvert: true, adresse: "192.168.1.24", reseau: true, regle: true });
    expect(m.bloque).toBe(false);
    expect(m.adresse).toBe("http://192.168.1.24:4399");
    expect(m.lignes.join("\n")).toContain("même Wi-Fi");
    expect(m.lignes.join("\n")).not.toContain("netsh");
  });

  test("port ouvert mais aucune règle Windows : on prévient", () => {
    const m = messageEcoute({ local: true, ouvert: true, adresse: "192.168.1.24", reseau: true, regle: false });
    expect(m.bloque).toBe(false);
    expect(m.lignes.join("\n")).toContain("netsh");
  });
});
