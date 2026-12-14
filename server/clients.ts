/**
 * Les fiches « Clients » : un commerce, ses réponses, et le site qui en sort.
 *
 * Le site naît dès la création de la fiche : seules les réponses marquées
 * « public et sûr » sortent dans la page, tout le reste est marqué « à compléter ».
 * Chaque réponse réécrit la page, pour que Sacha voie tout de suite l'effet.
 *
 * La description des questions vient de niches/fiches/modele.json, lu à chaque
 * appel : genre, saisie, sous-champs, drapeau « hors site », compte officiel.
 * Les fiches et les photos vivent dans data/clients/ : jamais commitées, jamais
 * publiées.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { networkInterfaces } from "node:os";
import { DATA_DIR } from "./db";
import { nomArchive, zip } from "./zip";
import { transparencePng } from "./png";

const requireCjs = createRequire(import.meta.url);
const ROOT = join(import.meta.dir, "..");
const MODELE_FILE = join(ROOT, "niches", "fiches", "modele.json");

/**
 * Le dossier des fiches. Les tests donnent MONTAJ_CLIENTS_DIR pour travailler
 * dans un dossier temporaire, sans jamais écrire dans les fiches réelles.
 */
export function clientsDir(): string {
  const dir = process.env.MONTAJ_CLIENTS_DIR || join(DATA_DIR, "clients");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

/* ---------------- les types ---------------- */

/** Un sous-champ de liste, tel que le modèle le décrit : nom lisible, clé rangée. */
export type SousChamp = { cle: string; nom: string; genre?: string; max?: number };

export type FicheQuestion = {
  /** L'intitulé court, celui de la feuille d'appel. */
  court?: string;
  aide?: string;
  id: string;
  question: string;
  etat: string;
  valeur: unknown;
  /** `court`, `long`, `liste` (le modèle). Absent : l'écran devine. */
  genre?: string;
  /** `texte`, `email`, `tel`, `horaire`, `choix`, `case`, `liste`, `liste-simple`, `photos`. */
  saisie?: string;
  champs?: SousChamp[];
  options?: [string, string][];
  max?: number;
  /** Vrai = note interne, jamais dans la page. */
  horsSite?: boolean;
  defaut?: string;
  feuille?: boolean;
};

export type FicheGroupe = {
  id: string;
  titre: string;
  quand?: string;
  aide?: string;
  questions: FicheQuestion[];
};

export type Fiche = { version: number; groupes: FicheGroupe[]; reglages?: Record<string, unknown> };

export type ClientFiche = {
  id: string;
  /** Les champs que le registre a proposés à la création, à confirmer. */
  registre?: string[];
  createdAt: string;
  updatedAt: string;
  siteAt?: string;
  /** Le CSS du site, avec l'empreinte dans son nom. */
  siteCss?: string;
  fiche: Fiche;
};

export type Modele = {
  etats: Record<string, string>;
  genres: string[];
  /** Le compte officiel du modèle : c'est lui que l'écran affiche. */
  compte: { questions: number; feuille: number };
  photosRegle: string;
  groupes: FicheGroupe[];
};

/* ---------------- le modèle et les outils de niches ---------------- */

let outils: {
  fiche: {
    ETATS: Record<string, string>;
    vide: () => Fiche;
    depuisFiche: (f: Fiche) => Record<string, unknown>;
    versFiche: (p: unknown) => Fiche;
  };
  vitrine: {
    construireSite: (f: unknown, o?: { inlineCss?: boolean }) => { html: string; css: string; legalHtml: string };
    normaliser: (f: unknown) => unknown;
  };
  regles: { verifier: (ctx: unknown) => { id: string; statut: string; message: string }[] };
  reglages: {
    appliquer: (b: unknown) => Record<string, unknown>;
    catalogue: () => Record<string, unknown>;
    normaliser: (b: unknown) => Record<string, unknown>;
    verifier: (b: unknown) => string[];
  };
} | null = null;

export function libs() {
  if (outils) return outils;
  const fiche = requireCjs("../niches/generateur/fiche.js");
  requireCjs("../niches/generateur/palette.js");
  const vitrine = requireCjs("../niches/generateur/moteur.js");
  const reglages = requireCjs("../niches/generateur/reglages.js");
  const regles = requireCjs("../niches/generateur/regles.js");
  outils = { fiche, vitrine, reglages, regles };
  return outils;
}

/** Le modèle de questions, tel qu'il est écrit dans niches/fiches/modele.json. */
export function modele(): Modele {
  const brut = JSON.parse(readFileSync(MODELE_FILE, "utf8"));
  const groupes: FicheGroupe[] = (brut.groupes || []).map((g: any) => ({
    id: g.id,
    titre: g.titre,
    ...(g.quand ? { quand: g.quand } : {}),
    ...(g.aide ? { aide: g.aide } : {}),
    questions: (g.questions || []).map((q: any) => ({
      id: q.id,
      question: q.question,
      etat: q.etat || q.defaut || "a_demander",
      valeur: q.valeur ?? "",
      ...(q.court ? { court: q.court } : {}),
      ...(q.aide ? { aide: q.aide } : {}),
      ...(q.pour ? { pour: q.pour } : {}),
      ...(q.genre ? { genre: q.genre } : {}),
      ...(q.saisie ? { saisie: q.saisie } : {}),
      ...(q.champs ? { champs: q.champs } : {}),
      ...(q.options ? { options: q.options } : {}),
      ...(q.max ? { max: q.max } : {}),
      ...(q.horsSite ? { horsSite: true } : {}),
      ...(q.defaut ? { defaut: q.defaut } : {}),
      ...(q.feuille === false ? { feuille: false } : {}),
    })),
  }));
  // Le compte vient du fichier, jamais d'un calcul local : il tient compte des
  // regles du modele (photos comprises) que la page ne peut pas deviner.
  return {
    etats: brut._etats || brut.etats || {},
    genres: brut._genres || ["court", "long", "liste"],
    compte: { questions: brut._compte.questions, feuille: brut._compte.feuille },
    photosRegle: brut._photos || "",
    groupes,
  };
}

/** Une note interne : le modèle porte `horsSite`. Aucune règle sur les noms. */
export function estHorsSite(q: FicheQuestion): boolean {
  return q.horsSite === true;
}

/* ---------------- petites aides ---------------- */

function rempli(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return String(v ?? "").trim() !== "";
}

function valeurDe(fiche: Fiche, id: string): unknown {
  for (const g of fiche.groupes) for (const q of g.questions) if (q.id === id) return q.valeur;
  return "";
}

function repondue(q: FicheQuestion): boolean {
  return q.etat === "public_sur" && rempli(q.valeur);
}

/**
 * Le bilan d'une fiche.
 * - `manquent` : ce qui bloque la mise en ligne (les notes internes n'y sont pas) ;
 * - `notes` : les questions « hors site », rangées à part ;
 * - `total` : le compte officiel du modèle, jamais un calcul local.
 */
export function progression(fiche: Fiche) {
  const toutes = fiche.groupes.flatMap((g) => g.questions);
  const faites = toutes.filter(repondue).length;
  const construire = (q: FicheQuestion, groupe: string) => ({
    groupe,
    id: q.id,
    question: q.question,
    etat: q.etat,
  });
  const manquent = fiche.groupes.flatMap((g) =>
    g.questions.filter((q) => !repondue(q) && !estHorsSite(q)).map((q) => construire(q, g.titre))
  );
  const notes = fiche.groupes.flatMap((g) => g.questions.filter(estHorsSite).map((q) => construire(q, g.titre)));
  const { compte } = modele();
  return {
    repondues: faites,
    total: compte.questions,
    faitesSurFeuille: toutes.filter((q) => repondue(q) && q.feuille !== false).length,
    feuille: compte.feuille,
    manquent,
    notes,
  };
}


/** Une question de la feuille d'appel, avec son état réel. */
export type AppelQuestion = {
  id: string;
  court: string;
  genre: string;
  etat: string;
  essentielle: boolean;
  /** Le groupe de la fiche, pour nommer les manques sans répéter sept jours. */
  groupe: string;
};

export type AppelBloc = {
  id: string;
  titre: string;
  aide: string;
  dit: string[];
  photos: boolean;
  repondues: number;
  total: number;
  /** Combien de questions ont été marquées dans ce bloc, pendant l'appel. */
  marquees: number;
  posees: AppelQuestion[];
};

/** La feuille d'appel : quatre blocs, une jauge, les photos du métier. */
export type Appel = {
  ligne: string;
  repondues: number;
  total: number;
  /** Combien de questions ont été marquées pendant l'appel, tous blocs compris. */
  marquees: number;
  essentielles: { id: string; court: string; groupe: string }[];
  blocs: AppelBloc[];
  photos: { phrase: string; photos: string[] };
};

/**
 * La feuille telle qu'elle se remplit pendant l'appel : l'ordre vient du
 * modèle, l'état vient de la fiche. Une question déjà répondue ne se repose
 * pas ; une question marquée « il ne sait pas » ou « à rappeler » non plus.
 */
export function appelPourEcran(fiche: Fiche, metier: string): Appel {
  const f = libs().fiche as unknown as {
    feuilleAppel: (x: Fiche) => {
      blocs: any[];
      repondues: number;
      total: number;
      essentielles: any[];
      ligneProgression: string;
    };
    photosMetier: (m: string) => { phrase: string; photos: string[] };
  };
  const r = f.feuilleAppel(fiche);
  const photos = f.photosMetier(metier);
  return {
    ligne: r.ligneProgression,
    repondues: r.repondues,
    total: r.total,
    marquees: r.marquees,
    essentielles: r.essentielles.map((q: any) => ({ id: q.id, court: q.court, groupe: q.groupe || "" })),
    blocs: r.blocs.map((b) => ({
      id: b.id,
      titre: b.titre,
      aide: b.aide,
      dit: b.dit,
      photos: b.photos,
      repondues: b.repondues,
      total: b.total,
      marquees: Array.isArray(b.marquees) ? b.marquees.length : b.marquees,
      posees: b.posees.map((q: any) => ({
        id: q.id,
        court: q.court,
        genre: q.genre || "texte",
        etat: q.etat,
        essentielle: q.essentielle === true,
        groupe: q.groupe || "",
      })),
    })),
    photos,
  };
}

/**
 * La fiche telle que l'écran la montre : l'ordre, les intitulés et la façon de
 * saisir viennent du modèle (modele.json), les réponses viennent de la fiche
 * enregistrée. Une question ajoutée au modèle apparaît toute seule.
 */
export function fichePourEcran(client: ClientFiche) {
  const m = modele();
  const sauve = new Map<string, FicheQuestion>();
  for (const g of client.fiche.groupes) for (const q of g.questions) sauve.set(q.id, q);
  const groupes: FicheGroupe[] = m.groupes.map((g) => ({
    id: g.id,
    titre: g.titre,
    ...(g.quand ? { quand: g.quand } : {}),
    ...(g.aide ? { aide: g.aide } : {}),
    questions: g.questions.map((q) => {
      const s = sauve.get(q.id);
      return { ...q, etat: s?.etat || q.etat, valeur: s ? s.valeur : q.valeur };
    }),
  }));
  const dansModele = new Set(m.groupes.flatMap((g) => g.questions.map((q) => q.id)));
  for (const g of client.fiche.groupes) {
    const cible = groupes.find((x) => x.id === g.id);
    if (!cible) continue;
    for (const q of g.questions) if (!dansModele.has(q.id)) cible.questions.push(q);
  }
  const p = progression({ version: client.fiche.version, groupes });
  const reglages = libs().reglages.appliquer(client.fiche.reglages || {});
  const metier = String(
    groupes.flatMap((g) => g.questions).find((q) => q.id === "metier")?.valeur || ""
  );
  /* Ce que le registre a proposé et qui attend un clic, pour le bouton
     « Tout confirmer » de la fiche. */
  const duRegistre = client.registre ? new Set(client.registre) : null;
  const proposees = groupes
    .flatMap((g) => g.questions)
    .filter((q) => q.etat === "a_demander" && rempli(q.valeur) && (!duRegistre || duRegistre.has(q.id)))
    .map((q) => ({ id: q.id, question: q.question, valeur: String(q.valeur) }));
  return {
    groupes,
    ...p,
    proposees,
    compte: m.compte,
    reglages,
    alertes: alertesTexte(client.fiche),
    appel: appelPourEcran({ version: client.fiche.version, groupes }, metier),
  };
}

/**
 * Ce qui rend la phrase de présentation faible : activité, produits, horaires,
 * accroche du commerçant. L'app le montre au lieu de publier une phrase creuse.
 */
export function alertesTexte(fiche: Fiche): string[] {
  const { fiche: f, vitrine } = libs();
  const plat = f.depuisFiche(fiche) as Record<string, unknown>;
  return (vitrine.textesFaibles as (x: unknown) => string[])(plat);
}

/** Les réglages proposés : templates, offres, palettes, valeurs par défaut. */
export function catalogueReglages() {
  return libs().reglages.catalogue();
}

/**
 * Les valeurs venues du registre attendent encore « à demander ». Sacha peut
 * les confirmer d'un coup : elles passent « public et sûr » et partent dans la
 * page, sans changer d'un caractère. Rend le nombre confirmé et de quoi revenir.
 */
export function confirmerPropositions(id: string): { confirmees: number; ids: string[] } {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const ids: string[] = [];
  const duRegistre = client.registre ? new Set(client.registre) : null;
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (q.etat !== "a_demander" || !rempli(q.valeur)) continue;
      if (duRegistre && !duRegistre.has(q.id)) continue;
      q.etat = "public_sur";
      ids.push(q.id);
    }
  }
  if (ids.length) {
    client.updatedAt = new Date().toISOString();
    ecrire(client);
    regenerer(client.id);
  }
  return { confirmees: ids.length, ids };
}

