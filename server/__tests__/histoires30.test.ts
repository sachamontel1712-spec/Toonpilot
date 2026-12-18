/**
 * Série 30 — titres OFF, foules aérées, casting (rôle attendu vs rôle visible
 * par rendu), expressions tirées du texte, test geste corrigé.
 * Les mesures R1 viennent de livrables/mesures_histoires_30.json (relevé 3D) ;
 * les planches de livrables/planches/INDEX_r1v30.txt (MP4 encodé).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { emotionDeScene, inviteSujetDeScene, roleAttenduDeScene, sujetDeScene } from "../../web/js/casting.js";
import { gesteConforme, verbesJoues } from "../verbe.ts";
import { beatsDuFilm } from "../beats.ts";
import { drawSceneTitre } from "../../web/js/render.js";

const MES = JSON.parse(readFileSync("livrables/mesures_histoires_30.json", "utf8"));
const DIST = {
  heros: { nom: "Noé", trait: "", role: "heros", genre: "m" },
  secondaire: { nom: "La boulangère", trait: "", role: "secondaire", genre: "f" },
  central: { nom: "Mamie Odette", trait: "", role: "central", genre: "f" },
};

function espion() {
  const appels: any[] = [];
  const data: Record<string, any> = {};
  const ctx: any = new Proxy(data, {
    get(t, p) {
      if (typeof p !== "string") return undefined;
      if (p in t) return t[p];
      if (p === "measureText") return (s: string) => ({ width: String(s).length * 18 });
      if (p === "getImageData") return (x: number, y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) });
      if (p === "createLinearGradient" || p === "createRadialGradient") return () => ({ addColorStop() {} });
      if (p === "canvas") return { width: 1080, height: 1920 };
      return (...args: any[]) => { appels.push({ m: p, args }); return undefined; };
    },
    set(t, p, v) { if (typeof p === "string") t[p] = v; return true; },
  });
  return { ctx, appels };
}

describe("série 30 — 1. titres à l'écran OFF par défaut", () => {
  const scene: any = { narration: "Bonjour la rue", text: "rue", titre: "BONJOUR", start: 0, dur: 3, audioDur: 3 };
  test("OFF : aucun tracé de titre ; ON : le titre est dessiné", () => {
    for (const settings of [{ tweaks: {} }, { tweaks: { titres: false } }, {}] as any[]) {
      const { ctx, appels } = espion();
      drawSceneTitre(ctx, 1080, 1920, { palette: {}, look: "toon" } as any, scene, 1, 1, settings, "street");
      expect(appels.length).toBe(0);
    }
    const { ctx, appels } = espion();
    drawSceneTitre(ctx, 1080, 1920, { palette: {}, look: "toon" } as any, scene, 1, 1, { tweaks: { titres: true } } as any, "street");
    expect(appels.filter((a) => a.m === "fillText").map((a) => String(a.args[0])).join(" ")).toContain("BONJOUR");
  });
  test("code et réglage conservés ; R1 mesuré avec titres OFF ; planches sans titre", () => {
    const render = readFileSync("web/js/render.js", "utf8");
    expect(render).toContain("if (tw.titres !== true) return;");
    const db = readFileSync("server/db.ts", "utf8");
    expect(db).toContain("titres: false");
    expect(MES.synthese.titres_reglage).toBe("OFF");
    const index = readFileSync("livrables/planches/INDEX_r1v30.txt", "utf8");
    const lignes = index.split("\n").filter((l) => l.includes("r1v30_planche_"));
    expect(lignes.length).toBe(20);
    for (const l of lignes) {
      expect(l).toContain("titre affiché: non (OFF)");
      expect(l).not.toContain("titre affiché: OUI");
    }
  });
});

describe("série 30 — 2. foules aérées (R1)", () => {
  test("plans foule 2, 5, 6, 16 : 5–7 figurants, 2 rangées, tous entiers, 0 paire touchée, espace ≥ 35 %", () => {
    const foules = MES.beats.filter((b: any) => b.planType === "foule");
    expect(foules.map((b: any) => b.scene)).toEqual([2, 5, 6, 16]);
    for (const b of foules) {
      const f = b.figurants;
      expect(f.n).toBeGreaterThanOrEqual(5);
      expect(f.n).toBeLessThanOrEqual(7);
      expect(f.rangees).toBe(2);
      expect(f.entiers).toBe(f.n);
      expect(f.tetesCoupees).toBe(0);
      expect(f.paires_touchees).toBe(0);
      expect(f.espace_min_pct).toBeGreaterThanOrEqual(35);
      expect(f.largeur_corps_px).toBeGreaterThan(0);
    }
    expect(MES.synthese.foules_ok).toBe(4);
  });
  test("le générateur plafonne une foule à 7 figurants (défaut 7, minimum 5)", () => {
    const b = beatsDuFilm([
      { narration: "Tout le monde applaudit.", action: "applaudir" },
      { narration: "Tout le monde crie.", action: "crier", figurants: 12 },
    ]);
    expect(b[0].figurants).toBeGreaterThanOrEqual(5);
    expect(b[0].figurants).toBeLessThanOrEqual(7);
    expect(b[1].figurants).toBe(7);
  });
});

describe("série 30 — 3. casting : rôle attendu selon la phrase vs rôle visible par rendu", () => {
  test("R1 : 18 plans sur 18 conformes (tableau complet dans le rapport 30)", () => {
    expect(MES.beats.length).toBe(18);
    for (const b of MES.beats) {
      expect({ scene: b.scene, attendu: b.role_attendu, visible: b.role_visible, ok: b.casting_conforme })
        .toEqual({ scene: b.scene, attendu: b.role_attendu, visible: b.role_attendu, ok: true });
    }
    expect(MES.synthese.casting_ok).toBe(18);
  });
  test("scènes 14, 15, 17, 18 : Mamie pour elle/Bravo, le voisin pour le coq du voisin, Mamie pour l'orange, Noé pour la question finale", () => {
    const att: Record<number, string> = { 13: "central", 14: "central", 15: "invite:voisin", 16: "foule", 17: "central", 18: "heros" };
    for (const [sc, r] of Object.entries(att)) expect(MES.beats[Number(sc) - 1].role_attendu).toBe(r);
    expect(MES.beats[14].role_visible).toBe("invite:voisin");
    expect(MES.beats[14].role_attendu).not.toBe("heros");
    expect(roleAttenduDeScene({ narration: "Depuis, personne n'a osé lui dire que le coq du voisin chante dès six heures.", action: "crier", planType: "action" }, DIST, "voisin")).toBe("invite:voisin");
    expect(inviteSujetDeScene({ narration: "Depuis, personne n'a osé lui dire que le coq du voisin chante dès six heures.", action: "crier", planType: "action" }, DIST, "voisin")).toBe("voisin");
    expect(roleAttenduDeScene({ narration: "Mamie Odette m'a répondu : « Bonjour Noé, tu veux une orange ?", action: "donner", planType: "action" }, DIST, "grandmere")).toBe("central");
    expect(roleAttenduDeScene({ narration: "Alors toi, tu dis bonjour à onze heures cinquante-neuf, ou tu attends ?", action: "regarder", planType: "face" }, DIST, "")).toBe("heros");
  });
  test("le narrateur « je / moi / m' » = Noé (heros), jamais remplacé par un autre rôle", () => {
    expect(roleAttenduDeScene({ narration: "Moi, chaque soir, je m'entraîne devant mon miroir.", action: "regarder", planType: "action" }, DIST, "")).toBe("heros");
    expect(roleAttenduDeScene({ narration: "J'ai ramassé chaque orange en silence. Elle me regardait.", action: "ramasser", planType: "action" }, DIST, "")).toBe("heros");
    expect(sujetDeScene({ narration: "Dans ma rue, on n'a pas le droit de dire bonjour avant midi. Moi, c'est Noé.", action: "marcher" }, DIST)).toBe("heros");
  });
  test("chaque rôle garde la même apparence rendue (haut, peau, cheveux, coupe)", () => {
    for (const [role, ok] of Object.entries(MES.apparence_coherente)) expect({ role, ok }).toEqual({ role, ok: true });
    const sigs = Object.values(MES.references).map((r: any) => r.sig);
    expect(new Set(sigs).size).toBe(sigs.length);
    expect(Object.keys(MES.references).sort()).toEqual(["central", "heros", "invite:voisin", "secondaire"]);
    const noe = MES.beats.filter((b: any) => b.role_attendu === "heros").map((b: any) => b.apparence_visible && [b.apparence_visible.shirt, b.apparence_visible.skin, b.apparence_visible.hair, b.apparence_visible.cut].join("|"));
    expect(noe.length).toBe(4); // scènes 1, 7, 10, 18
    expect(new Set(noe).size).toBe(1);
    expect(noe[0]).toBe(`${"#f0c020"}|#c88f5e|#c9a06a|curly`);
    const mamie = MES.beats.filter((b: any) => b.role_attendu === "central").map((b: any) => b.apparence_visible && b.apparence_visible.shirt);
    expect(mamie.length).toBe(4); // scènes 8, 13, 14, 17
    expect(new Set(mamie)).toEqual(new Set(["#2e8b57"]));
    const voisin = MES.beats.filter((b: any) => b.role_attendu === "invite:voisin").map((b: any) => b.apparence_visible && b.apparence_visible.shirt);
    expect(voisin.length).toBe(2); // scènes 4 et 15
    expect(new Set(voisin).size).toBe(1);
  });
});

describe("série 30 — 4. expressions tirées du verbe et de l'émotion de la phrase", () => {
  test("R1 : expression attendue = expression visible sur les 15 plans avec visage (solo + foules)", () => {
    expect(MES.synthese.expressions_ok).toBe(MES.synthese.expressions_total);
    expect(MES.synthese.expressions_total).toBe(15);
    for (const b of MES.beats) expect({ scene: b.scene, ok: b.expression_conforme }).toEqual({ scene: b.scene, ok: true });
    for (const b of MES.beats) {
      if (typeof b.expression_visible !== "string") continue;
      expect(b.expression_visible).not.toBe("sad");
    }
  });
  test("pas de visage boudeur sur sourire, bravo, offre", () => {
    expect(emotionDeScene({ action: "sourire", narration: "Elle m'a seulement tapoté l'épaule : « Bravo, petit." })).toBe("happy");
    expect(emotionDeScene({ action: "donner", narration: "Mamie Odette m'a répondu : « Bonjour Noé, tu veux une orange ?" })).toBe("happy");
    expect(emotionDeScene({ action: "applaudir", narration: "Tout le monde a applaudi." })).toBe("happy");
    // l'humeur de scène (champ mood) ne pilote plus le visage
    expect(emotionDeScene({ action: "sourire", narration: "Bravo !", mood: "sad" })).toBe("happy");
    expect(emotionDeScene({ action: "donner", narration: "Elle offre une orange.", mood: "angry" })).toBe("happy");
    expect(MES.beats[12].expression_visible).toBe("happy"); // s13 Bravo
    expect(MES.beats[16].expression_visible).toBe("happy"); // s17 orange
    expect(MES.beats[17].expression_visible).toBe("think"); // s18 question, pas de moue
  });
  test("émotions de base : colère, joie, surprise, tristesse, réflexion", () => {
    expect(emotionDeScene({ action: "frapper", narration: "Il frappe avec une baguette." })).toBe("angry");
    expect(emotionDeScene({ action: "crier", narration: "Il crie sa colère." })).toBe("angry");
    expect(emotionDeScene({ action: "crier", narration: "La rue se met à crier bonjour." })).toBe("happy");
    expect(emotionDeScene({ action: "tomber", narration: "Elle est tombée devant moi." })).toBe("shock");
    expect(emotionDeScene({ action: "pleurer", narration: "Elle pleure près de la porte." })).toBe("sad");
    expect(emotionDeScene({ action: "regarder", narration: "Il regarde le miroir." })).toBe("think");
    expect(emotionDeScene({ action: "marcher", narration: "Noé marche dans la rue." })).toBe("neutral");
  });
});

describe("série 30 — 5. test geste corrigé", () => {
  test("« la porte est fermée » est un état, pas le geste fermer ; pousser reste accepté", () => {
    expect(verbesJoues("Le palier reste silencieux. La porte est fermée.")).not.toContain("fermer");
    expect(gesteConforme("Le palier reste silencieux. La porte est fermée.", "pousser")).toBe(true);
    expect(gesteConforme("Le palier reste silencieux. La porte est fermée.", "fermer")).toBe(true);
  });
  test("« Sami a fermé la porte » reste bien le geste fermer", () => {
    expect(verbesJoues("Sami a fermé la porte.")).toContain("fermer");
    expect(gesteConforme("Sami a fermé la porte.", "pousser")).toBe(false);
    expect(gesteConforme("Sami a fermé la porte.", "fermer")).toBe(true);
  });
});
