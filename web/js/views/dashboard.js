import { esc, timeAgo, toast } from "../ui.js";
import { ligneTelephone } from "../telephone.js";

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
    const tel = ligneTelephone({ lan: ctx.state.lan, hote: location.hostname, port: ctx.state.port });
    // Venue d'un lien public : la session se coupe, et on le dit.
    const lien = ctx.state.acces?.parLien ? ctx.state.acces : null;
    const finSession = lien
      ? new Date(lien.expireLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
      : "";
    const iconeCopier =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/></svg>';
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
          <div class="ligne-tel" id="ligne-tel">
            ${
              tel.etat === "reseau"
                ? `<span class="small muted">${esc(tel.texte)}</span>
                   <code class="adresse-tel" id="adresse-tel">${esc(tel.adresse)}</code>
                   <button class="copier" id="copier-tel" title="Copier l'adresse" aria-label="Copier l'adresse du téléphone">${iconeCopier}</button>
                   <span class="small dim">${esc(tel.rappel)}</span>`
                : `<span class="small muted">${esc(tel.texte)}</span>
                   <span class="small dim">${esc(tel.rappel)}</span>`
            }
          </div>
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

      ${
        lien
          ? `<div class="bandeau" style="margin-top:14px">
              <span class="bandeau-ic" aria-hidden="true">🔗</span>
              <div class="bandeau-corps">
                <div class="card-title">Ce lien est public</div>
                <div class="small muted" style="margin-top:4px">Ferme la fenêtre Montaj pour le couper. La session se termine à <b>${esc(finSession)}</b>.</div>
              </div>
            </div>`
          : ""
      }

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

    // La ligne téléphone : seule l'icône fait quelque chose, elle copie.
    const copier = root.querySelector("#copier-tel");
    if (copier) {
      copier.onclick = async () => {
        try {
          await navigator.clipboard.writeText(tel.adresse);
          copier.innerHTML = "✓";
          toast("Adresse copiée.", "ok");
        } catch {
          // sans presse-papiers, on sélectionne l'adresse : un copier manuel suffit
          const champ = root.querySelector("#adresse-tel");
          if (champ) {
            const plage = document.createRange();
            plage.selectNodeContents(champ);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(plage);
          }
          toast("Adresse sélectionnée : copie-la à la main.", "ok");
        }
        setTimeout(() => (copier.innerHTML = iconeCopier), 1600);
      };
    }
    // un bloc entier mène à son écran ; les liens à l'intérieur gardent leur route
    root.querySelectorAll(".bloc").forEach((b) => {
      b.onclick = (e) => {
        if (e.target.closest("a")) return;
        ctx.go(b.dataset.go);
      };
    });
  },
};
