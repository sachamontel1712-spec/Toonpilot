/**
 * Les fiches « Clients » : un commerce, ses réponses, et le site qui en sort.
 *
 * Le site naît dès la création de la fiche : seules les réponses marquées
 * « public et sûr » sortent dans la page, tout le reste est marqué « à compléter ».
 * Chaque réponse réécrit la page, pour que Sacha voie tout de suite l'effet.
 *
 * La liste des questions vient de niches/fiches/modele.json, lu à chaque appel :
 * si le modèle change, l'écran suit sans qu'on recopie quoi que ce soit.
 * Les fiches vivent dans data/clients/ : jamais commitées, jamais publiées.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { networkInterfaces } from "node:os";
import { DATA_DIR } from "./db";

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

/* ---------------- le modèle et les outils de niches ---------------- */

export type FicheQuestion = { id: string; question: string; etat: string; valeur: unknown };
export type FicheGroupe = { id: string; titre: string; questions: FicheQuestion[] };
export type Fiche = { version: number; groupes: FicheGroupe[]; reglages?: Record<string, unknown> };

export type ClientFiche = {
  id: string;
  createdAt: string;
  updatedAt: string;
  siteAt?: string;
  fiche: Fiche;
};

let outils: {
  fiche: {
    ETATS: Record<string, string>;
    vide: () => Fiche;
    depuisFiche: (f: Fiche) => Record<string, unknown>;
    versFiche: (p: unknown) => Fiche;
  };
  vitrine: { construireSite: (f: unknown, o?: { inlineCss?: boolean }) => { html: string } };
} | null = null;

function libs() {
  if (outils) return outils;
  const fiche = requireCjs("../niches/generateur/fiche.js");
  requireCjs("../niches/generateur/palette.js");
  const vitrine = requireCjs("../niches/generateur/moteur.js");
  outils = { fiche, vitrine };
  return outils;
}

/** Le modèle de questions, tel qu'il est écrit dans niches/fiches/modele.json. */
export function modele(): { etats: Record<string, string>; groupes: FicheGroupe[] } {
  const brut = JSON.parse(readFileSync(MODELE_FILE, "utf8"));
  return {
    etats: brut.etats || brut._etats || {},
    groupes: (brut.groupes || []).map((g: FicheGroupe) => ({
      id: g.id,
      titre: g.titre,
      questions: g.questions.map((q) => ({
        id: q.id,
        question: q.question,
        etat: q.etat || "a_demander",
        valeur: q.valeur ?? "",
      })),
    })),
  };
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

export function progression(fiche: Fiche) {
  const toutes = fiche.groupes.flatMap((g) => g.questions);
  const faites = toutes.filter(repondue).length;
  const manquent = fiche.groupes.flatMap((g) =>
    g.questions
      .filter((q) => !repondue(q))
      .map((q) => ({ groupe: g.titre, id: q.id, question: q.question, etat: q.etat }))
  );
  return { repondues: faites, total: toutes.length, manquent };
}

/**
 * La fiche telle que l'écran la montre : l'ordre et les intitulés viennent du
 * modèle (modele.json), les réponses viennent de la fiche enregistrée. Une
 * question ajoutée au modèle apparaît donc toute seule, en « à demander ».
 */
export function fichePourEcran(client: ClientFiche): { groupes: FicheGroupe[]; repondues: number; total: number; manquent: { groupe: string; id: string; question: string; etat: string }[] } {
  const m = modele();
  const sauve = new Map<string, FicheQuestion>();
  for (const g of client.fiche.groupes) for (const q of g.questions) sauve.set(q.id, q);
  const groupes = m.groupes.map((g) => ({
    id: g.id,
    titre: g.titre,
    questions: g.questions.map((q) => {
      const s = sauve.get(q.id);
      return { id: q.id, question: q.question, etat: s?.etat || q.etat, valeur: s ? s.valeur : q.valeur };
    }),
  }));
  const dansModele = new Set(m.groupes.flatMap((g) => g.questions.map((q) => q.id)));
  for (const g of client.fiche.groupes) {
    const cible = groupes.find((x) => x.id === g.id);
    if (!cible) continue;
    for (const q of g.questions) if (!dansModele.has(q.id)) cible.questions.push(q);
  }
  const fiche: Fiche = { version: client.fiche.version, groupes };
  const p = progression(fiche);
  return { groupes, ...p };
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
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
      siteAt: client.siteAt || null,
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
  if (["services", "photos", "avis", "zone"].includes(id)) return lignes;
  return t.trim();
}

/* ---------------- création et réponses ---------------- */

export function creerClient(input: { nom?: string; commune?: string; metier?: string }): ClientFiche {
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

  const maintenant = new Date().toISOString();
  const client: ClientFiche = {
    id: "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    createdAt: maintenant,
    updatedAt: maintenant,
    fiche,
  };
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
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
    if (reponse.etat && ["public_sur", "a_demander", "manquant"].includes(reponse.etat)) q.etat = reponse.etat;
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
      const neuve: FicheQuestion = { id: q.id, question: q.question, etat: q.etat, valeur: q.valeur };
      cible.questions.push(neuve);
      trouve = poser(neuve);
      break;
    }
  }
  if (!trouve) throw new Error("Question inconnue : " + questionId);
  client.updatedAt = new Date().toISOString();
  ecrire(client);
  regenerer(client.id);
  return lireClient(client.id) || client;
}

/** Écrit le site de la fiche dans data/clients/<id>/site.html. */
export function regenerer(id: string): { html: string; at: string } {
  const client = lireClient(id);
  if (!client) throw new Error("Fiche introuvable");
  const { fiche, vitrine } = libs();
  const plat = fiche.depuisFiche(client.fiche) as Record<string, unknown>;
  const reglages = client.fiche.reglages || {};
  const site = vitrine.construireSite({ ...plat, ...reglages, demo: false }, { inlineCss: true });
  const dossier = join(clientsDir(), id);
  if (!existsSync(dossier)) mkdirSync(dossier, { recursive: true });
  writeFileSync(join(dossier, "site.html"), site.html, "utf8");
  const at = new Date().toISOString();
  client.siteAt = at;
  ecrire(client);
  return { html: site.html, at };
}

export function siteDe(id: string): string | null {
  const client = lireClient(id);
  if (!client) return null;
  const f = join(clientsDir(), id, "site.html");
  if (existsSync(f)) return readFileSync(f, "utf8");
  return regenerer(id).html;
}

/** Efface une fiche et son site. Sert au nettoyage, et à rien d'autre. */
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
