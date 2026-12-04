import { FONT } from "../theme/fonts";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { AiCard, AiError, AiThinking } from "../components/AiCard";
import { Icon, MoodFace } from "../components/icons";
import { Button, Card, Chevron, ErrorBox, Field, Glass, Header, Rise, Screen, SectionTitle, T, Tap } from "../components/ui";
import { reflectOn } from "../lib/ai";
import { api } from "../lib/api";
import { useTheme } from "../lib/AppContext";
import { useAppConfig } from "../lib/appConfig";
import { confirm } from "../lib/confirm";
import { useLoad } from "../lib/useLoad";

const MOODS = [
  { key: "happy", label: "Great" },
  { key: "good", label: "Good" },
  { key: "neutral", label: "Okay" },
  { key: "sad", label: "Low" },
  { key: "stressed", label: "Stressed" }
];
const moodLabel = (k) => MOODS.find((m) => m.key === k)?.label;

export default function Journal() {
  const t = useTheme();
  const { config } = useAppConfig();
  const [mood, setMood] = useState(null);
  const [body, setBody] = useState("");
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const { data, error, reload, setData } = useLoad(`/journal${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  const aiOn = config.features?.assistant !== false;

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      await api("/journal", { method: "POST", body: { body, ...(mood ? { mood } : {}) } });
      setBody("");
      setMood(null);
      reload();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(entry) {
    if (!(await confirm("Delete this entry?", "It will be permanently deleted. This can't be undone.", "Delete entry"))) return;
    await api(`/journal/${entry.id}`, { method: "DELETE" }).catch(() => {});
    reload();
  }

  const setReflection = (id, reflection) =>
    setData((d) => ({ ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, reflection } : e)) }));

  return (
    <Screen>
      <Header title="Journal" />
      <Rise><T v="h3" style={{ fontSize: 18 }}>How are you feeling today?</T></Rise>

      <Rise delay={50} style={{ flexDirection: "row", gap: 6 }} accessibilityRole="radiogroup">
        {MOODS.map((m) => {
          const sel = mood === m.key;
          return (
            <Tap key={m.key} onPress={() => setMood(sel ? null : m.key)} accessibilityRole="radio" accessibilityState={{ checked: sel }} accessibilityLabel={m.label} style={{ flex: 1 }}>
              <Glass radius={16} border={sel ? t.ink : undefined} style={{ alignItems: "center", gap: 6, paddingVertical: 12, borderWidth: sel ? 1.5 : 1, backgroundColor: sel ? t.soft : t.s1 }}>
                <MoodFace mood={m.key} color={sel ? t.ink : t.muted} size={26} />
                <T v="tiny" color={sel ? t.ink : t.muted} style={{ fontWeight: "700" }}>{m.label}</T>
              </Glass>
            </Tap>
          );
        })}
      </Rise>

      <Rise delay={100}>
        <Card>
          <T v="small" muted style={{ fontWeight: "700" }}>Today's entry</T>
          <TextInput
            value={body}
            onChangeText={setBody}
            multiline
            placeholder="Write freely. Only you can see this."
            placeholderTextColor={t.muted}
            accessibilityLabel="Today's entry"
            style={{ minHeight: 120, color: t.text, fontSize: 16, lineHeight: 24, fontFamily: FONT.regular, textAlignVertical: "top" }}
          />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
              <Icon name="lock" color={t.muted} size={13} />
              <T v="small" muted>Private · encrypted</T>
            </View>
            <Button title="Save entry" small onPress={save} busy={saving} disabled={!body.trim()} />
          </View>
          {saveError ? <T color={t.bad}>{saveError}</T> : null}
        </Card>
      </Rise>

      <SectionTitle title="Past entries" />
      <Field icon="search" placeholder="Search your entries" value={q} onChangeText={setQ} autoCapitalize="none" accessibilityLabel="Search your entries" />
      <ErrorBox error={error} onRetry={reload} />
      {data?.entries.length === 0 && <T muted>{q ? "No entries match that search." : "Your entries will show up here."}</T>}
      {data?.entries.map((e, i) => (
        <Rise key={e.id} delay={Math.min(i, 6) * 30}>
          <Entry entry={e} aiOn={aiOn} onRemove={() => remove(e)} onReflection={(r) => setReflection(e.id, r)} onSaved={(entry) => setData((d) => ({ ...d, entries: d.entries.map((x) => (x.id === entry.id ? entry : x)) }))} />
        </Rise>
      ))}
    </Screen>
  );
}

const hoursLeft = (until) => Math.max(0, Math.ceil((new Date(until) - Date.now()) / 3600000));

// Collapsed to a short preview; tap to open the full entry. Entries can be edited for 24 hours.
function Entry({ entry: e, aiOn, onRemove, onReflection, onSaved }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(e.body);
  const [mood, setMood] = useState(e.mood);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const editable = e.editable && new Date(e.editable_until) > new Date();

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api(`/journal/${e.id}`, { method: "PATCH", body: { body: draft, mood } });
      onSaved(r.entry);
      setEditing(false);
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  }

  const date = new Date(e.created_at);
  return (
    <Card style={{ gap: 10 }}>
      <Tap onPress={() => !editing && setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Entry from ${date.toDateString()}`} style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {e.mood ? <MoodFace mood={e.mood} color={t.ink} size={18} /> : <Icon name="book" color={t.muted} size={16} />}
          <T v="small" muted style={{ fontWeight: "700", flex: 1 }}>
            {date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · {date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
            {e.mood ? ` · ${moodLabel(e.mood)}` : ""}
            {e.updated_at ? " · edited" : ""}
          </T>
          <Chevron dir={open ? "up" : "down"} color={t.muted} size={16} />
        </View>
        {!editing ? <T style={{ lineHeight: 23 }} numberOfLines={open ? undefined : 2}>{e.body}</T> : null}
      </Tap>

      {editing ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {MOODS.map((m) => (
              <Tap key={m.key} guard={120} onPress={() => setMood(mood === m.key ? null : m.key)} accessibilityRole="radio" accessibilityState={{ checked: mood === m.key }} accessibilityLabel={m.label} style={{ flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 12, backgroundColor: mood === m.key ? t.soft : "transparent" }}>
                <MoodFace mood={m.key} color={mood === m.key ? t.ink : t.muted} size={22} />
              </Tap>
            ))}
          </View>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            autoFocus
            accessibilityLabel="Edit entry"
            style={{ minHeight: 120, color: t.text, fontSize: 16, lineHeight: 24, fontFamily: FONT.regular, textAlignVertical: "top", padding: 12, borderRadius: 14, backgroundColor: t.s1, borderWidth: 1, borderColor: t.line }}
          />
          {err ? <T v="small" color={t.bad}>{err}</T> : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} small variant="secondary" title="Cancel" onPress={() => { setEditing(false); setDraft(e.body); setMood(e.mood); }} />
            <Button style={{ flex: 1.4 }} small title="Save changes" busy={busy} disabled={!draft.trim()} onPress={save} />
          </View>
        </View>
      ) : open ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            {editable ? (
              <Tap onPress={() => { setDraft(e.body); setMood(e.mood); setEditing(true); }} accessibilityRole="button" hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="pencil" color={t.ink} size={15} />
                <T v="small" color={t.ink} style={{ fontWeight: "700" }}>Edit</T>
              </Tap>
            ) : null}
            <T v="tiny" muted style={{ flex: 1 }}>{editable ? `You can edit for ${hoursLeft(e.editable_until)} more hour${hoursLeft(e.editable_until) === 1 ? "" : "s"}` : "Locked after 24 hours"}</T>
            <Tap onPress={onRemove} accessibilityRole="button" accessibilityLabel="Delete entry" hitSlop={8}>
              <Icon name="trash" color={t.muted} size={17} />
            </Tap>
          </View>
          {aiOn && <Reflection entry={e} onDone={onReflection} />}
        </View>
      ) : null}
    </Card>
  );
}

