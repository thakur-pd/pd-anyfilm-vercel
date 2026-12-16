import {
  GENRES,
  HOME_CATEGORIES,
  OTT_PLATFORMS,
  castleDetail,
  castlePlay,
  castleSearch,
  fetchM3u,
  getConfig,
  normalizeItem,
  posterSrc,
  tmdb
} from "./api.js";
import { applyAmbientVisuals, openTheater, playLiveChannel, stopLiveChannel, stopTheater, toggleAmbient } from "./player.js";

const INDIA_M3U = "https://iptv-org.github.io/iptv/countries/in.m3u";

const I18N = {
  en: {
    navHome: "Home", navSearch: "Search", navLive: "Live TV", navDownload: "Download", navSettings: "Settings",
    continueWatching: "Continue Watching", trendingNow: "Trending Now", indianCinema: "Bollywood & Indian Cinema",
    popularSeries: "Popular Web Series", animeHits: "Top Anime", actionThriller: "Action & Thriller", scifiFantasy: "Sci-Fi & Fantasy",
    searchHeading: "Search Movies, Series & Hindi Dubbed", searchBtn: "Search",
    liveTvHeading: "Live TV Channels", liveTvSub: "Indian & Global IPTV with Edge CORS Proxy + Ambient Glow",
    reloadChannels: "Reload India", customM3u: "Custom M3U Playlist URL", loadBtn: "Load",
    downloadHeading: "Downloads & Offline Queue", downloadSub: "Direct HD MP4 downloads with quality & file size selection",
    playbackPreferences: "Playback & Experience", appLanguage: "App Language",
    iosInstallTitle: "Install on iPhone & Other Devices", myWatchlist: "My Watchlist", watchHistory: "Watch History",
    back: "Back", streamHd: "Stream in High Definition", downloadBtn: "Download (Quality & Size)",
    episodesTitle: "Seasons & Episodes", topCast: "Cast", moreLikeThis: "More Like This"
  },
  hi: {
    navHome: "होम", navSearch: "खोजें", navLive: "लाइव टीवी", navDownload: "डाउनलोड", navSettings: "सेटिंग्स",
    continueWatching: "जहाँ छोड़ा था वहाँ से देखें", trendingNow: "अभी ट्रेंडिंग", indianCinema: "बॉलीवुड और इंडियन सिनेमा",
    popularSeries: "लोकप्रिय वेब सीरीज़", animeHits: "टॉप एनीमे", actionThriller: "एक्शन और थ्रिलर", scifiFantasy: "साइ-फ़ाई और फैंटेसी",
    searchHeading: "फ़िल्में, वेब सीरीज़ और हिंदी डब्ड खोजें", searchBtn: "खोजें",
    liveTvHeading: "लाइव टीवी चैनल", liveTvSub: "भारतीय और ग्लोबल IPTV चैनल + एम्बिएंट ग्लो",
    reloadChannels: "इंडिया रीलोड", customM3u: "कस्टम M3U प्लेलिस्ट लिंक", loadBtn: "लोड करें",
    downloadHeading: "डाउनलोड्स", downloadSub: "क्वालिटी और साइज़ चुनकर सीधा HD MP4 डाउनलोड करें",
    playbackPreferences: "प्लेबैक और अनुभव", appLanguage: "ऐप की भाषा",
    iosInstallTitle: "iPhone और अन्य डिवाइस में इंस्टॉल करें", myWatchlist: "मेरी वॉचलिस्ट", watchHistory: "देखने का इतिहास",
    back: "वापस", streamHd: "HD में अभी देखें", downloadBtn: "डाउनलोड (क्वालिटी और साइज़)",
    episodesTitle: "सीज़न और एपिसोड", topCast: "कलाकार", moreLikeThis: "ऐसी ही और फ़िल्में"
  }
};

let heroItems = [];
let heroTimer = 0;
let allChannels = [];
let liveActiveGroup = "All";
let currentDetail = null;
let currentOtt = null;
let activeHomeCat = "all";
let searchType = "all";
let liveLoaded = false;

const readStore = (k) => { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; } };
const writeStore = (k, v) => localStorage.setItem(k, JSON.stringify(v.slice(0, 40)));

function showToast(msg) {
  const el = document.getElementById("toastPill");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.hidden = true; }, 2400);
}

function showScreen(name, push = true) {
  if (name !== "player") stopTheater();
  if (name !== "livetv") stopLiveChannel();

  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("is-active", s.dataset.screen === name));
  document.querySelectorAll("[data-route]").forEach((b) => b.classList.toggle("is-active", b.dataset.route === name));

  const mainNavHidden = name === "detail" || name === "player";
  document.getElementById("appTopbar").hidden = mainNavHidden;
  document.getElementById("mobileNav").hidden = mainNavHidden;

  if (push) {
    const hash = name === "home" ? "#home" : `#${name}`;
    if (location.hash !== hash) history.pushState({ screen: name }, "", hash);
  }
  window.scrollTo({ top: 0, behavior: "instant" });

  if (name === "livetv" && !liveLoaded) loadIndianChannels();
  if (name === "download") renderDownloadsList();
  if (name === "settings") renderLibrary();
}

