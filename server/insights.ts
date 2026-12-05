import type { DB, Post } from "./db";
import { addPost, getDB, save } from "./db";
import { getStyle } from "./styles";

export type Slot = { dow: number; hour: number; count: number; avg: number; score: number };

const DOW_NAMES = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

function p75(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.75))];
}

function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(".0", "") + " M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(".0", "") + " k";
  return String(Math.round(n));
}

function dayKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function insights(db: DB) {
  const posts = db.posts.filter((p) => p.views >= 0);
  const views = posts.map((p) => p.views);
  const totalViews = views.reduce((a, b) => a + b, 0);
  const med = median(views);
  const pct75 = p75(views);
  const breakoutThreshold = Math.max(3 * med, Math.round(pct75 * 1.4), 1500);

  const grid = new Map<string, number[]>();
  const byHour = new Map<number, number[]>();
  const byDow = new Map<number, number[]>();
  const byStyle = new Map<string, number[]>();
  const durBuckets: { label: string; min: number; max: number; values: number[] }[] = [
    { label: "0-20 s", min: 0, max: 20, values: [] },
    { label: "20-35 s", min: 20, max: 35, values: [] },
    { label: "35-50 s", min: 35, max: 50, values: [] },
    { label: "50-70 s", min: 50, max: 70, values: [] },
    { label: "70 s +", min: 70, max: 9999, values: [] },
  ];

  const daily = new Map<string, number>();
  for (const p of posts) {
    const d = new Date(p.at);
    if (Number.isNaN(d.getTime())) continue;
    const hour = d.getHours();
    const dow = d.getDay();
    const key = `${dow}-${hour}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key)!.push(p.views);
    if (!byHour.has(hour)) byHour.set(hour, []);
    byHour.get(hour)!.push(p.views);
    if (!byDow.has(dow)) byDow.set(dow, []);
    byDow.get(dow)!.push(p.views);
    if (p.styleId) {
      if (!byStyle.has(p.styleId)) byStyle.set(p.styleId, []);
      byStyle.get(p.styleId)!.push(p.views);
    }
    if (p.durationSec != null) {
      const b = durBuckets.find((x) => p.durationSec! >= x.min && p.durationSec! < x.max);
      if (b) b.values.push(p.views);
    }
    const dk = dayKey(d);
    daily.set(dk, (daily.get(dk) || 0) + p.views);
  }

  const heat = [...grid.entries()].map(([k, vals]) => {
    const [dow, hour] = k.split("-").map(Number);
    return { dow, hour, count: vals.length, avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) };
  });

  const slots: Slot[] = heat
    .map((h) => ({
      dow: h.dow,
      hour: h.hour,
      count: h.count,
      avg: h.avg,
      score: Math.round(h.avg * (1 + 0.15 * Math.min(h.count, 4))),
    }))
    .sort((a, b) => b.score - a.score);

  const breakouts = posts
    .filter((p) => p.views >= breakoutThreshold)
    .sort((a, b) => b.views - a.views)
    .slice(0, 12);

  // momentum: 7 derniers jours vs 7 précédents
  const now = Date.now();
  let last7 = 0;
  let prev7 = 0;
  for (const p of posts) {
    const t = new Date(p.at).getTime();
    if (Number.isNaN(t)) continue;
    const age = (now - t) / 86400000;
    if (age <= 7) last7 += p.views;
    else if (age <= 14) prev7 += p.views;
  }
  const momentum = prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : last7 > 0 ? 100 : 0;

  const hourRows = [...byHour.entries()]
    .map(([hour, vals]) => ({ hour, count: vals.length, avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) }))
    .sort((a, b) => a.hour - b.hour);

  const dowRows = [0, 1, 2, 3, 4, 5, 6].map((dow) => {
    const vals = byDow.get(dow) || [];
    return {
      dow,
      count: vals.length,
      avg: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0,
    };
  });

  const styleRows = [...byStyle.entries()].map(([styleId, vals]) => ({
    styleId,
    name: getStyle(styleId).name,
    count: vals.length,
    avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
  }));

  const durations = durBuckets
    .filter((b) => b.values.length)
    .map((b) => ({
      bucket: b.label,
      count: b.values.length,
      avg: Math.round(b.values.reduce((a, b) => a + b, 0) / b.values.length),
    }));

  const dailyRows = [...daily.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-30)
    .map(([date, v]) => ({ date, views: v }));

  const recommendations: { title: string; text: string; tone: "good" | "warn" | "info" }[] = [];
  const bestSlots = slots.filter((s) => s.count >= 1).slice(0, 3);

  if (!posts.length) {
    recommendations.push({
      title: "Aucune donnée pour l'instant",
      text: "Publie tes 3 premières vidéos, puis importe l'export CSV de TikTok/YouTube Studio (ou connecte YouTube). L'analyse de l'algo se réveille à partir de ~5 publications.",
      tone: "info",
    });
  } else {
    if (bestSlots.length) {
      const s = bestSlots[0];
      recommendations.push({
        title: `Ton créneau le plus fort : ${DOW_NAMES[s.dow]} ${String(s.hour).padStart(2, "0")} h`,
        text: `En moyenne ${fmt(s.avg)} vues sur ${s.count} publication${s.count > 1 ? "s" : ""} à cet horaire, soit ${
          med ? (s.avg / med).toFixed(1) + "×" : "bien plus que"
        } ta médiane. Programme l'autopilote sur ces créneaux.`,
        tone: "good",
      });
    }
    if (breakouts.length) {
      const b = breakouts[0];
      const d = new Date(b.at);
      recommendations.push({
        title: "Ta plus grosse percée",
        text: `« ${b.title.slice(0, 60)} » a fait ${fmt(b.views)} vues (postée un ${DOW_NAMES[d.getDay()]} à ${d.getHours()} h). C'est ${(b.views / Math.max(1, med)).toFixed(
          1
        )}× ta médiane : refais exactement ce format, ce style et ce créneau.`,
        tone: "good",
      });
      const breakoutHours = breakouts.map((x) => new Date(x.at).getHours());
      const modeHour = breakoutHours.sort(
        (a, b2) => breakoutHours.filter((v) => v === b2).length - breakoutHours.filter((v) => v === a).length
      )[0];
      recommendations.push({
        title: `L'algo te pousse à ${String(modeHour).padStart(2, "0")} h`,
        text: `La majorité de tes percées partent entre ${String(modeHour).padStart(2, "0")} h et ${String(
          (modeHour + 2) % 24
        ).padStart(2, "0")} h. C'est la fenêtre où tu dois poster le plus, quitte à réduire les autres.`,
        tone: "info",
      });
    } else if (posts.length >= 5) {
      recommendations.push({
        title: "Pas encore de percée",
        text: `Ta médiane est de ${fmt(med)} vues. Sans percée, l'algo te teste encore : augmente le volume (2-3/jour) et raccourcis tes vidéos sous 35 s pour améliorer la rétention.`,
        tone: "warn",
      });
    }
    if (durations.length >= 2) {
      const best = [...durations].sort((a, b) => b.avg - a.avg)[0];
      const worst = [...durations].sort((a, b) => a.avg - b.avg)[0];
      if (best.bucket !== worst.bucket && worst.avg > 0) {
        recommendations.push({
          title: `Format gagnant : ${best.bucket}`,
          text: `Les vidéos de ${best.bucket} font ${fmt(best.avg)} vues en moyenne contre ${fmt(
            worst.avg
          )} pour celles de ${worst.bucket}. Recadre ton style sur le format gagnant.`,
          tone: "info",
        });
      }
    }
    if (styleRows.length >= 2) {
      const best = [...styleRows].sort((a, b) => b.avg - a.avg)[0];
      recommendations.push({
        title: `Style à pousser : ${best.name}`,
        text: `${best.name} tourne à ${fmt(best.avg)} vues de moyenne sur ${best.count} vidéo${
          best.count > 1 ? "s" : ""
        }. Mets-le à 70 % de ton volume, les autres en test.`,
        tone: "info",
      });
    }
    recommendations.push({
      title: "Rythme de croissance",
      text:
        momentum > 0
          ? `Tu es à +${momentum} % de vues sur les 7 derniers jours. Continue au même rythme, ne change pas de créneau cette semaine.`
          : `Vues en baisse (${momentum} %) sur 7 jours. Ne baisse pas le volume : l'algo récompense la régularité plus que la qualité isolée.`,
      tone: momentum >= 0 ? "good" : "warn",
    });
  }

  return {
    kpis: {
      posts: posts.length,
      views: totalViews,
      medianViews: med,
      avgViews: posts.length ? Math.round(totalViews / posts.length) : 0,
      breakouts: breakouts.length,
      momentum,
      bestSlot: bestSlots[0] || null,
    },
    heat,
    slots: slots.slice(0, 8),
    hours: hourRows,
    days: dowRows,
    breakouts,
    durations,
    styles: styleRows,
    daily: dailyRows,
    recommendations,
    dowNames: DOW_NAMES,
  };
}

