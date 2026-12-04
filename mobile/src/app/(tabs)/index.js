import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { Image, View } from "react-native";
import { AiError, AiThinking } from "../../components/AiCard";
import { AnnouncementBanner } from "../../components/AnnouncementBanner";
import { PHOTOS } from "../../components/AuthHero";
import { Icon } from "../../components/icons";
import { Lumi } from "../../components/Lumi";
import { NotificationBell } from "../../components/NotificationBell";
import { Arc, Avatar, Bar, Button, Card, CheckBox, Em, ErrorBox, Field, Glass, Icon3D, Loading, PressScale, Rise, Screen, SectionTitle, T, Tap, Wordmark } from "../../components/ui";
import { planDay } from "../../lib/ai";
import { api } from "../../lib/api";
import { useApp, useTheme } from "../../lib/AppContext";
import { useAppConfig } from "../../lib/appConfig";
import { go } from "../../lib/nav";
import { useLoad } from "../../lib/useLoad";
import { alpha } from "../../theme/themes";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
const WHEN = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", anytime: "Anytime" };

export default function Today() {
  const t = useTheme();
  const { profile } = useApp();
  const { config } = useAppConfig();
  const { data, error, loading, reload, setData } = useLoad("/today");
  const [newTask, setNewTask] = useState("");
  const [planOpen, setPlanOpen] = useState(false);

  if (loading && !data) return <Loading />;
  if (!data) return <Screen tabBar><ErrorBox error={error} onRetry={reload} /></Screen>;

  const first = profile?.name?.trim().split(/\s+/)[0];
  const maroon = t.family === "maroon";
  const coachOn = config.features?.assistant !== false;

  async function toggle(task) {
    const done = !task.done_at;
    // Optimistic: tick instantly, roll back if the server says no.
    setData((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === task.id ? { ...x, done_at: done ? new Date().toISOString() : null } : x)), done: d.done + (done ? 1 : -1) }));
    try {
      await api(`/tasks/${task.id}`, { method: "PATCH", body: { done } });
    } finally {
      reload();
    }
  }

  async function addTask() {
    const title = newTask.trim();
    if (!title) return;
    setNewTask("");
    await api("/tasks", { method: "POST", body: { title } }).catch(() => {});
    reload();
  }

  const rec = recommend(data, coachOn);
  const onRec = () => (rec.action === "plan" ? setPlanOpen(true) : go(rec.action));

  return (
    <Screen tabBar background={<View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.bg }} />}>
      <HeroPhoto />

      <Rise style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Wordmark size={14} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <NotificationBell />
          <Tap onPress={() => go("/profile")} accessibilityRole="button" accessibilityLabel="Open your profile" hitSlop={4}>
            <Avatar profile={profile} size={42} />
          </Tap>
        </View>
      </Rise>

      <Rise delay={40} style={{ minHeight: 118, justifyContent: "center", marginTop: 6 }}>
        <T v="h1" style={{ fontSize: 31, lineHeight: 37, maxWidth: 230 }}>
          {greeting()},{"\n"}{first ? (maroon ? <Em>{first}.</Em> : `${first}.`) : maroon ? <Em>friend.</Em> : "friend."}
        </T>
        <T color={t.sub} style={{ marginTop: 8 }}>{maroon ? "A more intentional day starts now." : "A focused day moves you forward."}</T>
        <View pointerEvents="none" style={{ position: "absolute", right: 44, top: 6 }}><Lumi size={46} smile /></View>
      </Rise>

      <AnnouncementBanner />

      <Rise delay={90} style={{ flexDirection: "row", gap: 12 }}>
        <ScoreCard score={data.lifeScore} />
        <StreakCard streak={data.streak} />
      </Rise>

      <Rise delay={140}>
        <Card style={{ gap: 4, paddingBottom: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 4 }}>
            <T v="h2" style={{ fontSize: 18 }}>Today's Agenda</T>
            {data.tasks.length ? <T v="tiny" muted>{data.done} of {data.tasks.length} done</T> : null}
          </View>
          {data.tasks.length ? (
            data.tasks.map((task, i) => <AgendaRow key={task.id} task={task} first={i === 0} onToggle={toggle} />)
          ) : (
            <T v="small" muted style={{ paddingVertical: 6, lineHeight: 20 }}>
              {data.goals.length ? "Nothing planned yet. Add a task, or let Lumi plan your day." : "Set your first goal and Lumi will build your days around it."}
            </T>
          )}
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginTop: 8 }}>
            <Field style={{ flex: 1 }} icon="plus" placeholder="Add a task for today" value={newTask} onChangeText={setNewTask} onSubmitEditing={addTask} returnKeyType="done" accessibilityLabel="Add a task for today" />
            {newTask.trim() ? <Button title="Add" small onPress={addTask} /> : null}
          </View>
        </Card>
      </Rise>

      <Rise delay={190}>
        {planOpen ? <PlanMyDay onClose={() => setPlanOpen(false)} onAdded={reload} /> : <Recommendation rec={rec} onPress={onRec} />}
      </Rise>

      <Rise delay={240}>
        <SectionTitle title="Life Overview" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 }}>
          {[
            ["fitness", "Fitness", "dumbbell", "green", "/fitness", "fitness"],
            ["money", "Finances", "wallet", "amber", "/money", "money"],
            ["goals", "Goals", "target", "blue", "/goals", null],
            ["wellbeing", "Wellbeing", "heart", "pink", "/habits", "habits"]
          ].filter(([, , , , , feature]) => !feature || config.features?.[feature] !== false).map(([k, label, icon, tone, href], i) => (
            <OverviewTile key={k} label={label} icon={icon} tone={tone} value={data.overview?.[k]} delay={320 + i * 70} onPress={() => go(href)} />
          ))}
        </View>
      </Rise>

      <Rise delay={290}>
        <SectionTitle title="Shortcuts" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
          {[
            ["planner", "/planner", "calendar", "violet", "Planner"],
            ["focus", "/focus", "timer", "cyan", "Focus"],
            ["sleep", "/sleep", "moon", "indigo", "Sleep"],
            ["journal", "/journal", "book", "blue", "Journal"],
            ["future_me", "/future", "compass", "cyan", "Future Me"],
            ["decisions", "/decisions", "scale", "slate", "Decide"],
            ["report", "/report", "report", "green", "Report"],
            ["habits", "/habits", "flame", "orange", "Habits"]
          ].filter(([k]) => config.features?.[k] !== false).map(([k, href, icon, tone, label]) => (
            <PressScale key={k} onPress={() => go(href)} accessibilityRole="link" accessibilityLabel={label} style={{ width: "22%", flexGrow: 1 }}>
              <Glass radius={18} style={{ alignItems: "center", gap: 8, paddingVertical: 14 }}>
                <Icon3D name={icon} tone={tone} size={38} />
                <T v="tiny" style={{ fontWeight: "600" }} numberOfLines={1}>{label}</T>
              </Glass>
            </PressScale>
          ))}
        </View>
      </Rise>

      {coachOn && (
        <Rise delay={330}>
          <PressScale onPress={() => go("/assistant")} accessibilityRole="button" accessibilityLabel="Chat with Lumi" to={0.98}
            style={{ marginTop: 6, minHeight: 58, borderRadius: 29, backgroundColor: t.chat, borderWidth: 1, borderColor: alpha(t.onChat, 0.1), flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 10, paddingRight: 7 }}>
            <Lumi size={36} float={false} />
            <T color={alpha(t.onChat, 0.75)} style={{ flex: 1, fontWeight: "500" }}>Chat with Lumi...</T>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.pop, alignItems: "center", justifyContent: "center" }}>
              <Icon name="mic" color={t.onPop} size={19} strokeWidth={2} />
            </View>
          </PressScale>
        </Rise>
      )}
    </Screen>
  );
}

