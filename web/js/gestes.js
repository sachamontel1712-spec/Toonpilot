// Série 29 : lecture d'un geste mesuré à mi-plan.
// Chaque verbe lisible a une règle explicite, calculée sur les mesures du
// vérificateur 3D (scene3d.js) : angle du torse, position de la main, écart
// des mains, tête tournée, bouche, bras levé et objet visible.
// Aucune image n'est devinée : un critère manquant = geste non lisible.

export const VERBES_MESURES = ["tomber", "ramasser", "donner", "frapper", "regarder", "crier"];

export const SEUILS = {
  tomber: { torse_deg_min: 35, debout: false },
  ramasser: { torse_deg_min: 50, main_y_max: 0.5, objet_visible_min: 0.6 },
  donner: { ecart_mains_min: 0.55, ecart_mains_max: 0.95, dist_milieu_objet_max: 0.35 },
  frapper: { bras_leve_deg_min: 75, dist_main_droite_objet_max: 0.45, pose_action_min: 0.5 },
  regarder: { tete_yaw_abs_deg_min: 30 },
  crier: { bouche_ouverte: true, bras_leve_deg_min: 120 },
};

const dist = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};

/** Lit un geste mesuré. Retourne { ok, criteres } ou null si le verbe n'a pas de règle. */
export function lireGeste(verbe, mesure) {
  const v = String(verbe || "");
  if (!VERBES_MESURES.includes(v)) return null;
  const g = (mesure && mesure.geste) || {};
  const o = (mesure && mesure.objet) || null;
  const criteres = {};
  const S = SEUILS[v];
  const objetVisible = !!(o && Number(o.dedans) >= (S.objet_visible_min || 0.6));
  if (v === "tomber") {
    criteres.torse = Number(g.torse_deg) >= S.torse_deg_min;
    criteres.plus_debout = g.debout === S.debout;
  } else if (v === "ramasser") {
    criteres.torse = Number(g.torse_deg) >= S.torse_deg_min;
    criteres.main_pres_du_sol = Number(g.main_y) <= S.main_y_max;
    criteres.objet_visible = objetVisible;
  } else if (v === "donner") {
    const ecart = Number(g.mains_ecart);
    const d = o ? dist(g.milieu_mains, o.centre) : null;
    criteres.deux_mains_ecartees = ecart >= S.ecart_mains_min && ecart <= S.ecart_mains_max;
    criteres.objet_entre_mains = d !== null && d <= S.dist_milieu_objet_max;
    criteres.objet_visible = objetVisible;
  } else if (v === "frapper") {
    const d = o ? dist(g.main_droite, o.centre) : null;
    criteres.bras_leve = Number(g.bras_leve_deg) >= S.bras_leve_deg_min;
    criteres.pose_action = Number(g.pose_action) >= S.pose_action_min;
    criteres.objet_en_main = d !== null && d <= S.dist_main_droite_objet_max;
  } else if (v === "regarder") {
    criteres.tete_tournee = Math.abs(Number(g.tete_yaw_rel_deg)) >= S.tete_yaw_abs_deg_min;
  } else if (v === "crier") {
    criteres.bouche_ouverte = g.bouche_ouverte === S.bouche_ouverte;
    criteres.bras_leve = Number(g.bras_leve_deg) >= S.bras_leve_deg_min;
  }
  return { ok: Object.values(criteres).every(Boolean), criteres };
}

/** Une planche est-elle en « personnage debout face caméra » ? */
export function estFaceCamera(mesure) {
  const g = (mesure && mesure.geste) || {};
  return g.face_camera === true;
}

/** Somme des durées (s) où le sujet principal est debout face caméra. */
export function partFaceCamera(beats) {
  const list = Array.isArray(beats) ? beats : [];
  const total = list.reduce((s, b) => s + (Number(b.dur) || 0), 0);
  const face = list.filter((b) => estFaceCamera(b)).reduce((s, b) => s + (Number(b.dur) || 0), 0);
  return { secondes: face, total, ratio: total > 0 ? face / total : 0 };
}
