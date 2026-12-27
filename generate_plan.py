"""Generate a 2-year (730-day) Bible reading plan.

Constraints:
- 730 days total, reading both Old and New Testaments once.
- One specific book per day.
- Whole chapters only.
- Repeating 3-day cycle: Old, New, Old (OT, NT, OT, OT, NT, OT, ...).
- Equal daily reading (balanced by verse count using exact DP chapter partitioning).
"""

import csv
import json
import urllib.request
from pathlib import Path

BIBLE_JSON_URL = (
    "https://raw.githubusercontent.com/bkuhl/bible-verse-counts-per-chapter/master/bible.json"
)
TOTAL_DAYS = 730


def load_bible_data(cache_path: Path) -> list[dict]:
    """Load Bible book/chapter/verse counts from cache or GitHub."""
    if cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8"))
    data = json.loads(urllib.request.urlopen(BIBLE_JSON_URL).read().decode("utf-8"))
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


def best_partition_cost(
    ch_verses: list[int], d: int, mu: float
) -> tuple[float, list[tuple[int, int, int]]]:
    """Exact DP partitioning ch_verses into d contiguous parts minimizing squared deviation from mu."""
    n = len(ch_verses)
    pref = [0] * (n + 1)
    for i, v in enumerate(ch_verses):
        pref[i + 1] = pref[i] + v

    inf = float("inf")
    dp = [[inf] * (n + 1) for _ in range(d + 1)]
    parent = [[-1] * (n + 1) for _ in range(d + 1)]
    dp[0][0] = 0.0

    for k in range(1, d + 1):
        for i in range(k, n - (d - k) + 1):
            for j in range(k - 1, i):
                if dp[k - 1][j] == inf:
                    continue
                seg = pref[i] - pref[j]
                cost = dp[k - 1][j] + (seg - mu) ** 2
                if cost < dp[k][i]:
                    dp[k][i] = cost
                    parent[k][i] = j

    parts: list[tuple[int, int, int]] = []
    cur = n
    for k in range(d, 0, -1):
        prev = parent[k][cur]
        parts.append((prev + 1, cur, pref[cur] - pref[prev]))
        cur = prev
    parts.reverse()
    return dp[d][n], parts


def format_chapter_range(book_name: str, total_chapters: int, start_ch: int, end_ch: int) -> str:
    """Format a whole-chapter reading reference cleanly."""
    if total_chapters == 1:
        return book_name
    if start_ch == end_ch:
        return f"{book_name} {start_ch}"
    return f"{book_name} {start_ch}–{end_ch}"


def optimize_testament(books: list[dict], total_days: int) -> tuple[list[tuple[str, str, int]], list[tuple[str, int]]]:
    """Allocate days per book and partition chapters to keep daily verse counts balanced."""
    ch_lists = [[int(c["verses"]) for c in b["chapters"]] for b in books]
    total_v = sum(sum(chs) for chs in ch_lists)
    mu = total_v / total_days
    days = [1] * len(books)
    cache: dict[tuple[int, int], tuple[float, list[tuple[int, int, int]]]] = {}

    def get_cost(bi: int, d: int) -> float:
        if (bi, d) not in cache:
            cache[(bi, d)] = best_partition_cost(ch_lists[bi], d, mu)
        return cache[(bi, d)][0]

    for _ in range(total_days - len(books)):
        best_i = -1
        best_delta = float("inf")
        for i in range(len(books)):
            if days[i] >= len(ch_lists[i]):
                continue
            delta = get_cost(i, days[i] + 1) - get_cost(i, days[i])
            if delta < best_delta:
                best_delta = delta
                best_i = i
        days[best_i] += 1

    queue: list[tuple[str, str, int]] = []
    alloc: list[tuple[str, int]] = []
    for i, book in enumerate(books):
        d = days[i]
        alloc.append((book["book"], d))
        _, parts = cache.get((i, d)) or best_partition_cost(ch_lists[i], d, mu)
        total_ch = len(ch_lists[i])
        for start_ch, end_ch, v_count in parts:
            ref = format_chapter_range(book["book"], total_ch, start_ch, end_ch)
            queue.append((book["book"], ref, v_count))
    return queue, alloc


def build_plan(data: list[dict]) -> tuple[list[dict], dict]:
    """Build the 730-day plan following the Old, New, Old repeating cycle."""
    ot_books = data[:39]
    nt_books = data[39:]

    # 3-day cycle: 0 -> OT, 1 -> NT, 2 -> OT
    cycle = ["Old", "New", "Old"]
    schedule_testaments = [cycle[i % 3] for i in range(TOTAL_DAYS)]
    ot_total_days = sum(1 for t in schedule_testaments if t == "Old")
    nt_total_days = sum(1 for t in schedule_testaments if t == "New")

    ot_queue, ot_alloc = optimize_testament(ot_books, ot_total_days)
    nt_queue, nt_alloc = optimize_testament(nt_books, nt_total_days)

    plan: list[dict] = []
    ot_idx = 0
    nt_idx = 0
    for day_num in range(1, TOTAL_DAYS + 1):
        testament = schedule_testaments[day_num - 1]
        if testament == "Old":
            book_name, ref, v_count = ot_queue[ot_idx]
            ot_idx += 1
        else:
            book_name, ref, v_count = nt_queue[nt_idx]
            nt_idx += 1

        plan.append(
            {
                "day": day_num,
                "year": 1 if day_num <= 365 else 2,
                "testament": testament,
                "book": book_name,
                "reading": ref,
                "verses": v_count,
            }
        )

    stats = {
        "ot_days": ot_total_days,
        "nt_days": nt_total_days,
        "ot_verses": sum(r["verses"] for r in plan if r["testament"] == "Old"),
        "nt_verses": sum(r["verses"] for r in plan if r["testament"] == "New"),
        "ot_alloc": ot_alloc,
        "nt_alloc": nt_alloc,
    }
    return plan, stats


