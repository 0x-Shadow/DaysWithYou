import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

globalThis.window = globalThis; // sync.js attaches to window
createRequire(import.meta.url)("../sync.js");
const {
  mergeDiary, mergeSettings, makePayload, normalizeRemoteDiary, shouldAutoSync,
  syncOnce, autoSyncGate, resetAutoSyncThrottle,
} = globalThis.DWY.sync;

const realFetch = globalThis.fetch;

const UNCHANGED = "Your local diary was left unchanged.";

test("1. mergeDiary keeps a remote-only entry and a local-only entry (union)", () => {
  const local = [{ id: "local-1", date: "2026-12-01", text: "written here", created: 1 }];
  const remote = [{ id: "remote-1", date: "2026-12-02", text: "written there", created: 2 }];
  const { entries, deleted } = mergeDiary(local, [], remote, []);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((e) => e.id).sort(), ["local-1", "remote-1"]);
  assert.deepEqual(deleted, []);
});

test("2. mergeDiary prefers the copy with the greater updated || created for the same id", () => {
  const newer = { id: "e", date: "2026-12-01", text: "newer", updated: 200, created: 100 };
  const older = { id: "e", date: "2026-12-01", text: "older", updated: 150, created: 100 };
  assert.equal(mergeDiary([newer], [], [older], []).entries[0].text, "newer");
  assert.equal(mergeDiary([older], [], [newer], []).entries[0].text, "newer");

  // falls back to created when updated is absent
  const createdOnly = { id: "f", date: "2026-12-01", text: "created", created: 300 };
  const withUpdated = { id: "f", date: "2026-12-01", text: "updated", updated: 250, created: 100 };
  assert.equal(mergeDiary([createdOnly], [], [withUpdated], []).entries[0].text, "created");
});

test("3. mergeDiary tombstone removes an entry with an older timestamp", () => {
  const { entries } = mergeDiary(
    [{ id: "x", date: "2026-12-01", text: "bye", created: 50 }],
    [],
    [],
    [{ id: "x", deletedAt: 100 }],
  );
  assert.equal(entries.length, 0);
});

test("4. mergeDiary: an entry edited after the deletion resurrects and the tombstone is dropped", () => {
  const { entries, deleted } = mergeDiary(
    [{ id: "x", date: "2026-12-01", text: "edited later", updated: 200, created: 50 }],
    [],
    [],
    [{ id: "x", deletedAt: 100 }],
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, "x");
  assert.equal(deleted.length, 0);
});

test("5. mergeDiary: tombstone on both sides, greater deletedAt wins, the entry stays gone", () => {
  const { entries, deleted } = mergeDiary(
    [{ id: "x", date: "2026-12-01", text: "edit", updated: 150, created: 50 }],
    [{ id: "x", deletedAt: 100 }],
    [],
    [{ id: "x", deletedAt: 200 }],
  );
  assert.equal(entries.length, 0);
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].deletedAt, 200);
});

test("6. mergeSettings: newer updatedAt wins in both orders, title and startDate move together", () => {
  const a = { title: "Phone A", startDate: "2026-01-01", updatedAt: 100 };
  const b = { title: "Phone B", startDate: "2026-02-02", updatedAt: 200 };
  for (const [local, remote] of [[a, b], [b, a]]) {
    const merged = mergeSettings(local, remote);
    assert.equal(merged.title, "Phone B");
    assert.equal(merged.startDate, "2026-02-02");
    assert.equal(merged.updatedAt, 200);
  }
});

test("7. mergeSettings: updatedAt 0 loses to a real timestamp; ties keep local", () => {
  const never = { title: "v1 local", startDate: "2026-01-01", updatedAt: 0 };
  const real = { title: "changed", startDate: "2026-03-03", updatedAt: 1234 };
  assert.equal(mergeSettings(never, real).title, "changed");
  assert.equal(mergeSettings(real, never).title, "changed");

  const tie = mergeSettings(never, { title: "other device", startDate: "2026-04-04", updatedAt: 0 });
  assert.equal(tie.title, "v1 local");
  assert.equal(tie.startDate, "2026-01-01");
  assert.equal(tie.updatedAt, 0);
});

test("8. makePayload sorts entries and deleted by id: differently ordered inputs are byte-identical", () => {
  const settings = { title: "Our Story", startDate: "2026-02-13", updatedAt: 1 };
  const e = (id) => ({ id, date: "2026-12-01", text: `note ${id}`, created: 1 });
  const t = (id) => ({ id, deletedAt: 1 });
  const p1 = makePayload({ settings, entries: [e("b"), e("a"), e("c")], deleted: [t("z"), t("y")] });
  const p2 = makePayload({ settings, entries: [e("c"), e("a"), e("b")], deleted: [t("y"), t("z")] });
  assert.equal(p1, p2);
  assert.deepEqual(JSON.parse(p1).entries.map((x) => x.id), ["a", "b", "c"]);
});

