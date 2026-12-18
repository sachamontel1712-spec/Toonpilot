import { api } from "../api.js";
import { renderAndUpload } from "../pipeline.js";
import { sceneDurations, paintStyleShots } from "../render.js";
import { avecGenres } from "../casting.js";
import { fmt, fmtDur, statusBadge, esc, toast, modal, paletteCss } from "../ui.js";
import { estimationDepuisScenes, messageEstimation } from "../estimation.js";

const draft = {
  styleId: "roblox",
  topic: "",
  voiceId: "",
  serie: { enabled: false, id: "", titre: "", partie: 1, total: 3 },
  // durée imposée : toutes les vidéos visent 1 min 30
  targetSeconds: 90,
  agents: [],
  script: null,
  video: null,
  busy: "",
  progress: 0,
  label: "",
  totalMs: null,
  topics: [],
  topicGroups: [],
};

let ctxRef = null;
let rootRef = null;

const MOODS = [
  ["neutral", "neutre"],
  ["shock", "choc"],
  ["happy", "souriant"],
  ["think", "songeur"],
  ["angry", "colère"],
  ["sad", "triste"],
];

function style() {
  return ctxRef.state.styles.find((s) => s.id === draft.styleId) || ctxRef.state.styles[0];
}

/** La voix choisie à la main dans la page Voix (sinon celle du style). */
function chosenVoice() {
  const s = ctxRef.state.settings;
  return s?.setup?.voiceChosen ? s.voice?.voiceId || "" : "";
}

/** Voix réellement utilisée pour la prochaine vidéo. */
function voiceNow() {
  return draft.voiceId || chosenVoice() || style().voice;
}

function currentStep() {
  if (!draft.script) return 1;
  if (!draft.video) return 2;
  if (!draft.video.audioFiles?.length) return 3;
  if (!draft.video.videoFile) return 4;
  return 5;
}

function steps() {
  const cur = currentStep();
  const items = [
    ["Style & sujet", 1],
    ["Script", 2],
    ["Voix", 3],
    ["Montage", 4],
    ["Publication", 5],
  ];
  return `<div class="steps">${items
    .map(
      ([label, n]) =>
        `<div class="step ${cur === n ? "on" : n < cur ? "done" : ""}"><i>${n < cur ? "✓" : n}</i>${label}</div>`
    )
    .join("")}</div>`;
}

