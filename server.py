"""2-Year Bible Reading Plan Group Web App Server.

Zero external dependencies — uses Python 3 standard library + SQLite3.
Run: python server.py
"""

import base64
import csv
import datetime as dt
import json
import mimetypes
import os
import sqlite3
import urllib.parse
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
UPLOADS_DIR = ROOT / "uploads"
STATIC_DIR = ROOT / "public"
DB_PATH = DATA_DIR / "reading_plan.db"
PLAN_CSV = ROOT / "bible_reading_plan.csv"

USFM_CODES = {
    "Genesis": "GEN", "Exodus": "EXO", "Leviticus": "LEV", "Numbers": "NUM",
    "Deuteronomy": "DEU", "Joshua": "JOS", "Judges": "JDG", "Ruth": "RUT",
    "1 Samuel": "1SA", "2 Samuel": "2SA", "1 Kings": "1KI", "2 Kings": "2KI",
    "1 Chronicles": "1CH", "2 Chronicles": "2CH", "Ezra": "EZR", "Nehemiah": "NEH",
    "Esther": "EST", "Job": "JOB", "Psalm": "PSA", "Psalms": "PSA", "Proverbs": "PRO",
    "Ecclesiastes": "ECC", "Song of Solomon": "SNG", "Isaiah": "ISA", "Jeremiah": "JER",
    "Lamentations": "LAM", "Ezekiel": "EZK", "Daniel": "DAN", "Hosea": "HOS",
    "Joel": "JOL", "Amos": "AMO", "Obadiah": "OBA", "Jonah": "JON",
    "Micah": "MIC", "Nahum": "NAM", "Habakkuk": "HAB", "Zephaniah": "ZEP",
    "Haggai": "HAG", "Zechariah": "ZEC", "Malachi": "MAL",
    "Matthew": "MAT", "Mark": "MRK", "Luke": "LUK", "John": "JHN",
    "Acts": "ACT", "Romans": "ROM", "1 Corinthians": "1CO", "2 Corinthians": "2CO",
    "Galatians": "GAL", "Ephesians": "EPH", "Philippians": "PHP", "Colossians": "COL",
    "1 Thessalonians": "1TH", "2 Thessalonians": "2TH", "1 Timothy": "1TI", "2 Timothy": "2TI",
    "Titus": "TIT", "Philemon": "PHM", "Hebrews": "HEB", "James": "JAS",
    "1 Peter": "1PE", "2 Peter": "2PE", "1 John": "1JN", "2 John": "2JN",
    "3 John": "3JN", "Jude": "JUD", "Revelation": "REV",
}

TRANSLATIONS = {
    "NIV": (111, "NIV"),
    "ESV": (59, "ESV"),
    "NLT": (116, "NLT"),
    "KJV": (1, "KJV"),
    "NKJV": (114, "NKJV"),
    "CSB": (1713, "CSB"),
    "PHYSICAL": None,
}


def load_plan() -> list[dict]:
    """Load the 730-day plan from CSV and attach YouVersion metadata."""
    rows = []
    start_date = dt.date(2027, 1, 1)
    with PLAN_CSV.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            book = row["book"]
            reading = row["reading"]
            day_num = int(row["day"])
            d = start_date + dt.timedelta(days=day_num - 1)
            # Extract starting chapter number
            rest = reading[len(book):].strip()
            if not rest:
                start_ch = 1
            else:
                start_ch = int(rest.split("–")[0])
            rows.append({
                "day": day_num,
                "year": int(row["year"]),
                "testament": row["testament"],
                "book": book,
                "usfm": USFM_CODES[book],
                "start_chapter": start_ch,
                "reading": reading,
                "verses": int(row["verses"]),
                "date": d.isoformat(),
                "weekday": d.strftime("%a"),
                "is_weekend": d.weekday() >= 5,
                "week": ((day_num - 1 + start_date.weekday()) // 7) + 1,
            })
    return rows


PLAN = load_plan()


def get_db() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                username TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                translation TEXT NOT NULL DEFAULT 'NIV',
                theme TEXT NOT NULL DEFAULT 'light',
                created_at TEXT NOT NULL
            )
        """)
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()]
        if "theme" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'light'")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS completions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                day INTEGER NOT NULL,
                note TEXT NOT NULL,
                photo_path TEXT,
                completed_at TEXT NOT NULL,
                UNIQUE(username, day),
                FOREIGN KEY(username) REFERENCES users(username)
            )
        """)


