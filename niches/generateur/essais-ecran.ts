/*
 * Essais de l'application Montaj à 390 px : l'écran de l'iPhone de Sacha.
 *
 * Un serveur est démarré sur un port libre, avec un dossier de fiches
 * temporaire : la fiche d'essai est fictive, aucune donnée de client n'est lue
 * ni écrite. Chrome tourne sans fenêtre, en 390 × 844, et quatorze contrôles
 * mesurent la page : largeur, tailles de texte, hauteurs de boutons, groupes
 * ouverts, barre du bas, carte des règles.
 *
 * Utilisation : bun run niches/generateur/essais-ecran.ts
 * Sortie : 0 si tout passe, 1 sinon. Les captures vont dans le dossier temporaire.
 */
import { join, dirname } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..", "..");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const LARGEUR = 390;
const HAUTEUR = 844;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

let controles = 0;
let echecs = 0;
function ajouter(id: string, ok: boolean, preuve = "") {
  controles += 1;
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${id}${preuve ? " — " + preuve : ""}`);
}

/* ---------------------------------------------------------------- le serveur */
const PORT = 14000 + Math.floor(Math.random() * 2000);
const FICHES = mkdtempSync(join(tmpdir(), "montaj-ecran-"));
const base = `http://127.0.0.1:${PORT}`;
const enfant = Bun.spawn([process.execPath, "run", "server/index.ts"], {
  cwd: RACINE,
  env: { ...process.env, PORT: String(PORT), AUTOTOONS_PORT: "", MONTAJ_CLIENTS_DIR: FICHES },
  stdin: "ignore",
  stdout: "ignore",
  stderr: "ignore",
});

async function attendre() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) return true;
    } catch {}
    await dormir(150);
  }
  return false;
}

function finir(code: number) {
  try {
    enfant.kill();
  } catch {}
  try {
    rmSync(FICHES, { recursive: true, force: true });
  } catch {}
  console.log(`\n${controles} essais d'écran, ${echecs} en échec.`);
  process.exit(code);
}

if (!(await attendre())) {
  console.log("le serveur n'a pas démarré");
  finir(1);
}

/* La fiche d'essai : fictive, comme les exemples du générateur. */
const creation = await fetch(base + "/api/clients", {
  method: "POST",
  headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ nom: "Boulangerie de l'Essai", commune: "Exemple-sur-Loire", metier: "boulanger" }),
});
const { client } = (await creation.json()) as any;
for (const [id, valeur] of [
  ["nom", "Boulangerie de l'Essai"],
  ["telephone", "02 40 00 00 00"],
  ["activite", "Pain et viennoiseries cuits sur place"],
] as const) {
  await fetch(base + `/api/clients/${client.id}/answers`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ id, valeur, etat: "public_sur" }),
  });
}

/* ---------------------------------------------------------------- le navigateur */
const portChrome = 9700 + Math.floor(Math.random() * 200);
const profil = mkdtempSync(join(tmpdir(), "montaj-chrome-"));
const chrome = Bun.spawn([
  CHROME,
  "--headless=new",
  "--disable-gpu",
  "--remote-debugging-port=" + portChrome,
  "--user-data-dir=" + profil,
  "--window-size=" + LARGEUR + "," + HAUTEUR,
  "about:blank",
]);

let cible: any = null;
for (let i = 0; i < 80 && !cible; i++) {
  try {
    const liste: any = await (await fetch("http://127.0.0.1:" + portChrome + "/json")).json();
    cible = liste.find((c: any) => c.type === "page");
  } catch {}
  await dormir(250);
}
if (!cible) {
  console.log("Chrome n'a pas répondu");
  try { chrome.kill(); } catch {}
  finir(1);
}

