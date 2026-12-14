/**
 * Le parcours complet, celui de Sacha : chercher un commerce au registre,
 * choisir le candidat, créer la fiche, répondre aux 27 questions de la feuille
 * d'appel, générer le site, vérifier les 20 règles, exporter les fichiers,
 * ouvrir la page.
 *
 * Aucun appel réseau réel : le registre est un faux serveur local
 * (MONTAJ_API / MONTAJ_OSM), et tout ce qui est écrit va dans un dossier
 * temporaire. Aucune donnée de client.
 *
 * Appelé par server/__tests__/parcours.test.ts, et lançable seul :
 *   bun run niches/generateur/parcours.ts
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import zlib from "node:zlib";

export type Mesure = { etape: string; ms: number; requetes: number; octets: number; note: string };

export type Resultat = {
  id: string;
  nom: string;
  etapes: Mesure[];
  totalMs: number;
  requetes: number;
  fichiers: { nom: string; octets: number }[];
  octetsSite: number;
  regles: { total: number; reussi: number; attente: number; aCorriger: number; sansObjet: number };
  rates: { id: string; message: string }[];
  marqueurs: number;
  photos: { mo: number; largeur: number; hauteur: number; octets: number; ms: number }[];
  liens: number;
  images: number;
  pages: string[];
  differents: string[];
  problemes: string[];
};

/* ---------------------------------------------------------------- le registre simulé */

/** Un candidat du registre, entièrement fictif. */
export const CANDIDAT = {
  siren: "123456789",
  siret: "12345678900012",
  nom: "Boulangerie de l'Essai",
  nom_complet: "boulangerie de l'essai",
  nom_raison_sociale: "BOULANGERIE DE L'ESSAI",
  etat_administratif: "A",
  statut_diffusion: "O",
  opposition_diffusion_commerciale: false,
  activite_principale: "10.71D",
  section_activite_principale: "C",
  adresse: "12 RUE DES TANNEURS 44190 EXEMPLE-SUR-LOIRE",
  codePostal: "44190",
  commune: "44190",
  code: "44190",
  activite: "Boulangerie et boulangerie-pâtisserie",
};

const entreprise = () => ({
  siren: CANDIDAT.siren,
  nom_complet: CANDIDAT.nom_complet,
  nom_raison_sociale: CANDIDAT.nom_raison_sociale,
  etat_administratif: "A",
  statut_diffusion: "O",
  opposition_diffusion_commerciale: false,
  activite_principale: CANDIDAT.activite_principale,
  section_activite_principale: "C",
  dirigeants: [{ nom: "Dupont", prenoms: "Jeanne", date_naissance: "1980-04" }],
  siege: {
    siret: CANDIDAT.siret,
    adresse: CANDIDAT.adresse,
    code_postal: CANDIDAT.codePostal,
    commune: CANDIDAT.commune,
    statut_diffusion_etablissement: "O",
  },
});

/** Le faux registre : deux routes, la recherche et Nominatim (vide). */
export function fauxRegistre() {
  let appels = 0;
  const serveur = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      const u = new URL(req.url);
      if (u.pathname.startsWith("/search")) {
        appels += 1;
        const corps = { results: [entreprise()] };
        return new Response(JSON.stringify(corps), { headers: { "content-type": "application/json" } });
      }
      if (u.pathname.startsWith("/nominatim")) {
        return new Response(JSON.stringify([]), { headers: { "content-type": "application/json" } });
      }
      return new Response("non", { status: 404 });
    },
  });
  return { url: `http://127.0.0.1:${serveur.port}`, serveur, appels: () => appels };
}

/* ---------------------------------------------------------------- l'app, prête à essayer */

const RACINE = join(import.meta.dir, "..", "..");
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Démarre le faux registre, puis l'app sur un port libre, avec un dossier de
 * fiches temporaire. Rend la base, le dossier, et une fonction pour tout
 * arrêter.
 */
