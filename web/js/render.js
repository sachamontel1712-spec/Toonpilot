/**
 * Moteur d'animation : dessine la vidéo cartoon frame par frame sur un canvas,
 * mixe la voix (+ musique optionnelle) et enregistre le tout en MP4/WebM.
 * Aucune dépendance, aucun serveur de rendu, aucun coût.
 *
 * Ce n'est pas un diaporama : chaque plan a une caméra qui bouge (travelling,
 * zoom, secousse), des personnages articulés (jambes, genoux, bras, tête) qui
 * marchent, entrent en scène, gestualisent et bougent la bouche sur les mots,
 * un second personnage qui réagit, des accessoires animés et des transitions
 * de montage. Trois directions artistiques :
 *   roblox     → personnages en blocs, pièce 3D la nuit
 *   toon       → personnages ronds, rue éclairée, ombres douces
 *   cartoon2d  → grosses têtes, contours épais, ville en aplats
 */

import { createStage3D, renderStyleFrame3D } from "./scene3d.js";
import { sceneSet, sceneGuest, sceneProp, sceneAction } from "./sets.js";
import { canEncodeMp4, encodeMp4 } from "./mp4.js";

const DISPLAY = '"Arial Black","Arial Bold","Segoe UI Black",Impact,sans-serif';
const UI = '"Segoe UI",system-ui,-apple-system,Roboto,sans-serif';
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

// Plus de blanc entre deux scènes : la voix des références est continue.
// Un GAP négatif fait démarrer la scène suivante AVANT la fin de la précédente :
// les deux voix se chevauchent de ~0,1 s, ce qui soude les phrases au lieu de
// les hacher. La musique et les effets gardent leur place.
const GAP = -0.22;
const END_CARD = 1.6;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeIn = (x) => Math.pow(clamp(x), 2.2);
const easeBack = (x) => {
  const c = 1.6;
  const p = clamp(x) - 1;
  return 1 + (c + 1) * p * p * p + c * p * p;
};
const lerp = (a, b, x) => a + (b - a) * clamp(x);
const rnd = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hash = (s) => {
  let h = 0;
  for (let i = 0; i < String(s).length; i++) h = (h * 31 + String(s).charCodeAt(i)) % 100000;
  return h;
};

export function estimateDur(text) {
  const words = (text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1.8, Math.min(6, words / 2.6 + 0.5));
}

/**
 * Silence utile : une voix peut commencer et finir par du souffle (-50 dB).
 * On rogne tout ce qui reste sous -40 dB, avec 20 ms de marge pour ne pas
 * couper l'attaque d'une consonne. Sans ce rognage, chaque phrase traînait
 * 200 à 400 ms de vide et les scènes semblaient s'arrêter.
 */
export function trimSilence(buffer) {
  if (!buffer || !buffer.length) return buffer;
  const th = Math.pow(10, -40 / 20);
  const data = buffer.getChannelData(0);
  let a = 0;
  while (a < data.length && Math.abs(data[a]) < th) a++;
  let b = data.length - 1;
  while (b > a && Math.abs(data[b]) < th) b--;
  if (a >= b) return buffer;
  const margin = Math.round(buffer.sampleRate * 0.02);
  const start = Math.max(0, a - margin);
  const end = Math.min(buffer.length, b + margin);
  if (end - start >= buffer.length - 2) return buffer;
  const out = new AudioBuffer({
    length: end - start,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
  });
  for (let c = 0; c < buffer.numberOfChannels; c++) out.copyToChannel(buffer.getChannelData(c).subarray(start, end), c);
  return out;
}

/**
 * La durée du film vient de la voix, jamais d'une cible : aucune pause n'est
 * ajoutée pour atteindre une durée. `TAIL` compense le GAP négatif, si bien
 * que la phrase suivante démarre exactement quand la précédente se termine
 * (zéro silence entre deux répliques). Un script trop court se règle côté
 * écriture (plus de scènes, plus de mots), pas dans le montage.
 */
const TAIL = -GAP;

export function buildTimeline(video, buffers, rate = 1, targetSeconds = 0) {
  const bases = (video.scenes || []).map((s, i) => {
    const raw = buffers?.[i]?.duration;
    const audioDur = raw ? raw / Math.max(0.5, rate) : undefined;
    return audioDur || estimateDur(s.narration);
  });
  let t = 0;
  const scenes = video.scenes.map((s, i) => {
    const audioDur = bases[i];
    const dur = audioDur + TAIL;
    const item = { ...s, start: t, dur, audioDur };
    t += dur + GAP;
    return item;
  });
  return { scenes, total: t + END_CARD, endStart: t };
}

/**
 * Rognage interne : la voix de synthèse laisse des blancs à chaque virgule ou
 * changement de phrase. On garde 60 ms pour que la voix respire, et on coupe
 * le reste. Sans ce passage, quinze scènes font quinze fois 0,2 à 0,4 s de vide
 * et l'histoire semble s'arrêter entre deux répliques.
 */
export function tightenSilence(buffer, maxSilence = 0.12) {
  if (!buffer || !buffer.length) return buffer;
  const th = Math.pow(10, -40 / 20);
  const sr = buffer.sampleRate;
  const win = Math.max(16, Math.round(sr * 0.01));
  const data = buffer.getChannelData(0);
  const silent = [];
  for (let i = 0; i < data.length; i += win) {
    const end = Math.min(data.length, i + win);
    let s = 0;
    for (let j = i; j < end; j++) s += data[j] * data[j];
    silent.push(Math.sqrt(s / Math.max(1, end - i)) < th);
  }
  const keep = Math.round(sr * 0.06);
  const runs = [];
  for (let i = 0; i < silent.length; i++) {
    if (!silent[i]) continue;
    let j = i;
    while (j + 1 < silent.length && silent[j + 1]) j++;
    const start = i * win;
    const end = Math.min(data.length, (j + 1) * win);
    if (end - start > sr * maxSilence) runs.push([start, end]);
    i = j;
  }
  if (!runs.length) return buffer;
  let length = data.length;
  for (const [a, b] of runs) length -= Math.max(0, b - a - keep);
  if (length < sr * 0.3) return buffer;
  const out = new AudioBuffer({ length, numberOfChannels: buffer.numberOfChannels, sampleRate: sr });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = out.getChannelData(c);
    let read = 0;
    let write = 0;
    for (const [a, b] of runs) {
      const cutFrom = a + keep;
      dst.set(src.subarray(read, cutFrom), write);
      write += cutFrom - read;
      read = b;
    }
    dst.set(src.subarray(read), write);
  }
  return out;
}

// Un sous-titre montre UN mot : un signe de ponctuation isolé ne s'affiche
// jamais seul. Les signes fermants (», ., ?, …) restent collés au mot d'avant,
// les signes ouvrants («, () au mot d'après.
const PUNCT_ONLY = /^[,.;:!?…«»()\-–—'’"%]+$/;
const PUNCT_CLOSING = /^[,.;:!?…»)\-–—%]+$/;

function wordSchedule(narration, dur, motsReels) {
  // mots horodatés par le fournisseur (cache de voix) : on les suit tels quels.
  if (Array.isArray(motsReels) && motsReels.length) {
    return motsReels.map((m) => ({ w: m.w, start: m.start, end: m.end }));
  }
  const raw = (narration || "").split(/\s+/).filter(Boolean);
  // 1. on recolle les signes isolés sur le mot voisin
  const ws = [];
  let prefix = "";
  for (const tok of raw) {
    if (PUNCT_ONLY.test(tok)) {
      if (ws.length && PUNCT_CLOSING.test(tok)) ws[ws.length - 1] += tok;
      else prefix += tok;
      continue;
    }
    ws.push(prefix + tok);
    prefix = "";
  }
  // un signe resté en fin de phrase rejoint le dernier mot disponible
  if (prefix) {
    if (ws.length) ws[ws.length - 1] += prefix;
    else ws.push(prefix);
  }
  const weights = ws.map((w) => w.length + 1 + (/[,.;:!?…]$/.test(w) ? 2 : 0));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return ws.map((w, i) => {
    const start = (acc / total) * dur;
    acc += weights[i];
    return { w, start, end: (acc / total) * dur };
  });
}

/* ======================================================================
   Petits utilitaires de dessin
   ====================================================================== */

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrap(ctx, text, maxWidth, maxLines = 3) {
  const ws = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of ws) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function fitText(ctx, text, maxWidth, baseSize, weight, font, maxLines = 3) {
  let size = baseSize;
  for (let i = 0; i < 26; i++) {
    ctx.font = `${weight} ${size}px ${font}`;
    const lines = wrap(ctx, text, maxWidth, maxLines);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (widest <= maxWidth && lines.length <= maxLines) return { size, lines };
    size *= 0.92;
  }
  ctx.font = `${weight} ${size}px ${font}`;
  return { size, lines: wrap(ctx, text, maxWidth, maxLines) };
}

