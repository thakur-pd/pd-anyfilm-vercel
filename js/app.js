import { GENRES, OTT_PLATFORMS, fetchM3u, getConfig, normalizeItem, posterSrc, tmdb } from "./api.js";
import { SERVERS, mountTheaterPlayer, playLiveChannelStream, stopLiveChannel, stopTheaterPlayer, syncAmbientButtons, toggleAmbientMode } from "./player.js";

const I18N = {
  en: {
    navHome: "Home", navSearch: "Search", navOtt: "OTT Hub", navLive: "Live TV", navLib: "Library",
    installApp: "Install App", ottPlatforms: "OTT Platforms", continueWatching: "Continue Watching",
    trendingToday: "Trending Today", hindiHits: "Hindi & Indian Hits", popularSeries: "Popular Web Series",
    topAnime: "Top Anime", searchBtn: "Search", ottHub: "OTT Streaming Hub", liveTvTitle: "Live TV Channels",
    loadBtn: "Load", watchlist: "My Watchlist", appSettings: "App & Player Settings",
    defServer: "Default Streaming Server", episodesTitle: "Seasons & Episodes", castTitle: "Cast",
    moreLikeThis: "More Like This", switchServer: "Switch Streaming Server (No Wait):"
  },
  hi: {
    navHome: "होम", navSearch: "खोजें", navOtt: "OTT हब", navLive: "लाइव TV", navLib: "लाइब्रेरी",
    installApp: "ऐप इंस्टॉल", ottPlatforms: "OTT प्लेटफ़ॉर्म", continueWatching: "देखना जारी रखें",
    trendingToday: "आज ट्रेंडिंग", hindiHits: "हिंदी और भारतीय हिट्स", popularSeries: "लोकप्रिय वेब सीरीज़",
    topAnime: "टॉप एनीमे", searchBtn: "खोजें", ottHub: "OTT स्ट्रीमिंग हब", liveTvTitle: "लाइव TV चैनल",
    loadBtn: "लोड", watchlist: "मेरी वॉचलिस्ट", appSettings: "ऐप और प्लेयर सेटिंग्स",
    defServer: "डिफ़ॉल्ट स्ट्रीमिंग सर्वर", episodesTitle: "सीज़न और एपिसोड", castTitle: "कलाकार",
    moreLikeThis: "इसी तरह के और शो", switchServer: "सर्वर बदलें (तुरंत प्ले):"
  }
};

const appState = {
  watchlist: JSON.parse(localStorage.getItem("pdaf_watchlist") || "[]"),
  history: JSON.parse(localStorage.getItem("pdaf_history") || "[]"),
  channels: [],
  activeDetail: null,
  episodes: [],
  selectedSeason: 1,
  searchFilterType: "all",
  heroTimer: null
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}

function showScreen(name, pushHash = true) {
  if (name !== "player") stopTheaterPlayer();
  if (name !== "livetv") stopLiveChannel();

  document.querySelectorAll(".screen").forEach((s) => {
    s.hidden = s.dataset.screen !== name;
  });

  const navMatch = (name === "detail" || name === "player") ? "" : name;
  document.querySelectorAll("[data-route]").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.route === navMatch);
  });

  window.scrollTo({ top: 0, behavior: "instant" });
  if (pushHash && name !== "detail" && name !== "player") {
    history.pushState({ screen: name }, "", `#${name}`);
  }
  if (name === "library") renderLibrary();
  if (name === "livetv" && !appState.channels.length) {
    loadPlaylist(document.getElementById("m3uInput").value);
  }
}

