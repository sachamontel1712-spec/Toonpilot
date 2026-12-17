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
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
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

/* Chaque script référencé par la page est servi avec son vrai contenu :
   un fichier absent tombe sur la page de l'app en 200, donc on compare. */
const scriptsPage = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((s) => !/^(?:https?:|\/\/)/.test(s));
const oublisApp: string[] = [];
for (const s of scriptsPage) {
  const r = await fetch(base + "/niches/pre-remplissage/" + s);
  const texte = await r.text();
  const attendu = await Bun.file(join(RACINE, "niches", "generateur", s)).text();
  const type = r.headers.get("content-type") || "sans type";
  if (r.status !== 200 || type.indexOf("javascript") < 0 || texte !== attendu) oublisApp.push(s + " (" + r.status + ", " + type + ")");
}
ajouter(
  "chaque script référencé par la page est servi par l'app",
  scriptsPage.length >= 10 && oublisApp.length === 0,
  oublisApp.join(", ") || scriptsPage.length + " scripts",
);

/* Le serveur de dev du générateur sert le même dossier, sans liste à part. */
const PORT_GEN = PORT + 1;
const serveurGen = Bun.spawn([process.execPath, "run", "niches/generateur/serveur.ts"], {
  cwd: RACINE,
  env: { ...process.env, PORT: String(PORT_GEN) },
  stdin: "ignore",
  stdout: "ignore",
  stderr: "ignore",
});
let genEnLigne = false;
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT_GEN}/`);
    if (r.ok) {
      genEnLigne = true;
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 150));
}
const oublisGen: string[] = [];
if (genEnLigne) {
  for (const s of scriptsPage) {
    const r = await fetch(`http://127.0.0.1:${PORT_GEN}/` + s);
    const type = r.headers.get("content-type") || "sans type";
    if (r.status !== 200 || type.indexOf("javascript") < 0) oublisGen.push(s + " (" + r.status + ", " + type + ")");
  }
}
ajouter(
  "chaque script référencé par la page est servi par le générateur",
  genEnLigne && oublisGen.length === 0,
  !genEnLigne ? "serveur du générateur absent" : oublisGen.join(", ") || scriptsPage.length + " scripts",
);

/* La page de contrôle locale : servie par l'app et par le générateur,
   avec ses scripts ../generateur/... du même dossier. */
