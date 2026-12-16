import { castlePlay, castleSearch, getConfig, posterSrc } from "./api.js";

let mainHls = null;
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
      b.className = `server-pill${theaterState.streamIdx === idx ? " is-active" : ""}`;
      b.textContent = st.quality;
      b.onclick = () => {
        const videoEl = document.getElementById("directVideoEl");
        const resumeAt = videoEl?.currentTime || 0;
        theaterState.streamIdx = idx;
        playCurrentStream(resumeAt);
      };
      qStrip.appendChild(b);
    });
  } else {
    qStrip.hidden = true;
    qStrip.innerHTML = "";
  }

  sBar.innerHTML = "";
  if (theaterState.languages.length) {
    theaterState.languages.forEach((langObj) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `server-pill${String(theaterState.activeLangId) === String(langObj.id) ? " is-active" : ""}`;
      b.textContent = `Audio: ${langObj.name}`;
      b.onclick = () => switchAudioLanguage(langObj.id);
      sBar.appendChild(b);
    });
  }
}

async function switchAudioLanguage(langId) {
  if (!theaterState) return;
  const videoEl = document.getElementById("directVideoEl");
  const resumeAt = videoEl?.currentTime || 0;
  const overlay = document.getElementById("playerLoadingOverlay");
  overlay.hidden = false;
  document.getElementById("playerLoadingText").textContent = "Switching Audio Track...";

  theaterState.activeLangId = langId;
  const res = await castlePlay({
    id: theaterState.castleId,
    title: theaterState.cleanTitle,
    type: theaterState.type,
    se: theaterState.season,
    ep: theaterState.episode,
    lang: langId
  }).catch(() => null);

  if (res?.streams?.length) {
    theaterState.streams = res.streams;
    theaterState.subtitles = res.subtitles || theaterState.subtitles;
    if (theaterState.streamIdx >= theaterState.streams.length) theaterState.streamIdx = 0;
  }
  playCurrentStream(resumeAt);
}

function playCurrentStream(resumeAt = 0) {
  if (!theaterState || !theaterState.streams.length) return;
  const videoEl = document.getElementById("directVideoEl");
  const canvas = document.getElementById("ambientCanvas");
  const overlay = document.getElementById("playerLoadingOverlay");
  overlay.hidden = true;
  renderTheaterControls();

  const st = theaterState.streams[theaterState.streamIdx] || theaterState.streams[0];
  const srcUrl = st.proxiedUrl || st.url;

  if (mainHls) {
    mainHls.destroy();
    mainHls = null;
  }

  videoEl.hidden = false;
  videoEl.innerHTML = "";
  (theaterState.subtitles || []).forEach((sub, i) => {
    const tr = document.createElement("track");
    tr.kind = "subtitles";
    tr.label = sub.lang;
    tr.src = sub.url;
    if (i === 0) tr.default = true;
    videoEl.appendChild(tr);
  });

  if (window.Hls && window.Hls.isSupported()) {
    mainHls = new window.Hls({ enableWorker: true, maxBufferLength: 30 });
    mainHls.loadSource(srcUrl);
    mainHls.attachMedia(videoEl);
    mainHls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      if (resumeAt > 2) videoEl.currentTime = resumeAt;
      videoEl.play().catch(() => {});
    });
  } else {
    videoEl.src = srcUrl;
    videoEl.onloadedmetadata = () => {
      if (resumeAt > 2) videoEl.currentTime = resumeAt;
      videoEl.play().catch(() => {});
    };
  }

  startAmbientSampling(videoEl, canvas);
  applyAmbientVisuals();
}

export async function openTheater({ item, season = 1, episode = 1, onEpChange, onPickAlternate }) {
  const cfg = getConfig();
  const cleanTitle = String(item.title || "").replace(/\[.*?\]/g, "").trim();
  const castleId = item.castleId || (String(item.id || "").startsWith("castle_") ? String(item.id).replace(/^castle_/, "") : "");

  theaterState = {
    item,
    cleanTitle,
    type: item.type || "movie",
    castleId,
    season,
    episode,
    streams: [],
    languages: [],
    subtitles: [],
    activeLangId: "",
    streamIdx: 0
  };

  document.getElementById("playerTitle").textContent = item.title || "Now Playing";
  document.getElementById("playerSub").textContent = item.type === "tv" ? `Season ${season} • Episode ${episode}` : (item.year || "Direct HD Stream");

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

  if (mainHls) {
    mainHls.destroy();
    mainHls = null;
  }

  const videoEl = document.getElementById("directVideoEl");
  const overlay = document.getElementById("playerLoadingOverlay");
  const qStrip = document.getElementById("playerQualityStrip");
  const sBar = document.getElementById("playerServerBar");
  qStrip.hidden = true;
  sBar.innerHTML = "";
  videoEl.hidden = true;
  overlay.hidden = false;
  document.getElementById("playerLoadingText").textContent = "Loading Direct Ad-Free HD Stream...";

  try {
    let res = await castlePlay({ id: castleId, title: cleanTitle, type: theaterState.type, se: season, ep: episode });
    theaterState.castleId = res.castleId || castleId;
    theaterState.languages = res.languages || [];
    theaterState.subtitles = res.subtitles || [];
    theaterState.streams = res.streams || [];

    // Prefer user's preferred audio language (e.g. Hindi) if available
    const prefLang = theaterState.languages.find((l) => l.name.toLowerCase().includes((cfg.audioPref || "hindi").toLowerCase()));
    if (prefLang && theaterState.languages.length > 1) {
      theaterState.activeLangId = prefLang.id;
      const langRes = await castlePlay({
        id: theaterState.castleId,
        title: cleanTitle,
        type: theaterState.type,
        se: season,
        ep: episode,
        lang: prefLang.id
      }).catch(() => null);
      if (langRes?.streams?.length) {
        theaterState.streams = langRes.streams;
        theaterState.subtitles = langRes.subtitles || theaterState.subtitles;
      }
    } else if (theaterState.languages.length) {
      theaterState.activeLangId = theaterState.languages[0].id;
    }
  } catch (_) {}

  if (!theaterState.streams.length) {
    overlay.hidden = false;
    document.getElementById("playerLoadingText").textContent = "Direct stream unavailable for this exact release — check matching playable titles below:";
    const matches = await castleSearch(cleanTitle.split(":")[0]).catch(() => []);
    if (matches.length && onPickAlternate) {
      sBar.innerHTML = "";
      matches.slice(0, 6).forEach((m) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "server-pill";
        b.textContent = `▶ ${m.title}${m.year ? ` (${m.year})` : ""}`;
        b.onclick = () => onPickAlternate(m);
        sBar.appendChild(b);
      });
    }
    return;
  }

  playCurrentStream(0);
}

export function stopTheater() {
  stopAmbientCanvas();
  if (mainHls) {
    mainHls.destroy();
    mainHls = null;
  }
  const videoEl = document.getElementById("directVideoEl");
  if (videoEl) {
    videoEl.pause();
    videoEl.removeAttribute("src");
  }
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
