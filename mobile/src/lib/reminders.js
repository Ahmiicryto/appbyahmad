import { Platform } from "react-native";

// Habit reminders are local notifications scheduled on the phone (they work offline and without push setup).
// Every sync cancels the old habit reminders and schedules one weekly notification per due day.
let N = null;
function load() {
  if (Platform.OS === "web") return null;
  if (N) return N;
  try {
    N = require("expo-notifications");
  } catch {
    N = null;
  }
  return N;
}

async function allowed(N, ask) {
  const { status } = await N.getPermissionsAsync();
  if (status === "granted") return true;
  if (!ask) return false;
  return (await N.requestPermissionsAsync()).status === "granted";
}

// Returns false when reminders can't be scheduled (web, or permission denied).
export async function syncHabitReminders(habits, { ask = false } = {}) {
  try {
    const Notif = load();
    if (!Notif) return false;
    const wanted = habits.filter((h) => h.reminder_time);
    if (!(await allowed(Notif, ask && wanted.length > 0))) return false;
    if (Platform.OS === "android") {
      await Notif.setNotificationChannelAsync("habits", { name: "Habit reminders", importance: Notif.AndroidImportance.HIGH });
    }
    const scheduled = await Notif.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled.filter((n) => n.content?.data?.kind === "habit").map((n) => Notif.cancelScheduledNotificationAsync(n.identifier))
    );
    for (const h of wanted) {
      const [hour, minute] = h.reminder_time.split(":").map(Number);
      for (const day of h.days ?? [0, 1, 2, 3, 4, 5, 6]) {
        await Notif.scheduleNotificationAsync({
          content: { title: h.title, body: h.streak ? `Keep your ${h.streak}-day streak going.` : "A small step today counts.", data: { kind: "habit", url: "/habits" } },
          // Expo weekdays are 1 = Sunday … 7 = Saturday; ours are 0 = Sunday … 6 = Saturday.
          trigger: { type: Notif.SchedulableTriggerInputTypes.WEEKLY, weekday: day + 1, hour, minute, channelId: "habits" }
        });
      }
    }
    return true;
  } catch {
    return false;
  }
}