function applyLanguage() {
  const lang = getConfig().lang;
  const dict = I18N[lang] || I18N.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (dict[k]) el.textContent = dict[k];
  });
  document.getElementById("settingLangBtn").textContent = lang === "hi" ? "हिन्दी (Hindi)" : "English";
  renderHomeCategoryChips();
}

function toggleLanguage() {
  const next = getConfig().lang === "hi" ? "en" : "hi";
  localStorage.setItem("pdaf_lang", next);
  applyLanguage();
  loadHome();
}

function makeCard(item) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "media-card";
  btn.innerHTML = `
    <div class="media-thumb">
      <img src="${posterSrc(item.poster_path)}" alt="${item.title.replace(/"/g, "&quot;")}" loading="lazy">
      ${item.vote_average ? `<span class="rating-pill">★ ${item.vote_average.toFixed(1)}</span>` : ""}
      ${item.isCastle ? `<span class="mb-badge">DIRECT HD</span>` : ""}
    </div>
    <p class="media-name">${item.title}</p>
    <p class="media-sub">${item.year || (item.type === "tv" ? "Series" : "Movie")}</p>`;
  btn.onclick = () => openDetail(item);
  return btn;
}

function fillContainer(elId, items) {
  const el = document.getElementById(elId);
  el.innerHTML = "";
  items.forEach((it) => el.appendChild(makeCard(it)));
}

function renderHero(items) {
  heroItems = items.filter((i) => i.backdrop_path || i.poster_path).slice(0, 6);
  const track = document.getElementById("heroTrack");
  const dots = document.getElementById("heroDots");
  track.innerHTML = "";
  dots.innerHTML = "";

  const wl = readStore("pdaf_watchlist");
  heroItems.forEach((item, idx) => {
    const inWl = wl.some((x) => String(x.id) === String(item.id));
    const slide = document.createElement("article");
    slide.className = "hero-slide";
    slide.innerHTML = `
      <img src="${posterSrc(item.backdrop_path || item.poster_path, true)}" alt="${item.title.replace(/"/g, "&quot;")}">
      <div class="hero-scrim"></div>
      <div class="hero-copy">
        <div class="hero-meta-line">
          ${item.year ? `<span>${item.year}</span>` : ""}
          ${item.year && item.vote_average ? `<span>•</span>` : ""}
          ${item.vote_average ? `<span class="hero-star">★ ${item.vote_average.toFixed(1)}</span>` : ""}
        </div>
        <h2 class="hero-title">${item.title}</h2>
        <p class="hero-genres">${item.type === "tv" ? "Web Series" : "Movie"} • HD Streaming</p>
        <div class="hero-actions">
          <button type="button" class="btn-red hero-play">▶ Play</button>
          <button type="button" class="btn-glass hero-wl">${inWl ? "✓ In Watchlist" : "+ Watchlist"}</button>
        </div>
      </div>`;
    slide.onclick = (e) => {
      if (!e.target.closest("button")) openDetail(item);
    };
    slide.querySelector(".hero-play").onclick = () => openDetail(item, true);
    slide.querySelector(".hero-wl").onclick = (e) => {
      toggleWatchlist(item);
      const saved = readStore("pdaf_watchlist").some((x) => String(x.id) === String(item.id));
      e.target.textContent = saved ? "✓ In Watchlist" : "+ Watchlist";
    };
    track.appendChild(slide);

    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `hero-dot${idx === 0 ? " is-active" : ""}`;
    dot.onclick = () => track.scrollTo({ left: idx * track.clientWidth, behavior: "smooth" });
    dots.appendChild(dot);
  });

  track.onscroll = () => {
    if (!track.clientWidth) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    dots.querySelectorAll(".hero-dot").forEach((d, i) => d.classList.toggle("is-active", i === idx));
  };

  clearInterval(heroTimer);
  heroTimer = setInterval(() => {
    if (!document.getElementById("view-home").classList.contains("is-active") || !heroItems.length) return;
    const cur = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    const next = (cur + 1) % heroItems.length;
    track.scrollTo({ left: next * track.clientWidth, behavior: "smooth" });
  }, 5000);
}

function renderHomeOttRow() {
  const row = document.getElementById("homeOttRow");
  row.innerHTML = "";
  OTT_PLATFORMS.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ott-squircle";
    btn.innerHTML = `
      <div class="ott-icon-box" style="background:${p.bg};color:${p.fg};">${p.badge}</div>
      <span class="ott-label">${p.name}</span>`;
    btn.onclick = () => openOttPlatform(p);
    row.appendChild(btn);
  });
}

