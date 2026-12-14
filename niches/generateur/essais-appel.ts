/**
 * La feuille d'appel, mesurée dans le navigateur : quatre blocs, une ligne de
 * compte, une question par ligne à 390 px, deux marques de 44 px, et la page
 * A4 imprimée en deux colonnes.
 *
 * Appelé par essais-ecran.ts, qui tient le serveur, Chrome et les captures.
 */

export type Outils = {
  base: string;
  clientId: string;
  envoyer: (method: string, params?: any) => Promise<any>;
  js: (expression: string) => Promise<any>;
  aller: (adresse: string) => Promise<void>;
  capture: (nom: string) => Promise<void>;
  dormir: (ms: number) => Promise<void>;
  ajouter: (id: string, ok: boolean, preuve?: string) => void;
};

const LIGNE = /^\d+ \/ \d+ répondu · \d+ (essentielle manquante|essentielles manquantes)$/;

export async function essaisAppel(o: Outils) {
  console.log("La feuille d'appel");
  await o.aller(o.base + "/#/clients?fiche=" + o.clientId);
  /* La carte se plie : pendant un appel, on l'ouvre. */
  await o.js("document.querySelector('[data-appel]').open = true");
  await o.dormir(300);

  const brut = await o.js(`(function () {
    var c = document.querySelector("[data-appel]");
    if (!c) return "absente";
    function px(el, p) { return el ? parseFloat(getComputedStyle(el)[p]) : 0; }
    var ligne = c.querySelector("[data-appel-ligne]");
    var marque = c.querySelector(".appel-marque");
    return JSON.stringify({
      ligne: (ligne || { textContent: "" }).textContent.replace(/\\s+/g, " ").trim(),
      hauteurLigne: ligne ? Math.round(ligne.getBoundingClientRect().height) : 0,
      blocs: [].map.call(c.querySelectorAll(".appel-titre"), function (b) { return b.textContent.trim(); }),
      questions: c.querySelectorAll(".appel-q").length,
      libelle: px(c.querySelector(".appel-label"), "fontSize"),
      reponse: px(c.querySelector(".appel-input"), "fontSize"),
      bouton: marque ? Math.round(marque.getBoundingClientRect().height) : 0,
      photos: c.querySelectorAll(".appel-liste li").length,
      telephonePose: !!c.querySelector("[data-appel-input='telephone']"),
      deborde: document.documentElement.scrollWidth - document.documentElement.clientWidth
    });
  })()`);

  let f: any = {};
  try {
    f = JSON.parse(String(brut));
  } catch {
    o.ajouter("la feuille d'appel ouvre la fiche", false, String(brut));
    return;
  }
  o.ajouter("la feuille d'appel ouvre la fiche", true, f.ligne);
  o.ajouter(
    "quatre blocs, dans l'ordre d'un appel",
    f.blocs.join(" > ") === "Ouverture > Ce qu'il faut pour le site > Ce qu'il n'a pas > Pour le rendez-vous",
    f.blocs.join(" > "),
  );
  o.ajouter(
    "le compte tient sur une ligne, essentielles nommées à part",
    LIGNE.test(f.ligne) && f.hauteurLigne < 40,
    f.ligne + " — " + f.hauteurLigne + " px",
  );
  o.ajouter(
    "une question par ligne, la réponse dessous, 16 px",
    f.libelle === 16 && f.reponse === 16,
    f.libelle + " px / " + f.reponse + " px, " + f.questions + " questions",
  );
  o.ajouter("les deux marques font 44 px de haut", f.bouton === 44, f.bouton + " px");
  o.ajouter("une réponse connue ne se repose pas", f.telephonePose === false, "le téléphone est déjà dans la fiche");
  o.ajouter("trois à cinq photos par métier", f.photos >= 3 && f.photos <= 5, f.photos + " photos");
  o.ajouter("la feuille ne déborde pas à 390 px", f.deborde === 0, f.deborde + " px");

  /* La capture montre la feuille au repos, avant toute marque. */
  await o.js(`document.querySelector("[data-appel]").scrollIntoView({ block: "start" })`);
  await o.dormir(400);
  await o.capture("montaj-390-appel.png");

  /* Une marque : la question sort de la feuille, et la fiche la garde. */
  const avant = f.questions;
  await o.js(`document.querySelector("[data-marque='ne_sait_pas']").click()`);
  await o.dormir(2200);
  const apres = await o.js(`(function () {
    var c = document.querySelector("[data-appel]");
    return JSON.stringify({
      questions: c.querySelectorAll(".appel-q").length,
      marquees: (c.querySelector("[data-appel-marquees]") || { textContent: "" }).textContent.trim(),
      noms: (c.querySelector("[data-appel-noms]") || { textContent: "" }).textContent.trim()
    });
  })()`);
  const a = JSON.parse(String(apres));
  o.ajouter(
    "« il ne sait pas » retire la question de la feuille",
    a.questions === avant - 1 && /question marquée/.test(a.marquees),
    avant + " → " + a.questions + " questions, " + a.marquees,
  );
  o.ajouter("les manques restent nommés, par groupe", /^Il manque : /.test(a.noms) && a.noms.length > 20, a.noms);
  /* La ligne porte maintenant le compte des marques : elle doit tenir entière. */
  const ligneMarquee = await o.js(`(function () {
    var c = document.querySelector("[data-appel-ligne]");
    if (!c) return "absente";
    return JSON.stringify({
      texte: c.textContent.replace(/\\s+/g, " ").trim(),
      hauteur: Math.round(c.getBoundingClientRect().height),
      coupe: c.scrollWidth - c.clientWidth
    });
  })()`);
  const lm = JSON.parse(String(ligneMarquee));
  o.ajouter(
    "la ligne de compte dit les marques, sur une seule ligne",
    /marquée/.test(lm.texte) && lm.hauteur < 40 && lm.coupe <= 1,
    lm.texte + " — " + lm.hauteur + " px, coupe " + lm.coupe + " px",
  );

  const fiche = await (await fetch(o.base + "/api/clients/" + o.clientId, {
    headers: { origin: o.base },
  })).json();
  const questions = (fiche.ecran?.groupes || []).flatMap((g: any) => g.questions);
  const marquee = questions.find((q: any) => q.etat === "ne_sait_pas");
  o.ajouter("la marque est enregistrée avec la fiche", !!marquee, marquee ? marquee.id + " = ne_sait_pas" : "rien");

  /* On remet l'essai en état : la fiche sert aux captures suivantes. */
  if (marquee) {
    await fetch(o.base + "/api/clients/" + o.clientId + "/answers", {
      method: "POST",
      headers: { "content-type": "application/json", origin: o.base },
      body: JSON.stringify({ id: marquee.id, etat: "a_demander" }),
    });
  }

}

