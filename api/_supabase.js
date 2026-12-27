import { createClient } from "@supabase/supabase-js";

export function getSupabase() {
  const rawUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!rawUrl || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.");
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("SUPABASE_URL is not a valid URL. Expected https://<project-ref>.supabase.co");
  }

  if (parsed.pathname && parsed.pathname !== "/") {
    throw new Error(
      `SUPABASE_URL must be your Project API URL (https://<project-ref>.supabase.co) without any path, not "${rawUrl}".`
    );
  }

  return createClient(parsed.origin, key, { auth: { persistSession: false } });
}
