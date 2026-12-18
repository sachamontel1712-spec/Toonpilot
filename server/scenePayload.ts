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
  /** Décor imposé par le plan : identifiant du moteur 3D. */
  lieu?: string;
  /** aube, jour, soir ou nuit. */
  heure?: string;
  /** Objet nommé dans la scène (velo, lettre…). */
  objet?: string;
  /** Qui agit : revenant, heros ou tous. */
  qui?: string;
  /** Le geste visible de la scène : reparer, pousser, frapper, rouler… */
  action?: string;
  /** Titre court de la scène ([TITRE], 4 mots max). */
  titre?: string;
  /** Dernière scène : image de fin. */
  fin?: boolean;
  /** Série 28 : type de plan du beat (action, foule, insert, reaction, face). */
  planType?: string;
  /** Nombre de figurants d'un plan foule (5 à 12). */
  figurants?: number;
  /** Verbe d'origine en cas de repli « marcher + geste de bras ». */
  actionSource?: string;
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
  lieu?: string;
  heure?: string;
  objet?: string;
  qui?: string;
  action?: string;
  titre?: string;
  fin?: boolean;
  planType?: string;
  figurants?: number;
  actionSource?: string;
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
    // Sans ces champs, le rendu ne sait ni le décor, ni l'heure, ni l'objet :
    // il retombait sur les mots de la phrase, d'où un café à la place d'un
    // atelier et un ciel de jour à deux heures du matin.
    lieu: short(s?.lieu),
    heure: short(s?.heure),
    objet: short(s?.objet),
    qui: short(s?.qui),
    // Le geste part au rendu : c'est lui qui fait bouger les personnages.
    action: short(s?.action),
    // Série 22 : le titre court de la scène part au rendu (gros titre à l'écran).
    titre: short(s?.titre),
    fin: s?.fin === true ? true : undefined,
    // Série 28 : un beat = un plan (type de plan et figurants).
    planType: short(s?.planType),
    figurants: Number.isFinite(Number(s?.figurants)) && Number(s?.figurants) > 0 ? Number(s?.figurants) : undefined,
    actionSource: short(s?.actionSource),
  };
}