/** Le retour en arrière : ces valeurs redeviennent « à demander ». */
export function annulerConfirmation(id: string, ids: string[]): { remises: number } {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const voulues = new Set((ids || []).map(String));
  let remises = 0;
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (!voulues.has(q.id) || q.etat !== "public_sur") continue;
      q.etat = "a_demander";
      remises += 1;
    }
  }
  if (remises) {
    client.updatedAt = new Date().toISOString();
    ecrire(client);
    regenerer(client.id);
  }
  return { remises };
}

/**
 * Enregistre les réglages du site dans la fiche, puis réécrit la page.
 * Une valeur fausse retombe sur le défaut : rien n'est deviné, rien ne casse.
 */
export function majReglages(id: string, brut: unknown): ClientFiche {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  client.fiche.reglages = libs().reglages.appliquer(brut);
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  regenerer(id);
  return lireClient(id) || client;
}

/* ---------------- stockage ---------------- */

const fichierDe = (id: string) => join(clientsDir(), `${id}.json`);

function idValide(id: string): boolean {
  return /^[a-z0-9_-]{4,40}$/.test(id);
}

export function lireClient(id: string): ClientFiche | null {
  if (!idValide(id)) return null;
  const f = fichierDe(id);
  if (!existsSync(f)) return null;
  try {
    return JSON.parse(readFileSync(f, "utf8")) as ClientFiche;
  } catch {
    return null;
  }
}

function ecrire(client: ClientFiche) {
  writeFileSync(fichierDe(client.id), JSON.stringify(client, null, 2) + "\n", "utf8");
}

