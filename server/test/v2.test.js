import assert from "node:assert/strict";
import { after, afterEach, before, describe, test } from "node:test";
import { api, pool, resetDb, signup } from "./helpers.js";
import { setAiClientForTests } from "../src/services/ai.js";
import { addDays, todayIn } from "../src/lib/dates.js";
import { habitStats } from "../src/routes/habits.js";
import { titleFrom } from "../src/routes/ai.js";
import { sendDueReports } from "../src/services/weeklyReport.js";
import { templateWorkout } from "../src/services/exercises.js";

before(resetDb);
after(() => pool.end());
afterEach(() => setAiClientForTests(null));

// Fake client that answers each structured request with the next canned object.
function fakeClient(answers) {
  const calls = [];
  const usage = { input_tokens: 100, output_tokens: 50 };
  return {
    calls,
    beta: {
      messages: {
        create: async (req) => {
          calls.push(req);
          return { model: req.model, stop_reason: "end_turn", usage, content: [{ type: "text", text: "Sure." }] };
        },
        parse: async (req) => {
          calls.push(req);
          return { model: req.model, stop_reason: "end_turn", usage, content: [], parsed_output: answers.shift() };
        }
      }
    }
  };
}

const today = todayIn("UTC");

describe("workouts 2.0", () => {
  test("15, 30 and 60 minute templates roughly fill the time, with dumbbells when chosen", () => {
    for (const minutes of [15, 30, 60]) {
      const w = templateWorkout({ minutes, focus: "upper", level: "medium", equipment: "dumbbells" });
      const sec = w.blocks.reduce((s, b) => s + (b.seconds ?? b.reps * 3) + b.rest_seconds, 0);
      assert.ok(Math.abs(sec / 60 - minutes) <= minutes * 0.2, `${minutes}: got ${Math.round(sec / 60)} min`);
      assert.ok(w.blocks.some((b) => b.exercise_id.startsWith("db_")), "uses dumbbell moves");
    }
    const bodyweight = templateWorkout({ minutes: 30, focus: "full", level: "easy", equipment: "none" });
    assert.ok(bodyweight.blocks.every((b) => !b.exercise_id.startsWith("db_")));
  });

  test("the workout endpoint accepts equipment and a 60 minute length", async () => {
    const u = await signup();
    const r = await api().post("/api/ai/workout").set(u.auth).send({ minutes: 60, focus: "full", equipment: "dumbbells" }).expect(200);
    assert.ok(r.body.blocks.length >= 10);
    assert.match(r.body.title, /1 hour/);
    await api().post("/api/ai/workout").set(u.auth).send({ equipment: "kettlebell" }).expect(400);
  });
});

describe("habits 2.0", () => {
  test("streaks only count the days a habit is due", () => {
    const due = [1, 3, 5]; // Mon, Wed, Fri
    // Find the most recent Friday on or before a fixed date and check Mon/Wed/Fri of that week.
    const fri = "2026-11-27";
    const checks = new Set([addDays(fri, -4), addDays(fri, -2), fri]);
    const s = habitStats(due, checks, addDays(fri, 1)); // Saturday: not due
    assert.equal(s.streak, 3);
    assert.equal(s.due_today, false);
    assert.equal(s.last7.filter((x) => x === null).length, 4, "4 of the last 7 days weren't due");
    assert.equal(s.rate7, 100);
  });

  test("weekdays and reminder time are saved and validated", async () => {
    const u = await signup();
    let r = await api().post("/api/habits").set(u.auth).send({ title: "Gym", days: [5, 1, 3, 1], reminder_time: "07:30" }).expect(201);
    const h = r.body.habits[0];
    assert.deepEqual(h.days, [1, 3, 5]);
    assert.equal(h.reminder_time, "07:30");
    r = await api().patch(`/api/habits/${h.id}`).set(u.auth).send({ reminder_time: null }).expect(200);
    assert.equal(r.body.habits[0].reminder_time, null);
    assert.deepEqual(r.body.habits[0].days, [1, 3, 5], "PATCH doesn't reset days to the default");
    await api().post("/api/habits").set(u.auth).send({ title: "Bad", reminder_time: "25:00" }).expect(400);
    await api().post("/api/habits").set(u.auth).send({ title: "Bad", days: [] }).expect(400);
  });
});

describe("journal editing", () => {
  test("entries can be edited for 24 hours, then they're locked", async () => {
    const u = await signup();
    const r = await api().post("/api/journal").set(u.auth).send({ body: "First draft", mood: "good" }).expect(201);
    assert.equal(r.body.entry.editable, true);
    const e = await api().patch(`/api/journal/${r.body.entry.id}`).set(u.auth).send({ body: "Second draft" }).expect(200);
    assert.equal(e.body.entry.body, "Second draft");
    assert.equal(e.body.entry.mood, "good");
    assert.ok(e.body.entry.updated_at);
    await pool.query("UPDATE journal_entries SET created_at = now() - interval '25 hours' WHERE id = $1", [r.body.entry.id]);
    const locked = await api().patch(`/api/journal/${r.body.entry.id}`).set(u.auth).send({ body: "Too late" }).expect(403);
    assert.match(locked.body.error.message, /24 hours/);
    const other = await signup();
    await api().patch(`/api/journal/${r.body.entry.id}`).set(other.auth).send({ body: "Not mine" }).expect(404);
  });
});