const refsControle = (h: string) =>
  [...h.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((s) => !/^(?:https?:|\/\/)/.test(s));
const controleApp = await fetch(base + "/niches/controle/");
const controleHtml = await controleApp.text();
ajouter(
  "la page de contrôle est servie par l'app",
  controleApp.status === 200 && controleHtml.indexOf("Contrôle des 20 règles") > 0,
  String(controleApp.status),
);
const controleSansBarre = await fetch(base + "/niches/controle", { redirect: "manual" });
ajouter(
  "page de contrôle sans barre oblique finale : redirection",
  controleSansBarre.status === 302 && String(controleSansBarre.headers.get("location") || "").indexOf("/niches/controle/") === 0,
  String(controleSansBarre.status) + " " + String(controleSansBarre.headers.get("location") || ""),
);
const oublisControleApp: string[] = [];
for (const s of refsControle(controleHtml)) {
  const url = new URL(s, base + "/niches/controle/");
  const r = await fetch(base + url.pathname);
  const texte = await r.text();
  const attendu = await Bun.file(join(RACINE, "niches", "generateur", s.replace(/^\.\.\/generateur\//, ""))).text();
  const type = r.headers.get("content-type") || "sans type";
  if (r.status !== 200 || type.indexOf("javascript") < 0 || texte !== attendu) oublisControleApp.push(s + " (" + r.status + ", " + type + ")");
}
ajouter(
  "les scripts de la page de contrôle sont servis par l'app",
  refsControle(controleHtml).length === 4 && oublisControleApp.length === 0,
  oublisControleApp.join(", ") || refsControle(controleHtml).length + " scripts",
);

let controleGenOk = false;
let scriptsControleGenOk = false;
if (genEnLigne) {
  const r = await fetch(`http://127.0.0.1:${PORT_GEN}/controle/`);
  const h = await r.text();
  controleGenOk = r.status === 200 && h.indexOf("Contrôle des 20 règles") > 0;
  const refs = refsControle(h);
  const oublis: string[] = [];
  for (const s of refs) {
    const url = new URL(s, `http://127.0.0.1:${PORT_GEN}/controle/`);
    const rr = await fetch(url.href);
    const type = rr.headers.get("content-type") || "sans type";
    if (rr.status !== 200 || type.indexOf("javascript") < 0) oublis.push(s + " (" + rr.status + ", " + type + ")");
  }
  scriptsControleGenOk = refs.length === 4 && oublis.length === 0;
}
ajouter(
  "la page de contrôle et ses scripts sont servis par le générateur",
  genEnLigne && controleGenOk && scriptsControleGenOk,
  !genEnLigne ? "serveur du générateur absent" : controleGenOk ? (scriptsControleGenOk ? "page et 4 scripts" : "scripts absents") : "page absente",
);
try {
  serveurGen.kill();
} catch {}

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
/* L'activité se demande et se publie dans la description : ce n'est pas une
   note interne. Elle ne doit pas pour autant s'afficher dans le corps. */
ajouter("l'activité n'est pas une note interne", parId.get("activite")?.horsSite !== true, "elle sert la description");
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
ajouter("la palette choisie remplit les couleurs", poseJson.ecran?.reglages?.palette === "boulanger-fournil" && poseJson.ecran?.reglages?.couleur === "#8e4829", JSON.stringify(poseJson.ecran?.reglages?.couleur));

const apres = await (await fetch(base + "/sites/" + id)).text();
ajouter("le réglage change la page générée", apres !== avant && apres.indexOf("t-rdv") > 0, apres === avant ? "page identique" : "page réécrite");
ajouter("la couleur de la palette arrive dans la page", apres.indexOf("#8e4829") >= 0 || apres.indexOf("111,74,45") >= 0);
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
/* ------------------------------------- palettes : des teintes bien separees */
const P = require("./palette.js");
const PAL = require("./palettes.js");
const neufPalettes = PAL.lister();
ajouter("neuf palettes proposées", neufPalettes.length === 9, String(neufPalettes.length));
const ecart = (a: any, b: any) => P.ecartTeinte(P.versHsl(a.couleur).h, P.versHsl(b.couleur).h);
let mini = 360,
  paire = "";
for (let i = 0; i < neufPalettes.length; i++) {
  for (let j = i + 1; j < neufPalettes.length; j++) {
    const d = ecart(neufPalettes[i], neufPalettes[j]);
    if (d < mini) {
      mini = d;
      paire = neufPalettes[i].nom + "/" + neufPalettes[j].nom;
    }
  }
}
ajouter("deux palettes quelconques à 25° au moins", mini >= 25, paire + " " + Math.round(mini) + "°");
let miniMetier = 360,
  paireMetier = "";
for (const m of ["boulanger", "coiffeur", "artisan"]) {
  const l = neufPalettes.filter((p: any) => p.metier === m);
  for (let i = 0; i < l.length; i++)
    for (let j = i + 1; j < l.length; j++) {
      const d = ecart(l[i], l[j]);
      if (d < miniMetier) { miniMetier = d; paireMetier = l[i].nom + "/" + l[j].nom; }
    }
}
ajouter("deux palettes d'un même métier à 40° au moins", miniMetier >= 40, paireMetier + " " + Math.round(miniMetier) + "°");

const problemes: string[] = [];
for (const p of neufPalettes) {
  for (const x of PAL.verifier(p)) problemes.push(p.nom + ": " + x);
}
ajouter("les neuf palettes passent les règles du lot", problemes.length === 0, problemes.slice(0, 3).join(" ; "));

const sombres: string[] = [];
for (const p of neufPalettes) {
  const s = P.sombre(p);
  if (!s) { sombres.push(p.nom + ": pas de mode sombre"); continue; }
  const r = s.ratios || {};
  if (!(r.texteFond >= 4.8) || !(r.dominante >= 4.8) || !(r.accent >= 4.8) || !(r.accentFond >= 4.8))
    sombres.push(p.nom + " (" + r.texteFond + "/" + r.dominante + "/" + r.accent + "/" + r.accentFond + ")");
}
ajouter("le mode sombre tient 4,5:1 sur les neuf", sombres.length === 0, sombres.slice(0, 3).join(" ; "));

/* Menu et blocs : le texte tient 4,5:1 sur la page, la surface, le voile et le doux. */
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const melange = (a: string, t: number, b: string) => {
  const A = rgb(a), B = rgb(b);
  return (
    "#" +
    A.map((v, i) => Math.round((v * t + B[i] * (1 - t)) * 255).toString(16).padStart(2, "0")).join("")
  );
};
const faibles: string[] = [];
for (const p of neufPalettes) {
  for (const [mode, q] of [["clair", p], ["sombre", P.sombre(p)]]) {
    const base = (q as any).fond, texte = (q as any).texte, dom = (q as any).dominante;
    const blocs = [base, melange(dom, 0.04, base), melange(dom, 0.06, base), melange(dom, 0.09, base)];
    for (const b of blocs) {
      const r = ratio(texte, b);
      if (r < 4.5) faibles.push(p.nom + " " + mode + " " + b + " " + r.toFixed(2));
    }
    const doux = melange(texte, 0.68, base);
    if (ratio(doux, base) < 4.5) faibles.push(p.nom + " " + mode + " doux " + ratio(doux, base).toFixed(2));
    const sur = (q as any).surDominante;
    if (ratio(sur, dom) < 4.5) faibles.push(p.nom + " " + mode + " menu " + ratio(sur, dom).toFixed(2));
  }
}
ajouter("menu, page et blocs à 4,5:1 dans les deux modes", faibles.length === 0, faibles.slice(0, 3).join(" ; "));
const siteSombre = await (await fetch(base + "/sites/" + id)).text();
const cssDuSite = async (page: string) => {
  const nom = (page.match(/style-[a-f0-9]{10}\.css/) || [""])[0];
  return nom ? (await fetch(base + "/sites/" + id + "/" + nom)).text() : "";
};
const feuilleSite = await cssDuSite(siteSombre);
ajouter("le CSS porte les deux modes", feuilleSite.indexOf('data-mode="sombre"]{') > 0);
ajouter("le bouton de mode est dans la barre", siteSombre.indexOf("data-mode-bouton") > 0);
ajouter("le mode suit le système à défaut de choix", siteSombre.indexOf("prefers-color-scheme") > 0);
ajouter("le choix du visiteur est gardé sous une seule clé", siteSombre.indexOf("montaj-mode") > 0);
const feuille = await fetch(base + "/feuille");
ajouter("la feuille de rendez-vous est servie par l'app", feuille.status === 200, String(feuille.status));

/* --------------------------- la carte « Réglages du site » */
const carteSrc = await Bun.file("web/js/views/clients.js").text();
const panneauSrc = await Bun.file("niches/generateur/index.html").text();
const attendus = [
  ["forme du site", "reg-template", "template"],
  ["palettes proposées", "reg-palette", "palette"],
  ["couleur de marque 1", "reg-couleur", "couleur"],
  ["couleur de marque 2", "reg-couleur2On", "couleur2On"],
  ["seconde couleur", "reg-couleur2", "couleur2"],
  ["aperçu automatique / clair / sombre", "reg-apercu", "dDesktop"],
  ["vérifier les 20 règles", "reg-verif", "verif"],
  ["ouvrir l’aperçu", "reg-ouvrir", "open"],
];
const absents = attendus
  .filter(([, dansCarte, dansPanneau]) => carteSrc.indexOf('id="' + dansCarte + '"') < 0 || panneauSrc.indexOf('id="' + dansPanneau + '"') < 0)
  .map(([nom]) => nom);
ajouter("chaque réglage du panneau existe dans la carte", absents.length === 0, absents.join(", "));
/* Idées des vidéos appliquées au panneau du générateur. */
ajouter(
  "l'aperçu porte le nom du commerce dans son titre",
  panneauSrc.includes("Aperçu — Le site de ") &&
    panneauSrc.includes('$("url").textContent') &&
    panneauSrc.includes('$("vf").title'),
  "barre d'aperçu, cadre et onglet",
);
ajouter(
  "les boutons répondent au toucher et pulsent au succès",
  /\.btn:active[^{]*\{[^}]*transform:scale/.test(panneauSrc) &&
    /@keyframes succes/.test(panneauSrc) &&
    /\.btn\.succes\{animation:succes/.test(panneauSrc) &&
    panneauSrc.includes("prefers-reduced-motion:reduce") &&
    panneauSrc.includes(".btn.succes{animation:none}") &&
    panneauSrc.includes('pulsation($("verif"))') &&
    (panneauSrc.match(/pulsation\(\$\("dl"\)\)/g) || []).length === 2,
  ":active à 60 ms, pulsation 340 ms sur vérifier et télécharger, coupée en mouvement réduit",
);
ajouter(
  "le titre de l'aperçu tient sur deux lignes à 375 px",
  panneauSrc.includes(".preview-bar .url{flex:1 1 100%;white-space:normal"),
  "en-tête de l'aperçu replié sur téléphone",
);
ajouter(
  "le panneau utilise 100dvh, jamais 100vh",
  panneauSrc.includes("100dvh") && !panneauSrc.includes("100vh"),
  panneauSrc.includes("height:100%;height:100dvh") ? "repli 100 % puis 100dvh" : "100dvh absent",
);
ajouter(
  "rayon des cartes concentrique dans le panneau",
  /\.propal-c\{[^}]*border-radius:var\(--radius\)[^}]*padding:8px/.test(panneauSrc) &&
    /\.propal-b span\{[^}]*border-radius:4px/.test(panneauSrc),
  "12 px = 8 px de marge + 4 px de pastille",
);
ajouter("les réglages pas encore actifs sont marqués", carteSrc.indexOf("Pas encore actif") > 0);
const manqueSombre = ["reg-fondSombre", "reg-texteSombre"].filter((x) => carteSrc.indexOf('id="' + x + '"') < 0);
ajouter("les deux couleurs du mode sombre sont réglables", manqueSombre.length === 0, manqueSombre.join(", "));
const ordreCartes = ["data-resume=\"1\"", "data-reglages=\"1\"", "data-public=\"1\"", "data-questions=\"1\""].map((x) => carteSrc.indexOf(x));
ajouter(
  "l'ordre des cartes : résumé, réglages, informations publiques, questions",
  ordreCartes.every((v, i) => v > 0 && (i === 0 || v > ordreCartes[i - 1])),
  ordreCartes.join(", "),
);

/* Une fiche neuve n'a aucun réglage enregistré : la carte part du métier. */
const rep = await fetch(base + "/api/clients", {
  method: "POST",
  headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ nom: "Fiche sans réglages", commune: "Nantes", metier: "coiffeur" }),
});
const neuve = (await rep.json()) as any;
const idNeuve = neuve?.client?.id;
const ecranNeuve = neuve?.ecran;
ajouter("une fiche sans réglages reçoit ceux du métier", !!(idNeuve && ecranNeuve?.reglages?.template), JSON.stringify(ecranNeuve?.reglages || null).slice(0, 80));
/* Une fiche neuve n'a ni activité, ni produits, ni horaires : l'app doit le dire. */
const alertesTexte = Array.isArray(ecranNeuve?.alertes) ? ecranNeuve.alertes : [];
ajouter(
  "une fiche pauvre avertit sur sa description",
  alertesTexte.some((x: string) => x.includes("activité")) &&
    alertesTexte.some((x: string) => x.includes("produits")),
  alertesTexte.join(" / ") || "aucune alerte",
);
ajouter(
  "l'alerte s'affiche dans la carte des questions",
  (await Bun.file("web/js/views/clients.js").text()).includes("alertes-texte"),
);
/* La spécialité se demande : une fiche neuve doit la réclamer. */
ajouter(
  "la spécialité fait partie des questions à poser",
  (ecranNeuve?.manquent || []).some((m: any) => m.id === "specialite"),
  (ecranNeuve?.manquent || []).map((m: any) => m.id).filter((x: string) => x === "specialite").join(",") || "absente",
);
const reglesRep = await fetch(base + "/api/clients/" + idNeuve + "/regles");
const reglesRes = (await reglesRep.json()) as any;
ajouter("les 20 règles se vérifient depuis l'app", reglesRep.status === 200 && reglesRes.total === 20, String(reglesRep.status) + " " + JSON.stringify(reglesRes).slice(0, 80));
/* Le nombre écrit sur le bouton doit être celui que l'API renvoie. */
const nbCarte = (carteSrc.match(/Vérifier les (\d+) règles/) || ["", ""])[1];
ajouter(
  "la carte annonce le nombre de règles qu'elle vérifie",
  Number(nbCarte) === reglesRes.total && Array.isArray(reglesRes.regles) && reglesRes.regles.length === reglesRes.total,
  nbCarte + " annoncée(s), " + reglesRes.total + " vérifiée(s), " + (reglesRes.regles || []).length + " ligne(s)",
);

/* Le rendu réel : un navigateur sans cache ouvre la fiche neuve. */
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
if (await Bun.file(chrome).exists()) {
  const portCdp = 9433;
  const profil = join(tmpdir(), "montaj-carte-" + Date.now());
  const proc = Bun.spawn([
    chrome,
    "--headless=new",
    "--disable-gpu",
    "--remote-debugging-port=" + portCdp,
    "--user-data-dir=" + profil,
    "--window-size=1400,1000",
    base + "/#/clients?fiche=" + idNeuve,
  ]);
  const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let page: any = null;
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + portCdp + "/json")).json();
      page = liste.find((c: any) => c.type === "page" && String(c.url).indexOf(String(PORT)) >= 0);
    } catch {}
    await dormir(250);
  }
  let rendu = "navigateur absent";
  if (page) {
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    await dormir(3000);
    const rep2: any = await new Promise((res) => {
      ws.addEventListener("message", (e: any) => {
        const m = JSON.parse(e.data);
        if (m.id === 1) res(m);
      });
      ws.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            expression:
              'JSON.stringify({carte:!!document.querySelector("[data-reglages]"),titre:(document.querySelector("[data-reglages] .card-title")||{}).textContent||"",verif:!!document.querySelector("#reg-verif"),ouvrir:!!document.querySelector("#reg-ouvrir"),apercu:!!document.querySelector("#reg-apercu")})',
            returnByValue: true,
          },
        }),
      );
    });
    rendu = rep2?.result?.result?.value || "";
    ws.close();
  }
  proc.kill();
  await dormir(300);
  try { rmSync(profil, { recursive: true, force: true }); } catch {}
  ajouter("la fiche sans réglages montre la carte dans le navigateur", rendu.indexOf('"carte":true') > 0, rendu);
}
/* --------------------------- palettes proposées dans la carte */
const catalogueNeuf = (await (await fetch(base + "/api/clients/reglages")).json()) as any;
ajouter("la liste des palettes compte neuf palettes", catalogueNeuf.reglages?.palettes?.length === 9, String(catalogueNeuf.reglages?.palettes?.length));
const nomsPalettes = (catalogueNeuf.reglages?.palettes || []).map((p: any) => p.nom).sort().join(", ");
ajouter("les neuf noms sont ceux attendus", nomsPalettes === "Ambre, Ardoise, Fournil, Fuchsia, Lagune, Olive, Prune, Seigle, Verger", nomsPalettes);
ajouter("la carte garde l'option « Aucune »", carteSrc.indexOf("Aucune : je choisis les couleurs") > 0);
ajouter("la carte groupe les palettes par métier", carteSrc.indexOf("Ton métier") > 0 && carteSrc.indexOf("optgroup") > 0);
const c2 = catalogueNeuf.reglages?.palettes?.[0];
ajouter("chaque palette donne un nom et une couleur", !!(c2 && c2.nom && c2.couleur), JSON.stringify(c2 || null).slice(0, 60));

