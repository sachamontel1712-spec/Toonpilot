/**
 * Contrôle automatique après génération / import / voix / rendu.
 *
 * Usage :
 *   bun outils/controle_essai_bout_en_bout.ts [id_video]
 *   VID=v_xxx bun outils/controle_essai_bout_en_bout.ts
 *
 * Sans identifiant : prend la première vidéo de l'état (la plus récente).
 * Aucun appel IA, aucune voix, aucune clé : lit /api/state et /media, puis
 * dessine la timeline dans un Chrome headless local pour mesurer le cadre.
 *
 * Mode essai de style (série 32) : `--essai` ou ESSAI_STYLE=1 (ou vidéo
 * importée avec essaiStyle=true). La fenêtre de mots est alors IGNORÉE avec
 * un avertissement visible, jamais en silence ; les autres contrôles restent
 * bloquants.
 *
 * Contrôles :
 *   - prénoms : plafond GLOBAL 10 / 6 / 4 (voix + sous-titres + titres, ≈ 90 s, au prorata) ;
 *   - vitesse de lecture : ≤ 1,05 (plafond ferme) ;
 *   - mots : fenêtre de la voix choisie (Edge 362-396 ; ElevenLabs 225-250) ;
 *   - lieux et objets : tous dans le catalogue fermé ;
 *   - un personnage par plan (exactement 1 visible à chaque instant, hors
 *     insert sur l'objet et foule à ≥ 5 figurants, séries 32+) ;
 *   - dans_cadre_id >= 0,98 partout ;
 *   - 0 bande hors décor (pct_hors_decor = 0 partout).
 */
import { plafondPrenoms } from "../server/relecture";
import { compterMots, rythmeDepuisVoix } from "../server/agents";
import { estDecorCatalogue, estObjetCatalogue } from "../server/catalogue";
import { VITESSE_MAX, controleVitesse, vitesseLue } from "../server/vitesse";

const BASE = process.env.BASE || "http://127.0.0.1:4472";
const CDP_PORT = process.env.CDP_PORT || "9298";
const CDP = "http://127.0.0.1:" + CDP_PORT;
const PAS = Number(process.env.PAS || 0.2);
const W = 1080, H = 1920;
const ESSAI_ARG = process.argv.includes("--essai") || process.env.ESSAI_STYLE === "1";
const arg = process.argv.slice(2).find((a) => !a.startsWith("-")) || process.env.VID || "";

const st: any = await (await fetch(BASE + "/api/state", { cache: "no-store" })).json();
const video = arg ? (st.videos || []).find((v: any) => v.id === arg) : (st.videos || []).find((v: any) => (v.scenes || []).length);
if (!video) {
  console.error("KO : vidéo introuvable" + (arg ? " (" + arg + ")" : ""));
  process.exit(1);
}
const scenes: any[] = video.scenes || [];
const dist: any = video.distribution || {};
const voiceId = String(video.voiceId || st.settings?.voice?.voiceId || "fr-homme");
const rythme = rythmeDepuisVoix(voiceId, video.targetSeconds || 90);

// ---- 1. Contrôles statiques (sans navigateur)
const pl = plafondPrenoms(scenes, dist);
const aDistribution = !!(dist.heros?.nom || dist.secondaire?.nom || dist.central?.nom);
const prenomsOk = aDistribution && pl.ok;
const vitesse = vitesseLue(st.settings, video);
const vitesseOk = controleVitesse(vitesse);
const words = scenes.reduce((n, s) => n + compterMots(String(s?.narration || "")), 0);
const motsDansFenetre = words >= rythme.minMots && words <= rythme.maxMots;
// Série 32 : option essai de style. La fenêtre de mots est ignorée UNIQUEMENT
// si l'option est demandée (argument --essai, variable ESSAI_STYLE=1, ou vidéo
// importée en essai) ; l'avertissement est toujours affiché.
const essaiStyle = ESSAI_ARG || (video as any).essaiStyle === true;
const motsOk = motsDansFenetre || essaiStyle;
const motsAvert = essaiStyle && !motsDansFenetre
  ? `AVERTISSEMENT — mode essai de style : fenêtre de mots IGNORÉE (${words} mots hors de ${rythme.minMots}–${rythme.maxMots} pour la voix ${voiceId}).`
  : essaiStyle ? `Mode essai de style activé (${words} mots déjà dans la fenêtre ${rythme.minMots}–${rythme.maxMots}).` : "";
const lieuxKo = scenes
  .map((s, i) => ({ i: i + 1, lieu: s?.lieu }))
  .filter((x) => !estDecorCatalogue(x.lieu));
const objetsKo = scenes
  .map((s, i) => ({ i: i + 1, objet: s?.objet }))
  .filter((x) => x.objet && !estObjetCatalogue(x.objet));
