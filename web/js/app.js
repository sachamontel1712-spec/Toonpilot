import { api } from "./api.js";
import { esc, installTap, modal, toast } from "./ui.js";
import { renderAndUpload, isRendering } from "./pipeline.js";
import dashboard from "./views/dashboard.js";
import create from "./views/create.js";
import clients from "./views/clients.js";
import sites from "./views/sites.js";
import videos from "./views/videos.js";
import library from "./views/library.js";
import analytics from "./views/analytics.js";
import autopilot from "./views/autopilot.js";
import voices from "./views/voices.js";
import styles from "./views/styles.js";
import settings from "./views/settings.js";

const ROUTES = { dashboard, clients, sites, videos, create, library, analytics, autopilot, voices, styles, settings };

const ICONS = {
  home: '<path d="M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  film: '<path d="M3 5h18v14H3z"/><path d="M7.5 5v14M16.5 5v14M3 9.5h4.5M16.5 9.5H21M3 14.5h4.5M16.5 14.5H21"/>',
  chart: '<path d="M3 20h18"/><path d="M6.5 20v-6M12 20V6M17.5 20v-9"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.4"/><path d="M16.4 14.6a4.4 4.4 0 0 1 4 4.4"/>',
  bolt: '<path d="M13 2 4.5 13.5H10l-1 8.5L17.5 10H12z"/>',
  mic: '<path d="M12 3.5a2.8 2.8 0 0 1 2.8 2.8v5.4a2.8 2.8 0 0 1-5.6 0V6.3A2.8 2.8 0 0 1 12 3.5z"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  spark: '<path d="M12 3.5 14 9l5.5 2L14 13l-2 5.5L10 13l-5.5-2L10 9z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5S14.4 18.2 12 20.5c-2.4-2.3-3.6-5.1-3.6-8.5S9.6 5.8 12 3.5z"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.5 12a7.5 7.5 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2-1.2L14.7 3h-4l-.4 2.7a7.6 7.6 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7.5 7.5 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7.6 7.6 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
};

/* L'ordre suit le travail : d'abord les commerces et leurs sites, ensuite les
   vidéos, rangées derrière une seule entrée. Réglages reste en bas de la barre. */
const NAV = [
  { id: "dashboard", label: "Accueil", icon: "home" },
  { id: "clients", label: "Clients", icon: "users" },
  { id: "sites", label: "Sites", icon: "globe" },
  { id: "videos", label: "Vidéos", icon: "film", sep: true },
];

/* Les écrans vidéo restent joignables, mais par une seule entrée. */
const ROUTES_VIDEO = ["create", "library", "analytics", "autopilot", "voices", "styles"];

function themeActuel() {
  return document.documentElement.dataset.theme === "sombre" ? "sombre" : "clair";
}

function setTheme(theme) {
  const t = theme === "sombre" ? "sombre" : "clair";
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem("autotoons.theme", t);
  } catch {}
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === t));
}

const ctx = {
  state: null,
  /* Le résumé des commerces, lu une fois par rafraîchissement. */
  fichiers: { liste: [], total: 0, prets: 0, aCompleter: 0, manquantes: 0 },
  api,
  go: (id) => (location.hash = "#/" + id),
  refresh,
  toast,
  renderQueueItem,
  chargerFichiers,
};

