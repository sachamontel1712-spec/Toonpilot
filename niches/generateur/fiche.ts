/**
 * La fiche du commerçant : exemples JSON, feuille de rendez-vous, contrôles.
 * Utilisation : bun run niches/generateur/fiche.ts
 *
 * Écrit :
 *   niches/fiches/modele.json            fiche vide, dans l'ordre du rendez-vous
 *   niches/fiches/exemple-*.json         les trois exemples, avec leurs états
 *   niches/rendez-vous/questions.html    feuille d'une page, imprimable
 *
 * Vérifie surtout ce qui ne doit jamais arriver : une valeur sans état
 * « public et sûr » qui sortirait quand même dans la page. Code de sortie 1.
 */
import { mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..");

const srcFiche = await Bun.file(join(ICI, "fiche.js")).text();
const srcPalette = await Bun.file(join(ICI, "palette.js")).text();
const srcPalettes = await Bun.file(join(ICI, "palettes.js")).text();
const srcMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const fabrique = new Function(
  `${srcFiche}\n${srcPalette}\n${srcPalettes}\n${srcMoteur}\nreturn { fiche: globalThis.MontajFiche, site: globalThis.MontajVitrine, palettes: globalThis.MontajPalettes };`
)() as {
  palettes: {
    METIERS: Record<string, { nom: string; template: string }>;
    proposer: (m: string) => any[];
    parId: (id: string) => any;
  };
  fiche: {
    ETATS: Record<string, string>;
    GROUPES: {
      id: string;
      titre: string;
      quand: string;
      aide: string;
      horsSite?: boolean;
      questions: {
        id: string;
        question: string;
        genre: string;
        champ?: string;
        feuille?: boolean;
        court?: string;
        saisie?: string;
        champs?: { cle: string; nom: string; genre: string; max?: number }[];
        max?: number;
        horsSite?: boolean;
        defaut?: string;
        exemples?: [string, string][];
      }[];
    }[];
    vide: () => Fiche;
    versFiche: (p: unknown) => Fiche;
    depuisFiche: (f: Fiche) => Record<string, unknown>;
    ouvertes: (f: Fiche) => { groupe: string; id: string; question: string; etat: string }[];
    aCompleter: (f: Fiche) => { groupe: string; id: string; question: string; etat: string }[];
    IDS_PREFILL: string[];
    question: (id: string) => {
      id: string;
      question: string;
      genre: string;
      saisie?: string;
      champs?: { cle: string; nom: string; genre: string }[];
    } | null;
    GENRES: string[];
  };
  site: {
    LIGNE_MODELE: string;
    construireSite: (f: unknown, o?: { inlineCss?: boolean }) => {
      html: string;
      css: string;
      legalHtml: string;
      confidentialite: string;
      cgv: string;
      bloquants: { id: string; message: string }[];
      miseEnLigne: { id: string; message: string }[];
    };
  };
};

type QFiche = { id: string; question: string; etat: string; valeur: unknown };
type Fiche = { version: number; groupes: { id: string; titre: string; questions: QFiche[] }[]; reglages?: Record<string, unknown> };

let controles = 0;
let echecs = 0;

function verifier(nom: string, ok: boolean, detail: string) {
  controles++;
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
}

/* ---------------- les fichiers écrits ---------------- */

await mkdir(join(RACINE, "fiches"), { recursive: true });
await mkdir(join(RACINE, "rendez-vous"), { recursive: true });

const modele = fabrique.fiche.vide();
await Bun.write(
  join(RACINE, "fiches", "modele.json"),
  JSON.stringify(
    {
      _lisez_moi:
        "Fiche vide. Chaque question porte un état : public_sur (trouvé et vérifié), saisi (tapé par Sacha), a_demander (à poser pendant le rendez-vous), manquant (personne ne l'a). Seuls public_sur et saisi sortent dans la page.",
      _etats: fabrique.fiche.ETATS,
      _genres: fabrique.fiche.GENRES,
      _compte: {
        questions: fabrique.fiche.GROUPES.reduce((n, g) => n + g.questions.length, 0),
        feuille: fabrique.fiche.IDS_FEUILLE.length,
      },
      _appel:
        "La feuille d'appel : quatre blocs dans l'ordre de l'appel. Une question déjà répondue ne se repose pas. Deux marques ne bloquent pas la question : ne_sait_pas et a_rappeler.",
      _blocs: fabrique.fiche.BLOCS_APPEL,
      _appelEssentielles: fabrique.fiche.ESSENTIELLES,
      _photosMetier: fabrique.fiche.PHOTOS_METIER,
      _photos:
        "Une photo = un fichier du commerce (src) + une description (alt) + le métier concerné. Aucune image reprise d'un autre site, aucune image générique : sans fichier ou sans description, rien ne s'affiche.",
      ...modele,
    },
    null,
    2
  ) + "\n"
);

const exemples = [
  { nom: "boulanger", fiche: "donnees-boulanger.json" },
  { nom: "artisan", fiche: "donnees-artisan.json" },
  { nom: "coiffeur", fiche: "donnees-coiffeur.json" },
];
const fiches: { nom: string; plat: Record<string, unknown>; fiche: Fiche }[] = [];

for (const ex of exemples) {
  const plat = JSON.parse(await Bun.file(join(ICI, ex.fiche)).text());
  const f = fabrique.fiche.versFiche(plat);
  f.reglages = {
    template: plat.template,
    couleur: plat.couleur,
    couleur2: plat.couleur2 || "",
    palette: plat.palette || "",
    offre: plat.offre || "neuf",
    demo: !!plat.demo,
  };
  fiches.push({ nom: ex.nom, plat, fiche: f });
  await Bun.write(join(RACINE, "fiches", `exemple-${ex.nom}.json`), JSON.stringify(f, null, 2) + "\n");
}

/* ---------------- la feuille de rendez-vous ---------------- */

const feuille = [
  "<!doctype html>",
  '<html lang="fr">',
  "<head>",
  '  <meta charset="utf-8">',
  '  <meta name="viewport" content="width=device-width, initial-scale=1">',
  "  <title>Feuille de rendez-vous — Montaj Niches</title>",
  "  <style>",
  "    :root{--ink:#15181d;--muted:#5b6470;--line:#c9cfd6;--accent:#b45309}",
  "    *{box-sizing:border-box}",
  "    body{margin:0;background:#fff;color:var(--ink);font:13px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif}",
  "    .page{width:min(820px,94vw);margin:0 auto;padding:18px 0 40px}",
  "    h1{font-size:20px;margin:0 0 4px}",
  "    .sous{color:var(--muted);margin:0 0 14px;font-size:12px}",
  "    .entete{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;font-size:12px}",
  "    .entete span{flex:1;min-width:180px;border-bottom:1px solid var(--ink);padding-bottom:2px}",
  "    h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;margin:16px 0 4px;border-bottom:2px solid var(--accent);padding-bottom:3px}",
  "    .quand{color:var(--muted);font-size:11px;margin:0 0 6px}",
  "    .q{margin:0 0 7px;break-inside:avoid}",
  "    .q .int{display:flex;justify-content:space-between;gap:10px}",
  "    .q label{flex:1}",
  "    .etats{font-size:9.5px;color:var(--muted);white-space:nowrap;letter-spacing:.04em}",
  "    .ligne{border-bottom:1px solid var(--line);height:15px;margin-top:2px}",
  "    .sousbloc{break-inside:avoid}",
  "    .ligne.double{height:30px}",
  "    .aide{color:var(--muted);font-size:10.5px;margin-top:2px}",
  "    .modele{margin:0 0 6px;padding:5px 8px;border-left:3px solid var(--accent);background:#fdf6ee;font-size:10.5px;font-weight:650}",
  "    .pied{margin-top:18px;font-size:11px;color:var(--muted);border-top:1px solid var(--line);padding-top:8px}",
  "    .corps{columns:1}",
  "    .pals{display:grid;gap:3px;margin:3px 0 4px}",
  "    .pal{display:flex;align-items:center;gap:6px;font-size:10.5px;line-height:1.2}",
  "    .pal b{min-width:92px}",
  "    .pal span.nom{color:var(--muted);font-size:9.5px;min-width:96px}",
  "    .sw{display:flex;gap:2px;flex:1}",
  "    .sw i{height:11px;flex:1;border:1px solid #00000040;border-radius:2px}",
  "    @media print{.pal{font-size:7px;line-height:1.05}.pals{gap:1px;margin:1px 0 2px}.pal b{min-width:56px}.pal span.nom{font-size:7px;min-width:58px}.sw i{height:6px}.sous{margin-bottom:8px}.entete{margin-bottom:6px}.pied{margin-top:10px;padding-top:4px}.corps{margin-top:2px}body{font-size:10.5px;line-height:1.25}.page{width:auto;padding:0}h2{margin-top:6px;font-size:11px;padding-bottom:2px}.quand{font-size:8.5px;line-height:1.15;margin-bottom:2px}.q{margin-bottom:0}.ligne{height:15px;border-bottom:1px solid #3a3a3a}.ligne.double{height:28px}.corps{column-count:2;column-gap:7mm}.q,h2,.sousbloc{break-inside:avoid}h2{break-after:avoid}.pied{font-size:8px}.modele{font-size:9px;padding:2px 5px;margin-bottom:2px}a{color:inherit;text-decoration:none}@page{size:A4;margin:8mm}}",
  "  </style>",
  "</head>",
  "<body>",
  '  <div class="page">',
  "    <h1>Feuille d'appel</h1>",
  '    <p class="sous">Un commerce par feuille. Quatre blocs, dans l\'ordre d\'un appel. Écrire sur la ligne, et cocher : répondu, ne sait pas, à rappeler.</p>',
  '    <div class="entete"><span>Commerce</span><span>Date</span><span>Interlocuteur</span></div>',
  '    <div class="entete"><span>Téléphone</span><span>Offre : site neuf / refonte</span><span>Prix annoncé</span></div>',
].join("\n");

/* Ce qui s'imprime : on ne pose pas une question dont on connaît la réponse.
   Les trois questions déjà connues (nom, activité, accroche) restent dans la
   fiche, avec l'état « public et sûr » par défaut. */
const LIGNE_MODELE = fabrique.site.LIGNE_MODELE;
const surFeuille = (id: string) => fabrique.fiche.IDS_FEUILLE.indexOf(id) >= 0;
const imprimables = fabrique.fiche.GROUPES.flatMap((g) => g.questions).filter((q) => surFeuille(q.id));
const totalQuestions = fabrique.fiche.GROUPES.flatMap((g) => g.questions).length;

/* La feuille suit l'appel : quatre blocs, dans l'ordre. Une question qui n'est
   dans aucun bloc n'est plus posée sur le papier ; elle reste dans la fiche. */
function blocsFeuille(cle: string): string[] {
  return fabrique.fiche.feuilleAppel(fabrique.fiche.vide()).blocs.map((b: any) => {
    const lignes = b.posees.map((q: any) => {
      const long = q.genre === "long" || q.genre === "liste";
      return [
        '    <div class="q">',
        '      <div class="int">',
        "        <label>" + q.court + "</label>",
        '        <span class="etats">☐ répondu&nbsp;&nbsp; ☐ ne sait pas&nbsp;&nbsp; ☐ à rappeler</span>',
        "      </div>",
        '      <div class="ligne' + (long ? " double" : "") + '"></div>',
        "    </div>",
      ].join("\n");
    });
    let extra = "";
    for (const d of b.dit)
      extra +=
        '\n    <p class="modele">' +
        String(d).replace("{nom}", "…").replace("{rdvJour}", "____").replace("{rdvHeure}", "____") +
        "</p>";
    if (b.photos) {
      const p = fabrique.fiche.photosMetier(cle);
      extra += '\n    <div class="sousbloc">\n    <p class="aide">Photos à demander, avec la phrase : « ' + p.phrase + " »</p>";
      extra += p.photos.map((ph: string) => '\n    <div class="q"><label>' + ph + '</label><div class="ligne"></div></div>').join("");
      extra += "\n    </div>";
      extra +=
        '\n    <p class="aide">Trois étapes, à lui faire reformuler : « Vous appelez, je vous dis si c\'est possible, on fixe un passage, et le règlement se fait sur place. C\'est bien ça ? »</p>';
    }
    if (b.id === "absent") extra += '\n    <p class="modele">' + LIGNE_MODELE + "</p>";
    return '    <h2>' + b.titre + '</h2>\n    <p class="quand">' + b.aide + "</p>\n" + lignes.join("\n") + extra;
  });
}

const feuilleFin = [
  "",
  '    <h2>Notes libres pendant l\'appel</h2>',
  '    <div class="ligne"></div>',
  '    <div class="ligne"></div>',
  "",
  '    <h2>Après l\'appel</h2>',
  '    <div class="q"><label>Photos reçues (nombre, description)</label><div class="ligne double"></div></div>',
  '    <div class="q"><label>Ce qui reste à demander, et quand</label><div class="ligne double"></div></div>',
  '    <div class="q"><label>Accord écrit pour une refonte (oui / non, date)</label><div class="ligne"></div></div>',
  '    <p class="pied">Aucune valeur inventée : une réponse absente reste « à compléter ». Sources publiques : niches/SOURCES_PUBLIQUES.txt.</p>',
].join("\n");

/* Les trois palettes du métier, à entourer pendant l'appel. La bande se lit
   avant les questions, hors des deux colonnes. */
function bandePalettes(cle: string): string {
  const lignes = fabrique.palettes
    .proposer(cle)
    .map((p) =>
      [
        '      <div class="pal"><b>' + p.nom + "</b>",
        '<span class="nom">' + (p.schema === "mono" ? "mono" : p.schema === "analogue" ? "analogue" : "compl. divisée") + "</span>",
        '<span class="sw">' +
          [p.dominante, p.secondaire, p.profonde, p.accent, p.fond].map((c) => '<i style="background:' + c + '"></i>').join("") +
          "</span></div>",
      ].join("")
    )
    .join("\n");
  return [
    "    <h2>Palettes " + cle + " — entourer celle qui plaît</h2>",
    '    <div class="pals">',
    lignes,
    "    </div>",
  ].join("\n");
}

/* Les blocs de fin restent dans les deux colonnes : la feuille tient sur A4. */
const feuilles: Record<string, string> = {};
for (const cle of Object.keys(fabrique.palettes.METIERS)) {
  const html =
    feuille +
    '\n    <div class="corps">\n' +
    blocsFeuille(cle).join("\n") +
    "\n" +
    feuilleFin +
    "\n" +
    bandePalettes(cle) +
    "\n    </div>\n  </div>\n</body>\n</html>\n";
  feuilles[cle] = html;
  await Bun.write(join(RACINE, "rendez-vous", `questions-${cle}.html`), html);
}
await Bun.write(join(RACINE, "rendez-vous", "questions.html"), feuilles.boulanger);
console.log("Fiches et feuilles écrites dans niches/fiches/ et niches/rendez-vous/");

/* ---------------- contrôles ---------------- */

console.log("\nUne fiche vide ne montre aucune valeur :");
const videSite = fabrique.site.construireSite(fabrique.fiche.depuisFiche(fabrique.fiche.vide()), { inlineCss: false });
const hVide = videSite.html + videSite.legalHtml;
verifier("nom non inventé", !/Boulangerie|Plomberie|Studio|Votre commerce/.test(hVide), "aucun nom de commerce sur une fiche vide");
verifier("aucun métier supposé", !/Boulanger|Plombier|Coiffeur/.test(hVide), "le métier reste neutre");
verifier("aucun prix", !/€|\beuros\b/.test(hVide), "aucun montant");
verifier("aucun horaire", !/\b\d{1,2}\s?h\s?\d{2}\b/.test(hVide.replace(/<[^>]+>/g, " ")), "aucune plage horaire");
verifier("aucun téléphone", !/\b0\d(?:[ .]\d{2}){4}\b/.test(hVide), "aucun numéro");
verifier("aucun avis inventé", !/Avis fournis/.test(hVide) && /à remplir|À remplir/.test(hVide), "le bloc avis dit qu'il est à remplir");
verifier("manques annoncés", (hVide.match(/à compléter/gi) || []).length >= 3, "les réponses absentes restent visibles");

console.log("\nUne valeur sans l'état « public et sûr » ne sort pas :");
const cachee = fabrique.fiche.versFiche({
  nom: "Commerce Secret",
  telephone: "01 23 45 67 89",
  ville: "Tours",
  services: [{ nom: "Prestation cachée", prix: "99 €" }],
});
cachee.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    if (q.etat === "public_sur") q.etat = "a_demander";
  })
);
const hCachee = fabrique.site.construireSite(fabrique.fiche.depuisFiche(cachee), { inlineCss: false }).html;
verifier("nom retenu", !/Commerce Secret/.test(hCachee), "le nom existe pourtant dans la fiche");
verifier("téléphone retenu", !/01 23 45 67 89/.test(hCachee), "le numéro existe pourtant dans la fiche");
verifier("prix retenu", !/99 €/.test(hCachee), "le prix existe pourtant dans la fiche");

