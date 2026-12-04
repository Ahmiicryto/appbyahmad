import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { useTheme } from "../lib/AppContext";
import { back } from "../lib/nav";
import { fontFor, FONT } from "../theme/fonts";
import { alpha } from "../theme/themes";
import { Icon } from "./icons";

// Elauxi UI kit. Spacing runs on a 4pt grid: 4 · 8 · 12 · 16 · 20 · 24 · 32.
// Screens use 20pt side margins and 14pt between blocks; cards use 16pt padding and 22pt corners.
export const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
export const WEB_GLASS = Platform.OS === "web" ? { backdropFilter: "blur(22px) saturate(160%)", WebkitBackdropFilter: "blur(22px) saturate(160%)" } : null;
export const TAB_BAR_SPACE = 112;
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };
export const RADIUS = { field: 14, button: 16, card: 22, sheet: 28 };

// ---------------------------------------------------------------- taps

// Ignores repeat taps: while an async handler is running, and for `ms` after any tap.
// Stops double submits, double navigation and double toggles everywhere it's used.
export function useGuardedPress(onPress, ms = 500) {
  const busy = useRef(false);
  const ref = useRef(onPress);
  ref.current = onPress;
  return useCallback((...args) => {
    if (busy.current || !ref.current) return;
    busy.current = true;
    let result;
    try {
      result = ref.current(...args);
    } catch (err) {
      busy.current = false;
      throw err;
    }
    const release = () => setTimeout(() => (busy.current = false), ms);
    if (result && typeof result.then === "function") result.then(release, release);
    else release();
  }, [ms]);
}

// Drop-in Pressable with the double-tap guard.
export function Tap({ onPress, guard = 450, ...rest }) {
  const press = useGuardedPress(onPress, guard);
  return <Pressable {...rest} onPress={onPress ? press : undefined} />;
}

// Springs down slightly while pressed. Wraps anything tappable.
// Sizing and placement go on the outer pressable so it takes part in its parent's layout.
const OUTER = ["width", "minWidth", "maxWidth", "flex", "flexGrow", "flexShrink", "flexBasis", "alignSelf", "margin", "marginTop", "marginBottom", "marginLeft", "marginRight", "marginHorizontal", "marginVertical", "position", "top", "left", "right", "bottom"];
export function PressScale({ children, style, to = 0.97, ...rest }) {
  const a = useRef(new Animated.Value(1)).current;
  const spring = (v) => Animated.spring(a, { toValue: v, friction: 7, tension: 260, useNativeDriver: true }).start();
  const flat = StyleSheet.flatten(style) || {};
  const outer = {};
  const inner = {};
  for (const [k, v] of Object.entries(flat)) (OUTER.includes(k) ? outer : inner)[k] = v;
  return (
    <Tap {...rest} style={outer} onPressIn={() => spring(to)} onPressOut={() => spring(1)}>
      <Animated.View style={[inner, (outer.flex || outer.width || outer.flexGrow) && { flexGrow: 1 }, { transform: [{ scale: a }] }]}>{children}</Animated.View>
    </Tap>
  );
}

// ---------------------------------------------------------------- background

// Flat page colour with one soft wash of the accent at the top, like light on snow or dunes.
export function GlassBackground() {
  const t = useTheme();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]}>
      <LinearGradient colors={[t.glow, alpha(t.bg, 0)]} start={{ x: 0.8, y: 0 }} end={{ x: 0.3, y: 0.55 }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

export function Screen({ children, scroll = true, padded = true, edges = ["top"], tabBar = false, footer, background }) {
  const t = useTheme();
  const body = padded ? { paddingHorizontal: SPACE.xl, paddingTop: SPACE.md, gap: 14, paddingBottom: tabBar ? TAB_BAR_SPACE : 32 } : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {background ?? <GlassBackground />}
      <SafeAreaView edges={edges} style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
        ) : (
          <View style={[{ flex: 1 }, body]}>{children}</View>
        )}
        {footer}
      </SafeAreaView>
    </View>
  );
}

// ---------------------------------------------------------------- text

// [size, weight, serif, lineHeight]
const SIZES = {
  display: [36, "500", true, 42],
  h1: [28, "500", true, 34],
  h2: [19, "700", false, 25],
  h3: [16, "700", false, 22],
  body: [15, "400", false, 22],
  small: [13, "500", false, 18],
  tiny: [12, "500", false, 16],
  score: [36, "700", false, 40]
};

