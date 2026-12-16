const crypto = require("crypto");

const HOSTS = [
  "https://api6.aoneroom.com",
  "https://apig.inmoviebox.com",
  "https://api5.aoneroom.com",
  "https://api4sg.aoneroom.com",
  "https://api.inmoviebox.com"
];
let ACTIVE_BASE = HOSTS[0];
const SIGN_KEY = Buffer.from("76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O", "base64");

let cachedToken = null;
let cachedDeviceId = null;
let tokenFetchedAt = 0;

const md5 = (buf) => crypto.createHash("md5").update(buf).digest("hex");
const hmacMd5 = (key, data) => crypto.createHmac("md5", key).update(data).digest("base64");

function normalizeTitle(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

async function signedRequest(method, endpoint, bodyStr = "", token = "", baseOverride = "") {
  const baseUrl = baseOverride || ACTIVE_BASE;
  const hostName = new URL(baseUrl).hostname;
  const ts = String(Date.now());
  const revTs = ts.split("").reverse().join("");
  const clientToken = `${ts},${md5(revTs)}`;
  const u = new URL(baseUrl + endpoint);
  u.searchParams.set("host", hostName);
  const sortedQ = [...u.searchParams.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  const bodyBuf = Buffer.from(bodyStr, "utf8");
  const bodyLen = bodyStr ? String(bodyBuf.length) : "";
  const bodyHash = bodyStr ? md5(bodyBuf.subarray(0, Math.min(bodyBuf.length, 102400))) : "";
  const canonicalPath = u.pathname + (sortedQ ? `?${sortedQ}` : "");
  const canonical = `${method}\napplication/json\napplication/json;charset=UTF-8\n${bodyLen}\n${ts}\n${bodyHash}\n${canonicalPath}`;
  const sig = `${ts}|2|${hmacMd5(SIGN_KEY, Buffer.from(canonical, "utf8"))}`;

  if (!cachedDeviceId) {
    cachedDeviceId = crypto.randomUUID().replace(/-/g, "");
  }

  const clientInfo = JSON.stringify({
    package_name: "com.community.oneroom",
    version_name: "4.0.02",
    version_code: 50020126,
    os: "android",
    os_version: "14",
    install_ch: "ps",
    device_id: cachedDeviceId,
    install_store: "ps",
    gaid: "",
    brand: "Google",
    model: "Pixel 6",
    system_language: "en",
    net: "wifi",
    region: "IN",
    timezone: "Asia/Kolkata",
    sp_code: "40401"
  });

  const headers = {
    "User-Agent": "MovieBox/4.0.02 (Android 14; Pixel 6)",
    Accept: "application/json",
    "Content-Type": "application/json;charset=UTF-8",
    "X-Sign-Version": "2.0",
    appid: "4U01pxRu278GqCZKY9",
    region: "IN",
    lang: "en",
    os: "android",
    "X-Timestamp": ts,
    Referer: `${baseUrl}/`,
    "X-Client-Token": clientToken,
    "x-tr-signature": sig,
    "X-Play-Mode": "2",
    "X-Client-Info": clientInfo,
    "X-Client-Status": token ? "0" : "1"
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const resp = await fetch(u.toString(), {
    method,
    headers,
    body: method === "POST" ? bodyStr : undefined
  });
  return { status: resp.status, json: await resp.json().catch(() => null) };
}

async function getToken(forceRefresh = false) {
  if (!forceRefresh && cachedToken && Date.now() - tokenFetchedAt < 30 * 60 * 1000) {
    return cachedToken;
  }
  if (!cachedDeviceId) {
    cachedDeviceId = crypto.randomUUID().replace(/-/g, "");
  }
  const body = JSON.stringify({ device_id: cachedDeviceId, deviceId: cachedDeviceId });
  for (const h of HOSTS) {
    try {
      const res = await signedRequest("POST", "/wefeed-mobile-bff/user-api/visitor-login", body, "", h);
      const tok = res?.json?.data?.token;
      if (tok) {
        ACTIVE_BASE = h;
        cachedToken = tok;
        tokenFetchedAt = Date.now();
        return tok;
      }
    } catch (_) {}
  }
  return "";
}

async function runAuthed(method, endpoint, bodyStr = "") {
  let tok = await getToken(false);
  let res = await signedRequest(method, endpoint, bodyStr, tok);
  if (res.status === 401) {
    tok = await getToken(true);
    res = await signedRequest(method, endpoint, bodyStr, tok);
  }
  return res;
}

async function searchMovieBox(keyword, page = 1, pageSize = 15) {
  const res = await runAuthed(
    "POST",
    "/wefeed-mobile-bff/subject-api/search",
    JSON.stringify({ keyword, page, pageSize })
  );
  const items = res?.json?.data?.items || res?.json?.data?.list || [];
  return items.map((it) => ({
    subjectId: String(it.subjectId || it.id || ""),
    title: it.title || it.name || "",
    isTvShow: Number(it.subjectType || 1) === 2,
    poster: it.cover?.url || it.poster || "",
    rating: it.imdbRatingValue || "",
    year: String(it.releaseDate || "").slice(0, 4),
    genre: Array.isArray(it.genre) ? it.genre : String(it.genre || "").split(",").filter(Boolean),
    description: it.description || ""
  }));
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n || Number.isNaN(n)) return "";
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${Math.max(1, Math.round(n / (1024 * 1024)))} MB`;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const reqUrl = new URL(req.url || "/", "https://localhost");
    const action = reqUrl.searchParams.get("action") || "search";

    if (action === "search") {
      const q = (reqUrl.searchParams.get("q") || "").trim();
      if (!q) return res.status(200).json({ items: [] });
      const items = await searchMovieBox(q, 1, 18);
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
      return res.status(200).json({ items });
    }

    if (action === "detail") {
      const id = (reqUrl.searchParams.get("id") || "").trim();
      if (!id) return res.status(400).json({ error: "Missing subjectId" });
      const r = await runAuthed("GET", `/wefeed-mobile-bff/subject-api/get?subjectId=${encodeURIComponent(id)}`);
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.status(200).json(r.json || {});
    }

    if (action === "play") {
      let subjectId = (reqUrl.searchParams.get("id") || "").trim();
      const title = (reqUrl.searchParams.get("title") || "").trim();
      const mediaType = reqUrl.searchParams.get("type") || "movie";
      const se = Number(reqUrl.searchParams.get("se") || 0);
      const ep = Number(reqUrl.searchParams.get("ep") || 0);

      if (!subjectId && title) {
        const candidates = await searchMovieBox(title, 1, 12);
        const targetNorm = normalizeTitle(title);
        const wantTv = mediaType === "tv";
        const exact = candidates.find((c) => c.isTvShow === wantTv && normalizeTitle(c.title.replace(/\[.*?\]/g, "")) === targetNorm)
          || candidates.find((c) => normalizeTitle(c.title).includes(targetNorm))
          || candidates.find((c) => c.isTvShow === wantTv)
          || candidates[0];
        if (exact) subjectId = exact.subjectId;
      }

      if (!subjectId) {
        return res.status(200).json({ streams: [], captions: [], subjectId: "" });
      }

      const playSe = mediaType === "tv" ? Math.max(1, se) : 0;
      const playEp = mediaType === "tv" ? Math.max(1, ep) : 0;
      const playRes = await runAuthed(
        "GET",
        `/wefeed-mobile-bff/subject-api/play-info?subjectId=${encodeURIComponent(subjectId)}&se=${playSe}&ep=${playEp}&quality=1080p`
      );
      const data = playRes?.json?.data || {};
      const streams = (data.streams || []).map((s) => ({
        id: String(s.id || ""),
        quality: s.resolutions ? `${s.resolutions}p` : (s.resolution || "HD"),
        format: s.format || "MP4",
        sizeBytes: Number(s.size || 0),
        sizeLabel: formatBytes(s.size),
        url: s.url || "",
        proxiedUrl: s.url ? `/api/proxy?url=${encodeURIComponent(s.url)}` : ""
      })).filter((s) => s.url);

      const captions = (data.captions || data.subtitles || []).map((c) => ({
        lang: c.lanName || c.lan || c.language || "Subtitle",
        url: c.url ? `/api/proxy?url=${encodeURIComponent(c.url)}` : ""
      })).filter((c) => c.url);

      res.setHeader("Cache-Control", "public, s-maxage=120");
      return res.status(200).json({
        subjectId,
        title: data.title || title,
        streams,
        captions
      });
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (err) {
    return res.status(502).json({ error: "MovieBox upstream error", message: err?.message || "Unknown" });
  }
};