console.log("\nUne valeur saisie par Sacha sort, sans badge de source :");
verifier("l'état « saisi » existe et se lit", fabrique.fiche.ETATS.saisi === "Saisi par toi", String(fabrique.fiche.ETATS.saisi));
const saisie = fabrique.fiche.vide();
saisie.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    if (q.id === "ville") {
      q.valeur = "Les Herbiers";
      q.etat = "saisi";
    }
  })
);
verifier("la valeur saisie est lue", fabrique.fiche.valeur(saisie, "ville") === "Les Herbiers", String(fabrique.fiche.valeur(saisie, "ville")));
const hSaisie = fabrique.site.construireSite(fabrique.fiche.depuisFiche(saisie), { inlineCss: false }).html;
verifier("la valeur saisie sort dans la page", /Les Herbiers/.test(hSaisie), "sans elle, la commune manquerait");
verifier("une question saisie n'est plus ouverte", !fabrique.fiche.ouvertes(saisie).some((q) => q.id === "ville"), "rien à redemander");
const remis = fabrique.fiche.vide();
remis.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    if (q.id === "ville") {
      q.valeur = "Les Herbiers";
      q.etat = "a_demander";
    }
  })
);
verifier("« à demander » ne sort toujours pas", fabrique.fiche.valeur(remis, "ville") === "" && fabrique.fiche.ouvertes(remis).some((q) => q.id === "ville"), "l'ancienne valeur est ignorée");

