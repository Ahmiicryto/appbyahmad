import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { AiError, AiThinking } from "../components/AiCard";
import { Icon } from "../components/icons";
import { Lumi } from "../components/Lumi";
import { Button, Card, Header, Rise, Screen, Segmented, T, Tap } from "../components/ui";
import { api } from "../lib/api";
import { useTheme } from "../lib/AppContext";
import { go } from "../lib/nav";
import { FONT } from "../theme/fonts";

const HOURS = [0.5, 1, 2, 3, 4];
const SLOT = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", anytime: "Anytime" };
const dayName = (ymd, opts = { weekday: "long" }) => new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, opts);
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);

// Smart planner: tell Lumi what you want to get done this week or month (and what's already fixed), get a plan,
// then add it to your task list in one tap.
export default function Planner() {
  const t = useTheme();
  const [period, setPeriod] = useState("week");
  const [plans, setPlans] = useState({});
  const [editing, setEditing] = useState(false);
  const [goals, setGoals] = useState("");
  const [commitments, setCommitments] = useState("");
  const [hours, setHours] = useState(1);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [open, setOpen] = useState(0);
  const plan = plans[period];

  useEffect(() => {
    let alive = true;
    for (const p of ["week", "month"]) {
      api(`/ai/planner?period=${p}`).then((r) => alive && setPlans((x) => ({ ...x, [p]: r.plan }))).catch(() => {});
    }
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    // Prefill the form from the last plan so a tweak is quick.
    const input = plan?.data?.input;
    setGoals(input?.goals ?? "");
    setCommitments(input?.commitments ?? "");
    setHours(input?.hours_per_day ?? 1);
    setEditing(!plan);
    setOpen(0);
    setNotice(null);
  }, [period, plan === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  async function make() {
    setBusy("make");
    setError(null);
    setNotice(null);
    try {
      const r = await api("/ai/planner", { method: "POST", body: { period, goals: goals.trim(), commitments: commitments.trim(), hours_per_day: hours } });
      setPlans((x) => ({ ...x, [period]: r.plan }));
      setEditing(false);
      setOpen(0);
      if (r.notice) setNotice(r.notice);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }
  async function apply() {
    setBusy("apply");
    setError(null);
    try {
      const r = await api("/ai/planner/apply", { method: "POST", body: { period } });
      setPlans((x) => ({ ...x, [period]: { ...x[period], applied_at: new Date().toISOString() } }));
      setNotice(`Added ${r.added} task${r.added === 1 ? "" : "s"} to your days.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  const input = (props) => (
    <TextInput
      placeholderTextColor={t.muted}
      multiline
      {...props}
      style={{ minHeight: 76, color: t.text, fontSize: 15, lineHeight: 22, fontFamily: FONT.regular, textAlignVertical: "top", padding: 12, borderRadius: 14, backgroundColor: t.s1, borderWidth: 1, borderColor: t.line }}
    />
  );

  return (
    <Screen>
      <Header title="Smart planner" />
      <Segmented label="Plan for" value={period} onChange={setPeriod} options={[{ value: "week", label: "This week" }, { value: "month", label: "This month" }]} />

      {editing ? (
        <Rise>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Lumi size={44} smile />
              <View style={{ flex: 1 }}>
                <T v="h3">What do you want to get done {period === "week" ? "this week" : "this month"}?</T>
                <T v="tiny" muted>One goal per line. Lumi breaks them into steps and spreads them out.</T>
              </View>
            </View>
            {input({ value: goals, onChangeText: setGoals, maxLength: 1500, accessibilityLabel: "Your goals", placeholder: period === "week" ? "Finish the client proposal\nGo to the gym 3 times\nRead 50 pages" : "Launch my portfolio site\nRun a 5k\nSave 300 dollars" })}
            <T v="tiny" muted style={{ fontWeight: "700" }}>Already fixed (optional)</T>
            {input({ value: commitments, onChangeText: setCommitments, maxLength: 1000, accessibilityLabel: "Fixed commitments", placeholder: "Work 9–5 on weekdays, family dinner Sunday" })}
            <T v="tiny" muted style={{ fontWeight: "700" }}>Time you can give each day</T>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {HOURS.map((h) => (
                <Tap key={h} guard={120} onPress={() => setHours(h)} style={{ flex: 1 }} accessibilityRole="radio" accessibilityState={{ checked: hours === h }} accessibilityLabel={`${h} hours a day`}>
                  <View style={{ height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: hours === h ? t.acc : t.s2 }}>
                    <T v="small" color={hours === h ? t.onAcc : t.text} style={{ fontWeight: "700" }}>{h < 1 ? "30m" : `${h}h`}</T>
                  </View>
                </Tap>
              ))}
            </View>
            <AiError error={error} />
            {busy === "make" ? <AiThinking label="Lumi is planning…" /> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {plan ? <Button style={{ flex: 1 }} variant="secondary" title="Cancel" onPress={() => setEditing(false)} /> : null}
              <Button style={{ flex: 1.6 }} title="Make my plan" icon="sparkles" busy={busy === "make"} disabled={goals.trim().length < 3 || Boolean(busy)} onPress={make} />
            </View>
          </Card>
        </Rise>
      ) : null}

      {plan && !editing ? (
        <>
          <Rise>
            <Card highlight style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Icon name="calendar" color={t.ink} size={20} />
                <T v="h3" style={{ flex: 1 }}>{period === "week" ? `Week of ${dayName(plan.start_date, { month: "short", day: "numeric" })}` : `Month from ${dayName(plan.start_date, { month: "short", day: "numeric" })}`}</T>
                <Tap onPress={() => setEditing(true)} accessibilityRole="button" hitSlop={8}>
                  <T v="small" color={t.ink} style={{ fontWeight: "700" }}>Edit</T>
                </Tap>
              </View>
              <T v="small" style={{ lineHeight: 21 }}>{plan.data.summary}</T>
              {plan.applied_at ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Icon name="check" color={t.good} size={16} />
                  <T v="small" color={t.good} style={{ fontWeight: "700", flex: 1 }}>On your task list</T>
                  <Tap onPress={() => go("/")} accessibilityRole="button" hitSlop={8}><T v="small" color={t.ink} style={{ fontWeight: "700" }}>See today</T></Tap>
                </View>
              ) : (
                <Button title="Add plan to my tasks" icon="plus" busy={busy === "apply"} onPress={apply} />
              )}
              {notice ? <T v="tiny" muted>{notice}</T> : null}
              <AiError error={error} />
            </Card>
          </Rise>

          {period === "week"
            ? plan.data.days.map((d, i) => (
                <Rise key={d.date} delay={Math.min(i, 6) * 30}>
                  <Section
                    open={open === i}
                    onToggle={() => setOpen(open === i ? -1 : i)}
                    title={dayName(d.date)}
                    sub={d.focus}
                    count={d.tasks.length}
                    minutes={d.tasks.reduce((s, x) => s + x.minutes, 0)}
                  >
                    {d.tasks.map((x, j) => <TaskLine key={j} title={x.title} meta={`${SLOT[x.time_of_day] ?? "Anytime"} · ${mins(x.minutes)}`} />)}
                  </Section>
                </Rise>
              ))
            : plan.data.weeks.map((w, i) => (
                <Rise key={w.week} delay={i * 40}>
                  <Section
                    open={open === i}
                    onToggle={() => setOpen(open === i ? -1 : i)}
                    title={`Week ${w.week}`}
                    sub={w.focus}
                    count={w.tasks.length}
                    minutes={w.tasks.reduce((s, x) => s + x.minutes, 0)}
                  >
                    {[...w.tasks].sort((a, b) => a.day - b.day).map((x, j) => {
                      const d = new Date(`${w.start_date}T12:00:00`);
                      d.setDate(d.getDate() + x.day - 1);
                      return <TaskLine key={j} title={x.title} meta={`${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })} · ${mins(x.minutes)}`} />;
                    })}
                  </Section>
                </Rise>
              ))}
        </>
      ) : null}
    </Screen>
  );
}

function Section({ open, onToggle, title, sub, count, minutes, children }) {
  const t = useTheme();
  return (
    <Card style={{ gap: 10, paddingVertical: 14 }}>
      <Tap onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="small" style={{ fontWeight: "800" }}>{title}</T>
          <T v="tiny" muted numberOfLines={1}>{sub}</T>
        </View>
        <T v="tiny" muted>{count} task{count === 1 ? "" : "s"} · {mins(minutes)}</T>
        <Icon name={open ? "minus" : "plus"} color={t.muted} size={16} />
      </Tap>
      {open ? <View style={{ gap: 8 }}>{children}</View> : null}
    </Card>
  );
}

function TaskLine({ title, meta }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.ink }} />
      <T v="small" style={{ flex: 1, fontWeight: "600" }}>{title}</T>
      <T v="tiny" muted>{meta}</T>
    </View>
  );
}
