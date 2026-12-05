import { api } from "../api.js";
import { esc, toast } from "../ui.js";
import { paintStyleShots } from "../render.js";

export default {
  async mount(root, ctx) {
    const s = ctx.state;
    const ap = s.settings.autopilot;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Tes 3 styles</h1>
          <p class="page-sub">Un style = un dessin, une voix, un ton et 15 sujets prêts. Ce que tu vois sur les vignettes, c'est exactement ce que tes vidéos auront. Clique sur un style pour en faire ton style principal, et reste dessus : c'est ce qui construit ton identité auprès de l'algo.</p>
        </div>
      </div>
      <div class="style-picker">
        ${s.styles
          .map((st) => {
            const on = ap.styleIds.includes(st.id);
            return `<div class="style-tile ${on ? "on" : ""}" data-tile="${st.id}">
              <div class="style-shots">
                <div class="shot"><canvas data-shot="${st.id}:0"></canvas></div>
                <div class="shot"><canvas data-shot="${st.id}:1"></canvas></div>
                <div class="style-tick">✓</div>
              </div>
              <div class="style-meta">
                <div class="style-name">${esc(st.name)}</div>
                <div class="style-tag">${esc(st.tagline)}</div>
                <div class="small dim" style="margin-top:6px"><b>Ton :</b> ${esc(st.tone)}</div>
                ${st.note ? `<div class="small" style="margin-top:6px;color:var(--amber)">${esc(st.note)}</div>` : ""}
                <div class="row" style="margin-top:10px;gap:6px">
                  ${[st.palette.accent, st.palette.accent2, st.palette.shirt, st.palette.skin]
                    .map((c) => `<span class="swatch" style="background:${c}"></span>`)
                    .join("")}
                  <span class="small dim" style="margin-left:6px">${st.topics.length} sujets prêts</span>
                </div>
                <div class="row" style="margin-top:12px">
                  <button class="btn btn-sm btn-primary" data-use="${st.id}">Créer dans ce style</button>
                  <div class="spacer"></div>
                  <label class="row small muted" style="gap:7px;cursor:pointer">
                    <span>Autopilote</span>
                    <span class="switch ${on ? "on" : ""}" data-toggle="${st.id}"></span>
                  </label>
                </div>
              </div>
            </div>`;
          })
          .join("")}
      </div>
      <div class="card" style="margin-top:16px">
        <div class="card-head"><div><div class="card-title">Comment l'autopilote mélange les styles</div>
        <div class="card-sub">Il alterne entre les styles activés et évite les sujets déjà traités.</div></div></div>
        <div class="row">
          ${s.styles
            .map(
              (st) =>
                `<span class="chip ${ap.styleIds.includes(st.id) ? "on" : ""}">${esc(st.name)}</span>`
            )
            .join("")}
          <span class="spacer"></span>
          <button class="btn btn-sm btn-ghost" id="go-auto">Régler les créneaux →</button>
        </div>
      </div>`;

    paintStyleShots(root, s.styles);

    // clic sur une carte = ce style devient le style principal (un seul, comme la référence)
    root.querySelectorAll("[data-tile]").forEach((tile) => {
      tile.onclick = async (e) => {
        if (e.target.closest("button, label, .switch")) return;
        const id = tile.dataset.tile;
        try {
          await api("/api/settings", { method: "PATCH", body: { autopilot: { ...ap, styleIds: [id] } } });
          ap.styleIds = [id];
          root.querySelectorAll("[data-tile]").forEach((t) => t.classList.toggle("on", t.dataset.tile === id));
          root.querySelectorAll("[data-toggle]").forEach((sw) => sw.classList.toggle("on", sw.dataset.toggle === id));
          await ctx.refresh();
        } catch (err) {
          toast(err.message, "err");
        }
      };
    });

    root.querySelectorAll("[data-toggle]").forEach((el) => {
      el.onclick = async (e) => {
        e.stopPropagation();
        const id = el.dataset.toggle;
        const styleIds = ap.styleIds.includes(id) ? ap.styleIds.filter((x) => x !== id) : [...ap.styleIds, id];
        if (!styleIds.length) return toast("Garde au moins un style actif.", "err");
        el.classList.toggle("on");
        el.closest("[data-tile]")?.classList.toggle("on", styleIds.includes(id));
        try {
          await api("/api/settings", { method: "PATCH", body: { autopilot: { ...ap, styleIds } } });
          ap.styleIds = styleIds;
          await ctx.refresh();
        } catch (err) {
          toast(err.message, "err");
        }
      };
    });

    root.querySelectorAll("[data-use]").forEach((b) => {
      b.onclick = () => (location.hash = "#/create?style=" + b.dataset.use);
    });
    root.querySelector("#go-auto").onclick = () => ctx.go("autopilot");
  },
};
