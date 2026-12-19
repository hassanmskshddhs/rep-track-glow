import {readDefaults, restChoices, stepChoices, workoutKey} from "./workoutDefaults";
import {Settings2, Settings, UserRound, History, Utensils, ArrowLeft, Dumbbell, Palette, Database, Timer, Weight, LayoutList, type LucideIcon} from "lucide-react-native";
import {AppearancePicker, themed } from "./theme";
import React, { useEffect, useState } from "react";
import {
  Alert, Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useBackHandler } from "./back";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { colors, RiseIn } from "./ui";
import {
  Camera,
  ChevronRight,
  Download,
  LogOut,
  Shield,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import { CsvImportGroup, exportHistoryCsv, getNamespacedItem, importHistoryCsv, nsKey, parseHistoryCsv } from "./data";

// Same storage key and shape as the web profile (src/lib/profile.ts)
const PROFILE_KEY = "ironlog.profile.v1";
// Device-local profile photo, namespaced per account like the rest.
const PHOTO_KEY = "ironlog.profile.photo.v1";

type LocalProfile = {
  firstName: string;
  displayName: string;
  age: string;
  weight: string;
  height: string;
};

const EMPTY: LocalProfile = { firstName: "", displayName: "", age: "", weight: "", height: "" };

const titles = {profile:"Profile", edit:"Edit profile", settings:"Settings", workouts:"Workout settings", appearance:"Appearance", data:"Data & privacy"};
type Page = keyof typeof titles;
function LinkRow({icon:Icon,title,detail,run}:{icon:LucideIcon;title:string;detail:string;run:()=>void}) {
  return <Pressable accessibilityRole="button" onPress={run} style={({pressed})=>[styles.rowItem,{opacity:pressed?0.65:1}]}>
    <View style={styles.rowIcon}><Icon size={19} color={colors.brand}/></View>
    <View style={{flex:1}}>
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.rowSub}>{detail}</Text>
    </View>
    <ChevronRight size={18} color={colors.mutedForeground}/>
  </Pressable>
}

function Choices({icon:Icon,title,values,selected,choose,hint,disabled}:{
  icon:LucideIcon;title:string;values:string[];selected:number;choose:(i:number)=>void;hint:string;disabled:boolean
}) {
  return <View style={styles.groupPadded}>
    <View style={{flexDirection:"row",alignItems:"center",gap:9}}>
      <Icon size={19} color={colors.brand}/><Text style={styles.rowTitle}>{title}</Text>
    </View>
    <Text style={[styles.rowSub,{marginVertical:9}]}>{hint}</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {values.map((v,i)=><Pressable key={v} accessibilityRole="radio" accessibilityState={{checked:selected===i}}
        disabled={disabled} onPress={()=>choose(i)} style={{minWidth:44,minHeight:44,flexGrow:1,
          paddingHorizontal:5,justifyContent:"center",alignItems:"center",borderRadius:13,
          backgroundColor:selected===i?"#F38450":colors.background}}>
        <Text style={{fontFamily:"Strong",fontSize:15,color:selected===i?"#181411":colors.foreground}}>{v}</Text>
      </Pressable>)}
    </View>
  </View>
}

