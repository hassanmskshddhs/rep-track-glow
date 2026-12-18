import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, Pressable, Text, View, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const dark = {
  background: "#101113",
  foreground: "#F8F5EF",
  card: "#1B1C1F",
  primary: "#FFF2DA",
  primaryForeground: "#141311",
  mutedForeground: "#B5B5B8",
  border: "#393A3E",
  input: "#45454A",
  brand: "#FF9158",
  destructive: "#FF9188",
};
const light: typeof dark = {
  background: "#FAF9F6",
  foreground: "#191A1C",
  card: "#FFFFFF",
  primary: "#242527",
  primaryForeground: "#FFFFFF",
  mutedForeground: "#5E6166",
  border: "#D6D4D1",
  input: "#C8C7C5",
  brand: "#A13D11",
  destructive: "#B32A29",
};
export const colors = { ...dark };
const rebuild = new Set<() => void>();
// Rebuild the registered StyleSheets only when the resolved palette changes.
export function themed<T extends object>(make: () => T): T {
  const sheet = { ...make() };
  rebuild.add(() => Object.assign(sheet, make()));
  return sheet;
}
const modes = ["Dark", "Light", "System"] as const;
type Mode = (typeof modes)[number];
let mode: Mode = "Dark";
let isLight = false;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => mode + String(isLight);
function change(next: Mode, system: string | null | undefined) {
  mode = next;
  const enabled = mode === "System" ? system === "light" : mode === "Light";
  if (enabled !== isLight) {
    isLight = enabled;
    Object.assign(colors, enabled ? light : dark);
    rebuild.forEach((fn) => fn());
  }
  listeners.forEach((fn) => fn());
}
const key = "ironlog:appearance:v1";
export function useTheme() {
  const system = useColorScheme();
  useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key)
      .then((value) => {
        if (live && modes.some((m) => m === value)) change(value as Mode, system);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [system]);
  return isLight;
}
export function AppearancePicker() {
  const system = useColorScheme();
  const [busy, setBusy] = useState(false);
  useSyncExternalStore(subscribe, snapshot);
  return (
    <View style={{ marginTop: 20 }}>
      <Text style={{ color: colors.foreground, fontWeight: "700" }}>Appearance</Text>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
        {modes.map((m) => (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityState={{ checked: mode === m }}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await AsyncStorage.setItem(key, m);
                change(m, system);
              } catch {
                Alert.alert("Appearance could not be saved");
              } finally {
                setBusy(false);
              }
            }}
            style={{
              flex: 1,
              borderRadius: 12,
              paddingVertical: 15,
              backgroundColor: m === mode ? colors.primary : colors.card,
            }}
          >
            <Text
              style={{
                textAlign: "center",
                fontWeight: "600",
                color: m === mode ? colors.primaryForeground : colors.foreground,
              }}
            >
              {m}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
