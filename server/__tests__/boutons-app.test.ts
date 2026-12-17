import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Le retour immédiat des boutons de l'app, et la pulsation de succès du
 * bouton « Site à jour ». Même comportement que le générateur : état pressé
 * en 60 ms, pulsation de 340 ms, les deux coupés en mouvement réduit.
 */
const RACINE = join(import.meta.dir, "..", "..");
const css = readFileSync(join(RACINE, "web", "app.css"), "utf8").replace(/\r\n/g, "\n");
const clients = readFileSync(join(RACINE, "web", "js", "views", "clients.js"), "utf8").replace(/\r\n/g, "\n");

describe("les boutons de l'app", () => {
  test("l'état pressé répond en 60 ms", () => {
    expect(css).toMatch(/\.btn:active:not\(:disabled\)\s*\{[^}]*transform:\s*scale\(0\.97\)[^}]*transition-duration:\s*60ms/);
  });

  test("la classe « succes » déclenche une pulsation de 340 ms", () => {
    expect(css).toMatch(/\.btn\.succes\s*\{\s*animation:\s*succes\s+340ms\s+ease;\s*\}/);
    expect(css).toContain("@keyframes succes");
  });

  test("le mouvement réduit coupe l'état pressé et la pulsation", () => {
    const bloc = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/);
    expect(bloc).not.toBeNull();
    expect(bloc![1]).toContain(".btn");
    expect(bloc![1]).toContain("button.btn:active:not(:disabled)");
    expect(bloc![1]).toContain(".btn.succes");
    expect(bloc![1]).toContain("transition: none");
    expect(bloc![1]).toContain("animation: none");
  });

  test("« Site à jour » pulse seulement quand le site est écrit", () => {
    expect(clients).toContain("const pulsationSucces = (el) =>");
    const corps = clients.slice(clients.indexOf("const mettreAJour = async (b) =>"));
    const fin = corps.indexOf("};");
    const fonction = corps.slice(0, fin);
    expect(fonction).toContain("await api(`/api/clients/${id}/site`");
    expect(fonction.indexOf("pulsationSucces(b)")).toBeGreaterThan(fonction.indexOf("await api("));
    expect(fonction.indexOf("pulsationSucces(b)")).toBeLessThan(fonction.indexOf("catch"));
    expect(clients).toContain('root.querySelector("#maj-site").onclick = (e) => mettreAJour(e.currentTarget);');
    expect(clients).toContain("if (barre) barre.onclick = () => mettreAJour(barre);");
  });
});
