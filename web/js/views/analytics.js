import { api } from "../api.js";
import { fmt, fmtDate, esc, toast, modal } from "../ui.js";

const DOW = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default {
  async mount(root, ctx) {
    const s = ctx.state;
    const { insights } = await api("/api/analytics/insights");
    const { plan } = await api("/api/strategy");
    const k = insights.kpis;
    const srcLabel = plan.source === "compte" ? "tes chiffres" : plan.source === "mixte" ? "mixte" : "repères 2026";
    // le routeur ne relance pas la vue si la route ne change pas : on la remonte nous-mêmes
    const remount = async () => {
      try {
        await ctx.refresh?.();
      } catch {}
      await this.mount(root, ctx);
    };
    const slotLabel = (i) => (i === 0 ? "priorité" : `créneau ${i + 1}`);
    const maxHeat = Math.max(1, ...insights.heat.map((h) => h.avg));

    const cellColor = (avg) => {
      const t = avg / maxHeat;
      if (!avg) return "rgba(255,255,255,.035)";
      return `rgba(139,125,255,${0.14 + 0.72 * t})`;
    };

    const heatHTML = `
      <div class="heat-wrap"><table class="heat">
        <thead><tr><th class="rowh"></th>${Array.from({ length: 24 }, (_, h) => `<th>${h % 3 === 0 ? h : ""}</th>`).join("")}</tr></thead>
        <tbody>
          ${ORDER.map((dow) => `<tr><th class="rowh">${DOW[dow]}</th>${Array.from({ length: 24 }, (_, h) => {
            const cell = insights.heat.find((x) => x.dow === dow && x.hour === h);
            const best = insights.slots[0] && insights.slots[0].dow === dow && insights.slots[0].hour === h;
            return `<td class="${cell ? "has" : ""} ${best ? "best" : ""}" style="background:${cellColor(cell?.avg || 0)}" title="${DOW[dow]} ${h}h — ${cell?.count || 0} post(s), ${fmt(cell?.avg || 0)} vues moy.">${cell ? fmt(cell.avg) : ""}</td>`;
          }).join("")}</tr>`).join("")}
        </tbody>
      </table></div>
      <div class="hint" style="margin-top:8px">Plus la case est violette, plus tes vues moyennes sont hautes à ce créneau. La case verte = ton meilleur créneau actuel.</div>`;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Analyse de l'algo</h1>
          <p class="page-sub">Quand tu perces, à quelle heure, avec quel format. ${k.posts} publication(s) analysée(s).</p>
        </div>
        <div class="row">
          <button class="btn" id="sync">⟳ Synchroniser YouTube</button>
          <button class="btn btn-primary" id="import">⬆ Importer mes stats</button>
        </div>
      </div>

      <div class="grid c4">
        <div class="kpi"><div class="kpi-label">Vues cumulées</div><div class="kpi-value">${fmt(k.views)}</div><div class="kpi-note">${k.posts} posts</div></div>
        <div class="kpi"><div class="kpi-label">Médiane</div><div class="kpi-value">${fmt(k.medianViews)}</div><div class="kpi-note">vues / vidéo</div></div>
        <div class="kpi"><div class="kpi-label">Percées</div><div class="kpi-value">${k.breakouts}</div><div class="kpi-note">≥ 3× ta médiane</div></div>
        <div class="kpi"><div class="kpi-label">Momentum</div><div class="kpi-value ${k.momentum >= 0 ? "good" : "bad"}">${k.momentum > 0 ? "+" : ""}${k.momentum} %</div><div class="kpi-note">7 derniers jours</div></div>
      </div>

      <div class="h-section">Plan de publication <span class="dim small">· ${srcLabel} · ${Math.round(plan.confidence * 100)} % de tes chiffres</span></div>
      <div class="card">
        <div class="row" style="gap:14px;align-items:flex-end;flex-wrap:wrap">
          ${plan.hours
            .map(
              (h, i) => `<div style="min-width:92px">
              <div class="small muted">${slotLabel(i)}</div>
              <div style="font-size:30px;font-weight:800;line-height:1.1;color:${i === 0 ? "#a99bff" : "#fff"}">${String(h).padStart(2, "0")}<span style="font-size:14px;font-weight:600">h</span></div>
              <div class="small dim">Paris</div></div>`
            )
            .join("")}
          <div class="spacer"></div>
          <div style="text-align:right">
            ${plan.applied.matches
              ? `<span class="good small">✓ déjà appliqué à l'autopilote</span>`
              : `<div class="small muted" style="margin-bottom:8px">Autopilote actuel : ${plan.applied.hours.map((h) => String(h).padStart(2, "0") + "h").join(", ")}</div>`}
            <button class="btn btn-primary" id="apply-plan">${plan.applied.matches ? "Recalculer et appliquer" : "Appliquer à l'autopilote"}</button>
          </div>
        </div>
        <div class="hint" style="margin-top:10px">Le plan se recalcule toutes les 6 h : une fois appliqué, les horaires et la niche de l'autopilote suivent tes nouvelles stats sans intervention.</div>

        <div class="h-section" style="margin:18px 0 8px">Niches, par ordre de priorité</div>
        ${plan.styles
          .map(
            (s) => `<div class="row" style="gap:10px;margin-bottom:8px">
            <div style="width:150px;font-weight:600;font-size:13px">${esc(s.name)}</div>
            <div style="flex:1;height:8px;border-radius:6px;background:rgba(255,255,255,.07);overflow:hidden">
              <div style="height:100%;width:${Math.round((s.weight / Math.max(...plan.styles.map((x) => x.weight))) * 100)}%;background:${s.styleId === plan.focusStyleId ? "#8b7dff" : "rgba(139,125,255,.45)"}"></div>
            </div>
            <div class="small muted" style="width:210px;text-align:right">${esc(s.reason)}</div>
          </div>`
          )
          .join("")}

        <div class="h-section" style="margin:18px 0 8px">Sujets ajustés sur la niche à pousser</div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${plan.topics
            .map((t) => `<span class="chip" style="padding:6px 10px;border-radius:20px;background:rgba(255,255,255,.06);font-size:12.5px">${esc(t)}</span>`)
            .join("")}
        </div>
        <div class="hint" style="margin-top:10px">${esc(plan.format.note)}</div>

        <div class="h-section" style="margin:18px 0 8px">Repères utilisés quand tes stats manquent</div>
        <div class="small muted" style="line-height:1.7">
          ${plan.benchmarks
            .slice(0, 4)
            .map((b) => `• <b>${esc(b.label)}</b> : ${esc(b.value)} <span class="dim">(${esc(b.source)})</span>`)
            .join("<br>")}
        </div>
      </div>

      <div class="h-section">Carte des créneaux (vues moyennes)</div>
      <div class="card">${heatHTML}</div>

      <div class="grid c2" style="margin-top:14px">
        <div class="card">
          <div class="card-head"><div class="card-title">Tes meilleurs créneaux</div></div>
          ${insights.slots.length
            ? `<table class="table"><thead><tr><th>Créneau</th><th>Posts</th><th style="text-align:right">Vues moy.</th></tr></thead><tbody>
              ${insights.slots
                .slice(0, 6)
                .map(
                  (x) =>
                    `<tr><td><b>${DOW[x.dow]}</b> ${String(x.hour).padStart(2, "0")} h</td><td>${x.count}</td><td style="text-align:right" class="${x.avg >= k.medianViews ? "good" : ""}">${fmt(x.avg)}</td></tr>`
                )
                .join("")}
            </tbody></table>`
            : `<div class="muted small">Pas encore de données.</div>`}
        </div>
        <div class="card">
          <div class="card-head"><div class="card-title">Format qui marche</div></div>
          ${insights.durations.length
            ? `<table class="table"><thead><tr><th>Durée</th><th>Posts</th><th style="text-align:right">Vues moy.</th></tr></thead><tbody>
              ${insights.durations.map((d) => `<tr><td>${d.bucket}</td><td>${d.count}</td><td style="text-align:right">${fmt(d.avg)}</td></tr>`).join("")}
            </tbody></table>`
            : `<div class="muted small">La durée est lue dans tes exports CSV (colonne « duration »).</div>`}
          ${insights.styles.length ? `<div class="h-section" style="margin:16px 0 8px">Par style</div>
            <table class="table"><tbody>${insights.styles.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.count}</td><td style="text-align:right">${fmt(x.avg)}</td></tr>`).join("")}</tbody></table>` : ""}
        </div>
      </div>

      <div class="h-section">Tes percées</div>
      <div class="card">
        ${insights.breakouts.length
          ? `<table class="table"><thead><tr><th>Vidéo</th><th>Quand</th><th style="text-align:right">Vues</th><th style="text-align:right">× médiane</th></tr></thead><tbody>
            ${insights.breakouts
              .map((b) => {
                const d = new Date(b.at);
                return `<tr><td>${esc(b.title).slice(0, 70)}</td><td class="muted small">${DOW[d.getDay()]} ${String(d.getHours()).padStart(2, "0")} h · ${d.toLocaleDateString("fr-FR")}</td>
                <td style="text-align:right"><b>${fmt(b.views)}</b></td><td style="text-align:right" class="good">${(b.views / Math.max(1, k.medianViews)).toFixed(1)}×</td></tr>`;
              })
              .join("")}
          </tbody></table>`
          : `<div class="muted small">Aucune percée détectée pour l'instant (seuil : 3× ta médiane). C'est normal sous ~10 publications.</div>`}
      </div>

      <div class="h-section">Ce que ça change concrètement</div>
      <div class="grid c2">
        ${insights.recommendations
          .map(
            (r) => `<div class="card tight">
            <div class="row" style="gap:8px"><span class="${r.tone === "good" ? "good" : r.tone === "warn" ? "warn" : "dim"}">●</span>
            <div style="font-weight:700;font-size:13.5px">${esc(r.title)}</div></div>
            <div class="small muted" style="margin-top:6px">${esc(r.text)}</div>
          </div>`
          )
          .join("")}
      </div>

      <div class="row" style="margin-top:26px">
        <button class="btn btn-ghost btn-sm" id="reset">Effacer les données importées</button>
        <div class="spacer"></div>
        <span class="dim small">Sources : export CSV TikTok / YouTube Studio, ou API YouTube (clé gratuite)</span>
      </div>
    `;

    root.querySelector("#apply-plan").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="loader"></span> Application…`;
      try {
        const res = await api("/api/strategy/apply", { method: "POST", body: {} });
        toast(
          `Autopilote réglé : ${res.plan.hours.map((h) => String(h).padStart(2, "0") + "h").join(", ")} · niche ${res.plan.styles.find((s) => s.styleId === res.plan.focusStyleId)?.name || ""}.`,
          "ok"
        );
        await remount();
      } catch (err) {
        toast(err.message, "err");
        btn.disabled = false;
        btn.textContent = "Appliquer à l'autopilote";
      }
    };

    root.querySelector("#import").onclick = () => {
      modal(
        `<div class="card-head"><div><div class="card-title">Importer tes statistiques</div>
          <div class="card-sub">Export gratuit depuis TikTok Studio ou YouTube Studio (fichier .csv)</div></div></div>
         <div class="drop" id="drop">Dépose ton CSV ici ou clique pour choisir un fichier</div>
         <input type="file" id="file" accept=".csv,.txt" style="display:none" />
         <div class="field" style="margin-top:12px"><label class="label">…ou colle le contenu</label>
         <textarea class="textarea" id="paste" rows="6" placeholder="Date,Vues,Likes,..."></textarea></div>
         <div class="row" style="margin-top:10px">
           <select class="select" id="platform" style="width:180px">
             <option value="tiktok">TikTok</option><option value="youtube">YouTube</option><option value="instagram">Instagram</option>
           </select>
           <div class="spacer"></div>
           <button class="btn btn-primary" id="go">Importer</button>
         </div>
         <div class="hint" style="margin-top:10px">Colonnes reconnues automatiquement : date / post time / date de publication + views / vues, likes, comments, shares, duration, title.</div>`,
        {
          onMount(el, close) {
            const file = el.querySelector("#file");
            const drop = el.querySelector("#drop");
            const paste = el.querySelector("#paste");
            drop.onclick = () => file.click();
            drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("hover"); };
            drop.ondragleave = () => drop.classList.remove("hover");
            drop.ondrop = async (e) => {
              e.preventDefault();
              drop.classList.remove("hover");
              const f = e.dataTransfer.files[0];
              if (f) paste.value = await f.text();
            };
            file.onchange = async () => {
              if (file.files[0]) paste.value = await file.files[0].text();
            };
            el.querySelector("#go").onclick = async (e2) => {
              const btn = e2.currentTarget;
              btn.disabled = true;
              btn.innerHTML = `<span class="loader"></span> Analyse…`;
              try {
                const res = await api("/api/analytics/import", {
                  method: "POST",
                  body: { csv: paste.value, platform: el.querySelector("#platform").value },
                });
                toast(`${res.imported} ligne(s) importée(s)${res.skipped ? `, ${res.skipped} ignorée(s)` : ""}.`, "ok");
                close();
                await remount();
              } catch (err) {
                toast(err.message, "err");
                btn.disabled = false;
                btn.textContent = "Importer";
              }
            };
          },
        }
      );
    };

    root.querySelector("#sync").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="loader"></span> Sync…`;
      try {
        const res = await api("/api/analytics/sync", { method: "POST", body: {} });
        toast(`${res.imported} vidéo(s) récupérée(s) depuis « ${res.channel || "ta chaîne"} ».`, "ok");
        await remount();
      } catch (err) {
        toast(err.message, "err");
        btn.disabled = false;
        btn.textContent = "⟳ Synchroniser YouTube";
      }
    };

    root.querySelector("#reset").onclick = async () => {
      if (!confirm("Effacer toutes les stats (vidéos et imports) ?")) return;
      await api("/api/analytics/reset", { method: "POST", body: {} });
      toast("Données effacées.", "ok");
      await remount();
    };
  },
};