test("9. makePayload emits version 2 and a settings object", () => {
  const parsed = JSON.parse(
    makePayload({
      settings: { title: "Our Story", startDate: "2026-02-13", updatedAt: 7 },
      entries: [],
      deleted: [],
    }),
  );
  assert.equal(parsed.app, "Days With You");
  assert.equal(parsed.version, 2);
  assert.equal(typeof parsed.settings, "object");
  assert.equal(parsed.settings.title, "Our Story");
});

test("10. normalizeRemoteDiary accepts a v1 file (no settings) with updatedAt 0", () => {
  const result = normalizeRemoteDiary({
    app: "Days With You",
    version: 1,
    entries: [{ id: "a", date: "2026-12-01", text: "hi", created: 1 }],
    deleted: [],
  });
  assert.equal(result.settings.updatedAt, 0);
  assert.equal(result.settings.title, "");
  assert.equal(result.entries.length, 1);
});

test("11. normalizeRemoteDiary throws for malformed data, message ending with the unchanged suffix", () => {
  const bad = [
    { app: "Some Other App", entries: [], deleted: [] },
    { app: "Days With You", entries: "not-an-array", deleted: [] },
    { app: "Days With You", entries: [], deleted: "not-an-array" },
    { app: "Days With You", entries: [{ id: "a", date: "2026-12-01" }], deleted: [] },
    { app: "Days With You", entries: [], deleted: [{ id: "x", deletedAt: "never" }] },
  ];
  for (const data of bad) {
    assert.throws(
      () => normalizeRemoteDiary(data),
      (err) => err instanceof Error && err.message.endsWith(UNCHANGED),
      `expected a throw ending with the suffix for: ${JSON.stringify(data)}`,
    );
  }
});

test("12. shouldAutoSync: 29 999 ms fails, exactly 30 000 ms qualifies, lastAt 0 counts as never", () => {
  assert.equal(shouldAutoSync(50_000, 20_001, 30_000), false);
  assert.equal(shouldAutoSync(50_000, 20_000, 30_000), true);
  assert.equal(shouldAutoSync(45_000, 0, 30_000), true);
  // lastAt 0 qualifies even for a small now — the never-attempted rule at policy level
  assert.equal(shouldAutoSync(1_000, 0, 30_000), true);
});

/* ── network layer (mocked fetch — never the real GitHub API) ── */

const OWNER = "0x-Shadow";
const REPO = "diary";
const TOKEN = "ghp_TEST_TOKEN_NOT_REAL";
const REPO_URL = `https://api.github.com/repos/${OWNER}/${REPO}`;
const READ_URL = `${REPO_URL}/contents/days-with-you/diary.json?ref=main`;
const WRITE_URL = `${REPO_URL}/contents/days-with-you/diary.json`;
const SETTINGS = { title: "Our Story", startDate: "2026-02-13", updatedAt: 7 };

const localOf = (entries = [], deleted = []) =>
  ({ owner: OWNER, repo: REPO, token: TOKEN, entries, deleted, settings: SETTINGS });

const toBase64 = (text) => Buffer.from(text, "utf8").toString("base64");
const fromBase64 = (content) => Buffer.from(content, "base64").toString("utf8");

/** Recording mock: pushes {url, method, body} for every request, then asks
    script(url, method, calls) for {status, body} and hands sync.js a plain
    response object exposing .ok, .status and .json(). */
function recordingFetch(calls, script) {
  return async (url, options = {}) => {
    const method = (options.method || "GET").toUpperCase();
    calls.push({ url: String(url), method, body: options.body });
    const { status = 200, body } = script(String(url), method, calls);
    return {
      ok: status >= 200 && status < 300,
      status,
      async json() {
        if (body === undefined) throw new Error("mock response has no JSON body");
        return body;
      },
    };
  };
}

const unexpected = (method, url) =>
  ({ status: 500, body: { message: `unexpected ${method} ${url}` } });

const putsIn = (calls) => calls.filter((c) => c.method === "PUT");

