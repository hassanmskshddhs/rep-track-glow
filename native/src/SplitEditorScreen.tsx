import {targetKey,validTarget,parseTargets,type Targets} from "./training";
import { themed } from "./theme";
import React, { useMemo, useState, useEffect } from "react";
import {
  KeyboardAvoidingView,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { Session } from "@supabase/supabase-js";
import { colors, PrimaryButton, Wordmark } from "./ui";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { equipment, normalize, searchLibrary, readList, type Entry } from "./programTools";
import { Dumbbell, Activity, PersonStanding, ChevronDown, ChevronUp, Trash2 } from "lucide-react-native";
import { ACCENT_COLORS, CustomDay, createCustomDay, updateCustomDay } from "./data";
import { EXERCISE_DB, MUSCLE_GROUPS } from "./exercises";

const ACCENT_OPTIONS = ["push", "pull", "legs", "upper", "primary"] as const;

export function SplitEditorScreen({
  startCustom=false,initialName="",
  initialExercises = [],
  session,
  existing,
  onDone,
  onBack,
}: {
  startCustom?:boolean;initialName?:string;
  initialExercises?: string[];
  session: Session;
  existing: CustomDay | null;
  onDone: () => void;
  onBack: () => void;
}) {
  const userId = session.user.id;
  const [name, setName] = useState(existing?.name ?? initialName);
  const [subtitle, setSubtitle] = useState(existing?.subtitle ?? "");
  const [accent, setAccent] = useState(existing?.accent ?? "primary");
  const [muscleGroups, setMuscleGroups] = useState<string[]>(existing?.muscle_groups ?? []);
  const [exercises, setExercises] = useState<string[]>(existing?.exercises ?? initialExercises);
  const [error, setError] = useState<string | null>(null);
  const [targets,setTargets]=useState<Targets>(()=>Object.create(null));
  const [targetsReady,loaded]=useState(!existing);
  const routineId=existing?.id;
  useEffect(()=>{
    if(!routineId)return;
    let live=true;
    AsyncStorage.getItem(targetKey(userId,routineId)).then(raw=>{
      const saved=parseTargets(raw);
      if(live){setTargets(saved);loaded(true);}
    }).catch(()=>{if(live)setError("Could not read targets. Reopen this routine to retry.");});
    return ()=>{live=false;};
  },[routineId,userId]);
  const [saving, setSaving] = useState(false);

  // exercise picker state
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("All");
  const [customOpen, setCustomOpen] = useState(startCustom);
  const [customName, setCustomName] = useState("");
  const [customMuscle, setCustomMuscle] = useState<string>("Chest");
  const [customList, setCustomList] = useState<{ name: string; muscles: string[] }[]>([]);

  const libraryKey = "ironlog:custom-exercises:v1:" + userId;
  const [gear, setGear] = useState("Any equipment");
  const [ready, setReady] = useState(false);
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    let live = true;

    AsyncStorage.getItem(libraryKey).then(raw => {
      const items = readList<Entry>(raw, e => Array.isArray(e.muscles) && e.muscles.every(m => typeof m === "string"));
      if (live) { setCustomList(items); setReady(true); }
    }).catch(() => {
      if (live) setError("Could not read custom exercises. Reopen the editor to retry.");
    });
    return () => { live = false; };
  }, [libraryKey]);

  const combined = useMemo(() => [...EXERCISE_DB, ...customList.filter(c =>
    !EXERCISE_DB.some(e => normalize(e.name) === normalize(c.name)))], [customList]);
  const filtered = useMemo(() => searchLibrary(combined, q, filter, gear), [combined, q, filter, gear]);

  const toggleMG = (g: string) =>
    setMuscleGroups((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]));

  const toggleEx = (n: string) =>
    setExercises((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]));

  const moveEx = (i: number, dir: -1 | 1) =>
    setExercises((arr) => {
      const next = [...arr];
      const j = i + dir;
      if (j < 0 || j >= next.length) return arr;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const saveCustom = async () => {
    const n = customName.trim();
    if (!normalize(n) || writing || !ready) return;
    const found = combined.find(e => normalize(e.name) === normalize(n));
    if (!found) {
      const next = [{ name: n, muscles: [customMuscle] }, ...customList];
      setWriting(true);
      try {
        await AsyncStorage.setItem(libraryKey, JSON.stringify(next));
        setCustomList(next);
      } catch {
        Alert.alert("Could not save exercise", "Please retry. Your selection is unchanged.");
        return;
      } finally { setWriting(false); }
    }
    const chosen = found?.name ?? n;
    setExercises(cur => cur.includes(chosen) ? cur : [...cur, chosen]);
    setCustomName("");
    setCustomOpen(false);
    setFilter("All");
    setGear("Any equipment");
    setQ(chosen);
  };

  const submit = async () => {
    if (!name.trim()) {
      setError("Give your split a name.");
      return;
    }
    if (exercises.length === 0) {
      setError("Add at least one exercise.");
      return;
    }
    if(!targetsReady||saving)return;
    const selected=Object.fromEntries(exercises.map(ex=>[ex,targets[ex]??{sets:"",reps:""}]));
    if(!Object.values(selected).every(validTarget)){
      Alert.alert("Check targets","Use 1–50 sets and 1–9999 reps or leave blank.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        subtitle: subtitle.trim() || null,
        accent,
        muscle_groups: muscleGroups,
        exercises,
      };
      let id=existing?.id;
      if (existing) {
        await updateCustomDay(existing.id, userId, payload);
      } else {
        id=(await createCustomDay(userId, payload)).id;
      }
      if(id){
        try{await AsyncStorage.setItem(targetKey(userId,id),JSON.stringify(selected));}
        catch{Alert.alert("Routine saved","Local set targets could not be saved.");}
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save split");
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Wordmark size={20} />
        <Text style={styles.title}>{existing ? "Edit split" : "New split"}</Text>
        <Text style={styles.subtitle}>Name it, tag muscle groups, pick exercises.</Text>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.section}>
          <Text style={styles.label}>SPLIT NAME</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Push Day"
            placeholderTextColor={colors.mutedForeground}
            maxLength={60}
          />
          <Text style={styles.label}>SUBTITLE</Text>
          <TextInput
            style={styles.input}
            value={subtitle}
            onChangeText={setSubtitle}
            placeholder="e.g. Chest · Shoulders · Triceps"
            placeholderTextColor={colors.mutedForeground}
            maxLength={120}
          />
          <Text style={styles.label}>COLOR ACCENT</Text>
          <View style={styles.chipRow}>
            {ACCENT_OPTIONS.map((a) => {
              const on = accent === a;
              const col = ACCENT_COLORS[a] ?? ACCENT_COLORS.primary;
              return (
                <Pressable
                  key={a}
                  onPress={() => setAccent(a)}
                  style={[
                    styles.accentChip,
                    on && { borderColor: col, backgroundColor: col + "33" },
                  ]}
                >
                  <View style={[styles.accentDot, { backgroundColor: col }]} />
                  <Text style={[styles.accentChipText, on && { color: col }]}>{a}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.label}>MUSCLE GROUPS TARGETED</Text>
          <View style={styles.chipRow}>
            {MUSCLE_GROUPS.map((g) => {
              const on = muscleGroups.includes(g);
              return (
                <Pressable
                  key={g}
                  onPress={() => toggleMG(g)}
                  style={[styles.mgChip, on && styles.mgChipOn]}
                >
                  <Text style={[styles.mgChipText, on && styles.mgChipTextOn]}>{g}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>EXERCISES ({exercises.length})</Text>
          {exercises.map((ex, i) => (
            <View key={ex}>
            <View style={styles.exItem}>
              <View style={styles.exOrderCol}>
                <Pressable onPress={() => moveEx(i, -1)} hitSlop={6} accessibilityLabel="Move up">
                  <ChevronUp size={14} color={colors.mutedForeground} />
                </Pressable>
                <Pressable onPress={() => moveEx(i, 1)} hitSlop={6} accessibilityLabel="Move down">
                  <ChevronDown size={14} color={colors.mutedForeground} />
                </Pressable>
              </View>
              <View style={styles.exNum}>
                <Text style={styles.exNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.exName} numberOfLines={1}>
                {ex}
              </Text>
              <Pressable
                onPress={() => setExercises((arr) => arr.filter((_, idx) => idx !== i))}
                hitSlop={8}
                accessibilityLabel="Remove"
              >
                <Trash2 size={15} color={colors.mutedForeground} />
              </Pressable>
            </View>
            <View style={{flexDirection:"row",gap:10,marginVertical:6}}>
              {(["sets","reps"] as const).map(field=><TextInput key={field}
                accessibilityLabel={ex+" target "+field} placeholder={"Target "+field} keyboardType="number-pad"
                placeholderTextColor={colors.mutedForeground} style={[styles.input,{flex:1}]}
                editable={targetsReady} value={targets[ex]?.[field]??""}
                onChangeText={v=>setTargets(prev=>({...prev,[ex]:{...(prev[ex]??{sets:"",reps:""}),[field]:v}}))}/>)}
            </View>
            </View>
          ))}
          <Text style={{color:colors.mutedForeground}}>Optional targets are saved on this device.</Text>
          <View style={styles.searchRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={q}
              onChangeText={setQ}
              placeholder="Search exercises…"
              placeholderTextColor={colors.mutedForeground}
            />
            <Pressable disabled={!ready} onPress={() => { setCustomName(q); setCustomOpen(true); }} style={styles.customButton}>
              <Text style={styles.customButtonText}>+ Custom</Text>
            </Pressable>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {["All", ...MUSCLE_GROUPS].map((g) => {
              const on = filter === g;
              return (
                <Pressable
                  key={g}
                  onPress={() => setFilter(g)}
                  style={[styles.mgChip, on && styles.mgChipOn]}
                >
                  <Text style={[styles.mgChipText, on && styles.mgChipTextOn]}>{g}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {["Any equipment", "Barbell", "Dumbbell", "Cable", "Machine", "Bodyweight", "Other"].map(g => (
              <Pressable key={g} accessibilityRole="button" accessibilityState={{ selected: gear === g }}
                onPress={() => setGear(g)} style={[styles.mgChip, gear === g && styles.mgChipOn]}>
                <Text style={[styles.mgChipText, gear === g && styles.mgChipTextOn]}>{g}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={{ color: colors.mutedForeground, marginTop: 10 }}>
            {filtered.length} results · {exercises.length} selected
          </Text>
          <View style={styles.library}>
            {filtered.length === 0 ? (
              <Text style={styles.libraryEmpty}>No exercises match.</Text>
            ) : (
              <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {filtered.map((e) => {
                  const on = exercises.includes(e.name);
                  const category = equipment(e.name);
                  const Icon = category === "Bodyweight" ? PersonStanding :
                    category === "Other" || category === "Machine" ? Activity : Dumbbell;
                  return (
                    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} key={e.name} onPress={() => toggleEx(e.name)} style={styles.libRow}>
                      <Icon size={18} color={on ? colors.primary : colors.mutedForeground} />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={{ color: on ? colors.primary : colors.foreground }}>
                        {e.name}
                      </Text>
                      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{e.muscles.join(", ")} · {category}</Text>
                      </View>
                      <Text style={[styles.libCheck, on && { color: colors.primary }]}>
                        {on ? "✓" : "+"}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>

        <View style={{ height: 12 }} />
        <PrimaryButton
          label={!targetsReady?"Waiting for targets…":saving ? "Saving…" : existing ? "Save changes" : "Create split"}
          onPress={saving ? () => {} : submit}
        />
        <Pressable onPress={onBack} style={styles.backLink}>
          <Text style={styles.backLinkText}>Back</Text>
        </Pressable>
      </ScrollView>

      <Modal onRequestClose={() => {if(!writing)setCustomOpen(false);}} visible={ready&&customOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Custom exercise</Text>
            <Text style={{ color: colors.mutedForeground }}>Saved in your library on this device.</Text>
            <TextInput
              style={[styles.input, { marginTop: 14 }]}
              value={customName}
              onChangeText={setCustomName}
              placeholder="Exercise name"
              placeholderTextColor={colors.mutedForeground}
              autoFocus
            />
            <View style={[styles.chipRow, { marginTop: 12 }]}>
              {MUSCLE_GROUPS.map((g) => {
                const on = customMuscle === g;
                return (
                  <Pressable
                    key={g}
                    onPress={() => setCustomMuscle(g)}
                    style={[styles.mgChip, on && styles.mgChipOn]}
                  >
                    <Text style={[styles.mgChipText, on && styles.mgChipTextOn]}>{g}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.modalButtons}>
              <Pressable disabled={writing} onPress={() => setCustomOpen(false)} style={styles.modalGhost}>
                <Text style={styles.modalGhostText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={saveCustom} style={styles.modalPrimary}>
                <Text style={styles.modalPrimaryText}>Add</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
  title: {fontFamily:"Sprint",
    color: colors.foreground,
    fontSize: 36,
    
    letterSpacing: -0.5,
    marginTop: 20,
  },
  subtitle: { color: colors.mutedForeground, fontSize: 14, marginTop: 4 },
  errorText: { color: colors.destructive, fontSize: 13, marginTop: 12 },
  section: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    marginTop: 16,
  },
  label: {
    color: colors.mutedForeground,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
    marginTop: 14,
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.background,
    borderColor: colors.input,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.foreground,
    fontSize: 15,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  accentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  accentDot: { width: 10, height: 10, borderRadius: 10 },
  accentChipText: {
    color: colors.mutedForeground,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  mgChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  mgChipOn: { borderColor: colors.primary, backgroundColor: "#e6723626" },
  mgChipText: { color: colors.mutedForeground, fontSize: 12, fontWeight: "600" },
  mgChipTextOn: { color: colors.primary },
  exItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  exOrderCol: { alignItems: "center", gap: 2 },
  orderArrow: { color: colors.mutedForeground, fontSize: 10 },
  exNum: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  exNumText: { color: colors.mutedForeground, fontSize: 12, fontWeight: "700" },
  exName: {fontFamily:"Sprint", flex: 1, color: colors.foreground, fontSize: 20,  },
  exRemove: { fontSize: 14, color: colors.mutedForeground },
  searchRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  customButton: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  customButtonText: { color: colors.foreground, fontSize: 13, fontWeight: "700" },
  filterRow: { marginTop: 10 },
  library: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.background,
    marginTop: 10,
    height: 320,
    overflow: "hidden",
  },
  libraryEmpty: {
    color: colors.mutedForeground,
    fontSize: 13,
    textAlign: "center",
    padding: 24,
  },
  libRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#86868644",
  },
  libName: { color: colors.foreground, fontSize: 14, flex: 1 },
  libCheck: { color: colors.mutedForeground, fontSize: 16, fontWeight: "700", marginLeft: 8 },
  backLink: { alignItems: "center", paddingVertical: 16 },
  backLinkText: { color: colors.mutedForeground, fontSize: 14 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "#000000aa",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    maxHeight: "80%",
  },
  modalTitle: {fontFamily:"Sprint", color: colors.foreground, fontSize: 20,  },
  modalButtons: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 20 },
  modalGhost: { paddingHorizontal: 16, paddingVertical: 10 },
  modalGhostText: { color: colors.mutedForeground, fontSize: 15, fontWeight: "600" },
  modalPrimary: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  modalPrimaryText: { color: colors.primaryForeground, fontSize: 15, fontWeight: "700" },
}));
