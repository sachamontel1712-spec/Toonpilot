/**
 * La question « activité » : dite « visible sur le site », bornée, et inerte.
 *
 * Le texte du commerçant entre dans la description de la page. Il doit donc être
 * échappé : un `<script>` tapé dans la fiche ressort en texte, jamais en balise.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-activite-"));

const { creerClient, repondre, regenerer } = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

const question = (id: string) =>
  creerClient({ nom: "Commerce de l'activité" }).fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "activite");

describe("la question « activité »", () => {
  test("la fiche dit « visible sur le site » et la longueur est bornée", () => {
    const q = question("x")!;
    expect(q).toBeTruthy();
    expect(`${q.aide} ${q.court}`).toContain("Visible sur le site");
    expect(Number((q as any).max)).toBeLessThanOrEqual(120);
  });

  test("un texte avec des balises reste du texte dans la page", () => {
    const c = creerClient({ nom: "Commerce de l'injection" });
    const mechant = `<script>alert("x")</script> & "guillemets"`;
    repondre(c.id, "activite", { valeur: mechant, etat: "public_sur" });
    const html = regenerer(c.id).html;
    /* Aucune balise exécutable, et le texte est échappé. */
    expect(html).not.toMatch(/<script>alert/i);
    expect(html).toContain("&lt;script&gt;");
    /* Le texte reste du texte : aucun code exécutable, et la balise est échappée
       dans la description comme dans le corps. */
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    /* Et les guillemets du texte ne cassent aucune balise. */
    expect(html).toContain("&amp; &quot;guillemets&quot;");
  });
});