def youversion_url(usfm: str, chapter: int, translation: str = "NIV") -> str:
    entry = TRANSLATIONS.get(translation.upper()) or TRANSLATIONS["NIV"]
    vid, abbr = entry
    return f"https://www.bible.com/bible/{vid}/{usfm}.{chapter}.{abbr}"


def generate_ics(
    start_date_str: str,
    time_str: str,
    alarm_minutes: int,
    translation: str,
    duration_minutes: int = 20,
) -> str:
    """Generate a 730-day iCalendar (.ics) feed with daily reminders & alarms."""
    try:
        start_date = dt.date.fromisoformat(start_date_str)
    except ValueError:
        start_date = dt.date(2027, 1, 1)

    try:
        hh, mm = [int(x) for x in time_str.split(":")]
        if not (0 <= hh <= 23 and 0 <= mm <= 59):
            raise ValueError
    except ValueError:
        hh, mm = 7, 0

    alarm_minutes = max(0, min(alarm_minutes, 1440))
    duration_minutes = max(5, min(duration_minutes, 180))

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//2-Year Bible Reading Plan//Group Tracker//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:2-Year Bible Reading Plan",
        "X-WR-CALDESC:Daily Old-New-Old whole-chapter Bible reading schedule",
    ]

    now_stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    for item in PLAN:
        d = start_date + dt.timedelta(days=item["day"] - 1)
        start_dt = dt.datetime(d.year, d.month, d.day, hh, mm, 0)
        end_dt = start_dt + dt.timedelta(minutes=duration_minutes)
        url = youversion_url(item["usfm"], item["start_chapter"], translation)
        summary = f"Day {item['day']}: {item['reading']} ({item['testament']})"
        desc = f"Today's reading: {item['reading']} ({item['verses']} verses)\\nOpen in YouVersion: {url}"

        lines.extend([
            "BEGIN:VEVENT",
            f"UID:bible-plan-day-{item['day']}@2yearplan.local",
            f"DTSTAMP:{now_stamp}",
            f"DTSTART:{start_dt.strftime('%Y%m%dT%H%M%S')}",
            f"DTEND:{end_dt.strftime('%Y%m%dT%H%M%S')}",
            f"SUMMARY:{summary}",
            f"DESCRIPTION:{desc}",
            f"URL:{url}",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            f"DESCRIPTION:Bible Reading: {item['reading']}",
            f"TRIGGER:-PT{alarm_minutes}M",
            "END:VALARM",
            "END:VEVENT",
        ])

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


