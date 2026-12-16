/**
 * La feuille d'entretien, sur le papier : les dix questions de
 * niches/ENTRETIEN_1PAGE.md, rendues par le même mécanisme que la feuille
 * d'appel (feuille-page.ts), puis mesurées dans Chrome en mode impression.
 *
 * Une seule A4, noir et blanc, une ligne pour écrire sous chaque question.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { htmlFeuille } from "./feuille-page";

const RACINE = join(import.meta.dir, "..");
const SORTIE = join(RACINE, "rendez-vous", "entretien.html");
const A4 = 1123; /* 297 mm à 96 dpi, marges de 8 mm comprises */

const QUESTIONS: [string, string][] = [
  ["1", "Raconte-moi la dernière fois où tu as perdu du temps sur ta communication (horaires, tarifs, photos, message à un client)."],
  ["2", "Qui te pose le plus souvent les mêmes questions, et comment y réponds-tu ?"],
  ["3", "Quand un client cherche tes horaires ou tes tarifs en ligne, qu'est-ce qu'il trouve, et qui met la fiche à jour ?"],
  ["4", "Si tu devais supprimer une seule tâche de ta semaine, laquelle, et pourquoi ?"],
  ["5", "Combien te coûte cette tâche en temps, et par semaine ?"],
  ["6", "Qu'est-ce qui manque pour que la page d'exemple te ressemble ?"],
  ["7", "Qu'est-ce qui se voit, se goûte ou se mesure chez toi et n'est écrit nulle part ?"],
  ["8", "Quelles photos pourraient montrer le métier, et qui les prendrait ?"],
  ["9", "Qui d'autre devrait relire la page avant qu'elle serve (salarié, conjoint) ?"],
  ["10", "Si la page existait demain, à quoi te servirait-elle en premier ?"],
];

const blocs = [
  '      <section class="bloc" data-bloc="questions">',
  "        <h2>Les dix questions</h2>",
  '        <p class="quand">Dans l\'ordre. On note les mots du commerçant, pas les siens.</p>',
  ...QUESTIONS.map(
    ([n, q]) =>
      `        <div class="q"><div class="int"><label><b>${n}.</b> ${q}</label></div><div class="ligne double"></div></div>`,
  ),
  "      </section>",
  '      <section class="bloc" data-bloc="entree">',
  "        <h2>La phrase d'entrée</h2>",
  '        <p class="quand">À dire telle quelle. Aucune promesse, aucun prix, aucune démonstration avant la question 6.</p>',
  '        <p class="modele">« Bonjour, je prépare un petit service, je ne vends rien aujourd\'hui. J\'ai quinze minutes pour comprendre comment vous travaillez. Je note, je vous remercie, et je vous laisse. »</p>',
  "      </section>",
  '      <section class="bloc" data-bloc="noter">',
  "        <h2>Ce qu'il faut noter</h2>",
  '        <p class="quand">Les mots du commerçant, pas les miens. Ce qui se voit, se goûte, se mesure. Ce qui manque à la page.</p>',
  "      </section>",
].join("\n");

const html = htmlFeuille({
  titre: "Entretien commerçant",
  sous: "Dix questions, quinze minutes, une page. On note, on remercie, on part.",
  blocs,
  pied: "Montaj Niches — feuille d'entretien. Aucun prix annoncé pendant l'entretien.",
  seo: false,
});

await Bun.write(SORTIE, html);

/* La mesure : Chrome en mode impression, puis un PDF dont on compte les pages. */
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const port = 9800 + Math.floor(Math.random() * 90);
const profil = mkdtempSync(join(tmpdir(), "montaj-feuille-"));
const chrome = Bun.spawn([CHROME, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + profil, "about:blank"]);
let cible: any = null;
for (let i = 0; i < 80 && !cible; i++) {
  try {
    const l: any = await (await fetch("http://127.0.0.1:" + port + "/json")).json();
    cible = l.find((x: any) => x.type === "page");
  } catch {}
  await dormir(250);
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
await envoyer("Page.enable");
await envoyer("Runtime.enable");
await envoyer("Emulation.setEmulatedMedia", { media: "print" });
await envoyer("Page.navigate", { url: "file:///" + SORTIE.replace(/\\/g, "/") });
await dormir(1200);
const mesure = await envoyer("Runtime.evaluate", {
  returnByValue: true,
  expression: `(function(){
    var q = document.querySelectorAll(".bloc .q").length;
    var notes = document.querySelectorAll("[data-notes-libres] li").length;
    return JSON.stringify({ questions: q, notes: notes, hauteur: Math.round(document.documentElement.scrollHeight) });
  })()`,
});
const pdf = await envoyer("Page.printToPDF", { printBackground: false, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.31, marginBottom: 0.31, marginLeft: 0.31, marginRight: 0.31 });
const octets = pdf?.data ? Buffer.from(pdf.data, "base64") : Buffer.alloc(0);
const pages = (octets.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
try { chrome.kill(); } catch {}
try { rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}

const m = JSON.parse(mesure?.result?.value || "{}");
const controles: [string, boolean, string][] = [
  ["dix questions sur la feuille", m.questions === 10, m.questions + " question(s)"],
  ["encadré des notes libres", m.notes === 6, m.notes + " ligne(s)"],
  ["contenu sous la hauteur d'une A4", m.hauteur <= A4, m.hauteur + " px pour " + A4 + " px"],
  ["PDF Chrome sur une seule page", pages === 1, pages + " page(s), " + octets.length + " o"],
];
let echecs = 0;
for (const [nom, ok, detail] of controles) {
  if (!ok) echecs++;
  console.log("  " + (ok ? "ok  " : "RATÉ") + " " + nom + " — " + detail);
}
console.log("\n" + controles.length + " contrôles de la feuille d'entretien, " + echecs + " en échec.");
if (echecs) process.exit(1);