/* --------------------------- le sombre n'a aucun fond clair */
const sombreBytes = await (await fetch(base + "/sites/" + id)).text();
const feuilleSombre = await cssDuSite(sombreBytes);
ajouter("la feuille porte le bloc sombre", feuilleSombre.indexOf('data-mode="sombre"]{') > 0);
const pagesSource = await Bun.file("niches/generateur/moteur.js").text();
const feuillesSombres = pagesSource.split("css(f.palette, f.paletteSombre)").length - 1;
ajouter("les pages légales, CGV et 404 ont aussi le mode sombre", feuillesSombres >= 4, String(feuillesSombres) + " feuilles");

if (await Bun.file(chrome).exists()) {
  /* Une page réelle, ouverte dans le navigateur, en mode sombre : aucun fond clair. */
  const fichier = join(tmpdir(), "montaj-sombre-" + Date.now() + ".html");
  await Bun.write(fichier, sombreBytes);
  const port2 = 9451;
  const profil2 = join(tmpdir(), "montaj-sombre-profil-" + Date.now());
  const proc2 = Bun.spawn([chrome, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + port2, "--user-data-dir=" + profil2, "--window-size=1400,1000", "file:///" + fichier.replace(/\\\\/g, "/")]);
  const dormir2 = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let page2: any = null;
  for (let i = 0; i < 60 && !page2; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + port2 + "/json")).json();
      page2 = liste.find((c: any) => c.type === "page" && String(c.url).indexOf("montaj-sombre") >= 0);
    } catch {}
    await dormir2(250);
  }
  let clairs = "navigateur absent";
  if (page2) {
    const ws2 = new WebSocket(page2.webSocketDebuggerUrl);
    await new Promise((r) => (ws2.onopen = r));
    await dormir2(2000);
    const rep3: any = await new Promise((res) => {
      ws2.addEventListener("message", (e: any) => {
        const m = JSON.parse(e.data);
        if (m.id === 1) res(m);
      });
      ws2.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            expression:
              `(function(){document.documentElement.setAttribute("data-mode","sombre");var lin=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};var lum=function(c){var m=c.match(/[0-9.]+/g);if(!m)return 0;return 0.2126*lin(+m[0])+0.7152*lin(+m[1])+0.0722*lin(+m[2])};var l=[];[].forEach.call(document.querySelectorAll("*"),function(e){var s=getComputedStyle(e);if(s.backgroundColor.indexOf("rgba(0, 0, 0, 0)")===0)return;var bb=e.getBoundingClientRect();if(bb.height<24)return;if(lum(s.backgroundColor)>0.5)l.push(e.tagName.toLowerCase()+"."+(e.className||"")+" "+s.backgroundColor)});return JSON.stringify(l)})()`,
            returnByValue: true,
          },
        }),
      );
    });
    clairs = rep3?.result?.result?.value || "";
    ws2.close();
  }
  proc2.kill();
  await dormir2(300);
  await dormir2(600);
  try { rmSync(profil2, { recursive: true, force: true }); } catch {}
  try { rmSync(fichier, { force: true }); } catch {}
  ajouter("aucun fond clair dans la page sombre", clairs === "[]", clairs.slice(0, 240));
}
/* --------------------------- le fichier unique */
const VITRINE = require("./moteur.js");
const FICHE = require("./fiche.js");
const exempleB = require("../fiches/exemple-boulanger.json");
const seul = VITRINE.construireSite(FICHE.depuisFiche(exempleB), { inlineCss: true });
const seulHtml: string = seul.html;
ajouter("le fichier unique porte le script du mode", seulHtml.indexOf("montaj-mode") > 0 && seulHtml.indexOf("prefers-color-scheme") > 0);
ajouter("le fichier unique porte les deux jeux de variables", (seulHtml.match(/--fond:/g) || []).length >= 2 && seulHtml.indexOf('data-mode="sombre"]{') > 0);
const sections = seulHtml.match(/class="page-legale/g) || [];
ajouter("les pages légales sont dans le fichier", sections.length >= 2, sections.length + " section(s)");
ajouter("aucun lien vers une page légale à côté", !/href="(mentions-legales|confidentialite|cgv)\.html"/.test(seulHtml));
const sources = [...seulHtml.matchAll(/src="([^"]*)"/g)].map((m) => m[1]);
const dehors = sources.filter((u) => u.indexOf("http") === 0 || u.slice(0, 2) === "//");
const cssExterne = seulHtml.indexOf("url(http") >= 0 || seulHtml.indexOf("@import") >= 0;
ajouter("aucune ressource extérieure dans le fichier", dehors.length === 0 && !cssExterne, dehors.slice(0, 3).join(", "));
ajouter("le fichier n'appelle pas le serveur", !/\/api\/|\/sites\//.test(seulHtml));

/* La page mentions du fichier unique, ouverte seule, en mode sombre. */
if (await Bun.file(chrome).exists()) {
  const fichierSeul = join(tmpdir(), "montaj-seul-" + Date.now() + ".html");
  await Bun.write(fichierSeul, seulHtml);
  const port3 = 9471;
  const profil3 = join(tmpdir(), "montaj-seul-profil-" + Date.now());
  const proc3 = Bun.spawn([chrome, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + port3, "--user-data-dir=" + profil3, "--window-size=1400,1000", "file:///" + fichierSeul.replace(/\\/g, "/") + "#mentions"]);
  const dort3 = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let page3: any = null;
  for (let i = 0; i < 60 && !page3; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + port3 + "/json")).json();
      page3 = liste.find((c: any) => c.type === "page" && String(c.url).indexOf("montaj-seul") >= 0);
    } catch {}
    await dort3(250);
  }
  let etat = "navigateur absent";
  if (page3) {
    const ws3 = new WebSocket(page3.webSocketDebuggerUrl);
    await new Promise((r) => (ws3.onopen = r));
    await dort3(2500);
    const rep4: any = await new Promise((res) => {
      ws3.addEventListener("message", (e: any) => {
        const m = JSON.parse(e.data);
        if (m.id === 1) res(m);
      });
      ws3.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            expression:
              `(function(){document.documentElement.setAttribute("data-mode","sombre");var lin=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};var lum=function(c){var m=c.match(/[0-9.]+/g);if(!m)return 0;return 0.2126*lin(+m[0])+0.7152*lin(+m[1])+0.0722*lin(+m[2])};var sec=document.querySelector("#mentions");var montre=!!(sec&&!sec.hidden);var cache=!!document.querySelector("body.legal");var l=[];[].forEach.call(document.querySelectorAll("*"),function(e){var s=getComputedStyle(e);if(s.backgroundColor.indexOf("rgba(0, 0, 0, 0)")===0)return;var b=e.getBoundingClientRect();if(b.height<24)return;if(lum(s.backgroundColor)>0.5)l.push(e.tagName.toLowerCase())});return JSON.stringify({montre:montre,cache:cache,clairs:l.length,titre:document.title,"bouton":!!document.querySelector("[data-mode-bouton]")})})()`,
            returnByValue: true,
          },
        }),
      );
    });
    etat = rep4?.result?.result?.value || "";
    ws3.close();
  }
  proc3.kill();
  await dort3(700);
  try { rmSync(profil3, { recursive: true, force: true }); } catch {}
  ajouter("la page mentions s'ouvre seule et suit le mode", etat.indexOf('"montre":true') > 0 && etat.indexOf('"bouton":true') > 0, etat);
  ajouter("aucun fond clair sur la page mentions en sombre", etat.indexOf('"clairs":0') > 0, etat);
  ajouter("le fichier s'ouvre sans le serveur", etat.indexOf("Frangins") > -1 || etat.indexOf('"titre"') > -1, etat.slice(0, 60));
}
/* --------------------------- les 20 règles, une par une */
const REGLES = require("./regles.js");
const reglesVide = (await (await fetch(base + "/api/clients/" + idNeuve + "/regles")).json()) as any;
ajouter("la vérification donne les 20 règles", reglesVide.regles?.length === 20, String(reglesVide.regles?.length));
const muettes = (reglesVide.regles || []).filter((r: any) => !r.titre || !r.phrase || !r.etat || !r.id);
ajouter("aucune règle muette", muettes.length === 0, muettes.map((r: any) => r.id).join(", "));
const somme = (reglesVide.reussi || 0) + (reglesVide.attente || 0) + (reglesVide.aCorriger || 0) + (reglesVide.sansObjet || 0);
ajouter("le total se lit : passées + attente + à corriger + sans objet", somme === 20, somme + " / 20");
ajouter("une fiche vide n'a rien à corriger", reglesVide.aCorriger === 0, String(reglesVide.aCorriger));
ajouter("le contenu manquant est en attente, pas en faute", reglesVide.attente > 0 && reglesVide.manqueContenu === true, reglesVide.attente + " en attente");
const exempleComplet = require("../fiches/exemple-boulanger.json");
const platComplet = { ...FICHE.depuisFiche(exempleComplet), demo: false };
const siteComplet = VITRINE.construireSite(platComplet, { inlineCss: false });
const reglesComplet = REGLES.verifier({ html: siteComplet.html, css: siteComplet.css, legalHtml: siteComplet.legalHtml, fiche: VITRINE.normaliser(platComplet), mode: "genere" });
const totComplet = REGLES.resume(reglesComplet);
ajouter("une fiche complète passe 17 règles sur 17 vérifiables", totComplet.reussi === 17 && totComplet.rate === 0, JSON.stringify(totComplet));

