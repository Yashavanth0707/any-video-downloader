require("dotenv").config();

// Add local bin/ to PATH (for Render deployment where yt-dlp & ffmpeg are in ./bin)
const path = require("path");
const localBin = path.join(__dirname, "bin");
process.env.PATH = localBin + ":" + process.env.PATH;

const app = require("./src/app");
const { PORT, DOWNLOAD_DIR } = require("./src/config");
const { cleanOldDownloads } = require("./src/utils/cleanup");
const razorpay = require("./src/config/razorpay");
const supabaseAdmin = require("./src/config/supabase");

// Clean stale downloads on startup
cleanOldDownloads(DOWNLOAD_DIR);

app.listen(PORT, () => {
  console.log(`\n  Any Video Downloader Server`);
  console.log(`  Running on http://localhost:${PORT}`);
  console.log(`  API docs: http://localhost:${PORT}/api/docs`);
  console.log(`  yt-dlp backend ready`);
  console.log(`  Razorpay: ${razorpay ? "configured" : "not configured (add RAZORPAY_KEY_ID to .env)"}`);
  console.log(`  Supabase: ${supabaseAdmin ? "configured" : "not configured (add SUPABASE_URL to .env)"}\n`);
});