const ws = new WebSocket(cible.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const envoyer = (method: string, params: any = {}) =>
  new Promise<any>((res) => {
    const k = ++n;
    const ecoute = (e: any) => {
      const x = JSON.parse(e.data);
      if (x.id === k) {
        ws.removeEventListener("message", ecoute);
        res(x.result);
      }
    };
    ws.addEventListener("message", ecoute);
    ws.send(JSON.stringify({ id: k, method, params }));
  });
const js = async (expression: string) => {
  const r = await envoyer("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r?.exceptionDetails) return "ERREUR " + String(r.exceptionDetails.exception?.description || "").slice(0, 200);
  return r?.result?.value;
};
const aller = async (adresse: string) => {
  await envoyer("Page.navigate", { url: adresse });
  await dormir(2400);
};

await envoyer("Page.enable");
await envoyer("Runtime.enable");
await envoyer("Emulation.setDeviceMetricsOverride", {
  width: LARGEUR,
  height: HAUTEUR,
  deviceScaleFactor: 2,
  mobile: true,
});
await envoyer("Emulation.setTouchEmulationEnabled", { enabled: true });
/* Sans focus de fenêtre, :focus et focusin ne se déclenchent pas : on le simule. */
await envoyer("Emulation.setFocusEmulationEnabled", { enabled: true });

/* Une mesure de page : ce qui déborde, ce qui est trop petit, ce qui est ouvert. */
const MESURE = `(function(){
  var zone = document.querySelector(".main") || document.body;
  var vw = document.documentElement.clientWidth;
  var deborde = [];
  zone.querySelectorAll("*").forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.right > vw + 1)) return;
    var p = el.parentElement, dans = false;
    while (p && p !== document.body) {
      var st = getComputedStyle(p);
      if (st.overflowX === "auto" || st.overflowX === "scroll" || st.overflow === "auto" || st.overflow === "scroll") { dans = true; break; }
      p = p.parentElement;
    }
    if (!dans) deborde.push(el.tagName.toLowerCase() + "." + (el.className || "").toString().slice(0, 24));
  });
  var champs = [], petits = [], boutons = [];
  zone.querySelectorAll("input:not([type=checkbox]):not([type=color]):not([type=file]), select, textarea").forEach(function (el) {
    var f = parseFloat(getComputedStyle(el).fontSize);
    if (f < 16) champs.push(el.tagName.toLowerCase() + " " + f);
  });
  zone.querySelectorAll(".label, .card-title").forEach(function (el) {
    if (!el.textContent.trim()) return;
    var f = parseFloat(getComputedStyle(el).fontSize);
    if (f < 16) petits.push(el.className.toString().slice(0, 20) + " " + f);
  });
  zone.querySelectorAll(".btn, a.btn, button").forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (r.height > 0 && r.height < 43.5) boutons.push((el.textContent || "").trim().slice(0, 18) + " " + Math.round(r.height));
  });
  var barre = document.querySelector("#barre-fiche");
  return JSON.stringify({
    defilement: document.documentElement.scrollWidth,
    largeur: vw,
    deborde: deborde.slice(0, 4),
    champs: champs.slice(0, 4),
    petits: petits.slice(0, 4),
    boutons: boutons.slice(0, 4),
    groupes: document.querySelectorAll("details[data-groupe]").length,
    ouverts: document.querySelectorAll("details[data-groupe][open]").length,
    barre: !barre ? "absente" : (function () {
      var r = barre.getBoundingClientRect();
      return getComputedStyle(barre).display === "none" ? "cachée" : Math.round(r.bottom) + "/" + window.innerHeight;
    })(),
  });
})()`;

const mesurer = async () => {
  const brut = await js(MESURE);
  try {
    return JSON.parse(brut);
  } catch {
    return { erreur: brut };
  }
};

const lire = (r: any) => (r?.erreur ? r.erreur : "aucun");

/* ---------------------------------------------------------------- la liste */
console.log("Liste des clients");
await aller(base + "/#/clients");
const liste = await mesurer();
ajouter("la liste ne déborde pas", liste.defilement === LARGEUR, liste.defilement + " px");
ajouter("les titres de fiche font 16 px", liste.petits.length === 0, lire(liste.petits));
ajouter("les boutons font 44 px de haut", liste.boutons.length === 0, lire(liste.boutons));

/* ---------------------------------------------------------------- la fiche */
console.log("Fiche client, pendant un appel");
await aller(base + "/#/clients?fiche=" + client.id);
const fiche = await mesurer();
ajouter("la fiche ne déborde pas", fiche.defilement === LARGEUR, fiche.defilement + " px");
ajouter("les champs font 16 px", fiche.champs.length === 0, lire(fiche.champs));
ajouter("les questions font 16 px", fiche.petits.length === 0, lire(fiche.petits));
ajouter("les boutons font 44 px de haut", fiche.boutons.length === 0, lire(fiche.boutons));
ajouter("un seul groupe est ouvert", fiche.groupes > 5 && fiche.ouverts === 1, fiche.ouverts + " ouvert(s) sur " + fiche.groupes);
ajouter("la barre du bas est visible sans défiler", /^\d+\/\d+$/.test(String(fiche.barre)), String(fiche.barre));

const suivant = await js(`(function () {
  var b = document.querySelector("details[open] [data-suivant]");
  if (!b) return "aucun bouton";
  var cible = b.dataset.suivant;
  b.click();
  var ouverts = document.querySelectorAll("details[data-groupe][open]").length;
  return cible + ":" + (document.querySelector('details[data-groupe="' + cible + '"][open]') ? "ouvert" : "fermé") + ":" + ouverts;
})()`);
ajouter(
  "le bouton « groupe suivant » ouvre le suivant et ferme l'autre",
  /:ouvert:1$/.test(String(suivant)),
  String(suivant),
);

const saisie = await js(`(function () {
  var champ = document.querySelector("details[open] input[data-input]");
  if (!champ) return "aucun champ";
  var barre = document.querySelector("#barre-fiche");
  champ.focus();
  var pendant = getComputedStyle(barre).display;
  champ.blur();
  return pendant + " puis " + getComputedStyle(barre).display;
})()`);
ajouter("la barre s'efface pendant la saisie, puis revient", String(saisie) === "none puis flex", String(saisie));

/* ---------------------------------------------------------------- les 20 règles */
console.log("Carte « Vérifier les 20 règles »");
await js(`document.querySelector("#reg-verif").click()`);
await dormir(1200);
const regles = await js(`(function () {
  var l = document.querySelector("#reg-regles");
  var e = document.querySelector("#reg-etat");
  var s = getComputedStyle(l);
  return JSON.stringify({
    nombre: l.querySelectorAll("li").length,
    defilable: s.overflowY === "auto" || s.overflowY === "scroll",
    hauteur: Math.round(l.getBoundingClientRect().height),
    resume: e.innerText.trim(),
    hauteurResume: Math.round(e.getBoundingClientRect().height),
    coupe: e.scrollWidth > e.clientWidth + 1
  });
})()`);
const rl = JSON.parse(String(regles));
ajouter("les 20 règles sont listées", rl.nombre === 20, rl.nombre + " règles");
ajouter("la liste défile dans sa boîte", rl.defilable && rl.hauteur < HAUTEUR, rl.hauteur + " px de haut");
ajouter("le résumé tient sur une ligne, entier", rl.hauteurResume <= 24 && !rl.coupe, rl.resume);

const clic = await js(`(function () {
  var a = document.querySelector('#reg-regles a[data-vers][data-genre="groupe"]');
  if (!a) return "aucun lien";
  var vers = a.dataset.vers;
  a.click();
  return vers + ":" + (document.querySelector('details[data-groupe="' + vers + '"][open]') ? "ouvert" : "fermé") + ":" + (document.activeElement || {}).tagName;
})()`);
ajouter("un clic sur une règle ouvre son groupe et vise le champ", /:ouvert:INPUT$/.test(String(clic)), String(clic));

/* ---------------------------------------------------------------- les autres pages */
console.log("Page de génération et recherche au registre");
await aller(base + "/#/create");
const creationPage = await mesurer();
ajouter("la page de génération ne déborde pas", creationPage.defilement === LARGEUR, creationPage.defilement + " px");
ajouter("ses boutons font 44 px", creationPage.boutons.length === 0, lire(creationPage.boutons));

await aller(base + "/niches/pre-remplissage/");
const registre = await mesurer();
ajouter("la recherche de commerce ne déborde pas", registre.defilement === LARGEUR, registre.defilement + " px");
ajouter("ses champs font 16 px", registre.champs.length === 0, lire(registre.champs));
ajouter("ses boutons font 44 px", registre.boutons.length === 0, lire(registre.boutons));

/* ---------------------------------------------------------------- les captures */
const capture = async (nom: string) => {
  const shot = await envoyer("Page.captureScreenshot", { format: "png" });
  await Bun.write(join(tmpdir(), nom), Buffer.from(shot.data, "base64"));
  console.log("  capture : " + join(tmpdir(), nom));
};
await aller(base + "/#/clients");
await capture("montaj-390-liste.png");
await aller(base + "/#/clients?fiche=" + client.id);
await capture("montaj-390-fiche.png");
await js(`document.querySelector("#reg-verif").click()`);
await dormir(1000);
await js(`document.querySelector("[data-reglages]").scrollIntoView({ block: "start" })`);
await dormir(500);
await capture("montaj-390-regles.png");

ws.close();
try { chrome.kill(); } catch {}
await dormir(300);
try { rmSync(profil, { recursive: true, force: true }); } catch {}
finir(echecs ? 1 : 0);
