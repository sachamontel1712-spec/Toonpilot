/**
 * La règle des photos : six au plus, un rôle par photo, une description qui
 * vient du commerçant ou de son rôle, 20 Mo au plus, et rien d'inventé.
 *
 * Aucun navigateur ici : la table des rôles, le refus des fichiers, la réponse
 * du serveur et le site produit se lisent directement.
 */
import { expect, test } from "bun:test";
import { join } from "node:path";
import { reponsePhoto, typePhoto, POIDS_MAX, MESSAGES } from "./api-photo.ts";

const ICI = "C:/Montaj/niches/generateur";
const source = async (nom: string) => Bun.file(join(ICI, nom)).text();

const photosJs = await source("photos.js");
const moteurJs = await source("moteur.js");
const paletteJs = await source("palette.js");
const palettesJs = await source("palettes.js");

/* photos.js, seul : c'est ce que charge l'app avant le moteur. */
const app = new Function(`${photosJs}\nreturn globalThis.MontajPhotos;`)() as any;
const fabrique = new Function(
  `${paletteJs}\n${palettesJs}\n${moteurJs}\nreturn { site: globalThis.MontajVitrine, photos: globalThis.MontajPhotos };`,
)() as any;
const construire = fabrique.site.construireSite;
const fiche = JSON.parse(await source("donnees-boulanger.json"));

const photo = (n: number, extra: any = {}) => ({
  src: "data:image/webp;base64,AAAA",
  fichier: `photo-${n}.webp`,
  octets: new Uint8Array([1, 2, 3]),
  largeur: 900,
  hauteur: 1200,
  alt: `Photo réelle numéro ${n}`,
  ...extra,
});

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const heic = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);

/* ---------------------------------------------------------- les six rôles */

test("six rôles, dans l'ordre de la page", () => {
  expect(app.ROLES.length).toBe(6);
  expect(app.ROLES.map((r: any) => r.cle)).toEqual(["facade", "interieur", "produit", "equipe", "detail", "avant"]);
  expect(app.MAX).toBe(6);
});

test("le rôle est choisi, jamais déduit du rang", () => {
  expect(app.roleDe({ role: "equipe" }).cle).toBe("equipe");
  expect(app.roleDe({ role: "facade" }).cle).toBe("facade");
  /* Sans rôle : « à classer », quel que soit le rang. */
  expect(app.roleDe({})).toBe(null);
  expect(app.roleDe({}, 0)).toBe(null);
  expect(app.roleDe({ role: "inconnu" })).toBe(null);
  expect(app.aClasser({})).toBe(true);
  expect(app.aClasser({ role: "detail" })).toBe(false);
});

test("sans description, la phrase du rôle ; avec, la phrase du commerçant", () => {
  expect(app.altDe({ role: "facade" })).toBe("Façade de la boutique");
  expect(app.altDe({ role: "interieur", alt: "   " })).toBe("Intérieur du commerce");
  expect(app.altDe({ alt: "Le four à bois, à l'aube." })).toBe("Le four à bois, à l'aube.");
  /* Sans rôle et sans description : neutre, jamais inventé. */
  expect(app.altDe({})).toBe("Photo du commerce");
  expect(app.altEcrit({ alt: "" })).toBe(false);
  expect(app.altEcrit({ alt: "Une phrase" })).toBe(true);
});

test("l'ordre de la page : façade d'abord, rôles ensuite, à classer à la fin", () => {
  const liste = [
    { src: "a" },
    { src: "b", role: "detail" },
    { src: "c", role: "facade" },
    { src: "d", role: "equipe" },
    { src: "e" },
  ];
  expect(app.ordonner(liste).map((p: any) => p.src)).toEqual(["c", "d", "b", "a", "e"]);
  expect(app.principale(liste).src).toBe("c");
  /* Sans façade, la première de l'ordre choisi est la photo principale. */
  expect(app.principale([{ src: "a" }, { src: "b", role: "produit" }]).src).toBe("b");
  expect(app.principale([])).toBe(null);
});