function renderCardList(container, items) {
  container.innerHTML = "";
  if (!items.length) {
    container.innerHTML = `<p class="muted-copy">No titles found.</p>`;
    return;
  }
  const frag = document.createDocumentFragment();
  items.forEach((item) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "poster-card";
    card.innerHTML = `
      <div class="poster-box">
        <img src="${posterSrc(item.poster_path)}" alt="${esc(item.title)}" loading="lazy">
        ${item.vote_average > 0 ? `<span class="rate-tag">★ ${item.vote_average.toFixed(1)}</span>` : ""}
      </div>
      <div class="poster-info">
        <div class="poster-title">${esc(item.title)}</div>
        <div class="poster-sub">${item.year ? `${item.year} · ` : ""}${item.type.toUpperCase()}</div>
      </div>
    `;
    card.addEventListener("click", () => openDetailScreen(item));
    frag.appendChild(card);
  });
  container.appendChild(frag);
}

function renderHeroSlides(items) {
  const track = document.getElementById("heroTrack");
  const dots = document.getElementById("heroDots");
  track.innerHTML = "";
  dots.innerHTML = "";

  const featured = items.slice(0, 5);
  featured.forEach((item, idx) => {
    const slide = document.createElement("div");
    slide.className = "hero-slide";
    slide.setAttribute("role", "group");
    slide.setAttribute("aria-roledescription", "slide");
    slide.setAttribute("aria-label", `${idx + 1} of ${featured.length}`);
    slide.innerHTML = `
      <img class="hero-bg" src="${posterSrc(item.backdrop_path || item.poster_path, true)}" alt="${esc(item.title)}">
      <div class="hero-grad"></div>
      <div class="hero-inner">
        <span class="badge-crimson">#${idx + 1} FEATURED</span>
        <h1 class="hero-title">${esc(item.title)}</h1>
        <p class="hero-meta">${item.year || ""} · ★ ${item.vote_average.toFixed(1)} · ${item.type.toUpperCase()}</p>
        <p class="hero-overview">${esc(item.overview || "Stream instantly in HD.")}</p>
        <div class="hero-btns">
          <button type="button" class="btn-red hero-play">▶ Play Now</button>
          <button type="button" class="btn-glass hero-info">ℹ Details</button>
        </div>
      </div>
    `;
    slide.querySelector(".hero-play").addEventListener("click", () => openPlayerScreen(item, 1, 1));
    slide.querySelector(".hero-info").addEventListener("click", () => openDetailScreen(item));
    track.appendChild(slide);

    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "hero-dot";
    dot.setAttribute("aria-label", `Go to slide ${idx + 1}`);
    dot.setAttribute("aria-current", idx === 0 ? "true" : "false");
    dot.addEventListener("click", () => {
      track.scrollTo({ left: idx * track.clientWidth, behavior: "smooth" });
    });
    dots.appendChild(dot);
  });

  track.addEventListener("scroll", () => {
    if (!track.clientWidth) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    dots.querySelectorAll(".hero-dot").forEach((d, i) => d.setAttribute("aria-current", i === idx ? "true" : "false"));
  });

  if (appState.heroTimer) clearInterval(appState.heroTimer);
  appState.heroTimer = window.setInterval(() => {
    if (document.getElementById("view-home").hidden || !track.clientWidth) return;
    const cur = Math.round(track.scrollLeft / track.clientWidth);
    const next = (cur + 1) % featured.length;
    track.scrollTo({ left: next * track.clientWidth, behavior: "smooth" });
  }, 5000);
}

async function loadHomeScreen() {
  renderContinueWatching();
  try {
    const [tr, hi, tv, ani] = await Promise.all([
      tmdb("/trending/all/day"),
      tmdb("/discover/movie", { with_original_language: "hi", sort_by: "popularity.desc" }),
      tmdb("/tv/popular"),
      tmdb("/discover/tv", { with_genres: "16", with_original_language: "ja", sort_by: "popularity.desc" })
    ]);
    const trending = (tr.results || []).filter((x) => x.media_type !== "person").map((x) => normalizeItem(x));
    renderHeroSlides(trending.filter((x) => x.backdrop_path).length ? trending.filter((x) => x.backdrop_path) : trending);
    renderCardList(document.getElementById("trendingRail"), trending.slice(0, 16));
    renderCardList(document.getElementById("hindiRail"), (hi.results || []).map((x) => normalizeItem(x, "movie")).slice(0, 16));
    renderCardList(document.getElementById("seriesRail"), (tv.results || []).map((x) => normalizeItem(x, "tv")).slice(0, 16));
    renderCardList(document.getElementById("animeRail"), (ani.results || []).map((x) => normalizeItem(x, "tv")).slice(0, 16));
  } catch (err) {
    document.getElementById("trendingRail").innerHTML = `<p class="muted-copy">${esc(err.message)}</p>`;
  }
}

