import React from "react";
import {
  StyleSheet,
  Text as RNText,
  type TextProps,
  type TextStyle,
} from "react-native";

import { font } from "./theme";

const byWeight: Record<string, string> = {
  "100": font.sans[400],
  "200": font.sans[400],
  "300": font.sans[400],
  "400": font.sans[400],
  normal: font.sans[400],
  "500": font.sans[500],
  "600": font.sans[600],
  "700": font.sans[700],
  "800": font.sans[700],
  "900": font.sans[700],
  bold: font.sans[700],
};

/**
 * Every string in the app goes through here.
 *
 * React Native has no global font, and rewriting thousands of style objects to
 * add a family is how a redesign turns into a regression. Instead the family is
 * resolved from the weight the existing styles already declare, so the whole
 * app picks up Instrument Sans (and the serif where a style asks for it) without
 * touching a single screen's styles.
 */
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const family =
    flat?.fontFamily ?? byWeight[String(flat?.fontWeight ?? "400")] ?? font.sans[400];
  return <RNText {...rest} style={[style, { fontFamily: family }]} />;
}

export default Text;