async function paint() {
  const root = rootRef;
  const st = style();
  const s = ctxRef.state;
  const hasVideo = !!draft.video;
  const rendered = !!draft.video?.videoFile;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Créer une vidéo</h1>
        <p class="page-sub">Le style reste, le sujet change : c'est comme ça qu'un algo te reconnaît et te pousse.</p>
      </div>
      <div class="row">
        ${draft.script ? `<button class="btn btn-ghost btn-sm" id="restart">↺ Recommencer</button>` : ""}
      </div>
    </div>
    ${steps()}

    <div class="grid" style="grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);align-items:start">
      <div class="stack">
        ${!draft.script ? panelTopic(st) : panelScript(st)}
        ${!draft.script ? "" : panelDistribution()}
        ${hasVideo ? panelRender(st) : ""}
        ${panelAgents()}
      </div>
      <div class="stack">
        ${panelSide(st)}
      </div>
    </div>
  `;

  paintStyleShots(root, s.styles);
  bind(root, st, s);
}

function panelTopic(st) {
  const lang = String(ctxRef.state.settings.lang || "en").toLowerCase().startsWith("fr") ? "fr" : "en";
  return `
    <div class="card">
      <div class="card-head"><div><div class="card-title">1. Ton style</div><div class="card-sub">Une identité visuelle + une voix, appliquées à chaque vidéo</div></div></div>
      <div class="grid c3">
        ${ctxRef.state.styles
          .map(
            (x) => `
          <div class="style-card pick ${x.id === draft.styleId ? "on" : ""}" data-style="${x.id}">
            <canvas class="pick-shot" data-shot="${x.id}:0"></canvas>
            <div class="pick-body">
              <div class="style-name">${esc(x.name)}</div>
              <div class="style-tag">${esc(x.tagline)}</div>
            </div>
          </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><div class="card-title">2. Ton sujet</div><div class="card-sub">Un angle précis bat un thème vague</div></div></div>
      <div class="command">
        <input class="command-input" id="topic" placeholder="Décris ton sujet… ex : ${esc(st.topics[0])}" value="${esc(draft.topic)}" />
        <button class="command-send" id="gen-script" title="Générer le script" aria-label="Envoyer le sujet">↑<span class="envoi-mot">Envoyer</span></button>
      </div>
      <div class="row" style="margin-top:10px">
        <button class="chip" id="suggest">🎲 Sujets suggérés</button>
        <button class="chip" id="test-all" title="Script qui passe en revue tous les décors, tous les rôles, toutes les actions : à relancer après chaque changement">🧪 Sujet de test</button>
        <div class="spacer"></div>
        <span class="chip on" title="Format fixe : 1 min 30 par vidéo">⏱ 1 min 30</span>
      </div>
      <div class="hint" style="margin-top:6px">Format fixe : chaque vidéo vise 1 min 30, la durée où les vues sont les plus hautes (et largement au-dessus du seuil de monétisation).</div>
      <div id="tache-panel" class="hint" style="margin-top:10px;display:none"></div>
      <div class="row" style="margin-top:10px;gap:6px">
        <span class="small dim" style="margin-right:2px">Langue</span>
        <button class="chip ${lang === "fr" ? "on" : ""}" data-lang="fr" title="Script, voix et sous-titres en français">🇫🇷 Français</button>
        <button class="chip ${lang === "en" ? "on" : ""}" data-lang="en" title="Script, voix et sous-titres en anglais">🇬🇧 English</button>
      </div>
      <div class="hint" style="margin-top:6px">S'applique au script, à la voix et aux sous-titres de cette vidéo. L'interface reste en français.</div>
      <div class="row" id="topic-chips" style="margin-top:10px;row-gap:4px">
        ${(draft.topicGroups?.length
          ? draft.topicGroups
          : [{ label: "", topics: draft.topics.length ? draft.topics : st.topics.slice(0, 4) }]
        )
          .map(
            (g) => `
          ${g.label ? `<div class="small dim" style="width:100%;margin-top:6px">${esc(g.label)}</div>` : ""}
          ${g.topics.map((t) => `<button class="chip" data-topic="${esc(t)}">${esc(t)}</button>`).join("")}`
          )
          .join("")}
      </div>
      <div class="small dim" id="gen-hint" style="margin-top:10px">IA : ${esc(ctxRef.state.profiles[ctxRef.state.settings.llm.provider] || ctxRef.state.settings.llm.provider)}</div>
    </div>
    ${panelSerie()}
    ${panelImport()}`;
}

/**
 * Import : un script déjà écrit (JSON ou texte structuré) passe les contrôles
 * du serveur (six temps, durée 86-94 s) puis la voix et le rendu, sans jamais
 * appeler le modèle texte. Utile quand tous les fournisseurs se taisent.
 */
function panelImport() {
  return `
    <div class="card">
      <div class="card-head"><div><div class="card-title">Importer un script déjà écrit</div>
      <div class="card-sub">JSON ou texte structuré : objectif, plan en six temps, scènes avec lieu, heure, action et texte. Aucun appel à l'IA.</div></div></div>
      <div class="field"><label class="label">Fichier (.json, .txt)</label>
        <input class="input" type="file" id="imp-file" accept=".json,.txt" /></div>
      <div class="field" style="margin-top:10px"><label class="label">ou colle le script ici</label>
        <textarea class="textarea" id="imp-text" rows="6" placeholder='{ "objectif": "…", "temps": [ { "id": "a", "resume": "…" } … ], "scenes": [ { "temps": "a", "lieu": "street", "heure": "jour", "action": "frapper", "narration": "…", "text": "…" } ] }'></textarea></div>
      <label class="small" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="imp-essai" /> Mode essai de style : accepter un script hors fenêtre de durée (avertissement visible, sans bloquer)</label>
      <div class="row" style="margin-top:10px;gap:10px">
        <button class="btn btn-primary" id="imp-go">Importer</button>
        <span class="small dim" id="imp-status"></span>
      </div>
      <div class="hint" style="margin-top:8px">Le serveur vérifie les six temps (a → f) et la fenêtre de mots de la voix choisie (Edge 362–396 mots / 86–94 s ; ElevenLabs 225–250 mots). Si un point manque, il le dit ligne par ligne et n'importe rien. Le mode essai de style accepte une durée hors fenêtre avec un avertissement.</div>
      <div id="imp-result" style="margin-top:10px"></div>
    </div>`;
}

/** Série : la même histoire découpée en parties 1, 2, 3… */
function panelSerie() {
  const s = draft.serie;
  const series = [];
  for (const v of ctxRef.state.videos || []) {
    if (!v.serie?.id) continue;
    const last = series.find((x) => x.id === v.serie.id);
    if (!last) series.push({ ...v.serie, nextPart: (v.serie.partie || 1) + 1 });
    else if (v.serie.partie >= last.nextPart - 1) last.nextPart = v.serie.partie + 1;
  }
  return `
    <div class="card">
      <div class="card-head">
        <div><div class="card-title">Série · parties 1-2-3</div>
        <div class="card-sub">Même personnage, même lieu, même chiffre : chaque partie reprend l'histoire et laisse la fin ouverte.</div></div>
        <button class="chip ${s.enabled ? "on" : ""}" id="serie-toggle">${s.enabled ? "Série activée" : "Activer la série"}</button>
      </div>
      ${
        s.enabled
          ? `<div class="row" style="gap:8px;margin-top:4px">
              <input class="input" id="serie-title" placeholder="Titre de la série" value="${esc(s.titre)}" style="flex:1" />
              <select class="select" id="serie-part" style="width:130px">
                ${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${s.partie === n ? "selected" : ""}>Partie ${n}</option>`).join("")}
              </select>
              <select class="select" id="serie-total" style="width:120px">
                ${[2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${s.total === n ? "selected" : ""}>sur ${n}</option>`).join("")}
              </select>
            </div>
            <div class="hint" style="margin-top:8px">La partie 1 pose la question, les suivantes la relancent, la dernière y répond. Le badge « PARTIE 2/3 » s'affiche dans la vidéo et la fin dit « À suivre ».</div>`
          : `<div class="hint" style="margin-top:4px">Utile pour retenir les gens : une histoire en 3 parties fait revenir sur le profil. Le script garde le même personnage et finit sur une promesse.</div>`
      }
      ${
        series.length
          ? `<div class="row" style="margin-top:10px;gap:6px">
              ${series
                .slice(0, 4)
                .map(
                  (x) =>
                    `<button class="chip" data-resume="${esc(x.id)}" data-resume-titre="${esc(x.titre)}" data-resume-part="${x.nextPart}" data-resume-total="${x.total || 3}">↻ ${esc(x.titre)} · partie ${x.nextPart}</button>`
                )
                .join("")}
            </div>`
          : ""
      }
    </div>`;
}

function seriePayload() {
  const s = draft.serie;
  if (!s.enabled) return undefined;
  return {
    id: s.id || "s_" + Date.now().toString(36),
    titre: (s.titre || draft.topic || "Série").slice(0, 90),
    partie: Math.max(1, Number(s.partie) || 1),
    total: Math.max(1, Number(s.total) || 3),
  };
}

/** Distribution courante, genres déduits du script puis du choix explicite. */
function distributionCourante() {
  const sc = draft.script;
  const d = draft.video?.distribution || sc?.distribution;
  if (!d || !d.heros || !d.secondaire || !d.central) return null;
  const copie = {
    heros: { ...d.heros },
    secondaire: { ...d.secondaire },
    central: { ...d.central },
  };
  return avecGenres(copie, sc?.scenes || draft.video?.scenes || []);
}

/** Distribution : nom, rôle et sélecteur de genre modifiable par Sacha. */
function panelDistribution() {
  const d = distributionCourante();
  if (!d) return "";
  const rôles = [
    ["heros", "Héros"],
    ["secondaire", "Secondaire"],
    ["central", "Élément central"],
  ];
  const opt = (cur, v, label) => `<option value="${v}" ${cur === v ? "selected" : ""}>${label}</option>`;
  return `
    <div class="card" id="distribution">
      <div class="card-head"><div><div class="card-title">Distribution</div>
      <div class="card-sub">Genre déduit des pronoms et accords du script (il/elle, accords) ou de la liste de prénoms. Tu peux le changer ici : cheveux, vêtements et voix suivent.</div></div></div>
      <table class="table">
        ${rôles
          .map(([role, label]) => {
            const p = d[role];
            return `<tr>
              <td class="dim">${label}</td>
              <td style="font-weight:700">${esc(p.nom)}${p.trait ? ` <span class="small dim">· ${esc(p.trait)}</span>` : ""}</td>
              <td style="text-align:right;width:150px">
                <select class="select" data-genre-role="${role}" aria-label="Genre de ${esc(p.nom)}">
                  ${opt(p.genre, "m", "Homme")}${opt(p.genre, "f", "Femme")}${opt(p.genre, "neutre", "Neutre")}
                </select>
              </td>
            </tr>`;
          })
          .join("")}
      </table>
    </div>`;
}

function panelScript(st) {
  const sc = draft.script;
  // Série 22 : durée estimée selon la voix choisie (Edge 4,21 ; ElevenLabs 2,65 mots/s),
  // affichée AVANT tout appel de voix, avec alerte quota au-delà de 3 000 caractères.
  const est = estimationDepuisScenes(sc.scenes, voiceNow(), ctxRef.state.voices || [], draft.targetSeconds || 90);
  // Série 27 : les 3 phrases du relecteur de sens, affichées pour juger en 10 s.
  const sens = sc.relecture?.sens || draft.video?.relecture?.sens || null;
  const sensBloc = sens
    ? `<div class="card" data-sens="1" style="margin-bottom:12px;border-left:4px solid ${sens.ok ? "#2e9e5b" : "#d9534f"}">
        <div class="card-head"><div><div class="card-title">Le sens en 3 phrases</div>
        <div class="card-sub">${sens.ok ? "Relecteur : OK" : "Relecteur : KO — " + esc((sens.problemes || []).join(" ; "))}</div></div></div>
        <div class="stack" style="gap:6px">
          <div><b>La règle du monde :</b> ${esc(sens.regle || "(vide)")}</div>
          <div><b>Le but du héros et l'obstacle :</b> ${esc(sens.but || "(vide)")}</div>
          <div><b>Ce que change la chute :</b> ${esc(sens.chute || "(vide)")}</div>
        </div>
      </div>`
    : `<div class="card" data-sens="1" style="margin-bottom:12px"><div class="card-sub">Le sens en 3 phrases : pas encore de relecture pour ce script.</div></div>`;
  return `
    <div class="card">
      <div class="card-head">
        <div><div class="card-title">3. Le script</div><div class="card-sub">${sc.scenes.length} scènes · ≈ ${est.secondes} s ${
          est.secondes >= 61
            ? `<span class="good">· monétisable</span>`
            : `<span class="bad">· trop court (1 min minimum)</span>`
        } · algo ${sc.algoScore || 0}/100 · ${sc.source === "offline" ? "modèles hors-ligne" : "IA (" + sc.provider + ")"}</div></div>
        <button class="btn btn-sm btn-ghost" id="regen">↻ Régénérer</button>
      </div>
      ${sensBloc}
      <div class="field" style="margin-bottom:10px">
        <label class="label">Titre</label>
        <input class="input" id="f-title" value="${esc(sc.title)}" />
      </div>
      <div class="stack" id="scenes">
        ${sc.scenes
          .map(
            (s, i) => `
          <div class="scene-card" data-scene="${i}">
            <div>
              <div class="scene-index">${i + 1}</div>
              <input class="scene-emoji" data-f="emoji" value="${esc(s.emoji)}" maxlength="4" style="margin-top:8px" />
            </div>
            <div class="stack" style="gap:8px">
              <textarea class="textarea" data-f="narration" rows="2" placeholder="Narration (ce que la voix dit)">${esc(s.narration)}</textarea>
              <div class="row">
                <input class="input" data-f="text" value="${esc(s.text)}" placeholder="Texte à l'écran" style="flex:1" />
                <select class="select" data-f="mood" style="width:120px">
                  ${MOODS.map(([v, l]) => `<option value="${v}" ${s.mood === v ? "selected" : ""}>${l}</option>`).join("")}
                </select>
                <button class="btn btn-sm btn-ghost" data-del="${i}" title="Supprimer">✕</button>
              </div>
            </div>
          </div>`
          )
          .join("")}
      </div>
      <div class="row" style="margin-top:10px">
        <button class="btn btn-sm btn-ghost" id="add-scene">＋ Ajouter une scène</button>
      </div>
      <div class="grid c2" style="margin-top:14px">
        <div class="field"><label class="label">Description / légende</label><textarea class="textarea" id="f-caption" rows="3">${esc(sc.caption)}</textarea></div>
        <div class="field"><label class="label">Hashtags</label><textarea class="textarea" id="f-tags" rows="3">${esc(sc.hashtags.join(" "))}</textarea>
        <div class="hint">Séparés par des espaces.</div></div>
      </div>
      <div id="estimation-voix" class="hint" style="margin-top:14px;${est.alerteQuota ? "color:#ff6b6b;font-weight:700" : ""}">${esc(messageEstimation(est))}</div>
      <div class="row" style="margin-top:16px;gap:10px;flex-wrap:wrap">
        ${!draft.video
          ? `<div class="field" style="margin:0;min-width:230px;flex:1">
              <label class="label">Voix de cette vidéo</label>
              <select class="select" id="voice-pick">
                ${(ctxRef.state.voices || [])
                  .filter((v) => v.provider === "google" || v.provider === "edge" || v.provider === "eleven")
                  .map((v) => `<option value="${v.id}" ${voiceNow() === v.id ? "selected" : ""}>${esc(v.label)}${v.tag ? " — " + esc(v.tag) : ""}</option>`)
                  .join("")}
              </select>
            </div>`
          : `<span class="small muted">Vidéo créée avec la voix « ${esc(ctxRef.state.voices.find((x) => x.id === draft.video.voiceId)?.label || draft.video.voiceId)} » — les modifications ne s'appliquent plus. <button class="btn btn-sm btn-ghost" id="resync">Synchroniser</button></span>`}
        ${!draft.video ? `<button class="btn btn-primary btn-lg" id="make-video" style="align-self:flex-end">🎙 Créer la vidéo + voix</button>` : ""}
      </div>
    </div>`;
}

function panelRender(st) {
  const v = draft.video;
  const tw = ctxRef.state.settings.tweaks || {};
  const titresOn = tw.titres === true;
  const animOn = tw.titreAnimation !== false;
  const tailleTitre = Math.max(0.8, Math.min(1.3, Number(tw.titreTaille ?? 1) || 1));
  return `
    <div class="card">
      <div class="card-head">
        <div><div class="card-title">4. Le dessin animé</div><div class="card-sub">
          ${v.videoFile ? `Rendu terminé · ${fmtDur(v.durationMs)} · ${v.scenes.length} scènes` : "Rendu dans ton navigateur — gratuit, aucun crédit"}
        </div></div>
        ${statusBadge(v.status)}
      </div>
      ${v.videoFile
        ? `<div class="player-wrap"><video src="/media/${v.videoFile}" controls playsinline></video></div>`
        : `<div class="empty" style="padding:26px"><div class="big">🎬</div>${draft.busy ? "Rendu en cours…" : "Prête à être rendue"}</div>`}
      ${draft.busy ? `<div class="progress" style="margin-top:12px"><i style="width:${Math.round(draft.progress * 100)}%"></i></div>
        <div class="small dim" style="margin-top:6px">${esc(draft.label)}</div>` : ""}
      <div class="row" style="margin-top:14px">
        ${!v.videoFile ? `<button class="btn btn-lime btn-lg" id="render">🎬 Rendre la vidéo</button>` : `<button class="btn" id="re-render">↻ Re-rendre</button>`}
        ${v.videoFile ? `<a class="btn btn-ghost" href="/media/${v.videoFile}" download>⬇ Télécharger</a>` : ""}
        ${v.videoFile ? `<button class="btn btn-primary" id="publish">🚀 Publier</button>` : ""}
        ${v.serie && v.serie.partie < v.serie.total ? `<button class="btn btn-ghost" id="next-part">＋ Partie ${v.serie.partie + 1}</button>` : ""}
      </div>
      <div class="row" style="margin-top:14px;gap:16px;flex-wrap:wrap;align-items:center">
        <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="tweak-titres" ${titresOn ? "checked" : ""}/> Gros titres à l'écran</label>
        <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="tweak-titre-anim" ${animOn ? "checked" : ""}/> Animation d'entrée</label>
        <label class="row" style="gap:8px">Taille du titre <input type="range" id="tweak-titre-taille" min="0.8" max="1.3" step="0.05" value="${tailleTitre}"/> <span id="tweak-titre-val">${tailleTitre.toFixed(2)}</span></label>
      </div>
      ${v.error ? `<div class="small bad" style="margin-top:8px">${esc(v.error)}</div>` : ""}
    </div>`;
}

function panelSide(st) {
  const sc = draft.script;
  const total = sc && draft.totalMs ? fmtDur(draft.totalMs) : sc ? "≈ " + Math.round(sc.estimatedSeconds || 0) + " s" : "—";
  return `
    <div class="card">
      <div class="card-head"><div class="card-title">Aperçu studio</div></div>
      <div style="${paletteCss(st)};border-radius:13px;padding:14px;border:1px solid ${st.palette.accent}55;min-height:150px;display:flex;flex-direction:column;justify-content:space-between">
        <div class="row" style="justify-content:flex-end;color:${st.palette.ink}">
          <span>${st.emoji}</span>
        </div>
        <div style="color:${st.palette.ink};font-weight:900;font-size:19px;line-height:1.15;margin:10px 0">
          ${esc((sc?.scenes?.[0]?.text || st.name).toUpperCase())}
        </div>
        <div style="color:${st.palette.accent};font-weight:800;font-size:11px;letter-spacing:.08em">${esc(sc?.hook?.slice(0, 60) || st.tagline)}</div>
      </div>
      <table class="table" style="margin-top:12px">
        <tr><td class="dim">Format</td><td style="text-align:right">${ctxRef.state.settings.render.width}×${ctxRef.state.settings.render.height} · ${ctxRef.state.settings.render.fps} fps</td></tr>
        <tr><td class="dim">Durée</td><td style="text-align:right">${total}</td></tr>
        <tr><td class="dim">Voix</td><td style="text-align:right">${esc(ctxRef.state.voices.find((v) => v.id === (draft.video?.voiceId || voiceNow()))?.label || "—")}</td></tr>
        <tr><td class="dim">Coût</td><td style="text-align:right" class="good">0 €</td></tr>
      </table>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">La Recette appliquée</div></div>
      <div class="small muted" style="line-height:1.85">
        ✓ Accroche de 10 mots max, personnage déjà à l'écran<br/>
        ✓ Contre-pied avant 4 secondes<br/>
        ✓ Un chiffre qui revient à la fin<br/>
        ✓ Retournement vers 60 %<br/>
        ✓ Fin qui renvoie au spectateur<br/>
        ✓ 1 à 4 mots à l'écran · 5 hashtags max<br/>
        ✓ Plus d'1 minute de vidéo pour être monétisable
      </div>
      <div class="hint" style="margin-top:8px">Ce sont les règles du guide Toon Pilot. Les agents les appliquent à chaque script — vérifie-les avant de publier.</div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Le style en une ligne</div></div>
      <div class="small muted">${esc(st.tone)}</div>
      <div class="row" style="margin-top:10px">
        ${st.emojis.slice(0, 6).map((e) => `<span style="font-size:18px">${e}</span>`).join("")}
      </div>
    </div>`;
}

function bind(root, st, s) {
  root.querySelectorAll("[data-style]").forEach((el) => {
    el.onclick = async () => {
      draft.styleId = el.dataset.style;
      draft.topics = [];
      draft.topicGroups = [];
      await loadTopics();
      paint();
    };
  });
  const topic = root.querySelector("#topic");
  if (topic) topic.oninput = (e) => (draft.topic = e.target.value);
  // Série 21 : réglage des gros titres depuis l'écran de création.
  const twTitres = root.querySelector("#tweak-titres");
  if (twTitres)
    twTitres.onchange = async () => {
      try {
        const tw = { ...(ctxRef.state.settings.tweaks || {}), titres: twTitres.checked };
        await api("/api/settings", { method: "PATCH", body: { tweaks: tw } });
        await ctxRef.refresh();
        paint();
        toast(twTitres.checked ? "Gros titres affichés." : "Gros titres masqués.", "ok");
      } catch (e) {
        toast(e.message, "err");
      }
    };
  const twAnim = root.querySelector("#tweak-titre-anim");
  if (twAnim)
    twAnim.onchange = async () => {
      try {
        const tw = { ...(ctxRef.state.settings.tweaks || {}), titreAnimation: twAnim.checked };
        await api("/api/settings", { method: "PATCH", body: { tweaks: tw } });
        await ctxRef.refresh();
        paint();
      } catch (e) {
        toast(e.message, "err");
      }
    };
  const twTaille = root.querySelector("#tweak-titre-taille");
  if (twTaille) {
    const val = root.querySelector("#tweak-titre-val");
    twTaille.oninput = () => {
      if (val) val.textContent = Number(twTaille.value).toFixed(2);
    };
    twTaille.onchange = async () => {
      try {
        const tw = { ...(ctxRef.state.settings.tweaks || {}), titreTaille: Number(twTaille.value) };
        await api("/api/settings", { method: "PATCH", body: { tweaks: tw } });
        await ctxRef.refresh();
        paint();
      } catch (e) {
        toast(e.message, "err");
      }
    };
  }
  root.querySelectorAll("[data-topic]").forEach((b) => {
    b.onclick = () => {
      draft.topic = b.dataset.topic;
      const t = root.querySelector("#topic");
      if (t) t.value = draft.topic;
    };
  });
  root.querySelectorAll("[data-lang]").forEach((b) => {
    b.onclick = async () => {
      const lang = b.dataset.lang;
      const cur = String(ctxRef.state.settings.lang || "en").toLowerCase().startsWith("fr") ? "fr" : "en";
      if (lang === cur) return;
      try {
        await api("/api/settings", { method: "PATCH", body: { lang } });
        await ctxRef.refresh();
        draft.topics = [];
        draft.topicGroups = [];
        await loadTopics();
        await paint();
        toast(lang === "fr" ? "Français : script, voix et sous-titres en français." : "English : script, voice and subtitles in English.", "ok");
      } catch (e) {
        toast(e.message, "err");
      }
    };
  });
  const sug = root.querySelector("#suggest");
  if (sug)
    sug.onclick = async () => {
      await loadTopics();
      paint();
    };

  const stToggle = root.querySelector("#serie-toggle");
  if (stToggle)
    stToggle.onclick = () => {
      draft.serie.enabled = !draft.serie.enabled;
      if (draft.serie.enabled && !draft.serie.id) {
        draft.serie.id = "s_" + Date.now().toString(36);
        draft.serie.titre = draft.topic || "";
      }
      paint();
    };
  const stTitle = root.querySelector("#serie-title");
  if (stTitle) stTitle.oninput = (e) => (draft.serie.titre = e.target.value);
  const stPart = root.querySelector("#serie-part");
  if (stPart) stPart.onchange = (e) => (draft.serie.partie = Number(e.target.value));
  const stTotal = root.querySelector("#serie-total");
  if (stTotal) stTotal.onchange = (e) => (draft.serie.total = Number(e.target.value));
  root.querySelectorAll("[data-resume]").forEach((b) => {
    b.onclick = () => {
      draft.serie = {
        enabled: true,
        id: b.dataset.resume,
        titre: b.dataset.resumeTitre || "",
        partie: Number(b.dataset.resumePart) || 1,
        total: Number(b.dataset.resumeTotal) || 3,
      };
      toast(`Suite de « ${draft.serie.titre} » : partie ${draft.serie.partie}. Écris le sujet, l'IA enchaîne.`, "ok");
      paint();
    };
  });

    // Progression de la création en tâche de fond : lit la route existante,
    // affiche « scène N sur 18 », l'état et le bouton « Reprendre ».
    {
      const panneau = root.querySelector("#tache-panel");
      if (panneau) {
        const etats = { encours: "en cours", attente: "en attente", termine: "terminée", arrete: "arrêtée" };
        const montrer = async () => {
          try {
            const r = await api("/api/script/tache");
            const t = (r.taches || []).slice().sort((a, b) => String(b.id).localeCompare(String(a.id)))[0];
            if (!t) { panneau.style.display = "none"; return; }
            panneau.style.display = "";
            panneau.textContent = "";
            const fort = document.createElement("b");
            fort.textContent = "Scène " + t.scenes + " sur " + t.sceneCount;
            panneau.appendChild(fort);
            panneau.appendChild(document.createTextNode(" · " + (etats[t.statut] || t.statut) + (t.erreur ? " — " + t.erreur : "")));
            if (t.statut === "attente") {
              const b = document.createElement("button");
              b.className = "btn btn-sm";
              b.id = "tache-reprendre";
              b.textContent = "Reprendre";
              b.style.marginLeft = "8px";
              b.onclick = async () => {
                b.disabled = true;
                try {
                  await api("/api/script/tache/" + t.id + "/reprendre", { method: "POST" });
                } catch {}
                setTimeout(montrer, 900);
              };
              panneau.appendChild(b);
            }
          } catch {}
        };
        montrer();
        if (window.__tacheMinuteur) clearInterval(window.__tacheMinuteur);
        window.__tacheMinuteur = setInterval(montrer, 3000);
      }
    }

  const gen = root.querySelector("#gen-script");
  if (gen)
    gen.onclick = async () => {
      const t = root.querySelector("#topic");
      draft.topic = (t?.value || draft.topic || "").trim();
      if (!draft.topic) return toast("Écris un sujet ou clique sur une suggestion.", "err");
      gen.disabled = true;
      gen.innerHTML = `<span class="loader"></span> L'IA écrit…`;
      try {
        const { script } = await api("/api/script", {
          method: "POST",
          body: { styleId: draft.styleId, topic: draft.topic, targetSeconds: draft.targetSeconds, serie: seriePayload(), voiceId: voiceNow() },
        });
        draft.script = script;
        draft.video = null;
        draft.totalMs = null;
        toast("Script prêt. Relis, ajuste, puis lance la voix.", "ok");
        await paint();
      } catch (e) {
        toast(e.message, "err");
        gen.disabled = false;
        gen.innerHTML = "✨ Générer le script";
      }
    };

  const regen = root.querySelector("#regen");
  if (regen)
    regen.onclick = async () => {
      regen.disabled = true;
      regen.innerHTML = `<span class="loader"></span>`;
      try {
        const { script } = await api("/api/script", {
          method: "POST",
          body: { styleId: draft.styleId, topic: draft.topic, targetSeconds: draft.targetSeconds, serie: seriePayload(), voiceId: voiceNow() },
        });
        draft.script = script;
        await paint();
      } catch (e) {
        toast(e.message, "err");
        regen.disabled = false;
        regen.innerHTML = "↻ Régénérer";
      }
    };

  // champs du script
  if (draft.script) {
    const ft = root.querySelector("#f-title");
    if (ft) ft.oninput = (e) => (draft.script.title = e.target.value);
    const fc = root.querySelector("#f-caption");
    if (fc) fc.oninput = (e) => (draft.script.caption = e.target.value);
    root.querySelectorAll("[data-genre-role]").forEach((sel) => {
      sel.onchange = async () => {
        const d = distributionCourante();
        if (!d) return;
        const role = sel.dataset.genreRole;
        if (!role || !d[role]) return;
        d[role].genre = sel.value;
        if (draft.script) draft.script.distribution = d;
        if (draft.video) {
          try {
            const { video } = await api("/api/videos/" + draft.video.id, { method: "PATCH", body: { distribution: d } });
            draft.video = video;
            toast("Genre enregistré : " + d[role].nom + " — " + (sel.value === "m" ? "homme" : sel.value === "f" ? "femme" : "neutre") + ".", "ok");
          } catch (e) {
            toast("Genre : " + e.message, "err");
          }
        }
        paint();
      };
    });
    const fg = root.querySelector("#f-tags");
    if (fg) fg.oninput = (e) => (draft.script.hashtags = e.target.value.split(/\s+/).filter(Boolean));

    root.querySelectorAll("[data-scene]").forEach((card) => {
      const i = Number(card.dataset.scene);
      card.querySelectorAll("[data-f]").forEach((input) => {
        input.oninput = () => {
          draft.script.scenes[i][input.dataset.f] = input.value;
          if (input.dataset.f === "narration") {
            const elEst = root.querySelector("#estimation-voix");
            if (elEst) {
              const e = estimationDepuisScenes(draft.script.scenes, voiceNow(), ctxRef.state.voices || [], draft.targetSeconds || 90);
              elEst.textContent = messageEstimation(e);
              elEst.style.color = e.alerteQuota ? "#ff6b6b" : "";
              elEst.style.fontWeight = e.alerteQuota ? "700" : "";
            }
          }
        };
      });
      const del = card.querySelector("[data-del]");
      if (del)
        del.onclick = () => {
          if (draft.script.scenes.length <= 2) return toast("Garde au moins 2 scènes.", "err");
          draft.script.scenes.splice(i, 1);
          paint();
        };
    });

    const add = root.querySelector("#add-scene");
    if (add)
      add.onclick = () => {
        draft.script.scenes.push({ narration: "", text: "", emoji: st.emojis[0], mood: "neutral" });
        paint();
      };

    const vpick = root.querySelector("#voice-pick");
    if (vpick)
      vpick.onchange = () => {
        draft.voiceId = vpick.value;
        // L'estimation est repeinte tout de suite avec le débit de la voix choisie.
        const elEst = root.querySelector("#estimation-voix");
        if (elEst && draft.script) {
          const e = estimationDepuisScenes(draft.script.scenes, voiceNow(), ctxRef.state.voices || [], draft.targetSeconds || 90);
          elEst.textContent = messageEstimation(e);
          elEst.style.color = e.alerteQuota ? "#ff6b6b" : "";
          elEst.style.fontWeight = e.alerteQuota ? "700" : "";
        }
        paint();
      };

    const mk = root.querySelector("#make-video");
    if (mk)
      mk.onclick = async () => {
        mk.disabled = true;
        mk.innerHTML = `<span class="loader"></span> Création…`;
        try {
          const { video } = await api("/api/videos", {
            method: "POST",
            body: {
              ...draft.script,
              styleId: draft.styleId,
              voiceId: voiceNow(),
              source: draft.script.source,
              serie: seriePayload(),
              distribution: distributionCourante() || undefined,
            },
          });
          draft.video = video;
          toast("Vidéo créée. Génération de la voix…", "ok");
          paint();
          await genVoice(true);
        } catch (e) {
          toast(e.message, "err");
          mk.disabled = false;
          mk.innerHTML = "🎙 Créer la vidéo + voix";
        }
      };

    const resync = root.querySelector("#resync");
    if (resync)
      resync.onclick = async () => {
        try {
          const { video } = await api("/api/videos/" + draft.video.id, {
            method: "PATCH",
            body: { ...draft.script, scenes: draft.script.scenes, distribution: distributionCourante() || undefined },
          });
          draft.video = video;
          toast("Script synchronisé. Régénère la voix.", "ok");
          paint();
        } catch (e) {
          toast(e.message, "err");
        }
      };
  }

  const renderBtn = root.querySelector("#render");
  if (renderBtn) renderBtn.onclick = () => doRender();
  const reRender = root.querySelector("#re-render");
  if (reRender)
    reRender.onclick = async () => {
      await api("/api/videos/" + draft.video.id + "/reset", { method: "POST", body: {} }).catch(() => {});
      doRender();
    };
  const pub = root.querySelector("#publish");
  if (pub) pub.onclick = () => openPublish(draft.video);
  const nextPart = root.querySelector("#next-part");
  if (nextPart)
    nextPart.onclick = async () => {
      const v = draft.video;
      if (!v?.serie) return;
      draft.serie = {
        enabled: true,
        id: v.serie.id,
        titre: v.serie.titre,
        partie: Math.min(v.serie.total, v.serie.partie + 1),
        total: v.serie.total,
      };
      draft.script = null;
      draft.video = null;
      draft.totalMs = null;
      if (v.hook && !draft.topic) draft.topic = v.hook.slice(0, 80);
      paint();
      const gen = root.querySelector("#gen-script");
      if (gen) gen.click();
    };
  // Import : on lit le fichier choisi, sinon la zone de texte collée. Le POST
  // est fait avec fetch pour pouvoir lire `problems` (la liste des défauts),
  // que le helper api() ne remonte pas.
  const impGo = root.querySelector("#imp-go");
  if (impGo)
    impGo.onclick = async () => {
      const fileEl = root.querySelector("#imp-file");
      const textEl = root.querySelector("#imp-text");
      const status = root.querySelector("#imp-status");
      const box = root.querySelector("#imp-result");
      const essaiEl = root.querySelector("#imp-essai");
      const essaiStyle = !!essaiEl?.checked;
      let text = (textEl?.value || "").trim();
      const file = fileEl?.files?.[0];
      if (file) {
        try {
          text = (await file.text()).trim();
        } catch (e) {
          toast("Lecture du fichier impossible : " + e.message, "err");
          return;
        }
      }
      if (!text) return toast("Choisis un fichier ou colle un script.", "err");
      impGo.disabled = true;
      if (status) status.textContent = "Import en cours…";
      if (box) box.innerHTML = "";
      try {
        const res = await fetch("/api/videos/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, style: draft.styleId, essaiStyle }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const problems = Array.isArray(data.problems) ? data.problems : [];
          if (status) status.textContent = "";
          if (box)
            box.innerHTML = `<div class="small bad" style="font-weight:700">${esc(data.error || "Import refusé (" + res.status + ")")}</div>
              ${problems.length ? `<ul class="small" style="margin:8px 0 0 18px;line-height:1.7">${problems.map((p) => `<li>${esc(String(p))}</li>`).join("")}</ul>` : ""}`;
          return;
        }
        const c = data.checks || {};
        if (status) status.textContent = "";
        if (box) {
          const warns = Array.isArray(c.avertissements) ? c.avertissements : [];
          box.innerHTML = `<div class="small good" style="font-weight:700">Script importé : ${esc(String(c.scenes ?? "?"))} scènes, temps ${esc(String(c.temps ?? "?"))}, durée ≈ ${esc(String(c.durationS ?? "?"))} s${c.essaiStyle ? " — mode essai de style" : ""}.</div>
            ${warns.length ? `<div class="small" style="color:#b45309;margin-top:6px"><b>Avertissement :</b> ${warns.map((w) => esc(String(w))).join(" ")}</div>` : ""}
            <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
              <a class="btn btn-sm btn-primary" href="#/library">Ouvrir la bibliothèque</a>
              <span class="small dim">La voix et le rendu s'enclenchent depuis la bibliothèque, sans IA.</span>
            </div>`;
        }
        toast("Script importé : " + (c.scenes ?? "?") + " scènes.", "ok");
        if (textEl) textEl.value = "";
        if (fileEl) fileEl.value = "";
        await ctxRef.refresh();
      } catch (e) {
        toast("Import : " + e.message, "err");
        if (status) status.textContent = "";
      } finally {
        impGo.disabled = false;
      }
    };

  const restart = root.querySelector("#restart");
  const testAll = root.querySelector("#test-all");
  if (testAll)
    testAll.onclick = () => {
      const t = root.querySelector("#topic");
      if (t) t.value = "Test complet";
      draft.topic = "Test complet";
      const gen = root.querySelector("#gen-script");
      if (gen) gen.click();
    };
  if (restart)
    restart.onclick = () => {
      draft.script = null;
      draft.video = null;
      draft.totalMs = null;
      draft.progress = 0;
      paint();
    };
}

