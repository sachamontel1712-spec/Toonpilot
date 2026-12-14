/*
 * L'écran photo de l'app, à 390 px et à 1280 px : le rôle se choisit, l'ordre
 * se change, les boutons font 44 px, rien ne déborde.
 *
 * Un serveur local démarre sur un port libre avec un dossier de fiches
 * temporaire. Les trois photos sont fabriquées ici : aucune photo de client.
 * Usage : bun run niches/generateur/essais-photos-ecran.ts
 */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import zlib from "node:zlib";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..", "..");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const RENDUS = "C:/Users/SACHA.MONTEL/.config/freebuff-desktop/local-projects/b72262cf-c02b-4c00-bff6-d64a2a9911f7/rendus";
mkdirSync(RENDUS, { recursive: true });
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

let controles = 0;
let echecs = 0;
const ajouter = (id: string, ok: boolean, preuve = "") => {
  controles += 1;
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${id}${preuve ? " — " + preuve : ""}`);
};

/* ---------- un vrai PNG de bruit, comme une photo ---------- */
function png(largeur: number, hauteur: number, graine0 = 11): Uint8Array {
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
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      morceau("IHDR", ihdr),
      morceau("IDAT", zlib.deflateSync(Buffer.concat(lignes))),
      morceau("IEND", Buffer.alloc(0)),
    ]),
  );
}

/* ---------- la fiche d'essai : trois photos, aucun rôle choisi ---------- */
const FICHES = mkdtempSync(join(tmpdir(), "montaj-roles-app-"));
process.env.MONTAJ_CLIENTS_DIR = FICHES;
const clients = await import("../../server/clients.ts");
const client = clients.creerClient({ nom: "Commerce des rôles" });
for (const n of [1, 2, 3]) {
  clients.ajouterPhoto(client.id, {
    octets: png(420 + n * 10, 315),
    type: "image/png",
    alt: "Photo fabriquée numéro " + n,
    largeur: 420 + n * 10,
  });
}

/* ---------- le serveur ---------- */
const PORT = 15000 + Math.floor(Math.random() * 2000);
const base = `http://127.0.0.1:${PORT}`;
const enfant = Bun.spawn([process.execPath, "run", "server/index.ts"], {
  cwd: RACINE,
  env: { ...process.env, PORT: String(PORT), AUTOTOONS_PORT: "", MONTAJ_CLIENTS_DIR: FICHES, MONTAJ_TUNNEL_SIMULE: "1" },
  stdin: "ignore",
  stdout: "ignore",
  stderr: "ignore",
});
for (let i = 0; i < 100; i++) {
  try {
    const r = await fetch(base + "/api/sante");
    if (r.ok) break;
  } catch {}
  await dormir(200);
}

/* ---------- Chrome ---------- */
const portChrome = 9700 + Math.floor(Math.random() * 200);
const profil = mkdtempSync(join(tmpdir(), "montaj-chrome-"));
const chrome = Bun.spawn([
  CHROME,
  "--headless=new",
  "--disable-gpu",
  "--remote-debugging-port=" + portChrome,
  "--user-data-dir=" + profil,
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
  process.exit(1);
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
  if (r?.exceptionDetails) return "ERREUR " + String(r.exceptionDetails.exception?.description || "").slice(0, 160);
  return r?.result?.value;
};
const capture = async (nom: string) => {
  /* JPEG : la capture reste légère, et se regarde pareil. */
  const r = await envoyer("Page.captureScreenshot", { format: "jpeg", quality: 82 });
  if (r?.data) Bun.write(join(RENDUS, nom.replace(/\.png$/, ".jpg")), Buffer.from(r.data, "base64"));
};
await envoyer("Page.enable");
await envoyer("Runtime.enable");

/* ---------- l'écran photo, à 390 px ---------- */
const MESURE = `(function(){
  var zone = document.querySelector('[data-photos="photos"]');
  if (!zone) return JSON.stringify({ absente: true });
  var groupe = zone.closest("details[data-groupe]");
  if (groupe) groupe.open = true;
  var cartes = [].slice.call(zone.querySelectorAll("[data-photo-carte]"));
  var selects = [].slice.call(zone.querySelectorAll("[data-photo-role]"));
  var boutons = [].slice.call(zone.querySelectorAll("[data-photo-haut], [data-photo-bas]"));
  var hauteurs = boutons.map(function (b) { return Math.round(b.getBoundingClientRect().height); });
  var deborde = 0;
  cartes.forEach(function (c) { var r = c.getBoundingClientRect(); if (r.right > document.documentElement.clientWidth + 1) deborde++; });
  return JSON.stringify({
    cartes: cartes.length,
    selects: selects.length,
    options: selects.length ? selects[0].options.length : 0,
    libelles: selects.length ? [].slice.call(selects[0].options).map(function (o) { return o.textContent; }) : [],
    valeurs: selects.map(function (s) { return s.value; }),
    hauteurs: hauteurs,
    mini: hauteurs.length ? Math.min.apply(null, hauteurs) : 0,
    deborde: deborde,
    page: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
    notes: (zone.innerText || "").replace(/\\s+/g, " ").slice(0, 400),
  });
})()`;

const mesurer = async () => JSON.parse(String(await js(MESURE)));

for (const [largeur, hauteur, mobile, nom] of [
  [390, 844, true, "390"],
  [1280, 900, false, "1280"],
] as [number, number, boolean, string][]) {
  await envoyer("Emulation.setDeviceMetricsOverride", { width: largeur, height: hauteur, deviceScaleFactor: 2, mobile });
  await envoyer("Page.navigate", { url: base + "/#/clients?fiche=" + client.id });
  await dormir(2200);
  /* Le groupe se déplie d'abord, puis on cadre la zone photo. */
  await js(`(function(){
    var z = document.querySelector('[data-photos="photos"]');
    if (!z) return;
    var g = z.closest("details[data-groupe]"); if (g) g.open = true;
    z.scrollIntoView({ block: "start" });
  })()`);
  await dormir(500);
  const m = await mesurer();
  await js(`(function(){ var z = document.querySelector('[data-photos="photos"]'); if (z) z.scrollIntoView({ block: "start" }); })()`);
  await dormir(300);
  if (largeur === 390) {
    ajouter("390 px : trois photos, trois sélecteurs de rôle", m.cartes === 3 && m.selects === 3, m.cartes + " cartes, " + m.selects + " sélecteurs");
    ajouter("390 px : le sélecteur offre « À classer » et les six rôles", m.options === 7 && m.libelles[0] === "À classer", m.libelles.join(" / "));
    ajouter("390 px : les boutons montent et descendent font 44 px", m.mini >= 43.5, m.mini + " px");
    ajouter("390 px : aucune carte ne déborde", m.deborde === 0, m.deborde + " carte(s)");
    ajouter("390 px : la page ne glisse pas de côté", m.page <= 1, m.page + " px");
    ajouter("390 px : les photos sont « à classer » au départ", m.valeurs.join("") === "", m.valeurs.join(","));
    ajouter("390 px : l'app dit combien il reste à classer", /3 photos à classer/.test(m.notes), m.notes.slice(0, 90));
  }
  await capture(`montaj-roles-${nom}.png`);
}

/* ---------- choisir un rôle et monter la photo, à 390 px ---------- */
await envoyer("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await envoyer("Page.navigate", { url: base + "/#/clients?fiche=" + client.id });
await dormir(2200);
await js(`(function(){
  var zone = document.querySelector('[data-photos="photos"]');
  var groupe = zone.closest("details[data-groupe]"); if (groupe) groupe.open = true;
  var s = zone.querySelectorAll("[data-photo-role]")[2];
  s.value = "facade";
  s.dispatchEvent(new Event("change", { bubbles: true }));
})()`);
await dormir(1800);
const apresRole = await mesurer();
ajouter("un rôle choisi est gardé dans l'app", apresRole.valeurs[2] === "facade", apresRole.valeurs.join(","));
ajouter("l'app dit qu'il reste deux photos à classer", /2 photos à classer/.test(apresRole.notes), apresRole.notes.slice(0, 80));

/* La façade passe en tête du site, sans changer l'ordre de la fiche. */
const fiche = clients.lireClient(client.id)!;
const q = fiche.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos")!;
const roles = (q.valeur as any[]).map((p) => p.role);
ajouter("la fiche garde le rôle de chaque photo", JSON.stringify(roles) === JSON.stringify(["", "", "facade"]), roles.join(","));
const page = await (await fetch(base + "/sites/" + client.id + "/")).text();
const imgs = [...page.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
/* Le nom du fichier, sans le ?g=1 de la grande copie. */
/* Le nom du fichier, ramené à celui de la photo d'origine. Un PNG trop lourd
   devient un JPEG : l'extension peut donc changer. */
const nomImage = (u: string) =>
  (u.split("?")[0].split("/").pop() || "")
    .replace(/\.(jpg|png|webp)$/i, "")
    .replace(/-(grand|900)$/, "");
ajouter("le site met la façade en premier", imgs.length === 3 && imgs[0].includes("p_") && nomImage((q.valeur as any[])[2].src) === nomImage(imgs[0]), imgs.length + " images");

/* La photo principale demande sa grande copie. L'original fait 450 px : le
   serveur ne l'agrandit pas, et l'app le dit. */
ajouter("la photo principale a un vrai nom de fichier", /-grand\.(jpg|png|webp)$/.test(imgs[0]), imgs[0]);
ajouter("aucune adresse d'image ne porte de paramètre", !/<img [^>]*\?/.test(page), (/<img [^>]*\?/.test(page) ? "un paramètre traîne" : "aucun"));
const rep = await fetch(base + imgs[0]);
const octetsImage = new Uint8Array(await rep.arrayBuffer());
const servie = Math.round(Number((await new (Bun as any).Image(octetsImage).metadata()).width) || 0);
ajouter("sans agrandissement : la photo principale reste à 450 px", servie === 450, servie + " px servi");
const notePrincipale = await js(`(function(){
  var z = document.querySelector('[data-photos="photos"]'); if (!z) return "";
  var t = [].map.call(z.querySelectorAll("[data-photo-carte]"), function (c) { return c.textContent || ""; })
    .filter(function (x) { return /Photo principale du site/.test(x); })[0] || "";
  return t.replace(/\\s+/g, " ").trim().slice(0, 600);
})()`);
ajouter("l'app dit que la photo principale reste à sa taille", /450 px de large/.test(String(notePrincipale)), String(notePrincipale).slice(-90));

/* Deux photos sur le même rôle : la première sert, l'app le dit. */
await js(`(function(){
  var zone = document.querySelector('[data-photos="photos"]');
  var s = zone.querySelectorAll("[data-photo-role]")[0];
  s.value = "facade";
  s.dispatchEvent(new Event("change", { bubbles: true }));
})()`);
await dormir(1800);
const double = await mesurer();
ajouter("deux photos en façade : l'app le dit", /Deux photos en Façade : la première est utilisée/.test(double.notes), double.notes.slice(0, 120));
const pageDouble = await (await fetch(base + "/sites/" + client.id + "/")).text();
const imgsDouble = [...pageDouble.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
ajouter("le site ne garde qu'une photo par rôle", imgsDouble.length === 2, imgsDouble.length + " images");
await js(`(function(){ var z = document.querySelector('[data-photos="photos"]'); if (z) { var g = z.closest("details[data-groupe]"); if (g) g.open = true; z.scrollIntoView({ block: "start" }); } })()`);
await dormir(400);
await capture("montaj-roles-390-double.png");

/* Monter la dernière photo : l'ordre envoyé au serveur est celui de l'écran. */
const avantOrdre = (clients.lireClient(client.id)!.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos")!.valeur as any[]).map((p) => p.src);
await js(`(function(){
  var zone = document.querySelector('[data-photos="photos"]');
  var boutons = zone.querySelectorAll("[data-photo-haut]");
  boutons[boutons.length - 1].click();
})()`);
await dormir(1800);
const apresOrdre = (clients.lireClient(client.id)!.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos")!.valeur as any[]).map((p) => p.src);
ajouter("monter une photo change l'ordre de la fiche", apresOrdre[apresOrdre.length - 2] === avantOrdre[avantOrdre.length - 1], apresOrdre.length + " photos");
await js(`(function(){ var z = document.querySelector('[data-photos="photos"]'); if (z) { var g = z.closest("details[data-groupe]"); if (g) g.open = true; z.scrollIntoView({ block: "start" }); } })()`);
await dormir(400);
await capture("montaj-roles-390-ordre.png");

/* ---------- on range ---------- */
try {
  chrome.kill();
} catch {}
enfant.kill();
try {
  rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch {}
try {
  rmSync(FICHES, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch {}

console.log(`\n${controles} essais de l'écran photo, ${echecs} en échec.`);
process.exit(echecs ? 1 : 0);
