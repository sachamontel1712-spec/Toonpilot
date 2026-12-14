// Mesure honnête du cadrage : silhouette (tous les sommets projetés), découpe au cadre,
// masque de pixels pour l occlusion, angle de tête, recouvrement des corps.
// usage : bun scratch/mesure_cadrage.ts <videoId> balayage|stills|boites [t1,t2] [dossierImages]
// Mesures du film A1 avec la nouvelle mesure (silhouette + occlusion).
// usage : bun <ce fichier> <videoId> balayage|stills|boites [arg] [sortie]
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:4472";
const CDP = "http://127.0.0.1:9224";
const VID = process.argv[2] || "";
const MODE = process.argv[3] || "balayage";
const ARG = process.argv[4] || "";
const OUT = process.argv[5] || "livrables/planches/a1m";

const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const prof = "C:/tmp/chrome-mesure2";
Bun.spawnSync({ cmd: ["powershell.exe", "-NoProfile", "-Command", `if (Test-Path '${prof}') { Remove-Item -Recurse -Force '${prof}' }; New-Item -ItemType Directory -Force -Path '${prof}' | Out-Null`] });
const child = Bun.spawn({
  cmd: [chrome, "--headless=new", "--remote-debugging-port=9224", `--user-data-dir=${prof}`, "--enable-unsafe-swiftshader", "--window-size=1200,900", `${BASE}/`],
  stdout: "ignore",
  stderr: "ignore",
});
let target: any = null;
for (let i = 0; i < 40 && !target; i++) {
  await Bun.sleep(500);
  try {
    const list: any = await (await fetch(`${CDP}/json/list`)).json();
    target = list.find((x: any) => x.type === "page" && x.url.includes("4472")) || list.find((x: any) => x.type === "page");
  } catch {}
}
if (!target) throw new Error("pas d'onglet Chrome");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r as any; ws.onerror = j as any; });
let id = 0;
const pend = new Map<number, (v: any) => void>();
ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id && pend.has(m.id)) { pend.get(m.id)!(m); pend.delete(m.id); } };
const send = (method: string, params: any = {}) => new Promise<any>((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await Bun.sleep(1500);
const evalJs = async (expression: string) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1500));
  return r.result?.result?.value;
};

await evalJs(`(() => {
  const W = 1080, H = 1920;
  window.__W = W; window.__H = H;
  window.__cf = document.createElement("canvas"); window.__cf.width = W; window.__cf.height = H;
  window.__gf = window.__cf.getContext("2d");
  window.__cs = document.createElement("canvas"); window.__cs.width = 540; window.__cs.height = 960;
  window.__gs = window.__cs.getContext("2d");
  window.__imgs = [];
  window.__init = async (vid) => {
    const m = await import("/js/render.js");
    const s3 = await import("/js/scene3d.js");
    const casting = await import("/js/casting.js");
    const st = await (await fetch("/api/state")).json();
    const v = st.videos.find((x) => x.id === vid);
    const style = { ...((st.styles || []).find((s) => s.id === v.styleId) || {}), look: "roblox" };
    const durs = await m.sceneDurations(v, 1);
    let acc = 0;
    const scenes = v.scenes.map((s, i) => { const dur = durs[i]; const o = { ...s, start: acc, dur }; acc += dur; return o; });
    const tl = { scenes, total: acc, endStart: Math.max(0, acc - 2.4) };
    window.__m = m; window.__v = v; window.__st = st; window.__style = style; window.__tl = tl;
    window.__casting = casting;
    window.__stage = s3.createStage3D(W, H, style, v, tl);
    return { total: +acc.toFixed(2), scenes: scenes.map((s) => ({ act: s.action, t0: +s.start.toFixed(2), dur: +s.dur.toFixed(2) })), distribution: v.distribution || null };
  };
  window.__draw = (t, plein) => {
    const stage = window.__stage;
    stage.draw(t);
    const ver = stage.verifier();
    let mot = null;
    if (plein) {
      window.__gf.clearRect(0, 0, W, H);
      window.__gf.drawImage(stage.canvas, 0, 0, W, H);
      window.__motAffiche = null;
      window.__m.drawOverlay(window.__gf, W, H, window.__style, window.__v, window.__tl, { ...window.__st.settings, preview: true }, t);
      mot = window.__motAffiche || null;
      window.__gs.drawImage(window.__cf, 0, 0, 540, 960);
    }
    return { ver, last: stage.last, mot };
  };
  // Dessine les boîtes et les silhouettes mesurées, avec la part visible.
  window.__boites = (t) => {
    const r = window.__draw(t, true);
    const g = window.__gf;
    for (const p of (r.ver && r.ver.persos) || []) {
      if (!p.visible || !p.px) continue;
      const coul = p.role === "central" ? "#39a7ff" : p.role === "secondaire" ? "#ffd23f" : "#7dff8a";
      g.save();
      g.lineWidth = 6;
      g.strokeStyle = coul;
      g.strokeRect(p.px.x0, p.px.y0, p.px.x1 - p.px.x0, p.px.y1 - p.px.y0);
      if (p.contour && p.contour.length > 2) {
        g.beginPath();
        p.contour.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
        g.closePath();
        g.strokeStyle = "rgba(255,255,255,0.85)";
        g.lineWidth = 2;
        g.stroke();
      }
      g.fillStyle = coul;
      g.font = "bold 34px sans-serif";
      g.fillText(p.nom + " " + Math.round(p.part * 100) + "%", p.px.x0 + 8, Math.max(40, p.px.y0 - 10));
      if (p.tete) { g.strokeStyle = "#ff5ea8"; g.lineWidth = 3; g.strokeRect(p.tete.x0, p.tete.y0, p.tete.x1 - p.tete.x0, p.tete.y1 - p.tete.y0); }
      g.restore();
    }
    g.fillStyle = "rgba(0,0,0,0.6)";
    g.fillRect(0, 0, 420, 56);
    g.fillStyle = "#fff";
    g.font = "bold 34px sans-serif";
    g.fillText("t = " + t.toFixed(2) + " s", 12, 40);
    window.__gs.drawImage(window.__cf, 0, 0, 540, 960);
    return r;
  };
  window.__save = (tag) => { window.__imgs.push({ tag, png: window.__cf.toDataURL("image/png"), jpg: window.__cs.toDataURL("image/jpeg", 0.84) }); };
  return "pret";
})()`);

