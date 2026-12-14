/**
 * La feuille d'appel à imprimer pour une fiche : les questions encore sans
 * réponse, dans l'ordre des quatre blocs. La page vient de
 * niches/generateur/feuille-page.ts, le même document que le modèle complet.
 *
 * Sans identifiant de fiche, on imprime le modèle complet (routes statiques).
 */
import { htmlFeuille } from "../niches/generateur/feuille-page";
import type { ClientFiche, Fiche } from "./clients";
import { libs } from "./clients";

type Question = { id: string; court: string; genre: string; etat: string; essentielle: boolean };
type Bloc = {
  id: string;
  titre: string;
  aide: string;
  dit: string[];
  photos: boolean;
  repondues: number;
  total: number;
  marquees: number;
  posees: Question[];
};

const estLigneLongue = (q: Question) => q.genre === "long" || q.genre === "liste";

/** Une question : son intitulé, trois cases à cocher, une ligne d'écriture. */
function ligneQuestion(q: Question, poses: Set<string>): string {
  /* Les cases déjà cochées disent où en est l'appel, au crayon. */
  const case_ = (etat: string) => (poses.has(etat) ? "☑" : "☐");
  return [
    '    <div class="q">',
    '      <div class="int">',
    "        <label>" + q.court + "</label>",
    '        <span class="etats">' + case_("repondu") + " répondu&nbsp;&nbsp; " + case_("ne_sait_pas") + " ne sait pas&nbsp;&nbsp; " + case_("a_rappeler") + " à rappeler</span>",
    "      </div>",
    '      <div class="ligne' + (estLigneLongue(q) ? " double" : "") + '"></div>',
    "    </div>",
  ].join("\n");
}

/** Une section : le bloc ne se coupe ni entre deux colonnes ni entre deux pages. */
function sectionBloc(bloc: Bloc, corps: string): string {
  return [
    '    <section class="bloc" data-bloc="' + bloc.id + '">',
    "    <h2>" + bloc.titre + "</h2>",
    '    <p class="quand">' + bloc.aide + "</p>",
    corps,
    "    </section>",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

export type Feuille = { html: string; reste: number; total: number; ligne: string };

/**
 * La feuille d'une fiche : les questions ouvertes seulement.
 * Une fiche complète donne une phrase, pas une page de lignes vides.
 */
export function feuilleDeFiche(client: ClientFiche): Feuille {
  const f = libs().fiche as unknown as {
    feuilleAppel: (x: Fiche) => {
      blocs: Bloc[];
      repondues: number;
      total: number;
      marquees: number;
      essentielles: { court: string; groupe: string }[];
      ligneProgression: string;
    };
    photosMetier: (m: string) => { phrase: string; photos: string[] };
  };
  const r = f.feuilleAppel(client.fiche);
  const metier = String(
    client.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "metier")?.valeur || ""
  );
  const photos = f.photosMetier(metier);
  const nom = String(
    client.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "nom")?.valeur || ""
  ).trim();
  const reste = r.blocs.reduce((n, b) => n + b.posees.length, 0);

  let blocs = "";
  if (reste > 0) {
    blocs = r.blocs
      .filter((b) => b.posees.length > 0)
      .map((b) => {
        const parties: string[] = [];
        parties.push(b.posees.map((q) => ligneQuestion(q, new Set())).join("\n"));
        for (const d of b.dit) {
          parties.push(
            '    <p class="modele">' +
              String(d).replace("{nom}", nom || "…").replace("{rdvJour}", "____").replace("{rdvHeure}", "____") +
              "</p>"
          );
        }
        if (b.photos && photos.photos.length) {
          parties.push(
            [
              '    <div class="sousbloc">',
              '    <p class="aide">Photos à demander, avec la phrase : « ' + photos.phrase + " »</p>",
              ...photos.photos.map((p) => '    <div class="q"><label>' + p + '</label><div class="ligne"></div></div>'),
              "    </div>",
            ].join("\n")
          );
        }
        return sectionBloc(b, parties.join("\n"));
      })
      .join("\n");
  }

  const compte = [
    r.repondues + " / " + r.total + " répondu",
    r.essentielles.length + (r.essentielles.length === 1 ? " essentielle manquante" : " essentielles manquantes"),
    ...(r.marquees ? [r.marquees + (r.marquees === 1 ? " marquée" : " marquées")] : []),
  ].join(" · ");

  const html = htmlFeuille({
    titre: nom ? "Feuille d'appel — " + nom : "Feuille d'appel",
    sous: nom
      ? "Questions encore sans réponse, dans l'ordre de l'appel. Écrire sur la ligne, et cocher : répondu, ne sait pas, à rappeler."
      : "Les quatre blocs, dans l'ordre d'un appel. Écrire sur la ligne, et cocher : répondu, ne sait pas, à rappeler.",
    compte,
    blocs,
    vide:
      reste === 0
        ? "Tout est répondu : cette fiche n'a plus de question à poser. Le site peut partir en ligne."
        : "",
    pied:
      "Aucune valeur inventée : une réponse absente reste « à compléter ». La fiche complète se lit dans l'app.",
  });

  return { html, reste, total: r.total, ligne: compte };
}
