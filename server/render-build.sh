#!/usr/bin/env bash
# Render build script — installs yt-dlp, ffmpeg, and Node dependencies

set -e

echo "==> Installing ffmpeg..."
apt-get update && apt-get install -y ffmpeg

echo "==> Installing yt-dlp..."
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
chmod a+rx /usr/local/bin/yt-dlp

echo "==> Installing Node dependencies..."
npm install

echo "==> Verifying installations..."
yt-dlp --version
ffmpeg -version | head -1

echo "==> Build complete!"
