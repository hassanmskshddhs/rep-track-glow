import {readDefaults, workoutKey} from "./workoutDefaults";
import {Focus} from "./Focus";
import {useLibrary} from "./TrainingTools";
import {searchLibrary} from "./programTools";
import { themed } from "./theme";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import { ShareCard, ShareCardData } from "./ShareCard";
import type { Session } from "@supabase/supabase-js";
import { colors, PrimaryButton, RiseIn } from "./ui";
import { useBackHandler } from "./back";
import { ArrowRight, Calculator, Check, Flame, Link2, RotateCcw, Sparkles, StickyNote, Trophy, Unlink } from "lucide-react-native";
import {
  CustomDay,
  ExerciseInsight,
  getExerciseInsights,
  getExerciseNotes,
  saveExerciseNote,
  saveWorkoutSession,
  SetRowInput,
  updateCustomDay,
} from "./data";
import { cancelRestDone, hideWorkoutActive, scheduleRestDone, showWorkoutActive } from "./notifications";

import Shot, {captureRef} from "./shot";
import {targetKey,parseTargets,type Targets,effortLabel, validNumbers, type Effort} from "./training";
const ViewShot=Platform.OS==="web"?null:Shot;
const captureRefShot=Platform.OS==="web"?null:captureRef;

const haptic = (fn: () => Promise<void>) => {
  fn().catch(() => {}); // no-op on web/unsupported
};

type SetKind = "N" | "W" | "D" | "F";
type SetRow = Effort & { weight: string; reps: string; done?: boolean; kind?: SetKind };

const SET_KIND_ORDER: SetKind[] = ["N", "W", "D", "F"];
const SET_KIND_META: Record<SetKind, { title: string; color: string }> = {
  N: { title: "Working set", color: "#9fb5a8" },
  W: { title: "Warm-up (not saved)", color: "#7ea6ff" },
  D: { title: "Drop set", color: "#f0b866" },
  F: { title: "To failure", color: "#ff8f7a" },
};
function nextSetKind(k?: SetKind): SetKind {
  return SET_KIND_ORDER[(SET_KIND_ORDER.indexOf(k ?? "N") + 1) % SET_KIND_ORDER.length];
}
type SetsState = Record<string, SetRow[]>;

// Double-progression, same as the web day page
const DEFAULT_MIN_REPS = 8;
const DEFAULT_MAX_REPS = 12;

const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
const BAR_KG = 20;

function platesPerSide(total: number): { plates: number[]; remainder: number } {
  if (!Number.isFinite(total) || total <= BAR_KG) return { plates: [], remainder: 0 };
  let side = (total - BAR_KG) / 2;
  const out: number[] = [];
  for (const p of PLATES_KG) {
    while (side + 1e-9 >= p) {
      out.push(p);
      side -= p;
    }
  }
  return { plates: out, remainder: Math.round(side * 2 * 100) / 100 };
}

function parseRepRange(name: string): { min: number; max: number } {
  const m = name.match(/(\d+)\s*-\s*(\d+)\s*reps?/i);
  if (m) return { min: parseInt(m[1], 10), max: parseInt(m[2], 10) };
  return { min: DEFAULT_MIN_REPS, max: DEFAULT_MAX_REPS };
}

type Intensity = "easy" | "steady" | "savage";

// Accept Arabic-Indic (٠١٢٣٤٥٦٧٨٩) and Eastern Arabic (۰۱۲۳۴۵۶۷۸۹) digits plus the
// Arabic decimal separator, so Egyptian users can type numbers their way.
function normalizeDigits(v: string): string {
  return v
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٫،]/g, ".");
}

// Intensity changes the math, not just the mood:
// easy = earn the jump with 4 extra reps at the top, steady = classic double
// progression, savage = double the weight jump.
const INTENSITY_META: Record<Intensity, { label: string; bonusReps: number; jump: number }> = {
  easy: { label: "Easy", bonusReps: 4, jump: 2.5 },
  steady: { label: "Steady", bonusReps: 0, jump: 2.5 },
  savage: { label: "Savage", bonusReps: 0, jump: 5 },
};

// Epley estimate: the one number every suggestion is checked against.
const e1rm = (weight: number, reps: number) => weight * (1 + reps / 30);

type CoachCall = {
  headline: string;
  why: string;
  applyWeight: number | null;
  applyReps: number | null;
};

function formatShortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// The transparent coach: every suggestion is a calculation from your own log,
// shown with its numbers. Double progression on the top weight, checked
// against the Epley e1RM of your best set, rounded to loadable plates.
function buildCoachCall(
  exercise: string,
  insight: ExerciseInsight | undefined,
  intensity: Intensity,
): CoachCall {
  const range = parseRepRange(exercise);
  const { bonusReps, jump } = INTENSITY_META[intensity];
  const cap = range.max + bonusReps;
  const lastSets = insight?.lastSets;
  if (!lastSets || lastSets.length === 0) {
    return {
      headline: `First time logging this one`,
      why: `No history yet. Start with a weight you own, aim for ${range.min}-${range.max} clean reps, and I’ll take it from there next session.`,
      applyWeight: null,
      applyReps: null,
    };
  }
  const valid = lastSets.filter((s) => s.weight != null && s.reps != null);
  if (valid.length === 0) {
    return {
      headline: `Aim for ${range.min}-${range.max} reps`,
      why: "Last session had no tracked sets for this, so we're starting fresh on targets.",
      applyWeight: null,
      applyReps: null,
    };
  }
  const topWeight = Math.max(...valid.map((s) => s.weight as number));
  const topSets = valid.filter((s) => s.weight === topWeight);
  const maxReps = Math.max(...topSets.map((s) => s.reps as number));
  // e1RM guards the suggestion so it never outruns what his best set supports.
  // Computed internally only - Hassan wants the answer, not the equation.
  const est = e1rm(topWeight, maxReps);
  const date = formatShortDate(insight?.lastDate);
  const when = date ? `On ${date}` : "Last session";
  const lastStr = valid.map((s) => `${s.weight}×${s.reps}`).join(", ");
  const allHit = topSets.every((s) => (s.reps as number) >= cap);
  if (allHit) {
    const targetReps = intensity === "savage" ? range.min + 2 : range.min;
    let next = round25(topWeight + jump);
    // Never suggest more than his e1RM supports for the target reps.
    const saneCap = round25(est / (1 + targetReps / 30));
    if (next > saneCap && saneCap > topWeight) next = saneCap;
    if (next <= topWeight) next = topWeight + 2.5;
    return {
      headline: `Go ${next}kg today`,
      why: `${when}: ${lastStr}. Every top set reached ${cap}+ reps, so the jump is earned. Aim for ${targetReps} clean reps at the new weight.`,
      applyWeight: next,
      applyReps: targetReps,
    };
  }
  const got = topSets.reduce((sum, s) => sum + (s.reps as number), 0);
  const want = topSets.length * cap;
  const pushBy = intensity === "savage" ? 3 : intensity === "steady" ? 2 : 1;
  const target = Math.min(cap, maxReps + pushBy);
  return {
    headline: `Hold at ${topWeight}kg`,
    why: `${when}: ${lastStr} - ${got} of ${want} reps at the top weight. Hold until every set reaches ${cap}, then we jump ${jump}kg. Today: aim for ${target} on your first set.`,
    applyWeight: topWeight,
    applyReps: target,
  };
}

