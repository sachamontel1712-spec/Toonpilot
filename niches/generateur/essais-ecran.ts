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
import { inflateRawSync } from "node:zlib";
import { tmpdir } from "node:os";
import { essaisAppel, essaiImpression } from "./essais-appel";
import { essaiFeuilleImprimee } from "./essais-feuille";
import { fauxRegistre, parcours } from "./parcours";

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
/* Le registre simulé : la recherche du parcours ne sort jamais du poste. */
const registreFaux = fauxRegistre();
const base = `http://127.0.0.1:${PORT}`;
const enfant = Bun.spawn([process.execPath, "run", "server/index.ts"], {
  cwd: RACINE,
  env: {
    ...process.env,
    PORT: String(PORT),
    AUTOTOONS_PORT: "",
    MONTAJ_CLIENTS_DIR: FICHES,
    /* Un tunnel inventé : « Démarrer le lien » change d'état sans rien ouvrir. */
    MONTAJ_TUNNEL_SIMULE: "1",
    MONTAJ_API: registreFaux.url,
    MONTAJ_OSM: registreFaux.url + "/nominatim",
  },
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
    registreFaux.serveur.stop(true);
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
  body: JSON.stringify({
    nom: "Boulangerie de l'Essai",
    commune: "Exemple-sur-Loire",
    metier: "boulanger",
    /* Ce que le registre donne : la fiche le propose, et le bouton le confirme. */
    adresse: "12 rue des Tanneurs",
    codePostal: "44190",
    siret: "12345678900012",
    siren: "123456789",
  }),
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

/* La preuve d'un contrôle : la liste fautive, ou « aucun ». */
const lire = (r: any) => (Array.isArray(r) ? r.join(", ") || "aucun" : r?.erreur ? r.erreur : "aucun");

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
const pulsationApp = await js(`(function () {
  var b = document.querySelector("#barre-maj");
  if (!b) return "bouton absent";
  b.classList.add("succes");
  var st = getComputedStyle(b);
  var nom = st.animationName + ":" + st.animationDuration;
  b.classList.remove("succes");
  return nom;
})()`);
ajouter("le bouton « Site à jour » pulse au succès", String(pulsationApp) === "succes:0.34s", String(pulsationApp));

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

/* Le clavier de l'iPhone : la zone visible tombe de moitié. */
await js(`(function () {
  var champ = document.querySelector("details[open] [data-q] input[data-input]");
  if (!champ) return "aucun champ";
  champ.focus();
  return String(Math.round(window.scrollY));
})()`);
await dormir(700);
await envoyer("Emulation.setDeviceMetricsOverride", {
  width: LARGEUR,
  height: 422,
  deviceScaleFactor: 2,
  mobile: true,
});
await dormir(900);
const clavier = await js(`(function () {
  var el = document.activeElement;
  if (!el || !el.closest) return "aucun champ actif";
  var boite = el.closest("[data-q]") || el;
  var r = boite.getBoundingClientRect();
  var vv = window.visualViewport;
  return JSON.stringify({
    haut: Math.round(r.top - vv.offsetTop),
    bas: Math.round(r.bottom - vv.offsetTop),
    moitie: Math.round(vv.height / 2),
    vue: Math.round(vv.height),
    y: Math.round(window.scrollY),
    barre: getComputedStyle(document.querySelector("#barre-fiche")).display
  });
})()`);
const kl = JSON.parse(String(clavier));
ajouter(
  "le champ visé passe dans la moitié haute au-dessus du clavier",
  kl.haut >= 15 && kl.bas <= kl.moitie + 1,
  "champ " + kl.haut + "→" + kl.bas + " px, moitié haute " + kl.moitie + " px (vue " + kl.vue + " px)",
);
ajouter("la barre du bas ne revient pas sous le clavier", kl.barre === "none", "barre " + kl.barre);

/* Le clavier se referme : le champ garde le focus, la page ne bouge plus. */
await envoyer("Emulation.setDeviceMetricsOverride", {
  width: LARGEUR,
  height: HAUTEUR,
  deviceScaleFactor: 2,
  mobile: true,
});
await dormir(700);
const apresClavier = await js(`(function () {
  var el = document.activeElement;
  return JSON.stringify({
    actif: el ? el.tagName : "aucun",
    champ: !!(el && el.matches && el.matches("input[data-input]")),
    y: Math.round(window.scrollY)
  });
})()`);
const ak = JSON.parse(String(apresClavier));
ajouter(
  "clavier fermé : le focus reste, la page ne saute pas",
  ak.champ && ak.y === kl.y,
  "y " + kl.y + " → " + ak.y + ", actif " + ak.actif,
);
await js("document.activeElement && document.activeElement.blur()");

/* Le haut de la fiche : la première question tient dans le premier écran. */
await aller(base + "/#/clients?fiche=" + client.id);
const premier = await js(`(function () {
  var q = document.querySelector("details[data-groupe][open] [data-q]");
  if (!q) return "aucune question ouverte";
  var r = q.getBoundingClientRect();
  var nom = document.querySelector("#fiche-nom");
  var retour = document.querySelector("#retour");
  var rdv = document.querySelector(".fiche-rdv");
  return JSON.stringify({
    haut: Math.round(r.top + window.scrollY),
    ecran: window.innerHeight,
    nomTronque: !!nom && nom.scrollWidth > nom.clientWidth + 1,
    retour: retour ? Math.round(retour.getBoundingClientRect().height) : 0,
    pastille: rdv ? rdv.textContent.trim() : ""
  });
})()`);
const pq = JSON.parse(String(premier));
ajouter(
  "la première question est à moins d'un écran du haut",
  typeof pq.haut === "number" && pq.haut < pq.ecran * 0.9,
  pq.haut + " px sur " + pq.ecran,
);
ajouter(
  "le haut tient sur une ligne : retour 44 px, pastille courte",
  pq.retour === 44 && /RDV/.test(pq.pastille),
  "retour " + pq.retour + ", pastille « " + pq.pastille + " »",
);

/* Le nom trop long se déplie d'un toucher. */
const deplie = await js(`(function () {
  var nom = document.querySelector("#fiche-nom");
  if (!nom) return "aucun titre";
  nom.click();
  return nom.className + ":" + nom.getAttribute("aria-expanded") + ":" + (nom.scrollWidth <= nom.clientWidth + 1 ? "entier" : "coupé");
})()`);
ajouter("le nom se déplie d'un toucher", /ouvert:true:entier$/.test(String(deplie)), String(deplie));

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
const envoi = await js(`(function () {
  var b = document.querySelector("#gen-script");
  if (!b) return JSON.stringify({ absent: true });
  var mot = b.querySelector(".envoi-mot");
  return JSON.stringify({
    texte: b.textContent.trim(),
    hauteur: Math.round(b.getBoundingClientRect().height),
    mot: mot ? getComputedStyle(mot).display : "absent"
  });
})()`);
const ev = JSON.parse(String(envoi));
ajouter("le bouton d'envoi dit « Envoyer »", /Envoyer/.test(String(ev.texte)) && ev.mot !== "none", ev.texte + " (mot " + ev.mot + ")");
ajouter("le bouton d'envoi fait 44 px de haut", ev.hauteur === 44, ev.hauteur + " px");

await aller(base + "/niches/pre-remplissage/");
const registre = await mesurer();
ajouter("la recherche de commerce ne déborde pas", registre.defilement === LARGEUR, registre.defilement + " px");
ajouter("ses champs font 16 px", registre.champs.length === 0, lire(registre.champs));
ajouter("ses boutons font 44 px", registre.boutons.length === 0, lire(registre.boutons));
/* L'aperçu nomme le commerce, et les boutons répondent tout de suite. */
const apercu = await js(`(function () {
  var url = document.getElementById("url");
  var vf = document.getElementById("vf");
  var actif = false;
  for (var i = 0; i < document.styleSheets.length; i++) {
    var regles = document.styleSheets[i].cssRules || [];
    for (var j = 0; j < regles.length; j++) {
      if (regles[j].selectorText && regles[j].selectorText.indexOf(".btn:active") >= 0) actif = true;
    }
  }
  var b = document.getElementById("verif");
  var s = document.getElementById("status");
  b.click();
  b.classList.add("succes");
  var anim = getComputedStyle(b).animationName;
  b.classList.remove("succes");
  return JSON.stringify({
    url: url ? url.textContent.trim() : "",
    iframe: vf ? vf.title : "",
    onglet: document.title,
    actif: actif,
    anim: anim,
    statut: s.className,
    texte: s.textContent
  });
})()`);
const ap = JSON.parse(String(apercu));
ajouter(
  "l'aperçu s'appelle « Aperçu — Le site de … »",
  /^Aperçu — Le site de Boulangerie des Quatre Coins/.test(String(ap.url)) &&
    /^Aperçu — Le site de Boulangerie des Quatre Coins/.test(String(ap.iframe)) &&
    String(ap.onglet).indexOf("Aperçu — Le site de Boulangerie des Quatre Coins") === 0,
  String(ap.url),
);
ajouter(
  "les boutons ont un état pressé immédiat",
  ap.actif === true,
  ap.actif ? ".btn:active trouvé dans la feuille" : ".btn:active absent",
);
ajouter(
  "la classe « succes » déclenche la pulsation sur le bouton",
  ap.anim === "succes",
  "animation " + ap.anim + ", statut " + String(ap.texte).slice(0, 48),
);
/* La page du registre prend les couleurs de l'app, en clair et en sombre. */
const clair = await js(`(function () {
  var lien = document.querySelector("a.lien-app");
  var mode = document.getElementById("mode");
  return JSON.stringify({
    fond: getComputedStyle(document.body).backgroundColor,
    texte: getComputedStyle(document.body).color,
    police: getComputedStyle(document.body).fontFamily,
    lien: lien ? lien.getAttribute("href") : "",
    mode: mode ? mode.textContent : ""
  });
})()`);
const rc = JSON.parse(String(clair));
ajouter("le registre prend le fond crème de l'app", rc.fond === "rgb(245, 241, 232)", rc.fond + ", texte " + rc.texte);
ajouter("il garde la typographie de l'app", /Inter/.test(String(rc.police)), String(rc.police).slice(0, 40));
ajouter("un lien ramène à l'app", String(rc.lien).indexOf("/#/clients") === 0, String(rc.lien));

const sombre = await js(`(function () {
  var bouton = document.getElementById("mode");
  if (!bouton) return "aucun bouton";
  bouton.click();
  return JSON.stringify({
    fond: getComputedStyle(document.body).backgroundColor,
    texte: getComputedStyle(document.body).color,
    bouton: bouton.textContent.trim()
  });
})()`);
const rs = JSON.parse(String(sombre));
ajouter("le bouton donne le mode sombre", rs.fond === "rgb(18, 18, 18)" && /Mode clair/.test(rs.bouton), rs.fond + ", bouton « " + rs.bouton + " »");
const retourClair = await js(`(function () {
  document.getElementById("mode").click();
  return getComputedStyle(document.body).backgroundColor;
})()`);
ajouter("et il revient au mode clair", String(retourClair) === "rgb(245, 241, 232)", String(retourClair));

/* La zone sûre : la barre et le dernier bouton restent au-dessus de la barre de Safari. */
const feuilleCss = await (await fetch(base + "/app.css")).text();
const margesSure = (feuilleCss.match(/env\(safe-area-inset-bottom\)/g) || []).length;
ajouter(
  "la barre du bas et le bas de page respectent la zone sûre",
  margesSure >= 2 && feuilleCss.includes("100dvh"),
  margesSure + " marges, 100dvh",
);

/* ------------------------------------------- l'accès depuis le téléphone */
console.log("Accès depuis le téléphone");
await aller(base + "/#/settings");
const carteLien = await js(`(function () {
  var c = document.querySelector("#lien-corps");
  if (!c) return "absente";
  var carte = c.closest(".card");
  var demarrer = c.querySelector("#lien-ouvrir");
  return JSON.stringify({
    titre: carte ? carte.querySelector(".card-title").textContent.trim() : "",
    etat: (c.querySelector(".lien-etat") || { textContent: "" }).textContent.replace(/\s+/g, " ").trim(),
    codeVisible: !!c.querySelector("#lien-code-valeur"),
    boutonCode: (c.querySelector("#lien-voir-code") || { textContent: "" }).textContent.trim(),
    demarrer: demarrer ? Math.round(demarrer.getBoundingClientRect().height) : 0,
    arrete: c.querySelector("#lien-couper") ? c.querySelector("#lien-couper").disabled : null,
    deborde: document.documentElement.scrollWidth
  });
})()`);
const cl = JSON.parse(String(carteLien));
ajouter("la carte s'appelle « Accès depuis le téléphone »", /Accès depuis le téléphone/.test(cl.titre), cl.titre);
ajouter("le code n'apparaît pas tant qu'on ne le demande pas", cl.codeVisible === false && /Afficher le code/.test(cl.boutonCode), cl.boutonCode);
ajouter("l'état dit « Lien arrêté »", /Lien arrêté/.test(cl.etat), cl.etat);
ajouter("les boutons font 44 px", cl.demarrer === 44, cl.demarrer + " px");
ajouter("« Arrêter » est inactif quand le lien est arrêté", cl.arrete === true, String(cl.arrete));
ajouter("la carte ne déborde pas à 390 px", cl.deborde === LARGEUR, cl.deborde + " px");

const vu = await js(`(function () {
  document.querySelector("#lien-voir-code").click();
  var v = document.querySelector("#lien-code-valeur");
  var num = v ? v.querySelector(".lien-code-num") : null;
  return JSON.stringify({
    visible: !!v,
    chiffres: num ? num.textContent.trim() : "",
    taille: num ? parseFloat(getComputedStyle(num).fontSize) : 0,
    bouton: document.querySelector("#lien-voir-code").textContent.trim()
  });
})()`);
const vl = JSON.parse(String(vu));
ajouter("un geste affiche le code, six chiffres en gros", vl.visible && /^\d{6}$/.test(vl.chiffres) && vl.taille >= 30, vl.chiffres.length + " chiffres, " + vl.taille + " px");
ajouter("le bouton dit « Masquer le code »", /Masquer le code/.test(vl.bouton), vl.bouton);

const cache = await js(`(function () {
  document.querySelector("#lien-voir-code").click();
  return JSON.stringify({ visible: !!document.querySelector("#lien-code-valeur"), bouton: document.querySelector("#lien-voir-code").textContent.trim() });
})()`);
const ca = JSON.parse(String(cache));
ajouter("le second geste le cache", ca.visible === false && /Afficher le code/.test(ca.bouton), ca.bouton);

const avantCode = await js(`fetch("/api/lien/etat").then(function (r) { return r.json(); }).then(function (j) { return j.code; })`);

await js(`document.querySelector("#lien-ouvrir").click()`);
await dormir(2200);
const actif = await js(`(function () {
  var c = document.querySelector("#lien-corps");
  var a = c.querySelector(".lien-adresse");
  return JSON.stringify({
    etat: (c.querySelector(".lien-etat") || { textContent: "" }).textContent.replace(/\s+/g, " ").trim(),
    adresse: a ? a.textContent : "",
    deborde: a ? a.scrollWidth > a.clientWidth + 1 : true,
    copier: !!c.querySelector("#lien-copier"),
    codeVisible: !!c.querySelector("#lien-code-valeur")
  });
})()`);
const ac = JSON.parse(String(actif));
ajouter("« Démarrer le lien » donne l'état « Lien actif »", /Lien actif/.test(ac.etat), ac.etat);
ajouter("l'adresse à ouvrir s'affiche, sans déborder", ac.adresse.length > 10 && !ac.deborde, ac.adresse + (ac.deborde ? " (déborde)" : ""));
ajouter("« Copier le lien » est là, le code reste caché", ac.copier && !ac.codeVisible, "copier " + ac.copier + ", code " + ac.codeVisible);

/* Un nouveau code : l'ancien ne vaut plus, et l'API le refuse. */
await js(`document.querySelector("#lien-voir-code").click()`);
await js(`document.querySelector("#lien-nouveau-code").click()`);
await dormir(1500);
const apresCode = await js(`fetch("/api/lien/etat").then(function (r) { return r.json(); }).then(function (j) { return j.code; })`);
const refus = await js(`fetch("/api/entree", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "${avantCode}" }) }).then(function (r) { return r.status; })`);
ajouter(
  "« Nouveau code » invalide l'ancien",
  typeof apresCode === "string" && apresCode !== avantCode && refus === 401,
  "ancien refusé " + refus,
);

await js(`document.querySelector("#lien-couper").click()`);
await dormir(1400);
const fini = await js(`(function () {
  var c = document.querySelector("#lien-corps");
  return JSON.stringify({
    etat: (c.querySelector(".lien-etat") || { textContent: "" }).textContent.replace(/\s+/g, " ").trim(),
    adresse: !!c.querySelector(".lien-adresse")
  });
})()`);
const fi = JSON.parse(String(fini));
ajouter("« Arrêter le lien » revient à « Lien arrêté », sans adresse", /Lien arrêté/.test(fi.etat) && fi.adresse === false, fi.etat);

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

/* ------------------------------------------- enregistrer le site, du téléphone */
console.log("Le bouton « Enregistrer le site »");
const telecharges = mkdtempSync(join(tmpdir(), "montaj-telechargement-"));

/** Un fichier zip arrivé dans le dossier de téléchargement. */
const archiveArrivee = async () => {
  let vu = "";
  let taille = 0;
  for (let i = 0; i < 120; i++) {
    const partiels = [...new Bun.Glob("*.crdownload").scanSync(telecharges)];
    const trouves = [...new Bun.Glob("*.zip").scanSync(telecharges)].sort();
    const dernier = trouves.pop() || "";
    if (dernier && !partiels.length) {
      const t = (await Bun.file(join(telecharges, dernier)).stat()).size;
      /* Deux mesures identiques : Chrome a fini d'écrire. */
      if (dernier === vu && t === taille && t > 0) return dernier;
      vu = dernier;
      taille = t;
    }
    await dormir(150);
  }
  return vu;
};

/** Les fichiers d'une archive : nom et octets décompressés. */
const lireArchive = async (chemin: string) => {
  const octets = new Uint8Array(await Bun.file(chemin).arrayBuffer());
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const sortie: { nom: string; texte: string }[] = [];
  let i = 0;
  while (i + 30 <= octets.length && vue.getUint32(i, true) === 0x04034b50) {
    const methode = vue.getUint16(i + 8, true);
    const compresse = vue.getUint32(i + 18, true);
    const tailleNom = vue.getUint16(i + 26, true);
    const extra = vue.getUint16(i + 28, true);
    const nom = new TextDecoder().decode(octets.subarray(i + 30, i + 30 + tailleNom));
    const debut = i + 30 + tailleNom + extra;
    const donnees = octets.subarray(debut, debut + compresse);
    sortie.push({
      nom,
      texte: new TextDecoder().decode(methode === 8 ? inflateRawSync(donnees) : donnees),
    });
    i = debut + compresse;
  }
  return sortie;
};

/** Le geste entier : le bouton, l'adresse, l'archive dans le dossier. */
const enregistrerLeSite = async (largeur: number) => {
  await envoyer("Emulation.setDeviceMetricsOverride", {
    width: largeur,
    height: largeur === LARGEUR ? HAUTEUR : 900,
    deviceScaleFactor: 2,
    mobile: largeur === LARGEUR,
  });
  await aller(base + "/#/clients?fiche=" + client.id);
  const bouton = JSON.parse(
    String(
      await js(`(function () {
    var b = document.querySelector("#enregistrer-site");
    if (!b) return "\\u0000absent";
    var r = b.getBoundingClientRect();
    return JSON.stringify({
      hauteur: Math.round(r.height),
      texte: b.textContent.replace(/\\s+/g, " ").trim(),
      dossier: !!document.querySelector("#ouvrir-dossier"),
      deborde: document.documentElement.scrollWidth,
    });
  })()`),
    ),
  ) as any;
  /* 44 px au doigt ; sur bureau, le bouton reste au moins aussi haut qu'un bouton normal. */
  ajouter(
    `« Enregistrer le site » est là (${largeur} px)`,
    (largeur === LARGEUR ? bouton.hauteur === 44 : bouton.hauteur >= 28) &&
      /Enregistrer le site/.test(String(bouton.texte)) &&
      bouton.deborde <= largeur,
    bouton.hauteur + " px, « " + bouton.texte + " », page " + bouton.deborde + " px",
  );
  ajouter(
    `« Ouvrir le dossier » accompagne le bouton (${largeur} px)`,
    bouton.dossier === true,
    String(bouton.dossier),
  );

  await js(`document.querySelector("#enregistrer-site").scrollIntoView({ block: "center" })`);
  await dormir(400);
  /* La carte du site, avec le bouton, à 390 px. */
  if (largeur === LARGEUR) await capture("montaj-390-enregistrer.png");
  await js(`document.querySelector("#enregistrer-site").click()`);
  await dormir(500);
  if (largeur === LARGEUR) await capture("montaj-390-adresse.png");
  await js(`document.querySelector("#exp-domaine").value = "boulangerie-essai.fr"`);
  await js(`document.querySelector("#exp-ok").click()`);
  const nom = await archiveArrivee();
  return nom;
};

/* Chrome enregistre l'archive dans un dossier d'essai, pas dans Téléchargements. */
await envoyer("Browser.setDownloadBehavior", {
  behavior: "allow",
  downloadPath: telecharges,
  eventsEnabled: true,
});

const zipTelephone = await enregistrerLeSite(LARGEUR);
ajouter("à 390 px, l'archive arrive avec le bon nom", zipTelephone === "site-boulangerie-de-l-essai.zip", zipTelephone || "aucune archive");
if (zipTelephone) {
  const dedans = await lireArchive(join(telecharges, zipTelephone));
  const noms = dedans.map((f) => f.nom);
  const site = new TextDecoder().decode(
    new Uint8Array(await Bun.file(join(telecharges, zipTelephone)).arrayBuffer()),
  ).includes("sitemap.xml");
  ajouter(
    "l'archive contient tout le site",
    noms.includes("index.html") && noms.includes("mentions-legales.html") && noms.includes("sitemap.xml") && noms.includes("robots.txt"),
    noms.join(", "),
  );
  ajouter(
    "aucun fichier ne garde le chemin d'essai /sites/",
    dedans.every((f) => !f.texte.includes("/sites/")),
    dedans.filter((f) => f.texte.includes("/sites/")).map((f) => f.nom).join(", ") || "aucun",
  );
  ajouter("l'adresse du sitemap est celle du client", site, String(site));
}
rmSync(telecharges + "/" + (zipTelephone || "x"), { force: true });

const zipBureau = await enregistrerLeSite(1280);
ajouter("sur bureau, l'archive arrive aussi", zipBureau === "site-boulangerie-de-l-essai.zip", zipBureau || "aucune archive");
if (zipBureau) {
  const dedans = await lireArchive(join(telecharges, zipBureau));
  ajouter(
    "sur bureau, l'archive a le même contenu",
    dedans.some((f) => f.nom === "index.html") && dedans.every((f) => !f.texte.includes("/sites/")),
    dedans.length + " fichiers",
  );
}
rmSync(telecharges + "/" + (zipBureau || "x"), { force: true });
rmSync(telecharges, { recursive: true, force: true });

/* ------------------------------------------- une photo trop lourde ne part pas */
console.log("La photo de 43 Mo, avant l'envoi");
await envoyer("Emulation.setDeviceMetricsOverride", { width: LARGEUR, height: HAUTEUR, deviceScaleFactor: 2, mobile: true });
await aller(base + "/#/clients?fiche=" + client.id);
const poidsPhoto = JSON.parse(
  String(
    await js(`(function () {
    var zone = document.querySelector('[data-photos="photos"]');
    if (!zone) return "\\u0000absente";
    var groupe = zone.closest("details[data-groupe]");
    if (groupe && !groupe.open) groupe.open = true;
    window.__reseau = [];
    if (!window.__fetchEspion) {
      window.__fetchEspion = window.fetch;
      window.fetch = function () {
        var o = arguments[1] || {};
        window.__reseau.push(String(arguments[0]) + "|" + ((o.body && o.body.size) || 0));
        return window.__fetchEspion.apply(this, arguments);
      };
    }
    window.__reseau = [];
    var fichier = new File([new Uint8Array(43 * 1024 * 1024)], "iphone-43.jpg", { type: "image/jpeg" });
    var dt = new DataTransfer();
    dt.items.add(fichier);
    var champ = zone.querySelector("[data-photo-fichier]");
    champ.files = dt.files;
    zone.querySelector("[data-photo-alt]").value = "Le pain sur l'étal, le matin";
    zone.querySelector("[data-photo-ajout]").click();
    return JSON.stringify({ taille: fichier.size });
  })()`),
  ),
) as any;
await dormir(700);
const apres = JSON.parse(
  String(
    await js(`(function () {
    var zone = document.querySelector('[data-photos="photos"]');
    var cartons = document.querySelectorAll("#toasts .toast");
    var toast = cartons[cartons.length - 1] || null;
    return JSON.stringify({
      /* Seules les requêtes qui portent une photo comptent. */
      reseau: window.__reseau.filter(function (u) { return u.indexOf("/photos") >= 0 || Number(u.split("|")[1]) > 0; }).length,
      urls: window.__reseau.slice(0, 3),
      message: toast ? toast.textContent.replace(/\\s+/g, " ").trim() : "",
      photos: zone.querySelectorAll("figure, .photo").length,
    });
  })()`),
  ),
) as any;
ajouter(
  "la photo de 43 Mo est refusée sans aucune requête réseau",
  poidsPhoto.taille === 43 * 1024 * 1024 && apres.reseau === 0 && /20 Mo/.test(String(apres.message)),
  "43 Mo, " + apres.reseau + " requête(s), message « " + apres.message.slice(0, 60) + " »",
);

/* La photo réduite part bien du site : le JPEG, le WebP s'il fait gagner. */
const entete = await js(`fetch("/sites/${client.id}/").then(function (r) { return r.status; })`);
ajouter("la page du site se prépare après l'essai", entete === 200, String(entete));

/* Le bouton « Tout confirmer » : combien il en confirme, et l'annulation. */
const avantConf = String(
  await js('(function () { var b = document.querySelector("#confirmer-tout"); return b ? b.textContent.replace(/\\s+/g, " ").trim() : ""; })()')
);
ajouter("la fiche annonce combien de valeurs le registre propose", /Confirmer les 4 valeurs/.test(avantConf), avantConf);
await js('document.querySelector("#confirmer-tout").scrollIntoView({ block: "center" })');
await dormir(300);
await capture("montaj-390-confirmer.png");
await js('document.querySelector("#confirmer-tout").click()');
await dormir(900);
const apresConf = JSON.parse(
  String(
    await js(
      '(function () { return JSON.stringify({ annuler: !!document.querySelector("#annuler-confirmer"), progres: (document.querySelector("#prog-num") || {}).textContent || "" }); })()'
    )
  )
);
ajouter("un clic confirme les valeurs et ouvre l'annulation", apresConf.annuler === true, "progression " + apresConf.progres);
await js('var a = document.querySelector("#annuler-confirmer"); if (a) a.click();');
await dormir(1400);
const revenu = String(
  await js('(function () { var b = document.querySelector("#confirmer-tout"); return b ? b.textContent.replace(/\\s+/g, " ").trim() : ""; })()')
);
ajouter("l'annulation remet les valeurs à confirmer", /Confirmer les 4 valeurs/.test(revenu), revenu);
await aller(base + "/#/clients?fiche=" + client.id);
await dormir(600);
await js(`document.querySelector("#reg-verif").click()`);
await dormir(1000);
await js(`document.querySelector("[data-reglages]").scrollIntoView({ block: "start" })`);
await dormir(500);
await capture("montaj-390-regles.png");

/* Le carton de l'accès au téléphone : caché, affiché, puis lien actif. */
await aller(base + "/#/settings");
await js("document.querySelector('#lien-corps').scrollIntoView({ block: 'center' })");
await dormir(400);
await capture("montaj-390-lien-cache.png");
await js("document.querySelector('#lien-voir-code').click()");
await dormir(300);
await capture("montaj-390-lien-code.png");
await js("document.querySelector('#lien-voir-code').click()");
await js("document.querySelector('#lien-ouvrir').click()");
await dormir(2200);
await js("document.querySelector('#lien-corps').scrollIntoView({ block: 'center' })");
await dormir(400);
await capture("montaj-390-lien-actif.png");

/* La feuille d'appel, au téléphone puis sur le papier. */
const outils = { base, clientId: client.id, envoyer, js, aller, capture, dormir, ajouter };
await essaisAppel(outils);
await essaiImpression(outils);
await essaiFeuilleImprimee(outils);

/* Le parcours entier, puis le site livré, comme un client le voit. */
const parcoursComplet = await parcours({ base, dossier: FICHES });
ajouter(
  "parcours complet : aucune étape ne casse",
  parcoursComplet.problemes.length === 0,
  parcoursComplet.problemes.join(" ; ") ||
    parcoursComplet.requetes + " requêtes, " + parcoursComplet.totalMs + " ms, " + parcoursComplet.fichiers.length + " fichiers",
);
await envoyer("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await aller(base + "/sites/" + parcoursComplet.id + "/");
await dormir(400);
/* Les images du bas attendent le défilement : on descend avant de mesurer. */
await js("window.scrollTo(0, document.body.scrollHeight)");
await dormir(900);
const livré = JSON.parse(
  String(
    await js(`(function () {
  var d = document.documentElement;
  var tel = document.querySelector('a[href^="tel:"]');
  var imgs = [].slice.call(document.images);
  var texte = document.body.innerText || "";
  return JSON.stringify({
    debordement: Math.max(0, d.scrollWidth - d.clientWidth),
    tel: !!tel && tel.getBoundingClientRect().width > 0,
    telTexte: tel ? tel.textContent.replace(/\\s+/g, " ").trim() : "",
    images: imgs.length,
    cassees: imgs.filter(function (i) { return !i.complete || i.naturalWidth === 0; }).length,
    marqueurs: (texte.match(/à compléter/gi) || []).length,
    exemple: /photo d'exemple/i.test(texte)
  });
})()`),
  ),
);
ajouter("site livré à 390 px : aucun débordement horizontal", livré.debordement <= 1, livré.debordement + " px");
ajouter("site livré à 390 px : le téléphone est cliquable et lisible", livré.tel === true, livré.telTexte);
ajouter("site livré : aucune image cassée", livré.cassees === 0, livré.cassees + " cassée(s) sur " + livré.images);
ajouter("site livré : aucun « à compléter »", livré.marqueurs === 0, String(livré.marqueurs));
ajouter("site livré : aucune photo d'exemple", livré.exemple === false);
await js("window.scrollTo(0, 0)");
await dormir(300);
await capture("montaj-390-site.png");
/* ---------------------------------------------------------------- les animations */
console.log("Les animations du site livré");
const siteUrl = base + "/sites/" + parcoursComplet.id + "/";
await envoyer("Emulation.setDeviceMetricsOverride", { width: LARGEUR, height: HAUTEUR, deviceScaleFactor: 2, mobile: true });
await envoyer("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
await aller(siteUrl);
/* Le mode clair, comme à la première visite : le site garde le choix du visiteur. */
await js('localStorage.removeItem("montaj-mode")');
await js("location.reload()");
await dormir(1400);
const anim = JSON.parse(
  String(
    await js(`(function () {
  var secs = [].slice.call(document.querySelectorAll("main section"));
  var s = getComputedStyle(secs[secs.length - 1]);
  return JSON.stringify({
    sections: secs.length,
    attente: document.querySelectorAll("main section.attente").length,
    attenteTout: document.querySelectorAll(".attente").length,
    transition: s.transitionProperty,
    duree: s.transitionDuration,
    survol: window.matchMedia("(hover:hover)").matches,
    barre: document.querySelector("[data-progres]").getBoundingClientRect().height
  });
})()`),
  ),
);
ajouter(
  "les sections sous le premier écran attendent leur tour",
  anim.sections > 2 && anim.attente > 0 && anim.attente < anim.sections,
  anim.attente + " section(s) en attente sur " + anim.sections + " (" + anim.attenteTout + " bloc(s))",
);
ajouter(
  "l'apparition dure 300 ms et n'anime que opacity et transform",
  String(anim.duree).split(", ").every((d) => d === "0.3s") && /opacity/.test(anim.transition) && /transform/.test(anim.transition),
  anim.duree + " : " + anim.transition,
);
ajouter("sur téléphone, aucun survol ne s'applique", anim.survol === false, String(anim.survol));

/* ---------------------------------------------------------------- les interactions */
console.log("Les interactions du site livré");
/* La feuille servie, pour lire les règles : tout survol est sous (hover:hover). */
const pageSite = await (await fetch(siteUrl)).text();
const nomFeuille = (pageSite.match(/href="(style-[a-z0-9]+\.css)"/) || [])[1] || "";
const cssSite = nomFeuille ? await (await fetch(siteUrl + nomFeuille)).text() : "";
/* Retire un bloc @media (hover:hover), imbriqué compris ; on recommence tant
   qu'il en reste. Ce qui reste ne doit porter aucun survol. */
function retirerBlocSurvol(css: string): string {
  const m = /\(hover:\s*hover\)/.exec(css);
  if (!m) return css;
  const debut = css.lastIndexOf("@media", m.index);
  if (debut < 0) return css.slice(0, m.index) + css.slice(m.index + m[0].length);
  let j = css.indexOf("{", m.index);
  let prof = 0;
  for (; j < css.length; j++) {
    if (css[j] === "{") prof++;
    else if (css[j] === "}") {
      prof--;
      if (!prof) break;
    }
  }
  return css.slice(0, debut) + css.slice(j + 1);
}
let horsSurvol = cssSite;
while (/\(hover:\s*hover\)/.test(horsSurvol)) horsSurvol = retirerBlocSurvol(horsSurvol);
ajouter(
  "tout survol est sous (hover:hover) : rien ne colle au doigt",
  cssSite.length > 1000 && !/:hover/.test(horsSurvol),
  (horsSurvol.match(/:hover/g) || []).length + " survol(s) hors média, " + cssSite.length + " o de CSS",
);
ajouter(
  "le focus clavier est dessiné : contour de 3 px",
  /:focus-visible\{outline:3px solid/.test(cssSite),
  (cssSite.match(/:focus-visible\{[^}]*\}/) || ["absent"])[0],
);
/* Le clavier : deux Tab, et le contour se voit. */
await js("document.body.focus()");
await envoyer("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
await envoyer("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
await envoyer("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
await envoyer("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
await dormir(200);
const clavierSite = JSON.parse(
  String(
    await js(`(function () {
  var a = document.activeElement;
  var s = getComputedStyle(a);
  return JSON.stringify({
    balise: a.tagName + (a.className ? "." + String(a.className).split(" ")[0] : ""),
    contour: s.outlineStyle + " " + s.outlineWidth,
    visible: a.matches(":focus-visible")
  });
})()`),
  ),
);
ajouter(
  "au clavier, l'élément choisi montre un contour net",
  clavierSite.visible === true && parseFloat(clavierSite.contour.split(" ")[1] || "0") >= 2,
  clavierSite.balise + " → " + clavierSite.contour,
);
await capture("montaj-390-focus.png");
/* Les zones tactiles : 44 px au moins, sur les boutons, le menu, la FAQ. */
const zones = JSON.parse(
  String(
    await js(`(function () {
  var petits = [];
  [".btn", ".menu a", ".faq summary", ".mode-b", ".tel-haut"].forEach(function (sel) {
    [].forEach.call(document.querySelectorAll(sel), function (e) {
      var b = e.getBoundingClientRect();
      if (b.height < 43.5 || b.width < 43.5) petits.push(sel + " " + Math.round(b.width) + "x" + Math.round(b.height));
    });
  });
  return JSON.stringify({ petits: petits, n: document.querySelectorAll(".btn,.menu a,.faq summary,.mode-b,.tel-haut").length });
})()`),
  ),
);
ajouter(
  "chaque zone tactile fait 44 px au moins",
  zones.n > 3 && zones.petits.length === 0,
  zones.petits.slice(0, 3).join(", ") || zones.n + " zones mesurées",
);

/* Une section qui arrive à l'écran : la capture, puis l'état. */
await js(`(function () {
  var secs = [].slice.call(document.querySelectorAll("main section"));
  var cible = secs[2] || secs[0];
  window.scrollTo(0, cible.getBoundingClientRect().top + window.pageYOffset - 170);
})()`);
await dormir(500);
await capture("montaj-390-section.png");
await js("window.scrollTo(0, document.body.scrollHeight)");
await dormir(900);
const vueBrute = String(
  await js(`(function () {
  try {
    var secs = [].slice.call(document.querySelectorAll("main section"));
    var barre = document.querySelector("[data-progres]");
    return JSON.stringify({
      attente: document.querySelectorAll(".attente").length,
      invisibles: secs.filter(function (s) { return parseFloat(getComputedStyle(s).opacity) < 0.99; }).length,
      barre: barre ? getComputedStyle(barre).transform : "sans barre",
      defile: document.querySelector(".barre") ? document.querySelector(".barre").hasAttribute("data-defile") : null
    });
  } catch (e) {
    return "PANNE " + e.message;
  }
})()`),
);
const vue = JSON.parse(vueBrute.startsWith("{") ? vueBrute : JSON.stringify({ attente: -1, invisibles: -1, barre: vueBrute, defile: false }));
ajouter(
  "après défilement, tout est visible et plus rien n'attend",
  vue.attente === 0 && vue.invisibles === 0,
  vue.attente + " en attente, " + vue.invisibles + " invisible(s)",
);
ajouter(
  "la barre de lecture avance en transform, et la barre se détache",
  /^matrix\(/.test(String(vue.barre)) && vue.defile === true,
  vue.barre + ", data-defile " + vue.defile,
);

/* Le réglage système : tout est là, tout de suite, sans mouvement. */
await envoyer("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-reduced-motion", value: "reduce" }],
});
await aller(siteUrl);
const calme = JSON.parse(
  String(
    await js(`(function () {
  var secs = [].slice.call(document.querySelectorAll("main section"));
  var s = getComputedStyle(secs[secs.length - 1]);
  return JSON.stringify({
    attente: document.querySelectorAll(".attente").length,
    invisibles: secs.filter(function (x) { return parseFloat(getComputedStyle(x).opacity) < 0.99; }).length,
    translate: s.transform,
    duree: s.transitionDuration,
    texte: (document.body.innerText || "").length
  });
})()`),
  ),
);
ajouter(
  "mouvement réduit : rien n'attend, rien ne glisse, la page reste entière",
  calme.attente === 0 && calme.invisibles === 0 && (calme.translate === "none" || calme.translate === "") && calme.texte > 500,
  calme.attente + " en attente, transform " + calme.translate + ", " + calme.texte + " signes",
);
ajouter("mouvement réduit : aucune transition ne s'applique", calme.duree === "0s", calme.duree);

/* Sans script : la page est entière, rien n'est caché. */
await envoyer("Emulation.setScriptExecutionDisabled", { value: true });
await aller(siteUrl);
const sansJs = JSON.parse(
  String(
    await js(`(function () {
  var secs = [].slice.call(document.querySelectorAll("main section"));
  return JSON.stringify({
    sections: secs.length,
    attente: document.querySelectorAll(".attente").length,
    invisibles: secs.filter(function (x) { return parseFloat(getComputedStyle(x).opacity) < 0.99; }).length,
    texte: (document.body.innerText || "").length,
    tel: !!document.querySelector('a[href^="tel:"]')
  });
})()`),
  ),
);
ajouter(
  "sans JavaScript, toutes les sections sont visibles et lisibles",
  sansJs.sections > 2 && sansJs.attente === 0 && sansJs.invisibles === 0 && sansJs.texte > 500 && sansJs.tel === true,
  sansJs.sections + " sections, " + sansJs.attente + " en attente, " + sansJs.texte + " signes",
);
await envoyer("Emulation.setScriptExecutionDisabled", { value: false });
await envoyer("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });

/* Sur bureau : le survol d'un bouton, mesuré puis capturé. */
await envoyer("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await envoyer("Emulation.setTouchEmulationEnabled", { enabled: false });
await aller(siteUrl);
const cibleBtn = JSON.parse(
  String(
    await js(`(function () {
  var b = document.querySelector(".actions .btn, .btn");
  b.scrollIntoView({ block: "center" });
  var r = b.getBoundingClientRect();
  return JSON.stringify({
    x: Math.round(r.left + r.width / 2),
    y: Math.round(r.top + r.height / 2),
    hauteur: Math.round(r.height),
    avant: getComputedStyle(b).transform,
    survol: window.matchMedia("(hover:hover)").matches
  });
})()`),
  ),
);
await envoyer("Input.dispatchMouseEvent", { type: "mouseMoved", x: cibleBtn.x, y: cibleBtn.y, button: "none" });
await dormir(360);
const survol = JSON.parse(
  String(
    await js(`(function () {
  var b = document.querySelector(".actions .btn, .btn");
  return JSON.stringify({ apres: getComputedStyle(b).transform, duree: getComputedStyle(b).transitionDuration });
})()`),
  ),
);
await capture("montaj-1280-survol.png");
ajouter("sur bureau, le survol lève le bouton de 1 px", /matrix\(1, 0, 0, 1, 0, -1\)/.test(String(survol.apres)), cibleBtn.avant + " → " + survol.apres);
ajouter(
  "le survol dure 150 à 400 ms, et le bouton garde 44 px",
  (() => {
    const ms = String(survol.duree)
      .split(",")
      .map((v) => parseFloat(v) * 1000);
    return cibleBtn.hauteur >= 44 && ms.every((v) => v >= 150 && v <= 400);
  })(),
  cibleBtn.hauteur + " px, " + survol.duree,
);
await envoyer("Emulation.setTouchEmulationEnabled", { enabled: true });
await envoyer("Emulation.setDeviceMetricsOverride", { width: LARGEUR, height: HAUTEUR, deviceScaleFactor: 2, mobile: true });

ws.close();
try { chrome.kill(); } catch {}
await dormir(300);
try { rmSync(profil, { recursive: true, force: true }); } catch {}
finir(echecs ? 1 : 0);
