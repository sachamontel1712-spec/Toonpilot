export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function fmt(n) {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(".0", "") + " M";
  if (n >= 1_000) return (n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(".0", "") + " k";
  return String(Math.round(n));
}

export function timeAgo(iso) {
  if (!iso) return "—";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "—";
  const s = Math.round((Date.now() - d) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 604800) return `il y a ${Math.floor(s / 86400)} j`;
  return new Date(iso).toLocaleDateString("fr-FR");
}

export function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function fmtDur(ms) {
  if (!ms) return "—";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function esc(s = "") {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/**
 * Retour de clic : une onde part du point cliqué sur chaque bouton, chip ou onglet.
 * Une seule installation pour toute l'app, y compris pour les boutons créés ensuite.
 */
export function installTap() {
  if (typeof window === "undefined" || window.__tapInstalled) return;
  window.__tapInstalled = true;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const el = e.target instanceof Element ? e.target.closest("button:not(.rail-item), .chip, .tab") : null;
      if (!el || el.disabled) return;
      const r = el.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 0.95;
      const wave = document.createElement("span");
      wave.className = "tap-wave";
      wave.style.width = wave.style.height = size + "px";
      wave.style.left = e.clientX - r.left - size / 2 + "px";
      wave.style.top = e.clientY - r.top - size / 2 + "px";
      el.appendChild(wave);
      setTimeout(() => wave.remove(), 540);
    },
    { passive: true }
  );
}

export function toast(msg, type = "") {
  const root = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.innerHTML = msg;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity .3s";
    setTimeout(() => el.remove(), 320);
  }, type === "err" ? 7000 : 4200);
}

export function modal(contentHtml, { onMount } = {}) {
  const root = document.getElementById("modal-root");
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal">${contentHtml}</div>`;
  const close = () => bg.remove();
  bg.addEventListener("click", (e) => {
    if (e.target === bg) close();
  });
  document.addEventListener("keydown", function onKey(e) {
    if (e.key === "Escape") {
      close();
      document.removeEventListener("keydown", onKey);
    }
  });
  root.appendChild(bg);
  onMount?.(bg.querySelector(".modal"), close);
  return { close, el: bg.querySelector(".modal") };
}

export function statusBadge(status) {
  const map = {
    draft: ["draft", "brouillon"],
    needs_render: ["queue", "à rendre"],
    rendering: ["queue", "rendu…"],
    ready: ["ready", "prête"],
    published: ["pub", "publiée"],
    failed: ["fail", "erreur"],
  };
  const [cls, label] = map[status] || ["draft", status];
  return `<span class="badge ${cls}">${label}</span>`;
}

export function paletteCss(style) {
  const p = style.palette;
  return `background:linear-gradient(150deg,${p.bg1},${p.bg2} 70%,${p.bg1});border-color:${p.accent}44`;
}
