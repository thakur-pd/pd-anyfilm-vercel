import { getConfig, posterSrc } from "./api.js";

export const SERVERS = [
  { id: "vidlink", name: "VidLink HD", movie: (id) => `https://vidlink.pro/movie/${id}`, tv: (id, s, e) => `https://vidlink.pro/tv/${id}/${s}/${e}` },
  { id: "vidsrc_to", name: "VidSrc.to", movie: (id) => `https://vidsrc.to/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.to/embed/tv/${id}/${s}/${e}` },
  { id: "autoembed", name: "AutoEmbed", movie: (id) => `https://player.autoembed.cc/embed/movie/${id}`, tv: (id, s, e) => `https://player.autoembed.cc/embed/tv/${id}/${s}/${e}` },
  { id: "vidsrc_pm", name: "VidPrime", movie: (id) => `https://vidsrc.pm/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.pm/embed/tv/${id}/${s}/${e}` },
  { id: "vidsrc_xyz", name: "VidSrc.xyz", movie: (id) => `https://vidsrc.xyz/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.xyz/embed/tv/${id}/${s}/${e}` },
  { id: "embedwave", name: "EmbedWave", movie: (id) => `https://embedwave.cc/embed/movie/${id}`, tv: (id, s, e) => `https://embedwave.cc/embed/tv/${id}/${s}/${e}` },
  { id: "multiembed", name: "MultiEmbed", movie: (id) => `https://multiembed.mov/?video_id=${id}&tmdb=1`, tv: (id, s, e) => `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}` },
  { id: "twoembed", name: "2Embed", movie: (id) => `https://www.2embed.cc/embed/${id}`, tv: (id, s, e) => `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}` },
  { id: "moviesapi", name: "MoviesAPI", movie: (id) => `https://moviesapi.club/movie/${id}`, tv: (id, s, e) => `https://moviesapi.club/tv/${id}-${s}-${e}` }
];

let hlsPlayer = null;
let tvSampleTimer = null;

export function syncAmbientButtons() {
  const on = getConfig().ambient;
  for (const id of ["playerAmbientFrame", "tvAmbientFrame"]) {
    document.getElementById(id)?.classList.toggle("is-ambient", on);
  }
  for (const id of ["playerAmbientBtn", "tvAmbientBtn"]) {
    const b = document.getElementById(id);
    if (!b) continue;
    b.classList.toggle("is-active", on);
    b.textContent = on ? "✨ Ambient: ON" : "✨ Ambient: OFF";
  }
}

export function toggleAmbientMode() {
  const next = !getConfig().ambient;
  localStorage.setItem("pdaf_ambient", next ? "1" : "0");
  syncAmbientButtons();
}

export function mountTheaterPlayer({ item, season = 1, episode = 1, episodes = [], onChangeEp }) {
  const serverId = localStorage.getItem("pdaf_session_srv") || getConfig().serverId;
  const srv = SERVERS.find((s) => s.id === serverId) || SERVERS[0];

  const titleEl = document.getElementById("playerTitle");
  titleEl.textContent = item.type === "tv" ? `${item.title} · S${season} E${episode}` : item.title;

  const blurEl = document.getElementById("playerAmbientBlur");
  blurEl.style.backgroundImage = `url('${posterSrc(item.backdrop_path || item.poster_path, true)}')`;

  const iframe = document.getElementById("playerIframe");
  iframe.src = item.type === "tv" ? srv.tv(item.id, season, episode) : srv.movie(item.id);

  const bar = document.getElementById("playerServerBar");
  bar.innerHTML = "";
  SERVERS.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `filter-chip${s.id === srv.id ? " is-active" : ""}`;
    b.textContent = s.name;
    b.addEventListener("click", () => {
      localStorage.setItem("pdaf_session_srv", s.id);
      mountTheaterPlayer({ item, season, episode, episodes, onChangeEp });
    });
    bar.appendChild(b);
  });

  const nextBtn = document.getElementById("playerNextEpBtn");
  const epRow = document.getElementById("playerEpRow");
  const epPills = document.getElementById("playerEpPills");
  if (item.type === "tv" && episodes.length) {
    epRow.hidden = false;
    epPills.innerHTML = "";
    episodes.forEach((ep) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `filter-chip${ep.episode_number === episode ? " is-active" : ""}`;
      b.textContent = `E${ep.episode_number}`;
      b.addEventListener("click", () => onChangeEp(ep.episode_number));
      epPills.appendChild(b);
    });
    const hasNext = episodes.some((ep) => ep.episode_number === episode + 1);
    nextBtn.hidden = !hasNext;
    nextBtn.onclick = () => onChangeEp(episode + 1);
  } else {
    epRow.hidden = true;
    nextBtn.hidden = true;
  }

  syncAmbientButtons();
}

export function stopTheaterPlayer() {
  const iframe = document.getElementById("playerIframe");
  if (iframe) iframe.src = "about:blank";
}

export function playLiveChannelStream(ch) {
  const wrap = document.getElementById("tvPlayerWrap");
  const video = document.getElementById("tvVideoEl");
  document.getElementById("tvChannelTitle").textContent = `${ch.name} · ${ch.group}`;
  wrap.hidden = false;
  syncAmbientButtons();

  if (hlsPlayer) {
    hlsPlayer.destroy();
    hlsPlayer = null;
  }
  stopLiveAmbientSampler();

  // Route through Cloudflare CORS proxy if HTTP or external M3U8
  const streamUrl = ch.url.startsWith("http://") || ch.url.includes(".m3u8")
    ? `/api/proxy?url=${encodeURIComponent(ch.url)}`
    : ch.url;

  if (window.Hls && window.Hls.isSupported() && ch.url.includes(".m3u8")) {
    hlsPlayer = new window.Hls({ enableWorker: true });
    hlsPlayer.loadSource(streamUrl);
    hlsPlayer.attachMedia(video);
  } else {
    video.src = streamUrl;
  }
  video.play().catch(() => {});

  const canvas = document.getElementById("tvAmbientCanvas");
  const ctx = canvas?.getContext("2d");
  if (ctx) {
    tvSampleTimer = window.setInterval(() => {
      if (!getConfig().ambient || video.paused || video.readyState < 2) return;
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      } catch (_) {
        stopLiveAmbientSampler();
      }
    }, 90);
  }
  wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

export function stopLiveAmbientSampler() {
  if (tvSampleTimer) {
    clearInterval(tvSampleTimer);
    tvSampleTimer = null;
  }
}

export function stopLiveChannel() {
  stopLiveAmbientSampler();
  if (hlsPlayer) {
    hlsPlayer.destroy();
    hlsPlayer = null;
  }
  const v = document.getElementById("tvVideoEl");
  if (v) {
    v.pause();
    v.removeAttribute("src");
  }
  document.getElementById("tvPlayerWrap").hidden = true;
}
