const DEFAULT_TMDB_KEY = "15d2ea6d0dc1d476efbca3eba2b9bbfb";

export const OTT_PLATFORMS = [
  { id: "netflix", name: "Netflix", badge: "N", bg: "linear-gradient(135deg,#000,#2a0407)", fg: "#e50914", providerId: 8 },
  { id: "prime", name: "Prime Video", badge: "prime", bg: "linear-gradient(135deg,#05213d,#00a8e1)", fg: "#fff", providerId: 119 },
  { id: "hotstar", name: "JioHotstar", badge: "Hotstar", bg: "linear-gradient(135deg,#071449,#1e40af)", fg: "#ffd166", providerId: 2336 },
  { id: "apple", name: "Apple TV+", badge: "tv+", bg: "linear-gradient(135deg,#111,#2d2d34)", fg: "#fff", providerId: 350 },
  { id: "crunchyroll", name: "Crunchyroll", badge: "CR", bg: "linear-gradient(135deg,#331100,#f47521)", fg: "#fff", providerId: 283 },
  { id: "sonyliv", name: "SonyLIV", badge: "LIV", bg: "linear-gradient(135deg,#181029,#6d28d9)", fg: "#fff", providerId: 237 },
  { id: "zee5", name: "ZEE5", badge: "Z5", bg: "linear-gradient(135deg,#1b0926,#a21caf)", fg: "#fff", providerId: 232 },
  { id: "mxplayer", name: "MX Player", badge: "MX", bg: "linear-gradient(135deg,#032340,#0284c7)", fg: "#fff", providerId: 515 }
];

export const HOME_CATEGORIES = [
  { id: "all", label: "All", labelHi: "सभी" },
  { id: "indian", label: "Indian & Hindi", labelHi: "हिंदी / बॉलीवुड" },
  { id: "movie", label: "Movies", labelHi: "फ़िल्में" },
  { id: "tv", label: "Web Series", labelHi: "वेब सीरीज़" },
  { id: "anime", label: "Anime", labelHi: "एनीमे" },
  { id: "south", label: "South Hindi", labelHi: "साउथ हिंदी" },
  { id: "hollywood", label: "Hollywood", labelHi: "हॉलीवुड" }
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
    serverId: localStorage.getItem("pdaf_server") || "moviebox",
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
    api_key: DEFAULT_TMDB_KEY,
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

export async function movieboxSearch(q) {
  const r = await fetch(`/api/moviebox?action=search&q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  const data = await r.json();
  return (data.items || []).map((it) => ({
    id: `mb_${it.subjectId}`,
    mbId: it.subjectId,
    type: it.isTvShow ? "tv" : "movie",
    title: it.title,
    overview: it.description || "",
    poster_path: it.poster || "",
    backdrop_path: it.poster || "",
    vote_average: Number(it.rating || 0),
    year: it.year || "",
    isMovieBox: true
  }));
}

export async function movieboxPlay({ mbId = "", title = "", type = "movie", se = 0, ep = 0 }) {
  const qs = new URLSearchParams({
    action: "play",
    id: mbId,
    title,
    type,
    se: String(se),
    ep: String(ep)
  });
  const r = await fetch(`/api/moviebox?${qs.toString()}`);
  if (!r.ok) return { streams: [], captions: [], subjectId: "" };
  return await r.json();
}

export function normalizeItem(raw, fallbackType = "movie") {
  if (raw.isMovieBox) return raw;
  const type = raw.media_type || (raw.first_air_date ? "tv" : fallbackType);
  return {
    id: String(raw.id),
    mbId: "",
    type,
    title: raw.title || raw.name || raw.original_title || raw.original_name || "Untitled",
    overview: raw.overview || "",
    poster_path: raw.poster_path || "",
    backdrop_path: raw.backdrop_path || "",
    vote_average: Number(raw.vote_average || 0),
    year: (raw.release_date || raw.first_air_date || "").slice(0, 4),
    isMovieBox: false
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
  return parseM3u(text);
}

export function parseM3u(text) {
  const lines = text.split(/\r?\n/);
  const list = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      const name = line.split(",").pop()?.trim() || "Live Channel";
      const logo = (line.match(/tvg-logo="([^"]*)"/i) || [])[1] || "";
      const group = (line.match(/group-title="([^"]*)"/i) || [])[1] || "General";
      cur = { name, logo, group };
    } else if (!line.startsWith("#") && cur) {
      cur.url = line;
      list.push(cur);
      cur = null;
    }
  }
  return list;
}
