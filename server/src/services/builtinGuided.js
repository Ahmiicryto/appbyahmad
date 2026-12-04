// Built-in guided questions and planner, used when no AI provider is set up (or it's down).
// They follow a fixed script and build the final answer from what the person typed.

export const GUIDED_MIN = 3;
export const GUIDED_MAX = 7;

const SCRIPTS = {
  decision: [
    { text: "What are the options you're choosing between?", why: "Naming each option clearly makes it easier to compare them.", options: [] },
    { text: "What matters most to you in this choice?", why: "Your values decide which option is right for you.", options: ["Money", "Growth", "Peace of mind", "Time with people I love"] },
    { text: "What's the worst realistic outcome of each option?", why: "Seeing the downside plainly often makes it smaller.", options: [] },
    { text: "Imagine it's a year from now. Which choice would you regret not making?", why: "Regret is a strong signal of what you really want.", options: [] },
    { text: "How easy is this decision to undo?", why: "Reversible choices deserve a faster yes.", options: ["Easy to undo", "Hard to undo", "Can't undo"] }
  ],
  future: [
    { text: "Picture yourself five years from now on a good day. What are you doing?", why: "A clear picture gives the plan something to aim at.", options: [] },
    { text: "Which areas of life matter most for that future?", why: "We'll focus your plan on these.", options: ["Health", "Career", "Money", "Relationships", "Learning"] },
    { text: "What kind of person do you want to be known as?", why: "Lasting change starts with who you want to become.", options: [] },
    { text: "What's one thing holding you back right now?", why: "Your first step should remove the biggest blocker.", options: [] },
    { text: "How much time can you give this each week?", why: "A plan only works if it fits your real week.", options: ["1–2 hours", "3–5 hours", "6+ hours"] }
  ]
};

const clip = (s, n = 160) => {
  const t = String(s ?? "").trim().replace(/\s+/g, " ");
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

export function builtinGuided(kind, topic, answers) {
  const script = SCRIPTS[kind];
  if (answers.length < script.length) return { done: false, question: script[answers.length], result: null };
  const a = (i) => clip(answers[i]?.answer);
  if (kind === "decision") {
    const undo = (answers[4]?.answer || "").toLowerCase();
    const confidence = undo.includes("easy") ? 75 : undo.includes("can't") ? 55 : 65;
    return {
      done: true,
      question: null,
      result: {
        recommendation: `Lean toward the choice you said you'd regret not making: ${a(3)}`,
        confidence,
        summary: `You're deciding about "${clip(topic, 80)}". What matters most to you is ${a(1).toLowerCase() || "clear"}, so weigh each option against that first.`,
        reasons: [`It fits what matters most to you: ${a(1)}.`, "Long-term regret usually outweighs short-term discomfort.", `You've already named the options: ${a(0)}.`],
        risks: [`The downside you named: ${a(2)}.`, undo.includes("easy") ? "Low risk: you can change course if it doesn't work." : "This is hard to undo, so take a day before you commit."],
        next_steps: ["Write down the one fact that would change your mind, and check it this week.", "Talk it through with one person you trust.", "Set a date to decide and put it on your planner."]
      }
    };
  }
  return {
    done: true,
    question: null,
    result: {
      vision: a(0) || "A calmer, stronger and more focused version of you.",
      identity: a(2) ? `Someone known for being ${a(2).replace(/^(someone|a person) (who is )?/i, "")}` : "Someone who keeps promises to themselves.",
      focus_areas: String(answers[1]?.answer || "Health, Career").split(/,|and/).map((s) => clip(s, 30)).filter(Boolean).slice(0, 3),
      milestones: [
        { when: "In 3 months", title: `Make steady weekly time (${a(4) || "a few hours"}) for your future self.` },
        { when: "In 1 year", title: "Show clear progress in your top focus area." },
        { when: "In 5 years", title: clip(a(0), 90) || "Live the day you pictured." }
      ],
      first_step: a(3) ? `This week, take one small action against what's holding you back: ${a(3)}` : "This week, block one hour in your planner for your future self."
    }
  };
}

// Splits "run 5k, learn Spanish\nsave money" into separate goals.
const goalList = (text) =>
  String(text)
    .split(/\n|,|;|\band\b/)
    .map((s) => clip(s, 70))
    .filter((s) => s.length > 1)
    .slice(0, 8);

const SLOTS = ["morning", "afternoon", "evening"];

export function builtinPlan({ period, goals, hours_per_day = 1, start_date, addDays }) {
  const list = goalList(goals);
  const items = list.length ? list : ["Your main goal"];
  const perDay = hours_per_day >= 3 ? 3 : hours_per_day >= 1.5 ? 2 : 1;
  const minutes = Math.min(120, Math.max(15, Math.round((hours_per_day * 60) / perDay / 5) * 5));
  if (period === "week") {
    const days = Array.from({ length: 7 }, (_, d) => {
      const focus = items[d % items.length];
      const tasks = Array.from({ length: perDay }, (_, i) => {
        const g = items[(d + i) % items.length];
        const verb = d === 6 ? "Review progress on" : i === 0 ? "Work on" : "Make progress on";
        return { title: clip(`${verb} ${g.toLowerCase()}`, 80), minutes, time_of_day: SLOTS[i % 3] };
      });
      return { date: addDays(start_date, d), focus, tasks };
    });
    return { summary: `A steady week across ${items.length} goal${items.length > 1 ? "s" : ""}, about ${hours_per_day} hour${hours_per_day === 1 ? "" : "s"} a day, with a review on the last day.`, days };
  }
  const steps = ["Get started:", "Build the habit:", "Push further:", "Review and reset:"];
  const weeks = steps.map((step, w) => ({
    week: w + 1,
    start_date: addDays(start_date, w * 7),
    focus: `${step} ${items[w % items.length]}`,
    tasks: items.slice(0, 3).flatMap((g, i) => [
      { title: clip(`${w === 3 ? "Review" : "Work on"} ${g.toLowerCase()}`, 80), minutes, day: 1 + i * 2 },
      ...(w < 3 ? [{ title: clip(`Practise ${g.toLowerCase()}`, 80), minutes, day: 2 + i * 2 }] : [])
    ])
  }));
  return { summary: `A four-week plan: start small, build the habit, push further, then review. About ${hours_per_day} hour${hours_per_day === 1 ? "" : "s"} a day.`, weeks };
}
