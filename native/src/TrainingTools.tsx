import React, { useState, useEffect } from "react";
import { Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Dumbbell, Star } from "lucide-react-native";
import { colors, PrimaryButton } from "./ui";
import { type CustomDay } from "./data";
import { cycleKey, localDay, move, validCycle, type Cycle } from "./training";
import { EXERCISE_DB, MUSCLE_GROUPS } from "./exercises";
import { equipment, normalize, readList, searchLibrary, type Entry } from "./programTools";

export function Action({
  label,
  run,
  selected = false,
  disabled = false,
}: {
  label: string;
  run: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={run}
      style={{
        padding: 12,
        minHeight: 46,
        justifyContent: "center",
        borderRadius: 12,
        opacity: disabled ? 0.5 : 1,
        backgroundColor: selected ? colors.primary : colors.card,
      }}
    >
      <Text style={{ color: selected ? colors.primaryForeground : colors.foreground, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function useLibrary(uid: string) {
  const [entries, setEntries] = useState<Entry[]>(EXERCISE_DB);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem("ironlog:custom-exercises:v1:" + uid)
      .then((raw) => {
        const extra = readList<Entry>(
          raw,
          (e) => Array.isArray(e.muscles) && e.muscles.every((m) => typeof m === "string"),
        );
        const known = new Set(EXERCISE_DB.map((e) => normalize(e.name)));
        if (live) setEntries([...extra.filter((e) => !known.has(normalize(e.name))), ...EXERCISE_DB]);
      })
      .catch(() => {
        if (live) Alert.alert("Custom exercises unavailable", "Showing standard movements.");
      });
    return () => {
      live = false;
    };
  }, [uid]);
  return entries;
}
export function Library({
  uid,
  start,
  build,
}: {
  uid: string;
  start: (names: string[]) => void;
  build: (names: string[]) => void;
}) {
  const entries = useLibrary(uid);
  const [q, query] = useState("");
  const [muscle, filter] = useState("All");
  const [gear, equip] = useState("Any equipment");
  const [only, toggle] = useState(false);
  const [picked, pick] = useState<string[]>([]);
  const [stars, setStars] = useState<string[] | null>(null);
  const [writing, setWriting] = useState(false);
  const key = "ironlog:favorites:" + uid;
  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((raw) => {
        const parsed = JSON.parse(raw ?? "[]");
        if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) setStars(parsed);
      })
      .catch(() => Alert.alert("Could not load favorites"));
  }, [key]);
  const flip = (names: string[], n: string) =>
    names.includes(n) ? names.filter((x) => x !== n) : [...names, n];
  const results = searchLibrary(entries, q, muscle, gear).filter((e) => !only || stars?.includes(e.name));
  return (
    <View style={{ flex: 1, padding: 16, gap: 10 }}>
      <Text style={{ color: colors.foreground, fontSize: 28, fontWeight: "800", fontStyle: "italic" }}>
        Library
      </Text>
      <TextInput
        placeholder="Search name, muscle or equipment"
        placeholderTextColor={colors.mutedForeground}
        value={q}
        onChangeText={query}
        style={{ backgroundColor: colors.card, color: colors.foreground, padding: 14, borderRadius: 12 }}
      />
      <View>
        <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
          <Action label="★ Favorites" selected={only} run={() => toggle(!only)} />
          {["All", ...MUSCLE_GROUPS].map((m) => (
            <Action key={m} label={m} selected={m === muscle} run={() => filter(m)} />
          ))}
        </ScrollView>
      </View>
      <View>
        <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
          {["Any equipment", "Dumbbell", "Barbell", "Cable", "Bodyweight", "Machine", "Other"].map(
            (g) => (
              <Action key={g} label={g} selected={gear === g} run={() => equip(g)} />
            ),
          )}
        </ScrollView>
      </View>
      <Text style={{ color: colors.mutedForeground }}>
        {results.length} results · {picked.length} selected
      </Text>
      <FlatList
        data={results}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(e) => e.name}
        ListEmptyComponent={
          <Action
            label="Clear filters"
            run={() => {
              query("");
              filter("All");
              equip("Any equipment");
              toggle(false);
            }}
          />
        }
        renderItem={({ item: e }) => {
          const on = picked.includes(e.name);
          return (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderBottomWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => pick(flip(picked, e.name))}
                style={{
                  flex: 1,
                  paddingVertical: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <Dumbbell size={18} color={on ? colors.brand : colors.mutedForeground} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: on ? colors.brand : colors.foreground, fontWeight: "700" }}>
                    {on ? "✓ " : ""}
                    {e.name}
                  </Text>
                  <Text style={{ color: colors.mutedForeground }}>
                    {e.muscles.join(", ")} · {equipment(e.name)}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityLabel={"Favorite " + e.name}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !!stars?.includes(e.name) }}
                disabled={!stars || writing}
                style={{ padding: 14 }}
                onPress={async () => {
                  if (!stars) return;
                  const next = flip(stars, e.name);
                  setWriting(true);
                  try {
                    await AsyncStorage.setItem(key, JSON.stringify(next));
                    setStars(next);
                  } catch {
                    Alert.alert("Could not save favorite");
                  } finally {
                    setWriting(false);
                  }
                }}
              >
                <Star
                  size={19}
                  color={colors.brand}
                  fill={stars?.includes(e.name) ? colors.brand : "transparent"}
                />
              </Pressable>
            </View>
          );
        }}
      />
      <Action
        label={picked.length ? "Create routine from selection" : "+ New routine or custom exercise"}
        run={() => build(picked)}
      />
      {picked.length > 0 && (
        <PrimaryButton label={"Start quick workout · " + picked.length} onPress={() => start(picked)} />
      )}
    </View>
  );
}

