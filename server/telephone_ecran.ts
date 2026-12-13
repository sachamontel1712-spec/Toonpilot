/**
 * Affiche l'adresse à taper sur le téléphone, après avoir vérifié que le
 * serveur écoute vraiment. Lance par lancer-telephone.cmd.
 */
import { networkInterfaces } from "node:os";
import { spawnSync } from "node:child_process";
import { choisirAdresse, messageEcoute, commandePareFeu, PORT_DEFAUT } from "./telephone";

const PORT = Number(process.env.PORT) || PORT_DEFAUT;

const repond = async (url: string, ms = 1500): Promise<boolean> => {
  // Un serveur en cours de démarrage refuse la connexion : on réessaie.
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    return r.ok;
  } catch {
    return false;
  }
};

// Le serveur vient de démarrer : on lui laisse jusqu'à 20 secondes.
let local = false;
for (let i = 0; i < 20 && !local; i++) {
  local = await repond(`http://127.0.0.1:${PORT}/api/health`, 800);
  if (!local) await new Promise((r) => setTimeout(r, 1000));
}
let ouvert = false;
if (local) {
  try {
    const j = await (await fetch(`http://127.0.0.1:${PORT}/api/clients`, { signal: AbortSignal.timeout(2000) })).json();
    ouvert = !!j?.lan?.enabled;
  } catch {}
}

const adresse = choisirAdresse(networkInterfaces() as any);
const reseau = adresse ? await repond(`http://${adresse}:${PORT}/api/health`, 2500) : false;

// La règle de pare-feu se lit sans droits : la poser, non.
let regle: boolean | null = null;
try {
  const r = spawnSync("netsh", ["advfirewall", "firewall", "show", "rule", `name=Montaj ${PORT}`], {
    encoding: "utf8",
    timeout: 4000,
  });
  const texte = `${r.stdout || ""}${r.stderr || ""}`;
  if (/Aucune r.gle|No rules match|not exist|introuvable/i.test(texte)) regle = false;
  else if (/Montaj/.test(texte) && r.status === 0) regle = true;
} catch {}

const m = messageEcoute({ local, ouvert, adresse, reseau, regle, port: PORT });

const trait = "=".repeat(58);
console.log("");
console.log(trait);
console.log("  MONTAJ SUR LE TÉLÉPHONE");
console.log(trait);
for (const l of m.lignes) console.log("  " + l);
console.log(trait);
if (m.bloque) {
  console.log("  Commande de pare-feu, si besoin, en administrateur :");
  console.log("  " + commandePareFeu(PORT));
  console.log(trait);
}
console.log("");
process.exit(m.bloque ? 1 : 0);
