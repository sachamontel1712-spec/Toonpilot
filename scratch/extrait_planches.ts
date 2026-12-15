// Planches EXTRAITES du MP4 rendu (décodé par le navigateur, aucune scène
// redessinée). usage : bun <ce fichier> <videoId> <t1,t2,...> <préfixe>
import { writeFileSync } from "node:fs";
const VID = process.argv[2];
const TS = String(process.argv[3] || "5.9,13.7,41").split(",").filter(Boolean).map(Number);
const OUT = String(process.argv[4] || "livrables/planches/a1v6");
const CDP = "http://127.0.0.1:" + (process.env.CDP_PORT || "9224");
const BASE = "http://127.0.0.1:4472";

const list: any = await (await fetch(`${CDP}/json/list`)).json();
const target = list.find((x: any) => x.type === "page" && x.url.includes("4472")) || list.find((x: any) => x.type === "page");
if (!target) throw new Error("pas d'onglet");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r as any; ws.onerror = j as any; });
let id = 0;
const pend = new Map<number, (v: any) => void>();
ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id && pend.has(m.id)) { pend.get(m.id)!(m); pend.delete(m.id); } };
const send = (method: string, params: any = {}) => new Promise<any>((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression: string) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
  return r.result?.result?.value;
};

const res = await ev(`(async () => {
  const v = document.createElement("video");
  v.muted = true; v.preload = "auto"; v.crossOrigin = "anonymous";
  v.src = ${JSON.stringify(BASE + "/media/" + VID + ".mp4")};
  await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error("video illisible")); });
  const out = [];
  for (const t of ${JSON.stringify(TS)}) {
    v.currentTime = t;
    await new Promise((r) => { v.onseeked = r; });
    await new Promise((r) => setTimeout(r, 120));
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    const small = document.createElement("canvas");
    small.width = 540; small.height = 960;
    small.getContext("2d").drawImage(c, 0, 0, 540, 960);
    out.push({ t, reel: +v.currentTime.toFixed(3), w: c.width, h: c.height, png: c.toDataURL("image/png"), jpg: small.toDataURL("image/jpeg", 0.85) });
  }
  return { duree: +v.duration.toFixed(2), out };
})()`);

console.log("durée du MP4 :", res.duree, "s");
for (const im of res.out) {
  const nom = `${OUT}_t${Math.round(im.t * 10)}`;
  writeFileSync(`${nom}.png`, Buffer.from(String(im.png).split(",")[1], "base64"));
  writeFileSync(`C:/tmp/${nom.split("/").pop()}.jpg`, Buffer.from(String(im.jpg).split(",")[1], "base64"));
  console.log(`image ${nom}.png (MP4 ${im.reel} s, ${im.w}x${im.h})`);
}
process.exit(0);
