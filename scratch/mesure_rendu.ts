// Rendu a1_court_v6 avec mesure par image. Sortie : MP4 (upload local) +
// livrables/mesures_rendu_a1_court_v6.csv (1 ligne par image).
const BASE = "http://127.0.0.1:4472", CDP = "http://127.0.0.1:9224", VID = "v_mxm6s6s15vsp";
import { writeFileSync } from "node:fs";

Bun.spawnSync({
  cmd: ["powershell.exe", "-NoProfile", "-Command",
    "if(Test-Path 'C:/tmp/cp6'){Remove-Item -Recurse -Force 'C:/tmp/cp6'};New-Item -ItemType Directory -Force -Path 'C:/tmp/cp6'|Out-Null"],
});
Bun.spawn({
  cmd: ["C:/Program Files/Google/Chrome/Application/chrome.exe", "--headless=new",
    "--remote-debugging-port=9224", "--user-data-dir=C:/tmp/cp6", "--enable-unsafe-swiftshader",
    "--autoplay-policy=no-user-gesture-required", `${BASE}/`],
  stdout: "ignore", stderr: "ignore",
});
let t: any = null;
for (let i = 0; i < 40 && !t; i++) {
  await Bun.sleep(500);
  try {
    const l: any = await (await fetch(`${CDP}/json/list`)).json();
    t = l.find((x: any) => x.type === "page" && x.url.includes("4472"));
  } catch {}
}
if (!t) throw new Error("pas d onglet");
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r as any; ws.onerror = j as any; });
let id = 0;
const pend = new Map<number, (v: any) => void>();
ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id && pend.has(m.id)) { pend.get(m.id)!(m); pend.delete(m.id); } };
const send = (method: string, params: any = {}) => new Promise<any>((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await Bun.sleep(2000);

const expr = `(async () => {
  window.__mesureRendu = true;
  window.__mesures = [];
  const m = await import("/js/render.js");
  const st = await (await fetch("/api/state")).json();
  const v = st.videos.find((x) => x.id === ${JSON.stringify(VID)});
  const style = { ...((st.styles || []).find((s) => s.id === v.styleId) || {}), look: "roblox" };
  const t0 = Date.now();
  const r = await m.renderVideo({ video: v, style, settings: st.settings });
  const res = await fetch("/api/videos/" + v.id + "/file?ext=" + r.ext, { method: "POST", body: r.blob, headers: { "Content-Type": r.blob.type } });
  return { status: res.status, size: r.blob.size, durationMs: r.durationMs, ext: r.ext, renduMs: Date.now() - t0, lignes: window.__mesures.length, erreur: window.__mesureErreur || null };
})()`;
const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true, timeout: 3600000 });
const val = r.result?.result?.value;
console.log(JSON.stringify(val));

// les lignes de mesure
const rows: any[] = await (async () => {
  const out: any[] = [];
  for (let i = 0; ; i += 400) {
    const part = await send("Runtime.evaluate", {
      expression: `window.__mesures.slice(${i}, ${i + 400})`,
      returnByValue: true,
    });
    const v = part.result?.result?.value || [];
    out.push(...v);
    if (v.length < 400) break;
  }
  return out;
})();

const noms = ["Léo", "Sara", "Marc"];
const lignes: string[] = [
  "image;t_s;scene;geste;" + noms.map((n) => `${n}_part;${n}_dans_cadre;${n}_occlusion;${n}_tete_deg`).join(";"),
];
const vus = new Set<number>();
rows.forEach((r2: any, i) => {
  if (vus.has(r2.t)) return;
  vus.add(r2.t);
  const cellules: string[] = [];
  for (const n of noms) {
    const p = (r2.persos || []).find((z: any) => z.nom === n);
    cellules.push(
      p ? [p.part?.toFixed(3), p.dedans?.toFixed(3), p.occlusion?.toFixed(3), p.tete == null ? "" : p.tete.toFixed(1)].join(";")
        : ";;;;",
    );
  }
  lignes.push([i + 1, r2.t?.toFixed(3), r2.scene, r2.act, ...cellules].join(";"));
});
const csv = lignes.join("\n") + "\n";
writeFileSync("C:/Montaj/livrables/mesures_rendu_a1_court_v6.csv", csv);
console.log("csv:", lignes.length - 1, "lignes,", (csv.length / 1024).toFixed(0), "Ko");
process.exit(0);
