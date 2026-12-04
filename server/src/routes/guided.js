import { Router } from "express";
import { z } from "zod";
import { one, query, tx } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { badRequest, notFound } from "../lib/errors.js";
import { track } from "../services/activity.js";
import { COACH_STYLE, addDays, askStructured, usageToday, userContext } from "../services/ai.js";
import { GUIDED_MAX, GUIDED_MIN, builtinGuided, builtinPlan } from "../services/builtinGuided.js";
import { adminNotice, coachMode, isOutage } from "./ai.js";

// Lumi's guided sessions (Decisions and Future Me) and the smart planner. Mounted under /api/ai.
export const guidedRouter = Router();
guidedRouter.use(requireAuth);

// ---------------------------------------------------------------- guided questions
// The app sends the topic and every answer so far; the reply is either the next question or the final answer.
// Lumi asks at least GUIDED_MIN and at most GUIDED_MAX questions.

const Question = z.object({ text: z.string(), why: z.string(), options: z.array(z.string()) });
const DecisionResult = z.object({
  recommendation: z.string(),
  confidence: z.number().int(),
  summary: z.string(),
  reasons: z.array(z.string()),
  risks: z.array(z.string()),
  next_steps: z.array(z.string())
});
const FutureResult = z.object({
  vision: z.string(),
  identity: z.string(),
  focus_areas: z.array(z.string()),
  milestones: z.array(z.object({ when: z.string(), title: z.string() })),
  first_step: z.string()
});
const RESULT = { decision: DecisionResult, future: FutureResult };

const GuidedBody = z
  .object({
    kind: z.enum(["decision", "future"]),
    topic: z.string().trim().min(3, "Tell Lumi a little more.").max(500, "Keep it under 500 characters."),
    answers: z
      .array(z.object({ question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1, "Type an answer.").max(1000, "Keep each answer under 1,000 characters.") }).strict())
      .max(GUIDED_MAX)
      .default([])
  })
  .strict();

const GUIDE = {
  decision: `You help the user make one clear decision. Ask focused questions one at a time that uncover: the real options,
what matters most to them (values), constraints (money, time, people), the risks and how reversible it is, and their gut feeling.
Every question must follow from their earlier answers: dig into anything vague, never repeat a question.
The final answer picks ONE option (or "wait" with a date) in "recommendation", gives "confidence" 0-100, a two-sentence "summary",
2-4 "reasons" and 1-3 "risks" grounded in their answers, and 3 concrete "next_steps" for this week.`,
  future: `You help the user design their future self. Ask focused questions one at a time that uncover: the life they picture in 3-5 years,
which life areas matter most, who they want to become, what holds them back today, and how much time they really have.
Every question must follow from their earlier answers: dig into anything vague, never repeat a question.
The final answer is a vivid "vision" (2-3 sentences, second person), an "identity" statement ("You are someone who..."),
2-3 "focus_areas", 3 "milestones" (when: "In 3 months", "In 1 year", "In 5 years") and one "first_step" they can do this week.`
};

async function aiGuided(user, kind, topic, answers, context) {
  const final = answers.length >= GUIDED_MAX;
  const early = answers.length < GUIDED_MIN;
  const schema = final
    ? z.object({ result: RESULT[kind] })
    : early
      ? z.object({ question: Question })
      : z.object({ done: z.boolean(), question: Question.nullable(), result: RESULT[kind].nullable() });
  const instruction = final
    ? "You have enough information. Give the final answer now in \"result\"."
    : early
      ? "Ask the next question in \"question\"."
      : `If you now understand enough to give a confident, specific answer, set done to true and fill "result" (question null).
Otherwise set done to false and ask the next question (result null).`;
  const out = await askStructured({
    userId: user.id,
    kind: "coach.guided",
    schema,
    effort: final || !early ? "medium" : "low",
    system: `${COACH_STYLE}
${GUIDE[kind]}
A question has "text" (one short sentence, under 20 words), "why" (one short sentence on why it matters) and "options":
2-4 short quick replies (1-4 words each) when the answer fits a few choices, otherwise an empty list.
${instruction}`,
    content: `Topic: ${topic}

Answers so far:
${answers.map((a, i) => `${i + 1}. Q: ${a.question}\n   A: ${a.answer}`).join("\n") || "(none yet)"}

User data for context:
${JSON.stringify({ profile: context.profile, active_goals: context.active_goals, life_score: context.life_score })}`
  });
  if (final) return { done: true, question: null, result: out.result };
  if (early) return { done: false, question: out.question, result: null };
  if (out.done && out.result) return { done: true, question: null, result: out.result };
  if (out.question) return { done: false, question: out.question, result: null };
  throw badRequest("Lumi couldn't think of the next question. Try again.");
}

