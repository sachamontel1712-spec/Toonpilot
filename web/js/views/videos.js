import { esc } from "../ui.js";

/**
 * « Vidéos » : l'entrée unique des outils de la chaîne.
 *
 * Les six écrans existent déjà (créer, bibliothèque, analyse, autopilote,
 * voix, styles). Ils sont rangés ici derrière une seule entrée de la barre :
 * une carte par outil, et la carte entière ouvre l'écran.
 */
export default {
  async mount(root, ctx) {
    const s = ctx.state || {};
    const counts = s.counts || {};
    const autopilote = !!s?.settings?.autopilot?.enabled;
    const videos = Number(counts.total || 0);

    const outils = [
      {
        route: "create",
        titre: "Créer une vidéo",
        phrase: "Un sujet, un script, une voix, un montage. La vidéo se fabrique ici.",
        plein: true,
      },
      {
        route: "library",
        titre: "Bibliothèque",
        phrase: "Toutes les vidéos : en attente de rendu, prêtes, publiées.",
        etat: videos + " vidéo" + (videos > 1 ? "s" : ""),
      },
      {
        route: "analytics",
        titre: "Analyse de l'algo",
        phrase: "Ce qui marche sur la chaîne, chiffres en main.",
      },
      {
        route: "autopilot",
        titre: "Autopilote",
        phrase: "La chaîne tourne seule, à heure fixe, si tu l'armes.",
        etat: autopilote ? "Actif" : "Arrêté",
      },
      { route: "voices", titre: "Voix", phrase: "La voix qui lit les scripts." },
      { route: "styles", titre: "Styles", phrase: "Le dessin qui suit chaque vidéo." },
    ];

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Vidéos</h1>
          <div class="page-sub">Les outils de la chaîne, rangés ici.</div>
        </div>
      </div>

      <div class="grid c3">
        ${outils
          .map(
            (o) => `<div class="card" data-outil="${o.route}" style="cursor:pointer">
          <div class="card-head"><div>
            <div class="card-title">${esc(o.titre)}</div>
          </div>${o.etat ? `<span class="badge ${o.etat === "Actif" ? "ready" : "draft"}">${esc(o.etat)}</span>` : ""}</div>
          <div class="card-sub">${esc(o.phrase)}</div>
          <div class="row" style="margin-top:14px;justify-content:space-between;gap:10px">
            <a class="small" href="#/${o.route}" data-lien>Ouvrir</a>
            ${o.plein ? `<button class="btn btn-sm btn-primary" data-lien>＋ Créer une vidéo</button>` : ""}
          </div>
        </div>`
          )
          .join("")}
      </div>
    `;

    root.querySelectorAll("[data-outil]").forEach((c) => {
      c.onclick = (e) => {
        // le lien et le bouton mènent au même écran ; on évite le double saut
        e.preventDefault();
        ctx.go(c.dataset.outil);
      };
    });
  },
};
