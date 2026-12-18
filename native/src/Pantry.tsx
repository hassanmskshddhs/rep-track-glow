import React, { useState, useEffect } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Action } from "./TrainingTools";
import { colors } from "./ui";
import type { FoodDBItem } from "./food";

export function Water({ storageKey }: { storageKey: string }) {
  const [ml, set] = useState<number | null>(null);
  const [busy, lock] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(storageKey)
      .then((v) => set(Number(v) || 0))
      .catch(() => Alert.alert("Cannot read water log"));
  }, [storageKey]);
  async function adjust(delta: number) {
    if (ml === null || busy) return;
    lock(true);
    const next = Math.max(0, ml + delta);
    try {
      await AsyncStorage.setItem(storageKey, String(next));
      set(next);
    } catch {
      Alert.alert("Water not saved");
    } finally {
      lock(false);
    }
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14 }}>
      <Text style={{ flex: 1, color: colors.foreground, fontWeight: "700" }}>Water · {ml ?? "…"} ml</Text>
      <Action label="−250" disabled={!ml || busy} run={() => void adjust(-250)} />
      <Action label="+250" disabled={ml === null || busy} run={() => void adjust(250)} />
    </View>
  );
}

export function Pantry({ uid, choose }: { uid: string; choose: (food: FoodDBItem) => void }) {
  const [permission, request] = useCameraPermissions();
  const [view, show] = useState<"home" | "scan" | "create">("home");
  const [items, set] = useState<FoodDBItem[] | null>(null);
  const [busy, lock] = useState(false);
  const [fields, edit] = useState(["", "", "", "", "", ""]);
  const key = "ironlog:pantry:v1:" + uid;
  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((raw) => {
        const saved = JSON.parse(raw ?? "[]");
        if (!Array.isArray(saved)) throw Error();
        set(saved);
      })
      .catch(() => Alert.alert("Cannot read saved foods"));
  }, [key]);
  function lookup(code: string) {
    const match = items?.find((f) => f.id === "barcode:" + code);
    if (match) {
      show("home");
      choose(match);
    } else {
      edit(["", code, "", "", "", ""]);
      show("create");
    }
  }
  async function save() {
    if (!items || busy) return;
    const [name, code, ...values] = fields.map((v) => v.trim());
    if (
      !name ||
      (code && !/^\d{8,14}$/.test(code)) ||
      values.some((v) => !v || !Number.isFinite(Number(v)) || Number(v) < 0)
    ) {
      Alert.alert(
        "Enter a name and all four values per serving",
        "Use zero where needed. Optional barcodes use 8–14 digits.",
      );
      return;
    }
    const [calories, protein, carbs, fat] = values.map(Number);
    const item: FoodDBItem = {
      id: code ? "barcode:" + code : "recipe:" + Date.now(),
      name,
      baseAmount: 1,
      baseUnit: "serving",
      supportedUnits: [{ unit: "serving", multiplier: 1 }],
      calories,
      protein,
      carbs,
      fat,
    };
    if (items.some((f) => f.id === item.id)) {
      Alert.alert("This barcode is already saved");
      return;
    }
    lock(true);
    try {
      const next = [item, ...items];
      await AsyncStorage.setItem(key, JSON.stringify(next));
      set(next);
      show("home");
      choose(item);
    } catch {
      Alert.alert("Food not saved");
    } finally {
      lock(false);
    }
  }
  if (view === "scan")
    return (
      <View>
        <CameraView
          style={{ height: 210 }}
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
          onBarcodeScanned={(event) => lookup(event.data)}
          onMountError={() => {
            show("home");
            Alert.alert("Camera unavailable");
          }}
        />
        <Action label="Cancel scan" run={() => show("home")} />
      </View>
    );
  if (view === "create")
    return (
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
        <Text style={{ color: colors.foreground }}>Food or recipe · totals for one serving</Text>
        {["Name", "Barcode (optional)", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)"].map(
          (label, i) => (
            <TextInput
              key={label}
              accessibilityLabel={label}
              placeholder={label}
              placeholderTextColor={colors.mutedForeground}
              keyboardType={i === 0 ? "default" : i === 1 ? "number-pad" : "decimal-pad"}
              style={{ color: colors.foreground, padding: 12 }}
              value={fields[i]}
              onChangeText={(v) => edit((prev) => prev.map((x, j) => (j === i ? v : x)))}
            />
          ),
        )}
        <Action selected label="Save on device and use" disabled={busy} run={() => void save()} />
        <Action label="Cancel" disabled={busy} run={() => show("home")} />
      </ScrollView>
    );
  return (
    <View style={{ gap: 6, paddingHorizontal: 14 }}>
      <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
        <Action
          label="Scan label"
          disabled={!items}
          run={async () => {
            try {
              if (permission?.granted || (await request()).granted) show("scan");
              else Alert.alert("Camera access is off", "Enter the barcode manually under New food.");
            } catch {
              Alert.alert("Camera unavailable");
            }
          }}
        />
        <Action label="+ New food" disabled={!items} run={() => lookup("")} />
        {items?.map((f) => (
          <Action key={f.id} label={f.name} run={() => choose(f)} />
        ))}
      </ScrollView>
      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
        Scans match your saved foods. Enter the label on first use.
      </Text>
    </View>
  );
}
