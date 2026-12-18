/**
 * Série 29 (ajout) — titres à l'écran OFF par défaut, foules aérées
 * (5–7 figurants, 2 rangées en quinconce, espace libre ≥ 35 % de la largeur
 * de corps, aucune paire qui se touche, tous entiers).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { drawOverlay, drawSceneTitre } from "../../web/js/render.js";
import { beatsDuFilm } from "../beats.ts";

const MES = JSON.parse(readFileSync("livrables/mesures_gestes_v29.json", "utf8"));

function ctxEspion() {
  const appels: { m: string; args: any[] }[] = [];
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
    set(t, p, v) {
      if (typeof p === "string") t[p] = v;
      return true;
    },
  });
  return { ctx, appels };
}

describe("série 29 ajout — titres à l'écran OFF par défaut", () => {
  const scene: any = { narration: "Bonjour la rue", text: "rue", titre: "BONJOUR", start: 0, dur: 3, audioDur: 3 };
  const style: any = { palette: {}, look: "toon" };

  test("aucun titre dessiné quand le réglage est OFF (absent ou false)", () => {
    for (const settings of [{ tweaks: {} }, { tweaks: { titres: false } }, {}, undefined] as any[]) {
      const { ctx, appels } = ctxEspion();
      drawSceneTitre(ctx, 1080, 1920, style, scene, 1, 1, settings, "street");
      expect(appels.length).toBe(0);
    }
  });

  test("titres dessinés quand le réglage est ON", () => {
    const { ctx, appels } = ctxEspion();
    drawSceneTitre(ctx, 1080, 1920, style, scene, 1, 1, { tweaks: { titres: true } }, "street");
    const textes = appels.filter((a) => a.m === "fillText").map((a) => String(a.args[0]));
    expect(textes.join(" ")).toContain("BONJOUR");
    // le titre est en haut de l'image (zone ≥ 6 % de la hauteur), pas en bas
    const y = appels.filter((a) => a.m === "fillText").map((a) => Number(a.args[2]));
    expect(Math.min(...y)).toBeLessThan(1920 * 0.3);
  });

  test("OFF ne change pas les sous-titres (mêmes appels, mêmes positions) et laisse le haut vide", () => {
    const video: any = { scenes: [scene] };
    const timeline: any = { scenes: [scene], total: 3, endStart: 3 };
    const rendu = (titres: boolean) => {
      const { ctx, appels } = ctxEspion();
      drawOverlay(ctx, 1080, 1920, style, video, timeline, { tweaks: { captions: true, titres } }, 1.1);
      return appels
        .filter((a) => a.m === "fillText" || a.m === "strokeText")
        .map((a) => [a.m, String(a.args[0]), Math.round(Number(a.args[1])), Math.round(Number(a.args[2]))]);
    };
    const off = rendu(false);
    const on = rendu(true);
    expect(off.length).toBeGreaterThan(0);
    expect(on.length).toBeGreaterThan(off.length);
    // les sous-titres (premiers appels, avant le titre) sont identiques au pixel près
    expect(on.slice(0, off.length)).toEqual(off);
    expect(on.some((c) => c[1] === "BONJOUR")).toBe(true);
    expect(off.some((c) => c[1] === "BONJOUR")).toBe(false);
    // OFF n'ajoute aucun appel de texte au sous-titre (3 passes : contour x2 + plein)
    expect(off.length).toBe(3);
    // la zone libérée en haut n'ajoute rien : seuls les appels du titre manquent
    expect(on.length).toBeGreaterThan(off.length);
  });

  test("réglage par défaut serveur et case de l'écran de création : OFF", () => {
    const db = readFileSync("server/db.ts", "utf8");
    expect(db).toContain("titres: false");
    const create = readFileSync("web/js/views/create.js", "utf8");
    expect(create).toContain("const titresOn = tw.titres === true;");
  });
});

describe("série 29 ajout — foules aérées (R1, planches au milieu du plan)", () => {
  test("5 à 7 figurants sur 2 rangées, tous entiers, aucune paire qui se touche", () => {
    const foules = MES.beats.filter((b: any) => b.planType === "foule");
    expect(foules.map((b: any) => b.idx + 1)).toEqual([2, 5, 6, 16]);
    for (const b of foules) {
      const f = b.figurants;
      expect(f).toBeTruthy();
      expect(f.n).toBeGreaterThanOrEqual(5);
      expect(f.n).toBeLessThanOrEqual(7);
      expect(f.rangees).toBe(2);
      expect(f.entiers).toBe(f.n);
      expect(f.tetesCoupees).toBe(0);
      expect(f.chevauchement).toBe(0);
      expect(f.paires_touchees).toBe(0);
      expect(f.espace_min_pct).toBeGreaterThanOrEqual(35);
      expect(f.largeur_corps_px).toBeGreaterThan(0);
    }
  });

  test("le générateur plafonne les foules à 7 figurants", () => {
    const b = beatsDuFilm([
      { narration: "Tout le monde applaudit.", action: "applaudir" },
      { narration: "Tout le monde crie.", action: "crier", figurants: 12 },
    ]);
    expect(b[0].type).toBe("foule");
    expect(b[0].figurants).toBeGreaterThanOrEqual(5);
    expect(b[0].figurants).toBeLessThanOrEqual(7);
    expect(b[1].figurants).toBe(7);
  });
});
