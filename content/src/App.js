/* ===== Any Video Downloader - Content Script ===== */
/* global chrome */
import { canDownload, recordDownload } from "@shared/downloadGate";

(function () {
  function scanVideos() {
    const videos = [];
    const isTelegram = window.location.hostname.includes('web.telegram.org');
    const videoElements = document.querySelectorAll('video');

    videoElements.forEach((video, index) => {
      const src = video.currentSrc || video.src || '';

      let sourceSrc = '';
      const sources = video.querySelectorAll('source');
      for (const s of sources) {
        if (s.src) { sourceSrc = s.src; break; }
      }

      const finalSrc = src || sourceSrc;
      if (!finalSrc) return;

      // Don't filter by size on Telegram - show ALL videos
      if (!isTelegram) {
        const rect = video.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) return;
      }

      let thumbnail = '';
      try {
        if (video.readyState >= 2 && video.videoWidth > 0) {
          const canvas = document.createElement('canvas');
          canvas.width = 192;
          canvas.height = 108;
          canvas.getContext('2d').drawImage(video, 0, 0, 192, 108);
          thumbnail = canvas.toDataURL('image/jpeg', 0.6);
          if (thumbnail.length < 500) thumbnail = '';
        }
      } catch (e) {
        thumbnail = '';
      }

      const isBlob = finalSrc.startsWith('blob:');

      let telegramDocId = null;
      let telegramType = null;
      let streamFileName = null;

      const docMatch = finalSrc.match(/progressive\/document(\d+)/);
      if (docMatch) {
        telegramDocId = docMatch[1];
        telegramType = 'progressive';
      }

      const streamIdx = finalSrc.indexOf('/stream/');
      if (streamIdx !== -1) {
        telegramType = 'stream';
        try {
          const encoded = finalSrc.substring(streamIdx + 8);
          const json = JSON.parse(decodeURIComponent(encoded));
          streamFileName = json.fileName || null;
        } catch (e) {}
      }

      // On Telegram, ALL videos are type "telegram" (blob, progressive, stream, etc.)
      let type = 'direct';
      if (isTelegram) {
        type = 'telegram';
      } else if (isBlob) {
        type = 'blob';
      }

      videos.push({
        index,
        src: finalSrc,
        isBlob,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        duration: video.duration || 0,
        thumbnail,
        type,
        pageUrl: window.location.href,
        telegramDocId,
        telegramType,
        streamFileName,
        paused: video.paused,
      });
    });

    return videos;
  }

  // Listen for popup messages
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === 'SCAN_VIDEOS') {
      sendResponse({ videos: scanVideos() });
      return true;
    }
    return false;
  });

  // ===== Download Gate Bridge (isolated world <-> MAIN world) =====
  // The telegram-interceptor runs in MAIN world and can't access chrome APIs.
  // It posts messages here; we check the gate and reply back.
  window.addEventListener("message", async (event) => {
    if (event.source !== window) return;

    if (event.data?.type === "AVD_CHECK_GATE") {
      try {
        const gate = await canDownload();
        window.postMessage({
          type: "AVD_GATE_RESULT",
          requestId: event.data.requestId,
          allowed: gate.allowed,
          remaining: gate.remaining,
        }, "*");
      } catch {
        // On error, allow (don't block due to network issues)
        window.postMessage({
          type: "AVD_GATE_RESULT",
          requestId: event.data.requestId,
          allowed: true,
          remaining: 999,
        }, "*");
      }
    }

    if (event.data?.type === "AVD_RECORD_DOWNLOAD") {
      try {
        await recordDownload(event.data.url || "", event.data.title || "telegram_video");
      } catch {}
    }

    if (event.data?.type === "AVD_OPEN_OPTIONS") {
      try {
        chrome.runtime.openOptionsPage();
      } catch {
        try {
          chrome.runtime.sendMessage({ action: "OPEN_OPTIONS" });
        } catch {}
      }
    }
  });
})();

// eslint-disable-next-line
export default function App() { return null; }
