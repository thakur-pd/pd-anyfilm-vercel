module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const reqUrl = new URL(req.url, "https://localhost");
    const rawTarget = reqUrl.searchParams.get("url") || "";
    if (!rawTarget || (!rawTarget.startsWith("http://") && !rawTarget.startsWith("https://"))) {
      return res.status(400).send("Missing valid url");
    }

    const targetUrl = new URL(rawTarget);
    const upstream = await fetch(targetUrl.toString(), {
      headers: {
        "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
        referer: `${targetUrl.origin}/`
      },
      redirect: "follow"
    });

    const ct = upstream.headers.get("content-type") || "";
    if (ct.includes("mpegurl") || rawTarget.includes(".m3u8")) {
      const playlistText = await upstream.text();
      const base = targetUrl.toString().substring(0, targetUrl.toString().lastIndexOf("/") + 1);
      const rewritten = playlistText
        .split(/\r?\n/)
        .map((line) => {
          const t = line.trim();
          if (!t || t.startsWith("#")) return line;
          const abs = t.startsWith("http://") || t.startsWith("https://")
            ? t
            : (t.startsWith("/") ? `${targetUrl.origin}${t}` : `${base}${t}`);
          return `/api/proxy?url=${encodeURIComponent(abs)}`;
        })
        .join("\n");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      return res.status(upstream.status).send(rewritten);
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", ct || "application/octet-stream");
    res.setHeader("Cache-Control", "no-cache");
    return res.status(upstream.status).send(buf);
  } catch (err) {
    return res.status(502).send(`Stream proxy error: ${err?.message || "unknown"}`);
  }
};
