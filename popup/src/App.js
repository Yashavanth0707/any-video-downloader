/* global chrome */
import React, { useState, useEffect, useRef, useCallback } from "react";
import styled, { css } from "styled-components";

const API = "http://localhost:3847";

function App() {
  const [tab, setTab] = useState(null);
  const [serverOk, setServerOk] = useState(null);
  const [loading, setLoading] = useState(false);
  const [videoInfo, setVideoInfo] = useState(null);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [downloading, setDownloading] = useState({});
  const [domVideos, setDomVideos] = useState([]);
  const [dlProgress, setDlProgress] = useState({});
  const [ytdlpFailed, setYtdlpFailed] = useState(false);
  const progressPollRef = useRef(null);

  const isTelegram = tab?.url?.includes("web.telegram.org");

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { init(); return () => clearInterval(progressPollRef.current); }, []);

  async function init() {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    setTab(activeTab);

    let server = false;
    try {
      const r = await fetch(API + "/api/health", { signal: AbortSignal.timeout(3000) });
      server = r.ok;
    } catch {}
    setServerOk(server);

    if (server && activeTab?.url && !activeTab.url.includes("web.telegram.org")) {
      fetchInfo(activeTab.url);
    }

    if (activeTab?.id) {
      try {
        const resp = await chrome.tabs.sendMessage(activeTab.id, { action: "SCAN_VIDEOS" });
        setDomVideos(resp?.videos || []);
      } catch { /* content script not loaded */ }
    }
  }

  async function fetchInfo(pageUrl) {
    setLoading(true);
    setError("");
    setVideoInfo(null);
    setYtdlpFailed(false);

    try {
      const r = await fetch(API + "/api/info?url=" + encodeURIComponent(pageUrl));
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || "Server error");
      }
      const info = await r.json();
      setVideoInfo(info);
    } catch (err) {
      // yt-dlp doesn't support this site — silently fall back to direct download
      setYtdlpFailed(true);
    }

    setLoading(false);
  }

  function handleDownloadYtdlp(formatId, label) {
    if (!tab?.url) return;
    setDownloading((p) => ({ ...p, [formatId]: true }));
    setError("");
    setSuccessMsg("");

    const title = videoInfo?.title || "video";
    const downloadUrl =
      API + "/api/download?url=" + encodeURIComponent(tab.url) +
      "&format=" + encodeURIComponent(formatId) +
      "&title=" + encodeURIComponent(title);

    chrome.downloads.download({ url: downloadUrl }, () => {
      if (chrome.runtime.lastError) {
        setError("Download failed: " + chrome.runtime.lastError.message);
      } else {
        setSuccessMsg("Downloading " + label);
      }
      setDownloading((p) => ({ ...p, [formatId]: false }));
    });
  }

  const pollProgress = useCallback((key, downloadId) => {
    if (progressPollRef.current) clearInterval(progressPollRef.current);
    progressPollRef.current = setInterval(async () => {
      try {
        const r = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: "MAIN",
          func: (dlId) => typeof window.__tgGetProgress === "function" ? window.__tgGetProgress(dlId) : null,
          args: [downloadId],
        });
        const prog = r?.[0]?.result;
        if (prog) {
          setDlProgress((p) => ({ ...p, [key]: prog }));
          if (prog.status === "done" || prog.status === "error") {
            clearInterval(progressPollRef.current);
            progressPollRef.current = null;
            if (prog.status === "done") {
              setSuccessMsg("Download complete!");
              setDownloading((p) => ({ ...p, [key]: false }));
            } else {
              setError("Download failed: " + prog.error);
              setDownloading((p) => ({ ...p, [key]: false }));
            }
          }
        }
      } catch {}
    }, 500);
  }, [tab]);

  async function handleDownloadTelegram(video, key) {
    setDownloading((p) => ({ ...p, [key]: true }));
    setError("");
    setSuccessMsg("");

    try {
      const downloadId = "dl_" + Date.now();
      setDlProgress((p) => ({ ...p, [key]: { progress: 0, status: "starting" } }));

      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: (videoUrl, dlId) => {
          if (typeof window.__tgDownloadVideo === "function") {
            window.__tgDownloadVideo(videoUrl, dlId);
            return { started: true };
          }
          return { started: false, error: "Interceptor not loaded. Refresh the Telegram page." };
        },
        args: [video.src, downloadId],
      }).then((results) => {
        const r = results?.[0]?.result;
        if (r && !r.started) {
          setError(r.error || "Could not start download");
          setDownloading((p) => ({ ...p, [key]: false }));
          return;
        }
        pollProgress(key, downloadId);
      }).catch((err) => {
        setError("Failed to start download: " + err.message);
        setDownloading((p) => ({ ...p, [key]: false }));
      });
    } catch (err) {
      setError("Download failed: " + err.message);
      setDownloading((p) => ({ ...p, [key]: false }));
    }
  }

  async function handleDownloadDom(video, key) {
    if (video.type === "telegram") {
      return handleDownloadTelegram(video, key);
    }

    setDownloading((p) => ({ ...p, [key]: true }));
    setError("");
    setSuccessMsg("");

    try {
      const filename = "video_" + Date.now() + guessExt(video.src);

      const r1 = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: (videoUrl, fname) => {
          return fetch(videoUrl)
            .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
            .then(function (blob) {
              var url = URL.createObjectURL(blob);
              var a = document.createElement("a");
              a.href = url; a.download = fname; a.style.display = "none";
              document.body.appendChild(a); a.click(); document.body.removeChild(a);
              setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
              return { success: true };
            })
            .catch(function (e) { return { success: false, error: e.message }; });
        },
        args: [video.src, filename],
      });

      if (r1?.[0]?.result?.success) {
        setSuccessMsg("Download started!");
        setDownloading((p) => ({ ...p, [key]: false }));
        return;
      }

      if (serverOk) {
        let cookieStr = "";
        try {
          const urlObj = new URL(video.src);
          const cookies = await chrome.cookies.getAll({ url: urlObj.origin });
          cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
        } catch {}

        const r2 = await fetch(API + "/api/prepare-download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: video.src, cookies: cookieStr, filename }),
        });
        const data = await r2.json();
        if (data.token) {
          chrome.downloads.download({ url: API + "/api/fetch/" + data.token, filename });
          setSuccessMsg("Download started!");
          setDownloading((p) => ({ ...p, [key]: false }));
          return;
        }
      }

      chrome.downloads.download({ url: video.src, filename }, () => {
        if (chrome.runtime.lastError) {
          setError("Download failed: " + chrome.runtime.lastError.message);
        } else {
          setSuccessMsg("Download started!");
        }
      });
    } catch (err) {
      setError("Download failed: " + err.message);
    }

    setDownloading((p) => ({ ...p, [key]: false }));
  }

  function guessExt(url) {
    if (!url) return ".mp4";
    const l = url.toLowerCase();
    if (l.includes(".webm")) return ".webm";
    if (l.includes(".mkv")) return ".mkv";
    if (l.includes(".mov")) return ".mov";
    return ".mp4";
  }

  function formatBytes(bytes) {
    if (!bytes) return "";
    if (bytes < 1048576) return (bytes / 1024).toFixed(0) + " KB";
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + " MB";
    return (bytes / 1073741824).toFixed(2) + " GB";
  }

  function fmtDur(s) {
    if (!s || !isFinite(s)) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    if (h) return h + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    return m + ":" + String(sec).padStart(2, "0");
  }

  function getQuickOptions() {
    if (!videoInfo) return [];
    const opts = [];
    if (videoInfo.videoOnly?.length > 0 && videoInfo.audioOnly?.length > 0) {
      const bestV = [...videoInfo.videoOnly].sort((a, b) => (b.height || 0) - (a.height || 0))[0];
      const bestA = [...videoInfo.audioOnly].sort((a, b) => (b.filesize || 0) - (a.filesize || 0))[0];
      if (bestV && bestA) {
        opts.push({
          id: bestV.format_id + "+" + bestA.format_id,
          label: "Best Quality (" + bestV.height + "p merged)",
          size: (bestV.filesize || 0) + (bestA.filesize || 0),
          badge: "HD", badgeColor: "#f43f5e",
        });
      }
    }
    if (videoInfo.combined?.length > 0) {
      const sorted = [...videoInfo.combined].sort((a, b) => (b.height || 0) - (a.height || 0));
      const seen = new Set();
      for (const f of sorted) {
        if (f.height && !seen.has(f.height)) {
          seen.add(f.height);
          opts.push({
            id: f.format_id,
            label: f.height + "p " + f.ext + (seen.size === 1 ? " (best combined)" : ""),
            size: f.filesize,
          });
        }
      }
    }
    if (videoInfo.audioOnly?.length > 0) {
      const bestAudio = [...videoInfo.audioOnly].sort((a, b) => (b.filesize || 0) - (a.filesize || 0))[0];
      if (bestAudio) {
        opts.push({
          id: bestAudio.format_id,
          label: "Audio Only (" + bestAudio.ext + ")",
          size: bestAudio.filesize,
          badge: "AUDIO", badgeColor: "#a855f7",
        });
      }
    }
    return opts;
  }

  function getProgressBar(key) {
    const prog = dlProgress[key];
    if (!prog || prog.status === "done" || prog.status === "error") return null;
    const pct = prog.progress || 0;
    const statusText = prog.status === "probing" ? "Probing..." :
      prog.status === "assembling" ? "Assembling..." :
      prog.status === "fetching" ? "Fetching..." :
      pct + "%";
    return (
      <ProgressWrap>
        <ProgressBar style={{ width: pct + "%" }} />
        <ProgressText>{statusText}</ProgressText>
      </ProgressWrap>
    );
  }

  const options = getQuickOptions();

  return (
    <Container>
      <Header>
        <HeaderIcon>&#9655;</HeaderIcon>
        <div>
          <Title>Any Video Downloader</Title>
          <Subtitle>Download video from multiple sites</Subtitle>
        </div>
      </Header>

      {serverOk === false && !isTelegram && !domVideos.length && (
        <ServerError>
          Server not running. Start it with:
          <CodeBlock>cd server && npm start</CodeBlock>
        </ServerError>
      )}

      {error && <ErrorBox>{error}</ErrorBox>}
      {successMsg && <SuccessBox>{successMsg}</SuccessBox>}

      {loading && (
        <LoadingBox>
          <LoadingDots>Fetching video info...</LoadingDots>
        </LoadingBox>
      )}

      {videoInfo && (
        <VideoSection>
          <VideoMeta>
            {videoInfo.thumbnail && <VideoThumb src={videoInfo.thumbnail} alt="" />}
            <MetaText>
              <VideoTitle>{videoInfo.title}</VideoTitle>
              <VideoSub>
                {videoInfo.uploader && <span>{videoInfo.uploader}</span>}
                {videoInfo.duration ? <span> &middot; {fmtDur(videoInfo.duration)}</span> : null}
              </VideoSub>
            </MetaText>
          </VideoMeta>
          <FormatList>
            {options.map((opt) => (
              <FormatRow key={opt.id}>
                <FormatInfo>
                  <FormatLabel>
                    {opt.badge && <Badge $color={opt.badgeColor || "#3b82f6"}>{opt.badge}</Badge>}
                    {opt.label}
                  </FormatLabel>
                  {opt.size ? <FormatSize>{formatBytes(opt.size)}</FormatSize> : null}
                </FormatInfo>
                <DlBtn
                  onClick={() => handleDownloadYtdlp(opt.id, opt.label)}
                  disabled={downloading[opt.id]}
                  $off={downloading[opt.id]}
                >
                  {downloading[opt.id] ? "..." : "\u2B07"}
                </DlBtn>
              </FormatRow>
            ))}
          </FormatList>
        </VideoSection>
      )}

      {!loading && !videoInfo && domVideos.length === 0 && (
        <EmptyMsg>
          {isTelegram
            ? "No video playing. Open a chat with a video and play it first."
            : "No downloadable video found on this page."}
        </EmptyMsg>
      )}

      {domVideos.length > 0 && (
        <DomSection>
          <DomHeader>
            {isTelegram ? "Telegram Videos" : ytdlpFailed ? "Direct Download" : "Page Videos"} ({domVideos.length})
          </DomHeader>
          {domVideos.map((v, i) => {
            const key = "dom_" + i;
            const isTgVideo = v.type === "telegram";
            return (
              <DomCard key={key}>
                <DomInfo>
                  {v.thumbnail ? (
                    <DomThumb src={v.thumbnail} alt="" />
                  ) : (
                    <DomThumbPh>&#9655;</DomThumbPh>
                  )}
                  <div>
                    <DomRes>
                      {v.width && v.height ? v.width + "x" + v.height : "Video"}
                    </DomRes>
                    <DomType>
                      {isTgVideo ? (
                        <TgLabel>
                          Telegram{v.telegramType === "stream" ? " (stream)" : ""}
                        </TgLabel>
                      ) : v.isBlob ? "Blob" : "Direct"}
                      {v.duration ? " \u00B7 " + fmtDur(v.duration) : ""}
                    </DomType>
                  </div>
                </DomInfo>
                <DomActions>
                  <DlBtn
                    onClick={() => handleDownloadDom(v, key)}
                    disabled={downloading[key]}
                    $off={downloading[key]}
                    $telegram={isTgVideo}
                  >
                    {downloading[key] ? "..." : "\u2B07"}
                  </DlBtn>
                  {getProgressBar(key)}
                </DomActions>
              </DomCard>
            );
          })}
        </DomSection>
      )}

      <Footer>Download video from multiple sites</Footer>
    </Container>
  );
}

