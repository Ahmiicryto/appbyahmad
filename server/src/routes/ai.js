import { Router } from "express";
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { notFound } from "../lib/errors.js";
import { track } from "../services/activity.js";
import { AiUnavailable, COACH_STYLE, addDays, askStructured, askText, requireAi, usageToday, userContext } from "../services/ai.js";
import { builtinDayPlan, builtinReply } from "../services/builtinCoach.js";
import { buildWeeklyReport, weekStart, weeklyStats } from "../services/weeklyReport.js";
import { todayIn } from "../lib/dates.js";
import { EQUIPMENT, FOCUSES, LEVELS, availableFor, byId, templateWorkout } from "../services/exercises.js";

export const aiRouter = Router();
aiRouter.use(requireAuth);

const HISTORY = 20; // messages sent back to the model per turn

// "ai" when an AI provider can answer; "builtin" when none is set up (the built-in coach answers instead).
// The daily limit still applies to AI answers (402/429 pass through).
export async function coachMode(user) {
  try {
    await requireAi(user);
    return "ai";
  } catch (err) {
    if (err instanceof AiUnavailable) return "builtin";
    throw err;
  }
}
// Provider outages fall back to the built-in coach instead of showing an error.
export const isOutage = (err) => ["ai_failed", "ai_busy", "ai_unavailable"].includes(err?.code);
export const adminNotice = (user, mode) =>
  mode === "builtin" && user.role === "admin" ? "Built-in coach answered. Add an AI provider key in Admin → Settings → AI provider for full AI answers." : null;

aiRouter.get("/usage", async (req, res) => {
  res.json(await usageToday(req.user));
});

// ---------------------------------------------------------------- chats
// Several conversations per person (like a chat app). The older single-thread /chat routes still work
// and use the most recent conversation, so 1.x apps keep their history.

const ChatBody = z.object({ text: z.string().trim().min(1, "Type a message.").max(2000, "Keep it under 2,000 characters.") }).strict();
const TitleBody = z.object({ title: z.string().trim().min(1, "Give the chat a name.").max(80, "Keep the name under 80 characters.") }).strict();
const NewChatBody = z.object({ title: z.string().trim().min(1).max(80).optional() }).strict();

const chatView = (c) => ({ id: c.id, title: c.title, created_at: c.created_at, updated_at: c.updated_at, preview: c.preview_enc ? decrypt(c.preview_enc).slice(0, 120) : null, count: Number(c.count ?? 0) });
const messageView = (r) => ({ id: String(r.id), role: r.role, content: decrypt(r.content_enc), created_at: r.created_at });

async function ownChat(userId, id) {
  if (!z.uuid().safeParse(id).success) throw notFound("Chat not found.");
  const chat = await one("SELECT id, title, created_at, updated_at FROM ai_chats WHERE id = $1 AND user_id = $2", [id, userId]);
  if (!chat) throw notFound("Chat not found.");
  return chat;
}
const latestChat = (userId) => one("SELECT id, title, created_at, updated_at FROM ai_chats WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1", [userId]);
const createChat = (userId, title = "New chat") =>
  one("INSERT INTO ai_chats (user_id, title) VALUES ($1, $2) RETURNING id, title, created_at, updated_at", [userId, title]);

// A short title from the first message: the first few words, sentence case.
export function titleFrom(text) {
  const words = String(text).replace(/\s+/g, " ").trim().split(" ").slice(0, 6).join(" ");
  const t = words.length > 40 ? `${words.slice(0, 40).trimEnd()}…` : words;
  return t ? t[0].toUpperCase() + t.slice(1) : "New chat";
}

async function chatMessages(chatId) {
  const { rows } = await query("SELECT id, role, content_enc, created_at FROM ai_messages WHERE chat_id = $1 ORDER BY id DESC LIMIT 200", [chatId]);
  return rows.reverse().map(messageView);
}

