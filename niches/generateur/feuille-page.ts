/**
 * La feuille d'appel, sur le papier : un seul document pour le modèle complet
 * et pour la feuille filtrée d'une fiche. Le style est ici, une fois.
 *
 * En impression : A4, deux colonnes, un bloc ne se coupe jamais entre deux
 * colonnes ou deux pages, un titre ne reste pas seul en bas, et un encadré
 * « Notes libres » ferme la page.
 */

export const CSS_FEUILLE = `
:root{--ink:#15181d;--muted:#5b6470;--line:#c9cfd6;--accent:#b45309}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:var(--ink);font:13px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif}
.page{width:min(820px,94vw);margin:0 auto;padding:18px 0 40px}
h1{font-size:20px;margin:0 0 4px}
.sous{color:var(--muted);margin:0 0 14px;font-size:12px}
.entete{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;font-size:12px}
.entete span{flex:1;min-width:180px;border-bottom:1px solid var(--ink);padding-bottom:2px}
.compte{font-size:12px;margin:0 0 8px;font-weight:650}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;margin:16px 0 4px;border-bottom:2px solid var(--accent);padding-bottom:3px}
.quand{color:var(--muted);font-size:11px;margin:0 0 6px}
.q{margin:0 0 7px;break-inside:avoid}
.q .int{display:flex;justify-content:space-between;gap:10px}
.q label{flex:1}
.etats{font-size:9.5px;color:var(--muted);white-space:nowrap;letter-spacing:.04em}
.ligne{border-bottom:1px solid var(--line);height:15px;margin-top:2px}
.ligne.double{height:30px}
.sousbloc{break-inside:avoid}
.aide{color:var(--muted);font-size:10.5px;margin-top:2px}
.modele{margin:0 0 6px;padding:5px 8px;border-left:3px solid var(--accent);background:#fdf6ee;font-size:10.5px;font-weight:650}
.pied{margin-top:18px;font-size:11px;color:var(--muted);border-top:1px solid var(--line);padding-top:8px}
.seo-local{margin:10px 0 0;padding:6px 9px;border:1px solid var(--accent);border-radius:4px;font-size:10.5px;line-height:1.3;break-inside:avoid}
.corps{columns:1}
.bloc{break-inside:avoid}
.vide{font-size:14px;margin:12px 0;padding:10px 12px;border:1px solid var(--accent);border-radius:6px}
.notes{border:1px solid var(--ink);border-radius:4px;padding:8px 10px;margin:14px 0 10px;break-inside:avoid}
.notes h2{border:0;margin:0 0 6px;padding:0;font-size:12px}
.notes ol{margin:0;padding-left:0;list-style:none;counter-reset:note}
.notes li{counter-increment:note;display:flex;align-items:flex-end;gap:6px;font-size:10.5px;color:var(--muted);margin:0 0 4px}
.notes li b{font-weight:650;color:var(--ink);min-width:12px}
.notes li span{flex:1;border-bottom:1px solid #c9cfd6;height:14px}
.rdv-suivant{display:flex;gap:10px;align-items:flex-end;font-size:11px;margin-top:8px;border-top:1px dashed #c9cfd6;padding-top:8px}
.rdv-suivant i{display:inline-block;min-width:26px;border-bottom:1px solid var(--ink);height:14px}
.pals{display:grid;gap:3px;margin:3px 0 4px}
.pal{display:flex;align-items:center;gap:6px;font-size:10.5px;line-height:1.2}
.pal b{min-width:92px}
.pal span.nom{color:var(--muted);font-size:9.5px;min-width:96px}
.sw{display:flex;gap:2px;flex:1}
.sw i{height:11px;flex:1;border:1px solid #00000040;border-radius:2px}
@media print{
  .pal{font-size:7px;line-height:1.05}
  .pals{gap:1px;margin:1px 0 2px}
  .pal b{min-width:56px}
  .pal span.nom{font-size:7px;min-width:58px}
  .sw i{height:6px}
  .sous{margin-bottom:8px}
  .entete{margin-bottom:6px}
  .pied{margin-top:10px;padding-top:4px}
  .corps{margin-top:2px;column-count:2;column-gap:7mm}
  body{font-size:9.5px;line-height:1.2}
  .page{width:auto;padding:0}
  h2{margin-top:4px;font-size:10px;padding-bottom:1px}
  .quand{font-size:8px;line-height:1.12;margin-bottom:1px}
  .q{margin-bottom:0}
  .ligne{height:12px;border-bottom:1px solid #3a3a3a}
  .ligne.double{height:22px}
  .q,h2,.sousbloc,.bloc,.notes{break-inside:avoid}
  /* Un titre ne reste jamais seul en bas d'une colonne. */
  h2{break-after:avoid}
  /* Un bloc trop haut pour la place restante commence en haut de colonne. */
  .bloc{break-before:auto}
  .pied{font-size:8px}
  .seo-local{margin:4px 0 0;padding:3px 5px;font-size:7.5px;line-height:1.15}
  .modele{font-size:8px;padding:1px 4px;margin-bottom:1px}
  .notes{margin:6px 0 4px;padding:5px 7px}
  .notes h2{font-size:10px;margin-bottom:4px}
  .notes li{font-size:8.5px;margin-bottom:1px}
  .notes li span{height:10px}
  .rdv-suivant{font-size:9px;padding-top:4px;margin-top:4px}
  a{color:inherit;text-decoration:none}
  @page{size:A4;margin:8mm}
}
`;