function renderHomeCategoryChips() {
  const wrap = document.getElementById("homeCategoryChips");
  const isHi = getConfig().lang === "hi";
  wrap.innerHTML = "";
  HOME_CATEGORIES.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `chip${activeHomeCat === c.id ? " is-active" : ""}`;
    btn.textContent = isHi ? c.labelHi : c.label;
    btn.onclick = () => selectHomeCategory(c);
    wrap.appendChild(btn);
  });
}

async function selectHomeCategory(cat) {
  activeHomeCat = cat.id;
  renderHomeCategoryChips();
  const def = document.getElementById("defaultHomeRails");
  const filt = document.getElementById("filteredHomeWrap");

  if (cat.id === "all") {
    def.hidden = false;
    filt.hidden = true;
    return;
  }

  def.hidden = true;
  filt.hidden = false;
  document.getElementById("filteredHomeTitle").textContent = getConfig().lang === "hi" ? cat.labelHi : cat.label;

  let items = [];
  if (cat.id === "indian") {
    const [m, t] = await Promise.all([
      tmdb("/discover/movie", { with_original_language: "hi", sort_by: "popularity.desc" }),
      tmdb("/discover/tv", { with_original_language: "hi", sort_by: "popularity.desc" })
    ]);
    items = [...(m.results || []).map((x) => normalizeItem(x, "movie")), ...(t.results || []).map((x) => normalizeItem(x, "tv"))];
  } else if (cat.id === "movie") {
    items = (await tmdb("/movie/popular")).results.map((x) => normalizeItem(x, "movie"));
  } else if (cat.id === "tv") {
    items = (await tmdb("/tv/popular")).results.map((x) => normalizeItem(x, "tv"));
  } else if (cat.id === "anime") {
    items = (await tmdb("/discover/tv", { with_genres: 16, with_original_language: "ja", sort_by: "popularity.desc" })).results.map((x) => normalizeItem(x, "tv"));
  } else if (cat.id === "south") {
    const d = await tmdb("/discover/movie", { with_original_language: "ta|te|ml|kn", sort_by: "popularity.desc" });
    items = (d.results || []).map((x) => normalizeItem(x, "movie"));
  } else if (cat.id === "hollywood") {
    const d = await tmdb("/discover/movie", { with_original_language: "en", sort_by: "popularity.desc" });
    items = (d.results || []).map((x) => normalizeItem(x, "movie"));
  }
  fillContainer("filteredHomeGrid", items.filter((x) => x.poster_path));
}

async function openOttPlatform(p) {
  currentOtt = p;
  showScreen("ott");
  document.getElementById("ottActiveBadge").textContent = p.badge;
  document.getElementById("ottHubHeading").textContent = `${p.name} Hub`;
  document.getElementById("ottSearchInput").value = "";
  const [mRes, tRes] = await Promise.all([
    tmdb("/discover/movie", { with_watch_providers: p.providerId, watch_region: "IN", sort_by: "popularity.desc" }),
    tmdb("/discover/tv", { with_watch_providers: p.providerId, watch_region: "IN", sort_by: "popularity.desc" })
  ]);
  const combined = [...(mRes.results || []).map((r) => normalizeItem(r, "movie")), ...(tRes.results || []).map((r) => normalizeItem(r, "tv"))]
    .filter((i) => i.poster_path);
  currentOtt._items = combined;
  fillContainer("ottGrid", combined);
}

async function loadHome() {
  renderHomeOttRow();
  renderHomeCategoryChips();
  try {
    const [tr, ind, ser, ani, act, sci] = await Promise.all([
      tmdb("/trending/all/week"),
      tmdb("/discover/movie", { with_original_language: "hi", sort_by: "popularity.desc" }),
      tmdb("/tv/popular"),
      tmdb("/discover/tv", { with_genres: 16, with_original_language: "ja", sort_by: "popularity.desc" }),
      tmdb("/discover/movie", { with_genres: "28,53", sort_by: "popularity.desc" }),
      tmdb("/discover/movie", { with_genres: 878, sort_by: "popularity.desc" })
    ]);
    const trending = (tr.results || []).map((r) => normalizeItem(r)).filter((x) => x.poster_path);
    renderHero(trending);
    fillContainer("trendingRail", trending);
    fillContainer("indianRail", (ind.results || []).map((r) => normalizeItem(r, "movie")).filter((x) => x.poster_path));
    fillContainer("seriesRail", (ser.results || []).map((r) => normalizeItem(r, "tv")).filter((x) => x.poster_path));
    fillContainer("animeRail", (ani.results || []).map((r) => normalizeItem(r, "tv")).filter((x) => x.poster_path));
    fillContainer("actionRail", (act.results || []).map((r) => normalizeItem(r, "movie")).filter((x) => x.poster_path));
    fillContainer("scifiRail", (sci.results || []).map((r) => normalizeItem(r, "movie")).filter((x) => x.poster_path));
    renderContinueWatching();
  } catch (err) {
    showToast(`Loading error: ${err.message}`);
  } finally {
    document.getElementById("splashOverlay").classList.add("is-hidden");
  }
}