async function sendMessage(user, chat, text) {
  let mode = await coachMode(user);
  const { rows } = await query("SELECT role, content_enc FROM ai_messages WHERE chat_id = $1 ORDER BY id DESC LIMIT $2", [chat.id, HISTORY]);
  const history = rows.reverse().map((r) => ({ role: r.role, content: decrypt(r.content_enc) }));
  // The API needs the conversation to start with a user turn.
  while (history.length && history[0].role !== "user") history.shift();
  const context = await userContext(user.id);
  const system = `${COACH_STYLE}
Answer the user's question in under 180 words unless they ask for detail. Use short lists when listing steps.
When you suggest tasks, make them concrete and doable today.

User data (for grounding, as of ${context.today}):
${JSON.stringify(context)}`;
  let reply;
  if (mode === "ai") {
    try {
      reply = await askText({ userId: user.id, kind: "coach.chat", system, messages: [...history, { role: "user", content: text }] });
    } catch (err) {
      if (!isOutage(err)) throw err;
      mode = "builtin";
    }
  }
  if (mode === "builtin") reply = builtinReply(context, text);
  const mine = await one(
    "INSERT INTO ai_messages (user_id, chat_id, role, content_enc) VALUES ($1, $2, 'user', $3) RETURNING id, role, content_enc, created_at",
    [user.id, chat.id, encrypt(text)]
  );
  const saved = await one(
    "INSERT INTO ai_messages (user_id, chat_id, role, content_enc) VALUES ($1, $2, 'assistant', $3) RETURNING id, role, content_enc, created_at",
    [user.id, chat.id, encrypt(reply)]
  );
  const title = rows.length === 0 && chat.title === "New chat" ? titleFrom(text) : chat.title;
  const updated = await one("UPDATE ai_chats SET title = $2, updated_at = now() WHERE id = $1 RETURNING id, title, created_at, updated_at", [chat.id, title]);
  track(user.id, "ai.chat");
  return {
    message: messageView(saved),
    user_message: messageView(mine),
    chat: chatView(updated),
    source: mode,
    notice: adminNotice(user, mode),
    usage: await usageToday(user)
  };
}

