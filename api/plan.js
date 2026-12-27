import { PLAN, TRANSLATIONS } from "./_plan.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  return res.status(200).json({
    plan: PLAN,
    translations: Object.keys(TRANSLATIONS),
  });
}
