/**
 * L'écran d'entrée : un champ à six chiffres, rien d'autre.
 * La page est autonome (styles et script dans le fichier) : elle s'affiche
 * avant toute session, donc elle ne peut pas charger les fichiers de l'app.
 * Elle reprend les cinq couleurs et les deux modes.
 */
export const PAGE_ENTREE = `<!doctype html>
<html lang="fr" data-theme="clair">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Montaj — code d'accès</title>
<link rel="icon" href="data:," />
<script>
  try {
    var t = localStorage.getItem("autotoons.theme");
    if (t === "nuit") t = "sombre";
    if (t === "noir") t = "clair";
    if (t === "clair" || t === "sombre") document.documentElement.dataset.theme = t;
  } catch (e) {}
</script>
<style>
  :root {
    --c1:#F5F1E8; --c2:#C8A96A; --c3:#3A3A3A; --c4:#1E1E1E; --c5:#121212;
    --acc-deep:#856427; --bg:var(--c1); --panel:#FFFDF8; --text:var(--c4);
    --muted:var(--c3); --line:color-mix(in srgb,var(--c3) 16%,transparent);
    --line-fort:color-mix(in srgb,var(--c3) 32%,transparent);
    --acc:var(--c2); --on-acc:var(--c4); --acc-soft:color-mix(in srgb,var(--c2) 24%,transparent);
  }
  :root[data-theme="sombre"] {
    --bg:var(--c5); --panel:var(--c4); --text:var(--c1);
    --muted:color-mix(in srgb,var(--c1) 68%,var(--c3));
    --line:color-mix(in srgb,var(--c1) 14%,transparent);
    --line-fort:color-mix(in srgb,var(--c1) 30%,transparent);
    --on-acc:var(--c5); --acc-soft:color-mix(in srgb,var(--c2) 20%,transparent);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; background: var(--bg); color: var(--text);
    font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif;
    display: grid; place-items: center; padding: 24px;
  }
  .boite {
    width: 100%; max-width: 380px; background: var(--panel);
    border: 1px solid var(--line); border-radius: 22px; padding: 22px;
    display: flex; flex-direction: column; gap: 14px;
  }
  .titre { font-family: Georgia, Cambria, "Times New Roman", serif; font-weight: 500; font-size: 30px; line-height: 1.1; letter-spacing: -0.02em; margin: 0; }
  .sous { font-size: 13.5px; color: var(--muted); }
  .champ {
    width: 100%; min-height: 56px; font-size: 26px; letter-spacing: 0.35em;
    text-align: center; font-family: Consolas, monospace;
    color: var(--text); background: var(--bg); border: 1px solid var(--line-fort);
    border-radius: 14px; padding: 10px 12px; outline: none;
  }
  .champ:focus { border-color: var(--acc); box-shadow: 0 0 0 3px var(--acc-soft); }
  .bouton {
    min-height: 44px; border-radius: 999px; border: 1px solid var(--acc);
    background: var(--acc); color: var(--on-acc); font-weight: 700; font-size: 14px;
    cursor: pointer; padding: 0 16px;
  }
  .bouton:disabled { opacity: 0.6; cursor: default; }
  .erreur { font-size: 13px; color: var(--text); background: var(--acc-soft); border-radius: 12px; padding: 10px 12px; display: none; }
  .erreur.on { display: block; }
  .pied { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .mode { background: none; border: 1px solid var(--line); color: var(--muted); border-radius: 999px; min-height: 36px; padding: 0 12px; font-size: 12px; cursor: pointer; }
  .petit { font-size: 12px; color: var(--muted); }
</style>
</head>
<body>
  <form class="boite" id="forme">
    <h1 class="titre">Code d'accès</h1>
    <div class="sous">Tape les six chiffres affichés dans la fenêtre Montaj sur le PC.</div>
    <input class="champ" id="code" name="code" inputmode="numeric" autocomplete="one-time-code"
      maxlength="6" pattern="[0-9]{6}" placeholder="000000" aria-label="Code à six chiffres" />
    <div class="erreur" id="erreur"></div>
    <button class="bouton" id="valider" type="submit">Entrer</button>
    <div class="pied">
      <span class="petit">Session de deux heures.</span>
      <button class="mode" id="mode" type="button">Sombre</button>
    </div>
  </form>
<script>
  var champ = document.getElementById("code");
  var bouton = document.getElementById("valider");
  var erreur = document.getElementById("erreur");
  var mode = document.getElementById("mode");

  function majMode() {
    var sombre = document.documentElement.dataset.theme === "sombre";
    mode.textContent = sombre ? "Clair" : "Sombre";
  }
  majMode();
  mode.onclick = function () {
    var sombre = document.documentElement.dataset.theme === "sombre";
    document.documentElement.dataset.theme = sombre ? "clair" : "sombre";
    try { localStorage.setItem("autotoons.theme", sombre ? "clair" : "sombre"); } catch (e) {}
    majMode();
  };

  champ.addEventListener("input", function () {
    champ.value = champ.value.replace(/[^0-9]/g, "").slice(0, 6);
    erreur.classList.remove("on");
  });

  document.getElementById("forme").onsubmit = async function (e) {
    e.preventDefault();
    var code = champ.value.trim();
    if (code.length !== 6) {
      erreur.textContent = "Le code fait six chiffres.";
      erreur.classList.add("on");
      return;
    }
    bouton.disabled = true;
    try {
      var r = await fetch("/api/entree", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code })
      });
      var data = await r.json().catch(function () { return {}; });
      if (r.ok && data.ok) {
        location.href = "/";
        return;
      }
      erreur.textContent = data.erreur || "Code refusé.";
      erreur.classList.add("on");
      champ.select();
    } catch (err) {
      erreur.textContent = "Le PC ne répond pas. Vérifie que la fenêtre Montaj est ouverte.";
      erreur.classList.add("on");
    } finally {
      bouton.disabled = false;
    }
  };
</script>
</body>
</html>`;