aiRouter.get("/chats", async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.title, c.created_at, c.updated_at,
            (SELECT content_enc FROM ai_messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS preview_enc,
            (SELECT count(*) FROM ai_messages m WHERE m.chat_id = c.id) AS count
       FROM ai_chats c WHERE c.user_id = $1 ORDER BY c.updated_at DESC LIMIT 100`,
    [req.user.id]
  );
  res.json({ chats: rows.map(chatView), usage: await usageToday(req.user) });
});

aiRouter.post("/chats", async (req, res) => {
  const { title } = NewChatBody.parse(req.body ?? {});
  const chat = await createChat(req.user.id, title);
  res.status(201).json({ chat: chatView(chat) });
});

aiRouter.patch("/chats/:id", async (req, res) => {
  const { title } = TitleBody.parse(req.body ?? {});
  await ownChat(req.user.id, req.params.id);
  const chat = await one("UPDATE ai_chats SET title = $3 WHERE id = $1 AND user_id = $2 RETURNING id, title, created_at, updated_at", [req.params.id, req.user.id, title]);
  res.json({ chat: chatView(chat) });
});

aiRouter.delete("/chats/:id", async (req, res) => {
  await ownChat(req.user.id, req.params.id);
  await query("DELETE FROM ai_chats WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
  res.status(204).end();
});

aiRouter.get("/chats/:id/messages", async (req, res) => {
  const chat = await ownChat(req.user.id, req.params.id);
  res.json({ chat: chatView(chat), messages: await chatMessages(chat.id), usage: await usageToday(req.user) });
});

aiRouter.post("/chats/:id/messages", async (req, res) => {
  const { text } = ChatBody.parse(req.body ?? {});
  const chat = await ownChat(req.user.id, req.params.id);
  res.json(await sendMessage(req.user, chat, text));
});

// Older apps: one thread, which is the most recent conversation.
aiRouter.get("/chat", async (req, res) => {
  const chat = await latestChat(req.user.id);
  res.json({ messages: chat ? await chatMessages(chat.id) : [], usage: await usageToday(req.user) });
});

aiRouter.post("/chat", async (req, res) => {
  const { text } = ChatBody.parse(req.body ?? {});
  const chat = (await latestChat(req.user.id)) ?? (await createChat(req.user.id));
  res.json(await sendMessage(req.user, chat, text));
});

aiRouter.delete("/chat", async (req, res) => {
  await query("DELETE FROM ai_chats WHERE user_id = $1", [req.user.id]);
  await query("DELETE FROM ai_messages WHERE user_id = $1", [req.user.id]);
  res.status(204).end();
});

// ---------------------------------------------------------------- plan my day

const DayPlan = z.object({
  summary: z.string(),
  tasks: z.array(
    z.object({
      title: z.string(),
      goal_id: z.string().nullable(),
      source: z.enum(["goal", "fitness", "money", "career", "custom"]),
      minutes: z.number().int(),
      time_of_day: z.enum(["morning", "afternoon", "evening", "anytime"]),
      why: z.string()
    })
  )
});

aiRouter.post("/plan-day", async (req, res) => {
  const mode = await coachMode(req.user);
  const context = await userContext(req.user.id);
  const plan = mode === "builtin" ? builtinDayPlan(context) : await askStructured({
    userId: req.user.id,
    kind: "coach.plan_day",
    schema: DayPlan,
    system: `${COACH_STYLE}
You plan the user's day. Suggest 3 to 5 focused tasks for ${context.weekday} ${context.today} that move their active goals forward,
skipping anything already on today's list. Each title is a short imperative phrase (max 60 characters), doable in 15-90 minutes.
Use the exact goal id from the data for goal tasks (goal_id), otherwise null. "why" is one short sentence linking it to their goal or pattern.
"summary" is one or two sentences: the focus for today, based on their recent consistency and moods.`,
    content: `Plan my day.\n\n${JSON.stringify(context)}`
  });
  const goalIds = new Set(context.active_goals.map((g) => g.id));
  const tasks = plan.tasks.slice(0, 6).map((t) => ({
    title: t.title.slice(0, 120),
    goal_id: t.goal_id && goalIds.has(t.goal_id) ? t.goal_id : null,
    source: t.source === "goal" ? "custom" : t.source,
    minutes: Math.min(240, Math.max(5, t.minutes)),
    time_of_day: t.time_of_day,
    why: t.why.slice(0, 200)
  }));
  track(req.user.id, "ai.plan_day", { suggestions: tasks.length, mode });
  res.json({ summary: plan.summary, tasks, source: mode, notice: adminNotice(req.user, mode), usage: await usageToday(req.user) });
});

// ---------------------------------------------------------------- journal reflection

const Reflection = z.object({
  reflection: z.string(),
  themes: z.array(z.string()),
  suggestion: z.string()
});

aiRouter.post("/journal/:id/reflect", async (req, res) => {
  const entry = await one("SELECT id, mood, body_enc, reflection_enc FROM journal_entries WHERE id::text = $1 AND user_id = $2", [req.params.id, req.user.id]);
  if (!entry) throw notFound("Entry not found.");
  if (entry.reflection_enc) return res.json({ ...JSON.parse(decrypt(entry.reflection_enc)), cached: true });
  await requireAi(req.user);
  const r = await askStructured({
    userId: req.user.id,
    kind: "coach.reflect",
    schema: Reflection,
    system: `${COACH_STYLE}
The user wrote a private journal entry and asked for a reflection. Read it with empathy.
"reflection": 2-3 sentences mirroring what you notice (feelings, what mattered), without judging or diagnosing.
"themes": 1-3 short theme labels (one or two words each, sentence case).
"suggestion": one gentle, specific next step for tomorrow.`,
    content: `Mood: ${entry.mood || "not set"}\n\nEntry:\n${decrypt(entry.body_enc)}`
  });
  const out = { reflection: r.reflection, themes: r.themes.slice(0, 3), suggestion: r.suggestion };
  await query("UPDATE journal_entries SET reflection_enc = $2 WHERE id = $1", [entry.id, encrypt(JSON.stringify(out))]);
  track(req.user.id, "ai.reflect");
  res.json({ ...out, cached: false });
});

// ---------------------------------------------------------------- weekly report

aiRouter.get("/weekly-review", async (req, res) => {
  const p = await one("SELECT timezone FROM profiles WHERE user_id = $1", [req.user.id]);
  const zone = p?.timezone || "UTC";
  const today = todayIn(zone);
  const week = weekStart(today);
  const [row, live, history] = await Promise.all([
    one("SELECT data, stats, created_at FROM ai_reviews WHERE user_id = $1 AND week_start = $2", [req.user.id, week]),
    weeklyStats(req.user.id, today, zone),
    query("SELECT week_start::text AS week_start, data->>'headline' AS headline, stats FROM ai_reviews WHERE user_id = $1 AND week_start < $2 ORDER BY week_start DESC LIMIT 8", [req.user.id, week]).then((r) => r.rows)
  ]);
  res.json({ week_start: week, review: row ? { ...row.data, created_at: row.created_at } : null, stats: live, history });
});

aiRouter.post("/weekly-review", async (req, res) => {
  const mode = await coachMode(req.user);
  const out = await buildWeeklyReport(req.user.id, { useAi: mode === "ai" });
  track(req.user.id, "ai.weekly_review");
  res.json({ week_start: out.week_start, review: out.review, stats: out.stats, source: out.source, notice: adminNotice(req.user, out.source), usage: await usageToday(req.user) });
});

// ---------------------------------------------------------------- workout builder

const WorkoutPlan = z.object({
  title: z.string(),
  summary: z.string(),
  blocks: z.array(
    z.object({ exercise_id: z.string(), reps: z.number().int().nullable(), seconds: z.number().int().nullable(), rest_seconds: z.number().int() })
  )
});
const WorkoutBody = z.object({
  minutes: z.number().int().min(5).max(60).default(15),
  focus: z.enum(FOCUSES).default("full"),
  level: z.enum(LEVELS).default("medium"),
  equipment: z.enum(EQUIPMENT).default("none")
}).strict();

// Keeps only known exercises with sane doses, so the app can always animate and time them.
function cleanBlocks(blocks, equipment) {
  const allowed = new Set(availableFor(equipment).map((e) => e.id));
  return blocks
    .filter((b) => byId[b.exercise_id] && allowed.has(b.exercise_id))
    .slice(0, 80)
    .map((b) => {
      const e = byId[b.exercise_id];
      const seconds = b.seconds ? Math.min(180, Math.max(10, b.seconds)) : null;
      const reps = !seconds && b.reps ? Math.min(60, Math.max(3, b.reps)) : null;
      return { exercise_id: e.id, reps: seconds ? null : reps ?? e.reps ?? null, seconds: seconds ?? (reps ? null : e.seconds ?? 30), rest_seconds: Math.min(90, Math.max(0, b.rest_seconds || 0)) };
    });
}

// AI builds the workout when available; otherwise (AI off or daily limit reached) the built-in planner does.
aiRouter.post("/workout", async (req, res) => {
  const opts = WorkoutBody.parse(req.body ?? {});
  try {
    await requireAi(req.user);
  } catch (err) {
    if (err instanceof AiUnavailable || err.code === "ai_limit") {
      return res.json({ ...templateWorkout(opts), source: "template" });
    }
    throw err;
  }
  const context = await userContext(req.user.id);
  const plan = await askStructured({
    userId: req.user.id,
    kind: "coach.workout",
    schema: WorkoutPlan,
    system: `${COACH_STYLE}
You design a home workout${opts.equipment === "dumbbells" ? " with a pair of dumbbells (mix dumbbell moves with bodyweight moves)" : " with no equipment"}. Use ONLY these exercise ids: ${availableFor(opts.equipment).map((e) => e.id).join(", ")}.
Catalogue: ${JSON.stringify(availableFor(opts.equipment).map((e) => ({ id: e.id, name: e.name, focus: e.focus, equipment: e.equipment ?? "none" })))}
Total time about ${opts.minutes} minutes including rest; focus "${opts.focus}"; level "${opts.level}". For 30 minutes or more, use more different moves, not just more rounds.
Start with a 1-2 move warm-up and end with a stretch. Each block uses reps OR seconds (the other null). rest_seconds 0-60.
"title" max 30 characters. "summary" one sentence.`,
    content: `Build my workout.\n\n${JSON.stringify({ ...opts, profile: context.profile, recent: context.tasks_last_7_days.filter((t) => t.source === "fitness") })}`
  });
  const blocks = cleanBlocks(plan.blocks, opts.equipment);
  if (blocks.length < 3) return res.json({ ...templateWorkout(opts), source: "template" });
  track(req.user.id, "ai.workout");
  res.json({ title: plan.title.slice(0, 40), summary: plan.summary.slice(0, 200), blocks, source: "ai", usage: await usageToday(req.user) });
});