const cleanQuestion = (q) => ({
  text: q.text.slice(0, 200),
  why: (q.why || "").slice(0, 200),
  options: (q.options || []).map((o) => o.slice(0, 40)).filter(Boolean).slice(0, 4)
});
const cleanResult = (kind, r) =>
  kind === "decision"
    ? {
        recommendation: r.recommendation.slice(0, 300),
        confidence: Math.max(0, Math.min(100, Math.round(r.confidence))),
        summary: r.summary.slice(0, 500),
        reasons: r.reasons.slice(0, 4),
        risks: r.risks.slice(0, 3),
        next_steps: r.next_steps.slice(0, 3)
      }
    : {
        vision: r.vision.slice(0, 600),
        identity: r.identity.slice(0, 300),
        focus_areas: r.focus_areas.slice(0, 3),
        milestones: r.milestones.slice(0, 3),
        first_step: r.first_step.slice(0, 300)
      };

guidedRouter.post("/guided", async (req, res) => {
  const { kind, topic, answers } = GuidedBody.parse(req.body ?? {});
  let mode = await coachMode(req.user);
  let step;
  if (mode === "ai") {
    try {
      step = await aiGuided(req.user, kind, topic, answers, await userContext(req.user.id));
    } catch (err) {
      if (!isOutage(err)) throw err;
      mode = "builtin";
    }
  }
  if (mode === "builtin") step = builtinGuided(kind, topic, answers);
  const base = { source: mode, notice: adminNotice(req.user, mode), usage: await usageToday(req.user), asked: answers.length, max: GUIDED_MAX };
  if (!step.done) return res.json({ step: "question", question: cleanQuestion(step.question), ...base });
  const result = cleanResult(kind, step.result);
  const saved = await one(
    "INSERT INTO guided_sessions (user_id, kind, topic_enc, data_enc) VALUES ($1, $2, $3, $4) RETURNING id, created_at",
    [req.user.id, kind, encrypt(topic), encrypt(JSON.stringify({ answers, result }))]
  );
  track(req.user.id, `guided.${kind}`, { questions: answers.length, mode });
  res.json({ step: "result", result, session: { id: saved.id, kind, topic, created_at: saved.created_at }, ...base });
});

const sessionView = (r, full = false) => {
  const data = JSON.parse(decrypt(r.data_enc));
  const headline = r.kind === "decision" ? data.result.recommendation : data.result.vision;
  return { id: r.id, kind: r.kind, topic: decrypt(r.topic_enc), created_at: r.created_at, headline: headline.slice(0, 160), ...(full ? data : {}) };
};

guidedRouter.get("/guided", async (req, res) => {
  const kind = z.enum(["decision", "future"]).parse(req.query.kind);
  const { rows } = await query("SELECT * FROM guided_sessions WHERE user_id = $1 AND kind = $2 ORDER BY created_at DESC LIMIT 30", [req.user.id, kind]);
  res.json({ sessions: rows.map((r) => sessionView(r)) });
});

async function ownSession(userId, id) {
  if (!z.uuid().safeParse(id).success) throw notFound("Not found.");
  const row = await one("SELECT * FROM guided_sessions WHERE id = $1 AND user_id = $2", [id, userId]);
  if (!row) throw notFound("Not found.");
  return row;
}

guidedRouter.get("/guided/:id", async (req, res) => {
  res.json({ session: sessionView(await ownSession(req.user.id, req.params.id), true) });
});

guidedRouter.delete("/guided/:id", async (req, res) => {
  await ownSession(req.user.id, req.params.id);
  await query("DELETE FROM guided_sessions WHERE id = $1", [req.params.id]);
  res.status(204).end();
});

// ---------------------------------------------------------------- smart planner
// The person describes their goals and fixed commitments for the week or month; Lumi lays out a plan,
// which they can then add to their task list in one tap.

const PlanTask = z.object({ title: z.string(), minutes: z.number().int(), time_of_day: z.enum(["morning", "afternoon", "evening", "anytime"]) });
const WeekPlan = z.object({ summary: z.string(), days: z.array(z.object({ date: z.string(), focus: z.string(), tasks: z.array(PlanTask) })) });
const MonthPlan = z.object({
  summary: z.string(),
  weeks: z.array(z.object({ week: z.number().int(), focus: z.string(), tasks: z.array(z.object({ title: z.string(), minutes: z.number().int(), day: z.number().int() })) }))
});

const PlannerBody = z
  .object({
    period: z.enum(["week", "month"]),
    goals: z.string().trim().min(3, "Tell Lumi what you want to get done.").max(1500, "Keep it under 1,500 characters."),
    commitments: z.string().trim().max(1000, "Keep it under 1,000 characters.").optional().default(""),
    hours_per_day: z.number().min(0.5, "At least half an hour a day.").max(12).optional().default(1)
  })
  .strict();

const clampMin = (m) => Math.min(240, Math.max(10, Math.round(m || 30)));

