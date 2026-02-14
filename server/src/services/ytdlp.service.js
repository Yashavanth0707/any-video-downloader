const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

function getVersion() {
  return new Promise((resolve, reject) => {
    const proc = spawn("yt-dlp", ["--version"]);
    let version = "";
    proc.stdout.on("data", (d) => (version += d));
    proc.on("close", (code) => {
      if (code === 0) resolve(version.trim());
      else reject(new Error("yt-dlp not found"));
    });
    proc.on("error", () => reject(new Error("yt-dlp not installed")));
  });
}

function getVideoInfo(url) {
  return new Promise((resolve, reject) => {
    const args = ["--dump-json", "--no-playlist", "--no-warnings", url];
    const proc = spawn("yt-dlp", args);

    let output = "";
    let errOutput = "";

    proc.stdout.on("data", (d) => (output += d));
    proc.stderr.on("data", (d) => (errOutput += d));
    proc.on("error", () => reject(new Error("yt-dlp not found on system")));

    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(errOutput || "yt-dlp failed to get video info"));
      }

      try {
        const info = JSON.parse(output);

        const formats = (info.formats || [])
          .filter((f) => {
            if (f.filesize === 0 && !f.filesize_approx) return false;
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

        const combined = formats.filter((f) => f.has_video && f.has_audio);
        const videoOnly = formats.filter((f) => f.has_video && !f.has_audio);
        const audioOnly = formats.filter((f) => !f.has_video && f.has_audio);

        resolve({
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
        reject(new Error("Failed to parse video info"));
      }
    });
  });
}

function downloadVideo(url, formatId, downloadDir) {
  const fileId = `vid_${Date.now()}`;
  const outputTemplate = path.join(downloadDir, `${fileId}.%(ext)s`);
  const needsMerge = formatId.includes("+");

  const args = [
    "-f", formatId,
    "-o", outputTemplate,
    "--no-playlist",
    "--no-warnings",
    "--progress",
  ];

  if (needsMerge) {
    args.push("--merge-output-format", "mp4");
  }

  args.push(url);

  const proc = spawn("yt-dlp", args);

  return { proc, fileId, downloadDir };
}

function findDownloadedFile(downloadDir, fileId) {
  const files = fs.readdirSync(downloadDir).filter((f) => f.startsWith(fileId));
  if (files.length === 0) return null;
  return path.join(downloadDir, files[0]);
}

function cleanupFiles(downloadDir, fileId) {
  const files = fs.readdirSync(downloadDir).filter((f) => f.startsWith(fileId));
  files.forEach((f) => {
    try { fs.unlinkSync(path.join(downloadDir, f)); } catch (e) {}
  });
}

module.exports = { getVersion, getVideoInfo, downloadVideo, findDownloadedFile, cleanupFiles };