export function listeClients() {
  const out = [];
  for (const nom of readdirSync(clientsDir())) {
    if (!nom.endsWith(".json")) continue;
    const client = lireClient(nom.replace(/\.json$/, ""));
    if (!client) continue;
    const p = progression(client.fiche);
    out.push({
      id: client.id,
      nom: String(valeurDe(client.fiche, "nom") || "").trim() || "Sans nom",
      commune: String(valeurDe(client.fiche, "ville") || "").trim(),
      metier: String(valeurDe(client.fiche, "metier") || "").trim(),
      repondues: p.repondues,
      total: p.total,
      manquent: p.manquent.length,
      notes: p.notes.length,
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
      siteAt: client.siteAt || null,
      siteCss: client.siteCss || null,
      siteUrl: `/sites/${client.id}`,
    });
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/* ---------------- conversion d'une réponse ---------------- */

/** Une zone de texte devient une valeur utilisable par le moteur du site. */
export function valeurDepuisTexte(id: string, texte: string): unknown {
  const t = String(texte ?? "");
  const lignes = t
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (id === "formules") {
    return lignes.map((l) => {
      const [nom, prix, detail] = l.split("|").map((x) => (x || "").trim());
      return { nom: nom || "", prix: prix || "", detail: detail || "" };
    });
  }
  if (id === "services") {
    /* Le site montre le prix d'une prestation : il ne se perd pas dans le texte. */
    return lignes.map((l) => {
      if (l.includes("|")) {
        const [nom, prix, description] = l.split("|").map((x) => x.trim());
        return { nom: nom || "", prix: prix || "", description: description || "" };
      }
      const m = l.match(/^(.*?)\s+(\d+(?:[.,]\d{1,2})?\s*€)\s*$/);
      return m ? { nom: m[1].trim(), prix: m[2].trim(), description: "" } : { nom: l, prix: "", description: "" };
    });
  }
  if (["photos", "avis", "zone"].includes(id)) return lignes;
  return t.trim();
}

/* ---------------- création et réponses ---------------- */

/** Ce que le registre public a donné, avant la création : jamais publié tel quel. */
export type Registre = {
  adresse?: string;
  codePostal?: string;
  siret?: string;
  siren?: string;
  activite?: string;
};

export function creerClient(
  input: { nom?: string; commune?: string; metier?: string } & Registre
): ClientFiche {
  const nom = String(input.nom || "").trim().slice(0, 80);
  if (!nom) throw new Error("Donne le nom du commerce");
  const commune = String(input.commune || "").trim().slice(0, 46);
  const metier = String(input.metier || "").trim().slice(0, 40);

  const base = modele();
  const fiche: Fiche = { version: 1, groupes: JSON.parse(JSON.stringify(base.groupes)) };
  const poser = (id: string, valeur: unknown) => {
    for (const g of fiche.groupes) {
      for (const q of g.questions) {
        if (q.id !== id) continue;
        q.valeur = valeur;
        if (rempli(valeur)) q.etat = "public_sur";
        return;
      }
    }
  };
  poser("nom", nom);
  if (commune) poser("ville", commune);
  if (metier) poser("metier", metier);
  /* Les champs du registre entrent déjà remplis, mais à confirmer : la feuille
     d'appel les repose, et rien ne part en ligne avant la confirmation. */
  const duRegistre: string[] = [];
  const proposer = (id: string, valeur: unknown) => {
    for (const g of fiche.groupes) {
      for (const q of g.questions) {
        if (q.id !== id || !rempli(valeur)) continue;
        q.valeur = String(valeur).slice(0, 200);
        q.etat = "a_demander";
        duRegistre.push(id);
        return;
      }
    }
  };
  proposer("adresse", input.adresse);
  proposer("codePostal", input.codePostal);
  proposer("m_siret", input.siret);
  proposer("m_rcs", input.siren);
  proposer("activite", input.activite);

  const maintenant = new Date().toISOString();
  const client: ClientFiche = {
    id: "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    createdAt: maintenant,
    updatedAt: maintenant,
    fiche,
    ...(duRegistre.length ? { registre: duRegistre } : {}),
  };
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
}

/* Une réponse s'écrit tout de suite, le site au plus toutes les 400 ms :
   pendant l'appel, 27 réponses ne réécrivent pas 27 fois les mêmes fichiers.

   Une seule réécriture tourne par fiche. Si la suivante arrive pendant que la
   précédente travaille, elle attend son tour et repart avec la fiche à jour :
   deux réécritures ne se chevauchent jamais, et la page n'est jamais en retard
   d'un lot. */
const ATTENTE_SITE = 400;

type Travail = {
  minuteur?: ReturnType<typeof setTimeout>;
  enCours: boolean;
  encore: boolean;
  /** Combien de réécritures sont parties, et combien ont attendu leur tour. */
  series: number;
  attentes: number;
  /** Le plus grand nombre de réécritures qui ont tourné en même temps. */
  pic: number;
  /** Combien tournent maintenant. */
  actives: number;
  /** Une lecture a écrit la page avant la fin du travail : le travail s'arrête. */
  lectures: number;
  /** Le numéro du dernier état écrit : un travail dépassé ne réécrit pas. */
  jeton: number;
};

const travaux = new Map<string, Travail>();
function travail(id: string): Travail {
  let t = travaux.get(id);
  if (!t) {
    t = { enCours: false, encore: false, series: 0, attentes: 0, pic: 0, actives: 0, lectures: 0, jeton: 0 };
    travaux.set(id, t);
  }
  return t;
}

/** La durée d'une réécriture. Un PC lent se simule : MONTAJ_REECRITURE_LENTE_MS. */
function dureeReecriture(): number {
  return Math.max(0, Number(process.env.MONTAJ_REECRITURE_LENTE_MS || 0));
}

async function lancerReecriture(id: string) {
  const t = travail(id);
  if (t.enCours) {
    /* La précédente travaille encore : celle-ci attend, sans se superposer. */
    if (!t.encore) t.attentes += 1;
    t.encore = true;
    return;
  }
  t.enCours = true;
  t.series += 1;
  /* Deux réécritures de la même fiche ne doivent jamais tourner ensemble. */
  t.actives += 1;
  t.pic = Math.max(t.pic, t.actives);
  /* Le jeton dit quel état ce travail écrit. Une lecture qui part entre-temps
     prend le jeton : le travail dépassé n'écrit rien de plus. */
  const mien = ++t.jeton;
  try {
    const duree = dureeReecriture();
    if (duree > 0) await new Promise((r) => setTimeout(r, duree));
    if (t.jeton === mien) regenerer(id);
    else t.lectures += 1;
  } catch {
    /* une fiche effacée pendant la réécriture : rien à faire */
  } finally {
    t.actives -= 1;
    t.enCours = false;
    if (t.encore) {
      t.encore = false;
      /* La fiche a changé pendant la réécriture : on repart avec son état. */
      void lancerReecriture(id);
    }
  }
}

function planifierReecriture(id: string) {
  const t = travail(id);
  if (t.minuteur) clearTimeout(t.minuteur);
  t.minuteur = setTimeout(() => {
    t.minuteur = undefined;
    void lancerReecriture(id);
  }, ATTENTE_SITE);
  /* Le processus ne doit pas rester en vie pour une réécriture en attente. */
  if (typeof (t.minuteur as any).unref === "function") (t.minuteur as any).unref();
}

/** L'état des réécritures d'une fiche : ce que l'essai vérifie. */
export function etatReecritures(id: string) {
  const t = travail(id);
  return {
    series: t.series,
    attentes: t.attentes,
    pic: t.pic,
    lectures: t.lectures,
    enCours: t.enCours,
  };
}

/** Réécrit tout de suite, sans attendre le lot : la sortie du champ, l'export. */
export function regenererMaintenant(id: string): { html: string; at: string } {
  const t = travail(id);
  if (t.minuteur) {
    clearTimeout(t.minuteur);
    t.minuteur = undefined;
  }
  /* Cette écriture est la plus fraîche : le travail en cours n'a plus rien à faire. */
  t.jeton += 1;
  t.encore = false;
  return regenerer(id);
}

export function repondre(
  id: string,
  questionId: string,
  reponse: { valeur?: string | unknown; etat?: string }
): ClientFiche {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const poser = (q: FicheQuestion) => {
    if (reponse.valeur !== undefined) {
      q.valeur = typeof reponse.valeur === "string" ? valeurDepuisTexte(q.id, reponse.valeur) : reponse.valeur;
    }
    if (
      reponse.etat &&
      ["public_sur", "a_demander", "manquant", "saisi", "ne_sait_pas", "a_rappeler"].includes(reponse.etat)
    )
      q.etat = reponse.etat;
    return true;
  };
  let trouve = false;
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) if (q.id === questionId) trouve = poser(q);
  }
  if (!trouve) {
    // question ajoutée au modèle après la création de la fiche : on l'ajoute ici
    for (const g of modele().groupes) {
      const q = g.questions.find((x) => x.id === questionId);
      if (!q) continue;
      const cible = client.fiche.groupes.find((x) => x.id === g.id) || client.fiche.groupes[0];
      if (!cible) break;
      const neuve: FicheQuestion = { ...q };
      cible.questions.push(neuve);
      trouve = poser(neuve);
      break;
    }
  }
  if (!trouve) throw new Error("Question inconnue : " + questionId);
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  planifierReecriture(client.id);
  return lireClient(client.id) || client;
}

/* ---------------- photos ---------------- */

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Une photo n'entre que complète : un fichier image, et une description écrite.
 * Le métier concerné est noté quand il est donné. Aucune image n'est inventée.
 *
 * Les six rôles d'une photo, dans l'ordre de la page. Le rôle est choisi par
 * l'utilisateur ; une photo sans rôle est « à classer » et passe après les
 * autres. Deux photos sur le même rôle ne cassent rien : la première sert.
 */
export const ROLES_PHOTO = [
  { cle: "facade", titre: "Façade" },
  { cle: "interieur", titre: "Intérieur" },
  { cle: "produit", titre: "Produit ou prestation" },
  { cle: "equipe", titre: "L'équipe" },
  { cle: "detail", titre: "Un détail" },
  { cle: "avant", titre: "Avant / après" },
] as const;

/** La clé d'un rôle, ou la chaîne vide pour « à classer ». */
export function rolePhotoValide(v: unknown): string {
  const cle = String(v ?? "");
  return ROLES_PHOTO.some((r) => r.cle === cle) ? cle : "";
}

export function ajouterPhoto(
  id: string,
  entree: { octets: Uint8Array; type: string; alt: string; metier?: string; largeur?: number }
): ClientFiche {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  /* Le HEIC se reconnaît à ses octets, pas à son extension ni à son type : un
     iPhone peut annoncer « image/heic » ou rien du tout. */
  if (entree.octets && estHeic(entree.octets)) throw new Error(REFUS_HEIC);
  const ext = EXTENSIONS[String(entree.type || "").toLowerCase()];
  if (!ext) throw new Error("Format refusé : prends un JPG, un PNG ou un WebP");
  if (!entree.octets || entree.octets.byteLength < 1000) throw new Error("Fichier vide ou trop petit");
  /* Une photo d'iPhone fait 4 à 12 Mo. Au-delà de 20 Mo, la page devient lourde
     pour rien : on refuse, et on dit quoi faire. */
  const MAX = 20 * 1024 * 1024;
  if (entree.octets.byteLength > MAX) {
    const mo = Math.round(entree.octets.byteLength / 1024 / 1024);
    throw new Error(
      "Photo trop lourde : " + mo + " Mo. Le maximum est 20 Mo. Reprends la photo en plus petit, ou réduis-la avant de l'envoyer."
    );
  }
  const alt = String(entree.alt || "").trim();
  if (alt.length < 3) throw new Error("Il faut écrire ce qu'on voit sur la photo");

  const dossier = join(clientsDir(), id, "photos");
  if (!existsSync(dossier)) mkdirSync(dossier, { recursive: true });
  const nom = `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.${ext}`;
  writeFileSync(join(dossier, nom), entree.octets);

  const src = `/sites/${id}/photos/${nom}`;
  /* Nouvelle photo : « à classer » jusqu'à ce que l'utilisateur choisisse. La
     largeur de l'original est gardée : l'app dit si la grande copie est
     possible, sans agrandir un pixel. */
  const largeur = Math.round(Number(entree.largeur) || 0);
  const photo = { src, alt, metier: String(entree.metier || "").trim(), role: "", ...(largeur > 0 ? { largeur } : {}) };
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (q.id !== "photos") continue;
      const liste = Array.isArray(q.valeur) ? (q.valeur as unknown[]) : [];
      q.valeur = [...liste, photo].slice(0, 6);
      q.etat = "public_sur";
    }
  }
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
}

