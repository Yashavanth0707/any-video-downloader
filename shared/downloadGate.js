/* global chrome */
import { supabase } from "./supabaseClient";
import { FREE_DOWNLOAD_LIMIT } from "./config";

/**
 * Check whether the current user is allowed to download.
 * Returns { allowed: boolean, remaining: number }
 */
export async function canDownload() {
  try {
    // 1. Check logged-in user
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user) {
      // Fetch subscription status
      const { data: profile } = await supabase
        .from("profiles")
        .select("subscription_status")
        .eq("id", session.user.id)
        .single();

      if (profile?.subscription_status === "active") {
        return { allowed: true, remaining: Infinity };
      }

      // Free logged-in user — count from Supabase
      const { count } = await supabase
        .from("downloads")
        .select("*", { count: "exact", head: true })
        .eq("user_id", session.user.id);

      const remaining = FREE_DOWNLOAD_LIMIT - (count || 0);
      return { allowed: remaining > 0, remaining: Math.max(0, remaining) };
    }

    // 2. Anonymous user — chrome.storage.local
    const stored = await new Promise((resolve) =>
      chrome.storage.local.get(["anon_download_count"], resolve)
    );
    const anonCount = stored.anon_download_count || 0;
    const remaining = FREE_DOWNLOAD_LIMIT - anonCount;
    return { allowed: remaining > 0, remaining: Math.max(0, remaining) };
  } catch (err) {
    console.error("[downloadGate] canDownload error:", err);
    // On error, allow download (don't block users due to network issues)
    return { allowed: true, remaining: FREE_DOWNLOAD_LIMIT };
  }
}

/**
 * Record a successful download so the counter increments.
 */
export async function recordDownload(url, title) {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user) {
      await supabase
        .from("downloads")
        .insert({ user_id: session.user.id, url: url || "", title: title || "" });
      return;
    }

    // Anonymous — increment local counter
    const stored = await new Promise((resolve) =>
      chrome.storage.local.get(["anon_download_count"], resolve)
    );
    const count = (stored.anon_download_count || 0) + 1;
    await new Promise((resolve) =>
      chrome.storage.local.set({ anon_download_count: count }, resolve)
    );
  } catch (err) {
    console.error("[downloadGate] recordDownload error:", err);
  }
}