function renderContinueWatching() {
  const wrap = document.getElementById("continueRailWrap");
  wrap.hidden = !appState.history.length;
  if (appState.history.length) {
    renderCardList(document.getElementById("continueRail"), appState.history);
  }
}

async function openDetailScreen(item, pushHistory = true) {
  appState.activeDetail = item;
  appState.selectedSeason = 1;
  appState.episodes = [];
  if (pushHistory) {
    history.pushState({ screen: "detail", item }, "", `#detail/${item.type}/${item.id}`);
  }
  showScreen("detail", false);

  document.getElementById("detailBackdrop").style.backgroundImage = `url('${posterSrc(item.backdrop_path || item.poster_path, true)}')`;
  document.getElementById("detailPoster").src = posterSrc(item.poster_path);
  document.getElementById("detailBadge").textContent = item.type.toUpperCase();
  document.getElementById("detailTitle").textContent = item.title;
  document.getElementById("detailMeta").textContent = `${item.year || ""} · ★ ${item.vote_average.toFixed(1)}`;
  document.getElementById("detailGenres").textContent = "";
  document.getElementById("detailOverview").textContent = item.overview || "Loading details…";
  document.getElementById("detailEpisodesWrap").hidden = item.type !== "tv";
  document.getElementById("detailCastWrap").hidden = true;
  document.getElementById("detailSimilarWrap").hidden = true;

  syncWatchlistBtn();
  document.getElementById("detailSaveBtn").onclick = () => {
    toggleWatchlist(item);
    syncWatchlistBtn();
  };
  document.getElementById("detailPlayBtn").onclick = () => openPlayerScreen(item, appState.selectedSeason, 1);

  try {
    const d = await tmdb(`/${item.type}/${item.id}`, { append_to_response: "credits,similar" });
    document.getElementById("detailOverview").textContent = d.overview || item.overview || "";
    document.getElementById("detailGenres").textContent = (d.genres || []).map((g) => g.name).join(" · ");

    const cast = (d.credits?.cast || []).slice(0, 12);
    if (cast.length) {
      document.getElementById("detailCastWrap").hidden = false;
      const castRail = document.getElementById("detailCastRail");
      castRail.innerHTML = "";
      cast.forEach((c) => {
        const el = document.createElement("div");
        el.className = "cast-card";
        el.innerHTML = `<img src="${posterSrc(c.profile_path)}" alt="${esc(c.name)}" loading="lazy"><div class="poster-title">${esc(c.name)}</div>`;
        castRail.appendChild(el);
      });
    }

    const sim = (d.similar?.results || []).map((x) => normalizeItem(x, item.type));
    if (sim.length) {
      document.getElementById("detailSimilarWrap").hidden = false;
      renderCardList(document.getElementById("detailSimilarRail"), sim.slice(0, 14));
    }

    if (item.type === "tv") {
      const seasons = (d.seasons || []).filter((s) => s.season_number >= 1);
      const pills = document.getElementById("detailSeasonPills");
      pills.innerHTML = "";
      seasons.forEach((s) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `filter-chip${s.season_number === appState.selectedSeason ? " is-active" : ""}`;
        b.textContent = `Season ${s.season_number}`;
        b.addEventListener("click", () => {
          appState.selectedSeason = s.season_number;
          pills.querySelectorAll(".filter-chip").forEach((x) => x.classList.remove("is-active"));
          b.classList.add("is-active");
          loadSeasonEpisodes(item, s.season_number);
        });
        pills.appendChild(b);
      });
      if (seasons.length) loadSeasonEpisodes(item, seasons[0].season_number);
    }
  } catch (_) {}
}