/** Retire une photo (fichier + ligne de la fiche), puis réécrit la page. */
export function supprimerPhoto(id: string, src: string): ClientFiche {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const nom = String(src || "").split("/").pop() || "";
  if (!/^p_[a-z0-9]+\.(jpg|png|webp)$/.test(nom)) throw new Error("Photo inconnue");
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (q.id !== "photos" || !Array.isArray(q.valeur)) continue;
      q.valeur = (q.valeur as { src?: string }[]).filter((p) => p && p.src !== src);
    }
  }
  const fichier = join(clientsDir(), id, "photos", nom);
  if (existsSync(fichier)) rmSync(fichier, { force: true });
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
}

/**
 * La largeur d'une photo telle qu'on la voit. Bun.Image applique la rotation
 * EXIF avant de mesurer : une photo verticale prise à l'horizontale annonce sa
 * largeur d'affichage, pas celle des octets du fichier. Zéro si illisible.
 */
export async function largeurAffichee(octets: Uint8Array): Promise<number> {
  try {
    const Image = (Bun as any).Image;
    if (!Image) return 0;
    const meta = await new Image(octets).metadata();
    return Math.round(Number(meta && meta.width) || 0);
  } catch {
    return 0;
  }
}

/** La largeur d'une photo, lue dans son fichier. Zéro si on ne sait pas lire. */
export async function largeurPhoto(id: string, nom: string): Promise<number> {
  const f = fichierPhoto(id, nom);
  if (!f) return 0;
  try {
    return await largeurAffichee(await Bun.file(f).bytes());
  } catch {
    return 0;
  }
}

/**
 * La grande copie d'une photo principale : 1 600 px de large au plus, tirée de
 * l'original. On n'agrandit jamais : une photo de 1 200 px reste à 1 200 px.
 * La copie porte un vrai nom de fichier, <nom>-grand.<ext> : le site livré n'a
 * donc aucun paramètre dans ses adresses, et un hébergeur statique sert le bon
 * fichier. Un PNG reste un PNG (sa transparence est gardée). Le WebP jumeau ne
 * reste que s'il est plus léger.
 */
/**
 * Vrai si le fichier est un HEIC / HEIF, reconnu à ses premiers octets et non
 * à son extension : « ftyp » puis une marque de la famille HEIF. Un tel fichier
 * ne s'affiche pas sur tous les navigateurs : on le refuse avec une phrase
 * claire, plutôt que de livrer une photo que le client ne verra pas.
 */
export function estHeic(octets: Uint8Array): boolean {
  if (octets.byteLength < 12) return false;
  const mot = (o: number) => String.fromCharCode(octets[o], octets[o + 1], octets[o + 2], octets[o + 3]);
  if (mot(4) !== "ftyp") return false;
  const marque = mot(8).toLowerCase();
  return ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"].includes(marque);
}

/** La phrase du refus HEIC : la même dans l'app et au serveur. */
export const REFUS_HEIC =
  "Ce format (HEIC) ne s'affiche pas sur tous les navigateurs : convertis la photo en JPEG " +
  "(sur iPhone : Réglages > Appareil photo > Formats > Le plus compatible).";

/**
 * Vrai si l'image a des pixels transparents. Un PNG est lu (canal alpha) ; un
 * WebP est reconnu à son en-tête VP8X / VP8L. Un JPEG n'a jamais de
 * transparence. En cas de doute, on répond `true` : mieux vaut garder une image
 * un peu plus lourde que remplir son fond de noir.
 */
export function aTransparence(octets: Uint8Array): boolean {
  if (octets.byteLength > 33 && octets[0] === 0x89 && octets[1] === 0x50) {
    return transparencePng(octets) !== false;
  }
  /* RIFF....WEBP, puis le premier morceau : VP8X (étendu) ou VP8L (sans perte). */
  if (
    octets.byteLength > 30 &&
    octets[0] === 0x52 &&
    octets[1] === 0x49 &&
    octets[2] === 0x46 &&
    octets[3] === 0x46
  ) {
    const type = String.fromCharCode(octets[12], octets[13], octets[14], octets[15]);
    if (type === "VP8X") return (octets[20] & 0x10) !== 0;
    if (type === "VP8L") return (octets[24] & 0x10) !== 0;
  }
  return false;
}

/** Les plafonds de poids des copies servies, en octets. */
export const POIDS_GRAND = 300 * 1024;
export const POIDS_900 = 150 * 1024;
/* Les qualités essayées, de la meilleure à la plus basse. On ne descend
   jamais sous 60 : en dessous, la photo se voit. */
const QUALITES = [80, 75, 70, 65, 60];
/* Si même à 60 c'est trop lourd, la largeur descend par paliers. */
const LARGEURS_GRAND = [1600, 1400, 1200];

/**
 * La grande copie d'une photo principale : 1 600 px de large au plus, 300 ko au
 * plus. La qualité descend par paliers (80, 75, 70, 65, 60), puis la largeur
 * (1 600, 1 400, 1 200). La copie porte un vrai nom de fichier,
 * <nom>-grand.<ext> : le site livré n'a aucun paramètre dans ses adresses. Un
 * PNG reste un PNG (sa transparence est gardée). Le WebP jumeau ne reste que
 * s'il fait gagner au moins 15 %.
 */
export type CopiePhoto = {
  fichier: string;
  webp: string | null;
  largeur: number;
  octets: number;
  /* Chaque essai d'encodage, dans l'ordre : largeur, qualité, poids. Les tests
     s'en servent pour montrer le chemin suivi ; rien d'autre ne le lit. */
  essais: { largeur: number; qualite: number; octets: number }[];
};

