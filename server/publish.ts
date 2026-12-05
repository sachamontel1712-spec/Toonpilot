import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DB, Video } from "./db";
import { MEDIA_DIR, log, save } from "./db";

export const YT_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

export function youtubeAuthUrl(db: DB, redirectUri: string): string {
  const { clientId } = db.settings.publish.youtube;
  if (!clientId) throw new Error("Renseigne l'ID client Google dans Réglages → Comptes");
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YT_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString();
}

export async function youtubeExchange(db: DB, code: string, redirectUri: string) {
  const { clientId, clientSecret } = db.settings.publish.youtube;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const json: any = await res.json();
  if (!res.ok) throw new Error(`Google token ${res.status} : ${json?.error_description || json?.error}`);
  db.accounts.youtube = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: Date.now() + (json.expires_in || 3600) * 1000 - 60000,
    connectedAt: new Date().toISOString(),
  };
  // récupère le nom de la chaîne
  try {
    const ch = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
      headers: { Authorization: `Bearer ${json.access_token}` },
    });
    const chJson: any = await ch.json();
    if (chJson.items?.[0]) {
      db.accounts.youtube.channelTitle = chJson.items[0].snippet.title;
      db.accounts.youtube.channelId = chJson.items[0].id;
      if (!db.settings.analyze.youtubeApiKey || db.settings.channelName === "ma_chaine") {
        db.settings.channelName = "@" + (chJson.items[0].snippet.customUrl || db.accounts.youtube.channelTitle);
      }
    }
  } catch {}
  save();
  return db.accounts.youtube;
}

async function youtubeToken(db: DB): Promise<string> {
  const acc = db.accounts.youtube;
  if (!acc?.refreshToken) throw new Error("YouTube non connecté");
  if (acc.accessToken && acc.expiresAt && acc.expiresAt > Date.now()) return acc.accessToken;
  const { clientId, clientSecret } = db.settings.publish.youtube;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: acc.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json: any = await res.json();
  if (!res.ok) throw new Error(`Renouvellement Google impossible : ${json?.error_description || json?.error}`);
  acc.accessToken = json.access_token;
  acc.expiresAt = Date.now() + (json.expires_in || 3600) * 1000 - 60000;
  save();
  return acc.accessToken;
}

export async function uploadYouTube(db: DB, video: Video): Promise<string> {
  const token = await youtubeToken(db);
  if (!video.videoFile) throw new Error("Aucun fichier vidéo");
  const path = join(MEDIA_DIR, video.videoFile);
  const bytes = readFileSync(path);
  const isShort = (video.durationMs || 0) < 62000;
  const title = (isShort ? `${video.title} #Shorts` : video.title).slice(0, 95);
  const description =
    `${video.hook}\n\n${video.caption}\n\n${video.hashtags.join(" ")}\n\n` +
    `Généré et posté automatiquement par Autotoons.`;

  const init = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(bytes.length),
        "X-Upload-Content-Type": "video/mp4",
      },
      body: JSON.stringify({
        snippet: {
          title,
          description,
          tags: video.hashtags.map((h) => h.replace("#", "")),
          categoryId: "24",
        },
        status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
      }),
    }
  );
  if (!init.ok) throw new Error(`YouTube init ${init.status} : ${(await init.text()).slice(0, 250)}`);
  const uploadUrl = init.headers.get("location");
  if (!uploadUrl) throw new Error("YouTube : URL d'upload absente");

  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.length) },
    body: bytes,
  });
  const json: any = await put.json().catch(() => ({}));
  if (!put.ok) throw new Error(`YouTube upload ${put.status} : ${JSON.stringify(json).slice(0, 250)}`);
  const id = json.id;
  return `https://youtube.com/shorts/${id}`;
}

export async function uploadTikTok(db: DB, video: Video): Promise<string> {
  const token = db.accounts.tiktok?.accessToken;
  if (!token) throw new Error("TikTok non connecté (colle un access token dans Réglages → Comptes)");
  if (!video.videoFile) throw new Error("Aucun fichier vidéo");
  const bytes = readFileSync(join(MEDIA_DIR, video.videoFile));
  const size = bytes.length;
  const chunkSize = size < 5 * 1024 * 1024 ? size : 10 * 1024 * 1024;
  const total = Math.ceil(size / chunkSize);

  const init = await fetch("https://open.tiktokapis.com/v2/post/publish/inbox/video/init/", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({
      source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunkSize, total_chunk_count: total },
    }),
  });
  const initJson: any = await init.json().catch(() => ({}));
  if (!init.ok || initJson?.error?.code !== "ok") {
    throw new Error(`TikTok init ${init.status} : ${JSON.stringify(initJson?.error || initJson).slice(0, 250)}`);
  }
  const uploadUrl = initJson.data?.upload_url;
  const publishId = initJson.data?.publish_id;
  if (!uploadUrl) throw new Error("TikTok : URL d'upload absente");

  for (let i = 0; i < total; i++) {
    const start = i * chunkSize;
    const end = Math.min(size, start + chunkSize) - 1;
    const res = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "video/mp4",
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
      body: bytes.subarray(start, end + 1),
    });
    if (!res.ok) throw new Error(`TikTok chunk ${i} ${res.status}`);
  }
  return `tiktok://inbox/${publishId}`;
}

export const ASSISTED_URLS: Record<string, { url: string; label: string }> = {
  youtube: { url: "https://studio.youtube.com/channel/UC/videos/upload", label: "YouTube Studio" },
  tiktok: { url: "https://www.tiktok.com/tiktokstudio/upload?from=upload", label: "TikTok Studio" },
  instagram: { url: "https://www.instagram.com/", label: "Instagram" },
};

export type PublishResult = {
  platform: string;
  ok: boolean;
  assisted?: boolean;
  url?: string;
  error?: string;
};

export async function publishVideo(db: DB, video: Video, platforms: string[]): Promise<PublishResult[]> {
  const results: PublishResult[] = [];
  for (const platform of platforms) {
    try {
      if (platform === "youtube" && db.settings.publish.youtube.enabled && db.accounts.youtube?.refreshToken) {
        const url = await uploadYouTube(db, video);
        results.push({ platform, ok: true, url });
      } else if (platform === "tiktok" && db.settings.publish.tiktok.enabled && db.accounts.tiktok?.accessToken) {
        const url = await uploadTikTok(db, video);
        results.push({ platform, ok: true, url });
      } else {
        results.push({
          platform,
          ok: true,
          assisted: true,
          url: ASSISTED_URLS[platform]?.url,
          error:
            platform === "instagram"
              ? "Instagram n'accepte pas d'upload local sans URL publique : export assisté (1 clic)."
              : "Compte non connecté : export assisté (1 clic).",
        });
      }
    } catch (e: any) {
      log("error", `Publication ${platform} échouée : ${e.message}`);
      results.push({ platform, ok: false, error: e.message });
    }
  }

  const anyAuto = results.some((r) => r.ok && !r.assisted);
  const resolved = results.filter((r) => r.ok).map((r) => r.platform);
  video.publishedUrls = { ...(video.publishedUrls || {}) };
  for (const r of results) if (r.url) video.publishedUrls[r.platform] = r.url;
  if (anyAuto) {
    video.status = "published";
    video.publishedAt = video.publishedAt || new Date().toISOString();
    video.platforms = [...new Set([...video.platforms, ...resolved])];
  } else {
    video.status = "ready";
    video.platforms = [...new Set([...video.platforms, ...resolved])];
  }
  video.updatedAt = new Date().toISOString();
  save();
  return results;
}