// ===== Styled Components =====

const Container = styled.div`
  width: 400px;
  min-height: 200px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background-color: #0f172a;
  color: #e2e8f0;
  display: flex;
  flex-direction: column;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px 10px;
  background: linear-gradient(135deg, #1e293b, #0f172a);
  border-bottom: 1px solid #1e293b;
`;

const HeaderIcon = styled.div`
  font-size: 26px;
  color: #f43f5e;
  line-height: 1;
`;

const Title = styled.div`
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
`;

const Subtitle = styled.div`
  font-size: 10px;
  color: #64748b;
  margin-top: 1px;
`;

const ServerError = styled.div`
  margin: 10px 14px 0;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  background-color: #7f1d1d33;
  color: #fca5a5;
  border: 1px solid #7f1d1d;
  line-height: 1.5;
`;

const CodeBlock = styled.div`
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 4px;
  background-color: #0f172a;
  font-family: monospace;
  font-size: 11px;
  color: #86efac;
`;

const ErrorBox = styled.div`
  margin: 8px 14px 0;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  background-color: #7f1d1d33;
  color: #fca5a5;
  border: 1px solid #7f1d1d;
  word-break: break-word;
`;

const SuccessBox = styled.div`
  margin: 8px 14px 0;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  background-color: #14532d33;
  color: #86efac;
  border: 1px solid #14532d;
`;

