// Analyse du balayage avec la mesure honnête.
import { readFileSync } from "node:fs";
const j = JSON.parse(readFileSync("C:/tmp/mesure2_balayage.json", "utf8"));
const rows = j.rows as any[];
console.log("instants:", rows.length, "total:", j.total);

const nommesVis = (r: any) => r.persos.filter((p: any) => p.visible && r.nommes.includes(p.nom));

// ---- H2 : part visible de chaque nommé
const defauts: any[] = [];
for (const r of rows) {
  for (const p of nommesVis(r)) {
    if (p.part < 0.9) defauts.push({ t: r.t, scene: r.scene, nom: p.nom, part: p.part, cadrage: p.dedans, occ: p.occlusion });
  }
}
const instantsDefaut = new Set(defauts.map((d) => d.t)).size;
console.log("\nH2 nommés sous 0,90 :", defauts.length, "mesures sur", rows.length, "instants ;", instantsDefaut, "instants concernés");
const pires = defauts.slice().sort((a, b) => a.part - b.part).slice(0, 10);
console.log("10 pires :");
for (const d of pires) console.log(`  t ${d.t} sc ${d.scene} ${d.nom} part=${d.part} cadrage=${d.cadrage} occlusion=${d.occ}`);
console.log("sous 0,70 :", defauts.filter((d) => d.part < 0.7).length);
const ok = rows.filter((r) => nommesVis(r).every((p: any) => p.part >= 0.9)).length;
console.log("conformité instants :", ok + "/" + rows.length, "=", ((ok / rows.length) * 100).toFixed(1) + " %");

// par scène
const parScene: Record<number, { n: number; ok: number }> = {};
for (const r of rows) {
  const s = (parScene[r.scene] = parScene[r.scene] || { n: 0, ok: 0 });
  s.n++;
  if (nommesVis(r).every((p: any) => p.part >= 0.9)) s.ok++;
}
console.log("\nH2 par scène :", Object.entries(parScene).map(([k, v]) => `${k}:${v.ok}/${v.n}`).join(" "));

// ---- H3 : tête inclinée et corps qui se traversent
const teteFort = rows.filter((r) => r.persos.some((p: any) => p.visible && p.angleTete !== null && p.angleTete > 30));
console.log("\nH3 têtes à plus de 30° :", teteFort.length, "instants");
const parActe: Record<string, number> = {};
for (const r of teteFort) parActe[r.act] = (parActe[r.act] || 0) + 1;
console.log("  par verbe :", JSON.stringify(parActe));
const rec = rows.filter((r) => r.recouvrement > 0.2);
console.log("H3 recouvrement > 20 % :", rec.length, "instants");
for (const r of rec.slice(0, 12)) console.log(`  t ${r.t} sc ${r.scene} ${r.paire} ${(r.recouvrement * 100).toFixed(0)} %`);

// ---- H4 : le revenant masqué
const marc = rows.filter((r) => r.nommes.includes("Marc"));
const marcBas = marc.filter((r) => {
  const m = r.persos.find((p: any) => p.nom === "Marc" && p.visible);
  return !m || m.part < 0.7;
});
console.log("\nH4 scènes avec Marc nommé :", marc.length, "instants ; sous 70 % :", marcBas.length);
for (const r of marcBas.slice(0, 10)) {
  const m = r.persos.find((p: any) => p.nom === "Marc");
  console.log(`  t ${r.t} sc ${r.scene} ${m ? `part=${m.part} occ=${m.occlusion}` : "absent"}`);
}

// ---- H5 : sous-titres
const chev = rows.filter((r) => r.mot && r.persos.some((p: any) => p.visible && p.chevauche > 0));
console.log("\nSous-titres sur un visage :", chev.length, "instants");
