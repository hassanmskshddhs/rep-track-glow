import {streaks} from "./training";
import {EXERCISE_DB} from "./exercises";
import {workoutPacket, pendingPrefix, deliver, type Packet} from "./outbox";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export type CustomDay = {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  name: string;
  subtitle: string | null;
  accent: string | null;
  muscle_groups: string[];
  exercises: string[];
};

export type WorkoutSession = {
  id: string;
  user_id: string;
  day: string;
  title: string | null;
  performed_at: string;
};

export type SetLogRow = {
  detail?:string;
  id: string;
  session_id: string;
  exercise_name: string;
  set_number: number;
  weight: number | null;
  reps: number | null;
};

// Same defaults as the web app (src/lib/db.ts INITIAL_CUSTOM_DAYS)
export const DEFAULT_DAYS: CustomDay[] = [
  {
    id: "push",
    user_id: "local",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    name: "Push",
    subtitle: "Chest · Shoulders · Triceps",
    accent: "push",
    muscle_groups: ["Chest", "Shoulders", "Triceps"],
    exercises: [
      "Incline DB Press",
      "Bar Flat Machine Press",
      "Decline Machine Fly (Panatta)",
      "DB Lateral Raise",
      "Front Rope Raise",
      "Cable Extension",
      "V-Grip Overhead Extension",
    ],
  },
  {
    id: "pull",
    user_id: "local",
    created_at: "2026-01-02T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    name: "Pull",
    subtitle: "Back · Biceps · Rear Delts",
    accent: "pull",
    muscle_groups: ["Back", "Biceps", "Shoulders"],
    exercises: [
      "Seated Low Row",
      "Lat Pulldown Wide Grip",
      "Straight Arm Pulldown",
      "Cable Face-away Curl",
      "DB Hammer Curl",
      "Reverse Pec Fly",
      "Back Extension",
    ],
  },
  {
    id: "legs",
    user_id: "local",
    created_at: "2026-01-03T00:00:00.000Z",
    updated_at: "2026-01-03T00:00:00.000Z",
    name: "Legs + Abs",
    subtitle: "Quads · Hams · Calves · Core",
    accent: "legs",
    muscle_groups: ["Quads", "Hamstrings", "Glutes", "Calves", "Core"],
    exercises: [
      "Leg Extension",
      "Super Hack Squat",
      "Seated Leg Curl",
      "Adduction",
      "Abduction",
      "Standing Calf Raise Machine",
      "Hanging Leg Raise",
      "Abdominal Machine",
      "Plank",
    ],
  },
  {
    id: "upper",
    user_id: "local",
    created_at: "2026-01-04T00:00:00.000Z",
    updated_at: "2026-01-04T00:00:00.000Z",
    name: "Upper",
    subtitle: "Full Upper Body",
    accent: "upper",
    muscle_groups: ["Chest", "Back", "Shoulders", "Biceps", "Triceps"],
    exercises: [
      "Seated DB Shoulder Press",
      "Machine Lateral Raise",
      "Incline Bar Smith Machine",
      "Pec Fly",
      "Seated Row Machine Wide Grip",
      "Pull-ups Neutral Grip",
      "EZ Bar Pushdown",
      "Preacher Curl",
      "Shrugs (Multi)",
    ],
  },
];

const LOCAL_KEY = "ironlog_custom_days";

async function getLocalDays(userId?:string): Promise<CustomDay[]> {
  try {
    const scoped=userId?await AsyncStorage.getItem(LOCAL_KEY+":"+userId):null;
    const raw = scoped ?? await AsyncStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // An empty array is a real state (every split deleted) - only a missing
      // key falls back to the starter routines.
      if (Array.isArray(parsed)) {
        const owned=parsed.filter(d=>d && (d.user_id==="local" || d.user_id===userId));
        return owned.length || !parsed.length ? owned : DEFAULT_DAYS;
      }
    }
  } catch {
    /* fall through */
  }
  return DEFAULT_DAYS;
}