console.log("\nL'activité et la phrase d'accroche sont deux champs :");
const deux = fabrique.fiche.vide();
deux.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    if (q.id === "accroche") {
      q.valeur = "Le pain cuit ici, chaque matin.";
      q.etat = "saisi";
    }
  })
);
verifier(
  "accroche remplie : la question d'activité reste ouverte",
  fabrique.fiche.ouvertes(deux).some((q) => q.id === "activite"),
  "l'accroche ne répond pas à l'activité"
);
verifier("les deux textes restent séparés", fabrique.fiche.valeur(deux, "activite") === "" && fabrique.fiche.valeur(deux, "accroche") === "Le pain cuit ici, chaque matin.", "deux champs, deux valeurs");

console.log("\nAu rendez-vous, une ligne par question :");
const rv = fabrique.fiche.vide();
let laissees = 0;
rv.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    if (g.id === "horaires" && laissees < 6) {
      laissees++;
      return;
    }
    q.valeur = q.genre === "liste" ? [{ nom: "réponse" }] : "réponse";
    q.etat = "saisi";
  })
);
const lignes = fabrique.fiche.aCompleter(rv);
verifier("six questions ouvertes : six lignes", lignes.length === 6, String(lignes.length));
verifier("chaque ligne porte sa question", lignes.every((l) => !!String(l.question).trim()), "pas seulement le titre du groupe");
const tousRepondus = fabrique.fiche.vide();
tousRepondus.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    q.valeur = q.genre === "liste" ? [{ nom: "réponse" }] : "réponse";
    q.etat = "saisi";
  })
);
verifier("tout répondu : la liste au rendez-vous est vide", fabrique.fiche.aCompleter(tousRepondus).length === 0, String(fabrique.fiche.aCompleter(tousRepondus).length));
verifier("le pré-remplissage reste hors de cette liste", fabrique.fiche.IDS_PREFILL.length === 8 && fabrique.fiche.aCompleter(fabrique.fiche.vide()).every((l) => fabrique.fiche.IDS_PREFILL.indexOf(l.id) < 0), "les huit champs publics ne s'y mélangent pas");
verifier("état manquant compris", fabrique.fiche.depuisFiche(cachee).nom === "", "depuisFiche rend une chaîne vide");