const catalogueOk = lieuxKo.length === 0 && objetsKo.length === 0;

// ---- 2. Mesure du rendu (Chrome headless local, aucun réseau externe)
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const profile = "C:/tmp/cp_controle_" + process.pid;
const proc = Bun.spawn({
  cmd: [chrome, "--headless=new", "--remote-debugging-port=" + CDP_PORT, "--user-data-dir=" + profile,
    "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--disk-cache-size=1",
    "--disable-application-cache", BASE + "/"],
  stdout: "ignore", stderr: "ignore",
});
let tab: any = null;
for (let i = 0; i < 120 && !tab; i++) {
  await Bun.sleep(500);
  try {
    const l: any = await (await fetch(CDP + "/json/list")).json();
    tab = l.find((x: any) => x.type === "page" && x.url.includes("4472"));
  } catch {}
}
if (!tab) {
  console.error("KO : Chrome headless n'a pas démarré");
  try { proc.kill(); } catch {}
  process.exit(1);
}
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r as any; ws.onerror = j as any; });
let id = 0;
const pend = new Map<number, (v: any) => void>();
ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id && pend.has(m.id)) { pend.get(m.id)!(m); pend.delete(m.id); } };
const send = (method: string, params: any = {}) => new Promise<any>((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await Bun.sleep(1200);

const expr = `(async () => {
  const st = await (await fetch("/api/state", { cache: "no-store" })).json();
  const v = st.videos.find((x) => x.id === ${JSON.stringify(video.id)});
  if (!v) return { erreur: "video absente" };
  const style = { ...((st.styles || []).find((s) => s.id === v.styleId) || {}), look: "roblox" };
  const mr = await import("/js/render.js");
  const m3 = await import("/js/scene3d.js");
  const settings = { ...st.settings, render: { ...(st.settings.render || {}), width: ${W}, height: ${H} } };
  const rate = settings.voice?.speed || 1;
  const actx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100 });
  const buffers = [];
  for (const s of v.scenes) {
    if (!s.audio) { buffers.push(null); continue; }
    try {
      const ab = await (await fetch("/media/" + s.audio)).arrayBuffer();
      const raw = await actx.decodeAudioData(ab);
      buffers.push(mr.tightenSilence(mr.trimSilence(raw)));
    } catch { buffers.push(null); }
  }
  const timeline = mr.buildTimeline(v, buffers, rate, v.targetSeconds || 90);
  const stage = m3.createStage3D(${W}, ${H}, style, v, timeline);
  const pas = ${PAS};
  let mesures = 0, minCad = 1, sous = 0, zero = 0, deux = 0, horsMax = 0, inserts = 0, foules = 0;
  const exemples = [];
  const exemplesCadre = [];
  for (let tt = 0; tt < timeline.total; tt += pas) {
    const t = Math.round(tt * 1000) / 1000;
    stage.draw(t);
    const ver = stage.verifier() || {};
    const visibles = (ver.persos || []).filter((p) => p.visible);
    mesures++;
    // Série 32 : beats mixtes. Un insert montre l'objet (aucun personnage
    // nommé attendu) et une foule montre au moins 5 figurants. Ces deux
    // beats sont valides à 0 personne nommée ; partout ailleurs, il faut
    // exactement 1 personne visible.
    const pt = String(ver.plan_type || "");
    const estInsert = pt === "insert" && !!ver.objet && !!ver.objet.visible && Number(ver.objet.dedans) >= 0.6;
    const estFoule = pt === "foule" && !!ver.figurants && Number(ver.figurants.n) >= 5;
    if (visibles.length === 0 && estInsert) inserts++;
    else if (visibles.length === 0 && estFoule) foules++;
    if (visibles.length === 0 && !estInsert && !estFoule) { zero++; if (exemples.length < 5) exemples.push("t=" + t + " : 0 personne hors insert/foule"); }
    if (visibles.length > 1) { deux++; if (exemples.length < 5) exemples.push("t=" + t + " : " + visibles.map((p) => p.nom).join("+")); }
    for (const p of visibles) {
      const dc = Number(p.dans_cadre_id ?? p.dedans ?? 0);
      if (Number.isFinite(dc)) { if (dc < minCad) minCad = dc; if (dc < 0.98) { sous++; if (exemplesCadre.length < 8) exemplesCadre.push("t=" + t + " " + (p.nom || p.role) + " dc=" + dc.toFixed(3)); } }
      else sous++;
    }
    const h = Number(ver.pct_hors_decor || 0);
    if (h > horsMax) horsMax = h;
  }
  try { stage.dispose(); } catch {}
  return { titre: v.title, duree: timeline.total, mesures, min_dans_cadre_id: minCad, sous_0_98: sous, zero_personne: zero, deux_personnes: deux, hors_decor_max: horsMax, inserts_valides: inserts, foules_valides: foules, exemples, exemples_cadre: exemplesCadre };
})()`;
const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true, timeout: 1800000 });
if (r.result?.exceptionDetails) {
  console.error("KO : erreur de mesure", JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  process.exit(1);
}
const mes = r.result?.result?.value;
if (!mes || mes.erreur) {
  console.error("KO : " + (mes?.erreur || "mesure vide"));
  process.exit(1);
}
try {
  const ver: any = await (await fetch(CDP + "/json/version")).json();
  const bws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res) => { bws.onopen = res as any; });
  bws.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  await Bun.sleep(400);
} catch {}
try { proc.kill(); } catch {}