const info = await evalJs(`window.__init(${JSON.stringify(VID)})`);
console.log("INIT", JSON.stringify({ total: info.total, distribution: info.distribution }));

const ecrit = (imgs: any[]) => {
  for (const im of imgs) {
    const nom = `${OUT}_${im.tag}`;
    writeFileSync(`${nom}.png`, Buffer.from(String(im.png).split(",")[1], "base64"));
    writeFileSync(`C:/tmp/${nom.split("/").pop()}.jpg`, Buffer.from(String(im.jpg).split(",")[1], "base64"));
    console.log("image", `${nom}.png`);
  }
};

let resultat: any = null;

if (MODE === "stills" || MODE === "boites") {
  const ts = ARG.split(",").filter(Boolean).map(Number);
  const imgs: any[] = [];
  const out: any[] = [];
  for (const t of ts) {
    const r = await evalJs(`(() => { const r = window.__${MODE === "boites" ? "boites" : "draw"}(${t}${MODE === "boites" ? "" : ", true"}); window.__save("t" + Math.round(${t} * 10)); return r; })()`);
    out.push({ t, kind: r.last?.kind, act: r.last?.act, mot: r.mot, persos: (r.ver?.persos || []).map((p: any) => ({ nom: p.nom, role: p.role, visible: p.visible, dedans: p.dedans, occlusion: p.occlusion, part: p.part, angleTete: p.angleTete, px: p.px, tete: p.tete, bras: p.bras, aire: p.aire, pixels: p.pixels })) });
  }
  ecrit(await evalJs(`window.__imgs.splice(0, window.__imgs.length)`));
  resultat = { mode: MODE, out };
}

if (MODE === "balayage") {
  const rows = await evalJs(`(async () => {
    const stage = window.__stage, tl = window.__tl, W = window.__W, H = window.__H;
    const cast = window.__casting;
    const nomsParScene = tl.scenes.map((s) => {
      const c = cast.castDeScene(s, window.__v.distribution);
      return [c.heros, c.secondaire, c.central].filter(Boolean).map((p) => p.nom);
    });
    const rows = [];
    for (let t = 0.6; t <= tl.total - 0.2; t += 0.5) {
      const r = window.__draw(t, true);
      const idx = Math.max(0, tl.scenes.findIndex((s, i) => t >= s.start && (i === tl.scenes.length - 1 || t < tl.scenes[i + 1].start)));
      const nommes = nomsParScene[idx] || [];
      const persos = ((r.ver && r.ver.persos) || []).map((p) => {
        let chevauche = 0;
        if (r.mot && p.tete) {
          const ix = Math.max(0, Math.min(p.tete.x1, r.mot.x1) - Math.max(p.tete.x0, r.mot.x0));
          const iy = Math.max(0, Math.min(p.tete.y1, r.mot.y1) - Math.max(p.tete.y0, r.mot.y0));
          chevauche = ix * iy;
        }
        return { nom: p.nom, role: p.role, visible: p.visible, dedans: p.dedans, occlusion: p.occlusion, part: p.part, angleTete: p.angleTete, px: p.px, tete: p.tete, chevauche };
      });
      // recouvrement entre boîtes de corps (aire de l'intersection / plus petite)
      const vis = persos.filter((p) => p.visible && p.px);
      let recouvrementMax = 0, paire = null;
      for (let i = 0; i < vis.length; i++) for (let k = i + 1; k < vis.length; k++) {
        const a = vis[i].px, b = vis[k].px;
        const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
        const iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
        const inter = ix * iy;
        const minA = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
        const k2 = minA > 0 ? inter / minA : 0;
        if (k2 > recouvrementMax) { recouvrementMax = k2; paire = vis[i].nom + "+" + vis[k].nom; }
      }
      const nommesVis = persos.filter((p) => p.visible && nommes.includes(p.nom));
      rows.push({
        t: +t.toFixed(1), scene: idx + 1, act: r.last && r.last.act || "", kind: r.last && r.last.kind || "",
        nommes, persos, recouvrement: +recouvrementMax.toFixed(3), paire,
        mot: r.mot ? { mot: r.mot.mot, y0: r.mot.y0, y1: r.mot.y1, x0: r.mot.x0, x1: r.mot.x1 } : null,
      });
    }
    return rows;
  })()`);
  resultat = { mode: MODE, total: info.total, rows };
}

writeFileSync(`C:/tmp/mesure2_${MODE}.json`, JSON.stringify(resultat));
console.log("RESUME", JSON.stringify(resultat.mode === "balayage"
  ? { rows: resultat.rows.length }
  : resultat.out.map((o: any) => ({ t: o.t, kind: o.kind, act: o.act, persos: o.persos.filter((p: any) => p.visible).map((p: any) => `${p.nom}:d${p.dedans}:o${p.occlusion}:p${p.part}:t${p.angleTete}`) }))));
child.kill();
process.exit(0);