const AGENT_COLORS = ["#3b5bdb", "#e8590c", "#f0a000", "#0ca678", "#7c5cff"];

function panelAgents() {
  const runs = draft.script?.agents?.length ? draft.script.agents : draft.agents;
  if (!runs?.length) return "";
  const badge = (a) => {
    if (a.status === "ok") return `<span class="good">✓</span>`;
    if (a.status === "warn") return `<span class="warn">!</span>`;
    if (a.status === "fix") return `<span class="bad">✕</span>`;
    return "";
  };
  return `
    <div class="h-section" style="display:flex;align-items:center;justify-content:space-between">
      <span>L'équipe</span><span class="dim" style="font-weight:500">3 écrivent · 2 contrôlent</span>
    </div>
    <div class="agent-grid">
      ${runs
        .map(
          (a, i) => `
        <div class="agent-card ${a.status}" style="--agent:${AGENT_COLORS[i % AGENT_COLORS.length]}">
          <div class="agent-ava">${a.emoji}</div>
          <div class="agent-name">${esc(a.name.replace(/^Agent\s+/i, ""))} ${badge(a)}</div>
          <div class="agent-mission">${esc(a.role)}</div>
          <div class="agent-note">${esc(a.note || a.mission)}</div>
          ${a.fixes?.length ? `<div class="agent-fix">→ ${esc(a.fixes.slice(0, 2).join(" · "))}</div>` : ""}
        </div>`
        )
        .join("")}
    </div>
    <div class="hint" style="margin-top:10px">L'agent Algo mesure la durée, le rythme, la boucle et le SEO ; l'agent Garde-fou traque les marques. Avec une clé IA personnelle, le scénariste réécrit tout seul quand un contrôle échoue — en IA gratuite, les corrections s'affichent : relance la génération.</div>`;
}

