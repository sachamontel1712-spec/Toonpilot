/**
 * Le rôle et l'ordre des photos, côté serveur : la fiche les garde, le site les
 * suit. Sept contrôles, aucune photo de client : les fichiers sont fabriqués ici
 * dans un dossier temporaire.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-roles-"));

const {
  creerClient,
  ajouterPhoto,
  changerRolePhoto,
  ordonnerPhotos,
  lireClient,
  regenerer,
  ROLES_PHOTO,
  rolePhotoValide,
} = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

/* Un JPEG minimal mais valide pour le serveur : 1,5 Ko de contenu. */
function jpeg(n: number): Uint8Array {
  const o = new Uint8Array(1500);
  o.set([0xff, 0xd8, 0xff, 0xe0], 0);
  for (let i = 4; i < o.length; i++) o[i] = (i * 31 + n * 17) & 0xff;
  return o;
}

function photosDe(id: string): { src: string; alt: string; role: string }[] {
  const q = lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos")!;
  return (q.valeur as any[]) || [];
}

function lier(n = 3): { id: string; srcs: string[] } {
  const c = creerClient({ nom: "Commerce des rôles " + n });
  for (let i = 1; i <= n; i++) {
    ajouterPhoto(c.id, { octets: jpeg(i), type: "image/jpeg", alt: "Photo numéro " + i });
  }
  return { id: c.id, srcs: photosDe(c.id).map((p) => p.src) };
}

describe("le rôle et l'ordre des photos", () => {
  test("une photo ajoutée est « à classer », jamais rangée d'office", () => {
    const { id, srcs } = lier(2);
    expect(srcs.length).toBe(2);
    expect(photosDe(id).map((p) => p.role)).toEqual(["", ""]);
    expect(rolePhotoValide("n-importe-quoi")).toBe("");
    expect(rolePhotoValide("facade")).toBe("facade");
  });

  test("le rôle choisi est écrit dans la fiche et relu au rechargement", () => {
    const { id, srcs } = lier(2);
    changerRolePhoto(id, srcs[1], "equipe");
    const relu = lireClient(id)!;
    const q = relu.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos")!;
    expect((q.valeur as any[])[1].role).toBe("equipe");
    /* Un rôle inconnu ne casse rien : la photo redevient « à classer ». */
    changerRolePhoto(id, srcs[1], "inventé");
    expect(photosDe(id)[1].role).toBe("");
  });

  test("l'ordre reçu est gardé, et une photo absente de la liste reste à la fin", () => {
    const { id, srcs } = lier(3);
    ordonnerPhotos(id, [srcs[2], srcs[0]]);
    expect(photosDe(id).map((p) => p.src)).toEqual([srcs[2], srcs[0], srcs[1]]);
    /* Une liste vide ne perd aucune photo. */
    ordonnerPhotos(id, []);
    expect(photosDe(id).length).toBe(3);
  });

  test("le site met la façade en premier, puis les rôles dans leur ordre", () => {
    const { id, srcs } = lier(3);
    changerRolePhoto(id, srcs[0], "detail");
    changerRolePhoto(id, srcs[1], "produit");
    changerRolePhoto(id, srcs[2], "facade");
    const html = regenerer(id).html;
    const ordre = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(ordre.length).toBe(3);
    expect(ordre[0]).toContain(srcs[2].split("/").pop()!);
    expect(ordre[1]).toContain(srcs[1].split("/").pop()!);
    expect(ordre[2]).toContain(srcs[0].split("/").pop()!);
    /* La photo principale part tout de suite. */
    expect(html).toMatch(new RegExp("src=\"[^\"]*" + srcs[2].split("/").pop() + "\"[^>]*loading=\"eager\""));
  });

  test("deux photos en façade : la première sert, l'autre reste dans la fiche", () => {
    const { id, srcs } = lier(2);
    changerRolePhoto(id, srcs[0], "facade");
    changerRolePhoto(id, srcs[1], "facade");
    const html = regenerer(id).html;
    const imgs = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBe(1);
    expect(imgs[0]).toContain(srcs[0].split("/").pop()!);
    /* Aucune photo refusée : les deux sont dans la fiche. */
    expect(photosDe(id).length).toBe(2);
  });

  test("une photo à classer s'affiche après celles qui ont un rôle", () => {
    const { id, srcs } = lier(2);
    changerRolePhoto(id, srcs[1], "avant");
    const html = regenerer(id).html;
    const imgs = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBe(2);
    expect(imgs[0]).toContain(srcs[1].split("/").pop()!);
    expect(imgs[1]).toContain(srcs[0].split("/").pop()!);
    expect(html).not.toMatch(/photo à venir|Vos photos arriveront|Photo d'exemple/i);
  });

  test("la table des rôles est la même dans l'app, le serveur et le moteur", async () => {
    const paires = (t: string) =>
      JSON.stringify([...t.matchAll(/cle: "([a-z]+)", titre: "([^"]+)"/g)].map((m) => [m[1], m[2]]));
    const moteur = await Bun.file(join(import.meta.dir, "../../niches/generateur/moteur.js")).text();
    const web = await Bun.file(join(import.meta.dir, "../../web/js/views/clients.js")).text();
    const serveur = JSON.stringify(ROLES_PHOTO.map((r) => [r.cle, r.titre]));
    expect(serveur).toBe(paires(moteur));
    expect(serveur).toBe(paires(web));
    expect(ROLES_PHOTO.length).toBe(6);
  });
});

test("le fichier de test fabrique bien un JPEG lisible", () => {
  const o = jpeg(1);
  expect(o[0]).toBe(0xff);
  expect(readFileSync(import.meta.filename).length).toBeGreaterThan(1000);
});
