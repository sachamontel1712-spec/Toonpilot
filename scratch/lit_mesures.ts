// Lit livrables/mesures_rendu_a1_court_v6.csv et donne les chiffres réels.
import { readFileSync } from "node:fs";
const txt = readFileSync("C:/Montaj/livrables/mesures_rendu_a1_court_v6.csv", "utf8").trim().split("\n");
const head = txt[0].split(";");
const rows = txt.slice(1).map((l) => l.split(";"));
const noms = ["Léo", "Sara", "Marc"];
let frames = 0, conformes = 0, sous70 = 0;
const defauts: any[] = [];
const parScene: Record<string, { n: number; ok: number }> = {};
for (const r of rows) {
  frames++;
  const scene = r[2];
  const s = (parScene[scene] = parScene[scene] || { n: 0, ok: 0 });
  s.n++;
  let ok = true;
  let pire = 1;
  for (let i = 0; i < 3; i++) {
    const part = r[4 + i * 4];
    if (part === "" || part === undefined) continue;
    const v = Number(part);
    pire = Math.min(pire, v);
    if (v < 0.7) { ok = false; sous70++; defauts.push({ t: r[1], scene, nom: noms[i], part: v }); }
    else if (v < 0.9) { ok = false; defauts.push({ t: r[1], scene, nom: noms[i], part: v }); }
  }
  if (ok) { conformes++; s.ok++; }
}
console.log("images:", frames, "| conformes (chaque nommé >= 0,90):", conformes, "=", ((conformes / frames) * 100).toFixed(1) + " %");
console.log("images avec un nommé sous 0,70 :", sous70);
const parSc = Object.entries(parScene).map(([k, v]) => `${k}:${v.ok}/${v.n}`);
console.log("par décor :", parSc.join(" "));
const pires = defauts.slice().sort((a, b) => a.part - b.part).slice(0, 12);
console.log("12 pires :");
for (const d of pires) console.log(`  ${d.t} s ${d.scene} ${d.nom} ${d.part.toFixed(3)}`);
const sous90 = defauts.filter((d) => d.part >= 0.7).length;
console.log("mesures entre 0,70 et 0,90 :", sous90);