async function loadTopics() {
  try {
    const { topics, groups } = await api("/api/topics?styleId=" + encodeURIComponent(draft.styleId));
    draft.topics = topics;
    draft.topicGroups = groups || [];
  } catch {}
}

async function genVoice(auto = false) {
  // Série 22 : alerte quota AVANT tout appel de voix.
  if (draft.script) {
    const e = estimationDepuisScenes(draft.script.scenes, voiceNow(), ctxRef.state.voices || [], draft.targetSeconds || 90);
    if (e.alerteQuota) toast(`Alerte quota : ${e.caracteres} caractères (limite ${3000}).`, "err");
  }
  draft.busy = "voice";
  draft.progress = 0.1;
  draft.label = "Génération de la voix…";
  paint();
  try {
    await api("/api/videos/" + draft.video.id + "/voice", { method: "POST", body: {} });
    const { video } = await api("/api/videos/" + draft.video.id);
    draft.video = video;
    const durs = await sceneDurations(video, ctxRef.state.settings.voice.speed || 1);
    // même règle que le rendu : on tient la cible de 1 min 30, quitte à respirer
    const rawMs = (durs.reduce((a, b) => a + b, 0) + durs.length * 0.3 + 1.6) * 1000;
    draft.totalMs = Math.round(Math.max(rawMs, draft.targetSeconds * 1000));
    toast("Voix générée (" + durs.length + " scènes).", "ok");
  } catch (e) {
    toast("Voix : " + e.message, "err");
  } finally {
    draft.busy = "";
    draft.label = "";
    paint();
  }
}

