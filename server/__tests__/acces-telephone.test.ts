import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * « Accès depuis le téléphone » : le code se demande, le lien se démarre depuis
 * l'app, et le code ne sort jamais par une porte non protégée.
 *
 * Les faits mesurables vivent dans niches/generateur/essais-ecran.ts (Chrome à
 * 390 px). Ici, on garde les règles de la source : la route qui rend le code,
 * celle qui le change, et l'écran qui le cache.
 */

const RACINE = join(import.meta.dir, "..", "..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf8").replace(/\r\n/g, "\n");
const index = lire("server/index.ts");
const acces = lire("server/acces.ts");
const ecran = lire("web/js/views/settings.js");
const css = lire("web/app.css");

const blocEtat = index.slice(index.indexOf('p === "/api/lien/etat"'), index.indexOf('p === "/api/lien/ouvrir"'));
const depart = index.indexOf('p === "/api/lien/nouveau-code"');
const blocNouveau = index.slice(depart, depart + 1500);

describe("le code d'accès", () => {
  test("il n'est rendu qu'au PC ou à une session déjà ouverte", () => {
    expect(blocEtat).toContain("estLocal(");
    expect(blocEtat).toContain("sessionDe(req)");
    expect(blocEtat).toContain("acces.code");
  });

  test("il ne part jamais sans session par une autre route", () => {
    /* Une seule route rend le code : elle vérifie une session. */
    const rendus = index.match(/acces\.code/g) || [];
    expect(rendus.length).toBeLessThanOrEqual(3);
    expect(blocNouveau).toContain("sessionDe(req)");
  });

  test("il ne s'écrit jamais dans un journal", () => {
    expect(index).not.toContain("CODE D'ACCES :");
    expect(index).not.toContain("console.log(`  CODE");
    /* Aucun appel de journal ne porte le code. */
    expect(/log\([^)]*acces\.code/.test(index)).toBe(false);
    /* Le masque reste branché : si un code passait, il sortirait masqué. */
    expect(index).toContain("ajouterSecretsMasques(() => [acces.code])");
  });

  test("un nouveau code se demande à une porte protégée", () => {
    expect(index).toContain('if (p === "/api/lien/nouveau-code" && method === "POST")');
    expect(blocNouveau).toContain("acces.regenerer()");
    expect(blocNouveau).toContain("estLocal(");
    expect(blocNouveau).toContain("sessionDe(req)");
    expect(blocNouveau).toContain("401");
  });

  test("le guichet sait changer son code et fermer les sessions", () => {
    expect(acces).toContain("regenerer(): { code: string; fermees: number }");
    expect(acces).toContain("this.sessions.clear();");
    expect(acces).toContain("this.essais.clear();");
  });
});

describe("l'écran « Accès depuis le téléphone »", () => {
  test("la carte porte ce nom, et rien d'autre", () => {
    expect(ecran).toContain("Accès depuis le téléphone");
    expect(ecran).not.toContain(">Accès par lien<");
  });

  test("le code est caché au repos", () => {
    expect(ecran).toContain("let codeVisible = false;");
    /* Le code n'entre dans la page que si on le demande. */
    const i = ecran.indexOf("codeVisible ?");
    const j = ecran.indexOf('id="lien-code-valeur"');
    const k = ecran.indexOf("lien-code-num");
    expect(i).toBeGreaterThan(-1);
    expect(j).toBeGreaterThan(i);
    expect(k).toBeGreaterThan(j);
  });

  test("un geste l'affiche, le même geste le cache", () => {
    expect(ecran).toContain('codeVisible ? "Masquer le code" : "Afficher le code"');
    expect(ecran).toContain("codeVisible = !codeVisible;");
    expect(ecran).toContain('aria-expanded="${codeVisible ? "true" : "false"}"');
  });

  test("les deux boutons disent l'état réel", () => {
    expect(ecran).toContain("Démarrer le lien");
    expect(ecran).toContain("Arrêter le lien");
    expect(ecran).toContain('"Lien actif"');
    expect(ecran).toContain('"Lien arrêté"');
    /* Le démarrage et l'arrêt passent par l'API, pas par le PC. */
    expect(ecran).toContain('api("/api/lien/ouvrir"');
    expect(ecran).toContain('api("/api/lien/couper"');
    expect(ecran).toContain("Copier le lien");
  });

  test("une panne se dit en une phrase", () => {
    /* Le message du serveur est affiché tel quel : pas de code d'erreur. */
    expect(ecran).toContain("toast(err.message, \"err\")");
    expect(ecran).toContain("lien.message");
  });

  test("« Nouveau code » prévient que les appareils devront le ressaisir", () => {
    expect(ecran).toContain('api("/api/lien/nouveau-code"');
    expect(ecran).toContain("devront le ressaisir");
    expect(ecran).toContain("Un nouveau code ferme les sessions ouvertes");
  });
});

describe("l'écran à 390 px", () => {
  test("le code se lit en gros, le lien se coupe proprement", () => {
    expect(css).toContain(".lien-code-num {");
    expect(css).toContain("font-size: 38px; letter-spacing: 10px;");
    expect(css).toContain("word-break: break-all; overflow-wrap: anywhere;");
  });
});
