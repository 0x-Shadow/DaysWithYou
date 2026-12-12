/* sync.js — pure sync core + GitHub network layer for Days With You.
   Merges, payload building, remote-file validation, the syncOnce network
   entry point and the auto-sync throttle. Classic script; must never touch
   document, localStorage or UI state — it only attaches to window.DWY. */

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
    // lastAt === 0 means no automatic attempt has ever run and always qualifies.
    if (lastAt === 0) return true;
    return now - lastAt >= minInterval;
  }

  /* ── auto-sync throttle (stateful wrapper over shouldAutoSync) ── */
  let lastAutoSyncAt = 0; // 0 = no automatic attempt has run yet

  function autoSyncGate(now, minInterval) {
    if (!shouldAutoSync(now, lastAutoSyncAt, minInterval)) return false;
    lastAutoSyncAt = now;
    return true;
  }

  function resetAutoSyncThrottle() {
    lastAutoSyncAt = 0; // test hook
  }

  /* ── GitHub network layer ───────────────── */
  const GITHUB_API = "https://api.github.com";
  const GITHUB_FILE = "days-with-you/diary.json";

  function githubHeaders(token, json = false) {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (json) headers["Content-Type"] = "application/json";
    return headers;
  }

  async function githubJson(url, token, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers: { ...githubHeaders(token, Boolean(options.body)), ...options.headers },
      });
    } catch {
      throw new Error("Couldn't reach GitHub. Check your connection and try again.");
    }

    let payload = null;
    try { payload = await response.json(); } catch { /* handled below */ }
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error("GitHub rejected this token. Check it or create a new one.");
      }
      if (response.status === 403) {
        throw new Error("GitHub denied access. Check the token's repository and Contents permissions.");
      }
      if (response.status === 404) {
        throw new Error("GitHub couldn't find that repository or diary file. Check the owner and repository name.");
      }
      if (response.status === 409 || response.status === 422) {
        const conflict = new Error("The diary changed on another phone. Retrying with the latest copy.");
        conflict.code = "conflict";
        throw conflict;
      }
      throw new Error(payload && typeof payload.message === "string"
        ? `GitHub couldn't sync the diary: ${payload.message}`
        : `GitHub couldn't sync the diary (HTTP ${response.status}).`);
    }
    return payload;
  }

  function githubDiaryUrl(owner, repo, branch) {
    const file = GITHUB_FILE.split("/").map(encodeURIComponent).join("/");
    return `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}` +
      `/contents/${file}?ref=${encodeURIComponent(branch)}`;
  }

  function decodeBase64Utf8(content) {
    const binary = atob(content.replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function encodeBase64Utf8(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }

  async function readGitHubDiary(owner, repo, token, branch) {
    const url = githubDiaryUrl(owner, repo, branch);
    let response;
    try {
      response = await fetch(url, { headers: githubHeaders(token) });
    } catch {
      throw new Error("Couldn't reach GitHub. Check your connection and try again.");
    }
    if (response.status === 404) {
      return { data: { settings: normalizeSettings({}), entries: [], deleted: [] }, sha: null };
    }
    let result;
    try { result = await response.json(); } catch { result = null; }
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error("GitHub rejected this token. Check it or create a new one.");
      }
      if (response.status === 403) {
        throw new Error("GitHub denied access. Check the token's repository and Contents permissions.");
      }
      throw new Error("Couldn't read the diary from GitHub. Check the repository and token permissions.");
    }
    if (!result || typeof result.content !== "string" || typeof result.sha !== "string") {
      throw new Error("GitHub returned an unreadable diary file. Your local diary was left unchanged.");
    }
    let parsed;
    try {
      parsed = JSON.parse(decodeBase64Utf8(result.content));
    } catch {
      throw new Error("The GitHub diary file is damaged or unreadable. Your local diary was left unchanged.");
    }
    return { data: normalizeRemoteDiary(parsed), sha: result.sha };
  }

  /** One full sync: pull the repo, merge remote into the passed-in local
      state (settings merged last-writer-wins alongside entries), push only
      when the merged payload differs from the remote one. Never touches DOM
      or storage. */
  async function syncOnce(local) {
    const { owner, repo, token, entries, deleted, settings } = local;
    const message = `Synced with ${owner}/${repo}.`;
    const repoUrl = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const path = GITHUB_FILE.split("/").map(encodeURIComponent).join("/");
    const putUrl = `${repoUrl}/contents/${path}`;

    const repoInfo = await githubJson(repoUrl, token);
    if (!repoInfo || repoInfo.private !== true) {
      throw new Error("For your privacy, this must be a private GitHub repository. Your diary was not uploaded.");
    }
    const branch = typeof repoInfo.default_branch === "string" && repoInfo.default_branch
      ? repoInfo.default_branch : "main";

    const localPayload = makePayload({ settings, entries, deleted });
    const syncResult = (merged, localChanged, remoteChanged) =>
      ({ entries: merged.entries, deleted: merged.deleted, settings: merged.settings, localChanged, remoteChanged, message });

    for (let attempt = 0; ; attempt++) {
      const remote = await readGitHubDiary(owner, repo, token, branch);
      const merged = {
        ...mergeDiary(entries, deleted, remote.data.entries, remote.data.deleted),
        settings: mergeSettings(settings, remote.data.settings),
      };
      const mergedPayload = makePayload(merged);
      const localChanged = mergedPayload !== localPayload;

      // Nothing new on either side: skip the commit (no rate-limit burn).
      if (mergedPayload === makePayload(remote.data)) {
        return syncResult(merged, localChanged, false);
      }

      try {
        await githubJson(putUrl, token, {
          method: "PUT",
          body: JSON.stringify({
            message: "Sync Days With You diary",
            content: encodeBase64Utf8(mergedPayload),
            ...(remote.sha ? { sha: remote.sha } : {}),
            branch,
          }),
        });
        return syncResult(merged, localChanged, true);
      } catch (error) {
        // The read and merge already succeeded, so carry them on the error:
        // the caller may still show the other phone's notes when the push fails.
        if (error && typeof error === "object") {
          error.merged = { entries: merged.entries, deleted: merged.deleted, settings: merged.settings };
        }
        // 409/422: someone else wrote between our read and write — re-read
        // and re-merge, at most 3 attempts, then surface the conflict.
        if (error.code !== "conflict" || attempt === 2) throw error;
      }
    }
  }

  window.DWY = window.DWY || {};
  window.DWY.sync = {
    mergeDiary, mergeSettings, makePayload, normalizeRemoteDiary, shouldAutoSync,
    autoSyncGate, resetAutoSyncThrottle, syncOnce,
  };
})();
