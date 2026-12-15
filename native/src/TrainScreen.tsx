import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import * as Haptics from "expo-haptics";
import { ArrowRight, Check, Plus, Settings as SettingsIcon, Trash2 } from "lucide-react-native";
import { AnimatedPressable, colors, hairline, haptic, RiseIn, Wordmark } from "./ui";
import { Text } from "./type";
import { radius, space, type } from "./theme";
import {
  ACCENT_COLORS,
  CustomDay,
  deleteCustomDay,
  getCustomDays,
  getLastSessionDayId,
  getRecentSessions,
  getSplitAccent,
} from "./data";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEK_KEYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const DAYS_FULL = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function exerciseList(day: CustomDay): string[] {
  return Array.isArray(day.exercises) ? day.exercises : [];
}

function muscleLine(day: CustomDay): string {
  const muscles = Array.isArray(day.muscle_groups) ? day.muscle_groups : [];
  if (muscles.length) {
    return muscles.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(" · ");
  }
  return day.subtitle || "";
}

function accentFor(day: CustomDay): string {
  return (
    ACCENT_COLORS[getSplitAccent(day.name, day.muscle_groups, day.accent ?? "primary")] ??
    colors.brand
  );
}

export function TrainScreen({
  session,
  onOpenDay,
  onOpenCoach,
  onNewSplit,
  onEditSplit,
  onOpenSettings,
}: {
  session: Session;
  onOpenDay: (day: CustomDay) => void;
  onOpenCoach: () => void;
  onNewSplit: () => void;
  onEditSplit: (day: CustomDay) => void;
  onOpenSettings?: () => void;
}) {
  const userId = session.user.id;
  const [days, setDays] = useState<CustomDay[] | null>(null);
  const [trained, setTrained] = useState<Set<number>>(new Set());
  const [lastDayId, setLastDayId] = useState<string | null>(null);
  const [scheduledId, setScheduledId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [menuFor, setMenuFor] = useState<CustomDay | null>(null);
  const [deleting, setDeleting] = useState<CustomDay | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scheduleKey = `ironlog:forged:schedule:${userId}`;

  const load = useCallback(async () => {
    const [d, recent, last] = await Promise.all([
      getCustomDays(userId),
      getRecentSessions(userId, 7),
      getLastSessionDayId(userId),
    ]);
    setDays(d);
    setTrained(new Set(recent.map((s) => startOfDay(new Date(s.performed_at)))));
    setLastDayId(last);
    try {
      const raw = await AsyncStorage.getItem(scheduleKey);
      const parsed = raw ? JSON.parse(raw) : null;
      const today = WEEK_KEYS[new Date().getDay()];
      const id = parsed && typeof parsed === "object" ? parsed[today] : null;
      setScheduledId(typeof id === "string" ? id : null);
    } catch {
      setScheduledId(null);
    }
  }, [userId, scheduleKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const week = useMemo(() => {
    const out: { key: number; letter: string; num: number; done: boolean; today: boolean }[] = [];
    const todayTs = startOfDay(new Date());
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ts = startOfDay(d);
      out.push({
        key: ts,
        letter: WEEKDAYS[d.getDay()],
        num: d.getDate(),
        done: trained.has(ts),
        today: ts === todayTs,
      });
    }
    return out;
  }, [trained]);

  const next: CustomDay | null = useMemo(() => {
    if (!days || days.length === 0) return null;
    const scheduled = scheduledId ? days.find((d) => d.id === scheduledId) : null;
    if (scheduled) return scheduled;
    const lastIndex = days.findIndex((d) => d.id === lastDayId);
    return days[(lastIndex + 1) % days.length];
  }, [days, lastDayId, scheduledId]);

  const confirmDelete = async () => {
    if (!deleting || deletingBusy) return;
    setDeletingBusy(true);
    setError(null);
    try {
      await deleteCustomDay(deleting.id, userId);
      haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      setDeleting(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete this split.");
    } finally {
      setDeletingBusy(false);
    }
  };

  const now = new Date();
  const dateLine = `${DAYS_FULL[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;
  const trainedCount = week.filter((d) => d.done).length;
  const heroAccent = next ? accentFor(next) : colors.brand;
  const heroExercises = next ? exerciseList(next) : [];

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.mutedForeground}
            colors={[colors.brand]}
          />
        }
      >
        <RiseIn>
          <View style={styles.headerRow}>
            <Wordmark size={17} />
            <Pressable
              onPress={onOpenSettings}
              hitSlop={12}
              accessibilityLabel="Settings"
              style={styles.gear}
            >
              <SettingsIcon size={18} color={colors.mutedForeground} strokeWidth={1.8} />
            </Pressable>
          </View>
          <Text style={styles.date}>{dateLine}</Text>
        </RiseIn>

        {days === null ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.mutedForeground} />
          </View>
        ) : next ? (
          <RiseIn delay={60}>
            <View style={styles.hero}>
              <View style={styles.heroLabelRow}>
                <View style={[styles.heroDot, { backgroundColor: heroAccent }]} />
                <Text style={styles.heroLabel}>
                  {scheduledId === next.id ? "Today's plan" : "Next in rotation"}
                </Text>
                <Text style={styles.heroCount}>{heroExercises.length} exercises</Text>
              </View>

              <Text style={styles.heroName} numberOfLines={2}>
                {next.name}
              </Text>
              {muscleLine(next) ? (
                <Text style={styles.heroMuscles} numberOfLines={2}>
                  {muscleLine(next)}
                </Text>
              ) : null}

              {heroExercises.length > 0 ? (
                <View style={styles.heroList}>
                  {heroExercises.slice(0, 4).map((ex, i) => (
                    <View key={ex + i} style={[styles.heroExRow, i > 0 && styles.heroExRowRule]}>
                      <Text style={styles.heroExNum}>{String(i + 1).padStart(2, "0")}</Text>
                      <Text style={styles.heroExName} numberOfLines={1}>
                        {ex}
                      </Text>
                    </View>
                  ))}
                  {heroExercises.length > 4 ? (
                    <Text style={styles.heroMore}>
                      and {heroExercises.length - 4} more
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <AnimatedPressable
                onPress={() => {
                  haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
                  onOpenDay(next);
                }}
                style={styles.startButton}
              >
                <Text style={styles.startButtonText}>Start {next.name}</Text>
                <ArrowRight size={18} color={colors.primaryForeground} strokeWidth={2} />
              </AnimatedPressable>
            </View>
          </RiseIn>
        ) : (
          <RiseIn delay={60}>
            <View style={styles.emptyBlock}>
              <Text style={styles.emptyTitle}>No routines yet</Text>
              <Text style={styles.emptySub}>
                Build your first split and it shows up here, ready to log.
              </Text>
              <AnimatedPressable onPress={onNewSplit} style={styles.startButton}>
                <Text style={styles.startButtonText}>Create a routine</Text>
              </AnimatedPressable>
            </View>
          </RiseIn>
        )}

        <RiseIn delay={120}>
          <View style={styles.weekBlock}>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionLabel}>Last seven days</Text>
              <Text style={styles.sectionMeta}>
                {trainedCount} {trainedCount === 1 ? "session" : "sessions"}
              </Text>
            </View>
            <View style={styles.weekRow}>
              {week.map((d) => (
                <View key={d.key} style={styles.weekCol}>
                  <Text style={[styles.weekLetter, d.today && styles.weekLetterToday]}>
                    {d.letter}
                  </Text>
                  <Text style={[styles.weekNum, d.today && styles.weekNumToday]}>
                    {d.done ? "✓" : d.num}
                  </Text>
                  <View
                    style={[
                      styles.weekBar,
                      d.done && { backgroundColor: colors.brand },
                      !d.done && d.today && { backgroundColor: colors.foreground },
                    ]}
                  />
                </View>
              ))}
            </View>
          </View>
        </RiseIn>

        <RiseIn delay={180}>
          <View style={styles.sectionRow}>
            <Text style={styles.sectionLabel}>
              Your routines{days && days.length ? ` · ${days.length}` : ""}
            </Text>
            <Pressable
              onPress={() => {
                haptic(() => Haptics.selectionAsync());
                onNewSplit();
              }}
              hitSlop={10}
              style={styles.newLink}
            >
              <Plus size={13} color={colors.brand} strokeWidth={2.6} />
              <Text style={styles.newLinkText}>New</Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {days && days.length > 0 ? (
            <View style={styles.list}>
              {days.map((d, i) => {
                const accent = accentFor(d);
                const count = exerciseList(d).length;
                return (
                  <View key={d.id} style={[styles.row, i > 0 && styles.rowRule]}>
                    <AnimatedPressable
                      style={styles.rowMain}
                      onPress={() => onOpenDay(d)}
                      onLongPress={() => setMenuFor(d)}
                    >
                      <View style={[styles.rowBar, { backgroundColor: accent }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {d.name}
                        </Text>
                        <Text style={styles.rowSub} numberOfLines={1}>
                          {count} {count === 1 ? "exercise" : "exercises"}
                          {muscleLine(d) ? ` · ${muscleLine(d)}` : ""}
                        </Text>
                      </View>
                    </AnimatedPressable>
                    <Pressable
                      onPress={() => {
                        haptic(() => Haptics.selectionAsync());
                        setMenuFor(d);
                      }}
                      hitSlop={10}
                      style={styles.rowMenu}
                      accessibilityLabel={`Options for ${d.name}`}
                    >
                      <Text style={styles.rowMenuDots}>⋯</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : days ? (
            <Text style={styles.emptyHint}>
              Nothing here yet. Tap New to build a split, or import one from a text or
              screenshot in Plan.
            </Text>
          ) : null}
        </RiseIn>

        <RiseIn delay={240}>
          <Pressable onPress={onOpenCoach} style={styles.coachRow}>
            <Text style={styles.coachText}>Ask IronCoach about your training</Text>
            <ArrowRight size={16} color={colors.mutedForeground} strokeWidth={1.8} />
          </Pressable>
        </RiseIn>
      </ScrollView>

      <Modal visible={!!menuFor} transparent animationType="fade">
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuFor(null)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {menuFor?.name}
            </Text>
            <Pressable
              style={styles.sheetItem}
              onPress={() => {
                const d = menuFor;
                setMenuFor(null);
                if (d) onOpenDay(d);
              }}
            >
              <Text style={styles.sheetItemText}>Open workout</Text>
            </Pressable>
            <Pressable
              style={styles.sheetItem}
              onPress={() => {
                const d = menuFor;
                setMenuFor(null);
                if (d) onEditSplit(d);
              }}
            >
              <Text style={styles.sheetItemText}>Edit split</Text>
            </Pressable>
            <Pressable
              style={styles.sheetItem}
              onPress={() => {
                const d = menuFor;
                setMenuFor(null);
                if (d) setDeleting(d);
              }}
            >
              <View style={styles.sheetDangerRow}>
                <Trash2 size={14} color={colors.destructive} />
                <Text style={[styles.sheetItemText, { color: colors.destructive }]}>
                  Delete split
                </Text>
              </View>
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={() => setMenuFor(null)}>
              <Text style={[styles.sheetItemText, { color: colors.mutedForeground }]}>
                Cancel
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={!!deleting} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete split?</Text>
            <Text style={styles.modalSub}>
              {deleting?.name} will be removed from your routines. Workouts you already
              logged stay in History.
            </Text>
            <View style={styles.modalButtons}>
              <Pressable
                onPress={() => setDeleting(null)}
                style={styles.modalGhost}
                disabled={deletingBusy}
              >
                <Text style={styles.modalGhostText}>Keep it</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmDelete()}
                style={[styles.modalDanger, deletingBusy && { opacity: 0.6 }]}
                disabled={deletingBusy}
              >
                <Text style={styles.modalDangerText}>
                  {deletingBusy ? "Deleting…" : "Delete"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 34 },

  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  gear: { padding: 4 },
  date: {
    ...type.title,
    color: colors.foreground,
    marginTop: 14,
  },

  loadingBox: { paddingVertical: 64, alignItems: "center" },

  hero: { marginTop: 22 },
  heroLabelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroDot: { width: 5, height: 5, borderRadius: 3 },
  heroLabel: { ...type.label, color: colors.mutedForeground, flex: 1 },
  heroCount: { ...type.secondary, color: colors.mutedForeground, fontSize: 12 },
  heroName: {
    ...type.display,
    color: colors.foreground,
    marginTop: 10,
  },
  heroMuscles: {
    ...type.body,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  heroList: {
    marginTop: 20,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
  },
  heroExRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 11,
  },
  heroExRowRule: { borderTopWidth: hairline, borderTopColor: colors.border },
  heroExNum: {
    ...type.secondary,
    ...type.mono,
    color: colors.mutedForeground,
    fontSize: 12,
    width: 20,
  },
  heroExName: { ...type.body, color: colors.foreground, flex: 1, fontSize: 16 },
  heroMore: {
    ...type.secondary,
    color: colors.mutedForeground,
    paddingTop: 10,
    paddingLeft: 34,
  },

  startButton: {
    marginTop: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 17,
  },
  startButtonText: {
    color: colors.primaryForeground,
    fontSize: 16.5,
    fontWeight: "600",
    letterSpacing: -0.1,
  },

  emptyBlock: { marginTop: 22 },
  emptyTitle: { ...type.heading, color: colors.foreground },
  emptySub: { ...type.body, color: colors.mutedForeground, marginTop: 6 },

  weekBlock: {
    marginTop: 6,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
    paddingTop: 16,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 26,
  },
  sectionLabel: { ...type.label, color: colors.mutedForeground },
  sectionMeta: { ...type.secondary, color: colors.mutedForeground, fontSize: 12 },

  weekRow: { flexDirection: "row", marginTop: 14 },
  weekCol: { flex: 1, alignItems: "center", gap: 6 },
  weekLetter: { ...type.label, color: colors.mutedForeground, fontSize: 10 },
  weekLetterToday: { color: colors.foreground },
  weekNum: {
    ...type.body,
    ...type.mono,
    color: colors.mutedForeground,
    fontSize: 15,
  },
  weekNumToday: { color: colors.foreground, fontWeight: "600" },
  weekBar: {
    height: 2,
    width: 18,
    borderRadius: 1,
    backgroundColor: "transparent",
    marginTop: 2,
  },

  newLink: { flexDirection: "row", alignItems: "center", gap: 4 },
  newLinkText: { ...type.secondary, color: colors.brand, fontWeight: "600", fontSize: 13 },

  list: { marginTop: 6, borderTopWidth: hairline, borderTopColor: colors.border },
  row: { flexDirection: "row", alignItems: "center" },
  rowRule: { borderTopWidth: hairline, borderTopColor: colors.border },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16 },
  rowBar: { width: 2, height: 26, borderRadius: 1 },
  rowName: { color: colors.foreground, fontSize: 17, fontWeight: "600", letterSpacing: -0.2 },
  rowSub: { ...type.secondary, color: colors.mutedForeground, fontSize: 12.5, marginTop: 3 },
  rowMenu: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  rowMenuDots: { color: colors.mutedForeground, fontSize: 17, fontWeight: "700" },
  emptyHint: { ...type.secondary, color: colors.mutedForeground, marginTop: 14, lineHeight: 19 },
  errorText: { ...type.secondary, color: colors.destructive, marginTop: 10 },

  coachRow: {
    marginTop: 30,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
    paddingTop: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  coachText: { ...type.body, color: colors.foreground, fontSize: 15 },

  sheetBackdrop: { flex: 1, backgroundColor: "rgba(20,18,12,0.34)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: hairline,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 30,
  },
  sheetTitle: {
    ...type.label,
    color: colors.mutedForeground,
    paddingBottom: 10,
  },
  sheetItem: { paddingVertical: 15 },
  sheetItemText: { color: colors.foreground, fontSize: 16, fontWeight: "500" },
  sheetDangerRow: { flexDirection: "row", alignItems: "center", gap: 9 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20,18,12,0.4)",
    alignItems: "center",
    justifyContent: "center",
    padding: space.xl,
  },
  modalCard: {
    width: "100%",
    backgroundColor: colors.card,
    borderWidth: hairline,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 22,
  },
  modalTitle: { ...type.heading, color: colors.foreground },
  modalSub: { ...type.secondary, color: colors.mutedForeground, marginTop: 8, lineHeight: 20 },
  modalButtons: { flexDirection: "row", gap: 10, marginTop: 22 },
  modalGhost: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radius.md,
    borderWidth: hairline,
    borderColor: colors.border,
    alignItems: "center",
  },
  modalGhostText: { color: colors.foreground, fontSize: 15, fontWeight: "500" },
  modalDanger: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: colors.destructive,
    alignItems: "center",
  },
  modalDangerText: { color: "#FFF6F2", fontSize: 15, fontWeight: "600" },
});