export function SettingsScreen({
  session,
  onSignOut,onNutrition,onHistory,
}: {
  session: Session;
  onSignOut: () => void;onNutrition:()=>void;onHistory:()=>void;
}) {
  const [draft, setDraft] = useState<LocalProfile>(EMPTY);
  const [profile,setProfile]=useState(EMPTY);
  const [page,go]=useState<Page>("profile");
  const [prefs,setPrefs]=useState(()=>readDefaults(null));
  const [busy,setBusy]=useState(false);
  const [confirmExit,setConfirmExit]=useState(false);
  function back(){
    go(page==="settings"||page==="edit"?"profile":"settings");
  }
  useBackHandler(page!=="profile",()=>{back();return true});
  async function change(patch:Partial<typeof prefs>){
    const next={...prefs,...patch};
    setBusy(true);
    try {
      await AsyncStorage.setItem(workoutKey(session.user.id),JSON.stringify(next));
      setPrefs(next);
    } catch {Alert.alert("Could not save workout preferences")}
    finally {setBusy(false)}
  }
  useEffect(()=>{
    let live=true;
    AsyncStorage.getItem(workoutKey(session.user.id)).then(v=>{if(live)setPrefs(readDefaults(v))}).catch(()=>{});
    return ()=>{live=false};
  },[session.user.id]);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  useBackHandler(photoSheetOpen, () => {
    setPhotoSheetOpen(false);
    return true;
  });

  const [coachEnabled, setCoachEnabled] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<CsvImportGroup[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const pickImport = async () => {
    setImportMsg(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      let text: string;
      if (Platform.OS === "web" && (asset as any).file) {
        text = await (asset as any).file.text();
      } else {
        text = await FileSystem.readAsStringAsync(asset.uri);
      }
      const groups = parseHistoryCsv(text);
      if (groups.length === 0) {
        setImportMsg("No valid rows found. Use the same CSV format IronLog exports.");
        return;
      }
      setImportPreview(groups);
    } catch {
      setImportMsg("Could not read that file. Use the same CSV format IronLog exports.");
    }
  };

  const confirmImport = async () => {
    if (!importPreview || importing) return;
    setImporting(true);
    try {
      const r = await importHistoryCsv(session.user.id, importPreview);
      setImportPreview(null);
      setImportMsg(
        `Imported ${r.sessions} ${r.sessions === 1 ? "workout" : "workouts"} · ${r.sets} sets` +
          (r.skipped > 0 ? ` · ${r.skipped} already in history, skipped` : "") +
          ".",
      );
    } catch {
      setImportMsg("Import failed midway. Safe to re-run: workouts already imported are skipped.");
    } finally {
      setImporting(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const { csv, sessions, sets } = await exportHistoryCsv(session.user.id);
      if (sets === 0) {
        setExportMsg("No logged sets yet - finish a workout first.");
        return;
      }
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "ironlog-history.csv";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        setExportMsg(sets+" sets prepared for download.");
        return;
      }
      const uri = `${FileSystem.cacheDirectory}ironlog-history.csv`;
      await FileSystem.writeAsStringAsync(uri, csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "text/csv", dialogTitle: "Your IronLog history" });
        setExportMsg(`${sessions} workouts · ${sets} sets exported. Yours forever.`);
      } else {
        setExportMsg("Sharing is not available on this device.");
      }
    } catch {
      setExportMsg("Export failed - check your connection and try again.");
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    AsyncStorage.getItem("ironlog:coach:enabled")
      .then((v) => setCoachEnabled(v !== "0"))
      .catch(() => {});
  }, []);

  const toggleCoach = (v: boolean) => {
    setCoachEnabled(v);
    AsyncStorage.setItem("ironlog:coach:enabled", v ? "1" : "0").catch(() => {});
  };

  useEffect(() => {
    (async () => {
      try {
        const [raw, photo] = await Promise.all([
          getNamespacedItem(PROFILE_KEY, session.user.id),
          getNamespacedItem(PHOTO_KEY, session.user.id),
        ]);
        if (photo) setPhotoUri(photo);
        if (raw) {
          const loaded = { ...EMPTY, ...(JSON.parse(raw) as Partial<LocalProfile>) };
          setDraft(loaded);
          setProfile(loaded);
        }
      } catch {Alert.alert("Could not load your profile")}
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    try {
      await AsyncStorage.setItem(nsKey(PROFILE_KEY, session.user.id), JSON.stringify(draft));
      setProfile(draft);
      go("profile");
    } catch {Alert.alert("Could not save your profile")}
  };

  const update = (k: keyof LocalProfile, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (res.canceled || !res.assets?.[0]) return;
      let uri = res.assets[0].uri;
      // On native, copy into app storage so the photo survives cache clears.
      if (Platform.OS !== "web") {
        const dir = `${FileSystem.documentDirectory}profile-photos`;
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
        const dest = `${dir}/${session.user.id}.jpg`;
        await FileSystem.copyAsync({ from: uri, to: dest });
        uri = dest;
      }
      await AsyncStorage.setItem(nsKey(PHOTO_KEY, session.user.id), uri);
      setPhotoUri(uri);
      setPhotoSheetOpen(false);
    } catch {
      /* user cancelled or picker unavailable */
    }
  };

  const removePhoto = async () => {
    try {
      await AsyncStorage.removeItem(nsKey(PHOTO_KEY, session.user.id));
    } catch {
      /* ignore */
    }
    setPhotoUri(null);
    setPhotoSheetOpen(false);
  };

  const email = session.user.email ?? "";
  const fullName =
    (session.user.user_metadata?.full_name as string | undefined) ??
    (session.user.user_metadata?.name as string | undefined);
  const greet =
    profile.displayName.trim() ||
    profile.firstName.trim() ||
    (fullName ? fullName.split(/\s+/)[0] : "Athlete");
  const initial = greet.charAt(0).toUpperCase();

  const profileChips: string[] = [];
  if (profile.age.trim()) profileChips.push(`${profile.age.trim()} yrs`);
  if (profile.weight.trim()) profileChips.push(`${profile.weight.trim()} kg`);
  if (profile.height.trim()) profileChips.push(`${profile.height.trim()} cm`);

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView key={page} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <RiseIn>
          <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
            {page!=="profile"&&<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={styles.control}>
              <ArrowLeft color={colors.foreground} size={22}/>
            </Pressable>}
            <Text style={styles.title}>{titles[page]}</Text>
            {page==="profile"&&<Pressable accessibilityLabel="Settings" accessibilityRole="button" onPress={()=>go("settings")} style={styles.control}>
              <Settings color={colors.foreground} size={23}/>
            </Pressable>}
          </View>
        </RiseIn>
        {page==="profile"&&<RiseIn delay={50}>
          <View style={styles.accountCard}>
            <Pressable onPress={() => setPhotoSheetOpen(true)} hitSlop={6} accessibilityLabel="Change profile photo">
              <View style={styles.avatar}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarInitial}>{initial}</Text>
                )}
              </View>
              <View style={styles.avatarBadge}>
                <Camera size={10} color={colors.primaryForeground} />
              </View>
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.accountName} numberOfLines={1}>
                {greet}
              </Text>
              <Text style={styles.accountEmail} numberOfLines={1}>
                {email}
              </Text>
            </View>
          </View>
          <Text style={styles.groupLabel}>MY ACCOUNT</Text>
          <View style={styles.group}>
            <LinkRow icon={UserRound} title="Edit profile" detail={profileChips.join("  ·  ")||"Name and body measurements"} run={()=>{setDraft(profile);go("edit")}}/>
            <View style={styles.divider}/>
            <LinkRow icon={Settings2} title="Settings" detail="Workouts, appearance and data" run={()=>go("settings")}/>
          </View>
          <Text style={styles.groupLabel}>MY DIARIES</Text>
          <View style={styles.group}>
            <LinkRow icon={History} title="Workout history" detail="Review completed sessions" run={onHistory}/>
            <View style={styles.divider}/>
            <LinkRow icon={Utensils} title="Nutrition" detail="Food diary and daily targets" run={onNutrition}/>
          </View>
        </RiseIn>}
        {page==="edit"&&<RiseIn>
          <View style={[styles.group,{marginTop:20}]}>
              <View style={styles.groupPadded}>
                <Text style={styles.label}>First name</Text>
                <TextInput
                  style={styles.input}
                  value={draft.firstName}
                  onChangeText={(v) => update("firstName", v)}
                  placeholder="e.g. Hassan"
                  placeholderTextColor={colors.mutedForeground}
                />
                <Text style={styles.label}>Display name</Text>
                <TextInput
                  style={styles.input}
                  value={draft.displayName}
                  onChangeText={(v) => update("displayName", v)}
                  placeholder="Used in welcome message"
                  placeholderTextColor={colors.mutedForeground}
                />
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Age</Text>
                    <TextInput
                      style={styles.input}
                      value={draft.age}
                      onChangeText={(v) => update("age", v)}
                      placeholder="years"
                      placeholderTextColor={colors.mutedForeground}
                      keyboardType="number-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Weight (kg)</Text>
                    <TextInput
                      style={styles.input}
                      value={draft.weight}
                      onChangeText={(v) => update("weight", v)}
                      placeholder="e.g. 78"
                      placeholderTextColor={colors.mutedForeground}
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>
                <Text style={styles.label}>Height (cm)</Text>
                <TextInput
                  style={styles.input}
                  value={draft.height}
                  onChangeText={(v) => update("height", v)}
                  placeholder="e.g. 178"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="number-pad"
                />
                <Pressable onPress={save} style={styles.saveButton}>
                  <Text style={styles.saveButtonText}>Save profile</Text>
                </Pressable>
                <Text style={styles.onDeviceNote}>Stored on this device only.</Text>
              </View>
          </View>
        </RiseIn>}
        {page==="settings"&&<RiseIn>
          <Text style={styles.groupLabel}>PREFERENCES</Text>
          <View style={styles.group}>
            <LinkRow icon={Dumbbell} title="Workouts" detail={prefs.rest+" sec rest  ·  "+prefs.step+" kg steps"} run={()=>go("workouts")}/>
            <View style={styles.divider}/>
            <LinkRow icon={Palette} title="Appearance" detail="Dark, light or system" run={()=>go("appearance")}/>
          </View>
          <Text style={styles.groupLabel}>ACCOUNT</Text>
          <View style={styles.group}>
            <LinkRow icon={Database} title="Data & privacy" detail="Import or export workout history" run={()=>go("data")}/>
            <View style={styles.divider}/>
            <Pressable style={styles.rowItem} onPress={()=>setConfirmExit(true)}>
              <View style={styles.rowIcon}><LogOut size={18} color={colors.destructive}/></View>
              <Text style={[styles.rowTitle,{color:colors.destructive}]}>Sign out</Text>
            </Pressable>
          </View>
          <Text style={styles.version}>IronLog · v1.0.0</Text>
        </RiseIn>}
        {page==="appearance"&&<RiseIn>
          <View style={[styles.group,{padding:18,marginTop:20}]}>
            <AppearancePicker/>
            <Text style={[styles.rowSub,{marginTop:14}]}>System follows the appearance of this device.</Text>
          </View>
        </RiseIn>}
        {page==="workouts"&&<RiseIn>
          <Text style={styles.groupLabel}>NEW SESSIONS</Text>
          <View style={styles.group}>
            <Choices icon={Timer} title="Default rest timer" hint="Seconds after a set. Individual exercise timers take priority."
              values={restChoices.map(String)} selected={restChoices.indexOf(prefs.rest)} disabled={busy} choose={i=>void change({rest:restChoices[i]})}/>
            <View style={styles.divider}/>
            <Choices icon={Weight} title="Weight increment" hint="Kilograms per tap on − or + in Focus."
              values={stepChoices.map(String)} selected={stepChoices.indexOf(prefs.step)} disabled={busy} choose={i=>void change({step:stepChoices[i]})}/>
            <View style={styles.divider}/>
            <Choices icon={LayoutList} title="Starting view" hint="See one movement or all exercises at once."
              values={["Focus","Overview"]} selected={prefs.overview?1:0} disabled={busy} choose={i=>void change({overview:i===1})}/>
          </View>
          <Text style={styles.groupLabel}>COACHING</Text>
          <View style={styles.group}>
            <View style={styles.rowItem}>
              <View style={[styles.rowIcon, { backgroundColor: "#ff845922" }]}>
                <Sparkles size={16} color={colors.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Coach’s Call</Text>
                <Text style={styles.rowSub}>
                  Weight suggestions with the reason behind them, while you log.
                </Text>
              </View>
              <Switch
                value={coachEnabled}
                onValueChange={toggleCoach}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={coachEnabled ? colors.primaryForeground : colors.mutedForeground}
              />
            </View>
          </View>
        </RiseIn>}
        {page==="data"&&<RiseIn>
          <Text style={styles.groupLabel}>YOUR DATA</Text>
          <View style={styles.group}>
            <Pressable onPress={() => void exportCsv()} disabled={exporting} style={styles.rowItem}>
              <View style={styles.rowIcon}>
                <Download size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{exporting ? "Preparing..." : "Export history"}</Text>
                <Text style={styles.rowSub}>
                  {exportMsg ?? "Every set you ever logged, as a CSV. Yours forever."}
                </Text>
              </View>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable onPress={() => void pickImport()} style={styles.rowItem}>
              <View style={styles.rowIcon}>
                <Upload size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Import history</Text>
                <Text style={styles.rowSub}>
                  {importMsg ?? "Bring a CSV in. Existing workouts are never duplicated."}
                </Text>
              </View>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <Text style={styles.groupLabel}>PRIVACY</Text>
          <View style={styles.group}>
            <View style={styles.rowItem}>
              <View style={styles.rowIcon}>
                <Shield size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Private by default</Text>
                <Text style={styles.rowSub}>
                  Your profile photo and personal details are saved on this device. Exported CSV files contain your training history.
                </Text>
              </View>
            </View>
          </View>
        </RiseIn>}
      </ScrollView>
      <Modal visible={confirmExit} transparent animationType="fade" onRequestClose={()=>setConfirmExit(false)}>
        <View style={styles.centerBackdrop}><View style={styles.centerCard}>
          <Text style={styles.centerTitle}>Sign out of IronLog?</Text>
          <Text style={styles.centerBody}>{email}</Text>
          <Pressable style={styles.signOutRow} onPress={()=>{setConfirmExit(false);onSignOut()}}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
          <Pressable style={styles.centerGhost} onPress={()=>setConfirmExit(false)}><Text style={styles.rowTitle}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
      {/* Profile photo actions */}
      <Modal onRequestClose={()=>setPhotoSheetOpen(false)} visible={photoSheetOpen} transparent animationType="fade">
        <Pressable style={styles.centerBackdrop} onPress={() => setPhotoSheetOpen(false)}>
          <View style={styles.centerCard}>
            <Text style={styles.photoTitle}>Profile photo</Text>
            <Pressable onPress={() => void pickPhoto()} style={styles.photoOption}>
              <Camera size={16} color={colors.primary} />
              <Text style={styles.photoOptionText}>{photoUri ? "Change photo" : "Choose a photo"}</Text>
            </Pressable>
            {photoUri ? (
              <Pressable onPress={() => void removePhoto()} style={styles.photoOption}>
                <Trash2 size={16} color={colors.destructive} />
                <Text style={[styles.photoOptionText, { color: colors.destructive }]}>Remove photo</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setPhotoSheetOpen(false)} style={{ alignSelf: "center", marginTop: 8 }}>
              <Text style={styles.photoCancel}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal onRequestClose={()=>{if(!importing)setImportPreview(null)}} visible={!!importPreview} transparent animationType="fade">
        <View style={styles.centerBackdrop}>
          <View style={styles.centerCard}>
            <Text style={styles.centerTitle}>Import these workouts?</Text>
            <Text style={styles.centerBody}>
              {importPreview
                ? `${importPreview.length} ${importPreview.length === 1 ? "workout" : "workouts"} · ${importPreview.reduce((a, g) => a + g.rows.length, 0)} sets found. Workouts already in your history are skipped, never duplicated.`
                : ""}
            </Text>
            <View style={styles.centerButtons}>
              <Pressable onPress={() => setImportPreview(null)} style={styles.centerGhost}>
                <Text style={styles.centerGhostText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={() => void confirmImport()} disabled={importing} style={styles.centerPrimary}>
                <Text style={styles.centerPrimaryText}>{importing ? "Importing..." : "Import"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
  title: { flex:1,fontFamily:"Strong",color:colors.foreground,fontSize:29,letterSpacing:-0.7 },
  control: {width:46,height:46,borderRadius:23,alignItems:"center",justifyContent:"center",backgroundColor:colors.card},
  accountCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
    marginTop: 20,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e6723626",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { color: colors.primary, fontSize: 20, fontWeight: "800" },
  avatarImg: { width: 48, height: 48, borderRadius: 24 },
  avatarBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.card,
  },
  photoTitle: {
    color: colors.foreground,
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 10,
  },
  photoOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  photoOptionText: { color: colors.foreground, fontSize: 14, fontWeight: "600" },
  photoCancel: { color: colors.mutedForeground, fontSize: 13, fontWeight: "600" },
  accountName: { color: colors.foreground, fontSize: 18, fontWeight: "700" },
  accountEmail: { color: colors.mutedForeground, fontSize: 12, marginTop: 3 },
  groupLabel: {
    color: colors.mutedForeground,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    marginTop: 26,
    marginBottom: 8,
    marginLeft: 4,
  },
  group: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    overflow: "hidden",
  },
  groupPadded: { padding: 18 },
  profileHeaderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  profileName: { color: colors.foreground, fontSize: 17, fontWeight: "700" },
  profileSavedAs: { color: colors.primary, fontSize: 11, marginTop: 3 },
  profileEmpty: { color: colors.mutedForeground, fontSize: 13, marginTop: 12 },
  editButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  editButtonText: { color: colors.foreground, fontSize: 13, fontWeight: "700" },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  chip: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { color: colors.foreground, fontSize: 13, fontWeight: "600" },
  rowItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#e672361f",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: colors.foreground, fontSize: 15, fontWeight: "700" },
  rowSub: { color: colors.mutedForeground, fontSize: 12, marginTop: 2, lineHeight: 17 },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 62 },
  label: { color: colors.foreground, fontSize: 13, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: colors.background,
    borderColor: colors.input,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.foreground,
    fontSize: 15,
  },
  row: { flexDirection: "row", gap: 12 },
  saveButton: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 18,
  },
  saveButtonText: { color: colors.primaryForeground, fontSize: 15, fontWeight: "700" },
  cancelEdit: { alignItems: "center", paddingVertical: 10, marginTop: 4 },
  cancelEditText: { color: colors.mutedForeground, fontSize: 13, fontWeight: "600" },
  onDeviceNote: {
    color: colors.mutedForeground,
    fontSize: 11,
    textAlign: "center",
    marginTop: 6,
  },
  signOutRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 14,
    marginTop: 28,
  },
  signOutText: { color: colors.destructive, fontSize: 15, fontWeight: "700" },
  version: {
    color: colors.mutedForeground,
    fontSize: 11,
    textAlign: "center",
    marginTop: 14,
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  centerCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  centerTitle: {fontFamily:"Sprint", color: colors.foreground, fontSize: 20,  textAlign: "center" },
  centerBody: { color: colors.mutedForeground, fontSize: 14, textAlign: "center", marginTop: 10, lineHeight: 21 },
  centerButtons: { flexDirection: "row", gap: 10, marginTop: 18 },
  centerPrimary: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  centerPrimaryText: { color: colors.primaryForeground, fontSize: 15, fontWeight: "800" },
  centerGhost: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
  },
  centerGhostText: { color: colors.mutedForeground, fontSize: 15, fontWeight: "700" },
}));