console.log("\nUne fiche remplie sort ses valeurs :");
for (const f of fiches) {
  const plat = fabrique.fiche.depuisFiche(f.fiche);
  const s = fabrique.site.construireSite(plat, { inlineCss: false });
  const n = fabrique.site.construireSite(plat, { inlineCss: false });
  const nom = String((plat as { nom?: string }).nom || "");
  const tel = String((plat as { telephone?: string }).telephone || "");
  verifier(
    `${f.nom} : valeurs présentes`,
    s.html.includes(nom) && (tel === "" || s.html.includes(tel)) && /€/.test(s.html),
    `${nom} · ${tel || "sans téléphone"} · ${n.html.length} o`
  );
}

console.log("\nLe modèle et la feuille restent cohérents :");
const ids = new Set<string>();
let doublon = "";
let sansChamp = "";
const champsConnus = new Set([
  "nom", "metier", "ville", "accroche", "activite", "specialite", "presentation",
  "interlocuteur", "rdvJour", "rdvHeure",
  "telephone", "email", "adresse", "codePostal", "domaine",
  "paiements", "services", "formules", "avis", "zone", "photos",
  "etapes", "horaires", "mentions", "vente",
]);
fabrique.fiche.GROUPES.forEach((g) =>
  g.questions.forEach((q) => {
    if (ids.has(q.id)) doublon = q.id;
    ids.add(q.id);
    if (q.horsSite) return;
    if (!q.champ || !champsConnus.has(q.champ)) sansChamp = q.id;
  })
);
verifier("identifiants uniques", doublon === "", doublon ? "doublon : " + doublon : ids.size + " questions");
verifier("chaque question alimente un champ", sansChamp === "", sansChamp ? "sans champ : " + sansChamp : "toutes les questions ont un champ");

