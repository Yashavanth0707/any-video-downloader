const express = require("express");
const cors = require("cors");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");
const app = express();
app.use(cors());
app.use(express.json());

// In-memory token store for proxy downloads
const tokenStore = new Map();

const PORT = 3847;
const DOWNLOAD_DIR = path.join(__dirname, "downloads");
if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR);

// Health check + verify yt-dlp is installed
app.get("/api/health", (_req, res) => {
  const ytdlp = spawn("yt-dlp", ["--version"]);
  let version = "";
  ytdlp.stdout.on("data", (d) => (version += d));
  ytdlp.on("close", (code) => {
    if (code === 0) {
      res.json({ status: "ok", ytdlp: version.trim() });
    } else {
      res.status(500).json({ status: "error", message: "yt-dlp not found" });
    }
  });
  ytdlp.on("error", () => {
    res.status(500).json({ status: "error", message: "yt-dlp not installed" });
  });
});

// Get video info and available formats
app.get("/api/info", (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: "URL is required" });

  const args = ["--dump-json", "--no-playlist", "--no-warnings", url];
  const ytdlp = spawn("yt-dlp", args);

  let output = "";
  let errOutput = "";

  ytdlp.stdout.on("data", (d) => (output += d));
  ytdlp.stderr.on("data", (d) => (errOutput += d));

  ytdlp.on("error", () => {
    res.status(500).json({ error: "yt-dlp not found on system" });
  });

  ytdlp.on("close", (code) => {
    if (code !== 0) {
      return res
        .status(500)
        .json({ error: errOutput || "yt-dlp failed to get video info" });
    }

    try {
      const info = JSON.parse(output);

      // Filter and clean up formats
      const formats = (info.formats || [])
        .filter((f) => {
          // Skip formats with no real content
          if (f.filesize === 0 && !f.filesize_approx) return false;
          // Skip storyboard/image formats
          if (f.vcodec === "none" && f.acodec === "none") return false;
          return true;
        })
        .map((f) => ({
          format_id: f.format_id,
          ext: f.ext,
          resolution: f.resolution || "audio",
          width: f.width || 0,
          height: f.height || 0,
          filesize: f.filesize || f.filesize_approx || 0,
          fps: f.fps || 0,
          vcodec: f.vcodec || "none",
          acodec: f.acodec || "none",
          format_note: f.format_note || "",
          has_video: f.vcodec !== "none",
          has_audio: f.acodec !== "none",
        }));

      // Build clean combined formats (video + audio in one file)
      const combined = formats.filter((f) => f.has_video && f.has_audio);
      // Video only
      const videoOnly = formats.filter((f) => f.has_video && !f.has_audio);
      // Audio only
      const audioOnly = formats.filter((f) => !f.has_video && f.has_audio);

      res.json({
        title: info.title || "Unknown",
        thumbnail: info.thumbnail || "",
        duration: info.duration || 0,
        uploader: info.uploader || "",
        webpage_url: info.webpage_url || url,
        combined,
        videoOnly,
        audioOnly,
      });
    } catch (e) {
      res.status(500).json({ error: "Failed to parse video info" });
    }
  });
});

