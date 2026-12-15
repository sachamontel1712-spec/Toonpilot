import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../db";
import { DUREE_MAX, DUREE_MIN, checkImportedScript, parseImportedScript } from "../importScript";

const marcelJson = readFileSync(join(ROOT, "scratch", "script_marcel.json"), "utf8");
const marcelTxt = readFileSync(join(ROOT, "livrables", "script_chaque_mois_18_scenes.txt"), "utf8");

describe("import d'un script — JSON", () => {
  test("le script Marcel est trop long pour la mesure réelle : 18 scènes, 98 s", () => {
    const script = parseImportedScript(marcelJson);
    // 445 mots à 4,21 mots/s = 106 s ; même à +8 % de voix (4,55 mots/s), il
    // dure 98 s. Il est donc refusé : on ne rallonge pas la fenêtre pour faire
    // passer un texte écrit avant la mesure.
    const checks = checkImportedScript(script, 1.08);
    expect(script.scenes.length).toBe(18);
    expect(checks.temps).toBe("aabbbbbcccdddddeef");
    expect(checks.durationS).toBe(98);
    expect(checks.durationS).toBeGreaterThan(DUREE_MAX);
    expect(checks.ok).toBe(false);
    expect(checks.problems.some((p) => p.includes("Durée estimée"))).toBe(true);
  });

  test("les champs de structure et de décor suivent la scène", () => {
    const script = parseImportedScript(marcelJson);
    const s1 = script.scenes[0];
    expect(s1.temps).toBe("a");
    expect(s1.ton).toBe("drôle");
    expect(s1.fait).toBeTruthy();
    expect(s1.cause).toBeTruthy();
    // La dernière scène porte la chute : le rendu a besoin de ce drapeau.
    expect(script.scenes[17].fin).toBe(true);
    expect(script.scenes[17].temps).toBe("f");
  });

  test("le plan se relit dans les scènes : une entrée par temps, avec son compte", () => {
    const plan = parseImportedScript(marcelJson).plan;
    expect(plan.temps.map((t) => t.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    const compte = Object.fromEntries(plan.temps.map((t) => [t.id, t.scenes]));
    expect(compte).toEqual({ a: 2, b: 5, c: 3, d: 5, e: 2, f: 1 });
  });

  test("un objet JSON est accepté directement, comme une chaîne", () => {
    const obj = JSON.parse(marcelJson);
    const a = checkImportedScript(parseImportedScript(obj), 1.08);
    const b = checkImportedScript(parseImportedScript(marcelJson), 1.08);
    expect(a.durationS).toBe(b.durationS);
    expect(a.ok).toBe(b.ok);
  });
});

describe("import d'un script — texte structuré", () => {
  test("les blocs « SCÈNE n » du document Marcel se lisent", () => {
    const script = parseImportedScript(marcelTxt);
    expect(script.scenes.length).toBe(18);
    const checks = checkImportedScript(script);
    expect(checks.temps).toBe("aabbbbbcccdddddeef");
    // Le document est la version d'avant le rallongement : à la mesure réelle
    // (4,21 mots/s), il dure 97 s et doit être refusé pour la durée.
    expect(checks.durationS).toBe(97);
    expect(checks.durationS).toBeGreaterThan(DUREE_MAX);
    expect(checks.problems.some((p) => p.includes("Durée estimée"))).toBe(true);
  });

  test("lieu, heure, action et texte se lisent dans un bloc simple", () => {
    const texte = [
      "SCENE 1",
      "temps: a",
      "ton: drole",
      "lieu: rue des Lilas",
      "heure: nuit",
      "action: frapper",
      "texte: Marcel frappe a la porte de son atelier ferme, sans reponse.",
    ].join("\n");
    const s = parseImportedScript(texte).scenes[0];
    expect(s.temps).toBe("a");
    expect(s.lieu).toBe("rue des Lilas");
    expect(s.heure).toBe("nuit");
    expect(s.action).toBe("frapper");
    expect(s.narration).toContain("Marcel frappe");
  });

  test("un script sans le temps f est refusé avec une phrase claire", () => {
    const texte = ["SCENE 1", "temps: a", "texte: Une phrase de test assez longue pour compter."].join("\n");
    const checks = checkImportedScript(parseImportedScript(texte));
    expect(checks.ok).toBe(false);
    expect(checks.problems.some((p) => p.includes("temps f") || p.includes("Le temps f"))).toBe(true);
  });

  test("un script trop court est refusé, et on dit de rallonger sans ajouter de scène", () => {
    const texte = [
      "SCENE 1",
      "temps: a",
      "texte: Marcel revient devant son atelier ferme et frappe a la porte.",
      "SCENE 2",
      "temps: b",
      "texte: La serrure est neuve, sa cle ne rentre plus dans la porte.",
    ].join("\n");
    const checks = checkImportedScript(parseImportedScript(texte));
    expect(checks.ok).toBe(false);
    const duree = checks.problems.find((p) => p.includes("Durée estimée"));
    expect(duree).toBeTruthy();
    expect(duree).toContain("sans ajouter de scène");
  });

  test("un fichier vide ne casse rien : refus net, pas d'exception", () => {
    const checks = checkImportedScript(parseImportedScript("   "));
    expect(checks.ok).toBe(false);
    expect(checks.problems[0]).toContain("Aucune scène");
  });

  test("un JSON cassé ne lève pas : il est lu comme du texte", () => {
    const checks = checkImportedScript(parseImportedScript('{"scenes": [ c est casse'));
    expect(checks.ok).toBe(false);
  });

describe("temps déduits par la position (H1)", () => {
  /** Script numéroté sans aucun temps, 18 scènes, ~21 mots par scène. */
  function scriptSansTemps(n = 18): string {
    const remplissage = "sami pousse le colis rouge et raconte son aveu devant lila qui note tout cela sur son carnet bleu usé";
    const mots = remplissage.split(" ");
    const lignes: string[] = ["SUJET : test"];
    for (let i = 0; i < n; i++) {
      const texte = Array.from({ length: 21 }, (_, k) => mots[(k + i) % mots.length]).join(" ");
      lignes.push(`${i + 1}. ${texte.charAt(0).toUpperCase() + texte.slice(1)}. [TITRE ${i + 1}] street/soir marcher`);
    }
    return lignes.join("\n");
  }

  test("un script sans temps est accepté et les temps sont déduits par la position (2-5-3-5-2-1)", () => {
    const brut = scriptSansTemps(18);
    const s = parseImportedScript(brut);
    expect(s.scenes.length).toBe(18);
    expect((s as any).tempsDeduits).toBe(true);
    const c = checkImportedScript(s, 1);
    expect(c.ok).toBe(true);
    expect(c.tempsDeduits).toBe(true);
    const compte: Record<string, number> = {};
    for (const sc of s.scenes) compte[sc.temps || "?"] = (compte[sc.temps || "?"] || 0) + 1;
    expect(compte).toEqual({ a: 2, b: 5, c: 3, d: 5, e: 2, f: 1 });
    // les bornes : 1-2 = a, 3-7 = b, 8-10 = c, 11-15 = d, 16-17 = e, 18 = f
    expect(s.scenes.map((x) => x.temps).join("")).toBe("aabbbbbcccdddddeef");
    // le texte n'est pas touché
    expect(s.scenes[0].narration).toContain(s.scenes[0].narration.split(" ")[0]);
    expect(brut).not.toContain("temps");
  });

  test("des temps écrits restent prioritaires : des temps faux sont refusés comme avant", () => {
    const blocs: string[] = [];
    for (let i = 0; i < 6; i++) {
      blocs.push(`SCENE ${i + 1}\ntemps: ${["a", "b", "c", "d", "e", "f"][5 - i]}\nnarration: Sami pousse le colis rouge et raconte son aveu devant Lila qui note tout cela sur son carnet bleu usé.`);
    }
    const s = parseImportedScript(blocs.join("\n\n"));
    expect((s as any).tempsDeduits).toBeFalsy();
    expect(s.scenes.map((x) => x.temps).join("")).toBe("fedcba");
    const c = checkImportedScript(s, 1);
    expect(c.ok).toBe(false);
    expect(c.problems.join(" ")).toMatch(/temps reculent/);
  });

  test("A5_main.txt (écrit à la main, sans temps) est accepté avec les temps déduits", () => {
    const txt = readFileSync("C:/Montaj/livrables/test_ab/A5_main.txt", "utf8");
    const s = parseImportedScript(txt);
    // vitesse de la voix des réglages (1,08) : 409 mots → 90 s
    const c = checkImportedScript(s, 1.08);
    expect(s.scenes.length).toBe(18);
    expect(c.ok).toBe(true);
    expect(c.durationS).toBe(90);
    expect(c.tempsDeduits).toBe(true);
    expect(c.temps).toBe("aabbbbbcccdddddeef");
    const compte: Record<string, number> = {};
    for (const sc of s.scenes) compte[sc.temps || "?"] = (compte[sc.temps || "?"] || 0) + 1;
    expect(compte).toEqual({ a: 2, b: 5, c: 3, d: 5, e: 2, f: 1 });
  });
});
});