class AppHandler(BaseHTTPRequestHandler):
    def send_json(self, status: int, payload: dict | list) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 15 * 1024 * 1024:
            raise ValueError("Invalid request body size")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/plan":
            self.send_json(HTTPStatus.OK, {"plan": PLAN, "translations": list(TRANSLATIONS.keys())})
            return

        if path == "/api/progress":
            with get_db() as conn:
                users = [dict(r) for r in conn.execute(
                    "SELECT username, display_name, translation, created_at FROM users ORDER BY display_name"
                ).fetchall()]
                completions = [dict(r) for r in conn.execute(
                    """
                    SELECT c.id, c.username, u.display_name, c.day, c.note, c.photo_path, c.completed_at
                    FROM completions c
                    JOIN users u ON u.username = c.username
                    ORDER BY c.completed_at DESC
                    """
                ).fetchall()]
            self.send_json(HTTPStatus.OK, {"users": users, "completions": completions})
            return

        if path == "/api/calendar.ics":
            qs = urllib.parse.parse_qs(parsed.query)
            start = qs.get("start", ["2027-01-01"])[0]
            time_str = qs.get("time", ["07:00"])[0]
            try:
                alarm = int(qs.get("alarm", ["0"])[0])
            except ValueError:
                alarm = 0
            try:
                duration = int(qs.get("duration", ["20"])[0])
            except ValueError:
                duration = 20
            translation = qs.get("translation", ["NIV"])[0]
            ics_data = generate_ics(start, time_str, alarm, translation, duration).encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/calendar; charset=utf-8")
            self.send_header("Content-Disposition", 'inline; filename="2year-bible-plan.ics"')
            self.send_header("Content-Length", str(len(ics_data)))
            self.end_headers()
            self.wfile.write(ics_data)
            return

        if path.startswith("/uploads/"):
            filename = Path(path).name
            file_path = UPLOADS_DIR / filename
            if file_path.is_file():
                ctype, _ = mimetypes.guess_type(str(file_path))
                data = file_path.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", ctype or "application/octet-stream")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        # Static files
        rel = "index.html" if path == "/" else path.lstrip("/")
        static_file = (STATIC_DIR / rel).resolve()
        if static_file.is_file() and STATIC_DIR.resolve() in static_file.parents:
            ctype, _ = mimetypes.guess_type(str(static_file))
            data = static_file.read_bytes()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        try:
            body = self.read_json_body()
        except Exception as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path == "/api/login":
            raw_name = str(body.get("username", "")).strip()
            if not raw_name or len(raw_name) > 32:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Username must be 1–32 characters."})
                return
            mode = str(body.get("mode", "auto")).lower()
            username = raw_name.lower()
            translation = str(body.get("translation", "NIV")).upper()
            if translation not in TRANSLATIONS:
                translation = "NIV"
            theme = str(body.get("theme", "light")).lower()
            if theme not in ("dark", "light"):
                theme = "light"
            now = dt.datetime.now(dt.timezone.utc).isoformat()
            with get_db() as conn:
                existing = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
                if existing:
                    if mode == "join":
                        self.send_json(HTTPStatus.CONFLICT, {"error": f'Username "{raw_name}" already exists. Click Sign In instead.'})
                        return
                    if "translation" in body:
                        conn.execute("UPDATE users SET translation = ? WHERE username = ?", (translation, username))
                    if "theme" in body:
                        conn.execute("UPDATE users SET theme = ? WHERE username = ?", (theme, username))
                    user = dict(conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone())
                else:
                    if mode == "signin":
                        self.send_json(HTTPStatus.NOT_FOUND, {"error": f'User "{raw_name}" not found. Click Join to create your account.'})
                        return
                    conn.execute(
                        "INSERT INTO users (username, display_name, translation, theme, created_at) VALUES (?, ?, ?, ?, ?)",
                        (username, raw_name, translation, theme, now),
                    )
                    user = dict(conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone())
            self.send_json(HTTPStatus.OK, {"user": user})
            return

        if path == "/api/complete":
            username = str(body.get("username", "")).strip().lower()
            day = body.get("day")
            note = str(body.get("note", "")).strip()
            if not username:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Please sign in with a username first."})
                return
            if not isinstance(day, int) or not (1 <= day <= len(PLAN)):
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid day number."})
                return

            photo_path = None
            photo_b64 = body.get("photo_base64")
            if photo_b64:
                try:
                    header, b64_data = photo_b64.split(",", 1) if "," in photo_b64 else ("", photo_b64)
                    ext = ".jpg"
                    if "png" in header.lower():
                        ext = ".png"
                    elif "webp" in header.lower():
                        ext = ".webp"
                    elif "gif" in header.lower():
                        ext = ".gif"
                    img_bytes = base64.b64decode(b64_data)
                    if len(img_bytes) > 10 * 1024 * 1024:
                        self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Photo must be under 10 MB."})
                        return
                    filename = f"{uuid.uuid4().hex}{ext}"
                    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
                    (UPLOADS_DIR / filename).write_bytes(img_bytes)
                    photo_path = f"/uploads/{filename}"
                except Exception:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid image upload."})
                    return

            now = dt.datetime.now(dt.timezone.utc).isoformat()
            with get_db() as conn:
                user_row = conn.execute("SELECT username FROM users WHERE username = ?", (username,)).fetchone()
                if not user_row:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"error": "User not found."})
                    return
                existing = conn.execute(
                    "SELECT photo_path FROM completions WHERE username = ? AND day = ?",
                    (username, day),
                ).fetchone()
                if existing and photo_path is None and not body.get("remove_photo"):
                    photo_path = existing["photo_path"]
                if not note and not photo_path:
                    self.send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Please write a reflection note or attach a photo note before completing a day."},
                    )
                    return
                conn.execute(
                    """
                    INSERT INTO completions (username, day, note, photo_path, completed_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(username, day) DO UPDATE SET
                        note = excluded.note,
                        photo_path = excluded.photo_path,
                        completed_at = excluded.completed_at
                    """,
                    (username, day, note, photo_path, now),
                )
            self.send_json(HTTPStatus.OK, {"ok": True, "photo_path": photo_path})
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/complete":
            try:
                body = self.read_json_body()
            except Exception as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return
            username = str(body.get("username", "")).strip().lower()
            day = body.get("day")
            with get_db() as conn:
                conn.execute("DELETE FROM completions WHERE username = ? AND day = ?", (username, day))
            self.send_json(HTTPStatus.OK, {"ok": True})
            return
        self.send_error(HTTPStatus.NOT_FOUND)


def main() -> None:
    init_db()
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), AppHandler)
    print(f"2-Year Bible Reading Plan App running at http://localhost:{port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