async function loadSeasonEpisodes(item, seasonNum) {
  const grid = document.getElementById("detailEpisodeGrid");
  grid.innerHTML = `<p class="muted-copy">Loading episodes…</p>`;
  try {
    const data = await tmdb(`/tv/${item.id}/season/${seasonNum}`);
    appState.episodes = data.episodes || [];
    grid.innerHTML = "";
    appState.episodes.forEach((ep) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ep-card";
      btn.innerHTML = `
        <img class="ep-thumb" src="${posterSrc(ep.still_path || item.backdrop_path || item.poster_path)}" alt="${esc(ep.name)}" loading="lazy">
        <div class="poster-info">
          <div class="poster-title">E${ep.episode_number}. ${esc(ep.name)}</div>
          <div class="poster-sub">Tap to stream</div>
        </div>
      `;
      btn.addEventListener("click", () => openPlayerScreen(item, seasonNum, ep.episode_number));
      grid.appendChild(btn);
    });
  } catch (err) {
    grid.innerHTML = `<p class="muted-copy">${esc(err.message)}</p>`;
  }
}

function openPlayerScreen(item, season = 1, episode = 1, pushHistory = true) {
  appState.activeDetail = item;
  appState.history = [item, ...appState.history.filter((x) => !(x.id === item.id && x.type === item.type))].slice(0, 20);
  localStorage.setItem("pdaf_history", JSON.stringify(appState.history));
  renderContinueWatching();

  if (pushHistory) {
    history.pushState({ screen: "player", item, season, episode }, "", `#watch/${item.type}/${item.id}`);
  }
  showScreen("player", false);

  mountTheaterPlayer({
    item,
    season,
    episode,
    episodes: appState.episodes,
    onChangeEp: (nextEp) => openPlayerScreen(item, season, nextEp, false)
  });
}

function syncWatchlistBtn() {
  const item = appState.activeDetail;
  if (!item) return;
  const saved = appState.watchlist.some((x) => x.id === item.id && x.type === item.type);
  document.getElementById("detailSaveBtn").textContent = saved ? "✓ Saved" : "+ Watchlist";
}

function toggleWatchlist(item) {
  const saved = appState.watchlist.some((x) => x.id === item.id && x.type === item.type);
  appState.watchlist = saved
    ? appState.watchlist.filter((x) => !(x.id === item.id && x.type === item.type))
    : [item, ...appState.watchlist].slice(0, 40);
  localStorage.setItem("pdaf_watchlist", JSON.stringify(appState.watchlist));
}

function renderLibrary() {
  renderCardList(document.getElementById("watchlistRail"), appState.watchlist);
}

function initOttAndSearch() {
  const homeRow = document.getElementById("homeOttRow");
  const hubGrid = document.getElementById("ottHubGrid");
  OTT_PLATFORMS.forEach((p, i) => {
    const b1 = document.createElement("button");
    b1.type = "button";
    b1.className = "ott-chip";
    b1.textContent = p.name;
    b1.addEventListener("click", () => {
      showScreen("ott");
      loadOtt(p);
    });
    homeRow.appendChild(b1);

    const b2 = document.createElement("button");
    b2.type = "button";
    b2.className = `ott-chip${i === 0 ? " is-active" : ""}`;
    b2.textContent = p.name;
    b2.addEventListener("click", () => loadOtt(p));
    hubGrid.appendChild(b2);
  });
  loadOtt(OTT_PLATFORMS[0]);

  const gRow = document.getElementById("genreChips");
  GENRES.forEach((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "filter-chip";
    b.textContent = g.name;
    b.addEventListener("click", async () => {
      document.getElementById("searchHeading").textContent = `${g.name} Movies`;
      const d = await tmdb("/discover/movie", { with_genres: g.id, sort_by: "popularity.desc" });
      renderCardList(document.getElementById("searchGrid"), (d.results || []).map((x) => normalizeItem(x, "movie")));
    });
    gRow.appendChild(b);
  });

  document.getElementById("typeChips").querySelectorAll(".filter-chip").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.getElementById("typeChips").querySelectorAll(".filter-chip").forEach((x) => x.classList.remove("is-active"));
      btn.classList.add("is-active");
      appState.searchFilterType = btn.dataset.type;
      await runSearchFilter();
    });
  });

  document.getElementById("searchForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await runSearchFilter();
  });
}

