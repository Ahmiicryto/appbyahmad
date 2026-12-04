import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Defs, Ellipse, Path, RadialGradient, Stop, Circle } from "react-native-svg";
import { useTheme } from "../lib/AppContext";

const COLORS = {
  glacier: { mid: "#E6F0F6", edge: "#9FBFD2", eye: "#0D1B26", shadow: "#000000" },
  maroon: { mid: "#FBE6E2", edge: "#DEB5B6", eye: "#32151D", shadow: "#430D20" }
};

// Lumi, the Elauxi coach: a soft glowing sphere with two eyes that blink, floating gently.
export function Lumi({ size = 56, smile = false, float = true, family }) {
  const t = useTheme();
  const c = COLORS[family || t.family] ?? COLORS.glacier;
  const bob = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loops = [];
    if (float) {
      loops.push(Animated.loop(Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ])));
    }
    loops.push(Animated.loop(Animated.sequence([
      Animated.delay(3600),
      Animated.timing(blink, { toValue: 0.1, duration: 90, useNativeDriver: true }),
      Animated.timing(blink, { toValue: 1, duration: 120, useNativeDriver: true })
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [bob, blink, float]);

  const id = `lumi-${family || t.family}`;
  const eyeW = size * 0.12;
  const eyeH = size * 0.18;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Lumi, your Elauxi coach" style={{ width: size, height: size }}>
      <Animated.View style={{ width: size, height: size, transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.07] }) }] }}>
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: size / 2, shadowColor: c.shadow, shadowOpacity: 0.35, shadowRadius: size * 0.2, shadowOffset: { width: 0, height: size * 0.12 }, elevation: 4 }}>
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <RadialGradient id={id} cx="36%" cy="30%" r="72%">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="0.55" stopColor={c.mid} />
                <Stop offset="1" stopColor={c.edge} />
              </RadialGradient>
            </Defs>
            <Circle cx="50" cy="50" r="50" fill={`url(#${id})`} />
            <Ellipse cx="37" cy="22" rx="15" ry="8" fill="#FFFFFF" opacity={0.85} transform="rotate(-22 37 22)" />
            {smile ? <Path d="M42 66c4 5 12 5 16 0" stroke={c.eye} strokeWidth={3.4} fill="none" strokeLinecap="round" /> : null}
          </Svg>
        </View>
        {[0.3, 0.58].map((left) => (
          <Animated.View key={left} style={{ position: "absolute", top: size * 0.4, left: size * left, width: eyeW, height: eyeH, borderRadius: eyeW, backgroundColor: c.eye, transform: [{ scaleY: blink }] }} />
        ))}
      </Animated.View>
    </View>
  );
}
