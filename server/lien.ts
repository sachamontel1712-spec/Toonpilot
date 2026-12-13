/**
 * Le lien public, en un double-clic.
 *
 * 1. Vérifie (ou télécharge) cloudflared dans outils/cloudflared/.
 * 2. Démarre Montaj avec le code d'accès obligatoire.
 * 3. Ouvre un quick tunnel sans compte, récupère l'adresse https.
 * 4. Affiche le lien, le code à six chiffres, et l'avertissement.
 * 5. Ferme le tunnel et le serveur quand cette fenêtre se ferme.
 *
 * Aucun compte, aucun abonnement. Sans réseau, il le dit et ne fait rien.
 */
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUTILS = join(ROOT, "outils", "cloudflared");
const EXE = join(OUTILS, "cloudflared.exe");
// Le port de Montaj, jamais celui que le poste passe par hasard :
const PORT = Number(process.env.MONTAJ_PORT) || 4399;
const URL_OFFICIELLE = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
const TAILLE_MIN = 20 * 1024 * 1024;

const dire = (t = "") => console.log(t);
const trait = "=".repeat(64);

function arreter(raison: string, code = 1): never {
  dire("");
  dire("  " + raison);
  dire("");
  process.exit(code);
}

/** Télécharge cloudflared sur son adresse officielle, avec contrôle de taille. */
async function verifierCloudflared(): Promise<void> {
  if (existsSync(EXE)) {
    const taille = statSync(EXE).size;
    if (taille >= TAILLE_MIN) return;
    unlinkSync(EXE);
  }
  mkdirSync(OUTILS, { recursive: true });
  dire("  Téléchargement de cloudflared (une seule fois, environ 40 Mo)...");
  let reponse: Response;
  try {
    reponse = await fetch(URL_OFFICIELLE, { redirect: "follow" });
  } catch {
    arreter("Pas de réseau : cloudflared ne peut pas être téléchargé. Vérifie la connexion, puis réessaie.");
  }
  if (!reponse.ok) arreter(`Téléchargement refusé (${reponse.status}). Réessaie plus tard.`);
  const octets = new Uint8Array(await reponse.arrayBuffer());
  if (octets.length < TAILLE_MIN) arreter("Le fichier téléchargé est trop petit : il est incomplet. Rien n'a été installé.");
  await Bun.write(EXE, octets);
  dire(`  cloudflared prêt : ${Math.round(octets.length / 1024 / 1024)} Mo.`);
}

async function dejaOuvert(): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/entree`, { signal: AbortSignal.timeout(1200) });
    return r.ok;
  } catch {
    return false;
  }
}

/** Lit un flux ligne par ligne, et rend chaque ligne au fur et à mesure. */
async function lire(flux: ReadableStream<Uint8Array> | null, aChaqueLigne: (l: string) => void) {
  if (!flux) return;
  const lecteur = flux.getReader();
  const decodeur = new TextDecoder();
  let reste = "";
  while (true) {
    const { value, done } = await lecteur.read();
    if (done) break;
    reste += decodeur.decode(value, { stream: true });
    const lignes = reste.split(/\r?\n/);
    reste = lignes.pop() || "";
    for (const l of lignes) aChaqueLigne(l);
  }
  if (reste) aChaqueLigne(reste);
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

  await verifierCloudflared();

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
    lire(serveur.stdout, (l) => {
      const m = l.match(/CODE D'ACCES\s*:\s*(\d{6})/);
      if (m) {
        code = m[1];
        clearTimeout(delai);
        resolve();
      } else if (/Erreur|error/i.test(l)) {
        dire("  " + l.trim());
      }
    });
  });
  lire(serveur.stderr, (l) => {
    if (l.trim()) dire("  [serveur] " + l.trim());
  });
  await pret;
  if (!code) {
    tuerTout();
    arreter("Le serveur n'a pas démarré : aucun code d'accès reçu. Rien n'est exposé.");
  }

  // ---- le tunnel, sans compte ----
  dire("  Ouverture du tunnel...");
  const tunnel = Bun.spawn({
    cmd: [EXE, "tunnel", "--url", `http://127.0.0.1:${PORT}`, "--no-autoupdate"],
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  enfants.push(tunnel.pid);
  // Le serveur relit ce numéro : si cette fenêtre meurt d'un coup, il coupe
  // le tunnel avant de s'arrêter.
  try {
    writeFileSync(join(OUTILS, "tunnel.pid"), String(tunnel.pid), "utf8");
  } catch {}

  let adresse = "";
  const trouve = new Promise<void>((resolve) => {
    const delai = setTimeout(() => resolve(), 45000);
    const guetter = (l: string) => {
      const m = l.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !adresse) {
        adresse = m[0];
        clearTimeout(delai);
        resolve();
      }
    };
    lire(tunnel.stdout, guetter);
    lire(tunnel.stderr, guetter);
  });
  await trouve;
  if (!adresse) {
    tuerTout();
    arreter("Le tunnel n'a pas répondu. Rien n'est ouvert : ni lien, ni accès. Vérifie le réseau, puis réessaie.");
  }

  dire("");
  dire(trait);
  dire("  LIEN : " + adresse);
  dire("  CODE : " + code);
  dire("");
  dire("  Sur le téléphone : ouvre le lien, puis tape le code à six chiffres.");
  dire("  Session de deux heures. Trois codes faux bloquent une minute.");
  dire("");
  dire("  Ce lien est public : ferme cette fenêtre pour le couper.");
  dire("  N'ouvre pas ce lien depuis un autre réseau, et ne le partage pas.");
  dire(trait);
  dire("");
  dire("  Garde cette fenêtre ouverte pendant l'utilisation.");
  dire("  Fermer cette fenêtre arrête le tunnel et Montaj.");
  dire("");

  // La fenêtre reste ouverte tant que le serveur ou le tunnel vit.
  serveur.exited.then(() => {
    dire("  Le serveur s'est arrêté : on ferme le tunnel.");
    tuerTout();
    process.exit(0);
  });
  tunnel.exited.then(() => {
    dire("  Le tunnel s'est arrêté : on ferme le serveur.");
    tuerTout();
    process.exit(0);
  });
})();

