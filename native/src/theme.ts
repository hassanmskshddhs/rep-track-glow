import { Platform } from "react-native";

/**
 * IronLog design tokens.
 *
 * Warm paper, black ink, one vermilion stamp. See docs/design-system.md for the
 * reasoning; this file is only the numbers.
 */

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  pill: 999,
};

export const motion = {
  press: 90,
  fast: 160,
  base: 220,
  slow: 380,
  stagger: 40,
};

/** Hairline that stays one physical pixel on every density. */
export const hairline = Platform.OS === "android" ? 1 : 0.5;

export const font = {
  sans: {
    400: "InstrumentSans_400Regular",
    500: "InstrumentSans_500Medium",
    600: "InstrumentSans_600SemiBold",
    700: "InstrumentSans_700Bold",
  },
  serif: {
    regular: "InstrumentSerif_400Regular",
    italic: "InstrumentSerif_400Regular_Italic",
  },
};

export const type = {
  display: {
    fontFamily: font.serif.regular,
    fontSize: 44,
    lineHeight: 46,
    letterSpacing: -0.6,
  },
  title: {
    fontFamily: font.serif.regular,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.4,
  },
  heading: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.3,
    fontWeight: "600" as const,
  },
  body: { fontSize: 17, lineHeight: 24 },
  secondary: { fontSize: 14, lineHeight: 20 },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600" as const,
    letterSpacing: 0.9,
    textTransform: "uppercase" as const,
  },
  mono: { fontVariant: ["tabular-nums" as const] },
};