describe("sleep and focus", () => {
  test("a night is logged, summarised and validated", async () => {
    const u = await signup();
    const end = new Date(Date.now() - 60 * 60 * 1000);
    const start = new Date(end.getTime() - 7.5 * 60 * 60 * 1000);
    let r = await api().post("/api/sleep").set(u.auth).send({ start_at: start.toISOString(), end_at: end.toISOString(), quality: 4 }).expect(201);
    r = await api().get("/api/sleep").set(u.auth).expect(200);
    assert.equal(r.body.logs.length, 1);
    assert.equal(r.body.week.nights, 1);
    assert.equal(r.body.week.avg_hours, 7.5);
    assert.equal(r.body.week.days.length, 7);
    const long = new Date(end.getTime() - 20 * 60 * 60 * 1000);
    await api().post("/api/sleep").set(u.auth).send({ start_at: long.toISOString(), end_at: end.toISOString() }).expect(400);
    const future = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await api().post("/api/sleep").set(u.auth).send({ start_at: end.toISOString(), end_at: future.toISOString() }).expect(400);
    await api().delete(`/api/sleep/${r.body.logs[0].id}`).set(u.auth).expect(204);
  });

  test("a focus session counts towards today and adds a done task", async () => {
    const u = await signup();
    const r = await api().post("/api/focus").set(u.auth).send({ minutes: 25, label: "Write report" }).expect(201);
    assert.equal(r.body.today_minutes, 25);
    const t = await api().get("/api/today").set(u.auth).expect(200);
    assert.ok(t.body.tasks.some((x) => /Focus: Write report/.test(x.title) && x.done_at));
    await api().post("/api/focus").set(u.auth).send({ minutes: 0 }).expect(400);
  });
});

describe("chats", () => {
  test("several chats: create, auto title, rename, list, delete; the old /chat route still works", async () => {
    const u = await signup();
    const a = await api().post("/api/ai/chats").set(u.auth).send({}).expect(201);
    assert.equal(a.body.chat.title, "New chat");
    const m = await api().post(`/api/ai/chats/${a.body.chat.id}/messages`).set(u.auth).send({ text: "how do I sleep better at night?" }).expect(200);
    assert.equal(m.body.source, "builtin");
    assert.equal(m.body.chat.title, "How do I sleep better at");
    assert.equal(m.body.user_message.role, "user");

    const b = await api().post("/api/ai/chats").set(u.auth).send({ title: "Money" }).expect(201);
    await api().post(`/api/ai/chats/${b.body.chat.id}/messages`).set(u.auth).send({ text: "Budget tips" }).expect(200);
    let list = await api().get("/api/ai/chats").set(u.auth).expect(200);
    assert.deepEqual(list.body.chats.map((c) => c.title), ["Money", "How do I sleep better at"]);
    assert.equal(list.body.chats[0].count, 2);

    const msgs = await api().get(`/api/ai/chats/${a.body.chat.id}/messages`).set(u.auth).expect(200);
    assert.equal(msgs.body.messages.length, 2);

    await api().patch(`/api/ai/chats/${a.body.chat.id}`).set(u.auth).send({ title: "Sleep" }).expect(200);
    const other = await signup();
    await api().get(`/api/ai/chats/${a.body.chat.id}/messages`).set(other.auth).expect(404);
    await api().delete(`/api/ai/chats/${a.body.chat.id}`).set(other.auth).expect(404);
    await api().get("/api/ai/chats/not-a-uuid/messages").set(u.auth).expect(404);

    // Legacy single thread = most recent chat.
    const legacy = await api().get("/api/ai/chat").set(u.auth).expect(200);
    assert.equal(legacy.body.messages[0].content, "Budget tips");

    await api().delete(`/api/ai/chats/${a.body.chat.id}`).set(u.auth).expect(204);
    list = await api().get("/api/ai/chats").set(u.auth).expect(200);
    assert.equal(list.body.chats.length, 1);
    await api().delete("/api/ai/chat").set(u.auth).expect(204);
    list = await api().get("/api/ai/chats").set(u.auth).expect(200);
    assert.equal(list.body.chats.length, 0);
  });

  test("titles come from the first few words", () => {
    assert.equal(titleFrom("  plan   my week please and thank you so much "), "Plan my week please and thank");
  });
});

