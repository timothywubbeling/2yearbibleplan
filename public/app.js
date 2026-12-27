const TRANSLATIONS = {
  NIV: [111, "NIV"],
  ESV: [59, "ESV"],
  NLT: [116, "NLT"],
  KJV: [1, "KJV"],
  NKJV: [114, "NKJV"],
  CSB: [1713, "CSB"],
};

let PLAN = [];
let USERS = [];
let COMPLETIONS = [];
let currentUser = null;
let activeModalDay = null;
let pendingPhotoBase64 = null;
let removePhotoFlag = false;

const el = (id) => document.getElementById(id);

function isPhysicalBible() {
  return el("translationSelect").value === "PHYSICAL";
}

function youversionUrl(item) {
  const tr = el("translationSelect").value || "NIV";
  const [vid, abbr] = TRANSLATIONS[tr] || TRANSLATIONS.NIV;
  return `https://www.bible.com/bible/${vid}/${item.usfm}.${item.start_chapter}.${abbr}`;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function getUserCompletionsMap(username) {
  const map = new Map();
  for (const c of COMPLETIONS) {
    if (c.username === username) map.set(c.day, c);
  }
  return map;
}

async function refreshProgress() {
  const data = await api("/api/progress");
  USERS = data.users;
  COMPLETIONS = data.completions;
  renderHero();
  renderSchedule();
  renderGroupProgress();
}

function showAuthNotice(message, isError = false) {
  const box = el("authNotice");
  el("authNoticeText").textContent = message;
  box.classList.toggle("is-error", isError);
  box.classList.remove("hidden");
}

async function login(username, prefs = {}, mode = "auto", notify = false) {
  const payload = { username, mode };
  if (prefs.translation) payload.translation = prefs.translation;
  if (prefs.theme) payload.theme = prefs.theme;

  const data = await api("/api/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  currentUser = data.user;
  localStorage.setItem("bible_plan_username", currentUser.username);
  if (currentUser.translation) {
    localStorage.setItem("bible_plan_translation", currentUser.translation);
    el("translationSelect").value = currentUser.translation;
  }
  if (currentUser.theme) {
    applyTheme(currentUser.theme);
  }
  el("loginForm").classList.add("hidden");
  el("userChip").classList.remove("hidden");
  el("activeUserLabel").textContent = `Signed in as ${currentUser.display_name}`;
  if (notify) {
    const verb = mode === "join" ? "Joined and signed in" : "Signed in successfully";
    showAuthNotice(`✓ ${verb} as ${currentUser.display_name}`);
  }
  updateCalendarLinks();
  await refreshProgress();
}

function formatShortDate(isoStr) {
  if (!isoStr) return "";
  const [y, m, d] = isoStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function formatFullDate(isoStr) {
  if (!isoStr) return "";
  const [y, m, d] = isoStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function renderHero() {
  if (!currentUser || PLAN.length === 0) {
    el("heroCard").classList.add("hidden");
    return;
  }
  el("heroCard").classList.remove("hidden");
  const myMap = getUserCompletionsMap(currentUser.username);
  const doneCount = myMap.size;
  const pct = ((doneCount / PLAN.length) * 100).toFixed(1);
  el("heroProgressBar").style.width = `${pct}%`;
  el("heroProgressText").textContent = `${doneCount} / ${PLAN.length} days (${pct}%)`;

  const nextDay = PLAN.find((d) => !myMap.has(d.day)) || PLAN[PLAN.length - 1];
  const badge = el("heroBadge");
  badge.className = `badge ${nextDay.testament === "Old" ? "badge-old" : "badge-new"}`;
  badge.textContent = `${nextDay.testament} Testament`;
  el("heroDayLabel").textContent = `Day ${nextDay.day} · ${formatFullDate(nextDay.date)}`;
  const heroLink = el("heroYouVersionLink");
  const heroHint = heroLink.nextElementSibling;
  if (isPhysicalBible()) {
    el("heroReadingTitle").textContent = `📖 ${nextDay.reading}`;
    heroLink.removeAttribute("href");
    heroLink.style.pointerEvents = "none";
    heroLink.style.color = "var(--text)";
    if (heroHint) heroHint.textContent = "Read in your physical Bible, then write your note to complete the day";
  } else {
    el("heroReadingTitle").textContent = `${nextDay.reading} ↗`;
    heroLink.href = youversionUrl(nextDay);
    heroLink.style.pointerEvents = "";
    heroLink.style.color = "";
    if (heroHint) heroHint.textContent = "Click the reading above to open in YouVersion Bible";
  }
  el("heroOpenModalBtn").onclick = () => openDayModal(nextDay.day);
}

function renderSchedule() {
  const container = el("weeksContainer");
  const yf = el("yearFilter").value;
  const tf = el("testamentFilter").value;
  const sf = el("statusFilter").value;
  const q = el("searchBox").value.trim().toLowerCase();

  const myMap = currentUser ? getUserCompletionsMap(currentUser.username) : new Map();
  const groupCounts = new Map();
  for (const c of COMPLETIONS) {
    groupCounts.set(c.day, (groupCounts.get(c.day) || 0) + 1);
  }

  // Group filtered items by week
  const weeksMap = new Map();
  for (const item of PLAN) {
    const myComp = myMap.get(item.day);
    const isDone = Boolean(myComp);
    if (yf !== "all" && String(item.year) !== yf) continue;
    if (tf !== "all" && item.testament !== tf) continue;
    if (sf === "done" && !isDone) continue;
    if (sf === "unread" && isDone) continue;
    if (q && !item.book.toLowerCase().includes(q) && !item.reading.toLowerCase().includes(q)) continue;

    const wk = item.week || Math.ceil(item.day / 7);
    if (!weeksMap.has(wk)) weeksMap.set(wk, []);
    weeksMap.get(wk).push({ item, isDone });
  }

  container.innerHTML = "";
  if (weeksMap.size === 0) {
    container.innerHTML = '<div class="card muted">No readings match your current filter.</div>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const [wk, entries] of weeksMap.entries()) {
    const firstDate = formatFullDate(entries[0].item.date);
    const lastDate = formatShortDate(entries[entries.length - 1].item.date);

    const card = document.createElement("div");
    card.className = "card week-card";

    const header = document.createElement("div");
    header.className = "week-header";
    header.innerHTML = `
      <span>Week ${wk} · ${firstDate}${entries.length > 1 ? ` – ${lastDate}` : ""}</span>
      <span class="muted small">${entries.length} day${entries.length > 1 ? "s" : ""}</span>
    `;

    const scroll = document.createElement("div");
    scroll.className = "table-scroll";

    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr>
          <th>Day & Date</th>
          <th>Testament</th>
          <th>Reading (Opens YouVersion)</th>
          <th>Verses</th>
          <th>Group Notes</th>
          <th>Status</th>
        </tr>
      </thead>
    `;
    const tbody = document.createElement("tbody");

    for (const { item, isDone } of entries) {
      const tr = document.createElement("tr");
      if (isDone) tr.className = "done-row";
      else if (item.is_weekend) tr.className = "weekend-row";

      const tdDay = document.createElement("td");
      tdDay.innerHTML = `<strong>${formatShortDate(item.date)}</strong> <span class="muted small">Day ${item.day}</span>${
        item.is_weekend ? '<span class="badge badge-weekend">Weekend</span>' : ""
      }`;

      const tdTest = document.createElement("td");
      const b = document.createElement("span");
      b.className = `badge ${item.testament === "Old" ? "badge-old" : "badge-new"}`;
      b.textContent = item.testament;
      tdTest.appendChild(b);

      const tdRead = document.createElement("td");
      if (isPhysicalBible()) {
        const span = document.createElement("span");
        span.textContent = `📖 ${item.reading}`;
        span.style.fontWeight = "600";
        tdRead.appendChild(span);
      } else {
        const a = document.createElement("a");
        a.href = youversionUrl(item);
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = `${item.reading} ↗`;
        a.style.fontWeight = "600";
        a.style.color = "var(--primary)";
        a.style.textDecoration = "none";
        tdRead.appendChild(a);
      }

      const tdVerses = document.createElement("td");
      tdVerses.textContent = item.verses;

      const tdNotes = document.createElement("td");
      const count = groupCounts.get(item.day) || 0;
      tdNotes.textContent = count > 0 ? `${count} note${count > 1 ? "s" : ""}` : "—";

      const tdAction = document.createElement("td");
      const btn = document.createElement("button");
      btn.className = isDone ? "badge badge-done" : "btn-secondary";
      btn.textContent = isDone ? "✓ Completed" : "Write Note & Complete";
      btn.onclick = () => openDayModal(item.day);
      tdAction.appendChild(btn);

      tr.append(tdDay, tdTest, tdRead, tdVerses, tdNotes, tdAction);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    scroll.appendChild(table);
    card.append(header, scroll);
    frag.appendChild(card);
  }
  container.appendChild(frag);
}

function renderGroupProgress() {
  const grid = el("membersGrid");
  const filterSel = el("feedUserFilter");
  const prevFilter = filterSel.value;

  grid.innerHTML = "";
  filterSel.innerHTML = '<option value="all">All Members</option>';

  for (const u of USERS) {
    const opt = document.createElement("option");
    opt.value = u.username;
    opt.textContent = u.display_name;
    filterSel.appendChild(opt);

    const userComps = COMPLETIONS.filter((c) => c.username === u.username);
    const count = userComps.length;
    const pct = ((count / PLAN.length) * 100).toFixed(1);
    const maxDay = userComps.reduce((m, c) => Math.max(m, c.day), 0);

    const card = document.createElement("div");
    card.className = "member-card";
    card.innerHTML = `
      <div class="member-header">
        <span>${u.display_name}</span>
        <span>${count} / ${PLAN.length} (${pct}%)</span>
      </div>
      <div class="progress-wrap" style="margin-bottom:8px;">
        <div class="progress-bar" style="width:${pct}%"></div>
      </div>
      <div class="muted small">${maxDay > 0 ? `Latest day completed: Day ${maxDay}` : "Not started yet"}</div>
    `;
    grid.appendChild(card);
  }

  if ([...filterSel.options].some((o) => o.value === prevFilter)) {
    filterSel.value = prevFilter;
  }

  const feed = el("notesFeed");
  feed.innerHTML = "";
  const chosenUser = filterSel.value;
  const filtered = COMPLETIONS.filter((c) => chosenUser === "all" || c.username === chosenUser);

  if (filtered.length === 0) {
    feed.innerHTML = '<p class="muted">No scripture notes posted yet.</p>';
    return;
  }

  for (const c of filtered.slice(0, 100)) {
    const dayObj = PLAN[c.day - 1];
    const div = document.createElement("div");
    div.className = "note-item";
    div.innerHTML = `
      <div class="note-meta">
        <span><strong>${c.display_name}</strong> · Day ${c.day} (${dayObj ? dayObj.reading : ""})</span>
        <span>${new Date(c.completed_at).toLocaleString()}</span>
      </div>
      ${c.note ? `<div>${escapeHtml(c.note)}</div>` : ""}
      ${c.photo_path ? `<img src="${c.photo_path}" class="note-photo" alt="Uploaded scripture note" />` : ""}
    `;
    feed.appendChild(div);
  }
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[m]));
}

function openDayModal(dayNum) {
  activeModalDay = dayNum;
  pendingPhotoBase64 = null;
  removePhotoFlag = false;
  el("photoInput").value = "";
  el("noteError").classList.add("hidden");

  const item = PLAN[dayNum - 1];
  const badge = el("modalBadge");
  badge.className = `badge ${item.testament === "Old" ? "badge-old" : "badge-new"}`;
  badge.textContent = `${item.testament} Testament`;
  el("modalDayNum").textContent = `Day ${item.day} · ${formatFullDate(item.date)} · ${item.verses} verses`;
  el("modalTitle").textContent = item.reading;
  const modalLink = el("modalYouVersionLink");
  if (isPhysicalBible()) {
    modalLink.classList.add("hidden");
  } else {
    modalLink.classList.remove("hidden");
    modalLink.href = youversionUrl(item);
  }
  el("modalGroupDay").textContent = String(dayNum);

  const myMap = currentUser ? getUserCompletionsMap(currentUser.username) : new Map();
  const myComp = myMap.get(dayNum);
  el("noteInput").value = myComp ? myComp.note : "";
  el("uncompleteBtn").classList.toggle("hidden", !myComp);

  if (myComp && myComp.photo_path) {
    el("photoPreview").src = myComp.photo_path;
    el("photoPreviewWrap").classList.remove("hidden");
    el("clearPhotoBtn").classList.remove("hidden");
  } else {
    el("photoPreviewWrap").classList.add("hidden");
    el("clearPhotoBtn").classList.add("hidden");
  }

  const groupFeed = el("modalGroupNotes");
  const dayNotes = COMPLETIONS.filter((c) => c.day === dayNum);
  groupFeed.innerHTML = "";
  if (dayNotes.length === 0) {
    groupFeed.innerHTML = '<p class="muted">No one has posted a note for this day yet.</p>';
  } else {
    for (const c of dayNotes) {
      const div = document.createElement("div");
      div.className = "note-item";
      div.innerHTML = `
        <div class="note-meta">
          <strong>${c.display_name}</strong>
          <span>${new Date(c.completed_at).toLocaleString()}</span>
        </div>
        ${c.note ? `<div>${escapeHtml(c.note)}</div>` : ""}
        ${c.photo_path ? `<img src="${c.photo_path}" class="note-photo" alt="Uploaded scripture note" />` : ""}
      `;
      groupFeed.appendChild(div);
    }
  }

  el("dayModal").classList.remove("hidden");
}

function closeDayModal() {
  el("dayModal").classList.add("hidden");
  activeModalDay = null;
}

function updateCalendarLinks() {
  const start = el("calStartDate").value || "2027-01-01";
  const time = el("calTime").value || "07:00";
  const duration = el("calDuration").value || "20";
  const alarm = el("calAlarm").value || "0";
  const tr = el("translationSelect").value || "NIV";

  localStorage.setItem("bible_plan_cal_start", start);
  localStorage.setItem("bible_plan_cal_time", time);
  localStorage.setItem("bible_plan_cal_duration", duration);
  localStorage.setItem("bible_plan_cal_alarm", alarm);

  const path = `/api/calendar.ics?start=${encodeURIComponent(start)}&time=${encodeURIComponent(time)}&duration=${encodeURIComponent(duration)}&alarm=${encodeURIComponent(alarm)}&translation=${encodeURIComponent(tr)}`;
  const httpUrl = `${window.location.origin}${path}`;
  const webcalUrl = httpUrl.replace(/^https?:\/\//, "webcal://");

  el("webcalLink").href = webcalUrl;
  el("downloadIcsLink").href = path;
  el("calUrlPreview").textContent = webcalUrl;
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("bible_plan_theme", theme);
  el("themeToggleBtn").textContent = theme === "dark" ? "☀️ Light" : "🌙 Dark";
}

async function init() {
  const savedTheme = localStorage.getItem("bible_plan_theme") || "light";
  applyTheme(savedTheme);
  const savedTr = localStorage.getItem("bible_plan_translation");
  if (savedTr && [...el("translationSelect").options].some((o) => o.value === savedTr)) {
    el("translationSelect").value = savedTr;
  }

  el("themeToggleBtn").addEventListener("click", async () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    if (currentUser) {
      await login(currentUser.display_name, { theme: next }, "auto", false);
    }
  });

  const data = await api("/api/plan");
  PLAN = data.plan;

  el("authNoticeDismiss").addEventListener("click", () => {
    el("authNotice").classList.add("hidden");
  });

  async function handleAuth(mode) {
    const name = el("usernameInput").value.trim();
    if (!name) {
      el("usernameInput").reportValidity();
      return;
    }
    try {
      const prefs = mode === "join"
        ? { translation: el("translationSelect").value, theme: document.documentElement.getAttribute("data-theme") || "light" }
        : {};
      await login(name, prefs, mode, true);
    } catch (err) {
      showAuthNotice(`${mode === "join" ? "Join" : "Sign in"} failed: ${err.message}`, true);
    }
  }

  el("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await handleAuth("signin");
  });

  el("joinBtn").addEventListener("click", async () => {
    await handleAuth("join");
  });

  el("switchUserBtn").addEventListener("click", () => {
    currentUser = null;
    localStorage.removeItem("bible_plan_username");
    el("userChip").classList.add("hidden");
    el("loginForm").classList.remove("hidden");
    el("usernameInput").value = "";
    el("usernameInput").focus();
    renderHero();
    renderSchedule();
  });

  el("translationSelect").addEventListener("change", async () => {
    const tr = el("translationSelect").value;
    localStorage.setItem("bible_plan_translation", tr);
    if (currentUser) {
      await login(currentUser.display_name, { translation: tr }, "auto", false);
    } else {
      renderSchedule();
    }
    updateCalendarLinks();
  });

  for (const btn of document.querySelectorAll(".tab-btn")) {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      el(btn.dataset.tab).classList.add("active");
    });
  }

  ["yearFilter", "testamentFilter", "statusFilter"].forEach((id) =>
    el(id).addEventListener("change", renderSchedule)
  );
  el("searchBox").addEventListener("input", renderSchedule);
  el("feedUserFilter").addEventListener("change", renderGroupProgress);

  el("closeModalBtn").addEventListener("click", closeDayModal);
  el("modalBackdrop").addEventListener("click", closeDayModal);

  el("photoInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        pendingPhotoBase64 = canvas.toDataURL("image/jpeg", 0.82);
        removePhotoFlag = false;
        el("photoPreview").src = pendingPhotoBase64;
        el("photoPreviewWrap").classList.remove("hidden");
        el("clearPhotoBtn").classList.remove("hidden");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  el("clearPhotoBtn").addEventListener("click", () => {
    pendingPhotoBase64 = null;
    removePhotoFlag = true;
    el("photoInput").value = "";
    el("photoPreviewWrap").classList.add("hidden");
    el("clearPhotoBtn").classList.add("hidden");
  });

  el("noteForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = el("noteError");
    errEl.classList.add("hidden");

    if (!currentUser) {
      errEl.textContent = "Please sign in with your username at the top first.";
      errEl.classList.remove("hidden");
      return;
    }
    const note = el("noteInput").value.trim();
    const myComp = getUserCompletionsMap(currentUser.username).get(activeModalDay);
    const hasExistingPhoto = !removePhotoFlag && Boolean(myComp && myComp.photo_path);
    if (!note && !pendingPhotoBase64 && !hasExistingPhoto) {
      errEl.textContent = "Please write a note or attach a photo note before completing the day.";
      errEl.classList.remove("hidden");
      return;
    }

    try {
      await api("/api/complete", {
        method: "POST",
        body: JSON.stringify({
          username: currentUser.username,
          day: activeModalDay,
          note,
          photo_base64: pendingPhotoBase64,
          remove_photo: removePhotoFlag,
        }),
      });
      await refreshProgress();
      openDayModal(activeModalDay);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  el("uncompleteBtn").addEventListener("click", async () => {
    if (!currentUser || !activeModalDay) return;
    await api("/api/complete", {
      method: "DELETE",
      body: JSON.stringify({ username: currentUser.username, day: activeModalDay }),
    });
    await refreshProgress();
    closeDayModal();
  });

  const savedCalStart = localStorage.getItem("bible_plan_cal_start");
  const savedCalTime = localStorage.getItem("bible_plan_cal_time");
  const savedCalDur = localStorage.getItem("bible_plan_cal_duration");
  const savedCalAlarm = localStorage.getItem("bible_plan_cal_alarm");
  if (savedCalStart) el("calStartDate").value = savedCalStart;
  if (savedCalTime) el("calTime").value = savedCalTime;
  if (savedCalDur) el("calDuration").value = savedCalDur;
  if (savedCalAlarm !== null) el("calAlarm").value = savedCalAlarm;

  ["calStartDate", "calTime", "calDuration", "calAlarm"].forEach((id) => {
    el(id).addEventListener("change", updateCalendarLinks);
    el(id).addEventListener("input", updateCalendarLinks);
  });
  el("copyCalUrlBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText(el("calUrlPreview").textContent);
    el("copyCalUrlBtn").textContent = "Copied!";
    setTimeout(() => (el("copyCalUrlBtn").textContent = "Copy Subscription URL"), 1800);
  });

  updateCalendarLinks();

  const savedUser = localStorage.getItem("bible_plan_username");
  if (savedUser) {
    try {
      await login(savedUser, {}, "auto", false);
    } catch {
      await refreshProgress();
    }
  } else {
    await refreshProgress();
  }
}

init();
