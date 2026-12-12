# Finish GitHub Diary Sync — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing GitHub-backed diary sync actually work across two phones — automatic sync on open/foreground, title + start date synced with the diary, honest UI copy, README setup docs, and real test coverage.

**Architecture:** Extract all sync logic out of `app.js` into a new dependency-free `sync.js` that exposes `window.DWY.sync` — pure merge/validation functions plus one network entry point `syncOnce()`. `app.js` keeps only state, DOM and status text. Pure logic and the network path are unit-tested in Node with a mocked `fetch`; the browser harness (`test.html`) covers the DOM wiring.

**Tech Stack:** Vanilla ES2020+ JavaScript, no build step, no dependencies. Node's built-in `node --test` runner for automated tests. Existing `test.html` iframe harness for browser tests.

**Spec:** `docs/superpowers/specs/2026-12-12-github-diary-sync-design.md` — the plan argues from the spec; executors read both.

## Global Constraints

- **No dependencies, no build step.** Vanilla HTML/CSS/JS only. Nothing may be added to `package.json` (the repo has none) and `node_modules` must never appear in the repo.
- **Verification tooling lives outside the repo**, in `/tmp/opencode/dwy-verify/`. It is a test aid, not a project dependency.
- **Never print, commit, or log a real token.** Tests use the literal placeholder `ghp_TEST_TOKEN_NOT_REAL`. Documentation must never ask a user to paste a token anywhere but the Settings field.
- **The service worker's `CACHE` must be bumped** whenever a shell file changes: `dwy-v5` → `dwy-v6` (Task 3 only; do not bump again in later tasks).
- **`sync.js` must not touch `document`, `localStorage`, or UI state.** `app.js` must not build GitHub URLs, encode base64, or decide a merge winner.
- **Copy rules (verbatim from the spec):** every sync failure surfaced to the user ends with `Your diary is still saved on this phone.` unless the message already contains `left unchanged`, `was not uploaded`, or `still saved on this phone`. Every refusal to touch a malformed remote file ends with `Your local diary was left unchanged.`
- **All existing tests must keep passing.** `test.html` currently ends `[done]` with 11 PASS and 0 FAIL.
- **No test may contact the real GitHub API.** Every network assertion uses a mocked `fetch`.

## Review Focus

Failure modes the spec implies that most need a human's eye, each pinned to the task that owns it:

1. **A public repository receives diary data** — the spec's one hard security gate. Pinned in Task 2: `syncOnce` against a repo reporting `private: false` must throw, and the recorded call log must contain zero `PUT` requests.
2. **Local diary destroyed by a malformed remote file** — a bad file must never be able to overwrite good local data. Pinned in Task 2: `syncOnce` with a corrupt payload throws, and the `local` object passed in is deep-equal to a snapshot taken before the call.
3. **A note deleted on one phone comes back (or a live note vanishes)** — tombstone vs. later edit. Pinned in Task 1: `mergeDiary` tombstone cases (deletes older entry, resurrects after a newer edit, stays deleted when both sides delete).
4. **An older phone clobbers newer settings** — last-writer-wins must hold in both directions and across v1 files. Pinned in Task 1: `mergeSettings` newer-wins both orders, plus the `updatedAt: 0` vs. real-timestamp case.
5. **App-switching hammers GitHub, or every open creates a commit** — throttle and no-op push. Pinned in Task 2: `shouldAutoSync` boundary at exactly 30 000 ms, `autoSyncGate` stamps its timestamp, and `syncOnce` returns `remoteChanged: false` with zero `PUT` calls when remote already equals merged state.

---

### Task 1: `sync.js` — pure core (merges, payload, validation, throttle policy)

**Files:**
- Create: `sync.js`
- Test: `tests/sync.test.mjs`

**Interfaces:**
- Consumes: nothing (first task).
- Produces (all on `window.DWY.sync`, used by every later task):
  - `mergeDiary(entriesA, deletedA, entriesB, deletedB)` → `{ entries, deleted }`
  - `mergeSettings(local, remote)` → `{ title, startDate, updatedAt }`
  - `makePayload({ settings, entries, deleted })` → JSON `string`
  - `normalizeRemoteDiary(data)` → `{ settings, entries, deleted }`, throws `Error`
  - `shouldAutoSync(now, lastAt, minInterval)` → `boolean`

