#!/usr/bin/env bash
# Render build script — installs yt-dlp, ffmpeg, and Node dependencies
# Render has a read-only filesystem, so we download binaries to a local ./bin folder

set -e

BIN_DIR="$(pwd)/bin"
mkdir -p "$BIN_DIR"

echo "==> Installing yt-dlp to $BIN_DIR..."
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o "$BIN_DIR/yt-dlp"
chmod a+rx "$BIN_DIR/yt-dlp"

echo "==> Installing ffmpeg to $BIN_DIR..."
curl -L https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz -o /tmp/ffmpeg.tar.xz
tar -xf /tmp/ffmpeg.tar.xz -C /tmp
cp /tmp/ffmpeg-*-amd64-static/ffmpeg "$BIN_DIR/ffmpeg"
cp /tmp/ffmpeg-*-amd64-static/ffprobe "$BIN_DIR/ffprobe"
chmod a+rx "$BIN_DIR/ffmpeg" "$BIN_DIR/ffprobe"
rm -rf /tmp/ffmpeg*

echo "==> Installing Node dependencies..."
npm install

echo "==> Verifying installations..."
"$BIN_DIR/yt-dlp" --version
"$BIN_DIR/ffmpeg" -version | head -1

echo "==> Build complete!"