function round25(w: number): number {
  return Math.round(w / 2.5) * 2.5;
}

// Classic ramp to the working weight: empty bar, then 40/60/80%.
function warmUpSets(working: number): { w: number; reps: number }[] {
  if (!Number.isFinite(working) || working <= BAR_KG) return [];
  const steps = [
    { w: BAR_KG, reps: 10 },
    { w: round25(working * 0.4), reps: 8 },
    { w: round25(working * 0.6), reps: 6 },
    { w: round25(working * 0.8), reps: 3 },
  ];
  const seen = new Set<number>();
  return steps.filter((s) => {
    if (s.w > working || s.w < BAR_KG || seen.has(s.w)) return false;
    seen.add(s.w);
    return true;
  });
}

function formatClock(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Set completion check: springs and fills when a set is marked done.
function DoneCheck({ done }: { done?: boolean }) {
  const [a] = React.useState(() => new Animated.Value(done ? 1 : 0));
  useEffect(() => {
    Animated.spring(a, {
      toValue: done ? 1 : 0,
      useNativeDriver: false,
      speed: 20,
      bounciness: 12,
    }).start();
  }, [done, a]);
  return (
    <Animated.View
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 1.5,
        alignItems: "center",
        justifyContent: "center",
        borderColor: a.interpolate({ inputRange: [0, 1], outputRange: [colors.border, colors.primary] }),
        backgroundColor: a.interpolate({ inputRange: [0, 1], outputRange: ["rgba(200,242,203,0)", colors.primary] }),
      }}
    >
      <Animated.View style={{ transform: [{ scale: a.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.3, 1] }) }] }}>
        <Check size={14} color={done ? colors.background : colors.mutedForeground} strokeWidth={3} />
      </Animated.View>
    </Animated.View>
  );
}

// Thin animated progress line under the rest bar, drains as the timer runs.
function RestProgress({ remaining, total }: { remaining: number; total: number }) {
  const [a] = React.useState(() => new Animated.Value(1));
  const frac = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  useEffect(() => {
    Animated.timing(a, { toValue: frac, duration: 300, easing: Easing.linear, useNativeDriver: false }).start();
  }, [frac, a]);
  return (
    <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 2, overflow: "hidden", marginBottom: 8 }}>
      <Animated.View
        style={{
          height: 3,
          backgroundColor: colors.primary,
          width: a.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
        }}
      />
    </View>
  );
}

