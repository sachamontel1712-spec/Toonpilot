import { api } from "../api.js";
import { esc, fmtDate, statusBadge, toast, timeAgo } from "../ui.js";

const DAYS = [["Lun", 1], ["Mar", 2], ["Mer", 3], ["Jeu", 4], ["Ven", 5], ["Sam", 6], ["Dim", 0]];

export default {
  async mount(root, ctx) {
    const s = ctx.state;
    const ap = JSON.parse(JSON.stringify(s.settings.autopilot));
    const queue = s.videos.filter((v) => v.status === "needs_render");
    const upcoming = s.videos
      .filter((v) => v.scheduledAt && !v.publishedAt)
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
      .slice(0, 6);

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Autopilote</h1>
          <p class="page-sub">L'app trouve le sujet, écrit, génère la voix, rend la vidéo et poste — selon tes créneaux. Garde l'app ouverte : le rendu se fait sur ta machine, gratuitement.</p>
        </div>
        <div class="row">
          <div class="switch ${ap.enabled ? "on" : ""}" id="master"></div>
          <span style="font-weight:700">${ap.enabled ? "Armé" : "En pause"}</span>
        </div>
      </div>

      <div class="grid c2" style="align-items:start">
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Rythme de publication</div><div class="card-sub">Plus tu postes, plus tu as de tickets pour percer</div></div></div>
            <div class="row" style="gap:14px">
              <div class="field" style="width:130px"><label class="label">Vidéos / jour</label>
                <input class="input" id="perday" type="number" min="1" max="6" value="${ap.videosPerDay}" /></div>
              <div class="field" style="flex:1"><label class="label">Heures de poste</label>
                <div class="row" id="hours" style="gap:5px">
                  ${Array.from({ length: 24 }, (_, h) => `<button class="chip ${ap.hours.includes(h) ? "on" : ""}" data-hour="${h}" style="padding:4px 8px;font-size:11.5px">${String(h).padStart(2, "0")}</button>`).join("")}
                </div>
              </div>
            </div>
            <div class="field" style="margin-top:14px"><label class="label">Jours</label>
              <div class="row" id="days" style="gap:6px">
                ${DAYS.map(([l, d]) => `<button class="chip ${ap.days.includes(d) ? "on" : ""}" data-day="${d}">${l}</button>`).join("")}
              </div>
            </div>
            <div class="hint" style="margin-top:10px">💡 Utilise les créneaux de l'onglet « Analyse de l'algo » : l'app poste quand tes vidéos font le plus de vues.</div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Styles autorisés</div><div class="card-sub">Mélange 2 styles max pour que l'algo te reconnaisse</div></div></div>
            <div class="row">
              ${s.styles
                .map(
                  (st) => `<button class="chip ${ap.styleIds.includes(st.id) ? "on" : ""}" data-style="${st.id}">${st.emoji} ${esc(st.name)}</button>`
                )
                .join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Publication</div><div class="card-sub">TikTok et YouTube s'envoient tout seuls une fois connectés</div></div>
              <div class="switch ${ap.autoPublish ? "on" : ""}" id="autopub"></div>
            </div>
            <div class="row">
              ${[["youtube", "YouTube Shorts"], ["tiktok", "TikTok"], ["instagram", "Instagram"]]
                .map(
                  ([id, label]) => `<button class="chip ${ap.platforms.includes(id) ? "on" : ""}" data-plat="${id}">${label}${id === "instagram" ? " (assisté)" : ""}</button>`
                )
                .join("")}
            </div>
            <div class="row" style="margin-top:16px">
              <button class="btn btn-primary" id="save">Enregistrer</button>
              <button class="btn btn-lime" id="now">⚡ Générer et rendre maintenant</button>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head"><div class="card-title">File de rendu (${queue.length})</div>
              <span class="small dim">rendu local</span></div>
            ${queue.length
              ? queue
                  .map(
                    (v) => `<div class="row" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.05)">
                    <div><div style="font-weight:650;font-size:12.5px">${esc(v.title).slice(0, 46)}</div>
                    <div class="dim small">${timeAgo(v.createdAt)}</div></div>
                    <button class="btn btn-sm" data-render="${v.id}">Rendre</button>
                  </div>`
                  )
                  .join("")
              : `<div class="muted small">Rien en attente. Les vidéos de l'autopilote apparaissent ici.</div>`}
          </div>

          <div class="card">
            <div class="card-head"><div class="card-title">Programmées</div></div>
            ${upcoming.length
              ? upcoming
                  .map(
                    (v) => `<div class="row" style="justify-content:space-between;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.05)">
                    <div><div style="font-weight:600;font-size:12.5px">${esc(v.title).slice(0, 42)}</div>
                    <div class="dim small">${fmtDate(v.scheduledAt)}</div></div>${statusBadge(v.status)}</div>`
                  )
                  .join("")
              : `<div class="muted small">Aucune vidéo programmée.</div>`}
          </div>

          <div class="card">
            <div class="card-head"><div class="card-title">Journal</div><button class="btn btn-sm btn-ghost" id="clearlogs">Effacer</button></div>
            <div style="max-height:260px;overflow:auto" class="small">
              ${s.logs.length
                ? s.logs
                    .slice(0, 25)
                    .map(
                      (l) => `<div style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,.04)">
                      <span class="dim">${new Date(l.at).toLocaleTimeString("fr-FR")}</span>
                      <span class="${l.level === "error" ? "bad" : l.level === "warn" ? "warn" : ""}"> ${esc(l.msg)}</span></div>`
                    )
                    .join("")
                : `<span class="muted">Aucun événement.</span>`}
            </div>
          </div>
        </div>
      </div>`;

    const save = async (silent = false) => {
      try {
        await api("/api/settings", { method: "PATCH", body: { autopilot: ap } });
        await ctx.refresh();
        if (!silent) toast("Autopilote enregistré.", "ok");
      } catch (e) {
        toast(e.message, "err");
      }
    };

    root.querySelector("#master").onclick = async (e) => {
      ap.enabled = !ap.enabled;
      e.currentTarget.classList.toggle("on", ap.enabled);
      await save();
      ctx.go("autopilot");
      setTimeout(() => ctx.go("autopilot"), 150);
    };
    root.querySelector("#autopub").onclick = async (e) => {
      ap.autoPublish = !ap.autoPublish;
      e.currentTarget.classList.toggle("on", ap.autoPublish);
      await save(true);
    };
    root.querySelector("#perday").oninput = (e) => (ap.videosPerDay = Math.max(1, Math.min(6, Number(e.target.value) || 1)));
    root.querySelectorAll("[data-hour]").forEach((b) => {
      b.onclick = () => {
        const h = Number(b.dataset.hour);
        ap.hours = ap.hours.includes(h) ? ap.hours.filter((x) => x !== h) : [...ap.hours, h].sort((a, c) => a - c);
        b.classList.toggle("on");
      };
    });
    root.querySelectorAll("[data-day]").forEach((b) => {
      b.onclick = () => {
        const d = Number(b.dataset.day);
        ap.days = ap.days.includes(d) ? ap.days.filter((x) => x !== d) : [...ap.days, d];
        b.classList.toggle("on");
      };
    });
    root.querySelectorAll("[data-style]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.style;
        ap.styleIds = ap.styleIds.includes(id) ? ap.styleIds.filter((x) => x !== id) : [...ap.styleIds, id];
        b.classList.toggle("on");
      };
    });
    root.querySelectorAll("[data-plat]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.plat;
        ap.platforms = ap.platforms.includes(id) ? ap.platforms.filter((x) => x !== id) : [...ap.platforms, id];
        b.classList.toggle("on");
      };
    });
    root.querySelector("#save").onclick = () => save();
    root.querySelector("#now").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="loader"></span> Génération…`;
      try {
        await api("/api/autopilot/run", { method: "POST", body: {} });
        await ctx.refresh();
        toast("Vidéo générée — rendu lancé.", "ok");
        ctx.go("autopilot");
        setTimeout(() => ctx.go("autopilot"), 300);
      } catch (err) {
        toast(err.message, "err");
        btn.disabled = false;
        btn.innerHTML = "⚡ Générer et rendre maintenant";
      }
    };
    root.querySelectorAll("[data-render]").forEach((b) => {
      b.onclick = async () => {
        const v = s.videos.find((x) => x.id === b.dataset.render);
        if (!v) return;
        b.disabled = true;
        try {
          await ctx.renderQueueItem(v);
          await ctx.refresh();
          ctx.go("autopilot");
          setTimeout(() => ctx.go("autopilot"), 200);
        } catch (err) {
          toast(err.message, "err");
          b.disabled = false;
        }
      };
    });
    root.querySelector("#clearlogs").onclick = async () => {
      await api("/api/logs", { method: "DELETE" });
      ctx.go("autopilot");
      setTimeout(() => ctx.go("autopilot"), 150);
    };
  },
};