// Text in the app's type scale. `serif` switches to Playfair Display; `italic` with serif gives the highlight style.
export function T({ v = "body", color, muted, serif, italic, style, children, ...rest }) {
  const t = useTheme();
  const [size, weight, isSerif, lh] = SIZES[v] ?? SIZES.body;
  const flat = StyleSheet.flatten(style) || {};
  const useSerif = serif ?? isSerif;
  const w = flat.fontWeight ?? weight;
  const fs = flat.fontSize ?? size;
  return (
    <Text
      style={[
        { fontSize: size, lineHeight: lh, color: color || (muted ? t.muted : t.text), letterSpacing: useSerif ? -0.2 : size >= 20 ? -0.3 : 0 },
        style,
        // Each weight is a separate family; fontWeight itself is reset so Android doesn't fall back to the system font.
        { fontFamily: fontFor(w, useSerif, italic), fontWeight: "normal", fontStyle: "normal", ...(flat.fontSize && !flat.lineHeight ? { lineHeight: Math.round(fs * (useSerif ? 1.18 : 1.4)) } : null) }
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}

// Italic Playfair highlight inside a heading: <T v="h1">Welcome back, <Em>beautifully.</Em></T>
export function Em({ children, color, size }) {
  const t = useTheme();
  return <Text style={{ fontFamily: FONT.serifItalic, color: color || t.em, ...(size ? { fontSize: size } : null) }}>{children}</Text>;
}

// Section heading: title with an optional action on the right.
export function SectionTitle({ title, action, onAction, sub }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: SPACE.sm }}>
      <T v="h2" style={{ fontSize: 18 }}>{title}</T>
      {action ? (
        <Tap onPress={onAction} hitSlop={10} accessibilityRole="button"><T v="small" color={t.ink} style={{ fontWeight: "600" }}>{action}</T></Tap>
      ) : sub ? (
        <T v="tiny" muted>{sub}</T>
      ) : null}
    </View>
  );
}

// Muted, palette-friendly tones for areas, habits and exercises: [light, deep].
export const TONES = {
  violet: ["#CFC6F0", "#8577C2"], blue: ["#C6DDEC", "#5F8FB0"], green: ["#BCE1D2", "#4F947C"],
  amber: ["#F1DCAE", "#B98C3E"], pink: ["#EDC6CC", "#B06F79"], indigo: ["#C7CBEE", "#6A71B5"],
  lime: ["#D7E6B4", "#7F9A4C"], cyan: ["#C0E3E8", "#4E96A2"], orange: ["#F2CBAE", "#BC7447"],
  red: ["#F1B9B9", "#AE5353"], slate: ["#D3E0E9", "#647D91"]
};

// Icon on a tinted tile in its tone. Name kept from the earlier 3D style so every screen picks this up.
export function Icon3D({ name, tone = "slate", size = 44 }) {
  const t = useTheme();
  const [light, deep] = TONES[tone] ?? TONES.slate;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: alpha(t.dark ? light : deep, t.dark ? 0.16 : 0.13), borderWidth: 1, borderColor: alpha(t.dark ? light : deep, 0.22), alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} color={t.dark ? light : deep} size={size * 0.48} strokeWidth={1.9} />
    </View>
  );
}

// Icon in a soft rounded tile, used for list rows.
export function IconTile({ name, color, size = 36 }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: t.soft, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} color={color || t.ink} size={size * 0.5} />
    </View>
  );
}

// Small label above a group. Sentence case, no tracking.
export const Overline = ({ children, color }) => {
  const t = useTheme();
  return <T v="tiny" color={color || t.muted} style={{ fontWeight: "600" }}>{children}</T>;
};

// ---------------------------------------------------------------- surfaces

// Solid surface with a hairline border. (Named Glass for history; the new look is opaque cards.)
export function Glass({ children, style, radius = 20, strong, border }) {
  const t = useTheme();
  const flat = StyleSheet.flatten(style) || {};
  const r = flat.borderRadius ?? radius;
  return (
    <View
      style={[
        {
          borderRadius: r,
          borderWidth: 1,
          borderColor: border || t.line,
          backgroundColor: strong ? t.s2 : t.card,
          overflow: "hidden",
          shadowColor: t.dark ? "#000" : t.text,
          shadowOpacity: t.dark ? 0.22 : 0.06,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: t.dark ? 0 : 1
        },
        style
      ]}
    >
      {children}
    </View>
  );
}

