/**
 * Le rôle et l'ordre des photos, côté serveur : la fiche les garde, le site les
 * suit. Sept contrôles, aucune photo de client : les fichiers sont fabriqués ici
 * dans un dossier temporaire.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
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
  exporterSite,
  preparerPhoto,
  photoGrande,
  produireGrande,
  fichierPhoto,
  largeurAffichee,
  ROLES_PHOTO,
  rolePhotoValide,
} = await import("../clients");

/* Effaçe les copies -grand d'une fiche : on simule une grande copie manquante. */
function clientsEffacerGrandes(id: string) {
  const d = join(process.env.MONTAJ_CLIENTS_DIR!, id, "photos");
  for (const f of readdirSync(d)) if (/-grand\.(jpg|png|webp)$/i.test(f)) rmSync(join(d, f), { force: true });
}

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

/* Le nom d'une photo sans son extension : la principale devient <nom>-grand. */
const nomSansExt = (src: string) => (src.split("/").pop() || "").replace(/\.\w+$/, "");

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

  test("l'ordre et les rôles survivent au rechargement et au redémarrage", async () => {
    const c = creerClient({ nom: "Commerce de l'ordre" });
    for (const n of [1, 2, 3]) ajouterPhoto(c.id, { octets: jpeg(n), type: "image/jpeg", alt: "Photo de l'ordre " + n });
    const avant = photosDe(c.id).map((p) => p.src);
    /* L'utilisateur met C en tête, puis A : l'ordre devient C, A, B. */
    ordonnerPhotos(c.id, [avant[2], avant[0]]);
    changerRolePhoto(c.id, avant[2], "facade");
    const attendu = [avant[2], avant[0], avant[1]].map((s) => s.split("/").pop());

    /* Rechargement : la fiche est relue depuis le disque. */
    expect(photosDe(c.id).map((p) => p.src.split("/").pop())).toEqual(attendu);
    expect(photosDe(c.id)[0].role).toBe("facade");

    /* Redémarrage du serveur : un second processus relit la même fiche. */
    const script = `
      process.env.MONTAJ_CLIENTS_DIR = ${JSON.stringify(process.env.MONTAJ_CLIENTS_DIR)};
      const { lireClient } = await import(${JSON.stringify(join(import.meta.dir, "..", "clients.ts"))});
      const q = lireClient(${JSON.stringify(c.id)}).fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos");
      console.log(JSON.stringify(q.valeur.map((p) => [p.src.split("/").pop(), p.role])));
    `;
    const proc = Bun.spawn([process.execPath, "-e", script], { stdout: "pipe", stderr: "pipe" });
    const sortie = await new Response(proc.stdout).text();
    await proc.exited;
    const relu = JSON.parse(sortie.trim().split("\n").pop() || "[]");
    expect(relu.map((x: string[]) => x[0])).toEqual(attendu);
    expect(relu[0][1]).toBe("facade");
  });

  test("le site met la façade en premier, puis les rôles dans leur ordre", () => {
    const { id, srcs } = lier(3);
    changerRolePhoto(id, srcs[0], "detail");
    changerRolePhoto(id, srcs[1], "produit");
    changerRolePhoto(id, srcs[2], "facade");
    const html = regenerer(id).html;
    const ordre = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(ordre.length).toBe(3);
    expect(ordre[0]).toContain(nomSansExt(srcs[2]));
    expect(ordre[1]).toContain(nomSansExt(srcs[1]));
    expect(ordre[2]).toContain(nomSansExt(srcs[0]));
    /* La photo principale part tout de suite, sous un nom de fichier réel. */
    const nomPrincipal = srcs[2].split("/").pop()!.replace(/\.\w+$/, "");
    expect(html).toMatch(new RegExp("src=\"[^\"]*" + nomPrincipal + "(-grand)?\\.[a-z]+\"[^>]*loading=\"eager\""));
    /* Aucun paramètre dans une adresse d'image. */
    expect(html).not.toMatch(/<img [^>]*\?/);
  });

  test("deux photos en façade : la première sert, l'autre reste dans la fiche", () => {
    const { id, srcs } = lier(2);
    changerRolePhoto(id, srcs[0], "facade");
    changerRolePhoto(id, srcs[1], "facade");
    const html = regenerer(id).html;
    const imgs = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBe(1);
    expect(imgs[0]).toContain(nomSansExt(srcs[0]));
    /* Aucune photo refusée : les deux sont dans la fiche. */
    expect(photosDe(id).length).toBe(2);
  });

  test("une photo à classer s'affiche après celles qui ont un rôle", () => {
    const { id, srcs } = lier(2);
    changerRolePhoto(id, srcs[1], "avant");
    const html = regenerer(id).html;
    const imgs = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBe(2);
    expect(imgs[0]).toContain(nomSansExt(srcs[1]));
    expect(imgs[1]).toContain(nomSansExt(srcs[0]));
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
  const nom = src.split("/").pop()!;
  /* La copie 900 px, comme le fait la route d'envoi. */
  await preparerPhoto(c.id, nom);
  return { id: c.id, src, nom };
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
    await produireGrande(id);
    const html = regenerer(id).html;
    expect(html).toMatch(new RegExp(nom.replace(/\.\w+$/, "") + "-grand\\.[a-z]+"));
    expect(html).not.toMatch(/<img [^>]*\?/);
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

  test("une photo de 600 px reste à 600 px : aucun agrandissement", async () => {
    const { id, nom } = await photoDe(600, 3);
    changerRolePhoto(id, photosDe(id)[0].src, "facade");
    regenerer(id);
    const g = await photoGrande(id, nom);
    expect(await largeurDe(g!.fichier)).toBe(600);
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
    /* Comme la route : la nouvelle principale a sa copie avant la page. */
    await produireGrande(a.id);
    const html = regenerer(a.id).html;
    expect(html).toMatch(new RegExp(base1 + "-grand\\.[a-z]+"));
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
    expect(imgs[0]).toContain(nomSansExt(k));
    expect(imgs[1]).toContain(nomSansExt(a));
  });
});