export async function photoGrande(id: string, nom: string): Promise<CopiePhoto | null> {
  const f = fichierPhoto(id, nom);
  if (!f) return null;
  const ext = ((f.match(/\.(jpg|png|webp)$/i) || [])[1] || "jpg").toLowerCase();
  const grand = f.replace(/\.(jpg|png|webp)$/i, ext === "png" ? "-grand.png" : "-grand.jpg");
  const jumeau = grand.replace(/\.(jpg|png)$/i, ".webp");
  const Image = (Bun as any).Image;
  if (!Image) return { fichier: f, webp: null, largeur: 0, octets: 0, essais: [] };
  if (existsSync(grand) && statSync(grand).size <= POIDS_GRAND) {
    return {
      fichier: grand,
      webp: existsSync(jumeau) ? jumeau : null,
      largeur: await largeurAffichee(await Bun.file(grand).bytes()),
      octets: statSync(grand).size,
      /* La copie existait déjà : aucun essai à montrer. */
      essais: [],
    };
  }
  try {
    const brut = await Bun.file(f).bytes();
    /* Bun.Image lit l'orientation EXIF : la copie sort déjà droite. */
    const meta = await new Image(brut).metadata();
    const largeur = Math.round(Number(meta && meta.width) || 0);
    const hauteur = Math.round(Number(meta && meta.height) || 0);
    if (!largeur) return { fichier: f, webp: null, largeur: 0, octets: 0, essais: [] };
    const depart = Math.min(1600, largeur);
    const paliers = [depart, ...LARGEURS_GRAND.filter((w) => w < depart)];
    /* Une image transparente (logo, détourage) ne passe jamais en JPEG : le JPEG
       n'a pas de transparence, et son fond sortirait noir. Elle reste PNG, et
       son jumeau WebP garde aussi la transparence. */
    if (aTransparence(brut)) {
      let meilleur: { octets: Uint8Array; w: number } | null = null;
      for (const w of paliers) {
        const h = Math.max(1, Math.round((hauteur * w) / largeur));
        const o = await new Image(brut).resize(w, h).png().bytes();
        if (o && o.byteLength >= 500) meilleur = { octets: o, w };
        if (meilleur && meilleur.octets.byteLength <= POIDS_GRAND) break;
      }
      if (!meilleur) return { fichier: f, webp: null, largeur: 0, octets: 0, essais: [] };
      const sortiePng = f.replace(/\.(jpg|png|webp)$/i, "-grand.png");
      writeFileSync(sortiePng, meilleur.octets);
      let jumeauGarde: string | null = null;
      try {
        const h = Math.max(1, Math.round((hauteur * meilleur.w) / largeur));
        const w = await new Image(brut).resize(meilleur.w, h).webp({ quality: 80 }).bytes();
        if (w && w.byteLength >= 500 && w.byteLength < meilleur.octets.byteLength * 0.85) {
          writeFileSync(jumeau, w);
          jumeauGarde = jumeau;
        } else {
          rmSync(jumeau, { force: true });
        }
      } catch {}
      return {
        fichier: sortiePng,
        webp: jumeauGarde,
        largeur: meilleur.w,
        octets: meilleur.octets.byteLength,
        essais: [{ largeur: meilleur.w, qualite: 0, octets: meilleur.octets.byteLength }],
      };
    }
    let octets: Uint8Array | null = null;
    /* Chaque essai est noté : largeur, qualité, poids. */
    const essais: { largeur: number; qualite: number; octets: number }[] = [];
    let garde = depart;
    for (const w of paliers) {
      const h = Math.max(1, Math.round((hauteur * w) / largeur));
      const source = w < largeur ? new Image(brut).resize(w, h) : new Image(brut);
      if (ext === "png") {
        const o = await source.png().bytes();
        if (o && o.byteLength >= 1000) {
          octets = o;
          garde = w;
        }
      } else {
        for (const q of QUALITES) {
          const o = await new Image(brut).resize(w, h).jpeg({ quality: q }).bytes();
          if (o && o.byteLength >= 1000) {
            octets = o;
            garde = w;
            essais.push({ largeur: w, qualite: q, octets: o.byteLength });
          }
          if (o && o.byteLength <= POIDS_GRAND) break;
        }
      }
      if (octets && octets.byteLength <= POIDS_GRAND) break;
    }
    if (!octets || octets.byteLength < 1000) return { fichier: f, webp: null, largeur: 0, octets: 0, essais };
    /* Un PNG trop lourd passe en JPEG : la transparence est perdue, mais la page
       reste legere. Le nom dit la vraie nature du fichier. */
    let sortie = grand;
    if (ext === "png" && octets.byteLength > POIDS_GRAND) {
      for (const q of QUALITES) {
        const h = Math.max(1, Math.round((hauteur * garde) / largeur));
        const o = await new Image(brut).resize(garde, h).jpeg({ quality: q }).bytes();
        if (o && o.byteLength >= 1000) {
          octets = o;
          sortie = garde < largeur ? grand.replace(/-grand\.png$/i, "-grand.jpg") : grand.replace(/-grand\.png$/i, "-grand.jpg");
        }
        if (octets.byteLength <= POIDS_GRAND) break;
      }
    }
    writeFileSync(sortie, octets);
    /* Le WebP ne part que s'il fait gagner vraiment de la place. */
    try {
      const h = Math.max(1, Math.round((hauteur * garde) / largeur));
      const w = await new Image(brut).resize(garde, h).webp({ quality: 75 }).bytes();
      if (w && w.byteLength >= 1000 && w.byteLength < octets.byteLength * 0.85) {
        writeFileSync(jumeau, w);
      } else {
        rmSync(jumeau, { force: true });
      }
    } catch {}
    return {
      fichier: sortie,
      webp: existsSync(jumeau) ? jumeau : null,
      largeur: garde,
      octets: octets.byteLength,
      essais,
    };
  } catch {
    return { fichier: f, webp: null, largeur: 0, octets: 0, essais: [] };
  }
}

/**
 * Fabrique tout de suite la grande copie de la photo principale. Appelée après
 * chaque changement de photo : le dossier ne dépend plus de la première visite,
 * et l'export ne change pas d'un coup à l'autre.
 */
/**
 * Note dans la fiche le poids réel des copies servies. L'app le montre, et
 * signale les photos qui touchent le plafond. Aucune page n'est réécrite :
 * ces nombres ne changent rien au site.
 */
export function noterPoids(
  id: string,
  src: string,
  valeurs: { copie?: number; grande?: { octets: number; largeur: number } }
): void {
  const client = lireClient(id);
  if (!client) return;
  let touche = false;
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (q.id !== "photos" || !Array.isArray(q.valeur)) continue;
      q.valeur = (q.valeur as Record<string, unknown>[]).map((p) => {
        if (!p || p.src !== src) return p;
        touche = true;
        return {
          ...p,
          ...(valeurs.copie ? { poids: valeurs.copie } : {}),
          ...(valeurs.grande ? { grande: valeurs.grande } : {}),
        };
      });
    }
  }
  if (touche) {
    client.updatedAt = new Date().toISOString();
    ecrire(client);
  }
}

export async function produireGrande(id: string): Promise<void> {
  const client = lireClient(id);
  if (!client) return;
  const f = join(clientsDir(), id, "site.html");
  if (!existsSync(f)) return;
  /* La principale est celle qui part en premier, pas encore renommée. */
  const m = readFileSync(f, "utf8").match(
    /<img src="[^"]*\/photos\/(p_[a-z0-9]+)\.(jpg|png|webp)"[^>]*fetchpriority="high"/
  );
  if (!m) return;
  const source = m[1] + "." + m[2];
  const g = await photoGrande(id, source);
  if (!g) return;
  if (g.octets) {
    noterPoids(id, "/sites/" + id + "/photos/" + source, {
      grande: { octets: g.octets, largeur: g.largeur },
    });
  }
  /* La page est réécrite avec le vrai nom de la copie, maintenant qu'elle existe. */
  regenerer(id);
}

/**
 * La photo prête pour le site : 900 px de large au plus. La version réduite est
 * écrite à côté de l'original, une seule fois. L'original n'est jamais touché.
 */
export async function photoServie(id: string, nom: string): Promise<string | null> {
  const f = fichierPhoto(id, nom);
  if (!f) return null;
  const reduit = f.replace(/\.(jpg|png|webp)$/i, "-900.jpg");
  const reduitPng = f.replace(/\.(jpg|png|webp)$/i, "-900.png");
  if (existsSync(reduit)) return reduit;
  if (existsSync(reduitPng)) return reduitPng;
  try {
    const Image = (Bun as any).Image;
    if (!Image) return f;
    const brut = await Bun.file(f).bytes();
    /* Bun.Image lit l'orientation EXIF : une photo prise à la verticale sort
       déjà verticale, et la copie ne garde pas les données du téléphone. */
    const meta = await new Image(brut).metadata();
    if (!meta || !Number(meta.width)) return f;
    const largeur = Number(meta.width);
    const hauteur = Number(meta.height);
    /* Déjà petite : la page la reçoit telle quelle. */
    if (largeur <= 900) return f;
    /* Une image transparente reste PNG : le JPEG la remplirait de noir. */
    if (aTransparence(brut)) {
      const png = await new Image(brut)
        .resize(900, Math.max(1, Math.round((hauteur * 900) / largeur)))
        .png()
        .bytes();
      if (!png || png.byteLength < 500) return f;
      writeFileSync(reduitPng, png);
      return reduitPng;
    }
    const octets = await new Image(brut)
      .resize(900, Math.max(1, Math.round((hauteur * 900) / largeur)))
      .jpeg({ quality: 82 })
      .bytes();
    if (!octets || octets.byteLength < 1000) return f;
    writeFileSync(reduit, octets);
    return reduit;
  } catch {
    return f;
  }
}

/**
 * Prépare la photo tout de suite : une copie de 900 px en JPEG, et une en WebP.
 * La première visite n'a plus rien à calculer. Les deux copies sont écrites à
 * côté de l'original ; le navigateur choisit celle qu'il sait lire.
 */
