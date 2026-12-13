import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Tunnel, lireEmpreinte, parseAdresse, phraseErreur, sha256Hex, NOM_FICHIER, RELEASE_API } from "../tunnel";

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

describe("l'empreinte de cloudflared", () => {
  const SHA = "d0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba";
  const release = (over: any = {}) => ({
    tag_name: "2026.12.0",
    assets: [
      { name: "cloudflared-linux-amd64", digest: "sha256:1111", browser_download_url: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.0/cloudflared-linux-amd64" },
      {
        name: NOM_FICHIER,
        digest: "sha256:" + SHA,
        browser_download_url: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.0/" + NOM_FICHIER,
      },
    ],
    ...over,
  });

  test("la version vient du dépôt officiel, avec son empreinte", () => {
    expect(RELEASE_API).toContain("api.github.com/repos/cloudflare/cloudflared");
    const e = lireEmpreinte(release());
    expect(e?.sha256).toBe(SHA);
    expect(e?.url).toContain("github.com/cloudflare/cloudflared/releases/download/");
    expect(e?.url).toContain(NOM_FICHIER);
  });

  test("sans empreinte, rien n'est retenu", () => {
    expect(lireEmpreinte(release({ assets: [] }))).toBe(null);
    expect(
      lireEmpreinte(release({ assets: [{ name: NOM_FICHIER, digest: "sha256:abc", browser_download_url: "https://github.com/cloudflare/cloudflared/x" }] })),
    ).toBe(null);
    expect(lireEmpreinte(null)).toBe(null);
  });

  test("une adresse hors du dépôt Cloudflare est refusée", () => {
    expect(
      lireEmpreinte(
        release({
          assets: [{ name: NOM_FICHIER, digest: "sha256:" + SHA, browser_download_url: "https://exemple.fr/cloudflared.exe" }],
        }),
      ),
    ).toBe(null);
  });

  test("le calcul SHA-256 est celui de Cloudflare", () => {
    // Empreinte de référence : les octets « abc » en SHA-256.
    expect(sha256Hex(new Uint8Array([97, 98, 99]))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  test("un écart d'empreinte se dit simplement", () => {
    expect(phraseErreur("empreinte")).toContain("empreinte publiée par Cloudflare");
    expect(phraseErreur("empreinte")).not.toContain("sha256");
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
