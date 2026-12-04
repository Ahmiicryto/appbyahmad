import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Modal, Platform, ScrollView, View } from "react-native";
import { Icon } from "../components/icons";
import { Button, Card, Chip, ErrorBox, Field, Header, Icon3D, IconButton, Loading, Ring, Rise, Screen, Segmented, T, TONES, Tap, Toggle } from "../components/ui";
import { api } from "../lib/api";
import { useTheme } from "../lib/AppContext";
import { confirm } from "../lib/confirm";
import { syncHabitReminders } from "../lib/reminders";
import { useLoad } from "../lib/useLoad";

const ICONS = ["check", "book", "dumbbell", "water", "heart", "leaf", "moon", "sun", "wallet", "target", "sparkles", "clock", "phone", "chat", "flame"];
const TONE_KEYS = ["violet", "blue", "green", "amber", "pink", "indigo", "lime", "cyan", "orange", "red"];
const SUGGESTIONS = [
  { title: "Drink 8 glasses of water", icon: "water", tone: "cyan" },
  { title: "Read 10 pages", icon: "book", tone: "blue" },
  { title: "Walk 7,000 steps", icon: "dumbbell", tone: "green" },
  { title: "Meditate 5 minutes", icon: "moon", tone: "indigo" },
  { title: "No phone after 10 PM", icon: "phone", tone: "pink" },
  { title: "Save something today", icon: "wallet", tone: "amber" }
];
// Shown Monday first; values are 0 = Sunday … 6 = Saturday (same as the server).
const WEEK = [{ v: 1, s: "M", l: "Monday" }, { v: 2, s: "T", l: "Tuesday" }, { v: 3, s: "W", l: "Wednesday" }, { v: 4, s: "T", l: "Thursday" }, { v: 5, s: "F", l: "Friday" }, { v: 6, s: "S", l: "Saturday" }, { v: 0, s: "S", l: "Sunday" }];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TIMES = ["07:00", "09:00", "13:00", "18:00", "21:00"];
const fmtTime = (hm) => {
  const [h, m] = hm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const daysLabel = (days = []) => {
  if (days.length === 7) return "Every day";
  const key = [...days].sort().join("");
  if (key === "12345") return "Weekdays";
  if (key === "06") return "Weekends";
  return WEEK.filter((d) => days.includes(d.v)).map((d) => SHORT[d.v]).join(", ");
};

export default function Habits() {
  const t = useTheme();
  const { data, error, loading, reload, setData } = useLoad("/habits");
  const [sheet, setSheet] = useState(null); // null | { mode: "new" | "edit", habit? }
  const [view, setView] = useState("today");
  useEffect(() => {
    if (data?.habits) syncHabitReminders(data.habits);
  }, [data?.habits]);

  if (loading && !data) return <Loading />;
  const habits = data?.habits ?? [];
  const due = habits.filter((h) => h.due_today);
  const doneCount = due.filter((h) => h.done_today).length;
  const best = habits.reduce((m, h) => Math.max(m, h.streak), 0);

  async function toggle(h) {
    const done = !h.done_today;
    if (Platform.OS !== "web") Haptics.impactAsync(done ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    // Optimistic update; the server response (idempotent) is the source of truth.
    setData((d) => ({ ...d, habits: d.habits.map((x) => (x.id === h.id ? { ...x, done_today: done, streak: x.streak + (done ? 1 : x.done_today ? -1 : 0) } : x)) }));
    try {
      const r = await api(`/habits/${h.id}/check`, { method: "POST", body: { done } });
      setData(() => r);
    } catch {
      reload();
    }
  }

  return (
    <Screen>
      <Header title="Habits" right={<IconButton label="New habit" onPress={() => setSheet({ mode: "new" })}><Icon name="plus" color={t.text} size={18} /></IconButton>} />
      <ErrorBox error={error} onRetry={reload} />

      {habits.length > 0 && (
        <Rise>
          <Card style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Ring size={64} stroke={7} value={due.length ? (doneCount / due.length) * 100 : 100} color={t.ink} label={`${doneCount} of ${due.length} done today`}>
                <T v="small" style={{ fontWeight: "800" }}>{doneCount}/{due.length}</T>
              </Ring>
              <View style={{ flex: 1, gap: 2 }}>
                <T v="h3">{!due.length ? "Rest day" : doneCount === due.length ? "All done today" : `${due.length - doneCount} left today`}</T>
                <T v="tiny" muted>Tap the circle to check a habit off.</T>
              </View>
              <View style={{ alignItems: "center" }}>
                <Icon name="flame" color={best ? t.c2 : t.muted} size={22} />
                <T v="small" style={{ fontWeight: "800" }}>{best}</T>
                <T v="tiny" muted>best</T>
              </View>
            </View>
            <Segmented label="View" value={view} onChange={setView} options={[{ value: "today", label: "Today" }, { value: "week", label: "This week" }]} />
          </Card>
        </Rise>
      )}

      {view === "week" && habits.length > 0 ? <WeekGrid habits={habits} /> : null}

      {view === "today" && habits.map((h, i) => (
        <Rise key={h.id} delay={Math.min(i, 8) * 30}>
          <HabitRow habit={h} onToggle={() => toggle(h)} onEdit={() => setSheet({ mode: "edit", habit: h })} />
        </Rise>
      ))}

      {!habits.length && !error && (
        <Rise>
          <Card style={{ gap: 10 }}>
            <T v="h3">Build habits that stick</T>
            <T v="small" muted>Pick one to start. Small daily wins add up.</T>
            {SUGGESTIONS.map((s) => (
              <Tap key={s.title} onPress={() => api("/habits", { method: "POST", body: s }).then((r) => setData(() => r)).catch(reload)} accessibilityRole="button">
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
                  <Icon3D name={s.icon} tone={s.tone} size={32} />
                  <T v="small" style={{ flex: 1, fontWeight: "600" }}>{s.title}</T>
                  <Icon name="plus" color={t.ink} size={16} />
                </View>
              </Tap>
            ))}
            <Button small variant="secondary" icon="pencil" title="Create my own" onPress={() => setSheet({ mode: "new" })} />
          </Card>
        </Rise>
      )}

      <HabitSheet sheet={sheet} onClose={() => setSheet(null)} onSaved={(r) => { setData(() => r); setSheet(null); }} />
    </Screen>
  );
}

function HabitRow({ habit: h, onToggle, onEdit }) {
  const t = useTheme();
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
      <Tap onPress={onEdit} onLongPress={onEdit} accessibilityRole="button" accessibilityLabel={`Edit ${h.title}`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon3D name={h.icon} tone={h.tone} size={40} />
        <View style={{ flex: 1, gap: 5 }}>
          <T v="small" style={{ fontWeight: "700" }} numberOfLines={1}>{h.title}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="flame" color={h.streak ? t.c2 : t.muted} size={13} />
            <T v="tiny" style={{ fontWeight: "700" }} color={h.streak ? t.c2 : t.muted}>{h.streak} day{h.streak === 1 ? "" : "s"}</T>
            <T v="tiny" muted numberOfLines={1} style={{ flex: 1 }}>
              · {daysLabel(h.days)}{h.reminder_time ? ` · ${fmtTime(h.reminder_time)}` : ""}
            </T>
          </View>
        </View>
      </Tap>
      {h.due_today || h.done_today ? (
        <Tap guard={350} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: h.done_today }} accessibilityLabel={h.title} hitSlop={8}>
          <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: h.done_today ? TONES[h.tone]?.[1] ?? t.acc : "transparent", borderWidth: 2, borderColor: h.done_today ? "transparent" : t.muted }}>
            {h.done_today ? <Icon name="check" color={t.dark ? "#0D1B26" : "#FFFFFF"} size={20} strokeWidth={2.8} /> : null}
          </View>
        </Tap>
      ) : (
        <T v="tiny" muted style={{ width: 42, textAlign: "center" }}>Rest</T>
      )}
    </Card>
  );
}

