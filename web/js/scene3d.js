/**
 * Scène 3D du style « blocs » (façon jeu de construction) rendue en temps réel
 * avec WebGL : personnages cubiques articulés, vraie pièce en volume, caméra
 * de cinéma, lumières et ombres. Aucun serveur, aucun crédit : la scène est
 * dessinée image par image dans le navigateur puis enregistrée par
 * MediaRecorder comme le reste.
 *
 * Repères : 1 unité ≈ 0,55 m. Un personnage mesure 3,2 unités de haut.
 */

import * as THREE from "../vendor/three.module.js";
import { sceneSet, sceneAction, sceneGuest, sceneProp, isIndoorSet, objectForSet, altSetsFor, namedSet, decorPourScene, bornesPiece, cameraDansPiece, etagesParScene, porteCabineOuverte, emojiObjet } from "./sets.js";
import { aspectDe, cadreDe, castDeScene, estRevenant, costumeRevenantDefini, figurantsDe, appliquerGenres, objetsPortesParScene, sujetDeScene, destinataireDeScene, gesteReciproque, emotionDeScene, inviteSujetDeScene, OBJETS_A_MAIN, OBJET_HAUTEUR_MIN, specObjetMain } from "./casting.js";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const lerp = (a, b, x) => a + (b - a) * clamp(x);
const rnd = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function shade(hex, amount) {
  const h = String(hex).replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.round(clamp(v + 255 * amount, 0, 255))
  );
  return (c[0] << 16) | (c[1] << 8) | c[2];
}

/** Pousse la saturation : les couleurs ne doivent pas paraître délavées. */
function vivid(color, k = 1.34, add = 0.07) {
  const c = color && color.isColor ? color.clone() : new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.s > 0.04) c.setHSL(hsl.h, Math.min(1, hsl.s * k + add), Math.min(0.86, hsl.l * 1.02));
  return c;
}

/**
 * Plastique brillant : Phong (et non Lambert) pour que la lumière accroche
 * les blocs — un reflet net sur l'épaule, le front, le toit des voitures.
 */
const MAT = (color, opts = {}) =>
  new THREE.MeshPhongMaterial({
    color: vivid(color),
    specular: new THREE.Color(0x3a3a46),
    shininess: 34,
    ...opts,
  });

/** Peau : mate, jamais laquée, mais saturée (teints variés, du clair au foncé). */
const SKIN_MAT = (color) =>
  new THREE.MeshPhongMaterial({
    // assombri : sous la lumière forte, une peau claire virait au blanc
    color: new THREE.Color(color).multiplyScalar(0.78),
    specular: new THREE.Color(0x1a120e),
    shininess: 10,
  });

/* ----------------------------------------------------------------------
   Blocs aux angles adoucis (chanfrein léger au lieu d'arêtes vives).
   La géométrie est calculée une fois par taille puis réutilisée : le rendu
   ne coûte pas plus cher, et les blocs gardent leur forme de cube.
   ---------------------------------------------------------------------- */
const boxGeoCache = new Map();
const _v = new THREE.Vector3();
const _c = new THREE.Vector3();

function roundedBoxGeometry(w, h, d) {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
  const hit = boxGeoCache.get(key);
  if (hit) return hit;

  const thin = Math.min(w, h, d);
  // les éléments très fins (lignes de trottoir, joints, tiges) restent nets :
  // un chanfrein les arrondirait jusqu'à les faire disparaître
  if (thin < 0.09) {
    const g = new THREE.BoxGeometry(w, h, d);
    boxGeoCache.set(key, g);
    return g;
  }

  const r = Math.min(0.09, thin * 0.28);
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const pos = g.attributes.position;
  const ix = w / 2 - r;
  const iy = h / 2 - r;
  const iz = d / 2 - r;
  for (let i = 0; i < pos.count; i++) {
    _v.fromBufferAttribute(pos, i);
    // on rapproche chaque sommet du coeur du bloc, puis on le repousse au rayon r
    _c.set(clamp(_v.x, -ix, ix), clamp(_v.y, -iy, iy), clamp(_v.z, -iz, iz));
    _v.sub(_c);
    const len = _v.length();
    if (len > 0) _v.multiplyScalar(r / len);
    pos.setXYZ(i, _c.x + _v.x, _c.y + _v.y, _c.z + _v.z);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  boxGeoCache.set(key, g);
  return g;
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(roundedBoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/* ======================================================================
   Personnage cubique articulé — version détaillée
   (visage expressif, coiffure, vêtements, mains, chaussures)
   ====================================================================== */

// le visage doit ressortir du bloc de la tête, sinon il disparaît dedans

function circleMesh(radius, material, segments = 20) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, segments), material);
  return m;
}

/** Tissu imprimé (petites étoiles de pyjama ou rayures) : les références ont des motifs, pas des hauts unis. */
function patternMat(baseColor, kind) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = String(baseColor);
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "rgba(255,255,255,0.5)";
  if (kind === "stars") {
    const spark = (x, y, s) => {
      g.fillRect(x - s, y - s * 0.3, s * 2, s * 0.6);
      g.fillRect(x - s * 0.3, y - s, s * 0.6, s * 2);
    };
    for (const [x, y, s] of [[10, 14, 2.2], [34, 8, 1.6], [50, 28, 2], [18, 42, 1.6], [42, 50, 2.2], [58, 58, 1.4]]) spark(x, y, s);
  } else {
    for (let y = 4; y < 64; y += 14) g.fillRect(0, y, 64, 5);
  }
  const tex = new THREE.CanvasTexture(c);
  // sans espace sRGB, la texture est lue comme du linéaire : le tee-shirt
  // virait au bleu délavé au lieu de garder sa couleur
  try {
    tex.colorSpace = THREE.SRGBColorSpace;
  } catch {}
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return new THREE.MeshPhongMaterial({ map: tex, specular: new THREE.Color(0x33333a), shininess: 26 });
}

/* ----------------------------------------------------------------------
   Garde-robe : chaque personnage a son teint, sa couleur et sa coupe.
   Filles : queue de cheval, carré, cheveux longs, chignon, tresses.
   Garçons : raie de côté, décoiffé, rasé, bouclé.
   Les rôles (gardien, facteur, médecin…) ont une tenue de métier.
   ---------------------------------------------------------------------- */
// Teints volontairement tannés : les peaux très claires viraient au blanc
// sous la lumière forte, et le visage perdait ses traits.
const SKINS = ["#e2b487", "#d7a173", "#c88f5e", "#b97d4b", "#a16634", "#8b5526", "#74441c", "#5e3412", "#dfae80", "#bf8557"];
const SHIRTS = ["#e63329", "#1276d3", "#f7a51f", "#6f3ce0", "#12b26a", "#e01f76", "#2f4fe6", "#f7d117", "#f05a1a", "#00a8a8", "#8fd11f", "#d92fa8"];
const PANTS = ["#24409a", "#2d2f8c", "#1a5d8f", "#3d2a70", "#6b4326", "#1f6b46", "#4a2f96", "#2c3a4f", "#8a2f4f", "#1c1f2e"];
// Cheveux par âge : le blanc n'apparaît qu'après 60 ans, et les coupes
// d'enfant (tresses, queue de cheval) ne se retrouvent pas sur un adulte.
const HAIR_YOUNG = ["#1d1410", "#33231a", "#57301c", "#7f4a1e", "#b3762a", "#d8b25e", "#ecd08f", "#8c2b24", "#191724", "#9c4420", "#4a2a4f"];
const HAIR_SENIOR = ["#c9c4c0", "#dedbd6", "#b3b0ac", "#a9a6a4"];
const CUTS_BY_AGE = {
  f: { kid: ["braids", "ponytail", "bob"], teen: ["bob", "long"], adult: ["bob", "long", "bun"], senior: ["bun", "bob"] },
  m: { kid: ["messy", "buzz"], teen: ["side", "messy", "curly"], adult: ["side", "buzz", "curly"], senior: ["side", "buzz"] },
};
// L'âge de chaque rôle : une sœur n'a pas la coupe d'une grand-mère.
const AGE_BY_ROLE = { jumeaux: 9, soeur: 10, frere: 11, ami: 13, prof: 45, maman: 38, papa: 41, gardien: 48, facteur: 47, policier: 42, medecin: 46, boulanger: 52, marchand: 50, voisin: 58, grandmere: 72, grandpere: 74 };

function ageBand(age) {
  if (age < 12) return "kid";
  if (age < 18) return "teen";
  if (age < 60) return "adult";
  return "senior";
}

/** Tenue de métier : le gardien n'a pas le sweat d'un ado, le facteur a sa casquette. */
const ROLE_LOOK = {
  gardien: { sex: "m", shirt: "#2b4a8f", pants: "#232d52", cut: "buzz", cap: "#1d2b57", vest: "#24407d" },
  facteur: { sex: "m", shirt: "#2f74d0", pants: "#26315c", cut: "side", cap: "#1d3f8a", bag: "#e0a83a" },
  policier: { sex: "m", shirt: "#223a75", pants: "#1b2440", cut: "buzz", cap: "#16224a", badge: true },
  medecin: { sex: "f", shirt: "#f6f8fb", pants: "#eef2f8", cut: "bun", coat: "#ffffff" },
  boulanger: { sex: "m", shirt: "#2f6fa8", pants: "#4a3a2a", cut: "curly", apron: "#fdfaf2", hat: "#fdfaf2" },
  marchand: { sex: "m", shirt: "#2f9e6a", pants: "#3a3a42", cut: "side", apron: "#7a4a2a" },
  prof: { sex: "f", shirt: "#7b4fe0", pants: "#2a2a3a", cut: "bob", cardigan: "#5a35b0" },
  maman: { sex: "f", shirt: "#e0347a", pants: "#2f3f7a", cut: "long" },
  papa: { sex: "m", shirt: "#22a5a5", pants: "#39485c", cut: "side" },
  soeur: { sex: "f", shirt: "#f7a51f", pants: "#7b4fe0", cut: "ponytail" },
  frere: { sex: "m", shirt: "#12b26a", pants: "#2d2f8c", cut: "messy" },
  voisin: { sex: "m", shirt: "#8a6a4a", pants: "#2c3a4f", cut: "buzz" },
  maire: { sex: "m", shirt: "#2f3a6a", pants: "#20263f", cut: "side", coat: "#3a2f5a", badge: true },
  enfant: { sex: "f", shirt: "#f2c531", pants: "#2f6bd0", cut: "ponytail" },
  jumeaux: { sex: "f", shirt: "#e63329", pants: "#24409a", cut: "braids" },
  ami: { sex: "m", shirt: "#f7d117", pants: "#1a5d8f", cut: "curly" },
  grandmere: { sex: "f", shirt: "#9aa7c0", pants: "#4a4a5a", cut: "bun", cardigan: "#c9a0b8" },
  grandpere: { sex: "m", shirt: "#8a9a7a", pants: "#4a4038", cut: "buzz", cardigan: "#7a6a5a" },
};

function wardrobe(seed, over = {}) {
  const s = Math.abs(Math.floor(seed)) + 1;
  const pick = (arr, n) => arr[(s * 7 + n * 13) % arr.length];
  const role = over.role && ROLE_LOOK[over.role] ? ROLE_LOOK[over.role] : null;
  // la tenue du rôle sert de base, les surcharges explicites gagnent toujours
  const base = { ...(role || {}), ...over };
  const sex = base.sex || (s % 2 === 0 ? "f" : "m");
  const age = Math.max(4, Math.min(95, Number(over.age) || AGE_BY_ROLE[over.role] || 30));
  const band = ageBand(age);
  const cuts = CUTS_BY_AGE[sex][band];
  const hairPool = band === "senior" ? HAIR_SENIOR : HAIR_YOUNG;
  return {
    sex,
    age,
    band,
    role: over.role || "",
    skin: base.skin || SKINS[(s * 5 + 3) % SKINS.length],
    shirt: base.shirt || pick(SHIRTS, 2),
    pants: base.pants || pick(PANTS, 3),
    hair: base.hair || pick(hairPool, 6),
    cut: base.cut && cuts.includes(base.cut) ? base.cut : pick(cuts, 5),
    // filles : robe/jupe, sauf en tenue de travail (tablier, blouse)
    dress: sex === "f" && !base.apron && !base.coat && !base.vest,
    cap: base.cap || "",
    hat: base.hat || "",
    apron: base.apron || "",
    scarf: base.scarf || "",
    coat: base.coat || "",
    vest: base.vest || "",
    cardigan: base.cardigan || "",
    badge: !!base.badge,
    bag: base.bag || "",
    // pas de motif sur un uniforme : la tenue de métier reste lisible
    pattern: s % 3 === 0 && !base.cap && !base.apron && !base.coat && !base.vest,
  };
}

/* Coiffures : une silhouette franche par coupe. À l'écran, on doit pouvoir
   nommer la coupe sans hésiter (queue de cheval, carré, chignon, tresses…). */
function buildHair(head, o) {
  const { HEAD, halfD, sex, cut, hairM, hairLight } = o;
  // calotte enveloppante : dessus, côtés et arrière du crâne sont couverts d'un
  // seul tenant, sinon la peau apparaît entre deux mèches (démarcations)
  head.add(box(HEAD * 1.05, HEAD * 0.34, HEAD * 0.98, hairM, 0, HEAD * 0.34, -0.02));
  // Panneaux latéraux : 0,74 de profondeur au lieu de 1,19. Avec 1,19 ils
  // couvraient toute la joue : de profil, la tête n'était plus qu'un mur de
  // cheveux, sans visage ni nuque.
  for (const s of [-1, 1])
    head.add(box(0.24, HEAD * 0.48, HEAD * 0.56, hairM, s * HEAD * 0.49, HEAD * 0.16, -HEAD * 0.2));
  head.add(box(HEAD * 1.0, HEAD * 0.52, 0.24, hairM, 0, HEAD * 0.2, -halfD + 0.1));
  // nuque toujours couverte : de dos, pas de bloc de peau
  head.add(box(HEAD * 1.0, 0.34, 0.16, hairM, 0, HEAD * 0.16, -halfD + 0.06));

  const fringe = (w = HEAD * 0.86, y = HEAD * 0.33, tilt = 0, x = 0) => {
    const b = box(w, 0.17, 0.15, hairLight, x, y, halfD - 0.035);
    b.rotation.z = tilt;
    head.add(b);
    return b;
  };

  if (sex === "f") {
    if (cut === "ponytail") {
      // queue de cheval haute, frange sur le côté, mèches fines derrière les
      // tempes. Les anciennes mèches claires (0,20 × 0,42 × 0,12) posées à
      // z = +0,22 devant l'oreille formaient un bloc blond qui masquait la
      // joue en trois quarts (C3 t7,5 / t16,5 / t31,5).
      head.add(box(HEAD * 1.04, 0.24, HEAD * 1.0, hairM, 0, HEAD * 0.5, -0.01));
      fringe(HEAD * 0.78, HEAD * 0.35, -0.14, -HEAD * 0.08);
      head.add(box(0.12, HEAD * 0.34, HEAD * 0.22, hairM, -HEAD * 0.5, HEAD * 0.02, -halfD * 0.18));
      head.add(box(0.12, HEAD * 0.34, HEAD * 0.22, hairM, HEAD * 0.5, HEAD * 0.02, -halfD * 0.18));
      head.add(box(0.24, 0.24, 0.24, MAT(0xe0347a), 0, HEAD * 0.44, -halfD - 0.08));
      const tie = box(0.36, 1.0, 0.28, hairM, 0, HEAD * 0.12, -halfD - 0.26);
      tie.rotation.x = -0.3;
      head.add(tie);
      head.add(box(0.3, 0.44, 0.24, hairLight, 0, -0.32, -halfD - 0.34));
    } else if (cut === "bob") {
      // carré au menton : deux panneaux plein, frange droite
      head.add(box(HEAD * 1.08, 0.26, HEAD * 1.02, hairM, 0, HEAD * 0.47, 0));
      // Panneaux de 0,82 de profondeur, posés vers l'arrière : à 1,32 ils
      // couvraient toute la joue et, de profil, la tête n'était qu'un bloc
      // jaune (vérifié sur les trois vues).
      head.add(box(0.24, HEAD * 0.82, HEAD * 0.62, hairM, -HEAD * 0.54, HEAD * 0.04, -HEAD * 0.16));
      head.add(box(0.24, HEAD * 0.82, HEAD * 0.62, hairM, HEAD * 0.54, HEAD * 0.04, -HEAD * 0.16));
      head.add(box(HEAD * 1.1, 0.66, 0.22, hairM, 0, 0.0, -halfD + 0.08));
      head.add(box(HEAD * 0.92, 0.24, 0.18, hairLight, HEAD * 0.05, HEAD * 0.37, halfD - 0.04));
    } else if (cut === "long") {
      // Cheveux longs détachés, raie au milieu, jusqu'au buste. Chaque masse
      // suit la boîte du crâne : calotte fine, mèches étroites collées à la
      // tempe, dos en deux degrés. Les anciennes mèches (0,22 × 1,98 × 1,14)
      // formaient un panneau clair devant le visage : de face il cachait la
      // joue, de profil il couvrait toute la tête.
      const skull = HEAD * 0.5;
      head.add(box(HEAD * 1.04, 0.14, HEAD * 0.98, hairM, 0, HEAD * 0.46, -0.01));
      for (const s of [-1, 1]) {
        // 0,16 d'épaisseur et 0,45 de profondeur : la mèche tombe derrière la
        // joue, jamais devant l'œil
        head.add(box(0.16, HEAD * 1.05, HEAD * 0.34, hairM, s * (skull + 0.02), -HEAD * 0.24, -halfD * 0.35));
      }
      // dos : la nuque, puis la longueur qui descend sur le buste
      head.add(box(HEAD * 1.02, HEAD * 0.5, 0.18, hairM, 0, -HEAD * 0.2, -halfD + 0.08));
      head.add(box(HEAD * 0.86, HEAD * 0.62, 0.16, hairM, 0, -HEAD * 0.72, -halfD + 0.1));
      // Pas de reflet clair : posé sur la calotte, il se voyait de trois quarts
      // comme une petite plaque posée sur le crâne.
    } else if (cut === "bun") {
      // chignon haut perché, frange douce, mèches folles
      head.add(box(HEAD * 1.0, 0.22, HEAD * 0.98, hairM, 0, HEAD * 0.45, -0.01));
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), hairM);
      bun.position.set(0, HEAD * 0.62, -halfD * 0.55);
      head.add(bun);
      const band = box(0.34, 0.1, 0.34, hairLight, 0, HEAD * 0.48, -halfD * 0.5);
      head.add(band);
      fringe(HEAD * 0.9, HEAD * 0.33, 0.06);
      head.add(box(0.12, HEAD * 0.5, 0.1, hairLight, -HEAD * 0.52, HEAD * 0.06, halfD * 0.5));
      head.add(box(0.12, HEAD * 0.44, 0.1, hairLight, HEAD * 0.52, HEAD * 0.08, halfD * 0.5));
    } else {
      // deux tresses : trois boules chacune, qui descendent sur les épaules
      head.add(box(HEAD * 1.04, 0.26, HEAD * 1.0, hairM, 0, HEAD * 0.47, 0));
      fringe(HEAD * 0.8, HEAD * 0.39);
      for (const s of [-1, 1]) {
        head.add(box(0.18, HEAD * 0.5, HEAD * 0.6, hairM, s * HEAD * 0.54, HEAD * 0.06, -HEAD * 0.16));
        for (let k = 0; k < 3; k++) {
          const bead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), k % 2 ? hairLight : hairM);
          bead.position.set(s * (HEAD * 0.55 + k * 0.02), -0.18 - k * 0.28, halfD * 0.35);
          bead.scale.z = 0.85;
          head.add(bead);
        }
        head.add(box(0.1, 0.1, 0.1, MAT(0xe0347a), s * HEAD * 0.55, -0.92, halfD * 0.35));
      }
    }
  } else if (cut === "side") {
    // raie sur le côté : un côté haut et lissé, l'autre rasé
    head.add(box(HEAD * 1.02, 0.3, HEAD * 0.99, hairM, 0, HEAD * 0.46, -0.01));
    // La mèche claire reste DANS la silhouette du crâne : à 1,03 de large et
    // 0,3 d'inclinaison, elle sortait par le coin gauche et barrait le front.
    const sweep = box(HEAD * 0.42, 0.1, 0.14, hairLight, HEAD * 0.05, HEAD * 0.43, halfD - 0.035);
    sweep.rotation.z = 0.04;
    head.add(sweep);
    head.add(box(0.14, HEAD * 0.3, HEAD * 0.92, hairM, -HEAD * 0.52, HEAD * 0.18, -0.02));
    head.add(box(0.1, HEAD * 0.18, HEAD * 0.9, hairLight, HEAD * 0.52, HEAD * 0.26, -0.02));
  } else if (cut === "messy") {
    // décoiffé : des mèches dressées dans tous les sens
    head.add(box(HEAD * 1.0, 0.2, HEAD * 0.98, hairM, 0, HEAD * 0.44, -0.01));
    for (let i = 0; i < 7; i++) {
      const tuft = box(0.24, 0.3, 0.24, i % 2 ? hairLight : hairM, -0.4 + i * 0.14, HEAD * 0.56, (rnd(i + 3) - 0.5) * 0.4);
      tuft.rotation.z = (rnd(i + 9) - 0.5) * 0.9;
      tuft.rotation.x = (rnd(i + 17) - 0.5) * 0.5;
      head.add(tuft);
    }
    const quiff = box(HEAD * 0.38, 0.1, 0.13, hairLight, -HEAD * 0.12, HEAD * 0.43, halfD - 0.035);
    quiff.rotation.z = -0.04;
    head.add(quiff);
  } else if (cut === "buzz") {
    // rasé : le crâne est presque nu, juste le grain des cheveux courts
    head.add(box(HEAD * 1.01, 0.16, HEAD * 0.98, hairM, 0, HEAD * 0.47, -0.01));
    head.add(box(HEAD * 1.0, 0.12, 0.1, hairM, 0, HEAD * 0.39, halfD - 0.03));
    head.add(box(0.09, HEAD * 0.14, HEAD * 0.9, hairM, -HEAD * 0.51, HEAD * 0.26, -0.02));
    head.add(box(0.09, HEAD * 0.14, HEAD * 0.9, hairM, HEAD * 0.51, HEAD * 0.26, -0.02));
  } else {
    // bouclé : une couronne de petites boules
    head.add(box(HEAD * 1.02, 0.2, HEAD * 0.99, hairM, 0, HEAD * 0.45, -0.01));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), i % 2 ? hairLight : hairM);
      curl.position.set(Math.cos(a) * HEAD * 0.42, HEAD * 0.4 + Math.sin(a) * 0.12, Math.sin(a) * HEAD * 0.36 - 0.04);
      head.add(curl);
    }
    const bang = box(HEAD * 0.4, 0.1, 0.13, hairLight, -HEAD * 0.1, HEAD * 0.43, halfD - 0.035);
    bang.rotation.z = -0.03;
    head.add(bang);
  }
}

function makeCharacter(pal, variant = 0, over = {}) {
  const look = wardrobe(variant, over);
  const skin = SKIN_MAT(look.skin);
  const skinDark = SKIN_MAT(shade(look.skin, -0.1));
  const shirt = MAT(look.shirt);
  const shirtDark = MAT(shade(look.shirt, -0.22));
  // pantalons variés : plus de jean identique pour tout le monde
  const pants = MAT(look.pants);
  const hairM = MAT(look.hair);
  const hairLight = MAT(shade(look.hair, 0.16));
  const shoe = MAT(0xf7f5fa);
  const sole = MAT(0x8f95a4);
  const dark = MAT(0x14121a);
  const white = MAT(0xf4efe6);
  // une blouse blanche ou un gilet change aussi les manches
  const sleeve = look.coat ? MAT(look.coat) : look.cardigan ? MAT(look.cardigan) : shirt;

  // proportions des références : grosse tête cubique, buste étroit, bras fins, grosses chaussures
  const LEG = 0.86;
  const TORSO_H = 1.0;
  // Épaules : un personnage masculin a le buste plus large et plus carré,
  // un personnage féminin plus fin. La silhouette doit se lire de loin, même
  // quand on ne voit pas les cheveux. Les bras suivent (TORSO_W / 2).
  const TORSO_W = look.sex === "m" ? 1.04 : 0.88;
  const TORSO_D = 0.54;
  const HEAD = 1.32;
  const ARM = 0.9;
  const ARM_W = 0.29;

  const root = new THREE.Group();
  // Les groupes portent leur nom : le garde-fou d'occlusion et les tests
  // disent ainsi quelle partie du personnage passe devant le héros.
  root.name = "personnage";

  /* ---------------- jambes ---------------- */
  const legL = new THREE.Group();
  legL.name = "jambe";
  legL.position.set(-0.33, LEG, 0);
  // en robe, les jambes sont nues : plus de jean bleu qui dépasse sous la jupe
  const legKnit = look.dress ? MAT(shade(look.skin, -0.06)) : pants;
  // sous une robe, la jambe est plus fine qu'un pantalon : c'est ce qui lui
  // permet de rester dans la jupe quand elle avance.
  legL.add(box(0.5, LEG * 0.94, look.dress ? 0.42 : 0.5, legKnit, 0, -LEG / 2, 0));
  // revers du pantalon
  if (!look.dress) legL.add(box(0.53, 0.1, 0.53, MAT(shade(look.pants, -0.28)), 0, -LEG + 0.13, 0));
  // chaussure : semelle claire + empeigne + lacets
  legL.add(box(0.56, 0.09, 0.74, sole, 0, -LEG + 0.015, 0.1));
  legL.add(box(0.52, 0.16, 0.56, shoe, 0, -LEG + 0.12, 0.1));
  legL.add(box(0.3, 0.03, 0.3, white, 0, -LEG + 0.2, 0.22));
  const legR = legL.clone();
  legR.position.x = 0.33;
  legR.name = "jambe";
  root.add(legL, legR);

  // filles : robe ou jupe évasée par-dessus les jambes nues
  let skirt = null;
  if (look.dress) {
    // le haut de la robe descend sur les hanches, puis s'évase en jupe
    root.add(box(1.0, 0.56, 0.6, MAT(look.shirt), 0, LEG + 0.18, 0));
    root.add(box(1.04, 0.2, 0.64, MAT(shade(look.shirt, -0.32)), 0, LEG + 0.02, 0));
    // Jupe courte (au genou) et large : les pieds passent SOUS l'ourlet au lieu
    // de traverser le tissu à chaque pas. Une robe longue jusqu'aux chevilles
    // faisait sortir les chaussures par le devant.
    skirt = new THREE.Group();
    skirt.position.set(0, LEG - 0.02, 0);
    skirt.add(box(1.22, 0.3, 0.9, MAT(shade(look.shirt, -0.04)), 0, -0.15, 0));
    skirt.add(box(1.36, 0.22, 1.0, MAT(look.shirt), 0, -0.36, 0));
    skirt.add(box(1.4, 0.09, 1.04, MAT(shade(look.shirt, -0.18)), 0, -0.47, 0));
    root.add(skirt);
  }

  /* ---------------- buste ---------------- */
  const body = new THREE.Group();
  body.name = "buste";
  body.position.set(0, LEG, 0);
  root.add(body);

  // une tenue sur trois est imprimée (étoiles de pyjama ou rayures)
  const torsoMat = look.pattern ? patternMat(look.shirt, "stars") : shirt;
  const torso = box(TORSO_W, TORSO_H, TORSO_D, torsoMat, 0, TORSO_H / 2, 0);
  torso.name = "torse";
  body.add(torso);
  // bas du haut plus sombre
  body.add(box(TORSO_W * 1.01, 0.14, TORSO_D * 1.02, shirtDark, 0, TORSO_H * 0.09, 0));

  if (look.coat) {
    // blouse / veste de travail : longue, boutonnée, avec revers
    const coatM = MAT(look.coat);
    body.add(box(TORSO_W * 1.06, 0.56, TORSO_D * 1.06, coatM, 0, TORSO_H * 0.18, 0));
    body.add(box(0.3, 0.3, 0.05, coatM, -0.24, TORSO_H * 0.72, TORSO_D / 2 + 0.01));
    body.add(box(0.3, 0.3, 0.05, coatM, 0.24, TORSO_H * 0.72, TORSO_D / 2 + 0.01));
    for (let i = 0; i < 3; i++) body.add(box(0.07, 0.07, 0.05, MAT(0x2c3e60), 0, TORSO_H * (0.58 - i * 0.16), TORSO_D / 2 + 0.03));
  } else {
    // poche kangourou + col
    body.add(box(0.62, 0.3, 0.06, shirtDark, 0, TORSO_H * 0.24, TORSO_D / 2 + 0.01));
    body.add(box(0.52, 0.12, 0.44, shirtDark, 0, TORSO_H - 0.02, 0.06));
    // capuche / col roulé dans le dos
    body.add(box(0.74, 0.26, 0.2, shirtDark, 0, TORSO_H - 0.04, -TORSO_D / 2 - 0.06));
  }

  if (look.cardigan) {
    // gilet ouvert par-dessus la chemise : deux pans à la couleur du gilet
    const cardM = MAT(look.cardigan);
    for (const s of [-1, 1]) {
      const panel = box(0.3, TORSO_H * 0.96, 0.05, cardM, s * 0.34, TORSO_H * 0.5, TORSO_D / 2 + 0.006);
      panel.rotation.z = s * 0.02;
      body.add(panel);
    }
    body.add(box(TORSO_W * 1.03, 0.1, TORSO_D * 1.03, cardM, 0, TORSO_H * 0.06, 0));
  }

  if (look.apron) {
    // tablier de métier noué à la taille
    const apM = MAT(look.apron);
    body.add(box(0.7, 0.56, 0.05, apM, 0, TORSO_H * 0.28, TORSO_D / 2 + 0.03));
    body.add(box(0.72, 0.12, 0.06, MAT(shade(look.apron, -0.18)), 0, TORSO_H * 0.62, TORSO_D / 2 + 0.03));
    for (const s of [-1, 1]) body.add(box(0.08, 0.3, 0.05, apM, s * 0.3, TORSO_H * 0.72, TORSO_D / 2 + 0.02));
  }

  if (look.vest) {
    // gilet de gardien avec bandes réfléchissantes
    const vM = MAT(look.vest);
    for (const s of [-1, 1]) body.add(box(0.3, TORSO_H * 0.92, 0.06, vM, s * 0.3, TORSO_H * 0.5, TORSO_D / 2 + 0.01));
    body.add(box(TORSO_W * 1.02, 0.07, TORSO_D * 1.03, MAT(0xf7e94a), 0, TORSO_H * 0.62, 0));
    body.add(box(TORSO_W * 1.02, 0.07, TORSO_D * 1.03, MAT(0xf7e94a), 0, TORSO_H * 0.44, 0));
  }
  if (look.badge) body.add(box(0.16, 0.12, 0.04, MAT(0xf2c531), -0.28, TORSO_H * 0.66, TORSO_D / 2 + 0.04));

  if (look.scarf) {
    // foulard : le tour du cou et la queue qui tombe sur le buste
    const sM = MAT(look.scarf);
    body.add(box(TORSO_W * 0.92, 0.17, TORSO_D * 0.92, sM, 0, TORSO_H + 0.02, 0));
    const tail = box(0.22, TORSO_H * 0.42, 0.1, sM, 0.18, TORSO_H * 0.74, TORSO_D / 2 + 0.06);
    tail.rotation.z = 0.1;
    body.add(tail);
  }

  /* ---------------- bras ---------------- */
  const armL = new THREE.Group();
  armL.position.set(-(TORSO_W / 2 + ARM_W / 2), TORSO_H - 0.08, 0);
  armL.add(box(ARM_W, ARM * 0.62, ARM_W, sleeve, 0, -ARM * 0.31, 0));
  // manche retroussée
  armL.add(box(ARM_W * 1.06, 0.12, ARM_W * 1.06, look.coat ? MAT(0xdfe6ef) : shirtDark, 0, -ARM * 0.63, 0));
  armL.add(box(ARM_W * 0.86, ARM * 0.26, ARM_W * 0.86, skin, 0, -ARM * 0.78, 0));
  // main + pouce
  armL.add(box(ARM_W * 0.9, 0.2, ARM_W * 0.9, skin, 0, -ARM + 0.05, 0));
  armL.add(box(0.1, 0.1, 0.12, skinDark, ARM_W * 0.36, -ARM + 0.06, 0.1));
  const armR = armL.clone();
  armR.position.x = TORSO_W / 2 + ARM_W / 2;
  armL.name = "bras";
  armR.name = "bras";
  body.add(armL, armR);

  /* ---------------- cou et tête ---------------- */
  const neck = new THREE.Group();
  neck.name = "cou";
  neck.position.set(0, TORSO_H + 0.04, 0);
  body.add(neck);
  neck.add(box(0.36, 0.22, 0.36, skin, 0, 0.02, 0));

  const head = new THREE.Group();
  head.name = "tete";
  head.position.set(0, HEAD * 0.5 + 0.06, 0);
  neck.add(head);
  head.add(box(HEAD, HEAD, HEAD * 0.96, skin, 0, 0, 0));

  const halfD = (HEAD * 0.96) / 2;
  const faceZ = halfD + 0.012;

  // yeux : blanc + iris + reflet, groupés pour pouvoir cligner
  // yeux des références : petit blanc, pupille en point, presque pas de reflet
  const eyeL = new THREE.Group();
  eyeL.position.set(-0.27, 0.08, faceZ);
  eyeL.add(circleMesh(0.16, white));
  const pupilL = circleMesh(0.075, dark);
  pupilL.position.z = 0.004;
  eyeL.add(pupilL);
  const glint = circleMesh(0.016, MAT(0xffffff));
  glint.position.set(-0.028, 0.03, 0.008);
  eyeL.add(glint);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.27;
  head.add(eyeL, eyeR);
  const pupilR = eyeR.children[1];

  // sourcils épais et mobiles : c'est eux qui portent l'expression
  const browL = box(0.3, 0.09, 0.045, hairM, -0.27, 0.3, faceZ);
  const browR = box(0.3, 0.09, 0.045, hairM, 0.27, 0.3, faceZ);
  head.add(browL, browR);

  // joues : deux disques roses qui s'allument quand il est content
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xe8607a, transparent: true, opacity: 0.5 });
  const blushL = circleMesh(0.12, blushMat);
  blushL.position.set(-0.42, -0.1, faceZ - 0.002);
  const blushR = blushL.clone();
  blushR.position.x = 0.42;
  blushL.scale.setScalar(0.001);
  blushR.scale.setScalar(0.001);
  head.add(blushL, blushR);

  /* bouche : un arc (sourire ou moue) qui ne s'ouvre que sur une réplique.
     Une ligne plate qui clapote en permanence faisait poupée articulée. */
  const mouthPivot = new THREE.Group();
  mouthPivot.position.set(0, -0.24, faceZ);
  head.add(mouthPivot);
  const mouthCurve = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.026, 8, 18, Math.PI), MAT(0x4a1018));
  mouthCurve.rotation.z = Math.PI;
  mouthCurve.scale.y = 0.5;
  mouthPivot.add(mouthCurve);
  const mouthOpen = box(0.26, 0.2, 0.045, MAT(0x360b16), 0, -0.03, 0.012);
  mouthOpen.scale.y = 0.001;
  mouthPivot.add(mouthOpen);
  const teeth = box(0.2, 0.05, 0.03, white, 0, 0.05, 0.03);
  teeth.visible = false;
  mouthPivot.add(teeth);

  /* ---------------- coiffures ---------------- */
  buildHair(head, { HEAD, halfD, sex: look.sex, cut: look.cut, hairM, hairLight });

  // casquette de métier (gardien, facteur, policier) posée sur les cheveux
  if (look.cap) {
    const capM = MAT(look.cap);
    head.add(box(HEAD * 1.06, 0.3, HEAD * 1.02, capM, 0, HEAD * 0.52, -0.01));
    head.add(box(HEAD * 0.96, 0.1, 0.44, capM, 0, HEAD * 0.45, halfD + 0.13));
    head.add(box(0.13, 0.11, 0.05, MAT(0xf2c531), 0, HEAD * 0.55, halfD + 0.03));
  }
  // toque du boulanger
  if (look.hat) {
    const hatM = MAT(look.hat);
    const toque = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.36, 16), hatM);
    toque.position.set(0, HEAD * 0.66, -0.02);
    head.add(toque);
    head.add(box(0.82, 0.13, 0.82, hatM, 0, HEAD * 0.5, -0.02));
  }

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  // Série 29 : la couleur du haut est portée par la racine (mesure de
  // cohérence par rôle sur tout le film) ; c'est la couleur réelle du matériau
  // du torse qui est retenue, pas seulement celle demandée.
  try {
    root.userData.couleurHaut = "#" + torsoMat.color.getHexString().toLowerCase();
  } catch {
    root.userData.couleurHaut = String(look.shirt || "").toLowerCase();
  }
  root.userData.look = look;

  return {
    root, legL, legR, armL, armR, head, neck, body, look,
    // Série 27 : pivots des mains (le 4e enfant du bras est la main).
    mainL: armL.children[3] || armL, mainR: armR.children[3] || armR,
    skirt,
    mouthPivot, mouthCurve, mouthOpen, teeth, blushL, blushR,
    eyeL, eyeR, pupilL, pupilR, browL, browR,
    bodyY: LEG,
    headY: HEAD * 0.5 + 0.06,
  };
}
function poseCharacter(c, o) {
  const { t, walk = 0, phase = 0, talk = 0, lean = 0, headYaw = 0, jump = 0, gesture = 0, gestureL = 0, mood = "neutral", still = false } = o;
  // Série 30 : l'expression réellement posée sur le visage est tracée sur la
  // racine pour la mesure (rôle visible + expression lue par le rendu).
  try { if (c?.root) c.root.userData.expression = mood; } catch {}
  // le regard : vers l'autre personnage ou hors champ, jamais dans l'objectif
  const gaze = o.gaze !== undefined ? o.gaze : headYaw;
  // un personnage qui n'a rien à dire ne bouge pas : plus de respiration ni de gestes
  const idleAmp = still ? 0 : 1;

  // ---- jambes : la foulée suit la distance parcourue, les pieds ne patinent pas
  const stride = 0.9 * walk * (c.look?.dress ? 0.3 : 1);
  const swing = Math.sin(phase) * stride;
  c.legL.rotation.x = swing;
  c.legR.rotation.x = -swing;
  // la jupe accompagne la marche au lieu de rester plantée (amplitude réduite :
  // une jupe qui pivote trop découvre les hanches)
  if (c.skirt) {
    c.skirt.rotation.z = Math.sin(phase) * walk * 0.04;
    c.skirt.rotation.x = -walk * 0.03 + Math.sin(phase * 2) * walk * 0.012;
  }

  // ---- rebond : deux appuis par foulée, comme une marche filmée
  const bounce = walk * 0.06 * Math.abs(Math.sin(phase));
  c.root.position.y = jump + bounce;
  c.body.position.y = c.bodyY + walk * 0.022 * Math.cos(phase * 2);
  c.body.rotation.y = Math.sin(phase) * walk * 0.12;

  // ---- bras : balancier de marche discret, gestes seulement quand le personnage parle
  const idle = Math.sin(t * 1.05) * 0.012 * idleAmp;
  const right = still ? 0 : gesture * (0.34 + Math.sin(t * 2.2) * 0.04);
  const left = still ? 0 : gestureL * (0.3 + Math.sin(t * 1.7 + 1.1) * 0.03);
  c.armL.rotation.x = -swing * 0.7 + idle - left;
  c.armL.rotation.z = 0.05 + gestureL * 0.16 + walk * 0.03;
  c.armR.rotation.x = swing * 0.7 + idle - right;
  c.armR.rotation.z = -0.05 - gesture * 0.16 - walk * 0.03;

  // ---- buste : report de poids d'un pied sur l'autre, respiration, élan
  c.body.rotation.x = lean + Math.sin(t * 1.1) * 0.008 * idleAmp + walk * 0.06;
  c.body.rotation.z = Math.sin(t * 0.75 + phase * 0.5) * 0.02 * idleAmp + Math.sin(phase) * walk * 0.03;

  // ---- tête : elle suit le regard, encaisse les pas et hoche sur les mots
  c.head.position.y = c.headY + walk * 0.02 * Math.sin(phase * 2 + 0.6) + Math.sin(t * 1.5) * 0.005 * idleAmp;
  c.head.rotation.y = gaze + Math.sin(phase) * walk * 0.07 + Math.sin(t * 0.7) * 0.04 * idleAmp;
  c.head.rotation.z = Math.sin(phase * 2) * walk * 0.02;
  c.head.rotation.x =
    (mood === "sad" ? 0.16 : mood === "think" ? -0.08 : mood === "shock" ? -0.12 : 0) +
    Math.sin(t * 1.7) * 0.012 * idleAmp +
    talk * 0.05 * Math.sin(t * 6.4);

  // les pupilles suivent le regard et balaient un peu : deux points noirs ne fixent plus la caméra
  const dart = Math.sin(t * 2.3) * Math.sin(t * 0.7) * idleAmp;
  const lookSide = Math.max(-0.06, Math.min(0.06, gaze * 0.075 + dart * 0.012));
  c.pupilL.position.x = lookSide;
  c.pupilR.position.x = lookSide;

  /* ---- visage : une expression tenue par scène, pas une bouche qui clapote.
     +1 = sourire (arc en U), 0 = trait, -1 = moue (arc en ∩). */
  const smile = mood === "happy" ? 1 : mood === "sad" ? -1 : mood === "angry" ? -0.8 : mood === "shock" ? 0.1 : mood === "think" ? 0.4 : 0.55;
  c.mouthCurve.rotation.z = smile < 0 ? 0 : Math.PI;
  c.mouthCurve.scale.y = smile < 0 ? 0.72 : 0.28 + 0.6 * smile;
  c.mouthCurve.scale.x = 1 + 0.14 * Math.max(0, smile);
  // ouverture : uniquement sur une réplique (talk) ou sur un choc
  const open = mood === "shock" ? 0.85 : clamp(talk * 1.15);
  c.mouthCurve.visible = open < 0.22;
  c.mouthOpen.visible = open > 0.05;
  // le choc ouvre un vrai « O » rond ; une réplique ouvre un ovale haut
  c.mouthOpen.scale.y = Math.max(0.001, mood === "shock" ? 1.05 : 0.3 + open * 1.15);
  c.mouthOpen.scale.x = mood === "shock" ? 0.74 : 1 + open * 0.1;
  c.teeth.visible = open > 0.28;
  c.teeth.position.y = 0.05 - open * 0.05;

  // joues : franchement roses quand il sourit, toujours un peu colorées sinon
  // (un visage tout plat ne se lit pas à 60 % de la hauteur de l'image)
  const blush = mood === "happy" ? 1 : mood === "shock" ? 0.72 : mood === "angry" ? 0.6 : 0.44;
  c.blushL.scale.setScalar(blush);
  c.blushR.scale.setScalar(blush);

  // yeux : écarquillés sur un choc, plissés quand il rit, mi-clos quand il doute
  const wide = mood === "shock" ? 1.18 : 1;
  const squint = mood === "happy" ? 0.56 : mood === "angry" ? 0.7 : mood === "sad" ? 0.86 : mood === "think" ? 0.8 : 1;
  const bp = (t * 0.9 + 1.3) % 3.9;
  const blink = bp > 3.72 ? 1 - Math.abs(0.09 - (bp - 3.72)) * 11 : 0;
  const ey = (1 - clamp(blink) * 0.92) * squint;
  c.eyeL.scale.set(wide, ey);
  c.eyeR.scale.set(wide, ey);
  c.pupilL.scale.set(mood === "shock" ? 1.3 : 1, ey);
  c.pupilR.scale.set(mood === "shock" ? 1.3 : 1, ey);

  // sourcils : haussés sur un choc, froncés en colère, affaissés triste
  // les sourcils montent sur chaque syllabe d'une réplique : le visage vit
  const browY = mood === "shock" ? 0.4 : mood === "angry" ? 0.24 : mood === "happy" ? 0.31 : 0.3;
  const browTalk = talk * 0.045 * Math.sin(t * 7.3);
  c.browL.position.y = browY + (mood === "think" ? 0.07 : 0) + browTalk;
  c.browR.position.y = browY - (mood === "think" ? 0.03 : 0) + browTalk * 0.7;
  c.browL.position.x = -0.27 - (mood === "shock" ? 0.03 : 0);
  c.browR.position.x = 0.27 + (mood === "shock" ? 0.03 : 0);
  const tilt = mood === "angry" ? 0.22 : mood === "sad" ? -0.2 : mood === "think" ? 0.05 : 0;
  c.browL.rotation.z = -tilt;
  c.browR.rotation.z = tilt;
}

/**
 * L'action racontée par la scène, jouée par-dessus la pose de base :
 * courir, se cacher, s'asseoir, dormir, pleurer, rire, danser, montrer,
 * attraper, regarder au loin, tomber. Une pose tenue, pas une gesticulation.
 */
/**
 * Les verbes du plan arrivent parfois en anglais ou sous un autre nom : on les
 * ramène aux quatorze poses françaises avant de les jouer. Sans cela, un plan
 * qui déclare « repair » ne jouait aucune pose et le personnage restait droit.
 */
const ACTION_ALIAS = {
  repair: "reparer",
  fix: "reparer",
  push: "pousser",
  knock: "frapper",
  ride: "rouler",
  bicycle: "rouler",
  barrier: "barriere",
  gate: "barriere",
  drop: "poser",
  give: "donner",
  hand: "donner",
  call: "appeler",
  phone: "appeler",
  talk: "parler",
  show: "montrer",
  lead: "emmener",
  pull: "emmener",
  watch: "regarder",
  lookat: "regarder",
  // Série 28 : identifiants français du catalogue d'actions V1.
  courir: "run",
  pleurer: "cry",
  dormir: "sleep",
  asseoir: "sit",
  rire: "laugh",
  sauter: "jump",
  tomber: "fall",
  pointer: "point",
};

function applyAction(c, act, t, q = 0) {
  if (!act) return;
  const key = String(act).toLowerCase();
  act = ACTION_ALIAS[key] || key;
  // Les poses se succédaient sans remise à zéro : un pas de recul ou un
  // décalage laissé par la scène d'avant restait collé au personnage. On remet
  // à plat les canaux que la pose de base ne touche pas — sauf la profondeur :
  // root.position.z porte la place du personnage dans le décor, la remettre à
  // zéro le ramenait au centre de la scène.
  const baseZ = c.root.position.z;
  c.root.rotation.z = 0;
  c.root.rotation.x = 0;
  const d = Math.sin(t * 3.2);
  if (act === "run") {
    const r = Math.sin(t * 10.5);
    c.legL.rotation.x = r * 0.95;
    c.legR.rotation.x = -r * 0.95;
    c.armL.rotation.x = -r * 0.7;
    c.armR.rotation.x = r * 0.7;
    c.body.rotation.x = 0.15 + Math.abs(r) * 0.03;
    c.root.position.y = Math.abs(r) * 0.05;
  } else if (act === "hide") {
    c.root.position.y = -0.32;
    c.legL.rotation.x = 0.55;
    c.legR.rotation.x = -0.4;
    c.body.rotation.x = 0.26;
    c.head.rotation.x = -0.16;
    c.armL.rotation.x = -0.45;
    c.armR.rotation.x = -0.35;
    c.armL.rotation.z = 0.16;
  } else if (act === "sit") {
    c.root.position.y = -0.6;
    c.legL.rotation.x = -1.4;
    c.legR.rotation.x = -1.4;
    c.body.rotation.x = 0.04 + Math.sin(t * 0.9) * 0.01;
    c.armL.rotation.x = -0.25;
    c.armR.rotation.x = -0.25;
  } else if (act === "sleep") {
    c.root.position.y = -0.5;
    c.legL.rotation.x = -1.25;
    c.legR.rotation.x = -1.25;
    c.body.rotation.x = 0.32;
    c.head.rotation.x = 0.34;
    c.armL.rotation.x = -0.3;
    c.armR.rotation.x = -0.3;
  } else if (act === "cry") {
    c.head.rotation.x = 0.26;
    c.body.rotation.x = 0.1 + Math.sin(t * 9) * 0.015;
    c.armL.rotation.x = -1.85;
    c.armR.rotation.x = -1.85;
    c.armL.rotation.z = 0.3;
    c.armR.rotation.z = -0.3;
  } else if (act === "laugh") {
    c.root.position.y = Math.abs(d) * 0.055;
    c.body.rotation.x = -0.06 + Math.sin(t * 6.5) * 0.03;
    c.head.rotation.x = -0.14;
    c.armL.rotation.x = -0.25;
    c.armR.rotation.x = -0.2;
  } else if (act === "dance") {
    c.root.position.y = Math.abs(d) * 0.11;
    c.body.rotation.z = d * 0.14;
    c.head.rotation.z = -d * 0.1;
    c.armL.rotation.x = -0.9 + d * 0.45;
    c.armR.rotation.x = -0.9 - d * 0.45;
    c.armL.rotation.z = 0.3;
    c.armR.rotation.z = -0.3;
    c.legL.rotation.x = d * 0.2;
    c.legR.rotation.x = -d * 0.2;
  } else if (act === "point") {
    c.armR.rotation.z = -1.35;
    c.armR.rotation.x = -0.15 + Math.sin(t * 1.6) * 0.05;
    c.head.rotation.y += 0.12;
  } else if (act === "reach") {
    c.armR.rotation.x = -1.2 + Math.sin(t * 2.2) * 0.12;
    c.armR.rotation.z = -0.12;
    c.body.rotation.x = 0.1;
  } else if (act === "look") {
    c.armR.rotation.x = -1.55;
    c.armR.rotation.z = -0.45;
    c.head.rotation.y += 0.1;
    c.body.rotation.x = 0.04;
  } else if (act === "fall") {
    // Série 29 : la chute se lit sur UNE image au milieu du plan. Le corps
    // bascule sur le côté (rotation dans le plan de l'image, pas en profondeur
    // où la caméra de face l'écrase), le bassin descend, les bras partent en
    // avant et les jambes plient. Avant, le buste ne penchait que de 19° vers
    // l'arrière : de face, le personnage semblait debout.
    const k = Math.min(1, Math.max(0.45, q * 1.6));
    const baseX = c.root.position.x;
    // Le corps bascule autour des pieds : on décale la racine vers la droite
    // (la tête partait hors champ à gauche) et on pose le bassin plus bas.
    c.root.position.x = baseX + 1.45 * k;
    c.root.position.y = -0.5 * k;
    c.root.rotation.z = 0.78 * k;
    c.body.rotation.x = 0.1 * k;
    c.body.rotation.z = 0.22 * k;
    c.head.rotation.z = 0.25 * k;
    c.head.rotation.x = -0.12 * k;
    c.armL.rotation.x = -1.45;
    c.armR.rotation.x = -1.45;
    c.armL.rotation.z = 0.55;
    c.armR.rotation.z = -0.4;
    c.legL.rotation.x = -0.8 * k;
    c.legR.rotation.x = 0.55 * k;
    c.legL.rotation.z = 0.28 * k;
    c.legR.rotation.z = -0.12 * k;
  } else if (act === "walk") {
    // marche décidée : grandes enjambées, bras qui balancent, buste droit
    const r = Math.sin(t * 5.2);
    c.legL.rotation.x = r * 0.62;
    c.legR.rotation.x = -r * 0.62;
    c.armL.rotation.x = -r * 0.52;
    c.armR.rotation.x = r * 0.52;
    c.body.rotation.x = 0.07;
    c.head.rotation.y += r * 0.05;
  } else if (act === "jump") {
    // saut : les pieds quittent le sol, les bras montent, le buste se replie
    const hop = Math.abs(Math.sin(t * 3.4));
    c.root.position.y = hop * 0.55;
    c.legL.rotation.x = -0.5 + hop * 0.2;
    c.legR.rotation.x = -0.5 + hop * 0.2;
    c.armL.rotation.x = -1.5 * hop;
    c.armR.rotation.x = -1.5 * hop;
    c.armL.rotation.z = 0.25 * hop;
    c.armR.rotation.z = -0.25 * hop;
    c.body.rotation.x = -0.08 + hop * 0.12;
    c.head.rotation.x = -0.06;
  } else if (act === "reagir") {
    // reaction : leger hochement de tete, epaules detendues, un bras qui s'ouvre
    const r = Math.sin(t * 2.1);
    c.head.rotation.x += r * 0.06;
    c.head.rotation.y += Math.sin(t * 1.3) * 0.08;
    c.body.rotation.x = Math.sin(t * 1.7) * 0.02;
    c.armR.rotation.x = -0.25 + r * 0.08;
    c.armR.rotation.z = -0.12;
    c.armL.rotation.x = -0.2 - r * 0.05;
    c.armL.rotation.z = 0.1;
  } else if (act === "recevoir") {
    // recevoir : les deux mains tendues devant, paumes ouvertes
    const r = Math.sin(t * 2.4) * 0.06;
    c.armL.rotation.x = -1.12 + r;
    c.armR.rotation.x = -1.12 - r;
    c.armL.rotation.z = 0.16;
    c.armR.rotation.z = -0.16;
    c.body.rotation.x = 0.05;
    c.head.rotation.x = 0.04;
  } else if (act === "carry") {
    // porter : les deux bras devant, l'objet soulevé, le buste en arrière
    c.armL.rotation.x = -1.35;
    c.armR.rotation.x = -1.3;
    c.armL.rotation.z = 0.12;
    c.armR.rotation.z = -0.12;
    c.body.rotation.x = -0.12;
    c.head.rotation.x = 0.08;
    c.root.position.y = Math.abs(Math.sin(t * 5.4)) * 0.03;
  } else if (act === "throw") {
    // lancer : le bras part de l'arrière et fouette vers l'avant
    const th = (Math.sin(t * 2.6) + 1) / 2;
    c.armR.rotation.x = lerp(0.9, -2.1, th);
    c.armR.rotation.z = -0.2;
    c.body.rotation.y = lerp(-0.28, 0.22, th) * 0.5;
    c.head.rotation.y += 0.1 * th;
    c.legL.rotation.x = 0.2;
    c.legR.rotation.x = -0.18;
  } else if (act === "reparer") {
    // Réparation : c'est le BUSTE qui s'incline vers l'avant, pas la tête.
    // À 0,62 + 0,30 la tête partait à l'horizontale sur les images n27-n30 :
    // elle suivait le buste de 30° au lieu des 20-30° vus dans le monde réel.
    // Ici le buste penche de 0,50 rad (≈ 29°) et la tête de 0,22 rad (≈ 13°) :
    // le regard tombe sur l'objet, la nuque reste visible.
    const tool = Math.sin(t * 7.5);
    c.root.position.y = -0.24;
    c.body.rotation.x = 0.5;
    c.head.rotation.x = 0.22;
    c.head.rotation.z = 0;
    c.head.rotation.y += 0.08;
    c.legL.rotation.x = -0.5;
    c.legR.rotation.x = -0.38;
    // le bras droit tient l'outil et va-et-vient, le gauche tient l'objet
    c.armR.rotation.x = -0.85 + tool * 0.26;
    c.armL.rotation.x = -0.6 + tool * 0.1;
    c.armR.rotation.z = -0.12;
    c.armL.rotation.z = 0.12;
  } else if (act === "pousser") {
    // Pousser : le buste part en avant, les bras sont tendus devant, les
    // jambes avancent lentement. Le vélo avance avec lui (voir le bloc
    // accessoire : la position du vélo suit le héros image par image).
    // L'amplitude monte du début au milieu de la scène : immobile au départ,
    // le geste se lit en écart d'angle (>= 30°), au lieu d'une pose figée.
    const g = 0.08 + 0.92 * Math.min(1, Math.max(0, q) * 1.9);
    const st = Math.sin(t * 3.4);
    c.body.rotation.x = 0.24 * g;
    c.head.rotation.x = -0.06;
    c.armL.rotation.x = -1.32 * g;
    c.armR.rotation.x = -1.3 * g;
    // Les deux bras s'écartent en montant : tendus pile devant, ils se
    // cachaient derrière le buste. La poussée reste portée par le buste.
    c.armL.rotation.z = 0.1 - 2.0 * g;
    c.armR.rotation.z = -0.1 + 2.0 * g;
    c.armL.rotation.x = -0.5 * g;
    c.armR.rotation.x = -0.5 * g;
    c.legL.rotation.x = st * 0.34;
    c.legR.rotation.x = -st * 0.34;
    c.root.position.y = Math.abs(st) * 0.02;
  } else     if (act === "frapper") {
    // Série 29 : frapper = un bras Tendu vers la cible, à hauteur d'épaule,
    // le buste qui accompagne le coup. Avant, le poing montait sur le côté
    // (rotation z) : sur une image, on lisait un salut, pas un coup.
    const kp = Math.min(1, Math.max(0, q));
    const montee = Math.min(1, kp * 3.2);
    // Bras levé en diagonale vers la cible (x + z) : de face, un bras pointé
    // droit sur la caméra était caché par la baguette et le buste.
    const coup = -1.65 + Math.sin(t * 7.2) * 0.06;
    c.armR.rotation.x = lerp(0.25, coup, montee);
    c.armR.rotation.z = -0.45 * montee;
    c.armL.rotation.x = -0.25;
    c.armL.rotation.z = 0.15;
    c.body.rotation.x = 0.06 + 0.14 * montee;
    c.body.rotation.y = (kp > 0.45 ? 0.32 : -0.08);
    c.head.rotation.x = -0.08;
    c.head.rotation.y = -0.22 * montee;
    c.legL.rotation.x = 0.24;
    c.legR.rotation.x = -0.22;
    c.root.position.z = baseZ + 0.12 * montee;
  } else if (act === "rouler") {
    // Rouler : assis sur la selle, jambes de part et d'autre du cadre, mains
    // au guidon. La hauteur du bassin est posée pour la selle du vélo (0,9
    // dans le modèle, ×1,35 à l'écran) : le personnage ne flotte pas au-dessus.
    const pedal = Math.sin(t * 7.2);
    // Le bassin se pose sur la selle : hauteur du vélo 0,9 × échelle 1,35 =
    // 1,215, moins le haut des jambes (0,86) donne 0,30. Les pieds tombent
    // alors sur le pédalier (0,36 dans le modèle du vélo).
    c.root.position.y = 0.3;
    c.body.rotation.x = 0.16;
    c.head.rotation.x = -0.04;
    c.head.rotation.z = 0;
    // genoux écartés (z) pour passer de part et d'autre du cadre, pieds en
    // bas sur les pédales
    c.legL.rotation.x = -1.05 + pedal * 0.45;
    c.legR.rotation.x = -1.05 - pedal * 0.45;
    c.legL.rotation.z = 0.2;
    c.legR.rotation.z = -0.2;
    // mains au guidon, bras tendus vers l'avant et vers le bas
    c.armL.rotation.x = -1.0;
    c.armR.rotation.x = -1.0;
    c.armL.rotation.z = 0.26;
    c.armR.rotation.z = -0.26;
  } else if (act === "barriere") {
    // Barrière : le bras monte puis redescend, la barre suit (bloc accessoire).
    const bp = (t % 2.4) / 2.4;
    const lift = bp < 0.5 ? lerp(-0.6, -2.3, bp / 0.5) : lerp(-2.3, -0.6, (bp - 0.5) / 0.5);
    c.armR.rotation.x = lift;
    c.armR.rotation.z = -0.15;
    c.armL.rotation.x = -0.25;
    c.body.rotation.x = 0.04;
    c.head.rotation.x = -0.16;
  } else if (act === "poser") {
    // Poser : on se penche, on dépose, puis on se redresse et on recule d'un pas.
    const kq = clamp(q);
    // Série 20 : penché limité à 19° (0,34) — à 26° la tête de Zoé passait
    // devant Léo en plan à deux (part de Léo 0,875).
    const bend = kq < 0.55 ? lerp(0.1, 0.34, kq / 0.55) : lerp(0.34, 0.04, (kq - 0.55) / 0.45);
    c.body.rotation.x = bend;
    c.root.position.y = 0;
    c.armL.rotation.x = -0.35 - 0.7 * (bend / 0.34);
    c.armR.rotation.x = -0.35 - 0.56 * (bend / 0.34);
    c.armL.rotation.z = 0.1;
    c.armR.rotation.z = -0.1;
    // La tête contre-tourne : c'est le buste qui se penche. Sans cela, la
    // tête partait à 46° et plus, et l'image montrait un personnage la tête
    // à l'horizontale (mesure : tête à 33,9° en « regarder », plus de 45° en
    // « poser »).
    c.head.rotation.x = -0.55 * bend;
    c.root.position.z = baseZ + (kq > 0.62 ? -((kq - 0.62) / 0.38) * 0.26 : 0);
  } else if (act === "donner") {
    // Série 29 : donner = les DEUX mains tendues à hauteur de poitrine, seules
    // ou l'objet est placé entre elles (voir le placement de l'accessoire).
    // Un seul bras tendu se lisait comme un salut ou un pointage.
    const gd = 0.06 + 0.94 * Math.min(1, Math.max(0, q) * 1.9);
    const fr = Math.sin(t * 1.6) * 0.04;
    c.armR.rotation.x = (-1.18 + fr) * gd;
    c.armR.rotation.z = -0.36 * gd;
    c.armL.rotation.x = (-1.18 - fr) * gd;
    c.armL.rotation.z = 0.36 * gd;
    c.body.rotation.x = 0.06;
    c.head.rotation.x = 0.04;
    c.legL.rotation.x = 0.12;
    c.legR.rotation.x = -0.1;
  } else if (act === "tendre") {
    // Tendre : le bras part le long du corps, puis se tend vers l'avant, à
    // hauteur de poitrine, main ouverte. Sans cette pose, l'action « tendre »
    // tombait sur la pose de repos : 4,5° d'écart, sous les 30° attendus.
    // L'amplitude va de -0,15 rad (bras le long du corps) à -1,60 rad (bras
    // tendu devant) : environ 83° d'écart, stable quel que soit l'instant.
    const gt = Math.min(1, Math.max(0, q) * 3.0);
    // Le bras se lève latéralement et haut ; la rotation x reste faible pour
    // qu'il ne passe pas derrière le buste.
    c.armR.rotation.x = lerp(-0.15, -0.35, gt);
    c.armR.rotation.z = -0.12 + 2.3 * gt;
    c.armL.rotation.x = -0.12;
    c.armL.rotation.z = 0.1;
    c.body.rotation.x = 0.03;
    c.head.rotation.x = 0.04;
    c.legL.rotation.x = 0.1;
    c.legR.rotation.x = -0.08;
  } else if (act === "appeler") {
    // Appeler : main contre l'oreille, coude HAUT (le bras plié se lit de
    // loin), tête inclinée sur le côté qui tient le téléphone.
    // Appeler : le bras monte vers l'oreille au fil de la scène.
    const ga = 0.22 + 0.78 * Math.min(1, Math.max(0, q) * 1.7);
    c.armR.rotation.x = (-2.45 + Math.sin(t * 2.2) * 0.04) * ga;
    c.armR.rotation.z = 0.6 * ga;
    c.armL.rotation.x = -0.22;
    c.armL.rotation.z = 0.14;
    c.head.rotation.z = 0.16;
    c.head.rotation.x = -0.04;
    c.body.rotation.x = 0.03;
    c.body.rotation.y = -0.1;
  } else if (act === "parler") {
    // Parler : gestes courts des deux bras, tête qui hoche.
    c.armR.rotation.x = -0.5 + Math.sin(t * 2.6) * 0.22;
    c.armL.rotation.x = -0.35 + Math.sin(t * 2.1 + 1) * 0.18;
    c.armR.rotation.z = -0.22;
    c.armL.rotation.z = 0.2;
    c.head.rotation.x = 0.03 * Math.sin(t * 2.2);
    c.body.rotation.x = 0.03;
  } else if (act === "montrer") {
    // Montrer : un bras tendu sur le côté, l'index vers l'objet.
    // Montrer : le bras se lève sur le côté, de zéro jusqu'au pointage.
    const gm = 0.06 + 0.94 * Math.min(1, Math.max(0, q) * 1.9);
    c.armR.rotation.z = -1.35 * gm;
    c.armR.rotation.x = (-0.2 + Math.sin(t * 1.6) * 0.04) * gm;
    c.armL.rotation.x = -0.14;
    c.head.rotation.y += 0.12;
    c.body.rotation.y += 0.1;
    c.body.rotation.x = 0.02;
  } else if (act === "emmener") {
    // Emmener : l'enfant est derrière, la main tire en arrière, le buste
    // avance. Sans le bras tendu vers l'arrière, la scène ressemblait à deux
    // personnes qui marchent côte à côte.
    {
      const pull = Math.sin(t * 3.1);
      c.armL.rotation.x = 1.15 + pull * 0.16;
      c.armL.rotation.z = 0.2;
      c.armR.rotation.x = -0.55 - pull * 0.2;
      c.body.rotation.x = 0.24;
      c.body.rotation.y = 0.12;
      c.head.rotation.y = 0.2;
      c.legL.rotation.x = pull * 0.4;
      c.legR.rotation.x = -pull * 0.4;
      c.root.position.y = Math.abs(pull) * 0.02;
    }
    // (le geste est décrit ci-dessus : un seul bloc, sinon le second écrasait
    // le premier et le bras retombait)
  } else if (act === "regarder") {
    // Série 29 : regarder = la tête se tourne franchement vers la cible (~35°),
    // le buste accompagne un peu. Avant, la tête restait droite et le buste
    // pliait vers l'avant : de face, rien ne disait où le personnage regardait.
    const gd = 0.25 + 0.75 * Math.min(1, Math.max(0, q) * 2.0);
    const cote = (c.root.rotation.y || 0) >= 0 ? 1 : -1;
    c.head.rotation.y = 0.62 * gd * cote;
    c.head.rotation.x = -0.06;
    c.head.rotation.z = 0;
    c.body.rotation.y = 0.16 * gd * cote;
    c.body.rotation.x = 0.1 * gd;
    c.armL.rotation.x = -0.2;
    c.armR.rotation.x = -0.2;
    c.root.position.y = 0;
  } else if (act === "marcher") {
    // Marche normale : foulée ample, bras qui balancent.
    const mw = Math.sin(t * 4.4);
    c.legL.rotation.x = mw * 0.5;
    c.legR.rotation.x = -mw * 0.5;
    c.armL.rotation.x = -mw * 0.42;
    c.armR.rotation.x = mw * 0.42;
    c.body.rotation.x = 0.05;
  } else if (act === "courir_reculer") {
    const r = Math.sin(t * 9.5);
    c.legL.rotation.x = r * 0.85;
    c.legR.rotation.x = -r * 0.85;
    c.armL.rotation.x = r * 0.65;
    c.armR.rotation.x = -r * 0.65;
    c.body.rotation.x = -0.18;
    c.root.position.y = Math.abs(r) * 0.05;
  } else if (act === "arreter") {
    // arrêt net : jambes écartées, bras levés en protection, buste en arrière
    c.legL.rotation.x = -0.25;
    c.legR.rotation.x = 0.22;
    c.legL.rotation.z = 0.22;
    c.legR.rotation.z = -0.22;
    c.armL.rotation.x = -1.2;
    c.armR.rotation.x = -1.2;
    c.armL.rotation.z = 0.3;
    c.armR.rotation.z = -0.3;
    c.body.rotation.x = -0.12;
    c.head.rotation.x = -0.06;
  } else if (act === "manger") {
    // main vers la bouche, tête qui hoche
    const f = Math.sin(t * 5.2);
    c.armR.rotation.x = -1.9 + f * 0.3;
    c.armR.rotation.z = -0.34;
    c.armL.rotation.x = -0.55;
    c.head.rotation.x = 0.08 + f * 0.04;
    c.body.rotation.x = 0.04;
  } else if (act === "boire") {
    const f = Math.sin(t * 3.0);
    c.armR.rotation.x = -2.1 + f * 0.25;
    c.armR.rotation.z = -0.3;
    c.head.rotation.x = -0.16 - f * 0.08;
    c.body.rotation.x = -0.04;
  } else if (act === "couper_cheveux") {
    // deux mains au-dessus de la tête, geste de ciseaux
    const f = Math.sin(t * 6.5);
    c.armL.rotation.x = -2.2;
    c.armR.rotation.x = -2.2;
    c.armL.rotation.z = 0.5 + f * 0.22;
    c.armR.rotation.z = -0.5 - f * 0.22;
    c.head.rotation.x = 0.1;
    c.body.rotation.x = 0.08;
  } else if (act === "serrer_main") {
    // main tendue devant, pompage de la poignée de main
    const f = Math.sin(t * 5.5) * 0.12;
    const g = 0.05 + 0.95 * Math.min(1, Math.max(0, q) * 2.2);
    c.armR.rotation.x = -1.25 * g + f;
    c.armR.rotation.z = -0.1;
    c.armL.rotation.x = -0.85 * g;
    c.armL.rotation.z = 0.1;
    c.body.rotation.x = 0.08;
    c.head.rotation.x = -0.03;
  } else if (act === "embrasser") {
    const g = 0.08 + 0.92 * Math.min(1, Math.max(0, q) * 2.0);
    c.body.rotation.x = 0.2 * g;
    c.head.rotation.x = 0.12 * g;
    c.armL.rotation.x = -1.35 * g;
    c.armR.rotation.x = -1.35 * g;
    c.armL.rotation.z = 0.32;
    c.armR.rotation.z = -0.32;
  } else if (act === "ramasser") {
    // Série 29 : ramasser = buste penché (~66°), bassin abaissé et main droite
    // qui descend jusqu'au sol, devant l'objet cité. Au milieu du plan la main
    // est près du sol (mesure : main_y ≈ 0,2) puis le buste se relève un peu.
    const k = clamp(q);
    const bend = k < 0.5 ? lerp(0.15, 1.15, k / 0.5) : lerp(1.15, 0.62, (k - 0.5) / 0.5);
    const rk = bend / 1.15;
    c.root.position.y = -0.22 * rk;
    c.body.rotation.x = bend;
    c.head.rotation.x = -0.45 * bend;
    c.head.rotation.y = 0;
    c.armR.rotation.x = -bend - 0.32 + Math.sin(t * 1.4) * 0.04;
    c.armR.rotation.z = -0.06;
    c.armL.rotation.x = -bend - 0.1;
    c.armL.rotation.z = 0.12;
    c.legL.rotation.x = -0.55 * rk;
    c.legR.rotation.x = 0.4 * rk;
  } else if (act === "ranger") {
    const f = Math.sin(t * 3.4) * 0.15;
    c.armR.rotation.x = -0.75 + f;
    c.armR.rotation.z = -0.55;
    c.armL.rotation.x = -0.3;
    c.body.rotation.x = 0.12;
    c.head.rotation.x = 0.12;
  } else if (act === "ouvrir" || act === "fermer" || act === "sonner") {
    const f = act === "sonner" ? Math.abs(Math.sin(t * 7)) * 0.18 : Math.sin(t * 2.4) * 0.22;
    const g = 0.1 + 0.9 * Math.min(1, Math.max(0, q) * 2.0);
    c.armR.rotation.x = -(act === "sonner" ? 1.35 : 1.0) * g - f;
    c.armR.rotation.z = -0.12;
    c.armL.rotation.x = -0.2;
    c.body.rotation.x = act === "fermer" ? 0.14 : 0.05;
    c.legL.rotation.x = 0.12;
    c.legR.rotation.x = -0.1;
  } else if (act === "sourire") {
    const f = Math.sin(t * 2.2);
    c.body.rotation.x = 0.02;
    c.body.rotation.z = 0;
    c.armR.rotation.x = -0.55 - f * 0.15;
    c.armR.rotation.z = -0.35;
    c.armL.rotation.x = -0.35;
    c.head.rotation.x = -0.05;
    c.head.rotation.z = 0.06 * f;
    c.root.position.y = Math.abs(f) * 0.025;
  } else if (act === "applaudir") {
    const f = Math.sin(t * 11);
    c.armL.rotation.x = -1.45;
    c.armR.rotation.x = -1.45;
    c.armL.rotation.z = -0.45 - f * 0.35;
    c.armR.rotation.z = 0.45 + f * 0.35;
    c.head.rotation.x = -0.08;
    c.body.rotation.x = -0.04;
  } else if (act === "crier") {
    const f = Math.sin(t * 6.2);
    c.armL.rotation.x = -2.4 - f * 0.2;
    c.armR.rotation.x = -2.4 + f * 0.2;
    c.armL.rotation.z = 0.4;
    c.armR.rotation.z = -0.4;
    c.head.rotation.x = -0.14;
    c.body.rotation.x = -0.06 + f * 0.03;
    c.root.position.y = Math.abs(f) * 0.03;
    // bouche grande ouverte
    try {
      if (c.mouthCurve) c.mouthCurve.visible = false;
      if (c.mouthOpen) {
        c.mouthOpen.visible = true;
        c.mouthOpen.scale.set(0.95, 0.95, 1);
      }
      if (c.teeth) c.teeth.visible = true;
    } catch {}
  }

  // Une robe ne suit pas une jambe qui part à 70° : courir, s'asseoir ou
  // s'endormir faisait traverser le tissu par le genou et le pied. Sous une
  // jupe, la course des jambes est bornée à ce que le vêtement peut couvrir.
  if (c.skirt) {
    const max = 0.34;
    c.legL.rotation.x = Math.max(-max, Math.min(max, c.legL.rotation.x));
    c.legR.rotation.x = Math.max(-max, Math.min(max, c.legR.rotation.x));
  }
}

/* ======================================================================
   Accessoires 3D (remplacent les emojis du mode 2D)
   ====================================================================== */

function makeProp(emoji, pal) {
  const g = new THREE.Group();
  const wood = MAT(0x8a5a34);
  const metal = MAT(0xd9c07a);
  const dark = MAT(0x1a1622);
  const accent = MAT(pal.accent2);
  const glass = new THREE.MeshPhongMaterial({ color: 0x9fc6ff, specular: 0xffffff, shininess: 160, transparent: true, opacity: 0.6 });
  const e = String(emoji || "");

  // Le vélo : objet central de certaines histoires (le vélo promis, le vélo
  // réparé). Deux roues noires posées au sol, un cadre ROUGE vif, un guidon,
  // une selle. Sans ce modèle, la scène qui dit « le vélo rouge » ne montrait
  // qu'un personnage dans une rue.
  if (e.includes("🎂")) {
    // Gâteau d'anniversaire en blocs : boîte rose, étage crème, étage rose,
    // bougies crème et cerises. Hauteur ~0,74 unité, soit ~25 % de la taille
    // d'un personnage : lisible dans la main.
    const rose = MAT(0xf48fb1);
    const roseFonce = MAT(0xe26a94);
    const creme = MAT(0xfff3d6);
    const cerise = MAT(0xd9304a, { emissive: 0x400008 });
    g.add(box(0.80, 0.30, 0.62, rose, 0, 0.15, 0));
    g.add(box(0.74, 0.09, 0.56, creme, 0, 0.345, 0));
    g.add(box(0.66, 0.20, 0.50, roseFonce, 0, 0.49, 0));
    g.add(box(0.70, 0.08, 0.54, creme, 0, 0.63, 0));
    for (const [cx, cz] of [[-0.2, -0.14], [0.2, -0.14], [-0.2, 0.14], [0.2, 0.14]]) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), cerise);
      c.position.set(cx, 0.70, cz);
      g.add(c);
    }
    for (const cx of [-0.12, 0.12]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), creme);
      b.position.set(cx, 0.76, 0);
      g.add(b);
    }
  } else if (e.includes("🚲")) {
    const red = MAT(0xd42a2a, { emissive: 0x300000 });
    const tyre = MAT(0x14121a);
    const chrome = MAT(0xb9c0cc);
    // Les roues sont des GROUPES nommés : la jante et ses rayons tournent
    // ensemble quand le vélo roule. Avant, les rayons étaient posés à côté de
    // la jante et une rotation n'aurait fait tourner qu'un anneau vide.
    const makeWheel = (wx, name) => {
      const w = new THREE.Group();
      w.name = name;
      w.add(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 10, 26), tyre));
      for (const rot of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        const sp = box(0.62, 0.028, 0.028, chrome, 0, 0, 0);
        sp.rotation.z = rot;
        w.add(sp);
      }
      w.position.set(wx, 0.32, 0);
      g.add(w);
    };
    makeWheel(-0.5, "wheelL");
    makeWheel(0.5, "wheelR");
    // cadre : deux tubes qui se croisent, rouge saturé, lisible en plan large
    const top = box(0.78, 0.075, 0.075, red, 0.02, 0.72, 0);
    top.rotation.z = 0.05;
    const down = box(0.86, 0.075, 0.075, red, 0.1, 0.5, 0);
    down.rotation.z = -0.42;
    const seatTube = box(0.075, 0.44, 0.075, red, -0.22, 0.58, 0);
    seatTube.rotation.z = 0.22;
    const fork = box(0.075, 0.5, 0.075, red, 0.48, 0.6, 0);
    fork.rotation.z = 0.3;
    const stay = box(0.5, 0.06, 0.06, red, -0.28, 0.36, 0);
    stay.rotation.z = 0.12;
    g.add(top, down, seatTube, fork, stay);
    // guidon, potence, selle, pédalier
    g.add(box(0.52, 0.06, 0.06, chrome, 0.52, 0.94, 0));
    g.add(box(0.06, 0.16, 0.06, chrome, 0.5, 0.86, 0));
    // Selle : une vraie assise, en cuir brun, avec sa tige. Le bloc gris de
    // 0,3 × 0,15 se lisait comme une caisse posée sur le cadre.
    const saddle = MAT(0x5a3524);
    g.add(box(0.1, 0.1, 0.1, chrome, -0.26, 0.82, 0));
    const seat = box(0.34, 0.07, 0.17, saddle, -0.26, 0.89, 0);
    seat.rotation.z = -0.06;
    g.add(seat);
    g.add(box(0.1, 0.06, 0.14, MAT(0x8a5a3a), -0.4, 0.9, 0));
    // pédales : deux petites plaques de chaque côté du pédalier, pour que les
    // pieds du cavalier aient quelque chose sous eux
    g.add(box(0.14, 0.04, 0.22, MAT(0x2a2233), -0.02, 0.3, 0.16));
    g.add(box(0.14, 0.04, 0.22, MAT(0x2a2233), -0.02, 0.3, -0.16));
    const crank = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 8, 18), chrome);
    crank.position.set(-0.02, 0.36, 0);
    g.add(crank);
  } else if (e.includes("⛔")) {
    // Barrière de rue : deux poteaux et une barre rayée rouge et blanc. La
    // barre porte un nom (« bar ») : le geste « barriere » la lève et la baisse.
    const red = MAT(0xd63a32);
    const white = MAT(0xf2f2f2);
    g.add(box(0.16, 1.15, 0.16, MAT(0x8a8a92), -0.95, 0.58, 0));
    g.add(box(0.16, 1.15, 0.16, MAT(0x8a8a92), 0.95, 0.58, 0));
    // La barre tourne autour du POTEAU GAUCHE (charnière), pas autour de son
    // milieu : une barre qui pivote au centre ressemble à une hélice et on ne
    // voit pas qu'elle se lève.
    const bar = new THREE.Group();
    bar.name = "bar";
    for (let i = 0; i < 6; i++) {
      bar.add(box(0.33, 0.16, 0.12, i % 2 ? white : red, 0.165 + i * 0.33, 0, 0));
    }
    bar.position.set(-0.95, 0.95, 0);
    g.add(bar);
  } else if (e.includes("🚪")) {
    g.add(box(1.6, 2.6, 0.18, wood, 0, 1.3, 0));
    g.add(box(1.72, 2.72, 0.1, MAT(0x2a2130), 0, 1.32, -0.12));
    g.add(box(0.1, 0.1, 0.1, metal, 0.55, 1.25, 0.14));
  } else if (e.includes("🗝") || e.includes("🔑")) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 10, 24), metal);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    g.add(box(0.5, 0.09, 0.09, metal, 0.44, 0, 0));
    g.add(box(0.1, 0.16, 0.09, metal, 0.64, -0.1, 0));
    g.position.y = 0.9;
  } else if (e.includes("🪑") || e.includes("🛋")) {
    g.add(box(0.9, 0.12, 0.9, wood, 0, 0.55, 0));
    g.add(box(0.9, 0.9, 0.12, wood, 0, 1.0, -0.4));
    for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]])
      g.add(box(0.1, 0.55, 0.1, wood, x, 0.28, z));
  } else if (e.includes("🏠") || e.includes("🏚")) {
    g.add(box(1.4, 1.1, 1.2, MAT(0xc9b18a), 0, 0.55, 0));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.8, 4), MAT(0x8c3b34));
    roof.position.y = 1.45;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);
    g.add(box(0.34, 0.5, 0.05, dark, 0, 0.32, 0.62));
  } else if (e.includes("🪞") || e.includes("🪟")) {
    g.add(box(1.0, 1.4, 0.08, metal, 0, 1.2, 0));
    g.add(box(0.86, 1.26, 0.02, glass, 0, 1.2, 0.06));
  } else if (e.includes("🕯") || e.includes("🔦")) {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.6, 16), MAT(0xf1e2c0)));
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), MAT(0xffd27a, { emissive: 0xffaa33 }));
    flame.position.y = 0.4;
    g.add(flame);
    g.position.y = 0.6;
  } else if (e.includes("🌙")) {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 24), MAT(0xfff4c4, { emissive: 0x554422 }));
    moon.position.y = 0.6;
    g.add(moon);
  } else if (e.includes("👀")) {
    for (const s of [-1, 1]) {
      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 20), MAT(0xffffff));
      eyeball.position.set(s * 0.3, 0.9, 0);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), dark);
      pupil.position.set(s * 0.3, 0.9, 0.2);
      g.add(eyeball, pupil);
    }
  } else if (e.includes("👣")) {
    for (let i = 0; i < 2; i++) g.add(box(0.24, 0.06, 0.42, dark, i * 0.4 - 0.2, 0.05, i * 0.5));
  } else if (e.includes("🚦")) {
    g.add(box(0.32, 1.1, 0.3, dark, 0, 1.2, 0));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), MAT(0xff5252)));
    g.children[1].position.set(0, 1.55, 0.18);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), MAT(0x6ee7a0)));
    g.children[2].position.set(0, 0.95, 0.18);
  } else if (e.includes("📕")) {
    // carnet : couverture rouge, pages crème, élastique — et le crayon qui va avec
    g.add(box(1.18, 0.17, 0.84, MAT(0xb0302a), 0, 0.09, 0));
    g.add(box(1.06, 0.15, 0.78, MAT(0xf3e7c8), 0.02, 0.22, 0));
    g.add(box(1.18, 0.17, 0.84, MAT(0xb0302a), 0, 0.35, 0));
    g.add(box(0.08, 0.45, 0.86, MAT(0x8d211c), -0.55, 0.22, 0));
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.98, 8), MAT(0xf0b43a));
    pen.rotation.z = Math.PI / 2;
    pen.position.set(0.06, 0.53, 0.14);
    g.add(pen);
    g.position.y = 0.78;
  } else if (e.includes("✏")) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.0, 8), MAT(0xf0b43a));
    body.rotation.z = Math.PI / 2;
    g.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 8), MAT(0xe8d3a8));
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.6;
    g.add(tip);
    g.add(box(0.16, 0.15, 0.15, MAT(0xd6635a), -0.56, 0, 0));
    g.position.y = 1.0;
  } else if (e.includes("📷")) {
    g.add(box(1.1, 0.56, 0.6, MAT(0x2a2130), 0, 0.4, 0));
    g.add(box(1.32, 0.16, 0.5, MAT(0x3d3040), 0, 0.75, 0));
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.36, 18), dark);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0.1, 0.4, 0.42);
    g.add(lens);
    const optic = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 18), glass);
    optic.rotation.x = Math.PI / 2;
    optic.position.set(0.1, 0.4, 0.46);
    g.add(optic);
    g.add(box(0.22, 0.13, 0.1, MAT(0xf0d25a), -0.42, 0.78, 0));
    g.position.y = 0.85;
  } else if (e.includes("📮")) {
    // boîte aux lettres sur son poteau
    g.add(box(0.18, 1.45, 0.18, MAT(0x4a2c1a), 0, 0.72, 0));
    g.add(box(0.84, 0.62, 1.02, MAT(0x2f6fb2), 0, 1.72, 0));
    g.add(box(0.9, 0.1, 1.1, MAT(0x1f4d7e), 0, 2.04, 0));
    g.add(box(0.58, 0.09, 0.05, dark, 0, 1.78, 0.53));
    g.add(box(0.1, 0.76, 0.1, MAT(0x8a8a92), 0.6, 1.85, 0.1));
    g.add(box(0.64, 0.46, 0.05, MAT(0xd63a32), 0.94, 2.06, 0.1));
    g.position.y = 0.12;
  } else if (e.includes("🪧")) {
    // panneau de rue : le sujet des histoires de plaques
    g.add(box(0.16, 2.3, 0.16, MAT(0x8a8a92), 0, 1.15, 0));
    g.add(box(1.55, 0.72, 0.1, MAT(0x2f6f45), 0.1, 2.14, 0));
    g.add(box(1.38, 0.58, 0.04, MAT(0xf2f0e6), 0.1, 2.14, 0.07));
    for (let i = 0; i < 2; i++) g.add(box(1.02, 0.07, 0.03, MAT(0x2f6f45), 0.1, 2.28 - i * 0.24, 0.1));
    g.position.y = 0.06;
  } else if (e.includes("✉")) {
    g.add(box(1.34, 0.9, 0.08, MAT(0xf6f2e4), 0, 0, 0));
    const flapL = box(0.86, 0.06, 0.1, MAT(0xe0d6bc), -0.3, 0.18, 0.06);
    flapL.rotation.z = -0.72;
    const flapR = box(0.86, 0.06, 0.1, MAT(0xe0d6bc), 0.3, 0.18, 0.06);
    flapR.rotation.z = 0.72;
    g.add(flapL, flapR);
    g.add(box(0.32, 0.32, 0.05, MAT(0xd63a32), 0.44, -0.2, 0.07));
    g.position.y = 1.0;
  } else if (e.includes("📱")) {
    g.add(box(0.56, 1.28, 0.1, MAT(0x1a1622), 0, 0, 0));
    g.add(box(0.58, 1.12, 0.04, MAT(0x8fc9ec, { emissive: 0x123040 }), 0, 0.02, 0.07));
    g.add(box(0.18, 0.05, 0.03, MAT(0x8a8a92), 0, 0.6, 0.07));
    g.position.y = 1.15;
  } else if (e.includes("🎒")) {
    g.add(box(0.92, 1.08, 0.56, MAT(0xd0603a), 0, 0, 0));
    g.add(box(0.62, 0.52, 0.18, MAT(0xb84c2e), 0, -0.18, 0.32));
    g.add(box(0.15, 1.0, 0.12, MAT(0x8d3a22), -0.56, 0, 0));
    g.add(box(0.15, 1.0, 0.12, MAT(0x8d3a22), 0.56, 0, 0));
    g.position.y = 1.18;
  } else if (e.includes("💰")) {
    for (let i = 0; i < 4; i++) g.add(box(0.92, 0.1, 0.52, MAT(0x6aa88a), (i % 2) * 0.06, i * 0.11, 0));
    g.add(box(0.26, 0.11, 0.26, MAT(0x4f8a6d), 0.05, 0.46, 0));
    g.position.y = 1.0;
  } else if (e.includes("🎁")) {
    g.add(box(0.92, 0.82, 0.92, MAT(0xd63a32), 0, 0, 0));
    g.add(box(0.17, 0.88, 0.98, MAT(0xf0d25a), 0, 0.02, 0));
    g.add(box(0.98, 0.88, 0.17, MAT(0xf0d25a), 0, 0.02, 0));
    g.add(box(0.24, 0.24, 0.24, MAT(0xf0d25a), 0, 0.5, 0));
    g.position.y = 1.2;
  } else if (e.includes("💻")) {
    g.add(box(1.2, 0.08, 0.82, MAT(0xc9ced6), 0, 0, 0.1));
    const lid = box(1.2, 0.84, 0.07, MAT(0xb4bac4), 0, 0.42, -0.3);
    lid.rotation.x = -0.3;
    g.add(lid);
    const screen = box(1.06, 0.7, 0.03, MAT(0x8fc9ec, { emissive: 0x123040 }), 0, 0.44, -0.25);
    screen.rotation.x = -0.3;
    g.add(screen);
    g.position.y = 1.05;
  } else if (e.includes("⚽")) {
    // Ballon rouge à panneaux crème : lisible comme « ballon rouge » (C2).
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 20), MAT(0xe23a32)));
    for (const [px, py, pz] of [[0, 0.4, 0], [0.3, -0.14, 0.22], [-0.3, -0.14, -0.22], [0.3, -0.14, -0.22], [-0.3, -0.14, 0.22]]) {
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), MAT(0xf6f2e4));
      patch.position.set(px, py, pz);
      patch.scale.setScalar(0.62);
      g.add(patch);
    }
    g.position.y = 0.48;
  } else if (e.includes("🔪")) {
    g.add(box(0.98, 0.2, 0.06, MAT(0xd0d6de), 0.3, 0, 0));
    g.add(box(0.34, 0.16, 0.12, MAT(0x4a2c1a), -0.36, 0, 0));
    g.position.y = 1.0;
  } else if (e.includes("🍾")) {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.92, 16), MAT(0x2f6f45)));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.36, 12), MAT(0x2f6f45));
    neck.position.y = 0.62;
    g.add(neck);
    g.add(box(0.2, 0.7, 0.06, MAT(0xf6f2e4), 0, -0.05, 0.19));
    g.position.y = 1.0;
  } else if (e.includes("🧾")) {
    // reçu : feuille claire, lignes de texte, coin plié
    const paper = box(0.9, 1.15, 0.04, MAT(0xf6f2e4), 0, 0, 0);
    paper.rotation.z = 0.07;
    g.add(paper);
    for (let k = 0; k < 4; k++) g.add(box(0.62 - k * 0.1, 0.06, 0.05, MAT(0x8a8a92), -0.06, 0.34 - k * 0.22, 0.04));
    g.add(box(0.3, 0.08, 0.05, MAT(0xd63a32), -0.2, -0.44, 0.04));
    g.position.y = 1.05;
  } else if (e.includes("☕")) {
    // Tasse bleue : soucoupe blanche, tasse bleue, anse et café. Modèle propre
    // (série 23) pour que le plan puisse choisir « tasse » sans objet gris.
    const bleu = MAT(0x2f6fd6);
    const blanc = MAT(0xf2f2f2);
    const cafe = MAT(0x4a2c1a);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.06, 20), blanc));
    const tasse = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.24, 0.44, 20), bleu);
    tasse.position.y = 0.25;
    g.add(tasse);
    const surface = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 20), cafe);
    surface.position.y = 0.475;
    g.add(surface);
    const anse = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 18), bleu);
    anse.position.set(0.34, 0.27, 0);
    anse.rotation.y = Math.PI / 2;
    g.add(anse);
    g.position.y = 0.9;
  } else if (e.includes("🖨")) {
    // imprimante : caisse sombre, bac à papier, feuille qui sort
    g.add(box(1.5, 0.9, 1.1, MAT(0x3d3040), 0, 0.45, 0));
    g.add(box(1.56, 0.12, 1.16, MAT(0x24202c), 0, 0.9, 0));
    g.add(box(1.0, 0.5, 0.7, MAT(0x6a6a78), 0, 1.16, -0.1));
    const sheet = box(0.8, 0.6, 0.02, MAT(0xf6f2e4), 0, 1.35, 0.3);
    sheet.rotation.x = -0.5;
    g.add(sheet);
    g.add(box(0.2, 0.12, 0.05, MAT(0x3ddc84), 0.6, 0.82, 0.57));
  } else if (e.includes("🥄")) {
    // cuillère : manche et cuiller
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8), MAT(0xd0d6de));
    handle.rotation.z = Math.PI / 2;
    g.add(handle);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), MAT(0xd0d6de));
    bowl.scale.set(1, 0.45, 0.8);
    bowl.position.x = 0.56;
    g.add(bowl);
    g.position.y = 1.05;
  } else if (e.includes("🏥")) {
    // hôpital : bâtiment clair avec une croix rouge
    g.add(box(2.2, 2.6, 1.8, MAT(0xe9eef5), 0, 1.3, 0));
    g.add(box(2.3, 0.16, 1.9, MAT(0xc9d3e0), 0, 2.62, 0));
    g.add(box(0.8, 0.8, 0.06, MAT(0xd63a32), 0, 1.9, 0.92));
    g.add(box(0.24, 0.6, 0.07, MAT(0xf6f2e4), 0, 1.9, 0.95));
    g.add(box(0.6, 0.24, 0.07, MAT(0xf6f2e4), 0, 1.9, 0.95));
    for (const x of [-0.6, 0, 0.6]) g.add(box(0.42, 0.5, 0.06, MAT(0x8fc9ec), x, 0.85, 0.92));
  } else if (e.includes("🥾")) {
    // botte : tige souple et semelle épaisse
    g.add(box(0.55, 0.9, 0.5, MAT(0x6b4a2f), 0, 0.55, 0.1));
    g.add(box(0.6, 0.22, 1.1, MAT(0x3a2a1c), 0, 0.12, -0.2));
    g.add(box(0.5, 0.18, 0.75, MAT(0x6b4a2f), 0, 0.28, -0.3));
  } else if (e.includes("🧹")) {
    // balai : manche et brosse
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.9, 8), MAT(0xc9a06a));
    stick.position.y = 1.15;
    g.add(stick);
    g.add(box(0.75, 0.55, 0.3, MAT(0xd9b45c), 0, 0.3, 0));
    g.add(box(0.85, 0.18, 0.34, MAT(0xb8893c), 0, 0.06, 0));
  } else if (e.includes("🍲")) {
    // casserole : métal clair, couvercle et deux anses
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.56, 0.6, 18), MAT(0xc9d2dc));
    pot.position.y = 0.4;
    g.add(pot);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.1, 18), MAT(0xaeb8c4));
    lid.position.y = 0.74;
    g.add(lid);
    g.add(box(0.24, 0.12, 0.24, MAT(0x6a6a78), 0, 0.86, 0));
    for (const s of [-1, 1]) g.add(box(0.2, 0.12, 0.34, MAT(0xaeb8c4), s * 0.82, 0.5, 0));
  } else if (e.includes("💡")) {
    // ampoule : verre chaud et douille
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), MAT(0xffe9a3, { emissive: 0x7a6414 }));
    bulb.scale.set(1, 1.15, 1);
    g.add(bulb);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 10), MAT(0xb8c0c8));
    base.position.y = -0.4;
    g.add(base);
    g.position.y = 1.05;
  } else if (e.includes("☂")) {
    // parapluie ouvert : manche, toile en cône, poignée en crochet
    g.add(box(0.07, 2.0, 0.07, MAT(0x4a3324), 0, 1.0, 0));
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.55, 12, 1, true), MAT(0xe0457b, { side: THREE.DoubleSide }));
    canopy.position.y = 2.0;
    canopy.castShadow = true;
    g.add(canopy);
    g.add(box(0.4, 0.08, 0.08, MAT(0x2b2418), 0.16, 0.04, 0));
  } else if (e.includes("🧦")) {
    // chaussette jaune : jambe, pied, deux rayures
    g.add(box(0.42, 0.86, 0.36, MAT(0xf2c531), 0, 0.46, 0));
    g.add(box(0.46, 0.26, 0.62, MAT(0xf2c531), 0, 0.14, 0.14));
    for (let k = 0; k < 2; k++) g.add(box(0.44, 0.1, 0.38, MAT(0x2f6fb2), 0, 0.8 - k * 0.22, 0));
    g.position.y = 0.2;
  } else if (e.includes("🪁")) {
    // cerf-volant : losange de toile, croix de bois, queue qui pend
    const kite = box(0.9, 0.9, 0.05, MAT(0xff4d6d), 0, 0, 0);
    kite.rotation.z = Math.PI / 4;
    g.add(kite);
    g.add(box(0.06, 0.92, 0.06, MAT(0xf6f2e4), 0, 0, 0.03));
    g.add(box(0.92, 0.06, 0.06, MAT(0xf6f2e4), 0, 0, 0.03));
    for (let k = 0; k < 4; k++) g.add(box(0.12, 0.12, 0.04, MAT(0x4da3ff), -0.2 - k * 0.16, -0.78 - k * 0.2, 0));
    g.position.y = 1.5;
  } else if (e.includes("🖍")) {
    // craie : bâtonnet clair et son étiquette
    const chalk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.64, 8), MAT(0xf3f0e4));
    chalk.rotation.z = Math.PI / 2;
    g.add(chalk);
    g.add(box(0.26, 0.21, 0.21, MAT(0x2f6fb2), 0, 0, 0));
    g.position.y = 1.02;
  } else if (e.includes("🏷")) {
    // étiquette : carton clair, deux lignes, un trou et sa ficelle
    g.add(box(0.92, 0.56, 0.05, MAT(0xf6f2e4), 0, 0, 0));
    g.add(box(0.32, 0.1, 0.06, MAT(0xd63a32), -0.16, 0.07, 0.03));
    g.add(box(0.38, 0.07, 0.06, MAT(0x8a8a92), 0.12, -0.12, 0.03));
    const tag = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 12), MAT(0x8a8a92));
    tag.position.set(-0.36, 0.19, 0.03);
    g.add(tag);
    g.add(box(0.36, 0.03, 0.03, MAT(0xc9b18a), -0.52, 0.3, 0.03));
    g.position.y = 1.06;
  } else if (e.includes("🎩")) {
    // chapeau : bord large, tube sombre, ruban rouge
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 20), MAT(0x1e1a22));
    g.add(brim);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.72, 20), MAT(0x1e1a22));
    tube.position.y = 0.38;
    g.add(tube);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.11, 20), MAT(0xd63a32));
    band.position.y = 0.1;
    g.add(band);
    g.position.y = 1.0;
  } else if (e.includes("🧳")) {
    // valise : caisse brune, poignée, coins dorés
    g.add(box(1.1, 1.2, 0.5, MAT(0x8a5a34), 0, 0.62, 0));
    g.add(box(0.36, 0.16, 0.16, MAT(0x3d3040), 0, 1.3, 0));
    for (const [x, y] of [[-0.5, 0.14], [0.5, 0.14], [-0.5, 1.1], [0.5, 1.1]]) g.add(box(0.14, 0.14, 0.56, MAT(0xd9c07a), x, y, 0));
    g.add(box(1.02, 0.1, 0.06, MAT(0xd9c07a), 0, 0.64, 0.28));
  } else if (e.includes("🎟")) {
    // Série 32 : ticket DORÉ (objet central de S2), lisible en gros plan :
    // carton or, bord plus foncé, perforation, lignes crème et sceau rouge.
    const or = MAT(0xf2c230, { emissive: 0x3a2a00 });
    g.add(box(1.38, 0.80, 0.07, MAT(0x9a7308), 0, 0, -0.03));
    g.add(box(1.30, 0.72, 0.10, or, 0, 0, 0));
    g.add(box(0.07, 0.72, 0.12, MAT(0x7a5a00), 0.40, 0, 0.01));
    for (let k = 0; k < 3; k++) g.add(box(0.54 - k * 0.06, 0.07, 0.12, MAT(0xfff6d8), -0.29 + k * 0.03, 0.18 - k * 0.17, 0.02));
    const sceau = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 14), MAT(0xd9482f));
    sceau.rotation.x = Math.PI / 2;
    sceau.position.set(-0.52, -0.04, 0.09);
    g.add(sceau);
    const etoile = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 5), MAT(0xffe9a0));
    etoile.rotation.x = Math.PI / 2;
    etoile.position.set(-0.52, -0.04, 0.14);
    g.add(etoile);
    g.position.y = 1.05;
  } else if (e.includes("🥽")) {
    // lunettes de piscine : deux verres, un pont et la sangle
    for (const s of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 18), MAT(0x2f9ad6));
      lens.position.set(s * 0.29, 0, 0);
      g.add(lens);
      const gl = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), glass);
      gl.position.set(s * 0.29, 0, 0.01);
      g.add(gl);
    }
    g.add(box(0.12, 0.1, 0.1, MAT(0x2f9ad6), 0, 0, 0));
    g.add(box(0.9, 0.1, 0.06, MAT(0xe0457b), -0.7, 0, -0.2));
    g.position.y = 1.15;
  } else if (e.includes("🖼")) {
    // tableau encadré : cadre doré et toile colorée
    g.add(box(1.5, 1.2, 0.1, MAT(0xc9a44a), 0, 0, 0));
    g.add(box(1.24, 0.94, 0.06, MAT(0x3f6fb2), 0, 0, 0.07));
    g.add(box(0.5, 0.34, 0.03, MAT(0xf2c531), -0.2, -0.16, 0.11));
    g.add(box(0.2, 0.5, 0.03, MAT(0x3f9e6a), 0.3, 0.06, 0.11));
    g.position.y = 1.35;
  } else if (e.includes("📜")) {
    // parchemin : rouleau de papier et son sceau
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.5, 16), MAT(0xf3e7c8));
    scroll.rotation.z = Math.PI / 2;
    g.add(scroll);
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.14, 16), MAT(0xc9a06a));
      cap.rotation.z = Math.PI / 2;
      cap.position.x = s * 0.76;
      g.add(cap);
    }
    g.add(box(0.34, 0.34, 0.1, MAT(0xb02a3a), 0, 0, 0.24));
    g.position.y = 1.1;
  } else if (e.includes("🔧")) {
    // clé plate : manche et tête ouverte
    g.add(box(1.0, 0.13, 0.13, MAT(0xc9ced6), 0, 0, 0));
    for (const s of [-1, 1]) {
      const head = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.09, 8, 16), MAT(0xc9ced6));
      head.position.x = s * 0.56;
      g.add(head);
    }
    g.position.y = 1.05;
  } else if (e.includes("🍊")) {
    // orange : sphère orange vif, feuille verte, posée au sol.
    // Série 29 : rayon 0,32 : à 0,45 l'orange tenue devant soi cachait tout
    // le buste (scène 17) ; à 0,32 elle reste lisible entre les deux mains.
    // (0,95 au sol, 0,92 entre les mains) : elle se lit sans écraser le plan.
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), MAT(0xf59a1a));
    g.add(fruit);
    g.add(box(0.1, 0.08, 0.05, MAT(0x5a3a1a), 0, 0.32, 0));
    const leaf = box(0.24, 0.05, 0.13, MAT(0x3f9a4a), 0.18, 0.49, 0);
    leaf.rotation.z = -0.35;
    g.add(leaf);
    g.position.y = 0.47;
  } else if (e.includes("🥖")) {
    // baguette : longue, dorée, avec ses entailles.
    // Série 29 : 2,05 de long (au lieu de 1,9), rayon 0,19 ; l'insert la cadre
    // entière au lieu de la couper au bord.
    const bread = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 2.05, 14), MAT(0xd9a44a));
    bread.rotation.z = Math.PI / 2;
    g.add(bread);
    for (let k = 0; k < 4; k++) {
      const cut = box(0.1, 0.07, 0.28, MAT(0xf0c46a), -0.65 + k * 0.43, 0.15, 0);
      cut.rotation.z = 0.5;
      g.add(cut);
    }
    g.position.y = 1.05;
  } else if (e.includes("👟")) {
    // chaussure : semelle blanche, tige colorée, lacets
    g.add(box(1.1, 0.16, 0.42, MAT(0xf2f2f2), 0, 0.08, 0.04));
    g.add(box(0.86, 0.34, 0.38, MAT(0x2f6fb2), -0.08, 0.3, 0));
    g.add(box(0.36, 0.28, 0.34, MAT(0x2f6fb2), 0.36, 0.24, 0));
    for (let k = 0; k < 3; k++) g.add(box(0.2, 0.04, 0.2, MAT(0xf2c531), -0.2 + k * 0.2, 0.5, 0));
    g.position.y = 0.95;
  } else if (e.includes("🔥")) {
    // four de boulanger : caisse sombre, porte vitrée et lueur
    g.add(box(1.6, 1.9, 1.1, MAT(0x5a5f6a), 0, 0.95, 0));
    g.add(box(1.7, 0.16, 1.2, MAT(0x3a3f48), 0, 1.98, 0));
    g.add(box(1.1, 0.9, 0.08, MAT(0xffb347, { emissive: 0x8a4a10 }), 0, 1.1, 0.56));
    g.add(box(0.9, 0.5, 0.06, MAT(0xffe0a0, { emissive: 0x8a5a10 }), 0, 1.05, 0.6));
    g.add(box(0.2, 0.2, 0.12, MAT(0xd9a44a), 0.62, 1.5, 0.56));
  } else if (e.includes("🐓") || e.includes("🐔")) {
    // coq (modèle simple en blocs, série 29) : corps blanc, crête et barbillon
    // rouges, bec jaune, pattes orange, queue verte. Avant, « le coq du
    // voisin » ne sortait aucun modèle : la scène 15 montrait un humain noir.
    g.add(box(0.92, 0.64, 0.58, MAT(0xf1ede2), 0, 0.78, 0));
    g.add(box(0.44, 0.44, 0.42, MAT(0xf1ede2), 0.44, 1.2, 0));
    g.add(box(0.3, 0.15, 0.32, MAT(0xd83a2e), 0.44, 1.47, 0));
    g.add(box(0.2, 0.1, 0.14, MAT(0xf2b134), 0.71, 1.16, 0));
    g.add(box(0.12, 0.22, 0.12, MAT(0xd83a2e), 0.44, 0.96, 0));
    for (const dx of [-0.28, 0.28]) {
      g.add(box(0.12, 0.46, 0.12, MAT(0xe6a02c), dx, 0.23, 0));
      g.add(box(0.3, 0.08, 0.36, MAT(0xe6a02c), dx, 0.04, 0.08));
    }
    const q1 = box(0.18, 0.66, 0.3, MAT(0x2f7a4a), -0.6, 1.1, 0);
    q1.rotation.z = 0.6;
    g.add(q1);
    const q2 = box(0.16, 0.5, 0.26, MAT(0x3a8f56), -0.7, 0.82, 0);
    q2.rotation.z = 0.95;
    g.add(q2);
  } else {
    // caisse par défaut : posée au sol (elle flottait 20 cm au-dessus du sol)
    g.add(box(0.7, 0.7, 0.7, accent, 0, 0.35, 0));
    g.add(box(0.78, 0.1, 0.78, metal, 0, 0.75, 0));
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

/* ======================================================================
   Décor : une pièce en volume, éclairée, avec ses meubles
   ====================================================================== */

// Couleurs de murs, tapis et canapé : une chambre par vidéo, pas la même
// pièce bleue à chaque histoire.
const ROOM_WALLS = [0xdfe7f2, 0xf3e6cc, 0xe8dff0, 0xd9ecdd, 0xf2dddd, 0xe6e2d6];
const ROOM_RUGS = [0x1c2540, 0x3a2440, 0x203a30, 0x402a20, 0x2a2f4a];
const ROOM_SOFAS = [0x39507a, 0x7a4a52, 0x4a6a52, 0x6a5a3a, 0x4a4a70];

function buildRoom(pal, variant = 0) {
  const room = new THREE.Group();
  const wallHex = ROOM_WALLS[variant % ROOM_WALLS.length];
  const wall = MAT(wallHex);
  const wallBack = MAT(shade(wallHex, -0.14));
  const floorM = MAT(0x6b4527);
  const trim = MAT(shade(wallHex, -0.34));
  const rugHex = ROOM_RUGS[variant % ROOM_RUGS.length];
  const sofaHex = ROOM_SOFAS[variant % ROOM_SOFAS.length];

  const floor = box(80, 0.3, 80, floorM, 0, -0.15, 20);
  floor.name = "sol";
  room.add(floor);

  room.add(box(18, 9, 0.4, wallBack, 0, 4.5, -6.2));
  // murs latéraux arrêtés avant la caméra : sinon ils remplissent les bords du cadre
  room.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  room.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  room.add(box(18, 0.5, 0.1, trim, 0, 0.25, -5.98));
  room.add(box(0.1, 0.5, 9, trim, -5.98, 0.25, -1.7));
  room.add(box(0.1, 0.5, 9, trim, 5.98, 0.25, -1.7));

  // porte au fond (posée devant le mur, sinon elle disparaît dedans)
  room.add(box(2.1, 4.4, 0.2, MAT(0x2a2130), 3.4, 2.2, -5.94));
  room.children[room.children.length - 1].name = "porte";
  room.add(box(1.8, 4.1, 0.14, MAT(0x3d2b22), 3.4, 2.05, -5.88));
  room.children[room.children.length - 1].name = "porte";
  const seam = new THREE.Mesh(
    new THREE.PlaneGeometry(0.1, 4.0),
    new THREE.MeshBasicMaterial({ color: 0xffcf8a })
  );
  seam.position.set(4.25, 2.05, -5.79);
  room.add(seam);

  // fenêtre ouverte sur le ciel de jour
  room.add(box(3.2, 2.6, 0.08, MAT(0xf2f0e6), -4.2, 4.6, -5.96));
  room.children[room.children.length - 1].name = "fenêtre";
  room.add(box(3.0, 2.4, 0.16, MAT(0x8fc9ec), -4.2, 4.6, -5.9));
  room.children[room.children.length - 1].name = "fenêtre";
  const sunPatch = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial({ color: 0xfff8dc }));
  sunPatch.position.set(-3.6, 5.1, -5.82);
  room.add(sunPatch);

  // tapis
  const rug = box(7.6, 0.04, 5.2, MAT(rugHex), 0, 0.02, 0.6);
  rug.name = "tapis";
  room.add(rug);

  // table + cadre
  room.add(box(2.6, 0.16, 1.4, MAT(0x7d532e), -4.0, 1.0, 0.8));
  room.children[room.children.length - 1].name = "table";
  for (const [x, z] of [[-5.1, 0.3], [-2.9, 0.3], [-5.1, 1.3], [-2.9, 1.3]]) {
    room.add(box(0.16, 1.0, 0.16, MAT(0x4a2c1a), x, 0.5, z));
    room.children[room.children.length - 1].name = "table";
  }

  // étagère à livres contre le mur de gauche
  room.add(box(0.4, 3.4, 2.6, MAT(0x4a2c1a), -5.9, 1.7, -1.6));
  room.children[room.children.length - 1].name = "étagère";
  for (let i = 0; i < 3; i++) {
    room.add(box(0.34, 0.06, 2.5, MAT(0x6b4526), -5.86, 0.7 + i * 1.0, -1.6));
    for (let b = 0; b < 6; b++) {
      const col = [0xb8564a, 0x4a7ab8, 0xc9a44a, 0x6aa88a][(b + i) % 4];
      room.add(box(0.24, 0.62, 0.16, MAT(col), -5.8, 1.05 + i * 1.0, -2.6 + b * 0.34));
    }
  }

  // canapé
  room.add(box(2.8, 0.5, 1.2, MAT(sofaHex), 3.9, 0.45, 1.6));
  room.children[room.children.length - 1].name = "canapé";
  room.add(box(2.8, 1.0, 0.35, MAT(shade(sofaHex, -0.16)), 3.9, 0.95, 2.1));
  room.children[room.children.length - 1].name = "canapé";
  room.add(box(0.35, 0.9, 1.2, MAT(shade(sofaHex, -0.16)), 2.55, 0.65, 1.6));
  room.children[room.children.length - 1].name = "canapé";
  room.add(box(0.35, 0.9, 1.2, MAT(shade(sofaHex, -0.16)), 5.25, 0.65, 1.6));
  room.children[room.children.length - 1].name = "canapé";
  // coussins : la pièce a une couleur, pas juste un canapé bleu
  room.add(box(0.5, 0.5, 0.16, MAT(0xe8b04a), 3.4, 0.78, 1.02));
  room.add(box(0.5, 0.5, 0.16, MAT(0xd9603a), 4.4, 0.78, 1.02));

  // cadres au mur (décalés de la fenêtre) et plantes vertes : un intérieur habité
  for (const [x, y, col] of [[1.1, 4.5, 0x37506e], [2.6, 3.7, 0xd9603a]]) {
    room.add(box(1.4, 1.15, 0.1, MAT(0x2a2130), x, y, -5.96));
    room.add(box(1.2, 0.95, 0.06, MAT(col), x, y, -5.9));
  }
  for (const [x, z, s] of [[-5.2, 2.4, 1.0], [5.3, -1.0, 0.78]]) {
    room.add(box(0.72 * s, 0.6 * s, 0.72 * s, MAT(0xc4633a), x, 0.3 * s, z));
    for (let k = 0; k < 5; k++) {
      const leaf = box(0.12, 1.0 * s, 0.12, MAT(0x2f9e3f), x + (k - 2) * 0.13 * s, (0.95 + (k % 2) * 0.2) * s, z);
      leaf.rotation.z = (k - 2) * 0.22;
      room.add(leaf);
    }
  }

  // suspension
  const cord = box(0.05, 1.2, 0.05, MAT(0x14121a), 0, 8.4, 0.4);
  room.add(cord);
  const shadeM = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.6, 18, 1, true), MAT(0x241d2a, { side: THREE.DoubleSide }));
  shadeM.position.set(0, 7.7, 0.4);
  shadeM.castShadow = true;
  room.add(shadeM);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
  bulb.position.set(0, 7.5, 0.4);
  room.add(bulb);

  // plinthes
  room.traverse((o) => {
    if (o.isMesh) {
      o.receiveShadow = true;
      if (o.geometry.type !== "PlaneGeometry" && o.geometry.type !== "CircleGeometry") o.castShadow = true;
    }
  });
  return room;
}

/** Couloir : murs rapprochés, portes, appliques et tapis de course. */
function buildHallway(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.62));
  const back = MAT(shade(pal.bg2, 0.52));
  const floorM = MAT(0x5a3a24);
  const dark = MAT(0x241d2c);
  const trim = MAT(shade(pal.bg2, -0.32));

  g.add(box(80, 0.3, 80, floorM, 0, -0.19, 20));
  // Série 20 : le mur du fond s'ouvre sur l'ascenseur (porte à deux battants
  // et cabine fermée derrière) : on voit Léo et Zoé sortir de la cabine.
  for (const s of [-1, 1]) {
    const m = box(2.2, 9, 0.4, back, s * 2.1, 4.5, -6.4);
    m.name = "mur_piece";
    g.add(m);
  }
  {
    const m = box(2.0, 4.9, 0.4, back, 0, 6.55, -6.4);
    m.name = "mur_piece";
    g.add(m);
  }
  // cabine / palier derrière la porte : boîte fermée, sol, plafond, lumière
  {
    const st = MAT(0x9aa6b5), stD = MAT(0x6d7887), stL = MAT(0xc3ccd8);
    g.add(box(2.6, 0.3, 2.7, MAT(0x565e6b), 0, -0.175, -7.55));
    g.add(box(2.6, 0.24, 2.7, MAT(0xe4eaf1), 0, 4.68, -7.55));
    g.add(box(2.7, 5.0, 0.2, st, 0, 2.4, -8.85));
    for (const s of [-1, 1]) g.add(box(0.2, 4.9, 2.7, st, s * 1.25, 2.35, -7.55));
    const hl = new THREE.PointLight(0xfff0d0, 26, 9, 2);
    hl.position.set(0, 3.6, -7.2);
    g.add(hl);
    // cadre métallique + battants (groupes nommés pour l'ouverture par scène)
    for (const s of [-1, 1]) g.add(box(0.14, 4.3, 0.3, stD, s * 1.07, 2.15, -6.16));
    g.add(box(2.34, 0.3, 0.3, stD, 0, 4.2, -6.16));
    for (const s of [-1, 1]) {
      const side = new THREE.Group();
      side.name = s < 0 ? "porteHallG" : "porteHallD";
      side.add(box(1.02, 4.1, 0.12, stL, 0, 2.05, 0));
      side.add(box(0.06, 4.1, 0.14, stD, s * 0.05, 2.05, 0.01));
      side.position.set(s * 0.51, 0, -6.16);
      side.userData.xFerme = s * 0.51;
      side.userData.xOuvert = s * 1.58;
      g.add(side);
    }
    // afficheur d'étage au-dessus de la porte
    const cAffH = document.createElement("canvas");
    cAffH.width = 256; cAffH.height = 96;
    const tAffH = new THREE.CanvasTexture(cAffH);
    tAffH.colorSpace = THREE.SRGBColorSpace;
    const affH = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.43), new THREE.MeshBasicMaterial({ map: tAffH }));
    affH.position.set(0, 4.85, -6.18);
    affH.name = "afficheur";
    g.add(affH);
    g.userData.afficheur = { canvas: cAffH, texture: tAffH, etage: -1 };
    // bouton d'appel à côté de la porte
    g.add(box(0.16, 0.34, 0.08, MAT(0x2f3540), 1.32, 2.0, -6.18));
    g.add(box(0.08, 0.08, 0.09, MAT(0xd9c07a), 1.32, 2.06, -6.14));
  }
  g.add(box(0.4, 9, 16.2, wall, -3.2, 4.5, 1.6));
  g.add(box(0.4, 9, 16.2, wall, 3.2, 4.5, 1.6));
  // plafond CLAIR : il était calculé en assombrissant la couleur du décor, ce
  // qui donnait un bandeau noir au-dessus du couloir. Un plafond d'appartement
  // reste blanc cassé, comme les murs.
  g.add(box(6.4, 0.3, 16.2, MAT(0xf1e9d8), 0, 8.6, 1.6));
  g.add(box(6.2, 0.1, 0.1, MAT(0xe2d9c6), 0, 8.42, -6.2));
  g.add(box(3.0, 0.05, 9.6, MAT(0x5a2a34), 0, -0.02, -0.6));
  g.children[g.children.length - 1].name = "tapis";

  for (let i = 0; i < 3; i++) {
    const z = -4.3 + i * 2.9;
    for (const s of [-1, 1]) {
      g.add(box(0.2, 3.6, 1.9, MAT(0x3d2b22), s * 3.0, 1.8, z));
      g.children[g.children.length - 1].name = "porte";
      g.add(box(0.14, 0.14, 0.14, MAT(0xd9c07a), s * 2.84, 1.7, z + 0.7));
      g.children[g.children.length - 1].name = "porte";
    }
  }
  for (let i = 0; i < 3; i++) {
    const z = -4.0 + i * 3.4;
    // luminaire collé au plafond (il flottait 30 cm sous le plafond)
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
    glow.position.set(0, 8.2, z);
    glow.name = "lampe";
    g.add(glow, box(0.5, 0.14, 0.5, trim, 0, 8.44, z));
    g.children[g.children.length - 1].name = "lampe";
  }



  // cadres le long des murs + plante + petite console : le couloir n'est plus nu
  for (let i = 0; i < 3; i++) {
    const z = -4.6 + i * 4.2;
    for (const s of [-1, 1]) {
      g.add(box(0.05, 0.95, 1.2, MAT(0x2a2130), s * 2.98, 4.4, z));
      g.add(box(0.04, 0.75, 1.0, MAT([0xe05a6a, 0x3f8fd6, 0xf0b429][(i + (s > 0 ? 1 : 0)) % 3]), s * 2.94, 4.4, z));
    }
  }
  g.add(box(1.1, 0.14, 0.6, MAT(0x7d532e), 2.4, 1.0, -1.4));
  g.add(box(0.9, 0.9, 0.2, MAT(0x4a2c1a), 2.4, 0.5, -1.4));
  g.add(box(0.6, 0.7, 0.6, MAT(0xc4633a), -2.5, 0.35, -2.2));
  for (let k = 0; k < 5; k++) {
    const leaf = box(0.1, 0.9, 0.1, MAT(0x2f9e3f), -2.5 + (k - 2) * 0.12, 1.0 + (k % 2) * 0.16, -2.2);
    leaf.rotation.z = (k - 2) * 0.24;
    g.add(leaf);
  }
  const hallLight = new THREE.PointLight(0xfff2d8, 70, 20, 2);
  hallLight.position.set(0, 7.4, 0.6);
  g.add(hallLight);
  return g;
}

/** Cuisine : plans de travail, frigo, table et carrelage. */
function buildKitchen(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.54));
  const back = MAT(shade(pal.bg2, 0.44));
  const tile = MAT(0xe4ded0);
  const wood = MAT(0x7d532e);

  g.add(box(80, 0.3, 80, tile, 0, -0.19, 20));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0xa9a294), 0, 0.0, -6 + i * 1.6));
  g.add(box(18, 9, 0.4, back, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));

  for (const s of [-1, 1]) {
    g.add(box(2.6, 3.2, 1.2, MAT(0xe6e0d2), s * 3.7, 1.6, -5.3));
    g.children[g.children.length - 1].name = "comptoir";
    g.add(box(2.8, 0.18, 1.3, wood, s * 3.7, 3.3, -5.3));
    g.children[g.children.length - 1].name = "comptoir";
    g.add(box(2.0, 0.9, 0.08, MAT(0xcfc8b8), s * 3.7, 5.3, -5.14));
    g.children[g.children.length - 1].name = "comptoir";
  }
  g.add(box(1.9, 4.2, 1.6, MAT(0xe9e6de), 4.2, 2.1, -4.4));
  g.children[g.children.length - 1].name = "frigo";
  g.add(box(0.1, 1.2, 0.1, MAT(0x8a8a8a), 4.78, 2.4, -3.66));
  g.children[g.children.length - 1].name = "frigo";

  // table poussée sur le côté : elle était devant le personnage et lui coupait le corps
  g.add(box(2.8, 0.16, 1.6, wood, -3.0, 1.0, 1.2));
  g.children[g.children.length - 1].name = "table";
  for (const [x, z] of [[-4.2, 0.6], [-1.8, 0.6], [-4.2, 1.8], [-1.8, 1.8]]) {
    g.add(box(0.14, 1.0, 0.14, MAT(0x4a2c1a), x, 0.5, z));
    g.children[g.children.length - 1].name = "table";
  }
  for (const [x, z] of [[-3.8, 1.3], [-2.6, 1.0], [-1.9, 1.5]])
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.12, 14), MAT(0xd8dde8)).translateX(x).translateY(1.12).translateZ(z));

  // casseroles suspendues, horloge et plante aromatique : une cuisine qui vit
  for (let i = 0; i < 3; i++) {
    const px = 1.1 + i * 0.7;
    g.add(box(0.05, 0.55, 0.05, MAT(0x8a8a8a), px, 6.5, -5.94));
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.26, 14), MAT([0xc94a4a, 0x4a7ac9, 0xd9a03a][i])).translateX(px).translateY(6.1).translateZ(-5.94));
  }
  const kclock = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 18), MAT(0xf6f2e8));
  kclock.rotation.x = Math.PI / 2;
  kclock.position.set(-3.2, 6.6, -5.94);
  g.add(kclock);
  g.add(box(0.05, 0.24, 0.02, MAT(0x1a1622), -3.2, 6.72, -5.88));
  g.add(box(0.05, 0.02, 0.18, MAT(0x1a1622), -3.1, 6.6, -5.86));
  g.add(box(0.46, 0.4, 0.46, MAT(0xc4633a), -3.7, 3.6, -5.05));
  for (let k = 0; k < 5; k++) {
    const herb = box(0.09, 0.62, 0.09, MAT(0x2f9e3f), -3.7 + (k - 2) * 0.12, 4.1, -5.05);
    herb.rotation.z = (k - 2) * 0.2;
    g.add(herb);
  }

  // suspension : une tige relie l'ampoule au plafond de la pièce
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
  glow.position.set(0, 7.5, 0.6);
  g.add(glow, box(0.04, 1.5, 0.04, MAT(0x8a8a8a), 0, 8.25, 0.6));
  return g;
}

/** Véhicules : chaque type a sa silhouette (berline, van, pick-up, camion, taxi, bus). */
function vehicleMesh(kind, color) {
  const g = new THREE.Group();
  const paint = MAT(color);
  const paintDark = MAT(shade(color, -0.24));
  const glass = new THREE.MeshPhongMaterial({ color: 0x9fd6ef, specular: 0xffffff, shininess: 150 });
  const tyre = MAT(0x1b1b22);
  const rim = MAT(0xd2d7df);
  const wheels = [];
  const wheel = (x, z, r = 0.44, w = 0.32) => {
    const axle = new THREE.Group();
    axle.rotation.z = Math.PI / 2;
    axle.position.set(x, r, z);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), tyre);
    t.castShadow = true;
    axle.add(t);
    axle.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, w + 0.03, 12), rim));
    g.add(axle);
    wheels.push(t);
  };
  const pair = (z, r = 0.44) => {
    wheel(-1.16, z, r);
    wheel(1.16, z, r);
  };

  if (kind === "bus") {
    g.add(box(8.6, 2.7, 2.7, paint, 0, 1.6, 0));
    g.add(box(8.64, 0.44, 2.74, MAT(0x2f4fa8), 0, 1.02, 0));
    g.add(box(8.64, 0.2, 2.74, MAT(0xf2f2f2), 0, 2.9, 0));
    for (let i = 0; i < 5; i++) g.add(box(1.2, 0.8, 0.1, MAT(0x2a3a4a), -3.3 + i * 1.65, 2.3, 1.4));
    pair(2.7, 0.6);
    pair(-2.4, 0.6);
  } else if (kind === "van") {
    g.add(box(2.4, 1.9, 5.0, paint, 0, 1.1, 0));
    g.add(box(2.44, 0.62, 3.6, glass, 0, 1.68, 0.4));
    g.add(box(2.44, 0.18, 5.02, paintDark, 0, 0.58, 0));
    g.add(box(2.2, 0.16, 0.1, MAT(0xf2f2f2), 0, 0.9, 2.54));
    pair(1.6, 0.48);
    pair(-1.6, 0.48);
  } else if (kind === "pickup") {
    g.add(box(2.3, 0.8, 4.8, paint, 0, 0.72, 0));
    g.add(box(2.24, 0.9, 1.9, paint, 0, 1.5, 0.85));
    g.add(box(2.18, 0.58, 1.7, glass, 0, 1.56, 0.9));
    // benne à l'arrière, ridelles basses
    g.add(box(2.1, 0.5, 0.12, paintDark, 0, 1.22, -2.3));
    g.add(box(0.12, 0.5, 2.1, paintDark, -1.09, 1.22, -1.2));
    g.add(box(0.12, 0.5, 2.1, paintDark, 1.09, 1.22, -1.2));
    pair(1.6, 0.48);
    pair(-1.7, 0.48);
  } else if (kind === "truck") {
    g.add(box(2.4, 1.8, 2.4, paint, 0, 1.1, 1.6));
    g.add(box(2.36, 0.7, 0.1, glass, 0, 1.55, 2.7));
    g.add(box(2.5, 2.3, 4.4, MAT(0xe8e4da), 0, 1.35, -1.6));
    g.add(box(2.54, 0.18, 4.44, paintDark, 0, 0.32, -1.6));
    pair(2.0, 0.5);
    pair(-1.2, 0.5);
    pair(-2.4, 0.5);
  } else {
    // berline (et taxi : même caisse + enseigne)
    g.add(box(2.2, 0.78, 4.3, paint, 0, 0.56, 0));
    g.add(box(2.0, 0.72, 2.2, paint, 0, 1.28, -0.1));
    g.add(box(1.9, 0.5, 0.12, glass, 0, 1.32, 1.02));
    g.add(box(1.9, 0.5, 0.12, glass, 0, 1.32, -1.2));
    g.add(box(0.14, 0.46, 1.9, glass, 1.0, 1.32, -0.1));
    g.add(box(0.14, 0.46, 1.9, glass, -1.0, 1.32, -0.1));
    if (kind === "taxi") {
      g.add(box(0.6, 0.26, 0.9, MAT(0xf7e94a), 0, 1.72, -0.1));
      g.add(box(2.24, 0.1, 2.0, MAT(0x1c1c22), 0, 1.02, -0.1));
    }
    pair(1.5);
    pair(-1.5);
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { g, wheels };
}

/** Cour d'école : sol de cour, mur de briques, portail, banc et arbres. */
function buildCourEcole(pal) {
  const g = new THREE.Group();
  const sol = MAT(0xcbb692);
  const herbe = MAT(0x4f9e3f);
  const mur = MAT(0xb5523c);
  const brique = MAT(0x8f3f2f);
  const pierre = MAT(0xd9cdb8);
  const bois = MAT(0x8a5a34);
  const tronc = MAT(0x6b4423);
  const feuille = MAT(0x2f8f34);
  const feuille2 = MAT(0x3fae3f);
  const fer = MAT(0x22232a);
  const vitre = MAT(0x9fd0e8);

  // sol : pelouse autour, grande cour sable/ocre devant l'école
  g.add(box(90, 0.2, 90, herbe, 0, -0.16, -6));
  g.add(box(28, 0.24, 20, sol, 0, -0.10, 0.5));
  // marquage de terrain blanc, lisible au sol
  for (const x of [-3.6, 3.6]) g.add(box(0.12, 0.02, 10, MAT(0xf2f2f2), x, 0.03, 0.2));
  g.add(box(7.32, 0.02, 0.12, MAT(0xf2f2f2), 0, 0.03, -4.6));
  g.add(box(7.32, 0.02, 0.12, MAT(0xf2f2f2), 0, 0.03, 3.2));

  // mur de l'école au fond (briques + soubassement + couronnement clair)
  const murZ = -5.2;
  g.add(box(16, 5.4, 0.6, mur, 0, 2.7, murZ));
  g.add(box(16.5, 0.26, 0.85, pierre, 0, 5.52, murZ));
  g.add(box(16, 0.95, 0.14, brique, 0, 0.48, murZ + 0.37));
  // fenêtres, porte et horloge : on lit une école
  for (const x of [-5.4, -2.9, 1.6, 5.4]) {
    g.add(box(1.35, 1.6, 0.12, MAT(0x3b2a2a), x, 3.35, murZ + 0.36));
    g.add(box(1.12, 1.36, 0.06, vitre, x, 3.35, murZ + 0.44));
    g.add(box(0.06, 1.36, 0.07, MAT(0xf2f2f2), x, 3.35, murZ + 0.48));
    g.add(box(1.12, 0.06, 0.07, MAT(0xf2f2f2), x, 3.55, murZ + 0.48));
  }
  g.add(box(1.7, 2.9, 0.16, bois, -0.7, 1.45, murZ + 0.38));
  g.add(box(0.1, 2.9, 0.1, MAT(0x6b4526), -0.7, 1.45, murZ + 0.47));
  g.add(box(0.12, 0.12, 0.12, MAT(0xf0d25a), 0.28, 1.45, murZ + 0.5));
  const horloge = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.12, 20), MAT(0xf6f2e4));
  horloge.rotation.x = Math.PI / 2;
  horloge.position.set(-0.7, 4.75, murZ + 0.42);
  g.add(horloge);
  g.add(box(0.06, 0.34, 0.06, MAT(0x1a1622), -0.7, 4.88, murZ + 0.5));
  g.add(box(0.28, 0.06, 0.06, MAT(0x1a1622), -0.58, 4.75, murZ + 0.5));
  // fissure du mur (le script C2 la cite) : lézarde sombre en haut à droite
  g.add(box(0.08, 1.35, 0.08, MAT(0x3a1f18), 3.05, 4.35, murZ + 0.37));
  const br1 = box(0.07, 0.85, 0.08, MAT(0x3a1f18), 3.25, 3.86, murZ + 0.37);
  br1.rotation.z = 0.45;
  g.add(br1);
  const br2 = box(0.07, 0.75, 0.08, MAT(0x3a1f18), 2.82, 3.95, murZ + 0.37);
  br2.rotation.z = -0.5;
  g.add(br2);

  // portail : deux piliers de pierre et une grille sombre, à droite du mur
  for (const x of [2.1, 4.0]) {
    g.add(box(0.5, 3.5, 0.65, pierre, x, 1.75, murZ + 0.18));
    g.add(box(0.68, 0.2, 0.85, pierre, x, 3.62, murZ + 0.18));
  }
  for (let i = 0; i < 7; i++) {
    g.add(box(0.085, 2.75, 0.09, fer, 2.42 + i * 0.23, 1.65, murZ + 0.28));
  }
  g.add(box(1.75, 0.12, 0.12, fer, 3.05, 3.0, murZ + 0.28));
  g.add(box(1.75, 0.12, 0.12, fer, 3.05, 0.42, murZ + 0.28));

  // banc en bois à gauche, devant le mur
  g.add(box(2.7, 0.16, 0.82, bois, -3.0, 0.86, -0.3));
  g.add(box(2.7, 0.72, 0.14, bois, -3.0, 1.24, 0.08));
  for (const x of [-3.95, -2.05]) g.add(box(0.14, 0.86, 0.78, fer, x, 0.43, -0.3));

  // arbres : un grand à gauche, un plus petit à droite
  const arbre = (x, z, s) => {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.34 * s, 2.8 * s, 10), tronc);
    tr.position.set(x, 1.4 * s, z);
    g.add(tr);
    for (let k = 0; k < 3; k++) {
      const crown = new THREE.Mesh(new THREE.SphereGeometry((1.25 - k * 0.18) * s, 14, 12), k === 1 ? feuille2 : feuille);
      crown.position.set(x + (k === 2 ? 0.35 : 0) * s, (3.0 + k * 0.58) * s, z);
      crown.castShadow = true;
      g.add(crown);
    }
  };
  arbre(-4.5, -2.7, 1.05);
  arbre(4.2, -2.4, 0.82);

  const l = new THREE.PointLight(0xfff6dc, 58, 24, 2);
  l.position.set(0, 8.0, 2.0);
  g.add(l);
  return g;
}

/** Rue de jour : gazon, trottoir carrelé, route, maisons, ville au fond, trafic. */
function buildStreet(pal, variant = 0, theme = {}) {
  const g = new THREE.Group();
  const grass = MAT(theme.snow ? 0xeaf2fb : theme.poor ? 0x6f8f52 : 0x4fb03c);
  const road = MAT(0x3a3d45);
  const tile = MAT(0xd9cdb8);
  const grout = MAT(0xc4b7a2);
  const white = MAT(0xf2f2f2);
  const poleM = MAT(0x9aa0a8);
  const trunk = MAT(0x6b4423);
  const leaf = MAT(0x2f8f34);
  const leafLight = MAT(0x3fae3f);
  const glass = theme.night
    ? new THREE.MeshBasicMaterial({ color: 0xffd98a })
    : MAT(0x9fd0e8);

  // terrain + pelouse
  g.add(box(90, 0.2, 90, grass, 0, -0.12, -6));

  // place dallée devant la caméra (comme sur les références). Série 23 :
  // le dallage va jusqu'au bas du cadre (z ≈ 25) pour ne plus laisser une
  // bande de fond lavande sous les pieds dans les plans de rue.
  g.add(box(26, 0.22, 30, tile, 0, -0.11, 10.4));
  for (let i = -2; i <= 12; i++) g.add(box(26, 0.012, 0.06, grout, 0, 0.01, 0.9 + i * 1.9));
  for (let i = -3; i <= 3; i++) g.add(box(0.06, 0.012, 30, grout, i * 3.6, 0.01, 10.4));

  // trottoir + bordure
  g.add(box(64, 0.24, 3.6, MAT(0xe4e0d4), 0, -0.12, -0.9));
  g.add(box(64, 0.3, 0.4, MAT(0xcfcabb), 0, 0.0, -2.7));

  // route + ligne jaune pointillée + voies blanches + passage piéton
  g.add(box(64, 0.2, 9.2, road, 0, -0.1, -7.5));
  for (let i = -10; i <= 10; i++) g.add(box(1.6, 0.02, 0.18, MAT(0xf2cf3a), i * 2.9, 0.02, -7.5));
  for (let i = -10; i <= 10; i++) {
    g.add(box(1.8, 0.02, 0.14, white, i * 3.0, 0.02, -5.0));
    g.add(box(1.8, 0.02, 0.14, white, i * 3.0, 0.02, -10.0));
  }
  g.add(box(64, 0.02, 0.12, MAT(0xe8e8e8), 0, 0.02, -4.2));
  for (let i = 0; i < 6; i++) g.add(box(0.55, 0.02, 8.0, white, -1.6 + i * 0.95, 0.03, -7.5));
  // flèches et ligne d'arrêt : la rue ressemble à une vraie avenue
  for (const ax of [-7.5, 7.5]) {
    g.add(box(0.18, 0.02, 1.5, white, ax, 0.02, -5.0));
    g.add(box(0.6, 0.02, 0.18, white, ax + 0.2, 0.02, -5.6));
  }
  g.add(box(0.4, 0.02, 4.2, white, 3.9, 0.02, -5.0));

  // maisons de banlieue : façade colorée, toit pointu, fenêtres, porte, perron,
  // cheminée et barrière. Les couleurs tournent avec la graine de la vidéo :
  // deux histoires de rue n'ont plus les mêmes maisons.
  const HOUSE_STYLES = [
    [{ wall: 0xb85a4a, roof: 0x7d3a3a, door: 0x5a4230 }, { wall: 0x8a6a4a, roof: 0x5a3f2e, door: 0x6b3a2a }, { wall: 0x9aa7b8, roof: 0x4a5464, door: 0x2f4a6a }],
    [{ wall: 0xd6a84a, roof: 0x8a5a2a, door: 0x4a3520 }, { wall: 0x6f9a6a, roof: 0x3f6a3f, door: 0x2f4a2f }, { wall: 0xb87a9a, roof: 0x7a4a6a, door: 0x4a2a3a }],
    [{ wall: 0x7a8fb8, roof: 0x3f4f7a, door: 0x2a3550 }, { wall: 0xc98a5a, roof: 0x8a5a3a, door: 0x5a3a2a }, { wall: 0x9aa86a, roof: 0x5a6a3a, door: 0x3a4a2a }],
  ];
  let style = HOUSE_STYLES[variant % HOUSE_STYLES.length];
  if (theme.rich) {
    style = [
      { wall: 0xf1e6cf, roof: 0x8a6a3a, door: 0x6a4a20 },
      { wall: 0xe8d9b8, roof: 0x9a7a4a, door: 0x7a5a2a },
      { wall: 0xf4efe2, roof: 0x6a5a4a, door: 0x4a3a2a },
    ];
  } else if (theme.poor) {
    style = [
      { wall: 0x8a8078, roof: 0x5a5550, door: 0x4a4038 },
      { wall: 0x7a6a5a, roof: 0x4a443e, door: 0x3a3028 },
      { wall: 0x958c80, roof: 0x605a52, door: 0x50463a },
    ];
  }
  // cinq maisons serrées le long de l'avenue, toits plats comme dans les
  // références (et non plus trois pyramides isolées au milieu du gazon).
  const houses = [
    { x: -15.4, w: 5.6, h: 4.8, z: -13.8, ...style[0] },
    { x: -8.4, w: 5.4, h: 5.4, z: -13.4, ...style[1] },
    { x: -1.4, w: 5.6, h: 5.2, z: -14.0, ...style[2] },
    { x: 5.8, w: 5.4, h: 5.6, z: -13.5, ...style[0] },
    { x: 12.8, w: 5.8, h: 5.0, z: -13.9, ...style[1] },
  ];
  // une histoire d'école remplace les trois maisons du milieu par l'école
  const rows = theme.school ? [houses[0], houses[4]] : theme.shopfront ? [houses[0], houses[1], houses[4]] : houses;
  for (const ho of rows) {
    g.add(box(ho.w, ho.h, 5.2, MAT(ho.wall), ho.x, ho.h / 2, ho.z));
    // toit plat avec acrotère : la silhouette basse des villes des références
    g.add(box(ho.w * 1.08, 0.34, 5.7, MAT(ho.roof), ho.x, ho.h + 0.17, ho.z));
    g.add(box(ho.w * 1.08, 0.34, 0.26, MAT(shade(ho.roof, -0.18)), ho.x, ho.h + 0.4, ho.z + 2.8));
    if (theme.snow) g.add(box(ho.w * 1.12, 0.12, 5.78, MAT(0xf4f8ff), ho.x, ho.h + 0.4, ho.z));
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 2; c++) {
        const wx = ho.x - ho.w * 0.22 + c * ho.w * 0.44;
        const wy = 1.7 + r * 1.7;
        g.add(box(1.16, 1.26, 0.08, white, wx, wy, ho.z + 2.58));
        g.add(box(1.0, 1.1, 0.12, glass, wx, wy, ho.z + 2.64));
        // croisillons et volets : les fenêtres ressemblent à celles des références
        g.add(box(0.07, 1.1, 0.14, white, wx, wy, ho.z + 2.66));
        g.add(box(1.0, 0.07, 0.14, white, wx, wy, ho.z + 2.66));
        for (const s of [-1, 1]) g.add(box(0.2, 1.2, 0.1, MAT(shade(ho.wall, -0.24)), wx + s * 0.7, wy, ho.z + 2.66));
        if (r === 0 && c === 0) g.add(box(1.24, 0.16, 0.24, MAT(0x7a5a3a), wx, wy - 0.66, ho.z + 2.66));
      }
    g.add(box(1.1, 2.2, 0.14, MAT(ho.door), ho.x, 1.1, ho.z + 2.64));
    g.add(box(0.12, 0.12, 0.1, MAT(0xd9c07a), ho.x + 0.34, 1.05, ho.z + 2.72));
    g.add(box(0.5, 0.4, 0.08, white, ho.x - 0.62, 2.5, ho.z + 2.7));
    // perron, auvent sur deux poteaux et marche
    g.add(box(1.7, 0.18, 0.9, MAT(0xb0a796), ho.x, 0.09, ho.z + 3.15));
    g.add(box(1.9, 0.16, 1.05, MAT(ho.roof), ho.x, 2.95, ho.z + 3.1));
    for (const s of [-1, 1]) g.add(box(0.12, 2.9, 0.12, white, ho.x + s * 0.78, 1.45, ho.z + 3.5));
    // cheminée
    g.add(box(0.7, 1.1, 0.7, MAT(shade(ho.roof, -0.18)), ho.x + ho.w * 0.26, ho.h + 0.72, ho.z - 0.6));
    // barrière blanche et haie basse devant le jardin
    for (let k = 0; k < 7; k++) g.add(box(0.1, 0.75, 0.1, white, ho.x - ho.w * 0.42 + k * ho.w * 0.14, 0.38, ho.z + 3.6));
    g.add(box(ho.w * 0.92, 0.1, 0.1, white, ho.x, 0.6, ho.z + 3.6));
    g.add(box(ho.w * 0.92, 0.1, 0.1, white, ho.x, 0.25, ho.z + 3.6));
    for (const s of [-1, 1]) g.add(box(1.1, 0.8, 3.0, MAT(0x2f7f3a), ho.x + s * ho.w * 0.6, 0.4, ho.z + 2.1));
    // allée et boîte aux lettres
    g.add(box(ho.w * 0.42, 0.05, 2.5, MAT(0xb9b2a4), ho.x + ho.w * 0.4, 0.03, ho.z + 4.0));
    g.add(box(0.14, 1.0, 0.14, MAT(0x4a4a52), ho.x + ho.w * 0.4, 0.5, ho.z + 4.0));
    g.add(box(0.4, 0.3, 0.6, MAT(0x2f4a6a), ho.x + ho.w * 0.4, 1.1, ho.z + 4.0));
  }

  // école : grande façade de brique avec colonnes, horloge et marches, à la
  // place des trois maisons du milieu quand l'histoire se passe à l'école.
  if (theme.school) {
    const sx = 0;
    const sz = -14.0;
    g.add(box(15, 7.4, 5.0, MAT(0x9a4a3a), sx, 3.7, sz));
    g.add(box(15.6, 0.6, 5.4, MAT(0x6a3428), sx, 7.7, sz));
    g.add(box(15.2, 0.18, 5.1, MAT(0xe8ded0), sx, 7.35, sz));
    g.add(box(4.4, 1.1, 0.3, MAT(0xf2ead6), sx, 6.4, sz + 2.55));
    const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 18), MAT(0xf6f2e8));
    clock.rotation.x = Math.PI / 2;
    clock.position.set(sx, 8.1, sz + 2.6);
    g.add(clock);
    g.add(box(0.06, 0.34, 0.04, MAT(0x1a1622), sx, 8.02, sz + 2.66));
    g.add(box(0.34, 0.06, 0.04, MAT(0x1a1622), sx + 0.15, 8.1, sz + 2.66));
    // colonnes, portes bleues, marches et bandeau jaune
    for (let i = 0; i < 5; i++) g.add(box(0.5, 5.6, 0.5, MAT(0xf2ead6), sx - 6 + i * 3, 2.8, sz + 2.45));
    g.add(box(3.4, 2.8, 0.2, MAT(0x2f5fae), sx, 1.4, sz + 2.5));
    g.add(box(4.6, 0.2, 1.3, MAT(0xd8d0c4), sx, 0.1, sz + 3.05));
    g.add(box(5.2, 0.55, 0.14, MAT(0xf2c531), sx, 3.5, sz + 2.52));
  }

  

  // devanture : la boutique vue depuis la rue — vitrine, auvent rayé, enseigne
  // et la ville dèrrière. Une scène de boutique ne s'enferme plus forcément.
  if (theme.shopfront) {
    const sx = 3.6;
    const sz = -13.6;
    const w = 10.4;
    g.add(box(w, 5.6, 5.2, MAT(0xe6dcc8), sx, 2.8, sz));
    g.add(box(w + 0.6, 0.46, 5.5, MAT(0x8a3a30), sx, 5.72, sz));
    // soubassement + vitrine
    g.add(box(w + 0.2, 0.9, 0.2, MAT(0x8a3a30), sx, 0.45, sz + 2.62));
    g.add(box(6.6, 2.7, 0.18, MAT(0xf4efe2), sx - 1.1, 2.35, sz + 2.66));
    g.add(box(6.1, 2.3, 0.1, MAT(0x9fd0e8), sx - 1.1, 2.35, sz + 2.74));
    // produits en vitrine
    for (let i = 0; i < 4; i++)
      g.add(box(0.7, 0.7, 0.24, MAT([0xd9603a, 0xc9a44a, 0x4a7ab8, 0x6aa88a][i]), sx - 3.2 + i * 1.45, 1.5, sz + 2.86));
    // porte vitrée, poignée, marche
    g.add(box(1.9, 3.1, 0.16, MAT(0x2f4a6a), sx + 3.3, 1.55, sz + 2.68));
    g.add(box(1.35, 1.9, 0.08, MAT(0x9fd0e8), sx + 3.3, 2.0, sz + 2.78));
    g.add(box(0.1, 0.5, 0.1, MAT(0xd9c07a), sx + 2.85, 1.5, sz + 2.82));
    g.add(box(2.4, 0.16, 1.1, MAT(0xb0a796), sx + 3.3, 0.08, sz + 3.0));
    // auvent rayé au-dessus de la vitrine
    for (let i = 0; i < 11; i++) {
      const stripe = box(0.98, 0.14, 2.8, MAT(i % 2 ? 0xf4efe2 : 0xd63a32), sx - 4.9 + i * 0.98, 3.95, sz + 3.95);
      stripe.rotation.x = 0.26;
      g.add(stripe);
    }
    // enseigne : panneau sombre, bordure dorée, lettres en relief
    g.add(box(8.8, 1.5, 0.26, MAT(0x1f2733), sx - 0.6, 5.05, sz + 2.75));
    g.add(box(9.0, 0.12, 0.3, MAT(0xd9c07a), sx - 0.6, 5.75, sz + 2.78));
    g.add(box(9.0, 0.12, 0.3, MAT(0xd9c07a), sx - 0.6, 4.35, sz + 2.78));
    for (let i = 0; i < 7; i++) g.add(box(0.62, 0.72, 0.12, MAT(0xf4efe2), sx - 3.5 + i * 0.95, 5.05, sz + 2.92));
    // deux pots de fleurs devant la vitrine
    for (const px of [sx - 4.6, sx + 4.2]) {
      g.add(box(0.7, 0.7, 0.7, MAT(0xc4633a), px, 0.35, sz + 3.2));
      for (let k = 0; k < 4; k++)
        g.add(box(0.12, 0.9, 0.12, MAT(0x2f9e3f), px + (k - 1.5) * 0.13, 1.0 + (k % 2) * 0.18, sz + 3.2));
    }
  }

  // fanions de fête entre les lampadaires
  if (theme.party) {
    const flags = [0xe23b2f, 0xf2c531, 0x2fae5a, 0x2f7fd0, 0xd94a9a];
    g.add(box(30, 0.04, 0.04, MAT(0x4a4a52), 0, 5.55, -2.2));
    for (let i = 0; i < 22; i++)
      g.add(box(0.55, 0.55, 0.06, MAT(flags[i % flags.length]), -14 + i * 1.35, 5.3 + Math.sin(i * 0.6) * 0.12, -2.2));
  }

  // neige : bonhomme et congères devant les maisons
  if (theme.snow) {
    for (const [x, z] of [[-10.6, -10.4], [9.4, -10.6]]) {
      g.add(box(0.9, 0.8, 0.9, MAT(0xf7fbff), x, 0.4, z));
      g.add(box(0.56, 0.62, 0.56, MAT(0xf7fbff), x, 1.1, z));
      g.add(box(0.5, 0.5, 0.5, MAT(0xf7fbff), x, 1.65, z));
      g.add(box(0.09, 0.09, 0.09, MAT(0x1a1a1a), x - 0.11, 1.74, z + 0.26));
      g.add(box(0.09, 0.09, 0.09, MAT(0x1a1a1a), x + 0.11, 1.74, z + 0.26));
      g.add(box(0.16, 0.16, 0.3, MAT(0xe8853a), x, 1.66, z + 0.32));
      g.add(box(0.95, 0.12, 0.95, MAT(0x2f4a8a), x, 1.4, z));
      g.add(box(0.95, 0.1, 0.95, MAT(0xf7fbff), x, 0.14, z));
    }
  }

  // quartier riche : fontaine sur la pelouse
  if (theme.rich) {
    g.add(box(4.4, 0.5, 4.4, MAT(0xe8e2d4), 8.6, 0.25, -9.8));
    g.add(box(3.8, 0.2, 3.8, MAT(0x8fd0e8), 8.6, 0.52, -9.8));
    g.add(box(0.7, 1.8, 0.7, MAT(0xe8e2d4), 8.6, 1.3, -9.8));
    g.add(box(1.7, 0.3, 1.7, MAT(0xe8e2d4), 8.6, 2.2, -9.8));
  }

  // arbres : tronc + boules de feuillage
  const trees = [[-13, -11], [-4.6, -10.4], [3.2, -10.8], [11.5, -11.2], [-6.4, -1.6], [8.4, -1.4]]
    // pas d'arbre devant la vitrine : l'enseigne et l'auvent doivent rester lisibles
    .filter(([x]) => !(theme.shopfront && x > 0 && x < 7));
  for (const [x, z] of trees) {
    const h = 2.4 + rnd(x + z) * 1.2;
    g.add(box(0.55, h, 0.55, trunk, x, h / 2, z));
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1.05 - k * 0.16, 12, 10), k % 2 ? leafLight : leaf);
      b.position.set(x + (rnd(x + k) - 0.5) * 1.1, h + 0.35 + k * 0.62, z + (rnd(z + k) - 0.5) * 1.1);
      b.castShadow = true;
      g.add(b);
    }
  }

  // la ville au fond : immeubles, fenêtres, collines et nuages — un vrai quartier
  const CITY = [0x6f7fb0, 0x8f7fae, 0x5f8fa8, 0xa8735f, 0x7f9a6f, 0x9a7f9f, 0x5f7fa0];
  for (let i = 0; i < 9; i++) {
    const w = 4.2 + rnd(i + 41) * 4.4;
    const h = 8 + rnd(i + 53) * 13;
    const x = -31 + i * 7.6 + rnd(i + 7) * 1.6;
    const z = -30 - rnd(i + 3) * 9;
    g.add(box(w, h, 5, MAT(CITY[i % CITY.length]), x, h / 2, z));
    g.add(box(w * 0.7, 0.9, 5.2, MAT(shade(CITY[i % CITY.length], -0.2)), x, h + 0.45, z));
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 2; c++)
        g.add(box(0.9, 1.1, 0.12, MAT(0x2f4a5a), x - w * 0.22 + c * w * 0.44, 3 + r * (h * 0.2), z + 2.55));
  }
  for (const [x, z, r] of [[-26, -58, 22], [8, -62, 26], [-4, -52, 16]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), MAT(0x2f8f3c));
    hill.position.set(x, -r * 0.7, z);
    hill.scale.y = 0.55;
    g.add(hill);
  }
  for (let i = 0; i < 5; i++) {
    const cx = -20 + i * 11 + rnd(i + 61) * 4;
    const cy = 17 + rnd(i + 71) * 5;
    for (let k = 0; k < 3; k++) {
      const cloud = new THREE.Mesh(new THREE.SphereGeometry(1.6 + k * 0.5, 10, 8), MAT(0xffffff));
      cloud.position.set(cx + (k - 1) * 1.9, cy + (k % 2) * 0.5, -44 - rnd(i + k) * 6);
      cloud.scale.y = 0.6;
      g.add(cloud);
    }
  }

  // lampadaires (reculés contre la bordure : les piétons passent devant)
  for (const x of [-6.8, 4.2, 13.0]) {
    g.add(box(0.18, 5.2, 0.18, poleM, x, 2.6, -2.62));
    g.add(box(1.1, 0.14, 0.5, poleM, x + 0.45, 5.15, -2.62));
    const head = new THREE.Mesh(roundedBoxGeometry(0.6, 0.16, 0.34), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
    head.position.set(x + 0.9, 5.05, -2.62);
    g.add(head);
  }

  // feu tricolore au passage piéton
  g.add(box(0.16, 4.4, 0.16, poleM, -4.6, 2.2, -3.0));
  g.add(box(0.46, 1.15, 0.3, MAT(0x22262e), -4.6, 4.6, -3.0));
  for (let i = 0; i < 3; i++)
    g.add(box(0.2, 0.2, 0.06, MAT([0xe23b2f, 0xf2c531, 0x2fae5a][i]), -4.6, 4.92 - i * 0.3, -2.83));

  // arrêt de bus : abri, toit, banc et panneau — un vrai coin de rue
  const shelterX = 16.2;
  for (const s of [-1, 1]) g.add(box(0.14, 2.6, 0.14, poleM, shelterX + s * 1.5, 1.3, -1.9));
  g.add(box(3.4, 0.16, 1.9, MAT(0x39507a), shelterX, 2.62, -1.9));
  g.add(box(3.2, 0.1, 1.7, MAT(0x9fd0e8), shelterX, 2.5, -1.9));
  g.add(box(3.2, 0.18, 0.5, MAT(0x7a5a3a), shelterX, 0.62, -1.5));
  g.add(box(0.14, 0.9, 0.14, poleM, shelterX - 2.2, 2.1, -1.6));
  g.add(box(0.7, 0.5, 0.1, MAT(0x2f7fd0), shelterX - 2.2, 3.0, -1.6));
  // banc sur la place
  g.add(box(2.0, 0.16, 0.6, MAT(0x7a5a3a), -7.5, 0.55, 1.1));
  for (const s of [-1, 1]) g.add(box(0.16, 0.55, 0.5, MAT(0x4a4a52), -7.5 + s * 0.8, 0.27, 1.1));

  // deux voitures garées le long du trottoir (la rue n'est pas qu'un flux)
  for (const [px, col] of [[-12.2, 0xcfd6e0], [10.4, 0x2f5f9a]]) {
    const { g: parked } = vehicleMesh("sedan", col);
    parked.position.set(px, 0, -3.7);
    parked.rotation.y = Math.PI / 2;
    g.add(parked);
  }

  // circulation variée dans les deux sens : berlines, taxi, van, pick-up, camion, bus
  const cars = [];
  const traffic = [
    ["sedan", 0xd9342f, -5.2, 1, 8.2],
    ["taxi", 0xf2c531, -5.2, 1, 6.4],
    ["van", 0xf4f2ec, -5.2, 1, 7.0],
    ["pickup", 0x2f6fd0, -5.2, 1, 7.6],
    ["truck", 0x2f7f4a, -8.9, -1, 5.2],
    ["bus", 0xf2c531, -8.9, -1, 4.6],
    ["sedan", 0x22a5a5, -8.9, -1, 7.4],
    ["van", 0x8f4fd0, -8.9, -1, 6.0],
  ];
  // une seule vitesse par voie : sinon une voiture rattrape l'autre et la traverse.
  // Les départs sont répartis à distance égale, donc l'écart ne bouge jamais.
  const lanes = new Map();
  for (let i = 0; i < traffic.length; i++) {
    const [kind, col, z, dir, sp] = traffic[i];
    const { g: car, wheels } = vehicleMesh(kind, col);
    car.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(car);
    const lane = lanes.get(z) || { z, dir, speed: 0, list: [] };
    lane.list.push({ car, wheels });
    lane.speed = Math.max(lane.speed, sp);
    lanes.set(z, lane);
  }
  for (const lane of lanes.values()) {
    const step = 68 / lane.list.length;
    lane.list.forEach((it, j) => {
      const x = -34 + j * step;
      it.car.position.set(x, 0, lane.z);
      cars.push({ car: it.car, speed: lane.dir * lane.speed, start: x, wheels: it.wheels });
    });
  }
  g.userData.cars = cars;

  // jardinières fleuries, borne à incendie et boîte aux lettres : la rue est décorée
  for (const [x, z] of [[-8.8, -3.2], [6.6, -3.2], [-14.0, -3.2], [12.4, -3.2]]) {
    g.add(box(1.5, 0.5, 0.9, MAT(0xa8623a), x, 0.26, z));
    for (let k = 0; k < 6; k++) {
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), MAT([0xe8452f, 0xf0b429, 0xe06aa8][k % 3]));
      bloom.position.set(x - 0.6 + k * 0.24, 0.62 + (k % 2) * 0.1, z);
      g.add(bloom);
    }
    for (let k = 0; k < 5; k++) {
      const blade = box(0.07, 0.42, 0.07, MAT(0x2f9e3f), x - 0.5 + k * 0.25, 0.5, z - 0.2);
      blade.rotation.z = (k - 2) * 0.16;
      g.add(blade);
    }
  }
  const hydrant = new THREE.Group();
  hydrant.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.72, 12), MAT(0xd93b2f)).translateY(0.36));
  hydrant.add(new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), MAT(0xd93b2f)).translateY(0.74));
  hydrant.position.set(2.9, 0, -2.3);
  g.add(hydrant);
  g.add(box(0.42, 0.7, 0.42, MAT(0x3f6fbf), -5.2, 0.95, -2.3));
  g.add(box(0.5, 0.08, 0.5, MAT(0x2f4f8f), -5.2, 1.34, -2.3));
  for (let i = 0; i < 6; i++) {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), MAT(i % 2 ? 0x2f8f34 : 0x3fae3f));
    bush.position.set(-11 + i * 4.4, 0.42, -10.3);
    bush.scale.y = 0.8;
    g.add(bush);
  }

  // clôture blanche devant les maisons
  for (let i = 0; i < 26; i++) g.add(box(0.12, 0.95, 0.12, white, -12 + i * 1.0, 0.48, -10.0));
  g.add(box(26, 0.1, 0.1, white, 0.5, 0.82, -10.0));

  return g;
}

/** Salle de classe : tableau, bureaux, horloge. */
function buildClassroom(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.62));
  const back = MAT(shade(pal.bg2, 0.5));
  const wood = MAT(0x8a5a34);

  g.add(box(80, 0.3, 80, MAT(0x6b4527), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, back, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));

  // tableau + craie
  g.add(box(6.2, 3.2, 0.16, MAT(0x2f4a38), 0, 4.4, -5.96));
  g.add(box(6.5, 0.16, 0.24, wood, 0, 2.75, -5.92));
  for (let i = 0; i < 4; i++) g.add(box(1.1, 0.06, 0.02, MAT(0xdfe7df), -2.2 + i * 1.5, 4.7 - (i % 2) * 0.6, -5.86));

  // bureaux
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 3; col++) {
      const x = -2.6 + col * 2.6;
      // les bureaux restent derrière le personnage : devant, ils lui cachaient le torse
      const z = -2.6 + row * 1.7;
      g.add(box(1.8, 0.12, 0.9, wood, x, 1.0, z));
      g.add(box(1.7, 0.9, 0.12, MAT(0x4a2c1a), x, 0.5, z - 0.3));
      g.add(box(0.9, 0.9, 0.1, MAT(0x4a2c1a), x, 1.5, z + 0.45));
    }

  // horloge + fenêtre
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), MAT(0xf2f0e8));
  clock.rotation.x = Math.PI / 2;
  clock.position.set(4.4, 6.6, -5.98);
  g.add(clock);
  g.add(box(0.05, 0.28, 0.02, MAT(0x1a1622), 4.4, 6.74, -5.9));
  g.add(box(0.05, 0.02, 0.22, MAT(0x1a1622), 4.5, 6.6, -5.88));

  // affiches colorées, plante et globe : une classe où l'on a vécu
  const POSTERS = [0xe05a4a, 0x3f8fd6, 0xf0b429, 0x3fb06a];
  for (let i = 0; i < 4; i++) {
    const z = -4.4 + i * 2.0;
    g.add(box(0.05, 1.25, 0.95, MAT(0xf6f2e8), -5.94, 4.6, z));
    g.add(box(0.04, 1.05, 0.76, MAT(POSTERS[i]), -5.9, 4.6, z));
  }
  g.add(box(0.7, 0.62, 0.7, MAT(0xc4633a), 5.0, 0.31, -4.6));
  for (let k = 0; k < 6; k++) {
    const leaf = box(0.11, 1.1, 0.11, MAT(0x2f9e3f), 5.0 + (k - 2.5) * 0.12, 1.0 + (k % 2) * 0.2, -4.6);
    leaf.rotation.z = (k - 2.5) * 0.2;
    g.add(leaf);
  }
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), MAT(0x2f8fd6));
  globe.position.set(4.6, 1.55, -5.4);
  g.add(globe, box(0.1, 0.5, 0.1, MAT(0x8a5a34), 4.6, 1.1, -5.4));

  const classLight = new THREE.PointLight(0xfff6e0, 90, 24, 2);
  classLight.position.set(0, 7.2, 0.8);
  g.add(classLight);
  return g;
}

/** Salle de bain : carrelage, miroir, lavabo, baignoire. */
function buildBathroom(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.64));
  const tile = MAT(0xe8f1f4);
  const porcelain = MAT(0xffffff);

  g.add(box(80, 0.3, 80, tile, 0, -0.15, 20));
  g.add(box(18, 9, 0.4, MAT(0xb9ccd4), 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  for (let i = 0; i < 10; i++) g.add(box(18, 0.02, 0.05, MAT(0xa9bcc4), 0, 0.03, -6 + i * 1.5));

  // meuble + lavabo
  g.add(box(3.0, 1.8, 1.2, MAT(0x6d5b4b), 0.4, 0.9, -5.4));
  g.add(box(2.6, 0.4, 1.0, porcelain, 0.4, 1.95, -5.35));
  g.add(box(0.1, 0.5, 0.1, MAT(0xbfc7cc), 0.4, 2.3, -5.9));
  // miroir
  g.add(box(2.8, 2.4, 0.08, MAT(0x9fc7d6), 0.4, 4.2, -5.98));
  g.add(box(3.0, 2.6, 0.06, MAT(0x6b7b84), 0.4, 4.2, -6.03));
  // baignoire
  g.add(box(3.4, 1.2, 1.9, porcelain, -4.0, 0.6, -3.4));
  g.add(box(2.9, 0.3, 1.5, MAT(0xcfe6ee), -4.0, 1.15, -3.4));
  // serviettes
  g.add(box(0.8, 0.12, 0.5, MAT(0xe0a0ac), 2.9, 3.4, -5.9));
  g.add(box(0.8, 0.12, 0.5, MAT(0x9fc7d6), 2.9, 3.1, -5.9));

  // étagère à produits, plante et tapis de bain : la pièce n'est plus vide
  g.add(box(2.0, 0.08, 0.4, MAT(0xf2f0e8), -2.2, 5.4, -5.92));
  for (let i = 0; i < 4; i++) {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 10), MAT([0xe06aa8, 0x5ac9e0, 0xf0b429, 0x7fd07f][i])).translateX(-2.9 + i * 0.42).translateY(5.58).translateZ(-5.92));
  }
  g.add(box(1.6, 0.05, 1.0, MAT(0x3f8fd6), -4.0, 0.03, -1.4));
  g.add(box(0.6, 0.66, 0.6, MAT(0xc4633a), 4.6, 0.33, -3.6));
  for (let k = 0; k < 5; k++) {
    const leaf = box(0.1, 0.95, 0.1, MAT(0x2f9e3f), 4.6 + (k - 2) * 0.12, 1.0 + (k % 2) * 0.18, -3.6);
    leaf.rotation.z = (k - 2) * 0.24;
    g.add(leaf);
  }
  return g;
}

/** Forêt de nuit : troncs, feuillage, chemin de terre, lune. */
function buildForest(pal) {
  const g = new THREE.Group();
  g.add(box(60, 0.3, 60, MAT(0x4aa83c), 0, -0.15, -4));
  g.add(box(6, 0.05, 18, MAT(0x9a8460), 0, 0.03, -1.0));

  const trunk = MAT(0x6b4423);
  const leaf = MAT(0x2f8f34);
  // forêt dense : sans ça, trois arbres perdus et un fond vide
  for (let i = 0; i < 34; i++) {
    const x = -17 + rnd(i) * 34;
    const z = -15 + rnd(i + 5) * 18;
    if (Math.abs(x) < 2.0 && z > -4) continue;
    const h = 6 + rnd(i + 2) * 5;
    g.add(box(0.7, h, 0.7, trunk, x, h / 2, z));
    for (let k = 0; k < 3; k++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(1.7 + rnd(i + k) * 1.1, 10, 10), leaf);
      blob.position.set(x + (rnd(i * 3 + k) - 0.5) * 2.2, h - 1 + k * 1.1, z + (rnd(i * 7 + k) - 0.5) * 2.2);
      blob.scale.y = 0.7;
      g.add(blob);
    }
  }

  // sous-bois : champignons, fleurs, rochers et buissons, sans surcharger
  for (let i = 0; i < 12; i++) {
    const x = -9 + rnd(i * 3.7) * 18;
    const z = -7 + rnd(i * 5.3) * 11;
    if (Math.abs(x) < 2.2) continue;
    if (i % 3 === 0) {
      g.add(box(0.1, 0.26, 0.1, MAT(0xf0e6d0), x, 0.13, z));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), MAT(0xd94a3a));
      cap.scale.y = 0.6;
      cap.position.set(x, 0.3, z);
      g.add(cap);
    } else if (i % 3 === 1) {
      for (let k = 0; k < 3; k++)
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), MAT([0xf0b429, 0xe8452f, 0xb86ad9][k])).translateX(x + (k - 1) * 0.18).translateY(0.22).translateZ(z));
    } else {
      const rock = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), MAT(0x8a8f96));
      rock.scale.y = 0.6;
      rock.position.set(x, 0.16, z);
      g.add(rock);
    }
  }
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), MAT(i % 4 < 2 ? 0x37a83a : 0x2f8f34));
    bush.position.set(side * (3.2 + rnd(i) * 1.4), 0.5, -8 + i * 1.5);
    bush.scale.y = 0.8;
    g.add(bush);
  }
  return g;
}

/** Ascenseur : vraie cabine métal étroite, portes à deux battants, afficheur. */
function buildElevator(pal) {
  const g = new THREE.Group();
  const steel = MAT(0xb9c4d2);
  const steelDark = MAT(0x7e8a99);
  const steelLight = MAT(0xdde4ec);
  const floorM = MAT(0x565e6b);
  // cabine étroite : 1,9 de large, 8,65 de long (ouverture du 4e mur au fond), 3,2 de haut
  const sol = box(4.9, 0.3, 8.65, floorM, 0, -0.19, 2.05);
  sol.name = "sol";
  g.add(sol);
  const plafCab = box(2.3, 0.25, 8.65, MAT(0xe4eaf1), 0, 3.32, 2.05);
  plafCab.name = "plafond_piece";
  g.add(plafCab);
  const lum = box(1.2, 0.08, 1.2, new THREE.MeshBasicMaterial({ color: 0xfff4c8 }), 0, 3.15, -0.3);
  lum.name = "plafonnier";
  g.add(lum);
  // murs latéraux métal, joints de panneaux, main courante
  for (const s of [-1, 1]) {
    const cote = box(0.25, 5.2, 8.65, steel, s * 1.07, 2.6, 2.05);
    cote.name = "mur_piece";
    g.add(cote);
    for (let i = 0; i < 6; i++) g.add(box(0.27, 3.25, 0.05, steelDark, s * 1.06, 1.65, -1.7 + i * 1.55));
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.4, 12), MAT(0xd7dde6));
    rail.rotation.x = Math.PI / 2;
    rail.position.set(s * 0.89, 1.0, 0.25);
    rail.name = "rampe";
    g.add(rail);
    for (const rz of [-1.7, 0.25, 2.2]) g.add(box(0.16, 0.06, 0.06, steelDark, s * 0.93, 1.0, rz));
    g.add(box(0.26, 0.3, 5.8, steelDark, s * 1.05, 0.15, 0.56));
  }
  // miroir sur la paroi gauche
  g.add(box(0.05, 1.1, 1.3, steelDark, -0.93, 2.05, -0.2));
  g.add(box(0.04, 1.0, 1.2, MAT(0xdfeaf5), -0.92, 2.05, -0.2));
  // mur du fond en trois morceaux autour de l'ouverture de la porte (1,6 x 2,55)
  const fondG = box(0.5, 5.2, 0.25, steel, -1.05, 2.6, -2.2);
  const fondD = box(0.5, 5.2, 0.25, steel, 1.05, 2.6, -2.2);
  const fondH = box(1.9, 1.0, 0.25, steel, 0, 3.05, -2.2);
  fondG.name = "mur_piece"; fondD.name = "mur_piece"; fondH.name = "mur_piece";
  g.add(fondG, fondD, fondH);
  // Quatrième mur absent : la caméra est dans l'ouverture, comme au théâtre.
  // Série 20 : derrière les portes, un vrai palier fermé (couloir clair) où
  // Léo ou Zoé attend et entre. Avant, un simple panneau plat de 2,6 m était
  // collé à la porte : la « porte qui s'ouvre sur le palier » ne montrait
  // jamais personne entrer.
  const palier = new THREE.Group();
  palier.name = "palierFond";
  const palWall = MAT(shade(pal.bg2, 0.62));
  const palBack = MAT(shade(pal.bg2, 0.52));
  const palFloor = MAT(0x5a3a24);
  const palCeil = MAT(0xf1e9d8);
  palier.add(box(5.6, 0.3, 6.9, palFloor, 0, -0.21, -5.63));
  palier.add(box(5.6, 0.25, 6.9, palCeil, 0, 5.45, -5.63));
  palier.add(box(5.6, 5.6, 0.25, palBack, 0, 2.75, -8.95));
  palier.add(box(0.25, 5.6, 6.9, palWall, -2.8, 2.75, -5.63));
  palier.add(box(0.25, 5.6, 6.9, palWall, 2.8, 2.75, -5.63));
  // décor du palier : porte brune au fond, cadre bleu, tapis, plafonnier
  palier.add(box(1.7, 4.0, 0.14, MAT(0x3d2b22), 0.55, 2.0, -8.78));
  palier.add(box(1.5, 3.8, 0.1, MAT(0x4a3527), 0.55, 1.9, -8.72));
  palier.add(box(0.14, 0.14, 0.14, MAT(0xd9c07a), 1.2, 1.9, -8.64));
  palier.add(box(1.4, 0.05, 1.9, MAT(0x5a2a34), 0, -0.045, -4.4));
  palier.add(box(0.06, 1.0, 1.3, MAT(0x2a2130), -1.9, 3.0, -6.2));
  palier.add(box(0.05, 0.8, 1.1, MAT(0x3f8fd6), -1.94, 3.0, -6.2));
  const palLight = new THREE.PointLight(0xfff0c0, 55, 18, 2);
  palLight.position.set(0, 3.9, -4.8);
  palier.add(palLight);
  palier.add(box(1.4, 0.06, 1.4, new THREE.MeshBasicMaterial({ color: 0xfff4c8 }), 0, 5.28, -4.8));
  g.add(palier);
  // porte à deux battants (groupes nommés pour l'ouverture par scène)
  for (const s of [-1, 1]) {
    const side = new THREE.Group();
    side.name = s < 0 ? "porteGauche" : "porteDroite";
    const panel = box(0.78, 2.55, 0.1, steelLight, 0, 1.275, 0);
    panel.name = "battant";
    side.add(panel);
    side.add(box(0.05, 2.55, 0.12, steelDark, s * 0.37, 1.275, 0.01));
    side.add(box(0.78, 0.14, 0.12, steelDark, 0, 0.16, 0.01));
    side.position.set(s * 0.4, 0, -2.1);
    side.userData.xFerme = s * 0.4;
    side.userData.xOuvert = s * 1.25;
    g.add(side);
  }
  // encadrement de la porte
  g.add(box(0.1, 2.85, 0.24, steelDark, -0.86, 1.425, -2.08));
  g.add(box(0.1, 2.85, 0.24, steelDark, 0.86, 1.425, -2.08));
  g.add(box(1.82, 0.16, 0.24, steelDark, 0, 2.72, -2.08));
  // afficheur d'étage lumineux au-dessus de la porte
  const cAff = document.createElement("canvas");
  cAff.width = 256; cAff.height = 96;
  const tAff = new THREE.CanvasTexture(cAff);
  tAff.colorSpace = THREE.SRGBColorSpace;
  const aff = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.36), new THREE.MeshBasicMaterial({ map: tAff }));
  aff.position.set(0, 3.0, -2.06);
  aff.name = "afficheur";
  g.add(aff);
  g.userData.afficheur = { canvas: cAff, texture: tAff, etage: -1 };
  // panneau de boutons sur la paroi droite, près de la porte
  const board = new THREE.Group();
  board.name = "panneauBoutons";
  board.add(box(0.08, 1.0, 0.34, MAT(0x2f3540), 0.9, 1.35, -1.5));
  for (let i = 0; i < 8; i++) {
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), new THREE.MeshBasicMaterial({ color: i === 2 ? 0xd93a2f : 0xe8edf5 }));
    b.rotation.y = -Math.PI / 2;
    b.position.set(0.855, 1.75 - i * 0.115, -1.5);
    board.add(b);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 8, 20), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  ring.rotation.y = -Math.PI / 2;
  ring.position.set(0.85, 0.97, -1.5);
  board.add(ring);
  g.add(board);
  const l = new THREE.PointLight(0xfff8ec, 45, 18, 2);
  l.position.set(0, 2.8, 1.6);
  g.add(l);
  // Série 20 : lumière d'appoint remontée au plafond et baissée (à 1,5 m de
  // haut, elle blanchissait le visage du personnage qui entrait dans la cabine).
  const l2 = new THREE.PointLight(0xffffff, 9, 14, 2);
  l2.position.set(0, 2.9, -0.8);
  g.add(l2);
  // lumière proche de l'ouverture : les parois vers la caméra restaient dans
  // l'ombre violette de la nuit et faisaient une bande sombre au bord du cadre.
  const l3 = new THREE.PointLight(0xfff8ec, 34, 16, 2);
  l3.position.set(0, 1.9, 4.4);
  g.add(l3);
  return g;
}

/** Ferme une pièce : murs latéraux prolongés, mur avant et plafond. La caméra
 *  et les personnages restent dedans, on ne voit jamais l'extérieur du décor. */
function fermerPiece(group, id) {
  const b = bornesPiece(id);
  if (!b.ferme || group.userData.ferme) return;
  group.userData.ferme = true;
  if (b.enclos === "elevator") return;
  if (b.enclos === "hallway") {
    const wallM = MAT(0xd8d2c4);
    for (const s of [-1, 1]) { const m = box(0.4, 9, 1.0, wallM, s * 3.2, 4.5, 9.6); m.name = "mur_piece"; group.add(m); }
    { const m = box(6.8, 9, 0.4, wallM, 0, 4.5, 9.9); m.name = "mur_piece"; group.add(m); }
    { const m = box(6.8, 0.3, 1.0, MAT(0xf1e9d8), 0, 8.6, 9.6); m.name = "plafond_piece"; group.add(m); }
    return;
  }
  const wallM = MAT(0xe6e2d8);
  for (const s of [-1, 1]) { const m = box(0.4, 9, 9.8, wallM, s * 6.2, 4.5, 7.35); m.name = "mur_piece"; group.add(m); }
  { const m = box(12.8, 9, 0.4, wallM, 0, 4.5, 12.1); m.name = "mur_piece"; group.add(m); }
  { const m = box(12.8, 0.3, 18.6, MAT(0xf3efe4), 0, 9.1, 3.1); m.name = "plafond_piece"; group.add(m); }
}

/** Boulangerie : comptoir vitré, pains, four et ardoise. */
function buildBakery(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.62));
  const wood = MAT(0x8a5a2e);
  const bread = MAT(0xc98a3c);
  g.add(box(80, 0.3, 80, MAT(0xd8c6a8), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // comptoir + vitrine pleine de pains
  g.add(box(6.4, 1.2, 1.4, wood, 0, 0.6, -4.4));
  g.add(box(6.4, 1.1, 1.2, MAT(0xcfe7f2), 0, 1.75, -4.4));
  g.add(box(6.4, 0.16, 1.5, MAT(0xf3e6cf), 0, 1.18, -4.4));
  for (let i = 0; i < 7; i++) {
    const b = box(0.5 + (i % 2) * 0.2, 0.22, 0.3, bread, -2.4 + i * 0.8, 1.32, -4.4);
    b.rotation.z = (i % 2 ? 1 : -1) * 0.2;
    g.add(b);
  }
  // étagères de baguettes
  for (let r = 0; r < 3; r++) {
    g.add(box(5.2, 0.1, 0.6, wood, 3.0, 3.2 + r * 0.9, -5.9));
    for (let i = 0; i < 6; i++) {
      const bag = box(0.16, 0.5, 0.16, bread, 1.2 + i * 0.6, 3.5 + r * 0.9, -5.9);
      bag.rotation.z = 0.3;
      g.add(bag);
    }
  }
  // four + ardoise du jour
  g.add(box(2.2, 3.0, 1.8, MAT(0x4a4f5a), -4.6, 1.5, -4.8));
  g.add(box(1.2, 0.9, 0.1, MAT(0xffb347), -4.6, 1.7, -3.88));
  g.add(box(2.4, 1.6, 0.08, MAT(0x22303a), 3.6, 5.4, -6.0));
  g.add(box(2.1, 1.3, 0.05, MAT(0x2f3f4a), 3.6, 5.4, -5.94));
  const l = new THREE.PointLight(0xffe6b8, 72, 18, 2);
  l.position.set(0, 7.2, 0.4);
  g.add(l);
  return g;
}

/** Magasin : rayons colorés, chariot et caisse. */
function buildShop(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.6));
  const metal = MAT(0xc9ced6);
  const col = [0xe04a3a, 0x3f8fd6, 0xf0b429, 0x3fb06a, 0x8a5bd6, 0xe85a9a, 0xf07a2a, 0x2fc9c0];
  // sol et murs un peu plus soutenus : le magasin ne vire plus au blanc
  g.add(box(80, 0.3, 80, MAT(0xc2c9d3), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // trois rayonnages derrière le personnage
  for (let s = 0; s < 3; s++) {
    const x = -5.2 + s * 5.2;
    g.add(box(4.4, 4.4, 0.5, MAT(0x9aa3b0), x, 2.2, -5.6));
    for (let r = 0; r < 4; r++) {
      g.add(box(4.3, 0.08, 0.6, MAT(0x9aa0a8), x, 0.7 + r * 0.95, -5.6));
      for (let i = 0; i < 7; i++) g.add(box(0.34, 0.42, 0.3, MAT(col[(i + r + s) % col.length]), x - 1.8 + i * 0.58, 0.95 + r * 0.95, -5.62));
    }
  }
  // étals garnis à l'avant : le magasin se lit même en gros plan
  for (const sx of [-3.7, 3.7]) {
    g.add(box(2.6, 0.9, 1.0, MAT(0x8a5a34), sx, 0.45, 0.7));
    g.add(box(2.7, 0.1, 1.1, MAT(0xb07a48), sx, 0.95, 0.7));
    for (let i = 0; i < 5; i++) g.add(box(0.3, 0.3, 0.3, MAT(col[(i + 2) % col.length]), sx - 1.0 + i * 0.5, 1.15, 0.7));
  }
  // caisse + chariot + panier
  g.add(box(3.2, 1.1, 1.2, MAT(0xd94a3a), 4.2, 0.55, -1.6));
  g.add(box(1.4, 0.5, 0.9, MAT(0x2b2f38), 4.2, 1.35, -1.7));
  g.add(box(0.9, 0.5, 1.4, metal, -3.6, 0.55, 1.6));
  for (const [x, z] of [[-3.95, 1.05], [-3.25, 1.05], [-3.95, 2.15], [-3.25, 2.15]]) g.add(box(0.1, 0.1, 0.1, MAT(0x1b1b22), x, 0.12, z));
  const l = new THREE.PointLight(0xffffff, 62, 20, 2);
  l.position.set(0, 7.6, 0.6);
  g.add(l);
  return g;
}

/** Restaurant : tables, chaises, comptoir et suspensions. */
function buildRestaurant(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.58));
  const wood = MAT(0x7d4a28);
  const dark = MAT(0x3a2a22);
  g.add(box(80, 0.3, 80, MAT(0x6b4527), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // deux tables dressées, de chaque côté pour ne pas cacher le personnage
  for (const [x, z] of [[-3.6, -1.4], [3.6, -2.2]]) {
    g.add(box(2.4, 0.12, 1.5, wood, x, 1.15, z));
    g.add(box(0.16, 1.15, 0.16, dark, x, 0.58, z));
    g.add(box(2.6, 0.03, 1.7, MAT(0xf2ead8), x, 1.23, z));
    for (const s of [-1, 1]) g.add(box(0.5, 1.0, 0.5, dark, x + s * 1.7, 0.5, z));
    g.add(box(0.3, 0.34, 0.3, MAT(0xe04a3a), x, 1.42, z));
  }
  // comptoir et banquettes
  g.add(box(7.0, 1.4, 1.3, wood, 0, 0.7, -5.2));
  g.add(box(7.0, 0.14, 1.5, MAT(0xc9a44a), 0, 1.44, -5.2));
  g.add(box(7.0, 2.2, 0.5, MAT(0x8a2f38), 0, 1.4, -5.9));
  // tasses et machine à café sur le comptoir du fond : on lit « café »
  for (const [cx, cc] of [[-1.8, 0xf6f1e2], [-1.1, 0xf6f1e2], [1.2, 0xe8dcc0]]) g.add(box(0.26, 0.22, 0.26, MAT(cc), cx, 1.62, -5.2));
  g.add(box(1.2, 1.0, 0.8, MAT(0x2f3f4a), 2.3, 2.0, -5.2));
  g.add(box(0.9, 0.12, 0.6, MAT(0xc9ced6), 2.3, 2.56, -5.2));
  // comptoir de service à l'avant : visible même en gros plan
  g.add(box(3.4, 1.1, 0.9, wood, -3.9, 0.55, 0.1));
  g.add(box(3.6, 0.14, 1.1, MAT(0xc9a44a), -3.9, 1.17, 0.1));
  for (const cx of [-4.5, -3.9, -3.3]) g.add(box(0.24, 0.2, 0.24, MAT(0xf6f1e2), cx, 1.34, 0.1));
  g.add(box(0.8, 0.9, 0.6, MAT(0x2f3f4a), -5.3, 1.7, 0.1));
  // suspensions
  for (let i = 0; i < 3; i++) {
    const x = -2.4 + i * 2.4;
    g.add(box(0.05, 1.4, 0.05, dark, x, 7.3, -1.6));
    const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.42, 14, 1, true), MAT(0x2f3f4a, { side: THREE.DoubleSide }));
    lampShade.position.set(x, 6.5, -1.6);
    g.add(lampShade);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffdc9a })).translateX(x).translateY(6.36).translateZ(-1.6));
  }
  const l = new THREE.PointLight(0xffd9a0, 60, 18, 2);
  l.position.set(0, 6.2, 0.2);
  g.add(l);
  return g;
}

/** Hôpital : lit, perfusion, croix et rideau. */
function buildHospital(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.72));
  const white = MAT(0xf4f7fa);
  const metal = MAT(0xaeb6c0);
  g.add(box(80, 0.3, 80, MAT(0xdfe6ec), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  for (let i = 0; i < 7; i++) g.add(box(18, 0.02, 0.04, MAT(0xcfd8e0), 0, 0.03, -5 + i * 1.7));
  // lit médicalisé
  g.add(box(4.4, 0.4, 2.0, metal, 3.6, 0.9, -2.6));
  g.add(box(4.2, 0.36, 1.9, white, 3.6, 1.2, -2.6));
  g.add(box(4.2, 0.22, 1.9, MAT(0x9fc7d6), 3.6, 1.46, -2.8));
  g.add(box(3.0, 0.7, 0.2, white, 3.6, 1.9, -3.45));
  for (const [x, z] of [[1.5, -1.7], [5.7, -1.7], [1.5, -3.5], [5.7, -3.5]]) g.add(box(0.14, 0.9, 0.14, metal, x, 0.45, z));
  // perfusion + croix + rideau
  g.add(box(0.1, 3.4, 0.1, metal, 1.1, 1.7, -0.6));
  g.add(box(1.0, 0.1, 0.1, metal, 1.5, 3.3, -0.6));
  g.add(box(0.34, 0.7, 0.28, MAT(0xe8f4fb), 1.85, 2.9, -0.6));
  g.add(box(2.6, 2.2, 0.1, MAT(0x2e8fd0), -5.2, 4.6, -6.0));
  g.add(box(0.9, 0.3, 0.06, MAT(0xffffff), -5.2, 4.6, -5.93));
  g.add(box(0.3, 0.9, 0.06, MAT(0xffffff), -5.2, 4.6, -5.93));
  for (let i = 0; i < 8; i++) g.add(box(0.08, 4.6, 1.4, MAT(i % 2 ? 0xbfe3f2 : 0xe8f6fb), -4.6, 2.3, -4.6 + i * 1.35));
  const l = new THREE.PointLight(0xf4faff, 70, 20, 2);
  l.position.set(0, 7.4, 0.8);
  g.add(l);
  return g;
}

/** Bureau : deux postes, écrans, tableau blanc et plante. */
function buildOffice(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.66));
  const wood = MAT(0x9a7a56);
  const dark = MAT(0x2a2e36);
  g.add(box(80, 0.3, 80, MAT(0x3f4650), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // tableau blanc
  g.add(box(5.0, 2.6, 0.08, MAT(0xf4f7fa), 0, 5.2, -5.98));
  g.add(box(5.3, 2.9, 0.05, MAT(0x8a929c), 0, 5.2, -6.04));
  for (let i = 0; i < 4; i++) g.add(box(1.2 + (i % 2) * 0.7, 0.05, 0.02, MAT([0x3f8fd6, 0xe04a3a, 0x3fb06a, 0x2b2f38][i]), -1.4 + i * 0.9, 5.9 - i * 0.5, -5.92));
  // deux bureaux
  for (const [x, z, r] of [[-3.6, -1.4, 0.18], [3.6, -2.0, -0.22]]) {
    g.add(box(3.0, 0.14, 1.5, wood, x, 1.15, z));
    for (const [dx, dz] of [[-1.3, -0.6], [1.3, -0.6], [-1.3, 0.6], [1.3, 0.6]]) g.add(box(0.12, 1.1, 0.12, dark, x + dx, 0.55, z + dz));
    const screen = box(1.5, 0.9, 0.08, dark, x, 1.75, z - 0.4);
    screen.rotation.y = r;
    g.add(screen);
    g.add(box(1.36, 0.76, 0.02, MAT(0x5aa9e6), x, 1.75, z - 0.35));
    g.add(box(0.5, 0.5, 0.5, dark, x, 0.5, z + 0.8));
  }
  // plante + corbeille
  g.add(box(0.8, 0.7, 0.8, MAT(0xc4633a), 5.4, 0.35, 0.4));
  for (let k = 0; k < 5; k++) {
    const leaf = box(0.12, 1.1, 0.12, MAT(0x2f9e3f), 5.4 + (k - 2) * 0.13, 1.1 + (k % 2) * 0.2, 0.4);
    leaf.rotation.z = (k - 2) * 0.24;
    g.add(leaf);
  }
  const l = new THREE.PointLight(0xffffff, 60, 20, 2);
  l.position.set(0, 7.6, 1.0);
  g.add(l);
  return g;
}

/** Parc : pelouse, allée, arbres, banc et lampadaire. */
function buildPark(pal) {
  const g = new THREE.Group();
  g.add(box(60, 0.3, 60, MAT(0x5fb84a), 0, -0.15, -6));
  g.add(box(7.0, 0.05, 26, MAT(0xc9b78a), 0, 0.03, -4));
  for (let i = 0; i < 12; i++) {
    const x = i % 2 ? 7 + rnd(i) * 9 : -7 - rnd(i) * 9;
    const z = -10 + rnd(i + 4) * 12;
    const h = 4.4 + rnd(i + 2) * 3.4;
    g.add(box(0.6, h, 0.6, MAT(0x6b4423), x, h / 2, z));
    for (let k = 0; k < 3; k++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(1.5 + rnd(i + k) * 0.9, 10, 9), MAT(k % 2 ? 0x37a83a : 0x2f8f34));
      blob.position.set(x + (rnd(i * 3 + k) - 0.5) * 1.8, h - 0.6 + k * 0.9, z + (rnd(i * 7 + k) - 0.5) * 1.8);
      blob.scale.y = 0.8;
      g.add(blob);
    }
  }
  // bassin de fontaine : anneau de pierre, eau plate et jet
  const basinRim = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.72, 0.5, 22), MAT(0xc9c2b0));
  basinRim.position.set(3.5, 0.25, -1.0);
  g.add(basinRim);
  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.08, 22), MAT(0x5ec8e8));
  basinWater.position.set(3.5, 0.52, -1.0);
  g.add(basinWater);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.5, 12), MAT(0xd8d2c0)).translateX(3.5).translateY(1.25).translateZ(-1.0));
  // banc + lampadaire + buissons
  g.add(box(2.8, 0.16, 0.9, MAT(0x8a5a2e), -3.6, 0.85, 0.6));
  g.add(box(2.8, 0.7, 0.14, MAT(0x8a5a2e), -3.6, 1.2, 1.0));
  for (const x of [-4.7, -2.5]) g.add(box(0.14, 0.85, 0.8, MAT(0x4a4f5a), x, 0.42, 0.6));
  g.add(box(0.16, 4.6, 0.16, MAT(0x2b2f38), 4.2, 2.3, -1.2));
  g.add(box(0.9, 0.12, 0.9, MAT(0x2b2f38), 4.2, 4.6, -1.2));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfff2b0 })).translateX(4.2).translateY(4.4).translateZ(-1.2));
  for (let i = 0; i < 6; i++) {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), MAT(0x2f8f34));
    bush.position.set(-5 + i * 2.1, 0.4, -3.4 - (i % 2) * 0.8);
    bush.scale.y = 0.75;
    g.add(bush);
  }
  const l = new THREE.PointLight(0xfff6dc, 66, 22, 2);
  l.position.set(0, 8.0, 2.0);
  g.add(l);
  return g;
}

/** Bus : intérieur, banquettes, vitres et barres. */
function buildBus(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xa9b3bd);
  const seat = MAT(0x2f4f8f);
  const dark = MAT(0x2b2f38);
  g.add(box(18, 0.3, 22, MAT(0x3a3f48), 0, -0.15, -2));
  // Plafond haut : à 8,4 il tombait juste dans le haut du cadre et faisait une
  // bande grise au-dessus de la scène. Le toit passe à 12, hors champ.
  const ROOF = 12;
  g.add(box(9, ROOF, 0.4, wall, 0, ROOF / 2, -6.4));
  g.add(box(0.4, ROOF, 12, wall, -4.0, ROOF / 2, -1.4));
  g.add(box(0.4, ROOF, 12, wall, 4.0, ROOF / 2, -1.4));
  g.add(box(9, 0.3, 12, MAT(0xdfe3e8), 0, ROOF - 0.15, -1.4));
  // vitres latérales
  for (let i = 0; i < 5; i++) {
    const z = -5.2 + i * 2.2;
    for (const s of [-1, 1]) g.add(box(0.06, 2.6, 1.8, MAT(0x9fd6ef), s * 3.78, 4.4, z));
  }
  // banquettes, collées à la paroi : à ±2,4 le héros marchait DANS le banc et
  // le dossier lui coupait le torse (31 images au balayage).
  for (let i = 0; i < 4; i++) {
    const z = -4.6 + i * 2.1;
    for (const s of [-1, 1]) {
      g.add(box(1.2, 0.35, 1.5, seat, s * 3.3, 0.9, z));
      g.add(box(1.2, 1.2, 0.25, seat, s * 3.3, 1.7, z - 0.62));
    }
  }
  // barres + boîte de tickets + plafonniers
  for (let i = 0; i < 4; i++) g.add(box(0.09, 3.2, 0.09, MAT(0xd8dde8), -1.3, 2.6, -4.6 + i * 2.1));
  g.add(box(0.6, 0.5, 0.4, dark, 3.2, 2.6, -5.6));
  for (let i = 0; i < 3; i++) g.add(box(4.6, 0.1, 0.5, MAT(0xfff4c8), 0, ROOF - 0.32, -4.4 + i * 2.6));
  const l = new THREE.PointLight(0xfff8e0, 58, 20, 2);
  l.position.set(0, ROOF - 1.2, 0.4);
  g.add(l);
  return g;
}

/** Bibliothèque : rayonnages pleins, table de lecture et lampe. */
function buildLibrary(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.6));
  const wood = MAT(0x6b4526);
  const books = [0xb8564a, 0x4a7ab8, 0xc9a44a, 0x6aa88a, 0x8a5bd6, 0xe07a3a];
  g.add(box(80, 0.3, 80, MAT(0x8a5a34), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  for (let s = 0; s < 3; s++) {
    const x = -4.6 + s * 4.4;
    g.add(box(3.8, 5.4, 0.8, wood, x, 2.7, -5.6));
    for (let r = 0; r < 5; r++) {
      for (let i = 0; i < 11; i++) {
        const h = 0.5 + rnd(s * 7 + r * 3 + i) * 0.3;
        g.add(box(0.24, h, 0.4, MAT(books[(i + r + s) % books.length]), x - 1.6 + i * 0.3, 0.9 + r * 1.0 + h / 2 - 0.2, -5.55));
      }
    }
  }
  // table de lecture + lampe
  g.add(box(3.4, 0.14, 1.8, wood, 0, 1.05, 0.2));
  for (const [x, z] of [[-1.5, -0.6], [1.5, -0.6], [-1.5, 1.0], [1.5, 1.0]]) g.add(box(0.14, 1.0, 0.14, MAT(0x4a2c1a), x, 0.5, z));
  g.add(box(0.7, 0.08, 0.5, MAT(0xe8e2d4), -0.7, 1.16, 0.2));
  g.add(box(0.16, 0.5, 0.16, MAT(0xc9a44a), 1.0, 1.35, 0.2));
  g.add(box(0.5, 0.3, 0.5, MAT(0x3fb06a), 1.0, 1.7, 0.2));
  const l = new THREE.PointLight(0xffe9c4, 66, 18, 2);
  l.position.set(0, 6.6, 1.0);
  g.add(l);
  return g;
}

/** Salle de sport : miroirs, haltères, tapis de course et tapis. */
function buildGym(pal) {
  const g = new THREE.Group();
  const wall = MAT(shade(pal.bg2, 0.48));
  const metal = MAT(0x5a6270);
  const dark = MAT(0x2b2f38);
  g.add(box(80, 0.3, 80, MAT(0x3a3f48), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // miroirs du fond et du côté
  g.add(box(10, 5.6, 0.08, MAT(0xbcd8e4), 0, 3.6, -5.98));
  g.add(box(0.08, 5.6, 5.0, MAT(0xbcd8e4), 5.96, 3.6, -2.6));
  for (let i = 0; i < 5; i++) g.add(box(0.05, 5.6, 0.05, MAT(0x8a929c), -4.8 + i * 2.4, 3.6, -5.92));
  // rack d'haltères
  g.add(box(3.6, 0.16, 0.7, metal, -3.2, 0.8, -1.2));
  g.add(box(3.6, 0.16, 0.7, metal, -3.2, 1.5, -1.2));
  for (let i = 0; i < 4; i++) {
    for (const y of [0.95, 1.65]) {
      g.add(box(0.16, 0.32, 0.16, dark, -4.6 + i * 0.9, y, -1.2));
      g.add(box(0.34, 0.34, 0.34, MAT(0xcfd6df), -4.6 + i * 0.9, y + 0.2, -1.2));
    }
  }
  // tapis de course + tapis de sol
  g.add(box(2.2, 0.35, 3.8, dark, 3.4, 0.2, -2.2));
  g.add(box(1.7, 0.1, 3.2, MAT(0x555b66), 3.4, 0.42, -2.2));
  g.add(box(0.14, 1.5, 0.14, metal, 3.4, 1.2, -4.0));
  g.add(box(1.5, 0.4, 0.14, dark, 3.4, 1.85, -4.0));
  g.add(box(4.0, 0.05, 2.4, MAT(0x2f8f6a), 0, 0.03, 0.9));
  const l = new THREE.PointLight(0xeaf4ff, 56, 20, 2);
  l.position.set(0, 7.6, 1.2);
  g.add(l);
  return g;
}

/** Cinéma : salle sombre, écran lumineux, fauteuils rouges, machine à pop-corn. */
function buildCinema(pal) {
  const g = new THREE.Group();
  const wall = MAT(0x2e2638);
  g.add(box(18, 0.3, 22, MAT(0x3a2230), 0, -0.15, -2));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 12, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 12, wall, 6.2, 4.5, -1.7));
  // écran : grand, clair, c'est la source de lumière de la salle
  g.add(box(9.4, 5.6, 0.12, MAT(0x141018), 0, 4.6, -6.06));
  g.add(box(8.8, 5.0, 0.06, new THREE.MeshBasicMaterial({ color: 0xdfe9ff }), 0, 4.6, -5.98));
  g.add(box(7.0, 0.3, 0.04, MAT(0x9fc0e8), -0.4, 5.6, -5.94));
  // fauteuils en rangs, sur les côtés : l'allée du milieu reste libre
  for (let r = 0; r < 3; r++) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = s * (2.4 + i * 1.15);
        const z = -3.5 + r * 1.8;
        g.add(box(1.0, 0.9, 0.9, MAT(0xb02a3a), x, 0.55, z));
        g.add(box(0.92, 1.3, 0.22, MAT(0x8d1f2c), x, 1.0, z - 0.36));
        g.add(box(1.0, 0.22, 0.18, MAT(0x8d1f2c), x, 0.76, z + 0.5));
      }
    }
  }
  g.add(box(1.9, 0.06, 12, MAT(0x241a26), 0, 0.02, -2.6));
  // machine à pop-corn et présentoir
  g.add(box(1.5, 1.6, 1.1, MAT(0xd63a32), -4.8, 0.8, 1.6));
  g.add(box(1.6, 0.2, 1.2, MAT(0xf2c531), -4.8, 1.65, 1.6));
  g.add(box(1.0, 0.5, 0.8, MAT(0xfff2c4), -4.8, 1.95, 1.6));
  // affiches au mur de droite
  const POSTERS = [0xe05a4a, 0x3f8fd6, 0xf0b429];
  for (let i = 0; i < 3; i++) {
    g.add(box(0.06, 2.4, 1.7, MAT(POSTERS[i]), 5.94, 4.4, -4.4 + i * 2.6));
    g.add(box(0.04, 2.0, 1.3, MAT(0xf6f2e4), 5.98, 4.4, -4.4 + i * 2.6));
  }
  // cabine de projection au fond
  g.add(box(0.8, 0.8, 1.0, MAT(0x24202c), 0, 7.9, 1.4));
  const screenLight = new THREE.PointLight(0xcfe0ff, 70, 24, 2);
  screenLight.position.set(0, 5.4, -2.6);
  g.add(screenLight);
  const warm = new THREE.PointLight(0xffd9a0, 48, 18, 2);
  warm.position.set(0, 6.8, 2.4);
  g.add(warm);
  return g;
}

/** Piscine : bassin bleu, lignes de nage, casiers et plongeoir. */
function buildPool(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xbfe9f2);
  g.add(box(80, 0.3, 80, MAT(0xe9f6f8), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0x8fc9d4), 0, 0.02, -6 + i * 1.5));
  // bassin : rebord clair, eau bleue, lignes de nage
  g.add(box(10.4, 0.5, 5.2, MAT(0xf2f8fa), 0, 0.1, -4.0));
  g.add(box(9.4, 0.3, 4.2, MAT(0x2f9ad6), 0, 0.34, -4.0));
  for (let i = 0; i < 3; i++) g.add(box(9.2, 0.06, 0.06, MAT(0xf2f8fa), 0, 0.5, -5.0 + i * 1.0));
  for (let i = 0; i < 6; i++) {
    const wave = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), MAT(0xcdeeff));
    wave.position.set(-3 + i * 1.2, 0.55, -4.2 + (i % 2) * 0.6);
    wave.scale.y = 0.4;
    g.add(wave);
  }
  // échelle, plongeoir et bouée
  for (const s of [-1.6, -1.2]) g.add(box(0.1, 1.2, 0.1, MAT(0xd8dde8), s, 0.7, -1.7));
  g.add(box(1.3, 0.14, 0.9, MAT(0xf2f8fa), 3.7, 0.8, -1.6));
  g.add(box(0.3, 0.6, 0.3, MAT(0xa9bcc4), 3.7, 0.4, -1.6));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 10, 20), MAT(0xe0457b));
  ring.position.set(4.6, 1.2, -5.9);
  g.add(ring);
  // casiers et banc
  for (let i = 0; i < 3; i++) g.add(box(1.0, 2.0, 0.7, MAT(0x3f8fd6), -4.6 + i * 1.15, 1.0, 2.2));
  g.add(box(3.4, 0.14, 0.7, MAT(0xc9a06a), -3.5, 0.7, 1.1));
  for (const x of [-4.9, -2.1]) g.add(box(0.12, 0.7, 0.6, MAT(0x8a8a92), x, 0.35, 1.1));
  g.add(box(2.6, 0.8, 0.08, MAT(0x2f9ad6), 0, 5.8, -5.94));
  g.add(box(2.2, 0.42, 0.06, MAT(0xf2f8fa), 0, 5.8, -5.88));
  const l = new THREE.PointLight(0xdff4ff, 72, 22, 2);
  l.position.set(0, 7.4, 1.0);
  g.add(l);
  return g;
}

/** Musée : parquet, colonnes, tableaux dorés, statue et cordon rouge. */
function buildMuseum(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xe8dfd0);
  g.add(box(18, 0.3, 20, MAT(0xc9b78a), 0, -0.15, -1));
  for (let i = 0; i < 8; i++) g.add(box(18, 0.02, 0.06, MAT(0xa99668), 0, 0.02, -6 + i * 1.6));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  for (const x of [-4.6, 4.6]) {
    for (const z of [-4.6, -1.0]) {
      g.add(box(0.8, 7.6, 0.8, MAT(0xf6f1e2), x, 3.8, z));
      g.add(box(1.1, 0.3, 1.1, MAT(0xded4be), x, 7.7, z));
    }
  }
  // tableaux dorés au mur du fond
  const ART = [0x3f6fb2, 0xc9553a, 0x3f9e6a, 0xd9a03a];
  for (let i = 0; i < 4; i++) {
    const x = -4.5 + i * 3.0;
    g.add(box(2.4, 2.0, 0.12, MAT(0xc9a44a), x, 4.8, -5.98));
    g.add(box(2.06, 1.66, 0.06, MAT(ART[i]), x, 4.8, -5.9));
    g.add(box(1.0, 0.6, 0.05, MAT(0xf6f2e4), x + 0.2, 4.5, -5.84));
  }
  // statue sur socle, protégée par un cordon : plus grande et plus proche
  g.add(box(2.1, 1.4, 2.1, MAT(0xe4dccb), 2.9, 0.7, -2.6));
  g.add(box(2.1, 0.22, 2.1, MAT(0xc9bfa6), 2.9, 1.5, -2.6));
  g.add(box(0.95, 2.0, 0.8, MAT(0xf2eee2), 2.9, 2.6, -2.6));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), MAT(0xf2eee2));
  head.position.set(2.9, 3.95, -2.6);
  g.add(head);
  g.add(box(0.7, 0.4, 0.5, MAT(0xf2eee2), 3.6, 2.9, -2.6));
  for (const x of [-0.1, 2.9]) g.add(box(0.1, 0.9, 0.1, MAT(0xc9a44a), x, 0.45, -2.2));
  g.add(box(3.1, 0.05, 0.05, MAT(0xb02a3a), 1.4, 0.9, -2.2));
  // vitrine et banc
  const glass = new THREE.MeshPhongMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.32 });
  g.add(box(2.2, 2.6, 0.9, glass, -3.0, 1.3, -5.0));
  g.add(box(2.3, 0.2, 1.0, MAT(0x8a5a34), -3.0, 2.6, -5.0));
  g.add(box(0.4, 0.6, 0.4, MAT(0xd9a03a), -3.0, 0.9, -5.0));
  g.add(box(3.2, 0.16, 0.8, MAT(0x8a5a34), -3.4, 0.95, 1.4));
  for (const x of [-4.8, -2.0]) g.add(box(0.14, 0.95, 0.7, MAT(0x6b4526), x, 0.47, 1.4));
  const l = new THREE.PointLight(0xfff2d8, 74, 24, 2);
  l.position.set(0, 7.6, 1.2);
  g.add(l);
  return g;
}

/** Mairie : dalles claires, grand bureau, drapeaux et plaque dorée. */
function buildTownhall(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xe6ddc9);
  g.add(box(80, 0.3, 80, MAT(0xd9d2c0), 0, -0.15, 20));
  for (let i = 0; i < 6; i++) g.add(box(18, 0.02, 0.05, MAT(0xb8b0a0), 0, 0.02, -5 + i * 2));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // colonnes et fronton
  for (const x of [-5.0, -1.7, 1.7, 5.0]) g.add(box(0.7, 7.4, 0.7, MAT(0xf6f1e2), x, 3.7, -5.5));
  g.add(box(12, 0.5, 0.9, MAT(0xe4dccb), 0, 7.5, -5.5));
  // portrait officiel et plaque dorée
  g.add(box(2.0, 2.4, 0.12, MAT(0xc9a44a), 0, 4.9, -5.94));
  g.add(box(1.7, 2.1, 0.06, MAT(0x4a5a7a), 0, 4.9, -5.86));
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), MAT(0xe2b487));
  face.position.set(0, 5.1, -5.78);
  g.add(face);
  g.add(box(0.9, 0.5, 0.05, MAT(0x2a2a3a), 0, 4.5, -5.78));
  g.add(box(3.2, 0.6, 0.1, MAT(0xd9c07a), 0, 2.6, -5.92));
  // statue sur socle : la mairie a son monument, visible en fond de cadre
  g.add(box(1.5, 1.1, 1.5, MAT(0xe4dccb), -3.7, 0.55, -2.6));
  g.add(box(0.75, 1.9, 0.6, MAT(0xf6f1e2), -3.7, 2.05, -2.6));
  const townStatue = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), MAT(0xf6f1e2));
  townStatue.position.set(-3.7, 3.25, -2.6);
  g.add(townStatue);
  // grand bureau + fauteuil + dossiers
  g.add(box(4.2, 0.2, 1.8, MAT(0x7d532e), 0, 1.15, -1.2));
  for (const x of [-1.8, 1.8]) g.add(box(0.3, 1.15, 1.6, MAT(0x5e3d22), x, 0.57, -1.2));
  g.add(box(0.9, 0.5, 0.9, MAT(0x2f4f8f), -0.2, 1.5, -1.4));
  for (let i = 0; i < 3; i++) g.add(box(0.7, 0.1, 0.5, MAT([0xf6f2e4, 0xe8d8b0, 0xd9c07a][i]), 0.8 + i * 0.4, 1.3, -1.0));
  // drapeaux
  for (const s of [-1, 1]) {
    g.add(box(0.1, 5.4, 0.1, MAT(0xc9a44a), s * 4.0, 2.7, -4.4));
    for (let k = 0; k < 3; k++) g.add(box(0.05 * s, 1.4, 1.5, MAT([0x2f4f8f, 0xf6f2e4, 0xc93a32][k]), s * 4.1, 4.5 - k * 1.45, -4.4));
  }
  // bancs pour les administrés
  for (const x of [-4.4, 4.4]) {
    g.add(box(2.6, 0.16, 0.8, MAT(0x8a5a34), x, 0.85, 1.6));
    g.add(box(2.6, 0.7, 0.12, MAT(0x8a5a34), x, 1.25, 1.95));
  }
  const l = new THREE.PointLight(0xfff2d8, 80, 24, 2);
  l.position.set(0, 7.4, 1.4);
  g.add(l);
  return g;
}

/** Palier d'immeuble : escalier, portes, boîtes aux lettres et fenêtre. */
function buildLanding(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xe4e0d4);
  const stair = MAT(0x9a8a72);
  g.add(box(80, 0.3, 80, MAT(0x6b6156), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // escalier qui descend à droite, avec rampe
  for (let i = 0; i < 7; i++) {
    g.add(box(2.6, 0.3 + i * 0.3, 0.9, stair, 4.2, (0.3 + i * 0.3) / 2, -4.4 + i * 0.9));
  }
  for (let i = 0; i < 4; i++) g.add(box(0.09, 1.0, 0.09, MAT(0x3c4250), 2.9, 1.2 + i * 0.3, -4.4 + i * 1.5));
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5.2, 10), MAT(0x3c4250));
  rail.rotation.x = Math.PI / 2 - 0.32;
  rail.position.set(2.9, 2.2, -1.8);
  g.add(rail);
  // portes des voisins
  for (const x of [-3.6, -1.4]) {
    g.add(box(1.8, 3.6, 0.2, MAT(0x3d2b22), x, 1.8, -6.0));
    g.add(box(1.55, 3.35, 0.12, MAT(0x4a3527), x, 1.75, -5.94));
    g.add(box(0.14, 0.14, 0.14, MAT(0xd9c07a), x + 0.6, 1.7, -5.86));
    g.add(box(0.5, 0.2, 0.06, MAT(0xd9c07a), x, 2.9, -5.86));
  }
  // boîtes aux lettres
  for (let i = 0; i < 6; i++) {
    g.add(box(0.46, 0.4, 0.28, MAT(0x2f6fb2), 3.6, 1.1 + (i % 3) * 0.46, -5.9 + Math.floor(i / 3) * 0.62));
    g.add(box(0.3, 0.05, 0.03, MAT(0x1f4d7e), 3.6, 1.24 + (i % 3) * 0.46, -5.76 + Math.floor(i / 3) * 0.62));
  }
  // fenêtre, applique et plante
  g.add(box(2.8, 2.4, 0.08, MAT(0xf2f0e6), 0.2, 4.8, -5.96));
  g.add(box(2.6, 2.2, 0.16, MAT(0x8fc9ec), 0.2, 4.8, -5.9));
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
  glow.position.set(0, 7.6, 1.2);
  g.add(glow);
  g.add(box(0.7, 0.6, 0.7, MAT(0xc4633a), 5.0, 0.3, 1.6));
  for (let k = 0; k < 5; k++) {
    const leaf = box(0.12, 1.1, 0.12, MAT(0x2f9e3f), 5.0 + (k - 2) * 0.13, 1.0 + (k % 2) * 0.2, 1.6);
    leaf.rotation.z = (k - 2) * 0.22;
    g.add(leaf);
  }
  const l = new THREE.PointLight(0xfff2d8, 60, 18, 2);
  l.position.set(0, 6.6, 1.4);
  g.add(l);
  return g;
}

/** Grenier : poutres, cartons, vieux meubles, lucarne et ampoule nue. */
function buildAttic(pal) {
  const g = new THREE.Group();
  const wood = MAT(0x8a6a44);
  const beam = MAT(0x6b4a2c);
  g.add(box(80, 0.3, 80, MAT(0xa98455), 0, -0.15, 20));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0x8a6a44), 0, 0.02, -6 + i * 1.5));
  g.add(box(18, 9, 0.4, wood, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wood, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wood, 6.2, 4.5, -1.7));
  // poutres du toit
  for (let i = 0; i < 4; i++) {
    g.add(box(18, 0.42, 0.36, beam, 0, 8.0, -5.4 + i * 2.4));
    g.add(box(0.34, 3.2, 0.34, beam, -5.4 + i * 3.6, 6.8, -6.0));
  }
  // lucarne ronde et lumière du jour
  const win = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), MAT(0x9fd6ef));
  win.position.set(0.4, 5.6, -5.97);
  g.add(win);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 8, 28), beam);
  ring.position.set(0.4, 5.6, -5.94);
  g.add(ring);
  // cartons empilés et malles
  for (const [x, y, z, s] of [[-3.8, 0.4, -3.2, 1], [-3.5, 1.1, -3.4, 0.85], [-4.2, 0.5, -1.4, 1.1], [3.9, 0.45, -3.8, 1], [4.2, 1.15, -3.6, 0.9]]) {
    g.add(box(1.2 * s, 0.8 * s, 1.0 * s, MAT(0xc9a06a), x, y, z));
    g.add(box(1.24 * s, 0.1, 0.16, MAT(0xf6f2e4), x, y + 0.2 * s, z + 0.52 * s));
    g.add(box(1.1 * s, 0.06, 0.14, MAT(0xf6f2e4), x, y, z + 0.52 * s));
  }
  // vieux fauteuil et lampe à huile
  g.add(box(1.5, 0.5, 1.5, MAT(0x7a4a52), 2.6, 0.5, 2.0));
  g.add(box(1.5, 1.1, 0.3, MAT(0x6a3f46), 2.6, 1.1, 2.6));
  g.add(box(0.3, 0.9, 1.4, MAT(0x7a4a52), 1.8, 0.9, 2.0));
  g.add(box(0.5, 0.7, 0.5, MAT(0x8a8a92), -1.4, 2.4, -5.7));
  // ampoule nue au bout de son fil
  g.add(box(0.05, 1.8, 0.05, MAT(0x241d2c), 0, 7.6, 1.2));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
  bulb.position.set(0, 6.7, 1.2);
  g.add(bulb);
  const l = new THREE.PointLight(0xffe0b0, 54, 16, 2);
  l.position.set(0, 6.5, 1.0);
  g.add(l);
  return g;
}

/** Laverie : machines à hublot, paniers de linge et banc d'attente. */
function buildLaundry(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xdfe9ea);
  g.add(box(80, 0.3, 80, MAT(0xe9eef0), 0, -0.15, 20));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0xbfd0d4), 0, 0.02, -6 + i * 1.5));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // rangée de machines à hublot
  for (let i = 0; i < 3; i++) {
    const x = -4.2 + i * 2.4;
    g.add(box(1.7, 2.2, 1.4, MAT(0xf6f8f8), x, 1.1, -5.2));
    g.add(box(1.8, 0.16, 1.5, MAT(0xc9d2d4), x, 2.24, -5.2));
    g.add(box(1.0, 1.0, 0.1, MAT(0x3c4250), x, 1.2, -4.48));
    const door = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 20), MAT(0x8a929c));
    door.position.set(x, 1.2, -4.42);
    g.add(door);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), new THREE.MeshPhongMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.4 }));
    glass.position.set(x, 1.2, -4.4);
    g.add(glass);
    g.add(box(0.9, 0.28, 0.1, MAT(0x2f9ad6), x, 2.0, -4.46));
  }
  for (let i = 0; i < 2; i++) {
    const x = 1.6 + i * 2.2;
    g.add(box(1.7, 2.2, 1.4, MAT(0xf6f8f8), x, 1.1, -5.2));
    g.add(box(1.0, 1.0, 0.1, MAT(0x3c4250), x, 1.2, -4.48));
    const door = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 20), MAT(0x8a929c));
    door.position.set(x, 1.2, -4.42);
    g.add(door);
    g.add(box(0.9, 0.28, 0.1, MAT(0xe0457b), x, 2.0, -4.46));
  }
  // panier de linge et étagère à lessive
  g.add(box(1.3, 0.7, 0.9, MAT(0x2f9ad6), -2.6, 0.35, -2.4));
  g.add(box(1.2, 0.2, 0.8, MAT(0xe0457b), -2.6, 0.72, -2.4));
  g.add(box(2.4, 0.08, 0.5, MAT(0xf6f8f8), 3.4, 3.0, -5.9));
  for (let i = 0; i < 4; i++) g.add(box(0.34, 0.7, 0.34, MAT([0x3ddc84, 0xf2c531, 0xe0457b, 0x4da3ff][i]), 2.6 + i * 0.5, 3.4, -5.9));
  // banc d'attente
  g.add(box(3.4, 0.16, 0.7, MAT(0xc9a06a), -3.4, 0.85, 1.8));
  for (const x of [-4.9, -1.9]) g.add(box(0.14, 0.85, 0.6, MAT(0x8a8a92), x, 0.42, 1.8));
  g.add(box(2.2, 0.8, 0.08, MAT(0x2f9ad6), 0, 5.8, -5.94));
  g.add(box(1.8, 0.42, 0.06, MAT(0xf6f8f8), 0, 5.8, -5.88));
  const l = new THREE.PointLight(0xf2fbff, 78, 22, 2);
  l.position.set(0, 7.2, 1.2);
  g.add(l);
  return g;
}

/** Garage : sol de béton, voiture sur cale, outils au mur, pneus. */
function buildGarage(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xbfc3bd);
  g.add(box(18, 0.3, 20, MAT(0x8a8d88), 0, -0.15, -1));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // porte relevée au fond : la lumière du jour entre
  g.add(box(7.4, 5.0, 0.16, MAT(0xe8f4ff), 0, 3.2, -6.14));
  for (let i = 0; i < 5; i++) g.add(box(7.4, 0.1, 0.2, MAT(0x8a8d88), 0, 1.0 + i * 1.0, -6.06));
  // voiture sur cale, à droite
  const car = vehicleMesh("sedan", 0x3f6fb2);
  car.g.position.set(3.4, 0, -2.2);
  car.g.rotation.y = -0.5;
  g.add(car.g);
  // mur d'outils
  for (let i = 0; i < 6; i++) {
    const x = -5.4 + i * 0.6;
    g.add(box(0.1, 0.9, 0.1, MAT(0x3c4250), x, 3.4, -5.94));
    g.add(box(0.28, 0.3, 0.12, MAT([0xc9ced6, 0xd9a03a, 0xc93a32][i % 3]), x, 3.4, -5.88));
  }
  g.add(box(3.8, 0.08, 0.5, MAT(0x6a6a78), -4.2, 2.6, -5.9));
  // établi, étau et boîte à outils
  g.add(box(3.4, 0.16, 1.0, MAT(0x8a5a34), -4.0, 1.1, -2.4));
  for (const x of [-5.5, -2.6]) g.add(box(0.14, 1.1, 0.9, MAT(0x6b4526), x, 0.55, -2.4));
  g.add(box(0.7, 0.4, 0.5, MAT(0xc93a32), -3.4, 1.35, -2.4));
  g.add(box(0.4, 0.3, 0.4, MAT(0x3c4250), -4.7, 1.35, -2.4));
  // pneus empilés et jerrican
  for (let i = 0; i < 3; i++) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 10, 18), MAT(0x1e1e24));
    tire.rotation.x = Math.PI / 2;
    tire.position.set(5.0, 0.2 + i * 0.36, 1.2);
    g.add(tire);
  }
  g.add(box(0.5, 0.8, 0.35, MAT(0xc93a32), 5.4, 0.4, -0.6));
  const l = new THREE.PointLight(0xfff4e0, 64, 20, 2);
  l.position.set(0, 7.0, 1.0);
  g.add(l);
  return g;
}

/** Bureau de poste : guichet à grille, casiers, colis et balance. */
function buildPostOffice(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xe8e2d4);
  const yellow = MAT(0xf2c531);
  g.add(box(80, 0.3, 80, MAT(0xd9d2c2), 0, -0.15, 20));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0xbfb8a8), 0, 0.02, -6 + i * 1.5));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // guichet : comptoir, vitre à grille, employé derrière
  g.add(box(7.0, 1.3, 1.2, MAT(0x8a5a34), 0, 0.65, -3.4));
  g.add(box(7.2, 0.16, 1.3, MAT(0x7d532e), 0, 1.34, -3.4));
  g.add(box(7.0, 2.6, 0.12, new THREE.MeshPhongMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.35 }), 0, 2.8, -4.0));
  for (let i = 0; i < 12; i++) g.add(box(0.06, 2.6, 0.06, MAT(0x8a8a92), -3.3 + i * 0.6, 2.8, -3.95));
  // casiers jaunes au mur
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
    g.add(box(0.9, 0.7, 0.3, yellow, -4.6 + c * 1.0, 3.9 + r * 0.8, -5.98));
    g.add(box(0.2, 0.06, 0.05, MAT(0x2a2130), -4.6 + c * 1.0, 3.98 + r * 0.8, -5.8));
  }
  // colis empilés et balance
  for (const [x, y, z, s] of [[3.6, 0.35, -2.6, 1], [4.4, 0.3, -1.8, 0.85], [4.0, 0.95, -2.4, 0.8]]) {
    g.add(box(1.0 * s, 0.7 * s, 0.8 * s, MAT(0xc9a06a), x, y, z));
    g.add(box(1.04 * s, 0.08, 0.14, MAT(0xf6f2e4), x, y + 0.2 * s, z + 0.42 * s));
  }
  g.add(box(1.0, 0.3, 0.8, MAT(0x3c4250), -3.6, 1.55, -3.4));
  g.add(box(0.6, 0.1, 0.5, MAT(0x9fc6ff), -3.6, 1.75, -3.4));
  // affiche tarifs + plante
  g.add(box(3.0, 2.0, 0.1, yellow, 4.4, 5.6, -6.0));
  for (let i = 0; i < 4; i++) g.add(box(2.2, 0.12, 0.05, MAT(0x2a2130), 4.4, 6.2 - i * 0.36, -5.94));
  g.add(box(0.7, 0.6, 0.7, MAT(0xc4633a), 5.2, 0.3, 1.4));
  for (let k = 0; k < 5; k++) {
    const leaf = box(0.12, 1.1, 0.12, MAT(0x2f9e3f), 5.2 + (k - 2) * 0.13, 1.05 + (k % 2) * 0.2, 1.4);
    leaf.rotation.z = (k - 2) * 0.22;
    g.add(leaf);
  }
  const l = new THREE.PointLight(0xfff6e2, 78, 22, 2);
  l.position.set(0, 7.2, 1.2);
  g.add(l);
  return g;
}

/** Marché : étals à rayures, cageots, poissonnerie et guirlande d'ampoules. */
function buildMarket(pal) {
  const g = new THREE.Group();
  g.add(box(50, 0.3, 50, MAT(0xc9b78a), 0, -0.15, -4));
  for (let i = 0; i < 12; i++) g.add(box(50, 0.02, 0.07, MAT(0xa99668), 0, 0.02, -10 + i * 1.6));
  const AWN = [0xd63a52, 0x2f6fb2, 0x2f9e6a, 0xf2c531];
  const stalls = [[-3.6, -3.0, 0], [3.6, -3.0, 1], [-2.2, 1.6, 2], [3.0, 2.0, 3]];
  stalls.forEach(([x, z, k], si) => {
    // comptoir + pieds
    g.add(box(2.6, 0.18, 1.3, MAT(0x8a5a34), x, 1.0, z));
    for (const dx of [-1.1, 1.1]) g.add(box(0.14, 1.0, 1.1, MAT(0x6b4526), x + dx, 0.5, z));
    // auvent rayé
    g.add(box(2.9, 0.12, 1.8, MAT(AWN[k]), x, 2.5, z));
    for (let s = 0; s < 4; s++) g.add(box(0.36, 0.13, 1.82, MAT(0xf6f2e4), x - 1.1 + s * 0.75, 2.51, z));
    for (const dx of [-1.3, 1.3]) g.add(box(0.1, 2.6, 0.1, MAT(0x6a6a78), x + dx, 1.3, z - 0.5));
    // marchandise : cageots et fruits
    for (let c = 0; c < 3; c++) {
      const cx = x - 0.8 + c * 0.8;
      g.add(box(0.7, 0.28, 0.7, MAT(0xb88a4a), cx, 1.2, z + 0.1));
      for (let f = 0; f < 5; f++) {
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), MAT([0xe0453a, 0xf0a020, 0x6aa83a, 0xf2d34a, 0xc93a8a][(f + si) % 5]));
        fruit.position.set(cx + (f % 3 - 1) * 0.18, 1.4, z + 0.1 + (f > 2 ? 0.16 : 0));
        g.add(fruit);
      }
    }
    // caisse et balance
    g.add(box(0.8, 0.6, 0.6, MAT(0x6b4526), x + 1.3, 0.3, z + 1.0));
    g.add(box(0.5, 0.8, 0.4, MAT(0x3c4250), x + 1.4, 1.4, z - 0.2));
  });
  // enseigne peinte au fond, tenue par deux poteaux : elle était posée en l'air
  g.add(box(9.0, 1.2, 0.14, MAT(0xf2c531), 0, 4.2, -7.0));
  for (let i = 0; i < 6; i++) g.add(box(0.5, 0.16, 0.06, MAT(0x6b4526), -3.4 + i * 1.3, 4.2, -6.92));
  for (const px of [-4.2, 4.2]) {
    g.add(box(0.24, 5.0, 0.24, MAT(0x6b4526), px, 2.5, -7.0));
    g.add(box(0.5, 0.2, 0.5, MAT(0x5a3a24), px, 0.1, -7.0));
  }
  // guirlande d'ampoules : un fil visible, les ampoules pendent dessous
  g.add(box(10.4, 0.035, 0.035, MAT(0x3c4250), 0.05, 3.5, -1.0));
  for (let i = 0; i < 9; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfff2c4 }));
    bulb.position.set(-4.4 + i * 1.1, 3.34, -1.0);
    g.add(bulb);
    g.add(box(0.03, 0.14, 0.03, MAT(0x3c4250), -4.4 + i * 1.1, 3.42, -1.0));
  }
  const l = new THREE.PointLight(0xfff4dc, 70, 26, 2);
  l.position.set(0, 6.4, 2.0);
  g.add(l);
  return g;
}

/** Toit : garde-corps, cheminées, antennes, château d'eau et vue sur la ville. */
function buildRooftop(pal) {
  const g = new THREE.Group();
  g.add(box(80, 0.3, 80, MAT(0x9a9a92), 0, -0.15, 20));
  for (let i = 0; i < 6; i++) g.add(box(18, 0.02, 0.06, MAT(0x7a7a74), 0, 0.02, -5 + i * 2));
  // garde-corps sur trois côtés
  for (const [x, z, w, d] of [[0, -5.6, 16, 0.2], [-5.6, 0, 0.2, 12], [5.6, 0, 0.2, 12]]) {
    g.add(box(w, 0.14, d, MAT(0x6a6a62), x, 1.3, z));
    for (let i = 0; i < 6; i++) {
      const p = w > d ? [x - w / 2 + 0.6 + i * (w / 6), z] : [x, z - d / 2 + 0.6 + i * (d / 6)];
      g.add(box(0.1, 1.3, 0.1, MAT(0x6a6a62), p[0], 0.65, p[1]));
    }
  }
  // cheminées et antennes
  for (const [x, z, h] of [[-3.2, -4.0, 2.4], [3.6, -3.4, 3.0], [-4.4, 2.6, 1.8]]) {
    g.add(box(1.3, h, 1.3, MAT(0xb8785a), x, h / 2, z));
    g.add(box(1.5, 0.2, 1.5, MAT(0x8a5a44), x, h, z));
    g.add(box(0.7, 0.3, 0.7, MAT(0x2a2a30), x, h + 0.2, z));
  }
  for (const x of [1.4, 4.6]) {
    g.add(box(0.08, 3.4, 0.08, MAT(0x5a5f66), x, 1.7, -1.2));
    g.add(box(1.2, 0.06, 0.06, MAT(0x5a5f66), x, 3.2, -1.2));
    g.add(box(0.06, 0.06, 0.5, MAT(0x5a5f66), x, 2.9, -1.2));
  }
  // château d'eau : derrière le héros, sinon il bouchait tout le cadre
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 16), MAT(0x8a9aa4));
  tank.position.set(4.4, 2.4, -4.2);
  g.add(tank);
  g.add(box(0.12, 1.8, 0.12, MAT(0x5a5f66), 3.8, 0.9, -4.2));
  g.add(box(0.12, 1.8, 0.12, MAT(0x5a5f66), 5.0, 0.9, -4.2));
  for (const [x, z] of [[2.4, 3.2], [3.4, 2.4], [-2.6, 3.4]]) {
    g.add(box(0.6, 0.5, 0.6, MAT(0xc4633a), x, 0.25, z));
    for (let k = 0; k < 4; k++) g.add(box(0.1, 0.8, 0.1, MAT(0x2f9e3f), x + (k - 1.5) * 0.12, 0.7, z));
  }
  // ville au loin
  for (let i = 0; i < 9; i++) {
    const h = 3 + rnd(i + 31) * 5;
    g.add(box(2.2 + rnd(i) * 1.4, h, 2.0, MAT([0xc9d2dc, 0xb8c0c8, 0xd9cdb8][i % 3]), -18 + i * 4.4, h / 2 - 3, -16 - rnd(i + 4) * 6));
  }
  const l = new THREE.PointLight(0xfff4e0, 66, 24, 2);
  l.position.set(0, 6.6, 2.0);
  g.add(l);
  return g;
}

/** Sous-sol : murs de béton, tuyaux, chaudière, étagères et ampoule nue. */
function buildBasement(pal) {
  const g = new THREE.Group();
  const wall = MAT(0x8a8d88);
  g.add(box(80, 0.3, 80, MAT(0x6a6d68), 0, -0.15, 20));
  for (let i = 0; i < 8; i++) g.add(box(18, 0.02, 0.06, MAT(0x55585a), 0, 0.02, -6 + i * 1.7));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // plafond de cave, clair, pour que les tuyaux ne pendent pas dans le vide
  g.add(box(18, 0.3, 18, MAT(0xb4b8b2), 0, 8.6, 0));
  // tuyaux au plafond et le long du mur
  for (const y of [7.4, 8.0]) g.add(box(18, 0.22, 0.22, MAT(0x7a7f86), 0, y, -2.4));
  for (const x of [-3.4, 1.8]) g.add(box(0.22, 6.8, 0.22, MAT(0x7a7f86), x, 3.4, -6.0));
  // chaudière et compteurs
  g.add(box(2.2, 3.2, 1.6, MAT(0xb8543a), 4.2, 1.6, -4.6));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 14), MAT(0x8a8a92)).translateX(4.2).translateY(3.5).translateZ(-4.6));
  for (let i = 0; i < 3; i++) g.add(box(0.5, 0.5, 0.2, MAT(0x3c4250), -4.8 + i * 0.7, 3.0, -5.98));
  // étagères de cartons et bocaux
  for (let s = 0; s < 2; s++) {
    g.add(box(4.0, 0.12, 0.8, MAT(0x8a5a34), -3.6, 1.4 + s * 1.2, -5.4));
    for (let i = 0; i < 4; i++) g.add(box(0.7, 0.8, 0.6, MAT(0xc9a06a), -5.1 + i * 0.95, 1.85 + s * 1.2, -5.4));
  }
  // marche d'escalier et porte
  g.add(box(2.4, 0.3, 1.2, MAT(0x9a9a92), -4.2, 0.15, 1.6));
  g.add(box(2.4, 0.6, 1.2, MAT(0x9a9a92), -4.2, 0.45, 0.6));
  g.add(box(1.8, 3.4, 0.2, MAT(0x3d2b22), 2.4, 1.7, -6.0));
  g.add(box(0.14, 0.14, 0.14, MAT(0xd9c07a), 3.0, 1.7, -5.86));
  // ampoule nue
  g.add(box(0.05, 1.6, 0.05, MAT(0x241d2c), 0, 7.6, 1.0));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
  bulb.position.set(0, 6.8, 1.0);
  g.add(bulb);
  const l = new THREE.PointLight(0xffe0b0, 60, 18, 2);
  l.position.set(0, 6.4, 1.2);
  g.add(l);
  return g;
}

/** Atelier : établi, outils au mur, planches et scie. */
function buildWorkshop(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xcfc6b4);
  const wood = MAT(0x8a5a34);
  g.add(box(80, 0.3, 80, MAT(0xa98455), 0, -0.15, 20));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0x8a6a44), 0, 0.02, -6 + i * 1.5));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // établi au centre-droite, avec étau et copeaux
  g.add(box(4.6, 0.2, 1.6, MAT(0x9a6a3a), 2.6, 1.05, -2.6));
  for (const x of [1.0, 4.2]) g.add(box(0.24, 1.0, 1.4, MAT(0x6b4526), x, 0.5, -2.6));
  g.add(box(0.7, 0.5, 0.4, MAT(0x3c4250), 4.0, 1.35, -2.6));
  g.add(box(0.5, 0.12, 0.3, MAT(0xc9ced6), 4.4, 1.35, -2.6));
  for (let i = 0; i < 5; i++) g.add(box(0.3, 0.03, 0.2, MAT(0xd9b45c), 1.4 + i * 0.5, 1.17, -2.2));
  // mur d'outils
  g.add(box(7.2, 3.2, 0.14, MAT(0xb8a888), -2.6, 4.6, -6.1));
  const TOOL = [0xc9ced6, 0xd9a03a, 0xc93a32, 0x8a8a92, 0x3c4250];
  for (let i = 0; i < 6; i++) {
    const x = -5.6 + i * 1.1;
    g.add(box(0.09, 0.9, 0.09, MAT(0x5a5f66), x, 4.3, -6.02));
    g.add(box(0.26, 0.4, 0.12, MAT(TOOL[i % TOOL.length]), x, 4.5, -5.96));
  }
  for (let i = 0; i < 3; i++) g.add(box(1.6, 0.12, 0.5, MAT(0x9a6a3a), -4.4, 1.5 + i * 0.7, -5.4));
  // planches appuyées et scie sur chevalet
  for (let i = 0; i < 3; i++) {
    const board = box(0.24, 3.6, 0.9, MAT(0xc9a06a), 5.4 - i * 0.3, 1.8, -5.2);
    board.rotation.z = 0.12 + i * 0.05;
    g.add(board);
  }
  g.add(box(1.8, 0.16, 0.7, MAT(0x8a5a34), -2.4, 0.95, 1.6));
  g.add(box(0.16, 0.9, 0.6, MAT(0x6b4526), -3.1, 0.45, 1.6));
  g.add(box(0.16, 0.9, 0.6, MAT(0x6b4526), -1.7, 0.45, 1.6));
  g.add(box(1.4, 0.06, 0.5, MAT(0xc9ced6), -2.4, 1.12, 1.6));
  // fenêtre et lampe de chantier
  g.add(box(2.6, 2.0, 0.08, MAT(0xbfe0f0), 3.4, 5.6, -6.0));
  g.add(box(2.8, 0.14, 0.2, MAT(0x6b4526), 3.4, 4.6, -5.96));
  g.add(box(0.06, 1.2, 0.06, MAT(0x3c4250), -0.4, 7.4, 1.2));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.42, 14, 1, true), MAT(0x3c4250, { side: THREE.DoubleSide }));
  shade.position.set(-0.4, 6.7, 1.2);
  g.add(shade);
  const l = new THREE.PointLight(0xffe9c0, 74, 20, 2);
  l.position.set(-0.2, 6.2, 1.0);
  g.add(l);

  // ---- atelier lisible près du héros : établi bas avec étau, deux outils au
  // mur. L'établi du fond (z = -2,6) se perdait en plan moyen : on voyait une
  // salle avec des tables, pas un atelier de réparation.
  const bench = new THREE.Group();
  bench.name = "etabli";
  bench.add(box(3.0, 0.18, 1.1, MAT(0x9a6a3a), 0, 1.02, 0));
  bench.add(box(0.2, 1.0, 0.9, MAT(0x6b4526), -1.2, 0.52, 0));
  bench.add(box(0.2, 1.0, 0.9, MAT(0x6b4526), 1.2, 0.52, 0));
  // étau : mâchoire grise sur la table, lisible comme un étau
  bench.add(box(0.5, 0.28, 0.34, MAT(0x3c4250), 1.0, 1.26, 0));
  bench.add(box(0.2, 0.1, 0.36, MAT(0xc9ced6), 1.0, 1.44, 0));
  bench.add(box(0.1, 0.34, 0.1, MAT(0x8a8a92), 1.0, 1.0, 0.24));
  // deux outils suspendus : marteau à gauche, clé à droite
  bench.add(box(0.1, 0.7, 0.1, MAT(0x8a5a34), -0.7, 2.3, -0.5));
  bench.add(box(0.36, 0.2, 0.14, MAT(0x3c4250), -0.7, 2.68, -0.5));
  bench.add(box(0.09, 0.62, 0.09, MAT(0xc9ced6), 0.2, 2.26, -0.5));
  bench.add(box(0.28, 0.14, 0.1, MAT(0xc9ced6), 0.2, 2.58, -0.5));
  bench.position.set(1.4, 0, -1.4);
  g.add(bench);

  // ---- rideau de fer : grille à lames horizontales, sur le côté pour ne pas
  // masquer le héros. Le groupe porte un nom (« rideau ») : le rendu la lève
  // quand le texte dit « rideau de fer ». Fermée, elle descend jusqu'au sol.
  const shutter = new THREE.Group();
  shutter.name = "rideau";
  for (let i = 0; i < 9; i++) {
    shutter.add(box(3.0, 0.22, 0.1, MAT(0x9aa0aa), 0, 0.16 + i * 0.34, 0));
  }
  for (const sx of [-1.5, 1.5]) shutter.add(box(0.12, 3.1, 0.14, MAT(0x7c828c), sx, 1.55, 0));
  shutter.add(box(3.3, 0.18, 0.18, MAT(0x6b7078), 0, 0.04, 0));
  shutter.position.set(-3.2, 0, -0.4);
  shutter.userData.closed = 0;
  g.add(shutter);
  // linteau : la grille remonte dans cette poutre
  g.add(box(3.5, 0.3, 0.3, MAT(0x7c828c), -3.2, 3.3, -0.4));
  return g;
}

/** Pharmacie : comptoir blanc, croix verte, étagères de boîtes et balance. */
function buildPharmacy(pal) {
  const g = new THREE.Group();
  const white = MAT(0xf2f0ea);
  const green = MAT(0x1fa05a);
  g.add(box(80, 0.3, 80, MAT(0xdfe0da), 0, -0.15, 20));
  for (let i = 0; i < 9; i++) g.add(box(18, 0.02, 0.05, MAT(0xcfd0cc), 0, 0.02, -6 + i * 1.5));
  g.add(box(18, 9, 0.4, white, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, white, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, white, 6.2, 4.5, -1.7));
  // comptoir en L et banque d'accueil
  g.add(box(7.0, 1.2, 1.4, MAT(0xd8d4c8), 0.4, 0.6, -3.2));
  g.add(box(7.2, 0.14, 1.5, MAT(0xb8b2a2), 0.4, 1.27, -3.2));
  g.add(box(1.4, 1.2, 3.0, MAT(0xd8d4c8), -3.0, 0.6, -2.0));
  // tiroirs et caisse
  for (let i = 0; i < 4; i++) g.add(box(0.9, 0.34, 0.06, MAT(0xb0a998), -2.0 + i * 1.4, 0.75, -2.46));
  g.add(box(0.7, 0.45, 0.5, MAT(0x3c4250), 2.9, 1.55, -3.0));
  // croix verte qui se lit tout de suite, sur le mur du fond et en enseigne
  g.add(box(0.7, 2.2, 0.16, green, 0, 6.0, -6.05));
  g.add(box(2.2, 0.7, 0.16, green, 0, 6.0, -6.05));
  // étagères de boîtes de médicaments
  for (let s = 0; s < 3; s++) {
    g.add(box(4.4, 0.1, 0.8, MAT(0xf6f4ee), 4.0, 2.0 + s * 1.1, -5.6));
    for (let i = 0; i < 7; i++) {
      const c = [0x2f6fb2, 0xe0453a, 0xf2c531, 0x1fa05a, 0xf6f4ee][(i + s) % 5];
      g.add(box(0.42, 0.6, 0.5, MAT(c), 2.2 + i * 0.56, 2.36 + s * 1.1, -5.6));
    }
  }
  // balance, affiche et chaises d'attente
  g.add(box(0.8, 0.14, 0.6, MAT(0x9aa0a6), 1.6, 1.42, -3.1));
  g.add(box(0.6, 0.35, 0.4, MAT(0x3c4250), 1.6, 1.2, -3.1));
  g.add(box(1.5, 2.0, 0.1, MAT(0xf6f4ee), 5.0, 4.3, -6.0));
  g.add(box(1.1, 0.2, 0.06, MAT(0x2a2130), 5.0, 4.8, -5.94));
  g.add(box(1.1, 0.2, 0.06, MAT(0x2a2130), 5.0, 4.4, -5.94));
  for (const x of [-3.6, -1.2]) {
    g.add(box(0.7, 0.12, 0.7, MAT(0x2f8fe0), x, 0.62, 1.4));
    g.add(box(0.7, 0.7, 0.12, MAT(0x2f8fe0), x, 0.95, 1.0));
    for (const dx of [-0.28, 0.28]) for (const dz of [-0.28, 0.28]) g.add(box(0.07, 0.6, 0.07, MAT(0x8a8f95), x + dx, 0.3, 1.4 + dz));
  }
  const l = new THREE.PointLight(0xfff6e6, 80, 22, 2);
  l.position.set(0, 7.0, 1.6);
  g.add(l);
  return g;
}

/** Cage d'escalier : volée de marches, palier, rampe, fenêtre et panneau de sens. */
function buildStairs(pal) {
  const g = new THREE.Group();
  const wall = MAT(0xdcd2c0);
  const stepMat = MAT(0xb9a68c);
  const rail = MAT(0x6a5a48);
  g.add(box(80, 0.3, 80, MAT(0xa89a86), 0, -0.15, 20));
  g.add(box(18, 9, 0.4, wall, 0, 4.5, -6.2));
  g.add(box(0.4, 9, 9, wall, -6.2, 4.5, -1.7));
  g.add(box(0.4, 9, 9, wall, 6.2, 4.5, -1.7));
  // une volée qui monte de gauche à droite, vue de profil : l'escalier se lit
  // d'un coup d'œil, même en plan large.
  const N = 12;
  for (let i = 0; i < N; i++) {
    const h = 0.3 * (i + 1);
    g.add(box(0.74, h, 3.0, stepMat, -4.7 + i * 0.74, h / 2, -3.0));
    g.add(box(0.78, 0.07, 0.16, MAT(0xe8e0cc), -4.7 + i * 0.74, h + 0.03, -1.55));
  }
  // palier en haut à droite
  g.add(box(3.4, 3.6, 3.0, MAT(0xc4b6a0), 4.7, 1.8, -3.0));
  g.add(box(3.44, 0.1, 0.18, MAT(0xe8e0cc), 4.7, 3.62, -1.55));
  // rambarde : poteaux et main courante inclinée le long de la volée
  for (let i = 0; i <= N; i++) {
    const h = 0.3 * Math.max(1, i);
    g.add(box(0.08, 1.05, 0.08, rail, -4.7 + i * 0.74, h + 0.52, -1.62));
  }
  const hand = box(9.2, 0.1, 0.1, rail, -0.6, 2.55, -1.62);
  hand.rotation.z = 0.385;
  g.add(hand);
  for (let i = 0; i <= 6; i++) g.add(box(0.08, 1.05, 0.08, rail, 3.6 + i * 0.5, 4.12, -1.62));
  g.add(box(3.4, 0.1, 0.1, rail, 4.7, 4.15, -1.62));
  // mur du fond : fenêtre, panneau de sens, affiches
  g.add(box(2.6, 2.2, 0.1, MAT(0xa8d0e0), 3.2, 5.4, -6.02));
  g.add(box(0.14, 2.2, 0.14, MAT(0x8a7a66), 3.2, 5.4, -5.98));
  g.add(box(2.6, 0.14, 0.12, MAT(0x8a7a66), 3.2, 5.4, -5.96));
  // deux panneaux de sens, une flèche vers le haut et une vers le bas
  for (const [sx, sy, up] of [[2.0, 5.9, true], [4.6, 5.9, false]]) {
    g.add(box(2.0, 0.8, 0.16, MAT(0x2f6fb2), sx, sy, -6.0));
    g.add(box(1.0, 0.14, 0.06, MAT(0xf6f2e4), sx, sy, -5.9));
    const tip = box(0.3, 0.3, 0.06, MAT(0xf6f2e4), sx + (up ? 0.62 : -0.62), sy, -5.9);
    tip.rotation.z = Math.PI / 4;
    g.add(tip);
  }
  g.add(box(1.6, 2.2, 0.1, MAT(0xf2e8c8), -3.8, 1.9, -6.0));
  g.add(box(1.2, 0.3, 0.06, MAT(0x2a2130), -3.8, 2.5, -5.94));
  // jardinière et boîte aux lettres au pied des marches
  g.add(box(1.0, 0.7, 0.8, MAT(0x8a5a34), -2.2, 0.35, 0.4));
  for (let k = 0; k < 5; k++) g.add(box(0.1, 0.9, 0.1, MAT(0x2f9e3f), -2.5 + k * 0.15, 1.0, 0.4));
  const l = new THREE.PointLight(0xfff2da, 76, 22, 2);
  l.position.set(-0.4, 6.6, 1.6);
  g.add(l);
  return g;
}

/** Gare : quai surélevé, rails, rame arrêtée, marquise, tableau des départs et horloge. */
function buildStation(pal) {
  const g = new THREE.Group();
  const steel = MAT(0x6a7280);
  g.add(box(40, 0.3, 40, MAT(0x8d8b86), 0, -0.75, 0));
  // quai surélevé et bande de sécurité
  g.add(box(16, 0.75, 9, MAT(0xb9b3a6), 0, 0.0, 0.4));
  g.add(box(16, 0.04, 1.1, MAT(0xe0c24a), 0, 0.39, -3.4));
  for (let i = 0; i < 10; i++) g.add(box(1.1, 0.05, 0.16, MAT(0x8d8b86), -7 + i * 1.6, 0.4, -3.4));
  // voies : ballast, traverses, rails
  g.add(box(40, 0.22, 5.0, MAT(0x8a8072), 0, -0.7, -6.6));
  for (let i = 0; i < 26; i++) g.add(box(0.34, 0.14, 4.6, MAT(0x4a3a2c), -13 + i * 1.0, -0.56, -6.6));
  for (const z of [-8.2, -5.0]) g.add(box(40, 0.12, 0.14, MAT(0xb0b6c0), 0, -0.42, z));
  // rame arrêtée de l'autre côté du quai
  for (let c = 0; c < 3; c++) {
    const x = -6 + c * 6.2;
    g.add(box(5.8, 3.0, 2.4, MAT([0x3f6fb0, 0xe4e0d4][c % 2]), x, 1.4, -10.6));
    g.add(box(5.8, 0.16, 2.5, MAT(0x2a2f38), x, 2.9, -10.6));
    for (let w = 0; w < 3; w++) g.add(box(1.1, 0.9, 0.1, MAT(0x1d2a3a), x - 1.8 + w * 1.8, 1.9, -9.4));
    g.add(box(5.6, 0.5, 0.1, MAT(0xf2e8c8), x, 0.85, -9.4));
  }
  // marquise : piliers et toit
  for (const x of [-5.5, 0, 5.5]) g.add(box(0.3, 5.2, 0.3, steel, x, 2.6, 1.6));
  g.add(box(14, 0.28, 7.0, MAT(0x7f8894), 0, 5.3, 0.0));
  for (let i = 0; i < 7; i++) g.add(box(0.16, 5.2, 0.16, steel, -6 + i * 2, 2.6, 1.6));
  // tableau des départs et horloge
  g.add(box(4.6, 1.8, 0.2, MAT(0x1d2a3a), 0, 3.6, 1.55));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    g.add(box(0.34, 0.1, 0.04, MAT(0xe8e2c4), -1.5 + c * 0.75, 4.1 - r * 0.34, 1.68));
  }
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 20), MAT(0xf4f1e4)).rotateX(Math.PI / 2).translateX(5.0).translateY(4.3).translateZ(1.2));
  g.add(box(0.06, 0.5, 0.06, MAT(0x2a2130), 5.0, 4.35, 1.28));
  g.add(box(0.34, 0.06, 0.06, MAT(0x2a2130), 5.0, 4.55, 1.28));
  // bancs, valises et poubelle
  for (const x of [-4.0, 3.4]) {
    g.add(box(2.6, 0.16, 0.7, MAT(0x9a6a3a), x, 1.05, 2.2));
    for (const dx of [-1.0, 1.0]) g.add(box(0.16, 0.9, 0.6, MAT(0x5a5f66), x + dx, 0.5, 2.2));
  }
  g.add(box(0.9, 0.6, 0.6, MAT(0xc9a06a), -2.4, 0.7, 2.4));
  g.add(box(0.8, 0.5, 0.5, MAT(0x8a5a34), -1.5, 0.65, 2.5));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.8, 12), MAT(0x3f4a55)).translateX(2.0).translateY(0.8).translateZ(2.6));
  const l = new THREE.PointLight(0xfff2d8, 74, 26, 2);
  l.position.set(0, 6.2, 2.2);
  g.add(l);
  return g;
}

/** La rue vue depuis une devanture : vitrine, auvent, enseigne et ville au fond. */
function buildShopFront(pal, variant = 0, theme = {}) {
  return buildStreet(pal, variant, { ...theme, shopfront: true });
}

/* ======================================================================
   Le monde unique de l'histoire : UNE ville dense, filmée sous plusieurs
   angles, au lieu d'un décor différent toutes les deux secondes. Montagnes
   au fond, ciel peint, palmiers, maisons, rue, terrain, bâtiment-clé et
   panneaux lisibles.
   ====================================================================== */

/** Panneau peint : le texte est une texture, donc lisible à l'écran. */
function signTexture(text, bg = "#f7c531", fg = "#2a1a08") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "rgba(0,0,0,0.32)";
  g.lineWidth = 9;
  g.strokeRect(5, 5, 502, 118);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = 68;
  g.font = `900 ${size}px "Arial Black",Arial,sans-serif`;
  while (g.measureText(text).width > 470 && size > 26) {
    size -= 2;
    g.font = `900 ${size}px "Arial Black",Arial,sans-serif`;
  }
  g.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function signMesh(text, w, h, opts = {}) {
  const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, opts.bg, opts.fg) });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.userData.signMat = mat;
  return m;
}

function buildWorld(pal, variant = 0, theme = {}) {
  const g = new THREE.Group();
  const metal = MAT(0x9aa0a8);
  const gold = MAT(0xe8c24a);
  const nightMats = [];
  const garlands = [];
  const lampGlobes = [];
  const signMats = [];

  /* ---------------- terrain, collines, montagnes ---------------- */
  g.add(box(180, 0.2, 200, MAT(0x49ad3a), 0, -0.14, -24));
  for (const [x, z, sx, sy, sz, col] of [
    [-36, -48, 30, 7, 18, 0x4f9b3d],
    [34, -54, 34, 9, 20, 0x45933a],
    [-8, -70, 40, 12, 24, 0x3f8a3a],
  ]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), MAT(col));
    hill.position.set(x, -1.5, z);
    hill.scale.set(sx, sy, sz);
    g.add(hill);
  }
  // montagnes : cônes irréguliers, chapeau de neige sur les plus hautes
  for (let i = 0; i < 7; i++) {
    const x = -84 + i * 28 + rnd(i + 3) * 10;
    const h = 20 + rnd(i * 2 + 1) * 16;
    const r = 13 + rnd(i * 5) * 7;
    const z = -86 - rnd(i) * 14;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), MAT(i % 2 ? 0x6b8a9e : 0x5f7f92));
    m.position.set(x, h / 2 - 1, z);
    g.add(m);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.32, h * 0.28, 7), MAT(0xf2f8ff));
    snow.position.set(x, h - 1 - h * 0.13, z);
    g.add(snow);
  }

  /* ---------------- la rue, les trottoirs, la place ---------------- */
  const road = MAT(0x3b3e46);
  g.add(box(8.4, 0.18, 130, road, 0, -0.02, -38));
  for (const sx of [-1, 1]) {
    g.add(box(3.6, 0.28, 130, MAT(0xe6e1d4), sx * 6.6, 0.05, -38));
    g.add(box(0.42, 0.34, 130, MAT(0xcfc9ba), sx * 4.75, 0.06, -38));
  }
  for (let i = -18; i < 14; i++) g.add(box(0.24, 0.03, 2.6, MAT(0xf2cf3a), 0, 0.1, i * 3.4));
  // passage piéton : quatre bandes LARGES. Sept rayures de 0,5 m collées les
  // unes aux autres scintillaient (moiré) dès que la caméra bougeait.
  for (let i = 0; i < 4; i++) g.add(box(7.6, 0.02, 1.15, MAT(0xf4f4f4), 0, 0.09, 3.6 + i * 2.05));
  // place dallée devant la caméra : c'est le premier plan des plans larges
  g.add(box(30, 0.22, 13, MAT(0xd9cdb8), 0, 0.02, 10.4));
  for (let i = -3; i <= 3; i++) g.add(box(30, 0.02, 0.07, MAT(0xc4b7a2), 0, 0.14, 5.4 + i * 1.7));
  for (let i = -4; i <= 4; i++) g.add(box(0.07, 0.02, 13, MAT(0xc4b7a2), i * 3.4, 0.14, 10.4));

  /* ---------------- les maisons, des deux côtés ---------------- */
  const WALLS = [0xb85a4a, 0xd6a84a, 0x6f9a6a, 0x9aa7b8, 0xb87a9a, 0xe0c46a];
  const ROOFS = [0x7d3a3a, 0x8a5a2a, 0x3f6a3f, 0x4a5464, 0x7a4a6a, 0x8a6a2a];
  const SHOP_SIGNS = ["BOULANGERIE", "PIZZA", "CAFÉ", "FLEURS", "ÉPICERIE", "HÔTEL"];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = 0.5 - i * 6.4;
      const x = side * (10.2 + rnd(i + side * 5) * 1.4);
      const w = 5.2 + rnd(i * 3 + side) * 1.4;
      const h = 5.2 + rnd(i * 7 + side * 2) * 4.4;
      const wall = WALLS[(i + variant + (side > 0 ? 2 : 0)) % WALLS.length];
      const roof = ROOFS[(i + variant + 1) % ROOFS.length];
      g.add(box(w, h, 5.6, MAT(wall), x, h / 2, z));
      g.add(box(w * 1.09, 0.36, 5.9, MAT(roof), x, h + 0.18, z));
      g.add(box(w * 1.06, 0.14, 5.75, MAT(shade(roof, 0.12)), x, h + 0.43, z));
      // fenêtres : elles s'allument le soir
      const rows = h > 7.4 ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 2; c++) {
          const wy = 1.7 + r * 1.95;
          if (wy > h - 1.1) continue;
          const wx = x - w * 0.22 + c * w * 0.44;
          const wm = new THREE.MeshPhongMaterial({
            color: 0x9fd0e8, emissive: 0xffcf7a, emissiveIntensity: 0, specular: 0xffffff, shininess: 140,
          });
          const pane = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.15, 0.1), wm);
          pane.position.set(wx, wy, z + 2.86);
          g.add(pane);
          nightMats.push({ mat: wm, day: new THREE.Color(0x9fd0e8), night: new THREE.Color(0xffd98a) });
          g.add(box(1.16, 0.1, 0.08, MAT(0xf4f1e8), wx, wy + 0.6, z + 2.9));
          g.add(box(1.16, 0.1, 0.08, MAT(0xf4f1e8), wx, wy - 0.6, z + 2.9));
          g.add(box(0.1, 1.2, 0.08, MAT(0xf4f1e8), wx - 0.53, wy, z + 2.9));
          g.add(box(0.1, 1.2, 0.08, MAT(0xf4f1e8), wx + 0.53, wy, z + 2.9));
          // rebord et volets
          g.add(box(1.28, 0.14, 0.24, MAT(0x7a5a3a), wx, wy - 0.56, z + 2.92));
        }
      }
      // porte, auvent rayé, perron
      g.add(box(1.25, 2.35, 0.14, MAT(0x5a4230), x + w * 0.27, 1.17, z + 2.88));
      for (let k = 0; k < 5; k++) {
        g.add(box(w * 0.16, 0.1, 1.5, MAT(k % 2 ? 0xf4f2ec : 0xd94a3d), x - w * 0.32 + k * w * 0.16, 3.05, z + 3.15));
      }
      g.add(box(1.8, 0.18, 1.0, MAT(0xb0a796), x + w * 0.27, 0.1, z + 3.35));
      // enseigne peinte sur la façade : le texte se lit à l'image
      if (i % 2 === 0) {
        const sign = signMesh(SHOP_SIGNS[(i + variant) % SHOP_SIGNS.length], 3.4, 0.85, {
          bg: ["#f7c531", "#e8553f", "#2f9e6a"][i % 3],
          fg: i % 3 === 1 ? "#fff8e0" : "#2a1a08",
        });
        sign.position.set(x, 4.3, z + 2.95);
        g.add(sign);
        signMats.push({ mat: sign.material, c: 0xffffff });
        // potence + lanterne d'enseigne
        g.add(box(0.12, 0.12, 0.9, MAT(0x2a2a30), x - 1.3, 4.9, z + 3.3));
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0x444444 }));
        bulb.position.set(x - 1.3, 4.78, z + 3.7);
        g.add(bulb);
        lampGlobes.push({ mat: bulb.material, c: 0xffe0a0 });
      }
    }
  }

  /* ---------------- bâtiment-clé au bout de la rue ---------------- */
  const keyName = theme.school ? "ÉCOLE" : theme.rich ? "HÔTEL DE VILLE" : "MAIRIE";
  g.add(box(19, 10.5, 7.5, MAT(0xf0e6d2), 0, 5.25, -40));
  g.add(box(20, 0.7, 8.1, MAT(0xd8c9a8), 0, 10.7, -40));
  // fronton triangulaire (prisme à trois faces)
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 10.2, 2.8, 3), MAT(0xe6d6b8));
  ped.rotation.y = Math.PI / 2;
  ped.position.set(0, 12.3, -40);
  g.add(ped);
  const keySign = signMesh(keyName, 10, 2.3, { bg: "#2f5fae", fg: "#f8f2e2" });
  keySign.position.set(0, 8.0, -36.2);
  g.add(keySign);
  for (let i = 0; i < 6; i++) g.add(box(0.62, 6.4, 0.62, MAT(0xf8f0dc), -7.5 + i * 3, 2.7, -36.1));
  g.add(box(3.6, 3.2, 0.24, MAT(0x2f5fae), 0, 1.6, -36.0));
  for (let i = 0; i < 3; i++) g.add(box(9 + i * 1.2, 0.24, 1.2, MAT(0xd8d0c4), 0, 0.12 + i * 0.22, -35.2 + i * 0.5));
  // horloge et drapeaux : le bâtiment se reconnaît de loin
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.16, 20), MAT(0xf8f4ea));
  clock.rotation.x = Math.PI / 2;
  clock.position.set(0, 12.1, -37.6);
  g.add(clock);
  g.add(box(0.09, 0.62, 0.05, MAT(0x1a1622), 0, 12.0, -37.5));
  g.add(box(0.55, 0.09, 0.05, MAT(0x1a1622), 0.2, 12.15, -37.5));
  for (const s of [-1, 1]) {
    g.add(box(0.1, 4.2, 0.1, MAT(0xf2f2f2), s * 8.6, 9.4, -38.5));
    g.add(box(0.06, 1.5, 2.2, MAT(s < 0 ? 0x2f5fae : 0xd94a3d), s * 8.6, 10.4, -39.6));
  }

  /* ---------------- palmiers ---------------- */
  function palm(x, z, s = 1) {
    const p = new THREE.Group();
    p.position.set(x, 0, z);
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.24 - i * 0.014, 0.28 - i * 0.014, 1.15, 10), MAT(0x8a6a3e));
      seg.position.set(Math.sin(i * 0.55) * 0.22, 0.57 + i * 1.06, 0);
      seg.rotation.z = 0.06;
      p.add(seg);
    }
    const top = new THREE.Group();
    top.position.set(Math.sin(2.75) * 0.22, 6.5, 0);
    p.add(top);
    for (let k = 0; k < 9; k++) {
      const arm = new THREE.Group();
      arm.rotation.y = (k / 9) * Math.PI * 2;
      const leaf = box(0.5, 0.14, 2.9, MAT(k % 2 ? 0x2f9e3f : 0x46c052), 0, 0, 1.4);
      leaf.rotation.x = -0.3 - (k % 3) * 0.06;
      arm.add(leaf);
      top.add(arm);
    }
    for (let k = 0; k < 3; k++) {
      const coco = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), MAT(0x7a5a2a));
      coco.position.set(Math.cos(k * 2.1) * 0.4, -0.22, Math.sin(k * 2.1) * 0.4);
      top.add(coco);
    }
    p.scale.setScalar(s);
    return p;
  }
  let pi = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      g.add(palm(side * (5.8 + (i % 2) * 0.5), 1.5 - i * 7.5, 0.95 + rnd(pi++) * 0.25));
    }
  }

  /* ---------------- le terrain de sport, à l'est de la rue ---------------- */
  // Cinquième lieu du monde : une pelouse tondue, deux buts, des arbres. Sans
  // lui, le plan « terrain » tombait sur une étendue d'herbe vide.
  {
    const FX = 24, FZ = 2;
    g.add(box(19, 0.05, 23, MAT(0x63c247), FX, 0.02, FZ));
    const line = MAT(0xf6f6f0);
    g.add(box(19, 0.02, 0.22, line, FX, 0.07, FZ - 11.4));
    g.add(box(19, 0.02, 0.22, line, FX, 0.07, FZ + 11.4));
    g.add(box(0.22, 0.02, 23, line, FX - 9.4, 0.07, FZ));
    g.add(box(0.22, 0.02, 23, line, FX + 9.4, 0.07, FZ));
    g.add(box(0.22, 0.02, 23, line, FX, 0.07, FZ));
    for (const s of [-1, 1]) {
      const gz = FZ + s * 9.6;
      for (const dx of [-2.4, 2.4]) g.add(box(0.18, 2.2, 0.18, MAT(0xf2f2f2), FX + dx, 1.1, gz));
      g.add(box(5.0, 0.18, 0.18, MAT(0xf2f2f2), FX, 2.2, gz));
    }
    for (const [tx, tz] of [[15.5, -9.5], [32.5, -9.5], [15.5, 13.5], [32.5, 13.5], [24, -12.5]]) {
      g.add(box(0.5, 3.2, 0.5, MAT(0x6b4423), tx, 1.6, tz));
      for (let k = 0; k < 3; k++) {
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.5 - k * 0.22, 14, 12), MAT(k % 2 ? 0x2f8f34 : 0x3fae3f));
        crown.position.set(tx, 3.4 + k * 0.6, tz);
        crown.castShadow = true;
        g.add(crown);
      }
    }
  }

  /* ---------------- l'intérieur de la mairie ---------------- */
  // Le seul lieu fermé : une salle avec comptoir, tables, cadres, horloge et
  // fenêtres. La caméra est à l'intérieur, le plafond coupe le ciel.
  {
    const IX = 48, IZ = 4;
    const wallM = MAT(0xe8dcc4);
    const metal = MAT(0x3c4250);
    g.add(box(14, 0.12, 19, MAT(0xb98a5a), IX, 0.06, IZ + 0.5));
    g.add(box(14, 0.26, 19, MAT(0xf2ece0), IX, 4.6, IZ + 0.5));
    g.add(box(14, 4.6, 0.3, wallM, IX, 2.3, IZ - 9));
    for (const s of [-1, 1]) g.add(box(0.3, 4.6, 19, wallM, IX + s * 7, 2.3, IZ + 0.5));
    g.add(box(14, 4.6, 0.3, wallM, IX, 2.3, IZ + 10));
    // comptoir, bocaux, horloge au fond
    g.add(box(6.4, 1.15, 0.9, MAT(0x8a5a34), IX, 0.58, IZ - 8.1));
    g.add(box(6.8, 0.12, 1.1, MAT(0xd9c07a), IX, 1.18, IZ - 8.1));
    for (let k = 0; k < 5; k++) g.add(box(0.5, 0.9, 0.4, MAT([0x2f6b4a, 0xb85a4a, 0x2f5fae, 0xe0c46a, 0x8a5bd6][k]), IX - 2.6 + k * 1.3, 1.7, IZ - 8.35));
    const iClock = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.1, 20), MAT(0xf8f4ea));
    iClock.rotation.x = Math.PI / 2;
    iClock.position.set(IX, 3.4, IZ - 8.3);
    g.add(iClock);
    // deux tables et leurs chaises
    for (const s of [-1, 1]) {
      const tx = IX + s * 3.2, tz = IZ - 2.4;
      g.add(box(2.2, 0.14, 1.3, MAT(0xf2ece0), tx, 0.78, tz));
      for (const [dx, dz] of [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]]) g.add(box(0.12, 0.78, 0.12, metal, tx + dx, 0.39, tz + dz));
      for (const dz of [-1.0, 1.0]) {
        g.add(box(0.5, 0.1, 0.5, MAT(0x8a5a34), tx, 0.45, tz + dz));
        g.add(box(0.5, 0.55, 0.1, MAT(0x8a5a34), tx, 0.72, tz + dz + (dz > 0 ? 0.2 : -0.2)));
      }
    }
    // fenêtres lumineuses sur le mur de gauche + cadres au fond
    for (const wz of [IZ - 4, IZ + 1]) {
      g.add(box(0.12, 2.2, 2.6, new THREE.MeshBasicMaterial({ color: 0xcfe9ff }), IX - 6.9, 2.5, wz));
      g.add(box(0.16, 0.12, 2.8, MAT(0xf8f4ea), IX - 6.86, 3.65, wz));
      g.add(box(0.16, 0.12, 2.8, MAT(0xf8f4ea), IX - 6.86, 1.35, wz));
    }
    for (const [fx, fy] of [[-2.4, 3.0], [0, 3.0], [2.4, 3.0]]) {
      g.add(box(1.5, 1.1, 0.1, MAT(0x2f5fae), IX + fx, fy, IZ - 8.8));
      g.add(box(1.7, 1.3, 0.06, MAT(0xd9c07a), IX + fx, fy, IZ - 8.86));
    }
    // lampe de plafond : la lumière du soleil n'entre pas dans une salle fermée
    const pendant = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.5, 16, 1, true), MAT(0xf2c6a0, { side: THREE.DoubleSide }));
    pendant.position.set(IX, 3.9, IZ - 1);
    g.add(pendant);
    g.add(box(0.08, 0.7, 0.08, metal, IX, 4.3, IZ - 1));
    const roomLight = new THREE.PointLight(0xffe9c8, 26, 26, 2);
    roomLight.position.set(IX, 3.5, IZ - 1);
    g.add(roomLight);
  }

  /* ---------------- mobilier de rue ---------------- */
  for (let z = 4; z >= -30; z -= 5.5) {
    for (const sx of [-1, 1]) {
      g.add(box(0.14, 4.6, 0.14, metal, sx * 5.1, 2.3, z));
      g.add(box(0.52, 0.14, 0.52, metal, sx * 5.1, 4.66, z));
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      globe.position.set(sx * 5.1, 4.84, z);
      g.add(globe);
      lampGlobes.push({ mat: globe.material, c: 0xfff0c0 });
    }
  }
  // bancs, poubelles, bacs à plantes, borne à incendie
  for (const [x, z] of [[-5.4, -2.4], [5.4, -12.4], [-5.4, -22.4]]) {
    g.add(box(1.5, 0.12, 0.5, MAT(0x8a5a34), x, 0.58, z));
    g.add(box(1.5, 0.5, 0.1, MAT(0x8a5a34), x, 0.86, z - 0.22));
    for (const d of [-0.55, 0.55]) g.add(box(0.12, 0.56, 0.4, metal, x + d, 0.28, z));
  }
  for (const [x, z] of [[5.6, 4.2], [-5.6, -16.4], [5.6, -26.4]]) {
    g.add(box(0.44, 0.78, 0.44, MAT(0x2f6b4a), x, 0.39, z));
    g.add(box(0.52, 0.08, 0.52, MAT(0x24513a), x, 0.82, z));
  }
  for (const [x, z, s] of [[-3.4, 6.6, 1], [3.4, 6.6, 1], [-3.9, 12.6, 1.15], [3.9, 12.6, 1.15]]) {
    g.add(box(0.8 * s, 0.5 * s, 0.8 * s, MAT(0xc4633a), x, 0.25 * s, z));
    for (let k = 0; k < 4; k++) {
      const lf = box(0.55 * s, 0.34 * s, 0.55 * s, MAT(0x2f9e3f), x + (k % 2 ? 0.16 : -0.16) * s, 0.55 * s + k * 0.18 * s, z + (k > 1 ? 0.12 : -0.12) * s);
      lf.rotation.y = k * 0.7;
      g.add(lf);
    }
  }
  g.add(box(0.5, 0.9, 0.5, MAT(0xd4382c), -4.6, 0.45, 2.2));
  g.add(box(0.6, 0.16, 0.6, MAT(0xb02a20), -4.6, 0.92, 2.2));

  /* ---------------- étals de marché : le premier plan est habité ---------------- */
  for (const sx of [-1, 1]) {
    const st = new THREE.Group();
    st.position.set(sx * 7.0, 0, 5.2);
    st.add(box(3.4, 1.0, 1.7, MAT(0x8a5a34), 0, 0.5, 0));
    for (let k = 0; k < 4; k++) st.add(box(0.86, 0.12, 1.8, MAT(k % 2 ? 0xf6f2e8 : 0xd94a3d), -1.28 + k * 0.85, 1.06, 0));
    for (const s2 of [-1, 1]) st.add(box(0.1, 2.5, 0.1, metal, s2 * 1.55, 1.25, 0.75));
    st.add(box(3.5, 0.16, 2.0, MAT(0x2f8f5a), 0, 2.5, 0));
    for (let k = 0; k < 12; k++) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.12 + rnd(k) * 0.06, 8, 6), MAT([0xe33b2f, 0xf2a01e, 0x8fd11f][k % 3]));
      fruit.position.set(-1.2 + (k % 6) * 0.46, 1.2, -0.4 + Math.floor(k / 6) * 0.55);
      st.add(fruit);
    }
    g.add(st);
  }

  /* ---------------- panneau d'entrée et guirlandes ---------------- */
  const board = signMesh("DANS CETTE VILLE", 7.2, 1.8, { bg: "#f7c531", fg: "#22160a" });
  board.position.set(-8.6, 3.6, 13.2);
  board.rotation.y = 0.28;
  g.add(board);
  for (const d of [-2.6, 2.6]) g.add(box(0.16, 4.4, 0.16, metal, -8.6 + d * Math.cos(0.28), 2.2, 13.2 - d * Math.sin(0.28)));
  signMats.push({ mat: board.material, c: 0xffffff });

  for (let z = -3; z >= -27; z -= 6) {
    g.add(box(17, 0.05, 0.05, MAT(0x2a2a30), 0, 5.3, z));
    for (let k = 0; k < 17; k++) {
      const x = -8 + k * 1.0;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0x333333 }));
      bulb.position.set(x, 5.15 - Math.sin((k / 16) * Math.PI) * 0.55, z);
      g.add(bulb);
      garlands.push({ mat: bulb.material, c: new THREE.Color([0xffd23f, 0xff6b6b, 0x6bffb0, 0x7ab8ff][k % 4]) });
    }
  }

  /* ---------------- voitures : la rue vit ---------------- */
  const cars = [];
  for (let i = 0; i < 2; i++) {
    const { g: car, wheels } = vehicleMesh("car", [0xd94a3d, 0x2f7ae8][i]);
    car.rotation.y = Math.PI / 2;
    car.position.set(i ? 2.2 : -2.2, 0, -12 - i * 16);
    g.add(car);
    cars.push({ car, wheels, speed: 4.5 + i * 2.5, start: i * 34, axis: "z", lane: i ? 2.2 : -2.2 });
  }

  /* ---------------- accessoires dorés : le monde brille ---------------- */
  // Sept objets en or ou très colorés, un par lieu : coffre du marché, panneau
  // lumineux de la rue, ballon doré du terrain, plaque de la mairie, trophée
  // du bureau, ballons de la place, caisse du vendeur.
  const goldM = new THREE.MeshPhongMaterial({ color: 0xffcf3a, emissive: 0x6a4400, emissiveIntensity: 0.45, specular: 0xffffff, shininess: 130 });
  const glowMat2 = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const chest = new THREE.Group();
  chest.add(box(1.5, 0.95, 0.95, goldM, 0, 0.48, 0));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.5, 12, 1, false, 0, Math.PI), goldM);
  lid.rotation.z = Math.PI / 2;
  lid.position.set(0, 0.95, 0);
  chest.add(lid);
  chest.add(box(0.22, 0.24, 0.1, MAT(0x8a5a34), 0, 0.55, 0.5));
  chest.position.set(7.4, 0, 12.2);
  chest.rotation.y = -0.35;
  g.add(chest);
  // panneau lumineux de la rue
  g.add(box(2.4, 1.0, 0.16, glowMat2, 8.2, 4.3, 1.4));
  g.add(box(2.6, 1.2, 0.1, MAT(0x2a2a30), 8.2, 4.3, 1.3));
  // ballon doré sur le terrain
  const goldBall = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), goldM);
  goldBall.position.set(24.6, 0.55, 6.4);
  goldBall.castShadow = true;
  g.add(goldBall);
  // plaque dorée de la mairie
  g.add(box(5.2, 0.9, 0.12, goldM, 0, 3.3, -35.85));
  // trophée du bureau
  const cup = new THREE.Group();
  cup.add(box(0.6, 0.12, 0.6, goldM, 0, 0.06, 0));
  cup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 12), goldM));
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.2, 0.55, 14, 1, true), goldM);
  bowl.position.y = 0.8;
  cup.add(bowl);
  cup.position.set(49.4, 1.24, -4.0);
  g.add(cup);
  // ballons colorés de la place
  for (let b = 0; b < 3; b++) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), MAT([0xff4d6d, 0x3ddc84, 0x4da3ff][b]));
    ball.position.set(14.8 + b * 0.5, 2.9 + (b % 2) * 0.35, 8.0);
    g.add(ball);
    g.add(box(0.04, 1.5, 0.04, MAT(0xf2f2f2), 14.8 + b * 0.5, 2.1 + (b % 2) * 0.35, 8.0));
  }
  // caisse dorée du vendeur, sur la place
  g.add(box(1.1, 0.8, 0.9, goldM, -7.2, 0.4, 9.4));
  g.add(box(1.16, 0.1, 0.96, MAT(0x8a5a34), -7.2, 0.84, 9.4));

  g.userData.nightMats = nightMats;
  g.userData.garlands = garlands;
  g.userData.lampGlobes = lampGlobes;
  g.userData.signMats = signMats;
  g.userData.cars = cars;
  return g;
}

const SET_BUILDERS = {
  pharmacy: buildPharmacy,
  stairs: buildStairs,
  station: buildStation,
  postoffice: buildPostOffice,
  market: buildMarket,
  rooftop: buildRooftop,
  basement: buildBasement,
  workshop: buildWorkshop,
  cinema: buildCinema,
  pool: buildPool,
  museum: buildMuseum,
  townhall: buildTownhall,
  landing: buildLanding,
  attic: buildAttic,
  laundry: buildLaundry,
  garage: buildGarage,
  shopfront: buildShopFront,
  bedroom: buildRoom,
  hallway: buildHallway,
  kitchen: buildKitchen,
  street: buildStreet,
  classroom: buildClassroom,
  bathroom: buildBathroom,
  forest: buildForest,
  elevator: buildElevator,
  bakery: buildBakery,
  shop: buildShop,
  restaurant: buildRestaurant,
  hospital: buildHospital,
  office: buildOffice,
  park: buildPark,
  cour_ecole: buildCourEcole,
  bus: buildBus,
  library: buildLibrary,
  gym: buildGym,
  world: buildWorld,
};

/* ======================================================================
   Mise en scène
   ====================================================================== */

const KIND_BY_MOOD = ["wide", "medium", "two", "close", "track"];
const CAM_MOVES = ["pushIn", "panRight", "pullOut", "panLeft", "drift", "pushIn"];

/*
 * Un seul monde, mais six lieux filmés : la rue, la place du marché, le
 * terrain de sport, le bâtiment-clé (la mairie), l'intérieur de la mairie et
 * la vue aérienne de la ville. Le lieu change toutes les deux scènes, comme
 * les références qui passent d'un coin de rue à la place sans changer de
 * ville. Le personnage et la caméra se déplacent ensemble dans le décor.
 */
// Série 30 : l'expression vient de emotionDeScene(scene) (verbe + émotion de
// la phrase), plus d'un cycle d'humeur par numéro de scène.

/** Combien de fois l'objet est nommé : « sept clés » en montre sept. */
function propCount(scene) {
  const t = String(scene?.narration || "").toLowerCase();
  const MOTS = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9 };
  for (const [w, n] of Object.entries(MOTS)) if (new RegExp(`\\b${w}\\b`).test(t)) return n;
  const d = t.match(/\b([2-9])\b/);
  return d ? Number(d[1]) : 1;
}

const PLACES = {
  street: { x: 0, z: 0, label: "rue" },
  square: { x: 0, z: 9.6, label: "place" },
  field: { x: 24, z: 2, label: "terrain" },
  hall: { x: 0, z: -31, label: "mairie" },
  interior: { x: 48, z: 4, label: "intérieur" },
  aerial: { x: 0, z: 2, label: "vue aérienne" },
};
const PLACE_ORDER = ["street", "square", "field", "hall", "interior", "aerial"];

/**
 * Heure déclarée par le plan → position dans la journée du moteur.
 * L'heure d'une scène ne suit plus la durée du film : « deux heures du matin »
 * sort de nuit, « le matin » sort en plein jour. Sans heure dans le plan, on
 * garde la journée qui défile (comportement d'avant).
 */
const HEURE_PHASE = {
  nuit: 0.95,
  soir: 0.65,
  crepuscule: 0.65,
  jour: 0.3,
  matin: 0.3,
  midi: 0.3,
  apresmidi: 0.34,
  aube: 0.15,
  petitmatin: 0.15,
};
function heurePhase(scene) {
  const key = String(scene?.heure || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]/g, "");
  return Object.prototype.hasOwnProperty.call(HEURE_PHASE, key) ? HEURE_PHASE[key] : null;
}

/**
 * Lieu d'une scène : les six lieux se partagent l'histoire à parts égales,
 * dans l'ordre rue → place → terrain → mairie → intérieur → aérien. Une
 * histoire de 12 scènes change donc de lieu toutes les 2 scènes, une histoire
 * de 13 toutes les 2 ou 3 : les six lieux sont toujours filmés.
 */
function placeAt(idx, total) {
  const n = Math.max(1, total || 1);
  const i = Math.min(PLACE_ORDER.length - 1, Math.floor((idx * PLACE_ORDER.length) / n));
  return PLACE_ORDER[i];
}

/* Angles impossibles dans un lieu fermé : pas de plongée à travers le
   plafond, pas d'aérien au milieu du salon. */
const OUTDOOR_ONLY = new Set(["aerial", "city", "top", "crowd"]);

function planShot(scene, i, seed, total) {
  const mood = scene.mood || "neutral";
  let kind;
  if (i === 0) kind = "close";
  else if (mood === "shock") kind = i % 3 === 2 ? "medium" : "close";
  else if (mood === "happy") kind = "two";
  else kind = KIND_BY_MOOD[(i * 3 + seed) % KIND_BY_MOOD.length];
  // un insert ne vaut que si un objet précis est réellement modélisé et montré
  if (kind === "insert" && !sceneProp(scene)) kind = "medium";
  if (i === total - 1) kind = "two";
  return { kind, cam: CAM_MOVES[(i + seed * 3) % CAM_MOVES.length], shake: mood === "shock" ? 1 : 0, seed: seed + i * 13 };
}

/* Découpage en plans de ~2 s : le rythme des références (1 à 2,3 s/plan). */
const PLAN_SECONDS = 2.1;
// rythme mesuré sur les références : des plans de 1,2 à 3,3 s, jamais tous pareils
const PLAN_TARGETS = [1.25, 1.7, 2.3, 3.3];
const PLAN_KINDS = ["medium", "close", "wide", "track", "two", "insert"];

/* Série 21 : plans d'une scène à deux personnages nommés en intérieur.
   Un personnage par plan (le sujet du verbe puis l'autre en réaction), coupes
   sèches, plans ≥ 1,5 s. Le deux-plans ne sert qu'à l'accueil (entrée), à
   l'échange de l'objet et à la chute (dernière scène). */
function plansDeuxInterieur(cur, idx, total, sceneCast, opts) {
  // Durée réelle de la scène à l'écran (jusqu'au début de la suivante) :
  // chaque plan garde au moins 1,5 s, sans plan final raccourci par le gap.
  const dur = Math.max(0.8, opts?.dur || cur?.dur || 3);
  let n = Math.max(1, Math.round(dur / 2.2));
  while (n > 1 && dur / n < 1.5) n--;
  while (dur / (n + 1) >= 1.5 && dur / n > 3.6) n++;
  const sujet = sujetDeScene(cur, { heros: sceneCast.heros, secondaire: sceneCast.secondaire });
  const focusSujet = sujet === "secondaire" ? "secondaire" : "heros";
  const list = [];
  if (opts?.porteSurZoe) {
    // accueil : le deux-plans montre l'arrivée, puis on alterne sur chacun.
    // Trois plans minimum (accueil, Zoé, Léo) : le temps en plan à un
    // personnage tient la cible de 60 %.
    if (dur / Math.max(3, n) >= 1.5) n = Math.max(3, n);
    list.push({ kind: "wide", focus: "" });
    let f = focusSujet;
    for (let i = 1; i < Math.max(2, n); i++) { list.push({ kind: "medium", focus: f }); f = f === "heros" ? "secondaire" : "heros"; }
  } else if (opts?.sortieCouloir) {
    // sortie : jamais l'un derrière l'autre → Zoé seule d'abord, puis Léo seul.
    if (n <= 2) list.push({ kind: "medium", focus: "secondaire" }, { kind: "medium", focus: "heros" });
    else {
      let f = "secondaire";
      for (let i = 0; i < n; i++) { list.push({ kind: "medium", focus: f }); f = f === "heros" ? "secondaire" : "heros"; }
    }
  } else {
    // Série 23 : un personnage par plan, y compris pour un échange ou la
    // chute. Plus de deux-plans : le sujet du verbe puis l'autre en réaction,
    // en plans moyens et coupes sèches.
    let f = focusSujet;
    for (let i = 0; i < n; i++) { list.push({ kind: "medium", focus: f }); f = f === "heros" ? "secondaire" : "heros"; }
  }
  return { count: list.length, dur: dur / list.length, list };
}

/* Série 22 : plans d'une scène extérieure avec plusieurs personnages nommés.
   Un personnage par plan, plan moyen, décor de fond visible, caméra fixe.
   Plus de personnages minuscules dans un plan large : chacun a son plan. */
function plansSoloExterieur(cur, idx, total, sceneCast, opts) {
  const dur = Math.max(0.8, opts?.dur || cur?.dur || 3);
  let n = Math.max(1, Math.round(dur / 2.2));
  while (n > 1 && dur / n < 1.5) n--;
  while (dur / (n + 1) >= 1.5 && dur / n > 3.6) n++;
  const roles = ["heros", "secondaire", "central"].filter((r) => !!sceneCast?.[r]);
  if (!roles.length) return null;
  const noms = {
    heros: sceneCast.heros?.nom || "",
    secondaire: sceneCast.secondaire?.nom || "",
    central: sceneCast.central?.nom || "",
  };
  const nar = String(cur?.narration || "").toLowerCase();
  let principal = "";
  let best = 1e9;
  for (const r of roles) {
    const nom = String(noms[r] || "").toLowerCase();
    const pos = nom ? nar.indexOf(nom) : -1;
    if (pos >= 0 && pos < best) { best = pos; principal = r; }
  }
  if (!principal) {
    const sujet = sujetDeScene(cur, { heros: sceneCast.heros, secondaire: sceneCast.secondaire });
    principal = roles.includes(sujet) ? sujet : roles[0];
  }
  const ordre = [principal, ...roles.filter((r) => r !== principal)];
  const list = [];
  for (let i = 0; i < n; i++) list.push({ kind: "medium", focus: ordre[i % ordre.length] });
  return { count: list.length, dur: dur / list.length, list };
}

function planShotAt(scene, idx, pi, count, seed, total, hasGuest = false, setId = "", placeId = "street") {
  const mood = scene.mood || "neutral";
  // Le monde unique ne change plus de décor : c'est la caméra qui change.
  // Une bague d'angles tourne d'une scène à l'autre, avec au moins un plan
  // large ou aérien par scène pour situer le lieu.
  if (setId === "world") {
    const RING = ["walk", "wide", "crowd", "medium", "face", "top", "track", "wide", "aerial"];
    let kind;
    if (hasGuest && count >= 2 && pi === Math.max(1, Math.floor(count / 2))) kind = "guest";
    else if (hasGuest && count === 1) kind = "two";
    else if (count >= 3 && pi === 1) kind = ["wide", "crowd", "aerial"][idx % 3];
    else if (count >= 4 && pi === 2) kind = "aerial";
    else kind = RING[(idx * 3 + pi * 2 + seed) % RING.length];
    if (kind === "insert" && !sceneProp(scene)) kind = "medium";
    // l'accessoire nommé a droit à son plan, mais jamais en insert dehors :
    // la caméra reculée entrait dans les haies du terrain et le héros passait
    // derrière le décor (deux plans vides à 13,3 s et 15,9 s). Un plan moyen
    // montre l'objet ET le personnage en action.
    if (sceneProp(scene) && count >= 2 && pi === count - 1) kind = "medium";
    // le lieu contraint les angles : en intérieur, on reste dans la pièce ;
    // en aérien, toute la scène est vue du ciel.
    // en intérieur : ni plongée à travers le plafond, ni insert d'objet (les
    // accessoires sont trop rustiques pour un gros plan dans une pièce)
    if (placeId === "interior" && (OUTDOOR_ONLY.has(kind) || kind === "insert")) kind = pi % 2 ? "face" : "medium";
    // en aérien, on alterne ciel et ville vue de haut — et on décale d'une
    // scène à l'autre : deux scènes d'affilée donnaient 5 s de la même image.
    if (placeId === "aerial") kind = (pi + idx) % 2 ? "city" : "aerial";
    return { kind, cam: CAM_MOVES[(idx + pi * 3 + seed) % CAM_MOVES.length], shake: mood === "shock" ? 1 : 0, seed: seed + idx * 13 + pi * 29, index: pi, count };
  }
  const INDOOR = isIndoorSet(setId);
  let kind;
  // Le premier plan d'une scène situe le lieu, en plan large. Plus de vue
  // aérienne : dans la même phrase, la coupe d'un gros plan vers le ciel
  // faisait croire qu'une autre histoire commençait.
  if (pi === 0 && count >= 2) kind = "wide";
  else if (idx === 0 && pi === 0 && !hasGuest) kind = "close";
  // le personnage dont parle la scène a droit à son plan
  else if (hasGuest && count >= 2 && pi === Math.max(1, Math.floor(count / 2))) kind = "guest";
  else if (hasGuest && count === 1) kind = "two";
  // au moins un plan large par scène : on voit le lieu, comme dans les
  // références. La vue de la ville entière est supprimée : elle changeait de
  // maisons et de palette au milieu d'une scène de rue.
  else if (pi === 1 && count >= 2) kind = "wide";
  // troisième plan : un suivi en marche dedans, une plongée dehors. Le héros
  // traverse alors le décor au lieu de poser devant la caméra.
  else if (count >= 3 && pi === 2) kind = INDOOR ? "track" : "top";
  else if (mood === "shock") kind = pi % 2 ? "close" : "medium";
  else if (mood === "happy" && pi === count - 1 && count > 1) kind = "two";
  else kind = PLAN_KINDS[(idx * 3 + pi * 2 + seed) % PLAN_KINDS.length];
  // un insert ne vaut que si un objet précis est réellement modélisé et montré
  if (kind === "insert" && !sceneProp(scene)) kind = "medium";
  // Trop de gros plans de face : un gros plan sur deux devient un plan moyen.
  if (kind === "close" && idx % 2 === 1) kind = "medium";
  if (kind === "two" && pi === 0) kind = "wide";
  if (kind !== "guest" && kind !== "city" && idx === total - 1 && pi === count - 1) kind = "two";
  // un décor fermé ne se filme pas du ciel : couloir, cuisine, classe, bus…
  if (INDOOR && OUTDOOR_ONLY.has(kind)) kind = pi % 2 ? "medium" : "close";
  // la scène nomme un objet précis (le carnet, la plaque, le miroir…) : on le
  // montre au moins une fois, en plan serré sur lui, même si le plan tombait
  // sur un gros plan du personnage. Dans un décor fermé, un plan moyen montre
  // l'objet ET le héros sans entrer dans le mur.
  // Le premier plan de la scène reste large (il situe le lieu) : l'objet nommé
  // passe au plan suivant.
  if (sceneProp(scene)) {
    const at = count >= 2 ? 1 : 0;
    if (pi === at) kind = INDOOR ? "medium" : "insert";
  }
  return { kind, cam: CAM_MOVES[(idx + pi * 3 + seed) % CAM_MOVES.length], shake: mood === "shock" ? 1 : 0, seed: seed + idx * 13 + pi * 29, index: pi, count };
}

// aucun plan de plus de 3,2 s : la référence coupe avant que la pose ne tienne
const MAX_PLAN = 3.2;

function plansOfScene(scene, seed, total, idx = 0) {
  const dur = scene?.dur || 3;
  const target = PLAN_TARGETS[(seed + idx * 7 + 2) % PLAN_TARGETS.length];
  let count = Math.max(1, Math.min(6, Math.round(dur / target)));
  while (dur / count > MAX_PLAN && count < 8) count++;
  const each = dur / count;
  return { count, dur: each, at: (local) => Math.min(count - 1, Math.max(0, Math.floor(local / each))) };
}

function wordSchedule(narration, dur) {
  const ws = (narration || "").split(/\s+/).filter(Boolean);
  const weights = ws.map((w) => w.length + 1 + (/[,.;:!?…]$/.test(w) ? 4 : 0));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return ws.map((w, i) => {
    const start = (acc / total) * dur;
    acc += weights[i];
    return { w, start, end: (acc / total) * dur };
  });
}

/** L'âge du héros d'après l'histoire : une histoire d'école a un enfant. */
function storyAge(video) {
  const hay = `${video?.title || ""} ${video?.hook || ""} ${(video?.scenes || []).map((s) => s.narration || "").join(" ")}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/\b(lycee|adolescent|adolescente|ado|teen|teenager|college)\b/.test(hay)) return 14;
  if (/\b(ecole|classe|prof|devoir|cartable|recre|cantine|eleve|school|class|teacher|homework|bully|harceleur|anniversaire)\b/.test(hay)) return 10;
  return 27;
}

/**
 * La ville se construit d'après l'histoire : une école remplace les maisons du
 * milieu, un quartier riche a des villas et une fontaine, une histoire de neige
 * couvre les toits, une fête accroche des fanions, etc.
 */
function cityTheme(video) {
  const hay = `${video?.title || ""} ${video?.hook || ""} ${(video?.scenes || [])
    .map((s) => `${s.narration || ""} ${s.text || ""}`)
    .join(" ")}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const has = (re) => re.test(hay);
  return {
    snow: has(/\b(neige|neigeux|enneige|hiver|noel|sapin|gel|glace|froid|bonhomme de neige)\b/),
    rich: has(/\b(riche|richesse|manoir|villa|luxe|chateau|fortune|milliardaire|princesse|prince|roi|reine)\b/),
    poor: has(/\b(pauvre|pauvrete|ruelle|bidonville|abandonne|detruit|cassee?|misere)\b/),
    party: has(/\b(fete|anniversaire|carnaval|parade|festival|guirlande|ballon|mariage)\b/),
    school: has(/\b(ecole|college|lycee|classe|prof|eleve|cantine|cartable|examen|recre)\b/),
    night: has(/\b(nuit|minuit|soir|obscur|tenebres)\b/),
  };
}

function mouthAt(sched, local) {
  if (!sched.length || local < 0 || local > sched[sched.length - 1].end + 0.1) return 0;
  for (const w of sched) {
    if (local >= w.start && local < w.end) {
      const p = (local - w.start) / Math.max(0.001, w.end - w.start);
      const vowels = (w.w.match(/[aeiouyàâäéèêëîïôöûü]/gi) || []).length || 1;
      return 0.25 + 0.55 * Math.abs(Math.sin(p * Math.PI * vowels * 1.3));
    }
  }
  return 0;
}

export function createStage3D(W, H, style, video, timeline) {
  const pal = style.palette;
  // le décor urbain dépend de l'histoire (école, neige, quartier riche…)
  const city = cityTheme(video);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // rendu de jour : lumière franche, ombres nettes, couleurs saturées (référence 3D)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // exposition plus basse : les murs clairs ne viraient au blanc et les couleurs
  // restaient saturées comme sur les références
  renderer.toneMappingExposure = 1.04;
  renderer.setClearColor(new THREE.Color(0xcfe7ff), 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe7ff);
  scene.fog = new THREE.Fog(new THREE.Color(0xdcefff), 34, 74);

  // ---- ciel peint : le dégradé change avec l'heure de l'histoire (jour →
  // couchant → nuit étoilée). Une texture redessinée par palier suffit.
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext("2d");
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 24),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(sky);
  const skyHex = (n) => "#" + n.toString(16).padStart(6, "0");
  let skyKey = "";
  function paintSky(top, mid, bot) {
    const key = top + "|" + mid + "|" + bot;
    if (key === skyKey) return;
    skyKey = key;
    const grad = skyCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, skyHex(top));
    grad.addColorStop(0.52, skyHex(mid));
    grad.addColorStop(1, skyHex(bot));
    skyCtx.fillStyle = grad;
    skyCtx.fillRect(0, 0, 4, 256);
    skyTex.needsUpdate = true;
  }

  // ---- étoiles : invisibles le jour, elles s'allument à la nuit tombée
  const starGeo = new THREE.BufferGeometry();
  {
    const pts = [];
    for (let i = 0; i < 520; i++) {
      const th = rnd(i * 3 + 1) * Math.PI * 2;
      const ph = Math.acos(0.1 + rnd(i * 7 + 2) * 0.9);
      const r = 84;
      pts.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);
  // lune et soleil : un disque qui glisse dans le ciel
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 16), sunMat);
  sun.position.set(20, 34, -60);
  scene.add(sun);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.22, fog: false, depthWrite: false });
  const sunGlow = new THREE.Mesh(new THREE.SphereGeometry(6.2, 20, 16), glowMat);
  sunGlow.position.copy(sun.position);
  scene.add(sunGlow);

  const camera = new THREE.PerspectiveCamera(46, W / H, 0.1, 120);
  camera.position.set(0, 2.6, 7);
  camera.lookAt(0, 2.2, 0);

  // moins de lumière ambiante = des couleurs qui restent franches au lieu de laver la scène
  const hemi = new THREE.HemisphereLight(0xd9efff, 0x8aa864, 1.22);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0xffffff, 0.2);
  scene.add(amb);
  const key = new THREE.DirectionalLight(0xfff6e2, 3.2);
  key.position.set(7, 15, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 16;
  key.shadow.camera.bottom = -8;
  key.shadow.bias = -0.0012;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbfe0ff, 0.9);
  fill.position.set(-9, 7, 5);
  scene.add(fill);
  const lamp = new THREE.PointLight(0xffe6c0, 5, 16, 2);
  lamp.position.set(0, 7.4, 0.4);
  scene.add(lamp);
  const rim = new THREE.PointLight(pal.accent, 7, 14, 2);
  rim.position.set(-3.2, 4.4, -5.4);
  scene.add(rim);
  // lumière douce devant le héros : dans une salle sombre (cinéma, bus de nuit,
  // couloir), il apparaissait en silhouette noire. Créée une fois, elle suit le
  // personnage et ne force aucune recompilation de shader.
  const heroLight = new THREE.PointLight(0xfff2e0, 14, 13, 2);
  heroLight.position.set(0, 3.6, 4.4);
  scene.add(heroLight);
  /* ---------------------------------------------------------------------
     Cycle jour/nuit : l'histoire commence en plein jour et se termine en
     nuit étoilée, guirlandes allumées. L'heure suit la progression du film.
     --------------------------------------------------------------------- */
  const TIME = {
    day: { top: 0x0f6fd6, mid: 0x63b8f2, bot: 0xe9f7ff, hemiSky: 0xd9efff, hemiGround: 0x8aa864, hemi: 1.22, keyCol: 0xfff6e2, key: 3.2, amb: 0.2, fog: 0xdcefff, fogNear: 34, fogFar: 96, exp: 1.04, sun: 0xfff6d0, sunY: 34, sunX: 20 },
    // crépuscule : ciel VIOLET saturé, horizon orange, contraste fort (peu
    // d'ambiante, soleil rasant) — plus de brume laiteuse qui délavait tout.
    dusk: { top: 0x3b1566, mid: 0x7d2a8a, bot: 0xff8a45, hemiSky: 0xff9a62, hemiGround: 0x4a3560, hemi: 0.55, keyCol: 0xff8a4a, key: 2.6, amb: 0.1, fog: 0x6a2a72, fogNear: 40, fogFar: 140, exp: 1.02, sun: 0xff6a24, sunY: 7, sunX: 42 },
    night: { top: 0x06021a, mid: 0x1a0a38, bot: 0x2a1250, hemiSky: 0x7a6ad0, hemiGround: 0x2a2440, hemi: 0.42, keyCol: 0xb8c0ff, key: 1.15, amb: 0.1, fog: 0x120a26, fogNear: 36, fogFar: 150, exp: 1.02, sun: 0xdfe8ff, sunY: 30, sunX: -34 },
  };
  const _c1 = new THREE.Color();
  const _c2 = new THREE.Color();
  const mixC = (a, b, k, out) => out.copy(_c1.set(a)).lerp(_c2.set(b), k);
  let timePhase = -1;
  // phase réellement affichée : elle glisse vers l'heure de la scène au lieu
  // de sauter d'un coup à la coupe (une lumière qui saute = une coupe de plus)
  let phaseShown = 0.3;
  let lastDrawT = -1;
  function applyTime(phase) {
    const p = clamp(phase);
    if (Math.abs(p - timePhase) < 0.004) return;
    timePhase = p;
    // 0 → 0,38 plein jour ; crépuscule atteint vers 50 % ; nuit sur le dernier
    // quart, étoiles comprises. C'est le rythme des références.
    let a = TIME.day;
    let b = TIME.day;
    let k = 0;
    if (p <= 0.38) { a = TIME.day; b = TIME.day; k = 0; }
    else if (p <= 0.56) { a = TIME.day; b = TIME.dusk; k = (p - 0.38) / 0.18; }
    else if (p <= 0.74) { a = TIME.dusk; b = TIME.dusk; k = 0; }
    else { a = TIME.dusk; b = TIME.night; k = (p - 0.74) / 0.26; }
    paintSky(
      mixC(a.top, b.top, k, _c1).getHex(),
      mixC(a.mid, b.mid, k, _c1).getHex(),
      mixC(a.bot, b.bot, k, _c1).getHex()
    );
    hemi.color.copy(mixC(a.hemiSky, b.hemiSky, k, _c1));
    hemi.groundColor.copy(mixC(a.hemiGround, b.hemiGround, k, _c1));
    hemi.intensity = lerp(a.hemi, b.hemi, k);
    key.color.copy(mixC(a.keyCol, b.keyCol, k, _c1));
    key.intensity = lerp(a.key, b.key, k);
    amb.intensity = lerp(a.amb, b.amb, k);
    const fogC = mixC(a.fog, b.fog, k, _c1);
    scene.background = fogC.clone();
    scene.fog.color.copy(fogC);
    scene.fog.near = lerp(a.fogNear, b.fogNear, k);
    scene.fog.far = lerp(a.fogFar, b.fogFar, k);
    renderer.setClearColor(fogC, 1);
    renderer.toneMappingExposure = lerp(a.exp, b.exp, k);
    // le soleil descend et rougit, la lune prend sa place
    sunMat.color.copy(mixC(a.sun, b.sun, k, _c1));
    glowMat.color.copy(sunMat.color);
    sun.position.y = lerp(a.sunY, b.sunY, k);
    sun.position.x = lerp(a.sunX, b.sunX, k);
    sunGlow.position.copy(sun.position);
    // étoiles : 0 le jour, pleines sur le dernier cinquième
    const nf = clamp((p - 0.78) / 0.18);
    starMat.opacity = nf;
    stars.visible = nf > 0.02;
    // fenêtres, enseignes et guirlandes s'allument ensemble
    const world = sets.get("world");
    if (world?.userData) {
      for (const it of world.userData.nightMats || []) {
        it.mat.emissive.copy(it.night);
        it.mat.emissiveIntensity = nf * 0.95;
        it.mat.color.copy(it.day).lerp(it.night, nf * 0.35);
      }
      for (const it of world.userData.garlands || []) {
        it.mat.color.copy(it.c).multiplyScalar(0.25 + nf * 0.95);
      }
      for (const it of world.userData.lampGlobes || []) {
        it.mat.color.set(it.c).multiplyScalar(0.35 + nf * 1.1);
      }
      for (const it of world.userData.signMats || []) {
        it.mat.color.set(it.c).multiplyScalar(0.72 + nf * 0.5);
      }
    }
    // Un intérieur reste lisible la nuit : la lampe et les murs ne s'éteignent
    // pas, sinon la chambre devenait une boîte noire au dernier tiers.
    if (currentIndoor) {
      // Une pièce la nuit reste lisible, mais elle ne doit plus être aussi
      // claire qu'à midi : « deux heures du matin » sortait en plein jour.
      // On garde un plancher, plus bas quand la nuit tombe.
      const dark = clamp((p - 0.55) / 0.3);
      hemi.intensity = Math.max(hemi.intensity, 0.95) * lerp(1, 0.45, dark);
      key.intensity = Math.max(key.intensity, 2.6) * lerp(1, 0.4, dark);
      amb.intensity = Math.max(amb.intensity, 0.24) * lerp(1, 0.5, dark);
      // l'exposition plafonne au lieu de monter : une pièce de nuit ne
      // s'éclaire pas comme un plateau de midi
      const cap = lerp(1.12, 0.8, dark);
      if (renderer.toneMappingExposure < 1.12) renderer.toneMappingExposure = 1.12;
      renderer.toneMappingExposure = Math.min(renderer.toneMappingExposure, cap);
      // Les LAMPES du décor s'éteignent en partie : c'est elles qui gardaient
      // la pièce claire à deux heures du matin. On garde un dixième de leur
      // intensité, pour qu'une seule source chaude éclaire encore la scène.
      const setG = sets.get(currentSet);
      if (setG) {
        if (!setG.userData.lampBase) {
          const list = [];
          setG.traverse((o) => {
            if (o.isPointLight) list.push({ l: o, base: o.intensity });
          });
          setG.userData.lampBase = list;
        }
        for (const it of setG.userData.lampBase) {
          it.l.intensity = it.base * lerp(1, 0.1, dark);
        }
      }
    }
  }
  // première lumière : plein jour saturé
  paintSky(TIME.day.top, TIME.day.mid, TIME.day.bot);

  // ---- foule : quelques figurants en blocs pour les plans larges de rue
  const crowdGroup = new THREE.Group();
  crowdGroup.visible = false;
  scene.add(crowdGroup);
  const crowd = [];
  // figurants : violet, vert, rouge, bleu, rose… jamais l'orange vif du héros
  // et jamais un gris qui se confond avec la rue.
  // Série 30 : le jaune du 3e figurant remplacé par un bleu pervenche — il
  // ressemblait trop au haut jaune de Noé et brouillait l'identification du héros.
  const CROWD_SHIRTS = [0xd94a3d, 0x27a89a, 0x6f8fe8, 0x8a5bd6, 0x3f7ae8, 0xd94a78, 0x00b86b, 0xc426c4, 0x1ec8e0, 0x7fd41f, 0xf07a9a, 0x5b3df0];
  const CROWD_HAIR = ["#3a2a22", "#241c18", "#c9a44a", "#8a4a2a"];
  // trois files de trottoir, deux figurants par file, toujours séparés d'une demi-
  // boucle : deux figurants ne peuvent plus se traverser ni se rentrer dedans
  // les figurants marchent derrière le personnage, jamais à son épaule
  // 14 figurants colorés, répartis sur quatre files : les plans larges et
  // l'aérien sont habités, jamais une rue vide.
  const CROWD_LANES = [-1.9, -2.6, -3.3, -4.1];
  const CROWD_SPAN = 26;
  function buildCrowd() {
    if (crowd.length) return;
    for (let i = 0; i < 14; i++) {
      const lane = i % 4;
      const slot = Math.floor(i / 4);
      const dir = lane % 2 ? -1 : 1;
      const speed = 0.52 + rnd(lane + 21) * 0.34;
      const base = -11 + ((lane * 2.6 + slot * (CROWD_SPAN / 3) + rnd(lane + 11) * 1.4) % CROWD_SPAN);
      const c = makeCharacter(pal, i + 2, {
        shirt: "#" + CROWD_SHIRTS[i % CROWD_SHIRTS.length].toString(16).padStart(6, "0"),
        hair: CROWD_HAIR[i % CROWD_HAIR.length],
        sex: i % 2 ? "f" : "m",
        age: 12 + (i % 6) * 8,
        skin: SKINS[(i * 3 + 2) % SKINS.length],
      });
      c.root.scale.setScalar(0.94 + rnd(i) * 0.08);
      c.root.position.set(base, 0, CROWD_LANES[lane]);
      c.root.rotation.y = dir > 0 ? 1.15 : -1.15;
      crowdGroup.add(c.root);
      crowd.push({ c, ph: rnd(i + 7) * 6, base, z: CROWD_LANES[lane], dir, speed });
    }
  }

  // ---- décors : un lieu différent selon ce que raconte la scène
  const setHolder = new THREE.Group();
  scene.add(setHolder);
  const sets = new Map();
  let currentSet = "";
  // un intérieur ne s'éteint pas la nuit (voir applyTime)
  let currentIndoor = false;
  /**
   * Habillage de premier plan : les références ne montrent jamais un fond vide
   * derrière le personnage. On pose donc, devant le décor, une lampe, un banc,
   * des bacs à plantes, un panneau… qui remplissent le cadre et donnent du relief.
   */
  function dressSet(group, id, seed) {
    if (group.userData.dressed) return;
    group.userData.dressed = true;
    // la cabine d'ascenseur n'a aucun meuble : ni lampe, ni commode, ni table
    if (id === "elevator" || id === "hallway") return;
    // la cour d'école a déjà tout son mobilier (banc, arbre, portail) : pas de
    // table ni de commode d'intérieur.
    if (id === "cour_ecole") return;
    const g = new THREE.Group();
    const wood = MAT(0x8a5a34);
    const metal = MAT(0x3c4250);
    const leaf = MAT(0x2f9e3f);
    const pot = MAT(0xc4633a);
    // Chaque meuble porte son nom : la liste des objets masqués le lire.
    const ajoute = (nom, ...meshes) => { for (const m of meshes) { if (m && !m.name) m.name = nom; g.add(m); } };
    const outdoor = id === "street" || id === "shopfront" || id === "park" || id === "forest";

    if (outdoor) {
      // lampadaires, banc, poubelle, bacs à plantes : la rue est meublée, mais
      // toujours en retrait (z ≤ -2,6) et sur les côtés, sinon ils masquaient
      // le personnage au lieu de l'accompagner.
      // Lampadaires franchement sur les côtés : à 2,6 du centre, ils passaient
      // dans l'épaule du héros sur les plans larges.
      for (const [x, z] of [[-4.2, -1.8], [4.1, -2.1]]) {
        ajoute("lampadaire", box(0.14, 4.2, 0.14, metal, x, 2.1, z), box(0.5, 0.14, 0.5, metal, x, 4.24, z));
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), new THREE.MeshBasicMaterial({ color: 0xfff2c4 }));
        globe.position.set(x, 4.4, z);
        ajoute("lampadaire", globe);
      }
      // banc (plus bas et plus loin : il ne barrait plus le cadre)
      ajoute("banc", box(1.25, 0.1, 0.42, wood, -2.7, 0.52, -3.6), box(1.25, 0.42, 0.08, wood, -2.7, 0.8, -3.78));
      for (const dx of [-0.48, 0.48]) ajoute("banc", box(0.1, 0.5, 0.36, metal, -2.7 + dx, 0.25, -3.6));
      // poubelle
      ajoute("poubelle", box(0.38, 0.66, 0.38, MAT(0x2f6b4a), 4.2, 0.33, -2.2), box(0.44, 0.07, 0.44, MAT(0x24513a), 4.2, 0.7, -2.2));
      // bacs à plantes + buissons en retrait
      for (const [x, z, s] of [[-3.7, -2.5, 1], [3.6, -2.4, 0.85], [-4.4, -3.9, 1.2]]) {
        g.add(box(0.6 * s, 0.4 * s, 0.6 * s, pot, x, 0.2 * s, z));
        for (let k = 0; k < 4; k++) {
          const lf = box(0.46 * s, 0.3 * s, 0.46 * s, leaf, x + (k % 2 ? 0.14 : -0.14) * s, 0.45 * s + k * 0.14 * s, z + (k > 1 ? 0.1 : -0.1) * s);
          lf.rotation.y = k * 0.7;
          g.add(lf);
        }
      }
      // arbre et haie : de la profondeur derrière le sujet
      g.add(box(0.34, 2.4, 0.34, wood, 5.0, 1.2, -4.6));
      for (let k = 0; k < 3; k++) {
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.1 - k * 0.16, 14, 12), leaf);
        crown.position.set(5.0, 2.9 + k * 0.55, -4.6);
        crown.castShadow = true;
        g.add(crown);
      }
      g.add(box(3.2, 0.9, 0.7, MAT(0x2a7a3c), -3.6, 0.45, -4.4));
      // panneau / affiche de trottoir, à côté et non devant
      g.add(box(0.08, 1.0, 0.08, metal, 3.7, 0.5, -2.4));
      g.add(box(0.8, 0.6, 0.07, MAT(0xf2c531), 3.7, 1.2, -2.4));
      g.add(box(0.8, 0.6, 0.07, MAT(0xffffff), 3.7, 1.2, -2.46));
    } else {
      // intérieur : lampadaire, plante, commode, cadres près du sujet
      const lampBase = new THREE.Vector3(-2.0, 0, -1.15);
      ajoute("lampe", box(0.5, 0.1, 0.5, metal, lampBase.x, 0.05, lampBase.z), box(0.1, 2.1, 0.1, metal, lampBase.x, 1.1, lampBase.z));
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.56, 16, 1, true), MAT(0xf2c6a0, { side: THREE.DoubleSide }));
      shade.position.set(lampBase.x, 2.2, lampBase.z);
      shade.castShadow = true;
      ajoute("lampe", shade);
      // plante haute
      ajoute("plante", box(0.7, 0.56, 0.7, pot, 2.05, 0.28, -1.25));
      for (let k = 0; k < 6; k++) {
        const lf = box(0.14, 1.5, 0.14, leaf, 2.05 + (k - 2.5) * 0.12, 1.15, -1.25);
        lf.rotation.z = (k - 2.5) * 0.2;
        ajoute("plante", lf);
      }
      // commode basse derrière le personnage
      ajoute("commode", box(1.8, 0.9, 0.5, MAT(0x8a5a34), -0.1, 0.45, -1.5));
      for (let k = 0; k < 3; k++) ajoute("commode", box(0.5, 0.06, 0.06, MAT(0xd9c07a), 0, 0.7 - k * 0.24, -1.24));
      // Table et chaises sur le côté : un intérieur habité même en plan large.
      // Tout est posé au sol (pieds jusqu'à 0), rien ne flotte, et rien ne
      // passe devant le héros qui reste au centre.
      const tx = 2.55;
      const tz = 0.55;
      ajoute("table", box(1.3, 0.1, 0.9, wood, tx, 0.86, tz));
      for (const [dx, dz] of [[-0.52, -0.32], [0.52, -0.32], [-0.52, 0.32], [0.52, 0.32]]) {
        ajoute("table", box(0.09, 0.82, 0.09, MAT(0x6b4425), tx + dx, 0.41, tz + dz));
      }
      for (const cx of [tx - 0.95, tx + 0.95]) {
        ajoute("chaise", box(0.64, 0.09, 0.64, MAT(0xb07a48), cx, 0.47, tz));
        ajoute("chaise", box(0.64, 0.66, 0.09, MAT(0xb07a48), cx, 0.83, tz - 0.3));
        for (const [dx, dz] of [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]]) {
          ajoute("chaise", box(0.07, 0.45, 0.07, MAT(0x6b4425), cx + dx, 0.23, tz + dz));
        }
      }
      // une petite lampe sur la table : la pièce ne s'arrête pas au mur
      ajoute("lampe", box(0.18, 0.3, 0.18, MAT(0xf2c6a0), tx - 0.3, 1.06, tz + 0.1));
    }

    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    group.add(g);
  }

  function applySet(id) {
    if (!id || id === currentSet) return;
    currentSet = id;
    currentIndoor = isIndoorSet(id);
    for (const [key, group] of sets) group.visible = key === id;
    if (!sets.has(id)) {
      // la graine de la vidéo colore le décor : deux vidéos de rue ne se
      // ressemblent plus (maisons, murs, meubles différents).
      const build = SET_BUILDERS[id] || buildRoom;
      const group = build(pal, seedBase, city);
      fermerPiece(group, id);
      dressSet(group, id, seedBase);
      // Noms lisibles : le plancher s'appelle « sol » (la règle de masquage ne
      // cache jamais le sol), et aucun objet ne s'appelle « BoxGeometry ».
      {
        const bb = new THREE.Box3();
        const sz = new THREE.Vector3();
        group.traverse((o) => {
          if (!o.isMesh || o.name) return;
          bb.setFromObject(o);
          bb.getSize(sz);
          if (sz.x >= 7 && sz.z >= 7 && sz.y <= 0.5) o.name = "sol";
          else if (sz.y <= 0.35 && Math.max(sz.x, sz.z) >= 1.8 && Math.min(sz.x, sz.z) >= 1.2) o.name = "sol";
          else if (sz.y >= 1.8 && Math.max(sz.x, sz.z) >= 1.8) o.name = "bâtiment";
          else if (sz.y >= 1.2 && Math.max(sz.x, sz.z) <= 0.45) o.name = "poteau";
          else if (sz.y >= 0.6) o.name = "meuble";
          else o.name = "décor";
        });
      }
      group.visible = true;
      setHolder.add(group);
      sets.set(id, group);
    }
  }

  // coiffures et tenues varient d'une vidéo à l'autre (jamais les mêmes têtes).
  // L'identifiant de la vidéo donne une graine stable : avant, deux titres de
  // même longueur recevaient exactement le même personnage principal.
  let hSeed = 0;
  const castKey = `${video.id || ""}|${video.title || "x"}`;
  for (const ch of castKey) hSeed = (hSeed * 31 + ch.charCodeAt(0)) % 100003;
  const seedBase = hSeed % 60;
  const heroAge = storyAge(video);
  // Le héros garde une tenue TRÈS contrastée : orange vif sur un pantalon
  // bleu nuit, quelle que soit la palette du style. Il se repère d'un coup
  // d'œil au milieu des figurants colorés.
  // Le sexe du héros est choisi par le serveur en même temps que la voix
  // (video.heroSex) : une héroïne a une voix de femme, un héros une voix
  // d'homme. Sans ce champ (vieille vidéo), la graine décide, comme avant.
  // Toujours « m » ou « f », jamais vide : le champ du serveur d'abord, puis la
  // voix choisie (homme/femme), puis la graine pour les très vieilles vidéos.
  const heroSex = video.heroSex === "f" || video.heroSex === "m"
    ? video.heroSex
    : /femme|woman|female/i.test(video.voiceId || "")
      ? "f"
      : /homme|man|male/i.test(video.voiceId || "")
        ? "m"
        : seedBase % 2 ? "f" : "m";
  // ---- distribution : les trois personnages du script, avec leur aspect.
  // Sans elle (vieilles vidéos), le rendu garde son héros par défaut.
  const distribution = video?.distribution || null;
  if (distribution) appliquerGenres(distribution, (timeline && timeline.scenes) || video.scenes || []);
  const lookHeros = distribution ? aspectDe(distribution.heros) : null;
  const lookSecondaire = distribution ? aspectDe(distribution.secondaire) : null;
  // objets portés persistants et étages de l'ascenseur, scène par scène
  const scenesTimeline = (timeline && timeline.scenes) || video.scenes || [];
  const portesParScene = distribution ? objetsPortesParScene(scenesTimeline, distribution) : [];
  // Le decor de chaque scene, pour savoir quand on ENTRE ou SORT de la cabine :
  // c'est la que les deux battants s'ouvrent sur le palier.
  const setsParScene = scenesTimeline.map((s, i) => sceneSet(s, video, i));
  const etagesScene = etagesParScene(scenesTimeline);
  const hero = makeCharacter(pal, seedBase, lookHeros
    ? { sex: lookHeros.sex, age: lookHeros.age, shirt: lookHeros.shirt, pants: lookHeros.pants, hair: lookHeros.hair, cut: lookHeros.cut, skin: lookHeros.skin, coat: lookHeros.coat, vest: lookHeros.vest, scarf: lookHeros.scarf }
    : { sex: heroSex, age: heroAge, shirt: "#ff6a12", pants: "#1e2b4a" });
  const partner = makeCharacter(pal, seedBase + 1, lookSecondaire
    ? { sex: lookSecondaire.sex, age: lookSecondaire.age, shirt: lookSecondaire.shirt, pants: lookSecondaire.pants, hair: lookSecondaire.hair, cut: lookSecondaire.cut, skin: lookSecondaire.skin, coat: lookSecondaire.coat, vest: lookSecondaire.vest, scarf: lookSecondaire.scarf }
    : { sex: heroSex === "f" ? "m" : "f", age: Math.max(9, heroAge - 1), shirt: "#2f8fe0", pants: "#242a3a" });
  // Une taille par personnage : deux corps de la même hauteur se lisaient
  // comme deux exemplaires du même personnage.
  if (lookHeros) hero.root.scale.setScalar(lookHeros.height);
  if (lookSecondaire) partner.root.scale.setScalar(lookSecondaire.height);
  hero.root.name = distribution ? (distribution.heros?.nom || "héros") : "héros";
  partner.root.name = distribution ? (distribution.secondaire?.nom || "ami") : "ami";
  scene.add(hero.root, partner.root);

  // ---- l'ombre, le reflet, le double : une silhouette plate et sombre qui
  // suit le héros avec un petit décalage (elle le précède aussi, selon le
  // côté). Elle n'apparaît que si l'histoire parle d'ombre, de reflet ou de
  // double : sinon la scène n'en a pas besoin.
  const foldText = (t) =>
    String(t || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const sceneNarr = (video.scenes || []).map((s) => foldText(s.narration || ""));
  const DOUBLE_TEXT = foldText(`${video.title || ""} ${video.hook || ""} ${(video.scenes || []).map((s) => s.narration || "").join(" ")}`);
  const hasDouble = /\b(ombres?|reflets?|silhouettes?|doubles?|jumea?u|jumelle|clones?)\b/.test(DOUBLE_TEXT);

  // ---- le personnage-clé du titre : si l'histoire parle d'un mort, d'un
  // fantôme, d'un esprit ou d'un revenant, il existe vraiment dans l'image et
  // il revient au moins une scène sur deux, même quand son nom n'est pas écrit.
  const GHOST_RE = /\b(morts?|mortes?|fantomes?|fantome|esprits?|revenants?|spectres?|ghosts?|dead|spirits?)\b/;
  // « René revient » ne dit pas « mort » : le revenant du sujet n'existait pas
  // à l'image. Un retour nommé dans un quartier, avec un mois ou une tombe,
  // suffit à faire entrer le revenant.
  const RETURN_RE = /\b(revient|revenu|revenue|reviennent|retourne|retour|retrouve)\b/;
  const hasGhost =
    GHOST_RE.test(DOUBLE_TEXT) ||
    (RETURN_RE.test(DOUBLE_TEXT) && /\b(quartier|mort|morte|morts|cimeti|tombe|mois|dcd|defunt)\b/.test(DOUBLE_TEXT));
  const ghostScenes = (() => {
    const out = new Set();
    if (!hasGhost) return out;
    const n = sceneNarr.length;
    if (!n) return out;
    sceneNarr.forEach((t, i) => {
      if (GHOST_RE.test(t)) out.add(i);
    });
    // Le revenant est le sujet : il est visible dans TOUTES les scènes, même
    // quand la phrase ne le nomme pas. Le spectateur ne doit jamais se
    // demander où il est passé.
    for (let i = 0; i < n; i++) out.add(i);
    return out;
  })();
  // une vraie silhouette découpée (tête, épaules, bras, jambes), pas un rectangle
  const silCanvas = document.createElement("canvas");
  silCanvas.width = 64;
  silCanvas.height = 128;
  const silCtx = silCanvas.getContext("2d");
  silCtx.fillStyle = "#100c16";
  silCtx.beginPath();
  silCtx.arc(32, 22, 15, 0, Math.PI * 2);
  silCtx.fill();
  silCtx.beginPath();
  silCtx.moveTo(20, 38); silCtx.lineTo(44, 38); silCtx.lineTo(49, 90); silCtx.lineTo(39, 90);
  silCtx.lineTo(38, 124); silCtx.lineTo(26, 124); silCtx.lineTo(25, 90); silCtx.lineTo(15, 90);
  silCtx.closePath();
  silCtx.fill();
  silCtx.fillRect(10, 42, 8, 42);
  silCtx.fillRect(46, 42, 8, 42);
  const silTex = new THREE.CanvasTexture(silCanvas);
  const shadowDouble = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 2.05),
    new THREE.MeshBasicMaterial({ map: silTex, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })
  );
  // silhouette ÉCRASÉE au sol : 1,38 de large pour 0,70 de haut (35 % de la
  // taille du héros). Avant, le plan faisait 2,05 de haut : le double avait la
  // taille d'un personnage et passait pour un second personnage.
  shadowDouble.scale.set(1.2, 0.34, 1);
  shadowDouble.position.set(0, 0.35, 0.12);
  shadowDouble.visible = false;
  scene.add(shadowDouble);

  // ---- plafond du décor-thème : un lieu qui revient trop (l'escalier d'un
  // sujet sur les escaliers) ne dépasse pas le tiers des scènes ; au-delà, la
  // scène prend un décor voisin. Le calcul est fait une fois, scène par scène,
  // pour que l'image soit la même quel que soit l'instant demandé.
  const sceneSets = (() => {
    const list = timeline.scenes || [];
    // Plafond par décor : la rue tient cinq scènes au plus (elle sert de décor
    // par défaut), chaque autre décor trois au plus. Sur 17 scènes, le Couloir
    // revenait 5 fois et la vidéo tournait en rond.
    const capFor = (id) => (id === "street" ? 5 : 3);
    const used = new Map();
    return list.map((s, i) => {
      // Le lieu DÉCLARÉ fait foi : exactement ce décor, sans plafond ni
      // remplacement par un voisin (« bar au lieu de la mairie »).
      const declare = decorPourScene(s);
      if (declare.avertissement) console.warn(declare.avertissement);
      if (declare.id) {
        used.set(declare.id, (used.get(declare.id) || 0) + 1);
        return declare.id;
      }
      let id = sceneSet(s, video, i);
      // Un lieu nommé par la phrase garde son décor : le plafond de deux scènes
      // ne remplace plus la mairie par un bureau ni la boulangerie par un parc.
      // Un décor qui revient change d'angle et d'accessoires, pas de lieu.
      if (namedSet(s)) {
        used.set(id, (used.get(id) || 0) + 1);
        return id;
      }
      if ((used.get(id) || 0) >= capFor(id)) {
        const alts = altSetsFor(id);
        // d'abord un décor de remplacement encore libre
        let pick = alts.find((a) => (used.get(a) || 0) < capFor(a));
        // sinon le moins utilisé : on ne dépasse jamais 2 si un autre décor
        // existe, et on ne quitte pas le décor nommé par le texte
        if (!pick && alts.length) {
          pick = alts.slice().sort((a, b) => (used.get(a) || 0) - (used.get(b) || 0))[0];
        }
        if (pick) id = pick;
      }
      used.set(id, (used.get(id) || 0) + 1);
      return id;
    });
  })();

  // ---- l'objet du titre : s'il n'est nommé par aucune scène, il revient quand
  // même une scène sur deux. Un objet-clé reste visible dans la moitié du film.
  // L'objet du TITRE ne revient plus tout seul : l'objet à l'image est celui
  // du plan (la lettre), jamais un objet par défaut pris dans le titre.
  const keyPropEmoji = "";

  // le personnage dont parle la scène (le gardien, le facteur, la sœur…) existe
  // vraiment : il entre dans le champ dès qu'il est nommé
  const guestCast = new Map();
  /** Série 29 : rôle générique explicitement sujet (« Mon voisin a tenté »). */
  function inviteDeScene(scene, _cast, g) {
    // Série 30 : la règle est dans casting.js (déterminants complets, dont
    // « du voisin ») pour être mesurée et testée sans le rendu.
    return !!inviteSujetDeScene(scene, distribution, g);
  }
  function guestFor(role) {
    let g = guestCast.get(role);
    if (g) return g;
    // Série 30 : graine stable par clé d'invité (« voisin » garde le même
    // visage et le même haut à chaque scène du film, scènes 4 et 15 de R1).
    let hg = 7;
    for (const ch of String(role)) hg = (hg * 31 + ch.charCodeAt(0)) % 100003;
    const v = seedBase + 40 + (hg % 23) * 4;
    // Un ami nommé garde une couleur bien à lui, différente de l'orange du
    // héros et du bleu de l'ami générique : on le reconnaît d'une scène à
    // l'autre. Un métier (boulanger, maire…) garde sa tenue de métier.
    // Tous les seconds personnages portent une couleur à eux : un voisin
    // générique prenait la tenue orange du héros et l'image montrait deux
    // héros identiques, comme deux scènes à la fois.
    const GUEST_SHIRTS = ["#2f8fe0", "#8a4fd0", "#1fa87a", "#e0457b", "#c94a2c", "#3f56d8", "#e0a020"];
    let hs = 0;
    for (const ch of role) hs = (hs * 31 + ch.charCodeAt(0)) % 100003;
    g = makeCharacter(pal, v, {
      role,
      shirt: GUEST_SHIRTS[hs % GUEST_SHIRTS.length],
      skin: SKINS[hg % SKINS.length],
    });
    g.root.visible = false;
    g.root.name = "invité " + role;
    scene.add(g.root);
    guestCast.set(role, g);
    return g;
  }

  // Le mort / fantôme du titre : une seule instance, construite à la demande et
  // réutilisée d'une scène à l'autre. Corps pâle et translucide (blanc-bleuté,
  // opacité 0,66) + halo blanc au-dessus de la tête, nommé « ghostHalo » pour
  // ne pas le confondre avec l'anneau doré qui entoure un objet.
  let ghost = null;
  function ghostFor() {
    if (ghost) return ghost;
    // Série 22 : un rôle central NON revenant (troisième personne d'une
    // scène à trois) garde son apparence humaine : plus de fantôme bleu pour
    // un personnage vivant. Le revenant garde le corps bleu translucide.
    const lc = distribution ? aspectDe(distribution.central) : null;
    const estRev = !distribution || estRevenant(distribution.central);
    // Série 23 : si le script décrit le costume du revenant (« costume gris »),
    // on garde ce costume à l'image. Le bleu translucide générique ne sert plus
    // qu'aux revenants sans costume décrit.
    const costumeScript = !!distribution && costumeRevenantDefini(distribution.central);
    const g = makeCharacter(pal, seedBase + 7, {
      sex: lc?.sex || "m",
      age: lc?.age || 46,
      shirt: estRev && !costumeScript ? "#2f6fd0" : lc?.shirt || "#2f8fe0",
      pants: estRev && !costumeScript ? "#1d3557" : lc?.pants || "#242a3a",
      cut: lc?.cut || "side",
      hair: estRev && !costumeScript ? lc?.hair || "#e6ecf7" : lc?.hair || "#3a2a1c",
      skin: estRev && !costumeScript ? lc?.skin : lc?.skin || "#d9a066",
      coat: lc?.coat || "",
      vest: lc?.vest || "",
      scarf: lc?.scarf || "",
    });
    if (estRev) {
      if (!costumeScript) {
        // une seule matière pour tout le corps : le fantôme reste pâle même quand
        // il passe devant un mur de couleur
        const ghostMat = new THREE.MeshStandardMaterial({
          // Le corps entier est BLEU : en blanc cassé il se lisait comme un
          // mannequin pâle, impossible à distinguer du héros sans lire.
          color: 0x4f86e6,
          // L'émission garde la teinte bleue même sous une lumière chaude : sans
          // elle, une ampoule orange le virait au brun à l'image.
          emissive: 0x2b56b4,
          emissiveIntensity: 0.9,
          roughness: 0.9,
          metalness: 0,
          transparent: true,
          // ≤ 0,75 : le revenant se voit à travers, comme demandé pour le contrôle
          // automatique (il reste bleu, teinte ≈ 215°).
          opacity: 0.7,
        });
        g.root.traverse((o) => {
          if (o.isMesh) o.material = ghostMat;
        });
        // Veste et casquette du revenant : le MÊME bleu translucide que le corps.
        const blue = new THREE.MeshStandardMaterial({
          color: 0x4f86e6,
          emissive: 0x2b56b4,
          emissiveIntensity: 0.9,
          roughness: 1,
          metalness: 0,
          transparent: true,
          opacity: 0.7,
        });
        const vest = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.78, 0.64), blue);
        vest.position.y = 1.32;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.72, 0.22, 20), blue);
        cap.position.y = 3.3;
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 0.4), blue);
        visor.position.set(0, 3.22, 0.62);
        const scarf = new THREE.Mesh(
          new THREE.TorusGeometry(0.36, 0.13, 8, 20),
          new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.9 })
        );
        scarf.rotation.x = Math.PI / 2;
        scarf.position.y = 1.82;
        // Tablier de travail : la deuxième marque du revenant, lisible de loin.
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 0.98, 0.1),
          new THREE.MeshStandardMaterial({ color: 0x1b3d73, roughness: 0.9 })
        );
        apron.position.set(0, 0.94, 0.34);
        for (const m of [vest, cap, visor, scarf, apron]) {
          m.castShadow = true;
          g.root.add(m);
        }
      }
      const halo = new THREE.Group();
      halo.name = "ghostHalo";
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.06, 10, 30),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })
      );
      ring.rotation.x = Math.PI / 2;
      halo.add(ring);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })
      );
      halo.add(glow);
      // au-dessus du chapeau : le personnage mesure environ 3,2 unités
      halo.position.y = 4.06;
      g.root.add(halo);
    }
    // Le nom du script : le contrôle automatique et le cadrage le retrouvent.
    g.root.name = distribution?.central?.nom || "revenant";
    g.root.visible = false;
    scene.add(g.root);
    ghost = g;
    return g;
  }

  // L'enfant de la dernière image. La chute doit montrer ce que dit le texte
  // (« Lila roule sur le vélo rouge »). Le moteur ne sait pas asseoir un
  // personnage : l'enfant se tient debout derrière le guidon, une main sur le
  // vélo, ce qui se lit comme « l'enfant et son vélo ».
  let finalKid = null;
  // Où roule l'enfant à la chute : le vélo se pose SOUS elle, pas à côté.
  const kidRide = { on: false, x: 0, z: 0, dir: 1 };
  function kidFor() {
    if (finalKid) return finalKid;
    finalKid = makeCharacter(pal, seedBase + 19, {
      sex: "f",
      age: 9,
      // Lila doit se lire d'un coup d'œil : robe jaune franche, tresses, teint
      // et cheveux différents du héros. Avec « long » (coupe refusée pour une
      // enfant) et sans teint imposé, elle prenait la coupe et les couleurs
      // du héros : sur les images n173 et n176, le cavalier portait le
      // tee-shirt orange et les cheveux violets.
      shirt: "#f7cf3a",
      pants: "#3f5b8f",
      skin: "#c88f5e",
      cut: "braids",
      hair: "#2a1a12",
    });
    finalKid.root.name = "enfant";
    finalKid.root.visible = false;
    scene.add(finalKid.root);
    return finalKid;
  }

  const props = new Map();
  // Une seule lumière dorée pour l'objet, créée une fois et jamais retirée de la
  // scène : ajouter ou enlever une lumière force three.js à recompiler tous les
  // shaders (2,6 s par image mesurées). Éteinte à intensité 0, elle ne coûte rien.
  const propGlow = new THREE.PointLight(0xffd27a, 0, 3.6, 2);
  propGlow.position.set(0, 1.6, 0);
  propGlow.name = "propGlow";
  scene.add(propGlow);
  const propHolder = new THREE.Group();
  propHolder.name = "propHolder";
  scene.add(propHolder);
  // Série 32 : contexte d'un insert sur le ticket doré (baguette, poche,
  // mains de la maire, sol). Construits une fois, affichés seulement en insert.
  const insertCtx = new THREE.Group();
  insertCtx.name = "insertCtx";
  propHolder.add(insertCtx);
  const insertCtxParts = {};
  {
    const mkCtx = (name) => {
      const g = new THREE.Group();
      g.name = "ctx_" + name;
      g.visible = false;
      insertCtx.add(g);
      insertCtxParts[name] = g;
      return g;
    };
    {
      const g = mkCtx("baguette");
      const bread = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 2.25, 14), MAT(0xd9a44a));
      bread.rotation.z = Math.PI / 2 - 0.12;
      bread.position.set(0.02, 0.34, -0.38);
      g.add(bread);
      for (let k = 0; k < 4; k++) {
        const cut = box(0.11, 0.08, 0.3, MAT(0xf0c46a), -0.66 + k * 0.42, 0.47 - k * 0.03, -0.16);
        cut.rotation.z = 0.5;
        g.add(cut);
      }
    }
    {
      const g = mkCtx("poche");
      g.add(box(1.95, 0.92, 0.30, MAT(0x2f5a9e), 0, -0.18, 0.06));
      g.add(box(2.02, 0.12, 0.36, MAT(0x203f73), 0, 0.22, 0.08));
      g.add(box(1.70, 0.04, 0.03, MAT(0x9fb6d9), 0, 0.28, 0.27));
    }
    {
      const g = mkCtx("mains");
      const peau = MAT(0xc99163);
      const peauF = MAT(0xb5794e);
      g.add(box(0.64, 1.05, 0.55, peau, -1.02, 0.45, 0.08));
      g.add(box(0.64, 1.05, 0.55, peau, 1.02, 0.45, 0.08));
      g.add(box(0.72, 0.26, 0.42, peauF, -0.56, 0.62, 0.40));
      g.add(box(0.72, 0.26, 0.42, peauF, 0.56, 0.62, 0.40));
    }
    {
      const g = mkCtx("sol");
      g.add(box(3.1, 0.12, 2.2, MAT(0x8f8a80), 0, -0.07, 0.1));
      g.add(box(3.2, 0.04, 0.08, MAT(0x6f6a62), 0, 0.0, 0.1));
    }
  }
  // second objet tenu dans l'autre main quand le script en nomme un autre
  const propHolder2 = new THREE.Group();
  propHolder2.name = "propHolder2";
  scene.add(propHolder2);
  let currentProp2 = null;
  const props2 = new Map();
  function setProp2(emoji) {
    if (currentProp2) { propHolder2.remove(currentProp2); currentProp2 = null; }
    if (!emoji || !hasPropModel(emoji)) return;
    let g2 = props2.get(emoji);
    if (!g2) {
      g2 = makeProp(emoji, pal);
      g2.name = "prop2 " + emoji;
      const bb = new THREE.Box3().setFromObject(g2);
      g2.userData.baseFix = Number.isFinite(bb.min.y) ? (g2.position.y || 0) - bb.min.y : 0;
      props2.set(emoji, g2);
    }
    g2.position.y = g2.userData.baseFix || 0;
    currentProp2 = g2;
    propHolder2.add(g2);
  }
  let currentProp = null;
  // deux derniers cadres vus : sert à refuser trois plans identiques d'affilée
  const shotHist = [];
  // Cadre retenu pour le plan en cours : la règle « jamais trois cadres
  // identiques » se jugeait à chaque image, donc elle changeait le cadre une
  // image sur deux (guest/wide/guest…) et l'image clignotait trente fois par
  // seconde. Un plan garde maintenant son cadre du début à la fin.
  let planKindKey = "";
  let planKindOverride = "";

  // Seuls les objets qui ont un modèle 3D entrent en scène : plus d'yeux ni
  // d'empreintes flottantes. La liste est comparée caractère par caractère :
  // une expression régulière sur des émojis compare des demi-octets UTF-16 et
  // acceptait n'importe quel émoji, d'où un cube gris pour l'imprimante ou
  // l'hôpital, qui n'ont pas de modèle.
  const PROP_SET = new Set(["🎂", "🚲", "⛔", "🚪", "🗝", "🔑", "🪑", "🛋", "🏠", "🏚", "🪞", "🪟", "🕯", "🔦", "🌙", "🚦", "📕", "✏", "📮", "🪧", "📷", "✉", "📱", "🎒", "💰", "🎁", "💻", "⚽", "🍊", "🔪", "🍾", "☂", "🧦", "🪁", "🖍", "🏷", "🎩", "🧳", "🧾", "🖨", "🥄", "🏥", "🥾", "🧹", "🍲", "💡", "🎟", "🥽", "🖼", "📜", "🔧", "🥖", "👟", "🔥", "☕", "🐓", "🐔"]);
  const hasPropModel = (emoji) => [...String(emoji || "").replace(/\uFE0F/g, "")].some((c) => PROP_SET.has(c));
  function setProp(emoji, visible, count = 1) {
    if (currentProp) {
      propHolder.remove(currentProp);
      if (currentProp.parent) currentProp.parent.remove(currentProp);
      currentProp = null;
    }
    if (!visible || !emoji || !hasPropModel(emoji)) return;
    let g = props.get(emoji);
    if (!g) {
      g = makeProp(emoji, pal);
      // un nom lisible : le garde-fou et les tests disent quel objet gêne
      g.name = `prop ${emoji}`;
      // reflet doré : un anneau au sol et une petite lumière chaude sur l'objet
      // reflet doré discret : un grand anneau à l'échelle de l'objet devenait
      // un tas de cordes jaunes autour du héros (surtout avec sept copies)
      // Plus d'anneau doré : au sol il se lisait comme une corde jaune autour
      // de l'objet, et en l'air comme un objet flottant.
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 28), MAT(0xffd23f, { emissive: 0x8a6a00 }));
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.03;
      halo.name = "halo";
      halo.visible = false;
      g.add(halo);
      props.set(emoji, g);
    }
    // L'objet repose sur sa propre base : certains modèles sont construits
    // autour de y = 0,8 et flottaient à hauteur de taille une fois posés.
    if (g.userData.baseFix === undefined) {
      const bb = new THREE.Box3().setFromObject(g);
      g.userData.baseFix = Number.isFinite(bb.min.y) ? (g.position.y || 0) - bb.min.y : 0;
    }
    g.position.y = g.userData.baseFix;
    g.visible = true;
    currentProp = g;
    propHolder.add(g);
    // « sept clés » : le texte compte, l'image aussi. Les copies se placent en
    // cercle autour de la première, sans refaire de lumière. Elles sont
    // construites une fois par nombre : setProp tourne à chaque image.
    // Un panneau ou une porte fait 2 m : sept copies formaient une forêt qui
    // cachait le héros. Les grands objets restent uniques.
    const TALL_PROP = ["🪧", "🚪", "🏠", "🏚", "🖨", "🏥", "🔥", "🛋", "🪑", "🧳", "🖼", "🥾"];
    const tall = TALL_PROP.some((e) => emoji.includes(e));
    // Seuls les PETITS objets se comptent (« sept clés »). Un objet long
    // (baguette, parapluie) dupliqué se collait à lui-même et formait une
    // chaîne posée au sol, lue comme un objet flottant en double.
    const SMALL_COPIES = ["🔑", "🗝", "🧦", "🎟", "🏷", "✏", "🖍", "🥄", "📕", "🎁"];
    const cloneable = SMALL_COPIES.some((e) => emoji.includes(e));
    const n = tall || !cloneable ? 1 : Math.min(3, Math.max(1, count || 1));
    if (g.userData.copies !== n) {
      for (const c of g.userData.clones || []) g.remove(c);
      const clones = [];
      for (let k = 1; k < n; k++) {
        const c = g.clone(true);
        // Posées AU SOL, alignées à côté de l'objet : elles reposent sur le
        // décor au lieu de former un cercle en l'air à hauteur de main.
        c.position.set(0.42 * k, 0, 0.34 * k);
        c.rotation.y = -0.5 * k;
        c.scale.setScalar(0.7);
        // les copies n'ont ni lumière ni anneau doré : sept anneaux empilés
        // faisaient un amas de cordes jaunes au sol
        c.traverse((o) => { if (o.isLight || o.name === "halo") o.visible = false; });
        g.add(c);
        clones.push(c);
      }
      g.userData.clones = clones;
      g.userData.copies = n;
    }
  }

  /* ------------------------------------------------------------------
     Éléments à l'écran, déclenchés par ce que raconte la scène :
     pièces « +1 € », confettis, éclats d'or. Tout est déterministe (calculé
     à partir de t), donc le rendu hors temps réel est identique au direct.
     ------------------------------------------------------------------ */
  const fxGroup = new THREE.Group();
  scene.add(fxGroup);
  let fx = null;
  function buildFx() {
    if (fx) return fx;
    const tex = (draw2, w = 256, h = 128) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      draw2(c.getContext("2d"), w, h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const coinTex = tex((g) => {
      g.clearRect(0, 0, 256, 128);
      g.font = '900 84px "Arial Black",Arial,sans-serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = 18;
      g.strokeStyle = "rgba(64,34,0,0.95)";
      g.strokeText("+1 €", 128, 66);
      g.fillStyle = "#ffd23f";
      g.fillText("+1 €", 128, 66);
    });
    const coins = [];
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: coinTex, transparent: true, depthWrite: false, depthTest: false }));
      s.scale.set(1.15, 0.58, 1);
      s.visible = false;
      fxGroup.add(s);
      coins.push(s);
    }
    const confetti = [];
    const CCOL = [0xff4d6d, 0xffd23f, 0x3ddc84, 0x4da3ff, 0xff9f1c, 0xff7ae0];
    for (let i = 0; i < 40; i++) {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(0.15, 0.24),
        new THREE.MeshBasicMaterial({ color: CCOL[i % CCOL.length], side: THREE.DoubleSide, transparent: true })
      );
      p.visible = false;
      fxGroup.add(p);
      confetti.push(p);
    }
    const sparkTex = tex((g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, h / 2);
      gr.addColorStop(0, "rgba(255,255,236,1)");
      gr.addColorStop(0.35, "rgba(255,214,90,0.9)");
      gr.addColorStop(1, "rgba(255,180,40,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const sparks = [];
    for (let i = 0; i < 28; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false, depthTest: true }));
      s.scale.set(0.34, 0.34, 1);
      s.visible = false;
      fxGroup.add(s);
      sparks.push(s);
    }
    fx = { coins, confetti, sparks };
    return fx;
  }

  /* ------------------------------------------------------------------
     Garde-fou d'occlusion : aucun objet ne passe devant le héros.
     Un panneau, un comptoir, un figurant, le revenant ou l'accessoire nommé
     se glissaient entre la caméra et la tête : on mesurait à l'œil sur la
     vidéo, et le défaut revenait d'un rendu à l'autre. La scène le mesure
     maintenant elle-même, image par image : un rayon part de la caméra vers
     la tête, les épaules et le torse du héros, et le premier objet touché
     avant lui est un obstacle. On cache l'accessoire décoratif, on écarte le
     revenant, on déplace la caméra ; en dernier recours on masque l'objet.
     ------------------------------------------------------------------ */
  const OCC_MIN_SIZE = 0.9; // plus petit qu'une main : ne cache personne
  const occCache = new Map();
  function occludersOf(setId) {
    let list = occCache.get(setId);
    if (list) return list;
    list = [];
    const group = sets.get(setId);
    if (group) {
      group.traverse((o) => {
        if (!o.isMesh) return;
        const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
        if (Math.max(size.x, size.y, size.z) < OCC_MIN_SIZE) return;
        list.push(o);
      });
    }
    occCache.set(setId, list);
    return list;
  }
  const occRay = new THREE.Raycaster();
  // Points testés sur le héros : centre du visage, deux joues, menton, torse.
  // Un seul rayon au centre laissait passer le panneau qui couvrait la moitié
  // du visage (défaut vu à 26 s et 62 s sur les vidéos précédentes).
  const OCC_POINTS = [
    [3.0, 0],
    [3.0, -0.38],
    [3.0, 0.38],
    [2.6, 0],
    [1.75, 0],
  ];
  let maskedNow = [];
  // Décalage de caméra lissé du garde-fou : 0,9 unité appliquée en une seule
  // image se lisait comme un saut. Le décalage se pose en trois images, tient
  // huit images, puis revient de la même façon.
  const camNudge = { x: 0, y: 0, tx: 0, ty: 0, hold: 0 };
  function clearMasked() {
    for (const m of maskedNow) m.visible = true;
    maskedNow = [];
  }
  /** Famille d'un objet : accessoire, foule, revenant, invité, décor. */
  function familyOf(obj) {
    let o = obj;
    while (o) {
      if (o === propHolder) return "accessoire";
      if (o === crowdGroup) return "foule";
      if (ghost && o === ghost.root) return "revenant";
      if (o === partner.root) return "ami";
      for (const [, g] of guestCast) if (o === g.root) return "invité";
      if (o === hero.root) return "héros";
      if (sets.get(currentSet) === o) return "décor";
      o = o.parent;
    }
    return "objet";
  }
  function blockersNow(heroWX, heroWZ) {
    // Les personnages viennent d'être placés : sans cette mise à jour, le rayon
    // testait leur position de l'image PRÉCÉDENTE. Le revenant était donc
    // déclaré « devant » le héros alors qu'il était déjà à côté, et le
    // contrôle corrigeait un défaut qui n'existait plus (204 images sur 2726).
    scene.updateMatrixWorld(true);
    const list = [...occludersOf(currentSet)];
    if (propHolder.children.length) list.push(propHolder);
    const heroDist = camera.position.distanceTo(new THREE.Vector3(heroWX, 2.15, heroWZ));
    // un figurant plus loin que le héros ne peut pas le cacher : on ne teste
    // que ceux qui sont devant lui (le test complet coûtait trop par image)
    if (crowdGroup.visible) {
      for (const p of crowd) {
        if (p.c.root.position.distanceTo(camera.position) < heroDist + 0.4) list.push(p.c.root);
      }
    }
    if (partner.root.visible) list.push(partner.root);
    for (const [, g] of guestCast) if (g.root.visible) list.push(g.root);
    if (ghost?.root.visible) list.push(ghost.root);
    // Règle des 30 % : test géométrique, sans pixels. Un meuble visible dont
    // la boîte projetée couvre plus de 30 % de la boîte d'un personnage nommé,
    // et qui se trouve entre la caméra et lui, est masqué pour cette image.
    // Il est remis en place à l'image suivante (maskedNow).
    const masques = [];
    try {
      const boite = (min, max) => {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
          const q = new THREE.Vector3(x, y, z).project(camera);
          if (!Number.isFinite(q.x) || q.z > 1) continue;
          x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
          y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
        }
        if (!(x1 > x0) || !(y1 > y0)) return null;
        return { x0, y0, x1, y1 };
      };
      const corps = [];
      const ajoute = (root, x, z) => {
        if (!root) return;
        corps.push({ root, b: boite(new THREE.Vector3(x - 0.45, 0, z - 0.35), new THREE.Vector3(x + 0.45, 1.9, z + 0.35)), d: camera.position.distanceTo(new THREE.Vector3(x, 1, z)) });
      };
      ajoute(hero, heroWX, heroWZ);
      if (partner.root.visible) ajoute(partner.root, partner.root.position.x, partner.root.position.z);
      if (ghost?.root.visible) ajoute(ghost.root, ghost.root.position.x, ghost.root.position.z);
      for (const [, g] of guestCast) if (g.root.visible) ajoute(g.root, g.root.position.x, g.root.position.z);
      for (const c of corps) {
        if (!c.b) continue;
        for (const o of list) {
          if (!o || o.visible === false) continue;
          if (familyOf(o) !== "décor") continue;
          // Le sol et le tapis restent toujours visibles : les cacher ouvrait un
          // trou bleu sous les personnages (v7, 41,0 s).
          if (o.name === "sol" || o.name === "tapis" || o.name === "mur_piece" || o.name === "plafond_piece") continue;
          if (dansArbre(o, c.root)) continue;
          const bx = new THREE.Box3().setFromObject(o);
          if (bx.isEmpty()) continue;
          const b = boite(bx.min, bx.max);
          if (!b) continue;
          if (camera.position.distanceTo(bx.getCenter(new THREE.Vector3())) >= c.d - 0.15) continue;
          const ix = Math.max(0, Math.min(c.b.x1, b.x1) - Math.max(c.b.x0, b.x0));
          const iy = Math.max(0, Math.min(c.b.y1, b.y1) - Math.max(c.b.y0, b.y0));
          const aire = (c.b.x1 - c.b.x0) * (c.b.y1 - c.b.y0);
          // Seuil : 30 % pour les autres, 15 % pour le revenant.
          const nomme = c.root === hero.root || c.root === partner.root || (ghost && c.root === ghost.root);
          const seuil = ghost && c.root === ghost.root ? 0.15 : nomme ? 0.20 : 0.30;
          if (aire > 0 && (ix * iy) / aire > seuil) {
            o.visible = false;
            maskedNow.push(o);
            if (masques.length < 12) masques.push(String(o.name || o.parent?.name || o.geometry?.type || "meuble"));
          }
        }
      }
      // H2 : la boîte de la TÊTE (partie haute du corps, au centre) en plus de
      // celle du corps : un pilier étroit qui couvre la tête échappait au seuil
      // de 30 % du corps. Ici, masqué s'il couvre plus de 40 % de la tête
      // (15 % pour le revenant).
      try {
        for (const c of corps) {
          if (!c.b) continue;
          const wB = c.b.x1 - c.b.x0, hB = c.b.y1 - c.b.y0;
          const cx = (c.b.x0 + c.b.x1) / 2;
          const bT = { x0: cx - 0.22 * wB, x1: cx + 0.22 * wB, y0: c.b.y1 - 0.24 * hB, y1: c.b.y1 };
          const aireT = (bT.x1 - bT.x0) * (bT.y1 - bT.y0);
          const seuilT = ghost && c.root === ghost.root ? 0.15 : 0.4;
          if (!(aireT > 0)) continue;
          for (const grp of sets.values()) {
            grp.traverse((o) => {
              if (!o.isMesh || o.visible === false || maskedNow.includes(o)) return;
              if (o.name === "sol" || o.name === "tapis" || o.name === "mur_piece" || o.name === "plafond_piece") return;
              if (dansArbre(o, c.root)) return;
              const mm = o.material;
              if (mm && mm.transparent && (mm.opacity ?? 1) < 0.35) return;
              const bx = new THREE.Box3().setFromObject(o);
              if (bx.isEmpty()) return;
              if (camera.position.distanceTo(bx.getCenter(new THREE.Vector3())) >= c.d - 0.15) return;
              const b = boite(bx.min, bx.max);
              if (!b) return;
              const ix = Math.max(0, Math.min(bT.x1, b.x1) - Math.max(bT.x0, b.x0));
              const iy = Math.max(0, Math.min(bT.y1, b.y1) - Math.max(bT.y0, b.y0));
              if ((ix * iy) / aireT > seuilT) {
                o.visible = false;
                maskedNow.push(o);
                if (masques.length < 12) masques.push(String(o.name || o.parent?.name || o.geometry?.type || "meuble"));
              }
            });
          }
        }
      } catch {}
    } catch {}
    api._masques = masques;

    const out = [];
    for (const [y, dx] of OCC_POINTS) {
      const pt = new THREE.Vector3(heroWX + dx, y, heroWZ);
      const dist = camera.position.distanceTo(pt);
      occRay.near = 0.05;
      occRay.far = Math.max(0.1, dist - 0.2);
      occRay.set(camera.position, pt.clone().sub(camera.position).normalize());
      for (const hit of occRay.intersectObjects(list, true)) {
        const m = hit.object.material;
        if (m && m.transparent && (m.opacity ?? 1) < 0.35) continue;
        out.push({ obj: hit.object, family: familyOf(hit.object), y, dx, dist: hit.distance, pt: hit.point.clone() });
        break;
      }
    }
    return out;
  }
  /** La ligne caméra → point est-elle libre ? On ignore le corps mesuré. */
  const dansArbre = (o, root) => { let p = o; while (p) { if (p === root) return true; p = p.parent; } return false; };
  const vueLibre = (x, z, y, sauf) => {
    const pt = new THREE.Vector3(x, y, z);
    const dist = camera.position.distanceTo(pt);
    occRay.set(camera.position, pt.clone().sub(camera.position).normalize());
    occRay.near = 0.05;
    occRay.far = Math.max(0.1, dist - 0.45);
    const list = [...occludersOf(currentSet)];
    if (propHolder.children.length) list.push(propHolder);
    if (partner.root.visible) list.push(partner.root);
    if (ghost && ghost.root.visible) list.push(ghost.root);
    for (const [, gg] of guestCast) if (gg.root.visible) list.push(gg.root);
    for (const h of occRay.intersectObjects(list, true)) {
      if (sauf && dansArbre(h.object, sauf)) continue;
      const m = h.object.material;
      if (m && m.transparent && (m.opacity ?? 1) < 0.35) continue;
      return false;
    }
    return true;
  };
  /** Le héros est-il vraiment caché ? Le centre du visage compte double. */
  function reallyHidden(occ) {
    return occ.some((b) => b.dx === 0) || occ.length >= 3;
  }
  function heroInFrame(heroWX, heroWZ) {
    camera.updateMatrixWorld();
    const pt = new THREE.Vector3(heroWX, 2.15, heroWZ).project(camera);
    return Math.abs(pt.x) < 0.97 && pt.y < 0.95 && pt.y > -0.97 && pt.z < 1;
  }
  /** Résout les obstacles : rend la liste de ce qui a été corrigé. */
  const whereTmp = new THREE.Vector3();
  const scaleTmp = new THREE.Vector3();
  /** Description lisible d'un obstacle : sa famille, sa forme et sa place. */
  function fmtBlocker(b) {
    b.obj.getWorldPosition(whereTmp);
    const g = b.obj.geometry?.type || "?";
    b.obj.getWorldScale(scaleTmp);
    const nm = `${b.obj.name || "-"}<${b.obj.parent?.name || "-"}>x${scaleTmp.x.toFixed(1)}`;
    return `${b.family}:${g}:${nm}@${whereTmp.x.toFixed(1)},${whereTmp.y.toFixed(1)},${whereTmp.z.toFixed(1)} pt(${b.y};${b.dx}) d${b.dist.toFixed(1)} hit@${b.pt ? b.pt.toArray().map((v) => v.toFixed(1)).join(",") : "?"}`;
  }
  /**
   * Perpendiculaire horizontale à l'axe caméra → héros, orientée vers le côté
   * opposé au décalage de la caméra. Sert à poser un personnage À CÔTÉ du héros
   * sans jamais couper la ligne de visée, quel que soit l'angle du plan.
   */
  /**
   * Deux personnages ne se superposent jamais à l'écran. On mesure leur écart
   * horizontal SUR L'IMAGE (x monde pondéré par la distance à la caméra) et,
   * si les silhouettes se touchent, on écarte le second du premier, dans le
   * sens latéral, jusqu'à retrouver un écart d'une largeur d'épaule.
   * Un décalage seulement en monde ne suffisait pas : en perspective, deux
   * corps à 1,5 m l'un de l'autre se recouvraient encore au fond du plan.
   */
  function separateOnScreen(a, b, minGap = 0.34) {
    if (!a || !b || !a.root.visible || !b.root.visible) return;
    const cam = camera.position;
    const sx = (o) => {
      const depth = Math.max(0.6, cam.z - o.position.z);
      return (o.position.x - cam.x) / depth;
    };
    let shifted = 0;
    for (let guard = 0; guard < 3; guard++) {
      const dx = sx(b.root) - sx(a.root);
      if (Math.abs(dx) >= minGap) break;
      // sx est un écart en monde divisé par la distance : pour obtenir un écart
      // d'écran, il faut multiplier par la profondeur. Le décalage est plafonné
      // à 1,6 m au total : sans plafond, un personnage au fond du plan sautait
      // de trois mètres d'un coup.
      const need = (minGap - Math.abs(dx)) * Math.max(0.6, cam.z - b.root.position.z);
      const step = Math.min(need + 0.2, 1.6 - shifted);
      if (step <= 0.02) break;
      // on écarte du côté où b se trouve déjà, sans jamais passer derrière a
      b.root.position.x += (dx >= 0 ? 1 : -1) * step;
      shifted += step;
    }
  }

  function offAxisFrom(hx, hz) {
    const dx = hx - camera.position.x;
    const dz = hz - camera.position.z;
    const len = Math.hypot(dx, dz) || 1;
    return {
      px: dz / len,
      pz: -dx / len,
      sign: camera.position.x - hx > 0 ? -1 : 1,
    };
  }

  function resolveOcclusion(heroWX, heroWZ, targetRef, ghostRef) {
    let occ = blockersNow(heroWX, heroWZ);
    const blocked = [...new Set(occ.map(fmtBlocker))];
    if (!reallyHidden(occ)) return { fixed: [], left: [], blocked };
    const fixed = [];
    // 1. L'accessoire nommé est décoratif : il passe derrière l'épaule, plus
    //    loin sur le côté, puis il disparaît s'il masque encore le héros.
    if (occ.some((b) => b.family === "accessoire") && currentProp) {
      propHolder.position.x += 2.1 * (propHolder.position.x >= heroWX ? 1 : -1);
      propHolder.position.z -= 1.2;
      propHolder.scale.multiplyScalar(0.86);
      fixed.push("accessoire écarté");
      occ = blockersNow(heroWX, heroWZ);
      if (occ.some((b) => b.family === "accessoire")) {
        setProp(null, false);
        propGlow.intensity = 0;
        fixed.push("accessoire masqué");
        occ = blockersNow(heroWX, heroWZ);
      }
    }
    // 2. Le revenant se tient à côté, jamais devant : on l'essaie de l'autre
    //    côté, puis plus loin, jusqu'à ce que la ligne de la caméra soit libre.
    if (reallyHidden(occ) && occ.some((b) => b.family === "revenant") && ghostRef) {
      const g = ghostRef;
      const back = g.root.position.clone();
      // Le décalage se prend sur la perpendiculaire à l'axe caméra → héros :
      // en x du monde, il ne sortait pas de l'axe sur un plan de trois quarts.
      const off = offAxisFrom(heroWX, heroWZ);
      let clear = false;
      for (const d of [1.6, 2.2, 3.0]) {
        if (clear) break;
        for (const s of [off.sign, -off.sign]) {
          g.root.position.set(heroWX + off.px * d * s, back.y, heroWZ + off.pz * d * s);
          const next = blockersNow(heroWX, heroWZ);
          if (!next.some((b) => b.family === "revenant")) {
            occ = next;
            clear = true;
            break;
          }
        }
      }
      if (!clear) g.root.position.copy(back);
      fixed.push(clear ? "revenant écarté" : "revenant bloquant");
      occ = blockersNow(heroWX, heroWZ);
    }
    // 2 bis. Un personnage secondaire nommé se tenait entre la caméra et le
    // héros : c'est le héros qu'on regarde, l'invité passe de l'autre côté.
    if (reallyHidden(occ) && occ.some((b) => b.family === "invité")) {
      let clear = false;
      for (const [, g] of guestCast) {
        if (!g.root.visible || clear) continue;
        const back = g.root.position.x;
        for (const dx of [1.6, -1.6, 2.4, -2.4]) {
          g.root.position.x = heroWX + dx;
          const next = blockersNow(heroWX, heroWZ);
          if (!next.some((b) => b.family === "invité")) {
            occ = next;
            clear = true;
            break;
          }
        }
        if (!clear) g.root.position.x = back;
      }
      if (clear) fixed.push("invité écarté");
      occ = blockersNow(heroWX, heroWZ);
    }
    // 3. Un figurant qui traverse l'axe : il sort de l'image pour ce plan.
    if (reallyHidden(occ) && occ.some((b) => b.family === "foule")) {
      for (const b of occ) {
        if (b.family !== "foule") continue;
        let o = b.obj;
        while (o && o.parent !== crowdGroup) o = o.parent;
        if (o) o.visible = false;
      }
      fixed.push("figurant écarté");
      occ = blockersNow(heroWX, heroWZ);
    }
    if (!reallyHidden(occ)) return { fixed, left: [], blocked };
    // 4. Le décor (mur, comptoir, panneau, cloison) : on déplace la caméra.
    const base = camera.position.clone();
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const OFFSETS = [[0.9, 0], [-0.9, 0], [1.7, 0], [-1.7, 0], [0, 0.9], [0.9, 0.9], [-0.9, 0.9], [0, 1.7]];
    for (const [dx, dy] of OFFSETS) {
      camera.position.copy(base).addScaledVector(right, dx).addScaledVector(up, dy);
      camera.lookAt(targetRef);
      camera.updateMatrixWorld(true);
      const next = blockersNow(heroWX, heroWZ);
      if (!reallyHidden(next) && heroInFrame(heroWX, heroWZ)) {
        fixed.push(`caméra déplacée (${dx};${dy})`);
        // on vise ce décalage, et on l'applique lissé : le cadre glisse au lieu
        // de sauter d'une image à l'autre
        camNudge.x = dx;
        camNudge.y = dy;
        camera.position.copy(base).addScaledVector(right, camNudge.x).addScaledVector(up, camNudge.y);
        camera.lookAt(targetRef);
        camera.updateMatrixWorld(true);
        return { fixed: [...fixed, `décalage lissé (${camNudge.x.toFixed(2)};${camNudge.y.toFixed(2)})`], left: [], blocked };
      }
      occ = next.length ? next : occ;
    }
    // 5. Dernier recours : un objet du décor proche du héros (panneau, cloison,
    // comptoir) est masqué pour ce plan. Un mur de fond, lui, reste en place :
    // le masquer ouvrirait un trou dans le décor.
    camera.position.copy(base);
    camera.lookAt(targetRef);
    camera.updateMatrixWorld(true);
    const still = blockersNow(heroWX, heroWZ);
    const heroPoint = new THREE.Vector3(heroWX, 2.2, heroWZ);
    const where = new THREE.Vector3();
    for (const b of still) {
      if (b.family !== "décor") continue;
      // Série 18 (bande violette) : ces objets ferment la pièce. Les masquer
      // ouvrait un trou sur le fond de nuit violet (#33143e) au bord du cadre.
      const nmStruct = String(b.obj.name || "");
      if (nmStruct === "mur_piece" || nmStruct === "plafond_piece" || nmStruct === "sol" || nmStruct === "tapis") continue;
      b.obj.getWorldPosition(where);
      if (where.distanceTo(heroPoint) > 3.2) continue;
      b.obj.visible = false;
      maskedNow.push(b.obj);
      fixed.push("objet du décor masqué");
    }
    const left = blockersNow(heroWX, heroWZ);
    return { fixed, left: reallyHidden(left) ? [...new Set(left.map(fmtBlocker))] : [], blocked };
  }

  function draw(t) {
    // les objets masqués au plan précédent reviennent : le décor est intact
    // pour le plan suivant, qui les réévalue.
    clearMasked();
    const endZone = t >= timeline.endStart;
    const lastScene = timeline.scenes[timeline.scenes.length - 1];
    // une scène s'arrête quand la suivante commence : la marge de 0,3 s
    // faisait dessiner la scène précédente 0,2 s de trop, sous-titre compris.
    const cur = endZone
      ? lastScene
      : timeline.scenes.find((s, i) => t >= s.start && t < (timeline.scenes[i + 1]?.start ?? s.start + s.dur)) || lastScene;
    const idx = timeline.scenes.indexOf(cur);
    // Qui est NOMMÉ dans cette scène : c'est la distribution qui décide qui
    // entre dans le champ, jamais un plan générique à deux.
    const sceneCast = distribution ? castDeScene(cur, distribution) : null;
    const nbPresents = sceneCast
      ? [sceneCast.heros, sceneCast.secondaire, sceneCast.central].filter(Boolean).length
      : 1;
    const local = endZone ? cur.dur : Math.max(0, t - cur.start);
    // Avancement DANS LA SCÈNE : la pose monte du début au milieu, même quand
    // la scène est découpée en plusieurs plans (q repartait à zéro à chacun).
    const sceneQ = Math.min(1, Math.max(0, local / Math.max(0.5, cur.dur)));
    // L'heure vient de la SCÈNE quand le plan la déclare. Sinon, on garde la
    // journée qui défile sur la durée du film.
    const declaredPhase = heurePhase(cur);
    const targetPhase = declaredPhase === null ? t / Math.max(0.001, timeline.total) : declaredPhase;
    const dt = lastDrawT < 0 ? 0 : Math.min(0.25, Math.max(0, t - lastDrawT));
    lastDrawT = t;
    const kmix = dt > 0 ? 1 - Math.exp(-dt / 0.4) : 1;
    phaseShown += (targetPhase - phaseShown) * kmix;
    applyTime(phaseShown);
    // Un seul monde pour toute l'histoire : les scènes se filment sous des
    // angles différents, elles ne changent plus de décor.
    // Le décor suit ce que raconte la scène : marché, parc, bus, couloir,
    // cuisine, école, mairie, maison (sceneSet lit le texte). Le découpage fixe
    // rue → place → terrain → mairie → intérieur → aérien est abandonné :
    // l'image ne montrait plus ce que la scène racontait.
    const setId = api.forceSet || sceneSets[idx] || sceneSet(cur, video, idx);
    applySet(setId);
    // Série 20 : transitions visibles entrée/sortie d'ascenseur.
    const interieur = isIndoorSet(setId);
    const ascenseur = setId === "elevator";
    const couloir = setId === "hallway";
    const setAvant = idx > 0 ? sceneSets[idx - 1] || "" : "";
    const entreeAsc = ascenseur && !!setAvant && setAvant !== "elevator" && !endZone;
    const sortieCouloir = couloir && !!setAvant && setAvant === "elevator" && !endZone;
    const porteSurZoe = ascenseur && !entreeAsc && !!sceneCast?.secondaire && porteCabineOuverte(cur) && !endZone;
    api._trans = { type: "", k: 0 };
    // ---- ascenseur : afficheur d'étage lumineux et portes qui s'ouvrent sur le palier
    {
      const setG = sets.get(setId);
      if (setG && setG.userData.afficheur) {
        const etage = etagesScene[idx] || 1;
        const A = setG.userData.afficheur;
        if (A.etage !== etage) {
          A.etage = etage;
          const x2 = A.canvas.getContext("2d");
          x2.fillStyle = "#10151c"; x2.fillRect(0, 0, 256, 96);
          x2.strokeStyle = "#ffd23f"; x2.lineWidth = 4; x2.strokeRect(5, 5, 246, 86);
          x2.fillStyle = "#ffd23f";
          x2.font = "900 62px Arial, sans-serif";
          x2.textAlign = "center"; x2.textBaseline = "middle";
          x2.fillText("▲ " + etage, 128, 52);
          A.texture.needsUpdate = true;
        }
      }
      // Série 22 : ne chercher les portes QUE pour l'ascenseur et le couloir.
      // Avant, getObjectByName("") renvoyait le groupe du décor lui-même : pg
      // et pd étaient vrais, puis s2.position.x = lerp(undefined, undefined)
      // = NaN sur le groupe de TOUS les autres décors (rue, cuisine, chambre,
      // restaurant, parc, classe...), donc un fond violet vide.
      const portesSet = (ascenseur || couloir) && setG && setG.getObjectByName;
      const pg = portesSet ? setG.getObjectByName(ascenseur ? "porteGauche" : "porteHallG") : null;
      const pd = portesSet ? setG.getObjectByName(ascenseur ? "porteDroite" : "porteHallD") : null;
      if (pg && pd) {
        const localScene = Math.max(0, t - (cur?.start || 0));
        const durScene = cur?.dur || 3;
        let k = 0;
        if (ascenseur) {
          if (entreeAsc || porteSurZoe) {
            // 0,05–0,42 : ouverture ; 0,42–2,15 : le personnage entre ; 2,25–2,60 : fermeture
            if (localScene <= 0.05) k = 0;
            else if (localScene < 0.42) k = (localScene - 0.05) / 0.37;
            else if (localScene < 2.25) k = 1;
            else if (localScene < 2.60) k = 1 - (localScene - 2.25) / 0.35;
            else k = 0;
          } else if (porteCabineOuverte(cur)) k = 1;
          else k = 0;
        } else if (couloir) {
          if (sortieCouloir) {
            // Sortie visible : ouverture, Léo (et Zoé) sortent de la cabine, fermeture.
            const deux = !!sceneCast?.secondaire;
            const tFerm = Math.min(durScene - 0.22, deux ? 2.92 : 2.45);
            if (localScene <= 0.05) k = 0;
            else if (localScene < 0.34) k = (localScene - 0.05) / 0.29;
            else if (localScene < tFerm) k = 1;
            else if (localScene < tFerm + 0.34) k = 1 - (localScene - tFerm) / 0.34;
            else k = 0;
          } else k = 0;
        }
        for (const s2 of [pg, pd]) {
          s2.position.x = lerp(s2.userData.xFerme, s2.userData.xOuvert, clamp(k));
        }
        api._trans = { type: ascenseur ? (entreeAsc ? "entree" : porteSurZoe ? "entreeZoe" : "") : couloir ? (sortieCouloir ? "sortie" : "") : "", k: +clamp(k).toFixed(3) };
      }
    }
    // ---- rideau de fer : la grille du décor d'atelier descend quand le texte
    // parle d'une porte fermée, puis se lève. Le groupe est nommé « rideau ».
    {
      const setG = sets.get(setId);
      const shutter = setG && setG.getObjectByName ? setG.getObjectByName("rideau") : null;
      if (shutter) {
        const txt = String(cur?.narration || "").toLowerCase();
        const wantsDown = /rideau|grille/.test(txt) && /baiss|ferm|clos/.test(txt);
        // fermée au début du plan, levée à mi-plan : on voit le geste, pas
        // seulement une grille immobile
        // planLocal n'existe pas encore ici : on compte depuis le début de la scène.
        const sinceStart = Math.max(0, t - (cur?.start || 0));
        const liftK = wantsDown ? clamp((sinceStart - 0.5) / 1.4) : 1;
        shutter.position.y = (1 - liftK) * 3.0;
      }
    }
    // Chaque décor est construit autour de l'origine : le héros reste au
    // centre. Le cadrage suit le VRAI type du décor : une pièce fermée se filme
    // de l'intérieur (caméra à 2,85 m). Avant, le lieu était forcé à « street »
    // et la caméra restait dehors, à 10 m : elle voyait le plafond de la salle
    // et l'image se lisait comme deux scènes à la fois.
    const placeId = isIndoorSet(setId) ? "interior" : "street";
    // Tous les décors sont bâtis à l'origine : le héros reste au centre. Seul
    // le TYPE de cadrage dépend du lieu (intérieur ou rue).
    const place = PLACES.street;
    // la brume de rue délavait la vue aérienne : on l'écarte selon le lieu
    if (placeId === "aerial") {
      scene.fog.near = 160;
      scene.fog.far = 560;
    } else if (placeId === "interior") {
      scene.fog.near = 80;
      scene.fog.far = 180;
    }
    const shot = planShot(cur, idx, seedBase, timeline.scenes.length);
    let plans = plansOfScene(cur, seedBase, timeline.scenes.length, idx);
    // Série 21 : scène à deux personnages nommés en intérieur → plans à UN
    // personnage alternés (le sujet du verbe, puis l'autre en réaction), avec
    // un deux-plans seulement pour l'entrée, l'échange d'objet et la chute.
    let plansV21 = null;
    let plansSolo3 = false;
    // Série 29 : un beat typé (planType) = UN plan, jamais découpé en plans
    // solo alternés ni en gros plan + plan moyen. La règle « un beat = un plan »
    // de la série 28 passait après et le plan gardait le découpage de la série 23.
    const beatUnPlan = !!cur?.planType;
    // Série 29 : beat à un seul acteur (action, réaction, face) = pas de
    // garde-fou d'occlusion ni de gabarits à deux/trois : ils déplaçaient
    // l'acteur (ou l'objet) hors du centre pour « dégager » un héros caché.
    const beatSolo = beatUnPlan && !["foule", "insert"].includes(String(cur?.planType));
    // Série 29 : un beat solo ne passe plus par les plans alternés de la
    // série 21 (ils masquaient l'acteur du beat ou changeaient la caméra).
    if (beatSolo) plansV21 = null;
    if (interieur && !beatUnPlan && !api.override && !api.poster && !endZone && distribution && sceneCast?.heros && sceneCast?.secondaire && nbPresents === 2) {
      const finScene = timeline.scenes[idx + 1]?.start ?? ((cur?.start || 0) + (cur?.dur || 3));
      const spanScene = Math.max(0.8, finScene - (cur?.start || 0));
      plansV21 = plansDeuxInterieur(cur, idx, timeline.scenes.length, sceneCast, { porteSurZoe, sortieCouloir, entreeAsc, dur: spanScene });
      plans = {
        count: plansV21.count,
        dur: plansV21.dur,
        at: (l) => Math.min(plansV21.count - 1, Math.max(0, Math.floor(l / plansV21.dur))),
      };
    } else if (interieur && !beatUnPlan && !api.override && !api.poster && !endZone && distribution && sceneCast && nbPresents >= 2) {
      // Série 22/23 : plusieurs personnes nommées en intérieur (revenant
      // compris, A1) → un personnage par plan, plan moyen, caméra fixe.
      const finScene3 = timeline.scenes[idx + 1]?.start ?? ((cur?.start || 0) + (cur?.dur || 3));
      const spanScene3 = Math.max(0.8, finScene3 - (cur?.start || 0));
      const p3 = plansSoloExterieur(cur, idx, timeline.scenes.length, sceneCast, { dur: spanScene3 });
      if (p3) {
        plansV21 = p3;
        plansSolo3 = true;
        plans = {
          count: p3.count,
          dur: p3.dur,
          at: (l) => Math.min(p3.count - 1, Math.max(0, Math.floor(l / p3.dur))),
        };
      }
    } else if (interieur && !api.override && !api.poster && !endZone) {
      plans = { count: 1, dur: Math.max(0.6, cur?.dur || 3), at: () => 0 };
    } else if (!interieur && !beatUnPlan && !api.override && !api.poster && !endZone && distribution && sceneCast && nbPresents >= 2) {
      const finSceneE = timeline.scenes[idx + 1]?.start ?? ((cur?.start || 0) + (cur?.dur || 3));
      const spanSceneE = Math.max(0.8, finSceneE - (cur?.start || 0));
      const pExt = plansSoloExterieur(cur, idx, timeline.scenes.length, sceneCast, { dur: spanSceneE });
      if (pExt) {
        plansV21 = pExt;
        plans = {
          count: pExt.count,
          dur: pExt.dur,
          at: (l) => Math.min(pExt.count - 1, Math.max(0, Math.floor(l / pExt.dur))),
        };
      }
    }
    // Série 28 : une réaction est courte (≤ 1,5 s) : la scène se coupe en
    // plans de ~1,3 s, le premier est un visage, le suivant montre l'action.
    if (!endZone && !beatUnPlan && cur?.planType === "reaction" && !api.override && !api.poster) {
      const finR = timeline.scenes[idx + 1]?.start ?? ((cur?.start || 0) + (cur?.dur || 3));
      const spanR = Math.max(0.8, finR - (cur?.start || 0));
      const nR = Math.max(2, Math.round(spanR / 1.3));
      plans = { count: nR, dur: spanR / nR, at: (l) => Math.min(nR - 1, Math.max(0, Math.floor(l / (spanR / nR)))) };
    }
    const pi = endZone ? 0 : plans.at(local);
    const planLocal = endZone ? local : Math.max(0, local - pi * plans.dur);
    // le personnage secondaire nommé dans la scène a droit à son propre plan
    // Le troisième personnage de la distribution (rôle central non revenant)
    // entre comme un invité nommé, avec sa propre apparence.
    // Avec une distribution, AUCUN invité n'est créé : chaque personnage nommé
    // a son propre corps. Avant, la scène 9 dessinait un invité « nom:sara »
    // en plus du maillage « Sara » : deux corps pour un nom, et le revenant
    // n'était plus celui qu'on croyait voir sous le sous-titre.
    const role = endZone || api.poster ? "" : distribution ? (inviteDeScene(cur, sceneCast, sceneGuest(cur)) ? sceneGuest(cur) : "") : sceneGuest(cur);
    const planShotCur = endZone
      ? shot
      : planShotAt(cur, idx, pi, plans.count, seedBase, timeline.scenes.length, !!role, setId, placeId);
    // Jamais trois plans du même cadre d'affilée : deux gros plans qui se
    // suivent se lisent comme une image figée.
    if (!endZone) {
      // jamais trois plans du même cadre d'affilée : on prend le premier
      // cadre différent dans la liste, en gardant un plan du second personnage
      const planKey = `${idx}:${pi}`;
      if (planKey === planKindKey && planKindOverride) {
        // même plan : on reprend le cadre décidé à sa première image
        planShotCur.kind = planKindOverride;
      } else {
        if (shotHist[0] === planShotCur.kind && shotHist[1] === planShotCur.kind) {
          const ALT = ["wide", "medium", "track", "close", "two", "face", "guest"];
          planShotCur.kind = ALT.find((k) => k !== planShotCur.kind && (k !== "guest" || !!role)) || "medium";
        }
        shotHist.unshift(planShotCur.kind);
        if (shotHist.length > 2) shotHist.length = 2;
        planKindKey = planKey;
        planKindOverride = planShotCur.kind;
      }
    }
    const q = clamp(planLocal / Math.max(0.5, plans.dur));
    // « frapper », « appeler » et « emmener » ne se lisent pas en gros plan :
    // le bras sort du cadre et la scène paraît immobile. On ouvre le plan pour
    // montrer le corps entier de celui qui agit.
    const GESTE_LARGE = ["frapper", "appeler", "emmener"];
    if (!endZone && GESTE_LARGE.includes(String(cur?.action || "").toLowerCase())
      && ["close", "face", "insert"].includes(planShotCur.kind)) {
      planShotCur.kind = "medium";
      planKindOverride = "medium";
    }
    // Série 20 : en intérieur, cadrage unique et stable. Deux personnages
    // présents = plan à deux centré ; sinon plan moyen face caméra.
    let planFocV21 = plansV21 ? plansV21.list[Math.min(pi, plansV21.list.length - 1)] : null;
    if (interieur && !api.override && !api.poster && !endZone) {
      planShotCur.kind = distribution && nbPresents >= 2 ? "wide" : "medium";
      planShotCur.cam = "drift";
    }
    if (planFocV21) {
      planShotCur.kind = planFocV21.kind;
      planShotCur.focus = planFocV21.focus;
      planShotCur.cam = "drift";
      planKindKey = `${idx}:${pi}`;
      planKindOverride = planFocV21.kind;
    }
    // Série 28 : le type de plan du beat (action, foule, insert, réaction, face)
    // passe APRÈS tous les choix automatiques : un beat = un plan qui MONTRE
    // le geste (ou l'objet en insert, ou le visage en réaction).
    if (!endZone && cur?.planType) {
      const pt = cur.planType;
      if (pt === "foule") planShotCur.kind = "crowd";
      else if (pt === "action") planShotCur.kind = ["courir", "courir_reculer", "marcher"].includes(String(cur.action || "")) ? "wide" : "medium";
      else if (pt === "insert") planShotCur.kind = (sceneProp(cur) || emojiObjet(cur?.objet)) ? "insert" : "medium";
      else if (pt === "reaction") planShotCur.kind = pi === 0 ? "close" : "medium";
      else if (pt === "face") planShotCur.kind = "close";
      // Série 32 : un insert garde SA caméra d'objet ; les plans à un
      // personnage (Série 21) ne doivent pas la remplacer par le héros.
      if (pt === "insert") planFocV21 = null;
      planKindKey = `${idx}:${pi}`;
      planKindOverride = planShotCur.kind;
    }
    // ce que la scène raconte : courir, se cacher, s'asseoir, pleurer…
    // L'action vient du texte. Un objet nommé sans verbe se tend vers la caméra :
    // le héros ne reste jamais planté, les mains vides, face à l'objectif.
    const namedProp = endZone || api.poster ? "" : sceneProp(cur);
    // Toute scène doit bouger. Sans verbe dans le texte, une rotation d'actions
    // prend le relais, et « reach » est plafonné au quart des scènes.
    const FALLBACK_ACTS = ["walk", "carry", "point", "look", "walk", "jump", "run", "dance"];
    // Le plan peut déclarer le geste de la scène : ce verbe passe avant la
    // lecture du texte. « action: reparer » doit se voir même si la phrase
    // n'écrit pas le mot « répare ».
    const declaredAct = endZone || api.poster ? "" : String(cur?.action || "").toLowerCase().trim();
    let act = endZone || api.poster ? "" : declaredAct || sceneAction(cur);
    if (!act && !endZone && !api.poster) {
      // Sans verbe reconnu, les NOMS de la phrase donnent le geste : un objet
      // nommé se tend, un personnage nommé se montre, un lieu se traverse.
      const hayNoms = `${cur?.narration || ""} ${cur?.text || ""}`.toLowerCase();
      if (namedProp) act = "reach";
      else if (role) act = "point";
      else if (/\b(rue|quartier|mairie|boulangerie|marché|marche|parc|bus|magasin|ville|trottoir|allée|file|place)\b/.test(hayNoms)) act = "walk";
      else act = FALLBACK_ACTS[Math.abs(idx) % FALLBACK_ACTS.length];
    }
    if (act === "reach" && !endZone && Math.abs(idx) % 4 !== 0) act = FALLBACK_ACTS[(idx + 2) % FALLBACK_ACTS.length];
    // Sujet du verbe lu dans le script : seul ce personnage fait le geste,
    // l'autre reagit (regard, hochement, sourire) ou recoit avec 0,3 s de retard.
    const sujetGeste = distribution && cur ? sujetDeScene(cur, distribution) : "heros";
    const reciproque = !!cur && gesteReciproque(cur);
    const destinataireGeste = cur && distribution ? destinataireDeScene(cur, distribution) : "";
    // Série 29 : un invité explicitement sujet (« Mon voisin a tenté ») joue le
    // geste à la place du héros, même quand une distribution existe.
    const inviteSujet = !!role && !!distribution && !!cur?.planType;
    const acteursGeste = !cur ? [] : inviteSujet ? ["invite"] : reciproque ? ["heros", "secondaire"] : [sujetGeste === "tous" ? "heros" : sujetGeste];
    api._geste = { act: act || "", sujet: sujetGeste, acteurs: acteursGeste, reciproque };
    const dir = api.poster ? 1 : plansV21 ? (idx % 2 ? 1 : -1) : (planShotCur.index + idx) % 2 ? 1 : -1;
    // position du personnage secondaire dans les plans qui le montrent.
    // À 0,78 il entrait dans le corps du héros (personnage de 1,3 de large) et
    // lui cachait le visage : il se tient à une épaule et demie.
    let guestX = -1.78 * dir;

    // ---- caméra
    let camPos;
    let target;
    let fov = 46;
    if (planShotCur.kind === "close") {
      // Plus de gros plan pile de face : la caméra se décale à droite (ou à
      // gauche) et regarde le héros de biais. La tête reste sous la moitié de
      // la largeur, mais on voit la joue et l'épaule, comme dans un vrai plan
      // trois-quarts. La caméra glisse pendant le plan au lieu de rester figée.
      camPos = new THREE.Vector3(lerp(3.3, 3.7, ease(q)) * dir, 2.7, lerp(9.6, 8.9, ease(q)));
      target = new THREE.Vector3(-0.45 * dir, 2.2, 0.2);
      fov = 40;
    } else if (planShotCur.kind === "two") {
      // cadre PORTRAIT : à 6,4 le héros poussé à 2 unités sortait par le bord
      // et la scène ne montrait plus qu'un mur.
      camPos = new THREE.Vector3(lerp(-0.3, 0.3, ease(q)), 2.75, 8.4);
      target = new THREE.Vector3(0, 1.9, 0);
      fov = 58;
    } else if (planShotCur.kind === "wide") {
      // plan d'ensemble : le décor compte autant que le personnage
      camPos = new THREE.Vector3(lerp(2.4, -0.8, ease(q)), 4.3, lerp(13.6, 12.4, ease(q)));
      target = new THREE.Vector3(0, 1.55, 0);
      fov = 62;
    } else if (planShotCur.kind === "guest") {
      // plan sur le second personnage : c'est lui que la scène raconte
      camPos = new THREE.Vector3(guestX * 0.4 + dir * 0.35, 2.6, lerp(7.7, 7.0, ease(q)));
      target = new THREE.Vector3(guestX, 1.95, 0.12);
      fov = 47;
    } else if (planShotCur.kind === "city") {
      // plan d'ensemble façon référence : l'avenue vue de haut, maisons alignées
      // de part et d'autre, ville au fond.
      camPos = new THREE.Vector3(lerp(-2.4, 2.2, ease(q)), 10.5, lerp(27, 23.5, ease(q)));
      target = new THREE.Vector3(0, 2.2, -14);
      fov = 56;
    } else if (planShotCur.kind === "face") {
      // visage : tête 43 à 48 % de la largeur (plafond 50 %), torse visible
      // pour lire l'émotion ET la posture, comme les références.
      camPos = new THREE.Vector3(0.06, 2.98, lerp(10.8, 10.0, ease(q)));
      target = new THREE.Vector3(0, 2.28, 0.25);
      fov = 33;
    } else if (planShotCur.kind === "track") {
      // suivi en marche : la caméra marche à côté du héros, à hauteur
      // d'épaule, et garde la même distance pendant qu'il traverse le lieu.
      // La tête reste petite : le cadre couvre tout le corps et le décor.
      camPos = new THREE.Vector3(0, 1.95, 7.4);
      target = new THREE.Vector3(0, 1.72, 0);
      fov = 50;
    } else if (planShotCur.kind === "walk") {
      // le héros marche vers la caméra : il vient à nous dans la rue
      camPos = new THREE.Vector3(0, 2.1, 6.1);
      target = new THREE.Vector3(0, 1.9, -1.2);
      fov = 44;
    } else if (planShotCur.kind === "crowd") {
      // Série 28 : plan de foule élargi et surélevé pour que les 3 rangs de
      // figurants (3+3+2 en quinconce) tiennent ENTIERS dans le cadre.
      camPos = new THREE.Vector3(lerp(0.8, -0.8, ease(q)), 5.4, 20.7);
      target = new THREE.Vector3(0, 1.85, -1.8);
      fov = 46;
    } else if (planShotCur.kind === "top") {
      // plongée à ~45° : assez haute pour voir le sol et la foule, assez
      // inclinée pour que les corps se lisent debout (vue à la verticale, les
      // personnages semblaient couchés sur le côté).
      camPos = new THREE.Vector3(lerp(1.4, -0.8, ease(q)), 7.4, 10.6);
      target = new THREE.Vector3(0, 1.15, 0.6);
      fov = 55;
    } else if (planShotCur.kind === "aerial") {
      // plongée haute MAIS cadrée sur le héros : avant, la caméra visait un
      // point fixe de la ville et le personnage sortait du cadre (terrain vide)
      camPos = new THREE.Vector3(lerp(-4.4, 3.8, ease(q)), lerp(17, 14.5, ease(q)), lerp(13.5, 11, ease(q)));
      target = new THREE.Vector3(0, 1.3, 0.5);
      fov = 58;
    } else if (planShotCur.kind === "insert") {
      // plan « objet + réaction » : l'objet est cadré au premier plan, le
      // personnage reste visible à côté. La caméra ne s'enfonce plus dans le
      // décor (murs, vitrines) et l'objet est toujours dans l'image.
      // recul suffisant : un accessoire fait jusqu'à 2,6 unités de haut, collé
      // à 3,6 il remplissait tout l'écran (le sac bouchait l'image)
      // le cadre portrait ne laissait pas entrer le héros à côté de l'objet :
      // on recule et on élargit pour que les deux tiennent dans l'image.
      camPos = new THREE.Vector3(0.15, 1.65, 8.4);
      target = new THREE.Vector3(0.45, 1.2, 0);
      fov = 46;
    } else {
      // plan moyen : le héros est cadré entier, pieds compris, et il laisse
      // 40 % de décor (20 % au-dessus de la tête, 20 % sous les pieds). À 5,8
      // avec une visée à 1,85 les bottes sortaient par le bas du cadre.
      camPos = new THREE.Vector3(0.5 + 0.4 * dir, 2.15, lerp(7.1, 6.6, ease(q)));
      target = new THREE.Vector3(0, 1.6, 0);
      fov = 46;
    }

    if (api.override) {
      camPos.fromArray(api.override.pos);
      target.fromArray(api.override.target);
      fov = api.override.fov || fov;
    }

    // ---- le lieu : la caméra et le personnage se déplacent dans le même
    // décor. En intérieur, la pièce impose son propre cadrage (plafond bas).
    if (!api.override) {
      if (placeId === "interior") {
        const tight = planShotCur.kind === "face" || planShotCur.kind === "close";
        const b = bornesPiece(setId);
        if (setId === "elevator") {
          // Optique de la cabine : fov 38, axe horizontal, caméra à hauteur
          // de poitrine dans l'ouverture du quatrième mur.
          camPos = new THREE.Vector3(place.x, 1.55, Math.min(place.z + 6.08, 6.24));
          target = new THREE.Vector3(place.x, 1.55, place.z);
          fov = 40;
        } else {
          // la caméra reste DANS la pièce : chaque décor a sa place de caméra
          const camZ = tight ? Math.max(b.camZ - 0.35, (b.z0 || -5) + 0.9) : b.camZ || 9.4;
          camPos = new THREE.Vector3(place.x + 0.25, b.camY || 1.35, place.z + camZ);
          target = new THREE.Vector3(place.x, tight ? 2.5 : 1.83, place.z);
          fov = tight ? b.fovSerre || 40 : b.fov || 40;
        }
        if (plansV21) {
          const focI = planFocV21 ? planFocV21.focus : "";
          if (setId === "elevator") {
            camPos.set(place.x, 1.0, Math.min(place.z + 6.08, 6.24));
            target.set(place.x, 1.0, place.z);
            fov = 40;
          } else if (!focI) {
            // deux-plans (accueil / échange / chute) : visée un peu haute pour
            // dégager le gros titre en haut, les deux personnages restent entiers.
            camPos.set(place.x, 2.18, place.z + (b.camZ || 9.2));
            target.set(place.x, 2.60, place.z);
            fov = 40;
          } else {
            // solo : cadré sur le sujet après placement (voir plus bas)
            camPos.set(place.x, 2.2, place.z + (b.camZ || 9.2));
            target.set(place.x, 2.35, place.z);
            fov = 40;
          }
        }
      } else if (placeId !== "aerial") {
        camPos.x += place.x;
        camPos.z += place.z;
        target.x += place.x;
        target.z += place.z;
      }
      if (plansV21 && (!interieur || plansSolo3)) {
        // Série 22 : plan moyen (extérieur ou 3 nommés sans revenant), caméra fixe (recalculée après la pose).
        camPos.set(place.x, 1.15, place.z + 4.2);
        target.set(place.x, 1.15, place.z);
        fov = 40;
      }
    }

    // les cadres du monde (visage, marche, foule, plongée, aérien) ont leur
    // propre mouvement : un panoramique ne vient pas déplacer leur caméra
    const isWorldCam = planShotCur.kind === "face" || planShotCur.kind === "walk" ||
      planShotCur.kind === "crowd" || planShotCur.kind === "top" || planShotCur.kind === "aerial" ||
      planShotCur.kind === "track";
    if (!plansV21 && planShotCur.cam === "panLeft" && planShotCur.kind !== "close" && !isWorldCam) camPos.x = place.x + lerp(0.9, -0.9, ease(q));
    if (!plansV21 && planShotCur.cam === "panRight" && planShotCur.kind !== "close" && !isWorldCam) camPos.x = place.x + lerp(-0.9, 0.9, ease(q));
    if (!plansV21 && planShotCur.cam === "pullOut" && planShotCur.kind !== "close" && !isWorldCam) camPos.z = place.z + lerp(5.6, 7.2, ease(q));
    if (setId === "elevator" && !api.override) {
      camPos.set(place.x, 1.55, Math.min(place.z + 5.72, 6.2));
      target.set(place.x, 1.55, place.z);
      fov = 40;
    }

    // Plus de secousse ni de saut latéral au changement de plan : la caméra
    // glisse d'un cadre à l'autre sans à-coup (les références restent stables).
    camera.position.copy(camPos);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(target);

    // ---- mise en scène : chaque plan est un vrai déplacement, jamais une pose
    const planDur = Math.max(0.6, plans.dur);
    const pq = endZone ? 0 : clamp(planLocal / planDur);
    const smooth = pq * pq * (3 - 2 * pq); // démarre, marche, ralentit
    const close = planShotCur.kind === "close";
    const isTwo = planShotCur.kind === "two" || planShotCur.kind === "wide";
    const insert = planShotCur.kind === "insert";

    // quand le personnage secondaire nommé est à l'image, l'ami s'efface :
    // dans les plans larges ils occupaient la même place
    const guestInShot = !!role && (planShotCur.kind === "guest" || planShotCur.kind === "wide" || planShotCur.kind === "medium" || isTwo);
    let x0 = 0;
    let x1 = 0;
    // z0 → z1 : le personnage ne se déplace plus seulement de gauche à droite,
    // il avance aussi dans la profondeur (marche vers la caméra, traversée).
    let z0 = 0.05;
    let z1 = 0.05;
    if (close) {
      x0 = 0.05 * dir;
      x1 = 0.14 * dir;
      z0 = z1 = 0.45;
    } else if (isTwo) {
      // large : il traverse le cadre ; duo : il rejoint l'autre personnage
      x0 = (planShotCur.kind === "wide" ? 2.2 : 1.5) * dir;
      x1 = (planShotCur.kind === "wide" ? -1.0 : 1.0) * dir;
      z0 = planShotCur.kind === "wide" ? -0.5 : 0.05;
      z1 = planShotCur.kind === "wide" ? 0.2 : 0.05;
    } else if (planShotCur.kind === "track") {
      // suivi en marche : longue traversée du décor, la caméra le suit
      x0 = -2.4 * dir;
      x1 = 2.4 * dir;
      z0 = z1 = 0.4;
    } else if (insert) {
      // le héros s'approche de l'objet : il traverse le cadre au lieu de poser
      // à côté (un plan d'objet immobile ne montre aucun mouvement).
      // Trajet plus court : à −2,0 le héros sortait par la gauche du cadre
      // portrait et le plan ne montrait plus qu'un mur et un objet.
      x0 = -1.1 * dir;
      x1 = -0.3 * dir;
      z0 = -0.1;
      z1 = 0.35;
    } else if (planShotCur.kind === "guest") {
      // le héros s'efface : la caméra est sur l'autre personnage (et il reste
      // dans le cadre portrait, sinon la scène se jouait hors champ)
      x0 = 1.6 * dir;
      x1 = 1.45 * dir;
    } else if (planShotCur.kind === "city") {
      // il reste au premier plan, petit dans la ville
      x0 = 0.6 * dir;
      x1 = 0.35 * dir;
      z0 = z1 = 0.5;
    } else if (planShotCur.kind === "face") {
      // visage cadré de près : il avance à peine, le cadre tient sa tête
      x0 = 0.06 * dir;
      x1 = 0.1 * dir;
      z0 = z1 = 0.45;
    } else if (planShotCur.kind === "walk") {
      // il arrive de loin et vient vers la caméra, sur toute la profondeur
      x0 = 0.15 * dir;
      x1 = -0.05 * dir;
      z0 = -3.6;
      z1 = 0.6;
    } else if (planShotCur.kind === "aerial") {
      // vu de très haut : il traverse la place, petit dans l'image
      x0 = 0.9 * dir;
      x1 = 0.3 * dir;
      z0 = z1 = 0.9;
    } else if (planShotCur.kind === "top") {
      x0 = 0.5 * dir;
      x1 = -0.2 * dir;
      z0 = z1 = 1.5;
    } else if (planShotCur.kind === "crowd") {
      x0 = 0.8 * dir;
      x1 = 0.2 * dir;
      z0 = z1 = 2.4;
    } else {
      // plan moyen : il entre d'un côté et repart de l'autre, avec un vrai
      // trajet dans la profondeur (il ne reste plus figé face à l'objectif)
      x0 = 2.0 * dir;
      x1 = -1.0 * dir;
      z0 = -0.8;
      z1 = 0.35;
    }
    // Série 20 : en intérieur, le personnage reste à sa place de scène (pas de
    // va-et-vient ni de glissement latéral) ; seules les transitions
    // d'ascenseur le déplacent, plus bas.
    if (interieur && !api.override && !api.poster && !endZone) {
      x0 = x1 = 0;
      z0 = z1 = 0.05;
    }
    // Une scène quasi immobile (moins d'une unité de trajet) n'existe plus :
    // on ouvre le trajet à 1,2 unité et l'action prend le relais.
    if (!endZone && !api.poster && !interieur && planShotCur.kind !== "insert" && planShotCur.kind !== "guest") {
      const span = Math.abs(x1 - x0);
      if (span < 1.2) x1 = x0 + (span < 0.01 ? 1.2 : Math.sign(x1 - x0) * 1.2);
    }
    if (api.poster) {
      // pose de couverture : les deux personnages côte à côte, sans déplacement,
      // centrés pour qu'aucun ne soit coupé par le bord de l'image
      x0 = x1 = 0.6;
      guestX = -1.3;
      z0 = z1 = 0.05;
    }
    // Série 29 : un beat typé reste sur place, sauf marcher / courir. Le
    // personnage ne traverse plus le cadre pendant un geste : la pose se lit
    // au milieu du plan, à la même place du début à la fin.
    if (!endZone && cur?.planType) {
      const actStr = String(act || "");
      if (actStr === "marcher" || actStr === "courir" || actStr === "courir_reculer") {
        x0 = 0.9 * dir; x1 = -0.4 * dir; z0 = z1 = 0.05;
      } else {
        x0 = x1 = 0.05 * dir; z0 = z1 = 0.05;
      }
    }
    // certaines actions se jouent sur place (s'asseoir, dormir), d'autres
    // allongent le trajet (courir, sauter, marcher) : le héros se déplace
    // plus ou moins loin selon ce que raconte la scène
    const actMove =
      act === "sit" || act === "sleep" ? 0.2
        : act === "hide" ? 0.6
        : act === "fall" ? 0.35
        : act === "dance" ? 0.45
        : act === "run" ? 1.7
        : act === "walk" ? 1.3
        : act === "jump" ? 1.35
        // gestes sur place : réparer, frapper, poser, donner, appeler…
        // Le personnage avance peu, sinon il sortait du cadre pendant l'action.
        : act === "rouler" ? 1.45
        : act === "pousser" ? 0.95
        : act === "reparer" || act === "frapper" || act === "poser" || act === "regarder"
          || act === "parler" || act === "appeler" || act === "donner"
          || act === "montrer" || act === "barriere" || act === "emmener" ? 0.32
        : 1;
    const heroX = endZone ? 0.1 : lerp(x0, x0 + (x1 - x0) * actMove, smooth);
    const heroZ = endZone ? 0.05 : lerp(z0, z1, smooth);
    // dérivée de la courbe : la vitesse réelle commande l'amplitude de la foulée
    const speed = endZone ? 0 : (Math.hypot(x1 - x0, z1 - z0) * (6 * pq * (1 - pq))) / planDur;
    const walkAmt = clamp(speed / 1.15);
    // la foulée suit le chemin réellement parcouru, pas seulement l'axe X
    const stridePhase = (heroX - x0 + (heroZ - z0)) * 9.2;

    hero.root.position.x = heroX + place.x;
    hero.root.position.z = heroZ + place.z;
    // un personnage ne rentre jamais dans un mur : on le garde dans la pièce
    {
      const bp = bornesPiece(setId);
      if (bp.ferme) {
        hero.root.position.x = Math.max(bp.x0 + 0.78, Math.min(bp.x1 - 0.78, hero.root.position.x));
        hero.root.position.z = Math.max(bp.z0 + 0.55, Math.min(bp.z1 - 0.75, hero.root.position.z));
      }
    }
    // positions monde : les garde-fous de cadrage raisonnent dans le lieu
    const heroWX = hero.root.position.x;
    const heroWZ = hero.root.position.z;

    // suivi en marche : la caméra se replace à côté de lui à chaque image,
    // même distance, même hauteur. Le décor défile, le sujet reste stable.
    if (planShotCur.kind === "track" && !api.override && placeId !== "interior") {
      camPos.set(heroWX + 2.8 * dir, 1.95, heroWZ + 6.8);
      target.set(heroWX, 1.72, heroWZ - 0.3);
      camera.position.copy(camPos);
      camera.lookAt(target);
    }
    // Pendant une action qui déplace le héros, la caméra le suit aussi en plan
    // moyen : il traverse l'image au lieu de poser devant l'objectif. Le cadre
    // reste trois-quarts (caméra décalée de 1,7 unité).
    const movingAct = act === "run" || act === "walk" || act === "jump" || act === "carry" || act === "throw" || act === "dance" || act === "pousser" || act === "rouler" || act === "marcher" || act === "emmener";
    if (movingAct && planShotCur.kind === "medium" && !api.override && placeId !== "interior") {
      camPos.set(heroWX + 1.7 * dir, 2.15, heroWZ + 8.4);
      target.set(heroWX - 0.2 * dir, 1.72, heroWZ - 0.1);
      camera.position.copy(camPos);
      camera.lookAt(target);
    }

    // la caméra accompagne le personnage : il ne sort jamais du cadre
    if (!api.override && planShotCur.kind !== "close" && planShotCur.kind !== "guest" && planShotCur.kind !== "city" && planShotCur.kind !== "track" && !isWorldCam) {
      if (placeId === "interior" && !plansV21) {
        // Série 19 : en intérieur la caméra suit le personnage (même décalage
        // latéral imprimé à la visée et à la caméra) : il reste centré, entier.
        const hxSuivi = hero.root.visible ? hero.root.position.x : partner.root.visible ? partner.root.position.x : ghost && ghost.root.visible ? ghost.root.position.x : target.x;
        const dxSuivi = hxSuivi - target.x;
        target.x += dxSuivi;
        camera.position.x += dxSuivi;
      } else target.x += (heroX - target.x) * 0.42;
      camera.lookAt(target);
    }

    // le second personnage n'apparaît que dans les plans qui le contiennent
    // entièrement (large / duo) : en plan moyen, il était coupé par le bord
    // dans un plan à deux, le second personnage nommé prend la place de l'ami
    // générique : deux apparences distinctes, côte à côte, jamais trois corps.
    // Deux nommés ou plus : plan large. Trois : le troisième recule d'un pas
    // (profondeur), les deux premiers restent côte à côte.
    if (!plansV21 && distribution && nbPresents >= 2 && !cur?.planType) planShotCur.kind = "wide";
    // Série 23 : un personnage par plan, carton de fin compris.
    const showPartner = !endZone && (plansV21
      ? planFocV21.focus === "secondaire" || planFocV21.focus === ""
      : (sceneCast
          ? !!sceneCast.secondaire || (api.poster && !sceneCast.secondaire && nbPresents < 2)
          : api.poster || isTwo) && !guestInShot && !(isTwo && role));
    partner.root.visible = !!showPartner;
    let partnerWalk = 0;
    let partnerX = 0;
    if (showPartner) {
      // l'autre personnage reste toujours du côté opposé : jamais l'un dans l'autre
      partnerX = heroX + (interieur ? -2.0 * dir : isTwo ? lerp(-2.2, -1.15, smooth) * dir : -1.75 * dir);
      // garde-fou : deux personnages ne partagent jamais la même place (une jupe
      // fait 1,4 de large, pas 1,0)
      if (Math.abs(partnerX - heroX) < 1.5) partnerX = heroX + (partnerX >= heroX ? 1.5 : -1.5);
      partnerWalk = isTwo ? clamp((1.05 * (6 * pq * (1 - pq))) / planDur / 1.15) : 0;
      partner.root.position.set(partnerX + place.x, 0, 0.12 + place.z);
      {
        const bp = bornesPiece(setId);
        if (bp.ferme) partner.root.position.x = Math.max(bp.x0 + 0.78, Math.min(bp.x1 - 0.78, partner.root.position.x));
      }
      partner.root.rotation.y = 0.55 * dir;
      // Série 20 : en intérieur, les places sont fixes et symétriques (gabarit
      // à deux plus bas) ; ni poussée d'écran ni repli qui changeaient de côté
      // d'une image à l'autre.
      if (!interieur) {
        // deux corps ne se touchent jamais à l'écran
        separateOnScreen(hero, partner, 0.5);
        // Même règle pour le second nommé : un mur ne doit pas le cacher.
        if (partner.root.visible && !vueLibre(partner.root.position.x, partner.root.position.z, 2.1, partner.root)) {
          const repli = partner.root.position.clone();
          let pose = false;
          for (const d of [0.9, 1.5, 2.2]) {
            for (const sg of [1, -1]) {
              const nx = heroX + place.x + sg * d;
              if (vueLibre(nx, repli.z, 2.1, partner.root)) { partner.root.position.x = nx; pose = true; break; }
            }
            if (pose) break;
          }
          if (!pose) partner.root.position.copy(repli);
        }
      }
    }

    // Série 22 : en intérieur, un seul nommé présent (le secondaire sans le
    // héros) → la caméra se recentre sur lui après son placement.
    if (!api.override && placeId === "interior" && !plansV21 && !sceneCast?.heros && partner.root.visible) {
      const dxP = partner.root.position.x - target.x;
      target.x += dxP;
      camera.position.x += dxP;
      camera.lookAt(target);
    }
    // Série 21 : places fixes et continuité entre les plans (même côté que le
    // deux-plans de la série 20 : Léo à gauche si idx pair, à droite sinon).
    if (plansV21 && planFocV21) {
      const enCabV21 = setId === "elevator";
      const ecartV21 = enCabV21 ? 1.5 : 1.76;
      const hGaucheV21 = dir < 0;
      hero.root.position.x = place.x + (hGaucheV21 ? -1 : 1) * (ecartV21 / 2);
      hero.root.position.z = (enCabV21 ? 0.15 : 0.05) + place.z;
      partner.root.position.x = place.x + (hGaucheV21 ? 1 : -1) * (ecartV21 / 2);
      partner.root.position.z = (enCabV21 ? 0.15 : 0.12) + place.z;
      hero.root.rotation.y = hGaucheV21 ? 0.62 : -0.62;
      partner.root.rotation.y = hGaucheV21 ? -0.62 : 0.62;
      // un personnage par plan : l'autre sort du champ dès le début du plan
      if (planFocV21.focus === "heros") partner.root.visible = false;
      else if (planFocV21.focus === "secondaire") hero.root.visible = false;
    }

    // ---- regard : vers l'autre, vers l'accessoire, ou de côté — jamais dans l'objectif
    const lookX = planShotCur.kind === "guest" ? guestX : showPartner ? partnerX : insert ? 1.5 : 3.2;
    // ces trois cadres sont frontaux : s'il regardait ailleurs, la caméra ne
    // verrait que sa joue (le visage était tourné à 70° en gros plan)
    // le gros plan est un plan de visage : il regarde la caméra, sinon on ne
    // voyait que ses cheveux de profil
    const facingCam = planShotCur.kind === "close" || planShotCur.kind === "face" || planShotCur.kind === "walk" || planShotCur.kind === "crowd";
    // trois-quarts léger (≤ 35°) : le visage reste lisible sous les cheveux
    const yaw = endZone
      ? -0.35 + Math.sin(t * 0.6) * 0.06
      : interieur
        ? (showPartner ? clamp(Math.atan2((partnerX - heroX) || 1, 2.4) * 0.5, -0.3, 0.3) : 0)
        : facingCam
          ? 0.05 * dir
          : clamp(Math.atan2(lookX - heroX, 2.9) * 1.15 + dir * 0.12, -0.62, 0.62);
    // en plan « marche vers nous », il vient de face : pas de trois-quarts
    const bodyYaw = interieur ? 0 : facingCam ? 0.03 * dir : endZone ? -0.15 : clamp(yaw * 0.42, -0.3, 0.3);
    // Aucun plan ne laisse le héros immobile face caméra plus de 1,2 s : passé
    // ce délai il pivote en trois-quarts et repart, comme dans les références.
    // Série 20 : en intérieur, il reste face à l'action (pas de demi-tour gratuit).
    const restless = !endZone && !interieur && facingCam && planLocal > 1.2;
    const turnK = restless ? clamp((planLocal - 1.2) / 0.35) : 0;
    hero.root.rotation.y = interieur ? bodyYaw : bodyYaw + turnK * (planShotCur.kind === "close" ? 0.22 : 0.62) * dir;

    // ---- animation des personnages
    const sched = cur ? wordSchedule(cur.narration, cur.dur) : [];
    // la bouche ne s'ouvre que sur une vraie réplique entre guillemets :
    // la narration est une voix off, le personnage n'a pas à mâcher pendant 90 s
    const quoted = /[«"]/.test(cur?.narration || "");
    const talk = endZone || !quoted ? 0 : mouthAt(sched, local);
    // le personnage ne saute plus à chaque changement de scène : il continue
    // simplement de marcher et de parler.
    const jump = 0;

    const speaking = talk > 0.02;
    poseCharacter(hero, {
      t,
      // le corps ne s'arrête jamais : une action de scène fait marcher, courir
      // ou sauter ; sinon il garde une foulée vivante
      walk: interieur ? 0 : clamp(walkAmt + (restless ? 0.5 : 0) + (act ? 0.18 : 0)),
      phase: stridePhase + (restless ? t * 2.4 : 0),
      talk,
      // les mains ne bougent que sur les mots : plus de gesticulation gratuite
      gesture: endZone ? 0.2 + Math.sin(t * 1.6) * 0.05 : talk * 0.5 + (restless ? 0.18 : 0),
      gestureL: endZone ? 0.14 : talk * 0.22,
      lean: interieur ? 0 : walkAmt * 0.08 + (speaking ? Math.sin(t * 0.9) * 0.018 : 0) + (restless ? 0.05 : 0),
      gaze: yaw - bodyYaw - turnK * 0.5 * dir,
      jump,
      mood: endZone ? "happy" : emotionDeScene(cur),
      still: !endZone && !speaking && !act && !restless,
    });
    // Le geste va au personnage NOMMÉ par la phrase, pas toujours au héros :
    // « Marc frappe » faisait frapper Léo ; Marc restait les bras baissés et
    // l'image ne montrait aucun geste, même avec 71,6° dans les données.
    // Le geste se joue sur le héros : c'est le corps au centre de l'image.
    // Le revenant le rejoue de son côté quand il est là (bloc du fantôme).
    const herosFaitGeste = !!act && (!distribution || acteursGeste.includes("heros"));
    if (herosFaitGeste) applyAction(hero, act, t, sceneQ);
    else if (act && distribution) {
      if (destinataireGeste === "heros" && /^(donner|tendre|montrer)$/.test(String(act))) {
        if (local > 0.35) applyAction(hero, "recevoir", t - 0.35, sceneQ);
        else applyAction(hero, "reagir", t, sceneQ);
      } else applyAction(hero, "reagir", t, sceneQ);
    }
    // Sur un vélo, on regarde DEVANT soi : le modèle du vélo est posé le long
    // de l'axe X, le cavalier doit donc se tourner de 90° dans le sens de la
    // marche. Sans cela il restait assis de face, comme sur une chaise.
    if (act === "rouler") hero.root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;

    // la silhouette suit le héros : décalage court, et elle reste posée au sol
    // (base à 0,35 : le plan écrasé mesure 0,70 de haut).
    if (hasDouble && !endZone && !api.poster) {
      // l'écart dépend du cadre : en gros plan elle reste collée à lui, en plan
      // large elle marche à côté, sinon elle sortait de l'image.
      const gapK = planShotCur.kind === "close" || planShotCur.kind === "face" ? 0.55
        : planShotCur.kind === "wide" || planShotCur.kind === "city" || planShotCur.kind === "track" ? 0.95
          : 0.72;
      const lag = (gapK + Math.sin(t * 0.8) * 0.06) * (dir >= 0 ? -1 : 1);
      shadowDouble.visible = true;
      shadowDouble.position.set(heroWX + lag, 0.35 + Math.sin(t * 2.1) * 0.015, heroWZ + 0.12);
      shadowDouble.rotation.set(0, hero.root.rotation.y, 0);
    } else {
      shadowDouble.visible = false;
    }

    // le second personnage nommé entre dans le champ : plan sur lui, ou plan large
    if (role) {
      const g = guestFor(role);
              const showGuest = planShotCur.kind === "guest" || planShotCur.kind === "wide" || planShotCur.kind === "medium" || isTwo || (!!cur?.planType && !["foule", "insert"].includes(String(cur.planType)));
      for (const [id, cast] of guestCast) cast.root.visible = !!(showGuest && id === role);
      if (showGuest) {
        // le second personnage se tourne VRAIMENT vers le héros, avance d'un
        // pas et répond : deux personnages qui se font face, pas deux statues.
        // En plan à deux il prend la place opposée, pour qu'on les voie ensemble.
        // comme le revenant, l'invité se place par rapport au héros : à
        // l'origine, il se retrouvait devant lui et lui cachait le visage.
        const gx = heroX + (isTwo ? -1.9 * dir : guestX + 0.22 * smooth * dir);
        g.root.position.set(gx + place.x, 0, -0.15 + place.z);
        const faceYaw = Math.atan2(heroX + place.x - (gx + place.x), Math.max(0.25, heroZ + 0.15));
        g.root.rotation.y = clamp(faceYaw, -1.2, 1.2);
        separateOnScreen(hero, g, 0.36);
        poseCharacter(g, {
          t: t + 0.7,
          walk: 0.28 + (quoted ? 0.12 : 0),
          phase: t * 3.1,
          talk: quoted ? talk : 0,
          gesture: quoted ? 0.55 + Math.sin(t * 3.4) * 0.22 : 0.12,
          gestureL: quoted ? 0.3 : 0,
          lean: 0.03,
          gaze: -0.1,
          mood: emotionDeScene(cur),
          still: false,
        });
        // Le GESTE va au personnage qu'on regarde : dans un plan « guest »,
        // c'est le passant qui frappe ou appelle, sinon l'action était jouée
        // par le héros hors champ et l'image restait immobile (n8, n23, n37).
        if (act) applyAction(g, act === "rouler" ? "regarder" : act, t + 0.3, sceneQ);
      }
    } else if (guestCast.size) {
      for (const [, cast] of guestCast) cast.root.visible = false;
    }

    // le fantôme du titre : une scène sur deux au moins, même si son nom n'est
    // pas écrit. Il flotte légèrement et se tient du côté opposé au figurant.
    // Série 23 : le fantôme est caché dès que la scène ne le nomme pas (sinon
    // il restait visible d'une scène à l'autre, en deuxième personnage).
    const wantGhost = !endZone && !api.poster && (distribution
      ? !!sceneCast?.central
      : ghostScenes.has(idx) || cur?.qui === "revenant");
    {
      if (wantGhost) {
        const g = ghostFor();
        const side = role ? 1 : -1;
        // Toujours côté caméra (z positif : jamais derrière le héros) et à une
        // distance qui suit le cadre. Un gros plan rapproche la caméra : à 2,3
        // d'écart, le fantôme sortait du champ. 2,2 large · 1,5 moyen · 0,95 serré.
        // Il se tient FRANCHEMENT à côté du héros, à la même profondeur que
        // lui : il ne passe plus devant son visage. Avant, en plan serré, il
        // était à 0,95 m DEVANT le héros, donc plus près de la caméra que lui :
        // la perspective le rendait énorme et recouvrait le héros.
        const kind = planShotCur?.kind || "medium";
        const dist = kind === "close" || kind === "face" ? 1.35 : kind === "wide" ? 2.3 : 1.85;
        // Le revenant se place À CÔTÉ DU HÉROS, jamais autour de l'origine :
        // sans heroX il restait planté au milieu du décor, et quand le héros
        // marchait vers lui, les deux corps se superposaient (le revenant
        // cachait le visage du héros à 26 s et à 62 s).
        // Le décalage se fait sur la perpendiculaire à l'axe caméra → héros, à
        // la même profondeur : un décalage en x du monde le laissait devant le
        // héros sur les plans de trois quarts (132 images au balayage).
        const off = offAxisFrom(heroX + place.x, heroZ + place.z);
        const gx = heroX + place.x + off.px * dist * off.sign;
        const gz = heroZ + place.z + off.pz * dist * off.sign;
        g.root.position.set(gx, 0.06 + Math.sin(t * 1.7) * 0.03, gz);
        g.root.rotation.y = Math.atan2(heroX + place.x - gx, heroZ + place.z - gz);
        // Quand c'est lui qui joue le geste, il s'ouvre d'un quart de tour vers
        // la caméra : de profil, le bras levé passe derrière le corps.
        if (act) g.root.rotation.y *= 0.35;
        g.root.visible = true;
        // Deux corps à la même place : le revenant prend le côté libre.
        if (partner.root.visible) separateOnScreen(partner, g, 0.5);
        // Puis il sort de derrière un mur : on l'essaie de l'autre côté de
        // l'axe caméra et plus loin, jusqu'à ce que la vue soit libre.
        if (!vueLibre(g.root.position.x, g.root.position.z, 2.1, g.root)) {
          const repli = g.root.position.clone();
          let pose = false;
          for (const d of [1.0, 1.6, 2.4]) {
            for (const sg of [off.sign, -off.sign]) {
              const nx = heroX + place.x + off.px * (dist + d) * sg;
              const nz = heroZ + place.z + off.pz * (dist + d) * sg;
              if (vueLibre(nx, nz, 2.1, g.root)) {
                g.root.position.set(nx, repli.y, nz);
                g.root.rotation.y = Math.atan2(heroX + place.x - nx, heroZ + place.z - nz);
                if (act) g.root.rotation.y *= 0.35;
                pose = true;
                break;
              }
            }
            if (pose) break;
          }
          if (!pose) g.root.position.copy(repli);
        }
        separateOnScreen(hero, g, 0.5);
        // Le revenant et le second nommé se posaient l'un sur l'autre :
        // recouvrement mesuré jusqu'à 100 % de la plus petite boîte.
        if (showPartner) separateOnScreen(partner, g, 0.5);
        const halo = g.root.getObjectByName("ghostHalo");
        if (halo) halo.rotation.y = t * 0.6;
        poseCharacter(g, {
          t: t + 1.3,
          walk: 0.16,
          phase: t * 2.1,
          talk: 0,
          gesture: 0.18 + Math.sin(t * 1.4) * 0.1,
          gestureL: 0.1,
          lean: 0.02,
          gaze: -0.15,
          mood: emotionDeScene(cur),
          still: false,
        });
        // Le revenant joue le MÊME geste que le héros : les deux se penchent
        // sur le vélo, ou tendent une main. Sans cela il restait planté à
        // côté de l'action, comme une statue.
        // « rouler » est réservé au cavalier : lui reste debout et regarde.
        if (act && distribution) {
          if (reciproque || acteursGeste.includes("central")) applyAction(g, act === "rouler" ? "regarder" : act, t + 0.15, sceneQ);
          else applyAction(g, "reagir", t + 1.3, sceneQ);
        } else if (act) applyAction(g, act === "rouler" ? "regarder" : act, t + 0.5, sceneQ);
        // Série 22 : en plan solo extérieur, un seul personnage à l'image.
        const focusExtG = plansV21 && (!interieur || plansSolo3) && planFocV21 ? planFocV21.focus : "";
        if (focusExtG && focusExtG !== "central") {
          g.root.visible = false;
        } else if (focusExtG === "central") {
          g.root.position.set(place.x, 0.06 + Math.sin(t * 1.7) * 0.03, place.z + 0.05);
          g.root.rotation.y = 0.12;
          g.root.visible = true;
          separateOnScreen(g, hero, 0.5);
        }
      } else if (ghost) {
        ghost.root.visible = false;
      }
    }

    // Dernière image : l'enfant près du vélo rouge, face caméra. Deux
    // personnages debout côte à côte ne racontaient pas la fin.
    const finVelo =
      lastScene?.objet === "velo" ||
      /\bvelo|bicyclette/.test(
        `${lastScene?.narration || ""} ${lastScene?.text || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      );
    if (endZone && finVelo) {
      const kid = kidFor();
      kid.root.visible = true;
      // La chute : Lila MONTE sur le vélo et roule quelques mètres dans le
      // cadre. Avant, l'enfant était debout à côté et la phrase « Lila roule
      // sur le vélo rouge » n'avait pas d'image.
      // Elle démarre à 2,3 m du héros et s'éloigne : avec un départ à 1,5 m
      // elle passait DEVANT lui et les deux corps se confondaient (n173 : on
      // croyait que le héros était sur le vélo ; n176 : les silhouettes).
      const roll = clamp(planLocal / Math.max(0.8, plans.dur)) * 1.2;
      const kx = heroX - (2.3 + roll) * dir;
      // un peu en avant du héros : elle passe devant et ne se superpose pas
      const kz = heroZ + 0.45;
      kidRide.on = true;
      kidRide.x = kx;
      kidRide.z = kz;
      kidRide.dir = dir;
      kid.root.position.set(kx + place.x, 0, kz + place.z);
      // elle regarde devant elle, dans le sens de la course
      kid.root.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      // Un seul enfant sur le vélo : ni le revenant ni l'ami ne doivent entrer
      // dans l'image de fin et se mêler à elle.
      partner.root.visible = false;
      if (ghost) ghost.root.visible = false;
      // La caméra de la chute cadre les DEUX personnages : le héros à droite,
      // l'enfant sur le vélo à gauche, séparés par une bonne largeur.
      if (!api.override) {
        // 12 m de recul : à 9,6 le vélo de 1,9 m sortait du cadre à droite et
        // la tête du héros touchait le bord. Le portrait est étroit.
        const mid = (heroX + place.x + kx + place.x) / 2;
        camPos.set(mid + 0.2 * dir, 2.4, heroZ + place.z + 12.0);
        target.set(mid, 1.7, kz - 0.2);
        camera.position.copy(camPos);
        camera.lookAt(target);
      }
      poseCharacter(kid, {
        t: t + 0.4,
        walk: 0,
        phase: 0,
        talk: 0,
        gesture: 0.5 + Math.sin(t * 1.5) * 0.12,
        gestureL: 0.12,
        lean: 0.02,
        gaze: 0.05,
        mood: "happy",
        still: false,
      });
      // la pose du cavalier : assise sur la selle, jambes sur les pédales
      applyAction(kid, "rouler", t, pq);
      // le héros la regarde : il se tourne vers elle et se penche un peu.
      // Sans cela il restait droit, face caméra, pendant que l'enfant roulait.
      // il se tourne VRAIMENT vers elle (angle calculé, pas un 90° au hasard)
      hero.root.rotation.y = Math.atan2(kx - heroX, 0.6);
      applyAction(hero, "regarder", t, pq);
    } else if (finalKid) {
      finalKid.root.visible = false;
    }

    // foule de figurants dans la rue : les plans larges doivent être habités
    if (currentSet === "street" || currentSet === "shopfront" || currentSet === "world") {
      buildCrowd();
      // la foule suit le lieu : elle marche devant la mairie ou sur le terrain
      crowdGroup.position.set(place.x, 0, place.z);
      // jamais de figurant dans un insert, un visage ou un plan serré : il
      // passait devant l'objet et se faisait couper en deux
      const crowdKinds = ["wide", "crowd", "aerial", "top", "city", "medium"];
      // Série 29 : une foule aérée compte 5 à 7 figurants au plus, sur DEUX
      // rangées en quinconce (fond plus loin donc plus haut dans l'image),
      // jamais une seule rangée serrée.
      const estFoule = !endZone && cur?.planType === "foule";
      const nbFigFoule = Math.max(5, Math.min(7, Number(cur?.figurants) || 7));
      // Écart latéral entre voisins : ≥ 1,6 exigé (2,8 pour une foule aérée).
      let ecartFoule = 2.8;
      const RANG_FOULE = [-1.2, -4.0]; // rangée avant, rangée arrière (fond plus haut)
      // Deux figurants au plus en décor normal, aucun en intérieur, plus rares la nuit.
      const nbFig = estFoule
        ? nbFigFoule
        : distribution
          ? figurantsDe({ interieur: isIndoorSet(currentSet), heure: cur?.heure || "jour", presents: nbPresents })
          : 99;
      crowdGroup.visible = estFoule ? planShotCur.kind === "crowd" && placeId !== "interior" : crowdKinds.includes(planShotCur.kind) && placeId !== "interior" && nbFig > 0;
      if (crowdGroup.visible) {
        const actFoule = cur?.action || (cur?.planType === "foule" ? "crier" : "marcher");
        ecartFoule = 2.8;
        for (let i = 0; i < crowd.length; i++) {
          const p = crowd[i];
          p.c.root.visible = i < nbFig;
          if (estFoule) {
            // Deux rangées en quinconce : les indices pairs devant (z = -1,35),
            // les impairs derrière (z = -2,75). Chaque voisin est à ECART_FOULE
            // sur une grille alternée : aucun corps ne se touche à l'image et
            // la rangée du fond est plus haute (perspective).
            const k = i - (nbFig - 1) / 2;
            const rangee = i % 2;
            const x = k * ecartFoule;
            const z = rangee === 0 ? RANG_FOULE[0] : RANG_FOULE[1];
            p.c.root.position.set(x, 0, z);
            p.c.root.rotation.y = 0;
            poseCharacter(p.c, {
              t: t + p.ph,
              walk: 0,
              phase: 0,
              talk: actFoule === "crier" || actFoule === "parler" ? 0.8 : 0,
              gesture: 0,
              gestureL: 0,
              lean: 0,
              gaze: 0,
              mood: emotionDeScene(cur),
              still: false,
            });
            applyAction(p.c, actFoule, t + i * 0.13, q);
            if (actFoule === "applaudir") {
              // En foule, mains levées au-dessus de la tête (au lieu des bras
              // tendus sur les côtés du plan solo) : les silhouettes restent
              // compactes et ne se touchent jamais à l'image.
              const fA = Math.sin((t + i * 0.13) * 11);
              p.c.armL.rotation.x = -2.15 - fA * 0.25;
              p.c.armR.rotation.x = -2.15 + fA * 0.25;
              p.c.armL.rotation.z = 0.4;
              p.c.armR.rotation.z = -0.4;
            }
            continue;
          }
          // les figurants parcourent toute la rue, pas un petit tronçon
          const span = CROWD_SPAN;
          const x = -13 + ((((p.base + t * p.speed * p.dir) + 13) % span) + span) % span;
          p.c.root.position.set(x, 0, p.z);
          p.c.root.rotation.y = p.dir > 0 ? 1.15 : -1.15;
          poseCharacter(p.c, {
            t: t + p.ph,
            walk: 0.8,
            phase: x * 9.2 * (p.dir > 0 ? 1 : -1),
            talk: 0,
            gesture: 0,
            gestureL: 0,
            lean: 0,
            gaze: p.dir > 0 ? 0.5 : -0.5,
            mood: "neutral",
            still: true,
          });
        }
      }
      // Série 28 : caméra du plan de foule, reculée juste assez pour que les
      // nbFig figurants (5 à 12) tiennent tous entiers en largeur.
      if (estFoule && planShotCur.kind === "crowd") {
        try {
          const demiLargeur = ((nbFig - 1) / 2) * ecartFoule + 1.35;
          const zC = Math.max(16, (demiLargeur / (Math.tan(23 * Math.PI / 180) * (1080 / 1920))) * 1.04);
          camera.position.set(lerp(0.8, -0.8, ease(q)), 5.4, zC);
          camera.fov = 46;
          camera.updateProjectionMatrix();
          camera.lookAt(0, 1.85, -1.8);
        } catch {}
      }
      // voitures : la rue vit derrière le personnage
      const cars = sets.get(currentSet)?.userData.cars || [];
      for (const { car, speed: cs, start, wheels } of cars) {
        car.position.x = -34 + ((((start + t * cs) + 34) % 68) + 68) % 68;
        // les roues tournent à la vitesse réelle de la voiture
        const spin = (t * cs) / 0.46;
        for (const w of wheels) w.rotation.y = spin;
      }
    } else {
      crowdGroup.visible = false;
    }

    // ---- un insert montre l'objet : le héros sort du champ au lieu de remplir
    // l'objectif de sa tête (c'était le cas des « SAC VIDE » et « PHOTO FLOUE »)
    // l'objet accompagne l'action : il n'y a plus de plan « objet seul » où le
    // héros disparaît (c'était un plan mort, sans personnage à l'image).
    const insertPlan = !endZone && planShotCur.kind === "insert" && !!(sceneProp(cur) || emojiObjet(cur?.objet));
    // Un personnage non nommé dans la scène ne s'y promène pas : seul le héros
    // du film peut rester, et seulement s'il est nommé (ou à l'image de fin).
    // Série 23 : « il » ne fait entrer le héros que si aucun nommé n'est lu
    // dans la scène ; sinon « il » désigne le secondaire ou le central nommé.
    const texteScene = String(cur?.narration || "");
    const herosPronom = /(^|[^a-zà-ÿ])(il|ils)([^a-zà-ÿ]|$)/.test(texteScene.toLowerCase()) && (!sceneCast || sceneCast.aucun);
    const nommeSeul = sceneCast && !sceneCast.aucun ? sceneCast : null;
    // Série 28 : un insert est un GROS PLAN DE L'OBJET clé : les personnages
    // sortent du champ pour que l'objet (baguette, orange, sac, miroir) se lise.
    // Série 28 : un plan action / réaction / face sans aucun personnage nommé
    // (ex. « Depuis, personne n'a osé lui dire… », « Alors toi, tu dis… »)
    // montre quand même le narrateur : jamais une rue vide sur une phrase.
    const planSansNomQuiMontre = !!cur?.planType && ["action", "reaction", "face"].includes(String(cur.planType)) && !!sceneCast?.aucun;
    hero.root.visible = insertPlan
      ? false
      : plansV21
        ? planFocV21.focus !== "secondaire" && planFocV21.focus !== "central"
        : distribution ? !!(sceneCast?.heros || endZone || herosPronom || planSansNomQuiMontre) : true;
    // Un insert ne cache le secondaire que s'il n'est pas le personnage nommé.
    if (insertPlan) {
      partner.root.visible = false;
      for (const [, gP] of guestCast) { if (gP?.root) gP.root.visible = false; }
    }

    // ---- garde-fou de cadrage : le personnage reste TOUJOURS entier dans l'image
    // (plus de tête ni d'épaule tranchée par le bord droit)
    // Le plan d'objet est contrôlé comme les autres : sans ce garde-fou, une
    // caméra cadrée sur l'objet laissait le héros hors champ (mur vide à 67 s).
    if (!api.override && !beatSolo) {
      const fovRad = (camera.fov * Math.PI) / 360;
      const camRight = new THREE.Vector3();
      const camUp = new THREE.Vector3();
      const camFwd = new THREE.Vector3();
      const ndcOf = (x, y) => {
        camera.updateMatrixWorld();
        camRight.setFromMatrixColumn(camera.matrixWorld, 0);
        camUp.setFromMatrixColumn(camera.matrixWorld, 1);
        camFwd.setFromMatrixColumn(camera.matrixWorld, 2).negate();
        const d = new THREE.Vector3(x, y, heroWZ).sub(camera.position);
        const z = Math.max(0.2, d.dot(camFwd));
        const th = Math.tan(fovRad) * z;
        return { x: d.dot(camRight) / (th * (W / H)), y: d.dot(camUp) / th, z: th };
      };
      // 3,32 = haut du crâne nu ; les cheveux, la casquette et la toque
      // montaient plus haut et se faisaient tondre par le bord de l'image
      const headTopWorld = 3.66;
      const halfBody = 0.72;
      // on ne translate pas caméra + cible ensemble (ça ne changeait rien à
      // l'image) : on réoriente la visée, ce qui recentre vraiment le sujet.
      const marginX = planShotCur.kind === "close" ? 0.9 : 0.84;
      // Série 22 : le garde-fou suit le personnage réellement visible (un
      // secondaire seul en intérieur, sans le héros).
      const gardeWX = hero.root.visible ? heroWX : partner.root.visible ? partner.root.position.x : ghost && ghost.root.visible ? ghost.root.position.x : heroWX;
      for (let guard = 0; guard < 5; guard++) {
        const l = ndcOf(gardeWX - halfBody, 1.7);
        const r = ndcOf(gardeWX + halfBody, 1.7);
        if (r.x <= marginX && l.x >= -marginX) break;
        const shift = (r.x + l.x) / 2;
        const halfW = (Math.tan(fovRad) * Math.max(1, camera.position.distanceTo(new THREE.Vector3(gardeWX, 1.7, heroWZ)))) * (W / H);
        target.x += shift * halfW;
        camera.lookAt(target);
      }
      // la tête ne touche jamais le bord haut
      for (let guard = 0; guard < 4; guard++) {
        const top = ndcOf(gardeWX, headTopWorld);
        if (top.y <= 0.88) break;
        target.y += (top.y - 0.82) * top.z;
        camera.lookAt(target);
      }
      // gros plan : la tête fait au plus 50 % de la largeur. On mesure la tête
      // à l'écran (crâne + cheveux) et on recule la caméra jusqu'à ce qu'elle
      // tienne dans la moitié du cadre — la règle se vérifie elle-même.
      // règle générale : la tête du héros ne fait jamais plus de 45 % de la
      // largeur de l'image (0,90 en coordonnées écran). On recule la caméra
      // jusqu'à ce que ce soit vrai, quel que soit le cadre.
      {
        const headScreen = 1.62;
        const back = new THREE.Vector3();
        for (let guard = 0; guard < 10; guard++) {
          const l = ndcOf(gardeWX - headScreen / 2, 3.0);
          const r = ndcOf(gardeWX + headScreen / 2, 3.0);
          if (r.x - l.x <= 0.9) break;
          back.subVectors(camera.position, target).normalize();
          camera.position.addScaledVector(back, 0.45);
          camera.lookAt(target);
        }
      }
    }

    if (isTwo) {
      const partnerYaw = 0.12 * dir;
      // il écoute : il ne parle pas, donc il ne bouge pas
      poseCharacter(partner, {
        t,
        walk: interieur ? 0 : partnerWalk,
        phase: -stridePhase + 1.6,
        talk: 0,
        gesture: 0,
        gestureL: 0,
        lean: 0,
        gaze: partnerYaw,
        mood: emotionDeScene(cur),
        still: true,
      });
      // Plan à deux : seul le sujet du verbe fait le geste. L'autre reagit ;
      // s'il est le destinataire ("donne a Zoe"), il tend les mains avec 0,35 s
      // de decalage.
      if (act) {
        if (!distribution) applyAction(partner, act === "rouler" ? "regarder" : act, t + 0.9, sceneQ);
        else if (reciproque || acteursGeste.includes("secondaire")) applyAction(partner, act === "rouler" ? "regarder" : act, t + 0.15, sceneQ);
        else if (destinataireGeste === "secondaire" && /^(donner|tendre|montrer)$/.test(String(act))) {
          if (local > 0.35) applyAction(partner, "recevoir", t - 0.35, sceneQ);
          else applyAction(partner, "reagir", t, sceneQ);
        } else applyAction(partner, "reagir", t, sceneQ);
      }
    }

    // Série 21 : plan à UN personnage sur Zoé (secondaire). Elle reçoit sa pose
    // complète et le geste du verbe, comme le héros dans son propre plan :
    // lecture claire de l'action, sans déplacement (coupes sèches).
    if (plansV21 && planFocV21 && planFocV21.focus === "secondaire") {
      const partGauche = partner.root.position.x <= hero.root.position.x;
      const gazeP = partGauche ? -0.26 : 0.26;
      poseCharacter(partner, {
        t,
        walk: 0,
        phase: -stridePhase + 1.6,
        talk: quoted ? talk : 0,
        gesture: quoted ? talk * 0.5 : 0.12,
        gestureL: quoted ? talk * 0.22 : 0.05,
        lean: 0,
        gaze: gazeP,
        mood: emotionDeScene(cur),
        still: false,
      });
      if (act) {
        const actionP = act === "rouler" ? "regarder" : act;
        if (!distribution || acteursGeste.includes("secondaire")) applyAction(partner, actionP, t, sceneQ);
        else if (destinataireGeste === "secondaire" && /^(donner|tendre|montrer|recevoir)$/.test(String(act))) {
          if (local > 0.35) applyAction(partner, "recevoir", t - 0.35, sceneQ);
          else applyAction(partner, "reagir", t, sceneQ);
        } else applyAction(partner, "reagir", t, sceneQ);
      }
    }

    // ---- Série 29 : un beat = UN plan, UN acteur qui montre le geste.
    // Tous les autres personnages sortent du champ : plus de figurant qui
    // regarde à côté, plus de mauvais acteur au centre. L'acteur est centré
    // (même place que le héros) pour que la caméra du plan le cadre lui.
    let acteurBeat = hero;
    const beatType = !endZone && cur?.planType ? String(cur.planType) : "";
    api._beatDbg = { beatType, endZone, planType: cur?.planType || "", acteurs: acteursGeste, role, sujet: sujetGeste };
    if (beatType && !api.override && !api.poster && distribution) {
      const acteurRole = acteursGeste[0] || "heros";
      const estInvite = acteurRole === "invite" && !!role;
      const estFouleB = beatType === "foule";
      const estInsertB = beatType === "insert";
      const montrerH = !estFouleB && !estInsertB && !estInvite && (acteurRole === "heros" || acteurRole === "tous");
      const montrerP = !estFouleB && !estInsertB && !estInvite && (acteurRole === "secondaire" || (acteurRole === "tous" && nbPresents >= 2 && !!sceneCast?.secondaire));
      const montrerG = !estFouleB && !estInsertB && !estInvite && (acteurRole === "central" || (acteurRole === "tous" && nbPresents >= 2 && !!sceneCast?.central));
      hero.root.visible = montrerH;
      partner.root.visible = montrerP;
      if (ghost) ghost.root.visible = montrerG;
      if (estFouleB || estInsertB) { for (const [, gP] of guestCast) if (gP?.root) gP.root.visible = false; }
      const cx = hero.root.position.x, cz = hero.root.position.z;
      if (montrerH) acteurBeat = hero;
      else if (montrerP) {
        acteurBeat = partner;
        partner.root.position.set(cx, 0, cz + 0.05);
        partner.root.rotation.y = 0.12;
        poseCharacter(partner, { t, walk: 0, phase: 0, talk: 0, gesture: 0, gestureL: 0, lean: 0, gaze: 0, mood: emotionDeScene(cur), still: false });
        if (act) applyAction(partner, act === "rouler" ? "regarder" : act, t, sceneQ);
      } else if (montrerG && ghost) {
        acteurBeat = ghost;
        ghost.root.position.set(cx, 0, cz + 0.05);
        ghost.root.rotation.y = 0.12;
        poseCharacter(ghost, { t, walk: 0, phase: 0, talk: 0, gesture: 0, gestureL: 0, lean: 0, gaze: 0, mood: emotionDeScene(cur), still: false });
        if (act) applyAction(ghost, act === "rouler" ? "regarder" : act, t, sceneQ);
      } else if (estInvite) {
        const gI = guestCast.get(role);
        if (gI) {
          acteurBeat = gI;
          gI.root.position.set(cx, 0, cz + 0.05);
          gI.root.rotation.y = 0.12;
          gI.root.visible = true;
          poseCharacter(gI, { t, walk: 0, phase: 0, talk: 0, gesture: 0, gestureL: 0, lean: 0, gaze: 0, mood: emotionDeScene(cur), still: false });
          if (act) applyAction(gI, act === "rouler" ? "regarder" : act, t, sceneQ);
        }
      }
      // Un plan de visage (question finale) regarde la caméra.
      if (beatType === "face" && act === "regarder" && montrerH) {
        hero.head.rotation.y = 0;
        hero.body.rotation.y = 0;
      }
      api._beatDbg.after = {
        cx: +cx.toFixed(2), montrerH, montrerP, montrerG, estInvite,
        hero: [+hero.root.position.x.toFixed(2), +hero.root.position.y.toFixed(2), +hero.root.position.z.toFixed(2)],
        partner: [+partner.root.position.x.toFixed(2), +partner.root.position.y.toFixed(2), +partner.root.position.z.toFixed(2)],
        ghost: ghost ? [+ghost.root.position.x.toFixed(2), +ghost.root.position.y.toFixed(2), +ghost.root.position.z.toFixed(2)] : null,
        guests: [...guestCast.entries()].map(([k, c]) => [k, +c.root.position.x.toFixed(2), +c.root.position.z.toFixed(2), c.root.visible]),
      };
    }

    const snapBeat = (tag) => {
      if (!api._beatDbg) return;
      api._beatDbg.snaps = api._beatDbg.snaps || {};
      api._beatDbg.snaps[tag] = {
        g: ghost ? [+ghost.root.position.x.toFixed(2), +ghost.root.position.z.toFixed(2)] : null,
        gu: [...guestCast.entries()].map(([k, c]) => [k, +c.root.position.x.toFixed(2), +c.root.position.z.toFixed(2), c.root.visible]),
      };
    };

    // ---- accessoire : l'objet nommé par la scène passe avant l'emoji générique
    // un objet nommé ; sans objet nommé, l'objet du lieu suffit (ticket de
    // cinéma, clé du palier…) : un emoji seul ne fait plus un cube gris
    // l'objet du titre revient une scène sur deux quand la scène n'en nomme pas
    // L'objet clé déclaré par le plan (« objet: velo ») passe avant tout le
    // reste : le vélo rouge est le but du revenant, il doit être dans l'image.
    const bikeCue =
      cur?.objet === "velo" ||
      /\bvelo|bicyclette/.test(
        `${cur?.narration || ""} ${cur?.text || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      );
    // Une barrière demandée par le geste passe avant un objet de décor : la
    // scène « le gardien lève la barrière » doit montrer une vraie barrière.
    const barrierCue = act === "barriere";
    const hay32 = `${cur?.narration || ""} ${cur?.text || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const objetChoisi = !endZone ? emojiObjet(cur?.objet) : "";
    const nomSceneObjet = endZone ? "" : objetChoisi || sceneProp(cur) || "";
    const namedPropNow = endZone ? "" : objetChoisi || (bikeCue ? "🚲" : barrierCue ? "⛔" : sceneProp(cur) || (keyPropEmoji && Math.abs(idx) % 2 === 0 ? keyPropEmoji : ""));
    // objet porté persistant : une fois pris, il reste en main jusqu'à ce que le
    // script dise qu'il est posé, donné ou perdu. Aucun plan ne le remplace.
    let porte = portesParScene.length
      ? portesParScene[Math.min(idx, portesParScene.length - 1)] || null
      : null;
    // Série 32 : un objet laissé de côté (gâteau offert) ne colle plus aux
    // scènes suivantes ; et l'objet que LA SCÈNE nomme (ticket, clé, baguette)
    // passe devant l'ancien objet persistant.
    if (porte && ((nomSceneObjet && nomSceneObjet !== porte.emoji) || (porte.emoji.includes("🎂") && !/gateau/.test(hay32)))) porte = null;
    api._objetPorte = porte
      ? { nom: porte.emoji, role: porte.porteur, porteur: (distribution && distribution[porte.porteur]?.nom) || porte.porteur, pose: !!porte.pose }
      : null;
    api._porteurObjet = null;
    api._gateauTenu = null;
    api._propDx = undefined;
    // Série 23 : la clé (ou tout objet tenu) suit le personnage nommé qui est
    // réellement à l'image — héros, secondaire ou revenant central — et jamais
    // un personnage caché par le plan à un personnage.
    const racinePorte = (role) => {
      let r = role === "secondaire" && (partner.root.visible || !!plansV21) ? partner.root
        : role === "central" && ghost && (ghost.root.visible || !!plansV21) ? ghost.root
        : hero.root;
      if (!r.visible) {
        const vis = [ghost && ghost.root, partner.root, hero.root].find((o) => o && o.visible);
        if (vis) r = vis;
      }
      return r;
    };
    let prop2Emoji = porte && namedPropNow && namedPropNow !== porte.emoji && hasPropModel(namedPropNow) && !endZone ? namedPropNow : "";
    const propEmoji = porte ? porte.emoji : namedPropNow || (!endZone && cur?.emoji ? objectForSet(setId) : "");
    const estTicket32 = propEmoji.includes("🎟");
    if (!prop2Emoji && !endZone) {
      // Série 32 : deuxième objet cité (chaussette à côté du ticket, ticket à
      // côté d'un autre objet) réellement affiché, même sans objet persistant.
      if (/chaussette/.test(hay32) && !propEmoji.includes("🧦")) prop2Emoji = "🧦";
      else if (/\btickets?\b/.test(hay32) && !estTicket32) prop2Emoji = "🎟️";
    }
    const isBike = propEmoji.includes("🚲");
    const isBarrier = propEmoji.includes("⛔");
    // Le geste décide de la place du vélo : poussé devant, ou sous le cavalier.
    const bikePush = isBike && act === "pousser";
    const bikeRide = isBike && act === "rouler";
    // Un objet tenu dans la main se pose à hauteur de main, près du héros ; un
    // objet encombrant (valise, maison) reste au sol, à côté de lui.
    const HAND_PROP = /[🗝🔑✏🖍🏷🧦📱☂🎂☕]/;
    const copies = estTicket32 && planShotCur.kind === "insert" ? 1 : propCount(cur);
    // Série 32 : aucun contexte d'insert ne reste visible hors insert.
    for (const gCtx of Object.values(insertCtxParts)) gCtx.visible = false;
    if (!endZone && planShotCur.kind === "insert") {
      setProp(propEmoji, true, copies);
      // objet posé au sol, base à plat (elle flottait dans l'insert)
      if (currentProp) currentProp.position.y = currentProp.userData.baseFix || 0;
      // à côté du héros, derrière son épaule : l'objet se lit, sans le masquer
      propHolder.position.set(1.35 + place.x, 0, -0.65 + place.z);
      // Série 29 : taille des objets d'insert (orange, baguette) et cadrage
      // qui garde l'objet ENTIER : avant, la baguette sortait par le bord
      // gauche et l'orange remplissait tout l'écran.
      propHolder.scale.setScalar(propEmoji.includes("🍊") ? 1.0 : propEmoji.includes("🥖") ? 1.0 : 1.1);
      let dropTicket32 = false;
      if (estTicket32) {
        // Série 32 : montre le ticket DANS son contexte : baguette, poche,
        // mains de la maire ou sol après un merci.
        if (/baguette/.test(hay32)) insertCtxParts.baguette.visible = true;
        else if (/poche/.test(hay32)) insertCtxParts.poche.visible = true;
        else if (/\bmains?\b/.test(hay32)) insertCtxParts.mains.visible = true;
        if (/tombe|tomber|par terre|chute/.test(hay32)) {
          dropTicket32 = true;
          insertCtxParts.sol.visible = true;
          // chute réelle : le ticket part en l'air et descend jusqu'au sol
          propHolder.position.set(1.35 + place.x, lerp(1.85, 0.04, ease(q)), -0.65 + place.z);
          propHolder.rotation.z = lerp(-0.10, 0.0, ease(q));
          propHolder.scale.setScalar(1.0);
        }
      }
      if (porte && currentProp) {
        const rP = racinePorte(porte.porteur);
        const scP = rP.scale.y || 1;
        api._porteurObjet = { root: rP, role: porte.porteur, pose: !!porte.pose };
        propHolder.position.set(rP.position.x, porte.pose ? 0.05 : 1.46 * scP, rP.position.z + (porte.pose ? 0.95 : 1.02) * scP);
        propHolder.scale.setScalar(porte.emoji.includes("🍊") ? 1.0 : 1.05);
        if (dropTicket32) propHolder.position.y = lerp(1.85, 0.04, ease(q));
      }
      // Série 28 : vraie caméra d'insert, cadrée sur l'objet réellement posé
      // (centre et taille de sa boîte) : l'objet remplit l'image, les
      // personnages sont hors champ. Série 29 : distance calculée pour que
      // toute la boîte tienne (largeur et hauteur), avec une marge.
      try {
        propHolder.updateMatrixWorld(true);
        // Série 32 : cadrer le TICKET (pas les contextes autour) pour un vrai
        // gros plan ; les contextes peuvent dépasser du cadre.
        const bbI = new THREE.Box3().setFromObject(currentProp || propHolder);
        if (!bbI.isEmpty()) {
          const cI = bbI.getCenter(new THREE.Vector3());
          const sI = bbI.getSize(new THREE.Vector3());
          const fovI = 38;
          const tanV = Math.tan((fovI * Math.PI) / 360);
          const tanH = tanV * (W / H);
          if (dropTicket32) {
            // caméra fixe : cadre le sol et toute la hauteur de la chute
            const pxD = propHolder.position.x, pzD = propHolder.position.z;
            const distI = Math.max(4.2, (2.7 / 2) / (tanV * 0.82), (1.55 / 2) / (tanH * 0.84));
            camera.position.set(pxD + 0.14, 1.50, pzD + distI);
            camera.fov = fovI;
            camera.updateProjectionMatrix();
            camera.lookAt(pxD, 1.33, pzD);
          } else {
            const dH = (Math.max(sI.y, 0.8) / 2) / (tanV * 0.46);
            const dW = (Math.max(sI.x, 0.6) / 2) / (tanH * 0.84);
            const distI = Math.max(dH, dW, 3.0);
            camera.position.set(cI.x + 0.12, cI.y + 0.06, cI.z + distI);
            camera.fov = fovI;
            camera.updateProjectionMatrix();
            camera.lookAt(cI.x, cI.y, cI.z);
          }
          // Série 32 : en insert, aucun meuble devant le ticket (chaise, table,
          // comptoir) : on masque pour cette image tout le mobilier ; murs,
          // sol et plafond restent (fond de pièce sans trou).
          try {
            const setG = sets.get(currentSet);
            if (setG && estTicket32 && !api.override) {
              setG.updateMatrixWorld(true);
              const bbM = new THREE.Box3();
              const aMasquer = [];
              const sizeM = new THREE.Vector3();
              setG.traverse((o) => {
                if (!o.isMesh) return;
                bbM.setFromObject(o);
                if (bbM.isEmpty()) return;
                bbM.getSize(sizeM);
                // Les grandes faces (murs, sol, plafond) restent ; le mobilier
                // et la petite déco sont masqués pour ce gros plan. (Le nom
                // « sol » est parfois donné à un plateau large : on ne se fie
                // qu'à la taille réelle.)
                if (sizeM.x > 10 || sizeM.z > 10 || sizeM.y > 7.8) return;
                aMasquer.push(o);
              });
              for (const o of aMasquer) if (o.visible) { o.visible = false; maskedNow.push(o); }
            }
          } catch {}
        }
      } catch {}
    } else if (!endZone && ["medium", "wide", "two", "track", "guest", "close", "face", "top", "crowd"].includes(planShotCur.kind)) {
      setProp(propEmoji, true, copies);
      // l'objet nommé est TOUJOURS près du héros (ou dans sa main), jamais
      // relégué dans un coin du décor où personne ne le voit.
      // un objet en plusieurs exemplaires est posé au sol, jamais tenu en l'air
      const hand = HAND_PROP.test(propEmoji) && copies === 1;
      // un ticket ou des lunettes ne font pas la taille d'une valise
      const tiny = ["🎟", "🥽", "📜", "🔑", "✏", "🖍", "🏷", "🧦"].some((e) => propEmoji.includes(e));
      const tallProp = ["🪧", "🚪", "🏠", "🏚", "🖨", "🏥", "🔥", "🛋", "🪑", "🧳", "🖼", "🥾", "🐓", "🐔"].some((e) => propEmoji.includes(e));
      // dans un gros plan, l'objet se tient à la main, sinon il sort du cadre
      const tightFrame = planShotCur.kind === "close" || planShotCur.kind === "face";
      // Seuls les petits objets qu'on tient (clé, stylo, chaussette, téléphone)
      // restent à hauteur de main. Un cageot, un seau, une valise, une baguette
      // se posent au sol : posés en l'air, ils avaient l'air de flotter.
      // La base de l'objet touche le sol, ou la main quand il est tenu.
      if (currentProp) currentProp.position.y = currentProp.userData.baseFix || 0;
      // La place de l'objet suit le GESTE : un vélo poussé est devant les
      // mains, un vélo monté passe sous le cavalier. Sinon l'objet restait à
      // côté et le personnage semblait le regarder sans le toucher.
      const estGateau = propEmoji.includes("🎂");
      if (estGateau) api._porteurGateau = null;
      const porteurPersistant = (() => {
        if (!porte) return false;
        const rP = racinePorte(porte.porteur);
        const scP = rP.scale.y || 1;
        const yawP = rP.rotation.y || 0;
        api._porteurObjet = { root: rP, role: porte.porteur, pose: !!porte.pose };
        if (porte.emoji.includes("🎂") && !porte.pose) {
          // Série 20 : le gâteau est tenu dans les mains du porteur, entre ses
          // deux mains, devant lui. Il est attaché à sa racine plus bas.
          api._porteurGateau = porte.porteur;
          api._gateauTenu = rP;
          propHolder.position.set(rP.position.x, 1.0 * scP, rP.position.z + 0.7 * scP);
          propHolder.rotation.y = 0;
          propHolder.scale.setScalar(1);
        } else if (porte.pose) {
          const cotePose = rP.position.x >= 0 ? -1 : 1;
          propHolder.position.set(rP.position.x + cotePose * 0.85 * scP, 0.05, rP.position.z + 0.92 * scP);
          api._propDx = propHolder.position.x - rP.position.x;
          propHolder.rotation.y = 0;
          propHolder.scale.setScalar(1.0);
        } else {
          const coteP = rP.position.x >= 0 ? -1 : 1;
          propHolder.position.set(rP.position.x + coteP * 1.10 * scP, 1.46 * scP, rP.position.z + 0.95 * scP);
          api._propDx = propHolder.position.x - rP.position.x;
          propHolder.rotation.y = yawP;
          propHolder.scale.setScalar(1.05);
        }
        return true;
      })();
      // Série 29 : l'objet cité accompagne le geste mesuré.
      //  - ramasser : l'objet est au sol devant l'acteur, sa main descend dessus ;
      //  - donner / tendre / montrer : l'objet est ENTRE les deux mains ;
      //  - frapper : l'arme est dans la main tendue vers la cible ;
      //  - regarder : un petit objet est tenu en main (baguette de la boulangère).
      const petitTenu = /[🍊🥖🔑✉☕📱📕]/.test(String(propEmoji || ""));
      // Série 32 : un objet porté (les clés) peut être DONNÉ : il est alors placé
      // entre les deux mains du donneur au lieu de rester collé à son côté.
      const estGesteObjet = !!act && !!currentProp && (
        (!porteurPersistant && (/^(donner|tendre|montrer|frapper|ramasser)$/.test(String(act)) || (String(act) === "regarder" && petitTenu))) ||
        (porteurPersistant && /^(donner|tendre|montrer)$/.test(String(act)))
      );
      if (estGesteObjet) {
        const rB = acteurBeat.root;
        rB.updateMatrixWorld(true);
        scene.updateMatrixWorld(true);
        const mR = new THREE.Vector3(), mL = new THREE.Vector3();
        (acteurBeat.mainR || acteurBeat.armR).getWorldPosition(mR);
        (acteurBeat.mainL || acteurBeat.armL).getWorldPosition(mL);
        const yawB = rB.rotation.y || 0;
        const scB = rB.scale.y || 1;
        const baseFix = (currentProp.userData && currentProp.userData.baseFix) || 0;
        propHolder.rotation.x = 0;
        propHolder.rotation.z = 0;
        if (String(act) === "ramasser") {
          propHolder.position.set(rB.position.x + (rB.position.x >= place.x ? -0.34 : 0.34), 0, rB.position.z + 0.66);
          propHolder.rotation.y = 0;
          propHolder.scale.setScalar(propEmoji.includes("🍊") ? 0.95 : 0.9);
        } else if (String(act) === "frapper") {
          // La baguette part de la main levée et monte en biais : tenue à
          // l'horizontale devant le buste, elle cachait le bras qui frappe.
          propHolder.position.set(mR.x + Math.sin(yawB) * 0.16 + 0.05, mR.y + 0.16, mR.z + Math.cos(yawB) * 0.12);
          propHolder.rotation.y = yawB;
          propHolder.rotation.z = 1.05;
          propHolder.scale.setScalar(propEmoji.includes("🥖") ? 0.85 : 0.95);
        } else if (String(act) === "regarder") {
          propHolder.position.set(mR.x + Math.sin(yawB) * 0.14, mR.y + 0.12, mR.z + Math.cos(yawB) * 0.14);
          propHolder.rotation.y = yawB;
          propHolder.rotation.z = 0.4;
          propHolder.scale.setScalar(propEmoji.includes("🥖") ? 0.78 : 0.95);
        } else {
          const mid = mR.clone().lerp(mL, 0.5);
          mid.z += 0.14 * scB;
          const eO = propEmoji.includes("🍊") ? 0.92 : propEmoji.includes("🥖") ? 0.85 : 1.0;
          propHolder.position.set(mid.x, mid.y - 0.36 * eO, mid.z);
          propHolder.rotation.y = yawB;
          propHolder.scale.setScalar(eO);
        }
        if (currentProp) {
          currentProp.position.y = baseFix;
          currentProp.rotation.y = 0;
          currentProp.rotation.z = 0;
        }
        api._propDx = undefined;
        api._mainTenu = false;
      } else if (porteurPersistant) {
        // l'objet porté est dans les mains du porteur (ou posé devant lui)
      } else if (estGateau) {
        // Porteur : Léo (héros) jusqu'à ce que Zoé le reçoive / le pose.
        const txtG = `${cur?.narration || ""} ${cur?.text || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const pourZoe = /\bzoe\b/.test(txtG) && /(?:pose|donne|tend|recoit|offre|apporte|remet)\s+(?:le\s+|son\s+)?gateau|gateau[^.]{0,40}(?:a|pour)\s+zoe/.test(txtG) && partner.root.visible;
        const porteurG = pourZoe ? partner.root : hero.root;
        const scG = porteurG.scale.y || 1;
        api._porteurGateau = pourZoe ? "secondaire" : "heros";
        const coteG = porteurG.position.x >= 0 ? -1 : 1;
        propHolder.position.set(porteurG.position.x + coteG * 1.10 * scG, 1.10 * scG, porteurG.position.z + 0.92 * scG);
        api._propDx = propHolder.position.x - porteurG.position.x;
        propHolder.scale.setScalar(1);
        propHolder.rotation.y = porteurG.rotation.y || 0;
      } else if (bikeRide) {
        // Vélo DE PROFIL : le modèle est construit le long de X, donc
        // rotation 0 montre les deux roues depuis la caméra. À π/2 on ne
        // voyait qu'une roue et la selle de dos.
        // Décalage de 0,36 : la selle est à -0,26 dans le modèle, elle tombe
        // ainsi sous le bassin du cavalier placé à heroX.
        propHolder.position.set(heroX + 0.36 + place.x, 0, heroZ + 0.28 + place.z);
        propHolder.scale.setScalar(1.35);
        propHolder.rotation.y = 0;
      } else if (bikePush) {
        propHolder.position.set(heroX + 1.3 * dir + place.x, 0, heroZ - 0.12 + place.z);
        propHolder.scale.setScalar(1.35);
        propHolder.rotation.y = dir > 0 ? 0 : Math.PI;
      } else if (isBarrier) {
        // La barrière se tient DEVANT le personnage et à côté de lui : à 1,95
        // elle sortait du cadre en plan moyen, et la scène « le gardien lève
        // la barrière » ne montrait qu'une rue.
        propHolder.position.set(heroX + 1.35 * dir + place.x, 0, heroZ + 0.4 + place.z);
        propHolder.scale.setScalar(1.25);
        propHolder.rotation.y = dir > 0 ? 0 : Math.PI;
      } else if (propEmoji.includes("🐓") || propEmoji.includes("🐔")) {
        // Série 29 : le coq posé à côté de l'acteur, à l'intérieur du cadre
        // (à 1,9 unité il sortait par le bord gauche en plan moyen).
        propHolder.position.set(heroX + 0.88 * dir + place.x, 0, heroZ + 0.46 + place.z);
        propHolder.scale.setScalar(0.78);
        propHolder.rotation.y = -0.30 * dir;
      } else {
        propHolder.position.set(
          // Un vélo se pose plus loin sur le côté : à 0,95 il passait derrière
          // la jambe du héros et on ne voyait qu'une roue. Les autres objets
          // restent à 0,95, un objet haut se décale pour ne rien masquer.
          heroX + (isBike ? 1.45 : tightFrame ? 0.95 : tallProp ? 1.9 : 0.95) * dir + place.x,
          hand ? (tightFrame ? 1.0 : 0.66) : 0,
          // derrière l'épaule, jamais devant : un objet posé à z +0,3 passait
          // entre la caméra et le héros et le masquait (plan à 26 s). Le vélo
          // fait exception : il reste dans le plan, à côté.
          heroZ + (isBike ? -0.15 : tallProp ? -0.8 : -0.8) + place.z
        );
        propHolder.scale.setScalar(
          // Un vélo se montre à sa taille : à 0,75 il se lisait comme un jouet.
          (isBike ? 1.35 : tightFrame ? 0.8 : tallProp ? 0.8 : tiny ? 0.66 : hand ? 1.02 : 0.75) + Math.sin(t * 1.7) * 0.02
        );
        propHolder.rotation.y = 0;
      }
    } else if (endZone && porte) {
      // dernier plan : l'objet porté reste là où le script l'a laissé (posé près du porteur)
      setProp(porte.emoji, true, 1);
      if (currentProp) currentProp.position.y = currentProp.userData.baseFix || 0;
      const rP = racinePorte(porte.porteur);
      const scP = rP.scale.y || 1;
      api._porteurObjet = { root: rP, role: porte.porteur, pose: true };
      const cotePose2 = rP.position.x >= 0 ? -1 : 1;
        propHolder.position.set(rP.position.x + cotePose2 * 0.85 * scP, 0.05, rP.position.z + 0.92 * scP);
        api._propDx = propHolder.position.x - rP.position.x;
      propHolder.rotation.y = 0;
      propHolder.scale.setScalar(1.0);
    } else if (endZone && (lastScene?.objet === "velo" || bikeCue)) {
      // Dernière image : le vélo de l'histoire reste dans le cadre, posé au
      // sol, à côté du héros. La chute disait « Lila roule sur le vélo rouge »
      // et l'image montrait deux personnages debout, sans vélo.
      setProp("🚲", true, 1);
      if (currentProp) currentProp.position.y = currentProp.userData.baseFix || 0;
      // Le vélo passe sous Lila quand elle roule : il avance avec elle.
      if (kidRide.on) {
        // même décalage que pour le héros : la selle tombe sous le bassin
        propHolder.position.set(kidRide.x + 0.36 * kidRide.dir + place.x, 0, kidRide.z + place.z);
        propHolder.rotation.y = 0;
        for (const wn of ["wheelL", "wheelR"]) {
          const w = currentProp && currentProp.getObjectByName(wn);
          if (w) w.rotation.z = -t * 7 * kidRide.dir;
        }
      } else {
        propHolder.position.set(heroX - 0.75 + place.x, 0, heroZ + 0.05 + place.z);
        propHolder.rotation.y = 0;
      }
      propHolder.scale.setScalar(1.35);
    } else {
      setProp(null, false);
      api._porteurGateau = null;
      propHolder.rotation.y = 0;
    }
    // Série 32 : scène 17 — le ticket glisse sur le bureau jusqu'à la maire.
    if (!endZone && estTicket32 && cur?.planType === "action" && planShotCur.kind !== "insert" && /glisse/.test(hay32) && !/tombe/.test(hay32) && currentProp) {
      const k32 = ease(clamp(q));
      propHolder.position.set(heroX + lerp(-1.05, 0.30, k32) + place.x, 0.86, heroZ + 0.62 + place.z);
      propHolder.rotation.y = 0;
      propHolder.rotation.z = 0;
      propHolder.scale.setScalar(1.18);
    }
    setProp2(prop2Emoji);
    if (currentProp2) {
      if (currentProp2.rotation) currentProp2.rotation.y = 0;
      const r2 = porte ? racinePorte(porte.porteur) : hero.root;
      const sc2 = r2.scale.y || 1;
      const yaw2 = r2.rotation.y || 0;
      propHolder2.position.set(
        r2.position.x + Math.cos(yaw2) * -0.78 * sc2 + (porte && porte.porteur === "secondaire" ? -0.2 : 0.2),
        1.18 * sc2,
        r2.position.z + 0.86 * sc2
      );
      propHolder2.rotation.y = yaw2;
      propHolder2.scale.setScalar(0.82);
    }
    // la lumière dorée suit l'objet visible ; sans objet elle s'éteint sans
    // quitter la scène (voir propGlow)
    if (currentProp) {
      propGlow.position.set(propHolder.position.x, propHolder.position.y + 0.9, propHolder.position.z + 0.3);
      propGlow.intensity = 0.22;
    } else {
      propGlow.intensity = 0;
    }
    if (currentProp) {
      // un objet seul pivote doucement ; un groupe de copies reste posé.
      // La hauteur n'est plus écrasée ici : un objet tenu suit la main, un
      // objet posé reste au sol (l'anneau doré ne flotte plus).
      // Un vélo ou une barrière ne pivotent pas : ils changent de place et de
      // sens avec le geste. Une rotation lente les faisait tourner sur eux-mêmes.
      if (copies === 1 && !isBike && !isBarrier) currentProp.rotation.y = Math.sin(t * 0.8) * 0.18;
      else if (isBike || isBarrier) currentProp.rotation.y = 0;

      // roues qui tournent : un vélo qui avance sans roue qui tourne glisse
      if (isBike && (bikePush || bikeRide)) {
        for (const wn of ["wheelL", "wheelR"]) {
          const w = currentProp.getObjectByName(wn);
          if (w) w.rotation.z = -t * 7.5 * (dir > 0 ? 1 : -1);
        }
      }
      // barre de la barrière : elle se lève UNE FOIS, sur la durée du plan.
      // Avant, elle montait et descendait en boucle de 2,4 s : à 1 image par
      // seconde on la trouvait toujours à la même hauteur.
      if (isBarrier) {
        const bar = currentProp.getObjectByName("bar");
        if (bar) {
          const txt = `${cur?.narration || ""} ${cur?.text || ""}`.toLowerCase();
          // « baisse / ferme » la fait descendre, sinon elle se lève
          const down = /baiss|ferme|bloque|fermé/.test(txt);
          bar.rotation.z = down ? lerp(1.45, 0, clamp(q)) : lerp(0, 1.45, clamp(q));
        }
      }
    }

    // ---- éléments à l'écran, déclenchés par ce que raconte la scène :
    // pièces « +1 € » qui montent, confettis qui tombent, éclats d'or.
    snapBeat("prop");
    if (!fx) buildFx();
    const hay = `${cur?.narration || ""} ${cur?.text || ""}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    // effets déclenchés par la narration : pièces, confettis, éclats d'or.
    // Plus généreux qu'avant : un euro, un prix, une pièce ou un rire suffisent.
    // Les pièces ne tombent que si le script parle d'ARGENT. « paye », « prix »
    // ou « coûte » déclenchaient la pluie de pièces sur n'importe quelle scène.
    const coinCue = !endZone && /\b(euros?|argent|riche|riches|richesse)\b/.test(hay);
    // fête seulement sur une vraie fête : « marche », « ville » ou « crie »
    // faisaient pleuvoir des confettis sur presque toutes les scènes
    const partyCue = !endZone && /\b(fete|anniversaire|victoire|bravo|hourra|joie|applaudi|celebr|confetti|mariage|parade|carnaval)\b/.test(hay);
    const sparkCue = !endZone && /\b(magie|magique|brille|brillant|etincel|tresor|or|dore|doree|plaque|miroir|diamant|ballon|trophee|coffre|registre)\b/.test(hay);
    for (let i = 0; i < fx.coins.length; i++) {
      const s = fx.coins[i];
      s.visible = coinCue && !api.poster;
      if (!s.visible) continue;
      const ph = (local * 0.75 + i / fx.coins.length) % 1;
      // les pièces montent SUR LES CÔTÉS : |écart| ≥ 1,55 pour une tête de
      // 1,32 de large, donc jamais devant le visage ni devant le sous-titre
      const side = i % 2 ? 1 : -1;
      // 1,05 à 1,41 du héros : la tête fait 0,66 de demi-largeur, les pièces
      // passent donc à côté du visage, et restent dans le cadre d'un plan moyen
      const off = 1.05 + (i % 4) * 0.12;
      s.position.set(
        heroX + place.x + side * off + Math.sin(t * 0.9 + i) * 0.08,
        1.45 + ph * 1.35,
        heroZ + place.z + 0.4 + Math.cos(i * 1.7) * 0.2
      );
      s.material.opacity = Math.sin(ph * Math.PI) * 0.98;
      const k = 0.4 * (1 - ph * 0.2);
      s.scale.set(k, k * 0.5, 1);
    }
    for (let i = 0; i < fx.confetti.length; i++) {
      const p = fx.confetti[i];
      p.visible = partyCue && !api.poster;
      if (!p.visible) continue;
      const ph = (local * 0.42 + i * 0.137) % 1;
      const ang = i * 1.7;
      p.position.set(
        heroX + place.x + Math.cos(ang) * (1.3 + (i % 5) * 0.3),
        5.6 - ph * 4.3,
        heroZ + place.z + Math.sin(ang) * 0.9 - 0.15
      );
      p.rotation.set(ph * 9 + i, ph * 6 + i * 0.7, ph * 4);
      p.material.opacity = (1 - Math.pow(ph, 3)) * 0.95;
    }
    for (let i = 0; i < fx.sparks.length; i++) {
      const s = fx.sparks[i];
      s.visible = sparkCue && !api.poster;
      if (!s.visible) continue;
      const ph = (local * 1.1 + i * 0.071) % 1;
      const ang = i * 2.399;
      const r = 0.5 + ph * 1.6;
      s.position.set(
        heroX + place.x + Math.cos(ang) * r,
        1.15 + Math.sin(ang * 1.7) * 0.45 + ph * 0.75,
        // derrière les personnages (la caméra est du côté +z)
        heroZ + place.z - 0.70 + Math.sin(ang) * 0.40
      );
      s.material.opacity = Math.sin(ph * Math.PI) * 0.95;
      s.scale.setScalar(0.34 * (0.7 + ph * 0.8));
    }

    // la lumière du héros le suit à chaque image, devant lui, un peu haute
    heroLight.position.set(heroWX + 0.5 * dir, 3.5, heroWZ + 4.2);
    heroLight.intensity = currentIndoor ? 16 : 10;

    // ---- lumière qui vit un peu
    lamp.intensity = 4 + Math.sin(t * 2.3) * 1.2;
    rim.intensity = 3 + Math.sin(t * 1.1 + 2) * 0.8;

    snapBeat("preOcc");
    // ---- garde-fou d'occlusion : le héros reste visible à chaque image
    let occ = { fixed: [], left: [] };
    // le décalage du garde-fou se pose et revient en douceur, avant le contrôle
    if (!api.override && !api.poster) {
      // Remis à zéro à chaque image : la caméra est une fonction du temps et
      // de la scène, pas de l'image précédente. Même instant, même image,
      // en balayage comme en image isolée.
      camNudge.x = 0;
      camNudge.y = 0;
      if (Math.abs(camNudge.x) > 0.008 || Math.abs(camNudge.y) > 0.008) {
        const rx = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
        const uy = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        camera.position.addScaledVector(rx, camNudge.x).addScaledVector(uy, camNudge.y);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
      }
      // Série 20 : en intérieur (couloir, cabine), aucun meuble ni mur n'est
      // masqué par image : c'était la cause des éléments qui disparaissaient
      // puis revenaient d'une image à l'autre.
      occ = interieur || beatSolo ? { fixed: [], left: [] } : resolveOcclusion(heroWX, heroWZ, target, ghost && ghost.root.visible ? ghost : null);
    }

    api._gabarit = null;
    api._centre = null;
    // ---- cadrage garanti : un nommé ne reste jamais hors champ ni coupé.
    // On recule la caméra par petits pas jusqu'à ce que les boîtes de tous les
    // nommés visibles tiennent dans 92 % du cadre.
    if (distribution && !beatSolo) {
      const nommesRoots = [];
      if (hero.root.visible && sceneCast?.heros) nommesRoots.push(hero.root);
      if (partner.root.visible && sceneCast?.secondaire) nommesRoots.push(partner.root);
      if (ghost && ghost.root.visible && sceneCast?.central) nommesRoots.push(ghost.root);
      // Tous les sommets projetés, pas les coins d'une boîte : un coin peut
      // être derrière la caméra et faire reculer sans fin.
      const p = new THREE.Vector3();
      const deborde = () => {
        for (const r of nommesRoots) {
          r.updateMatrixWorld(true);
          let hors = false;
          r.traverse((o) => {
            const pos = o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
            if (!pos || hors) return;
            for (let i = 0; i < pos.count; i++) {
              p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera);
              if (p.z > 1 || Math.abs(p.x) > 0.92 || Math.abs(p.y) > 0.92) { hors = true; break; }
            }
          });
          if (hors) return true;
        }
        return false;
      };
      // Si personne n'est derrière la caméra mais que le groupe ne tient pas,
      // on vise son centre au lieu du seul héros : c'est la visée, pas la
      // distance, qui laissait un nommé au bord.
      if (!interieur && nommesRoots.length > 1 && deborde()) {
        const centre = new THREE.Vector3();
        const w = new THREE.Vector3();
        for (const r of nommesRoots) { r.getWorldPosition(w); centre.add(w); }
        centre.divideScalar(nommesRoots.length);
        for (let k = 0; k < 6 && deborde(); k++) {
          if (!(centre.y > 0)) break;
          target.lerp(centre, 0.5);
          camera.lookAt(target);
          camera.updateMatrixWorld(true);
        }
      }
      // H5 : le recul est borné. Le groupe des nommés visibles garde au moins
      // 30 % de la hauteur du cadre (0,60 en NDC, 2 = toute la hauteur) : on
      // arrête de reculer avant de passer sous 0,70 NDC.
      const hauteurGroupe = () => {
        let bas = 1e9, haut = -1e9;
        const v = new THREE.Vector3();
        scene.updateMatrixWorld(true);
        for (const r of nommesRoots) {
          const bb = new THREE.Box3().setFromObject(r);
          if (bb.isEmpty()) continue;
          for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
            v.set(x, y, z).project(camera);
            if (!Number.isFinite(v.y) || v.z > 1) continue;
            bas = Math.min(bas, v.y); haut = Math.max(haut, v.y);
          }
        }
        return bas < 1e8 ? haut - bas : null;
      };
      let recule = 0;
      api._garde = { noms: nommesRoots.map((r) => (r === hero.root ? "heros" : r === partner.root ? "secondaire" : "central")), debordeAvant: deborde(), debordeApres: false, hauteurAvant: hauteurGroupe() };
      for (let k = 0; k < (interieur ? 0 : 24) && nommesRoots.length && deborde(); k++) {
        const hg = hauteurGroupe();
        if (hg !== null && hg < 0.7) { api._garde.reculBorne = true; break; }
        const dir = new THREE.Vector3().subVectors(camera.position, target);
        if (dir.lengthSq() < 0.0001) break;
        camera.position.addScaledVector(dir.normalize(), 0.35);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        recule++;
      }
      // Le cadre est calculé AVANT le rendu : plus de recul après coup, donc
      // plus d'image qui contredit la mesure.
      api._recule = recule;
      api._garde.debordeApres = deborde();
      api._garde.recul = recule;

    snapBeat("pre3");
    // ---- gabarit de placement à trois (H2) : quand trois nommés sont à
    // l'écran (héros, secondaire, revenant), les deux premiers se tiennent
    // devant côte à côte à ±0,25 de la largeur du cadre (x NDC), le revenant
    // est décalé sur le côté, et deux corps restent à 0,8 largeur de
    // personnage au moins. Se mesure en NDC (x de -1 à +1) et en unités du décor.
    api._gabarit = null;
    if (!api.override && !api.poster && !beatSolo && distribution && nbPresents === 3 && hero.root.visible && partner.root.visible && ghost && ghost.root.visible) {
      const LARGEUR_PERSO = 0.9;
      camera.updateMatrixWorld(true);
      const ndcDe = (x, z, y = 1.1) => {
        const q = new THREE.Vector3(x, y, z).project(camera);
        return Number.isFinite(q.x) && q.z < 1 ? q.x : null;
      };
      if (interieur) {
        // Série 21 : en intérieur (couloir de A1_court), les trois nommés se
        // tiennent côte à côte, un peu au fond, à l'échelle 0,8 : Marc est
        // présent au centre, personne n'est coupé par les bords. Places fixes.
        const sc3 = 0.8;
        for (const r of [hero.root, partner.root, ghost.root]) r.scale.setScalar(sc3);
        const zap = place.z;
        hero.root.position.set(place.x - 1.4, 0, zap - 2.55);
        partner.root.position.set(place.x + 1.4, 0, zap - 2.55);
        ghost.root.position.set(place.x, 0, zap - 2.85);
        hero.root.rotation.y = 0.30;
        partner.root.rotation.y = -0.30;
        ghost.root.rotation.y = 0;
        scene.updateMatrixWorld(true);
        const nH = ndcDe(hero.root.position.x, hero.root.position.z);
        const nP = ndcDe(partner.root.position.x, partner.root.position.z);
        const nG = ndcDe(ghost.root.position.x, ghost.root.position.z);
        api._gabarit = {
          actif: true,
          trois: true,
          interieur: true,
          heros: nH === null ? null : +nH.toFixed(3),
          secondaire: nP === null ? null : +nP.toFixed(3),
          revenant: nG === null ? null : +nG.toFixed(3),
          ecartMin: +Math.min(Math.abs(partner.root.position.x - hero.root.position.x), Math.abs(ghost.root.position.x - hero.root.position.x), Math.abs(ghost.root.position.x - partner.root.position.x)).toFixed(3),
          ecartMinLargeurs: 1,
        };
      } else {
      const ECART_MIN = 0.8 * LARGEUR_PERSO;
      const versNdc = (x0, z, cible) => {
        const a = ndcDe(x0, z);
        const b = ndcDe(x0 + 1, z);
        if (a === null || b === null || Math.abs(b - a) < 1e-6) return x0;
        return x0 + (cible - a) / (b - a);
      };
      let hx = hero.root.position.x;
      let px = partner.root.position.x;
      const hz = hero.root.position.z, pz = partner.root.position.z;
      const hGauche = hx <= px;
      hx = versNdc(hx, hz, hGauche ? -0.25 : 0.25);
      px = versNdc(px, pz, hGauche ? 0.25 : -0.25);
      if (Math.abs(px - hx) < ECART_MIN) px = hx + (px >= hx ? 1 : -1) * ECART_MIN;
      hero.root.position.x = hx;
      partner.root.position.x = px;
      const milieu = (hx + px) / 2;
      const gz = ghost.root.position.z;
      const cote = ghost.root.position.x >= milieu ? 1 : -1;
      let gx = versNdc(ghost.root.position.x, gz, cote * 0.62);
      const plusProche = Math.abs(gx - hx) <= Math.abs(gx - px) ? hx : px;
      if (Math.abs(gx - plusProche) < ECART_MIN) gx = plusProche + cote * ECART_MIN;
      ghost.root.position.x = gx;
      ghost.root.rotation.y = Math.atan2(milieu - gx, hz - gz);
      const nH = ndcDe(hx, hz), nP = ndcDe(px, pz), nG = ndcDe(gx, gz);
      const ecart = Math.min(Math.abs(px - hx), Math.abs(gx - hx), Math.abs(gx - px));
      api._gabarit = {
        actif: true,
        heros: nH === null ? null : +nH.toFixed(3),
        secondaire: nP === null ? null : +nP.toFixed(3),
        revenant: nG === null ? null : +nG.toFixed(3),
        ecartMin: +ecart.toFixed(3),
        ecartMinLargeurs: +(ecart / LARGEUR_PERSO).toFixed(2),
      };
      }
      scene.updateMatrixWorld(true);
    }

    // ---- trois nommés : séparation des corps (AABB disjointes) et recadrage mesuré
    if (!api.override && !api.poster && !beatSolo && !interieur && distribution && nbPresents === 3 && hero.root.visible && partner.root.visible && ghost && ghost.root.visible) {
      const r3 = [hero.root, partner.root, ghost.root].sort((a, b) => a.position.x - b.position.x);
      for (let k = 0; k < 10; k++) {
        let changed = false;
        for (let i = 0; i < r3.length - 1; i++) {
          const A = new THREE.Box3().setFromObject(r3[i]), B = new THREE.Box3().setFromObject(r3[i + 1]);
          const ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
          const oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
          const oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
          if (!(ox > 0 && oy > 0 && oz > 0)) continue;
          const cx = (r3[i].position.x + r3[i + 1].position.x) / 2;
          const need = Math.abs(r3[i + 1].position.x - r3[i].position.x) + ox + 0.08;
          r3[i].position.x = cx - need / 2;
          r3[i + 1].position.x = cx + need / 2;
          changed = true;
        }
        if (!changed) break;
      }
      const pv3 = new THREE.Vector3();
      const deborde3 = () => {
        for (const r of r3) {
          const pts = [];
          r.updateMatrixWorld(true);
          r.traverse((o) => {
            const pos = o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
            if (!pos) return;
            for (let i = 0; i < pos.count; i++) {
              pv3.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera);
              pts.push([(pv3.x * 0.5 + 0.5) * W, (0.5 - pv3.y * 0.5) * H, pv3.z, pv3.x, pv3.y]);
            }
          });
          for (const q of pts) if (q[2] > 1 || Math.abs(q[3]) > 0.88 || Math.abs(q[4]) > 0.88) return true;
          if (cadreDe(pts.map((q) => [q[0], q[1]]), W, H).ratio < 0.97) return true;
        }
        return false;
      };
      for (let k = 0; k < 30 && deborde3(); k++) {
        const dir = new THREE.Vector3().subVectors(camera.position, target);
        if (dir.lengthSq() < 0.0001) break;
        camera.position.addScaledVector(dir.normalize(), 0.25);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
      }
      scene.updateMatrixWorld(true);
    }

    snapBeat("avantGab");
    // ---- gabarit à deux nommés (H3) : deux nommés à l'écran se tiennent côte
    // à côte à ±0,25 de la largeur du cadre (x NDC), tournés l'un vers
    // l'autre ; si l'un des deux est le revenant, il se tient sur le côté
    // (±0,62). Un figurant qui passerait devant un nommé est écarté de l'axe
    // pour cette image (sa position est recalculée à l'image suivante).
    if (!api.override && !api.poster && !beatSolo && distribution && nbPresents === 2 && !api._gabarit) {
      const n2 = [];
      if (hero.root.visible) n2.push({ root: hero.root, cle: "heros" });
      if (partner.root.visible) n2.push({ root: partner.root, cle: "secondaire" });
      if (ghost && ghost.root.visible) n2.push({ root: ghost.root, cle: "revenant" });
      for (const [, g] of guestCast) if (g.root.visible) n2.push({ root: g.root, cle: "invite" });
      if (n2.length === 2) {
        camera.updateMatrixWorld(true);
        const ndcX = (x, z, y = 1.1) => { const q = new THREE.Vector3(x, y, z).project(camera); return Number.isFinite(q.x) && q.z < 1 ? q.x : null; };
        const versX = (x0, z, cible) => { const a = ndcX(x0, z), b = ndcX(x0 + 1, z); if (a === null || b === null || Math.abs(b - a) < 1e-6) return x0; return x0 + (cible - a) / (b - a); };
        const gauche = n2[0].root.position.x <= n2[1].root.position.x ? n2[0] : n2[1];
        const droite = gauche === n2[0] ? n2[1] : n2[0];
        const LARGEUR_PERSO = 0.9, ECART_MIN = 0.8 * LARGEUR_PERSO;
        const rev = gauche.cle === "revenant" ? gauche : droite.cle === "revenant" ? droite : null;
        const regarde = (s, o) => { const dx = o.position.x - s.position.x, dz = o.position.z - s.position.z; s.rotation.y = Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4 ? 0 : Math.atan2(dx, dz); };
        if (rev) {
          const autre = rev === gauche ? droite : gauche;
          const coteRev = rev === gauche ? -1 : 1;
          autre.root.position.x = versX(autre.root.position.x, autre.root.position.z, -coteRev * 0.25);
          rev.root.position.x = versX(rev.root.position.x, rev.root.position.z, coteRev * 0.62);
          if (Math.abs(rev.root.position.x - autre.root.position.x) < ECART_MIN) rev.root.position.x = autre.root.position.x + coteRev * ECART_MIN;
          regarde(autre.root, rev.root);
          regarde(rev.root, autre.root);
        } else {
          gauche.root.position.x = versX(gauche.root.position.x, gauche.root.position.z, -0.25);
          droite.root.position.x = versX(droite.root.position.x, droite.root.position.z, 0.25);
          if (Math.abs(droite.root.position.x - gauche.root.position.x) < ECART_MIN) droite.root.position.x = gauche.root.position.x + ECART_MIN;
          regarde(gauche.root, droite.root);
          regarde(droite.root, gauche.root);
        }
        // ---- CABINE (ascenseur) : les deux nommés côte à côte, écartés de
        // 1,6 unité (≈ 1,8 largeur de corps), tournés à ~24° l'un vers l'autre
        // et face caméra : les bras restent lisibles, les corps ne se traversent plus.
        {
          // Cabine ET couloir : deux nommés côte à côte, faces caméra (3/4),
          // corps disjoints, tous deux entiers dans le cadre.
          const enCabine = !!(cur && cur.lieu === "elevator") || currentSet === "elevator";
          const ecartCab = enCabine ? 1.5 : 1.76;
          const cx = (gauche.root.position.x + droite.root.position.x) / 2;
          gauche.root.position.x = cx - ecartCab / 2;
          droite.root.position.x = cx + ecartCab / 2;
          // Série 20 : deux personnages en intérieur se parlent face à face
          // (buste tourné de ~36° l'un vers l'autre, visage lisible en trois
          // quarts, gâteau tenu bien visible devant le porteur).
          gauche.root.rotation.y = 0.62;
          droite.root.rotation.y = -0.62;
          const teteCab = (root) => root === hero.root ? hero.head : root === partner.root ? partner.head : ghost && root === ghost.root ? ghost.head : null;
          const tG = teteCab(gauche.root), tD = teteCab(droite.root);
          if (tG) tG.rotation.y = -0.30;
          if (tD) tD.rotation.y = 0.30;
          // Série 20 : en intérieur, places fixes et symétriques dans la pièce
          // (pas de poussée par boîtes englobantes ni de recul de caméra qui
          // dérivaient d'une image à l'autre).
          if (interieur) {
            gauche.root.position.x = place.x - ecartCab / 2;
            droite.root.position.x = place.x + ecartCab / 2;
            // Série 21 : en intérieur hors plansV21 (A1_court : Léo + Marc),
            // les deux nommés se tiennent un peu au fond pour tenir entiers
            // sous le gros titre (Marc est grand).
            if (!plansV21) {
              gauche.root.position.z = place.z - 2.0;
              droite.root.position.z = place.z - 2.0;
            }
          }
          // Sépare jusqu'à ce que les boîtes englobantes des deux nommés ne se
          // touchent plus (intersection = 0).
          for (let k = 0; k < (interieur ? 0 : 8); k++) {
            const A = new THREE.Box3().setFromObject(gauche.root), B = new THREE.Box3().setFromObject(droite.root);
            const ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
            const oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
            const oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
            if (!(ox > 0 && oy > 0 && oz > 0)) break;
            const cx2 = (gauche.root.position.x + droite.root.position.x) / 2;
            const need = Math.abs(droite.root.position.x - gauche.root.position.x) + ox + 0.08;
            gauche.root.position.x = cx2 - need / 2;
            droite.root.position.x = cx2 + need / 2;
          }
          // Recadrage : la caméra recule jusqu'à ce que les deux nommés tiennent
          // entiers dans le cadre (sommets à ±0,88 NDC et part dans le cadre ≥ 0,97).
          const pv = new THREE.Vector3();
          const ptsDe = (r) => {
            const pts = [];
            r.updateMatrixWorld(true);
            r.traverse((o) => {
              const pos = o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
              if (!pos) return;
              for (let i = 0; i < pos.count; i++) {
                pv.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera);
                pts.push([(pv.x * 0.5 + 0.5) * W, (0.5 - pv.y * 0.5) * H, pv.z, pv.x, pv.y]);
              }
            });
            return pts;
          };
          const debordeCab = () => {
            for (const r of [gauche.root, droite.root]) {
              const pts = ptsDe(r);
              for (const q of pts) if (q[2] > 1 || Math.abs(q[3]) > 0.88 || Math.abs(q[4]) > 0.88) return true;
              if (cadreDe(pts.map((q) => [q[0], q[1]]), W, H).ratio < 0.97) return true;
            }
            return false;
          };
          for (let k = 0; k < (interieur ? 0 : 30) && debordeCab(); k++) {
            const dir = new THREE.Vector3().subVectors(camera.position, target);
            if (dir.lengthSq() < 0.0001) break;
            camera.position.addScaledVector(dir.normalize(), 0.25);
            camera.lookAt(target);
            camera.updateMatrixWorld(true);
          }
        }
        // Un figurant non nommé ne passe jamais devant un nommé : entre la
        // caméra et un nommé, avec des x à l'écran qui se recoupent → écarté.
        let figEcartes = 0;
        if (crowdGroup.visible) {
          const nomsP = [];
          for (const n of [gauche, droite]) {
            const p = new THREE.Vector3(n.root.position.x, 1.1, n.root.position.z);
            const d = camera.position.distanceTo(p);
            const q = p.clone().project(camera);
            if (Number.isFinite(q.x) && q.z < 1) nomsP.push({ x: q.x, d });
          }
          for (const p of crowd) {
            const q = new THREE.Vector3(p.c.root.position.x, 1.0, p.c.root.position.z);
            const d = camera.position.distanceTo(q);
            const s = q.clone().project(camera);
            if (!Number.isFinite(s.x) || s.z > 1 || Math.abs(s.x) > 1.1) continue;
            for (const np of nomsP) {
              if (d < np.d - 0.3 && Math.abs(s.x - np.x) < 0.3) {
                p.c.root.position.x += (s.x >= np.x ? 1 : -1) * 4.2;
                figEcartes++;
                break;
              }
            }
          }
        }
        // Regard de l'un vers l'autre : angle (degrés) entre la direction du
        // visage (rotation.y) et la direction du corps de l'autre. 0 = pile
        // face à face ; 90 = de profil.
        // Tête de chaque personnage (le corps porte rotation.y, la tête porte
        // rotation.y relative : poseCharacter règle le regard de la tête).
        const teteDe = (root) => root === hero.root ? hero.head : root === partner.root ? partner.head : ghost && root === ghost.root ? ghost.head : null;
        const angleRegard = (s, o, avecTete) => {
          const dx = o.position.x - s.position.x, dz = o.position.z - s.position.z;
          const n = Math.hypot(dx, dz) || 1;
          const yaw = s.rotation.y + (avecTete ? ((teteDe(s)?.rotation?.y) || 0) : 0);
          const dot = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / n;
          return +(Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI).toFixed(1);
        };
        const regard = [angleRegard(gauche.root, droite.root, false), angleRegard(droite.root, gauche.root, false)];
        const regardTete = [angleRegard(gauche.root, droite.root, true), angleRegard(droite.root, gauche.root, true)];
        // H2/cabine : intersection des boîtes englobantes des deux nommés
        // (0 = aucune interpénétration ; sinon profondeur de pénétration).
        const bbG = new THREE.Box3().setFromObject(gauche.root);
        const bbD = new THREE.Box3().setFromObject(droite.root);
        const ovx = Math.min(bbG.max.x, bbD.max.x) - Math.max(bbG.min.x, bbD.min.x);
        const ovy = Math.min(bbG.max.y, bbD.max.y) - Math.max(bbG.min.y, bbD.min.y);
        const ovz = Math.min(bbG.max.z, bbD.max.z) - Math.max(bbG.min.z, bbD.min.z);
        const chevauche = ovx > 0 && ovy > 0 && ovz > 0 ? +Math.min(ovx, ovy, ovz).toFixed(3) : 0;
        const nH = ndcX(hero.root.position.x, hero.root.position.z);
        const nP = partner.root.visible ? ndcX(partner.root.position.x, partner.root.position.z) : null;
        const nG = ghost && ghost.root.visible ? ndcX(ghost.root.position.x, ghost.root.position.z) : null;
        api._gabarit = {
          actif: true,
          deux: true,
          chevauche,
          heros: nH === null ? null : +nH.toFixed(3),
          secondaire: nP === null ? null : +nP.toFixed(3),
          revenant: nG === null ? null : +nG.toFixed(3),
          ecartMin: +(Math.abs(droite.root.position.x - gauche.root.position.x)).toFixed(3),
          figurantsEcartes: figEcartes,
          regard,
          regardTete,
        };
        scene.updateMatrixWorld(true);
      }
    }

    // ---- centre vertical du groupe (H3) : le groupe des nommés visibles reste
    // centré entre 35 % et 65 % de la hauteur du cadre. Hors de cette bande,
    // la caméra vise plus haut ou plus bas pour le ramener.
    api._centre = null;
    if (!api.override && !api.poster) {
      const roots = [];
      if (hero.root.visible) roots.push(hero.root);
      if (partner.root.visible) roots.push(partner.root);
      if (ghost && ghost.root.visible) roots.push(ghost.root);
      if (roots.length) {
        const bande = (c) => {
          const v = new THREE.Vector3();
          let bas = 1e9, haut = -1e9;
          scene.updateMatrixWorld(true);
          for (const r of roots) {
            const bb = new THREE.Box3().setFromObject(r);
            if (bb.isEmpty()) continue;
            for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
              v.set(x, y, z).project(c);
              if (!Number.isFinite(v.y) || v.z > 1) continue;
              bas = Math.min(bas, v.y); haut = Math.max(haut, v.y);
            }
          }
          return bas < 1e8 ? (bas + haut) / 2 : null;
        };
        const c0 = bande(camera);
        if (c0 !== null) {
          if (Math.abs(c0) > 0.28) {
            for (let k = 0; k < 8; k++) {
              const avant = target.y;
              const cA = bande(camera);
              if (cA === null || Math.abs(cA) <= 0.26) break;
              target.y = avant + 1;
              camera.lookAt(target);
              camera.updateMatrixWorld(true);
              const c1 = bande(camera);
              target.y = avant;
              if (c1 === null || Math.abs(c1 - cA) < 1e-4) break;
              const pas = Math.max(-8, Math.min(8, -cA / (c1 - cA)));
              target.y = avant + pas;
              camera.lookAt(target);
              camera.updateMatrixWorld(true);
            }
            api._centre = bande(camera);
          } else {
            api._centre = c0;
          }
        }
      }
    }


      // Le gabarit et la visée ont déplacé le cadre : aucun nommé ne doit
      // sortir de 92 % de l'image.
      for (let k = 0; k < (interieur ? 0 : 24) && nommesRoots.length && deborde(); k++) {
        const hg = hauteurGroupe();
        if (hg !== null && hg < 0.7) { api._garde.reculBorne = true; break; }
        const dir = new THREE.Vector3().subVectors(camera.position, target);
        if (dir.lengthSq() < 0.0001) break;
        camera.position.addScaledVector(dir.normalize(), 0.35);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        recule++;
      }
      api._recule = recule;
      api._garde.recul = recule;
      api._garde.debordeApres = deborde();
      // H5 : un groupe plus petit que 30 % de la hauteur (0,60 NDC) sans
      // débordement est rapproché de la caméra (0,25 par pas, 6 pas au plus).
      // Série 20 : pas en intérieur — le rapprochement automatique zoomait
      // sur Zoé penchée (poser) et faisait grossir les deux personnages d'un coup.
      for (let k = 0; k < (interieur ? 0 : 6) && nommesRoots.length; k++) {
        const hg = hauteurGroupe();
        if (hg === null || hg >= 0.6) break;
        const garde = camera.position.clone();
        const dir = new THREE.Vector3().subVectors(target, camera.position);
        if (dir.length() < 2.4) break;
        camera.position.addScaledVector(dir.normalize(), 0.25);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        if (deborde()) { camera.position.copy(garde); camera.lookAt(target); camera.updateMatrixWorld(true); break; }
        api._garde.avance = (api._garde.avance || 0) + 1;
      }
      api._garde.hauteurGroupe = hauteurGroupe();
    }

    snapBeat("apresGarde");
    // ---- la caméra reste bornée à l'intérieur de la pièce (jamais dans un mur)
    {
      const b = bornesPiece(setId);
      if (b.ferme && planShotCur.kind !== "insert") {
        const m = b.marge || 0.3;
        let borne = false;
        if (camera.position.x < b.x0 + m) { camera.position.x = b.x0 + m; borne = true; }
        if (camera.position.x > b.x1 - m) { camera.position.x = b.x1 - m; borne = true; }
        if (camera.position.z < b.z0 + m) { camera.position.z = b.z0 + m; borne = true; }
        if (camera.position.z > b.z1 - m) { camera.position.z = b.z1 - m; borne = true; }
        if (camera.position.y < b.y0 + 0.5) { camera.position.y = b.y0 + 0.5; borne = true; }
        if (camera.position.y > b.y1 - 0.25) { camera.position.y = b.y1 - 0.25; borne = true; }
        if (borne) { camera.lookAt(target); camera.updateMatrixWorld(true); }
      }
      // Série 19 : en intérieur hors cabine, la caméra reste à hauteur de
      // poitrine et l'axe ne dépasse pas 11° (le recentrage vertical et le recul
      // la faisaient viser le plafond et descendre sous les épaules).
      if (!api.override && placeId === "interior" && setId !== "elevator" && planShotCur.kind !== "insert") {
        camera.position.y = Math.min(2.4, Math.max(1.9, camera.position.y));
        const dzC = Math.max(0.5, Math.hypot(target.x - camera.position.x, target.z - camera.position.z));
        const maxTy = Math.tan((11 * Math.PI) / 180) * dzC;
        if (Math.abs(target.y - camera.position.y) > maxTy) target.y = camera.position.y + Math.sign(target.y - camera.position.y) * maxTy;
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
      }
    }
    // Série 21 : en intérieur, la caméra des groupes (deux ou trois nommés
    // visibles, hors plans à un personnage) reste FIXE et centrée. Les reculs
    // automatiques la décalaient latéralement et coupaient Marc au bord.
    if (interieur && !api.override && !api.poster && !endZone && !plansV21) {
      const visNb = (hero.root.visible ? 1 : 0) + (partner.root.visible ? 1 : 0) + (ghost && ghost.root.visible ? 1 : 0);
      if (visNb >= 2) {
        const bG = bornesPiece(setId);
        if (setId === "elevator") {
          camera.position.set(place.x, 1.0, Math.min(place.z + 6.08, 6.24));
          camera.lookAt(place.x, 1.0, place.z);
        } else {
          const camZG = Math.min(bG.camZ || 9.2, bG.z1 - (bG.marge ?? 0.3) - place.z);
          camera.position.set(place.x, 2.18, place.z + camZG);
          // deux nommés (dont Marc, grand) : visée plus haute pour dégager le
          // gros titre et garder les pieds dans le cadre ; trois : visée douce.
          camera.lookAt(place.x, visNb >= 3 ? 2.32 : 3.18, place.z);
        }
        camera.fov = 40;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      }
    }
    // ---- coupe de théâtre : un mur, une cloison ou un meuble entre la caméra
    // et un nommé est masqué POUR CETTE IMAGE. C'est le procédé du théâtre :
    // on enlève ce qui cache l'acteur au lieu de reculer hors de la pièce.
    // Série 20 : désactivée en intérieur (couloir, cabine) — elle masquait les
    // montants de porte et le mur du fond une image sur deux.
    if (!interieur) {
      const nommes = [];
      if (hero.root.visible) nommes.push(hero.root);
      if (partner.root.visible) nommes.push(partner.root);
      if (ghost && ghost.root.visible) nommes.push(ghost.root);
      const murs = new Set();
      const w = new THREE.Vector3();
      for (const r of nommes) {
        r.getWorldPosition(w);
        for (const y of [1.2, 2.2, 3.0]) {
          const pt = new THREE.Vector3(w.x, y, w.z);
          const dist = camera.position.distanceTo(pt);
          if (dist < 0.8) continue;
          occRay.set(camera.position, pt.clone().sub(camera.position).normalize());
          occRay.near = 0.05;
          occRay.far = Math.max(0.1, dist - 0.35);
          for (const h of occRay.intersectObjects([...occludersOf(currentSet)], true)) {
            const mm = h.object.material;
            if (mm && mm.transparent && (mm.opacity ?? 1) < 0.35) continue;
            if (dansArbre(h.object, r)) break;
            // Série 19 : un mur, un plafond, un sol ne sont jamais masqués : les
            // cacher ouvrait la bande violette du fond de nuit au bord du cadre.
            const nmH = String(h.object.name || "");
            if (nmH === "mur_piece" || nmH === "plafond_piece" || nmH === "sol" || nmH === "tapis") continue;
            murs.add(h.object);
            break;
          }
        }
      }
      // H5 : en plus des rayons, un mur ou un meuble visible placé ENTRE la
      // caméra et un nommé, dont la boîte projetée recouvre au moins un quart
      // de la largeur du nommé, est masqué pour cette image. Le pilier gris du
      // couloir (20 s) n'était traversé par aucun rayon et restait devant Léo.
      try {
        const boiteProj = (bb) => {
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
          const v = new THREE.Vector3();
          for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
            v.set(x, y, z).project(camera);
            if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z > 1) continue;
            x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x);
            y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
          }
          return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
        };
        for (const r of nommes) {
          if (!r.visible) continue;
          const bbR = new THREE.Box3().setFromObject(r);
          if (bbR.isEmpty()) continue;
          const bR = boiteProj(bbR);
          if (!bR) continue;
          const dR = camera.position.distanceTo(bbR.getCenter(new THREE.Vector3()));
          for (const grp of sets.values()) {
            grp.traverse((o) => {
              if (!o.isMesh || o.visible === false || murs.has(o)) return;
              if (o.name === "sol" || o.name === "tapis" || o.name === "mur_piece" || o.name === "plafond_piece") return;
              if (dansArbre(o, r)) return;
              const mm = o.material;
              if (mm && mm.transparent && (mm.opacity ?? 1) < 0.35) return;
              const bb = new THREE.Box3().setFromObject(o);
              if (bb.isEmpty()) return;
              const d = camera.position.distanceTo(bb.getCenter(new THREE.Vector3()));
              if (d >= dR - 0.15) return;
              const b = boiteProj(bb);
              if (!b) return;
              const iw = Math.min(bR.x1, b.x1) - Math.max(bR.x0, b.x0);
              if (iw / (bR.x1 - bR.x0) < 0.25) return;
              const ih = Math.min(bR.y1, b.y1) - Math.max(bR.y0, b.y0);
              if (ih <= 0) return;
              murs.add(o);
            });
          }
        }
      } catch {}
      for (const o of murs) { o.visible = false; maskedNow.push(o); }
      api._coupe = murs.size;
    }

    // L'objet porté suit la main du porteur APRÈS le placement final (séparation,
    // recadrage), avant le rendu : l'image et la mesure montrent la même chose.
    if (currentProp && api._porteurObjet) {
      const rF = api._porteurObjet.root === partner.root && !partner.root.visible && !plansV21 ? hero.root : api._porteurObjet.root;
      const scF = rF.scale.y || 1;
      api._propScF = scF;
      const yawF = rF.rotation.y || 0;
      if (api._porteurObjet.pose) {
        // Pose : l'objet va ENTRE les deux personnages (centre du cadre), pas
        // vers le bord ou le porteur se trouve. Un cote fixe le coupait a
        // l'image en fin de film.
        let oxPose = rF.position.x + (rF.position.x >= 0 ? -0.62 : 0.62) * scF;
        try {
          const autres = [hero.root, partner.root, ghost && ghost.root].filter((o) => o && o !== rF && o.visible);
          let proche = null, dist = Infinity;
          for (const o of autres) {
            const d = Math.hypot(o.position.x - rF.position.x, o.position.z - rF.position.z);
            if (d < dist) { dist = d; proche = o; }
          }
          if (proche && dist < 3.2) {
            oxPose = (rF.position.x + proche.position.x) / 2;
            // En intérieur, le gâteau posé glisse un peu vers celui qui le pose :
            // centré pile, il masquait le bras de l'autre personnage (part 0,875).
            if (interieur) oxPose += (rF.position.x - proche.position.x) * 0.2;
          }
        } catch {}
        // Un petit objet pose (lettre, photo) se met devant tous les nommes :
        // dans une chambre ou une cuisine, un meuble ne le cache plus.
        const petitPose = /[✉📷📱🔑🗝☕]/.test(String(propEmoji || ""));
        let ozPose = rF.position.z + 0.92 * scF;
        if (petitPose) {
          let zMaxPose = rF.position.z;
          for (const o of [hero.root, partner.root, ghost && ghost.root]) {
            if (o && o.visible && o.position.z > zMaxPose) zMaxPose = o.position.z;
          }
          ozPose = zMaxPose + 1.6 * scF;
        }
        propHolder.position.set(oxPose, 0.05, ozPose);
        propHolder.rotation.y = 0;
        propHolder.scale.setScalar(1.0);
        api._mainTenu = false;
      } else if (act && /^(donner|tendre|montrer)$/.test(String(act))) {
        // Série 32 : l'objet tenu est DONNÉ ou montré : la pose du geste et
        // l'objet entre les deux mains restent tels quels (ne pas écraser les
        // bras par la prise à une main).
        api._propDx = undefined;
        api._mainTenu = false;
      } else if (OBJETS_A_MAIN.includes(String(propEmoji || "")) && !/\u{1F382}/.test(String(propEmoji || ""))) {
        // Série 27 : petit objet tenu (clé, lettre, tasse, ballon, appareil,
        // carnet, téléphone, sac) — attaché au PIVOT DE LA MAIN du porteur.
        // Les bras prennent la prise, puis l'objet suit la main image par
        // image (il ne flotte plus près du ventre ou du banc).
        const cC = api._porteurObjet.root === ghost?.root ? ghost : api._porteurObjet.root === hero.root ? hero : partner;
        const spec = specObjetMain(String(propEmoji || "")) || { prise: "une_main", echelle: 1.3, id: "objet" };
        const deux = spec.prise === "deux_mains";
        // Prise : main fermée devant, les deux mains pour un ballon / appareil.
        cC.armR.rotation.x = -1.06;
        cC.armR.rotation.z = deux ? -0.24 : -0.06;
        cC.armL.rotation.x = deux ? -1.06 : -0.22;
        cC.armL.rotation.z = deux ? 0.24 : 0.06;
        rF.updateMatrixWorld(true);
        const mainR = cC.mainR || cC.armR;
        const mainL = cC.mainL || cC.armL;
        const vH = new THREE.Vector3();
        mainR.getWorldPosition(vH);
        if (deux) {
          const vL = new THREE.Vector3();
          mainL.getWorldPosition(vL);
          vH.lerp(vL, 0.5);
        }
        const yawC = rF.rotation.y || 0;
        // L'objet est dans la main, un peu avancé devant la paume (0,10 unité).
        const av = (deux ? 0.10 : 0.07) * scF;
        vH.x += Math.sin(yawC) * av;
        vH.z += Math.cos(yawC) * av;
        propHolder.position.copy(vH);
        propHolder.rotation.y = yawC;
        propHolder.rotation.z = spec.prise === "pince" ? -0.35 : 0;
        propHolder.scale.setScalar(Number(spec.echelle) || 1.3);
        // Ne jamais dépasser la main du porteur : api._propDx n'est pas utilisé
        // (le bloc de recadrage plus bas ne doit pas décaler l'objet).
        api._propDx = undefined;
        api._mainTenu = true;
        // Visibilité : au moins 10 % de la hauteur du personnage (clé agrandie).
        try {
          const bbC = new THREE.Box3().setFromObject(rF);
          const hPers = bbC.isEmpty() ? 2.3 * scF : (bbC.max.y - bbC.min.y);
          const bbO = new THREE.Box3().setFromObject(propHolder);
          const hObj = bbO.isEmpty() ? 0 : (bbO.max.y - bbO.min.y);
          if (hObj > 0.001 && hObj < OBJET_HAUTEUR_MIN * 1.05 * hPers) {
            const k = (OBJET_HAUTEUR_MIN * 1.12 * hPers) / hObj;
            propHolder.scale.multiplyScalar(Math.min(3, Math.max(1, k)));
          }
        } catch {}
      } else {
        // Tenu : devant la poitrine, toujours du cote camera (jamais derriere
        // la tete du porteur), puis ramene dans le cadre s'il touche un bord.
        const cote = rF.position.x >= 0 ? -1 : 1;
        const ox = rF.position.x + cote * 1.10 * scF;
        const oy = 1.12 * scF;
        // Les petits objets (lettre, photo, telephone) passent un peu plus
        // devant le corps : un autre personnage ne les cache plus.
        const petitObjet = /[✉📷📱🔑🗝☕]/.test(String(propEmoji || ""));
        let oz = rF.position.z + 0.95 * scF;
        if (petitObjet) {
          // Un petit objet tenu par un personnage au fond doit passer DEVANT
          // tous les nommes, sinon un corps le cache completement (A1, photo).
          let zMax = rF.position.z;
          for (const o of [hero.root, partner.root, ghost && ghost.root]) {
            if (o && o.visible && o.position.z > zMax) zMax = o.position.z;
          }
          oz = zMax + 0.9 * scF;
        }
        propHolder.position.set(ox, oy, oz);
        api._propDx = ox - rF.position.x;
        api._mainTenu = false;
        try {
          camera.updateMatrixWorld();
          const vObj = new THREE.Vector3(ox, oy + 0.25 * scF, oz);
          const fwd = new THREE.Vector3();
          camera.getWorldDirection(fwd);
          const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
          const rel = vObj.clone().sub(camera.position);
          const depth = rel.dot(fwd);
          if (depth > 0.2) {
            const halfW = Math.tan(((camera.fov || 60) * Math.PI) / 360) * depth * camera.aspect;
            const ndc = rel.dot(right) / halfW;
            if (Math.abs(ndc) > 0.8) {
              const shift = (Math.abs(ndc) - 0.8) * halfW * Math.sign(ndc);
              propHolder.position.addScaledVector(right, -shift);
            }
          }
        } catch {}
        propHolder.rotation.y = yawF;
        propHolder.scale.setScalar(1.05);
      }
      if (currentProp.rotation) currentProp.rotation.y = 0;
    }
    // Un accessoire ne traverse jamais un mur : on le ramène dans la pièce.
    if (currentProp) {
      const bP = bornesPiece(setId);
      if (bP.ferme) {
        const bbP = new THREE.Box3().setFromObject(propHolder);
        if (!bbP.isEmpty()) {
          const dxP = Math.max(0, bP.x0 + 0.05 - bbP.min.x) - Math.max(0, bbP.max.x - (bP.x1 - 0.05));
          const dzP = Math.max(0, bP.z0 + 0.05 - bbP.min.z) - Math.max(0, bbP.max.z - (bP.z1 - 0.05));
          propHolder.position.x += dxP;
          propHolder.position.z += dzP;
        }
      }
      propGlow.position.set(propHolder.position.x, propHolder.position.y + 0.9, propHolder.position.z + 0.3);
    }
    // Cabine de théâtre : la caméra reste dans l'ouverture du quatrième mur,
    // axe horizontal, fov 38, hauteur de poitrine. Les personnages sont remis
    // dans la largeur du plan moyen APRÈS le garde-fou de cadrage, et l'objet
    // porté suit son porteur.
    // Série 19 : l'objet porté ou posé reste solidaire du héros après les
    // recadrages qui déplacent le héros (gabarit, suivi latéral).
    if (propHolder && typeof api._propDx === "number" && !api._mainTenu && ((api._porteurObjet && (api._porteurObjet.root === hero.root || (api._porteurObjet.root === partner.root && !partner.root.visible && !plansV21))) || api._porteurGateau === "heros" || (api._porteurGateau === "secondaire" && !partner.root.visible && !plansV21))) {
      propHolder.position.x = hero.root.position.x + api._propDx;
      // Écart minimal garanti du gâteau par rapport au centre du héros : même si
      // le placement a eu lieu avant un déplacement du héros (transition de
      // décor), le gâteau ne passe jamais devant son corps.
      const scH = hero.root.scale.y || 1;
      const dxMin = ((api._porteurObjet && api._porteurObjet.pose) ? 0.85 : 1.10) * scH;
      const dxG = propHolder.position.x - hero.root.position.x;
      if (Math.abs(dxG) < dxMin) propHolder.position.x = hero.root.position.x + (dxG >= 0 ? 1 : -1) * dxMin;
    }
    if (setId === "elevator" && !api.override) {
      const oldHX = hero.root.position.x, oldHZ = hero.root.position.z;
      let newHX = place.x, newPX = place.x;
      if (plansV21) {
        // places fixes des plans à un / deux personnages : mêmes côtés qu'au
        // deux-plans, le personnage hors champ garde sa place.
        const hGaucheV = dir < 0;
        newHX = place.x + (hGaucheV ? -0.48 : 0.48);
        newPX = place.x + (hGaucheV ? 0.48 : -0.48);
      } else if (partner.root.visible) {
        const hGauche = hero.root.position.x <= partner.root.position.x;
        newHX = place.x + (hGauche ? -0.48 : 0.48);
        newPX = place.x + (hGauche ? 0.48 : -0.48);
      } else {
        newHX = place.x;
      }
      const oldPX = partner.root.position.x;
      const dxH = newHX - oldHX, dzH = 0.15 + place.z - oldHZ;
      const dxP = newPX - oldPX;
      hero.root.position.x = newHX;
      hero.root.position.z = 0.15 + place.z;
      hero.root.updateMatrixWorld(true);
      // l'objet tenu est un groupe séparé : il suit le personnage le plus proche
      if (propHolder) {
        const procheHero = Math.abs(propHolder.position.x - oldHX) <= Math.abs(propHolder.position.x - oldPX) || !partner.root.visible;
        propHolder.position.x += procheHero ? dxH : dxP;
        propHolder.position.z += procheHero ? dzH : 0;
        propHolder.updateMatrixWorld(true);
      }
      if (propHolder2) {
        const procheHero = Math.abs(propHolder2.position.x - oldHX) <= Math.abs(propHolder2.position.x - oldPX) || !partner.root.visible;
        propHolder2.position.x += procheHero ? dxH : dxP;
        propHolder2.position.z += procheHero ? dzH : 0;
        propHolder2.updateMatrixWorld(true);
      }
      if (partner.root.visible || plansV21) {
        partner.root.position.x = newPX;
        partner.root.position.z = 0.15 + place.z;
        partner.root.updateMatrixWorld(true);
      }
      hero.root.scale.setScalar(0.48);
      if (partner.root.visible || plansV21) partner.root.scale.setScalar(0.48);
      if (ghost && ghost.root) ghost.root.scale.setScalar(0.48);
      propHolder.scale.setScalar(0.48);
      if (propHolder2) propHolder2.scale.setScalar(0.48);
      const ratioY = 0.48 / (api._propScF || 0.48);
      if (propHolder.position.y > 0.5) propHolder.position.y *= ratioY;
      if (propHolder2 && propHolder2.position.y > 0.5) propHolder2.position.y *= ratioY;
      propGlow.position.set(propHolder.position.x, propHolder.position.y + 0.6, propHolder.position.z + 0.2);
      hero.root.updateMatrixWorld(true);
      partner.root.updateMatrixWorld(true);
      propHolder.updateMatrixWorld(true);
      camera.position.set(place.x, 1.0, Math.min(place.z + 6.08, 6.26));
      camera.fov = 40;
      camera.updateProjectionMatrix();
      camera.lookAt(place.x, 1.0, place.z);
      camera.updateMatrixWorld(true);
    } else if (!api.override) {
      // Série 21 : gabarit à trois en intérieur (A1_court) à l'échelle 0,8.
      const echelle3 = interieur && distribution && nbPresents === 3 && hero.root.visible && partner.root.visible && ghost && ghost.root.visible ? 0.8 : 1;
      hero.root.scale.setScalar(echelle3);
      if (partner.root) partner.root.scale.setScalar(echelle3);
      if (ghost && ghost.root) ghost.root.scale.setScalar(echelle3);
      if (propHolder) propHolder.scale.setScalar(echelle3);
      if (propHolder2) propHolder2.scale.setScalar(echelle3);
    }
    // Série 23 : l'enveloppe (lettre) est un petit objet. À l'échelle 1 elle
    // faisait plus de 25 % de la hauteur du personnage et masquait les jambes
    // (A1 t90/t95) : on la réduit à 0,36 APRÈS tous les réglages d'échelle
    // (≤ 25 % de la hauteur du personnage à l'écran, même au premier plan).
    if (currentProp && /✉/.test(String(propEmoji || ""))) propHolder.scale.multiplyScalar(0.36);
    // Série 21 : plan à UN personnage en intérieur → caméra FIXE centrée sur le
    // sujet, personnage entier (tête vers 29 % de la hauteur, gros titre
    // au-dessus), pas de mouvement de caméra.
    if (plansV21 && planFocV21 && planFocV21.focus && !api.override) {
      const sujetRoot = planFocV21.focus === "secondaire" ? partner.root : hero.root;
      scene.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(sujetRoot);
      if (!bb.isEmpty()) {
        const bP = bornesPiece(setId);
        const fovS = 40;
        const tanS = Math.tan((fovS * Math.PI) / 360);
        const hS = Math.max(1.2, bb.max.y - bb.min.y);
        const camYS = setId === "elevator" ? 1.25 : 2.38;
        // Tête sous 32 % de la hauteur (le gros titre s'arrête à 27 %), pieds
        // au-dessus de 89 % : personnage entier, centré, aucun chevauchement.
        let dS = Math.max(
          (bb.max.y - camYS) / (0.36 * tanS),
          (camYS - bb.min.y) / (0.78 * tanS),
          hS / (1.20 * tanS),
        );
        const marge = bP.marge ?? 0.3;
        const zMax = bP.z1 - marge - sujetRoot.position.z;
        if (dS > zMax) dS = Math.max(2.5, zMax);
        camera.position.set(sujetRoot.position.x, camYS, sujetRoot.position.z + dS);
        camera.fov = fovS;
        camera.updateProjectionMatrix();
        camera.lookAt(sujetRoot.position.x, camYS, sujetRoot.position.z);
        camera.updateMatrixWorld(true);
      }
    }
    snapBeat("avantLate");
    // ---- Série 20 : gâteau dans les mains, transitions visibles, poses posées.
    {
      const porteC = portesParScene.length ? portesParScene[Math.min(idx, portesParScene.length - 1)] || null : null;
      // Gâteau tenu : attaché au porteur, entre ses deux mains, devant lui.
      if (currentProp && api._gateauTenu && porteC && porteC.emoji.includes("🎂") && !porteC.pose) {
        const rG = api._gateauTenu;
        if (currentProp.parent !== rG) rG.add(currentProp);
        // Série 21 : un peu plus haut et en avant des bras pendant la marche
        // (le bras de Zoé masquait jusqu'à 27 % du gâteau, scène 16).
        currentProp.position.set(0, 1.12, 0.74);
        currentProp.rotation.set(0, 0, 0);
        currentProp.scale.setScalar(0.82);
        currentProp.visible = rG.visible;
        const cG = rG === partner.root ? partner : hero;
        const leve = (act === "montrer" || act === "donner") ? 0.14 * Math.min(1, sceneQ * 2) : 0;
        const resp = Math.sin(t * 1.8) * 0.015;
        cG.armL.rotation.x = -1.05 - leve + resp;
        cG.armR.rotation.x = -1.05 - leve - resp;
        cG.armL.rotation.z = 0.22;
        cG.armR.rotation.z = -0.22;
        if (propGlow) propGlow.intensity = 0;
      }
      // En intérieur : posture posée, pas de foulée sur place ni de buste plié.
      if (interieur && !api.override && !api.poster && act !== "ramasser") {
        for (const c of [hero, partner]) {
          if (!c.root.visible) continue;
          c.legL.rotation.x = 0;
          c.legR.rotation.x = 0;
          c.root.position.y = 0;
          // Tête et buste droits : « appeler » penchait la tête de 9° sans
          // raison lisible (le bras est pris par le gâteau) et faisait comme
          // un personnage qui vacille en sortant de l'ascenseur.
          c.head.rotation.z = 0;
          c.body.rotation.y = 0;
          c.body.rotation.z = 0;
          // Couloir : la place de scène ne bouge pas, même après avoir posé
          // (le « recul d'un pas » de « poser » est annulé ici).
          if (couloir && !(distribution && nbPresents === 3 && ghost && ghost.root.visible)) c.root.position.z = (c === hero ? 0.05 : 0.12) + place.z;
          if (act !== "poser") {
            if (c.body.rotation.x > 0.12) c.body.rotation.x = 0.12;
            if (c.body.rotation.x < -0.12) c.body.rotation.x = -0.12;
          }
        }
      }
      // Transitions visibles : entrée dans la cabine (portes qui s'ouvrent, le
      // personnage entre, portes qui se ferment) et sortie dans le couloir.
      if (!api.override && !api.poster && !endZone && (entreeAsc || porteSurZoe || sortieCouloir)) {
        const localS = Math.max(0, t - (cur?.start || 0));
        const markHX = hero.root.position.x, markHZ = hero.root.position.z;
        const markPX = partner.root.position.x, markPZ = partner.root.position.z;
        const markHR = hero.root.rotation.y, markPR = partner.root.rotation.y;
        const pv = place.z;
        const px0 = place.x;
        const marcher = (c, zA, zB, xA, xB, u, rotFin, zDrift) => {
          const k = clamp(u);
          const zz = lerp(zA, zB, k);
          let xx = xA;
          if (k > 0 && zz > zDrift) xx = lerp(xA, xB, clamp((zz - zDrift) / Math.max(0.2, zB - zDrift)));
          c.root.position.x = xx;
          c.root.position.z = zz;
          const ph = (zz - zA) * 11;
          c.legL.rotation.x = Math.sin(ph) * 0.62;
          c.legR.rotation.x = -Math.sin(ph) * 0.62;
          c.root.position.y = Math.abs(Math.sin(ph)) * 0.03;
          c.body.rotation.x = 0.06;
          c.body.rotation.z = 0;
          c.body.rotation.y = 0;
          c.head.rotation.z = 0;
          c.head.rotation.x = 0;
          c.root.rotation.y = lerp(0, rotFin, clamp((k - 0.75) / 0.25));
        };
        if (ascenseur && entreeAsc) {
          if (localS < 0.42) {
            hero.root.visible = false;
            hero.root.position.z = pv - 4.4;
            hero.root.position.x = px0;
          } else if (localS < 2.15) {
            hero.root.visible = true;
            marcher(hero, pv - 4.4, markHZ, px0, markHX, (localS - 0.42) / 1.73, markHR, pv - 1.4);
          } else {
            hero.root.visible = true;
            hero.root.position.z = markHZ;
            hero.root.position.x = markHX;
          }
        } else if (ascenseur && porteSurZoe) {
          const xEntreeZ = plansV21 ? markPX : px0;
          if (localS < 0.42) {
            partner.root.visible = false;
            partner.root.position.z = pv - 4.4;
            partner.root.position.x = xEntreeZ;
          } else if (localS < 2.15) {
            partner.root.visible = true;
            // Série 21 : Zoé entre directement de son côté (à droite de Léo),
            // elle ne passe plus devant lui : part ≥ 0,90 dès son entrée.
            marcher(partner, pv - 4.4, markPZ, xEntreeZ, markPX, (localS - 0.42) / 1.73, markPR, pv - 1.4);
          } else {
            partner.root.visible = true;
            partner.root.position.z = markPZ;
            partner.root.position.x = markPX;
          }
        } else if (couloir && sortieCouloir) {
          const deux = !!sceneCast?.secondaire;
          const zA = pv - 6.75;
          if (!deux) {
            if (localS < 0.34) {
              hero.root.visible = false;
              hero.root.position.z = zA;
              hero.root.position.x = 0;
            } else if (localS < 2.34) {
              hero.root.visible = true;
              marcher(hero, zA, markHZ, 0, markHX, (localS - 0.34) / 2.0, markHR, pv - 6.0);
            } else {
              hero.root.visible = true;
              hero.root.position.z = markHZ;
              hero.root.position.x = markHX;
            }
          } else {
            // Zoé sort d'abord (0,34–2,14 s), Léo suit (1,50–3,30 s) avec un
            // temps de décalage : chacun est vu entier dans l'embrasure.
            if (localS < 0.34) {
              partner.root.visible = false;
              partner.root.position.z = zA;
              partner.root.position.x = 0;
              hero.root.visible = false;
              hero.root.position.z = zA;
              hero.root.position.x = 0;
            } else {
              // Zoé
              if (localS < 2.14) {
                partner.root.visible = true;
                marcher(partner, zA, markPZ, 0, markPX, (localS - 0.34) / 1.8, markPR, pv - 6.0);
              } else {
                partner.root.visible = true;
                partner.root.position.z = markPZ;
                partner.root.position.x = markPX;
                partner.root.rotation.y = markPR;
                partner.legL.rotation.x = 0;
                partner.legR.rotation.x = 0;
                partner.root.position.y = 0;
                partner.body.rotation.x = 0;
              }
              // Léo
              if (localS < 1.5) {
                hero.root.visible = false;
                hero.root.position.z = zA;
                hero.root.position.x = 0;
              } else if (localS < 3.3) {
                hero.root.visible = true;
                marcher(hero, zA, markHZ, 0, markHX, (localS - 1.5) / 1.8, markHR, pv - 6.0);
              } else {
                hero.root.visible = true;
                hero.root.position.z = markHZ;
                hero.root.position.x = markHX;
              }
            }
          }
        }
        if (currentProp && api._gateauTenu) currentProp.visible = api._gateauTenu.visible;
      }
    }
    // Série 22 : plan moyen extérieur à UN personnage, caméra FIXE avec le
    // décor de fond. Le sujet est centré, entier ; les autres sont cachés.
    if (plansV21 && !interieur && planFocV21 && planFocV21.focus && !api.override) {
      const focE = planFocV21.focus;
      const sujetE = focE === "secondaire" ? partner.root : focE === "central" && ghost ? ghost.root : hero.root;
      sujetE.visible = true;
      for (const r of [hero.root, partner.root, ghost && ghost.root]) {
        if (r && r !== sujetE) r.visible = false;
      }
      sujetE.position.set(place.x, 0, place.z + 0.05);
      sujetE.rotation.y = 0.12 * (idx % 2 ? 1 : -1);
      scene.updateMatrixWorld(true);
      const bbE = new THREE.Box3().setFromObject(sujetE);
      if (!bbE.isEmpty()) {
        const fovE = 40;
        const tanE = Math.tan((fovE * Math.PI) / 360);
        const hE = Math.max(1.2, bbE.max.y - bbE.min.y);
        const camYE = 1.15;
        // Personnage entier sur ~64 % de la hauteur, tête sous le gros titre,
        // pieds au-dessus du bord : le décor (rue, parc, cour) reste visible.
        let dE = hE / (0.64 * 2 * tanE);
        dE = Math.max(dE, (bbE.max.y - camYE) / (0.46 * tanE), (camYE - bbE.min.y) / (0.80 * tanE));
        camera.position.set(place.x, camYE, place.z + 0.05 + dE);
        camera.fov = fovE;
        camera.updateProjectionMatrix();
        camera.lookAt(place.x, camYE, place.z + 0.05);
        camera.updateMatrixWorld(true);
      }
    }
    // Série 21 : caméra fixe du plan à un personnage, calculée APRÈS la pose
    // et la posture (le recul de « poser » est annulé) ; cadrée sur la place
    // fixe du sujet, personnage entier, tête sous le gros titre.
    if (plansV21 && planFocV21 && planFocV21.focus && !api.override) {
      const focS = planFocV21.focus;
      const sujetRoot = focS === "secondaire" ? partner.root : focS === "central" && ghost ? ghost.root : hero.root;
      if (interieur) {
      // Série 23 : en intérieur solo (trois nommés, C4), le sujet est placé au
      // centre de la pièce avant de calculer la caméra, comme en extérieur.
      if (plansSolo3) {
        sujetRoot.position.set(place.x, 0, place.z + 0.05);
        sujetRoot.rotation.y = 0.12 * (idx % 2 ? 1 : -1);
      }
      const enCabS = setId === "elevator";
      const demiEcartS = enCabS ? 0.48 : 0.88;
      const hGaucheS = dir < 0;
      const homeX = plansSolo3 ? place.x : place.x + (focS === "heros" ? (hGaucheS ? -1 : 1) : (hGaucheS ? 1 : -1)) * demiEcartS;
      const homeZ = plansSolo3 ? place.z + 0.05 : (enCabS ? 0.15 : focS === "heros" ? 0.05 : 0.12) + place.z;
      scene.updateMatrixWorld(true);
      const bbS = new THREE.Box3().setFromObject(sujetRoot);
      if (!bbS.isEmpty()) {
        const bP = bornesPiece(setId);
        let fovS = 40;
        const tanS = Math.tan((fovS * Math.PI) / 360);
        const hS = Math.max(1.2, bbS.max.y - bbS.min.y);
        const camYS = enCabS ? 1.25 : 2.38;
        let dS = Math.max(
          (bbS.max.y - camYS) / (0.36 * tanS),
          (camYS - bbS.min.y) / (0.78 * tanS),
          hS / (1.20 * tanS),
        );
        const mar = bP.marge ?? 0.3;
        const zMaxS = bP.z1 - mar - homeZ;
        if (dS > zMaxS) dS = Math.max(2.5, zMaxS);
        // Série 22 : en couloir, reculer d'un cran pour une tête ≈ 20 % de la
        // hauteur de l'image (plan moyen), sans changer l'axe ni l'angle.
        if (setId === "hallway") {
          const teteS = focS === "secondaire" ? partner.head : focS === "central" && ghost ? ghost.head : hero.head;
          if (teteS) {
            scene.updateMatrixWorld(true);
            const bT = new THREE.Box3().setFromObject(teteS);
            const headH = bT.isEmpty() ? 0 : bT.max.y - bT.min.y;
            if (headH > 0.1) {
              const dHead = headH / (0.18 * 2 * tanS);
              if (dHead > dS) dS = Math.min(dHead, zMaxS);
              if (dS < dHead - 0.02) {
                const tanNeed = headH / (0.18 * 2 * Math.max(1.5, dS));
                fovS = Math.min(62, (2 * Math.atan(tanNeed) * 180) / Math.PI);
              }
            }
          }
        }
        camera.position.set(homeX, camYS, homeZ + dS);
        camera.fov = fovS;
        camera.updateProjectionMatrix();
        camera.lookAt(homeX, camYS, homeZ);
        camera.updateMatrixWorld(true);
        // Série 21 : un objet posé au sol (gâteau de la scène 16) reste entier
        // dans le cadre du plan solo ; le sujet reste centré, on recule un peu.
        if (currentProp && currentProp.visible !== false) {
          const racineCache = focS === "heros" ? partner.root : hero.root;
          let attacheAuCache = false;
          for (let o = currentProp; o; o = o.parent) if (o === racineCache) { attacheAuCache = true; break; }
          if (!attacheAuCache) {
            for (let k = 0; k < 12 && dS < zMaxS; k++) {
              const bO = new THREE.Box3().setFromObject(currentProp);
              if (bO.isEmpty()) break;
              let hors = false;
              const vO = new THREE.Vector3();
              for (let c = 0; c < 8 && !hors; c++) {
                vO.set(c & 1 ? bO.max.x : bO.min.x, c & 2 ? bO.max.y : bO.min.y, c & 4 ? bO.max.z : bO.min.z).project(camera);
                if (Math.abs(vO.x) > 0.86 || vO.y < -0.94) hors = true;
              }
              if (!hors) break;
              dS = Math.min(zMaxS, dS + 0.15);
              camera.position.set(homeX, camYS, homeZ + dS);
              camera.lookAt(homeX, camYS, homeZ);
              camera.updateMatrixWorld(true);
            }
          }
        }
      }
      }
    }
    // Série 21 : un personnage par plan. Le personnage hors champ n'est pas
    // « disparu » : sa place reste la même, il revient au plan suivant en
    // alternance (coupes sèches). Les deux-plans gardent les deux visibles.
    if (plansV21 && planFocV21) {
      const hGaucheF = dir < 0;
      hero.root.rotation.y = hGaucheF ? 0.62 : -0.62;
      partner.root.rotation.y = hGaucheF ? -0.62 : 0.62;
      // Pendant l'ouverture des portes, le personnage qui arrive n'est pas
      // encore visible : il n'apparaît (entier) que portes ouvertes pour la
      // transition (sinon sa part mesurée tombe sous 0,90 masquée par la porte).
      const localSV = Math.max(0, t - (cur?.start || 0));
      const cachePorte = (porteSurZoe && localSV < 0.42) || (sortieCouloir && localSV < 0.34);
      if (planFocV21.focus === "heros") {
        hero.root.visible = true;
        partner.root.visible = false;
      } else if (planFocV21.focus === "secondaire") {
        hero.root.visible = false;
        partner.root.visible = !cachePorte;
      } else {
        hero.root.visible = true;
        partner.root.visible = !cachePorte;
      }
      if ((!interieur || plansSolo3) && planFocV21.focus) {
        hero.root.visible = planFocV21.focus === "heros";
        partner.root.visible = planFocV21.focus === "secondaire";
        if (ghost) ghost.root.visible = planFocV21.focus === "central";
      }
      // Série 22 : deux-plans en couloir (chute A5 t143,5) → même axe, champ
      // élargi pour une hauteur de tête ≈ 20 % de l'image, sans coupe au bord.
      if (interieur && setId === "hallway" && plansV21 && planFocV21 && !planFocV21.focus && !api.override) {
        const teteFrac = (r) => {
          const h = r === hero.root ? hero.head : r === partner.root ? partner.head : ghost && r === ghost.root ? ghost.head : null;
          if (!h) return 0;
          const b = new THREE.Box3().setFromObject(h);
          if (b.isEmpty()) return 0;
          const pv = new THREE.Vector3();
          let haut = -1e9, bas = 1e9;
          for (let c = 0; c < 8; c++) {
            pv.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).project(camera);
            if (!Number.isFinite(pv.y)) continue;
            haut = Math.max(haut, pv.y);
            bas = Math.min(bas, pv.y);
          }
          return bas < 1e8 ? (haut - bas) / 2 : 0;
        };
        scene.updateMatrixWorld(true);
        const rMax = Math.max(teteFrac(hero.root), teteFrac(partner.root), teteFrac(ghost && ghost.root ? ghost.root : null));
        if (rMax > 0.205) {
          const fovNew = (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * (rMax / 0.20)) * 180) / Math.PI;
          camera.fov = Math.min(64, Math.max(camera.fov, fovNew));
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld(true);
        }
      }
      if (currentProp && api._gateauTenu) currentProp.visible = api._gateauTenu.visible;
    }
    // Série 24 : cadrage C2 (cour d'école) et C3 (parc). Un seul sujet
    // visible : tête ≈ 20 % de la hauteur de l'image, pieds vers 71 %, sans
    // coupe, au lieu d'un personnage à 13-17 % perdu dans un tiers de sol
    // vide. Le halo du revenant est exclu de la boîte du corps.
    if (!api.override && !endZone && (setId === "park" || setId === "cour_ecole")) {
      const visibles = [hero, partner, ghost].filter((p) => p && p.root && p.root.visible);
      if (visibles.length === 1) {
        const pers = visibles[0];
        const rootS = pers.root;
        // Trois quarts léger : le corps ne tourne plus à 0,62 rad et la tête
        // ne cumule plus 0,33 rad de regard (54° au total → profil et cheveux
        // devant le visage sur Camille).
        if (plansV21 && planFocV21 && planFocV21.focus) {
          const signeY = rootS.rotation.y >= 0 ? 1 : -1;
          rootS.rotation.y = 0.16 * signeY;
          if (pers.head) pers.head.rotation.y = 0.05 * signeY;
          scene.updateMatrixWorld(true);
        }
        if (pers.head && pers.body) {
          const bT = new THREE.Box3().setFromObject(pers.head);
          const bB = new THREE.Box3();
          for (const g of [pers.body, pers.legL, pers.legR, pers.head]) {
            if (g) bB.expandByObject(g);
          }
          if (!bT.isEmpty() && !bB.isEmpty()) {
            const fovS = 40;
            const tanS = Math.tan((fovS * Math.PI) / 360);
            const cibleTete = 0.20;
            const ciblePieds = 0.71;
            let dS = (bT.max.y - bT.min.y) / (cibleTete * 2 * tanS);
            let cibleYS = 0.5;
            const cx = rootS.position.x;
            const cz = rootS.position.z;
            const projY = (b) => {
              const v = new THREE.Vector3();
              let haut = Infinity, bas = -Infinity;
              for (let c = 0; c < 8; c++) {
                v.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).project(camera);
                const y = 0.5 - v.y * 0.5;
                if (y < haut) haut = y;
                if (y > bas) bas = y;
              }
              return { haut, bas, h: bas - haut };
            };
            for (let k = 0; k < 5; k++) {
              camera.position.set(cx, cibleYS, cz + dS);
              camera.fov = fovS;
              camera.updateProjectionMatrix();
              camera.lookAt(cx, cibleYS, cz);
              camera.updateMatrixWorld(true);
              const tT = projY(bT);
              const tB = projY(bB);
              if (!(tT.h > 0.01) || !(tB.h > 0.01)) break;
              dS *= tT.h / cibleTete;
              cibleYS += (ciblePieds - tB.bas) * (2 * dS * tanS);
            }
            camera.position.set(cx, cibleYS, cz + dS);
            camera.fov = fovS;
            camera.updateProjectionMatrix();
            camera.lookAt(cx, cibleYS, cz);
            camera.updateMatrixWorld(true);
          }
        }
      }
    }
    // Série 27 : petit objet tenu — dernier collage sur le PIVOT DE LA MAIN
    // après tous les placements (caméra, recadrages, gestes) : la main et
    // l'objet sont au même endroit à l'image et dans la mesure.
    if (api._mainTenu && currentProp && api._porteurObjet && !api._porteurObjet.pose) {
      try {
        const rF2 = api._porteurObjet.root === partner.root && !partner.root.visible && !plansV21 ? hero.root : api._porteurObjet.root;
        const cC = rF2 === ghost?.root ? ghost : rF2 === hero.root ? hero : partner;
        const spec2 = specObjetMain(String(propEmoji || "")) || { prise: "une_main", echelle: 1.3 };
        const deux2 = spec2.prise === "deux_mains";
        cC.armR.rotation.x = -1.06;
        cC.armR.rotation.z = deux2 ? -0.24 : -0.06;
        cC.armL.rotation.x = deux2 ? -1.06 : -0.22;
        cC.armL.rotation.z = deux2 ? 0.24 : 0.06;
        scene.updateMatrixWorld(true);
        const mR = cC.mainR || cC.armR;
        const mL = cC.mainL || cC.armL;
        const vH = new THREE.Vector3();
        mR.getWorldPosition(vH);
        if (deux2) {
          const vL = new THREE.Vector3();
          mL.getWorldPosition(vL);
          vH.lerp(vL, 0.5);
        }
        const yawC2 = rF2.rotation.y || 0;
        const scF2 = rF2.scale.y || 1;
        const av2 = (deux2 ? 0.10 : 0.05) * scF2;
        vH.x += Math.sin(yawC2) * av2;
        vH.z += Math.cos(yawC2) * av2;
        propHolder.position.copy(vH);
        propHolder.rotation.y = yawC2;
        propHolder.rotation.z = spec2.prise === "pince" ? -0.35 : 0;
        scene.updateMatrixWorld(true);
        // Centre exact de l'objet sur le point de prise (pivot de la main) :
        // la distance objet–main mesurée tombe à ~0 (≤ 0,15 exigé).
        const wO2 = new THREE.Vector3();
        currentProp.getWorldPosition(wO2);
        propHolder.position.add(vH.sub(wO2));
        scene.updateMatrixWorld(true);
      } catch {}
    }
    snapBeat("render");
    renderer.render(scene, camera);
    // diagnostic (tests uniquement) : quel décor, quel plan, où est le héros

    // ---- contrôle automatique de l'image (window.__verifier) : qui est à
    // l'écran, son matériau (opacité, teinte) et la part de sa boîte englobante
    // qui reste dans le cadre. Aucun œil humain n'est nécessaire.
    try {
      const persos = [];
      // ---- mesure honnête de la surface -------------------------------
      // La boîte de 8 coins donnait « 1,000 dans le cadre » à un personnage
      // coupé au bord droit et à un personnage caché : elle ne voyait ni la
      // silhouette réelle, ni l'occlusion. Ici : tous les sommets du maillage,
      // enveloppe convexe projetée, découpe au cadre, puis masque de pixels
      // pour savoir ce qui reste vraiment visible derrière les corps et le
      // décor.
      const WM = 270, HM = 480;
      if (!api._masque) {
        try {
          const cm = document.createElement("canvas");
          cm.width = WM; cm.height = HM;
          api._masque = new THREE.WebGLRenderer({ canvas: cm, antialias: false, preserveDrawingBuffer: true });
          api._masque.setPixelRatio(1);
          api._masque.setSize(WM, HM, false);
          api._masque.setClearColor(0x000000, 1);
        } catch { api._masque = null; }
      }
      const WB = Math.round(WM * 1.6), HB = Math.round(HM * 1.6);
      if (!api._masqueBig) {
        try {
          const cb = document.createElement("canvas");
          cb.width = WB; cb.height = HB;
          api._masqueBig = new THREE.WebGLRenderer({ canvas: cb, antialias: false, preserveDrawingBuffer: true });
          api._masqueBig.setPixelRatio(1);
          api._masqueBig.setSize(WB, HB, false);
          api._masqueBig.setClearColor(0x000000, 1);
        } catch { api._masqueBig = null; }
      }
      // ---- camera dans la piece + pixels hors decor (rendu de test sur fond rose)
      const bornesMes = bornesPiece(currentSet);
      let camera_dans_piece = true;
      let pct_hors_decor = 0;
      if (bornesMes.ferme) {
        camera_dans_piece = cameraDansPiece(currentSet, [camera.position.x, camera.position.y, camera.position.z]);
        if (api._masque) {
          const fond0 = scene.background;
          scene.background = new THREE.Color(0xff00ff);
          api._masque.render(scene, camera);
          const glm = api._masque.getContext();
          const bufm = new Uint8Array(WM * HM * 4);
          glm.readPixels(0, 0, WM, HM, glm.RGBA, glm.UNSIGNED_BYTE, bufm);
          let rose = 0;
          for (let im = 0; im < bufm.length; im += 4) if (bufm[im] > 240 && bufm[im + 1] < 30 && bufm[im + 2] > 240) rose++;
          pct_hors_decor = +((rose / (WM * HM)) * 100).toFixed(3);
          scene.background = fond0;
        }
      }
      const blancM = new THREE.MeshBasicMaterial({ color: 0xffffff });
      // Les autres corps et le décor écrivent NOIR : avec colorWrite à faux,
      // ils passaient derrière la cible déjà blanche et ne l effaçaient pas.
      const cacheM = new THREE.MeshBasicMaterial({ color: 0x000000, depthWrite: true });
      const voirM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      // Un cache noir par matériau d'origine : s'il est transparent, le cache
      // l'est aussi, avec la même opacité. Avant, tout devenait opaque.
      const noirCache = new Map();
      const noirPour = (orig) => {
        if (!orig) return cacheM;
        let m = noirCache.get(orig);
        if (!m) {
          m = new THREE.MeshBasicMaterial({ color: 0x000000 });
          if (orig.transparent) { m.transparent = true; m.opacity = orig.opacity ?? 1; m.depthWrite = false; }
          noirCache.set(orig, m);
        }
        return m;
      };
      const toutMesh = [];
      scene.traverse((o) => { if (o.isMesh) toutMesh.push(o); });
      const membres = (root) => { const s = new Set(); root.traverse((o) => { if (o.isMesh) s.add(o); }); return s; };
      // Rendu d'identification dans une fenêtre 1,6 x plus grande (même caméra,
      // même centre, focale en pixels identique) : on compte les pixels de la
      // cible dans la fenêtre finale (centre 1/1,6) divisés par tous ses pixels.
      const pixelsCadreId = (root) => {
        if (!api._masqueBig) return null;
        const cible = membres(root);
        const sauve = toutMesh.map((m) => m.material);
        const rougeId = new THREE.MeshBasicMaterial({ color: 0xff0000 });
        const noirId = new THREE.MeshBasicMaterial({ color: 0x000000 });
        for (const m of toutMesh) m.material = cible.has(m) ? rougeId : noirId;
        const fond = scene.background;
        scene.background = null;
        const fov0 = camera.fov, asp0 = camera.aspect;
        const fovBig = (2 * Math.atan(Math.tan(((fov0 * Math.PI) / 180) / 2) * 1.6) * 180) / Math.PI;
        camera.fov = fovBig; camera.aspect = WB / HB; camera.updateProjectionMatrix();
        api._masqueBig.render(scene, camera);
        const gl = api._masqueBig.getContext();
        const buf = new Uint8Array(WB * HB * 4);
        gl.readPixels(0, 0, WB, HB, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        const ax0 = Math.round(WB * 0.1875), ax1 = Math.round(WB * 0.8125), ay0 = Math.round(HB * 0.1875), ay1 = Math.round(HB * 0.8125);
        let tot = 0, dedans = 0;
        for (let y = 0; y < HB; y++) {
          for (let x = 0; x < WB; x++) {
            const k = (y * WB + x) * 4;
            if (buf[k] > 128 && buf[k + 1] < 80 && buf[k + 2] < 80) {
              tot++;
              if (x >= ax0 && x < ax1 && y >= ay0 && y < ay1) dedans++;
            }
          }
        }
        scene.background = fond;
        toutMesh.forEach((m, i) => { m.material = sauve[i]; });
        camera.fov = fov0; camera.aspect = asp0; camera.updateProjectionMatrix();
        return tot > 0 ? +(dedans / tot).toFixed(3) : 0;
      };
      const pixelsBlancs = () => {
        const r = api._masque;
        if (!r) return 0;
        // Le ciel de la scène servait de fond : tout l'écran passait pour du
        // personnage. Fond noir le temps du masque.
        const fond = scene.background;
        scene.background = null;
        r.render(scene, camera);
        scene.background = fond;
        const gl = r.getContext();
        const buf = new Uint8Array(WM * HM * 4);
        gl.readPixels(0, 0, WM, HM, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        let n = 0;
        for (let i = 0; i < buf.length; i += 4) if (buf[i] > 128) n++;
        return n;
      };
      const surface = (root) => {
        if (!api._masque) return null;
        const cible = membres(root);
        const sauve = toutMesh.map((m) => m.material);
        for (const m of toutMesh) m.material = cible.has(m) ? blancM : voirM;
        const seul = pixelsBlancs();
        toutMesh.forEach((m, i) => {
          const orig = Array.isArray(sauve[i]) ? sauve[i][0] : sauve[i];
          m.material = cible.has(m) ? blancM : noirPour(orig);
        });
        const vu = pixelsBlancs();
        toutMesh.forEach((m, i) => { m.material = sauve[i]; });
        return { seul, vu };
      };
      // enveloppe convexe des sommets projetés, découpée au cadre
      const aireSilhouette = (root) => {
        const pts = [];
        root.updateMatrixWorld(true);
        const v = new THREE.Vector3();
        root.traverse((o) => {
          const pos = o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position;
          if (!pos) return;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera);
            pts.push([(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H]);
          }
        });
        if (pts.length < 3) return null;
        return cadreDe(pts, W, H);
      };
      const ajoute = (root, nom, role, perso) => {
        if (!root) return;
        const box = new THREE.Box3().setFromObject(root);
        if (box.isEmpty()) return;
        const p = new THREE.Vector3();
        // Boîtes en pixels de l'image (0..W, 0..H) : le cadrage, la part du
        // groupe et le chevauchement des sous-titres se mesurent là.
        const enPixels = (bb) => {
          const xs = [], ys = [];
          for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
            p.set(x, y, z).project(camera);
            xs.push((p.x * 0.5 + 0.5) * W);
            ys.push((0.5 - p.y * 0.5) * H);
          }
          return { x0: Math.round(Math.min(...xs)), y0: Math.round(Math.min(...ys)), x1: Math.round(Math.max(...xs)), y1: Math.round(Math.max(...ys)) };
        };
        // Silhouette réelle + occlusion réelle.
        const visible = root.visible !== false;
        const sil = visible ? aireSilhouette(root) : null;
        const surf = visible ? surface(root) : null;
        const cadrage = sil && sil.all > 0 ? sil.ratio : 0;
        const occultation = surf && surf.seul > 0 ? Math.min(1, surf.vu / surf.seul) : (visible ? 1 : 0);
        const part = cadrage * occultation;
        const pxBox = sil && sil.hull.length
          ? (() => {
              const xs = sil.hull.map((q) => q[0]), ys = sil.hull.map((q) => q[1]);
              return { x0: Math.round(Math.min(...xs)), y0: Math.round(Math.min(...ys)), x1: Math.round(Math.max(...xs)), y1: Math.round(Math.max(...ys)) };
            })()
          : null;
        // Inclinaison de la tête par rapport à la verticale du monde.
        let angleTete = null;
        if (perso && perso.head) {
          const qh = perso.head.getWorldQuaternion(new THREE.Quaternion());
          const up = new THREE.Vector3(0, 1, 0).applyQuaternion(qh);
          angleTete = +((Math.acos(Math.max(-1, Math.min(1, up.y))) * 180) / Math.PI).toFixed(1);
        }
        let mat = null;
        root.traverse((o) => { if (!mat && o.isMesh && o.material && o.material.transparent) mat = o.material; });
        const hsl = mat && mat.color ? mat.color.getHSL({ h: 0, s: 0, l: 0 }) : null;
        // Angle des bras : mesure du geste (rotation de l'articulation).
        let bras = 0;
        root.traverse((o) => {
          if (o.name === "bras") bras = Math.max(bras, Math.abs(o.rotation.x) + Math.abs(o.rotation.z));
        });
        let tetePx = null, mainPx = null;
        if (perso && perso.head) {
          const hb = new THREE.Box3().setFromObject(perso.head);
          if (!hb.isEmpty()) tetePx = enPixels(hb);
        }
        let brasPx = null;
        if (perso && perso.armR) {
          p.setFromMatrixPosition(perso.armR.matrixWorld).project(camera);
          mainPx = [Math.round((p.x * 0.5 + 0.5) * W), Math.round((0.5 - p.y * 0.5) * H)];
          const ab = new THREE.Box3().setFromObject(perso.armR);
          if (!ab.isEmpty()) brasPx = enPixels(ab);
        }
        const dansCadreId = visible && role !== "invite" ? pixelsCadreId(root) : null;
        // Série 29 : mesures du geste et de la posture, par personnage.
        // torse_deg = angle de l'axe du torse avec la verticale ; visage_cam
        // = angle du nez avec la direction de la caméra ; face_camera = debout
        // + visage vers la caméra + pose d'action sous le seuil (0,30 rad).
        let gesteP = null;
        if (perso && perso.root && perso.head) {
          try {
            scene.updateMatrixWorld(true);
            const qB = perso.body.getWorldQuaternion(new THREE.Quaternion());
            const upB = new THREE.Vector3(0, 1, 0).applyQuaternion(qB);
            const torseDeg = (Math.acos(Math.max(-1, Math.min(1, upB.y))) * 180) / Math.PI;
            const qH = perso.head.getWorldQuaternion(new THREE.Quaternion());
            const fwdH = new THREE.Vector3(0, 0, 1).applyQuaternion(qH);
            const hw = perso.head.getWorldPosition(new THREE.Vector3());
            const toCam = camera.position.clone().sub(hw);
            toCam.y = 0;
            fwdH.y = 0;
            const visCamDeg = fwdH.lengthSq() > 1e-6 && toCam.lengthSq() > 1e-6
              ? (Math.acos(Math.max(-1, Math.min(1, fwdH.clone().normalize().dot(toCam.normalize())))) * 180) / Math.PI
              : 180;
            const hR = perso.mainR || perso.armR;
            const hL = perso.mainL || perso.armL;
            const wR = hR.getWorldPosition(new THREE.Vector3());
            const wL = hL.getWorldPosition(new THREE.Vector3());
            const wS = perso.armR.getWorldPosition(new THREE.Vector3());
            const rp = perso.root.getWorldPosition(new THREE.Vector3());
            const poseAct = Math.max(
              Math.abs(perso.armL.rotation.x), Math.abs(perso.armR.rotation.x),
              Math.abs(perso.armL.rotation.z), Math.abs(perso.armR.rotation.z),
              Math.abs(perso.body.rotation.x), Math.abs(perso.body.rotation.z),
              Math.abs(perso.root.rotation.z),
              Math.abs(perso.legL.rotation.x), Math.abs(perso.legR.rotation.x),
            );
            const debout = Math.abs(perso.root.rotation.z) < 0.25 && Math.abs(perso.body.rotation.x) < 0.45 && Math.abs(perso.body.rotation.z) < 0.45 && Math.abs(perso.legL.rotation.x) < 0.8 && Math.abs(perso.legR.rotation.x) < 0.8;
            const visageCam = visCamDeg <= 25;
            const faceCam = debout && visageCam && poseAct < 0.30;
            const boucheOuv = !!(perso.mouthOpen && perso.mouthOpen.visible && perso.mouthOpen.scale.y > 0.3);
            gesteP = {
              couleur_haut: root.userData.couleurHaut || "",
              expression: root.userData.expression || "",
              torse_deg: +torseDeg.toFixed(1),
              visage_cam_deg: +visCamDeg.toFixed(1),
              debout,
              face_camera: faceCam,
              pose_action: +poseAct.toFixed(3),
              tete_yaw_rel_deg: +(((perso.head.rotation.y || 0) * 180) / Math.PI).toFixed(1),
              tete_absente: !perso.head.visible,
              mains_ecart: +wR.distanceTo(wL).toFixed(3),
              main_y: +wR.y.toFixed(3),
              main_avant_z: +(wR.z - rp.z).toFixed(3),
              main_epaule_dy: +(wR.y - wS.y).toFixed(3),
              main_rel_x: +(wR.x - rp.x).toFixed(3),
              bouche_ouverte: boucheOuv,
              bras_leve_deg: +(() => {
                const wSL = perso.armL.getWorldPosition(new THREE.Vector3());
                const angle = (a, b) => { const d = b.clone().sub(a); const n = d.length() || 1; return (Math.acos(Math.max(-1, Math.min(1, -d.y / n))) * 180) / Math.PI; };
                return Math.max(angle(wS, wR), angle(wSL, wL));
              })().toFixed(1),
              main_droite: [+wR.x.toFixed(3), +wR.y.toFixed(3), +wR.z.toFixed(3)],
              milieu_mains: [+((wR.x + wL.x) / 2).toFixed(3), +((wR.y + wL.y) / 2).toFixed(3), +((wR.z + wL.z) / 2).toFixed(3)],
            };
          } catch {}
        }
        // Tête hors cadre : sommets réels de la tête projetés (pas la boîte
        // englobante, qui dépasse du cadre pour un coin invisible). Coupée si
        // plus de 2 % des sommets de la tête sortent de l'image.
        let teteHorsCadre = false;
        if (visible && perso && perso.head) {
          try {
            let nH = 0, hH = 0;
            const vh = new THREE.Vector3();
            perso.head.updateWorldMatrix(true, true);
            perso.head.traverse((o) => {
              if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
              const posH = o.geometry.attributes.position;
              for (let i = 0; i < posH.count; i++) {
                vh.fromBufferAttribute(posH, i).applyMatrix4(o.matrixWorld).project(camera);
                nH++;
                if (vh.z > 1 || vh.x < -1.0 || vh.x > 1.0 || vh.y < -1.0 || vh.y > 1.0) hH++;
              }
            });
            teteHorsCadre = nH > 0 && hH / nH > 0.02;
          } catch {}
        }
        persos.push({
          dans_cadre_id: dansCadreId,
          tete_hors_cadre: teteHorsCadre,
          root_pos: [+root.position.x.toFixed(2), +root.position.y.toFixed(2), +root.position.z.toFixed(2)],
          geste: gesteP,
          // Trace : quel maillage est mesuré et avec quel matériau.
          maille: root.name,
          px: pxBox || enPixels(box),
          tete: tetePx,
          main: mainPx,
          brasPx,
          matId: mat ? String(mat.uuid).slice(0, 8) : "aucun",
          bras: +((bras * 180) / Math.PI).toFixed(1),
          nom,
          role,
          // Série 30 : apparence du modèle réellement rendu (identification par
          // rendu du rôle visible : haut, peau, cheveux, coupe, sexe, âge).
          apparence: perso?.look ? { shirt: perso.look.shirt, skin: perso.look.skin, hair: perso.look.hair, cut: perso.look.cut, sex: perso.look.sex, age: perso.look.age } : null,
          visible,
          dedans: +cadrage.toFixed(3),
          occlusion: +occultation.toFixed(3),
          part: +part.toFixed(3),
          angleTete,
          aire: sil ? { all: Math.round(sil.all), in: Math.round(sil.in) } : null,
          pixels: surf,
          contour: sil ? sil.hull.map((q) => [Math.round(q[0]), Math.round(q[1])]) : null,
          opacite: mat ? +(mat.opacity ?? 1).toFixed(2) : 1,
          aabb: box.isEmpty() ? null : [+box.min.x.toFixed(2), +box.max.x.toFixed(2), +box.min.y.toFixed(2), +box.max.y.toFixed(2), +box.min.z.toFixed(2), +box.max.z.toFixed(2)],
          teinte: hsl ? Math.round(hsl.h * 360) : null,
        });
      };
      ajoute(hero.root, hero.root.name, "heros", hero);
      ajoute(partner.root, partner.root.name, "secondaire", partner);
      ajoute(ghost && ghost.root, ghost ? ghost.root.name : "", "central", ghost);
      for (const [id, c] of guestCast) ajoute(c.root, id, "invite", c);
      let objet = null;
      if (currentProp && currentProp.visible !== false) {
        let visO = true;
        for (let oO = currentProp; oO; oO = oO.parent) if (oO.visible === false) { visO = false; break; }
        const silO = aireSilhouette(currentProp);
        const surfO = surface(currentProp);
        const dedO = silO && silO.all > 0 ? silO.ratio : 0;
        const occO = surfO && surfO.seul > 0 ? Math.min(1, surfO.vu / surfO.seul) : 1;
        const op = api._objetPorte || null;
        // Gâteau tenu : est-il vraiment entre les deux mains du porteur ?
        let dansMains = "";
        if (op && !op.pose && api._porteurObjet && currentProp.parent === api._porteurObjet.root) {
          try {
            const cC = api._porteurObjet.root === partner.root ? partner : hero;
            scene.updateMatrixWorld(true);
            const wC = new THREE.Vector3();
            currentProp.getWorldPosition(wC);
            const pL = new THREE.Vector3(0, -0.85, 0).applyMatrix4(cC.armL.matrixWorld);
            const pR = new THREE.Vector3(0, -0.85, 0).applyMatrix4(cC.armR.matrixWorld);
            const inv = new THREE.Matrix4().copy(cC.root.matrixWorld).invert();
            const cL = pL.clone().applyMatrix4(inv), cR = pR.clone().applyMatrix4(inv), cG = wC.clone().applyMatrix4(inv);
            dansMains = (cL.x < cG.x && cG.x < cR.x && cG.z > 0.3 && Math.abs(cG.x) < 0.1 && cG.y > 0.8 && cG.y < 2.0 && Math.abs(pL.distanceTo(wC) - pR.distanceTo(wC)) < 0.2 * (cC.root.scale.y || 1)) ? 1 : 0;
          } catch { dansMains = 0; }
        }
        // Série 27 : distance objet–main porteuse (unités du personnage),
        // tenu selon le script, visibilité de l'objet dans le cadre.
        let objet_main_dist = null;
        let objet_main_prise = "";
        let objet_tenu_oui = 0;
        if (op && !op.pose && api._porteurObjet) {
          try {
            const rH = api._porteurObjet.root;
            const cC = rH === ghost?.root ? ghost : rH === hero.root ? hero : rH === partner.root && !partner.root.visible && !plansV21 ? hero : rH === partner.root ? partner : hero;
            scene.updateMatrixWorld(true);
            const wO = new THREE.Vector3();
            currentProp.getWorldPosition(wO);
            const mainR = cC.mainR || cC.armR;
            const mainL = cC.mainL || cC.armL;
            const wR = new THREE.Vector3(); mainR.getWorldPosition(wR);
            const wL = new THREE.Vector3(); mainL.getWorldPosition(wL);
            const spec = specObjetMain(String(propEmoji || ""));
            const deux = spec ? spec.prise === "deux_mains" : false;
            objet_main_prise = spec ? spec.prise : "";
            const wH = deux ? wR.clone().lerp(wL, 0.5) : wR;
            const scC = cC.root.scale.y || 1;
            objet_main_dist = +(wO.distanceTo(wH) / scC).toFixed(3);
            objet_tenu_oui = 1;
          } catch {}
        }
        const estMainObjet = OBJETS_A_MAIN.includes(String(propEmoji || ""));
        // Série 29 : centre monde et taille à l'écran de l'objet (échelle lisible,
        // objet entier dans le cadre, distance aux mains de l'acteur).
        let centreO = null, tailleEcranO = null, entierO = true;
        try {
          scene.updateMatrixWorld(true);
          const bbO = new THREE.Box3().setFromObject(currentProp);
          if (!bbO.isEmpty()) {
            const cO = bbO.getCenter(new THREE.Vector3());
            centreO = [+cO.x.toFixed(3), +cO.y.toFixed(3), +cO.z.toFixed(3)];
            const vO = new THREE.Vector3();
            let x0O = 1e9, x1O = -1e9, y0O = 1e9, y1O = -1e9;
            for (const xx of [bbO.min.x, bbO.max.x]) for (const yy of [bbO.min.y, bbO.max.y]) for (const zz of [bbO.min.z, bbO.max.z]) {
              vO.set(xx, yy, zz).project(camera);
              const sx = (vO.x * 0.5 + 0.5) * W, sy = (0.5 - vO.y * 0.5) * H;
              x0O = Math.min(x0O, sx); x1O = Math.max(x1O, sx);
              y0O = Math.min(y0O, sy); y1O = Math.max(y1O, sy);
            }
            tailleEcranO = +((y1O - y0O) / H).toFixed(3);
            entierO = x0O >= 0 && x1O <= W && y0O >= 0 && y1O <= H;
          }
        } catch {}
        objet = {
          nom: propEmoji || "",
          centre: centreO,
          taille_ecran: tailleEcranO,
          entier_ecran: entierO,
          echelle: +Math.max(propHolder.scale.x, propHolder.scale.y, propHolder.scale.z).toFixed(2),
          visible: visO,
          dedans: +dedO.toFixed(3),
          occlusion: +occO.toFixed(3),
          part: +(dedO * occO).toFixed(3),
          porte: !!op,
          nom_porte: op ? op.nom : "",
          porteur: op ? op.porteur : "",
          pose: !!(op && op.pose),
          dans_mains: dansMains,
          parent: currentProp.parent === hero.root ? "heros" : currentProp.parent === partner.root ? "secondaire" : "propHolder",
          // Mesures série 27 (petits objets à la main)
          objet_main_dist,
          objet_main_prise,
          objet_tenu_oui,
          objet_visible: +dedO.toFixed(3),
          objet_spec: estMainObjet,
        };
      }
      // Série 32 : deuxième objet visible (chaussette à côté du ticket, etc.).
      let objet2 = null;
      if (currentProp2 && currentProp2.visible !== false) {
        try {
          scene.updateMatrixWorld(true);
          const bb2 = new THREE.Box3().setFromObject(currentProp2);
          if (!bb2.isEmpty()) {
            const c2 = bb2.getCenter(new THREE.Vector3());
            const v2 = c2.clone().project(camera);
            const dansCadre2 = Math.abs(v2.x) <= 1 && Math.abs(v2.y) <= 1 && v2.z > -1 && v2.z < 1;
            let vis2 = true;
            for (let o2 = currentProp2; o2; o2 = o2.parent) if (o2.visible === false) { vis2 = false; break; }
            objet2 = { nom: currentProp2.name || "", centre: [+c2.x.toFixed(3), +c2.y.toFixed(3), +c2.z.toFixed(3)], visible: vis2, dans_cadre: dansCadre2 };
          }
        } catch {}
      }
      // accessoires du lieu : aucun ne doit depasser des murs
      let prop_dans_mur = 0;
      const accessoires = [];
      if (bornesMes.ferme && currentProp) {
        const bbP = new THREE.Box3().setFromObject(propHolder);
        if (!bbP.isEmpty()) {
          prop_dans_mur = +Math.max(0, bornesMes.x0 - bbP.min.x, bbP.max.x - bornesMes.x1, bornesMes.z0 - bbP.min.z, bbP.max.z - bornesMes.z1).toFixed(3);
        }
        accessoires.push({ nom: propEmoji || "objet", dans_mur: prop_dans_mur });
      }
      if (bornesMes.ferme) {
        const grpMes = sets.get(currentSet);
        const nomsAmb = new Set(["lampe", "plante", "commode", "table", "chaise", "banc", "poubelle", "lampadaire", "rampe", "panneauBoutons", "afficheur", "plafonnier"]);
        const vusAmb = new Set();
        if (grpMes) {
          grpMes.traverse((o) => {
            if (!o.isMesh || !nomsAmb.has(o.name) || vusAmb.has(o.name)) return;
            vusAmb.add(o.name);
            const bb = new THREE.Box3().setFromObject(o);
            if (bb.isEmpty()) return;
            const dep = Math.max(0, bornesMes.x0 - bb.min.x, bb.max.x - bornesMes.x1, bornesMes.z0 - bb.min.z, bb.max.z - bornesMes.z1);
            accessoires.push({ nom: o.name, dans_mur: +dep.toFixed(3) });
          });
        }
      }
      api._accessoires = accessoires;
      // Repères d'ascenseur visibles : afficheur, panneau de boutons, rampe,
      // battants de porte (au moins 1 sur chaque image de cabine).
      let repere_ascenseur_visible = 0;
      let fov_camera = +camera.fov.toFixed(2);
      let inclinaison_camera_deg = 0;
      {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        inclinaison_camera_deg = +(Math.abs(Math.asin(Math.max(-1, Math.min(1, fwd.y))) * 180 / Math.PI)).toFixed(2);
        if (currentSet === "elevator") {
          const grpR = sets.get(currentSet);
          const vusR = new Set();
          const vc = new THREE.Vector3();
          if (grpR) grpR.traverse((o) => {
            if (!o.isMesh || !o.visible) return;
            const nm = o.name;
            if (!["afficheur", "panneauBoutons", "rampe", "battant", "porteGauche", "porteDroite"].includes(nm)) return;
            const bb = new THREE.Box3().setFromObject(o);
            if (bb.isEmpty()) return;
            bb.getCenter(vc).project(camera);
            if (vc.z > -1 && vc.z < 1 && Math.abs(vc.x) <= 1.05 && Math.abs(vc.y) <= 1.05) {
              vusR.add(nm === "battant" ? (o.parent?.name || "battant") : nm);
            }
          });
          repere_ascenseur_visible = vusR.size;
        }
      }
      // Série 28 : figurants entiers / têtes coupées / chevauchement, et
      // amplitude du geste joué (preuve automatique « action visible »).
      let figurantsMes = { n: 0, entiers: 0, tetesCoupees: 0, chevauchement: 0, bouche_ouverte: 0, pose_max: 0, bras_max_deg: 0, espace_min_px: null, espace_min_pct: null, largeur_corps_px: null, paires_touchees: 0, rangees: 0, expressions: {} };
      try {
        if (crowdGroup.visible) {
          const vis = crowd.filter((p) => p.c.root.visible);
          figurantsMes.n = vis.length;
          const boites = [];
          const bbF = new THREE.Box3();
          const coinF = new THREE.Vector3();
          for (const p of vis) {
            const cc = p.c;
            const expF = cc.root.userData.expression || "";
            if (expF) figurantsMes.expressions[expF] = (figurantsMes.expressions[expF] || 0) + 1;
            if (cc.mouthOpen && cc.mouthOpen.visible && cc.mouthOpen.scale.y > 0.3) figurantsMes.bouche_ouverte += 1;
            const pm = Math.max(Math.abs(cc.armL.rotation.x), Math.abs(cc.armR.rotation.x), Math.abs(cc.legL.rotation.x), Math.abs(cc.legR.rotation.x), Math.abs(cc.body.rotation.x), Math.abs(cc.body.rotation.z));
            figurantsMes.pose_max = Math.max(figurantsMes.pose_max, +pm.toFixed(3));
            figurantsMes.bras_max_deg = Math.max(figurantsMes.bras_max_deg, +((Math.max(Math.abs(cc.armL.rotation.x), Math.abs(cc.armR.rotation.x)) * 180) / Math.PI).toFixed(1));
            // Boîte 2D à l'image (pixels) : largeur de corps et espace entre voisins.
            bbF.setFromObject(cc.root);
            if (bbF.isEmpty()) continue;
            let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
            for (const xx of [bbF.min.x, bbF.max.x]) for (const yy of [bbF.min.y, bbF.max.y]) for (const zz of [bbF.min.z, bbF.max.z]) {
              coinF.set(xx, yy, zz).project(camera);
              const px = (coinF.x * 0.5 + 0.5) * W;
              const py = (-coinF.y * 0.5 + 0.5) * H;
              if (px < x0) x0 = px; if (px > x1) x1 = px;
              if (py < y0) y0 = py; if (py > y1) y1 = py;
            }
            const dedans = x0 >= 0 && x1 <= W && y0 >= 0 && y1 <= H;
            const teteCoupee = y0 < 0;
            if (dedans) figurantsMes.entiers += 1;
            if (teteCoupee) figurantsMes.tetesCoupees += 1;
            boites.push({ x0, x1, y0, y1, w: x1 - x0, cx: (x0 + x1) / 2, z: cc.root.position.z });
          }
          for (let a = 0; a < vis.length; a++) {
            for (let b = a + 1; b < vis.length; b++) {
              const pa = vis[a].c.root.position, pb = vis[b].c.root.position;
              if (Math.abs(pa.x - pb.x) < 1.0 && Math.abs(pa.z - pb.z) < 0.7) figurantsMes.chevauchement += 1;
            }
          }
          if (boites.length > 1) {
            const largeurMoy = boites.reduce((s, b) => s + b.w, 0) / boites.length;
            const gap2D = (a, b) => {
              const dx = Math.max(0, Math.max(a.x0 - b.x1, b.x0 - a.x1));
              const dy = Math.max(0, Math.max(a.y0 - b.y1, b.y0 - a.y1));
              return Math.hypot(dx, dy);
            };
            const tri = [...boites].sort((a, b) => a.cx - b.cx);
            let minG = 1e9;
            for (let i = 1; i < tri.length; i++) minG = Math.min(minG, gap2D(tri[i - 1], tri[i]));
            let touche = 0;
            for (let i = 0; i < boites.length; i++) for (let j = i + 1; j < boites.length; j++) if (gap2D(boites[i], boites[j]) <= 0.5) touche++;
            figurantsMes.espace_min_px = +minG.toFixed(1);
            figurantsMes.largeur_corps_px = +largeurMoy.toFixed(1);
            figurantsMes.espace_min_pct = +(100 * minG / Math.max(1, largeurMoy)).toFixed(1);
            figurantsMes.paires_touchees = touche;
            figurantsMes.rangees = new Set(boites.map((b) => Math.round(b.z * 10))).size;
          }
        }
      } catch {}
      let poseAmplitude = 0;
      try {
        const mainsPose = [hero, partner, ghost];
        for (const [, gP] of guestCast) mainsPose.push(gP);
        if (crowdGroup.visible) for (const cP of crowd) if (cP.c.root.visible) mainsPose.push(cP.c);
        for (const cM of mainsPose) {
          if (!cM || !cM.root || !cM.root.visible) continue;
          for (const part of [cM.armL, cM.armR, cM.legL, cM.legR]) {
            if (part) poseAmplitude = Math.max(poseAmplitude, Math.abs(part.rotation.x), Math.abs(part.rotation.z));
          }
          if (cM.body) poseAmplitude = Math.max(poseAmplitude, Math.abs(cM.body.rotation.x));
        }
      } catch {}
      // Série 29 : sujet principal = personnage visible qui occupe la plus
      // grande part du cadre. Le drapeau « tête coupée » et « face caméra »
      // ne comptent que sur lui (avant, un figurant au bord suffisait).
      let principalP = null;
      for (const pp of persos) {
        if (!pp.visible || !(pp.part > 0)) continue;
        if (!principalP || pp.part > principalP.part) principalP = pp;
      }
      let teteCoupee = false;
      if (principalP) teteCoupee = !!principalP.tete_hors_cadre;
      // Écart entre le centre de l'objet et le milieu des mains du principal.
      let objetMainsInfo = null;
      if (objet && objet.centre && principalP && principalP.geste) {
        const mm = principalP.geste.milieu_mains;
        const d = Math.hypot(objet.centre[0] - mm[0], objet.centre[1] - mm[1], objet.centre[2] - mm[2]);
        objetMainsInfo = { centre: objet.centre, milieu_mains: mm, distance: +d.toFixed(3) };
      }
      if (api._beatDbg) {
        api._beatDbg.final = {
          hero: [+hero.root.position.x.toFixed(2), +hero.root.position.y.toFixed(2), +hero.root.position.z.toFixed(2), hero.root.visible],
          partner: [+partner.root.position.x.toFixed(2), +partner.root.position.y.toFixed(2), +partner.root.position.z.toFixed(2), partner.root.visible],
          ghost: ghost ? [+ghost.root.position.x.toFixed(2), +ghost.root.position.y.toFixed(2), +ghost.root.position.z.toFixed(2), ghost.root.visible] : null,
          guests: [...guestCast.entries()].map(([k, c]) => [k, +c.root.position.x.toFixed(2), +c.root.position.z.toFixed(2), c.root.visible]),
        };
      }
      api.verif = {
        t: +t.toFixed(2),
        scene: idx,
        persos,
        objet,
        objet2,
        objet_mains: objetMainsInfo,
        sujet_principal: principalP ? { nom: principalP.nom,         role: principalP.role, part: principalP.part, visible: principalP.visible, face_camera: !!principalP.geste?.face_camera, couleur_haut: principalP.geste?.couleur_haut || "" } : null,
        beat_dbg: api._beatDbg || null,
        tete_coupee: teteCoupee,
        geste_principal: principalP ? principalP.geste : null,
        plan_type: cur?.planType || "",
        plan_kind: planShotCur.kind,
        action_jouee: act || "",
        insert_contexte: Object.entries(insertCtxParts).filter(([, g]) => g.visible).map(([k]) => k),
        pose_amplitude: +poseAmplitude.toFixed(3),
        figurants: figurantsMes,
        camera_dans_piece,
        pct_hors_decor,
        prop_dans_mur,
        accessoires,
        repere_ascenseur_visible,
        fov_camera,
        inclinaison_camera_deg,
        transition: api._trans?.type || "",
        portes_ouvertes: api._trans?.k ?? "",
        heros_z: +hero.root.position.z.toFixed(3),
        heros_x: +hero.root.position.x.toFixed(3),
        sec_z: +partner.root.position.z.toFixed(3),
        sec_x: +partner.root.position.x.toFixed(3),
        geste: api._geste || null,
        genres: distribution
          ? {
              heros: distribution.heros?.genre || "",
              secondaire: distribution.secondaire?.genre || "",
              central: distribution.central?.genre || "",
              noms: [distribution.heros?.nom || "", distribution.secondaire?.nom || "", distribution.central?.nom || ""],
            }
          : null,
      };
    } catch {}

    // Chevauchement des boîtes englobantes des nommés visibles (0 = aucun).
    api._chevauche = null;
    if (distribution) {
      try {
        const rn = [];
        if (hero.root.visible) rn.push(hero.root);
        if (partner.root.visible) rn.push(partner.root);
        if (ghost && ghost.root.visible) rn.push(ghost.root);
        let maxO = 0, paires = 0;
        for (let a = 0; a < rn.length; a++) for (let b = a + 1; b < rn.length; b++) {
          const A = new THREE.Box3().setFromObject(rn[a]), B = new THREE.Box3().setFromObject(rn[b]);
          if (A.isEmpty() || B.isEmpty()) continue;
          paires++;
          const ox = Math.min(A.max.x, B.max.x) - Math.max(A.min.x, B.min.x);
          const oy = Math.min(A.max.y, B.max.y) - Math.max(A.min.y, B.min.y);
          const oz = Math.min(A.max.z, B.max.z) - Math.max(A.min.z, B.min.z);
          const pen = ox > 0 && oy > 0 && oz > 0 ? Math.min(ox, oy, oz) : 0;
          if (pen > maxO) maxO = pen;
        }
        if (paires) api._chevauche = +maxO.toFixed(3);
      } catch {}
    }
    api.last = { setId, idx, place: placeId, kind: planShotCur.kind, focus: planFocV21 ? planFocV21.focus : "", cam: planShotCur.cam, pi, count: plans.count, heroX, heroZ, t, mood: endZone ? "happy" : emotionDeScene(cur), act: act || "", geste: api._geste || null, accessoires: api._accessoires || [], prop: endZone ? "" : namedPropNow || propEmoji || "", propShown: !!currentProp, occlFixed: occ.fixed, masques: api._masques || [], gabarit: api._gabarit || null, chevauche: api._chevauche ?? null, centre: api._centre ?? null, occlLeft: occ.left, occBlocked: occ.blocked, garde: api._garde || null, camAt: [camera.position.x, camera.position.y, camera.position.z].map((v) => +v.toFixed(1)), camTgt: [target.x, target.y, target.z].map((v) => +v.toFixed(2)), placeX: +place.x.toFixed(2), dir: +dir.toFixed(1), heroAt: [+heroWX.toFixed(1), +heroWZ.toFixed(1)], ghostAt: ghost?.root.visible ? [ghost.root.position.x, ghost.root.position.z].map((v) => +v.toFixed(1)) : null };
  }

  function dispose() {
    scene.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material?.dispose?.();
      }
    });
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch {}
  }

  // cast : les deux personnages principaux + les rôles secondaires entrés en
  // scène (le gardien, la grand-mère…), utile pour la couverture et les tests.
  // Diagnostic (tests uniquement) : une tête seule, coupe imposée, pour vérifier
  // que les cheveux suivent le crâne de face, de profil et de trois quarts.
  const makeHead = (opts) => {
    const c = makeCharacter(pal, seedBase + 3, opts);
    scene.add(c.root);
    return c;
  };
  const api = { canvas, draw, dispose, override: null, forceSet: "", city, last: null, cast: { hero, partner, ghost, guests: guestCast }, dbg: { scene, camera, hero, sets, propHolder, makeHead } };
  // Le contrôle de l'image, appelable depuis la page : renvoie l'état de la
  // dernière image dessinée (personnages, matériau, part dans le cadre).
  api.verifier = () => api.verif || null;
  if (typeof window !== "undefined") window.__verifier = api.verifier;
  return api;
}

/**
 * Résumé des plans d'un film (diagnostic) : nombre, durée, lieu. Sert à
 * vérifier qu'aucun plan ne dépasse 3,2 s et que les six lieux sont filmés.
 * Les comptes sont calculés avec la même graine que le rendu.
 */
export function planSummary(video, timeline) {
  let h = 0;
  const key = `${video?.id || ""}|${video?.title || "x"}`;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  const seedBase = h % 60;
  const scenes = timeline?.scenes || [];
  return scenes.map((s, i) => {
    const n = plansOfScene(s, seedBase, scenes.length, i);
    return { idx: i, place: placeAt(i, scenes.length), count: n.count, dur: +n.dur.toFixed(2), sceneDur: +s.dur.toFixed(2) };
  });
}

/** Vignette 3D pour la galerie de styles (une seule image). */
export function renderStyleFrame3D(W, H, style, video, timeline, t) {
  const stage = createStage3D(W, H, style, video, timeline);
  // cadrage fixe et lisible pour les vignettes de la galerie
  stage.override = { pos: [0, 2.5, 8.4], target: [0, 1.45, 0], fov: 52 };
  stage.draw(t);
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  out.getContext("2d").drawImage(stage.canvas, 0, 0, W, H);
  stage.dispose();
  return out;
}