async function runSearchFilter() {
  const q = document.getElementById("searchInput").value.trim();
  const type = appState.searchFilterType;
  if (q) {
    document.getElementById("searchHeading").textContent = `Results for "${q}"`;
    const d = await tmdb("/search/multi", { query: q });
    const list = (d.results || []).filter((x) => x.media_type !== "person" && x.poster_path).map((x) => normalizeItem(x));
    const filtered = type === "movie" || type === "tv" ? list.filter((x) => x.type === type) : list;
    renderCardList(document.getElementById("searchGrid"), filtered);
    return;
  }
  if (type === "hi") {
    document.getElementById("searchHeading").textContent = "Hindi Hits";
    const d = await tmdb("/discover/movie", { with_original_language: "hi", sort_by: "popularity.desc" });
    renderCardList(document.getElementById("searchGrid"), (d.results || []).map((x) => normalizeItem(x, "movie")));
  } else if (type === "anime") {
    document.getElementById("searchHeading").textContent = "Anime Series";
    const d = await tmdb("/discover/tv", { with_genres: "16", with_original_language: "ja", sort_by: "popularity.desc" });
    renderCardList(document.getElementById("searchGrid"), (d.results || []).map((x) => normalizeItem(x, "tv")));
  } else if (type === "tv") {
    document.getElementById("searchHeading").textContent = "Popular Web Series";
    const d = await tmdb("/tv/popular");
    renderCardList(document.getElementById("searchGrid"), (d.results || []).map((x) => normalizeItem(x, "tv")));
  } else {
    document.getElementById("searchHeading").textContent = "Popular Movies";
    const d = await tmdb("/movie/popular");
    renderCardList(document.getElementById("searchGrid"), (d.results || []).map((x) => normalizeItem(x, "movie")));
  }
}

async function loadOtt(plat) {
  document.getElementById("ottHubGrid").querySelectorAll(".ott-chip").forEach((c) => c.classList.toggle("is-active", c.textContent === plat.name));
  document.getElementById("ottCatalogTitle").textContent = `${plat.name} Hits`;
  const [m, t] = await Promise.all([
    tmdb("/discover/movie", { with_watch_providers: plat.providerId, watch_region: "IN", sort_by: "popularity.desc" }),
    tmdb("/discover/tv", { with_watch_providers: plat.providerId, watch_region: "IN", sort_by: "popularity.desc" })
  ]);
  const combined = [
    ...(m.results || []).slice(0, 12).map((x) => normalizeItem(x, "movie")),
    ...(t.results || []).slice(0, 12).map((x) => normalizeItem(x, "tv"))
  ];
  renderCardList(document.getElementById("ottCatalogGrid"), combined);
}

async function loadPlaylist(url) {
  const grid = document.getElementById("tvChannelsGrid");
  grid.innerHTML = `<p class="muted-copy">Loading Live TV channels…</p>`;
  try {
    appState.channels = await fetchM3u(url);
    renderTvList();
  } catch (err) {
    grid.innerHTML = `<p class="muted-copy">${esc(err.message)}</p>`;
  }
}