/* --------------------------- le bouton de mode dit ce qu'il fait */
ajouter("le bouton annonce le mode d'arrivée", seulHtml.indexOf('title="Passer en sombre"') > 0 && seulHtml.indexOf("Passer en clair") > 0);

/* Le bouton, dans le navigateur : texte, titre et aria-pressed d'accord. */
if (await Bun.file(chrome).exists()) {
  const pageB = join(tmpdir(), "montaj-bouton-" + Date.now() + ".html");
  await Bun.write(pageB, seulHtml);
  const portB = 9491;
  const profilB = join(tmpdir(), "montaj-bouton-profil-" + Date.now());
  const procB = Bun.spawn([chrome, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + portB, "--user-data-dir=" + profilB, "--window-size=1200,900", "file:///" + pageB.replace(/\\/g, "/")]);
  const dortB = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let pageB2: any = null;
  for (let i = 0; i < 60 && !pageB2; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + portB + "/json")).json();
      pageB2 = liste.find((c: any) => c.type === "page" && String(c.url).indexOf("montaj-bouton") >= 0);
    } catch {}
    await dortB(250);
  }
  let vue = "navigateur absent";
  if (pageB2) {
    const wsB = new WebSocket(pageB2.webSocketDebuggerUrl);
    await new Promise((r) => (wsB.onopen = r));
    await dortB(2200);
    const repB: any = await new Promise((res) => {
      wsB.addEventListener("message", (e: any) => {
        const m = JSON.parse(e.data);
        if (m.id === 1) res(m);
      });
      wsB.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            expression:
              `(function(){var b=document.querySelector("[data-mode-bouton]");var lire=function(){return [b.textContent,b.title,b.getAttribute("aria-pressed")].join("/")};var avant=lire();b.click();var apres=lire();b.click();var retour=lire();return JSON.stringify({avant:avant,apres:apres,retour:retour})})()`,
            returnByValue: true,
          },
        }),
      );
    });
    vue = repB?.result?.result?.value || "";
    wsB.close();
  }
  procB.kill();
  await dortB(600);
  try { rmSync(profilB, { recursive: true, force: true }); } catch {}
  try { rmSync(pageB, { force: true }); } catch {}
  const etats = (vue || "").match(/"(avant|apres|retour)":"([^"]*)"/g) || [];
  const juste =
    etats.length === 3 &&
    ((etats[0].indexOf('Sombre/Passer en sombre/false') > 0 &&
      etats[1].indexOf('Clair/Passer en clair/true') > 0 &&
      etats[2].indexOf('Sombre/Passer en sombre/false') > 0) ||
      (etats[0].indexOf('Clair/Passer en clair/true') > 0 &&
        etats[1].indexOf('Sombre/Passer en sombre/false') > 0 &&
        etats[2].indexOf('Clair/Passer en clair/true') > 0));
  ajouter("le bouton se lit et se comporte juste dans les deux modes", juste, vue);
}
/* --------------------------- chaque règle nomme un champ qui existe */
const ficheNeuve = (await (await fetch(base + "/api/clients/" + idNeuve)).json()) as any;
const idsFiche = new Set<string>();
for (const g of ficheNeuve.ecran?.groupes || []) {
  for (const q of g.questions || []) idsFiche.add(q.id);
}
const sansCible: string[] = [];
const mortes: string[] = [];
for (const r of reglesVide.regles || []) {
  if (r.etat !== "attente" && r.etat !== "aCorriger") continue;
  if (!r.cible) sansCible.push(r.id);
  else if (r.cible.genre === "champ" && !idsFiche.has(r.cible.id)) mortes.push(r.id + "→" + r.cible.id);
  else if (r.cible.genre === "reglage" && r.cible.id !== "palette" && r.cible.id !== "template") mortes.push(r.id + "→" + r.cible.id);
}
ajouter("aucun identifiant de champ mort", mortes.length === 0, mortes.join(", "));
ajouter("une règle peut nommer un champ", sansCible.length < (reglesVide.attente + reglesVide.aCorriger), sansCible.join(", "));