// Last 7 days for every habit: filled = done, outlined = missed, faint dot = not due.
function WeekGrid({ habits }) {
  const t = useTheme();
  const today = new Date();
  const labels = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (6 - i));
    return SHORT[d.getDay()].slice(0, 1);
  });
  return (
    <Rise>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }} />
          {labels.map((l, i) => (
            <T key={i} v="tiny" muted style={{ width: 26, textAlign: "center", fontWeight: i === 6 ? "800" : "500" }}>{l}</T>
          ))}
          <T v="tiny" muted style={{ width: 40, textAlign: "right" }}>7 days</T>
        </View>
        {habits.map((h) => (
          <View key={h.id} style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 6 }}>
              <Icon name={h.icon} color={TONES[h.tone]?.[1] ?? t.ink} size={16} />
              <T v="tiny" numberOfLines={1} style={{ flex: 1, fontWeight: "600" }}>{h.title}</T>
            </View>
            {h.last7.map((on, i) => {
              const done = on || (i === 6 && h.done_today);
              const color = TONES[h.tone]?.[1] ?? t.acc;
              return (
                <View key={i} style={{ width: 26, alignItems: "center" }} accessibilityLabel={`${labels[i]}: ${done ? "done" : on === null ? "not due" : "missed"}`}>
                  {on === null && !done ? (
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.track }} />
                  ) : (
                    <View style={{ width: 18, height: 18, borderRadius: 6, backgroundColor: done ? color : "transparent", borderWidth: done ? 0 : 1.5, borderColor: t.hi }} />
                  )}
                </View>
              );
            })}
            <T v="tiny" style={{ width: 40, textAlign: "right", fontWeight: "700" }} color={t.ink}>{h.rate7}%</T>
          </View>
        ))}
      </Card>
    </Rise>
  );
}