function renderTvList() {
  const f = (document.getElementById("tvSearchInput").value || "").toLowerCase();
  const list = appState.channels.filter((c) => !f || c.name.toLowerCase().includes(f) || c.group.toLowerCase().includes(f)).slice(0, 140);
  const grid = document.getElementById("tvChannelsGrid");
  grid.innerHTML = "";
  const frag = document.createDocumentFragment();
  list.forEach((ch) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tv-ch-btn";
    b.innerHTML = `<span class="tv-live-pill">LIVE</span><div class="poster-info"><div class="poster-title">${esc(ch.name)}</div><div class="poster-sub">${esc(ch.group)}</div></div>`;
    b.addEventListener("click", () => playLiveChannelStream(ch));
    frag.appendChild(b);
  });
  grid.appendChild(frag);
}

function applyLang() {
  const dict = I18N[getConfig().lang] || I18N.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (dict[k]) el.textContent = dict[k];
  });
}

function initSettings() {
  const sel = document.getElementById("defaultServerSel");
  SERVERS.forEach((s) => {
    const o = document.createElement("option");
    o.value = s.id;
    o.textContent = s.name;
    sel.appendChild(o);
  });
  const cfg = getConfig();
  sel.value = cfg.serverId;
  document.getElementById("customKeyInput").value = cfg.customKey;

  document.getElementById("saveCfgBtn").addEventListener("click", () => {
    localStorage.setItem("pdaf_server", sel.value);
    localStorage.setItem("pdaf_tmdb_key", document.getElementById("customKeyInput").value.trim());
    document.getElementById("cfgStatus").textContent = "Saved!";
    loadHomeScreen();
  });
}

function boot() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  document.querySelectorAll("[data-route]").forEach((el) => {
    el.addEventListener("click", () => showScreen(el.dataset.route));
  });

  document.getElementById("detailBackBtn").addEventListener("click", () => history.back());
  document.getElementById("playerBackBtn").addEventListener("click", () => history.back());

  window.addEventListener("popstate", (ev) => {
    const st = ev.state;
    if (!st || !st.screen) {
      showScreen("home", false);
      return;
    }
    if (st.screen === "detail" && st.item) {
      openDetailScreen(st.item, false);
    } else if (st.screen === "player" && st.item) {
      openPlayerScreen(st.item, st.season || 1, st.episode || 1, false);
    } else {
      showScreen(st.screen, false);
    }
  });

  document.getElementById("langBtn").addEventListener("click", () => {
    const next = getConfig().lang === "en" ? "hi" : "en";
    localStorage.setItem("pdaf_lang", next);
    applyLang();
    loadHomeScreen();
  });

  document.getElementById("playerAmbientBtn").addEventListener("click", toggleAmbientMode);
  document.getElementById("tvAmbientBtn").addEventListener("click", toggleAmbientMode);
  document.getElementById("tvCloseBtn").addEventListener("click", stopLiveChannel);
  document.getElementById("tvSearchInput").addEventListener("input", renderTvList);

  document.getElementById("m3uForm").addEventListener("submit", (e) => {
    e.preventDefault();
    loadPlaylist(document.getElementById("m3uInput").value);
  });
  document.getElementById("tvPresetRow").querySelectorAll(".filter-chip").forEach((b) => {
    b.addEventListener("click", () => {
      document.getElementById("tvPresetRow").querySelectorAll(".filter-chip").forEach((x) => x.classList.remove("is-active"));
      b.classList.add("is-active");
      document.getElementById("m3uInput").value = b.dataset.m3u;
      loadPlaylist(b.dataset.m3u);
    });
  });

  document.getElementById("clearWatchlistBtn").addEventListener("click", () => {
    appState.watchlist = [];
    localStorage.removeItem("pdaf_watchlist");
    renderLibrary();
  });

  applyLang();
  syncAmbientButtons();
  initSettings();
  initOttAndSearch();
  loadHomeScreen();
  history.replaceState({ screen: "home" }, "", "#home");
}

boot();