export async function demarrer() {
  const registre = fauxRegistre();
  const dossier = mkdtempSync(join(tmpdir(), "montaj-parcours-"));
  const port = 15000 + Math.floor(Math.random() * 2000);
  const base = `http://127.0.0.1:${port}`;
  const enfant = Bun.spawn([process.execPath, "run", "server/index.ts"], {
    cwd: RACINE,
    env: {
      ...process.env,
      PORT: String(port),
      AUTOTOONS_PORT: "",
      MONTAJ_API: registre.url,
      MONTAJ_OSM: registre.url + "/nominatim",
      MONTAJ_CLIENTS_DIR: dossier,
    },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  let pret = false;
  for (let i = 0; i < 80 && !pret; i++) {
    try {
      pret = (await fetch(base + "/api/health")).ok;
    } catch {}
    if (!pret) await dormir(200);
  }
  const arreter = () => {
    try {
      enfant.kill();
    } catch {}
    try {
      registre.serveur.stop(true);
    } catch {}
    rmSync(dossier, { recursive: true, force: true });
  };
  if (!pret) {
    arreter();
    throw new Error("l'app n'a pas démarré");
  }
  return { base, dossier, arreter, enfant };
}

/* ---------------------------------------------------------------- le parcours */

type Groupe = { id: string; titre: string; questions: { id: string; question: string; genre?: string; valeur?: unknown; etat?: string }[] };
type Ecran = { groupes: Groupe[]; compte: { questions: number; feuille: number }; appel: { blocs: { id: string; posees: { id: string }[] }[] } };


/** Un PNG de bruit : des pixels différents partout, comme une vraie photo. */
export function pngBruit(largeur: number, hauteur: number, graine0 = 7): Uint8Array {
  const lignes: Buffer[] = [];
  let graine = graine0;
  for (let y = 0; y < hauteur; y++) {
    const ligne = Buffer.alloc(1 + largeur * 3);
    for (let x = 0; x < largeur; x++) {
      graine = (graine * 1103515245 + 12345) & 0x7fffffff;
      ligne[1 + x * 3] = graine & 0xff;
      ligne[2 + x * 3] = (graine >> 8) & 0xff;
      ligne[3 + x * 3] = (graine >> 16) & 0xff;
    }
    lignes.push(ligne);
  }
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  const morceau = (type: string, donnees: Buffer) => {
    const corps = Buffer.concat([Buffer.from(type, "ascii"), donnees]);
    let crc = 0xffffffff;
    for (const b of corps) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(donnees.length);
    const fin = Buffer.alloc(4);
    fin.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, corps, fin]);
  };
  const entete = Buffer.alloc(13);
  entete.writeUInt32BE(largeur, 0);
  entete.writeUInt32BE(hauteur, 4);
  entete[8] = 8;
  entete[9] = 2;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      morceau("IHDR", entete),
      morceau("IDAT", zlib.deflateSync(Buffer.concat(lignes))),
      morceau("IEND", Buffer.alloc(0)),
    ])
  );
}

/** L'orientation EXIF, comme un iPhone à la verticale : 6 = tournée d'un quart. */
function exifOrientation(valeur: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x0112, 10);
  tiff.writeUInt16LE(3, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt16LE(valeur, 18);
  tiff.writeUInt32LE(0, 22);
  const corps = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const entete = Buffer.alloc(4);
  entete[0] = 0xff;
  entete[1] = 0xe1;
  entete.writeUInt16BE(corps.length + 2, 2);
  return Buffer.concat([entete, corps]);
}

/** Une photo de téléphone : un VRAI JPEG, largeur × hauteur, orientation EXIF. */
export async function photoJpeg(largeur: number, hauteur: number, orientation = 1): Promise<Uint8Array> {
  const Image = (Bun as any).Image;
  const jpeg: Uint8Array = await new Image(pngBruit(largeur, hauteur)).jpeg({ quality: 92 }).bytes();
  if (orientation === 1) return jpeg;
  return new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), exifOrientation(orientation), jpeg.subarray(2)]));
}

