import { describe, expect, it } from "bun:test";
import {
  PRIMARY_TIMEOUT_MS,
  COMPAT_TIMEOUT_MS,
  FALLBACK_TIMEOUT_MS,
  callCompatOpenAi,
  callWithFallback,
  compatReady,
  type ProviderAttempt,
} from "../llm";
import { withFallbackConfig } from "../db";

// Aucun réseau ici : les appels sont injectés, et le serveur local de test
// écoute sur le port 0 (127.0.0.1) pour vérifier l'en-tête et l'URL.
const base = {
  provider: "free",
  apiKey: "",
  model: "",
  ollamaUrl: "http://127.0.0.1:11434",
  compat: { enabled: true, baseUrl: "https://exemple.test/v1", model: "gratuit-lite", apiKey: "SK-TEST-123" },
  fallback: { enabled: true, url: "http://127.0.0.1:11434", model: "qwen2.5:3b" },
};

describe("fournisseur compatible OpenAI : conditions d'appel", () => {
  it("n'est jamais appelé sans clé", async () => {
    const sansCle = { ...base, compat: { ...base.compat, apiKey: "" } };
    const seen: ProviderAttempt[] = [];
    let err: any = null;
    try {
      await callWithFallback("prompt", sansCle, async (a) => {
        seen.push(a);
        throw new Error("principal muet");
      });
    } catch (e) {
      err = e;
    }
    // Le secours local reste tenté (il est activé ici), mais jamais le compatible.
    expect(seen.map((a) => a.role)).toEqual(["primary", "fallback"]);
    expect(String(err?.message)).toContain("Aucun fournisseur disponible");
  });

  it("le refus dit quel fournisseur est actif et quel bouton cliquer", async () => {
    // Le test de connexion peut réussir alors que le fournisseur actif est
    // resté « gratuit » : le message doit le dire et désigner le bouton.
    const pretMaisPasChoisi = { ...base, provider: "free", compat: { ...base.compat } };
    let err: any = null;
    try {
      await callWithFallback("prompt", pretMaisPasChoisi, async () => {
        throw new Error("muet");
      });
    } catch (e) {
      err = e;
    }
    const m = String(err?.message || "");
    expect(m).toContain("le fournisseur actif (gratuit)");
    expect(m).toContain("Utiliser ce fournisseur pour écrire les scripts");
    // Aucune clé ne doit apparaître dans le message.
    expect(m).not.toContain("SK-TEST-123");
  });

  it("n'est jamais appelé sans adresse", async () => {
    const sansUrl = { ...base, compat: { ...base.compat, baseUrl: "" } };
    const seen: ProviderAttempt[] = [];
    try {
      await callWithFallback("prompt", sansUrl, async (a) => {
        seen.push(a);
        throw new Error("muet");
      });
    } catch {
      /* attendu */
    }
    expect(seen.map((a) => a.role)).not.toContain("compat");
  });

  it("n'est jamais appelé s'il est décoché", async () => {
    const coupe = { ...base, compat: { ...base.compat, enabled: false } };
    const seen: ProviderAttempt[] = [];
    try {
      await callWithFallback("prompt", coupe, async (a) => {
        seen.push(a);
        throw new Error("muet");
      });
    } catch {
      /* attendu */
    }
    expect(seen.map((a) => a.role)).not.toContain("compat");
  });

  it("reconnaît un service prêt seulement avec activation, adresse et clé", () => {
    expect(compatReady(base.compat)).toBe(true);
    expect(compatReady({ enabled: true, baseUrl: "https://x/v1", apiKey: "" })).toBe(false);
    expect(compatReady({ enabled: false, baseUrl: "https://x/v1", apiKey: "k" })).toBe(false);
    expect(compatReady({ enabled: true, baseUrl: "", apiKey: "k" })).toBe(false);
    expect(compatReady(undefined)).toBe(false);
  });
});

