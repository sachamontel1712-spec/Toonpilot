/**
 * La feuille imprimée, mesurée dans Chrome en mode impression : les quatre
 * blocs ne se coupent ni en colonne ni en page, l'encadré des notes fait six
 * lignes, et la page tient sur une seule A4.
 *
 * Appelé par essais-ecran.ts.
 */
import type { Outils } from "./essais-appel";

const A4 = 1123; /* 297 mm à 96 dpi */

const MESURE = `(function () {
  /* Une question a trois cases ; une ligne de photo n'en a pas. */
  var q = [].slice.call(document.querySelectorAll(".bloc .q .etats"));
  var blocs = [].slice.call(document.querySelectorAll("section.bloc")).map(function (b) {
    var r = b.getBoundingClientRect();
    var enfants = [].slice.call(b.querySelectorAll(".q, h2"));
    var gauches = {};
    enfants.forEach(function (e) { gauches[Math.round(e.getBoundingClientRect().left)] = 1; });
    var bas = 0;
    enfants.forEach(function (e) { bas = Math.max(bas, e.getBoundingClientRect().bottom); });
    return {
      id: b.getAttribute("data-bloc"),
      colonnes: Object.keys(gauches).length,
      haut: Math.round(r.top + window.scrollY),
      bas: Math.round(bas + window.scrollY),
      titre: (b.querySelector("h2") || { textContent: "" }).textContent.trim()
    };
  });
  var notes = document.querySelector("[data-notes-libres]");
  var rn = notes ? notes.getBoundingClientRect() : null;
  var corps = document.querySelector(".corps");
  var cs = corps ? getComputedStyle(corps) : null;
  return JSON.stringify({
    questions: q.length,
    colonnes: cs ? cs.columnCount : "",
    blocs: blocs,
    hauteur: Math.round(document.documentElement.scrollHeight),
    notes: notes ? (notes.querySelectorAll("li").length) : 0,
    notesHaut: rn ? Math.round(rn.top + window.scrollY) : 0,
    notesBas: rn ? Math.round(rn.bottom + window.scrollY) : 0,
    rdv: !!document.querySelector("[data-rdv-suivant]"),
    seo: !!document.querySelector("[data-seo-local]"),
    vide: !!document.querySelector("[data-feuille-vide]")
  });
})()`;

export async function essaiFeuilleImprimee(o: Outils) {
  console.log("La feuille sur le papier");
  await o.envoyer("Emulation.setDeviceMetricsOverride", { width: 794, height: A4, deviceScaleFactor: 1, mobile: false });
  await o.envoyer("Emulation.setEmulatedMedia", { media: "print" });

  /* Les trois exemples : le modèle complet, un par métier. */
  for (const metier of ["boulanger", "coiffeur", "artisan"]) {
    await o.aller(o.base + "/niches/rendez-vous/questions-" + metier + ".html");
    const m = JSON.parse(String(await o.js(MESURE)));
    const coupes = (m.blocs as any[]).filter((b) => b.colonnes > 1);
    o.ajouter(
      `A4 ${metier} : aucun bloc à cheval sur deux colonnes`,
      coupes.length === 0 && m.blocs.length === 4,
      m.blocs.map((b: any) => b.id + ":" + b.colonnes + "col").join(", "),
    );
    const horsPage = (m.blocs as any[]).filter((b) => b.bas > A4 || b.haut < 0);
    o.ajouter(
      `A4 ${metier} : aucun bloc coupé par une page`,
      horsPage.length === 0,
      "blocs de " + Math.min(...m.blocs.map((b: any) => b.haut)) + " à " + Math.max(...m.blocs.map((b: any) => b.bas)) + " px",
    );
    o.ajouter(
      `A4 ${metier} : la page tient sur une A4`,
      m.hauteur <= A4 && m.notesBas <= A4,
      m.hauteur + " px de haut, notes à " + m.notesBas + " px",
    );
    o.ajouter(
      `A4 ${metier} : six lignes de notes et le prochain rendez-vous`,
      m.notes === 6 && m.rdv === true,
      m.notes + " lignes",
    );
    o.ajouter(
      `A4 ${metier} : encadré SEO local après la livraison`,
      m.seo === true,
      m.seo ? "encadré présent" : "encadré absent",
    );
  }

  /* La feuille d'une fiche : que ce qui reste ouvert, et la ligne de compte. */
  await o.aller(o.base + "/feuille?fiche=" + o.clientId);
  const f = JSON.parse(String(await o.js(MESURE)));
  o.ajouter(
    "feuille d'une fiche : moins de questions que le modèle",
    f.questions < 27 && f.questions > 0,
    f.questions + " questions sur 27",
  );
  o.ajouter("feuille d'une fiche : la page tient sur une A4", f.hauteur <= A4, f.hauteur + " px");
  const compte = await o.js(`(function () {
    var c = document.querySelector("[data-compte]");
    return c ? c.textContent.trim() : "";
  })()`);
  o.ajouter(
    "feuille d'une fiche : la ligne de compte est imprimée",
    /^\d+ \/ \d+ répondu · \d+ essentielles? manquantes?( · \d+ marquées?)?$/.test(String(compte)),
    String(compte),
  );
  await o.capture("montaj-a4-fiche.png");

  await o.envoyer("Emulation.setEmulatedMedia", { media: "" });
  /* La même feuille sur l'écran du téléphone, pour la capture. */
  await o.envoyer("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await o.aller(o.base + "/feuille?fiche=" + o.clientId);
  await o.capture("montaj-390-feuille.png");
}
