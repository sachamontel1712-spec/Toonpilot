/*
 * Essais du pré-remplissage DEPUIS l'app Montaj (4399), sans aucun appel réel.
 *
 * Un faux registre écoute sur 127.0.0.1 et joue l'API Recherche d'entreprises et
 * Nominatim. L'app est démarrée sur un port libre, avec MONTAJ_API et MONTAJ_OSM
 * qui pointent vers ce faux registre : aucune requête ne sort vers le vrai
 * registre, aucune donnée de client n'est écrite (on ne fait que lire).
 *
 * Utilisation : bun run niches/generateur/essais-app.ts
 */
import { join, dirname } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

let controles = 0;
let echecs = 0;
function ajouter(id: string, ok: boolean, preuve = "") {
  controles += 1;
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${id}${preuve ? " — " + preuve : ""}`);
}

/* ---------------------------------------------------------------- faux registre */
const entreprise = (o: any = {}) => ({
  siren: "123456789",
  nom_complet: "boulangerie des quatre coins",
  nom_raison_sociale: "BOULANGERIE DES QUATRE COINS",
  etat_administratif: "A",
  statut_diffusion: "O",
  opposition_diffusion_commerciale: false,
  activite_principale: "10.71D",
  section_activite_principale: "C",
  dirigeants: [{ nom: "Dupont", prenoms: "Jeanne", date_de_naissance: "1980-04" }],
  siege: {
    siret: "12345678900012",
    adresse: "12 RUE DES TANNEURS 44190 CLISSON",
    code_postal: "44190",
    commune: "44043",
    statut_diffusion_etablissement: "O",
  },
  ...o,
});

const autre = (o: any = {}) => ({
  ...entreprise(),
  siren: "987654321",
  nom_complet: "boulangerie des quatre coins de loire",
  activite_principale: "47.24Z",
  siege: { ...entreprise().siege, siret: "98765432100019", adresse: "3 PLACE DU MARCHE 44000 NANTES", code_postal: "44000" },
  ...o,
});

let cas: any = { results: [entreprise(), autre()] };
let appels = 0;
let entetesVus: any = {};
const faux = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch(req) {
    const u = new URL(req.url);
    if (u.pathname.startsWith("/search")) {
      appels += 1;
      entetesVus = Object.fromEntries(req.headers);
      return new Response(JSON.stringify(cas), { headers: { "content-type": "application/json" } });
    }
    if (u.pathname.startsWith("/nominatim")) {
      return new Response(JSON.stringify([]), { headers: { "content-type": "application/json" } });
    }
    return new Response("non", { status: 404 });
  },
});

/* ---------------------------------------------------------------- l'app 4399 */
const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..", "..");
const portLibre = () => 14000 + Math.floor(Math.random() * 2000);
const PORT = portLibre();
const DOSSIER_FICHES = mkdtempSync(join(tmpdir(), "montaj-fiches-"));
const base = `http://127.0.0.1:${PORT}`;

const enfant = Bun.spawn([process.execPath, "run", "server/index.ts"], {
  cwd: RACINE,
  env: {
    ...process.env,
    PORT: String(PORT),
    AUTOTOONS_PORT: "",
    MONTAJ_API: `http://127.0.0.1:${faux.port}`,
    MONTAJ_OSM: `http://127.0.0.1:${faux.port}/nominatim`,
    MONTAJ_CLIENTS_DIR: DOSSIER_FICHES,
  },
  stdin: "ignore",
  stdout: "ignore",
  stderr: "ignore",
});

async function attendreApp() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) return true;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const finir = (code: number) => {
  try {
    enfant.kill();
  } catch (e) {}
  try {
    faux.stop(true);
  } catch (e) {}
  try {
    rmSync(DOSSIER_FICHES, { recursive: true, force: true });
  } catch (e) {}
  process.exit(code);
};

const enLigne = await attendreApp();
ajouter("l'app 4399 démarre et répond sur /api/health", enLigne, base);
if (!enLigne) {
  console.log(`\n${controles} essais, ${echecs} en échec.`);
  finir(1);
}

/* ------------------------------------------------------------------ la page */
const page = await fetch(base + "/niches/pre-remplissage");
const html = await page.text();
ajouter("la page de pré-remplissage est servie par l'app", page.status === 200, String(page.status));
ajouter("la page porte le champ nom et la commune", html.indexOf('id="pubNom"') > 0 && html.indexOf('id="pubVille"') > 0);
ajouter("la page charge recherche.js depuis l'app", html.indexOf('src="recherche.js"') > 0);
const page2 = await fetch(base + "/niches/pre-remplissage/?nom=Leroy");
ajouter("la page accepte le nom de la fiche ouverte", page2.status === 200);

