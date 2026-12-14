/**
 * niches/PREMIERE_FICHE.md : chaque bouton ou champ cité entre backticks doit
 * exister vraiment dans l'écran (clients.js, index.html), dans le modèle de
 * questions (modele.json) ou dans un message d'erreur (clients.ts, api-photo.ts,
 * moteur.js).
 */
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RACINE = join(import.meta.dir, "..", "..");
const doc = readFileSync(join(RACINE, "niches", "PREMIERE_FICHE.md"), "utf8");

const sources: [string, string][] = [
  ["web/js/views/clients.js", "web/js/views/clients.js"],
  ["web/index.html", "web/index.html"],
  ["niches/fiches/modele.json", "niches/fiches/modele.json"],
  ["server/clients.ts", "server/clients.ts"],
  ["niches/generateur/api-photo.ts", "niches/generateur/api-photo.ts"],
  ["niches/generateur/moteur.js", "niches/generateur/moteur.js"],
].map(([nom, rel]) => [nom, existsSync(join(RACINE, rel)) ? readFileSync(join(RACINE, rel), "utf8") : ""]);

/* La plus longue suite de mots du libellé qu'on retrouve mot pour mot. */
function trouve(libelle: string): { nom: string; extrait: string } | null {
  const mots = libelle.split(/\s+/).filter(Boolean);
  for (let n = mots.length; n >= 1; n--) {
    for (let i = 0; i + n <= mots.length; i++) {
      const seg = mots.slice(i, i + n).join(" ");
      for (const [nom, texte] of sources) {
        if (texte.includes(seg)) {
          const assez = seg.length >= Math.min(libelle.length, 12) || seg === libelle;
          if (assez) return { nom, extrait: seg };
        }
      }
    }
  }
  return null;
}

const jetons = [...doc.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
const vus = new Set<string>();
let total = 0;
let echecs = 0;
const lignes: string[] = [];
for (const j of jetons) {
  if (vus.has(j)) continue;
  vus.add(j);
  /* Les noms de fichiers et les valeurs courtes (Oui, Non, 12, 4,8:1…) ne
     sont pas des libellés d'écran. */
  if (/\.(md|css|js|ts|json|html|txt)$/.test(j) || j.startsWith("niches/")) continue;
  if (j.length < 8) continue;
  total++;
  const t = trouve(j);
  if (!t) echecs++;
  lignes.push("  " + (t ? "ok  " : "RATÉ") + " `" + j + "`" + (t ? " — " + t.nom + " : « " + t.extrait + " »" : " — introuvable dans l'écran"));
}
console.log(lignes.join("\n"));
console.log("\n" + total + " libellés de PREMIERE_FICHE.md vérifiés dans l'écran, " + echecs + " introuvable(s).");

/* --- Une seule page A4, mesurée en PDF Chrome ------------------------------ */
const inline = (s: string) =>
  s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/&lt;(\/?(?:code|strong))&gt;/g, "<$1>");
const corps: string[] = [];
const l = doc.split(/\r?\n/);
for (let i = 0; i < l.length; i++) {
  const t = l[i].trim();
  if (!t) continue;
  if (/^#{1,2}\s/.test(t)) {
    const niveau = t.startsWith("## ") ? 2 : 1;
    corps.push(`<h${niveau}>` + inline(t.replace(/^#+\s*/, "")) + `</h${niveau}>`);
  } else if (t.startsWith("|")) {
    const rangs: string[] = [];
    while (i < l.length && l[i].trim().startsWith("|")) {
      const r = l[i].trim();
      if (!/^\|[\s-:|]+\|$/.test(r)) rangs.push("<tr>" + r.split("|").slice(1, -1).map((c) => "<td>" + inline(c.trim()) + "</td>").join("") + "</tr>");
      i++;
    }
    i--;
    corps.push("<table>" + rangs.join("") + "</table>");
  } else {
    const para: string[] = [];
    while (i < l.length && l[i].trim() && !/^#{1,2}\s/.test(l[i].trim()) && !l[i].trim().startsWith("|")) {
      para.push(l[i].trim());
      i++;
    }
    i--;
    corps.push("<p>" + inline(para.join(" ")) + "</p>");
  }
}
const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Première fiche</title><style>
body{font:10.5px/1.4 system-ui,Arial,sans-serif;margin:0;color:#111}h1{font-size:17px;margin:0 0 6px}h2{font-size:12px;margin:10px 0 3px}p{margin:0 0 5px}code{font:10px ui-monospace,Consolas,monospace;background:#f1f1f1;padding:0 2px}table{border-collapse:collapse;width:100%;margin:0 0 6px;font-size:9.5px}td{border:1px solid #bbb;padding:2px 4px;vertical-align:top}@page{size:A4;margin:10mm}
</style></head><body>${corps.join("\n")}</body></html>`;
const dossier = mkdtempSync(join(tmpdir(), "montaj-doc-"));
const fichier = join(dossier, "premiere-fiche.html");
writeFileSync(fichier, page, "utf8");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const port = 9900 + Math.floor(Math.random() * 80);
const profil = join(dossier, "profil");
const chrome = Bun.spawn([CHROME, "--headless=new", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + profil, "about:blank"]);
let cible: any = null;
for (let i = 0; i < 80 && !cible; i++) {
  try {
    const liste: any = await (await fetch("http://127.0.0.1:" + port + "/json")).json();
    cible = liste.find((x: any) => x.type === "page");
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
await envoyer("Page.navigate", { url: "file:///" + fichier.replace(/\\/g, "/") });
await dormir(900);
const pdf = await envoyer("Page.printToPDF", { printBackground: false, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.39, marginBottom: 0.39, marginLeft: 0.39, marginRight: 0.39 });
const octets = pdf?.data ? Buffer.from(pdf.data, "base64") : Buffer.alloc(0);
const pages = (octets.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
const mesure = await envoyer("Runtime.evaluate", { returnByValue: true, expression: "Math.round(document.documentElement.scrollHeight)" });
try { chrome.kill(); } catch {}
try { rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
console.log("  " + (pages === 1 ? "ok  " : "RATÉ") + " PREMIERE_FICHE.md tient sur une A4 — PDF Chrome " + pages + " page(s), " + (mesure?.result?.value || "?") + " px de contenu, " + octets.length + " o");
if (pages !== 1) echecs++;
if (echecs) process.exit(1);
