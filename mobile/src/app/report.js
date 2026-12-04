import { useState } from "react";
import { View } from "react-native";
import { AiCard, AiError, AiThinking } from "../components/AiCard";
import { Icon } from "../components/icons";
import { Button, Card, ErrorBox, Header, Icon3D, Loading, Rise, Screen, SectionTitle, T } from "../components/ui";
import { makeWeeklyReview } from "../lib/ai";
import { useTheme } from "../lib/AppContext";
import { useLoad } from "../lib/useLoad";

const range = (from, to) => {
  const f = new Date(`${from}T12:00:00`);
  const t = new Date(`${to}T12:00:00`);
  const opts = { month: "short", day: "numeric" };
  return `${f.toLocaleDateString(undefined, opts)} – ${t.toLocaleDateString(undefined, opts)}`;
};

// Weekly AI report: this week's numbers across the app and Lumi's review. Also arrives as a notification on Sunday evening.
export default function Report() {
  const t = useTheme();
  const { data, error, loading, reload, setData } = useLoad("/ai/weekly-review");
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState(null);

  async function generate() {
    setBusy(true);
    setAiError(null);
    try {
      const r = await makeWeeklyReview();
      setData((d) => ({ ...d, review: r.review, stats: r.stats }));
    } catch (err) {
      setAiError(err);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading />;
  const s = data?.stats;
  const r = data?.review;
  const tiles = s
    ? [
        { icon: "check", tone: "green", value: `${s.tasks_done}/${s.tasks_total}`, label: "Tasks done" },
        { icon: "dumbbell", tone: "orange", value: s.workouts, label: s.workout_minutes ? `Workouts · ${s.workout_minutes} min` : "Workouts" },
        { icon: "timer", tone: "indigo", value: `${s.focus_minutes}m`, label: "Focus time" },
        { icon: "moon", tone: "blue", value: s.sleep_avg_hours != null ? `${s.sleep_avg_hours}h` : "–", label: "Avg sleep" },
        { icon: "flame", tone: "amber", value: s.habits_rate != null ? `${s.habits_rate}%` : "–", label: "Habits kept" },
        { icon: "book", tone: "pink", value: s.journal_entries, label: "Journal entries" }
      ]
    : [];

  return (
    <Screen>
      <Header title="Weekly report" />
      <ErrorBox error={error} onRetry={reload} />
      {s ? (
        <Rise>
          <Card strong style={{ gap: 6 }}>
            <T v="tiny" muted style={{ fontWeight: "700" }}>This week · {range(s.from, s.to)}</T>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
              <T v="score" style={{ fontSize: 44 }}>{s.life_score}</T>
              <T v="small" muted style={{ paddingBottom: 8 }}>Life Score</T>
              <View style={{ flex: 1 }} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingBottom: 8 }}>
                <Icon name={s.life_score_delta >= 0 ? "arrowUp" : "trend"} color={s.life_score_delta >= 0 ? t.good : t.bad} size={14} />
                <T v="small" color={s.life_score_delta >= 0 ? t.good : t.bad} style={{ fontWeight: "800" }}>
                  {s.life_score_delta >= 0 ? "+" : ""}{s.life_score_delta} vs last week
                </T>
              </View>
            </View>
            {s.best_habit ? (
              <T v="small" muted>Best streak: <T v="small" style={{ fontWeight: "800" }} color={t.c2}>{s.best_habit.streak} days</T> on {s.best_habit.name}</T>
            ) : null}
          </Card>
        </Rise>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {tiles.map((x, i) => (
          <Rise key={x.label} delay={40 + i * 30} style={{ width: "48%", flexGrow: 1 }}>
            <Card style={{ gap: 8, paddingVertical: 14 }}>
              <Icon3D name={x.icon} tone={x.tone} size={32} />
              <T v="h2">{x.value}</T>
              <T v="tiny" muted>{x.label}</T>
            </Card>
          </Rise>
        ))}
      </View>

      <Rise delay={240}>
        <AiCard title="Lumi's review">
          {busy ? <AiThinking label="Reviewing your week…" /> : null}
          <AiError error={aiError} />
          {r && !busy ? (
            <View style={{ gap: 12 }}>
              <T style={{ fontWeight: "700", lineHeight: 22 }}>{r.headline}</T>
              <Block title="What you got done" icon="check" items={r.wins} color={t.good} />
              <Block title="Patterns" icon="trend" items={r.patterns} color={t.c2} />
              <Block title="Focus next week" icon="target" items={r.next_week} color={t.ink} />
              <T v="tiny" muted>Written {new Date(r.created_at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</T>
              <Button small variant="secondary" icon="refresh" title="Update with latest" onPress={generate} />
            </View>
          ) : null}
          {!r && !busy ? (
            <>
              <T v="small" muted style={{ lineHeight: 19 }}>Lumi reads your week (tasks, workouts, habits, sleep, focus and moods) and tells you what went well and what to focus on next. It also arrives on Sunday evening.</T>
              <Button small title="Write my report" icon="sparkles" onPress={generate} />
            </>
          ) : null}
        </AiCard>
      </Rise>

      {data?.history?.length ? (
        <>
          <SectionTitle title="Earlier weeks" />
          {data.history.map((h) => (
            <Card key={h.week_start} style={{ gap: 4, paddingVertical: 12 }}>
              <T v="tiny" muted style={{ fontWeight: "700" }}>Week of {new Date(`${h.week_start}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</T>
              <T v="small" style={{ lineHeight: 20 }}>{h.headline}</T>
              {h.stats ? (
                <T v="tiny" muted>
                  {h.stats.tasks_done} tasks · {h.stats.workouts} workouts · {h.stats.focus_minutes}m focus{h.stats.sleep_avg_hours != null ? ` · ${h.stats.sleep_avg_hours}h sleep` : ""}
                </T>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function Block({ title, icon, items, color }) {
  const t = useTheme();
  if (!items?.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name={icon} color={color} size={14} strokeWidth={2.2} />
        <T v="tiny" color={t.sub} style={{ fontWeight: "700" }}>{title}</T>
      </View>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          <T v="small" muted>•</T>
          <T v="small" style={{ flex: 1, lineHeight: 20 }}>{x}</T>
        </View>
      ))}
    </View>
  );
}