function renderContinueWatching() {
  const hist = readStore("pdaf_history");
  const wrap = document.getElementById("continueRailWrap");
  wrap.hidden = hist.length === 0;
  if (hist.length) fillContainer("continueRail", hist);
}

function renderLibrary() {
  fillContainer("watchlistGrid", readStore("pdaf_watchlist"));
  fillContainer("historyGrid", readStore("pdaf_history"));
  renderContinueWatching();
}

function toggleWatchlist(item) {
  const wl = readStore("pdaf_watchlist");
  const idx = wl.findIndex((x) => String(x.id) === String(item.id));
  if (idx >= 0) {
    wl.splice(idx, 1);
    showToast("Removed from Watchlist");
  } else {
    wl.unshift(item);
    showToast("Added to Watchlist");
  }
  writeStore("pdaf_watchlist", wl);
  renderLibrary();
}

function addHistory(item) {
  const hist = readStore("pdaf_history").filter((x) => String(x.id) !== String(item.id));
  hist.unshift(item);
  writeStore("pdaf_history", hist);
  renderContinueWatching();
}

async function openDetail(item, autoplay = false) {
  currentDetail = { ...item, season: 1, episode: 1 };
  showScreen("detail");

  document.getElementById("detailBackdrop").src = posterSrc(item.backdrop_path || item.poster_path, true);
  document.getElementById("detailPoster").src = posterSrc(item.poster_path);
  document.getElementById("detailTitle").textContent = item.title;
  document.getElementById("detailOverview").textContent = item.overview || "Loading details...";
  document.getElementById("detailTagline").textContent = "";
  document.getElementById("detailTvBox").hidden = true;
  document.getElementById("detailCastWrap").hidden = true;
  document.getElementById("detailSimilarWrap").hidden = true;

  const updateWlBtn = () => {
    const saved = readStore("pdaf_watchlist").some((x) => String(x.id) === String(item.id));
    const b = document.getElementById("detailWatchlistBtn");
    b.textContent = saved ? "✓ In Watchlist" : "+ Watchlist";
    b.classList.toggle("is-saved", saved);
  };
  updateWlBtn();
  document.getElementById("detailWatchlistBtn").onclick = () => { toggleWatchlist(item); updateWlBtn(); };
  document.getElementById("detailPlayBtn").onclick = () => startPlay(currentDetail, currentDetail.season, currentDetail.episode);
  document.getElementById("detailDownloadBtn").onclick = () => openDownloadPicker(currentDetail, currentDetail.season, currentDetail.episode);

  if (autoplay) {
    startPlay(currentDetail, 1, 1);
    return;
  }

  if (String(item.id).startsWith("castle_")) {
    try {
      const det = await castleDetail(item.id);
      if (det) {
        document.getElementById("detailTitle").textContent = det.title || det.name || item.title;
        document.getElementById("detailOverview").textContent = det.briefIntroduction || det.description || item.overview || "";
        document.getElementById("detailTagline").textContent = (det.languages || []).join(" • ");
        document.getElementById("detailMetaPills").innerHTML = `
          ${det.score ? `<span class="meta-pill meta-pill-gold">★ ${Number(det.score).toFixed(1)}</span>` : ""}
          <span class="meta-pill">${item.type === "tv" ? "Web Series" : "Movie"}</span>
          <span class="meta-pill meta-pill-gold">Direct HD Stream</span>`;
        const seasons = det.seasons || [];
        if (item.type === "tv" && (seasons.length || (det.episodes || []).length)) {
          document.getElementById("detailTvBox").hidden = false;
          const sWrap = document.getElementById("detailSeasons");
          sWrap.innerHTML = "";
          const seasonList = seasons.length ? seasons : [{ number: 1, movieId: item.castleId || item.id.replace(/^castle_/, "") }];
          seasonList.forEach((s, idx) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = `chip${idx === 0 ? " is-active" : ""}`;
            b.textContent = `Season ${s.number || idx + 1}`;
            b.onclick = async () => {
              sWrap.querySelectorAll(".chip").forEach((x) => x.classList.remove("is-active"));
              b.classList.add("is-active");
              const sDet = s.movieId && String(s.movieId) !== String(det.id) ? await castleDetail(s.movieId) : det;
              renderCastleEpisodes(item, s.number || idx + 1, sDet?.episodes || det.episodes || []);
            };
            sWrap.appendChild(b);
          });
          renderCastleEpisodes(item, seasonList[0].number || 1, det.episodes || []);
        }
      }
    } catch (_) {}
    return;
  }

  try {
    const det = await tmdb(`/${item.type}/${item.id}`, { append_to_response: "credits,similar" });
    currentDetail = { ...normalizeItem(det, item.type), seasons: det.seasons || [] };
    document.getElementById("detailBackdrop").src = posterSrc(det.backdrop_path || det.poster_path, true);
    document.getElementById("detailPoster").src = posterSrc(det.poster_path);
    document.getElementById("detailTitle").textContent = currentDetail.title;
    document.getElementById("detailTagline").textContent = (det.genres || []).map((g) => g.name).join(" • ") || det.tagline || "";
    document.getElementById("detailOverview").textContent = det.overview || "";
    document.getElementById("detailMetaPills").innerHTML = `
      ${det.vote_average ? `<span class="meta-pill meta-pill-gold">★ ${Number(det.vote_average).toFixed(1)}</span>` : ""}
      ${currentDetail.year ? `<span class="meta-pill">${currentDetail.year}</span>` : ""}
      <span class="meta-pill">${currentDetail.type === "tv" ? "Web Series" : "Movie"}</span>
      ${det.runtime ? `<span class="meta-pill">${det.runtime}m</span>` : ""}`;

    const cast = (det.credits?.cast || []).slice(0, 12);
    if (cast.length) {
      document.getElementById("detailCastWrap").hidden = false;
      const castEl = document.getElementById("detailCast");
      castEl.innerHTML = "";
      cast.forEach((c) => {
        const div = document.createElement("div");
        div.className = "cast-card";
        div.innerHTML = `<img src="${posterSrc(c.profile_path)}" alt="${c.name}" loading="lazy"><span>${c.name}</span>`;
        castEl.appendChild(div);
      });
    }

    const sim = (det.similar?.results || []).slice(0, 14).map((x) => normalizeItem(x, item.type)).filter((x) => x.poster_path);
    if (sim.length) {
      document.getElementById("detailSimilarWrap").hidden = false;
      fillContainer("detailSimilar", sim);
    }

    if (currentDetail.type === "tv") {
      const seasons = (det.seasons || []).filter((s) => s.season_number > 0);
      if (seasons.length) {
        document.getElementById("detailTvBox").hidden = false;
        const sWrap = document.getElementById("detailSeasons");
        sWrap.innerHTML = "";
        seasons.forEach((s, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `chip${idx === 0 ? " is-active" : ""}`;
          b.textContent = `Season ${s.season_number}`;
          b.onclick = () => {
            sWrap.querySelectorAll(".chip").forEach((x) => x.classList.remove("is-active"));
            b.classList.add("is-active");
            loadSeason(currentDetail, s.season_number);
          };
          sWrap.appendChild(b);
        });
        loadSeason(currentDetail, seasons[0].season_number);
      }
    }
  } catch (err) {
    showToast(`Details failed: ${err.message}`);
  }
}

