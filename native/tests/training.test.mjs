import test from "node:test";
import assert from "node:assert/strict";
import {
  localDay,
  validCycle,
  slot,
  move,
  quickDay,
  templates,
  effortLabel,
  validNumbers,
  streaks,parseTargets,validTarget,
} from "../src/training.ts";
import { workoutPacket, deliver, pendingPrefix } from "../src/outbox.ts";
import { EXERCISE_DB } from "../src/exercises.ts";

test("ten-day rotation, leap day, midnight, rest and wrap", () => {
  const days = ["A", null, "B", "B", null, "C", "A", "D", null, "E"];
  const c = { name: "قوة", days, start: localDay(new Date(2024, 1, 28, 23, 59)) };
  assert.ok(validCycle(c));
  assert.equal(days[slot(c, new Date(2024, 1, 29, 0, 1))], null);
  assert.equal(slot(c, new Date(2024, 2, 1)), 2);
  assert.equal(slot(c, new Date(2024, 2, 9)), 0);
  assert.equal(slot(c, new Date(2024, 1, 27)), 9);
  assert.equal(validCycle({ ...c, days: [null, null] }), false);
  assert.equal(validCycle({ ...c, days: ["A", 4] }), false);
});
test("reorder leaves original intact", () => {
  const days = ["A", null, "B"];
  assert.deepEqual(move(days, 0, 1), [null, "A", "B"]);
  assert.deepEqual(move(days, 0, -1), days);
  assert.deepEqual(days, ["A", null, "B"]);
});
test("templates resolve to actual movements", () => {
  const names = new Set(EXERCISE_DB.map((e) => e.name));
  assert.equal(names.size, EXERCISE_DB.length);
  for (const t of templates) for (const e of t.exercises) assert.ok(names.has(e), e);
  assert.deepEqual(quickDay("1", ["سحب"]).exercises, ["سحب"]);
});
test("validate set inputs and local labels", () => {
  const r = { weight: "82.5", reps: "6", rpe: "9.5", rir: "0", kind: "D" };
  assert.ok(validNumbers(r));
  assert.equal(effortLabel(r), "Drop · RPE 9.5 · RIR 0");
  for (const v of [{ weight: "1.2.3" }, { reps: "2.2" }, { rpe: "11" }, { rir: "-1" }])
    assert.equal(validNumbers({ ...r, ...v }), false);
});
test("retry after session insert reuses IDs even after JSON round trip", async () => {
  let n = 0;
  const row = { exercise_name: "Press", set_number: 1, weight: 70, reps: 8 };
  const p = workoutPacket("user", "day", "Test", [row, { ...row, set_number: 2 }], () => String(++n));
  const records = new Map();
  let fail = true;
  const put = async (table, items) => {
    if (fail && table === "set_logs") {
      fail = false;
      throw Error("offline");
    }
    for (const item of items) records.set(item.id, item);
  };
  await assert.rejects(deliver("user", p, put), /offline/);
  assert.equal(records.size, 1);
  await deliver("user", JSON.parse(JSON.stringify(p)), put);
  await deliver("user", p, put);
  assert.equal(records.size, 3);
  assert.equal(records.get("3").session_id, "1");
  await assert.rejects(deliver("other", p, put));
  assert.notEqual(pendingPrefix("a"), pendingPrefix("ab"));
});
test("calendar streak stays valid over new year and duplicate workouts", () => {
  const days = [
    new Date(2025, 0, 1),
    new Date(2024, 11, 31),
    new Date(2025, 0, 1, 17),
    new Date(2025, 0, 2),
  ];
  assert.deepEqual(streaks(days, new Date(2025, 0, 3)), { longestStreak: 3, currentStreak: 3 });
  assert.equal(streaks(days, new Date(2025, 0, 4)).currentStreak, 0);
  assert.equal(streaks([], new Date()).longestStreak, 0);
});
test("goals are optional and bounded and support arbitrary exercise names", () => {
  assert.ok(validTarget({ sets: "", reps: "" }));
  assert.equal(parseTargets('{"Press":{"sets":"4","reps":"6"}}').Press.reps, "6");
  assert.throws(() => parseTargets('{"Press":{"sets":"6000","reps":"6"}}'));
  assert.equal(parseTargets(null).constructor, undefined);
});
