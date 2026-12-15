/**
 * Cache de voix hors Git (data/media/voixcache_<cle>.mp3 + .json).
 * Une entrée = l'audio d'un texte entier + les horodatages par mot dérivés de
 * l'alignement par caractère du fournisseur + le découpage par scène.
 * Le rendu relit ce cache : aucun nouvel appel au fournisseur.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type MotHorodate = { mot: string; debut: number; fin: number };
export type SceneHorodatee = { idx: number; debut: number; fin: number; mots: MotHorodate[] };
export type MetaVoix = {
  version: 1;
  cle: string;
  voix: string;
  modele: string;
  caracteres: number;
  duree: number;
  audio: string;
  cree: string;
  mots: MotHorodate[];
  scenes: SceneHorodatee[];
};

/** Le texte lu par la voix : les narrations des scènes, séparées par une espace. */
export function texteDeScenes(scenes: { narration?: string }[]): string {
  return scenes
    .map((s) => String(s.narration || "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
}

export function compteCaracteres(texte: string): number {
  return String(texte || "").length;
}

/** Clé stable : même texte + même voix + même modèle = même entrée de cache. */
export function cleCache(texte: string, voix: string, modele: string): string {
  return createHash("sha256").update(["v1", voix, modele, texte].join("\u0000")).digest("hex").slice(0, 24);
}

export function nomsCache(cle: string): { audio: string; meta: string } {
  return { audio: `voixcache_${cle}.mp3`, meta: `voixcache_${cle}.json` };
}

export function lireCacheVoix(cle: string, dir: string): { audio: Uint8Array; meta: MetaVoix } | null {
  const n = nomsCache(cle);
  const pm = join(dir, n.meta);
  const pa = join(dir, n.audio);
  if (!existsSync(pm) || !existsSync(pa)) return null;
  try {
    const meta = JSON.parse(readFileSync(pm, "utf8")) as MetaVoix;
    if (!meta || meta.cle !== cle || !Array.isArray(meta.mots) || !Array.isArray(meta.scenes)) return null;
    return { audio: new Uint8Array(readFileSync(pa)), meta };
  } catch {
    return null;
  }
}

export function ecrireCacheVoix(cle: string, dir: string, audio: Uint8Array, meta: Omit<MetaVoix, "cle" | "audio">): MetaVoix {
  mkdirSync(dir, { recursive: true });
  const n = nomsCache(cle);
  const complet: MetaVoix = { ...meta, version: 1, cle, audio: n.audio };
  writeFileSync(join(dir, n.audio), audio);
  writeFileSync(join(dir, n.meta), JSON.stringify(complet));
  return complet;
}

export type Alignement = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};

/** Horodatages par mot : on regroupe les caractères alignés jusqu'à l'espace. */
export function motsDepuisAlignement(al: Alignement): MotHorodate[] {
  const mots: MotHorodate[] = [];
  const ch = al?.characters || [];
  const st = al?.character_start_times_seconds || [];
  const en = al?.character_end_times_seconds || [];
  let cur = "";
  let debut = 0;
  let fin = 0;
  const pousser = () => {
    if (cur.trim()) mots.push({ mot: cur.trim(), debut: +debut.toFixed(4), fin: +fin.toFixed(4) });
    cur = "";
  };
  for (let i = 0; i < ch.length; i++) {
    const c = String(ch[i] ?? "");
    if (/\s/.test(c)) {
      pousser();
      continue;
    }
    if (!cur) debut = Number(st[i] || 0);
    fin = Number(en[i] || st[i] || 0);
    cur += c;
  }
  pousser();
  return mots;
}

const MARGE_AVANT = 0.02;
const MARGE_APRES = 0.12;

/**
 * Découpe les mots horodatés par scène. La borne de chaque scène suit le
 * nombre de mots de sa narration (repli : répartition au prorata des mots).
 */
export function scenesHorodatees(
  narrations: string[],
  mots: MotHorodate[],
  duree: number,
): SceneHorodatee[] {
  const n = narrations.length;
  const compte = narrations.map((t) => String(t || "").trim().split(/\s+/).filter(Boolean).length);
  const total = compte.reduce((a, b) => a + b, 0) || 1;
  const out: SceneHorodatee[] = [];
  let pos = 0;
  const tranches: { i: number; a: number; b: number }[] = [];
  if (mots.length === total) {
    for (let i = 0; i < n; i++) {
      tranches.push({ i, a: pos, b: pos + compte[i] });
      pos += compte[i];
    }
  } else {
    // repli : répartition proportionnelle
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.round((acc / total) * mots.length);
      acc += compte[i];
      const b = Math.round((acc / total) * mots.length);
      tranches.push({ i, a, b });
    }
  }
  for (const tr of tranches) {
    const ms = mots.slice(tr.a, tr.b);
    if (!ms.length) {
      out.push({ idx: tr.i, debut: 0, fin: 0, mots: [] });
      continue;
    }
    const d0 = ms[0].debut;
    const f0 = ms[ms.length - 1].fin;
    out.push({
      idx: tr.i,
      debut: +Math.max(0, d0 - MARGE_AVANT).toFixed(4),
      fin: +Math.min(duree, f0 + MARGE_APRES).toFixed(4),
      mots: ms,
    });
  }
  // une scène ne déborde pas sur la suivante
  for (let i = 0; i + 1 < out.length; i++) {
    const suiv = out[i + 1];
    if (suiv.mots.length && out[i].fin > suiv.debut) out[i].fin = +Math.max(out[i].debut + 0.05, suiv.debut - 0.005).toFixed(4);
  }
  return out;
}

/** Ce que le rendu (page /js/render.js) attend dans video.voiceCache. */
export function voiceCacheDeMeta(meta: MetaVoix): any {
  return { audio: meta.audio, duree: meta.duree, scenes: meta.scenes };
}