export function Card({ children, style, highlight, strong }) {
  return (
    <Glass radius={RADIUS.card} border={highlight} strong={strong} style={[{ padding: SPACE.lg, gap: 10 }, style]}>
      {children}
    </Glass>
  );
}

// Fades and slides content up on mount; stagger with `delay`.
export function Rise({ delay = 0, children, style, distance = 16 }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 600, delay, easing: EASE, useNativeDriver: true }).start();
  }, [a, delay]);
  return (
    <Animated.View style={[style, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// Gentle up-and-down drift for decorative things (Lumi, hero art).
export function Float({ children, style, distance = 6, duration = 2600 }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [a, duration]);
  return <Animated.View style={[style, { transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -distance] }) }] }]}>{children}</Animated.View>;
}

// ---------------------------------------------------------------- controls

export function Button({ title, onPress, variant = "primary", disabled, busy, style, accessibilityLabel, icon, iconRight, small }) {
  const t = useTheme();
  const press = useGuardedPress(onPress, 400);
  const a = useRef(new Animated.Value(1)).current;
  const spring = (v) => Animated.spring(a, { toValue: v, friction: 7, tension: 280, useNativeDriver: true }).start();
  const primary = variant === "primary";
  const danger = variant === "danger";
  const fg = primary ? t.onAcc : danger ? t.bad : t.text;
  const h = small ? 40 : 52;
  const r = small ? 12 : RADIUS.button;
  const inner = busy ? (
    <ActivityIndicator color={fg} />
  ) : (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {icon ? <Icon name={icon} color={fg} size={small ? 16 : 18} strokeWidth={2} /> : null}
      <T v={small ? "small" : "h3"} color={fg} style={{ fontWeight: "700", fontSize: small ? 14 : 16 }}>{title}</T>
      {iconRight ? <Icon name={iconRight} color={fg} size={small ? 16 : 18} strokeWidth={2} /> : null}
    </View>
  );
  return (
    <Pressable
      onPress={press}
      onPressIn={() => spring(0.975)}
      onPressOut={() => spring(1)}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      accessibilityLabel={accessibilityLabel || title}
      style={[{ opacity: disabled ? 0.45 : 1 }, style]}
    >
      <Animated.View
        style={[
          { minHeight: h, borderRadius: r, alignItems: "center", justifyContent: "center", paddingHorizontal: small ? 14 : 20, transform: [{ scale: a }] },
          primary
            ? { backgroundColor: t.acc, shadowColor: t.acc, shadowOpacity: disabled ? 0 : t.dark ? 0.25 : 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: disabled ? 0 : 3 }
            : { backgroundColor: t.s1, borderWidth: 1, borderColor: danger ? t.bad : t.line }
        ]}
      >
        {inner}
      </Animated.View>
    </Pressable>
  );
}

export function Field({ label, error, style, icon, right, valid, inputStyle, ...input }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const border = error ? t.bad : focused ? t.pbd : valid ? alpha(t.good, 0.6) : t.line;
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? <T v="tiny" color={t.sub} style={{ fontWeight: "600" }}>{label}</T> : null}
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 50, paddingHorizontal: 14, gap: 10, borderRadius: RADIUS.field, borderWidth: 1, borderColor: border, backgroundColor: t.s1 }}>
        {icon ? <Icon name={icon} color={focused ? t.ink : t.muted} size={19} /> : null}
        <TextInput
          placeholderTextColor={t.muted}
          accessibilityLabel={label || input.placeholder}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={[{ flex: 1, minHeight: 48, color: t.text, fontSize: 15, fontFamily: FONT.medium }, Platform.OS === "web" && { outlineStyle: "none" }, inputStyle]}
        />
        {right}
      </View>
      {error ? <T v="small" color={t.bad} style={{ fontWeight: "600" }}>{error}</T> : null}
    </View>
  );
}

// Style for raw TextInputs outside Field, so every input uses the same font.
export const inputFont = { fontFamily: FONT.medium, fontSize: 15 };

export function IconButton({ onPress, label, children, size = 40 }) {
  const t = useTheme();
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} to={0.92}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: t.line, backgroundColor: t.s1, alignItems: "center", justifyContent: "center" }}>
      {children}
    </PressScale>
  );
}

export function Chevron({ color, dir = "left", size = 20 }) {
  const d = { left: "M15 18l-6-6 6-6", right: "M9 6l6 6-6 6", down: "M6 9l6 6 6-6", up: "M6 15l6-6 6 6" }[dir];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Round back button + serif title + optional right side.
export function Header({ title, right, onBack }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}>
      <IconButton label="Back" onPress={onBack || (() => back())}>
        <Chevron color={t.text} size={18} />
      </IconButton>
      <T v="h1" style={{ flex: 1, fontSize: 24 }} numberOfLines={1}>{title}</T>
      {right}
    </View>
  );
}

