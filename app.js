/* ═══════════════════════════════════════════
   Days With You — app logic
   Countdown · daily diary · settings (localStorage)
   ═══════════════════════════════════════════ */
(() => {
  "use strict";

  /* ── constants & state ─────────────────── */
  const KEYS = { start: "dwy.startDate", title: "dwy.title", entries: "dwy.entries" };
  const DEFAULT_START = "2026-02-13";          // 13/02/2026
  const DEFAULT_TITLE = "Days With You";
  const DAY = 86400000;
  const MILESTONE_DAYS = [
    50, 100, 150, 200, 250, 300, 365, 400, 500, 600, 730,
    800, 900, 1000, 1095, 1460, 1825, 2555, 3650,
  ];

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : v; }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch { /* private mode */ }
    },
  };

  const state = {
    start: store.get(KEYS.start, DEFAULT_START),
    title: store.get(KEYS.title, DEFAULT_TITLE),
    entries: loadEntries(),
    editingId: null,
    installPrompt: null,
  };

  function loadEntries() {
    try {
      const raw = JSON.parse(store.get(KEYS.entries, "[]"));
      if (!Array.isArray(raw)) return [];
      return raw.filter(e => e && typeof e.id === "string" &&
        typeof e.date === "string" && typeof e.text === "string");
    } catch { return []; }
  }
  const saveEntries = () => store.set(KEYS.entries, JSON.stringify(state.entries));

  /* ── tiny helpers ──────────────────────── */
  const $ = id => document.getElementById(id);
  const pad = n => String(n).padStart(2, "0");

  /** Write to the DOM only when the value actually changed — the countdown
      ticks every second and gratuitous writes cause visible flicker. */
  const setText = (id, text) => {
    const el = $(id);
    if (el && el.textContent !== text) el.textContent = text;
  };
  let lastChipDays = null;   // chips only rebuild when the day count changes

  /** Parse "YYYY-MM-DD" as a LOCAL date (never UTC). */
  function parseDate(s) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  function todayISO(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }
  function daysBetween(a, b) {          // whole days from a (midnight) to b
    return Math.floor((startOfDay(b) - startOfDay(a)) / DAY);
  }
  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function formatDateLong(dateStr) {
    return parseDate(dateStr).toLocaleDateString(undefined,
      { day: "numeric", month: "long", year: "numeric" });
  }
  function formatDateDay(date) {        // "Today" / "Yesterday" / "Fri, 13 Feb 2026"
    const diff = daysBetween(date, new Date());
    if (diff === 0) return "Today";
    if (diff === 1) return "Yesterday";
    return date.toLocaleDateString(undefined,
      { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function monthsBetween(a, b) {
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) m--;
    return Math.max(0, m);
  }
  function plural(n, word) { return `${n} ${word}${n === 1 ? "" : "s"}`; }

  /* ── countdown ─────────────────────────── */
  function renderCountdown() {
    const start = parseDate(state.start);
    const now = new Date();
    const future = startOfDay(start) > startOfDay(now);

    setText("hero-eyebrow", future ? "our story begins" : "together since");
    setText("hero-date", formatDateLong(state.start));
    setText("app-subtitle",
      (future ? "starts " : "since ") + formatDateLong(state.start));

    // postage-stamp date in the letterhead
    {
      const sd = parseDate(state.start);
      const p2 = n => String(n).padStart(2, "0");
      setText("stamp-date",
        `${p2(sd.getDate())}·${p2(sd.getMonth() + 1)}·${String(sd.getFullYear()).slice(2)}`);
    }

    if (future) {
      const remain = start - now;
      const daysLeft = Math.ceil(remain / DAY);
      setText("day-number", String(daysLeft));
      setText("day-caption", daysLeft === 1 ? "day until we start" : "days until we start");
      setText("live-h", pad(Math.floor(remain / 3600000) % 24));
      setText("live-m", pad(Math.floor(remain / 60000) % 60));
      setText("live-s", pad(Math.floor(remain / 1000) % 60));
      setText("since-line", formatDateLong(state.start));
      $("milestone-next").hidden = true;
      $("milestone-chips").hidden = true;
      lastChipDays = null;
      return;
    }

    const elapsed = now - start;
    const days = Math.floor(elapsed / DAY);
    const rem = elapsed - days * DAY;

    setText("day-number", String(days));
    setText("day-caption", days === 1 ? "day together" : "days together");
    setText("live-h", pad(Math.floor(rem / 3600000)));
    setText("live-m", pad(Math.floor(rem / 60000) % 60));
    setText("live-s", pad(Math.floor(rem / 1000) % 60));

    const weeks = Math.floor(days / 7);
    const months = monthsBetween(start, now);
    const parts = [`Today is day ${days + 1}`];
    if (weeks >= 1) parts.push(plural(weeks, "week"));
    if (months >= 1) parts.push(plural(months, "month"));
    setText("since-line", parts.join("  ·  "));

    renderMilestone(days, start, now);
    renderChips(days);
  }

  function renderMilestone(days, start, now) {
    const events = [];

    // next 100-day block
    const next100 = (Math.floor(days / 100) + 1) * 100;
    const prev100 = Math.floor(days / 100) * 100;
    events.push({
      date: addDays(start, next100),
      label: `${next100} days together`,
      progress: days >= 100 ? ((days - prev100) / 100) * 100 : (days / 100) * 100,
    });

    // monthiversary (same day-of-month), skip if the month can't hold that day
    const dom = start.getDate();
    let m = new Date(now.getFullYear(), now.getMonth(), dom);
    if (startOfDay(m) <= startOfDay(now)) m = new Date(now.getFullYear(), now.getMonth() + 1, dom);
    if (m.getDate() === dom) {
      const months = monthsBetween(start, m);
      if (months > 0) {
        let prev = new Date(m.getFullYear(), m.getMonth() - 1, dom);
        if (prev.getDate() !== dom) prev = start;   // short-month fallback
        events.push({
          date: m,
          label: `${plural(months, "month")} together`,
          progress: Math.min(100, ((now - prev) / (m - prev)) * 100),
        });
      }
    }

    // year anniversary
    let y = new Date(now.getFullYear(), start.getMonth(), start.getDate());
    if (startOfDay(y) <= startOfDay(now)) y = new Date(now.getFullYear() + 1, start.getMonth(), start.getDate());
    const years = y.getFullYear() - start.getFullYear();
    if (years > 0) {
      const prev = new Date(y.getFullYear() - 1, start.getMonth(), start.getDate());
      events.push({
        date: y,
        label: `${plural(years, "year")} together`,
        progress: Math.min(100, ((now - prev) / (y - prev)) * 100),
      });
    }

    // dedupe same-day events, pick the nearest
    const seen = new Set();
    const upcoming = events
      .filter(e => { const k = e.date.toDateString(); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => a.date - b.date)[0];

    if (!upcoming) { $("milestone-next").hidden = true; return; }
    $("milestone-next").hidden = false;

    const inDays = daysBetween(now, upcoming.date);
    setText("ms-name", upcoming.label);
    setText("ms-in", inDays === 0 ? "today ♥" :
      inDays === 1 ? "tomorrow" : `in ${plural(inDays, "day")}`);
    const width = `${Math.max(3, Math.min(100, upcoming.progress))}%`;
    const fill = $("ms-progress");
    if (fill.style.width !== width) fill.style.width = width;
  }

  function renderChips(days) {
    if (days === lastChipDays) return;   // no rebuild → no animation replay/flicker
    lastChipDays = days;
    const box = $("milestone-chips");
    box.hidden = false;
    const reached = MILESTONE_DAYS.filter(m => m <= days);
    const recent = reached.slice(-8);          // show the latest few
    box.textContent = "";
    for (const m of recent) {
      const chip = document.createElement("span");
      chip.className = "chip" + (m % 365 === 0 ? " gold" : "");
      chip.textContent = m % 365 === 0 && m >= 365
        ? `♥ ${m / 365} year${m > 365 ? "s" : ""}`
        : `✓ ${m} days`;
      box.appendChild(chip);
    }
    if (reached.length > recent.length) {
      const more = document.createElement("span");
      more.className = "chip";
      more.textContent = `+${reached.length - recent.length} earlier`;
      box.appendChild(more);
    }
  }

  /* ── diary ─────────────────────────────── */
  function sortedEntries() {
    return [...state.entries].sort((a, b) =>
      b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  }

  function renderDiary() {
    const timeline = $("timeline");
    const list = sortedEntries();
    timeline.textContent = "";
    $("diary-empty").hidden = list.length > 0;

    let currentDate = null;
    for (const entry of list) {
      if (entry.date !== currentDate) {
        currentDate = entry.date;
        const group = document.createElement("div");
        group.className = "day-group";
        const label = document.createElement("div");
        label.className = "day-label";
        label.textContent = formatDateDay(parseDate(entry.date));
        group.appendChild(label);
        timeline.appendChild(group);
      }
      const group = timeline.lastElementChild;

      const card = document.createElement("article");
      card.className = "entry";
      const text = document.createElement("p");
      text.textContent = entry.text;
      card.appendChild(text);

      const actions = document.createElement("div");
      actions.className = "entry-actions";

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "link-btn";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => startEdit(entry.id));

      const del = document.createElement("button");
      del.type = "button";
      del.className = "link-btn del";
      del.textContent = "Delete";
      del.addEventListener("click", () => {
        if (!confirm("Delete this entry? This cannot be undone.")) return;
        state.entries = state.entries.filter(e => e.id !== entry.id);
        saveEntries();
        if (state.editingId === entry.id) resetForm();
        renderDiary();
      });

      actions.append(edit, del);
      card.appendChild(actions);
      group.appendChild(card);
    }
  }

  function startEdit(id) {
    const entry = state.entries.find(e => e.id === id);
    if (!entry) return;
    state.editingId = id;
    $("entry-date").value = entry.date;
    $("entry-text").value = entry.text;
    $("form-title").textContent = "Edit entry";
    $("entry-submit").textContent = "Update";
    $("entry-cancel").hidden = false;
    showView("diary");
    $("entry-text").focus();
    $("entry-text").scrollIntoView({ behavior: "smooth", block: "center" });
    updateCharCount();
  }

  function resetForm() {
    state.editingId = null;
    $("entry-form").reset();
    $("entry-date").value = todayISO();
    $("form-title").textContent = "New entry";
    $("entry-submit").textContent = "Save entry";
    $("entry-cancel").hidden = true;
    updateCharCount();
  }

  function updateCharCount() {
    const len = $("entry-text").value.length;
    $("char-count").textContent = len > 3600 ? `${len}/4000` : "";
  }

  function initDiary() {
    $("entry-date").value = todayISO();
    $("entry-date").max = todayISO(addDays(new Date(), 3650));

    $("entry-form").addEventListener("submit", ev => {
      ev.preventDefault();
      const date = $("entry-date").value;
      const text = $("entry-text").value.trim();
      if (!date || !text) return;

      if (state.editingId) {
        const entry = state.entries.find(e => e.id === state.editingId);
        if (entry) { entry.date = date; entry.text = text; entry.updated = Date.now(); }
      } else {
        state.entries.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          date, text, created: Date.now(),
        });
      }
      saveEntries();
      resetForm();
      renderDiary();
    });

    $("entry-cancel").addEventListener("click", resetForm);
    $("entry-text").addEventListener("input", updateCharCount);
  }

  /* ── settings ──────────────────────────── */
  function initSettings() {
    const setTitle = $("set-title");
    const setStart = $("set-start");
    setTitle.value = state.title;
    setStart.value = state.start;

    setTitle.addEventListener("change", () => {
      state.title = setTitle.value.trim() || DEFAULT_TITLE;
      store.set(KEYS.title, state.title);
      applyTitle();
    });
    setStart.addEventListener("change", () => {
      if (!setStart.value) return;
      state.start = setStart.value;
      store.set(KEYS.start, state.start);
      renderCountdown();
    });

    $("btn-export").addEventListener("click", exportDiary);
    $("import-file").addEventListener("change", importDiary);
    $("btn-clear").addEventListener("click", () => {
      if (!state.entries.length) { alert("Your diary is already empty."); return; }
      if (!confirm(`Delete ALL ${state.entries.length} entries? This cannot be undone.`)) return;
      state.entries = [];
      saveEntries();
      resetForm();
      renderDiary();
    });

    // install prompt (Android/Chrome/Edge; iOS uses the Share sheet — see hint)
    window.addEventListener("beforeinstallprompt", ev => {
      ev.preventDefault();
      state.installPrompt = ev;
      $("btn-install").hidden = false;
      $("install-fallback").hidden = true;
    });
    $("btn-install").addEventListener("click", async () => {
      const ev = state.installPrompt;
      if (!ev) {
        // no live prompt (expired / not installable here) → manual instructions
        $("btn-install").hidden = true;
        $("install-fallback").hidden = false;
        return;
      }
      try {
        ev.prompt();
        const res = await ev.userChoice;   // "accepted" | "dismissed"
        state.installPrompt = null;
        if (res && res.outcome === "accepted") {
          $("btn-install").hidden = true;
          $("install-fallback").hidden = true;
        }
      } catch (err) {
        // the deferred prompt went stale — fall back to manual instructions
        state.installPrompt = null;
        $("btn-install").hidden = true;
        $("install-fallback").hidden = false;
      }
    });
    window.addEventListener("appinstalled", () => {
      $("btn-install").hidden = true;
      $("install-fallback").hidden = true;
    });
  }

  function exportDiary() {
    const payload = {
      app: "Days With You", version: 1, title: state.title,
      startDate: state.start, exportedAt: new Date().toISOString(),
      entries: state.entries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `days-with-you-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function importDiary(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data || !Array.isArray(data.entries)) throw new Error("bad file");
        const clean = data.entries.filter(e => e && typeof e.date === "string" &&
          typeof e.text === "string");
        const msg = `Import ${clean.length} entries? This replaces the current diary.`;
        if (!confirm(msg)) return;
        state.entries = clean;
        saveEntries();
        resetForm();
        renderDiary();
        alert(`Imported ${clean.length} entries. ♥`);
      } catch {
        alert("That file doesn't look like a Days With You backup.");
      }
    };
    reader.readAsText(file);
  }

  /* ── navigation ────────────────────────── */
  const VIEWS = ["home", "diary", "settings"];

  function showView(name, updateHash = true) {
    if (!VIEWS.includes(name)) name = "home";
    for (const v of VIEWS) {
      $(`view-${v}`).classList.toggle("active", v === name);
    }
    for (const tab of document.querySelectorAll(".tab")) {
      tab.classList.toggle("active", tab.dataset.view === name);
    }
    if (updateHash) history.replaceState(null, "", `#${name}`);
    window.scrollTo({ top: 0 });
  }

  function initNav() {
    for (const tab of document.querySelectorAll(".tab")) {
      tab.addEventListener("click", () => showView(tab.dataset.view));
    }
    window.addEventListener("hashchange", () => showView(location.hash.slice(1), false));
  }

  function applyTitle() {
    document.title = state.title;
    $("app-title").textContent = state.title;
  }

  /* ── boot ──────────────────────────────── */
  function init() {
    applyTitle();
    initNav();
    initDiary();
    initSettings();
    renderDiary();
    renderCountdown();
    setInterval(renderCountdown, 1000);
    showView(location.hash.slice(1) || "home", false);

    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      // Reload once when an UPDATED service worker takes over, so shell changes
      // reach the user — but never on the very first install (avoids reload loops).
      let controlled = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (controlled) location.reload();
        controlled = true;
      });
      navigator.serviceWorker.register("sw.js").catch(() => { /* offline support unavailable */ });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
