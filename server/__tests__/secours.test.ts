import { describe, expect, it } from "bun:test";
import {
  PRIMARY_TIMEOUT_MS,
  FALLBACK_TIMEOUT_MS,
  callOllama,
  callWithFallback,
  type ProviderAttempt,
} from "../llm";
import { withFallbackConfig } from "../db";

const llmAvecSecours = {
  provider: "free",
  apiKey: "",
  model: "",
  ollamaUrl: "http://127.0.0.1:11434",
  fallback: { enabled: true, url: "http://127.0.0.1:11434", model: "qwen2.5:3b" },
};

describe("ordre d'essai des fournisseurs", () => {
  it("essaie le principal, puis le secours, quand le principal échoue", async () => {
    const seen: ProviderAttempt[] = [];
    const out = await callWithFallback("prompt", llmAvecSecours, async (a) => {
      seen.push(a);
      if (a.role === "primary") throw new Error("quota");
      return "réponse du secours";
    });
    expect(seen.map((a) => a.role)).toEqual(["primary", "fallback"]);
    expect(seen[1].provider).toBe("ollama");
    expect(out.provider).toBe("ollama");
    expect(out.text).toBe("réponse du secours");
  });

  it("n'appelle jamais le secours quand le principal répond", async () => {
    let appels = 0;
    const out = await callWithFallback("prompt", llmAvecSecours, async () => {
      appels++;
      return "ok";
    });
    expect(appels).toBe(1);
    expect(out.provider).toBe("free");
  });

  it("transmet les délais 60 s puis 120 s", async () => {
    const seen: ProviderAttempt[] = [];
    await callWithFallback("prompt", llmAvecSecours, async (a) => {
      seen.push(a);
      if (a.role === "primary") throw new Error("panne");
      return "ok";
    });
    expect(seen[0].timeoutMs).toBe(60_000);
    expect(seen[1].timeoutMs).toBe(120_000);
    expect(PRIMARY_TIMEOUT_MS).toBe(60_000);
    expect(FALLBACK_TIMEOUT_MS).toBe(120_000);
  });

  it("abandonne un principal muet au bout du délai et passe au secours", async () => {
    const vu: string[] = [];
    const out = await callWithFallback(
      "prompt",
      llmAvecSecours,
      async (a) => {
        vu.push(a.role);
        if (a.role === "primary") return new Promise<string>(() => {}); // ne répond jamais
        return "secours";
      },
      { primary: 40, fallback: 200 },
    );
    expect(vu).toEqual(["primary", "fallback"]);
    expect(out.text).toBe("secours");
  });

  it("s'arrête sur « aucun fournisseur disponible » quand les deux échouent", async () => {
    let err: any = null;
    try {
      await callWithFallback(
        "prompt",
        llmAvecSecours,
        async () => new Promise<string>(() => {}),
        { primary: 30, fallback: 30 },
      );
    } catch (e) {
      err = e;
    }
    expect(err).not.toBeNull();
    expect(String(err.message)).toContain("Aucun fournisseur disponible");
    expect(err.code).toBe("PROVIDER_DOWN");
    expect(err.kind).toBe("NO_PROVIDER");
  });

  it("ne tente pas le secours s'il est coupé ou sans adresse", async () => {
    const sansAdresse = { ...llmAvecSecours, fallback: { enabled: true, url: "", model: "" } };
    for (const cfg of [{ ...llmAvecSecours, fallback: { enabled: false, url: "http://x", model: "m" } }, sansAdresse]) {
      let appels = 0;
      let err: any = null;
      try {
        await callWithFallback("p", cfg as any, async () => {
          appels++;
          throw new Error("panne");
        });
      } catch (e) {
        err = e;
      }
      expect(appels).toBe(1);
      expect(String(err?.message)).toContain("Aucun fournisseur disponible");
    }
  });

  it("accepte une réponse vide comme un échec, pas comme un texte", async () => {
    const out = await callWithFallback("p", llmAvecSecours, async (a) => (a.role === "primary" ? "   " : "secours"));
    expect(out.text).toBe("secours");
    expect(out.provider).toBe("ollama");
  });
});

describe("réglages du secours local", () => {
  it("ajoute le secours à une base écrite avant lui", () => {
    const vieux = withFallbackConfig({ llm: { provider: "free", apiKey: "", model: "", ollamaUrl: "http://127.0.0.1:11434" } } as any);
    // Désactivé par défaut : le PC de Sacha ne supporte pas le modèle local.
    expect(vieux.llm.fallback.enabled).toBe(false);
    expect(vieux.llm.compat.apiKey).toBe("");
    expect(vieux.llm.fallback.url).toBe("http://127.0.0.1:11434");
    expect(vieux.llm.fallback.model).toBe("qwen2.5:3b");
    expect(vieux.llm.provider).toBe("free");
  });

  it("garde un secours coupé par l'utilisateur", () => {
    const coupe = withFallbackConfig({ llm: { provider: "free", fallback: { enabled: false, url: "http://127.0.0.1:11434", model: "llama3.2:3b" } } } as any);
    expect(coupe.llm.fallback.enabled).toBe(false);
    expect(coupe.llm.fallback.model).toBe("llama3.2:3b");
  });

  it("remplit un secours à moitié écrit", () => {
    const partiel = withFallbackConfig({ llm: { fallback: { url: "http://127.0.0.1:11435" } } } as any);
    expect(partiel.llm.fallback.enabled).toBe(false);
    expect(partiel.llm.fallback.model).toBe("qwen2.5:3b");
  });
});

describe("appel au modèle local", () => {
  it("envoie prompt, modèle et stream=false sur /api/generate", async () => {
    let recu: any = null;
    const server = Bun.serve({
      port: 0,
      fetch: async (req) => {
        recu = { url: new URL(req.url).pathname, body: await req.json() };
        return Response.json({ response: '{"ok":true}' });
      },
    });
    try {
      const texte = await callOllama("écris un plan", `http://127.0.0.1:${server.port}`, "qwen2.5:3b", 5000);
      expect(texte).toBe('{"ok":true}');
      expect(recu.url).toBe("/api/generate");
      expect(recu.body.stream).toBe(false);
      expect(recu.body.model).toBe("qwen2.5:3b");
      expect(recu.body.prompt).toBe("écris un plan");
    } finally {
      server.stop(true);
    }
  });
});