const unPersoOk = mes.zero_personne === 0 && mes.deux_personnes === 0;
const cadreOk = mes.sous_0_98 === 0 && mes.min_dans_cadre_id >= 0.98;
const horsOk = mes.hors_decor_max === 0;
const checks = [
  { nom: "prénoms (plafond global voix + sous-titres + titres)", ok: prenomsOk, detail: aDistribution
    ? `héros ${pl.counts.heros}/${pl.caps.heros} (voix ${pl.detail.voix.heros}, sous-titres ${pl.detail.sousTitres.heros}, titres ${pl.detail.titres.heros}), secondaire ${pl.counts.secondaire}/${pl.caps.secondaire} (voix ${pl.detail.voix.secondaire}, sous-titres ${pl.detail.sousTitres.secondaire}, titres ${pl.detail.titres.secondaire}), troisième ${pl.counts.central}/${pl.caps.central} (voix ${pl.detail.voix.central}, sous-titres ${pl.detail.sousTitres.central}, titres ${pl.detail.titres.central}) ; titres avec prénom ${pl.titreAvecPrenom}/${scenes.length}` + (pl.avertissements.length ? " — " + pl.avertissements.join(" ; ") : "")
    : "distribution absente" },
  { nom: "vitesse de lecture ≤ 1,05", ok: vitesseOk, detail: `vitesse ${vitesse} (plafond ${VITESSE_MAX})` },
  { nom: "mots (fenêtre)", ok: motsOk, detail: `${words} mots ; fenêtre ${rythme.provider === "eleven" ? "ElevenLabs" : "Edge"} ${rythme.minMots}–${rythme.maxMots} (voix ${voiceId})` + (motsAvert ? ` — ${motsAvert}` : "") },
  { nom: "catalogue lieux/objets", ok: catalogueOk, detail: `${scenes.length} scènes ; lieux hors catalogue : ${lieuxKo.length ? lieuxKo.map((x) => x.i + ":" + x.lieu).join(", ") : "0"} ; objets hors catalogue : ${objetsKo.length ? objetsKo.map((x) => x.i + ":" + x.objet).join(", ") : "0"}` },
  { nom: "un personnage par plan (hors insert/foule)", ok: unPersoOk, detail: `${mes.mesures} instants à ${PAS} s ; 0 personne hors insert/foule : ${mes.zero_personne} ; insert valide : ${mes.inserts_valides} ; foule valide (≥ 5 figurants) : ${mes.foules_valides} ; 2+ personnes : ${mes.deux_personnes}` + (mes.exemples?.length ? " — " + mes.exemples.join(" | ") : "") },
  { nom: "dans_cadre_id >= 0,98", ok: cadreOk, detail: `min ${Number(mes.min_dans_cadre_id).toFixed(3)} ; sous 0,98 : ${mes.sous_0_98}` + (mes.exemples_cadre?.length ? " — " + mes.exemples_cadre.join(" | ") : "") },
  { nom: "0 bande hors décor", ok: horsOk, detail: `pct_hors_decor max ${Number(mes.hors_decor_max).toFixed(3)}` },
];
console.log(`=== CONTRÔLE ESSAI BOUT EN BOUT — ${mes.titre} (${video.id}) ===`);
if (essaiStyle) console.log(`*** MODE ESSAI DE STYLE ACTIF : fenêtre de mots ${motsDansFenetre ? "respectée" : "IGNORÉE"} (${motsAvert}) ***`);
for (const c of checks) console.log(`[${c.ok ? "OK" : "KO"}] ${c.nom} : ${c.detail}`);
const echecs = checks.filter((c) => !c.ok);
console.log(echecs.length ? `RÉSULTAT : KO (${echecs.length} contrôle${echecs.length > 1 ? "s" : ""} en échec)` : "RÉSULTAT : OK");
process.exit(echecs.length ? 1 : 0);
