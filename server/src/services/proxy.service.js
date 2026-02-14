const http = require("http");
const https = require("https");
const { createToken, getAndDelete } = require("../utils/tokenStore");

function prepareDownload(url, cookies, filename) {
  const token = createToken({
    url,
    cookies: cookies || "",
    filename: filename || "video.mp4",
  });
  return token;
}

function proxyFetch(token, req, res) {
  const entry = getAndDelete(token);
  if (!entry) {
    return res.status(404).json({ error: "Token expired or invalid" });
  }

  const { url, cookies, filename } = entry;
  const parsedUrl = new URL(url);
  const client = parsedUrl.protocol === "https:" ? https : http;

  const headers = {
    "User-Agent":
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  };
  if (cookies) headers["Cookie"] = cookies;
  headers["Referer"] = parsedUrl.origin + "/";
  headers["Origin"] = parsedUrl.origin;

  console.log(`[Proxy] Fetching: ${url}`);

  const proxyReq = client.get(url, { headers }, (proxyRes) => {
    if (
      [301, 302, 303, 307, 308].includes(proxyRes.statusCode) &&
      proxyRes.headers.location
    ) {
      const redirectUrl = new URL(proxyRes.headers.location, url).href;
      const newToken = createToken({ url: redirectUrl, cookies, filename });
      return res.redirect(307, `/api/fetch/${newToken}`);
    }

    if (proxyRes.statusCode < 200 || proxyRes.statusCode >= 400) {
      console.error(`[Proxy] Upstream returned ${proxyRes.statusCode}`);
      if (!res.headersSent) {
        return res
          .status(502)
          .json({ error: `Upstream returned ${proxyRes.statusCode}` });
      }
      return;
    }

    const safeFilename = filename.replace(/[^a-zA-Z0-9_.\- ]/g, "_");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFilename}"`
    );
    if (proxyRes.headers["content-type"]) {
      res.setHeader("Content-Type", proxyRes.headers["content-type"]);
    }
    if (proxyRes.headers["content-length"]) {
      res.setHeader("Content-Length", proxyRes.headers["content-length"]);
    }

    proxyRes.pipe(res);
  });

  proxyReq.on("error", (err) => {
    console.error("[Proxy] Request failed:", err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: "Proxy download failed: " + err.message });
    }
  });

  req.on("close", () => proxyReq.destroy());
}

module.exports = { prepareDownload, proxyFetch };