/** Ce que Sacha répond aux 27 questions de la feuille, dans l'ordre de l'appel. */
const REPONSES: Record<string, string> = {
  interlocuteur: "Jeanne Dupont",
  telephone: "02 40 00 00 00",
  hlundi: "6h30-13h30, 15h-19h30",
  hmardi: "6h30-13h30, 15h-19h30",
  hmercredi: "6h30-13h30",
  hjeudi: "6h30-13h30, 15h-19h30",
  hvendredi: "6h30-13h30, 15h-19h30",
  hsamedi: "7h-13h",
  hdimanche: "fermé",
  services: "Pain au levain 3,90 €\nBaguette 1,10 €\nCroissant 1,20 €",
  specialite: "Le pain cuit au four à bois, avec la farine du moulin voisin",
  etape1: "Le client appelle ou passe, on note la commande",
  etape2: "On prépare la commande le matin même",
  etape3: "Le client passe la chercher avant midi",
  photos: "La vitrine, le fournil, le pain sur l'étal",
  adresse: "12 rue des Tanneurs",
  codePostal: "44190",
  m_editeur: "Boulangerie de l'Essai",
  m_forme: "SARL au capital de 5 000 €",
  m_siret: "123 456 789 00012",
  svc_reservation: "Non, aucune réservation",
  svc_click: "Non, pas de click and collect",
  svc_fidelite: "Oui, une carte de dix pains",
  v_livraison: "Le client vient chercher",
  rdv_jour: "mardi",
  rdv_heure: "9 h",
  email: "contact@boulangerie-essai.fr",
};

/** Les réponses que la feuille ne pose pas, mais que la page légale demande. */
const RESTE: Record<string, string> = {
  metier: "boulanger",
  ville: "Exemple-sur-Loire",
  accroche: "Le pain au levain, cuit au four à bois chaque matin",
  activite: "Boulangerie et boulangerie-pâtisserie, pain au levain",
  presentation:
    "La boulangerie de l'Essai cuit son pain au four à bois depuis 1998. Jeanne Dupont y vend aussi des viennoiseries faites le matin. Le moulin voisin fournit la farine.",
  paiements: "Carte bancaire, espèces, chèque",
  svc_emporter: "Oui, la commande à emporter",
  svc_rdv: "Non",
  v_vente: "non",
  formules: "",
  avis: "",
  zone: "",
  m_rcs: "123 456 789",
  m_tva: "FR 00 123456789",
  m_exploitantNom: "Dupont",
  m_exploitantPrenom: "Jeanne",
  m_siege: "12 rue des Tanneurs, 44190 Exemple-sur-Loire",
  m_directeur: "Jeanne Dupont",
  m_duree: "3 ans",
  m_hebergeurChoix: "autre",
  m_hebergeur: "Hébergeur de l'Essai",
  m_hebergeurAdresse: "1 rue de l'Essai, 44000 Nantes",
  m_hebergeurTel: "02 40 00 00 01",
};

const texte = (v: unknown) => String(v ?? "").trim();

/** Une question de liste attend une liste d'objets : on la range comme l'app. */
function valeurListe(genre: string | undefined, saisie: unknown, v: string) {
  if (!v) return "";
  if (genre === "liste" && saisie === "liste") {
    return v.split(",").map((x) => ({ nom: x.trim(), prix: "", detail: "" }));
  }
  if (genre === "liste") return v.split(",").map((x) => x.trim());
  return v;
}

