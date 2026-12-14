import { api } from "../api.js";
import { esc, toast, modal } from "../ui.js";
import { channelIdeas } from "../names.js";

export default {
  async mount(root, ctx) {
    const s = ctx.state;
    const st = s.settings;
    const { tracks } = await api("/api/music").catch(() => ({ tracks: [] }));
    // Secours local : une base ancienne n'a pas encore ces champs, on part des
    // valeurs par défaut du serveur pour ne rien casser.
    const fb = st.llm.fallback || { enabled: false, url: "http://127.0.0.1:11434", model: "qwen2.5:3b" };
    // Fournisseur compatible OpenAI : la clé ne sort jamais du serveur en clair.
    // On lit seulement si une clé existe (« [masqué] ») et l'input reste vide.
    const compat = st.llm.compat || { baseUrl: "", model: "" };
    // Le serveur ne renvoie jamais la clé, seulement « configurée ».
    const cles = s.cles || {};
    const aUneCle = (nom) => cles[nom] === true;
    const compatHasKey = aUneCle("llm.compat.apiKey");
    const llmHasKey = aUneCle("llm.apiKey");
    const elevenHasKey = aUneCle("voice.elevenKey");
    const youtubeHasKey = aUneCle("analyze.youtubeApiKey");
    const youtubeSecretHasKey = aUneCle("publish.youtube.clientSecret");
    // Budget total d'une création : une base ancienne n'a pas ce champ, on
    // part du défaut du serveur (150 s) pour ne pas afficher « NaN ».
    const budgetS = Number(st.llm.budgetS) > 0 ? Number(st.llm.budgetS) : 150;
    // Mode dépannage : le script hors-ligne ne doit jamais partir tout seul.
    const depannage = st.llm.depannage === true;

    root.innerHTML = `
      <div class="page-head">
        <div><h1 class="page-title">Réglages</h1>
        <p class="page-sub">Tout est stocké sur ton ordinateur, dans le dossier <span class="mono">data/</span> du projet.</p></div>
      </div>

      <div class="grid c2" style="align-items:start">
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Accès depuis le téléphone</div>
            <div class="card-sub">Ouvre Montaj sur l'iPhone, sans passer par le PC. Le code à six chiffres reste obligatoire.</div></div></div>
            <div id="lien-corps"><div class="small muted">Chargement…</div></div>
          </div>

          ${s.acces
            ? `<div class="card">
                 <div class="card-head"><div><div class="card-title">Session du téléphone</div>
                 <div class="card-sub">Elle se termine toute seule, ou tout de suite ici.</div></div></div>
                 <div class="small">Session ouverte ${s.acces.parLien ? "depuis le lien public" : "sur ce PC"}, jusqu'à
                 <b>${new Date(s.acces.expireLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</b>.</div>
                 <button class="btn btn-sm btn-danger" id="quitter-session" style="margin-top:10px">Fermer la session</button>
               </div>`
            : ""}

          <div class="card">
            <div class="card-head"><div><div class="card-title">Identité</div></div></div>
            <div class="field"><label class="label">Nom de la chaîne (publication uniquement)</label>
              <input class="input" id="channel" value="${esc(st.channelName)}" placeholder="ma_chaine" />
              <div class="row" style="margin-top:8px;flex-wrap:wrap">
                <button class="btn btn-sm btn-ghost" id="name-gen">🎲 Générer un nom</button>
                <span class="hint" style="margin:0">ou choisis une proposition</span>
              </div>
              <div class="row" id="name-ideas" style="margin-top:8px;flex-wrap:wrap"></div></div>
            <div class="field" style="margin-top:12px"><label class="label">Langue des vidéos</label>
              <select class="select" id="lang">
                <option value="fr" ${st.lang === "fr" ? "selected" : ""}>Français</option>
                <option value="en" ${st.lang !== "fr" ? "selected" : ""}>English (voix, script et sous-titres)</option>
              </select>
              <div class="hint">Change la langue du script, de la voix et des sous-titres. L'interface reste en français.</div></div>
            <div class="row" style="margin-top:14px"><button class="btn btn-primary" id="save-identity">Enregistrer</button></div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Cerveau (écriture des scripts)</div>
            <div class="card-sub">${esc(s.profiles[st.llm.provider] || "")}</div></div></div>
            <div class="field"><label class="label">Fournisseur</label>
              <select class="select" id="provider">
                ${Object.entries(s.profiles)
                  .map(([id, label]) => `<option value="${id}" ${st.llm.provider === id ? "selected" : ""}>${esc(label)}</option>`)
                  .join("")}
              </select></div>
            ${st.llm.provider !== "free" && st.llm.provider !== "offline" && st.llm.provider !== "ollama"
              ? `<div class="field" style="margin-top:10px"><label class="label">Clé API ${llmHasKey ? '<span class="mono dim">[configurée]</span>' : ""}</label>
                 <input class="input" id="apikey" type="password" value="" autocomplete="off"
                   placeholder="${llmHasKey ? "laisser vide pour garder la clé" : "clé…"}" /></div>`
              : ""}
            ${st.llm.provider === "ollama"
              ? `<div class="field" style="margin-top:10px"><label class="label">URL Ollama</label>
                 <input class="input" id="ollama" value="${esc(st.llm.ollamaUrl)}" /></div>`
              : ""}
            ${st.llm.provider !== "free" && st.llm.provider !== "offline"
              ? `<div class="field" style="margin-top:10px"><label class="label">Modèle (optionnel)</label>
                 <input class="input" id="model" value="${esc(st.llm.model)}" placeholder="ex : gemini-2.0-flash / llama-3.3-70b-versatile" /></div>`
              : ""}
            <div class="field" style="margin-top:16px">
              <div class="card-title" style="font-size:13px">Fournisseur compatible OpenAI (facultatif)</div>
              <div class="hint" style="margin:6px 0 10px">
                Facultatif. Utilisé seulement si la clé et l'adresse sont remplies, après le fournisseur principal.
              </div>
              <label class="label">Adresse (ex. https://…/v1)</label>
              <input class="input" id="compat-url" value="${esc(compat.baseUrl || "")}" placeholder="https://api.exemple.com/v1" />
            </div>
            <div class="field" style="margin-top:10px"><label class="label">Modèle</label>
              <input class="input" id="compat-model" value="${esc(compat.model || "")}" placeholder="ex : llama-3.1-8b-instant" />
              <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">
                <button class="btn btn-sm" id="test-fournisseur">Tester le fournisseur</button>
                <span class="small muted" id="test-fournisseur-etat"></span>
              </div>
              <div class="row" id="modeles-dispo" style="margin-top:8px;gap:6px;flex-wrap:wrap"></div>
            </div>
            <div class="field" style="margin-top:10px"><label class="label">Clé API ${compatHasKey ? '<span class="mono dim">[masqué]</span>' : ""}</label>
              <input class="input" id="compat-key" type="password" value=""
                placeholder="${compatHasKey ? "laisser vide pour garder la clé" : "clé…"}" autocomplete="off" />
              <div class="hint">La clé reste sur ce PC, dans <span class="mono">data/</span>. Elle n'est jamais affichée ni envoyée ailleurs qu'à ce service.</div></div>
            <div class="field" style="margin-top:16px">
              <label class="label" style="display:flex;align-items:center;gap:8px;cursor:pointer">
                <input type="checkbox" id="fb-enabled" ${fb.enabled ? "checked" : ""} />
                Fournisseur de secours local (Ollama) (désactivé par défaut)
              </label>
              <div class="hint" style="margin-top:8px">
                Utilisé seulement si le fournisseur principal ne répond pas en 60 s.
                Aucun envoi sur Internet : le modèle tourne sur ce PC.
              </div>
            </div>
            <div class="field" style="margin-top:10px"><label class="label">Adresse du secours</label>
              <input class="input" id="fb-url" value="${esc(fb.url)}" placeholder="http://127.0.0.1:11434" /></div>
            <div class="field" style="margin-top:10px"><label class="label">Modèle du secours</label>
              <input class="input" id="fb-model" value="${esc(fb.model)}" placeholder="ex : qwen2.5:3b" /></div>
            <div class="field" style="margin-top:16px"><label class="label">Budget d'une création (secondes)</label>
              <input class="input" id="llm-budget" type="number" min="30" max="900" step="10" value="${budgetS}" />
              <div class="hint">Temps total pour écrire le plan et les scènes. Chaque appel prend dans ce budget.</div></div>
            <div class="field" style="margin-top:16px">
              <label class="label" style="display:flex;align-items:center;gap:8px;cursor:pointer">
                <input type="checkbox" id="llm-depannage" ${depannage ? "checked" : ""} />
                Mode dépannage : écrire un script hors-ligne quand aucun fournisseur ne répond
              </label>
              <div class="hint" style="margin-top:8px">
                Décoché par défaut. Jamais utilisé en autopilote. Sans cette case, la création passe en attente et réessaie plus tard.
              </div>
            </div>
            <div class="row" style="margin-top:12px">
              <button class="btn btn-primary" id="save-llm">Enregistrer</button>
              <button class="btn btn-ghost" id="test-llm">Tester l'écriture</button>
            </div>
            <div class="hint" style="margin-top:10px">
              « IA gratuite » fonctionne sans clé. Gemini (AI Studio) et Groq offrent aussi un quota gratuit.
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Rendu</div><div class="card-sub">Fait sur ta machine, en temps réel</div></div></div>
            <div class="grid c2">
              <div class="field"><label class="label">Résolution</label>
                <select class="select" id="res">
                  <option value="1080x1920" ${st.render.width === 1080 ? "selected" : ""}>1080 × 1920 (qualité max)</option>
                  <option value="720x1280" ${st.render.width === 720 ? "selected" : ""}>720 × 1280 (plus rapide)</option>
                </select></div>
              <div class="field"><label class="label">Images / s</label>
                <select class="select" id="fps">
                  <option value="30" ${st.render.fps === 30 ? "selected" : ""}>30 fps</option>
                  <option value="24" ${st.render.fps === 24 ? "selected" : ""}>24 fps</option>
                </select></div>
            </div>
            <div class="field" style="margin-top:10px"><label class="label">Qualité vidéo</label>
              <select class="select" id="bitrate">
                <option value="12000000" ${st.render.bitrate >= 12000000 ? "selected" : ""}>12 Mbps (max)</option>
                <option value="8000000" ${st.render.bitrate === 8000000 ? "selected" : ""}>8 Mbps (conseillé)</option>
                <option value="5000000" ${st.render.bitrate <= 5000000 ? "selected" : ""}>5 Mbps (léger)</option>
              </select></div>
            <div class="row" style="margin-top:12px">
              <div class="switch ${st.render.music ? "on" : ""}" id="music"></div>
              <div><div style="font-weight:650;font-size:13px">Musique de fond</div>
              <div class="dim small">Dépose des .mp3 libres de droits dans data/music</div></div>
            </div>
            <div class="row" style="margin-top:12px">
              <div class="switch ${st.render.sfx !== false ? "on" : ""}" id="sfx"></div>
              <div><div style="font-weight:650;font-size:13px">Effets sonores</div>
              <div class="dim small">Whoosh sur les coupes, alerte sur l'accroche, frappe sur les moments chocs (data/sfx)</div></div>
            </div>
            ${tracks.length
              ? `<div class="field" style="margin-top:10px"><label class="label">Piste utilisée</label>
                 <select class="select" id="musicfile">
                   <option value="">Automatique (selon le style)</option>
                   ${tracks.map((t) => `<option value="${t}" ${st.render.musicFile === t ? "selected" : ""}>${esc(t.replace("/music/", ""))}</option>`).join("")}
                 </select></div>`
              : `<div class="hint" style="margin-top:8px">Aucune piste pour l'instant — <button class="btn btn-sm btn-ghost" id="openmusic">Ouvrir le dossier musique</button></div>`}
            <div class="hint" style="margin-top:6px">6 pistes libres de droits (CC0) sont fournies : 2 par style, choisies automatiquement selon le style de la vidéo.</div>
            <div class="row" style="margin-top:14px"><button class="btn btn-primary" id="save-render">Enregistrer</button></div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <div><div class="card-title">Comptes</div><div class="card-sub">Chaque compte garde sa chaîne et ses connexions. Change de compte en un clic.</div></div>
              <button class="btn btn-sm btn-primary" id="new-compte">＋ Nouveau</button>
            </div>
            <div class="stack" style="gap:8px">
              ${(s.comptes || [])
                .map(
                  (c) => `<div class="row" style="justify-content:space-between;padding:10px;border:1px solid ${c.active ? "rgba(139,125,255,.5)" : "rgba(255,255,255,.08)"};border-radius:12px">
                    <div class="row" style="gap:10px;flex-wrap:nowrap">
                      <span class="compte-avatar">${esc((c.name || "?").trim().charAt(0).toUpperCase())}</span>
                      <div style="min-width:0">
                        <div style="font-weight:650">${esc(c.name)} ${c.active ? '<span class="badge ready">actif</span>' : ""}</div>
                        <div class="small dim">@${esc(c.channelName)} · ${c.connected} réseau${c.connected > 1 ? "x" : ""}</div>
                      </div>
                    </div>
                    <div class="row" style="gap:6px">
                      ${!c.active ? `<button class="btn btn-sm" data-sw="${c.id}">Utiliser</button>` : ""}
                      <button class="btn btn-sm btn-ghost" data-ren="${c.id}">Renommer</button>
                      ${(s.comptes || []).length > 1 ? `<button class="btn btn-sm btn-ghost" data-del="${c.id}">✕</button>` : ""}
                    </div>
                  </div>`
                )
                .join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Comptes de publication</div>
            <div class="card-sub">Avec une app développeur, ou sans clé en mode navigateur (l'app prépare tout, tu valides en 1 clic)</div></div></div>

            <div style="padding:12px;border:1px solid rgba(255,255,255,.08);border-radius:12px">
              <div class="row" style="justify-content:space-between">
                <div><div style="font-weight:700">YouTube Shorts</div>
                <div class="small ${s.accounts.youtube.connected ? "good" : s.accounts.youtube.browser ? "warn" : "dim"}">${s.accounts.youtube.connected ? "Connecté : " + esc(s.accounts.youtube.channel || "") : s.accounts.youtube.browser ? "Mode navigateur — l'app prépare tout, tu valides" : "Non connecté — export assisté possible"}</div></div>
                ${s.accounts.youtube.connected
                  ? `<button class="btn btn-sm btn-danger" id="yt-off">Déconnecter</button>`
                  : `<button class="btn btn-sm btn-primary" id="yt-on">Connecter</button>`}
              </div>
              ${!s.accounts.youtube.connected
                ? `<div class="row" style="margin-top:8px">
                    ${s.accounts.youtube.browser
                      ? `<span class="badge ready">mode navigateur</span><button class="btn btn-sm btn-ghost" id="yt-browser-off">Désactiver</button>`
                      : `<button class="btn btn-sm btn-ghost" id="yt-browser">Utiliser sans clé (mode navigateur)</button>`}
                  </div>`
                : ""}
              ${!s.accounts.youtube.connected && !s.accounts.youtube.browser ? `
              <div class="stack" style="margin-top:10px">
                <div class="field"><label class="label">ID client Google</label><input class="input" id="yt-id" value="${esc(st.publish.youtube.clientId)}" /></div>
                <div class="field"><label class="label">Secret client ${youtubeSecretHasKey ? '<span class="mono dim">[configuré]</span>' : ""}</label><input class="input" id="yt-secret" type="password" value="" autocomplete="off" placeholder="${youtubeSecretHasKey ? "laisser vide pour garder" : "secret…"}" /></div>
                <div class="hint">Google Cloud Console → API YouTube Data v3 → identifiants OAuth (type « application de bureau »). Ajoute <span class="mono">http://127.0.0.1:4399/api/auth/youtube/callback</span> comme URI de redirection. Plafond gratuit : ~6 uploads/jour.</div>
              </div>` : ""}
            </div>

            <div style="padding:12px;border:1px solid rgba(255,255,255,.08);border-radius:12px;margin-top:10px">
              <div class="row" style="justify-content:space-between">
                <div><div style="font-weight:700">TikTok</div>
                <div class="small ${s.accounts.tiktok.connected ? "good" : s.accounts.tiktok.browser ? "warn" : "dim"}">${s.accounts.tiktok.connected ? "Connecté" : s.accounts.tiktok.browser ? "Mode navigateur — l'app prépare tout, tu valides" : "Non connecté — export assisté possible"}</div></div>
                ${s.accounts.tiktok.connected ? `<button class="btn btn-sm btn-danger" id="tt-off">Déconnecter</button>` : `<button class="btn btn-sm" id="tt-on">Coller un token</button>`}
              </div>
              <div class="row" style="margin-top:8px">
                ${s.accounts.tiktok.browser
                  ? `<span class="badge ready">mode navigateur</span><button class="btn btn-sm btn-ghost" id="tt-browser-off">Désactiver</button>`
                  : `<button class="btn btn-sm btn-ghost" id="tt-browser">Utiliser sans clé (mode navigateur)</button>`}
              </div>
              <div class="hint" style="margin-top:6px">Depuis developers.tiktok.com : création d'app + scope <span class="mono">video.upload</span> → l'app envoie la vidéo dans ta boîte de réception TikTok (tu valides en 1 tap).</div>
            </div>

            <div style="padding:12px;border:1px solid rgba(255,255,255,.08);border-radius:12px;margin-top:10px">
              <div class="row" style="justify-content:space-between">
                <div><div style="font-weight:700">Instagram Reels</div>
                <div class="small dim">${s.accounts.instagram.connected ? "Profil : " + esc(s.accounts.instagram.username) : "Export assisté (Meta exige une URL publique)"}</div></div>
                <button class="btn btn-sm" id="ig-on">Nom du profil</button>
              </div>
            </div>

            <div class="field" style="margin-top:14px"><label class="label">Clé API YouTube (pour l'analyse des stats)</label>
              <input class="input" id="ytkey" value="" autocomplete="off" placeholder="${youtubeHasKey ? "clé déjà configurée — laisser vide" : "AIza…"}" />
              <div class="hint">Gratuite, sans OAuth. Elle lit les vues de tes vidéos pour nourrir l'analyse de l'algo.</div></div>
            <div class="row" style="margin-top:10px"><button class="btn btn-primary" id="save-accounts">Enregistrer</button></div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Données</div></div></div>
            <div class="row">
              <button class="btn btn-sm" id="openmedia">Ouvrir le dossier vidéos</button>
              <button class="btn btn-sm" id="openmusic2">Ouvrir le dossier musique</button>
            </div>
            <div class="hint" style="margin-top:10px">Chaque rendu reste sur ton disque. Rien n'est envoyé ailleurs que vers la voix et l'IA que tu choisis.</div>
          </div>
        </div>
      </div>`;

    const save = async (patch, silent = true) => {
      try {
        await api("/api/settings", { method: "PATCH", body: patch });
        await ctx.refresh();
        if (!silent) toast("Enregistré.", "ok");
      } catch (e) {
        toast(e.message, "err");
      }
    };

    // Générateur de nom de chaîne : quatre propositions à chaque clic, le nom
    // choisi remplit le champ, il ne reste qu'à enregistrer.
    const channelInput = root.querySelector("#channel");
    const nameIdeas = root.querySelector("#name-ideas");
    const showNameIdeas = () => {
      nameIdeas.innerHTML = channelIdeas(4, channelInput.value)
        .map((n) => `<button class="chip" data-name="${esc(n)}">${esc(n)}</button>`)
        .join("");
      nameIdeas.querySelectorAll("[data-name]").forEach((b) => {
        b.onclick = () => {
          channelInput.value = b.dataset.name;
          showNameIdeas();
        };
      });
    };
    root.querySelector("#name-gen").onclick = () => {
      channelInput.value = channelIdeas(1, channelInput.value)[0] || channelInput.value;
      showNameIdeas();
    };
    root.querySelector("#save-identity").onclick = () =>
      save({ channelName: channelInput.value.trim() || "ma_chaine" }, false);
    showNameIdeas();

    root.querySelector("#save-llm").onclick = async () => {
      await save({
        channelName: root.querySelector("#channel").value,
        llm: {
          provider: root.querySelector("#provider").value,
          // Jamais la valeur existante : seule une clé tapée ici remplace.
          ...(() => {
            const typed = (root.querySelector("#apikey")?.value || "").trim();
            return typed ? { apiKey: typed } : {};
          })(),
          model: root.querySelector("#model")?.value ?? st.llm.model,
          ollamaUrl: root.querySelector("#ollama")?.value ?? st.llm.ollamaUrl,
          // Budget total et mode dépannage : les deux bornent ce que l'écriture
          // a le droit de faire quand les fournisseurs se taisent.
          budgetS: (() => {
            const n = Number(root.querySelector("#llm-budget")?.value);
            return Number.isFinite(n) && n >= 30 ? Math.round(n) : 150;
          })(),
          depannage: !!root.querySelector("#llm-depannage")?.checked,
          fallback: {
            enabled: !!root.querySelector("#fb-enabled")?.checked,
            url: (root.querySelector("#fb-url")?.value || "").trim() || fb.url,
            model: (root.querySelector("#fb-model")?.value || "").trim() || fb.model,
          },
          // La clé n'est envoyée que si Sacha en tape une : vider le champ
          // ne doit pas effacer une clé déjà enregistrée.
          ...(() => {
            const typed = (root.querySelector("#compat-key")?.value || "").trim();
            const next = {
              baseUrl: (root.querySelector("#compat-url")?.value || "").trim(),
              model: (root.querySelector("#compat-model")?.value || "").trim(),
            };
            return typed ? { compat: { ...next, apiKey: typed } } : { compat: next };
          })(),
        },
      }, false);
      ctx.go("settings");
      setTimeout(() => ctx.go("settings"), 120);
    };

    root.querySelector("#provider").onchange = () => {
      save({ llm: { provider: root.querySelector("#provider").value } }, true).then(() => {
        ctx.go("settings");
        setTimeout(() => ctx.go("settings"), 120);
      });
    };

    // « Tester le fournisseur » : un appel court, une phrase claire, la liste
    // des modèles. La clé ne passe jamais par le navigateur.
    root.querySelector("#test-fournisseur").onclick = async (e) => {
      const bouton = e.currentTarget;
      const etat = root.querySelector("#test-fournisseur-etat");
      const liste = root.querySelector("#modeles-dispo");
      bouton.disabled = true;
      etat.className = "small muted";
      etat.textContent = "Test en cours…";
      liste.innerHTML = "";
      try {
        const r = await api("/api/llm/tester", {
          method: "POST",
          body: { model: (root.querySelector("#compat-model")?.value || "").trim() },
        });
        etat.className = "small " + (r.ok ? "good" : "warn");
        etat.textContent = r.ok
          ? `Réponse en ${(r.ms / 1000).toFixed(1)} s avec ${r.modele}.`
          : r.erreur || "Le fournisseur n'a pas répondu.";
        // Un test reussi ne suffit pas : le fournisseur actif peut rester
        // « gratuit ». Ce bouton choisit le service testé, sans toucher la clé.
        if (r.ok && st.llm.provider !== "compat" && liste.parentElement) {
          const b = document.createElement("button");
          b.className = "btn btn-sm btn-primary";
          b.id = "utiliser-fournisseur";
          b.textContent = "Utiliser ce fournisseur pour écrire les scripts";
          b.onclick = async () => {
            b.disabled = true;
            try {
              const u = await api("/api/llm/utiliser", { method: "POST", body: { model: r.modele } });
              etat.className = "small good";
              etat.textContent = u.ok
                ? `Fournisseur actif : compatible OpenAI (${u.modele || "modèle par défaut"}). Les prochains scripts passent par lui.`
                : u.error || "Le fournisseur n'a pas pu être choisi.";
            } catch (err: any) {
              etat.className = "small warn";
              etat.textContent = err.message;
            }
            b.remove();
          };
          liste.parentElement.insertBefore(b, liste.nextSibling);
        }
        if (r.modeles?.length) {
          liste.innerHTML = r.modeles
            .slice(0, 40)
            .map((m) => `<button class="btn btn-sm btn-ghost" data-modele="${esc(m)}">${esc(m)}</button>`)
            .join("");
          liste.querySelectorAll("[data-modele]").forEach((b) => {
            b.onclick = () => {
              const champ = root.querySelector("#compat-model");
              if (champ) champ.value = b.dataset.modele;
              etat.className = "small muted";
              etat.textContent = "Modèle choisi. Enregistre pour l'appliquer.";
            };
          });
        }
      } catch (err) {
        etat.className = "small warn";
        etat.textContent = err.message;
      }
      bouton.disabled = false;
    };

    root.querySelector("#test-llm").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="loader"></span> Test…`;
      try {
        const res = await api("/api/script", {
          method: "POST",
          body: { styleId: "cartoon2d", topic: "pourquoi tu procrastines", sceneCount: 4 },
        });
        modal(`<div class="card-head"><div class="card-title">Réponse de l'IA</div></div>
          <div class="small muted">Source : <b>${esc(res.script.source)}</b> (${esc(res.script.provider)}) en ${(res.ms / 1000).toFixed(1)} s</div>
          <div style="margin-top:12px;font-weight:700">${esc(res.script.title)}</div>
          <div class="small" style="margin-top:6px">${esc(res.script.hook)}</div>
          <div class="stack" style="margin-top:12px">${res.script.scenes
            .map((s) => `<div class="small"><span style="opacity:.6">${esc(s.emoji)}</span> ${esc(s.narration)}</div>`)
            .join("")}</div>`);
      } catch (err) {
        toast(err.message, "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "Tester l'écriture";
      }
    };

    const res = root.querySelector("#res");
    const fps = root.querySelector("#fps");
    const br = root.querySelector("#bitrate");
    const music = root.querySelector("#music");
    const mf = root.querySelector("#musicfile");
    const sfx = root.querySelector("#sfx");
    music.onclick = () => music.classList.toggle("on");
    sfx.onclick = () => sfx.classList.toggle("on");
    root.querySelector("#lang").onchange = (e) => save({ lang: e.currentTarget.value }, false);
    root.querySelector("#save-render").onclick = async () => {
      const [w, h] = res.value.split("x").map(Number);
      await save({
        render: {
          width: w,
          height: h,
          fps: Number(fps.value),
          bitrate: Number(br.value),
          music: music.classList.contains("on"),
          musicFile: mf ? mf.value : st.render.musicFile,
          sfx: sfx.classList.contains("on"),
        },
      }, false);
    };
    root.querySelector("#openmusic")?.addEventListener("click", () => api("/api/open-folder", { method: "POST", body: { which: "music" } }));
    root.querySelector("#openmusic2").onclick = () => api("/api/open-folder", { method: "POST", body: { which: "music" } });
    root.querySelector("#openmedia").onclick = () => api("/api/open-folder", { method: "POST", body: {} });

    root.querySelector("#yt-on")?.addEventListener("click", async () => {
      const clientId = root.querySelector("#yt-id").value.trim();
      const clientSecret = root.querySelector("#yt-secret").value.trim();
      if (!clientId) return toast("Renseigne l'ID client Google.", "err");
      if (!clientSecret && !youtubeSecretHasKey) return toast("Renseigne le secret client Google.", "err");
      // Un champ vide garde le secret déjà enregistré : on ne l'envoie pas.
      await save({
        publish: { youtube: { enabled: true, clientId, ...(clientSecret ? { clientSecret } : {}) } },
      });
      try {
        const { url } = await api("/api/accounts/youtube/connect");
        window.open(url, "_blank");
        toast("Autorise l'accès dans l'onglet Google, puis reviens ici.", "ok");
      } catch (e) {
        toast(e.message, "err");
      }
    });
    root.querySelector("#yt-off")?.addEventListener("click", async () => {
      await api("/api/accounts/youtube/disconnect", { method: "POST", body: {} });
      await ctx.refresh();
      ctx.go("settings");
      setTimeout(() => ctx.go("settings"), 120);
    });

    root.querySelector("#tt-on")?.addEventListener("click", () => {
      modal(`<div class="card-head"><div class="card-title">Token TikTok</div></div>
        <div class="field" style="margin-top:10px"><label class="label">Access token</label>
        <input class="input" id="tt-token" placeholder="act.…" /></div>
        <div class="hint" style="margin-top:8px">OAuth TikTok → scope video.upload → colle l'access_token ici.</div>
        <div class="row end" style="margin-top:14px"><button class="btn btn-primary" id="tt-save">Enregistrer</button></div>`,
        {
          onMount(el, close) {
            el.querySelector("#tt-save").onclick = async () => {
              try {
                await api("/api/accounts/tiktok", { method: "POST", body: { accessToken: el.querySelector("#tt-token").value } });
                toast("TikTok connecté.", "ok");
                close();
                await ctx.refresh();
                ctx.go("settings");
                setTimeout(() => ctx.go("settings"), 120);
              } catch (e) {
                toast(e.message, "err");
              }
            };
          },
        });
    });
    const setBrowserMode = async (platform, enabled) => {
      try {
        await api("/api/accounts/browser", { method: "POST", body: { platform, enabled } });
        toast(enabled ? "Mode navigateur activé." : "Mode navigateur désactivé.", "ok");
        await reloadSettings();
      } catch (e) {
        toast(e.message, "err");
      }
    };
    root.querySelector("#yt-browser")?.addEventListener("click", () => setBrowserMode("youtube", true));
    root.querySelector("#yt-browser-off")?.addEventListener("click", () => setBrowserMode("youtube", false));
    root.querySelector("#tt-browser")?.addEventListener("click", () => setBrowserMode("tiktok", true));
    root.querySelector("#tt-browser-off")?.addEventListener("click", () => setBrowserMode("tiktok", false));

    root.querySelector("#tt-off")?.addEventListener("click", async () => {
      await api("/api/accounts/tiktok/disconnect", { method: "POST", body: {} });
      await ctx.refresh();
      ctx.go("settings");
      setTimeout(() => ctx.go("settings"), 120);
    });
    root.querySelector("#ig-on")?.addEventListener("click", () => {
      modal(`<div class="card-head"><div class="card-title">Profil Instagram</div></div>
        <div class="field" style="margin-top:10px"><label class="label">@pseudo</label>
        <input class="input" id="ig-user" value="${esc(s.accounts.instagram.username || "")}" /></div>
        <div class="hint" style="margin-top:8px">Instagram ne permet pas d'upload sans URL publique : l'app prépare le fichier + la description, tu colles en 20 secondes.</div>
        <div class="row end" style="margin-top:14px"><button class="btn btn-primary" id="ig-save">Enregistrer</button></div>`,
        {
          onMount(el, close) {
            el.querySelector("#ig-save").onclick = async () => {
              await api("/api/accounts/instagram", { method: "POST", body: { username: el.querySelector("#ig-user").value } });
              close();
              await ctx.refresh();
              ctx.go("settings");
              setTimeout(() => ctx.go("settings"), 120);
            };
          },
        });
    });
    root.querySelector("#save-accounts").onclick = () => {
      const typed = (root.querySelector("#ytkey")?.value || "").trim();
      // Vide : on garde la clé existante, elle n'est jamais relue par l'écran.
      return save(typed ? { analyze: { youtubeApiKey: typed } } : {}, false);
    };

    const reloadSettings = async () => {
      await ctx.refresh();
      ctx.go("settings");
      setTimeout(() => ctx.go("settings"), 120);
    };
    const askName = (title, initial, onOk) =>
      modal(
        `<div class="card-head"><div class="card-title">${esc(title)}</div></div>
         <div class="field" style="margin-top:10px"><label class="label">Nom du compte</label>
         <input class="input" id="cname" value="${esc(initial)}" /></div>
         <div class="row end" style="margin-top:16px"><button class="btn" id="ccancel">Annuler</button><button class="btn btn-primary" id="cok">Valider</button></div>`,
        {
          onMount(el, close) {
            const input = el.querySelector("#cname");
            input.focus();
            input.select();
            el.querySelector("#ccancel").onclick = close;
            el.querySelector("#cok").onclick = async () => {
              const name = input.value.trim();
              if (!name) return toast("Donne un nom au compte.", "err");
              try {
                await onOk(name);
                close();
              } catch (e) {
                toast(e.message, "err");
              }
            };
          },
        }
      );

    root.querySelector("#new-compte")?.addEventListener("click", () => {
      askName("Nouveau compte", "", async (name) => {
        await api("/api/comptes", { method: "POST", body: { name } });
        toast("Compte créé.", "ok");
        await reloadSettings();
      });
    });
    root.querySelectorAll("[data-sw]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("/api/comptes/switch", { method: "POST", body: { id: b.dataset.sw } });
          await reloadSettings();
        } catch (e) {
          toast(e.message, "err");
        }
      };
    });
    root.querySelectorAll("[data-ren]").forEach((b) => {
      b.onclick = () => {
        const c = (s.comptes || []).find((x) => x.id === b.dataset.ren);
        askName("Renommer le compte", c?.name || "", async (name) => {
          await api(`/api/comptes/${b.dataset.ren}/rename`, { method: "POST", body: { name } });
          await reloadSettings();
        });
      };
    });
    // ---- la carte « Accès depuis le téléphone » : état, boutons, code ----
    const corpsLien = root.querySelector("#lien-corps");
    if (corpsLien) {
      let suivi = null;
      let codeVisible = false;
      let dernier = { lien: { etat: "ferme" }, code: null };
      const secondes = (ms) => {
        const n = Math.max(0, Math.round((Number(ms) || 0) / 1000));
        return n <= 1 ? "1 seconde" : n + " secondes";
      };
      const copier = async (texte, quoi) => {
        try {
          await navigator.clipboard.writeText(texte);
          toast(quoi + " copié.", "ok");
        } catch {
          toast("Copie refusée par le navigateur. Sélectionne le texte à la main.", "err");
        }
      };
      let adresseLocale = "http://127.0.0.1:4399";

      /* Le code se demande : caché au repos, il s'affiche d'un geste et se
         cache du même geste. Rien dans la page tant qu'il est caché. */
      const blocCode = (code) => {
        if (!code) {
          return `<div class="hint" style="margin-top:14px">Le code s'affiche sur le PC, ou depuis une session déjà ouverte.</div>`;
        }
        return `<div class="lien-code">
          <button class="btn btn-sm" id="lien-voir-code" type="button" aria-expanded="${codeVisible ? "true" : "false"}">${
            codeVisible ? "Masquer le code" : "Afficher le code"
          }</button>
          ${
            codeVisible
              ? `<div id="lien-code-valeur">
                   <div class="lien-code-num">${esc(code)}</div>
                   <div class="row" style="gap:8px;flex-wrap:wrap">
                     <button class="btn btn-sm" id="lien-copier-code" type="button">Copier le code</button>
                     <button class="btn btn-sm btn-danger" id="lien-nouveau-code" type="button">Nouveau code</button>
                   </div>
                   <div class="hint">Un nouveau code ferme les sessions ouvertes : les appareils déjà connectés devront le ressaisir.</div>
                 </div>`
              : `<div class="hint" style="margin-top:8px">Le code à six chiffres reste masqué, pour qu'il ne finisse pas dans une capture.</div>`
          }
        </div>`;
      };

      const dessiner = (r) => {
        if (!r) return;
        dernier = r;
        const { lien, code, local } = r;
        if (local) adresseLocale = local;
        if (!document.body.contains(corpsLien)) return;
        const actif = lien.etat === "ouvert";
        const ouverture = lien.etat === "ouverture";
        const dit = actif
          ? "Lien actif"
          : ouverture
            ? "Lien en ouverture…"
            : "Lien arrêté";
        corpsLien.innerHTML = `
          <div class="lien-etat">
            <span class="dot ${actif ? "" : "off"}"></span>
            <b>${dit}</b>
            <span class="small muted">${
              actif
                ? "· ouvert depuis " + secondes(lien.dureeMs)
                : ouverture
                  ? "· " + secondes(lien.depuisMs) + " d'attente"
                  : "· le téléphone ne peut pas se connecter"
            }</span>
          </div>
          ${lien.etat === "erreur" && lien.message ? `<div class="small warn" style="margin-top:8px">${esc(lien.message)}</div>` : ""}
          <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
            <button class="btn btn-sm btn-primary" id="lien-ouvrir" type="button" ${actif || ouverture ? "disabled" : ""}>Démarrer le lien</button>
            <button class="btn btn-sm" id="lien-couper" type="button" ${actif || ouverture ? "" : "disabled"}>Arrêter le lien</button>
          </div>
          ${
            actif
              ? `<div class="small muted" style="margin-top:14px">Adresse à ouvrir sur le téléphone :</div>
                 <div class="mono lien-adresse">${esc(lien.adresse || "")}</div>
                 <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
                   <button class="btn btn-sm" id="lien-copier" type="button">Copier le lien</button>
                   <button class="btn btn-sm btn-ghost" id="lien-local-ouvrir" type="button">Ouvrir sur ce PC</button>
                 </div>
                 <div class="hint">Le lien est public : coupe-le quand tu as fini. Une session dure deux heures.</div>`
              : ouverture
                ? `<div class="hint" style="margin-top:12px">La première fois, le tunnel se télécharge : cela peut prendre une minute.</div>`
                : ""
          }
          ${blocCode(code)}`;

        corpsLien.querySelector("#lien-ouvrir")?.addEventListener("click", lancer);
        corpsLien.querySelector("#lien-couper")?.addEventListener("click", couper);
        corpsLien.querySelector("#lien-copier")?.addEventListener("click", () => copier(lien.adresse || "", "Lien"));
        corpsLien.querySelector("#lien-local-ouvrir")?.addEventListener("click", () => window.open(adresseLocale, "_blank", "noopener"));
        corpsLien.querySelector("#lien-voir-code")?.addEventListener("click", () => {
          codeVisible = !codeVisible;
          dessiner(dernier);
        });
        corpsLien.querySelector("#lien-copier-code")?.addEventListener("click", () => copier(dernier.code || "", "Code"));
        corpsLien.querySelector("#lien-nouveau-code")?.addEventListener("click", async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          try {
            const res = await api("/api/lien/nouveau-code", { method: "POST", body: {} });
            codeVisible = true;
            toast(
              res.appareils > 0
                ? `Nouveau code. ${res.appareils} appareil(s) devront le ressaisir, celui-ci compris.`
                : "Nouveau code. L'ancien ne vaut plus.",
              "ok",
            );
            await rafraichir();
          } catch (err) {
            toast(err.message, "err");
            b.disabled = false;
          }
        });
      };

      const rafraichir = async () => {
        try {
          const r = await api("/api/lien/etat");
          dessiner(r);
          return r.lien?.etat;
        } catch (err) {
          if (document.body.contains(corpsLien)) {
            corpsLien.innerHTML = `<div class="small warn">${esc(err.message)}</div>`;
          }
          return "ferme";
        }
      };
      const suivre = () => {
        if (suivi) return;
        suivi = setInterval(async () => {
          const etat = await rafraichir();
          if (etat !== "ouverture" || !document.body.contains(corpsLien)) {
            clearInterval(suivi);
            suivi = null;
          }
        }, 1200);
      };
      const lancer = async () => {
        const bouton = corpsLien.querySelector("#lien-ouvrir");
        if (bouton) bouton.disabled = true;
        try {
          await api("/api/lien/ouvrir", { method: "POST", body: {} });
        } catch (err) {
          /* La panne est dite dans la carte, en une phrase : pas de code d'erreur. */
          toast(err.message, "err");
          await rafraichir();
          return;
        }
        await rafraichir();
        suivre();
      };
      const couper = async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          await api("/api/lien/couper", { method: "POST", body: {} });
          toast("Lien arrêté. Montaj reste ouvert sur ce PC.", "ok");
        } catch (err) {
          toast(err.message, "err");
        }
        await rafraichir();
      };
      const premier = await rafraichir();
      if (premier === "ouverture") suivre();
    }

    root.querySelector("#quitter-session")?.addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        await api("/api/session/quitter", { method: "POST", body: {} });
        location.reload();
      } catch (err) {
        toast(err.message, "err");
        b.disabled = false;
      }
    });
    root.querySelectorAll("[data-del]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/api/comptes/${b.dataset.del}`, { method: "DELETE" });
          await reloadSettings();
        } catch (e) {
          toast(e.message, "err");
        }
      };
    });
  },
};
