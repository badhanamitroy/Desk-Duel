const { Readable } = require("node:stream");

const PREFIX = "/platform";
const MAX_BODY = 128 * 1024;
const send = (res, status, body) => {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      const error = new Error("Request body too large");
      error.code = "BODY_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

module.exports = async function platformProxy(req, res, url) {
  if (!["GET", "HEAD", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, HEAD, POST");
    return send(res, 405, { error: "Method not allowed" });
  }

  const configured = String(process.env.CLASSROOM_PLATFORM_API_BASE_URL || "").trim();
  if (!configured) {
    return send(res, 503, { error: "Classroom Platform API is not configured" });
  }

  let base;
  try {
    base = new URL(configured);
    if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
      throw new Error("Invalid platform base URL");
    }
  } catch {
    return send(res, 500, { error: "Invalid Classroom Platform API base URL" });
  }

  const upstreamPath = url.pathname.slice(PREFIX.length);
  if (!upstreamPath.startsWith("/") || upstreamPath.startsWith("//")) {
    return send(res, 404, { error: "Not found" });
  }
  try {
    if (upstreamPath.split("/").some(part => {
      const decoded = decodeURIComponent(part);
      return decoded === "." || decoded === "..";
    })) return send(res, 404, { error: "Not found" });
  } catch {
    return send(res, 400, { error: "Invalid path" });
  }

  let body;
  if (req.method === "POST") {
    try {
      body = await readBody(req);
    } catch (error) {
      return send(res, error.code === "BODY_TOO_LARGE" ? 413 : 400, {
        error: error.code === "BODY_TOO_LARGE" ? "Request body too large" : "Invalid request body"
      });
    }
  }

  const target = new URL(base.href);
  target.pathname = base.pathname.replace(/\/+$/, "") + upstreamPath;
  target.search = url.search;
  target.hash = "";

  const headers = {};
  if (req.headers.accept) headers.accept = req.headers.accept;
  if (req.headers["content-type"]) headers["content-type"] = req.headers["content-type"];
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: req.method === "POST" ? body : undefined,
      redirect: "manual",
      signal: controller.signal
    });
    const responseHeaders = {
      "Cache-Control": upstream.headers.get("cache-control") || "no-store"
    };
    const contentType = upstream.headers.get("content-type");
    const location = upstream.headers.get("location");
    if (contentType) responseHeaders["Content-Type"] = contentType;
    if (location) responseHeaders.Location = location;
    res.writeHead(upstream.status, responseHeaders);
    if (!upstream.body || req.method === "HEAD") return res.end();
    Readable.fromWeb(upstream.body).pipe(res);
  } catch {
    if (!res.headersSent) return send(res, 502, { error: "Classroom Platform API is unavailable" });
    res.destroy();
  }
};