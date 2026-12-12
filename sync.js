/* sync.js — pure sync core for Days With You.
   Merges, payload building, remote-file validation and the auto-sync
   throttle policy. Classic script; must never touch document,
   localStorage or UI state — it only attaches to window.DWY. */

(function () {
  "use strict";

  const APP = "Days With You";
  const UNCHANGED = "Your local diary was left unchanged.";

  function entryTimestamp(entry) {
    return Number(entry.updated || entry.created || 0);
  }

  function mergeDiary(entriesA, deletedA, entriesB, deletedB) {
    const entries = new Map();
    for (const entry of [...entriesA, ...entriesB]) {
      const previous = entries.get(entry.id);
      if (!previous || entryTimestamp(entry) >= entryTimestamp(previous)) {
        entries.set(entry.id, entry);
      }
    }

    const deleted = new Map();
    for (const item of [...deletedA, ...deletedB]) {
      const previous = deleted.get(item.id);
      if (!previous || Number(item.deletedAt) > Number(previous.deletedAt)) {
        deleted.set(item.id, item);
      }
    }

    for (const [id, item] of deleted) {
      const entry = entries.get(id);
      if (entry && entryTimestamp(entry) > Number(item.deletedAt)) {
        deleted.delete(id);
      } else {
        entries.delete(id);
      }
    }

    return { entries: [...entries.values()], deleted: [...deleted.values()] };
  }

  /** Coerce a settings object to known types; anything wrong defaults out
      so a malformed value can never win a last-writer-wins comparison. */
  function normalizeSettings(s) {
    const src = s && typeof s === "object" ? s : {};
    const updatedAt = Number(src.updatedAt);
    return {
      title: typeof src.title === "string" ? src.title : "",
      startDate: typeof src.startDate === "string" ? src.startDate : "",
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
    };
  }

  function mergeSettings(local, remote) {
    const l = normalizeSettings(local);
    const r = normalizeSettings(remote);
    return r.updatedAt > l.updatedAt ? r : l; // ties keep local
  }

  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  function makePayload({ settings, entries, deleted }) {
    return JSON.stringify(
      {
        app: APP,
        version: 2,
        settings,
        entries: [...entries].sort(byId),
        deleted: [...deleted].sort(byId),
      },
      null,
      2,
    );
  }

  function normalizeRemoteDiary(data) {
    if (!data || typeof data !== "object") {
      throw new Error(`This diary file could not be read. ${UNCHANGED}`);
    }
    if (data.app !== APP) {
      throw new Error(`This file was not created by Days With You. ${UNCHANGED}`);
    }
    if (!Array.isArray(data.entries)) {
      throw new Error(`This diary file has no list of notes. ${UNCHANGED}`);
    }
    if (!Array.isArray(data.deleted)) {
      throw new Error(`This diary file has no list of deletions. ${UNCHANGED}`);
    }
    for (const entry of data.entries) {
      if (
        !entry ||
        typeof entry.id !== "string" ||
        typeof entry.date !== "string" ||
        typeof entry.text !== "string"
      ) {
        throw new Error(`This diary file contains an unreadable note. ${UNCHANGED}`);
      }
    }
    for (const item of data.deleted) {
      if (!item || typeof item.id !== "string" || !Number.isFinite(Number(item.deletedAt))) {
        throw new Error(`This diary file contains an unreadable deletion. ${UNCHANGED}`);
      }
    }
    return {
      settings: normalizeSettings(data.settings),
      entries: data.entries,
      deleted: data.deleted,
    };
  }

  function shouldAutoSync(now, lastAt, minInterval) {
    return now - lastAt >= minInterval;
  }

  window.DWY = window.DWY || {};
  window.DWY.sync = { mergeDiary, mergeSettings, makePayload, normalizeRemoteDiary, shouldAutoSync };
})();
