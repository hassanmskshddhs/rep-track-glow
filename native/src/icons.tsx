import React from "react";
import Svg, { Path, Rect } from "react-native-svg";

/**
 * The app's own icons: one 24 box, one 1.5 stroke, round caps, no fills.
 * Stock icon sets carry their own geometry and are the fastest way to make an
 * app look assembled rather than drawn.
 */
type IconProps = { size?: number; color?: string; strokeWidth?: number };

function Frame({
  size = 21,
  color = "#16150F",
  strokeWidth = 1.5,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}

/** Today: a bar, loaded. */
export function TodayIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Path d="M4.5 9v6M7.5 7v10M16.5 7v10M19.5 9v6M7.5 12h9" />
    </Frame>
  );
}

/** Plan: the week ahead. */
export function PlanIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Rect x="4" y="5.5" width="16" height="14" rx="2.5" />
      <Path d="M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5" />
    </Frame>
  );
}

/** Progress: a line that goes up. */
export function ProgressIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Path d="M4 17l5.5-5.5 3.5 3L20 7" />
      <Path d="M15 7h5v5" />
    </Frame>
  );
}

/** History: the log itself. */
export function HistoryIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Path d="M4 7h16M4 12h16M4 17h9" />
    </Frame>
  );
}

/** Fuel: one drop. */
export function FuelIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Path d="M12 3.6c3.1 3.6 5.4 6.3 5.4 9.1a5.4 5.4 0 0 1-10.8 0c0-2.8 2.3-5.5 5.4-9.1z" />
    </Frame>
  );
}

/** Protein: a cut, drawn flat. */
export function ProteinIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Path d="M4.5 15.5c0-4 3-7.5 7-7.5 2.2 0 3.6.9 4.6 2.2l3.4 1.3-1.6 3-2.4-.4c-.6 1.9-2.4 3.4-4.9 3.4H6.9a2.4 2.4 0 0 1-2.4-2z" />
    </Frame>
  );
}

/** Carbs: three grains on a stalk. */
export function CarbsIcon(props: IconProps) {
  return (
    <Frame {...props}>
      <Path d="M12 20V9" />
      <Path d="M12 12.5c-2.2 0-3.6-1.4-3.6-3.4 2.1 0 3.6 1.2 3.6 3.4z" />
      <Path d="M12 12.5c2.2 0 3.6-1.4 3.6-3.4-2.1 0-3.6 1.2-3.6 3.4z" />
      <Path d="M12 8.5c-1.6-.6-2.2-2-1.8-3.8 1.7.3 2.5 1.6 1.8 3.8z" />
      <Path d="M12 8.5c1.6-.6 2.2-2 1.8-3.8-1.7.3-2.5 1.6-1.8 3.8z" />
    </Frame>
  );
}

/** Fat: one drop, same as the Fuel tab. */
export const FatIcon = FuelIcon;
