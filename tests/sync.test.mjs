import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

globalThis.window = globalThis; // sync.js attaches to window
createRequire(import.meta.url)("../sync.js");
const { mergeDiary, mergeSettings, makePayload, normalizeRemoteDiary, shouldAutoSync } =
  globalThis.DWY.sync;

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
});