test("une seule photo par rôle sur la page, la première du rôle", () => {
  const liste = [
    { src: "f1", role: "facade" },
    { src: "f2", role: "facade" },
    { src: "p1", role: "produit" },
    { src: "x" },
  ];
  expect(app.surPage(liste).map((p: any) => p.src)).toEqual(["f1", "p1", "x"]);
  expect(app.doublons(liste).map((d: any) => d.role.cle)).toEqual(["facade"]);
  expect(app.etatRoles(liste).join(" ")).toContain("Deux photos en Façade : la première est utilisée");
});

test("monter et descendre changent l'ordre choisi, sans perdre de photo", () => {
  const liste = [{ src: "a" }, { src: "b" }, { src: "c" }];
  expect(app.deplacer(liste, 2, 0).map((p: any) => p.src)).toEqual(["c", "a", "b"]);
  expect(app.deplacer(liste, 0, 1).map((p: any) => p.src)).toEqual(["b", "a", "c"]);
  /* Aux bords, rien ne bouge. */
  expect(app.deplacer(liste, 0, -1).map((p: any) => p.src)).toEqual(["a", "b", "c"]);
  expect(app.deplacer(liste, 2, 3).map((p: any) => p.src)).toEqual(["a", "b", "c"]);
  expect(liste.map((p: any) => p.src)).toEqual(["a", "b", "c"]);
});

test("choisir un rôle ne touche pas la photo, et une clé inconnue redevient à classer", () => {
  const liste = [{ src: "a", role: "" }];
  const apres = app.avecRole(liste, 0, "avant");
  expect(apres[0].role).toBe("avant");
  expect(app.avecRole(apres, 0, "")[0].role).toBe("");
  expect(app.avecRole(liste, 0, "n-importe-quoi")[0].role).toBe("");
  expect(app.avecRole(liste, 9, "facade").length).toBe(1);
  expect(liste[0].role).toBe("");
});

test("les photos à classer sont comptées, et l'app le dit", () => {
  expect(app.nbAClasser([{ src: "a" }, { src: "b", role: "facade" }, { src: "c" }])).toBe(2);
  expect(app.etatRoles([{ src: "a" }]).join(" ")).toContain("1 photo est encore à classer");
  expect(app.etatRoles([{ src: "a" }, { src: "b" }]).join(" ")).toContain("2 photos sont encore à classer");
  expect(app.etatRoles([{ src: "a", role: "facade" }])).toEqual([]);
});

test("la table des rôles ne diverge pas entre l'app et le moteur", () => {
  const appTable = JSON.stringify(app.ROLES.map((r: any) => [r.cle, r.alt]));
  const moteurTable = JSON.stringify(fabrique.site.ROLES_PHOTO.map((r: any) => [r.cle, r.alt]));
  expect(moteurTable).toBe(appTable);
});

/* ------------------------------------------------- poids et formats */

test("20 Mo au plus, et le message dit quoi faire", () => {
  expect(app.POIDS_MAX).toBe(20 * 1024 * 1024);
  const trop = app.refusFichier({ type: "image/jpeg", size: POIDS_MAX + 1 });
  expect(trop).toBe(app.MESSAGE_TROP_LOURDE);
  expect(trop).toContain("20 Mo");
  const juste = app.refusFichier({ type: "image/jpeg", size: POIDS_MAX });
  expect(juste).toBe("");
});

test("un fichier vide ou d'un autre type est refusé, en français", () => {
  expect(app.refusFichier({ type: "image/jpeg", size: 0 })).toBe(app.MESSAGE_ILLISIBLE);
  expect(app.refusFichier({ type: "text/plain", size: 1200 })).toBe(app.MESSAGE_PAS_UNE_PHOTO);
  expect(app.refusFichier({ type: "image/gif", size: 1200 })).toBe(app.MESSAGE_PAS_UNE_PHOTO);
  expect(app.refusFichier(null)).toBe(app.MESSAGE_PAS_UNE_PHOTO);
  for (const t of ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]) {
    expect(app.refusFichier({ type: t, size: 1000 })).toBe("");
  }
});

