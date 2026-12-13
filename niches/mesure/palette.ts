/**
 * Mesure des couleurs d'une capture d'écran — Montaj / outil « Niches ».
 *
 * Utilisation :
 *   bun run niches/mesure/palette.ts niches/captures/*.png
 *   bun run niches/mesure/palette.ts niches/captures/*.png --txt niches/mesure/RESULTATS.txt
 *
 * Ce que l'outil affiche, pour chaque image :
 *  - le nombre de teintes dominantes, regroupées par 30° (une teinte compte si
 *    elle couvre au moins 3 % des pixels colorés) ;
 *  - la saturation moyenne des pixels colorés ;
 *  - la part de pixels très saturés, texte exclu (voir ci-dessous) ;
 *  - la part de la surface occupée par la 1re, la 2e et la 3e teinte ;
 *  - la part de neutres (blanc, gris, noir).
 *
 * Définitions, pour que les chiffres veuillent dire quelque chose :
 *  - coloré  : saturation ≥ 0,15 et clarté entre 0,12 et 0,94. Le texte noir
 *              et le fond blanc tombent donc hors du compte, sans découpage
 *              de l'image : c'est une approximation, pas un masque de texte.
 *  - très saturé : saturation ≥ 0,60 et clarté entre 0,12 et 0,90.
 *  - les parts de surface sont comptées sur tous les pixels de l'image.
 *
 * Aucune dépendance hors Node/Bun. Ne lit que des fichiers locaux.
 */
import { lirePng, type Image } from "./png.ts";

export type Seau = { teinte: number; nom: string; partColores: number; partSurface: number; pixels: number };

export type Mesure = {
  fichier: string;
  largeur: number;
  hauteur: number;
  pixels: number;
  colores: number;
  teintes: Seau[];
  teintesDominantes: number;
  saturationMoyenne: number;
  tresSatures: number;
  neutres: number;
};

const NOMS_TEINTES: Record<number, string> = {
  0: "rouge",
  30: "orange",
  60: "jaune",
  90: "jaune-vert",
  120: "vert",
  150: "vert-émeraude",
  180: "cyan",
  210: "azur",
  240: "bleu",
  270: "violet",
  300: "magenta",
  330: "rose",
};

/** Teinte, saturation et clarté d'un pixel 0–255 (HSL). */
function hsl(r: number, v: number, b: number): [number, number, number] {
  const rr = r / 255;
  const vv = v / 255;
  const bb = b / 255;
  const max = Math.max(rr, vv, bb);
  const min = Math.min(rr, vv, bb);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.00001) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rr) h = ((vv - bb) / d + (vv < bb ? 6 : 0)) * 60;
  else if (max === vv) h = ((bb - rr) / d + 2) * 60;
  else h = ((rr - vv) / d + 4) * 60;
  return [h, s, l];
}

export function mesurer(fichier: string, image?: Image): Mesure {
  const img = image || lirePng(fichier);
  const total = img.largeur * img.hauteur;
  const seaux = new Map<number, number>();
  let colores = 0;
  let tres = 0;
  let sommeS = 0;
  const rgba = img.rgba;

  for (let i = 0; i < total; i++) {
    const d = i * 4;
    if (rgba[d + 3] < 8) continue;
    const [h, s, l] = hsl(rgba[d], rgba[d + 1], rgba[d + 2]);
    if (s < 0.15 || l < 0.12 || l > 0.94) continue;
    colores++;
    sommeS += s;
    if (s >= 0.6 && l >= 0.12 && l <= 0.9) tres++;
    const cle = Math.min(330, Math.floor(h / 30) * 30);
    seaux.set(cle, (seaux.get(cle) || 0) + 1);
  }

  const teintes: Seau[] = [...seaux.entries()]
    .map(([teinte, pixels]) => ({
      teinte,
      nom: NOMS_TEINTES[teinte] || String(teinte),
      pixels,
      partColores: colores ? pixels / colores : 0,
      partSurface: total ? pixels / total : 0,
    }))
    .sort((a, b) => b.pixels - a.pixels);

  return {
    fichier,
    largeur: img.largeur,
    hauteur: img.hauteur,
    pixels: total,
    colores,
    teintes,
    teintesDominantes: teintes.filter((t) => t.partColores >= 0.03).length,
    saturationMoyenne: colores ? sommeS / colores : 0,
    tresSatures: total ? tres / total : 0,
    neutres: total ? (total - colores) / total : 0,
  };
}