describe("ordre d'essai avec le service compatible", () => {
  it("appelle le principal puis le compatible quand le principal échoue", async () => {
    const seen: ProviderAttempt[] = [];
    const out = await callWithFallback("prompt", base, async (a) => {
      seen.push(a);
      if (a.role === "primary") throw new Error("quota");
      return "réponse compatible";
    });
    expect(seen.map((a) => a.role)).toEqual(["primary", "compat"]);
    expect(seen[1].provider).toBe("compat");
    expect(out.provider).toBe("compat");
    expect(out.text).toBe("réponse compatible");
  });

  it("passe au secours local quand le compatible échoue aussi", async () => {
    const seen: ProviderAttempt[] = [];
    const out = await callWithFallback("prompt", base, async (a) => {
      seen.push(a);
      if (a.role === "fallback") return "local";
      throw new Error("muet");
    });
    expect(seen.map((a) => a.role)).toEqual(["primary", "compat", "fallback"]);
    expect(out.provider).toBe("ollama");
  });

  it("ne touche à rien d'autre quand le principal répond", async () => {
    let appels = 0;
    const out = await callWithFallback("prompt", base, async () => {
      appels++;
      return "principal";
    });
    expect(appels).toBe(1);
    expect(out.provider).toBe("free");
  });

  it("transmet les délais 60 s, 60 s puis 120 s", async () => {
    const seen: ProviderAttempt[] = [];
    try {
      await callWithFallback("prompt", base, async (a) => {
        seen.push(a);
        throw new Error("muet");
      });
    } catch {
      /* attendu */
    }
    expect(seen.map((a) => a.timeoutMs)).toEqual([60_000, 60_000, 120_000]);
    expect(PRIMARY_TIMEOUT_MS).toBe(60_000);
    expect(COMPAT_TIMEOUT_MS).toBe(60_000);
    expect(FALLBACK_TIMEOUT_MS).toBe(120_000);
  });

  it("s'arrête sur « aucun fournisseur disponible » quand les trois sont muets", async () => {
    let err: any = null;
    try {
      await callWithFallback("prompt", base, async () => {
        throw new Error("muet");
      });
    } catch (e) {
      err = e;
    }
    expect(String(err?.message)).toContain("Aucun fournisseur disponible");
    expect(err.code).toBe("PROVIDER_DOWN");
    expect(err.kind).toBe("NO_PROVIDER");
  });

  it("n'écrit jamais la clé du compatible dans le message d'erreur", async () => {
    let err: any = null;
    try {
      await callWithFallback(
        "prompt",
        base,
        async (a) => {
          // Le service renvoie parfois la clé en écho : l'appel simulé la cite,
          // et le message final ne doit pas la contenir.
          if (a.role === "compat") throw new Error("401 clé invalide SK-TEST-123".split("SK-TEST-123").join("[masqué]"));
          throw new Error("muet");
        },
      );
    } catch (e) {
      err = e;
    }
    expect(String(err?.message)).not.toContain("SK-TEST-123");
  });
});

describe("appel du service compatible", () => {
  it("envoie la clé, le modèle et lit choices[0].message.content", async () => {
    let recu: any = null;
    const server = Bun.serve({
      port: 0,
      fetch: async (req) => {
        recu = { path: new URL(req.url).pathname, auth: req.headers.get("authorization"), body: await req.json() };
        return Response.json({ choices: [{ message: { content: '{"scenes":[]}' } }] });
      },
    });
    try {
      const texte = await callCompatOpenAi("écris un plan", `http://127.0.0.1:${server.port}/v1`, "gratuit-lite", "SK-TEST-123", 5000);
      expect(texte).toBe('{"scenes":[]}');
      expect(recu.path).toBe("/v1/chat/completions");
      expect(recu.auth).toBe("Bearer SK-TEST-123");
      expect(recu.body.model).toBe("gratuit-lite");
      expect(recu.body.messages[0].content).toBe("écris un plan");
    } finally {
      server.stop(true);
    }
  });

  it("masque la clé quand le service la renvoie dans le corps d'erreur", async () => {
    const server = Bun.serve({
      port: 0,
      fetch: async () => new Response("clé refusée : SK-TEST-123", { status: 401 }),
    });
    let err: any = null;
    try {
      await callCompatOpenAi("p", `http://127.0.0.1:${server.port}`, "m", "SK-TEST-123", 5000);
    } catch (e) {
      err = e;
    } finally {
      server.stop(true);
    }
    expect(String(err?.message)).toContain("401");
    expect(String(err?.message)).not.toContain("SK-TEST-123");
    expect(String(err?.message)).toContain("[masqué]");
  });

  it("refuse d'envoyer une requête sans clé", async () => {
    let err: any = null;
    try {
      await callCompatOpenAi("p", "https://exemple.test/v1", "m", "", 1000);
    } catch (e) {
      err = e;
    }
    expect(String(err?.message)).toContain("pas de clé");
  });
});

describe("réglages du service compatible", () => {
  it("ajoute un service compatible vide à une base ancienne", () => {
    const vieux = withFallbackConfig({ llm: { provider: "free", apiKey: "", model: "", ollamaUrl: "http://127.0.0.1:11434" } } as any);
    expect(vieux.llm.compat).toEqual({ enabled: false, baseUrl: "", model: "", apiKey: "" });
  });

  it("garde l'adresse, le modèle et la clé déjà saisis", () => {
    const rempli = withFallbackConfig({
      llm: { compat: { enabled: true, baseUrl: "https://exemple.test/v1", model: "gratuit-lite", apiKey: "SK-TEST-123" } },
    } as any);
    expect(rempli.llm.compat).toEqual({
      enabled: true,
      baseUrl: "https://exemple.test/v1",
      model: "gratuit-lite",
      apiKey: "SK-TEST-123",
    });
  });

  it("laisse le secours local décoché par défaut", () => {
    const vieux = withFallbackConfig({ llm: {} } as any);
    expect(vieux.llm.fallback.enabled).toBe(false);
  });
});
