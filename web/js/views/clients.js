import { api } from "../api.js";
import { esc, toast, modal, timeAgo } from "../ui.js";

/**
 * « Clients » : la fiche d'un commerce, et le site qui en sort.
 *
 * Le site est écrit dès la création de la fiche, avec ce qui est déjà public et
 * sûr ; le reste est marqué « à compléter » sur la page. Chaque réponse réécrit
 * la page.
 *
 * L'écran ne devine rien : le modèle (niches/fiches/modele.json) dit le genre
 * (`court`, `long`, `liste`), la saisie (`texte`, `email`, `tel`, `horaire`,
 * `choix`, `case`, `liste`, `liste-simple`, `photos`), les sous-champs par leur
 * nom lisible, le drapeau `horsSite`, et le compte officiel. Le serveur relit le
 * modèle à chaque appel, avec les réponses de la fiche.
 */

/* L'app répond sur ce PC, pas depuis le téléphone du réseau local. */
const surCePoste = () => /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);

const ETATS = ["public_sur", "a_demander", "manquant"];
const ETAT_LABEL = { public_sur: "Public et sûr", a_demander: "À demander", manquant: "Manquant" };

function ficheId() {
  const q = location.hash.split("?")[1] || "";
  return new URLSearchParams(q).get("fiche") || "";
}

const enregistreurs = new Map();

/* ---------------- valeurs ---------------- */

function vaut(v) {
  if (Array.isArray(v)) return v.length > 0;
  return String(v ?? "").trim() !== "";
}

function texteDe(v) {
  return Array.isArray(v) ? "" : String(v ?? "");
}

/** Ce que l'écran doit dessiner : la saisie du modèle, sinon une déduction. */
function saisieDe(q) {
  if (q.saisie) return q.saisie;
  if (q.genre === "liste") return Array.isArray(q.valeur) && q.valeur.some((x) => x && typeof x === "object") ? "liste" : "liste-simple";
  if (q.genre === "long") return "texte";
  if (Array.isArray(q.valeur)) return "liste-simple";
  return "texte";
}

/* ---------------- enregistrement ---------------- */

/* Une sauvegarde en attente : sa valeur, et de quoi la lancer sans attendre. */
const attentes = new Map();

/** La sortie du champ envoie la réponse tout de suite. Rend vrai si elle partait. */
async function sauverToutDeSuite(cle) {
  const a = attentes.get(cle);
  if (!a) return false;
  clearTimeout(enregistreurs.get(cle));
  attentes.delete(cle);
  await enregistrerMaintenant(...a);
  return true;
}

function planifierSave(ctx, clientId, root, question, valeur, etatForce) {
  const cle = question.id;
  clearTimeout(enregistreurs.get(cle));
  attentes.set(cle, [ctx, clientId, root, question, valeur, etatForce]);
  root.__attente = (root.__attente || 0) + 1;
  const t = setTimeout(async () => {
    attentes.delete(cle);
    const select = root.querySelector(`[data-etat="${question.id}"]`);
    let etat = etatForce || (select ? select.value : "a_demander");
    // une réponse tapée vient du commerçant : elle passe « public et sûr »
    if (vaut(valeur) && etat === "a_demander") {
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
    } finally {
      root.__attente = Math.max(0, (root.__attente || 0) - 1);
      if (root.__apresSauvegarde) root.__apresSauvegarde();
    }
  }, 600);
  enregistreurs.set(cle, t);
}
/** Le même enregistrement, sans attendre la fin de la frappe. */
async function enregistrerMaintenant(ctx, clientId, root, question, valeur, etatForce) {
  root.__attente = (root.__attente || 0) + 1;
  const select = root.querySelector(`[data-etat="${question.id}"]`);
  let etat = etatForce || (select ? select.value : "a_demander");
  // une réponse tapée vient du commerçant : elle passe « public et sûr »
  if (vaut(valeur) && etat === "a_demander") {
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
  } catch (e) {
    if (pastille) pastille.textContent = "!";
    toast(e.message, "err");
  } finally {
    root.__attente = Math.max(0, (root.__attente || 0) - 1);
    if (root.__apresSauvegarde) root.__apresSauvegarde();
  }
}