function pc(v: number, n = 1): string {
  return (v * 100).toFixed(n) + " %";
}

function ligneTableau(m: Mesure): string {
  const t = (i: number) => (m.teintes[i] ? pc(m.teintes[i].partSurface) + " (" + m.teintes[i].nom + ")" : "—");
  return [
    m.fichier.replace(/^.*[\\/]/, ""),
    m.largeur + "×" + m.hauteur,
    String(m.teintesDominantes),
    m.saturationMoyenne.toFixed(2),
    pc(m.tresSatures),
    t(0),
    t(1),
    t(2),
    pc(m.neutres),
  ].join(" | ");
}

function enteteTableau(): string {
  return ["fichier", "taille", "teintes", "S moy.", "très sat.", "1re", "2e", "3e", "neutres"].join(" | ");
}

function versTxt(mesures: Mesure[]): string {
  const date = new Date().toISOString().slice(0, 10);
  const lignes: string[] = [];
  lignes.push("MESURE DES COULEURS DES CAPTURES — Montaj / Niches");
  lignes.push("Date : " + date + " · outil : niches/mesure/palette.ts");
  lignes.push("");
  lignes.push("Comment lire ce tableau");
  lignes.push("  teintes      nombre de teintes dominantes, regroupées par 30°. Une teinte");
  lignes.push("               compte si elle couvre au moins 3 % des pixels colorés.");
  lignes.push("  S moy.       saturation moyenne des pixels colorés (0 = gris, 1 = vif).");
  lignes.push("  très sat.    part des pixels très saturés (S ≥ 0,60) sur toute l'image.");
  lignes.push("  1re/2e/3e    part de la surface totale de chaque teinte dominante.");
  lignes.push("  neutres      part du blanc, du gris et du noir sur toute l'image.");
  lignes.push("");
  lignes.push("« Coloré » = saturation ≥ 0,15 et clarté entre 0,12 et 0,94 : le texte noir");
  lignes.push("et le fond blanc sortent du compte. C'est une approximation, pas un masque");
  lignes.push("de texte : un aplat sombre très coloré compte comme coloré.");
  lignes.push("");
  lignes.push(enteteTableau());
  lignes.push("-".repeat(96));
  for (const m of mesures) lignes.push(ligneTableau(m));
  lignes.push("");
  lignes.push("Détail des teintes (part des pixels colorés / part de la surface)");
  for (const m of mesures) {
    lignes.push("");
    lignes.push(m.fichier.replace(/^.*[\\/]/, "") + " — " + m.largeur + "×" + m.hauteur);
    if (!m.teintes.length) {
      lignes.push("  aucune teinte colorée");
      continue;
    }
    for (const t of m.teintes) {
      lignes.push(
        "  " + String(t.teinte).padStart(3, "0") + "° " + t.nom.padEnd(14, " ") +
          pc(t.partColores).padStart(7, " ") + " des colorés · " + pc(t.partSurface).padStart(7, " ") + " de l'image"
      );
    }
  }
  lignes.push("");
  lignes.push("Ce que ces mesures ne disent pas");
  lignes.push("  - elles ne séparent pas les textes des aplats : la clarté fait le tri ;");
  lignes.push("  - une capture contient le bandeau de démonstration et tout l'écran, pas");
  lignes.push("    seulement le premier écran ;");
  lignes.push("  - elles ne jugent ni la lisibilité ni le goût. Elles comptent.");
  lignes.push("");
  return lignes.join("\n");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const fichiers: string[] = [];
  let txt = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--txt") txt = args[++i] || "";
    else fichiers.push(args[i]);
  }
  if (!fichiers.length) {
    console.error("Usage : bun run niches/mesure/palette.ts <capture.png> [...] [--txt sortie.txt]");
    process.exit(2);
  }

  const mesures: Mesure[] = [];
  let erreurs = 0;
  for (const f of fichiers) {
    try {
      const m = mesurer(f);
      mesures.push(m);
      console.log(ligneTableau(m));
    } catch (e) {
      erreurs++;
      console.error("Échec sur " + f + " : " + (e instanceof Error ? e.message : String(e)));
    }
  }

  if (txt && mesures.length) {
    await Bun.write(txt, versTxt(mesures));
    console.log("\nTableau écrit dans " + txt);
  }
  if (erreurs) process.exit(1);
}
