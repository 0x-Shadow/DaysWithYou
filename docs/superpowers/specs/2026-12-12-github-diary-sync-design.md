# GitHub diary sync — design spec

**Date:** 2026-12-12
**Status:** approved for implementation
**Repo:** Days With You (static PWA, no build step)

## 1. Problem

The app stores the diary in `localStorage`, which is per-device. A couple with
two phones currently has to Export on one phone and Import on the other to see
each other's notes. The goal is a free, self-contained sync path with **no
server of our own**: a private GitHub repository acting as the store, reached
through the GitHub REST API with a user-supplied fine-grained token.

A partial implementation already exists in the working tree (settings card,
merge engine, sync-on-save). This spec covers **finishing** it:

1. Nothing syncs when the app opens or returns to the foreground, so changes
   made on phone A never reach phone B until B happens to save — and the UI
   claims "Checking for diary updates…" when it is doing no such thing.
2. Settings (`title`, `start date`) are per-device, so the two phones show
   different countdowns.
3. The README documents none of the feature, its setup, or its trade-offs.
4. The Backup card still says "Your diary lives only on this device".
5. The sync path has no test coverage.

## 2. Constraints and non-goals

- **No build step, no dependencies.** Vanilla HTML/CSS/JS served statically.
- **No tokens in chat, issues, or commits.** The token is entered only in the
  Settings UI and lives in `localStorage`. Documentation must never ask the
  user to paste it anywhere else.
- **Private repository is mandatory.** The client refuses to upload to a
  public repo; this is a hard gate, not a warning.
- **Notes are not encrypted.** GitHub can read them. This must stay visible in
  the UI and the README.
- **Non-goals:** end-to-end encryption, background periodic sync, multi-user
  collaboration/branching, syncing the iOS widget, tombstone pruning,
  resolving simultaneous edits to the *same* entry beyond last-writer-wins.

## 3. Architecture

### 3.1 Files

| File | Role |
|---|---|
| `sync.js` | **New.** Pure merge/validation functions + the GitHub client. Classic script, exposes `window.DWY.sync`. No DOM access. |
| `app.js` | State, rendering, status text, event wiring. Calls `DWY.sync`. |
| `index.html` | Loads `sync.js` immediately before `app.js`. Fixes stale Backup copy. |
| `sw.js` | Adds `./sync.js` to `ASSETS`; bumps `CACHE` `dwy-v5` → `dwy-v6`. |
| `test.html` | Loads `sync.js` directly for unit tests; drives the iframe with a mocked `fetch` for network tests. |
| `README.md` | New "Sync between phones" section; updates stale claims. |

**Boundary rule:** `sync.js` must never touch `document`, `localStorage`, or
UI state. `app.js` must never build a GitHub URL, encode base64, or decide a
merge winner. That separation is what makes the merge rules unit-testable.

### 3.2 Public surface of `sync.js`

```js
window.DWY.sync = {
  // pure — no I/O
  mergeDiary(entriesA, deletedA, entriesB, deletedB),   // → {entries, deleted}
  mergeSettings(local, remote),                          // → {title, startDate, updatedAt}
  makePayload({settings, entries, deleted}),             // → JSON string
  normalizeRemoteDiary(data),                            // → {settings, entries, deleted} | throws
  shouldAutoSync(now, lastAt, minInterval),              // → boolean (pure policy)
  autoSyncGate(now, minInterval),                        // stateful: true + stamps lastAutoSyncAt
  resetAutoSyncThrottle(),                               // test hook, documented as such

  // network
  syncOnce(local),                                       // → SyncResult, throws SyncError
};
```

`local` is `{ owner, repo, token, entries, deleted, settings }`.

```js
// SyncResult — always safe to adopt into app state
{
  entries, deleted, settings,   // merged result
  localChanged,                 // merged differs from what was passed in
  remoteChanged,                // a new commit was pushed
  message                       // human status line, e.g. "Synced with 0x-Shadow/diary."
}
```

Errors are `Error` with a user-facing `.message` already written for a
non-technical reader, plus `.code` when the caller must branch (`"conflict"`
is handled internally by the retry loop and never escapes).

## 4. Remote data format (v2)

```json
{
  "app": "Days With You",
  "version": 2,
  "settings": { "title": "Our Story", "startDate": "2026-02-13",
                "updatedAt": 1765555555555 },
  "entries":  [ { "id": "…", "date": "2026-12-12", "text": "…",
                  "created": 1765000000000, "updated": 1765100000000 } ],
  "deleted":  [ { "id": "…", "deletedAt": 1765200000000 } ]
}
```