function majProgression(root, ecran) {
  if (!ecran) return;
  const n = root.querySelector("#prog-num");
  if (n) n.textContent = String(ecran.repondues);
  const bn = root.querySelector("#barre-num");
  if (bn) bn.textContent = String(ecran.repondues);
  const d = root.querySelector("#prog-total");
  if (d) d.textContent = String(ecran.total);
  const bt = root.querySelector("#barre-total");
  if (bt) bt.textContent = String(ecran.total);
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

/* ---------------- dessin d'un champ selon la saisie ---------------- */

/** Les questions dont la réponse est un nombre : le téléphone ouvre alors le
    clavier des chiffres. Les horaires gardent les lettres (h, –), donc le
    clavier normal : un pavé numérique ne pourrait pas les écrire. */
const CLAVIER = {
  telephone: "tel",
  codePostal: "numeric",
  m_siret: "numeric",
  m_tva: "numeric",
  m_hebergeurTel: "tel",
};

function champSimple(q, saisie) {
  const id = esc(q.id);
  const v = texteDe(q.valeur);
  const clavier = CLAVIER[q.id] ? ` inputmode="${CLAVIER[q.id]}"` : "";
  if (saisie === "email") return `<input class="input" type="email" inputmode="email" autocomplete="email" data-input="${id}" value="${esc(v)}" placeholder="contact@exemple.fr" />`;
  if (saisie === "tel" || CLAVIER[q.id] === "tel")
    return `<input class="input" type="tel" inputmode="tel" autocomplete="tel" data-input="${id}" value="${esc(v)}" placeholder="02 47 00 00 00" />`;
  if (saisie === "horaire") return `<input class="input" data-input="${id}" value="${esc(v)}" placeholder="9h–12h30, 14h–19h" />`;
  if (saisie === "case") {
    const coché = v === "oui" || v === "true" || v === "1";
    return `<label class="small" style="display:flex;align-items:center;gap:8px">
      <input type="checkbox" data-case="${id}" ${coché ? "checked" : ""} /> Oui</label>`;
  }
  if (saisie === "choix" && Array.isArray(q.options) && q.options.length) {
    return `<select class="input" data-input="${id}">
      <option value="">—</option>
      ${q.options.map(([cle, nom]) => `<option value="${esc(cle)}" ${v === cle ? "selected" : ""}>${esc(nom)}</option>`).join("")}
    </select>`;
  }
  if (q.genre === "long" || saisie === "liste-simple" || saisie === "texte-long") {
    const texte = Array.isArray(q.valeur) ? q.valeur.join("\n") : v;
    return `<textarea class="textarea" rows="${Array.isArray(q.valeur) ? 4 : 3}" data-input="${id}" placeholder="${
      Array.isArray(q.valeur) ? "Une ligne par élément" : ""
    }">${esc(texte)}</textarea>`;
  }
  return `<input class="input"${clavier} data-input="${id}" value="${esc(v)}" placeholder="${esc(q.genre === "court" ? "" : "")}" />`;
}

/** Une liste : une ligne par élément, avec les sous-champs nommés du modèle. */
function champListe(q) {
  const champs = Array.isArray(q.champs) && q.champs.length
    ? q.champs
    : [{ cle: "nom", nom: "Nom", genre: "court" }, { cle: "prix", nom: "Prix", genre: "court" }];
  const lignes = Array.isArray(q.valeur) ? q.valeur : [];
  return `<div data-liste="${esc(q.id)}" data-champs="${esc(JSON.stringify(champs.map((c) => c.cle)))}">
    <div data-lignes="${esc(q.id)}">
      ${
        lignes.length
          ? lignes.map((ligne) => HTMLligne(q.id, champs, ligne || {})).join("")
          : HTMLligne(q.id, champs, {})
      }
    </div>
    <button class="btn btn-sm" type="button" data-ajout="${esc(q.id)}">＋ Ajouter une ligne</button>
  </div>`;
}

function HTMLligne(questionId, champs, ligne) {
  return `<div class="row" data-ligne="${esc(questionId)}" style="align-items:flex-end;gap:8px;margin-bottom:8px;flex-wrap:wrap">
    ${champs
      .map((c) => {
        const v = ligne && ligne[c.cle] != null ? String(ligne[c.cle]) : "";
        const large = c.genre === "long" ? "flex:2 1 220px" : "flex:1 1 130px";
        const type = c.genre === "case" ? "checkbox" : "text";
        const clavier = c.cle === "prix" ? ' inputmode="decimal"' : c.cle === "date" ? ' inputmode="numeric"' : "";
        return `<label class="small" style="${large};min-width:110px">
          <span class="muted" style="display:block;margin-bottom:2px">${esc(c.nom)}</span>
          ${
            type === "checkbox"
              ? `<input type="checkbox" data-champ="${esc(c.cle)}" ${v === "oui" || v === "true" ? "checked" : ""} />`
              : `<input class="input"${clavier} data-champ="${esc(c.cle)}" value="${esc(v)}" />`
          }
        </label>`;
      })
      .join("")}
    <button class="btn btn-sm btn-ghost" type="button" data-retire-ligne="1" title="Retirer cette ligne">✕</button>
  </div>`;
}

/* Les six rôles d'une photo, dans l'ordre de la page. Le rôle est choisi, il
   ne se déduit pas du rang d'ajout. Une photo sans rôle est « à classer » :
   elle s'affiche quand même, après celles qui en ont un. */
const ROLES_PHOTO = [
  { cle: "facade", titre: "Façade" },
  { cle: "interieur", titre: "Intérieur" },
  { cle: "produit", titre: "Produit ou prestation" },
  { cle: "equipe", titre: "L'équipe" },
  { cle: "detail", titre: "Un détail" },
  { cle: "avant", titre: "Avant / après" },
];

function roleValide(cle) {
  return ROLES_PHOTO.some((r) => r.cle === cle) ? cle : "";
}

/* L'ordre du site : la façade d'abord, puis les rôles dans leur ordre, puis les
   photos à classer, dans l'ordre choisi. */
function ordonnerPhotos(liste) {
  const rang = (p) => ROLES_PHOTO.findIndex((r) => r.cle === roleValide(p.role));
  const avec = liste.filter((p) => roleValide(p.role)).sort((a, b) => rang(a) - rang(b));
  const sans = liste.filter((p) => !roleValide(p.role));
  return [...avec, ...sans];
}

/* Sur la page : une seule photo par rôle, la première de ce rôle. */
function surPagePhotos(liste) {
  const vus = new Set();
  const out = [];
  for (const p of ordonnerPhotos(liste)) {
    const role = roleValide(p.role);
    if (role) {
      if (vus.has(role)) continue;
      vus.add(role);
    }
    out.push(p);
  }
  return out.slice(0, 6);
}

/** Les photos : le fichier, ce qu'on voit, le rôle choisi et l'ordre. Une photo
    sans description ne part pas. */
function champPhotos(q) {
  const photos = Array.isArray(q.valeur) ? q.valeur.filter((p) => p && p.src) : [];
  const utilisees = surPagePhotos(photos);
  const principale = utilisees[0] || null;
  const aClasser = photos.filter((p) => !roleValide(p.role)).length;
  const doubles = ROLES_PHOTO.map((r) => ({
    role: r,
    n: photos.filter((p) => roleValide(p.role) === r.cle).length,
  })).filter((x) => x.n > 1);
  /* Le poids réel de la copie servie : la grande pour la principale, la 900 px
     pour les autres. Une photo au plafond est dite en une ligne. */
  const auPlafond = photos.filter((p) => p.grande && Number(p.grande.octets) >= 300 * 1024 * 0.95).length;
  const notes = [
    aClasser ? `${aClasser} photo${aClasser > 1 ? "s" : ""} à classer : elle${aClasser > 1 ? "s s'affichent" : " s'affiche"} après celles qui ont un rôle.` : "",
    ...doubles.map((d) => `Deux photos en ${d.role.titre} : la première est utilisée.`),
    auPlafond ? `${auPlafond} photo${auPlafond > 1 ? "s" : ""} au plafond de 300 ko : la qualité a déjà été baissée au maximum.` : "",
  ].filter(Boolean);
  return `<div data-photos="${esc(q.id)}">
    ${notes.length ? `<div class="small" style="margin-bottom:8px">${notes.map((n) => esc(n)).join("<br>")}</div>` : ""}
    <div class="grid c3" style="gap:10px;margin-bottom:10px">
      ${photos
        .map(
          (p) => {
            const surLaPage = utilisees.includes(p);
            /* La largeur de l'original est connue : sous 1 600 px, le serveur
               ne fabrique pas de grande copie, et l'app le dit. */
            const largeur = Number(p.largeur) || 0;
            const grande = p.grande && Number(p.grande.octets) ? p.grande : null;
            const octets = grande ? Number(grande.octets) : Number(p.poids) || 0;
            const poids = octets ? ` · ${Math.round(octets / 1024)} ko` : "";
            const largeurCopie = grande && Number(grande.largeur) ? Number(grande.largeur) : 0;
            const reduite = largeurCopie && largeur && largeurCopie < largeur ? ` · réduite à ${largeurCopie} px pour rester légère` : "";
            const note = p === principale
              ? "Photo principale du site" + poids + reduite +
                (largeur && largeur < 1600 && !reduite
                  ? ` · ${largeur} px de large : elle reste à cette taille, le site ne l'agrandit pas`
                  : "")
              : surLaPage + poids
                ? "Sur la page"
                : "Reste dans la fiche : deux photos portent ce rôle, ou six sont déjà sur la page.";
            return `<div class="card" style="padding:8px" data-photo-carte="${esc(p.src)}">
        <img src="${esc(p.src)}" alt="${esc(p.alt || "")}" style="width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;display:block;background:var(--panel-2)" />
        <div class="small" style="margin-top:6px">${esc(p.alt || "")}</div>
        <div class="small muted">${esc(p.metier || "métier non précisé")}</div>
        <label class="small" style="display:block;margin-top:6px"><span class="muted" style="display:block;margin-bottom:2px">Rôle sur la page</span>
          <select class="input" data-photo-role="${esc(p.src)}">
            <option value=""${roleValide(p.role) ? "" : " selected"}>À classer</option>
            ${ROLES_PHOTO.map((r) => `<option value="${r.cle}"${roleValide(p.role) === r.cle ? " selected" : ""}>${r.titre}</option>`).join("")}
          </select></label>
        <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
          <button class="btn btn-sm btn-ghost" type="button" data-photo-haut="${esc(p.src)}" aria-label="Monter la photo" title="Monter" style="min-width:44px;min-height:44px">↑</button>
          <button class="btn btn-sm btn-ghost" type="button" data-photo-bas="${esc(p.src)}" aria-label="Descendre la photo" title="Descendre" style="min-width:44px;min-height:44px">↓</button>
          <button class="btn btn-sm btn-ghost" type="button" data-retire-photo="${esc(p.src)}" style="min-height:44px">Retirer</button>
        </div>
        <div class="small muted" style="margin-top:4px">${esc(note)}</div>
      </div>`;
          }
        )
        .join("")}
    </div>
    ${photos.length ? "" : `<div class="small muted" style="margin-bottom:8px">Aucune photo complète : la page dit que les photos arriveront. Aucune image générique n'est mise à la place.</div>`}
    <div class="grid c3" style="gap:8px;align-items:end">
      <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Fichier (JPG, PNG, WebP)</span>
        <input class="input" type="file" accept="image/jpeg,image/png,image/webp" data-photo-fichier /></label>
      <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Ce qu'on voit sur la photo</span>
        <input class="input" data-photo-alt placeholder="Devanture et vitrine, le matin" /></label>
      <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Métier concerné (facultatif)</span>
        <input class="input" data-photo-metier placeholder="boulanger" /></label>
    </div>
    <button class="btn btn-primary btn-sm" type="button" data-photo-ajout style="margin-top:10px">＋ Ajouter la photo</button>
  </div>`;
}

function champHtml(q) {
  const saisie = saisieDe(q);
  if (saisie === "photos") return champPhotos(q);
  if (saisie === "liste") return champListe(q);
  return champSimple(q, saisie);
}

/* ---------------- blocs ---------------- */

function blocGroupe(g, suivant) {
  const vues = g.questions.filter((q) => !q.horsSite);
  if (!vues.length) return "";
  const repondues = vues.filter((q) => q.etat === "public_sur" && vaut(q.valeur)).length;
  return `<details class="card groupe" style="margin-bottom:12px" data-groupe="${esc(g.id)}" id="gr-${esc(g.id)}" open>
    <summary class="card-head">
      <div>
        <div class="card-title">${esc(g.titre)}</div>
        ${g.quand ? `<div class="card-sub">${esc(g.quand)}${g.aide ? " · " + esc(g.aide) : ""}</div>` : ""}
      </div>
      <span class="small muted" style="display:flex;gap:8px;align-items:center;flex:none">
        <span>${repondues}/${vues.length}</span>
        <span class="gr-chev" aria-hidden="true">▸</span>
      </span>
    </summary>
    <div class="gr-corps">
    ${vues
      .map(
        (q) => `<div class="field" style="margin-top:12px" data-q="${esc(q.id)}">
        <label class="label" style="display:flex;justify-content:space-between;gap:10px;align-items:baseline">
          <span>${esc(q.question)}</span>
          <span class="small" style="display:flex;gap:6px;align-items:center">
            <span class="small muted" data-save="${esc(q.id)}"></span>
            <select class="input etat-sel" data-etat="${esc(q.id)}">
              ${ETATS.map((e) => `<option value="${e}" ${q.etat === e ? "selected" : ""}>${ETAT_LABEL[e]}</option>`).join("")}
            </select>
          </span>
        </label>
        ${champHtml(q)}
      </div>`
      )
      .join("")}
    </div>
    ${
      suivant
        ? `<button class="btn btn-sm gr-suivant" type="button" data-suivant="${esc(suivant.id)}">Groupe suivant : ${esc(suivant.titre)} →</button>`
        : ""
    }
  </details>`;
}

function blocNotes(notes, groupes) {
  if (!notes.length) return "";
  const parId = new Map();
  for (const g of groupes) for (const q of g.questions) parId.set(q.id, q);
  return `<div class="card" style="margin-bottom:12px" data-notes="1">
    <div class="card-head"><div>
      <div class="card-title">Au rendez-vous : à demander au commerçant</div>
      <div class="card-sub">${notes.length === 1 ? "Une question" : notes.length + " questions"} hors site, dont l'activité en une phrase. Elles restent dans la fiche, elles n'entrent jamais dans la page.</div>
    </div><span class="badge draft">${notes.length}</span></div>
    ${notes
      .map((n) => {
        const q = parId.get(n.id) || n;
        return `<div class="field" style="margin-top:12px">
          <label class="label">${esc(n.question)}</label>
          <input class="input" data-input="${esc(n.id)}" value="${esc(texteDe(q.valeur))}" placeholder="Note pour toi" />
          <span class="hint">Hors site : cette réponse n'apparaît pas dans la page.</span>
        </div>`;
      })
      .join("")}
  </div>`;
}


/* ---------------- la feuille d'appel ---------------- */

/* Quatre blocs, dans l'ordre d'un appel. Une question répondue ne revient pas ;
   une question marquée « il ne sait pas » ou « à rappeler » s'en va aussi, et
   reste dans la fiche. */
function HTMLappel(appel, nom) {
  if (!appel) return "";
  const ess = appel.essentielles || [];
  const dire = (t) =>
    esc(String(t).replace("{nom}", nom || "…").replace("{rdvJour}", "…").replace("{rdvHeure}", "…"));
  return `<details class="card appel" style="margin-bottom:12px" data-appel="1">
    <summary class="appel-tete">
      <span class="card-title">Feuille d'appel</span>
      <span class="small muted">Ouvrir pendant l'appel</span>
    </summary>
    <p class="appel-ligne" data-appel-ligne="1"><b>${appel.repondues} / ${appel.total} répondu</b> · ${ess.length} ${ess.length === 1 ? "essentielle manquante" : "essentielles manquantes"}${appel.marquees ? ` · ${appel.marquees} marquée${appel.marquees > 1 ? "s" : ""}` : ""}</p>
    ${ess.length ? `<p class="small appel-noms" data-appel-noms="1">Il manque : ${nomsManques(ess)}</p>` : '<p class="small good" data-appel-noms="1">Tout ce que le site attend est là.</p>'}
    ${appel.marquees ? `<p class="small muted" data-appel-marquees="1">${appel.marquees} ${appel.marquees === 1 ? "question marquée" : "questions marquées"} : elles reviennent après l'appel.</p>` : ""}
    ${(appel.blocs || [])
      .map(
        (b) => `<details class="appel-bloc" data-bloc="${esc(b.id)}" open>
      <summary><span class="appel-titre">${esc(b.titre)}</span><span class="small muted">${b.repondues} / ${b.total}</span></summary>
      <p class="small muted appel-aide">${esc(b.aide)}</p>
      ${(b.dit || []).map((d) => `<p class="appel-dit">« ${dire(d)} »</p>`).join("")}
      ${
        b.photos && appel.photos
          ? `<p class="appel-photos">Photos, avec la phrase : « ${esc(appel.photos.phrase)} »</p>
        <ul class="appel-liste">${appel.photos.photos.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`
          : ""
      }
      ${
        b.posees.length
          ? b.posees.map((q) => HTMLappelQuestion(q)).join("")
          : '<p class="small good">Tout est répondu dans ce bloc.</p>'
      }
    </details>`
      )
      .join("")}
  </details>`;
}

/* Les manques, nommés une fois par groupe : « Horaires (7), Spécialité, Photos ». */
function nomsManques(ess) {
  const par = new Map();
  for (const e of ess) {
    const cle = e.groupe || e.court;
    const vu = par.get(cle) || { nom: cle, n: 0 };
    vu.n += 1;
    par.set(cle, vu);
  }
  const parts = [...par.values()].map((v) => (v.n > 1 ? `${esc(v.nom)} (${v.n})` : esc(v.nom)));
  const courts = ess.length <= 3 ? ess.map((e) => esc(e.court)) : parts;
  return courts.join(", ") + ".";
}

function HTMLappelQuestion(q) {
  const deja = q.etat === "ne_sait_pas" ? "Il ne sait pas" : q.etat === "a_rappeler" ? "À rappeler" : "";
  return `<div class="appel-q" data-appel-q="${esc(q.id)}">
    <label class="appel-label" for="appel-${esc(q.id)}">${esc(q.court)}${
      q.essentielle ? ' <span class="appel-ess">essentiel</span>' : ""
    }</label>
    <input class="input appel-input" id="appel-${esc(q.id)}" data-appel-input="${esc(q.id)}" value="${esc(deja)}" placeholder="La réponse, pendant l'appel" />
    <div class="appel-marques">
      <button class="btn appel-marque" type="button" data-marque="ne_sait_pas" data-q="${esc(q.id)}">Il ne sait pas</button>
      <button class="btn appel-marque" type="button" data-marque="a_rappeler" data-q="${esc(q.id)}">À rappeler</button>
    </div>
  </div>`;
}

async function sauverAppel(root, ctx, clientId, question, valeur, etat) {
  try {
    await api(`/api/clients/${clientId}/answers`, { method: "POST", body: { id: question.id, valeur, etat } });
    await rafraichirAppel(root, ctx, clientId);
    rafraichirApercu(root);
  } catch (e) {
    toast(e.message, "err");
  }
}

async function rafraichirAppel(root, ctx, clientId) {
  const carte = root.querySelector("[data-appel]");
  if (!carte) return;
  const { ecran } = await api(`/api/clients/${clientId}`);
  const nom = String(ecran.groupes.flatMap((g) => g.questions).find((q) => q.id === "nom")?.valeur || "");
  carte.outerHTML = HTMLappel(ecran.appel, nom);
  brancherAppel(root, ctx, clientId);
}

function brancherAppel(root, ctx, clientId) {
  const carte = root.querySelector("[data-appel]");
  if (!carte) return;
  const questions = new Map();
  for (const g of (root.__groupes || [])) for (const q of g.questions) questions.set(q.id, q);
  carte.querySelectorAll("[data-appel-input]").forEach((champ) => {
    champ.onchange = () => {
      const q = { id: champ.dataset.appelInput };
      sauverAppel(root, ctx, clientId, q, champ.value.trim(), champ.value.trim() ? "public_sur" : undefined);
    };
  });
  carte.querySelectorAll("[data-marque]").forEach((bouton) => {
    bouton.onclick = () => {
      const q = { id: bouton.dataset.q };
      bouton.disabled = true;
      sauverAppel(root, ctx, clientId, q, undefined, bouton.dataset.marque);
    };
  });
}

/* ---------------- actions ---------------- */

/* Pendant un appel, un seul groupe est ouvert : le suivant est à un geste.
   Sur un grand écran, tous les groupes restent ouverts. */
function brancherGroupes(root) {
  const groupes = [...root.querySelectorAll("details[data-groupe]")];
  if (!groupes.length) return;
  const etroit = () => matchMedia("(max-width: 900px)").matches;
  const ouvrir = (cible) => {
    for (const d of groupes) if (d !== cible) d.open = false;
    cible.open = true;
  };
  /* Le premier groupe qui attend une réponse : c'est là que l'appel reprend. */
  if (etroit()) {
    const enAttente = groupes.find((d) =>
      [...d.querySelectorAll("[data-input]")].some((champ) => !champ.value.trim()),
    );
    ouvrir(enAttente || groupes[0]);
  }
  for (const d of groupes) {
    d.addEventListener("toggle", () => {
      if (d.open && etroit()) for (const x of groupes) if (x !== d) x.open = false;
    });
  }
  root.querySelectorAll("[data-suivant]").forEach((b) => {
    b.onclick = () => {
      const cible = root.querySelector('details[data-groupe="' + b.dataset.suivant + '"]');
      if (!cible) return;
      ouvrir(cible);
      b.blur();
      cible.scrollIntoView({ block: "start", behavior: "smooth" });
    };
  });
}

function rafraichirApercu(root) {
  const frame = root.querySelector("#apercu");
  if (frame) frame.src = frame.src.split("?")[0] + "?v=" + Date.now();
}

function brancherChamps(root, ctx, id, ecran) {
  const questions = ecran.groupes.flatMap((g) => g.questions);

  // champs simples : enregistrement automatique
  for (const q of questions) {
    const champ = root.querySelector(`[data-input="${q.id}"]`);
    const boite = root.querySelector(`[data-case="${q.id}"]`);
    const select = root.querySelector(`[data-etat="${q.id}"]`);
    if (champ) {
      champ.oninput = () => planifierSave(ctx, id, root, q, champ.value);
      champ.onchange = () => planifierSave(ctx, id, root, q, champ.value);
    }
    if (boite) boite.onchange = () => planifierSave(ctx, id, root, q, boite.checked ? "oui" : "");
    if (select) select.onchange = () => planifierSave(ctx, id, root, q, undefined, select.value);

    // listes : lecture des lignes
    const liste = root.querySelector(`[data-liste="${q.id}"]`);
    if (liste) {
      const lire = () => {
        const lignes = [];
        for (const ligne of root.querySelectorAll(`[data-ligne="${q.id}"]`)) {
          const o = {};
          ligne.querySelectorAll("[data-champ]").forEach((c) => {
            o[c.dataset.champ] = c.type === "checkbox" ? (c.checked ? "oui" : "") : c.value.trim();
          });
          if (Object.values(o).some((v) => String(v).trim() !== "")) lignes.push(o);
        }
        return lignes;
      };
      const enregistrer = () => planifierSave(ctx, id, root, q, lire());
      liste.querySelectorAll("[data-champ]").forEach((c) => (c.oninput = enregistrer));
      liste.querySelector("[data-ajout]")?.addEventListener("click", () => {
        const champs = (q.champs && q.champs.length
          ? q.champs
          : [{ cle: "nom", nom: "Nom", genre: "court" }, { cle: "prix", nom: "Prix", genre: "court" }]);
        const zone = root.querySelector(`[data-lignes="${q.id}"]`);
        zone.insertAdjacentHTML("beforeend", HTMLligne(q.id, champs, {}));
        zone.querySelector("[data-ligne]:last-child [data-champ]")?.focus();
        brancherLignes(root, q, lire, enregistrer);
      });
      brancherLignes(root, q, lire, enregistrer);
    }

    // photos : envoi d'un fichier avec sa description
    const zonePhotos = root.querySelector(`[data-photos="${q.id}"]`);
    if (zonePhotos) brancherPhotos(root, ctx, id, q);
  }
}

function brancherLignes(root, q, lire, enregistrer) {
  const zone = root.querySelector(`[data-lignes="${q.id}"]`);
  if (!zone) return;
  zone.querySelectorAll("[data-champ]").forEach((c) => (c.oninput = enregistrer));
  zone.querySelectorAll("[data-retire-ligne]").forEach((b) => {
    b.onclick = () => {
      const ligne = b.closest("[data-ligne]");
      if (zone.querySelectorAll("[data-ligne]").length <= 1) {
        ligne.querySelectorAll("[data-champ]").forEach((c) => (c.value = ""));
      } else {
        ligne.remove();
      }
      enregistrer();
    };
  });
}

async function brancherPhotos(root, ctx, clientId, q) {
  const zone = root.querySelector(`[data-photos="${q.id}"]`);
  const bouton = zone.querySelector("[data-photo-ajout]");
  zone.querySelectorAll("[data-retire-photo]").forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await api(`/api/clients/${clientId}/photos/supprimer`, { method: "POST", body: { src: b.dataset.retirePhoto } });
        await recharger(root, ctx, clientId);
        toast("Photo retirée.", "ok");
      } catch (e) {
        toast(e.message, "err");
        b.disabled = false;
      }
    };
  });
  /* Le rôle choisi : il part au serveur, qui réécrit la page. */
  zone.querySelectorAll("[data-photo-role]").forEach((s) => {
    s.onchange = async () => {
      s.disabled = true;
      try {
        await api(`/api/clients/${clientId}/photos/role`, {
          method: "POST",
          body: { src: s.dataset.photoRole, role: s.value },
        });
        await recharger(root, ctx, clientId);
        toast(s.value ? "Rôle enregistré." : "Photo remise à classer.", "ok");
      } catch (e) {
        toast(e.message, "err");
        s.disabled = false;
      }
    };
  });
  /* Monter / descendre : l'ordre de la fiche décide de la photo principale. */
  const deplacer = async (src, sens) => {
    const cartes = [...zone.querySelectorAll("[data-photo-carte]")].map((c) => c.dataset.photoCarte);
    const i = cartes.indexOf(src);
    const j = i + (sens === "haut" ? -1 : 1);
    if (i < 0 || j < 0 || j >= cartes.length) return;
    [cartes[i], cartes[j]] = [cartes[j], cartes[i]];
    try {
      await api(`/api/clients/${clientId}/photos/ordre`, { method: "POST", body: { ordre: cartes } });
      await recharger(root, ctx, clientId);
    } catch (e) {
      toast(e.message, "err");
    }
  };
  zone.querySelectorAll("[data-photo-haut]").forEach((b) => {
    b.onclick = () => deplacer(b.dataset.photoHaut, "haut");
  });
  zone.querySelectorAll("[data-photo-bas]").forEach((b) => {
    b.onclick = () => deplacer(b.dataset.photoBas, "bas");
  });
  if (!bouton) return;
  bouton.onclick = async () => {
    const fichier = zone.querySelector("[data-photo-fichier]").files?.[0];
    const alt = zone.querySelector("[data-photo-alt]").value.trim();
    const metier = zone.querySelector("[data-photo-metier]").value.trim();
    if (!fichier) return toast("Choisis d'abord une image.", "err");
    if (alt.length < 3) return toast("Écris ce qu'on voit sur la photo.", "err");
    /* Une photo trop lourde ne part pas : le refus arrive avant le réseau. */
    const MAX = 20 * 1024 * 1024;
    if (fichier.size > MAX) {
      const mo = Math.round((fichier.size / 1024 / 1024) * 10) / 10;
      return toast(
        "Photo trop lourde : " + mo + " Mo. Le maximum est 20 Mo. Reprends la photo en plus petit, ou réduis-la avant de l'envoyer.",
        "err"
      );
    }
    bouton.disabled = true;
    bouton.innerHTML = `<span class="loader"></span> Envoi…`;
    try {
      const res = await fetch(`/api/clients/${clientId}/photos`, {
        method: "POST",
        headers: { "Content-Type": fichier.type, "x-alt": encodeURIComponent(alt), "x-metier": encodeURIComponent(metier) },
        body: fichier,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Photo refusée");
      await recharger(root, ctx, clientId);
      toast("Photo ajoutée au site.", "ok");
    } catch (e) {
      toast(e.message, "err");
      bouton.disabled = false;
      bouton.textContent = "＋ Ajouter la photo";
    }
  };
}

/* Les réglages du site : chaque changement part au serveur, qui réécrit la page.
   Un réglage refusé laisse la fiche telle quelle, et l'écran le dit. */
/** Les palettes : celles du métier de la fiche d'abord, les autres ensuite. */
function optionsPalettes(catalogue, reglages) {
  const metier = { bouche: "boulanger", rdv: "coiffeur", artisan: "artisan" }[reglages.template] || "";
  const ici = catalogue.palettes.filter((p) => p.metier === metier);
  const autres = catalogue.palettes.filter((p) => p.metier !== metier);
  const groupe = (titre, liste) =>
    liste.length
      ? `<optgroup label="${esc(titre)}">` +
        liste.map((p) => `<option value="${esc(p.id)}" ${reglages.palette === p.id ? "selected" : ""} data-couleur="${esc(p.couleur)}">${esc(p.nom)}</option>`).join("") +
        "</optgroup>"
      : "";
  return '<option value="">Aucune : je choisis les couleurs</option>' + groupe("Ton métier", ici) + groupe("Autres métiers", autres);
}

function brancherReglages(root, id, reglages, catalogue) {
  const forme = root.querySelector("#reg-template");
  const palette = root.querySelector("#reg-palette");
  const couleur = root.querySelector("#reg-couleur");
  const couleur2On = root.querySelector("#reg-couleur2On");
  const couleur2 = root.querySelector("#reg-couleur2");
  const etat = root.querySelector("#reg-etat");
  if (!forme || !etat) return;
  const booleens = { offre: reglages.offre || "neuf", accordEcrit: !!reglages.accordEcrit, contenuFourni: reglages.contenuFourni !== false };
  const lire = () => ({
    ...booleens,
    template: forme.value,
    palette: palette.value,
    couleur: couleur.value,
    couleur2: couleur2On.checked ? couleur2.value : "",
    fondSombre: root.querySelector("#reg-fondSombre").value,
    texteSombre: root.querySelector("#reg-texteSombre").value,
  });
  const poser = (r) => {
    if (!r) return;
    forme.value = r.template;
    palette.value = r.palette || "";
    couleur.value = r.couleur || couleur.value;
    couleur2On.checked = !!r.couleur2;
    couleur2.disabled = !r.couleur2;
    if (r.couleur2) couleur2.value = r.couleur2;
    if (r.fondSombre) root.querySelector("#reg-fondSombre").value = r.fondSombre;
    if (r.texteSombre) root.querySelector("#reg-texteSombre").value = r.texteSombre;
  };
  const enregistrer = async () => {
    etat.className = "small muted";
    etat.textContent = "Enregistrement…";
    try {
      const res = await api(`/api/clients/${id}/reglages`, { method: "POST", body: lire() });
      poser(res.ecran?.reglages);
      etat.className = "small good";
      etat.textContent = "Réglages enregistrés. Le site est réécrit.";
      const choisi = catalogue.palettes.find((x) => x.id === palette.value);
      const pastille = root.querySelector("#reg-palette-couleur");
      if (pastille) pastille.style.background = (choisi ? choisi.couleur : couleur.value) || "transparent";
      rafraichirApercu(root);
      await verifier();
    } catch (e) {
      etat.className = "small err";
      etat.textContent = e.message;
    }
  };
  [forme, palette, couleur].forEach((x) => (x.onchange = enregistrer));
  couleur2.onchange = enregistrer;
  const listeRegles = root.querySelector("#reg-regles");
  const marques = {
    passee: ["passée", "good"],
    attente: ["en attente de contenu", "muted"],
    aCorriger: ["à corriger", "err"],
    sansObjet: ["sans objet", "muted"],
  };
  let dernier = null;
  const montrerListe = (r) => {
    if (!listeRegles) return;
    listeRegles.innerHTML =
      '<ol style="margin:6px 0 0 18px;padding:0">' +
      r.regles
        .map((x) => {
          const m = marques[x.etat] || [x.etat, "muted"];
          const nom = x.cible
            ? x.cible.genre === "champ"
              ? `<a href="#" data-vers="${esc(x.cible.id)}" data-genre="champ">${esc(x.cible.nom)}</a>`
              : x.cible.genre === "groupe"
                ? `<a href="#" data-vers="${esc(x.cible.id)}" data-genre="groupe">${esc(x.cible.nom)}</a>`
                : `<a href="#reg-${esc(x.cible.id)}" data-vers="${esc(x.cible.id)}" data-genre="reglage">Réglage : ${esc(x.cible.nom)}</a>`
            : "";
          return (
            `<li style="margin:3px 0"><b>${esc(x.id)}</b> ${esc(x.titre)} — <span class="${m[1]}">${m[0]}</span>` +
            (x.etat === "passee" ? "" : `<div class="muted">${esc(x.phrase)}</div>`) +
            (x.etat === "sansObjet" && x.raison ? `<div class="muted"><i>Pourquoi : ${esc(x.raison)}</i></div>` : "") +
            (nom ? `<div>${nom}</div>` : "") +
            "</li>"
          );
        })
        .join("") +
      "</ol>";
  };
  const verifier = async (montre = false, garder = false) => {
    const y = window.scrollY;
    etat.className = "small muted";
    etat.textContent = "Vérification…";
    try {
      const r = await api(`/api/clients/${id}/regles`);
      dernier = r;
      etat.className = r.aCorriger ? "small err" : "small good";
      /* Deux écritures du même compte : la longue sur un écran large, la
         courte sur un téléphone, où une seule ligne doit suffire. */
      etat.innerHTML =
        '<span class="resume-long">' +
        r.reussi + " passées, " + r.attente + " en attente de contenu, " + r.aCorriger + " à corriger, " + r.sansObjet + " sans objet" +
        '</span><span class="resume-court">' +
        r.reussi + " ok · " + r.attente + " à demander · " + r.aCorriger + " à corriger · " + r.sansObjet + " sans objet" +
        "</span>";
      if (listeRegles) {
        listeRegles.innerHTML = "";
        if (montre) montrerListe(r);
      }
      /* Le résumé a changé de hauteur : la page ne doit pas glisser. */
      if (garder && Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    } catch (err) {
      etat.className = "small err";
      etat.textContent = err.message;
    }
  };
  root.querySelector("#reg-verif").onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      if (listeRegles.innerHTML) {
        listeRegles.innerHTML = "";
        b.textContent = "Vérifier les 20 règles";
        return;
      }
      if (dernier) {
        montrerListe(dernier);
        b.textContent = "Masquer le détail";
      } else {
        await verifier(true);
        b.textContent = "Masquer le détail";
      }
    } finally {
      b.disabled = false;
    }
  };
  listeRegles &&
    listeRegles.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-vers]");
      if (!a) return;
      e.preventDefault();
      const genre = a.dataset.genre;
      const sel =
        genre === "reglage"
          ? "#reg-" + a.dataset.vers
          : genre === "groupe"
            ? `[data-groupe="${a.dataset.vers}"]`
            : `[data-groupe="${a.dataset.vers}"]`;
      /* Dans un groupe, on vise la première question sans réponse : c'est
         celle que Sacha doit poser au commerçant. */
      const vide = (zone) => {
        if (!zone) return null;
        for (const q of zone.querySelectorAll("[data-q]")) {
          const champ = q.querySelector("[data-input]");
          const caseCoche = q.querySelector("[data-case]");
          const listeQ = q.querySelector("[data-liste]");
          if (champ && !champ.value.trim()) return champ;
          if (caseCoche && !caseCoche.checked) return caseCoche;
          if (listeQ) {
            const rempli = [...listeQ.querySelectorAll("[data-champ]")].some((c) => String(c.value || "").trim() !== "");
            if (!rempli) return listeQ.querySelector("[data-champ]") || listeQ;
          }
        }
        return null;
      };
      /* Un sélecteur à virgules rend le premier élément de la page : le menu
         d'état passe avant le champ. On cherche donc le champ d'abord. */
      const champVise = (k) =>
        root.querySelector(`[data-input="${k}"]`) ||
        root.querySelector(`[data-case="${k}"]`) ||
        root.querySelector(`[data-liste="${k}"]`) ||
        root.querySelector(`[data-etat="${k}"]`);
      let cible = genre === "champ" ? champVise(a.dataset.vers) : root.querySelector(sel);
      if (genre === "groupe") cible = vide(cible) || cible;
      if (!cible) return;
      /* Un groupe fermé cache ses champs : on l'ouvre avant de viser dedans. */
      const det = cible.closest("details[data-groupe]");
      if (det && !det.open) {
        root.querySelectorAll("details[data-groupe]").forEach((x) => {
          if (x !== det) x.open = false;
        });
        det.open = true;
      }
      const boite = cible.closest(".card") || cible;
      cible.scrollIntoView({ block: "center" });
      const avant = boite.style.outline;
      boite.style.outline = "2px solid var(--accent)";
      boite.style.outlineOffset = "3px";
      setTimeout(() => {
        boite.style.outline = avant;
        boite.style.outlineOffset = "";
      }, 1400);
      cible.focus({ preventScroll: true });
      if (cible.setSelectionRange && typeof cible.value === "string") {
        cible.setSelectionRange(cible.value.length, cible.value.length);
      }
      boite.scrollIntoView({ block: "center" });
    });
  root.querySelector("#reg-ouvrir").onclick = () => window.open("/sites/" + id, "_blank", "noopener");
  /* Une réponse tapée change le résumé. On attend 400 ms de calme, puis on
     recalcule. Le détail ouvert reste ouvert, et le défilement ne bouge pas. */
  let minuteurResume = null;
  const revalider = (e) => {
    const t = e && e.target;
    if (t && t.closest && t.closest("[data-reglages]")) return;
    clearTimeout(minuteurResume);
    minuteurResume = setTimeout(async () => {
      /* Une réponse est encore en route : on attend qu'elle arrive. */
      if (root.__attente > 0) return revalider({ target: root });
      const ouvert = !!listeRegles.innerHTML;
      await verifier(ouvert, true);
      const b = root.querySelector("#reg-verif");
      if (b) b.textContent = ouvert ? "Masquer le détail" : "Vérifier les 20 règles";
    }, 400);
  };
  root.__apresSauvegarde = revalider;
  root.addEventListener("input", revalider, true);
  root.addEventListener("change", revalider, true);
  verifier(false);
  root.querySelector("#reg-fondSombre").onchange = enregistrer;
  root.querySelector("#reg-texteSombre").onchange = enregistrer;
  const apercu = root.querySelector("#reg-apercu");
  const poserApercu = () => {
    const cadre = root.querySelector("#apercu");
    if (!cadre || !cadre.contentDocument) return;
    const m = apercu.value;
    const html = cadre.contentDocument.documentElement;
    if (m === "auto") html.removeAttribute("data-mode");
    else html.setAttribute("data-mode", m);
  };
  apercu.onchange = poserApercu;
  root.querySelector("#apercu")?.addEventListener("load", poserApercu);
  setTimeout(poserApercu, 600);
  couleur2On.onchange = () => {
    couleur2.disabled = !couleur2On.checked;
    enregistrer();
  };
  // Une palette choisie remplit les couleurs cote serveur : on remonte l'ecran.
  if (reglages.palette) {
    const p = catalogue.palettes.find((x) => x.id === reglages.palette);
    if (p) couleur2.disabled = !couleur2On.checked;
  }
}

async function recharger(root, ctx, id) {
  const { client, ecran } = await api(`/api/clients/${id}`);
  await fiche(root, ctx, id);
  const frame = root.querySelector("#apercu");
  if (frame) frame.src = `/sites/${client.id}?v=${Date.now()}`;
  majProgression(root, ecran);
}

/* ---------------- écrans ---------------- */

async function fiche(root, ctx, id) {
  const { client, ecran } = await api(`/api/clients/${id}`);
  const { reglages: catalogue } = await api("/api/clients/reglages");
  const siteUrl = `/sites/${client.id}`;
  const lan = ctx.state?.lan || { enabled: false, url: "" };
  const notes = ecran.notes || [];
  const nom = String(ecran.groupes.flatMap((g) => g.questions).find((q) => q.id === "nom")?.valeur || "Sans nom");
  /* Chaque groupe connaît le suivant : le bouton « groupe suivant » le nomme. */
  const avecVues = ecran.groupes.filter((g) => g.questions.some((q) => !q.horsSite));
  const groupesFiche = avecVues.map((g, i) => blocGroupe(g, avecVues[i + 1])).join("");

  root.innerHTML = `
    <div class="page-head fiche-tete">
      <div class="fiche-tete-txt">
        <button class="btn btn-sm fiche-retour" id="retour" aria-label="Retour aux clients">←<span class="tete-mot"> Clients</span></button>
        <h1 class="page-title fiche-nom" id="fiche-nom" style="margin-top:10px" title="${esc(nom)}">${esc(nom)}</h1>
        <div class="page-sub fiche-sous">Site écrit ${client.siteAt ? timeAgo(client.siteAt) : "—"} · <a href="${siteUrl}" target="_blank" rel="noopener">ouvrir la page</a></div>
      </div>
      <div class="row fiche-actions">
        <button class="btn" id="maj-site">↻ Mettre le site à jour</button>
        <a class="btn fiche-rdv" href="/feuille?fiche=${client.id}" target="_blank" rel="noopener" aria-label="Feuille de rendez-vous">🖨 <span class="tete-mot">Au rendez-vous (feuille)</span><span class="tete-court">RDV</span></a>
        <a class="btn fiche-site-rapide" href="${siteUrl}" target="_blank" rel="noopener">Site ↗</a>
      </div>
    </div>

    <div class="grid c2 fiche-grid" style="align-items:start;gap:16px">
      <div class="fiche-col">
        ${HTMLappel(ecran.appel, nom)}
        <div class="card" style="margin-bottom:12px" data-resume="1">
          <div class="card-head"><div class="card-title">Le site</div>
            <span class="badge queue"><b id="prog-num">${ecran.repondues}</b> / <span id="prog-total">${ecran.total}</span></span></div>
          <div class="studio-bar" style="margin:8px 0 8px"><i id="prog-bar" style="width:${Math.round((ecran.repondues / Math.max(1, ecran.total)) * 100)}%"></i></div>
          <div class="small muted">${ecran.manquent.length ? ecran.manquent.length + (ecran.manquent.length === 1 ? " question à poser" : " questions à poser") + " avant la mise en ligne." : "Tout est répondu : le site peut partir en ligne."}</div>
          <div class="row" style="margin-top:8px;gap:8px;align-items:center">
            <button class="btn btn-sm btn-primary" id="enregistrer-site" type="button">⤓ Enregistrer le site</button>
            ${surCePoste() ? '<button class="btn btn-sm" id="ouvrir-dossier" type="button">Ouvrir le dossier</button>' : ""}
          </div>

        </div>
        <div class="card" style="margin-bottom:12px" data-reglages="1">
          <div class="card-head"><div>
            <div class="card-title">Réglages du site</div>
            <div class="card-sub">La forme, les couleurs et la palette. Chaque changement réécrit la page, à droite.</div>
          </div></div>
          <div class="grid c2" style="gap:10px;margin-top:10px">
            <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Forme du site</span>
              <select class="input" id="reg-template">
                ${catalogue.templates.map((t) => `<option value="${esc(t.id)}" ${ecran.reglages.template === t.id ? "selected" : ""}>${esc(t.nom)}</option>`).join("")}
              </select></label>
            <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Palette proposée</span>
              <select class="input" id="reg-palette">
                ${optionsPalettes(catalogue, ecran.reglages)}
              </select>
              <span id="reg-palette-couleur" title="Couleur de la palette" style="display:inline-block;width:18px;height:18px;border-radius:5px;border:1px solid var(--line);margin-left:6px;vertical-align:middle;background:${esc(ecran.reglages.couleur || "transparent")}"></span></label>
          </div>
          <div class="grid c2" style="gap:10px;margin-top:10px">
            <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Couleur de marque 1</span>
              <input type="color" id="reg-couleur" value="${esc(ecran.reglages.couleur || "#1f7a4d")}" style="height:36px;width:100%;padding:2px" /></label>
            <div class="small"><span class="muted" style="display:block;margin-bottom:2px">Couleur de marque 2</span>
              <label class="small" style="display:flex;gap:6px;align-items:center;margin-bottom:4px">
                <input type="checkbox" id="reg-couleur2On" ${ecran.reglages.couleur2 ? "checked" : ""} /> Le client en a donné une
              </label>
              <input type="color" id="reg-couleur2" value="${esc(ecran.reglages.couleur2 || ecran.reglages.couleur || "#1f7a4d")}" ${ecran.reglages.couleur2 ? "" : "disabled"} style="height:32px;width:100%;padding:2px" /></div>
          </div>
          <div class="grid c2" style="gap:10px;margin-top:10px">
            <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Mode sombre : fond</span>
              <input type="color" id="reg-fondSombre" value="${esc(ecran.reglages.fondSombre || "#161310")}" style="height:32px;width:100%;padding:2px" /></label>
            <label class="small"><span class="muted" style="display:block;margin-bottom:2px">Mode sombre : texte</span>
              <input type="color" id="reg-texteSombre" value="${esc(ecran.reglages.texteSombre || "#f4f1ec")}" style="height:32px;width:100%;padding:2px" /></label>
          </div>
          <div class="row" style="margin-top:10px;gap:10px;align-items:center">
            <label class="small">Aperçu :
              <select class="input" id="reg-apercu" style="width:auto">
                <option value="auto">Automatique</option>
                <option value="clair">Clair</option>
                <option value="sombre">Sombre</option>
              </select></label>
            <span class="small muted">Le site suit le système du visiteur, et le bouton « Sombre / Clair » change de mode sur place.</span>
          </div>
          <div class="row" style="margin-top:10px;gap:8px">
            <button class="btn btn-sm" id="reg-verif" type="button">Vérifier les 20 règles</button>
            <button class="btn btn-sm" id="reg-ouvrir" type="button">Ouvrir l'aperçu</button>
          </div>
          <div class="small" id="reg-etat" style="margin-top:10px"></div>
          <div class="small" id="reg-regles" style="margin-top:6px"></div>
          <div class="small muted" style="margin-top:10px">Pas encore actif :</div>
          <ul class="small muted" style="margin:4px 0 0 18px;padding:0">
            ${catalogue.inactifs.map((x) => `<li>${esc(x)}</li>`).join("")}
          </ul>
        </div>
        <div class="card" style="margin-bottom:12px" data-public="1">
          <div class="card-head"><div>
            <div class="card-title">Informations publiques</div>
            <div class="card-sub">Le registre remplit 7 champs : nom, adresse, code postal, ville, SIRET, SIREN, siège. Ils arrivent en gris, marqués « public, à confirmer », avec leur source et leur date.</div>
          </div></div>
          ${
            (ecran.proposees || []).length
              ? `<div class="row" style="margin-top:10px;gap:8px;align-items:center" data-confirmer="1">
            <button class="btn btn-primary" id="confirmer-tout" type="button" data-n="${ecran.proposees.length}">✓ Confirmer les ${ecran.proposees.length} valeurs du registre</button>
            <span class="small" id="confirmer-annuler"></span>
          </div>
          <div class="small muted" style="margin-top:6px">Elles passent « public et sûr » d'un coup, et la page se remplit. Elles restent modifiables à la main.</div>`
              : ""
          }
          <div class="row" style="margin-top:10px">
            <a class="btn btn-primary" href="/niches/pre-remplissage/?nom=${encodeURIComponent(nom === "Sans nom" ? "" : nom)}" target="_blank" rel="noopener">Chercher au registre</a>
            <a class="btn" href="/feuille?fiche=${client.id}" target="_blank" rel="noopener">Au rendez-vous</a>
          </div>
          <div class="small muted" style="margin-top:8px">Le nom de cette fiche part déjà rempli sur la page. Une valeur tapée à la main reste « saisie par toi ».</div>
        </div>
        <div class="card" style="margin-bottom:12px" data-questions="1">
          <div class="card-head"><div class="card-title">Questions à poser</div></div>
          ${(ecran.alertes || []).length ? `<div class="small warn" id="alertes-texte" style="margin:8px 0 0">${ecran.alertes.map((a) => esc(a)).join("<br>")}</div>` : ""}
          <div class="small muted" style="margin:8px 0 6px">Ce qui manque avant la mise en ligne (${ecran.manquent.length}) :</div>
          <div id="manque-liste">${HTMLmanques(ecran.manquent)}</div>
        </div>
        ${groupesFiche}
        ${blocNotes(notes, ecran.groupes)}
      </div>
      <div class="fiche-apercu" id="colonne-apercu" style="position:sticky;top:12px">
        <div class="card" style="padding:8px">
          <div class="card-head" style="padding:6px 6px 10px"><div class="card-title">Le site d'exemple</div>
            <a class="small" href="${siteUrl}" target="_blank" rel="noopener">nouvel onglet ↗</a></div>
          <iframe id="apercu" src="${siteUrl}?v=${Date.now()}" title="Site d'exemple"
            style="width:100%;height:70vh;border:1px solid var(--line);border-radius:12px;background:#fff"></iframe>
        </div>
      </div>
    </div>

    <div class="barre-fiche" id="barre-fiche">
      <div class="barre-prog"><b id="barre-num">${ecran.repondues}</b> / <span id="barre-total">${ecran.total}</span><span class="barre-mot"> répondu</span></div>
      <button class="btn btn-primary" id="barre-maj" type="button">↻ Site à jour</button>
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
  const nomTitre = root.querySelector("#fiche-nom");
  if (nomTitre) {
    nomTitre.setAttribute("aria-expanded", "false");
    nomTitre.onclick = () => {
      const ouvert = nomTitre.classList.toggle("ouvert");
      nomTitre.setAttribute("aria-expanded", ouvert ? "true" : "false");
    };
  }
  /* Retour immédiat (< 400 ms) : une pulsation courte confirme le succès. */
  const pulsationSucces = (el) => {
    if (!el) return;
    el.classList.remove("succes");
    void el.offsetWidth;
    el.classList.add("succes");
    clearTimeout(el._succesMinuteur);
    el._succesMinuteur = setTimeout(() => el.classList.remove("succes"), 380);
  };
  const mettreAJour = async (b) => {
    b.disabled = true;
    try {
      await api(`/api/clients/${id}/site`, { method: "POST", body: {} });
      rafraichirApercu(root);
      toast("Site mis à jour.", "ok");
      pulsationSucces(b);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      b.disabled = false;
    }
  };
  root.querySelector("#maj-site").onclick = (e) => mettreAJour(e.currentTarget);
  const barre = root.querySelector("#barre-maj");
  if (barre) barre.onclick = () => mettreAJour(barre);

  /* La barre du bas s'efface pendant la saisie : elle ne doit pas masquer le
     champ où Sacha écrit, ni la liste que le clavier rétrécit. */
  root.classList.remove("saisie");
  const saisie = (actif) => root.classList.toggle("saisie", actif);

  /* Le clavier d'un iPhone cache la moitié basse. Au focus, la question visée
     remonte dans la moitié haute de la zone visible, à 16 px du bord. On ne
     remonte jamais tout seul : la page ne saute pas quand le clavier se ferme. */
  const vue = window.visualViewport;
  const hauteurVue = () => (vue ? vue.height : window.innerHeight);
  const amener = (el) => {
    if (!el || !el.getBoundingClientRect) return;
    /* Sur un grand écran le champ se voit déjà : on ne déplace rien. */
    if (!matchMedia("(max-width: 640px)").matches) return;
    const boite = el.closest("[data-q]") || el;
    const r = boite.getBoundingClientRect();
    const haut = r.top - (vue ? vue.offsetTop : 0);
    const bas = r.bottom - (vue ? vue.offsetTop : 0);
    if (haut >= 16 && bas <= hauteurVue() / 2) return;
    window.scrollTo({ top: Math.max(0, window.scrollY + haut - 16), behavior: "smooth" });
  };
  let vise = null;
  root.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!t || !t.matches || !t.matches("input, textarea, select")) return;
    vise = t;
    saisie(true);
    /* 260 ms : le temps que le clavier finisse de s'ouvrir. */
    setTimeout(() => amener(vise), 260);
  });
  root.addEventListener("focusout", async (e) => {
    vise = null;
    saisie(false);
    /* La sortie du champ ne laisse rien attendre : la réponse part, et le site
       se réécrit tout de suite au lieu d'attendre son lot de 400 ms. */
    const cle = e.target && e.target.dataset ? e.target.dataset.input : "";
    if (!cle) return;
    try {
      if (await sauverToutDeSuite(cle)) {
        await api(`/api/clients/${id}/site`, { method: "POST", body: {} });
        rafraichirApercu(root);
      }
    } catch {}
  });

  /* Le clavier ouvert rétrécit la zone visible sans prévenir : on recale. */
  if (vue) {
    vue.addEventListener("resize", () => {
      if (!vise || document.activeElement !== vise) return;
      saisie(true);
      setTimeout(() => amener(vise), 120);
    });
  }

  /* Tout confirmer : le nombre est dit avant, et l'annulation reste ouverte. */
  const confirmer = root.querySelector("#confirmer-tout");
  if (confirmer) {
    confirmer.onclick = async () => {
      confirmer.disabled = true;
      try {
        const res = await api(`/api/clients/${id}/confirmer`, { method: "POST", body: {} });
        toast(res.confirmees + (res.confirmees === 1 ? " valeur confirmée." : " valeurs confirmées."), "ok");
        const zone = root.querySelector("#confirmer-annuler");
        if (zone) {
          zone.innerHTML = '<button class="btn btn-sm" id="annuler-confirmer" type="button">Annuler</button>';
          root.querySelector("#annuler-confirmer").onclick = async () => {
            try {
              await api(`/api/clients/${id}/confirmer/annuler`, { method: "POST", body: { ids: res.ids } });
              toast("Confirmation annulée.", "ok");
              await ctx.refresh();
            } catch (e) {
              toast(e.message, "err");
            }
          };
          /* Une minute pour revenir en arrière, puis le bouton s'efface. */
          setTimeout(() => {
            if (zone.querySelector("#annuler-confirmer")) zone.innerHTML = "";
          }, 60000);
        }
        majProgression(root, res.ecran);
        rafraichirApercu(root);
      } catch (e) {
        toast(e.message, "err");
      } finally {
        confirmer.disabled = false;
      }
    };
  }

  /* L'adresse du site, demandée une fois : le sitemap et les partages la prennent. */
  const demanderAdresse = (faire) => {
    modal(
      `<div class="card-head"><div><div class="card-title">L'adresse du site</div>
        <div class="card-sub">Le sitemap et les partages prennent cette adresse. Sans adresse, le sitemap n'est pas livré.</div></div></div>
      <div class="field" style="margin-top:10px"><label class="label">Adresse du site</label>
        <input class="input" id="exp-domaine" placeholder="boulangerie-essai.fr" />
        <div class="small muted" style="margin-top:4px">Sans « https:// » et sans page, par exemple boulangerie-essai.fr.</div></div>
      <div class="row end" style="margin-top:14px">
        <button class="btn" id="exp-annuler">Annuler</button>
        <button class="btn btn-primary" id="exp-ok">Continuer</button>
      </div>`,
      {
        onMount(el, close) {
          el.querySelector("#exp-annuler").onclick = close;
          el.querySelector("#exp-ok").onclick = () => {
            const d = el.querySelector("#exp-domaine").value.trim();
            close();
            faire(d);
          };
        },
      }
    );
  };

  /* « Enregistrer le site » : une archive du dossier livré, du PC ou du téléphone. */
  const enregistrer = root.querySelector("#enregistrer-site");
  if (enregistrer) {
    enregistrer.onclick = () =>
      demanderAdresse((d) => {
        toast("L'archive se prépare…", "ok");
        location.href = `/api/clients/${id}/site.zip${d ? "?domaine=" + encodeURIComponent(d) : ""}`;
      });
  }

  /* « Ouvrir le dossier » : seulement quand l'app tourne sur ce PC. */
  const ouvrirDossier = root.querySelector("#ouvrir-dossier");
  if (ouvrirDossier) {
    ouvrirDossier.onclick = async () => {
      try {
        const res = await api("/api/open-folder", { method: "POST", body: { which: "livraison", client: id } });
        toast("Dossier ouvert : " + res.path, "ok");
      } catch (e) {
        toast(e.message, "err");
      }
    };
  }

  brancherGroupes(root);

  root.__groupes = ecran.groupes;
  brancherChamps(root, ctx, id, ecran);
  brancherAppel(root, ctx, id);
  brancherReglages(root, id, ecran.reglages, catalogue);
}