export function Rotation({ uid, days }: { uid: string; days: CustomDay[] }) {
  const [cycle, set] = useState<Cycle>({ name: "", days: [], start: localDay(new Date()) });
  const [open, show] = useState(false);
  const [ready, enable] = useState(false);
  const [active, activate] = useState(false);
  const key = cycleKey(uid);
  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (raw) {
          const c = JSON.parse(raw);
          if (!validCycle(c)) throw Error();
          set(c);
          activate(true);
        }
        enable(true);
      })
      .catch(() => Alert.alert("Unable to read rotation"));
  }, [key]);
  const save = async (on: boolean) => {
    enable(false);
    try {
      const next = { ...cycle, name: cycle.name.trim(), start: localDay(new Date()) };
      if (on) await AsyncStorage.setItem(key, JSON.stringify(next));
      else await AsyncStorage.removeItem(key);
      activate(on);
      show(false);
      set(next);
    } catch {
      Alert.alert("Could not save rotation");
    } finally {
      enable(true);
    }
  };
  const names = new Map(days.map((d) => [d.id, d.name]));
  return (
    <View style={{ gap: 8, marginBottom: 18 }}>
      <Action
        disabled={!ready}
        label={
          open
            ? "Collapse rotation"
            : active
              ? "Rotation active · Edit or stop"
              : "+ Build a repeating rotation"
        }
        run={() => show(!open)}
      />
      {open && (
        <>
          <Text style={{ color: colors.mutedForeground }}>
            Any length, including rest days. Day 1 starts today and overrides the weekly plan on this
            device.
          </Text>
          <TextInput
            style={{ color: colors.foreground, padding: 12, backgroundColor: colors.card }}
            placeholder="Rotation name"
            placeholderTextColor={colors.mutedForeground}
            value={cycle.name}
            onChangeText={(name) => set({ ...cycle, name })}
          />
          <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
            {[...days.map((d) => ({ id: d.id, name: d.name })), { id: null, name: "Rest" }].map((d) => (
              <Action
                key={d.id ?? "rest"}
                label={"+ " + d.name}
                run={() => set({ ...cycle, days: [...cycle.days, d.id] })}
              />
            ))}
          </ScrollView>
          {cycle.days.map((id, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Text style={{ color: colors.foreground, flex: 1 }}>
                {i + 1}. {id ? (names.get(id) ?? "Missing routine") : "Rest"}
              </Text>
              <Action label="↑" run={() => set({ ...cycle, days: move(cycle.days, i, -1) })} />
              <Action label="↓" run={() => set({ ...cycle, days: move(cycle.days, i, 1) })} />
              <Action
                label="Remove"
                run={() => set({ ...cycle, days: cycle.days.filter((_, j) => i !== j) })}
              />
            </View>
          ))}
          <Action
            label="Start rotation today"
            selected
            disabled={
              !ready || !validCycle(cycle) || cycle.days.some((id) => id !== null && !names.has(id))
            }
            run={() => void save(true)}
          />
          {active && (
            <Action
              label="Remove rotation and use weekly plan"
              disabled={!ready}
              run={() =>
                Alert.alert("Remove saved rotation?", "Routines and history will stay.", [
                  { text: "Cancel" },
                  { text: "Remove", onPress: () => void save(false) },
                ])
              }
            />
          )}
        </>
      )}
    </View>
  );
}
