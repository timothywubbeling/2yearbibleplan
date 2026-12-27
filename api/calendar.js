import { PLAN, youversionUrl } from "./_plan.js";

function pad(n) {
  return String(n).padStart(2, "0");
}

function formatLocalStamp(dateObj) {
  return (
    `${dateObj.getUTCFullYear()}${pad(dateObj.getUTCMonth() + 1)}${pad(dateObj.getUTCDate())}` +
    `T${pad(dateObj.getUTCHours())}${pad(dateObj.getUTCMinutes())}00`
  );
}

export default function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).send("Method not allowed");
  }

  const startStr = String(req.query.start || "2027-01-01");
  const timeStr = String(req.query.time || "07:00");
  const translation = String(req.query.translation || "NIV");
  let duration = parseInt(String(req.query.duration || "20"), 10);
  if (Number.isNaN(duration)) duration = 20;
  duration = Math.max(5, Math.min(duration, 180));
  let alarm = parseInt(String(req.query.alarm || "0"), 10);
  if (Number.isNaN(alarm)) alarm = 0;
  alarm = Math.max(0, Math.min(alarm, 1440));

  const parsedStart = new Date(`${startStr}T00:00:00Z`);
  const baseDate = Number.isNaN(parsedStart.getTime()) ? new Date("2027-01-01T00:00:00Z") : parsedStart;

  const [hhRaw, mmRaw] = timeStr.split(":");
  let hh = parseInt(hhRaw, 10);
  let mm = parseInt(mmRaw, 10);
  if (Number.isNaN(hh) || hh < 0 || hh > 23) hh = 7;
  if (Number.isNaN(mm) || mm < 0 || mm > 59) mm = 0;

  const nowStamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//2-Year Bible Reading Plan//Group Tracker//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:2-Year Bible Reading Plan",
    "X-WR-CALDESC:Daily Old-New-Old whole-chapter Bible reading schedule",
  ];

  for (const item of PLAN) {
    const startDt = new Date(baseDate.getTime() + (item.day - 1) * 86400000);
    startDt.setUTCHours(hh, mm, 0, 0);
    const endDt = new Date(startDt.getTime() + duration * 60000);
    const url = youversionUrl(item.usfm, item.start_chapter, translation);
    const summary = `Day ${item.day}: ${item.reading} (${item.testament})`;
    const desc = `Today's reading: ${item.reading} (${item.verses} verses)\\nOpen in YouVersion: ${url}`;

    lines.push(
      "BEGIN:VEVENT",
      `UID:bible-plan-day-${item.day}@2yearplan.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${formatLocalStamp(startDt)}`,
      `DTEND:${formatLocalStamp(endDt)}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      `URL:${url}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:Bible Reading: ${item.reading}`,
      `TRIGGER:-PT${alarm}M`,
      "END:VALARM",
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");

  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", 'inline; filename="2year-bible-plan.ics"');
  return res.status(200).send(lines.join("\r\n") + "\r\n");
}
