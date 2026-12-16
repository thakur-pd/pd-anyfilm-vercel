module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const reqUrl = new URL(req.url || "/", "https://localhost");
    const qPath = req.query && (req.query.path || req.query["...path"]);
    const segs = Array.isArray(qPath) ? qPath : (typeof qPath === "string" && qPath ? [qPath] : null);
    const cleanPath = segs
      ? "/" + segs.join("/")
      : (reqUrl.pathname.replace(/^\/api\/img/, "") || "/");

    const target = `https://image.tmdb.org/t/p${cleanPath}`;
    const upstream = await fetch(target);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=86400");
    return res.status(upstream.status).send(buf);
  } catch (err) {
    return res.status(502).send("Image proxy error");
  }
};
