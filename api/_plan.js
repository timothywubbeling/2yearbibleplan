import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PLAN = JSON.parse(readFileSync(join(__dirname, "_plan_data.json"), "utf-8"));

export const TRANSLATIONS = {
  NIV: [111, "NIV"],
  ESV: [59, "ESV"],
  NLT: [116, "NLT"],
  KJV: [1, "KJV"],
  NKJV: [114, "NKJV"],
  CSB: [1713, "CSB"],
  PHYSICAL: null,
};

export function youversionUrl(usfm, chapter, translation = "NIV") {
  const entry = TRANSLATIONS[(translation || "NIV").toUpperCase()] || TRANSLATIONS.NIV;
  const [vid, abbr] = entry;
  return `https://www.bible.com/bible/${vid}/${usfm}.${chapter}.${abbr}`;
}
