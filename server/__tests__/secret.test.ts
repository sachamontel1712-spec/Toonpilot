import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  cleSecrete,
  masquerReglages,
  masquerTexte,
  sansSecrets,
  valeurMasquee,
  valeursSecretes,
} from "../secret";

/**
 * Une clé ne sort par aucune route. Le test pose une fausse clé très
 * reconnaissable dans des réglages, puis vérifie chaque porte : les réglages
 * rendus, le journal, un message d'erreur du fournisseur, la file d'attente,
 * et le code source des deux routes qui renvoyaient les réglages.
 */

const FAUSSE = "CLE_FACTICE_9f3a7c1e5b2d4a6f8c0e";
const AUTRE = "sk_factice_11aa22bb33cc44dd55ee";

const reglages = {
  channelName: "ma_chaine",
  llm: {
    provider: "gemini",
    apiKey: FAUSSE,
    model: "gemini-3.1-flash-lite",
    compat: { enabled: true, baseUrl: "https://exemple.test/v1", model: "m", apiKey: AUTRE },
    fallback: { enabled: false, url: "", model: "" },
  },
  voice: { provider: "edge", elevenKey: AUTRE, elevenVoice: "v" },
  analyze: { youtubeApiKey: FAUSSE },
  publish: { youtube: { enabled: true, clientId: "id", clientSecret: AUTRE } },
  autopilot: { enabled: false, styleIds: ["roblox"] },
};

function jsonDe(valeur: unknown): string {
  return JSON.stringify(valeur);
}

describe("les réglages rendus à l'écran", () => {
  test("aucune valeur de clé ne sort, seulement « configurée »", () => {
    const pub = masquerReglages(reglages);
    const texte = jsonDe(pub);
    expect(texte).not.toContain(FAUSSE);
    expect(texte).not.toContain(AUTRE);
    expect(pub.cles["llm.apiKey"]).toBe(true);
    expect(pub.cles["llm.compat.apiKey"]).toBe(true);
    expect(pub.cles["voice.elevenKey"]).toBe(true);
    expect(pub.cles["analyze.youtubeApiKey"]).toBe(true);
    expect(pub.cles["publish.youtube.clientSecret"]).toBe(true);
    // Pas de fin de clé, pas de longueur : le champ n'existe plus.
    expect((pub.settings.llm as any).apiKey).toBeUndefined();
    expect((pub.settings.voice as any).elevenKey).toBeUndefined();
  });

  test("une clé absente est annoncée comme absente", () => {
    const pub = masquerReglages({ ...reglages, llm: { ...reglages.llm, apiKey: "" } });
    expect(pub.cles["llm.apiKey"]).toBe(false);
  });

  test("les autres réglages passent intacts", () => {
    const pub = masquerReglages(reglages);
    expect(pub.settings.channelName).toBe("ma_chaine");
    expect(pub.settings.llm.model).toBe("gemini-3.1-flash-lite");
  });
});

describe("un enregistrement de réglages", () => {
  test("une valeur vide ne remplace pas la clé existante", () => {
    const patch = sansSecrets({ llm: { apiKey: "" } });
    expect(patch).toEqual({ llm: {} });
  });

  test("une valeur masquée ne la remplace pas non plus", () => {
    for (const masque of ["••••••", "***", "configurée", "   "]) {
      expect(sansSecrets({ voice: { elevenKey: masque } })).toEqual({ voice: {} });
      expect(valeurMasquee(masque)).toBe(true);
    }
  });

  test("une vraie nouvelle valeur la remplace", () => {
    expect(sansSecrets({ analyze: { youtubeApiKey: "AIzaNouvelleCle123456" } })).toEqual({
      analyze: { youtubeApiKey: "AIzaNouvelleCle123456" },
    });
  });

  test("le champ d'affichage « cles » ne s'enregistre jamais", () => {
    expect(sansSecrets({ cles: { "llm.apiKey": true }, channelName: "x" })).toEqual({ channelName: "x" });
  });

  test("les champs ordinaires passent", () => {
    expect(sansSecrets({ llm: { model: "gemini-3.1-flash-lite" }, channelName: "y" })).toEqual({
      llm: { model: "gemini-3.1-flash-lite" },
      channelName: "y",
    });
  });
});

describe("le masque du texte", () => {
  const valeurs = valeursSecretes(reglages);

  test("un message d'erreur du fournisseur ne cite pas la clé", () => {
    const erreur = `401 Unauthorized : la clé ${FAUSSE} est refusée`;
    expect(masquerTexte(erreur, valeurs)).not.toContain(FAUSSE);
    expect(masquerTexte(erreur, valeurs)).toContain("***");
  });

  test("une ligne de journal, un fichier de file et un export sont masqués", () => {
    const ligne = JSON.stringify({ reason: `limite atteinte pour ${AUTRE}`, topic: "sujet" });
    const propre = masquerTexte(ligne, valeurs);
    expect(propre).not.toContain(AUTRE);
    expect(propre).toContain("sujet");
  });

  test("les valeurs courtes ne sont pas masquées au hasard", () => {
    // Un mot de passe de 3 lettres ne doit pas hacher le texte.
    expect(valeursSecretes({ llm: { apiKey: "abc" } })).toEqual([]);
  });

  test("le nom d'un champ secret est reconnu dans ses variantes", () => {
    expect(cleSecrete("apiKey")).toBe(true);
    expect(cleSecrete("elevenKey")).toBe(true);
    expect(cleSecrete("youtube_api_key")).toBe(true);
    expect(cleSecrete("clientSecret")).toBe(true);
    expect(cleSecrete("channelName")).toBe(false);
    expect(cleSecrete("styleIds")).toBe(false);
  });
});

describe("les portes du serveur", () => {
  const source = readFileSync(join(import.meta.dir, "..", "index.ts"), "utf8");

  test("/api/state ne rend que des réglages masqués", () => {
    expect(source).toContain("const reglagesPublics = masquerReglages(db.settings)");
    expect(source).toContain("settings: reglagesPublics.settings");
    expect(source).toContain("cles: reglagesPublics.cles");
  });

  test("la réponse d'un PATCH de réglages est masquée", () => {
    const bloc = source.slice(source.indexOf('p === "/api/settings" && method === "PATCH"'));
    expect(bloc.slice(0, 400)).toContain("masquerReglages(getDB().settings)");
  });

  test("toute réponse JSON passe par le masque", () => {
    const bloc = source.slice(source.indexOf("function json("), source.indexOf("function fail("));
    expect(bloc).toContain("masquerTexte(brut, valeursSecretes(getDB().settings))");
  });

  test("les journaux sortent masqués", () => {
    expect(source).toContain("logs: logsPublics()");
    expect(source).toContain('json({ logs: logsPublics() })');
  });

  test("le code de session ne part jamais par la route d'état du lien", () => {
    const bloc = source.slice(source.indexOf('p === "/api/lien/etat"'), source.indexOf('p === "/api/lien/ouvrir"'));
    expect(bloc).toContain("estLocal(");
  });
});