export function Pill({ children, color, bg, icon, style }) {
  const t = useTheme();
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: bg || t.soft, alignSelf: "flex-start" }, style]}>
      {icon ? <Icon name={icon} color={color || t.ink} size={12} strokeWidth={2} /> : null}
      <T v="tiny" color={color || t.ink} style={{ fontWeight: "600" }}>{children}</T>
    </View>
  );
}

export function Toggle({ value, onChange, label, disabled }) {
  const t = useTheme();
  const a = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(a, { toValue: value ? 1 : 0, friction: 8, tension: 120, useNativeDriver: false }).start();
  }, [a, value]);
  return (
    <Pressable
      onPress={useGuardedPress(() => !disabled && onChange(!value), 250)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: Boolean(value), disabled: Boolean(disabled) }}
      hitSlop={8}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: a.interpolate({ inputRange: [0, 1], outputRange: [t.track, t.acc] }), justifyContent: "center" }}>
        <Animated.View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: value ? t.onAcc : "#FFFFFF", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [3, 23] }) }] }} />
      </Animated.View>
    </Pressable>
  );
}

// Square check that pops when ticked.
export function CheckBox({ checked, size = 22 }) {
  const t = useTheme();
  const a = useRef(new Animated.Value(checked ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(a, { toValue: checked ? 1 : 0, friction: 5, tension: 220, useNativeDriver: true }).start();
  }, [a, checked]);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, borderWidth: 1.5, borderColor: checked ? t.acc : t.hi, backgroundColor: checked ? t.acc : "transparent", alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ opacity: a, transform: [{ scale: a }] }}>
        <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24"><Path d="M5 12.5l4.5 4.5L19 7.5" stroke={t.onAcc} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
      </Animated.View>
    </View>
  );
}

export function Checkbox({ checked, onChange, children }) {
  return (
    <Tap guard={250} onPress={() => onChange(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(checked) }} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", minHeight: 44, paddingVertical: 4 }}>
      <View style={{ marginTop: 1 }}><CheckBox checked={checked} /></View>
      <View style={{ flex: 1 }}>{children}</View>
    </Tap>
  );
}

// Segmented control: [{ value, label, icon, badge }]
export function Segmented({ options, value, onChange, label }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", padding: 4, gap: 4, borderRadius: 18, backgroundColor: t.s1, borderWidth: 1, borderColor: t.line }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: sel }}
            style={{ flex: 1, minHeight: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, backgroundColor: sel ? t.acc : "transparent" }}
          >
            {o.icon ? <Icon name={o.icon} color={sel ? t.onAcc : t.muted} size={15} /> : null}
            <T v="small" color={sel ? t.onAcc : t.text} style={{ fontWeight: "600" }}>{o.label}</T>
            {o.badge ? <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: sel ? alpha(t.onAcc, 0.15) : t.soft }}><T v="tiny" color={sel ? t.onAcc : t.ink} style={{ fontWeight: "700", fontSize: 11 }}>{o.badge}</T></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// Elauxi app icon as a rounded tile.
const LOGO = require("../../assets/logo.png");
export function Logo({ size = 40 }) {
  return <Image source={LOGO} accessibilityLabel="Elauxi" style={{ width: size, height: size, borderRadius: size * 0.24 }} />;
}

// Mountain chevron + ELAUXI wordmark, as in the brand mockups.
export function Wordmark({ size = 17, color, mark = true }) {
  const t = useTheme();
  const c = color || t.text;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="Elauxi" style={{ flexDirection: "row", alignItems: "center", gap: size * 0.6 }}>
      {mark && (
        <Svg width={size * 2.2} height={size * 1.3} viewBox="0 0 40 24" fill="none">
          <Path d="M2 22L18 3l20 19" stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M11 22l7-8 5 5" stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      )}
      <Text style={{ fontFamily: FONT.semibold, fontSize: size * 0.82, letterSpacing: size * 0.32, color: c }}>ELAUXI</Text>
    </View>
  );
}

// Photo, emoji, or initials.
export function Avatar({ profile, size = 46, ring }) {
  const t = useTheme();
  const a = profile?.avatar;
  const isPhoto = typeof a === "string" && a.startsWith("data:image/");
  const initials = (profile?.name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  const inner = size - (ring ? 8 : 0);
  const body = isPhoto ? (
    <Image source={{ uri: a }} style={{ width: inner, height: inner, borderRadius: inner / 2 }} accessibilityIgnoresInvertColors />
  ) : a ? (
    <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: t.soft, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: inner * 0.5 }}>{a}</Text>
    </View>
  ) : (
    <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: t.acc, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: inner * 0.36, fontFamily: FONT.bold, color: t.onAcc }}>{initials}</Text>
    </View>
  );
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={profile?.name ? `${profile.name}'s photo` : "Profile photo"} style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", borderWidth: ring ? 2 : 0, borderColor: t.ink }}>
      {body}
    </View>
  );
}