function cleanPlan(period, plan, start) {
  if (period === "week") {
    return {
      summary: plan.summary.slice(0, 400),
      days: Array.from({ length: 7 }, (_, i) => {
        const d = plan.days[i] ?? { focus: "Rest and reset", tasks: [] };
        return {
          date: addDays(start, i),
          focus: (d.focus || "").slice(0, 80),
          tasks: (d.tasks || []).slice(0, 5).map((t) => ({ title: t.title.slice(0, 120), minutes: clampMin(t.minutes), time_of_day: t.time_of_day || "anytime" }))
        };
      })
    };
  }
  return {
    summary: plan.summary.slice(0, 400),
    weeks: plan.weeks.slice(0, 5).map((w, i) => ({
      week: i + 1,
      start_date: addDays(start, i * 7),
      focus: (w.focus || "").slice(0, 100),
      tasks: (w.tasks || []).slice(0, 8).map((t) => ({ title: t.title.slice(0, 120), minutes: clampMin(t.minutes), day: Math.min(7, Math.max(1, Math.round(t.day || 1))) }))
    }))
  };
}

guidedRouter.get("/planner", async (req, res) => {
  const period = z.enum(["week", "month"]).parse(req.query.period);
  const row = await one("SELECT start_date::text AS start_date, data, applied_at, created_at FROM ai_plans WHERE user_id = $1 AND period = $2", [req.user.id, period]);
  res.json({ plan: row ? { period, ...row } : null });
});

guidedRouter.post("/planner", async (req, res) => {
  const body = PlannerBody.parse(req.body ?? {});
  let mode = await coachMode(req.user);
  const context = await userContext(req.user.id);
  const start = context.today;
  let raw;
  if (mode === "ai") {
    const shape =
      body.period === "week"
        ? `"days": exactly 7 items, one per date starting ${start} (${context.weekday}). Each has "date" (YYYY-MM-DD), "focus" (2-5 words) and 1-4 "tasks".
Leave lighter days around their commitments, and make one day a lighter review day.`
        : `"weeks": exactly 4 items. Each has "focus" (a short theme that builds on the week before) and 3-7 "tasks",
each with "day" 1-7 (day 1 is the first day of that week; week 1 starts ${start}, a ${context.weekday}).`;
    try {
      raw = await askStructured({
        userId: req.user.id,
        kind: "coach.planner",
        schema: body.period === "week" ? WeekPlan : MonthPlan,
        effort: "medium",
        system: `${COACH_STYLE}
You are a smart planner. Turn the user's goals for the ${body.period} into a realistic plan that fits about ${body.hours_per_day} hour(s) a day
and works around their fixed commitments. Break big goals into small, concrete steps that build week to week.
Task titles are short imperative phrases (max 60 characters); "minutes" is 10-120.
"summary" is one or two sentences on the approach.
${shape}`,
        content: `My goals for this ${body.period}:\n${body.goals}\n\nFixed commitments:\n${body.commitments || "(none given)"}\n\nMy data:\n${JSON.stringify({ profile: context.profile, active_goals: context.active_goals })}`
      });
    } catch (err) {
      if (!isOutage(err)) throw err;
      mode = "builtin";
    }
  }
  if (mode === "builtin") raw = builtinPlan({ ...body, start_date: start, addDays });
  const data = { ...cleanPlan(body.period, raw, start), input: { goals: body.goals, commitments: body.commitments, hours_per_day: body.hours_per_day } };
  const saved = await one(
    `INSERT INTO ai_plans (user_id, period, start_date, data) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, period) DO UPDATE SET start_date = EXCLUDED.start_date, data = EXCLUDED.data, applied_at = NULL, created_at = now()
     RETURNING start_date::text AS start_date, applied_at, created_at`,
    [req.user.id, body.period, start, data]
  );
  track(req.user.id, "ai.planner", { period: body.period, mode });
  res.json({ plan: { period: body.period, data, ...saved }, source: mode, notice: adminNotice(req.user, mode), usage: await usageToday(req.user) });
});

// Adds the plan's tasks to the task list (skipping days already past). Each plan can be added once.
guidedRouter.post("/planner/apply", async (req, res) => {
  const { period } = z.object({ period: z.enum(["week", "month"]) }).strict().parse(req.body ?? {});
  const row = await one("SELECT start_date::text AS start_date, data, applied_at FROM ai_plans WHERE user_id = $1 AND period = $2", [req.user.id, period]);
  if (!row) throw notFound("Make a plan first.");
  if (row.applied_at) throw badRequest("This plan is already on your task list.", "already_applied");
  const context = await userContext(req.user.id);
  const items =
    period === "week"
      ? row.data.days.flatMap((d) => d.tasks.map((t) => ({ title: t.title, date: d.date })))
      : row.data.weeks.flatMap((w) => w.tasks.map((t) => ({ title: t.title, date: addDays(w.start_date, t.day - 1) })));
  const upcoming = items.filter((t) => t.date >= context.today).slice(0, 120);
  await tx(async (c) => {
    for (const t of upcoming) {
      await c.query("INSERT INTO tasks (user_id, source, title, due_date) VALUES ($1, 'custom', $2, $3)", [req.user.id, t.title.slice(0, 200), t.date]);
    }
    await c.query("UPDATE ai_plans SET applied_at = now() WHERE user_id = $1 AND period = $2", [req.user.id, period]);
  });
  track(req.user.id, "ai.planner_apply", { period, tasks: upcoming.length });
  res.json({ added: upcoming.length });
});