def write_csv(plan: list[dict], out_path: Path) -> None:
    with out_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f, fieldnames=["day", "year", "testament", "book", "reading", "verses"]
        )
        writer.writeheader()
        writer.writerows(plan)


def write_markdown(plan: list[dict], stats: dict, out_path: Path) -> None:
    lines = [
        "# 2-Year Bible Reading Plan (730 Days)",
        "",
        "## Overview",
        f"- **Duration:** 730 days (Year 1: Days 1–365, Year 2: Days 366–730)",
        "- **Scope:** Complete Old Testament (39 books, 23,145 verses) and New Testament (27 books, 7,957 verses) read once.",
        "- **One Book Per Day:** Every day features whole-chapter readings from exactly one book.",
        "- **Testament Cycle:** Repeating 3-day cycle — **Old → New → Old** (487 Old Testament days, 243 New Testament days).",
        f"- **Daily Balance:** Old Testament averages **{stats['ot_verses'] / stats['ot_days']:.1f} verses/day**; New Testament averages **{stats['nt_verses'] / stats['nt_days']:.1f} verses/day**.",
        "",
        "## Daily Reading Schedule",
        "",
    ]

    for year in (1, 2):
        lines.append(f"### Year {year}")
        lines.append("")
        lines.append("| Done | Day | Testament | Book | Reading | Verses |")
        lines.append("|:----:|----:|-----------|------|---------|-------:|")
        for row in plan:
            if row["year"] != year:
                continue
            lines.append(
                f"| [ ] | {row['day']} | {row['testament']} | {row['book']} | {row['reading']} | {row['verses']} |"
            )
        lines.append("")

    out_path.write_text("\n".join(lines), encoding="utf-8")


