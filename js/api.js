const DEFAULT_TMDB_KEY = "15d2ea6d0dc1d476efbca3eba2b9bbfb";

export const OTT_PLATFORMS = [
  { id: "netflix", name: "Netflix", providerId: 8 },
  { id: "prime", name: "Prime Video", providerId: 119 },
  { id: "hotstar", name: "JioHotstar", providerId: 2336 },
  { id: "apple", name: "Apple TV+", providerId: 350 },
  { id: "crunchyroll", name: "Crunchyroll", providerId: 283 },
  { id: "sonyliv", name: "SonyLIV", providerId: 237 },
  { id: "zee5", name: "Zee5", providerId: 232 },
  { id: "mxplayer", name: "MX Player", providerId: 515 }
];

export const GENRES = [
  { id: 28, name: "Action" },
  { id: 35, name: "Comedy" },
  { id: 53, name: "Thriller" },
  { id: 878, name: "Sci-Fi" },
  { id: 27, name: "Horror" },
  { id: 16, name: "Animation" },
  { id: 10749, name: "Romance" },
  { id: 80, name: "Crime" }
];

export function getConfig() {
  return {
    lang: localStorage.getItem("pdaf_lang") || "en",
    serverId: localStorage.getItem("pdaf_server") || "vidlink",
    customKey: localStorage.getItem("pdaf_tmdb_key") || "",
    ambient: localStorage.getItem("pdaf_ambient") !== "0"
  };
}

export function posterSrc(path, original = false) {
  if (!path) return "/logo.jpg";
  if (path.startsWith("http")) return path;
  const size = original ? "original" : "w500";
  return `/api/img/${size}${path}`;
}

export async function tmdb(path, params = {}) {
  const cfg = getConfig();
  const qs = new URLSearchParams({
    api_key: cfg.customKey.trim() || DEFAULT_TMDB_KEY,
    language: cfg.lang === "hi" ? "hi-IN" : "en-US",
    ...params
  });

  try {
    const edgeRes = await fetch(`/api/tmdb${path}?${qs.toString()}`);
    if (edgeRes.ok && edgeRes.headers.get("content-type")?.includes("json")) {
      return await edgeRes.json();
    }
  } catch (_) {}

  const directRes = await fetch(`https://api.themoviedb.org/3${path}?${qs.toString()}`);
  if (!directRes.ok) throw new Error(`TMDB HTTP ${directRes.status}`);
  return await directRes.json();
}

export function normalizeItem(raw, fallbackType = "movie") {
  const type = raw.media_type || (raw.first_air_date ? "tv" : fallbackType);
  return {
    id: raw.id,
    type,
    title: raw.title || raw.name || raw.original_title || raw.original_name || "Untitled",
    overview: raw.overview || "",
    poster_path: raw.poster_path || "",
    backdrop_path: raw.backdrop_path || "",
    vote_average: Number(raw.vote_average || 0),
    year: (raw.release_date || raw.first_air_date || "").slice(0, 4)
  };
}

export async function fetchM3u(url) {
  const proxyUrl = `/api/proxy?url=${encodeURIComponent(url)}`;
  let text = "";
  try {
    const r = await fetch(proxyUrl);
    if (r.ok) text = await r.text();
  } catch (_) {}

  if (!text) {
    const direct = await fetch(url);
    text = await direct.text();
  }

  const channels = [];
  let name = "Live Channel";
  let group = "Live";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      name = line.split(",").pop()?.trim() || "Live Channel";
      const gm = line.match(/group-title="([^"]*)"/);
      group = gm && gm[1] ? gm[1] : "Live";
    } else if (!line.startsWith("#")) {
      channels.push({ name, group, url: line });
    }
  }
  return channels;
}
