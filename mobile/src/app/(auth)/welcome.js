import { Linking, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PhotoBackdrop } from "../../components/AuthHero";
import { Lumi } from "../../components/Lumi";
import { Button, Em, Float, Rise, T, Wordmark } from "../../components/ui";
import { useTheme } from "../../lib/AppContext";
import { useAppConfig } from "../../lib/appConfig";
import { go } from "../../lib/nav";

// First screen when signed out: the brand photo, Lumi on the peak, and two ways in.
export default function Welcome() {
  const t = useTheme();
  const { config } = useAppConfig();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <PhotoBackdrop window="middle" />
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingTop: 18, paddingBottom: 24, justifyContent: "space-between" }} showsVerticalScrollIndicator={false}>
          <Rise style={{ gap: 26 }}>
            <View style={{ alignItems: "center" }}><Wordmark /></View>
            <View style={{ gap: 12 }}>
              <T v="display" style={{ fontSize: 38, lineHeight: 44 }}>
                A sharper,{"\n"}healthier, more{"\n"}intentional <Em size={40}>life.</Em>
              </T>
              <T color={t.sub} style={{ maxWidth: 300 }}>Your personal coach for goals, money, fitness and focus, in one calm daily plan.</T>
            </View>
          </Rise>

          <Rise delay={250} style={{ alignItems: "flex-end", paddingRight: 36, minHeight: 150, justifyContent: "center" }}>
            <Float distance={4}>
              <View style={{ alignSelf: "flex-end", marginBottom: 10, marginRight: -18, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderBottomRightRadius: 4, backgroundColor: t.card, borderWidth: 1, borderColor: t.line }}>
                <T v="small" style={{ fontWeight: "600" }}>Hi, I'm Lumi.</T>
              </View>
            </Float>
            <Lumi size={58} />
          </Rise>

          <Rise delay={420} style={{ gap: 12 }}>
            {config.signupOpen !== false && <Button title="Create account" iconRight="arrowRight" onPress={() => go("/sign-up")} />}
            <Button title="Sign in" variant="secondary" onPress={() => go("/sign-in")} />
            <Legal />
          </Rise>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

export function Legal({ inline }) {
  const t = useTheme();
  const { config } = useAppConfig();
  const { termsUrl, privacyUrl } = config.legal || {};
  const link = (url, label) =>
    url ? (
      <T v="small" color={t.text} style={{ fontWeight: "600" }} onPress={() => Linking.openURL(url)} accessibilityRole="link">{label}</T>
    ) : (
      <T v="small" color={t.sub} style={{ fontWeight: "600" }}>{label}</T>
    );
  return (
    <T v="small" muted style={{ textAlign: inline ? "left" : "center", lineHeight: 19 }}>
      {inline ? "I agree to the " : "By continuing you agree to our "}{link(termsUrl, "Terms")} and {link(privacyUrl, "Privacy Policy")}.
    </T>
  );
}
