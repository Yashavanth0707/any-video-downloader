/* global chrome */
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config";

// Custom storage adapter — chrome.storage.local persists across popup open/close
const chromeStorageAdapter = {
  getItem: (key) =>
    new Promise((resolve) => {
      chrome.storage.local.get([key], (result) => resolve(result[key] || null));
    }),
  setItem: (key, value) =>
    new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, resolve);
    }),
  removeItem: (key) =>
    new Promise((resolve) => {
      chrome.storage.local.remove([key], resolve);
    }),
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: chromeStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
