import { useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EmailField, PasswordField } from "../../components/AuthFields";
import { PhotoBackdrop } from "../../components/AuthHero";
import { Lumi } from "../../components/Lumi";
import { Button, Checkbox, Em, IconButton, Chevron, Rise, T, Tap, Wordmark } from "../../components/ui";
import { useApp, useTheme } from "../../lib/AppContext";
import { useAppConfig } from "../../lib/appConfig";
import { back, swap } from "../../lib/nav";

export default function SignIn() {
  const t = useTheme();
  const { signIn } = useApp();
  const { config } = useAppConfig();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const maroon = t.family === "maroon";

  async function submit() {
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      await signIn("login", email.trim(), password, { remember });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  function forgot() {
    const support = config.legal?.supportEmail;
    const msg = support
      ? `Email ${support} from the address you signed up with and we'll help you get back in.`
      : "Contact support from the address you signed up with and we'll help you get back in.";
    if (Platform.OS === "web") return window.alert(msg);
    Alert.alert("Forgot your password?", msg, support
      ? [{ text: "Cancel", style: "cancel" }, { text: "Email support", onPress: () => Linking.openURL(`mailto:${support}?subject=${encodeURIComponent("Reset my password")}`) }]
      : [{ text: "OK" }]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <PhotoBackdrop window="middle" />
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingTop: 8, paddingBottom: 20, justifyContent: "space-between" }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Rise style={{ gap: 22 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 44 }}>
                <View style={{ position: "absolute", left: 0 }}>
                  <IconButton label="Back" onPress={() => back()}><Chevron color={t.text} size={18} /></IconButton>
                </View>
                <Wordmark />
              </View>
              <View style={{ gap: 12 }}>
                {maroon ? (
                  <T v="display" style={{ fontSize: 38, lineHeight: 46 }}>Welcome back,{"\n"}<Em size={40}>beautifully.</Em></T>
                ) : (
                  <T v="display" style={{ fontSize: 37, lineHeight: 43 }}>Welcome back,{"\n"}let's keep the{"\n"}<Em size={40}>momentum.</Em></T>
                )}
                <T color={t.sub} style={{ maxWidth: 290 }}>
                  {maroon ? "Your personal AI companion for a more intentional life." : "Your personal coach for a sharper, healthier, more intentional life."}
                </T>
              </View>
            </Rise>

            <View style={{ minHeight: 110, alignItems: "flex-end", justifyContent: "center", paddingRight: 70 }}>
              <Rise delay={300}><Lumi size={50} /></Rise>
            </View>

            <Rise delay={150} style={{ gap: 12 }}>
              <EmailField value={email} onChangeText={setEmail} error={error?.fields?.email?.[0]} />
              <PasswordField value={password} onChangeText={setPassword} error={error?.fields?.password?.[0]} onSubmitEditing={submit} />
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexShrink: 1 }}>
                  <Checkbox checked={remember} onChange={setRemember}>
                    <T v="small" color={t.sub} style={{ marginTop: 2 }}>Keep me signed in</T>
                  </Checkbox>
                </View>
                <Tap onPress={forgot} accessibilityRole="button" hitSlop={10}>
                  <T v="small" color={t.sub} style={{ fontWeight: "600" }}>Forgot password?</T>
                </Tap>
              </View>
              {error && !error.fields ? <T v="small" color={t.bad} style={{ fontWeight: "600" }}>{error.message}</T> : null}
              <Button title="Sign in" iconRight="arrowRight" onPress={submit} busy={busy} disabled={!email.trim() || !password} />
              <Tap onPress={() => swap("/sign-up")} accessibilityRole="button" style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <T v="small" color={t.sub}>New to Elauxi? <T v="small" style={{ fontWeight: "700" }}>Create an account</T></T>
              </Tap>
            </Rise>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