def write_html(plan: list[dict], stats: dict, out_path: Path) -> None:
    rows_json = json.dumps(plan)
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>2-Year Bible Reading Plan</title>
  <style>
    :root {{
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --accent: #2563eb;
      --ot-bg: #fef3c7;
      --ot-fg: #92400e;
      --nt-bg: #dbeafe;
      --nt-fg: #1e40af;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      margin: 0;
      padding: 24px 16px;
      line-height: 1.5;
    }}
    .container {{ max-width: 960px; margin: 0 auto; }}
    .header {{
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 16px;
    }}
    h1 {{ margin: 0 0 8px; font-size: 1.6rem; }}
    .subtitle {{ color: var(--muted); margin: 0 0 16px; font-size: 0.95rem; }}
    .progress-wrap {{
      background: var(--border);
      border-radius: 999px;
      height: 10px;
      overflow: hidden;
      margin-bottom: 8px;
    }}
    .progress-bar {{
      background: var(--accent);
      height: 100%;
      width: 0%;
      transition: width 0.2s ease;
    }}
    .controls {{
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-top: 12px;
    }}
    select, input[type="text"], button {{
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--card);
      font-size: 0.9rem;
    }}
    button {{ cursor: pointer; }}
    button:hover {{ background: #f1f5f9; }}
    .table-card {{
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }}
    table {{ width: 100%; border-collapse: collapse; }}
    th, td {{
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      text-align: left;
      font-size: 0.92rem;
    }}
    th {{ background: #f8fafc; font-weight: 600; position: sticky; top: 0; }}
    tr.done td {{ opacity: 0.55; text-decoration: line-through; }}
    .badge {{
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
    }}
    .badge-old {{ background: var(--ot-bg); color: var(--ot-fg); }}
    .badge-new {{ background: var(--nt-bg); color: var(--nt-fg); }}
    @media print {{
      body {{ background: #fff; padding: 0; }}
      .controls {{ display: none; }}
    }}
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>2-Year Bible Reading Plan</h1>
      <p class="subtitle">
        730 days · Old → New → Old repeating cycle · One book per day ·
        OT avg {stats['ot_verses'] / stats['ot_days']:.1f} verses/day ·
        NT avg {stats['nt_verses'] / stats['nt_days']:.1f} verses/day
      </p>
      <div class="progress-wrap"><div class="progress-bar" id="progressBar"></div></div>
      <div id="progressText" style="font-size:0.88rem;color:var(--muted);">0 / 730 days completed (0%)</div>
      <div class="controls">
        <select id="yearFilter">
          <option value="all">All Years (1–2)</option>
          <option value="1">Year 1 (Days 1–365)</option>
          <option value="2">Year 2 (Days 366–730)</option>
        </select>
        <select id="testamentFilter">
          <option value="all">Both Testaments</option>
          <option value="Old">Old Testament</option>
          <option value="New">New Testament</option>
        </select>
        <input type="text" id="searchBox" placeholder="Search book (e.g. Psalms)..." />
        <button id="hideDoneBtn">Hide Completed</button>
        <button id="resetBtn">Reset Progress</button>
      </div>
    </div>

    <div class="table-card">
      <table>
        <thead>
          <tr>
            <th style="width:48px;">Done</th>
            <th style="width:70px;">Day</th>
            <th style="width:105px;">Testament</th>
            <th>Reading</th>
            <th style="width:80px;">Verses</th>
          </tr>
        </thead>
        <tbody id="planBody"></tbody>
      </table>
    </div>
  </div>

  <script>
    const PLAN = {rows_json};
    const STORAGE_KEY = "two_year_bible_plan_done_v1";
    let doneSet = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));
    let hideDone = false;

    const tbody = document.getElementById("planBody");
    const yearFilter = document.getElementById("yearFilter");
    const testamentFilter = document.getElementById("testamentFilter");
    const searchBox = document.getElementById("searchBox");
    const hideDoneBtn = document.getElementById("hideDoneBtn");
    const resetBtn = document.getElementById("resetBtn");
    const progressBar = document.getElementById("progressBar");
    const progressText = document.getElementById("progressText");

    function updateProgress() {{
      const count = doneSet.size;
      const pct = ((count / PLAN.length) * 100).toFixed(1);
      progressBar.style.width = pct + "%";
      progressText.textContent = `${{count}} / ${{PLAN.length}} days completed (${{pct}}%)`;
    }}

    function save() {{
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...doneSet]));
      updateProgress();
    }}

    function render() {{
      const yf = yearFilter.value;
      const tf = testamentFilter.value;
      const q = searchBox.value.trim().toLowerCase();

      tbody.innerHTML = "";
      const frag = document.createDocumentFragment();
      for (const row of PLAN) {{
        const isDone = doneSet.has(row.day);
        if (yf !== "all" && String(row.year) !== yf) continue;
        if (tf !== "all" && row.testament !== tf) continue;
        if (q && !row.book.toLowerCase().includes(q) && !row.reading.toLowerCase().includes(q)) continue;
        if (hideDone && isDone) continue;

        const tr = document.createElement("tr");
        if (isDone) tr.className = "done";

        const tdCheck = document.createElement("td");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = isDone;
        cb.addEventListener("change", () => {{
          if (cb.checked) doneSet.add(row.day);
          else doneSet.delete(row.day);
          tr.className = cb.checked ? "done" : "";
          save();
        }});
        tdCheck.appendChild(cb);

        const tdDay = document.createElement("td");
        tdDay.textContent = row.day;

        const tdTest = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = "badge " + (row.testament === "Old" ? "badge-old" : "badge-new");
        badge.textContent = row.testament;
        tdTest.appendChild(badge);

        const tdRead = document.createElement("td");
        tdRead.textContent = row.reading;

        const tdVerses = document.createElement("td");
        tdVerses.textContent = row.verses;

        tr.append(tdCheck, tdDay, tdTest, tdRead, tdVerses);
        frag.appendChild(tr);
      }}
      tbody.appendChild(frag);
    }}

    yearFilter.addEventListener("change", render);
    testamentFilter.addEventListener("change", render);
    searchBox.addEventListener("input", render);
    hideDoneBtn.addEventListener("click", () => {{
      hideDone = !hideDone;
      hideDoneBtn.textContent = hideDone ? "Show Completed" : "Hide Completed";
      render();
    }});
    resetBtn.addEventListener("click", () => {{
      if (confirm("Reset all reading progress?")) {{
        doneSet.clear();
        save();
        render();
      }}
    }});

    updateProgress();
    render();
  </script>
</body>
</html>
"""
    out_path.write_text(html, encoding="utf-8")


def main() -> None:
    root = Path(__file__).resolve().parent
    cache_path = Path(
        r"C:\Users\timothy\.gemini\antigravity\brain\865875cc-7da5-4a50-947a-29a30f1e0dd4\scratch\bible.json"
    )
    data = load_bible_data(cache_path)
    plan, stats = build_plan(data)

    write_csv(plan, root / "bible_reading_plan.csv")
    write_markdown(plan, stats, root / "bible_reading_plan.md")
    write_html(plan, stats, root / "bible_reading_plan.html")

    print(f"Generated {len(plan)} days ({stats['ot_days']} OT, {stats['nt_days']} NT).")
    print(f"OT total verses: {stats['ot_verses']} (avg {stats['ot_verses']/stats['ot_days']:.2f}/day)")
    print(f"NT total verses: {stats['nt_verses']} (avg {stats['nt_verses']/stats['nt_days']:.2f}/day)")


if __name__ == "__main__":
    main()
