/* global chrome */

// ---- Supabase ----
// Replace with your Supabase project credentials
export const SUPABASE_URL = "https://zkxoaiobmwisnordbxei.supabase.co";
export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpreG9haW9ibXdpc25vcmRieGVpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzEwMjE4MjksImV4cCI6MjA4NjU5NzgyOX0.TW2nZAuXTd9tIm_uFdr-2aZDzVSOQYB2NwAryfVVnfQ";

// ---- Server ----
export const API_URL = "http://localhost:3847";

// ---- Download Limits ----
export const FREE_DOWNLOAD_LIMIT = 5;

// ---- Plans ----
export const PLANS = {
  monthly: {
    price: 3,
    label: "$3 / month",
  },
  annual: {
    price: 20,
    label: "$20 / year",
  },
};
