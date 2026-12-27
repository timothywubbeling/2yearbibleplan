import { TRANSLATIONS } from "./_plan.js";
import { getSupabase } from "./_supabase.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawName = String(req.body?.username || "").trim();
  if (!rawName || rawName.length > 32) {
    return res.status(400).json({ error: "Username must be 1–32 characters." });
  }

  const mode = String(req.body?.mode || "auto").toLowerCase();
  const username = rawName.toLowerCase();
  const hasTranslation = req.body && Object.prototype.hasOwnProperty.call(req.body, "translation");
  let translation = String(req.body?.translation || "NIV").toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(TRANSLATIONS, translation)) translation = "NIV";

  const hasTheme = req.body && Object.prototype.hasOwnProperty.call(req.body, "theme");
  let theme = String(req.body?.theme || "light").toLowerCase();
  if (theme !== "dark" && theme !== "light") theme = "light";

  try {
    const supabase = getSupabase();
    const { data: existing, error: fetchErr } = await supabase
      .from("users")
      .select("*")
      .eq("username", username)
      .maybeSingle();

    if (fetchErr) throw fetchErr;

    if (existing) {
      if (mode === "join") {
        return res.status(409).json({
          error: `Username "${rawName}" already exists. Click Sign In instead.`,
        });
      }
      const updates = {};
      if (hasTranslation && existing.translation !== translation) updates.translation = translation;
      if (hasTheme && existing.theme !== theme) updates.theme = theme;
      if (Object.keys(updates).length > 0) {
        const { data: updated, error: updErr } = await supabase
          .from("users")
          .update(updates)
          .eq("username", username)
          .select("*")
          .single();
        if (updErr) throw updErr;
        return res.status(200).json({ user: updated });
      }
      return res.status(200).json({ user: existing });
    }

    if (mode === "signin") {
      return res.status(404).json({
        error: `User "${rawName}" not found. Click Join to create your account.`,
      });
    }

    const { data: created, error: insErr } = await supabase
      .from("users")
      .insert({ username, display_name: rawName, translation, theme })
      .select("*")
      .single();

    if (insErr) throw insErr;
    return res.status(200).json({ user: created });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
