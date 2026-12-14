/**
 * La boutique simple : une page produits, un bouton « Commander », aucun paiement.
 *
 * Douze produits au plus, un prix TTC obligatoire, et un texte tapé dans la fiche
 * qui reste du texte — dans la page comme dans le lien mailto.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-produits-"));

const { creerClient, repondre, regenerer, lireClient } = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

const produit = (n: number, extra: Record<string, unknown> = {}) => ({
  nom: "Produit " + n,
  prix: n + ",00 €",
  description: "Description du produit " + n,
  disponible: true,
  ...extra,
});

function ficheAvec(produits: unknown[]) {
  const c = creerClient({ nom: "Commerce des produits" });
  repondre(c.id, "produits", { valeur: produits, etat: "public_sur" });
  repondre(c.id, "email", { valeur: "contact@exemple.fr", etat: "public_sur" });
  const dossier = join(process.env.MONTAJ_CLIENTS_DIR!, c.id);
  const site = regenerer(c.id);
  const page = existsSync(join(dossier, "produits.html")) ? readFileSync(join(dossier, "produits.html"), "utf8") : "";
  return { id: c.id, page, html: site.html, dossier };
}

describe("la page produits", () => {
  test("sans produit : aucune page, aucun lien", () => {
    const { page, html } = ficheAvec([]);
    expect(page).toBe("");
    expect(html).not.toContain("produits.html");
  });

  test("un produit : une carte et un bouton Commander", () => {
    const { page } = ficheAvec([produit(1)]);
    expect((page.match(/<article class="carte">/g) || []).length).toBe(1);
    expect(page).toContain("Commander");
    expect(page).toContain(" TTC");
    expect(page).toContain("Modèle de départ à relire par le commerçant");
  });

  test("douze produits passent, le treizième est refusé avec un message", () => {
    const douze = ficheAvec(Array.from({ length: 12 }, (_, i) => produit(i + 1)));
    expect((douze.page.match(/<article class="carte">/g) || []).length).toBe(12);
    const treize = ficheAvec(Array.from({ length: 13 }, (_, i) => produit(i + 1)));
    expect((treize.page.match(/<article class="carte">/g) || []).length).toBe(12);
    /* Le message vient du moteur : treize produits, douze publiés. */
    const site = regenerer(treize.id);
    expect(JSON.stringify(site.bloquants)).toContain("13 produits");
    expect(JSON.stringify(site.bloquants)).toContain("le maximum est 12");
  });

  test("un produit sans prix est refusé, et le dit", () => {
    const { page, id } = ficheAvec([produit(1), { nom: "Sans prix", prix: "", description: "" }]);
    expect((page.match(/<article class="carte">/g) || []).length).toBe(1);
    const site = regenerer(id);
    expect(JSON.stringify(site.bloquants)).toContain("sans prix");
  });

  test("un texte avec des balises reste du texte, et le lien mailto est encodé", () => {
    const mechant = `<script>alert("x")</script> & "guillemets"`;
    const { page } = ficheAvec([produit(1, { nom: mechant })]);
    expect(page).not.toMatch(/<script>alert/i);
    expect(page).toContain("&lt;script&gt;");
    const lien = (page.match(/href="(mailto:[^"]+)"/) || [])[1] || "";
    expect(lien).toStartWith("mailto:contact@exemple.fr?subject=");
    /* Aucun guillemet brut, aucun chevron dans l'adresse. */
    expect(lien).not.toMatch(/["<>]/);
    expect(lien).toContain("%3Cscript%3E");
  });

  test("des produits forcent la vente en ligne : la CGV est produite", () => {
    const { dossier, page } = ficheAvec([produit(1)]);
    expect(existsSync(join(dossier, "cgv.html"))).toBe(true);
    expect(page).toContain('href="cgv.html"');
  });

  test("la page tient sous 20 000 octets et porte sa politique de sécurité", () => {
    const { page } = ficheAvec(Array.from({ length: 12 }, (_, i) => produit(i + 1)));
    expect(Buffer.byteLength(page, "utf8")).toBeLessThan(20_000);
    expect(page).toContain("Content-Security-Policy");
    expect(page).not.toContain("<!--");
  });
});
