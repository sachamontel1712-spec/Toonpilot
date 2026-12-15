import { describe, expect, test } from "bun:test";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseImportedScript } from "../importScript";
import { cleCache, compteCaracteres, ecrireCacheVoix, lireCacheVoix, motsDepuisAlignement, nomsCache, scenesHorodatees, texteDeScenes } from "../voiceCache";
import { fournisseurVoix, listeVoixEleven, synthElevenLabsTimestamps } from "../tts";

function align(txt: string) {
  const characters = txt.split("");
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => +(i * 0.1).toFixed(2)),
    character_end_times_seconds: characters.map((_, i) => +((i + 1) * 0.1).toFixed(2)),
  };
}

describe("histoires 17 : voix ElevenLabs en cache (fournisseur factice)", () => {
  const script = parseImportedScript(readFileSync("C:/Montaj/livrables/test_ab/A5_v3.txt", "utf8"));
  const texte = texteDeScenes(script.scenes);

  test("caractères exacts du texte A5_v3 : 2 228 (≤ 3 000)", () => {
    expect(script.scenes.length).toBe(18);
    expect(compteCaracteres(texte)).toBe(2228);
    expect(compteCaracteres(texte)).toBeLessThanOrEqual(3000);
  });

  test("horodatages par mot dérivés de l'alignement par caractère", () => {
    const m = motsDepuisAlignement(align("Bonjour tout le monde"));
    expect(m.map((x) => x.mot)).toEqual(["Bonjour", "tout", "le", "monde"]);
    expect(m[0].debut).toBe(0);
    expect(m[0].fin).toBe(0.7);
    expect(m[3].debut).toBe(1.6);
    expect(m[3].fin).toBe(2.1);
  });

  test("cache hors Git : écriture puis lecture, audio + mots + scènes", () => {
    const dir = mkdtempSync(join(tmpdir(), "voixcache-"));
    const narrations = ["Bonjour tout le monde", "Au revoir"];
    const t = texteDeScenes(narrations.map((narration) => ({ narration })));
    const cle = cleCache(t, "voix-test", "modele-test");
    expect(cle).toHaveLength(24);
    const noms = nomsCache(cle);
    expect(noms.audio).toBe(`voixcache_${cle}.mp3`);
    expect(noms.meta).toBe(`voixcache_${cle}.json`);
    const audio = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const mots = motsDepuisAlignement(align(t));
    expect(mots.length).toBe(6);
    const duree = 3.2;
    const scenes = scenesHorodatees(narrations, mots, duree);
    expect(scenes.length).toBe(2);
    expect(scenes[0].mots.length).toBe(4);
    expect(scenes[1].mots.length).toBe(2);
    expect(scenes[1].mots[0].mot).toBe("Au");
    expect(scenes[0].debut).toBeGreaterThanOrEqual(0);
    expect(scenes[0].fin).toBeLessThanOrEqual(scenes[1].debut);
    ecrireCacheVoix(cle, dir, audio, { voix: "voix-test", modele: "modele-test", caracteres: t.length, duree, cree: "2026-12-16T00:00:00.000Z", mots, scenes });
    const lu = lireCacheVoix(cle, dir)!;
    expect(lu).not.toBeNull();
    expect(Array.from(lu.audio)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(lu.meta.mots.length).toBe(6);
    expect(lu.meta.scenes[1].mots[0].mot).toBe("Au");
    expect(lu.meta.audio).toBe(noms.audio);
    expect(lireCacheVoix("autre-cle", dir)).toBeNull();
  });

  test("fournisseur interchangeable : ElevenLabs si voix + clé, Edge en repli", () => {
    expect(fournisseurVoix({ voice: { voiceId: "eleven-npcz", elevenKey: "k" } })).toBe("eleven");
    expect(fournisseurVoix({ voice: { voiceId: "eleven-npcz" } })).toBe("edge");
    expect(fournisseurVoix({ voice: { voiceId: "fr-homme", elevenKey: "k" } })).toBe("edge");
  });

  test("fournisseur factice : 1 requête /with-timestamps, clé en en-tête, corps par défaut", async () => {
    const appels: any[] = [];
    const fake: any = async (url: string, init: any) => {
      appels.push({ url, init });
      return new Response(JSON.stringify({ audio_base64: Buffer.from([9, 8, 7]).toString("base64"), alignment: align("Bonjour tout le monde") }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const r = await synthElevenLabsTimestamps("Bonjour tout le monde", "cle-test", "voix-test", "eleven_flash_v2_5", fake);
    expect(appels.length).toBe(1);
    expect(appels[0].url).toBe("https://api.elevenlabs.io/v1/text-to-speech/voix-test/with-timestamps");
    expect(appels[0].init.headers["xi-api-key"]).toBe("cle-test");
    const body = JSON.parse(appels[0].init.body);
    expect(body.text).toBe("Bonjour tout le monde");
    expect(body.model_id).toBe("eleven_flash_v2_5");
    expect(body.voice_settings).toBeUndefined();
    expect(Array.from(r.audio)).toEqual([9, 8, 7]);
    expect(motsDepuisAlignement(r.alignment).map((m) => m.mot)).toEqual(["Bonjour", "tout", "le", "monde"]);
  });

  test("réponse sans horodatages ou erreur : refus, message sans la clé", async () => {
    const sansAl: any = async () => new Response(JSON.stringify({ audio_base64: "AAA" }), { status: 200 });
    await expect(synthElevenLabsTimestamps("x", "cle-secrete", "v", "m", sansAl)).rejects.toThrow(/horodatages/);
    const err: any = async () => new Response("invalid api key cle-secrete", { status: 401 });
    let msg = "";
    try { await synthElevenLabsTimestamps("x", "cle-secrete", "v", "m", err); } catch (e: any) { msg = String(e.message); }
    expect(msg).toContain("ElevenLabs 401");
    expect(msg).not.toContain("cle-secrete");
    let msg2 = "";
    try { await listeVoixEleven("cle-secrete", err); } catch (e: any) { msg2 = String(e.message); }
    expect(msg2).toContain("ElevenLabs 401");
    expect(msg2).not.toContain("cle-secrete");
  });

  test("liste des voix (factice)", async () => {
    const fake: any = async () => new Response(JSON.stringify({ voices: [{ voice_id: "a", name: "Voix A", category: "premade", labels: { language: "fr", gender: "male" } }] }), { status: 200 });
    const l = await listeVoixEleven("cle", fake);
    expect(l.length).toBe(1);
    expect(l[0].voice_id).toBe("a");
    expect(l[0].labels?.language).toBe("fr");
  });
});
