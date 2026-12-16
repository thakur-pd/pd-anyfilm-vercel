module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const reqUrl = new URL(req.url || "/", "https://localhost");
    const qPath = req.query && (req.query.path || req.query["...path"]);
    const segs = Array.isArray(qPath) ? qPath : (typeof qPath === "string" && qPath ? [qPath] : null);
    const cleanPath = segs
      ? "/" + segs.join("/")
      : (reqUrl.pathname.replace(/^\/api\/tmdb/, "") || "/");

    const params = new URLSearchParams(reqUrl.searchParams);
    params.delete("path");
    params.delete("...path");
    const qs = params.toString();
    const target = `https://api.themoviedb.org/3${cleanPath}${qs ? "?" + qs : ""}`;

    const upstream = await fetch(target, {
      headers: {
        accept: "application/json",
        "user-agent": "PdAnyFilm-Vercel/1.0"
      }
    });

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(upstream.status).send(buf);
  } catch (err) {
    return res.status(502).json({ error: "TMDB proxy failed", message: err?.message || "Unknown error" });
  }
};
