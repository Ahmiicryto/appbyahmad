import { Router } from "express";
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { addDays, isYmd, todayIn } from "../lib/dates.js";
import { badRequest, notFound } from "../lib/errors.js";
import { lifeScore } from "../services/lifeScore.js";
import { getProfile } from "./profile.js";
import { track } from "../services/activity.js";

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

const date = z.string().refine(isYmd, "Use YYYY-MM-DD.");

// Daily Command Center: everything due today from every module, plus the Life Score.
tasksRouter.get("/today", async (req, res) => {
  const profile = await getProfile(req.user.id);
  const day = req.query.date ?? todayIn(profile?.timezone);
  if (!isYmd(day)) throw badRequest("date must be YYYY-MM-DD.");
  const { rows: tasks } = await query(
    `SELECT t.*, g.title AS goal_title, g.category AS goal_category
       FROM tasks t LEFT JOIN goals g ON g.id = t.goal_id
      WHERE t.user_id = $1 AND t.due_date = $2 AND (g.id IS NULL OR g.status = 'active')
      ORDER BY t.due_time NULLS LAST, t.created_at`,
    [req.user.id, day]
  );
  const { rows: goals } = await query(
    "SELECT id, title, category, progress FROM goals WHERE user_id = $1 AND status = 'active' ORDER BY created_at",
    [req.user.id]
  );
  const [score, lastWeek] = await Promise.all([lifeScore(req.user.id, day), lifeScore(req.user.id, addDays(day, -7))]);
  res.json({
    date: day,
    name: profile?.name ?? null,
    tasks,
    done: tasks.filter((t) => t.done_at).length,
    goals,
    lifeScore: { ...score, delta: score.score - lastWeek.score },
    streak: await taskStreak(req.user.id, day),
    overview: await lifeOverview(req.user.id, day, goals)
  });
});

// Days in a row with at least one finished task. Alive if today isn't done yet but yesterday was.
// `week` is the last 7 days, oldest first, for the streak dots on Home.
async function taskStreak(userId, day) {
  const { rows } = await query(
    `SELECT DISTINCT due_date::text AS d FROM tasks
      WHERE user_id = $1 AND done_at IS NOT NULL AND due_date > $2::date - 400 AND due_date <= $2::date`,
    [userId, day]
  );
  const days = new Set(rows.map((r) => r.d));
  let d = days.has(day) ? day : addDays(day, -1);
  let count = 0;
  while (days.has(d)) {
    count++;
    d = addDays(d, -1);
  }
  return { count, week: Array.from({ length: 7 }, (_, i) => days.has(addDays(day, i - 6))) };
}

// Four 0-10 scores for Home's Life Overview. null = nothing tracked yet in that area.
async function lifeOverview(userId, day, goals) {
  const avg = (list) => (list.length ? Math.round(list.reduce((n, g) => n + g.progress, 0) / list.length / 10) : null);
  const w = await one(
    `SELECT count(*) FILTER (WHERE day > $2::date - 7)::int AS week, count(*)::int AS ever
       FROM workout_logs WHERE user_id = $1`,
    [userId, day]
  );
  const h = await one(
    `SELECT (SELECT count(*)::int FROM habits WHERE user_id = $1 AND NOT archived) AS habits,
            (SELECT count(*)::int FROM habit_checks c JOIN habits x ON x.id = c.habit_id
              WHERE x.user_id = $1 AND NOT x.archived AND c.day > $2::date - 7 AND c.day <= $2::date) AS checks`,
    [userId, day]
  );
  const fitnessGoals = goals.filter((g) => g.category === "fitness");
  return {
    fitness: w.ever ? Math.min(10, Math.round((w.week / 4) * 10)) : avg(fitnessGoals),
    money: avg(goals.filter((g) => g.category === "money")),
    goals: avg(goals),
    wellbeing: h.habits ? Math.min(10, Math.round((h.checks / (h.habits * 7)) * 10)) : null
  };
}

const TaskCreate = z.object({
  title: z.string().trim().min(1).max(200),
  due_date: date.optional(),
  due_time: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM.").optional(),
  source: z.enum(["fitness", "money", "career", "custom"]).default("custom"),
  goal_id: z.uuid().optional()
});

tasksRouter.post("/tasks", async (req, res) => {
  const input = TaskCreate.parse(req.body);
  if (input.goal_id) {
    const g = await one("SELECT 1 FROM goals WHERE id = $1 AND user_id = $2", [input.goal_id, req.user.id]);
    if (!g) throw notFound("Goal not found.");
  }
  const profile = await getProfile(req.user.id);
  const task = await one(
    `INSERT INTO tasks (user_id, goal_id, source, title, due_date, due_time)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [
      req.user.id,
      input.goal_id ?? null,
      input.goal_id ? "goal" : input.source,
      input.title,
      input.due_date ?? todayIn(profile?.timezone),
      input.due_time ?? null
    ]
  );
  track(req.user.id, "task.created", { source: task.source });
  res.status(201).json({ task });
});

tasksRouter.patch("/tasks/:id", async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw notFound("Task not found.");
  const input = z
    .object({ done: z.boolean(), title: z.string().trim().min(1).max(200), due_date: date })
    .partial()
    .strict()
    .parse(req.body);
  const sets = [];
  const params = [req.params.id, req.user.id];
  if (input.done !== undefined) sets.push(input.done ? "done_at = coalesce(done_at, now())" : "done_at = NULL");
  if (input.title !== undefined) sets.push(`title = $${params.push(input.title)}`);
  if (input.due_date !== undefined) sets.push(`due_date = $${params.push(input.due_date)}`);
  if (!sets.length) throw badRequest("Nothing to update.");
  const task = await one(`UPDATE tasks SET ${sets.join(", ")} WHERE id = $1 AND user_id = $2 RETURNING *`, params);
  if (!task) throw notFound("Task not found.");
  if (input.done === true) track(req.user.id, "task.completed", { source: task.source });
  res.json({ task });
});

tasksRouter.delete("/tasks/:id", async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw notFound("Task not found.");
  const r = await query("DELETE FROM tasks WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
  if (!r.rowCount) throw notFound("Task not found.");
  res.status(204).end();
});