const sansBarre = await fetch(base + "/niches/pre-remplissage", { redirect: "manual" });
ajouter(
  "sans barre oblique finale : redirection, sinon les scripts ne chargent pas",
  sansBarre.status === 302 && String(sansBarre.headers.get("location") || "").indexOf("/niches/pre-remplissage/") === 0,
  String(sansBarre.status) + " " + String(sansBarre.headers.get("location") || ""),
);

const script = await fetch(base + "/niches/pre-remplissage/recherche.js");
ajouter("le script de recherche est servi", script.status === 200 && (script.headers.get("content-type") || "").indexOf("javascript") >= 0);

const horsDossier = await fetch(base + "/niches/pre-remplissage/..%2F..%2Fserver%2Findex.ts");
const corpsHors = await horsDossier.text();
ajouter(
  "aucun fichier hors du générateur n'est servi",
  corpsHors.indexOf("async function api") < 0 && corpsHors.indexOf("reponseRecherche") < 0,
  String(horsDossier.status),
);
const inconnu = await fetch(base + "/niches/pre-remplissage/inconnu.js");
ajouter(
  "un fichier non listé ne sort pas du générateur",
  String(inconnu.headers.get("content-type") || "").indexOf("javascript") < 0,
  String(inconnu.headers.get("content-type")),
);

/* ------------------------------------------------------------ /api/recherche */
appels = 0;
const rech = await fetch(base + "/api/recherche?nom=" + encodeURIComponent("Boulangerie des Quatre Coins"));
const rechJson: any = await rech.json();
ajouter("/api/recherche sur 4399 répond 200", rech.status === 200, String(rech.status));
ajouter("/api/recherche sur 4399 renvoie des candidats", Array.isArray(rechJson.candidats) && rechJson.candidats.length === 2, String((rechJson.candidats || []).length));
ajouter("le premier candidat porte son SIREN et sa commune", (rechJson.candidats[0] || {}).siren === "123456789" && rechJson.candidats[0].commune === "CLISSON");
ajouter("le candidat porte son activité en toutes lettres", (rechJson.candidats[0] || {}).activite === "Boulangerie et boulangerie-pâtisserie");
ajouter("un seul appel au registre pour un clic", appels === 1, String(appels));
ajouter("la requête part avec User-Agent Montaj/1.0", String(entetesVus["user-agent"] || "").indexOf("Montaj/1.0") === 0, String(entetesVus["user-agent"]));
const vide = await fetch(base + "/api/recherche?nom=");
const videJson: any = await vide.json();
ajouter("nom vide : refus, aucune requête réseau", videJson.etat === "refus" && appels === 1, videJson.message);

/* ---------------------------------------------------------------- /api/fiche */
const c = rechJson.candidats[0];
const q = ["siren", "nom", "adresse", "codePostal", "commune", "siret", "code", "activite"]
  .map((k) => k + "=" + encodeURIComponent(c[k] || ""))
  .concat(["activiteTraduite=" + (c.activiteTraduite ? "1" : "0")])
  .join("&");
const fiche = await fetch(base + "/api/fiche?" + q);
const ficheJson: any = await fiche.json();
const ids = (ficheJson.propositions || []).map((p: any) => p.id).sort().join(",");
ajouter("/api/fiche sur 4399 répond 200", fiche.status === 200, String(fiche.status));
ajouter("/api/fiche donne les sept champs publics", ids === "adresse,codePostal,m_rcs,m_siege,m_siret,nom,ville", ids);
ajouter("chaque valeur porte sa source et sa date", (ficheJson.propositions || []).every((p: any) => p.source && p.source.nom && /^\d{4}-\d{2}-\d{2}$/.test(p.source.date)));
ajouter("aucun dirigeant dans la réponse", JSON.stringify(ficheJson).indexOf("Dupont") < 0);
ajouter("le registre n'est pas rappelé pour la fiche", appels === 1, String(appels));

/* ------------------------------------------------- la fiche de l'app garde tout */
const modele = await fetch(base + "/api/clients/modele");
const modeleJson: any = await modele.json();
const questions = (modeleJson.modele?.groupes || []).flatMap((g: any) => g.questions || []);
const parId = new Map(questions.map((q: any) => [q.id, q]));
const sept = ["nom", "adresse", "codePostal", "ville", "m_siret", "m_rcs", "m_siege"];
ajouter("la fiche de l'app garde les sept champs publics", sept.every((id) => parId.has(id)), sept.filter((id) => !parId.has(id)).join(","));
ajouter("la fiche de l'app garde la question d'activité", parId.has("activite"));
ajouter("l'activité est une question hors site", parId.get("activite")?.horsSite === true);
ajouter("l'activité est sa propre question, pas l'accroche", parId.get("activite")?.id !== parId.get("accroche")?.id && parId.has("accroche"));

