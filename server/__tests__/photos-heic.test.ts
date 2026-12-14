/**
 * Un fichier HEIC est refusé avec une phrase claire, avant tout calcul.
 *
 * Aucun vrai HEIC dans le dépôt : le fichier d'essai est fabriqué à la main,
 * avec un en-tête « ftyp » et une marque de la famille HEIF. Bun sait décoder
 * le HEIC, mais les navigateurs non : mieux vaut refuser que livrer une photo
 * que le client ne verra pas.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-heic-"));

const { creerClient, ajouterPhoto, estHeic, REFUS_HEIC, lireClient } = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

/** Un faux HEIC : la boîte « ftyp » et sa marque, puis 2 ko de contenu. */
function heic(marque = "heic", taille = 2048): Uint8Array {
  const o = new Uint8Array(taille);
  o.set([0x00, 0x00, 0x00, 0x18], 0);
  o.set(Buffer.from("ftyp", "latin1"), 4);
  o.set(Buffer.from(marque, "latin1"), 8);
  for (let i = 12; i < taille; i++) o[i] = (i * 37) & 0xff;
  return o;
}

const photosDe = (id: string) =>
  (lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!.valeur as any[]) || [];

describe("un HEIC est refusé, avec une phrase claire", () => {
  test("l'en-tête suffit à reconnaître un HEIC", () => {
    expect(estHeic(heic("heic"))).toBe(true);
    expect(estHeic(heic("mif1"))).toBe(true);
    /* Un JPEG n'est pas un HEIC. */
    const jpg = new Uint8Array(2048);
    jpg.set([0xff, 0xd8, 0xff, 0xe0], 0);
    expect(estHeic(jpg)).toBe(false);
  });

  test("le refus dit quoi faire, en français", () => {
    const c = creerClient({ nom: "Commerce HEIC" });
    let message = "";
    try {
      ajouterPhoto(c.id, { octets: heic("heic"), type: "image/heic", alt: "Photo d'iPhone" });
    } catch (e: any) {
      message = e.message;
    }
    expect(message).toBe(REFUS_HEIC);
    expect(message).toContain("HEIC");
    expect(message).toContain("Réglages > Appareil photo > Formats > Le plus compatible");
  });

  test("un HEIC annoncé sans type est refusé aussi, et rien n'est écrit", () => {
    const c = creerClient({ nom: "Commerce HEIC muet" });
    expect(() => ajouterPhoto(c.id, { octets: heic("heix"), type: "", alt: "Photo d'iPhone" })).toThrow(/HEIC/);
    /* Aucune photo dans la fiche, aucun fichier dans le dossier des photos. */
    expect(photosDe(c.id).length).toBe(0);
    const dossier = join(process.env.MONTAJ_CLIENTS_DIR!, c.id, "photos");
    if (existsSync(dossier)) expect(readdirSync(dossier).length).toBe(0);
  });
});