export async function preparerPhoto(id: string, nom: string): Promise<{ jpeg: number; webp: number; largeur: number } | null> {
  const f = fichierPhoto(id, nom);
  if (!f) return null;
  const Image = (Bun as any).Image;
  if (!Image) return null;
  const brut = await Bun.file(f).bytes();
  const meta = await new Image(brut).metadata();
  if (!meta || !Number(meta.width)) return null;
  /* Bun.Image lit l'orientation EXIF : la photo sort déjà droite. */
  const largeur = Number(meta.width);
  const hauteur = Number(meta.height);
  const base = f.replace(/\.(jpg|png|webp)$/i, "");
  const l = largeur > 900 ? 900 : largeur;
  const h = largeur > 900 ? Math.max(1, Math.round((hauteur * 900) / largeur)) : hauteur;
  let jpeg = 0;
  let webp = 0;
  /* Une image transparente reste PNG : pas d'aplat noir. */
  if (aTransparence(brut)) {
    let png: Uint8Array | null = null;
    try {
      const o = await new Image(brut).resize(l, h).png().bytes();
      if (o && o.byteLength > 500) png = o;
    } catch {}
    let w: Uint8Array | null = null;
    try {
      const o = await new Image(brut).resize(l, h).webp({ quality: 80 }).bytes();
      if (o && o.byteLength > 500) w = o;
    } catch {}
    if (png) {
      writeFileSync(base + "-900.png", png);
      rmSync(base + "-900.jpg", { force: true });
      jpeg = png.byteLength;
    }
    if (png && w && w.byteLength < png.byteLength * 0.85) {
      writeFileSync(base + "-900.webp", w);
      webp = w.byteLength;
    } else {
      rmSync(base + "-900.webp", { force: true });
    }
    return { jpeg, webp, largeur: Math.min(largeur, 900) };
  }
  /* 150 ko au plus : la qualité descend par paliers, jamais sous 60. */
  try {
    let octets: Uint8Array | null = null;
    for (const q of QUALITES) {
      const o = await new Image(brut).resize(l, h).jpeg({ quality: q }).bytes();
      if (o && o.byteLength > 1000) octets = o;
      if (o && o.byteLength <= POIDS_900) break;
    }
    if (octets) {
      writeFileSync(base + "-900.jpg", octets);
      jpeg = octets.byteLength;
    }
  } catch {}
  try {
    const octets = await new Image(brut).resize(l, h).webp({ quality: 75 }).bytes();
    if (octets && octets.byteLength > 1000) {
      writeFileSync(base + "-900.webp", octets);
      webp = octets.byteLength;
    }
  } catch {}
  /* Le WebP ne reste que s'il fait gagner au moins 15 %. */
  if (webp > 0 && jpeg > 0 && webp >= jpeg * 0.85) {
    rmSync(base + "-900.webp", { force: true });
    webp = 0;
  }
  return { jpeg, webp, largeur: Math.min(largeur, 900) };
}

/** La copie WebP d'une photo, si elle existe : le navigateur récent la prend. */
export function photoWebp(id: string, nom: string): string | null {
  const f = fichierPhoto(id, nom);
  if (!f) return null;
  const webp = f.replace(/[.](jpg|png|webp)$/i, "-900.webp");
  /* Jamais plus lourd que le JPEG : le WebP ne part que s il fait gagner. */
  if (!existsSync(webp)) return null;
  const jpeg = f.replace(/[.](jpg|png|webp)$/i, "-900.jpg");
  if (existsSync(jpeg) && statSync(webp).size >= statSync(jpeg).size) return null;
  return webp;
}

/** Choisit le rôle d'une photo, ou le retire (« à classer »), puis réécrit la page. */
export function changerRolePhoto(id: string, src: string, role: string): ClientFiche {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const cle = rolePhotoValide(role);
  let trouve = false;
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (q.id !== "photos" || !Array.isArray(q.valeur)) continue;
      q.valeur = (q.valeur as { src?: string }[]).map((p) => {
        if (!p || p.src !== src) return p;
        trouve = true;
        return { ...(p as object), role: cle };
      });
    }
  }
  if (!trouve) throw new Error("Photo inconnue");
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
}

/**
 * Range les photos dans l'ordre reçu (une liste de `src`). Une photo absente de
 * la liste garde sa place à la fin. Puis la page est réécrite.
 */
export function ordonnerPhotos(id: string, ordre: string[]): ClientFiche {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const voulu = (Array.isArray(ordre) ? ordre : []).map((s) => String(s || ""));
  for (const g of client.fiche.groupes) {
    for (const q of g.questions) {
      if (q.id !== "photos" || !Array.isArray(q.valeur)) continue;
      const avant = q.valeur as { src?: string }[];
      const trie: { src?: string }[] = [];
      for (const src of voulu) {
        const p = avant.find((x) => x && x.src === src);
        if (p && !trie.includes(p)) trie.push(p);
      }
      for (const p of avant) if (!trie.includes(p)) trie.push(p);
      q.valeur = trie;
    }
  }
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
}

/** Le chemin d'un fichier photo, s'il est bien dans le dossier de cette fiche. */
export function fichierPhoto(id: string, nom: string): string | null {
  if (!idValide(id) || !/^p_[a-z0-9]+\.(jpg|png|webp)$/.test(nom)) return null;
  const f = join(clientsDir(), id, "photos", nom);
  return existsSync(f) ? f : null;
}

/* ---------------- le site ---------------- */

function photosCompletes(fiche: Fiche): { src?: string; alt?: string; metier?: string; role?: string }[] {
  const brut = valeurDe(fiche, "photos");
  if (!Array.isArray(brut)) return [];
  return brut
    .filter((p: any) => p && String(p.src || "").trim() && String(p.alt || "").trim().length >= 3)
    .map((p: any) => ({ src: p.src, alt: p.alt, metier: p.metier, role: rolePhotoValide(p.role) }));
}

/* Les fichiers d'un site servi : le HTML d'entrée, puis ses voisins. Le CSS
   porte une empreinte : le navigateur le garde un an, et un nouveau CSS prend
   un nouveau nom. */
const PAGES_SITE = [
  "mode.js",
  "etat.js",
  "mentions-legales.html",
  "confidentialite.html",
  "cgv.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  "_headers",
  "apercu.png",
] as const;

const TYPES_SITE: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".png": "image/png",
};

/**
 * La photo principale porte `?g=1` : le serveur sert alors la grande copie.
 * Aucune autre ne change d'adresse.
 */
/**
 * Chaque photo de la page reçoit ses vrais fichiers : la copie `-grand` pour la
 * principale, la `-900` pour les autres. Un `<picture>` propose le WebP quand il
 * existe, avec le JPEG en repli : un navigateur sans WebP voit quand même la
 * photo. Aucun paramètre dans les adresses.
 */
function habillerPhotos(page: string, id: string): { html: string; nom: string } {
  const debut = "/sites/" + id + "/photos/";
  const dossier = join(clientsDir(), id, "photos");
  let principale = "";
  const html = String(page || "").replace(/<img src="([^"]+)"([^>]*)>/g, (balise, src: string, suite: string) => {
    if (!src.startsWith(debut)) return balise;
    const nom = src.slice(debut.length);
    const parts = nom.match(/^(p_[a-z0-9]+)\.(jpg|png|webp)$/);
    if (!parts) return balise;
    const estPrincipale = /fetchpriority="high"/.test(suite);
    const suffixe = estPrincipale ? "-grand" : "-900";
    /* La copie peut avoir changé de nature (un PNG trop lourd devient un JPEG) :
       on prend la première qui existe. */
    const fichier =
      [parts[1] + suffixe + "." + parts[2], parts[1] + suffixe + ".jpg", parts[1] + suffixe + ".png"].find((n) =>
        existsSync(join(dossier, n))
      ) || "";
    const jumeau = parts[1] + suffixe + ".webp";
    const srcFinal = debut + (fichier || nom);
    if (estPrincipale) principale = nom;
    const img = '<img src="' + srcFinal + '"' + suite + ">";
    /* Le repli est toujours là : le WebP passe en source, le JPEG reste l'image. */
    return existsSync(join(dossier, jumeau))
      ? '<picture><source srcset="' + debut + jumeau + '" type="image/webp">' + img + "</picture>"
      : img;
  });
  return { html, nom: principale };
}

/** Écrit le site de la fiche dans data/clients/<id>/. */
export function regenerer(id: string): { html: string; at: string } {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const { fiche, vitrine } = libs();
  const plat = fiche.depuisFiche(client.fiche) as Record<string, unknown>;
  // le moteur ne montre qu'une photo complète ; on ne lui passe que celles-là
  plat.photos = photosCompletes(client.fiche).map((p) => ({ src: p.src, alt: p.alt, role: p.role }));
  const reglages = client.fiche.reglages || {};
  /* Le CSS part à côté du HTML. Sa longueur ne change pas son contenu : on
     calcule d'abord l'empreinte, puis on écrit les pages qui le citent. */
  const paquet = vitrine.construireSite({ ...plat, ...reglages, demo: false }, { inlineCss: false });
  const empreinte = createHash("sha256").update(paquet.css).digest("hex").slice(0, 10);
  const nomCss = "style-" + empreinte + ".css";
  const base = "/sites/" + id + "/";
  /* Les liens du site restent relatifs : une balise base dit où ils tombent. */
  const servir = (page: string) =>
    String(page || "")
      .split('href="style.css"')
      .join('href="' + nomCss + '"')
      .split("<head>")
      .join('<head>\n<base href="' + base + '">');
  /* La photo principale (celle qui part en premier) reçoit sa grande copie : la
     même adresse, avec ?g=1. Le serveur la fabrique à la première visite, et
     supprime celle qui ne sert plus. */
  const principale = habillerPhotos(paquet.html, id);
  const html = servir(principale.html);
  const dossier = join(clientsDir(), id);
  if (!existsSync(dossier)) mkdirSync(dossier, { recursive: true });
  writeFileSync(join(dossier, "site.html"), html, "utf8");
  writeFileSync(join(dossier, nomCss), paquet.css, "utf8");
  const voisins: Record<string, string> = {
    "mode.js": paquet.jsMode || "",
    "etat.js": paquet.js || "",
    "mentions-legales.html": servir(paquet.legalHtml),
    "confidentialite.html": servir(paquet.confidentialite || ""),
    "cgv.html": servir(paquet.cgv || ""),
    "produits.html": servir(paquet.produits || ""),
    "404.html": servir(paquet.notFound || ""),
    "robots.txt": paquet.robots || "",
    "sitemap.xml": paquet.sitemap || "",
    "_headers": paquet.entetes || "",
  };
  for (const [nom, contenu] of Object.entries(voisins)) {
    if (contenu) writeFileSync(join(dossier, nom), contenu, "utf8");
  }
  /* La carte de partage vient de la fiche : nom et métier, aucune photo inventée. */
  if (paquet.apercu && paquet.apercu.length) writeFileSync(join(dossier, "apercu.png"), paquet.apercu);
  /* Une seule grande copie : celle que la page affiche. Les autres partent. */
  const dossierPhotos = join(dossier, "photos");
  if (existsSync(dossierPhotos)) {
    const garde = principale.nom.replace(/\.(jpg|png|webp)$/i, "");
    for (const f of readdirSync(dossierPhotos)) {
      if (!/-grand\.(jpg|png|webp)$/i.test(f)) continue;
      if (garde && f.startsWith(garde + "-grand")) continue;
      rmSync(join(dossierPhotos, f), { force: true });
    }
  }
  const at = new Date().toISOString();
  client.siteAt = at;
  client.siteCss = nomCss;
  ecrire(client);
  /* Ce qui empêche de publier (produits en trop, prix manquant, CGV
     incomplète) : l'app le montre, le test le lit. */
  return { html, at, bloquants: paquet.bloquants || [] };
}