/* ------------------------------------------------- les réglages du site */
const cat = await (await fetch(base + "/api/clients/reglages")).json();
const catR = cat.reglages || {};
ajouter("la liste des réglages vient du module partagé", (catR.templates || []).length === 3 && (catR.palettes || []).length === 9, (catR.templates || []).length + " formes, " + (catR.palettes || []).length + " palettes");
ajouter("chaque palette dit son métier et ses couleurs", (catR.palettes || []).every((p: any) => p.id && p.nom && p.couleur && p.metierNom));
ajouter("les réglages sans effet sont dits inactifs", (catR.inactifs || []).some((x: string) => x.indexOf("pas encore actif") >= 0), String((catR.inactifs || []).length));

const cree = await fetch(base + "/api/clients", {
  method: "POST",
  headers: { "content-type": "application/json", origin: base, host: new URL(base).host },
  body: JSON.stringify({ nom: "Boulangerie de l'Essai", commune: "Clisson", metier: "boulanger" }),
});
const creeJson: any = await cree.json();
const id: string = creeJson.client?.id || "";
ajouter("une fiche d'essai se crée dans un dossier temporaire", cree.status === 200 && /^[a-z0-9_-]{4,40}$/.test(id), id);
ajouter("les réglages par défaut arrivent avec la fiche", creeJson.ecran?.reglages?.template === "bouche" && creeJson.ecran?.reglages?.palette === "");

const avant = await (await fetch(base + "/sites/" + id)).text();
ajouter("le site de départ suit la fiche", avant.indexOf("t-bouche") > 0);

const pose = await fetch(base + "/api/clients/" + id + "/reglages", {
  method: "POST",
  headers: { "content-type": "application/json", origin: base, host: new URL(base).host },
  body: JSON.stringify({ template: "rdv", palette: "boulanger-fournil" }),
});
const poseJson: any = await pose.json();
ajouter("un réglage posé depuis l'app est accepté", pose.status === 200, String(pose.status));
ajouter("la palette choisie remplit les couleurs", poseJson.ecran?.reglages?.palette === "boulanger-fournil" && poseJson.ecran?.reglages?.couleur === "#6f4a2d", JSON.stringify(poseJson.ecran?.reglages?.couleur));

const apres = await (await fetch(base + "/sites/" + id)).text();
ajouter("le réglage change la page générée", apres !== avant && apres.indexOf("t-rdv") > 0, apres === avant ? "page identique" : "page réécrite");
ajouter("la couleur de la palette arrive dans la page", apres.indexOf("#6f4a2d") >= 0 || apres.indexOf("111,74,45") >= 0);
ajouter("l'ancienne forme a disparu de la page", apres.indexOf("t-bouche") < 0);

const relue = await (await fetch(base + "/api/clients/" + id)).json();
ajouter("le réglage revient quand on rouvre la fiche", relue.ecran?.reglages?.template === "rdv" && relue.ecran?.reglages?.palette === "boulanger-fournil", JSON.stringify(relue.ecran?.reglages || {}));

// une couleur tapée à la main, sans palette : la page change encore
const main = await fetch(base + "/api/clients/" + id + "/reglages", {
  method: "POST",
  headers: { "content-type": "application/json", origin: base, host: new URL(base).host },
  body: JSON.stringify({ template: "artisan", couleur: "#2f4257" }),
});
const mainJson: any = await main.json();
ajouter("une couleur tapée à la main est gardée", mainJson.ecran?.reglages?.couleur === "#2f4257" && mainJson.ecran?.reglages?.palette === "", JSON.stringify(mainJson.ecran?.reglages));
const pageMain = await (await fetch(base + "/sites/" + id)).text();
ajouter("la couleur tapée change la page", pageMain.indexOf("t-artisan") > 0 && (pageMain.indexOf("#2f4257") >= 0 || pageMain.indexOf("47,66,87") >= 0));

// une valeur fausse ne casse rien : elle retombe sur le défaut
const fauxReg = await fetch(base + "/api/clients/" + id + "/reglages", {
  method: "POST",
  headers: { "content-type": "application/json", origin: base, host: new URL(base).host },
  body: JSON.stringify({ template: "inconnu", couleur: "rouge", palette: "palette-inexistante" }),
});
const fauxJson: any = await fauxReg.json();
ajouter("une forme inconnue retombe sur la première", fauxJson.ecran?.reglages?.template === "bouche");
ajouter("une couleur illisible retombe sur le défaut", fauxJson.ecran?.reglages?.couleur === "#1f7a4d", String(fauxJson.ecran?.reglages?.couleur));
ajouter("une palette inconnue ne s'applique pas", fauxJson.ecran?.reglages?.palette === "");
const feuille = await fetch(base + "/feuille");
ajouter("la feuille de rendez-vous est servie par l'app", feuille.status === 200, String(feuille.status));

console.log(`\n${controles} essais de l'app, ${echecs} en échec.`);
finir(echecs ? 1 : 0);