async function loadSeason(item, seasonNum) {
  currentDetail.season = seasonNum;
  const epWrap = document.getElementById("detailEpisodes");
  epWrap.innerHTML = `<p class="muted-text">Loading Season ${seasonNum}...</p>`;
  try {
    const sData = await tmdb(`/tv/${item.id}/season/${seasonNum}`);
    const episodes = sData.episodes || [];
    epWrap.innerHTML = "";

    const batchBtn = document.getElementById("batchSeasonDlBtn");
    batchBtn.hidden = episodes.length === 0;
    batchBtn.onclick = () => batchDownloadSeason(item, seasonNum, episodes);

    episodes.forEach((ep) => {
      const row = document.createElement("div");
      row.className = "episode-card";
      row.innerHTML = `
        <img src="${posterSrc(ep.still_path || item.backdrop_path || item.poster_path)}" alt="" loading="lazy">
        <div style="flex:1;min-width:0;">
          <strong>E${ep.episode_number}: ${ep.name || "Episode"}</strong>
          <span>${ep.runtime ? `${ep.runtime}m` : ""}</span>
        </div>
        <button type="button" class="pill-btn ep-dl-btn" aria-label="Download episode">⬇</button>`;
      row.onclick = (e) => {
        if (e.target.closest(".ep-dl-btn")) {
          openDownloadPicker(item, seasonNum, ep.episode_number);
        } else {
          startPlay(item, seasonNum, ep.episode_number);
        }
      };
      epWrap.appendChild(row);
    });
  } catch (err) {
    epWrap.innerHTML = `<p class="muted-text">Failed to load episodes.</p>`;
  }
}

