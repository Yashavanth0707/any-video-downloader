(function () {
  "use strict";

  var rangeRegex = /^bytes (\d+)-(\d+)\/(\d+)$/;

  // ===== STATE: captured URLs and downloads =====
  window.__tgActiveDownloads = {};
  // Map docId -> actual progressive URL (captured from fetch interception)
  var capturedUrls = {};
  // Map docId -> captured chunks (for cache download)
  var capturedChunks = {};

  var originalFetch = window.fetch;

  // ===== FETCH INTERCEPTION =====
  // Override fetch to capture Telegram progressive video URLs and data.
  // This is critical because <video> elements often have blob: URLs,
  // but the actual data comes from progressive/stream URLs via fetch.
  window.fetch = function () {
    var args = arguments;
    var request = args[0];
    var url = typeof request === "string" ? request : (request && request.url) || "";

    // Capture progressive video URLs
    var docMatch = url.match(/\/progressive\/document(\d+)/);
    if (docMatch) {
      var docId = docMatch[1];
      // Store the actual URL (not blob) for later download
      capturedUrls[docId] = url;

      return originalFetch.apply(this, args).then(function (response) {
        // Clone and capture the data
        var clone = response.clone();
        clone.arrayBuffer().then(function (buffer) {
          if (!capturedChunks[docId]) {
            capturedChunks[docId] = { chunks: [], totalSize: 0 };
          }
          capturedChunks[docId].chunks.push(buffer);
          capturedChunks[docId].totalSize += buffer.byteLength;
        }).catch(function () {});
        return response;
      });
    }

    // Also capture stream URLs
    var streamIdx = url.indexOf("/stream/");
    if (streamIdx !== -1) {
      try {
        var jsonStr = url.substring(streamIdx + 8).split("?")[0];
        var meta = JSON.parse(decodeURIComponent(jsonStr));
        if (meta && meta.location && meta.location.id) {
          capturedUrls["stream_" + meta.location.id] = url;
        }
      } catch (e) {}
    }

    return originalFetch.apply(this, args);
  };

  // ===== FILENAME EXTRACTION =====
  function extractFilename(url, contentType) {
    var ext = "mp4";
    if (contentType) {
      var parts = contentType.split(";")[0].split("/");
      if (parts[1]) ext = parts[1];
    }
    try {
      if (url.includes("stream/")) {
        var jsonStr = url.substring(url.indexOf("stream/") + 7).split("?")[0];
        var meta = JSON.parse(decodeURIComponent(jsonStr));
        if (meta) return meta.fileName || (meta.location ? meta.location.id + "." + ext : null);
      }
      if (url.includes("progressive/")) {
        var docPart = url.split("document").slice(1).join("");
        if (docPart) return docPart.split("?")[0] + "." + ext;
      }
    } catch (e) {}
    return "telegram_" + Date.now() + "." + ext;
  }

  // ===== SEQUENTIAL RANGE DOWNLOAD =====
  // For URLs that support Range requests - fetches chunk by chunk
  function sequentialRangeDownload(url, downloadId) {
    var chunks = [];
    var currentOffset = 0;
    var totalSize = null;
    var fileExt = "mp4";
    var filename = extractFilename(url, null);

    window.__tgActiveDownloads[downloadId] = { progress: 0, status: "downloading" };

    function fetchNext() {
      return originalFetch(url, {
        method: "GET",
        headers: { "Range": "bytes=" + currentOffset + "-" }
      }).then(function (response) {
        if (response.status !== 200 && response.status !== 206) {
          throw new Error("HTTP " + response.status);
        }

        var ct = response.headers.get("Content-Type");
        if (ct) {
          var ctExt = ct.split(";")[0].split("/")[1];
          if (ctExt) {
            fileExt = ctExt;
            filename = filename.substring(0, filename.lastIndexOf(".") + 1) + ctExt;
          }
        }

        var rangeHeader = response.headers.get("Content-Range");
        var match = rangeHeader ? rangeHeader.match(rangeRegex) : null;

        if (match) {
          var rangeStart = parseInt(match[1], 10);
          var rangeEnd = parseInt(match[2], 10);
          var fileSize = parseInt(match[3], 10);

          if (rangeStart !== currentOffset) throw new Error("Gap detected");
          if (totalSize && fileSize !== totalSize) throw new Error("Size mismatch");

          currentOffset = rangeEnd + 1;
          totalSize = fileSize;
        } else if (!totalSize) {
          // No Content-Range - response is the full file
          return response.blob().then(function (blob) {
            triggerBlobDownload(blob, filename);
            window.__tgActiveDownloads[downloadId] = { progress: 100, status: "done" };
            return { success: true, size: blob.size };
          });
        }

        var progress = totalSize ? Math.round(100 * currentOffset / totalSize) : 0;
        window.__tgActiveDownloads[downloadId] = { progress: progress, status: "downloading" };

        return response.blob();
      }).then(function (blobOrResult) {
        // If we already returned a result (full file), pass through
        if (blobOrResult && blobOrResult.success !== undefined) return blobOrResult;

        chunks.push(blobOrResult);

        if (!totalSize) throw new Error("Cannot determine file size");

        if (currentOffset < totalSize) {
          return fetchNext();
        } else {
          var finalBlob = new Blob(chunks, { type: "video/" + fileExt });
          triggerBlobDownload(finalBlob, filename);
          window.__tgActiveDownloads[downloadId] = { progress: 100, status: "done" };
          return { success: true, size: totalSize, filename: filename };
        }
      }).catch(function (err) {
        window.__tgActiveDownloads[downloadId] = { progress: 0, status: "error", error: err.message };
        return { success: false, error: err.message };
      });
    }

    return fetchNext();
  }

  // ===== PARALLEL SEGMENT DOWNLOAD =====
  // Probes for file size, then downloads 20 segments in parallel
  function parallelSegmentDownload(url, downloadId) {
    window.__tgActiveDownloads[downloadId] = { progress: 0, status: "probing" };

    return originalFetch(url, {
      headers: { "Range": "bytes=0-" }
    }).then(function (response) {
      if (!response.ok && response.status !== 206) {
        throw new Error("HTTP " + response.status);
      }

      var contentRangeStr = response.headers.get("Content-Range");
      if (!contentRangeStr) {
        // Server doesn't support Range - download as single blob
        return response.blob().then(function (blob) {
          var filename = extractFilename(url, response.headers.get("Content-Type"));
          triggerBlobDownload(blob, filename);
          window.__tgActiveDownloads[downloadId] = { progress: 100, status: "done" };
          return { success: true, size: blob.size };
        });
      }

      var totalSize = parseInt(contentRangeStr.split("/")[1], 10);
      var segmentSize = parseInt(response.headers.get("Content-Length"), 10);
      var contentType = response.headers.get("Content-Type");

      return {
        segmentCount: Math.ceil(totalSize / segmentSize),
        segmentSize: segmentSize,
        contentSize: totalSize,
        contentType: contentType
      };
    }).then(function (info) {
      // If we already got a result (no Range support), pass through
      if (info && info.success !== undefined) return info;

      window.__tgActiveDownloads[downloadId] = { progress: 0, status: "downloading" };

      var segmentFetchers = Array(info.segmentCount).fill(0)
        .map(function (_, idx) { return idx * info.segmentSize; })
        .map(function (startByte, idx) {
          var endByte = Math.min(startByte + info.segmentSize - 1, info.contentSize - 1);

          return function () {
            return originalFetch(url, {
              headers: { "Range": "bytes=" + startByte + "-" + endByte }
            }).then(function (response) {
              if (response.status === 408) {
                var err = new Error("fetch Error");
                err.cause = { index: idx, response: response };
                throw err;
              }

              var progress = Math.min(99, Math.round(endByte / info.contentSize * 100));
              window.__tgActiveDownloads[downloadId] = { progress: progress, status: "downloading" };

              return response.arrayBuffer();
            });
          };
        });

      var filename = extractFilename(url, info.contentType);

      return fetchBatchesWithRetry(segmentFetchers, 20).then(function (buffers) {
        window.__tgActiveDownloads[downloadId] = { progress: 100, status: "assembling" };
        var finalBlob = new Blob(buffers, { type: info.contentType || "application/octet-stream" });
        triggerBlobDownload(finalBlob, filename);
        window.__tgActiveDownloads[downloadId] = { progress: 100, status: "done" };
        return { success: true, size: info.contentSize, filename: filename };
      });
    }).catch(function (err) {
      window.__tgActiveDownloads[downloadId] = { progress: 0, status: "error", error: err.message };
      return { success: false, error: err.message };
    });
  }

  // ===== SIMPLE BLOB DOWNLOAD =====
  // For blob: URLs - just fetch the blob directly (no Range support)
  function simpleBlobDownload(blobUrl, downloadId) {
    window.__tgActiveDownloads[downloadId] = { progress: 0, status: "fetching" };

    return originalFetch(blobUrl).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.blob();
    }).then(function (blob) {
      var filename = "telegram_" + Date.now() + ".mp4";
      triggerBlobDownload(blob, filename);
      window.__tgActiveDownloads[downloadId] = { progress: 100, status: "done" };
      return { success: true, size: blob.size };
    }).catch(function (err) {
      window.__tgActiveDownloads[downloadId] = { progress: 0, status: "error", error: err.message };
      return { success: false, error: err.message };
    });
  }

  // ===== DOWNLOAD FROM CACHE =====
  function downloadFromCache(docId, downloadId) {
    var data = capturedChunks[docId];
    if (!data || data.chunks.length === 0) {
      return Promise.resolve({ success: false, error: "not_cached" });
    }
    var blob = new Blob(data.chunks, { type: "video/mp4" });
    var filename = "telegram_" + docId + ".mp4";
    triggerBlobDownload(blob, filename);
    window.__tgActiveDownloads[downloadId] = { progress: 100, status: "done" };
    return Promise.resolve({ success: true, size: data.totalSize });
  }

  // ===== TRIGGER BLOB DOWNLOAD =====
  function triggerBlobDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    document.body.appendChild(a);
    a.style.display = "none";
    a.href = url;
    a.download = filename;
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  // ===== BATCH FETCHER WITH RETRY =====
  function fetchBatchesWithRetry(fetchers, batchSize) {
    var results = [];
    var index = 0;

    function nextBatch() {
      if (index >= fetchers.length) return Promise.resolve(results);

      var batch = fetchers.slice(index, index + batchSize).map(function (fn) { return fn(); });

      return Promise.all(batch).then(function (batchResults) {
        results = results.concat(batchResults);
        index += batchSize;
        return nextBatch();
      }).catch(function (err) {
        if (err instanceof Error && err.message === "fetch Error") {
          var failIdx = err.cause ? err.cause.index : 0;
          index = failIdx;
          return new Promise(function (resolve) {
            setTimeout(function () { resolve(null); }, 1000);
          }).then(function () { return nextBatch(); });
        }
        throw err;
      });
    }

    return nextBatch();
  }

  // ===== LISTEN FOR DOWNLOAD EVENTS =====
  // Note: video_download events come from external callers; the popup already
  // gates via its own checkGate(), so we don't double-gate here.
  document.addEventListener("video_download", function (e) {
    if ("single" === e.detail.type) {
      var src = e.detail.video_src;
      parallelSegmentDownload(src.video_url, src.download_id || "dl_" + Date.now());
    } else if ("batch" === e.detail.type) {
      var videos = e.detail.video_src;
      for (var i = 0; i < videos.length; i++) {
        parallelSegmentDownload(videos[i].video_url, videos[i].download_id || "dl_" + Date.now());
      }
    }
  });

  // ===== EXPOSED GLOBAL FUNCTIONS =====

  // Main download function: smart routing based on URL type
  window.__tgDownloadVideo = function (videoUrl, downloadId) {
    downloadId = downloadId || "dl_" + Date.now();

    // Blob URL -> try to find real progressive URL from cache, else fetch blob directly
    if (videoUrl && videoUrl.startsWith("blob:")) {
      // Check if we have a captured progressive URL for any doc
      var keys = Object.keys(capturedUrls);
      if (keys.length > 0) {
        // Try downloading from the most recently captured URL
        var lastKey = keys[keys.length - 1];
        var realUrl = capturedUrls[lastKey];
        // First try cached chunks
        if (capturedChunks[lastKey] && capturedChunks[lastKey].totalSize > 0) {
          return downloadFromCache(lastKey, downloadId);
        }
        // Try parallel download from the real URL
        return parallelSegmentDownload(realUrl, downloadId);
      }
      // No captured URL - try fetching blob directly
      return simpleBlobDownload(videoUrl, downloadId);
    }

    // Progressive URL -> parallel segment download
    if (videoUrl && videoUrl.includes("/progressive/")) {
      return parallelSegmentDownload(videoUrl, downloadId);
    }

    // Stream URL -> parallel segment download
    if (videoUrl && videoUrl.includes("/stream/")) {
      return parallelSegmentDownload(videoUrl, downloadId);
    }

    // Other URL -> try parallel, fallback to sequential
    return parallelSegmentDownload(videoUrl, downloadId);
  };

  // Download using a specific doc ID from captured URLs
  window.__tgDownloadByDocId = function (docId, downloadId) {
    downloadId = downloadId || "dl_" + Date.now();

    // Try cache first
    if (capturedChunks[docId] && capturedChunks[docId].totalSize > 0) {
      return downloadFromCache(docId, downloadId);
    }
    // Try captured URL
    if (capturedUrls[docId]) {
      return parallelSegmentDownload(capturedUrls[docId], downloadId);
    }

    window.__tgActiveDownloads[downloadId] = { progress: 0, status: "error", error: "No URL found for doc " + docId };
    return Promise.resolve({ success: false, error: "No captured URL for document " + docId });
  };

  // Get download progress
  window.__tgGetProgress = function (downloadId) {
    return window.__tgActiveDownloads[downloadId] || null;
  };

  // Get all captured progressive URLs
  window.__tgGetCapturedUrls = function () {
    return JSON.parse(JSON.stringify(capturedUrls));
  };

  // Get cached chunks info
  window.__tgGetCachedInfo = function () {
    var result = {};
    for (var id in capturedChunks) {
      result[id] = { size: capturedChunks[id].totalSize, chunks: capturedChunks[id].chunks.length };
    }
    return result;
  };

  // Get all video elements on page
  window.__tgGetAllVideos = function () {
    var results = [];
    var allVideos = document.querySelectorAll("video");
    for (var i = 0; i < allVideos.length; i++) {
      var v = allVideos[i];
      var src = v.currentSrc || v.src || "";
      if (!src) continue;

      var type = "direct";
      var docId = null;
      var streamFileName = null;

      if (src.startsWith("blob:")) {
        type = "blob";
      } else if (src.includes("/progressive/")) {
        type = "progressive";
        var m = src.match(/document(\d+)/);
        if (m) docId = m[1];
      } else if (src.includes("/stream/")) {
        type = "stream";
        try {
          var jsonStr = src.substring(src.indexOf("stream/") + 7).split("?")[0];
          var meta = JSON.parse(decodeURIComponent(jsonStr));
          streamFileName = meta ? meta.fileName : null;
        } catch (e) {}
      }

      var capturedUrl = null;
      if (docId && capturedUrls[docId]) {
        capturedUrl = capturedUrls[docId];
      }

      results.push({
        index: i,
        url: src,
        type: type,
        docId: docId,
        streamFileName: streamFileName,
        capturedUrl: capturedUrl,
        hasCachedData: docId ? !!(capturedChunks[docId] && capturedChunks[docId].totalSize > 0) : false,
        width: v.videoWidth || 0,
        height: v.videoHeight || 0,
        duration: v.duration || 0,
        paused: v.paused
      });
    }
    return results;
  };

  // ===== INLINE DOWNLOAD BUTTONS ON TELEGRAM MESSAGES =====
  (function setupInlineButtons() {
    var isKVersion = window.location.href.indexOf("/k") !== -1;

    // DOM selectors per version
    var bubbleClass = isKVersion ? "bubble-content-wrapper" : "message-content-wrapper";
    var videoSelector = isKVersion ? "video.media-video" : "video.full-media";
    // Inject styles
    function injectStyles() {
      var style = document.createElement("style");
      style.textContent =
        ".avd-dl-wrap{max-width:420px;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;padding:4px 0}" +
        ".avd-dl-btn{color:#fff;background:linear-gradient(135deg,#3b82f6,#2563eb);padding:5px 14px;border-radius:8px;border:none;cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap;display:inline-flex;align-items:center;gap:5px}" +
        ".avd-dl-btn:hover{opacity:.85}" +
        ".avd-dl-btn:disabled{opacity:.5;cursor:not-allowed}" +
        ".avd-dl-btn .avd-icon{font-size:14px}" +
        ".avd-dl-btn.avd-blocked{background:linear-gradient(135deg,#f59e0b,#d97706);cursor:pointer;opacity:1}" +
        ".avd-dl-btn.avd-blocked:hover{opacity:.85}" +
        ".avd-dl-progress{font-size:10px;color:#999;text-align:center;margin-top:2px}" +
        ".avd-limit-msg{font-size:10px;color:#f59e0b;text-align:center;width:100%;margin-top:2px}";
      document.head.appendChild(style);
    }

    // ===== DOWNLOAD GATE — ask content script (isolated world) via postMessage =====
    var _gateCallbacks = {};

    window.addEventListener("message", function (event) {
      if (event.source !== window) return;
      if (event.data && event.data.type === "AVD_GATE_RESULT" && event.data.requestId) {
        var cb = _gateCallbacks[event.data.requestId];
        if (cb) {
          delete _gateCallbacks[event.data.requestId];
          cb({ allowed: event.data.allowed, remaining: event.data.remaining });
        }
      }
    });

    function checkGate() {
      return new Promise(function (resolve) {
        var requestId = "gate_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
        var timeout = setTimeout(function () {
          delete _gateCallbacks[requestId];
          resolve({ allowed: true, remaining: 999 }); // allow on timeout
        }, 3000);

        _gateCallbacks[requestId] = function (result) {
          clearTimeout(timeout);
          resolve(result);
        };

        window.postMessage({ type: "AVD_CHECK_GATE", requestId: requestId }, "*");
      });
    }

    function recordDownload(url) {
      window.postMessage({ type: "AVD_RECORD_DOWNLOAD", url: url || "", title: "telegram_video" }, "*");
    }

    function openOptionsPage() {
      window.postMessage({ type: "AVD_OPEN_OPTIONS" }, "*");
    }

    function showLimitReached(btn, wrap, originalLabel) {
      btn.className = "avd-dl-btn avd-blocked";
      btn.innerHTML = '\u26A0 LIMIT REACHED';
      btn.disabled = false;

      // Remove existing limit message if any
      var existing = wrap.querySelector(".avd-limit-msg");
      if (!existing) {
        var msg = document.createElement("div");
        msg.className = "avd-limit-msg";
        msg.textContent = "Free downloads used up — Upgrade to Pro";
        msg.style.cursor = "pointer";
        msg.addEventListener("click", function (e) {
          e.stopPropagation();
          e.preventDefault();
          openOptionsPage();
        });
        wrap.appendChild(msg);
      }

      btn.addEventListener("click", function handler(e) {
        e.stopPropagation();
        e.preventDefault();
        openOptionsPage();
        btn.removeEventListener("click", handler);
      }, { once: true });

      setTimeout(function () {
        btn.className = "avd-dl-btn";
        setBtn(btn, originalLabel);
        // Remove limit message after reset
        var limitMsg = wrap.querySelector(".avd-limit-msg");
        if (limitMsg) limitMsg.remove();
      }, 5000);
    }

    // Start download and show progress on button
    var ICON = '<span class="avd-icon">\u2B07</span> ';

    function setBtn(btn, text) { btn.innerHTML = ICON + text; }
    function setBtnNoIcon(btn, text) { btn.textContent = text; }

    function startDownload(src, btn, originalLabel) {
      var downloadId = "dl_" + Date.now();
      setBtnNoIcon(btn, "DOWNLOADING...");
      btn.disabled = true;

      window.__tgDownloadVideo(src, downloadId);

      var poll = setInterval(function () {
        var prog = window.__tgGetProgress(downloadId);
        if (!prog) return;

        if (prog.status === "done") {
          clearInterval(poll);
          recordDownload(src);
          setBtn(btn, "DONE \u2713");
          btn.disabled = false;
          setTimeout(function () { setBtn(btn, originalLabel); }, 3000);
        } else if (prog.status === "error") {
          clearInterval(poll);
          setBtnNoIcon(btn, "FAILED");
          btn.disabled = false;
          setTimeout(function () { setBtn(btn, originalLabel); }, 3000);
        } else {
          var pct = prog.progress || 0;
          var status = prog.status === "probing" ? "Probing..." :
            prog.status === "assembling" ? "Assembling..." : pct + "%";
          setBtnNoIcon(btn, status);
        }
      }, 500);
    }

    // Create a DOWNLOAD button for a single video
    function createDownloadBtn(videoEl, wrap) {
      var btn = document.createElement("button");
      btn.className = "avd-dl-btn";
      btn.innerHTML = '<span class="avd-icon">\u2B07</span> DOWNLOAD';

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        e.preventDefault();

        var src = videoEl.currentSrc || videoEl.src || "";
        if (!src) {
          setBtnNoIcon(btn, "NO URL");
          setTimeout(function () { setBtn(btn, "DOWNLOAD"); }, 2000);
          return;
        }

        setBtnNoIcon(btn, "CHECKING...");
        btn.disabled = true;
        checkGate().then(function (gate) {
          if (!gate.allowed) {
            showLimitReached(btn, wrap, "DOWNLOAD");
            return;
          }
          startDownload(src, btn, "DOWNLOAD");
        });
      });

      return btn;
    }

    // Wait for media viewer to appear and have a video with src
    function waitForMediaViewer(timeout) {
      return new Promise(function (resolve) {
        var elapsed = 0;
        var interval = setInterval(function () {
          elapsed += 300;
          // K-version: .media-viewer-movers video, A-version: .media-viewer video
          var viewer = document.querySelector(".media-viewer-whole") ||
            document.querySelector(".media-viewer");
          if (viewer) {
            var v = viewer.querySelector("video");
            var src = v ? (v.currentSrc || v.src || "") : "";
            if (src) {
              clearInterval(interval);
              resolve(src);
              return;
            }
          }
          if (elapsed >= timeout) {
            clearInterval(interval);
            resolve("");
          }
        }, 300);
      });
    }

    // Close the media viewer
    function closeMediaViewer() {
      // K-version close button
      var closeBtn = document.querySelector(".media-viewer-whole .btn-icon.media-viewer-close");
      if (!closeBtn) {
        // Try generic close buttons in media viewer
        var btns = document.querySelectorAll(".media-viewer-whole .media-viewer-buttons .btn-icon");
        // Last button is typically close
        if (btns.length > 0) closeBtn = btns[btns.length - 1];
      }
      if (!closeBtn) {
        // A-version
        closeBtn = document.querySelector(".media-viewer .Button.closer") ||
          document.querySelector(".media-viewer [aria-label='Close']");
      }
      if (closeBtn) {
        closeBtn.click();
      } else {
        // Fallback: press Escape
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
      }
    }

    // Create a FORCE DOWNLOAD button
    // Opens media viewer -> grabs video URL -> closes viewer -> downloads
    function createForceBtn(bubble, wrap) {
      var btn = document.createElement("button");
      btn.className = "avd-dl-btn";
      btn.innerHTML = '<span class="avd-icon">\u2B07</span> FORCE DOWNLOAD';

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        e.preventDefault();

        setBtnNoIcon(btn, "CHECKING...");
        btn.disabled = true;

        checkGate().then(function (gate) {
          if (!gate.allowed) {
            showLimitReached(btn, wrap, "FORCE DOWNLOAD");
            return;
          }

          setBtnNoIcon(btn, "OPENING...");

          // Click the video thumbnail/media to open media viewer
          var clickTarget = bubble.querySelector(videoSelector) ||
            bubble.querySelector("video") ||
            bubble.querySelector(".media-video") ||
            bubble.querySelector(".full-media") ||
            bubble.querySelector(".media-photo") ||
            bubble.querySelector(".thumbnail");

          if (!clickTarget) {
            setBtnNoIcon(btn, "NO VIDEO");
            btn.disabled = false;
            setTimeout(function () { setBtn(btn, "FORCE DOWNLOAD"); }, 2000);
            return;
          }

          clickTarget.click();

          // Wait for media viewer to open and load the video
          waitForMediaViewer(5000).then(function (src) {
            if (!src) {
              closeMediaViewer();
              setBtnNoIcon(btn, "NO URL");
              btn.disabled = false;
              setTimeout(function () { setBtn(btn, "FORCE DOWNLOAD"); }, 2000);
              return;
            }

            // Start download first, then close the media viewer
            startDownload(src, btn, "FORCE DOWNLOAD");
            setTimeout(closeMediaViewer, 500);
          });
        });
      });

      return btn;
    }

    // Scan all message bubbles and inject buttons where needed
    function scanAndInject() {
      var bubbles = document.getElementsByClassName(bubbleClass);

      for (var i = 0; i < bubbles.length; i++) {
        var bubble = bubbles[i];

        // Skip if already has our button
        if (bubble.querySelector(".avd-dl-btn")) continue;

        // Find video-related elements
        var videos = bubble.querySelectorAll(videoSelector);
        var anyVideo = bubble.querySelectorAll("video");
        var videoTimes = bubble.getElementsByClassName("video-time");

        // Does this bubble have video content?
        var hasVideo = videos.length > 0 || anyVideo.length > 0 || videoTimes.length > 0;
        if (!hasVideo) continue;

        var wrap = document.createElement("div");
        wrap.className = "avd-dl-wrap";

        if (anyVideo.length === 1) {
          // Single video - DOWNLOAD button
          wrap.appendChild(createDownloadBtn(anyVideo[0], wrap));
        } else if (anyVideo.length > 1) {
          // Multiple videos - FORCE DOWNLOAD
          wrap.appendChild(createForceBtn(bubble, wrap));
        } else if (videoTimes.length > 0 && anyVideo.length === 0) {
          // Has video-time indicator but video not yet loaded - FORCE DOWNLOAD
          wrap.appendChild(createForceBtn(bubble, wrap));
        }

        bubble.appendChild(wrap);
      }
    }

    // Wait for DOM ready, then start scanning
    function waitAndStart() {
      if (document.body && document.head) {
        injectStyles();
        // Initial delay for Telegram app to load
        setTimeout(function () {
          scanAndInject();
          setInterval(scanAndInject, 3000);
        }, 2000);
      } else {
        setTimeout(waitAndStart, 500);
      }
    }

    waitAndStart();
  })();
})();
