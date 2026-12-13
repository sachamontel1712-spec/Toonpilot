import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Tunnel, parseAdresse, phraseErreur } from "../tunnel";

/**
 * Le lien public commandé depuis l'app : un seul tunnel, un état clair, une
 * coupure propre, et jamais le code d'accès dans une adresse ou un fichier.
 */

const ADRESSE = "https://quatre-mots-calmes-ici.trycloudflare.com";

function fauxTunnel(comportement: { adresse?: string; echec?: string; delai?: number } = {}) {
  const appels = { lancer: 0, arreter: 0 };
  const tunnel = new Tunnel({
    port: 4399,
    telecharger: async () => {},
    lancer: async () => {
      appels.lancer += 1;
      if (comportement.delai) await new Promise((r) => setTimeout(r, comportement.delai));
      if (comportement.echec) throw new Error(comportement.echec);
      return { adresse: comportement.adresse ?? ADRESSE, arreter: () => (appels.arreter += 1) };
    },
    maintenant: (() => {
      let t = 1000;
      return () => (t += 500);
    })(),
  });
  return { tunnel, appels };
}

describe("l'adresse du tunnel", () => {
  test("se lit dans une ligne de cloudflared", () => {
    expect(parseAdresse(`2026-12-13 INF |  ${ADRESSE}  |`)).toBe(ADRESSE);
  });

  test("n'accepte pas autre chose", () => {
    expect(parseAdresse("https://exemple.fr/")).toBe(null);
    expect(parseAdresse("")).toBe(null);
    expect(parseAdresse("http://quatre-mots.trycloudflare.com")).toBe(null);
  });
});

describe("ouvrir le lien", () => {
  test("passe par « ouverture » puis « ouvert », avec le temps pris", async () => {
    const { tunnel } = fauxTunnel();
    expect(tunnel.vue().etat).toBe("ferme");
    const promesse = tunnel.ouvrir();
    expect(tunnel.vue().etat).toBe("ouverture");
    const vue = await promesse;
    expect(vue.etat).toBe("ouvert");
    expect(vue.adresse).toBe(ADRESSE);
    expect(vue.dureeMs).toBeGreaterThan(0);
  });

  test("un second clic ne crée pas un second tunnel", async () => {
    const { tunnel, appels } = fauxTunnel({ delai: 30 });
    const a = tunnel.ouvrir();
    const b = tunnel.ouvrir();
    expect(a).toBe(b);
    await a;
    await tunnel.ouvrir();
    expect(appels.lancer).toBe(1);
  });

  test("le tunnel déjà ouvert est rendu tel quel", async () => {
    const { tunnel, appels } = fauxTunnel();
    await tunnel.ouvrir();
    const vue = await tunnel.ouvrir();
    expect(vue.adresse).toBe(ADRESSE);
    expect(appels.lancer).toBe(1);
  });
});

describe("couper le lien", () => {
  test("arrête le tunnel et revient à « fermé »", async () => {
    const { tunnel, appels } = fauxTunnel();
    await tunnel.ouvrir();
    const vue = tunnel.couper();
    expect(vue.etat).toBe("ferme");
    expect(vue.adresse).toBeUndefined();
    expect(appels.arreter).toBe(1);
  });

  test("couper sans tunnel ouvert ne casse rien", () => {
    const { tunnel, appels } = fauxTunnel();
    expect(tunnel.couper().etat).toBe("ferme");
    expect(appels.arreter).toBe(0);
  });

  test("après une coupure, on peut rouvrir", async () => {
    const { tunnel, appels } = fauxTunnel();
    await tunnel.ouvrir();
    tunnel.couper();
    await tunnel.ouvrir();
    expect(appels.lancer).toBe(2);
    expect(tunnel.vue().etat).toBe("ouvert");
  });
});

describe("quand ça échoue", () => {
  test("sans réseau, la phrase parle de réseau", async () => {
    const tunnel = new Tunnel({ port: 4399, telecharger: async () => {}, lancer: async () => { throw new Error("reseau"); } });
    const vue = await tunnel.ouvrir();
    expect(vue.etat).toBe("erreur");
    expect(vue.message).toBe(phraseErreur("reseau"));
    expect(vue.adresse).toBeUndefined();
  });

  test("un tunnel muet donne une phrase simple, sans détail technique", async () => {
    const tunnel = new Tunnel({ port: 4399, telecharger: async () => {}, lancer: async () => { throw new Error("tunnel"); } });
    const vue = await tunnel.ouvrir();
    expect(vue.etat).toBe("erreur");
    expect(vue.message).toBe(phraseErreur("tunnel"));
    expect(vue.message).not.toContain("Error");
  });

  test("une panne inconnue reste une phrase simple", async () => {
    const tunnel = new Tunnel({ port: 4399, telecharger: async () => {}, lancer: async () => { throw new Error("ENOENT spawn"); } });
    const vue = await tunnel.ouvrir();
    expect(vue.etat).toBe("erreur");
    expect(vue.message).toBe(phraseErreur("tunnel"));
    expect(vue.message).not.toContain("ENOENT");
  });

  test("un téléchargement raté ne laisse pas le lien ouvert", async () => {
    const tunnel = new Tunnel({ port: 4399, telecharger: async () => { throw new Error("outil"); }, lancer: async () => ({ adresse: ADRESSE, arreter: () => {} }) });
    const vue = await tunnel.ouvrir();
    expect(vue.etat).toBe("erreur");
    expect(vue.message).toBe(phraseErreur("outil"));
  });

  test("réessayer après une erreur relance vraiment", async () => {
    let essais = 0;
    const tunnel = new Tunnel({
      port: 4399,
      telecharger: async () => {},
      lancer: async () => {
        essais += 1;
        if (essais === 1) throw new Error("tunnel");
        return { adresse: ADRESSE, arreter: () => {} };
      },
    });
    expect((await tunnel.ouvrir()).etat).toBe("erreur");
    expect((await tunnel.ouvrir()).etat).toBe("ouvert");
  });
});

describe("le tunnel du lanceur", () => {
  test("l'app le reprend et peut le couper", async () => {
    const { tunnel, appels } = fauxTunnel();
    tunnel.adopter(ADRESSE, 0);
    expect(tunnel.vue().etat).toBe("ouvert");
    expect(tunnel.vue().adresse).toBe(ADRESSE);
    tunnel.couper();
    expect(tunnel.vue().etat).toBe("ferme");
    expect(appels.lancer).toBe(0);
  });

  test("une adresse étrangère est refusée", () => {
    const { tunnel } = fauxTunnel();
    tunnel.adopter("https://exemple.fr/", 0);
    expect(tunnel.vue().etat).toBe("ferme");
  });
});

describe("le code n'est jamais dans l'URL", () => {
  test("la vue du lien ne porte aucun code", async () => {
    const { tunnel } = fauxTunnel();
    const vue = await tunnel.ouvrir();
    const texte = JSON.stringify(vue);
    expect(texte).not.toMatch(/\d{6}/);
    expect(new URL(vue.adresse!).search).toBe("");
  });

  test("l'app demande l'état sans code dans l'adresse", () => {
    const source = readFileSync(join(import.meta.dir, "..", "..", "web", "js", "views", "settings.js"), "utf8");
    expect(source).toContain('api("/api/lien/etat")');
    expect(source).toContain('api("/api/lien/couper"');
    expect(source).not.toMatch(/[?&]code=/);
  });

  test("le binaire du tunnel reste hors du dépôt", () => {
    const ignore = readFileSync(join(import.meta.dir, "..", "..", ".gitignore"), "utf8");
    expect(ignore.split(/\r?\n/)).toContain("outils");
  });
});
