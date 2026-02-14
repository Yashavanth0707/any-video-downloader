const path = require("path");
const ytdlpService = require("../services/ytdlp.service");
const { sanitizeFilename } = require("../utils/sanitize");
const { DOWNLOAD_DIR } = require("../config");

async function getInfo(req, res, next) {
  try {
    const info = await ytdlpService.getVideoInfo(req.query.url);
    res.json(info);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function download(req, res, next) {
  const { url, format, title } = req.query;
  if (!url) return res.status(400).json({ error: "URL is required" });

  const formatId = format || "best";
  const { proc, fileId, downloadDir } = ytdlpService.downloadVideo(
    url,
    formatId,
    DOWNLOAD_DIR
  );

  let errOutput = "";

  proc.stderr.on("data", (d) => {
    const msg = d.toString();
    errOutput += msg;
    if (msg.includes("ERROR")) console.error("[yt-dlp]", msg);
  });

  proc.on("error", () => {
    if (!res.headersSent) {
      res.status(500).json({ error: "yt-dlp not found" });
    }
  });

  proc.on("close", (code) => {
    if (code !== 0) {
      if (!res.headersSent) {
        return res.status(500).json({ error: errOutput || "Download failed" });
      }
      return;
    }

    const filePath = ytdlpService.findDownloadedFile(downloadDir, fileId);
    if (!filePath) {
      if (!res.headersSent) {
        return res.status(500).json({ error: "Downloaded file not found" });
      }
      return;
    }

    const ext = path.extname(filePath);
    const downloadName = sanitizeFilename(title) + ext;

    console.log(`[Download] Complete: ${downloadName}`);

    res.download(filePath, downloadName, () => {
      try {
        require("fs").unlinkSync(filePath);
      } catch (e) {}
    });
  });

  req.on("close", () => {
    if (!proc.killed) {
      proc.kill();
      ytdlpService.cleanupFiles(downloadDir, fileId);
    }
  });
}

module.exports = { getInfo, download };