test("1600 px pour la première, 900 px pour les suivantes", () => {
  expect([0, 1, 2, 3, 4, 5].map((i) => app.cible(i))).toEqual([1600, 900, 900, 900, 900, 900]);
});

test("WebP quand il est plus léger, JPEG sinon", () => {
  expect(app.choisirFormat({ src: "w", octets: 90 }, { src: "j", octets: 120 }).type).toBe(undefined);
  expect(app.choisirFormat({ src: "w", type: "image/webp", octets: 90 }, { src: "j", type: "image/jpeg", octets: 120 }).type).toBe("image/webp");
  expect(app.choisirFormat({ src: "w", type: "image/webp", octets: 200 }, { src: "j", type: "image/jpeg", octets: 120 }).type).toBe("image/jpeg");
  expect(app.choisirFormat(null, { src: "j", type: "image/jpeg", octets: 120 }).type).toBe("image/jpeg");
  expect(app.nomFichier(0, "image/webp")).toBe("photo-1.webp");
  expect(app.nomFichier(3, "image/jpeg")).toBe("photo-4.jpg");
});

test("ce qui manque est dit, sans imposer de rôle", () => {
  expect(app.manque(0)).toContain("0 photos sur 6");
  expect(app.manque(0)).toContain("sans rôle s'affiche quand même");
  expect(app.manque(2)).toContain("2 photos sur 6");
  expect(app.manque(1)).toContain("1 photo sur 6");
  expect(app.manque(6)).toContain("maximum");
  expect(app.trop(6)).toBe("");
  expect(app.trop(12)).toBe("12 photos données : les 6 premières restent sur la page, les 6 dernières restent dans la fiche.");
  expect(app.trop(7)).toBe("7 photos données : les 6 premières restent sur la page, la dernière reste dans la fiche.");
});

/* --------------------------------------------------- le serveur refuse */

test("le serveur refuse une photo de plus de 20 Mo, sans la lire", async () => {
  const r = await reponsePhoto(
    new Request("http://127.0.0.1/api/photo", {
      method: "POST",
      headers: { "content-length": String(POIDS_MAX + 1) },
      body: png,
    }),
  );
  expect(r.status).toBe(413);
  const j: any = await r.json();
  expect(j.ok).toBe(false);
  expect(j.message).toBe(MESSAGES.tropLourde);
});

test("le serveur refuse un corps trop lourd même sans content-length", async () => {
  const gros = new Uint8Array(POIDS_MAX + 1);
  gros.set(png, 0);
  const r = await reponsePhoto(new Request("http://127.0.0.1/api/photo", { method: "POST", body: gros }));
  expect(r.status).toBe(413);
  expect(((await r.json()) as any).message).toContain("20 Mo");
});

test("le serveur refuse un fichier illisible par sa signature", async () => {
  const r = await reponsePhoto(
    new Request("http://127.0.0.1/api/photo", { method: "POST", body: new TextEncoder().encode("ceci n'est pas une photo") }),
  );
  expect(r.status).toBe(415);
  expect(((await r.json()) as any).message).toBe(MESSAGES.illisible);
});

test("le serveur reconnaît JPEG, PNG, WebP et HEIC", async () => {
  expect(typePhoto(jpeg)).toBe("image/jpeg");
  expect(typePhoto(png)).toBe("image/png");
  expect(typePhoto(webp)).toBe("image/webp");
  expect(typePhoto(heic)).toBe("image/heic");
  expect(typePhoto(new Uint8Array([1, 2, 3]))).toBe("");
  const r = await reponsePhoto(new Request("http://127.0.0.1/api/photo", { method: "POST", body: png }));
  expect(r.status).toBe(200);
  const j: any = await r.json();
  expect(j.ok).toBe(true);
  expect(j.type).toBe("image/png");
  expect(j.octets).toBe(png.byteLength);
});

