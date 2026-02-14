const fs = require("fs");
const path = require("path");

const MAX_AGE_MS = 3600000; // 1 hour

function cleanOldDownloads(dir) {
  try {
    const files = fs.readdirSync(dir);
    const now = Date.now();
    files.forEach((f) => {
      const filePath = path.join(dir, f);
      const stat = fs.statSync(filePath);
      if (now - stat.mtimeMs > MAX_AGE_MS) {
        fs.unlinkSync(filePath);
      }
    });
  } catch (e) {}
}

module.exports = { cleanOldDownloads };
