import { esc, timeAgo } from "../ui.js";

/**
 * L'accueil : un tableau de bord. Quatre chiffres en haut, puis des blocs de
 * résumé. Chaque bloc mène à l'écran de l'outil, comme une carte Atlas ouvre
 * son détail. Tout vient des fiches et des sites réels : zéro affiche zéro.
 */
export default {
  async mount(root, ctx) {
    const f = (await ctx.chargerFichiers?.()) || ctx.fichiers || {
      liste: [],
      total: 0,
      prets: 0,
      aCompleter: 0,
      manquantes: 0,
    };
    const videos = ctx.state.counts?.total || 0;
    const aCompleter = f.liste.filter((c) => c.manquent > 0);
    const recents = f.liste.slice(0, 3);

    const chiffres = [
      ["Commerces suivis", f.total, "Une fiche par commerce"],
      ["Sites prêts à montrer", f.prets, "Aucune réponse ne manque"],
      ["Fiches à compléter", f.aCompleter, "Il reste des questions"],
      ["Réponses manquantes", f.manquantes, "Toutes fiches confondues"],
    ];

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Accueil</h1>
          <div class="page-sub">Tes commerces, leurs sites, et ce qui reste à faire.</div>
        </div>
        <div class="row">
          <button class="btn btn-primary" id="nouveau">＋ Nouvelle fiche</button>
        </div>
      </div>

      <div class="chiffres">
        ${chiffres
          .map(
            ([titre, valeur, note]) => `<div class="chiffre">
              <div class="chiffre-titre">${esc(titre)}</div>
              <div class="chiffre-valeur">${valeur}</div>
              <div class="chiffre-note">${esc(note)}</div>
            </div>`
          )
          .join("")}
      </div>

      <div class="h-section">Où aller maintenant</div>
      <div class="grid c2" style="align-items:stretch">
        <div class="card bloc" data-go="clients">
          <div class="bloc-titre">Fiches à compléter</div>
          <div class="bloc-chiffre">${f.aCompleter}</div>
          <div class="bloc-phrase">${
            f.aCompleter
              ? "Ces fiches attendent des réponses avant de partir en ligne."
              : "Toutes les fiches sont complètes."
          }</div>
          <div class="bloc-lien"><a href="#/clients?filtre=manque">Voir les fiches à compléter →</a></div>
        </div>

        <div class="card bloc" data-go="sites">
          <div class="bloc-titre">Sites prêts à montrer</div>
          <div class="bloc-chiffre">${f.prets}</div>
          <div class="bloc-phrase">${
            f.prets
              ? "Ces pages peuvent se montrer au commerçant."
              : "Aucun site n'est prêt pour l'instant."
          }</div>
          <div class="bloc-lien"><a href="#/sites">Voir les sites →</a></div>
        </div>

        <div class="card bloc" data-go="clients">
          <div class="bloc-titre">Derniers commerces</div>
          ${
            recents.length
              ? `<div class="bloc-liste">${recents
                  .map(
                    (c) => `<a class="bloc-ligne" href="#/clients?fiche=${esc(c.id)}">
                      <span class="bloc-nom">${esc(c.nom)}</span>
                      <span class="small muted">${esc(c.commune || "commune à demander")} · ${timeAgo(c.updatedAt)}</span>
                    </a>`
                  )
                  .join("")}</div>`
              : `<div class="bloc-phrase">Aucun commerce suivi pour l'instant.</div>`
          }
          <div class="bloc-lien"><a href="#/clients">Voir tous les commerces →</a></div>
        </div>

        <div class="card bloc" data-go="videos">
          <div class="bloc-titre">Vidéos</div>
          <div class="bloc-chiffre">${videos}</div>
          <div class="bloc-phrase">${
            videos ? "Les vidéos de la chaîne, et les outils pour en faire." : "Aucune vidéo pour l'instant."
          }</div>
          <div class="bloc-lien"><a href="#/videos">Ouvrir les vidéos →</a></div>
        </div>
      </div>

      ${
        aCompleter.length
          ? `<div class="h-section">Ce qui manque</div>
             <div class="card">
               ${aCompleter
                 .slice(0, 4)
                 .map(
                   (c) => `<a class="bloc-ligne" href="#/clients?fiche=${esc(c.id)}">
                     <span class="bloc-nom">${esc(c.nom)}</span>
                     <span class="small muted">${c.manquent} réponse${c.manquent > 1 ? "s" : ""} à trouver</span>
                   </a>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    `;

    root.querySelector("#nouveau").onclick = () => ctx.go("clients");
    // un bloc entier mène à son écran ; les liens à l'intérieur gardent leur route
    root.querySelectorAll(".bloc").forEach((b) => {
      b.onclick = (e) => {
        if (e.target.closest("a")) return;
        ctx.go(b.dataset.go);
      };
    });
  },
};