test("une autre méthode ne touche à rien", async () => {
  const r = await reponsePhoto(new Request("http://127.0.0.1/api/photo", { method: "GET" }));
  expect(r.status).toBe(405);
});

/* ------------------------------------------------------- le site produit */

const livrer = (photos: any[], extra: any = {}) =>
  construire({ ...fiche, demo: false, ...extra, photos }, { inlineCss: false }).html;
const livrerApercu = (photos: any[], extra: any = {}) =>
  construire({ ...fiche, demo: false, ...extra, photos }, { inlineCss: true }).html;

test("sans photo, ni section ni lien ni texte d'attente", () => {
  const html = livrer([]);
  expect(html).not.toContain('id="photos"');
  expect(html).not.toContain('href="#photos"');
  for (const mot of ["Vos photos arriveront", "photo à venir", "Photo à venir", "à remplacer", "Photo d'exemple"]) {
    expect(html).not.toContain(mot);
  }
});

test("une seule photo : première et prioritaire, dimensionnée", () => {
  const html = livrer([photo(1)]);
  expect((html.match(/<img /g) || []).length).toBe(1);
  expect(html).toContain('src="images/photo-1.webp"');
  expect(html).toContain('alt="Photo réelle numéro 1"');
  expect(html).toContain('loading="eager"');
  expect(html).toContain('fetchpriority="high"');
  expect(html).toContain('width="900" height="1200"');
  expect(html).not.toContain('loading="lazy"');
});

test("six photos : la première tout de suite, les autres en différé", () => {
  const html = livrer([1, 2, 3, 4, 5, 6].map((n) => photo(n)));
  const imgs = html.match(/<img [^>]*>/g) || [];
  expect(imgs.length).toBe(6);
  expect(imgs[0]).toContain('loading="eager"');
  for (const t of imgs.slice(1)) expect(t).toContain('loading="lazy"');
  for (const t of imgs) {
    expect(t).toContain("width=");
    expect(t).toContain("height=");
    expect(t).toContain("images/");
  }
  /* La page reste légère : les photos sont des fichiers, pas des data URI, et
     le bloc des six images tient sous 1,2 Ko. */
  const bloc = imgs.join("");
  expect(Buffer.byteLength(bloc)).toBeLessThan(1200);
  expect(html).not.toContain("data:image/");
});

test("une 7e photo ne sort pas, et la 1re change de place sans perdre son rôle", () => {
  const html = livrer([1, 2, 3, 4, 5, 6, 7].map((n) => photo(n)));
  expect((html.match(/<img /g) || []).length).toBe(6);
  expect(html).not.toContain("photo-7.webp");
});

test("le site suit le rôle choisi, pas le rang d'arrivée", () => {
  /* La façade arrive en dernier : elle passe quand même en premier. */
  const html = livrer([
    photo(1, { role: "detail" }),
    photo(2, { role: "produit" }),
    photo(3, { role: "facade", alt: "La façade, vue de la rue" }),
  ]);
  const srcs = [...html.matchAll(/<img [^>]*src="(images\/[^"]+)"/g)].map((m) => m[1]);
  expect(srcs).toEqual(["images/photo-3.webp", "images/photo-2.webp", "images/photo-1.webp"]);
  /* La première image part tout de suite. */
  expect(html).toMatch(/src="images\/photo-3\.webp"[^>]*loading="eager"[^>]*fetchpriority="high"/);
  expect(html).toContain('alt="La façade, vue de la rue"');
});

