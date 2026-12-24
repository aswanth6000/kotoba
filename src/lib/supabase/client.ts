import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(projectUrl && publishableKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient() {
  if (!projectUrl || !publishableKey) return null;
  client ??= createBrowserClient(projectUrl, publishableKey);
  return client;
}