/* Ce que chaque règle demande : une réponse de la fiche, ou un réglage du site.
   Un identifiant absent de la fiche ne renvoie rien : la règle garde sa phrase. */
const CIBLES_REGLES: Record<string, { questions?: string[]; groupe?: string; reglage?: string }> = {
  A1: { questions: ["metier", "ville"] },
  A2: { questions: ["accroche"] },
  A3: { questions: ["metier", "ville"] },
  A4: { questions: ["photos"] },
  A5: { questions: ["nom", "adresse", "telephone", "horaires"] },
  B1: { questions: ["presentation"] },
  B5: { groupe: "horaires" },
  C1: { reglage: "Palette proposée" },
  D1: { questions: ["telephone", "adresse"] },
  D4: { questions: ["nom", "adresse", "telephone"] },
};

export function verifierRegles(id: string): {
  total: number;
  reussi: number;
  attente: number;
  aCorriger: number;
  sansObjet: number;
  manqueContenu: boolean;
  regles: {
    id: string;
    partie: string;
    titre: string;
    phrase: string;
    statut: string;
    etat: "passee" | "attente" | "aCorriger" | "sansObjet";
    message: string;
    cible: { genre: "champ" | "reglage" | "groupe"; id: string; nom: string } | null;
    raison: string;
    cibles: { genre: "champ" | "reglage" | "groupe"; id: string; nom: string }[];
  }[];
  rates: { id: string; message: string }[];
} {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const { fiche, vitrine, regles } = libs();
  const plat = fiche.depuisFiche(client.fiche) as Record<string, unknown>;
  plat.photos = photosCompletes(client.fiche).map((p) => ({ src: p.src, alt: p.alt, role: p.role }));
  const regl = client.fiche.reglages || {};
  const complet = { ...plat, ...regl, demo: false };
  /* Le site tel qu'il part chez l'hébergeur : HTML, CSS et mentions séparés.
     Les règles comptent ce que le visiteur reçoit, pas le fichier unique. */
  const site = vitrine.construireSite(complet, { inlineCss: false });
  const liste = regles.verifier({
    html: site.html,
    css: site.css,
    legalHtml: site.legalHtml,
    fiche: vitrine.normaliser(complet),
    mode: "genere",
  });
  /* Une règle qui tombe parce que le contenu manque n'est pas une faute du
     site : elle attend les réponses de la fiche. */
  const manqueContenu = site.html.indexOf("<mark>À COMPLÉTER</mark>") >= 0 || site.legalHtml.indexOf("<mark>À COMPLÉTER</mark>") >= 0;
  /* Les libellés exacts de la fiche, groupe et question. */
  const ecran = fichePourEcran(client);
  const libelles = new Map<string, string>();
  for (const g of (ecran.groupes || []) as any[]) {
    for (const q of g.questions || []) libelles.set(q.id, g.titre + " → " + q.question);
  }
  const cibles = (rid: string) => {
    const m = CIBLES_REGLES[rid];
    const out: { genre: "champ" | "reglage" | "groupe"; id: string; nom: string }[] = [];
    if (!m) return out;
    for (const q of m.questions || []) {
      const nom = libelles.get(q);
      if (nom) out.push({ genre: "champ", id: q, nom });
    }
    if (m.groupe) {
      const g = ((ecran.groupes || []) as any[]).find((x) => x.id === m.groupe);
      if (g) out.push({ genre: "groupe", id: m.groupe, nom: g.titre });
    }
    if (m.reglage) out.push({ genre: "reglage", id: m.reglage === "Palette proposée" ? "palette" : "template", nom: m.reglage });
    return out;
  };
  /* Pourquoi une règle ne s'applique pas : le fait de la fiche, sinon la
     raison que le contrôleur a lui-même écrite. Jamais une phrase inventée. */
  const nbPhotos = photosCompletes(client.fiche).length;
  const raisons: Record<string, string> = {
    A6: "Les délais ne se lisent pas dans la fiche : il faut mesurer sur un téléphone.",
    C3: nbPhotos === 0 ? "Aucune photo dans la fiche." : nbPhotos === 1 ? "Une seule photo dans la fiche." : "Trop peu de photos complètes pour comparer.",
    C4: "Le site n'a aucune apparition animée.",
    B3: "Le site n'a pas de menu.",
    B4: "Un seul bouton par écran dans ce site.",
    B5: "Les horaires et les prix ne sont pas dans la fiche.",
    B6: "Aucun bouton avec états dans ce site.",
    C1: "Aucune palette déclarée dans la fiche.",
    C2: "Aucune police déclarée dans la fiche.",
    D2: "Pas de page de mentions dans ce site.",
    D3: "Les couleurs ne sont pas dans des variables.",
    D4: "Pas de données de commerce dans la page.",
  };
  const detail = liste.map((x) => {
    const etat =
      x.statut === "reussi"
        ? "passee"
        : x.statut === "rate"
          ? manqueContenu
            ? "attente"
            : "aCorriger"
          : "sansObjet";
    return {
      id: x.id,
      partie: x.partie,
      titre: x.titre,
      phrase: x.phrase,
      statut: x.statut,
      etat,
      message: x.message,
      raison: etat === "sansObjet" ? raisons[x.id] || x.message : "",
      cible: etat === "passee" ? null : cibles(x.id)[0] || null,
      cibles: etat === "passee" ? [] : cibles(x.id),
    } as const;
  });
  const rates = liste.filter((x) => x.statut === "rate").map((x) => ({ id: x.id, message: x.message }));
  return {
    total: liste.length,
    reussi: detail.filter((x) => x.etat === "passee").length,
    attente: detail.filter((x) => x.etat === "attente").length,
    aCorriger: detail.filter((x) => x.etat === "aCorriger").length,
    sansObjet: detail.filter((x) => x.etat === "sansObjet").length,
    manqueContenu,
    regles: detail,
    rates,
  };
}

/* Le site est réécrit dès que le moteur, les palettes ou les réglages bougent :
   une fiche ancienne prend la nouvelle palette et le mode sombre sans rien
   ressaisir. */
function sourcesPlusRecentes(site: string): boolean {
  const sources = ["moteur.js", "palette.js", "palettes.js", "reglages.js"].map((f) =>
    join(ROOT, "niches", "generateur", f)
  );
  try {
    const quand = statSync(site).mtimeMs;
    return sources.some((f) => existsSync(f) && statSync(f).mtimeMs > quand);
  } catch {
    return true;
  }
}

/**
 * L'export du site : les fichiers tels qu'on les livre, dans un sous-dossier
 * « livraison ». La page d'accueil devient index.html, et plus aucun chemin ne
 * passe par /sites/<id>/ : le dossier s'ouvre sur n'importe quel hébergeur.
 */
/** L'adresse du site, tapée par Sacha : « boulangerie-essai.fr », sans chemin. */
export function domaineValide(brut: unknown): string | null {
  const t = String(brut || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\/+$/, "");
  if (!t || t.length > 120) return null;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(t)) return null;
  return t;
}

