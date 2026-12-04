import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo } from "react";
import { ThemeScope, useApp } from "../../lib/AppContext";
import { makeTheme } from "../../theme/themes";

// The signed-out screens sit on the brand photo, so they always use the dark palette of the chosen family.
export default function AuthLayout() {
  const { themeKey } = useApp();
  const t = useMemo(() => makeTheme(themeKey, "dark"), [themeKey]);
  return (
    <ThemeScope theme={t}>
      <StatusBar style="light" />
      <Stack initialRouteName="welcome" screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg }, animation: "fade_from_bottom", animationDuration: 320 }}>
        <Stack.Screen name="welcome" options={{ animation: "fade" }} />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="sign-in" />
      </Stack>
    </ThemeScope>
  );
}
