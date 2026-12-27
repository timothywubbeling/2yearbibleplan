import { getSupabase } from "./_supabase.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const supabase = getSupabase();
    const [{ data: users, error: uErr }, { data: completions, error: cErr }] = await Promise.all([
      supabase.from("users").select("username, display_name, translation, created_at").order("display_name"),
      supabase
        .from("completions")
        .select("id, username, day, note, photo_path, completed_at, users(display_name)")
        .order("completed_at", { ascending: false }),
    ]);

    if (uErr) throw uErr;
    if (cErr) throw cErr;

    const formatted = (completions || []).map((c) => ({
      id: c.id,
      username: c.username,
      display_name: c.users?.display_name || c.username,
      day: c.day,
      note: c.note,
      photo_path: c.photo_path,
      completed_at: c.completed_at,
    }));

    return res.status(200).json({ users: users || [], completions: formatted });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