const LoadingBox = styled.div`
  padding: 30px 14px;
  text-align: center;
`;

const LoadingDots = styled.div`
  font-size: 13px;
  color: #94a3b8;
`;

const VideoSection = styled.div`
  padding: 10px 14px 6px;
`;

const VideoMeta = styled.div`
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
  background-color: #1e293b;
  border-radius: 10px;
  padding: 10px;
  border: 1px solid #334155;
`;

const VideoThumb = styled.img`
  width: 120px;
  height: 68px;
  border-radius: 6px;
  object-fit: cover;
  background-color: #334155;
  flex-shrink: 0;
`;

const MetaText = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
`;

const VideoTitle = styled.div`
  font-size: 13px;
  font-weight: 600;
  color: #f1f5f9;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
`;

const VideoSub = styled.div`
  font-size: 11px;
  color: #64748b;
  margin-top: 4px;
`;

const FormatList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 280px;
  overflow-y: auto;
`;

const FormatRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 8px;
  background-color: #1e293b;
  border: 1px solid #334155;
`;

const FormatInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const FormatLabel = styled.div`
  font-size: 12px;
  font-weight: 500;
  color: #e2e8f0;
  display: flex;
  align-items: center;
  gap: 6px;
`;

const FormatSize = styled.div`
  font-size: 10px;
  color: #64748b;
  margin-top: 2px;
