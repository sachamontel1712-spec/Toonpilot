import { api } from "../api.js";
import { esc, toast, modal, timeAgo } from "../ui.js";

/**
 * « Clients » : la fiche d'un commerce, et le site qui en sort.
 *
 * Le site est écrit dès la création de la fiche, avec ce qui est déjà public et
 * sûr ; le reste est marqué « à compléter » sur la page. Chaque réponse réécrit
 * la page. Les questions viennent du modèle (niches/fiches/modele.json), lu par
 * le serveur : ajouter une question au modèle suffit, l'écran la montre.
 */

const ETATS = ["public_sur", "a_demander", "manquant"];
const ETAT_LABEL = { public_sur: "Public et sûr", a_demander: "À demander", manquant: "Manquant" };

function ficheId() {
  const q = location.hash.split("?")[1] || "";
  const p = new URLSearchParams(q);
  return p.get("fiche") || "";
}

const enregistreurs = new Map();

/** Enregistre une réponse et réécrit le site, sans bouton « valider ». */
function planifierSave(ctx, clientId, root, question) {
  const cle = question.id;
  clearTimeout(enregistreurs.get(cle));
  const t = setTimeout(async () => {
    const champ = root.querySelector(`[data-input="${question.id}"]`);
    const select = root.querySelector(`[data-etat="${question.id}"]`);
    const valeur = champ ? champ.value : undefined;
    let etat = select ? select.value : "a_demander";
    // une réponse tapée vient du commerçant : elle passe « public et sûr »
    if (valeur !== undefined && String(valeur).trim() !== "" && etat === "a_demander") {
      etat = "public_sur";
      if (select) select.value = etat;
    }
    const pastille = root.querySelector(`[data-save="${question.id}"]`);
    if (pastille) pastille.textContent = "…";
    try {
      const res = await api(`/api/clients/${clientId}/answers`, {
        method: "POST",
        body: { id: question.id, valeur, etat },
      });
      if (pastille) pastille.textContent = "✓";
      majProgression(root, res.ecran);
      rafraichirApercu(root);
    } catch (e) {
      if (pastille) pastille.textContent = "!";
      toast(e.message, "err");
    }
  }, 600);
  enregistreurs.set(cle, t);
}

function majProgression(root, ecran) {
  if (!ecran) return;
  const n = root.querySelector("#prog-num");
  if (n) n.textContent = String(ecran.repondues);
  const d = root.querySelector("#prog-total");
  if (d) d.textContent = String(ecran.total);
  const barre = root.querySelector("#prog-bar");
  if (barre) barre.style.width = Math.round((ecran.repondues / Math.max(1, ecran.total)) * 100) + "%";
  const liste = root.querySelector("#manque-liste");
  if (liste) liste.innerHTML = HTMLmanques(ecran.manquent);
}

function HTMLmanques(manquent) {
  if (!manquent || !manquent.length) return `<div class="small good">Tout est répondu : la fiche peut partir en ligne.</div>`;
  const parGroupe = new Map();
  for (const m of manquent) {
    if (!parGroupe.has(m.groupe)) parGroupe.set(m.groupe, []);
    parGroupe.get(m.groupe).push(m);
  }
  return [...parGroupe.entries()]
    .map(
      ([groupe, items]) => `<div style="margin-bottom:8px">
        <div class="small muted" style="text-transform:uppercase;letter-spacing:.06em">${esc(groupe)}</div>
        <div class="small">${items.map((m) => esc(m.question)).join(" · ")}</div>
      </div>`
    )
    .join("");
}

function champHtml(q) {
  const v = q.valeur;
  const id = esc(q.id);
  const long = Array.isArray(v) || String(v ?? "").length > 70 || q.question.length > 60;
  const texte = Array.isArray(v)
    ? v
        .map((x) => (typeof x === "string" ? x : [x?.nom, x?.prix, x?.detail].filter(Boolean).join(" | ")))
        .join("\n")
    : String(v ?? "");
  if (q.id === "metier") {
    return `<input class="input" data-input="${id}" value="${esc(texte)}" placeholder="boulanger, artisan, coiffeur…" />`;
  }
  if (long) {
    return `<textarea class="textarea" rows="${Array.isArray(v) ? 4 : 3}" data-input="${id}" placeholder="${
      Array.isArray(v) ? "Une ligne par élément" : ""
    }">${esc(texte)}</textarea>`;
  }
  return `<input class="input" data-input="${id}" value="${esc(texte)}" />`;
}

