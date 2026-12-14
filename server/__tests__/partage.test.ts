/**
 * og:image n'existe que si un domaine est renseigné.
 *
 * Une adresse relative ne sert à aucune messagerie : sans domaine, pas de
 * balise. Avec un domaine, l'adresse est absolue et commence par http.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-partage-"));

const { creerClient, repondre, regenerer, ajouterPhoto, lireClient } = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

/** Une vraie photo : l'aperçu d'un exemple, réduit. Le serveur refuse les faux fichiers. */
async function petitePhoto(): Promise<Uint8Array> {
  const I = (Bun as any).Image;
  const source = await Bun.file(join(import.meta.dir, "..", "..", "niches", "exemples", "boulanger", "apercu.png")).bytes();
  return await new I(source).resize(600, 450).jpeg({ quality: 80 }).bytes();
}

describe("og:image suit le domaine de la fiche", () => {
  test("sans domaine : aucune balise og:image, et aucune adresse relative", async () => {
    const c = creerClient({ nom: "Commerce sans domaine" });
    ajouterPhoto(c.id, { octets: await petitePhoto(), type: "image/jpeg", alt: "Devanture du commerce" });
    const html = regenerer(c.id).html;
    expect(html).not.toContain('property="og:image"');
    expect(html).not.toMatch(/property="og:image"[^>]*content="/);
    /* Le reste de la carte d'aperçu est là. */
    expect(html).toContain('property="og:title"');
  });

  test("avec un domaine : une adresse absolue", async () => {
    const c = creerClient({ nom: "Commerce avec domaine" });
    ajouterPhoto(c.id, { octets: await petitePhoto(), type: "image/jpeg", alt: "Devanture du commerce" });
    repondre(c.id, "domaine", { valeur: "https://boulangerie-essai.fr/", etat: "public_sur" });
    expect(String((lireClient(c.id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "domaine") || {}).valeur || "")).toContain("boulangerie-essai.fr");
    const html = regenerer(c.id).html;
    const m = html.match(/property="og:image" content="([^"]+)"/);
    expect(m).not.toBeNull();
    expect(m![1]).toStartWith("https://boulangerie-essai.fr/");
    /* Une seule barre après le domaine, et pas de double. */
    expect(m![1]).not.toContain("//images");
  });
});
