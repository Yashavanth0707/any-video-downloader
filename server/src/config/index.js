const path = require("path");
const fs = require("fs");

const PORT = process.env.PORT || 3847;
const DOWNLOAD_DIR = path.join(__dirname, "../../downloads");

if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

module.exports = { PORT, DOWNLOAD_DIR };