/* Le clic amène au champ. */
if (await Bun.file(chrome).exists()) {
  const pageC = join(tmpdir(), "montaj-cible-" + Date.now() + ".tmp");
  void pageC;
  const portC = 9531;
  const profilC = join(tmpdir(), "montaj-cible-profil-" + Date.now());
  const procC = Bun.spawn([chrome, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + portC, "--user-data-dir=" + profilC, "--window-size=1400,1000", base + "/#/clients?fiche=" + idNeuve]);
  const dortC = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let pageC2: any = null;
  for (let i = 0; i < 60 && !pageC2; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + portC + "/json")).json();
      pageC2 = liste.find((c: any) => c.type === "page" && String(c.url).indexOf(String(PORT)) >= 0);
    } catch {}
    await dortC(250);
  }
  let clic = "navigateur absent";
  if (pageC2) {
    const wsC = new WebSocket(pageC2.webSocketDebuggerUrl);
    await new Promise((r) => (wsC.onopen = r));
    await dortC(3500);
    const repC: any = await new Promise((res) => {
      wsC.addEventListener("message", (e: any) => {
        const m = JSON.parse(e.data);
        if (m.id === 9) res(m);
      });
      wsC.send(
        JSON.stringify({
          id: 9,
          method: "Runtime.evaluate",
          params: {
            expression:
              `(function(){var b=document.querySelector("#reg-verif");b.click();return new Promise(function(res){setTimeout(function(){var a=document.querySelector("#reg-regles a[data-vers]");if(!a){res(JSON.stringify({lien:false}));return;}var vers=a.getAttribute("data-vers");a.click();setTimeout(function(){var cible=document.querySelector("[data-input=\\""+vers+"\\"]")||document.querySelector("[data-etat=\\""+vers+"\\"]")||document.querySelector("#reg-"+vers);var carte=cible?cible.closest(".card"):null;res(JSON.stringify({lien:true,vers:vers,trouve:!!cible,contour:carte?carte.style.outline:""}))},400)})})})()`,
            returnByValue: true,
            awaitPromise: true,
          },
        }),
      );
    });
    clic = repC?.result?.result?.value || "";
    wsC.close();
  }
  procC.kill();
  await dortC(700);
  try { rmSync(profilC, { recursive: true, force: true }); } catch {}
  ajouter("le clic mène au champ et le met en évidence", /"lien":true/.test(clic) && /"trouve":true/.test(clic) && /"contour":"2px/.test(clic), clic);
}
/* --------------------------- le site sur un téléphone, 390 px */
if (await Bun.file(chrome).exists()) {
  const ficheTel = require("C:/Montaj/niches/fiches/exemple-boulanger.json");
  const platTel = Object.assign({}, require("C:/Montaj/niches/generateur/fiche.js").depuisFiche(ficheTel), { vente: { enLigne: "oui" } });
  const siteTel = require("C:/Montaj/niches/generateur/moteur.js").construireSite(platTel, { inlineCss: false });
  const dossierTel = join(tmpdir(), "montaj-tel-" + Date.now());
  mkdirSync(dossierTel, { recursive: true });
  await Bun.write(join(dossierTel, "style.css"), siteTel.css);
  await Bun.write(join(dossierTel, "mode.js"), siteTel.jsMode);
  await Bun.write(join(dossierTel, "etat.js"), siteTel.js);
  await Bun.write(join(dossierTel, "index.html"), siteTel.html);
  await Bun.write(join(dossierTel, "mentions-legales.html"), siteTel.legalHtml);
  if (siteTel.confidentialite) await Bun.write(join(dossierTel, "confidentialite.html"), siteTel.confidentialite);
  if (siteTel.cgv) await Bun.write(join(dossierTel, "cgv.html"), siteTel.cgv);
  await Bun.write(join(dossierTel, "404.html"), siteTel.notFound);

  const portTel = 9437;
  const profilTel = join(tmpdir(), "montaj-tel-profil-" + Date.now());
  const procTel = Bun.spawn([chrome, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + portTel, "--user-data-dir=" + profilTel, "--window-size=390,844", "file:///" + dossierTel + "/index.html"]);
  const dortTel = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let pageTel: any = null;
  for (let i = 0; i < 60 && !pageTel; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + portTel + "/json")).json();
      pageTel = liste.find((c: any) => c.type === "page");
    } catch {}
    await dortTel(250);
  }
  const pagesTel: Record<string, string> = { accueil: "index.html", mentions: "mentions-legales.html", confidentialite: "confidentialite.html", cgv: "cgv.html", "404": "404.html" };
  const mesures: Record<string, any> = {};
  if (pageTel) {
    const wsTel = new WebSocket(pageTel.webSocketDebuggerUrl);
    await new Promise((r) => (wsTel.onopen = r));
    let nTel = 0;
    const envoi = (m: string, p: any = {}) =>
      new Promise<any>((res) => {
        const n = ++nTel;
        const f = (e: any) => {
          const x = JSON.parse(e.data);
          if (x.id === n) {
            wsTel.removeEventListener("message", f);
            res(x);
          }
        };
        wsTel.addEventListener("message", f);
        wsTel.send(JSON.stringify({ id: n, method: m, params: p }));
      });
    const mesureTel = "(function(){" +
      "var vw=window.innerWidth,debord=[],petits=[],boutons=[];" +
      "[].forEach.call(document.querySelectorAll(\"body *\"),function(e){var r=e.getBoundingClientRect();" +
      "if(r.width>0&&r.right>vw+1.5)debord.push(e.tagName.toLowerCase()+\".\"+(e.className||\"\"));" +
      "if(r.width>vw+1.5)debord.push(\"large:\"+e.tagName.toLowerCase()+\".\"+(e.className||\"\"));});" +
      "[].forEach.call(document.querySelectorAll(\"main p,main li,footer p,footer li\"),function(e){" +
      "if(/sur-titre|drapeau|fiche-t|badge|modele/.test(e.className))return;" +
      "var t=(e.textContent||\"\").trim();if(t.length<10)return;" +
      "if(parseFloat(getComputedStyle(e).fontSize)<16)petits.push(getComputedStyle(e).fontSize+\" \"+t.slice(0,18));});" +
      "[].forEach.call(document.querySelectorAll(\"main a.btn,main button\"),function(e){" +
      "var r=e.getBoundingClientRect();if(r.height>0&&r.height<44)boutons.push(Math.round(r.height)+\" \"+e.textContent.trim().slice(0,14));});" +
      "var menu=document.querySelectorAll(\".menu a\"),petitMenu=[];" +
      "[].forEach.call(menu,function(a){var r=a.getBoundingClientRect();if(r.height<40)petitMenu.push(Math.round(r.height))});" +
      "var lire=function(s){return s.match(/[\\d.]+/g).map(Number).slice(0,3)};" +
      "var fb=getComputedStyle(document.documentElement).backgroundColor;" +
      "var fond=lire(/rgba\(0, 0, 0, 0\)/.test(getComputedStyle(document.body).backgroundColor)?fb:getComputedStyle(document.body).backgroundColor);" +
      "var tx=lire(getComputedStyle(document.body).color);" +
      "var lum=function(c){return c.map(function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}).reduce(function(a,v,i){return a+v*[0.2126,0.7152,0.0722][i]},0)};" +
      "var l1=lum(fond),l2=lum(tx);" +
      "var ratio=(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);" +
      "var barre=document.querySelector(\".barre\");" +
      "var mn=document.querySelector(\".marque-n\");" +
      "var mbo=document.querySelector(\"[data-mode-bouton]\");" +
      "return JSON.stringify({nom:mn?mn.textContent.trim():\"\",nomCoupe:mn?mn.scrollWidth>mn.clientWidth+1:true,nomHaut:mn?mn.getBoundingClientRect().top<innerHeight:false,bouton:!!mbo,mode:document.documentElement.getAttribute(\"data-mode\"),doc:document.documentElement.scrollWidth,vw:vw,debord:debord.slice(0,3),petits:petits.slice(0,3),boutons:boutons.slice(0,3),menu:menu.length,petitMenu:petitMenu,appel:!!document.querySelector('a[href^=\"tel:\"]'),fond:Math.round(l1*100)/100,ratio:Math.round(ratio*10)/10,barre:barre?Math.round(barre.getBoundingClientRect().height):0});" +
      "})()";
    for (const largeur of [390, 360, 320]) {
      await envoi("Emulation.setDeviceMetricsOverride", { width: largeur, height: 844, deviceScaleFactor: 1, mobile: true });
      for (const mode of ["clair", "sombre"]) {
        for (const [nom, fichier] of Object.entries(pagesTel)) {
          if (!(await Bun.file(join(dossierTel, fichier)).exists())) continue;
          await envoi("Page.navigate", { url: "file:///" + dossierTel + "/" + fichier });
          await dortTel(350);
          await envoi("Runtime.evaluate", { expression: "localStorage.setItem('montaj-mode','" + mode + "')", returnByValue: true });
          await envoi("Page.reload");
          await dortTel(600);
          const r = await envoi("Runtime.evaluate", { expression: mesureTel, returnByValue: true });
          const m = JSON.parse(r?.result?.result?.value || "{}");
          m.largeur = largeur;
          mesures[mode + " " + nom + " " + largeur] = m;
        }
      }
    }
    wsTel.close();
  }
  procTel.kill();
  await dortTel(500);
  try { rmSync(profilTel, { recursive: true, force: true }); } catch {}

  const cles = Object.keys(mesures);
  const nomComplet = String(platTel.nom || "");
  for (const largeur of [390, 360, 320]) {
    const aLargeur = cles.filter((k) => k.endsWith(" " + largeur));
    const page = (fin: string) => aLargeur.filter((k) => k.indexOf(" " + fin + " ") > 0);
    const sombres = aLargeur.filter((k) => k.indexOf("sombre ") === 0);
    ajouter("à " + largeur + " px, aucune page ne dépasse la fenêtre", aLargeur.length >= 8 && aLargeur.every((k) => mesures[k].doc <= largeur), aLargeur.map((k) => k + ":" + mesures[k].doc).join(" "));
    ajouter("à " + largeur + " px, rien ne déborde à droite", aLargeur.every((k) => mesures[k].debord.length === 0), aLargeur.filter((k) => mesures[k].debord.length).map((k) => k + " " + mesures[k].debord.join(",")).join(" | "));
    ajouter("à " + largeur + " px, le texte courant fait 16 px", aLargeur.every((k) => mesures[k].petits.length === 0), aLargeur.filter((k) => mesures[k].petits.length).map((k) => k + " " + mesures[k].petits.join(",")).join(" | "));
    ajouter("à " + largeur + " px, les boutons font 44 px de haut", aLargeur.every((k) => mesures[k].boutons.length === 0), aLargeur.filter((k) => mesures[k].boutons.length).map((k) => k + " " + mesures[k].boutons.join(",")).join(" | "));
    ajouter("à " + largeur + " px, le menu est présent et cliquable", page("accueil").every((k) => mesures[k].menu === 3 && mesures[k].petitMenu.length === 0), JSON.stringify(mesures["clair accueil " + largeur] || {}));
    ajouter("à " + largeur + " px, la barre prend moins de 120 px", page("accueil").every((k) => mesures[k].barre > 0 && mesures[k].barre < 120), page("accueil").map((k) => k + ":" + mesures[k].barre).join(" "));
    ajouter("à " + largeur + " px, le numéro du commerce tient dans la barre", page("accueil").every((k) => mesures[k].appel), page("accueil").filter((k) => !mesures[k].appel).join(","));
    ajouter("à " + largeur + " px, le nom du commerce est entier et en haut", page("accueil").every((k) => mesures[k].nom === nomComplet && !mesures[k].nomCoupe && mesures[k].nomHaut), page("accueil").map((k) => k + ":" + mesures[k].nom).join(" | "));
    ajouter("à " + largeur + " px en sombre, le fond reste sombre", sombres.length >= 4 && sombres.every((k) => mesures[k].fond < 0.25), sombres.map((k) => k + ":" + mesures[k].fond).join(" "));
    ajouter("à " + largeur + " px en sombre, le texte tient 7:1", sombres.length >= 4 && sombres.every((k) => mesures[k].ratio >= 7), sombres.map((k) => k + ":" + mesures[k].ratio).join(" "));
  }
  /* Une seule règle de mode : l'accueil a le bouton, les autres pages suivent
     le choix gardé (ou le téléphone). */
  const suivies = cles.filter((k) => !k.endsWith("accueil " + mesures[k].largeur));
  ajouter("les pages secondaires suivent le mode, sans bouton", suivies.every((k) => mesures[k].bouton === false && mesures[k].mode === (k.indexOf("sombre ") === 0 ? "sombre" : "clair")), suivies.filter((k) => mesures[k].bouton || mesures[k].mode !== (k.indexOf("sombre ") === 0 ? "sombre" : "clair")).map((k) => k + ":" + mesures[k].mode + "/" + mesures[k].bouton).join(" "));
  ajouter("l'accueil garde son bouton de mode", cles.filter((k) => k.endsWith("accueil " + mesures[k].largeur)).every((k) => mesures[k].bouton === true), "");
  try { rmSync(dossierTel, { recursive: true, force: true }); } catch {}
}

