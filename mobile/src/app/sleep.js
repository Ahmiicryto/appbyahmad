import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Icon } from "../components/icons";
import { SoundPicker } from "../components/SoundPicker";
import { Button, Card, ErrorBox, Header, Icon3D, Loading, Rise, Screen, SectionTitle, T, Tap } from "../components/ui";
import { api } from "../lib/api";
import { useTheme } from "../lib/AppContext";
import { confirm } from "../lib/confirm";
import { stopSound } from "../lib/sounds";
import { getItem, setItem } from "../lib/storage";
import { useLoad } from "../lib/useLoad";

const KEY = "sleep_started_at";
const QUALITY = [
  { v: 1, label: "Awful", mood: "stressed" },
  { v: 2, label: "Poor", mood: "sad" },
  { v: 3, label: "Okay", mood: "neutral" },
  { v: 4, label: "Good", mood: "good" },
  { v: 5, label: "Great", mood: "happy" }
];
const clock = (d) => new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dur = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
const buzz = () => Platform.OS !== "web" && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

// Sleep tracker: tap "Going to sleep" at bedtime and "I'm awake" in the morning, then rate the night.
// The start time is kept on the phone, so it works offline overnight.
export default function Sleep() {
  const t = useTheme();
  const { data, error, loading, reload, setData } = useLoad("/sleep");
  const [startedAt, setStartedAt] = useState(null);
  const [pending, setPending] = useState(null); // { start, end } waiting for a rating
  const [manual, setManual] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    getItem(KEY).then((v) => v && setStartedAt(Number(v)));
  }, []);
  useEffect(() => {
    if (!startedAt) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, [startedAt]);

  async function sleepNow() {
    buzz();
    const now = Date.now();
    setStartedAt(now);
    await setItem(KEY, String(now));
  }
  async function wake() {
    buzz();
    stopSound(1500);
    setPending({ start: startedAt, end: Date.now() });
    setStartedAt(null);
    await setItem(KEY, null);
  }
  async function cancel() {
    if (!(await confirm("Cancel tonight's tracking?", "Nothing will be saved.", "Cancel tracking"))) return;
    setStartedAt(null);
    await setItem(KEY, null);
  }

  if (loading && !data) return <Loading />;
  const week = data?.week;
  const max = Math.max(9, ...(week?.days ?? []).map((d) => d.hours ?? 0));

  return (
    <Screen>
      <Header title="Sleep" />
      <ErrorBox error={error} onRetry={reload} />

      <Rise>
        <Card strong style={{ gap: 14, alignItems: "center", paddingVertical: 22 }}>
          <Icon3D name={startedAt ? "moon" : "bed"} tone="indigo" size={56} />
          {startedAt ? (
            <>
              <T v="h2" serif style={{ textAlign: "center" }}>Sleep well</T>
              <T v="small" muted style={{ textAlign: "center" }}>
                Asleep since {clock(startedAt)} · {dur(Date.now() - startedAt)}
              </T>
              <Button title="I'm awake" icon="sunrise" onPress={wake} style={{ alignSelf: "stretch" }} />
              <Tap onPress={cancel} accessibilityRole="button" hitSlop={8}>
                <T v="small" muted style={{ fontWeight: "700" }}>Cancel tracking</T>
              </Tap>
            </>
          ) : (
            <>
              <T v="h2" serif style={{ textAlign: "center" }}>Ready for bed?</T>
              <T v="small" muted style={{ textAlign: "center", maxWidth: 280 }}>
                Tap when you turn the lights off, and again when you wake up. Pick a calming sound below.
              </T>
              <Button title="Going to sleep" icon="moon" onPress={sleepNow} style={{ alignSelf: "stretch" }} />
              <Tap onPress={() => setManual(!manual)} accessibilityRole="button" hitSlop={8}>
                <T v="small" color={t.ink} style={{ fontWeight: "700" }}>{manual ? "Close" : "Add a night by hand"}</T>
              </Tap>
            </>
          )}
        </Card>
      </Rise>

      {manual && !startedAt ? <ManualNight onDone={(night) => { setManual(false); setPending(night); }} /> : null}

      {pending ? (
        <RateNight
          night={pending}
          onCancel={() => setPending(null)}
          onSaved={(r) => {
            setPending(null);
            setData((d) => ({ ...d, logs: [r.log, ...(d?.logs ?? [])], week: r.week }));
          }}
        />
      ) : null}

      {week ? (
        <Rise delay={60}>
          <Card style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <T v="h3">Last 7 nights</T>
              <T v="tiny" muted>{week.nights} logged</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 120 }}>
              {week.days.map((d) => {
                const h = d.hours ?? 0;
                const label = new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
                return (
                  <View key={d.day} style={{ flex: 1, alignItems: "center", gap: 4 }} accessibilityLabel={`${d.day}: ${d.hours ? `${d.hours} hours` : "no data"}`}>
                    <T v="tiny" muted style={{ fontSize: 10 }}>{d.hours ? d.hours : ""}</T>
                    <View style={{ width: "100%", height: Math.max(4, (h / max) * 86), borderRadius: 8, backgroundColor: !d.hours ? t.track : h >= 7 ? t.ink : t.c2 }} />
                    <T v="tiny" muted>{label}</T>
                  </View>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Stat label="Average" value={week.avg_hours != null ? `${week.avg_hours}h` : "–"} />
              <Stat label="Quality" value={week.avg_quality != null ? `${week.avg_quality}/5` : "–"} />
              <Stat label="Bedtime" value={week.bedtime_spread_min != null ? `±${week.bedtime_spread_min}m` : "–"} />
            </View>
            <T v="tiny" muted>
              {week.avg_hours == null
                ? "Log a few nights to see your trends."
                : week.avg_hours < 7
                  ? "You're under the 7–9 hours most adults need. Try going to bed 30 minutes earlier."
                  : week.bedtime_spread_min > 60
                    ? "Good amount of sleep. A steadier bedtime would make it even better."
                    : "Nice. Steady, healthy sleep this week."}
            </T>
          </Card>
        </Rise>
      ) : null}

      <Rise delay={100}>
        <SoundPicker title="Sleep sounds" timer tone="indigo" />
      </Rise>

      {data?.logs?.length ? (
        <>
          <SectionTitle title="Recent nights" />
          {data.logs.slice(0, 10).map((l) => (
            <Card key={l.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
              <Icon name="moon" color={t.ink} size={18} />
              <View style={{ flex: 1 }}>
                <T v="small" style={{ fontWeight: "700" }}>{new Date(`${l.day}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</T>
                <T v="tiny" muted>{clock(l.start_at)} – {clock(l.end_at)}{l.quality ? ` · ${QUALITY[l.quality - 1].label}` : ""}</T>
              </View>
              <T v="h3" color={t.ink}>{dur(new Date(l.end_at) - new Date(l.start_at))}</T>
              <Tap
                onPress={async () => {
                  if (!(await confirm("Delete this night?", "", "Delete"))) return;
                  await api(`/sleep/${l.id}`, { method: "DELETE" }).catch(() => {});
                  reload();
                }}
                accessibilityRole="button"
                accessibilityLabel="Delete night"
                hitSlop={8}
              >
                <Icon name="trash" color={t.muted} size={16} />
              </Tap>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 14, backgroundColor: t.s1 }}>
      <T v="h3">{value}</T>
      <T v="tiny" muted>{label}</T>
    </View>
  );
}

function RateNight({ night, onCancel, onSaved }) {
  const t = useTheme();
  const [quality, setQuality] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api("/sleep", { method: "POST", body: { start_at: new Date(night.start).toISOString(), end_at: new Date(night.end).toISOString(), quality } });
      onSaved(r);
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  }
  return (
    <Rise>
      <Card highlight style={{ gap: 12 }}>
        <T v="h3">Good morning. How did you sleep?</T>
        <T v="small" muted>{clock(night.start)} – {clock(night.end)} · {dur(night.end - night.start)}</T>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {QUALITY.map((q) => (
            <Tap key={q.v} guard={120} onPress={() => setQuality(q.v)} accessibilityRole="radio" accessibilityState={{ checked: quality === q.v }} accessibilityLabel={q.label} style={{ flex: 1 }}>
              <View style={{ alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 14, backgroundColor: quality === q.v ? t.soft : t.s1, borderWidth: 1.5, borderColor: quality === q.v ? t.ink : "transparent" }}>
                <T v="h3" color={quality === q.v ? t.ink : t.muted}>{q.v}</T>
                <T v="tiny" color={quality === q.v ? t.ink : t.muted} style={{ fontWeight: "700" }}>{q.label}</T>
              </View>
            </Tap>
          ))}
        </View>
        {err ? <T v="small" color={t.bad}>{err}</T> : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button style={{ flex: 1 }} small variant="secondary" title="Discard" onPress={onCancel} />
          <Button style={{ flex: 1.4 }} small title="Save night" busy={busy} onPress={save} />
        </View>
      </Card>
    </Rise>
  );
}

// Last night by hand: bedtime and wake-up in 15-minute steps.
function ManualNight({ onDone }) {
  const t = useTheme();
  const base = new Date();
  base.setSeconds(0, 0);
  const [bed, setBed] = useState(() => { const d = new Date(base); d.setDate(d.getDate() - 1); d.setHours(23, 0); return d.getTime(); });
  const [wake, setWake] = useState(() => { const d = new Date(base); d.setHours(7, 0); return Math.min(d.getTime(), Date.now()); });
  const step = (set, v, n) => set(v + n * 15 * 60000);
  const Row = ({ label, value, set }) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <T v="small" style={{ flex: 1, fontWeight: "700" }}>{label}</T>
      <Tap onPress={() => step(set, value, -1)} accessibilityRole="button" accessibilityLabel={`${label} 15 minutes earlier`} hitSlop={6}>
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: t.s2 }}><Icon name="minus" color={t.text} size={16} /></View>
      </Tap>
      <T v="h3" style={{ width: 92, textAlign: "center" }}>{clock(value)}</T>
      <Tap onPress={() => step(set, value, 1)} accessibilityRole="button" accessibilityLabel={`${label} 15 minutes later`} hitSlop={6}>
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: t.s2 }}><Icon name="plus" color={t.text} size={16} /></View>
      </Tap>
    </View>
  );
  return (
    <Rise>
      <Card style={{ gap: 12 }}>
        <T v="h3">Add a night</T>
        <Row label="Went to sleep" value={bed} set={setBed} />
        <Row label="Woke up" value={wake} set={setWake} />
        <T v="tiny" muted>{wake > bed ? dur(wake - bed) : "Wake-up must be after bedtime"}</T>
        <Button small title="Next: rate it" disabled={wake <= bed} onPress={() => onDone({ start: bed, end: wake })} />
      </Card>
    </Rise>
  );
}