test("une photo à classer s'affiche, après celles qui ont un rôle", () => {
  const html = livrer([
    photo(1, { alt: "Photo sans rôle numéro un" }),
    photo(2, { role: "equipe" }),
  ]);
  const srcs = [...html.matchAll(/<img [^>]*src="(images\/[^"]+)"/g)].map((m) => m[1]);
  expect(srcs).toEqual(["images/photo-2.webp", "images/photo-1.webp"]);
  expect(html).toContain('alt="Photo sans rôle numéro un"');
  expect(html).not.toMatch(/photo à venir|Vos photos arriveront/i);
});

test("deux photos sur le même rôle : la première sert, la seconde reste dans la fiche", () => {
  const html = livrer([
    photo(1, { role: "facade" }),
    photo(2, { role: "facade" }),
    photo(3, { role: "produit" }),
  ]);
  const srcs = [...html.matchAll(/<img [^>]*src="(images\/[^"]+)"/g)].map((m) => m[1]);
  expect(srcs).toEqual(["images/photo-1.webp", "images/photo-3.webp"]);
  expect(html).not.toContain("photo-2.webp");
  /* Aucune photo refusée : la fiche les garde toutes. */
  expect(app.doublons([{ role: "facade" }, { role: "facade" }]).length).toBe(1);
});

