import { Router } from "express";
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { todayIn } from "../lib/dates.js";
import { track } from "../services/activity.js";

// Finished focus sessions. Each one is also a done task, so it counts toward the Life Score.
export const focusRouter = Router();
focusRouter.use(requireAuth);

const today = async (userId) => todayIn((await one("SELECT timezone FROM profiles WHERE user_id = $1", [userId]))?.timezone || "UTC");

async function summary(userId, day) {
  return one(
    `SELECT count(*) FILTER (WHERE day = $2)::int AS today_sessions,
            coalesce(sum(minutes) FILTER (WHERE day = $2), 0)::int AS today_minutes,
            coalesce(sum(minutes) FILTER (WHERE day > $2::date - 7), 0)::int AS week_minutes
       FROM focus_sessions WHERE user_id = $1 AND day > $2::date - 7`,
    [userId, day]
  );
}

focusRouter.get("/", async (req, res) => res.json(await summary(req.user.id, await today(req.user.id))));

focusRouter.post("/", async (req, res) => {
  const b = z.object({ minutes: z.number().int().min(1).max(240), label: z.string().trim().max(60).nullable().optional() }).strict().parse(req.body ?? {});
  const day = await today(req.user.id);
  await query("INSERT INTO focus_sessions (user_id, minutes, label, day) VALUES ($1, $2, $3, $4)", [req.user.id, b.minutes, b.label || null, day]);
  await query("INSERT INTO tasks (user_id, source, title, due_date, done_at) VALUES ($1, 'custom', $2, $3, now())", [
    req.user.id,
    `Focus: ${b.label || "Deep work"} (${b.minutes} min)`.slice(0, 200),
    day
  ]);
  track(req.user.id, "focus.completed", { minutes: b.minutes });
  res.status(201).json(await summary(req.user.id, day));
});
