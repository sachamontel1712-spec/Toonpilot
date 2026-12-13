import { api } from "../api.js";
import { esc, toast } from "../ui.js";

const fmtInt = (n) => new Intl.NumberFormat("fr-FR").format(Math.max(0, Math.round(Number(n) || 0)));
const TIER_LABEL = {
  free: "plan gratuit",
  starter: "Starter",
  creator: "Creator",
  pro: "Pro",
  scale: "Scale",
  business: "Business",
  enterprise: "Entreprise",
};

export default {
  async mount(root, ctx) {
    const s = ctx.state;
    const st = s.settings.voice;
    let playing = null;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Voix</h1>
          <p class="page-sub">Par défaut : la voix neuronale gratuite, sans compte, sans clé, sans limite de caractères. Tu peux brancher ElevenLabs si tu veux ta propre voix.</p>
        </div>
      </div>

      <div class="grid c2" style="align-items:start">
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Moteur de voix</div></div></div>
            <div class="stack">
              <div class="row" style="gap:12px;padding:12px;border:1px solid ${st.provider !== "eleven" ? "rgba(198,255,61,.5)" : "rgba(255,255,255,.08)"};border-radius:12px;cursor:pointer" data-prov="google">
                <div style="font-size:22px">🆓</div>
                <div style="flex:1"><div style="font-weight:700">Voix gratuite (recommandé)</div>
                <div class="small muted">Aucune clé, aucun compte, aucune limite. 2 langues, 4 voix.</div></div>
                <span class="badge ${st.provider !== "eleven" ? "ready" : "draft"}">${st.provider !== "eleven" ? "actif" : "choisir"}</span>
              </div>
              <div class="row" style="gap:12px;padding:12px;border:1px solid ${st.provider === "eleven" ? "rgba(198,255,61,.5)" : "rgba(255,255,255,.08)"};border-radius:12px;cursor:pointer" data-prov="eleven">
                <div style="font-size:22px">🎙</div>
                <div style="flex:1"><div style="font-weight:700">ElevenLabs</div>
                <div class="small muted">Les deux voix que tu as choisies. Plan gratuit : 10 000 crédits/mois (≈ 10 min de voix), pas de quota journalier.</div></div>
                <span class="badge ${st.provider === "eleven" ? "ready" : "draft"}">${st.provider === "eleven" ? "actif" : "option"}</span>
              </div>
              <div class="hint" style="margin-top:8px">UgBBY est une voix de bibliothèque : l'API gratuite la refuse (« Free users cannot use library voices via the API »). nPcz passe en gratuit. Le test « Écouter » affiche l'erreur exacte.
              </div>
            </div>
            ${st.provider === "eleven" ? `
            <div class="stack" style="margin-top:14px">
              <div class="field"><label class="label">Clé API ElevenLabs ${ctx.state.cles?.["voice.elevenKey"] ? '<span class="mono dim">[configurée]</span>' : ""}</label>
                <input class="input" id="ekey" type="password" placeholder="${ctx.state.cles?.["voice.elevenKey"] ? "laisser vide pour garder la clé" : "sk_..."}" value="" autocomplete="off" /></div>
              <div class="field"><label class="label">ID de la voix</label>
                <input class="input" id="evoice" value="${esc(st.elevenVoice)}" placeholder="21m00Tcm4TlvDq8ikWAM" />
                <div class="hint">Clé sur elevenlabs.io → Developers → API keys. Colle l'ID d'une autre voix si tu changes. Le plan gratuit impose de créditer « elevenlabs.io » dans le titre ; les voix de la bibliothèque communautaire ne passent pas par l'API en gratuit. Si le quota est épuisé, l'app retombe sur la voix gratuite.</div></div>
            </div>` : ""}
            <div class="field" style="margin-top:16px"><label class="label">Débit de parole : <b id="speed-val">${st.speed.toFixed(2)}×</b></label>
              <input type="range" id="speed" min="0.75" max="1.35" step="0.05" value="${st.speed}" style="width:100%;accent-color:#8b7dff" />
              <div class="hint">Plus rapide = meilleure rétention. 1.05–1.15× marche bien sur TikTok/Shorts.</div></div>
            <div class="row" style="margin-top:14px"><button class="btn btn-primary" id="save">Enregistrer</button></div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Voix de l'autopilote</div>
              <div class="card-sub">Celle que « Générer maintenant » utilise. Par défaut : celle du style (Roblox = voix d'homme).</div></div></div>
            <div class="row" style="flex-wrap:wrap;gap:6px">
              <button class="chip ${!(s.settings.autopilot.voiceId) ? "on" : ""}" data-autovoice="">Selon le style</button>
              ${s.voices
                .filter((v) => v.provider === "google" || v.provider === "edge")
                .map(
                  (v) => `<button class="chip ${s.settings.autopilot.voiceId === v.id ? "on" : ""}" data-autovoice="${v.id}">${esc(v.label)}</button>`
                )
                .join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><div class="card-title">Utilisation ElevenLabs</div><div class="card-sub">Crédits du compte lié à ta clé, remis à zéro chaque mois</div></div></div>
            <div id="eu-body"><div class="small muted">Chargement…</div></div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><div class="card-title">Choisir une voix</div><div class="card-sub">Clique pour écouter un extrait réel</div></div></div>
          <div class="stack">
            ${s.voices
              .filter((v) => v.provider === "google" || v.provider === "edge" || v.provider === "eleven")
              .map(
                (v) => `<div class="row" style="justify-content:space-between;padding:9px;border:1px solid ${st.voiceId === v.id ? "rgba(198,255,61,.45)" : "rgba(255,255,255,.07)"};border-radius:11px">
                <div><div style="font-weight:650;font-size:13px">${esc(v.label)}</div>
                <div class="dim small">${esc(v.tag || "")}</div></div>
                <div class="row" style="gap:6px">
                  <button class="btn btn-sm btn-ghost" data-play="${v.id}">▶ Écouter</button>
                  <button class="btn btn-sm ${st.voiceId === v.id ? "btn-lime" : ""}" data-pick="${v.id}">${st.voiceId === v.id ? "✓" : "Choisir"}</button>
                </div>
              </div>`
              )
              .join("")}
          </div>
        </div>
      </div>`;

    // ---- stats d'utilisation ElevenLabs : ce que le compte peut encore doubler ce mois-ci
    const usageBox = root.querySelector("#eu-body");

    const drawUsage = (u) => {
      const used = Math.max(0, Number(u?.used) || 0);
      const limit = Math.max(1, Number(u?.limit) || 0);
      const left = Math.max(0, limit - used);
      const pct = Math.min(100, Math.round((used / limit) * 100));
      const tint = pct >= 90 ? "#ff5d5d" : pct >= 70 ? "#ffb347" : "#6bf0bd";
      // eleven_flash_v2_5 facture 0,5 crédit par caractère, les autres modèles 1
      const perChar = /flash|turbo/i.test(st.elevenModel || "") ? 0.5 : 1;
      const chars = Math.floor(left / perChar);
      const mins = Math.max(0, Math.floor(chars / 900)); // ~900 caractères par minute de voix
      const tier = TIER_LABEL[String(u?.tier || "free").toLowerCase()] || String(u?.tier || "free");
      const reset = u?.resetAt ? new Date(u.resetAt) : null;
      const resetTxt =
        reset && !Number.isNaN(reset.getTime())
          ? ` Remise à zéro le ${reset.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}.`
          : "";
      usageBox.innerHTML = `
        <div class="row" style="align-items:flex-end;justify-content:space-between;gap:12px">
          <div>
            <div class="kpi-label">Crédits restants</div>
            <div class="kpi-value" style="font-size:28px">${fmtInt(left)}</div>
          </div>
          <div class="small muted" style="text-align:right;line-height:1.6">
            ${fmtInt(used)} / ${fmtInt(limit)} utilisés<br>
            <span class="badge ${pct >= 90 ? "fail" : pct >= 70 ? "queue" : "ready"}">${esc(tier)}</span>
          </div>
        </div>
        <div class="progress" style="margin-top:12px"><i style="width:${pct}%;background:${tint}"></i></div>
        <div class="hint" style="margin-top:8px">
          ${pct} % du mois consommé. Il reste de quoi prononcer ≈ ${fmtInt(chars)} caractères, soit ~${mins} min de voix.${resetTxt}
        </div>
        <div class="row" style="margin-top:10px"><button class="btn btn-sm btn-ghost" id="eu-refresh">Actualiser</button></div>`;
      usageBox.querySelector("#eu-refresh").onclick = () => loadUsage();
    };

    const loadUsage = async () => {
      if (!ctx.state.cles?.["voice.elevenKey"]) {
        usageBox.innerHTML =
          `<div class="small muted">Aucune clé : la voix gratuite ne consomme aucun crédit. Ajoute ta clé ElevenLabs ci-dessus pour suivre les crédits du mois.</div>`;
        return;
      }
      usageBox.innerHTML = `<div class="small muted">Interrogation d'ElevenLabs…</div>`;
      try {
        drawUsage(await api("/api/voices/eleven-usage"));
      } catch (e) {
        usageBox.innerHTML = `<div class="small" style="color:#ff9d9d">${esc(e.message)}</div>
          <div class="row" style="margin-top:10px"><button class="btn btn-sm btn-ghost" id="eu-refresh">Réessayer</button></div>`;
        usageBox.querySelector("#eu-refresh").onclick = () => loadUsage();
      }
    };
    loadUsage();

    const saveVoice = async (patch, extra) => {
      try {
        await api("/api/settings", { method: "PATCH", body: { voice: patch, ...(extra || {}) } });
        await ctx.refresh();
      } catch (e) {
        toast(e.message, "err");
      }
    };

    root.querySelectorAll("[data-prov]").forEach((b) => {
      b.onclick = async () => {
        await saveVoice({ provider: b.dataset.prov });
        ctx.go("voices");
        setTimeout(() => ctx.go("voices"), 120);
      };
    });
    const speed = root.querySelector("#speed");
    speed.oninput = () => {
      root.querySelector("#speed-val").textContent = Number(speed.value).toFixed(2) + "×";
    };
    speed.onchange = () => saveVoice({ speed: Number(speed.value) });
    root.querySelector("#save").onclick = async () => {
      const ekey = root.querySelector("#ekey");
      const evoice = root.querySelector("#evoice");
      // Une clé tapée remplace l'ancienne ; un champ vide ne l'efface pas.
      const tapee = ekey ? ekey.value.trim() : "";
      await saveVoice({
        ...(tapee ? { elevenKey: tapee } : {}),
        elevenVoice: evoice ? evoice.value : undefined,
        speed: Number(speed.value),
      });
      toast("Réglages de voix enregistrés.", "ok");
    };

    root.querySelectorAll("[data-autovoice]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("/api/settings", { method: "PATCH", body: { autopilot: { voiceId: b.dataset.autovoice } } });
          await ctx.refresh();
          toast(b.dataset.autovoice ? "Voix de l'autopilote enregistrée." : "L'autopilote suivra la voix du style.", "ok");
          ctx.go("voices");
          setTimeout(() => ctx.go("voices"), 120);
        } catch (e) {
          toast(e.message, "err");
        }
      };
    });

    root.querySelectorAll("[data-pick]").forEach((b) => {
      b.onclick = async () => {
        const picked = (s.voices || []).find((v) => v.id === b.dataset.pick);
        const patch = { voiceId: b.dataset.pick };
        if (picked?.provider === "eleven") {
          patch.provider = "eleven";
          if (picked.elevenId) patch.elevenVoice = picked.elevenId;
        }
        await saveVoice(patch, { setup: { voiceChosen: true } });
        toast("Voix sélectionnée.", "ok");
        ctx.go("voices");
        setTimeout(() => ctx.go("voices"), 120);
      };
    });

    root.querySelectorAll("[data-play]").forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.play;
        if (playing) {
          playing.pause();
          playing = null;
        }
        b.disabled = true;
        b.innerHTML = `<span class="loader"></span>`;
        try {
          const res = await fetch("/api/voices/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              voiceId: id,
              // l'extrait d'essai est dans la langue de la voix : une phrase
              // française pour une voix française, anglaise pour une anglaise.
              text: (() => {
                const v = (s.voices || []).find((x) => x.id === id);
                const en = v ? String(v.tl || "").startsWith("en") : String(id).startsWith("en") || String(id).startsWith("eleven");
                return en
                  ? "This is the voice of your channel. It can tell a whole story in under a minute."
                  : "Voici la voix de ta chaîne. Elle peut raconter toute une histoire en moins d'une minute.";
              })(),
            }),
          });
          if (!res.ok) throw new Error("Voix indisponible : " + res.status);
          const blob = await res.blob();
          playing = new Audio(URL.createObjectURL(blob));
          playing.play();
        } catch (e) {
          toast(e.message, "err");
        } finally {
          b.disabled = false;
          b.textContent = "▶ Écouter";
        }
      };
    });
  },
};
