// Planches d'une vidéo, sans enregistrer le MP4 : on dessine une image avec
// le vrai moteur (drawFrame), au même endroit que dans le film.
// usage : bun scratch/stills_a1.ts <videoId> <tag> <0.12,0.5,0.85>
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:4472";
const CDP = "http://127.0.0.1:9224";
const VID = process.argv[2] || "";
const TAG = process.argv[3] || "a1";
const FRACS = (process.argv[4] || "0.12,0.5,0.85").split(",").map(Number);
const SCENES = (process.argv[5] || "").split(",").filter(Boolean).map(Number);

const distribution = {
  heros: { nom: "Marcel", trait: "réparateur de vélos, bleu de travail et tablier", role: "heros" },
  secondaire: { nom: "Sami", trait: "ami du quartier, veste à capuche", role: "secondaire" },
  central: { nom: "Lila", trait: "petite voisine de neuf ans", role: "central" },
};

// 1. la distribution de la vidéo : celle du script importé. On ne la force
// que si elle manque (vieille vidéo).
const avant = await (await fetch(`${BASE}/api/videos/${VID}`)).json();
if (!avant.video?.distribution) {
  const patch = await fetch(`${BASE}/api/videos/${VID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify({ distribution }),
  });
  console.log("distribution posée:", patch.status);
} else {
  console.log("distribution du script:", JSON.stringify(avant.video.distribution));
}

// 2. un Chrome à nous, sur notre serveur de test
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const prof = "C:\\tmp\\chrome-prof-stills";
Bun.spawnSync({ cmd: ["powershell.exe", "-NoProfile", "-Command", `if (Test-Path '${prof}') { Remove-Item -Recurse -Force '${prof}' }; New-Item -ItemType Directory -Force -Path '${prof}' | Out-Null`] });
const child = Bun.spawn({
  cmd: [chrome, "--headless=new", "--remote-debugging-port=9224", `--user-data-dir=${prof}`, "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--window-size=1200,900", `${BASE}/`],
  stdout: "ignore",
  stderr: "ignore",
});

// 3. attendre le port CDP
let target: any = null;
for (let i = 0; i < 40 && !target; i++) {
  await Bun.sleep(500);
  try {
    const list = await (await fetch(`${CDP}/json/list`)).json();
    target = list.find((x: any) => x.type === "page" && x.url.includes("4472")) || list.find((x: any) => x.type === "page");
  } catch {}
}
if (!target) throw new Error("pas d'onglet Chrome");

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0;
const pending = new Map<number, (v: any) => void>();
ws.onmessage = (ev) => {
  const msg = JSON.parse(String(ev.data));
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)!(msg); pending.delete(msg.id); }
};
const send = (method: string, params: any = {}) => new Promise<any>((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await send("Page.enable");
await Bun.sleep(1500);

const evalJs = async (expression: string) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1500));
  return r.result?.result?.value;
};

const prep = await evalJs(`(async () => {
  const m = await import("/js/render.js");
  const s3 = await import("/js/scene3d.js");
  window.__m = m;
  window.__s3 = s3;
  const st = await (await fetch("/api/state")).json();
  const v = st.videos.find((x) => x.id === ${JSON.stringify(VID)});
  const style = { ...((st.styles || []).find((s) => s.id === v.styleId) || {}), look: "roblox" };
  const durs = await m.sceneDurations(v, 1);
  let acc = 0;
  const scenes = v.scenes.map((s, i) => { const dur = durs[i]; const o = { ...s, start: acc, dur }; acc += dur; return o; });
  window.__v = v; window.__st = st; window.__style = style;
  window.__tl = { scenes, total: acc, endStart: Math.max(0, acc - 2.4), durations: durs };
  return { total: +acc.toFixed(2), style: style && style.id, scenes: scenes.length, audio: v.scenes.filter((s) => s.audio).length };
})()`);
console.log("préparé:", JSON.stringify(prep));

mkdirSync("livrables/planches", { recursive: true });
for (const f of FRACS) {
  const out = await evalJs(`(async () => {
    const m = window.__m;
    const t = Math.max(0.6, window.__tl.total * ${f});
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1920;
    const g = c.getContext("2d");
    // Le vrai chemin du film : la scène 3D, puis l'habillage par-dessus.
    if (!window.__stage) window.__stage = window.__s3.createStage3D(1080, 1920, window.__style, window.__v, window.__tl);
    window.__stage.draw(t);
    g.drawImage(window.__stage.canvas, 0, 0, 1080, 1920);
    m.drawOverlay(g, 1080, 1920, window.__style, window.__v, window.__tl, { ...window.__st.settings, preview: true }, t);
    const small = document.createElement("canvas");
    small.width = 540; small.height = 960;
    const sg = small.getContext("2d");
    sg.drawImage(c, 0, 0, 540, 960);
    return { t: +t.toFixed(2), png: c.toDataURL("image/png"), jpg: small.toDataURL("image/jpeg", 0.8) };
  })()`);
  const b64 = String(out.png).split(",")[1];
  const name = `livrables/planches/${TAG}_t${Math.round(out.t)}.png`;
  writeFileSync(name, Buffer.from(b64, "base64"));
  writeFileSync(`/tmp/${TAG}_t${Math.round(out.t)}.jpg`, Buffer.from(String(out.jpg).split(",")[1], "base64"));
  console.log(name, "t=", out.t);
}
child.kill();
process.exit(0);
