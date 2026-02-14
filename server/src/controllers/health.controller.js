const ytdlpService = require("../services/ytdlp.service");

async function healthCheck(_req, res, next) {
  try {
    const version = await ytdlpService.getVersion();
    res.json({ status: "ok", ytdlp: version });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
}

module.exports = { healthCheck };
