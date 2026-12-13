import { api } from "../api.js";
import { esc, timeAgo } from "../ui.js";

/**
 * « Sites » : les pages écrites pour les commerces.
 *
 * Chaque fiche client écrit son site dès sa création, puis à chaque réponse.
 * Cet écran les rassemble : on voit d'un coup ce qui est prêt à montrer et ce
 * qui manque encore. Il ne crée rien et ne devine rien : il lit /api/clients.
 */
export default {
  async mount(root, ctx) {
    const { clients } = await api("/api/clients");
    const total = clients.length;
    const prets = clients.filter((c) => c.manquent === 0).length;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Sites</h1>
          <div class="page-sub">Les pages écrites pour tes commerces. ${total} site${total > 1 ? "s" : ""}, ${prets} prêt${prets > 1 ? "s" : ""} à montrer.</div>
        </div>
        <div class="row">
          ${total ? `<button class="btn" id="nouvelle">＋ Nouvelle fiche</button>` : ""}
        </div>
      </div>

      ${
        total
          ? `<div class="grid c2">${clients
              .map(
                (c) => `<div class="card">
            <div class="card-head"><div>
              <div class="card-title">${esc(c.nom)}</div>
              <div class="card-sub">${esc(c.commune || "commune à demander")}${c.metier ? " · " + esc(c.metier) : ""}</div>
            </div><span class="badge ${c.manquent === 0 ? "ready" : "queue"}">${
              c.manquent === 0 ? "Prêt à montrer" : c.manquent + " réponse" + (c.manquent > 1 ? "s" : "") + " manquante" + (c.manquent > 1 ? "s" : "")
            }</span></div>
            <div class="small muted">Site écrit ${c.siteAt ? timeAgo(c.siteAt) : "—"} · ${c.repondues}/${c.total} réponses</div>
            <div class="row" style="margin-top:12px">
              <a class="btn btn-sm btn-primary" href="${esc(c.siteUrl)}" target="_blank" rel="noopener">Voir le site</a>
              <button class="btn btn-sm btn-ghost" data-fiche="${esc(c.id)}">Ouvrir la fiche</button>
            </div>
          </div>`
              )
              .join("")}</div>`
          : `<div class="empty"><div class="big">🌐</div>Aucun site pour l'instant.<br>
              <button class="btn btn-primary" style="margin-top:12px" id="premiere">Créer une fiche</button></div>`
      }
    `;

    root.querySelector("#nouvelle")?.addEventListener("click", () => ctx.go("clients"));
    root.querySelector("#premiere")?.addEventListener("click", () => ctx.go("clients"));
    root.querySelectorAll("[data-fiche]").forEach((b) => {
      b.onclick = () => {
        location.hash = "#/clients?fiche=" + encodeURIComponent(b.dataset.fiche);
      };
    });
  },
};
