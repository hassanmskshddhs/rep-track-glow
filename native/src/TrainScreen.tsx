import {Cover} from "./Cover";
import {getNamespacedItem,retryWorkouts,
  ACCENT_COLORS,
  CustomDay,
  deleteCustomDay,
  getCustomDays,
  getLastSessionDayId,
  getRecentSessions,
  getSplitAccent,
} from "./data";
import {Action} from "./TrainingTools";
import {targetKey,parseTargets,type Targets,cycleKey,slot,validCycle} from "./training";
import { themed } from "./theme";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Image,ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import * as Haptics from "expo-haptics";
import { ArrowRight, ChevronRight, Utensils, Plus, Sparkles, Trash2 } from "lucide-react-native";
import { AnimatedPressable, colors, haptic, PrimaryButton, RiseIn, Wordmark } from "./ui";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEK_KEYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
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

export function TrainScreen({
  session,
  onProfile,onBrowse,onFuel,
  onOpenDay,
  onOpenCoach,
  onNewSplit,
  onEditSplit,
}: {
  session: Session;
  onProfile:()=>void;onBrowse:()=>void;onFuel:()=>void;
  onOpenDay: (day: CustomDay) => void;
  onOpenCoach: () => void;
  onNewSplit: () => void;
  onEditSplit: (day: CustomDay) => void;
}) {
  const userId = session.user.id;
  const [pending,setPending]=useState(0);
  const [days, setDays] = useState<CustomDay[] | null>(null);
  const [trained, setTrained] = useState<Set<number>>(new Set());
  const [lastDayId, setLastDayId] = useState<string | null>(null);
  const [rest,setRest]=useState("");
  const [scheduledId, setScheduledId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [menuFor, setMenuFor] = useState<CustomDay | null>(null);
  const [deleting, setDeleting] = useState<CustomDay | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scheduleKey = `ironlog:forged:schedule:${userId}`;

  const load = useCallback(async () => {
    void retryWorkouts(userId).then(setPending).catch(()=>setPending(-1));
    const [d, recent, last] = await Promise.all([
      getCustomDays(userId),
      getRecentSessions(userId, 7),
      getLastSessionDayId(userId),
    ]);
    setDays(d);
    setTrained(new Set(recent.map((s) => startOfDay(new Date(s.performed_at)))));
    setLastDayId(last);
    try {
      setRest("");
      const saved=await AsyncStorage.getItem(cycleKey(userId));
      const cycle=saved?JSON.parse(saved):null;
      if(validCycle(cycle)){
        const id=cycle.days[slot(cycle,new Date())];
        setScheduledId(id);
        if(!id)setRest(cycle.name+" · Rest day");
        else if(!d.some(item=>item.id===id))setRest("Routine removed · Edit your rotation in Programs");
        return;
      }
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
    const id=setTimeout(() => void load(),0);
    return ()=>clearTimeout(id);
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const week = useMemo(() => {
    const out: { key: number; letter: string; num: number; done: boolean; today: boolean }[] = [];
    const todayTs = startOfDay(new Date());
    const offset=(new Date().getDay()+6)%7;
    for (let i = offset; i > offset-7; i--) {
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

  const [expanded,expand]=useState(false);
  const [goals,setGoals]=useState<{id:string;items:Targets}|null>(null);
  const [protein,showProtein]=useState("");
  const id=next?.id;
  useEffect(()=>{
    let live=true;
    if(id) AsyncStorage.getItem(targetKey(userId,id)).then(parseTargets).then(items=>{if(live)setGoals({id,items});}).catch(()=>{});
    const date=new Date();
    const ds=[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
    Promise.all(["ironlog_macro_targets","ironlog_food_logs"].map(key=>AsyncStorage.getItem(key+":"+userId))).then(([t,l])=>{
      const target=JSON.parse(t??"{}").protein;
      const amount=(JSON.parse(l??"{}")[ds]??[]).reduce((sum:number,x:{protein:number})=>sum+x.protein,0);
      if(live&&target)showProtein(Math.round(amount)+" / "+target+" g");
    }).catch(()=>{});
    return ()=>{live=false;};
  },[userId,id]);
  const [photo,setPhoto]=useState<string|null>(null);
  const [name,setName]=useState("");
  useEffect(()=>{
    let live=true;
    getNamespacedItem("ironlog.profile.photo.v1",userId).then(v=>{if(live)setPhoto(v)}).catch(()=>{});
    getNamespacedItem("ironlog.profile.v1",userId).then(v=>{
      const profile=JSON.parse(v||"{}");
      if(live)setName(profile.displayName?.trim()||profile.firstName?.trim()||"");
    }).catch(()=>{});
    return ()=>{live=false};
  },[userId]);
  const first=(name||session.user.user_metadata?.full_name||session.user.email?.split("@")[0]||"Athlete").split(" ")[0];
  const initial=first.slice(0,1).toUpperCase();
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        <View style={styles.headerRow}>
          <Wordmark size={28}/>
          <Pressable accessibilityLabel="Profile and appearance" onPress={onProfile} style={{width:42,height:42,borderRadius:21,alignItems:"center",justifyContent:"center",backgroundColor:colors.input}}>
            {photo?<Image source={{uri:photo}} onError={()=>setPhoto(null)} style={{width:42,height:42,borderRadius:21}}/>:<Text style={{fontFamily:"Strong",fontSize:21,color:colors.foreground}}>{initial}</Text>}
          </Pressable>
        </View>
        <Text numberOfLines={1} style={{fontFamily:"Body",fontSize:27,color:colors.foreground,marginTop:14}}>Hello, <Text style={{fontFamily:"Strong"}}>{first}</Text></Text>
        <View style={{flexDirection:"row",marginVertical:16,gap:4}}>
          {week.map(d=><View key={d.key} style={{flex:1,alignItems:"center",gap:4,paddingVertical:8,borderRadius:14,backgroundColor:d.today?"#F38450":colors.card}}>
            <Text style={{fontFamily:"Body",color:d.today?"#161310":colors.mutedForeground,fontSize:12}}>{WEEK_KEYS[new Date(d.key).getDay()]}</Text>
            <View style={{width:30,height:24,borderRadius:17,alignItems:"center",justifyContent:"center",backgroundColor:"transparent"}}>
              <Text style={{fontFamily:"Strong",fontSize:17,color:d.today?"#161310":colors.foreground}}>{d.num}</Text>
              {d.done&&<View style={{position:"absolute",bottom:-5,width:5,height:5,borderRadius:3,backgroundColor:d.today?"#161310":colors.brand}}/>}
            </View>
          </View>)}
        </View>
        {pending!==0&&<Action label={pending<0?"Check pending workouts":"Retry sync · "+pending+" pending"} run={()=>void load()}/>}
        {days===null?<ActivityIndicator color={colors.primary}/>:rest?<Text style={styles.emptyTitle}>{rest}</Text>:next?<>
          <Cover start={()=>onOpenDay(next)} key={next.id} uid={userId} id={next.id} name={next.name} count={exerciseList(next).length} subtitle={scheduledId===next.id?"TODAY":"UP NEXT"}/>
          <Text style={{fontFamily:"Sprint",fontSize:27,color:colors.foreground,marginTop:20,marginBottom:4}}>On the plan</Text>
          {exerciseList(next).slice(0,expanded?undefined:3).map((name,i)=>{
            const g=goals?.id===next.id?goals.items[name]:null;
            return <View key={i} style={{minHeight:46,paddingVertical:10,alignItems:"center",flexDirection:"row",gap:8,borderBottomWidth:1,borderColor:colors.border}}>
              <Text style={{fontFamily:"Body",flex:1,fontSize:17,color:colors.foreground}}>{name}</Text>
              <Text style={{fontFamily:"Strong",fontSize:16,color:colors.mutedForeground}}>{g?.sets||g?.reps?(g.sets||"–")+" × "+(g.reps||"–"):String(i+1).padStart(2,"0")}</Text>
            </View>
          })}
          <Pressable onPress={()=>exerciseList(next).length>3?expand(!expanded):onEditSplit(next)} style={{paddingVertical:14}}>
            <Text style={{color:colors.brand,fontFamily:"Strong",fontSize:16}}>{exerciseList(next).length>3?expanded?"Show less":"View all "+exerciseList(next).length:"Edit routine"}</Text>
          </Pressable>
        </>:<PrimaryButton label="Create a routine" onPress={onNewSplit}/>}
        <Pressable onPress={onFuel} style={{flexDirection:"row",alignItems:"center",paddingVertical:17,borderTopWidth:1,borderColor:colors.border,gap:10}}>
          <Utensils size={19} color={colors.foreground}/><Text style={{fontFamily:"Sprint",color:colors.foreground,fontSize:22,flex:1}}>Nutrition</Text>
          <Text style={{fontFamily:"Body",fontSize:16,color:colors.foreground}}>{protein||"Open diary"}</Text><ChevronRight size={18} color={colors.mutedForeground}/>
        </Pressable>
        <Pressable style={{paddingVertical:12}} onPress={onBrowse}><Text style={{fontFamily:"Strong",fontSize:16,color:colors.brand}}>+ Quick workout</Text></Pressable>
        <RiseIn delay={200} style={{ marginTop: 26 }}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>
              YOUR ROUTINES{days && days.length ? ` · ${days.length}` : ""}
            </Text>
            <AnimatedPressable
              onPress={() => {
                haptic(() => Haptics.selectionAsync());
                onNewSplit();
              }}
              style={styles.newButton}
            >
              <Plus size={13} color={colors.primaryForeground} strokeWidth={3} />
              <Text style={styles.newButtonText}>New</Text>
            </AnimatedPressable>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {days && days.length > 0 ? (
            <View style={styles.list}>
              {days.map((d, i) => {
                const accent =
                  ACCENT_COLORS[getSplitAccent(d.name, d.muscle_groups, d.accent ?? "primary")] ??
                  colors.primary;
                const count = exerciseList(d).length;
                return (
                  <View key={d.id} style={[styles.row, i > 0 && styles.rowBorder]}>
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
              Nothing here yet. Tap New to build a split, or import one from a text or screenshot in Plan.
            </Text>
          ) : null}
        </RiseIn>

        <RiseIn delay={260} style={{ marginTop: 24 }}>
          <AnimatedPressable style={styles.coachRow} onPress={onOpenCoach}>
            <Sparkles size={16} color={colors.brand} />
            <Text style={styles.coachRowText}>Ask IronCoach about your training</Text>
            <ArrowRight size={16} color={colors.mutedForeground} />
          </AnimatedPressable>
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
              <Text style={[styles.sheetItemText, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={!!deleting} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete split?</Text>
            <Text style={styles.modalSub}>
              {deleting?.name} will be removed from your routines. Workouts you already logged stay
              in History.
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

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerDate: {
    color: colors.mutedForeground,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  loadingBox: { paddingVertical: 60, alignItems: "center" },

  hero: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 18,
    overflow: "hidden",
  },
  heroAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  heroTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroLabelRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  heroDot: { width: 6, height: 6, borderRadius: 3 },
  heroLabel: {
    color: colors.mutedForeground,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
  },
  heroCount: { color: colors.mutedForeground, fontSize: 11 },
  heroName: { fontStyle:"italic",
    color: colors.foreground,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.8,
    marginTop: 12,
  },
  heroMuscles: { color: colors.mutedForeground, fontSize: 13, marginTop: 6 },
  heroList: {
    marginTop: 16,
    marginBottom: 18,
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
  },
  heroExRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroExNum: { color: colors.mutedForeground, fontSize: 11, width: 18 },
  heroExName: { color: colors.foreground, fontSize: 13.5, flex: 1 },
  heroMore: { color: colors.mutedForeground, fontSize: 11, marginLeft: 28 },

  emptyCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    padding: 20,
  },
  emptyTitle: { color: colors.foreground, fontSize: 20, fontWeight: "800" },
  emptySub: { color: colors.mutedForeground, fontSize: 13, marginTop: 6, lineHeight: 19 },

  weekHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionLabel: {
    color: colors.mutedForeground,
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: "800",
  },
  weekCount: { color: colors.mutedForeground, fontSize: 11 },
  weekRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  weekCol: { alignItems: "center", gap: 7 },
  weekLetter: { color: colors.mutedForeground, fontSize: 10, fontWeight: "600" },
  weekDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  weekDotToday: { borderColor: colors.input, borderWidth: 1 },
  weekNum: { color: colors.mutedForeground, fontSize: 12 },

  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  newButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  newButtonText: { color: colors.primaryForeground, fontSize: 12, fontWeight: "800" },
  list: {
    marginTop: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", paddingRight: 6 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  rowBar: { width: 3, height: 30, borderRadius: 2 },
  rowName: { color: colors.foreground, fontSize: 15, fontWeight: "700" },
  rowSub: { color: colors.mutedForeground, fontSize: 11.5, marginTop: 3 },
  rowMenu: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  rowMenuDots: { color: colors.mutedForeground, fontSize: 18, fontWeight: "700" },
  emptyHint: { color: colors.mutedForeground, fontSize: 12.5, marginTop: 12, lineHeight: 18 },
  errorText: { color: colors.destructive, fontSize: 12.5, marginTop: 10 },

  coachRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  coachRowText: { color: colors.foreground, fontSize: 13.5, fontWeight: "600", flex: 1 },

  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(6,9,7,0.72)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 26,
    gap: 2,
  },
  sheetTitle: {
    color: colors.mutedForeground,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  sheetItem: { paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12 },
  sheetItemText: { color: colors.foreground, fontSize: 15, fontWeight: "600" },
  sheetDangerRow: { flexDirection: "row", alignItems: "center", gap: 9 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(6,9,7,0.78)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 20,
  },
  modalTitle: { color: colors.foreground, fontSize: 19, fontWeight: "800" },
  modalSub: { color: colors.mutedForeground, fontSize: 13, marginTop: 8, lineHeight: 19 },
  modalButtons: { flexDirection: "row", gap: 10, marginTop: 20 },
  modalGhost: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  modalGhostText: { color: colors.foreground, fontSize: 14, fontWeight: "700" },
  modalDanger: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 999,
    backgroundColor: colors.destructive,
    alignItems: "center",
  },
  modalDangerText: { color: "#20120f", fontSize: 14, fontWeight: "800" },
}));