function HabitSheet({ sheet, onClose, onSaved }) {
  const t = useTheme();
  const editing = sheet?.mode === "edit";
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("check");
  const [tone, setTone] = useState("violet");
  const [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [remind, setRemind] = useState(false);
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const [lastKey, setLastKey] = useState(null);
  const key = sheet ? `${sheet.mode}-${sheet.habit?.id ?? "new"}` : null;
  if (key && key !== lastKey) {
    setLastKey(key);
    setTitle(sheet.habit?.title ?? "");
    setIcon(sheet.habit?.icon ?? "check");
    setTone(sheet.habit?.tone ?? "violet");
    setDays(sheet.habit?.days ?? [0, 1, 2, 3, 4, 5, 6]);
    setRemind(Boolean(sheet.habit?.reminder_time));
    setTime(sheet.habit?.reminder_time ?? "09:00");
    setNote(null);
    setError(null);
  }

  async function save() {
    setError(null);
    try {
      if (remind && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return setError("Use a time like 07:30.");
      const body = { title: title.trim(), icon, tone, days, reminder_time: remind ? time : null };
      const r = editing ? await api(`/habits/${sheet.habit.id}`, { method: "PATCH", body }) : await api("/habits", { method: "POST", body });
      if (remind && Platform.OS !== "web") {
        const ok = await syncHabitReminders(r.habits, { ask: true });
        if (!ok) setNote("Reminders are off. Allow notifications for Elauxi in your phone settings.");
      }
      onSaved(r);
    } catch (err) {
      setError(err.fields?.title?.[0] || err.fields?.days?.[0] || err.message);
    }
  }
  async function archive() {
    if (!(await confirm("Remove this habit?", "Its history will be deleted.", "Remove"))) return;
    try {
      onSaved(await api(`/habits/${sheet.habit.id}`, { method: "DELETE" }));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal visible={Boolean(sheet)} transparent animationType="slide" onRequestClose={onClose}>
      <Tap guard={0} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ position: "absolute", left: 10, right: 10, bottom: 18, borderRadius: 24, padding: 16, gap: 12, backgroundColor: t.solid, borderWidth: 1, borderColor: t.line }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Icon3D name={icon} tone={tone} size={46} />
          <T v="h2" style={{ flex: 1 }}>{editing ? "Edit habit" : "New habit"}</T>
        </View>
        <Field placeholder="e.g. Read 10 pages" value={title} onChangeText={setTitle} maxLength={60} autoFocus={!editing} accessibilityLabel="Habit name" error={error} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ICONS.map((i) => (
            <Tap key={i} guard={150} onPress={() => setIcon(i)} accessibilityRole="radio" accessibilityState={{ checked: icon === i }} accessibilityLabel={i}>
              <View style={{ width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: icon === i ? t.soft : t.s2, borderWidth: 1.5, borderColor: icon === i ? t.ink : "transparent" }}>
                <Icon name={i} color={icon === i ? t.ink : t.muted} size={20} />
              </View>
            </Tap>
          ))}
        </ScrollView>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {TONE_KEYS.map((k) => (
            <Tap key={k} guard={150} onPress={() => setTone(k)} accessibilityRole="radio" accessibilityState={{ checked: tone === k }} accessibilityLabel={k}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: TONES[k][1], borderWidth: tone === k ? 3 : 0, borderColor: t.text }} />
            </Tap>
          ))}
        </View>
        <View style={{ gap: 8 }}>
          <T v="tiny" muted style={{ fontWeight: "700" }}>Repeat · {daysLabel(days)}</T>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {WEEK.map((d) => {
              const on = days.includes(d.v);
              return (
                <Tap key={d.v} guard={120} onPress={() => setDays(on ? (days.length > 1 ? days.filter((x) => x !== d.v) : days) : [...days, d.v].sort())} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={d.l}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.acc : t.s2, borderWidth: 1, borderColor: on ? t.acc : t.line }}>
                    <T v="small" style={{ fontWeight: "800" }} color={on ? t.onAcc : t.sub}>{d.s}</T>
                  </View>
                </Tap>
              );
            })}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name="bell" color={t.ink} size={18} />
            <T v="small" style={{ flex: 1, fontWeight: "700" }}>Remind me</T>
            <Toggle value={remind} onChange={setRemind} label="Remind me" />
          </View>
          {remind ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {TIMES.map((x) => <Chip key={x} label={fmtTime(x)} selected={time === x} onPress={() => setTime(x)} />)}
              </ScrollView>
              <Field icon="clock" placeholder="HH:MM (24-hour)" value={time} onChangeText={(v) => setTime(v.replace(/[^0-9:]/g, "").slice(0, 5))} keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel="Reminder time, 24-hour" />
              {Platform.OS === "web" ? <T v="tiny" muted>Reminders arrive on the phone app.</T> : null}
            </>
          ) : null}
          {note ? <T v="tiny" color={t.bad}>{note}</T> : null}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {editing ? <Button style={{ flex: 1 }} small variant="danger" icon="trash" title="Remove" onPress={archive} /> : null}
          <Button style={{ flex: 1.4 }} small title={editing ? "Save" : "Add habit"} disabled={!title.trim()} onPress={save} />
        </View>
      </View>
    </Modal>
  );
}