export async function parcours(o: { base: string; dossier: string; nom?: string }): Promise<Resultat> {
  const base = o.base;
  const problemes: string[] = [];
  const etapes: Mesure[] = [];
  let requetes = 0;
  let t0 = performance.now();

  const appel = async (chemin: string, init: RequestInit = {}) => {
    requetes += 1;
    const r = await fetch(base + chemin, {
      ...init,
      headers: {
        ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}),
        ...(init.headers || {}),
        origin: base,
      },
    });
    const octets = (await r.clone().arrayBuffer()).byteLength;
    return { r, octets, js: async () => (await r.json()) as any };
  };
  const etape = (nom: string, requetesAvant: number, note: string, octets = 0) => {
    const ms = Math.round(performance.now() - t0);
    t0 = performance.now();
    etapes.push({ etape: nom, ms, requetes: requetes - requetesAvant, octets, note });
  };

  /* 1. Chercher le commerce au registre. */
  let n = requetes;
  const recherche = await appel("/api/recherche?nom=boulangerie&ville=Clisson");
  const res = await recherche.js();
  const candidats: any[] = res.candidats || res.resultats || res.results || [];
  if (!recherche.r.ok) problemes.push("recherche : " + recherche.r.status);
  if (!candidats.length) problemes.push("recherche : aucun candidat rendu par le registre");
  etape("chercher le commerce", n, candidats.length + " candidat(s)", recherche.octets);

  /* 2. Choisir le candidat : la fiche de pré-remplissage. */
  const c = candidats[0] || CANDIDAT;
  n = requetes;
  const q = ["siren", "nom", "adresse", "codePostal", "commune", "siret", "code", "activite"]
    .map((k) => k + "=" + encodeURIComponent(String(c[k] || "")))
    .join("&");
  const ficheRegistre = await appel("/api/fiche?" + q);
  const donnees = await ficheRegistre.js();
  const propositions: any[] = donnees.propositions || [];
  if (!propositions.length) problemes.push("fiche du registre : aucune proposition");
  etape("fiche du registre", n, propositions.length + " champ(s) pré-rempli(s)", ficheRegistre.octets);

  /* 3. Créer la fiche, avec ce que le registre a donné. */
  n = requetes;
  const creation = await appel("/api/clients", {
    method: "POST",
    body: JSON.stringify({
      nom: c.nom || c.nom_complet || o.nom || "Boulangerie de l'Essai",
      commune: c.commune || "Exemple-sur-Loire",
      metier: "boulanger",
      ...(c.adresse ? { adresse: c.adresse } : {}),
      ...(c.codePostal ? { codePostal: c.codePostal } : {}),
      ...(c.siret ? { siret: c.siret } : {}),
      ...(c.siren ? { siren: c.siren } : {}),
    }),
  });
  const cree = await creation.js();
  if (!creation.r.ok) throw new Error("création refusée : " + JSON.stringify(cree));
  const id: string = cree.client.id;
  const fiches = readdirSync(join(o.dossier, id));
  etape("créer la fiche", n, fiches.length + " fichier(s) écrits tout de suite", fiches.reduce((s, f) => s + statSync(join(o.dossier, id, f)).size, 0));

  /* 4. Répondre aux 27 questions, dans l'ordre des quatre blocs. */
  n = requetes;
  const avant = await appel("/api/clients/" + id);
  const ecran: Ecran = (await avant.js()).ecran;
  const ordre: string[] = ecran.appel.blocs.flatMap((b) => b.posees.map((x) => x.id));
  if (ordre.length !== 27) problemes.push("feuille : " + ordre.length + " questions au lieu de 27");
  const sansReponse = ordre.filter((x) => !REPONSES[x]);
  if (sansReponse.length) problemes.push("feuille : réponse manquante pour " + sansReponse.join(", "));
  let octetsReponses = 0;
  for (const question of ordre) {
    const r = await appel("/api/clients/" + id + "/answers", {
      method: "POST",
      body: JSON.stringify({ id: question, valeur: REPONSES[question] ?? "", etat: "public_sur" }),
    });
    octetsReponses += r.octets;
    if (!r.r.ok) problemes.push("réponse refusée : " + question);
  }
  etape("répondre aux 27 questions", n, ordre.length + " réponses écrites", octetsReponses);

  /* 5. Le reste de la fiche, ce que la feuille ne pose pas. */
  n = requetes;
  const apres = await appel("/api/clients/" + id);
  const ecranApres: Ecran = (await apres.js()).ecran;
  const toutes = ecranApres.groupes.flatMap((g) => g.questions);
  /* Ce que le registre a proposé porte encore « à demander » : Sacha le
     confirme champ par champ dans l'app, sinon la page le laisse « à compléter ». */
  const proposees = toutes.filter((x) => x.etat === "a_demander" && texte(x.valeur) !== "");
  for (const question of proposees) {
    const r = await appel("/api/clients/" + id + "/answers", {
      method: "POST",
      body: JSON.stringify({ id: question.id, valeur: question.valeur, etat: "public_sur" }),
    });
    if (!r.r.ok) problemes.push("confirmation refusée : " + question.id);
  }
  const restantes = toutes.filter((x) => texte(x.valeur) === "" && texte(RESTE[x.id]) !== "");
  for (const question of restantes) {
    await appel("/api/clients/" + id + "/answers", {
      method: "POST",
      body: JSON.stringify({ id: question.id, valeur: RESTE[question.id], etat: "public_sur" }),
    });
  }
  const aCompleter = ecranApres.groupes
    .flatMap((g) => g.questions)
    .filter((x) => texte(x.valeur) === "" && texte(RESTE[x.id]) === "" && x.etat !== "ne_sait_pas")
    .map((x) => x.id);
  etape(
    "compléter le reste de la fiche",
    n,
    proposees.length + " confirmée(s), " + restantes.length + " réponse(s), " + aCompleter.length + " laissée(s) vide(s)",
  );

  /* 5 bis. Les photos, celles que Sacha prend sur place : 4 Mo, puis 12 Mo. */
  n = requetes;
  const photos: { mo: number; largeur: number; hauteur: number; octets: number; ms: number }[] = [];
  let envoye = 0;
  for (const [l, h, alt] of [
    [2400, 1800, "La vitrine, vue de la rue"],
    [4000, 3000, "Le fournil, pendant la cuisson"],
  ]) {
    const jpeg = await photoJpeg(l, h);
    envoye += jpeg.byteLength;
    const t = performance.now();
    const photo = await appel("/api/clients/" + id + "/photos", {
      method: "POST",
      headers: { "x-alt": encodeURIComponent(alt), "content-type": "image/jpeg" },
      body: jpeg,
    });
    const ms = Math.round(performance.now() - t);
    if (!photo.r.ok) {
      problemes.push("photo refusée : " + photo.r.status + " " + (await photo.r.text()).slice(0, 80));
      continue;
    }
    const ficheApres = await (await fetch(base + "/api/clients/" + id)).json();
    const liste: any[] = ficheApres.client.fiche.groupes
      .flatMap((g: any) => g.questions)
      .find((q: any) => q.id === "photos")?.valeur || [];
    const derniere = liste[liste.length - 1];
    if (!derniere?.src) {
      problemes.push("photo : la fiche ne la garde pas");
      continue;
    }
    /* La page reçoit la version réduite : largeur 900, et pas 4 Mo. */
    const servie = await fetch(base + derniere.src);
    if (!servie.ok) {
      problemes.push("photo : le site ne sert pas " + derniere.src + " (" + servie.status + ")");
      continue;
    }
    const octets = (await servie.arrayBuffer()).byteLength;
    const meta = await new (Bun as any).Image(new Uint8Array(await (await fetch(base + derniere.src)).arrayBuffer())).metadata();
    if (Number(meta.width) !== 900) problemes.push("photo : " + meta.width + " px de large au lieu de 900");
    if (octets > 900 * 1024) problemes.push("photo : " + Math.round(octets / 1024) + " ko servis, trop lourd pour une page");
    photos.push({ mo: Math.round((jpeg.byteLength / 1024 / 1024) * 10) / 10, largeur: Number(meta.width), hauteur: Number(meta.height), octets, ms });
  }
  etape(
    "ajouter deux photos",
    n,
    photos.map((x) => x.mo + " Mo → " + x.largeur + "×" + x.hauteur + " en " + Math.round(x.octets / 1024) + " ko (" + x.ms + " ms)").join(" · ") ||
      "aucune photo reçue",
    envoye
  );

  /* 6. Générer le site, puis compter ce qu'il pèse. */
  n = requetes;
  const generation = await appel("/api/clients/" + id + "/site", { method: "POST", body: "{}" });
  const site = await generation.js();
  etape("générer le site", n, Math.round((site.bytes || 0) / 1024) + " ko de page", site.bytes || 0);

  /* 7. Les 20 règles, sur le site produit. */
  n = requetes;
  const controle = await appel("/api/clients/" + id + "/regles");
  const regles = await controle.js();
  if (regles.total !== 20) problemes.push("règles : " + regles.total + " au lieu de 20");
  if (regles.aCorriger) problemes.push("règles : " + regles.aCorriger + " à corriger");
  etape("vérifier les 20 règles", n, regles.reussi + " passées, " + regles.attente + " en attente, " + regles.aCorriger + " à corriger", controle.octets);

  /* 8. Exporter : les fichiers du site, tels qu'ils partent. */
  n = requetes;
  const domaine = "boulangerie-essai.fr";
  const sortie = await appel("/api/clients/" + id + "/export?domaine=" + encodeURIComponent(domaine));
  const exporte: { fichiers: { nom: string; octets: number }[]; octets: number } = await sortie.js();
  if (!sortie.r.ok) problemes.push("export refusé : " + sortie.r.status);
  if (!exporte.fichiers.length) problemes.push("export : aucun fichier");
  const vides = exporte.fichiers.filter((f) => f.octets === 0);
  if (vides.length) problemes.push("export : fichier vide — " + vides.map((f) => f.nom).join(", "));
  for (const obligatoire of ["index.html", "mentions-legales.html", "sitemap.xml"]) {
    if (!exporte.fichiers.some((f) => f.nom === obligatoire)) problemes.push("export : " + obligatoire + " manque");
  }
  if (!exporte.fichiers.some((f) => /^style-[a-f0-9]{10}\.css$/.test(f.nom))) problemes.push("export : le CSS nommé par empreinte manque");
  /* Le dossier livré ne doit pas dépendre du serveur : aucun chemin /sites/. */
  const livraison = join(o.dossier, id, "livraison");
  const index = readFileSync(join(livraison, "index.html"), "utf8");
  if (index.includes("/sites/")) problemes.push("export : la page garde un chemin /sites/");
  if (!index.includes(domaine)) problemes.push("export : la page ne porte pas l'adresse du site");
  const sitemap = readFileSync(join(livraison, "sitemap.xml"), "utf8");
  if (!sitemap.includes("https://" + domaine + "/")) problemes.push("export : le sitemap ne porte pas l'adresse du site");
  if (sitemap.includes("/sites/")) problemes.push("export : le sitemap garde un chemin d'essai");
  for (const m of index.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const cible = m[1];
    if (/^(https?:|mailto:|tel:|data:|#)/i.test(cible)) continue;
    const fichier = join(livraison, cible.split("#")[0].split("?")[0].replace(/^\.\//, ""));
    if (!existsSync(fichier)) problemes.push("export : " + cible + " n'est pas dans le dossier livré");
  }
  const empreinte1 = empreinte(livraison);
  etape("exporter les fichiers", n, exporte.fichiers.length + " fichiers, " + Math.round(exporte.octets / 1024) + " ko", exporte.octets);

  /* 9. Ouvrir la page produite, et la visiter comme un client. */
  n = requetes;
  const visite = await visiter(base, id);
  problemes.push(...visite.problemes);
  etape("ouvrir la page produite", n, visite.pages.length + " page(s), " + visite.liens + " lien(s), " + visite.images + " image(s)");

  /* 10. Deuxième parcours sur la même fiche : le site doit être identique. */
  n = requetes;
  await appel("/api/clients/" + id + "/site", { method: "POST", body: "{}" });
  rmSync(livraison, { recursive: true, force: true });
  const deuxieme = await appel("/api/clients/" + id + "/export?domaine=" + encodeURIComponent(domaine));
  const exporte2: { fichiers: { nom: string; octets: number }[]; octets: number } = await deuxieme.js();
  const differents = comparerEmpreintes(empreinte1, empreinte(livraison));
  if (differents.length) problemes.push("deuxième parcours : " + differents.length + " fichier(s) différent(s) — " + differents.join(", "));
  etape("rejouer la génération", n, differents.length ? differents.length + " fichier(s) différent(s)" : "identique au caractère près", exporte2.octets);

  /* Le HTML ne doit pas dire « à compléter » ni « exemple » une fois complet. */
  const html = readFileSync(join(o.dossier, id, "site.html"), "utf8");
  const legal = lireSiPresent(join(o.dossier, id, "mentions-legales.html"));
  const marqueurs = (html.match(/À COMPLÉTER/g) || []).length + (legal.match(/À COMPLÉTER/g) || []).length;
  if (marqueurs) {
    for (const m of (html + legal).matchAll(/À COMPLÉTER/g)) {
      const autour = (html + legal).slice(Math.max(0, (m.index || 0) - 160), (m.index || 0) + 40).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      console.log("    à compléter : … " + autour.slice(-120));
    }
  }
  const exemples = /photo d'exemple|motif neutre/i.test(html);
  if (marqueurs) problemes.push("site : " + marqueurs + " texte(s) « à compléter »");
  if (exemples) problemes.push("site : une image d'exemple est restée");

  return {
    id,
    nom: c.nom || c.nom_complet || "Boulangerie de l'Essai",
    etapes,
    totalMs: etapes.reduce((s, e) => s + e.ms, 0),
    requetes,
    fichiers: exporte.fichiers,
    octetsSite: exporte.octets,
    regles: {
      total: regles.total,
      reussi: regles.reussi,
      attente: regles.attente,
      aCorriger: regles.aCorriger,
      sansObjet: regles.sansObjet,
    },
    rates: regles.rates || [],
    marqueurs,
    photos,
    liens: visite.liens,
    images: visite.images,
    pages: visite.pages,
    differents,
    problemes,
  };
}

/* ---------------------------------------------------------------- exporter et visiter */

function lireSiPresent(f: string): string {
  try {
    return readFileSync(f, "utf8");
  } catch {
    return "";
  }
}

/** L'empreinte de chaque fichier livré : deux parcours doivent la redonner. */
function empreinte(dossier: string) {
  const marques = new Map<string, string>();
  const lireDedans = (base: string, prefixe: string) => {
    for (const nom of readdirSync(base).sort()) {
      const chemin = join(base, nom);
      if (statSync(chemin).isDirectory()) {
        lireDedans(chemin, prefixe + nom + "/");
        continue;
      }
      marques.set(prefixe + nom, createHash("sha256").update(readFileSync(chemin)).digest("hex"));
    }
  };
  lireDedans(dossier, "");
  return marques;
}

/** Les fichiers qui diffèrent entre deux parcours. */
function comparerEmpreintes(a: Map<string, string>, b: Map<string, string>) {
  const differents: string[] = [];
  const noms = [...a.keys()];
  if (noms.join("|") !== [...b.keys()].join("|")) differents.push("liste des fichiers");
  for (const nom of noms) {
    if (b.get(nom) && b.get(nom) !== a.get(nom)) differents.push(nom);
  }
  return differents;
}

/** Ouvre chaque page et chaque lien du site, comme un client le ferait. */
async function visiter(base: string, id: string) {
  const problemes: string[] = [];
  const pages: string[] = [];
  const racine = "/sites/" + id + "/";
  const ouvrir = async (chemin: string) => {
    const r = await fetch(base + chemin, { headers: { origin: base } });
    return { statut: r.status, type: r.headers.get("content-type") || "", texte: r.status === 200 ? await r.text() : "" };
  };

  /* La page d'accueil, puis chaque page qu'elle cite : aucune page inventée. */
  const index = await ouvrir(racine);
  if (index.statut !== 200) problemes.push("page d'accueil : " + index.statut);
  else if (!/text\/html/.test(index.type)) problemes.push("page d'accueil : type " + index.type);
  else pages.push(racine);
  const cibles = new Set<string>();
  for (const m of index.texte.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const cible = m[1];
    if (/^(https?:|mailto:|tel:|data:|#|javascript:)/i.test(cible)) continue;
    cibles.add(cible.split("#")[0]);
  }
  let liens = 0;
  let images = 0;
  const imagesVues = new Set<string>();
  for (const cible of cibles) {
    const chemin = cible.startsWith("/") ? cible : racine + cible.replace(/^\.\//, "");
    const v = await ouvrir(chemin);
    const estImage = /\.(jpe?g|png|webp|avif)$/i.test(chemin);
    if (estImage && !imagesVues.has(chemin)) {
      imagesVues.add(chemin);
      images += 1;
    } else if (/\.html$/.test(chemin)) {
      if (v.statut === 200 && !pages.includes(chemin)) pages.push(chemin);
    } else liens += 1;
    if (v.statut !== 200) problemes.push("lien mort : " + cible + " (" + v.statut + ")");
  }
  return { pages, liens, images, problemes };
}

/* ---------------------------------------------------------------- le rapport */

export function rapport(r: Resultat) {
  console.log(`Parcours complet — ${r.nom} (${r.id})`);
  console.log("");
  console.log("  étape                             temps   req.   taille");
  for (const e of r.etapes) {
    const taille = e.octets ? Math.round(e.octets / 1024) + " ko" : "—";
    console.log("  " + e.etape.padEnd(32) + String(e.ms + " ms").padStart(7) + String(e.requetes).padStart(6) + taille.padStart(9) + "   " + e.note);
  }
  console.log("");
  console.log(`  total : ${r.totalMs} ms, ${r.requetes} requêtes, ${r.fichiers.length} fichiers, ${Math.round(r.octetsSite / 1024)} ko`);
  console.log(`  règles : ${r.regles.reussi}/${r.regles.total} passées, ${r.regles.attente} en attente, ${r.regles.aCorriger} à corriger`);
  for (const x of r.rates) console.log("    règle " + x.id + " : " + x.message);
  console.log(`  site : ${r.pages.length} pages, ${r.liens} liens, ${r.images} images, ${r.marqueurs} « à compléter »`);
  for (const x of r.photos) console.log("  photo : " + x.mo + " Mo → " + x.largeur + "×" + x.hauteur + ", " + Math.round(x.octets / 1024) + " ko servis, " + x.ms + " ms");
  console.log(`  deuxième parcours : ${r.differents.length ? r.differents.join(", ") : "identique au caractère près"}`);
  console.log("");
  for (const p of r.problemes) console.log("  RATÉ " + p);
  console.log(r.problemes.length ? `\n${r.problemes.length} problème(s).` : "\nAucun problème.");
}

if (import.meta.main) {
  const app = await demarrer();
  try {
    const r = await parcours({ base: app.base, dossier: app.dossier });
    rapport(r);
    process.exit(r.problemes.length ? 1 : 0);
  } finally {
    app.arreter();
  }
}
