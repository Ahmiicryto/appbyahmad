import { Router } from "express";
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { addDays, todayIn } from "../lib/dates.js";
import { badRequest, notFound } from "../lib/errors.js";
import { track } from "../services/activity.js";

// Sleep tracker: "going to sleep" and "I'm awake" are kept on the phone; the finished night is saved here.
export const sleepRouter = Router();
sleepRouter.use(requireAuth);

const tz = async (userId) => (await one("SELECT timezone FROM profiles WHERE user_id = $1", [userId]))?.timezone || "UTC";
const hours = (r) => (new Date(r.end_at) - new Date(r.start_at)) / 3600000;

export async function sleepSummary(userId, today, days = 7, zone = "UTC") {
  const { rows } = await query(
    "SELECT id, start_at, end_at, day::text AS day, quality, note FROM sleep_logs WHERE user_id = $1 AND day > $2::date - $3::int AND day <= $2::date ORDER BY day",
    [userId, today, days]
  );
  const nights = rows.length;
  const avg = nights ? rows.reduce((s, r) => s + hours(r), 0) / nights : null;
  const rated = rows.filter((r) => r.quality);
  // Consistency: how much bedtimes vary (minutes of standard deviation), lower is better.
  const bed = rows.map((r) => {
    const [h, min] = new Date(r.start_at).toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number);
    const m = (h % 24) * 60 + min;
    return m < 12 * 60 ? m + 24 * 60 : m; // after-midnight bedtimes count as late, not early
  });
  const mean = bed.length ? bed.reduce((a, b) => a + b, 0) / bed.length : 0;
  const spread = bed.length > 1 ? Math.round(Math.sqrt(bed.reduce((s, b) => s + (b - mean) ** 2, 0) / bed.length)) : null;
  return {
    nights,
    avg_hours: avg == null ? null : Math.round(avg * 10) / 10,
    avg_quality: rated.length ? Math.round((rated.reduce((s, r) => s + r.quality, 0) / rated.length) * 10) / 10 : null,
    bedtime_spread_min: spread,
    // One entry per day of the window, oldest first, hours or null.
    days: Array.from({ length: days }, (_, i) => {
      const d = addDays(today, i - (days - 1));
      const r = rows.find((x) => x.day === d);
      return { day: d, hours: r ? Math.round(hours(r) * 10) / 10 : null, quality: r?.quality ?? null };
    })
  };
}

sleepRouter.get("/", async (req, res) => {
  const zone = await tz(req.user.id);
  const today = todayIn(zone);
  const { rows } = await query(
    "SELECT id, start_at, end_at, day::text AS day, quality, note FROM sleep_logs WHERE user_id = $1 ORDER BY day DESC, end_at DESC LIMIT 30",
    [req.user.id]
  );
  res.json({ today, logs: rows.map((r) => ({ ...r, hours: Math.round(hours(r) * 10) / 10 })), week: await sleepSummary(req.user.id, today, 7, zone) });
});

const Body = z
  .object({
    start_at: z.iso.datetime({ offset: true }),
    end_at: z.iso.datetime({ offset: true }),
    quality: z.number().int().min(1).max(5).nullable().optional(),
    note: z.string().trim().max(300).nullable().optional()
  })
  .strict();

sleepRouter.post("/", async (req, res) => {
  const b = Body.parse(req.body ?? {});
  const start = new Date(b.start_at);
  const end = new Date(b.end_at);
  if (end <= start) throw badRequest("Wake-up time must be after bedtime.", "bad_range");
  if (end - start > 18 * 3600000) throw badRequest("That's more than 18 hours. Check the times.", "too_long");
  if (end - start < 10 * 60000) throw badRequest("That's under 10 minutes, so it wasn't saved.", "too_short");
  if (end > new Date(Date.now() + 5 * 60000)) throw badRequest("Wake-up time can't be in the future.", "future");
  const zone = await tz(req.user.id);
  const day = end.toLocaleDateString("en-CA", { timeZone: zone });
  const row = await one(
    "INSERT INTO sleep_logs (user_id, start_at, end_at, day, quality, note) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, start_at, end_at, day::text AS day, quality, note",
    [req.user.id, start, end, day, b.quality ?? null, b.note || null]
  );
  track(req.user.id, "sleep.logged", { hours: Math.round(hours(row)) });
  res.status(201).json({ log: { ...row, hours: Math.round(hours(row) * 10) / 10 }, week: await sleepSummary(req.user.id, todayIn(zone), 7, zone) });
});

sleepRouter.delete("/:id", async (req, res) => {
  const r = await one("DELETE FROM sleep_logs WHERE id::text = $1 AND user_id = $2 RETURNING id", [req.params.id, req.user.id]);
  if (!r) throw notFound("Night not found.");
  res.status(204).end();
});