// Brand photo in the top-right corner, fading into the page, with room for Lumi on the peak.
function HeroPhoto() {
  const t = useTheme();
  return (
    <View pointerEvents="none" style={{ position: "absolute", right: -20, top: -70, width: 260, height: 310, overflow: "hidden" }}>
      <Image source={PHOTOS[t.photo] ?? PHOTOS.glacier} resizeMode="cover" style={{ position: "absolute", right: -120, top: t.photo === "maroon" ? -170 : -250, width: 480, height: 760 }} />
      <LinearGradient colors={[t.bg, alpha(t.bg, 0)]} start={{ x: 0, y: 0.5 }} end={{ x: 0.7, y: 0.5 }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
      <LinearGradient colors={[t.bg, alpha(t.bg, 0), alpha(t.bg, 0), t.bg]} locations={[0, 0.28, 0.5, 0.92]} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
    </View>
  );
}

function ScoreCard({ score }) {
  const t = useTheme();
  const shown = useCountUp(score.score);
  const delta = score.delta ?? 0;
  return (
    <Card style={{ flex: 1.25, gap: 6 }}>
      <T v="tiny" color={t.sub}>Life Score</T>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 6 }}>
        <View accessible accessibilityLabel={`Life Score ${score.score} of 1000, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta)} this week`}>
          <T v="score">{shown}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 6 }}>
            {delta > 0 && <Icon name="arrowUp" color={t.ink} size={12} strokeWidth={2.6} />}
            <T v="tiny" color={delta > 0 ? t.ink : t.muted} style={{ fontWeight: "600" }}>
              {delta === 0 ? "Same as last week" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} this week`}
            </T>
          </View>
        </View>
        <Arc width={70} stroke={8} value={score.score / 10} />
      </View>
    </Card>
  );
}

function StreakCard({ streak }) {
  const t = useTheme();
  const count = streak?.count ?? 0;
  const week = streak?.week ?? [];
  return (
    <Card style={{ flex: 1, gap: 6, justifyContent: "space-between" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name="flame" color={t.ink} size={15} strokeWidth={2} />
        </View>
        <T v="tiny" color={t.sub}>Streak</T>
      </View>
      <T v="h2" style={{ fontSize: 22 }} accessibilityLabel={`${count} day streak`}>{count} {count === 1 ? "day" : "days"}</T>
      <View style={{ flexDirection: "row", gap: 4 }} accessible accessibilityLabel={`${week.filter(Boolean).length} of the last 7 days`}>
        {Array.from({ length: 7 }, (_, i) => (
          <Rise key={i} delay={400 + i * 50} distance={4} style={{ flex: 1 }}>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: week[i] ? t.acc : t.track }} />
          </Rise>
        ))}
      </View>
    </Card>
  );
}

function AgendaRow({ task, first, onToggle }) {
  const t = useTheme();
  const done = Boolean(task.done_at);
  return (
    <Tap onPress={() => onToggle(task)} guard={300} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={task.title}
      style={({ pressed }) => ({ minHeight: 50, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.line, opacity: pressed ? 0.75 : 1 })}>
      <CheckBox checked={done} />
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: "500", textDecorationLine: done ? "line-through" : "none" }} color={done ? t.muted : t.text} numberOfLines={1}>{task.title}</T>
        {task.goal_title ? <T v="tiny" muted numberOfLines={1}>{task.goal_title}</T> : null}
      </View>
      {task.due_time ? <T v="tiny" muted>{task.due_time}</T> : null}
    </Tap>
  );
}

// One suggestion from what's on today, in Lumi's voice.
function recommend(data, coachOn) {
  const open = data.tasks.filter((x) => !x.done_at);
  const streak = data.streak?.count ?? 0;
  if (!data.goals.length) return { title: "Start with one goal.", body: "Pick one thing you want this month and Lumi will plan your days around it.", action: "/goal/new" };
  if (!data.tasks.length) return coachOn
    ? { title: "Let's plan your day.", body: "Get 3 to 5 focused tasks based on your goals and how your week is going.", action: "plan" }
    : { title: "Add your first task.", body: "One small step toward a goal is enough to start a streak.", action: "/goals" };
  if (!open.length) return { title: "Everything's done.", body: "Take two minutes to note what went well today.", action: "/journal" };
  if (streak > 0 && data.done === 0) return { title: "Keep the streak going.", body: `Finish "${open[0].title}" to make it ${streak + 1} days in a row.`, action: coachOn ? "plan" : "/goals" };
  return { title: "Keep the momentum going.", body: `Next up: "${open[0].title}". One thing at a time.`, action: coachOn ? "plan" : "/goals" };
}

function Recommendation({ rec, onPress }) {
  const t = useTheme();
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`Lumi recommends: ${rec.title} ${rec.body}`} to={0.98}>
      <LinearGradient colors={[t.recA, t.recB]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 18, flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <T v="tiny" color={alpha(t.onRec, 0.75)}>Lumi recommends</T>
          <T v="h1" color={t.onRec} style={{ fontSize: 21, lineHeight: 27 }}>{rec.title}</T>
          <T v="small" color={alpha(t.onRec, 0.85)} style={{ lineHeight: 19 }}>{rec.body}</T>
        </View>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.pop, alignItems: "center", justifyContent: "center" }}>
          <Icon name="arrowRight" color={t.onPop} size={18} strokeWidth={2.2} />
        </View>
      </LinearGradient>
    </PressScale>
  );
}

function OverviewTile({ label, icon, tone, value, delay, onPress }) {
  const t = useTheme();
  const has = value != null;
  return (
    <PressScale onPress={onPress} accessibilityRole="link" accessibilityLabel={has ? `${label}: ${value} out of 10` : `${label}: not tracked yet`} style={{ width: "48%", flexGrow: 1 }}>
      <Glass radius={20} style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Icon3D name={icon} tone={tone} size={34} />
          {has ? (
            <T v="h3" style={{ fontSize: 16 }}>{value}<T v="tiny" muted>/10</T></T>
          ) : (
            <T v="tiny" color={t.ink} style={{ fontWeight: "600" }}>Start</T>
          )}
        </View>
        <T v="small" style={{ fontWeight: "600" }}>{label}</T>
        <Bar value={has ? value * 10 : 0} height={5} delay={delay} />
      </Glass>
    </PressScale>
  );
}

// AI suggestions for today; the user picks which ones to add.
function PlanMyDay({ onClose, onAdded }) {
  const t = useTheme();
  const [state, setState] = useState({ status: "loading" }); // loading | ready | error
  const [picked, setPicked] = useState({});
  const [adding, setAdding] = useState(false);

  async function run() {
    setState({ status: "loading" });
    try {
      const r = await planDay();
      setState({ status: "ready", ...r });
      setPicked(Object.fromEntries(r.tasks.map((_, i) => [i, true])));
    } catch (error) {
      setState({ status: "error", error });
    }
  }
  useEffect(() => {
    run();
  }, []);

  async function add() {
    setAdding(true);
    const chosen = state.tasks.filter((_, i) => picked[i]);
    for (const task of chosen) {
      await api("/tasks", { method: "POST", body: { title: task.title, ...(task.goal_id ? { goal_id: task.goal_id } : { source: task.source }) } }).catch(() => {});
    }
    setAdding(false);
    onClose();
    onAdded();
  }

  return (
    <Card highlight={t.pbd} style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Lumi size={30} float={false} />
        <T v="h3" style={{ flex: 1 }}>Your plan for today</T>
        {state.status !== "loading" && (
          <Tap onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close plan"><Icon name="x" color={t.muted} size={18} /></Tap>
        )}
      </View>
      {state.status === "loading" && <AiThinking label="Looking at your goals and week…" />}
      {state.status === "error" && <AiError error={state.error} />}
      {state.status === "ready" && (
        <>
          <T v="small" color={t.sub} style={{ lineHeight: 20 }}>{state.summary}</T>
          <View style={{ gap: 8 }}>
            {state.tasks.map((task, i) => {
              const on = Boolean(picked[i]);
              return (
                <Tap key={i} onPress={() => setPicked((p) => ({ ...p, [i]: !on }))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={task.title}
                  style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 12, borderRadius: 16, backgroundColor: on ? t.soft : t.s1, borderWidth: 1, borderColor: on ? t.pbd : t.line }}>
                  <View style={{ marginTop: 1 }}><CheckBox checked={on} size={20} /></View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="small" style={{ fontWeight: "600" }}>{task.title}</T>
                    <T v="tiny" muted style={{ lineHeight: 16 }}>{WHEN[task.time_of_day]} · {task.minutes} min · {task.why}</T>
                  </View>
                </Tap>
              );
            })}
          </View>
        </>
      )}
      {state.status !== "loading" && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button small style={{ flex: 1 }} variant="secondary" title="Try again" icon="refresh" onPress={run} />
          {state.status === "ready" && (
            <Button small style={{ flex: 1.4 }} title={`Add ${Object.values(picked).filter(Boolean).length} to today`} busy={adding} disabled={!Object.values(picked).some(Boolean)} onPress={add} />
          )}
        </View>
      )}
    </Card>
  );
}

function useCountUp(target, ms = 1200) {
  const [v, setV] = useState(0);
  const raf = useRef();
  useEffect(() => {
    const start = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms]);
  return v;
}