- `entries` and `deleted` are **sorted by `id`**, so identical state always
  serialises to identical bytes and a no-op sync never creates a commit.
- `updatedAt` is the wall-clock time of the last `title`/`startDate` change on
  whichever device made it.

**Backward compatibility:** `normalizeRemoteDiary` accepts a v1 file (no
`settings`) and yields `settings = { title: "", startDate: "", updatedAt: 0 }`.
A local `updatedAt` of `0` (never changed since this feature existed) loses to
any real remote timestamp and wins against `0`, so:

- existing v1 repo + existing phone → local settings are pushed up, nothing is
  clobbered;
- brand-new phone (`updatedAt: 0`) → adopts the repo's settings.

**Validation** rejects, before any local write: wrong `app`, missing/non-array
`entries` or `deleted`, entries failing `id`/`date`/`text` string checks,
tombstones failing `id` string + finite `deletedAt`. The failure message
always ends with "Your local diary was left unchanged."

## 5. Merge rules

**Entries** (moved unchanged from `app.js`): union by `id`; for the same `id`
the copy with the greater `entryTimestamp(entry)` (`updated || created`) wins.

**Tombstones:** union by `id`; greater `deletedAt` wins. A tombstone is then
reconciled against the surviving entry: if the entry's timestamp is *newer*
than `deletedAt` the tombstone is dropped (the edit resurrects the note),
otherwise the entry is removed. This gives correct behaviour for
"deleted on A, edited later on B".

**Settings:** single last-writer-wins on `updatedAt`. Ties (equal timestamps)
keep the local value. Both `title` and `startDate` move together as one unit —
no per-field mixing, so a phone never ends up with A's title and B's date.

## 6. Sync algorithm (`syncOnce`)

1. `GET /repos/{owner}/{repo}` → confirm `private === true`, read
   `default_branch`. Public repo ⇒ throw *"For your privacy, this must be a
   private GitHub repository. Your diary was not uploaded."*
2. `GET /repos/{owner}/{repo}/contents/days-with-you/diary.json?ref={branch}`.
   `404` ⇒ remote is `{settings:{updatedAt:0}, entries:[], deleted:[]}` with
   `sha: null`.
3. Merge remote into the passed-in local state → `merged`.
4. If `makePayload(merged) === makePayload(remote)` → nothing to do; return
   with `remoteChanged: false` (no commit, no rate-limit burn).
5. `PUT` the same endpoint with `{ message, content: base64, sha?, branch }`.
   On `409`/`422` (someone else wrote between read and write) → **re-read and
   re-merge, up to 3 attempts**, then surface the conflict as an error.

Step 4 is what makes "open the app on phone B and change nothing" free.

**Statuses** the caller renders: `busy` while in flight, `success` on
completion, `error` on failure. Every failure message is suffixed with
"Your diary is still saved on this phone."

## 7. Automatic sync triggers

```js
AUTO_SYNC_MIN_INTERVAL = 30_000;   // ms
```

`sync.js` owns the mutable `lastAutoSyncAt` timestamp. Two functions expose it:
`shouldAutoSync(now, lastAt, min)` is the **pure** policy — `lastAt === 0` means
no automatic attempt has ever run and always qualifies; otherwise
`now - lastAt >= minInterval`, so a gap of exactly 30 000 ms qualifies — and is
unit-tested directly; `autoSyncGate(now, min)` is the **stateful** wrapper the
app actually calls, which delegates to that policy unchanged and, when it
returns `true`, stamps `lastAutoSyncAt = now`. The "never attempted" rule lives
in the policy rather than the wrapper, so the two can never disagree about the
same inputs. `resetAutoSyncThrottle()` clears that stamp and
exists only so tests can exercise the foreground path without waiting.

Fires when:

- the app finishes booting **and** a token is configured;
- `visibilitychange` → `document.visibilityState === "visible"`;
- `pageshow` with `event.persisted === true` (iOS bfcache restore).

Skipped when: no token configured; a sync is already in flight (`syncInFlight`);
or the last automatic attempt was under 30 s ago. The throttle timestamp is
updated **when an attempt starts**, so an offline phone flipping between apps
does not hammer the network. Manual actions — *Connect & sync*, *Sync now*,
and every save/edit/delete/import/clear — bypass the throttle entirely.

`resetAutoSyncThrottle()` is documented in the code as a test hook.