export async function getCustomDays(userId: string | undefined): Promise<CustomDay[]> {
  const local = await getLocalDays(userId);
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("custom_workout_days")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: true });
      if (!error && data && data.length > 0) {
        const remote = data as CustomDay[];
        const remoteIds = new Set(remote.map((d) => d.id));
        const merged = [...remote, ...local.filter((d) => !remoteIds.has(d.id))];
        await AsyncStorage.setItem(LOCAL_KEY+":"+userId, JSON.stringify(merged));
        return merged.sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      }
    } catch {
      /* offline: use local */
    }
  }
  return local.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
}

export async function getRecentSessions(
  userId: string | undefined,
  sinceDays = 7,
): Promise<WorkoutSession[]> {
  if (!userId) return [];
  const since = new Date();
  since.setDate(since.getDate() - sinceDays);
  try {
    const { data, error } = await supabase
      .from("workout_sessions")
      .select("id,user_id,day,title,performed_at")
      .eq("user_id", userId)
      .gte("performed_at", since.toISOString())
      .order("performed_at", { ascending: false });
    if (!error && data) return data as WorkoutSession[];
  } catch {
    /* offline */
  }
  return [];
}

export async function getLastSessionDayId(userId: string | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from("workout_sessions")
      .select("day")
      .eq("user_id", userId)
      .order("performed_at", { ascending: false })
      .limit(1);
    if (!error && data && data.length > 0) return (data[0] as { day: string | null }).day;
  } catch {
    /* offline */
  }
  return null;
}

export type SetRowInput = {
  detail?:string;
  exercise_name: string;
  set_number: number;
  weight: number | null;
  reps: number | null;
};