/* ---------------- Import CSV ---------------- */

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === "," || c === ";" || c === "\t") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const ALIASES = {
  date: ["date", "post time", "posted at", "publish time", "created at", "date de publication", "jour", "time", "upload date"],
  views: ["views", "video views", "view count", "vues", "impressions", "plays"],
  likes: ["likes", "like count", "likes count", "j'aime", "likes (", "❤"],
  comments: ["comments", "comment count", "commentaires"],
  shares: ["shares", "share count", "partages", "shares count"],
  title: ["title", "video title", "titre", "video", "content"],
  duration: ["duration", "video duration", "durée", "length"],
  followers: ["followers", "new followers", "abonnés gagnés"],
};

function findCol(header: string[], names: string[]): number {
  const norm = header.map((h) => h.toLowerCase().trim().replace(/\s+/g, " "));
  for (const n of names) {
    const i = norm.findIndex((h) => h === n);
    if (i >= 0) return i;
  }
  for (const n of names) {
    const i = norm.findIndex((h) => h.includes(n));
    if (i >= 0) return i;
  }
  return -1;
}

function parseNumber(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[\s\u00a0"']/g, "").replace(/[^0-9.,-]/g, "");
  if (!cleaned) return 0;
  // 1.234,5 (fr) vs 1,234.5 (en)
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let s = cleaned;
  if (lastComma > lastDot) s = cleaned.replace(/\./g, "").replace(",", ".");
  else s = cleaned.replace(/,/g, "");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function parseDurationSec(raw: string): number | undefined {
  if (!raw) return undefined;
  if (/^\d+(\.\d+)?$/.test(raw.trim())) return Math.round(parseFloat(raw));
  const m = raw.match(/(?:(\d+):)?(\d+):(\d+)/);
  if (m) return parseInt(m[1] || "0") * 3600 + parseInt(m[2]) * 60 + parseInt(m[3]);
  const m2 = raw.match(/(\d+)\s*min/);
  if (m2) return parseInt(m2[1]) * 60;
  return undefined;
}

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const s = raw.trim().replace(/"/g, "");
  const iso = new Date(s);
  if (!Number.isNaN(iso.getTime())) return iso;
  const fr = s.match(/(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (fr) return new Date(+fr[3], +fr[2] - 1, +fr[1], +(fr[4] || 0), +(fr[5] || 0));
  const fr2 = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (fr2) return new Date(+fr2[1], +fr2[2] - 1, +fr2[3], 12, 0);
  return null;
}

export function importCsv(csv: string, platform = "import"): { imported: number; skipped: number; columns: string[] } {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new Error("CSV vide ou illisible");
  const header = rows[0];
  const idx = {
    date: findCol(header, ALIASES.date),
    views: findCol(header, ALIASES.views),
    likes: findCol(header, ALIASES.likes),
    comments: findCol(header, ALIASES.comments),
    shares: findCol(header, ALIASES.shares),
    title: findCol(header, ALIASES.title),
    duration: findCol(header, ALIASES.duration),
  };
  if (idx.date < 0 || idx.views < 0) {
    throw new Error(
      `Colonnes "date" et "views/vues" introuvables. Colonnes détectées : ${header.slice(0, 8).join(" | ")}`
    );
  }
  let imported = 0;
  let skipped = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const d = parseDate(r[idx.date] || "");
    const views = parseNumber(r[idx.views] || "");
    if (!d || Number.isNaN(d.getTime()) || views <= 0) {
      skipped++;
      continue;
    }
    addPost({
      id: `imp_${d.getTime()}_${platform}_${i}`,
      title: (idx.title >= 0 ? r[idx.title] : "") || "Vidéo importée",
      platform,
      at: d.toISOString(),
      views,
      likes: idx.likes >= 0 ? parseNumber(r[idx.likes]) : undefined,
      comments: idx.comments >= 0 ? parseNumber(r[idx.comments]) : undefined,
      shares: idx.shares >= 0 ? parseNumber(r[idx.shares]) : undefined,
      durationSec: idx.duration >= 0 ? parseDurationSec(r[idx.duration]) : undefined,
      origin: "import",
    });
    imported++;
  }
  save();
  return { imported, skipped, columns: header.slice(0, 10) };
}

/* ---------------- Sync YouTube (clé API gratuite) ---------------- */

export async function syncYouTube(apiKey: string, handle: string): Promise<{ imported: number; channel?: string }> {
  if (!apiKey) throw new Error("Ajoute une clé API YouTube dans Réglages (gratuite, sans OAuth)");
  const h = handle.startsWith("@") ? handle : "@" + handle;
  const chRes = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet,statistics&forHandle=${encodeURIComponent(
      h
    )}&key=${encodeURIComponent(apiKey)}`
  );
  if (!chRes.ok) throw new Error(`YouTube ${chRes.status} : ${(await chRes.text()).slice(0, 200)}`);
  const chJson: any = await chRes.json();
  const channel = chJson.items?.[0];
  if (!channel) throw new Error(`Chaîne ${h} introuvable`);
  const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error("Playlist d'uploads introuvable");

  const plRes = await fetch(
    `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}&key=${encodeURIComponent(
      apiKey
    )}`
  );
  const plJson: any = await plRes.json();
  const ids: string[] = (plJson.items || []).map((it: any) => it.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return { imported: 0, channel: channel.snippet?.title };

  const vRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${ids.join(",")}&key=${encodeURIComponent(
      apiKey
    )}`
  );
  const vJson: any = await vRes.json();
  let imported = 0;
  for (const v of vJson.items || []) {
    const pub = new Date(v.snippet?.publishedAt);
    if (Number.isNaN(pub.getTime())) continue;
    const dur = String(v.contentDetails?.duration || "");
    const m = dur.match(/PT(?:(\d+)M)?(?:(\d+)S)?/);
    const sec = m ? (+(m[1] || 0)) * 60 + (+(m[2] || 0)) : undefined;
    addPost({
      id: `yt_${v.id}`,
      title: v.snippet?.title || "Vidéo YouTube",
      platform: "youtube",
      at: pub.toISOString(),
      views: parseInt(v.statistics?.viewCount || "0", 10),
      likes: parseInt(v.statistics?.likeCount || "0", 10),
      comments: parseInt(v.statistics?.commentCount || "0", 10),
      durationSec: sec,
      origin: "sync",
    });
    imported++;
  }
  save();
  return { imported, channel: channel.snippet?.title };
}
