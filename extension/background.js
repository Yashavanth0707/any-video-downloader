/* Background service worker — session coordination for popup & options page */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === "GET_AUTH_STATE") {
    chrome.storage.local.get(
      ["user_session", "subscription_status", "user_email", "anon_download_count"],
      (data) => sendResponse(data)
    );
    return true; // async
  }

  if (message.action === "SET_AUTH_STATE") {
    chrome.storage.local.set(message.data, () => sendResponse({ success: true }));
    return true;
  }

  if (message.action === "CLEAR_AUTH_STATE") {
    chrome.storage.local.remove(
      ["user_session", "subscription_status", "user_email"],
      () => sendResponse({ success: true })
    );
    return true;
  }

  if (message.action === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ success: true });
    return true;
  }
});
