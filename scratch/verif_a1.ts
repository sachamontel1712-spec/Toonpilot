// Vérifie les 18 scènes d'une vidéo sur 3 instants : revenant, cadrage.
// usage : bun scratch/verif_a1.ts <videoId>
import { writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:4472";
const CDP = "http://127.0.0.1:9224";
const VID = process.argv[2];

const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const prof = "C:\\tmp\\chrome-prof-verif";
Bun.spawnSync({ cmd: ["powershell.exe", "-NoProfile", "-Command", `if (Test-Path '${prof}') { Remove-Item -Recurse -Force '${prof}' }; New-Item -ItemType Directory -Force -Path '${prof}' | Out-Null`] });
Bun.spawn({ cmd: [chrome, "--headless=new", "--remote-debugging-port=9224", `--user-data-dir=${prof}`, "--enable-unsafe-swiftshader", "--window-size=1200,900", `${BASE}/`], stdout: "ignore", stderr: "ignore" });

let target: any = null;
for (let i = 0; i < 40 && !target; i++) {
  await Bun.sleep(500);
  try {
    const list = await (await fetch(`${CDP}/json/list`)).json();
    target = list.find((x: any) => x.type === "page" && x.url.includes("4472")) || list.find((x: any) => x.type === "page");
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0;
const pending = new Map<number, (v: any) => void>();
ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } };
const send = (method: string, params: any = {}) => new Promise<any>((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await Bun.sleep(1800);
const evalJs = async (expression: string) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1200));
  return r.result?.result?.value;
};

const MODE_TRACE = process.argv[3] || "";
const rapport = await evalJs(`(async () => {
  const MODE_TRACE = ${JSON.stringify(process.argv[3] || "")};
  const m = await import("/js/render.js");
  const s3 = await import("/js/scene3d.js");
  const casting = await import("/js/casting.js");
  const st = await (await fetch("/api/state")).json();
  const v = st.videos.find((x) => x.id === ${JSON.stringify(VID)});
  const style = { ...((st.styles || []).find((s) => s.id === v.styleId) || {}), look: "roblox" };
  const durs = await m.sceneDurations(v, 1);
  let acc = 0;
  const scenes = v.scenes.map((s, i) => { const dur = durs[i]; const o = { ...s, start: acc, dur }; acc += dur; return o; });
  const tl = { scenes, total: acc, endStart: Math.max(0, acc - 2.4) };
  let stage;
  try { stage = s3.createStage3D(1080, 1920, style, v, tl); }
  catch (e) { return { erreur: "scène 3D : " + (e && e.message) }; }
  // Mode trace : deux instants seulement, avec le maillage mesuré.
  if (MODE_TRACE === "trace") {
    const out = [];
    for (const tt of [54, 11]) {
      stage.draw(tt);
      out.push({ t: tt, v: stage.verifier() });
    }
    return { trace: out, distribution: v.distribution };
  }
  const lignes = [];
  for (let i = 0; i < scenes.length; i++) {
    const cast = casting.castDeScene(scenes[i], v.distribution);
    const nommes = [cast.heros, cast.secondaire, cast.central].filter(Boolean).map((p) => p.nom);
    let rev = null, cad = [], invites = 0, brasDebut = null, brasMilieu = null;
    const bras0 = {};
    const bras1 = {};
    for (let j = 0; j < 3; j++) {
      const t = scenes[i].start + Math.min(scenes[i].dur - 0.1, scenes[i].dur * (0.15 + 0.35 * j));
      stage.draw(t);
      const r = stage.verifier();
      if (!r) continue;
      for (const p of r.persos) {
        if (!p.visible) continue;
        if (j === 0) bras0[p.nom] = p.bras;
        if (j === 1) bras1[p.nom] = p.bras;
      }
      for (const p of r.persos) {
        if (p.role === "invite" && p.visible) invites = Math.max(invites, 1);
        if (!p.visible) continue;
        if (casting.nomCite(scenes[i].narration, p.nom)) cad.push({ nom: p.nom, dedans: p.dedans });
        if (p.role === "central" && p.nom === v.distribution.central.nom) {
          rev = { vis: p.visible, op: p.opacite, teinte: p.teinte };
        }
      }
    }
    const marcNomme = casting.nomCite(scenes[i].narration, v.distribution.central.nom);
    const revOk = !marcNomme ? null : !!(rev && rev.vis && rev.op <= 0.75 && rev.teinte !== null && rev.teinte >= 190 && rev.teinte <= 250);
    const cadOk = nommes.length === 0 ? null : cad.length > 0 && cad.every((c) => c.dedans >= 0.9);
    // Mesure du geste : écart d'angle des bras entre le début et le milieu.
    const VERBES_NETS = new Set(["frapper", "donner", "pousser", "appeler", "montrer", "tendre"]);
    const gesteNet = VERBES_NETS.has(String(scenes[i].action || ""));
    // Le geste peut être joué par n'importe quel nommé : on prend le plus
    // grand écart d'angle parmi les personnages présents.
    for (const nom of Object.keys(bras0)) {
      if (bras1[nom] === undefined) continue;
      const d = Math.abs(bras1[nom] - bras0[nom]);
      if (brasDebut === null || d > brasDebut) {
        brasDebut = bras0[nom];
        brasMilieu = bras1[nom];
      }
    }
    const ecart = brasDebut !== null && brasMilieu !== null ? +Math.abs(brasMilieu - brasDebut).toFixed(1) : null;
    const gesteOk = gesteNet ? (ecart !== null && ecart >= 30) : null;
    lignes.push({ scene: i + 1, lieu: scenes[i].lieu || "", act: scenes[i].action || "", nommes: nommes.join("+"), rev: revOk, revInfo: rev, cad: cadOk, cadInfo: cad, invites, brasDebut, brasMilieu, ecart, gesteOk });
  }
  const avec = lignes.filter((l) => l.rev !== null);
  const avecCad = lignes.filter((l) => l.cad !== null);
  return {
    scenes: lignes.length,
    revenant: { scènes: avec.length, conformes: avec.filter((l) => l.rev).length, taux: avec.length ? Math.round((100 * avec.filter((l) => l.rev).length) / avec.length) : 0 },
    cadrage: { scènes: avecCad.length, conformes: avecCad.filter((l) => l.cad).length, taux: avecCad.length ? Math.round((100 * avecCad.filter((l) => l.cad).length) / avecCad.length) : 0 },
    geste: {
      scènes: lignes.filter((l) => l.gesteOk !== null).length,
      conformes: lignes.filter((l) => l.gesteOk === true).length,
      taux: (() => { const n = lignes.filter((l) => l.gesteOk !== null); return n.length ? Math.round((100 * n.filter((l) => l.gesteOk).length) / n.length) : 0; })(),
      sousSeuil: lignes.filter((l) => l.gesteOk === false).map((l) => l.scene),
    },
    lignes,
  };
})()`);

console.log(JSON.stringify(rapport, null, 1).slice(0, 7000));
writeFileSync("C:/tmp/verif.json", JSON.stringify(rapport, null, 1));
process.exit(0);
