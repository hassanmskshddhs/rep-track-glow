export type Entry = { name: string; muscles: string[] };
export type Week = Record<string, string>;
export type Program = { name: string; week: Week };

export function normalize(s: string) {
  return s.toLowerCase().replace(/[-_()]/g, " ").replace(/\bdb\b/g, "dumbbell")
    .replace(/\bbb\b/g, "barbell").replace(/\s+/g, " ").trim();
}

export function equipment(name: string) {
  const n = normalize(name);
  if (/dumbbell|arnold press|hammer curl/.test(n)) return "Dumbbell";
  if (/cable|pulldown|pushdown|face pull/.test(n)) return "Cable";
  if (/machine|pec deck|leg press|leg extension|leg curl|hack squat|treadmill|elliptical|stationary bike|stair climber/.test(n)) return "Machine";
  if (/barbell|deadlift|pendlay|ez bar/.test(n)) return "Barbell";
  if (/pull ups|chin ups|push ups|plank|mountain climbers|^dips|hanging/.test(n)) return "Bodyweight";
  return "Other";
}

export function searchLibrary(entries: Entry[], query: string, muscle: string, gear: string) {
  const words = normalize(query).split(" ");
  return entries.filter(e => {
    if (muscle !== "All" && !e.muscles.includes(muscle)) return false;
    const category = equipment(e.name);
    if (gear !== "Any equipment" && gear !== category) return false;
    const label = normalize([e.name, category, ...e.muscles].join(" "));
    return words.every(word => label.includes(word));
  });
}

export function readList<T>(raw: string | null, valid: (item: T) => boolean): T[] {
  const list = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(list) || !list.every(x => x && typeof x.name === "string" && x.name.trim() && valid(x)))
    throw new Error("Invalid saved data");
  return list;
}

export function validProgram(p: Program) {
  return !!p.week && typeof p.week === "object" && !Array.isArray(p.week)
    && Object.keys(p.week).length > 0 && Object.values(p.week).every(id => typeof id === "string" && !!id);
}

export function missingDays(week: Week, days: { id: string }[]) {
  return Object.values(week).some(id => !days.some(day => day.id === id));
}
