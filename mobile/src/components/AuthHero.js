import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import { useTheme } from "../lib/AppContext";
import { alpha } from "../theme/themes";

export const PHOTOS = {
  glacier: require("../../assets/images/glacier-mountains.jpg"),
  maroon: require("../../assets/images/maroon-dunes.jpg")
};

// Brand photo that drifts slowly, with the page colour fading in over it.
//   window: "middle" keeps the centre of the photo clear (sign in); "top" fades the bottom only (sign up).
export function PhotoBackdrop({ window = "middle", height, offset = 0 }) {
  const t = useTheme();
  const { width, height: screenH } = useWindowDimensions();
  const h = height ?? screenH;
  const pan = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pan, { toValue: 1, duration: 12000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pan, { toValue: 0, duration: 12000, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pan]);
  const clear = alpha(t.bg, 0);
  const soft = alpha(t.bg, 0.82);
  const fade =
    window === "middle"
      ? { colors: [t.bg, soft, clear, clear, soft, t.bg], locations: [0, 0.28, 0.42, 0.56, 0.66, 0.76] }
      : { colors: [alpha(t.bg, 0.35), clear, soft, t.bg], locations: [0, 0.35, 0.78, 1] };
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: h, overflow: "hidden", backgroundColor: t.bg }}>
      <Animated.Image
        source={PHOTOS[t.photo] ?? PHOTOS.glacier}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={{
          position: "absolute",
          left: -12,
          top: offset,
          width: width + 24,
          height: h - offset + 40,
          transform: [{ scale: 1.06 }, { translateX: pan.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }]
        }}
      />
      <LinearGradient colors={fade.colors} locations={fade.locations} style={StyleSheet.absoluteFill} />
    </View>
  );
}