/* raisons des sans-objet, focus et résumé */
const sansObjet = (reglesRes.regles || []).filter((x: any) => x.etat === "sansObjet");
ajouter("chaque règle sans objet donne une raison", sansObjet.length > 0 && sansObjet.every((x: any) => typeof x.raison === "string" && x.raison.length > 12), sansObjet.map((x: any) => x.id + ":" + (x.raison || "")).join(" | "));
const raisons = new Set(sansObjet.map((x: any) => x.raison));
const messages = new Set(sansObjet.map((x: any) => x.message));
ajouter("les raisons diffèrent quand les règles diffèrent", raisons.size === messages.size, raisons.size + " raisons pour " + messages.size + " messages");

if (await Bun.file(chrome).exists()) {
  const portF = 9439;
  const profilF = join(tmpdir(), "montaj-fiche-" + Date.now());
  const procF = Bun.spawn([chrome, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + portF, "--user-data-dir=" + profilF, "--window-size=1400,1000", base + "/#/clients?fiche=" + idNeuve]);
  const dortF = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let pageF: any = null;
  for (let i = 0; i < 60 && !pageF; i++) {
    try {
      const liste: any = await (await fetch("http://127.0.0.1:" + portF + "/json")).json();
      pageF = liste.find((c: any) => c.type === "page" && String(c.url).indexOf(String(PORT)) >= 0);
    } catch {}
    await dortF(250);
  }
  if (pageF) {
    const wsF = new WebSocket(pageF.webSocketDebuggerUrl);
    await new Promise((r) => (wsF.onopen = r));
    let nF = 0;
    const ev = (expression: string) =>
      new Promise<any>((res) => {
        const k = ++nF;
        const f = (e: any) => {
          const x = JSON.parse(e.data);
          if (x.id === k) {
            wsF.removeEventListener("message", f);
            res(x?.result?.result?.value);
          }
        };
        wsF.addEventListener("message", f);
        wsF.send(JSON.stringify({ id: k, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true } }));
      });
    await dortF(3500);
    await ev(`document.querySelector("#reg-verif").click()`);
    await dortF(900);
    ajouter("le détail s'ouvre depuis le bouton", (await ev(`document.querySelectorAll("#reg-regles li").length`)) === 20);

    const ligneChamp = await ev(`(function(){var a=[...document.querySelectorAll("#reg-regles a[data-vers]")].find(x=>x.dataset.genre==="champ");if(!a)return "";a.click();var e=document.activeElement;return JSON.stringify({vers:a.dataset.vers,actif:e&&e.dataset?e.dataset.input:""})})()`);
    const fc = JSON.parse(ligneChamp || "{}");
    ajouter("le clic pose le curseur dans le champ demandé", !!fc.vers && fc.actif === fc.vers, ligneChamp);

    const ligneGroupe = await ev(`(function(){var a=[...document.querySelectorAll("#reg-regles a[data-vers]")].find(x=>x.dataset.genre==="groupe");if(!a)return "";a.click();var e=document.activeElement;return JSON.stringify({groupe:a.dataset.vers,actif:e&&e.dataset?e.dataset.input:"",vide:e?String(e.value||"").trim()==="":false})})()`);
    const fg = JSON.parse(ligneGroupe || "{}");
    ajouter("une ligne de groupe vise la première question vide", !!fg.groupe && !!fg.actif && fg.vide, ligneGroupe);

    await ev(`window.__pasRecharge = 1`);
    const avantResume = await ev(`document.querySelector("#reg-etat").textContent`);
    await ev(`(function(){var c=document.querySelector('[data-input="telephone"]');c.scrollIntoView({block:"center"});c.focus();c.value="02 40 00 00 00";c.dispatchEvent(new Event("input",{bubbles:true}));window.__y=Math.round(window.scrollY);return 1})()`);
    await dortF(2200);
    const apresResume = await ev(`document.querySelector("#reg-etat").textContent`);
    const memes = await ev(`JSON.stringify({page:window.__pasRecharge===1,avant:window.__y,apres:Math.round(window.scrollY),liste:document.querySelectorAll("#reg-regles li").length})`);
    const mm = JSON.parse(memes || "{}");
    /* Le téléphone débloque une règle : le résumé doit bouger. L'accroche, elle,
     ne bloque plus rien : la description se compose des faits. */
    ajouter("le résumé change après une frappe, sans recharger", !!avantResume && avantResume !== apresResume && mm.page === true, avantResume + " → " + apresResume);
    ajouter("le résumé ne bouge pas le défilement", Math.abs((mm.apres || 0) - (mm.avant || 0)) <= 2, memes);
    ajouter("le détail reste ouvert après le rafraîchissement", mm.liste === 20, memes);
    wsF.close();
  }
  procF.kill();
  await dortF(400);
  try { rmSync(profilF, { recursive: true, force: true }); } catch {}
}

