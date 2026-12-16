module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const reqUrl = new URL(req.url || "/", "https://localhost");
    let rawPath = reqUrl.searchParams.get("__p");
    if (!rawPath) {
      const pAll = reqUrl.searchParams.getAll("p");
      rawPath = pAll.length
        ? "/" + pAll.join("/")
        : (reqUrl.pathname.replace(/^\/api\/tmdb/, "") || "/");
    }
    const cleanPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    const qsParams = new URLSearchParams(reqUrl.searchParams);
    qsParams.delete("__p");
    qsParams.delete("p");
    const qs = qsParams.toString();
    const target = `https://api.themoviedb.org/3${cleanPath}${qs ? `?${qs}` : ""}`;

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
