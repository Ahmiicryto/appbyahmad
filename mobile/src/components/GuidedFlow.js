import { useState } from "react";
import { TextInput, View } from "react-native";
import { api } from "../lib/api";
import { useTheme } from "../lib/AppContext";
import { confirm } from "../lib/confirm";
import { useLoad } from "../lib/useLoad";
import { FONT } from "../theme/fonts";
import { AiCard, AiError, AiThinking } from "./AiCard";
import { Icon } from "./icons";
import { Lumi } from "./Lumi";
import { Button, Card, Chevron, Chip, Glass, Rise, SectionTitle, T, Tap } from "./ui";

// Lumi asks follow-up questions one at a time (each based on your earlier answers), then gives one final answer.
//   kind: "decision" | "future" · renderResult(result) draws the final answer.
export function GuidedFlow({ kind, title, intro, placeholder, starters, renderResult, historyTitle }) {
  const t = useTheme();
  const history = useLoad(`/ai/guided?kind=${kind}`);
  const [topic, setTopic] = useState("");
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState([]);
  const [question, setQuestion] = useState(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState(null);
  const [meta, setMeta] = useState({ max: 7 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [viewing, setViewing] = useState(null);

  async function step(nextAnswers, subject = topic) {
    setBusy(true);
    setError(null);
    try {
      const r = await api("/ai/guided", { method: "POST", body: { kind, topic: subject.trim(), answers: nextAnswers } });
      setAnswers(nextAnswers);
      setMeta({ max: r.max, notice: r.notice });
      if (r.step === "question") {
        setQuestion(r.question);
      } else {
        setQuestion(null);
        setResult(r.result);
        history.reload();
      }
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function begin(subject = topic) {
    if (subject.trim().length < 3) return;
    setTopic(subject);
    setStarted(true);
    setResult(null);
    if (!(await step([], subject))) setStarted(false);
  }
  async function reply(text = answer) {
    const a = text.trim();
    if (!a || !question || busy) return;
    if (await step([...answers, { question: question.text, answer: a }])) setAnswer("");
  }
  function back() {
    if (!answers.length) return restart();
    const prev = answers[answers.length - 1];
    setAnswers(answers.slice(0, -1));
    setQuestion({ text: prev.question, why: "", options: [] });
    setAnswer(prev.answer);
  }
  function restart() {
    setStarted(false);
    setAnswers([]);
    setQuestion(null);
    setResult(null);
    setAnswer("");
    setError(null);
  }
  async function openPast(s) {
    try {
      const r = await api(`/ai/guided/${s.id}`);
      setViewing(r.session);
    } catch (err) {
      setError(err);
    }
  }
  async function removePast(s) {
    if (!(await confirm("Delete this?", "It will be gone for good.", "Delete"))) return;
    await api(`/ai/guided/${s.id}`, { method: "DELETE" }).catch(() => {});
    if (viewing?.id === s.id) setViewing(null);
    history.reload();
  }

  if (viewing) {
    return (
      <View style={{ gap: 14 }}>
        <Tap onPress={() => setViewing(null)} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Chevron dir="left" color={t.ink} size={16} />
          <T v="small" color={t.ink} style={{ fontWeight: "700" }}>Back</T>
        </Tap>
        <T v="h2" serif>{viewing.topic}</T>
        <T v="tiny" muted>{new Date(viewing.created_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</T>
        {renderResult(viewing.result)}
        <SectionTitle title="Your answers" />
        {viewing.answers.map((a, i) => (
          <Card key={i} style={{ gap: 4 }}>
            <T v="tiny" muted style={{ fontWeight: "700" }}>{a.question}</T>
            <T v="small">{a.answer}</T>
          </Card>
        ))}
      </View>
    );
  }

  if (!started) {
    return (
      <View style={{ gap: 14 }}>
        <Rise>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Lumi size={48} smile />
              <View style={{ flex: 1 }}>
                <T v="h3">{title}</T>
                <T v="tiny" muted>{intro}</T>
              </View>
            </View>
            <TextInput
              value={topic}
              onChangeText={setTopic}
              placeholder={placeholder}
              placeholderTextColor={t.muted}
              multiline
              maxLength={500}
              accessibilityLabel={placeholder}
              style={{ minHeight: 70, color: t.text, fontSize: 16, lineHeight: 23, fontFamily: FONT.regular, textAlignVertical: "top", padding: 12, borderRadius: 14, backgroundColor: t.s1, borderWidth: 1, borderColor: t.line }}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {starters.map((s) => <Chip key={s} label={s} accessibilityRole="button" onPress={() => setTopic(s)} />)}
            </View>
            <AiError error={error} />
            <Button title="Start with Lumi" icon="sparkles" busy={busy} disabled={topic.trim().length < 3} onPress={() => begin()} />
          </Card>
        </Rise>
        {history.data?.sessions?.length ? (
          <>
            <SectionTitle title={historyTitle} />
            {history.data.sessions.map((s) => (
              <Tap key={s.id} onPress={() => openPast(s)} accessibilityRole="button" accessibilityLabel={`Open ${s.topic}`}>
                <Card style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T v="small" style={{ fontWeight: "700" }} numberOfLines={1}>{s.topic}</T>
                    <T v="tiny" muted numberOfLines={2}>{s.headline}</T>
                  </View>
                  <Tap onPress={() => removePast(s)} accessibilityRole="button" accessibilityLabel="Delete" hitSlop={8}>
                    <Icon name="trash" color={t.muted} size={16} />
                  </Tap>
                </Card>
              </Tap>
            ))}
          </>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <T v="small" muted style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>{topic}</T>
        <Tap onPress={restart} accessibilityRole="button" hitSlop={8}>
          <T v="small" color={t.ink} style={{ fontWeight: "700" }}>Start over</T>
        </Tap>
      </View>
      {!result ? (
        <View style={{ flexDirection: "row", gap: 4 }} accessibilityLabel={`Question ${answers.length + 1}`}>
          {Array.from({ length: meta.max }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < answers.length ? t.ink : i === answers.length ? t.pbd : t.track }} />
          ))}
        </View>
      ) : null}

      {answers.map((a, i) => (
        <View key={i} style={{ gap: 6 }}>
          <T v="tiny" muted style={{ fontWeight: "600" }}>{a.question}</T>
          <View style={{ alignSelf: "flex-end", maxWidth: "86%", backgroundColor: t.acc, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 13, paddingVertical: 9 }}>
            <T v="small" color={t.onAcc}>{a.answer}</T>
          </View>
        </View>
      ))}

      {question && !result ? (
        <Rise key={question.text}>
          <Glass radius={20} border={t.pbd} style={{ padding: 16, gap: 10 }}>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <Lumi size={30} float={false} />
              <View style={{ flex: 1, gap: 4 }}>
                <T v="tiny" muted style={{ fontWeight: "700" }}>Question {answers.length + 1}</T>
                <T v="h3" style={{ lineHeight: 24 }}>{question.text}</T>
                {question.why ? <T v="tiny" muted>{question.why}</T> : null}
              </View>
            </View>
            {question.options?.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {question.options.map((o) => <Chip key={o} label={o} accessibilityRole="button" onPress={() => reply(o)} />)}
              </View>
            ) : null}
            <TextInput
              value={answer}
              onChangeText={setAnswer}
              placeholder={question.options?.length ? "Or type your own answer" : "Type your answer"}
              placeholderTextColor={t.muted}
              multiline
              maxLength={1000}
              autoFocus={answers.length > 0}
              accessibilityLabel="Your answer"
              style={{ minHeight: 56, color: t.text, fontSize: 15, lineHeight: 22, fontFamily: FONT.regular, textAlignVertical: "top", padding: 12, borderRadius: 14, backgroundColor: t.s1, borderWidth: 1, borderColor: t.line }}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button style={{ flex: 1 }} small variant="secondary" title="Back" onPress={back} disabled={busy} />
              <Button style={{ flex: 1.6 }} small title="Next" iconRight="arrowRight" busy={busy} disabled={!answer.trim()} onPress={() => reply()} />
            </View>
          </Glass>
        </Rise>
      ) : null}

      {busy && !question ? <AiThinking label="Lumi is thinking…" /> : null}
      {busy && question ? <AiThinking label={answers.length >= 2 ? "Lumi is weighing your answers…" : "Thinking of the next question…"} /> : null}
      <AiError error={error} />

      {result ? (
        <Rise>
          <View style={{ gap: 12 }}>
            {renderResult(result)}
            <Button variant="secondary" title="Start a new one" icon="refresh" onPress={() => { restart(); setTopic(""); }} />
          </View>
        </Rise>
      ) : null}
      {meta.notice ? <T v="tiny" muted style={{ textAlign: "center" }}>{meta.notice}</T> : null}
    </View>
  );
}

// Shared pieces for the final answers.
export function ResultList({ icon, title, items, color }) {
  const t = useTheme();
  if (!items?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <T v="tiny" muted style={{ fontWeight: "700" }}>{title}</T>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <Icon name={icon} color={color ?? t.ink} size={16} />
          <T v="small" style={{ flex: 1, lineHeight: 20 }}>{x}</T>
        </View>
      ))}
    </View>
  );
}

export { AiCard };
