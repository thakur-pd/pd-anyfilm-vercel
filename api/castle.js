const crypto = require("crypto");

const HOSTS = [
  "https://api.hwnou.com",
  "https://api.flucn.com",
  "https://api.fszcxy.com",
  "https://api.castlemov.in"
];

const CHANNEL = "IndiaA";
const CLIENT_TYPE = "1";
const LANG = "en-US";
const PACKAGE_NAME = "com.external.castle";
const APK_SIGN_KEY = "ED0955EB04E67A1D9F3305B95454FED485261475";
const JNI_SUFFIX = Buffer.from("T!BgJB", "utf8");

let cachedHost = null;
let cachedKey = null;
let keyFetchedAt = 0;

function normalizeTitle(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function decryptPayload(rawText, key) {
  const t = String(rawText || "").trim();
  if (!t) return null;
  if (t.startsWith("{") && t.endsWith("}")) {
    return JSON.parse(t);
  }
  const decipher = crypto.createDecipheriv("aes-128-cbc", key, key);
  const plain = Buffer.concat([decipher.update(Buffer.from(t, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(plain);
}

async function ensureKey(force = false) {
  if (!force && cachedHost && cachedKey && Date.now() - keyFetchedAt < 20 * 60 * 1000) {
    return { host: cachedHost, key: cachedKey };
  }
  for (const host of HOSTS) {
    try {
      const r = await fetch(`${host}/v0.1/system/getSecurityKey/1?channel=${CHANNEL}&clientType=${CLIENT_TYPE}&lang=${LANG}`, {
        headers: { "User-Agent": "okhttp/4.9.0" }
      });
      if (!r.ok) continue;
      const j = await r.json();
      if (j?.code === 200 && j?.data) {
        const raw = Buffer.from(j.data, "base64");
        const key = Buffer.concat([raw, JNI_SUFFIX]).subarray(0, 16);
        cachedHost = host;
        cachedKey = key;
        keyFetchedAt = Date.now();
        return { host, key };
      }
    } catch (_) {}
  }
  throw new Error("Unable to reach Castle API key endpoint");
}

async function castleGet(endpoint, params = {}) {
  const { host, key } = await ensureKey();
  const u = new URL(`${host}/${endpoint}`);
  const all = { ...params, channel: CHANNEL, clientType: CLIENT_TYPE, lang: LANG, packageName: PACKAGE_NAME };
  for (const [k, v] of Object.entries(all)) u.searchParams.set(k, String(v));
  const r = await fetch(u.toString(), { headers: { "User-Agent": "okhttp/4.9.0" } });
  return decryptPayload(await r.text(), key);
}

async function castlePost(endpoint, bodyObj) {
  const { host, key } = await ensureKey();
  const u = new URL(`${host}/${endpoint}`);
  u.searchParams.set("channel", CHANNEL);
  u.searchParams.set("clientType", CLIENT_TYPE);
  u.searchParams.set("lang", LANG);
  u.searchParams.set("packageName", PACKAGE_NAME);
  const r = await fetch(u.toString(), {
    method: "POST",
    headers: { "User-Agent": "okhttp/4.9.0", "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(bodyObj)
  });
  return decryptPayload(await r.text(), key);
}

function mapItem(item) {
  const idVal = item?.id ?? item?.movieId;
  const title = item?.title || item?.name;
  if (!idVal || !title) return null;
  const poster = item.coverVerticalImage || item.coverImage || item.coverHorizontalImage || "";
  const backdrop = item.coverHorizontalImage || poster;
  const movieType = Number(item.movieType ?? 2);
  const isTv = [1, 3, 5].includes(movieType);
  const score = Number(item.score || 0);
  const pub = Number(item.publishTime || 0);
  const year = pub > 0 ? String(new Date(pub).getUTCFullYear()) : "";
  const genres = Array.isArray(item.tags) ? item.tags.map((t) => t?.name || t).filter(Boolean) : [];
  return {
    id: `castle_${idVal}`,
    castleId: String(idVal),
    title,
    type: isTv ? "tv" : "movie",
    poster_path: poster,
    backdrop_path: backdrop,
    vote_average: score,
    year,
    genres,
    overview: item.briefIntroduction || item.description || "",
    isCastle: true
  };
}

async function resolveCastleVideo({ id = "", title = "", type = "movie", se = 1, ep = 1, langId = "" }) {
  let movieId = String(id || "").replace(/^castle_/, "").trim();
  if (!movieId && title) {
    const srch = await castleGet("film-api/v1.1.0/movie/searchByKeyword", {
      keyword: title, mode: "1", page: "1", size: "20"
    });
    const rows = (srch?.data?.rows || []).map(mapItem).filter(Boolean);
    const normTarget = normalizeTitle(title);
    const wantTv = type === "tv";
    const pick =
      rows.find((x) => x.type === (wantTv ? "tv" : "movie") && normalizeTitle(x.title) === normTarget) ||
      rows.find((x) => normalizeTitle(x.title) === normTarget) ||
      rows.find((x) => normalizeTitle(x.title).includes(normTarget) && x.type === (wantTv ? "tv" : "movie")) ||
      rows.find((x) => normalizeTitle(x.title).includes(normTarget)) ||
      rows[0];
    if (pick) movieId = pick.castleId;
  }

  if (!movieId) return { streams: [], languages: [], subtitles: [], castleId: "" };

  const detJson = await castleGet("film-api/v1.9.9/movie", { movieId });
  const dataObj = detJson?.data || {};
  let targetMovieId = movieId;
  const seasonsArr = dataObj.seasons || [];
  if (seasonsArr.length > 0) {
    const sMatch = seasonsArr.find((s) => Number(s.number) === Number(se));
    if (sMatch?.movieId) targetMovieId = String(sMatch.movieId);
  }

  let targetData = dataObj;
  if (targetMovieId !== movieId) {
    const sJson = await castleGet("film-api/v1.9.9/movie", { movieId: targetMovieId });
    targetData = sJson?.data || dataObj;
  }

  const epsArr = targetData.episodes || [];
  const epObj = epsArr.find((e) => Number(e.number) === Number(ep)) || epsArr[0];
  const epId = String(epObj?.id || targetMovieId);

  const languages = [];
  for (const t of epObj?.tracks || []) {
    if (t.languageId && t.languageName && !languages.some((l) => l.id === String(t.languageId))) {
      languages.push({ id: String(t.languageId), name: t.languageName });
    }
  }

  const body = {
    mode: "1",
    appMarket: "GuanWang",
    clientType: CLIENT_TYPE,
    woolUser: "false",
    apkSignKey: APK_SIGN_KEY,
    androidVersion: "13",
    movieId: targetMovieId,
    episodeId: epId,
    isNewUser: "true",
    resolution: "2",
    packageName: PACKAGE_NAME
  };
  if (langId) body.languageId = String(langId);

  const vidJson = await castlePost("film-api/v2.0.1/movie/getVideo2", body);
  const streamData = vidJson?.data || {};
  const baseUrl = streamData.videoUrl || "";
  if (!baseUrl) return { streams: [], languages, subtitles: [], castleId: movieId };

  const streams = [];
  const toPlayUrl = (rawU) => {
    const isPrev = Boolean(streamData.isPreview || rawU.includes("index_preview"));
    return isPrev ? `/api/castle?action=m3u8&url=${encodeURIComponent(rawU)}` : `/api/proxy?url=${encodeURIComponent(rawU)}`;
  };
  if (baseUrl.includes("/720/")) {
    const u1080 = baseUrl.replace("/720/", "/1080/");
    try {
      const h = await fetch(u1080, { method: "HEAD", headers: { "User-Agent": "okhttp/4.9.0" } });
      if (h.ok) streams.push({ quality: "1080p", url: u1080, proxiedUrl: toPlayUrl(u1080) });
    } catch (_) {}
  }
  streams.push({ quality: "720p", url: baseUrl, proxiedUrl: toPlayUrl(baseUrl) });
  if (baseUrl.includes("/720/")) {
    const u480 = baseUrl.replace("/720/", "/480/");
    streams.push({ quality: "480p", url: u480, proxiedUrl: toPlayUrl(u480) });
  }

  const subtitles = (streamData.subtitles || [])
    .filter((s) => s.url)
    .map((s) => ({ lang: s.title || "English", url: `/api/proxy?url=${encodeURIComponent(s.url)}` }));

  return {
    castleId: movieId,
    title: dataObj.title || dataObj.name || title,
    streams,
    languages,
    subtitles,
    isPreview: Boolean(streamData.isPreview || baseUrl.includes("index_preview"))
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const u = new URL(req.url || "/", "https://localhost");
    const action = u.searchParams.get("action") || "search";

    if (action === "search") {
      const q = (u.searchParams.get("q") || "").trim();
      if (!q) return res.status(200).json({ items: [] });
      const json = await castleGet("film-api/v1.1.0/movie/searchByKeyword", {
        keyword: q, mode: "1", page: "1", size: "24"
      });
      const items = (json?.data?.rows || []).map(mapItem).filter(Boolean);
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.status(200).json({ items });
    }

    if (action === "home") {
      const json = await castleGet("film-api/v0.1/category/home", {
        locationId: "1001", mode: "1", page: "1", size: "30"
      });
      const sections = (json?.data?.rows || []).map((row) => ({
        title: row.name || "Featured",
        items: (row.contents || []).map(mapItem).filter(Boolean)
      })).filter((s) => s.items.length > 0);
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.status(200).json({ sections });
    }

    if (action === "detail") {
      const id = (u.searchParams.get("id") || "").replace(/^castle_/, "").trim();
      if (!id) return res.status(400).json({ error: "Missing id" });
      const json = await castleGet("film-api/v1.9.9/movie", { movieId: id });
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.status(200).json({ data: json?.data || {} });
    }

    if (action === "m3u8") {
      const target = (u.searchParams.get("url") || "").trim();
      if (!target.startsWith("http")) return res.status(400).send("Missing url");
      const raw = await (await fetch(target, { headers: { "User-Agent": "okhttp/4.9.0" } })).text();
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const segs = lines.filter((l) => !l.startsWith("#"));
      const base = target.substring(0, target.lastIndexOf("/") + 1);
      const toProxy = (ref) => {
        const abs = ref.startsWith("http") ? ref : `${base}${ref}`;
        return `/api/proxy?url=${encodeURIComponent(abs)}`;
      };
      let outLines = lines.filter((l) => l !== "#EXT-X-ENDLIST").map((l) => (l.startsWith("#") ? l : toProxy(l)));
      const lastSeg = segs[segs.length - 1] || "";
      const m = lastSeg.match(/^(.*?)(\d+)\.(jpg|ts|mp4|aac)(\?.*)?$/i);
      if (m) {
        const [, prefix, numStr, ext, qStr = ""] = m;
        const absPrefix = prefix.startsWith("http") ? prefix : `${base}${prefix}`;
        const lastNum = Number(numStr);
        const segOk = async (n) => {
          try {
            const h = await fetch(`${absPrefix}${n}.${ext}${qStr}`, { method: "HEAD", headers: { "User-Agent": "okhttp/4.9.0" } });
            return h.ok;
          } catch { return false; }
        };
        if (await segOk(lastNum + 1)) {
          let low = lastNum;
          let high = lastNum + 500;
          while (await segOk(high)) { low = high; high += 500; if (high - lastNum > 5000) break; }
          while (low < high) {
            const mid = Math.floor((low + high + 1) / 2);
            if (await segOk(mid)) low = mid; else high = mid - 1;
          }
          const durations = lines.filter((l) => l.startsWith("#EXTINF:")).map((l) => parseFloat(l.slice(8)) || 3).filter(Boolean);
          const avgDur = durations.length ? (durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(6) : "3.500000";
          for (let n = lastNum + 1; n <= low; n++) {
            outLines.push(`#EXTINF:${avgDur},`);
            outLines.push(`/api/proxy?url=${encodeURIComponent(`${absPrefix}${n}.${ext}${qStr}`)}`);
          }
        }
      }
      outLines.push("#EXT-X-ENDLIST");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.status(200).send(outLines.join("\n"));
    }

    if (action === "play") {
      const out = await resolveCastleVideo({
        id: u.searchParams.get("id") || "",
        title: u.searchParams.get("title") || "",
        type: u.searchParams.get("type") || "movie",
        se: Number(u.searchParams.get("se") || 1),
        ep: Number(u.searchParams.get("ep") || 1),
        langId: u.searchParams.get("lang") || ""
      });
      res.setHeader("Cache-Control", "public, s-maxage=120");
      return res.status(200).json(out);
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (err) {
    return res.status(502).json({ error: "Castle upstream error", message: err?.message || "Unknown" });
  }
};
