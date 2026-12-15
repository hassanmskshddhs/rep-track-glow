import React, { useEffect, useRef } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "./type";
import * as Haptics from "expo-haptics";

export { hairline, radius, space, type } from "./theme";

// Fire-and-forget haptic; silently no-ops on web and unsupported devices.
export const haptic = (fn: () => Promise<void>) => {
  fn().catch(() => {});
};

// FORGED dark theme, same tokens as the web app (src/styles.css)
export const colors = {
  background: "#F4F1E8",
  foreground: "#16150F",
  card: "#FBFAF4",
  primary: "#16150F",
  primaryForeground: "#F7F4EA",
  mutedForeground: "#6E6A5C",
  border: "#DFD8C7",
  input: "#E8E2D2",
  brand: "#BE3F28",
  destructive: "#A3301C",
};

export function RiseIn({
  delay = 0,
  children,
  style,
}: {
  delay?: number;
  children: React.ReactNode;
  style?: object;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 500,
      delay,
      useNativeDriver: true,
    }).start();
  }, [anim, delay]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: anim,
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <View style={ui.wordmark}>
      <Text style={[ui.brandBars, { fontSize: size + 2 }]}>Ⅱ</Text>
      <Text style={[ui.wordmarkText, { fontSize: size }]}>IRONLOG</Text>
    </View>
  );
}

// Pressable with a press-down response. This deliberately does NOT use the
// Animated API: an animated component wrapped around Pressable needs the native
// animated driver to find a host view, and on Android release builds a failure
// there takes the whole app down on the first tap. A plain pressed state gets
// the same feel with nothing to crash.
export function AnimatedPressable({
  onPress,
  onLongPress,
  disabled,
  style,
  children,
  accessibilityLabel,
  hitSlop,
}: {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: object | object[];
  children: React.ReactNode;
  accessibilityLabel?: string;
  hitSlop?: number;
}) {
  const flat = Array.isArray(style) ? style : [style];
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      hitSlop={hitSlop}
      style={({ pressed }) => [...flat, pressed && !disabled ? ui.pressed : null]}
    >
      {children}
    </Pressable>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <AnimatedPressable
      onPress={() => {
        haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
        onPress();
      }}
      disabled={disabled}
      style={[ui.primaryButton, disabled ? { opacity: 0.4 } : {}]}
    >
      <Text style={ui.primaryButtonText}>{label}</Text>
    </AnimatedPressable>
  );
}

const ui = StyleSheet.create({
  pressed: { opacity: 0.88, transform: [{ scale: 0.97 }] },
  wordmark: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandBars: { color: colors.brand, fontWeight: "800" },
  wordmarkText: {
    color: colors.foreground,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: "center",
  },
  primaryButtonText: {
    color: colors.primaryForeground,
    fontSize: 16,
    fontWeight: "700",
  },
});
