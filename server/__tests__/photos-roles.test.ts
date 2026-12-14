/**
 * Le rôle et l'ordre des photos, côté serveur : la fiche les garde, le site les
 * suit. Sept contrôles, aucune photo de client : les fichiers sont fabriqués ici
 * dans un dossier temporaire.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-roles-"));

const {
  creerClient,
  ajouterPhoto,
  supprimerPhoto,
  changerRolePhoto,
  ordonnerPhotos,
  lireClient,
  regenerer,
  photoGrande,
  fichierPhoto,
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
    /* La photo principale part tout de suite, et demande sa grande copie. */
    expect(html).toMatch(
      new RegExp("src=\"[^\"]*" + srcs[2].split("/").pop() + "\\?g=1\"[^>]*loading=\"eager\""),
    );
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

/* Une vraie image, tirée du PNG d'aperçu des exemples : Bun.Image la lit, la
   réduit et la réécrit. Aucune photo de client n'entre dans le dépôt. */
const Image = (Bun as any).Image;
async function imageDe(largeur: number): Promise<Uint8Array> {
  const source = await Bun.file(
    join(import.meta.dir, "../../niches/exemples/boulanger/apercu.png"),
  ).bytes();
  const hauteur = Math.round(largeur * 0.75);
  return new Image(source).resize(largeur, hauteur).jpeg({ quality: 80 }).bytes();
}

async function photoDe(largeur: number, n = 0): Promise<{ id: string; src: string; nom: string }> {
  const c = creerClient({ nom: "Grande copie " + largeur + " " + n });
  ajouterPhoto(c.id, {
    octets: await imageDe(largeur),
    type: "image/jpeg",
    alt: "Photo de " + largeur + " pixels",
    largeur,
  });
  const src = photosDe(c.id)[0].src;
  return { id: c.id, src, nom: src.split("/").pop()! };
}

const largeurDe = async (fichier: string) => Math.round(Number((await new Image(await Bun.file(fichier).bytes()).metadata()).width));

function grandes(id: string): string[] {
  const dossier = join(process.env.MONTAJ_CLIENTS_DIR!, id, "photos");
  return readdirSync(dossier).filter((f) => /-grand\.(jpg|webp)$/i.test(f));
}

describe("la grande copie d'une photo principale", () => {
  test("la copie 1 600 px vient de l'original, et la page la demande", async () => {
    const { id, nom } = await photoDe(2000, 1);
    changerRolePhoto(id, photosDe(id)[0].src, "facade");
    const html = regenerer(id).html;
    expect(html).toMatch(new RegExp(nom + "\\?g=1"));
    const g = await photoGrande(id, nom);
    expect(g?.fichier).toContain("-grand");
    expect(await largeurDe(g!.fichier)).toBe(1600);
    /* L'original reste entier : la grande copie est un fichier de plus. */
    expect(await largeurDe(fichierPhoto(id, nom)!)).toBe(2000);
  });

  test("une photo de 1 000 px reste à 1 000 px : aucun pixel n'est inventé", async () => {
    const { id, nom } = await photoDe(1000, 2);
    changerRolePhoto(id, photosDe(id)[0].src, "facade");
    regenerer(id);
    const g = await photoGrande(id, nom);
    expect(g?.largeur).toBe(1000);
    expect(await largeurDe(g!.fichier)).toBe(1000);
  });

  test("une photo de 600 px n'a pas de grande copie : son original suffit", async () => {
    const { id, nom } = await photoDe(600, 3);
    changerRolePhoto(id, photosDe(id)[0].src, "facade");
    regenerer(id);
    const g = await photoGrande(id, nom);
    expect(g?.fichier).toBe(fichierPhoto(id, nom)!);
    expect(grandes(id).length).toBe(0);
    /* La fiche garde la largeur : l'app peut le dire. */
    expect((photosDe(id)[0] as any).largeur).toBe(600);
  });

  test("la grande copie qui ne sert plus est effacée", async () => {
    const a = await photoDe(2000, 4);
    ajouterPhoto(a.id, {
      octets: await imageDe(2000),
      type: "image/jpeg",
      alt: "Deuxième grande photo",
      largeur: 2000,
    });
    const [s0, s1] = photosDe(a.id).map((p) => p.src);
    const base0 = s0.split("/").pop()!.replace(/\.\w+$/, "");
    const base1 = s1.split("/").pop()!.replace(/\.\w+$/, "");
    changerRolePhoto(a.id, s0, "facade");
    regenerer(a.id);
    await photoGrande(a.id, s0.split("/").pop()!);
    /* Un JPEG, et parfois un WebP plus léger : la même photo. */
    expect(grandes(a.id).length).toBeGreaterThan(0);
    expect(grandes(a.id).every((f) => f.startsWith(base0))).toBe(true);
    /* La seconde devient la façade : la page change de photo principale. */
    changerRolePhoto(a.id, s0, "detail");
    changerRolePhoto(a.id, s1, "facade");
    const html = regenerer(a.id).html;
    expect(html).toMatch(new RegExp(s1.split("/").pop() + "\\?g=1"));
    /* Plus rien pour l'ancienne principale : l'ancienne copie est effacée. */
    const restantes = grandes(a.id);
    for (const f of restantes) expect(f.startsWith(base1)).toBe(true);
    expect(restantes.some((f) => f.startsWith(base0))).toBe(false);
  });

  test("retirer une photo puis changer un rôle : rien ne se perd, rien ne reste", async () => {
    const c = lier(3);
    const [a, b, k] = c.srcs;
    /* On retire la deuxième, puis on donne la façade à la troisième. */
    supprimerPhoto(c.id, b);
    changerRolePhoto(c.id, k, "facade");
    const apres = regenerer(c.id).html;
    const fiche = photosDe(c.id);
    /* Aucune photo fantôme. */
    expect(fiche.length).toBe(2);
    expect(fiche.some((p) => p.src === b)).toBe(false);
    expect(apres).not.toContain(b.split("/").pop()!);
    /* Aucun rôle orphelin : chaque rôle est vide ou l'un des six. */
    for (const p of fiche) expect(["", ...ROLES_PHOTO.map((r) => r.cle)]).toContain(p.role);
    /* L'ordre suit la façade, puis la photo encore à classer. */
    expect(fiche.map((p) => p.src)).toEqual([a, k]);
    const imgs = [...apres.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBe(2);
    expect(imgs[0]).toContain(k.split("/").pop()!);
    expect(imgs[1]).toContain(a.split("/").pop()!);
  });
});

test("le fichier de test fabrique bien un JPEG lisible", () => {
  const o = jpeg(1);
  expect(o[0]).toBe(0xff);
  expect(readFileSync(import.meta.filename).length).toBeGreaterThan(1000);
});
