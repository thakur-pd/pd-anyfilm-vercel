module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges, Content-Disposition");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const reqUrl = new URL(req.url || "/", "https://localhost");
    const rawTarget = reqUrl.searchParams.get("url") || "";
    const dlName = (reqUrl.searchParams.get("dl") || "").trim();
    if (!rawTarget || (!rawTarget.startsWith("http://") && !rawTarget.startsWith("https://"))) {
      return res.status(400).send("Missing valid url");
    }

    const targetUrl = new URL(rawTarget);
    const reqHeaders = {
      "user-agent": targetUrl.hostname.includes("aoneroom") || targetUrl.hostname.includes("moviebox")
        ? "MovieBox/4.0.02 (Android 14; Pixel 6)"
        : (targetUrl.hostname.includes("hscow") || targetUrl.hostname.includes("hwnou")
          ? "okhttp/4.9.0"
          : "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15"),
      referer: `${targetUrl.origin}/`
    };
    if (req.headers.range) {
      reqHeaders.range = req.headers.range;
    }

    const upstream = await fetch(targetUrl.toString(), {
      headers: reqHeaders,
      redirect: "follow"
    });

    const ct = upstream.headers.get("content-type") || "";
    if (ct.includes("mpegurl") || targetUrl.pathname.endsWith(".m3u8") || targetUrl.pathname.endsWith(".m3u")) {
      const playlistText = await upstream.text();
      const base = targetUrl.toString().substring(0, targetUrl.toString().lastIndexOf("/") + 1);
      const toProxy = (ref) => {
        const abs = ref.startsWith("http://") || ref.startsWith("https://")
          ? ref
          : (ref.startsWith("/") ? `${targetUrl.origin}${ref}` : `${base}${ref}`);
        return `/api/proxy?url=${encodeURIComponent(abs)}`;
      };
      const rewritten = playlistText
        .split(/\r?\n/)
        .map((line) => {
          const t = line.trim();
          if (!t) return line;
          if (t.startsWith("#")) {
            return line.replace(/URI="([^"]+)"/gi, (_, uri) => `URI="${toProxy(uri)}"`);
          }
          return toProxy(t);
        })
        .join("\n");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      return res.status(upstream.status).send(rewritten);
    }

    const isMaskedHlsSeg = (targetUrl.pathname.includes("/hls_") || targetUrl.pathname.includes("/hls/")) &&
      (/\.(jpg|jpeg|png|gif|webp)$/i.test(targetUrl.pathname));

    res.statusCode = upstream.status;
    res.setHeader("Content-Type", isMaskedHlsSeg ? "video/mp2t" : (ct || "application/octet-stream"));
    for (const h of ["content-length", "content-range", "accept-ranges"]) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (dlName) {
      const safeName = dlName.replace(/[^a-zA-Z0-9._ -]/g, "_");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    }
    res.setHeader("Cache-Control", isMaskedHlsSeg ? "public, max-age=3600" : "no-cache");

    if (!upstream.body) {
      const buf = Buffer.from(await upstream.arrayBuffer());
      return res.end(buf);
    }

    const { Readable } = require("stream");
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (err) {
    return res.status(502).send(`Stream proxy error: ${err?.message || "unknown"}`);
  }
};