// Download video with yt-dlp
app.get("/api/download", (req, res) => {
  const { url, format, title } = req.query;
  if (!url) return res.status(400).json({ error: "URL is required" });

  const formatId = format || "best";
  const needsMerge = formatId.includes("+");
  const fileId = `vid_${Date.now()}`;
  const outputTemplate = path.join(DOWNLOAD_DIR, `${fileId}.%(ext)s`);

  const args = [
    "-f",
    formatId,
    "-o",
    outputTemplate,
    "--no-playlist",
    "--no-warnings",
    "--progress",
  ];

  if (needsMerge) {
    args.push("--merge-output-format", "mp4");
  }

  args.push(url);

  console.log(`[Download] Starting: ${formatId} from ${url}`);

  const ytdlp = spawn("yt-dlp", args);
  let errOutput = "";

  ytdlp.stderr.on("data", (d) => {
    const msg = d.toString();
    errOutput += msg;
    if (msg.includes("ERROR")) console.error("[yt-dlp]", msg);
  });

  ytdlp.on("error", () => {
    if (!res.headersSent) {
      res.status(500).json({ error: "yt-dlp not found" });
    }
  });

  ytdlp.on("close", (code) => {
    if (code !== 0) {
      if (!res.headersSent) {
        return res
          .status(500)
          .json({ error: errOutput || "Download failed" });
      }
      return;
    }

    // Find the downloaded file
    const files = fs
      .readdirSync(DOWNLOAD_DIR)
      .filter((f) => f.startsWith(fileId));

    if (files.length === 0) {
      if (!res.headersSent) {
        return res.status(500).json({ error: "Downloaded file not found" });
      }
      return;
    }

    const filePath = path.join(DOWNLOAD_DIR, files[0]);
    const ext = path.extname(files[0]);
    const safeName = (title || "video").replace(/[^a-zA-Z0-9_\- ]/g, "_");
    const downloadName = safeName + ext;

    console.log(`[Download] Complete: ${downloadName}`);

    res.download(filePath, downloadName, (err) => {
      // Clean up temp file
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        // ignore
      }
    });
  });

  // If client disconnects, kill yt-dlp
  req.on("close", () => {
    if (!ytdlp.killed) {
      ytdlp.kill();
      // Clean up partial downloads
      const files = fs
        .readdirSync(DOWNLOAD_DIR)
        .filter((f) => f.startsWith(fileId));
      files.forEach((f) => {
        try {
          fs.unlinkSync(path.join(DOWNLOAD_DIR, f));
        } catch (e) {}
      });
    }
  });
});

// Prepare a proxy download (receives URL + cookies from extension)
app.post("/api/prepare-download", (req, res) => {
  const { url, cookies, filename } = req.body;
  if (!url) return res.status(400).json({ error: "URL is required" });

  const token = "tk_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
  tokenStore.set(token, { url, cookies: cookies || "", filename: filename || "video.mp4" });

  // Auto-expire token after 5 minutes
  setTimeout(() => tokenStore.delete(token), 300000);

  res.json({ token });
});

// Fetch/proxy a video using stored token (streams to browser with cookies)
app.get("/api/fetch/:token", (req, res) => {
  const entry = tokenStore.get(req.params.token);
  if (!entry) return res.status(404).json({ error: "Token expired or invalid" });
  tokenStore.delete(req.params.token);

  const { url, cookies, filename } = entry;
  const parsedUrl = new URL(url);
  const client = parsedUrl.protocol === "https:" ? https : http;

  const headers = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  };
  if (cookies) headers["Cookie"] = cookies;

  // Copy referer/origin from the page domain
  headers["Referer"] = parsedUrl.origin + "/";
  headers["Origin"] = parsedUrl.origin;

  console.log(`[Proxy] Fetching: ${url}`);

  const proxyReq = client.get(url, { headers }, (proxyRes) => {
    // Handle redirects
    if ([301, 302, 303, 307, 308].includes(proxyRes.statusCode) && proxyRes.headers.location) {
      const redirectUrl = new URL(proxyRes.headers.location, url).href;
      // Re-store token for redirect
      const newToken = "tk_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
      tokenStore.set(newToken, { url: redirectUrl, cookies, filename });
      setTimeout(() => tokenStore.delete(newToken), 300000);
      return res.redirect(307, `/api/fetch/${newToken}`);
    }

    if (proxyRes.statusCode < 200 || proxyRes.statusCode >= 400) {
      console.error(`[Proxy] Upstream returned ${proxyRes.statusCode}`);
      if (!res.headersSent) {
        return res.status(502).json({ error: `Upstream returned ${proxyRes.statusCode}` });
      }
      return;
    }

    const safeFilename = filename.replace(/[^a-zA-Z0-9_.\- ]/g, "_");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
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
});

// Clean up old downloads on startup
const cleanOldDownloads = () => {
  try {
    const files = fs.readdirSync(DOWNLOAD_DIR);
    const now = Date.now();
    files.forEach((f) => {
      const filePath = path.join(DOWNLOAD_DIR, f);
      const stat = fs.statSync(filePath);
      // Remove files older than 1 hour
      if (now - stat.mtimeMs > 3600000) {
        fs.unlinkSync(filePath);
      }
    });
  } catch (e) {}
};
cleanOldDownloads();

app.listen(PORT, () => {
  console.log(`\n  Any Video Downloader Server`);
  console.log(`  Running on http://localhost:${PORT}`);
  console.log(`  yt-dlp backend ready\n`);
});
