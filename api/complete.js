import { randomUUID } from "node:crypto";
import { PLAN } from "./_plan.js";
import { getSupabase } from "./_supabase.js";

export default async function handler(req, res) {
  const supabase = getSupabase();

  if (req.method === "DELETE") {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const day = req.body?.day;
    if (!username || !Number.isInteger(day)) {
      return res.status(400).json({ error: "Invalid username or day." });
    }
    const { error } = await supabase
      .from("completions")
      .delete()
      .eq("username", username)
      .eq("day", day);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const username = String(req.body?.username || "").trim().toLowerCase();
  const day = req.body?.day;
  const note = String(req.body?.note || "").trim();

  if (!username) {
    return res.status(400).json({ error: "Please sign in with a username first." });
  }
  if (!Number.isInteger(day) || day < 1 || day > PLAN.length) {
    return res.status(400).json({ error: "Invalid day number." });
  }

  try {
    let photoPath = null;
    const photoB64 = req.body?.photo_base64;

    if (photoB64) {
      const [header, b64Data] = photoB64.includes(",") ? photoB64.split(",", 2) : ["", photoB64];
      let ext = "jpg";
      let contentType = "image/jpeg";
      if (header.toLowerCase().includes("png")) {
        ext = "png";
        contentType = "image/png";
      } else if (header.toLowerCase().includes("webp")) {
        ext = "webp";
        contentType = "image/webp";
      } else if (header.toLowerCase().includes("gif")) {
        ext = "gif";
        contentType = "image/gif";
      }

      const buffer = Buffer.from(b64Data, "base64");
      if (buffer.length > 4 * 1024 * 1024) {
        return res.status(400).json({ error: "Photo must be under 4 MB for serverless upload." });
      }

      const filePath = `${username}/${randomUUID()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("note-photos")
        .upload(filePath, buffer, { contentType, upsert: false });

      if (uploadErr) throw uploadErr;

      const { data: pub } = supabase.storage.from("note-photos").getPublicUrl(filePath);
      photoPath = pub.publicUrl;
    } else if (!req.body?.remove_photo) {
      const { data: existing } = await supabase
        .from("completions")
        .select("photo_path")
        .eq("username", username)
        .eq("day", day)
        .maybeSingle();
      if (existing) photoPath = existing.photo_path;
    }

    if (!note && !photoPath) {
      return res.status(400).json({
        error: "Please write a reflection note or attach a photo note before completing a day.",
      });
    }

    const { error: upsertErr } = await supabase.from("completions").upsert(
      {
        username,
        day,
        note,
        photo_path: photoPath,
        completed_at: new Date().toISOString(),
      },
      { onConflict: "username,day" }
    );

    if (upsertErr) throw upsertErr;
    return res.status(200).json({ ok: true, photo_path: photoPath });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
