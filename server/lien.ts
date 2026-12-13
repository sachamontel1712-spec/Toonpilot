/**
 * Le lien public, en un double-clic (secours de la carte des réglages).
 *
 * 1. Démarre Montaj avec le code d'accès obligatoire.
 * 2. Ouvre le tunnel cloudflared, avec le module partagé (server/tunnel.ts).
 * 3. Annonce l'adresse à l'app, pour que la carte « Accès par lien » la montre.
 * 4. Affiche le lien, le code à six chiffres, et l'avertissement.
 * 5. Ferme le tunnel et le serveur quand cette fenêtre se ferme.
 *
 * Aucun compte, aucun abonnement. Sans réseau, il le dit et ne fait rien.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lancerCloudflared, telechargerCloudflared } from "./tunnel";

const ROOT = join(import.meta.dir, "..");
const OUTILS = join(ROOT, "outils", "cloudflared");
// Le port de Montaj, jamais celui que le poste passe par hasard :
const PORT = Number(process.env.MONTAJ_PORT) || 4399;

const dire = (t = "") => console.log(t);
const trait = "=".repeat(64);

/** Les lignes d'un flux, sans dépendre du style de fin de ligne. */
function decouper(reste: string): string[] {
  return reste.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
}

function arreter(raison: string, code = 1): never {
  dire("");
  dire("  " + raison);
  dire("");
  process.exit(code);
}

async function dejaOuvert(): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/entree`, { signal: AbortSignal.timeout(1200) });
    return r.ok;
  } catch {
    return false;
  }
}

async function annoncer(adresse: string, pid: number): Promise<void> {
  try {
    await fetch(`http://127.0.0.1:${PORT}/api/lien/adopter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adresse, pid }),
    });
  } catch {}
}

const enfants: number[] = [];
function tuerTout() {
  for (const pid of enfants) {
    try {
      Bun.spawnSync({ cmd: ["taskkill", "/PID", String(pid), "/T", "/F"], stdout: "ignore", stderr: "ignore" });
    } catch {}
  }
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    tuerTout();
    process.exit(0);
  });
}
process.on("exit", tuerTout);

(async () => {
  dire("");
  dire(trait);
  dire("  MONTAJ PAR UN LIEN PUBLIC");
  dire(trait);

  if (await dejaOuvert()) {
    arreter(`Le port ${PORT} répond déjà : une autre fenêtre Montaj est ouverte. Ferme-la, puis recommence.`);
  }

  // ---- le serveur, avec le code d'accès obligatoire ----
  let code = "";
  const serveur = Bun.spawn({
    cmd: [process.execPath, "run", "server/index.ts"],
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), MONTAJ_LAN: "1", MONTAJ_LIEN: "1", MONTAJ_PARENT_PID: String(process.pid) },
    stdout: "pipe",
    stderr: "pipe",
  });
  enfants.push(serveur.pid);

  const pret = new Promise<void>((resolve) => {
    const delai = setTimeout(() => resolve(), 25000);
    const lecteur = (serveur.stdout as ReadableStream<Uint8Array>).getReader();
    const decodeur = new TextDecoder();
    let reste = "";
    const pomper = async () => {
      while (true) {
        const { value, done } = await lecteur.read();
        if (done) return;
        reste += decodeur.decode(value, { stream: true });
        const lignes = decouper(reste);
        reste = lignes.pop() || "";
        for (const l of lignes) {
          const m = l.match(/CODE D'ACCES\s*:\s*(\d{6})/);
          if (m) {
            code = m[1];
            clearTimeout(delai);
            resolve();
          }
        }
      }
    };
    pomper();
  });

  if (serveur.stderr) {
    (async () => {
      const lecteur = (serveur.stderr as ReadableStream<Uint8Array>).getReader();
      const decodeur = new TextDecoder();
      let reste = "";
      while (true) {
        const { value, done } = await lecteur.read();
        if (done) break;
        reste += decodeur.decode(value, { stream: true });
        const lignes = decouper(reste);
        reste = lignes.pop() || "";
        for (const l of lignes) if (l.trim()) dire("  [serveur] " + l.trim());
      }
    })();
  }

  await pret;
  if (!code) {
    tuerTout();
    arreter("Le serveur n'a pas démarré : aucun code d'accès reçu. Rien n'est exposé.");
  }

  // ---- le tunnel, sans compte ----
  dire("  Ouverture du tunnel...");
  try {
    await telechargerCloudflared();
  } catch {
    tuerTout();
    arreter("Pas de réseau : le tunnel ne peut pas être préparé. Vérifie la connexion, puis réessaie.");
  }

  let adresse = "";
  let pidTunnel = 0;
  try {
    const lance = await lancerCloudflared(PORT);
    adresse = lance.adresse;
    try {
      pidTunnel = Number(readFileSync(join(OUTILS, "tunnel.pid"), "utf8")) || 0;
    } catch {}
    if (pidTunnel) enfants.push(pidTunnel);
  } catch {
    tuerTout();
    arreter("Le tunnel n'a pas répondu. Rien n'est ouvert : ni lien, ni accès. Vérifie le réseau, puis réessaie.");
  }

  // L'app montre le même lien, et peut le couper.
  await annoncer(adresse, pidTunnel);

  dire("");
  dire(trait);
  dire("  LIEN : " + adresse);
  dire("  CODE : " + code);
  dire("");
  dire(`  Sur ce PC, utilise cette adresse : http://127.0.0.1:${PORT}`);
  dire("  Sur ce PC, pas besoin du code.");
  dire("  Sur le téléphone : ouvre le lien, puis tape le code à six chiffres.");
  dire("  Session de deux heures. Trois codes faux bloquent une minute.");
  dire("");
  dire("  Ce lien est public : ferme cette fenêtre pour le couper.");
  dire("  N'ouvre pas ce lien depuis un autre réseau, et ne le partage pas.");
  dire(trait);
  dire("");
  dire("  Garde cette fenêtre ouverte pendant l'utilisation.");
  dire("  Fermer cette fenêtre arrête le tunnel et Montaj.");
  dire("  Le même lien se commande aussi dans les réglages de Montaj.");
  dire("");

  // La fenêtre reste ouverte tant que le serveur vit.
  serveur.exited.then(() => {
    dire("  Le serveur s'est arrêté : on ferme le tunnel.");
    tuerTout();
    process.exit(0);
  });
})();