const htmlFeuille = await Bun.file(join(RACINE, "rendez-vous", "questions.html")).text();
const titresBlocs = ["Ouverture", "Ce qu'il faut pour le site", "Ce qu'il n'a pas", "Pour le rendez-vous"];
const positions = titresBlocs.map((t) => htmlFeuille.indexOf("<h2>" + t + "</h2>"));
const ordreOk = positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1]));
verifier("feuille dans l'ordre de l'appel", ordreOk, titresBlocs.join(" → "));
const h2Feuille = [...htmlFeuille.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
verifier(
  "quatre blocs d'appel, pas plus",
  titresBlocs.every((t) => h2Feuille.includes(t)) && h2Feuille.length <= 7,
  h2Feuille.join(" · "),
);
const questionsManquantes = imprimables.filter((q) => !htmlFeuille.includes(q.court || q.question));
verifier(
  "toutes les questions à poser sont sur la feuille",
  questionsManquantes.length === 0,
  questionsManquantes.length ? questionsManquantes.length + " absentes" : imprimables.length + " questions imprimées sur " + totalQuestions
);
const connues = ["Nom exact du commerce", "Activité principale", "En une phrase, que fait le commerce ?"];
const restees = connues.filter((t) => htmlFeuille.includes(t));
verifier("pas de question déjà connue", restees.length === 0, restees.length ? "encore imprimées : " + restees.join(", ") : "nom, activité et accroche ne s'impriment plus");
verifier("notes libres", /Notes libres pendant l'appel/.test(htmlFeuille), "une zone pour écrire pendant l'appel");
const feuilleB = feuilles["boulanger"] || "";
const photosB = fabrique.fiche.photosMetier("boulanger");
verifier(
  "photos guidées par métier",
  photosB.photos.every((p: string) => feuilleB.includes(p)) && feuilleB.includes(photosB.phrase),
  photosB.photos.length + " photos boulanger, avec la phrase à dire",
);
verifier("reformulation proposée", /reformuler/.test(htmlFeuille), "un exemple à lire au commerçant sous les trois étapes");
verifier("feuille imprimable", /@media print/.test(htmlFeuille) && /@page/.test(htmlFeuille), "règle d'impression et marge de page");
const feuillesOk = Object.keys(fabrique.palettes.METIERS).every((cle) => {
  const html = feuilles[cle] || "";
  const liste = fabrique.palettes.proposer(cle);
  const noms = liste.every((p) => html.includes("<b>" + p.nom + "</b>"));
  const teintes = liste.every((p) => html.includes(p.dominante) && html.includes(p.accent));
  return noms && teintes && (html.match(/<i style="background:#/g) || []).length === liste.length * 5;
});
verifier(
  "feuilles : trois palettes par métier",
  feuillesOk,
  Object.keys(fabrique.palettes.METIERS).length + " feuilles (" + Object.keys(fabrique.palettes.METIERS).join(", ") + "), cinq pastilles par palette"
);
const debutAbsent = htmlFeuille.indexOf("<h2>Ce qu'il n'a pas</h2>");
const finAbsent = htmlFeuille.indexOf("<h2>", debutAbsent + 10);
const blocAbsent = debutAbsent >= 0 ? htmlFeuille.slice(debutAbsent, finAbsent > 0 ? finAbsent : undefined) : "";
verifier(
  "feuille : ligne « modèle » dans « Ce qu'il n'a pas »",
  blocAbsent.includes(LIGNE_MODELE),
  "la phrase apparaît dans le bloc de la vente en ligne"
);
const groupeVente = fabrique.fiche.GROUPES.find((g) => g.id === "vente_en_ligne");
verifier(
  "fiche : ligne « modèle » dans le groupe Vente en ligne",
  !!groupeVente && groupeVente.aide.includes(LIGNE_MODELE),
  "même phrase que le moteur, au mot près"
);
verifier(
  "feuille : la ligne n'annonce aucun conseil juridique",
  !/conforme|validé juridiquement|garanti conforme/i.test(LIGNE_MODELE),
  "« " + LIGNE_MODELE + " »"
);

/* Les services en plus ne construisent rien : ils ne sortent jamais dans la page. */
const avecServices = fabrique.fiche.versFiche({});
avecServices.groupes.forEach((g) =>
  g.questions.forEach((q) => {
    if (q.horsSite) {
      q.valeur = "Note interne confidentielle du commerce";
      q.etat = "public_sur";
    }
  })
);
const hServices = fabrique.site.construireSite(fabrique.fiche.depuisFiche(avecServices), { inlineCss: false });
const modeleJson = JSON.parse(await Bun.file(join(RACINE, "fiches", "modele.json")).text());

/* Le fichier écrit doit être identique à la source : la première clé perdue
   doit faire échouer le contrôle, avant même de parler de l'app. */
const CLES_Q = ["id", "question", "genre", "saisie", "horsSite", "options", "max", "defaut", "feuille", "court", "propose"];
function premiereClePerdue(ecrits: Record<string, unknown>[] = (modeleJson as { groupes: Record<string, unknown>[] }).groupes): string {
  const source = fabrique.fiche.GROUPES as unknown as Record<string, unknown>[];
  if (ecrits.length !== source.length) return "groupes : " + ecrits.length + " au lieu de " + source.length;
  for (let gi = 0; gi < source.length; gi++) {
    const g = source[gi];
    const e = ecrits[gi];
    for (const k of ["id", "titre", "quand", "aide"]) {
      if (JSON.stringify(g[k]) !== JSON.stringify(e[k])) return g.id + "." + k;
    }
    if ((g.horsSite === true) !== (e.horsSite === true)) return g.id + ".horsSite";
    const qs = g.questions as Record<string, unknown>[];
    const qe = e.questions as Record<string, unknown>[];
    if (qs.length !== qe.length) return g.id + ".questions : " + qe.length + " au lieu de " + qs.length;
    for (let qi = 0; qi < qs.length; qi++) {
      for (const k of CLES_Q) {
        const attendu = k === "horsSite" ? qs[qi].horsSite === true : k === "defaut" ? qs[qi].defaut || "a_demander" : qs[qi][k];
        if (JSON.stringify(attendu) !== JSON.stringify(qe[qi][k])) return g.id + "/" + qs[qi].id + "." + k;
      }
      const champs = (qs[qi].champs || []) as Record<string, unknown>[];
      const ecritsChamps = (qe[qi].champs || []) as Record<string, unknown>[];
      if (champs.length !== ecritsChamps.length) return qs[qi].id + ".champs";
      for (let ci = 0; ci < champs.length; ci++) {
        for (const k of ["cle", "nom", "genre", "max"]) {
          if (JSON.stringify(champs[ci][k]) !== JSON.stringify(ecritsChamps[ci][k])) return qs[qi].id + ".champs[" + ci + "]." + k;
        }
      }
    }
  }
  return "";
}
const perdue = premiereClePerdue();
verifier(
  "fichier identique à la source",
  perdue === "",
  perdue ? "clé perdue : " + perdue : CLES_Q.length + " clés par question, quand et aide par groupe, sous-champs compris"
);
/* Le contrôle doit savoir échouer : on retire une clé, puis tout un aide. */
const mutile = JSON.parse(JSON.stringify(modeleJson)) as { groupes: Record<string, unknown>[] };
const q0 = (mutile.groupes[3].questions as Record<string, unknown>[])[0];
delete q0.genre;
verifier("le contrôle attrape une clé perdue", premiereClePerdue(mutile.groupes) !== "", "genre retiré → " + premiereClePerdue(mutile.groupes));
const sansAide = JSON.parse(JSON.stringify(modeleJson)) as { groupes: Record<string, unknown>[] };
delete sansAide.groupes[0].aide;
verifier("le contrôle attrape un groupe amputé", premiereClePerdue(sansAide.groupes) !== "", "aide retirée → " + premiereClePerdue(sansAide.groupes));

/* Le modele doit suffire a l'app : genres, sous-champs, drapeaux. */
const genresValides = new Set(fabrique.fiche.GENRES);
const sansGenre = fabrique.fiche.GROUPES.flatMap((g) => g.questions).filter((q) => !genresValides.has(q.genre));
verifier(
  "genres valides",
  sansGenre.length === 0,
  sansGenre.length ? "hors liste : " + sansGenre.map((q) => q.id).join(", ") : fabrique.fiche.GENRES.join(", ")
);
const sansSaisie = fabrique.fiche.GROUPES.flatMap((g) => g.questions).filter((q) => !q.saisie);
verifier("chaque question dit sa saisie", sansSaisie.length === 0, "un champ se dessine sans deviner");
const listes = fabrique.fiche.GROUPES.flatMap((g) => g.questions).filter((q) => q.genre === "liste");
const champsManquants = listes.filter((q) => !q.champs || !q.champs.length || q.champs.some((c) => !c.cle || !c.nom));
verifier(
  "listes avec sous-champs lisibles",
  champsManquants.length === 0,
  listes.length + " listes : " + listes.map((q) => q.id + " (" + q.champs.map((c) => c.nom).join(", ") + ")").join(" · ")
);
const servicesPlus = fabrique.fiche.GROUPES.flatMap((g) => g.questions).filter((q) => q.horsSite === true);
/* Les notes internes sont exactement les questions du groupe « Services en plus » :
   le compte suit le fichier, il n'est pas écrit ici. */
const groupePlus = fabrique.fiche.GROUPES.find((g) => g.id === "services_en_plus");
verifier(
  "les notes internes sont les services en plus",
  !!groupePlus && servicesPlus.length === groupePlus.questions.length,
  servicesPlus.length + " questions horsSite : " + servicesPlus.map((q) => q.question).join(", ")
);
const hebergeurQ = fabrique.fiche.question("m_hebergeurChoix");
const choixHebergeurs = hebergeurQ && hebergeurQ.options ? hebergeurQ.options.map((o) => o[0]) : [];
verifier(
  "liste des hébergeurs : quatre choix, commerçant libre",
  JSON.stringify(choixHebergeurs) === JSON.stringify(["o2switch", "Infomaniak", "Cloudflare Pages", "autre"]) && hebergeurQ.propose === "o2switch",
  choixHebergeurs.join(", ") + " — proposé : " + (hebergeurQ && hebergeurQ.propose)
);
verifier(
  "« autre » ouvre trois champs libres",
  ["m_hebergeur", "m_hebergeurAdresse", "m_hebergeurTel"].every((id) => {
    const q = fabrique.fiche.question(id);
    return q && q.saisie === "texte" && q.max > 0;
  }),
  "nom, adresse et téléphone saisis à la main, sans adresse devinée"
);
const photosQ = fabrique.fiche.question("photos");
verifier(
  "photos : fichier, description, métier",
  !!photosQ && !!photosQ.champs && ["src", "alt", "metier"].every((c) => photosQ.champs.some((x) => x.cle === c)),
  "src (fichier), alt (ce qu'on voit), metier"
);
const avecPhotos = fabrique.site.construireSite(
  { nom: "Essai", metier: "artisan", ville: "Tours", photos: [{ alt: "Sans fichier" }, { src: "photo.jpg" }, { src: "bonne.jpg", alt: "Chantier fini" }] },
  { inlineCss: false }
);
verifier(
  "photo sans fichier ou sans description invisible",
  avecPhotos.html.indexOf("Sans fichier") < 0 && avecPhotos.html.indexOf("photo.jpg") < 0 && avecPhotos.html.indexOf("bonne.jpg") > 0,
  "une seule photo complète s'affiche"
);
const compte = (modeleJson as { _compte: { questions: number; feuille: number } })._compte;
const nonImprimees = fabrique.fiche.GROUPES.flatMap((g) => g.questions).filter((q) => !surFeuille(q.id)).map((q) => q.id);
verifier(
  "compte du modèle = questions imprimées + non imprimées",
  compte.questions === compte.feuille + nonImprimees.length && compte.feuille === imprimables.length,
  compte.questions + " questions, " + compte.feuille + " sur la feuille ; hors feuille : " + nonImprimees.join(", ")
);

verifier(
  "vente en ligne après services en plus",
  fabrique.fiche.GROUPES.findIndex((g) => g.id === "vente_en_ligne") === fabrique.fiche.GROUPES.findIndex((g) => g.id === "services_en_plus") + 1,
  "le groupe suit « Services en plus »"
);
verifier(
  "pas de CGV quand la fiche n'en dit rien",
  fabrique.site.construireSite(fabrique.fiche.depuisFiche(fabrique.fiche.vide()), { inlineCss: false }).cgv === "",
  "une fiche vide ne produit pas de conditions générales de vente"
);
verifier(
  "services en plus hors du site",
  !(hServices.html + hServices.legalHtml).includes("Note interne confidentielle"),
  "réservations, emporter, click and collect, fidélité, rendez-vous : notes seulement"
);
console.log(
  `  ${(modeleJson as { _compte: { questions: number } })._compte.questions} questions dans la fiche, ` +
    `${(modeleJson as { _compte: { feuille: number } })._compte.feuille} sur la feuille (compte du modèle).`
);

console.log(`\n${controles} contrôles de fiche, ${echecs} en échec.`);
if (echecs) {
  console.error(`\n${echecs} point(s) en échec.`);
  process.exit(1);
}