- [ ] **Step 1: Write the failing test file `tests/sync.test.mjs`**

Load the classic script into Node and grab the namespace:

```js
import { createRequire } from "node:module";
globalThis.window = globalThis;          // sync.js attaches to window
createRequire(import.meta.url)("../sync.js");
const { mergeDiary, mergeSettings, makePayload, normalizeRemoteDiary,
        shouldAutoSync } = globalThis.DWY.sync;
```

Twelve `test()` blocks — one per numbered check below — using `node:test` + `node:assert/strict`:

1. `mergeDiary` keeps a remote-only entry and a local-only entry (union, 2 results).
2. `mergeDiary` prefers the copy with the greater `updated || created` for the same id.
3. `mergeDiary` tombstone: `{id:"x", deletedAt:100}` removes an entry with timestamp 50.
4. `mergeDiary` tombstone: an entry with `updated: 200` **survives** a tombstone at `deletedAt: 100` (resurrect), and the tombstone is dropped from `deleted`.
5. `mergeDiary`: tombstone on both sides with the greater `deletedAt` wins; the entry stays gone.
6. `mergeSettings`: `{updatedAt: 200}` beats `{updatedAt: 100}` **in both argument orders**, and both `title` and `startDate` move together.
7. `mergeSettings`: `{updatedAt: 0}` (v1 / never-changed local) loses to a real timestamp and **ties keep local** (`{updatedAt: 0}` vs `{updatedAt: 0}` returns the local object's values).
8. `makePayload` sorts `entries` and `deleted` by `id`, so two differently-ordered inputs produce byte-identical strings.
9. `makePayload` emits `"version": 2` and a `settings` object.
10. `normalizeRemoteDiary` accepts a v1 file (no `settings`) and yields `settings.updatedAt === 0`.
11. `normalizeRemoteDiary` **throws** (message ending `Your local diary was left unchanged.`) for: `app` not `"Days With You"`, non-array `entries`, an entry missing `text`, a tombstone with a non-finite `deletedAt`.
12. `shouldAutoSync` returns `false` at `now - lastAt === 29_999`, `true` at exactly `30_000`, and `true` when `lastAt === 0`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/sync.test.mjs`
Expected: FAIL — `Cannot read properties of undefined (reading 'mergeDiary')` (file and/or namespace missing).

- [ ] **Step 3: Implement `sync.js`**

Top-level IIFE, `"use strict"`, ending with `window.DWY = window.DWY || {}; window.DWY.sync = { … }`. No `document`, no `localStorage`, no `fetch` in this task.

- `entryTimestamp(entry)` → `Number(entry.updated || entry.created || 0)` (moved from `app.js:82`).
- `mergeDiary` — move the existing `mergeDiaryData` body from `app.js:86-113` verbatim; it already satisfies tests 1-5.
- `normalizeSettings(s)` (private) → `{ title, startDate, updatedAt }` with defaults `""`, `""`, `0` when fields are the wrong type; `updatedAt` via `Number(...)`, non-finite → `0`.
- `mergeSettings(local, remote)` → return whichever side has the greater `updatedAt`, ties return `local`.
- `makePayload({settings, entries, deleted})` → `JSON.stringify({ app: "Days With You", version: 2, settings, entries: [...entries].sort(byId), deleted: [...deleted].sort(byId) }, null, 2)`.
- `normalizeRemoteDiary(data)` → validation exactly as test 11 pins it; returns `{ settings: normalizeSettings(data.settings), entries, deleted }`.
- `shouldAutoSync(now, lastAt, minInterval)` → `now - lastAt >= minInterval`.

Error message constant: `const UNCHANGED = "Your local diary was left unchanged.";` — every throw from `normalizeRemoteDiary` ends with it.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/sync.test.mjs`
Expected: PASS — `# pass 12`, `# fail 0`.

- [ ] **Step 5: Commit**

```bash
git add sync.js tests/sync.test.mjs
git commit -m "Extract pure sync core: merges, payload v2, validation, throttle policy"
```

---

### Task 2: `sync.js` — network layer (`syncOnce`) and throttle gate

**Files:**
- Modify: `sync.js`
- Test: `tests/sync.test.mjs`

**Interfaces:**
- Consumes: Task 1's `mergeDiary`, `mergeSettings`, `makePayload`, `normalizeRemoteDiary`.
- Produces:
  - `syncOnce(local)` → `Promise<SyncResult>` where `local = { owner, repo, token, entries, deleted, settings }` and `SyncResult = { entries, deleted, localChanged, remoteChanged, message }`
  - `autoSyncGate(now, minInterval)` → `boolean`
  - `resetAutoSyncThrottle()` → `void`
  - `message` is always `"Synced with " + owner + "/" + repo + "."`
  - `settings` is carried through `local.settings` **unchanged** in this task — merging it lands in Task 5, which is why `SyncResult` has no `settings` field yet.

- [ ] **Step 1: Write the failing network tests**

Append to `tests/sync.test.mjs`. Install a recording mock **per test** and restore the original afterwards:

```js
const realFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url: String(url), method: (options.method || "GET").toUpperCase(),
               body: options.body });
  return script(String(url), (options.method || "GET").toUpperCase(), calls);
};
// after each test: globalThis.fetch = realFetch; calls.length = 0;
```

`script(url, method, calls)` returns `{ status, body }`; the mock responds with a plain object exposing `.ok`, `.status`, `.json()`.

Six `test()` blocks:

1. **happy path** — `GET /repos/…` returns `{ private: true, default_branch: "main" }`, `GET …/contents/…` returns a base64 v2 payload with one remote-only entry; assert result has that entry, `localChanged === true`, `remoteChanged === true`, `message === "Synced with 0x-Shadow/diary."`, and exactly one `PUT` whose JSON body decodes (base64 → UTF-8) back to `makePayload(result)`.
2. **public repo refused** — repo returns `{ private: false }`; assert it **throws** `/must be a private GitHub repository/` and `calls` contains no `PUT`.
3. **401** — repo returns status 401; assert throw `/rejected this token/`.
4. **conflict retry** — first `PUT` returns status 409, second `GET …/contents/…` returns a *newer* remote payload, second `PUT` returns 200; assert result contains the newer remote entry, `remoteChanged === true`, and `calls` shows `GET, GET, PUT, GET, PUT`.
5. **no-op** — remote payload already equals the local state; assert `remoteChanged === false`, `localChanged === false`, and **no `PUT`** in `calls`.
6. **corrupt remote leaves local intact** — contents endpoint returns base64 of `{"app":"Other","entries":[],"deleted":[]}`; assert it throws `/left unchanged/` and the `local` object is deep-equal to `structuredClone` taken before the call.

Also three assertions for the gate: `autoSyncGate(1_000, 30_000)` is `true` and a second call at `1_001` is `false`; `autoSyncGate(31_000, 30_000)` is `true`; `resetAutoSyncThrottle()` makes the next gate call `true` again.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/sync.test.mjs`
Expected: new tests FAIL with `syncOnce is not a function` (Task 1's 12 still PASS).

- [ ] **Step 3: Implement the network layer in `sync.js`**

Add, still with no DOM access:

- Constants: `const GITHUB_API = "https://api.github.com";` and `const GITHUB_FILE = "days-with-you/diary.json";` (moved from `app.js:16-17`).
- Private helpers moved from `app.js`: `githubHeaders`, `githubJson`, `githubDiaryUrl`, `decodeBase64Utf8`, `encodeBase64Utf8`, `readGitHubDiary` — their error strings are copied verbatim from `app.js:173-290` so user-facing copy does not regress.
- `syncOnce(local)` implementing spec §6: repo GET + private check → contents GET (`404` ⇒ empty remote, `sha: null`) → merge entries and tombstones with `mergeDiary`, and write `settings` through from `local.settings` untouched → compare `makePayload(merged)` against `makePayload(remote)` and return early with `remoteChanged: false` if equal → `PUT` with `{ message: "Sync Days With You diary", content, sha?, branch }` (string unchanged from current code); on `409`/`422` re-read and re-merge, maximum 3 attempts, then throw.
- `localChanged` = `makePayload(merged) !== makePayload({settings: local.settings, entries: local.entries, deleted: local.deleted})`.
- Module state `let lastAutoSyncAt = 0;` with `autoSyncGate(now, min)` (returns `false` without stamping when `shouldAutoSync` is false, otherwise stamps and returns `true`) and `resetAutoSyncThrottle()` (`lastAutoSyncAt = 0`, comment `// test hook`).

Commit message uses the `PUT` message string `Sync Days With You diary` (unchanged from current code).

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/sync.test.mjs`
Expected: PASS — `# pass 21`, `# fail 0`.

- [ ] **Step 5: Commit**

```bash
git add sync.js tests/sync.test.mjs
git commit -m "Add syncOnce network layer with conflict retry and auto-sync gate"
```

---

### Task 3: Delegate `app.js` to `sync.js` (behaviour-preserving refactor)

**Files:**
- Modify: `app.js` (functions listed below)
- Modify: `index.html:209` (script tag)
- Modify: `sw.js:3` and `sw.js:5-15` (`CACHE`, `ASSETS`)
- Test: `/tmp/opencode/dwy-verify/drive.mjs` (created here, outside the repo)

**Interfaces:**
- Consumes: `DWY.sync.syncOnce`, `DWY.sync.mergeDiary` (Task 2).
- Produces: `applySyncResult(result)` in `app.js` — called by every later task's sync path.

- [ ] **Step 1: Create the browser test driver outside the repo**

Write `/tmp/opencode/dwy-verify/drive.mjs` (~25 lines): start nothing itself; assume `python3 -m http.server 8080` is already running in the repo root, launch Playwright chromium, `goto("http://localhost:8080/test.html")`, wait for `#out` text to contain `[done]` (timeout 60 s), print `#out` text, and `process.exit(1)` if it contains `FAIL` or `WINDOW.ERROR` or `TIMEOUT`, else exit 0. If `/tmp/opencode/dwy-verify/node_modules/playwright` is absent, print `PLAYWRIGHT_MISSING` and exit 2 — never install into the repo.

- [ ] **Step 2: Refactor `app.js`**

Delete: `GITHUB_API`, `GITHUB_FILE`, `entryTimestamp`, `mergeDiaryData`, `githubHeaders`, `githubJson`, `githubDiaryUrl`, `decodeBase64Utf8`, `encodeBase64Utf8`, `normalizeRemoteDiary`, `makeSyncPayload`, `readGitHubDiary`.

Replace with:
- `applySyncResult(result)` — if `result.localChanged`, assign `state.entries`/`state.deleted`, `saveDiaryLocally()`, `renderDiary()`. Settings adoption is added in Task 5, so in this task it handles entries only (leave a one-line comment saying settings adoption lands in Task 5).
- `syncDiary(automatic)` keeps its signature and guard structure (`syncInFlight`, disabled button, `busy` status) but its body becomes: build the `local` argument, `await DWY.sync.syncOnce(local)`, `applySyncResult(result)`, `setSyncStatus(result.message, "success")`.
- Failure branch: `const message = error instanceof Error ? error.message : "GitHub sync failed.";` then `const safe = ["left unchanged", "was not uploaded", "still saved on this phone"].some(s => message.includes(s));` then `setSyncStatus(message + (safe ? "" : " Your diary is still saved on this phone."), "error");`
- `importDiary`'s call to `mergeDiaryData([], state.deleted, [], data.deleted).deleted` becomes `DWY.sync.mergeDiary([], state.deleted, [], data.deleted).deleted`.

- [ ] **Step 3: Wire the script tag and service worker**

`index.html` line 209 becomes two lines: `<script src="sync.js"></script>` then `<script src="app.js"></script>` (both non-defer, order preserved).
`sw.js`: `const CACHE = "dwy-v6";` and add `"./sync.js",` to `ASSETS` after `"./app.js",`.

- [ ] **Step 4: Run automated tests**

Run: `node --test tests/sync.test.mjs`
Expected: PASS, `# fail 0` (unchanged — this task touches no sync logic).

- [ ] **Step 5: Run the browser suite**

```bash
python3 -m http.server 8080 &   # from the repo root
node /tmp/opencode/dwy-verify/drive.mjs
```
Expected: exit 0, all 11 original checks PASS, `[done]`, no `FAIL`/`WINDOW.ERROR`.

- [ ] **Step 6: Commit**

```bash
git add app.js index.html sw.js
git commit -m "Delegate app sync to sync.js; cache the new shell file"
```

---

### Task 4: Automatic sync on open and on returning to the foreground

**Files:**
- Modify: `app.js` (new `autoSync()` + wiring in `init()`)
- Test: `tests/sync.test.mjs` (throttle already covered in Task 2 — no new Node test)

**Interfaces:**
- Consumes: `DWY.sync.autoSyncGate(now, minInterval)` (Task 2).
- Produces: `autoSync()` in `app.js` — no arguments, returns `void`.

- [ ] **Step 1: Implement `autoSync()` in `app.js`**

```js
const AUTO_SYNC_MIN_INTERVAL = 30000;

function autoSync() {
  if (!state.github.token) return;
  if (syncInFlight) return;
  if (!window.DWY.sync.autoSyncGate(Date.now(), AUTO_SYNC_MIN_INTERVAL)) return;
  void syncDiary(true);
}
```

- [ ] **Step 2: Wire the three triggers at the end of `init()`**

After `showView(...)`: `autoSync();` then `document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") autoSync(); });` then `window.addEventListener("pageshow", ev => { if (ev.persisted) autoSync(); });`.

The existing boot message in `initSettings` ("Checking for diary updates…") stays as-is — it becomes truthful here.

- [ ] **Step 3: Verify the throttle still holds**

Run: `node --test tests/sync.test.mjs`
Expected: PASS, `# fail 0`.

- [ ] **Step 4: Verify no boot-time network call without a token**

```bash
python3 -m http.server 8080 &
node /tmp/opencode/dwy-verify/drive.mjs
```
Expected: exit 0 — the existing suite still passes with **no** GitHub request attempted (the harness has no token configured).

- [ ] **Step 5: Commit**

```bash
git add app.js
git commit -m "Auto-sync on app open and on returning to the foreground"
```

---

### Task 5: Sync title and start date with the diary

**Files:**
- Modify: `app.js` (`KEYS`, `state`, `initSettings`, `applySyncResult`)
- Modify: `tests/sync.test.mjs` (one adoption assertion)

**Interfaces:**
- Consumes: `DWY.sync.mergeSettings` via `syncOnce`'s returned `result.settings`.
- Produces: `state.settingsUpdatedAt` (number) and localStorage key `dwy.settingsUpdatedAt`.

- [ ] **Step 1: Write the failing test**

Append a Node test asserting `syncOnce` returns `settings` merged last-writer-wins: pass `local.settings = { title: "Old", startDate: "2026-01-01", updatedAt: 1 }` and a remote payload whose `settings` is `{ title: "New", startDate: "2026-02-13", updatedAt: 2 }`; assert `result.settings.title === "New"` and `result.localChanged === true`.

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/sync.test.mjs`
Expected: FAIL — `result.settings` is `undefined` (Task 2's `syncOnce` does not merge settings yet).

- [ ] **Step 3: Merge settings inside `syncOnce`**

In `sync.js`: merge `settings` alongside entries (`mergeSettings(local.settings, remote.settings)`), include it in `makePayload(merged)` for both the no-op comparison and the `PUT`, and return it in `SyncResult`. `localChanged` must account for a settings difference (compare payloads of the full merged triple).

- [ ] **Step 4: Run to verify it passes**

Run: `node --test tests/sync.test.mjs`
Expected: PASS, `# fail 0`.

- [ ] **Step 5: Wire settings into `app.js`**

- `KEYS.settingsUpdated = "dwy.settingsUpdatedAt"`; `state.settingsUpdatedAt = Number(store.get(KEYS.settingsUpdated, "0")) || 0`.
- `setTitle` and `setStart` change handlers: after persisting, set `state.settingsUpdatedAt = Date.now()`, persist it, re-render, then `void syncDiary(true)` (un-throttled — a deliberate change must reach the other phone at once).
- `syncDiary` passes `settings: { title: state.title, startDate: state.start, updatedAt: state.settingsUpdatedAt }`.
- `applySyncResult` gains the adoption block: adopt only when `result.settings.updatedAt > state.settingsUpdatedAt` **and** `/^\d{4}-\d{2}-\d{2}$/.test(result.settings.startDate)`; then write `state.title` (falling back to the current title when the incoming one is empty), `state.start`, `state.settingsUpdatedAt` to `state` + `localStorage`, refresh both Settings inputs, and call `applyTitle()` + `renderCountdown()`.

- [ ] **Step 6: Run both suites**

Run: `node --test tests/sync.test.mjs` then `node /tmp/opencode/dwy-verify/drive.mjs`
Expected: both exit 0, no FAIL lines.

- [ ] **Step 7: Commit**

```bash
git add app.js sync.js tests/sync.test.mjs
git commit -m "Sync title and start date between phones (last-writer-wins)"
```

---

### Task 6: Browser tests for the sync path

**Files:**
- Modify: `test.html` (new checks 12-19, after the existing 11)

**Interfaces:**
- Consumes: the Settings form, `DWY.sync.resetAutoSyncThrottle()`, `DWY.sync.makePayload`.
- Produces: nothing (test-only).

- [ ] **Step 1: Add a fetch mock helper inside `test.html`'s script**

```js
function mockGitHub(script) {
  const f = frame().contentWindow;
  const calls = [];
  f.fetch = async (url, options = {}) => {
    const method = (options.method || "GET").toUpperCase();
    calls.push({ url: String(url), method, body: options.body });
    const r = script(String(url), method, calls);
    return new f.Response(JSON.stringify(r.body), { status: r.status || 200 });
  };
  return calls;
}
```

- [ ] **Step 2: Add checks 12-19 (all after check 11, before `finished = true`)**

12. **Connect + pull**: seed the Settings inputs (`owner = "0x-Shadow"`, `repo = "diary"`, `token = "ghp_TEST_TOKEN_NOT_REAL"`), `mockGitHub` returning a private repo and a base64 payload containing a remote-only entry; click `#github-connect`; assert a `#timeline .entry` with that text and `#github-sync-status` `data-state === "success"`.
13. **Public repo refused**: mock returns `private: false`; click `#github-connect`; assert status `data-state === "error"` with `/private GitHub repository/`, and `calls` has no `PUT`.
14. **401 surfaced**: mock returns status 401; click `#github-sync-now`; assert `/rejected this token/` and `data-state === "error"`.
15. **Conflict retry**: first `PUT` → 409, re-read returns a payload with a different entry, second `PUT` → 200; assert both entries render and status is `success`.
16. **Save pushes**: mock answers every `GET` with the current merged payload and records `PUT` bodies; type a new entry, submit the form; assert the last `PUT`'s decoded base64 contains that entry's text.
17. **Foreground auto-sync**: `f().DWY.sync.resetAutoSyncThrottle()`; dispatch `new f().Event("visibilitychange")` on `f().document`; await ~400 ms; assert a `GET` to `api.github.com` was recorded and status is `success`.
18. **Settings adoption (spec §12)**: mock a pull whose remote payload carries `settings: { title: "Synced Title", startDate: "2026-03-01", updatedAt: Date.now() + 1000 }` (newer than local); click `#github-sync-now`; assert `#app-title` and `#set-title` both read `Synced Title` and `#set-start` reads `2026-03-01`.
19. **Cleanup**: click `#github-disconnect`, restore `set-title` to `Days With You` and `set-start` to `2026-02-13`; assert status says `GitHub disconnected` and localStorage holds no token (`f().localStorage.getItem("dwy.githubSync")` parses to an empty token).

These must stay the **last** checks in the file: check 12 writes a token to `localStorage`, and any `reloadFrame()` after it would fire a real boot sync against the live API. The suite must end with no frame reload at all.

- [ ] **Step 3: Run the browser suite**

```bash
python3 -m http.server 8080 &
node /tmp/opencode/dwy-verify/drive.mjs
```
Expected: exit 0, all 19 checks PASS, `[done]`, no `FAIL`/`WINDOW.ERROR`.

- [ ] **Step 4: Confirm the harness leaves no trace**

Run the driver a second time. Expected: exit 0 with the same 19 checks passing — proving check 19's cleanup worked and the suite is repeatable.

- [ ] **Step 5: Commit**

```bash
git add test.html
git commit -m "Test the sync path in the browser with a mocked GitHub API"
```

---

### Task 7: Correct the UI copy

**Files:**
- Modify: `index.html:122` (Backup card) and `index.html:134-162` (sync card)

**Interfaces:**
- Consumes: nothing.
- Produces: nothing.

- [ ] **Step 1: Fix the Backup card**

Replace `Your diary lives only on this device. Export it to keep it safe or to move it to another phone.` with copy that is true in both states: the diary is always saved on this device, and is also backed up to the private GitHub repository when sync is connected. Export/Import stay as the no-GitHub path.

- [ ] **Step 2: Extend the sync card hint**

After the existing "Notes are not encrypted; GitHub can read them." sentence, add that **the title and start date sync too**, so both phones show the same countdown.

- [ ] **Step 3: Run the browser suite**

Run: `node /tmp/opencode/dwy-verify/drive.mjs`
Expected: exit 0, no FAIL (copy changes must not break the selectors the tests rely on).

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "Fix stale device-only copy; note that settings sync too"
```

---

### Task 8: README documentation

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: the behaviour delivered by Tasks 1-7.
- Produces: nothing.

- [ ] **Step 1: Add a "Sync between phones" section**

Placed after **Back up your diary**. It must cover, in this order: what syncs (diary entries, title, start date) and that it needs no server; creating a dedicated **private** repository; creating a **fine-grained personal access token** scoped to that one repository with **Contents: read and write**; entering owner / repo / token in **Settings → Sync between phones** on *both* phones; and a **Security** subsection stating verbatim in substance — the token is stored in this browser's `localStorage` and never leaves the device except in requests to `api.github.com`; the app loads no third-party JavaScript; notes are **not encrypted** and GitHub can read them; deleted notes remain in repository history; revoke the token from GitHub settings if a phone is lost; **never paste your token into a chat, issue, or screenshot**.

- [ ] **Step 2: Correct the stale claims**

- Line 5 intro: "no accounts, no servers, no tracking. Your diary stays on your device" → accurate now that sync exists (local by default; optional GitHub sync).
- Lines 55-57: "the diary is per-device" note → conditional on sync being unconnected.
- Line 19 feature bullet "Private by design" → mention the optional private-repo sync.
- Line 14 feature bullet: mention title/start-date sync.
- Lines 87-89: `CACHE` example `dwy-v4` → `dwy-v5` becomes `dwy-v5` → `dwy-v6`.
- Line 100 file list: add `sync.js`.
- Lines 37-39 test count: `11 checks` → `19 checks`.

- [ ] **Step 3: Verify every documented command**

Run: `node --test tests/sync.test.mjs` and re-read the README's setup steps against `index.html`'s field labels and button ids — every referenced control must exist.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "Document GitHub sync setup, storage trade-offs, and security"
```

---

## Final verification (after Task 8)

1. `node --test tests/sync.test.mjs` → `# fail 0`
2. `python3 -m http.server 8080 &` + `node /tmp/opencode/dwy-verify/drive.mjs` → exit 0, `[done]`, zero FAIL
3. `grep -rn "ghp_" --include="*.js" --include="*.html" .` → only the placeholder, never a real token
4. `git status --short` → only intended files; no `node_modules`
5. `grep -n "dwy-v6" sw.js` → cache bumped, and `sync.js` present in `ASSETS`