async function openDownloadPicker(item, se = 1, ep = 1) {
  const sheet = document.getElementById("downloadSheet");
  const list = document.getElementById("dlOptionsList");
  document.getElementById("dlSheetTitle").textContent = item.title;
  document.getElementById("dlSheetSub").textContent = item.type === "tv" ? `Season ${se} Episode ${ep} — Fetching Direct Streams...` : "Fetching Direct HD Qualities...";
  list.innerHTML = `<div class="splash-spinner" style="margin:18px auto;"></div>`;
  sheet.hidden = false;

  try {
    const cleanTitle = String(item.title || "").replace(/\[.*?\]/g, "").trim();
    const castleId = item.castleId || (String(item.id).startsWith("castle_") ? String(item.id).replace(/^castle_/, "") : "");
    const data = await castlePlay({ id: castleId, title: cleanTitle, type: item.type || "movie", se, ep });
    const streams = data.streams || [];

    if (!streams.length) {
      document.getElementById("dlSheetSub").textContent = "Direct stream not available for this exact release yet";
      list.innerHTML = `
        <div class="glass-panel">
          <p class="muted-text" style="margin-top:0;">This exact title is not yet available on the direct stream CDN. Install the native Android / TV app for full multi-provider MovieBox + PikaShow offline downloads:</p>
          <div class="download-links">
            <a class="btn-red" style="text-decoration:none;" href="https://github.com/thakur-pd/pd-anyfilm/releases/download/v1.1.0/Pd-AnyFilm-v1.1.0.apk" target="_blank" rel="noopener noreferrer">📱 Android APK</a>
            <a class="pill-btn" href="https://github.com/thakur-pd/pd-anyfilm/releases/download/v1.1.0/Pd-AnyFilm-TV-v1.1.0.apk" target="_blank" rel="noopener noreferrer">📺 Android TV APK</a>
          </div>
        </div>`;
      return;
    }

    document.getElementById("dlSheetSub").textContent = `Select Quality (${(data.languages || []).map((l) => l.name).join(", ") || "HD Audio"})`;
    list.innerHTML = "";
    streams.forEach((st) => {
      const m3uName = `${cleanTitle}${item.type === "tv" ? `_S${se}E${ep}` : ""}_${st.quality}.m3u8`;
      const dlHref = `${st.proxiedUrl}${st.proxiedUrl.includes("?") ? "&" : "?"}dl=${encodeURIComponent(m3uName)}`;
      const row = document.createElement("div");
      row.className = "dl-option-row";
      row.innerHTML = `
        <div class="dl-option-info">
          <strong>${st.quality} • Direct HLS Stream</strong>
          <span>Ad-Free CDN • Works in VLC / Native Player</span>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn-red dl-watch-now" style="padding:8px 14px;">▶ Play</button>
          <a class="pill-btn" style="padding:8px 12px;" href="${dlHref}">⬇ .m3u8</a>
        </div>`;
      row.querySelector(".dl-watch-now").onclick = () => {
        sheet.hidden = true;
        startPlay(item, se, ep);
      };
      row.querySelector("a").onclick = () => {
        saveToDownloadHistory({
          id: `${item.id}_${se}_${ep}_${st.quality}`,
          title: item.type === "tv" ? `${item.title} (S${se}E${ep})` : item.title,
          poster: posterSrc(item.poster_path),
          quality: st.quality,
          sizeLabel: "Direct HD HLS",
          dlHref,
          rawItem: item
        });
        showToast(`Saved ${st.quality} stream link`);
      };
      list.appendChild(row);
    });
  } catch (err) {
    list.innerHTML = `<p class="muted-text">Error loading qualities: ${err.message}</p>`;
  }
}

async function batchDownloadSeason(item, seasonNum, episodes) {
  const sheet = document.getElementById("downloadSheet");
  const list = document.getElementById("dlOptionsList");
  document.getElementById("dlSheetTitle").textContent = `${item.title} — Season ${seasonNum}`;
  document.getElementById("dlSheetSub").textContent = `Fetching direct HD links for ${episodes.length} episodes...`;
  list.innerHTML = `<div class="splash-spinner" style="margin:18px auto;"></div>`;
  sheet.hidden = false;

  const cleanTitle = String(item.title || "").replace(/\[.*?\]/g, "").trim();
  const castleId = item.castleId || "";
  const firstRes = await castlePlay({ id: castleId, title: cleanTitle, type: "tv", se: seasonNum, ep: 1 }).catch(() => ({ castleId: "" }));
  const resolvedId = firstRes.castleId || castleId;

  list.innerHTML = "";
  for (const ep of episodes.slice(0, 12)) {
    const epNum = ep.episode_number || ep.number || 1;
    const res = await castlePlay({ id: resolvedId, title: cleanTitle, type: "tv", se: seasonNum, ep: epNum }).catch(() => ({ streams: [] }));
    const best = (res.streams || [])[0];
    if (!best) continue;
    const row = document.createElement("div");
    row.className = "dl-option-row";
    row.innerHTML = `
      <div class="dl-option-info">
        <strong>E${epNum}: ${ep.name || ep.title || `Episode ${epNum}`}</strong>
        <span>${best.quality} • Direct HD</span>
      </div>
      <button type="button" class="btn-red" style="padding:7px 14px;">▶ Play</button>`;
    row.querySelector("button").onclick = () => {
      sheet.hidden = true;
      startPlay(item, seasonNum, epNum);
    };
    list.appendChild(row);
  }
  if (!list.children.length) {
    list.innerHTML = `<p class="muted-text">No season streams found on CDN yet.</p>`;
  } else {
    document.getElementById("dlSheetSub").textContent = "Tap any episode to play directly in HD:";
  }
}

function saveToDownloadHistory(entry) {
  const list = readStore("pdaf_downloads").filter((x) => x.id !== entry.id);
  list.unshift(entry);
  writeStore("pdaf_downloads", list);
}