function renderSidebar() {
  const s = ctx.state;
  const counts = s?.counts || {};
  const route = currentRoute();
  const nav = NAV.map((it) => {
    const badge =
      it.id === "videos" && counts.queue
        ? `<span class="nav-badge">${counts.queue}</span>`
        : it.id === "clients" && ctx.fichiers?.aCompleter
          ? `<span class="nav-badge">${ctx.fichiers.aCompleter}</span>`
          : "";
    const actif = it.id === route || (it.id === "videos" && ROUTES_VIDEO.includes(route));
    return `<button class="rail-item ${actif ? "on" : ""}" data-route="${it.id}" aria-label="${it.label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[it.icon]}</svg>
      <span class="rail-lb">${esc(it.label)}</span>${badge}
    </button>${it.sep ? '<div class="rail-sep"></div>' : ""}`;
  }).join("");

  const yt = s?.accounts?.youtube?.connected;
  const ytb = s?.accounts?.youtube?.browser;
  const tk = s?.accounts?.tiktok?.connected;
  const tkb = s?.accounts?.tiktok?.browser;
  const setupSteps = s
    ? [
        !!s.settings.channelName && s.settings.channelName !== "ma_chaine",
        s.settings.autopilot.styleIds.length === 1 || s.videos.length > 0,
        !!s.settings.setup?.voiceChosen,
        s.videos.length > 0,
        !!(yt || tk || ytb || tkb || s.settings.autopilot.enabled),
      ]
    : [];
  const ready = setupSteps.filter(Boolean).length;
  const comptes = s?.comptes || [];
  const active = comptes.find((c) => c.active);
  const acctName = active?.name || s?.settings?.channelName || "Montaj";
  const nbReseaux = active?.connected || 0;

  document.getElementById("sidebar").innerHTML = `
    <button class="rail-brand" data-route="dashboard" title="Montaj">
      <span class="rail-logo">🏪</span>
      <span class="rail-marque">
        <span class="rail-name-brand">Montaj</span>
        <span class="rail-sous-titre">Les sites de tes commerces</span>
      </span>
    </button>
    <div class="rail-nav">${nav}</div>
    <div class="rail-foot">
      <div class="rail-dots">
        <span class="dot ${yt || ytb ? "" : "off"}" title="YouTube ${yt ? "connecté" : ytb ? "navigateur" : "non connecté"}"></span>
        <span class="dot ${tk || tkb ? "" : "off"}" title="TikTok ${tk ? "connecté" : tkb ? "navigateur" : "non connecté"}"></span>
      </div>
      <button class="rail-cfg ${route === "settings" ? "on" : ""}" data-route="settings">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS.gear}</svg>
        <span>Réglages</span>
      </button>
    </div>`;
  document.querySelectorAll(".rail-item, .rail-brand, .rail-cfg").forEach((b) => {
    b.onclick = () => ctx.go(b.dataset.route);
  });

  const initial = (acctName || "A").trim().charAt(0).toUpperCase();
  document.getElementById("topbar").innerHTML = `
    <button class="acct" id="acct" title="Changer de compte">
      <span class="acct-ava">${esc(initial)}</span>
      <span class="acct-txt">
        <span class="acct-name">${esc(acctName)}</span>
        <span class="acct-sub">${comptes.length || 1} compte${comptes.length > 1 ? "s" : ""} · ${nbReseaux} réseau${nbReseaux > 1 ? "x" : ""}</span>
      </span>
      <span class="acct-caret">▾</span>
    </button>
    <div class="topbar-right">
      <div class="topbar-stats">
        <span><b>${ctx.fichiers?.total ?? 0}</b> commerces</span>
        <span><b>${ctx.fichiers?.prets ?? 0}</b> sites prêts</span>
        <span><b>${ctx.fichiers?.aCompleter ?? 0}</b> fiches à compléter</span>
      </div>
      <div class="theme-switch">
        <button class="theme-opt" data-theme-set="clair">Clair</button>
        <button class="theme-opt" data-theme-set="sombre">Sombre</button>
      </div>
    </div>`;
  document.querySelectorAll("[data-theme-set]").forEach((b) => {
    b.onclick = () => setTheme(b.dataset.themeSet);
  });
  setTheme(themeActuel());
  const acct = document.getElementById("acct");
  if (acct) acct.onclick = (e) => {
    e.stopPropagation();
    openCompteMenu(acct);
  };
}

/* ---------------- changement de compte ---------------- */

let compteMenuOpenedAt = 0;

function removeCompteMenu() {
  document.querySelector(".compte-menu")?.remove();
}

/** Fermeture au clic extérieur, avec un délai pour ignorer le clic d'ouverture. */
function closeCompteMenu() {
  if (Date.now() - compteMenuOpenedAt < 350) return;
  removeCompteMenu();
}

document.addEventListener("click", closeCompteMenu);

function openCompteMenu(anchor) {
  removeCompteMenu();
  compteMenuOpenedAt = Date.now();
  const s = ctx.state;
  const list = s.comptes || [];
  const m = document.createElement("div");
  m.className = "compte-menu";
  m.innerHTML = `
    <div class="compte-head">Tes comptes</div>
    ${list
      .map(
        (c) => `<button class="compte-item ${c.active ? "on" : ""}" data-switch="${c.id}">
          <span class="compte-avatar">${esc((c.name || "?").trim().charAt(0).toUpperCase())}</span>
          <span class="compte-info">
            <span class="compte-name">${esc(c.name)}</span>
            <span class="small dim">@${esc(c.channelName)} · ${c.connected} réseau${c.connected > 1 ? "x" : ""}</span>
          </span>
          ${c.active ? `<span class="good">✓</span>` : ""}
        </button>`
      )
      .join("")}
    <div class="compte-sep"></div>
    <button class="compte-item" data-new>＋ Nouveau compte</button>
    <button class="compte-item" data-manage>⚙ Gérer les comptes</button>`;
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 292)) + "px";
  m.style.top = r.bottom + 8 + "px";
  m.addEventListener("click", (e) => e.stopPropagation());

  m.querySelectorAll("[data-switch]").forEach((b) => {
    b.onclick = async () => {
      if (b.classList.contains("on")) return removeCompteMenu();
      try {
        await api("/api/comptes/switch", { method: "POST", body: { id: b.dataset.switch } });
        removeCompteMenu();
        await refresh();
        renderView();
        toast("Compte changé.", "ok");
      } catch (err) {
        toast(err.message, "err");
      }
    };
  });
  m.querySelector("[data-new]").onclick = () => {
    removeCompteMenu();
    modal(
      `<div class="card-head"><div class="card-title">Nouveau compte</div></div>
       <div class="field" style="margin-top:10px"><label class="label">Nom du compte</label>
       <input class="input" id="cname" placeholder="Studio 2" /></div>
       <div class="hint" style="margin-top:8px">Chaque compte garde son nom de chaîne et ses connexions aux réseaux.</div>
       <div class="row end" style="margin-top:16px"><button class="btn" id="ccancel">Annuler</button><button class="btn btn-primary" id="cok">Créer</button></div>`,
      {
        onMount(el, close) {
          const input = el.querySelector("#cname");
          input.focus();
          el.querySelector("#ccancel").onclick = close;
          el.querySelector("#cok").onclick = async () => {
            const name = input.value.trim();
            if (!name) return toast("Donne un nom au compte.", "err");
            try {
              await api("/api/comptes", { method: "POST", body: { name } });
              close();
              await refresh();
              renderView();
              toast("Compte créé : " + name, "ok");
            } catch (err) {
              toast(err.message, "err");
            }
          };
        },
      }
    );
  };
  m.querySelector("[data-manage]").onclick = () => {
    removeCompteMenu();
    ctx.go("settings");
  };
}

