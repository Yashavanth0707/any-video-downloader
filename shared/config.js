/* global chrome */

// ---- Supabase ----
// Replace with your Supabase project credentials
export const SUPABASE_URL = "https://cjcpnptnpojvzdjdasos.supabase.co";
export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNqY3BucHRucG9qdnpkamRhc29zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE4NTc5NjUsImV4cCI6MjA4NzQzMzk2NX0.Lw--ooVxjuHOLrqWpDARWU1MVhJlbjYlV9UpZ5gGuXU";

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