function Reflection({ entry, onDone }) {
  const t = useTheme();
  const [state, setState] = useState({ status: "idle" });

  async function run() {
    setState({ status: "loading" });
    try {
      const r = await reflectOn(entry.id);
      onDone({ reflection: r.reflection, themes: r.themes, suggestion: r.suggestion });
      setState({ status: "idle" });
    } catch (error) {
      setState({ status: "error", error });
    }
  }

  const r = entry.reflection;
  if (r) {
    return (
      <AiCard title="Coach reflection" style={{ marginTop: 2 }}>
        <T v="small" style={{ lineHeight: 20 }}>{r.reflection}</T>
        {r.themes?.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {r.themes.map((th) => (
              <View key={th} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: t.soft }}>
                <T v="tiny" color={t.ink}>{th}</T>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <Icon name="sunrise" color={t.ink} size={16} />
          <T v="small" style={{ flex: 1, lineHeight: 20, fontWeight: "600" }}>{r.suggestion}</T>
        </View>
      </AiCard>
    );
  }
  if (state.status === "loading") return <AiThinking label="Reading your entry…" />;
  if (state.status === "error") return <AiError error={state.error} />;
  return (
    <Tap onPress={run} accessibilityRole="button" hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 }}>
      <Icon name="sparkles" color={t.ink} size={15} />
      <T v="small" color={t.ink} style={{ fontWeight: "700" }}>Reflect with coach</T>
    </Tap>
  );
}