describe("guided questions", () => {
  test("built-in: asks follow-up questions, then gives one final answer that is saved", async () => {
    const u = await signup();
    const topic = "Should I take the new job offer?";
    const answers = [];
    let r;
    for (let i = 0; i < 10; i++) {
      r = await api().post("/api/ai/guided").set(u.auth).send({ kind: "decision", topic, answers }).expect(200);
      if (r.body.step === "result") break;
      assert.ok(r.body.question.text);
      answers.push({ question: r.body.question.text, answer: r.body.question.options[0] || "Taking the job" });
    }
    assert.equal(r.body.step, "result");
    assert.ok(answers.length >= 3);
    assert.ok(r.body.result.recommendation);
    assert.ok(r.body.result.next_steps.length);
    const list = await api().get("/api/ai/guided?kind=decision").set(u.auth).expect(200);
    assert.equal(list.body.sessions[0].topic, topic);
    const one = await api().get(`/api/ai/guided/${list.body.sessions[0].id}`).set(u.auth).expect(200);
    assert.equal(one.body.session.answers.length, answers.length);
    const raw = await pool.query("SELECT topic_enc FROM guided_sessions LIMIT 1");
    assert.ok(!raw.rows[0].topic_enc.includes("job"), "saved encrypted");
  });

  test("AI: asks at least 3 questions, can finish early after that, and must finish by 7", async () => {
    const u = await signup();
    const q = { text: "What do you picture?", why: "So we can aim.", options: [] };
    const result = {
      vision: "You wake up energised.",
      identity: "You are someone who builds.",
      focus_areas: ["Health"],
      milestones: [{ when: "In 3 months", title: "Run 5k" }],
      first_step: "Walk 20 minutes."
    };
    const fake = fakeClient([{ question: q }, { done: true, question: null, result }, { result }]);
    setAiClientForTests(fake);
    const a = (n) => Array.from({ length: n }, (_, i) => ({ question: `Q${i}`, answer: `A${i}` }));
    let r = await api().post("/api/ai/guided").set(u.auth).send({ kind: "future", topic: "My future self", answers: a(1) }).expect(200);
    assert.equal(r.body.step, "question");
    r = await api().post("/api/ai/guided").set(u.auth).send({ kind: "future", topic: "My future self", answers: a(4) }).expect(200);
    assert.equal(r.body.step, "result");
    assert.equal(r.body.result.first_step, "Walk 20 minutes.");
    r = await api().post("/api/ai/guided").set(u.auth).send({ kind: "future", topic: "My future self", answers: a(7) }).expect(200);
    assert.equal(r.body.step, "result");
    assert.match(fake.calls[2].system, /final answer now/);
    await api().post("/api/ai/guided").set(u.auth).send({ kind: "future", topic: "x", answers: a(8) }).expect(400);
  });
});

describe("smart planner", () => {
  test("built-in week plan has 7 days and can be added to tasks once", async () => {
    const u = await signup();
    const r = await api().post("/api/ai/planner").set(u.auth).send({ period: "week", goals: "Run 3 times, finish my portfolio, read", hours_per_day: 2 }).expect(200);
    assert.equal(r.body.plan.data.days.length, 7);
    assert.equal(r.body.plan.data.days[0].date, today);
    assert.ok(r.body.plan.data.days.every((d) => d.tasks.length >= 1));
    const saved = await api().get("/api/ai/planner?period=week").set(u.auth).expect(200);
    assert.equal(saved.body.plan.applied_at, null);
    const apply = await api().post("/api/ai/planner/apply").set(u.auth).send({ period: "week" }).expect(200);
    assert.ok(apply.body.added >= 7);
    await api().post("/api/ai/planner/apply").set(u.auth).send({ period: "week" }).expect(400);
  });

  test("month plan has 4 weeks with dated tasks", async () => {
    const u = await signup();
    const r = await api().post("/api/ai/planner").set(u.auth).send({ period: "month", goals: "Learn Spanish\nSave 500" }).expect(200);
    assert.equal(r.body.plan.data.weeks.length, 4);
    assert.equal(r.body.plan.data.weeks[1].start_date, addDays(today, 7));
    await api().post("/api/ai/planner").set(u.auth).send({ period: "year", goals: "x" }).expect(400);
  });
});

describe("weekly report", () => {
  test("includes this week's numbers and is sent once on Sunday evening", async () => {
    const u = await signup();
    await api().post("/api/focus").set(u.auth).send({ minutes: 30 }).expect(201);
    await api().post("/api/tasks").set(u.auth).send({ title: "Call mum" }).expect(201);
    let r = await api().get("/api/ai/weekly-review").set(u.auth).expect(200);
    assert.equal(r.body.review, null);
    assert.equal(r.body.stats.focus_minutes, 30);
    r = await api().post("/api/ai/weekly-review").set(u.auth).expect(200);
    assert.ok(r.body.review.headline);
    assert.equal(r.body.stats.focus_minutes, 30);
    assert.ok(r.body.stats.tasks_total >= 2);

    await pool.query("UPDATE users SET last_seen_at = now()");
    await pool.query("UPDATE profiles SET timezone = 'UTC'");
    const sunday = new Date("2026-12-06T19:00:00Z");
    const monday = new Date("2026-12-07T19:00:00Z");
    assert.equal(await sendDueReports(monday), 0, "not on Monday");
    const sent = await sendDueReports(sunday);
    assert.ok(sent >= 1);
    assert.equal(await sendDueReports(sunday), 0, "only once");
  });
});