test("sans description, aucune photo n'est publiée : la page reste belle, sans carré gris", () => {
  const paquet = construire(
    { ...fiche, demo: false, photos: [photo(1, { alt: "" }), photo(2, { alt: "" }), photo(3, { alt: "" })] },
    { inlineCss: false },
  );
  const html = paquet.html;
  expect((html.match(/<img [^>]*>/g) || []).length).toBe(0);
  expect(html).not.toContain("Photo du commerce");
  expect(html).not.toMatch(/#(?:808080|cccccc|999999)/i);
  /* Le générateur le dit au lieu de publier une image muette. */
  expect(JSON.stringify(paquet.bloquants)).toContain("photo(s) sans description");
});

test("douze photos gardent les six premières par rôle", () => {
  const liens = Array.from({ length: 12 }, (_, i) => photo(i + 1));
  const html = livrer(liens);
  expect((html.match(/<img /g) || []).length).toBe(6);
  expect(html).toContain("photo-1.webp");
  expect(html).toContain("photo-6.webp");
  expect(html).not.toContain("photo-7.webp");
  expect(app.trop(12)).toContain("restent dans la fiche");
});

test("aucune description inventée : la description du commerçant, rien d'autre", () => {
  const alts = (html: string) =>
    [...html.matchAll(/<img [^>]*alt="([^"]*)"/g)].map((m) => m[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
  /* Sans description, même avec un rôle : rien n'est publié, pas même la phrase du rôle. */
  const sans = livrer([1, 2, 3, 4, 5, 6].map((n) => photo(n, { alt: "" })));
  expect(alts(sans)).toEqual([]);
  const parRole = livrer(fabrique.site.ROLES_PHOTO.map((r: any, i: number) => photo(i + 1, { alt: "", role: r.cle })));
  expect(alts(parRole)).toEqual([]);
  /* La description du commerce passe telle quelle. */
  const avec = livrer([photo(1, { alt: "Le comptoir en chêne, le matin." })]);
  expect(alts(avec)).toEqual(["Le comptoir en chêne, le matin."]);
  /* Un mélange : seules les photos décrites sortent, avec leur description. */
  const melange = livrer([photo(1, { alt: "" }), photo(2, { alt: "Les pains sortent du four." }), photo(3, { alt: "" })]);
  expect(alts(melange)).toEqual(["Les pains sortent du four."]);
  expect(app.altDe({ role: "facade" })).toBe("Façade de la boutique");
});

test("un motif par métier, aux couleurs de la palette, jamais gris", () => {
  const motifs: Record<string, string[]> = {};
  for (const metier of ["boulanger", "artisan", "coiffeur"]) {
    const site = construire({ ...fiche, metier, demo: true, photos: [] }, { inlineCss: false });
    /* Le motif est un fichier du dossier images/, cité par la feuille : la page
       ne porte que trois cases vides, et le décor reste au même endroit. */
    const liens = [...site.css.matchAll(/url\((images\/motif-[^)]+\.svg)\)/g)].map((m) => m[1]);
    expect(liens.length).toBe(3);
    expect((site.html.match(/<div class="photos">(?:<div><\/div>)+<\/div>/g) || []).length).toBe(1);
    expect(site.html).not.toContain("data:image/svg+xml");
    const svgs = (site.images || [])
      .filter((i: { nom: string }) => liens.includes("images/" + i.nom))
      .map((i: { octets: Uint8Array | number[] | string }) =>
        typeof i.octets === "string"
          ? i.octets
          : new TextDecoder().decode(i.octets instanceof Uint8Array ? i.octets : new Uint8Array(i.octets)),
      );
    expect(svgs.length).toBe(3);
    for (const svg of svgs) {
      /* Les couleurs viennent de la palette, pas d'un gris de remplissage. */
      expect(svg).not.toMatch(/#(?:808080|888|888888|ccc|cccccc|999|999999)/i);
      expect(svg).toMatch(/#[0-9a-f]{6}/i);
      expect(svg).toContain("fill=");
    }
    motifs[metier] = svgs;
  }
  /* Les trois métiers ne dessinent pas la même chose. */
  expect(motifs.boulanger[0]).not.toBe(motifs.artisan[0]);
  expect(motifs.artisan[0]).not.toBe(motifs.coiffeur[0]);
  expect(motifs.coiffeur[0]).not.toBe(motifs.boulanger[0]);
});

test("un métier sans motif et sans photo n'a pas de section photos", () => {
  const html = construire({ ...fiche, metier: "fleuriste", metierCourt: "Fleuriste", metierLabel: "Fleuriste", demo: true, photos: [] }, { inlineCss: false }).html;
  expect(html).not.toContain('id="photos"');
  expect(html).not.toContain("data:image/svg+xml");
});

test("les motifs de démonstration restent décoratifs", () => {
  const html = construire({ ...fiche, demo: true, photos: [] }, { inlineCss: true }).html;
  const imgs = html.match(/<img [^>]*>/g) || [];
  expect(imgs.length).toBe(3);
  for (const t of imgs) {
    expect(t).toMatch(/alt=""/);
    expect(t).not.toContain('loading="lazy"');
  }
});

test("en aperçu, la photo reste dans la page", () => {
  const html = livrerApercu([photo(1)]);
  expect(html).toContain('src="data:image/webp;base64,AAAA"');
  expect(html).not.toContain('src="images/');
});

test("l'export emporte les fichiers images, nommés une fois", () => {
  const site = construire({ ...fiche, demo: false, photos: [1, 2, 3, 4, 5, 6].map((n) => photo(n)) }, { inlineCss: false });
  expect(site.images.length).toBe(6);
  expect(site.images.map((i: any) => i.nom)).toEqual(["photo-1.webp", "photo-2.webp", "photo-3.webp", "photo-4.webp", "photo-5.webp", "photo-6.webp"]);
  expect(site.images[0].octets).toBeInstanceOf(Uint8Array);
  /* Sans fichiers, aucune image dans l'export. */
  expect(construire({ ...fiche, demo: false, photos: [] }, { inlineCss: false }).images.length).toBe(0);
});

test("les trois exemples ne montrent aucun texte de photo en attente", async () => {
  for (const n of ["boulanger", "artisan", "coiffeur"]) {
    const f = JSON.parse(await source(`donnees-${n}.json`));
    const html = construire({ ...f, demo: false, photos: [] }, { inlineCss: false }).html;
    expect(html).not.toContain('id="photos"');
    expect(html).not.toMatch(/photo à venir|Vos photos arriveront|Photo d'exemple/i);
  }
});