`;

const Badge = styled.span`
  display: inline-block;
  font-size: 9px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 3px;
  color: #fff;
  letter-spacing: 0.04em;
  background-color: ${(p) => p.$color};
`;

const DlBtn = styled.button`
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-left: 8px;

  ${(p) => p.$telegram && css`
    background: linear-gradient(135deg, #0088cc, #0066aa);
  `}

  ${(p) => p.$off && css`
    opacity: 0.5;
    cursor: not-allowed;
    background: #334155;
  `}
`;

const EmptyMsg = styled.div`
  padding: 30px 14px;
  text-align: center;
  font-size: 13px;
  color: #475569;
`;

const DomSection = styled.div`
  margin: 4px 14px 0;
  border-top: 1px solid #1e293b;
  padding-top: 8px;
`;

const DomHeader = styled.div`
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  padding: 4px 0 6px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
`;

const DomCard = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  border-radius: 6px;
  margin-top: 4px;
  background-color: #1e293b;
  border: 1px solid #334155;
`;

const DomInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const DomThumb = styled.img`
  width: 48px;
  height: 27px;
  border-radius: 4px;
  object-fit: cover;
`;

const DomThumbPh = styled.div`
  width: 48px;
  height: 27px;
  border-radius: 4px;
  background-color: #334155;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: #64748b;
`;

const DomRes = styled.div`
  font-size: 12px;
  font-weight: 600;
  color: #e2e8f0;
`;

const DomType = styled.div`
  font-size: 10px;
  color: #64748b;
`;

const TgLabel = styled.span`
  color: #38bdf8;
`;

const DomActions = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
`;

const ProgressWrap = styled.div`
  width: 80px;
  height: 6px;
  background-color: #334155;
  border-radius: 3px;
  overflow: hidden;
  position: relative;
`;

const ProgressBar = styled.div`
  height: 100%;
  background-color: #0088cc;
  border-radius: 3px;
  transition: width 0.3s ease;
`;

const ProgressText = styled.span`
  position: absolute;
  top: -14px;
  right: 0;
  font-size: 9px;
  color: #94a3b8;
`;

const Footer = styled.div`
  padding: 8px 14px 12px;
  text-align: center;
  font-size: 10px;
  color: #475569;
  border-top: 1px solid #1e293b;
  margin-top: auto;
`;

export default App;
