/**
 * Audit d'une page publique — Montaj / outil « Niches ».
 *
 * Utilisation :
 *   bun run niches/audit/audit.ts https://exemple.fr
 *   bun run niches/audit/audit.ts https://exemple.fr --fichier page.html   (essai hors ligne)
 *
 * Règles de conduite :
 *  - une seule page, une seule requête, aucun cookie, aucune relance ;
 *  - aucune protection contournée : si le site refuse (403, 429), on le dit ;
 *  - rien n'est enregistré, rien n'est publié, aucune capture n'est faite.
 *
 * Les règles qui demandent une mesure ou un coup d'œil sortent en « non vérifié ».
 */
import { join, dirname } from "node:path";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..");

const sourceRegles = await Bun.file(join(RACINE, "generateur", "regles.js")).text();
const fabrique = new Function(`${sourceRegles}\nreturn globalThis.MontajRegles;`)() as {
  verifier: (c: Record<string, unknown>) => { id: string; partie: string; titre: string; phrase: string; statut: string; message: string; bonus?: boolean }[];
  resume: (r: { statut: string }[]) => { total: number; reussi: number; rate: number; non_verifie: number };
};

const args = process.argv.slice(2);
const cible = args.find((a) => !a.startsWith("--"));
const iFichier = args.indexOf("--fichier");
const fichier = iFichier >= 0 ? args[iFichier + 1] : "";

if (!cible) {
  console.error("Usage : bun run niches/audit/audit.ts https://exemple.fr");
  console.error("        bun run niches/audit/audit.ts https://exemple.fr --fichier page.html");
  process.exit(2);
}

let adresse = "";
try {
  adresse = new URL(cible).toString();
} catch {
  console.error(`Adresse invalide : ${cible}`);
  process.exit(2);
}
if (!/^https?:$/.test(new URL(adresse).protocol)) {
  console.error("Seules les adresses http et https sont acceptées.");
  process.exit(2);
}

/* ---- une seule requête ---- */
let html = "";
if (fichier) {
  html = await Bun.file(fichier).text();
  console.log(`Fichier local : ${fichier}\n`);
} else {
  console.log(`Audit de ${adresse}`);
  console.log("Une page, une requête. Rien n'est enregistré ni publié.\n");
  try {
    const reponse = await fetch(adresse, {
      method: "GET",
      redirect: "follow",
      headers: {
        "user-agent": "Montaj-audit/1.0 (outil local, une requete)",
        accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!reponse.ok) {
      console.error(`Le site a répondu ${reponse.status}. Aucune autre requête n'est faite.`);
      if (reponse.status === 403 || reponse.status === 429) console.error("Le site refuse les visites automatiques : on ne contourne pas.");
      process.exit(1);
    }
    html = await reponse.text();
    console.log(`Réponse ${reponse.status} · ${Math.round(Buffer.byteLength(html) / 1024)} Ko de HTML\n`);
  } catch (e) {
    console.error(`Pas de réponse : ${(e as Error).message}.`);
    process.exit(1);
  }
}

const resultats = fabrique.verifier({ html, css: "", legalHtml: "", fiche: null, mode: "audit" });
const r = fabrique.resume(resultats);

const LIBELLE: Record<string, string> = { reussi: "réussi", rate: "RATÉ", non_verifie: "non vérifié" };
const largeurId = 4;
const largeurEtat = 12;

console.log("RÈGLE  ÉTAT          CE QUI A ÉTÉ VU");
console.log("─".repeat(78));
for (const x of resultats) {
  const etat = (LIBELLE[x.statut] || x.statut).padEnd(largeurEtat);
  console.log(`${x.id.padEnd(largeurId + 2)}${etat}${x.message}`);
}

console.log("─".repeat(78));
console.log(`${r.total} règles : ${r.reussi} réussi, ${r.rate} raté, ${r.non_verifie} non vérifié.`);

const rates = resultats.filter((x) => x.statut === "rate");
if (rates.length) {
  console.log("\nCe qui cloche, en clair :");
  for (const x of rates) console.log(`- ${x.id} ${x.phrase}`);
}

const aVoir = resultats.filter((x) => x.statut === "non_verifie");
if (aVoir.length) {
  console.log("\nNon vérifié ici (il faut ouvrir la page ou mesurer) :");
  for (const x of aVoir) console.log(`- ${x.id} ${x.titre}`);
}

console.log("\nRien n'a été enregistré. Aucune capture, aucune publication.");