function hexA(hex, a) {
  const h = String(hex).replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(hex, amount) {
  const h = String(hex).replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(clamp(v + 255 * amount, 0, 255)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/* ======================================================================
   Personnages articulés
   ----------------------------------------------------------------------
   Un squelette minimal (hanche, genoux, épaules, coudes, tête) dessiné en
   trois habillages. Tout est piloté par un « rôle » calculé à partir de la
   scène : marche, geste, saut, parole, regard.
   ====================================================================== */

const RIG = {
  block: { headW: 0.3, headH: 0.285, torsoW: 0.34, torsoH: 0.27, leg: 0.255, arm: 0.25, limb: 0.105, rad: 0.02, line: 0 },
  toon: { headR: 0.16, torsoW: 0.28, torsoH: 0.235, leg: 0.26, arm: 0.225, limb: 0.062, rad: 0.032, line: 0.011 },
  big: { headR: 0.245, torsoW: 0.225, torsoH: 0.2, leg: 0.22, arm: 0.185, limb: 0.052, rad: 0.03, line: 0.014 },
};

function seg(ctx, w, len, fill, lw, stroke, rad) {
  rr(ctx, -w / 2, 0, w, len, Math.min(rad, w / 2));
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw > 0 && stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/** Une jambe à deux segments, pied compris. */
function legLimb(ctx, x, y, len, w, swing, knee, colors, rig, lw, outline) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(swing);
  seg(ctx, w, len * 0.55, colors.pants, lw, outline, rig.rad);
  ctx.translate(0, len * 0.55);
  ctx.rotate(-knee);
  seg(ctx, w * 0.92, len * 0.45, colors.pants, lw, outline, rig.rad);
  ctx.translate(0, len * 0.45);
  rr(ctx, -w * 0.5, -len * 0.03, w * 1.45, len * 0.11, len * 0.04);
  ctx.fillStyle = colors.shoe;
  ctx.fill();
  if (lw > 0) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();
}

/** Un bras à deux segments, main ronde. */
function armLimb(ctx, x, y, len, w, swing, bend, colors, rig, lw, outline) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(swing);
  seg(ctx, w, len * 0.52, colors.sleeve, lw, outline, Math.min(rig.rad, w / 2));
  ctx.translate(0, len * 0.52);
  ctx.rotate(bend);
  seg(ctx, w * 0.9, len * 0.48, colors.arm, lw, outline, Math.min(rig.rad, (w * 0.9) / 2));
  ctx.translate(0, len * 0.48);
  ctx.beginPath();
  ctx.arc(0, w * 0.22, w * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = colors.arm;
  ctx.fill();
  if (lw > 0) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();
}

function drawFace(ctx, cx, cy, w, hh, p, look, mood, talk, blink, seed, t, gaze = 0) {
  const lw = Math.max(1.4, w * (look === "block" ? 0.035 : 0.05));
  const eyeY = cy + hh * (look === "block" ? 0.06 : 0.02);
  const eyeDx = w * (look === "block" ? 0.2 : 0.22);
  const eyeR = w * (look === "block" ? 0.055 : 0.085);
  // le regard suit une direction hors champ : on ne fixe pas le spectateur
  const lookX = Math.sin(t * 0.6 + seed) * eyeR * 0.14 + gaze * eyeR * 0.9;

  for (const side of [-1, 1]) {
    if (look === "big") {
      ctx.fillStyle = "#fdfbf4";
      ctx.beginPath();
      ctx.ellipse(cx + side * eyeDx, eyeY, eyeR, eyeR * (1 - blink * 0.94), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(24,20,20,0.85)";
      ctx.lineWidth = lw;
      ctx.stroke();
      if (blink < 0.7) {
        ctx.fillStyle = "#16121a";
        ctx.beginPath();
        ctx.arc(cx + side * eyeDx + lookX, eyeY + eyeR * 0.06, eyeR * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (look === "block") {
      ctx.fillStyle = "#1b1520";
      ctx.beginPath();
      ctx.ellipse(cx + side * eyeDx, eyeY, eyeR * 0.9, eyeR * (1 - blink * 0.92), 0, 0, Math.PI * 2);
      ctx.fill();
      if (blink < 0.6) {
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.beginPath();
        ctx.arc(cx + side * eyeDx + eyeR * 0.28, eyeY - eyeR * 0.35, eyeR * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(cx + side * eyeDx, eyeY, eyeR, eyeR * (1 - blink * 0.94), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(24,20,20,0.85)";
      ctx.lineWidth = lw;
      ctx.stroke();
      if (blink < 0.7) {
        ctx.fillStyle = "#16121a";
        ctx.beginPath();
        ctx.arc(cx + side * eyeDx + lookX, eyeY + eyeR * 0.08, eyeR * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.beginPath();
        ctx.arc(cx + side * eyeDx + lookX - eyeR * 0.14, eyeY - eyeR * 0.02, eyeR * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // sourcils
  const tilt = mood === "angry" ? 0.5 : mood === "sad" ? -0.4 : mood === "shock" ? -0.15 : 0.06;
  const lift = mood === "shock" ? eyeR * 1.5 : eyeR * 0.95;
  ctx.strokeStyle = look === "block" ? p.hair : "rgba(28,22,24,0.92)";
  ctx.lineWidth = lw * 1.5;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * (eyeDx - eyeR * 1.1), eyeY - lift - side * tilt * eyeR * 0.4);
    ctx.lineTo(cx + side * (eyeDx + eyeR * 1.1), eyeY - lift + side * tilt * eyeR * 0.4);
    ctx.stroke();
  }

  // bouche : elle s'ouvre sur les mots prononcés
  const my = cy + hh * 0.34;
  ctx.strokeStyle = look === "block" ? "#3a1220" : "#2a1b21";
  ctx.fillStyle = "#40121f";
  ctx.lineWidth = lw * 1.3;
  if (mood === "shock" && talk < 0.2) {
    ctx.beginPath();
    ctx.ellipse(cx, my, w * 0.06, w * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (talk > 0.08) {
    ctx.beginPath();
    ctx.ellipse(cx, my, w * 0.085, w * 0.03 + talk * w * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = lw;
    ctx.stroke();
  } else if (mood === "happy") {
    ctx.beginPath();
    ctx.arc(cx, my - w * 0.06, w * 0.13, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  } else if (mood === "sad" || mood === "angry") {
    ctx.beginPath();
    ctx.arc(cx, my + w * 0.1, w * 0.12, 1.16 * Math.PI, 1.84 * Math.PI);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.09, my);
    ctx.quadraticCurveTo(cx, my + w * 0.045, cx + w * 0.09, my);
    ctx.stroke();
  }

  if (look !== "block") {
    ctx.globalAlpha *= 0.3;
    ctx.fillStyle = p.accent2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + side * w * 0.34, my - w * 0.02, w * 0.075, w * 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha /= 0.3;
  }
}

/**
 * Dessine un personnage complet.
 * a = { x, ground, h, facing, p, look, mood, talk, gest, walk, phase,
 *       jump, lean, headTurn, alpha, seed, t }
 */
function drawActor(ctx, a) {
  const { p, look = "toon", mood = "neutral", t = 0, h = 600, alpha = 1, seed = 0 } = a;
  const rig = RIG[look] || RIG.toon;
  const facing = a.facing === -1 ? -1 : 1;
  const walk = clamp(a.walk || 0);
  const phase = a.phase || 0;
  const gest = clamp(a.gest || 0);
  const talk = clamp(a.talk || 0);
  const lean = a.lean || 0;
  const headTurn = a.headTurn || 0;
  const gaze = a.gaze || 0;
  const outline = look === "block" ? null : "rgba(26,20,22,0.92)";
  const lw = look === "block" ? 0 : Math.max(1.4, h * rig.line);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(a.x, a.ground + (a.jump || 0));
  ctx.scale(facing, 1);

  // ombre portée (plus petite quand le personnage saute)
  const sh = 1 - clamp((a.jump || 0) / (h * 0.25)) * 0.45;
  ctx.save();
  ctx.globalAlpha = 0.3 * alpha;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.ellipse(0, 2, h * 0.17 * sh, h * 0.032 * sh, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const legLen = h * rig.leg;
  const torsoH = h * rig.torsoH;
  const torsoW = h * rig.torsoW;
  const hipY = -legLen;
  const torsoTop = hipY - torsoH;
  const headR = h * (rig.headR || 0);
  const headW = h * (rig.headW || 0);
  const headH = h * (rig.headH || 0);

  const colors = {
    pants: p.pants || shade(p.shirt, -0.42),
    shoe: look === "block" ? shade(p.shirt, -0.62) : "#f4f1ea", // baskets blanches, comme les personnages des exemples
    sleeve: p.shirt,
    arm: look === "block" ? shade(p.shirt, -0.1) : p.skin,
  };

  // respiration + poids du corps
  const breathe = Math.sin(t * 1.7 + seed) * h * 0.004;
  const shift = Math.sin(t * 0.9 + seed) * h * 0.006;

  // ---- jambes
  const stride = 0.62 * walk;
  const knee = (ph) => (0.06 + Math.max(0, Math.cos(ph)) * 0.75 * walk) * (walk > 0.02 ? 1 : 0.08);
  legLimb(ctx, -h * 0.062, hipY + breathe, legLen, h * rig.limb * 1.12, Math.sin(phase) * stride, knee(phase), colors, rig, lw, outline);
  legLimb(ctx, h * 0.062, hipY + breathe, legLen, h * rig.limb * 1.12, Math.sin(phase + Math.PI) * stride, knee(phase + Math.PI), colors, rig, lw, outline);

  // ---- buste (penché vers l'avant quand il marche ou gestualise)
  ctx.save();
  ctx.translate(shift * 0.5, hipY + breathe);
  ctx.rotate(lean);

  // torse
  const tg = ctx.createLinearGradient(-torsoW / 2, 0, torsoW / 2, -torsoH);
  tg.addColorStop(0, shade(p.shirt, 0.12));
  tg.addColorStop(1, shade(p.shirt, -0.2));
  rr(ctx, -torsoW / 2, -torsoH, torsoW, torsoH + h * 0.02, look === "block" ? h * 0.02 : h * 0.06);
  ctx.fillStyle = look === "block" ? p.shirt : tg;
  ctx.fill();
  if (lw > 0) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  // écharpe / bande d'accent (le détail qui donne du caractère)
  ctx.save();
  ctx.beginPath();
  rr(ctx, -torsoW / 2, -torsoH, torsoW, torsoH + h * 0.02, h * 0.03);
  ctx.clip();
  ctx.fillStyle = hexA(p.accent2, 0.9);
  ctx.beginPath();
  ctx.moveTo(-torsoW * 0.55, -torsoH * 0.78);
  ctx.lineTo(torsoW * 0.6, -torsoH * 0.28);
  ctx.lineTo(torsoW * 0.6, -torsoH * 0.02);
  ctx.lineTo(-torsoW * 0.55, -torsoH * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // ---- bras arrière (derrière le corps)
  const armLen = h * rig.arm;
  const shoulderY = -torsoH + h * 0.035;
  const idleSwing = Math.sin(t * 1.7 + seed) * 0.06;
  const backSwing = 0.16 + idleSwing + Math.sin(phase + Math.PI) * 0.5 * walk;
  armLimb(ctx, -torsoW * 0.52, shoulderY, armLen, h * rig.limb, backSwing, 0.14, colors, rig, lw, outline);

  // cou (le buste est déjà translaté : on travaille en coordonnées locales)
  ctx.fillStyle = p.skin;
  rr(ctx, -h * 0.028, -torsoH - h * 0.03, h * 0.056, h * 0.055, h * 0.014);
  ctx.fill();
  if (lw > 0) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  // ---- tête
  const headX = shift * 0.3;
  const headLocalY = look === "block" ? -torsoH - headH * 0.52 : -torsoH - headR * 0.84;
  const headBob = Math.sin(t * 2.6 + seed) * (talk > 0.1 ? h * 0.004 : h * 0.0015);
  ctx.save();
  ctx.translate(headX, headLocalY + headBob);
  ctx.rotate(headTurn * 0.12 + Math.sin(t * 0.8 + seed) * 0.02);
  ctx.translate(-headX, 0);

  if (look === "block") {
    const hx = -headW / 2;
    const hy = -headH / 2;
    rr(ctx, hx, hy, headW, headH, headW * 0.1);
    ctx.fillStyle = p.skin;
    ctx.fill();
    // faces ombrées : effet volume du bloc
    ctx.fillStyle = "rgba(0,0,0,0.07)";
    rr(ctx, hx + headW * 0.62, hy, headW * 0.38, headH, headW * 0.08);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    rr(ctx, hx, hy, headW * 0.22, headH, headW * 0.08);
    ctx.fill();
    // cheveux : calotte + pattes
    ctx.fillStyle = p.hair;
    rr(ctx, hx - headW * 0.02, hy - headH * 0.05, headW * 1.04, headH * 0.3, headW * 0.06);
    ctx.fill();
    for (const side of [-1, 1]) {
      rr(ctx, side * headW * 0.5 - headW * 0.04, hy + headH * 0.16, headW * 0.08, headH * 0.24, headW * 0.03);
      ctx.fill();
    }
    ctx.fillStyle = p.hair;
    rr(ctx, -headW * 0.5, hy - headH * 0.06, headW, headH * 0.2, headW * 0.05);
    ctx.fill();
  } else {
    const g = ctx.createRadialGradient(-headR * 0.35, -headR * 0.45, headR * 0.15, 0, 0, headR * 1.15);
    g.addColorStop(0, shade(p.skin, 0.14));
    g.addColorStop(1, p.skin);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, headR, headR * 1.02, 0, 0, Math.PI * 2);
    ctx.fill();
    if (lw > 0) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    // oreilles
    ctx.fillStyle = p.skin;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * headR * 0.96, headR * 0.06, headR * 0.15, 0, Math.PI * 2);
      ctx.fill();
      if (lw > 0) ctx.stroke();
    }
    // cheveux
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.ellipse(0, -headR * 0.4, headR * 1.02, headR * 0.66, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    if (lw > 0) ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(headR * 0.44, -headR * 0.46, headR * 0.38, headR * 0.24, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  const blinkPhase = (t * 0.85 + seed * 0.37) % 3.7;
  const blink = blinkPhase > 3.5 ? 1 - Math.abs(0.1 - (blinkPhase - 3.5)) * 10 : 0;
  drawFace(
    ctx,
    0,
    0,
    look === "block" ? headW : headR * 2,
    look === "block" ? headH : headR * 2,
    p,
    look,
    mood,
    talk,
    clamp(blink),
    seed,
    t,
    gaze
  );
  // joues roses : le détail qui donne l'air d'un dessin animé et pas d'un bonhomme
  if (look === "toon") {
    ctx.fillStyle = "rgba(238,120,132,0.32)";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * headR * 0.56, headR * 0.34, headR * 0.21, headR * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // ---- bras avant (gestualise avec la voix)
  const gesture = gest * (0.75 + 0.25 * Math.sin(t * 9.3));
  const frontSwing = -0.1 - gesture * 1.6 + Math.sin(phase + Math.PI) * 0.55 * walk + idleSwing * 0.5;
  const frontBend = -0.1 - gesture * 1.1 + Math.max(0, Math.sin(t * 3.1 + seed)) * gesture * 0.25;
  armLimb(ctx, torsoW * 0.5, shoulderY, armLen, h * rig.limb, frontSwing, frontBend, colors, rig, lw, outline);

  ctx.restore(); // buste
  ctx.restore();
}

/* ======================================================================
   Décors (mis en cache, dessinés plus grands que le cadre pour que la
   caméra puisse se déplacer sans voir de bord)
   ====================================================================== */

const layerCache = new Map();
const blobCache = new Map();
const BG_SCALE = 1.34;

function canvasOf(W, H) {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(W));
  c.height = Math.max(2, Math.round(H));
  return c;
}

/** Éléments du décor 2D selon le lieu de la scène (au-dessus du fond de base). */
function paintSet2D(g, W, H, p, setId, horizon, seed) {
  g.save();
  if (setId === "street" || setId === "shopfront") {
    g.fillStyle = "rgba(16,18,24,0.6)";
    g.fillRect(0, horizon, W, H - horizon);
    g.fillStyle = "rgba(255,255,255,0.45)";
    for (let i = 0; i < 4; i++) g.fillRect(W * (0.18 + i * 0.17), H * 0.82, W * 0.09, H * 0.012);
    g.fillStyle = "#14151a";
    g.fillRect(W * 0.82, H * 0.2, W * 0.012, H * 0.46);
    const glow = g.createRadialGradient(W * 0.826, H * 0.19, 0, W * 0.826, H * 0.19, W * 0.16);
    glow.addColorStop(0, "rgba(255,225,150,0.5)");
    glow.addColorStop(1, "rgba(255,225,150,0)");
    g.fillStyle = glow;
    g.fillRect(W * 0.66, H * 0.02, W * 0.33, H * 0.36);
  } else if (setId === "kitchen") {
    g.fillStyle = "rgba(232,226,210,0.08)";
    for (let x = 0; x < W; x += W * 0.075)
      for (let y = 0; y < horizon; y += W * 0.075) g.strokeRect(x, y, W * 0.075, W * 0.075);
    g.fillStyle = "#d8d2c2";
    g.fillRect(0, horizon - H * 0.19, W, H * 0.05);
    g.fillStyle = "#b9b2a2";
    g.fillRect(0, horizon - H * 0.145, W, H * 0.012);
    g.fillStyle = "#e7e3d8";
    g.fillRect(W * 0.03, horizon - H * 0.5, W * 0.17, H * 0.31);
    g.fillStyle = "#c9c3b3";
    g.fillRect(W * 0.03, horizon - H * 0.34, W * 0.17, H * 0.012);
    g.fillStyle = "#7d532e";
    g.fillRect(W * 0.12, H * 0.78, W * 0.5, H * 0.035);
  } else if (setId === "hallway") {
    g.fillStyle = "rgba(90,42,52,0.55)";
    g.fillRect(W * 0.28, horizon, W * 0.44, H - horizon);
    for (const [x, w] of [[0.05, 0.16], [0.72, 0.2]]) {
      g.fillStyle = "#33241d";
      g.fillRect(W * x, horizon - H * 0.36, W * w, H * 0.36);
      g.fillStyle = "#d9c07a";
      g.beginPath();
      g.arc(W * (x + w - 0.03), horizon - H * 0.17, W * 0.008, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 3; i++) {
      const lx = W * (0.34 + i * 0.16);
      const lg = g.createRadialGradient(lx, H * 0.14, 0, lx, H * 0.14, W * 0.075);
      lg.addColorStop(0, "rgba(255,226,170,0.42)");
      lg.addColorStop(1, "rgba(255,226,170,0)");
      g.fillStyle = lg;
      g.fillRect(lx - W * 0.075, 0, W * 0.15, H * 0.26);
    }
  } else if (setId === "classroom") {
    g.fillStyle = "#2f4a38";
    g.fillRect(W * 0.22, horizon - H * 0.42, W * 0.56, H * 0.24);
    g.strokeStyle = "#8a5a34";
    g.lineWidth = W * 0.012;
    g.strokeRect(W * 0.22, horizon - H * 0.42, W * 0.56, H * 0.24);
    g.fillStyle = "rgba(255,255,255,0.5)";
    for (let i = 0; i < 3; i++) g.fillRect(W * (0.28 + i * 0.14), horizon - H * 0.34, W * (0.06 + (i % 2) * 0.04), H * 0.008);
    for (const x of [0.16, 0.5, 0.84]) {
      g.fillStyle = "#7d532e";
      g.fillRect(W * (x - 0.09), H * 0.82, W * 0.18, H * 0.02);
      g.fillStyle = "#4a2c1a";
      g.fillRect(W * (x - 0.07), H * 0.84, W * 0.02, H * 0.1);
      g.fillRect(W * (x + 0.05), H * 0.84, W * 0.02, H * 0.1);
    }
  } else if (setId === "bathroom") {
    g.fillStyle = "rgba(220,232,236,0.1)";
    for (let x = 0; x < W; x += W * 0.08)
      for (let y = 0; y < horizon; y += W * 0.08) g.strokeRect(x, y, W * 0.08, W * 0.08);
    g.fillStyle = "#8fa4b4";
    g.fillRect(W * 0.3, horizon - H * 0.34, W * 0.4, H * 0.18);
    g.fillStyle = "rgba(200,230,255,0.28)";
    g.fillRect(W * 0.31, horizon - H * 0.33, W * 0.38, H * 0.16);
    g.fillStyle = "#e9eef2";
    g.fillRect(W * 0.4, horizon - H * 0.1, W * 0.2, H * 0.05);
  } else if (setId === "forest") {
    for (let i = 0; i < 5; i++) {
      const x = W * (0.06 + i * 0.22 + rnd(seed + i) * 0.04);
      g.fillStyle = "rgba(30,22,16,0.85)";
      g.fillRect(x, horizon - H * 0.5, W * 0.035, H * 0.5);
      g.fillStyle = "rgba(18,40,28,0.7)";
      g.beginPath();
      g.ellipse(x + W * 0.017, horizon - H * 0.52, W * 0.11, H * 0.09, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(24,34,22,0.55)";
    g.fillRect(0, horizon, W, H - horizon);
  } else if (setId === "elevator") {
    g.fillStyle = "rgba(150,160,175,0.35)";
    g.fillRect(0, 0, W, horizon);
    g.fillStyle = "#8d97a6";
    g.fillRect(W * 0.33, 0, W * 0.34, horizon);
    g.fillStyle = "#5a6270";
    g.fillRect(W * 0.495, 0, W * 0.01, horizon);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(W * 0.05, horizon * 0.3, W * 0.22, horizon * 0.44);
    g.fillStyle = "#33383f";
    g.fillRect(W * 0.84, horizon * 0.32, W * 0.09, H * 0.2);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i === 1 ? "#ffd23f" : "#d8dde8";
      g.beginPath();
      g.arc(W * 0.885, horizon * 0.4 + i * H * 0.032, W * 0.012, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#2b2f38";
    g.fillRect(0, horizon, W, H - horizon);
  } else if (setId === "bakery") {
    g.fillStyle = "#f3e6cf";
    g.fillRect(0, horizon - H * 0.3, W, H * 0.3);
    g.fillStyle = "#8a5a2e";
    g.fillRect(0, horizon - H * 0.06, W, H * 0.06);
    g.fillStyle = "#cfe7f2";
    g.fillRect(W * 0.16, horizon - H * 0.2, W * 0.68, H * 0.1);
    g.fillStyle = "#c98a3c";
    for (let i = 0; i < 6; i++) g.fillRect(W * (0.2 + i * 0.1), horizon - H * 0.17, W * 0.06, H * 0.04);
    g.fillStyle = "#8a5a2e";
    g.fillRect(W * 0.06, horizon - H * 0.42, W * 0.16, H * 0.36);
    g.fillStyle = "#c98a3c";
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) g.fillRect(W * (0.075 + i * 0.045), horizon - H * (0.38 - r * 0.1), W * 0.012, H * 0.06);
    g.fillStyle = "#22303a";
    g.fillRect(W * 0.76, horizon - H * 0.4, W * 0.16, H * 0.14);
  } else if (setId === "shop") {
    g.fillStyle = "#dfe3e8";
    g.fillRect(0, 0, W, horizon);
    for (let s = 0; s < 3; s++) {
      const x = W * (0.04 + s * 0.32);
      g.fillStyle = "#c9ced6";
      g.fillRect(x, horizon - H * 0.42, W * 0.24, H * 0.42);
      for (let r = 0; r < 4; r++) {
        g.fillStyle = "#9aa0a8";
        g.fillRect(x, horizon - H * (0.36 - r * 0.1), W * 0.24, H * 0.012);
        for (let i = 0; i < 6; i++) {
          g.fillStyle = ["#e04a3a", "#3f8fd6", "#f0b429", "#3fb06a", "#8a5bd6", "#e85a9a"][(i + r + s) % 6];
          g.fillRect(x + W * (0.012 + i * 0.037), horizon - H * (0.34 - r * 0.1), W * 0.024, H * 0.035);
        }
      }
    }
    g.fillStyle = "#d94a3a";
    g.fillRect(W * 0.74, horizon - H * 0.12, W * 0.22, H * 0.12);
    g.fillStyle = "#2b2f38";
    g.fillRect(W * 0.78, horizon - H * 0.2, W * 0.12, H * 0.08);
  } else if (setId === "restaurant") {
    g.fillStyle = "#f0e2cc";
    g.fillRect(0, horizon - H * 0.3, W, H * 0.3);
    for (const [x, y] of [[0.16, 0.16], [0.84, 0.2]]) {
      g.fillStyle = "#7d4a28";
      g.fillRect(W * (x - 0.11), horizon - H * (0.14 + y * 0.05), W * 0.22, H * 0.02);
      g.fillStyle = "#2b2f38";
      g.fillRect(W * (x - 0.008), horizon - H * 0.12, W * 0.016, H * 0.12);
      g.fillStyle = "#c9a44a";
      g.fillRect(W * (x - 0.12), horizon - H * (0.12 + y * 0.05), W * 0.24, H * 0.008);
    }
    g.fillStyle = "#8a2f38";
    g.fillRect(W * 0.28, horizon - H * 0.34, W * 0.44, H * 0.34);
    g.fillStyle = "#7d4a28";
    g.fillRect(W * 0.26, horizon - H * 0.05, W * 0.48, H * 0.05);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = "rgba(255,220,160,0.75)";
      g.beginPath();
      g.arc(W * (0.36 + i * 0.14), H * 0.14, W * 0.035, 0, Math.PI * 2);
      g.fill();
    }
  } else if (setId === "hospital") {
    g.fillStyle = "#eef4f8";
    g.fillRect(0, 0, W, horizon);
    g.fillStyle = "#9fc7d6";
    g.fillRect(W * 0.06, horizon - H * 0.4, W * 0.16, H * 0.12);
    g.fillStyle = "#ffffff";
    g.fillRect(W * 0.11, horizon - H * 0.38, W * 0.025, H * 0.08);
    g.fillRect(W * 0.09, horizon - H * 0.355, W * 0.065, H * 0.025);
    g.fillStyle = "#aeb6c0";
    g.fillRect(W * 0.62, horizon - H * 0.16, W * 0.34, H * 0.03);
    g.fillStyle = "#f4f7fa";
    g.fillRect(W * 0.62, horizon - H * 0.2, W * 0.34, H * 0.06);
    g.fillStyle = "#bfe3f2";
    g.fillRect(W * 0.64, horizon - H * 0.24, W * 0.3, H * 0.04);
    g.fillStyle = "#aeb6c0";
    g.fillRect(W * 0.63, horizon - H * 0.14, W * 0.01, H * 0.14);
    g.fillRect(W * 0.95, horizon - H * 0.14, W * 0.01, H * 0.14);
  } else if (setId === "office") {
    g.fillStyle = "#e8eef2";
    g.fillRect(0, 0, W, horizon);
    g.fillStyle = "#f4f7fa";
    g.fillRect(W * 0.2, horizon - H * 0.44, W * 0.55, H * 0.24);
    g.strokeStyle = "#8a929c";
    g.lineWidth = W * 0.006;
    g.strokeRect(W * 0.2, horizon - H * 0.44, W * 0.55, H * 0.24);
    g.fillStyle = "#3f8fd6";
    for (let i = 0; i < 3; i++) g.fillRect(W * (0.24 + i * 0.16), horizon - H * (0.36 - i * 0.05), W * 0.12, H * 0.008);
    for (const x of [0.25, 0.7]) {
      g.fillStyle = "#9a7a56";
      g.fillRect(W * x, horizon - H * 0.06, W * 0.2, H * 0.02);
      g.fillStyle = "#2a2e36";
      g.fillRect(W * x, horizon - H * 0.14, W * 0.01, H * 0.08);
      g.fillRect(W * (x + 0.19), horizon - H * 0.14, W * 0.01, H * 0.08);
      g.fillStyle = "#2a2e36";
      g.fillRect(W * (x + 0.06), horizon - H * 0.22, W * 0.08, H * 0.06);
      g.fillStyle = "#5aa9e6";
      g.fillRect(W * (x + 0.065), horizon - H * 0.215, W * 0.07, H * 0.05);
    }
  } else if (setId === "park") {
    g.fillStyle = "#bfe4f7";
    g.fillRect(0, 0, W, horizon);
    g.fillStyle = "#5fb84a";
    g.fillRect(0, horizon, W, H - horizon);
    g.fillStyle = "#c9b78a";
    g.beginPath();
    g.moveTo(W * 0.3, horizon);
    g.lineTo(W * 0.7, horizon);
    g.lineTo(W * 0.86, H);
    g.lineTo(W * 0.14, H);
    g.closePath();
    g.fill();
    for (let i = 0; i < 5; i++) {
      const x = W * (0.04 + i * 0.23);
      g.fillStyle = "#6b4423";
      g.fillRect(x, horizon - H * 0.3, W * 0.025, H * 0.3);
      g.fillStyle = "#2f8f34";
      g.beginPath();
      g.arc(x + W * 0.012, horizon - H * 0.33, W * 0.085, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#8a5a2e";
    g.fillRect(W * 0.68, H * 0.8, W * 0.22, H * 0.02);
    g.fillRect(W * 0.68, H * 0.74, W * 0.22, H * 0.015);
    g.fillStyle = "#4a4f5a";
    g.fillRect(W * 0.69, H * 0.82, W * 0.01, H * 0.06);
    g.fillRect(W * 0.88, H * 0.82, W * 0.01, H * 0.06);
  } else if (setId === "bus") {
    g.fillStyle = "#a9b3bd";
    g.fillRect(0, 0, W, horizon);
    g.fillStyle = "#9fd6ef";
    for (let i = 0; i < 4; i++) {
      g.fillRect(W * (0.03 + i * 0.25), horizon - H * 0.44, W * 0.2, H * 0.24);
      g.strokeStyle = "#5a6270";
      g.lineWidth = W * 0.006;
      g.strokeRect(W * (0.03 + i * 0.25), horizon - H * 0.44, W * 0.2, H * 0.24);
    }
    g.fillStyle = "#2f4f8f";
    for (let i = 0; i < 3; i++) {
      g.fillRect(W * (0.02 + i * 0.34), horizon - H * 0.14, W * 0.28, H * 0.14);
      g.fillRect(W * (0.02 + i * 0.34), horizon - H * 0.26, W * 0.28, H * 0.04);
    }
    g.fillStyle = "#d8dde8";
    for (let i = 0; i < 3; i++) g.fillRect(W * (0.3 + i * 0.2), H * 0.16, W * 0.012, H * 0.46);
    g.fillStyle = "#3a3f48";
    g.fillRect(0, horizon, W, H - horizon);
  } else if (setId === "library") {
    g.fillStyle = "#e8dcc6";
    g.fillRect(0, 0, W, horizon);
    for (let s = 0; s < 3; s++) {
      const x = W * (0.03 + s * 0.32);
      g.fillStyle = "#6b4526";
      g.fillRect(x, horizon - H * 0.5, W * 0.28, H * 0.5);
      for (let r = 0; r < 4; r++) {
        g.fillStyle = "#4a2c1a";
        g.fillRect(x, horizon - H * (0.44 - r * 0.11), W * 0.28, H * 0.012);
        for (let i = 0; i < 8; i++) {
          g.fillStyle = ["#b8564a", "#4a7ab8", "#c9a44a", "#6aa88a", "#8a5bd6", "#e07a3a"][(i + r + s) % 6];
          g.fillRect(x + W * (0.012 + i * 0.033), horizon - H * (0.42 - r * 0.11), W * 0.022, H * 0.07);
        }
      }
    }
    g.fillStyle = "#6b4526";
    g.fillRect(W * 0.28, H * 0.82, W * 0.44, H * 0.02);
    g.fillStyle = "#4a2c1a";
    g.fillRect(W * 0.3, H * 0.84, W * 0.02, H * 0.1);
    g.fillRect(W * 0.68, H * 0.84, W * 0.02, H * 0.1);
  } else if (setId === "gym") {
    g.fillStyle = "#3a3f48";
    g.fillRect(0, 0, W, horizon);
    g.fillStyle = "#bcd8e4";
    g.fillRect(W * 0.12, horizon - H * 0.44, W * 0.76, H * 0.3);
    g.fillStyle = "#5a6270";
    for (let i = 0; i < 4; i++) g.fillRect(W * (0.12 + i * 0.19), horizon - H * 0.44, W * 0.006, H * 0.3);
    g.fillStyle = "#2b2f38";
    g.fillRect(W * 0.04, H * 0.78, W * 0.3, H * 0.03);
    g.fillRect(W * 0.04, H * 0.68, W * 0.3, H * 0.03);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = "#cfd6df";
      g.fillRect(W * (0.06 + i * 0.07), H * 0.7, W * 0.04, H * 0.035);
      g.fillRect(W * (0.06 + i * 0.07), H * 0.8, W * 0.04, H * 0.035);
    }
    g.fillStyle = "#2b2f38";
    g.fillRect(W * 0.62, H * 0.78, W * 0.3, H * 0.08);
    g.fillStyle = "#555b66";
    g.fillRect(W * 0.64, H * 0.79, W * 0.26, H * 0.04);
    g.fillStyle = "#2f8f6a";
    g.fillRect(W * 0.34, H * 0.92, W * 0.34, H * 0.03);
  } else {
    // chambre : fenêtre et bord de lit
    g.fillStyle = "rgba(10,18,48,0.55)";
    g.fillRect(W * 0.08, horizon - H * 0.4, W * 0.22, H * 0.2);
    g.strokeStyle = "rgba(200,210,240,0.5)";
    g.lineWidth = W * 0.006;
    g.strokeRect(W * 0.08, horizon - H * 0.4, W * 0.22, H * 0.2);
    g.beginPath();
    g.moveTo(W * 0.19, horizon - H * 0.4);
    g.lineTo(W * 0.19, horizon - H * 0.2);
    g.stroke();
    g.fillStyle = "rgba(60,72,110,0.6)";
    g.fillRect(W * 0.58, H * 0.8, W * 0.42, H * 0.2);
    g.fillStyle = "rgba(220,225,240,0.35)";
    g.fillRect(W * 0.6, H * 0.79, W * 0.16, H * 0.05);
  }
  g.restore();
}

function backgroundLayer(W, H, p, look, seed, setId = "bedroom") {
  const key = `${W}x${H}|${look}|${p.bg1}|${p.bg2}|${p.accent}|${seed}|${setId}`;
  const hit = layerCache.get(key);
  if (hit) return hit;

  const c = canvasOf(W, H);
  const g = c.getContext("2d");
  const horizon = H * 0.62;

  if (look === "roblox") {
    // pièce 3D : mur, porte, fenêtre, plancher en perspective
    const grad = g.createLinearGradient(0, 0, 0, horizon);
    grad.addColorStop(0, p.bg1);
    grad.addColorStop(1, shade(p.bg2, -0.1));
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // plinthes + lambris
    g.fillStyle = "rgba(255,255,255,0.035)";
    for (let i = 0; i < 9; i++) g.fillRect(W * (0.04 + i * 0.11), H * 0.16, W * 0.045, horizon - H * 0.17);
    g.fillStyle = shade(p.bg2, -0.22);
    g.fillRect(0, horizon - H * 0.02, W, H * 0.02);

    // porte entrouverte : ouverture sombre + filet de lumière
    const dx = W * 0.63;
    const dw = W * 0.24;
    const dh = H * 0.36;
    const dy = horizon - dh;
    g.fillStyle = "#241d2c";
    g.fillRect(dx - W * 0.012, dy - H * 0.018, dw + W * 0.024, dh + H * 0.018);
    g.fillStyle = "#080a12";
    g.fillRect(dx, dy, dw, dh);
    g.fillStyle = "#3a2b23";
    g.beginPath();
    g.moveTo(dx + dw * 0.6, dy);
    g.lineTo(dx + dw, dy);
    g.lineTo(dx + dw, dy + dh);
    g.lineTo(dx + dw * 0.56, dy + dh);
    g.closePath();
    g.fill();
    const seam = g.createLinearGradient(dx + dw * 0.5, dy, dx + dw * 0.76, dy);
    seam.addColorStop(0, "rgba(255,206,130,0)");
    seam.addColorStop(0.5, "rgba(255,206,130,0.7)");
    seam.addColorStop(1, "rgba(255,206,130,0)");
    g.fillStyle = seam;
    g.fillRect(dx + dw * 0.5, dy, dw * 0.26, dh);
    g.fillStyle = "#d9c07a";
    g.beginPath();
    g.arc(dx + dw * 0.74, dy + dh * 0.55, W * 0.011, 0, Math.PI * 2);
    g.fill();

    // cadre au mur
    const fx = W * 0.3;
    const fy = H * 0.22;
    g.fillStyle = "#1b1622";
    g.fillRect(fx - W * 0.008, fy - W * 0.008, W * 0.15, W * 0.18);
    g.fillStyle = "#2c3a52";
    g.fillRect(fx, fy, W * 0.134, W * 0.164);
    g.fillStyle = "#8fa6c4";
    g.beginPath();
    g.moveTo(fx, fy + W * 0.164);
    g.lineTo(fx + W * 0.05, fy + W * 0.06);
    g.lineTo(fx + W * 0.09, fy + W * 0.12);
    g.lineTo(fx + W * 0.134, fy + W * 0.07);
    g.lineTo(fx + W * 0.134, fy + W * 0.164);
    g.closePath();
    g.fill();

    // fenêtre + lune
    const wx = W * 0.1;
    const wy = H * 0.2;
    const ww = W * 0.2;
    const wh = H * 0.16;
    g.fillStyle = "#0a1230";
    g.fillRect(wx, wy, ww, wh);
    g.fillStyle = "rgba(255,246,214,0.9)";
    g.beginPath();
    g.arc(wx + ww * 0.66, wy + wh * 0.34, W * 0.022, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#2a2432";
    g.strokeRect(wx, wy, ww, wh);
    g.beginPath();
    g.moveTo(wx + ww / 2, wy);
    g.lineTo(wx + ww / 2, wy + wh);
    g.moveTo(wx, wy + wh / 2);
    g.lineTo(wx + ww, wy + wh / 2);
    g.stroke();

    // plancher bois
    const wood = g.createLinearGradient(0, horizon - H * 0.03, 0, H);
    wood.addColorStop(0, "#4a2c1c");
    wood.addColorStop(1, "#241209");
    g.fillStyle = wood;
    g.fillRect(0, horizon - H * 0.02, W, H);
    g.strokeStyle = "rgba(0,0,0,0.28)";
    g.lineWidth = Math.max(1, W * 0.002);
    for (let i = 0; i < 14; i++) {
      const y = horizon + H * 0.02 + Math.pow(i / 14, 1.7) * H * 0.5;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }

    // tapis
    g.save();
    g.beginPath();
    g.ellipse(W * 0.47, H * 0.87, W * 0.42, H * 0.09, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "rgba(24,32,58,0.85)";
    g.fillRect(0, H * 0.72, W, H * 0.3);
    g.strokeStyle = "rgba(190,160,110,0.35)";
    g.lineWidth = Math.max(2, W * 0.006);
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.ellipse(W * 0.47, H * 0.87, W * 0.42 * (i / 4), H * 0.09 * (i / 4), 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();

    // lampe suspendue
    const lx = W * 0.44;
    const ly = H * 0.16;
    g.strokeStyle = "#1a1620";
    g.lineWidth = Math.max(1.5, W * 0.004);
    g.beginPath();
    g.moveTo(lx, 0);
    g.lineTo(lx, ly);
    g.stroke();
    const lglow = g.createRadialGradient(lx, ly + H * 0.02, 0, lx, ly + H * 0.02, W * 0.3);
    lglow.addColorStop(0, "rgba(255,220,150,0.34)");
    lglow.addColorStop(1, "rgba(255,220,150,0)");
    g.fillStyle = lglow;
    g.fillRect(lx - W * 0.3, ly - H * 0.02, W * 0.6, H * 0.34);
    g.fillStyle = "#241d2a";
    g.beginPath();
    g.moveTo(lx - W * 0.055, ly + H * 0.03);
    g.lineTo(lx + W * 0.055, ly + H * 0.03);
    g.lineTo(lx + W * 0.028, ly);
    g.lineTo(lx - W * 0.028, ly);
    g.closePath();
    g.fill();
    g.fillStyle = "#ffe6b0";
    g.beginPath();
    g.ellipse(lx, ly + H * 0.031, W * 0.048, H * 0.008, 0, 0, Math.PI * 2);
    g.fill();

    // faisceau de la porte sur le sol
    const beam = g.createLinearGradient(dx, dy, dx - W * 0.2, H);
    beam.addColorStop(0, "rgba(150,190,255,0.28)");
    beam.addColorStop(1, "rgba(150,190,255,0)");
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(dx, dy + dh);
    g.lineTo(dx + dw * 0.5, dy + dh);
    g.lineTo(dx + dw * 1.4, H);
    g.lineTo(dx - W * 0.05, H);
    g.closePath();
    g.fill();
  } else if (look === "toon") {
    const grad = g.createLinearGradient(0, 0, 0, horizon);
    grad.addColorStop(0, p.bg1);
    grad.addColorStop(1, p.bg2);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // ciel de jour à la dessin animé : soleil et gros nuages blancs
    const sunX = W * 0.78, sunY = H * 0.13;
    const halo = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, W * 0.2);
    halo.addColorStop(0, "rgba(255,240,170,0.85)");
    halo.addColorStop(1, "rgba(255,240,170,0)");
    g.fillStyle = halo;
    g.fillRect(sunX - W * 0.2, sunY - W * 0.2, W * 0.4, W * 0.4);
    g.fillStyle = "#fff4b8";
    g.beginPath();
    g.arc(sunX, sunY, W * 0.062, 0, Math.PI * 2);
    g.fill();

    const cloud = (cx, cy, s) => {
      g.fillStyle = "rgba(255,255,255,0.96)";
      g.beginPath();
      g.arc(cx, cy, 0.05 * W * s, 0, Math.PI * 2);
      g.arc(cx + 0.065 * W * s, cy + 0.012 * W * s, 0.038 * W * s, 0, Math.PI * 2);
      g.arc(cx - 0.065 * W * s, cy + 0.014 * W * s, 0.036 * W * s, 0, Math.PI * 2);
      g.arc(cx + 0.018 * W * s, cy - 0.032 * W * s, 0.036 * W * s, 0, Math.PI * 2);
      g.fill();
    };
    cloud(W * 0.2, H * 0.11, 1);
    cloud(W * 0.58, H * 0.2, 0.78);
    cloud(W * 0.92, H * 0.08, 0.6);

    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 3; i++) {
        const bw = W * (0.17 + rnd(seed + i) * 0.09);
        const bh = H * (0.22 + rnd(seed + i * 3) * 0.26);
        const bx = side < 0 ? i * W * 0.03 : W - bw - i * W * 0.03;
        const by = horizon - bh;
        // immeubles colorés avec contour noir, comme la référence
        g.fillStyle = ["#f08a3c", "#f2c14e", "#5aa9e6", "#e8737b", "#7bc47f", "#b28dff"][(i + seed) % 6];
        g.fillRect(bx, by, bw, bh);
        g.strokeStyle = "#1b1a1e";
        g.lineWidth = Math.max(2, W * 0.005);
        g.strokeRect(bx, by, bw, bh);
        g.fillStyle = "rgba(214,240,255,0.95)";
        for (let w = 0; w < 4; w++)
          for (let v = 0; v < 5; v++)
            if (rnd(seed + i * 9 + w * 5 + v) > 0.62)
              g.fillRect(bx + bw * (0.14 + v * 0.16), by + bh * (0.1 + w * 0.17), bw * 0.08, bh * 0.09);
      }
    }

    g.beginPath();
    g.moveTo(W * 0.5, H * 0.3);
    g.lineTo(-W * 0.35, H);
    g.lineTo(W * 1.35, H);
    g.closePath();
    g.fillStyle = "#9aa3ad";
    g.fill();

    g.fillStyle = "#c9d2d9";
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, H * 0.72);
    g.lineTo(W * 0.32, H * 0.32);
    g.lineTo(W * 0.36, H * 0.34);
    g.lineTo(W * 0.06, H);
    g.closePath();
    g.fill();
    g.fillStyle = "#c9d2d9";
    g.beginPath();
    g.moveTo(W, H);
    g.lineTo(W, H * 0.72);
    g.lineTo(W * 0.68, H * 0.32);
    g.lineTo(W * 0.64, H * 0.34);
    g.lineTo(W * 0.94, H);
    g.closePath();
    g.fill();

    g.fillStyle = "#ffffff";
    for (let i = 0; i < 9; i++) {
      const t0 = i / 9;
      const y = H * 0.34 + t0 * t0 * H * 0.66;
      const w = W * (0.006 + t0 * 0.03);
      g.fillRect(W * 0.5 - w / 2, y, w, H * (0.008 + t0 * 0.035));
    }

    const lx = W * 0.86;
    const glow = g.createRadialGradient(lx, H * 0.34, 0, lx, H * 0.34, W * 0.3);
    glow.addColorStop(0, "rgba(255,215,120,0.34)");
    glow.addColorStop(1, "rgba(255,215,120,0)");
    g.fillStyle = glow;
    g.fillRect(lx - W * 0.3, H * 0.02, W * 0.6, H * 0.62);
    g.fillStyle = "#3b4048";
    g.fillRect(lx - W * 0.005, H * 0.3, W * 0.01, H * 0.44);
    g.fillStyle = "rgba(255,226,150,0.9)";
    g.beginPath();
    g.arc(lx, H * 0.29, W * 0.02, 0, Math.PI * 2);
    g.fill();

    // en intérieur, on remplace la ville par un mur clair et un sol de pièce
    if (setId !== "street" && setId !== "city" && setId !== "shopfront") {
      g.fillStyle = "#f3ead9";
      g.fillRect(0, 0, W, horizon);
      g.fillStyle = "#dccfb8";
      g.fillRect(0, horizon - H * 0.025, W, H * 0.025);
      g.fillStyle = "#cfc0a6";
      g.fillRect(0, horizon, W, H - horizon);
      g.strokeStyle = "rgba(0,0,0,0.07)";
      g.lineWidth = Math.max(1, W * 0.002);
      for (let i = 0; i <= 6; i++) {
        g.beginPath();
        g.moveTo(W * (i / 6), horizon);
        g.lineTo(W * (i / 6 - 0.14), H);
        g.stroke();
      }
    }
  } else {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, p.bg1);
    grad.addColorStop(0.6, p.bg2);
    grad.addColorStop(1, "#0a1022");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    const mx = W * 0.78;
    const my = H * 0.12;
    const mg = g.createRadialGradient(mx, my, W * 0.02, mx, my, W * 0.2);
    mg.addColorStop(0, "rgba(255,248,220,0.5)");
    mg.addColorStop(1, "rgba(255,248,220,0)");
    g.fillStyle = mg;
    g.beginPath();
    g.arc(mx, my, W * 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff8dc";
    g.beginPath();
    g.arc(mx, my, W * 0.055, 0, Math.PI * 2);
    g.fill();

    for (let i = 0; i < 34; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + rnd(seed + i) * 0.5})`;
      g.beginPath();
      g.arc(rnd(seed + i * 2) * W, rnd(seed + i * 5) * H * 0.45, W * 0.003, 0, Math.PI * 2);
      g.fill();
    }

    const plans = [
      { y: H * 0.34, color: "#15203c", scale: 1.25, lit: 0.55 },
      { y: H * 0.46, color: "#1d2c4f", scale: 1.0, lit: 0.7 },
      { y: H * 0.58, color: "#26375f", scale: 0.85, lit: 0.85 },
    ];
    plans.forEach((plan, li) => {
      let x = -W * 0.05;
      let i = 0;
      while (x < W) {
        const bw = W * (0.14 + rnd(seed + li * 7 + i) * 0.12) * plan.scale;
        const bh = H * (0.16 + rnd(seed + li * 11 + i) * 0.16) * plan.scale;
        g.fillStyle = plan.color;
        g.fillRect(x, plan.y - bh, bw, bh + H);
        g.fillStyle = "rgba(255,214,120,0.75)";
        for (let row = 0; row < 4; row++)
          for (let col = 0; col < 3; col++)
            if (rnd(seed + li * 21 + i * 7 + row * 3 + col) > plan.lit)
              g.fillRect(x + bw * (0.14 + col * 0.24), plan.y - bh + bh * (0.12 + row * 0.2), bw * 0.1, bh * 0.1);
        x += bw + W * 0.008;
        i++;
      }
    });

    g.fillStyle = "#0a1020";
    g.fillRect(0, H * 0.72, W, H * 0.28);
    g.fillStyle = "rgba(255,255,255,0.045)";
    g.fillRect(0, H * 0.72, W, H * 0.004);
  }

  // éléments propres au lieu de la scène
  if (look !== "roblox") paintSet2D(g, W, H, p, setId, horizon, seed);

  const vg = g.createRadialGradient(W / 2, H * 0.5, W * 0.34, W / 2, H * 0.55, H * 0.86);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  // un dessin animé reste lumineux : vignette beaucoup plus douce que les autres styles
  vg.addColorStop(1, look === "toon" ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.6)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);

  layerCache.set(key, c);
  if (layerCache.size > 6) layerCache.delete(layerCache.keys().next().value);
  return c;
}

function blobSprite(color) {
  const hit = blobCache.get(color);
  if (hit) return hit;
  const size = 512;
  const c = canvasOf(size, size);
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  rg.addColorStop(0, hexA(color, 0.5));
  rg.addColorStop(1, hexA(color, 0));
  g.fillStyle = rg;
  g.fillRect(0, 0, size, size);
  blobCache.set(color, c);
  return c;
}

function drawBackground(ctx, W, H, p, look, seed, cam, setId = "bedroom") {
  const BW = Math.round(W * BG_SCALE);
  const BH = Math.round(H * BG_SCALE);
  const layer = backgroundLayer(BW, BH, p, look, seed, setId);
  ctx.save();
  // parallaxe : le décor bouge moins que les personnages
  ctx.translate(W / 2 + cam.x * 0.4, H / 2 + cam.y * 0.4);
  ctx.scale(cam.zoom * 0.99, cam.zoom * 0.99);
  ctx.rotate(cam.rot * 0.4);
  ctx.drawImage(layer, -BW / 2, -BH / 2, BW, BH);
  ctx.restore();

  // poussière dans la lumière : mouvement continu, jamais figé
  const sprite = blobSprite(p.accent);
  ctx.save();
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 2; i++) {
    const ph = cam.t * 0.16 + seed * 0.7 + i * 2.1;
    const cx = W * (0.5 + 0.36 * Math.sin(ph));
    const cy = H * (0.3 + 0.22 * Math.cos(ph * 0.8 + i));
    const r = W * (0.3 + 0.08 * Math.sin(ph * 0.6));
    ctx.drawImage(sprite, cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  for (let i = 0; i < 26; i++) {
    const sp = 0.04 + rnd(seed + i) * 0.05;
    const x = ((rnd(seed + i * 3) + cam.t * sp) % 1) * W;
    const y = ((rnd(seed + i * 7) + cam.t * sp * 0.4) % 1) * H * 0.8 + H * 0.05;
    ctx.globalAlpha = 0.12 + rnd(seed + i * 11) * 0.3;
    ctx.beginPath();
    ctx.arc(x, y, W * (0.002 + rnd(seed + i * 13) * 0.0035), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ======================================================================
   Mise en scène : type de plan, caméra, action, distribution
   ====================================================================== */

const SHOT_KINDS = ["wide", "two", "medium", "close", "insert"];
const CAM_MOVES = ["pushIn", "panRight", "pullOut", "panLeft", "drift", "pushIn"];

function planShot(scene, i, seed, total) {
  const mood = scene.mood || "neutral";
  let kind;
  if (i === 0) kind = "close";
  else if (mood === "shock") kind = i % 3 === 2 ? "medium" : "close";
  else if (mood === "happy") kind = "two";
  else kind = SHOT_KINDS[(i * 3 + seed) % SHOT_KINDS.length];

  // pas d'insert sans accessoire réellement montrable
  if (kind === "insert" && !sceneProp(scene)) kind = "medium";
  if (i === total - 1) kind = "two";

  const cam = CAM_MOVES[(i + seed * 3) % CAM_MOVES.length];
  const action =
    mood === "shock"
      ? "recoil"
      : i === 0
        ? "hook"
        : kind === "wide" || kind === "two"
          ? i % 4 === 1
            ? "walk"
            : "talk"
          : "talk";

  return { kind, cam, action, shake: mood === "shock" ? 1 : 0, seed: seed + i * 17 };
}

/**
 * Un plan toutes les ~2 s à l'intérieur d'une scène : c'est ce qui donne
 * le montage « animé » des références (1,0 à 2,3 s par plan) au lieu d'une
 * seule image fixe par scène de 8 à 10 s.
 */
const PLAN_SECONDS = 2.1;
// Mesuré sur les références : les plans ne font pas tous la même longueur.
// Un plan sur deux tient 1,2-1,7 s, les autres 2,3 s et parfois 3,3 s : c'est
// cette variété qui donne le rythme, pas une durée unique répétée.
const PLAN_TARGETS = [1.25, 1.7, 2.3, 3.3];
function planCount(dur, seed = 0) {
  const target = PLAN_TARGETS[(seed + 2) % PLAN_TARGETS.length];
  return Math.max(1, Math.min(6, Math.round((dur || 0) / target)));
}

const PLAN_KINDS = ["medium", "close", "insert", "wide", "close", "two"];

function planShotAt(scene, idx, pi, count, seed, total) {
  const mood = scene.mood || "neutral";
  let kind;
  if (idx === 0 && pi === 0) kind = "close";
  else if (mood === "shock") kind = pi % 2 ? "close" : "medium";
  else if (mood === "happy" && pi === count - 1 && count > 1) kind = "two";
  else kind = PLAN_KINDS[(idx * 3 + pi * 2 + seed) % PLAN_KINDS.length];
  // pas d'insert sans accessoire réellement montrable, pas de duo pour ouvrir une scène
  if (kind === "insert" && !sceneProp(scene)) kind = "medium";
  if (kind === "two" && pi === 0) kind = "wide";
  if (idx === total - 1 && pi === count - 1) kind = "two";
  // la scène nomme un objet précis : un plan le montre, comme en 3D
  if (sceneProp(scene)) {
    const at = idx === 0 ? Math.min(1, count - 1) : 0;
    if (pi === at) kind = "insert";
  }

  const cam = CAM_MOVES[(idx + pi * 3 + seed) % CAM_MOVES.length];
  const action =
    idx === 0 && pi === 0
      ? "hook"
      : mood === "shock"
        ? "recoil"
        : kind === "wide" || kind === "two"
          ? pi % 2
            ? "walk"
            : "talk"
          : "talk";
  return { kind, cam, action, shake: mood === "shock" ? 1 : 0, seed: seed + idx * 17 + pi * 31, index: pi, count };
}

/** Découpe une scène en plans de ~2 s. */
function plansOf(scene, idx, seed, total) {
  const count = planCount(scene.dur, seed + idx * 7);
  const dur = scene.dur / count;
  return { count, dur, at: (local) => Math.min(count - 1, Math.max(0, Math.floor(local / dur))) };
}

function cameraAt(shot, local, dur, tGlobal, W = 1080, H = 1920) {
  const q = clamp(local / Math.max(0.5, dur));
  const e = ease(q);
  const out = { x: 0, y: 0, zoom: 1.04, rot: 0, shake: 0, t: tGlobal };
  const pan = W * 0.05;
  switch (shot.cam) {
    case "pushIn":
      out.zoom = lerp(1.04, 1.16, e);
      out.y = lerp(0, -H * 0.012, e);
      break;
    case "pullOut":
      out.zoom = lerp(1.18, 1.04, e);
      out.y = lerp(-H * 0.015, 0, e);
      break;
    case "panLeft":
      out.zoom = 1.12;
      out.x = lerp(pan, -pan, e);
      out.rot = lerp(0.004, -0.004, e);
      break;
    case "panRight":
      out.zoom = 1.12;
      out.x = lerp(-pan, pan, e);
      out.rot = lerp(-0.004, 0.004, e);
      break;
    default:
      out.zoom = 1.06 + Math.sin(tGlobal * 0.7 + shot.seed) * 0.014;
      out.x = Math.sin(tGlobal * 0.5 + shot.seed) * W * 0.012;
      out.rot = Math.sin(tGlobal * 0.4 + shot.seed) * 0.002;
  }
  // plus de secousse de caméra au changement de plan (elle donnait un coup
  // à chaque scène) ; il ne reste qu'un souffle très léger.
  // micro-mouvement permanent : même un plan « fixe » respire
  out.x += Math.sin(tGlobal * 1.3 + shot.seed) * W * 0.002;
  out.rot += Math.sin(tGlobal * 0.9 + shot.seed) * 0.0012;
  return out;
}

/** Ouverture de bouche synchronisée sur les mots réellement prononcés. */
function mouthAt(sched, local) {
  if (local < 0 || local > sched[sched.length - 1]?.end + 0.1) return 0;
  for (const w of sched) {
    if (local >= w.start && local < w.end) {
      const p = (local - w.start) / Math.max(0.001, w.end - w.start);
      const vowels = (w.w.match(/[aeiouyàâäéèêëîïôöûü]/gi) || []).length || 1;
      return 0.35 + 0.65 * Math.abs(Math.sin(p * Math.PI * vowels * 1.4));
    }
  }
  return 0;
}

/* ======================================================================
   Accessoires + titres + sous-titres
   ====================================================================== */

function drawProp(ctx, W, H, scene, p, local, alpha, big) {
  const glyph = sceneProp(scene) || scene.emoji;
  if (!glyph) return;
  const pop = easeBack((local - 0.08) / 0.42);
  const bob = Math.sin(local * 2.2) * H * 0.008;
  const x = big ? W * 0.5 : W * 0.81;
  const y = (big ? H * 0.44 : H * 0.55) + bob;
  const size = W * (big ? 0.42 : 0.11) * Math.max(0.25, pop);

  ctx.save();
  ctx.globalAlpha = alpha;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
  glow.addColorStop(0, hexA(p.accent, 0.34));
  glow.addColorStop(1, hexA(p.accent, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  // ombre au sol : l'objet appartient au décor
  ctx.globalAlpha = alpha * 0.28;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.ellipse(x, H * 0.845, size * 0.55, size * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(Math.sin(local * 1.6) * 0.06);
  ctx.font = `${size}px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, 0, 0);
  ctx.restore();
}

/* Plus de titre fixe en haut de l'écran : les références n'en ont pas, et il
   chevauchait le début de l'intro. Le mot-clé de la scène reste disponible
   dans les données, mais ne s'affiche plus dans le film. */

const CAPTION_INK = "#d4f23a";

/**
 * Sous-titres des références : UN seul mot à la fois, centré, à 73 % de la
 * hauteur (sous le visage du héros), jaune-vert vif, très gras, contour sombre
 * épais, petit rebond à l'apparition. Les groupes de mots et le mot-clé coloré
 * ont disparu : un mot par battement se lit d'un coup d'œil, même en scrollant.
 * La ponctuation collée au mot est retirée (l'apostrophe interne reste).
 */
/* Série 21 : gros titre de scène entre crochets, en haut de l'image.
   Plaque sombre semi-opaque + texte blanc gras majuscules contour, deux lignes
   max, marges 6 %, animation d'entrée fondu + léger zoom (0,28 s) désactivable.
   Le sous-titre d'un mot reste en bas, inchangé. */
function titreDeScene(scene) {
  if (!scene) return "";
  const t = scene.titre != null && String(scene.titre).trim() ? String(scene.titre) : String(scene.text || "");
  return t.trim().replace(/\s+/g, " ");
}

function lumRel(r, g, b) {
  const f = (c) => {
    const v = Math.max(0, Math.min(255, c)) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function drawSceneTitre(ctx, W, H, style, scene, local, alpha, settings, setId) {
  if (typeof window !== "undefined") window.__titreAffiche = null;
  const tw = settings?.tweaks || {};
  if (tw.titres === false) return;
  const texte = titreDeScene(scene).toUpperCase();
  if (!texte) return;
  const scale = Math.max(0.7, Math.min(1.35, Number(tw.titreTaille ?? 1) || 1));
  const margeX = W * 0.06;
  const maxW = W - 2 * margeX;
  const base = H * 0.12 * scale;
  const top = H * 0.062;
  // Le bloc du titre reste au-dessus de 24,5 % de la hauteur (marges 6 %) :
  // les têtes des personnages (deux-plans et plans à un) commencent plus bas.
  // Série 21 : dans la rue (caméra plus haute, plans inclinés), le bloc
  // s'arrête à 20 % pour ne jamais toucher une tête (A1_court scène 17).
  const maxH = H * (String(setId || "") === "street" ? 0.2 : 0.245) - top;
  const motsT = texte.split(/\s+/).filter(Boolean);
  let size = base;
  let lines = [texte];
  for (let i = 0; i < 90; i++) {
    ctx.font = `900 ${size}px ${DISPLAY}`;
    let cand;
    const wEntier = ctx.measureText(texte).width;
    if (motsT.length <= 1 || wEntier <= maxW) cand = [texte];
    else {
      let best = null;
      for (let k = 1; k < motsT.length; k++) {
        const a = motsT.slice(0, k).join(" ");
        const b = motsT.slice(k).join(" ");
        const wa = ctx.measureText(a).width;
        const wb = ctx.measureText(b).width;
        const sc = Math.max(wa, wb);
        if (!best || sc < best.sc) best = { a, b, sc };
      }
      cand = best ? [best.a, best.b] : [texte];
    }
    const widestC = Math.max(...cand.map((l) => ctx.measureText(l).width), 0);
    const hC = cand.length * size * 1.04 + 0.36 * size;
    lines = cand;
    if (widestC <= maxW && hC <= maxH) break;
    size *= 0.95;
  }
  ctx.font = `900 ${size}px ${DISPLAY}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
  const lh = size * 1.04;
  const padX = size * 0.30;
  const padY = size * 0.18;
  const bw = Math.min(maxW, widest + 2 * padX);
  const bh = lines.length * lh + 2 * padY;
  const cx = W / 2;
  const cy = top + bh / 2;
  const animOn = tw.titreAnimation !== false;
  const animDur = 0.28;
  const k = animOn ? Math.max(0, Math.min(1, local / animDur)) : 1;
  const easeK = 1 - Math.pow(1 - k, 3);
  const zoom = animOn ? 0.93 + 0.07 * easeK : 1;
  const a = Math.max(0, Math.min(1, alpha * (animOn ? easeK : 1)));
  // contraste : on échantillonne le fond sous la plaque avant de la peindre.
  let contraste = 21;
  try {
    const sx = Math.max(0, Math.floor(cx - bw / 2));
    const sy = Math.max(0, Math.floor(top));
    const sw = Math.max(1, Math.min(W - sx, Math.ceil(bw)));
    const sh = Math.max(1, Math.min(H - sy, Math.ceil(bh)));
    const img = ctx.getImageData(sx, sy, sw, sh).data;
    const stepX = Math.max(1, Math.floor(sw / 9));
    const stepY = Math.max(1, Math.floor(sh / 5));
    const op = 0.72;
    let worst = 0;
    for (let y = 0; y < sh; y += stepY) {
      for (let x = 0; x < sw; x += stepX) {
        const i = (y * sw + x) * 4;
        const L = lumRel(img[i] * (1 - op) + 8 * op, img[i + 1] * (1 - op) + 10 * op, img[i + 2] * (1 - op) + 16 * op);
        if (L > worst) worst = L;
      }
    }
    contraste = 1.05 / (worst + 0.05);
  } catch {
    contraste = 21;
  }
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  rr(ctx, cx - bw / 2, top, bw, bh, size * 0.22);
  ctx.fillStyle = "rgba(8,10,16,0.72)";
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.03);
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = "rgba(0,0,0,0.95)";
  for (let i = 0; i < lines.length; i++) {
    const y = top + padY + lh * (i + 0.5);
    ctx.strokeText(lines[i], cx, y);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(lines[i], cx, y);
  }
  ctx.restore();
  const zx0 = cx - (bw * zoom) / 2;
  const zx1 = cx + (bw * zoom) / 2;
  const zy0 = cy - (bh * zoom) / 2;
  const zy1 = cy + (bh * zoom) / 2;
  if (typeof window !== "undefined") {
    window.__titreAffiche = {
      texte,
      lignes: lines,
      taille: size,
      x0: zx0 / W,
      x1: zx1 / W,
      y0: zy0 / H,
      y1: zy1 / H,
      px: { x0: zx0, y0: zy0, x1: zx1, y1: zy1 },
      contraste: +contraste.toFixed(2),
      zoom: +zoom.toFixed(3),
      anim: animOn,
      alpha: +a.toFixed(3),
    };
  }
}

function drawCaptions(ctx, W, H, scene, local, alpha) {
  // Contrôle : le rectangle du mot affiché, en pixels, pour mesurer le
  // chevauchement avec les visages (window.__verifier donne les têtes).
  if (typeof window !== "undefined") window.__motAffiche = null;
  const sched = wordSchedule(scene.narration, scene.dur, scene.motsVoix);
  if (!sched.length) return;
  // le mot en cours (le dernier commencé) : un seul à l'écran
  let at = -1;
  for (let i = 0; i < sched.length; i++) if (local >= sched[i].start) at = i;
  if (at < 0) return;
  const item = sched[at];
  // ponctuation de bord retirée : « tomate, » s'écrit « tomate ».
  // L'apostrophe interne (« l'ombre », « d'un ») et les traits d'union restent.
  const word = String(item.w || "")
    .trim()
    .replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "");
  if (!word) return;

  // taille : un mot court ne devient pas une bannière, un mot long rétrécit.
  // 10 % de la largeur : lisible sur un téléphone sans manger l'image.
  const maxW = W * 0.86;
  let size = W * 0.1;
  ctx.font = `900 ${size}px ${DISPLAY}`;
  const w0 = ctx.measureText(word).width;
  if (w0 > maxW) {
    size *= maxW / Math.max(1, w0);
    ctx.font = `900 ${size}px ${DISPLAY}`;
  }

  // rebond : le mot arrive petit, dépasse sa taille d'un cheveu, puis se pose
  const age = Math.max(0, local - item.start);
  const pop = clamp(age / 0.22);
  const sc = 0.7 + 0.3 * easeBack(pop);
  const y = H * 0.72 - size * 0.05 * (1 - pop);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2, y);
  ctx.scale(sc, sc);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // contour sombre très épais (deux passes : le galbe, puis le bord net)
  ctx.strokeStyle = "rgba(8,12,3,0.97)";
  ctx.lineWidth = size * 0.34;
  ctx.strokeText(word, 0, 0);
  ctx.strokeStyle = "rgba(30,44,6,0.92)";
  ctx.lineWidth = size * 0.17;
  ctx.strokeText(word, 0, 0);
  ctx.fillStyle = CAPTION_INK;
  ctx.fillText(word, 0, 0);
  ctx.restore();
  if (typeof window !== "undefined") {
    const demi = (w0 * sc) / 2;
    window.__motAffiche = {
      mot: word,
      x0: Math.round(W / 2 - demi),
      x1: Math.round(W / 2 + demi),
      y0: Math.round(y - size * sc * 0.62),
      y1: Math.round(y + size * sc * 0.62),
    };
    // Mesure H5 : la boîte du sous-titre et l'instant auquel elle s'affiche.
    if (window.__mesuresSub && window.__motT != null) {
      const a = window.__motAffiche;
      window.__mesuresSub.push({ t: window.__motT, mot: a.mot, x0: a.x0, x1: a.x1, y0: a.y0, y1: a.y1, W, H });
    }
  }
}

/* Lignes de vitesse : elles partent du bord et laissent le visage et le mot
   lisibles au centre. Elles ne servent QUE la course et la chute : sur un plan
   calme (parler, regarder, se tenir debout) c'étaient des rayures blanches
   plantées dans l'image, présentes sur presque tous les plans. */
function drawSpeedLines(ctx, W, H, scene, local, alpha) {
  const act = sceneAction(scene);
  if (act !== "run" && act !== "fall") return;
  // une bouffée au début de chaque plan, puis plus rien : des lignes fixes
  const ph = local % 1.9;
  const k = ph < 0.6 ? 1 - ph / 0.6 : 0;
  if (k <= 0.03) return;
  ctx.save();
  // ellipse de sécurité autour du visage : en portrait, un rayon calculé sur
  // la largeur passait en plein sur la tête (des traits blancs sur la figure)
  ctx.globalAlpha = alpha * 0.3 * k;
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = W * 0.0045;
  ctx.lineCap = "round";
  const cx = W / 2;
  const cy = H * 0.46;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + 0.15;
    const sx = Math.cos(ang);
    const sy = Math.sin(ang);
    const r0x = W * (0.36 + rnd(i * 7 + 3) * 0.1);
    const r0y = H * (0.22 + rnd(i * 5 + 2) * 0.06);
    const ext = 0.16 * k;
    ctx.beginPath();
    ctx.moveTo(cx + sx * r0x, cy + sy * r0y);
    ctx.lineTo(cx + sx * W * (0.36 + ext), cy + sy * H * (0.22 + ext * 1.3));
    ctx.stroke();
  }
  ctx.restore();
}

/* ======================================================================
   Rendu d'une scène
   ====================================================================== */

function drawScene(ctx, W, H, style, scene, idx, total, local, alpha, cam, tGlobal, video, settings, shot, plan) {
  const p = style.palette;
  const look = style.look || "toon";
  const seed = (hash(video.title || "") % 997) + idx * 13;

  ctx.save();
  ctx.translate(W / 2 + cam.x, H / 2 + cam.y);
  ctx.rotate(cam.rot);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-W / 2, -H / 2);
  ctx.globalAlpha = alpha;

  const groundY = H * (look === "block" ? 0.84 : 0.86);
  const sched = wordSchedule(scene.narration, scene.dur, scene.motsVoix);
  const mouth = mouthAt(sched, local);
  // temps à l'échelle du plan (le jeu d'acteur) et de la scène (la parole)
  const planLocal = plan ? plan.local : local;
  const firstPlan = !plan || plan.index === 0;
  const enter = firstPlan ? 1 - ease((planLocal - 0.02) / 0.5) : 0;
  const walking = shot.action === "walk" ? 1 : 0;
  const walkIn = firstPlan && walking && enter > 0.01;
  // plus de saut sur les scènes « choc » : le personnage reste au sol.
  const jump = 0;

  // il se déplace dans le cadre pendant la scène, et regarde ailleurs que l'objectif
  const span = shot.kind === "close" ? W * 0.025 : W * 0.06;
  const sw = Math.sin(clamp(local / Math.max(1, scene.dur)) * Math.PI);
  const drift = sw * span * (idx % 2 ? 1 : -1);
  const driftSpeed = Math.abs(Math.cos(clamp(local / Math.max(1, scene.dur)) * Math.PI));
  const stroll = shot.kind === "close" ? driftSpeed * 0.22 : driftSpeed * 0.9;
  const gazeDir = idx % 2 ? 1 : -1;

  const hero = {
    p,
    look,
    mood: scene.mood || "neutral",
    t: tGlobal,
    seed,
    talk: scene.mood === "shock" && local < 0.35 ? 0.1 : mouth,
    gest: 0.3 + mouth * 0.8,
    walk: walkIn ? 1 : stroll,
    phase: tGlobal * 7.5 + (idx % 2 ? 0 : 2.2),
    lean: (walkIn ? 0.06 : 0.022) + stroll * 0.045,
    headTurn: scene.mood === "think" ? 0.9 : shot.kind === "close" ? 2.4 : 1.5,
    gaze: 0.9 * gazeDir,
    alpha,
  };

  // --- plans larges : deux personnages, l'un parle, l'autre réagit
  if (shot.kind === "wide" || shot.kind === "two") {
    const gap = W * (shot.kind === "two" ? 0.44 : 0.4);
    // en dessin animé on voit les jambes et le décor, pas un buste qui remplit l'écran
    const heroH = H * (look === "toon" ? (shot.kind === "two" ? 0.5 : 0.48) : shot.kind === "two" ? 0.66 : 0.62);
    const partnerH = H * (look === "toon" ? (shot.kind === "two" ? 0.46 : 0.44) : shot.kind === "two" ? 0.6 : 0.57);

    drawActor(ctx, {
      ...hero,
      x: W * 0.5 - gap / 2 + drift + (walkIn ? -enter * W * 0.55 : 0),
      ground: groundY,
      h: heroH,
      facing: 1,
    });
    drawActor(ctx, {
      ...hero,
      x: W * 0.5 + gap / 2 + (walkIn ? enter * W * 0.55 : 0),
      ground: groundY - H * 0.022,
      h: partnerH,
      facing: -1,
      p: {
        ...p,
        shirt: p.accent2,
        hair: shade(p.hair, 0.18),
        skin: shade(p.skin, -0.06),
      },
      talk: 0,
      gest: scene.mood === "shock" ? 0.5 : 0.12,
      walk: walkIn ? 1 : 0,
      phase: tGlobal * 7.5 + 1.2,
      jump: 0,
      mood: scene.mood === "happy" ? "happy" : scene.mood === "sad" ? "sad" : "neutral",
    });
  } else if (shot.kind === "insert") {
    drawActor(ctx, { ...hero, x: W * 0.84 + drift * 0.5, ground: groundY, h: H * 0.42, facing: -1, talk: 0, gest: 0.15, alpha: alpha * 0.85 });
    drawProp(ctx, W, H, scene, p, local, alpha, true);
  } else {
    // plan moyen : le héros est entier, pieds dans le cadre, et 40 % de décor
    // reste visible (20 % au-dessus de la tête, 20 % sous les pieds).
    const roomy = shot.kind !== "close";
    drawActor(ctx, {
      ...hero,
      x: W * 0.5 + drift + (walkIn ? -enter * W * 0.45 : 0),
      ground: roomy ? groundY - H * 0.02 : groundY,
      h: look === "toon" ? (roomy ? H * 0.7 : H * 0.54) : roomy ? H * 0.74 : H * 0.64,
      facing: 1,
      lean: (scene.mood === "shock" ? -0.035 : 0.018) + Math.sin(tGlobal * 0.8) * 0.012,
    });
    drawProp(ctx, W, H, scene, p, local, alpha * 0.95, false);
  }

  // plus d'éclat de lignes blanches sur les plans « choc » : le héros y est
  // souvent immobile, et ces traits passaient pour des rayures à l'écran.
  // Les seules lignes de vitesse sont celles de drawSpeedLines (course, chute).

  ctx.restore();

  if (typeof window !== "undefined") window.__motT = tGlobal;
  if (settings.tweaks?.captions !== false && scene.narration) drawCaptions(ctx, W, H, scene, local, alpha);
  drawSceneTitre(ctx, W, H, style, scene, local, alpha, settings || {}, sceneSet(scene, video, idx));
  drawSpeedLines(ctx, W, H, scene, local, alpha);
}

/* ======================================================================
   Rendu d'une frame
   ====================================================================== */

export function drawFrame(ctx, W, H, style, video, timeline, settings, t) {
  const p = style.palette;
  const look = style.look || "toon";
  const seed = hash(video.title || "") % 97;
  const preview = !!settings.preview;

  // la scène s'arrête quand la suivante démarre : plus de sous-titre en retard
  const cur = timeline.scenes.find((s, i) => t >= s.start && t < (timeline.scenes[i + 1]?.start ?? s.start + s.dur)) || null;
  const endZone = t >= timeline.endStart;

  if (endZone) {
    if (typeof window !== "undefined") window.__titreAffiche = null;
    // la dernière image reste à l'écran, puis la ligne de fin (séries uniquement)
    const last = timeline.scenes[timeline.scenes.length - 1];
    const lastIdx = timeline.scenes.length - 1;
    const lastShot = planShot(last, lastIdx, seed % 5, timeline.scenes.length);
    const lastCam = cameraAt(lastShot, last.dur, last.dur, t, W, H);
    if (lastShot.kind === "close") {
      lastCam.zoom *= 1.42;
      lastCam.y += H * 0.16;
    }
    drawBackground(ctx, W, H, p, look, seed, lastCam, sceneSet(last, video, lastIdx));
    // on garde l'image mais pas les sous-titres : la ligne de fin doit être seule
    const endSettings = { ...settings, tweaks: { ...(settings.tweaks || {}), captions: false, titres: false } };
    drawScene(ctx, W, H, style, last, lastIdx, timeline.scenes.length, last.dur, 1, lastCam, t, video, endSettings, lastShot);
    drawEndText(ctx, W, H, style, settings, timeline.total - t, video);
    return;
  }
  if (!cur) return;

  const idx = timeline.scenes.indexOf(cur);
  const local = t - cur.start;
  // découpage en plans : un changement de cadre toutes les ~2 s
  const plans = plansOf(cur, idx, seed % 5, timeline.scenes.length);
  const pi = plans.at(Math.min(local, cur.dur));
  const shot = planShotAt(cur, idx, pi, plans.count, seed % 5, timeline.scenes.length);
  // poster de couverture : deux personnages en pied et le décor, jamais un gros nez
  if (settings.poster && look !== "block") shot.kind = "two";
  const plan = { index: pi, count: plans.count, local: local - pi * plans.dur, dur: plans.dur };
  let cam = cameraAt(shot, plan.local, plans.dur, t, W, H);
  // gros plan : c'est la caméra qui serre le visage, le personnage garde ses proportions
  if (shot.kind === "close") cam = { ...cam, zoom: cam.zoom * 1.42, y: cam.y + H * 0.16 };
  const appear = 1;
  const leave = local > cur.dur ? 1 - ease((local - cur.dur) / Math.max(0.001, GAP)) : 1;
  const alpha = Math.min(appear, leave);

  drawBackground(ctx, W, H, p, look, seed, cam, sceneSet(cur, video, idx));

  // bascule horizontale pendant l'inter-scène (whip pan)
  const transT = (local - cur.dur) / Math.max(0.001, GAP);
  const sliding = transT > 0 && transT < 1 + 0.001;
  if (sliding) {
    const k = ease(transT);
    ctx.save();
    ctx.translate(-W * 1.05 * k, 0);
    ctx.globalAlpha = 0.35 * (1 - k);
    // traînées de mouvement
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    for (let i = 0; i < 18; i++) {
      const y = rnd(i + idx) * H;
      const w = W * (0.2 + rnd(i * 3 + idx) * 0.7);
      ctx.fillRect(W * 0.5 + rnd(i * 7) * W * 0.5, y, w, H * 0.0025);
    }
    ctx.restore();
    drawScene(ctx, W, H, style, cur, idx, timeline.scenes.length, Math.min(local, cur.dur), 1 - k, cam, t, video, settings, shot, plan);
    return;
  }

  const drawAlpha = alpha;
  drawScene(ctx, W, H, style, cur, idx, timeline.scenes.length, Math.min(local, cur.dur + 0.001), drawAlpha, cam, t, video, settings, shot, plan);
}


/* ======================================================================
   Habillage 2D par-dessus la scène 3D (titres, sous-titres, badge, HUD)
   ====================================================================== */

/**
 * Fin d'une partie de série, façon référence : pas de carte « abonne-toi »,
 * l'image reste et une seule ligne s'affiche — « PARTIE 2 ? » — pour que les
 * gens répondent en commentaire et attendent la suite.
 */
/* La carte d'intro (titre + « Avec … ») a disparu : les références attaquent
   directement sur l'action et la voix. */

function drawEndText(ctx, W, H, style, settings, remaining, video) {
  const serie = video.serie;
  if (!serie || !serie.total || serie.partie >= serie.total) return;
  const a = clamp(remaining / 0.5);
  const pop = 0.86 + 0.14 * ease(1 - remaining / END_CARD);
  const txt = `PARTIE ${serie.partie + 1} ?`;

  ctx.save();
  ctx.globalAlpha = a;
  const size = W * 0.085;
  ctx.font = `800 ${size * pop}px ${UI}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.26;
  ctx.strokeStyle = "rgba(0,0,0,0.95)";
  ctx.fillStyle = "#ffffff";
  ctx.translate(W / 2, H * 0.845);
  ctx.rotate(-0.012);
  const w = ctx.measureText(txt).width;
  ctx.strokeText(txt, 0, 0);
  ctx.fillText(txt, 0, 0);
  ctx.restore();
}

/** Tout ce qui s'affiche par-dessus la 3D : mêmes règles que le mode 2D. */
export function drawOverlay(ctx, W, H, style, video, timeline, settings, t) {
  const p = style.palette;
  const look = style.look || "toon";
  const cur = timeline.scenes.find((s, i) => t >= s.start && t < (timeline.scenes[i + 1]?.start ?? s.start + s.dur)) || null;
  const endZone = t >= timeline.endStart;

  if (endZone) {
    if (typeof window !== "undefined") { window.__titreAffiche = null; window.__motAffiche = null; }
    drawEndText(ctx, W, H, style, settings, timeline.total - t, video);
  } else if (cur) {
    const local = t - cur.start;
    const alpha = local > cur.dur ? 1 - ease((local - cur.dur) / Math.max(0.001, GAP)) : 1;
    if (typeof window !== "undefined") window.__motT = t;
    if (settings.tweaks?.captions !== false && cur.narration) drawCaptions(ctx, W, H, cur, local, alpha);
    drawSceneTitre(ctx, W, H, style, cur, local, alpha, settings || {}, sceneSet(cur, video, timeline.scenes.indexOf(cur)));
    drawSpeedLines(ctx, W, H, cur, local, alpha);
  } else if (typeof window !== "undefined") {
    window.__titreAffiche = null;
  }
}

/* ======================================================================
   Couverture : une image de présentation composée (image du film + titre),
   au lieu d'une image prise au hasard qui tombait souvent sur un mur ou
   sur un ciel — d'où l'impression de « couleur bizarre ».
   ====================================================================== */

/** Moment choisi : la scène où un personnage secondaire est nommé, sinon la 2e. */
function coverMoment(timeline, video) {
  const scenes = timeline.scenes || [];
  if (!scenes.length) return 0;
  // Une histoire de ville montre sa ville en couverture : on prend une scène
  // de rue plutôt qu'une salle de classe, pour que le sujet soit reconnaissable.
  let idx = storyIsCity(video)
    ? scenes.findIndex((s, i) => sceneSet(s, video, i) === "street")
    : -1;
  if (idx < 0) idx = scenes.findIndex((s) => sceneGuest(s));
  if (idx <= 0) idx = Math.min(1, scenes.length - 1);
  const s = scenes[idx];
  // fin du 2e plan : le personnage est au centre de son déplacement
  const count = Math.max(1, Math.min(6, Math.round(s.dur / 2.1)));
  const each = s.dur / count;
  return s.start + (Math.min(count - 1, 1) + 0.9) * each;
}

/** Coupe le titre en lignes sans jamais perdre de mot. */
function wrapAll(ctx, text, maxWidth) {
  const ws = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of ws) {
    const test = line ? line + " " + w : w;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Taille du titre : il rétrécit jusqu'à tenir en entier sur 4 lignes maximum. */
function coverTitle(ctx, text, maxWidth, baseSize, maxLines = 4) {
  let size = baseSize;
  for (let i = 0; i < 40; i++) {
    ctx.font = `900 ${size}px ${DISPLAY}`;
    const lines = wrapAll(ctx, text, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (lines.length <= maxLines && widest <= maxWidth) return { size, lines };
    size *= 0.94;
  }
  ctx.font = `900 ${size}px ${DISPLAY}`;
  return { size, lines: wrapAll(ctx, text, maxWidth) };
}

/** Habillage de la couverture : dégradé, titre, mention de série (sans pastille de style). */
function drawCoverArt(ctx, W, H, style, video) {
  const p = style.palette || {};
  const accent = p.accent || "#ffffff";

  const grad = ctx.createLinearGradient(0, H * 0.42, 0, H);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(0.5, "rgba(0,0,0,0.5)");
  grad.addColorStop(1, "rgba(0,0,0,0.9)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, H * 0.42, W, H * 0.58);

  // liseré du style en haut : la couverture garde la signature de la chaîne
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, Math.max(4, H * 0.008));

  // pas de pastille « HISTOIRES ROBLOX » : la couverture reste une image de la
  // vidéo avec son titre, comme les exemples.

  // titre lisible sur n'importe quel décor, toujours en entier
  const title = String(video.title || "").toUpperCase();
  // en dessin animé le titre est un peu plus petit : les personnages restent visibles
  const { size: ts, lines } = coverTitle(ctx, title, W * 0.88, W * ((style.look || "toon") === "toon" ? 0.074 : 0.104), 4);
  ctx.font = `900 ${ts}px ${DISPLAY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = ts * 0.2;
  ctx.strokeStyle = "rgba(0,0,0,0.92)";
  const lh = ts * 1.06;
  const serie = video.serie && video.serie.total > 1;
  const bottom = H * (serie ? 0.855 : 0.895);
  const firstY = bottom - (lines.length - 1) * lh;
  lines.forEach((line, i) => {
    ctx.strokeText(line, W / 2, firstY + i * lh);
    ctx.fillStyle = i === lines.length - 1 && lines.length > 1 ? accent : "#ffffff";
    ctx.fillText(line, W / 2, firstY + i * lh);
  });

  if (serie) {
    const part = `PARTIE ${video.serie.partie}`;
    const ps = Math.round(W * 0.032);
    ctx.font = `800 ${ps}px ${UI}`;
    const pw = ctx.measureText(part).width + W * 0.06;
    const ph = ps * 2.2;
    rr(ctx, W / 2 - pw / 2, H * 0.912, pw, ph, ph / 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = p.ink || "#101018";
    ctx.textAlign = "center";
    ctx.fillText(part, W / 2, H * 0.912 + ph / 2 + ps * 0.05);
  }
}

/** Compose la couverture (image du film + habillage) sur un canvas 9:16. */
function storyIsCity(video) {
  const hay = `${video?.title || ""} ${video?.hook || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return /\b(ville|city|cite|capitale|metropole|quartier|village)\b/.test(hay);
}

export function renderCover({ video, style, timeline, width = 1080, height = 1920 }) {
  const W = Math.max(180, Math.round(width));
  const H = Math.max(320, Math.round(height));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const t = coverMoment(timeline, video);
  let drawn = false;

  if ((style.look || "toon") === "roblox") {
    let stage = null;
    try {
      stage = createStage3D(W, H, style, video, timeline);
      // pose de couverture : les deux personnages debout face à l'objectif, sur toute
      // la hauteur de l'image, avec le décor derrière (plus de profil sur un mur vide)
      stage.poster = true;
      // caméra dans la pièce (sinon on voit l'extérieur des murs), grand angle
      // histoire de ville : on recule pour montrer l'avenue et ses maisons
      stage.override = storyIsCity(video)
        ? { pos: [0.0, 3.4, 16], target: [0.0, 2.3, -4], fov: 50 }
        : { pos: [0.0, 2.75, 11.8], target: [-0.35, 1.95, 0], fov: 42 };
      // le sujet est la ville : la couverture montre la rue, pas un intérieur
      if (storyIsCity(video)) stage.forceSet = "street";
      stage.draw(t);
      ctx.drawImage(stage.canvas, 0, 0, W, H);
      drawn = true;
    } catch (e) {
      console.warn("Couverture 3D indisponible, repli 2D :", e?.message);
    } finally {
      try {
        stage?.dispose();
      } catch {}
    }
  }
  if (!drawn) {
    // pas de sous-titres ni de titre de scène : la couverture écrit son propre titre
    const clean = { ...timeline, scenes: (timeline.scenes || []).map((s) => ({ ...s, text: "", titre: "" })) };
    drawFrame(ctx, W, H, style, video, clean, { preview: false, poster: true, tweaks: { captions: false, titres: false } }, t);
  }
  drawCoverArt(ctx, W, H, style, video);
  return canvas;
}

/** Couverture d'une vidéo déjà rendue (bouton « couverture » de la bibliothèque). */
export async function makeCoverBlob(video, style) {
  const timeline = buildTimeline(video, [], 1, video.targetSeconds || 90);
  const cv = renderCover({ video, style, timeline });
  return await new Promise((res) => cv.toBlob((b) => res(b), "image/jpeg", 0.9));
}

/* ======================================================================
   Aperçus de style (vignettes de l'app)
   ====================================================================== */

function demoFrame(style, variant) {
  const video = {
    title: style.name + (variant ? " b" : ""),
    serie: null,
    scenes: [
      {
        narration: variant ? "Personne ne savait ce qu'il y avait derrière." : "Tout le monde regardait, personne ne bougeait.",
        text: (variant ? style.samplesAlt : style.samples)[0],
        emoji: style.emojis[variant ? 1 : 0],
        mood: variant ? "shock" : "neutral",
      },
    ],
  };
  const timeline = {
    scenes: [{ ...video.scenes[0], start: 0, dur: 6 }],
    total: 6.6,
    endStart: 6,
  };
  return { video, timeline };
}

/** Dessine une vignette 9:16 d'un style : exactement la même mise en scène que la vidéo. */
export function drawStylePreview(ctx, W, H, style, variant = 0) {
  const { video, timeline } = demoFrame(style, variant);
  const settings = { preview: true, tweaks: { captions: false, titres: false, progress: false }, channelName: "" };
  if ((style.look || "toon") === "roblox") {
    try {
      const shot = renderStyleFrame3D(W, H, style, video, timeline, 2.4);
      ctx.drawImage(shot, 0, 0, W, H);
      drawOverlay(ctx, W, H, style, video, timeline, settings, 2.4);
      return;
    } catch (e) {
      console.warn("Aperçu 3D indisponible, repli 2D :", e?.message);
    }
  }
  drawFrame(ctx, W, H, style, video, timeline, settings, 2.4);
}

/** Dessine toutes les vignettes présentes dans un conteneur. */
export function paintStyleShots(root, styles) {
  root.querySelectorAll("canvas[data-shot]").forEach((cv) => {
    const [id, v] = String(cv.dataset.shot).split(":");
    const st = (styles || []).find((s) => s.id === id);
    if (!st) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || 150;
    const h = cv.clientHeight || Math.round((w * 16) / 9);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const c2 = cv.getContext("2d");
    if (!c2) return;
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStylePreview(c2, w, h, st, Number(v) || 0);
  });
}

/* ======================================================================
   Audio + enregistrement
   ====================================================================== */

async function toBuffer(url, audioCtx) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Audio manquant : " + url);
  const arr = await res.arrayBuffer();
  return await audioCtx.decodeAudioData(arr);
}

function createTicker(cb, fps) {
  const frameMs = 1000 / Math.max(12, fps || 30);
  let stopped = false;
  let last = 0;
  const run = () => {
    if (stopped) return;
    const now = performance.now();
    if (document.hidden || now - last >= frameMs * 0.8) {
      last = now;
      cb();
    }
  };

  try {
    const code = "let id;onmessage=(e)=>{if(e.data==='go'){id=setInterval(()=>postMessage(1),15)}else{clearInterval(id)}};";
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
    worker.onmessage = run;
    worker.postMessage("go");
    return () => {
      stopped = true;
      try {
        worker.postMessage("stop");
        worker.terminate();
      } catch {}
    };
  } catch {
    let raf = 0;
    const loop = () => {
      if (stopped) return;
      run();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }
}

function pickMime() {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  if (typeof MediaRecorder === "undefined") return "";
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {}
  }
  return "";
}

/**
 * Les fichiers d'effets sont de longs bancs sonores (10 à 25 s), pas des « hits » :
 * on n'en joue qu'un court extrait, avec un gain calibré sur leur niveau mesuré
 * (les sources n'ont pas du tout le même niveau).
 */
const SFX_DEFS = {
  // level = crête visée dans le mix final (la voix tourne autour de 0,7)
  whoosh: { offset: 0, dur: 0.75, level: 0.42 },
  knock: { offset: 0, dur: 1.1, level: 0.5 },
  "tape-stop": { offset: 0, dur: 1.0, level: 0.45 },
  countdown: { offset: 0, dur: 1.2, level: 0.35 },
  crowd: { offset: 0, dur: 3.0, level: 0.12 },
  steps: { offset: 0, dur: 1.2, level: 0.3 },
};

/** Crête réelle d'un buffer : les sources n'ont pas du tout le même niveau (-21 dB pour le whoosh, 0 dB pour la frappe). */
function bufferPeak(buf) {
  let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < data.length; i += 8) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  return peak || 1;
}

/**
 * Moments où poser un effet : whoosh sur une coupe sur deux,
 * frappe sur les scènes chocs, tape-stop sur la fin.
 */
function sfxCues(timeline) {
  // pas de bip sur l'ouverture : la vidéo démarre sur le cartouche, en silence
  const cues = [];
  timeline.scenes.forEach((scene, i) => {
    // le whoosh démarre juste avant la coupe : il retombe quand la voix commence
    if (i > 0) cues.push({ t: Math.max(0, scene.start - 0.4), file: "whoosh" });
    const count = planCount(scene.dur);
    const step = scene.dur / count;
    for (let p = 1; p < count; p++) {
      if ((p + i) % 2 === 0) cues.push({ t: scene.start + step * p, file: "whoosh" });
    }
    if (scene.mood === "shock" && i > 0) cues.push({ t: Math.max(0, scene.start - 0.05), file: "knock" });
    // un compte à rebours discret sur le retournement (~60 %), pas ailleurs
    if (i === Math.max(1, Math.round(timeline.scenes.length * 0.6))) cues.push({ t: scene.start + 0.05, file: "countdown" });
  });
  cues.push({ t: Math.max(0, timeline.endStart - 0.15), file: "tape-stop" });
  return cues.filter((c) => c.t >= 0 && c.t < timeline.total);
}

/* ======================================================================
   Rendu hors temps réel : la bande son est calculée d'un coup, puis chaque
   image est dessinée à son instant exact et encodée en H.264. Le film garde
   ses 30 images par seconde même si le dessin 3D est plus lent que le direct.
   ====================================================================== */

/** Branche voix, musique et effets sur une sortie, à partir de `startAt`. */
function scheduleMix(ctx, out, { buffers, music, sfxBuffers, timeline, rate, sfxVolume, startAt = 0 }) {
  const sources = [];
  timeline.scenes.forEach((scene, i) => {
    const buf = buffers[i];
    if (!buf) return;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = Math.max(0.5, rate);
    s.connect(out);
    s.start(startAt + scene.start);
    sources.push(s);
  });
  if (music) {
    const m = ctx.createBufferSource();
    m.buffer = music;
    m.loop = true;
    const mg = ctx.createGain();
    mg.gain.value = 0.15;
    m.connect(mg).connect(out);
    m.start(startAt);
    sources.push(m);
  }
  if (Object.keys(sfxBuffers).length) {
    const bus = ctx.createGain();
    bus.gain.value = sfxVolume;
    bus.connect(out);
    for (const cue of sfxCues(timeline)) {
      const buf = sfxBuffers[cue.file];
      const def = SFX_DEFS[cue.file];
      if (!buf || !def) continue;
      const when = startAt + Math.max(0, cue.t);
      const dur = Math.min(def.dur, Math.max(0.1, buf.duration - def.offset));
      // gain calculé pour atteindre le niveau visé, quel que soit le niveau du fichier
      const level = def.level / Math.max(0.001, bufferPeak(buf) * sfxVolume);
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, when);
      g.gain.setValueAtTime(level, when + Math.max(0.05, dur - 0.08));
      g.gain.linearRampToValueAtTime(0.0001, when + dur);
      g.connect(bus);
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.connect(g);
      s.start(when, def.offset, dur);
      sources.push(s);
    }
  }
  return sources;
}

/** Mixe toute la bande son hors temps réel (même chaîne de mastering que le direct). */
export async function mixOffline({ buffers, music, sfxBuffers, timeline, rate, sfxVolume, sampleRate = 44100 }) {
  const total = timeline.total + 0.25;
  const off = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);
  const master = off.createGain();
  master.gain.value = 1.4; // +2,9 dB, comme en direct
  const limiter = off.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  master.connect(limiter).connect(off.destination);
  scheduleMix(off, master, { buffers, music, sfxBuffers, timeline, rate, sfxVolume, startAt: 0 });
  return await off.startRendering();
}

async function renderVideoOffline({
  video, style, settings, onProgress, onThumb,
  buffers, music, sfxBuffers, timeline, rate, W, H, fps, bitrate,
}) {
  onProgress?.(0.11, "Mixage de la bande son…");
  let audio = null;
  try {
    audio = await mixOffline({
      buffers,
      music,
      sfxBuffers,
      timeline,
      rate,
      sfxVolume: settings.render.sfx === false ? 0 : Number(settings.render.sfxVolume ?? 0.45),
    });
  } catch (e) {
    console.warn("Mixage hors temps réel impossible, vidéo sans son :", e?.message);
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D indisponible");

  let stage = null;
  if ((style.look || "toon") === "roblox") {
    try {
      stage = createStage3D(W, H, style, video, timeline);
    } catch (e) {
      console.warn("Scène 3D indisponible, repli sur le rendu 2D :", e?.message);
    }
  }
  // Mesure par image : activée par le script de rendu. Elle mesure l'image
  // qui vient d'être dessinée, la même que celle encodée dans le MP4.
  const mesure = (t) => {
    if (typeof window === "undefined" || !window.__mesureRendu || !stage) return;
    try {
      const v = stage.verifier();
      const persos = (v?.persos || [])
        .filter((p) => p.visible)
        .map((p) => ({
          nom: p.nom,
          dedans: p.dedans,
          dans_cadre_id: p.dans_cadre_id ?? null,
          occlusion: p.occlusion,
          part: p.part,
          tete: p.angleTete,
          boite: p.px || null,
          teteBox: p.tete || null,
          main: p.main || null,
          aabb: p.aabb || null,
          bras: p.bras ?? 0,
          brasPx: p.brasPx || null,
        }));
      if (!window.__mesures) window.__mesures = [];
      // Série 21 : titre de scène mesuré sur l'image réellement dessinée.
      const ta = typeof window !== "undefined" ? window.__titreAffiche : null;
      let titreM = null;
      if (ta) {
        const tpx = ta.px;
        const recouvre = (b) =>
          !!b &&
          Math.max(0, Math.min(tpx.x1, b.x1) - Math.max(tpx.x0, b.x0)) > 0 &&
          Math.max(0, Math.min(tpx.y1, b.y1) - Math.max(tpx.y0, b.y0)) > 0;
        const chevauche = persos.filter((p) => recouvre(p.teteBox)).length;
        const sub = typeof window !== "undefined" ? window.__motAffiche : null;
        const subBox = sub ? { x0: sub.x0, y0: sub.y0, x1: sub.x1, y1: sub.y1 } : null;
        const mx = W * 0.06 - 0.5;
        const my = H * 0.06 - 0.5;
        titreM = {
          texte: ta.texte,
          lignes: ta.lignes,
          taille: ta.taille,
          x0: ta.x0,
          x1: ta.x1,
          y0: ta.y0,
          y1: ta.y1,
          px: tpx,
          contraste: ta.contraste,
          alpha: ta.alpha,
          zoom: ta.zoom,
          anim: ta.anim,
          chevauche_visage: chevauche,
          chevauche_sous_titre: subBox && recouvre(subBox) ? 1 : 0,
          coupe: tpx.x0 < mx || tpx.x1 > W - mx || tpx.y0 < my || tpx.y1 > H - my ? 1 : 0,
        };
      }
      window.__mesures.push({
        t,
        scene: stage.last?.setId || "",
        scene_idx: stage.last?.idx ?? null,
        plan_idx: stage.last?.pi ?? null,
        plan_count: stage.last?.count ?? null,
        plan_kind: stage.last?.kind || "",
        plan_focus: stage.last?.focus || "",
        titre: titreM,
        act: stage.last?.act || "",
        masques: stage.last?.masques || [],
        gabarit: stage.last?.gabarit || null,
        chevauche: stage.last?.chevauche ?? null,
        centre: stage.last?.centre ?? null,
        garde: stage.last?.garde || null,
        persos,
        objet: v?.objet || null,
        camera_dans_piece: v?.camera_dans_piece !== false,
        pct_hors_decor: v?.pct_hors_decor ?? 0,
        prop_dans_mur: v?.prop_dans_mur ?? 0,
        accessoires: v?.accessoires || [],
        repere_ascenseur_visible: v?.repere_ascenseur_visible ?? null,
        fov_camera: v?.fov_camera ?? null,
        inclinaison_camera_deg: v?.inclinaison_camera_deg ?? null,
        transition: v?.transition || "",
        portes_ouvertes: v?.portes_ouvertes ?? null,
        heros_z: v?.heros_z ?? null,
        heros_x: v?.heros_x ?? null,
        sec_z: v?.sec_z ?? null,
        sec_x: v?.sec_x ?? null,
        geste: v?.geste || stage.last?.geste || null,
        genres: v?.genres || null,
      });
    } catch (e) {
      if (!window.__mesureErreur) window.__mesureErreur = String(e?.message || e);
    }
  };

  const paint = (t) => {
    if (stage) {
      stage.draw(t);
      ctx.drawImage(stage.canvas, 0, 0, W, H);
      drawOverlay(ctx, W, H, style, video, timeline, settings, t);
      // Série 19 : planches = images réellement encodées, prises dans le rendu.
      {
        const cap = typeof window !== "undefined" ? ((window.__planchesV21 && Array.isArray(window.__planchesV21.temps)) ? window.__planchesV21 : (window.__planchesV20 || window.__planchesV19)) : null;
        if (cap && cap.next < cap.temps.length && t >= cap.temps[cap.next] - 1e-6) {
          try {
            const cc = document.createElement("canvas");
            cc.width = 540; cc.height = 960;
            const gg = cc.getContext("2d");
            gg.drawImage(canvas, 0, 0, 540, 960);
            cap.items.push({ t: cap.temps[cap.next], data: cc.toDataURL("image/jpeg", 0.85).split(",")[1] });
            cap.next++;
          } catch {}
        }
      }
      mesure(t);
      // Série 21 : planches automatiques d'un rendu a5_v3 : toutes les 3 s
      // (t = 1,5 ; 4,5 ; …) + 2 images par coupe (dernière image de l'ancien
      // plan, puis 0,3 s après le début du nouveau plan).
      try {
        const capA = typeof window !== "undefined" && window.__planchesV21 && !Array.isArray(window.__planchesV21.temps) ? window.__planchesV21 : null;
        if (capA && stage) {
          if (!capA.prevCanvas) {
            capA.prevCanvas = document.createElement("canvas");
            capA.prevCanvas.width = 540; capA.prevCanvas.height = 960;
            capA.prevCtx = capA.prevCanvas.getContext("2d");
            capA.next = 1.5;
            capA.lastKey = "";
            capA.afterT = null;
            capA.seenT = new Set();
          }
          const cleP = `${stage.last?.idx ?? ""}|${stage.last?.pi ?? ""}|${stage.last?.focus ?? ""}`;
          const snapA = (tt) => {
            const k = +tt.toFixed(2);
            if (capA.seenT.has(k)) return;
            capA.seenT.add(k);
            const cc = document.createElement("canvas");
            cc.width = 540; cc.height = 960;
            cc.getContext("2d").drawImage(canvas, 0, 0, 540, 960);
            capA.items.push({ t: k, data: cc.toDataURL("image/jpeg", 0.85).split(",")[1] });
          };
          while (capA.next <= t + 1e-6) { snapA(capA.next); capA.next += 3; }
          if (capA.lastKey && cleP !== capA.lastKey && capA.afterT == null) {
            const kk = +Math.max(0, t - 1 / fps).toFixed(2);
            if (!capA.seenT.has(kk)) {
              capA.seenT.add(kk);
              capA.items.push({ t: kk, data: capA.prevCanvas.toDataURL("image/jpeg", 0.85).split(",")[1] });
            }
            capA.afterT = +(t + 0.3).toFixed(2);
          }
          capA.lastKey = cleP;
          if (capA.afterT != null && t >= capA.afterT - 1e-6) { snapA(capA.afterT); capA.afterT = null; }
          capA.prevCtx.clearRect(0, 0, 540, 960);
          capA.prevCtx.drawImage(canvas, 0, 0, 540, 960);
        }
      } catch {}
    } else {
      drawFrame(ctx, W, H, style, video, timeline, settings, t);
    }
  };

  onProgress?.(0.12, "Rendu image par image…");
  let blob;
  try {
    blob = await encodeMp4({
      canvas,
      paint,
      duration: timeline.total,
      fps,
      bitrate,
      audio,
      onProgress: (p) =>
        onProgress?.(0.12 + 0.86 * p, "Rendu image par image… " + Math.min(99, Math.round(p * 100)) + " %"),
    });
    // couverture composée, à la fin du rendu (elle a besoin du décor en place)
    try {
      const cover = renderCover({ video, style, timeline, width: W, height: H });
      await new Promise((res) => cover.toBlob((b) => { if (b) onThumb?.(b); res(); }, "image/jpeg", 0.9));
    } catch (e) {
      console.warn("Couverture impossible :", e?.message);
    }
  } finally {
    stage?.dispose();
    canvas.remove();
  }
  onProgress?.(1, "Terminé");
  return { blob, ext: "mp4", durationMs: Math.round(timeline.total * 1000), mime: "video/mp4" };
}

export async function renderVideo({ video, style, settings, onProgress, onThumb }) {
  const W = Math.round(settings.render.width || 1080);
  const H = Math.round(settings.render.height || 1920);
  const fps = settings.render.fps || 30;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioCtx({ sampleRate: 44100 });

  onProgress?.(0.05, "Chargement de la voix…");
  const buffers = [];
  const rateVoix = Number(settings.voice?.speed || 1) || 1;
  if (video.voiceCache && video.voiceCache.audio) {
    // Voix en cache (un seul appel fournisseur, hors Git) : un audio entier et
    // les horodatages par mot. On découpe l'audio par scène et on garde les
    // vrais instants des mots (divisés par la vitesse de lecture).
    const vc = video.voiceCache;
    const entier = await toBuffer("/media/" + vc.audio, audioCtx);
    const sr = entier.sampleRate;
    (video.scenes || []).forEach((sc, i) => {
      const m = (vc.scenes || [])[i];
      if (!m || !(m.fin > m.debut)) { buffers.push(null); sc.motsVoix = null; return; }
      const a0 = Math.max(0, Math.floor(m.debut * sr));
      const b0 = Math.min(entier.length, Math.ceil(m.fin * sr));
      const len = Math.max(1, b0 - a0);
      const buf = new AudioBuffer({ length: len, numberOfChannels: entier.numberOfChannels, sampleRate: sr });
      for (let c = 0; c < entier.numberOfChannels; c++) buf.copyToChannel(entier.getChannelData(c).subarray(a0, a0 + len), c);
      buffers.push(buf);
      sc.motsVoix = (m.mots || []).map((w) => ({
        w: w.mot,
        start: Math.max(0, (w.debut - m.debut) / rateVoix),
        end: Math.max(0, (w.fin - m.debut) / rateVoix),
      }));
    });
  } else {
    for (const s of video.scenes) {
      if (s.motsVoix) delete s.motsVoix;
      if (s.audio) buffers.push(tightenSilence(trimSilence(await toBuffer("/media/" + s.audio, audioCtx))));
      else buffers.push(null);
    }
  }

  let music = null;
  if (settings.render.music && settings.render.musicFile) {
    try {
      music = await toBuffer(settings.render.musicFile, audioCtx);
    } catch {}
  }

  // Effets sonores : whoosh sur les coupes, frappe sur les chocs, tape-stop sur la fin.
  const sfxBuffers = {};
  const sfxVolume = settings.render.sfx === false ? 0 : Number(settings.render.sfxVolume ?? 0.45);
  if (sfxVolume > 0) {
    for (const name of Object.keys(SFX_DEFS)) {
      try {
        sfxBuffers[name] = await toBuffer(`/sfx/${name}.mp3`, audioCtx);
      } catch {}
    }
  }

  const rate = settings.voice?.speed || 1;
  const timeline = buildTimeline(video, buffers, rate, video.targetSeconds || 90);
  onProgress?.(0.1, "Préparation de la scène…");

  // Priorité au rendu image par image : fluide même sur un PC sans carte graphique.
  const bitrate = settings.render.bitrate || 8_000_000;
  if (await canEncodeMp4(W, H, fps, bitrate)) {
    try {
      return await renderVideoOffline({
        video, style, settings, onProgress, onThumb,
        buffers, music, sfxBuffers, timeline, rate, W, H, fps, bitrate,
      });
    } catch (e) {
      console.warn("Rendu hors temps réel impossible, repli temps réel :", e?.message);
    }
  }

  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error("Ce navigateur ne peut pas enregistrer de vidéo. Utilise Chrome ou Edge.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d", { alpha: false });

  if (!ctx) throw new Error("Canvas 2D indisponible");

  // Style « blocs » : vraie scène 3D (WebGL) rendue image par image, puis habillage 2D.
  let stage = null;
  if ((style.look || "toon") === "roblox") {
    try {
      stage = createStage3D(W, H, style, video, timeline);
    } catch (e) {
      console.warn("Scène 3D indisponible, repli sur le rendu 2D :", e?.message);
    }
  }
  const paint = (t) => {
    if (stage) {
      stage.draw(t);
      ctx.drawImage(stage.canvas, 0, 0, W, H);
      drawOverlay(ctx, W, H, style, video, timeline, settings, t);
    } else {
      drawFrame(ctx, W, H, style, video, timeline, settings, t);
    }
  };
  paint(0);

  const mime = pickMime();
  const stream = canvas.captureStream(fps);
  const dest = audioCtx.createMediaStreamDestination();
  const gain = audioCtx.createGain();
  gain.gain.value = 1;
  // Mesure sur les 17 exemples : ils sortent autour de -13 LUFS, nos rendus
  // étaient 3 à 4 dB en dessous. Gain de mastering + limiteur pour coller au niveau.
  const master = audioCtx.createGain();
  master.gain.value = 1.4; // +2,9 dB
  const limiter = audioCtx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  gain.connect(master).connect(limiter).connect(dest);

  for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);

  const rec = new MediaRecorder(stream, {
    mimeType: mime || undefined,
    videoBitsPerSecond: settings.render.bitrate || 8_000_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks = [];
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  const stopped = new Promise((resolve) => (rec.onstop = resolve));

  const thumbDone = { value: false };
  await audioCtx.resume();
  const startedAt = audioCtx.currentTime + 0.1;
  rec.start(120);

  const sources = [];
  timeline.scenes.forEach((scene, i) => {
    const buf = buffers[i];
    if (!buf) return;
    const s = audioCtx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = Math.max(0.5, rate);
    s.connect(gain);
    s.start(startedAt + scene.start);
    sources.push(s);
  });
  if (music) {
    const m = audioCtx.createBufferSource();
    m.buffer = music;
    m.loop = true;
    const mg = audioCtx.createGain();
    mg.gain.value = 0.15;
    m.connect(mg).connect(gain);
    m.start(startedAt);
    sources.push(m);
  }
  if (Object.keys(sfxBuffers).length) {
    const bus = audioCtx.createGain();
    bus.gain.value = sfxVolume;
    bus.connect(gain);
    for (const cue of sfxCues(timeline)) {
      const buf = sfxBuffers[cue.file];
      const def = SFX_DEFS[cue.file];
      if (!buf || !def) continue;
      const when = startedAt + Math.max(0, cue.t);
      const dur = Math.min(def.dur, Math.max(0.1, buf.duration - def.offset));
      // gain calculé pour atteindre le niveau visé, quel que soit le niveau du fichier
      const gain = def.level / Math.max(0.001, bufferPeak(buf) * sfxVolume);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(gain, when);
      g.gain.setValueAtTime(gain, when + Math.max(0.05, dur - 0.08));
      g.gain.linearRampToValueAtTime(0.0001, when + dur);
      g.connect(bus);
      const s = audioCtx.createBufferSource();
      s.buffer = buf;
      s.connect(g);
      s.start(when, def.offset, dur);
      sources.push(s);
    }
  }

  let lastDraw = performance.now();
  await new Promise((resolve, reject) => {
    let done = false;
    const stopTicker = createTicker(() => {
      if (done) return;
      const t = Math.max(0, audioCtx.currentTime - startedAt);
      lastDraw = performance.now();
      paint(Math.min(t, timeline.total));
      if (!thumbDone.value && t > 0.5) {
        thumbDone.value = true;
        try {
          canvas.toBlob((b) => b && onThumb?.(b), "image/jpeg", 0.82);
        } catch {}
      }
      onProgress?.(0.12 + 0.85 * Math.min(1, t / timeline.total), "Rendu " + Math.min(100, Math.round((t / timeline.total) * 100)) + " %");
      if (t >= timeline.total) {
        done = true;
        stopTicker();
        resolve();
      }
    }, fps);

    const watchdog = setInterval(() => {
      if (done) {
        clearInterval(watchdog);
        return;
      }
      if (performance.now() - lastDraw > 20000) {
        done = true;
        clearInterval(watchdog);
        stopTicker();
        reject(new Error("Rendu interrompu : garde l'onglet de l'app visible pendant le rendu."));
      }
    }, 1000);
  });

  await new Promise((r) => setTimeout(r, 180));
  try {
    rec.stop();
  } catch {}
  await Promise.race([stopped, new Promise((r) => setTimeout(r, 15000))]);
  for (const s of sources) {
    try {
      s.stop();
    } catch {}
  }
  try {
    const cover = renderCover({ video, style, timeline, width: W, height: H });
    await new Promise((res) => cover.toBlob((b) => { if (b) onThumb?.(b); res(); }, "image/jpeg", 0.9));
  } catch (e) {
    console.warn("Couverture impossible :", e?.message);
  }
  stream.getTracks().forEach((tr) => tr.stop());
  canvas.remove();
  stage?.dispose();
  await audioCtx.close();

  const blob = new Blob(chunks, { type: mime.split(";")[0] || "video/webm" });
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  onProgress?.(1, "Terminé");
  return { blob, ext, durationMs: Math.round(timeline.total * 1000), mime };
}

/** Décode les durées des MP3 de chaque scène (pour l'aperçu et les timings). */
export async function sceneDurations(video, rate = 1) {
  // Durées lues côté serveur (/api/media-durations), jamais devinées : le
  // navigateur n'arrive pas à décoder ces pistes MP3 et le repli affichait
  // 8 s par scène (143,91 s pour un MP4 de 95 s).
  const noms = video.scenes.filter((s) => s.audio).map((s) => s.audio);
  let mes = {};
  try {
    const r = await fetch("/api/media-durations?files=" + encodeURIComponent(noms.join(",")));
    if (r.ok) mes = await r.json();
  } catch {}
  return video.scenes.map((s) => {
    if (!s.audio) return 0; // durée inconnue (pas d'estimation)
    const d = Number(mes[s.audio] || 0);
    return d > 0 ? d / Math.max(0.5, rate) : 0;
  });
}