export function LoggerScreen({
  day,
  session,
  onBack,
  onSaved,
  onHide,
}: {
  day: CustomDay;
  session: Session;
  onBack: () => void;
  onSaved: () => void;
  // Leave the workout without ending it: the screen stays mounted (hidden),
  // so the timer and every typed set survive. App shows a resume banner.
  onHide?: (startedAt: number) => void;
}) {
  const userId = session.user.id;
  const entries=useLibrary(userId);
  const [targets,setTargets]=useState<Targets>(()=>Object.create(null));
  const [overview,showOverview]=useState(false);
  const [lastLogged,rememberLog]=useState<{name:string;index:number}|null>(null);
  const [details,showDetails]=useState(false);
  const [pendingSync,setPendingSync]=useState(false);
  const [query,search]=useState("");
  const [exercises, setExercises] = useState<string[]>(
    Array.isArray(day.exercises) ? day.exercises : [],
  );
  const [insights, setInsights] = useState<Record<string, ExerciseInsight>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteEditing, setNoteEditing] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [removingEx, setRemovingEx] = useState<string | null>(null);
  const [renamingEx, setRenamingEx] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [notice, setNotice] = useState<{ title: string; msg: string } | null>(null);
  const [platesFor, setPlatesFor] = useState<string | null>(null);
  const [warmFor, setWarmFor] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<string | null>(null);
  const [savedPRs, setSavedPRs] = useState<string[]>([]);
  const [savedCard, setSavedCard] = useState<ShareCardData | null>(null);
  const [sharingCard, setSharingCard] = useState(false);
  const shotRef = useRef<any>(null);
  const [intensity, setIntensity] = useState<Intensity>("steady");
  const [coachEnabled, setCoachEnabled] = useState(true);

  const draftKey = `ironlog:draft:${userId}:${day.id}`;
  const intensityKey = "ironlog:coach:intensity";
  const supersetKey = `ironlog:supersets:${userId}:${day.id}`;
  // Supersets: links[exercise] = run it straight into the NEXT exercise, no rest between.
  // Device-local like rest timer prefs; no change to shared tables.
  const [links, setLinks] = useState<Record<string, boolean>>({});

  const emptyState = (): SetsState =>
    Object.fromEntries(exercises.map((e) => [e, [{ weight: "", reps: "" }]]));

  const [state, setState] = useState<SetsState>(emptyState);
  const [hydrated, setHydrated] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // Rest timer: auto-starts when a set is marked done.
  const [defaults,setDefaults] = useState(()=>readDefaults(null));
  const [restTarget, setRestTarget] = useState(90);
  const [restFor, setRestFor] = useState<string | null>(null);
  const [restByEx, setRestByEx] = useState<Record<string, number>>({});
  const [restDeadline, setRestDeadline] = useState<number | null>(null);
  const [restRemaining, setRestRemaining] = useState(90);
  const [restTotal, setRestTotal] = useState(90);
  useEffect(()=>{
    let active=true;
    AsyncStorage.getItem(workoutKey(userId)).then(raw=>{
      if(!active)return;
      const value=readDefaults(raw);
      setDefaults(value);
      showOverview(value.overview);
      setRestTarget(value.rest);
      setRestRemaining(value.rest);
      setRestTotal(value.rest);
    }).catch(()=>{});
    return ()=>{active=false};
  },[userId]);
  const [reviewOpen, setReviewOpen] = useState(false);
  // Hardware back: close whatever sheet/dialog is open, topmost first.
  const anyOverlay = !!(
    notice || savedSummary || resetOpen || reviewOpen || renamingEx ||
    removingEx || platesFor || warmFor || noteEditing || menuFor || addOpen
  );
  useBackHandler(anyOverlay, () => {
    if (notice) setNotice(null);
    else if (savedSummary) {
      setSavedSummary(null);
      setSavedPRs([]);
      setSavedCard(null);
      onSaved();
    } else if (resetOpen) setResetOpen(false);
    else if (reviewOpen) setReviewOpen(false);
    else if (renamingEx) setRenamingEx(null);
    else if (removingEx) setRemovingEx(null);
    else if (platesFor) setPlatesFor(null);
    else if (warmFor) setWarmFor(null);
    else if (noteEditing) setNoteEditing(null);
    else if (menuFor) setMenuFor(null);
    else if (addOpen) setAddOpen(false);
    else return false;
    return true;
  });
  const [saving, setSaving] = useState(false);
  const savingRef=useRef(false);
  // The clock only runs once the workout is actually started. Opening a split
  // used to start it, which counted minutes he never trained.
  const [started, setStarted] = useState(false);
  const startRef = useRef<number | null>(null);

  // Load per-exercise history insights and saved notes.
  useEffect(() => {
    let live = true;
    (async () => {
      const [ins, nts] = await Promise.all([
        getExerciseInsights(userId, exercises),
        getExerciseNotes(userId, exercises),
      ]);
      if (!live) return;
      setInsights(ins);
      setNotes(nts);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const applyCall = (ex: string, call: CoachCall) => {
    if (call.applyWeight == null) return;
    haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    setState((cur) => {
      const rows = [...(cur[ex] ?? [{ weight: "", reps: "" }])];
      // Fill every untouched working set so the whole exercise follows the call.
      let filled = 0;
      const nextRows = rows.map((r) => {
        if (r.done || r.kind==="W" || r.weight !== "") return r;
        filled++;
        return {
          ...r,
          weight: String(call.applyWeight),
          ...(call.applyReps != null && r.reps === "" ? { reps: String(call.applyReps) } : {}),
        };
      });
      if (filled === 0) return cur;
      return { ...cur, [ex]: nextRows };
    });
  };

  // Per-exercise rest times, saved on this device.
  useEffect(() => {
    AsyncStorage.getItem("ironlog:rest-by-ex")
      .then((v) => {
        if (v) {
          const parsed = JSON.parse(v);
          if (parsed && typeof parsed === "object") setRestByEx(parsed);
        }
      })
      .catch(() => {});
  }, []);

  const rememberRest = (ex: string, t: number) => {
    setRestByEx((cur) => {
      const next = { ...cur, [ex]: t };
      AsyncStorage.setItem("ironlog:rest-by-ex", JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  // Restore the coach intensity preference.
  useEffect(() => {
    AsyncStorage.getItem(intensityKey)
      .then((v) => {
        if (v === "easy" || v === "steady" || v === "savage") setIntensity(v);
      })
      .catch(() => {});
    AsyncStorage.getItem("ironlog:coach:enabled")
      .then((v) => setCoachEnabled(v !== "0"))
      .catch(() => {});
  }, [intensityKey]);

  const pickIntensity = (v: Intensity) => {
    setIntensity(v);
    haptic(() => Haptics.selectionAsync());
    AsyncStorage.setItem(intensityKey, v).catch(() => {});
  };

  // Restore any in-progress draft, like the web logger.
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(draftKey);
        const goals=await AsyncStorage.getItem(targetKey(userId,day.id)).then(parseTargets).catch(()=>Object.create(null) as Targets);
        setTargets(goals);
        if(!raw)setState(Object.fromEntries(exercises.map(ex=>[ex,Array.from({length:Number(goals[ex]?.sets)||1},()=>({weight:"",reps:""}))])));
        if (raw) {
          const parsed = JSON.parse(raw) as { sets?: SetsState; startedAt?: number; exercises?:string[] };
          if(day.id==="quick-workout" && Array.isArray(parsed.exercises) && parsed.exercises.length){
            setExercises(parsed.exercises);
            setNotice({title:"Quick workout resumed",msg:"Your unfinished exercises were restored. Add more movements or finish this workout first."});
          }
          if (parsed.sets && typeof parsed.sets === "object") {
            setState({ ...emptyState(), ...parsed.sets });
          }
          if (parsed.startedAt && parsed.startedAt < Date.now()) {
            startRef.current = parsed.startedAt;
            setStarted(true);
            setElapsed(Math.floor((Date.now() - parsed.startedAt) / 1000));
          }
        }
        const rawLinks = await AsyncStorage.getItem(supersetKey);
        if (rawLinks) {
          const parsed = JSON.parse(rawLinks) as Record<string, boolean>;
          if (parsed && typeof parsed === "object") setLinks(parsed);
        }
      } catch {
        /* ignore */
      }
      setHydrated(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // Persist the draft on every change.
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(
      draftKey,
      JSON.stringify({ exercises,sets: state, startedAt: startRef.current }),
    ).catch(() => {});
  }, [exercises,state, hydrated, draftKey,started]);

  // Session timer - idle until the workout is started.
  useEffect(() => {
    if (!started) return;
    const tick = () => {
      const from = startRef.current;
      if (from == null) return;
      setElapsed(Math.floor((Date.now() - from) / 1000));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [started]);

  const beginWorkout = React.useCallback(() => {
    if (startRef.current != null) return;
    const now = Date.now();
    startRef.current = now;
    setStarted(true);
    setElapsed(0);
    haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    void showWorkoutActive(day.name, now);
  },[day.name]);
  useEffect(()=>{
    if(!hydrated || started)return;
    const timer=setTimeout(beginWorkout,0);
    return ()=>clearTimeout(timer);
  },[hydrated,started,beginWorkout]);

  const update = (ex: string, idx: number, field: keyof SetRow, value: string | SetKind) => {
    const cleaned =
      field === "kind" ? value : normalizeDigits(String(value)).replace(/[^0-9.]/g, "");
    setState((s) => ({
      ...s,
      [ex]: s[ex].map((r, i) => (i === idx ? { ...r, [field]: cleaned } : r)),
    }));
  };

  const toggleSetDone = (ex: string, idx: number) => {
    const marking = !state[ex]?.[idx]?.done;
    setState((s) => {

      return {
        ...s,
        [ex]: s[ex].map((r, i) => (i === idx ? { ...r, done: marking } : r)),
      };
    });
    if (marking) {
      rememberLog({name:ex,index:idx});
      // Logging the first set is a start too - it just starts the clock now
      // instead of when the split was opened.
      if (startRef.current == null) beginWorkout();
      haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      // In a superset chain, rest only starts after the last linked exercise.
      if (links[ex] && exercises.indexOf(ex) < exercises.length - 1) return;
      const t = restByEx[ex] ?? defaults.rest;
      setRestFor(ex);
      setRestTarget(t);
      setRestRemaining(t);
      setRestTotal(t);
      setRestDeadline(Date.now() + t * 1000);
    }
  };

  const toggleLink = (ex: string) => {
    haptic(() => Haptics.selectionAsync());
    setLinks((cur) => {
      const next = { ...cur };
      if (next[ex]) delete next[ex];
      else next[ex] = true;
      AsyncStorage.setItem(supersetKey, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  // While the app is away the rest alert lives in the notification shade, so
  // the timer still reaches him with the screen off. In the foreground the
  // in-app bar already covers it, so nothing is posted.
  useEffect(() => {
    if (!restDeadline) return;
    const post = () => {
      const seconds = Math.ceil((restDeadline - Date.now()) / 1000);
      if (seconds > 0) void scheduleRestDone(seconds, restFor);
    };
    if (AppState.currentState !== "active") post();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void cancelRestDone();
      else post();
    });
    return () => {
      sub.remove();
      void cancelRestDone();
    };
  }, [restDeadline, restFor]);

  useEffect(() => {
    if (!restDeadline) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((restDeadline - Date.now()) / 1000));
      setRestRemaining(seconds);
      if (seconds <= 0) {
        setRestDeadline(null);
        haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [restDeadline]);

  const addSet = (ex: string) =>
    setState((s) => ({ ...s, [ex]: [...s[ex], { weight: "", reps: "" }] }));

  const removeSet = (ex: string, idx: number) =>
    setState((s) => ({
      ...s,
      [ex]: s[ex].length > 1 ? s[ex].filter((_, i) => i !== idx) : s[ex],
    }));

  const persistExercises = async (next: string[]) => {
    setExercises(next);
    if(day.id==="quick-workout")return;
    try {
      await updateCustomDay(day.id, userId, { exercises: next });
    } catch {
      /* offline: keep local */
    }
  };

  const removeExercise = (ex: string) => {
    const next = exercises.filter((e) => e !== ex);
    setState((s) => {
      const copy = { ...s };
      delete copy[ex];
      return copy;
    });
    setRemovingEx(null);
    void persistExercises(next);
  };

  const commitRename = () => {
    if (!renamingEx) return;
    const n = renameDraft.trim();
    if (n && n !== renamingEx) {
      const next = exercises.map((e) => (e === renamingEx ? n : e));
      setState((s) => {
        const copy = { ...s };
        if (copy[renamingEx]) {
          copy[n] = copy[renamingEx];
          delete copy[renamingEx];
        }
        return copy;
      });
      void persistExercises(next);
    }
    setRenamingEx(null);
  };

  const saveNote = async (ex: string) => {
    const text = noteDraft;
    setNotes((n) => ({ ...n, [ex]: text }));
    setNoteEditing(null);
    try {
      await saveExerciseNote(userId, ex, text);
    } catch {
      /* offline: keep local */
    }
  };

  const filledRows = (): SetRowInput[] => {
    const rows: SetRowInput[] = [];
    for (const ex of exercises) {
      let setNumber = 0;
      (state[ex] ?? []).forEach((r) => {
        if (r.kind === "W") return; // warm-ups are never saved to history
        const w = r.weight === "" ? null : Number(r.weight);
        const reps = r.reps === "" ? null : Number(r.reps);
        if (w === null && reps === null) return;
        setNumber += 1;
        rows.push({ exercise_name: ex, set_number: setNumber, weight: w, reps, detail:effortLabel(r) });
      });
    }
    return rows;
  };

  const rows = filledRows();

  const doReset = async () => {
    setRestDeadline(null);rememberLog(null);
    setState(emptyState());
    startRef.current = null;
    setStarted(false);
    setElapsed(0);
    void hideWorkoutActive();
    void cancelRestDone();
    try {
      await AsyncStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
  };

  const confirmReset = () => setResetOpen(true);

  // Capture the summary card to a PNG and hand it to the system share sheet.
  const shareSavedCard = async () => {
    if (!captureRefShot || !shotRef.current || sharingCard) return;
    setSharingCard(true);
    try {
      const uri = await captureRefShot(shotRef.current, { format: "png", quality: 1, result: "tmpfile" });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Share your workout" });
      }
    } catch {
      /* capture/share cancelled or unsupported */
    } finally {
      setSharingCard(false);
    }
  };

  const save = async () => {
    if (savingRef.current || !hydrated) return;
    if(exercises.some(ex=>(state[ex]??[]).some(r=>!validNumbers(r)))){
      setReviewOpen(false);
      setNotice({title:"Check your numbers",msg:"Use whole reps and RIR, decimal weights and RPE between 0 and 10."});
      return;
    }
    savingRef.current=true;
    setSaving(true);
    try {
      const synced=await saveWorkoutSession(userId, day.id, day.name, rows);
      setPendingSync(!synced);
      await AsyncStorage.removeItem(draftKey).catch(() => {});
      void hideWorkoutActive();
      void cancelRestDone();
      setReviewOpen(false);
      const totalVolume = rows.reduce((a, r) => a + (r.weight ?? 0) * (r.reps ?? 0), 0);
      const totalReps = rows.reduce((a, r) => a + (r.reps ?? 0), 0);
      const bestByEx = new Map<string, { weight: number; reps: number }>();
      const prs: string[] = [];
      for (const r of rows) {
        if (r.weight == null) continue;
        const cur = bestByEx.get(r.exercise_name);
        if (!cur || r.weight > cur.weight) bestByEx.set(r.exercise_name, { weight: r.weight, reps: r.reps ?? 0 });
        const prevBest = insights[r.exercise_name]?.bestWeight;
        if (prevBest != null && r.weight > prevBest && !prs.includes(r.exercise_name)) {
          prs.push(r.exercise_name);
        }
      }
      const topLifts = [...bestByEx.entries()].sort((a, b) => b[1].weight - a[1].weight).slice(0, 3);
      const lines = [
        ...(synced?[]:["Saved on device · sync pending"]),
        `${day.name}`,
        `Volume: ${Math.round(totalVolume).toLocaleString()} kg`,
        `${rows.length} sets · ${totalReps} reps`,
      ];
      if (prs.length) {
        lines.push("");
        prs.forEach((p) => lines.push(`New PR: ${p}`));
      }
      if (topLifts.length) {
        lines.push("", "Top lifts:");
        topLifts.forEach(([ex, l]) => lines.push(`• ${ex}: ${l.weight}kg × ${l.reps}`));
      }
      lines.push("", "— Logged with IronLog");
      setSavedPRs(prs);
      setSavedSummary(lines.join("\n"));
      setSavedCard({
        dayName: day.name,
        dateLabel: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
        volume: totalVolume,
        sets: rows.length,
        reps: totalReps,
        durationMin: Math.max(1, Math.round(elapsed / 60)),
        prs,
        topLifts: topLifts.map(([name, l]) => ({ name, weight: l.weight, reps: l.reps })),
      });
      haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    } catch (e) {
      setNotice({
        title: "Could not save",
        msg: e instanceof Error ? e.message : "Check your connection and try again.",
      });
    } finally {
      savingRef.current=false;
      setSaving(false);
    }
  };

  if(!hydrated)return <View style={styles.screen}><Text style={{color:colors.foreground,padding:24}}>Loading workout…</Text></View>;
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.screen}
    >
      {!overview && exercises.length>0 ? <Focus day={day.name} names={exercises} sets={state} elapsed={elapsed}
        targets={targets} insights={insights} started={started} start={beginWorkout} change={update} add={addSet}
        hide={()=>onHide?onHide(startRef.current??0):onBack()} advanced={()=>showOverview(true)}
        review={()=>{if(rows.length)setReviewOpen(true);else setNotice({title:"No sets yet",msg:"Log a set before finishing."});}}
        log={(ex,i)=>{
          const row=state[ex]?.[i];
          if(!row)return;
          if(!row.done&&(!validNumbers(row)||Number(row.reps)<1)){
            setNotice({title:"Check this set",msg:"Enter at least one rep. Leave weight blank for bodyweight."});
            return;
          }
          toggleSetDone(ex,i);
        }}
        running={!!restDeadline} weightStep={defaults.step} byEx={restByEx} rest={defaults.rest} remaining={restRemaining} total={restTotal}
        remember={rememberRest} restFor={restFor}
        undoIndex={lastLogged&&lastLogged.name===restFor&&state[lastLogged.name]?.[lastLogged.index]?.done?lastLogged.index:-1}
        undo={()=>{if(lastLogged)toggleSetDone(lastLogged.name,lastLogged.index);setRestDeadline(null);rememberLog(null);}}
        extend={()=>{setRestRemaining(v=>v+15);setRestTotal(v=>v+15);setRestDeadline(v=>v?v+15000:null);}}
        skip={()=>setRestDeadline(null)}
      /> : <>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => exercises.length ? showOverview(false) : onBack()}
          hitSlop={12}
        >
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        {started ? (
          <Text style={styles.timer}>{formatClock(elapsed)}</Text>
        ) : (
          <Pressable onPress={beginWorkout} style={styles.startPill} hitSlop={8}>
            <Text style={styles.startPillText}>Start workout</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.eyebrow}>
        {started
          ? "FOCUS MODE · DRAFTS STAY ON THIS DEVICE"
          : "TIMER PAUSED · STARTS WHEN YOU TAP START"}
      </Text>
      <Text style={styles.title}>{day.name}</Text>

      <ScrollView contentContainerStyle={styles.scroll}>
        {exercises.map((ex, i) => {
          const insight = insights[ex];
          const call = buildCoachCall(ex, insight, intensity);
          const enteredBest = Math.max(
            0,
            ...(state[ex] ?? [])
              .map((r) => parseFloat(r.weight))
              .filter((w) => Number.isFinite(w)),
          );
          const isPR =
            insight?.bestWeight != null && enteredBest > insight.bestWeight;
          return (
          <React.Fragment key={ex}>
          <RiseIn delay={i * 70} style={{ marginTop: 14 }}>
            <View style={styles.card}>
              <View style={styles.exHeaderRow}>
                <Text style={styles.exName}>{ex}</Text>
                {isPR && (
                  <View style={styles.prBadge}>
                    <Text style={styles.prBadgeText}>PR</Text>
                  </View>
                )}
                <Pressable onPress={() => setMenuFor(ex)} hitSlop={10}>
                  <Text style={styles.menuDots}>⋯</Text>
                </Pressable>
              </View>
              {(targets[ex]?.sets||targets[ex]?.reps)&&<Text style={{color:colors.brand,marginVertical:8}}>Plan · {targets[ex].sets||"–"} sets × {targets[ex].reps||"–"} reps</Text>}
              {coachEnabled ? (
              <View style={styles.coachBox}>
                <View style={styles.coachTopRow}>
                  <View style={styles.coachLabelRow}>
                    <Sparkles size={11} color={colors.brand} />
                    <Text style={styles.coachLabel}>COACH’S CALL</Text>
                  </View>
                  <View style={styles.intensityRow}>
                    {(Object.keys(INTENSITY_META) as Intensity[]).map((k) => (
                      <Pressable
                        key={k}
                        onPress={() => pickIntensity(k)}
                        style={[styles.intensityChip, intensity === k && styles.intensityChipOn]}
                        hitSlop={4}
                      >
                        <Text
                          style={[styles.intensityChipText, intensity === k && styles.intensityChipTextOn]}
                        >
                          {INTENSITY_META[k].label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Text style={styles.coachHeadline}>{call.headline}</Text>
                <Text style={styles.coachWhy}>{call.why}</Text>
                {call.applyWeight != null ? (
                  <Pressable onPress={() => applyCall(ex, call)} style={styles.coachApply}>
                    <Text style={styles.coachApplyText}>
                      Use {call.applyWeight}kg{call.applyReps != null ? ` × ${call.applyReps}` : ""}
                    </Text>
                    <ArrowRight size={13} color={colors.brand} />
                  </Pressable>
                ) : null}
              </View>
              ) : null}
              <View style={styles.toolsRow}>
                <Pressable
                  onPress={() => {
                    setNoteEditing(ex);
                    setNoteDraft(notes[ex] ?? "");
                  }}
                  style={[styles.toolChip, !!notes[ex] && styles.toolChipOn]}
                >
                  <StickyNote size={13} color={notes[ex] ? colors.primary : colors.mutedForeground} />
                  <Text style={[styles.toolChipText, !!notes[ex] && styles.toolChipTextOn]}>Note</Text>
                </Pressable>
                <Pressable
                  onPress={() => setWarmFor(warmFor === ex ? null : ex)}
                  style={[styles.toolChip, warmFor === ex && styles.toolChipOn]}
                >
                  <Flame size={13} color={warmFor === ex ? colors.primary : colors.mutedForeground} />
                  <Text style={[styles.toolChipText, warmFor === ex && styles.toolChipTextOn]}>Warm-up</Text>
                </Pressable>
                <Pressable
                  onPress={() => setPlatesFor(platesFor === ex ? null : ex)}
                  style={[styles.toolChip, platesFor === ex && styles.toolChipOn]}
                >
                  <Calculator size={13} color={platesFor === ex ? colors.primary : colors.mutedForeground} />
                  <Text style={[styles.toolChipText, platesFor === ex && styles.toolChipTextOn]}>Plates</Text>
                </Pressable>
              </View>
              {notes[ex] ? (
                <Pressable
                  onPress={() => {
                    setNoteEditing(ex);
                    setNoteDraft(notes[ex] ?? "");
                  }}
                  style={styles.noteLine}
                >
                  <Text style={styles.noteLineText} numberOfLines={2}>{notes[ex]}</Text>
                </Pressable>
              ) : null}
              {warmFor === ex &&
                (() => {
                  const entered = [...(state[ex] ?? [])]
                    .map((r) => parseFloat(r.weight))
                    .find((w) => Number.isFinite(w) && w > 0);
                  const working = entered ?? call.applyWeight ?? undefined;
                  const steps = working ? warmUpSets(working) : [];
                  return (
                    <View style={styles.platesBox}>
                      {!working ? (
                        <Text style={styles.platesHint}>
                          Enter your working weight above and I’ll lay out the ramp.
                        </Text>
                      ) : (
                        <>
                          <Text style={styles.platesHint}>
                            Ramp up to {working}kg - never jump straight to working weight:
                          </Text>
                          <View style={styles.warmList}>
                            {steps.map((s) => (
                              <View key={s.w} style={styles.warmRow}>
                                <Text style={styles.warmWeight}>{s.w}kg</Text>
                                <Text style={styles.warmReps}>x {s.reps}</Text>
                              </View>
                            ))}
                            <View style={[styles.warmRow, styles.warmRowWorking]}>
                              <Text style={[styles.warmWeight, { color: colors.brand }]}>
                                {working}kg
                              </Text>
                              <Text style={[styles.warmReps, { color: colors.brand }]}>
                                working sets
                              </Text>
                            </View>
                          </View>
                        </>
                      )}
                    </View>
                  );
                })()}
              {platesFor === ex &&
                (() => {
                  const lastW = [...(state[ex] ?? [])]
                    .reverse()
                    .find((r) => r.weight !== "" && Number(r.weight) > 0);
                  const total = lastW ? Number(lastW.weight) : 0;
                  const { plates, remainder } = platesPerSide(total);
                  return (
                    <View style={styles.platesBox}>
                      {total <= BAR_KG ? (
                        <Text style={styles.platesHint}>
                          Enter a weight above {BAR_KG} kg to see the plates for a {BAR_KG} kg bar.
                        </Text>
                      ) : (
                        <>
                          <Text style={styles.platesHint}>
                            {total} kg = {BAR_KG} kg bar + each side:
                          </Text>
                          <View style={styles.platesChips}>
                            {plates.map((p, i) => (
                              <View key={i} style={styles.plateChip}>
                                <Text style={styles.plateChipText}>{p}</Text>
                              </View>
                            ))}
                          </View>
                          {remainder > 0 && (
                            <Text style={styles.platesHint}>
                              {remainder} kg can’t be loaded with standard plates.
                            </Text>
                          )}
                        </>
                      )}
                    </View>
                  );
                })()}
              <View style={styles.setHeader}>
                <Text style={[styles.setHeaderText, { width: 44 }]}>SET</Text>
                <Text style={[styles.setHeaderText, { flex: 1 }]}>KG</Text>
                <Text style={[styles.setHeaderText, { flex: 1 }]}>REPS</Text>
                <View style={{ width: 34 }} />
                <View style={{ width: 22 }} />
              </View>
              {(state[ex] ?? []).map((r, idx) => (
                <React.Fragment key={idx}>
                <View
                  style={[
                    styles.setRow,
                    r.done && styles.setRowDone,
                    (r.kind ?? "N") === "W" && styles.setRowWarmup,
                    (r.kind ?? "N") === "D" && styles.setRowDrop,
                    (r.kind ?? "N") === "F" && styles.setRowFailure,
                  ]}
                >
                  {(() => {
                    const kind: SetKind = r.kind ?? "N";
                    const working = (state[ex] ?? [])
                      .slice(0, idx + 1)
                      .filter((s) => (s.kind ?? "N") !== "W").length;
                    const meta = SET_KIND_META[kind];
                    return (
                      <Pressable
                        onPress={() => update(ex, idx, "kind", nextSetKind(r.kind))}
                        hitSlop={4}
                        style={styles.setNum}
                      >
                        <Text style={[styles.setNumText, { color: meta.color }]}>
                          {kind === "N" ? String(working) : kind}
                        </Text>
                      </Pressable>
                    );
                  })()}
                  <TextInput
                    value={r.weight}
                    onChangeText={(v) => update(ex, idx, "weight", v)}
                    keyboardType="decimal-pad"
                    placeholder="—"
                    placeholderTextColor={colors.mutedForeground}
                    style={styles.setInput}
                  />
                  <TextInput
                    value={r.reps}
                    onChangeText={(v) => update(ex, idx, "reps", v)}
                    keyboardType="number-pad"
                    placeholder="—"
                    placeholderTextColor={colors.mutedForeground}
                    style={styles.setInput}
                  />
                  <Pressable onPress={() => toggleSetDone(ex, idx)} hitSlop={6}>
                    <DoneCheck done={r.done} />
                  </Pressable>
                  <Pressable onPress={() => removeSet(ex, idx)} hitSlop={8}>
                    <Text style={styles.removeSet}>×</Text>
                  </Pressable>
                </View>
                {details&&r.kind!=="W"&&<View style={{flexDirection:"row",gap:12,paddingVertical:6}}>
                  {(["rpe","rir"] as const).map(field=><TextInput key={field} accessibilityLabel={field.toUpperCase()+" set "+(idx+1)}
                    style={[styles.setInput,{flex:1}]} placeholder={field.toUpperCase()} placeholderTextColor={colors.mutedForeground}
                    keyboardType="decimal-pad" value={r[field]??""} onChangeText={v=>update(ex,idx,field,v)}/>)}
                </View>}
                </React.Fragment>
              ))}
              <Pressable style={{paddingVertical:12}} onPress={()=>showDetails(v=>!v)}>
                <Text style={{color:colors.mutedForeground}}>{details?"Hide effort":"Track RPE & RIR"} · device only</Text>
              </Pressable>
              <Pressable onPress={() => addSet(ex)} style={styles.addSet}>
                <Text style={styles.addSetText}>+ Add set</Text>
              </Pressable>
            </View>
          </RiseIn>
          {i < exercises.length - 1 ? (
            <Pressable
              onPress={() => toggleLink(ex)}
              hitSlop={6}
              style={[styles.linkRow, links[ex] && styles.linkRowOn]}
            >
              {links[ex] ? (
                <Unlink size={12} color={colors.brand} />
              ) : (
                <Link2 size={12} color={colors.mutedForeground} />
              )}
              <Text style={[styles.linkText, links[ex] && styles.linkTextOn]}>
                {links[ex]
                  ? `Superset with ${exercises[i + 1]} · no rest between`
                  : "Link as superset"}
              </Text>
            </Pressable>
          ) : null}
          </React.Fragment>
          );
        })}
        <Pressable onPress={() => setAddOpen(true)} style={styles.addExercise}>
          <Text style={styles.addExerciseText}>+ Add exercise</Text>
        </Pressable>
        <View style={{ height: 120 }} />
      </ScrollView>

      <View style={styles.restBar}>
        {restDeadline ? <RestProgress remaining={restRemaining} total={restTotal} /> : null}
        {restDeadline ? (
          <View style={styles.restActiveRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.restLabel}>REST</Text>
              <Text style={styles.restTime}>
                {String(Math.floor(restRemaining / 60)).padStart(2, "0")}:
                {String(restRemaining % 60).padStart(2, "0")}
              </Text>
            </View>
            <Pressable
              style={styles.restButton}
              onPress={() => {
                setRestRemaining((r) => r + 30);
                setRestTotal((t) => t + 30);
                setRestDeadline(restDeadline + 30000);
              }}
            >
              <Text style={styles.restButtonText}>+30s</Text>
            </Pressable>
            <Pressable
              style={styles.restButton}
              onPress={() => {
                setRestDeadline(null);
                setRestRemaining(restTarget);
              }}
            >
              <Text style={[styles.restButtonText, { color: colors.mutedForeground }]}>Skip</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.restActiveRow}>
            <Text style={styles.restLabel}>REST</Text>
            <View style={{ flex: 1, flexDirection: "row", gap: 6, marginLeft: 10 }}>
              {[60, 90, 120, 180].map((t) => (
                <Pressable
                  key={t}
                  onPress={() => {
                    setRestTarget(t);
                    setRestRemaining(t);
                    setRestTotal(t);
                    setRestDeadline(Date.now() + t * 1000);
                    if (restFor) rememberRest(restFor, t);
                  }}
                  style={[styles.restPreset, restTarget === t && styles.restPresetActive]}
                >
                  <Text
                    style={[styles.restPresetText, restTarget === t && styles.restPresetTextActive]}
                  >
                    {`${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </View>

      <View style={styles.bottomBar}>
        <Text style={styles.readyText}>
          {rows.length} {rows.length === 1 ? "set" : "sets"} ready · {day.name}
        </Text>
        <View style={styles.bottomButtons}>
          <Pressable onPress={confirmReset} style={styles.resetButton}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <RotateCcw size={13} color={colors.mutedForeground} />
              <Text style={styles.resetText}>Reset</Text>
            </View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Review session"
              onPress={() => {
                if (rows.length === 0) {
                  setNotice({ title: "Nothing to review", msg: "Add at least one set with weight or reps." });
                  return;
                }
                setReviewOpen(true);
              }}
            />
          </View>
        </View>
      </View>

      </>}
      <Modal visible={reviewOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Session review</Text>
            <Text style={styles.modalSub}>
              {rows.length} filled {rows.length === 1 ? "set" : "sets"}
            </Text>
            <ScrollView style={{ maxHeight: 320, marginTop: 12 }}>
              {exercises.map((ex) => {
                const exRows = rows.filter((r) => r.exercise_name === ex);
                if (exRows.length === 0) return null;
                return (
                  <View key={ex} style={{ marginBottom: 12 }}>
                    <Text style={styles.reviewEx}>{ex}</Text>
                    <Text style={styles.reviewSets}>
                      {exRows
                        .map((r) => `${r.weight ?? "—"} kg × ${r.reps ?? "—"}`)
                        .join("  ·  ")}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
            <Text style={styles.reviewNote}>
              This will be saved to your workout history.
            </Text>
            <View style={{ gap: 10, marginTop: 12 }}>
              <PrimaryButton
                label={saving ? "Saving…" : "Save workout"}
                onPress={() => void save()}
              />
              <Pressable onPress={() => setReviewOpen(false)} style={{ paddingVertical: 10 }}>
                <Text style={styles.switchMode}>Keep training</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={!!menuFor} transparent animationType="fade">
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuFor(null)}>
          <View style={styles.sheet}>
            <Pressable
              style={styles.sheetItem}
              onPress={() => {
                setRenamingEx(menuFor);
                setRenameDraft(menuFor ?? "");
                setMenuFor(null);
              }}
            >
              <Text style={styles.sheetItemText}>Rename exercise</Text>
            </Pressable>
            <Pressable
              style={styles.sheetItem}
              onPress={() => {
                setRemovingEx(menuFor);
                setMenuFor(null);
              }}
            >
              <Text style={[styles.sheetItemText, { color: colors.destructive }]}>
                Remove exercise
              </Text>
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={() => setMenuFor(null)}>
              <Text style={[styles.sheetItemText, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={!!renamingEx} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            <Text style={styles.centerTitle}>Rename exercise</Text>
            <TextInput
              style={styles.centerInput}
              value={renameDraft}
              onChangeText={setRenameDraft}
              autoFocus
              placeholder="Exercise name"
              placeholderTextColor={colors.mutedForeground}
            />
            <View style={styles.centerButtons}>
              <Pressable onPress={() => setRenamingEx(null)} style={styles.centerGhost}>
                <Text style={styles.centerGhostText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={commitRename} style={styles.centerPrimary}>
                <Text style={styles.centerPrimaryText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!removingEx} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            <Text style={styles.centerTitle}>Remove exercise?</Text>
            <Text style={styles.centerSub}>
              Remove {removingEx} from this workout? Your saved history is not affected.
            </Text>
            <View style={styles.centerButtons}>
              <Pressable onPress={() => setRemovingEx(null)} style={styles.centerGhost}>
                <Text style={styles.centerGhostText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => removingEx && removeExercise(removingEx)}
                style={styles.centerDanger}
              >
                <Text style={styles.centerDangerText}>Remove</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!noteEditing} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            <Text style={styles.centerTitle}>Note · {noteEditing}</Text>
            <TextInput
              style={[styles.centerInput, { minHeight: 80, textAlignVertical: "top" }]}
              value={noteDraft}
              onChangeText={setNoteDraft}
              multiline
              autoFocus
              placeholder="e.g. slow eccentric, watch left shoulder"
              placeholderTextColor={colors.mutedForeground}
            />
            <View style={styles.centerButtons}>
              <Pressable onPress={() => setNoteEditing(null)} style={styles.centerGhost}>
                <Text style={styles.centerGhostText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={() => noteEditing && saveNote(noteEditing)} style={styles.centerPrimary}>
                <Text style={styles.centerPrimaryText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!savedSummary} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            {savedPRs.length > 0 && (
              <View style={{ alignItems: "center", marginBottom: 4 }}>
                <Trophy size={44} color={colors.primary} strokeWidth={1.5} />
              </View>
            )}
            <Text style={styles.centerTitle}>
              {savedPRs.length > 0 ? "New PR!" : "Workout saved"}
            </Text>
            {pendingSync&&<Text style={styles.centerBody}>Saved on device · sync pending</Text>}
            {savedCard ? (
              <View style={{ alignItems: "center", marginVertical: 10 }}>
                {ViewShot ? (
                  <ViewShot ref={shotRef} options={{ format: "png", quality: 1 }}>
                    <ShareCard data={savedCard} />
                  </ViewShot>
                ) : (
                  <ShareCard data={savedCard} />
                )}
              </View>
            ) : (
              <Text style={styles.centerBody}>{savedSummary}</Text>
            )}
            <View style={styles.centerButtons}>
              {captureRefShot && savedCard ? (
                <Pressable
                  onPress={() => void shareSavedCard()}
                  disabled={sharingCard}
                  style={styles.centerPrimary}
                >
                  <Text style={styles.centerPrimaryText}>{sharingCard ? "Preparing..." : "Share card"}</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    const text = savedSummary;
                    setSavedSummary(null);
                    setSavedPRs([]);
                    setSavedCard(null);
                    onSaved();
                    if (text) Share.share({ message: text }).catch(() => {});
                  }}
                  style={styles.centerPrimary}
                >
                  <Text style={styles.centerPrimaryText}>Share</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  setSavedSummary(null);
                  setSavedPRs([]);
                  setSavedCard(null);
                  onSaved();
                }}
                style={styles.centerPrimary}
              >
                <Text style={styles.centerPrimaryText}>Done</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={resetOpen} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            <Text style={styles.centerTitle}>Reset session?</Text>
            <Text style={styles.centerBody}>
              Clear all current inputs and stop the timer? This won’t affect saved history.
            </Text>
            <View style={styles.centerButtons}>
              <Pressable onPress={() => setResetOpen(false)} style={styles.centerGhost}>
                <Text style={styles.centerGhostText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setResetOpen(false);
                  void doReset();
                }}
                style={styles.centerPrimary}
              >
                <Text style={styles.centerPrimaryText}>Reset</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!notice} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            <Text style={styles.centerTitle}>{notice?.title}</Text>
            <Text style={styles.centerBody}>{notice?.msg}</Text>
            <View style={styles.centerButtons}>
              <Pressable onPress={() => setNotice(null)} style={styles.centerPrimary}>
                <Text style={styles.centerPrimaryText}>OK</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={addOpen} transparent animationType="fade">
        <Pressable style={styles.sheetBackdrop} onPress={() => setAddOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Add exercise</Text>
            <TextInput value={query} onChangeText={search} style={{padding:14,color:colors.foreground}} placeholder="Search library" placeholderTextColor={colors.mutedForeground}/>
            <ScrollView style={{ maxHeight: 400 }}>
              {searchLibrary(entries,query,"All","Any equipment").filter((e) => !exercises.includes(e.name)).map((e) => (
                <Pressable
                  key={e.name}
                  style={styles.sheetItem}
                  onPress={() => {
                    const next = [...exercises, e.name];
                    setState((s) => ({ ...s, [e.name]: [{ weight: "", reps: "" }] }));
                    void persistExercises(next);
                    setAddOpen(false);
                  }}
                >
                  <Text style={styles.sheetItemText}>{e.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  backText: { color: colors.mutedForeground, fontSize: 14 },
  timer: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  startPill: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  startPillText: { color: colors.primaryForeground, fontSize: 13, fontWeight: "800" },
  eyebrow: {
    color: colors.mutedForeground,
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: "700",
    paddingHorizontal: 20,
    marginTop: 14,
  },
  title: {fontFamily:"Sprint",
    color: colors.foreground,
    fontSize: 36,
    
    letterSpacing: -0.5,
    paddingHorizontal: 20,
    marginTop: 4,
  },
  scroll: { paddingHorizontal: 20, paddingTop: 6 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
  },
  exName: {fontFamily:"Sprint", color: colors.foreground, fontSize: 20,  flex: 1 },
  setHeader: { flexDirection: "row", alignItems: "center", marginTop: 12, gap: 8 },
  setHeaderText: { color: colors.mutedForeground, fontSize: 10, letterSpacing: 1.2 },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 8,
    width: "100%",
  },
  setNum: { width: 44, justifyContent: "center" as const },
  setNumText: { color: colors.mutedForeground, fontSize: 13, fontWeight: "700" as const },
  setInput: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    backgroundColor: colors.background,
    borderColor: colors.input,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    color: colors.foreground,
    fontSize: 15,
    textAlign: "center",
  },
  removeSet: { color: colors.mutedForeground, fontSize: 20, width: 22, textAlign: "center" },
  setRowDone: { backgroundColor: "#e6723610", borderRadius: 10 },
  setCheck: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  setCheckDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  setCheckText: { color: colors.mutedForeground, fontSize: 15, fontWeight: "800" },
  setCheckTextDone: { color: colors.primaryForeground },
  addSet: { marginTop: 12, paddingVertical: 8, alignItems: "center" },
  toolsRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  toolChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 7,
  },
  toolChipOn: { borderColor: "#e6723655", backgroundColor: "#e6723612" },
  toolChipText: { color: colors.mutedForeground, fontSize: 12, fontWeight: "600" },
  toolChipTextOn: { color: colors.primary },
  noteLine: {
    marginTop: 8,
    borderLeftWidth: 2,
    borderLeftColor: "#e6723655",
    paddingLeft: 10,
    paddingVertical: 2,
  },
  noteLineText: { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 7,
    marginTop: 2,
  },
  linkRowOn: {},
  linkText: { color: colors.mutedForeground, fontSize: 12 },
  linkTextOn: { color: colors.brand, fontWeight: "700" },
  addSetText: { color: colors.primary, fontSize: 14, fontWeight: "600" },
  prTrophyBig: { fontSize: 44, textAlign: "center" as const, marginBottom: 4 },
  setRowWarmup: { backgroundColor: "rgba(126,166,255,0.07)", borderRadius: 8 },
  setRowDrop: { backgroundColor: "rgba(240,184,102,0.07)", borderRadius: 8 },
  setRowFailure: { backgroundColor: "rgba(255,143,122,0.07)", borderRadius: 8 },
  restBar: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 8,
    // sits above the absolutely-positioned bottomBar
    marginBottom: 108,
  },
  restActiveRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  restLabel: { color: colors.mutedForeground, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  restTime: { color: colors.primary, fontSize: 24, fontWeight: "800", marginTop: 1 },
  restButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  restButtonText: { color: colors.foreground, fontSize: 13, fontWeight: "700" },
  restPreset: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  restPresetActive: { borderColor: colors.primary, backgroundColor: "#e6723615" },
  restPresetText: { color: colors.mutedForeground, fontSize: 12, fontWeight: "700" },
  restPresetTextActive: { color: colors.primary },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },
  readyText: { color: colors.mutedForeground, fontSize: 12, marginBottom: 10 },
  bottomButtons: { flexDirection: "row", alignItems: "center", gap: 12 },
  resetButton: { paddingVertical: 14, paddingHorizontal: 8 },
  resetText: { color: colors.mutedForeground, fontSize: 14, fontWeight: "600" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
  },
  modalTitle: {fontFamily:"Sprint", color: colors.foreground, fontSize: 20,  },
  modalSub: { color: colors.primary, fontSize: 13, marginTop: 4, fontWeight: "600" },
  reviewEx: { color: colors.foreground, fontSize: 14, fontWeight: "700" },
  reviewSets: { color: colors.mutedForeground, fontSize: 12, marginTop: 4 },
  reviewNote: { color: colors.mutedForeground, fontSize: 12, marginTop: 8 },
  switchMode: { color: colors.mutedForeground, fontSize: 14, textAlign: "center" },
  exHeaderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  exMenuDots: { color: colors.mutedForeground, fontSize: 18, fontWeight: "700", paddingHorizontal: 4 },
  prBadge: {
    backgroundColor: "#e6723633",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  prBadgeText: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  coachBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
    backgroundColor: "rgba(200,242,203,0.04)",
  },
  coachTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  coachLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  coachLabel: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  intensityRow: { flexDirection: "row", gap: 4 },
  intensityChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  intensityChipOn: { borderColor: colors.brand, backgroundColor: "rgba(255,132,89,0.12)" },
  intensityChipText: { color: colors.mutedForeground, fontSize: 10, fontWeight: "700" },
  intensityChipTextOn: { color: colors.brand },
  coachHeadline: { color: colors.foreground, fontSize: 14, fontWeight: "800", marginTop: 8 },
  coachWhy: { color: colors.mutedForeground, fontSize: 12, lineHeight: 17, marginTop: 3 },
  coachApply: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.brand,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  coachApplyText: { color: colors.brand, fontSize: 12, fontWeight: "800" },
  noteToggle: { marginTop: 10, paddingVertical: 4 },
  noteToggleText: { color: colors.mutedForeground, fontSize: 13 },
  warmList: { marginTop: 8, gap: 6 },
  warmRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.background,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  warmRowWorking: { borderWidth: 1, borderColor: colors.brand },
  warmWeight: { color: colors.foreground, fontSize: 13, fontWeight: "800" },
  warmReps: { color: colors.mutedForeground, fontSize: 12, fontWeight: "600" },
  platesBox: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 10,
  },
  platesHint: { color: colors.mutedForeground, fontSize: 12 },
  platesChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  plateChip: {
    backgroundColor: "#e6723626",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  plateChipText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  addExercise: {
    marginTop: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  addExerciseText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
  sheetBackdrop: { flex: 1, backgroundColor: "#000000aa", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingVertical: 12,
    paddingHorizontal: 8,
    maxHeight: "75%",
  },
  sheetTitle: {fontFamily:"Sprint",
    color: colors.mutedForeground,
    fontSize: 20,
    
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sheetItem: { paddingHorizontal: 16, paddingVertical: 14 },
  sheetItemText: { color: colors.foreground, fontSize: 16, fontWeight: "600" },
  centerBackdrop: {
    flex: 1,
    backgroundColor: "#000000aa",
    justifyContent: "center",
    padding: 24,
  },
  centerCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
  },
  centerTitle: {fontFamily:"Sprint", color: colors.foreground, fontSize: 20,  },
  centerBody: { color: colors.mutedForeground, fontSize: 14, marginTop: 8, lineHeight: 20 },
  menuDots: { color: colors.mutedForeground, fontSize: 20, fontWeight: "700", paddingHorizontal: 4 },
  centerSub: { color: colors.mutedForeground, fontSize: 13, marginTop: 6, lineHeight: 19 },
  centerInput: {
    backgroundColor: colors.background,
    borderColor: colors.input,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.foreground,
    fontSize: 15,
    marginTop: 14,
  },
  centerButtons: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
  centerGhost: { paddingHorizontal: 16, paddingVertical: 10 },
  centerGhostText: { color: colors.mutedForeground, fontSize: 15, fontWeight: "600" },
  centerPrimary: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  centerPrimaryText: { color: colors.primaryForeground, fontSize: 15, fontWeight: "700" },
  centerDanger: {
    backgroundColor: colors.destructive,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  centerDangerText: { color: "#101411", fontSize: 15, fontWeight: "700" },
}));
