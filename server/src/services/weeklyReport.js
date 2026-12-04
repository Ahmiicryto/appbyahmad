// Weekly AI report: what the person got done this week (tasks, workouts, habits, sleep, focus, journal, Life Score)
// plus Lumi's review. Made on demand from the app, and automatically on Sunday evening with a notification.
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { addDays, todayIn } from "../lib/dates.js";
import { logger } from "../logger.js";
import { habitStats } from "../routes/habits.js";
import { sleepSummary } from "../routes/sleep.js";
import { COACH_STYLE, askStructured, userContext } from "./ai.js";
import { aiConfigured } from "./aiProvider.js";
import { builtinReview } from "./builtinCoach.js";
import { lifeScore } from "./lifeScore.js";
import { notifyUser } from "./notify.js";

export const Review = z.object({
  headline: z.string(),
  wins: z.array(z.string()),
  patterns: z.array(z.string()),
  next_week: z.array(z.string())
});

// Monday of the week that contains `today`.
export const weekStart = (today) => {
  const d = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(today, -((d + 6) % 7));
};

// Numbers for the week so far (Monday to today), with last week's Life Score for comparison.
export async function weeklyStats(userId, today, zone = "UTC") {
  const from = weekStart(today);
  const [tasks, workouts, journal, focus, habits, checks, sleep, score, lastScore] = await Promise.all([
    one("SELECT count(*)::int AS total, count(done_at)::int AS done FROM tasks WHERE user_id = $1 AND due_date BETWEEN $2 AND $3", [userId, from, today]),
    one("SELECT count(*)::int AS n, coalesce(sum(duration_sec), 0)::int AS sec FROM workout_logs WHERE user_id = $1 AND day BETWEEN $2 AND $3", [userId, from, today]),
    one("SELECT count(*)::int AS n FROM journal_entries WHERE user_id = $1 AND (created_at AT TIME ZONE $4)::date BETWEEN $2 AND $3", [userId, from, today, zone]),
    one("SELECT coalesce(sum(minutes), 0)::int AS min, count(*)::int AS n FROM focus_sessions WHERE user_id = $1 AND day BETWEEN $2 AND $3", [userId, from, today]),
    query("SELECT id, title, days FROM habits WHERE user_id = $1 AND NOT archived", [userId]).then((r) => r.rows),
    query("SELECT c.habit_id, c.day::text AS day FROM habit_checks c JOIN habits h ON h.id = c.habit_id WHERE h.user_id = $1 AND c.day > $2::date - 400", [userId, today]).then((r) => r.rows),
    sleepSummary(userId, today, 7, zone),
    lifeScore(userId, today),
    lifeScore(userId, addDays(from, -1))
  ]);
  const habitRates = habits.map((h) => {
    const set = new Set(checks.filter((c) => c.habit_id === h.id).map((c) => c.day));
    const s = habitStats(h.days ?? [0, 1, 2, 3, 4, 5, 6], set, today);
    return { name: h.title, rate7: s.rate7, streak: s.streak };
  });
  const best = [...habitRates].sort((a, b) => b.streak - a.streak)[0];
  return {
    from,
    to: today,
    tasks_done: tasks.done,
    tasks_total: tasks.total,
    workouts: workouts.n,
    workout_minutes: Math.round(workouts.sec / 60),
    habits_rate: habitRates.length ? Math.round(habitRates.reduce((s, h) => s + h.rate7, 0) / habitRates.length) : null,
    best_habit: best && best.streak > 0 ? { name: best.name, streak: best.streak } : null,
    sleep_avg_hours: sleep.avg_hours,
    sleep_nights: sleep.nights,
    focus_minutes: focus.min,
    focus_sessions: focus.n,
    journal_entries: journal.n,
    life_score: score.score,
    life_score_delta: score.score - lastScore.score
  };
}

