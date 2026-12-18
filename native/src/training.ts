export type Cycle = { name: string; days: (string | null)[]; start: number };
export function localDay(date: Date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
export function validCycle(value: Cycle) {
  return (
    !!value &&
    typeof value.name === "string" &&
    !!value.name.trim() &&
    Number.isSafeInteger(value.start) &&
    Array.isArray(value.days) &&
    value.days.some(Boolean) &&
    value.days.every((d) => d === null || (typeof d === "string" && !!d))
  );
}
export function slot(cycle: Cycle, date: Date) {
  const len = cycle.days.length;
  return (((localDay(date) - cycle.start) % len) + len) % len;
}
export function move<T>(list: T[], i: number, delta: number) {
  const copy = list.slice();
  if (i >= 0 && i < list.length && i + delta >= 0 && i + delta < list.length)
    copy.splice(i + delta, 0, ...copy.splice(i, 1));
  return copy;
}
export function quickDay(uid: string, names: string[]) {
  const now = new Date().toISOString();
  return {
    id: "quick-workout",
    name: "Quick workout",
    user_id: uid,
    subtitle: null,
    muscle_groups: [] as string[],
    accent: null,
    exercises: names,
    created_at: now,
    updated_at: now,
  };
}
export const cycleKey = (uid: string) => "ironlog:rotation:v1:" + uid;
export type Effort = { rpe?: string; rir?: string; kind?: string };
export function effortLabel(row: Effort) {
  return [
    row.kind === "D" ? "Drop" : row.kind === "F" ? "Failure" : "",
    row.rpe ? "RPE " + row.rpe : "",
    row.rir ? "RIR " + row.rir : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function validNumbers(row: { weight: string; reps: string } & Effort) {
  const number = (s: string | undefined, max: number, whole = false) =>
    !s || (/^\d+(\.\d+)?$/.test(s) && Number(s) <= max && (!whole || Number.isInteger(Number(s))));
  return (
    number(row.weight, 100000) &&
    number(row.reps, 100000, true) &&
    number(row.rpe, 10) &&
    number(row.rir, 99, true)
  );
}
export const templates = [
  {
    name: "Full body",
    exercises: [
      "Barbell Back Squat",
      "Dumbbell Press (Flat)",
      "Seated Cable Row",
      "Romanian Deadlift",
      "Plank",
    ],
  },
  {
    name: "Chest & back",
    exercises: [
      "Barbell Bench Press (Flat)",
      "Pull-Ups",
      "Dumbbell Press (Incline)",
      "Barbell Row",
      "Cable Chest Fly",
    ],
  },
  {
    name: "Shoulders & arms",
    exercises: [
      "Arnold Press",
      "Dumbbell Lateral Raise",
      "Barbell Curl",
      "Triceps Pushdown (Rope)",
      "Hammer Curl",
    ],
  },
  {
    name: "Lower body",
    exercises: [
      "Barbell Front Squat",
      "Hip Thrust",
      "Leg Extension",
      "Seated Leg Curl",
      "Standing Calf Raise",
    ],
  },
  { name: "Bodyweight", exercises: ["Push-Ups", "Glute Bridge", "Mountain Climbers", "Side Plank"] },
];

export function streaks(dates: Date[], now: Date) {
  const today = localDay(now);
  const days = [...new Set(dates.map(localDay).filter((day) => day <= today))].sort((a, b) => a - b);
  let longestStreak = 0,
    run = 0;
  days.forEach((day, i) => {
    run = i && day - days[i - 1] === 1 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
  });
  return { longestStreak, currentStreak: days.length && today - days[days.length - 1] <= 1 ? run : 0 };
}
export type Targets = Record<string, { sets: string; reps: string }>;
export const targetKey = (uid: string, id: string) => "ironlog:targets:v1:" + uid + ":" + id;
export function validTarget(t: Targets[string]) {
  const digits = (s: string) => /^\d+$/.test(s) && Number(s) > 0;
  return (
    !!t &&
    typeof t.sets === "string" &&
    typeof t.reps === "string" &&
    (!t.sets || (digits(t.sets) && Number(t.sets) <= 50)) &&
    (!t.reps || (digits(t.reps) && Number(t.reps) <= 9999))
  );
}
export function parseTargets(raw: string | null): Targets {
  const value = JSON.parse(raw ?? "{}");
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Object.values(value).every((t) => validTarget(t as Targets[string]))
  )
    throw Error("Invalid targets");
  return Object.assign(Object.create(null), value);
}
