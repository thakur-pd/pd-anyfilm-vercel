import { getConfig, movieboxPlay, posterSrc } from "./api.js";

export const EMBED_SERVERS = [
  { id: "vidlink", name: "VidLink HD", movie: (id) => `https://vidlink.pro/movie/${id}`, tv: (id, s, e) => `https://vidlink.pro/tv/${id}/${s}/${e}` },
  { id: "vidsrc_cc", name: "VidSrc CC", movie: (id) => `https://vidsrc.cc/v2/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.cc/v2/embed/tv/${id}/${s}/${e}` },
  { id: "vidsrc_icu", name: "VidSrc ICU", movie: (id) => `https://vidsrc.icu/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.icu/embed/tv/${id}/${s}/${e}` },
  { id: "embedsu", name: "Embed.su", movie: (id) => `https://embed.su/embed/movie/${id}`, tv: (id, s, e) => `https://embed.su/embed/tv/${id}/${s}/${e}` },
  { id: "autoembed", name: "AutoEmbed", movie: (id) => `https://player.autoembed.cc/embed/movie/${id}`, tv: (id, s, e) => `https://player.autoembed.cc/embed/tv/${id}/${s}/${e}` },
  { id: "smashystream", name: "SmashyStream", movie: (id) => `https://player.smashy.stream/movie/${id}`, tv: (id, s, e) => `https://player.smashy.stream/tv/${id}?s=${s}&e=${e}` },
  { id: "moviesapi", name: "MoviesAPI", movie: (id) => `https://moviesapi.club/movie/${id}`, tv: (id, s, e) => `https://moviesapi.club/tv/${id}-${s}-${e}` }
];

let liveHls = null;
let theaterState = null;
let ambientRaf = 0;

function stopAmbientCanvas() {
  if (ambientRaf) {
    cancelAnimationFrame(ambientRaf);
    ambientRaf = 0;
  }
}

function startAmbientSampling(videoEl, canvasEl) {
  stopAmbientCanvas();
  const ctx = canvasEl?.getContext("2d", { willReadFrequently: false });
  if (!ctx || !videoEl) return;

  let lastDraw = 0;
  const tick = (now) => {
    ambientRaf = requestAnimationFrame(tick);
    if (videoEl.paused || videoEl.ended || videoEl.readyState < 2) return;
    if (now - lastDraw < 140) return;
    lastDraw = now;
    try {
      ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
    } catch (_) {
      stopAmbientCanvas();
    }
  };
  ambientRaf = requestAnimationFrame(tick);
}

export function applyAmbientVisuals() {
  const on = getConfig().ambient;
  document.querySelectorAll(".ambient-shell").forEach((el) => {
    el.classList.toggle("ambient-off", !on);
  });
  const btn = document.getElementById("ambientToggleBtn");
  const liveBtn = document.getElementById("liveAmbientToggle");
  const setBtn = document.getElementById("settingAmbientBtn");
  if (btn) btn.textContent = on ? "✨ Ambient ON" : "✨ Ambient OFF";
  if (liveBtn) liveBtn.textContent = on ? "✨ Ambient ON" : "✨ Ambient OFF";
  if (setBtn) setBtn.textContent = on ? "ON" : "OFF";
}

export function toggleAmbient() {
  const next = !getConfig().ambient;
  localStorage.setItem("pdaf_ambient", next ? "1" : "0");
  applyAmbientVisuals();
}

function renderTheaterControls() {
  const qStrip = document.getElementById("playerQualityStrip");
  const sBar = document.getElementById("playerServerBar");
  if (!theaterState) return;

  if (theaterState.streams.length) {
    qStrip.hidden = false;
    qStrip.innerHTML = "";
    theaterState.streams.forEach((st, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `server-pill${theaterState.mode === "direct" && theaterState.streamIdx === idx ? " is-active" : ""}`;
      b.textContent = `${st.quality}${st.sizeLabel ? ` · ${st.sizeLabel}` : ""}`;
      b.onclick = () => {
        theaterState.mode = "direct";
        theaterState.streamIdx = idx;
        activateCurrentPlayback();
      };
      qStrip.appendChild(b);
    });
  } else {
    qStrip.hidden = true;
    qStrip.innerHTML = "";
  }

  sBar.innerHTML = "";
  if (theaterState.streams.length) {
    const mbBtn = document.createElement("button");
    mbBtn.type = "button";
    mbBtn.className = `server-pill${theaterState.mode === "direct" ? " is-active" : ""}`;
    mbBtn.textContent = "MovieBox Direct MP4 (Ad-Free)";
    mbBtn.onclick = () => {
      theaterState.mode = "direct";
      activateCurrentPlayback();
    };
    sBar.appendChild(mbBtn);
  }

  if (theaterState.tmdbNumericId) {
    EMBED_SERVERS.forEach((srv) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `server-pill${theaterState.mode === "embed" && theaterState.embedId === srv.id ? " is-active" : ""}`;
      b.textContent = srv.name;
      b.onclick = () => {
        theaterState.mode = "embed";
        theaterState.embedId = srv.id;
        activateCurrentPlayback();
      };
      sBar.appendChild(b);
    });
  }
}

