import { describe, expect, it } from "bun:test";
import { nomsNommes } from "../smallScript";

const distribution = {
  heros: { nom: "Léo" },
  secondaire: { nom: "Sara" },
  central: { nom: "Marc" },
};

describe("deux noms au maximum par scène", () => {
  it("trois prénoms cités : la scène est refusée", () => {
    expect(nomsNommes("Léo parle à Sara, puis Marc arrive.", distribution)).toHaveLength(3);
  });

  it("deux prénoms cités : la scène est acceptée", () => {
    expect(nomsNommes("Léo parle à Sara devant la porte.", distribution)).toHaveLength(2);
  });

  it("aucun prénom : accepté quand le plan dit qui agit", () => {
    expect(nomsNommes("Le couloir reste sombre.", distribution)).toHaveLength(0);
  });

  it("un prénom inclus dans un autre mot ne compte pas", () => {
    expect(nomsNommes("Marcher dans le couloir.", distribution)).toHaveLength(0);
    expect(nomsNommes("Léonie arrive.", distribution)).toHaveLength(0);
  });
});