// Builds and saves the report. `useAi` false (or an AI failure) uses the built-in review.
export async function buildWeeklyReport(userId, { useAi = true, kind = "coach.weekly_review" } = {}) {
  const context = await userContext(userId);
  const zone = context.profile?.timezone || "UTC";
  const week = weekStart(context.today);
  const stats = await weeklyStats(userId, context.today, zone);
  let source = "builtin";
  let r;
  if (useAi) {
    try {
      r = await askStructured({
        userId,
        kind,
        schema: Review,
        effort: "medium",
        system: `${COACH_STYLE}
Write the user's weekly report from this week's numbers ("week_stats") and their tasks, goals, Life Score and moods.
"headline": one sentence capturing the week honestly and kindly.
"wins": 2-3 specific things that went well, using the numbers (tasks done, workouts, focus minutes, sleep, habits).
"patterns": 1-3 observations (e.g. sleep vs. energy, which areas slipped, mood trends) without blame.
"next_week": 3 concrete focus points for next week.
If there is little data, say so briefly and make "next_week" about building the habit of planning.`,
        content: `Write my weekly report.\n\n${JSON.stringify({ ...context, week_stats: stats })}`
      });
      source = "ai";
    } catch (err) {
      if (kind.startsWith("coach.") && !["ai_failed", "ai_busy", "ai_unavailable"].includes(err?.code)) throw err;
      logger.warn({ err: err.message }, "weekly report: AI failed, using built-in review");
    }
  }
  if (!r) r = builtinReview(context, stats);
  const data = { headline: r.headline, wins: r.wins.slice(0, 3), patterns: r.patterns.slice(0, 3), next_week: r.next_week.slice(0, 3) };
  const saved = await one(
    `INSERT INTO ai_reviews (user_id, week_start, data, stats) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, week_start) DO UPDATE SET data = EXCLUDED.data, stats = EXCLUDED.stats, created_at = now()
     RETURNING created_at, notified_at`,
    [userId, week, data, stats]
  );
  return { week_start: week, review: { ...data, created_at: saved.created_at }, stats, source, notified_at: saved.notified_at };
}

// Sunday from 18:00 local time: make this week's report for active people who don't have one yet, and tell them once.
export async function sendDueReports(now = new Date()) {
  const { rows } = await query(
    `SELECT u.id, coalesce(p.timezone, 'UTC') AS tz
       FROM users u JOIN profiles p ON p.user_id = u.id
      WHERE u.status = 'active' AND u.last_seen_at > now() - interval '30 days'`
  );
  const useAi = await aiConfigured().catch(() => false);
  let sent = 0;
  for (const u of rows) {
    let local;
    try {
      local = new Intl.DateTimeFormat("en-US", { timeZone: u.tz, weekday: "short", hour: "numeric", hour12: false }).formatToParts(now);
    } catch {
      continue; // unknown timezone
    }
    const weekday = local.find((p) => p.type === "weekday")?.value;
    const hour = Number(local.find((p) => p.type === "hour")?.value);
    if (weekday !== "Sun" || hour < 18) continue;
    const week = weekStart(todayIn(u.tz));
    const existing = await one("SELECT notified_at FROM ai_reviews WHERE user_id = $1 AND week_start = $2", [u.id, week]);
    if (existing?.notified_at) continue;
    try {
      const report = await buildWeeklyReport(u.id, { useAi, kind: "report.weekly" });
      await notifyUser(u.id, { title: "Your weekly report is ready", body: report.review.headline.slice(0, 140), data: { url: "/report" }, kind: "reminder" });
      await query("UPDATE ai_reviews SET notified_at = now() WHERE user_id = $1 AND week_start = $2", [u.id, week]);
      sent++;
    } catch (err) {
      logger.warn({ err: err.message, userId: u.id }, "weekly report failed");
    }
  }
  return sent;
}

export function scheduleWeeklyReports(everyMs = 60 * 60 * 1000) {
  const run = () =>
    sendDueReports()
      .then((sent) => sent && logger.info({ sent }, "sent weekly reports"))
      .catch((err) => logger.warn({ err: err.message }, "weekly reports run failed"));
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, everyMs).unref();
}
