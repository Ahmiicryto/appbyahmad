import { Router } from "express";
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { addDays, isYmd, todayIn } from "../lib/dates.js";
import { badRequest, notFound } from "../lib/errors.js";
import { track } from "../services/activity.js";

export const habitsRouter = Router();
habitsRouter.use(requireAuth);

const ICONS = ["check", "water", "book", "dumbbell", "heart", "leaf", "moon", "sun", "wallet", "target", "sparkles", "clock", "phone", "chat", "flame"];
const TONES = ["violet", "blue", "green", "amber", "pink", "indigo", "lime", "cyan", "orange", "red"];
const MAX_HABITS = 20;

const today = async (userId) => todayIn((await one("SELECT timezone FROM profiles WHERE user_id = $1", [userId]))?.timezone || "UTC");

const weekday = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();

// Streak and rates count only the days a habit is due, so a Mon/Wed/Fri habit isn't broken by Tuesday.
export function habitStats(days, checks, today) {
  const due = (d) => days.includes(weekday(d));
  let d = today;
  // Today doesn't break the streak until it's over.
  if (!checks.has(d)) d = addDays(d, -1);
  let streak = 0;
  for (let i = 0; i < 400; i++, d = addDays(d, -1)) {
    if (!due(d)) continue;
    if (!checks.has(d)) break;
    streak++;
  }
  const window = (n) => Array.from({ length: n }, (_, i) => addDays(today, -i)).filter(due);
  const rate = (n) => {
    const w = window(n);
    return w.length ? Math.round((w.filter((x) => checks.has(x)).length / w.length) * 100) : 0;
  };
  let best = 0;
  let run = 0;
  for (let i = 400; i >= 0; i--) {
    const x = addDays(today, -i);
    if (!due(x)) continue;
    if (checks.has(x)) best = Math.max(best, ++run);
    else if (x !== today) run = 0;
  }
  return {
    streak,
    best_streak: best,
    due_today: due(today),
    done_today: checks.has(today),
    // Last 7 days oldest first: true done · false missed · null not due.
    last7: Array.from({ length: 7 }, (_, i) => {
      const x = addDays(today, i - 6);
      return checks.has(x) ? true : due(x) ? false : null;
    }),
    rate7: rate(7),
    rate30: rate(30),
    total: checks.size
  };
}

async function list(userId) {
  const day = await today(userId);
  const { rows: habits } = await query(
    "SELECT id, title, icon, tone, position, days, reminder_time, created_at FROM habits WHERE user_id = $1 AND NOT archived ORDER BY position, created_at",
    [userId]
  );
  if (!habits.length) return { day, habits: [] };
  const { rows: checks } = await query(
    "SELECT habit_id, day::text AS d FROM habit_checks WHERE habit_id = ANY($1) AND day > $2::date - 400",
    [habits.map((h) => h.id), day]
  );
  const byHabit = new Map(habits.map((h) => [h.id, new Set()]));
  for (const c of checks) byHabit.get(c.habit_id)?.add(c.d);
  return { day, habits: habits.map((h) => ({ ...h, ...habitStats(h.days, byHabit.get(h.id), day) })) };
}

habitsRouter.get("/", async (req, res) => res.json(await list(req.user.id)));

const HabitBody = z.object({
  title: z.string().trim().min(1, "Give it a name.").max(60),
  icon: z.enum(ICONS).default("check"),
  tone: z.enum(TONES).default("violet"),
  days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day.").max(7).transform((d) => [...new Set(d)].sort()).default([0, 1, 2, 3, 4, 5, 6]),
  reminder_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.").nullable().default(null)
}).strict();

habitsRouter.post("/", async (req, res) => {
  const b = HabitBody.parse(req.body ?? {});
  const { n } = await one("SELECT count(*)::int AS n FROM habits WHERE user_id = $1 AND NOT archived", [req.user.id]);
  if (n >= MAX_HABITS) throw badRequest(`You can track up to ${MAX_HABITS} habits. Archive one first.`, "habit_limit");
  await query("INSERT INTO habits (user_id, title, icon, tone, position, days, reminder_time) VALUES ($1, $2, $3, $4, $5, $6, $7)", [req.user.id, b.title, b.icon, b.tone, n, b.days, b.reminder_time]);
  track(req.user.id, "habit.created");
  res.status(201).json(await list(req.user.id));
});

habitsRouter.patch("/:id", async (req, res) => {
  // .partial() keeps defaults, so drop keys the request didn't send.
  const parsed = HabitBody.partial().extend({ archived: z.boolean().optional() }).strict().parse(req.body ?? {});
  const b = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in (req.body ?? {})));
  const keys = Object.keys(b);
  if (!keys.length) throw badRequest("Nothing to change.");
  const r = await one(
    `UPDATE habits SET ${keys.map((k, i) => `${k} = $${i + 3}`).join(", ")} WHERE id::text = $1 AND user_id = $2 RETURNING id`,
    [req.params.id, req.user.id, ...keys.map((k) => b[k])]
  );
  if (!r) throw notFound("Habit not found.");
  res.json(await list(req.user.id));
});

habitsRouter.delete("/:id", async (req, res) => {
  const r = await one("DELETE FROM habits WHERE id::text = $1 AND user_id = $2 RETURNING id", [req.params.id, req.user.id]);
  if (!r) throw notFound("Habit not found.");
  res.json(await list(req.user.id));
});

// Idempotent: sending done=true twice keeps one check (safe against double taps).
habitsRouter.post("/:id/check", async (req, res) => {
  const b = z.object({ done: z.boolean(), day: z.string().refine(isYmd).optional() }).strict().parse(req.body ?? {});
  const h = await one("SELECT id FROM habits WHERE id::text = $1 AND user_id = $2", [req.params.id, req.user.id]);
  if (!h) throw notFound("Habit not found.");
  const day = b.day ?? (await today(req.user.id));
  if (b.done) {
    await query("INSERT INTO habit_checks (habit_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING", [h.id, day]);
    track(req.user.id, "habit.checked");
  } else {
    await query("DELETE FROM habit_checks WHERE habit_id = $1 AND day = $2", [h.id, day]);
  }
  res.json(await list(req.user.id));
});