/** La même feuille sur le papier : A4, deux colonnes, noir sur blanc. */
export async function essaiImpression(o: Outils) {
  console.log("La feuille A4");
  await o.envoyer("Emulation.setDeviceMetricsOverride", { width: 794, height: 1123, deviceScaleFactor: 1, mobile: false });
  await o.envoyer("Emulation.setEmulatedMedia", { media: "print" });
  await o.aller(o.base + "/feuille");
  const brut = await o.js(`(function () {
    var corps = document.querySelector(".corps");
    var cs = corps ? getComputedStyle(corps) : null;
    var q = [].slice.call(document.querySelectorAll(".q"));
    var lefts = {};
    q.forEach(function (x) { lefts[Math.round(x.getBoundingClientRect().left)] = 1; });
    var largeur = q.length ? Math.round(q[0].getBoundingClientRect().width) : 0;
    var trait = q.length ? getComputedStyle(q[0].querySelector(".ligne")).borderBottomColor : "";
    return JSON.stringify({
      colonnes: cs ? cs.columnCount : "",
      questions: q.length,
      colonnesVues: Object.keys(lefts).length,
      largeur: largeur,
      trait: trait,
      fond: getComputedStyle(document.body).backgroundColor,
      couleur: getComputedStyle(document.body).color,
      titre: (document.querySelector("h1") || { textContent: "" }).textContent.trim(),
      blocs: [].map.call(document.querySelectorAll(".corps h2"), function (h) { return h.textContent.trim(); }).slice(0, 4)
    });
  })()`);
  const a = JSON.parse(String(brut));
  o.ajouter("la feuille imprimée s'appelle « Feuille d'appel »", a.titre === "Feuille d'appel", a.titre);
  o.ajouter("A4 : deux colonnes", a.colonnes === "2" && a.colonnesVues === 2, a.colonnes + " colonnes, " + a.colonnesVues + " vues");
  o.ajouter("A4 : une colonne fait la moitié de la page", a.largeur > 330 && a.largeur < 420, a.largeur + " px de large");
  o.ajouter(
    "les quatre blocs s'impriment dans l'ordre",
    a.blocs.join(" > ") === "Ouverture > Ce qu'il faut pour le site > Ce qu'il n'a pas > Pour le rendez-vous",
    a.blocs.join(" > "),
  );
  o.ajouter("noir sur blanc", a.fond === "rgb(255, 255, 255)" && a.couleur === "rgb(21, 24, 29)", a.fond + " / " + a.couleur);
  o.ajouter("les lignes d'écriture sont visibles", a.trait === "rgb(58, 58, 58)", a.trait);
  await o.capture("montaj-a4-appel.png");
  await o.envoyer("Emulation.setEmulatedMedia", { media: "" });
  await o.envoyer("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
}