function lignesQuestions(client, ecran) {
  return ecran.groupes
    .map(
      (g) => `
      <div class="card" style="margin-bottom:12px" data-groupe="${esc(g.id)}">
        <div class="card-head"><div class="card-title">${esc(g.titre)}</div>
          <span class="small muted">${g.questions.filter((q) => q.etat === "public_sur" && String(q.valeur ?? "").trim() !== "").length}/${g.questions.length}</span>
        </div>
        ${g.questions
          .map(
            (q) => `<div class="field" style="margin-top:12px" data-q="${esc(q.id)}">
            <label class="label" style="display:flex;justify-content:space-between;gap:10px;align-items:baseline">
              <span>${esc(q.question)}</span>
              <span class="small" style="display:flex;gap:6px;align-items:center">
                <span class="small muted" data-save="${esc(q.id)}"></span>
                <select class="input" style="width:auto;padding:2px 6px;font-size:12px" data-etat="${esc(q.id)}">
                  ${ETATS.map((e) => `<option value="${e}" ${q.etat === e ? "selected" : ""}>${ETAT_LABEL[e]}</option>`).join("")}
                </select>
              </span>
            </label>
            ${champHtml(q)}
          </div>`
          )
          .join("")}
      </div>`
    )
    .join("");
}

function rafraichirApercu(root) {
  const frame = root.querySelector("#apercu");
  if (frame) frame.src = frame.src.split("?")[0] + "?v=" + Date.now();
}

async function ouvrirFiche(root, ctx, id) {
  location.hash = "#/clients?fiche=" + encodeURIComponent(id);
}

