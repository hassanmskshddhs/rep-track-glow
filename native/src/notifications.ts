import { Platform } from "react-native";

/**
 * Thin wrapper over expo-notifications.
 *
 * The module is loaded lazily so a build that predates it (or a device where
 * the native module is missing) never crashes on import: notifications just
 * stay off and the app keeps working.
 */
type NotificationsApi = typeof import("expo-notifications");

const REST_CHANNEL = "rest-timer";
const WORKOUT_CHANNEL = "workout-active";
const REST_ID = "ironlog-rest-timer";
const WORKOUT_ID = "ironlog-workout-active";

let api: NotificationsApi | null = null;
let loaded = false;
let ready: Promise<boolean> | null = null;

function load(): NotificationsApi | null {
  if (Platform.OS === "web") return null;
  if (loaded) return api;
  loaded = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-notifications") as NotificationsApi;
    mod.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    api = mod;
  } catch {
    api = null;
  }
  return api;
}

/** Channels + permission, once per launch. */
function ensureReady(n: NotificationsApi): Promise<boolean> {
  if (ready) return ready;
  ready = (async () => {
    try {
      if (Platform.OS === "android") {
        await n.setNotificationChannelAsync(REST_CHANNEL, {
          name: "Rest timer",
          description: "Tells you when your rest is over, even with the app closed.",
          importance: n.AndroidImportance.HIGH,
          sound: "default",
          vibrationPattern: [0, 250, 200, 250],
          lightColor: "#c8f2cb",
          lockscreenVisibility: n.AndroidNotificationVisibility.PUBLIC,
        });
        await n.setNotificationChannelAsync(WORKOUT_CHANNEL, {
          name: "Workout in progress",
          description: "Shows the workout you have running right now.",
          importance: n.AndroidImportance.LOW,
          sound: null,
          showBadge: false,
        });
      }
      const current = await n.getPermissionsAsync();
      if (current.status === "granted") return true;
      const asked = await n.requestPermissionsAsync();
      return asked.status === "granted";
    } catch {
      return false;
    }
  })();
  return ready;
}

/** Ask for notification permission early so the first rest timer is covered. */
export async function primeNotifications(): Promise<boolean> {
  const n = load();
  if (!n) return false;
  return ensureReady(n);
}

/** Schedule the "rest is over" alert for the rest that is running now. */
export async function scheduleRestDone(seconds: number, exercise?: string | null): Promise<void> {
  const n = load();
  if (!n || seconds <= 0) return;
  if (!(await ensureReady(n))) return;
  try {
    await n.cancelScheduledNotificationAsync(REST_ID);
  } catch {
    /* nothing scheduled */
  }
  try {
    await n.scheduleNotificationAsync({
      identifier: REST_ID,
      content: {
        title: "Rest over",
        body: exercise ? `Next set: ${exercise}` : "Time for your next set.",
        sound: "default",
        priority: n.AndroidNotificationPriority.HIGH,
      },
      trigger: {
        type: n.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(seconds)),
        channelId: REST_CHANNEL,
      },
    });
  } catch {
    /* notifications unavailable */
  }
}

/** Drop a pending rest alert (rest was skipped, restarted or already finished). */
export async function cancelRestDone(): Promise<void> {
  const n = load();
  if (!n) return;
  try {
    await n.cancelScheduledNotificationAsync(REST_ID);
  } catch {
    /* nothing scheduled */
  }
  try {
    await n.dismissNotificationAsync(REST_ID);
  } catch {
    /* not shown */
  }
}

/** Ongoing "workout in progress" entry, visible while the app is closed. */
export async function showWorkoutActive(dayName: string, startedAt: number): Promise<void> {
  const n = load();
  if (!n) return;
  if (!(await ensureReady(n))) return;
  const since = new Date(startedAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  try {
    await n.dismissNotificationAsync(WORKOUT_ID);
  } catch {
    /* not shown */
  }
  try {
    await n.scheduleNotificationAsync({
      identifier: WORKOUT_ID,
      content: {
        title: `${dayName} in progress`,
        body: `Timer running since ${since}. Tap to get back to your sets.`,
        sound: false,
        sticky: true,
        priority: n.AndroidNotificationPriority.LOW,
      },
      // A one second interval is how an "ongoing now" entry gets posted on a
      // named channel. A bare `{ channelId }` object is not a valid trigger.
      trigger: {
        type: n.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 1,
        channelId: WORKOUT_CHANNEL,
      },
    });
  } catch {
    /* notifications unavailable */
  }
}

/** Remove the ongoing workout entry (session saved, reset, or discarded). */
export async function hideWorkoutActive(): Promise<void> {
  const n = load();
  if (!n) return;
  try {
    await n.dismissNotificationAsync(WORKOUT_ID);
  } catch {
    /* not shown */
  }
}