test("13. syncOnce happy path: remote-only entry merges in and exactly one PUT round-trips the merged payload", async () => {
  const calls = [];
  const localEntry = { id: "local-1", date: "2026-12-01", text: "written here", created: 1 };
  const remoteEntry = { id: "remote-1", date: "2026-12-02", text: "written there", created: 2 };
  const remotePayload = makePayload({ settings: SETTINGS, entries: [remoteEntry], deleted: [] });
  const local = localOf([localEntry]);

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: true, default_branch: "main" } };
    }
    if (method === "GET" && url === READ_URL) {
      return { status: 200, body: { content: toBase64(remotePayload), sha: "sha-remote" } };
    }
    if (method === "PUT" && url === WRITE_URL) {
      return { status: 200, body: { content: "pushed", sha: "sha-new" } };
    }
    return unexpected(method, url);
  });

  try {
    const result = await syncOnce(local);

    assert.equal(result.message, "Synced with 0x-Shadow/diary.");
    assert.equal(result.localChanged, true);
    assert.equal(result.remoteChanged, true);
    assert.deepEqual(result.entries.map((e) => e.id), ["local-1", "remote-1"]);
    assert.deepEqual(calls.map((c) => c.method), ["GET", "GET", "PUT"]);

    const put = putsIn(calls)[0];
    assert.equal(put.url, WRITE_URL);
    const body = JSON.parse(put.body);
    assert.equal(body.message, "Sync Days With You diary");
    assert.equal(body.sha, "sha-remote");
    assert.equal(body.branch, "main");
    assert.equal(
      fromBase64(body.content),
      makePayload({ settings: local.settings, entries: result.entries, deleted: result.deleted }),
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("14. syncOnce refuses a public repository and issues no PUT", async () => {
  const calls = [];
  const local = localOf([{ id: "local-1", date: "2026-12-01", text: "private note", created: 1 }]);

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: false, default_branch: "main" } };
    }
    return unexpected(method, url);
  });

  try {
    await assert.rejects(syncOnce(local), /must be a private GitHub repository/);
    assert.equal(putsIn(calls).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("15. syncOnce surfaces a 401 as the token error and never writes", async () => {
  const calls = [];
  const local = localOf([{ id: "local-1", date: "2026-12-01", text: "private note", created: 1 }]);

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 401, body: { message: "Bad credentials" } };
    }
    return unexpected(method, url);
  });

  try {
    await assert.rejects(syncOnce(local), /rejected this token/);
    assert.equal(putsIn(calls).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("16. syncOnce retries a 409 conflict: re-reads the newer remote, second PUT succeeds", async () => {
  const calls = [];
  const localEntry = { id: "local-1", date: "2026-12-01", text: "from phone A", created: 1 };
  const firstRemote = { id: "remote-1", date: "2026-12-02", text: "first remote", created: 2 };
  const newerRemote = { id: "remote-2", date: "2026-12-03", text: "newer remote", created: 3 };
  const firstPayload = makePayload({ settings: SETTINGS, entries: [firstRemote], deleted: [] });
  const newerPayload = makePayload({ settings: SETTINGS, entries: [newerRemote], deleted: [] });

  let reads = 0;
  let writes = 0;
  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: true, default_branch: "main" } };
    }
    if (method === "GET" && url === READ_URL) {
      reads += 1;
      return {
        status: 200,
        body: {
          content: toBase64(reads === 1 ? firstPayload : newerPayload),
          sha: reads === 1 ? "sha-1" : "sha-2",
        },
      };
    }
    if (method === "PUT" && url === WRITE_URL) {
      writes += 1;
      return writes === 1
        ? { status: 409, body: { message: "Conflict" } }
        : { status: 200, body: { content: "pushed", sha: "sha-3" } };
    }
    return unexpected(method, url);
  });

  try {
    const result = await syncOnce(localOf([localEntry]));

    assert.deepEqual(calls.map((c) => c.method), ["GET", "GET", "PUT", "GET", "PUT"]);
    assert.equal(result.remoteChanged, true);
    assert.ok(
      result.entries.some((e) => e.id === "remote-2"),
      "the newer remote entry must be adopted after the retry",
    );
    const lastPut = putsIn(calls)[putsIn(calls).length - 1];
    assert.equal(JSON.parse(lastPut.body).sha, "sha-2");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("17. syncOnce no-op: an identical remote payload issues no PUT at all", async () => {
  const calls = [];
  const entries = [{ id: "a", date: "2026-12-01", text: "same on both phones", created: 1 }];
  const local = localOf(entries);
  const remotePayload = makePayload({ settings: SETTINGS, entries, deleted: [] });

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: true, default_branch: "main" } };
    }
    if (method === "GET" && url === READ_URL) {
      return { status: 200, body: { content: toBase64(remotePayload), sha: "sha-same" } };
    }
    return unexpected(method, url);
  });

  try {
    const result = await syncOnce(local);

    assert.equal(result.remoteChanged, false);
    assert.equal(result.localChanged, false);
    assert.deepEqual(calls.map((c) => c.method), ["GET", "GET"]);
    assert.equal(putsIn(calls).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("18. syncOnce: a corrupt remote file throws and leaves the local object untouched", async () => {
  const calls = [];
  const local = localOf([{ id: "local-1", date: "2026-12-01", text: "kept safe", created: 1 }]);
  const snapshot = structuredClone(local);
  const corrupt = toBase64('{"app":"Other","entries":[],"deleted":[]}');

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: true, default_branch: "main" } };
    }
    if (method === "GET" && url === READ_URL) {
      return { status: 200, body: { content: corrupt, sha: "sha-corrupt" } };
    }
    return unexpected(method, url);
  });

  try {
    await assert.rejects(syncOnce(local), /left unchanged/);
    assert.deepEqual(local, snapshot);
    assert.equal(putsIn(calls).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

/* ── stateful throttle gate ── */

test("19. autoSyncGate allows the first attempt, then blocks a second call inside the window", () => {
  resetAutoSyncThrottle();
  assert.equal(autoSyncGate(1_000, 30_000), true);
  assert.equal(autoSyncGate(1_001, 30_000), false);
});

test("20. autoSyncGate returns true again once the interval has elapsed", () => {
  resetAutoSyncThrottle();
  assert.equal(autoSyncGate(1_000, 30_000), true); // stamps 1 000
  assert.equal(autoSyncGate(31_000, 30_000), true); // exactly 30 000 ms later
});

test("21. resetAutoSyncThrottle clears the stamp so the next gate call is true again", () => {
  resetAutoSyncThrottle();
  assert.equal(autoSyncGate(40_000, 30_000), true);
  assert.equal(autoSyncGate(40_001, 30_000), false);
  resetAutoSyncThrottle();
  assert.equal(autoSyncGate(40_001, 30_000), true);
});

/* ── pull-on-failure: the merge survives a failed push ── */

test("22. syncOnce: a failed PUT throws with the merged diary (remote-only entry included) on the error", async () => {
  const calls = [];
  const localEntry = { id: "local-1", date: "2026-12-01", text: "written here", created: 1 };
  const remoteEntry = { id: "remote-1", date: "2026-12-02", text: "written there", created: 2 };
  const remotePayload = makePayload({ settings: SETTINGS, entries: [remoteEntry], deleted: [] });

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: true, default_branch: "main" } };
    }
    if (method === "GET" && url === READ_URL) {
      return { status: 200, body: { content: toBase64(remotePayload), sha: "sha-remote" } };
    }
    if (method === "PUT" && url === WRITE_URL) {
      return { status: 403, body: { message: "Resource not accessible by integration" } };
    }
    return unexpected(method, url);
  });

  try {
    await assert.rejects(syncOnce(localOf([localEntry])), (err) => {
      assert.ok(err instanceof Error);
      assert.equal(err.merged.entries.some((e) => e.id === "remote-1"), true);
      assert.deepEqual(
        err.merged.entries.map((e) => e.id).sort(),
        ["local-1", "remote-1"],
      );
      assert.deepEqual(err.merged.deleted, []);
      assert.deepEqual(err.merged.settings, SETTINGS);
      return true;
    });
    assert.equal(putsIn(calls).length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("23. syncOnce: a failure before any merge (repo GET 401) carries no merged diary", async () => {
  const calls = [];
  const local = localOf([{ id: "local-1", date: "2026-12-01", text: "private note", created: 1 }]);

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 401, body: { message: "Bad credentials" } };
    }
    return unexpected(method, url);
  });

  try {
    await assert.rejects(syncOnce(local), (err) => {
      assert.ok(err instanceof Error);
      assert.equal(err.merged, undefined);
      return true;
    });
    assert.equal(putsIn(calls).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("24. syncOnce returns settings merged last-writer-wins from the remote", async () => {
  const calls = [];
  const local = {
    ...localOf([], []),
    settings: { title: "Old", startDate: "2026-01-01", updatedAt: 1 },
  };
  const remotePayload = makePayload({
    settings: { title: "New", startDate: "2026-02-13", updatedAt: 2 },
    entries: [],
    deleted: [],
  });

  globalThis.fetch = recordingFetch(calls, (url, method) => {
    if (method === "GET" && url === REPO_URL) {
      return { status: 200, body: { private: true, default_branch: "main" } };
    }
    if (method === "GET" && url === READ_URL) {
      return { status: 200, body: { content: toBase64(remotePayload), sha: "sha-remote" } };
    }
    if (method === "PUT" && url === WRITE_URL) {
      return { status: 200, body: { content: "pushed", sha: "sha-new" } };
    }
    return unexpected(method, url);
  });

  try {
    const result = await syncOnce(local);

    assert.equal(result.settings.title, "New");
    assert.equal(result.settings.startDate, "2026-02-13");
    assert.equal(result.localChanged, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});