function activateCurrentPlayback() {
  if (!theaterState) return;
  const videoEl = document.getElementById("directVideoEl");
  const iframe = document.getElementById("playerIframe");
  const canvas = document.getElementById("ambientCanvas");
  const loadOverlay = document.getElementById("playerLoadingOverlay");
  loadOverlay.hidden = true;

  renderTheaterControls();

  if (theaterState.mode === "direct" && theaterState.streams[theaterState.streamIdx]) {
    const st = theaterState.streams[theaterState.streamIdx];
    iframe.hidden = true;
    iframe.src = "about:blank";
    videoEl.hidden = false;
    videoEl.innerHTML = "";
    theaterState.captions.forEach((cap, i) => {
      const track = document.createElement("track");
      track.kind = "subtitles";
      track.label = cap.lang;
      track.src = cap.url;
      if (i === 0) track.default = true;
      videoEl.appendChild(track);
    });
    videoEl.src = st.proxiedUrl || st.url;
    videoEl.play().catch(() => {});
    startAmbientSampling(videoEl, canvas);
  } else if (theaterState.tmdbNumericId) {
    stopAmbientCanvas();
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.hidden = true;
    const srv = EMBED_SERVERS.find((s) => s.id === theaterState.embedId) || EMBED_SERVERS[0];
    iframe.hidden = false;
    iframe.src = theaterState.type === "tv"
      ? srv.tv(theaterState.tmdbNumericId, theaterState.season, theaterState.episode)
      : srv.movie(theaterState.tmdbNumericId);
  }
  applyAmbientVisuals();
}

export async function openTheater({ item, season = 1, episode = 1, onEpChange }) {
  const cfg = getConfig();
  const isMbOnly = String(item.id || "").startsWith("mb_");
  const tmdbNumericId = isMbOnly ? "" : String(item.id || "");
  const mbId = item.mbId || (isMbOnly ? String(item.id).replace(/^mb_/, "") : "");

  theaterState = {
    item,
    type: item.type || "movie",
    tmdbNumericId,
    mbId,
    season,
    episode,
    streams: [],
    captions: [],
    mode: cfg.serverId === "moviebox" || isMbOnly ? "direct" : "embed",
    embedId: cfg.serverId === "moviebox" ? "vidlink" : cfg.serverId,
    streamIdx: 0
  };

  document.getElementById("playerTitle").textContent = item.title || "Now Playing";
  document.getElementById("playerSub").textContent = item.type === "tv" ? `Season ${season} • Episode ${episode}` : (item.year || "Movie HD");

  const glow = document.getElementById("playerAmbientFallback");
  glow.style.backgroundImage = `url(${posterSrc(item.backdrop_path || item.poster_path, false)})`;
  applyAmbientVisuals();

  const prevBtn = document.getElementById("playerPrevEpBtn");
  const nextBtn = document.getElementById("playerNextEpBtn");
  if (item.type === "tv" && onEpChange) {
    prevBtn.hidden = episode <= 1;
    nextBtn.hidden = false;
    prevBtn.onclick = () => onEpChange(season, Math.max(1, episode - 1));
    nextBtn.onclick = () => onEpChange(season, episode + 1);
  } else {
    prevBtn.hidden = true;
    nextBtn.hidden = true;
  }

  const videoEl = document.getElementById("directVideoEl");
  const iframe = document.getElementById("playerIframe");
  const overlay = document.getElementById("playerLoadingOverlay");

  if (theaterState.mode === "embed" && theaterState.tmdbNumericId) {
    activateCurrentPlayback();
    return;
  }

  videoEl.hidden = true;
  iframe.hidden = true;
  overlay.hidden = false;
  document.getElementById("playerLoadingText").textContent = "Resolving MovieBox Ad-Free HD Stream...";

  try {
    const cleanTitle = String(item.title || "").replace(/\[.*?\]/g, "").trim();
    const res = await movieboxPlay({ mbId, title: cleanTitle, type: item.type || "movie", se: season, ep: episode });
    theaterState.streams = (res.streams || []).sort((a, b) => (parseInt(b.quality, 10) || 0) - (parseInt(a.quality, 10) || 0));
    theaterState.captions = res.captions || [];
  } catch (_) {}

  if (!theaterState.streams.length && theaterState.tmdbNumericId) {
    theaterState.mode = "embed";
  } else if (theaterState.streams.length) {
    theaterState.mode = "direct";
  }

  if (!theaterState.streams.length && !theaterState.tmdbNumericId) {
    overlay.hidden = false;
    document.getElementById("playerLoadingText").textContent = "No playable stream found — please try another title.";
    return;
  }

  activateCurrentPlayback();
}

export function stopTheater() {
  stopAmbientCanvas();
  const videoEl = document.getElementById("directVideoEl");
  const iframe = document.getElementById("playerIframe");
  if (videoEl) {
    videoEl.pause();
    videoEl.removeAttribute("src");
  }
  if (iframe) iframe.src = "about:blank";
}

export function playLiveChannel(ch) {
  const wrap = document.getElementById("livePlayerWrap");
  const video = document.getElementById("liveVideoEl");
  const glow = document.getElementById("liveAmbientGlow");
  document.getElementById("liveNowTitle").textContent = ch.name;
  glow.style.backgroundImage = ch.logo ? `url(${ch.logo})` : "radial-gradient(circle, #e50914 0%, #14080a 70%)";
  wrap.hidden = false;
  applyAmbientVisuals();

  if (liveHls) {
    liveHls.destroy();
    liveHls = null;
  }

  const streamUrl = `/api/proxy?url=${encodeURIComponent(ch.url)}`;
  if (window.Hls && window.Hls.isSupported()) {
    liveHls = new window.Hls({ enableWorker: true, lowLatencyMode: true });
    liveHls.loadSource(streamUrl);
    liveHls.attachMedia(video);
    liveHls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
  } else {
    video.src = streamUrl;
    video.play().catch(() => {});
  }
  wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

export function stopLiveChannel() {
  if (liveHls) {
    liveHls.destroy();
    liveHls = null;
  }
  const video = document.getElementById("liveVideoEl");
  if (video) {
    video.pause();
    video.removeAttribute("src");
  }
  document.getElementById("livePlayerWrap").hidden = true;
}