function currentRoute() {
  const r = (location.hash.replace(/^#\/?/, "").split("?")[0]) || "dashboard";
  return ROUTES[r] ? r : "dashboard";
}

/* Le résumé des commerces sert à la barre et au tableau de bord : une seule
   lecture, mise à jour à chaque rafraîchissement. */
async function chargerFichiers() {
  try {
    const { clients: liste } = await api("/api/clients");
    const aCompleter = liste.filter((c) => c.manquent > 0).length;
    ctx.fichiers = {
      liste,
      total: liste.length,
      prets: liste.filter((c) => c.manquent === 0 && c.siteAt).length,
      aCompleter,
      manquantes: liste.reduce((n, c) => n + (c.manquent || 0), 0),
    };
  } catch {
    ctx.fichiers = { liste: [], total: 0, prets: 0, aCompleter: 0, manquantes: 0 };
  }
  return ctx.fichiers;
}

async function refresh() {
  ctx.state = await api("/api/state");
  await chargerFichiers();
  renderSidebar();
}

let renderingView = false;
async function renderView() {
  if (renderingView) return;
  renderingView = true;
  const el = document.getElementById("view");
  const route = currentRoute();
  try {
    renderSidebar();
    el.innerHTML = "";
    await ROUTES[route].mount(el, ctx);
    window.scrollTo({ top: 0 });
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="empty"><div class="big">⚠️</div><b>${e.message}</b><div class="small" style="margin-top:8px">Regarde le terminal du serveur pour le détail.</div></div>`;
  } finally {
    renderingView = false;
  }
}

window.addEventListener("hashchange", renderView);

/* ---------------- file de rendu automatique ---------------- */

function pill(show, text, progress) {
  const el = document.getElementById("render-pill");
  if (!show) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  document.getElementById("render-pill-text").textContent = text;
  document.getElementById("render-pill-bar").style.width = Math.round((progress || 0) * 100) + "%";
}

async function renderQueueItem(video, { silent = false } = {}) {
  const s = ctx.state;
  const style = s.styles.find((x) => x.id === video.styleId) || s.styles[0];
  pill(true, "Rendu : " + video.title.slice(0, 34) + "…", 0);
  try {
    await renderAndUpload(video, style, s.settings, {
      onProgress: (p, label) => pill(true, label || "Rendu…", p),
    });
    if (!silent) toast(`Vidéo prête : <b>${video.title}</b>`, "ok");
    await refresh();
  } finally {
    pill(false);
  }
}

let pumpBusy = false;
async function pumpQueue() {
  if (pumpBusy || isRendering() || !ctx.state) return;
  pumpBusy = true;
  try {
    const { queue } = await api("/api/queue");
    if (queue && queue.length) {
      const v = queue[queue.length - 1];
      await renderQueueItem(v);
      if (currentRoute() === "library") renderView();
    }
  } catch (e) {
    console.warn("queue", e);
  } finally {
    pumpBusy = false;
  }
}

export { renderQueueItem };

/* ---------------- boot ---------------- */

(async () => {
  installTap();
  try {
    await refresh();
  } catch (e) {
    document.getElementById("view").innerHTML = `<div class="empty"><div class="big">🔌</div><b>Serveur injoignable</b><div class="small">${e.message}</div></div>`;
    return;
  }
  if (!location.hash) location.hash = "#/dashboard";
  renderView();
  setInterval(pumpQueue, 12000);
  setTimeout(pumpQueue, 3000);
  setInterval(async () => {
    try {
      const s = await api("/api/state");
      ctx.state.counts = s.counts;
      ctx.state.accounts = s.accounts;
      renderSidebar();
    } catch {}
  }, 30000);
})();