/* --------------------------- le site servi : CSS à part, cache long */
{
  const page = await (await fetch(base + "/sites/" + idNeuve)).text();
  /* Le premier écran : styles dans la page, feuille complète non bloquante. */
  const blocCss = (page.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1];
  ajouter("le site servi porte son bloc du premier écran", blocCss.length > 500 && Buffer.byteLength(blocCss) < 5000, Buffer.byteLength(blocCss) + " o");
  ajouter(
    "la CSP autorise ce bloc par empreinte",
    (page.match(/style-src 'self' 'sha256-[^']+'/) || [""])[0].length > 20,
    (page.match(/style-src 'self' '[^']*'/) || [""])[0],
  );
  ajouter(
    "la feuille complète n'attend pas pour peindre",
    page.indexOf('<link rel="preload" as="style"') > 0 && page.indexOf('id="css-complet" rel="stylesheet"') > 0 && page.indexOf('media="print"') > 0,
    "preload, puis feuille différée",
  );
  ajouter("le repli noscript est là", page.indexOf("<noscript><link rel=\"stylesheet\"") > 0);
  const nomCss = (page.match(/style-[a-f0-9]{10}\.css/) || [""])[0];
  /* La feuille complète reste un fichier : la page ne porte que le bloc du
     premier écran, et il tient sous 5 Ko. */
  ajouter(
    "le site servi garde sa feuille dans un fichier",
    !!nomCss && Buffer.byteLength(blocCss) > 500 && Buffer.byteLength(blocCss) < 5000,
    (nomCss || "aucun lien") + ", bloc en ligne de " + Buffer.byteLength(blocCss) + " o",
  );
  ajouter("la page ne porte pas sa feuille", page.length < 15000, String(Buffer.byteLength(page)) + " o de HTML");
  if (nomCss) {
    const repCss = await fetch(base + "/sites/" + idNeuve + "/" + nomCss);
    const texte = await repCss.text();
    ajouter(
      "le CSS nommé se garde un an",
      repCss.status === 200 && (repCss.headers.get("cache-control") || "").includes("immutable") && texte.length > 1000,
      (repCss.headers.get("cache-control") || "sans cache") + ", " + texte.length + " o",
    );
    ajouter("le CSS commun reste sous 25 Ko", texte.length < 25000, texte.length + " o");
  }
  /* Sans la feuille, la page reste lisible : titre et texte en HTML. Le
     numero n'est exige que si la fiche en porte un : cette fiche d'essai est vide. */
  const telFiche = String(JSON.stringify(ficheNeuve || {})).match(/0\d(?:[ .-]?\d{2}){4}/);
  ajouter(
    "le site servi reste lisible sans CSS",
    page.indexOf("<h1") > 0 && (!telFiche || page.indexOf("tel:") > 0) && !/<(body|main|h1)[^>]*\shidden/.test(page),
    "titre " + page.indexOf("<h1") + ", tel " + (telFiche ? page.indexOf("tel:") : "sans numero dans la fiche"),
  );
  /* Le partage : balises d'aperçu et carte d'aperçu servie avec le site. */
  ajouter(
    "la page porte ses balises d'aperçu",
    /* Fiche neuve : ni domaine, ni photo. og:image est donc omise, et jamais
       remplacée par une adresse relative. */
    /property="og:title"/.test(page) &&
      /property="og:description"/.test(page) &&
      !/property="og:image"/.test(page),
    "titre et phrase ; pas d'image sans domaine",
  );
  const carte = await fetch(base + "/sites/" + idNeuve + "/apercu.png");
  const octets = new Uint8Array(await carte.arrayBuffer());
  ajouter(
    "la carte d'aperçu est servie",
    carte.status === 200 &&
      (carte.headers.get("content-type") || "").includes("image/png") &&
      [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => octets[i] === v),
    (carte.headers.get("content-type") || "sans type") + ", " + octets.length + " o",
  );

  const mentions = await fetch(base + "/sites/" + idNeuve + "/mentions-legales.html");
  ajouter("les pages légales sont servies à côté", mentions.status === 200 && (await mentions.text()).includes("<h1"), String(mentions.status));
}

console.log(`\n${controles} essais de l'app, ${echecs} en échec.`);
finir(echecs ? 1 : 0);
