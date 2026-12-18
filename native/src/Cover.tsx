import React, { useEffect, useState } from "react";
import { Alert, Image, Platform, Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { colors } from "./ui";
export function Cover({ uid, id }: { uid: string; id: string }) {
  const key = "ironlog:cover:" + uid + ":" + id;
  const [uri, set] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key)
      .then((value) => {
        if (live) set(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  const update = async (clear: boolean) => {
    try {
      let next: string | null = null;
      if (clear) await AsyncStorage.removeItem(key);
      else {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          aspect: [2, 1],
          quality: 0.76,
        });
        if (result.canceled) return;
        next = result.assets[0].uri;
        if (Platform.OS !== "web") {
          const target = FileSystem.documentDirectory + "cover-" + Date.now() + ".jpg";
          await FileSystem.copyAsync({ from: next, to: target });
          next = target;
        }
        await AsyncStorage.setItem(key, next);
      }
      set(next);
      if (FileSystem.documentDirectory && uri?.startsWith(FileSystem.documentDirectory + "cover-"))
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    } catch {
      Alert.alert("Could not update cover");
    }
  };
  return (
    <View>
      {uri && <Image source={{ uri }} style={{ height: 128, borderRadius: 12 }} resizeMode="cover" />}
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Pressable onPress={() => void update(false)} style={{ paddingVertical: 14 }}>
          <Text style={{ color: colors.brand }}>{uri ? "Change cover" : "+ Add cover"}</Text>
        </Pressable>
        {uri && (
          <Pressable onPress={() => void update(true)} style={{ paddingVertical: 14 }}>
            <Text style={{ color: colors.mutedForeground }}>Remove</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