/** L'encadré du bas : six lignes numérotées, et le prochain rendez-vous. */
export const NOTES_LIBRES = `
    <section class="notes" data-notes-libres="1">
      <h2>Notes libres</h2>
      <ol>
        <li><b>1</b><span></span></li>
        <li><b>2</b><span></span></li>
        <li><b>3</b><span></span></li>
        <li><b>4</b><span></span></li>
        <li><b>5</b><span></span></li>
        <li><b>6</b><span></span></li>
      </ol>
      <div class="rdv-suivant" data-rdv-suivant="1">Prochain rendez-vous :
        <i class="jour"></i> / <i class="mois"></i> à <i class="heure"></i> h
      </div>
    </section>`;

export type Page = {
  /** Le titre du document, « Feuille d'appel ». */
  titre?: string;
  /** La phrase sous le titre. */
  sous: string;
  /** La ligne de compte, quand la feuille vient d'une fiche. */
  compte?: string;
  /** Les blocs, déjà rendus. */
  blocs: string;
  /** Ce qui se met sous les blocs (palettes du métier). */
  complement?: string;
  /** Une phrase à la place des blocs, quand tout est répondu. */
  vide?: string;
  /** Le pied de page. */
  pied: string;
  /** L'encadré « Après la livraison » (vrai par défaut). */
  seo?: boolean;
};

/** Le document complet : en-tête, quatre blocs, encadré de notes, pied. */
export function htmlFeuille(p: Page): string {
  return [
    "<!doctype html>",
    '<html lang="fr">',
    "<head>",
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    "  <title>" + (p.titre || "Feuille d'appel") + " — Montaj Niches</title>",
    "  <style>" + CSS_FEUILLE + "  </style>",
    "</head>",
    "<body>",
    '  <div class="page">',
    "    <h1>" + (p.titre || "Feuille d'appel") + "</h1>",
    '    <p class="sous">' + p.sous + "</p>",
    p.compte ? '    <p class="compte" data-compte="1">' + p.compte + "</p>" : "",
    '    <div class="entete"><span>Commerce</span><span>Date</span><span>Interlocuteur</span></div>',
    '    <div class="entete"><span>Téléphone</span><span>Offre : site neuf / refonte</span><span>Prix annoncé</span></div>',
    p.vide ? '    <div class="corps"><p class="vide" data-feuille-vide="1">' + p.vide + "</p></div>" : "",
    p.vide ? "" : '    <div class="corps">' + p.blocs + "\n    </div>",
    p.complement ? p.complement : "",
    p.seo === false
      ? ""
      : '    <aside class="seo-local" data-seo-local="1"><b>Après la livraison — être trouvé près d\'ici :</b> fiche Google Business (nom, ville, horaires, téléphone, photos), annuaire local, page Facebook avec la ville. Gratuit. À proposer au commerçant : ce sont ses comptes.</aside>',
    NOTES_LIBRES,
    '    <p class="pied">' + p.pied + "</p>",
    "  </div>",
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
