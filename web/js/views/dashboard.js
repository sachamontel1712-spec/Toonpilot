import { api } from "../api.js";
import { fmt, fmtDate, statusBadge, esc, timeAgo, toast, modal, fmtDur } from "../ui.js";
import { paintStyleShots } from "../render.js";

export default {
  async mount(root, ctx) {
    const s = ctx.state;
    const { insights } = await api("/api/analytics/insights").catch(() => ({ insights: null }));
    const k = insights?.kpis || {};
    const recos = insights?.recommendations?.slice(0, 2) || [];
    const next = [...s.videos]
      .filter((v) => v.scheduledAt && !v.publishedAt)
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
    const recent = s.videos.slice(0, 3);
    const hero = next || s.videos.find((v) => v.videoFile) || s.videos[0] || null;
    const heroStyle =
      s.styles.find((x) => x.id === (hero?.styleId || s.settings.autopilot.styleIds[0])) || s.styles[0];
    const voiceLabel =
      s.voices.find((v) => v.id === s.settings.voice.voiceId)?.label || "voix gratuite";
    const steps = [
      ["Ta chaîne", "Nom et identité de la chaîne", !!s.settings.channelName && s.settings.channelName !== "ma_chaine", "settings"],
      ["Ton style", "Le dessin qui te suit sur chaque vidéo", s.settings.autopilot.styleIds.length === 1 || s.videos.length > 0, "styles"],
      ["Ta voix", "Écoute et choisis la voix de la chaîne", !!s.settings.setup?.voiceChosen, "voices"],
      ["Ta 1re vidéo", "Sujet, script, voix, montage", s.videos.length > 0, "create"],
      ["Posts automatiques", "Un réseau connecté ou l'autopilote armé", !!(s.accounts.youtube.connected || s.accounts.tiktok.connected || s.settings.autopilot.enabled), "autopilot"],
    ];
    // File d'attente : les créations qu'aucun fournisseur n'a pu écrire.
    // On lit state.queue ; si le serveur ne l'envoie pas, la carte disparaît
    // au lieu de casser la page.
    const queue = s.queue && typeof s.queue.pending === "number" ? s.queue : null;
    const queueItems = Array.isArray(queue?.items) ? queue.items : [];
    const heureCourte = (ts) =>
      new Date(Number(ts) || 0).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const queueCard = !queue
      ? ""
      : `<div class="bandeau" style="margin-top:14px">
          <span class="bandeau-ic" aria-hidden="true">⏳</span>
          <div class="bandeau-corps">
            <div class="card-head" style="margin-bottom:10px">
              <div><div class="card-title">Créations en attente</div>
              <div class="card-sub">Le script n'a pas pu s'écrire : la création attend son tour et repart seule.</div></div>
              <span class="badge ${queue.pending ? "queue" : "ready"}">${queue.pending ? queue.pending + " en attente" : "à jour"}</span>
            </div>
            ${queue.pending
              ? queueItems.map((it) => `
                <div style="margin-bottom:12px">
                  <div style="font-weight:650;font-size:13px">${esc(it.topic || it.videoId)}</div>
                  <div class="small muted" style="margin-top:3px">${esc(it.reason || "aucun fournisseur disponible")}</div>
                  <div class="small dim" style="margin-top:3px">Prochain essai à ${esc(heureCourte(it.nextAt))} · essai ${Number(it.tries || 0) + 1} sur 6</div>
                </div>`).join("")
              : `<div class="muted small">Aucune création en attente.</div>`}
          </div>
        </div>`;

    const ready = steps.filter((st) => st[2]).length;
    const nextStep = steps.find((st) => !st[2]);

    root.innerHTML = `
      <div class="hero">
        <div class="hero-shot">
          ${hero && hero.videoFile ? `<img src="/media/${hero.id}.jpg?v=${encodeURIComponent(hero.updatedAt || "")}" alt="" />` : `<canvas data-shot="${heroStyle.id}:0"></canvas>`}
        </div>
        <div class="hero-body">
          <div class="hero-kicker">${
            next
              ? `Prochaine sortie · ${esc(fmtDate(next.scheduledAt))} · ${s.settings.autopilot.autoPublish ? "automatique" : "à valider"}`
              : "Prêt à tourner · " + esc(heroStyle.name)
          }</div>
          <h1 class="hero-title">${esc(hero ? hero.title : "Ta chaîne, en pilote automatique.")}</h1>
          <div class="hero-meta">
            ${esc(s.settings.channelName)} · ${esc(heroStyle.name)} · ${esc(voiceLabel)} · ${s.settings.autopilot.videosPerDay || 3} vidéos par jour
            ${hero ? ` · ${statusBadge(hero.status)}` : ""}
          </div>
          <div class="hero-actions">
            <button class="btn btn-primary btn-lg" id="go-create">＋ Fabriquer une vidéo</button>
            <button class="btn btn-lg" id="watch">▶ Regarder</button>
            <button class="btn btn-lg btn-ghost" id="run-now">⚡ Générer maintenant</button>
          </div>
          <div class="hero-next">
            <div class="kpi"><div class="kpi-label">Vidéos publiées</div><div class="kpi-value">${s.counts.published}</div><div class="kpi-note">${s.counts.total} au total</div></div>
            <div class="kpi"><div class="kpi-label">Vues cumulées</div><div class="kpi-value">${fmt(k.views || 0)}</div><div class="kpi-note">${k.posts ? k.posts + " posts analysés" : "importe tes stats"}</div></div>
          </div>
        </div>
      </div>

      ${
        recent.length
          ? `<div class="h-section">Ensuite</div>
             <div class="grid c3">
               ${recent
                 .map((v) => {
                   const st = s.styles.find((x) => x.id === v.styleId) || s.styles[0];
                   return `<div class="thumb-card" data-open="${v.id}">
                     <div class="video-thumb" style="background-image:url('/media/${v.id}.jpg?v=${encodeURIComponent(v.updatedAt || "")}'),linear-gradient(160deg,${st.palette.bg1},${st.palette.bg2})">
                       ${v.videoFile ? "" : `<span class="ph">${st.emoji}</span>`}
                     </div>
                     <div class="video-body">
                       <div class="video-title">${esc(v.title)}</div>
                       <div class="dim small">${timeAgo(v.createdAt)} · ${st.name}</div>
                     </div>
                   </div>`;
                 })
                 .join("")}
             </div>`
          : `<div class="h-section">Ensuite</div>
             <div class="empty"><div class="big">🎬</div>Aucune vidéo pour l'instant.<br><button class="btn btn-primary" style="margin-top:12px" data-go="create">Fabriquer la première</button></div>`
      }

      <div class="h-section">Tes chiffres</div>
      <div class="grid c4">
        <div class="kpi"><div class="kpi-label">Médiane / vidéo</div><div class="kpi-value">${fmt(k.medianViews || 0)}</div><div class="kpi-note">${k.breakouts ? k.breakouts + " percée(s)" : "—"}</div></div>
        <div class="kpi"><div class="kpi-label">Momentum 7 j</div><div class="kpi-value ${k.momentum >= 0 ? "good" : "bad"}">${k.momentum > 0 ? "+" : ""}${k.momentum || 0} %</div><div class="kpi-note">vs semaine précédente</div></div>
        <div class="kpi"><div class="kpi-label">Prêtes à poster</div><div class="kpi-value">${s.counts.ready}</div><div class="kpi-note">rendues, en attente</div></div>
        <div class="kpi"><div class="kpi-label">Autopilote</div><div class="kpi-value">${s.settings.autopilot.enabled ? "armé" : "pause"}</div><div class="kpi-note">${(s.settings.autopilot.hours || []).length} créneau(x) par jour</div></div>
      </div>

      ${queueCard}

      <div class="grid c2" style="margin-top:14px">
        <div class="card">
          <div class="card-head"><div><div class="card-title">Prochain poste</div><div class="card-sub">${s.settings.autopilot.enabled ? "Autopilote armé" : "Autopilote en pause"}</div></div>
          <span class="badge ${s.settings.autopilot.enabled ? "ready" : "draft"}">${s.settings.autopilot.enabled ? "actif" : "pause"}</span></div>
          ${next ? `
            <div style="font-weight:650;margin-bottom:4px">${esc(next.title)}</div>
            <div class="muted small">${fmtDate(next.scheduledAt)} · ${statusBadge(next.status)}</div>
          ` : `<div class="empty" style="padding:20px"><div class="small">Aucune vidéo programmée.<br>L'autopilote prépare et poste selon tes créneaux.</div></div>`}
          <div class="row" style="margin-top:14px">
            <button class="btn btn-sm" id="go-auto">Régler l'autopilote</button>
            <button class="btn btn-sm btn-ghost" id="go-lib">Voir la bibliothèque</button>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div class="card-title">Ce que dit ton algo</div><button class="btn btn-sm btn-ghost" id="go-stats">Tout voir</button></div>
          ${recos.length ? recos.map((r) => `
            <div style="margin-bottom:12px">
              <div style="font-weight:650;font-size:13px;display:flex;gap:7px;align-items:center">
                <span class="${r.tone === "good" ? "good" : r.tone === "warn" ? "warn" : "dim"}">●</span>${esc(r.title)}
              </div>
              <div class="small muted" style="margin-top:3px">${esc(r.text)}</div>
            </div>`).join("") : `<div class="muted small">Publie quelques vidéos puis importe tes statistiques.</div>`}
        </div>
      </div>

      <div class="h-section">Ton studio</div>
      <div class="studio">
        <div class="card">
          <div class="card-head">
            <div><div class="card-title">Installation — ${ready} sur 5 prêt</div>
            <div class="card-sub">Cinq étapes, une seule fois. Ensuite ça tourne tout seul.</div></div>
            <span class="badge ${ready === 5 ? "ready" : "queue"}">${Math.round((ready / 5) * 100)} %</span>
          </div>
          <div class="studio-bar" style="margin-bottom:10px"><i style="width:${ready * 20}%"></i></div>
          <div class="setup-steps">
            ${steps
              .map(
                ([label, desc, done, route], i) => `<button class="setup-step ${done ? "done" : ""}" data-go="${route}">
                  <span class="num">${done ? "✓" : i + 1}</span>
                  <span><span style="font-weight:650;font-size:13px">${esc(label)}</span>
                  <span class="small dim" style="display:block">${esc(desc)}</span></span>
                  <span class="go">${done ? "✓" : "→"}</span>
                </button>`
              )
              .join("")}
          </div>
        </div>
        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
          <div class="assistant">
            <div class="assistant-face"></div>
            <div class="assistant-text">Salut ! Moi c'est ton <b>studio</b>. Tu choisis un style, je trouve le sujet, j'écris, je dessine, je poste. <b>10 minutes</b> à régler, une seule fois.</div>
          </div>
          <div>
            <div class="small muted" style="margin-bottom:8px">Prochaine étape :</div>
            <button class="btn btn-primary btn-block" data-go="${nextStep ? nextStep[3] : "create"}">${esc(nextStep ? nextStep[0] : "Lancer une nouvelle vidéo")}</button>
            <div class="hint" style="margin-top:8px">Trois styles, trois univers. Ce que tu vois dans l'aperçu, c'est exactement ce que la vidéo donnera.</div>
          </div>
        </div>
      </div>
    `;

    paintStyleShots(root, s.styles);

    root.querySelectorAll("#go-create").forEach((b) => (b.onclick = () => ctx.go("create")));
    root.querySelector("#go-auto").onclick = () => ctx.go("autopilot");
    root.querySelector("#go-lib").onclick = () => ctx.go("library");
    root.querySelector("#go-stats").onclick = () => ctx.go("analytics");
    root.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => ctx.go(b.dataset.go)));
    root.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => ctx.go("library")));
    root.querySelector("#watch").onclick = () => {
      const video = hero && hero.videoFile ? hero : s.videos.find((v) => v.videoFile);
      if (!video) return toast("Aucune vidéo rendue pour l'instant — fabrique la première.", "");
      modal(
        `<div class="card-head"><div><div class="card-title">${esc(video.title)}</div>
          <div class="card-sub">${fmtDur(video.durationMs)} · ${esc((s.styles.find((x) => x.id === video.styleId) || s.styles[0]).name)}</div></div></div>
         <div class="player-wrap" style="margin-top:12px"><video src="/media/${video.videoFile}" controls playsinline autoplay></video></div>`
      );
    };
    const run = root.querySelector("#run-now");
    if (run) {
      run.onclick = async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.innerHTML = `<span class="loader"></span> Génération…`;
        try {
          await api("/api/autopilot/run", { method: "POST", body: {} });
          toast("Script + voix prêts. Rendu lancé…", "ok");
          await ctx.refresh();
          ctx.go("library");
          setTimeout(() => ctx.go("library"), 300);
        } catch (err) {
          toast(err.message, "err");
        } finally {
          btn.disabled = false;
          btn.innerHTML = "⚡ Générer maintenant";
        }
      };
    }
  },
};