function uuidv4(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const sending = new Map<string,Promise<boolean>>();
function sendWorkout(userId:string,key:string):Promise<boolean>{
  const existing=sending.get(key);
  if(existing)return existing;
  const work=(async()=>{
    try{
      const raw=await AsyncStorage.getItem(key);
      if(!raw)return true;
      const packet=JSON.parse(raw) as Packet;
      if(key!==pendingPrefix(userId)+packet.session.id)return false;
      await deliver(userId,packet,async(table,items)=>{
        const {error}=await supabase.from(table).upsert(items,{onConflict:"id",ignoreDuplicates:true});
        if(error)throw error;
      });
      await AsyncStorage.removeItem(key);
      return true;
    }catch{return false;}
  })();
  sending.set(key,work);
  void work.finally(()=>sending.delete(key));
  return work;
}
export async function retryWorkouts(userId:string){
  const keys=(await AsyncStorage.getAllKeys()).filter(k=>k.startsWith(pendingPrefix(userId)));
  let pending=0;
  for(const key of keys)if(!await sendWorkout(userId,key))pending++;
  return pending;
}
export async function saveWorkoutSession(userId:string,dayId:string,title:string,rows:SetRowInput[]){
  if(!rows.length)throw Error("Add at least one set");
  const packet=workoutPacket(userId,dayId,title,rows.map(({exercise_name,set_number,weight,reps})=>({exercise_name,set_number,weight,reps})),uuidv4);
  const labels=Object.fromEntries(packet.sets.map((r,i)=>[r.id,rows[i].detail??""]));
  if(Object.values(labels).some(Boolean)){
    await AsyncStorage.setItem("ironlog:effort:"+userId+":"+packet.session.id,JSON.stringify(labels));
  }
  const key=pendingPrefix(userId)+packet.session.id;
  await AsyncStorage.setItem(key,JSON.stringify(packet));
  return await sendWorkout(userId,key);
}
// --- History ---

export type SessionWithSets = WorkoutSession & { sets: SetLogRow[] };

// Mirrors the web history page: latest 100 sessions + their set_logs.
export async function getHistorySessions(
  userId: string | undefined,
): Promise<SessionWithSets[]> {
  if (!userId) return [];
  try {
    const { data: sessions, error: sErr } = await supabase
      .from("workout_sessions")
      .select("id,user_id,day,title,performed_at")
      .eq("user_id", userId)
      .order("performed_at", { ascending: false })
      .limit(100);
    if (sErr || !sessions || sessions.length === 0) return [];
    const ids = sessions.map((s) => s.id as string);
    const { data: logs, error: lErr } = await supabase
      .from("set_logs")
      .select("id,session_id,exercise_name,set_number,weight,reps")
      .eq("user_id", userId)
      .in("session_id", ids)
      .order("set_number", { ascending: true });
    if (lErr) return sessions.map((s) => ({ ...(s as WorkoutSession), sets: [] }));
    const rows = (logs ?? []) as SetLogRow[];
    const labels:Record<string,string>={};
    try{
      const records=await AsyncStorage.multiGet(ids.map(id=>"ironlog:effort:"+userId+":"+id));
      for(const [,raw] of records)if(raw)Object.assign(labels,JSON.parse(raw));
    }catch{ /* history remains available without local labels */ }
    return (sessions as WorkoutSession[]).map((s) => ({
      ...s,
      sets: rows.filter((r) => r.session_id === s.id).map(r=>({...r,detail:labels[r.id]})),
    }));
  } catch {
    return [];
  }
}

export async function updateSessionTitle(
  id: string,
  title: string | null,
  userId: string,
): Promise<void> {
  const { error } = await supabase
    .from("workout_sessions")
    .update({ title })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function deleteSessionAndLogs(id: string, userId: string): Promise<void> {
  const { error: lErr } = await supabase
    .from("set_logs")
    .delete()
    .eq("session_id", id)
    .eq("user_id", userId);
  if (lErr) throw lErr;
  const { error: sErr } = await supabase
    .from("workout_sessions")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (sErr) throw sErr;
  await AsyncStorage.removeItem("ironlog:effort:"+userId+":"+id).catch(()=>{});
}

// --- Progress ---

export type ProgressOverview = {
  workoutsThisMonth: number;
  workoutsDiff: number;
  volumeThisMonth: number;
  volumeDiffPct: number;
  volumeUp: boolean;
  prsThisMonth: number;
  currentStreak: number;
  longestStreak: number;
};

export type PRRecord = { ex: string; weight: number; prev: number; date: string };

export type ProgressData = {
  muscleSets: [string,number][];
  overview: ProgressOverview;
  prs: PRRecord[];
  prBoard: { ex: string; weight: number; date: string }[];
  weeklyVolume: { w: string; val: number }[];
  exerciseHistory: Record<string, { date: string; val: number; oneRm: number }[]>;
  uniqueExercises: string[];
};

function sameMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

const MONTHS_CHART = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// Mirrors the web useProgressData hook: same month buckets, streaks,
// weekly volume and PR detection, computed from the same tables.
export async function getProgressData(userId: string | undefined): Promise<ProgressData | null> {
  if (!userId) return null;
  try {
    const sessions:{performed_at:string}[]=[];
    const sets:{exercise_name:string;weight:number|null;reps:number|null;created_at:string}[]=[];
    // Keep both queries ordered by a unique tie-breaker across page boundaries.
    for(let offset=0;;){
      const {data,error}=await supabase.from("workout_sessions").select("performed_at")
        .eq("user_id",userId).order("performed_at").order("id").range(offset,offset+499);
      if(error||!data)return null;
      if(!data.length)break;
      sessions.push(...data);offset+=data.length;
      if(data.length<500)break;
    }
    for(let offset=0;;){
      const {data,error}=await supabase.from("set_logs").select("exercise_name,weight,reps,created_at")
        .eq("user_id",userId).order("created_at").order("id").range(offset,offset+499);
      if(error||!data)return null;
      if(!data.length)break;
      sets.push(...data);offset+=data.length;
      if(data.length<500)break;
    }

    const now = new Date();
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    let workoutsThisMonth = 0;
    let workoutsLastMonth = 0;

    for (const s of sessions) {
      const d = new Date(s.performed_at as string);
      if (sameMonth(d, now)) workoutsThisMonth++;
      if (sameMonth(d, lastMonth)) workoutsLastMonth++;
    }
    const {currentStreak,longestStreak}=streaks(sessions.map(s=>new Date(s.performed_at)),now);
    const muscles=new Map(EXERCISE_DB.map(e=>[e.name,e.muscles[0]]));
    const counts=new Map<string,number>();
    let volumeThisMonth = 0;
    let volumeLastMonth = 0;
    const weeklyVolume: Record<string, number> = {};
    const maxWeights: Record<string, { weight: number; date: string }> = Object.create(null);
    const newPRs: PRRecord[] = [];
    const exerciseHistory: Record<string, { date: string; val: number; oneRm: number }[]> = Object.create(null);
    const uniqueExercises = new Set<string>();

    for (const set of sets) {
      const date = new Date(set.created_at);
      const w = set.weight || 0;
      const r = set.reps || 0;
      const vol = w * r;
      uniqueExercises.add(set.exercise_name);

      if (sameMonth(date, now)){
        volumeThisMonth += vol;
        const group=muscles.get(set.exercise_name)??"Other";
        counts.set(group,(counts.get(group)??0)+1);
      }
      if (sameMonth(date, lastMonth)) volumeLastMonth += vol;

      const weekDiff = (now.getTime() - date.getTime()) / (7 * 86400000);
      if (weekDiff < 4 && weekDiff >= 0) {
        const weekNum = 4 - Math.floor(weekDiff);
        const key = `W${weekNum}`;
        weeklyVolume[key] = (weeklyVolume[key] || 0) + vol;
      }

      const cur = maxWeights[set.exercise_name];
      if (!cur) {
        maxWeights[set.exercise_name] = { weight: w, date: set.created_at };
        if (sameMonth(date, now)) {
          newPRs.push({ ex: set.exercise_name, weight: w, prev: 0, date: set.created_at });
        }
      } else if (w > cur.weight) {
        if (sameMonth(date, now)) {
          newPRs.push({ ex: set.exercise_name, weight: w, prev: cur.weight, date: set.created_at });
        }
        maxWeights[set.exercise_name] = { weight: w, date: set.created_at };
      }

      const label = `${MONTHS_CHART[date.getMonth()]} ${date.getDate()} ’${String(date.getFullYear()).slice(-2)}`;
      const e1rm = w > 0 && r > 0 ? Math.round(w * (1 + r / 30) * 10) / 10 : 0;
      const arr = (exerciseHistory[set.exercise_name] ||= []);
      const existing = arr.find((h) => h.date === label);
      if (existing) {
        if (w > existing.val) existing.val = w;
        if (e1rm > existing.oneRm) existing.oneRm = e1rm;
      } else {
        arr.push({ date: label, val: w, oneRm: e1rm });
      }
    }

    newPRs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      muscleSets:Array.from(counts.entries()).sort((a,b)=>b[1]-a[1]),
      overview: {
        workoutsThisMonth,
        workoutsDiff: workoutsThisMonth - workoutsLastMonth,
        volumeThisMonth,
        volumeDiffPct:
          volumeLastMonth > 0
            ? Math.round(Math.abs(((volumeThisMonth - volumeLastMonth) / volumeLastMonth) * 100))
            : 0,
        volumeUp: volumeThisMonth >= volumeLastMonth,
        prsThisMonth: newPRs.length,
        currentStreak,
        longestStreak,
      },
      prs: newPRs,
      prBoard: Object.entries(maxWeights)
        .filter(([, v]) => v.weight > 0)
        .map(([ex, v]) => ({ ex, weight: v.weight, date: v.date }))
        .sort((a, b) => b.weight - a.weight),
      weeklyVolume: [
        { w: "W1", val: weeklyVolume["W1"] || 0 },
        { w: "W2", val: weeklyVolume["W2"] || 0 },
        { w: "W3", val: weeklyVolume["W3"] || 0 },
        { w: "W4", val: weeklyVolume["W4"] || 0 },
      ],
      exerciseHistory,
      uniqueExercises: Array.from(uniqueExercises),
    };
  } catch {
    return null;
  }
}

// --- Plan ---

// Same accent tokens as the web styles.css
export const ACCENT_COLORS: Record<string, string> = {
  push: "#D87240",
  pull: "#808BA3",
  legs: "#B78B51",
  upper: "#C76A52",
  primary: "#CA6B39",
};

// Same rules as the web getSplitAccent
export function getSplitAccent(
  name: string | null | undefined,
  muscleGroups: string[] | null | undefined,
  fallback = "primary",
): string {
  const n = (name ?? "").toLowerCase();
  const mgs = (muscleGroups ?? []).map((m) => m.toLowerCase());
  if (/\bpush\b/.test(n)) return "push";
  if (/\bpull\b/.test(n)) return "pull";
  if (/\b(leg|legs|lower|quad|hamstring|glute|calf|abs?)\b/.test(n)) return "legs";
  if (/\b(upper|arms?|shoulder|chest|back)\b/.test(n)) return "upper";
  const hasPush = ["chest", "triceps", "shoulders"].some((m) => mgs.includes(m));
  const hasPull = ["back", "biceps", "forearms"].some((m) => mgs.includes(m));
  const hasLegs = ["quads", "hamstrings", "glutes", "calves", "core"].some((m) =>
    mgs.includes(m),
  );
  if (hasLegs && !hasPush && !hasPull) return "legs";
  if (hasPush && !hasPull) return "push";
  if (hasPull && !hasPush) return "pull";
  return fallback || "primary";
}

export async function deleteCustomDay(id: string, userId: string): Promise<void> {
  const all=await getLocalDays(userId);
  if(!all.some(d=>d.id===id && d.user_id==="local")){
  const { error } = await supabase
    .from("custom_workout_days")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
  }
  // getCustomDays merges the device cache back in on every load, so a delete
  // that only hits the server resurrects the split on the next refresh.
  try {
    const local = await getLocalDays(userId);
    await AsyncStorage.setItem(
      LOCAL_KEY+":"+userId,
      JSON.stringify(local.filter((d) => d.id !== id)),
    );
  } catch {
    /* cache stays as it is; the server delete below still runs */
  }
  try {
    await AsyncStorage.removeItem(`ironlog:draft:${userId}:${id}`);
    await AsyncStorage.removeItem(`ironlog:supersets:${userId}:${id}`);
  } catch {
    /* nothing cached for that split */
  }

}

// --- Split editor ---

export async function createCustomDay(
  userId: string,
  data: {
    name: string;
    subtitle: string | null;
    accent: string;
    muscle_groups: string[];
    exercises: string[];
  },
): Promise<{ id: string }> {
  const id = uuidv4();
  const now = new Date().toISOString();
  const { error } = await supabase.from("custom_workout_days").insert({
    id,
    user_id: userId,
    created_at: now,
    updated_at: now,
    ...data,
  });
  if (error) throw error;
  return { id };
}

export async function updateCustomDay(
  id: string,
  userId: string,
  data: Partial<{
    name: string;
    subtitle: string | null;
    accent: string;
    muscle_groups: string[];
    exercises: string[];
  }>,
): Promise<void> {
  const days=await getLocalDays(userId);
  const stamp=new Date().toISOString();
  const changed=days.map(d=>d.id===id?{...d,...data,updated_at:stamp}:d);
  if(days.some(d=>d.id===id&&d.user_id==="local")){
    await AsyncStorage.setItem(LOCAL_KEY+":"+userId,JSON.stringify(changed));
    return;
  }
  const { error } = await supabase
    .from("custom_workout_days")
    .update({ ...data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
  await AsyncStorage.setItem(LOCAL_KEY+":"+userId,JSON.stringify(changed)).catch(()=>{});
}

// --- Day detail: per-exercise insights and notes ---

export type LastSetEntry = { weight: number | null; reps: number | null; set_number: number };
export type ExerciseInsight = {
  lastSets: LastSetEntry[];
  bestWeight: number | null;
  lastDate: string | null;
};

// Mirrors the web buildInsights: for each exercise, the most recent session's
// sets and the all-time best weight.
export async function getExerciseInsights(
  userId: string | undefined,
  exercises: string[],
): Promise<Record<string, ExerciseInsight>> {
  const out: Record<string, ExerciseInsight> = {};
  if (!userId || exercises.length === 0) return out;
  try {
    const { data, error } = await supabase
      .from("set_logs")
      .select("session_id,exercise_name,set_number,weight,reps,created_at")
      .eq("user_id", userId)
      .in("exercise_name", exercises)
      .order("created_at", { ascending: false })
      .limit(800);
    if (error || !data) return out;
    for (const ex of exercises) {
      const exRows = data.filter((r) => r.exercise_name === ex);
      const latestSessionId = exRows[0]?.session_id ?? null;
      const lastSets = latestSessionId
        ? exRows
            .filter((r) => r.session_id === latestSessionId)
            .map((r) => ({ weight: r.weight, reps: r.reps, set_number: r.set_number }))
            .sort((a, b) => a.set_number - b.set_number)
        : [];
      const bestWeight = exRows.reduce<number | null>((max, r) => {
        if (r.weight == null) return max;
        return max == null || r.weight > max ? r.weight : max;
      }, null);
      const lastDate = exRows.find((r) => r.session_id === latestSessionId)?.created_at ?? null;
      out[ex] = { lastSets, bestWeight, lastDate };
    }
  } catch {
    /* offline */
  }
  return out;
}

export async function getExerciseNotes(
  userId: string | undefined,
  exercises: string[],
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (!userId || exercises.length === 0) return map;
  try {
    const { data, error } = await supabase
      .from("exercise_notes")
      .select("exercise_name,note")
      .eq("user_id", userId)
      .in("exercise_name", exercises);
    if (!error && data) {
      for (const r of data) map[r.exercise_name as string] = (r.note as string) ?? "";
    }
  } catch {
    /* offline */
  }
  return map;
}

export async function saveExerciseNote(
  userId: string,
  exerciseName: string,
  note: string,
): Promise<void> {
  const trimmed = note.trim();
  if (!trimmed) {
    const { error } = await supabase
      .from("exercise_notes")
      .delete()
      .eq("user_id", userId)
      .eq("exercise_name", exerciseName);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from("exercise_notes").upsert(
    {
      user_id: userId,
      exercise_name: exerciseName,
      note: trimmed,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,exercise_name" },
  );
  if (error) throw error;
}

export type BodyMeasurement = {
  id: string;
  user_id: string;
  created_at: string;
  measured_at: string;
  weight: number | null;
  body_fat: number | null;
  waist: number | null;
  chest: number | null;
  arm: number | null;
  thigh: number | null;
};

export async function getBodyMeasurements(userId: string): Promise<BodyMeasurement[]> {
  const { data, error } = await supabase
    .from("body_measurements")
    .select("*")
    .eq("user_id", userId)
    .order("measured_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  return (data ?? []) as BodyMeasurement[];
}

export async function saveBodyMeasurement(
  userId: string,
  entry: Partial<Omit<BodyMeasurement, "id" | "user_id" | "created_at">>,
): Promise<void> {
  const { error } = await supabase.from("body_measurements").insert({
    user_id: userId,
    measured_at: entry.measured_at ?? new Date().toISOString(),
    weight: entry.weight ?? null,
    body_fat: entry.body_fat ?? null,
    waist: entry.waist ?? null,
    chest: entry.chest ?? null,
    arm: entry.arm ?? null,
    thigh: entry.thigh ?? null,
  });
  if (error) throw error;
}

export async function deleteBodyMeasurement(id: string): Promise<void> {
  const { error } = await supabase.from("body_measurements").delete().eq("id", id);
  if (error) throw error;
}

// --- CSV export: the user's full history, theirs to take anywhere ---

export async function exportHistoryCsv(
  userId: string,
): Promise<{ csv: string; sessions: number; sets: number }> {
  const { data: sessions, error: sErr } = await supabase
    .from("workout_sessions")
    .select("id,day,title,performed_at")
    .eq("user_id", userId)
    .order("performed_at", { ascending: true })
    .limit(5000);
  if (sErr) throw sErr;
  const { data: logs, error: lErr } = await supabase
    .from("set_logs")
    .select("session_id,exercise_name,set_number,weight,reps")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(20000);
  if (lErr) throw lErr;
  const days = await getCustomDays(userId);
  const dayName = new Map(days.map((d) => [d.id, d.name]));
  const byId = new Map((sessions ?? []).map((s) => [s.id, s]));
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ["date,routine,exercise,set_number,weight_kg,reps"];
  let sets = 0;
  for (const l of logs ?? []) {
    const s = byId.get(l.session_id);
    if (!s) continue;
    const date = (s.performed_at ?? "").slice(0, 10);
    const routine = s.title?.trim() || dayName.get(s.day) || s.day;
    lines.push(
      [date, esc(routine), esc(l.exercise_name), String(l.set_number), l.weight ?? "", l.reps ?? ""].join(","),
    );
    sets++;
  }
  return { csv: lines.join("\n"), sessions: sessions?.length ?? 0, sets };
}

// --- CSV import (same format as exportHistoryCsv) ---

export type CsvImportGroup = {
  date: string;
  title: string;
  rows: SetRowInput[];
};

// Minimal RFC-4180-ish parser: quoted fields, escaped quotes, CRLF.
export function parseHistoryCsv(text: string): CsvImportGroup[] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let inQ = false;
  const pushField = () => {
    cur.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(cur);
    cur = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") pushField();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      pushRow();
    } else field += ch;
  }
  if (field.length > 0 || cur.length > 0) pushRow();

  const header = rows[0]?.map((h) => h.trim().toLowerCase());
  const need = ["date", "routine", "exercise", "set_number", "weight_kg", "reps"];
  if (!header || need.some((h, i) => header[i] !== h)) {
    throw new Error("Unexpected CSV format");
  }
  const groups = new Map<string, CsvImportGroup>();
  for (const r of rows.slice(1)) {
    if (r.length < 6 || !r[0]?.trim()) continue;
    const date = r[0].trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const title = r[1].trim() || "Imported workout";
    const key = `${title}|${date}`;
    if (!groups.has(key)) groups.set(key, { date, title, rows: [] });
    const w = r[4].trim();
    const rp = r[5].trim();
    groups.get(key)!.rows.push({
      exercise_name: r[2].trim(),
      set_number: parseInt(r[3], 10) || 1,
      weight: w === "" ? null : Number(w),
      reps: rp === "" ? null : parseInt(rp, 10),
    });
  }
  return [...groups.values()];
}

// Inserts one workout_sessions row + its set_logs per group.
// Groups already in history (same title + date) are skipped, never duplicated.
export async function importHistoryCsv(
  userId: string,
  groups: CsvImportGroup[],
): Promise<{ sessions: number; sets: number; skipped: number }> {
  const { data: existing, error } = await supabase
    .from("workout_sessions")
    .select("title,performed_at")
    .eq("user_id", userId)
    .limit(5000);
  if (error) throw error;
  const seen = new Set(
    (existing ?? []).map(
      (s) => `${((s.title as string) ?? "").trim()}|${((s.performed_at as string) ?? "").slice(0, 10)}`,
    ),
  );
  let sessions = 0;
  let sets = 0;
  let skipped = 0;
  for (const g of groups) {
    const key = `${g.title}|${g.date}`;
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    const sessionId = uuidv4();
    const performedAt = new Date(`${g.date}T12:00:00`).toISOString();
    const { error: sErr } = await supabase.from("workout_sessions").insert({
      id: sessionId,
      user_id: userId,
      day: "imported",
      title: g.title,
      performed_at: performedAt,
    });
    if (sErr) throw sErr;
    const rows = g.rows.filter((r) => r.exercise_name);
    if (rows.length > 0) {
      const { error: lErr } = await supabase.from("set_logs").insert(
        rows.map((r) => ({
          id: uuidv4(),
          user_id: userId,
          session_id: sessionId,
          exercise_name: r.exercise_name,
          set_number: r.set_number,
          weight: r.weight,
          reps: r.reps,
          created_at: performedAt,
        })),
      );
      if (lErr) throw lErr;
    }
    sessions++;
    sets += rows.length;
    seen.add(key);
  }
  return { sessions, sets, skipped };
}

// --- Per-account device storage ---
// Device-local data (profile, food logs, macro targets) must never leak
// across accounts on a shared phone: everything is namespaced by user id.
export const nsKey = (base: string, userId: string) => `${base}:${userId}`;

// Reads the namespaced key first; on first read after the change, migrates a
// legacy un-namespaced value into the user's namespace and removes it.
export async function getNamespacedItem(base: string, userId: string): Promise<string | null> {
  try {
    const namespaced = nsKey(base, userId);
    const v = await AsyncStorage.getItem(namespaced);
    if (v != null) return v;
    const legacy = await AsyncStorage.getItem(base);
    if (legacy != null) {
      await AsyncStorage.setItem(namespaced, legacy).catch(() => {});
      await AsyncStorage.removeItem(base).catch(() => {});
      return legacy;
    }
  } catch {
    /* ignore */
  }
  return null;
}