The boot path keeps the existing "Checking for diary updates…" message; it
becomes truthful once the boot sync actually runs.

## 8. Settings sync wiring

`state` gains `settingsUpdatedAt` (localStorage key `dwy.settingsUpdatedAt`),
defaulting to `0`. The `title` and `start date` change handlers now:

1. persist the value,
2. set `settingsUpdatedAt = Date.now()` and persist it,
3. re-render,
4. call the **un-throttled** sync path used by saves — a deliberate settings
   change must reach the other phone immediately, not after a 30 s window.

After any sync, `app.js` adopts the returned settings **only when
`merged.settings.updatedAt > state.settingsUpdatedAt`** — the same
last-writer-wins rule as the merge, applied at the boundary — then persists and
re-runs `applyTitle()` + `renderCountdown()`. An equal timestamp means the
local value already won, so nothing is rewritten.

## 9. Error handling and security posture

| Condition | Behaviour |
|---|---|
| Network unreachable | "Couldn't reach GitHub. Check your connection and try again." |
| `401` | "GitHub rejected this token. Check it or create a new one." |
| `403` | "GitHub denied access. Check the token's repository and Contents permissions." |
| `404` on repo/file | "GitHub couldn't find that repository or diary file…" |
| `409`/`422` | internal retry ×3, then surfaced |
| Public repo | refused, nothing uploaded |
| Malformed remote file | refused, local diary untouched |
| Local `localStorage` write fails | sync is skipped, error shown |

Token storage: `localStorage` under `dwy.githubSync`, written only by the
Settings form. This is a deliberate, documented trade-off — the app loads **no
third-party JavaScript**, so the origin's own script is the only reader, but
any XSS introduced later would expose it. The UI states the token never
leaves the device except in requests to `api.github.com`.

## 10. Testing

`test.html` gains two suites, keeping the existing 11 checks intact.

**A. Unit (no network, no iframe)** — `test.html` loads `sync.js` directly:

1. merge: remote-only entry appears locally
2. merge: local-only entry survives
3. merge: newer edit beats older edit for the same id
4. merge: tombstone removes an older entry
5. merge: entry edited *after* deletion resurrects
6. merge: deletion on both sides stays deleted
7. settings: newer `updatedAt` wins, in both directions
8. settings: `updatedAt: 0` vs real timestamp — both orders
9. `makePayload`: sorted ids, byte-stable for identical state
10. `normalizeRemoteDiary`: accepts v1 (settings defaults to 0); rejects
    foreign `app`, non-array entries, malformed tombstone
11. `shouldAutoSync`: throttle window, boundary at exactly 30 000 ms

**B. Network (mocked `fetch` inside the iframe)** — the mock records every
request and replays scripted responses; `Response` objects are constructed in
the frame's own realm:

12. Connect pulls the repo, merges, renders, reports success
13. public repo → refused, **no PUT issued**
14. `401` → token error surfaced, no crash
15. `409` on first PUT → re-read, merge, successful retry
16. saving an entry issues a PUT whose decoded body contains that entry
17. foreground auto-sync: reset throttle → dispatch `visibilitychange` →
    a GET is issued and status becomes success

No test contacts the real GitHub API.

## 11. Documentation

**README — new "Sync between phones" section** covering: what syncs (entries,
title, start date); creating a dedicated **private** repo; creating a
fine-grained token scoped to that one repo with **Contents: read and write**;
entering it in Settings on *both* phones; and an explicit security subsection
— token lives in this browser's `localStorage`, notes are **not** encrypted
and GitHub can read them, deleted notes remain in repo history, how to revoke
a token, and *never paste your token into a chat, issue, or screenshot*.

**README — corrections:** the intro's "no servers… your diary stays on your
device" and the install note's "the diary is per-device" become conditional
on sync being unconnected; the `CACHE` bump example is updated to `dwy-v6`;
the file list gains `sync.js`; the test count is updated.

**index.html — copy:** the Backup card's "Your diary lives only on this
device" becomes accurate for both connected and unconnected users, and the
sync card notes that title and start date travel too.

## 12. Acceptance criteria

- Opening the app with a token configured results in one GET (throttled), and
  a note written on the other phone appears without any local edit.
- Returning to a backgrounded tab triggers the same, at most once per 30 s.
- Settings changed on phone A appear on phone B after either syncs.
- A public repository can never receive diary data.
- A malformed remote file never modifies local data.
- `test.html` ends with `[done]` and zero FAIL lines, with no network access.
- README alone is sufficient to set the feature up on a second phone.
