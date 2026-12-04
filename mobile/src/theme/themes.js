// Elauxi design tokens. Two colour families × light/dark. "Auto" follows the phone's setting.
//   Glacier (men, and the default): deep glacier navy, midnight cards, glacier-blue accents.
//   Maroon (women): deep maroon / burgundy with soft rose surfaces.
//
// Keys every screen relies on:
//   bg page · card solid surface · s1 inset/field fill · s2 raised surface · line hairline border
//   text · sub secondary text · muted tertiary text · acc primary button · onAcc text on primary
//   ink accent for icons/links · em italic serif highlight · soft tinted fill · track empty bar
//   pop / onPop light brand accent that reads on the dark chat and recommendation surfaces
//   c2 money · c3 fitness/good · c4 career/learning · bad · good · solid sheets and modals
const PALETTES = {
  glacier: {
    dark: {
      bg: "#0D1B26", card: "#193242", s1: "rgba(25,50,66,0.62)", s2: "#1E3A4C", line: "rgba(211,224,233,0.10)", hi: "rgba(211,224,233,0.20)",
      text: "#F5F7FA", sub: "#D3E0E9", muted: "#9FB4C3", acc: "#B4D5E7", onAcc: "#0D1B26", ink: "#B4D5E7", em: "#B4D5E7",
      soft: "rgba(180,213,231,0.13)", track: "rgba(211,224,233,0.12)", pbd: "rgba(180,213,231,0.55)", glow: "rgba(180,213,231,0.10)",
      secondary: "#345467", chat: "#193242", onChat: "#F5F7FA", recA: "#345467", recB: "#193242", onRec: "#F5F7FA",
      c2: "#E5C793", c3: "#9DD6C2", c4: "#C4B9EC", bad: "#F4A9A9", good: "#9DD6C2", solid: "#132A39", photo: "glacier", pop: "#B4D5E7", onPop: "#0D1B26"
    },
    light: {
      bg: "#F5F7FA", card: "#FFFFFF", s1: "rgba(211,224,233,0.45)", s2: "#FFFFFF", line: "rgba(13,27,38,0.08)", hi: "rgba(13,27,38,0.14)",
      text: "#0D1B26", sub: "#345467", muted: "#5A7183", acc: "#193242", onAcc: "#F5F7FA", ink: "#345467", em: "#345467",
      soft: "rgba(52,84,103,0.09)", track: "rgba(13,27,38,0.08)", pbd: "rgba(25,50,66,0.35)", glow: "rgba(52,84,103,0.07)",
      secondary: "#D3E0E9", chat: "#193242", onChat: "#F5F7FA", recA: "#345467", recB: "#193242", onRec: "#F5F7FA",
      c2: "#94621A", c3: "#1E7560", c4: "#5A4C9C", bad: "#B42318", good: "#1E7560", solid: "#FFFFFF", photo: "glacier", pop: "#B4D5E7", onPop: "#0D1B26"
    }
  },
  maroon: {
    dark: {
      bg: "#430D20", card: "#5A1A2F", s1: "rgba(112,38,56,0.42)", s2: "#64223A", line: "rgba(243,218,212,0.12)", hi: "rgba(243,218,212,0.22)",
      text: "#FFF3EF", sub: "#F3DAD4", muted: "#D9B3B6", acc: "#F3DAD4", onAcc: "#32151D", ink: "#DEB5B6", em: "#DEB5B6",
      soft: "rgba(222,181,182,0.15)", track: "rgba(243,218,212,0.14)", pbd: "rgba(243,218,212,0.5)", glow: "rgba(185,120,128,0.16)",
      secondary: "#702638", chat: "#5A1A2F", onChat: "#FFF3EF", recA: "#702638", recB: "#4E1428", onRec: "#FFF3EF",
      c2: "#F0CB8C", c3: "#A9D9C7", c4: "#D9C1F2", bad: "#FFB3B3", good: "#A9D9C7", solid: "#4D1226", photo: "maroon", pop: "#F3DAD4", onPop: "#32151D"
    },
    light: {
      bg: "#FFF3EF", card: "#F3DAD4", s1: "rgba(255,255,255,0.72)", s2: "#FFFFFF", line: "rgba(112,38,56,0.10)", hi: "rgba(112,38,56,0.18)",
      text: "#32151D", sub: "#5E3A45", muted: "#7A5560", acc: "#702638", onAcc: "#FFF3EF", ink: "#702638", em: "#702638",
      soft: "rgba(112,38,56,0.08)", track: "rgba(112,38,56,0.12)", pbd: "rgba(112,38,56,0.3)", glow: "rgba(185,120,128,0.10)",
      secondary: "#DEB5B6", chat: "#430D20", onChat: "#FFF3EF", recA: "#702638", recB: "#430D20", onRec: "#FFF3EF",
      c2: "#8F5A10", c3: "#2B735D", c4: "#664799", bad: "#B42318", good: "#2B735D", solid: "#FFF8F5", photo: "maroon", pop: "#F3DAD4", onPop: "#32151D"
    }
  }
};

// Saved profile.theme values: "male" | "female" | "neutral" (neutral = prefer not to say → Glacier).
export const familyFor = (themeKey) => (themeKey === "female" ? "maroon" : "glacier");

export function makeTheme(themeKey, mode) {
  const family = familyFor(themeKey);
  const dark = mode !== "light";
  return { ...PALETTES[family][dark ? "dark" : "light"], dark, family, mode: dark ? "dark" : "light" };
}

export const COLOR_CHOICES = [
  { key: "male", label: "Glacier", hex: "#B4D5E7", deep: "#0D1B26" },
  { key: "female", label: "Maroon", hex: "#702638", deep: "#430D20" }
];

// Adds transparency to a #RRGGBB colour.
export function alpha(hex, a) {
  if (typeof hex !== "string" || !hex.startsWith("#") || hex.length !== 7) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Colour per goal category / task source, so the same area always looks the same.
export const areaColor = (t, area) =>
  ({ fitness: t.c3, money: t.c2, career: t.c4, business: t.ink, learning: t.c4, goal: t.ink, custom: t.muted }[area] ?? t.ink);

// Icon per area, used in lists and tags.
export const areaIcon = (area) =>
  ({ fitness: "dumbbell", money: "wallet", career: "briefcase", business: "rocket", learning: "book", goal: "target", personal: "leaf", custom: "check" }[area] ?? "target");
