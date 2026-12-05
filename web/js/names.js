/**
 * Générateur de noms de chaîne.
 * Des noms courts, français, dans l'esprit des histoires animées : un lieu, une
 * heure, un mot étrange — jamais de marque ni de « TV ».
 */

const LIEUX = ["Minuit", "Ombre", "Secret", "Vertige", "Écho", "Brouillard", "Silence", "Cendre", "Mirage", "Frisson", "Aurore", "Tempête", "Veille", "Complot", "Mystère", "Nuit"];
const COLLECTIFS = ["Histoires", "Contes", "Récits", "Nuits", "Rues", "Villes", "Mondes", "Secrets", "Voix", "Légendes", "Chroniques"];
const COMPLEMENTS = [
  "de minuit",
  "du quartier",
  "des toits",
  "sans fin",
  "du grenier",
  "d'en face",
  "sous la pluie",
  "après l'école",
  "du troisième étage",
  "de la vieille ville",
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function compose() {
  const a = pick(LIEUX);
  const c = pick(COLLECTIFS);
  const d = pick(COMPLEMENTS);
  switch (Math.floor(Math.random() * 5)) {
    case 0:
      return `${c} ${d}`;
    case 1:
      // « Récits de Écho » ne se dit pas : élision devant une voyelle.
      return /^[aeiouyàâäéèêëîïôöûüh]/i.test(a) ? `${c} d'${a}` : `${c} de ${a}`;
    case 2:
      return `Studio ${a}`;
    case 3:
      return `${a} ${d}`;
    default:
      return `Les ${c} ${d}`;
  }
}

/**
 * Propose `n` noms uniques, sans répéter `avoid` (le nom déjà dans le champ).
 * Chaque appel mélange les listes : deux clics ne donnent pas la même chose.
 */
export function channelIdeas(n = 4, avoid = "") {
  const out = [];
  const skip = String(avoid || "").trim().toLowerCase();
  let guard = 0;
  while (out.length < n && guard++ < 120) {
    const raw = compose().replace(/\s+/g, " ").trim();
    const name = raw.charAt(0).toUpperCase() + raw.slice(1);
    if (name.toLowerCase() === skip) continue;
    if (out.some((x) => x.toLowerCase() === name.toLowerCase())) continue;
    out.push(name);
  }
  return out;
}