// ---------------------------------------------------------------- data viz

// Progress ring that draws itself in. `value` is 0-100.
export function Ring({ size = 108, stroke = 10, value = 0, color, children, delay = 150, label, continuous }) {
  const t = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const to = Math.max(0, Math.min(100, value));
    // Timers move smoothly from where they are; everything else draws in from zero.
    if (continuous) {
      Animated.timing(a, { toValue: to, duration: 900, easing: Easing.linear, useNativeDriver: false }).start();
      return;
    }
    a.setValue(0);
    Animated.timing(a, { toValue: to, duration: 1300, delay, easing: EASE, useNativeDriver: false }).start();
  }, [a, value, delay, continuous]);
  return (
    <View style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color || t.ink}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={a.interpolate({ inputRange: [0, 100], outputRange: [c, 0] })}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>{children}</View>
    </View>
  );
}

// Half-circle gauge that sweeps in, for the Life Score. `value` is 0-100.
export function Arc({ width = 84, stroke = 9, value = 0, color, delay = 300 }) {
  const t = useTheme();
  const r = (width - stroke) / 2;
  const h = r + stroke;
  const len = Math.PI * r;
  const d = `M ${stroke / 2} ${r + stroke / 2} A ${r} ${r} 0 0 1 ${width - stroke / 2} ${r + stroke / 2}`;
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    a.setValue(0);
    Animated.timing(a, { toValue: Math.max(0, Math.min(100, value)), duration: 1400, delay, easing: EASE, useNativeDriver: false }).start();
  }, [a, value, delay]);
  return (
    <Svg width={width} height={h} accessible={false}>
      <Path d={d} stroke={t.track} strokeWidth={stroke} strokeLinecap="round" fill="none" />
      <AnimatedPath d={d} stroke={color || t.acc} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={`${len} ${len}`} strokeDashoffset={a.interpolate({ inputRange: [0, 100], outputRange: [len, 0] })} />
    </Svg>
  );
}

// Horizontal bar that grows in. `value` is 0-100.
export function Bar({ value = 0, color, height = 6, delay = 200 }) {
  const t = useTheme();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: Math.max(0, Math.min(100, value)), duration: 1100, delay, easing: EASE, useNativeDriver: false }).start();
  }, [a, value, delay]);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: t.track, overflow: "hidden" }}>
      <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color || t.acc, width: a.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) }} />
    </View>
  );
}

// Rounded choice chip. Selected chips fill with the accent and show a tick.
export function Chip({ label, selected, onPress, accessibilityRole = "radio", icon }) {
  const t = useTheme();
  return (
    <PressScale guard={250} onPress={onPress} accessibilityRole={accessibilityRole} accessibilityState={{ selected: Boolean(selected), checked: Boolean(selected) }} to={0.94}
      style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: selected ? t.acc : t.hi, backgroundColor: selected ? t.acc : "transparent" }}>
      {selected ? <Icon name="check" color={t.onAcc} size={14} strokeWidth={2.6} /> : icon ? <Icon name={icon} color={t.muted} size={15} /> : null}
      <T v="small" color={selected ? t.onAcc : t.text} style={{ fontWeight: "600" }}>{label}</T>
    </PressScale>
  );
}

export function ErrorBox({ error, onRetry }) {
  const t = useTheme();
  if (!error) return null;
  return (
    <Card highlight={alpha(t.bad, 0.5)}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Icon name="alert" color={t.bad} size={18} />
        <T color={t.bad} style={{ fontWeight: "500", flex: 1 }}>{error.message}</T>
      </View>
      {onRetry && <Button title="Try again" variant="secondary" onPress={onRetry} />}
    </Card>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.bg, padding: 40 }}>
      <GlassBackground />
      <ActivityIndicator color={t.ink} />
    </View>
  );
}