export async function exporterSite(
  id: string,
  domaineBrut?: unknown
): Promise<{ fichiers: { nom: string; octets: number }[]; octets: number; domaine: string | null; avertissement: string }> {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const source = join(clientsDir(), id);
  /* La grande copie de la principale est faite ici : le dossier livré ne
     dépend pas de la dernière visite ni d'une manipulation antérieure. */
  await produireGrande(id);
  if (!existsSync(join(source, "site.html"))) regenerer(id);
  const cible = join(source, "livraison");
  rmSync(cible, { recursive: true, force: true });
  mkdirSync(cible, { recursive: true });
  const base = "/sites/" + id + "/";
  /* L adresse donnée une fois reste dans la fiche : les exports suivants la reprennent. */
  const domaine = domaineValide(domaineBrut) || domaineValide(valeurDe(client.fiche, "domaine"));
  /* Le domaine donné entre dans la fiche : le sitemap et les adresses du site
     le reprennent, au lieu d un domaine inventé. */
  if (domaine) {
    const url = "https://" + domaine;
    let change = false;
    for (const g of client.fiche.groupes) {
      for (const q of g.questions) {
        if (q.id !== "domaine" || String(q.valeur || "").trim() === url) continue;
        q.valeur = url;
        q.etat = "public_sur";
        change = true;
      }
    }
    if (change) {
      client.updatedAt = new Date().toISOString();
      ecrire(client);
    }
    regenerer(id);
  }
  const racine = domaine ? "https://" + domaine + "/" : "";
  /* Sans domaine, aucun lien absolu ne reste : le dossier se lit hors du
     serveur. Avec un domaine, chaque adresse du site prend son vrai nom. */
  const portable = (html: string) =>
    html
      .split('<base href="' + base + '">')
      .join("")
      .split(base)
      .join(domaine ? racine : "./");
  const fichiers: { nom: string; octets: number }[] = [];
  const ecrireFichier = (nom: string, contenu: string | Uint8Array) => {
    writeFileSync(join(cible, nom), contenu);
    fichiers.push({ nom, octets: statSync(join(cible, nom)).size });
  };
  /* Les images du site : un vrai nom de fichier chacune, et rien d'autre dans
     le dossier. Un hébergeur statique sert donc exactement ce que la page
     montre, sans paramètre à interpréter. */
  const sourcePhotos = join(source, "photos");
  const dossierImages = join(cible, "images");
  const images = new Map<string, string>();
  const choisirImage = (ref: string): string => {
    if (images.has(ref)) return images.get(ref)!;
    const ext = ((ref.match(/\.(jpg|png|webp)$/i) || [])[1] || "jpg").toLowerCase();
    const base = ref.replace(/(-grand|-900)?\.(jpg|png|webp)$/i, "");
    const original = base + "." + ext;
    /* Une source WebP reste du WebP : c'est le repli de l'image qui garantit
       l'affichage. Un JPEG reste un JPEG. La grande copie d'abord, puis la
       900 px, en dernier l'original. Jamais un 404. */
    const candidats =
      ext === "webp"
        ? [base + "-grand.webp", base + "-900.webp"]
        : [base + "-grand." + ext, base + "-900." + ext, base + "-900.jpg", original];
    const choisi = candidats.find((c) => existsSync(join(sourcePhotos, c))) || "";
    if (!choisi) {
      images.set(ref, "");
      return "";
    }
    mkdirSync(dossierImages, { recursive: true });
    writeFileSync(join(dossierImages, choisi), readFileSync(join(sourcePhotos, choisi)));
    /* Une image peut être citée deux fois (galerie et aperçu de partage) :
       elle ne compte qu'une fois dans la liste livrée. */
    const nomLivre = "images/" + choisi;
    if (!fichiers.some((f) => f.nom === nomLivre)) {
      fichiers.push({ nom: nomLivre, octets: statSync(join(dossierImages, choisi)).size });
    }
    images.set(ref, "images/" + choisi);
    return "images/" + choisi;
  };
  const htmlSource = existsSync(join(source, "site.html")) ? readFileSync(join(source, "site.html"), "utf8") : "";
  /* Toutes les adresses de photo, dans la page comme dans l'aperçu de partage. */
  const refImage = /\/sites\/[\w-]+\/photos\/(p_[a-z0-9]+(?:-grand|-900)?\.(?:jpg|png|webp))/g;
  for (const m of htmlSource.matchAll(refImage)) choisirImage(m[1]);
  /* Une image dont le fichier a disparu sort de la page : pas de case cassée. */
  const htmlImages = (html: string) =>
    html
      .replace(refImage, (_t, ref: string) => images.get(ref) || "")
      .replace(/<img [^>]*src=""[^>]*>/g, "")
      .replace(/<source [^>]*srcset=""[^>]*>/g, "")
      .replace(/<meta property="og:image" content="">/g, "");
  for (const nom of readdirSync(source).sort()) {
    if (nom === "livraison" || nom === "photos") continue;
    const chemin = join(source, nom);
    if (!statSync(chemin).isFile()) continue;
    if (nom === "site.html") {
      ecrireFichier("index.html", portable(htmlImages(htmlSource)));
      continue;
    }
    /* Le sitemap ne part que si le domaine est connu : sinon il mentirait. */
    if (nom === "sitemap.xml") {
      if (!domaine) continue;
      const xml = readFileSync(chemin, "utf8").split(base).join(racine);
      ecrireFichier("sitemap.xml", xml);
      continue;
    }
    if (nom === "robots.txt") {
      const txt = domaine ? readFileSync(chemin, "utf8").split(base).join(racine) : readFileSync(chemin, "utf8");
      ecrireFichier("robots.txt", txt);
      continue;
    }
    if (/\.html$/.test(nom)) {
      ecrireFichier(nom, portable(readFileSync(chemin, "utf8")));
      continue;
    }
    ecrireFichier(nom, readFileSync(chemin));
  }
  /* Le dossier images/ est déjà écrit : une image par photo de la page, avec
     son vrai nom. Ni original, ni copie qui ne sert pas. */
  const octets = fichiers.reduce((s, f) => s + f.octets, 0);
  return {
    fichiers,
    octets,
    domaine,
    avertissement: domaine
      ? "Site exporté pour https://" + domaine
      : "Domaine du site non donné : le sitemap n'est pas livré, les adresses restent relatives.",
  };
}

/**
 * L'archive du site : le dossier livré, zippé, avec un nom lisible. C'est ce
 * que le navigateur enregistre, du PC comme du téléphone.
 */
export async function archiveSite(id: string, domaineBrut?: unknown): Promise<{ nom: string; octets: Uint8Array }> {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  await exporterSite(id, domaineBrut);
  const dossier = join(clientsDir(), id, "livraison");
  const entrees: { nom: string; octets: Uint8Array }[] = [];
  const ajouter = (base: string, prefixe: string) => {
    for (const nom of readdirSync(base).sort()) {
      const chemin = join(base, nom);
      if (statSync(chemin).isDirectory()) {
        ajouter(chemin, prefixe + nom + "/");
        continue;
      }
      entrees.push({ nom: prefixe + nom, octets: new Uint8Array(readFileSync(chemin)) });
    }
  };
  ajouter(dossier, "");
  const nom = String(client.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "nom")?.valeur || "");
  return { nom: nomArchive(nom), octets: zip(entrees) };
}

/** Un fichier du site (CSS, page légale, script), avec son type et son cache. */
export function fichierSite(id: string, nom: string): { chemin: string; type: string; cache: string } | null {
  if (!idValide(id)) return null;
  const estCss = /^style-[a-f0-9]{10}\.css$/.test(nom);
  if (!estCss && !(PAGES_SITE as readonly string[]).includes(nom)) return null;
  const chemin = join(clientsDir(), id, nom);
  if (!existsSync(chemin)) return null;
  const ext = nom.slice(nom.lastIndexOf("."));
  return {
    chemin,
    type: TYPES_SITE[ext] || "application/octet-stream",
    /* Le CSS a un nom unique : il ne change jamais. Le reste suit la fiche. */
    cache: estCss ? "public, max-age=31536000, immutable" : "no-store",
  };
}

export function siteDe(id: string): string | null {
  const client = lireClient(id);
  if (!client) return null;
  const f = join(clientsDir(), id, "site.html");
  const css = join(clientsDir(), id, client.siteCss || "");
  const t = travail(id);
  if (t.minuteur || t.enCours || t.encore || !existsSync(f) || sourcesPlusRecentes(f) || (client.siteCss && !existsSync(css))) {
    return regenererMaintenant(id).html;
  }
  if (existsSync(f) && !sourcesPlusRecentes(f) && (!client.siteCss || existsSync(css))) {
    return readFileSync(f, "utf8");
  }
  return regenerer(id).html;
}

/** Efface une fiche, ses photos et son site. Sert au nettoyage, et à rien d'autre. */
export function supprimerClient(id: string): boolean {
  if (!idValide(id)) return false;
  const client = lireClient(id);
  if (!client) return false;
  rmSync(fichierDe(id), { force: true });
  const dossier = join(clientsDir(), id);
  if (existsSync(dossier)) rmSync(dossier, { recursive: true, force: true });
  return true;
}

/* ---------------- accès depuis le téléphone ---------------- */

/** L'adresse du PC sur le réseau local, pour ouvrir une fiche depuis l'iPhone. */
export function adresseLocale(port: number): string {
  const reseaux = networkInterfaces();
  for (const nom of Object.keys(reseaux)) {
    for (const a of reseaux[nom] || []) {
      if (a.family === "IPv4" && !a.internal) return `http://${a.address}:${port}`;
    }
  }
  return `http://127.0.0.1:${port}`;
}