async function doRender() {
  const s = ctxRef.state;
  const st = style();
  if (!draft.video) return;
  draft.busy = "render";
  draft.progress = 0;
  draft.label = "Démarrage du rendu…";
  paint();
  try {
    const res = await renderAndUpload(draft.video, st, s.settings, {
      onProgress: (p, label) => {
        draft.progress = p;
        draft.label = label;
        const bar = rootRef.querySelector(".progress > i");
        if (bar) bar.style.width = Math.round(p * 100) + "%";
        const lab = rootRef.querySelector("#render-label");
        if (lab) lab.textContent = label;
        const txt = document.getElementById("render-pill-text");
        if (txt) txt.textContent = label;
      },
    });
    const { video } = await api("/api/videos/" + draft.video.id);
    draft.video = video;
    draft.totalMs = video.durationMs || draft.totalMs;
    toast(`Rendu terminé (${(res.size / 1048576).toFixed(1)} Mo).`, "ok");
    await ctxRef.refresh();
  } catch (e) {
    toast("Rendu : " + e.message, "err");
  } finally {
    draft.busy = "";
    draft.label = "";
    paint();
  }
}

export function openPublish(video) {
  const s = ctxRef.state;
  const platforms = [
    ["youtube", "YouTube Shorts", s.accounts.youtube.connected, s.accounts.youtube.browser],
    ["tiktok", "TikTok", s.accounts.tiktok.connected, s.accounts.tiktok.browser],
    ["instagram", "Instagram Reels", s.accounts.instagram.connected, false],
  ];
  modal(
    `<div class="card-head"><div class="card-title">Publier « ${esc(video.title.slice(0, 50))} »</div></div>
     <div class="stack" style="margin-top:6px">
       ${platforms
         .map(
           ([id, label, connected, browser], i) => `
         <label class="row" style="gap:10px;cursor:pointer;justify-content:flex-start;padding:9px;border:1px solid rgba(255,255,255,.08);border-radius:10px">
           <input type="checkbox" data-p="${id}" ${i === 0 ? "checked" : ""} style="width:16px;height:16px;accent-color:#8b7dff" />
           <div><div style="font-weight:650">${label}</div>
           <div class="small ${connected ? "good" : browser ? "warn" : "dim"}">${connected ? "connecté — publication automatique" : browser ? "mode navigateur — l'app prépare tout, tu valides" : "non connecté — export assisté en 1 clic"}</div></div>
         </label>`
         )
         .join("")}
       <div class="hint">L'export assisté télécharge la vidéo, copie la description et ouvre la page d'upload du réseau. Aucun compte développeur nécessaire.</div>
       ${(video.durationMs || 0) > 0 && (video.durationMs || 0) < 61000
         ? `<div class="hint warn">Cette vidéo fait ${Math.round((video.durationMs || 0) / 1000)} s : sous 1 minute, elle n'est pas monétisable.</div>`
         : ""}
       <div id="pub-results"></div>
       <div class="row end"><button class="btn" id="pub-cancel">Annuler</button><button class="btn btn-primary" id="pub-go">Publier maintenant</button></div>
     </div>`,
    {
      onMount(el, close) {
        el.querySelector("#pub-cancel").onclick = close;
        el.querySelector("#pub-go").onclick = async (e) => {
          const btn = e.currentTarget;
          const chosen = [...el.querySelectorAll("[data-p]:checked")].map((c) => c.dataset.p);
          if (!chosen.length) return toast("Choisis au moins un réseau.", "err");
          btn.disabled = true;
          btn.innerHTML = `<span class="loader"></span> Publication…`;
          try {
            const { results } = await api(`/api/videos/${video.id}/publish`, { method: "POST", body: { platforms: chosen } });
            const box = el.querySelector("#pub-results");
            box.innerHTML = results
              .map(
                (r) => `<div style="margin-top:10px;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.1)">
              <b>${r.platform}</b> — ${r.ok ? (r.assisted ? "export assisté" : "publié ✅") : "échec"}
              <div class="small muted" style="margin-top:4px">${esc(r.error || r.url || "")}</div>
              ${r.assisted ? `<div class="row" style="margin-top:8px">
                <a class="btn btn-sm" href="/media/${video.videoFile}" download>⬇ Télécharger</a>
                <button class="btn btn-sm btn-ghost" data-copy>Copier la description</button>
                <a class="btn btn-sm btn-ghost" href="${r.url}" target="_blank">Ouvrir ${r.platform}</a>
              </div>` : ""}
            </div>`
              )
              .join("");
            box.querySelectorAll("[data-copy]").forEach((b) => {
              b.onclick = () => {
                navigator.clipboard.writeText(`${video.title}\n\n${video.caption}\n\n${video.hashtags.join(" ")}`);
                toast("Description copiée.", "ok");
              };
            });
            btn.textContent = "Terminé";
            await ctxRef.refresh();
          } catch (err) {
            toast(err.message, "err");
            btn.disabled = false;
            btn.textContent = "Réessayer";
          }
        };
      },
    }
  );
}

export default {
  async mount(root, ctx) {
    ctxRef = ctx;
    rootRef = root;
    const wanted = location.hash.match(/style=([\w-]+)/);
    if (wanted && wanted[1] !== draft.styleId && ctx.state.styles.some((s) => s.id === wanted[1])) {
      draft.styleId = wanted[1];
      draft.script = null;
      draft.video = null;
      draft.topics = [];
      draft.topicGroups = [];
      draft.topic = "";
    }
    // Série 32 : ouvrir une vidéo existante dans l'écran de l'histoire
    // (#/create?video=<id>) pour revoir son script et ses 3 phrases du sens.
    const wantedVideo = location.hash.match(/video=([\w-]+)/);
    if (wantedVideo) {
      const v = (ctx.state.videos || []).find((x) => x.id === wantedVideo[1]);
      if (v) {
        draft.styleId = v.styleId || draft.styleId;
        draft.voiceId = v.voiceId || draft.voiceId;
        draft.topic = v.title || "";
        draft.video = v;
        draft.script = { ...v, scenes: v.scenes || [], relecture: v.relecture };
      }
    }
    if (!draft.topics.length) await loadTopics();
    if (!draft.agents.length) {
      try {
        const { agents } = await api("/api/agents");
        draft.agents = agents || [];
      } catch {}
    }
    await paint();
  },
};