function renderDownloadsList() {
  const wrap = document.getElementById("downloadList");
  const list = readStore("pdaf_downloads");
  wrap.innerHTML = "";
  if (!list.length) {
    wrap.innerHTML = `<div class="glass-panel"><p class="muted-text">No downloads queued yet. Open any Movie or Series and tap <strong>Download (Quality &amp; Size)</strong> to save MP4 files directly.</p></div>`;
    return;
  }
  list.forEach((d) => {
    const card = document.createElement("div");
    card.className = "download-item";
    card.innerHTML = `
      <img src="${d.poster || "/logo.jpg"}" alt="">
      <div class="download-meta">
        <strong>${d.title}</strong>
        <span>${d.quality} • ${d.sizeLabel}</span>
      </div>
      <div class="download-btns">
        <a class="btn-red" style="padding:7px 14px;font-size:0.8rem;text-decoration:none;" href="${d.dlHref}">⬇ Save MP4</a>
        <button type="button" class="pill-btn dl-play-btn">▶ Play</button>
      </div>`;
    card.querySelector(".dl-play-btn").onclick = () => {
      if (d.rawItem) openDetail(d.rawItem, true);
    };
    wrap.appendChild(card);
  });
}

function startPlay(item, season = 1, episode = 1) {
  addHistory(item);
  showScreen("player");
  openTheater({
    item,
    season,
    episode,
    onEpChange: (s, e) => startPlay(item, s, e),
    onPickAlternate: (alt) => openDetail(alt, true)
  });
}

function renderCastleEpisodes(item, seasonNum, episodes) {
  currentDetail.season = seasonNum;
  const epWrap = document.getElementById("detailEpisodes");
  epWrap.innerHTML = "";
  document.getElementById("batchSeasonDlBtn").hidden = episodes.length === 0;
  document.getElementById("batchSeasonDlBtn").onclick = () => batchDownloadSeason(item, seasonNum, episodes);
  episodes.forEach((ep, i) => {
    const epNum = ep.number || ep.episode_number || (i + 1);
    const row = document.createElement("div");
    row.className = "episode-card";
    row.innerHTML = `
      <img src="${posterSrc(item.backdrop_path || item.poster_path)}" alt="" loading="lazy">
      <div style="flex:1;min-width:0;">
        <strong>E${epNum}: ${ep.title || ep.name || `Episode ${epNum}`}</strong>
        <span>Direct HD Stream</span>
      </div>
      <button type="button" class="pill-btn ep-dl-btn" aria-label="Download episode">⬇</button>`;
    row.onclick = (e) => {
      if (e.target.closest(".ep-dl-btn")) openDownloadPicker(item, seasonNum, epNum);
      else startPlay(item, seasonNum, epNum);
    };
    epWrap.appendChild(row);
  });
}

async function runSearch(queryText) {
  const q = queryText.trim();
  const grid = document.getElementById("searchGrid");
  const mbSec = document.getElementById("mbSearchSection");
  const mbGrid = document.getElementById("mbSearchGrid");
  const tmdbTitle = document.getElementById("tmdbSearchTitle");

  if (!q) {
    mbSec.hidden = true;
    tmdbTitle.hidden = true;
    const d = await tmdb(searchType === "tv" ? "/trending/tv/week" : "/trending/all/week");
    fillContainer("searchGrid", (d.results || []).map((r) => normalizeItem(r)).filter((x) => x.poster_path));
    return;
  }

  grid.innerHTML = `<p class="muted-text">Searching Direct HD Catalog &amp; TMDB...</p>`;
  const endpoint = searchType === "movie" ? "/search/movie" : (searchType === "tv" ? "/search/tv" : "/search/multi");
  const [castleItems, tmdbRes] = await Promise.all([
    castleSearch(q).catch(() => []),
    tmdb(endpoint, { query: q }).catch(() => ({ results: [] }))
  ]);

  const filteredCastle = castleItems.filter((x) => searchType === "all" || x.type === searchType);
  if (filteredCastle.length) {
    mbSec.hidden = false;
    fillContainer("mbSearchGrid", filteredCastle);
  } else {
    mbSec.hidden = true;
    mbGrid.innerHTML = "";
  }

  const tmdbItems = (tmdbRes.results || []).map((r) => normalizeItem(r, searchType === "tv" ? "tv" : "movie")).filter((x) => x.poster_path);
  tmdbTitle.hidden = tmdbItems.length === 0;
  fillContainer("searchGrid", tmdbItems);
}

function renderGenreChips() {
  const row = document.getElementById("genreChipRow");
  row.innerHTML = "";
  GENRES.forEach((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = g.name;
    b.onclick = async () => {
      document.getElementById("mbSearchSection").hidden = true;
      document.getElementById("tmdbSearchTitle").hidden = false;
      const d = await tmdb("/discover/movie", { with_genres: g.id, sort_by: "popularity.desc" });
      fillContainer("searchGrid", (d.results || []).map((r) => normalizeItem(r, "movie")).filter((x) => x.poster_path));
    };
    row.appendChild(b);
  });
}