async function fiche(root, ctx, id) {
  const { client, ecran } = await api(`/api/clients/${id}`);
  const siteUrl = `/sites/${client.id}`;
  const lan = ctx.state?.lan || { enabled: false, url: "" };

  root.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn btn-sm" id="retour">← Clients</button>
        <h1 class="page-title" style="margin-top:10px">${esc(ecran.groupes.flatMap((g) => g.questions).find((q) => q.id === "nom")?.valeur || "Sans nom")}</h1>
        <div class="page-sub">Site écrit ${client.siteAt ? timeAgo(client.siteAt) : "—"} · <a href="${siteUrl}" target="_blank" rel="noopener">ouvrir la page</a></div>
      </div>
      <div class="row">
        <button class="btn" id="maj-site">↻ Mettre le site à jour</button>
        <a class="btn" href="/feuille" target="_blank" rel="noopener">🖨 Feuille à imprimer</a>
      </div>
    </div>

    <div class="grid c2" style="align-items:start;gap:16px">
      <div>
        <div class="card" style="margin-bottom:12px">
          <div class="card-head"><div class="card-title">Progression</div>
            <span class="badge queue"><b id="prog-num">${ecran.repondues}</b> / <span id="prog-total">${ecran.total}</span></span></div>
          <div class="studio-bar" style="margin:8px 0 12px"><i id="prog-bar" style="width:${Math.round((ecran.repondues / Math.max(1, ecran.total)) * 100)}%"></i></div>
          <div class="small muted" style="margin-bottom:6px">Ce qui manque avant la mise en ligne :</div>
          <div id="manque-liste">${HTMLmanques(ecran.manquent)}</div>
        </div>
        ${lignesQuestions(client, ecran)}
      </div>
      <div style="position:sticky;top:12px">
        <div class="card" style="padding:8px">
          <div class="card-head" style="padding:6px 6px 10px"><div class="card-title">Le site d'exemple</div>
            <a class="small" href="${siteUrl}" target="_blank" rel="noopener">nouvel onglet ↗</a></div>
          <iframe id="apercu" src="${siteUrl}?v=${Date.now()}" title="Site d'exemple"
            style="width:100%;height:70vh;border:1px solid var(--line);border-radius:12px;background:#fff"></iframe>
        </div>
      </div>
    </div>

    <div class="h-section">Depuis le téléphone</div>
    <div class="card">
      <div class="small">Cette fiche s'ouvre depuis l'iPhone pendant l'appel, sur le même Wi-Fi :</div>
      <div class="mono" style="margin:8px 0;word-break:break-all">${
        lan.enabled ? esc(lan.url + "/#/clients?fiche=" + client.id) : esc("http://<adresse du PC>:4399/#/clients?fiche=" + client.id)
      }</div>
      <div class="small muted">${
        lan.enabled
          ? "Le PC est ouvert au réseau local. Le site : " + esc(lan.url + siteUrl)
          : "Le PC n'écoute que sur lui-même. Pour ouvrir l'accès au réseau, démarre Montaj avec MONTAJ_LAN=1, puis rouvre cette page."
      }</div>
    </div>
  `;

  root.querySelector("#retour").onclick = () => ctx.go("clients");
  root.querySelector("#maj-site").onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await api(`/api/clients/${id}/site`, { method: "POST", body: {} });
      rafraichirApercu(root);
      toast("Site mis à jour.", "ok");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      b.disabled = false;
    }
  };

  for (const g of ecran.groupes) {
    for (const q of g.questions) {
      const champ = root.querySelector(`[data-input="${q.id}"]`);
      const select = root.querySelector(`[data-etat="${q.id}"]`);
      if (champ) {
        champ.oninput = () => planifierSave(ctx, id, root, q);
        champ.onchange = () => planifierSave(ctx, id, root, q);
      }
      if (select) select.onchange = () => planifierSave(ctx, id, root, q);
    }
  }
}

async function liste(root, ctx) {
  const { clients, lan } = await api("/api/clients");
  const total = clients.length;
  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Clients</h1>
        <div class="page-sub">${total} fiche${total > 1 ? "s" : ""} · le site est écrit dès la création, puis à chaque réponse</div>
      </div>
      <div class="row"><button class="btn btn-primary" id="nouveau">＋ Nouveau commerce</button></div>
    </div>

    ${
      total
        ? `<div class="grid c3">${clients
            .map(
              (c) => `<div class="card">
            <div class="card-head"><div>
              <div class="card-title">${esc(c.nom)}</div>
              <div class="card-sub">${esc(c.commune || "commune à demander")}${c.metier ? " · " + esc(c.metier) : ""}</div>
            </div><span class="badge ${c.manquent ? "queue" : "ready"}">${c.repondues}/${c.total}</span></div>
            <div class="small muted" style="margin:6px 0 12px">${
              c.manquent ? c.manquent + " réponse(s) à obtenir · site écrit " + timeAgo(c.siteAt) : "Fiche complète · site écrit " + timeAgo(c.siteAt)
            }</div>
            <div class="row">
              <button class="btn btn-sm btn-primary" data-open="${esc(c.id)}">Ouvrir la fiche</button>
              <a class="btn btn-sm btn-ghost" href="${esc(c.siteUrl)}" target="_blank" rel="noopener">Voir le site</a>
            </div>
          </div>`
            )
            .join("")}</div>`
        : `<div class="empty"><div class="big">🏪</div>Aucune fiche pour l'instant.<br>
            <button class="btn btn-primary" style="margin-top:12px" id="nouveau2">Créer la première</button></div>`
    }

    <div class="h-section">Depuis le téléphone</div>
    <div class="card">
      <div class="small">Pendant un rendez-vous, la même fiche s'ouvre sur l'iPhone, sur le même Wi-Fi.</div>
      <div class="mono" style="margin:8px 0;word-break:break-all">${esc((lan?.enabled ? lan.url : "http://<adresse du PC>:4399") + "/#/clients")}</div>
      <div class="small muted">${
        lan?.enabled
          ? "Le PC est ouvert au réseau local."
          : "Le PC n'écoute que sur lui-même : démarre Montaj avec MONTAJ_LAN=1 pour ouvrir l'accès au réseau."
      }</div>
    </div>
  `;

  const nouveau = () => {
    modal(
      `<div class="card-head"><div><div class="card-title">Nouveau commerce</div>
        <div class="card-sub">Le site s'écrit tout de suite après la création.</div></div></div>
       <div class="field" style="margin-top:10px"><label class="label">Nom du commerce</label>
         <input class="input" id="c_nom" placeholder="Boulangerie Martin" /></div>
       <div class="field" style="margin-top:10px"><label class="label">Commune</label>
         <input class="input" id="c_ville" placeholder="Tours" /></div>
       <div class="field" style="margin-top:10px"><label class="label">Activité (facultatif)</label>
         <input class="input" id="c_metier" placeholder="boulanger, artisan, coiffeur…" /></div>
       <div class="row end" style="margin-top:16px">
         <button class="btn" id="c_annuler">Annuler</button>
         <button class="btn btn-primary" id="c_ok">Créer la fiche</button>
       </div>`,
      {
        onMount(el, close) {
          const nom = el.querySelector("#c_nom");
          nom.focus();
          el.querySelector("#c_annuler").onclick = close;
          el.querySelector("#c_ok").onclick = async (e) => {
            const b = e.currentTarget;
            if (!nom.value.trim()) return toast("Donne le nom du commerce.", "err");
            b.disabled = true;
            b.innerHTML = `<span class="loader"></span> Le site s'écrit…`;
            try {
              const res = await api("/api/clients", {
                method: "POST",
                body: {
                  nom: nom.value,
                  commune: el.querySelector("#c_ville").value,
                  metier: el.querySelector("#c_metier").value,
                },
              });
              close();
              await ctx.refresh();
              toast(`Fiche créée. Le site est en ligne en local : /sites/${res.client.id}`, "ok");
              await ouvrirFiche(root, ctx, res.client.id);
            } catch (err) {
              toast(err.message, "err");
              b.disabled = false;
              b.textContent = "Créer la fiche";
            }
          };
        },
      }
    );
  };
  root.querySelector("#nouveau")?.addEventListener("click", nouveau);
  root.querySelector("#nouveau2")?.addEventListener("click", nouveau);
  root.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => ouvrirFiche(root, ctx, b.dataset.open)));
}

export default {
  async mount(root, ctx) {
    const id = ficheId();
    if (id) await fiche(root, ctx, id);
    else await liste(root, ctx);
  },
};
