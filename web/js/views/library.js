import { api, apiRaw } from "../api.js";
import { esc, fmtDur, fmtDate, statusBadge, toast, modal, timeAgo } from "../ui.js";
import { openPublish } from "./create.js";
import { makeCoverBlob } from "../render.js";

export default {
  async mount(root, ctx) {
    let filter = "all";
    const s = ctx.state;

    const renderList = () => {
      const videos = s.videos.filter((v) =>
        filter === "all" ? true : filter === "queue" ? v.status === "needs_render" : filter === "published" ? v.status === "published" : v.status === "ready"
      );
      root.querySelector("#list").innerHTML = videos.length
        ? `<div class="grid c4">${videos
            .map((v) => {
              const st = s.styles.find((x) => x.id === v.styleId) || s.styles[0];
              return `<div class="video-card" data-id="${v.id}">
                <div class="video-thumb" style="background-image:url('/media/${v.id}.jpg?v=${encodeURIComponent(v.updatedAt || "")}'),linear-gradient(160deg,${st.palette.bg1},${st.palette.bg2});background-size:cover;background-position:center;background-repeat:no-repeat">
                  ${v.videoFile ? "" : `<span class="ph">${st.emoji}</span>`}
                </div>
                <div class="video-body">
                  <div class="video-title">${esc(v.title)}</div>
                  <div class="row" style="justify-content:space-between">
                    ${statusBadge(v.status)}
                    <span class="dim small">${v.durationMs ? fmtDur(v.durationMs) : timeAgo(v.createdAt)}</span>
                  </div>
                </div>
              </div>`;
            })
            .join("")}</div>`
        : `<div class="empty"><div class="big">🎬</div>Aucune vidéo ici.<br><button class="btn btn-sm" style="margin-top:10px" data-act="create">Créer une vidéo</button></div>`;
    };

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Bibliothèque</h1>
          <p class="page-sub">${s.videos.length} vidéo(s) · ${s.counts.ready} prête(s) · ${s.counts.published} publiée(s) · ${s.counts.queue} en attente de rendu</p>
        </div>
        <div class="row">
          <button class="btn" id="covers" title="Recompose une image de présentation pour chaque vidéo rendue">🖼 Couvertures</button>
          <button class="btn" id="refresh">↻ Actualiser</button>
          <button class="btn btn-primary" data-act="create">✚ Nouvelle vidéo</button>
        </div>
      </div>
      <div class="row" style="margin-bottom:14px">
        ${[
          ["all", "Tout"],
          ["ready", "Prêtes"],
          ["queue", "À rendre"],
          ["published", "Publiées"],
        ]
          .map(([id, label]) => `<button class="chip" data-filter="${id}">${label}</button>`)
          .join("")}
      </div>
      <div id="list"></div>`;

    root.querySelectorAll("[data-filter]").forEach((b) => {
      if (b.dataset.filter === filter) b.classList.add("on");
      b.onclick = () => {
        filter = b.dataset.filter;
        root.querySelectorAll("[data-filter]").forEach((x) => x.classList.toggle("on", x === b));
        renderList();
      };
    });
    root.querySelector("[data-act=create]").onclick = () => ctx.go("create");
    root.querySelector("#refresh").onclick = async () => {
      await ctx.refresh();
      ctx.go("library");
      ctx.toast(`${ctx.state.videos.length} vidéo(s) à jour`);
    };
    root.querySelector("#covers").onclick = async () => {
      const btn = root.querySelector("#covers");
      const list = s.videos.filter((v) => v.videoFile);
      if (!list.length) return toast("Aucune vidéo rendue pour l'instant.", "err");
      btn.disabled = true;
      let done = 0;
      for (const v of list) {
        btn.textContent = `🖼 ${done + 1}/${list.length}`;
        try {
          const stl = s.styles.find((x) => x.id === v.styleId) || s.styles[0];
          const blob = await makeCoverBlob(v, stl);
          if (blob) await apiRaw(`/api/videos/${v.id}/thumb`, blob, { "Content-Type": "image/jpeg" });
          done++;
        } catch {}
      }
      btn.disabled = false;
      btn.textContent = "🖼 Couvertures";
      toast(`${done} couverture(s) refaite(s).`, "ok");
      await ctx.refresh();
      ctx.go("library");
    };
    renderList();

    root.querySelector("#list").addEventListener("click", async (e) => {
      const card = e.target.closest("[data-id]");
      const createBtn = e.target.closest("[data-act=create]");
      if (createBtn) return ctx.go("create");
      if (!card) return;
      const video = s.videos.find((v) => v.id === card.dataset.id);
      if (!video) return;
      const st = s.styles.find((x) => x.id === video.styleId) || s.styles[0];

      modal(
        `<div class="card-head">
           <div><div class="card-title">${esc(video.title)}</div>
           <div class="card-sub">${st.name} · ${timeAgo(video.createdAt)} · ${statusBadge(video.status)}</div></div>
           <button class="btn btn-sm btn-ghost" id="x">✕</button>
         </div>
         ${video.videoFile
           ? `<div class="player-wrap"><video src="/media/${video.videoFile}" controls playsinline></video></div>`
           : `<div class="empty" style="padding:22px"><div class="big">${st.emoji}</div>${video.error ? esc(video.error) : "Pas encore rendue"}</div>`}
         <div style="margin-top:14px" class="small muted">${esc(video.hook)}</div>
         ${video.relecture?.sens ? `<div class="card" data-sens="1" style="margin-top:12px;border-left:4px solid ${video.relecture.sens.ok ? "#2e9e5b" : "#d9534f"}">
           <div class="card-title">Le sens en 3 phrases</div>
           <div class="card-sub">${video.relecture.sens.ok ? "Relecteur : OK" : "Relecteur : KO"}</div>
           <div class="stack" style="gap:6px;margin-top:8px">
             <div><b>La règle du monde :</b> ${esc(video.relecture.sens.regle || "(vide)")}</div>
             <div><b>Le but du héros et l'obstacle :</b> ${esc(video.relecture.sens.but || "(vide)")}</div>
             <div><b>Ce que change la chute :</b> ${esc(video.relecture.sens.chute || "(vide)")}</div>
           </div>
         </div>` : `<div class="card" data-sens="1" style="margin-top:12px"><div class="card-sub">Le sens en 3 phrases : pas encore de relecture pour cette vidéo.</div></div>`}
         <div class="stack" style="margin-top:14px;max-height:200px;overflow:auto">
           ${video.scenes
             .map(
               (sc, i) => `<div class="row" style="align-items:flex-start;gap:10px">
                 <span style="font-size:18px">${sc.emoji}</span>
                 <div><div style="font-weight:650;font-size:12.5px">${esc(sc.text)}</div>
                 <div class="small dim">${esc(sc.narration)}</div></div></div>`
             )
             .join("")}
         </div>
         <div class="row" style="margin-top:16px">
           ${video.videoFile ? `<button class="btn btn-primary" id="pub">🚀 Publier</button>
           <a class="btn" href="/media/${video.videoFile}" download>⬇ Télécharger</a>` : `<button class="btn btn-lime" id="render">🎬 Rendre</button>`}
           ${video.videoFile ? `<button class="btn btn-ghost" id="cover">🖼 Couverture</button>` : ""}
           <button class="btn btn-ghost" id="dup">⧉ Dupliquer</button>
           <div class="spacer"></div>
           <button class="btn btn-danger" id="del">Supprimer</button>
         </div>`,
        {
          onMount(el, close) {
            el.querySelector("#x").onclick = close;
            const pub = el.querySelector("#pub");
            if (pub) pub.onclick = () => { close(); openPublish(video); };
            const rd = el.querySelector("#render");
            if (rd) rd.onclick = async () => {
              close();
              try {
                await ctx.renderQueueItem(video);
                await ctx.refresh();
                ctx.go("library");
              } catch (err) {
                toast(err.message, "err");
              }
            };
            const cov = el.querySelector("#cover");
            if (cov) cov.onclick = async () => {
              cov.disabled = true;
              cov.textContent = "🖼 Couverture…";
              try {
                const stl = s.styles.find((x) => x.id === video.styleId) || s.styles[0];
                const blob = await makeCoverBlob(video, stl);
                if (!blob) throw new Error("image vide");
                await apiRaw(`/api/videos/${video.id}/thumb`, blob, { "Content-Type": "image/jpeg" });
                toast("Couverture refaite.", "ok");
                close();
                await ctx.refresh();
                ctx.go("library");
              } catch (e2) {
                toast("Couverture : " + e2.message, "err");
                cov.disabled = false;
                cov.textContent = "🖼 Couverture";
              }
            };
            el.querySelector("#dup").onclick = async () => {
              try {
                await api(`/api/videos/${video.id}/duplicate`, { method: "POST", body: {} });
                toast("Copie créée.", "ok");
                close();
                await ctx.refresh();
                ctx.go("library");
              } catch (e2) {
                toast(e2.message, "err");
              }
            };
            el.querySelector("#del").onclick = async () => {
              if (!confirm("Supprimer cette vidéo ?")) return;
              await api(`/api/videos/${video.id}`, { method: "DELETE" });
              close();
              await ctx.refresh();
              ctx.go("library");
            };
          },
        }
      );
    });
  },
};