async function liste(root, ctx) {
  const { clients, lan } = await api("/api/clients");
  // Le tableau de bord arrive ici par « Fiches à compléter » : le filtre est
  // dans l'adresse, donc il survit à un rechargement et au bouton retour.
  const filtre = new URLSearchParams(location.hash.split("?")[1] || "").get("filtre") || "";
  const aCompleter = filtre === "manque";
  const vus = aCompleter ? clients.filter((c) => c.manquent > 0) : clients;
  const total = vus.length;
  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Clients</h1>
        <div class="page-sub">${
          aCompleter
            ? total + " fiche" + (total > 1 ? "s" : "") + " à compléter · les autres sont prêtes"
            : total + " fiche" + (total > 1 ? "s" : "") + " · le site est écrit dès la création, puis à chaque réponse"
        }</div>
      </div>
      <div class="row">
        ${aCompleter ? `<button class="btn" id="tout">Voir tous les commerces</button>` : ""}
        <button class="btn btn-primary" id="nouveau">＋ Nouveau commerce</button>
      </div>
    </div>

    ${
      total
        ? `<div class="grid c3">${vus
            .map(
              (c) => `<div class="card">
            <div class="card-head"><div>
              <div class="card-title">${esc(c.nom)}</div>
              <div class="card-sub">${esc(c.commune || "commune à demander")}${c.metier ? " · " + esc(c.metier) : ""}</div>
            </div><span class="badge ${c.manquent ? "queue" : "ready"}">${c.repondues}/${c.total}</span></div>
            <div class="small muted" style="margin:6px 0 12px">${
              c.manquent
                ? c.manquent + " réponse(s) à obtenir" + (c.notes ? " · " + c.notes + " note(s) pour toi" : "") + " · site écrit " + timeAgo(c.siteAt)
                : "Fiche complète · site écrit " + timeAgo(c.siteAt)
            }</div>
            <div class="row">
              <button class="btn btn-sm btn-primary" data-open="${esc(c.id)}">Ouvrir la fiche</button>
              <a class="btn btn-sm btn-ghost" href="${esc(c.siteUrl)}" target="_blank" rel="noopener">Voir le site</a>
            </div>
          </div>`
            )
            .join("")}</div>`
        : aCompleter
          ? `<div class="empty"><div class="big">✅</div>Aucune fiche à compléter : tout est répondu.<br>
            <button class="btn" style="margin-top:12px" id="tout">Voir tous les commerces</button></div>`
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
              location.hash = "#/clients?fiche=" + encodeURIComponent(res.client.id);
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
  root.querySelectorAll("#tout").forEach((b) => (b.onclick = () => (location.hash = "#/clients")));
  root.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => (location.hash = "#/clients?fiche=" + b.dataset.open)));
}

export default {
  async mount(root, ctx) {
    const id = ficheId();
    if (id) await fiche(root, ctx, id);
    else await liste(root, ctx);
  },
};
