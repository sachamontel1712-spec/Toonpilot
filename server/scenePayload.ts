/**
 * La scène d'un script devient la scène d'une vidéo.
 *
 * Ce passage était fait à la main dans la route `/api/videos`, et il perdait
 * `temps`, `ton`, `fait` et `cause`. Résultat : la vidéo n'avait plus de
 * structure à vérifier, et le rapport par scène était vide. La conversion est
 * ici, seule, pour être testée sans lancer le serveur.
 */
export type SceneLike = {
  narration?: string;
  text?: string;
  emoji?: string;
  mood?: string;
  temps?: string;
  ton?: string;
  fait?: string;
  cause?: string;
};

export type SceneForVideo = {
  narration: string;
  text: string;
  emoji: string;
  mood: string;
  temps?: string;
  ton?: string;
  fait?: string;
  cause?: string;
};

export function sceneForVideo(s: SceneLike | null | undefined, style: { emoji?: string }): SceneForVideo {
  const short = (v: unknown) => (v ? String(v) : undefined);
  return {
    narration: String(s?.narration || "").trim(),
    text: String(s?.text || "").trim(),
    emoji: String(s?.emoji || style?.emoji || ""),
    mood: String(s?.mood || "neutral"),
    temps: short(s?.temps),
    ton: short(s?.ton),
    fait: short(s?.fait),
    cause: short(s?.cause),
  };
}