async function loadIndianChannels(url = INDIA_M3U) {
  const grid = document.getElementById("channelGrid");
  grid.innerHTML = `<p class="muted-text">Loading Live TV channels...</p>`;
  try {
    allChannels = await fetchM3u(url);
    liveLoaded = true;
    renderLiveGroups();
    renderChannels();
  } catch (err) {
    grid.innerHTML = `<p class="muted-text">Live TV failed: ${err.message}</p>`;
  }
}

function renderLiveGroups() {
  const groups = ["All", ...new Set(allChannels.map((c) => c.group).filter(Boolean))].slice(0, 12);
  const wrap = document.getElementById("liveCategoryChips");
  wrap.innerHTML = "";
  groups.forEach((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `chip${liveActiveGroup === g ? " is-active" : ""}`;
    b.textContent = g;
    b.onclick = () => {
      liveActiveGroup = g;
      renderLiveGroups();
      renderChannels();
    };
    wrap.appendChild(b);
  });
}

function renderChannels() {
  const q = document.getElementById("liveSearchInput").value.trim().toLowerCase();
  const grid = document.getElementById("channelGrid");
  grid.innerHTML = "";
  const list = allChannels
    .filter((c) => (liveActiveGroup === "All" || c.group === liveActiveGroup) && (!q || c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)))
    .slice(0, 80);

  list.forEach((ch) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "channel-card";
    btn.innerHTML = `
      <img src="${ch.logo || "/logo.jpg"}" alt="" onerror="this.src='/logo.jpg'">
      <div style="min-width:0;"><strong>${ch.name}</strong><span>${ch.group}</span></div>`;
    btn.onclick = () => playLiveChannel(ch);
    grid.appendChild(btn);
  });
}

function init() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

  const cfg = getConfig();
  document.getElementById("defaultServerSelect").value = cfg.audioPref;
  document.getElementById("defaultServerSelect").onchange = (e) => {
    localStorage.setItem("pdaf_audio_pref", e.target.value);
    showToast(`Preferred audio: ${e.target.value}`);
  };

  document.querySelectorAll("[data-route]").forEach((btn) => {
    btn.onclick = () => showScreen(btn.dataset.route);
  });
  document.getElementById("ottBackBtn").onclick = () => showScreen("home");
  document.getElementById("ottSearchInput").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    const list = (currentOtt?._items || []).filter((x) => !q || x.title.toLowerCase().includes(q));
    fillContainer("ottGrid", list);
  };

  document.getElementById("langBtn").onclick = toggleLanguage;
  document.getElementById("settingLangBtn").onclick = toggleLanguage;
  document.getElementById("ambientToggleBtn").onclick = toggleAmbient;
  document.getElementById("liveAmbientToggle").onclick = toggleAmbient;
  document.getElementById("settingAmbientBtn").onclick = toggleAmbient;

  document.getElementById("detailBackBtn").onclick = () => history.back();
  document.getElementById("playerBackBtn").onclick = () => history.back();
  document.getElementById("closeLiveBtn").onclick = stopLiveChannel;
  document.getElementById("closeDlSheetBtn").onclick = () => { document.getElementById("downloadSheet").hidden = true; };

  document.getElementById("searchGoBtn").onclick = () => runSearch(document.getElementById("searchInput").value);
  document.getElementById("searchInput").onkeydown = (e) => { if (e.key === "Enter") runSearch(e.target.value); };
  document.getElementById("searchTypeChips").onclick = (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    searchType = b.dataset.type;
    document.querySelectorAll("#searchTypeChips .chip").forEach((x) => x.classList.toggle("is-active", x === b));
    runSearch(document.getElementById("searchInput").value);
  };

  document.getElementById("loadIndiaTvBtn").onclick = () => loadIndianChannels(INDIA_M3U);
  document.getElementById("liveSearchInput").oninput = renderChannels;
  document.getElementById("loadCustomM3uBtn").onclick = () => {
    const u = document.getElementById("customM3uInput").value.trim();
    if (u) loadIndianChannels(u);
  };

  document.getElementById("clearWatchlistBtn").onclick = () => { localStorage.removeItem("pdaf_watchlist"); renderLibrary(); };
  document.getElementById("clearHistoryBtn").onclick = () => { localStorage.removeItem("pdaf_history"); renderLibrary(); };
  document.getElementById("clearDownloadsBtn").onclick = () => { localStorage.removeItem("pdaf_downloads"); renderDownloadsList(); };

  window.addEventListener("popstate", () => {
    const hash = location.hash.replace("#", "");
    const valid = ["home", "search", "ott", "livetv", "download", "settings", "detail", "player"];
    showScreen(valid.includes(hash) ? hash : "home", false);
  });

  applyLanguage();
  applyAmbientVisuals();
  renderGenreChips();
  runSearch("");
  loadHome();
  renderLibrary();

  setTimeout(() => { document.getElementById("splashOverlay").classList.add("is-hidden"); }, 1800);
}

init();