describe("le dossier livré", () => {
  const dossierLivre = (id: string) => join(process.env.MONTAJ_CLIENTS_DIR!, id, "livraison");
  const imagesLivre = (id: string) => {
    const d = join(dossierLivre(id), "images");
    return readdirSync(d).sort();
  };
  const largeurFichier = async (f: string) => Math.round(Number((await new Image(await Bun.file(f).bytes()).metadata()).width) || 0);

  test("chaque image a un vrai nom, présent dans le dossier, à sa largeur", async () => {
    const a = await photoDe(2000, 5);
    const octetsB = await imageDe(1800);
    ajouterPhoto(a.id, { octets: octetsB, type: "image/jpeg", alt: "Deuxième photo du site", largeur: 1800 });
    await preparerPhoto(a.id, nomSansExt(photosDe(a.id)[1].src) + ".jpg");
    const s0 = photosDe(a.id)[0].src;
    changerRolePhoto(a.id, s0, "facade");
    const exporte = await exporterSite(a.id);
    const index = readFileSync(join(dossierLivre(a.id), "index.html"), "utf8");
    /* Aucune adresse d'image ne porte de paramètre. */
    expect(index).not.toMatch(/<img [^>]*\?/);
    expect(index).not.toContain("/photos/");
    const srcs = [...index.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(srcs.length).toBe(2);
    const larg = [];
    for (const src of srcs) {
      /* Le fichier existe, et c'est bien celui que la page nomme. */
      expect(existsSync(join(dossierLivre(a.id), src))).toBe(true);
      larg.push(await largeurFichier(join(dossierLivre(a.id), src)));
    }
    /* La façade part en 1 600 px, l'autre en 900 px. */
    expect(larg[0]).toBe(1600);
    expect(larg[1]).toBe(900);
    /* Le dossier porte ces deux photos : le WebP et son repli JPEG chacune. */
    const fichiersImages = imagesLivre(a.id);
    expect(fichiersImages.length).toBe(4);
    expect(exporte.fichiers.filter((f) => f.nom.startsWith("images/")).length).toBe(4);
    expect(fichiersImages.filter((f) => f.endsWith(".webp")).length).toBe(2);
    expect(fichiersImages.filter((f) => /\.(jpg|png)$/.test(f)).length).toBe(2);
    /* Comme un hébergeur statique : chaque adresse de la page a son fichier. */
    for (const m of index.matchAll(/<source [^>]*srcset="([^"]+)"/g)) {
      expect(existsSync(join(dossierLivre(a.id), m[1]))).toBe(true);
    }
    /* Le repli est là : le WebP en source, le JPEG en image. */
    expect(index).toMatch(/<picture><source srcset="[^"]*\.webp" type="image\/webp"><img src="[^"]*\.(jpg|png)"/);
    expect(readdirSync(join(process.env.MONTAJ_CLIENTS_DIR!, a.id, "livraison"))).not.toContain("photos");
    /* Le fichier lourd d'origine ne part pas. */
    expect(exporte.fichiers.some((f) => /^images\/p_[a-z0-9]+\.(jpg|png)$/.test(f.nom))).toBe(false);
    /* Le cache long des images est écrit dans _headers. */
    const entetes = readFileSync(join(dossierLivre(a.id), "_headers"), "utf8");
    expect(entetes).toContain("/images/*");
    expect(entetes).toContain("immutable");
  });

  test("une grande copie manquante donne la 900 px, jamais un lien mort", async () => {
    const a = await photoDe(2000, 6);
    changerRolePhoto(a.id, photosDe(a.id)[0].src, "facade");
    regenerer(a.id);
    /* L'original disparaît : la grande copie ne peut plus être faite. */
    clientsEffacerGrandes(a.id);
    rmSync(fichierPhoto(a.id, photosDe(a.id)[0].src.split("/").pop()!)!, { force: true });
    await exporterSite(a.id);
    const index = readFileSync(join(dossierLivre(a.id), "index.html"), "utf8");
    const srcs = [...index.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(srcs.length).toBe(1);
    expect(existsSync(join(dossierLivre(a.id), srcs[0]))).toBe(true);
    expect(await largeurFichier(join(dossierLivre(a.id), srcs[0]))).toBe(900);
    expect(index).not.toMatch(/<img [^>]*\?/);
  });

  test("les copies restent sous les plafonds de poids", async () => {
    const a = await photoDe(2400, 7);
    const src = photosDe(a.id)[0].src;
    const nom = src.split("/").pop()!;
    changerRolePhoto(a.id, src, "facade");
    const g = await photoGrande(a.id, nom);
    /* 300 ko au plus pour la principale. */
    expect(g!.octets).toBeLessThanOrEqual(300 * 1024);
    expect(g!.largeur).toBe(1600);
    /* Le poids réel est noté dans la fiche : l'app le montre. */
    await produireGrande(a.id);
    expect(Number((photosDe(a.id)[0] as any).grande?.octets)).toBeLessThanOrEqual(300 * 1024);
    /* La copie 900 px reste sous 150 ko. */
    const prep = await preparerPhoto(a.id, nom);
    expect(prep!.jpeg || prep!.webp).toBeLessThanOrEqual(150 * 1024);
  });

  test("une fiche sans photo s'exporte : aucune image, rien de cassé", async () => {
    const c = creerClient({ nom: "Commerce sans photo" });
    const res = await exporterSite(c.id);
    const index = readFileSync(join(dossierLivre(c.id), "index.html"), "utf8");
    expect(index).not.toMatch(/<img [^>]*\/photos\//);
    expect(index).not.toContain("images/");
    /* Aucun fichier d'image n'est livré pour rien. */
    expect(existsSync(join(dossierLivre(c.id), "images"))).toBe(false);
    expect(res.fichiers.some((f) => f.nom.startsWith("images/"))).toBe(false);
    /* Et la page tient debout : cap, style, script. */
    expect(index).toContain("<title>");
    expect(res.fichiers.some((f) => f.nom === "index.html")).toBe(true);
  });

  test("la largeur notée est celle qu'on voit : la rotation EXIF compte", async () => {
    /* Une photo 1 200 x 900, tournée à droite par son EXIF : on la voit 900 de large. */
    const source = await Bun.file(join(import.meta.dir, "../../niches/exemples/boulanger/apercu.png")).bytes();
    const droite = await new Image(source).resize(1200, 900).jpeg({ quality: 85 }).bytes();
    const tiff = new Uint8Array([
      0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00,
      0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    const charge = new Uint8Array(6 + tiff.length);
    charge.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 0);
    charge.set(tiff, 6);
    const taille = charge.length + 2;
    const app1 = new Uint8Array(2 + taille);
    app1.set([0xff, 0xe1, (taille >> 8) & 0xff, taille & 0xff], 0);
    app1.set(charge, 4);
    const tournee = new Uint8Array(droite.length + app1.length);
    tournee.set(droite.subarray(0, 2), 0);
    tournee.set(app1, 2);
    tournee.set(droite.subarray(2), 2 + app1.length);
    /* Le fichier brut est en paysage (1 200), l'image se voit en portrait (900). */
    expect(Math.round(Number((await new Image(tournee).metadata()).width))).toBe(900);
    expect(await largeurAffichee(tournee)).toBe(900);
    expect(await largeurAffichee(droite)).toBe(1200);
  });
});

test("le fichier de test fabrique bien un JPEG lisible", () => {
  const o = jpeg(1);
  expect(o[0]).toBe(0xff);
  expect(readFileSync(import.meta.filename).length).toBeGreaterThan(1000);
});
